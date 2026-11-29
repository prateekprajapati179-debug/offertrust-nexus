from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from ..core.security import AuthenticatedPrincipal, require_roles
from ..models.schemas import CompanyKybDecisionRequest, CompanyKybSubmitRequest, SignOfferRequest
from ..services.crypto_dna import (
    build_canonical_offer_payload,
    generate_ed25519_keypair,
    sign_canonical_payload,
    verify_canonical_signature,
)
from ..services.domain_helpers import append_ledger_event
from ..services.supabase_client import supabase_gateway

router = APIRouter(prefix="/api/issuer", tags=["IssuerProof & Trust Passport"])


@router.post("/kyb", status_code=status.HTTP_201_CREATED)
async def submit_company_kyb(
    payload: CompanyKybSubmitRequest,
    principal: AuthenticatedPrincipal = Depends(require_roles("company")),
):
    keys = generate_ed25519_keypair()
    company = await supabase_gateway.insert_row(
        "companies",
        {
            "owner_profile_id": principal.user_id,
            "company_name": payload.company_name,
            "domain": payload.domain.lower(),
            "registration_id": payload.registration_id,
            "dns_txt_verified": False,
            "kyb_status": "pending",
            "public_key_pem": keys.public_key_pem,
            "key_fingerprint": keys.key_fingerprint,
        },
    )
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role="company",
        event_category="system",
        action="COMPANY_KYB_SUBMITTED",
        related_record_id=company["id"],
        details={"domain": payload.domain.lower()},
    )
    # Private key is returned once to issuing authority HSM/vault; never stored unencrypted in public columns
    return {
        "company": company,
        "ephemeral_private_key_pem": keys.private_key_pem,
        "note": "Admin KYB approval is required before issuer confirmation displays as verified.",
    }


@router.patch("/kyb/{company_id}/decision")
async def decide_company_kyb(
    company_id: str,
    payload: CompanyKybDecisionRequest,
    principal: AuthenticatedPrincipal = Depends(require_roles("admin")),
):
    updated = await supabase_gateway.update_rows(
        "companies",
        filters={"id": f"eq.{company_id}"},
        payload={
            "kyb_status": payload.kyb_status,
            "dns_txt_verified": payload.dns_txt_verified,
        },
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Company record not found.")
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role="admin",
        event_category="system",
        action=f"COMPANY_KYB_{payload.kyb_status.upper()}",
        related_record_id=company_id,
    )
    return {"company": updated[0]}


@router.post("/offers/{offer_id}/sign")
async def sign_offer(
    offer_id: str,
    payload: SignOfferRequest,
    principal: AuthenticatedPrincipal = Depends(require_roles("company")),
):
    offers = await supabase_gateway.select_rows("offers", filters={"id": f"eq.{offer_id}"}, limit=1)
    if not offers:
        raise HTTPException(status_code=404, detail="Offer not found.")
    offer = offers[0]

    comps = await supabase_gateway.select_rows(
        "companies", filters={"owner_profile_id": f"eq.{principal.user_id}"}, limit=1
    )
    if not comps or comps[0]["kyb_status"] != "verified":
        raise HTTPException(
            status_code=403,
            detail="Only KYB-verified companies can issue cryptographic signatures.",
        )
    company = comps[0]

    fps = await supabase_gateway.select_rows(
        "document_fingerprints", filters={"offer_id": f"eq.{offer_id}"}, limit=1
    )
    sha256_hash = fps[0]["sha256_hash"] if fps else ""

    cands = await supabase_gateway.select_rows(
        "candidates", filters={"id": f"eq.{offer['candidate_id']}"}, limit=1
    )
    cand_profiles = (
        await supabase_gateway.select_rows(
            "profiles", filters={"id": f"eq.{cands[0]['profile_id']}"}, limit=1
        )
        if cands
        else []
    )
    cand_email = cand_profiles[0]["email"] if cand_profiles else "unknown@example.com"

    canonical = build_canonical_offer_payload(
        offer_code=offer["offer_code"],
        company_domain=company["domain"],
        candidate_email=cand_email,
        role_title=offer["role_title"],
        ctc_amount=float(offer.get("ctc_amount") or 0),
        issued_date=str(offer["issued_date"]),
        sha256_hash=sha256_hash,
    )
    signature_b64 = sign_canonical_payload(payload.private_key_pem, canonical)

    sig_row = await supabase_gateway.insert_row(
        "digital_signatures",
        {
            "offer_id": offer_id,
            "company_id": company["id"],
            "document_fingerprint_id": fps[0]["id"] if fps else None,
            "algorithm": "Ed25519",
            "canonical_payload": canonical,
            "signature_base64": signature_b64,
            "key_fingerprint": company["key_fingerprint"],
        },
    )
    await supabase_gateway.update_rows(
        "offers",
        filters={"id": f"eq.{offer_id}"},
        payload={"status": "verified", "issuer_confirmation_status": "verified", "company_id": company["id"]},
    )
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role="company",
        event_category="issuance",
        action="OFFER_ED25519_SIGNED",
        related_record_id=offer["offer_code"],
        details={"key_fingerprint": company["key_fingerprint"]},
    )
    return {"signature": sig_row}


@router.get("/passport/{passport_id}")
async def get_public_qr_passport(passport_id: str):
    """
    Public QR verification endpoint.
    NEVER reveals candidate name, candidate email, or salary/compensation figures.
    """
    offers = await supabase_gateway.select_rows(
        "offers", filters={"passport_id": f"eq.{passport_id.strip().upper()}"}, limit=1
    )
    if not offers:
        raise HTTPException(status_code=404, detail="Trust Passport ID not found.")
    offer = offers[0]

    sigs = await supabase_gateway.select_rows(
        "digital_signatures",
        filters={"offer_id": f"eq.{offer['id']}"},
        order="signed_at.desc",
        limit=1,
    )
    signature_valid = False
    key_fingerprint = None
    if sigs:
        sig = sigs[0]
        key_fingerprint = sig.get("key_fingerprint")
        comps = await supabase_gateway.select_rows(
            "companies", filters={"id": f"eq.{sig['company_id']}"}, limit=1
        )
        if comps and comps[0].get("public_key_pem") and not sig.get("revoked_at"):
            signature_valid = verify_canonical_signature(
                comps[0]["public_key_pem"],
                sig["canonical_payload"],
                sig["signature_base64"],
            )

    fps = await supabase_gateway.select_rows(
        "document_fingerprints", filters={"offer_id": f"eq.{offer['id']}"}, limit=1
    )

    return {
        "passport": {
            "passport_id": offer["passport_id"],
            "offer_code": offer["offer_code"],
            "company_name": offer["claimed_company_name"],
            "company_domain": offer["claimed_company_domain"],
            "role_title": offer["role_title"],
            "department": offer["department"],
            "issued_date": offer["issued_date"],
            "expiry_date": offer["expiry_date"],
            "status": offer["status"],
            "issuer_confirmation_status": offer["issuer_confirmation_status"],
            "signature_verified": signature_valid,
            "signing_key_fingerprint": key_fingerprint,
            "sha256_hash": fps[0]["sha256_hash"] if fps else None,
            "candidate_privacy_notice": "Candidate PII and salary terms are strictly withheld from public QR verification.",
            "lifecycle_timeline": offer.get("lifecycle_timeline") or [],
        }
    }

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..core.security import AuthenticatedPrincipal, get_current_principal, require_roles
from ..models.schemas import CreateOfferRequest
from ..services.domain_helpers import append_ledger_event, apply_salary_shield
from ..services.supabase_client import supabase_gateway

router = APIRouter(prefix="/api/offers", tags=["Offers"])


@router.get("")
async def list_offers(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    offers = await supabase_gateway.select_rows(
        "offers", order="created_at.desc", limit=page_size, offset=(page - 1) * page_size
    )
    consents = await supabase_gateway.select_rows("consent_requests", limit=500)
    candidates = await supabase_gateway.select_rows("candidates", limit=500)
    companies = await supabase_gateway.select_rows("companies", limit=500)
    hr_rows = await supabase_gateway.select_rows(
        "hr_profiles", filters={"profile_id": f"eq.{principal.user_id}"}, limit=1
    )

    cand_map = {c["id"]: c["profile_id"] for c in candidates}
    comp_map = {c["id"]: c.get("owner_profile_id") for c in companies}
    hr_id = hr_rows[0]["id"] if hr_rows else None

    shielded = [
        apply_salary_shield(
            off,
            principal=principal,
            candidate_profile_id=cand_map.get(off["candidate_id"]),
            company_owner_id=comp_map.get(off.get("company_id")),
            hr_profile_id=hr_id,
            consent_requests=consents,
        )
        for off in offers
    ]
    return {"items": shielded, "page": page, "page_size": page_size}


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_offer(
    payload: CreateOfferRequest,
    principal: AuthenticatedPrincipal = Depends(require_roles("candidate", "company", "admin")),
):
    candidate_id: str | None = None
    company_id: str | None = None

    if principal.role == "candidate":
        cands = await supabase_gateway.select_rows(
            "candidates", filters={"profile_id": f"eq.{principal.user_id}"}, limit=1
        )
        if not cands:
            raise HTTPException(status_code=404, detail="Candidate profile missing.")
        candidate_id = cands[0]["id"]
    else:
        if not payload.candidate_email:
            raise HTTPException(status_code=400, detail="candidate_email is required for company issuance.")
        profiles = await supabase_gateway.select_rows(
            "profiles", filters={"email": f"eq.{payload.candidate_email.lower()}"}, limit=1
        )
        if not profiles:
            raise HTTPException(status_code=404, detail="Target candidate account not found.")
        cands = await supabase_gateway.select_rows(
            "candidates", filters={"profile_id": f"eq.{profiles[0]['id']}"}, limit=1
        )
        if not cands:
            raise HTTPException(status_code=404, detail="Candidate record missing.")
        candidate_id = cands[0]["id"]
        comps = await supabase_gateway.select_rows(
            "companies", filters={"owner_profile_id": f"eq.{principal.user_id}"}, limit=1
        )
        company_id = comps[0]["id"] if comps else None

    code = f"OTN-{date.today().year}-{uuid.uuid4().hex[:6].upper()}"
    passport_id = code.replace("OTN-", "OTP-")

    created = await supabase_gateway.insert_row(
        "offers",
        {
            "offer_code": code,
            "passport_id": passport_id,
            "candidate_id": candidate_id,
            "company_id": company_id,
            "claimed_company_name": payload.claimed_company_name,
            "claimed_company_domain": payload.claimed_company_domain.lower(),
            "role_title": payload.role_title,
            "department": payload.department,
            "ctc_amount": payload.ctc_amount,
            "fixed_salary": payload.fixed_salary,
            "variable_salary": payload.variable_salary,
            "equity_grant": payload.equity_grant,
            "signing_bonus": payload.signing_bonus,
            "currency": payload.currency.upper(),
            "issued_date": str(date.today()),
            "joining_date": payload.joining_date,
            "expiry_date": payload.expiry_date,
            "status": "pending",
            "issuer_confirmation_status": "pending",
        },
    )

    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role=principal.role,
        event_category="issuance",
        action="OFFER_RECORD_CREATED",
        related_record_id=code,
    )
    return {"offer": created}


@router.get("/{offer_id}")
async def get_offer(
    offer_id: str,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    rows = await supabase_gateway.select_rows("offers", filters={"id": f"eq.{offer_id}"}, limit=1)
    if not rows:
        raise HTTPException(status_code=404, detail="Offer not found.")
    offer = rows[0]

    cands = await supabase_gateway.select_rows(
        "candidates", filters={"id": f"eq.{offer['candidate_id']}"}, limit=1
    )
    cand_profile_id = cands[0]["profile_id"] if cands else None

    comp_owner_id = None
    if offer.get("company_id"):
        comps = await supabase_gateway.select_rows(
            "companies", filters={"id": f"eq.{offer['company_id']}"}, limit=1
        )
        comp_owner_id = comps[0].get("owner_profile_id") if comps else None

    hr_rows = await supabase_gateway.select_rows(
        "hr_profiles", filters={"profile_id": f"eq.{principal.user_id}"}, limit=1
    )
    hr_id = hr_rows[0]["id"] if hr_rows else None
    consents = await supabase_gateway.select_rows(
        "consent_requests", filters={"offer_id": f"eq.{offer['id']}"}, limit=50
    )

    return {
        "offer": apply_salary_shield(
            offer,
            principal=principal,
            candidate_profile_id=cand_profile_id,
            company_owner_id=comp_owner_id,
            hr_profile_id=hr_id,
            consent_requests=consents,
        )
    }

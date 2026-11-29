from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile

from ..core.config import get_settings
from ..core.security import AuthenticatedPrincipal, get_current_principal
from ..services.crypto_dna import (
    compute_jaccard_similarity,
    compute_line_diff,
    compute_normalized_text_hash,
    compute_sha256_bytes,
    compute_simhash64,
    hamming_distance_hex,
)
from ..services.domain_helpers import append_ledger_event
from ..services.forensics import analyze_offer_forensics
from ..services.supabase_client import supabase_gateway

router = APIRouter(prefix="/api/verification", tags=["Verification & Offer DNA"])


@router.get("/history")
async def list_verification_history(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    filters = None if principal.role == "admin" else {"verifier_profile_id": f"eq.{principal.user_id}"}
    rows = await supabase_gateway.select_rows(
        "verification_records",
        filters=filters,
        order="created_at.desc",
        limit=page_size,
        offset=(page - 1) * page_size,
    )
    return {"items": rows, "page": page, "page_size": page_size}


@router.post("/analyze")
async def analyze_offer_document(
    expected_offer_code: str | None = Form(default=None),
    file: UploadFile = File(...),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    settings = get_settings()
    if file.content_type not in ("application/pdf", "image/png", "image/jpeg"):
        raise HTTPException(status_code=400, detail="Upload PDF, PNG, or JPEG document.")

    raw_bytes = await file.read()
    if not raw_bytes or len(raw_bytes) > settings.max_upload_bytes:
        raise HTTPException(status_code=400, detail="File must be between 1 byte and 10 MB.")

    sha256_hash = compute_sha256_bytes(raw_bytes)
    matched_offer = None
    baseline_text = ""

    if expected_offer_code:
        offers = await supabase_gateway.select_rows(
            "offers", filters={"offer_code": f"eq.{expected_offer_code.strip().upper()}"}, limit=1
        )
        matched_offer = offers[0] if offers else None
    else:
        fps = await supabase_gateway.select_rows(
            "document_fingerprints", filters={"sha256_hash": f"eq.{sha256_hash}"}, limit=1
        )
        if fps:
            offers = await supabase_gateway.select_rows(
                "offers", filters={"id": f"eq.{fps[0]['offer_id']}"}, limit=1
            )
            matched_offer = offers[0] if offers else None

    forensics = analyze_offer_forensics(
        file_bytes=raw_bytes,
        mime_type=file.content_type,
        baseline_fields=matched_offer,
    )
    norm_hash = compute_normalized_text_hash(forensics.extracted_text)
    simhash64 = compute_simhash64(forensics.extracted_text)

    match_type = "unregistered_unique"
    similarity = 0.0
    hamming = 64
    diff_lines: list[dict[str, str]] = []

    if matched_offer:
        docs = await supabase_gateway.select_rows(
            "offer_documents",
            filters={"offer_id": f"eq.{matched_offer['id']}"},
            order="version_number.asc",
            limit=10,
        )
        fps = await supabase_gateway.select_rows(
            "document_fingerprints",
            filters={"offer_id": f"eq.{matched_offer['id']}"},
            limit=10,
        )
        if docs:
            baseline_text = str(docs[0].get("extracted_text_preview") or "")
        if any(fp.get("sha256_hash") == sha256_hash for fp in fps):
            match_type = "exact_duplicate"
            similarity = 1.0
            hamming = 0
        elif any(fp.get("normalized_text_hash") == norm_hash for fp in fps):
            match_type = "formatting_variant"
            similarity = 1.0
            hamming = 0
        else:
            match_type = "modified_document"
            similarity = compute_jaccard_similarity(baseline_text, forensics.extracted_text)
            if fps:
                hamming = hamming_distance_hex(fps[0]["simhash64"], simhash64)
            diff_lines = compute_line_diff(baseline_text, forensics.extracted_text)

    record = await supabase_gateway.insert_row(
        "verification_records",
        {
            "offer_id": matched_offer["id"] if matched_offer else None,
            "verifier_profile_id": principal.user_id,
            "submitted_sha256": sha256_hash,
            "match_type": match_type,
            "signature_valid": bool(matched_offer and matched_offer.get("status") == "verified"),
            "risk_score": forensics.risk_score,
            "salary_disclosed": False,
            "evidence": forensics.evidence,
            "risk_indicators": forensics.risk_indicators,
            "forensics_summary": forensics.advisory_summary,
        },
    )

    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role=principal.role,
        event_category="verification",
        action="OFFER_DNA_VERIFICATION_RUN",
        related_record_id=record["id"],
        outcome="warning" if forensics.risk_indicators else "success",
        details={"sha256_hash": sha256_hash, "match_type": match_type},
    )

    return {
        "verification_record": record,
        "dna": {
            "sha256_hash": sha256_hash,
            "normalized_text_hash": norm_hash,
            "simhash64": simhash64,
            "match_type": match_type,
            "jaccard_similarity": similarity,
            "hamming_distance_bits": hamming,
            "diff_lines": diff_lines,
        },
        "forensics": {
            "evidence": forensics.evidence,
            "risk_indicators": forensics.risk_indicators,
            "advisory_summary": forensics.advisory_summary,
            "extracted_fields": forensics.fields.__dict__,
        },
    }

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status

from ..core.config import get_settings
from ..core.security import AuthenticatedPrincipal, get_current_principal, require_roles
from ..services.crypto_dna import (
    compute_normalized_text_hash,
    compute_sha256_bytes,
    compute_simhash64,
)
from ..services.domain_helpers import append_ledger_event, sanitize_filename
from ..services.forensics import analyze_offer_forensics
from ..services.supabase_client import supabase_gateway

router = APIRouter(prefix="/api/documents", tags=["Documents"])

ALLOWED_MIME_TYPES = {"application/pdf", "image/png", "image/jpeg"}


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_offer_document(
    offer_id: str = Form(...),
    version_label: str = Form("Candidate Upload"),
    file: UploadFile = File(...),
    principal: AuthenticatedPrincipal = Depends(require_roles("candidate", "company", "admin")),
):
    settings = get_settings()
    if file.content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF, PNG, or JPEG offer documents are accepted.",
        )

    raw_bytes = await file.read()
    if not raw_bytes or len(raw_bytes) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File must be non-empty and at most 10 MB.",
        )

    if file.content_type == "application/pdf" and not raw_bytes.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded PDF failed %PDF- magic-byte validation.",
        )

    # Verify offer ownership before storing document
    offers = await supabase_gateway.select_rows("offers", filters={"id": f"eq.{offer_id}"}, limit=1)
    if not offers:
        raise HTTPException(status_code=404, detail="Target offer not found.")
    offer = offers[0]

    if principal.role == "candidate":
        cands = await supabase_gateway.select_rows(
            "candidates", filters={"id": f"eq.{offer['candidate_id']}"}, limit=1
        )
        if not cands or cands[0]["profile_id"] != principal.user_id:
            raise HTTPException(status_code=403, detail="Unauthorized document upload for this offer.")

    sha256_hash = compute_sha256_bytes(raw_bytes)
    forensics = analyze_offer_forensics(
        file_bytes=raw_bytes,
        mime_type=file.content_type,
        baseline_fields={"fixed_salary": offer.get("fixed_salary")},
    )
    norm_hash = compute_normalized_text_hash(forensics.extracted_text)
    simhash64 = compute_simhash64(forensics.extracted_text)

    existing_docs = await supabase_gateway.select_rows(
        "offer_documents", filters={"offer_id": f"eq.{offer_id}"}, limit=100
    )
    version_num = len(existing_docs) + 1

    safe_name = sanitize_filename(file.filename or "offer.pdf")
    object_path = f"{principal.user_id}/{offer_id}/v{version_num}_{uuid.uuid4().hex[:8]}_{safe_name}"

    await supabase_gateway.upload_private_object(
        object_path=object_path, file_bytes=raw_bytes, content_type=file.content_type
    )

    doc_row = await supabase_gateway.insert_row(
        "offer_documents",
        {
            "offer_id": offer_id,
            "uploaded_by": principal.user_id,
            "version_number": version_num,
            "version_label": version_label,
            "storage_bucket": settings.storage_bucket,
            "storage_path": object_path,
            "file_name": safe_name,
            "mime_type": file.content_type,
            "file_size_bytes": len(raw_bytes),
            "pdf_producer": forensics.pdf_producer,
            "eof_count": forensics.eof_count,
            "extracted_fields": forensics.fields.__dict__,
            "extracted_text_preview": forensics.extracted_text[:1500],
        },
    )

    dup_rows = await supabase_gateway.select_rows(
        "document_fingerprints", filters={"sha256_hash": f"eq.{sha256_hash}"}, limit=1
    )
    dup_id = dup_rows[0]["id"] if dup_rows else None

    fp_row = await supabase_gateway.insert_row(
        "document_fingerprints",
        {
            "document_id": doc_row["id"],
            "offer_id": offer_id,
            "sha256_hash": sha256_hash,
            "normalized_text_hash": norm_hash,
            "simhash64": simhash64,
            "is_duplicate_of": dup_id,
        },
    )

    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role=principal.role,
        event_category="document_change",
        action="DOCUMENT_UPLOADED_AND_HASHED",
        related_record_id=doc_row["id"],
        details={"sha256_hash": sha256_hash, "duplicate_of": dup_id, "version": version_num},
    )

    return {
        "document": doc_row,
        "fingerprint": fp_row,
        "duplicate_detected": bool(dup_id),
        "forensics": {
            "evidence": forensics.evidence,
            "risk_indicators": forensics.risk_indicators,
            "advisory_summary": forensics.advisory_summary,
            "fields": forensics.fields.__dict__,
        },
    }


@router.get("/{document_id}/signed-url")
async def get_private_signed_url(
    document_id: str,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    docs = await supabase_gateway.select_rows(
        "offer_documents", filters={"id": f"eq.{document_id}"}, limit=1
    )
    if not docs:
        raise HTTPException(status_code=404, detail="Document not found.")
    doc = docs[0]

    authorized = principal.role == "admin" or doc["uploaded_by"] == principal.user_id
    if not authorized and principal.role == "candidate":
        offers = await supabase_gateway.select_rows(
            "offers", filters={"id": f"eq.{doc['offer_id']}"}, limit=1
        )
        if offers:
            cands = await supabase_gateway.select_rows(
                "candidates", filters={"id": f"eq.{offers[0]['candidate_id']}"}, limit=1
            )
            authorized = bool(cands and cands[0]["profile_id"] == principal.user_id)

    if not authorized:
        raise HTTPException(status_code=403, detail="Unauthorized access to private document.")

    signed_url = await supabase_gateway.create_signed_url(object_path=doc["storage_path"])
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role=principal.role,
        event_category="document_change",
        action="SIGNED_URL_ISSUED",
        related_record_id=document_id,
    )
    return {"signed_url": signed_url, "expires_in_seconds": get_settings().signed_url_ttl_seconds}

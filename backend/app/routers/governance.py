from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status

from ..core.config import get_settings
from ..core.security import AuthenticatedPrincipal, get_current_principal, require_roles
from ..models.schemas import (
    AppealCreateRequest,
    AppealReviewRequest,
    FraudDecisionRequest,
    FraudReportCreateRequest,
)
from ..services.crypto_dna import compute_sha256_bytes
from ..services.domain_helpers import append_ledger_event, sanitize_filename
from ..services.fraud_graph import build_fraud_graph
from ..services.supabase_client import supabase_gateway
from ..services.trust_ledger import verify_audit_chain

fraud_router = APIRouter(prefix="/api/fraud", tags=["Fraud Investigation"])
evidence_router = APIRouter(prefix="/api/evidence", tags=["Evidence"])
appeals_router = APIRouter(prefix="/api/appeals", tags=["Appeals"])
audit_router = APIRouter(prefix="/api/audit", tags=["TrustLedger"])
fraudgraph_router = APIRouter(prefix="/api/fraudgraph", tags=["FraudGraph"])


@fraud_router.get("/reports")
async def list_fraud_reports(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    filters = None if principal.role == "admin" else {"reporter_profile_id": f"eq.{principal.user_id}"}
    rows = await supabase_gateway.select_rows(
        "fraud_reports",
        filters=filters,
        order="created_at.desc",
        limit=page_size,
        offset=(page - 1) * page_size,
    )
    return {"items": rows, "page": page, "page_size": page_size}


@fraud_router.post("/reports", status_code=status.HTTP_201_CREATED)
async def submit_fraud_report(
    payload: FraudReportCreateRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    created = await supabase_gateway.insert_row(
        "fraud_reports",
        {
            "offer_id": payload.offer_id,
            "reporter_profile_id": principal.user_id,
            "submitted_file_name": payload.submitted_file_name,
            "submitted_sha256": payload.submitted_sha256,
            "claimed_company": payload.claimed_company,
            "severity": payload.severity,
            "status": "open",
            "anomalies": payload.anomalies,
        },
    )
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role=principal.role,
        event_category="investigation",
        action="FRAUD_REPORT_SUBMITTED",
        related_record_id=created["id"],
        outcome="warning",
    )
    return {"fraud_report": created}


@fraud_router.patch("/reports/{report_id}/decision")
async def decide_fraud_report(
    report_id: str,
    payload: FraudDecisionRequest,
    principal: AuthenticatedPrincipal = Depends(require_roles("admin")),
):
    if payload.blacklist_sha256 and not payload.manual_review_confirmed:
        raise HTTPException(
            status_code=400,
            detail="Blacklisting requires explicit human manual_review_confirmed=true; automatic AI blacklisting is prohibited.",
        )

    rows = await supabase_gateway.select_rows(
        "fraud_reports", filters={"id": f"eq.{report_id}"}, limit=1
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Fraud report not found.")
    report = rows[0]

    updated = await supabase_gateway.update_rows(
        "fraud_reports",
        filters={"id": f"eq.{report_id}"},
        payload={
            "status": payload.status,
            "decision_reason": payload.decision_reason,
            "decided_by": principal.user_id,
            "decided_at": datetime.now(timezone.utc).isoformat(),
        },
    )

    if payload.blacklist_sha256 and payload.status == "confirmed_fraud":
        await supabase_gateway.insert_row(
            "blacklist_records",
            {
                "sha256_hash": report["submitted_sha256"],
                "fraud_report_id": report_id,
                "added_by": principal.user_id,
                "reason": payload.decision_reason,
                "manual_review_confirmed": True,
                "active": True,
            },
        )

    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role="admin",
        event_category="investigation",
        action=f"FRAUD_DECISION_{payload.status.upper()}",
        related_record_id=report_id,
        outcome="blocked" if payload.status == "confirmed_fraud" else "success",
        details={"decision_reason": payload.decision_reason, "blacklisted": payload.blacklist_sha256},
    )
    return {"fraud_report": updated[0] if updated else None}


@evidence_router.post("", status_code=status.HTTP_201_CREATED)
async def upload_evidence(
    fraud_report_id: str = Form(...),
    description: str = Form(""),
    file: UploadFile = File(...),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    settings = get_settings()
    if file.content_type not in ("application/pdf", "image/png", "image/jpeg"):
        raise HTTPException(status_code=400, detail="Evidence must be PDF, PNG, or JPEG.")

    raw_bytes = await file.read()
    if not raw_bytes or len(raw_bytes) > settings.max_upload_bytes:
        raise HTTPException(status_code=400, detail="Evidence file must be <= 10 MB.")

    sha256_hash = compute_sha256_bytes(raw_bytes)
    safe_name = sanitize_filename(file.filename or "evidence.pdf")
    object_path = f"{principal.user_id}/evidence/{fraud_report_id}/{uuid.uuid4().hex[:8]}_{safe_name}"

    await supabase_gateway.upload_private_object(
        object_path=object_path, file_bytes=raw_bytes, content_type=file.content_type
    )
    ev = await supabase_gateway.insert_row(
        "evidence",
        {
            "fraud_report_id": fraud_report_id,
            "uploaded_by": principal.user_id,
            "storage_bucket": settings.storage_bucket,
            "storage_path": object_path,
            "file_name": safe_name,
            "mime_type": file.content_type,
            "file_size_bytes": len(raw_bytes),
            "sha256_hash": sha256_hash,
            "description": description,
        },
    )
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role=principal.role,
        event_category="investigation",
        action="EVIDENCE_UPLOADED",
        related_record_id=ev["id"],
    )
    return {"evidence": ev}


@appeals_router.get("")
async def list_appeals(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    filters = None if principal.role == "admin" else {"appellant_profile_id": f"eq.{principal.user_id}"}
    rows = await supabase_gateway.select_rows(
        "appeals",
        filters=filters,
        order="created_at.desc",
        limit=page_size,
        offset=(page - 1) * page_size,
    )
    return {"items": rows, "page": page, "page_size": page_size}


@appeals_router.post("", status_code=status.HTTP_201_CREATED)
async def submit_appeal(
    payload: AppealCreateRequest,
    principal: AuthenticatedPrincipal = Depends(require_roles("candidate", "company")),
):
    created = await supabase_gateway.insert_row(
        "appeals",
        {
            "fraud_report_id": payload.fraud_report_id,
            "offer_id": payload.offer_id,
            "appellant_profile_id": principal.user_id,
            "appellant_role": principal.role,
            "reason": payload.reason,
            "status": "pending",
        },
    )
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role=principal.role,
        event_category="appeal",
        action="APPEAL_SUBMITTED",
        related_record_id=created["id"],
        outcome="warning",
    )
    return {"appeal": created}


@appeals_router.patch("/{appeal_id}/review")
async def review_appeal(
    appeal_id: str,
    payload: AppealReviewRequest,
    principal: AuthenticatedPrincipal = Depends(require_roles("admin")),
):
    updated = await supabase_gateway.update_rows(
        "appeals",
        filters={"id": f"eq.{appeal_id}"},
        payload={
            "status": payload.status,
            "resolution_note": payload.resolution_note,
            "reviewed_by": principal.user_id,
            "reviewed_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Appeal not found.")
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role="admin",
        event_category="appeal",
        action=f"APPEAL_{payload.status.upper()}",
        related_record_id=appeal_id,
        details={"resolution_note": payload.resolution_note},
    )
    return {"appeal": updated[0]}


@audit_router.get("/events")
async def list_audit_events(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    principal: AuthenticatedPrincipal = Depends(require_roles("admin")),
):
    rows = await supabase_gateway.select_rows(
        "audit_logs",
        order="seq_index.desc",
        limit=page_size,
        offset=(page - 1) * page_size,
    )
    return {"items": rows, "page": page, "page_size": page_size}


@audit_router.get("/verify")
async def verify_trust_ledger_chain(
    principal: AuthenticatedPrincipal = Depends(require_roles("admin")),
):
    chain = await supabase_gateway.select_rows("audit_logs", order="seq_index.asc", limit=5000)
    return {"verification": verify_audit_chain(chain)}


@fraudgraph_router.get("")
async def get_fraud_graph(
    principal: AuthenticatedPrincipal = Depends(require_roles("admin", "hr")),
):
    offers = await supabase_gateway.select_rows("offers", limit=500)
    fps = await supabase_gateway.select_rows("document_fingerprints", limit=1000)
    reports = await supabase_gateway.select_rows("fraud_reports", limit=500)
    return build_fraud_graph(offers=offers, fingerprints=fps, fraud_reports=reports)

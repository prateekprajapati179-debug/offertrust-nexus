from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..core.security import AuthenticatedPrincipal, get_current_principal, require_roles
from ..models.schemas import ConsentCreateRequest, ConsentDecisionRequest
from ..services.domain_helpers import append_ledger_event
from ..services.supabase_client import supabase_gateway

router = APIRouter(prefix="/api/consent", tags=["SalaryShield Privacy Vault"])


@router.get("")
async def list_consent_requests(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    rows = await supabase_gateway.select_rows(
        "consent_requests", order="created_at.desc", limit=page_size, offset=(page - 1) * page_size
    )
    if principal.role == "candidate":
        cands = await supabase_gateway.select_rows(
            "candidates", filters={"profile_id": f"eq.{principal.user_id}"}, limit=1
        )
        cand_id = cands[0]["id"] if cands else None
        rows = [r for r in rows if r.get("candidate_id") == cand_id]
    elif principal.role == "hr":
        hrs = await supabase_gateway.select_rows(
            "hr_profiles", filters={"profile_id": f"eq.{principal.user_id}"}, limit=1
        )
        hr_id = hrs[0]["id"] if hrs else None
        rows = [r for r in rows if r.get("hr_profile_id") == hr_id]

    return {"items": rows, "page": page, "page_size": page_size}


@router.post("/requests", status_code=status.HTTP_201_CREATED)
async def create_consent_request(
    payload: ConsentCreateRequest,
    principal: AuthenticatedPrincipal = Depends(require_roles("hr")),
):
    offers = await supabase_gateway.select_rows(
        "offers", filters={"id": f"eq.{payload.offer_id}"}, limit=1
    )
    if not offers:
        raise HTTPException(status_code=404, detail="Offer not found.")
    offer = offers[0]

    hrs = await supabase_gateway.select_rows(
        "hr_profiles", filters={"profile_id": f"eq.{principal.user_id}"}, limit=1
    )
    if not hrs:
        raise HTTPException(status_code=404, detail="HR profile not found.")
    hr_profile = hrs[0]

    cands = await supabase_gateway.select_rows(
        "candidates", filters={"id": f"eq.{offer['candidate_id']}"}, limit=1
    )
    ttl_hours = cands[0].get("auto_expire_access_hours", 72) if cands else 72
    expires_at = (datetime.now(timezone.utc) + timedelta(hours=ttl_hours)).isoformat()

    req_row = await supabase_gateway.insert_row(
        "consent_requests",
        {
            "offer_id": offer["id"],
            "candidate_id": offer["candidate_id"],
            "hr_profile_id": hr_profile["id"],
            "purpose": payload.purpose,
            "requested_fields": payload.requested_fields,
            "status": "pending",
            "expires_at": expires_at,
        },
    )
    await supabase_gateway.insert_row(
        "consent_access_logs",
        {
            "consent_request_id": req_row["id"],
            "offer_id": offer["id"],
            "actor_profile_id": principal.user_id,
            "action": "requested",
            "detail": f"Requested {ttl_hours}h access: {payload.purpose}",
        },
    )
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role="hr",
        event_category="consent",
        action="SALARY_CONSENT_REQUESTED",
        related_record_id=req_row["id"],
    )
    return {"consent_request": req_row}


@router.patch("/requests/{request_id}")
async def decide_consent_request(
    request_id: str,
    payload: ConsentDecisionRequest,
    principal: AuthenticatedPrincipal = Depends(require_roles("candidate", "admin")),
):
    rows = await supabase_gateway.select_rows(
        "consent_requests", filters={"id": f"eq.{request_id}"}, limit=1
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Consent request not found.")
    req_row = rows[0]

    if principal.role == "candidate":
        cands = await supabase_gateway.select_rows(
            "candidates", filters={"id": f"eq.{req_row['candidate_id']}"}, limit=1
        )
        if not cands or cands[0]["profile_id"] != principal.user_id:
            raise HTTPException(status_code=403, detail="Unauthorized to decide this consent request.")

    now = datetime.now(timezone.utc)
    expires_at = (
        (now + timedelta(hours=payload.expires_in_hours)).isoformat()
        if payload.status in ("approved_full", "approved_masked")
        else now.isoformat()
    )
    updated = await supabase_gateway.update_rows(
        "consent_requests",
        filters={"id": f"eq.{request_id}"},
        payload={
            "status": payload.status,
            "expires_at": expires_at,
            "responded_at": now.isoformat(),
        },
    )
    await supabase_gateway.insert_row(
        "consent_access_logs",
        {
            "consent_request_id": request_id,
            "offer_id": req_row["offer_id"],
            "actor_profile_id": principal.user_id,
            "action": payload.status,
            "detail": f"Consent status transitioned to {payload.status}.",
        },
    )
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role=principal.role,
        event_category="consent",
        action=f"SALARYSHIELD_{payload.status.upper()}",
        related_record_id=request_id,
        outcome="warning" if payload.status in ("declined", "revoked") else "success",
    )
    return {"consent_request": updated[0] if updated else None}


@router.get("/requests/{request_id}/logs")
async def get_consent_access_history(
    request_id: str,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    logs = await supabase_gateway.select_rows(
        "consent_access_logs",
        filters={"consent_request_id": f"eq.{request_id}"},
        order="created_at.asc",
        limit=200,
    )
    return {"items": logs}

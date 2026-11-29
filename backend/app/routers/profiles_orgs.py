from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..core.security import AuthenticatedPrincipal, get_current_principal, require_roles
from ..services.domain_helpers import append_ledger_event
from ..services.supabase_client import supabase_gateway

profiles_router = APIRouter(prefix="/api/profiles", tags=["Profiles"])
candidates_router = APIRouter(prefix="/api/candidates", tags=["Candidates"])
companies_router = APIRouter(prefix="/api/companies", tags=["Companies"])
hr_router = APIRouter(prefix="/api/hr", tags=["HR"])


@profiles_router.get("")
async def list_profiles(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    principal: AuthenticatedPrincipal = Depends(require_roles("admin")),
):
    rows = await supabase_gateway.select_rows(
        "profiles", order="created_at.desc", limit=page_size, offset=(page - 1) * page_size
    )
    return {"items": rows, "page": page, "page_size": page_size}


@profiles_router.patch("/{profile_id}/status")
async def update_account_status(
    profile_id: str,
    account_status: str,
    principal: AuthenticatedPrincipal = Depends(require_roles("admin")),
):
    if account_status not in ("active", "suspended"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid account status.")
    updated = await supabase_gateway.update_rows(
        "profiles", filters={"id": f"eq.{profile_id}"}, payload={"account_status": account_status}
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found.")
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role="admin",
        event_category="system",
        action=f"PROFILE_{account_status.upper()}",
        related_record_id=profile_id,
    )
    return {"profile": updated[0]}


@candidates_router.get("/me")
async def get_my_candidate_profile(
    principal: AuthenticatedPrincipal = Depends(require_roles("candidate")),
):
    rows = await supabase_gateway.select_rows(
        "candidates", filters={"profile_id": f"eq.{principal.user_id}"}, limit=1
    )
    return {"candidate": rows[0] if rows else None}


@candidates_router.put("/me/privacy")
async def update_candidate_privacy(
    payload: dict,
    principal: AuthenticatedPrincipal = Depends(require_roles("candidate")),
):
    allowed_fields = {
        "default_mask_salary",
        "default_mask_equity",
        "require_explicit_consent",
        "auto_expire_access_hours",
        "notify_on_hash_lookup",
    }
    clean = {k: v for k, v in payload.items() if k in allowed_fields}
    updated = await supabase_gateway.update_rows(
        "candidates", filters={"profile_id": f"eq.{principal.user_id}"}, payload=clean
    )
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role="candidate",
        event_category="consent",
        action="PRIVACY_PREFERENCES_UPDATED",
        related_record_id=principal.user_id,
        details=clean,
    )
    return {"candidate": updated[0] if updated else None}


@companies_router.get("")
async def list_companies(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    rows = await supabase_gateway.select_rows(
        "companies", order="created_at.desc", limit=page_size, offset=(page - 1) * page_size
    )
    return {"items": rows, "page": page, "page_size": page_size}


@hr_router.get("/me")
async def get_my_hr_profile(
    principal: AuthenticatedPrincipal = Depends(require_roles("hr")),
):
    rows = await supabase_gateway.select_rows(
        "hr_profiles", filters={"profile_id": f"eq.{principal.user_id}"}, limit=1
    )
    return {"hr_profile": rows[0] if rows else None}

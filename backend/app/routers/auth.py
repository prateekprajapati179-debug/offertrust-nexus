from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from ..core.security import (
    AuthenticatedPrincipal,
    get_current_principal,
    validate_registration_role,
)
from ..models.schemas import (
    LoginRequest,
    PasswordResetRequest,
    RegisterRequest,
    ResendVerificationRequest,
)
from ..services.domain_helpers import append_ledger_event
from ..services.supabase_client import supabase_gateway

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest):
    safe_role = validate_registration_role(payload.role)
    auth_res = await supabase_gateway.auth_signup(
        email=payload.email,
        password=payload.password,
        user_metadata={
            "full_name": payload.full_name,
            "role": safe_role,
            "organization": payload.organization,
        },
    )
    user_obj = auth_res.get("user") or {}
    user_id = user_obj.get("id")
    if user_id:
        await supabase_gateway.insert_row(
            "profiles",
            {
                "id": user_id,
                "email": payload.email.lower(),
                "full_name": payload.full_name,
                "role": safe_role,
                "organization": payload.organization,
                "email_verified": bool(user_obj.get("email_confirmed_at")),
            },
        )
        if safe_role == "candidate":
            await supabase_gateway.insert_row("candidates", {"profile_id": user_id})
        elif safe_role == "hr":
            domain = payload.email.split("@")[-1].lower()
            await supabase_gateway.insert_row(
                "hr_profiles",
                {
                    "profile_id": user_id,
                    "organization_name": payload.organization,
                    "work_domain": domain,
                },
            )

        await append_ledger_event(
            actor_id=user_id,
            actor_role=safe_role,
            event_category="system",
            action="USER_REGISTERED",
            related_record_id=user_id,
            details={"email": payload.email.lower(), "role": safe_role},
        )

    return {
        "user": user_obj,
        "session": auth_res.get("session"),
        "email_verification_required": not bool(user_obj.get("email_confirmed_at")),
    }


@router.post("/login")
async def login(payload: LoginRequest):
    session_data = await supabase_gateway.auth_login(payload.email, payload.password)
    user = session_data.get("user") or {}
    user_id = str(user.get("id") or "")
    profiles = await supabase_gateway.select_rows(
        "profiles", filters={"id": f"eq.{user_id}"}, limit=1
    )
    if not profiles:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found.")
    profile = profiles[0]
    if profile.get("account_status") == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account suspended by platform governance.",
        )

    await append_ledger_event(
        actor_id=user_id,
        actor_role=str(profile.get("role", "candidate")),
        event_category="system",
        action="USER_LOGIN",
        related_record_id=user_id,
    )
    return {
        "access_token": session_data.get("access_token"),
        "refresh_token": session_data.get("refresh_token"),
        "expires_in": session_data.get("expires_in"),
        "profile": profile,
    }


@router.post("/logout")
async def logout(principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    await supabase_gateway.auth_logout(principal.raw_token)
    await append_ledger_event(
        actor_id=principal.user_id,
        actor_role=principal.role,
        event_category="system",
        action="USER_LOGOUT",
        related_record_id=principal.user_id,
    )
    return {"ok": True}


@router.post("/password-reset")
async def password_reset(payload: PasswordResetRequest):
    await supabase_gateway.auth_recover_password(payload.email, payload.redirect_to)
    return {"ok": True, "message": "If an account exists, a password recovery email has been dispatched."}


@router.post("/resend-verification")
async def resend_verification(payload: ResendVerificationRequest):
    await supabase_gateway.auth_resend_verification(payload.email)
    return {"ok": True, "message": "Verification email dispatch requested."}


@router.get("/me")
async def get_me(principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    profiles = await supabase_gateway.select_rows(
        "profiles", filters={"id": f"eq.{principal.user_id}"}, limit=1
    )
    return {"principal": principal.__dict__, "profile": profiles[0] if profiles else None}

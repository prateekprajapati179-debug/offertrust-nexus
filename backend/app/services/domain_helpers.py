from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from typing import Any

from ..core.security import AuthenticatedPrincipal
from .supabase_client import supabase_gateway
from .trust_ledger import create_audit_event


def sanitize_filename(raw_name: str) -> str:
    base = raw_name.split("/")[-1].split("\\")[-1]
    cleaned = re.sub(r"[^A-Za-z0-9._\-]", "_", base).strip("._")
    return cleaned or f"document_{uuid.uuid4().hex[:8]}.pdf"


def is_salary_consent_active(
    *,
    offer_id: str,
    hr_profile_id: str | None,
    consent_requests: list[dict[str, Any]],
) -> bool:
    if not hr_profile_id:
        return False
    now = datetime.now(timezone.utc)
    for req in consent_requests:
        if (
            req.get("offer_id") == offer_id
            and req.get("hr_profile_id") == hr_profile_id
            and req.get("status") == "approved_full"
        ):
            exp_raw = str(req.get("expires_at") or "")
            try:
                exp_dt = datetime.fromisoformat(exp_raw.replace("Z", "+00:00"))
                if exp_dt > now:
                    return True
            except ValueError:
                continue
    return False


def apply_salary_shield(
    offer: dict[str, Any],
    *,
    principal: AuthenticatedPrincipal | None,
    candidate_profile_id: str | None,
    company_owner_id: str | None,
    hr_profile_id: str | None,
    consent_requests: list[dict[str, Any]],
) -> dict[str, Any]:
    """Backend SalaryShield enforcement: strips CTC, fixed/variable salary, equity & bonus unless authorized."""
    out = dict(offer)
    authorized = False
    if principal:
        if principal.role == "admin":
            authorized = True
        elif principal.role == "candidate" and candidate_profile_id == principal.user_id:
            authorized = True
        elif principal.role == "company" and company_owner_id == principal.user_id:
            authorized = True
        elif principal.role == "hr":
            authorized = is_salary_consent_active(
                offer_id=str(offer["id"]),
                hr_profile_id=hr_profile_id,
                consent_requests=consent_requests,
            )

    if not authorized:
        out["ctc_amount"] = None
        out["fixed_salary"] = None
        out["variable_salary"] = None
        out["equity_grant"] = None
        out["signing_bonus"] = None
        out["salary_redacted"] = True
    else:
        out["salary_redacted"] = False
    return out


async def append_ledger_event(
    *,
    actor_id: str,
    actor_role: str,
    event_category: str,
    action: str,
    related_record_id: str,
    outcome: str = "success",
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    existing = await supabase_gateway.select_rows(
        "audit_logs", order="seq_index.asc", limit=1000
    )
    evt = create_audit_event(
        existing,
        event_id=f"EVT-{uuid.uuid4().hex[:12].upper()}",
        actor_id=actor_id,
        actor_role=actor_role,
        event_category=event_category,
        action=action,
        related_record_id=related_record_id,
        outcome=outcome,
        details=details,
    )
    return await supabase_gateway.insert_row("audit_logs", evt)

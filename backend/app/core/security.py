from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Iterable

from fastapi import Depends, Header, HTTPException, Request, status

from .config import get_settings

try:
    import jwt  # PyJWT
except ImportError:  # pragma: no cover
    jwt = None  # type: ignore


ALLOWED_SELF_REGISTER_ROLES = {"candidate", "hr", "company"}
ALL_ROLES = {"candidate", "hr", "company", "admin"}


@dataclass(frozen=True)
class AuthenticatedPrincipal:
    user_id: str
    email: str
    role: str
    full_name: str
    organization: str
    email_verified: bool
    raw_token: str


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding window rate limiter keyed by client IP."""

    def __init__(self, max_requests: int = 120, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._hits[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                return False
            q.append(now)
            return True


rate_limiter = SlidingWindowRateLimiter()


def enforce_rate_limit(request: Request) -> None:
    settings = get_settings()
    rate_limiter.max_requests = settings.rate_limit_requests
    rate_limiter.window_seconds = settings.rate_limit_window_seconds
    client_ip = request.client.host if request.client else "unknown"
    if not rate_limiter.check(client_ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Please retry after a short pause.",
        )


def decode_supabase_jwt(token: str) -> dict:
    settings = get_settings()
    if jwt is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="PyJWT dependency is not installed in this Python environment.",
        )
    if not settings.supabase_jwt_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SUPABASE_JWT_SECRET is not configured on the server.",
        )
    try:
        payload = jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
        )
        return payload
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        )


async def get_current_principal(
    authorization: str | None = Header(default=None),
) -> AuthenticatedPrincipal:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer authentication token.",
        )
    token = authorization[7:].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Empty authentication token.",
        )

    claims = decode_supabase_jwt(token)
    user_id = str(claims.get("sub") or "")
    email = str(claims.get("email") or "").lower()
    app_meta = claims.get("app_metadata") or {}
    user_meta = claims.get("user_metadata") or {}

    # Trust app_metadata.role (server-controlled) over user_metadata; never trust client self-claim of admin
    role = str(app_meta.get("role") or user_meta.get("role") or "candidate").lower()
    if role not in ALL_ROLES:
        role = "candidate"

    if not user_id or not email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing required subject or email claims.",
        )

    return AuthenticatedPrincipal(
        user_id=user_id,
        email=email,
        role=role,
        full_name=str(user_meta.get("full_name") or email.split("@")[0]),
        organization=str(user_meta.get("organization") or "Independent"),
        email_verified=bool(claims.get("email_confirmed_at") or user_meta.get("email_verified")),
        raw_token=token,
    )


def require_roles(*allowed_roles: str):
    allowed = set(allowed_roles)

    async def _dependency(
        principal: AuthenticatedPrincipal = Depends(get_current_principal),
    ) -> AuthenticatedPrincipal:
        if principal.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{principal.role}' is not authorized for this resource.",
            )
        return principal

    return _dependency


def validate_registration_role(requested_role: str) -> str:
    normalized = requested_role.strip().lower()
    if normalized == "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Self-registration with Administrator privileges is strictly prohibited.",
        )
    if normalized not in ALLOWED_SELF_REGISTER_ROLES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Role must be one of: candidate, hr, company.",
        )
    return normalized

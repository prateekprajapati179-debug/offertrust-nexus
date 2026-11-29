from __future__ import annotations

from typing import Any
import httpx
from fastapi import HTTPException, status

from ..core.config import get_settings


class SupabaseGateway:
    """
    Real Supabase Auth, PostgREST, and Private Storage gateway.
    Never simulates a successful database connection when credentials are absent.
    """

    def __init__(self) -> None:
        self.settings = get_settings()

    def ensure_configured(self) -> None:
        missing: list[str] = []
        if not self.settings.supabase_url:
            missing.append("SUPABASE_URL")
        if not self.settings.supabase_anon_key:
            missing.append("SUPABASE_ANON_KEY")
        if not self.settings.supabase_service_role_key:
            missing.append("SUPABASE_SERVICE_ROLE_KEY")
        if missing:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Supabase backend connection is not configured. Missing required environment "
                    f"variables: {', '.join(missing)}."
                ),
            )

    def _service_headers(self) -> dict[str, str]:
        self.ensure_configured()
        return {
            "apikey": self.settings.supabase_service_role_key,
            "Authorization": f"Bearer {self.settings.supabase_service_role_key}",
            "Content-Type": "application/json",
        }

    def _anon_headers(self, user_jwt: str | None = None) -> dict[str, str]:
        self.ensure_configured()
        headers = {
            "apikey": self.settings.supabase_anon_key,
            "Content-Type": "application/json",
        }
        if user_jwt:
            headers["Authorization"] = f"Bearer {user_jwt}"
        return headers

    async def auth_signup(self, email: str, password: str, user_metadata: dict[str, Any]) -> dict[str, Any]:
        self.ensure_configured()
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{self.settings.supabase_url}/auth/v1/signup",
                headers=self._anon_headers(),
                json={"email": email, "password": password, "data": user_metadata},
            )
            data = resp.json()
            if resp.status_code >= 400:
                raise HTTPException(status_code=resp.status_code, detail=data.get("msg") or "Signup failed.")
            return data

    async def auth_login(self, email: str, password: str) -> dict[str, Any]:
        self.ensure_configured()
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{self.settings.supabase_url}/auth/v1/token?grant_type=password",
                headers=self._anon_headers(),
                json={"email": email, "password": password},
            )
            data = resp.json()
            if resp.status_code >= 400:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=data.get("error_description") or "Invalid credentials.")
            return data

    async def auth_logout(self, user_jwt: str) -> None:
        self.ensure_configured()
        async with httpx.AsyncClient(timeout=15.0) as client:
            await client.post(
                f"{self.settings.supabase_url}/auth/v1/logout",
                headers=self._anon_headers(user_jwt),
            )

    async def auth_recover_password(self, email: str, redirect_to: str | None = None) -> None:
        self.ensure_configured()
        payload: dict[str, Any] = {"email": email}
        if redirect_to:
            payload["redirect_to"] = redirect_to
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{self.settings.supabase_url}/auth/v1/recover",
                headers=self._anon_headers(),
                json=payload,
            )
            if resp.status_code >= 400:
                raise HTTPException(status_code=resp.status_code, detail="Password reset request failed.")

    async def auth_resend_verification(self, email: str) -> None:
        self.ensure_configured()
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{self.settings.supabase_url}/auth/v1/resend",
                headers=self._anon_headers(),
                json={"type": "signup", "email": email},
            )
            if resp.status_code >= 400:
                raise HTTPException(status_code=resp.status_code, detail="Resend verification failed.")

    async def select_rows(
        self,
        table: str,
        *,
        filters: dict[str, str] | None = None,
        order: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[dict[str, Any]]:
        self.ensure_configured()
        params: dict[str, str] = {"select": "*", "limit": str(limit), "offset": str(offset)}
        if order:
            params["order"] = order
        if filters:
            params.update(filters)
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(
                f"{self.settings.supabase_url}/rest/v1/{table}",
                headers=self._service_headers(),
                params=params,
            )
            if resp.status_code >= 400:
                raise HTTPException(status_code=500, detail=f"Database query error on {table}.")
            return resp.json()

    async def insert_row(self, table: str, payload: dict[str, Any]) -> dict[str, Any]:
        self.ensure_configured()
        headers = {**self._service_headers(), "Prefer": "return=representation"}
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{self.settings.supabase_url}/rest/v1/{table}",
                headers=headers,
                json=payload,
            )
            if resp.status_code >= 400:
                raise HTTPException(status_code=400, detail=f"Database insert error on {table}: {resp.text}")
            rows = resp.json()
            return rows[0] if isinstance(rows, list) and rows else rows

    async def update_rows(
        self,
        table: str,
        *,
        filters: dict[str, str],
        payload: dict[str, Any],
    ) -> list[dict[str, Any]]:
        self.ensure_configured()
        headers = {**self._service_headers(), "Prefer": "return=representation"}
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.patch(
                f"{self.settings.supabase_url}/rest/v1/{table}",
                headers=headers,
                params=filters,
                json=payload,
            )
            if resp.status_code >= 400:
                raise HTTPException(status_code=400, detail=f"Database update error on {table}.")
            return resp.json()

    async def upload_private_object(
        self, *, object_path: str, file_bytes: bytes, content_type: str
    ) -> str:
        self.ensure_configured()
        headers = {
            "apikey": self.settings.supabase_service_role_key,
            "Authorization": f"Bearer {self.settings.supabase_service_role_key}",
            "Content-Type": content_type,
            "x-upsert": "false",
        }
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{self.settings.supabase_url}/storage/v1/object/{self.settings.storage_bucket}/{object_path}",
                headers=headers,
                content=file_bytes,
            )
            if resp.status_code >= 400:
                raise HTTPException(status_code=500, detail="Failed to store private offer document.")
            return object_path

    async def create_signed_url(self, *, object_path: str, expires_in: int | None = None) -> str:
        self.ensure_configured()
        ttl = expires_in or self.settings.signed_url_ttl_seconds
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{self.settings.supabase_url}/storage/v1/object/sign/{self.settings.storage_bucket}/{object_path}",
                headers=self._service_headers(),
                json={"expiresIn": ttl},
            )
            if resp.status_code >= 400:
                raise HTTPException(status_code=500, detail="Unable to generate signed document URL.")
            data = resp.json()
            signed = data.get("signedURL") or data.get("signedUrl") or ""
            return f"{self.settings.supabase_url}/storage/v1{signed}" if signed.startswith("/") else signed


supabase_gateway = SupabaseGateway()

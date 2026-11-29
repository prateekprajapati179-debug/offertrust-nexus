from __future__ import annotations

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .core.config import get_settings
from .core.security import enforce_rate_limit
from .routers import (
    auth,
    consent,
    documents,
    governance,
    issuer,
    offers,
    profiles_orgs,
    verification,
)

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="2.0.0",
    description="OFFERTRUST NEXUS FastAPI + Supabase Cryptographic Recruitment Verification Backend",
    dependencies=[Depends(enforce_rate_limit)],
)

# Strictly avoid wildcard '*' on authenticated endpoints
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(Exception)
async def safe_exception_handler(_request: Request, exc: Exception):
    # Return safe generic error messages without leaking stack traces or DB internals
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal verification service error occurred."},
    )


@app.get("/health")
async def health():
    return {
        "ok": True,
        "backend": "fastapi",
        "supabase_configured": settings.supabase_configured,
        "jwt_secret_configured": bool(settings.supabase_jwt_secret),
        "storage_bucket": settings.storage_bucket,
    }


app.include_router(auth.router)
app.include_router(profiles_orgs.profiles_router)
app.include_router(profiles_orgs.candidates_router)
app.include_router(profiles_orgs.companies_router)
app.include_router(profiles_orgs.hr_router)
app.include_router(offers.router)
app.include_router(documents.router)
app.include_router(verification.router)
app.include_router(issuer.router)
app.include_router(consent.router)
app.include_router(governance.fraud_router)
app.include_router(governance.evidence_router)
app.include_router(governance.appeals_router)
app.include_router(governance.audit_router)
app.include_router(governance.fraudgraph_router)

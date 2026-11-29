from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, EmailStr, Field, field_validator


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: Literal["candidate", "hr", "company", "admin"] = "candidate"
    organization: str = Field(default="Independent Candidate", max_length=160)

    @field_validator("password")
    @classmethod
    def password_strength(cls, v: str) -> str:
        if not any(ch.isdigit() for ch in v):
            raise ValueError("Password must contain at least one digit.")
        return v


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class PasswordResetRequest(BaseModel):
    email: EmailStr
    redirect_to: str | None = None


class ResendVerificationRequest(BaseModel):
    email: EmailStr


class CreateOfferRequest(BaseModel):
    candidate_email: EmailStr | None = None
    claimed_company_name: str = Field(min_length=2, max_length=160)
    claimed_company_domain: str = Field(min_length=3, max_length=120)
    role_title: str = Field(min_length=2, max_length=160)
    department: str = Field(default="Engineering", max_length=120)
    ctc_amount: float = Field(gt=0)
    fixed_salary: float = Field(gt=0)
    variable_salary: float = Field(default=0, ge=0)
    equity_grant: str = Field(default="", max_length=200)
    signing_bonus: float = Field(default=0, ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=6)
    joining_date: str | None = None
    expiry_date: str | None = None


class CompanyKybSubmitRequest(BaseModel):
    company_name: str = Field(min_length=2, max_length=160)
    domain: str = Field(min_length=3, max_length=120)
    registration_id: str = Field(min_length=3, max_length=80)


class CompanyKybDecisionRequest(BaseModel):
    kyb_status: Literal["verified", "rejected"]
    dns_txt_verified: bool = True


class SignOfferRequest(BaseModel):
    private_key_pem: str = Field(min_length=40, max_length=4096)


class ConsentCreateRequest(BaseModel):
    offer_id: str = Field(min_length=1)
    purpose: str = Field(min_length=5, max_length=400)
    requested_fields: list[str] = Field(
        default_factory=lambda: ["Offer Authenticity", "Role Title", "CTC", "Fixed Salary"]
    )


class ConsentDecisionRequest(BaseModel):
    status: Literal["approved_full", "approved_masked", "declined", "revoked"]
    expires_in_hours: int = Field(default=72, ge=1, le=720)


class FraudReportCreateRequest(BaseModel):
    offer_id: str | None = None
    submitted_file_name: str = Field(min_length=1, max_length=255)
    submitted_sha256: str = Field(min_length=64, max_length=64)
    claimed_company: str = Field(min_length=2, max_length=160)
    severity: Literal["medium", "high", "critical"] = "high"
    anomalies: list[str] = Field(default_factory=list)


class FraudDecisionRequest(BaseModel):
    status: Literal["investigating", "confirmed_fraud", "cleared"]
    decision_reason: str = Field(min_length=5, max_length=1000)
    blacklist_sha256: bool = False
    manual_review_confirmed: bool = False


class AppealCreateRequest(BaseModel):
    fraud_report_id: str | None = None
    offer_id: str | None = None
    reason: str = Field(min_length=10, max_length=1200)


class AppealReviewRequest(BaseModel):
    status: Literal["upheld", "denied"]
    resolution_note: str = Field(min_length=5, max_length=1000)


class PaginationParams(BaseModel):
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)

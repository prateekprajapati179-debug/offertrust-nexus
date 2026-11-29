from __future__ import annotations

import hashlib
import os
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.services import crypto_dna, forensics, trust_ledger  # noqa: E402

try:
    from fastapi.testclient import TestClient
    import jwt
    from app.core.security import validate_registration_role
    from app.main import app
    from app.services.domain_helpers import apply_salary_shield

    HAS_FASTAPI_STACK = True
except ImportError:
    HAS_FASTAPI_STACK = False

HAS_CRYPTOGRAPHY = getattr(crypto_dna, "HAS_CRYPTOGRAPHY", False)


def _make_minimal_pdf(text_lines: list[str], extra_eof: bool = False, producer: str = "OFFERTRUST Signer") -> bytes:
    body_text = "\n".join(text_lines)
    pdf = (
        f"%PDF-1.4\n"
        f"1 0 obj\n<< /Producer ({producer}) >>\nendobj\n"
        f"2 0 obj\n<< /Length {len(body_text)} >>\nstream\n"
        f"{body_text}\n"
        f"endstream\nendobj\n"
        f"%%EOF\n"
    ).encode("utf-8")
    if extra_eof:
        pdf += b"% Incremental modification\n%%EOF\n"
    return pdf


class TestOfferTrustPurePythonCore(unittest.TestCase):
    """Pure-Python backend tests (executable even without optional pip dependencies)."""

    def test_04_duplicate_pdf_sha256_hashing_uses_bytes_not_filename(self):
        pdf_bytes_a = _make_minimal_pdf(["Offer ID: OTN-2026-8841", "Fixed Salary: $195,000"])
        pdf_bytes_b = bytes(pdf_bytes_a)  # identical bytes, could be uploaded as any filename
        pdf_bytes_c = _make_minimal_pdf(["Offer ID: OTN-2026-8841", "Fixed Salary: $245,000"])

        hash_a = crypto_dna.compute_sha256_bytes(pdf_bytes_a)
        hash_b = crypto_dna.compute_sha256_bytes(pdf_bytes_b)
        hash_c = crypto_dna.compute_sha256_bytes(pdf_bytes_c)

        self.assertEqual(len(hash_a), 64)
        self.assertEqual(hash_a, hashlib.sha256(pdf_bytes_a).hexdigest())
        self.assertEqual(hash_a, hash_b)
        self.assertNotEqual(hash_a, hash_c)

    def test_05_modified_document_mismatch_and_structural_detection(self):
        orig_text = "Company: Northstar Cloud\nCandidate: Aarav Mehta\nFixed Salary: $195,000\nCTC: $235,000"
        reformatted_text = "  Company:   Northstar Cloud \n Candidate: Aarav Mehta \n Fixed Salary: $195,000 \n CTC: $235,000  "
        modified_text = "Company: Northstar Cloud\nCandidate: Aarav Mehta\nFixed Salary: $245,000\nCTC: $285,000"

        self.assertEqual(
            crypto_dna.compute_normalized_text_hash(orig_text),
            crypto_dna.compute_normalized_text_hash(reformatted_text),
        )
        self.assertNotEqual(
            crypto_dna.compute_normalized_text_hash(orig_text),
            crypto_dna.compute_normalized_text_hash(modified_text),
        )

        sim = crypto_dna.compute_jaccard_similarity(orig_text, modified_text)
        self.assertGreater(sim, 0.5)
        self.assertLess(sim, 1.0)

        diff = crypto_dna.compute_line_diff(orig_text, modified_text)
        added_lines = [d["line"] for d in diff if d["type"] == "added"]
        self.assertTrue(any("$245,000" in line for line in added_lines))

    def test_06_offerforensics_field_extraction_and_non_accusatory_indicators(self):
        pdf = _make_minimal_pdf(
            [
                "Offer ID: OTN-2026-4118",
                "Company: Meridian FinTech Labs",
                "Candidate: Priya Nair",
                "Designation: Principal Product Engineer",
                "CTC: $250,000",
                "Fixed Salary: $210,000",
                "Variable Salary: $40,000",
                "Joining Date: 2026-12-01",
            ],
            extra_eof=True,
            producer="Desktop PDF Editor",
        )
        res = forensics.analyze_offer_forensics(
            file_bytes=pdf,
            mime_type="application/pdf",
            baseline_fields={"fixed_salary": "$165,000"},
        )
        self.assertEqual(res.fields.company_name, "Meridian FinTech Labs")
        self.assertEqual(res.fields.candidate_name, "Priya Nair")
        self.assertEqual(res.fields.job_designation, "Principal Product Engineer")
        self.assertEqual(res.fields.fixed_salary, "$210,000")
        self.assertEqual(res.fields.offer_id, "OTN-2026-4118")
        self.assertTrue(res.has_incremental_updates)
        self.assertEqual(res.eof_count, 2)
        indicator_ids = {i["id"] for i in res.risk_indicators}
        self.assertIn("IND_MULTI_EOF", indicator_ids)
        self.assertIn("IND_SALARY_MISMATCH", indicator_ids)
        self.assertIn("do not automatically classify", res.advisory_summary.lower())

    def test_11_audit_log_chain_integrity_and_tamper_detection(self):
        chain: list[dict] = []
        chain.append(
            trust_ledger.create_audit_event(
                chain,
                event_id="EVT-0001",
                actor_id="usr-1",
                actor_role="company",
                event_category="issuance",
                action="OFFER_CREATED",
                related_record_id="OTN-2026-8841",
            )
        )
        chain.append(
            trust_ledger.create_audit_event(
                chain,
                event_id="EVT-0002",
                actor_id="usr-2",
                actor_role="candidate",
                event_category="consent",
                action="CONSENT_GRANTED",
                related_record_id="OTN-2026-8841",
            )
        )
        intact = trust_ledger.verify_audit_chain(chain)
        self.assertTrue(intact["intact"])
        self.assertEqual(intact["verified_events"], 2)

        # Tamper with event 0 action without updating hash
        tampered = [dict(chain[0]), dict(chain[1])]
        tampered[0]["action"] = "OFFER_DELETED"
        broken = trust_ledger.verify_audit_chain(tampered)
        self.assertFalse(broken["intact"])
        self.assertEqual(broken["broken_at_index"], 0)
        self.assertEqual(broken["broken_event_id"], "EVT-0001")


@unittest.skipUnless(HAS_CRYPTOGRAPHY, "cryptography library not installed")
class TestOfferTrustEd25519(unittest.TestCase):
    def test_07_ed25519_signing_and_verification(self):
        kp = crypto_dna.generate_ed25519_keypair()
        canonical = crypto_dna.build_canonical_offer_payload(
            offer_code="OTN-2026-8841",
            company_domain="northstar-cloud.demo",
            candidate_email="aarav@example.com",
            role_title="Staff Engineer",
            ctc_amount=235000.0,
            issued_date="2026-11-04",
            sha256_hash="a" * 64,
        )
        sig = crypto_dna.sign_canonical_payload(kp.private_key_pem, canonical)
        self.assertTrue(crypto_dna.verify_canonical_signature(kp.public_key_pem, canonical, sig))

        altered = crypto_dna.build_canonical_offer_payload(
            offer_code="OTN-2026-8841",
            company_domain="northstar-cloud.demo",
            candidate_email="aarav@example.com",
            role_title="Staff Engineer",
            ctc_amount=295000.0,
            issued_date="2026-11-04",
            sha256_hash="a" * 64,
        )
        self.assertFalse(crypto_dna.verify_canonical_signature(kp.public_key_pem, altered, sig))


@unittest.skipUnless(HAS_FASTAPI_STACK, "FastAPI test stack not installed in current container")
class TestOfferTrustFastApiEndpoints(unittest.TestCase):
    """Full Module 13 FastAPI + RBAC + SalaryShield + Fraud/Appeal endpoint tests."""

    @classmethod
    def setUpClass(cls):
        os.environ.setdefault("SUPABASE_JWT_SECRET", "test-only-jwt-secret-key-32-chars-min")
        cls.jwt_secret = os.environ["SUPABASE_JWT_SECRET"]
        cls.client = TestClient(app)

    def _bearer(self, user_id: str, email: str, role: str) -> dict[str, str]:
        token = jwt.encode(
            {
                "sub": user_id,
                "email": email,
                "aud": "authenticated",
                "app_metadata": {"role": role},
                "user_metadata": {"full_name": f"Test {role}", "role": role},
                "exp": int((datetime.now(timezone.utc) + timedelta(hours=1)).timestamp()),
            },
            self.jwt_secret,
            algorithm="HS256",
        )
        return {"Authorization": f"Bearer {token}"}

    def test_01_valid_candidate_registration_and_login(self):
        with patch("app.routers.auth.supabase_gateway.auth_signup", new=AsyncMock(return_value={
            "user": {"id": "cand-uuid-1", "email": "cand@example.com", "email_confirmed_at": None},
            "session": None,
        })), patch("app.routers.auth.supabase_gateway.insert_row", new=AsyncMock(return_value={"id": "cand-uuid-1"})), \
             patch("app.routers.auth.append_ledger_event", new=AsyncMock(return_value={})):
            res = self.client.post(
                "/api/auth/register",
                json={
                    "full_name": "Aarav Mehta",
                    "email": "cand@example.com",
                    "password": "Password1",
                    "role": "candidate",
                },
            )
            self.assertEqual(res.status_code, 201)
            self.assertTrue(res.json()["email_verification_required"])

        with patch("app.routers.auth.supabase_gateway.auth_login", new=AsyncMock(return_value={
            "access_token": "tok-123",
            "refresh_token": "ref-123",
            "expires_in": 3600,
            "user": {"id": "cand-uuid-1", "email": "cand@example.com"},
        })), patch("app.routers.auth.supabase_gateway.select_rows", new=AsyncMock(return_value=[
            {"id": "cand-uuid-1", "email": "cand@example.com", "role": "candidate", "account_status": "active"}
        ])), patch("app.routers.auth.append_ledger_event", new=AsyncMock(return_value={})):
            res = self.client.post(
                "/api/auth/login",
                json={"email": "cand@example.com", "password": "Password1"},
            )
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.json()["profile"]["role"], "candidate")

    def test_02_rejection_of_admin_self_registration(self):
        res = self.client.post(
            "/api/auth/register",
            json={
                "full_name": "Malicious User",
                "email": "attacker@example.com",
                "password": "Password1",
                "role": "admin",
            },
        )
        self.assertEqual(res.status_code, 403)
        self.assertIn("prohibited", res.json()["detail"].lower())

    def test_03_protected_endpoint_rbac(self):
        unauth = self.client.get("/api/audit/verify")
        self.assertEqual(unauth.status_code, 401)

        cand_headers = self._bearer("cand-1", "cand@example.com", "candidate")
        forbidden = self.client.get("/api/audit/verify", headers=cand_headers)
        self.assertEqual(forbidden.status_code, 403)

    def test_08_public_qr_passport_hides_confidential_pii_and_salary(self):
        offer_row = {
            "id": "off-1",
            "passport_id": "OTP-2026-8841",
            "offer_code": "OTN-2026-8841",
            "claimed_company_name": "Northstar Cloud Systems",
            "claimed_company_domain": "northstar-cloud.demo",
            "role_title": "Staff Infrastructure Engineer",
            "department": "Core Infrastructure",
            "issued_date": "2026-11-04",
            "expiry_date": "2026-12-31",
            "status": "verified",
            "issuer_confirmation_status": "verified",
            "ctc_amount": 235000,
            "fixed_salary": 195000,
            "candidate_id": "cand-1",
            "lifecycle_timeline": [],
        }
        with patch("app.routers.issuer.supabase_gateway.select_rows", new=AsyncMock(side_effect=[
            [offer_row],
            [],
            [{"sha256_hash": "a" * 64}],
        ])):
            res = self.client.get("/api/issuer/passport/OTP-2026-8841")
            self.assertEqual(res.status_code, 200)
            body = res.json()["passport"]
            serialized = str(body)
            self.assertNotIn("235000", serialized)
            self.assertNotIn("195000", serialized)
            self.assertNotIn("candidate_id", body)
            self.assertNotIn("ctc_amount", body)
            self.assertNotIn("fixed_salary", body)

    def test_09_salaryshield_consent_enforcement(self):
        from app.core.security import AuthenticatedPrincipal

        offer = {
            "id": "off-1",
            "ctc_amount": 240000,
            "fixed_salary": 195000,
            "variable_salary": 45000,
            "equity_grant": "10,000 RSUs",
            "signing_bonus": 15000,
        }
        hr_principal = AuthenticatedPrincipal(
            user_id="hr-u-1",
            email="hr@example.com",
            role="hr",
            full_name="HR",
            organization="Org",
            email_verified=True,
            raw_token="t",
        )
        # No consent -> redacted
        masked = apply_salary_shield(
            offer,
            principal=hr_principal,
            candidate_profile_id="cand-u-1",
            company_owner_id="comp-u-1",
            hr_profile_id="hr-prof-1",
            consent_requests=[],
        )
        self.assertTrue(masked["salary_redacted"])
        self.assertIsNone(masked["ctc_amount"])
        self.assertIsNone(masked["fixed_salary"])

        # Active approved_full consent -> disclosed
        future = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
        disclosed = apply_salary_shield(
            offer,
            principal=hr_principal,
            candidate_profile_id="cand-u-1",
            company_owner_id="comp-u-1",
            hr_profile_id="hr-prof-1",
            consent_requests=[
                {
                    "offer_id": "off-1",
                    "hr_profile_id": "hr-prof-1",
                    "status": "approved_full",
                    "expires_at": future,
                }
            ],
        )
        self.assertFalse(disclosed["salary_redacted"])
        self.assertEqual(disclosed["ctc_amount"], 240000)

    def test_10_fraud_report_and_appeal_workflow(self):
        cand_headers = self._bearer("cand-1", "cand@example.com", "candidate")
        admin_headers = self._bearer("admin-1", "admin@example.com", "admin")

        with patch("app.routers.governance.supabase_gateway.insert_row", new=AsyncMock(return_value={
            "id": "fr-1", "status": "open", "submitted_sha256": "b" * 64
        })), patch("app.routers.governance.append_ledger_event", new=AsyncMock(return_value={})):
            fr_res = self.client.post(
                "/api/fraud/reports",
                headers=cand_headers,
                json={
                    "submitted_file_name": "edited.pdf",
                    "submitted_sha256": "b" * 64,
                    "claimed_company": "Meridian FinTech",
                    "severity": "high",
                    "anomalies": ["Salary mismatch"],
                },
            )
            self.assertEqual(fr_res.status_code, 201)

        # Blacklisting without manual_review_confirmed must be rejected
        bad_decision = self.client.patch(
            "/api/fraud/reports/fr-1/decision",
            headers=admin_headers,
            json={
                "status": "confirmed_fraud",
                "decision_reason": "Automated flag",
                "blacklist_sha256": True,
                "manual_review_confirmed": False,
            },
        )
        self.assertEqual(bad_decision.status_code, 400)

        with patch("app.routers.governance.supabase_gateway.insert_row", new=AsyncMock(return_value={
            "id": "apl-1", "status": "pending"
        })), patch("app.routers.governance.append_ledger_event", new=AsyncMock(return_value={})):
            apl_res = self.client.post(
                "/api/appeals",
                headers=cand_headers,
                json={"fraud_report_id": "fr-1", "reason": "Original offer hash verified by HR team."},
            )
            self.assertEqual(apl_res.status_code, 201)


if __name__ == "__main__":
    unittest.main()

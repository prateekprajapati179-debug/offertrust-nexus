-- OFFERTRUST NEXUS: Initial Relational Schema (17 Tables)
-- Run in Supabase SQL Editor or via `supabase db push`

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. profiles (mirrors auth.users; self-assignment of admin is blocked by RLS & API)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('candidate', 'hr', 'company', 'admin')) DEFAULT 'candidate',
  organization TEXT NOT NULL DEFAULT 'Independent Candidate',
  title TEXT NOT NULL DEFAULT 'Verified Member',
  avatar_url TEXT,
  account_status TEXT NOT NULL CHECK (account_status IN ('active', 'suspended')) DEFAULT 'active',
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. candidates
CREATE TABLE IF NOT EXISTS public.candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  headline TEXT DEFAULT '',
  default_mask_salary BOOLEAN NOT NULL DEFAULT TRUE,
  default_mask_equity BOOLEAN NOT NULL DEFAULT TRUE,
  require_explicit_consent BOOLEAN NOT NULL DEFAULT TRUE,
  auto_expire_access_hours INTEGER NOT NULL DEFAULT 72 CHECK (auto_expire_access_hours BETWEEN 1 AND 720),
  notify_on_hash_lookup BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TRIGGER trg_candidates_updated_at BEFORE UPDATE ON public.candidates
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. companies
CREATE TABLE IF NOT EXISTS public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  company_name TEXT NOT NULL,
  domain TEXT NOT NULL UNIQUE,
  registration_id TEXT NOT NULL UNIQUE,
  dns_txt_verified BOOLEAN NOT NULL DEFAULT FALSE,
  kyb_status TEXT NOT NULL CHECK (kyb_status IN ('pending', 'verified', 'rejected')) DEFAULT 'pending',
  public_key_pem TEXT,
  key_fingerprint TEXT,
  is_synthetic_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_companies_kyb_status ON public.companies(kyb_status);
CREATE TRIGGER trg_companies_updated_at BEFORE UPDATE ON public.companies
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. hr_profiles
CREATE TABLE IF NOT EXISTS public.hr_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  organization_name TEXT NOT NULL,
  work_domain TEXT NOT NULL,
  verifier_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TRIGGER trg_hr_profiles_updated_at BEFORE UPDATE ON public.hr_profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. offers
CREATE TABLE IF NOT EXISTS public.offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_code TEXT NOT NULL UNIQUE,
  passport_id TEXT NOT NULL UNIQUE,
  candidate_id UUID NOT NULL REFERENCES public.candidates(id) ON DELETE RESTRICT,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  claimed_company_name TEXT NOT NULL,
  claimed_company_domain TEXT NOT NULL,
  role_title TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'Engineering',
  ctc_amount NUMERIC(14, 2),
  fixed_salary NUMERIC(14, 2),
  variable_salary NUMERIC(14, 2) DEFAULT 0,
  equity_grant TEXT,
  signing_bonus NUMERIC(14, 2) DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  issued_date DATE NOT NULL,
  joining_date DATE,
  expiry_date DATE,
  status TEXT NOT NULL CHECK (status IN ('verified', 'pending', 'flagged', 'revoked')) DEFAULT 'pending',
  issuer_confirmation_status TEXT NOT NULL CHECK (issuer_confirmation_status IN ('verified', 'pending', 'unavailable')) DEFAULT 'pending',
  risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
  lifecycle_timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_synthetic_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_offers_candidate_id ON public.offers(candidate_id);
CREATE INDEX IF NOT EXISTS idx_offers_company_id ON public.offers(company_id);
CREATE INDEX IF NOT EXISTS idx_offers_status ON public.offers(status);
CREATE TRIGGER trg_offers_updated_at BEFORE UPDATE ON public.offers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. offer_documents (metadata referencing private Supabase Storage bucket 'offer-documents')
CREATE TABLE IF NOT EXISTS public.offer_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES public.offers(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  version_number INTEGER NOT NULL DEFAULT 1,
  version_label TEXT NOT NULL DEFAULT 'Uploaded Offer',
  storage_bucket TEXT NOT NULL CHECK (storage_bucket = 'offer-documents') DEFAULT 'offer-documents',
  storage_path TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/png', 'image/jpeg')),
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  pdf_producer TEXT,
  eof_count INTEGER NOT NULL DEFAULT 1,
  extracted_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  extracted_text_preview TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (offer_id, version_number)
);
CREATE INDEX IF NOT EXISTS idx_offer_documents_offer_id ON public.offer_documents(offer_id);
CREATE TRIGGER trg_offer_documents_updated_at BEFORE UPDATE ON public.offer_documents
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. document_fingerprints (actual byte-level SHA-256 + normalized content DNA)
CREATE TABLE IF NOT EXISTS public.document_fingerprints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL UNIQUE REFERENCES public.offer_documents(id) ON DELETE CASCADE,
  offer_id UUID NOT NULL REFERENCES public.offers(id) ON DELETE CASCADE,
  sha256_hash CHAR(64) NOT NULL,
  normalized_text_hash CHAR(64) NOT NULL,
  simhash64 CHAR(16) NOT NULL,
  is_duplicate_of UUID REFERENCES public.document_fingerprints(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fingerprints_sha256 ON public.document_fingerprints(sha256_hash);
CREATE INDEX IF NOT EXISTS idx_fingerprints_norm_hash ON public.document_fingerprints(normalized_text_hash);
CREATE INDEX IF NOT EXISTS idx_fingerprints_offer_id ON public.document_fingerprints(offer_id);
CREATE TRIGGER trg_document_fingerprints_updated_at BEFORE UPDATE ON public.document_fingerprints
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. digital_signatures
CREATE TABLE IF NOT EXISTS public.digital_signatures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES public.offers(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  document_fingerprint_id UUID REFERENCES public.document_fingerprints(id) ON DELETE SET NULL,
  algorithm TEXT NOT NULL DEFAULT 'Ed25519',
  canonical_payload TEXT NOT NULL,
  signature_base64 TEXT NOT NULL,
  key_fingerprint TEXT NOT NULL,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_digital_signatures_offer_id ON public.digital_signatures(offer_id);
CREATE TRIGGER trg_digital_signatures_updated_at BEFORE UPDATE ON public.digital_signatures
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. verification_records
CREATE TABLE IF NOT EXISTS public.verification_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID REFERENCES public.offers(id) ON DELETE SET NULL,
  document_id UUID REFERENCES public.offer_documents(id) ON DELETE SET NULL,
  verifier_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  submitted_sha256 CHAR(64) NOT NULL,
  match_type TEXT NOT NULL CHECK (match_type IN ('exact_duplicate', 'formatting_variant', 'modified_document', 'unregistered_unique')),
  signature_valid BOOLEAN NOT NULL DEFAULT FALSE,
  risk_score INTEGER NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
  salary_disclosed BOOLEAN NOT NULL DEFAULT FALSE,
  evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  risk_indicators JSONB NOT NULL DEFAULT '[]'::jsonb,
  forensics_summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_verification_records_offer_id ON public.verification_records(offer_id);
CREATE INDEX IF NOT EXISTS idx_verification_records_sha256 ON public.verification_records(submitted_sha256);
CREATE TRIGGER trg_verification_records_updated_at BEFORE UPDATE ON public.verification_records
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 10. consent_requests (SalaryShield)
CREATE TABLE IF NOT EXISTS public.consent_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES public.offers(id) ON DELETE CASCADE,
  candidate_id UUID NOT NULL REFERENCES public.candidates(id) ON DELETE CASCADE,
  hr_profile_id UUID NOT NULL REFERENCES public.hr_profiles(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,
  requested_fields TEXT[] NOT NULL DEFAULT ARRAY['Offer Authenticity', 'Role Title', 'Base Salary'],
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved_full', 'approved_masked', 'declined', 'revoked', 'expired')) DEFAULT 'pending',
  expires_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_consent_requests_candidate ON public.consent_requests(candidate_id, status);
CREATE INDEX IF NOT EXISTS idx_consent_requests_hr ON public.consent_requests(hr_profile_id, offer_id);
CREATE TRIGGER trg_consent_requests_updated_at BEFORE UPDATE ON public.consent_requests
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 11. consent_access_logs
CREATE TABLE IF NOT EXISTS public.consent_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  consent_request_id UUID NOT NULL REFERENCES public.consent_requests(id) ON DELETE CASCADE,
  offer_id UUID NOT NULL REFERENCES public.offers(id) ON DELETE CASCADE,
  actor_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('requested', 'approved_full', 'approved_masked', 'declined', 'revoked', 'viewed_salary', 'expired')),
  detail TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_consent_access_logs_req ON public.consent_access_logs(consent_request_id);

-- 12. fraud_reports
CREATE TABLE IF NOT EXISTS public.fraud_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID REFERENCES public.offers(id) ON DELETE SET NULL,
  reporter_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  submitted_file_name TEXT NOT NULL,
  submitted_sha256 CHAR(64) NOT NULL,
  claimed_company TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('medium', 'high', 'critical')) DEFAULT 'high',
  status TEXT NOT NULL CHECK (status IN ('open', 'investigating', 'confirmed_fraud', 'cleared')) DEFAULT 'open',
  anomalies JSONB NOT NULL DEFAULT '[]'::jsonb,
  decision_reason TEXT DEFAULT '',
  decided_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fraud_reports_status ON public.fraud_reports(status);
CREATE INDEX IF NOT EXISTS idx_fraud_reports_sha256 ON public.fraud_reports(submitted_sha256);
CREATE TRIGGER trg_fraud_reports_updated_at BEFORE UPDATE ON public.fraud_reports
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 13. evidence
CREATE TABLE IF NOT EXISTS public.evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fraud_report_id UUID NOT NULL REFERENCES public.fraud_reports(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  storage_bucket TEXT NOT NULL CHECK (storage_bucket = 'offer-documents') DEFAULT 'offer-documents',
  storage_path TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  sha256_hash CHAR(64) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_evidence_fraud_report ON public.evidence(fraud_report_id);
CREATE TRIGGER trg_evidence_updated_at BEFORE UPDATE ON public.evidence
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 14. blacklist_records (manual admin decision only; never automatic based on AI score)
CREATE TABLE IF NOT EXISTS public.blacklist_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sha256_hash CHAR(64) NOT NULL UNIQUE,
  fraud_report_id UUID NOT NULL REFERENCES public.fraud_reports(id) ON DELETE RESTRICT,
  added_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL,
  manual_review_confirmed BOOLEAN NOT NULL CHECK (manual_review_confirmed = TRUE),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TRIGGER trg_blacklist_records_updated_at BEFORE UPDATE ON public.blacklist_records
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 15. appeals
CREATE TABLE IF NOT EXISTS public.appeals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fraud_report_id UUID REFERENCES public.fraud_reports(id) ON DELETE SET NULL,
  offer_id UUID REFERENCES public.offers(id) ON DELETE SET NULL,
  appellant_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  appellant_role TEXT NOT NULL CHECK (appellant_role IN ('candidate', 'company')),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'upheld', 'denied')) DEFAULT 'pending',
  resolution_note TEXT DEFAULT '',
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_appeals_status ON public.appeals(status);
CREATE TRIGGER trg_appeals_updated_at BEFORE UPDATE ON public.appeals
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 16. notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  related_record_id TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_profile_id, is_read);
CREATE TRIGGER trg_notifications_updated_at BEFORE UPDATE ON public.notifications
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 17. audit_logs (TrustLedger append-only SHA-256 hash-chained events)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seq_index BIGINT NOT NULL UNIQUE GENERATED ALWAYS AS IDENTITY,
  event_id TEXT NOT NULL UNIQUE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  actor_role TEXT NOT NULL,
  event_category TEXT NOT NULL,
  action TEXT NOT NULL,
  related_record_id TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'warning', 'blocked')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  prev_event_hash CHAR(64) NOT NULL,
  current_event_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_seq_index ON public.audit_logs(seq_index);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON public.audit_logs(actor_id);

-- Enforce strict append-only immutability on audit_logs at the PostgreSQL trigger layer
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'TrustLedger audit_logs is strictly append-only; UPDATE and DELETE are prohibited.';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON public.audit_logs
FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

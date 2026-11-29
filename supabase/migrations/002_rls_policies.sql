-- OFFERTRUST NEXUS: Row Level Security (RLS) Policies

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offer_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_fingerprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.digital_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_access_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fraud_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blacklist_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appeals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Security helper functions
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE((SELECT role = 'admin' FROM public.profiles WHERE id = auth.uid()), FALSE);
$$;

-- 1. profiles: self-read; self-insert NEVER allowed with role = 'admin'
CREATE POLICY profiles_select_own_or_admin ON public.profiles
  FOR SELECT USING (id = auth.uid() OR public.is_admin());

CREATE POLICY profiles_insert_non_admin ON public.profiles
  FOR INSERT WITH CHECK (
    id = auth.uid()
    AND role IN ('candidate', 'hr', 'company')
  );

CREATE POLICY profiles_update_own_no_role_escalation ON public.profiles
  FOR UPDATE USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (id = auth.uid() AND role = (SELECT role FROM public.profiles WHERE id = auth.uid()))
  );

-- 2. candidates
CREATE POLICY candidates_owner_or_admin ON public.candidates
  FOR ALL USING (profile_id = auth.uid() OR public.is_admin())
  WITH CHECK (profile_id = auth.uid() OR public.is_admin());

-- 3. companies
CREATE POLICY companies_public_verified_read ON public.companies
  FOR SELECT USING (kyb_status = 'verified' OR owner_profile_id = auth.uid() OR public.is_admin());

CREATE POLICY companies_owner_insert ON public.companies
  FOR INSERT WITH CHECK (owner_profile_id = auth.uid() AND public.current_user_role() IN ('company', 'admin'));

CREATE POLICY companies_admin_kyb_update ON public.companies
  FOR UPDATE USING (public.is_admin() OR owner_profile_id = auth.uid())
  WITH CHECK (
    public.is_admin()
    OR (owner_profile_id = auth.uid() AND kyb_status = (SELECT kyb_status FROM public.companies c WHERE c.id = id))
  );

-- 4. hr_profiles
CREATE POLICY hr_profiles_owner_or_admin ON public.hr_profiles
  FOR ALL USING (profile_id = auth.uid() OR public.is_admin())
  WITH CHECK (profile_id = auth.uid() OR public.is_admin());

-- 5. offers (candidate owns their offers; company sees offers it issued; HR must go through SalaryShield backend projection)
CREATE POLICY offers_select_authorized ON public.offers
  FOR SELECT USING (
    public.is_admin()
    OR candidate_id IN (SELECT id FROM public.candidates WHERE profile_id = auth.uid())
    OR company_id IN (SELECT id FROM public.companies WHERE owner_profile_id = auth.uid())
  );

CREATE POLICY offers_insert_candidate_or_company ON public.offers
  FOR INSERT WITH CHECK (
    public.is_admin()
    OR candidate_id IN (SELECT id FROM public.candidates WHERE profile_id = auth.uid())
    OR company_id IN (SELECT id FROM public.companies WHERE owner_profile_id = auth.uid())
  );

CREATE POLICY offers_update_company_or_admin ON public.offers
  FOR UPDATE USING (
    public.is_admin()
    OR company_id IN (SELECT id FROM public.companies WHERE owner_profile_id = auth.uid())
  );

-- 6. offer_documents (strict ownership: candidate uploader, issuing company, or admin)
CREATE POLICY offer_documents_select_owner ON public.offer_documents
  FOR SELECT USING (
    public.is_admin()
    OR uploaded_by = auth.uid()
    OR offer_id IN (
      SELECT o.id FROM public.offers o
      JOIN public.candidates c ON c.id = o.candidate_id
      WHERE c.profile_id = auth.uid()
    )
    OR offer_id IN (
      SELECT o.id FROM public.offers o
      JOIN public.companies co ON co.id = o.company_id
      WHERE co.owner_profile_id = auth.uid()
    )
  );

CREATE POLICY offer_documents_insert_owner ON public.offer_documents
  FOR INSERT WITH CHECK (uploaded_by = auth.uid());

-- 7. document_fingerprints
CREATE POLICY fingerprints_select_authorized ON public.document_fingerprints
  FOR SELECT USING (
    public.is_admin()
    OR offer_id IN (
      SELECT o.id FROM public.offers o
      JOIN public.candidates c ON c.id = o.candidate_id
      WHERE c.profile_id = auth.uid()
    )
    OR offer_id IN (
      SELECT o.id FROM public.offers o
      JOIN public.companies co ON co.id = o.company_id
      WHERE co.owner_profile_id = auth.uid()
    )
  );

-- 8. digital_signatures
CREATE POLICY signatures_select_authenticated ON public.digital_signatures
  FOR SELECT USING (auth.role() = 'authenticated');

-- 9. verification_records
CREATE POLICY verification_select_involved ON public.verification_records
  FOR SELECT USING (public.is_admin() OR verifier_profile_id = auth.uid());

-- 10. consent_requests (SalaryShield)
CREATE POLICY consent_select_parties ON public.consent_requests
  FOR SELECT USING (
    public.is_admin()
    OR candidate_id IN (SELECT id FROM public.candidates WHERE profile_id = auth.uid())
    OR hr_profile_id IN (SELECT id FROM public.hr_profiles WHERE profile_id = auth.uid())
  );

CREATE POLICY consent_hr_insert ON public.consent_requests
  FOR INSERT WITH CHECK (
    hr_profile_id IN (SELECT id FROM public.hr_profiles WHERE profile_id = auth.uid())
  );

CREATE POLICY consent_candidate_update ON public.consent_requests
  FOR UPDATE USING (
    public.is_admin()
    OR candidate_id IN (SELECT id FROM public.candidates WHERE profile_id = auth.uid())
  );

-- 11. consent_access_logs
CREATE POLICY consent_logs_select_parties ON public.consent_access_logs
  FOR SELECT USING (
    public.is_admin()
    OR actor_profile_id = auth.uid()
    OR consent_request_id IN (
      SELECT cr.id FROM public.consent_requests cr
      JOIN public.candidates c ON c.id = cr.candidate_id
      WHERE c.profile_id = auth.uid()
    )
  );

-- 12. fraud_reports & 13. evidence & 14. blacklist_records & 15. appeals
CREATE POLICY fraud_reports_select_reporter_or_admin ON public.fraud_reports
  FOR SELECT USING (public.is_admin() OR reporter_profile_id = auth.uid());

CREATE POLICY fraud_reports_insert_authenticated ON public.fraud_reports
  FOR INSERT WITH CHECK (reporter_profile_id = auth.uid());

CREATE POLICY fraud_reports_admin_update ON public.fraud_reports
  FOR UPDATE USING (public.is_admin());

CREATE POLICY evidence_select_reporter_or_admin ON public.evidence
  FOR SELECT USING (public.is_admin() OR uploaded_by = auth.uid());

CREATE POLICY evidence_insert_authenticated ON public.evidence
  FOR INSERT WITH CHECK (uploaded_by = auth.uid());

CREATE POLICY blacklist_admin_only ON public.blacklist_records
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin() AND manual_review_confirmed = TRUE);

CREATE POLICY appeals_select_appellant_or_admin ON public.appeals
  FOR SELECT USING (public.is_admin() OR appellant_profile_id = auth.uid());

CREATE POLICY appeals_insert_candidate_or_company ON public.appeals
  FOR INSERT WITH CHECK (
    appellant_profile_id = auth.uid()
    AND public.current_user_role() IN ('candidate', 'company')
  );

CREATE POLICY appeals_admin_update ON public.appeals
  FOR UPDATE USING (public.is_admin());

-- 16. notifications
CREATE POLICY notifications_recipient_only ON public.notifications
  FOR ALL USING (recipient_profile_id = auth.uid() OR public.is_admin())
  WITH CHECK (recipient_profile_id = auth.uid() OR public.is_admin());

-- 17. audit_logs (ordinary users cannot modify or delete; admin read access)
CREATE POLICY audit_logs_admin_select ON public.audit_logs
  FOR SELECT USING (public.is_admin() OR actor_id = auth.uid());

CREATE POLICY audit_logs_no_update ON public.audit_logs
  FOR UPDATE USING (FALSE);

CREATE POLICY audit_logs_no_delete ON public.audit_logs
  FOR DELETE USING (FALSE);

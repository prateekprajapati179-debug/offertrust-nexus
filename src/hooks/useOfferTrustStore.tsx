import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEMO_USERS,
  INITIAL_ACCESS_REQUESTS,
  INITIAL_APPEALS,
  INITIAL_COMPANY_VERIFICATIONS,
  INITIAL_FRAUD_REPORTS,
  INITIAL_OFFERS,
  INITIAL_PRIVACY_SETTINGS,
  INITIAL_VERIFICATION_HISTORY,
} from '../data/demoData';
import {
  apiUrl,
  isExternalFastApiConfigured,
  SUPABASE_PUBLIC_CONFIGURED,
} from '../lib/apiClient';
import type {
  AccessRequestStatus,
  AppView,
  AppealRecord,
  AppealStatus,
  AuditLogEntry,
  BlacklistEntityType,
  BlacklistEntry,
  BlacklistStatus,
  CompanyVerificationRequest,
  DuplicateAlertRecord,
  DuplicateOfferIntelligence,
  FraudGraphPayload,
  FraudReport,
  HrAccessRequest,
  IssuerDigitalVerification,
  LedgerVerificationResult,
  OfferRecord,
  OfferVerificationStatus,
  PlatformNotification,
  SalaryPrivacySettings,
  UserAccount,
  UserRole,
  VerificationAnalysisResult,
  VerificationHistoryEntry,
} from '../types';

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function computeTextSha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  return computeSha256Hex(encoded.buffer);
}

interface RegisterInput {
  name: string;
  email: string;
  organization: string;
  role: UserRole;
  password?: string;
}

interface StorageInfo {
  storageMode: string;
  postgresConfigured: boolean;
  geminiConfigured: boolean;
  supabaseConfigured: boolean;
  fastApiExternalConfigured: boolean;
}

interface OfferTrustContextValue {
  currentView: AppView;
  setCurrentView: (view: AppView) => void;
  authMode: 'login' | 'register';
  setAuthMode: (mode: 'login' | 'register') => void;
  currentUser: UserAccount | null;
  authToken: string | null;
  authError: string | null;
  authNotice: string | null;
  clearAuthError: () => void;
  clearAuthNotice: () => void;
  selectedPassportId: string | null;
  openPassportView: (passportId: string) => void;
  storageInfo: StorageInfo;

  loginAsDemoRole: (role: UserRole) => Promise<void>;
  loginWithCredentials: (email: string, role: UserRole, password?: string) => Promise<boolean>;
  registerAccount: (input: RegisterInput) => Promise<boolean>;
  requestPasswordReset: (email: string) => Promise<boolean>;
  resendVerification: (email: string) => Promise<boolean>;
  logout: () => void;
  refreshBootstrap: (tokenOverride?: string | null) => Promise<void>;

  // Shared platform state
  users: UserAccount[];
  offers: OfferRecord[];
  privacySettings: SalaryPrivacySettings;
  accessRequests: HrAccessRequest[];
  verificationHistory: VerificationHistoryEntry[];
  companyVerifications: CompanyVerificationRequest[];
  fraudReports: FraudReport[];
  blacklist: BlacklistEntry[];
  appeals: AppealRecord[];
  duplicateAlerts: DuplicateAlertRecord[];
  notifications: PlatformNotification[];
  auditLogs: AuditLogEntry[];
  ledgerVerification: LedgerVerificationResult | null;
  fraudGraph: FraudGraphPayload | null;

  // Actions
  addOffer: (input: {
    candidateName?: string;
    candidateEmail?: string;
    companyName?: string;
    roleTitle: string;
    department?: string;
    baseSalary: number;
    annualCtc?: number;
    fixedSalary?: number;
    variableSalary?: number;
    joiningDate?: string;
    hrEmail?: string;
    equityGrant?: string;
    expiryDate?: string;
    fileName?: string;
    fileBase64?: string;
    mimeType?: string;
  }) => Promise<{
    offer: OfferRecord;
    duplicateOf: string | null;
    duplicateIntelligence?: DuplicateOfferIntelligence;
    issuerVerification?: IssuerDigitalVerification;
  }>;
  attestOffer: (offerId: string) => Promise<OfferRecord>;
  verifyCompanySubmission: (input: {
    fileName: string;
    mimeType: string;
    fileBase64: string;
    expectedOfferCode?: string;
  }) => Promise<VerificationAnalysisResult>;
  updateOfferStatus: (offerId: string, status: OfferVerificationStatus) => Promise<void>;
  updatePrivacySettings: (settings: SalaryPrivacySettings) => Promise<void>;
  respondToAccessRequest: (requestId: string, status: AccessRequestStatus) => Promise<void>;
  createAccessRequest: (req: { offerCode: string; purpose: string }) => Promise<void>;
  hrLookupOffer: (query: string) => Promise<OfferRecord>;
  toggleUserSuspension: (userId: string) => Promise<void>;
  updateCompanyVerification: (id: string, status: 'verified' | 'rejected') => Promise<void>;
  submitFraudReport: (input: {
    reportType: string;
    claimedCompany: string;
    offerCode?: string;
    description: string;
    reporterName?: string;
    reporterEmail?: string;
    evidenceFileName?: string;
    evidenceMimeType?: string;
    evidenceBase64?: string;
  }) => Promise<FraudReport>;
  uploadReportEvidence: (
    reportId: string,
    input: { evidenceFileName: string; evidenceMimeType: string; evidenceBase64: string }
  ) => Promise<FraudReport>;
  updateFraudReport: (id: string, status: FraudReport['status'], notes: string) => Promise<void>;
  createBlacklistEntry: (input: {
    entityName: string;
    entityType: BlacklistEntityType;
    organization?: string;
    fraudReportId: string;
    evidenceReference?: string;
    reason: string;
    status?: BlacklistStatus;
  }) => Promise<BlacklistEntry>;
  updateBlacklistStatus: (id: string, status: BlacklistStatus, reason: string) => Promise<void>;
  submitAppeal: (input: {
    offerCode?: string;
    fraudReportId?: string;
    blacklistId?: string;
    reason: string;
    evidenceFileName?: string;
    evidenceMimeType?: string;
    evidenceBase64?: string;
  }) => Promise<AppealRecord>;
  uploadAppealEvidence: (
    appealId: string,
    input: { evidenceFileName: string; evidenceMimeType: string; evidenceBase64: string }
  ) => Promise<AppealRecord>;
  resolveAppeal: (id: string, status: AppealStatus, note: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  fetchEvidenceBlobUrl: (evidenceId: string) => Promise<string>;
  verifyTrustLedger: () => Promise<LedgerVerificationResult>;
  simulateLedgerTamper: () => Promise<LedgerVerificationResult>;
  restoreLedgerSeed: () => Promise<LedgerVerificationResult>;
  appendAuditLog: (action: string, target: string, outcome: AuditLogEntry['outcome']) => void;
}

const OfferTrustContext = createContext<OfferTrustContextValue | null>(null);

function normalizeFallbackOffers(): OfferRecord[] {
  return INITIAL_OFFERS.map((o) => ({
    ...o,
    passportId: o.offerCode.replace('OTN-', 'OTP-'),
    normalizedTextHash: o.sha256Hash,
    simhash64: '0000000000000000',
    ed25519Signature: null,
    signingKeyFingerprint: null,
    issuerConfirmationStatus: o.issuerSigned ? 'verified' : 'pending',
    versions: [],
    lifecycleTimeline: [],
  }));
}

export const OfferTrustProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentView, setCurrentView] = useState<AppView>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null); // In-memory only (never localStorage)
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [selectedPassportId, setSelectedPassportId] = useState<string | null>(null);

  const [storageInfo, setStorageInfo] = useState<StorageInfo>({
    storageMode: 'server-file-store',
    postgresConfigured: false,
    geminiConfigured: false,
    supabaseConfigured: SUPABASE_PUBLIC_CONFIGURED,
    fastApiExternalConfigured: isExternalFastApiConfigured(),
  });

  const [users, setUsers] = useState<UserAccount[]>(DEMO_USERS);
  const [offers, setOffers] = useState<OfferRecord[]>(normalizeFallbackOffers);
  const [privacySettings, setPrivacySettings] = useState<SalaryPrivacySettings>(INITIAL_PRIVACY_SETTINGS);
  const [accessRequests, setAccessRequests] = useState<HrAccessRequest[]>(
    INITIAL_ACCESS_REQUESTS.map((r) => ({ ...r, history: [] }))
  );
  const [verificationHistory, setVerificationHistory] = useState<VerificationHistoryEntry[]>(
    INITIAL_VERIFICATION_HISTORY
  );
  const [companyVerifications, setCompanyVerifications] = useState<CompanyVerificationRequest[]>(
    INITIAL_COMPANY_VERIFICATIONS
  );
  const [fraudReports, setFraudReports] = useState<FraudReport[]>(INITIAL_FRAUD_REPORTS);
  const [blacklist, setBlacklist] = useState<BlacklistEntry[]>([]);
  const [appeals, setAppeals] = useState<AppealRecord[]>(INITIAL_APPEALS);
  const [duplicateAlerts, setDuplicateAlerts] = useState<DuplicateAlertRecord[]>([]);
  const [notifications, setNotifications] = useState<PlatformNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [ledgerVerification, setLedgerVerification] = useState<LedgerVerificationResult | null>(null);
  const [fraudGraph, setFraudGraph] = useState<FraudGraphPayload | null>(null);

  const authHeaders = useCallback(
    (tokenOverride?: string | null): Record<string, string> => {
      const tok = tokenOverride !== undefined ? tokenOverride : authToken;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (tok) headers.Authorization = `Bearer ${tok}`;
      return headers;
    },
    [authToken]
  );

  const refreshBootstrap = useCallback(
    async (tokenOverride?: string | null) => {
      try {
        const tok = tokenOverride !== undefined ? tokenOverride : authToken;
        const res = await fetch(apiUrl('/api/bootstrap'), {
          headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        });
        if (!res.ok) return;
        const data = await res.json();
        setStorageInfo({
          storageMode: data.storageMode ?? 'server-file-store',
          postgresConfigured: Boolean(data.postgresConfigured),
          geminiConfigured: Boolean(data.geminiConfigured),
          supabaseConfigured: SUPABASE_PUBLIC_CONFIGURED,
          fastApiExternalConfigured: isExternalFastApiConfigured(),
        });
        if (Array.isArray(data.users)) setUsers(data.users);
        if (Array.isArray(data.offers)) setOffers(data.offers);
        if (data.privacySettings) setPrivacySettings(data.privacySettings);
        if (Array.isArray(data.accessRequests)) setAccessRequests(data.accessRequests);
        if (Array.isArray(data.verificationHistory)) setVerificationHistory(data.verificationHistory);
        if (Array.isArray(data.companyVerifications)) setCompanyVerifications(data.companyVerifications);
        if (Array.isArray(data.fraudReports)) setFraudReports(data.fraudReports);
        if (Array.isArray(data.blacklist)) setBlacklist(data.blacklist);
        if (Array.isArray(data.appeals)) setAppeals(data.appeals);
        if (Array.isArray(data.duplicateAlerts)) setDuplicateAlerts(data.duplicateAlerts);
        if (Array.isArray(data.notifications)) setNotifications(data.notifications);
        if (Array.isArray(data.auditLogs)) setAuditLogs(data.auditLogs);
        if (data.ledgerVerification) setLedgerVerification(data.ledgerVerification);
        if (data.fraudGraph) setFraudGraph(data.fraudGraph);
      } catch (err) {
        console.error('Failed to bootstrap OFFERTRUST state:', err);
      }
    },
    [authToken]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const passportParam = params.get('passport');
    if (passportParam) {
      setSelectedPassportId(passportParam);
      setCurrentView('passport');
    }
    refreshBootstrap(null);
  }, []);

  const openPassportView = (passportId: string) => {
    setSelectedPassportId(passportId);
    setCurrentView('passport');
  };

  const clearAuthError = () => setAuthError(null);
  const clearAuthNotice = () => setAuthNotice(null);

  const loginAsDemoRole = async (role: UserRole) => {
    setAuthError(null);
    setAuthNotice(null);
    const res = await fetch(apiUrl('/api/auth/demo-login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.error || data.detail || 'Demo login failed.');
      return;
    }
    setAuthToken(data.token);
    setCurrentUser(data.user);
    setCurrentView('dashboard');
    await refreshBootstrap(data.token);
  };

  const loginWithCredentials = async (
    email: string,
    role: UserRole,
    password = ''
  ): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    const res = await fetch(apiUrl('/api/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, role, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.error || data.detail || 'Invalid credentials.');
      return false;
    }
    const token = data.token ?? data.access_token ?? null;
    const user: UserAccount = data.user ?? {
      id: data.profile?.id ?? 'usr-ext',
      name: data.profile?.full_name ?? email.split('@')[0],
      email: data.profile?.email ?? email,
      role: (data.profile?.role as UserRole) ?? role,
      organization: data.profile?.organization ?? 'Verified Organization',
      title: 'Authenticated Member',
      avatarUrl: '/src/assets/images/avatar_candidate_1795933221154.jpg',
      accountStatus: data.profile?.account_status ?? 'active',
      joinedDate: new Date().toISOString().slice(0, 10),
      isDemo: false,
    };
    setAuthToken(token);
    setCurrentUser(user);
    setCurrentView('dashboard');
    await refreshBootstrap(token);
    return true;
  };

  const registerAccount = async (input: RegisterInput): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    if (input.role === 'admin') {
      setAuthError('Self-registration with Administrator privileges is strictly prohibited.');
      return false;
    }
    const payload = isExternalFastApiConfigured()
      ? {
          full_name: input.name,
          email: input.email,
          password: input.password ?? '',
          role: input.role,
          organization: input.organization || 'Independent Candidate',
        }
      : input;
    const res = await fetch(apiUrl('/api/auth/register'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.error || data.detail || 'Registration failed.');
      return false;
    }
    if (data.token && data.user) {
      setAuthToken(data.token);
      setCurrentUser(data.user);
      setCurrentView('dashboard');
      await refreshBootstrap(data.token);
      return true;
    }
    setAuthNotice(
      'Account registered. Please check your inbox for the Supabase email verification link before signing in.'
    );
    return true;
  };

  const requestPasswordReset = async (email: string): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    const res = await fetch(apiUrl('/api/auth/password-reset'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.error || data.detail || 'Password reset request failed.');
      return false;
    }
    setAuthNotice(
      data.message || 'If an account exists for that email, recovery instructions have been dispatched.'
    );
    return true;
  };

  const resendVerification = async (email: string): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    const res = await fetch(apiUrl('/api/auth/resend-verification'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.error || data.detail || 'Verification resend failed.');
      return false;
    }
    setAuthNotice(data.message || 'Verification email dispatch requested.');
    return true;
  };

  const logout = () => {
    if (authToken) {
      fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: authHeaders(),
      }).catch(() => {});
    }
    setAuthToken(null);
    setCurrentUser(null);
    setCurrentView('landing');
    refreshBootstrap(null);
  };

  const addOffer = async (input: {
    candidateName?: string;
    candidateEmail?: string;
    companyName?: string;
    roleTitle: string;
    department?: string;
    baseSalary: number;
    annualCtc?: number;
    fixedSalary?: number;
    variableSalary?: number;
    joiningDate?: string;
    hrEmail?: string;
    equityGrant?: string;
    expiryDate?: string;
    fileName?: string;
    fileBase64?: string;
    mimeType?: string;
  }) => {
    const res = await fetch(apiUrl('/api/offers'), {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to anchor offer');
    await refreshBootstrap();
    return data as {
      offer: OfferRecord;
      duplicateOf: string | null;
      duplicateIntelligence?: DuplicateOfferIntelligence;
      issuerVerification?: IssuerDigitalVerification;
    };
  };

  const attestOffer = async (offerId: string): Promise<OfferRecord> => {
    const res = await fetch(apiUrl(`/api/offers/${offerId}/attest`), {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to digitally attest offer');
    await refreshBootstrap();
    return data.offer as OfferRecord;
  };

  const verifyCompanySubmission = async (input: {
    fileName: string;
    mimeType: string;
    fileBase64: string;
    expectedOfferCode?: string;
  }): Promise<VerificationAnalysisResult> => {
    const res = await fetch(apiUrl('/api/company/verify-submission'), {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Verification check failed');
    await refreshBootstrap();
    return data.result as VerificationAnalysisResult;
  };

  const updateOfferStatus = async (offerId: string, status: OfferVerificationStatus) => {
    const res = await fetch(apiUrl(`/api/offers/${offerId}/status`), {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      const d = await res.json();
      throw new Error(d.error || 'Failed to update offer status');
    }
    await refreshBootstrap();
  };

  const updatePrivacySettings = async (settings: SalaryPrivacySettings) => {
    const res = await fetch(apiUrl('/api/privacy'), {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify(settings),
    });
    if (!res.ok) throw new Error('Failed to update SalaryShield settings');
    await refreshBootstrap();
  };

  const respondToAccessRequest = async (requestId: string, status: AccessRequestStatus) => {
    const res = await fetch(apiUrl(`/api/access-requests/${requestId}`), {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ status }),
    });
    if (!res.ok) throw new Error('Failed to update access request');
    await refreshBootstrap();
  };

  const createAccessRequest = async (req: { offerCode: string; purpose: string }) => {
    const res = await fetch(apiUrl('/api/access-requests'), {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(req),
    });
    if (!res.ok) {
      const d = await res.json();
      throw new Error(d.error || 'Failed to create access request');
    }
    await refreshBootstrap();
  };

  const hrLookupOffer = async (query: string): Promise<OfferRecord> => {
    const res = await fetch(apiUrl('/api/hr/lookup'), {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ query }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Offer not found');
    await refreshBootstrap();
    return data.offer as OfferRecord;
  };

  const toggleUserSuspension = async (userId: string) => {
    await fetch(apiUrl(`/api/admin/users/${userId}/suspension`), {
      method: 'PATCH',
      headers: authHeaders(),
    });
    await refreshBootstrap();
  };

  const updateCompanyVerification = async (id: string, status: 'verified' | 'rejected') => {
    await fetch(apiUrl(`/api/admin/companies/${id}`), {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ status }),
    });
    await refreshBootstrap();
  };

  const submitFraudReport = async (input: {
    reportType: string;
    claimedCompany: string;
    offerCode?: string;
    description: string;
    reporterName?: string;
    reporterEmail?: string;
    evidenceFileName?: string;
    evidenceMimeType?: string;
    evidenceBase64?: string;
  }): Promise<FraudReport> => {
    const res = await fetch(apiUrl('/api/fraud-reports'), {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to submit fraud report');
    await refreshBootstrap();
    return data.fraudReport as FraudReport;
  };

  const uploadReportEvidence = async (
    reportId: string,
    input: { evidenceFileName: string; evidenceMimeType: string; evidenceBase64: string }
  ): Promise<FraudReport> => {
    const res = await fetch(apiUrl(`/api/fraud-reports/${reportId}/evidence`), {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to upload evidence');
    await refreshBootstrap();
    return data.fraudReport as FraudReport;
  };

  const updateFraudReport = async (
    id: string,
    status: FraudReport['status'],
    notes: string
  ) => {
    const res = await fetch(apiUrl(`/api/admin/fraud-reports/${id}`), {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ status, investigatorNotes: notes }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update fraud report');
    await refreshBootstrap();
  };

  const createBlacklistEntry = async (input: {
    entityName: string;
    entityType: BlacklistEntityType;
    organization?: string;
    fraudReportId: string;
    evidenceReference?: string;
    reason: string;
    status?: BlacklistStatus;
  }): Promise<BlacklistEntry> => {
    const res = await fetch(apiUrl('/api/admin/blacklist'), {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create blacklist entry');
    await refreshBootstrap();
    return data.blacklistEntry as BlacklistEntry;
  };

  const updateBlacklistStatus = async (id: string, status: BlacklistStatus, reason: string) => {
    const res = await fetch(apiUrl(`/api/admin/blacklist/${id}`), {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ status, reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update blacklist status');
    await refreshBootstrap();
  };

  const submitAppeal = async (input: {
    offerCode?: string;
    fraudReportId?: string;
    blacklistId?: string;
    reason: string;
    evidenceFileName?: string;
    evidenceMimeType?: string;
    evidenceBase64?: string;
  }): Promise<AppealRecord> => {
    const res = await fetch(apiUrl('/api/appeals'), {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to submit appeal');
    await refreshBootstrap();
    return data.appeal as AppealRecord;
  };

  const uploadAppealEvidence = async (
    appealId: string,
    input: { evidenceFileName: string; evidenceMimeType: string; evidenceBase64: string }
  ): Promise<AppealRecord> => {
    const res = await fetch(apiUrl(`/api/appeals/${appealId}/evidence`), {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to upload appeal evidence');
    await refreshBootstrap();
    return data.appeal as AppealRecord;
  };

  const resolveAppeal = async (id: string, status: AppealStatus, note: string) => {
    const res = await fetch(apiUrl(`/api/admin/appeals/${id}`), {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ status, resolutionNote: note }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update appeal');
    await refreshBootstrap();
  };

  const markNotificationRead = async (id: string) => {
    await fetch(apiUrl(`/api/notifications/${id}/read`), {
      method: 'POST',
      headers: authHeaders(),
    });
    await refreshBootstrap();
  };

  const fetchEvidenceBlobUrl = async (evidenceId: string): Promise<string> => {
    const res = await fetch(apiUrl(`/api/evidence/${evidenceId}`), {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Unable to load evidence attachment');
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  };

  const verifyTrustLedger = async (): Promise<LedgerVerificationResult> => {
    const res = await fetch(apiUrl('/api/trust-ledger/verify'));
    const data = await res.json();
    setLedgerVerification(data.verification);
    if (Array.isArray(data.blocks)) setAuditLogs(data.blocks);
    return data.verification;
  };

  const simulateLedgerTamper = async (): Promise<LedgerVerificationResult> => {
    const res = await fetch(apiUrl('/api/trust-ledger/simulate-tamper'), {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    setLedgerVerification(data.verification);
    if (Array.isArray(data.blocks)) setAuditLogs(data.blocks);
    return data.verification;
  };

  const restoreLedgerSeed = async (): Promise<LedgerVerificationResult> => {
    const res = await fetch(apiUrl('/api/trust-ledger/restore'), {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    await refreshBootstrap();
    return data.verification;
  };

  const appendAuditLog = (_action: string, _target: string, _outcome: AuditLogEntry['outcome']) => {
    refreshBootstrap();
  };

  return (
    <OfferTrustContext.Provider
      value={{
        currentView,
        setCurrentView,
        authMode,
        setAuthMode,
        currentUser,
        authToken,
        authError,
        authNotice,
        clearAuthError,
        clearAuthNotice,
        selectedPassportId,
        openPassportView,
        storageInfo,
        loginAsDemoRole,
        loginWithCredentials,
        registerAccount,
        requestPasswordReset,
        resendVerification,
        logout,
        refreshBootstrap,
        users,
        offers,
        privacySettings,
        accessRequests,
        verificationHistory,
        companyVerifications,
        fraudReports,
        blacklist,
        appeals,
        duplicateAlerts,
        notifications,
        auditLogs,
        ledgerVerification,
        fraudGraph,
        addOffer,
        attestOffer,
        verifyCompanySubmission,
        updateOfferStatus,
        updatePrivacySettings,
        respondToAccessRequest,
        createAccessRequest,
        hrLookupOffer,
        toggleUserSuspension,
        updateCompanyVerification,
        submitFraudReport,
        uploadReportEvidence,
        updateFraudReport,
        createBlacklistEntry,
        updateBlacklistStatus,
        submitAppeal,
        uploadAppealEvidence,
        resolveAppeal,
        markNotificationRead,
        fetchEvidenceBlobUrl,
        verifyTrustLedger,
        simulateLedgerTamper,
        restoreLedgerSeed,
        appendAuditLog,
      }}
    >
      {children}
    </OfferTrustContext.Provider>
  );
};

export function useOfferTrust(): OfferTrustContextValue {
  const ctx = useContext(OfferTrustContext);
  if (!ctx) {
    throw new Error('useOfferTrust must be used within OfferTrustProvider');
  }
  return ctx;
}

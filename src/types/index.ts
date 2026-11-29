export type UserRole = 'candidate' | 'hr' | 'company' | 'admin';

export type OfferVerificationStatus = 'verified' | 'pending' | 'flagged' | 'revoked';

export type AccessRequestStatus =
  | 'pending'
  | 'approved_full'
  | 'approved_masked'
  | 'declined'
  | 'revoked';

export type IssuerConfirmationStatus = 'verified' | 'pending' | 'unavailable';

export type AppView =
  | 'landing'
  | 'auth'
  | 'verifier'
  | 'lab'
  | 'passport'
  | 'fraud-center'
  | 'dashboard';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organization: string;
  title: string;
  avatarUrl: string;
  accountStatus: 'active' | 'suspended';
  joinedDate: string;
  isDemo: boolean;
}

export interface DocumentVersion {
  version: number;
  label: string;
  fileName: string;
  fileSizeBytes: number;
  sha256Hash: string;
  normalizedTextHash: string;
  simhash64: string;
  pdfProducer: string;
  eofCount: number;
  uploadedAt: string;
  uploadedBy: string;
  similarityToV1: number;
  diffSummary: string[];
  extractedPreview: string;
}

export interface PassportLifecycleStep {
  stage:
    | 'Created'
    | 'Issued'
    | 'Signed'
    | 'Uploaded'
    | 'Verified'
    | 'Consent Managed'
    | 'Final Status';
  status: 'completed' | 'pending' | 'flagged' | 'skipped';
  timestamp: string | null;
  eventId: string | null;
  ledgerRef: string | null;
  actor: string;
  summary: string;
}

export interface OfferRecord {
  id: string;
  offerCode: string;
  passportId: string;
  candidateName: string;
  candidateEmail: string;
  companyName: string;
  companyDomain: string;
  roleTitle: string;
  department: string;
  baseSalary: number | null;
  annualCtc?: number | null;
  fixedSalary?: number | null;
  variableSalary?: number | null;
  joiningDate?: string;
  hrEmail?: string;
  attestedBy?: string;
  attestedAt?: string;
  equityGrant: string | null;
  signingBonus: number | null;
  salaryRedacted?: boolean;
  currency: string;
  issuedDate: string;
  expiryDate: string;
  status: OfferVerificationStatus;
  issuerConfirmationStatus: IssuerConfirmationStatus;
  sha256Hash: string;
  normalizedTextHash: string;
  simhash64: string;
  ed25519Signature: string | null;
  signingKeyFingerprint: string | null;
  signatureVerified?: boolean;
  riskScore: number;
  issuerSigned: boolean;
  fileName: string;
  fileSizeBytes: number;
  explanationNotes: string[];
  versions: DocumentVersion[];
  lifecycleTimeline: PassportLifecycleStep[];
  isSyntheticDemo: boolean;
}

export interface PublicPassportView {
  passportId: string;
  offerCode: string;
  companyName: string;
  companyDomain: string;
  roleTitle: string;
  department: string;
  issuedDate: string;
  expiryDate: string;
  status: OfferVerificationStatus;
  issuerConfirmationStatus: IssuerConfirmationStatus;
  signatureVerified: boolean;
  signingKeyFingerprint: string | null;
  sha256Hash: string;
  candidatePrivacyNotice: string;
  lifecycleTimeline: PassportLifecycleStep[];
  isSyntheticDemo: boolean;
}

export interface SalaryPrivacySettings {
  maskBaseSalaryByDefault: boolean;
  maskEquityAndBonus: boolean;
  requireExplicitConsent: boolean;
  autoExpireAccessHours: number;
  notifyOnHashLookup: boolean;
}

export interface AccessHistoryItem {
  id: string;
  timestamp: string;
  action: 'requested' | 'approved_full' | 'approved_masked' | 'declined' | 'revoked' | 'viewed_salary' | 'expired';
  actor: string;
  detail: string;
}

export interface HrAccessRequest {
  id: string;
  offerCode: string;
  requestingHrName: string;
  requestingOrg: string;
  candidateName: string;
  candidateEmail: string;
  purpose: string;
  requestedFields: string[];
  requestedAt: string;
  expiresAt: string;
  status: AccessRequestStatus;
  history: AccessHistoryItem[];
}

export interface VerificationHistoryEntry {
  id: string;
  offerCode: string;
  candidateName: string;
  issuingCompany: string;
  verifiedBy: string;
  verifiedAt: string;
  result: OfferVerificationStatus;
  riskScore: number;
  salaryDisclosed: boolean;
  sha256Snippet: string;
}

export interface CompanyVerificationRequest {
  id: string;
  companyName: string;
  domain: string;
  registrationId: string;
  submittedBy: string;
  submittedAt: string;
  dnsTxtVerified: boolean;
  status: 'pending' | 'verified' | 'rejected';
  keyFingerprint: string;
}

export type FraudReportStatus =
  | 'submitted'
  | 'under_investigation'
  | 'evidence_requested'
  | 'verified_fraud'
  | 'rejected'
  | 'resolved'
  | 'open'
  | 'investigating'
  | 'confirmed_fraud'
  | 'cleared';

export interface EvidenceAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  uploadedBy: string;
}

export interface InvestigationTimelineItem {
  id: string;
  timestamp: string;
  actor: string;
  status: string;
  note: string;
}

export interface FraudReport {
  id: string;
  reportType?: string;
  offerCode: string;
  submittedFileName: string;
  claimedCompany: string;
  reportedBy: string;
  reporterEmail?: string;
  reporterRole?: UserRole | 'public';
  reportedAt: string;
  severity: 'critical' | 'high' | 'medium';
  status: FraudReportStatus;
  description?: string;
  submittedHash: string;
  expectedHash: string;
  anomalies: string[];
  investigatorNotes: string;
  evidenceAttachments?: EvidenceAttachment[];
  investigationHistory?: InvestigationTimelineItem[];
}

export type BlacklistEntityType = 'candidate' | 'hr' | 'company';
export type BlacklistStatus =
  | 'under_review'
  | 'blacklisted'
  | 'suspended'
  | 'cleared'
  | 'appeal_pending';

export interface BlacklistDecisionHistoryItem {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  status: BlacklistStatus;
  reason: string;
}

export interface BlacklistEntry {
  id: string;
  entityName: string;
  entityType: BlacklistEntityType;
  organization: string;
  fraudReportId: string;
  evidenceReference: string;
  reason: string;
  decisionDate: string;
  status: BlacklistStatus;
  maskedIdentityNote?: string;
  decisionHistory: BlacklistDecisionHistoryItem[];
}

export type AppealStatus =
  | 'appeal_submitted'
  | 'under_review'
  | 'additional_evidence_required'
  | 'appeal_approved'
  | 'appeal_rejected'
  | 'pending'
  | 'upheld'
  | 'denied';

export interface AppealRecord {
  id: string;
  fraudReportId: string;
  blacklistId?: string;
  appellantName: string;
  appellantEmail?: string;
  appellantRole: UserRole;
  offerCode: string;
  reason: string;
  submittedAt: string;
  status: AppealStatus;
  resolutionNote: string;
  evidenceAttachments?: EvidenceAttachment[];
}

export interface DuplicateAlertRecord {
  id: string;
  caseType: 'exact_duplicate' | 'potential_duplicate';
  headline: string;
  originalOfferId: string;
  duplicateOfferId: string;
  companyName: string;
  candidateName: string;
  similarityPercentage: number;
  matchingFingerprint: string;
  detectedAt: string;
  differencesDetected: string[];
  advisoryNote: string;
}

export interface PlatformNotification {
  id: string;
  recipientRole: UserRole | 'all';
  recipientEmail?: string;
  title: string;
  message: string;
  category: 'fraud_report' | 'appeal' | 'blacklist' | 'issuance' | 'consent';
  createdAt: string;
  read: boolean;
}

export type AuditEventCategory =
  | 'issuance'
  | 'document_change'
  | 'verification'
  | 'consent'
  | 'investigation'
  | 'appeal'
  | 'system';

export interface AuditLogEntry {
  index: number;
  id: string;
  timestamp: string;
  actor: string;
  actorRole: UserRole | 'system';
  eventCategory: AuditEventCategory;
  action: string;
  target: string;
  outcome: 'success' | 'warning' | 'blocked';
  ipHash: string;
  details?: string;
  prevHash: string;
  recordHash: string;
}

export interface LedgerVerificationResult {
  intact: boolean;
  totalBlocks: number;
  verifiedBlocks: number;
  brokenAtIndex: number | null;
  brokenBlockId: string | null;
  brokenReason: string | null;
  headHash: string;
  checkedAt: string;
}

export interface OfferDnaComparison {
  matchType: 'exact_duplicate' | 'formatting_variant' | 'modified_document' | 'unregistered_unique';
  exactSha256Match: boolean;
  normalizedContentMatch: boolean;
  jaccardSimilarity: number;
  hammingDistanceBits: number;
  matchedOfferCode?: string;
  matchedVersion?: number;
  diffLines: {
    type: 'unchanged' | 'added' | 'removed';
    line: string;
  }[];
  fieldDiffs: {
    field: string;
    originalValue: string;
    submittedValue: string;
    changed: boolean;
  }[];
}

export interface ForensicsExtractedFields {
  companyName: string | null;
  candidateName: string | null;
  designation: string | null;
  compensation: string | null;
  baseSalaryNumeric: number | null;
  annualCtc: string | null;
  annualCtcNumeric: number | null;
  fixedSalary: string | null;
  fixedSalaryNumeric: number | null;
  variableSalary: string | null;
  variableSalaryNumeric: number | null;
  joiningDate: string | null;
  hrEmail: string | null;
  offerCode: string | null;
  issuedDate: string | null;
  expiryDate: string | null;
  extractionMethod: 'pdf_text_stream' | 'gemini_multimodal_ocr' | 'hybrid';
}

export interface FraudDetectorCheck {
  id: string;
  label: string;
  status: 'passed' | 'matched' | 'confirmed' | 'unverified' | 'suspicious' | 'inconsistent' | 'failed' | 'warning';
  severity: 'low' | 'medium' | 'high';
  detail: string;
}

export interface FraudDetectorReport {
  fraudRiskScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  authenticityAssessment: string;
  summaryChecks: FraudDetectorCheck[];
  detectedIssues: string[];
  verificationRecommendations: string[];
}

export interface DuplicateOfferIntelligence {
  caseType: 'exact_duplicate' | 'potential_duplicate' | 'no_duplicate';
  headline: 'EXACT DUPLICATE DETECTED' | 'POTENTIAL DUPLICATE DETECTED' | 'NO DUPLICATE FOUND';
  advisoryNote: string;
  originalOfferId?: string;
  duplicateOfferId?: string;
  submittedTimestamp: string;
  originalTimestamp?: string;
  matchingFingerprint?: string;
  similarityPercentage: number;
  matchingFields: string[];
  differencesDetected: string[];
  comparisons: {
    offerCode: string;
    companyName: string;
    candidateName: string;
    roleTitle: string;
    similarityPercentage: number;
    sha256Match: boolean;
    offerIdMatch: boolean;
    uploadedAt: string;
  }[];
}

export interface IssuerDigitalVerification {
  badge: 'GREEN' | 'YELLOW' | 'RED';
  headline: 'ISSUER VERIFIED' | 'PENDING VERIFICATION' | 'VERIFICATION FAILED';
  companyIdentityConfirmed: boolean;
  offerIdMatched: boolean;
  documentHashMatched: boolean;
  digitalSignatureValid: boolean;
  reason: string;
  signatureNote: string;
}

export interface ForensicsAnalysisReport {
  evidence: {
    check: string;
    status: 'pass' | 'warn' | 'fail' | 'info';
    detail: string;
  }[];
  indicators: {
    id: string;
    severity: 'low' | 'medium' | 'high';
    field: string;
    finding: string;
    explanation: string;
  }[];
  aiAssessment: {
    available: boolean;
    model: string | null;
    advisoryLabel: string;
    riskTier: 'low' | 'elevated' | 'high_anomaly' | 'unavailable';
    summary: string;
    reasoningPoints: string[];
    errorNote?: string;
  };
  extractedFields: ForensicsExtractedFields;
  rawExtractedText: string;
}

export interface VerificationAnalysisResult {
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  sha256Hash: string;
  normalizedTextHash: string;
  simhash64: string;
  analyzedAt: string;
  status: 'verified' | 'tampered' | 'unregistered' | 'duplicate' | 'formatting_variant';
  riskScore: number;
  matchedOffer?: OfferRecord;
  issuerConfirmationStatus: IssuerConfirmationStatus;
  signatureVerified: boolean;
  dnaComparison: OfferDnaComparison;
  forensics: ForensicsAnalysisReport;
  fraudDetector: FraudDetectorReport;
  duplicateIntelligence: DuplicateOfferIntelligence;
  issuerVerification: IssuerDigitalVerification;
  documentDetails: {
    pdfProducer: string;
    creationTimestamp: string;
    modTimestamp: string;
    eofCount: number;
    signatureHeader: string;
    issuerDomain: string;
    pageCount: number;
  };
  riskFactors: {
    label: string;
    score: number;
    maxScore: number;
    status: 'pass' | 'warn' | 'fail';
  }[];
  explanations: {
    check: string;
    passed: boolean;
    detail: string;
  }[];
}

export interface FraudGraphNode {
  id: string;
  type: 'offer' | 'company' | 'fingerprint' | 'report';
  label: string;
  status: string;
  riskScore?: number;
  attributes: Record<string, string | number | boolean>;
}

export interface FraudGraphLink {
  source: string;
  target: string;
  relationship:
    | 'ISSUED_BY'
    | 'HAS_FINGERPRINT'
    | 'EXACT_DUPLICATE'
    | 'SIMILAR_CONTENT'
    | 'FLAGGED_BY'
    | 'MODIFIED_FROM';
  weight: number;
  label: string;
}

export interface FraudGraphPayload {
  directed: false;
  multigraph: false;
  graph: {
    schema: 'networkx-node-link-v1';
    generatedAt: string;
    advisoryNotice: string;
  };
  nodes: FraudGraphNode[];
  links: FraudGraphLink[];
  investigationLeads: {
    id: string;
    title: string;
    severity: 'info' | 'medium' | 'high';
    connectedNodes: string[];
    explanation: string;
    nonAccusatoryNote: string;
  }[];
}

export interface AdversarialScenarioResult {
  scenarioId: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  title: string;
  subtitle: string;
  inputDocument: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    documentTextPreview: string;
    metadataSummary: string;
  };
  processingSteps: {
    step: number;
    module: string;
    action: string;
    durationMs: number;
    outcome: 'ok' | 'warn' | 'alert';
  }[];
  cryptographicResults: {
    sha256Hash: string;
    normalizedTextHash: string;
    simhash64: string;
    signatureStatus: string;
    ledgerMatch: string;
  };
  detectedDifferences: OfferDnaComparison;
  evidence: ForensicsAnalysisReport['evidence'];
  explanation: string;
  aiAssessment: ForensicsAnalysisReport['aiAssessment'];
  finalStatus: string;
  finalRiskScore: number;
  passportTimeline: PassportLifecycleStep[];
}

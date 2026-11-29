import fs from 'node:fs';
import path from 'node:path';
import {
  buildCanonicalOfferPayload,
  buildSyntheticOfferPdfBuffer,
  computeNormalizedTextHash,
  computeSha256Hex,
  computeSimhash64,
  generateEd25519Keypair,
  signCanonicalPayload,
  type Ed25519KeyRecord,
} from './cryptoEngine.ts';
import { createLedgerBlock } from './trustLedger.ts';
import type {
  AppealRecord,
  AuditLogEntry,
  BlacklistEntry,
  CompanyVerificationRequest,
  DuplicateAlertRecord,
  FraudReport,
  HrAccessRequest,
  OfferRecord,
  PassportLifecycleStep,
  PlatformNotification,
  SalaryPrivacySettings,
  UserAccount,
  VerificationHistoryEntry,
} from '../src/types/index.ts';

export interface StoredUserRecord extends UserAccount {
  passwordHash?: string; // scrypt salt:hash for custom registered users
}

export interface OfferTrustDatabaseState {
  storageMode: 'server-file-store';
  postgresConfigured: boolean;
  users: StoredUserRecord[];
  companyKeys: Record<string, Ed25519KeyRecord>;
  offers: OfferRecord[];
  documentTexts: Record<string, string>;
  syntheticOfferPdfs: Record<string, string>; // offerCode -> base64 PDF
  evidenceFiles: Record<string, string>; // evidenceId -> base64
  privacySettingsByEmail: Record<string, SalaryPrivacySettings>;
  accessRequests: HrAccessRequest[];
  verificationHistory: VerificationHistoryEntry[];
  companyVerifications: CompanyVerificationRequest[];
  fraudReports: FraudReport[];
  blacklist: BlacklistEntry[];
  appeals: AppealRecord[];
  duplicateAlerts: DuplicateAlertRecord[];
  notifications: PlatformNotification[];
  trustLedger: AuditLogEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'offertrust-store.json');

function makeOfferDocumentText(fields: {
  offerCode: string;
  companyName: string;
  candidateName: string;
  roleTitle: string;
  department: string;
  baseSalary: number;
  variableSalary?: number;
  annualCtc?: number;
  joiningDate?: string;
  hrEmail?: string;
  equityGrant: string;
  signingBonus: number;
  issuedDate: string;
  expiryDate: string;
}): string {
  const fixed = fields.baseSalary;
  const variable = fields.variableSalary ?? fields.signingBonus;
  const ctc = fields.annualCtc ?? fixed + variable;
  const hrEmail =
    fields.hrEmail ??
    `talent@${fields.companyName
      .replace(' (Demo)', '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.demo`;
  const joiningDate = fields.joiningDate ?? '2027-01-15';

  return [
    'OFFERTRUST NEXUS VERIFIED EMPLOYMENT OFFER (SYNTHETIC DEMO)',
    `Offer ID: ${fields.offerCode}`,
    `Company: ${fields.companyName}`,
    `Candidate: ${fields.candidateName}`,
    `Designation: ${fields.roleTitle}`,
    `Department: ${fields.department}`,
    `Annual CTC: $${ctc.toLocaleString()} USD`,
    `Fixed Salary: $${fixed.toLocaleString()} USD`,
    `Variable Salary: $${variable.toLocaleString()} USD`,
    `Base Salary: $${fixed.toLocaleString()} USD`,
    `Equity Grant: ${fields.equityGrant}`,
    `Signing Bonus: $${fields.signingBonus.toLocaleString()} USD`,
    `Joining Date: ${joiningDate}`,
    `HR Email: ${hrEmail}`,
    `Issued Date: ${fields.issuedDate}`,
    `Expiry Date: ${fields.expiryDate}`,
  ].join('\n');
}

function buildInitialSeedState(): OfferTrustDatabaseState {
  const northstarKey = generateEd25519Keypair('northstar-cloud.demo', 'Northstar Cloud Systems (Demo)');
  const vanguardKey = generateEd25519Keypair('vanguard-biocompute.demo', 'Vanguard BioCompute (Demo)');
  const meridianKey = generateEd25519Keypair('meridian-fintech.demo', 'Meridian FinTech Labs (Demo)');

  const companyKeys: Record<string, Ed25519KeyRecord> = {
    'northstar-cloud.demo': northstarKey,
    'vanguard-biocompute.demo': vanguardKey,
    'meridian-fintech.demo': meridianKey,
  };

  const users: StoredUserRecord[] = [
    {
      id: 'usr-cand-01',
      name: 'Aarav Mehta',
      email: 'aarav.mehta@demo-mail.example',
      role: 'candidate',
      organization: 'Independent Candidate',
      title: 'Senior Distributed Systems Engineer',
      avatarUrl: '/src/assets/images/avatar_candidate_1795933221154.jpg',
      accountStatus: 'active',
      joinedDate: '2026-08-14',
      isDemo: true,
    },
    {
      id: 'usr-hr-01',
      name: 'Claire Vance',
      email: 'claire.vance@meridian-fintech.demo',
      role: 'hr',
      organization: 'Meridian FinTech Labs (Demo)',
      title: 'VP of Talent Verification',
      avatarUrl: '/src/assets/images/avatar_hr_1795933221484.jpg',
      accountStatus: 'active',
      joinedDate: '2026-06-02',
      isDemo: true,
    },
    {
      id: 'usr-comp-01',
      name: 'Marcus Thorne',
      email: 'signing@northstar-cloud.demo',
      role: 'company',
      organization: 'Northstar Cloud Systems (Demo)',
      title: 'Head of People Operations & Signing Authority',
      avatarUrl: '/src/assets/images/avatar_candidate_1795933221154.jpg',
      accountStatus: 'active',
      joinedDate: '2026-05-19',
      isDemo: true,
    },
    {
      id: 'usr-adm-01',
      name: 'Elena Rostova',
      email: 'elena.rostova@offertrust-nexus.demo',
      role: 'admin',
      organization: 'OFFERTRUST NEXUS Trust & Safety',
      title: 'Lead Cryptographic Compliance Officer',
      avatarUrl: '/src/assets/images/avatar_admin_1795933221621.jpg',
      accountStatus: 'active',
      joinedDate: '2026-01-10',
      isDemo: true,
    },
    {
      id: 'usr-cand-02',
      name: 'Sofia Lindqvist',
      email: 'sofia.l@demo-mail.example',
      role: 'candidate',
      organization: 'Independent Candidate',
      title: 'Staff Security Architect',
      avatarUrl: '/src/assets/images/avatar_hr_1795933221484.jpg',
      accountStatus: 'active',
      joinedDate: '2026-09-21',
      isDemo: true,
    },
    {
      id: 'usr-hr-02',
      name: 'Devon Brooks',
      email: 'devon.b@helios-robotics.demo',
      role: 'hr',
      organization: 'Helios Robotics Corp (Demo)',
      title: 'Senior Technical Recruiter',
      avatarUrl: '/src/assets/images/avatar_candidate_1795933221154.jpg',
      accountStatus: 'suspended',
      joinedDate: '2026-07-11',
      isDemo: true,
    },
  ];

  // Build initial TrustLedger genesis + seeded chained entries
  let trustLedger: AuditLogEntry[] = [];
  const pushLedger = (input: Parameters<typeof createLedgerBlock>[1]) => {
    const blk = createLedgerBlock(trustLedger, input);
    trustLedger = [...trustLedger, blk];
    return blk;
  };

  const b0 = pushLedger({
    timestamp: '2026-05-19 08:00:00 UTC',
    actor: 'TrustLedger Genesis Authority',
    actorRole: 'system',
    eventCategory: 'system',
    action: 'GENESIS_BLOCK_INITIALIZED',
    target: 'OFFERTRUST-NEXUS-LEDGER',
    outcome: 'success',
    details: 'SHA-256 hash-chained audit ledger initialized.',
  });

  const bIssue8841 = pushLedger({
    timestamp: '2026-11-04 09:12:10 UTC',
    actor: 'Marcus Thorne',
    actorRole: 'company',
    eventCategory: 'issuance',
    action: 'OFFER_ISSUED_AND_SIGNED',
    target: 'OTN-2026-8841',
    outcome: 'success',
    details: 'Ed25519 signature anchored for Northstar Cloud Systems (Demo).',
  });

  const bConsent8841 = pushLedger({
    timestamp: '2026-11-27 14:20:04 UTC',
    actor: 'Claire Vance',
    actorRole: 'hr',
    eventCategory: 'consent',
    action: 'SALARY_ACCESS_REQUESTED',
    target: 'OTN-2026-8841',
    outcome: 'success',
    details: 'HR requested scoped compensation access (pending candidate approval).',
  });

  const bIssue5492 = pushLedger({
    timestamp: '2026-11-10 11:05:30 UTC',
    actor: 'Marcus Thorne',
    actorRole: 'company',
    eventCategory: 'issuance',
    action: 'OFFER_HASH_ANCHORED',
    target: 'OTN-2026-5492',
    outcome: 'success',
    details: 'Ed25519 signature anchored for Sofia Lindqvist.',
  });

  const bTamper4118 = pushLedger({
    timestamp: '2026-11-21 08:31:02 UTC',
    actor: 'OfferForensics Engine',
    actorRole: 'system',
    eventCategory: 'investigation',
    action: 'HASH_DIVERGENCE_FLAGGED',
    target: 'OTN-2026-4118',
    outcome: 'blocked',
    details: 'Submitted PDF SHA-256 diverged from Meridian FinTech Labs baseline; queued for human review.',
  });

  const bConsentDeclined = pushLedger({
    timestamp: '2026-11-19 16:45:19 UTC',
    actor: 'Aarav Mehta',
    actorRole: 'candidate',
    eventCategory: 'consent',
    action: 'SALARY_ACCESS_DECLINED',
    target: 'Stratos Aerospace AI (Demo)',
    outcome: 'warning',
    details: 'Candidate denied salary disclosure while keeping authenticity verifiable.',
  });

  const documentTexts: Record<string, string> = {};
  const syntheticOfferPdfs: Record<string, string> = {};
  const evidenceFiles: Record<string, string> = {};

  function buildSeededOffer(cfg: {
    id: string;
    offerCode: string;
    passportId: string;
    candidateName: string;
    candidateEmail: string;
    companyName: string;
    companyDomain: string;
    roleTitle: string;
    department: string;
    baseSalary: number;
    variableSalary?: number;
    annualCtc?: number;
    joiningDate?: string;
    hrEmail?: string;
    equityGrant: string;
    signingBonus: number;
    issuedDate: string;
    expiryDate: string;
    status: OfferRecord['status'];
    issuerConfirmationStatus: OfferRecord['issuerConfirmationStatus'];
    riskScore: number;
    issuerSigned: boolean;
    fileName: string;
    explanationNotes: string[];
    tamperedVariant?: {
      editedSalary: number;
      editedFileName: string;
      producer: string;
      modDate: string;
    };
  }): OfferRecord {
    const variableSalary = cfg.variableSalary ?? cfg.signingBonus;
    const annualCtc = cfg.annualCtc ?? cfg.baseSalary + variableSalary;
    const joiningDate = cfg.joiningDate ?? '2027-01-15';
    const hrEmail = cfg.hrEmail ?? `people-ops@${cfg.companyDomain}`;

    const text = makeOfferDocumentText({
      ...cfg,
      variableSalary,
      annualCtc,
      joiningDate,
      hrEmail,
    });
    documentTexts[cfg.offerCode] = text;

    const pdfBuf = buildSyntheticOfferPdfBuffer({
      title: `Offer ${cfg.offerCode} - ${cfg.companyName}`,
      lines: text.split('\n'),
      producer: 'OFFERTRUST HSM PDF Signer v2.1 (Synthetic)',
      creationDate: `${cfg.issuedDate} 09:14:22 UTC`,
    });
    syntheticOfferPdfs[cfg.offerCode] = pdfBuf.toString('base64');

    const baselineSha = computeSha256Hex(pdfBuf);
    const normHash = computeNormalizedTextHash(text);
    const simhash64 = computeSimhash64(text);

    const keyRec = companyKeys[cfg.companyDomain];
    let signature: string | null = null;
    let keyFingerprint: string | null = keyRec?.keyFingerprint ?? null;

    if (cfg.issuerSigned && keyRec) {
      const canonical = buildCanonicalOfferPayload({
        offerCode: cfg.offerCode,
        companyDomain: cfg.companyDomain,
        candidateEmail: cfg.candidateEmail,
        roleTitle: cfg.roleTitle,
        baseSalary: cfg.baseSalary,
        issuedDate: cfg.issuedDate,
        sha256Hash: baselineSha,
      });
      signature = signCanonicalPayload(keyRec.privateKeyPem, canonical);
    }

    const versions: OfferRecord['versions'] = [
      {
        version: 1,
        label: 'Original Anchored Issuance',
        fileName: cfg.fileName,
        fileSizeBytes: pdfBuf.length,
        sha256Hash: baselineSha,
        normalizedTextHash: normHash,
        simhash64,
        pdfProducer: 'OFFERTRUST HSM PDF Signer v2.1 (Synthetic)',
        eofCount: 1,
        uploadedAt: `${cfg.issuedDate} 09:14:22 UTC`,
        uploadedBy: cfg.issuerSigned ? cfg.companyName : cfg.candidateName,
        similarityToV1: 1,
        diffSummary: ['Baseline canonical offer document anchored.'],
        extractedPreview: text,
      },
    ];

    let activeSha = baselineSha;
    let activeNorm = normHash;
    let activeSim = simhash64;
    let activeFileName = cfg.fileName;
    let activeSize = pdfBuf.length;

    if (cfg.tamperedVariant) {
      const editedText = makeOfferDocumentText({
        ...cfg,
        baseSalary: cfg.tamperedVariant.editedSalary,
      });
      const editedPdf = buildSyntheticOfferPdfBuffer({
        title: `Offer ${cfg.offerCode} - ${cfg.companyName}`,
        lines: editedText.split('\n'),
        producer: cfg.tamperedVariant.producer,
        creationDate: `${cfg.issuedDate} 09:14:22 UTC`,
        modDate: cfg.tamperedVariant.modDate,
        extraIncrementalEditComment: 'Post-issuance compensation text layer edit',
      });
      const editedSha = computeSha256Hex(editedPdf);
      const editedNorm = computeNormalizedTextHash(editedText);
      const editedSim = computeSimhash64(editedText);
      syntheticOfferPdfs[`${cfg.offerCode}-TAMPERED`] = editedPdf.toString('base64');

      versions.push({
        version: 2,
        label: 'Submitted Edited Artifact',
        fileName: cfg.tamperedVariant.editedFileName,
        fileSizeBytes: editedPdf.length,
        sha256Hash: editedSha,
        normalizedTextHash: editedNorm,
        simhash64: editedSim,
        pdfProducer: cfg.tamperedVariant.producer,
        eofCount: 2,
        uploadedAt: cfg.tamperedVariant.modDate,
        uploadedBy: 'External Verifier Submission',
        similarityToV1: 0.86,
        diffSummary: [
          `Base Salary changed: $${cfg.baseSalary.toLocaleString()} → $${cfg.tamperedVariant.editedSalary.toLocaleString()} (+$${(
            cfg.tamperedVariant.editedSalary - cfg.baseSalary
          ).toLocaleString()})`,
          'Incremental PDF %%EOF update detected (2 EOF markers).',
        ],
        extractedPreview: editedText,
      });

      // Keep baseline hash on the offer record as expected hash, or store submitted on fraud report
      activeSha = baselineSha;
      activeFileName = cfg.tamperedVariant.editedFileName;
      activeSize = editedPdf.length;
    }

    const timeline: PassportLifecycleStep[] = [
      {
        stage: 'Created',
        status: 'completed',
        timestamp: `${cfg.issuedDate} 09:10:00 UTC`,
        eventId: `EVT-${cfg.offerCode}-01`,
        ledgerRef: b0.recordHash.slice(0, 16),
        actor: cfg.issuerSigned ? cfg.companyName : cfg.candidateName,
        summary: `Offer draft structured and assigned ${cfg.offerCode}.`,
      },
      {
        stage: 'Issued',
        status: 'completed',
        timestamp: `${cfg.issuedDate} 09:12:10 UTC`,
        eventId: `EVT-${cfg.offerCode}-02`,
        ledgerRef: bIssue8841.recordHash.slice(0, 16),
        actor: cfg.companyName,
        summary: `Anchored to ${cfg.companyDomain} registry namespace.`,
      },
      {
        stage: 'Signed',
        status: cfg.issuerSigned ? 'completed' : 'pending',
        timestamp: cfg.issuerSigned ? `${cfg.issuedDate} 09:14:22 UTC` : null,
        eventId: cfg.issuerSigned ? `EVT-${cfg.offerCode}-03` : null,
        ledgerRef: cfg.issuerSigned ? keyFingerprint : null,
        actor: cfg.issuerSigned ? `${cfg.companyName} HSM Authority` : 'Awaiting Employer Key',
        summary: cfg.issuerSigned
          ? `Signed with Ed25519 key ${keyFingerprint}.`
          : 'Pending employer Ed25519 counter-signature.',
      },
      {
        stage: 'Uploaded',
        status: 'completed',
        timestamp: `${cfg.issuedDate} 10:02:15 UTC`,
        eventId: `EVT-${cfg.offerCode}-04`,
        ledgerRef: activeSha.slice(0, 16),
        actor: cfg.candidateName,
        summary: `Document SHA-256 DNA stored in Candidate Vault (${versions.length} version${
          versions.length > 1 ? 's' : ''
        }).`,
      },
      {
        stage: 'Verified',
        status:
          cfg.status === 'verified'
            ? 'completed'
            : cfg.status === 'flagged'
            ? 'flagged'
            : 'pending',
        timestamp: cfg.status !== 'pending' ? '2026-11-27 11:05:00 UTC' : null,
        eventId: cfg.status !== 'pending' ? `EVT-${cfg.offerCode}-05` : null,
        ledgerRef:
          cfg.status === 'flagged'
            ? bTamper4118.recordHash.slice(0, 16)
            : bIssue5492.recordHash.slice(0, 16),
        actor: 'OfferForensics & DNA Engine',
        summary:
          cfg.status === 'verified'
            ? 'SHA-256 digest and Ed25519 signature verified.'
            : cfg.status === 'flagged'
            ? 'Version divergence flagged for investigation review.'
            : 'Awaiting employer signature to complete verification.',
      },
      {
        stage: 'Consent Managed',
        status: 'completed',
        timestamp: '2026-11-27 14:20:04 UTC',
        eventId: `EVT-${cfg.offerCode}-06`,
        ledgerRef: bConsent8841.recordHash.slice(0, 16),
        actor: cfg.candidateName,
        summary: 'SalaryShield default lock active (compensation masked unless consented).',
      },
      {
        stage: 'Final Status',
        status:
          cfg.status === 'verified'
            ? 'completed'
            : cfg.status === 'flagged'
            ? 'flagged'
            : 'pending',
        timestamp: '2026-11-28 08:00:00 UTC',
        eventId: `EVT-${cfg.offerCode}-07`,
        ledgerRef: bConsentDeclined.recordHash.slice(0, 16),
        actor: 'Trust Passport Authority',
        summary:
          cfg.status === 'verified'
            ? 'Active Verified Trust Passport.'
            : cfg.status === 'flagged'
            ? 'Under Investigation / Appeal Queue.'
            : 'Issuer Confirmation Pending.',
      },
    ];

    return {
      id: cfg.id,
      offerCode: cfg.offerCode,
      passportId: cfg.passportId,
      candidateName: cfg.candidateName,
      candidateEmail: cfg.candidateEmail,
      companyName: cfg.companyName,
      companyDomain: cfg.companyDomain,
      roleTitle: cfg.roleTitle,
      department: cfg.department,
      baseSalary: cfg.baseSalary,
      annualCtc,
      fixedSalary: cfg.baseSalary,
      variableSalary,
      joiningDate,
      hrEmail,
      attestedBy: cfg.issuerSigned ? `${cfg.companyName} Signing Authority` : undefined,
      attestedAt: cfg.issuerSigned ? `${cfg.issuedDate} 09:14:22 UTC` : undefined,
      equityGrant: cfg.equityGrant,
      signingBonus: cfg.signingBonus,
      currency: 'USD',
      issuedDate: cfg.issuedDate,
      expiryDate: cfg.expiryDate,
      status: cfg.status,
      issuerConfirmationStatus: cfg.issuerConfirmationStatus,
      sha256Hash: activeSha,
      normalizedTextHash: activeNorm,
      simhash64: activeSim,
      ed25519Signature: signature,
      signingKeyFingerprint: keyFingerprint,
      signatureVerified: Boolean(signature),
      riskScore: cfg.riskScore,
      issuerSigned: cfg.issuerSigned,
      fileName: activeFileName,
      fileSizeBytes: activeSize,
      explanationNotes: cfg.explanationNotes,
      versions,
      lifecycleTimeline: timeline,
      isSyntheticDemo: true,
    };
  }

  const off101 = buildSeededOffer({
    id: 'off-101',
    offerCode: 'OTN-2026-8841',
    passportId: 'OTP-2026-8841',
    candidateName: 'Aarav Mehta',
    candidateEmail: 'aarav.mehta@demo-mail.example',
    companyName: 'Northstar Cloud Systems (Demo)',
    companyDomain: 'northstar-cloud.demo',
    roleTitle: 'Staff Infrastructure Engineer',
    department: 'Core Compute Platform',
    baseSalary: 195000,
    variableSalary: 25000,
    annualCtc: 220000,
    joiningDate: '2027-01-15',
    hrEmail: 'signing@northstar-cloud.demo',
    equityGrant: '18,000 RSUs / 4-yr vest',
    signingBonus: 25000,
    issuedDate: '2026-11-04',
    expiryDate: '2027-12-15',
    status: 'verified',
    issuerConfirmationStatus: 'verified',
    riskScore: 4,
    issuerSigned: true,
    fileName: 'Northstar_Offer_OTN-2026-8841.pdf',
    explanationNotes: [
      'SHA-256 document digest matches Northstar Cloud Systems (Demo) ledger entry.',
      'Ed25519 cryptographic signature verified against northstar-cloud.demo authority key.',
      'Single %%EOF structure with no post-issuance incremental modifications detected.',
    ],
  });

  const off102 = buildSeededOffer({
    id: 'off-102',
    offerCode: 'OTN-2026-7730',
    passportId: 'OTP-2026-7730',
    candidateName: 'Aarav Mehta',
    candidateEmail: 'aarav.mehta@demo-mail.example',
    companyName: 'Vanguard BioCompute (Demo)',
    companyDomain: 'vanguard-biocompute.demo',
    roleTitle: 'Principal Cloud Architect',
    department: 'Genomics Pipeline',
    baseSalary: 212000,
    variableSalary: 18000,
    annualCtc: 230000,
    joiningDate: '2027-02-01',
    hrEmail: 'talent@vanguard-biocompute.demo',
    equityGrant: '0.12% Options / 4-yr vest',
    signingBonus: 15000,
    issuedDate: '2026-10-18',
    expiryDate: '2027-11-30',
    status: 'verified',
    issuerConfirmationStatus: 'verified',
    riskScore: 7,
    issuerSigned: true,
    fileName: 'Vanguard_BioCompute_Offer_7730.pdf',
    explanationNotes: [
      'SHA-256 digest confirmed against Vanguard BioCompute (Demo) signing authority.',
      'Ed25519 signature valid and within active offer acceptance window.',
    ],
  });

  const off103 = buildSeededOffer({
    id: 'off-103',
    offerCode: 'OTN-2026-6109',
    passportId: 'OTP-2026-6109',
    candidateName: 'Aarav Mehta',
    candidateEmail: 'aarav.mehta@demo-mail.example',
    companyName: 'Apex Quantum Ventures (Demo)',
    companyDomain: 'apex-quantum.demo',
    roleTitle: 'Lead Platform Security Engineer',
    department: 'Zero Trust Core',
    baseSalary: 184000,
    variableSalary: 16000,
    annualCtc: 200000,
    joiningDate: '2027-02-15',
    hrEmail: 'people@apex-quantum.demo',
    equityGrant: '12,000 RSUs / 4-yr vest',
    signingBonus: 10000,
    issuedDate: '2026-11-22',
    expiryDate: '2027-12-20',
    status: 'pending',
    issuerConfirmationStatus: 'pending',
    riskScore: 28,
    issuerSigned: false,
    fileName: 'Apex_Quantum_Draft_Offer.pdf',
    explanationNotes: [
      'Document SHA-256 computed and anchored by candidate.',
      'Awaiting cryptographic Ed25519 counter-signature from Apex Quantum Ventures (Demo).',
    ],
  });

  const off104 = buildSeededOffer({
    id: 'off-104',
    offerCode: 'OTN-2026-5492',
    passportId: 'OTP-2026-5492',
    candidateName: 'Sofia Lindqvist',
    candidateEmail: 'sofia.l@demo-mail.example',
    companyName: 'Northstar Cloud Systems (Demo)',
    companyDomain: 'northstar-cloud.demo',
    roleTitle: 'Director of Security Engineering',
    department: 'Trust & Cryptography',
    baseSalary: 245000,
    variableSalary: 35000,
    annualCtc: 280000,
    joiningDate: '2027-01-10',
    hrEmail: 'signing@northstar-cloud.demo',
    equityGrant: '28,000 RSUs / 4-yr vest',
    signingBonus: 35000,
    issuedDate: '2026-11-10',
    expiryDate: '2027-12-10',
    status: 'verified',
    issuerConfirmationStatus: 'verified',
    riskScore: 3,
    issuerSigned: true,
    fileName: 'Northstar_Director_Offer_5492.pdf',
    explanationNotes: [
      'Verified authentic by Northstar Cloud Systems (Demo) Ed25519 signing key.',
      'PDF structure and cross-reference table intact.',
    ],
  });

  const off105 = buildSeededOffer({
    id: 'off-105',
    offerCode: 'OTN-2026-4118',
    passportId: 'OTP-2026-4118',
    candidateName: 'Jordan Patel',
    candidateEmail: 'jordan.p@demo-mail.example',
    companyName: 'Meridian FinTech Labs (Demo)',
    companyDomain: 'meridian-fintech.demo',
    roleTitle: 'Senior Backend Engineer',
    department: 'Ledger Clearing',
    baseSalary: 185000,
    variableSalary: 20000,
    annualCtc: 205000,
    joiningDate: '2026-12-01',
    hrEmail: 'claire.vance@meridian-fintech.demo',
    equityGrant: '15,000 RSUs / 4-yr vest',
    signingBonus: 20000,
    issuedDate: '2026-10-02',
    expiryDate: '2026-11-01',
    status: 'flagged',
    issuerConfirmationStatus: 'verified',
    riskScore: 86,
    issuerSigned: true,
    fileName: 'Meridian_Offer_4118_Original.pdf',
    explanationNotes: [
      'Submitted v2 PDF SHA-256 does not match Meridian FinTech Labs (Demo) baseline issuance.',
      'PDF ModDate and incremental %%EOF marker indicate post-issuance edit (+14 days).',
      'Extracted compensation ($230,000) diverges by +$45,000 from baseline signed payload ($185,000).',
    ],
    tamperedVariant: {
      editedSalary: 230000,
      editedFileName: 'Meridian_Offer_Edited_v3.pdf',
      producer: 'Desktop PDF Editor 4.2 (Post-Issue Edit)',
      modDate: '2026-10-16 14:22:09 UTC',
    },
  });

  const offers = [off101, off102, off103, off104, off105];
  const tamperedHash4118 = off105.versions[1]?.sha256Hash ?? off105.sha256Hash;

  const defaultPrivacy: SalaryPrivacySettings = {
    maskBaseSalaryByDefault: true,
    maskEquityAndBonus: true,
    requireExplicitConsent: true,
    autoExpireAccessHours: 72,
    notifyOnHashLookup: true,
  };

  const accessRequests: HrAccessRequest[] = [
    {
      id: 'req-01',
      offerCode: 'OTN-2026-8841',
      requestingHrName: 'Claire Vance',
      requestingOrg: 'Meridian FinTech Labs (Demo)',
      candidateName: 'Aarav Mehta',
      candidateEmail: 'aarav.mehta@demo-mail.example',
      purpose: 'Competing offer verification for Staff Engineer final compensation alignment.',
      requestedFields: ['Offer Authenticity', 'Role Title', 'Base Salary', 'Equity Grant'],
      requestedAt: '2026-11-27 14:20 UTC',
      expiresAt: '2027-12-30 14:20 UTC',
      status: 'pending',
      history: [
        {
          id: 'ah-01',
          timestamp: '2026-11-27 14:20 UTC',
          action: 'requested',
          actor: 'Claire Vance (Meridian FinTech Labs)',
          detail: 'Requested 72h scoped access to Base Salary & Equity Grant.',
        },
      ],
    },
    {
      id: 'req-02',
      offerCode: 'OTN-2026-7730',
      requestingHrName: 'Hannah Sterling',
      requestingOrg: 'Helios Robotics Corp (Demo)',
      candidateName: 'Aarav Mehta',
      candidateEmail: 'aarav.mehta@demo-mail.example',
      purpose: 'Pre-employment offer validity & employment timeline confirmation.',
      requestedFields: ['Offer Authenticity', 'Issue Date'],
      requestedAt: '2026-11-24 09:15 UTC',
      expiresAt: '2027-12-27 09:15 UTC',
      status: 'approved_masked',
      history: [
        {
          id: 'ah-02',
          timestamp: '2026-11-24 09:15 UTC',
          action: 'requested',
          actor: 'Hannah Sterling (Helios Robotics)',
          detail: 'Requested authenticity verification.',
        },
        {
          id: 'ah-03',
          timestamp: '2026-11-24 10:05 UTC',
          action: 'approved_masked',
          actor: 'Aarav Mehta',
          detail: 'Approved authenticity check with salary strictly masked.',
        },
      ],
    },
    {
      id: 'req-03',
      offerCode: 'OTN-2026-8841',
      requestingHrName: 'Liam O’Connor',
      requestingOrg: 'Stratos Aerospace AI (Demo)',
      candidateName: 'Aarav Mehta',
      candidateEmail: 'aarav.mehta@demo-mail.example',
      purpose: 'Executive compensation benchmark verification.',
      requestedFields: ['Offer Authenticity', 'Base Salary', 'Signing Bonus'],
      requestedAt: '2026-11-19 16:45 UTC',
      expiresAt: '2026-11-22 16:45 UTC',
      status: 'declined',
      history: [
        {
          id: 'ah-04',
          timestamp: '2026-11-19 16:45 UTC',
          action: 'requested',
          actor: 'Liam O’Connor (Stratos Aerospace AI)',
          detail: 'Requested compensation benchmark access.',
        },
        {
          id: 'ah-05',
          timestamp: '2026-11-19 17:02 UTC',
          action: 'declined',
          actor: 'Aarav Mehta',
          detail: 'Candidate declined compensation disclosure.',
        },
      ],
    },
    {
      id: 'req-04',
      offerCode: 'OTN-2026-5492',
      requestingHrName: 'Claire Vance',
      requestingOrg: 'Meridian FinTech Labs (Demo)',
      candidateName: 'Sofia Lindqvist',
      candidateEmail: 'sofia.l@demo-mail.example',
      purpose: 'Final executive compensation verification.',
      requestedFields: ['Offer Authenticity', 'Base Salary', 'Equity Grant'],
      requestedAt: '2026-11-25 16:10 UTC',
      expiresAt: '2027-12-30 16:10 UTC',
      status: 'approved_full',
      history: [
        {
          id: 'ah-06',
          timestamp: '2026-11-25 16:10 UTC',
          action: 'requested',
          actor: 'Claire Vance',
          detail: 'Requested full compensation verification.',
        },
        {
          id: 'ah-07',
          timestamp: '2026-11-25 16:35 UTC',
          action: 'approved_full',
          actor: 'Sofia Lindqvist',
          detail: 'Approved time-limited compensation access.',
        },
      ],
    },
  ];

  const verificationHistory: VerificationHistoryEntry[] = [
    {
      id: 'vh-01',
      offerCode: 'OTN-2026-8841',
      candidateName: 'Aarav Mehta',
      issuingCompany: 'Northstar Cloud Systems (Demo)',
      verifiedBy: 'Claire Vance (Meridian FinTech Labs)',
      verifiedAt: '2026-11-27 11:05 UTC',
      result: 'verified',
      riskScore: 4,
      salaryDisclosed: false,
      sha256Snippet: `${off101.sha256Hash.slice(0, 8)}...${off101.sha256Hash.slice(-8)}`,
    },
    {
      id: 'vh-02',
      offerCode: 'OTN-2026-5492',
      candidateName: 'Sofia Lindqvist',
      issuingCompany: 'Northstar Cloud Systems (Demo)',
      verifiedBy: 'Claire Vance (Meridian FinTech Labs)',
      verifiedAt: '2026-11-25 16:42 UTC',
      result: 'verified',
      riskScore: 3,
      salaryDisclosed: true,
      sha256Snippet: `${off104.sha256Hash.slice(0, 8)}...${off104.sha256Hash.slice(-8)}`,
    },
    {
      id: 'vh-03',
      offerCode: 'OTN-2026-4118',
      candidateName: 'Jordan Patel',
      issuingCompany: 'Meridian FinTech Labs (Demo)',
      verifiedBy: 'Claire Vance (Meridian FinTech Labs)',
      verifiedAt: '2026-11-21 08:30 UTC',
      result: 'flagged',
      riskScore: 86,
      salaryDisclosed: false,
      sha256Snippet: `${tamperedHash4118.slice(0, 8)}...${tamperedHash4118.slice(-8)}`,
    },
    {
      id: 'vh-04',
      offerCode: 'OTN-2026-7730',
      candidateName: 'Aarav Mehta',
      issuingCompany: 'Vanguard BioCompute (Demo)',
      verifiedBy: 'Claire Vance (Meridian FinTech Labs)',
      verifiedAt: '2026-11-16 13:18 UTC',
      result: 'verified',
      riskScore: 7,
      salaryDisclosed: false,
      sha256Snippet: `${off102.sha256Hash.slice(0, 8)}...${off102.sha256Hash.slice(-8)}`,
    },
  ];

  const companyVerifications: CompanyVerificationRequest[] = [
    {
      id: 'cv-01',
      companyName: 'Apex Quantum Ventures (Demo)',
      domain: 'apex-quantum.demo',
      registrationId: 'DEMO-EIN-94-382910',
      submittedBy: 'Nadia Chen (VP People)',
      submittedAt: '2026-11-26',
      dnsTxtVerified: true,
      status: 'pending',
      keyFingerprint: 'ED25519:77:A4:91:E2:0B:4C:88:1F',
    },
    {
      id: 'cv-02',
      companyName: 'Stratos Aerospace AI (Demo)',
      domain: 'stratos-ai.demo',
      registrationId: 'DEMO-EIN-81-552019',
      submittedBy: 'Victor Hale (General Counsel)',
      submittedAt: '2026-11-24',
      dnsTxtVerified: false,
      status: 'pending',
      keyFingerprint: 'ED25519:12:9C:3D:FA:61:09:4E:B0',
    },
    {
      id: 'cv-03',
      companyName: 'Northstar Cloud Systems (Demo)',
      domain: 'northstar-cloud.demo',
      registrationId: 'DEMO-EIN-47-109382',
      submittedBy: 'Marcus Thorne (Signing Authority)',
      submittedAt: '2026-05-19',
      dnsTxtVerified: true,
      status: 'verified',
      keyFingerprint: northstarKey.keyFingerprint,
    },
  ];

  // Seed synthetic evidence PDFs for seeded fraud reports
  const seedEv1Pdf = syntheticOfferPdfs['OTN-2026-4118-TAMPERED'] ?? syntheticOfferPdfs['OTN-2026-4118'];
  evidenceFiles['ev-seed-201'] = seedEv1Pdf;
  const seedEv2Pdf = Buffer.from(
    'SYNTHETIC FRAUD EVIDENCE PACKET: Offer ID OTN-2026-3905 impersonating Northstar Cloud Systems using lookalike domain northstar-careers-portal.demo.',
    'utf8'
  ).toString('base64');
  evidenceFiles['ev-seed-202'] = seedEv2Pdf;
  const seedEv3Pdf = Buffer.from(
    'VERIFIED FRAUD EVIDENCE PACKET (FR-2026-1003): Unverified Gmail recruiter account recruitment.vanguard@gmail.com demanded advance onboarding fee using forged offer OTN-2026-2290.',
    'utf8'
  ).toString('base64');
  evidenceFiles['ev-seed-203'] = seedEv3Pdf;

  const fraudReports: FraudReport[] = [
    {
      id: 'fr-201',
      reportType: 'Altered offer documents',
      offerCode: 'OTN-2026-4118',
      submittedFileName: 'Meridian_Offer_Edited_v3.pdf',
      claimedCompany: 'Meridian FinTech Labs (Demo)',
      reportedBy: 'OfferForensics Cryptographic Guard',
      reporterEmail: 'forensics@offertrust-nexus.demo',
      reporterRole: 'admin',
      reportedAt: '2026-11-21 08:31 UTC',
      severity: 'critical',
      status: 'under_investigation',
      description:
        'Automated forensic check detected a +$45,000 compensation mutation and incremental PDF save 14 days after original signing.',
      submittedHash: tamperedHash4118,
      expectedHash: off105.sha256Hash,
      anomalies: [
        'SHA-256 digest mismatch against issuer registry baseline OTN-2026-4118.',
        'PDF XMP/ModDate modified 14 days after original signing timestamp (2 %%EOF markers).',
        'Base salary text layer edited ($185,000 → $230,000, +$45,000 delta).',
      ],
      investigatorNotes: 'Awaiting secondary confirmation from Meridian FinTech Labs signing officer.',
      evidenceAttachments: [
        {
          id: 'ev-seed-201',
          fileName: 'Meridian_Offer_Edited_v3.pdf',
          mimeType: 'application/pdf',
          sizeBytes: Buffer.from(seedEv1Pdf, 'base64').length,
          uploadedAt: '2026-11-21 08:31 UTC',
          uploadedBy: 'OfferForensics Cryptographic Guard',
        },
      ],
      investigationHistory: [
        {
          id: 'ih-201-1',
          timestamp: '2026-11-21 08:31 UTC',
          actor: 'OfferForensics Cryptographic Guard',
          status: 'submitted',
          note: 'Report auto-filed from PDF structural divergence check.',
        },
        {
          id: 'ih-201-2',
          timestamp: '2026-11-21 09:10 UTC',
          actor: 'Elena Rostova (Admin)',
          status: 'under_investigation',
          note: 'Assigned for issuer verification with Meridian FinTech Labs.',
        },
      ],
    },
    {
      id: 'fr-202',
      reportType: 'Fake offer letters',
      offerCode: 'OTN-2026-3905',
      submittedFileName: 'Northstar_Contractor_Offer_Fake.pdf',
      claimedCompany: 'Northstar Cloud Systems (Demo)',
      reportedBy: 'Marcus Thorne (Company Authority)',
      reporterEmail: 'signing@northstar-cloud.demo',
      reporterRole: 'company',
      reportedAt: '2026-11-18 17:12 UTC',
      severity: 'high',
      status: 'submitted',
      description:
        'Candidate shared an external contractor offer referencing Northstar Cloud Systems with a lookalike career domain.',
      submittedHash: '88d4266fd4e6338d13b845fcf289579d209c897823b9217da3e161936f031589',
      expectedHash: 'UNREGISTERED_IN_ISSUER_LEDGER',
      anomalies: [
        'Offer ID OTN-2026-3905 does not exist in Northstar Cloud Systems (Demo) ledger.',
        'Embedded domain link points to lookalike domain northstar-careers-portal.demo.',
      ],
      investigatorNotes: '',
      evidenceAttachments: [
        {
          id: 'ev-seed-202',
          fileName: 'Northstar_Lookalike_Evidence.txt',
          mimeType: 'text/plain',
          sizeBytes: Buffer.from(seedEv2Pdf, 'base64').length,
          uploadedAt: '2026-11-18 17:12 UTC',
          uploadedBy: 'Marcus Thorne',
        },
      ],
      investigationHistory: [
        {
          id: 'ih-202-1',
          timestamp: '2026-11-18 17:12 UTC',
          actor: 'Marcus Thorne',
          status: 'submitted',
          note: 'Submitted evidence of lookalike career domain phishing.',
        },
      ],
    },
    {
      id: 'FR-2026-1003',
      reportType: 'Fake HR representatives',
      offerCode: 'OTN-2026-2290',
      submittedFileName: 'Vanguard_Forged_Recruiter_Offer.pdf',
      claimedCompany: 'Vanguard BioCompute (Demo)',
      reportedBy: 'Aarav Mehta',
      reporterEmail: 'aarav.mehta@demo-mail.example',
      reporterRole: 'candidate',
      reportedAt: '2026-11-14 11:20 UTC',
      severity: 'critical',
      status: 'verified_fraud',
      description:
        'Recruiter operating via unverified personal webmail (recruitment.vanguard@gmail.com) issued a forged offer letter requesting an equipment deposit.',
      submittedHash: '4f99b1c20877a12f12aa0049c8ef1120089412acbf9910443e1120987654abcd',
      expectedHash: 'UNREGISTERED_IN_ISSUER_LEDGER',
      anomalies: [
        'HR email uses personal gmail.com address instead of vanguard-biocompute.demo.',
        'Vanguard BioCompute signing authority confirmed OTN-2026-2290 was never issued.',
      ],
      investigatorNotes:
        'Verified fraud after Vanguard BioCompute confirmed zero employment record and header inspection confirmed forged template.',
      evidenceAttachments: [
        {
          id: 'ev-seed-203',
          fileName: 'Verified_Fraud_Evidence_FR-2026-1003.txt',
          mimeType: 'text/plain',
          sizeBytes: Buffer.from(seedEv3Pdf, 'base64').length,
          uploadedAt: '2026-11-14 11:20 UTC',
          uploadedBy: 'Aarav Mehta',
        },
      ],
      investigationHistory: [
        {
          id: 'ih-203-1',
          timestamp: '2026-11-14 11:20 UTC',
          actor: 'Aarav Mehta',
          status: 'submitted',
          note: 'Candidate reported suspicious Gmail recruiter.',
        },
        {
          id: 'ih-203-2',
          timestamp: '2026-11-15 15:45 UTC',
          actor: 'Elena Rostova (Admin)',
          status: 'verified_fraud',
          note: 'Confirmed fraud with Vanguard BioCompute Security Office and blacklisted impersonator.',
        },
      ],
    },
  ];

  const blacklist: BlacklistEntry[] = [
    {
      id: 'bl-101',
      entityName: 'Liam Mercer (Impersonator)',
      entityType: 'hr',
      organization: 'Unverified External Recruiter (Impersonating Vanguard BioCompute)',
      fraudReportId: 'FR-2026-1003',
      evidenceReference: 'ev-seed-203 · Forged Offer OTN-2026-2290 + Gmail headers',
      reason:
        'Verified advance-fee recruitment fraud using forged Vanguard BioCompute letterhead and personal webmail.',
      decisionDate: '2026-11-15 15:50 UTC',
      status: 'blacklisted',
      maskedIdentityNote: 'Email masked for privacy: r***@gmail.com',
      decisionHistory: [
        {
          id: 'bld-101-1',
          timestamp: '2026-11-15 15:50 UTC',
          actor: 'Elena Rostova (Admin)',
          action: 'ADDED_TO_BLACKLIST',
          status: 'blacklisted',
          reason: 'Verified fraud evidence confirmed in FR-2026-1003.',
        },
      ],
    },
    {
      id: 'bl-102',
      entityName: 'Helios Robotics Corp (Demo)',
      entityType: 'company',
      organization: 'Helios Robotics Corp (Demo)',
      fraudReportId: 'fr-194',
      evidenceReference: 'ap-02 · Legacy batch PDF export logs',
      reason: 'Initially flagged for missing digital signature headers on legacy batch export.',
      decisionDate: '2026-11-12 16:30 UTC',
      status: 'cleared',
      decisionHistory: [
        {
          id: 'bld-102-1',
          timestamp: '2026-11-10 09:00 UTC',
          actor: 'Elena Rostova (Admin)',
          action: 'PLACED_UNDER_REVIEW',
          status: 'under_review',
          reason: 'Investigating missing Ed25519 signature headers on batch export.',
        },
        {
          id: 'bld-102-2',
          timestamp: '2026-11-12 16:30 UTC',
          actor: 'Elena Rostova (Admin)',
          action: 'APPEAL_APPROVED_CLEARED',
          status: 'cleared',
          reason: 'Appeal ap-02 approved: verified HSM signing logs and batch export migration.',
        },
      ],
    },
  ];

  const appeals: AppealRecord[] = [
    {
      id: 'ap-01',
      fraudReportId: 'fr-201',
      appellantName: 'Jordan Patel',
      appellantEmail: 'jordan.p@demo-mail.example',
      appellantRole: 'candidate',
      offerCode: 'OTN-2026-4118',
      reason: 'Recruiter sent an updated PDF via email attachment instead of re-issuing through the portal.',
      submittedAt: '2026-11-23 10:14 UTC',
      status: 'under_review',
      resolutionNote: '',
      evidenceAttachments: [],
    },
    {
      id: 'ap-02',
      fraudReportId: 'fr-194',
      blacklistId: 'bl-102',
      appellantName: 'Helios Robotics Corp (Demo)',
      appellantEmail: 'compliance@helios-robotics.demo',
      appellantRole: 'company',
      offerCode: 'OTN-2026-3310',
      reason: 'Legacy PDF generator stripped digital signature header during batch export.',
      submittedAt: '2026-11-12 15:40 UTC',
      status: 'appeal_approved',
      resolutionNote: 'Verified original signing logs; company migrated to HSM v2 signing endpoint.',
      evidenceAttachments: [],
    },
  ];

  const duplicateAlerts: DuplicateAlertRecord[] = [
    {
      id: 'dup-seed-01',
      caseType: 'potential_duplicate',
      headline: 'POTENTIAL DUPLICATE DETECTED',
      originalOfferId: 'OTN-2026-4118 (v1)',
      duplicateOfferId: 'OTN-2026-4118 (v2)',
      companyName: 'Meridian FinTech Labs (Demo)',
      candidateName: 'Jordan Patel',
      similarityPercentage: 86,
      matchingFingerprint: off105.normalizedTextHash.slice(0, 24) + '...',
      detectedAt: '2026-11-21 08:30 UTC',
      differencesDetected: [
        'Base Salary differs ($185,000 vs $230,000)',
        'Incremental %%EOF save detected (2 markers)',
      ],
      advisoryNote:
        'Flagged for review. Duplicate or similar submissions are not automatic proof of fraud.',
    },
  ];

  const notifications: PlatformNotification[] = [
    {
      id: 'notif-01',
      recipientRole: 'candidate',
      recipientEmail: 'aarav.mehta@demo-mail.example',
      title: 'Salary Access Request Pending',
      message: 'Claire Vance (Meridian FinTech Labs) requested 72h compensation access for OTN-2026-8841.',
      category: 'consent',
      createdAt: '2026-11-27 14:20 UTC',
      read: false,
    },
    {
      id: 'notif-02',
      recipientRole: 'admin',
      title: 'New Fraud Report Requires Triage',
      message: 'Fraud Report fr-202 (OTN-2026-3905) submitted by Marcus Thorne awaits investigation.',
      category: 'fraud_report',
      createdAt: '2026-11-18 17:12 UTC',
      read: false,
    },
  ];

  return {
    storageMode: 'server-file-store',
    postgresConfigured: Boolean(process.env.SQL_HOST || process.env.DATABASE_URL),
    users,
    companyKeys,
    offers,
    documentTexts,
    syntheticOfferPdfs,
    evidenceFiles,
    privacySettingsByEmail: {
      'aarav.mehta@demo-mail.example': defaultPrivacy,
      'sofia.l@demo-mail.example': defaultPrivacy,
    },
    accessRequests,
    verificationHistory,
    companyVerifications,
    fraudReports,
    blacklist,
    appeals,
    duplicateAlerts,
    notifications,
    trustLedger,
  };
}

let cachedState: OfferTrustDatabaseState | null = null;

export function getStore(): OfferTrustDatabaseState {
  if (cachedState) return cachedState;

  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as OfferTrustDatabaseState;
      if (parsed && Array.isArray(parsed.offers) && Array.isArray(parsed.trustLedger)) {
        const seedFallback = buildInitialSeedState();
        parsed.postgresConfigured = Boolean(process.env.SQL_HOST || process.env.DATABASE_URL);
        if (!parsed.evidenceFiles) parsed.evidenceFiles = seedFallback.evidenceFiles;
        if (!Array.isArray(parsed.blacklist)) parsed.blacklist = seedFallback.blacklist;
        if (!Array.isArray(parsed.duplicateAlerts)) parsed.duplicateAlerts = seedFallback.duplicateAlerts;
        if (!Array.isArray(parsed.notifications)) parsed.notifications = seedFallback.notifications;
        cachedState = parsed;
        return cachedState;
      }
    }
  } catch (err) {
    console.warn('Resetting unreadable local store file:', err);
  }

  cachedState = buildInitialSeedState();
  saveStore(cachedState);
  return cachedState;
}

export function saveStore(state: OfferTrustDatabaseState): void {
  cachedState = state;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function resetStoreToSeed(): OfferTrustDatabaseState {
  const seeded = buildInitialSeedState();
  saveStore(seeded);
  return seeded;
}

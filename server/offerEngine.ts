import {
  buildCanonicalOfferPayload,
  buildSyntheticOfferPdfBuffer,
  computeJaccardSimilarity,
  computeLineDiff,
  computeNormalizedTextHash,
  computeSha256Hex,
  computeSimhash64,
  hammingDistanceHex,
  verifyCanonicalSignature,
} from './cryptoEngine.ts';
import {
  buildAiFraudDetectorReport,
  extractPdfStructureAndText,
  runOfferForensicsAnalysis,
} from './pdfForensics.ts';
import { createLedgerBlock } from './trustLedger.ts';
import type { SessionClaims } from './auth.ts';
import type { OfferTrustDatabaseState } from './persistence.ts';
import type {
  AdversarialScenarioResult,
  DuplicateOfferIntelligence,
  ForensicsExtractedFields,
  IssuerDigitalVerification,
  OfferDnaComparison,
  OfferRecord,
  PublicPassportView,
  VerificationAnalysisResult,
} from '../src/types/index.ts';

export function verifyOfferEd25519Signature(
  offer: OfferRecord,
  db: OfferTrustDatabaseState
): boolean {
  if (!offer.ed25519Signature || !offer.issuerSigned) return false;
  const keyRec = db.companyKeys[offer.companyDomain];
  if (!keyRec) return false;
  if (offer.baseSalary === null) return false;

  const v1Hash = offer.versions[0]?.sha256Hash ?? offer.sha256Hash;
  const canonical = buildCanonicalOfferPayload({
    offerCode: offer.offerCode,
    companyDomain: offer.companyDomain,
    candidateEmail: offer.candidateEmail,
    roleTitle: offer.roleTitle,
    baseSalary: offer.baseSalary,
    issuedDate: offer.issuedDate,
    sha256Hash: v1Hash,
  });

  return verifyCanonicalSignature(keyRec.publicKeyPem, canonical, offer.ed25519Signature);
}

export function isSalaryAccessAuthorized(
  offer: OfferRecord,
  authUser: SessionClaims | undefined,
  db: OfferTrustDatabaseState
): boolean {
  if (!authUser) return false;
  if (authUser.role === 'admin') return true;
  if (
    authUser.role === 'candidate' &&
    authUser.email.toLowerCase() === offer.candidateEmail.toLowerCase()
  ) {
    return true;
  }
  if (
    authUser.role === 'company' &&
    (authUser.organization.toLowerCase() === offer.companyName.toLowerCase() ||
      authUser.email.toLowerCase().endsWith(`@${offer.companyDomain.toLowerCase()}`))
  ) {
    return true;
  }
  if (authUser.role === 'hr') {
    const now = Date.now();
    return db.accessRequests.some((req) => {
      if (req.offerCode !== offer.offerCode) return false;
      if (req.status !== 'approved_full') return false;
      const expMs = Date.parse(req.expiresAt.replace(' UTC', 'Z'));
      return Number.isNaN(expMs) ? true : expMs > now;
    });
  }
  return false;
}

export function applySalaryShieldToOffer(
  offer: OfferRecord,
  authUser: SessionClaims | undefined,
  db: OfferTrustDatabaseState
): OfferRecord {
  const sigOk = verifyOfferEd25519Signature(offer, db);
  const authorized = isSalaryAccessAuthorized(offer, authUser, db);

  if (authorized) {
    return {
      ...offer,
      salaryRedacted: false,
      signatureVerified: sigOk,
    };
  }

  // Strip confidential compensation fields on backend
  return {
    ...offer,
    baseSalary: null,
    annualCtc: null,
    fixedSalary: null,
    variableSalary: null,
    equityGrant: null,
    signingBonus: null,
    salaryRedacted: true,
    signatureVerified: sigOk,
    versions: offer.versions.map((v) => ({
      ...v,
      extractedPreview: v.extractedPreview.replace(
        /(Base Salary|Annual CTC|Fixed Salary|Variable Salary|Signing Bonus|Equity Grant):[^\n]*/gi,
        '$1: [REDACTED BY SALARYSHIELD]'
      ),
    })),
  };
}

export function buildPublicPassport(
  offer: OfferRecord,
  db: OfferTrustDatabaseState
): PublicPassportView {
  const sigVerified = verifyOfferEd25519Signature(offer, db);
  let issuerConfirmationStatus = offer.issuerConfirmationStatus;
  if (!db.companyKeys[offer.companyDomain] && !offer.issuerSigned) {
    issuerConfirmationStatus =
      offer.issuerConfirmationStatus === 'pending' ? 'pending' : 'unavailable';
  }

  return {
    passportId: offer.passportId,
    offerCode: offer.offerCode,
    companyName: offer.companyName,
    companyDomain: offer.companyDomain,
    roleTitle: offer.roleTitle,
    department: offer.department,
    issuedDate: offer.issuedDate,
    expiryDate: offer.expiryDate,
    status: offer.status,
    issuerConfirmationStatus,
    signatureVerified: sigVerified,
    signingKeyFingerprint: offer.signingKeyFingerprint,
    sha256Hash: offer.sha256Hash,
    candidatePrivacyNotice:
      'Candidate identity, personal email, base salary, equity, and signing bonus are strictly excluded from Public QR Trust Passports.',
    lifecycleTimeline: offer.lifecycleTimeline.map((step) => ({
      ...step,
      actor: step.actor === offer.candidateName ? 'Candidate (Privacy Masked)' : step.actor,
    })),
    isSyntheticDemo: offer.isSyntheticDemo,
  };
}

export function computeDuplicateOfferIntelligence(
  input: {
    sha256Hash: string;
    normalizedTextHash: string;
    simhash64: string;
    extractedText: string;
    extractedFields: ForensicsExtractedFields;
    expectedOfferCode?: string;
    submittedTimestamp: string;
    submittedOfferId?: string;
    excludeOfferCode?: string;
  },
  db: OfferTrustDatabaseState
): DuplicateOfferIntelligence {
  const candidates = db.offers.filter(
    (o) => !input.excludeOfferCode || o.offerCode.toLowerCase() !== input.excludeOfferCode.toLowerCase()
  );

  const exactShaOffer = candidates.find(
    (o) =>
      o.sha256Hash.toLowerCase() === input.sha256Hash.toLowerCase() ||
      o.versions.some((v) => v.sha256Hash.toLowerCase() === input.sha256Hash.toLowerCase())
  );

  const comparisons = candidates
    .map((o) => {
      const baseText = db.documentTexts[o.offerCode] ?? o.versions[0]?.extractedPreview ?? '';
      const shaMatch =
        o.sha256Hash.toLowerCase() === input.sha256Hash.toLowerCase() ||
        o.versions.some((v) => v.sha256Hash.toLowerCase() === input.sha256Hash.toLowerCase());
      const targetCode = (input.extractedFields.offerCode ?? input.expectedOfferCode ?? '').toUpperCase();
      const offerIdMatch = Boolean(targetCode && o.offerCode.toUpperCase() === targetCode);

      const textSim = baseText ? computeJaccardSimilarity(baseText, input.extractedText) : 0;
      const hamming = hammingDistanceHex(o.simhash64, input.simhash64);
      const simhashScore = Math.max(0, 1 - hamming / 64);

      const compMatch =
        Boolean(input.extractedFields.companyName) &&
        input.extractedFields.companyName!
          .toLowerCase()
          .includes(o.companyName.replace(' (Demo)', '').toLowerCase());
      const candMatch =
        Boolean(input.extractedFields.candidateName) &&
        input.extractedFields.candidateName!.toLowerCase().includes(o.candidateName.toLowerCase());
      const roleMatch =
        Boolean(input.extractedFields.designation) &&
        input.extractedFields.designation!.toLowerCase() === o.roleTitle.toLowerCase();

      let fieldBonus = 0;
      if (offerIdMatch) fieldBonus += 0.25;
      if (compMatch) fieldBonus += 0.15;
      if (candMatch) fieldBonus += 0.2;
      if (roleMatch) fieldBonus += 0.15;

      const combinedPct = shaMatch
        ? 100
        : Math.min(99, Math.round(Math.max(textSim, simhashScore * 0.85, fieldBonus) * 100));

      return {
        offer: o,
        sha256Match: shaMatch,
        offerIdMatch,
        compMatch,
        candMatch,
        roleMatch,
        similarityPercentage: combinedPct,
        uploadedAt: o.versions[0]?.uploadedAt ?? `${o.issuedDate} 09:00:00 UTC`,
      };
    })
    .sort((a, b) => b.similarityPercentage - a.similarityPercentage);

  const summaryComparisons = comparisons.slice(0, 4).map((c) => ({
    offerCode: c.offer.offerCode,
    companyName: c.offer.companyName,
    candidateName: c.offer.candidateName,
    roleTitle: c.offer.roleTitle,
    similarityPercentage: c.similarityPercentage,
    sha256Match: c.sha256Match,
    offerIdMatch: c.offerIdMatch,
    uploadedAt: c.uploadedAt,
  }));

  if (exactShaOffer) {
    const matchedVer = exactShaOffer.versions.find(
      (v) => v.sha256Hash.toLowerCase() === input.sha256Hash.toLowerCase()
    );
    const matchingFields = [
      'SHA-256 Document Fingerprint (100% byte-identical)',
      ...(input.extractedFields.offerCode ? [`Offer ID (${exactShaOffer.offerCode})`] : []),
      `Company (${exactShaOffer.companyName})`,
      `Role (${exactShaOffer.roleTitle})`,
    ];

    return {
      caseType: 'exact_duplicate',
      headline: 'EXACT DUPLICATE DETECTED',
      advisoryNote:
        'Same offer document fingerprint found in previously stored records. Legitimate offers are frequently re-uploaded across applications—flagged for deduplication review, never treated as automatic proof of fraud.',
      originalOfferId: exactShaOffer.offerCode,
      duplicateOfferId: input.submittedOfferId ?? `${exactShaOffer.offerCode}-RESUBMISSION`,
      submittedTimestamp: input.submittedTimestamp,
      originalTimestamp: matchedVer?.uploadedAt ?? `${exactShaOffer.issuedDate} 09:14:22 UTC`,
      matchingFingerprint: input.sha256Hash,
      similarityPercentage: 100,
      matchingFields,
      differencesDetected: [],
      comparisons: summaryComparisons,
    };
  }

  const top = comparisons[0];
  const isPotential =
    Boolean(top) &&
    (top.offerIdMatch ||
      top.similarityPercentage >= 55 ||
      (top.compMatch && top.candMatch && top.roleMatch));

  if (isPotential && top) {
    const matchingFields: string[] = [];
    const differencesDetected: string[] = [];

    if (top.offerIdMatch) matchingFields.push(`Offer ID (${top.offer.offerCode})`);
    else if (input.extractedFields.offerCode) {
      differencesDetected.push(
        `Offer ID differs: submitted ${input.extractedFields.offerCode} vs baseline ${top.offer.offerCode}`
      );
    }

    if (top.compMatch) matchingFields.push(`Company (${top.offer.companyName})`);
    else if (input.extractedFields.companyName) {
      differencesDetected.push(
        `Company differs: "${input.extractedFields.companyName}" vs "${top.offer.companyName}"`
      );
    }

    if (top.candMatch) matchingFields.push(`Candidate (${top.offer.candidateName})`);
    else if (input.extractedFields.candidateName) {
      differencesDetected.push(
        `Candidate differs: "${input.extractedFields.candidateName}" vs "${top.offer.candidateName}"`
      );
    }

    if (top.roleMatch) matchingFields.push(`Role (${top.offer.roleTitle})`);
    else if (input.extractedFields.designation) {
      differencesDetected.push(
        `Designation differs: "${input.extractedFields.designation}" vs "${top.offer.roleTitle}"`
      );
    }

    if (
      top.offer.baseSalary !== null &&
      input.extractedFields.baseSalaryNumeric !== null &&
      input.extractedFields.baseSalaryNumeric !== top.offer.baseSalary
    ) {
      differencesDetected.push(
        `Base Salary differs: submitted $${input.extractedFields.baseSalaryNumeric.toLocaleString()} vs baseline $${top.offer.baseSalary.toLocaleString()}`
      );
    } else if (
      top.offer.baseSalary !== null &&
      input.extractedFields.baseSalaryNumeric === top.offer.baseSalary
    ) {
      matchingFields.push('Compensation Breakdown');
    }

    if (differencesDetected.length === 0) {
      differencesDetected.push('PDF binary serialization / whitespace formatting differs (Normalized content matches).');
    }

    return {
      caseType: 'potential_duplicate',
      headline: 'POTENTIAL DUPLICATE DETECTED',
      advisoryNote:
        'High structural or field similarity found with an existing offer record. Flagged for review—re-exports, revised PDF copies, or legitimate updates should be confirmed with the issuing company.',
      originalOfferId: top.offer.offerCode,
      duplicateOfferId: input.submittedOfferId ?? input.extractedFields.offerCode ?? 'PENDING-REVIEW',
      submittedTimestamp: input.submittedTimestamp,
      originalTimestamp: top.uploadedAt,
      matchingFingerprint: top.offer.normalizedTextHash,
      similarityPercentage: top.similarityPercentage,
      matchingFields,
      differencesDetected,
      comparisons: summaryComparisons,
    };
  }

  return {
    caseType: 'no_duplicate',
    headline: 'NO DUPLICATE FOUND',
    advisoryNote:
      'No exact fingerprint or high-similarity duplicate was found against previously uploaded offers. Candidate may continue verification normally.',
    submittedTimestamp: input.submittedTimestamp,
    similarityPercentage: top ? top.similarityPercentage : 0,
    matchingFields: [],
    differencesDetected: [],
    comparisons: summaryComparisons,
  };
}

export function computeIssuerDigitalVerification(
  options: {
    matchedOffer?: OfferRecord;
    exactSha256Match: boolean;
    signatureVerified: boolean;
    extractedOfferCode?: string | null;
    expectedCompanyName?: string;
  },
  db: OfferTrustDatabaseState
): IssuerDigitalVerification {
  const { matchedOffer, exactSha256Match, signatureVerified, expectedCompanyName } = options;

  const companyConfirmed = Boolean(
    matchedOffer &&
      (db.companyKeys[matchedOffer.companyDomain] ||
        db.companyVerifications.some(
          (c) =>
            c.status === 'verified' &&
            (c.domain === matchedOffer.companyDomain ||
              c.companyName.toLowerCase() === matchedOffer.companyName.toLowerCase())
        ))
  );

  const companyMatchesScope =
    !expectedCompanyName ||
    !matchedOffer ||
    matchedOffer.companyName.replace(' (Demo)', '').toLowerCase() ===
      expectedCompanyName.replace(' (Demo)', '').toLowerCase();

  if (
    matchedOffer &&
    companyMatchesScope &&
    exactSha256Match &&
    signatureVerified &&
    matchedOffer.status !== 'flagged' &&
    matchedOffer.status !== 'revoked'
  ) {
    return {
      badge: 'GREEN',
      headline: 'ISSUER VERIFIED',
      companyIdentityConfirmed: companyConfirmed,
      offerIdMatched: true,
      documentHashMatched: true,
      digitalSignatureValid: true,
      reason: `Exact SHA-256 document hash and Ed25519 cryptographic signature confirmed for ${matchedOffer.companyName} (${matchedOffer.offerCode}).`,
      signatureNote:
        'SHA-256 verifies the PDF bytes were not altered after issuance; the Ed25519 signature cryptographically proves the verified company authorized this offer.',
    };
  }

  if (
    matchedOffer &&
    companyMatchesScope &&
    matchedOffer.issuerConfirmationStatus === 'pending' &&
    matchedOffer.status !== 'flagged' &&
    matchedOffer.status !== 'revoked'
  ) {
    return {
      badge: 'YELLOW',
      headline: 'PENDING VERIFICATION',
      companyIdentityConfirmed: companyConfirmed,
      offerIdMatched: true,
      documentHashMatched: exactSha256Match,
      digitalSignatureValid: false,
      reason: `Offer ${matchedOffer.offerCode} is recorded, but awaits authorized company Ed25519 counter-signature or KYB confirmation.`,
      signatureNote:
        'Document fingerprint exists, but only an authorized company confirmation or valid Ed25519 signature establishes issuer authenticity.',
    };
  }

  let reason = 'No matching Offer ID or verified issuer cryptographic record exists in the ledger.';
  if (matchedOffer && !companyMatchesScope) {
    reason = `Offer ${matchedOffer.offerCode} belongs to ${matchedOffer.companyName}, not ${expectedCompanyName}.`;
  } else if (matchedOffer && !exactSha256Match) {
    reason = `Submitted PDF SHA-256 hash does NOT match the anchored baseline for ${matchedOffer.offerCode}. Document bytes differ from official issuance.`;
  } else if (matchedOffer && (matchedOffer.status === 'flagged' || matchedOffer.status === 'revoked')) {
    reason = `Offer ${matchedOffer.offerCode} is currently ${matchedOffer.status.toUpperCase()} and fails issuer verification.`;
  }

  return {
    badge: 'RED',
    headline: 'VERIFICATION FAILED',
    companyIdentityConfirmed: companyConfirmed && companyMatchesScope,
    offerIdMatched: Boolean(matchedOffer) && companyMatchesScope,
    documentHashMatched: exactSha256Match,
    digitalSignatureValid: signatureVerified,
    reason,
    signatureNote:
      'SHA-256 integrity checks byte equivalence; issuer authenticity fails unless both the document hash matches and an authorized company Ed25519 signature validates.',
  };
}

export async function analyzeUploadedDocument(
  options: {
    fileName: string;
    mimeType: string;
    fileBuffer: Buffer;
    expectedOfferCode?: string;
    actorName?: string;
  },
  db: OfferTrustDatabaseState
): Promise<VerificationAnalysisResult> {
  const parsedPdf = extractPdfStructureAndText(options.fileBuffer, options.mimeType);
  const sha256Hash = computeSha256Hex(options.fileBuffer);
  const textToFingerprint = parsedPdf.extractedText || `${options.fileName} ${sha256Hash}`;
  const normalizedTextHash = computeNormalizedTextHash(textToFingerprint);
  const simhash64 = computeSimhash64(textToFingerprint);

  // 1. Exact SHA-256 lookup across offers and their version history
  let matchedOffer = db.offers.find(
    (o) =>
      o.sha256Hash.toLowerCase() === sha256Hash.toLowerCase() ||
      o.versions.some((v) => v.sha256Hash.toLowerCase() === sha256Hash.toLowerCase())
  );

  let matchedVersionNum: number | undefined;
  if (matchedOffer) {
    const v = matchedOffer.versions.find((ver) => ver.sha256Hash.toLowerCase() === sha256Hash.toLowerCase());
    matchedVersionNum = v?.version ?? 1;
  }

  // 2. If no exact byte match, check Offer Code hint or extracted Offer Code or Normalized DNA / SimHash
  if (!matchedOffer && options.expectedOfferCode) {
    matchedOffer = db.offers.find(
      (o) => o.offerCode.toLowerCase() === options.expectedOfferCode!.trim().toLowerCase()
    );
  }
  if (!matchedOffer) {
    const codeInText = parsedPdf.extractedText.match(/\b(OTN-\d{4}-\d{4})\b/i)?.[1];
    if (codeInText) {
      matchedOffer = db.offers.find((o) => o.offerCode.toLowerCase() === codeInText.toLowerCase());
    }
  }
  if (!matchedOffer) {
    matchedOffer = db.offers.find(
      (o) =>
        o.normalizedTextHash === normalizedTextHash ||
        hammingDistanceHex(o.simhash64, simhash64) <= 10
    );
  }

  const exactSha256Match = Boolean(
    matchedOffer &&
      (matchedOffer.sha256Hash.toLowerCase() === sha256Hash.toLowerCase() ||
        matchedOffer.versions[0]?.sha256Hash.toLowerCase() === sha256Hash.toLowerCase())
  );

  const baselineText = matchedOffer
    ? db.documentTexts[matchedOffer.offerCode] ?? matchedOffer.versions[0]?.extractedPreview ?? ''
    : '';
  const jaccardSimilarity = matchedOffer
    ? computeJaccardSimilarity(baselineText, textToFingerprint)
    : 0;
  const hammingDist = matchedOffer ? hammingDistanceHex(matchedOffer.simhash64, simhash64) : 64;
  const normalizedMatch = Boolean(
    matchedOffer && matchedOffer.normalizedTextHash === normalizedTextHash
  );

  const signatureVerified =
    matchedOffer && exactSha256Match ? verifyOfferEd25519Signature(matchedOffer, db) : false;

  // Run OfferForensics (structural + Gemini AI)
  const forensics = await runOfferForensicsAnalysis({
    fileBuffer: options.fileBuffer,
    fileName: options.fileName,
    mimeType: options.mimeType,
    parsedPdf,
    matchedOffer,
    sha256Match: exactSha256Match,
    signatureVerified,
    jaccardSimilarity,
  });

  const analyzedAt = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  const fraudDetector = buildAiFraudDetectorReport({
    extractedFields: forensics.extractedFields,
    parsedPdf,
    matchedOffer,
    companyVerifications: db.companyVerifications,
    sha256Match: exactSha256Match,
    signatureVerified,
    aiAssessment: forensics.aiAssessment,
  });

  const duplicateIntelligence = computeDuplicateOfferIntelligence(
    {
      sha256Hash,
      normalizedTextHash,
      simhash64,
      extractedText: forensics.rawExtractedText || textToFingerprint,
      extractedFields: forensics.extractedFields,
      expectedOfferCode: options.expectedOfferCode,
      submittedTimestamp: analyzedAt,
    },
    db
  );

  const issuerVerification = computeIssuerDigitalVerification(
    {
      matchedOffer,
      exactSha256Match,
      signatureVerified,
      extractedOfferCode: forensics.extractedFields.offerCode,
    },
    db
  );

  // Determine DNA match classification
  let matchType: OfferDnaComparison['matchType'] = 'unregistered_unique';
  if (exactSha256Match) {
    matchType = 'exact_duplicate';
  } else if (matchedOffer && (normalizedMatch || jaccardSimilarity >= 0.9)) {
    matchType = 'formatting_variant';
  } else if (matchedOffer) {
    matchType = 'modified_document';
  }

  const diffLines = matchedOffer
    ? computeLineDiff(baselineText, forensics.rawExtractedText || textToFingerprint)
    : [];

  const fieldDiffs: OfferDnaComparison['fieldDiffs'] = matchedOffer
    ? [
        {
          field: 'Company',
          originalValue: matchedOffer.companyName,
          submittedValue: forensics.extractedFields.companyName ?? 'Not extracted',
          changed:
            Boolean(forensics.extractedFields.companyName) &&
            !forensics.extractedFields.companyName!
              .toLowerCase()
              .includes(matchedOffer.companyName.replace(' (Demo)', '').toLowerCase()),
        },
        {
          field: 'Designation',
          originalValue: matchedOffer.roleTitle,
          submittedValue: forensics.extractedFields.designation ?? 'Not extracted',
          changed:
            Boolean(forensics.extractedFields.designation) &&
            forensics.extractedFields.designation!.toLowerCase() !==
              matchedOffer.roleTitle.toLowerCase(),
        },
        {
          field: 'Base Salary',
          originalValue:
            matchedOffer.baseSalary !== null
              ? `$${matchedOffer.baseSalary.toLocaleString()}`
              : '[Protected]',
          submittedValue:
            forensics.extractedFields.baseSalaryNumeric !== null
              ? `$${forensics.extractedFields.baseSalaryNumeric.toLocaleString()}`
              : forensics.extractedFields.compensation ?? 'Not extracted',
          changed:
            matchedOffer.baseSalary !== null &&
            forensics.extractedFields.baseSalaryNumeric !== null &&
            forensics.extractedFields.baseSalaryNumeric !== matchedOffer.baseSalary,
        },
        {
          field: 'PDF EOF Markers',
          originalValue: '1 (Single Clean Write)',
          submittedValue: `${parsedPdf.eofCount} (${
            parsedPdf.hasIncrementalUpdates ? 'Incremental Updates' : 'Clean'
          })`,
          changed: parsedPdf.hasIncrementalUpdates,
        },
      ]
    : [];

  // Determine final status & risk score
  let status: VerificationAnalysisResult['status'] = 'unregistered';
  let riskScore = 62;

  if (exactSha256Match && matchedOffer) {
    if (matchedOffer.status === 'revoked') {
      status = 'tampered';
      riskScore = 92;
    } else if (matchedOffer.status === 'flagged') {
      status = 'tampered';
      riskScore = 88;
    } else if (matchedOffer.issuerSigned && signatureVerified) {
      status = 'verified';
      riskScore = matchedOffer.riskScore;
    } else {
      status = 'duplicate';
      riskScore = 24;
    }
  } else if (matchType === 'formatting_variant') {
    status = 'formatting_variant';
    riskScore = 34;
  } else if (matchType === 'modified_document') {
    status = 'tampered';
    riskScore = 86;
  }

  const riskFactors: VerificationAnalysisResult['riskFactors'] = [
    {
      label: 'Hash Integrity',
      score: exactSha256Match ? 2 : matchType === 'formatting_variant' ? 35 : 94,
      maxScore: 100,
      status: exactSha256Match ? 'pass' : matchType === 'formatting_variant' ? 'warn' : 'fail',
    },
    {
      label: 'Issuer Signature',
      score: signatureVerified
        ? 3
        : matchedOffer?.issuerConfirmationStatus === 'pending'
        ? 45
        : 90,
      maxScore: 100,
      status: signatureVerified
        ? 'pass'
        : matchedOffer?.issuerConfirmationStatus === 'pending'
        ? 'warn'
        : 'fail',
    },
    {
      label: 'Metadata Consistency',
      score: parsedPdf.hasIncrementalUpdates ? 89 : 6,
      maxScore: 100,
      status: parsedPdf.hasIncrementalUpdates ? 'fail' : 'pass',
    },
    {
      label: 'Payload Similarity',
      score: exactSha256Match ? 4 : Math.round((1 - jaccardSimilarity) * 85),
      maxScore: 100,
      status: exactSha256Match ? 'pass' : jaccardSimilarity > 0.85 ? 'warn' : 'fail',
    },
  ];

  const explanations: VerificationAnalysisResult['explanations'] = [
    {
      check: 'SHA-256 Offer DNA Digest',
      passed: exactSha256Match,
      detail: exactSha256Match
        ? `Exact byte-for-byte SHA-256 match with ${matchedOffer?.offerCode} (${matchedOffer?.companyName}).`
        : matchType === 'formatting_variant'
        ? `Raw PDF SHA-256 differs, but Normalized Content DNA matches ${matchedOffer?.offerCode} (${(
            jaccardSimilarity * 100
          ).toFixed(1)}% similarity).`
        : matchedOffer
        ? `Submitted SHA-256 diverges from baseline ${matchedOffer.offerCode}; ${
            fieldDiffs.filter((f) => f.changed).length
          } field difference(s) detected.`
        : 'Valid SHA-256 digest computed, but no matching baseline exists in the ledger.',
    },
    {
      check: 'Ed25519 Issuer Attestation',
      passed: signatureVerified,
      detail: signatureVerified
        ? `Verified Ed25519 signature under ${matchedOffer?.signingKeyFingerprint}.`
        : matchedOffer?.issuerConfirmationStatus === 'pending'
        ? 'Issuer confirmation is pending employer counter-signature.'
        : 'No valid issuer Ed25519 signature validates this artifact.',
    },
    {
      check: 'PDF Structural Forensics',
      passed: !parsedPdf.hasIncrementalUpdates,
      detail: parsedPdf.hasIncrementalUpdates
        ? `Detected ${parsedPdf.eofCount} EOF markers and ModDate ${parsedPdf.modDate} after CreationDate ${parsedPdf.creationDate}.`
        : `Single clean EOF marker with producer "${parsedPdf.producer}".`,
    },
  ];

  return {
    fileName: options.fileName,
    fileSizeBytes: options.fileBuffer.length,
    mimeType: options.mimeType,
    sha256Hash,
    normalizedTextHash,
    simhash64,
    analyzedAt,
    status,
    riskScore,
    matchedOffer: matchedOffer
      ? {
          ...matchedOffer,
          baseSalary: null,
          annualCtc: null,
          fixedSalary: null,
          variableSalary: null,
          equityGrant: null,
          signingBonus: null,
          salaryRedacted: true,
        }
      : undefined,
    issuerConfirmationStatus: matchedOffer?.issuerConfirmationStatus ?? 'unavailable',
    signatureVerified,
    dnaComparison: {
      matchType,
      exactSha256Match,
      normalizedContentMatch: normalizedMatch,
      jaccardSimilarity,
      hammingDistanceBits: hammingDist,
      matchedOfferCode: matchedOffer?.offerCode,
      matchedVersion: matchedVersionNum,
      diffLines,
      fieldDiffs,
    },
    forensics,
    fraudDetector,
    duplicateIntelligence,
    issuerVerification,
    documentDetails: {
      pdfProducer: parsedPdf.producer,
      creationTimestamp: parsedPdf.creationDate,
      modTimestamp: parsedPdf.modDate,
      eofCount: parsedPdf.eofCount,
      signatureHeader: signatureVerified
        ? `ED25519-VALID (${matchedOffer?.signingKeyFingerprint})`
        : matchedOffer?.issuerConfirmationStatus === 'pending'
        ? 'ISSUER_CONFIRMATION_PENDING'
        : 'SIGNATURE_UNVERIFIED',
      issuerDomain: matchedOffer?.companyDomain ?? 'Unregistered',
      pageCount: parsedPdf.pageCount,
    },
    riskFactors,
    explanations,
  };
}

export async function runAdversarialScenario(
  scenarioId: 'A' | 'B' | 'C' | 'D' | 'E' | 'F',
  db: OfferTrustDatabaseState
): Promise<AdversarialScenarioResult> {
  const off8841 = db.offers.find((o) => o.offerCode === 'OTN-2026-8841') ?? db.offers[0];
  const off6109 = db.offers.find((o) => o.offerCode === 'OTN-2026-6109') ?? db.offers[2];
  const off4118 = db.offers.find((o) => o.offerCode === 'OTN-2026-4118') ?? db.offers[4];
  const baseText8841 = db.documentTexts[off8841.offerCode] ?? off8841.versions[0]?.extractedPreview ?? '';

  if (scenarioId === 'A') {
    const pdfBuf = Buffer.from(db.syntheticOfferPdfs[off8841.offerCode], 'base64');
    const analysis = await analyzeUploadedDocument(
      {
        fileName: off8841.fileName,
        mimeType: 'application/pdf',
        fileBuffer: pdfBuf,
        expectedOfferCode: off8841.offerCode,
      },
      db
    );
    return {
      scenarioId: 'A',
      title: 'Scenario A: Original Signed Offer',
      subtitle: 'Valid Ed25519 employer signature + exact SHA-256 byte match',
      inputDocument: {
        fileName: off8841.fileName,
        mimeType: 'application/pdf',
        sizeBytes: pdfBuf.length,
        documentTextPreview: analysis.forensics.rawExtractedText,
        metadataSummary: `Producer: ${analysis.documentDetails.pdfProducer} | EOF Markers: ${analysis.documentDetails.eofCount}`,
      },
      processingSteps: [
        { step: 1, module: 'Offer DNA Engine', action: `Computed SHA-256 ${analysis.sha256Hash.slice(0, 16)}...`, durationMs: 12, outcome: 'ok' },
        { step: 2, module: 'Trust Passport', action: `Verified Ed25519 signature via ${off8841.signingKeyFingerprint}`, durationMs: 8, outcome: 'ok' },
        { step: 3, module: 'OfferForensics', action: 'Parsed PDF object stream (1 EOF, no incremental edits)', durationMs: 19, outcome: 'ok' },
        { step: 4, module: 'SalaryShield', action: 'Public/verifier check confirmed without exposing private compensation', durationMs: 4, outcome: 'ok' },
      ],
      cryptographicResults: {
        sha256Hash: analysis.sha256Hash,
        normalizedTextHash: analysis.normalizedTextHash,
        simhash64: analysis.simhash64,
        signatureStatus: 'VALID ED25519 SIGNATURE',
        ledgerMatch: `Exact Match (${off8841.offerCode} v1)`,
      },
      detectedDifferences: analysis.dnaComparison,
      evidence: analysis.forensics.evidence,
      explanation:
        'Byte-for-byte SHA-256 matches the anchored Northstar Cloud Systems (Demo) issuance, and the Ed25519 detached signature validates against the verified domain key.',
      aiAssessment: analysis.forensics.aiAssessment,
      finalStatus: 'Verified Authentic',
      finalRiskScore: analysis.riskScore,
      passportTimeline: off8841.lifecycleTimeline,
    };
  }

  if (scenarioId === 'B') {
    const tamperedText = baseText8841.replace('$195,000 USD', '$245,000 USD');
    const tamperedPdf = buildSyntheticOfferPdfBuffer({
      title: `Offer ${off8841.offerCode} - Modified`,
      lines: tamperedText.split('\n'),
      producer: 'Desktop PDF Editor Pro (Modified)',
      creationDate: `${off8841.issuedDate} 09:14:22 UTC`,
      modDate: '2026-11-18 17:40:11 UTC',
      extraIncrementalEditComment: 'Compensation digit modified +$50,000',
    });
    const analysis = await analyzeUploadedDocument(
      {
        fileName: 'Northstar_Offer_8841_SalaryEdited.pdf',
        mimeType: 'application/pdf',
        fileBuffer: tamperedPdf,
        expectedOfferCode: off8841.offerCode,
      },
      db
    );
    return {
      scenarioId: 'B',
      title: 'Scenario B: Modified Salary Document',
      subtitle: 'Base salary altered from $195,000 → $245,000 with incremental PDF save',
      inputDocument: {
        fileName: 'Northstar_Offer_8841_SalaryEdited.pdf',
        mimeType: 'application/pdf',
        sizeBytes: tamperedPdf.length,
        documentTextPreview: tamperedText,
        metadataSummary: `Producer: ${analysis.documentDetails.pdfProducer} | EOF Markers: ${analysis.documentDetails.eofCount}`,
      },
      processingSteps: [
        { step: 1, module: 'Offer DNA Engine', action: `Computed SHA-256 ${analysis.sha256Hash.slice(0, 16)}... (Diverges from v1)`, durationMs: 14, outcome: 'alert' },
        { step: 2, module: 'Offer DNA Diff', action: 'Detected salary line mutation ($195,000 → $245,000)', durationMs: 9, outcome: 'alert' },
        { step: 3, module: 'OfferForensics', action: 'Detected 2 %%EOF markers & ModDate +14 days post-issue', durationMs: 21, outcome: 'alert' },
        { step: 4, module: 'Trust Passport', action: 'Ed25519 signature invalidated by payload change', durationMs: 6, outcome: 'alert' },
      ],
      cryptographicResults: {
        sha256Hash: analysis.sha256Hash,
        normalizedTextHash: analysis.normalizedTextHash,
        simhash64: analysis.simhash64,
        signatureStatus: 'INVALID — DIGEST MISMATCH',
        ledgerMatch: `Diverges from ${off8841.offerCode} baseline`,
      },
      detectedDifferences: analysis.dnaComparison,
      evidence: analysis.forensics.evidence,
      explanation:
        'Offer DNA detected an immediate SHA-256 avalanche mismatch and isolated the exact modified compensation line. OfferForensics flags elevated anomaly indicators for human/issuer review without automatically declaring criminal fraud.',
      aiAssessment: analysis.forensics.aiAssessment,
      finalStatus: 'Tampering Indicators Detected (Review Required)',
      finalRiskScore: analysis.riskScore,
      passportTimeline: off8841.lifecycleTimeline.map((s) =>
        s.stage === 'Verified' || s.stage === 'Final Status'
          ? { ...s, status: 'flagged', summary: 'Divergence detected against v1 baseline.' }
          : s
      ),
    };
  }

  if (scenarioId === 'C') {
    const pdfBuf = Buffer.from(db.syntheticOfferPdfs[off8841.offerCode], 'base64');
    const analysis = await analyzeUploadedDocument(
      {
        fileName: 'Copy_Of_Northstar_Offer_Resubmitted.pdf',
        mimeType: 'application/pdf',
        fileBuffer: pdfBuf,
      },
      db
    );
    return {
      scenarioId: 'C',
      title: 'Scenario C: Exact Duplicate Offer',
      subtitle: 'Identical file bytes re-uploaded under a different filename',
      inputDocument: {
        fileName: 'Copy_Of_Northstar_Offer_Resubmitted.pdf',
        mimeType: 'application/pdf',
        sizeBytes: pdfBuf.length,
        documentTextPreview: analysis.forensics.rawExtractedText,
        metadataSummary: `Filename changed, byte-level SHA-256 identical to ${off8841.offerCode}`,
      },
      processingSteps: [
        { step: 1, module: 'Offer DNA Engine', action: 'SHA-256 collided identically with existing record OTN-2026-8841', durationMs: 11, outcome: 'warn' },
        { step: 2, module: 'FraudGraph', action: 'Linked submission node to existing fingerprint node fp:' + analysis.sha256Hash.slice(0, 8), durationMs: 7, outcome: 'warn' },
        { step: 3, module: 'TrustLedger', action: 'Logged duplicate upload event without overwriting v1 baseline', durationMs: 5, outcome: 'ok' },
      ],
      cryptographicResults: {
        sha256Hash: analysis.sha256Hash,
        normalizedTextHash: analysis.normalizedTextHash,
        simhash64: analysis.simhash64,
        signatureStatus: 'VALID (Matches Original Signed Payload)',
        ledgerMatch: `Exact Duplicate of ${off8841.offerCode}`,
      },
      detectedDifferences: analysis.dnaComparison,
      evidence: analysis.forensics.evidence,
      explanation:
        'Despite renaming the file to Copy_Of_Northstar_Offer_Resubmitted.pdf, the Offer DNA Engine proves it is 100% byte-identical to OTN-2026-8841. Duplicate submissions are flagged for deduplication rather than treated as fraud.',
      aiAssessment: analysis.forensics.aiAssessment,
      finalStatus: 'Exact Duplicate Identified (Authentic Baseline)',
      finalRiskScore: 14,
      passportTimeline: off8841.lifecycleTimeline,
    };
  }

  if (scenarioId === 'D') {
    const reformattedText = baseText8841
      .split('\n')
      .map((line) => `   ${line}   `)
      .join('\n\n');
    const reformattedPdf = buildSyntheticOfferPdfBuffer({
      title: `Re-exported ${off8841.offerCode}`,
      lines: reformattedText.split('\n').filter(Boolean),
      producer: 'Browser Print-to-PDF Engine v118',
      creationDate: '2026-11-26 12:00:00 UTC',
    });
    const analysis = await analyzeUploadedDocument(
      {
        fileName: 'Northstar_Offer_PrintToPDF_Reformatted.pdf',
        mimeType: 'application/pdf',
        fileBuffer: reformattedPdf,
        expectedOfferCode: off8841.offerCode,
      },
      db
    );
    return {
      scenarioId: 'D',
      title: 'Scenario D: Similar Document with Different Formatting',
      subtitle: 'Print-to-PDF re-export alters raw bytes while keeping text content identical',
      inputDocument: {
        fileName: 'Northstar_Offer_PrintToPDF_Reformatted.pdf',
        mimeType: 'application/pdf',
        sizeBytes: reformattedPdf.length,
        documentTextPreview: analysis.forensics.rawExtractedText,
        metadataSummary: `Producer changed to Browser Print-to-PDF; raw SHA-256 differs, normalized text matches`,
      },
      processingSteps: [
        { step: 1, module: 'Offer DNA Engine', action: 'Raw SHA-256 differs due to PDF stream & whitespace re-encoding', durationMs: 13, outcome: 'warn' },
        { step: 2, module: 'Normalized DNA', action: `Normalized Text Hash MATCH (${(analysis.dnaComparison.jaccardSimilarity * 100).toFixed(1)}% Jaccard similarity)`, durationMs: 16, outcome: 'ok' },
        { step: 3, module: 'OfferForensics', action: 'Zero substantive field discrepancies found (salary & role intact)', durationMs: 18, outcome: 'ok' },
        { step: 4, module: 'Trust Passport', action: 'Recommended issuer confirmation since raw Ed25519 byte seal was stripped by re-export', durationMs: 6, outcome: 'warn' },
      ],
      cryptographicResults: {
        sha256Hash: analysis.sha256Hash,
        normalizedTextHash: analysis.normalizedTextHash,
        simhash64: analysis.simhash64,
        signatureStatus: 'RAW SEAL BROKEN BY RE-EXPORT (CONTENT INTACT)',
        ledgerMatch: `Formatting Variant of ${off8841.offerCode}`,
      },
      detectedDifferences: analysis.dnaComparison,
      evidence: analysis.forensics.evidence,
      explanation:
        'Candidates frequently print or re-save offers, which changes raw SHA-256 bytes without altering any employment terms. Offer DNA distinguishes harmless formatting re-exports from actual salary tampering.',
      aiAssessment: analysis.forensics.aiAssessment,
      finalStatus: 'Formatting Variant — Content Intact (Issuer Re-Confirm Recommended)',
      finalRiskScore: analysis.riskScore,
      passportTimeline: off8841.lifecycleTimeline,
    };
  }

  if (scenarioId === 'E') {
    const pdfBuf = Buffer.from(db.syntheticOfferPdfs[off6109.offerCode], 'base64');
    const analysis = await analyzeUploadedDocument(
      {
        fileName: off6109.fileName,
        mimeType: 'application/pdf',
        fileBuffer: pdfBuf,
        expectedOfferCode: off6109.offerCode,
      },
      db
    );
    return {
      scenarioId: 'E',
      title: 'Scenario E: Company Confirmation Pending',
      subtitle: 'Candidate-anchored proof awaiting employer Ed25519 counter-signature',
      inputDocument: {
        fileName: off6109.fileName,
        mimeType: 'application/pdf',
        sizeBytes: pdfBuf.length,
        documentTextPreview: analysis.forensics.rawExtractedText,
        metadataSummary: `Issuer: ${off6109.companyName} | Key Status: Pending KYB/Signing`,
      },
      processingSteps: [
        { step: 1, module: 'Offer DNA Engine', action: `Anchored SHA-256 ${analysis.sha256Hash.slice(0, 16)}...`, durationMs: 10, outcome: 'ok' },
        { step: 2, module: 'Trust Passport', action: 'Checked company key registry — issuer confirmation is PENDING', durationMs: 7, outcome: 'warn' },
        { step: 3, module: 'TrustLedger', action: 'Recorded candidate upload pending employer attestation', durationMs: 4, outcome: 'ok' },
      ],
      cryptographicResults: {
        sha256Hash: analysis.sha256Hash,
        normalizedTextHash: analysis.normalizedTextHash,
        simhash64: analysis.simhash64,
        signatureStatus: 'ISSUER CONFIRMATION PENDING',
        ledgerMatch: `Candidate Anchor Only (${off6109.offerCode})`,
      },
      detectedDifferences: analysis.dnaComparison,
      evidence: analysis.forensics.evidence,
      explanation:
        'The candidate anchored the exact PDF fingerprint, but Apex Quantum Ventures (Demo) has not completed KYB or counter-signed the offer yet. Trust Passport transparently marks confirmation as Pending rather than Verified or Fraud.',
      aiAssessment: analysis.forensics.aiAssessment,
      finalStatus: 'Issuer Confirmation Pending',
      finalRiskScore: 28,
      passportTimeline: off6109.lifecycleTimeline,
    };
  }

  // Scenario F: Fraud report & appeal workflow
  const tamperedBuf = Buffer.from(
    db.syntheticOfferPdfs[`${off4118.offerCode}-TAMPERED`] ?? db.syntheticOfferPdfs[off4118.offerCode],
    'base64'
  );
  const analysisF = await analyzeUploadedDocument(
    {
      fileName: off4118.fileName,
      mimeType: 'application/pdf',
      fileBuffer: tamperedBuf,
      expectedOfferCode: off4118.offerCode,
    },
    db
  );
  const report = db.fraudReports.find((r) => r.offerCode === off4118.offerCode) ?? db.fraudReports[0];
  const appeal = db.appeals.find((a) => a.offerCode === off4118.offerCode) ?? db.appeals[0];

  const ledgerBlock = createLedgerBlock(db.trustLedger, {
    actor: 'Adversarial Demo Lab',
    actorRole: 'system',
    eventCategory: 'appeal',
    action: 'SCENARIO_F_WORKFLOW_INSPECTED',
    target: `${off4118.offerCode} / ${report?.id} / ${appeal?.id}`,
    outcome: 'warning',
    details: 'Simulated anomaly triage, fraud report inspection, and candidate appeal resolution.',
  });

  return {
    scenarioId: 'F',
    title: 'Scenario F: Fraud Report & Appeal Workflow',
    subtitle: 'Due-process investigation & appeal resolution chained into TrustLedger',
    inputDocument: {
      fileName: off4118.fileName,
      mimeType: 'application/pdf',
      sizeBytes: tamperedBuf.length,
      documentTextPreview: analysisF.forensics.rawExtractedText,
      metadataSummary: `Linked Report: ${report?.id} | Appeal: ${appeal?.id} (${appeal?.status})`,
    },
    processingSteps: [
      { step: 1, module: 'OfferForensics', action: 'Flagged +$45,000 salary delta & post-issue ModDate shift', durationMs: 15, outcome: 'alert' },
      { step: 2, module: 'FraudGraph', action: `Connected ${off4118.offerCode} ↔ ${report?.id} ↔ Meridian FinTech Labs`, durationMs: 11, outcome: 'warn' },
      { step: 3, module: 'Appeals Desk', action: `Candidate appeal ${appeal?.id} attached: "${appeal?.reason}"`, durationMs: 6, outcome: 'warn' },
      { step: 4, module: 'TrustLedger', action: `Chained audit ref ${ledgerBlock.recordHash.slice(0, 14)}...`, durationMs: 5, outcome: 'ok' },
    ],
    cryptographicResults: {
      sha256Hash: analysisF.sha256Hash,
      normalizedTextHash: analysisF.normalizedTextHash,
      simhash64: analysisF.simhash64,
      signatureStatus: 'DISPUTED — UNDER APPEAL REVIEW',
      ledgerMatch: `Baseline ${off4118.offerCode} v1 vs Submitted v2`,
    },
    detectedDifferences: analysisF.dnaComparison,
    evidence: analysisF.forensics.evidence,
    explanation:
      'Even when a document exhibits a major salary discrepancy, OFFERTRUST NEXUS preserves due process: it logs an anomaly report, links evidence in FraudGraph, and lets the candidate or employer file a formal appeal before any final compliance action.',
    aiAssessment: analysisF.forensics.aiAssessment,
    finalStatus: `Under Investigation & Appeal (${appeal?.status ?? 'pending'})`,
    finalRiskScore: 86,
    passportTimeline: off4118.lifecycleTimeline,
  };
}

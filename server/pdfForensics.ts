import zlib from 'node:zlib';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  CompanyVerificationRequest,
  ForensicsAnalysisReport,
  ForensicsExtractedFields,
  FraudDetectorCheck,
  FraudDetectorReport,
  OfferRecord,
} from '../src/types/index.ts';

export interface ParsedPdfStructure {
  isValidPdfHeader: boolean;
  pdfVersion: string | null;
  eofCount: number;
  pageCount: number;
  producer: string;
  creator: string;
  creationDate: string;
  modDate: string;
  hasIncrementalUpdates: boolean;
  extractedText: string;
  isLikelyScanned: boolean;
}

function unescapePdfString(s: string): string {
  return s
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function extractTextOperators(streamText: string): string[] {
  const chunks: string[] = [];
  // Match simple PDF literal strings inside (...) Tj or [...] TJ
  const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let match: RegExpExecArray | null;
  while ((match = tjRegex.exec(streamText)) !== null) {
    const val = unescapePdfString(match[1]).trim();
    if (val) chunks.push(val);
  }

  const tjArrayRegex = /\[([^\]]+)\]\s*TJ/g;
  while ((match = tjArrayRegex.exec(streamText)) !== null) {
    const inner = match[1];
    const parts: string[] = [];
    const innerLit = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let m2: RegExpExecArray | null;
    while ((m2 = innerLit.exec(inner)) !== null) {
      parts.push(unescapePdfString(m2[1]));
    }
    const joined = parts.join('').trim();
    if (joined) chunks.push(joined);
  }
  return chunks;
}

function extractPdfDictValue(rawLatin1: string, key: string): string | null {
  const regex = new RegExp(`/${key}\\s*\\(([^)\\\\]*(?:\\\\.[^)\\\\]*)*)\\)`, 'i');
  const match = rawLatin1.match(regex);
  if (match && match[1]) {
    return unescapePdfString(match[1]).trim();
  }
  return null;
}

export function extractPdfStructureAndText(buffer: Buffer, mimeType: string): ParsedPdfStructure {
  if (mimeType.startsWith('image/')) {
    return {
      isValidPdfHeader: false,
      pdfVersion: null,
      eofCount: 0,
      pageCount: 1,
      producer: 'Raster Image Upload (OCR Required)',
      creator: 'Scanner / Image Capture',
      creationDate: 'N/A',
      modDate: 'N/A',
      hasIncrementalUpdates: false,
      extractedText: '',
      isLikelyScanned: true,
    };
  }

  const latin1 = buffer.toString('latin1');
  const headerMatch = latin1.match(/^%PDF-(\d\.\d)/);
  const isValidPdfHeader = Boolean(headerMatch);
  const pdfVersion = headerMatch ? headerMatch[1] : null;

  // If plain text or synthetic non-PDF buffer
  if (!isValidPdfHeader && mimeType === 'text/plain') {
    const utf8Text = buffer.toString('utf8').trim();
    return {
      isValidPdfHeader: false,
      pdfVersion: null,
      eofCount: 0,
      pageCount: 1,
      producer: 'Plain Text Document',
      creator: 'Text Input',
      creationDate: 'N/A',
      modDate: 'N/A',
      hasIncrementalUpdates: false,
      extractedText: utf8Text,
      isLikelyScanned: false,
    };
  }

  const eofMatches = latin1.match(/%%EOF/g);
  const eofCount = eofMatches ? eofMatches.length : 0;
  const pageMatches = latin1.match(/\/Type\s*\/Page\b/g);
  const pageCount = pageMatches ? Math.max(1, pageMatches.length) : 1;

  const producer = extractPdfDictValue(latin1, 'Producer') ?? 'Unknown PDF Producer';
  const creator = extractPdfDictValue(latin1, 'Creator') ?? 'Unknown Creator';
  const creationDate = extractPdfDictValue(latin1, 'CreationDate') ?? 'Unspecified';
  const modDate = extractPdfDictValue(latin1, 'ModDate') ?? creationDate;

  const hasIncrementalUpdates =
    eofCount > 1 || (modDate !== 'Unspecified' && creationDate !== 'Unspecified' && modDate !== creationDate);

  // Extract text from streams (both uncompressed and FlateDecode, capped for safety)
  const extractedChunks: string[] = [];
  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let streamMatch: RegExpExecArray | null;
  let totalDecompressed = 0;
  const MAX_DECOMPRESSED = 2 * 1024 * 1024; // 2 MB cap against decompression bombs

  while ((streamMatch = streamRegex.exec(latin1)) !== null) {
    const dict = streamMatch[1];
    const bodyLatin1 = streamMatch[2];
    const bodyBuf = Buffer.from(bodyLatin1, 'latin1');

    let decodedText = '';
    if (/\/FlateDecode/i.test(dict)) {
      try {
        const inflated = zlib.inflateSync(bodyBuf, { maxOutputLength: 512 * 1024 });
        totalDecompressed += inflated.length;
        if (totalDecompressed > MAX_DECOMPRESSED) break;
        decodedText = inflated.toString('latin1');
      } catch {
        // Ignore non-deflate or corrupted stream
      }
    } else {
      decodedText = bodyLatin1;
    }

    if (decodedText) {
      const ops = extractTextOperators(decodedText);
      if (ops.length > 0) {
        extractedChunks.push(...ops);
      }
    }
  }

  // Fallback for simple readable UTF-8 strings if no Tj operators were found
  let extractedText = extractedChunks.join('\n').trim();
  if (!extractedText && !isValidPdfHeader) {
    extractedText = buffer.toString('utf8').replace(/[^\x20-\x7E\n\r\t]/g, ' ').trim();
  }

  const isLikelyScanned = isValidPdfHeader && extractedText.length < 30;

  return {
    isValidPdfHeader,
    pdfVersion,
    eofCount,
    pageCount,
    producer,
    creator,
    creationDate,
    modDate,
    hasIncrementalUpdates,
    extractedText,
    isLikelyScanned,
  };
}

function parseNumericCurrency(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '');
  const m = cleaned.match(/(\d{4,9})/);
  return m ? Number(m[1]) : null;
}

export function extractOfferFieldsDeterministic(text: string): ForensicsExtractedFields {
  const companyMatch = text.match(/(?:Company|Employer|Organization|Issued\s*By)\s*:\s*([^\n]+)/i);
  const candidateMatch = text.match(/(?:Candidate|Employee|Recipient|Prepared\s*For)\s*:\s*([^\n]+)/i);
  const roleMatch = text.match(/(?:Designation|Role|Job\s*Title|Title|Position)\s*:\s*([^\n]+)/i);
  const offerCodeMatch = text.match(/\b(OTN-\d{4}-\d{4})\b/i);
  const dateMatch = text.match(/(?:Issued\s*Date|Issue\s*Date|Date|Effective)\s*:\s*(\d{4}-\d{2}-\d{2})/i);
  const expiryMatch = text.match(/(?:Expiry\s*Date|Expiration\s*Date|Valid\s*Until)\s*:\s*(\d{4}-\d{2}-\d{2})/i);
  const joiningMatch = text.match(/(?:Joining\s*Date|Start\s*Date)\s*:\s*(\d{4}-\d{2}-\d{2})/i);
  const hrEmailMatch =
    text.match(/(?:HR\s*Email|Recruiter\s*Email|Contact\s*Email)\s*:\s*([^\s\n]+@[^\s\n]+)/i) ??
    text.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);

  const ctcMatch = text.match(/(?:Annual\s*CTC|Total\s*CTC|CTC)\s*:\s*([^\n]+)/i);
  const fixedMatch = text.match(/(?:Fixed\s*Salary|Base\s*Salary|Annual\s*Salary|Fixed\s*Pay)\s*:\s*([^\n]+)/i);
  const variableMatch = text.match(
    /(?:Variable\s*Salary|Variable\s*Pay|Performance\s*Bonus|Signing\s*Bonus)\s*:\s*([^\n]+)/i
  );
  const salaryMatch = text.match(
    /(?:Base\s*Salary|Annual\s*Salary|Annual\s*CTC|Compensation|Salary)\s*:\s*([^\n]+)/i
  );

  let baseSalaryNumeric = parseNumericCurrency(fixedMatch?.[1] ?? salaryMatch?.[1]);
  if (baseSalaryNumeric === null) {
    const anyDollar = text.replace(/,/g, '').match(/\$\s*(\d{5,7})/);
    if (anyDollar) baseSalaryNumeric = Number(anyDollar[1]);
  }

  const fixedSalaryNumeric = parseNumericCurrency(fixedMatch?.[1]) ?? baseSalaryNumeric;
  const variableSalaryNumeric = parseNumericCurrency(variableMatch?.[1]);
  const annualCtcNumeric =
    parseNumericCurrency(ctcMatch?.[1]) ??
    (fixedSalaryNumeric !== null && variableSalaryNumeric !== null
      ? fixedSalaryNumeric + variableSalaryNumeric
      : fixedSalaryNumeric);

  return {
    companyName: companyMatch?.[1]?.trim() ?? null,
    candidateName: candidateMatch?.[1]?.trim() ?? null,
    designation: roleMatch?.[1]?.trim() ?? null,
    compensation:
      salaryMatch?.[1]?.trim() ??
      (annualCtcNumeric
        ? `$${annualCtcNumeric.toLocaleString()} USD`
        : baseSalaryNumeric
        ? `$${baseSalaryNumeric.toLocaleString()}`
        : null),
    baseSalaryNumeric,
    annualCtc:
      ctcMatch?.[1]?.trim() ?? (annualCtcNumeric ? `$${annualCtcNumeric.toLocaleString()} USD` : null),
    annualCtcNumeric,
    fixedSalary:
      fixedMatch?.[1]?.trim() ??
      (fixedSalaryNumeric ? `$${fixedSalaryNumeric.toLocaleString()} USD` : null),
    fixedSalaryNumeric,
    variableSalary:
      variableMatch?.[1]?.trim() ??
      (variableSalaryNumeric !== null ? `$${variableSalaryNumeric.toLocaleString()} USD` : null),
    variableSalaryNumeric,
    joiningDate: joiningMatch?.[1]?.trim() ?? null,
    hrEmail: hrEmailMatch?.[1]?.trim().toLowerCase() ?? null,
    offerCode: offerCodeMatch?.[1]?.toUpperCase() ?? null,
    issuedDate: dateMatch?.[1] ?? null,
    expiryDate: expiryMatch?.[1] ?? null,
    extractionMethod: 'pdf_text_stream',
  };
}

const FREE_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'protonmail.com',
  'proton.me',
  'aol.com',
  'mail.com',
]);

export function buildAiFraudDetectorReport(options: {
  extractedFields: ForensicsExtractedFields;
  parsedPdf: ParsedPdfStructure;
  matchedOffer?: OfferRecord;
  companyVerifications: CompanyVerificationRequest[];
  sha256Match: boolean;
  signatureVerified: boolean;
  aiAssessment: ForensicsAnalysisReport['aiAssessment'];
}): FraudDetectorReport {
  const {
    extractedFields,
    parsedPdf,
    matchedOffer,
    companyVerifications,
    sha256Match,
    signatureVerified,
    aiAssessment,
  } = options;

  const checks: FraudDetectorCheck[] = [];
  const detectedIssues: string[] = [];
  const recommendations: string[] = [];
  let riskScore = 4;

  // 1. Missing or suspicious company details
  const hasCompany = Boolean(extractedFields.companyName && extractedFields.companyName.trim().length >= 2);
  const companyKnownInKyb = hasCompany
    ? companyVerifications.find(
        (c) =>
          c.companyName.replace(' (Demo)', '').toLowerCase() ===
            extractedFields.companyName!.replace(' (Demo)', '').toLowerCase() ||
          extractedFields.companyName!
            .toLowerCase()
            .includes(c.companyName.replace(' (Demo)', '').toLowerCase())
      )
    : undefined;

  if (!hasCompany) {
    riskScore += 18;
    checks.push({
      id: 'chk-company',
      label: 'Company details',
      status: 'failed',
      severity: 'high',
      detail: 'Missing company or issuing organization name in extracted document text.',
    });
    detectedIssues.push('Missing company name or organization header in PDF.');
  } else if (
    matchedOffer &&
    !extractedFields.companyName!
      .toLowerCase()
      .includes(matchedOffer.companyName.replace(' (Demo)', '').toLowerCase())
  ) {
    riskScore += 22;
    checks.push({
      id: 'chk-company',
      label: 'Company details',
      status: 'suspicious',
      severity: 'high',
      detail: `Extracted company "${extractedFields.companyName}" mismatches ledger issuer "${matchedOffer.companyName}".`,
    });
    detectedIssues.push(
      `Company details mismatch: extracted "${extractedFields.companyName}" vs "${matchedOffer.companyName}".`
    );
  } else if (companyKnownInKyb?.status === 'verified' || matchedOffer?.issuerConfirmationStatus === 'verified') {
    checks.push({
      id: 'chk-company',
      label: 'Company details',
      status: 'matched',
      severity: 'low',
      detail: `Company "${extractedFields.companyName}" matched verified issuer registry.`,
    });
  } else {
    riskScore += 14;
    checks.push({
      id: 'chk-company',
      label: 'Company details',
      status: 'unverified',
      severity: 'medium',
      detail: `Company "${extractedFields.companyName}" is not yet KYB-verified in the issuer directory.`,
    });
    detectedIssues.push(`Unverified issuing company: "${extractedFields.companyName}".`);
  }

  // 2. HR Email Domain Verification
  const hrEmail = extractedFields.hrEmail;
  if (!hrEmail) {
    riskScore += 8;
    checks.push({
      id: 'chk-hr-email',
      label: 'HR email domain',
      status: 'warning',
      severity: 'medium',
      detail: 'No HR or recruiter email address was extracted from the offer letter.',
    });
    detectedIssues.push('Missing HR representative contact email address.');
  } else {
    const emailDomain = hrEmail.split('@')[1]?.toLowerCase() ?? '';
    const isFreeMail = FREE_WEBMAIL_DOMAINS.has(emailDomain);
    const domainMatchesIssuer = matchedOffer
      ? emailDomain === matchedOffer.companyDomain.toLowerCase()
      : companyKnownInKyb
      ? emailDomain === companyKnownInKyb.domain.toLowerCase()
      : false;

    if (isFreeMail) {
      riskScore += 24;
      checks.push({
        id: 'chk-hr-email',
        label: 'HR email domain',
        status: 'suspicious',
        severity: 'high',
        detail: `HR contact uses unverified free webmail domain (${emailDomain}) instead of corporate domain.`,
      });
      detectedIssues.push(`Suspicious HR email domain detected: ${hrEmail}`);
    } else if (matchedOffer && !domainMatchesIssuer) {
      riskScore += 20;
      checks.push({
        id: 'chk-hr-email',
        label: 'HR email domain',
        status: 'suspicious',
        severity: 'high',
        detail: `HR email domain "${emailDomain}" does not match verified employer domain "${matchedOffer.companyDomain}".`,
      });
      detectedIssues.push(`HR email domain "${emailDomain}" mismatches "${matchedOffer.companyDomain}".`);
    } else {
      checks.push({
        id: 'chk-hr-email',
        label: 'HR email domain',
        status: 'passed',
        severity: 'low',
        detail: `Corporate HR email domain "${emailDomain}" passed domain consistency check.`,
      });
    }
  }

  // 3. Candidate Details Consistency
  if (!extractedFields.candidateName) {
    riskScore += 10;
    checks.push({
      id: 'chk-candidate',
      label: 'Candidate details',
      status: 'warning',
      severity: 'medium',
      detail: 'Candidate full name could not be extracted from the offer text.',
    });
    detectedIssues.push('Candidate name missing from extracted fields.');
  } else if (
    matchedOffer &&
    !extractedFields.candidateName.toLowerCase().includes(matchedOffer.candidateName.toLowerCase()) &&
    !matchedOffer.candidateName.toLowerCase().includes(extractedFields.candidateName.toLowerCase())
  ) {
    riskScore += 22;
    checks.push({
      id: 'chk-candidate',
      label: 'Candidate details',
      status: 'inconsistent',
      severity: 'high',
      detail: `Extracted candidate "${extractedFields.candidateName}" does not match issuer record "${matchedOffer.candidateName}".`,
    });
    detectedIssues.push(
      `Mismatched candidate identity ("${extractedFields.candidateName}" vs "${matchedOffer.candidateName}").`
    );
  } else {
    checks.push({
      id: 'chk-candidate',
      label: 'Candidate details',
      status: 'matched',
      severity: 'low',
      detail: `Candidate "${extractedFields.candidateName}" aligns with offer metadata.`,
    });
  }

  // 4. Salary Consistency (Fixed + Variable vs Annual CTC, and vs Ledger baseline)
  const fixed = extractedFields.fixedSalaryNumeric;
  const variable = extractedFields.variableSalaryNumeric;
  const ctc = extractedFields.annualCtcNumeric;
  const salaryLedgerDelta =
    matchedOffer &&
    matchedOffer.baseSalary !== null &&
    extractedFields.baseSalaryNumeric !== null &&
    Math.abs(extractedFields.baseSalaryNumeric - matchedOffer.baseSalary) > 1;

  const internalSumMismatch =
    fixed !== null &&
    variable !== null &&
    ctc !== null &&
    Math.abs(fixed + variable - ctc) > Math.max(1000, ctc * 0.05);

  if (salaryLedgerDelta) {
    riskScore += 28;
    const diff = extractedFields.baseSalaryNumeric! - matchedOffer!.baseSalary!;
    checks.push({
      id: 'chk-salary',
      label: 'Salary consistency',
      status: 'inconsistent',
      severity: 'high',
      detail: `Extracted base/fixed salary ($${extractedFields.baseSalaryNumeric!.toLocaleString()}) diverges from issuer record ($${matchedOffer!.baseSalary!.toLocaleString()}, delta ${
        diff >= 0 ? '+' : ''
      }$${diff.toLocaleString()}).`,
    });
    detectedIssues.push('Inconsistent salary figure compared to original issuer record.');
  } else if (internalSumMismatch) {
    riskScore += 20;
    checks.push({
      id: 'chk-salary',
      label: 'Salary consistency',
      status: 'inconsistent',
      severity: 'high',
      detail: `Fixed ($${fixed!.toLocaleString()}) + Variable ($${variable!.toLocaleString()}) does not equal stated Annual CTC ($${ctc!.toLocaleString()}).`,
    });
    detectedIssues.push('Internal compensation math mismatch between Fixed, Variable, and Annual CTC.');
  } else if (extractedFields.baseSalaryNumeric === null && ctc === null) {
    riskScore += 10;
    checks.push({
      id: 'chk-salary',
      label: 'Salary consistency',
      status: 'warning',
      severity: 'medium',
      detail: 'No numeric compensation figure could be extracted for consistency validation.',
    });
    detectedIssues.push('Missing structured salary breakdown.');
  } else {
    checks.push({
      id: 'chk-salary',
      label: 'Salary consistency',
      status: 'passed',
      severity: 'low',
      detail: 'Compensation breakdown is internally consistent and aligned with available records.',
    });
  }

  // 5. Document Formatting & Incremental PDF Alteration
  if (parsedPdf.hasIncrementalUpdates) {
    riskScore += 24;
    checks.push({
      id: 'chk-formatting',
      label: 'Document structure & formatting',
      status: 'suspicious',
      severity: 'high',
      detail: `Detected ${parsedPdf.eofCount} %%EOF markers and ModDate (${parsedPdf.modDate}) later than CreationDate (${parsedPdf.creationDate}) under "${parsedPdf.producer}".`,
    });
    detectedIssues.push('Post-creation PDF incremental edit or metadata modification detected.');
  } else {
    checks.push({
      id: 'chk-formatting',
      label: 'Document structure & formatting',
      status: 'passed',
      severity: 'low',
      detail: `Clean single-EOF structure produced by "${parsedPdf.producer}".`,
    });
  }

  // 6. Offer Expiration Check
  const todayIso = new Date().toISOString().slice(0, 10);
  const expDate = extractedFields.expiryDate ?? matchedOffer?.expiryDate ?? null;
  if (expDate && expDate < todayIso) {
    riskScore += 15;
    checks.push({
      id: 'chk-expiry',
      label: 'Offer validity window',
      status: 'warning',
      severity: 'medium',
      detail: `Offer expiration date (${expDate}) is in the past relative to ${todayIso}.`,
    });
    detectedIssues.push(`Offer letter appears expired as of ${expDate}.`);
  } else {
    checks.push({
      id: 'chk-expiry',
      label: 'Offer validity window',
      status: 'passed',
      severity: 'low',
      detail: expDate ? `Offer valid through ${expDate}.` : 'No past-due expiration date detected.',
    });
  }

  // 7. Cryptographic Digital Signature & Issuer Verification
  if (signatureVerified && sha256Match) {
    checks.push({
      id: 'chk-issuer',
      label: 'Issuer verification',
      status: 'confirmed',
      severity: 'low',
      detail: `Confirmed via Ed25519 issuer key ${matchedOffer?.signingKeyFingerprint ?? ''} and exact SHA-256 hash match.`,
    });
  } else if (matchedOffer?.issuerConfirmationStatus === 'pending') {
    riskScore += 14;
    checks.push({
      id: 'chk-issuer',
      label: 'Issuer verification',
      status: 'unverified',
      severity: 'medium',
      detail: 'Offer record exists but awaits authorized company Ed25519 signature confirmation.',
    });
    detectedIssues.push('Missing authorized issuer digital signature (pending confirmation).');
  } else {
    riskScore += 26;
    checks.push({
      id: 'chk-issuer',
      label: 'Issuer verification',
      status: 'failed',
      severity: 'high',
      detail: 'No valid digital signature or verified issuer hash record validates this document.',
    });
    detectedIssues.push('Invalid or missing digital signature / unconfirmed issuer record.');
  }

  if (aiAssessment.available && aiAssessment.riskTier === 'high_anomaly') {
    riskScore = Math.max(riskScore, 75);
  } else if (aiAssessment.available && aiAssessment.riskTier === 'elevated') {
    riskScore = Math.max(riskScore, 42);
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(riskScore)));
  const riskLevel: FraudDetectorReport['riskLevel'] =
    finalScore >= 70 ? 'HIGH' : finalScore >= 31 ? 'MEDIUM' : 'LOW';

  if (signatureVerified && sha256Match) {
    recommendations.push(
      'Cryptographic SHA-256 digest and Ed25519 issuer attestation match the authorized employer record.'
    );
  } else {
    if (!matchedOffer) {
      recommendations.push(
        'Request the issuing employer to anchor and sign this Offer ID in the OFFERTRUST NEXUS Company Portal.'
      );
    }
    if (salaryLedgerDelta || parsedPdf.hasIncrementalUpdates) {
      recommendations.push(
        'Compare this copy directly with the issuing company via Verify Candidate-Submitted Offers or file a Fraud Report for investigation.'
      );
    }
    if (hrEmail && FREE_WEBMAIL_DOMAINS.has(hrEmail.split('@')[1]?.toLowerCase() ?? '')) {
      recommendations.push(
        'Verify recruiter identity through the company’s official corporate domain before sharing personal documents.'
      );
    }
    if (recommendations.length === 0) {
      recommendations.push(
        'Await authorized company confirmation or cryptographic signature before treating this document as issuer-verified.'
      );
    }
  }

  const authenticityAssessment =
    signatureVerified && sha256Match
      ? 'Advisory AI Risk: LOW. Issuer authenticity is backed by matching SHA-256 digest and verified Ed25519 employer attestation. (Note: An AI risk score alone never establishes authenticity.)'
      : riskLevel === 'HIGH'
      ? 'Advisory AI Risk: HIGH ANOMALY INDICATORS. Multiple inconsistencies or missing issuer attestation detected. An AI risk score is advisory only and does not prove fraud or authenticity—route to issuer verification or governance review.'
      : 'Advisory AI Risk: MEDIUM / UNCONFIRMED. An AI risk score is not proof of authenticity. Only an authorized company/issuer verification or valid cryptographic signature can establish issuer authenticity.';

  return {
    fraudRiskScore: finalScore,
    riskLevel,
    authenticityAssessment,
    summaryChecks: checks,
    detectedIssues,
    verificationRecommendations: recommendations,
  };
}

export async function runOfferForensicsAnalysis(options: {
  fileBuffer: Buffer;
  fileName: string;
  mimeType: string;
  parsedPdf: ParsedPdfStructure;
  matchedOffer?: OfferRecord;
  companyVerifications?: CompanyVerificationRequest[];
  sha256Match: boolean;
  signatureVerified: boolean;
  jaccardSimilarity: number;
}): Promise<ForensicsAnalysisReport> {
  const { parsedPdf, matchedOffer, sha256Match, signatureVerified, jaccardSimilarity } = options;

  let extractedFields = extractOfferFieldsDeterministic(parsedPdf.extractedText);
  let rawExtractedText = parsedPdf.extractedText;

  // Build objective Evidence list
  const evidence: ForensicsAnalysisReport['evidence'] = [
    {
      check: 'PDF Structural Header & Object Stream',
      status: parsedPdf.isValidPdfHeader ? 'pass' : 'info',
      detail: parsedPdf.isValidPdfHeader
        ? `Valid %PDF-${parsedPdf.pdfVersion} header with ${parsedPdf.pageCount} page(s) and ${parsedPdf.eofCount} EOF marker(s).`
        : `Document processed as ${options.mimeType} (${options.fileName}).`,
    },
    {
      check: 'PDF Producer & Timestamp Lineage',
      status: parsedPdf.hasIncrementalUpdates ? 'warn' : 'pass',
      detail: `Producer: "${parsedPdf.producer}" | Created: ${parsedPdf.creationDate} | Modified: ${parsedPdf.modDate}${
        parsedPdf.hasIncrementalUpdates ? ' (Incremental update / post-creation save detected)' : ''
      }.`,
    },
    {
      check: 'Cryptographic SHA-256 Digest Check',
      status: sha256Match ? 'pass' : matchedOffer ? 'fail' : 'warn',
      detail: sha256Match
        ? `Exact byte-for-byte SHA-256 match with ledger offer ${matchedOffer?.offerCode}.`
        : matchedOffer
        ? `Submitted document SHA-256 does NOT match the anchored digest for ${matchedOffer.offerCode}.`
        : 'No matching SHA-256 digest found in the verification registry.',
    },
    {
      check: 'Issuer Ed25519 Digital Signature',
      status: signatureVerified ? 'pass' : matchedOffer?.issuerConfirmationStatus === 'pending' ? 'warn' : 'fail',
      detail: signatureVerified
        ? `Verified Ed25519 signature under ${matchedOffer?.signingKeyFingerprint}.`
        : matchedOffer?.issuerConfirmationStatus === 'pending'
        ? 'Issuer confirmation is currently pending — awaiting employer Ed25519 counter-signature.'
        : 'No valid issuer Ed25519 signature validates this document payload.',
    },
  ];

  // Call server-side Gemini for OCR (if scanned/image) & AI-generated risk assessment
  let aiAssessment: ForensicsAnalysisReport['aiAssessment'];
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    aiAssessment = {
      available: false,
      model: null,
      advisoryLabel: 'AI Assessment Unavailable (Missing GEMINI_API_KEY)',
      riskTier: 'unavailable',
      summary:
        'Server-side GEMINI_API_KEY is not configured in Secrets, so Gemini multimodal OCR was skipped. Deterministic PDF field extraction, 9-point fraud heuristics, SHA-256, and Ed25519 checks remain active.',
      reasoningPoints: [],
      errorNote: 'Configure GEMINI_API_KEY in Settings > Secrets to enable Gemini multimodal OCR & LLM reasoning.',
    };
  } else {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const promptParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      const shouldAttachBinary =
        parsedPdf.isLikelyScanned ||
        options.mimeType.startsWith('image/') ||
        (options.mimeType === 'application/pdf' && options.fileBuffer.length <= 4 * 1024 * 1024);

      if (shouldAttachBinary && (options.mimeType === 'application/pdf' || options.mimeType.startsWith('image/'))) {
        promptParts.push({
          inlineData: {
            mimeType: options.mimeType,
            data: options.fileBuffer.toString('base64'),
          },
        });
      }

      const ledgerSummary = matchedOffer
        ? `Reference Ledger Offer (${matchedOffer.offerCode}): Company="${matchedOffer.companyName}", Candidate="${matchedOffer.candidateName}", Role="${matchedOffer.roleTitle}", BaseSalary=${matchedOffer.baseSalary ?? 'Redacted'}, IssuedDate="${matchedOffer.issuedDate}", IssuerSigned=${matchedOffer.issuerSigned}`
        : 'No matching offer record in issuer ledger.';

      promptParts.push({
        text: `You are OfferForensics AI inside OFFERTRUST NEXUS.
Analyze this employment offer document (extracting fields via OCR if scanned/image) and explain any inconsistencies objectively.
CRITICAL POLICY:
- NEVER declare "fraud", "guilty", or "confirmed forgery". Use neutral forensic phrasing like "inconsistency detected", "elevated anomaly indicator", or "requires issuer verification".
- Separate objective evidence from AI-generated advisory risk reasoning.

Document Metadata:
- File: ${options.fileName} (${options.mimeType})
- PDF Producer: ${parsedPdf.producer}
- CreationDate: ${parsedPdf.creationDate}
- ModDate: ${parsedPdf.modDate}
- Incremental Updates (%%EOF count=${parsedPdf.eofCount}): ${parsedPdf.hasIncrementalUpdates}
- SHA-256 Exact Match: ${sha256Match}
- Ed25519 Signature Verified: ${signatureVerified}
- Text Similarity to Reference: ${jaccardSimilarity}
- ${ledgerSummary}

Extracted PDF Text Stream:
${parsedPdf.extractedText || '[No embedded text stream; rely on attached document OCR if available]'}`,
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts: promptParts },
        config: {
          systemInstruction:
            'You are a careful employment-document forensics analyst. Extract all 10 offer fields accurately, identify inconsistencies without accusing anyone of fraud, and return strictly valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              ocrExtractedText: { type: Type.STRING },
              companyName: { type: Type.STRING },
              candidateName: { type: Type.STRING },
              designation: { type: Type.STRING },
              compensation: { type: Type.STRING },
              baseSalaryNumeric: { type: Type.NUMBER },
              annualCtc: { type: Type.STRING },
              annualCtcNumeric: { type: Type.NUMBER },
              fixedSalary: { type: Type.STRING },
              fixedSalaryNumeric: { type: Type.NUMBER },
              variableSalary: { type: Type.STRING },
              variableSalaryNumeric: { type: Type.NUMBER },
              joiningDate: { type: Type.STRING },
              hrEmail: { type: Type.STRING },
              offerCode: { type: Type.STRING },
              issuedDate: { type: Type.STRING },
              expiryDate: { type: Type.STRING },
              riskTier: { type: Type.STRING, description: 'One of: low, elevated, high_anomaly' },
              summary: { type: Type.STRING },
              reasoningPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
          },
        },
      });

      const parsedJson = JSON.parse((response.text ?? '{}').trim());
      if (parsedJson.ocrExtractedText && !rawExtractedText) {
        rawExtractedText = parsedJson.ocrExtractedText;
      }

      extractedFields = {
        companyName: parsedJson.companyName || extractedFields.companyName,
        candidateName: parsedJson.candidateName || extractedFields.candidateName,
        designation: parsedJson.designation || extractedFields.designation,
        compensation: parsedJson.compensation || extractedFields.compensation,
        baseSalaryNumeric:
          typeof parsedJson.baseSalaryNumeric === 'number' && parsedJson.baseSalaryNumeric > 0
            ? parsedJson.baseSalaryNumeric
            : extractedFields.baseSalaryNumeric,
        annualCtc: parsedJson.annualCtc || extractedFields.annualCtc,
        annualCtcNumeric:
          typeof parsedJson.annualCtcNumeric === 'number' && parsedJson.annualCtcNumeric > 0
            ? parsedJson.annualCtcNumeric
            : extractedFields.annualCtcNumeric,
        fixedSalary: parsedJson.fixedSalary || extractedFields.fixedSalary,
        fixedSalaryNumeric:
          typeof parsedJson.fixedSalaryNumeric === 'number' && parsedJson.fixedSalaryNumeric > 0
            ? parsedJson.fixedSalaryNumeric
            : extractedFields.fixedSalaryNumeric,
        variableSalary: parsedJson.variableSalary || extractedFields.variableSalary,
        variableSalaryNumeric:
          typeof parsedJson.variableSalaryNumeric === 'number' && parsedJson.variableSalaryNumeric >= 0
            ? parsedJson.variableSalaryNumeric
            : extractedFields.variableSalaryNumeric,
        joiningDate: parsedJson.joiningDate || extractedFields.joiningDate,
        hrEmail: parsedJson.hrEmail || extractedFields.hrEmail,
        offerCode: parsedJson.offerCode || extractedFields.offerCode,
        issuedDate: parsedJson.issuedDate || extractedFields.issuedDate,
        expiryDate: parsedJson.expiryDate || extractedFields.expiryDate,
        extractionMethod: parsedPdf.isLikelyScanned
          ? 'gemini_multimodal_ocr'
          : extractedFields.companyName
          ? 'hybrid'
          : 'gemini_multimodal_ocr',
      };

      const tier =
        parsedJson.riskTier === 'high_anomaly' || parsedJson.riskTier === 'elevated' || parsedJson.riskTier === 'low'
          ? parsedJson.riskTier
          : sha256Match
          ? 'low'
          : 'elevated';

      aiAssessment = {
        available: true,
        model: 'gemini-4-hydrogen',
        advisoryLabel: 'AI-Generated Risk Assessment (Advisory Only — Never Auto-Declares Fraud)',
        riskTier: tier,
        summary:
          parsedJson.summary ||
          'AI forensic review completed. Review extracted field alignment and cryptographic evidence above.',
        reasoningPoints: Array.isArray(parsedJson.reasoningPoints) ? parsedJson.reasoningPoints : [],
      };
    } catch (err: any) {
      aiAssessment = {
        available: false,
        model: 'gemini-4-hydrogen',
        advisoryLabel: 'AI Assessment Error',
        riskTier: 'unavailable',
        summary: 'Gemini OfferForensics call encountered an error. Deterministic forensic checks are still shown.',
        reasoningPoints: [],
        errorNote: err?.message || 'Gemini API request failed.',
      };
    }
  }

  // Build deterministic inconsistency indicators
  const indicators: ForensicsAnalysisReport['indicators'] = [];

  if (parsedPdf.hasIncrementalUpdates) {
    indicators.push({
      id: 'ind-pdf-incremental',
      severity: 'high',
      field: 'PDF Structure / ModDate',
      finding: `Detected ${parsedPdf.eofCount} EOF markers or ModDate (${parsedPdf.modDate}) later than CreationDate (${parsedPdf.creationDate}).`,
      explanation:
        'Employment offers signed directly by an issuer HSM typically contain a single EOF trailer. Multiple incremental updates suggest post-issuance re-saving in a PDF editor.',
    });
  }

  if (matchedOffer && !sha256Match) {
    indicators.push({
      id: 'ind-hash-mismatch',
      severity: 'high',
      field: 'SHA-256 Digest',
      finding: `Document bytes differ from anchored ${matchedOffer.offerCode} fingerprint.`,
      explanation:
        'A mismatch means either the document was modified after issuance, re-exported with different formatting, or replaced by a different file.',
    });
  }

  if (
    matchedOffer &&
    matchedOffer.baseSalary !== null &&
    extractedFields.baseSalaryNumeric !== null &&
    extractedFields.baseSalaryNumeric !== matchedOffer.baseSalary
  ) {
    const delta = extractedFields.baseSalaryNumeric - matchedOffer.baseSalary;
    indicators.push({
      id: 'ind-salary-delta',
      severity: 'high',
      field: 'Compensation',
      finding: `Extracted salary ($${extractedFields.baseSalaryNumeric.toLocaleString()}) differs from ledger record ($${matchedOffer.baseSalary.toLocaleString()}, delta ${
        delta >= 0 ? '+' : ''
      }$${delta.toLocaleString()}).`,
      explanation:
        'Numeric compensation divergence requires manual verification with the issuing company before relying on the figure.',
    });
  }

  if (
    matchedOffer &&
    extractedFields.designation &&
    !extractedFields.designation.toLowerCase().includes(matchedOffer.roleTitle.toLowerCase()) &&
    !matchedOffer.roleTitle.toLowerCase().includes(extractedFields.designation.toLowerCase())
  ) {
    indicators.push({
      id: 'ind-role-drift',
      severity: 'medium',
      field: 'Designation / Role Title',
      finding: `Extracted role "${extractedFields.designation}" diverges from anchored role "${matchedOffer.roleTitle}".`,
      explanation: 'Title discrepancy may reflect an unrecorded offer revision or unauthorized edit.',
    });
  }

  if (!signatureVerified && matchedOffer?.issuerConfirmationStatus === 'pending') {
    indicators.push({
      id: 'ind-pending-issuer',
      severity: 'low',
      field: 'Issuer Attestation',
      finding: 'Company cryptographic confirmation is pending.',
      explanation:
        'The candidate anchored this document, but the issuing employer has not yet co-signed it with their Ed25519 authority key.',
    });
  }

  return {
    evidence,
    indicators,
    aiAssessment,
    extractedFields,
    rawExtractedText: rawExtractedText || '[No extractable text stream found]',
  };
}

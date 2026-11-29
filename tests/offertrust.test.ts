import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCanonicalOfferPayload,
  buildSyntheticOfferPdfBuffer,
  computeJaccardSimilarity,
  computeNormalizedTextHash,
  computeSha256Hex,
  generateEd25519Keypair,
  signCanonicalPayload,
  verifyCanonicalSignature,
} from '../server/cryptoEngine.ts';
import { buildFraudGraph } from '../server/fraudGraph.ts';
import {
  applySalaryShieldToOffer,
  buildPublicPassport,
  runAdversarialScenario,
} from '../server/offerEngine.ts';
import { extractPdfStructureAndText } from '../server/pdfForensics.ts';
import { resetStoreToSeed } from '../server/persistence.ts';
import { createLedgerBlock, verifyLedgerChain } from '../server/trustLedger.ts';
import { createOfferTrustApp } from '../server.ts';
import type { AuditLogEntry } from '../src/types/index.ts';

test('Offer DNA Engine: SHA-256, PDF extraction, formatting variant, and salary modification detection', () => {
  const baseLines = [
    'OFFERTRUST NEXUS VERIFIED EMPLOYMENT OFFER',
    'Offer Code: OTN-2026-8841',
    'Company: Northstar Cloud Systems (Demo)',
    'Candidate: Aarav Mehta',
    'Designation: Staff Infrastructure Engineer',
    'Base Salary: $195,000 USD',
  ];

  const origPdf = buildSyntheticOfferPdfBuffer({
    title: 'Offer OTN-2026-8841',
    lines: baseLines,
    producer: 'OFFERTRUST HSM Signer',
    creationDate: '2026-11-04 09:14:22 UTC',
  });

  const copyPdf = Buffer.from(origPdf);
  assert.equal(computeSha256Hex(origPdf), computeSha256Hex(copyPdf), 'Exact duplicate must share SHA-256');

  const parsedOrig = extractPdfStructureAndText(origPdf, 'application/pdf');
  assert.equal(parsedOrig.isValidPdfHeader, true);
  assert.equal(parsedOrig.eofCount, 1);
  assert.equal(parsedOrig.hasIncrementalUpdates, false);
  assert.ok(parsedOrig.extractedText.includes('Base Salary: $195,000 USD'));

  // Formatting-only re-export
  const reformattedPdf = buildSyntheticOfferPdfBuffer({
    title: 'Offer OTN-2026-8841',
    lines: baseLines.map((l) => `  ${l}  `),
    producer: 'Browser Print-to-PDF',
    creationDate: '2026-11-10 12:00:00 UTC',
  });
  const parsedReformatted = extractPdfStructureAndText(reformattedPdf, 'application/pdf');
  assert.notEqual(
    computeSha256Hex(origPdf),
    computeSha256Hex(reformattedPdf),
    'Re-exported PDF has different raw SHA-256'
  );
  assert.equal(
    computeNormalizedTextHash(parsedOrig.extractedText),
    computeNormalizedTextHash(parsedReformatted.extractedText),
    'Normalized text hash must match across whitespace re-exports'
  );

  // Modified salary PDF with incremental update
  const editedPdf = buildSyntheticOfferPdfBuffer({
    title: 'Offer OTN-2026-8841',
    lines: baseLines.map((l) => l.replace('$195,000 USD', '$245,000 USD')),
    producer: 'Desktop PDF Editor',
    creationDate: '2026-11-04 09:14:22 UTC',
    modDate: '2026-11-18 14:00:00 UTC',
    extraIncrementalEditComment: 'Salary modified',
  });
  const parsedEdited = extractPdfStructureAndText(editedPdf, 'application/pdf');
  assert.equal(parsedEdited.eofCount, 2);
  assert.equal(parsedEdited.hasIncrementalUpdates, true);
  const sim = computeJaccardSimilarity(parsedOrig.extractedText, parsedEdited.extractedText);
  assert.ok(sim > 0.6 && sim < 1.0, `Expected partial similarity, got ${sim}`);
});

test('Ed25519 Trust Passport signatures verify valid payloads and reject altered salaries', () => {
  const keys = generateEd25519Keypair('northstar-cloud.demo', 'Northstar Cloud Systems (Demo)');
  const payload = buildCanonicalOfferPayload({
    offerCode: 'OTN-2026-8841',
    companyDomain: 'northstar-cloud.demo',
    candidateEmail: 'aarav.mehta@demo-mail.example',
    roleTitle: 'Staff Infrastructure Engineer',
    baseSalary: 195000,
    issuedDate: '2026-11-04',
    sha256Hash: 'abc123',
  });
  const sig = signCanonicalPayload(keys.privateKeyPem, payload);
  assert.equal(verifyCanonicalSignature(keys.publicKeyPem, payload, sig), true);

  const alteredPayload = buildCanonicalOfferPayload({
    offerCode: 'OTN-2026-8841',
    companyDomain: 'northstar-cloud.demo',
    candidateEmail: 'aarav.mehta@demo-mail.example',
    roleTitle: 'Staff Infrastructure Engineer',
    baseSalary: 245000,
    issuedDate: '2026-11-04',
    sha256Hash: 'abc123',
  });
  assert.equal(verifyCanonicalSignature(keys.publicKeyPem, alteredPayload, sig), false);
});

test('TrustLedger SHA-256 hash chain detects retroactive alteration', () => {
  const chain: AuditLogEntry[] = [];
  chain.push(
    createLedgerBlock(chain, {
      actor: 'System',
      actorRole: 'system',
      eventCategory: 'system',
      action: 'GENESIS',
      target: 'LEDGER',
      outcome: 'success',
    })
  );
  chain.push(
    createLedgerBlock(chain, {
      actor: 'Marcus Thorne',
      actorRole: 'company',
      eventCategory: 'issuance',
      action: 'OFFER_SIGNED',
      target: 'OTN-2026-8841',
      outcome: 'success',
    })
  );
  chain.push(
    createLedgerBlock(chain, {
      actor: 'Aarav Mehta',
      actorRole: 'candidate',
      eventCategory: 'consent',
      action: 'CONSENT_UPDATED',
      target: 'OTN-2026-8841',
      outcome: 'success',
    })
  );

  const intactRes = verifyLedgerChain(chain);
  assert.equal(intactRes.intact, true);
  assert.equal(intactRes.verifiedBlocks, 3);

  // Tamper with block 1
  chain[1] = { ...chain[1], target: 'OTN-2026-9999' };
  const brokenRes = verifyLedgerChain(chain);
  assert.equal(brokenRes.intact, false);
  assert.equal(brokenRes.brokenAtIndex, 1);
});

test('Backend SalaryShield enforces masking for HR without consent and Public Passport never leaks PII', () => {
  const db = resetStoreToSeed();
  const offer8841 = db.offers.find((o) => o.offerCode === 'OTN-2026-8841')!;
  const offer5492 = db.offers.find((o) => o.offerCode === 'OTN-2026-5492')!;

  const hrClaims = {
    userId: 'usr-hr-01',
    email: 'claire.vance@meridian-fintech.demo',
    name: 'Claire Vance',
    role: 'hr' as const,
    organization: 'Meridian FinTech Labs (Demo)',
    exp: Date.now() + 60000,
  };

  // OTN-2026-8841 has only a pending request -> must be redacted on backend!
  const shielded8841 = applySalaryShieldToOffer(offer8841, hrClaims, db);
  assert.equal(shielded8841.salaryRedacted, true);
  assert.equal(shielded8841.baseSalary, null);
  assert.equal(shielded8841.equityGrant, null);

  // OTN-2026-5492 has an active approved_full request -> visible
  const disclosed5492 = applySalaryShieldToOffer(offer5492, hrClaims, db);
  assert.equal(disclosed5492.salaryRedacted, false);
  assert.equal(disclosed5492.baseSalary, 245000);

  // Public QR Trust Passport must NEVER include candidate name/email or salary
  const passport = buildPublicPassport(offer8841, db);
  const serialized = JSON.stringify(passport);
  assert.equal(passport.signatureVerified, true);
  assert.equal(passport.issuerConfirmationStatus, 'verified');
  assert.ok(!serialized.includes('195000'));
  assert.ok(!serialized.includes('Aarav Mehta'));
  assert.ok(!serialized.includes('aarav.mehta@demo-mail.example'));
});

test('FraudGraph Intelligence produces NetworkX-compatible structure & Adversarial Lab Scenarios A-F execute cleanly', async () => {
  const db = resetStoreToSeed();
  const graph = buildFraudGraph(db.offers, db.fraudReports, db.documentTexts);
  assert.equal(graph.graph.schema, 'networkx-node-link-v1');
  assert.ok(graph.nodes.length >= 10);
  assert.ok(graph.links.length >= 10);
  assert.ok(graph.investigationLeads.length >= 1);

  for (const id of ['A', 'B', 'C', 'D', 'E', 'F'] as const) {
    const res = await runAdversarialScenario(id, db);
    assert.equal(res.scenarioId, id);
    assert.ok(res.processingSteps.length >= 3);
    assert.ok(res.passportTimeline.length === 7);
    assert.ok(res.cryptographicResults.sha256Hash.length === 64);
  }
});

test('HTTP API integration: Demo login, protected bootstrap, and Public QR Passport endpoint', async () => {
  const app = createOfferTrustApp();
  const server = app.listen(0);
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'hr' }),
    });
    assert.equal(loginRes.status, 200);
    const { token, user } = await loginRes.json();
    assert.equal(user.role, 'hr');
    assert.ok(typeof token === 'string' && token.includes('.'));

    const bootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(bootRes.status, 200);
    const boot = await bootRes.json();
    const ot8841 = boot.offers.find((o: any) => o.offerCode === 'OTN-2026-8841');
    assert.equal(ot8841.salaryRedacted, true);
    assert.equal(ot8841.baseSalary, null);

    const passRes = await fetch(`${baseUrl}/api/passport/OTP-2026-8841`);
    assert.equal(passRes.status, 200);
    const { passport } = await passRes.json();
    assert.equal(passport.offerCode, 'OTN-2026-8841');
    assert.equal(passport.signatureVerified, true);

    // Candidate can submit an appeal and revoke consent, logged on TrustLedger
    const candLogin = await fetch(`${baseUrl}/api/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'candidate' }),
    });
    const { token: candToken } = await candLogin.json();

    const appealRes = await fetch(`${baseUrl}/api/appeals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${candToken}`,
      },
      body: JSON.stringify({
        offerCode: 'OTN-2026-4118',
        reason: 'Requesting secondary issuer hash validation for updated PDF.',
      }),
    });
    assert.equal(appealRes.status, 201);

    const ledgerRes = await fetch(`${baseUrl}/api/trust-ledger/verify`);
    const ledgerData = await ledgerRes.json();
    assert.equal(ledgerData.verification.intact, true);

    // Reject self-registration with Administrator privileges (403 Forbidden)
    const adminRegRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Unauthorized Admin Attempt',
        email: 'unauth.admin@demo-mail.example',
        organization: 'External',
        role: 'admin',
        password: 'Password1',
      }),
    });
    assert.equal(adminRegRes.status, 403);

    // Password reset and resend verification endpoints respond cleanly
    const resetRes = await fetch(`${baseUrl}/api/auth/password-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'aarav.mehta@demo-mail.example' }),
    });
    assert.equal(resetRes.status, 200);
    const resetBody = await resetRes.json();
    assert.equal(resetBody.ok, true);
  } finally {
    resetStoreToSeed();
    server.close();
  }
});

test('Modules 1-5 End-to-End: Issuance, Verification (GREEN/RED), AI Fraud Detector, Duplicates, Reporting, Blacklist, Appeals, and SalaryShield', async () => {
  resetStoreToSeed();
  const app = createOfferTrustApp();
  const server = app.listen(0);
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const loginRole = async (role: 'candidate' | 'hr' | 'company' | 'admin') => {
    const res = await fetch(`${baseUrl}/api/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    assert.equal(res.status, 200);
    return (await res.json()) as { token: string; user: any };
  };

  try {
    const { token: companyToken } = await loginRole('company');
    const { token: candToken } = await loginRole('candidate');
    const { token: hrToken } = await loginRole('hr');
    const { token: adminToken } = await loginRole('admin');

    // -------------------------------------------------------------------------
    // Test 1: Company issues offer with CTC/Fixed/Variable/Joining/HR Email & verifies submission -> GREEN
    // -------------------------------------------------------------------------
    const issueRes = await fetch(`${baseUrl}/api/offers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${companyToken}`,
      },
      body: JSON.stringify({
        candidateName: 'Aarav Mehta',
        candidateEmail: 'aarav.mehta@demo-mail.example',
        roleTitle: 'Lead Platform Architect',
        department: 'Cloud Security',
        baseSalary: 200000,
        annualCtc: 240000,
        fixedSalary: 200000,
        variableSalary: 40000,
        joiningDate: '2027-03-01',
        hrEmail: 'hr@northstar-cloud.demo',
        expiryDate: '2027-08-01',
      }),
    });
    assert.equal(issueRes.status, 201);
    const issuedBody = await issueRes.json();
    const issuedOffer = issuedBody.offer;
    assert.ok(issuedOffer.offerCode.startsWith('OTN-2026-'));
    assert.equal(issuedOffer.annualCtc, 240000);
    assert.equal(issuedOffer.fixedSalary, 200000);
    assert.equal(issuedOffer.variableSalary, 40000);
    assert.equal(issuedOffer.issuerSigned, true);
    assert.equal(issuedBody.issuerVerification.badge, 'GREEN');

    // Candidate fetches issued offer and downloads authentic synthetic PDF
    const samplePdfRes = await fetch(`${baseUrl}/api/offers/${issuedOffer.offerCode}/sample-pdf`);
    assert.equal(samplePdfRes.status, 200);
    const samplePdfBuf = Buffer.from(await samplePdfRes.arrayBuffer());
    const samplePdfB64 = samplePdfBuf.toString('base64');

    // Company verifies candidate-submitted PDF -> GREEN - ISSUER VERIFIED & LOW risk
    const verifySubRes = await fetch(`${baseUrl}/api/company/verify-submission`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${companyToken}`,
      },
      body: JSON.stringify({
        fileName: `${issuedOffer.offerCode}.pdf`,
        mimeType: 'application/pdf',
        fileBase64: samplePdfB64,
        expectedOfferCode: issuedOffer.offerCode,
      }),
    });
    assert.equal(verifySubRes.status, 200);
    const { result: greenResult } = await verifySubRes.json();
    assert.equal(greenResult.issuerVerification.badge, 'GREEN');
    assert.equal(greenResult.issuerVerification.headline, 'ISSUER VERIFIED');
    assert.equal(greenResult.fraudDetector.riskLevel, 'LOW');
    assert.equal(greenResult.forensics.extractedFields.hrEmail, 'hr@northstar-cloud.demo');

    // -------------------------------------------------------------------------
    // Test 2: Modified PDF & Suspicious Offer -> RED + HIGH RISK
    // -------------------------------------------------------------------------
    const tamperedPdf = buildSyntheticOfferPdfBuffer({
      title: `Offer ${issuedOffer.offerCode}`,
      lines: [
        'OFFERTRUST NEXUS VERIFIED EMPLOYMENT OFFER (SYNTHETIC DEMO)',
        `Offer ID: ${issuedOffer.offerCode}`,
        `Company: ${issuedOffer.companyName}`,
        'Candidate: Aarav Mehta',
        'Designation: Lead Platform Architect',
        'Annual CTC: $310,000 USD',
        'Fixed Salary: $270,000 USD',
        'Variable Salary: $40,000 USD',
        'Base Salary: $270,000 USD',
        'Joining Date: 2027-03-01',
        'HR Email: hr@northstar-cloud.demo',
        `Issued Date: ${issuedOffer.issuedDate}`,
        'Expiry Date: 2027-08-01',
      ],
      producer: 'Desktop PDF Modifier v9',
      creationDate: '2026-11-04 09:14:22 UTC',
      modDate: '2026-11-20 18:45:00 UTC',
      extraIncrementalEditComment: 'Modified compensation figures',
    });

    const tamperedRes = await fetch(`${baseUrl}/api/company/verify-submission`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${companyToken}`,
      },
      body: JSON.stringify({
        fileName: 'Tampered_Lead_Offer.pdf',
        mimeType: 'application/pdf',
        fileBase64: tamperedPdf.toString('base64'),
        expectedOfferCode: issuedOffer.offerCode,
      }),
    });
    assert.equal(tamperedRes.status, 200);
    const { result: redResult } = await tamperedRes.json();
    assert.equal(redResult.issuerVerification.badge, 'RED');
    assert.equal(redResult.issuerVerification.headline, 'VERIFICATION FAILED');
    assert.ok(redResult.fraudDetector.fraudRiskScore >= 35);
    assert.notEqual(redResult.fraudDetector.riskLevel, 'LOW');

    // Suspicious preset (free Gmail HR + expired + incremental edit + unverified issuer) -> HIGH RISK
    const suspAnalyzeRes = await fetch(`${baseUrl}/api/verify/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presetMode: 'suspicious' }),
    });
    assert.equal(suspAnalyzeRes.status, 200);
    const { result: suspResult } = await suspAnalyzeRes.json();
    assert.equal(suspResult.fraudDetector.riskLevel, 'HIGH');
    assert.ok(suspResult.fraudDetector.fraudRiskScore >= 60);
    assert.ok(suspResult.fraudDetector.detectedIssues.length >= 2);
    // AI score or hash alone must NEVER mark an unverified offer Verified
    assert.notEqual(suspResult.issuerVerification.badge, 'GREEN');

    // -------------------------------------------------------------------------
    // Test 3: Duplicate Offer Intelligence (Exact Duplicate & Potential Duplicate)
    // -------------------------------------------------------------------------
    const exactDupRes = await fetch(`${baseUrl}/api/verify/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: `${issuedOffer.offerCode}.pdf`,
        mimeType: 'application/pdf',
        fileBase64: samplePdfB64,
      }),
    });
    assert.equal(exactDupRes.status, 200);
    const { result: exactDupBody } = await exactDupRes.json();
    assert.equal(exactDupBody.duplicateIntelligence.caseType, 'exact_duplicate');
    assert.equal(exactDupBody.duplicateIntelligence.headline, 'EXACT DUPLICATE DETECTED');
    assert.equal(exactDupBody.duplicateIntelligence.similarityPercentage, 100);

    // Reformatted PDF with extra spaces -> Potential Duplicate
    const reformattedDup = buildSyntheticOfferPdfBuffer({
      title: `Re-exported ${issuedOffer.offerCode}`,
      lines: [
        '  OFFERTRUST NEXUS VERIFIED EMPLOYMENT OFFER (SYNTHETIC DEMO)  ',
        `Offer ID: ${issuedOffer.offerCode}`,
        `Company: ${issuedOffer.companyName}`,
        'Candidate: Aarav Mehta',
        'Designation: Lead Platform Architect',
        'Annual CTC: $240,000 USD',
        'Fixed Salary: $200,000 USD',
        'Variable Salary: $40,000 USD',
        'Joining Date: 2027-03-01',
        'HR Email: hr@northstar-cloud.demo',
      ],
      producer: 'Chrome Print Preview',
      creationDate: '2026-11-22 10:00:00 UTC',
    });
    const potDupRes = await fetch(`${baseUrl}/api/verify/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'Reexported_Offer.pdf',
        mimeType: 'application/pdf',
        fileBase64: reformattedDup.toString('base64'),
      }),
    });
    assert.equal(potDupRes.status, 200);
    const { result: potDupBody } = await potDupRes.json();
    assert.equal(potDupBody.duplicateIntelligence.caseType, 'potential_duplicate');
    assert.equal(potDupBody.duplicateIntelligence.headline, 'POTENTIAL DUPLICATE DETECTED');

    // -------------------------------------------------------------------------
    // Test 4: Fraud Reporting, Follow-up Evidence Upload, Protected Download, & Admin Transitions
    // -------------------------------------------------------------------------
    const reportRes = await fetch(`${baseUrl}/api/fraud-reports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${candToken}`,
      },
      body: JSON.stringify({
        reportType: 'Fake HR representatives',
        claimedCompany: 'Phantom Onboarding Agency (Demo)',
        offerCode: 'OTN-2026-7777',
        description: 'Received recruitment letter from free Gmail account demanding fee.',
        evidenceFileName: 'phishing_offer.pdf',
        evidenceMimeType: 'application/pdf',
        evidenceBase64: tamperedPdf.toString('base64'),
      }),
    });
    assert.equal(reportRes.status, 201);
    const { fraudReport } = await reportRes.json();
    assert.ok(fraudReport.id.startsWith('FR-2026-'));
    assert.equal(fraudReport.status, 'submitted');
    assert.equal(fraudReport.evidenceAttachments.length, 1);

    const evId = fraudReport.evidenceAttachments[0].id;
    // Unauthorized HR user must get 403 on evidence download
    const unauthEvRes = await fetch(`${baseUrl}/api/evidence/${evId}`, {
      headers: { Authorization: `Bearer ${hrToken}` },
    });
    assert.equal(unauthEvRes.status, 403);

    // Admin & owner can access evidence
    const adminEvRes = await fetch(`${baseUrl}/api/evidence/${evId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminEvRes.status, 200);

    // Admin requests additional evidence
    const reqEvRes = await fetch(`${baseUrl}/api/admin/fraud-reports/${fraudReport.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        status: 'evidence_requested',
        investigatorNotes: 'Please provide screenshot of HR email headers.',
      }),
    });
    assert.equal(reqEvRes.status, 200);
    const reqEvBody = await reqEvRes.json();
    assert.equal(reqEvBody.fraudReport.status, 'evidence_requested');

    // Candidate uploads follow-up PNG evidence -> transitions back to under_investigation
    const pngStub = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
    const followUpRes = await fetch(`${baseUrl}/api/fraud-reports/${fraudReport.id}/evidence`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${candToken}`,
      },
      body: JSON.stringify({
        evidenceFileName: 'email_header.png',
        evidenceMimeType: 'image/png',
        evidenceBase64: pngStub,
      }),
    });
    assert.equal(followUpRes.status, 200);
    const followUpBody = await followUpRes.json();
    assert.equal(followUpBody.fraudReport.evidenceAttachments.length, 2);
    assert.equal(followUpBody.fraudReport.status, 'under_investigation');

    // Admin cannot blacklist BEFORE report is verified_fraud
    const preBlacklistRes = await fetch(`${baseUrl}/api/admin/blacklist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        entityName: 'Phantom Onboarding Agency (Demo)',
        entityType: 'company',
        fraudReportId: fraudReport.id,
        reason: 'Attempting to blacklist prior to human confirmation.',
      }),
    });
    assert.equal(preBlacklistRes.status, 400);

    // Admin confirms verified_fraud
    const verifyFraudRes = await fetch(`${baseUrl}/api/admin/fraud-reports/${fraudReport.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        status: 'verified_fraud',
        investigatorNotes: 'Confirmed spoofed domain and advance-fee fraud evidence.',
      }),
    });
    assert.equal(verifyFraudRes.status, 200);

    // -------------------------------------------------------------------------
    // Test 5: Blacklist Creation, Candidate/Org Appeal -> Auto-Cleared with Audit History
    // -------------------------------------------------------------------------
    const createBlRes = await fetch(`${baseUrl}/api/admin/blacklist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        entityName: 'Phantom Onboarding Agency (Demo)',
        entityType: 'company',
        organization: 'Phantom Onboarding Agency (Demo)',
        fraudReportId: fraudReport.id,
        reason: 'Verified fraudulent recruitment impersonation confirmed by investigator.',
        status: 'blacklisted',
      }),
    });
    assert.equal(createBlRes.status, 201);
    const { blacklistEntry } = await createBlRes.json();
    assert.equal(blacklistEntry.status, 'blacklisted');

    // Appellant submits appeal linked to blacklistId
    const submitAppealRes = await fetch(`${baseUrl}/api/appeals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${companyToken}`,
      },
      body: JSON.stringify({
        offerCode: 'OTN-2026-7777',
        fraudReportId: fraudReport.id,
        blacklistId: blacklistEntry.id,
        reason: 'Submitting notarized corporate registry proving domain hijacking was resolved.',
      }),
    });
    assert.equal(submitAppealRes.status, 201);
    const { appeal: createdAppeal } = await submitAppealRes.json();
    assert.equal(createdAppeal.status, 'appeal_submitted');

    // Admin approves appeal -> linked blacklist automatically becomes 'cleared' while retaining history
    const approveAppealRes = await fetch(`${baseUrl}/api/admin/appeals/${createdAppeal.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        status: 'appeal_approved',
        resolutionNote: 'Domain ownership remediated; clearing blacklist status.',
      }),
    });
    assert.equal(approveAppealRes.status, 200);

    const adminBootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const adminBoot = await adminBootRes.json();
    const updatedBl = adminBoot.blacklist.find((b: any) => b.id === blacklistEntry.id);
    assert.equal(updatedBl.status, 'cleared');
    assert.ok(updatedBl.decisionHistory.length >= 3);
    assert.equal(updatedBl.decisionHistory[0].status, 'blacklisted');
    assert.equal(updatedBl.decisionHistory[updatedBl.decisionHistory.length - 1].status, 'cleared');

    // -------------------------------------------------------------------------
    // Test 6: SalaryShield masks CTC / Fixed / Variable for HR until Candidate approves
    // -------------------------------------------------------------------------
    const hrLookupBefore = await fetch(`${baseUrl}/api/hr/lookup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hrToken}`,
      },
      body: JSON.stringify({ query: issuedOffer.offerCode }),
    });
    assert.equal(hrLookupBefore.status, 200);
    const beforeData = await hrLookupBefore.json();
    assert.equal(beforeData.offer.salaryRedacted, true);
    assert.equal(beforeData.offer.baseSalary, null);
    assert.equal(beforeData.offer.annualCtc, null);
    assert.equal(beforeData.offer.fixedSalary, null);
    assert.equal(beforeData.offer.variableSalary, null);

    // HR requests access, candidate approves_full
    const reqSalaryRes = await fetch(`${baseUrl}/api/access-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hrToken}`,
      },
      body: JSON.stringify({
        offerCode: issuedOffer.offerCode,
        purpose: 'Final compensation alignment verification',
      }),
    });
    assert.equal(reqSalaryRes.status, 201);
    const { accessRequest } = await reqSalaryRes.json();

    const approveSalaryRes = await fetch(`${baseUrl}/api/access-requests/${accessRequest.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${candToken}`,
      },
      body: JSON.stringify({ status: 'approved_full' }),
    });
    assert.equal(approveSalaryRes.status, 200);

    const hrLookupAfter = await fetch(`${baseUrl}/api/hr/lookup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hrToken}`,
      },
      body: JSON.stringify({ query: issuedOffer.offerCode }),
    });
    assert.equal(hrLookupAfter.status, 200);
    const afterData = await hrLookupAfter.json();
    assert.equal(afterData.offer.salaryRedacted, false);
    assert.equal(afterData.offer.annualCtc, 240000);
    assert.equal(afterData.offer.fixedSalary, 200000);
    assert.equal(afterData.offer.variableSalary, 40000);
  } finally {
    resetStoreToSeed();
    server.close();
  }
});


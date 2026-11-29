import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  hashPasswordScrypt,
  issueBearerToken,
  optionalAuth,
  requireAuth,
  requireRole,
  verifyPasswordScrypt,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  buildCanonicalOfferPayload,
  buildSyntheticOfferPdfBuffer,
  computeNormalizedTextHash,
  computeSha256Hex,
  computeSimhash64,
  generateEd25519Keypair,
  signCanonicalPayload,
} from './server/cryptoEngine.ts';
import { buildFraudGraph } from './server/fraudGraph.ts';
import {
  analyzeUploadedDocument,
  applySalaryShieldToOffer,
  buildPublicPassport,
  computeDuplicateOfferIntelligence,
  computeIssuerDigitalVerification,
  runAdversarialScenario,
} from './server/offerEngine.ts';
import {
  extractOfferFieldsDeterministic,
  extractPdfStructureAndText,
} from './server/pdfForensics.ts';
import { getStore, resetStoreToSeed, saveStore, type OfferTrustDatabaseState } from './server/persistence.ts';
import { createLedgerBlock, verifyLedgerChain } from './server/trustLedger.ts';
import type {
  AccessRequestStatus,
  AppealStatus,
  BlacklistEntityType,
  BlacklistStatus,
  EvidenceAttachment,
  FraudReportStatus,
  OfferRecord,
  PlatformNotification,
  UserAccount,
  UserRole,
} from './src/types/index.ts';

function sanitizeUser(u: UserAccount): UserAccount {
  const { id, name, email, role, organization, title, avatarUrl, accountStatus, joinedDate, isDemo } =
    u;
  return { id, name, email, role, organization, title, avatarUrl, accountStatus, joinedDate, isDemo };
}

function nowUtcString(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function pushNotification(
  db: OfferTrustDatabaseState,
  input: Omit<PlatformNotification, 'id' | 'createdAt' | 'read'>
) {
  db.notifications.unshift({
    id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    createdAt: nowUtcString().slice(0, 16) + ' UTC',
    read: false,
    ...input,
  });
  if (db.notifications.length > 60) {
    db.notifications = db.notifications.slice(0, 60);
  }
}

function validateAndDecodeBase64File(options: {
  fileBase64: unknown;
  fileName: unknown;
  mimeType: unknown;
  allowedMimes: string[];
  maxBytes: number;
}): { ok: true; buffer: Buffer; fileName: string; mimeType: string } | { ok: false; error: string } {
  if (!options.fileBase64 || typeof options.fileBase64 !== 'string') {
    return { ok: false, error: 'Missing file payload.' };
  }
  const mime = String(options.mimeType ?? 'application/pdf').trim().toLowerCase();
  if (!options.allowedMimes.includes(mime)) {
    return {
      ok: false,
      error: `Unsupported file type "${mime}". Allowed types: ${options.allowedMimes.join(', ')}.`,
    };
  }
  const cleanB64 = options.fileBase64.includes(',')
    ? options.fileBase64.split(',').pop() ?? ''
    : options.fileBase64;
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0 || buf.length > options.maxBytes) {
    return {
      ok: false,
      error: `File size must be between 1 byte and ${Math.round(options.maxBytes / (1024 * 1024))} MB.`,
    };
  }
  const resolvedName = String(options.fileName ?? 'attachment').trim().slice(0, 160) || 'attachment';
  return { ok: true, buffer: buf, fileName: resolvedName, mimeType: mime };
}

export function createOfferTrustApp() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  // Health & Infrastructure Capabilities
  app.get('/api/health', (_req, res) => {
    const db = getStore();
    res.json({
      ok: true,
      storageMode: db.storageMode,
      postgresConfigured: db.postgresConfigured,
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
      ledgerIntegrity: verifyLedgerChain(db.trustLedger),
    });
  });

  // ---------------------------------------------------------------------------
  // Authentication & Session Endpoints
  // ---------------------------------------------------------------------------
  app.post('/api/auth/demo-login', (req, res) => {
    const role = String(req.body?.role ?? 'candidate') as UserRole;
    if (!['candidate', 'hr', 'company', 'admin'].includes(role)) {
      res.status(400).json({ error: 'Invalid demo role requested.' });
      return;
    }

    const db = getStore();
    const matched =
      db.users.find((u) => u.role === role && u.accountStatus === 'active') ?? db.users[0];
    const cleanUser = sanitizeUser(matched);
    const token = issueBearerToken(cleanUser);

    const block = createLedgerBlock(db.trustLedger, {
      actor: cleanUser.name,
      actorRole: cleanUser.role,
      eventCategory: 'system',
      action: 'DEMO_SESSION_STARTED',
      target: cleanUser.role.toUpperCase(),
      outcome: 'success',
      details: `Authenticated synthetic demo session as ${cleanUser.email}.`,
    });
    db.trustLedger.push(block);
    saveStore(db);

    res.json({ user: cleanUser, token });
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, email, organization, role, password } = req.body ?? {};
    const trimmedName = String(name ?? '').trim();
    const trimmedEmail = String(email ?? '').trim().toLowerCase();
    const trimmedOrg = String(organization ?? '').trim();
    const validRole = String(role ?? 'candidate') as UserRole;
    const rawPass = String(password ?? '');

    if (trimmedName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      res.status(400).json({ error: 'Valid full name and email address are required.' });
      return;
    }
    if (validRole === 'admin') {
      res.status(403).json({
        error: 'Self-registration with Administrator privileges is strictly prohibited.',
      });
      return;
    }
    if (!['candidate', 'hr', 'company'].includes(validRole)) {
      res.status(400).json({ error: 'Invalid role selected. Allowed roles: candidate, hr, company.' });
      return;
    }
    if (rawPass.length < 8 || !/\d/.test(rawPass)) {
      res.status(400).json({ error: 'Password must be at least 8 characters and include 1 number.' });
      return;
    }

    const db = getStore();
    if (db.users.some((u) => u.email.toLowerCase() === trimmedEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const avatarByRole: Record<UserRole, string> = {
      candidate: '/src/assets/images/avatar_candidate_1795933221154.jpg',
      hr: '/src/assets/images/avatar_hr_1795933221484.jpg',
      company: '/src/assets/images/avatar_candidate_1795933221154.jpg',
      admin: '/src/assets/images/avatar_admin_1795933221621.jpg',
    };

    const newUser = {
      id: `usr-${Date.now()}`,
      name: trimmedName,
      email: trimmedEmail,
      role: validRole,
      organization:
        trimmedOrg || (validRole === 'candidate' ? 'Independent Candidate' : 'Registered Organization'),
      title:
        validRole === 'candidate'
          ? 'Verified Candidate'
          : validRole === 'hr'
          ? 'HR Verification Specialist'
          : 'Issuing Authority',
      avatarUrl: avatarByRole[validRole],
      accountStatus: 'active' as const,
      joinedDate: new Date().toISOString().slice(0, 10),
      isDemo: false,
      passwordHash: hashPasswordScrypt(rawPass),
    };

    db.users.unshift(newUser);
    const cleanUser = sanitizeUser(newUser);
    const token = issueBearerToken(cleanUser);

    db.trustLedger.push(
      createLedgerBlock(db.trustLedger, {
        actor: cleanUser.name,
        actorRole: cleanUser.role,
        eventCategory: 'system',
        action: 'ACCOUNT_REGISTERED',
        target: `${cleanUser.email} (${cleanUser.role})`,
        outcome: 'success',
        details: 'Registered new user account with scrypt password digest.',
      })
    );
    saveStore(db);

    res.status(201).json({
      user: cleanUser,
      token,
      emailVerificationRequired: true,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const role = String(req.body?.role ?? 'candidate') as UserRole;
    const password = String(req.body?.password ?? '');

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const db = getStore();
    const existing = db.users.find(
      (u) => u.email.toLowerCase() === email && u.role === role
    );

    if (existing) {
      if (existing.accountStatus === 'suspended') {
        res.status(403).json({ error: 'This account is suspended by platform governance.' });
        return;
      }
      if (existing.passwordHash) {
        const ok = verifyPasswordScrypt(password, existing.passwordHash);
        if (!ok) {
          res.status(401).json({ error: 'Invalid email or password.' });
          return;
        }
      }
      const cleanUser = sanitizeUser(existing);
      const token = issueBearerToken(cleanUser);
      db.trustLedger.push(
        createLedgerBlock(db.trustLedger, {
          actor: cleanUser.name,
          actorRole: cleanUser.role,
          eventCategory: 'system',
          action: 'USER_SIGNED_IN',
          target: cleanUser.email,
          outcome: 'success',
        })
      );
      saveStore(db);
      res.json({ user: cleanUser, token });
      return;
    }

    res.status(401).json({
      error: 'Account not found for that email and role. Please register or use a synthetic demo persona.',
    });
  });

  app.post('/api/auth/logout', optionalAuth, (req: AuthenticatedRequest, res) => {
    if (req.authUser) {
      const db = getStore();
      db.trustLedger.push(
        createLedgerBlock(db.trustLedger, {
          actor: req.authUser.name,
          actorRole: req.authUser.role,
          eventCategory: 'system',
          action: 'USER_SIGNED_OUT',
          target: req.authUser.email,
          outcome: 'success',
        })
      );
      saveStore(db);
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/password-reset', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const db = getStore();
    const matched = db.users.find((u) => u.email.toLowerCase() === email);
    if (matched) {
      db.trustLedger.push(
        createLedgerBlock(db.trustLedger, {
          actor: matched.name,
          actorRole: matched.role,
          eventCategory: 'system',
          action: 'PASSWORD_RESET_REQUESTED',
          target: email,
          outcome: 'success',
          details: 'Password recovery flow initiated (no-enumeration response returned).',
        })
      );
      saveStore(db);
    }
    res.json({
      ok: true,
      message: 'If an account matches that email, password recovery instructions have been dispatched.',
    });
  });

  app.post('/api/auth/resend-verification', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    res.json({
      ok: true,
      message: 'Verification email dispatch requested.',
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const found = db.users.find((u) => u.id === req.authUser?.userId);
    if (!found) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: sanitizeUser(found) });
  });

  // ---------------------------------------------------------------------------
  // Bootstrap & Workspace State (with Backend SalaryShield Enforcement)
  // ---------------------------------------------------------------------------
  app.get('/api/bootstrap', optionalAuth, (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const shieldedOffers = db.offers.map((o) => applySalaryShieldToOffer(o, req.authUser, db));
    const userEmail = req.authUser?.email.toLowerCase() ?? 'aarav.mehta@demo-mail.example';
    const privacySettings = db.privacySettingsByEmail[userEmail] ?? {
      maskBaseSalaryByDefault: true,
      maskEquityAndBonus: true,
      requireExplicitConsent: true,
      autoExpireAccessHours: 72,
      notifyOnHashLookup: true,
    };

    const isPrivileged = Boolean(req.authUser);
    const isAdmin = req.authUser?.role === 'admin';

    const scopedBlacklist = isAdmin
      ? db.blacklist
      : isPrivileged
      ? db.blacklist.map((b) => ({
          ...b,
          // Protect confidential candidate PII from non-admin views
          entityName:
            b.entityType === 'candidate' &&
            b.entityName.toLowerCase() !== req.authUser!.name.toLowerCase()
              ? `${b.entityName.slice(0, 2)}*** (Identity Protected)`
              : b.entityName,
        }))
      : [];

    const scopedNotifications = req.authUser
      ? db.notifications.filter((n) => {
          const roleOk = n.recipientRole === 'all' || n.recipientRole === req.authUser!.role;
          const emailOk =
            !n.recipientEmail ||
            n.recipientEmail.toLowerCase() === req.authUser!.email.toLowerCase();
          return roleOk && emailOk;
        })
      : [];

    res.json({
      storageMode: db.storageMode,
      postgresConfigured: db.postgresConfigured,
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
      users: db.users.map(sanitizeUser),
      offers: shieldedOffers,
      privacySettings,
      accessRequests: isPrivileged ? db.accessRequests : [],
      verificationHistory: isPrivileged ? db.verificationHistory : [],
      companyVerifications: db.companyVerifications,
      fraudReports: isPrivileged ? db.fraudReports : [],
      blacklist: scopedBlacklist,
      appeals: isPrivileged ? db.appeals : [],
      duplicateAlerts: isPrivileged ? db.duplicateAlerts : [],
      notifications: scopedNotifications,
      auditLogs: [...db.trustLedger].sort((a, b) => b.index - a.index),
      ledgerVerification: verifyLedgerChain(db.trustLedger),
      fraudGraph: buildFraudGraph(shieldedOffers, db.fraudReports, db.documentTexts),
    });
  });

  // ---------------------------------------------------------------------------
  // Public QR Trust Passport (NEVER exposes candidate PII or salary!)
  // ---------------------------------------------------------------------------
  app.get('/api/passport/:passportId', (req, res) => {
    const db = getStore();
    const q = req.params.passportId.trim().toLowerCase();
    const offer = db.offers.find(
      (o) => o.passportId.toLowerCase() === q || o.offerCode.toLowerCase() === q
    );
    if (!offer) {
      res.status(404).json({ error: 'Trust Passport ID not found in verification registry.' });
      return;
    }
    res.json({ passport: buildPublicPassport(offer, db) });
  });

  // Download real synthetic PDF for testing Offer Verifier
  app.get('/api/offers/:offerCode/sample-pdf', (req, res) => {
    const db = getStore();
    const variant = req.query.variant === 'tampered' ? '-TAMPERED' : '';
    const key = `${req.params.offerCode.toUpperCase()}${variant}`;
    const b64 = db.syntheticOfferPdfs[key];
    if (!b64) {
      res.status(404).json({ error: 'Synthetic PDF artifact not found.' });
      return;
    }
    const buf = Buffer.from(b64, 'base64');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${key}_synthetic.pdf"`);
    res.send(buf);
  });

  // ---------------------------------------------------------------------------
  // Offer DNA + OfferForensics AI Verification Endpoint
  // ---------------------------------------------------------------------------
  app.post('/api/verify/analyze', optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { fileName, mimeType, fileBase64, presetMode, expectedOfferCode } = req.body ?? {};
      const db = getStore();

      let buf: Buffer;
      let resolvedName = String(fileName ?? 'document.pdf');
      let resolvedMime = String(mimeType ?? 'application/pdf');
      let targetOfferCode = expectedOfferCode ? String(expectedOfferCode) : undefined;

      if (presetMode === 'authentic') {
        const off = db.offers.find((o) => o.offerCode === 'OTN-2026-8841') ?? db.offers[0];
        buf = Buffer.from(db.syntheticOfferPdfs[off.offerCode], 'base64');
        resolvedName = off.fileName;
        resolvedMime = 'application/pdf';
        targetOfferCode = off.offerCode;
      } else if (presetMode === 'tampered') {
        const off = db.offers.find((o) => o.offerCode === 'OTN-2026-4118') ?? db.offers[4];
        buf = Buffer.from(
          db.syntheticOfferPdfs[`${off.offerCode}-TAMPERED`] ?? db.syntheticOfferPdfs[off.offerCode],
          'base64'
        );
        resolvedName = 'Meridian_Offer_Edited_v3.pdf';
        resolvedMime = 'application/pdf';
        targetOfferCode = off.offerCode;
      } else if (presetMode === 'suspicious') {
        const suspText = [
          'OFFERTRUST NEXUS SUSPICIOUS TEST OFFER (SYNTHETIC)',
          'Offer ID: OTN-2026-9012',
          'Company: Nimbus Fake Holdings (Unregistered)',
          'Candidate: Aarav Mehta',
          'Designation: Principal AI Architect',
          'Annual CTC: $320,000 USD',
          'Fixed Salary: $180,000 USD',
          'Variable Salary: $40,000 USD',
          'Joining Date: 2026-12-01',
          'HR Email: hr-nimbus-onboarding@gmail.com',
          'Issued Date: 2025-09-01',
          'Expiry Date: 2025-10-01',
        ].join('\n');
        buf = buildSyntheticOfferPdfBuffer({
          title: 'Suspicious Unverified Offer',
          lines: suspText.split('\n'),
          producer: 'FreeWeb PDF Rewriter 1.0',
          creationDate: '2025-09-01 09:00:00 UTC',
          modDate: '2025-10-18 22:14:00 UTC',
          extraIncrementalEditComment: 'Post-creation alteration indicator',
        });
        resolvedName = 'Nimbus_HighRisk_Suspicious_Offer.pdf';
        resolvedMime = 'application/pdf';
      } else if (presetMode === 'unregistered') {
        const unregText = [
          'OFFERTRUST NEXUS UNREGISTERED SAMPLE OFFER',
          'Offer ID: OTN-2026-9999',
          'Company: Quantum Horizon AI (Demo)',
          'Candidate: Taylor Reed',
          'Designation: Staff Research Engineer',
          'Annual CTC: $225,000 USD',
          'Fixed Salary: $205,000 USD',
          'Variable Salary: $20,000 USD',
          'Joining Date: 2027-02-01',
          'HR Email: talent@quantum-horizon.demo',
          `Issued Date: ${new Date().toISOString().slice(0, 10)}`,
          'Expiry Date: 2027-12-31',
        ].join('\n');
        buf = buildSyntheticOfferPdfBuffer({
          title: 'Unregistered Sample Offer',
          lines: unregText.split('\n'),
          producer: 'External Generic PDF Writer',
          creationDate: nowUtcString(),
        });
        resolvedName = 'Unknown_Startup_Offer_Draft.pdf';
        resolvedMime = 'application/pdf';
      } else {
        const validated = validateAndDecodeBase64File({
          fileBase64,
          fileName: resolvedName,
          mimeType: resolvedMime,
          allowedMimes: ['application/pdf', 'image/png', 'image/jpeg', 'text/plain'],
          maxBytes: 10 * 1024 * 1024,
        });
        if (!validated.ok) {
          res.status(400).json({ error: validated.error });
          return;
        }
        buf = validated.buffer;
        resolvedName = validated.fileName;
        resolvedMime = validated.mimeType;
      }

      const result = await analyzeUploadedDocument(
        {
          fileName: resolvedName,
          mimeType: resolvedMime,
          fileBuffer: buf,
          expectedOfferCode: targetOfferCode,
          actorName: req.authUser?.name ?? 'Public Verifier',
        },
        db
      );

      db.trustLedger.push(
        createLedgerBlock(db.trustLedger, {
          actor: req.authUser?.name ?? 'Public Verifier',
          actorRole: req.authUser?.role ?? 'system',
          eventCategory: 'verification',
          action: 'OFFER_DNA_FORENSICS_EXECUTED',
          target: `${resolvedName} (${result.status})`,
          outcome: result.status === 'verified' ? 'success' : 'warning',
          details: `SHA-256 ${result.sha256Hash.slice(0, 16)}... | Match: ${result.dnaComparison.matchType}`,
        })
      );
      saveStore(db);

      res.json({ result });
    } catch (err: any) {
      console.error('Verification error:', err);
      res.status(500).json({ error: err?.message || 'Failed to analyze document.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Offers CRUD, Versioning & Ed25519 Signing
  // ---------------------------------------------------------------------------
  app.post(
    '/api/offers',
    requireAuth,
    requireRole('candidate', 'company'),
    (req: AuthenticatedRequest, res) => {
      const db = getStore();
      const user = req.authUser!;
      const {
        candidateName,
        candidateEmail,
        companyName,
        roleTitle,
        department,
        baseSalary,
        annualCtc,
        fixedSalary,
        variableSalary,
        joiningDate,
        hrEmail,
        equityGrant,
        expiryDate,
        fileName,
        fileBase64,
        mimeType,
      } = req.body ?? {};

      const numericFixed = Number(fixedSalary ?? baseSalary);
      const numericVar = variableSalary !== undefined && variableSalary !== '' ? Number(variableSalary) : 0;
      const numericCtc =
        annualCtc !== undefined && annualCtc !== '' ? Number(annualCtc) : numericFixed + numericVar;

      if (!roleTitle || String(roleTitle).trim().length < 2 || !numericFixed || numericFixed < 1000) {
        res.status(400).json({ error: 'Valid role title and fixed/base annual salary are required.' });
        return;
      }

      const isCompanyIssuance = user.role === 'company';
      const resolvedCompany = isCompanyIssuance
        ? user.organization
        : `${String(companyName ?? 'Demo Employer').trim()}${
            String(companyName ?? '').includes('(Demo)') ? '' : ' (Demo)'
          }`;
      const resolvedDomain = isCompanyIssuance
        ? Object.keys(db.companyKeys).find(
            (d) => db.companyKeys[d].companyName.toLowerCase() === resolvedCompany.toLowerCase()
          ) ?? 'northstar-cloud.demo'
        : `${resolvedCompany.toLowerCase().replace(/[^a-z0-9]/g, '')}.demo`;

      const code = `OTN-2026-${Math.floor(1000 + Math.random() * 9000)}`;
      const passportId = code.replace('OTN-', 'OTP-');
      const resolvedCandName = isCompanyIssuance ? String(candidateName ?? '').trim() : user.name;
      const resolvedCandEmail = isCompanyIssuance
        ? String(candidateEmail ?? '').trim().toLowerCase()
        : user.email;

      if (!resolvedCandName || !resolvedCandEmail.includes('@')) {
        res.status(400).json({ error: 'Valid candidate name and email are required.' });
        return;
      }

      const issuedDate = new Date().toISOString().slice(0, 10);
      const resolvedExpiry = String(expiryDate || '2027-12-31');
      const resolvedJoining = String(joiningDate || '2027-01-15');
      const resolvedHrEmail = String(
        hrEmail || (isCompanyIssuance ? user.email : `people@${resolvedDomain}`)
      )
        .trim()
        .toLowerCase();
      const resolvedEquity = String(equityGrant ?? '10,000 RSUs / 4-yr vest').trim();

      const textContent = [
        'OFFERTRUST NEXUS VERIFIED EMPLOYMENT OFFER (SYNTHETIC DEMO)',
        `Offer ID: ${code}`,
        `Company: ${resolvedCompany}`,
        `Candidate: ${resolvedCandName}`,
        `Designation: ${String(roleTitle).trim()}`,
        `Department: ${String(department ?? 'Engineering').trim()}`,
        `Annual CTC: $${numericCtc.toLocaleString()} USD`,
        `Fixed Salary: $${numericFixed.toLocaleString()} USD`,
        `Variable Salary: $${numericVar.toLocaleString()} USD`,
        `Base Salary: $${numericFixed.toLocaleString()} USD`,
        `Equity Grant: ${resolvedEquity}`,
        `Joining Date: ${resolvedJoining}`,
        `HR Email: ${resolvedHrEmail}`,
        `Issued Date: ${issuedDate}`,
        `Expiry Date: ${resolvedExpiry}`,
      ].join('\n');

      let pdfBuf: Buffer;
      let parsedText = textContent;
      let resolvedFileName = String(
        fileName ?? `${resolvedCompany.replace(/\s+/g, '_')}_${code}.pdf`
      );
      let parsedPdfStructure = extractPdfStructureAndText(Buffer.from(textContent, 'utf8'), 'text/plain');

      if (fileBase64 && typeof fileBase64 === 'string') {
        const validated = validateAndDecodeBase64File({
          fileBase64,
          fileName: resolvedFileName,
          mimeType: mimeType ?? 'application/pdf',
          allowedMimes: ['application/pdf'],
          maxBytes: 10 * 1024 * 1024,
        });
        if (!validated.ok) {
          res.status(400).json({ error: validated.error });
          return;
        }
        pdfBuf = validated.buffer;
        resolvedFileName = validated.fileName;
        parsedPdfStructure = extractPdfStructureAndText(pdfBuf, 'application/pdf');
        if (parsedPdfStructure.extractedText.length > 15) {
          parsedText = parsedPdfStructure.extractedText;
        }
      } else {
        pdfBuf = buildSyntheticOfferPdfBuffer({
          title: `Offer ${code} - ${resolvedCompany}`,
          lines: textContent.split('\n'),
          producer: isCompanyIssuance
            ? 'OFFERTRUST HSM PDF Signer v2.1 (Synthetic)'
            : 'Candidate Uploaded Document',
          creationDate: nowUtcString(),
        });
        parsedPdfStructure = extractPdfStructureAndText(pdfBuf, 'application/pdf');
      }

      const sha256Hash = computeSha256Hex(pdfBuf);
      const normalizedTextHash = computeNormalizedTextHash(parsedText);
      const simhash64 = computeSimhash64(parsedText);
      const now = nowUtcString();

      // Run Duplicate Offer Intelligence BEFORE inserting newOffer
      const extractedFields = extractOfferFieldsDeterministic(parsedText);
      const duplicateIntelligence = computeDuplicateOfferIntelligence(
        {
          sha256Hash,
          normalizedTextHash,
          simhash64,
          extractedText: parsedText,
          extractedFields: {
            ...extractedFields,
            companyName: extractedFields.companyName ?? resolvedCompany,
            candidateName: extractedFields.candidateName ?? resolvedCandName,
            designation: extractedFields.designation ?? String(roleTitle).trim(),
            baseSalaryNumeric: extractedFields.baseSalaryNumeric ?? numericFixed,
          },
          submittedTimestamp: now,
          submittedOfferId: code,
        },
        db
      );

      const duplicateOffer = db.offers.find((o) => o.sha256Hash === sha256Hash);

      if (duplicateIntelligence.caseType !== 'no_duplicate') {
        db.duplicateAlerts.unshift({
          id: `dup-${Date.now()}`,
          caseType: duplicateIntelligence.caseType,
          headline: duplicateIntelligence.headline,
          originalOfferId: duplicateIntelligence.originalOfferId ?? 'EXISTING',
          duplicateOfferId: code,
          companyName: resolvedCompany,
          candidateName: resolvedCandName,
          similarityPercentage: duplicateIntelligence.similarityPercentage,
          matchingFingerprint:
            duplicateIntelligence.matchingFingerprint?.slice(0, 24) + '...' ||
            sha256Hash.slice(0, 24) + '...',
          detectedAt: now.slice(0, 16) + ' UTC',
          differencesDetected: duplicateIntelligence.differencesDetected,
          advisoryNote: duplicateIntelligence.advisoryNote,
        });
      }

      let ed25519Signature: string | null = null;
      let signingKeyFingerprint: string | null = null;
      if (isCompanyIssuance) {
        if (!db.companyKeys[resolvedDomain]) {
          db.companyKeys[resolvedDomain] = generateEd25519Keypair(resolvedDomain, resolvedCompany);
        }
        const keyRec = db.companyKeys[resolvedDomain];
        const canonical = buildCanonicalOfferPayload({
          offerCode: code,
          companyDomain: resolvedDomain,
          candidateEmail: resolvedCandEmail,
          roleTitle: String(roleTitle).trim(),
          baseSalary: numericFixed,
          issuedDate,
          sha256Hash,
        });
        ed25519Signature = signCanonicalPayload(keyRec.privateKeyPem, canonical);
        signingKeyFingerprint = keyRec.keyFingerprint;
      }

      const ledgerBlock = createLedgerBlock(db.trustLedger, {
        actor: user.name,
        actorRole: user.role,
        eventCategory: 'issuance',
        action: isCompanyIssuance ? 'OFFER_ISSUED_AND_SIGNED' : 'CANDIDATE_OFFER_ANCHORED',
        target: code,
        outcome: 'success',
        details: duplicateOffer
          ? `Exact SHA-256 duplicate of ${duplicateOffer.offerCode} flagged for review during anchor.`
          : `Anchored SHA-256 ${sha256Hash.slice(0, 16)}...`,
      });
      db.trustLedger.push(ledgerBlock);

      const newOffer: OfferRecord = {
        id: `off-${Date.now()}`,
        offerCode: code,
        passportId,
        candidateName: resolvedCandName,
        candidateEmail: resolvedCandEmail,
        companyName: resolvedCompany,
        companyDomain: resolvedDomain,
        roleTitle: String(roleTitle).trim(),
        department: String(department ?? 'Engineering').trim(),
        baseSalary: numericFixed,
        annualCtc: numericCtc,
        fixedSalary: numericFixed,
        variableSalary: numericVar,
        joiningDate: resolvedJoining,
        hrEmail: resolvedHrEmail,
        attestedBy: isCompanyIssuance ? user.name : undefined,
        attestedAt: isCompanyIssuance ? now : undefined,
        equityGrant: resolvedEquity,
        signingBonus: isCompanyIssuance ? numericVar || 15000 : numericVar,
        currency: 'USD',
        issuedDate,
        expiryDate: resolvedExpiry,
        status: isCompanyIssuance ? 'verified' : 'pending',
        issuerConfirmationStatus: isCompanyIssuance ? 'verified' : 'pending',
        sha256Hash,
        normalizedTextHash,
        simhash64,
        ed25519Signature,
        signingKeyFingerprint,
        signatureVerified: Boolean(ed25519Signature),
        riskScore: isCompanyIssuance ? 2 : 24,
        issuerSigned: isCompanyIssuance,
        fileName: resolvedFileName,
        fileSizeBytes: pdfBuf.length,
        explanationNotes: duplicateOffer
          ? [
              `Exact SHA-256 duplicate of existing offer ${duplicateOffer.offerCode} detected by Duplicate Offer Intelligence.`,
              'Flagged for deduplication review (duplicate uploads do not automatically imply fraud).',
            ]
          : isCompanyIssuance
          ? [
              `Cryptographically signed with Ed25519 key ${signingKeyFingerprint}.`,
              `Anchored to TrustLedger block #${ledgerBlock.index} (${ledgerBlock.recordHash.slice(0, 12)}...).`,
            ]
          : [
              'SHA-256 fingerprint computed and anchored in Candidate Vault.',
              'Issuer confirmation pending employer Ed25519 counter-signature.',
            ],
        versions: [
          {
            version: 1,
            label: isCompanyIssuance ? 'Original Signed Issuance' : 'Candidate Uploaded Anchor',
            fileName: resolvedFileName,
            fileSizeBytes: pdfBuf.length,
            sha256Hash,
            normalizedTextHash,
            simhash64,
            pdfProducer: parsedPdfStructure.producer || (isCompanyIssuance ? 'OFFERTRUST HSM PDF Signer v2.1' : 'Candidate Upload'),
            eofCount: parsedPdfStructure.eofCount || 1,
            uploadedAt: now,
            uploadedBy: user.name,
            similarityToV1: 1,
            diffSummary: ['Initial canonical document version anchored.'],
            extractedPreview: parsedText,
          },
        ],
        lifecycleTimeline: [
          {
            stage: 'Created',
            status: 'completed',
            timestamp: now,
            eventId: `EVT-${code}-01`,
            ledgerRef: ledgerBlock.recordHash.slice(0, 16),
            actor: user.name,
            summary: `Offer record ${code} created.`,
          },
          {
            stage: 'Issued',
            status: 'completed',
            timestamp: now,
            eventId: `EVT-${code}-02`,
            ledgerRef: ledgerBlock.recordHash.slice(0, 16),
            actor: resolvedCompany,
            summary: `Registered under ${resolvedDomain}.`,
          },
          {
            stage: 'Signed',
            status: isCompanyIssuance ? 'completed' : 'pending',
            timestamp: isCompanyIssuance ? now : null,
            eventId: isCompanyIssuance ? `EVT-${code}-03` : null,
            ledgerRef: signingKeyFingerprint,
            actor: isCompanyIssuance ? resolvedCompany : 'Awaiting Employer Key',
            summary: isCompanyIssuance
              ? `Signed with ${signingKeyFingerprint}.`
              : 'Pending company Ed25519 signature.',
          },
          {
            stage: 'Uploaded',
            status: 'completed',
            timestamp: now,
            eventId: `EVT-${code}-04`,
            ledgerRef: sha256Hash.slice(0, 16),
            actor: user.name,
            summary: `SHA-256 DNA stored (${resolvedFileName}).`,
          },
          {
            stage: 'Verified',
            status: isCompanyIssuance ? 'completed' : 'pending',
            timestamp: isCompanyIssuance ? now : null,
            eventId: isCompanyIssuance ? `EVT-${code}-05` : null,
            ledgerRef: isCompanyIssuance ? ledgerBlock.recordHash.slice(0, 16) : null,
            actor: 'Offer DNA Engine',
            summary: isCompanyIssuance
              ? 'Cryptographic signature and digest verified.'
              : 'Awaiting issuer confirmation.',
          },
          {
            stage: 'Consent Managed',
            status: 'completed',
            timestamp: now,
            eventId: `EVT-${code}-06`,
            ledgerRef: 'SALARYSHIELD-DEFAULT',
            actor: resolvedCandName,
            summary: 'SalaryShield default lock active.',
          },
          {
            stage: 'Final Status',
            status: isCompanyIssuance ? 'completed' : 'pending',
            timestamp: now,
            eventId: `EVT-${code}-07`,
            ledgerRef: ledgerBlock.recordHash.slice(0, 16),
            actor: 'Trust Passport Authority',
            summary: isCompanyIssuance ? 'Verified Trust Passport.' : 'Issuer Confirmation Pending.',
          },
        ],
        isSyntheticDemo: true,
      };

      db.offers.unshift(newOffer);
      db.documentTexts[code] = parsedText;
      db.syntheticOfferPdfs[code] = pdfBuf.toString('base64');

      if (isCompanyIssuance) {
        pushNotification(db, {
          recipientRole: 'candidate',
          recipientEmail: resolvedCandEmail,
          title: `New Signed Offer Issued (${code})`,
          message: `${resolvedCompany} issued and Ed25519-signed offer ${code} for ${roleTitle}.`,
          category: 'issuance',
        });
      }

      const issuerVerification = computeIssuerDigitalVerification(
        {
          matchedOffer: newOffer,
          exactSha256Match: true,
          signatureVerified: Boolean(ed25519Signature),
          extractedOfferCode: code,
        },
        db
      );

      saveStore(db);

      res.status(201).json({
        offer: newOffer,
        duplicateOf: duplicateOffer?.offerCode ?? null,
        duplicateIntelligence,
        issuerVerification,
      });
    }
  );

  // Company Digital Attestation Endpoint (sign & verify pending or company-owned offers)
  app.post(
    '/api/offers/:id/attest',
    requireAuth,
    requireRole('company', 'admin'),
    (req: AuthenticatedRequest, res) => {
      const db = getStore();
      const target = db.offers.find((o) => o.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Offer not found.' });
        return;
      }

      if (
        req.authUser!.role === 'company' &&
        target.companyName.replace(' (Demo)', '').toLowerCase() !==
          req.authUser!.organization.replace(' (Demo)', '').toLowerCase() &&
        target.issuerConfirmationStatus !== 'pending'
      ) {
        res.status(403).json({ error: 'You may only attest offers issued under your organization.' });
        return;
      }

      if (!db.companyKeys[target.companyDomain]) {
        db.companyKeys[target.companyDomain] = generateEd25519Keypair(
          target.companyDomain,
          target.companyName
        );
      }
      const keyRec = db.companyKeys[target.companyDomain];
      const v1Hash = target.versions[0]?.sha256Hash ?? target.sha256Hash;
      const canonical = buildCanonicalOfferPayload({
        offerCode: target.offerCode,
        companyDomain: target.companyDomain,
        candidateEmail: target.candidateEmail,
        roleTitle: target.roleTitle,
        baseSalary: target.baseSalary ?? 0,
        issuedDate: target.issuedDate,
        sha256Hash: v1Hash,
      });

      const now = nowUtcString();
      target.ed25519Signature = signCanonicalPayload(keyRec.privateKeyPem, canonical);
      target.signingKeyFingerprint = keyRec.keyFingerprint;
      target.signatureVerified = true;
      target.issuerSigned = true;
      target.issuerConfirmationStatus = 'verified';
      target.status = 'verified';
      target.attestedBy = req.authUser!.name;
      target.attestedAt = now;

      const blk = createLedgerBlock(db.trustLedger, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        eventCategory: 'issuance',
        action: 'COMPANY_DIGITAL_ATTESTATION',
        target: target.offerCode,
        outcome: 'success',
        details: `Digitally attested with Ed25519 key ${keyRec.keyFingerprint}.`,
      });
      db.trustLedger.push(blk);

      target.lifecycleTimeline = target.lifecycleTimeline.map((step) => {
        if (step.stage === 'Signed' || step.stage === 'Verified' || step.stage === 'Final Status') {
          return {
            ...step,
            status: 'completed',
            timestamp: now,
            ledgerRef: blk.recordHash.slice(0, 16),
            actor: req.authUser!.name,
            summary:
              step.stage === 'Signed'
                ? `Ed25519 attested by ${req.authUser!.name} (${keyRec.keyFingerprint}).`
                : 'Digitally attested and issuer-verified.',
          };
        }
        return step;
      });

      pushNotification(db, {
        recipientRole: 'candidate',
        recipientEmail: target.candidateEmail,
        title: `Offer Digitally Attested (${target.offerCode})`,
        message: `${req.authUser!.organization} signed and attested offer ${target.offerCode}.`,
        category: 'issuance',
      });

      saveStore(db);
      res.json({ offer: applySalaryShieldToOffer(target, req.authUser, db) });
    }
  );

  // Company Portal: Verify Candidate-Submitted Offer PDF against Issuer Ledger
  app.post(
    '/api/company/verify-submission',
    requireAuth,
    requireRole('company', 'admin', 'hr'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const db = getStore();
        const { fileName, mimeType, fileBase64, expectedOfferCode } = req.body ?? {};
        const validated = validateAndDecodeBase64File({
          fileBase64,
          fileName: fileName ?? 'candidate_submission.pdf',
          mimeType: mimeType ?? 'application/pdf',
          allowedMimes: ['application/pdf'],
          maxBytes: 10 * 1024 * 1024,
        });
        if (!validated.ok) {
          res.status(400).json({ error: validated.error });
          return;
        }

        const result = await analyzeUploadedDocument(
          {
            fileName: validated.fileName,
            mimeType: validated.mimeType,
            fileBuffer: validated.buffer,
            expectedOfferCode: expectedOfferCode ? String(expectedOfferCode).trim() : undefined,
            actorName: req.authUser!.name,
          },
          db
        );

        const scopedVerification = computeIssuerDigitalVerification(
          {
            matchedOffer: result.matchedOffer
              ? db.offers.find((o) => o.offerCode === result.matchedOffer!.offerCode)
              : undefined,
            exactSha256Match: result.dnaComparison.exactSha256Match,
            signatureVerified: result.signatureVerified,
            extractedOfferCode: result.forensics.extractedFields.offerCode ?? expectedOfferCode,
            expectedCompanyName:
              req.authUser!.role === 'company' ? req.authUser!.organization : undefined,
          },
          db
        );
        result.issuerVerification = scopedVerification;

        db.trustLedger.push(
          createLedgerBlock(db.trustLedger, {
            actor: req.authUser!.name,
            actorRole: req.authUser!.role,
            eventCategory: 'verification',
            action: `ISSUER_SUBMISSION_${scopedVerification.badge}`,
            target: `${expectedOfferCode || result.forensics.extractedFields.offerCode || validated.fileName}`,
            outcome:
              scopedVerification.badge === 'GREEN'
                ? 'success'
                : scopedVerification.badge === 'YELLOW'
                ? 'warning'
                : 'blocked',
            details: scopedVerification.reason,
          })
        );
        saveStore(db);

        res.json({ result });
      } catch (err: any) {
        console.error('Company submission verification error:', err);
        res.status(500).json({ error: err?.message || 'Failed to verify submission.' });
      }
    }
  );

  app.patch(
    '/api/offers/:id/status',
    requireAuth,
    requireRole('company', 'admin'),
    (req: AuthenticatedRequest, res) => {
      const db = getStore();
      const target = db.offers.find((o) => o.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Offer not found.' });
        return;
      }

      const nextStatus = req.body?.status as OfferRecord['status'];
      if (!['verified', 'pending', 'flagged', 'revoked'].includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid status.' });
        return;
      }

      target.status = nextStatus;
      if (nextStatus === 'verified') {
        target.issuerSigned = true;
        target.issuerConfirmationStatus = 'verified';
        if (!db.companyKeys[target.companyDomain]) {
          db.companyKeys[target.companyDomain] = generateEd25519Keypair(
            target.companyDomain,
            target.companyName
          );
        }
        const keyRec = db.companyKeys[target.companyDomain];
        if (target.baseSalary !== null) {
          const canonical = buildCanonicalOfferPayload({
            offerCode: target.offerCode,
            companyDomain: target.companyDomain,
            candidateEmail: target.candidateEmail,
            roleTitle: target.roleTitle,
            baseSalary: target.baseSalary,
            issuedDate: target.issuedDate,
            sha256Hash: target.versions[0]?.sha256Hash ?? target.sha256Hash,
          });
          target.ed25519Signature = signCanonicalPayload(keyRec.privateKeyPem, canonical);
          target.signingKeyFingerprint = keyRec.keyFingerprint;
        }
      }

      const blk = createLedgerBlock(db.trustLedger, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        eventCategory: 'document_change',
        action: `OFFER_STATUS_${nextStatus.toUpperCase()}`,
        target: target.offerCode,
        outcome: nextStatus === 'revoked' || nextStatus === 'flagged' ? 'warning' : 'success',
        details: `Offer status updated to ${nextStatus}.`,
      });
      db.trustLedger.push(blk);

      // Update final status step on timeline
      const now = nowUtcString();
      target.lifecycleTimeline = target.lifecycleTimeline.map((step) => {
        if (step.stage === 'Final Status') {
          return {
            ...step,
            status:
              nextStatus === 'verified' ? 'completed' : nextStatus === 'pending' ? 'pending' : 'flagged',
            timestamp: now,
            ledgerRef: blk.recordHash.slice(0, 16),
            summary: `Status updated to ${nextStatus.toUpperCase()} by ${req.authUser!.name}.`,
          };
        }
        if (nextStatus === 'verified' && (step.stage === 'Signed' || step.stage === 'Verified')) {
          return {
            ...step,
            status: 'completed',
            timestamp: now,
            ledgerRef: blk.recordHash.slice(0, 16),
          };
        }
        return step;
      });

      saveStore(db);
      res.json({ offer: applySalaryShieldToOffer(target, req.authUser, db) });
    }
  );

  // ---------------------------------------------------------------------------
  // SalaryShield Privacy & Consent Endpoints (Enforced on Backend)
  // ---------------------------------------------------------------------------
  app.put('/api/privacy', requireAuth, requireRole('candidate'), (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const email = req.authUser!.email.toLowerCase();
    const nextSettings = {
      maskBaseSalaryByDefault: Boolean(req.body?.maskBaseSalaryByDefault ?? true),
      maskEquityAndBonus: Boolean(req.body?.maskEquityAndBonus ?? true),
      requireExplicitConsent: Boolean(req.body?.requireExplicitConsent ?? true),
      autoExpireAccessHours: Number(req.body?.autoExpireAccessHours ?? 72),
      notifyOnHashLookup: Boolean(req.body?.notifyOnHashLookup ?? true),
    };
    db.privacySettingsByEmail[email] = nextSettings;
    db.trustLedger.push(
      createLedgerBlock(db.trustLedger, {
        actor: req.authUser!.name,
        actorRole: 'candidate',
        eventCategory: 'consent',
        action: 'SALARYSHIELD_POLICY_UPDATED',
        target: email,
        outcome: 'success',
        details: `MaskSalary=${nextSettings.maskBaseSalaryByDefault}, AutoExpire=${nextSettings.autoExpireAccessHours}h`,
      })
    );
    saveStore(db);
    res.json({ privacySettings: nextSettings });
  });

  app.post('/api/access-requests', requireAuth, requireRole('hr'), (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const offerCode = String(req.body?.offerCode ?? '').trim().toUpperCase();
    const purpose = String(req.body?.purpose ?? '').trim() || 'Offer compensation verification';
    const target = db.offers.find((o) => o.offerCode.toUpperCase() === offerCode);
    if (!target) {
      res.status(404).json({ error: 'Target Offer Code not found.' });
      return;
    }

    const candPrivacy = db.privacySettingsByEmail[target.candidateEmail.toLowerCase()];
    const ttlHours = candPrivacy?.autoExpireAccessHours ?? 72;
    const now = new Date();
    const exp = new Date(now.getTime() + ttlHours * 3600 * 1000);
    const nowStr = now.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    const expStr = exp.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

    const newReq = {
      id: `req-${Date.now()}`,
      offerCode: target.offerCode,
      requestingHrName: req.authUser!.name,
      requestingOrg: req.authUser!.organization,
      candidateName: target.candidateName,
      candidateEmail: target.candidateEmail,
      purpose,
      requestedFields: ['Offer Authenticity', 'Role Title', 'Base Salary', 'Equity Grant'],
      requestedAt: nowStr,
      expiresAt: expStr,
      status: 'pending' as const,
      history: [
        {
          id: `ah-${Date.now()}`,
          timestamp: nowStr,
          action: 'requested' as const,
          actor: `${req.authUser!.name} (${req.authUser!.organization})`,
          detail: `Requested ${ttlHours}h scoped access: ${purpose}`,
        },
      ],
    };

    db.accessRequests.unshift(newReq);
    db.trustLedger.push(
      createLedgerBlock(db.trustLedger, {
        actor: req.authUser!.name,
        actorRole: 'hr',
        eventCategory: 'consent',
        action: 'SALARY_ACCESS_REQUESTED',
        target: `${target.offerCode} (${req.authUser!.organization})`,
        outcome: 'success',
        details: `Requested ${ttlHours}h consent window.`,
      })
    );
    saveStore(db);
    res.status(201).json({ accessRequest: newReq });
  });

  app.patch(
    '/api/access-requests/:id',
    requireAuth,
    requireRole('candidate', 'admin'),
    (req: AuthenticatedRequest, res) => {
      const db = getStore();
      const targetReq = db.accessRequests.find((r) => r.id === req.params.id);
      if (!targetReq) {
        res.status(404).json({ error: 'Access request not found.' });
        return;
      }
      const nextStatus = req.body?.status as Exclude<AccessRequestStatus, 'pending'>;
      if (!['approved_full', 'approved_masked', 'declined', 'revoked'].includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid consent status.' });
        return;
      }

      const nowStr = nowUtcString().slice(0, 16) + ' UTC';
      targetReq.status = nextStatus;
      if (nextStatus === 'approved_full' || nextStatus === 'approved_masked') {
        const exp = new Date(Date.now() + 72 * 3600 * 1000);
        targetReq.expiresAt = exp.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
      }
      targetReq.history.push({
        id: `ah-${Date.now()}`,
        timestamp: nowStr,
        action: nextStatus,
        actor: req.authUser!.name,
        detail:
          nextStatus === 'approved_full'
            ? `Granted time-limited full salary visibility until ${targetReq.expiresAt}.`
            : nextStatus === 'approved_masked'
            ? 'Approved authenticity check with salary strictly masked.'
            : nextStatus === 'revoked'
            ? 'Candidate revoked previously granted compensation access.'
            : 'Candidate declined access request.',
      });

      const blk = createLedgerBlock(db.trustLedger, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        eventCategory: 'consent',
        action: `SALARYSHIELD_${nextStatus.toUpperCase()}`,
        target: `${targetReq.requestingOrg} · ${targetReq.offerCode}`,
        outcome: nextStatus === 'declined' || nextStatus === 'revoked' ? 'warning' : 'success',
        details: `Consent updated to ${nextStatus}.`,
      });
      db.trustLedger.push(blk);

      // Update Consent Managed step on offer timeline
      const offer = db.offers.find((o) => o.offerCode === targetReq.offerCode);
      if (offer) {
        offer.lifecycleTimeline = offer.lifecycleTimeline.map((s) =>
          s.stage === 'Consent Managed'
            ? {
                ...s,
                status: 'completed',
                timestamp: nowUtcString(),
                ledgerRef: blk.recordHash.slice(0, 16),
                summary: `Consent status for ${targetReq.requestingOrg}: ${nextStatus}.`,
              }
            : s
        );
      }

      saveStore(db);
      res.json({ accessRequest: targetReq });
    }
  );

  // HR Lookup Endpoint (Backend SalaryShield enforced!)
  app.post('/api/hr/lookup', requireAuth, requireRole('hr', 'admin'), (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const q = String(req.body?.query ?? '').trim().toLowerCase();
    const match = db.offers.find(
      (o) => o.offerCode.toLowerCase() === q || o.sha256Hash.toLowerCase() === q
    );
    if (!match) {
      res.status(404).json({ error: 'No offer matched that Offer Code or SHA-256 fingerprint.' });
      return;
    }

    const shielded = applySalaryShieldToOffer(match, req.authUser, db);
    const salaryDisclosed = !shielded.salaryRedacted;

    const historyEntry = {
      id: `vh-${Date.now()}`,
      offerCode: match.offerCode,
      candidateName: match.candidateName,
      issuingCompany: match.companyName,
      verifiedBy: `${req.authUser!.name} (${req.authUser!.organization})`,
      verifiedAt: nowUtcString().slice(0, 16) + ' UTC',
      result: match.status,
      riskScore: match.riskScore,
      salaryDisclosed,
      sha256Snippet: `${match.sha256Hash.slice(0, 8)}...${match.sha256Hash.slice(-8)}`,
    };
    db.verificationHistory.unshift(historyEntry);

    if (salaryDisclosed) {
      const activeGrant = db.accessRequests.find(
        (r) => r.offerCode === match.offerCode && r.status === 'approved_full'
      );
      activeGrant?.history.push({
        id: `ah-${Date.now()}`,
        timestamp: nowUtcString().slice(0, 16) + ' UTC',
        action: 'viewed_salary',
        actor: `${req.authUser!.name} (${req.authUser!.organization})`,
        detail: 'Accessed unmasked compensation fields under active candidate consent.',
      });
    }

    db.trustLedger.push(
      createLedgerBlock(db.trustLedger, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        eventCategory: 'verification',
        action: 'HR_OFFER_LOOKUP',
        target: `${match.offerCode} (SalaryDisclosed=${salaryDisclosed})`,
        outcome: match.status === 'flagged' ? 'warning' : 'success',
      })
    );
    saveStore(db);

    res.json({ offer: shielded, historyEntry });
  });

  // ---------------------------------------------------------------------------
  // Admin Governance, FraudGraph & TrustLedger Endpoints
  // ---------------------------------------------------------------------------
  app.patch(
    '/api/admin/users/:id/suspension',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res) => {
      const db = getStore();
      const target = db.users.find((u) => u.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      target.accountStatus = target.accountStatus === 'active' ? 'suspended' : 'active';
      db.trustLedger.push(
        createLedgerBlock(db.trustLedger, {
          actor: req.authUser!.name,
          actorRole: 'admin',
          eventCategory: 'system',
          action: target.accountStatus === 'suspended' ? 'USER_SUSPENDED' : 'USER_REACTIVATED',
          target: target.email,
          outcome: target.accountStatus === 'suspended' ? 'warning' : 'success',
        })
      );
      saveStore(db);
      res.json({ user: sanitizeUser(target) });
    }
  );

  app.patch(
    '/api/admin/companies/:id',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res) => {
      const db = getStore();
      const target = db.companyVerifications.find((c) => c.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Company verification request not found.' });
        return;
      }
      const nextStatus = req.body?.status === 'rejected' ? 'rejected' : 'verified';
      target.status = nextStatus;

      if (nextStatus === 'verified' && !db.companyKeys[target.domain]) {
        const keyRec = generateEd25519Keypair(target.domain, target.companyName);
        db.companyKeys[target.domain] = keyRec;
        target.keyFingerprint = keyRec.keyFingerprint;
      }

      db.trustLedger.push(
        createLedgerBlock(db.trustLedger, {
          actor: req.authUser!.name,
          actorRole: 'admin',
          eventCategory: 'system',
          action: `COMPANY_KYB_${nextStatus.toUpperCase()}`,
          target: target.companyName,
          outcome: nextStatus === 'rejected' ? 'warning' : 'success',
          details: `Domain ${target.domain} | Key ${target.keyFingerprint}`,
        })
      );
      saveStore(db);
      res.json({ companyVerification: target });
    }
  );

  // ---------------------------------------------------------------------------
  // Module 3: Fraud Reporting Center & Evidence Vault
  // ---------------------------------------------------------------------------
  app.post('/api/fraud-reports', optionalAuth, (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const {
      reportType,
      claimedCompany,
      offerCode,
      description,
      reporterName,
      reporterEmail,
      evidenceFileName,
      evidenceMimeType,
      evidenceBase64,
    } = req.body ?? {};

    const trimmedType = String(reportType ?? '').trim();
    const trimmedCompany = String(claimedCompany ?? '').trim();
    const trimmedOffer = String(offerCode ?? '').trim().toUpperCase() || 'UNSPECIFIED';
    const trimmedDesc = String(description ?? '').trim();
    const resolvedReporter = req.authUser?.name ?? String(reporterName ?? '').trim();
    const resolvedEmail = (
      req.authUser?.email ?? String(reporterEmail ?? '').trim().toLowerCase()
    );

    if (!trimmedType || !trimmedCompany || trimmedDesc.length < 10 || !resolvedReporter || !resolvedEmail.includes('@')) {
      res.status(400).json({
        error: 'Report type, company name, description (min 10 chars), and reporter contact details are required.',
      });
      return;
    }

    const attachments: EvidenceAttachment[] = [];
    let submittedHash = computeSha256Hex(Buffer.from(`${trimmedOffer}:${trimmedDesc}:${Date.now()}`, 'utf8'));
    let submittedFileName = 'User_Submitted_Report.txt';

    if (evidenceBase64 && typeof evidenceBase64 === 'string') {
      const validated = validateAndDecodeBase64File({
        fileBase64: evidenceBase64,
        fileName: evidenceFileName ?? 'evidence.pdf',
        mimeType: evidenceMimeType ?? 'application/pdf',
        allowedMimes: ['application/pdf', 'image/png', 'image/jpeg'],
        maxBytes: 5 * 1024 * 1024,
      });
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      const evId = `ev-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
      db.evidenceFiles[evId] = validated.buffer.toString('base64');
      submittedHash = computeSha256Hex(validated.buffer);
      submittedFileName = validated.fileName;
      attachments.push({
        id: evId,
        fileName: validated.fileName,
        mimeType: validated.mimeType,
        sizeBytes: validated.buffer.length,
        uploadedAt: nowUtcString(),
        uploadedBy: resolvedReporter,
      });
    }

    const matchedOffer = db.offers.find((o) => o.offerCode.toUpperCase() === trimmedOffer);
    const reportId = `FR-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = nowUtcString();

    const newReport = {
      id: reportId,
      reportType: trimmedType,
      offerCode: trimmedOffer,
      submittedFileName,
      claimedCompany: trimmedCompany,
      reportedBy: resolvedReporter,
      reporterEmail: resolvedEmail,
      reporterRole: req.authUser?.role ?? ('public' as const),
      reportedAt: now.slice(0, 16) + ' UTC',
      severity:
        trimmedType.toLowerCase().includes('fake') || trimmedType.toLowerCase().includes('altered')
          ? ('high' as const)
          : ('medium' as const),
      status: 'submitted' as FraudReportStatus,
      description: trimmedDesc,
      submittedHash,
      expectedHash: matchedOffer?.sha256Hash ?? 'UNREGISTERED_IN_ISSUER_LEDGER',
      anomalies: [
        `User-reported incident (${trimmedType}): ${trimmedDesc.slice(0, 140)}`,
      ],
      investigatorNotes: '',
      evidenceAttachments: attachments,
      investigationHistory: [
        {
          id: `ih-${Date.now()}`,
          timestamp: now,
          actor: resolvedReporter,
          status: 'submitted',
          note: `Fraud report ${reportId} submitted (${trimmedType}).`,
        },
      ],
    };

    db.fraudReports.unshift(newReport);
    db.trustLedger.push(
      createLedgerBlock(db.trustLedger, {
        actor: resolvedReporter,
        actorRole: req.authUser?.role ?? 'system',
        eventCategory: 'investigation',
        action: 'FRAUD_REPORT_SUBMITTED',
        target: `${reportId} · ${trimmedOffer}`,
        outcome: 'warning',
        details: `${trimmedType} reported against ${trimmedCompany}.`,
      })
    );
    pushNotification(db, {
      recipientRole: 'admin',
      title: `New Fraud Report ${reportId}`,
      message: `${resolvedReporter} submitted a ${trimmedType} report regarding ${trimmedCompany} (${trimmedOffer}).`,
      category: 'fraud_report',
    });

    saveStore(db);
    res.status(201).json({ fraudReport: newReport });
  });

  app.post('/api/fraud-reports/:id/evidence', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const target = db.fraudReports.find((f) => f.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Fraud report not found.' });
      return;
    }

    const isOwner =
      req.authUser!.role === 'admin' ||
      (target.reporterEmail &&
        target.reporterEmail.toLowerCase() === req.authUser!.email.toLowerCase()) ||
      target.reportedBy.toLowerCase().includes(req.authUser!.name.toLowerCase());
    if (!isOwner) {
      res.status(403).json({ error: 'Only the reporter or an administrator may attach follow-up evidence.' });
      return;
    }

    const validated = validateAndDecodeBase64File({
      fileBase64: req.body?.evidenceBase64,
      fileName: req.body?.evidenceFileName,
      mimeType: req.body?.evidenceMimeType,
      allowedMimes: ['application/pdf', 'image/png', 'image/jpeg'],
      maxBytes: 5 * 1024 * 1024,
    });
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const evId = `ev-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    db.evidenceFiles[evId] = validated.buffer.toString('base64');
    const attachment: EvidenceAttachment = {
      id: evId,
      fileName: validated.fileName,
      mimeType: validated.mimeType,
      sizeBytes: validated.buffer.length,
      uploadedAt: nowUtcString(),
      uploadedBy: req.authUser!.name,
    };

    target.evidenceAttachments = [...(target.evidenceAttachments ?? []), attachment];
    if (target.status === 'evidence_requested') {
      target.status = 'under_investigation';
    }
    target.investigationHistory = [
      ...(target.investigationHistory ?? []),
      {
        id: `ih-${Date.now()}`,
        timestamp: nowUtcString(),
        actor: req.authUser!.name,
        status: target.status,
        note: `Follow-up evidence uploaded: ${validated.fileName}`,
      },
    ];

    db.trustLedger.push(
      createLedgerBlock(db.trustLedger, {
        actor: req.authUser!.name,
        actorRole: req.authUser!.role,
        eventCategory: 'investigation',
        action: 'FRAUD_EVIDENCE_UPLOADED',
        target: target.id,
        outcome: 'success',
        details: `Attached ${validated.fileName} (${validated.buffer.length} bytes).`,
      })
    );
    pushNotification(db, {
      recipientRole: 'admin',
      title: `Follow-Up Evidence Added (${target.id})`,
      message: `${req.authUser!.name} uploaded ${validated.fileName} for investigation ${target.id}.`,
      category: 'fraud_report',
    });

    saveStore(db);
    res.json({ fraudReport: target });
  });

  // Protected Evidence Download (strict role & ownership check)
  app.get('/api/evidence/:evidenceId', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const evId = req.params.evidenceId;
    const b64 = db.evidenceFiles[evId];
    if (!b64) {
      res.status(404).json({ error: 'Evidence artifact not found.' });
      return;
    }

    const linkedReport = db.fraudReports.find((r) =>
      r.evidenceAttachments?.some((a) => a.id === evId)
    );
    const linkedAppeal = db.appeals.find((a) =>
      a.evidenceAttachments?.some((att) => att.id === evId)
    );

    const isAdmin = req.authUser!.role === 'admin';
    const isReportOwner =
      linkedReport &&
      ((linkedReport.reporterEmail &&
        linkedReport.reporterEmail.toLowerCase() === req.authUser!.email.toLowerCase()) ||
        linkedReport.reportedBy.toLowerCase().includes(req.authUser!.name.toLowerCase()));
    const isAppealOwner =
      linkedAppeal &&
      ((linkedAppeal.appellantEmail &&
        linkedAppeal.appellantEmail.toLowerCase() === req.authUser!.email.toLowerCase()) ||
        linkedAppeal.appellantName.toLowerCase() === req.authUser!.name.toLowerCase());

    if (!isAdmin && !isReportOwner && !isAppealOwner) {
      res.status(403).json({ error: 'Access denied to confidential evidence document.' });
      return;
    }

    const meta =
      linkedReport?.evidenceAttachments?.find((a) => a.id === evId) ??
      linkedAppeal?.evidenceAttachments?.find((a) => a.id === evId);
    const buf = Buffer.from(b64, 'base64');
    res.setHeader('Content-Type', meta?.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${(meta?.fileName || evId).replace(/"/g, '')}"`
    );
    res.send(buf);
  });

  app.patch(
    '/api/admin/fraud-reports/:id',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res) => {
      const db = getStore();
      const target = db.fraudReports.find((f) => f.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Fraud report not found.' });
        return;
      }
      const nextStatus = req.body?.status as FraudReportStatus;
      const validStatuses: FraudReportStatus[] = [
        'submitted',
        'under_investigation',
        'evidence_requested',
        'verified_fraud',
        'rejected',
        'resolved',
        'open',
        'investigating',
        'confirmed_fraud',
        'cleared',
      ];
      if (!validStatuses.includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid fraud report status.' });
        return;
      }
      target.status = nextStatus;
      target.investigatorNotes = String(req.body?.investigatorNotes ?? target.investigatorNotes);

      const now = nowUtcString();
      target.investigationHistory = [
        ...(target.investigationHistory ?? []),
        {
          id: `ih-${Date.now()}`,
          timestamp: now,
          actor: req.authUser!.name,
          status: nextStatus,
          note:
            target.investigatorNotes ||
            `Disposition updated to ${nextStatus.replace(/_/g, ' ').toUpperCase()}.`,
        },
      ];

      db.trustLedger.push(
        createLedgerBlock(db.trustLedger, {
          actor: req.authUser!.name,
          actorRole: 'admin',
          eventCategory: 'investigation',
          action: `FRAUD_REPORT_${nextStatus.toUpperCase()}`,
          target: `${target.id} · ${target.offerCode}`,
          outcome:
            nextStatus === 'confirmed_fraud' || nextStatus === 'verified_fraud'
              ? 'blocked'
              : 'success',
          details: target.investigatorNotes || 'Investigator disposition updated.',
        })
      );

      if (target.reporterRole && target.reporterRole !== 'public') {
        pushNotification(db, {
          recipientRole: target.reporterRole,
          recipientEmail: target.reporterEmail,
          title: `Investigation Update: ${target.id}`,
          message: `Report ${target.id} (${target.offerCode}) updated to ${nextStatus
            .replace(/_/g, ' ')
            .toUpperCase()}.`,
          category: 'fraud_report',
        });
      }

      saveStore(db);
      res.json({ fraudReport: target });
    }
  );

  // ---------------------------------------------------------------------------
  // Module 4: Blacklist Management & Appeals System
  // ---------------------------------------------------------------------------
  app.post(
    '/api/admin/blacklist',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res) => {
      const db = getStore();
      const { entityName, entityType, organization, fraudReportId, evidenceReference, reason, status } =
        req.body ?? {};

      const trimmedName = String(entityName ?? '').trim();
      const validType = String(entityType ?? '') as BlacklistEntityType;
      const trimmedReportId = String(fraudReportId ?? '').trim();
      const trimmedReason = String(reason ?? '').trim();
      const targetStatus = String(status ?? 'blacklisted') as BlacklistStatus;

      if (!trimmedName || !['candidate', 'hr', 'company'].includes(validType) || trimmedReason.length < 10) {
        res.status(400).json({
          error: 'Entity name, valid entity type (candidate/hr/company), and detailed reason (min 10 chars) are required.',
        });
        return;
      }

      // Enforce non-automatic blacklisting: must link to a verified_fraud / confirmed_fraud report
      const linkedReport = db.fraudReports.find(
        (r) => r.id.toLowerCase() === trimmedReportId.toLowerCase()
      );
      if (
        !linkedReport ||
        (linkedReport.status !== 'verified_fraud' && linkedReport.status !== 'confirmed_fraud')
      ) {
        res.status(400).json({
          error:
            'Blacklisting requires a human-verified fraud report (status Verified Fraud). Automatic blacklisting from AI risk scores is strictly prohibited.',
        });
        return;
      }

      if (!['under_review', 'blacklisted', 'suspended'].includes(targetStatus)) {
        res.status(400).json({ error: 'Invalid initial blacklist status.' });
        return;
      }

      const now = nowUtcString();
      const newEntry = {
        id: `bl-${Date.now()}`,
        entityName: trimmedName,
        entityType: validType,
        organization: String(organization ?? linkedReport.claimedCompany).trim(),
        fraudReportId: linkedReport.id,
        evidenceReference:
          String(evidenceReference ?? '').trim() ||
          linkedReport.evidenceAttachments?.[0]?.fileName ||
          `Linked to ${linkedReport.id}`,
        reason: trimmedReason,
        decisionDate: now.slice(0, 16) + ' UTC',
        status: targetStatus,
        decisionHistory: [
          {
            id: `bld-${Date.now()}`,
            timestamp: now,
            actor: req.authUser!.name,
            action: 'BLACKLIST_DECISION_RECORDED',
            status: targetStatus,
            reason: trimmedReason,
          },
        ],
      };

      db.blacklist.unshift(newEntry);
      db.trustLedger.push(
        createLedgerBlock(db.trustLedger, {
          actor: req.authUser!.name,
          actorRole: 'admin',
          eventCategory: 'investigation',
          action: `BLACKLIST_${targetStatus.toUpperCase()}`,
          target: `${trimmedName} (${validType}) · ${linkedReport.id}`,
          outcome: 'blocked',
          details: trimmedReason,
        })
      );
      saveStore(db);
      res.status(201).json({ blacklistEntry: newEntry });
    }
  );

  app.patch(
    '/api/admin/blacklist/:id',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res) => {
      const db = getStore();
      const target = db.blacklist.find((b) => b.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Blacklist record not found.' });
        return;
      }
      const nextStatus = req.body?.status as BlacklistStatus;
      if (
        !['under_review', 'blacklisted', 'suspended', 'cleared', 'appeal_pending'].includes(
          nextStatus
        )
      ) {
        res.status(400).json({ error: 'Invalid blacklist status.' });
        return;
      }
      const note = String(req.body?.reason ?? '').trim() || `Status updated to ${nextStatus}.`;
      const now = nowUtcString();
      target.status = nextStatus;
      target.decisionDate = now.slice(0, 16) + ' UTC';
      target.decisionHistory.push({
        id: `bld-${Date.now()}`,
        timestamp: now,
        actor: req.authUser!.name,
        action: `STATUS_${nextStatus.toUpperCase()}`,
        status: nextStatus,
        reason: note,
      });

      db.trustLedger.push(
        createLedgerBlock(db.trustLedger, {
          actor: req.authUser!.name,
          actorRole: 'admin',
          eventCategory: 'investigation',
          action: `BLACKLIST_UPDATED_${nextStatus.toUpperCase()}`,
          target: target.entityName,
          outcome: nextStatus === 'cleared' ? 'success' : 'warning',
          details: note,
        })
      );
      saveStore(db);
      res.json({ blacklistEntry: target });
    }
  );

  app.post(
    '/api/appeals',
    requireAuth,
    requireRole('candidate', 'hr', 'company'),
    (req: AuthenticatedRequest, res) => {
      const db = getStore();
      const offerCode = String(req.body?.offerCode ?? '').trim().toUpperCase() || 'UNSPECIFIED';
      const blacklistId = String(req.body?.blacklistId ?? '').trim() || undefined;
      const fraudReportIdInput = String(req.body?.fraudReportId ?? '').trim();
      const reason = String(req.body?.reason ?? '').trim();
      const { evidenceFileName, evidenceMimeType, evidenceBase64 } = req.body ?? {};

      if (reason.length < 10) {
        res.status(400).json({ error: 'Appeal explanation (min 10 chars) is required.' });
        return;
      }

      const attachments: EvidenceAttachment[] = [];
      if (evidenceBase64 && typeof evidenceBase64 === 'string') {
        const validated = validateAndDecodeBase64File({
          fileBase64: evidenceBase64,
          fileName: evidenceFileName ?? 'appeal_evidence.pdf',
          mimeType: evidenceMimeType ?? 'application/pdf',
          allowedMimes: ['application/pdf', 'image/png', 'image/jpeg'],
          maxBytes: 5 * 1024 * 1024,
        });
        if (!validated.ok) {
          res.status(400).json({ error: validated.error });
          return;
        }
        const evId = `ev-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
        db.evidenceFiles[evId] = validated.buffer.toString('base64');
        attachments.push({
          id: evId,
          fileName: validated.fileName,
          mimeType: validated.mimeType,
          sizeBytes: validated.buffer.length,
          uploadedAt: nowUtcString(),
          uploadedBy: req.authUser!.name,
        });
      }

      const blEntry = blacklistId
        ? db.blacklist.find((b) => b.id === blacklistId)
        : undefined;
      const linkedFraud =
        db.fraudReports.find((f) => f.id.toLowerCase() === fraudReportIdInput.toLowerCase()) ??
        db.fraudReports.find((f) => f.id === blEntry?.fraudReportId) ??
        db.fraudReports.find((f) => f.offerCode.toUpperCase() === offerCode);

      const now = nowUtcString();
      const newAppeal = {
        id: `apl-${Date.now()}`,
        offerCode,
        fraudReportId: linkedFraud?.id ?? (fraudReportIdInput || 'N/A'),
        blacklistId: blEntry?.id,
        appellantName: req.authUser!.name,
        appellantEmail: req.authUser!.email,
        appellantRole: req.authUser!.role,
        submittedAt: now.slice(0, 16) + ' UTC',
        reason,
        status: 'appeal_submitted' as AppealStatus,
        resolutionNote: '',
        evidenceAttachments: attachments,
      };
      db.appeals.unshift(newAppeal);

      if (blEntry && blEntry.status !== 'cleared') {
        blEntry.status = 'appeal_pending';
        blEntry.decisionHistory.push({
          id: `bld-${Date.now()}`,
          timestamp: now,
          actor: req.authUser!.name,
          action: 'APPEAL_FILED',
          status: 'appeal_pending',
          reason: `Appeal ${newAppeal.id} submitted by ${req.authUser!.name}.`,
        });
      }

      db.trustLedger.push(
        createLedgerBlock(db.trustLedger, {
          actor: req.authUser!.name,
          actorRole: req.authUser!.role,
          eventCategory: 'appeal',
          action: 'APPEAL_SUBMITTED',
          target: blEntry ? `${blEntry.entityName} (${newAppeal.id})` : offerCode,
          outcome: 'warning',
          details: reason.slice(0, 140),
        })
      );
      pushNotification(db, {
        recipientRole: 'admin',
        title: `New Appeal Submitted (${newAppeal.id})`,
        message: `${req.authUser!.name} (${req.authUser!.role.toUpperCase()}) filed an appeal for ${
          blEntry ? blEntry.entityName : offerCode
        }.`,
        category: 'appeal',
      });
      saveStore(db);
      res.status(201).json({ appeal: newAppeal });
    }
  );

  app.post('/api/appeals/:id/evidence', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const target = db.appeals.find((a) => a.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Appeal not found.' });
      return;
    }
    const isAllowed =
      req.authUser!.role === 'admin' ||
      (target.appellantEmail &&
        target.appellantEmail.toLowerCase() === req.authUser!.email.toLowerCase()) ||
      target.appellantName.toLowerCase() === req.authUser!.name.toLowerCase();
    if (!isAllowed) {
      res.status(403).json({ error: 'Not authorized to attach evidence to this appeal.' });
      return;
    }

    const validated = validateAndDecodeBase64File({
      fileBase64: req.body?.evidenceBase64,
      fileName: req.body?.evidenceFileName,
      mimeType: req.body?.evidenceMimeType,
      allowedMimes: ['application/pdf', 'image/png', 'image/jpeg'],
      maxBytes: 5 * 1024 * 1024,
    });
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const evId = `ev-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    db.evidenceFiles[evId] = validated.buffer.toString('base64');
    target.evidenceAttachments = [
      ...(target.evidenceAttachments ?? []),
      {
        id: evId,
        fileName: validated.fileName,
        mimeType: validated.mimeType,
        sizeBytes: validated.buffer.length,
        uploadedAt: nowUtcString(),
        uploadedBy: req.authUser!.name,
      },
    ];
    if (target.status === 'additional_evidence_required') {
      target.status = 'under_review';
    }
    saveStore(db);
    res.json({ appeal: target });
  });

  app.patch(
    '/api/admin/appeals/:id',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res) => {
      const db = getStore();
      const target = db.appeals.find((a) => a.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Appeal not found.' });
        return;
      }
      const nextStatus = req.body?.status as AppealStatus;
      const allowed: AppealStatus[] = [
        'appeal_submitted',
        'under_review',
        'additional_evidence_required',
        'appeal_approved',
        'appeal_rejected',
        'upheld',
        'denied',
      ];
      if (!allowed.includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid appeal status.' });
        return;
      }

      target.status = nextStatus;
      target.resolutionNote = String(req.body?.resolutionNote ?? target.resolutionNote);

      const isApproved = nextStatus === 'appeal_approved' || nextStatus === 'upheld';
      const now = nowUtcString();

      // Automatically update linked blacklist record to 'cleared' while preserving full audit history
      if (isApproved) {
        const linkedBlacklist = db.blacklist.find(
          (b) =>
            (target.blacklistId && b.id === target.blacklistId) ||
            (target.fraudReportId &&
              target.fraudReportId !== 'N/A' &&
              b.fraudReportId.toLowerCase() === target.fraudReportId.toLowerCase())
        );
        if (linkedBlacklist) {
          linkedBlacklist.status = 'cleared';
          linkedBlacklist.decisionDate = now.slice(0, 16) + ' UTC';
          linkedBlacklist.decisionHistory.push({
            id: `bld-${Date.now()}`,
            timestamp: now,
            actor: req.authUser!.name,
            action: 'APPEAL_APPROVED_CLEARED',
            status: 'cleared',
            reason:
              target.resolutionNote ||
              `Appeal ${target.id} approved; blacklist status updated to Cleared.`,
          });
        }
      }

      db.trustLedger.push(
        createLedgerBlock(db.trustLedger, {
          actor: req.authUser!.name,
          actorRole: 'admin',
          eventCategory: 'appeal',
          action: `APPEAL_${nextStatus.toUpperCase()}`,
          target: target.blacklistId ? `${target.blacklistId} · ${target.offerCode}` : target.offerCode,
          outcome: nextStatus === 'denied' || nextStatus === 'appeal_rejected' ? 'warning' : 'success',
          details: target.resolutionNote,
        })
      );

      pushNotification(db, {
        recipientRole: target.appellantRole,
        recipientEmail: target.appellantEmail,
        title: `Appeal Decision: ${nextStatus.replace(/_/g, ' ').toUpperCase()}`,
        message: target.resolutionNote
          ? `Your appeal ${target.id} was updated: ${target.resolutionNote}`
          : `Your appeal ${target.id} status changed to ${nextStatus.replace(/_/g, ' ')}.`,
        category: 'appeal',
      });

      saveStore(db);
      res.json({ appeal: target });
    }
  );

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const target = db.notifications.find((n) => n.id === req.params.id);
    if (target) {
      target.read = true;
      saveStore(db);
    }
    res.json({ ok: true });
  });

  app.get('/api/fraud-graph', optionalAuth, (req: AuthenticatedRequest, res) => {
    const db = getStore();
    const shielded = db.offers.map((o) => applySalaryShieldToOffer(o, req.authUser, db));
    res.json(buildFraudGraph(shielded, db.fraudReports, db.documentTexts));
  });

  app.get('/api/trust-ledger/verify', (_req, res) => {
    const db = getStore();
    res.json({
      verification: verifyLedgerChain(db.trustLedger),
      blocks: [...db.trustLedger].sort((a, b) => b.index - a.index),
    });
  });

  app.post('/api/trust-ledger/simulate-tamper', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const db = getStore();
    if (db.trustLedger.length > 1) {
      const targetIdx = Math.min(1, db.trustLedger.length - 1);
      db.trustLedger[targetIdx] = {
        ...db.trustLedger[targetIdx],
        target: `${db.trustLedger[targetIdx].target} [RETROACTIVELY_ALTERED]`,
      };
      saveStore(db);
    }
    res.json({
      verification: verifyLedgerChain(db.trustLedger),
      blocks: [...db.trustLedger].sort((a, b) => b.index - a.index),
    });
  });

  app.post('/api/trust-ledger/restore', requireAuth, requireRole('admin'), (_req, res) => {
    const db = resetStoreToSeed();
    res.json({
      verification: verifyLedgerChain(db.trustLedger),
      blocks: [...db.trustLedger].sort((a, b) => b.index - a.index),
    });
  });

  // ---------------------------------------------------------------------------
  // Adversarial Demonstration Lab (Scenarios A–F)
  // ---------------------------------------------------------------------------
  app.post('/api/lab/run-scenario', async (req, res) => {
    try {
      const scenarioId = String(req.body?.scenarioId ?? 'A').toUpperCase() as
        | 'A'
        | 'B'
        | 'C'
        | 'D'
        | 'E'
        | 'F';
      if (!['A', 'B', 'C', 'D', 'E', 'F'].includes(scenarioId)) {
        res.status(400).json({ error: 'Scenario ID must be A, B, C, D, E, or F.' });
        return;
      }
      const db = getStore();
      const result = await runAdversarialScenario(scenarioId, db);
      res.json({ result });
    } catch (err: any) {
      console.error('Lab scenario error:', err);
      res.status(500).json({ error: err?.message || 'Failed to execute scenario.' });
    }
  });

  return app;
}

async function startServer() {
  const app = createOfferTrustApp();
  const port = Number(process.env.PORT ?? 3000);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`OFFERTRUST NEXUS server running on http://0.0.0.0:${port}`);
  });
}

// Start HTTP server unless imported by test runner
if (process.env.NODE_ENV !== 'test') {
  startServer();
}

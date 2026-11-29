import React, { useMemo, useState } from 'react';
import {
  Award,
  Building2,
  CheckCircle2,
  FilePlus2,
  FileSpreadsheet,
  Flag,
  KeyRound,
  Loader2,
  Scale,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardLayout, type SidebarNavItem } from '../layouts/DashboardLayout';
import { ResilientImage } from '../components/ResilientImage';
import { CopyHashButton, StatusIndicator } from '../components/StatusIndicator';
import { TrustPassportCard } from '../components/TrustPassportCard';
import { FraudDetectorResultsCard, IssuerVerificationBanner } from '../components/AiFraudDetectorPanel';
import { DuplicateOfferPanel } from '../components/DuplicateOfferPanel';
import { FraudReportingCenter } from '../components/FraudReportingCenter';
import { AppealsPortalPanel } from '../components/AppealsPortalPanel';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import type {
  DuplicateOfferIntelligence,
  IssuerDigitalVerification,
  OfferRecord,
  OfferVerificationStatus,
  VerificationAnalysisResult,
} from '../types';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result ?? '');
      resolve(s.includes(',') ? s.split(',').pop() ?? '' : s);
    };
    reader.onerror = () => reject(new Error('Failed to read PDF file.'));
    reader.readAsDataURL(file);
  });
}

export const CompanyDashboard: React.FC = () => {
  const {
    currentUser,
    offers,
    addOffer,
    attestOffer,
    verifyCompanySubmission,
    updateOfferStatus,
    openPassportView,
  } = useOfferTrust();

  const [activeTab, setActiveTab] = useState('overview');

  // Issue New Offer Form
  const [candName, setCandName] = useState('');
  const [candEmail, setCandEmail] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [department, setDepartment] = useState('Core Engineering');
  const [baseSalary, setBaseSalary] = useState('190000');
  const [annualCtc, setAnnualCtc] = useState('225000');
  const [fixedSalary, setFixedSalary] = useState('190000');
  const [variableSalary, setVariableSalary] = useState('35000');
  const [joiningDate, setJoiningDate] = useState('2027-02-15');
  const [hrEmail, setHrEmail] = useState('talent@northstar-cloud.demo');
  const [equityGrant, setEquityGrant] = useState('15,000 RSUs / 4-yr vest');
  const [expiryDate, setExpiryDate] = useState('2027-06-30');
  const [issueFile, setIssueFile] = useState<File | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [issuedReceipt, setIssuedReceipt] = useState<OfferRecord | null>(null);
  const [issuedDupIntel, setIssuedDupIntel] = useState<DuplicateOfferIntelligence | null>(null);
  const [issuedVerifBanner, setIssuedVerifBanner] = useState<IssuerDigitalVerification | null>(null);
  const [issueError, setIssueError] = useState<string | null>(null);

  // Digital Attestation feedback
  const [attestingId, setAttestingId] = useState<string | null>(null);
  const [attestNotice, setAttestNotice] = useState<string | null>(null);

  // Quick Verify Status + Candidate PDF Submission Verifier
  const [verifyCode, setVerifyCode] = useState('OTN-2026-8841');
  const [verifiedTarget, setVerifiedTarget] = useState<OfferRecord | null>(offers[0] ?? null);
  const [subFile, setSubFile] = useState<File | null>(null);
  const [subOfferCode, setSubOfferCode] = useState('');
  const [subVerifying, setSubVerifying] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);
  const [subResult, setSubResult] = useState<VerificationAnalysisResult | null>(null);

  // Manage filter
  const [manageFilter, setManageFilter] = useState<'all' | OfferVerificationStatus>('all');
  const [manageSearch, setManageSearch] = useState('');

  const companyOffers = useMemo(() => {
    return offers.filter(
      (o) =>
        o.companyName.includes('Northstar') ||
        o.companyName.toLowerCase() === (currentUser?.organization.toLowerCase() ?? '')
    );
  }, [offers, currentUser]);

  const unattestedOffers = useMemo(() => {
    return offers.filter((o) => !o.issuerSigned || o.status === 'pending');
  }, [offers]);

  const filteredOffers = useMemo(() => {
    return companyOffers.filter((o) => {
      const matchesStatus = manageFilter === 'all' || o.status === manageFilter;
      const q = manageSearch.trim().toLowerCase();
      const matchesQ =
        !q ||
        o.offerCode.toLowerCase().includes(q) ||
        o.candidateName.toLowerCase().includes(q) ||
        o.roleTitle.toLowerCase().includes(q);
      return matchesStatus && matchesQ;
    });
  }, [companyOffers, manageFilter, manageSearch]);

  const navItems: SidebarNavItem[] = [
    { id: 'overview', label: 'Company Profile', icon: Building2 },
    { id: 'issue', label: 'Issue New Offer', icon: FilePlus2 },
    {
      id: 'attest',
      label: 'Digital Attestation',
      icon: Award,
      badgeCount: unattestedOffers.length,
    },
    { id: 'verify', label: 'Verify Submitted Offer', icon: ShieldCheck },
    { id: 'manage', label: 'Offer Management', icon: FileSpreadsheet },
    { id: 'report-fraud', label: 'Fraud Reporting', icon: Flag },
    { id: 'appeals', label: 'Appeals', icon: Scale },
  ];

  const handleIssueOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setIssueError(null);
    setIssuedReceipt(null);
    setIssuedDupIntel(null);
    setIssuedVerifBanner(null);

    if (candName.trim().length < 2 || !candEmail.includes('@') || roleTitle.trim().length < 2) {
      setIssueError('Candidate name, valid email, and role title are required.');
      return;
    }

    const salaryNum = Number(baseSalary);
    if (!salaryNum || salaryNum < 1000) {
      setIssueError('Enter a valid annual base salary.');
      return;
    }

    if (issueFile && issueFile.size > 10 * 1024 * 1024) {
      setIssueError('Official offer PDF must be 10 MB or smaller.');
      return;
    }

    setIssuing(true);
    try {
      const fileBase64 = issueFile ? await readFileAsBase64(issueFile) : undefined;
      const { offer, duplicateIntelligence, issuerVerification } = await addOffer({
        candidateName: candName.trim(),
        candidateEmail: candEmail.trim(),
        roleTitle: roleTitle.trim(),
        department: department.trim(),
        baseSalary: salaryNum,
        annualCtc: Number(annualCtc) || salaryNum,
        fixedSalary: Number(fixedSalary) || salaryNum,
        variableSalary: Number(variableSalary) || 0,
        joiningDate: joiningDate || undefined,
        hrEmail: hrEmail.trim() || undefined,
        equityGrant: equityGrant.trim(),
        expiryDate,
        fileName: issueFile?.name,
        fileBase64,
        mimeType: issueFile?.type || 'application/pdf',
      });

      setIssuedReceipt(offer);
      if (duplicateIntelligence) setIssuedDupIntel(duplicateIntelligence);
      if (issuerVerification) setIssuedVerifBanner(issuerVerification);
      setCandName('');
      setCandEmail('');
      setRoleTitle('');
      setIssueFile(null);
    } catch (err: any) {
      setIssueError(err?.message || 'Failed to issue signed offer.');
    } finally {
      setIssuing(false);
    }
  };

  const handleAttest = async (offerId: string) => {
    setAttestingId(offerId);
    setAttestNotice(null);
    try {
      const updated = await attestOffer(offerId);
      setAttestNotice(
        `Offer ${updated.offerCode} digitally attested with Ed25519 signature (${updated.signingKeyFingerprint}).`
      );
    } catch (err: any) {
      setAttestNotice(err?.message || 'Attestation failed.');
    } finally {
      setAttestingId(null);
    }
  };

  const handleVerifySubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubError(null);
    if (!subFile) {
      setSubError('Please attach the candidate-submitted offer PDF to verify.');
      return;
    }
    setSubVerifying(true);
    try {
      const fileBase64 = await readFileAsBase64(subFile);
      const res = await verifyCompanySubmission({
        fileName: subFile.name,
        mimeType: subFile.type || 'application/pdf',
        fileBase64,
        expectedOfferCode: subOfferCode.trim() || undefined,
      });
      setSubResult(res);
    } catch (err: any) {
      setSubError(err?.message || 'Failed to verify candidate submission.');
    } finally {
      setSubVerifying(false);
    }
  };

  const statusChartData = [
    {
      status: 'Verified',
      count: companyOffers.filter((o) => o.status === 'verified').length,
    },
    {
      status: 'Pending',
      count: companyOffers.filter((o) => o.status === 'pending').length,
    },
    {
      status: 'Revoked',
      count: companyOffers.filter((o) => o.status === 'revoked').length,
    },
  ];

  return (
    <DashboardLayout
      roleLabel="Company Issuer Workspace"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      primaryAction={{
        label: 'Issue Signed Offer',
        onClick: () => setActiveTab('issue'),
      }}
    >
      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <ResilientImage
                src={currentUser?.avatarUrl ?? ''}
                alt={currentUser?.name ?? 'Company Authority'}
                className="w-16 h-16 rounded-full object-cover border border-slate-700 shrink-0"
              />
              <div className="space-y-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="font-display text-2xl font-bold text-white">
                    {currentUser?.organization}
                  </h1>
                  <StatusIndicator status="verified" />
                </div>
                <div className="text-sm text-slate-300">
                  Signing Authority: {currentUser?.name} ({currentUser?.title})
                </div>
                <div className="text-xs font-mono text-slate-400 flex items-center gap-2">
                  <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Key Fingerprint: ED25519:9A:F1:22:08:CC:4D:71:E9 (Demo)</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('issue')}
              className="px-4 py-2 text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-slate-950 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Issue New Offer
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Issued Active Proofs</div>
              <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                {companyOffers.filter((o) => o.status === 'verified').length}
              </div>
              <div className="mt-1 text-xs text-slate-400">Signed by Company Key</div>
            </div>
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Revoked Offers</div>
              <div className="mt-1 font-mono text-2xl font-bold text-rose-400 tabular-nums">
                {companyOffers.filter((o) => o.status === 'revoked').length}
              </div>
              <div className="mt-1 text-xs text-slate-400">Invalidated on Ledger</div>
            </div>
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Domain Attestation</div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-400">
                DNS TXT Valid
              </div>
              <div className="mt-1 text-xs text-slate-400">northstar-cloud.demo</div>
            </div>
          </div>

          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
            <h2 className="font-display text-base font-semibold text-white">
              Issued Offer Status Distribution (Demo)
            </h2>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="status" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Offers" fill="#22d3ee" radius={[4, 4, 0, 0]} barSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* ISSUE NEW OFFER TAB */}
      {activeTab === 'issue' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 p-6 sm:p-8 rounded-xl bg-[#0C1529] border border-slate-800 space-y-5">
            <div>
              <h1 className="font-display text-xl font-bold text-white">
                Issue Cryptographically Signed Offer
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                Generates a SHA-256 document fingerprint and anchors it to your company ledger.
              </p>
            </div>

            <form onSubmit={handleIssueOffer} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Candidate Full Name
                  </label>
                  <input
                    type="text"
                    value={candName}
                    onChange={(e) => setCandName(e.target.value)}
                    placeholder="e.g. Maya Lin"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Candidate Email
                  </label>
                  <input
                    type="email"
                    value={candEmail}
                    onChange={(e) => setCandEmail(e.target.value)}
                    placeholder="maya.lin@demo-mail.example"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">Role Title</label>
                  <input
                    type="text"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="e.g. Principal Security Architect"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">Department</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Annual Base Salary (USD)
                  </label>
                  <input
                    type="number"
                    value={baseSalary}
                    onChange={(e) => {
                      setBaseSalary(e.target.value);
                      setFixedSalary(e.target.value);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white font-mono focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Annual CTC (USD)
                  </label>
                  <input
                    type="number"
                    value={annualCtc}
                    onChange={(e) => setAnnualCtc(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white font-mono focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Fixed Salary (USD)
                  </label>
                  <input
                    type="number"
                    value={fixedSalary}
                    onChange={(e) => setFixedSalary(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white font-mono focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Variable / Target Bonus (USD)
                  </label>
                  <input
                    type="number"
                    value={variableSalary}
                    onChange={(e) => setVariableSalary(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white font-mono focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white font-mono focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Official HR Contact Email
                  </label>
                  <input
                    type="email"
                    value={hrEmail}
                    onChange={(e) => setHrEmail(e.target.value)}
                    placeholder="hr@northstar-cloud.demo"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Offer Expiration Date
                  </label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white font-mono focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">Equity Grant</label>
                  <input
                    type="text"
                    value={equityGrant}
                    onChange={(e) => setEquityGrant(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-200">
                  Official Offer Letter PDF (Optional · Auto-generates signed PDF if omitted)
                </label>
                <label className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-[#060B18] border border-dashed border-slate-700 hover:border-cyan-400 cursor-pointer text-xs text-slate-300">
                  <Upload className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span className="truncate">
                    {issueFile
                      ? `${issueFile.name} (${(issueFile.size / 1024).toFixed(1)} KB)`
                      : 'Attach signed PDF offer letter (up to 10 MB)...'}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => setIssueFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>

              {issueError && <p className="text-xs text-rose-400">{issueError}</p>}

              <button
                type="submit"
                disabled={issuing}
                className="px-6 py-2.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors"
              >
                {issuing ? 'Signing & Anchoring...' : 'Sign & Issue Offer Proof'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
              <h2 className="font-display text-base font-semibold text-white">
                Cryptographic Proof Receipt
              </h2>
              {issuedReceipt ? (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Offer {issuedReceipt.offerCode} signed with Ed25519 & candidate notified.
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between text-slate-400">
                      <span>Candidate</span>
                      <span className="text-white font-medium">{issuedReceipt.candidateName}</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>Role</span>
                      <span className="text-white">{issuedReceipt.roleTitle}</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>Annual CTC / Base</span>
                      <span className="font-mono text-white tabular-nums">
                        {issuedReceipt.annualCtc !== undefined && issuedReceipt.annualCtc !== null
                          ? `$${issuedReceipt.annualCtc.toLocaleString()}`
                          : issuedReceipt.baseSalary !== null
                          ? `$${issuedReceipt.baseSalary.toLocaleString()}`
                          : 'Masked'}
                      </span>
                    </div>
                    {issuedReceipt.joiningDate && (
                      <div className="flex justify-between text-slate-400">
                        <span>Joining Date</span>
                        <span className="font-mono text-white">{issuedReceipt.joiningDate}</span>
                      </div>
                    )}
                    {issuedReceipt.hrEmail && (
                      <div className="flex justify-between text-slate-400">
                        <span>HR Contact</span>
                        <span className="font-mono text-cyan-300">{issuedReceipt.hrEmail}</span>
                      </div>
                    )}
                  </div>
                  <TrustPassportCard
                    passportId={issuedReceipt.passportId}
                    offerCode={issuedReceipt.offerCode}
                    companyName={issuedReceipt.companyName}
                    companyDomain={issuedReceipt.companyDomain}
                    roleTitle={issuedReceipt.roleTitle}
                    sha256Hash={issuedReceipt.sha256Hash}
                    issuerConfirmationStatus={issuedReceipt.issuerConfirmationStatus}
                    signatureVerified={Boolean(issuedReceipt.signatureVerified)}
                    signingKeyFingerprint={issuedReceipt.signingKeyFingerprint}
                    lifecycleTimeline={issuedReceipt.lifecycleTimeline}
                    onOpenPublicPassport={openPassportView}
                  />
                </div>
              ) : (
                <p className="text-xs text-slate-400 leading-relaxed">
                  Complete the issuance form to generate a verifiable Offer ID, SHA-256 PDF
                  fingerprint, Ed25519 signature, and scannable Trust Passport. Newly issued offers
                  notify the candidate and appear immediately in Offer Management.
                </p>
              )}
            </div>

            {issuedVerifBanner && <IssuerVerificationBanner verification={issuedVerifBanner} />}
            {issuedDupIntel && <DuplicateOfferPanel intelligence={issuedDupIntel} />}
          </div>
        </div>
      )}

      {/* DIGITAL ATTESTATION TAB */}
      {activeTab === 'attest' && (
        <div className="space-y-5">
          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-2">
            <h1 className="font-display text-xl font-bold text-white">
              Digital Attestation & Ed25519 Signing Authority
            </h1>
            <p className="text-sm text-slate-300">
              Only authorized company representatives can digitally attest offers with the registered
              Ed25519 key. AI risk scores and SHA-256 hashes alone never grant Issuer Verified status.
            </p>
            {attestNotice && (
              <div className="mt-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
                {attestNotice}
              </div>
            )}
          </div>

          <div className="space-y-3">
            {offers.map((o) => {
              const needsAttest = !o.issuerSigned || o.status === 'pending';
              return (
                <div
                  key={o.id}
                  className="p-5 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-xs text-cyan-300">{o.offerCode}</span>
                      <span className="text-sm font-semibold text-white">{o.candidateName}</span>
                      <StatusIndicator status={o.status} />
                    </div>
                    <div className="text-xs text-slate-300">
                      {o.companyName} · {o.roleTitle} · Issued {o.issuedDate}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Key: {o.signingKeyFingerprint || 'Unassigned'} · Attested by:{' '}
                      {o.attestedBy || (o.issuerSigned ? o.companyName : 'Pending Attestation')}
                      {o.attestedAt ? ` (${o.attestedAt})` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openPassportView(o.passportId)}
                      className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-cyan-300"
                    >
                      View Passport
                    </button>
                    <button
                      type="button"
                      disabled={attestingId === o.id}
                      onClick={() => handleAttest(o.id)}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                        needsAttest
                          ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                          : 'bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      {attestingId === o.id
                        ? 'Signing...'
                        : needsAttest
                        ? 'Sign & Digitally Attest'
                        : 'Re-Attest Signature'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VERIFY OFFER STATUS & CANDIDATE-SUBMITTED OFFER VERIFIER TAB */}
      {activeTab === 'verify' && (
        <div className="space-y-6">
          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
            <div>
              <h1 className="font-display text-xl font-bold text-white">
                Verify Candidate-Submitted Offers
              </h1>
              <p className="text-sm text-slate-300 mt-1">
                Upload a candidate-submitted offer letter PDF to validate company identity, Offer ID,
                SHA-256 fingerprint, Ed25519 signature, and Duplicate Offer Intelligence.
              </p>
            </div>

            <form onSubmit={handleVerifySubmission} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-6 space-y-1.5">
                <label className="block text-xs font-medium text-slate-200">
                  Candidate-Submitted Offer PDF
                </label>
                <label className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 hover:border-cyan-400 cursor-pointer text-xs text-slate-300">
                  <Upload className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span className="truncate">
                    {subFile ? subFile.name : 'Select PDF submitted by candidate...'}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => setSubFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
              <div className="md:col-span-3 space-y-1.5">
                <label className="block text-xs font-medium text-slate-200">
                  Expected Offer ID (Optional)
                </label>
                <input
                  type="text"
                  value={subOfferCode}
                  onChange={(e) => setSubOfferCode(e.target.value)}
                  placeholder="OTN-2026-8841"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-xs font-mono text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={subVerifying}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-semibold text-xs"
                >
                  {subVerifying ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <span>Verify Submission</span>
                  )}
                </button>
              </div>
            </form>
            {subError && <p className="text-xs text-rose-400">{subError}</p>}
          </div>

          {subResult && (
            <div className="space-y-5">
              <IssuerVerificationBanner verification={subResult.issuerVerification} />
              <FraudDetectorResultsCard analysis={subResult} />
              <DuplicateOfferPanel intelligence={subResult.duplicateIntelligence} />
            </div>
          )}

          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
            <h2 className="font-display text-base font-bold text-white">
              Quick Issued Offer Code Lookup
            </h2>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                placeholder="Enter Offer Code (e.g. OTN-2026-8841)"
                className="flex-1 px-4 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-sm text-white font-mono focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const found = offers.find(
                    (o) => o.offerCode.toLowerCase() === verifyCode.trim().toLowerCase()
                  );
                  setVerifiedTarget(found ?? null);
                }}
                className="px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 font-semibold text-sm"
              >
                Check Ledger
              </button>
            </div>

            {verifiedTarget ? (
              <div className="p-5 rounded-lg bg-[#060B18] border border-slate-800 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-mono text-sm text-cyan-300">
                    {verifiedTarget.offerCode}
                  </span>
                  <StatusIndicator status={verifiedTarget.status} />
                </div>
                <div className="text-sm font-semibold text-white">
                  {verifiedTarget.candidateName} · {verifiedTarget.roleTitle}
                </div>
                <div className="text-xs text-slate-400">
                  Issued {verifiedTarget.issuedDate} · Expires {verifiedTarget.expiryDate}
                  {verifiedTarget.attestedBy ? ` · Attested by ${verifiedTarget.attestedBy}` : ''}
                </div>
                <CopyHashButton value={verifiedTarget.sha256Hash} />
              </div>
            ) : (
              <p className="text-xs text-amber-400">
                No offer found matching that code in the demo ledger.
              </p>
            )}
          </div>
        </div>
      )}

      {/* OFFER MANAGEMENT TAB */}
      {activeTab === 'manage' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0C1529] border border-slate-800 w-fit">
              {(['all', 'verified', 'pending', 'revoked'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setManageFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                    manageFilter === st
                      ? 'bg-cyan-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manageSearch}
                onChange={(e) => setManageSearch(e.target.value)}
                placeholder="Filter issued offers..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0C1529] border border-slate-800 text-xs text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#0C1529] border border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-3.5 px-4 font-medium">Offer Code</th>
                  <th className="py-3.5 px-4 font-medium">Candidate</th>
                  <th className="py-3.5 px-4 font-medium">Role</th>
                  <th className="py-3.5 px-4 font-medium">Base Salary</th>
                  <th className="py-3.5 px-4 font-medium">Status</th>
                  <th className="py-3.5 px-4 font-medium">Fingerprint</th>
                  <th className="py-3.5 px-4 font-medium text-right">Governance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredOffers.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-900/50">
                    <td className="py-3.5 px-4 font-mono text-cyan-300 whitespace-nowrap">
                      {o.offerCode}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-white">{o.candidateName}</div>
                      <div className="text-slate-400">{o.candidateEmail}</div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-200">{o.roleTitle}</td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-white">
                      {o.baseSalary !== null ? `$${o.baseSalary.toLocaleString()}` : 'Masked'}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator status={o.status} />
                    </td>
                    <td className="py-3.5 px-4">
                      <CopyHashButton value={o.sha256Hash} compact />
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openPassportView(o.passportId)}
                        className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 font-medium"
                      >
                        Passport
                      </button>
                      {!o.issuerSigned || o.status === 'pending' ? (
                        <button
                          type="button"
                          onClick={() => handleAttest(o.id)}
                          className="px-3 py-1.5 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold"
                        >
                          Sign & Attest
                        </button>
                      ) : null}
                      {o.status !== 'revoked' ? (
                        <button
                          type="button"
                          onClick={() => updateOfferStatus(o.id, 'revoked')}
                          className="px-3 py-1.5 rounded-md bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/30 text-rose-300 font-medium"
                        >
                          Revoke
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => updateOfferStatus(o.id, 'verified')}
                          className="px-3 py-1.5 rounded-md bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/30 text-emerald-300 font-medium"
                        >
                          Restore
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* FRAUD REPORTING TAB */}
      {activeTab === 'report-fraud' && <FraudReportingCenter compactHeader />}

      {/* APPEALS TAB */}
      {activeTab === 'appeals' && <AppealsPortalPanel />}
    </DashboardLayout>
  );
};

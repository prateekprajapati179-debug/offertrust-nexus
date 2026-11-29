import React, { useMemo, useState } from 'react';
import {
  Building2,
  Copy,
  Download,
  ExternalLink,
  FileSearch,
  Flag,
  History,
  Loader2,
  Lock,
  Scale,
  Search,
  Send,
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
import { FraudDetectorResultsCard, IssuerVerificationBanner } from '../components/AiFraudDetectorPanel';
import { DuplicateOfferPanel } from '../components/DuplicateOfferPanel';
import { FraudReportingCenter } from '../components/FraudReportingCenter';
import { AppealsPortalPanel } from '../components/AppealsPortalPanel';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import type { OfferRecord, VerificationAnalysisResult } from '../types';

const HR_MONTHLY_VOLUME = [
  { month: 'Jul', checks: 14 },
  { month: 'Aug', checks: 19 },
  { month: 'Sep', checks: 23 },
  { month: 'Oct', checks: 31 },
  { month: 'Nov', checks: 28 },
];

export const HrDashboard: React.FC = () => {
  const {
    currentUser,
    offers,
    accessRequests,
    createAccessRequest,
    verificationHistory,
    hrLookupOffer,
    verifyCompanySubmission,
    duplicateAlerts,
    openPassportView,
  } = useOfferTrust();

  const [activeTab, setActiveTab] = useState('overview');

  // Verify Candidate Offer state
  const [lookupInput, setLookupInput] = useState('OTN-2026-8841');
  const [checkedOffer, setCheckedOffer] = useState<OfferRecord | null>(offers[0] ?? null);
  const [notFoundMsg, setNotFoundMsg] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  // HR PDF Verification state
  const [hrPdfFile, setHrPdfFile] = useState<File | null>(null);
  const [hrPdfOfferCode, setHrPdfOfferCode] = useState('');
  const [hrPdfAnalyzing, setHrPdfAnalyzing] = useState(false);
  const [hrPdfError, setHrPdfError] = useState<string | null>(null);
  const [hrPdfResult, setHrPdfResult] = useState<VerificationAnalysisResult | null>(null);

  // Salary Access Request Form state
  const [reqOfferCode, setReqOfferCode] = useState('OTN-2026-8841');
  const [reqPurpose, setReqPurpose] = useState(
    'Competing offer alignment check for senior engineering hiring committee.'
  );
  const [reqFeedback, setReqFeedback] = useState<string | null>(null);

  // History filter
  const [historyFilter, setHistoryFilter] = useState<'all' | 'verified' | 'flagged'>('all');
  const [historySearch, setHistorySearch] = useState('');

  const navItems: SidebarNavItem[] = [
    { id: 'overview', label: 'Organization Profile', icon: Building2 },
    { id: 'verify', label: 'Verify Candidate Offer', icon: FileSearch },
    {
      id: 'requests',
      label: 'Salary Access Requests',
      icon: Send,
      badgeCount: accessRequests.filter((r) => r.status === 'pending').length,
    },
    { id: 'history', label: 'Verification History', icon: History },
    {
      id: 'duplicates',
      label: 'Duplicate Alerts',
      icon: Copy,
      badgeCount: duplicateAlerts.length,
    },
    { id: 'report-fraud', label: 'Fraud Reporting', icon: Flag },
    { id: 'appeals', label: 'Appeals', icon: Scale },
  ];

  const handleHrPdfVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setHrPdfError(null);
    if (!hrPdfFile) {
      setHrPdfError('Please select a candidate offer PDF file to analyze.');
      return;
    }
    setHrPdfAnalyzing(true);
    try {
      const buf = await hrPdfFile.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
      const result = await verifyCompanySubmission({
        fileName: hrPdfFile.name,
        mimeType: hrPdfFile.type || 'application/pdf',
        fileBase64: btoa(bin),
        expectedOfferCode: hrPdfOfferCode.trim() || undefined,
      });
      setHrPdfResult(result);
    } catch (err: any) {
      setHrPdfError(err?.message || 'Unable to verify candidate PDF submission.');
    } finally {
      setHrPdfAnalyzing(false);
    }
  };

  const handleRunLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotFoundMsg(null);
    setLookingUp(true);
    try {
      const match = await hrLookupOffer(lookupInput);
      setCheckedOffer(match);
    } catch (err: any) {
      setCheckedOffer(null);
      setNotFoundMsg(
        err?.message ||
          'No offer record matched that Offer Code or SHA-256 fingerprint in the synthetic demo registry.'
      );
    } finally {
      setLookingUp(false);
    }
  };

  const handleCreateAccessRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqFeedback(null);
    try {
      await createAccessRequest({
        offerCode: reqOfferCode.trim(),
        purpose: reqPurpose.trim() || 'Offer compensation verification',
      });
      setReqFeedback(`Salary access request sent to candidate for ${reqOfferCode.trim()}.`);
      setTimeout(() => setReqFeedback(null), 3000);
    } catch (err: any) {
      setReqFeedback(err?.message || 'Failed to submit salary access request.');
    }
  };

  const filteredHistory = useMemo(() => {
    return verificationHistory.filter((item) => {
      const matchesStatus = historyFilter === 'all' || item.result === historyFilter;
      const q = historySearch.trim().toLowerCase();
      const matchesQuery =
        !q ||
        item.offerCode.toLowerCase().includes(q) ||
        item.candidateName.toLowerCase().includes(q) ||
        item.issuingCompany.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [verificationHistory, historyFilter, historySearch]);

  const exportHistoryCsv = () => {
    const header = 'OfferCode,Candidate,IssuingCompany,VerifiedAt,Result,RiskScore,SalaryDisclosed\n';
    const rows = filteredHistory
      .map(
        (h) =>
          `${h.offerCode},"${h.candidateName}","${h.issuingCompany}","${h.verifiedAt}",${h.result},${h.riskScore},${h.salaryDisclosed}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'offertrust_hr_verification_history_demo.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardLayout
      roleLabel="HR Verifier Workspace"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      primaryAction={{
        label: 'Verify Candidate Offer',
        onClick: () => setActiveTab('verify'),
      }}
    >
      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <ResilientImage
                src={currentUser?.avatarUrl ?? ''}
                alt={currentUser?.name ?? 'HR Representative'}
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
                  {currentUser?.name} · {currentUser?.title}
                </div>
                <div className="text-xs text-slate-400">
                  Authorized HR Verification Desk · {currentUser?.email}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('verify')}
              className="px-4 py-2 text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-slate-950 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Launch Offer Check
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Verifications Logged</div>
              <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                {verificationHistory.length}
              </div>
              <div className="mt-1 text-xs text-slate-400">Session & Demo Ledger</div>
            </div>
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Approved Salary Disclosures</div>
              <div className="mt-1 font-mono text-2xl font-bold text-cyan-300 tabular-nums">
                {accessRequests.filter((r) => r.status === 'approved_full').length}
              </div>
              <div className="mt-1 text-xs text-slate-400">Explicit Candidate Consent</div>
            </div>
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Tampered Offers Blocked</div>
              <div className="mt-1 font-mono text-2xl font-bold text-rose-400 tabular-nums">
                {verificationHistory.filter((v) => v.result === 'flagged').length}
              </div>
              <div className="mt-1 text-xs text-slate-400">Automated Integrity Guard</div>
            </div>
          </div>

          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Monthly Verification Checks (Synthetic Demo)
              </h2>
              <p className="text-xs text-slate-400">
                Volume of candidate offer authenticity inspections performed by your organization
              </p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={HR_MONTHLY_VOLUME}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="checks" name="Verified Checks (Demo)" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* VERIFY CANDIDATE OFFER TAB */}
      {activeTab === 'verify' && (
        <div className="space-y-6">
          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
            <div className="space-y-1">
              <h1 className="font-display text-xl font-bold text-white">
                Candidate Offer Verification Interface
              </h1>
              <p className="text-sm text-slate-300">
                Enter an Offer Code (e.g. <span className="font-mono text-cyan-300">OTN-2026-8841</span> or{' '}
                <span className="font-mono text-cyan-300">OTN-2026-4118</span>) or full SHA-256 hash.
              </p>
            </div>

            <form onSubmit={handleRunLookup} className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="Offer Code or 64-character SHA-256 fingerprint"
                className="flex-1 px-4 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white font-mono"
              />
              <button
                type="submit"
                disabled={lookingUp}
                className="px-6 py-2.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
              >
                {lookingUp ? 'Checking Backend Vault...' : 'Verify Proof'}
              </button>
            </form>

            {notFoundMsg && <p className="text-xs text-rose-400">{notFoundMsg}</p>}
          </div>

          {checkedOffer && (
            <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm text-cyan-300">
                      {checkedOffer.offerCode}
                    </span>
                    <StatusIndicator status={checkedOffer.status} />
                  </div>
                  <h2 className="font-display text-xl font-bold text-white">
                    {checkedOffer.candidateName} — {checkedOffer.roleTitle}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Issuing Entity: {checkedOffer.companyName} ({checkedOffer.companyDomain})
                  </p>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-400">Risk Score</div>
                  <div
                    className={`font-mono text-2xl font-bold tabular-nums ${
                      checkedOffer.riskScore < 20 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {checkedOffer.riskScore} / 100
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-lg bg-[#060B18] border border-slate-800 space-y-1">
                  <div className="text-xs text-slate-400">Issued Date</div>
                  <div className="font-mono text-sm text-white">{checkedOffer.issuedDate}</div>
                </div>
                <div className="p-4 rounded-lg bg-[#060B18] border border-slate-800 space-y-1">
                  <div className="text-xs text-slate-400">Base Salary Visibility (Backend SalaryShield)</div>
                  {checkedOffer.baseSalary !== null && !checkedOffer.salaryRedacted ? (
                    <div className="space-y-0.5">
                      <div className="font-mono text-sm font-semibold text-emerald-400">
                        ${checkedOffer.baseSalary.toLocaleString()} {checkedOffer.currency}
                      </div>
                      {checkedOffer.equityGrant && (
                        <div className="text-[11px] text-slate-300">{checkedOffer.equityGrant}</div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-amber-300">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>Masked by Backend SalaryShield</span>
                    </div>
                  )}
                </div>
                <div className="p-4 rounded-lg bg-[#060B18] border border-slate-800 space-y-1.5">
                  <div className="text-xs text-slate-400">SHA-256 Digest & Passport</div>
                  <CopyHashButton value={checkedOffer.sha256Hash} compact />
                  <button
                    type="button"
                    onClick={() => openPassportView(checkedOffer.passportId)}
                    className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200 mt-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open Public QR Passport ({checkedOffer.passportId})</span>
                  </button>
                </div>
              </div>

              {(checkedOffer.salaryRedacted || checkedOffer.baseSalary === null) && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-slate-900/70 border border-slate-800">
                  <div className="text-xs text-slate-300">
                    Need to verify compensation figures? Send a time-bound salary access request to{' '}
                    <span className="font-semibold text-white">{checkedOffer.candidateName}</span>.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setReqOfferCode(checkedOffer.offerCode);
                      setActiveTab('requests');
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-cyan-400 text-slate-950 hover:bg-cyan-300 whitespace-nowrap shrink-0"
                  >
                    Request Salary Access
                  </button>
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="text-xs font-semibold text-slate-200">
                  Cryptographic Findings
                </div>
                {checkedOffer.explanationNotes.map((note, idx) => (
                  <div key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                    <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                    <span>{note}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Upload Candidate Offer PDF for AI Fraud Detector & Duplicate Check */}
          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Analyze Candidate-Submitted Offer PDF
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspect a candidate PDF against registered issuer fingerprints, Ed25519 signatures,
                Duplicate Offer Intelligence, and AI Fraud Detector checks.
              </p>
            </div>
            <form onSubmit={handleHrPdfVerify} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-6 space-y-1">
                <label className="block text-xs font-medium text-slate-200">Candidate PDF File</label>
                <label className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#060B18] border border-slate-700 hover:border-cyan-400 cursor-pointer text-xs text-slate-300">
                  <Upload className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span className="truncate">
                    {hrPdfFile ? hrPdfFile.name : 'Choose PDF offer letter...'}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => setHrPdfFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
              <div className="md:col-span-3 space-y-1">
                <label className="block text-xs font-medium text-slate-200">
                  Expected Offer ID (Optional)
                </label>
                <input
                  type="text"
                  value={hrPdfOfferCode}
                  onChange={(e) => setHrPdfOfferCode(e.target.value)}
                  placeholder="OTN-2026-8841"
                  className="w-full px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 text-xs font-mono text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={hrPdfAnalyzing}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-semibold text-xs"
                >
                  {hrPdfAnalyzing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Inspecting...</span>
                    </>
                  ) : (
                    <span>Verify Submitted PDF</span>
                  )}
                </button>
              </div>
            </form>
            {hrPdfError && <p className="text-xs text-rose-400">{hrPdfError}</p>}
          </div>

          {hrPdfResult && (
            <div className="space-y-5">
              <IssuerVerificationBanner verification={hrPdfResult.issuerVerification} />
              <FraudDetectorResultsCard analysis={hrPdfResult} />
              <DuplicateOfferPanel intelligence={hrPdfResult.duplicateIntelligence} />
            </div>
          )}
        </div>
      )}

      {/* SALARY ACCESS REQUESTS TAB */}
      {activeTab === 'requests' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
            <h2 className="font-display text-lg font-bold text-white">
              New Salary Access Request
            </h2>
            <p className="text-xs text-slate-400">
              Candidates receive an instant notification and can approve full disclosure or keep
              salary masked.
            </p>
            <form onSubmit={handleCreateAccessRequest} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-200">Offer Code</label>
                <select
                  value={reqOfferCode}
                  onChange={(e) => setReqOfferCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white font-mono"
                >
                  {offers.map((o) => (
                    <option key={o.id} value={o.offerCode}>
                      {o.offerCode} — {o.candidateName} ({o.companyName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-200">
                  Justification / Purpose
                </label>
                <textarea
                  rows={3}
                  value={reqPurpose}
                  onChange={(e) => setReqPurpose(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              {reqFeedback && <p className="text-xs text-emerald-400">{reqFeedback}</p>}
              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs transition-colors"
              >
                Submit Access Request
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <h2 className="font-display text-lg font-bold text-white">Sent Access Requests</h2>
            {accessRequests.map((req) => (
              <div
                key={req.id}
                className="p-5 rounded-xl bg-[#0C1529] border border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs text-cyan-300">{req.offerCode}</span>
                    <span className="text-sm font-semibold text-white">{req.candidateName}</span>
                  </div>
                  <StatusIndicator status={req.status} />
                </div>
                <p className="text-xs text-slate-300">{req.purpose}</p>
                <div className="text-[11px] text-slate-400 font-mono">
                  Requested {req.requestedAt} · Expires {req.expiresAt}
                </div>
                {req.history && req.history.length > 0 && (
                  <div className="pt-2 border-t border-slate-800/80 space-y-1">
                    {req.history.slice(-2).map((h) => (
                      <div key={h.id} className="text-[11px] text-slate-400">
                        <span className="font-mono text-cyan-300 uppercase mr-1.5">{h.action}</span>
                        {h.detail} ({h.timestamp})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VERIFICATION HISTORY TAB */}
      {activeTab === 'history' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0C1529] border border-slate-800">
                {(['all', 'verified', 'flagged'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setHistoryFilter(f)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                      historyFilter === f
                        ? 'bg-cyan-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={exportHistoryCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search history..."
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
                  <th className="py-3.5 px-4 font-medium">Issuing Organization</th>
                  <th className="py-3.5 px-4 font-medium">Verified At</th>
                  <th className="py-3.5 px-4 font-medium">Risk</th>
                  <th className="py-3.5 px-4 font-medium">Result</th>
                  <th className="py-3.5 px-4 font-medium">Salary Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredHistory.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-900/50">
                    <td className="py-3.5 px-4 font-mono text-cyan-300 whitespace-nowrap">
                      {h.offerCode}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-white">{h.candidateName}</td>
                    <td className="py-3.5 px-4 text-slate-300">{h.issuingCompany}</td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {h.verifiedAt}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-200">
                      {h.riskScore}/100
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator status={h.result} />
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">
                      {h.salaryDisclosed ? 'Disclosed' : 'Masked'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DUPLICATE ALERTS TAB */}
      {activeTab === 'duplicates' && (
        <div className="space-y-4">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-white">
              Duplicate Offer Intelligence Alerts
            </h1>
            <p className="text-sm text-slate-300">
              Review exact and potential duplicate submissions flagged across verification checks.
              Duplicates are flagged for HR review and never imply automatic fraud.
            </p>
          </div>
          {duplicateAlerts.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#0C1529] border border-slate-800 text-center text-xs text-slate-400">
              No duplicate alerts logged yet.
            </div>
          ) : (
            <div className="space-y-3">
              {duplicateAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="p-5 rounded-xl bg-[#0C1529] border border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-sm font-bold text-amber-300">{alert.headline}</span>
                    <span className="font-mono text-xs text-cyan-300 tabular-nums">
                      {alert.similarityPercentage}% Similarity
                    </span>
                  </div>
                  <div className="text-xs text-slate-300">
                    Original: <span className="font-mono text-white">{alert.originalOfferId}</span>{' '}
                    · Submitted:{' '}
                    <span className="font-mono text-white">{alert.duplicateOfferId}</span> ·{' '}
                    {alert.companyName}
                  </div>
                  {alert.differencesDetected.length > 0 && (
                    <div className="text-xs text-slate-400">
                      Differences: {alert.differencesDetected.join(' · ')}
                    </div>
                  )}
                  <div className="text-[11px] text-slate-400">{alert.advisoryNote}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FRAUD REPORTING TAB */}
      {activeTab === 'report-fraud' && <FraudReportingCenter compactHeader />}

      {/* APPEALS TAB */}
      {activeTab === 'appeals' && <AppealsPortalPanel />}
    </DashboardLayout>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Flag,
  History,
  Lock,
  Scale,
  Search,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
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
import { OfferDnaPanel } from '../components/OfferDnaPanel';
import { ResilientImage } from '../components/ResilientImage';
import { CopyHashButton, StatusIndicator } from '../components/StatusIndicator';
import { TrustPassportCard } from '../components/TrustPassportCard';
import { AiFraudDetectorPanel, IssuerVerificationBanner } from '../components/AiFraudDetectorPanel';
import { DuplicateOfferPanel } from '../components/DuplicateOfferPanel';
import { FraudReportingCenter } from '../components/FraudReportingCenter';
import { AppealsPortalPanel } from '../components/AppealsPortalPanel';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import type {
  DuplicateOfferIntelligence,
  IssuerDigitalVerification,
  OfferRecord,
  OfferVerificationStatus,
} from '../types';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export const CandidateDashboard: React.FC = () => {
  const {
    currentUser,
    offers,
    addOffer,
    privacySettings,
    updatePrivacySettings,
    accessRequests,
    respondToAccessRequest,
    openPassportView,
    submitAppeal,
    duplicateAlerts,
  } = useOfferTrust();

  const [activeTab, setActiveTab] = useState('overview');
  const [statusFilter, setStatusFilter] = useState<'all' | OfferVerificationStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOffer, setSelectedOffer] = useState<OfferRecord | null>(null);

  // Upload Offer Form state
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploadCompany, setUploadCompany] = useState('');
  const [uploadRole, setUploadRole] = useState('');
  const [uploadSalary, setUploadSalary] = useState('');
  const [uploadEquity, setUploadEquity] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [uploadDuplicateIntel, setUploadDuplicateIntel] =
    useState<DuplicateOfferIntelligence | null>(null);
  const [uploadIssuerVerif, setUploadIssuerVerif] =
    useState<IssuerDigitalVerification | null>(null);
  const [uploading, setUploading] = useState(false);

  // Privacy local state
  const [localPrivacy, setLocalPrivacy] = useState(privacySettings);
  const [privacySaved, setPrivacySaved] = useState(false);

  // Appeal form state
  const [appealReason, setAppealReason] = useState('');
  const [appealMsg, setAppealMsg] = useState<string | null>(null);

  useEffect(() => {
    setLocalPrivacy(privacySettings);
  }, [privacySettings]);

  const activeSelectedOffer = useMemo(
    () => (selectedOffer ? offers.find((o) => o.id === selectedOffer.id) ?? selectedOffer : null),
    [offers, selectedOffer]
  );

  const candidateOffers = useMemo(() => {
    return offers.filter(
      (o) =>
        o.candidateEmail.toLowerCase() === (currentUser?.email.toLowerCase() ?? '') ||
        o.candidateName === 'Aarav Mehta'
    );
  }, [offers, currentUser]);

  const filteredOffers = useMemo(() => {
    return candidateOffers.filter((o) => {
      const matchesStatus = statusFilter === 'all' || o.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        o.companyName.toLowerCase().includes(q) ||
        o.roleTitle.toLowerCase().includes(q) ||
        o.offerCode.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [candidateOffers, statusFilter, searchQuery]);

  const pendingRequestsCount = accessRequests.filter((r) => r.status === 'pending').length;

  const candidateDuplicateAlerts = useMemo(() => {
    const candidateOfferCodes = new Set(candidateOffers.map((o) => o.offerCode));
    return duplicateAlerts.filter(
      (d) =>
        d.candidateName.toLowerCase() === (currentUser?.name.toLowerCase() ?? '') ||
        candidateOfferCodes.has(d.originalOfferId) ||
        candidateOfferCodes.has(d.duplicateOfferId)
    );
  }, [duplicateAlerts, candidateOffers, currentUser]);

  const navItems: SidebarNavItem[] = [
    { id: 'overview', label: 'Profile Overview', icon: UserCheck },
    { id: 'upload', label: 'Upload Offer', icon: Upload },
    { id: 'fraud-detector', label: 'AI Fraud Detector', icon: Bot },
    {
      id: 'duplicates',
      label: 'Duplicate Detection',
      icon: Copy,
      badgeCount: candidateDuplicateAlerts.length,
    },
    { id: 'history', label: 'Verification & History', icon: History },
    { id: 'privacy', label: 'Salary Privacy', icon: Lock },
    {
      id: 'requests',
      label: 'HR Access Requests',
      icon: Users,
      badgeCount: pendingRequestsCount,
    },
    { id: 'report-fraud', label: 'Fraud Reporting', icon: Flag },
    { id: 'appeals', label: 'Appeals', icon: Scale },
  ];

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setUploadSuccess(null);
    setUploadDuplicateIntel(null);
    setUploadIssuerVerif(null);

    if (uploadCompany.trim().length < 2 || uploadRole.trim().length < 2) {
      setUploadError('Company name and role title are required.');
      return;
    }

    const numericSalary = Number(uploadSalary);
    if (!numericSalary || numericSalary < 1000) {
      setUploadError('Please enter a valid annual base salary.');
      return;
    }

    setUploading(true);
    try {
      let fileBase64: string | undefined;
      if (uploadFile) {
        const buf = await uploadFile.arrayBuffer();
        fileBase64 = arrayBufferToBase64(buf);
      }

      const { offer, duplicateOf, duplicateIntelligence, issuerVerification } = await addOffer({
        companyName: uploadCompany.trim(),
        roleTitle: uploadRole.trim(),
        baseSalary: numericSalary,
        equityGrant: uploadEquity.trim() || '10,000 RSUs / 4-yr vest',
        fileName: uploadFile?.name ?? `${uploadCompany.trim().replace(/\s+/g, '_')}_Offer.pdf`,
        fileBase64,
        mimeType: uploadFile?.type || 'application/pdf',
      });

      if (duplicateIntelligence) setUploadDuplicateIntel(duplicateIntelligence);
      if (issuerVerification) setUploadIssuerVerif(issuerVerification);

      setUploadSuccess(
        duplicateOf
          ? `Offer ${offer.offerCode} anchored — Duplicate Offer Intelligence flagged a match with ${duplicateOf} for review.`
          : `Offer ${offer.offerCode} anchored with SHA-256 fingerprint ${offer.sha256Hash.slice(0, 12)}...`
      );
      setUploadCompany('');
      setUploadRole('');
      setUploadSalary('');
      setUploadEquity('');
      setUploadFile(null);
    } catch (err: any) {
      setUploadError(err?.message || 'Failed to anchor offer to backend vault.');
    } finally {
      setUploading(false);
    }
  };

  const handleSavePrivacy = async () => {
    await updatePrivacySettings(localPrivacy);
    setPrivacySaved(true);
    setTimeout(() => setPrivacySaved(false), 2500);
  };

  const handleSubmitAppeal = async (offerCode: string) => {
    setAppealMsg(null);
    if (appealReason.trim().length < 10) {
      setAppealMsg('Please enter at least 10 characters explaining your appeal.');
      return;
    }
    try {
      await submitAppeal({ offerCode, reason: appealReason.trim() });
      setAppealReason('');
      setAppealMsg('Appeal recorded on TrustLedger and routed to governance review.');
    } catch (err: any) {
      setAppealMsg(err?.message || 'Failed to submit appeal.');
    }
  };

  const chartData = candidateOffers.map((o) => ({
    name: o.offerCode,
    baseSalary: o.baseSalary ?? 0,
    signingBonus: o.signingBonus ?? 0,
  }));

  return (
    <DashboardLayout
      roleLabel="Candidate Workspace"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      primaryAction={{
        label: 'Upload New Offer',
        onClick: () => setActiveTab('upload'),
      }}
    >
      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Profile Header Card */}
          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <ResilientImage
                src={currentUser?.avatarUrl ?? ''}
                alt={currentUser?.name ?? 'Candidate'}
                className="w-16 h-16 rounded-full object-cover border border-slate-700 shrink-0"
              />
              <div className="space-y-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="font-display text-2xl font-bold text-white">
                    {currentUser?.name}
                  </h1>
                  <StatusIndicator status="verified" />
                </div>
                <div className="text-sm text-slate-300">{currentUser?.title}</div>
                <div className="text-xs text-slate-400">
                  {currentUser?.email} · Joined {currentUser?.joinedDate}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('privacy')}
                className="px-4 py-2 text-xs font-semibold text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors"
              >
                Configure Salary Privacy
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('requests')}
                className="px-4 py-2 text-xs font-semibold text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 rounded-lg transition-colors"
              >
                Review HR Requests ({pendingRequestsCount})
              </button>
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Total Vaulted Offers</div>
              <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                {candidateOffers.length}
              </div>
              <div className="mt-1 text-xs text-slate-400">SHA-256 Fingerprinted</div>
            </div>
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Issuer-Verified Proofs</div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {candidateOffers.filter((o) => o.status === 'verified').length}
              </div>
              <div className="mt-1 text-xs text-slate-400">Cryptographically Signed</div>
            </div>
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Pending HR Requests</div>
              <div className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                {pendingRequestsCount}
              </div>
              <div className="mt-1 text-xs text-slate-400">Awaiting Your Consent</div>
            </div>
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Default Salary State</div>
              <div className="mt-1 font-display text-xl font-bold text-cyan-300">
                {privacySettings.maskBaseSalaryByDefault ? 'Masked' : 'Disclosed'}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Auto-expire: {privacySettings.autoExpireAccessHours}h
              </div>
            </div>
          </div>

          {/* Chart + Recent Offers */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Vaulted Compensation Summary (Demo)
                </h2>
                <p className="text-xs text-slate-400">
                  Private to you unless explicitly shared with HR
                </p>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="baseSalary" name="Base Salary (USD)" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="signingBonus" name="Signing Bonus (USD)" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-7 p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  Recent Offer Verification Status
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                >
                  View All Offers
                </button>
              </div>

              <div className="divide-y divide-slate-800/80">
                {candidateOffers.slice(0, 3).map((offer) => (
                  <div
                    key={offer.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-sm font-semibold text-white">
                          {offer.companyName}
                        </span>
                        <span className="text-xs font-mono text-slate-400">{offer.offerCode}</span>
                      </div>
                      <div className="text-xs text-slate-400">
                        {offer.roleTitle} · Issued {offer.issuedDate}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusIndicator status={offer.status} />
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOffer(offer);
                          setActiveTab('history');
                        }}
                        className="px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition-colors"
                      >
                        Inspect Proof
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* UPLOAD OFFER TAB */}
      {activeTab === 'upload' && (
        <div className="max-w-3xl space-y-6">
          <div className="p-6 sm:p-8 rounded-xl bg-[#0C1529] border border-slate-800 space-y-6">
            <div className="space-y-1">
              <h1 className="font-display text-xl font-bold text-white">
                Upload & Fingerprint Offer Letter
              </h1>
              <p className="text-sm text-slate-300">
                Attach your offer PDF to compute a local SHA-256 fingerprint and request issuer
                attestation.
              </p>
            </div>

            <form onSubmit={handleUploadSubmit} className="space-y-5">
              <div
                onClick={() => fileRef.current?.click()}
                className="p-6 rounded-lg border-2 border-dashed border-slate-700 hover:border-cyan-500/60 bg-[#060B18] text-center cursor-pointer transition-colors space-y-2"
              >
                <FileText className="w-7 h-7 text-cyan-400 mx-auto" />
                <div className="text-sm font-medium text-white">
                  {uploadFile ? uploadFile.name : 'Click to attach Offer PDF (optional for demo)'}
                </div>
                <div className="text-xs text-slate-400">
                  {uploadFile
                    ? `${(uploadFile.size / 1024).toFixed(1)} KB · Ready for SHA-256 digest`
                    : 'Real Web Crypto SHA-256 digest runs automatically on your file'}
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Issuing Company Name
                  </label>
                  <input
                    type="text"
                    value={uploadCompany}
                    onChange={(e) => setUploadCompany(e.target.value)}
                    placeholder="e.g. Horizon Robotics"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">Role Title</label>
                  <input
                    type="text"
                    value={uploadRole}
                    onChange={(e) => setUploadRole(e.target.value)}
                    placeholder="e.g. Senior Security Engineer"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Annual Base Salary (USD)
                  </label>
                  <input
                    type="number"
                    value={uploadSalary}
                    onChange={(e) => setUploadSalary(e.target.value)}
                    placeholder="e.g. 185000"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-200">
                    Equity / Bonus Terms
                  </label>
                  <input
                    type="text"
                    value={uploadEquity}
                    onChange={(e) => setUploadEquity(e.target.value)}
                    placeholder="e.g. 15,000 RSUs / 4-yr vest"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white"
                  />
                </div>
              </div>

              {uploadError && <p className="text-xs text-rose-400">{uploadError}</p>}
              {uploadSuccess && (
                <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{uploadSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={uploading}
                className="px-6 py-2.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors"
              >
                {uploading ? 'Computing SHA-256 Proof...' : 'Anchor Offer to Vault'}
              </button>
            </form>
          </div>

          {uploadIssuerVerif && <IssuerVerificationBanner verification={uploadIssuerVerif} />}
          {uploadDuplicateIntel && <DuplicateOfferPanel intelligence={uploadDuplicateIntel} />}
        </div>
      )}

      {/* AI FRAUD DETECTOR TAB */}
      {activeTab === 'fraud-detector' && <AiFraudDetectorPanel />}

      {/* DUPLICATE DETECTION TAB */}
      {activeTab === 'duplicates' && (
        <div className="space-y-6">
          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h1 className="font-display text-xl font-bold text-white">
                Duplicate Offer Intelligence
              </h1>
              <p className="text-sm text-slate-300">
                Tracks SHA-256 fingerprints, Offer IDs, and structural similarity across uploaded
                letters. Duplicate flags are informational for review and never auto-accuse candidates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('fraud-detector')}
              className="px-4 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Run Detector on PDF
            </button>
          </div>

          {candidateDuplicateAlerts.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#0C1529] border border-slate-800 text-center space-y-2">
              <div className="text-sm font-semibold text-white">No Duplicate Alerts Recorded</div>
              <p className="text-xs text-slate-400">
                Upload an offer letter or test a duplicate document in the AI Offer Fraud Detector to
                inspect exact and potential duplicate comparisons.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {candidateDuplicateAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="p-5 rounded-xl bg-[#0C1529] border border-slate-800 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-amber-300">{alert.headline}</span>
                    <span className="font-mono text-xs text-cyan-300 tabular-nums">
                      {alert.similarityPercentage}% Similarity
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800">
                      <div className="text-slate-400">Original Offer ID</div>
                      <div className="font-mono text-white mt-0.5">{alert.originalOfferId}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800">
                      <div className="text-slate-400">Duplicate / Submitted ID</div>
                      <div className="font-mono text-white mt-0.5">{alert.duplicateOfferId}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800">
                      <div className="text-slate-400">Detected Timestamp</div>
                      <div className="font-mono text-white mt-0.5">{alert.detectedAt}</div>
                    </div>
                  </div>
                  <div className="text-xs text-slate-300">
                    {alert.companyName} · Matching Fingerprint:{' '}
                    <code className="font-mono text-cyan-300">
                      {alert.matchingFingerprint.slice(0, 24)}...
                    </code>
                  </div>
                  {alert.differencesDetected.length > 0 && (
                    <div className="text-xs text-slate-300">
                      Differences: {alert.differencesDetected.join(' · ')}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-400">{alert.advisoryNote}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VERIFICATION & HISTORY TAB */}
      {activeTab === 'history' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0C1529] border border-slate-800 w-fit">
              {(['all', 'verified', 'pending', 'flagged'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                    statusFilter === st
                      ? 'bg-cyan-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search company, role, or ID..."
                className="w-full pl-9 pr-3.5 py-2 rounded-lg bg-[#0C1529] border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white"
              />
            </div>
          </div>

          {filteredOffers.length === 0 ? (
            <div className="p-12 rounded-xl bg-[#0C1529] border border-slate-800 text-center space-y-3">
              <div className="text-sm font-semibold text-white">No matching offers found</div>
              <p className="text-xs text-slate-400">
                Try clearing your filter or upload a new offer letter to your vault.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('upload')}
                className="px-4 py-2 text-xs font-semibold bg-cyan-400 text-slate-950 rounded-lg"
              >
                Upload Offer
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-[#0C1529] border border-slate-800 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-3.5 px-4 font-medium">Offer Code</th>
                    <th className="py-3.5 px-4 font-medium">Company & Role</th>
                    <th className="py-3.5 px-4 font-medium">Base Salary</th>
                    <th className="py-3.5 px-4 font-medium">Issued</th>
                    <th className="py-3.5 px-4 font-medium">Status</th>
                    <th className="py-3.5 px-4 font-medium">SHA-256 Proof</th>
                    <th className="py-3.5 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredOffers.map((offer) => (
                    <tr key={offer.id} className="hover:bg-slate-900/50 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-cyan-300 whitespace-nowrap">
                        {offer.offerCode}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-white">{offer.companyName}</div>
                        <div className="text-slate-400">{offer.roleTitle}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-200 whitespace-nowrap">
                        {offer.baseSalary !== null
                          ? `$${offer.baseSalary.toLocaleString()}`
                          : 'Masked'}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {offer.issuedDate}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={offer.status} />
                      </td>
                      <td className="py-3.5 px-4">
                        <CopyHashButton value={offer.sha256Hash} compact />
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedOffer(offer)}
                          className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium whitespace-nowrap"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeSelectedOffer && (
            <div className="space-y-6">
              <div className="p-6 rounded-xl bg-[#0C1529] border border-cyan-500/30 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-mono text-cyan-400">
                      {activeSelectedOffer.offerCode} · Passport {activeSelectedOffer.passportId}
                    </div>
                    <h3 className="font-display text-lg font-bold text-white">
                      {activeSelectedOffer.companyName} — {activeSelectedOffer.roleTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedOffer(null)}
                    className="text-xs text-slate-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>
                <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800 space-y-1">
                  <div className="text-xs text-slate-400">Full SHA-256 Digest</div>
                  <code className="font-mono text-xs text-cyan-300 break-all">
                    {activeSelectedOffer.sha256Hash}
                  </code>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-200">Verification Log Notes</div>
                  {activeSelectedOffer.explanationNotes.map((n, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-slate-300">
                      <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                      <span>{n}</span>
                    </div>
                  ))}
                </div>

                {activeSelectedOffer.status === 'flagged' && (
                  <div className="p-4 rounded-lg bg-rose-950/20 border border-rose-500/30 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                      <AlertTriangle className="w-4 h-4" />
                      <span>Submit Verification Appeal</span>
                    </div>
                    <textarea
                      rows={2}
                      value={appealReason}
                      onChange={(e) => setAppealReason(e.target.value)}
                      placeholder="Explain why this flagged offer should be re-reviewed by governance..."
                      className="w-full px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                    <div className="flex items-center gap-3 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleSubmitAppeal(activeSelectedOffer.offerCode)}
                        className="px-4 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs"
                      >
                        Submit Appeal to TrustLedger
                      </button>
                      {appealMsg && <span className="text-xs text-cyan-300">{appealMsg}</span>}
                    </div>
                  </div>
                )}
              </div>

              <TrustPassportCard
                passportId={activeSelectedOffer.passportId}
                offerCode={activeSelectedOffer.offerCode}
                companyName={activeSelectedOffer.companyName}
                companyDomain={activeSelectedOffer.companyDomain}
                roleTitle={activeSelectedOffer.roleTitle}
                sha256Hash={activeSelectedOffer.sha256Hash}
                issuerConfirmationStatus={activeSelectedOffer.issuerConfirmationStatus}
                signatureVerified={Boolean(activeSelectedOffer.signatureVerified)}
                signingKeyFingerprint={activeSelectedOffer.signingKeyFingerprint}
                lifecycleTimeline={activeSelectedOffer.lifecycleTimeline}
                onOpenPublicPassport={openPassportView}
              />

              <OfferDnaPanel
                submittedSha256={activeSelectedOffer.sha256Hash}
                normalizedTextHash={activeSelectedOffer.normalizedTextHash}
                simhash64={activeSelectedOffer.simhash64}
                baselineSha256={activeSelectedOffer.versions[0]?.sha256Hash}
                dnaComparison={{
                  matchedOfferCode: activeSelectedOffer.offerCode,
                  matchType:
                    activeSelectedOffer.versions.length > 1
                      ? 'modified_document'
                      : 'exact_duplicate',
                  exactSha256Match: activeSelectedOffer.versions.length <= 1,
                  normalizedContentMatch: activeSelectedOffer.versions.length <= 1,
                  jaccardSimilarity:
                    activeSelectedOffer.versions[activeSelectedOffer.versions.length - 1]
                      ?.similarityToV1 ?? 1,
                  hammingDistanceBits: 0,
                  fieldDiffs: [],
                  diffLines: [],
                }}
                versions={activeSelectedOffer.versions}
              />
            </div>
          )}
        </div>
      )}

      {/* SALARY PRIVACY SETTINGS TAB */}
      {activeTab === 'privacy' && (
        <div className="max-w-3xl p-6 sm:p-8 rounded-xl bg-[#0C1529] border border-slate-800 space-y-6">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-white">
              Salary Privacy & Disclosure Vault
            </h1>
            <p className="text-sm text-slate-300">
              Control what external HR teams see when verifying your offer authenticity.
            </p>
          </div>

          <div className="divide-y divide-slate-800/80">
            {[
              {
                key: 'maskBaseSalaryByDefault' as const,
                title: 'Mask Base Salary by Default',
                desc: 'Third-party HR verifiers only see role title, company authenticity, and issue date unless approved.',
                icon: EyeOff,
              },
              {
                key: 'maskEquityAndBonus' as const,
                title: 'Mask Equity Grant & Signing Bonus',
                desc: 'Hide RSU counts, option percentages, and signing bonus clauses from unapproved lookups.',
                icon: Lock,
              },
              {
                key: 'requireExplicitConsent' as const,
                title: 'Require Explicit Per-Request Consent',
                desc: 'Force every organization to submit a purpose-bound access request before viewing compensation.',
                icon: ShieldCheck,
              },
              {
                key: 'notifyOnHashLookup' as const,
                title: 'Log & Alert on Every SHA-256 Lookup',
                desc: 'Record organization identity and timestamp whenever your offer fingerprint is checked.',
                icon: Eye,
              },
            ].map((toggle) => {
              const Icon = toggle.icon;
              const checked = localPrivacy[toggle.key];
              return (
                <div key={toggle.key} className="py-4 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Icon className="w-4 h-4 text-cyan-400 shrink-0 mt-1" />
                    <div>
                      <div className="text-sm font-medium text-white">{toggle.title}</div>
                      <div className="text-xs text-slate-400">{toggle.desc}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() =>
                      setLocalPrivacy((prev) => ({ ...prev, [toggle.key]: !prev[toggle.key] }))
                    }
                    className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                      checked ? 'bg-cyan-400' : 'bg-slate-700'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-slate-950 transition-transform ${
                        checked ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              );
            })}

            <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-cyan-400 shrink-0 mt-1" />
                <div>
                  <div className="text-sm font-medium text-white">
                    Automatic Access Link Expiration
                  </div>
                  <div className="text-xs text-slate-400">
                    Automatically revoke granted HR salary visibility after this duration.
                  </div>
                </div>
              </div>
              <select
                value={localPrivacy.autoExpireAccessHours}
                onChange={(e) =>
                  setLocalPrivacy((prev) => ({
                    ...prev,
                    autoExpireAccessHours: Number(e.target.value),
                  }))
                }
                className="px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white"
              >
                <option value={24}>24 Hours</option>
                <option value={72}>72 Hours</option>
                <option value={168}>7 Days</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-4 pt-2">
            <button
              type="button"
              onClick={handleSavePrivacy}
              className="px-5 py-2.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-sm transition-colors"
            >
              Save Privacy Policy
            </button>
            {privacySaved && (
              <span className="text-xs text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Privacy settings updated
              </span>
            )}
          </div>
        </div>
      )}

      {/* HR ACCESS REQUESTS TAB */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-white">HR Access Requests</h1>
            <p className="text-sm text-slate-300">
              Approve full disclosure, grant authenticity-only verification (salary masked), or
              decline requests.
            </p>
          </div>

          <div className="space-y-4">
            {accessRequests.map((req) => (
              <div
                key={req.id}
                className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  <div className="space-y-2">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="text-base font-semibold text-white">{req.requestingOrg}</span>
                      <span className="text-xs font-mono text-cyan-300">{req.offerCode}</span>
                      <StatusIndicator status={req.status} />
                    </div>
                    <div className="text-xs text-slate-300">
                      Requested by <span className="font-medium text-white">{req.requestingHrName}</span> ·{' '}
                      {req.requestedAt} · Expires {req.expiresAt}
                    </div>
                    <p className="text-xs text-slate-400">{req.purpose}</p>
                    <div className="text-xs text-slate-400">
                      Requested fields: {req.requestedFields.join(' · ')}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => respondToAccessRequest(req.id, 'approved_full')}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-slate-950 transition-colors"
                    >
                      Approve Full
                    </button>
                    <button
                      type="button"
                      onClick={() => respondToAccessRequest(req.id, 'approved_masked')}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 transition-colors"
                    >
                      Approve (Mask Salary)
                    </button>
                    {(req.status === 'approved_full' || req.status === 'approved_masked') && (
                      <button
                        type="button"
                        onClick={() => respondToAccessRequest(req.id, 'revoked')}
                        className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 transition-colors"
                      >
                        Revoke Access
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => respondToAccessRequest(req.id, 'declined')}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-rose-950/50 border border-slate-700 hover:border-rose-500/40 text-rose-300 transition-colors"
                    >
                      Decline
                    </button>
                  </div>
                </div>

                {req.history && req.history.length > 0 && (
                  <div className="pt-3 border-t border-slate-800/80 space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      SalaryShield Access & Consent History
                    </div>
                    <div className="space-y-1">
                      {req.history.map((h) => (
                        <div
                          key={h.id}
                          className="text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2 bg-[#060B18] px-3 py-2 rounded border border-slate-800/70"
                        >
                          <span>
                            <span className="font-mono text-cyan-300 uppercase mr-2">{h.action}</span>
                            {h.detail}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {h.actor} · {h.timestamp}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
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

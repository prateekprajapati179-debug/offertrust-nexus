import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Building2,
  FileSearch,
  Gavel,
  Network,
  Paperclip,
  Scale,
  ScrollText,
  Search,
  Shield,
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
import { FraudGraphViewer } from '../components/FraudGraphViewer';
import { CopyHashButton, StatusIndicator } from '../components/StatusIndicator';
import { TrustLedgerPanel } from '../components/TrustLedgerPanel';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import type {
  BlacklistEntityType,
  BlacklistEntry,
  BlacklistStatus,
  FraudReport,
  FraudReportStatus,
  UserRole,
} from '../types';

export const AdminDashboard: React.FC = () => {
  const {
    users,
    toggleUserSuspension,
    companyVerifications,
    updateCompanyVerification,
    fraudReports,
    updateFraudReport,
    blacklist,
    createBlacklistEntry,
    updateBlacklistStatus,
    duplicateAlerts,
    appeals,
    resolveAppeal,
    auditLogs,
    offers,
    fraudGraph,
    ledgerVerification,
    verifyTrustLedger,
    simulateLedgerTamper,
    restoreLedgerSeed,
    fetchEvidenceBlobUrl,
  } = useOfferTrust();

  const [activeTab, setActiveTab] = useState('overview');

  // Users filter
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [userSearch, setUserSearch] = useState('');

  // Investigation selection & filter
  const [fraudFilter, setFraudFilter] = useState<'all' | FraudReportStatus>('all');
  const [selectedReport, setSelectedReport] = useState<FraudReport>(fraudReports[0]);
  const [investigatorNotes, setInvestigatorNotes] = useState(
    fraudReports[0]?.investigatorNotes ?? ''
  );
  const [fraudActionNotice, setFraudActionNotice] = useState<string | null>(null);

  // Blacklist Management state
  const [blCategoryFilter, setBlCategoryFilter] = useState<'all' | BlacklistEntityType>('all');
  const [blStatusFilter, setBlStatusFilter] = useState<'all' | BlacklistStatus>('all');
  const [selectedBlacklist, setSelectedBlacklist] = useState<BlacklistEntry | null>(null);
  const [blEntityName, setBlEntityName] = useState('');
  const [blEntityType, setBlEntityType] = useState<BlacklistEntityType>('company');
  const [blOrg, setBlOrg] = useState('');
  const [blReportId, setBlReportId] = useState('');
  const [blEvidenceRef, setBlEvidenceRef] = useState('');
  const [blReason, setBlReason] = useState('');
  const [blCreateStatus, setBlCreateStatus] = useState<BlacklistStatus>('blacklisted');
  const [blFeedback, setBlFeedback] = useState<string | null>(null);
  const [blError, setBlError] = useState<string | null>(null);
  const [blUpdateReasons, setBlUpdateReasons] = useState<Record<string, string>>({});

  // Appeals note
  const [appealNotes, setAppealNotes] = useState<Record<string, string>>({});

  // Audit log filter
  const [logOutcomeFilter, setLogOutcomeFilter] = useState<'all' | 'success' | 'warning' | 'blocked'>('all');
  const [logSearch, setLogSearch] = useState('');

  const openFraudCount = fraudReports.filter(
    (f) =>
      f.status === 'submitted' ||
      f.status === 'under_investigation' ||
      f.status === 'evidence_requested' ||
      f.status === 'open' ||
      f.status === 'investigating'
  ).length;
  const pendingCompaniesCount = companyVerifications.filter(
    (c) => c.status === 'pending'
  ).length;
  const activeBlacklistCount = blacklist.filter(
    (b) => b.status === 'blacklisted' || b.status === 'suspended' || b.status === 'appeal_pending'
  ).length;
  const pendingAppealsCount = appeals.filter(
    (a) =>
      a.status === 'pending' ||
      a.status === 'appeal_submitted' ||
      a.status === 'under_review' ||
      a.status === 'additional_evidence_required'
  ).length;

  const navItems: SidebarNavItem[] = [
    { id: 'overview', label: 'Governance Overview', icon: Shield },
    { id: 'users', label: 'User Management', icon: Users },
    {
      id: 'companies',
      label: 'Company Verification',
      icon: Building2,
      badgeCount: pendingCompaniesCount,
    },
    {
      id: 'fraud',
      label: 'Fraud & Investigation',
      icon: AlertTriangle,
      badgeCount: openFraudCount,
    },
    {
      id: 'blacklist',
      label: 'Blacklist Management',
      icon: Ban,
      badgeCount: activeBlacklistCount,
    },
    {
      id: 'fraudgraph',
      label: 'FraudGraph Network',
      icon: Network,
    },
    {
      id: 'appeals',
      label: 'Appeals',
      icon: Scale,
      badgeCount: pendingAppealsCount,
    },
    { id: 'logs', label: 'TrustLedger Audit', icon: ScrollText },
  ];

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchesRole = userRoleFilter === 'all' || u.role === userRoleFilter;
      const q = userSearch.trim().toLowerCase();
      const matchesQ =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.organization.toLowerCase().includes(q);
      return matchesRole && matchesQ;
    });
  }, [users, userRoleFilter, userSearch]);

  const filteredLogs = useMemo(() => {
    return auditLogs.filter((l) => {
      const matchesOutcome = logOutcomeFilter === 'all' || l.outcome === logOutcomeFilter;
      const q = logSearch.trim().toLowerCase();
      const matchesQ =
        !q ||
        l.actor.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q);
      return matchesOutcome && matchesQ;
    });
  }, [auditLogs, logOutcomeFilter, logSearch]);

  const exportAuditLogsCsv = () => {
    const header = 'Timestamp,Actor,Role,Action,Target,Outcome,IpHash\n';
    const rows = filteredLogs
      .map(
        (l) =>
          `"${l.timestamp}","${l.actor}",${l.actorRole},${l.action},"${l.target}",${l.outcome},"${l.ipHash}"`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'offertrust_audit_logs_demo.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const verifiedFraudReports = useMemo(
    () =>
      fraudReports.filter(
        (f) => f.status === 'verified_fraud' || f.status === 'confirmed_fraud'
      ),
    [fraudReports]
  );

  const filteredFraudReports = useMemo(() => {
    if (fraudFilter === 'all') return fraudReports;
    return fraudReports.filter((f) => f.status === fraudFilter);
  }, [fraudReports, fraudFilter]);

  const filteredBlacklist = useMemo(() => {
    return blacklist.filter((b) => {
      const catMatch = blCategoryFilter === 'all' || b.entityType === blCategoryFilter;
      const stMatch = blStatusFilter === 'all' || b.status === blStatusFilter;
      return catMatch && stMatch;
    });
  }, [blacklist, blCategoryFilter, blStatusFilter]);

  const activeSelectedBlacklist = useMemo(
    () =>
      selectedBlacklist
        ? blacklist.find((b) => b.id === selectedBlacklist.id) ?? selectedBlacklist
        : filteredBlacklist[0] ?? null,
    [blacklist, selectedBlacklist, filteredBlacklist]
  );

  const handleOpenEvidence = async (evidenceId: string) => {
    try {
      const url = await fetchEvidenceBlobUrl(evidenceId);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      setFraudActionNotice(err?.message || 'Unable to open evidence attachment.');
    }
  };

  const handleUpdateFraudStatus = async (status: FraudReportStatus) => {
    if (!currentSelectedReport) return;
    setFraudActionNotice(null);
    try {
      await updateFraudReport(currentSelectedReport.id, status, investigatorNotes);
      setFraudActionNotice(`Report ${currentSelectedReport.id} updated to ${status.replace(/_/g, ' ')}.`);
    } catch (err: any) {
      setFraudActionNotice(err?.message || 'Failed to update report status.');
    }
  };

  const handleCreateBlacklist = async (e: React.FormEvent) => {
    e.preventDefault();
    setBlError(null);
    setBlFeedback(null);
    if (!blEntityName.trim() || !blReportId.trim() || blReason.trim().length < 5) {
      setBlError('Entity name, linked Verified Fraud Report ID, and reason are required.');
      return;
    }
    try {
      const entry = await createBlacklistEntry({
        entityName: blEntityName.trim(),
        entityType: blEntityType,
        organization: blOrg.trim() || blEntityName.trim(),
        fraudReportId: blReportId.trim(),
        evidenceReference: blEvidenceRef.trim(),
        reason: blReason.trim(),
        status: blCreateStatus,
      });
      setBlFeedback(`Blacklist entry ${entry.id} recorded with full decision audit history.`);
      setBlEntityName('');
      setBlOrg('');
      setBlEvidenceRef('');
      setBlReason('');
      setSelectedBlacklist(entry);
    } catch (err: any) {
      setBlError(err?.message || 'Failed to add entity to blacklist.');
    }
  };

  const governanceChartData = [
    { category: 'Verified Offers', count: offers.filter((o) => o.status === 'verified').length },
    { category: 'Fraud Reports', count: fraudReports.length },
    { category: 'Blacklist Active', count: activeBlacklistCount },
    { category: 'Duplicate Alerts', count: duplicateAlerts.length },
    { category: 'Active Appeals', count: pendingAppealsCount },
  ];

  const handleOpenInvestigation = (report: FraudReport) => {
    setSelectedReport(report);
    setInvestigatorNotes(report.investigatorNotes);
    setActiveTab('fraud');
  };

  const currentSelectedReport =
    fraudReports.find((f) => f.id === selectedReport?.id) ?? fraudReports[0];

  return (
    <DashboardLayout
      roleLabel="Administrator Governance Console"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      primaryAction={{
        label: 'Investigate Fraud Queue',
        onClick: () => setActiveTab('fraud'),
      }}
    >
      {/* GOVERNANCE OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Managed Accounts</div>
              <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                {users.length}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                {users.filter((u) => u.accountStatus === 'active').length} Active ·{' '}
                {users.filter((u) => u.accountStatus === 'suspended').length} Suspended
              </div>
            </div>
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Company KYB Queue</div>
              <div className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                {pendingCompaniesCount}
              </div>
              <div className="mt-1 text-xs text-slate-400">Awaiting Key Attestation</div>
            </div>
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Open Fraud Cases</div>
              <div className="mt-1 font-mono text-2xl font-bold text-rose-400 tabular-nums">
                {openFraudCount}
              </div>
              <div className="mt-1 text-xs text-slate-400">Hash / Metadata Anomalies</div>
            </div>
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="text-xs text-slate-400">Audit Events Recorded</div>
              <div className="mt-1 font-mono text-2xl font-bold text-cyan-300 tabular-nums">
                {auditLogs.length}
              </div>
              <div className="mt-1 text-xs text-slate-400">Chronological Ledger</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
              <h2 className="font-display text-base font-semibold text-white">
                Platform Governance Snapshot (Demo)
              </h2>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={governanceChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="category" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" name="Count" fill="#22d3ee" radius={[4, 4, 0, 0]} barSize={40} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  Priority Fraud Alerts
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('fraud')}
                  className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                >
                  Open Investigation Desk
                </button>
              </div>

              <div className="divide-y divide-slate-800/80">
                {fraudReports.map((fr) => (
                  <div key={fr.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-xs text-cyan-300">{fr.offerCode}</span>
                        <StatusIndicator status={fr.status} />
                      </div>
                      <div className="text-xs font-medium text-white truncate">
                        {fr.submittedFileName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Claimed: {fr.claimedCompany}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenInvestigation(fr)}
                      className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 shrink-0"
                    >
                      Investigate
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* USER MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0C1529] border border-slate-800 w-fit overflow-x-auto">
              {(['all', 'candidate', 'hr', 'company', 'admin'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setUserRoleFilter(r)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                    userRoleFilter === r
                      ? 'bg-cyan-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name or email..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0C1529] border border-slate-800 text-xs text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#0C1529] border border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-3.5 px-4 font-medium">User</th>
                  <th className="py-3.5 px-4 font-medium">Role</th>
                  <th className="py-3.5 px-4 font-medium">Organization</th>
                  <th className="py-3.5 px-4 font-medium">Joined</th>
                  <th className="py-3.5 px-4 font-medium">Account Status</th>
                  <th className="py-3.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-900/50">
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-white">{u.name}</div>
                      <div className="text-slate-400">{u.email}</div>
                    </td>
                    <td className="py-3.5 px-4 capitalize text-cyan-300 font-medium">{u.role}</td>
                    <td className="py-3.5 px-4 text-slate-300">{u.organization}</td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-400">
                      {u.joinedDate}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator status={u.accountStatus} />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => toggleUserSuspension(u.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                          u.accountStatus === 'active'
                            ? 'bg-rose-950/50 hover:bg-rose-900/60 border-rose-500/30 text-rose-300'
                            : 'bg-emerald-950/50 hover:bg-emerald-900/60 border-emerald-500/30 text-emerald-300'
                        }`}
                      >
                        {u.accountStatus === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* COMPANY VERIFICATION */}
      {activeTab === 'companies' && (
        <div className="space-y-4">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-white">
              Company KYB & Signing Authority Verification
            </h1>
            <p className="text-sm text-slate-300">
              Validate domain ownership and ED25519 signing keys before authorizing organizations
              to issue verified offer letters (synthetic demo entities only).
            </p>
          </div>

          <div className="space-y-4">
            {companyVerifications.map((c) => (
              <div
                key={c.id}
                className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="text-base font-semibold text-white">{c.companyName}</span>
                    <StatusIndicator status={c.status} />
                  </div>
                  <div className="text-xs text-slate-300">
                    Domain: <span className="font-mono text-cyan-300">{c.domain}</span> · Reg ID:{' '}
                    <span className="font-mono">{c.registrationId}</span>
                  </div>
                  <div className="text-xs text-slate-400 font-mono">
                    Key: {c.keyFingerprint} · DNS TXT:{' '}
                    <span className={c.dnsTxtVerified ? 'text-emerald-400' : 'text-amber-400'}>
                      {c.dnsTxtVerified ? 'Verified' : 'Unverified'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400">
                    Submitted by {c.submittedBy} on {c.submittedAt}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateCompanyVerification(c.id, 'verified')}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-slate-950 transition-colors"
                  >
                    Approve Entity
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCompanyVerification(c.id, 'rejected')}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-rose-300 transition-colors"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FRAUD REPORTS & INVESTIGATION INTERFACE */}
      {activeTab === 'fraud' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-[#0C1529] border border-slate-800 w-fit">
            {(
              [
                'all',
                'submitted',
                'under_investigation',
                'evidence_requested',
                'verified_fraud',
                'rejected',
                'resolved',
              ] as const
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFraudFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                  fraudFilter === st
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {st.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Queue */}
            <div className="lg:col-span-5 space-y-3">
              <h2 className="font-display text-lg font-bold text-white">
                Fraud Reports Queue ({filteredFraudReports.length})
              </h2>
              {filteredFraudReports.map((fr) => {
                const active = currentSelectedReport?.id === fr.id;
                return (
                  <button
                    key={fr.id}
                    type="button"
                    onClick={() => {
                      setSelectedReport(fr);
                      setInvestigatorNotes(fr.investigatorNotes);
                      setFraudActionNotice(null);
                    }}
                    className={`w-full text-left p-4 rounded-xl border transition-colors space-y-2 ${
                      active
                        ? 'bg-cyan-500/10 border-cyan-400'
                        : 'bg-[#0C1529] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-cyan-300">
                        {fr.id} · {fr.offerCode}
                      </span>
                      <StatusIndicator status={fr.status} />
                    </div>
                    <div className="text-sm font-semibold text-white">
                      {fr.reportType ? `${fr.reportType} — ` : ''}
                      {fr.claimedCompany}
                    </div>
                    <div className="text-xs text-slate-400">
                      Severity:{' '}
                      <span className="uppercase text-rose-400 font-medium">{fr.severity}</span> ·{' '}
                      {fr.reportedBy} · {fr.reportedAt}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Investigation Workbench */}
            {currentSelectedReport && (
              <div className="lg:col-span-7 p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-5">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-cyan-400">
                      <FileSearch className="w-4 h-4" />
                      <span>Investigation Workbench · {currentSelectedReport.id}</span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-white">
                      {currentSelectedReport.reportType || currentSelectedReport.submittedFileName}
                    </h2>
                    <div className="text-xs text-slate-400">
                      Claimed Issuer: {currentSelectedReport.claimedCompany} · Reported by{' '}
                      {currentSelectedReport.reportedBy}
                      {currentSelectedReport.reporterEmail
                        ? ` (${currentSelectedReport.reporterEmail})`
                        : ''}
                    </div>
                  </div>
                  <StatusIndicator status={currentSelectedReport.status} />
                </div>

                {currentSelectedReport.description && (
                  <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800 text-xs text-slate-200 leading-relaxed">
                    {currentSelectedReport.description}
                  </div>
                )}

                {/* Hash Comparison */}
                <div className="grid grid-cols-1 gap-3">
                  <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800 space-y-1.5">
                    <div className="text-xs text-rose-400 font-medium">
                      Submitted Document SHA-256
                    </div>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <code className="font-mono text-[11px] text-slate-200 break-all">
                        {currentSelectedReport.submittedHash}
                      </code>
                      <CopyHashButton value={currentSelectedReport.submittedHash} compact />
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800 space-y-1.5">
                    <div className="text-xs text-emerald-400 font-medium">
                      Expected Issuer Ledger SHA-256
                    </div>
                    <code className="font-mono text-[11px] text-slate-300 break-all block">
                      {currentSelectedReport.expectedHash}
                    </code>
                  </div>
                </div>

                {/* Evidence Attachments */}
                {currentSelectedReport.evidenceAttachments &&
                  currentSelectedReport.evidenceAttachments.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-200">
                        Attached Investigation Evidence
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {currentSelectedReport.evidenceAttachments.map((att) => (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => handleOpenEvidence(att.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#060B18] hover:bg-slate-900 border border-slate-700 text-xs text-cyan-300"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>{att.fileName}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Detected Anomalies */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-200">Detected Anomalies</div>
                  <ul className="space-y-2">
                    {currentSelectedReport.anomalies.map((anom, i) => (
                      <li
                        key={i}
                        className="p-3 rounded-lg bg-rose-950/25 border border-rose-500/20 text-xs text-rose-200"
                      >
                        {anom}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Investigation History */}
                {currentSelectedReport.investigationHistory &&
                  currentSelectedReport.investigationHistory.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-200">
                        Investigation Audit Trail
                      </div>
                      <div className="space-y-1.5">
                        {currentSelectedReport.investigationHistory.map((h) => (
                          <div
                            key={h.id}
                            className="p-2.5 rounded-lg bg-[#060B18] border border-slate-800 text-xs flex flex-wrap justify-between gap-2"
                          >
                            <span className="text-slate-200">
                              <strong className="text-cyan-300 uppercase font-mono mr-2">
                                {h.status.replace(/_/g, ' ')}
                              </strong>
                              {h.note}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              {h.actor} · {h.timestamp}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Investigator Notes & Disposition */}
                <div className="space-y-3 pt-2 border-t border-slate-800">
                  <label className="block text-xs font-semibold text-slate-200">
                    Investigator Case Notes
                  </label>
                  <textarea
                    rows={3}
                    value={investigatorNotes}
                    onChange={(e) => setInvestigatorNotes(e.target.value)}
                    placeholder="Record forensic findings, evidence requests, and final decision..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />

                  {fraudActionNotice && (
                    <p className="text-xs text-cyan-300">{fraudActionNotice}</p>
                  )}

                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleUpdateFraudStatus('under_investigation')}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300"
                    >
                      Mark Under Investigation
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateFraudStatus('evidence_requested')}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300"
                    >
                      Request Additional Evidence
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateFraudStatus('verified_fraud')}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-500 hover:bg-rose-400 text-white"
                    >
                      Confirm Verified Fraud
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateFraudStatus('rejected')}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                    >
                      Reject Report
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateFraudStatus('resolved')}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300"
                    >
                      Resolve Case
                    </button>

                    {(currentSelectedReport.status === 'verified_fraud' ||
                      currentSelectedReport.status === 'confirmed_fraud') && (
                      <button
                        type="button"
                        onClick={() => {
                          setBlReportId(currentSelectedReport.id);
                          setBlOrg(currentSelectedReport.claimedCompany);
                          setBlEntityName(currentSelectedReport.claimedCompany);
                          setActiveTab('blacklist');
                        }}
                        className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/40 text-rose-200"
                      >
                        Add Entity to Blacklist
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* BLACKLIST MANAGEMENT TAB */}
      {activeTab === 'blacklist' && (
        <div className="space-y-6">
          <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-2">
            <h1 className="font-display text-xl font-bold text-white">
              Trust & Safety Blacklist Management
            </h1>
            <p className="text-sm text-slate-300">
              Governance Safeguard: Entities may only be blacklisted after human investigator
              confirmation of a <span className="font-mono text-rose-300">verified_fraud</span>{' '}
              report. Automated AI fraud scores never automatically blacklist candidates, HR
              professionals, or companies.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Blacklist Directory + Filters */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0C1529] border border-slate-800">
                  {(['all', 'candidate', 'hr', 'company'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setBlCategoryFilter(cat)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize ${
                        blCategoryFilter === cat
                          ? 'bg-cyan-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {cat === 'hr' ? 'HR Professionals' : cat}
                    </button>
                  ))}
                </div>

                <select
                  value={blStatusFilter}
                  onChange={(e) => setBlStatusFilter(e.target.value as 'all' | BlacklistStatus)}
                  className="px-3 py-2 rounded-lg bg-[#0C1529] border border-slate-800 text-xs text-white"
                >
                  <option value="all">All Statuses</option>
                  <option value="under_review">Under Review</option>
                  <option value="blacklisted">Blacklisted</option>
                  <option value="suspended">Suspended</option>
                  <option value="appeal_pending">Appeal Pending</option>
                  <option value="cleared">Cleared</option>
                </select>
              </div>

              <div className="space-y-3">
                {filteredBlacklist.map((entry) => (
                  <div
                    key={entry.id}
                    onClick={() => setSelectedBlacklist(entry)}
                    className={`p-5 rounded-xl border cursor-pointer transition-colors space-y-3 ${
                      activeSelectedBlacklist?.id === entry.id
                        ? 'bg-cyan-500/10 border-cyan-400'
                        : 'bg-[#0C1529] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-mono text-xs text-cyan-300">{entry.id}</span>
                          <span className="text-sm font-bold text-white">{entry.entityName}</span>
                          <span className="text-xs uppercase font-mono text-slate-400">
                            ({entry.entityType})
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          Org: {entry.organization} · Report: {entry.fraudReportId} · Evidence:{' '}
                          {entry.evidenceReference} · {entry.decisionDate}
                        </div>
                      </div>
                      <StatusIndicator status={entry.status} />
                    </div>

                    <p className="text-xs text-slate-200">{entry.reason}</p>

                    <div
                      className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={blUpdateReasons[entry.id] ?? ''}
                        onChange={(e) =>
                          setBlUpdateReasons((prev) => ({ ...prev, [entry.id]: e.target.value }))
                        }
                        placeholder="Decision note for status update..."
                        className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white"
                      />
                      {(['under_review', 'suspended', 'blacklisted', 'cleared'] as const).map(
                        (nextSt) => (
                          <button
                            key={nextSt}
                            type="button"
                            onClick={() =>
                              updateBlacklistStatus(
                                entry.id,
                                nextSt,
                                blUpdateReasons[entry.id] ||
                                  `Admin transitioned entry to ${nextSt.replace(/_/g, ' ')}.`
                              )
                            }
                            className="px-2.5 py-1.5 rounded-md text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 capitalize"
                          >
                            {nextSt.replace(/_/g, ' ')}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Column: Decision History + Manual Entry Form */}
            <div className="lg:col-span-5 space-y-5">
              {activeSelectedBlacklist && (
                <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800 space-y-3">
                  <h2 className="font-display text-base font-bold text-white">
                    Decision History · {activeSelectedBlacklist.entityName}
                  </h2>
                  <div className="space-y-2">
                    {activeSelectedBlacklist.decisionHistory.map((h) => (
                      <div
                        key={h.id}
                        className="p-3 rounded-lg bg-[#060B18] border border-slate-800 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-cyan-300">{h.action}</span>
                          <StatusIndicator status={h.status} />
                        </div>
                        <p className="text-slate-300">{h.reason}</p>
                        <div className="text-[11px] font-mono text-slate-500">
                          {h.actor} · {h.timestamp}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
                <h2 className="font-display text-base font-bold text-white">
                  Add Blacklist Entry (Verified Fraud Required)
                </h2>
                <form onSubmit={handleCreateBlacklist} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs text-slate-300">Entity Category</label>
                      <select
                        value={blEntityType}
                        onChange={(e) => setBlEntityType(e.target.value as BlacklistEntityType)}
                        className="w-full px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white"
                      >
                        <option value="company">Company</option>
                        <option value="hr">HR Professional</option>
                        <option value="candidate">Candidate</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs text-slate-300">Initial Status</label>
                      <select
                        value={blCreateStatus}
                        onChange={(e) => setBlCreateStatus(e.target.value as BlacklistStatus)}
                        className="w-full px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white"
                      >
                        <option value="blacklisted">Blacklisted</option>
                        <option value="suspended">Suspended</option>
                        <option value="under_review">Under Review</option>
                      </select>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={blEntityName}
                    onChange={(e) => setBlEntityName(e.target.value)}
                    placeholder="Entity Name"
                    className="w-full px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={blOrg}
                    onChange={(e) => setBlOrg(e.target.value)}
                    placeholder="Organization"
                    className="w-full px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white"
                  />
                  <div className="space-y-1">
                    <label className="block text-xs text-slate-300">
                      Verified Fraud Report ID
                    </label>
                    <select
                      value={blReportId}
                      onChange={(e) => setBlReportId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 text-xs font-mono text-white"
                    >
                      <option value="">Select verified_fraud report...</option>
                      {verifiedFraudReports.map((fr) => (
                        <option key={fr.id} value={fr.id}>
                          {fr.id} — {fr.claimedCompany} ({fr.offerCode})
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    value={blEvidenceRef}
                    onChange={(e) => setBlEvidenceRef(e.target.value)}
                    placeholder="Evidence Reference (e.g. EV-DOC-301)"
                    className="w-full px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white"
                  />
                  <textarea
                    rows={2}
                    value={blReason}
                    onChange={(e) => setBlReason(e.target.value)}
                    placeholder="Reason for blacklisting decision..."
                    className="w-full px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white"
                  />
                  {blError && <p className="text-xs text-rose-400">{blError}</p>}
                  {blFeedback && <p className="text-xs text-emerald-300">{blFeedback}</p>}
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold text-xs"
                  >
                    Create Verified Blacklist Entry
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* APPEALS TAB */}
      {activeTab === 'appeals' && (
        <div className="space-y-4">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-white">
              Blacklist & Flagged Offer Appeals Review
            </h1>
            <p className="text-sm text-slate-300">
              Review submitted appeals and evidence. Approving an appeal automatically updates the
              linked blacklist status to <span className="font-mono text-emerald-300">cleared</span>{' '}
              while preserving full historical decision records.
            </p>
          </div>

          <div className="space-y-4">
            {appeals.map((ap) => {
              const isActionable =
                ap.status === 'pending' ||
                ap.status === 'appeal_submitted' ||
                ap.status === 'under_review' ||
                ap.status === 'additional_evidence_required';
              return (
                <div
                  key={ap.id}
                  className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4"
                >
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-3 flex-wrap">
                      <Gavel className="w-4 h-4 text-cyan-400" />
                      <span className="font-mono text-xs text-cyan-300">{ap.id}</span>
                      <span className="font-mono text-xs text-slate-300">{ap.offerCode}</span>
                      <span className="text-sm font-semibold text-white">{ap.appellantName}</span>
                      <span className="text-xs text-slate-400 capitalize">({ap.appellantRole})</span>
                    </div>
                    <StatusIndicator status={ap.status} />
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">{ap.reason}</p>
                  <div className="text-[11px] font-mono text-slate-400">
                    Submitted {ap.submittedAt} · Linked Case {ap.fraudReportId}
                    {ap.blacklistId ? ` · Blacklist ${ap.blacklistId}` : ''}
                  </div>

                  {ap.evidenceAttachments && ap.evidenceAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {ap.evidenceAttachments.map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => handleOpenEvidence(att.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#060B18] border border-slate-700 text-xs text-cyan-300"
                        >
                          <Paperclip className="w-3 h-3" />
                          <span>{att.fileName}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {isActionable ? (
                    <div className="flex flex-col lg:flex-row gap-3 pt-2 border-t border-slate-800">
                      <input
                        type="text"
                        value={appealNotes[ap.id] ?? ''}
                        onChange={(e) =>
                          setAppealNotes((prev) => ({ ...prev, [ap.id]: e.target.value }))
                        }
                        placeholder="Resolution or evidence request note..."
                        className="flex-1 px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 text-xs text-white"
                      />
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            resolveAppeal(
                              ap.id,
                              'under_review',
                              appealNotes[ap.id] || 'Appeal moved to under review.'
                            )
                          }
                          className="px-3 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300"
                        >
                          Under Review
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            resolveAppeal(
                              ap.id,
                              'additional_evidence_required',
                              appealNotes[ap.id] ||
                                'Please upload signed domain verification or notarized offer proof.'
                            )
                          }
                          className="px-3 py-2 rounded-lg text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300"
                        >
                          Request Evidence
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            resolveAppeal(
                              ap.id,
                              'appeal_approved',
                              appealNotes[ap.id] ||
                                'Appeal approved after secondary verification; linked blacklist cleared.'
                            )
                          }
                          className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-slate-950"
                        >
                          Approve Appeal
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            resolveAppeal(
                              ap.id,
                              'appeal_rejected',
                              appealNotes[ap.id] ||
                                'Appeal rejected; cryptographic and forensic mismatch stands.'
                            )
                          }
                          className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-rose-950/60 border border-slate-700 text-rose-300"
                        >
                          Reject Appeal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 pt-2 border-t border-slate-800">
                      Resolution: <span className="text-slate-200">{ap.resolutionNote}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* FRAUDGRAPH INTELLIGENCE */}
      {activeTab === 'fraudgraph' && <FraudGraphViewer graph={fraudGraph} />}

      {/* AUDIT LOGS / TRUSTLEDGER TAB */}
      {activeTab === 'logs' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0C1529] border border-slate-800 w-fit">
              {(['all', 'success', 'warning', 'blocked'] as const).map((out) => (
                <button
                  key={out}
                  type="button"
                  onClick={() => setLogOutcomeFilter(out)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                    logOutcomeFilter === out
                      ? 'bg-cyan-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {out}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search actor, action, target..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0C1529] border border-slate-800 text-xs text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <TrustLedgerPanel
            blocks={filteredLogs}
            verification={ledgerVerification}
            onVerifyChain={verifyTrustLedger}
            onSimulateTamper={simulateLedgerTamper}
            onRestoreChain={restoreLedgerSeed}
            onExportCsv={exportAuditLogsCsv}
          />
        </div>
      )}
    </DashboardLayout>
  );
};

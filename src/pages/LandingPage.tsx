import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  EyeOff,
  FileCheck2,
  Fingerprint,
  KeyRound,
  Lock,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { ResilientImage } from '../components/ResilientImage';
import { SyntheticDemoNotice } from '../components/StatusIndicator';
import {
  DEMO_HEADLINE_STATS,
  GENERATED_ASSETS,
  LANDING_DEMO_METRICS,
} from '../data/demoData';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import type { UserRole } from '../types';

export const LandingPage: React.FC = () => {
  const { setCurrentView, setAuthMode, loginAsDemoRole } = useOfferTrust();

  const handleGetStarted = () => {
    setAuthMode('register');
    setCurrentView('auth');
  };

  const handleExplorePlatform = () => {
    setCurrentView('verifier');
  };

  const handleDemoPortal = (role: UserRole) => {
    loginAsDemoRole(role);
  };

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden bg-nexus-grid border-b border-slate-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                <div className="text-sm font-medium text-cyan-400 tracking-wide">
                  OFFERTRUST NEXUS · Every Offer Has a Proof. Every Proof Has a History.
                </div>

                <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-bold tracking-tight text-white leading-[1.1] text-balance">
                  Trust Every Offer. Verify Every Opportunity.
                </h1>

                <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                  Cryptographic verification for employment offer letters. Employers anchor
                  tamper-evident SHA-256 document proofs, candidates keep complete control over
                  salary disclosure, and HR teams verify authenticity in milliseconds.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={handleGetStarted}
                    className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                  >
                    <span>Get Started</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={handleExplorePlatform}
                    className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-slate-100 bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <span>Explore Platform</span>
                  </button>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
                  <span>SHA-256 Cryptographic Hashing</span>
                  <span aria-hidden="true">·</span>
                  <span>Candidate-Locked Salary Vault</span>
                  <span aria-hidden="true">·</span>
                  <span>Explainable Risk Analysis</span>
                </div>
              </div>

              <div className="lg:col-span-6 flex">
                <div className="relative w-full rounded-xl overflow-hidden border border-slate-800 bg-[#0B1325]">
                  <ResilientImage
                    src={GENERATED_ASSETS.heroVault}
                    alt="OFFERTRUST NEXUS cryptographic security operations vault"
                    fallbackTitle="OFFERTRUST NEXUS Security Architecture"
                    className="w-full h-64 sm:h-80 lg:h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#060B18]/85 via-[#060B18]/20 to-transparent" />
                  <div className="absolute bottom-5 left-5 right-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div>
                      <div className="text-xs font-mono text-cyan-300">
                        SHA-256 Ledger Integrity
                      </div>
                      <div className="text-sm font-medium text-white mt-0.5">
                        Tamper-evident offer attestation without exposing private compensation
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Full-width 4-column Synthetic Demo KPI Strip */}
            <div className="mt-12 pt-8 border-t border-slate-800/80 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-medium text-slate-400">
                  Illustrative Platform Telemetry (Synthetic Demonstration Data)
                </span>
                <span className="text-xs text-slate-500">
                  No real employer records are represented in demo metrics
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {DEMO_HEADLINE_STATS.map((stat) => (
                  <div
                    key={stat.label}
                    className="p-5 rounded-xl bg-[#0C1529] border border-slate-800/90"
                  >
                    <div className="font-mono text-2xl font-bold text-white tabular-nums">
                      {stat.value}
                    </div>
                    <div className="mt-1 text-sm font-medium text-slate-200">{stat.label}</div>
                    <div className="mt-0.5 text-xs text-slate-400">{stat.context}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Product Features Section (Asymmetric Bento Grid) */}
        <section id="features" className="py-20 border-b border-slate-800/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-3">
              <div className="text-xs font-medium text-cyan-400">Platform Capabilities</div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
                Cryptographic proof built for candidates, HR, and issuing employers
              </h2>
              <p className="text-base text-slate-300 leading-relaxed">
                Replace unverifiable PDF attachments and manual recruiter phone calls with
                deterministic document fingerprints and explicit consent workflows.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Marquee Card (2 cols) */}
              <div className="md:col-span-2 p-7 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                    <Fingerprint className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-xl font-semibold text-white">
                    Deterministic SHA-256 Document Fingerprinting
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                    Every issued offer PDF produces a unique 256-bit cryptographic digest anchored
                    to the issuing organization’s verified domain identity. Changing a single digit
                    in salary, title, or start date immediately invalidates the fingerprint and
                    surfaces an explainable tamper alert.
                  </p>
                </div>
                <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono text-slate-400">
                  <span>Algorithm: SHA-256</span>
                  <span>·</span>
                  <span>Zero PDF Storage Required</span>
                  <span>·</span>
                  <span>Instant Client-Side Digest</span>
                </div>
              </div>

              {/* Card 2 (1 col) */}
              <div className="p-7 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
                    <EyeOff className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-xl font-semibold text-white">
                    Candidate Salary Privacy Vault
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Prove an offer is authentic without revealing base salary or equity figures.
                    HR teams submit scoped access requests that candidates approve, mask, or
                    decline with automatic expiration.
                  </p>
                </div>
                <div className="text-xs font-medium text-cyan-400">
                  Granular Field-Level Consent
                </div>
              </div>

              {/* Card 3 (1 col) */}
              <div className="p-7 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
                    <KeyRound className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-xl font-semibold text-white">
                    Company Domain Attestation
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Issuing organizations register cryptographic signing keys tied to verified DNS
                    TXT records, stopping lookalike recruiter domains and forged offer letters.
                  </p>
                </div>
                <div className="text-xs font-medium text-cyan-400">
                  KYB & DNS Key Verification
                </div>
              </div>

              {/* Card 4 (2 cols) */}
              <div className="md:col-span-2 p-7 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                    <FileCheck2 className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-xl font-semibold text-white">
                    Explainable Risk Intelligence & Fraud Investigation
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                    Instead of opaque pass/fail flags, OFFERTRUST NEXUS breaks down hash integrity,
                    PDF producer metadata, timestamp consistency, and issuer ledger matches—backed
                    by a structured fraud investigation and candidate appeal workflow.
                  </p>
                </div>
                <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between flex-wrap gap-3">
                  <span className="text-xs text-slate-400">
                    Test live SHA-256 verification right in your browser
                  </span>
                  <button
                    type="button"
                    onClick={handleExplorePlatform}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200 transition-colors"
                  >
                    <span>Launch Offer Verifier</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works Section */}
        <section id="how-it-works" className="py-20 bg-[#080E1E] border-b border-slate-800/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="max-w-2xl space-y-3">
              <div className="text-xs font-medium text-cyan-400">How It Works</div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
                Four verifiable steps from issuance to audit history
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                {
                  num: '01.',
                  title: 'Company Issues Signed Offer',
                  desc: 'Verified employers issue an offer letter and anchor its SHA-256 fingerprint and issuer signature to the OFFERTRUST NEXUS registry.',
                },
                {
                  num: '02.',
                  title: 'Candidate Secures Vault',
                  desc: 'Candidates upload or receive their offer proof, configure default salary masking rules, and track offer validity windows.',
                },
                {
                  num: '03.',
                  title: 'HR Requests Scoped Check',
                  desc: 'Reviewing HR teams verify offer authenticity via PDF or Offer ID and request temporary permission when salary review is needed.',
                },
                {
                  num: '04.',
                  title: 'Immutable Audit & Appeals',
                  desc: 'Every lookup, consent decision, and anomaly inspection is recorded in a tamper-evident audit trail with formal appeal support.',
                },
              ].map((step) => (
                <div
                  key={step.num}
                  className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-3"
                >
                  <div className="font-mono text-sm font-semibold text-cyan-400">{step.num}</div>
                  <h3 className="font-display text-lg font-semibold text-white">{step.title}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Offer Verification Process Section */}
        <section id="verification-process" className="py-20 border-b border-slate-800/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="rounded-xl bg-[#0C1529] border border-slate-800 p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-4">
                <div className="text-xs font-medium text-cyan-400">
                  Offer Verification Process
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
                  Inspect any offer PDF for cryptographic integrity and hidden edits
                </h2>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                  Our verification interface computes the document’s SHA-256 hash directly in the
                  browser, validates PDF metadata lineage, scores multi-factor risk indicators, and
                  explains every finding in plain language.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-sm text-slate-200">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Real-time Web Crypto SHA-256 computation</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>PDF producer & modification inspection</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Explainable pass/fail evidence breakdown</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Interactive synthetic test PDFs included</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 flex flex-col justify-center items-start lg:items-end space-y-4">
                <div className="w-full p-5 rounded-lg bg-[#060B18] border border-slate-800 font-mono text-xs space-y-2">
                  <div className="text-slate-400">Sample Fingerprint Output</div>
                  <div className="text-cyan-300 break-all">
                    9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08
                  </div>
                  <div className="pt-2 flex items-center justify-between text-emerald-400">
                    <span>Issuer Ledger Match: Confirmed</span>
                    <span>Risk: 4 / 100</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleExplorePlatform}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors"
                >
                  <span>Open Offer Verification Interface</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Security and Privacy Section */}
        <section id="security" className="py-20 bg-[#080E1E] border-b border-slate-800/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-5 flex">
              <div className="w-full rounded-xl overflow-hidden border border-slate-800 bg-[#0C1529]">
                <ResilientImage
                  src={GENERATED_ASSETS.cryptoModule}
                  alt="Cryptographic hardware security module and prism visualization"
                  fallbackTitle="Cryptographic Verification Engine"
                  className="w-full h-64 lg:h-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="space-y-3">
                <div className="text-xs font-medium text-cyan-400">Security & Privacy</div>
                <h2 className="font-display text-3xl font-bold text-white text-balance">
                  Verification without compromising candidate compensation privacy
                </h2>
                <p className="text-base text-slate-300 leading-relaxed">
                  OFFERTRUST NEXUS separates document authenticity from sensitive salary data.
                  Third-party HR teams can confirm that an offer letter is genuine while base pay,
                  equity grants, and signing bonuses stay encrypted behind candidate-controlled
                  consent rules.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-[#0C1529] border border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Lock className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                    <span>Zero-Consent Salary Lock</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Compensation fields remain masked by default until the candidate explicitly
                    grants time-bound access.
                  </p>
                </div>

                <div className="p-4 rounded-lg bg-[#0C1529] border border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <ShieldCheck className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                    <span>Immutable Audit Trail</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Every verification lookup, consent approval, and company revocation is logged
                    with actor attribution.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Statistics Section with Recharts & Clear Synthetic Label */}
        <section id="demo-metrics" className="py-20 border-b border-slate-800/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center gap-2 text-xs font-medium text-cyan-400">
                  <TrendingUp className="w-4 h-4" aria-hidden="true" />
                  <span>Platform Analytics · Synthetic Demo Dataset</span>
                </div>
                <h2 className="font-display text-3xl font-bold text-white">
                  Simulated verification volume & anomaly detection
                </h2>
              </div>
            </div>

            <SyntheticDemoNotice label="Synthetic Demonstration Data — The chart below displays simulated 6-month verification volume and prevented forgery counts for frontend demonstration purposes." />

            <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                <div>
                  <div className="text-sm font-semibold text-white">
                    Monthly Verified Offers vs. Flagged Forgeries (Demo)
                  </div>
                  <div className="text-xs text-slate-400">
                    Jun – Nov 2026 · Synthetic Demonstration Metrics
                  </div>
                </div>
                <div className="flex items-center gap-5 text-xs">
                  <span className="flex items-center gap-2 text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-xs bg-cyan-400 inline-block" />
                    Verified Offers
                  </span>
                  <span className="flex items-center gap-2 text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-xs bg-blue-500 inline-block" />
                    Prevented Forgeries
                  </span>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={LANDING_DEMO_METRICS} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="cyanFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="blueFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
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
                    <Area
                      type="monotone"
                      dataKey="verifiedOffers"
                      name="Verified Offers (Demo)"
                      stroke="#22d3ee"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#cyanFill)"
                    />
                    <Area
                      type="monotone"
                      dataKey="preventedForgeries"
                      name="Prevented Forgeries (Demo)"
                      stroke="#3b82f6"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#blueFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Role Workspace Launcher */}
        <section className="py-20 bg-[#080E1E]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-2">
                <div className="text-xs font-medium text-cyan-400">Interactive Role Portals</div>
                <h2 className="font-display text-3xl font-bold text-white">
                  Explore every dashboard in demo mode
                </h2>
                <p className="text-sm text-slate-300 max-w-2xl">
                  Launch any role workspace directly with synthetic demo personas, or sign in via
                  the full authentication flow.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGetStarted}
                className="px-5 py-2.5 text-sm font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Create Demo Account
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {(
                [
                  {
                    role: 'candidate',
                    title: 'Candidate Portal',
                    desc: 'Upload offers, inspect SHA-256 verification, control salary privacy, and manage HR access requests.',
                  },
                  {
                    role: 'hr',
                    title: 'HR Verifier Desk',
                    desc: 'Verify candidate offers, request scoped salary access, and audit past verification checks.',
                  },
                  {
                    role: 'company',
                    title: 'Company Issuer',
                    desc: 'Issue cryptographically signed offers, monitor acceptance status, and revoke compromised proofs.',
                  },
                  {
                    role: 'admin',
                    title: 'Administrator Console',
                    desc: 'Govern users, approve company KYB, investigate fraud anomalies, resolve appeals, and export audit logs.',
                  },
                ] as { role: UserRole; title: string; desc: string }[]
              ).map((item) => (
                <div
                  key={item.role}
                  className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-2">
                    <h3 className="font-display text-lg font-semibold text-white">{item.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDemoPortal(item.role)}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-cyan-300 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/50 rounded-lg transition-colors"
                  >
                    Enter {item.title}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
};

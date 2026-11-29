import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FlaskConical,
  Loader2,
  Play,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { OfferDnaPanel } from '../components/OfferDnaPanel';
import { OfferForensicsPanel } from '../components/OfferForensicsPanel';
import { TrustPassportTimeline } from '../components/TrustPassportCard';
import { CopyHashButton, SyntheticDemoNotice } from '../components/StatusIndicator';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import { apiUrl } from '../lib/apiClient';
import type { AdversarialScenarioResult } from '../types';

const SCENARIOS: {
  id: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  label: string;
  tag: string;
  desc: string;
}[] = [
  {
    id: 'A',
    label: 'A. Original Signed Offer',
    tag: 'Authentic Baseline',
    desc: 'Valid Ed25519 employer signature + exact SHA-256 match + clean single %%EOF PDF.',
  },
  {
    id: 'B',
    label: 'B. Modified Salary Document',
    tag: 'Tamper Detection',
    desc: 'Compensation edited ($195k → $245k), ModDate shifted +14d, 2 %%EOF markers.',
  },
  {
    id: 'C',
    label: 'C. Exact Duplicate Offer',
    tag: 'Offer DNA Dedupe',
    desc: 'Identical PDF bytes re-uploaded under a new filename; SHA-256 collision detected.',
  },
  {
    id: 'D',
    label: 'D. Similar Doc / Different Formatting',
    tag: 'Normalized DNA',
    desc: 'Print-to-PDF re-export changes raw bytes while preserving 100% of offer text.',
  },
  {
    id: 'E',
    label: 'E. Company Confirmation Pending',
    tag: 'Trust Passport',
    desc: 'Candidate-anchored proof awaiting employer Ed25519 counter-signature.',
  },
  {
    id: 'F',
    label: 'F. Fraud Report & Appeal Workflow',
    tag: 'Due Process',
    desc: 'Anomaly flag → FraudGraph lead → Candidate appeal → TrustLedger chained audit.',
  },
];

export const AdversarialLabPage: React.FC = () => {
  const { currentUser, setCurrentView, openPassportView } = useOfferTrust();
  const [selectedId, setSelectedId] = useState<'A' | 'B' | 'C' | 'D' | 'E' | 'F'>('A');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AdversarialScenarioResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const executeScenario = async (id: 'A' | 'B' | 'C' | 'D' | 'E' | 'F') => {
    setSelectedId(id);
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl('/api/lab/run-scenario'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarioId: id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to execute scenario.');
        return;
      }
      setResult(data.result);
    } catch {
      setErrorMsg('Network error executing Adversarial Lab scenario.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setCurrentView(currentUser ? 'dashboard' : 'landing')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-cyan-300 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{currentUser ? 'Return to Dashboard' : 'Return to Home'}</span>
            </button>
            <div className="flex items-center gap-2.5">
              <FlaskConical className="w-6 h-6 text-cyan-400" />
              <h1 className="font-display text-3xl font-bold text-white">
                Adversarial Demonstration Lab
              </h1>
            </div>
            <p className="text-sm text-slate-300">
              Execute six real cryptographic & forensic test scenarios against live SHA-256,
              Ed25519, PDF stream parsing, OfferForensics AI, FraudGraph, and TrustLedger APIs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openPassportView('OTP-2026-8841')}
            className="px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-cyan-300 whitespace-nowrap shrink-0"
          >
            Inspect Public QR Passport
          </button>
        </div>

        <SyntheticDemoNotice label="Live Adversarial Execution — Every scenario generates real PDF bytes on the server, runs real SHA-256 & Ed25519 checks, and outputs explainable evidence without hardcoding success." />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Scenario Selector */}
          <div className="lg:col-span-4 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Select Adversarial Test Scenario (A–F)
            </div>
            {SCENARIOS.map((sc) => {
              const active = selectedId === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  disabled={running}
                  onClick={() => executeScenario(sc.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors space-y-1.5 ${
                    active && result?.scenarioId === sc.id
                      ? 'bg-cyan-500/10 border-cyan-400'
                      : 'bg-[#0C1529] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{sc.label}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#060B18] border border-slate-800 text-cyan-300">
                      {sc.tag}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{sc.desc}</p>
                  <div className="pt-1 flex items-center gap-1.5 text-xs font-semibold text-cyan-400">
                    <Play className="w-3 h-3" />
                    <span>Run Scenario {sc.id}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Scenario Output */}
          <div className="lg:col-span-8 space-y-6">
            {running ? (
              <div className="p-14 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col items-center justify-center text-center space-y-3">
                <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
                <div className="text-sm font-semibold text-white">
                  Executing Scenario {selectedId} on Backend Verification Pipeline...
                </div>
                <div className="text-xs text-slate-400">
                  Running SHA-256 DNA, Ed25519 signature check, PDF stream forensics, and TrustLedger...
                </div>
              </div>
            ) : errorMsg ? (
              <div className="p-6 rounded-xl bg-rose-950/30 border border-rose-500/40 text-xs text-rose-300">
                {errorMsg}
              </div>
            ) : !result ? (
              <div className="p-14 rounded-xl bg-[#0C1529] border border-slate-800 text-center space-y-4">
                <FlaskConical className="w-10 h-10 text-cyan-400 mx-auto" />
                <div className="text-base font-semibold text-white">
                  Choose a scenario on the left to run live verification
                </div>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Each test inspects a synthetic PDF artifact and shows the input document,
                  processing steps, cryptographic results, Offer DNA diffs, evidence, explanation,
                  and final verification status.
                </p>
                <button
                  type="button"
                  onClick={() => executeScenario('B')}
                  className="px-5 py-2.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold"
                >
                  Run Scenario B (Modified Salary Demo)
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Final Verification Status Header */}
                <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="text-xs font-mono text-cyan-400">
                        SCENARIO {result.scenarioId} RESULT
                      </div>
                      <h2 className="font-display text-2xl font-bold text-white mt-0.5">
                        {result.title}
                      </h2>
                      <p className="text-xs text-slate-300 mt-1">{result.subtitle}</p>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-400">Final Verification Status</div>
                      <div
                        className={`mt-1 text-sm font-bold ${
                          result.finalRiskScore < 20
                            ? 'text-emerald-400'
                            : result.finalRiskScore < 60
                            ? 'text-amber-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {result.finalStatus}
                      </div>
                      <div className="font-mono text-xs text-slate-400 mt-0.5">
                        Risk Score: {result.finalRiskScore} / 100
                      </div>
                    </div>
                  </div>

                  {/* Explanation Banner */}
                  <div className="p-4 rounded-lg bg-[#060B18] border border-slate-800 text-xs text-slate-200 leading-relaxed">
                    <span className="font-semibold text-cyan-300">Explanation: </span>
                    {result.explanation}
                  </div>
                </div>

                {/* 1. Input Document & 2. Processing Steps */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-white">
                        1. Input Document
                      </h3>
                      <a
                        href={apiUrl(`/api/offers/${
                          result.scenarioId === 'E'
                            ? 'OTN-2026-6109'
                            : result.scenarioId === 'F'
                            ? 'OTN-2026-4118?variant=tampered'
                            : 'OTN-2026-8841'
                        }/sample-pdf`)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-400 hover:text-cyan-300"
                      >
                        <Download className="w-3 h-3" />
                        <span>Download PDF</span>
                      </a>
                    </div>
                    <div className="text-xs font-mono text-cyan-300 truncate">
                      {result.inputDocument.fileName} ({result.inputDocument.sizeBytes} bytes)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {result.inputDocument.metadataSummary}
                    </div>
                    <pre className="p-3 rounded-lg bg-[#060B18] border border-slate-800 font-mono text-[11px] text-slate-300 whitespace-pre-wrap max-h-48 overflow-y-auto">
                      {result.inputDocument.documentTextPreview}
                    </pre>
                  </div>

                  <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800 space-y-3">
                    <div className="flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-cyan-400" />
                      <h3 className="font-display text-sm font-semibold text-white">
                        2. Processing Steps
                      </h3>
                    </div>
                    <div className="space-y-2">
                      {result.processingSteps.map((st) => (
                        <div
                          key={st.step}
                          className="p-2.5 rounded-lg bg-[#060B18] border border-slate-800 text-xs flex items-start gap-2.5"
                        >
                          {st.outcome === 'ok' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            <ShieldAlert
                              className={`w-4 h-4 shrink-0 mt-0.5 ${
                                st.outcome === 'alert' ? 'text-rose-400' : 'text-amber-400'
                              }`}
                            />
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white">{st.module}</span>
                              <span className="font-mono text-[10px] text-slate-500">
                                {st.durationMs}ms
                              </span>
                            </div>
                            <div className="text-slate-300 mt-0.5">{st.action}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 3. Cryptographic Results */}
                <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800 space-y-3">
                  <h3 className="font-display text-sm font-semibold text-white">
                    3. Cryptographic Results
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800 space-y-1">
                      <div className="text-slate-400">SHA-256 Digest</div>
                      <CopyHashButton value={result.cryptographicResults.sha256Hash} compact />
                    </div>
                    <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800 space-y-1">
                      <div className="text-slate-400">Signature & Ledger Match</div>
                      <div className="font-mono text-cyan-300">
                        {result.cryptographicResults.signatureStatus}
                      </div>
                      <div className="text-slate-300">{result.cryptographicResults.ledgerMatch}</div>
                    </div>
                  </div>
                </div>

                {/* 4. Detected Differences (Offer DNA) */}
                <OfferDnaPanel
                  submittedSha256={result.cryptographicResults.sha256Hash}
                  normalizedTextHash={result.cryptographicResults.normalizedTextHash}
                  simhash64={result.cryptographicResults.simhash64}
                  dnaComparison={result.detectedDifferences}
                />

                {/* 5 & 6. Evidence + Forensics Explanation + AI Assessment */}
                <OfferForensicsPanel
                  forensics={{
                    evidence: result.evidence,
                    indicators: [],
                    aiAssessment: result.aiAssessment,
                    extractedFields: {
                      companyName: null,
                      candidateName: null,
                      designation: null,
                      compensation: null,
                      baseSalaryNumeric: null,
                      annualCtc: null,
                      annualCtcNumeric: null,
                      fixedSalary: null,
                      fixedSalaryNumeric: null,
                      variableSalary: null,
                      variableSalaryNumeric: null,
                      joiningDate: null,
                      hrEmail: null,
                      offerCode: null,
                      issuedDate: null,
                      expiryDate: null,
                      extractionMethod: 'pdf_text_stream',
                    },
                    rawExtractedText: result.inputDocument.documentTextPreview,
                  }}
                />

                {/* 7. Offer Trust Passport Lifecycle Timeline */}
                <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800">
                  <TrustPassportTimeline steps={result.passportTimeline} />
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

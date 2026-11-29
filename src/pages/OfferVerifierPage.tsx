import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Fingerprint,
  FlaskConical,
  Loader2,
  ShieldAlert,
  Upload,
  XCircle,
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
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { FraudDetectorResultsCard } from '../components/AiFraudDetectorPanel';
import { DuplicateOfferPanel } from '../components/DuplicateOfferPanel';
import { OfferDnaPanel } from '../components/OfferDnaPanel';
import { OfferForensicsPanel } from '../components/OfferForensicsPanel';
import {
  CopyHashButton,
  StatusIndicator,
  SyntheticDemoNotice,
} from '../components/StatusIndicator';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import { apiUrl } from '../lib/apiClient';
import type { VerificationAnalysisResult } from '../types';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export const OfferVerifierPage: React.FC = () => {
  const {
    offers,
    currentUser,
    authToken,
    setCurrentView,
    openPassportView,
    refreshBootstrap,
  } = useOfferTrust();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expectedOfferCode, setExpectedOfferCode] = useState('');
  const [result, setResult] = useState<VerificationAnalysisResult | null>(null);

  const runServerAnalysis = async (payload: {
    fileName?: string;
    mimeType?: string;
    fileBase64?: string;
    presetMode?: 'authentic' | 'tampered' | 'unregistered' | 'suspicious';
  }) => {
    setErrorMsg(null);
    setAnalyzing(true);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const res = await fetch(apiUrl('/api/verify/analyze'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...payload,
          expectedOfferCode: expectedOfferCode.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Document verification failed.');
        return;
      }
      setResult(data.result);
      await refreshBootstrap();
    } catch {
      setErrorMsg('Unable to communicate with the verification backend.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFileSelected = async (file: File) => {
    const ext = file.name.toLowerCase();
    const validType =
      ext.endsWith('.pdf') ||
      ext.endsWith('.png') ||
      ext.endsWith('.jpg') ||
      ext.endsWith('.jpeg') ||
      ext.endsWith('.txt') ||
      file.type === 'application/pdf' ||
      file.type.startsWith('image/') ||
      file.type === 'text/plain';

    if (!validType) {
      setErrorMsg('Please upload a PDF, PNG/JPEG scan (for OCR), or TXT offer document.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Maximum file size is 10 MB.');
      return;
    }

    const buffer = await file.arrayBuffer();
    const mimeType =
      file.type ||
      (ext.endsWith('.png')
        ? 'image/png'
        : ext.endsWith('.jpg') || ext.endsWith('.jpeg')
        ? 'image/jpeg'
        : ext.endsWith('.txt')
        ? 'text/plain'
        : 'application/pdf');

    await runServerAnalysis({
      fileName: file.name,
      mimeType,
      fileBase64: arrayBufferToBase64(buffer),
    });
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
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-cyan-300 transition-colors mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{currentUser ? 'Return to Dashboard' : 'Return to Home'}</span>
            </button>
            <h1 className="font-display text-3xl font-bold text-white">
              Offer Verification Interface
            </h1>
            <p className="text-sm text-slate-300">
              Upload any employment offer PDF or scanned image to run Offer DNA SHA-256 comparison,
              Ed25519 signature verification, PDF stream inspection, and OfferForensics AI OCR.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setCurrentView('lab')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/50 text-xs font-semibold text-cyan-300 whitespace-nowrap shrink-0"
          >
            <FlaskConical className="w-4 h-4" />
            <span>Open 6-Scenario Adversarial Lab</span>
          </button>
        </div>

        <SyntheticDemoNotice label="Real Cryptographic & Forensic Pipeline — Server-side SHA-256 hashing, Ed25519 signature checks, PDF structural parsing, and Gemini multimodal OCR (when GEMINI_API_KEY is configured)." />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Upload & Presets Column */}
          <div className="lg:col-span-5 space-y-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileSelected(file);
              }}
              className={`p-8 rounded-xl border-2 border-dashed transition-colors text-center space-y-4 ${
                dragActive
                  ? 'border-cyan-400 bg-cyan-500/10'
                  : 'border-slate-700 bg-[#0C1529] hover:border-slate-600'
              }`}
            >
              <div className="w-12 h-12 mx-auto rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <Upload className="w-6 h-6" aria-hidden="true" />
              </div>

              <div className="space-y-1">
                <div className="text-sm font-semibold text-white">
                  Drop an offer PDF or scanned image here
                </div>
                <p className="text-xs text-slate-400">
                  Supports PDF, PNG/JPG (Gemini OCR), and TXT · Max 10 MB
                </p>
              </div>

              <div className="max-w-xs mx-auto text-left space-y-1">
                <label className="block text-[11px] text-slate-400">
                  Optional Reference Offer Code (for DNA diff)
                </label>
                <input
                  type="text"
                  value={expectedOfferCode}
                  onChange={(e) => setExpectedOfferCode(e.target.value)}
                  placeholder="e.g. OTN-2026-8841"
                  className="w-full px-3 py-2 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none font-mono text-xs text-white"
                />
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf,image/png,image/jpeg,.png,.jpg,.jpeg,text/plain,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileSelected(f);
                }}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={analyzing}
                className="px-5 py-2.5 text-sm font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 rounded-lg transition-colors"
              >
                Select File to Verify
              </button>

              {errorMsg && <p className="text-xs text-rose-400 pt-1">{errorMsg}</p>}
            </div>

            {/* Synthetic Test Presets */}
            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-200">
                  Test With Synthetic Sample PDFs
                </div>
                <a
                  href={apiUrl('/api/offers/OTN-2026-8841/sample-pdf')}
                  className="inline-flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-300"
                >
                  <Download className="w-3 h-3" />
                  <span>Sample PDF</span>
                </a>
              </div>
              <p className="text-xs text-slate-400">
                Execute real backend SHA-256, Offer DNA, and OfferForensics checks on synthetic PDFs:
              </p>
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => runServerAnalysis({ presetMode: 'authentic' })}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/40 text-left flex items-center justify-between transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-emerald-400">
                      1. Authentic Demo Offer (OTN-2026-8841)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Matches Northstar Cloud Systems (Demo) + valid Ed25519 signature
                    </div>
                  </div>
                  <span className="text-xs text-slate-300">Run</span>
                </button>

                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => runServerAnalysis({ presetMode: 'tampered' })}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] hover:bg-slate-900 border border-slate-800 hover:border-rose-500/40 text-left flex items-center justify-between transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-rose-400">
                      2. Modified Salary Offer (OTN-2026-4118)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      +$45k salary delta, 2 %%EOF markers & SHA-256 divergence
                    </div>
                  </div>
                  <span className="text-xs text-slate-300">Run</span>
                </button>

                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => runServerAnalysis({ presetMode: 'unregistered' })}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] hover:bg-slate-900 border border-slate-800 hover:border-amber-500/40 text-left flex items-center justify-between transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-amber-400">
                      3. Unregistered Demo Offer
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Valid hash computed, absent from issuer ledger
                    </div>
                  </div>
                  <span className="text-xs text-slate-300">Run</span>
                </button>

                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => runServerAnalysis({ presetMode: 'suspicious' })}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] hover:bg-slate-900 border border-slate-800 hover:border-rose-500/40 text-left flex items-center justify-between transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-rose-400">
                      4. Suspicious Webmail HR & Expired Offer
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Gmail HR domain, CTC mismatch & post-issue edit
                    </div>
                  </div>
                  <span className="text-xs text-slate-300">Run</span>
                </button>
              </div>
            </div>
          </div>

          {/* Results Column */}
          <div className="lg:col-span-7">
            {analyzing ? (
              <div className="p-12 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col items-center justify-center text-center space-y-4">
                <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white">
                    Running Offer DNA, Ed25519 Verification & OfferForensics AI
                  </div>
                  <div className="text-xs text-slate-400">
                    Inspecting SHA-256 digest, PDF streams, and normalized content fingerprints...
                  </div>
                </div>
              </div>
            ) : !result ? (
              <div className="p-12 rounded-xl bg-[#0C1529] border border-slate-800 flex flex-col items-center justify-center text-center space-y-3">
                <Fingerprint className="w-10 h-10 text-slate-600" aria-hidden="true" />
                <div className="text-sm font-semibold text-slate-200">
                  No document analyzed yet
                </div>
                <p className="text-xs text-slate-400 max-w-md">
                  Upload a PDF or scan on the left, or run one of the synthetic sample offers to
                  inspect Offer DNA visual fingerprints, OfferForensics AI findings, and Trust Passport status.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Verification Status Banner */}
                <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs text-slate-400">Verification Outcome</div>
                      <div className="flex items-center gap-3 flex-wrap">
                        <h2 className="font-display text-xl font-bold text-white">
                          {result.fileName}
                        </h2>
                        <StatusIndicator status={result.status} />
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs text-slate-400">Composite Risk Score</div>
                      <div
                        className={`font-mono text-2xl font-bold tabular-nums ${
                          result.riskScore < 20
                            ? 'text-emerald-400'
                            : result.riskScore < 70
                            ? 'text-amber-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {result.riskScore} / 100
                      </div>
                    </div>
                  </div>

                  {/* SHA-256 Fingerprint Display */}
                  <div className="p-4 rounded-lg bg-[#060B18] border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-400">
                        SHA-256 Document Fingerprint
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        Analyzed {result.analyzedAt}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <code className="font-mono text-xs text-cyan-300 break-all">
                        {result.sha256Hash}
                      </code>
                      <CopyHashButton value={result.sha256Hash} compact />
                    </div>
                  </div>

                  {/* Document Details Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800/80 space-y-2 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-slate-200">
                        <FileText className="w-4 h-4 text-cyan-400" />
                        <span>PDF Structural Metadata</span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>Size / Pages</span>
                        <span className="font-mono text-slate-200 tabular-nums">
                          {(result.fileSizeBytes / 1024).toFixed(1)} KB · {result.documentDetails.pageCount}p
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>PDF Producer</span>
                        <span className="text-slate-200 truncate max-w-[180px]">
                          {result.documentDetails.pdfProducer}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>%%EOF Markers</span>
                        <span
                          className={`font-mono ${
                            result.documentDetails.eofCount > 1 ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          {result.documentDetails.eofCount}
                        </span>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800/80 space-y-2 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-slate-200">
                        <ShieldAlert className="w-4 h-4 text-cyan-400" />
                        <span>Issuer & Trust Passport</span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>Issuer Confirmation</span>
                        <span className="font-mono uppercase text-cyan-300">
                          {result.issuerConfirmationStatus}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>Signature Header</span>
                        <span className="font-mono text-slate-200 truncate max-w-[170px]">
                          {result.documentDetails.signatureHeader}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-slate-400">
                        <span>Matched Offer</span>
                        {result.matchedOffer ? (
                          <button
                            type="button"
                            onClick={() => openPassportView(result.matchedOffer!.passportId)}
                            className="inline-flex items-center gap-1 font-mono text-cyan-300 hover:underline"
                          >
                            <span>{result.matchedOffer.offerCode}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="font-mono text-slate-500">None</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Module 1 & 5: AI Offer Fraud Detector + Issuer Authenticity */}
                <FraudDetectorResultsCard analysis={result} />

                {/* Module 2: Duplicate Offer Intelligence */}
                <DuplicateOfferPanel intelligence={result.duplicateIntelligence} />

                {/* Offer DNA Engine Panel */}
                <OfferDnaPanel
                  submittedSha256={result.sha256Hash}
                  normalizedTextHash={result.normalizedTextHash}
                  simhash64={result.simhash64}
                  baselineSha256={
                    result.matchedOffer?.versions?.[0]?.sha256Hash ??
                    offers.find((o) => o.offerCode === result.dnaComparison.matchedOfferCode)?.sha256Hash
                  }
                  dnaComparison={result.dnaComparison}
                  versions={result.matchedOffer?.versions}
                />

                {/* OfferForensics AI Panel */}
                <OfferForensicsPanel forensics={result.forensics} />

                {/* Risk Assessment Chart */}
                <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">
                      Risk Assessment Breakdown
                    </h3>
                    <p className="text-xs text-slate-400">
                      Lower scores indicate stronger cryptographic and structural integrity
                    </p>
                  </div>
                  <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={result.riskFactors}
                        layout="vertical"
                        margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                        <XAxis type="number" domain={[0, 100]} stroke="#94a3b8" fontSize={11} />
                        <YAxis
                          type="category"
                          dataKey="label"
                          stroke="#cbd5e1"
                          fontSize={11}
                          width={125}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: '#334155',
                            borderRadius: '8px',
                            color: '#f8fafc',
                            fontSize: '12px',
                          }}
                        />
                        <Bar
                          dataKey="score"
                          name="Risk Factor Score"
                          fill={
                            result.riskScore < 20
                              ? '#10b981'
                              : result.riskScore < 70
                              ? '#f59e0b'
                              : '#f43f5e'
                          }
                          radius={[0, 4, 4, 0]}
                          barSize={18}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Explainable Verification Results */}
                <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-4">
                  <h3 className="font-display text-base font-semibold text-white">
                    Explainable Verification Summary
                  </h3>
                  <div className="divide-y divide-slate-800/80">
                    {result.explanations.map((item) => (
                      <div key={item.check} className="py-3.5 first:pt-0 last:pb-0 flex items-start gap-3">
                        {item.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        )}
                        <div className="space-y-0.5">
                          <div className="text-sm font-medium text-white">{item.check}</div>
                          <p className="text-xs text-slate-300 leading-relaxed">{item.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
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

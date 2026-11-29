import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  FileSearch,
  Info,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { apiUrl } from '../lib/apiClient';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import type {
  FraudDetectorReport,
  IssuerDigitalVerification,
  VerificationAnalysisResult,
} from '../types';
import { DuplicateOfferPanel } from './DuplicateOfferPanel';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const b64 = result.includes(',') ? result.split(',').pop() ?? '' : result;
      resolve(b64);
    };
    reader.onerror = () => reject(new Error('Failed to read PDF file.'));
    reader.readAsDataURL(file);
  });
}

export const IssuerVerificationBanner: React.FC<{
  verification: IssuerDigitalVerification;
}> = ({ verification }) => {
  const styles =
    verification.badge === 'GREEN'
      ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-200'
      : verification.badge === 'YELLOW'
      ? 'border-amber-500/40 bg-amber-950/20 text-amber-200'
      : 'border-rose-500/40 bg-rose-950/20 text-rose-200';

  const badgeText =
    verification.badge === 'GREEN'
      ? 'GREEN – ISSUER VERIFIED'
      : verification.badge === 'YELLOW'
      ? 'YELLOW – PENDING VERIFICATION'
      : 'RED – VERIFICATION FAILED';

  return (
    <div className={`rounded-xl border p-4 space-y-3 ${styles}`}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {verification.badge === 'GREEN' ? (
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : verification.badge === 'YELLOW' ? (
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
          )}
          <div>
            <p className="text-[11px] uppercase tracking-wider opacity-80">
              Cryptographic Issuer Authenticity Status
            </p>
            <h4 className="text-sm font-bold tracking-tight">{badgeText}</h4>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 text-xs font-mono">
          <span>
            Company KYB:{' '}
            <strong className={verification.companyIdentityConfirmed ? 'text-emerald-300' : 'text-rose-300'}>
              {verification.companyIdentityConfirmed ? 'Confirmed' : 'Unconfirmed'}
            </strong>
          </span>
          <span>
            SHA-256:{' '}
            <strong className={verification.documentHashMatched ? 'text-emerald-300' : 'text-rose-300'}>
              {verification.documentHashMatched ? 'Matched' : 'Mismatch'}
            </strong>
          </span>
          <span>
            Ed25519 Sig:{' '}
            <strong className={verification.digitalSignatureValid ? 'text-emerald-300' : 'text-amber-300'}>
              {verification.digitalSignatureValid ? 'Valid' : 'Missing/Invalid'}
            </strong>
          </span>
        </div>
      </div>
      <p className="text-xs leading-relaxed opacity-95">{verification.reason}</p>
      <p className="text-[11px] opacity-80 border-t border-white/10 pt-2">
        {verification.signatureNote}
      </p>
    </div>
  );
};

export const FraudDetectorResultsCard: React.FC<{
  analysis: VerificationAnalysisResult;
}> = ({ analysis }) => {
  const report: FraudDetectorReport = analysis.fraudDetector;
  const fields = analysis.forensics.extractedFields;

  const riskTone =
    report.riskLevel === 'LOW'
      ? {
          card: 'border-emerald-500/40 bg-emerald-950/15',
          badge: 'text-emerald-300',
          bar: 'bg-emerald-500',
        }
      : report.riskLevel === 'MEDIUM'
      ? {
          card: 'border-amber-500/40 bg-amber-950/15',
          badge: 'text-amber-300',
          bar: 'bg-amber-500',
        }
      : {
          card: 'border-rose-500/40 bg-rose-950/15',
          badge: 'text-rose-300',
          bar: 'bg-rose-500',
        };

  return (
    <div className="space-y-5">
      <IssuerVerificationBanner verification={analysis.issuerVerification} />

      {/* Fraud Risk Score Header */}
      <div className={`rounded-xl border p-5 space-y-4 ${riskTone.card}`}>
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-slate-400 font-semibold">
              <Bot className="w-4 h-4 text-cyan-400" />
              <span>AI Offer Fraud Detector Assessment</span>
            </div>
            <h3 className={`text-2xl font-bold tracking-tight tabular-nums ${riskTone.badge}`}>
              {report.riskLevel} RISK – {report.fraudRiskScore}/100
            </h3>
            <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
              {report.authenticityAssessment}
            </p>
          </div>

          <div className="w-full md:w-56 shrink-0 space-y-1.5">
            <div className="flex justify-between text-xs font-mono text-slate-400">
              <span>Risk Score</span>
              <span className="tabular-nums text-white">{report.fraudRiskScore} / 100</span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
              <div
                className={`h-full transition-all duration-300 ${riskTone.bar}`}
                style={{ width: `${report.fraudRiskScore}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>0 LOW</span>
              <span>31 MED</span>
              <span>70 HIGH</span>
            </div>
          </div>
        </div>

        {/* Mandatory Anti-Overclaim Advisory */}
        <div className="flex items-start gap-2.5 rounded-lg bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-xs text-slate-300">
          <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <span>
            Important: An AI risk score is advisory only and is NOT proof of authenticity. Only an
            authorized company confirmation or valid Ed25519 cryptographic signature establishes
            issuer authenticity.
          </span>
        </div>

        {/* Summary Checks */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {report.summaryChecks.map((chk) => {
            const ok = chk.status === 'passed' || chk.status === 'matched' || chk.status === 'confirmed';
            const warn = chk.status === 'warning' || chk.status === 'unverified';
            return (
              <div
                key={chk.id}
                className="rounded-lg bg-slate-950/70 border border-slate-800/90 p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">{chk.label}</span>
                  <span
                    className={`text-[11px] font-semibold uppercase ${
                      ok ? 'text-emerald-400' : warn ? 'text-amber-400' : 'text-rose-400'
                    }`}
                  >
                    {chk.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{chk.detail}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* 10 Extracted Offer Fields */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-white flex items-center gap-2">
            <FileSearch className="w-4 h-4 text-cyan-400" />
            Extracted Offer Letter Fields
          </h4>
          <span className="text-[11px] font-mono text-slate-400">
            Method: {fields.extractionMethod}
          </span>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {[
            { label: 'Company Name', value: fields.companyName },
            { label: 'Candidate Name', value: fields.candidateName },
            { label: 'Job Designation', value: fields.designation },
            { label: 'Annual CTC', value: fields.annualCtc ?? fields.compensation },
            { label: 'Fixed Salary', value: fields.fixedSalary },
            { label: 'Variable Salary', value: fields.variableSalary },
            { label: 'Joining Date', value: fields.joiningDate },
            { label: 'HR Email Address', value: fields.hrEmail },
            { label: 'Offer ID', value: fields.offerCode },
            { label: 'Issue Date', value: fields.issuedDate },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-3"
            >
              <div className="text-[11px] text-slate-400 mb-1">{item.label}</div>
              <div
                className={`font-medium break-words ${
                  item.value ? 'text-slate-100' : 'text-amber-400/80 italic'
                }`}
              >
                {item.value || 'Not detected'}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Detected Issues & Recommendations */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-2.5">
          <h4 className="text-sm font-semibold text-white">Detected Issues</h4>
          {report.detectedIssues.length === 0 ? (
            <p className="text-xs text-emerald-400 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              No suspicious anomalies or structural mismatches detected.
            </p>
          ) : (
            <ul className="space-y-2 text-xs text-rose-200">
              {report.detectedIssues.map((issue, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                  <span>{issue}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-2.5">
          <h4 className="text-sm font-semibold text-white">Verification Recommendations</h4>
          <ul className="space-y-2 text-xs text-slate-300">
            {report.verificationRecommendations.map((rec, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                <span>{rec}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

export const AiFraudDetectorPanel: React.FC = () => {
  const { authToken } = useOfferTrust();
  const [expectedOfferCode, setExpectedOfferCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VerificationAnalysisResult | null>(null);

  const runAnalysis = async (payload: Record<string, string>) => {
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch(apiUrl('/api/verify/analyze'), {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analysis failed');
      setResult(data.result as VerificationAnalysisResult);
    } catch (err: any) {
      setError(err?.message || 'Unable to run AI Fraud Detector');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setError('Please upload a PDF offer letter.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('PDF exceeds the 10 MB maximum limit.');
      return;
    }
    const b64 = await readFileAsBase64(file);
    await runAnalysis({
      fileName: file.name,
      mimeType: file.type,
      fileBase64: b64,
      ...(expectedOfferCode.trim() ? { expectedOfferCode: expectedOfferCode.trim() } : {}),
    });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Bot className="w-5 h-5 text-cyan-400" />
              AI Offer Fraud Detector & Duplicate Intelligence
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Upload any offer letter PDF to extract all 10 structured fields, evaluate 9 fraud
              signals, and check for duplicate fingerprints across stored records.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => runAnalysis({ presetMode: 'authentic' })}
              className="px-3 py-2 rounded-lg text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors disabled:opacity-50"
            >
              Test Low-Risk Signed PDF
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runAnalysis({ presetMode: 'tampered' })}
              className="px-3 py-2 rounded-lg text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-colors disabled:opacity-50"
            >
              Test Modified Salary PDF
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runAnalysis({ presetMode: 'suspicious' })}
              className="px-3 py-2 rounded-lg text-xs font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25 transition-colors disabled:opacity-50"
            >
              Test High-Risk Suspicious PDF
            </button>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Expected Offer ID (Optional)
            </label>
            <input
              type="text"
              value={expectedOfferCode}
              onChange={(e) => setExpectedOfferCode(e.target.value)}
              placeholder="e.g. OTN-2026-8841"
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-dashed border-cyan-500/40 bg-slate-950/80 hover:border-cyan-400 cursor-pointer text-xs font-medium text-cyan-300 transition-colors">
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Extracting Fields & Running Fraud Intelligence...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>Upload Offer Letter PDF (Max 10 MB)</span>
                </>
              )}
              <input
                type="file"
                accept="application/pdf,.pdf"
                disabled={loading}
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-rose-950/30 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}
      </div>

      {result && (
        <div className="space-y-6">
          <FraudDetectorResultsCard analysis={result} />
          <DuplicateOfferPanel intelligence={result.duplicateIntelligence} />
        </div>
      )}
    </div>
  );
};

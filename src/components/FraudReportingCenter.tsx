import React, { useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  FileUp,
  Paperclip,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import type { FraudReport } from '../types';
import { StatusIndicator } from './StatusIndicator';

const REPORT_TYPES = [
  'Fake offer letters',
  'Fake company identities',
  'Misleading salary information',
  'Fake HR representatives',
  'Altered offer documents',
  'Duplicate or suspicious recruitment offers',
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result ?? '');
      resolve(s.includes(',') ? s.split(',').pop() ?? '' : s);
    };
    reader.onerror = () => reject(new Error('Failed to read attachment.'));
    reader.readAsDataURL(file);
  });
}

export const FraudReportingCenter: React.FC<{ compactHeader?: boolean }> = ({
  compactHeader = false,
}) => {
  const {
    currentUser,
    fraudReports,
    submitFraudReport,
    uploadReportEvidence,
    fetchEvidenceBlobUrl,
  } = useOfferTrust();

  const [reportType, setReportType] = useState(REPORT_TYPES[0]);
  const [claimedCompany, setClaimedCompany] = useState('');
  const [offerCode, setOfferCode] = useState('');
  const [description, setDescription] = useState('');
  const [reporterName, setReporterName] = useState(currentUser?.name ?? '');
  const [reporterEmail, setReporterEmail] = useState(currentUser?.email ?? '');
  const [evidenceFile, setEvidenceFile] = useState<{
    name: string;
    mimeType: string;
    base64: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdReport, setCreatedReport] = useState<FraudReport | null>(null);
  const [uploadingForId, setUploadingForId] = useState<string | null>(null);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['application/pdf', 'image/png', 'image/jpeg'];
    if (!allowed.includes(file.type)) {
      setError('Evidence must be PDF, PNG, or JPG.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Evidence file must be 5 MB or smaller.');
      return;
    }
    setError(null);
    const b64 = await fileToBase64(file);
    setEvidenceFile({ name: file.name, mimeType: file.type, base64: b64 });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const report = await submitFraudReport({
        reportType,
        claimedCompany,
        offerCode,
        description,
        reporterName: currentUser?.name ?? reporterName,
        reporterEmail: currentUser?.email ?? reporterEmail,
        ...(evidenceFile
          ? {
              evidenceFileName: evidenceFile.name,
              evidenceMimeType: evidenceFile.mimeType,
              evidenceBase64: evidenceFile.base64,
            }
          : {}),
      });
      setCreatedReport(report);
      setClaimedCompany('');
      setOfferCode('');
      setDescription('');
      setEvidenceFile(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to submit fraud report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFollowUpEvidence = async (reportId: string, file: File) => {
    const allowed = ['application/pdf', 'image/png', 'image/jpeg'];
    if (!allowed.includes(file.type)) {
      setError('Follow-up evidence must be PDF, PNG, or JPG.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Follow-up evidence exceeds 5 MB.');
      return;
    }
    setUploadingForId(reportId);
    setError(null);
    try {
      const b64 = await fileToBase64(file);
      await uploadReportEvidence(reportId, {
        evidenceFileName: file.name,
        evidenceMimeType: file.type,
        evidenceBase64: b64,
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to upload additional evidence.');
    } finally {
      setUploadingForId(null);
    }
  };

  const handleOpenEvidence = async (evId: string) => {
    try {
      const url = await fetchEvidenceBlobUrl(evId);
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    } catch (err: any) {
      setError(err?.message || 'Unable to open evidence attachment.');
    }
  };

  const visibleReports = currentUser
    ? currentUser.role === 'admin'
      ? fraudReports
      : fraudReports.filter(
          (r) =>
            (r.reporterEmail &&
              r.reporterEmail.toLowerCase() === currentUser.email.toLowerCase()) ||
            r.reportedBy.toLowerCase().includes(currentUser.name.toLowerCase()) ||
            r.claimedCompany.toLowerCase().includes(currentUser.organization.toLowerCase())
        )
    : createdReport
    ? [createdReport]
    : [];

  return (
    <div className="space-y-6">
      {!compactHeader && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
              <AlertOctagon className="w-5 h-5 text-rose-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Fraud Reporting Center</h1>
              <p className="text-xs text-slate-400 mt-1 max-w-2xl">
                Report suspicious recruitment offers, fake company identities, misleading salary
                terms, impersonated HR contacts, or altered PDFs. Every submission receives a
                unique Fraud Report ID and enters human administrator investigation.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Reporting Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 rounded-xl border border-slate-800 bg-slate-900/60 p-6 space-y-4"
        >
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            Submit New Fraud Report
          </h2>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3.5 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {createdReport && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 px-4 py-3 text-xs text-emerald-200 space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Report Submitted — Fraud Report ID: {createdReport.id}</span>
              </div>
              <p className="text-emerald-300/80">
                Status: Submitted for Trust & Safety review. Anchored to TrustLedger.
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Report Type</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
            >
              {REPORT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Company Name
              </label>
              <input
                type="text"
                required
                value={claimedCompany}
                onChange={(e) => setClaimedCompany(e.target.value)}
                placeholder="e.g. Vanguard BioCompute"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Offer ID (If Available)
              </label>
              <input
                type="text"
                value={offerCode}
                onChange={(e) => setOfferCode(e.target.value)}
                placeholder="e.g. OTN-2026-4118"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Report Description
            </label>
            <textarea
              required
              minLength={10}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what happened, suspicious email domains, altered salary terms, or impersonation details..."
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          {!currentUser && (
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Reporter Name
                </label>
                <input
                  type="text"
                  required
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Reporter Email
                </label>
                <input
                  type="email"
                  required
                  value={reporterEmail}
                  onChange={(e) => setReporterEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          )}

          {currentUser && (
            <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 text-xs text-slate-400">
              Reporter: <strong className="text-slate-200">{currentUser.name}</strong> (
              {currentUser.email} · {currentUser.role.toUpperCase()})
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Evidence Upload (PDF, PNG, JPG · Max 5 MB)
            </label>
            <label className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-dashed border-slate-700 bg-slate-950/70 hover:border-cyan-500/60 cursor-pointer text-xs text-slate-300">
              <span className="flex items-center gap-2 truncate">
                <FileUp className="w-4 h-4 text-cyan-400 shrink-0" />
                {evidenceFile ? evidenceFile.name : 'Choose PDF, PNG, or JPG evidence...'}
              </span>
              <span className="text-[11px] text-cyan-400 shrink-0 ml-2">Browse</span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                onChange={handleFileSelect}
                className="hidden"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? 'Submitting Fraud Report...' : 'Submit Report'}
          </button>
        </form>

        {/* Submitted Reports Status Tracker */}
        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Investigation Tracker</h2>
            <span className="text-xs font-mono text-slate-400">
              {visibleReports.length} report(s)
            </span>
          </div>

          {visibleReports.length === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
              {currentUser
                ? 'No fraud reports filed under your account or organization yet.'
                : 'Sign in to view your submitted reports and administrator investigation updates, or submit a new report on the left.'}
            </div>
          ) : (
            <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
              {visibleReports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/75 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono font-bold text-cyan-300">{rep.id}</span>
                      <span className="text-xs text-slate-500 mx-2">·</span>
                      <span className="text-xs font-semibold text-white">
                        {rep.reportType || 'Fraud Incident'}
                      </span>
                    </div>
                    <StatusIndicator status={rep.status} />
                  </div>

                  <div className="text-xs text-slate-300">
                    <span className="text-slate-400">Company:</span> {rep.claimedCompany}{' '}
                    <span className="text-slate-500 mx-1">|</span>{' '}
                    <span className="text-slate-400">Offer ID:</span>{' '}
                    <span className="font-mono">{rep.offerCode}</span>
                  </div>

                  {rep.description && (
                    <p className="text-xs text-slate-400 leading-relaxed">{rep.description}</p>
                  )}

                  {rep.investigatorNotes && (
                    <div className="rounded bg-slate-900 border border-slate-800 px-3 py-2 text-[11px] text-slate-300">
                      <span className="font-semibold text-cyan-300">Admin Note: </span>
                      {rep.investigatorNotes}
                    </div>
                  )}

                  {/* Evidence attachments & upload when evidence_requested */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap gap-2">
                      {(rep.evidenceAttachments ?? []).map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => handleOpenEvidence(att.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 border border-slate-800 hover:border-cyan-500/50 text-[11px] text-cyan-300"
                        >
                          <Paperclip className="w-3 h-3" />
                          {att.fileName}
                        </button>
                      ))}
                    </div>

                    {currentUser && rep.status === 'evidence_requested' && (
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/30 text-[11px] font-medium text-amber-300 cursor-pointer hover:bg-amber-500/25">
                        <FileUp className="w-3 h-3" />
                        {uploadingForId === rep.id ? 'Uploading...' : 'Upload Requested Evidence'}
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleFollowUpEvidence(rep.id, f);
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

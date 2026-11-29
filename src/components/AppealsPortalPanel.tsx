import React, { useState } from 'react';
import { FileUp, Paperclip, Scale, Send, ShieldCheck } from 'lucide-react';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import { StatusIndicator } from './StatusIndicator';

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

export const AppealsPortalPanel: React.FC = () => {
  const {
    currentUser,
    appeals,
    blacklist,
    submitAppeal,
    uploadAppealEvidence,
    fetchEvidenceBlobUrl,
  } = useOfferTrust();

  const [offerCode, setOfferCode] = useState('');
  const [fraudReportId, setFraudReportId] = useState('');
  const [blacklistId, setBlacklistId] = useState('');
  const [reason, setReason] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<{
    name: string;
    mimeType: string;
    base64: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const myBlacklistMatches = blacklist.filter(
    (b) =>
      b.status !== 'cleared' &&
      currentUser &&
      (b.entityName.toLowerCase().includes(currentUser.name.toLowerCase()) ||
        b.organization.toLowerCase().includes(currentUser.organization.toLowerCase()))
  );

  const myAppeals = currentUser
    ? currentUser.role === 'admin'
      ? appeals
      : appeals.filter(
          (a) =>
            (a.appellantEmail &&
              a.appellantEmail.toLowerCase() === currentUser.email.toLowerCase()) ||
            a.appellantName.toLowerCase() === currentUser.name.toLowerCase() ||
            a.appellantName.toLowerCase() === currentUser.organization.toLowerCase()
        )
    : [];

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['application/pdf', 'image/png', 'image/jpeg'];
    if (!allowed.includes(file.type)) {
      setError('Supporting evidence must be PDF, PNG, or JPG.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Attachment must be 5 MB or less.');
      return;
    }
    setError(null);
    const b64 = await fileToBase64(file);
    setEvidenceFile({ name: file.name, mimeType: file.type, base64: b64 });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const created = await submitAppeal({
        offerCode,
        fraudReportId,
        blacklistId: blacklistId || undefined,
        reason,
        ...(evidenceFile
          ? {
              evidenceFileName: evidenceFile.name,
              evidenceMimeType: evidenceFile.mimeType,
              evidenceBase64: evidenceFile.base64,
            }
          : {}),
      });
      setNotice(`Appeal ${created.id} submitted for Trust & Safety review.`);
      setOfferCode('');
      setFraudReportId('');
      setBlacklistId('');
      setReason('');
      setEvidenceFile(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to submit appeal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFollowUp = async (appealId: string, file: File) => {
    try {
      const b64 = await fileToBase64(file);
      await uploadAppealEvidence(appealId, {
        evidenceFileName: file.name,
        evidenceMimeType: file.type,
        evidenceBase64: b64,
      });
      setNotice(`Uploaded supporting evidence to appeal ${appealId}.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to upload evidence.');
    }
  };

  const handleOpenEvidence = async (evId: string) => {
    try {
      const url = await fetchEvidenceBlobUrl(evId);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      setError(err?.message || 'Cannot open attachment.');
    }
  };

  return (
    <div className="space-y-6">
      {myBlacklistMatches.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-2">
          <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">
            Active Governance / Blacklist Notice
          </div>
          {myBlacklistMatches.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-200 border-t border-amber-500/20 pt-2"
            >
              <div>
                <span className="font-mono text-amber-300">{entry.id}</span> · {entry.reason}
              </div>
              <button
                type="button"
                onClick={() => {
                  setBlacklistId(entry.id);
                  setFraudReportId(entry.fraudReportId);
                }}
                className="px-3 py-1 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 hover:bg-amber-500/30 font-medium shrink-0"
              >
                Appeal This Decision
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900/60 p-6 space-y-4"
        >
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Scale className="w-4 h-4 text-cyan-400" />
            Submit Formal Appeal
          </h3>
          <p className="text-xs text-slate-400">
            Affected candidates, HR professionals, and companies may contest a blacklist entry or
            fraud flag with supporting documentation.
          </p>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 px-3 py-2 text-xs text-emerald-300">
              {notice}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Offer ID (Optional)
              </label>
              <input
                type="text"
                value={offerCode}
                onChange={(e) => setOfferCode(e.target.value)}
                placeholder="e.g. OTN-2026-4118"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Blacklist / Report ID
              </label>
              <input
                type="text"
                value={blacklistId || fraudReportId}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.toLowerCase().startsWith('bl-')) {
                    setBlacklistId(val);
                  } else {
                    setBlacklistId('');
                    setFraudReportId(val);
                  }
                }}
                placeholder="e.g. bl-101 or FR-2026-1003"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Appeal Explanation
            </label>
            <textarea
              required
              minLength={10}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why the flag or blacklist entry is inaccurate or provide context on original issuance..."
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Supporting Evidence (PDF, PNG, JPG · Max 5 MB)
            </label>
            <label className="flex items-center justify-between px-3 py-2 rounded-lg border border-dashed border-slate-700 bg-slate-950/70 hover:border-cyan-500/60 cursor-pointer text-xs text-slate-300">
              <span className="flex items-center gap-2 truncate">
                <FileUp className="w-4 h-4 text-cyan-400 shrink-0" />
                {evidenceFile ? evidenceFile.name : 'Attach verification logs or signed PDF...'}
              </span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition-colors disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? 'Submitting Appeal...' : 'Submit Appeal'}
          </button>
        </form>

        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Appeal Status & Decisions
            </h3>
            <span className="text-xs font-mono text-slate-400">{myAppeals.length} appeal(s)</span>
          </div>

          {myAppeals.length === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
              No appeals have been filed for your account.
            </div>
          ) : (
            <div className="space-y-3">
              {myAppeals.map((apl) => (
                <div
                  key={apl.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/75 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-cyan-300">{apl.id}</span>
                      {apl.offerCode !== 'UNSPECIFIED' && (
                        <span className="font-mono text-slate-400">Offer {apl.offerCode}</span>
                      )}
                      {apl.blacklistId && (
                        <span className="font-mono text-amber-300">Blacklist {apl.blacklistId}</span>
                      )}
                    </div>
                    <StatusIndicator status={apl.status} />
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">{apl.reason}</p>

                  {apl.resolutionNote && (
                    <div className="rounded bg-slate-900 border border-slate-800 px-3 py-2 text-[11px] text-slate-200">
                      <span className="font-semibold text-emerald-300">Admin Decision: </span>
                      {apl.resolutionNote}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      {(apl.evidenceAttachments ?? []).map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => handleOpenEvidence(att.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 border border-slate-800 text-[11px] text-cyan-300 hover:border-cyan-500/50"
                        >
                          <Paperclip className="w-3 h-3" />
                          {att.fileName}
                        </button>
                      ))}
                    </div>

                    {apl.status === 'additional_evidence_required' && (
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/30 text-[11px] font-medium text-amber-300 cursor-pointer hover:bg-amber-500/25">
                        <FileUp className="w-3 h-3" />
                        Upload Additional Evidence
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleFollowUp(apl.id, f);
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

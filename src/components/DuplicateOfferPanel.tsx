import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileCheck2,
  GitCompareArrows,
  Info,
} from 'lucide-react';
import type { DuplicateOfferIntelligence } from '../types';

export const DuplicateOfferPanel: React.FC<{
  intelligence: DuplicateOfferIntelligence;
}> = ({ intelligence }) => {
  const isExact = intelligence.caseType === 'exact_duplicate';
  const isPotential = intelligence.caseType === 'potential_duplicate';

  const containerStyle = isExact
    ? 'border-amber-500/40 bg-amber-950/15'
    : isPotential
    ? 'border-cyan-500/40 bg-cyan-950/15'
    : 'border-emerald-500/35 bg-emerald-950/15';

  const headerColor = isExact
    ? 'text-amber-300'
    : isPotential
    ? 'text-cyan-300'
    : 'text-emerald-300';

  return (
    <div className={`rounded-xl border p-5 space-y-4 ${containerStyle}`}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
            {isExact ? (
              <Copy className="w-4.5 h-4.5 text-amber-400" />
            ) : isPotential ? (
              <GitCompareArrows className="w-4.5 h-4.5 text-cyan-400" />
            ) : (
              <CheckCircle2 className="w-4.5 h-4.5 text-emerald-400" />
            )}
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
              Duplicate Offer Intelligence
            </p>
            <h3 className={`text-base font-bold tracking-tight ${headerColor}`}>
              {intelligence.headline}
            </h3>
          </div>
        </div>

        <div className="text-left sm:text-right">
          <span className="text-[11px] uppercase tracking-wider text-slate-400 block">
            Document Similarity
          </span>
          <span className="text-xl font-bold font-mono tabular-nums text-white">
            {intelligence.similarityPercentage}%
          </span>
        </div>
      </div>

      {/* Exact Duplicate Details */}
      {isExact && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-3">
            <div className="text-slate-400 mb-1">Original Offer ID</div>
            <div className="font-mono font-semibold text-white">
              {intelligence.originalOfferId ?? 'N/A'}
            </div>
          </div>
          <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-3">
            <div className="text-slate-400 mb-1">Duplicate Submission ID</div>
            <div className="font-mono font-semibold text-amber-300">
              {intelligence.duplicateOfferId ?? 'RESUBMISSION'}
            </div>
          </div>
          <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-3">
            <div className="text-slate-400 mb-1">Upload Timestamps</div>
            <div className="text-slate-200 font-mono text-[11px] leading-relaxed">
              Orig: {intelligence.originalTimestamp ?? 'Recorded'}
              <br />
              Curr: {intelligence.submittedTimestamp}
            </div>
          </div>
          <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-3">
            <div className="text-slate-400 mb-1">Matching Fingerprint</div>
            <div className="font-mono text-[11px] text-cyan-300 break-all">
              {intelligence.matchingFingerprint
                ? `${intelligence.matchingFingerprint.slice(0, 18)}...${intelligence.matchingFingerprint.slice(-8)}`
                : 'SHA-256 Match'}
            </div>
          </div>
        </div>
      )}

      {/* Potential Duplicate Details */}
      {isPotential && (
        <div className="grid md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-3.5 space-y-2">
            <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
              <FileCheck2 className="w-3.5 h-3.5" />
              Matching Fields ({intelligence.matchingFields.length})
            </div>
            {intelligence.matchingFields.length === 0 ? (
              <p className="text-slate-400">Text-level Jaccard/SimHash structural overlap detected.</p>
            ) : (
              <ul className="space-y-1 text-slate-300">
                {intelligence.matchingFields.map((m, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-emerald-400">•</span>
                    <span>{m}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-3.5 space-y-2">
            <div className="font-semibold text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              Differences Detected ({intelligence.differencesDetected.length})
            </div>
            {intelligence.differencesDetected.length === 0 ? (
              <p className="text-slate-400">No field discrepancies identified.</p>
            ) : (
              <ul className="space-y-1 text-slate-300">
                {intelligence.differencesDetected.map((d, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-amber-400">•</span>
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Non-Accusatory Governance Notice */}
      <div className="flex items-start gap-2.5 rounded-lg bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-xs text-slate-300">
        <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
        <span>{intelligence.advisoryNote}</span>
      </div>

      {/* Top Candidate Comparisons */}
      {intelligence.comparisons.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3 font-medium">Reference Offer ID</th>
                <th className="py-2 pr-3 font-medium">Company</th>
                <th className="py-2 pr-3 font-medium">Role</th>
                <th className="py-2 pr-3 font-medium">Similarity</th>
                <th className="py-2 font-medium">Fingerprint</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {intelligence.comparisons.slice(0, 3).map((comp) => (
                <tr key={comp.offerCode} className="text-slate-300">
                  <td className="py-2 pr-3 font-mono font-medium text-white">{comp.offerCode}</td>
                  <td className="py-2 pr-3">{comp.companyName}</td>
                  <td className="py-2 pr-3">{comp.roleTitle}</td>
                  <td className="py-2 pr-3 font-mono tabular-nums">
                    {comp.similarityPercentage}%
                  </td>
                  <td className="py-2">
                    {comp.sha256Match ? (
                      <span className="text-amber-300 font-medium">Exact SHA-256 Match</span>
                    ) : comp.offerIdMatch ? (
                      <span className="text-cyan-300 font-medium">Offer ID Match</span>
                    ) : (
                      <span className="text-slate-400">Text Similarity</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import { AlertTriangle, CheckCircle2, Cpu, FileScan, Info, ShieldAlert } from 'lucide-react';
import type { ForensicsAnalysisReport } from '../types';

export const OfferForensicsPanel: React.FC<{
  forensics: ForensicsAnalysisReport;
}> = ({ forensics }) => {
  const { evidence, indicators, aiAssessment, extractedFields } = forensics;

  return (
    <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <FileScan className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              OfferForensics AI — Evidence, Indicators & Advisory Assessment
            </h3>
            <p className="text-xs text-slate-400">
              Separates objective cryptographic/PDF evidence from inconsistency indicators and advisory AI scoring
            </p>
          </div>
        </div>
        <span className="text-[11px] font-mono text-slate-400 px-2.5 py-1 rounded bg-[#060B18] border border-slate-800">
          Extractor: {extractedFields.extractionMethod}
        </span>
      </div>

      {/* Extracted Offer Fields */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800">
          <div className="text-slate-400">Extracted Company</div>
          <div className="mt-1 font-medium text-white truncate">
            {extractedFields.companyName ?? 'Not detected'}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800">
          <div className="text-slate-400">Extracted Candidate</div>
          <div className="mt-1 font-medium text-white truncate">
            {extractedFields.candidateName ?? 'Not detected'}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800">
          <div className="text-slate-400">Extracted Designation</div>
          <div className="mt-1 font-medium text-white truncate">
            {extractedFields.designation ?? 'Not detected'}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800">
          <div className="text-slate-400">Extracted Compensation</div>
          <div className="mt-1 font-mono font-semibold text-cyan-300 truncate">
            {extractedFields.compensation ?? 'Not detected'}
          </div>
        </div>
      </div>

      {/* 1. Objective Evidence */}
      <div className="space-y-2.5">
        <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
          1. Objective Evidence (Deterministic)
        </div>
        <div className="divide-y divide-slate-800/80 rounded-lg bg-[#060B18] border border-slate-800 px-4">
          {evidence.map((ev) => (
            <div key={ev.check} className="py-3 flex items-start gap-3 text-xs">
              {ev.status === 'pass' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : ev.status === 'fail' ? (
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-semibold text-white">{ev.check}</div>
                <div className="text-slate-300 mt-0.5 leading-relaxed">{ev.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Inconsistency Indicators */}
      <div className="space-y-2.5">
        <div className="text-xs font-semibold uppercase tracking-wider text-amber-400">
          2. Inconsistency Indicators ({indicators.length})
        </div>
        {indicators.length === 0 ? (
          <div className="p-3.5 rounded-lg bg-emerald-950/20 border border-emerald-500/20 text-xs text-emerald-300">
            Zero structural or field-level inconsistencies detected.
          </div>
        ) : (
          <div className="space-y-2">
            {indicators.map((ind) => (
              <div
                key={ind.id}
                className="p-3.5 rounded-lg bg-[#060B18] border border-amber-500/30 space-y-1 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {ind.field}: {ind.finding}
                  </span>
                  <span className="uppercase font-mono text-[10px] text-amber-400">
                    {ind.severity}
                  </span>
                </div>
                <p className="text-slate-300 leading-relaxed">{ind.explanation}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. AI-Generated Risk Assessment */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-xs font-semibold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" />
            <span>3. {aiAssessment.advisoryLabel}</span>
          </div>
          {aiAssessment.model && (
            <span className="text-[11px] font-mono text-slate-400">Model: {aiAssessment.model}</span>
          )}
        </div>

        <div className="p-4 rounded-lg bg-[#060B18] border border-slate-800 space-y-2 text-xs">
          <p className="text-slate-200 leading-relaxed">{aiAssessment.summary}</p>
          {aiAssessment.reasoningPoints.length > 0 && (
            <ul className="list-disc pl-5 space-y-1 text-slate-300 pt-1">
              {aiAssessment.reasoningPoints.map((pt, idx) => (
                <li key={idx}>{pt}</li>
              ))}
            </ul>
          )}
          {aiAssessment.errorNote && (
            <div className="p-2.5 rounded bg-amber-950/30 border border-amber-500/30 text-amber-200 mt-2">
              {aiAssessment.errorNote}
            </div>
          )}
          <div className="pt-2 text-[11px] text-slate-500 border-t border-slate-800/70">
            Policy Safeguard: OfferForensics AI never automatically declares fraud. Final determination requires human compliance review or issuer confirmation.
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Download,
  Link2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { AuditLogEntry, LedgerVerificationResult } from '../types';
import { CopyHashButton, StatusIndicator } from './StatusIndicator';

export const TrustLedgerPanel: React.FC<{
  blocks: AuditLogEntry[];
  verification: LedgerVerificationResult | null;
  onVerifyChain: () => Promise<LedgerVerificationResult>;
  onSimulateTamper?: () => Promise<LedgerVerificationResult>;
  onRestoreChain?: () => Promise<LedgerVerificationResult>;
  onExportCsv: () => void;
}> = ({
  blocks,
  verification,
  onVerifyChain,
  onSimulateTamper,
  onRestoreChain,
  onExportCsv,
}) => {
  const [checking, setChecking] = useState(false);

  const handleVerify = async () => {
    setChecking(true);
    try {
      await onVerifyChain();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Chain Integrity Header Banner */}
      <div
        className={`p-5 rounded-xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
          verification?.intact === false
            ? 'bg-rose-950/30 border-rose-500/50'
            : 'bg-[#0C1529] border-slate-800'
        }`}
      >
        <div className="flex items-start gap-3">
          {verification?.intact === false ? (
            <AlertOctagon className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
          ) : (
            <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="font-display text-base font-bold text-white">
                TrustLedger — SHA-256 Hash-Chained Audit History
              </h2>
              {verification && (
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold ${
                    verification.intact
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {verification.intact
                    ? `CHAIN INTACT (${verification.verifiedBlocks}/${verification.totalBlocks} BLOCKS)`
                    : `CHAIN ALTERED AT BLOCK #${verification.brokenAtIndex}`}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300">
              {verification?.intact === false
                ? verification.brokenReason
                : 'Every block computes SHA-256 over its payload + previous block hash. Retroactive modification immediately breaks downstream hashes.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleVerify}
            disabled={checking}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>Verify Chain Integrity</span>
          </button>
          {onSimulateTamper && verification?.intact !== false && (
            <button
              type="button"
              onClick={onSimulateTamper}
              className="px-3.5 py-2 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/40 text-rose-300 font-semibold text-xs transition-colors"
            >
              Simulate Tamper Test
            </button>
          )}
          {onRestoreChain && verification?.intact === false && (
            <button
              type="button"
              onClick={onRestoreChain}
              className="px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-semibold text-xs transition-colors"
            >
              Restore Clean Chain
            </button>
          )}
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Chained Blocks Table */}
      <div className="rounded-xl bg-[#0C1529] border border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="py-3.5 px-4 font-medium">Block</th>
              <th className="py-3.5 px-4 font-medium">Timestamp</th>
              <th className="py-3.5 px-4 font-medium">Actor & Category</th>
              <th className="py-3.5 px-4 font-medium">Action & Target</th>
              <th className="py-3.5 px-4 font-medium">Outcome</th>
              <th className="py-3.5 px-4 font-medium">Prev → Record SHA-256</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {blocks.map((blk) => {
              const isBroken =
                verification?.intact === false && verification.brokenAtIndex === blk.index;
              return (
                <tr
                  key={blk.id}
                  className={isBroken ? 'bg-rose-950/35' : 'hover:bg-slate-900/50'}
                >
                  <td className="py-3.5 px-4 font-mono text-cyan-300 whitespace-nowrap">
                    #{blk.index}
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    {blk.timestamp}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-medium text-white">{blk.actor}</div>
                    <div className="text-[11px] text-slate-400 capitalize">
                      {blk.actorRole} · {blk.eventCategory}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-mono text-cyan-300">{blk.action}</div>
                    <div className="text-slate-200 mt-0.5">{blk.target}</div>
                    {blk.details && (
                      <div className="text-[11px] text-slate-400 mt-0.5 max-w-xs truncate">
                        {blk.details}
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <StatusIndicator status={blk.outcome} />
                  </td>
                  <td className="py-3.5 px-4 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500">
                      <Link2 className="w-3 h-3 shrink-0" />
                      <span>prev: {blk.prevHash.slice(0, 10)}...</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isBroken ? (
                        <span className="text-[11px] font-mono text-rose-400 font-semibold">
                          HASH BROKEN
                        </span>
                      ) : (
                        <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      )}
                      <CopyHashButton value={blk.recordHash} compact />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

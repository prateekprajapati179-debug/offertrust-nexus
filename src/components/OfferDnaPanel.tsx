import React from 'react';
import { Dna, GitCompare, Layers } from 'lucide-react';
import type { DocumentVersion, OfferDnaComparison } from '../types';

function hexToBits(hex: string): number[] {
  const bits: number[] = [];
  for (let i = 0; i < Math.min(hex.length, 16); i++) {
    const val = parseInt(hex[i], 16) || 0;
    bits.push((val >> 3) & 1, (val >> 2) & 1, (val >> 1) & 1, val & 1);
  }
  while (bits.length < 64) bits.push(0);
  return bits.slice(0, 64);
}

const FingerprintMatrix: React.FC<{
  title: string;
  hash: string;
  compareHash?: string;
}> = ({ title, hash, compareHash }) => {
  const bits = hexToBits(hash);
  const compBits = compareHash ? hexToBits(compareHash) : null;

  return (
    <div className="p-4 rounded-lg bg-[#060B18] border border-slate-800 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-300">{title}</span>
        <span className="font-mono text-[11px] text-cyan-300">
          {hash.slice(0, 10)}...{hash.slice(-6)}
        </span>
      </div>
      <div className="grid grid-cols-16 gap-1">
        {bits.map((bit, idx) => {
          const diverged = compBits ? compBits[idx] !== bit : false;
          return (
            <div
              key={idx}
              title={`Bit ${idx}: ${bit}${diverged ? ' (Diverged)' : ''}`}
              className={`h-2.5 rounded-[2px] transition-colors ${
                diverged
                  ? 'bg-rose-500'
                  : bit === 1
                  ? 'bg-cyan-400'
                  : 'bg-slate-800/80'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
};

export const OfferDnaPanel: React.FC<{
  submittedSha256: string;
  normalizedTextHash: string;
  simhash64: string;
  baselineSha256?: string;
  dnaComparison: OfferDnaComparison;
  versions?: DocumentVersion[];
}> = ({
  submittedSha256,
  normalizedTextHash,
  simhash64,
  baselineSha256,
  dnaComparison,
  versions,
}) => {
  const matchBadge = {
    exact_duplicate: { label: 'Exact SHA-256 Match', cls: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30' },
    formatting_variant: { label: 'Formatting Variant (Content Intact)', cls: 'text-cyan-300 bg-cyan-500/10 border-cyan-500/30' },
    modified_document: { label: 'Modified Document Detected', cls: 'text-rose-400 bg-rose-500/10 border-rose-500/30' },
    unregistered_unique: { label: 'Unregistered Unique DNA', cls: 'text-amber-400 bg-amber-500/10 border-amber-500/30' },
  }[dnaComparison.matchType];

  return (
    <div className="p-6 rounded-xl bg-[#0C1529] border border-slate-800 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Dna className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Offer DNA Engine — Visual & Structural Comparison
            </h3>
            <p className="text-xs text-slate-400">
              SHA-256 byte digest, normalized content hash, and 64-bit SimHash proximity
            </p>
          </div>
        </div>
        <span className={`px-2.5 py-1 rounded-md border text-xs font-medium ${matchBadge.cls}`}>
          {matchBadge.label}
        </span>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800">
          <div className="text-slate-400">3-Gram Content Similarity</div>
          <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
            {(dnaComparison.jaccardSimilarity * 100).toFixed(1)}%
          </div>
        </div>
        <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800">
          <div className="text-slate-400">SimHash Hamming Distance</div>
          <div className="mt-1 font-mono text-lg font-bold text-cyan-300 tabular-nums">
            {dnaComparison.hammingDistanceBits} / 64 bits
          </div>
        </div>
        <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800">
          <div className="text-slate-400">Normalized DNA Hash</div>
          <div className="mt-1 font-mono text-xs text-slate-200 truncate">
            {normalizedTextHash.slice(0, 22)}...
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500">SimHash: {simhash64}</div>
        </div>
      </div>

      {/* Visual Fingerprint Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <FingerprintMatrix
          title="Submitted Document DNA Matrix (First 64 bits)"
          hash={submittedSha256}
          compareHash={baselineSha256}
        />
        {baselineSha256 ? (
          <FingerprintMatrix
            title={`Anchored Baseline DNA (${dnaComparison.matchedOfferCode ?? 'Ledger'})`}
            hash={baselineSha256}
            compareHash={submittedSha256}
          />
        ) : (
          <div className="p-4 rounded-lg bg-[#060B18] border border-slate-800 flex items-center justify-center text-xs text-slate-400 text-center">
            No baseline offer in ledger to compare bit divergence against.
          </div>
        )}
      </div>

      {/* Field Diff Table */}
      {dnaComparison.fieldDiffs.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <GitCompare className="w-3.5 h-3.5 text-cyan-400" />
            <span>Original vs. Submitted Field Comparison</span>
          </div>
          <div className="rounded-lg border border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#060B18] border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Field</th>
                  <th className="py-2.5 px-3 font-medium">Baseline / Ledger</th>
                  <th className="py-2.5 px-3 font-medium">Submitted Document</th>
                  <th className="py-2.5 px-3 font-medium">Delta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {dnaComparison.fieldDiffs.map((fd) => (
                  <tr key={fd.field} className={fd.changed ? 'bg-rose-950/20' : ''}>
                    <td className="py-2.5 px-3 font-medium text-slate-200">{fd.field}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-300">{fd.originalValue}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-200">{fd.submittedValue}</td>
                    <td className="py-2.5 px-3">
                      {fd.changed ? (
                        <span className="text-rose-400 font-semibold">Modified</span>
                      ) : (
                        <span className="text-emerald-400">Aligned</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Line-by-line Diff */}
      {dnaComparison.diffLines.some((d) => d.type !== 'unchanged') && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-200">Text-Layer Line Diff</div>
          <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800 font-mono text-[11px] space-y-1 max-h-52 overflow-y-auto">
            {dnaComparison.diffLines.map((dl, i) => (
              <div
                key={i}
                className={`px-2 py-0.5 rounded ${
                  dl.type === 'added'
                    ? 'bg-emerald-950/50 text-emerald-300'
                    : dl.type === 'removed'
                    ? 'bg-rose-950/50 text-rose-300'
                    : 'text-slate-400'
                }`}
              >
                <span className="inline-block w-4 select-none">
                  {dl.type === 'added' ? '+' : dl.type === 'removed' ? '-' : ' '}
                </span>
                {dl.line}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Document Version History */}
      {versions && versions.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            <span>Tracked Document Versions ({versions.length})</span>
          </div>
          <div className="space-y-2">
            {versions.map((v) => (
              <div
                key={v.version}
                className="p-3 rounded-lg bg-[#060B18] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-white">
                    v{v.version} · {v.label}{' '}
                    <span className="font-mono text-cyan-300">({v.fileName})</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {v.uploadedAt} · Producer: {v.pdfProducer} · EOF: {v.eofCount}
                  </div>
                  {v.diffSummary.length > 0 && (
                    <div className="text-[11px] text-slate-300 mt-1">
                      {v.diffSummary.join(' · ')}
                    </div>
                  )}
                </div>
                <div className="font-mono text-[11px] text-slate-400 shrink-0">
                  SHA: {v.sha256Hash.slice(0, 12)}...
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

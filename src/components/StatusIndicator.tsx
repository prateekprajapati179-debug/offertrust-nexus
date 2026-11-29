import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Info,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { OfferVerificationStatus } from '../types';

export const StatusIndicator: React.FC<{
  status: OfferVerificationStatus | string;
}> = ({ status }) => {
  const normalized = status.toLowerCase();

  if (
    normalized === 'verified' ||
    normalized === 'approved_full' ||
    normalized === 'upheld' ||
    normalized === 'appeal_approved' ||
    normalized === 'cleared' ||
    normalized === 'resolved' ||
    normalized === 'active' ||
    normalized === 'success'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>
          {normalized === 'approved_full'
            ? 'Approved (Full)'
            : normalized === 'upheld'
            ? 'Appeal Upheld'
            : normalized === 'appeal_approved'
            ? 'Appeal Approved'
            : normalized === 'cleared'
            ? 'Cleared'
            : normalized === 'resolved'
            ? 'Resolved'
            : normalized === 'active'
            ? 'Active'
            : normalized === 'success'
            ? 'Success'
            : 'Verified'}
        </span>
      </span>
    );
  }

  if (
    normalized === 'approved_masked' ||
    normalized === 'formatting_variant' ||
    normalized === 'duplicate' ||
    normalized === 'submitted' ||
    normalized === 'appeal_submitted'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>
          {normalized === 'formatting_variant'
            ? 'Formatting Variant'
            : normalized === 'duplicate'
            ? 'Exact Duplicate'
            : normalized === 'submitted'
            ? 'Submitted'
            : normalized === 'appeal_submitted'
            ? 'Appeal Submitted'
            : 'Approved (Salary Masked)'}
        </span>
      </span>
    );
  }

  if (
    normalized === 'pending' ||
    normalized === 'investigating' ||
    normalized === 'under_investigation' ||
    normalized === 'under_review' ||
    normalized === 'evidence_requested' ||
    normalized === 'additional_evidence_required' ||
    normalized === 'appeal_pending' ||
    normalized === 'open' ||
    normalized === 'warning'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>
          {normalized === 'investigating'
            ? 'Investigating'
            : normalized === 'under_investigation'
            ? 'Under Investigation'
            : normalized === 'under_review'
            ? 'Under Review'
            : normalized === 'evidence_requested'
            ? 'Evidence Requested'
            : normalized === 'additional_evidence_required'
            ? 'Additional Evidence Required'
            : normalized === 'appeal_pending'
            ? 'Appeal Pending'
            : normalized === 'open'
            ? 'Open Review'
            : normalized === 'warning'
            ? 'Warning'
            : 'Pending Review'}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
      {normalized === 'declined' ||
      normalized === 'rejected' ||
      normalized === 'denied' ||
      normalized === 'appeal_rejected' ||
      normalized === 'revoked' ||
      normalized === 'suspended' ? (
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>
        {normalized === 'confirmed_fraud'
          ? 'Confirmed Fraud'
          : normalized === 'verified_fraud'
          ? 'Verified Fraud'
          : normalized === 'blacklisted'
          ? 'Blacklisted'
          : normalized === 'tampered'
          ? 'Tampering Indicators'
          : normalized === 'unregistered'
          ? 'Unregistered'
          : normalized === 'declined'
          ? 'Declined'
          : normalized === 'rejected'
          ? 'Rejected'
          : normalized === 'appeal_rejected'
          ? 'Appeal Rejected'
          : normalized === 'denied'
          ? 'Appeal Denied'
          : normalized === 'revoked'
          ? 'Revoked'
          : normalized === 'suspended'
          ? 'Suspended'
          : normalized === 'blocked'
          ? 'Blocked'
          : 'Flagged'}
      </span>
    </span>
  );
};

export const CopyHashButton: React.FC<{ value: string; compact?: boolean }> = ({
  value,
  compact = false,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono text-slate-300 bg-slate-900 border border-slate-800 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 whitespace-nowrap shrink-0"
      title="Copy SHA-256 fingerprint"
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span className="text-emerald-300">Copied</span>
        </>
      ) : (
        <>
          <Copy className="w-3.5 h-3.5 text-slate-400" />
          <span>{compact ? `${value.slice(0, 10)}...${value.slice(-8)}` : value}</span>
        </>
      )}
    </button>
  );
};

export const SyntheticDemoNotice: React.FC<{ label?: string }> = ({
  label = 'Synthetic Demonstration Data — Simulated organizations and records for frontend preview only. No real company verification is claimed.',
}) => {
  return (
    <div className="flex items-start sm:items-center gap-2.5 px-4 py-2.5 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-300">
      <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
};

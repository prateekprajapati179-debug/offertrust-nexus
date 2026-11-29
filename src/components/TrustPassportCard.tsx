import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { IssuerConfirmationStatus, PassportLifecycleStep } from '../types';
import { CopyHashButton } from './StatusIndicator';

export const TrustPassportTimeline: React.FC<{
  steps: PassportLifecycleStep[];
}> = ({ steps }) => {
  return (
    <div className="space-y-3">
      <div className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
        Offer Trust Passport — 7-Stage Cryptographic Lifecycle
      </div>
      <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-slate-800">
        {steps.map((step, idx) => {
          const dotCls =
            step.status === 'completed'
              ? 'bg-emerald-400 border-emerald-300'
              : step.status === 'flagged'
              ? 'bg-rose-500 border-rose-300'
              : 'bg-amber-400 border-amber-300';

          return (
            <div key={step.stage} className="relative pl-4">
              <span
                className={`absolute -left-[15px] top-1.5 w-3 h-3 rounded-full border-2 ${dotCls}`}
              />
              <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800/90 space-y-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-white">
                    {idx + 1}. {step.stage}
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
                    {step.eventId && <span className="text-cyan-300">{step.eventId}</span>}
                    <span>{step.timestamp ?? 'Pending'}</span>
                  </div>
                </div>
                <div className="text-slate-300">{step.summary}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-0.5">
                  <span>Actor: {step.actor}</span>
                  {step.ledgerRef && (
                    <span className="font-mono text-slate-400">
                      Audit Ref: {step.ledgerRef}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const TrustPassportCard: React.FC<{
  passportId: string;
  offerCode: string;
  companyName: string;
  companyDomain: string;
  roleTitle: string;
  sha256Hash: string;
  issuerConfirmationStatus: IssuerConfirmationStatus;
  signatureVerified: boolean;
  signingKeyFingerprint: string | null;
  lifecycleTimeline: PassportLifecycleStep[];
  onOpenPublicPassport?: (passportId: string) => void;
}> = ({
  passportId,
  offerCode,
  companyName,
  companyDomain,
  roleTitle,
  sha256Hash,
  issuerConfirmationStatus,
  signatureVerified,
  signingKeyFingerprint,
  lifecycleTimeline,
  onOpenPublicPassport,
}) => {
  const verifyUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?passport=${encodeURIComponent(passportId)}`
      : `https://offertrust-nexus.demo/?passport=${encodeURIComponent(passportId)}`;

  return (
    <div className="p-6 rounded-xl bg-[#0C1529] border border-cyan-500/30 space-y-6">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
        <div className="space-y-3 flex-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="px-2.5 py-1 rounded bg-cyan-500/15 border border-cyan-500/30 font-mono text-xs font-semibold text-cyan-300">
              PASSPORT: {passportId}
            </span>
            <span className="font-mono text-xs text-slate-400">Offer {offerCode}</span>
          </div>

          <div>
            <h3 className="font-display text-xl font-bold text-white">{companyName}</h3>
            <p className="text-sm text-slate-300">
              {roleTitle} · <span className="font-mono text-xs text-slate-400">{companyDomain}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800 space-y-1">
              <div className="text-slate-400">Issuer Confirmation</div>
              <div className="flex items-center gap-1.5 font-semibold">
                {issuerConfirmationStatus === 'verified' ? (
                  <span className="text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> Verified by Issuer
                  </span>
                ) : issuerConfirmationStatus === 'pending' ? (
                  <span className="text-amber-400 flex items-center gap-1.5">
                    <Clock className="w-4 h-4" /> Confirmation Pending
                  </span>
                ) : (
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" /> Unavailable
                  </span>
                )}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#060B18] border border-slate-800 space-y-1">
              <div className="text-slate-400">Ed25519 Signature Verification</div>
              <div className="flex items-center gap-1.5 font-semibold">
                {signatureVerified ? (
                  <span className="text-emerald-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" /> Cryptographic Seal Valid
                  </span>
                ) : (
                  <span className="text-amber-400 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4" /> Not Signed / Unverified
                  </span>
                )}
              </div>
            </div>
          </div>

          {signingKeyFingerprint && (
            <div className="text-[11px] font-mono text-slate-400">
              Signing Key: {signingKeyFingerprint}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <CopyHashButton value={sha256Hash} compact />
            {onOpenPublicPassport && (
              <button
                type="button"
                onClick={() => onOpenPublicPassport(passportId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-slate-950 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Public QR Passport</span>
              </button>
            )}
          </div>
        </div>

        {/* Scannable QR Code */}
        <div className="p-4 rounded-xl bg-white text-slate-950 flex flex-col items-center justify-center gap-2 shrink-0 self-start">
          <QRCodeSVG value={verifyUrl} size={124} level="M" />
          <div className="font-mono text-[10px] font-bold tracking-tight text-slate-800">
            {passportId}
          </div>
          <div className="text-[9px] text-slate-600 text-center max-w-[124px]">
            Public QR hides candidate PII & salary
          </div>
        </div>
      </div>

      {lifecycleTimeline.length > 0 && <TrustPassportTimeline steps={lifecycleTimeline} />}
    </div>
  );
};

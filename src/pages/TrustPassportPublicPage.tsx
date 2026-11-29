import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { CopyHashButton, StatusIndicator, SyntheticDemoNotice } from '../components/StatusIndicator';
import { TrustPassportTimeline } from '../components/TrustPassportCard';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import { apiUrl } from '../lib/apiClient';
import type { PublicPassportView } from '../types';

export const TrustPassportPublicPage: React.FC = () => {
  const { selectedPassportId, currentUser, setCurrentView } = useOfferTrust();
  const [lookupId, setLookupId] = useState(selectedPassportId || 'OTP-2026-8841');
  const [passport, setPassport] = useState<PublicPassportView | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchPassport = async (idToFetch: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl(`/api/passport/${encodeURIComponent(idToFetch.trim())}`));
      const data = await res.json();
      if (!res.ok) {
        setPassport(null);
        setErrorMsg(data.error || 'Passport ID not found.');
        return;
      }
      setPassport(data.passport);
    } catch {
      setErrorMsg('Unable to reach Trust Passport verification endpoint.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const id = selectedPassportId || 'OTP-2026-8841';
    setLookupId(id);
    fetchPassport(id);
  }, [selectedPassportId]);

  const verifyUrl =
    typeof window !== 'undefined' && passport
      ? `${window.location.origin}/?passport=${encodeURIComponent(passport.passportId)}`
      : '';

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                if (window.location.search) {
                  window.history.replaceState({}, '', window.location.pathname);
                }
                setCurrentView(currentUser ? 'dashboard' : 'landing');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-cyan-300 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{currentUser ? 'Return to Dashboard' : 'Return to Home'}</span>
            </button>
            <h1 className="font-display text-3xl font-bold text-white">
              Public Offer Trust Passport
            </h1>
            <p className="text-sm text-slate-300">
              QR-verifiable cryptographic attestation. Candidate identity and compensation remain strictly private.
            </p>
          </div>
        </div>

        <SyntheticDemoNotice label="Privacy-Preserving Public Verification — Public QR Passports verify company digital signatures and lifecycle timestamps without exposing confidential candidate names, emails, or salary figures." />

        {/* Lookup Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchPassport(lookupId);
          }}
          className="flex flex-col sm:flex-row gap-3 p-4 rounded-xl bg-[#0C1529] border border-slate-800"
        >
          <input
            type="text"
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
            placeholder="Enter Passport ID (e.g. OTP-2026-8841, OTP-2026-6109)"
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none font-mono text-sm text-white"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-sm transition-colors"
          >
            Verify Passport
          </button>
        </form>

        {loading ? (
          <div className="p-12 rounded-xl bg-[#0C1529] border border-slate-800 text-center text-sm text-slate-400">
            Verifying Ed25519 signature and TrustLedger references...
          </div>
        ) : errorMsg || !passport ? (
          <div className="p-8 rounded-xl bg-[#0C1529] border border-rose-500/30 text-sm text-rose-300">
            {errorMsg || 'Passport not found.'}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="p-6 sm:p-8 rounded-xl bg-[#0C1529] border border-cyan-500/30 space-y-6">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                <div className="space-y-3 flex-1">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="px-2.5 py-1 rounded bg-cyan-500/15 border border-cyan-500/30 font-mono text-xs font-semibold text-cyan-300">
                      {passport.passportId}
                    </span>
                    <span className="font-mono text-xs text-slate-400">
                      Offer {passport.offerCode}
                    </span>
                    <StatusIndicator status={passport.status} />
                  </div>

                  <div>
                    <h2 className="font-display text-2xl font-bold text-white">
                      {passport.companyName}
                    </h2>
                    <p className="text-sm text-slate-300">
                      {passport.roleTitle} · {passport.department}
                    </p>
                    <p className="text-xs font-mono text-slate-400 mt-1">
                      Issuer Domain: {passport.companyDomain} · Issued {passport.issuedDate} · Expires{' '}
                      {passport.expiryDate}
                    </p>
                  </div>

                  {/* Issuer & Signature Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                    <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800 space-y-1">
                      <div className="text-slate-400">Issuer Confirmation Status</div>
                      <div className="font-semibold flex items-center gap-1.5">
                        {passport.issuerConfirmationStatus === 'verified' ? (
                          <span className="text-emerald-400 flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" /> Verified by Issuing Company
                          </span>
                        ) : passport.issuerConfirmationStatus === 'pending' ? (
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

                    <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800 space-y-1">
                      <div className="text-slate-400">Cryptographic Signature Check</div>
                      <div className="font-semibold flex items-center gap-1.5">
                        {passport.signatureVerified ? (
                          <span className="text-emerald-400 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4" /> Ed25519 Signature Valid
                          </span>
                        ) : (
                          <span className="text-amber-400 flex items-center gap-1.5">
                            <KeyRound className="w-4 h-4" /> Unsigned / Unverified
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Privacy Enforcement Notice */}
                  <div className="p-3.5 rounded-lg bg-[#060B18] border border-slate-800 flex items-start gap-2.5 text-xs text-slate-300">
                    <Lock className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                    <span>{passport.candidatePrivacyNotice}</span>
                  </div>

                  <div className="space-y-1">
                    <div className="text-xs text-slate-400">Anchored SHA-256 Digest</div>
                    <CopyHashButton value={passport.sha256Hash} />
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-white text-slate-950 flex flex-col items-center gap-2 shrink-0 self-start">
                  <QRCodeSVG value={verifyUrl} size={136} level="M" />
                  <div className="font-mono text-[11px] font-bold">{passport.passportId}</div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800">
                <TrustPassportTimeline steps={passport.lifecycleTimeline} />
              </div>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
};

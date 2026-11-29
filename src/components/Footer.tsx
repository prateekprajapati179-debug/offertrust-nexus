import React from 'react';
import { useOfferTrust } from '../hooks/useOfferTrustStore';

export const Footer: React.FC = () => {
  const { setCurrentView, setAuthMode } = useOfferTrust();

  const jumpTo = (id: string) => {
    setCurrentView('landing');
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  return (
    <footer className="border-t border-slate-800/80 bg-[#050914]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-10 border-b border-slate-800/70">
          <div className="md:col-span-2 space-y-3">
            <div className="font-display text-lg font-bold tracking-tight text-white">
              OFFERTRUST NEXUS
            </div>
            <p className="text-sm text-slate-400 max-w-md leading-relaxed">
              Every Offer Has a Proof. Every Proof Has a History. Cryptographic employment offer
              verification, SHA-256 fingerprint inspection, and candidate-controlled salary privacy.
            </p>
            <p className="text-xs text-slate-500">
              Demonstration environment notice: All organizations, offers, and metrics shown are
              synthetic demo datasets.
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-200">Platform</h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={() => jumpTo('features')}
                  className="hover:text-cyan-300 transition-colors"
                >
                  Product Capabilities
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => jumpTo('how-it-works')}
                  className="hover:text-cyan-300 transition-colors"
                >
                  How Verification Works
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setCurrentView('verifier')}
                  className="hover:text-cyan-300 transition-colors"
                >
                  Offer Verification Tool
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => jumpTo('demo-metrics')}
                  className="hover:text-cyan-300 transition-colors"
                >
                  Synthetic Demo Metrics
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-200">Workspaces</h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setCurrentView('auth');
                  }}
                  className="hover:text-cyan-300 transition-colors"
                >
                  Candidate Portal
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setCurrentView('auth');
                  }}
                  className="hover:text-cyan-300 transition-colors"
                >
                  HR Verification Desk
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setCurrentView('auth');
                  }}
                  className="hover:text-cyan-300 transition-colors"
                >
                  Company Issuing Authority
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setCurrentView('auth');
                  }}
                  className="hover:text-cyan-300 transition-colors"
                >
                  Administrator Governance
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <p>© 2026 OFFERTRUST NEXUS. Frontend Demonstration Build.</p>
          <div className="flex items-center gap-4">
            <span>SHA-256 Document Integrity</span>
            <span aria-hidden="true">·</span>
            <span>Zero-Consent Salary Lock</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

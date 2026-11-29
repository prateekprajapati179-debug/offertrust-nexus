import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useOfferTrust } from '../hooks/useOfferTrustStore';

export const Navbar: React.FC = () => {
  const { currentView, setCurrentView, setAuthMode, currentUser } = useOfferTrust();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navigateToSection = (sectionId: string) => {
    setMobileOpen(false);
    if (currentView !== 'landing') {
      setCurrentView('landing');
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handlePrimaryAction = () => {
    setMobileOpen(false);
    if (currentUser) {
      setCurrentView('dashboard');
    } else {
      setAuthMode('register');
      setCurrentView('auth');
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-[#060B18]/90 backdrop-blur-md border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            setCurrentView('landing');
          }}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-cyan-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
        >
          OFFERTRUST NEXUS
        </button>

        {/* Zone 2: 5 concise single-line text links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
          <button
            type="button"
            onClick={() => navigateToSection('features')}
            className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
          >
            Features
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setCurrentView('verifier');
            }}
            className={`hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded ${
              currentView === 'verifier' ? 'text-cyan-400' : ''
            }`}
          >
            Offer Verifier
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setCurrentView('lab');
            }}
            className={`hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded ${
              currentView === 'lab' ? 'text-cyan-400' : ''
            }`}
          >
            Adversarial Lab
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setCurrentView('fraud-center');
            }}
            className={`hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded ${
              currentView === 'fraud-center' ? 'text-cyan-400' : ''
            }`}
          >
            Fraud Reporting Center
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setAuthMode('login');
              setCurrentView('auth');
            }}
            className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
          >
            Sign In
          </button>
        </nav>

        {/* Zone 3: 1 Primary Action + Mobile toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handlePrimaryAction}
            className="hidden md:inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            {currentUser ? 'Open Dashboard' : 'Get Started'}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-800 text-slate-200 hover:bg-slate-900 transition-colors"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-800 bg-[#080F20] px-4 py-4 space-y-2">
          <button
            type="button"
            onClick={() => navigateToSection('features')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-900 rounded-lg"
          >
            Features
          </button>
          <button
            type="button"
            onClick={() => navigateToSection('how-it-works')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-900 rounded-lg"
          >
            How It Works
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setCurrentView('verifier');
            }}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-cyan-300 hover:bg-slate-900 rounded-lg"
          >
            Offer Verifier
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setCurrentView('lab');
            }}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-cyan-300 hover:bg-slate-900 rounded-lg"
          >
            Adversarial Lab
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setCurrentView('fraud-center');
            }}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-rose-300 hover:bg-slate-900 rounded-lg"
          >
            Fraud Reporting Center
          </button>
          <button
            type="button"
            onClick={() => navigateToSection('security')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-900 rounded-lg"
          >
            Security
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setAuthMode('login');
              setCurrentView('auth');
            }}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-900 rounded-lg"
          >
            Sign In
          </button>
          <div className="pt-2">
            <button
              type="button"
              onClick={handlePrimaryAction}
              className="w-full py-2.5 px-4 text-sm font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors"
            >
              {currentUser ? 'Open Dashboard' : 'Get Started'}
            </button>
          </div>
        </div>
      )}
    </header>
  );
};

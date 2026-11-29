import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { FraudReportingCenter } from '../components/FraudReportingCenter';
import { useOfferTrust } from '../hooks/useOfferTrustStore';

export const FraudReportingPage: React.FC = () => {
  const { currentUser, setCurrentView } = useOfferTrust();

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setCurrentView(currentUser ? 'dashboard' : 'landing')}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-cyan-300 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {currentUser ? 'Back to Role Dashboard' : 'Back to Home'}
          </button>
          <span className="text-xs font-mono text-slate-400">
            Trust & Safety Governance Intake
          </span>
        </div>

        <FraudReportingCenter />
      </div>
    </div>
  );
};

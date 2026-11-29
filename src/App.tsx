/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { OfferTrustProvider, useOfferTrust } from './hooks/useOfferTrustStore';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { OfferVerifierPage } from './pages/OfferVerifierPage';
import { AdversarialLabPage } from './pages/AdversarialLabPage';
import { TrustPassportPublicPage } from './pages/TrustPassportPublicPage';
import { FraudReportingPage } from './pages/FraudReportingPage';
import { CandidateDashboard } from './dashboards/CandidateDashboard';
import { HrDashboard } from './dashboards/HrDashboard';
import { CompanyDashboard } from './dashboards/CompanyDashboard';
import { AdminDashboard } from './dashboards/AdminDashboard';

const AppRouter: React.FC = () => {
  const { currentView, currentUser } = useOfferTrust();

  if (currentView === 'auth') {
    return <AuthPage />;
  }

  if (currentView === 'verifier') {
    return <OfferVerifierPage />;
  }

  if (currentView === 'lab') {
    return <AdversarialLabPage />;
  }

  if (currentView === 'passport') {
    return <TrustPassportPublicPage />;
  }

  if (currentView === 'fraud-center') {
    return <FraudReportingPage />;
  }

  if (currentView === 'dashboard' && currentUser) {
    switch (currentUser.role) {
      case 'candidate':
        return <CandidateDashboard />;
      case 'hr':
        return <HrDashboard />;
      case 'company':
        return <CompanyDashboard />;
      case 'admin':
        return <AdminDashboard />;
    }
  }

  return <LandingPage />;
};

export default function App() {
  return (
    <OfferTrustProvider>
      <AppRouter />
    </OfferTrustProvider>
  );
}

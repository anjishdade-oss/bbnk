import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import PublicLayout from './components/layouts/PublicLayout';
import PortalLayout from './components/layouts/PortalLayout';
import {
  HomePage,
  AboutPage,
  OverviewPage,
  MonetaryPolicyPublicPage,
  PaymentSystemsPublicPage,
  EconomicIndicatorsPublicPage,
  FinancialStabilityPage,
  ResearchPublicationsPage,
  ContactSupportPage,
  DemoLoginPage,
} from './pages/public/PublicPages';
import {
  InstitutionDashboardPage,
  InstitutionAccountsPage,
  CustomerAccountHistoryPage,
  InstitutionCurrencyPage,
  InstitutionCompliancePage,
  InstitutionStatementsPage,
  CustomerSecurityCenterPage,
} from './pages/institution/InstitutionPages';
import {
  CustomerCardsPage,
  CustomerPaymentsHubPage,
  CustomerLoansPrequalPage,
} from './pages/institution/CustomerCardsAndLoansPages';
import { StaffPortalWorkbench } from './pages/staff/StaffPages';
import {
  AdminExecutiveDashboardPage,
  AdminInstitutionsPage,
  AdminReserveAccountsPage,
  AdminTreasuryPage,
  AdminMonetaryPolicyPage,
  AdminEconomicDataPage,
} from './pages/admin/AdminCorePages';
import {
  AdminStaffRbacPage,
  AdminEmailDocumentsPage,
  AdminReportsAnalyticsPage,
  AdminAuditSecurityPage,
} from './pages/admin/AdminGovernancePages';
import { AdminBankingOpsPage } from './pages/admin/AdminBankingOpsPages';

function ProtectedPortalRoute({ allowedPortalTypes, children }) {
  const { user, token } = useSelector((state) => state.auth);
  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }
  const effectivePortal = user.role === 'ADMIN' || user.portalType === 'ADMIN' ? 'ADMIN' : 'CUSTOMER';
  if (
    effectivePortal !== 'ADMIN' &&
    allowedPortalTypes &&
    !allowedPortalTypes.includes(effectivePortal)
  ) {
    return <Navigate to="/customer" replace />;
  }
  return children;
}

function LoginEntryRoute() {
  const { user, token } = useSelector((state) => state.auth);
  if (token && user) {
    const isAdmin = user.role === 'ADMIN' || user.portalType === 'ADMIN';
    return <Navigate to={isAdmin ? '/admin' : '/customer'} replace />;
  }
  return <DemoLoginPage />;
}

export default function App() {
  return (
    <Routes>
      {/* 1. LOGIN ENTRY & PUBLIC ROUTES */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LoginEntryRoute />} />
        <Route path="/login" element={<LoginEntryRoute />} />
        <Route path="/signup" element={<Navigate to="/" replace />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/overview" element={<OverviewPage />} />
        <Route path="/monetary-policy" element={<MonetaryPolicyPublicPage />} />
        <Route path="/payment-systems" element={<PaymentSystemsPublicPage />} />
        <Route path="/economic-indicators" element={<EconomicIndicatorsPublicPage />} />
        <Route path="/financial-stability" element={<FinancialStabilityPage />} />
        <Route path="/research" element={<ResearchPublicationsPage />} />
        <Route path="/contact" element={<ContactSupportPage />} />
      </Route>

      {/* 2. CUSTOMER PORTAL */}
      <Route
        path="/customer"
        element={
          <ProtectedPortalRoute allowedPortalTypes={['CUSTOMER', 'ADMIN']}>
            <PortalLayout portalType="CUSTOMER" />
          </ProtectedPortalRoute>
        }
      >
        <Route index element={<InstitutionDashboardPage />} />
        <Route path="history" element={<CustomerAccountHistoryPage />} />
        <Route path="cards" element={<CustomerCardsPage />} />
        <Route path="accounts" element={<InstitutionAccountsPage />} />
        <Route path="payments" element={<CustomerPaymentsHubPage />} />
        <Route path="discount-window" element={<CustomerLoansPrequalPage />} />
        <Route path="currency" element={<InstitutionCurrencyPage />} />
        <Route path="compliance" element={<InstitutionCompliancePage />} />
        <Route path="statements" element={<InstitutionStatementsPage />} />
        <Route path="security" element={<CustomerSecurityCenterPage />} />
      </Route>

      {/* Legacy /institution redirect -> /customer */}
      <Route path="/institution/*" element={<Navigate to="/customer" replace />} />
      <Route path="/institution" element={<Navigate to="/customer" replace />} />

      {/* 3. ADMIN PORTAL (simplified) */}
      <Route
        path="/admin"
        element={
          <ProtectedPortalRoute allowedPortalTypes={['ADMIN']}>
            <PortalLayout portalType="ADMIN" />
          </ProtectedPortalRoute>
        }
      >
        <Route index element={<AdminBankingOpsPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

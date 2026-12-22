const express = require('express');
const core = require('../controllers/coreController');
const domain = require('../controllers/domainController');
const customerBanking = require('../controllers/customerBankingController');
const banking = require('../controllers/bankingController');
const { authenticate, optionalAuthenticate } = require('../middleware/authMiddleware');
const { requireRoles, requirePermissions } = require('../middleware/rbacMiddleware');
const {
  authLimiter,
  financialMutationLimiter,
  publicWriteLimiter,
  validateBody,
} = require('../middleware/securityMiddleware');
const { ROLES, PERMISSIONS } = require('../config/constants');
const schemas = require('../validators/schemas');

const router = express.Router();

// Health & System Metadata
router.get('/health', (req, res) => {
  res.json({
    success: true,
    product: 'CENTRAL RESERVE — Central Banking System Simulator',
    status: 'OPERATIONAL',
    userModel: 'ADMIN_STAFF_CUSTOMER',
    simulatedEnvironment: true,
    timestamp: new Date().toISOString(),
  });
});

// Authentication & Session Revocation (Admin & Customer only)
router.post('/auth/login', authLimiter, validateBody(schemas.loginSchema), core.login);
router.post(
  '/auth/register',
  authLimiter,
  validateBody(schemas.registerCustomerSchema),
  core.registerCustomer
);
router.post('/auth/logout', authenticate, core.logout);
router.get('/auth/me', authenticate, core.getMe);
router.get('/auth/demo-personas', core.getDemoPersonas);

// Public Information Portal
router.get('/public/overview', core.getPublicOverview);
router.post(
  '/public/support-tickets',
  publicWriteLimiter,
  validateBody(schemas.supportTicketSchema),
  core.createSupportTicket
);

// Portal Dashboards (Live Firestore Aggregations)
router.get('/dashboard/admin', authenticate, requireRoles(ROLES.ADMIN), core.getAdminDashboard);
router.get('/dashboard/operations', authenticate, requireRoles(ROLES.ADMIN), core.getStaffDashboard);
router.get('/dashboard/staff', authenticate, requireRoles(ROLES.ADMIN), core.getStaffDashboard);
router.get('/dashboard/customer', authenticate, core.getInstitutionDashboard);
router.get('/dashboard/institution', authenticate, core.getInstitutionDashboard);

// Participating Institutions
router.get('/institutions', authenticate, core.listInstitutions);
router.get('/institutions/:id', authenticate, core.getInstitutionDetail);
router.post(
  '/institutions',
  publicWriteLimiter,
  optionalAuthenticate,
  validateBody(schemas.registerInstitutionSchema),
  core.registerInstitution
);
router.patch(
  '/institutions/:id/status',
  authenticate,
  requireRoles(ROLES.ADMIN),
  validateBody(schemas.updateInstitutionStatusSchema),
  core.updateInstitutionStatus
);
router.post(
  '/institutions/:id/representatives',
  authenticate,
  validateBody(schemas.addRepresentativeSchema),
  core.addRepresentative
);

// Reserve Account Management & Double-Entry Accounting Operations
router.get('/accounts', authenticate, core.listReserveAccounts);
router.get('/accounts/reconcile', authenticate, requireRoles(ROLES.ADMIN), core.runLedgerReconciliation);
router.post(
  '/accounts',
  authenticate,
  requireRoles(ROLES.ADMIN),
  validateBody(schemas.createReserveAccountSchema),
  core.createReserveAccount
);
router.post(
  '/accounts/applications',
  authenticate,
  validateBody(schemas.accountApplicationSchema),
  core.submitAccountApplication
);
router.patch(
  '/accounts/:id/status',
  authenticate,
  requireRoles(ROLES.ADMIN),
  validateBody(schemas.updateReserveAccountStatusSchema),
  core.updateReserveAccountStatus
);
router.post(
  '/accounts/:id/operations',
  authenticate,
  requireRoles(ROLES.ADMIN),
  financialMutationLimiter,
  validateBody(schemas.accountOperationSchema),
  core.executeAccountOperation
);
router.get('/accounts/:id/ledger', authenticate, core.getAccountLedger);

// Payment Systems: Fedwire Funds RTGS Simulator
router.get('/payments/fedwire', authenticate, domain.listFedwireTransfers);
router.post(
  '/payments/fedwire',
  authenticate,
  financialMutationLimiter,
  requirePermissions(PERMISSIONS.INITIATE_PAYMENTS, PERMISSIONS.APPROVE_PAYMENTS_SETTLEMENTS),
  validateBody(schemas.fedwireCreateSchema),
  domain.initiateFedwireTransfer
);
router.post(
  '/payments/fedwire/:id/process',
  authenticate,
  requireRoles(ROLES.ADMIN),
  financialMutationLimiter,
  domain.processQueuedFedwire
);
router.post(
  '/payments/fedwire/:id/reverse',
  authenticate,
  requireRoles(ROLES.ADMIN),
  financialMutationLimiter,
  domain.reverseFedwireTransfer
);

// Payment Systems: FedACH Batch Clearing Simulator
router.get('/payments/ach/batches', authenticate, domain.listAchBatches);
router.post(
  '/payments/ach/batches',
  authenticate,
  financialMutationLimiter,
  requirePermissions(PERMISSIONS.INITIATE_PAYMENTS, PERMISSIONS.APPROVE_PAYMENTS_SETTLEMENTS),
  validateBody(schemas.achBatchCreateSchema),
  domain.createAchBatch
);
router.post(
  '/payments/ach/batches/:id/settle',
  authenticate,
  requireRoles(ROLES.ADMIN),
  financialMutationLimiter,
  domain.settleAchBatch
);
router.post(
  '/payments/ach/entries/:id/return',
  authenticate,
  requireRoles(ROLES.ADMIN),
  financialMutationLimiter,
  domain.returnAchEntry
);

// Treasury and Sovereign Financial Operations
router.get('/treasury', authenticate, requireRoles(ROLES.ADMIN), domain.getTreasuryOverview);
router.post(
  '/treasury/operations',
  authenticate,
  requireRoles(ROLES.ADMIN),
  financialMutationLimiter,
  domain.executeTreasuryOperation
);

// Monetary Policy Management
router.get('/monetary-policy', domain.getMonetaryPolicy);
router.post(
  '/monetary-policy/update',
  authenticate,
  requireRoles(ROLES.ADMIN),
  validateBody(schemas.monetaryPolicyUpdateSchema),
  domain.updateMonetaryPolicy
);

// Economic Indicators
router.get('/economic-indicators', domain.getEconomicIndicators);
router.post(
  '/economic-indicators/data',
  authenticate,
  requireRoles(ROLES.ADMIN),
  domain.addEconomicDataPoint
);

// Banking Supervision and Regulation (Write operations strictly ADMIN only)
router.get('/supervision', authenticate, domain.getSupervisionOverview);
router.post('/supervision/cases', authenticate, requireRoles(ROLES.ADMIN), domain.createSupervisionCase);
router.patch(
  '/supervision/cases/:id',
  authenticate,
  requireRoles(ROLES.ADMIN),
  validateBody(schemas.updateSupervisionCaseSchema),
  domain.updateSupervisionCase
);
router.post(
  '/supervision/examinations',
  authenticate,
  requireRoles(ROLES.ADMIN),
  domain.createExamination
);

// Discount Window and Lending Simulator
router.get('/discount-window', authenticate, domain.getDiscountWindowOverview);
router.post(
  '/discount-window/requests',
  authenticate,
  financialMutationLimiter,
  requirePermissions(PERMISSIONS.REQUEST_DISCOUNT_WINDOW, PERMISSIONS.MANAGE_DISCOUNT_WINDOW),
  validateBody(schemas.discountWindowRequestSchema),
  domain.submitDiscountWindowRequest
);
router.post(
  '/discount-window/requests/:id/approve',
  authenticate,
  requireRoles(ROLES.ADMIN),
  financialMutationLimiter,
  domain.approveAndDisburseDiscountWindowRequest
);
router.post(
  '/discount-window/loans/:id/repay',
  authenticate,
  financialMutationLimiter,
  domain.repayDiscountWindowLoan
);

// Currency Services Simulator
router.get('/currency', authenticate, domain.getCurrencyOverview);
router.post(
  '/currency/requests',
  authenticate,
  financialMutationLimiter,
  requirePermissions(PERMISSIONS.REQUEST_CURRENCY, PERMISSIONS.MANAGE_CURRENCY_VAULT),
  validateBody(schemas.currencyRequestSchema),
  domain.createCurrencyRequest
);
router.post(
  '/currency/requests/:id/process',
  authenticate,
  requireRoles(ROLES.ADMIN),
  financialMutationLimiter,
  domain.processCurrencyRequest
);

// Notifications & Email Templates
router.get('/notifications', authenticate, domain.listNotifications);
router.patch('/notifications/:id/read', authenticate, domain.markNotificationRead);
router.get('/email-templates', authenticate, requireRoles(ROLES.ADMIN), domain.listEmailTemplates);
router.put(
  '/email-templates/:id',
  authenticate,
  requireRoles(ROLES.ADMIN),
  validateBody(schemas.updateEmailTemplateSchema),
  domain.updateEmailTemplate
);

// Admin: Users, Roles, Permissions, Audit & Seed Reset
router.get('/admin/users-roles', authenticate, requireRoles(ROLES.ADMIN), domain.getAdminUsersAndRoles);
router.get('/admin/staff-rbac', authenticate, requireRoles(ROLES.ADMIN), domain.getAdminUsersAndRoles);
router.patch(
  '/admin/roles/:role',
  authenticate,
  requireRoles(ROLES.ADMIN),
  validateBody(schemas.updateRolePermissionsSchema),
  domain.updateRolePermissions
);
router.post(
  '/admin/users',
  authenticate,
  requireRoles(ROLES.ADMIN),
  validateBody(schemas.createUserSchema),
  domain.createStaffMember
);
router.post(
  '/admin/staff',
  authenticate,
  requireRoles(ROLES.ADMIN),
  validateBody(schemas.createUserSchema),
  domain.createStaffMember
);
router.get('/admin/audit-logs', authenticate, requireRoles(ROLES.ADMIN), domain.getAuditAndSecurityLogs);
router.post('/admin/seed-reset', authenticate, requireRoles(ROLES.ADMIN), domain.resetDemoData);

// Watermarked PDF Generation (Strictly Authenticated + Scoped) & Reporting Analytics
router.get('/reports/pdf/:type/:id', authenticate, domain.downloadWatermarkedPdf);
router.get('/reports/analytics', authenticate, requireRoles(ROLES.ADMIN), domain.getComprehensiveReportsData);

// ---------------------------------------------------------------------------
// CORE BANKING SIMULATION EXTENSIONS (additive; existing routes preserved)
// ---------------------------------------------------------------------------
// Customers (Admin/Staff manage; Customer can view own profile via /customers/:id)
router.get('/customers', authenticate, requireRoles(ROLES.ADMIN, ROLES.STAFF), banking.listCustomers);
router.post('/customers', authenticate, requireRoles(ROLES.ADMIN, ROLES.STAFF), banking.createCustomer);
router.get('/customers/:id', authenticate, banking.getCustomer);
router.patch('/customers/:id', authenticate, requireRoles(ROLES.ADMIN, ROLES.STAFF), banking.updateCustomer);

// Balance adjustments (maker-checker). Staff can create; only Admin can approve/post.
router.post('/banking/adjustments', authenticate, requireRoles(ROLES.ADMIN, ROLES.STAFF), financialMutationLimiter, banking.createAdjustmentRequest);
router.get('/banking/approvals', authenticate, requireRoles(ROLES.ADMIN, ROLES.STAFF), banking.listApprovals);
router.post('/banking/approvals/:id/decision', authenticate, requireRoles(ROLES.ADMIN), financialMutationLimiter, banking.approveAdjustmentRequest);

// Manual settlements (maker-checker) + reconciliation
router.get('/banking/settlements', authenticate, banking.listSettlements);
router.post('/banking/settlements', authenticate, requireRoles(ROLES.ADMIN, ROLES.STAFF), financialMutationLimiter, banking.createSettlement);
router.post('/banking/settlements/:id/approve', authenticate, requireRoles(ROLES.ADMIN), financialMutationLimiter, banking.approveSettlement);
router.post('/banking/settlements/:id/process', authenticate, requireRoles(ROLES.ADMIN), financialMutationLimiter, banking.processSettlement);
router.post('/banking/settlements/:id/reverse', authenticate, requireRoles(ROLES.ADMIN), financialMutationLimiter, banking.reverseSettlement);
router.get('/banking/settlements/reconcile', authenticate, requireRoles(ROLES.ADMIN, ROLES.STAFF), banking.reconcileSettlements);

// Beneficiaries (alias over saved payees, with richer fields)
router.get('/banking/beneficiaries', authenticate, banking.listBeneficiaries);
router.post('/banking/beneficiaries', authenticate, banking.createBeneficiary);
router.patch('/banking/beneficiaries/:id', authenticate, banking.updateBeneficiary);
router.delete('/banking/beneficiaries/:id', authenticate, banking.deleteBeneficiary);

// Banking reports summary
router.get('/banking/reports/summary', authenticate, requireRoles(ROLES.ADMIN, ROLES.STAFF), banking.getBankingReports);

// Simplified admin banking flows (requested)
router.post('/admin/banking/customers', authenticate, requireRoles(ROLES.ADMIN), banking.adminCreateCustomerLogin);
router.get('/admin/banking/customers', authenticate, requireRoles(ROLES.ADMIN), banking.adminListCustomerLogins);
router.post('/admin/banking/accounts', authenticate, requireRoles(ROLES.ADMIN), banking.adminCreateCustomerAccount);
router.post('/admin/banking/deposit', authenticate, requireRoles(ROLES.ADMIN), financialMutationLimiter, banking.adminDepositToAccount);
router.post('/admin/banking/cards', authenticate, requireRoles(ROLES.ADMIN), banking.adminCreateCardForCustomer);
router.get('/admin/banking/accounts/:accountId/statement', authenticate, requireRoles(ROLES.ADMIN), banking.adminGetAccountStatement);
router.post('/admin/banking/notifications', authenticate, requireRoles(ROLES.ADMIN), banking.adminSendNotification);


// Customer Online Banking Services (Disputes, Stop Payments, Travel Notices, eStatements & Preferences)
router.get('/customer/services', authenticate, domain.getCustomerServices);
router.post(
  '/customer/disputes',
  authenticate,
  validateBody(schemas.customerDisputeSchema),
  domain.createCustomerDispute
);
router.post(
  '/customer/stop-payments',
  authenticate,
  validateBody(schemas.stopPaymentSchema),
  domain.createStopPayment
);
router.post(
  '/customer/travel-notices',
  authenticate,
  validateBody(schemas.travelNoticeSchema),
  domain.createTravelNotice
);
router.patch(
  '/customer/preferences',
  authenticate,
  validateBody(schemas.customerPreferencesSchema),
  domain.updateCustomerPreferences
);

// Category 2: Debit & Credit Cards, Controls, Reveal, Replacement, PIN & Rewards
router.get('/customer/cards', authenticate, customerBanking.getCustomerCards);
router.post(
  '/customer/cards',
  authenticate,
  financialMutationLimiter,
  validateBody(schemas.issueVirtualCardSchema),
  customerBanking.issueVirtualCard
);
router.post(
  '/customer/cards/:id/reveal',
  authenticate,
  financialMutationLimiter,
  customerBanking.revealCardDetails
);
router.patch(
  '/customer/cards/:id/controls',
  authenticate,
  validateBody(schemas.updateCardControlsSchema),
  customerBanking.updateCardControls
);
router.post(
  '/customer/cards/:id/replace',
  authenticate,
  financialMutationLimiter,
  validateBody(schemas.replaceCardSchema),
  customerBanking.replaceCard
);
router.post(
  '/customer/cards/:id/credit-limit',
  authenticate,
  financialMutationLimiter,
  validateBody(schemas.creditLimitIncreaseSchema),
  customerBanking.requestCreditLimitIncrease
);
router.post(
  '/customer/cards/:id/redeem-rewards',
  authenticate,
  financialMutationLimiter,
  validateBody(schemas.redeemRewardsSchema),
  customerBanking.redeemCardRewards
);

// Category 3: P2P, Saved Payees, Scheduled Transfers & Wire Templates
router.get('/customer/transfers-hub', authenticate, customerBanking.getTransfersHub);
router.post(
  '/customer/p2p',
  authenticate,
  financialMutationLimiter,
  validateBody(schemas.p2pCreateSchema),
  customerBanking.createP2pTransfer
);
router.post(
  '/customer/p2p/:id/respond',
  authenticate,
  financialMutationLimiter,
  validateBody(schemas.p2pRespondSchema),
  customerBanking.respondToP2pRequest
);
router.post(
  '/customer/payees',
  authenticate,
  validateBody(schemas.savedPayeeSchema),
  customerBanking.createSavedPayee
);
router.delete('/customer/payees/:id', authenticate, customerBanking.deleteSavedPayee);
router.post(
  '/customer/scheduled-transfers',
  authenticate,
  validateBody(schemas.scheduledTransferSchema),
  customerBanking.createScheduledTransfer
);
router.post(
  '/customer/scheduled-transfers/:id/execute',
  authenticate,
  financialMutationLimiter,
  customerBanking.executeScheduledTransfer
);
router.delete('/customer/scheduled-transfers/:id', authenticate, customerBanking.cancelScheduledTransfer);
router.post(
  '/customer/wire-templates',
  authenticate,
  validateBody(schemas.wireTemplateSchema),
  customerBanking.createWireTemplate
);
router.delete('/customer/wire-templates/:id', authenticate, customerBanking.deleteWireTemplate);

// Loan Calculators & Pre-Qualification
router.get('/customer/loan-prequal', authenticate, customerBanking.getLoanPrequalifications);
router.post(
  '/customer/loan-prequal',
  authenticate,
  validateBody(schemas.loanPrequalSchema),
  customerBanking.evaluateLoanPrequalification
);
router.post(
  '/customer/loan-prequal/:id/apply',
  authenticate,
  financialMutationLimiter,
  validateBody(schemas.applyPrequalSchema),
  customerBanking.applyFromPrequalification
);

module.exports = router;

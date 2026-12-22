// ============================================================================
// CENTRAL RESERVE — CENTRAL BANKING SYSTEM SIMULATOR
// DOMAIN CONSTANTS, ROLES (ADMIN & CUSTOMER ONLY), PERMISSIONS & ENUMS
// ============================================================================

const BRAND = {
  NAME: 'Federal Reserve Bank of New York',
  SUBTITLE: 'Federal Reserve Bank of New York',
  WATERMARK: 'Federal Reserve Bank of New York — OFFICIAL DOCUMENT',
  BADGE_LABEL: 'Federal Reserve Bank of New York',
  DISCLAIMER:
    'Federal Reserve Bank of New York. All actions are subject to authorization and audit controls.',
  MASTER_OMNIBUS_ACCOUNT_ID: 'acc_cr_master_omnibus',
  TREASURY_MAIN_ACCOUNT_ID: 'acc_cr_tga_primary',
};

const COLLECTIONS = {
  USERS: 'users',
  USER_PROFILES: 'userProfiles',
  STAFF_PROFILES: 'staffProfiles',
  INSTITUTIONS: 'institutions',
  INSTITUTION_REPRESENTATIVES: 'institutionRepresentatives',
  RESERVE_ACCOUNTS: 'reserveAccounts',
  ACCOUNT_APPLICATIONS: 'accountApplications',
  TRANSACTIONS: 'transactions',
  LEDGER_ENTRIES: 'ledgerEntries',
  JOURNAL_ENTRIES: 'journalEntries',
  PAYMENT_ORDERS: 'paymentOrders',
  FEDWIRE_SIMULATIONS: 'fedwireSimulations',
  ACH_BATCHES: 'achBatches',
  ACH_ENTRIES: 'achEntries',
  SETTLEMENT_RECORDS: 'settlementRecords',
  TREASURY_ACCOUNTS: 'treasuryAccounts',
  TREASURY_TRANSACTIONS: 'treasuryTransactions',
  MONETARY_POLICY: 'monetaryPolicy',
  POLICY_HISTORY: 'policyHistory',
  ECONOMIC_INDICATORS: 'economicIndicators',
  ECONOMIC_DATA: 'economicData',
  SUPERVISION_CASES: 'supervisionCases',
  EXAMINATIONS: 'examinations',
  RISK_ASSESSMENTS: 'riskAssessments',
  CORRECTIVE_ACTIONS: 'correctiveActions',
  DISCOUNT_WINDOW_REQUESTS: 'discountWindowRequests',
  DISCOUNT_WINDOW_LOANS: 'discountWindowLoans',
  CURRENCY_INVENTORY: 'currencyInventory',
  CURRENCY_REQUESTS: 'currencyRequests',
  NOTIFICATIONS: 'notifications',
  EMAIL_TEMPLATES: 'emailTemplates',
  DOCUMENTS: 'documents',
  SUPPORT_TICKETS: 'supportTickets',
  AUDIT_LOGS: 'auditLogs',
  SECURITY_EVENTS: 'securityEvents',
  SYSTEM_SETTINGS: 'systemSettings',
  BANK_CONFIGURATION: 'bankConfiguration',
  CUSTOMER_CARDS: 'customerCards',
  CARD_REQUESTS: 'cardRequests',
  P2P_TRANSFERS: 'p2pTransfers',
  SAVED_PAYEES: 'savedPayees',
  SCHEDULED_TRANSFERS: 'scheduledTransfers',
  WIRE_TEMPLATES: 'wireTemplates',
  LOAN_PREQUALIFICATIONS: 'loanPrequalifications',
  IDEMPOTENCY_KEYS: 'idempotencyKeys',
  // Core banking extensions (added for Banking Simulation module)
  CUSTOMERS: 'customers',
  BANK_ACCOUNTS: 'bankAccounts',
  ACCOUNT_TYPES: 'accountTypes',
  APPROVALS: 'approvals',
  BENEFICIARIES: 'beneficiaries',
  TRANSACTION_LIMITS: 'transactionLimits',
  EXCHANGE_RATES: 'exchangeRates',
  SETTLEMENT_RECONCILIATIONS: 'settlementReconciliations',
  CARD_DESIGNS: 'cardDesigns',
};

// User roles (extended to support banking operations)
// ADMIN = Super Administrator, STAFF = Bank Staff, CUSTOMER = Customer
const ROLES = {
  ADMIN: 'ADMIN',
  STAFF: 'STAFF',
  CUSTOMER: 'CUSTOMER',
};

const PERMISSIONS = {
  ALL_ACCESS: 'ALL_ACCESS',
  VIEW_EXECUTIVE_DASHBOARD: 'VIEW_EXECUTIVE_DASHBOARD',
  MANAGE_INSTITUTIONS: 'MANAGE_INSTITUTIONS',
  MANAGE_RESERVE_ACCOUNTS: 'MANAGE_RESERVE_ACCOUNTS',
  EXECUTE_ACCOUNT_OPERATIONS: 'EXECUTE_ACCOUNT_OPERATIONS',
  INITIATE_PAYMENTS: 'INITIATE_PAYMENTS',
  APPROVE_PAYMENTS_SETTLEMENTS: 'APPROVE_PAYMENTS_SETTLEMENTS',
  REVERSE_PAYMENTS: 'REVERSE_PAYMENTS',
  MANAGE_TREASURY: 'MANAGE_TREASURY',
  CONFIGURE_MONETARY_POLICY: 'CONFIGURE_MONETARY_POLICY',
  MANAGE_ECONOMIC_DATA: 'MANAGE_ECONOMIC_DATA',
  MANAGE_SUPERVISION: 'MANAGE_SUPERVISION',
  MANAGE_DISCOUNT_WINDOW: 'MANAGE_DISCOUNT_WINDOW',
  REQUEST_DISCOUNT_WINDOW: 'REQUEST_DISCOUNT_WINDOW',
  MANAGE_CURRENCY_VAULT: 'MANAGE_CURRENCY_VAULT',
  REQUEST_CURRENCY: 'REQUEST_CURRENCY',
  MANAGE_USERS_ROLES: 'MANAGE_USERS_ROLES',
  MANAGE_EMAIL_TEMPLATES: 'MANAGE_EMAIL_TEMPLATES',
  VIEW_AUDIT_LOGS: 'VIEW_AUDIT_LOGS',
  MANAGE_SYSTEM_SETTINGS: 'MANAGE_SYSTEM_SETTINGS',
  GENERATE_REPORTS: 'GENERATE_REPORTS',
  VIEW_CUSTOMER_PORTAL: 'VIEW_CUSTOMER_PORTAL',
  // Core banking extensions
  MANAGE_CUSTOMERS: 'MANAGE_CUSTOMERS',
  VIEW_CUSTOMERS: 'VIEW_CUSTOMERS',
  MANAGE_ACCOUNTS: 'MANAGE_ACCOUNTS',
  MANAGE_CARDS: 'MANAGE_CARDS',
  CREATE_ADJUSTMENTS: 'CREATE_ADJUSTMENTS',
  APPROVE_ADJUSTMENTS: 'APPROVE_ADJUSTMENTS',
  MANAGE_SETTLEMENTS: 'MANAGE_SETTLEMENTS',
  APPROVE_SETTLEMENTS: 'APPROVE_SETTLEMENTS',
  VIEW_APPROVALS: 'VIEW_APPROVALS',
  MANAGE_BENEFICIARIES: 'MANAGE_BENEFICIARIES',
  VIEW_TRANSACTIONS: 'VIEW_TRANSACTIONS',
};

const DEFAULT_ROLE_PERMISSIONS = {
  [ROLES.ADMIN]: Object.values(PERMISSIONS),
  [ROLES.STAFF]: [
    PERMISSIONS.VIEW_CUSTOMER_PORTAL,
    PERMISSIONS.VIEW_EXECUTIVE_DASHBOARD,
    PERMISSIONS.VIEW_CUSTOMERS,
    PERMISSIONS.MANAGE_CUSTOMERS,
    PERMISSIONS.MANAGE_ACCOUNTS,
    PERMISSIONS.MANAGE_CARDS,
    PERMISSIONS.INITIATE_PAYMENTS,
    PERMISSIONS.CREATE_ADJUSTMENTS,
    PERMISSIONS.MANAGE_SETTLEMENTS,
    PERMISSIONS.VIEW_APPROVALS,
    PERMISSIONS.VIEW_TRANSACTIONS,
    PERMISSIONS.GENERATE_REPORTS,
    PERMISSIONS.REQUEST_DISCOUNT_WINDOW,
    PERMISSIONS.REQUEST_CURRENCY,
  ],
  [ROLES.CUSTOMER]: [
    PERMISSIONS.VIEW_CUSTOMER_PORTAL,
    PERMISSIONS.INITIATE_PAYMENTS,
    PERMISSIONS.REQUEST_DISCOUNT_WINDOW,
    PERMISSIONS.REQUEST_CURRENCY,
    PERMISSIONS.GENERATE_REPORTS,
    PERMISSIONS.MANAGE_BENEFICIARIES,
    PERMISSIONS.VIEW_TRANSACTIONS,
  ],
};

const INSTITUTION_CATEGORIES = [
  'Commercial Bank',
  'Credit Union',
  'Savings Institution',
  'Financial Institution',
  'Treasury Entity',
];

const INSTITUTION_STATUSES = [
  'Pending',
  'Under Review',
  'Approved',
  'Active',
  'Restricted',
  'Suspended',
  'Closed',
];

const RESERVE_ACCOUNT_TYPES = [
  'Primary Reserve Account',
  'Settlement Account',
  'Treasury Account',
  'Special Purpose Account',
];

const RESERVE_ACCOUNT_STATUSES = ['Active', 'Restricted', 'Frozen', 'Pending', 'Closed'];

const PAYMENT_STATUSES = [
  'Initiated',
  'Pending',
  'Processing',
  'Settled',
  'Rejected',
  'Failed',
  'Reversed',
];

const SUPERVISION_RISK_CATEGORIES = [
  'Credit Risk',
  'Liquidity Risk',
  'Operational Risk',
  'Market Risk',
  'Compliance Risk',
  'Cybersecurity Risk',
];

const SUPERVISION_CASE_STATUSES = [
  'Open',
  'Under Review',
  'Action Required',
  'Escalated',
  'Resolved',
  'Closed',
];

module.exports = {
  BRAND,
  COLLECTIONS,
  ROLES,
  PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  INSTITUTION_CATEGORIES,
  INSTITUTION_STATUSES,
  RESERVE_ACCOUNT_TYPES,
  RESERVE_ACCOUNT_STATUSES,
  PAYMENT_STATUSES,
  SUPERVISION_RISK_CATEGORIES,
  SUPERVISION_CASE_STATUSES,
};

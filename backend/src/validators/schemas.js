const { z } = require('zod');
const {
  ROLES,
  PERMISSIONS,
  RESERVE_ACCOUNT_STATUSES,
  INSTITUTION_STATUSES,
  SUPERVISION_CASE_STATUSES,
} = require('../config/constants');

const safeId = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid identifier format');

const safeShortText = (min = 1, max = 140) => z.string().trim().min(min).max(max);
const safeLongText = (min = 1, max = 1500) => z.string().trim().min(min).max(max);

// Auth Schemas
const loginSchema = z
  .object({
    email: z.string().trim().min(3).max(180), // accepts email or customer ID
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

const registerCustomerSchema = z
  .object({
    fullName: safeShortText(2, 100),
    email: z.string().trim().email().max(180),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    accountName: safeShortText(2, 120).optional().or(z.literal('')),
  })
  .strict();

// Public & Institutions
const supportTicketSchema = z
  .object({
    submittedByName: safeShortText(1, 100).optional(),
    submittedByEmail: z.string().trim().email().max(180).optional(),
    institutionId: safeId.nullable().optional(),
    category: safeShortText(2, 80).optional(),
    subject: safeShortText(2, 140).optional(),
    message: safeLongText(1, 2000).optional(),
  })
  .strict();

const registerInstitutionSchema = z
  .object({
    name: safeShortText(3, 140),
    shortCode: z.string().trim().min(2).max(10),
    category: safeShortText(2, 80),
    tier: safeShortText(2, 80).optional(),
    charterType: safeShortText(2, 100).optional(),
    city: safeShortText(2, 80),
    state: safeShortText(2, 40),
    street: safeShortText(2, 140).optional(),
    postalCode: safeShortText(2, 20).optional(),
    contactEmail: z.string().trim().email().max(180),
    contactPhone: safeShortText(5, 40),
  })
  .strict();

const updateInstitutionStatusSchema = z
  .object({
    status: z.enum(INSTITUTION_STATUSES).optional(),
    verificationStatus: safeShortText(2, 80).optional(),
    riskRating: z.enum(['LOW', 'MODERATE', 'HIGH', 'CRITICAL']).optional(),
    notes: safeLongText(0, 1000).optional(),
  })
  .strict();

const addRepresentativeSchema = z
  .object({
    fullName: safeShortText(2, 100),
    title: safeShortText(2, 100).optional(),
    email: z.string().trim().email().max(180),
    phone: safeShortText(5, 40).optional(),
    authorizationLevel: z.enum(['PAYMENT_INITIATOR', 'PAYMENT_APPROVER', 'EXECUTIVE_SIGNATORY']).optional(),
  })
  .strict();

// Accounts
const createReserveAccountSchema = z
  .object({
    institutionId: safeId,
    accountTitle: safeShortText(3, 120),
    accountType: z.enum([
      'Primary Reserve Account',
      'Settlement Account',
      'Treasury Account',
      'Special Purpose Account',
      'Checking Account',
      'Savings Account',
    ]),
    initialDepositMinor: z.number().int().nonnegative().max(100_000_000_000_00).optional(),
  })
  .strict();

const updateReserveAccountStatusSchema = z
  .object({
    status: z.enum(RESERVE_ACCOUNT_STATUSES),
    reason: safeLongText(0, 500).optional(),
  })
  .strict();

const accountOperationSchema = z
  .object({
    operationType: z.enum(['CREDIT', 'DEBIT', 'INTERNAL_TRANSFER']),
    amountMinor: z.number().int().positive().max(100_000_000_000_00),
    counterpartAccountId: safeId.optional().or(z.literal('')),
    description: safeShortText(3, 240),
    idempotencyKey: z.string().trim().min(6).max(128).optional(),
  })
  .strict();

const accountApplicationSchema = z
  .object({
    institutionId: safeId.optional(),
    requestedAccountType: z
      .enum([
        'Primary Reserve Account',
        'Settlement Account',
        'Treasury Account',
        'Special Purpose Account',
      ])
      .optional(),
    requestedTitle: safeShortText(3, 120).optional(),
    purposeJustification: safeLongText(3, 500).optional(),
    initialFundingDepositMinor: z.number().int().nonnegative().max(10_000_000_000_00).optional(),
  })
  .strict();

// Payments
const fedwireCreateSchema = z
  .object({
    senderAccountId: safeId,
    receiverAccountId: safeId,
    amountMinor: z.number().int().positive().max(100_000_000_000_00),
    paymentReference: safeShortText(2, 80),
    description: safeShortText(3, 240),
    immediateSettlement: z.boolean().optional(),
    idempotencyKey: z.string().trim().min(6).max(128).optional(),
  })
  .strict();

const achBatchCreateSchema = z
  .object({
    originatingAccountId: safeId,
    receivingAccountId: safeId,
    batchType: z.enum(['ACH_CREDIT', 'ACH_DEBIT']),
    secCode: z.enum(['CCD', 'PPD', 'CTX']).optional(),
    effectiveDate: z.string().trim().min(8).max(20),
    processingWindow: z.enum(['WINDOW_1_0800', 'WINDOW_2_1300', 'WINDOW_3_1700']).optional(),
    autoSettle: z.boolean().optional(),
    entries: z
      .array(
        z.object({
          individualName: safeShortText(2, 100),
          companyIdentification: safeShortText(1, 40).optional(),
          amountMinor: z.number().int().positive().max(10_000_000_000_00),
        })
      )
      .min(1)
      .max(200),
  })
  .strict();

// Monetary Policy & Discount Window & Currency
const monetaryPolicyUpdateSchema = z
  .object({
    federalFundsTargetLowBps: z.number().int().min(0).max(2000),
    federalFundsTargetHighBps: z.number().int().min(0).max(2000),
    effectiveFedFundsRateBps: z.number().int().min(0).max(2000),
    interestOnReserveBalancesBps: z.number().int().min(0).max(2000),
    discountWindowPrimaryRateBps: z.number().int().min(0).max(2000),
    overnightReverseRepoRateBps: z.number().int().min(0).max(2000),
    policyStance: safeShortText(2, 80),
    announcementTitle: safeShortText(5, 180),
    statementSummary: safeLongText(10, 2000),
    decisionType: z.enum(['HIKE', 'CUT', 'HOLD']).optional(),
  })
  .strict();

const discountWindowRequestSchema = z
  .object({
    institutionId: safeId.optional(),
    reserveAccountId: safeId,
    facilityType: z.enum(['PRIMARY_CREDIT', 'SECONDARY_CREDIT', 'SEASONAL_CREDIT']),
    requestedAmountMinor: z.number().int().positive().max(100_000_000_000_00),
    durationDays: z.number().int().min(1).max(90),
    collateralType: safeShortText(3, 80),
    collateralPledgedValueMinor: z.number().int().positive().max(200_000_000_000_00),
  })
  .strict();

const currencyRequestSchema = z
  .object({
    reserveAccountId: safeId,
    requestType: z
      .enum(['DISTRIBUTION_ORDER', 'CURRENCY_RETURN', 'DAMAGED_UNFIT_RETURN'])
      .optional(),
    denominationCode: z.enum(['USD_1', 'USD_5', 'USD_10', 'USD_20', 'USD_50', 'USD_100']).optional(),
    notesCount: z.number().int().positive().max(1_000_000),
    damagedSerialSample: safeShortText(1, 60).nullable().optional(),
  })
  .strict();

// Supervision & Admin
const updateSupervisionCaseSchema = z
  .object({
    status: z.enum(SUPERVISION_CASE_STATUSES).optional(),
    reviewNote: safeLongText(1, 1000).optional(),
    findingsSummary: safeLongText(1, 2000).optional(),
  })
  .strict();

const updateRolePermissionsSchema = z
  .object({
    permissions: z.array(z.enum(Object.values(PERMISSIONS))).max(50),
  })
  .strict();

const createUserSchema = z
  .object({
    email: z.string().trim().email().max(180),
    displayName: safeShortText(2, 100),
    role: z.enum([ROLES.ADMIN, ROLES.STAFF, ROLES.CUSTOMER]).optional(),
    institutionId: safeId.nullable().optional(),
    password: z.string().min(8).max(128).optional(),
  })
  .strict();

const updateEmailTemplateSchema = z
  .object({
    subject: safeShortText(2, 200).optional(),
    headerTitle: safeShortText(2, 160).optional(),
    logoText: safeShortText(2, 80).optional(),
    bodyHtml: safeLongText(1, 10000).optional(),
    footerText: safeShortText(2, 300).optional(),
    category: safeShortText(2, 60).optional(),
  })
  .strict();

// Customer Online Banking Services
const customerDisputeSchema = z
  .object({
    institutionId: safeId.optional(),
    transactionRef: safeShortText(1, 80).optional(),
    amountMinor: z.number().int().nonnegative().max(100_000_000_000_00).optional(),
    reason: safeShortText(2, 140).optional(),
    details: safeLongText(0, 1000).optional(),
  })
  .strict();

const stopPaymentSchema = z
  .object({
    institutionId: safeId.optional(),
    accountNumber: safeShortText(2, 60).optional(),
    payeeName: safeShortText(2, 120).optional(),
    checkOrReference: safeShortText(1, 60).optional(),
    amountMinor: z.number().int().nonnegative().max(100_000_000_000_00).optional(),
    reason: safeLongText(0, 500).optional(),
  })
  .strict();

const travelNoticeSchema = z
  .object({
    institutionId: safeId.optional(),
    destination: safeShortText(2, 120).optional(),
    startDate: z.string().trim().min(8).max(20).optional(),
    endDate: z.string().trim().min(8).max(20).optional(),
    notes: safeLongText(0, 500).optional(),
  })
  .strict();

const customerPreferencesSchema = z
  .object({
    eStatementsEnrolled: z.boolean().optional(),
    mobilePhone: safeShortText(5, 40).optional(),
    passwordUpdated: z.boolean().optional(),
    savingsGoalName: safeShortText(2, 120).optional(),
    savingsGoalTargetMinor: z.number().int().nonnegative().max(100_000_000_000_00).optional(),
    cardFrozenDemo: z.boolean().optional(),
  })
  .strict();

// Category 2: Cards & Rewards
const issueVirtualCardSchema = z
  .object({
    cardType: z.enum(['DEBIT', 'CREDIT']).optional(),
    cardLabel: safeShortText(2, 80).optional(),
    linkedAccountId: safeId.nullable().optional(),
    dailySpendLimitMinor: z.number().int().min(100_00).max(50000_00).optional(),
  })
  .strict();

const updateCardControlsSchema = z
  .object({
    status: z.enum(['Active', 'Locked']).optional(),
    dailySpendLimitMinor: z.number().int().min(100_00).max(50000_00).optional(),
    atmLimitMinor: z.number().int().min(100_00).max(10000_00).optional(),
    allowInternational: z.boolean().optional(),
    allowOnline: z.boolean().optional(),
    allowContactless: z.boolean().optional(),
    newPin: z
      .string()
      .regex(/^\d{4}$/, 'PIN must be exactly 4 digits')
      .optional(),
  })
  .strict();

const replaceCardSchema = z
  .object({
    reason: safeShortText(2, 140).optional(),
    reportLostOrStolen: z.boolean().optional(),
  })
  .strict();

const creditLimitIncreaseSchema = z
  .object({
    requestedLimitMinor: z.number().int().positive().max(250000_00),
    annualIncomeMinor: z.number().int().nonnegative().max(100_000_000_00).optional(),
    reason: safeShortText(2, 200).optional(),
  })
  .strict();

const redeemRewardsSchema = z
  .object({
    pointsToRedeem: z.number().int().min(500).max(1_000_000),
    destinationAccountId: safeId,
    idempotencyKey: z.string().trim().min(6).max(128).optional(),
  })
  .strict();

// Category 3: Transfers Hub
const p2pCreateSchema = z
  .object({
    direction: z.enum(['SEND', 'REQUEST']).optional(),
    fromAccountId: safeId.nullable().optional(),
    // Accept account/routing identifier (preferred) or legacy email for compatibility
    recipientAccountNumber: safeShortText(3, 64).optional(),
    routingNumber: safeShortText(3, 64),
    recipientEmail: z.string().trim().min(3).max(180).optional(),
    recipientName: safeShortText(1, 100).optional(),
    amountMinor: z.number().int().positive().max(1_000_000_00),
    memo: safeShortText(0, 200).optional(),
    idempotencyKey: z.string().trim().min(6).max(128).optional(),
  })
  .strict();

const p2pRespondSchema = z
  .object({
    action: z.enum(['PAY', 'DECLINE']),
    fromAccountId: safeId.optional(),
  })
  .strict();

const savedPayeeSchema = z
  .object({
    name: safeShortText(2, 120),
    category: safeShortText(2, 60).optional(),
    accountEnding: z.string().trim().min(2).max(20).optional(),
    routingRef: safeShortText(2, 40).optional(),
    defaultAccountId: safeId.nullable().optional(),
  })
  .strict();

const scheduledTransferSchema = z
  .object({
    fromAccountId: safeId,
    toLabel: safeShortText(2, 120),
    toAccountId: safeId.nullable().optional(),
    payeeId: safeId.nullable().optional(),
    transferType: z.enum(['BILL_PAY', 'INTERNAL_TRANSFER', 'EXTERNAL_ACH']).optional(),
    amountMinor: z.number().int().positive().max(10_000_000_00),
    frequency: z.enum(['ONE_TIME', 'WEEKLY', 'MONTHLY']).optional(),
    nextRunDate: z.string().trim().min(8).max(20).optional(),
    memo: safeShortText(0, 200).optional(),
  })
  .strict();

const wireTemplateSchema = z
  .object({
    templateName: safeShortText(2, 120),
    receiverAccountId: safeId,
    receiverName: safeShortText(2, 140).optional(),
    defaultAmountMinor: z.number().int().nonnegative().max(100_000_000_000_00).optional(),
    currency: z.enum(['USD', 'EUR', 'GBP', 'CAD', 'JPY', 'AUD', 'CHF']).optional(),
    referenceCode: safeShortText(1, 60).optional(),
    description: safeShortText(0, 200).optional(),
  })
  .strict();

// Loan Pre-Qualification
const loanPrequalSchema = z
  .object({
    loanCategory: z.enum(['PERSONAL', 'AUTO', 'MORTGAGE']).optional(),
    requestedAmountMinor: z.number().int().min(1000_00).max(10_000_000_00),
    downPaymentMinor: z.number().int().nonnegative().max(10_000_000_00).optional(),
    termMonths: z.number().int().min(6).max(360).optional(),
    annualIncomeMinor: z.number().int().min(1000_00).max(100_000_000_00).optional(),
    creditTier: z.enum(['EXCELLENT', 'GOOD', 'FAIR']).optional(),
  })
  .strict();

const applyPrequalSchema = z
  .object({
    reserveAccountId: safeId,
  })
  .strict();

module.exports = {
  safeId,
  loginSchema,
  registerCustomerSchema,
  supportTicketSchema,
  registerInstitutionSchema,
  updateInstitutionStatusSchema,
  addRepresentativeSchema,
  createReserveAccountSchema,
  updateReserveAccountStatusSchema,
  accountOperationSchema,
  accountApplicationSchema,
  fedwireCreateSchema,
  achBatchCreateSchema,
  monetaryPolicyUpdateSchema,
  discountWindowRequestSchema,
  currencyRequestSchema,
  updateSupervisionCaseSchema,
  updateRolePermissionsSchema,
  createUserSchema,
  updateEmailTemplateSchema,
  customerDisputeSchema,
  stopPaymentSchema,
  travelNoticeSchema,
  customerPreferencesSchema,
  issueVirtualCardSchema,
  updateCardControlsSchema,
  replaceCardSchema,
  creditLimitIncreaseSchema,
  redeemRewardsSchema,
  p2pCreateSchema,
  p2pRespondSchema,
  savedPayeeSchema,
  scheduledTransferSchema,
  wireTemplateSchema,
  loanPrequalSchema,
  applyPrequalSchema,
};

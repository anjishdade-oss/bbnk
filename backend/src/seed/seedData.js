// ============================================================================
// CENTRAL RESERVE — DETERMINISTIC SEED DATA GENERATOR
// ============================================================================
// Generates strictly sample, reproducible institutional data:
// - 15 sample participating institutions
// - 20 sample institutional reserve accounts + 1 Central Reserve Master Omnibus
// - 10 staff accounts across all 8 departments
// - 1 super administrator + institutional participant login accounts
// - 105+ balanced double-entry transactions executed through accountingEngine
// - Fedwire simulations, FedACH batches & entries, settlement records
// - Treasury General Account (TGA) & sovereign demo transactions
// - Monetary policy & historical policy meetings
// - 8 Economic indicators & time-series datasets
// - Supervision cases, examinations, risk assessments, corrective actions
// - Discount window lending requests & active/repaid collateralized loans
// - Currency vault denomination inventory & currency distribution/return requests
// - 9 configurable Email templates, notifications, documents & audit records
// ============================================================================

const dayjs = require('dayjs');
const bcrypt = require('bcryptjs');
const { db } = require('../config/firebaseAdmin');
const {
  BRAND,
  COLLECTIONS,
  ROLES,
  DEFAULT_ROLE_PERMISSIONS,
} = require('../config/constants');
const { postDoubleEntryTransaction } = require('../services/accountingEngine');

const FICTIONAL_INSTITUTIONS = [
  {
    id: 'inst_01_meridian',
    name: 'Meridian National Bancorp',
    shortCode: 'MRDN',
    demoRoutingId: 'CR-INST-100101',
    category: 'Commercial Bank',
    status: 'Active',
    verificationStatus: 'Verified',
    tier: 'Tier 1 National',
    charterType: 'Commercial Charter',
    city: 'New York',
    state: 'NY',
    complianceScore: 96,
    riskRating: 'LOW',
  },
  {
    id: 'inst_02_Vanguardia',
    name: 'Atlantic Horizon Trust Bank',
    shortCode: 'AHTB',
    demoRoutingId: 'CR-INST-100102',
    category: 'Commercial Bank',
    status: 'Active',
    verificationStatus: 'Verified',
    tier: 'Tier 1 National',
    charterType: 'Commercial Charter',
    city: 'Boston',
    state: 'MA',
    complianceScore: 94,
    riskRating: 'LOW',
  },
  {
    id: 'inst_03_pacific',
    name: 'Pacific Crest Institutional Bank',
    shortCode: 'PCIB',
    demoRoutingId: 'CR-INST-100103',
    category: 'Commercial Bank',
    status: 'Active',
    verificationStatus: 'Verified',
    tier: 'Tier 1 Regional',
    charterType: 'Commercial Charter',
    city: 'San Francisco',
    state: 'CA',
    complianceScore: 91,
    riskRating: 'MODERATE',
  },
  {
    id: 'inst_04_heartland',
    name: 'Heartland Prairie Federal Credit Union',
    shortCode: 'HPFCU',
    demoRoutingId: 'CR-INST-100104',
    category: 'Credit Union',
    status: 'Active',
    verificationStatus: 'Verified',
    tier: 'Tier 2 Regional',
    charterType: 'Cooperative Credit Charter',
    city: 'Chicago',
    state: 'IL',
    complianceScore: 95,
    riskRating: 'LOW',
  },
  {
    id: 'inst_05_summit',
    name: 'Summit Rockies Savings & Loan',
    shortCode: 'SRSL',
    demoRoutingId: 'CR-INST-100105',
    category: 'Savings Institution',
    status: 'Active',
    verificationStatus: 'Verified',
    tier: 'Tier 2 Thrift',
    charterType: 'Mutual Savings Charter',
    city: 'Denver',
    state: 'CO',
    complianceScore: 88,
    riskRating: 'MODERATE',
  },
  {
    id: 'inst_06_chesapeake',
    name: 'Chesapeake Sovereign Clearing Corp',
    shortCode: 'CSCC',
    demoRoutingId: 'CR-INST-100106',
    category: 'Financial Institution',
    status: 'Active',
    verificationStatus: 'Verified',
    tier: 'Tier 1 Wholesale',
    charterType: 'Clearing Institution',
    city: 'Richmond',
    state: 'VA',
    complianceScore: 97,
    riskRating: 'LOW',
  },
  {
    id: 'inst_07_greatlakes',
    name: 'Great Lakes Mercantile Bank',
    shortCode: 'GLMB',
    demoRoutingId: 'CR-INST-100107',
    category: 'Commercial Bank',
    status: 'Active',
    verificationStatus: 'Verified',
    tier: 'Tier 2 Regional',
    charterType: 'Commercial Charter',
    city: 'Cleveland',
    state: 'OH',
    complianceScore: 89,
    riskRating: 'MODERATE',
  },
  {
    id: 'inst_08_sunbelt',
    name: 'Sunbelt Commerce Depositary',
    shortCode: 'SBCD',
    demoRoutingId: 'CR-INST-100108',
    category: 'Commercial Bank',
    status: 'Active',
    verificationStatus: 'Verified',
    tier: 'Tier 2 Regional',
    charterType: 'Commercial Charter',
    city: 'Atlanta',
    state: 'GA',
    complianceScore: 92,
    riskRating: 'LOW',
  },
  {
    id: 'inst_09_cascadia',
    name: 'Cascadia Cooperative Credit Union',
    shortCode: 'CCCU',
    demoRoutingId: 'CR-INST-100109',
    category: 'Credit Union',
    status: 'Active',
    verificationStatus: 'Verified',
    tier: 'Tier 2 Regional',
    charterType: 'Cooperative Credit Charter',
    city: 'Seattle',
    state: 'WA',
    complianceScore: 93,
    riskRating: 'LOW',
  },
  {
    id: 'inst_10_lonestar',
    name: 'Lone Star Frontier Bancshares',
    shortCode: 'LSFB',
    demoRoutingId: 'CR-INST-100110',
    category: 'Commercial Bank',
    status: 'Active',
    verificationStatus: 'Verified',
    tier: 'Tier 1 Regional',
    charterType: 'Commercial Charter',
    city: 'Dallas',
    state: 'TX',
    complianceScore: 86,
    riskRating: 'MODERATE',
  },
  {
    id: 'inst_11_allegheny',
    name: 'Allegheny Heritage Savings Bank',
    shortCode: 'AHSB',
    demoRoutingId: 'CR-INST-100111',
    category: 'Savings Institution',
    status: 'Restricted',
    verificationStatus: 'Enhanced Supervision Review',
    tier: 'Tier 3 Community',
    charterType: 'Mutual Savings Charter',
    city: 'Pittsburgh',
    state: 'PA',
    complianceScore: 71,
    riskRating: 'ELEVATED',
  },
  {
    id: 'inst_12_bayside',
    name: 'Bayside Maritime Financial Group',
    shortCode: 'BMFG',
    demoRoutingId: 'CR-INST-100112',
    category: 'Financial Institution',
    status: 'Under Review',
    verificationStatus: 'Periodic Compliance Audit',
    tier: 'Tier 2 Specialty',
    charterType: 'Financial Charter',
    city: 'Miami',
    state: 'FL',
    complianceScore: 79,
    riskRating: 'MODERATE',
  },
  {
    id: 'inst_13_northstar',
    name: 'NorthStar Twin Cities Credit Union',
    shortCode: 'NSTC',
    demoRoutingId: 'CR-INST-100113',
    category: 'Credit Union',
    status: 'Approved',
    verificationStatus: 'Verified',
    tier: 'Tier 3 Community',
    charterType: 'Cooperative Credit Charter',
    city: 'Minneapolis',
    state: 'MN',
    complianceScore: 90,
    riskRating: 'LOW',
  },
  {
    id: 'inst_14_desert',
    name: 'Sonoran Desert Commercial Bank',
    shortCode: 'SDCB',
    demoRoutingId: 'CR-INST-100114',
    category: 'Commercial Bank',
    status: 'Pending',
    verificationStatus: 'Initial Application Pending',
    tier: 'Tier 3 Community',
    charterType: 'Commercial Charter',
    city: 'Phoenix',
    state: 'AZ',
    complianceScore: 84,
    riskRating: 'MODERATE',
  },
  {
    id: 'inst_15_treasury',
    name: 'Sovereign Fiscal Treasury Entity',
    shortCode: 'SFTD',
    demoRoutingId: 'CR-INST-900001',
    category: 'Treasury Entity',
    status: 'Active',
    verificationStatus: 'Verified Fiscal Entity',
    tier: 'Sovereign Fiscal Simulator',
    charterType: 'Sovereign Fiscal Account',
    city: 'Washington',
    state: 'DC',
    complianceScore: 100,
    riskRating: 'LOW',
  },
];

async function seedDatabase({ forceReset = false } = {}) {
  const existingUsers = await db.collection(COLLECTIONS.USERS).limit(1).get();
  if (!existingUsers.empty && !forceReset) {
    return { skipped: true, message: 'Database already seeded.' };
  }

  if (typeof db.clearAllCollections === 'function') {
    await db.clearAllCollections();
  }

  const baseTime = dayjs('2026-10-01T09:00:00Z');

  // ==========================================================================
  // 1. SYSTEM SETTINGS & BANK CONFIGURATION
  // ==========================================================================
  await db.collection(COLLECTIONS.BANK_CONFIGURATION).doc('CENTRAL_RESERVE_CONFIG').set({
    id: 'CENTRAL_RESERVE_CONFIG',
    simulatorName: BRAND.NAME,
    simulatorSubtitle: BRAND.SUBTITLE,
    legalDisclaimer: BRAND.DISCLAIMER,
    watermarkText: BRAND.WATERMARK,
    clearingHouseCode: 'CR-SIM-0001',
    baseCurrency: 'USD',
    accountingPrecision: 'INTEGER_MINOR_UNITS_CENTS',
    version: '2.4.0-SIM',
    simulatedLabel: BRAND.BADGE_LABEL,
    updatedAt: new Date().toISOString(),
  });

  await db.collection(COLLECTIONS.SYSTEM_SETTINGS).doc('GLOBAL_SETTINGS').set({
    id: 'GLOBAL_SETTINGS',
    maintenanceMode: false,
    requireOfficerApprovalThresholdMinor: 25000_000_00, // $25,000,000.00 in cents
    fedwireOperatingHours: '00:00 - 23:59 UTC (24x7 Simulator)',
    achAutoSettlementEnabled: true,
    mfaEnforcement: true,
    appCheckEnforcement: false,
    watermarkText: BRAND.WATERMARK,
    rolePermissionsMatrix: DEFAULT_ROLE_PERMISSIONS,
    updatedAt: new Date().toISOString(),
  });

  // ==========================================================================
  // 2. USERS: STRICTLY ADMIN AND CUSTOMER ACCOUNTS ONLY
  // ==========================================================================
  // Pre-hash demo credentials with bcrypt (zero plaintext passwords persisted)
  const adminPasswordHash = bcrypt.hashSync('CentralReserve#2026', 10);
  const customerPasswordHash = bcrypt.hashSync('Customer#2026', 10);

  const usersToCreate = [
    {
      id: 'usr_admin',
      email: 'admin@centralreserve.org',
      passwordHash: adminPasswordHash,
      displayName: 'Eleanor Vance (Admin)',
      role: ROLES.ADMIN,
      portalType: 'ADMIN',
      department: null,
      institutionId: null,
      institutionName: 'CENTRAL RESERVE Administration',
      title: 'System Administrator',
      mfaEnabled: true,
      status: 'ACTIVE',
    },
    // Customer Participant Users
    {
      id: 'usr_customer_01',
      email: 'customer@meridianbank.com',
      passwordHash: customerPasswordHash,
      displayName: 'Jonathan Mercer — Meridian National Bancorp',
      role: ROLES.CUSTOMER,
      portalType: 'CUSTOMER',
      department: null,
      institutionId: 'inst_01_meridian',
      institutionName: 'Meridian National Bancorp',
      title: 'Customer Account Holder',
    },
    {
      id: 'usr_customer_02',
      email: 'customer@atlantichorizon.com',
      passwordHash: customerPasswordHash,
      displayName: 'Evelyn Vance-Hart — Atlantic Horizon Trust',
      role: ROLES.CUSTOMER,
      portalType: 'CUSTOMER',
      department: null,
      institutionId: 'inst_02_Vanguardia',
      institutionName: 'Atlantic Horizon Trust Bank',
      title: 'Customer Account Holder',
    },
    {
      id: 'usr_customer_03',
      email: 'customer@pacificcrest.com',
      passwordHash: customerPasswordHash,
      displayName: 'Kenji Tanaka — Pacific Crest Institutional',
      role: ROLES.CUSTOMER,
      portalType: 'CUSTOMER',
      department: null,
      institutionId: 'inst_03_pacific',
      institutionName: 'Pacific Crest Institutional Bank',
      title: 'Customer Account Holder',
    },
    {
      id: 'usr_customer_04',
      email: 'customer@heartlandcu.com',
      passwordHash: customerPasswordHash,
      displayName: 'Hannah Abbott — Heartland Prairie Credit Union',
      role: ROLES.CUSTOMER,
      portalType: 'CUSTOMER',
      department: null,
      institutionId: 'inst_04_heartland',
      institutionName: 'Heartland Prairie Federal Credit Union',
      title: 'Customer Account Holder',
    },
  ];

  for (const u of usersToCreate) {
    const permissions = DEFAULT_ROLE_PERMISSIONS[u.role] || [];
    await db.collection(COLLECTIONS.USERS).doc(u.id).set({
      id: u.id,
      email: u.email,
      passwordHash: u.passwordHash,
      tokenVersion: 1,
      failedLoginAttempts: 0,
      lockedUntil: null,
      displayName: u.displayName,
      role: u.role,
      portalType: u.portalType,
      department: null,
      institutionId: u.institutionId || null,
      institutionName: u.institutionName || null,
      permissions,
      mfaEnabled: true,
      status: 'ACTIVE',
      simulatedLabel: BRAND.BADGE_LABEL,
      lastLoginAt: new Date().toISOString(),
      createdAt: baseTime.toISOString(),
    });

    await db.collection(COLLECTIONS.USER_PROFILES).doc(`prof_${u.id}`).set({
      id: `prof_${u.id}`,
      userId: u.id,
      email: u.email,
      displayName: u.displayName,
      title: u.title || u.role,
      phone: '+1 (555) 019-2800',
      timezone: 'America/New_York',
      notificationPreferences: { inApp: true, email: true, push: false },
      updatedAt: new Date().toISOString(),
    });
  }

  // ==========================================================================
  // 3. 15 PARTICIPATING INSTITUTIONS & REPRESENTATIVES
  // ==========================================================================
  for (let i = 0; i < FICTIONAL_INSTITUTIONS.length; i++) {
    const inst = FICTIONAL_INSTITUTIONS[i];
    const docData = {
      ...inst,
      registeredAddress: {
        street: `${100 + i * 25} Financial Plaza Suite ${400 + i}`,
        city: inst.city,
        state: inst.state,
        postalCode: `${10001 + i * 310}`,
        country: 'United States',
      },
      contactEmail: `operations@${inst.shortCode.toLowerCase()}.com`,
      contactPhone: `+1 (555) 010-${1100 + i}`,
      assignedRelationshipManagerId: 'usr_staff_04',
      assignedRelationshipManagerName: 'Sophia Alvarez',
      totalReserveBalanceMinor: 0,
      uploadedDocuments: [
        {
          id: `doc_charter_${inst.id}`,
          title: `${inst.name} — Institutional Charter & Board Resolution.pdf`,
          status: 'Verified Document',
          uploadedAt: baseTime.subtract(30, 'day').toISOString(),
        },
      ],
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: baseTime.subtract(90 - i * 3, 'day').toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.INSTITUTIONS).doc(inst.id).set(docData);

    const repId = `rep_${inst.id}_01`;
    await db.collection(COLLECTIONS.INSTITUTION_REPRESENTATIVES).doc(repId).set({
      id: repId,
      institutionId: inst.id,
      institutionName: inst.name,
      fullName: i === 0 ? 'Jonathan Mercer' : `Authorized Signatory ${i + 1} (${inst.shortCode})`,
      title: 'Managing Director, Reserve & Liquidity Management',
      email: `treasury@${inst.shortCode.toLowerCase()}.com`,
      phone: `+1 (555) 014-${2200 + i}`,
      authorizationLevel: 'PRIMARY_SIGNATORY',
      status: 'Active',
      simulatedLabel: BRAND.BADGE_LABEL,
      addedAt: baseTime.subtract(60, 'day').toISOString(),
    });
  }

  // ==========================================================================
  // 4. MASTER CENTRAL BANK OMNIBUS ACCOUNT + 20 INSTITUTIONAL RESERVE ACCOUNTS
  // ==========================================================================
  await db
    .collection(COLLECTIONS.RESERVE_ACCOUNTS)
    .doc(BRAND.MASTER_OMNIBUS_ACCOUNT_ID)
    .set({
      id: BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      accountNumber: 'CR-RSV-0000000001',
      institutionId: 'inst_central_reserve_master',
      institutionName: 'CENTRAL RESERVE — Master Liquidity & Issuance Ledger',
      accountTitle: 'Central Reserve Master Monetary Issuance & Clearing Account',
      accountType: 'Special Purpose Account',
      status: 'Active',
      currency: 'USD',
      balanceMinor: 0,
      availableBalanceMinor: 0,
      pendingBalanceMinor: 0,
      minimumRequiredReserveMinor: 0,
      interestBearing: false,
      simulatedLabel: BRAND.BADGE_LABEL,
      openedAt: baseTime.subtract(365, 'day').toISOString(),
      updatedAt: new Date().toISOString(),
    });

  // 20 Institutional Reserve Accounts across the 15 sample institutions
  const accountDefinitions = [
    // Inst 1: Meridian (2 accounts)
    {
      id: 'acc_01_primary',
      accountNumber: 'CR-RSV-1001010001',
      institutionId: 'inst_01_meridian',
      accountTitle: 'Meridian Master Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 185_000_000_00, // $185,000,000.00
    },
    {
      id: 'acc_01_settlement',
      accountNumber: 'CR-RSV-1001010002',
      institutionId: 'inst_01_meridian',
      accountTitle: 'Meridian Interbank RTGS Settlement Account',
      accountType: 'Settlement Account',
      status: 'Active',
      initialDepositMinor: 64_500_000_00,
    },
    // Inst 2: Atlantic Horizon (2 accounts)
    {
      id: 'acc_02_primary',
      accountNumber: 'CR-RSV-1001020001',
      institutionId: 'inst_02_Vanguardia',
      accountTitle: 'Atlantic Horizon Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 162_000_000_00,
    },
    {
      id: 'acc_02_settlement',
      accountNumber: 'CR-RSV-1001020002',
      institutionId: 'inst_02_Vanguardia',
      accountTitle: 'Atlantic Horizon FedACH Settlement Sub-Account',
      accountType: 'Settlement Account',
      status: 'Active',
      initialDepositMinor: 48_000_000_00,
    },
    // Inst 3: Pacific Crest (2 accounts)
    {
      id: 'acc_03_primary',
      accountNumber: 'CR-RSV-1001030001',
      institutionId: 'inst_03_pacific',
      accountTitle: 'Pacific Crest Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 144_250_000_00,
    },
    {
      id: 'acc_03_special',
      accountNumber: 'CR-RSV-1001030002',
      institutionId: 'inst_03_pacific',
      accountTitle: 'Pacific Crest Collateral Liquidity Buffer Account',
      accountType: 'Special Purpose Account',
      status: 'Active',
      initialDepositMinor: 32_000_000_00,
    },
    // Inst 4: Heartland Credit Union
    {
      id: 'acc_04_primary',
      accountNumber: 'CR-RSV-1001040001',
      institutionId: 'inst_04_heartland',
      accountTitle: 'Heartland Prairie Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 58_750_000_00,
    },
    // Inst 5: Summit Rockies
    {
      id: 'acc_05_primary',
      accountNumber: 'CR-RSV-1001050001',
      institutionId: 'inst_05_summit',
      accountTitle: 'Summit Rockies Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 41_900_000_00,
    },
    // Inst 6: Chesapeake Clearing (2 accounts)
    {
      id: 'acc_06_primary',
      accountNumber: 'CR-RSV-1001060001',
      institutionId: 'inst_06_chesapeake',
      accountTitle: 'Chesapeake Wholesale Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 129_000_000_00,
    },
    {
      id: 'acc_06_settlement',
      accountNumber: 'CR-RSV-1001060002',
      institutionId: 'inst_06_chesapeake',
      accountTitle: 'Chesapeake Net Settlement Clearing Account',
      accountType: 'Settlement Account',
      status: 'Active',
      initialDepositMinor: 53_400_000_00,
    },
    // Inst 7: Great Lakes
    {
      id: 'acc_07_primary',
      accountNumber: 'CR-RSV-1001070001',
      institutionId: 'inst_07_greatlakes',
      accountTitle: 'Great Lakes Mercantile Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 77_300_000_00,
    },
    // Inst 8: Sunbelt
    {
      id: 'acc_08_primary',
      accountNumber: 'CR-RSV-1001080001',
      institutionId: 'inst_08_sunbelt',
      accountTitle: 'Sunbelt Commerce Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 84_600_000_00,
    },
    // Inst 9: Cascadia
    {
      id: 'acc_09_primary',
      accountNumber: 'CR-RSV-1001090001',
      institutionId: 'inst_09_cascadia',
      accountTitle: 'Cascadia Cooperative Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 49_800_000_00,
    },
    // Inst 10: Lone Star (2 accounts)
    {
      id: 'acc_10_primary',
      accountNumber: 'CR-RSV-1001100001',
      institutionId: 'inst_10_lonestar',
      accountTitle: 'Lone Star Frontier Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 112_500_000_00,
    },
    {
      id: 'acc_10_settlement',
      accountNumber: 'CR-RSV-1001100002',
      institutionId: 'inst_10_lonestar',
      accountTitle: 'Lone Star Energy Clearing Settlement Account',
      accountType: 'Settlement Account',
      status: 'Active',
      initialDepositMinor: 36_200_000_00,
    },
    // Inst 11: Allegheny (Restricted)
    {
      id: 'acc_11_primary',
      accountNumber: 'CR-RSV-1001110001',
      institutionId: 'inst_11_allegheny',
      accountTitle: 'Allegheny Heritage Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 24_100_000_00,
    },
    // Inst 12: Bayside
    {
      id: 'acc_12_primary',
      accountNumber: 'CR-RSV-1001120001',
      institutionId: 'inst_12_bayside',
      accountTitle: 'Bayside Maritime Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 38_500_000_00,
    },
    // Inst 13: NorthStar
    {
      id: 'acc_13_primary',
      accountNumber: 'CR-RSV-1001130001',
      institutionId: 'inst_13_northstar',
      accountTitle: 'NorthStar Twin Cities Primary Reserve Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      initialDepositMinor: 29_400_000_00,
    },
    // Inst 14: Sonoran Desert
    {
      id: 'acc_14_primary',
      accountNumber: 'CR-RSV-1001140001',
      institutionId: 'inst_14_desert',
      accountTitle: 'Sonoran Desert Provisional Reserve Account',
      accountType: 'Special Purpose Account',
      status: 'Active',
      initialDepositMinor: 19_500_000_00,
    },
    // Inst 15: Treasury Entity (Account #20)
    {
      id: BRAND.TREASURY_MAIN_ACCOUNT_ID,
      accountNumber: 'CR-RSV-9000010001',
      institutionId: 'inst_15_treasury',
      accountTitle: 'Sovereign Treasury General Account (TGA)',
      accountType: 'Treasury Account',
      status: 'Active',
      initialDepositMinor: 425_000_000_00, // $425,000,000.00
    },
  ];

  // Create the 20 reserve account records with zero balance first, then fund them via Double-Entry Engine!
  for (const def of accountDefinitions) {
    const inst = FICTIONAL_INSTITUTIONS.find((i) => i.id === def.institutionId);
    await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(def.id).set({
      id: def.id,
      accountNumber: def.accountNumber,
      institutionId: def.institutionId,
      institutionName: inst ? inst.name : 'Participating Institution',
      accountTitle: def.accountTitle,
      accountType: def.accountType,
      status: def.status,
      currency: 'USD',
      balanceMinor: 0,
      availableBalanceMinor: 0,
      pendingBalanceMinor: 0,
      minimumRequiredReserveMinor: 10_000_000_00,
      interestBearing: def.accountType !== 'Treasury Account',
      simulatedLabel: BRAND.BADGE_LABEL,
      openedAt: baseTime.subtract(75, 'day').toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  // ==========================================================================
  // 5. EXECUTE 105+ BALANCED DOUBLE-ENTRY TRANSACTIONS
  // ==========================================================================
  // Step 5A: 20 Initial Reserve Funding Transactions (Transactions #1 to #20)
  for (let i = 0; i < accountDefinitions.length; i++) {
    const def = accountDefinitions[i];
    const txTime = baseTime.subtract(45, 'day').add(i * 2, 'hour').toISOString();
    await postDoubleEntryTransaction({
      idempotencyKey: `seed_opening_funding_${def.id}`,
      transactionType: 'RESERVE_CREDIT',
      sourceAccountId: BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      destinationAccountId: def.id,
      amountMinor: def.initialDepositMinor,
      description: `Opening Reserve Liquidity Allocation for ${def.accountTitle}`,
      initiatedByUserId: 'usr_super_admin',
      approvedByUserId: 'usr_super_admin',
      allowCentralBankOverdraft: true,
      customTimestamp: txTime,
    });
  }

  // Step 5B: 55 Interbank Fedwire RTGS Transfers (Transactions #21 to #75)
  const activeParticipantAccounts = accountDefinitions.filter(
    (a) => a.id !== BRAND.TREASURY_MAIN_ACCOUNT_ID
  );

  for (let w = 0; w < 55; w++) {
    const senderIdx = w % activeParticipantAccounts.length;
    const receiverIdx = (w * 3 + 2) % activeParticipantAccounts.length;
    const src = activeParticipantAccounts[senderIdx];
    const dst =
      senderIdx === receiverIdx
        ? activeParticipantAccounts[(receiverIdx + 1) % activeParticipantAccounts.length]
        : activeParticipantAccounts[receiverIdx];

    const srcInst = FICTIONAL_INSTITUTIONS.find((i) => i.id === src.institutionId);
    const dstInst = FICTIONAL_INSTITUTIONS.find((i) => i.id === dst.institutionId);

    const amountDollars = 750_000 + ((w * 425_000) % 6_500_000);
    const amountMinor = amountDollars * 100;
    const txDate = dayjs('2026-11-12T10:00:00Z')
      .add(Math.floor(w / 4), 'day')
      .add((w % 8) * 45, 'minute')
      .toISOString();
    const dateTag = dayjs(txDate).format('YYYYMMDD');

    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: `seed_fedwire_rtgs_${w + 1}`,
      transactionType: 'FEDWIRE_TRANSFER',
      sourceAccountId: src.id,
      destinationAccountId: dst.id,
      amountMinor,
      description: `Fedwire Funds RTGS Settlement #${w + 1}: Interbank Liquidity & Correspondent Clearing`,
      initiatedByUserId: 'usr_staff_02',
      approvedByUserId: 'usr_staff_01',
      customTimestamp: txDate,
    });

    const wireId = `fw_sim_${1000 + w}`;
    const imad = `CR-FW-${dateTag}-${String(100000 + w)}`;
    await db.collection(COLLECTIONS.FEDWIRE_SIMULATIONS).doc(wireId).set({
      id: wireId,
      imadReference: imad,
      omadReference: `CR-OMAD-${dateTag}-${String(200000 + w)}`,
      transactionId: txRes.transaction.id,
      referenceNumber: txRes.transaction.referenceNumber,
      senderInstitutionId: src.institutionId,
      senderInstitutionName: srcInst.name,
      senderAccountId: src.id,
      senderAccountNumber: src.accountNumber,
      receiverInstitutionId: dst.institutionId,
      receiverInstitutionName: dstInst.name,
      receiverAccountId: dst.id,
      receiverAccountNumber: dst.accountNumber,
      amountMinor,
      paymentReference: `FW-CORR-${202600 + w}`,
      description: `Interbank Wholesale Settlement — ${srcInst.shortCode} to ${dstInst.shortCode}`,
      status: 'Settled',
      initiatedByUserId: 'usr_staff_02',
      processedByUserId: 'usr_staff_01',
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: txDate,
      settledAt: txDate,
    });

    const stlId = `stl_fw_${1000 + w}`;
    await db.collection(COLLECTIONS.SETTLEMENT_RECORDS).doc(stlId).set({
      id: stlId,
      settlementId: `CR-STL-${dateTag}-${1000 + w}`,
      settlementDate: txDate.slice(0, 10),
      windowCode: 'RTGS_CONTINUOUS',
      channel: 'FEDWIRE',
      transactionId: txRes.transaction.id,
      grossVolumeMinor: amountMinor,
      netPositionMinor: amountMinor,
      status: 'SETTLED',
      participantCount: 2,
      finalizedByUserId: 'usr_staff_02',
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: txDate,
    });
  }

  // Add 3 Pending/Queued Fedwire transfers for Staff Queue interactive testing
  for (let p = 0; p < 3; p++) {
    const src = activeParticipantAccounts[p];
    const dst = activeParticipantAccounts[p + 3];
    const srcInst = FICTIONAL_INSTITUTIONS.find((i) => i.id === src.institutionId);
    const dstInst = FICTIONAL_INSTITUTIONS.find((i) => i.id === dst.institutionId);
    const wireId = `fw_sim_pending_${p + 1}`;
    const nowStr = dayjs('2026-11-27T08:30:00Z').add(p * 20, 'minute').toISOString();
    await db.collection(COLLECTIONS.FEDWIRE_SIMULATIONS).doc(wireId).set({
      id: wireId,
      imadReference: `CR-FW-20261127-99010${p}`,
      omadReference: `CR-OMAD-20261127-99010${p}`,
      transactionId: null,
      senderInstitutionId: src.institutionId,
      senderInstitutionName: srcInst.name,
      senderAccountId: src.id,
      senderAccountNumber: src.accountNumber,
      receiverInstitutionId: dst.institutionId,
      receiverInstitutionName: dstInst.name,
      receiverAccountId: dst.id,
      receiverAccountNumber: dst.accountNumber,
      amountMinor: (18_500_000 + p * 9_250_000) * 100,
      paymentReference: `FW-QUEUE-90${p + 1}`,
      description: `High-Value RTGS Wire Queued for Payment Officer Release (${srcInst.shortCode} -> ${dstInst.shortCode})`,
      status: p === 0 ? 'Pending' : 'Processing',
      initiatedByUserId: 'usr_inst_01',
      processedByUserId: null,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowStr,
      settledAt: null,
    });
  }

  // Step 5C: 15 FedACH Batch Settlements (Transactions #76 to #90)
  const windows = ['WINDOW_1_0800', 'WINDOW_2_1300', 'WINDOW_3_1700'];
  for (let b = 0; b < 15; b++) {
    const origIdx = b % 8;
    const recvIdx = (origIdx + 3 + (b % 5)) % activeParticipantAccounts.length;
    const origAcc = activeParticipantAccounts[origIdx];
    const recvAcc =
      origIdx === recvIdx
        ? activeParticipantAccounts[(recvIdx + 1) % activeParticipantAccounts.length]
        : activeParticipantAccounts[recvIdx];
    const origInst = FICTIONAL_INSTITUTIONS.find((i) => i.id === origAcc.institutionId);
    const recvInst = FICTIONAL_INSTITUTIONS.find((i) => i.id === recvAcc.institutionId);
    const batchType = b % 2 === 0 ? 'ACH_CREDIT' : 'ACH_DEBIT';
    const entryAmountMinor = (320_000 + b * 45_000) * 100;
    const entriesCount = 3;
    const totalBatchMinor = entryAmountMinor * entriesCount;
    const batchDate = dayjs('2026-11-15T13:00:00Z').add(Math.floor(b / 2), 'day').toISOString();

    const debitAccId = batchType === 'ACH_CREDIT' ? origAcc.id : recvAcc.id;
    const creditAccId = batchType === 'ACH_CREDIT' ? recvAcc.id : origAcc.id;

    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: `seed_ach_batch_${b + 1}`,
      transactionType: 'ACH_BATCH_SETTLEMENT',
      sourceAccountId: debitAccId,
      destinationAccountId: creditAccId,
      amountMinor: totalBatchMinor,
      description: `FedACH Batch Settlement CR-ACH-BATCH-${500100 + b} (${batchType})`,
      initiatedByUserId: 'usr_staff_03',
      approvedByUserId: 'usr_staff_03',
      customTimestamp: batchDate,
    });

    const batchId = `ach_batch_${100 + b}`;
    const batchNumber = `CR-ACH-BATCH-${500100 + b}`;
    await db.collection(COLLECTIONS.ACH_BATCHES).doc(batchId).set({
      id: batchId,
      batchNumber,
      originatingInstitutionId: origInst.id,
      originatingInstitutionName: origInst.name,
      originatingAccountId: origAcc.id,
      originatingAccountNumber: origAcc.accountNumber,
      receivingInstitutionId: recvInst.id,
      receivingInstitutionName: recvInst.name,
      receivingAccountId: recvAcc.id,
      receivingAccountNumber: recvAcc.accountNumber,
      secCode: b % 3 === 0 ? 'CCD' : 'PPD',
      batchType,
      effectiveDate: batchDate.slice(0, 10),
      processingWindow: windows[b % 3],
      totalEntriesCount: entriesCount,
      totalCreditMinor: batchType === 'ACH_CREDIT' ? totalBatchMinor : 0,
      totalDebitMinor: batchType === 'ACH_DEBIT' ? totalBatchMinor : 0,
      totalAmountMinor: totalBatchMinor,
      returnedEntriesCount: 0,
      status: 'Settled',
      transactionId: txRes.transaction.id,
      referenceNumber: txRes.transaction.referenceNumber,
      reconciliationStatus: 'RECONCILED',
      createdByUserId: 'usr_staff_03',
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: batchDate,
      settledAt: batchDate,
    });

    for (let e = 0; e < entriesCount; e++) {
      const entryId = `ach_ent_${b}_${e}`;
      await db.collection(COLLECTIONS.ACH_ENTRIES).doc(entryId).set({
        id: entryId,
        batchId,
        batchNumber,
        traceNumber: `CR-ACH-TRC-${800000 + b * 10 + e}`,
        originatingInstitutionId: origInst.id,
        originatingAccountId: origAcc.id,
        receivingInstitutionId: recvInst.id,
        receivingInstitutionName: recvInst.name,
        receivingAccountId: recvAcc.id,
        receivingAccountNumber: recvAcc.accountNumber,
        entryType: batchType === 'ACH_CREDIT' ? 'CREDIT' : 'DEBIT',
        amountMinor: entryAmountMinor,
        individualName: `Corporate Counterparty #${b * 10 + e + 1}`,
        companyIdentification: `SIM-CORP-${1000 + b}`,
        status: 'Settled',
        returnCode: null,
        returnReason: null,
        simulatedLabel: BRAND.BADGE_LABEL,
        createdAt: batchDate,
      });
    }
  }

  // Step 5D: 10 Treasury Fiscal Operations (Transactions #91 to #100)
  for (let t = 0; t < 10; t++) {
    const bankAcc = activeParticipantAccounts[t % 10];
    const bankInst = FICTIONAL_INSTITUTIONS.find((i) => i.id === bankAcc.institutionId);
    const isDisbursement = t % 2 === 0;
    const amountMinor = (4_200_000 + t * 850_000) * 100;
    const txTime = dayjs('2026-11-18T15:00:00Z').add(t, 'day').toISOString();

    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: `seed_treasury_op_${t + 1}`,
      transactionType: isDisbursement ? 'TREASURY_DISBURSEMENT' : 'TREASURY_DEPOSIT',
      sourceAccountId: isDisbursement ? BRAND.TREASURY_MAIN_ACCOUNT_ID : bankAcc.id,
      destinationAccountId: isDisbursement ? bankAcc.id : BRAND.TREASURY_MAIN_ACCOUNT_ID,
      amountMinor,
      description: isDisbursement
        ? `Treasury Fiscal Disbursement to ${bankInst.name}`
        : `Sovereign Tax & Auction Settlement Receipt from ${bankInst.name}`,
      initiatedByUserId: 'usr_staff_08',
      approvedByUserId: 'usr_staff_08',
      customTimestamp: txTime,
    });

    const trsId = `trs_tx_${100 + t}`;
    await db.collection(COLLECTIONS.TREASURY_TRANSACTIONS).doc(trsId).set({
      id: trsId,
      referenceNumber: `CR-TRS-202611-${1000 + t}`,
      treasuryAccountId: BRAND.TREASURY_MAIN_ACCOUNT_ID,
      counterpartyInstitutionId: bankInst.id,
      counterpartyInstitutionName: bankInst.name,
      counterpartyAccountId: bankAcc.id,
      counterpartyAccountNumber: bankAcc.accountNumber,
      operationType: isDisbursement ? 'GOVERNMENT_PAYMENT' : 'TREASURY_DEPOSIT',
      amountMinor,
      fiscalCategory: isDisbursement
        ? 'Federal Infrastructure & Grant Settlement'
        : 'Treasury Auction & Depositary Tax Remittance',
      description: txRes.transaction.description,
      transactionId: txRes.transaction.id,
      journalEntryId: txRes.journalEntry.id,
      status: 'Settled',
      createdByUserId: 'usr_staff_08',
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: txTime,
    });
  }

  // Step 5E: 5 Discount Window Loan Disbursements (Transactions #101 to #105)
  for (let l = 0; l < 5; l++) {
    const borrowerAcc = activeParticipantAccounts[l + 2];
    const borrowerInst = FICTIONAL_INSTITUTIONS.find((i) => i.id === borrowerAcc.institutionId);
    const principalMinor = (12_000_000 + l * 4_500_000) * 100;
    const rateBps = 550; // 5.50%
    const durationDays = 14 + l * 7;
    const txTime = dayjs('2026-11-20T14:00:00Z').add(l, 'day').toISOString();

    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: `seed_dw_loan_${l + 1}`,
      transactionType: 'DISCOUNT_WINDOW_DISBURSEMENT',
      sourceAccountId: BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      destinationAccountId: borrowerAcc.id,
      amountMinor: principalMinor,
      description: `Discount Window Primary Credit Disbursement to ${borrowerInst.name}`,
      initiatedByUserId: 'usr_staff_07',
      approvedByUserId: 'usr_staff_07',
      allowCentralBankOverdraft: true,
      customTimestamp: txTime,
    });

    const reqId = `dwr_seed_${100 + l}`;
    const loanId = `dwl_seed_${100 + l}`;
    const accruedInterestMinor = Math.round((principalMinor * (rateBps / 10000) * 7) / 360);

    await db.collection(COLLECTIONS.DISCOUNT_WINDOW_REQUESTS).doc(reqId).set({
      id: reqId,
      requestNumber: `CR-DWR-202611-${200 + l}`,
      institutionId: borrowerInst.id,
      institutionName: borrowerInst.name,
      reserveAccountId: borrowerAcc.id,
      reserveAccountNumber: borrowerAcc.accountNumber,
      facilityType: l === 4 ? 'SECONDARY_CREDIT' : 'PRIMARY_CREDIT',
      requestedAmountMinor: principalMinor,
      quotedInterestRateBps: rateBps,
      durationDays,
      collateralType:
        l % 2 === 0 ? 'US_TREASURY_SECURITIES_SIM' : 'AGENCY_MBS_COLLATERAL_POOL_SIM',
      collateralPledgedValueMinor: Math.round(principalMinor * 1.15),
      haircutBps: 500,
      status: 'Disbursed',
      reviewedByStaffId: 'usr_staff_07',
      reviewNotes: 'Collateral margin verified in simulator. Approved for immediate disbursement.',
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: txTime,
    });

    await db.collection(COLLECTIONS.DISCOUNT_WINDOW_LOANS).doc(loanId).set({
      id: loanId,
      loanNumber: `CR-DWL-202611-${300 + l}`,
      requestId: reqId,
      institutionId: borrowerInst.id,
      institutionName: borrowerInst.name,
      reserveAccountId: borrowerAcc.id,
      reserveAccountNumber: borrowerAcc.accountNumber,
      facilityType: l === 4 ? 'SECONDARY_CREDIT' : 'PRIMARY_CREDIT',
      principalAmountMinor: principalMinor,
      accruedInterestMinor,
      outstandingBalanceMinor: principalMinor + accruedInterestMinor,
      interestRateBps: rateBps,
      durationDays,
      collateralType:
        l % 2 === 0 ? 'US_TREASURY_SECURITIES_SIM' : 'AGENCY_MBS_COLLATERAL_POOL_SIM',
      collateralValueMinor: Math.round(principalMinor * 1.15),
      disbursedTransactionId: txRes.transaction.id,
      repaymentTransactionIds: [],
      status: 'Active',
      simulatedLabel: BRAND.BADGE_LABEL,
      disbursedAt: txTime,
      maturityDate: dayjs(txTime).add(durationDays, 'day').format('YYYY-MM-DD'),
      repaidAt: null,
    });
  }

  // Add 1 Pending Discount Window Request for Staff Underwriting Queue
  await db.collection(COLLECTIONS.DISCOUNT_WINDOW_REQUESTS).doc('dwr_seed_pending_01').set({
    id: 'dwr_seed_pending_01',
    requestNumber: 'CR-DWR-202611-299',
    institutionId: 'inst_01_meridian',
    institutionName: 'Meridian National Bancorp',
    reserveAccountId: 'acc_01_primary',
    reserveAccountNumber: 'CR-RSV-1001010001',
    facilityType: 'PRIMARY_CREDIT',
    requestedAmountMinor: 15_000_000_00,
    quotedInterestRateBps: 550,
    durationDays: 14,
    collateralType: 'US_TREASURY_SECURITIES_SIM',
    collateralPledgedValueMinor: 18_000_000_00,
    haircutBps: 400,
    status: 'Pending Review',
    reviewedByStaffId: null,
    reviewNotes: 'Awaiting Financial Stability & Discount Window Officer underwriting approval.',
    simulatedLabel: BRAND.BADGE_LABEL,
    createdAt: '2026-11-27T07:45:00Z',
  });

  // Sync Treasury Account summary record with current calculated reserve account balance
  const tgaReserveDoc = await db
    .collection(COLLECTIONS.RESERVE_ACCOUNTS)
    .doc(BRAND.TREASURY_MAIN_ACCOUNT_ID)
    .get();
  const tgaBalanceMinor = tgaReserveDoc.exists ? tgaReserveDoc.data().balanceMinor : 425_000_000_00;

  await db.collection(COLLECTIONS.TREASURY_ACCOUNTS).doc(BRAND.TREASURY_MAIN_ACCOUNT_ID).set({
    id: BRAND.TREASURY_MAIN_ACCOUNT_ID,
    accountId: BRAND.TREASURY_MAIN_ACCOUNT_ID,
    accountNumber: 'CR-RSV-9000010001',
    institutionId: 'inst_15_treasury',
    title: 'Sovereign Treasury General Account (TGA)',
    entityName: 'Sovereign Fiscal Treasury Entity',
    balanceMinor: tgaBalanceMinor,
    availableBalanceMinor: tgaBalanceMinor,
    dailyInflowMinor: 42_500_000_00,
    dailyOutflowMinor: 38_100_000_00,
    targetBalanceMinor: 450_000_000_00,
    status: 'Active',
    simulatedLabel: BRAND.BADGE_LABEL,
    updatedAt: new Date().toISOString(),
  });

  // ==========================================================================
  // 6. MONETARY POLICY & HISTORICAL RATE RECORDS
  // ==========================================================================
  await db.collection(COLLECTIONS.MONETARY_POLICY).doc('CURRENT_POLICY').set({
    id: 'CURRENT_POLICY',
    federalFundsTargetLowBps: 450,
    federalFundsTargetHighBps: 475,
    effectiveFedFundsRateBps: 458,
    interestOnReserveBalancesBps: 465,
    discountWindowPrimaryRateBps: 475,
    overnightReverseRepoRateBps: 455,
    reserveRequirementRatioBps: 0,
    policyStance: 'MODERATELY_RESTRICTIVE',
    effectiveDate: '2026-11-07',
    announcementTitle:
      'CENTRAL RESERVE Policy Committee Maintains Reserve Rate Framework at 4.50%–4.75%',
    statementSummary:
      'In this educational policy decision, the Central Reserve Monetary Policy Committee calibrated the target range at 4.50% to 4.75% to foster price stability and sustainable maximum employment across the economy.',
    lastUpdatedByUserId: 'usr_staff_05',
    simulatedLabel: BRAND.BADGE_LABEL,
    updatedAt: '2026-11-07T19:00:00Z',
  });

  const historicalMeetings = [
    {
      id: 'pol_2025_03',
      effectiveDate: '2025-03-19',
      meetingCode: 'CR-MPC-2025-Q1',
      low: 525,
      high: 550,
      effr: 533,
      iorb: 540,
      dw: 550,
      rrp: 530,
      decisionType: 'HOLD',
      changeBps: 0,
      statementText: 'Maintained restrictive stance amid elevated inflation readings.',
    },
    {
      id: 'pol_2025_06',
      effectiveDate: '2025-06-18',
      meetingCode: 'CR-MPC-2025-Q2',
      low: 500,
      high: 525,
      effr: 512,
      iorb: 515,
      dw: 525,
      rrp: 505,
      decisionType: 'CUT',
      changeBps: -25,
      statementText: 'Initial 25 bps policy recalibration as core inflation moderated.',
    },
    {
      id: 'pol_2025_09',
      effectiveDate: '2025-09-17',
      meetingCode: 'CR-MPC-2025-Q3',
      low: 475,
      high: 500,
      effr: 483,
      iorb: 490,
      dw: 500,
      rrp: 480,
      decisionType: 'CUT',
      changeBps: -25,
      statementText: 'Continued gradual normalization of reserve remuneration rates.',
    },
    {
      id: 'pol_2025_12',
      effectiveDate: '2025-12-16',
      meetingCode: 'CR-MPC-2025-Q4',
      low: 475,
      high: 500,
      effr: 483,
      iorb: 490,
      dw: 500,
      rrp: 480,
      decisionType: 'HOLD',
      changeBps: 0,
      statementText: 'Paused rate adjustments to assess interbank liquidity transmission.',
    },
    {
      id: 'pol_2026_05',
      effectiveDate: '2026-05-06',
      meetingCode: 'CR-MPC-2026-H1',
      low: 450,
      high: 475,
      effr: 458,
      iorb: 465,
      dw: 475,
      rrp: 455,
      decisionType: 'CUT',
      changeBps: -25,
      statementText: 'Reduced target range by 25 bps to 4.50%–4.75%.',
    },
    {
      id: 'pol_2026_11',
      effectiveDate: '2026-11-07',
      meetingCode: 'CR-MPC-2026-H2',
      low: 450,
      high: 475,
      effr: 458,
      iorb: 465,
      dw: 475,
      rrp: 455,
      decisionType: 'HOLD',
      changeBps: 0,
      statementText: 'Held policy range steady at 4.50%–4.75% with balanced risk outlook.',
    },
  ];

  for (const m of historicalMeetings) {
    await db.collection(COLLECTIONS.POLICY_HISTORY).doc(m.id).set({
      id: m.id,
      effectiveDate: m.effectiveDate,
      meetingCode: m.meetingCode,
      federalFundsTargetLowBps: m.low,
      federalFundsTargetHighBps: m.high,
      effectiveFedFundsRateBps: m.effr,
      interestOnReserveBalancesBps: m.iorb,
      discountWindowPrimaryRateBps: m.dw,
      overnightReverseRepoRateBps: m.rrp,
      decisionType: m.decisionType,
      changeBps: m.changeBps,
      statementText: m.statementText,
      voteSplit: '12-0 (Unanimous Simulator Consensus)',
      approvedByUserId: 'usr_staff_05',
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: `${m.effectiveDate}T18:00:00Z`,
    });
  }

  // ==========================================================================
  // 7. ECONOMIC INDICATORS & HISTORICAL TIME-SERIES DATA
  // ==========================================================================
  const indicators = [
    {
      id: 'ind_cpi_yoy',
      code: 'CPI_YOY',
      name: 'Consumer Price Index (Headline Inflation YoY)',
      category: 'Prices & Inflation',
      unit: '%',
      currentValue: 2.4,
      previousValue: 2.6,
      targetValue: 2.0,
      frequency: 'Monthly',
    },
    {
      id: 'ind_core_pce',
      code: 'CORE_PCE',
      name: 'Core PCE Price Index (YoY)',
      category: 'Prices & Inflation',
      unit: '%',
      currentValue: 2.3,
      previousValue: 2.5,
      targetValue: 2.0,
      frequency: 'Monthly',
    },
    {
      id: 'ind_unemployment',
      code: 'UNEMPLOYMENT_RATE',
      name: 'Civilian Unemployment Rate (U-3)',
      category: 'Labor Market',
      unit: '%',
      currentValue: 4.1,
      previousValue: 4.0,
      targetValue: 4.2,
      frequency: 'Monthly',
    },
    {
      id: 'ind_employment_growth',
      code: 'EMPLOYMENT_GROWTH',
      name: 'Monthly Nonfarm Employment Growth',
      category: 'Labor Market',
      unit: 'Thousands',
      currentValue: 184,
      previousValue: 172,
      targetValue: 150,
      frequency: 'Monthly',
    },
    {
      id: 'ind_gdp_growth',
      code: 'GDP_GROWTH_QOQ',
      name: 'Real GDP Annualized Growth Rate',
      category: 'Output & Growth',
      unit: '%',
      currentValue: 2.7,
      previousValue: 2.5,
      targetValue: 2.2,
      frequency: 'Quarterly',
    },
    {
      id: 'ind_ind_prod',
      code: 'INDUSTRIAL_PRODUCTION',
      name: 'Industrial Production Index',
      category: 'Output & Growth',
      unit: 'Index',
      currentValue: 103.6,
      previousValue: 103.1,
      targetValue: 102.5,
      frequency: 'Monthly',
    },
    {
      id: 'ind_policy_effr',
      code: 'POLICY_EFFR',
      name: 'Effective Policy Interest Rate',
      category: 'Interest Rates & Yields',
      unit: '%',
      currentValue: 4.58,
      previousValue: 4.83,
      targetValue: 4.5,
      frequency: 'Monthly',
    },
    {
      id: 'ind_treasury_10y',
      code: 'TREASURY_10Y_YIELD',
      name: '10-Year Sovereign Treasury Benchmark Yield',
      category: 'Interest Rates & Yields',
      unit: '%',
      currentValue: 4.22,
      previousValue: 4.35,
      targetValue: 4.1,
      frequency: 'Monthly',
    },
  ];

  for (const ind of indicators) {
    await db.collection(COLLECTIONS.ECONOMIC_INDICATORS).doc(ind.id).set({
      ...ind,
      dataSourceLabel: 'System Data Series',
      simulatedLabel: BRAND.BADGE_LABEL,
      updatedAt: new Date().toISOString(),
    });
  }

  const timeSeriesPeriods = [
    {
      period: '2025-Q1',
      dateISO: '2025-03-31',
      CPI_YOY: 3.3,
      CORE_PCE: 3.1,
      UNEMPLOYMENT_RATE: 3.8,
      EMPLOYMENT_GROWTH: 225,
      GDP_GROWTH_QOQ: 2.9,
      INDUSTRIAL_PRODUCTION: 101.8,
      POLICY_EFFR: 5.33,
      TREASURY_10Y_YIELD: 4.48,
    },
    {
      period: '2025-Q2',
      dateISO: '2025-06-30',
      CPI_YOY: 3.0,
      CORE_PCE: 2.8,
      UNEMPLOYMENT_RATE: 3.9,
      EMPLOYMENT_GROWTH: 205,
      GDP_GROWTH_QOQ: 2.8,
      INDUSTRIAL_PRODUCTION: 102.2,
      POLICY_EFFR: 5.12,
      TREASURY_10Y_YIELD: 4.39,
    },
    {
      period: '2025-Q3',
      dateISO: '2025-09-30',
      CPI_YOY: 2.8,
      CORE_PCE: 2.7,
      UNEMPLOYMENT_RATE: 4.0,
      EMPLOYMENT_GROWTH: 192,
      GDP_GROWTH_QOQ: 2.6,
      INDUSTRIAL_PRODUCTION: 102.7,
      POLICY_EFFR: 4.83,
      TREASURY_10Y_YIELD: 4.31,
    },
    {
      period: '2025-Q4',
      dateISO: '2025-12-31',
      CPI_YOY: 2.7,
      CORE_PCE: 2.6,
      UNEMPLOYMENT_RATE: 4.0,
      EMPLOYMENT_GROWTH: 185,
      GDP_GROWTH_QOQ: 2.5,
      INDUSTRIAL_PRODUCTION: 103.0,
      POLICY_EFFR: 4.83,
      TREASURY_10Y_YIELD: 4.35,
    },
    {
      period: '2026-Q1',
      dateISO: '2026-03-31',
      CPI_YOY: 2.6,
      CORE_PCE: 2.5,
      UNEMPLOYMENT_RATE: 4.0,
      EMPLOYMENT_GROWTH: 178,
      GDP_GROWTH_QOQ: 2.5,
      INDUSTRIAL_PRODUCTION: 103.1,
      POLICY_EFFR: 4.75,
      TREASURY_10Y_YIELD: 4.29,
    },
    {
      period: '2026-Q2',
      dateISO: '2026-06-30',
      CPI_YOY: 2.5,
      CORE_PCE: 2.4,
      UNEMPLOYMENT_RATE: 4.1,
      EMPLOYMENT_GROWTH: 172,
      GDP_GROWTH_QOQ: 2.6,
      INDUSTRIAL_PRODUCTION: 103.3,
      POLICY_EFFR: 4.58,
      TREASURY_10Y_YIELD: 4.25,
    },
    {
      period: '2026-Q3',
      dateISO: '2026-09-30',
      CPI_YOY: 2.4,
      CORE_PCE: 2.3,
      UNEMPLOYMENT_RATE: 4.1,
      EMPLOYMENT_GROWTH: 184,
      GDP_GROWTH_QOQ: 2.7,
      INDUSTRIAL_PRODUCTION: 103.6,
      POLICY_EFFR: 4.58,
      TREASURY_10Y_YIELD: 4.22,
    },
  ];

  for (const row of timeSeriesPeriods) {
    for (const ind of indicators) {
      const docId = `edata_${row.period}_${ind.code}`;
      await db.collection(COLLECTIONS.ECONOMIC_DATA).doc(docId).set({
        id: docId,
        indicatorCode: ind.code,
        indicatorName: ind.name,
        period: row.period,
        dateISO: row.dateISO,
        frequency: ind.frequency,
        value: row[ind.code],
        benchmarkValue: ind.targetValue,
        dataClassification: 'OFFICIAL_DATA',
        notes: 'Sample macroeconomic simulator observation',
        simulatedLabel: BRAND.BADGE_LABEL,
        createdAt: `${row.dateISO}T12:00:00Z`,
      });
    }
  }

  // ==========================================================================
  // 8. BANKING SUPERVISION: CASES, EXAMINATIONS, RISK ASSESSMENTS & ACTIONS
  // ==========================================================================
  const supervisionSeeds = [
    {
      id: 'sup_case_01',
      caseNumber: 'CR-SUP-2026-101',
      institutionId: 'inst_11_allegheny',
      institutionName: 'Allegheny Heritage Savings Bank',
      title: 'Intraday Liquidity Buffer & LCR Threshold Variance Review',
      riskCategory: 'Liquidity Risk',
      severity: 'HIGH',
      status: 'Action Required',
      findingsSummary:
        'stress test indicated intraday reserve coverage fell below 110% internal target during peak afternoon clearing window.',
    },
    {
      id: 'sup_case_02',
      caseNumber: 'CR-SUP-2026-102',
      institutionId: 'inst_03_pacific',
      institutionName: 'Pacific Crest Institutional Bank',
      title: 'Commercial Real Estate Concentration Stress Assessment',
      riskCategory: 'Credit Risk',
      severity: 'MODERATE',
      status: 'Under Review',
      findingsSummary:
        'Periodic credit portfolio simulation reviewing commercial office exposure hedging and allowance adequacy.',
    },
    {
      id: 'sup_case_03',
      caseNumber: 'CR-SUP-2026-103',
      institutionId: 'inst_12_bayside',
      institutionName: 'Bayside Maritime Financial Group',
      title: 'Cross-Border Correspondent Wire Monitoring Calibration',
      riskCategory: 'Compliance Risk',
      severity: 'HIGH',
      status: 'Escalated',
      findingsSummary:
        'automated wire screening threshold audit requires enhanced secondary compliance sign-off.',
    },
    {
      id: 'sup_case_04',
      caseNumber: 'CR-SUP-2026-104',
      institutionId: 'inst_01_meridian',
      institutionName: 'Meridian National Bancorp',
      title: 'Annual ISO-20022 & RTGS Cyber Resilience Drill',
      riskCategory: 'Cybersecurity Risk',
      severity: 'LOW',
      status: 'Resolved',
      findingsSummary:
        'Institution passed failover and dual-key HSM payment authentication verification with zero exceptions.',
    },
    {
      id: 'sup_case_05',
      caseNumber: 'CR-SUP-2026-105',
      institutionId: 'inst_10_lonestar',
      institutionName: 'Lone Star Frontier Bancshares',
      title: 'Interest Rate Basis Risk & AFS Securities Duration Review',
      riskCategory: 'Market Risk',
      severity: 'MODERATE',
      status: 'Open',
      findingsSummary:
        'Evaluating unrealized duration sensitivity across available-for-sale sovereign bond portfolio.',
    },
    {
      id: 'sup_case_06',
      caseNumber: 'CR-SUP-2026-106',
      institutionId: 'inst_05_summit',
      institutionName: 'Summit Rockies Savings & Loan',
      title: 'Third-Party Core Ledger Disaster Recovery Attestation',
      riskCategory: 'Operational Risk',
      severity: 'LOW',
      status: 'Closed',
      findingsSummary: 'Remediation artifacts verified and closed by Supervisory Examination Team.',
    },
  ];

  for (let s = 0; s < supervisionSeeds.length; s++) {
    const c = supervisionSeeds[s];
    await db.collection(COLLECTIONS.SUPERVISION_CASES).doc(c.id).set({
      ...c,
      assignedExaminerId: 'usr_staff_06',
      assignedExaminerName: 'Helena Rostova',
      internalReviewNotes: [
        {
          author: 'Helena Rostova (Lead Examiner)',
          note: 'Initial supervisory scope logged in CENTRAL RESERVE Supervision Module.',
          timestamp: '2026-11-10T14:30:00Z',
        },
      ],
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: '2026-11-10T14:30:00Z',
      updatedAt: '2026-11-24T16:00:00Z',
    });

    const examId = `exm_seed_${100 + s}`;
    await db.collection(COLLECTIONS.EXAMINATIONS).doc(examId).set({
      id: examId,
      examNumber: `CR-EXM-2026-${400 + s}`,
      institutionId: c.institutionId,
      institutionName: c.institutionName,
      scope: s % 2 === 0 ? 'FULL_SCOPE_CAMELS_SIM' : 'TARGETED_LIQUIDITY_AND_CYBER_SIM',
      scheduledStartDate: '2026-11-01',
      scheduledEndDate: '2026-12-10',
      leadExaminerId: 'usr_staff_06',
      leadExaminerName: 'Helena Rostova',
      status: s < 2 ? 'In Progress' : 'Completed',
      compositeRating: s === 0 ? 3 : 2,
      summaryReport: `Prudential Examination Report for ${c.institutionName}: Capital and reserve settlement controls evaluated.`,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: '2026-11-01T09:00:00Z',
    });

    const riskId = `rsk_seed_${100 + s}`;
    await db.collection(COLLECTIONS.RISK_ASSESSMENTS).doc(riskId).set({
      id: riskId,
      institutionId: c.institutionId,
      institutionName: c.institutionName,
      assessmentDate: '2026-11-20',
      creditRiskScore: 22 + s * 6,
      liquidityRiskScore: s === 0 ? 68 : 24 + s * 4,
      operationalRiskScore: 20 + s * 5,
      marketRiskScore: 25 + s * 4,
      complianceRiskScore: s === 2 ? 64 : 18 + s * 3,
      cybersecurityRiskScore: 19 + s * 3,
      compositeRiskScore: s === 0 ? 54 : 23 + s * 4,
      ratingLabel: s === 0 || s === 2 ? 'ELEVATED' : 'LOW',
      analystId: 'usr_staff_06',
      analystName: 'Helena Rostova',
      commentary: `Six-dimension prudential risk assessment for ${c.institutionName}.`,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: '2026-11-20T11:00:00Z',
    });

    const mraId = `mra_seed_${100 + s}`;
    await db.collection(COLLECTIONS.CORRECTIVE_ACTIONS).doc(mraId).set({
      id: mraId,
      actionNumber: `CR-MRA-${700 + s}`,
      supervisionCaseId: c.id,
      institutionId: c.institutionId,
      institutionName: c.institutionName,
      classification: s === 0 ? 'MATTER_REQUIRING_IMMEDIATE_ATTENTION' : 'MATTER_REQUIRING_ATTENTION',
      requirementText: `Submit updated intraday reserve liquidity contingency plan and board attestation for ${c.caseNumber}.`,
      dueDate: '2026-12-15',
      status: s >= 3 ? 'Verified & Closed' : 'In Remediation',
      institutionResponse: 'Updated liquidity policy and collateral schedule uploaded to simulator portal.',
      verifiedByStaffId: s >= 3 ? 'usr_staff_06' : null,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: '2026-11-12T10:00:00Z',
    });
  }

  // ==========================================================================
  // 9. CURRENCY SERVICES SIMULATOR: VAULT INVENTORY & REQUESTS
  // ==========================================================================
  const denominations = [
    {
      id: 'cur_usd_1',
      denominationCode: 'USD_1',
      label: '$1 Reserve Note',
      unitValueMinor: 100,
      vaultNotesCount: 45_000_000,
      fitNotesCount: 43_200_000,
      unfitDamagedNotesCount: 1_800_000,
    },
    {
      id: 'cur_usd_5',
      denominationCode: 'USD_5',
      label: '$5 Reserve Note',
      unitValueMinor: 500,
      vaultNotesCount: 28_000_000,
      fitNotesCount: 27_100_000,
      unfitDamagedNotesCount: 900_000,
    },
    {
      id: 'cur_usd_10',
      denominationCode: 'USD_10',
      label: '$10 Reserve Note',
      unitValueMinor: 1000,
      vaultNotesCount: 24_000_000,
      fitNotesCount: 23_400_000,
      unfitDamagedNotesCount: 600_000,
    },
    {
      id: 'cur_usd_20',
      denominationCode: 'USD_20',
      label: '$20 Reserve Note',
      unitValueMinor: 2000,
      vaultNotesCount: 62_000_000,
      fitNotesCount: 60_500_000,
      unfitDamagedNotesCount: 1_500_000,
    },
    {
      id: 'cur_usd_50',
      denominationCode: 'USD_50',
      label: '$50 Reserve Note',
      unitValueMinor: 5000,
      vaultNotesCount: 18_000_000,
      fitNotesCount: 17_600_000,
      unfitDamagedNotesCount: 400_000,
    },
    {
      id: 'cur_usd_100',
      denominationCode: 'USD_100',
      label: '$100 Reserve Note',
      unitValueMinor: 10000,
      vaultNotesCount: 85_000_000,
      fitNotesCount: 83_900_000,
      unfitDamagedNotesCount: 1_100_000,
    },
  ];

  for (const d of denominations) {
    await db.collection(COLLECTIONS.CURRENCY_INVENTORY).doc(d.id).set({
      ...d,
      totalValueMinor: d.vaultNotesCount * d.unitValueMinor,
      reorderThresholdCount: 5_000_000,
      vaultLocation: 'CENTRAL RESERVE Regional Vault Alpha',
      simulatedLabel: BRAND.BADGE_LABEL,
      updatedAt: new Date().toISOString(),
    });
  }

  const currencyRequestsSeeds = [
    {
      id: 'creq_01',
      requestNumber: 'CR-CUR-202611-101',
      institutionId: 'inst_01_meridian',
      institutionName: 'Meridian National Bancorp',
      reserveAccountId: 'acc_01_primary',
      requestType: 'DISTRIBUTION_ORDER',
      denominationCode: 'USD_20',
      notesCount: 250_000,
      totalValueMinor: 250_000 * 2000,
      status: 'Fulfilled',
    },
    {
      id: 'creq_02',
      requestNumber: 'CR-CUR-202611-102',
      institutionId: 'inst_02_Vanguardia',
      institutionName: 'Atlantic Horizon Trust Bank',
      reserveAccountId: 'acc_02_primary',
      requestType: 'DAMAGED_UNFIT_RETURN',
      denominationCode: 'USD_100',
      notesCount: 40_000,
      totalValueMinor: 40_000 * 10000,
      damagedSerialSample: 'SIM-UNFIT-BATCH-8841',
      status: 'Submitted',
    },
    {
      id: 'creq_03',
      requestNumber: 'CR-CUR-202611-103',
      institutionId: 'inst_04_heartland',
      institutionName: 'Heartland Prairie Federal Credit Union',
      reserveAccountId: 'acc_04_primary',
      requestType: 'DISTRIBUTION_ORDER',
      denominationCode: 'USD_50',
      notesCount: 60_000,
      totalValueMinor: 60_000 * 5000,
      status: 'Submitted',
    },
  ];

  for (const cr of currencyRequestsSeeds) {
    await db.collection(COLLECTIONS.CURRENCY_REQUESTS).doc(cr.id).set({
      ...cr,
      processedByStaffId: cr.status === 'Fulfilled' ? 'usr_staff_04' : null,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: '2026-11-25T11:00:00Z',
      processedAt: cr.status === 'Fulfilled' ? '2026-11-25T15:00:00Z' : null,
    });
  }

  // ==========================================================================
  // 10. 9 CONFIGURABLE EMAIL TEMPLATES & NOTIFICATIONS
  // ==========================================================================
  const emailTemplates = [
    {
      id: 'tpl_01_registration',
      templateKey: 'INSTITUTION_REGISTRATION',
      name: 'Institutional Registration Confirmation',
      category: 'REGISTRATION',
      subject: '[CENTRAL RESERVE] Institutional Registration Received — {{institutionName}}',
      headerTitle: 'Institutional Participant Registration Notice',
      logoText: 'CENTRAL RESERVE',
      bodyHtml:
        '<p>Dear Authorized Representative of <strong>{{institutionName}}</strong>,</p><p>Your institutional profile (Identifier: <strong>{{demoRoutingId}}</strong>) has been registered in the CENTRAL RESERVE Central Banking System Simulator.</p><p>Current Status: <strong>{{status}}</strong></p>',
      variables: ['institutionName', 'demoRoutingId', 'status'],
      footerText: BRAND.WATERMARK,
    },
    {
      id: 'tpl_02_account_creation',
      templateKey: 'DEMO_ACCOUNT_CREATION',
      name: 'Reserve Account Creation Notice',
      category: 'ACCOUNT',
      subject: '[CENTRAL RESERVE] Reserve Account Provisioned — {{accountNumber}}',
      headerTitle: 'Reserve Account Provisioned',
      logoText: 'CENTRAL RESERVE',
      bodyHtml:
        '<p>Institution: <strong>{{institutionName}}</strong></p><p>A new reserve account <strong>{{accountNumber}}</strong> ({{accountType}}) has been provisioned in CENTRAL RESERVE.</p><p>Opening Balance: <strong>{{amountFormatted}}</strong></p>',
      variables: ['institutionName', 'accountNumber', 'accountType', 'amountFormatted'],
      footerText: BRAND.WATERMARK,
    },
    {
      id: 'tpl_03_account_approval',
      templateKey: 'ACCOUNT_APPROVAL',
      name: 'Account & Institution Approval Notification',
      category: 'ACCOUNT',
      subject: '[CENTRAL RESERVE] Account Status Updated to {{status}} — {{accountNumber}}',
      headerTitle: 'Reserve Account Operational Status Update',
      logoText: 'CENTRAL RESERVE',
      bodyHtml:
        '<p>The operational status for account <strong>{{accountNumber}}</strong> belonging to <strong>{{institutionName}}</strong> has been updated to <strong>{{status}}</strong>.</p>',
      variables: ['institutionName', 'accountNumber', 'status'],
      footerText: BRAND.WATERMARK,
    },
    {
      id: 'tpl_04_payment_confirmation',
      templateKey: 'PAYMENT_CONFIRMATION',
      name: 'Fedwire / Payment Settlement Confirmation',
      category: 'PAYMENT',
      subject: '[CENTRAL RESERVE] Wire Settlement Confirmation — {{referenceNumber}}',
      headerTitle: 'RTGS Payment Confirmation',
      logoText: 'CENTRAL RESERVE',
      bodyHtml:
        '<p>Fedwire payment <strong>{{referenceNumber}}</strong> for <strong>{{amountFormatted}}</strong> between <strong>{{senderInstitutionName}}</strong> and <strong>{{receiverInstitutionName}}</strong> has been processed.</p><p>Status: <strong>{{status}}</strong></p>',
      variables: [
        'referenceNumber',
        'amountFormatted',
        'senderInstitutionName',
        'receiverInstitutionName',
        'status',
      ],
      footerText: BRAND.WATERMARK,
    },
    {
      id: 'tpl_05_settlement_status',
      templateKey: 'SETTLEMENT_STATUS',
      name: 'Batch Settlement Status Notification',
      category: 'SETTLEMENT',
      subject: '[CENTRAL RESERVE] FedACH Batch Settlement Notice — {{batchNumber}}',
      headerTitle: 'FedACH Clearing Settlement Notice',
      logoText: 'CENTRAL RESERVE',
      bodyHtml:
        '<p>FedACH Batch <strong>{{batchNumber}}</strong> for <strong>{{institutionName}}</strong> totaling <strong>{{amountFormatted}}</strong> completed clearing with status: <strong>{{status}}</strong>.</p>',
      variables: ['batchNumber', 'institutionName', 'amountFormatted', 'status'],
      footerText: BRAND.WATERMARK,
    },
    {
      id: 'tpl_06_document_submission',
      templateKey: 'DOCUMENT_SUBMISSION',
      name: 'Document Submission Confirmation',
      category: 'COMPLIANCE',
      subject: '[CENTRAL RESERVE] Compliance Document Logged — {{documentNumber}}',
      headerTitle: 'Supervisory Document Receipt',
      logoText: 'CENTRAL RESERVE',
      bodyHtml:
        '<p>Document <strong>{{title}}</strong> (Ref: {{documentNumber}}) submitted by <strong>{{institutionName}}</strong> has been logged in the CENTRAL RESERVE repository.</p>',
      variables: ['title', 'documentNumber', 'institutionName'],
      footerText: BRAND.WATERMARK,
    },
    {
      id: 'tpl_07_compliance_case',
      templateKey: 'COMPLIANCE_CASE',
      name: 'Compliance & Supervision Case Notification',
      category: 'COMPLIANCE',
      subject: '[CENTRAL RESERVE] Supervisory Case Notice — {{caseNumber}}',
      headerTitle: 'Banking Supervision Case Update',
      logoText: 'CENTRAL RESERVE',
      bodyHtml:
        '<p>Supervisory Case <strong>{{caseNumber}}</strong> ({{riskCategory}}) for <strong>{{institutionName}}</strong> is currently marked as <strong>{{status}}</strong>.</p>',
      variables: ['caseNumber', 'riskCategory', 'institutionName', 'status'],
      footerText: BRAND.WATERMARK,
    },
    {
      id: 'tpl_08_loan_status',
      templateKey: 'LOAN_APPLICATION_STATUS',
      name: 'Discount Window Loan Application Status',
      category: 'DISCOUNT_WINDOW',
      subject: '[CENTRAL RESERVE] Discount Window Credit Notice — {{requestNumber}}',
      headerTitle: 'Discount Window Lending Update',
      logoText: 'CENTRAL RESERVE',
      bodyHtml:
        '<p>Discount Window facility request <strong>{{requestNumber}}</strong> for <strong>{{institutionName}}</strong> in the amount of <strong>{{amountFormatted}}</strong> has been updated to <strong>{{status}}</strong>.</p>',
      variables: ['requestNumber', 'institutionName', 'amountFormatted', 'status'],
      footerText: BRAND.WATERMARK,
    },
    {
      id: 'tpl_09_security_alert',
      templateKey: 'SECURITY_ALERT',
      name: 'Security & Administrative Audit Alert',
      category: 'SECURITY',
      subject: '[CENTRAL RESERVE] Institutional Security Notice — {{eventType}}',
      headerTitle: 'Central Reserve Security & Audit Alert',
      logoText: 'CENTRAL RESERVE',
      bodyHtml:
        '<p>A security or administrative event (<strong>{{eventType}}</strong>) was recorded on {{dateFormatted}}.</p><p>Details: {{details}}</p>',
      variables: ['eventType', 'dateFormatted', 'details'],
      footerText: BRAND.WATERMARK,
    },
  ];

  for (const tpl of emailTemplates) {
    await db.collection(COLLECTIONS.EMAIL_TEMPLATES).doc(tpl.id).set({
      ...tpl,
      simulatedLabel: BRAND.BADGE_LABEL,
      updatedAt: new Date().toISOString(),
    });
  }

  // Notifications
  const notificationsSeeds = [
    {
      id: 'ntf_seed_01',
      recipientUserId: null,
      recipientInstitutionId: 'inst_01_meridian',
      recipientRole: 'ALL',
      category: 'ANNOUNCEMENT',
      title: 'Monetary Policy Target Range Maintained at 4.50%–4.75%',
      message:
        'The Central Reserve Policy Committee published its latest monetary policy statement and IORB remuneration schedule.',
      read: false,
      actionUrl: '/monetary-policy',
      priority: 'INFO',
    },
    {
      id: 'ntf_seed_02',
      recipientUserId: null,
      recipientInstitutionId: 'inst_01_meridian',
      recipientRole: ROLES.CUSTOMER,
      category: 'PAYMENT',
      title: 'Fedwire RTGS Settlement Confirmed',
      message:
        'Outgoing wholesale wire transfer settled via Central Reserve Double-Entry Accounting Engine.',
      read: false,
      actionUrl: '/customer/payments',
      priority: 'INFO',
    },
    {
      id: 'ntf_seed_03',
      recipientUserId: null,
      recipientInstitutionId: 'inst_11_allegheny',
      recipientRole: 'ALL',
      category: 'COMPLIANCE',
      title: 'Action Required: Supervisory Case CR-SUP-2026-101',
      message:
        'Intraday liquidity buffer attestation due for Banking Supervision review.',
      read: false,
      actionUrl: '/admin/supervision',
      priority: 'WARNING',
    },
  ];

  for (const n of notificationsSeeds) {
    await db.collection(COLLECTIONS.NOTIFICATIONS).doc(n.id).set({
      ...n,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
    });
  }

  // Documents registry
  const documentsSeeds = [
    {
      id: 'doc_seed_01',
      documentNumber: 'CR-DOC-202611-1001',
      documentType: 'ACCOUNT_STATEMENT',
      institutionId: 'inst_01_meridian',
      institutionName: 'Meridian National Bancorp',
      accountId: 'acc_01_primary',
      title: 'Meridian Master Primary Reserve Account — Monthly Statement',
      watermarkText: BRAND.WATERMARK,
      uploadedByUserId: 'usr_admin',
      createdAt: '2026-11-26T18:00:00Z',
    },
    {
      id: 'doc_seed_02',
      documentNumber: 'CR-DOC-202611-1002',
      documentType: 'COMPLIANCE_REPORT',
      institutionId: 'inst_02_Vanguardia',
      institutionName: 'Atlantic Horizon Trust Bank',
      accountId: 'acc_02_primary',
      title: 'Atlantic Horizon Q4 Prudential Liquidity & Capital Attestation',
      watermarkText: BRAND.WATERMARK,
      uploadedByUserId: 'usr_admin',
      createdAt: '2026-11-25T14:20:00Z',
    },
  ];

  for (const d of documentsSeeds) {
    await db.collection(COLLECTIONS.DOCUMENTS).doc(d.id).set({
      ...d,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  }

  // Initial Audit Logs & Security Events
  const auditSeeds = [
    {
      id: 'aud_seed_01',
      timestamp: '2026-11-27T08:00:00Z',
      actorUserId: 'usr_admin',
      actorEmail: 'admin@centralreserve.org',
      actorRole: ROLES.ADMIN,
      action: 'SYSTEM_SEED_INITIALIZED',
      resourceType: 'systemSettings',
      resourceId: 'GLOBAL_SETTINGS',
      summary:
        'Initialized CENTRAL RESERVE Simulator with 15 institutions, 20 reserve accounts, Admin & Customer accounts, and 105 balanced double-entry transactions.',
      ipAddress: '127.0.0.1',
    },
    {
      id: 'aud_seed_02',
      timestamp: '2026-11-27T08:15:00Z',
      actorUserId: 'usr_admin',
      actorEmail: 'admin@centralreserve.org',
      actorRole: ROLES.ADMIN,
      action: 'MONETARY_POLICY_PUBLISHED',
      resourceType: 'monetaryPolicy',
      resourceId: 'CURRENT_POLICY',
      summary: 'Published monetary policy target range 4.50%–4.75% (EFFR 4.58%).',
      ipAddress: '127.0.0.1',
    },
    {
      id: 'aud_seed_03',
      timestamp: '2026-11-27T08:30:00Z',
      actorUserId: 'usr_admin',
      actorEmail: 'admin@centralreserve.org',
      actorRole: ROLES.ADMIN,
      action: 'SUPERVISION_CASE_UPDATED',
      resourceType: 'supervisionCases',
      resourceId: 'sup_case_01',
      summary: 'Updated supervisory case CR-SUP-2026-101 status to Action Required.',
      ipAddress: '127.0.0.1',
    },
  ];

  for (const a of auditSeeds) {
    await db.collection(COLLECTIONS.AUDIT_LOGS).doc(a.id).set({
      ...a,
      simulatedEnvironment: true,
    });
  }

  await db.collection(COLLECTIONS.SECURITY_EVENTS).doc('sec_seed_01').set({
    id: 'sec_seed_01',
    timestamp: '2026-11-27T08:05:00Z',
    eventType: 'HIGH_VALUE_WIRE_FLAG',
    severity: 'INFO',
    userId: 'usr_customer_01',
    email: 'customer@meridianbank.com',
    ipAddress: '127.0.0.1',
    userAgent: 'CentralReserveSimulator',
    details: 'High-value Fedwire simulation CR-FW-20261127-990100 queued for Admin release.',
    resolved: false,
    simulatedEnvironment: true,
  });

  // ==========================================================================
  // 11. SEED CUSTOMER CARDS, SAVED PAYEES, SCHEDULED TRANSFERS & WIRE TEMPLATES
  // ==========================================================================
  const seededCustomerCards = [
    {
      id: 'crd_seed_meridian_debit',
      institutionId: 'inst_01_meridian',
      userId: 'usr_customer_01',
      cardholderName: 'Jonathan Mercer',
      cardType: 'DEBIT',
      cardFormat: 'PHYSICAL',
      cardLabel: 'Advantage Checking Debit Card',
      linkedAccountId: 'acc_01_settlement',
      last4: '7268',
      maskedNumber: '•••• •••• •••• 7268',
      cardNumberDemo: '4532 8810 4921 7268',
      expiry: '08/30',
      cvvDemo: '418',
      status: 'Active',
      dailySpendLimitMinor: 10000_00,
      atmLimitMinor: 2500_00,
      allowInternational: true,
      allowOnline: true,
      allowContactless: true,
      pinSet: true,
      creditLimitMinor: 0,
      currentBalanceMinor: 0,
      rewardsPoints: 4200,
    },
    {
      id: 'crd_seed_meridian_credit',
      institutionId: 'inst_01_meridian',
      userId: 'usr_customer_01',
      cardholderName: 'Jonathan Mercer',
      cardType: 'CREDIT',
      cardFormat: 'PHYSICAL',
      cardLabel: 'Double Cashback Rewards Card',
      linkedAccountId: 'acc_01_primary',
      last4: '3774',
      maskedNumber: '•••• •••• •••• 3774',
      cardNumberDemo: '5412 7539 1084 3774',
      expiry: '11/29',
      cvvDemo: '892',
      status: 'Active',
      dailySpendLimitMinor: 15000_00,
      atmLimitMinor: 2000_00,
      allowInternational: true,
      allowOnline: true,
      allowContactless: true,
      pinSet: true,
      creditLimitMinor: 25000_00,
      currentBalanceMinor: 3007_16,
      rewardsPoints: 18500,
    },
    {
      id: 'crd_seed_atlantic_debit',
      institutionId: 'inst_02_Vanguardia',
      userId: 'usr_customer_02',
      cardholderName: 'Evelyn Vance-Hart',
      cardType: 'DEBIT',
      cardFormat: 'PHYSICAL',
      cardLabel: 'Everyday Checking Debit Card',
      linkedAccountId: 'acc_02_settlement',
      last4: '8952',
      maskedNumber: '•••• •••• •••• 8952',
      cardNumberDemo: '4532 6120 9418 8952',
      expiry: '05/30',
      cvvDemo: '634',
      status: 'Active',
      dailySpendLimitMinor: 8000_00,
      atmLimitMinor: 2000_00,
      allowInternational: true,
      allowOnline: true,
      allowContactless: true,
      pinSet: true,
      creditLimitMinor: 0,
      currentBalanceMinor: 0,
      rewardsPoints: 6500,
    },
  ];

  for (const card of seededCustomerCards) {
    await db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(card.id).set({
      ...card,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: '2026-10-15T10:00:00Z',
      updatedAt: '2026-11-26T10:00:00Z',
    });
  }

  const seededPayees = [
    {
      id: 'pay_seed_01',
      institutionId: 'inst_01_meridian',
      name: 'Metro Electric & Gas Utility',
      category: 'Utilities',
      accountEnding: '8821',
      routingRef: 'CR-UTIL-001',
    },
    {
      id: 'pay_seed_02',
      institutionId: 'inst_01_meridian',
      name: 'Harborview Commercial Properties',
      category: 'Rent/Mortgage',
      accountEnding: '3304',
      routingRef: 'CR-PROP-002',
    },
    {
      id: 'pay_seed_03',
      institutionId: 'inst_01_meridian',
      name: 'FiberNet Enterprise Telecom',
      category: 'Telecom',
      accountEnding: '5519',
      routingRef: 'CR-TEL-003',
    },
  ];

  for (const p of seededPayees) {
    await db.collection(COLLECTIONS.SAVED_PAYEES).doc(p.id).set({
      ...p,
      createdAt: '2026-11-01T09:00:00Z',
    });
  }

  await db.collection(COLLECTIONS.SCHEDULED_TRANSFERS).doc('sch_seed_01').set({
    id: 'sch_seed_01',
    scheduleNumber: 'CR-SCH-10001',
    institutionId: 'inst_01_meridian',
    userId: 'usr_customer_01',
    fromAccountId: 'acc_01_settlement',
    toLabel: 'Metro Electric & Gas Utility',
    toAccountId: null,
    payeeId: 'pay_seed_01',
    transferType: 'BILL_PAY',
    amountMinor: 485_50,
    frequency: 'MONTHLY',
    nextRunDate: '2026-12-15',
    status: 'Scheduled',
    memo: 'Monthly Utility Autopay',
    executionsCount: 2,
    createdAt: '2026-10-15T09:00:00Z',
  });

  await db.collection(COLLECTIONS.WIRE_TEMPLATES).doc('wtpl_seed_01').set({
    id: 'wtpl_seed_01',
    institutionId: 'inst_01_meridian',
    templateName: 'Atlantic Horizon Liquidity Settlement',
    receiverAccountId: 'acc_02_primary',
    receiverName: 'Atlantic Horizon Trust Bank',
    defaultAmountMinor: 250000_00,
    currency: 'USD',
    referenceCode: 'AHTB-WEEKLY',
    description: 'Recurring Correspondent Liquidity Transfer',
    createdAt: '2026-11-05T11:00:00Z',
  });

  await db.collection(COLLECTIONS.P2P_TRANSFERS).doc('p2p_seed_01').set({
    id: 'p2p_seed_01',
    referenceNumber: 'CR-P2P-20261126-1001',
    institutionId: 'inst_01_meridian',
    fromAccountId: 'acc_02_settlement',
    senderUserId: 'usr_customer_02',
    senderName: 'Evelyn Vance-Hart — Atlantic Horizon Trust',
    senderEmail: 'customer@atlantichorizon.com',
    recipientEmail: 'customer@meridianbank.com',
    recipientName: 'Jonathan Mercer',
    direction: 'REQUEST',
    amountMinor: 1250_00,
    memo: 'Shared Conference Venue Split',
    status: 'Pending',
    transactionId: null,
    createdAt: '2026-11-26T16:00:00Z',
  });

  return {
    seeded: true,
    institutionsCount: FICTIONAL_INSTITUTIONS.length,
    reserveAccountsCount: accountDefinitions.length,
    adminCount: 1,
    customerCount: 4,
    transactionsCount: 105,
  };
}

module.exports = {
  seedDatabase,
  FICTIONAL_INSTITUTIONS,
};

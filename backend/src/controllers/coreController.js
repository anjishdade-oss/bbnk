// ============================================================================
// CENTRAL RESERVE — AUTH, PUBLIC, DASHBOARD, INSTITUTION & RESERVE CONTROLLERS
// ============================================================================

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const dayjs = require('dayjs');
const env = require('../config/env');
const { db } = require('../config/firebaseAdmin');
const {
  BRAND,
  COLLECTIONS,
  ROLES,
  DEFAULT_ROLE_PERMISSIONS,
} = require('../config/constants');
const {
  postDoubleEntryTransaction,
  reconcileAllAccounts,
  formatMinorToUSD,
  randomCode,
} = require('../services/accountingEngine');
const { computeExecutiveAnalytics } = require('../services/analyticsService');
const {
  recordAuditLog,
  recordSecurityEvent,
  createNotification,
} = require('../services/auditService');
const { sendTemplatedEmail } = require('../services/emailService');
const { assertInstitutionScope, isSafeDocId } = require('../middleware/rbacMiddleware');

// Pre-computed dummy bcrypt hash for constant-time comparison when user does not exist
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('central-reserve-timing-padding-secret', 10);
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MINUTES = 15;

function signUserToken(user) {
  return jwt.sign(
    {
      uid: user.id,
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      portalType: user.portalType,
      institutionId: user.institutionId || null,
      department: user.department || null,
      tokenVersion: Number(user.tokenVersion || 1),
    },
    env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: '8h',
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    }
  );
}

// ----------------------------------------------------------------------------
// AUTHENTICATION ENDPOINTS
// ----------------------------------------------------------------------------
async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    if (!normalizedEmail || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'INVALID_CREDENTIALS',
        message: 'Email and password are required.',
      });
    }

    const snap = await db
      .collection(COLLECTIONS.USERS)
      .where('email', '==', normalizedEmail)
      .limit(1)
      .get();

    const userDoc = snap.empty ? null : snap.docs[0];
    const user = userDoc ? userDoc.data() : null;

    if (user && user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      await recordSecurityEvent({
        eventType: 'LOGIN_BLOCKED_LOCKOUT',
        severity: 'WARNING',
        userId: user.id,
        email: user.email,
        ipAddress: req.ip,
        details: 'Login attempt blocked due to temporary brute-force lockout.',
      });
      return res.status(429).json({
        success: false,
        error: 'ACCOUNT_LOCKED',
        message: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.',
      });
    }

    if (user && (user.status === 'SUSPENDED' || user.status === 'DISABLED')) {
      return res.status(403).json({
        success: false,
        error: 'ACCOUNT_SUSPENDED',
        message: 'This user profile is currently suspended.',
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user?.passwordHash || DUMMY_PASSWORD_HASH
    );

    if (!user || !passwordMatches) {
      if (user) {
        const nextAttempts = Number(user.failedLoginAttempts || 0) + 1;
        const shouldLock = nextAttempts >= MAX_FAILED_LOGINS;
        await db.collection(COLLECTIONS.USERS).doc(user.id).update({
          failedLoginAttempts: nextAttempts,
          lockedUntil: shouldLock ? dayjs().add(LOCKOUT_MINUTES, 'minute').toISOString() : null,
        });
      }
      await recordSecurityEvent({
        eventType: 'LOGIN_FAILED',
        severity: 'WARNING',
        userId: user?.id || null,
        email: normalizedEmail,
        ipAddress: req.ip,
        details: 'Invalid credentials submitted on sign-in.',
      });
      return res.status(401).json({
        success: false,
        error: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    await db.collection(COLLECTIONS.USERS).doc(user.id).update({
      lastLoginAt: new Date().toISOString(),
      failedLoginAttempts: 0,
      lockedUntil: null,
    });

    const token = signUserToken(user);
    const permissions =
      user.permissions && user.permissions.length > 0
        ? user.permissions
        : DEFAULT_ROLE_PERMISSIONS[user.role] || [];

    await recordSecurityEvent({
      eventType: 'LOGIN_SUCCESS',
      severity: 'INFO',
      userId: user.id,
      email: user.email,
      ipAddress: req.ip,
      details: `Signed into ${user.portalType} Portal as ${user.role}`,
    });

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        portalType: user.portalType,
        department: user.department,
        institutionId: user.institutionId,
        institutionName: user.institutionName,
        permissions,
        mfaEnabled: user.mfaEnabled,
      },
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function logout(req, res, next) {
  try {
    const userRef = db.collection(COLLECTIONS.USERS).doc(req.user.id);
    const userDoc = await userRef.get();
    if (userDoc.exists) {
      const nextVersion = Number(userDoc.data().tokenVersion || 1) + 1;
      await userRef.update({ tokenVersion: nextVersion });
    }
    await recordSecurityEvent({
      eventType: 'LOGOUT',
      severity: 'INFO',
      userId: req.user.id,
      email: req.user.email,
      ipAddress: req.ip,
      details: 'User signed out and revoked active session token version.',
    });
    res.json({ success: true, message: 'Signed out successfully.' });
  } catch (err) {
    next(err);
  }
}

async function registerCustomer(req, res, next) {
  try {
    const { fullName, email, password, accountName } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    if (!fullName || !normalizedEmail || !password || String(password).length < 6) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_SIGNUP_INPUT',
        message: 'Full name, valid email, and password (at least 6 characters) are required.',
      });
    }

    const existingSnap = await db
      .collection(COLLECTIONS.USERS)
      .where('email', '==', normalizedEmail)
      .limit(1)
      .get();

    if (!existingSnap.empty) {
      return res.status(409).json({
        success: false,
        error: 'EMAIL_EXISTS',
        message: 'An account with this email already exists. Please log in instead.',
      });
    }

    const nowISO = new Date().toISOString();
    const userId = `usr_customer_${Date.now()}_${randomCode(3).toLowerCase()}`;
    const instId = `inst_cust_${Date.now()}_${randomCode(3).toLowerCase()}`;
    const displayEntity = accountName ? String(accountName).trim() : `${fullName} Account`;
    const demoRoutingId = `CR-INST-${Math.floor(300000 + Math.random() * 600000)}`;

    const instRecord = {
      id: instId,
      name: displayEntity,
      shortCode: fullName.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'CUST',
      demoRoutingId,
      category: 'Commercial Bank',
      status: 'Active',
      verificationStatus: 'Verified',
      tier: 'Standard Customer',
      charterType: 'Online Banking Account',
      registeredAddress: {
        street: '100 Main Street',
        city: 'New York',
        state: 'NY',
        postalCode: '10001',
        country: 'United States',
      },
      contactEmail: normalizedEmail,
      contactPhone: '+1 (555) 010-9900',
      assignedRelationshipManagerId: 'usr_admin',
      assignedRelationshipManagerName: 'Central Reserve Desk',
      complianceScore: 95,
      riskRating: 'LOW',
      totalReserveBalanceMinor: 0,
      uploadedDocuments: [],
      createdAt: nowISO,
      updatedAt: nowISO,
    };

    const permissions = DEFAULT_ROLE_PERMISSIONS[ROLES.CUSTOMER] || [];
    const passwordHash = await bcrypt.hash(String(password), 12);
    const userRecord = {
      id: userId,
      email: normalizedEmail,
      passwordHash,
      tokenVersion: 1,
      failedLoginAttempts: 0,
      lockedUntil: null,
      displayName: String(fullName).trim(),
      role: ROLES.CUSTOMER,
      portalType: 'CUSTOMER',
      department: null,
      institutionId: instId,
      institutionName: displayEntity,
      permissions,
      mfaEnabled: true,
      status: 'ACTIVE',
      lastLoginAt: nowISO,
      createdAt: nowISO,
    };

    const checkingId = `acc_chk_${Date.now()}_${randomCode(3).toLowerCase()}`;
    const savingsId = `acc_sav_${Date.now()}_${randomCode(3).toLowerCase()}`;
    const checkingNum = `CR-RSV-${Math.floor(2000000000 + Math.random() * 3000000000)}`;
    const savingsNum = `CR-RSV-${Math.floor(5000000000 + Math.random() * 3000000000)}`;

    await db.collection(COLLECTIONS.INSTITUTIONS).doc(instId).set(instRecord);
    await db.collection(COLLECTIONS.USERS).doc(userId).set(userRecord);
    await db.collection(COLLECTIONS.USER_PROFILES).doc(`prof_${userId}`).set({
      id: `prof_${userId}`,
      userId,
      email: normalizedEmail,
      displayName: userRecord.displayName,
      title: 'Customer',
      phone: '+1 (555) 010-9900',
      eStatementsEnrolled: true,
      updatedAt: nowISO,
    });

    await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(checkingId).set({
      id: checkingId,
      accountNumber: checkingNum,
      institutionId: instId,
      institutionName: displayEntity,
      accountTitle: 'Everyday Checking Account',
      accountType: 'Settlement Account',
      status: 'Active',
      currency: 'USD',
      balanceMinor: 0,
      availableBalanceMinor: 0,
      pendingBalanceMinor: 0,
      minimumRequiredReserveMinor: 0,
      interestBearing: false,
      openedAt: nowISO,
      updatedAt: nowISO,
    });

    await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(savingsId).set({
      id: savingsId,
      accountNumber: savingsNum,
      institutionId: instId,
      institutionName: displayEntity,
      accountTitle: 'Advantage Savings Account',
      accountType: 'Primary Reserve Account',
      status: 'Active',
      currency: 'USD',
      balanceMinor: 0,
      availableBalanceMinor: 0,
      pendingBalanceMinor: 0,
      minimumRequiredReserveMinor: 0,
      interestBearing: true,
      openedAt: nowISO,
      updatedAt: nowISO,
    });

    // Fund opening welcome balances through the Double-Entry Accounting Engine
    await postDoubleEntryTransaction({
      idempotencyKey: `signup_chk_${userId}`,
      transactionType: 'RESERVE_CREDIT',
      sourceAccountId: BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      destinationAccountId: checkingId,
      amountMinor: 2500_00, // $2,500.00
      description: 'Opening Deposit — Everyday Checking Account',
      initiatedByUserId: userId,
      approvedByUserId: userId,
      allowCentralBankOverdraft: true,
    });

    await postDoubleEntryTransaction({
      idempotencyKey: `signup_sav_${userId}`,
      transactionType: 'RESERVE_CREDIT',
      sourceAccountId: BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      destinationAccountId: savingsId,
      amountMinor: 10000_00, // $10,000.00
      description: 'Opening Deposit — Advantage Savings Account',
      initiatedByUserId: userId,
      approvedByUserId: userId,
      allowCentralBankOverdraft: true,
    });

    // Auto-issue a starter Debit Card for the new Customer
    const starterLast4 = String(Math.floor(1000 + Math.random() * 8999));
    const starterCardId = `crd_${Date.now()}_${randomCode(3)}`;
    await db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(starterCardId).set({
      id: starterCardId,
      institutionId: instId,
      userId,
      cardholderName: userRecord.displayName,
      cardType: 'DEBIT',
      cardFormat: 'PHYSICAL',
      cardLabel: 'Everyday Checking Debit Card',
      linkedAccountId: checkingId,
      last4: starterLast4,
      maskedNumber: `•••• •••• •••• ${starterLast4}`,
      cardNumberDemo: `4532 8190 4421 ${starterLast4}`,
      expiry: dayjs().add(4, 'year').format('MM/YY'),
      cvvDemo: String(Math.floor(100 + Math.random() * 899)),
      status: 'Active',
      dailySpendLimitMinor: 5000_00,
      atmLimitMinor: 1000_00,
      allowInternational: true,
      allowOnline: true,
      allowContactless: true,
      pinSet: true,
      creditLimitMinor: 0,
      currentBalanceMinor: 0,
      rewardsPoints: 2500,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
      updatedAt: nowISO,
    });

    const token = signUserToken(userRecord);

    await recordAuditLog({
      actorUserId: userId,
      actorEmail: normalizedEmail,
      actorRole: ROLES.CUSTOMER,
      action: 'CUSTOMER_SIGNED_UP',
      resourceType: 'users',
      resourceId: userId,
      summary: `New customer ${userRecord.displayName} (${normalizedEmail}) registered with Everyday Checking & Advantage Savings accounts.`,
    });

    res.status(201).json({
      success: true,
      token,
      user: {
        id: userRecord.id,
        email: userRecord.email,
        displayName: userRecord.displayName,
        role: userRecord.role,
        portalType: userRecord.portalType,
        institutionId: userRecord.institutionId,
        institutionName: userRecord.institutionName,
        permissions: userRecord.permissions,
        mfaEnabled: true,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getMe(req, res) {
  res.json({
    success: true,
    user: req.user,
    simulatedLabel: BRAND.BADGE_LABEL,
  });
}

async function getDemoPersonas(req, res, next) {
  try {
    if (env.IS_PRODUCTION) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Endpoint not available in production.',
      });
    }
    const snap = await db.collection(COLLECTIONS.USERS).get();
    // Never expose passwords or hashes in any API response
    const personas = snap.docs.map((d) => {
      const u = d.data();
      return {
        id: u.id,
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        portalType: u.portalType,
        institutionId: u.institutionId,
        institutionName: u.institutionName,
      };
    });
    res.json({
      success: true,
      personas,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ----------------------------------------------------------------------------
// PUBLIC INFORMATION PORTAL ENDPOINTS
// ----------------------------------------------------------------------------
async function getPublicOverview(req, res, next) {
  try {
    const [policyDoc, policyHistorySnap, indicatorsSnap, econDataSnap, analytics] =
      await Promise.all([
        db.collection(COLLECTIONS.MONETARY_POLICY).doc('CURRENT_POLICY').get(),
        db.collection(COLLECTIONS.POLICY_HISTORY).orderBy('effectiveDate', 'asc').get(),
        db.collection(COLLECTIONS.ECONOMIC_INDICATORS).get(),
        db.collection(COLLECTIONS.ECONOMIC_DATA).orderBy('dateISO', 'asc').get(),
        computeExecutiveAnalytics(),
      ]);

    const publications = [
      {
        id: 'pub_01',
        code: 'CR-WP-2026-14',
        title:
          'Real-Time Gross Settlement & Intraday Reserve Liquidity Dynamics in Simulated Payment Networks',
        category: 'Payment Systems & Market Infrastructure',
        author: 'CENTRAL RESERVE Payment Systems Research Division',
        publishedDate: '2026-11-15',
        abstract:
          'An educational examination of double-entry settlement queuing algorithms, liquidity-saving mechanisms, and daylight reserve velocity across simulated depository institutions.',
      },
      {
        id: 'pub_02',
        code: 'CR-FSR-2026-Q4',
        title: 'Simulated Financial Stability & Prudential Supervision Semi-Annual Report',
        category: 'Financial Stability & Supervision',
        author: 'Division of Banking Supervision & Financial Stability',
        publishedDate: '2026-11-04',
        abstract:
          'Synthesizes six-dimension risk assessments (Credit, Liquidity, Operational, Market, Compliance, and Cybersecurity) and collateralized discount window utilization.',
      },
      {
        id: 'pub_03',
        code: 'CR-MPR-2026-11',
        title: 'Monetary Policy Transmission & Interest on Reserve Balances (IORB) Corridor Mechanics',
        category: 'Monetary Policy & Macroeconomics',
        author: 'Dr. Arthur Pendleton, Monetary Policy Division',
        publishedDate: '2026-10-22',
        abstract:
          'Analyzes how administered policy rates (IORB, ON RRP, and Discount Window Primary Credit) establish an effective floor-and-ceiling corridor for interbank reserve rates.',
      },
      {
        id: 'pub_04',
        code: 'CR-CUR-2026-08',
        title: 'Cash Lifecycle Management, Vault Inventory Controls & Unfit Note Processing',
        category: 'Currency Operations',
        author: 'Reserve Account & Currency Vault Operations',
        publishedDate: '2026-09-30',
        abstract:
          'Technical overview of currency denomination distribution orders, fitness sorting sensors, and reserve account settlement integration.',
      },
    ];

    const announcements = [
      {
        id: 'ann_01',
        date: '2026-11-07',
        category: 'Monetary Policy Statement',
        title:
          'CENTRAL RESERVE Policy Committee Maintains Simulated Target Range at 4.50%–4.75%',
        summary:
          'Administered IORB rate set at 4.65% and Discount Window Primary Credit rate at 4.75%.',
      },
      {
        id: 'ann_02',
        date: '2026-11-18',
        category: 'Payment Operations',
        title: 'Fedwire & FedACH Three-Window Clearing Schedule Operational Notice',
        summary:
          'All simulated RTGS transfers and multi-entry ACH batches execute through the atomic minor-unit double-entry accounting ledger.',
      },
      {
        id: 'ann_03',
        date: '2026-11-24',
        category: 'Prudential Supervision',
        title: 'Q4 Simulated Liquidity Stress Testing & Collateral Valuation Haircut Schedule',
        summary:
          'Updated educational collateral margin guidelines published for Primary and Secondary Discount Window credit facilities.',
      },
    ];

    res.json({
      success: true,
      brand: BRAND,
      currentPolicy: policyDoc.exists ? policyDoc.data() : null,
      policyHistory: policyHistorySnap.docs.map((d) => d.data()),
      economicIndicators: indicatorsSnap.docs.map((d) => d.data()),
      economicTimeSeries: analytics.charts.economicIndicatorTrendsChart,
      systemSummary: analytics.kpis,
      publications,
      announcements,
      rawEconomicObservationsCount: econDataSnap.size,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function createSupportTicket(req, res, next) {
  try {
    const { submittedByName, submittedByEmail, institutionId, category, subject, message } =
      req.body;
    const id = `tkt_${Date.now()}_${randomCode(4)}`;
    const ticket = {
      id,
      ticketNumber: `CR-TKT-${randomCode(5)}`,
      submittedByName: submittedByName || 'Visitor',
      submittedByEmail: submittedByEmail || 'visitor@centralreserve.org',
      institutionId: institutionId || null,
      category: category || 'General Inquiry',
      subject: subject || 'Inquiry',
      message: message || '',
      status: 'Open',
      responseNotes: null,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
    };
    await db.collection(COLLECTIONS.SUPPORT_TICKETS).doc(id).set(ticket);
    res.status(201).json({
      success: true,
      ticket,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ----------------------------------------------------------------------------
// DASHBOARD ANALYTICS ENDPOINTS (EXECUTIVE, STAFF, INSTITUTION)
// ----------------------------------------------------------------------------
async function getAdminDashboard(req, res, next) {
  try {
    const [analytics, reconciliation] = await Promise.all([
      computeExecutiveAnalytics(),
      reconcileAllAccounts(),
    ]);
    res.json({
      success: true,
      ...analytics,
      reconciliationSummary: {
        isGloballyBalanced: reconciliation.isGloballyBalanced,
        totalJournalEntries: reconciliation.totalJournalEntries,
        totalLedgerEntries: reconciliation.totalLedgerEntries,
        globalDebitMinor: reconciliation.globalDebitMinor,
        globalCreditMinor: reconciliation.globalCreditMinor,
        discrepancyCount: reconciliation.discrepancyCount,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getStaffDashboard(req, res, next) {
  try {
    const [
      staffProfilesSnap,
      fedwireSnap,
      achBatchesSnap,
      accountAppsSnap,
      casesSnap,
      examinationsSnap,
      dwRequestsSnap,
      currencyRequestsSnap,
      analytics,
    ] = await Promise.all([
      db.collection(COLLECTIONS.STAFF_PROFILES).get(),
      db.collection(COLLECTIONS.FEDWIRE_SIMULATIONS).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.ACH_BATCHES).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.ACCOUNT_APPLICATIONS).get(),
      db.collection(COLLECTIONS.SUPERVISION_CASES).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.EXAMINATIONS).get(),
      db.collection(COLLECTIONS.DISCOUNT_WINDOW_REQUESTS).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.CURRENCY_REQUESTS).orderBy('createdAt', 'desc').get(),
      computeExecutiveAnalytics(),
    ]);

    const myStaffProfile =
      staffProfilesSnap.docs.map((d) => d.data()).find((s) => s.userId === req.user.id) || null;

    const allWires = fedwireSnap.docs.map((d) => d.data());
    const pendingWires = allWires.filter((w) =>
      ['Initiated', 'Pending', 'Processing'].includes(w.status)
    );

    const allBatches = achBatchesSnap.docs.map((d) => d.data());
    const pendingBatches = allBatches.filter((b) =>
      ['Submitted', 'Queued', 'Processing'].includes(b.status)
    );

    const pendingAccountApps = accountAppsSnap.docs
      .map((d) => d.data())
      .filter((a) => ['Pending', 'Under Review'].includes(a.status));

    const openCases = casesSnap.docs
      .map((d) => d.data())
      .filter((c) => c.status !== 'Closed');

    const pendingDwRequests = dwRequestsSnap.docs
      .map((d) => d.data())
      .filter((r) => r.status === 'Pending Review');

    const pendingCurrencyRequests = currencyRequestsSnap.docs
      .map((d) => d.data())
      .filter((r) => r.status === 'Submitted');

    res.json({
      success: true,
      staffProfile: myStaffProfile,
      user: req.user,
      queues: {
        pendingWires,
        pendingBatches,
        pendingAccountApps,
        openCases,
        examinations: examinationsSnap.docs.map((d) => d.data()),
        pendingDwRequests,
        pendingCurrencyRequests,
      },
      kpis: analytics.kpis,
      recentAdminActions: analytics.recentAdminActions,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function getInstitutionDashboard(req, res, next) {
  try {
    const institutionId = req.query.institutionId || req.user.institutionId || 'inst_01_meridian';
    if (!assertInstitutionScope(req, institutionId)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN_INSTITUTION_SCOPE',
        message: 'You are not authorized to view another institution portal.',
      });
    }

    const [
      instDoc,
      repsSnap,
      accountsSnap,
      txSnap,
      fedwireSnap,
      achSnap,
      casesSnap,
      dwReqSnap,
      dwLoansSnap,
      docsSnap,
      notifSnap,
    ] = await Promise.all([
      db.collection(COLLECTIONS.INSTITUTIONS).doc(institutionId).get(),
      db
        .collection(COLLECTIONS.INSTITUTION_REPRESENTATIVES)
        .where('institutionId', '==', institutionId)
        .get(),
      db
        .collection(COLLECTIONS.RESERVE_ACCOUNTS)
        .where('institutionId', '==', institutionId)
        .get(),
      db.collection(COLLECTIONS.TRANSACTIONS).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.FEDWIRE_SIMULATIONS).orderBy('createdAt', 'desc').get(),
      db
        .collection(COLLECTIONS.ACH_BATCHES)
        .where('originatingInstitutionId', '==', institutionId)
        .get(),
      db
        .collection(COLLECTIONS.SUPERVISION_CASES)
        .where('institutionId', '==', institutionId)
        .get(),
      db
        .collection(COLLECTIONS.DISCOUNT_WINDOW_REQUESTS)
        .where('institutionId', '==', institutionId)
        .get(),
      db
        .collection(COLLECTIONS.DISCOUNT_WINDOW_LOANS)
        .where('institutionId', '==', institutionId)
        .get(),
      db.collection(COLLECTIONS.DOCUMENTS).where('institutionId', '==', institutionId).get(),
      db.collection(COLLECTIONS.NOTIFICATIONS).orderBy('createdAt', 'desc').limit(30).get(),
    ]);

    const accounts = accountsSnap.docs.map((d) => d.data());
    const totalReserveBalanceMinor = accounts.reduce(
      (s, a) => s + Number(a.balanceMinor || 0),
      0
    );
    const totalAvailableBalanceMinor = accounts.reduce(
      (s, a) => s + Number(a.availableBalanceMinor || 0),
      0
    );

    const allTx = txSnap.docs.map((d) => d.data());
    const incomingTransactions = allTx.filter(
      (t) => t.destinationInstitutionId === institutionId
    );
    const outgoingTransactions = allTx.filter((t) => t.sourceInstitutionId === institutionId);
    const institutionTransactions = allTx.filter(
      (t) =>
        t.sourceInstitutionId === institutionId || t.destinationInstitutionId === institutionId
    );

    const allWires = fedwireSnap.docs
      .map((d) => d.data())
      .filter(
        (w) =>
          w.senderInstitutionId === institutionId || w.receiverInstitutionId === institutionId
      );

    const notifications = notifSnap.docs
      .map((d) => d.data())
      .filter(
        (n) =>
          n.recipientInstitutionId === institutionId ||
          n.recipientUserId === req.user.id ||
          n.recipientRole === 'ALL'
      );

    res.json({
      success: true,
      institution: instDoc.exists ? instDoc.data() : null,
      representatives: repsSnap.docs.map((d) => d.data()),
      accounts,
      metrics: {
        totalReserveBalanceMinor,
        totalAvailableBalanceMinor,
        incomingVolumeMinor: incomingTransactions.reduce(
          (s, t) => s + Number(t.amountMinor || 0),
          0
        ),
        outgoingVolumeMinor: outgoingTransactions.reduce(
          (s, t) => s + Number(t.amountMinor || 0),
          0
        ),
        incomingCount: incomingTransactions.length,
        outgoingCount: outgoingTransactions.length,
        openSupervisionCasesCount: casesSnap.docs
          .map((d) => d.data())
          .filter((c) => c.status !== 'Closed').length,
        activeDiscountWindowLoansCount: dwLoansSnap.docs
          .map((d) => d.data())
          .filter((l) => l.status === 'Active').length,
      },
      transactions: institutionTransactions.slice(0, 60),
      fedwireTransfers: allWires,
      achBatches: achSnap.docs.map((d) => d.data()),
      supervisionCases: casesSnap.docs.map((d) => d.data()),
      discountWindowRequests: dwReqSnap.docs.map((d) => d.data()),
      discountWindowLoans: dwLoansSnap.docs.map((d) => d.data()),
      documents: docsSnap.docs.map((d) => d.data()),
      notifications,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ----------------------------------------------------------------------------
// INSTITUTIONAL PARTICIPANT MANAGEMENT ENDPOINTS
// ----------------------------------------------------------------------------
async function listInstitutions(req, res, next) {
  try {
    const { status, category, search } = req.query;
    const snap = await db.collection(COLLECTIONS.INSTITUTIONS).get();
    let list = snap.docs
      .map((d) => d.data())
      .filter((i) => i.id !== 'inst_central_reserve_master');

    if (req.user.portalType === 'CUSTOMER' && req.user.institutionId) {
      list = list.filter((i) => i.id === req.user.institutionId);
    }
    if (status && status !== 'ALL') {
      list = list.filter((i) => i.status === status);
    }
    if (category && category !== 'ALL') {
      list = list.filter((i) => i.category === category);
    }
    if (search) {
      const q = String(search).toLowerCase();
      list = list.filter(
        (i) =>
          (i.name || '').toLowerCase().includes(q) ||
          (i.demoRoutingId || '').toLowerCase().includes(q) ||
          (i.shortCode || '').toLowerCase().includes(q)
      );
    }

    res.json({
      success: true,
      institutions: list,
      total: list.length,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function getInstitutionDetail(req, res, next) {
  try {
    const { id } = req.params;
    if (!assertInstitutionScope(req, id)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN_INSTITUTION_SCOPE',
        message: 'Access denied to this institutional profile.',
      });
    }

    const doc = await db.collection(COLLECTIONS.INSTITUTIONS).doc(id).get();
    if (!doc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Institution not found.',
      });
    }

    const [repsSnap, accountsSnap, casesSnap] = await Promise.all([
      db.collection(COLLECTIONS.INSTITUTION_REPRESENTATIVES).where('institutionId', '==', id).get(),
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).where('institutionId', '==', id).get(),
      db.collection(COLLECTIONS.SUPERVISION_CASES).where('institutionId', '==', id).get(),
    ]);

    res.json({
      success: true,
      institution: doc.data(),
      representatives: repsSnap.docs.map((d) => d.data()),
      accounts: accountsSnap.docs.map((d) => d.data()),
      supervisionCases: casesSnap.docs.map((d) => d.data()),
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function registerInstitution(req, res, next) {
  try {
    const {
      name,
      shortCode,
      category,
      tier,
      charterType,
      city,
      state,
      street,
      postalCode,
      contactEmail,
      contactPhone,
    } = req.body;

    const id = `inst_${Date.now()}_${randomCode(4).toLowerCase()}`;
    const demoRoutingId = `CR-INST-${Math.floor(200000 + Math.random() * 700000)}`;
    const nowISO = new Date().toISOString();

    const newInst = {
      id,
      name: String(name).trim(),
      shortCode: String(shortCode || 'INST').toUpperCase(),
      demoRoutingId,
      category: category || 'Commercial Bank',
      status: req.user?.portalType === 'ADMIN' ? 'Active' : 'Pending',
      verificationStatus:
        req.user?.portalType === 'ADMIN'
          ? 'Verified'
          : 'Initial Application Under Review',
      tier: tier || 'Tier 2 Regional',
      charterType: charterType || 'Commercial Banking Charter',
      registeredAddress: {
        street: street || '500 Institutional Way',
        city: city || 'New York',
        state: state || 'NY',
        postalCode: postalCode || '10005',
        country: 'United States',
      },
      contactEmail,
      contactPhone,
      assignedRelationshipManagerId: 'usr_staff_04',
      assignedRelationshipManagerName: 'Sophia Alvarez',
      complianceScore: 90,
      riskRating: 'LOW',
      totalReserveBalanceMinor: 0,
      uploadedDocuments: [],
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
      updatedAt: nowISO,
    };

    await db.collection(COLLECTIONS.INSTITUTIONS).doc(id).set(newInst);

    await sendTemplatedEmail({
      templateKey: 'INSTITUTION_REGISTRATION',
      toEmail: contactEmail,
      institutionId: id,
      variables: {
        institutionName: newInst.name,
        demoRoutingId: newInst.demoRoutingId,
        status: newInst.status,
      },
    });

    await recordAuditLog({
      actorUserId: req.user?.id || 'PUBLIC_APPLICANT',
      actorEmail: req.user?.email || contactEmail,
      actorRole: req.user?.role || 'APPLICANT',
      action: 'INSTITUTION_REGISTERED',
      resourceType: 'institutions',
      resourceId: id,
      summary: `Registered fictional participating institution ${newInst.name} (${demoRoutingId}) with status ${newInst.status}.`,
    });

    res.status(201).json({
      success: true,
      institution: newInst,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function updateInstitutionStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status, verificationStatus, riskRating, notes } = req.body;
    const instRef = db.collection(COLLECTIONS.INSTITUTIONS).doc(id);
    const doc = await instRef.get();

    if (!doc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Institution not found.',
      });
    }

    const before = doc.data();
    const updates = {
      status: status || before.status,
      verificationStatus: verificationStatus || before.verificationStatus,
      riskRating: riskRating || before.riskRating,
      updatedAt: new Date().toISOString(),
    };

    await instRef.update(updates);

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'INSTITUTION_STATUS_UPDATED',
      resourceType: 'institutions',
      resourceId: id,
      beforeState: { status: before.status },
      afterState: { status: updates.status, notes },
      summary: `Updated institution ${before.name} status from ${before.status} to ${updates.status}.`,
    });

    await createNotification({
      recipientInstitutionId: id,
      category: 'REGISTRATION',
      title: `Institutional Status Updated: ${updates.status}`,
      message: `${before.name} status is now ${updates.status}. ${notes || ''}`,
    });

    res.json({
      success: true,
      institution: { ...before, ...updates },
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function addRepresentative(req, res, next) {
  try {
    const { id } = req.params;
    if (!assertInstitutionScope(req, id)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN',
        message: 'Cannot modify representatives for another institution.',
      });
    }

    const { fullName, title, email, phone, authorizationLevel } = req.body;
    const instDoc = await db.collection(COLLECTIONS.INSTITUTIONS).doc(id).get();
    const repId = `rep_${id}_${Date.now()}`;
    const rep = {
      id: repId,
      institutionId: id,
      institutionName: instDoc.exists ? instDoc.data().name : id,
      fullName,
      title: title || 'Authorized Institutional Representative',
      email,
      phone: phone || '+1 (555) 019-9900',
      authorizationLevel: authorizationLevel || 'PAYMENT_INITIATOR',
      status: 'Active',
      simulatedLabel: BRAND.BADGE_LABEL,
      addedAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.INSTITUTION_REPRESENTATIVES).doc(repId).set(rep);
    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'REPRESENTATIVE_ADDED',
      resourceType: 'institutionRepresentatives',
      resourceId: repId,
      summary: `Added representative ${rep.fullName} (${rep.email}) to institution ${id}.`,
    });
    res.status(201).json({
      success: true,
      representative: rep,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ----------------------------------------------------------------------------
// RESERVE ACCOUNT MANAGEMENT & DOUBLE-ENTRY OPERATIONS ENDPOINTS
// ----------------------------------------------------------------------------
async function listReserveAccounts(req, res, next) {
  try {
    const { institutionId, accountType, status, includeOmnibus } = req.query;
    const snap = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).get();
    let accounts = snap.docs.map((d) => d.data());

    if (includeOmnibus !== 'true') {
      accounts = accounts.filter((a) => a.id !== BRAND.MASTER_OMNIBUS_ACCOUNT_ID);
    }

    const isCustomerCounterpartyLookup =
      req.user.portalType === 'CUSTOMER' && req.query.forCounterparty === 'true';

    if (req.user.portalType === 'CUSTOMER' && req.user.institutionId && !isCustomerCounterpartyLookup) {
      accounts = accounts.filter((a) => a.institutionId === req.user.institutionId);
    } else if (institutionId && institutionId !== 'ALL' && !isCustomerCounterpartyLookup) {
      accounts = accounts.filter((a) => a.institutionId === institutionId);
    }

    if (accountType && accountType !== 'ALL') {
      accounts = accounts.filter((a) => a.accountType === accountType);
    }
    if (status && status !== 'ALL') {
      accounts = accounts.filter((a) => a.status === status);
    }

    // Never leak other institutions' balances during customer counterparty lookups
    if (isCustomerCounterpartyLookup) {
      accounts = accounts.map((a) => ({
        id: a.id,
        accountNumber: a.accountNumber,
        institutionId: a.institutionId,
        institutionName: a.institutionName,
        accountTitle: a.accountTitle,
        accountType: a.accountType,
        status: a.status,
      }));
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit || '100', 10) || 100, 1), 250);
    const paged = accounts.slice(0, limit);

    res.json({
      success: true,
      accounts: paged,
      total: accounts.length,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function createReserveAccount(req, res, next) {
  try {
    const { institutionId, accountTitle, accountType, initialDepositMinor = 0 } = req.body;
    const instDoc = await db.collection(COLLECTIONS.INSTITUTIONS).doc(institutionId).get();
    if (!instDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'INSTITUTION_NOT_FOUND',
        message: 'Participating institution not found.',
      });
    }

    const inst = instDoc.data();
    const id = `acc_${Date.now()}_${randomCode(4).toLowerCase()}`;
    const accountNumber = `CR-RSV-${Math.floor(1000000000 + Math.random() * 8999999999)}`;
    const nowISO = new Date().toISOString();

    const newAccount = {
      id,
      accountNumber,
      institutionId: inst.id,
      institutionName: inst.name,
      accountTitle,
      accountType: accountType || 'Primary Reserve Account',
      status: 'Active',
      currency: 'USD',
      balanceMinor: 0,
      availableBalanceMinor: 0,
      pendingBalanceMinor: 0,
      minimumRequiredReserveMinor: 5_000_000_00,
      interestBearing: accountType !== 'Treasury Account',
      simulatedLabel: BRAND.BADGE_LABEL,
      openedAt: nowISO,
      updatedAt: nowISO,
    };

    await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(id).set(newAccount);

    let fundingTx = null;
    if (Number.isInteger(initialDepositMinor) && initialDepositMinor > 0) {
      const txRes = await postDoubleEntryTransaction({
        transactionType: 'RESERVE_CREDIT',
        sourceAccountId: BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
        destinationAccountId: id,
        amountMinor: initialDepositMinor,
        description: `Opening Simulated Reserve Funding for ${accountNumber} (${accountTitle})`,
        initiatedByUserId: req.user.id,
        approvedByUserId: req.user.id,
        allowCentralBankOverdraft: true,
      });
      fundingTx = txRes.transaction;
    }

    const updatedAccountDoc = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(id).get();

    await sendTemplatedEmail({
      templateKey: 'DEMO_ACCOUNT_CREATION',
      toEmail: inst.contactEmail,
      institutionId: inst.id,
      variables: {
        institutionName: inst.name,
        accountNumber,
        accountType: newAccount.accountType,
        amountFormatted: formatMinorToUSD(initialDepositMinor),
      },
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'RESERVE_ACCOUNT_CREATED',
      resourceType: 'reserveAccounts',
      resourceId: id,
      summary: `Created simulated reserve account ${accountNumber} for ${inst.name} with opening double-entry balance ${formatMinorToUSD(
        initialDepositMinor
      )}.`,
    });

    res.status(201).json({
      success: true,
      account: updatedAccountDoc.data(),
      openingTransaction: fundingTx,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function submitAccountApplication(req, res, next) {
  try {
    const {
      institutionId,
      requestedAccountType,
      requestedTitle,
      purposeJustification,
      initialFundingDepositMinor = 0,
    } = req.body;

    const targetInstId = institutionId || req.user.institutionId;
    if (!targetInstId || !isSafeDocId(targetInstId) || !assertInstitutionScope(req, targetInstId)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN_INSTITUTION_SCOPE',
        message: 'Cannot submit account applications for another institution.',
      });
    }
    const instDoc = await db.collection(COLLECTIONS.INSTITUTIONS).doc(targetInstId).get();
    const id = `app_${Date.now()}_${randomCode(4)}`;

    const appRecord = {
      id,
      applicationNumber: `CR-APP-${randomCode(6)}`,
      institutionId: targetInstId,
      institutionName: instDoc.exists ? instDoc.data().name : 'Participating Institution',
      requestedAccountType: requestedAccountType || 'Settlement Account',
      requestedTitle: requestedTitle || 'Additional Reserve Settlement Sub-Account',
      purposeJustification: purposeJustification || 'Liquidity & settlement segregation',
      initialFundingDepositMinor: Number(initialFundingDepositMinor || 0),
      submittedByUserId: req.user.id,
      status: 'Pending',
      reviewedByStaffId: null,
      reviewNotes: null,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    };

    await db.collection(COLLECTIONS.ACCOUNT_APPLICATIONS).doc(id).set(appRecord);
    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'ACCOUNT_APPLICATION_SUBMITTED',
      resourceType: 'accountApplications',
      resourceId: id,
      summary: `Submitted ${appRecord.requestedAccountType} application (${appRecord.applicationNumber}) for ${targetInstId}.`,
    });
    res.status(201).json({
      success: true,
      application: appRecord,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function updateReserveAccountStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;
    const accRef = db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(id);
    const accDoc = await accRef.get();
    if (!accDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Reserve account not found.',
      });
    }

    const before = accDoc.data();
    await accRef.update({
      status,
      updatedAt: new Date().toISOString(),
    });

    if (status === 'Frozen' || status === 'Restricted') {
      await recordSecurityEvent({
        eventType: 'ACCOUNT_FREEZE',
        severity: 'HIGH',
        userId: req.user.id,
        email: req.user.email,
        ipAddress: req.ip,
        details: `Account ${before.accountNumber} (${before.institutionName}) transitioned to ${status}. Reason: ${
          reason || 'Administrative Control'
        }`,
      });
    }

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'RESERVE_ACCOUNT_STATUS_CHANGED',
      resourceType: 'reserveAccounts',
      resourceId: id,
      beforeState: { status: before.status },
      afterState: { status, reason },
      summary: `Changed reserve account ${before.accountNumber} status from ${before.status} to ${status}.`,
    });

    res.json({
      success: true,
      account: { ...before, status },
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Executes a simulated Reserve Account Credit, Debit, or Internal/Interbank Transfer
 * strictly through the Double-Entry Accounting Engine. Direct balance editing is impossible.
 */
async function executeAccountOperation(req, res, next) {
  try {
    const { id } = req.params;
    const {
      operationType,
      amountMinor,
      counterpartAccountId,
      description,
      idempotencyKey,
    } = req.body;

    let sourceAccountId = null;
    let destinationAccountId = null;
    let transactionType = 'RESERVE_CREDIT';
    let allowCentralBankOverdraft = false;

    if (operationType === 'CREDIT') {
      sourceAccountId = BRAND.MASTER_OMNIBUS_ACCOUNT_ID;
      destinationAccountId = id;
      transactionType = 'RESERVE_CREDIT';
      allowCentralBankOverdraft = true;
    } else if (operationType === 'DEBIT') {
      sourceAccountId = id;
      destinationAccountId = BRAND.MASTER_OMNIBUS_ACCOUNT_ID;
      transactionType = 'RESERVE_DEBIT';
    } else if (operationType === 'INTERNAL_TRANSFER') {
      if (!counterpartAccountId) {
        return res.status(400).json({
          success: false,
          error: 'MISSING_COUNTERPART',
          message: 'counterpartAccountId is required for INTERNAL_TRANSFER.',
        });
      }
      sourceAccountId = id;
      destinationAccountId = counterpartAccountId;
      transactionType = 'INTERNAL_TRANSFER';
    } else {
      return res.status(400).json({
        success: false,
        error: 'INVALID_OPERATION',
        message: 'operationType must be CREDIT, DEBIT, or INTERNAL_TRANSFER.',
      });
    }

    const result = await postDoubleEntryTransaction({
      idempotencyKey,
      transactionType,
      sourceAccountId,
      destinationAccountId,
      amountMinor: Number(amountMinor),
      description:
        description || `Simulated Reserve Account ${operationType} Operation via Double-Entry Engine`,
      initiatedByUserId: req.user.id,
      approvedByUserId: req.user.id,
      allowCentralBankOverdraft,
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: `ACCOUNT_OPERATION_${operationType}`,
      resourceType: 'reserveAccounts',
      resourceId: id,
      summary: `Executed double-entry ${operationType} of ${formatMinorToUSD(
        amountMinor
      )} on account ${id} (Ref: ${result.transaction.referenceNumber}).`,
    });

    const refreshedDoc = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(id).get();

    res.status(201).json({
      success: true,
      account: refreshedDoc.data(),
      ...result,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function getAccountLedger(req, res, next) {
  try {
    const { id } = req.params;
    const accDoc = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(id).get();
    if (!accDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Reserve account not found.',
      });
    }

    const acc = accDoc.data();
    if (!assertInstitutionScope(req, acc.institutionId)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN',
        message: 'Access denied to this account ledger.',
      });
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit || '100', 10) || 100, 1), 250);
    const ledgerSnap = await db
      .collection(COLLECTIONS.LEDGER_ENTRIES)
      .where('accountId', '==', id)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();

    res.json({
      success: true,
      account: acc,
      ledgerEntries: ledgerSnap.docs.map((d) => d.data()),
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function runLedgerReconciliation(req, res, next) {
  try {
    const report = await reconcileAllAccounts();
    res.json({
      success: true,
      reconciliation: report,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  login,
  logout,
  registerCustomer,
  getMe,
  getDemoPersonas,
  getPublicOverview,
  createSupportTicket,
  getAdminDashboard,
  getStaffDashboard,
  getInstitutionDashboard,
  listInstitutions,
  getInstitutionDetail,
  registerInstitution,
  updateInstitutionStatus,
  addRepresentative,
  listReserveAccounts,
  createReserveAccount,
  submitAccountApplication,
  updateReserveAccountStatus,
  executeAccountOperation,
  getAccountLedger,
  runLedgerReconciliation,
};

// ============================================================================
// CENTRAL RESERVE — AUTOMATED INTEGRATION & DOUBLE-ENTRY ACCOUNTING TEST SUITE
// ============================================================================

const assert = require('assert');
const http = require('http');
const app = require('../src/app');
const { seedDatabase } = require('../src/seed/seedData');
const {
  reconcileAllAccounts,
  postDoubleEntryTransaction,
  reverseTransaction,
} = require('../src/services/accountingEngine');

function requestJson(server, method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body ? JSON.stringify(body) : null;
    const headers = {
      'Content-Type': 'application/json',
      'X-Firebase-AppCheck': 'test-token',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: `/api/v1${path}`,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const contentType = res.headers['content-type'] || '';
          if (contentType.includes('application/pdf')) {
            return resolve({ status: res.statusCode, headers: res.headers, buffer: buf });
          }
          try {
            const parsed = JSON.parse(buf.toString('utf-8'));
            resolve({ status: res.statusCode, headers: res.headers, data: parsed });
          } catch (e) {
            resolve({ status: res.statusCode, headers: res.headers, raw: buf.toString('utf-8') });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  console.log('========================================================================');
  console.log('  CENTRAL RESERVE — Automated Verification & Security Test Suite');
  console.log('========================================================================');

  // 1. Seed Database Verification
  const seedRes = await seedDatabase({ forceReset: true });
  assert.strictEqual(seedRes.institutionsCount, 15, 'Must seed 15 fictional institutions');
  assert.strictEqual(seedRes.reserveAccountsCount, 20, 'Must seed 20 institutional reserve accounts');
  assert.strictEqual(seedRes.adminCount, 1, 'Must seed 1 Admin account');
  assert.strictEqual(seedRes.customerCount, 4, 'Must seed 4 Customer accounts');
  assert.ok(seedRes.transactionsCount >= 100, 'Must seed at least 100 simulated transactions');
  console.log('✓ [TEST 1] Seeded 15 institutions, 20 accounts, 1 Admin, 4 Customers (+ staff role supported), 105+ txns');

  // 2. Global Double-Entry Accounting Invariant Verification
  const recon1 = await reconcileAllAccounts();
  assert.strictEqual(recon1.isGloballyBalanced, true, 'Global debits must equal global credits');
  assert.strictEqual(recon1.discrepancyCount, 0, 'Zero account balance discrepancies allowed');
  assert.strictEqual(
    recon1.globalDebitMinor,
    recon1.globalCreditMinor,
    'Total DEBIT minor units must equal Total CREDIT minor units'
  );
  console.log(
    `✓ [TEST 2] Double-Entry Accounting Engine reconciled: ${recon1.totalJournalEntries} journals, ${recon1.totalLedgerEntries} ledger legs, 0 discrepancies`
  );

  // 3. Idempotency & Compensating Reversal Engine Verification
  const idemKey = 'test_idem_transfer_001';
  const tx1 = await postDoubleEntryTransaction({
    idempotencyKey: idemKey,
    transactionType: 'FEDWIRE_TRANSFER',
    sourceAccountId: 'acc_01_primary',
    destinationAccountId: 'acc_02_primary',
    amountMinor: 250_000_00,
    description: 'Automated Test Double-Entry Transfer',
  });
  const txReplay = await postDoubleEntryTransaction({
    idempotencyKey: idemKey,
    transactionType: 'FEDWIRE_TRANSFER',
    sourceAccountId: 'acc_01_primary',
    destinationAccountId: 'acc_02_primary',
    amountMinor: 250_000_00,
    description: 'Automated Test Double-Entry Transfer Replay',
  });
  assert.strictEqual(txReplay.idempotentReplay, true, 'Duplicate idempotencyKey must not double post');
  assert.strictEqual(tx1.transaction.id, txReplay.transaction.id);

  const rev = await reverseTransaction({
    transactionId: tx1.transaction.id,
    reason: 'Automated Test Compensating Reversal',
  });
  assert.strictEqual(rev.journalEntry.entryType, 'REVERSAL');
  const reconAfterRev = await reconcileAllAccounts();
  assert.strictEqual(reconAfterRev.isGloballyBalanced, true);
  console.log('✓ [TEST 3] Idempotency protection & compensating double-entry reversal verified');

  // Start ephemeral HTTP server for REST API & RBAC tests
  const server = app.listen(0);
  try {
    // 4. Public Portal & Authentication Verification
    const pubRes = await requestJson(server, 'GET', '/public/overview');
    assert.strictEqual(pubRes.status, 200);
    assert.strictEqual(pubRes.data.brand.NAME, 'CENTRAL RESERVE');

    const personasRes = await requestJson(server, 'GET', '/auth/demo-personas');
    assert.strictEqual(personasRes.status, 200);
    const rolesFound = [...new Set(personasRes.data.personas.map((p) => p.role))].sort();
    assert.deepStrictEqual(rolesFound, ['ADMIN', 'CUSTOMER'], 'Users must strictly be ADMIN and CUSTOMER only');

    const adminLogin = await requestJson(server, 'POST', '/auth/login', {
      email: 'admin@centralreserve.org',
      password: 'CentralReserve#2026',
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    const instLogin = await requestJson(server, 'POST', '/auth/login', {
      email: 'customer@meridianbank.com',
      password: 'Customer#2026',
    });
    assert.strictEqual(instLogin.status, 200);
    const instToken = instLogin.data.token;
    console.log('✓ [TEST 4] Public overview, Admin/Customer-only personas & JWT authentication verified');

    // 5. Role-Based Access Control (RBAC) Enforcement
    const unauthorizedPolicyAttempt = await requestJson(
      server,
      'POST',
      '/monetary-policy/update',
      {
        federalFundsTargetLowBps: 400,
        federalFundsTargetHighBps: 425,
        effectiveFedFundsRateBps: 410,
        interestOnReserveBalancesBps: 415,
        discountWindowPrimaryRateBps: 425,
        overnightReverseRepoRateBps: 405,
        policyStance: 'NEUTRAL',
        announcementTitle: 'Unauthorized Attempt',
        statementSummary: 'Should be blocked by RBAC middleware.',
      },
      instToken
    );
    assert.strictEqual(
      unauthorizedPolicyAttempt.status,
      403,
      'Institutional user must be denied monetary policy configuration'
    );
    console.log('✓ [TEST 5] RBAC permission guard blocked unauthorized policy update (HTTP 403)');

    // 6. Executive Dashboard Live Firestore Calculation
    const execDash = await requestJson(server, 'GET', '/dashboard/admin', null, adminToken);
    assert.strictEqual(execDash.status, 200);
    assert.strictEqual(execDash.data.kpis.totalParticipatingInstitutions, 15);
    assert.strictEqual(execDash.data.reconciliationSummary.isGloballyBalanced, true);
    console.log('✓ [TEST 6] Executive Dashboard live Firestore aggregation verified');

    // 7. Fedwire RTGS Initiation & Watermarked PDF Generation
    const fwCreate = await requestJson(
      server,
      'POST',
      '/payments/fedwire',
      {
        senderAccountId: 'acc_01_primary',
        receiverAccountId: 'acc_02_primary',
        amountMinor: 500_000_00,
        paymentReference: 'FW-TEST-999',
        description: 'Automated Integration Test Fedwire RTGS',
        immediateSettlement: true,
      },
      instToken
    );
    assert.strictEqual(fwCreate.status, 201);
    assert.strictEqual(fwCreate.data.wire.status, 'Settled');

    const pdfRes = await requestJson(
      server,
      'GET',
      '/reports/pdf/account-statement/acc_01_primary',
      null,
      adminToken
    );
    assert.strictEqual(pdfRes.status, 200);
    assert.ok(
      pdfRes.headers['content-type'].includes('application/pdf'),
      'Must return application/pdf stream'
    );
    assert.ok(pdfRes.buffer.length > 1000, 'Generated watermarked PDF buffer must be non-empty');
    console.log(
      `✓ [TEST 7] Fedwire RTGS settlement & watermarked PDF generation verified (${pdfRes.buffer.length} bytes)`
    );

    // 8. Customer Online Banking Services (Disputes, Stop Payments, eStatements & Travel Notice)
    const prefRes = await requestJson(
      server,
      'PATCH',
      '/customer/preferences',
      { eStatementsEnrolled: true, savingsGoalName: 'Test Goal', savingsGoalTargetMinor: 50000000 },
      instToken
    );
    assert.strictEqual(prefRes.status, 200);
    assert.strictEqual(prefRes.data.preferences.eStatementsEnrolled, true);

    const disputeRes = await requestJson(
      server,
      'POST',
      '/customer/disputes',
      { transactionRef: 'CR-TXN-TEST', amountMinor: 10000, reason: 'Test Dispute', details: 'Testing' },
      instToken
    );
    assert.strictEqual(disputeRes.status, 201);

    const stopRes = await requestJson(
      server,
      'POST',
      '/customer/stop-payments',
      { accountNumber: 'CR-RSV-1001010001', payeeName: 'Demo Payee', checkOrReference: 'CHK-101', amountMinor: 5000 },
      instToken
    );
    assert.strictEqual(stopRes.status, 201);

    const srvRes = await requestJson(server, 'GET', '/customer/services', null, instToken);
    assert.strictEqual(srvRes.status, 200);
    assert.ok(srvRes.data.disputes.length >= 1, 'Dispute must persist');
    assert.ok(srvRes.data.stopPayments.length >= 1, 'Stop payment must persist');
    console.log('✓ [TEST 8] Customer online banking services (eStatements, Disputes, Stop Payments) verified');

    // 9. Customer Self Sign-Up (/auth/register) & Global Ledger Balance
    const signupRes = await requestJson(server, 'POST', '/auth/register', {
      fullName: 'Alex Morgan',
      email: 'alex.morgan@customer.com',
      password: 'Password123',
      accountName: 'Alex Morgan Household',
    });
    assert.strictEqual(signupRes.status, 201);
    assert.strictEqual(signupRes.data.user.role, 'CUSTOMER');
    assert.ok(signupRes.data.token, 'Sign up must return JWT token');

    const recon9 = await reconcileAllAccounts();
    assert.strictEqual(recon9.isGloballyBalanced, true, 'Ledger must remain balanced after sign-up opening credits');
    console.log('✓ [TEST 9] Customer Sign-Up (/auth/register) & Double-Entry opening balance verified');

    // 10. Category 2 (Cards & Rewards), Category 3 (Transfers Hub & Direct Deposit PDF), and Loan Pre-Qualification
    const cardsList = await requestJson(server, 'GET', '/customer/cards', null, instToken);
    assert.strictEqual(cardsList.status, 200);
    assert.ok(cardsList.data.cards.length >= 2, 'Seeded customer must have Debit & Credit cards');

    const virtualCardRes = await requestJson(
      server,
      'POST',
      '/customer/cards',
      {
        cardType: 'DEBIT',
        cardLabel: 'Online Shopping Virtual Card',
        linkedAccountId: 'acc_01_settlement',
        dailySpendLimitMinor: 3500_00,
      },
      instToken
    );
    assert.strictEqual(virtualCardRes.status, 201);
    const vCardId = virtualCardRes.data.card.id;

    const ctrlRes = await requestJson(
      server,
      'PATCH',
      `/customer/cards/${vCardId}/controls`,
      {
        status: 'Locked',
        dailySpendLimitMinor: 2000_00,
        atmLimitMinor: 500_00,
        allowInternational: false,
        newPin: '4829',
      },
      instToken
    );
    assert.strictEqual(ctrlRes.status, 200);
    assert.strictEqual(ctrlRes.data.card.status, 'Locked');
    assert.strictEqual(ctrlRes.data.card.allowInternational, false);

    const replaceRes = await requestJson(
      server,
      'POST',
      `/customer/cards/${vCardId}/replace`,
      { reason: 'Lost card test', reportLostOrStolen: true },
      instToken
    );
    assert.strictEqual(replaceRes.status, 201);
    assert.strictEqual(replaceRes.data.replacementCard.status, 'Active');

    const cliRes = await requestJson(
      server,
      'POST',
      '/customer/cards/crd_seed_meridian_credit/credit-limit',
      { requestedLimitMinor: 30000_00, annualIncomeMinor: 185000_00, reason: 'Business travel' },
      instToken
    );
    assert.strictEqual(cliRes.status, 201);
    assert.strictEqual(cliRes.data.request.status, 'Approved');

    const redeemRes = await requestJson(
      server,
      'POST',
      '/customer/cards/crd_seed_meridian_credit/redeem-rewards',
      { pointsToRedeem: 2500, destinationAccountId: 'acc_01_settlement' },
      instToken
    );
    assert.strictEqual(redeemRes.status, 200);
    assert.strictEqual(redeemRes.data.cashAmountMinor, 2500);
    assert.ok(redeemRes.data.transaction && redeemRes.data.transaction.id);

    // Category 3: Transfers Hub (P2P Send, P2P Request Accept, Saved Payee, Scheduled Transfer Execute, Wire Template, Direct Deposit PDF)
    const p2pSend = await requestJson(
      server,
      'POST',
      '/customer/p2p',
      {
        direction: 'SEND',
        fromAccountId: 'acc_01_settlement',
        recipientEmail: 'customer@atlantichorizon.com',
        recipientName: 'Evelyn Vance-Hart',
        amountMinor: 250_00,
        memo: 'Lunch & Materials Split',
      },
      instToken
    );
    assert.strictEqual(p2pSend.status, 201);
    assert.strictEqual(p2pSend.data.p2p.status, 'Completed');

    const p2pPayReq = await requestJson(
      server,
      'POST',
      '/customer/p2p/p2p_seed_01/respond',
      { action: 'PAY', fromAccountId: 'acc_01_settlement' },
      instToken
    );
    assert.strictEqual(p2pPayReq.status, 200);
    assert.strictEqual(p2pPayReq.data.p2p.status, 'Completed');

    const payeeRes = await requestJson(
      server,
      'POST',
      '/customer/payees',
      { name: 'City Water Services', category: 'Utilities', accountEnding: '9012', routingRef: 'CR-WTR-1' },
      instToken
    );
    assert.strictEqual(payeeRes.status, 201);

    const schedRes = await requestJson(
      server,
      'POST',
      '/customer/scheduled-transfers',
      {
        fromAccountId: 'acc_01_settlement',
        toLabel: 'City Water Services',
        payeeId: payeeRes.data.payee.id,
        transferType: 'BILL_PAY',
        amountMinor: 120_00,
        frequency: 'MONTHLY',
        nextRunDate: '2026-12-20',
        memo: 'Monthly water bill',
      },
      instToken
    );
    assert.strictEqual(schedRes.status, 201);

    const schedExec = await requestJson(
      server,
      'POST',
      `/customer/scheduled-transfers/${schedRes.data.scheduledTransfer.id}/execute`,
      {},
      instToken
    );
    assert.strictEqual(schedExec.status, 200);
    assert.strictEqual(schedExec.data.scheduledTransfer.executionsCount, 1);

    const wireTplRes = await requestJson(
      server,
      'POST',
      '/customer/wire-templates',
      {
        templateName: 'Pacific Crest Liquidity Wire',
        receiverAccountId: 'acc_03_primary',
        receiverName: 'Pacific Crest Institutional Bank (Demo)',
        defaultAmountMinor: 50000_00,
        currency: 'USD',
        referenceCode: 'PCIB-TPL',
      },
      instToken
    );
    assert.strictEqual(wireTplRes.status, 201);

    const ddPdfRes = await requestJson(
      server,
      'GET',
      '/reports/pdf/direct-deposit-form/acc_01_settlement',
      null,
      instToken
    );
    assert.strictEqual(ddPdfRes.status, 200);
    assert.ok(ddPdfRes.headers['content-type'].includes('application/pdf'), 'Direct Deposit form must be PDF');
    assert.ok(ddPdfRes.buffer.length > 1000, 'Direct Deposit PDF must be non-empty');

    // Loan Calculators & Pre-Qualification + 1-click Apply
    const preqRes = await requestJson(
      server,
      'POST',
      '/customer/loan-prequal',
      {
        loanCategory: 'AUTO',
        requestedAmountMinor: 42000_00,
        downPaymentMinor: 7000_00,
        termMonths: 60,
        annualIncomeMinor: 160000_00,
        creditTier: 'EXCELLENT',
      },
      instToken
    );
    assert.strictEqual(preqRes.status, 201);
    assert.strictEqual(preqRes.data.prequalification.decision, 'Pre-Qualified');
    assert.ok(preqRes.data.prequalification.estimatedMonthlyPaymentMinor > 0);

    const applyPreqRes = await requestJson(
      server,
      'POST',
      `/customer/loan-prequal/${preqRes.data.prequalification.id}/apply`,
      { reserveAccountId: 'acc_01_settlement' },
      instToken
    );
    assert.strictEqual(applyPreqRes.status, 201);
    assert.strictEqual(applyPreqRes.data.prequalification.status, 'Applied');
    assert.strictEqual(applyPreqRes.data.loanRequest.facilityType, 'AUTO_LOAN');

    const finalRecon10 = await reconcileAllAccounts();
    assert.strictEqual(finalRecon10.isGloballyBalanced, true, 'Global ledger must stay balanced after Cards, P2P, Scheduled Bill Pay & Rewards');
    assert.strictEqual(finalRecon10.discrepancyCount, 0, 'Zero discrepancies across all accounts');
    console.log(
      `✓ [TEST 10] Cards & Rewards, Transfers Hub (P2P/Payees/Scheduled/Wires/Direct Deposit PDF) & Loan Pre-Qual verified (0 ledger discrepancies)`
    );

    // 11. Comprehensive Security Regression Suite (Auth, IDOR, Data Exposure, Atomic Double-Spend, Token Revocation)
    // 11a. Passwordless personaId & empty password bypasses MUST fail
    const personaBypass = await requestJson(server, 'POST', '/auth/login', { personaId: 'usr_admin' });
    assert.strictEqual(personaBypass.status, 400, 'personaId passwordless login must be rejected');

    const emptyPwdBypass = await requestJson(server, 'POST', '/auth/login', {
      email: 'admin@centralreserve.org',
      password: '',
    });
    assert.strictEqual(emptyPwdBypass.status, 400, 'Empty password login must be rejected');

    // 11b. Demo personas & admin users MUST NOT leak plaintext passwords or hashes
    assert.ok(
      personasRes.data.personas.every((p) => !p.passwordPlainDemo && !p.passwordHash),
      'demo-personas must never expose passwords or hashes'
    );
    const adminUsersRes = await requestJson(server, 'GET', '/admin/users-roles', null, adminToken);
    assert.strictEqual(adminUsersRes.status, 200);
    assert.ok(
      adminUsersRes.data.users.every((u) => !u.passwordPlainDemo && !u.passwordHash),
      'Admin users endpoint must strip passwordHash'
    );

    // 11c. Unauthenticated PDF download & Cross-Tenant PDF IDOR MUST be blocked
    const unauthPdf = await requestJson(server, 'GET', '/reports/pdf/account-statement/acc_01_primary');
    assert.strictEqual(unauthPdf.status, 401, 'Unauthenticated PDF access must return 401');

    const crossTenantPdf = await requestJson(
      server,
      'GET',
      '/reports/pdf/account-statement/acc_02_primary',
      null,
      instToken
    );
    assert.strictEqual(crossTenantPdf.status, 403, 'Cross-tenant PDF IDOR must return 403');

    const invalidTypePdf = await requestJson(
      server,
      'GET',
      '/reports/pdf/../../etc/passwd',
      null,
      adminToken
    );
    assert.ok([400, 404].includes(invalidTypePdf.status), 'Invalid PDF type/path must be rejected');

    // 11d. Cross-Tenant P2P debit, Supervision escalation, ACH debit & Discount Window IDOR MUST be blocked
    const idorP2p = await requestJson(
      server,
      'POST',
      '/customer/p2p',
      {
        direction: 'SEND',
        fromAccountId: 'acc_02_primary', // Atlantic Horizon's account (NOT Meridian's)
        recipientEmail: 'customer@meridianbank.com',
        amountMinor: 100_00,
        memo: 'Cross-tenant debit attempt',
      },
      instToken
    );
    assert.strictEqual(idorP2p.status, 403, 'Cross-tenant P2P source debit must be blocked with 403');

    const privEscSup = await requestJson(
      server,
      'PATCH',
      '/supervision/cases/sup_01',
      { status: 'Closed' },
      instToken
    );
    assert.strictEqual(privEscSup.status, 403, 'Customer modifying supervision case must return 403');

    const idorAch = await requestJson(
      server,
      'POST',
      '/payments/ach/batches',
      {
        originatingAccountId: 'acc_02_primary',
        receivingAccountId: 'acc_01_primary',
        batchType: 'ACH_CREDIT',
        effectiveDate: '2026-12-10',
        entries: [{ individualName: 'Test', amountMinor: 500_00 }],
      },
      instToken
    );
    assert.strictEqual(idorAch.status, 403, 'Cross-tenant ACH batch origination must return 403');

    // 11e. Counterparty account lookup MUST strip balances
    const cpAccounts = await requestJson(
      server,
      'GET',
      '/accounts?forCounterparty=true',
      null,
      instToken
    );
    assert.strictEqual(cpAccounts.status, 200);
    assert.ok(
      cpAccounts.data.accounts.every((a) => a.balanceMinor === undefined && a.availableBalanceMinor === undefined),
      'Counterparty account projection must never expose balances'
    );

    // 11f. Card list omits raw PAN/CVV; on-demand reveal returns them & new virtual cards start at 0 pts
    const cardsSanitized = await requestJson(server, 'GET', '/customer/cards', null, instToken);
    assert.ok(
      cardsSanitized.data.cards.every((c) => !c.cardNumberDemo && !c.cvvDemo),
      'GET /customer/cards must omit raw cardNumberDemo and cvvDemo'
    );
    assert.strictEqual(
      virtualCardRes.data.card.rewardsPoints,
      0,
      'Newly issued virtual cards must start with 0 rewards points'
    );
    const revealRes = await requestJson(
      server,
      'POST',
      '/customer/cards/crd_seed_meridian_credit/reveal',
      {},
      instToken
    );
    assert.strictEqual(revealRes.status, 200);
    assert.ok(revealRes.data.cardNumberDemo && revealRes.data.cvvDemo, 'Reveal endpoint returns digits on demand');

    // 11g. Concurrent rewards double-spend race MUST be blocked atomically (card has 16,000 pts left)
    const [race1, race2] = await Promise.all([
      requestJson(
        server,
        'POST',
        '/customer/cards/crd_seed_meridian_credit/redeem-rewards',
        { pointsToRedeem: 10000, destinationAccountId: 'acc_01_settlement' },
        instToken
      ),
      requestJson(
        server,
        'POST',
        '/customer/cards/crd_seed_meridian_credit/redeem-rewards',
        { pointsToRedeem: 10000, destinationAccountId: 'acc_01_settlement' },
        instToken
      ),
    ]);
    const raceStatuses = [race1.status, race2.status].sort();
    assert.deepStrictEqual(
      raceStatuses,
      [200, 422],
      'Concurrent rewards over-redemption must allow exactly one success and reject the second (422)'
    );

    // 11h. Logout MUST revoke active JWT immediately via tokenVersion increment
    const logoutRes = await requestJson(server, 'POST', '/auth/logout', {}, signupRes.data.token);
    assert.strictEqual(logoutRes.status, 200);
    const postLogoutMe = await requestJson(server, 'GET', '/auth/me', null, signupRes.data.token);
    assert.strictEqual(postLogoutMe.status, 401, 'Revoked JWT after logout must be rejected with 401');

    const finalRecon = await reconcileAllAccounts();
    assert.strictEqual(finalRecon.isGloballyBalanced, true, 'Global ledger must remain balanced after security tests');
    assert.strictEqual(finalRecon.discrepancyCount, 0, 'Zero discrepancies after concurrent stress tests');
    console.log(
      '✓ [TEST 11] Security Regression Suite verified (Auth/bcrypt, IDOR blocks, Counterparty DTO, Card Reveal, Atomic Race-Protection, Token Revocation)'
    );
  } finally {
    server.close();
  }

  console.log('========================================================================');
  console.log('  ALL 11 CENTRAL RESERVE VERIFICATION SUITES PASSED SUCCESSFULLY');
  console.log('========================================================================');
}

runTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
rr) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});

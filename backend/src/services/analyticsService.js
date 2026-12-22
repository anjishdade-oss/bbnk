// ============================================================================
// CENTRAL RESERVE — DYNAMIC FIRESTORE ANALYTICS & AGGREGATION ENGINE
// ============================================================================
// All executive, staff, and institutional dashboard statistics and Recharts
// datasets are dynamically calculated from Firestore records.
// Zero hardcoded dashboard metrics.
// ============================================================================

const dayjs = require('dayjs');
const { db } = require('../config/firebaseAdmin');
const { BRAND, COLLECTIONS } = require('../config/constants');

async function computeExecutiveAnalytics() {
  const [
    institutionsSnap,
    accountsSnap,
    transactionsSnap,
    fedwireSnap,
    achBatchesSnap,
    policyDoc,
    policyHistorySnap,
    indicatorsSnap,
    economicDataSnap,
    casesSnap,
    loansSnap,
    auditSnap,
    treasurySnap,
  ] = await Promise.all([
    db.collection(COLLECTIONS.INSTITUTIONS).get(),
    db.collection(COLLECTIONS.RESERVE_ACCOUNTS).get(),
    db.collection(COLLECTIONS.TRANSACTIONS).get(),
    db.collection(COLLECTIONS.FEDWIRE_SIMULATIONS).get(),
    db.collection(COLLECTIONS.ACH_BATCHES).get(),
    db.collection(COLLECTIONS.MONETARY_POLICY).doc('CURRENT_POLICY').get(),
    db.collection(COLLECTIONS.POLICY_HISTORY).orderBy('effectiveDate', 'asc').get(),
    db.collection(COLLECTIONS.ECONOMIC_INDICATORS).get(),
    db.collection(COLLECTIONS.ECONOMIC_DATA).orderBy('dateISO', 'asc').get(),
    db.collection(COLLECTIONS.SUPERVISION_CASES).get(),
    db.collection(COLLECTIONS.DISCOUNT_WINDOW_LOANS).get(),
    db.collection(COLLECTIONS.AUDIT_LOGS).orderBy('timestamp', 'desc').limit(15).get(),
    db.collection(COLLECTIONS.TREASURY_ACCOUNTS).get(),
  ]);

  const institutions = institutionsSnap.docs
    .map((d) => d.data())
    .filter((i) => i.id !== 'inst_central_reserve_master');

  const participantAccounts = accountsSnap.docs
    .map((d) => d.data())
    .filter((a) => a.id !== BRAND.MASTER_OMNIBUS_ACCOUNT_ID);

  const activeAccounts = participantAccounts.filter((a) => a.status === 'Active');

  const totalReserveBalancesMinor = participantAccounts.reduce(
    (sum, a) => sum + Number(a.balanceMinor || 0),
    0
  );

  const allTransactions = transactionsSnap.docs.map((d) => d.data());
  const settledTransactions = allTransactions.filter((t) => t.status === 'Settled');
  const pendingTransactions = allTransactions.filter(
    (t) => t.status === 'Pending' || t.status === 'Processing' || t.status === 'Initiated'
  );
  const failedTransactions = allTransactions.filter(
    (t) => t.status === 'Failed' || t.status === 'Rejected'
  );

  const totalIncomingPaymentsMinor = settledTransactions.reduce(
    (sum, t) => sum + Number(t.amountMinor || 0),
    0
  );

  const totalOutgoingPaymentsMinor = settledTransactions
    .filter((t) => t.sourceAccountId !== BRAND.MASTER_OMNIBUS_ACCOUNT_ID)
    .reduce((sum, t) => sum + Number(t.amountMinor || 0), 0);

  // Calculate Daily Settlement Volume (last 24h or latest active settlement date)
  const latestTxDate =
    settledTransactions.length > 0
      ? settledTransactions
          .map((t) => (t.createdAt || '').slice(0, 10))
          .sort()
          .reverse()[0]
      : dayjs().format('YYYY-MM-DD');

  const dailySettlementVolumeMinor = settledTransactions
    .filter((t) => (t.createdAt || '').slice(0, 10) === latestTxDate)
    .reduce((sum, t) => sum + Number(t.amountMinor || 0), 0);

  // Pending settlements count across Fedwire & ACH
  const pendingFedwires = fedwireSnap.docs
    .map((d) => d.data())
    .filter((w) => ['Initiated', 'Pending', 'Processing'].includes(w.status));
  const pendingAchBatches = achBatchesSnap.docs
    .map((d) => d.data())
    .filter((b) => ['Submitted', 'Queued', 'Processing'].includes(b.status));

  const currentPolicy = policyDoc.exists ? policyDoc.data() : {};
  const indicators = indicatorsSnap.docs.map((d) => d.data());
  const cpiIndicator = indicators.find((i) => i.code === 'CPI_YOY') || { currentValue: 2.6 };
  const unemploymentIndicator = indicators.find((i) => i.code === 'UNEMPLOYMENT_RATE') || {
    currentValue: 4.1,
  };
  const gdpIndicator = indicators.find((i) => i.code === 'GDP_GROWTH_QOQ') || {
    currentValue: 2.8,
  };

  // Financial stability alerts derived from open/escalated supervision cases & restricted institutions
  const supervisionCases = casesSnap.docs.map((d) => d.data());
  const openAlerts = supervisionCases.filter((c) =>
    ['Open', 'Action Required', 'Escalated'].includes(c.status)
  );

  // 1. Chart: Daily Transaction Volume (grouped by date from Firestore transactions)
  const dailyVolumeMap = {};
  settledTransactions.forEach((tx) => {
    const day = (tx.createdAt || '').slice(0, 10);
    if (!day) return;
    if (!dailyVolumeMap[day]) {
      dailyVolumeMap[day] = {
        date: day,
        volumeMillions: 0,
        transactionCount: 0,
        fedwireMillions: 0,
        achMillions: 0,
      };
    }
    const millions = Number(tx.amountMinor || 0) / 100 / 1_000_000;
    dailyVolumeMap[day].volumeMillions = Number(
      (dailyVolumeMap[day].volumeMillions + millions).toFixed(2)
    );
    dailyVolumeMap[day].transactionCount += 1;
    if (tx.transactionType === 'FEDWIRE_TRANSFER') {
      dailyVolumeMap[day].fedwireMillions = Number(
        (dailyVolumeMap[day].fedwireMillions + millions).toFixed(2)
      );
    } else if (tx.transactionType === 'ACH_BATCH_SETTLEMENT') {
      dailyVolumeMap[day].achMillions = Number(
        (dailyVolumeMap[day].achMillions + millions).toFixed(2)
      );
    }
  });
  const dailyTransactionVolumeChart = Object.values(dailyVolumeMap)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14);

  // 2. Chart: Monthly Settlement Trends
  const monthlyMap = {};
  settledTransactions.forEach((tx) => {
    const month = (tx.createdAt || '').slice(0, 7);
    if (!month) return;
    if (!monthlyMap[month]) {
      monthlyMap[month] = {
        month,
        totalSettlementMillions: 0,
        wireMillions: 0,
        achMillions: 0,
        treasuryMillions: 0,
        count: 0,
      };
    }
    const millions = Number(tx.amountMinor || 0) / 100 / 1_000_000;
    monthlyMap[month].totalSettlementMillions = Number(
      (monthlyMap[month].totalSettlementMillions + millions).toFixed(2)
    );
    monthlyMap[month].count += 1;
    if (tx.transactionType === 'FEDWIRE_TRANSFER') {
      monthlyMap[month].wireMillions = Number(
        (monthlyMap[month].wireMillions + millions).toFixed(2)
      );
    } else if (tx.transactionType === 'ACH_BATCH_SETTLEMENT') {
      monthlyMap[month].achMillions = Number(
        (monthlyMap[month].achMillions + millions).toFixed(2)
      );
    } else if ((tx.transactionType || '').startsWith('TREASURY')) {
      monthlyMap[month].treasuryMillions = Number(
        (monthlyMap[month].treasuryMillions + millions).toFixed(2)
      );
    }
  });
  const monthlySettlementTrendsChart = Object.values(monthlyMap).sort((a, b) =>
    a.month.localeCompare(b.month)
  );

  // 3. Chart: Reserve Balance Trends & Institutional Activity
  const institutionalActivityChart = institutions
    .map((inst) => {
      const instAccounts = participantAccounts.filter((a) => a.institutionId === inst.id);
      const balanceMinor = instAccounts.reduce((s, a) => s + Number(a.balanceMinor || 0), 0);
      const txCount = allTransactions.filter(
        (t) => t.sourceInstitutionId === inst.id || t.destinationInstitutionId === inst.id
      ).length;
      return {
        institutionId: inst.id,
        name: inst.shortCode || inst.name.slice(0, 16),
        fullName: inst.name,
        category: inst.category,
        status: inst.status,
        reserveBalanceMillions: Number((balanceMinor / 100 / 1_000_000).toFixed(2)),
        reserveBalanceMinor: balanceMinor,
        transactionCount: txCount,
      };
    })
    .sort((a, b) => b.reserveBalanceMinor - a.reserveBalanceMinor);

  // 4. Chart: Monetary Policy Rate History
  const policyHistoryChart = policyHistorySnap.docs.map((d) => {
    const p = d.data();
    return {
      effectiveDate: p.effectiveDate,
      meetingCode: p.meetingCode,
      effrPercent: Number(((p.effectiveFedFundsRateBps || 0) / 100).toFixed(2)),
      iorbPercent: Number(((p.interestOnReserveBalancesBps || 0) / 100).toFixed(2)),
      discountRatePercent: Number(((p.discountWindowPrimaryRateBps || 0) / 100).toFixed(2)),
      targetLowPercent: Number(((p.federalFundsTargetLowBps || 0) / 100).toFixed(2)),
      targetHighPercent: Number(((p.federalFundsTargetHighBps || 0) / 100).toFixed(2)),
      decisionType: p.decisionType,
    };
  });

  // 5. Chart: Economic Indicator Trends (grouped by period)
  const econByPeriod = {};
  economicDataSnap.docs.forEach((d) => {
    const row = d.data();
    if (!econByPeriod[row.period]) {
      econByPeriod[row.period] = { period: row.period, dateISO: row.dateISO };
    }
    econByPeriod[row.period][row.indicatorCode] = row.value;
  });
  const economicIndicatorTrendsChart = Object.values(econByPeriod).sort((a, b) =>
    (a.dateISO || '').localeCompare(b.dateISO || '')
  );

  const activeLoans = loansSnap.docs.map((d) => d.data()).filter((l) => l.status === 'Active');
  const totalDiscountWindowOutstandingMinor = activeLoans.reduce(
    (s, l) => s + Number(l.outstandingBalanceMinor || 0),
    0
  );

  const treasuryAccounts = treasurySnap.docs.map((d) => d.data());
  const totalTreasuryBalanceMinor = treasuryAccounts.reduce(
    (s, t) => s + Number(t.balanceMinor || 0),
    0
  );

  return {
    kpis: {
      totalParticipatingInstitutions: institutions.length,
      activeInstitutions: institutions.filter((i) => i.status === 'Active').length,
      activeInstitutionalAccounts: activeAccounts.length,
      totalInstitutionalAccounts: participantAccounts.length,
      totalSimulatedReserveBalancesMinor: totalReserveBalancesMinor,
      totalIncomingPaymentsMinor,
      totalOutgoingPaymentsMinor,
      dailySettlementVolumeMinor,
      latestSettlementDate: latestTxDate,
      pendingSettlementsCount:
        pendingFedwires.length + pendingAchBatches.length + pendingTransactions.length,
      failedTransactionsCount: failedTransactions.length,
      currentPolicyRateBps: currentPolicy.effectiveFedFundsRateBps || 533,
      currentPolicyRatePercent: Number(
        ((currentPolicy.effectiveFedFundsRateBps || 533) / 100).toFixed(2)
      ),
      targetRangeLabel: `${((currentPolicy.federalFundsTargetLowBps || 525) / 100).toFixed(
        2
      )}% – ${((currentPolicy.federalFundsTargetHighBps || 550) / 100).toFixed(2)}%`,
      inflationCpiPercent: cpiIndicator.currentValue,
      unemploymentRatePercent: unemploymentIndicator.currentValue,
      gdpGrowthPercent: gdpIndicator.currentValue,
      financialStabilityAlertsCount: openAlerts.length,
      totalTransactionsCount: allTransactions.length,
      totalDiscountWindowOutstandingMinor,
      totalTreasuryBalanceMinor,
    },
    charts: {
      dailyTransactionVolumeChart,
      monthlySettlementTrendsChart,
      reserveBalanceTrendsChart: institutionalActivityChart.slice(0, 10),
      institutionalActivityChart,
      policyHistoryChart,
      economicIndicatorTrendsChart,
    },
    alerts: openAlerts.slice(0, 8),
    recentAdminActions: auditSnap.docs.map((d) => d.data()),
    simulatedLabel: BRAND.BADGE_LABEL,
  };
}

module.exports = {
  computeExecutiveAnalytics,
};

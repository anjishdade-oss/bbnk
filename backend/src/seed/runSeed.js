const { seedDatabase } = require('./seedData');
const { reconcileAllAccounts } = require('../services/accountingEngine');

async function run() {
  console.log('[CENTRAL RESERVE] Running deterministic demo data seed...');
  const res = await seedDatabase({ forceReset: true });
  console.log('[CENTRAL RESERVE] Seed result:', res);
  const recon = await reconcileAllAccounts();
  console.log(
    `[CENTRAL RESERVE] Double-Entry Reconciliation: isGloballyBalanced=${recon.isGloballyBalanced}, Journals=${recon.totalJournalEntries}, LedgerLegs=${recon.totalLedgerEntries}, Discrepancies=${recon.discrepancyCount}`
  );
  process.exit(0);
}

run().catch((err) => {
  console.error('[CENTRAL RESERVE] Seed failed:', err);
  process.exit(1);
});

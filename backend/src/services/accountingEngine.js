// ============================================================================
// CENTRAL RESERVE — CENTRALIZED DOUBLE-ENTRY ACCOUNTING ENGINE
// ============================================================================
// Rules Enforced:
// 1. All monetary values use integer minor currency units (cents: $1.00 = 100).
// 2. Every financial event creates an immutable journalEntries header and two
//    balanced ledgerEntries legs (DEBIT leg + CREDIT leg, SUM(DEBIT) == SUM(CREDIT)).
// 3. Atomic Firestore transaction updates source & destination reserve account
//    balances and institutional totalReserveBalanceMinor.
// 4. Idempotency protection prevents duplicate postings for identical keys.
// 5. Completed ledger entries are strictly immutable; reversals create linked
//    compensating REVERSAL journal & ledger entries.
// ============================================================================

const crypto = require('crypto');
const dayjs = require('dayjs');
const { db } = require('../config/firebaseAdmin');
const { BRAND, COLLECTIONS } = require('../config/constants');
const { recordAuditLog } = require('./auditService');

function formatDateTag(isoDate) {
  return dayjs(isoDate || new Date()).format('YYYYMMDD');
}

function randomCode(len = 6) {
  return crypto.randomBytes(Math.ceil(len / 2)).toString('hex').toUpperCase().slice(0, len);
}

/**
 * Formats minor units (cents) into "$1,234,567.89 (DEMO USD)"
 */
function formatMinorToUSD(amountMinor) {
  const num = Number(amountMinor || 0) / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Core atomic double-entry posting engine.
 */
async function postDoubleEntryTransaction({
  idempotencyKey,
  transactionType,
  sourceAccountId,
  destinationAccountId,
  amountMinor,
  description,
  entryType = 'STANDARD',
  initiatedByUserId = 'SYSTEM',
  approvedByUserId = 'SYSTEM',
  reversalOfTransactionId = null,
  reversalOfJournalId = null,
  allowCentralBankOverdraft = false,
  customTimestamp = null,
  metadata = {},
  atomicHook = null,
}) {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    const err = new Error(
      `Invalid amountMinor (${amountMinor}). Financial calculations require positive integer minor currency units (cents).`
    );
    err.statusCode = 400;
    err.code = 'INVALID_MINOR_UNIT_AMOUNT';
    throw err;
  }

  if (!sourceAccountId || !destinationAccountId) {
    const err = new Error('Both sourceAccountId (DEBIT) and destinationAccountId (CREDIT) are required.');
    err.statusCode = 400;
    throw err;
  }

  if (sourceAccountId === destinationAccountId) {
    const err = new Error('Source and destination reserve accounts cannot be identical.');
    err.statusCode = 400;
    throw err;
  }

  const effectiveIdempotencyKey =
    idempotencyKey ||
    `idem_${transactionType}_${sourceAccountId}_${destinationAccountId}_${amountMinor}_${Date.now()}_${randomCode(4)}`;
  const idemDocId = crypto
    .createHash('sha256')
    .update(String(effectiveIdempotencyKey))
    .digest('hex')
    .slice(0, 48);

  const nowISO = customTimestamp || new Date().toISOString();
  const dateTag = formatDateTag(nowISO);
  const txId = `txn_${Date.now()}_${randomCode(6)}`;
  const journalId = `jrn_${Date.now()}_${randomCode(6)}`;
  const debitLedgerId = `ldg_dr_${Date.now()}_${randomCode(6)}`;
  const creditLedgerId = `ldg_cr_${Date.now()}_${randomCode(6)}`;

  const referenceNumber = `CR-TXN-${dateTag}-${randomCode(6)}`;
  const journalNumber = `CR-JRN-${dateTag}-${randomCode(6)}`;

  const result = await db.runTransaction(async (t) => {
    // 1. Atomic Idempotency Check inside the transaction
    const idemRef = db.collection(COLLECTIONS.IDEMPOTENCY_KEYS).doc(idemDocId);
    const idemDoc = await t.get(idemRef);
    if (idemDoc.exists) {
      const existingTxId = idemDoc.data().transactionId;
      const existingTxDoc = await t.get(db.collection(COLLECTIONS.TRANSACTIONS).doc(existingTxId));
      return {
        idempotentReplay: true,
        transaction: existingTxDoc.exists ? existingTxDoc.data() : { id: existingTxId },
      };
    }

    // 2. Gather ALL reads required by this transaction up front. Cloud Firestore
    // requires every read to occur before any write inside a transaction.
    let hookResult = null;
    let hookWrite = null;
    if (typeof atomicHook === 'function') {
      const hookOut = await atomicHook(t, { txId, referenceNumber, nowISO });
      if (hookOut && typeof hookOut === 'object' && typeof hookOut.write === 'function') {
        hookResult = hookOut.value;
        hookWrite = hookOut.write;
      } else {
        hookResult = hookOut;
      }
    }

    const srcRef = db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(sourceAccountId);
    const dstRef = db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(destinationAccountId);

    const srcDoc = await t.get(srcRef);
    const dstDoc = await t.get(dstRef);

    const srcInstRef = srcDoc.exists && srcDoc.data().institutionId && srcDoc.data().institutionId !== 'inst_central_reserve_master'
      ? db.collection(COLLECTIONS.INSTITUTIONS).doc(srcDoc.data().institutionId)
      : null;
    const dstInstRef = dstDoc.exists && dstDoc.data().institutionId && dstDoc.data().institutionId !== 'inst_central_reserve_master'
      ? db.collection(COLLECTIONS.INSTITUTIONS).doc(dstDoc.data().institutionId)
      : null;
    const srcInstDoc = srcInstRef ? await t.get(srcInstRef) : null;
    const dstInstDoc = dstInstRef ? await t.get(dstInstRef) : null;

    if (!srcDoc.exists) {
      const err = new Error(`Source reserve account not found: ${sourceAccountId}`);
      err.statusCode = 404;
      throw err;
    }
    if (!dstDoc.exists) {
      const err = new Error(`Destination reserve account not found: ${destinationAccountId}`);
      err.statusCode = 404;
      throw err;
    }

    const srcAcc = srcDoc.data();
    const dstAcc = dstDoc.data();

    // Validate account operational states
    if (srcAcc.status === 'Frozen' || srcAcc.status === 'Closed') {
      const err = new Error(
        `Source account ${srcAcc.accountNumber} is ${srcAcc.status} and cannot be debited.`
      );
      err.statusCode = 422;
      err.code = 'SOURCE_ACCOUNT_FROZEN_OR_CLOSED';
      throw err;
    }
    if (srcAcc.status === 'Restricted' && entryType !== 'REVERSAL' && entryType !== 'ADJUSTMENT') {
      const err = new Error(
        `Source account ${srcAcc.accountNumber} is Restricted from outbound debit operations.`
      );
      err.statusCode = 422;
      err.code = 'SOURCE_ACCOUNT_RESTRICTED';
      throw err;
    }
    if (dstAcc.status === 'Frozen' || dstAcc.status === 'Closed') {
      const err = new Error(
        `Destination account ${dstAcc.accountNumber} is ${dstAcc.status} and cannot receive credits.`
      );
      err.statusCode = 422;
      err.code = 'DESTINATION_ACCOUNT_FROZEN_OR_CLOSED';
      throw err;
    }

    const isOmnibusIssuance =
      sourceAccountId === BRAND.MASTER_OMNIBUS_ACCOUNT_ID || allowCentralBankOverdraft;

    if (!isOmnibusIssuance && srcAcc.availableBalanceMinor < amountMinor) {
      const err = new Error(
        `Insufficient available reserve balance on ${srcAcc.accountNumber}. Available: ${formatMinorToUSD(
          srcAcc.availableBalanceMinor
        )}, Required: ${formatMinorToUSD(amountMinor)}.`
      );
      err.statusCode = 422;
      err.code = 'INSUFFICIENT_RESERVE_BALANCE';
      throw err;
    }

    const srcBalanceBefore = Number(srcAcc.balanceMinor || 0);
    const srcBalanceAfter = srcBalanceBefore - amountMinor;
    const srcAvailAfter = Number(srcAcc.availableBalanceMinor || 0) - amountMinor;

    const dstBalanceBefore = Number(dstAcc.balanceMinor || 0);
    const dstBalanceAfter = dstBalanceBefore + amountMinor;
    const dstAvailAfter = Number(dstAcc.availableBalanceMinor || 0) + amountMinor;

    // All reads are complete; now perform all writes.
    if (typeof hookWrite === 'function') {
      hookWrite();
    }

    // Update both reserve accounts
    t.update(srcRef, {
      balanceMinor: srcBalanceAfter,
      availableBalanceMinor: srcAvailAfter,
      updatedAt: nowISO,
    });

    t.update(dstRef, {
      balanceMinor: dstBalanceAfter,
      availableBalanceMinor: dstAvailAfter,
      updatedAt: nowISO,
    });

    // Update institution aggregate reserve balance if applicable
    if (srcInstDoc && srcInstDoc.exists) {
      const currentTotal = Number(srcInstDoc.data().totalReserveBalanceMinor || 0);
      t.update(srcInstRef, {
        totalReserveBalanceMinor: currentTotal - amountMinor,
        updatedAt: nowISO,
      });
    }

    if (dstInstDoc && dstInstDoc.exists) {
      const currentTotal = Number(dstInstDoc.data().totalReserveBalanceMinor || 0);
      t.update(dstInstRef, {
        totalReserveBalanceMinor: currentTotal + amountMinor,
        updatedAt: nowISO,
      });
    }

    // Create Immutable Journal Header
    const journalEntry = {
      id: journalId,
      journalNumber,
      transactionId: txId,
      referenceNumber,
      entryType,
      description,
      totalDebitMinor: amountMinor,
      totalCreditMinor: amountMinor,
      isBalanced: true,
      immutable: true,
      reversalOfJournalId,
      createdByUserId: initiatedByUserId,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
    };

    // Create Immutable DEBIT Ledger Leg
    const debitLedgerEntry = {
      id: debitLedgerId,
      journalEntryId: journalId,
      journalNumber,
      transactionId: txId,
      referenceNumber,
      accountId: sourceAccountId,
      accountNumber: srcAcc.accountNumber,
      accountTitle: srcAcc.accountTitle,
      institutionId: srcAcc.institutionId,
      institutionName: srcAcc.institutionName,
      direction: 'DEBIT',
      amountMinor,
      balanceBeforeMinor: srcBalanceBefore,
      balanceAfterMinor: srcBalanceAfter,
      counterpartAccountId: destinationAccountId,
      counterpartAccountNumber: dstAcc.accountNumber,
      narrative: `${description} [DR ${srcAcc.accountNumber} -> CR ${dstAcc.accountNumber}]`,
      immutable: true,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
    };

    // Create Immutable CREDIT Ledger Leg
    const creditLedgerEntry = {
      id: creditLedgerId,
      journalEntryId: journalId,
      journalNumber,
      transactionId: txId,
      referenceNumber,
      accountId: destinationAccountId,
      accountNumber: dstAcc.accountNumber,
      accountTitle: dstAcc.accountTitle,
      institutionId: dstAcc.institutionId,
      institutionName: dstAcc.institutionName,
      direction: 'CREDIT',
      amountMinor,
      balanceBeforeMinor: dstBalanceBefore,
      balanceAfterMinor: dstBalanceAfter,
      counterpartAccountId: sourceAccountId,
      counterpartAccountNumber: srcAcc.accountNumber,
      narrative: `${description} [CR ${dstAcc.accountNumber} <- DR ${srcAcc.accountNumber}]`,
      immutable: true,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
    };

    // Create Master Transaction Record
    const transactionRecord = {
      id: txId,
      referenceNumber,
      idempotencyKey: effectiveIdempotencyKey,
      transactionType,
      sourceAccountId,
      sourceAccountNumber: srcAcc.accountNumber,
      sourceInstitutionId: srcAcc.institutionId,
      sourceInstitutionName: srcAcc.institutionName,
      destinationAccountId,
      destinationAccountNumber: dstAcc.accountNumber,
      destinationInstitutionId: dstAcc.institutionId,
      destinationInstitutionName: dstAcc.institutionName,
      amountMinor,
      currency: 'USD',
      status: 'Settled',
      description,
      journalEntryId: journalId,
      journalNumber,
      debitLedgerEntryId: debitLedgerId,
      creditLedgerEntryId: creditLedgerId,
      initiatedByUserId,
      approvedByUserId,
      reversalOfTransactionId,
      reversedByTransactionId: null,
      metadata,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
      settledAt: nowISO,
    };

    t.set(db.collection(COLLECTIONS.JOURNAL_ENTRIES).doc(journalId), journalEntry);
    t.set(db.collection(COLLECTIONS.LEDGER_ENTRIES).doc(debitLedgerId), debitLedgerEntry);
    t.set(db.collection(COLLECTIONS.LEDGER_ENTRIES).doc(creditLedgerId), creditLedgerEntry);
    t.set(db.collection(COLLECTIONS.TRANSACTIONS).doc(txId), transactionRecord);
    t.set(idemRef, {
      id: idemDocId,
      idempotencyKey: effectiveIdempotencyKey,
      transactionId: txId,
      referenceNumber,
      createdAt: nowISO,
    });

    return {
      transaction: transactionRecord,
      journalEntry,
      debitLedgerEntry,
      creditLedgerEntry,
      sourceAccountBalanceAfterMinor: srcBalanceAfter,
      destinationAccountBalanceAfterMinor: dstBalanceAfter,
      hookResult,
    };
  });

  return result;
}

/**
 * Compensating Double-Entry Reversal Workflow
 * Never edits or deletes original ledger entries; creates an inverse journal entry.
 */
async function reverseTransaction({
  transactionId,
  reason = 'Administrative or Operational Reversal',
  actorUser,
}) {
  const txDoc = await db.collection(COLLECTIONS.TRANSACTIONS).doc(transactionId).get();
  if (!txDoc.exists) {
    const err = new Error(`Transaction ${transactionId} not found.`);
    err.statusCode = 404;
    throw err;
  }

  const originalTx = txDoc.data();
  if (originalTx.status === 'Reversed') {
    const err = new Error(`Transaction ${originalTx.referenceNumber} has already been reversed.`);
    err.statusCode = 409;
    throw err;
  }
  if (originalTx.status !== 'Settled') {
    const err = new Error(
      `Only Settled transactions can be reversed via compensating entries. Current status: ${originalTx.status}.`
    );
    err.statusCode = 422;
    throw err;
  }

  // Post inverse double-entry transaction (original destination is debited, original source is credited)
  const reversalResult = await postDoubleEntryTransaction({
    idempotencyKey: `reversal_of_${originalTx.id}`,
    transactionType: 'REVERSAL',
    sourceAccountId: originalTx.destinationAccountId,
    destinationAccountId: originalTx.sourceAccountId,
    amountMinor: originalTx.amountMinor,
    description: `COMPENSATING REVERSAL of ${originalTx.referenceNumber}: ${reason}`,
    entryType: 'REVERSAL',
    initiatedByUserId: actorUser ? actorUser.id : 'SYSTEM',
    approvedByUserId: actorUser ? actorUser.id : 'SYSTEM',
    reversalOfTransactionId: originalTx.id,
    reversalOfJournalId: originalTx.journalEntryId,
    allowCentralBankOverdraft: true,
    metadata: {
      reversalReason: reason,
      originalReferenceNumber: originalTx.referenceNumber,
    },
  });

  await db.collection(COLLECTIONS.TRANSACTIONS).doc(originalTx.id).update({
    status: 'Reversed',
    reversedByTransactionId: reversalResult.transaction.id,
    reversedAt: new Date().toISOString(),
  });

  await recordAuditLog({
    actorUserId: actorUser?.id || 'SYSTEM',
    actorEmail: actorUser?.email || 'system@centralreserve.org',
    actorRole: actorUser?.role || 'SYSTEM',
    action: 'TRANSACTION_REVERSED',
    resourceType: 'transactions',
    resourceId: originalTx.id,
    summary: `Reversed transaction ${originalTx.referenceNumber} (${formatMinorToUSD(
      originalTx.amountMinor
    )}) via compensating journal ${reversalResult.journalEntry.journalNumber}. Reason: ${reason}`,
  });

  return reversalResult;
}

/**
 * Full Double-Entry Ledger Reconciliation Engine.
 * Verifies:
 * 1. Global Total Debits == Global Total Credits across all journalEntries & ledgerEntries.
 * 2. Every Reserve Account's stored balanceMinor equals SUM(CREDIT legs) - SUM(DEBIT legs).
 */
async function reconcileAllAccounts() {
  const accountsSnap = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).get();
  const ledgerSnap = await db.collection(COLLECTIONS.LEDGER_ENTRIES).get();
  const journalSnap = await db.collection(COLLECTIONS.JOURNAL_ENTRIES).get();

  let globalDebitMinor = 0;
  let globalCreditMinor = 0;
  const perAccountCalculated = {};

  accountsSnap.forEach((doc) => {
    perAccountCalculated[doc.id] = {
      creditsMinor: 0,
      debitsMinor: 0,
      entryCount: 0,
    };
  });

  ledgerSnap.forEach((doc) => {
    const entry = doc.data();
    const amt = Number(entry.amountMinor || 0);
    if (!perAccountCalculated[entry.accountId]) {
      perAccountCalculated[entry.accountId] = { creditsMinor: 0, debitsMinor: 0, entryCount: 0 };
    }
    perAccountCalculated[entry.accountId].entryCount += 1;

    if (entry.direction === 'DEBIT') {
      globalDebitMinor += amt;
      perAccountCalculated[entry.accountId].debitsMinor += amt;
    } else if (entry.direction === 'CREDIT') {
      globalCreditMinor += amt;
      perAccountCalculated[entry.accountId].creditsMinor += amt;
    }
  });

  const accountDiscrepancies = [];
  const accountSummaries = [];

  accountsSnap.forEach((doc) => {
    const acc = doc.data();
    const calc = perAccountCalculated[doc.id] || { creditsMinor: 0, debitsMinor: 0, entryCount: 0 };
    const netLedgerBalanceMinor = calc.creditsMinor - calc.debitsMinor;
    const storedBalanceMinor = Number(acc.balanceMinor || 0);
    const varianceMinor = storedBalanceMinor - netLedgerBalanceMinor;

    const item = {
      accountId: doc.id,
      accountNumber: acc.accountNumber,
      accountTitle: acc.accountTitle,
      institutionName: acc.institutionName,
      storedBalanceMinor,
      netLedgerBalanceMinor,
      creditsMinor: calc.creditsMinor,
      debitsMinor: calc.debitsMinor,
      entryCount: calc.entryCount,
      varianceMinor,
      isReconciled: varianceMinor === 0,
    };

    accountSummaries.push(item);
    if (varianceMinor !== 0) {
      accountDiscrepancies.push(item);
    }
  });

  const isGloballyBalanced =
    globalDebitMinor === globalCreditMinor && accountDiscrepancies.length === 0;

  return {
    reconciledAt: new Date().toISOString(),
    isGloballyBalanced,
    totalJournalEntries: journalSnap.size,
    totalLedgerEntries: ledgerSnap.size,
    globalDebitMinor,
    globalCreditMinor,
    globalVarianceMinor: globalCreditMinor - globalDebitMinor,
    totalAccountsChecked: accountsSnap.size,
    discrepancyCount: accountDiscrepancies.length,
    accountDiscrepancies,
    accountSummaries,
    simulatedLabel: BRAND.BADGE_LABEL,
  };
}

module.exports = {
  postDoubleEntryTransaction,
  reverseTransaction,
  reconcileAllAccounts,
  formatMinorToUSD,
  randomCode,
  formatDateTag,
};

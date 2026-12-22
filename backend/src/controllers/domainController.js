// ============================================================================
// CENTRAL RESERVE — PAYMENTS (FEDWIRE & FEDACH), TREASURY, MONETARY POLICY,
// ECONOMIC INDICATORS, SUPERVISION, DISCOUNT WINDOW, CURRENCY, ADMIN & PDFS
// ============================================================================

const dayjs = require('dayjs');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { db } = require('../config/firebaseAdmin');
const {
  BRAND,
  COLLECTIONS,
  ROLES,
  PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
} = require('../config/constants');
const {
  postDoubleEntryTransaction,
  reverseTransaction,
  formatMinorToUSD,
  randomCode,
  formatDateTag,
} = require('../services/accountingEngine');
const {
  recordAuditLog,
  recordSecurityEvent,
  createNotification,
} = require('../services/auditService');
const { sendTemplatedEmail, getSentEmailLog, sanitizeHtmlBody } = require('../services/emailService');
const { generateWatermarkedPdfBuffer } = require('../services/pdfGeneratorService');
const { seedDatabase } = require('../seed/seedData');
const { assertInstitutionScope, isSafeDocId } = require('../middleware/rbacMiddleware');
const { getClientIdempotencyKey } = require('../middleware/securityMiddleware');

const ALLOWED_PDF_TYPES = new Set([
  'account-statement',
  'account-summary',
  'account-confirmation',
  'transaction-receipt',
  'direct-deposit-form',
  'settlement-report',
  'compliance-report',
  'lending-summary',
  'financial-activity-report',
]);

// ============================================================================
// 1. FEDWIRE FUNDS RTGS SIMULATOR
// ============================================================================
async function listFedwireTransfers(req, res, next) {
  try {
    const { status, institutionId } = req.query;
    const snap = await db
      .collection(COLLECTIONS.FEDWIRE_SIMULATIONS)
      .orderBy('createdAt', 'desc')
      .get();
    let wires = snap.docs.map((d) => d.data());

    if (req.user.portalType === 'CUSTOMER' && req.user.institutionId) {
      wires = wires.filter(
        (w) =>
          w.senderInstitutionId === req.user.institutionId ||
          w.receiverInstitutionId === req.user.institutionId
      );
    } else if (institutionId && institutionId !== 'ALL') {
      wires = wires.filter(
        (w) =>
          w.senderInstitutionId === institutionId ||
          w.receiverInstitutionId === institutionId
      );
    }

    if (status && status !== 'ALL') {
      wires = wires.filter((w) => w.status === status);
    }

    res.json({
      success: true,
      wires,
      total: wires.length,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function initiateFedwireTransfer(req, res, next) {
  try {
    const {
      senderAccountId,
      receiverAccountId,
      amountMinor,
      paymentReference,
      description,
      immediateSettlement = true,
      idempotencyKey,
    } = req.body;

    const [srcDoc, dstDoc, settingsDoc] = await Promise.all([
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(senderAccountId).get(),
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(receiverAccountId).get(),
      db.collection(COLLECTIONS.SYSTEM_SETTINGS).doc('GLOBAL_SETTINGS').get(),
    ]);

    if (!srcDoc.exists || !dstDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'ACCOUNT_NOT_FOUND',
        message: 'Sender or receiver reserve account not found.',
      });
    }

    const srcAcc = srcDoc.data();
    const dstAcc = dstDoc.data();

    if (!assertInstitutionScope(req, srcAcc.institutionId)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN_SENDER',
        message: 'You can only initiate Fedwire transfers from your own institution reserve account.',
      });
    }

    const intAmountMinor = Number(amountMinor);
    const nowISO = new Date().toISOString();
    const dateTag = formatDateTag(nowISO);
    const wireId = `fw_${Date.now()}_${randomCode(4)}`;
    const imadReference = `CR-FW-${dateTag}-${randomCode(6)}`;
    const omadReference = `CR-OMAD-${dateTag}-${randomCode(6)}`;

    // Validate available balance before submission
    if (srcAcc.availableBalanceMinor < intAmountMinor) {
      const failedWire = {
        id: wireId,
        imadReference,
        omadReference,
        transactionId: null,
        senderInstitutionId: srcAcc.institutionId,
        senderInstitutionName: srcAcc.institutionName,
        senderAccountId: srcAcc.id,
        senderAccountNumber: srcAcc.accountNumber,
        receiverInstitutionId: dstAcc.institutionId,
        receiverInstitutionName: dstAcc.institutionName,
        receiverAccountId: dstAcc.id,
        receiverAccountNumber: dstAcc.accountNumber,
        amountMinor: intAmountMinor,
        paymentReference: paymentReference || `FW-REF-${randomCode(4)}`,
        description,
        status: 'Failed',
        failureReason: `Insufficient available reserve balance (${formatMinorToUSD(
          srcAcc.availableBalanceMinor
        )} available vs ${formatMinorToUSD(intAmountMinor)} requested).`,
        initiatedByUserId: req.user.id,
        simulatedLabel: BRAND.BADGE_LABEL,
        createdAt: nowISO,
        settledAt: null,
      };
      await db.collection(COLLECTIONS.FEDWIRE_SIMULATIONS).doc(wireId).set(failedWire);
      return res.status(422).json({
        success: false,
        error: 'INSUFFICIENT_RESERVE_BALANCE',
        message: failedWire.failureReason,
        wire: failedWire,
      });
    }

    const approvalThresholdMinor = settingsDoc.exists
      ? Number(settingsDoc.data().requireOfficerApprovalThresholdMinor || 25000_000_00)
      : 25000_000_00;

    const shouldQueueForApproval =
      !immediateSettlement ||
      (intAmountMinor >= approvalThresholdMinor && req.user.portalType === 'CUSTOMER');

    if (shouldQueueForApproval) {
      const queuedWire = {
        id: wireId,
        imadReference,
        omadReference,
        transactionId: null,
        senderInstitutionId: srcAcc.institutionId,
        senderInstitutionName: srcAcc.institutionName,
        senderAccountId: srcAcc.id,
        senderAccountNumber: srcAcc.accountNumber,
        receiverInstitutionId: dstAcc.institutionId,
        receiverInstitutionName: dstAcc.institutionName,
        receiverAccountId: dstAcc.id,
        receiverAccountNumber: dstAcc.accountNumber,
        amountMinor: intAmountMinor,
        paymentReference: paymentReference || `FW-REF-${randomCode(4)}`,
        description,
        status: 'Pending',
        initiatedByUserId: req.user.id,
        processedByUserId: null,
        simulatedLabel: BRAND.BADGE_LABEL,
        createdAt: nowISO,
        settledAt: null,
      };
      await db.collection(COLLECTIONS.FEDWIRE_SIMULATIONS).doc(wireId).set(queuedWire);

      await recordAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'FEDWIRE_QUEUED',
        resourceType: 'fedwireSimulations',
        resourceId: wireId,
        summary: `Queued Fedwire transfer ${imadReference} (${formatMinorToUSD(
          intAmountMinor
        )}) for Payment Officer settlement release.`,
      });

      return res.status(201).json({
        success: true,
        wire: queuedWire,
        message: 'Fedwire transfer submitted to Payment Operations queue for settlement.',
        simulatedLabel: BRAND.BADGE_LABEL,
      });
    }

    // Immediate Atomic RTGS Double-Entry Settlement
    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: getClientIdempotencyKey(req, 'fw_rtgs', `fw_rtgs_${wireId}`),
      transactionType: 'FEDWIRE_TRANSFER',
      sourceAccountId: srcAcc.id,
      destinationAccountId: dstAcc.id,
      amountMinor: intAmountMinor,
      description: `Simulated Fedwire RTGS [${imadReference}]: ${description}`,
      initiatedByUserId: req.user.id,
      approvedByUserId: req.user.id,
      metadata: {
        imadReference,
        omadReference,
        paymentReference,
      },
    });

    const settledWire = {
      id: wireId,
      imadReference,
      omadReference,
      transactionId: txRes.transaction.id,
      referenceNumber: txRes.transaction.referenceNumber,
      senderInstitutionId: srcAcc.institutionId,
      senderInstitutionName: srcAcc.institutionName,
      senderAccountId: srcAcc.id,
      senderAccountNumber: srcAcc.accountNumber,
      receiverInstitutionId: dstAcc.institutionId,
      receiverInstitutionName: dstAcc.institutionName,
      receiverAccountId: dstAcc.id,
      receiverAccountNumber: dstAcc.accountNumber,
      amountMinor: intAmountMinor,
      paymentReference: paymentReference || `FW-REF-${randomCode(4)}`,
      description,
      status: 'Settled',
      initiatedByUserId: req.user.id,
      processedByUserId: req.user.id,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
      settledAt: nowISO,
    };

    await db.collection(COLLECTIONS.FEDWIRE_SIMULATIONS).doc(wireId).set(settledWire);

    const stlId = `stl_${Date.now()}_${randomCode(4)}`;
    await db.collection(COLLECTIONS.SETTLEMENT_RECORDS).doc(stlId).set({
      id: stlId,
      settlementId: `CR-STL-${dateTag}-${randomCode(4)}`,
      settlementDate: nowISO.slice(0, 10),
      windowCode: 'RTGS_CONTINUOUS',
      channel: 'FEDWIRE',
      transactionId: txRes.transaction.id,
      grossVolumeMinor: intAmountMinor,
      netPositionMinor: intAmountMinor,
      status: 'SETTLED',
      participantCount: 2,
      finalizedByUserId: req.user.id,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
    });

    await sendTemplatedEmail({
      templateKey: 'PAYMENT_CONFIRMATION',
      toEmail: req.user.email,
      institutionId: srcAcc.institutionId,
      variables: {
        referenceNumber: imadReference,
        amountFormatted: formatMinorToUSD(intAmountMinor),
        senderInstitutionName: srcAcc.institutionName,
        receiverInstitutionName: dstAcc.institutionName,
        status: 'Settled',
      },
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'FEDWIRE_SETTLED',
      resourceType: 'fedwireSimulations',
      resourceId: wireId,
      summary: `Settled Fedwire RTGS ${imadReference} for ${formatMinorToUSD(
        intAmountMinor
      )} from ${srcAcc.accountNumber} to ${dstAcc.accountNumber}.`,
    });

    res.status(201).json({
      success: true,
      wire: settledWire,
      transaction: txRes.transaction,
      journalEntry: txRes.journalEntry,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function processQueuedFedwire(req, res, next) {
  try {
    const { id } = req.params;
    const { action = 'SETTLE', reason = '' } = req.body; // SETTLE or REJECT
    const wireRef = db.collection(COLLECTIONS.FEDWIRE_SIMULATIONS).doc(id);
    const wireDoc = await wireRef.get();

    if (!wireDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Fedwire record not found.',
      });
    }

    const wire = wireDoc.data();
    if (!['Initiated', 'Pending', 'Processing'].includes(wire.status)) {
      return res.status(422).json({
        success: false,
        error: 'INVALID_WIRE_STATE',
        message: `Wire is already in state ${wire.status}.`,
      });
    }

    if (action === 'REJECT') {
      await wireRef.update({
        status: 'Rejected',
        failureReason: reason || 'Rejected by Payment Operations Officer.',
        processedByUserId: req.user.id,
      });

      await recordAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'FEDWIRE_REJECTED',
        resourceType: 'fedwireSimulations',
        resourceId: id,
        summary: `Rejected queued Fedwire ${wire.imadReference}. Reason: ${reason}`,
      });

      return res.json({
        success: true,
        wire: { ...wire, status: 'Rejected', failureReason: reason },
        simulatedLabel: BRAND.BADGE_LABEL,
      });
    }

    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: `fw_queue_settle_${wire.id}`,
      transactionType: 'FEDWIRE_TRANSFER',
      sourceAccountId: wire.senderAccountId,
      destinationAccountId: wire.receiverAccountId,
      amountMinor: wire.amountMinor,
      description: `Simulated Fedwire RTGS Queue Release [${wire.imadReference}]: ${wire.description}`,
      initiatedByUserId: wire.initiatedByUserId || req.user.id,
      approvedByUserId: req.user.id,
    });

    const settledAt = new Date().toISOString();
    await wireRef.update({
      status: 'Settled',
      transactionId: txRes.transaction.id,
      referenceNumber: txRes.transaction.referenceNumber,
      processedByUserId: req.user.id,
      settledAt,
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'FEDWIRE_QUEUE_RELEASED',
      resourceType: 'fedwireSimulations',
      resourceId: id,
      summary: `Released & settled queued Fedwire ${wire.imadReference} (${formatMinorToUSD(
        wire.amountMinor
      )}).`,
    });

    res.json({
      success: true,
      wire: {
        ...wire,
        status: 'Settled',
        transactionId: txRes.transaction.id,
        referenceNumber: txRes.transaction.referenceNumber,
        settledAt,
      },
      transaction: txRes.transaction,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function reverseFedwireTransfer(req, res, next) {
  try {
    const { id } = req.params;
    const { reason = 'Operational Fedwire Reversal Request' } = req.body;
    const wireRef = db.collection(COLLECTIONS.FEDWIRE_SIMULATIONS).doc(id);
    const wireDoc = await wireRef.get();

    if (!wireDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Fedwire record not found.',
      });
    }

    const wire = wireDoc.data();
    if (wire.status !== 'Settled' || !wire.transactionId) {
      return res.status(422).json({
        success: false,
        error: 'CANNOT_REVERSE',
        message: 'Only settled Fedwire transfers with a ledger transaction can be reversed.',
      });
    }

    const reversalResult = await reverseTransaction({
      transactionId: wire.transactionId,
      reason: `Fedwire ${wire.imadReference} Reversal: ${reason}`,
      actorUser: req.user,
    });

    await wireRef.update({
      status: 'Reversed',
      reversalReason: reason,
      reversedTransactionId: reversalResult.transaction.id,
      reversedAt: new Date().toISOString(),
    });

    res.json({
      success: true,
      wire: {
        ...wire,
        status: 'Reversed',
        reversalReason: reason,
        reversedTransactionId: reversalResult.transaction.id,
      },
      reversalTransaction: reversalResult.transaction,
      reversalJournal: reversalResult.journalEntry,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// 2. FEDACH BATCH CLEARING SIMULATOR
// ============================================================================
async function listAchBatches(req, res, next) {
  try {
    const [batchesSnap, entriesSnap] = await Promise.all([
      db.collection(COLLECTIONS.ACH_BATCHES).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.ACH_ENTRIES).get(),
    ]);

    let batches = batchesSnap.docs.map((d) => d.data());
    const allEntries = entriesSnap.docs.map((d) => d.data());

    if (req.user.portalType === 'CUSTOMER' && req.user.institutionId) {
      batches = batches.filter(
        (b) =>
          b.originatingInstitutionId === req.user.institutionId ||
          b.receivingInstitutionId === req.user.institutionId
      );
    }

    const enrichedBatches = batches.map((b) => ({
      ...b,
      entries: allEntries.filter((e) => e.batchId === b.id),
    }));

    res.json({
      success: true,
      batches: enrichedBatches,
      total: enrichedBatches.length,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function createAchBatch(req, res, next) {
  try {
    const {
      originatingAccountId,
      receivingAccountId,
      batchType,
      secCode = 'CCD',
      effectiveDate,
      processingWindow = 'WINDOW_2_1300',
      entries = [],
      autoSettle = true,
    } = req.body;

    const [origDoc, recvDoc] = await Promise.all([
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(originatingAccountId).get(),
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(receivingAccountId).get(),
    ]);

    if (!origDoc.exists || !recvDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'ACCOUNT_NOT_FOUND',
        message: 'Originating or receiving reserve account not found.',
      });
    }

    const origAcc = origDoc.data();
    const recvAcc = recvDoc.data();

    // Enforce institution ownership on originating account
    if (!assertInstitutionScope(req, origAcc.institutionId)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN_ORIGINATING_ACCOUNT',
        message: 'You can only originate FedACH batches from your own institution account.',
      });
    }

    // Prevent customers from self-settling ACH_DEBIT pulls against another institution's account
    const canAutoSettle =
      autoSettle &&
      (batchType === 'ACH_CREDIT' ||
        req.user.role === ROLES.ADMIN ||
        assertInstitutionScope(req, recvAcc.institutionId));

    const totalAmountMinor = entries.reduce((s, e) => s + Number(e.amountMinor || 0), 0);
    const batchId = `ach_batch_${Date.now()}_${randomCode(4)}`;
    const batchNumber = `CR-ACH-BATCH-${randomCode(6)}`;
    const nowISO = new Date().toISOString();

    let txId = null;
    let referenceNumber = null;
    let batchStatus = 'Queued';
    let reconciliationStatus = 'PENDING';

    if (canAutoSettle) {
      const debitAccountId = batchType === 'ACH_CREDIT' ? origAcc.id : recvAcc.id;
      const creditAccountId = batchType === 'ACH_CREDIT' ? recvAcc.id : origAcc.id;

      const txRes = await postDoubleEntryTransaction({
        idempotencyKey: getClientIdempotencyKey(req, 'ach_batch', `ach_batch_settle_${batchId}`),
        transactionType: 'ACH_BATCH_SETTLEMENT',
        sourceAccountId: debitAccountId,
        destinationAccountId: creditAccountId,
        amountMinor: totalAmountMinor,
        description: `Simulated FedACH Batch Settlement ${batchNumber} (${batchType}, ${entries.length} entries)`,
        initiatedByUserId: req.user.id,
        approvedByUserId: req.user.id,
      });

      txId = txRes.transaction.id;
      referenceNumber = txRes.transaction.referenceNumber;
      batchStatus = 'Settled';
      reconciliationStatus = 'RECONCILED';
    }

    const batchRecord = {
      id: batchId,
      batchNumber,
      originatingInstitutionId: origAcc.institutionId,
      originatingInstitutionName: origAcc.institutionName,
      originatingAccountId: origAcc.id,
      originatingAccountNumber: origAcc.accountNumber,
      receivingInstitutionId: recvAcc.institutionId,
      receivingInstitutionName: recvAcc.institutionName,
      receivingAccountId: recvAcc.id,
      receivingAccountNumber: recvAcc.accountNumber,
      secCode,
      batchType,
      effectiveDate: effectiveDate || nowISO.slice(0, 10),
      processingWindow,
      totalEntriesCount: entries.length,
      totalCreditMinor: batchType === 'ACH_CREDIT' ? totalAmountMinor : 0,
      totalDebitMinor: batchType === 'ACH_DEBIT' ? totalAmountMinor : 0,
      totalAmountMinor,
      returnedEntriesCount: 0,
      status: batchStatus,
      transactionId: txId,
      referenceNumber,
      reconciliationStatus,
      createdByUserId: req.user.id,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
      settledAt: canAutoSettle ? nowISO : null,
    };

    await db.collection(COLLECTIONS.ACH_BATCHES).doc(batchId).set(batchRecord);

    const createdEntries = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const entryId = `ach_ent_${Date.now()}_${i}_${randomCode(3)}`;
      const entryDoc = {
        id: entryId,
        batchId,
        batchNumber,
        traceNumber: `CR-ACH-TRC-${randomCode(8)}`,
        originatingInstitutionId: origAcc.institutionId,
        originatingAccountId: origAcc.id,
        receivingInstitutionId: recvAcc.institutionId,
        receivingInstitutionName: recvAcc.institutionName,
        receivingAccountId: recvAcc.id,
        receivingAccountNumber: recvAcc.accountNumber,
        entryType: batchType === 'ACH_CREDIT' ? 'CREDIT' : 'DEBIT',
        amountMinor: Number(e.amountMinor),
        individualName: e.individualName,
        companyIdentification: e.companyIdentification || 'SIM-CORP',
        status: canAutoSettle ? 'Settled' : 'Pending',
        returnCode: null,
        returnReason: null,
        simulatedLabel: BRAND.BADGE_LABEL,
        createdAt: nowISO,
      };
      await db.collection(COLLECTIONS.ACH_ENTRIES).doc(entryId).set(entryDoc);
      createdEntries.push(entryDoc);
    }

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'FEDACH_BATCH_CREATED',
      resourceType: 'achBatches',
      resourceId: batchId,
      summary: `Created FedACH batch ${batchNumber} (${batchType}) with ${
        entries.length
      } entries totaling ${formatMinorToUSD(totalAmountMinor)} [Status: ${batchStatus}].`,
    });

    res.status(201).json({
      success: true,
      batch: { ...batchRecord, entries: createdEntries },
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function settleAchBatch(req, res, next) {
  try {
    const { id } = req.params;
    const batchRef = db.collection(COLLECTIONS.ACH_BATCHES).doc(id);
    const batchDoc = await batchRef.get();

    if (!batchDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'ACH batch not found.',
      });
    }

    const batch = batchDoc.data();
    if (batch.status === 'Settled') {
      return res.status(422).json({
        success: false,
        error: 'ALREADY_SETTLED',
        message: 'ACH batch is already settled.',
      });
    }

    const debitAccountId =
      batch.batchType === 'ACH_CREDIT' ? batch.originatingAccountId : batch.receivingAccountId;
    const creditAccountId =
      batch.batchType === 'ACH_CREDIT' ? batch.receivingAccountId : batch.originatingAccountId;

    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: `ach_batch_manual_settle_${batch.id}`,
      transactionType: 'ACH_BATCH_SETTLEMENT',
      sourceAccountId: debitAccountId,
      destinationAccountId: creditAccountId,
      amountMinor: batch.totalAmountMinor,
      description: `Simulated FedACH Batch Settlement ${batch.batchNumber} (${batch.batchType})`,
      initiatedByUserId: req.user.id,
      approvedByUserId: req.user.id,
    });

    const settledAt = new Date().toISOString();
    await batchRef.update({
      status: 'Settled',
      transactionId: txRes.transaction.id,
      referenceNumber: txRes.transaction.referenceNumber,
      reconciliationStatus: 'RECONCILED',
      settledAt,
    });

    const entriesSnap = await db
      .collection(COLLECTIONS.ACH_ENTRIES)
      .where('batchId', '==', id)
      .get();
    for (const doc of entriesSnap.docs) {
      if (doc.data().status === 'Pending') {
        await doc.ref.update({ status: 'Settled' });
      }
    }

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'FEDACH_BATCH_SETTLED',
      resourceType: 'achBatches',
      resourceId: id,
      summary: `Settled FedACH batch ${batch.batchNumber} totaling ${formatMinorToUSD(batch.totalAmountMinor)}.`,
    });

    res.json({
      success: true,
      batch: { ...batch, status: 'Settled', transactionId: txRes.transaction.id, settledAt },
      transaction: txRes.transaction,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function returnAchEntry(req, res, next) {
  try {
    const { id } = req.params;
    const { returnCode = 'R01', returnReason = 'Insufficient Funds / Simulated Return' } =
      req.body;

    const entryRef = db.collection(COLLECTIONS.ACH_ENTRIES).doc(id);
    const entryDoc = await entryRef.get();
    if (!entryDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'ACH entry not found.',
      });
    }

    const entry = entryDoc.data();
    if (entry.status === 'Returned') {
      return res.status(422).json({
        success: false,
        error: 'ALREADY_RETURNED',
        message: 'ACH entry has already been returned.',
      });
    }

    // Post compensating double-entry return if entry was settled
    let returnTx = null;
    if (entry.status === 'Settled') {
      const debitAccId =
        entry.entryType === 'CREDIT' ? entry.receivingAccountId : entry.originatingAccountId;
      const creditAccId =
        entry.entryType === 'CREDIT' ? entry.originatingAccountId : entry.receivingAccountId;

      const txRes = await postDoubleEntryTransaction({
        idempotencyKey: `ach_return_${entry.id}`,
        transactionType: 'REVERSAL',
        sourceAccountId: debitAccId,
        destinationAccountId: creditAccId,
        amountMinor: entry.amountMinor,
        description: `Simulated FedACH Return [${returnCode}] for Trace ${entry.traceNumber}: ${returnReason}`,
        entryType: 'REVERSAL',
        initiatedByUserId: req.user.id,
        approvedByUserId: req.user.id,
        allowCentralBankOverdraft: true,
      });
      returnTx = txRes.transaction;
    }

    await entryRef.update({
      status: 'Returned',
      returnCode,
      returnReason,
    });

    const batchRef = db.collection(COLLECTIONS.ACH_BATCHES).doc(entry.batchId);
    const batchDoc = await batchRef.get();
    if (batchDoc.exists) {
      const b = batchDoc.data();
      await batchRef.update({
        returnedEntriesCount: Number(b.returnedEntriesCount || 0) + 1,
        status: 'Partially Returned',
      });
    }

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'FEDACH_ENTRY_RETURNED',
      resourceType: 'achEntries',
      resourceId: id,
      summary: `Returned FedACH entry ${entry.traceNumber} [${returnCode}]: ${returnReason}.`,
    });

    res.json({
      success: true,
      entry: { ...entry, status: 'Returned', returnCode, returnReason },
      returnTransaction: returnTx,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// 3. TREASURY AND SOVEREIGN FISCAL OPERATIONS
// ============================================================================
async function getTreasuryOverview(req, res, next) {
  try {
    const [tgaReserveDoc, treasuryAccSnap, treasuryTxSnap] = await Promise.all([
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(BRAND.TREASURY_MAIN_ACCOUNT_ID).get(),
      db.collection(COLLECTIONS.TREASURY_ACCOUNTS).get(),
      db.collection(COLLECTIONS.TREASURY_TRANSACTIONS).orderBy('createdAt', 'desc').get(),
    ]);

    const tgaReserve = tgaReserveDoc.exists ? tgaReserveDoc.data() : null;
    const treasuryTransactions = treasuryTxSnap.docs.map((d) => d.data());

    res.json({
      success: true,
      treasuryReserveAccount: tgaReserve,
      treasuryAccounts: treasuryAccSnap.docs.map((d) => d.data()),
      treasuryTransactions,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function executeTreasuryOperation(req, res, next) {
  try {
    const {
      operationType, // TREASURY_DEPOSIT, TREASURY_WITHDRAWAL, GOVERNMENT_PAYMENT
      counterpartyAccountId,
      amountMinor,
      fiscalCategory,
      description,
    } = req.body;

    const intAmountMinor = Number(amountMinor);
    let sourceAccountId = BRAND.TREASURY_MAIN_ACCOUNT_ID;
    let destinationAccountId = counterpartyAccountId || BRAND.MASTER_OMNIBUS_ACCOUNT_ID;
    let allowCentralBankOverdraft = false;

    if (operationType === 'TREASURY_DEPOSIT') {
      sourceAccountId = counterpartyAccountId || BRAND.MASTER_OMNIBUS_ACCOUNT_ID;
      destinationAccountId = BRAND.TREASURY_MAIN_ACCOUNT_ID;
      allowCentralBankOverdraft = sourceAccountId === BRAND.MASTER_OMNIBUS_ACCOUNT_ID;
    } else if (operationType === 'TREASURY_WITHDRAWAL') {
      sourceAccountId = BRAND.TREASURY_MAIN_ACCOUNT_ID;
      destinationAccountId = counterpartyAccountId || BRAND.MASTER_OMNIBUS_ACCOUNT_ID;
    } else if (operationType === 'GOVERNMENT_PAYMENT') {
      if (!counterpartyAccountId) {
        return res.status(400).json({
          success: false,
          error: 'MISSING_COUNTERPARTY',
          message: 'counterpartyAccountId is required for GOVERNMENT_PAYMENT.',
        });
      }
      sourceAccountId = BRAND.TREASURY_MAIN_ACCOUNT_ID;
      destinationAccountId = counterpartyAccountId;
    }

    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: getClientIdempotencyKey(req, 'treasury_op', `trs_${Date.now()}_${randomCode(6)}`),
      transactionType:
        operationType === 'TREASURY_DEPOSIT' ? 'TREASURY_DEPOSIT' : 'TREASURY_DISBURSEMENT',
      sourceAccountId,
      destinationAccountId,
      amountMinor: intAmountMinor,
      description: `Simulated Treasury Operation [${operationType}]: ${description}`,
      initiatedByUserId: req.user.id,
      approvedByUserId: req.user.id,
      allowCentralBankOverdraft,
    });

    const counterpartyDoc = await db
      .collection(COLLECTIONS.RESERVE_ACCOUNTS)
      .doc(counterpartyAccountId || BRAND.MASTER_OMNIBUS_ACCOUNT_ID)
      .get();
    const cpAcc = counterpartyDoc.exists ? counterpartyDoc.data() : {};

    const trsId = `trs_${Date.now()}_${randomCode(4)}`;
    const trsRecord = {
      id: trsId,
      referenceNumber: `CR-TRS-${formatDateTag()}-${randomCode(4)}`,
      treasuryAccountId: BRAND.TREASURY_MAIN_ACCOUNT_ID,
      counterpartyInstitutionId: cpAcc.institutionId || 'inst_central_reserve_master',
      counterpartyInstitutionName: cpAcc.institutionName || 'Central Reserve Omnibus',
      counterpartyAccountId: cpAcc.id || BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      counterpartyAccountNumber: cpAcc.accountNumber || 'CR-RSV-0000000001',
      operationType,
      amountMinor: intAmountMinor,
      fiscalCategory: fiscalCategory || 'Simulated Sovereign Fiscal Operation',
      description,
      transactionId: txRes.transaction.id,
      journalEntryId: txRes.journalEntry.id,
      status: 'Settled',
      createdByUserId: req.user.id,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.TREASURY_TRANSACTIONS).doc(trsId).set(trsRecord);

    // Sync TGA summary record balance
    const refreshedTga = await db
      .collection(COLLECTIONS.RESERVE_ACCOUNTS)
      .doc(BRAND.TREASURY_MAIN_ACCOUNT_ID)
      .get();
    if (refreshedTga.exists) {
      await db
        .collection(COLLECTIONS.TREASURY_ACCOUNTS)
        .doc(BRAND.TREASURY_MAIN_ACCOUNT_ID)
        .update({
          balanceMinor: refreshedTga.data().balanceMinor,
          availableBalanceMinor: refreshedTga.data().availableBalanceMinor,
          updatedAt: new Date().toISOString(),
        });
    }

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: `TREASURY_${operationType}`,
      resourceType: 'treasuryTransactions',
      resourceId: trsId,
      summary: `Executed simulated Treasury ${operationType} of ${formatMinorToUSD(
        intAmountMinor
      )} (${trsRecord.referenceNumber}).`,
    });

    res.status(201).json({
      success: true,
      treasuryTransaction: trsRecord,
      transaction: txRes.transaction,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// 4. MONETARY POLICY & ECONOMIC INDICATORS
// ============================================================================
async function getMonetaryPolicy(req, res, next) {
  try {
    const [policyDoc, historySnap] = await Promise.all([
      db.collection(COLLECTIONS.MONETARY_POLICY).doc('CURRENT_POLICY').get(),
      db.collection(COLLECTIONS.POLICY_HISTORY).orderBy('effectiveDate', 'desc').get(),
    ]);

    res.json({
      success: true,
      currentPolicy: policyDoc.exists ? policyDoc.data() : null,
      policyHistory: historySnap.docs.map((d) => d.data()),
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function updateMonetaryPolicy(req, res, next) {
  try {
    const {
      federalFundsTargetLowBps,
      federalFundsTargetHighBps,
      effectiveFedFundsRateBps,
      interestOnReserveBalancesBps,
      discountWindowPrimaryRateBps,
      overnightReverseRepoRateBps,
      policyStance,
      announcementTitle,
      statementSummary,
      decisionType = 'HOLD',
    } = req.body;

    const currentDoc = await db
      .collection(COLLECTIONS.MONETARY_POLICY)
      .doc('CURRENT_POLICY')
      .get();
    const prev = currentDoc.exists ? currentDoc.data() : { effectiveFedFundsRateBps: 458 };
    const changeBps = Number(effectiveFedFundsRateBps) - Number(prev.effectiveFedFundsRateBps || 0);
    const effectiveDate = dayjs().format('YYYY-MM-DD');
    const nowISO = new Date().toISOString();

    const updatedPolicy = {
      id: 'CURRENT_POLICY',
      federalFundsTargetLowBps: Number(federalFundsTargetLowBps),
      federalFundsTargetHighBps: Number(federalFundsTargetHighBps),
      effectiveFedFundsRateBps: Number(effectiveFedFundsRateBps),
      interestOnReserveBalancesBps: Number(interestOnReserveBalancesBps),
      discountWindowPrimaryRateBps: Number(discountWindowPrimaryRateBps),
      overnightReverseRepoRateBps: Number(overnightReverseRepoRateBps),
      reserveRequirementRatioBps: 0,
      policyStance: policyStance || 'MODERATELY_RESTRICTIVE',
      effectiveDate,
      announcementTitle,
      statementSummary,
      lastUpdatedByUserId: req.user.id,
      simulatedLabel: BRAND.BADGE_LABEL,
      updatedAt: nowISO,
    };

    await db.collection(COLLECTIONS.MONETARY_POLICY).doc('CURRENT_POLICY').set(updatedPolicy);

    const historyId = `pol_${Date.now()}`;
    const historyRecord = {
      id: historyId,
      effectiveDate,
      meetingCode: `CR-MPC-${dayjs().format('YYYYMMDD')}`,
      federalFundsTargetLowBps: updatedPolicy.federalFundsTargetLowBps,
      federalFundsTargetHighBps: updatedPolicy.federalFundsTargetHighBps,
      effectiveFedFundsRateBps: updatedPolicy.effectiveFedFundsRateBps,
      interestOnReserveBalancesBps: updatedPolicy.interestOnReserveBalancesBps,
      discountWindowPrimaryRateBps: updatedPolicy.discountWindowPrimaryRateBps,
      overnightReverseRepoRateBps: updatedPolicy.overnightReverseRepoRateBps,
      decisionType: changeBps > 0 ? 'HIKE' : changeBps < 0 ? 'CUT' : decisionType,
      changeBps,
      statementText: statementSummary,
      voteSplit: '12-0 (Simulator Policy Decision)',
      approvedByUserId: req.user.id,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
    };

    await db.collection(COLLECTIONS.POLICY_HISTORY).doc(historyId).set(historyRecord);

    // Sync POLICY_EFFR indicator
    await db
      .collection(COLLECTIONS.ECONOMIC_INDICATORS)
      .doc('ind_policy_effr')
      .update({
        previousValue: Number(((prev.effectiveFedFundsRateBps || 458) / 100).toFixed(2)),
        currentValue: Number((updatedPolicy.effectiveFedFundsRateBps / 100).toFixed(2)),
        updatedAt: nowISO,
      });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'MONETARY_POLICY_RATE_UPDATED',
      resourceType: 'monetaryPolicy',
      resourceId: 'CURRENT_POLICY',
      beforeState: prev,
      afterState: updatedPolicy,
      summary: `Updated simulated monetary policy target range to ${(
        updatedPolicy.federalFundsTargetLowBps / 100
      ).toFixed(2)}%–${(updatedPolicy.federalFundsTargetHighBps / 100).toFixed(2)}% (EFFR ${(
        updatedPolicy.effectiveFedFundsRateBps / 100
      ).toFixed(2)}%, IORB ${(updatedPolicy.interestOnReserveBalancesBps / 100).toFixed(2)}%).`,
    });

    await recordSecurityEvent({
      eventType: 'POLICY_RATE_CHANGE',
      severity: 'INFO',
      userId: req.user.id,
      email: req.user.email,
      ipAddress: req.ip,
      details: `Monetary Policy EFFR updated to ${(
        updatedPolicy.effectiveFedFundsRateBps / 100
      ).toFixed(2)}%`,
    });

    await createNotification({
      recipientRole: 'ALL',
      category: 'ANNOUNCEMENT',
      title: announcementTitle,
      message: statementSummary,
      actionUrl: '/monetary-policy',
      priority: 'INFO',
    });

    res.json({
      success: true,
      currentPolicy: updatedPolicy,
      historyRecord,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function getEconomicIndicators(req, res, next) {
  try {
    const [indicatorsSnap, dataSnap] = await Promise.all([
      db.collection(COLLECTIONS.ECONOMIC_INDICATORS).get(),
      db.collection(COLLECTIONS.ECONOMIC_DATA).orderBy('dateISO', 'asc').get(),
    ]);

    res.json({
      success: true,
      indicators: indicatorsSnap.docs.map((d) => d.data()),
      observations: dataSnap.docs.map((d) => d.data()),
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function addEconomicDataPoint(req, res, next) {
  try {
    const { indicatorCode, period, dateISO, value, notes } = req.body;
    const indSnap = await db
      .collection(COLLECTIONS.ECONOMIC_INDICATORS)
      .where('code', '==', indicatorCode)
      .limit(1)
      .get();

    if (indSnap.empty) {
      return res.status(404).json({
        success: false,
        error: 'INDICATOR_NOT_FOUND',
        message: `Economic indicator ${indicatorCode} not found.`,
      });
    }

    const indDoc = indSnap.docs[0];
    const ind = indDoc.data();
    const numValue = Number(value);

    const obsId = `edata_${period}_${indicatorCode}`;
    const observation = {
      id: obsId,
      indicatorCode,
      indicatorName: ind.name,
      period,
      dateISO: dateISO || dayjs().format('YYYY-MM-DD'),
      frequency: ind.frequency,
      value: numValue,
      benchmarkValue: ind.targetValue,
      dataClassification: 'OFFICIAL_DATA',
      notes: notes || 'Simulated macroeconomic update',
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.ECONOMIC_DATA).doc(obsId).set(observation);
    await indDoc.ref.update({
      previousValue: ind.currentValue,
      currentValue: numValue,
      updatedAt: new Date().toISOString(),
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'ECONOMIC_INDICATOR_UPDATED',
      resourceType: 'economicIndicators',
      resourceId: ind.id,
      summary: `Updated simulated economic indicator ${ind.name} (${period}) to ${numValue}${ind.unit}.`,
    });

    res.status(201).json({
      success: true,
      observation,
      indicator: { ...ind, previousValue: ind.currentValue, currentValue: numValue },
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// 5. BANKING SUPERVISION AND REGULATION
// ============================================================================
async function getSupervisionOverview(req, res, next) {
  try {
    const [casesSnap, examsSnap, risksSnap, actionsSnap] = await Promise.all([
      db.collection(COLLECTIONS.SUPERVISION_CASES).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.EXAMINATIONS).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.RISK_ASSESSMENTS).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.CORRECTIVE_ACTIONS).orderBy('createdAt', 'desc').get(),
    ]);

    let cases = casesSnap.docs.map((d) => d.data());
    let examinations = examsSnap.docs.map((d) => d.data());
    let riskAssessments = risksSnap.docs.map((d) => d.data());
    let correctiveActions = actionsSnap.docs.map((d) => d.data());

    if (req.user.portalType === 'CUSTOMER' && req.user.institutionId) {
      cases = cases.filter((c) => c.institutionId === req.user.institutionId);
      examinations = examinations.filter((e) => e.institutionId === req.user.institutionId);
      riskAssessments = riskAssessments.filter((r) => r.institutionId === req.user.institutionId);
      correctiveActions = correctiveActions.filter(
        (a) => a.institutionId === req.user.institutionId
      );
    }

    res.json({
      success: true,
      cases,
      examinations,
      riskAssessments,
      correctiveActions,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function createSupervisionCase(req, res, next) {
  try {
    const {
      institutionId,
      title,
      riskCategory,
      severity = 'MODERATE',
      findingsSummary,
      requirementText,
    } = req.body;

    const instDoc = await db.collection(COLLECTIONS.INSTITUTIONS).doc(institutionId).get();
    const instName = instDoc.exists ? instDoc.data().name : 'Participating Institution';

    const id = `sup_${Date.now()}_${randomCode(4)}`;
    const caseNumber = `CR-SUP-${dayjs().format('YYYY')}-${randomCode(4)}`;
    const nowISO = new Date().toISOString();

    const newCase = {
      id,
      caseNumber,
      institutionId,
      institutionName: instName,
      title,
      riskCategory: riskCategory || 'Compliance Risk',
      severity,
      status: 'Open',
      assignedExaminerId: req.user.id,
      assignedExaminerName: req.user.displayName,
      findingsSummary,
      internalReviewNotes: [
        {
          author: req.user.displayName,
          note: `Case opened: ${findingsSummary}`,
          timestamp: nowISO,
        },
      ],
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
      updatedAt: nowISO,
    };

    await db.collection(COLLECTIONS.SUPERVISION_CASES).doc(id).set(newCase);

    if (requirementText) {
      const mraId = `mra_${Date.now()}_${randomCode(3)}`;
      await db.collection(COLLECTIONS.CORRECTIVE_ACTIONS).doc(mraId).set({
        id: mraId,
        actionNumber: `CR-MRA-${randomCode(4)}`,
        supervisionCaseId: id,
        institutionId,
        institutionName: instName,
        classification:
          severity === 'HIGH' || severity === 'CRITICAL'
            ? 'MATTER_REQUIRING_IMMEDIATE_ATTENTION'
            : 'MATTER_REQUIRING_ATTENTION',
        requirementText,
        dueDate: dayjs().add(30, 'day').format('YYYY-MM-DD'),
        status: 'Open',
        institutionResponse: null,
        verifiedByStaffId: null,
        simulatedLabel: BRAND.BADGE_LABEL,
        createdAt: nowISO,
      });
    }

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'SUPERVISION_CASE_CREATED',
      resourceType: 'supervisionCases',
      resourceId: id,
      summary: `Opened supervisory case ${caseNumber} (${riskCategory}) for ${instName}.`,
    });

    res.status(201).json({
      success: true,
      supervisionCase: newCase,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function updateSupervisionCase(req, res, next) {
  try {
    const { id } = req.params;
    const { status, reviewNote, findingsSummary } = req.body;
    const ref = db.collection(COLLECTIONS.SUPERVISION_CASES).doc(id);
    const doc = await ref.get();

    if (!doc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Supervision case not found.',
      });
    }

    const current = doc.data();
    const notes = Array.isArray(current.internalReviewNotes)
      ? [...current.internalReviewNotes]
      : [];

    if (reviewNote) {
      notes.push({
        author: `${req.user.displayName} (${req.user.role})`,
        note: reviewNote,
        timestamp: new Date().toISOString(),
      });
    }

    const updates = {
      status: status || current.status,
      findingsSummary: findingsSummary || current.findingsSummary,
      internalReviewNotes: notes,
      updatedAt: new Date().toISOString(),
      closedAt: status === 'Closed' ? new Date().toISOString() : current.closedAt || null,
    };

    await ref.update(updates);

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'SUPERVISION_CASE_UPDATED',
      resourceType: 'supervisionCases',
      resourceId: id,
      summary: `Updated supervision case ${current.caseNumber} status to ${updates.status}.`,
    });

    res.json({
      success: true,
      supervisionCase: { ...current, ...updates },
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function createExamination(req, res, next) {
  try {
    const {
      institutionId,
      scope,
      scheduledStartDate,
      scheduledEndDate,
      compositeRating = 2,
      summaryReport,
    } = req.body;

    const instDoc = await db.collection(COLLECTIONS.INSTITUTIONS).doc(institutionId).get();
    const instName = instDoc.exists ? instDoc.data().name : 'Participating Institution';

    const id = `exm_${Date.now()}_${randomCode(4)}`;
    const exam = {
      id,
      examNumber: `CR-EXM-${dayjs().format('YYYY')}-${randomCode(4)}`,
      institutionId,
      institutionName: instName,
      scope: scope || 'FULL_SCOPE_CAMELS_SIM',
      scheduledStartDate: scheduledStartDate || dayjs().format('YYYY-MM-DD'),
      scheduledEndDate: scheduledEndDate || dayjs().add(21, 'day').format('YYYY-MM-DD'),
      leadExaminerId: req.user.id,
      leadExaminerName: req.user.displayName,
      status: 'Scheduled',
      compositeRating: Number(compositeRating),
      summaryReport:
        summaryReport || `Scheduled prudential examination for ${instName}.`,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.EXAMINATIONS).doc(id).set(exam);
    res.status(201).json({
      success: true,
      examination: exam,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// 6. DISCOUNT WINDOW AND LENDING SIMULATOR
// ============================================================================
async function getDiscountWindowOverview(req, res, next) {
  try {
    const [reqSnap, loansSnap, policyDoc] = await Promise.all([
      db.collection(COLLECTIONS.DISCOUNT_WINDOW_REQUESTS).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.DISCOUNT_WINDOW_LOANS).orderBy('disbursedAt', 'desc').get(),
      db.collection(COLLECTIONS.MONETARY_POLICY).doc('CURRENT_POLICY').get(),
    ]);

    let requests = reqSnap.docs.map((d) => d.data());
    let loans = loansSnap.docs.map((d) => d.data());

    if (req.user.portalType === 'CUSTOMER' && req.user.institutionId) {
      requests = requests.filter((r) => r.institutionId === req.user.institutionId);
      loans = loans.filter((l) => l.institutionId === req.user.institutionId);
    }

    const currentPolicy = policyDoc.exists ? policyDoc.data() : {};

    res.json({
      success: true,
      requests,
      loans,
      discountWindowPrimaryRateBps: currentPolicy.discountWindowPrimaryRateBps || 475,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function submitDiscountWindowRequest(req, res, next) {
  try {
    const {
      reserveAccountId,
      facilityType = 'PRIMARY_CREDIT',
      requestedAmountMinor,
      durationDays = 14,
      collateralType,
      collateralPledgedValueMinor,
    } = req.body;

    const accDoc = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(reserveAccountId).get();
    if (!accDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'ACCOUNT_NOT_FOUND',
        message: 'Reserve account not found.',
      });
    }

    const acc = accDoc.data();
    if (!assertInstitutionScope(req, acc.institutionId)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN_INSTITUTION_SCOPE',
        message: 'You can only request Discount Window credit for your own institution account.',
      });
    }
    const policyDoc = await db
      .collection(COLLECTIONS.MONETARY_POLICY)
      .doc('CURRENT_POLICY')
      .get();
    const baseRateBps = policyDoc.exists
      ? Number(policyDoc.data().discountWindowPrimaryRateBps || 475)
      : 475;
    const quotedRateBps = facilityType === 'SECONDARY_CREDIT' ? baseRateBps + 50 : baseRateBps;

    const id = `dwr_${Date.now()}_${randomCode(4)}`;
    const requestRecord = {
      id,
      requestNumber: `CR-DWR-${formatDateTag()}-${randomCode(4)}`,
      institutionId: acc.institutionId,
      institutionName: acc.institutionName,
      reserveAccountId: acc.id,
      reserveAccountNumber: acc.accountNumber,
      facilityType,
      requestedAmountMinor: Number(requestedAmountMinor),
      quotedInterestRateBps: quotedRateBps,
      durationDays: Number(durationDays),
      collateralType: collateralType || 'US_TREASURY_SECURITIES_SIM',
      collateralPledgedValueMinor: Number(collateralPledgedValueMinor),
      haircutBps: 500,
      status: 'Pending Review',
      reviewedByStaffId: null,
      reviewNotes: 'Submitted by institution for Discount Window underwriting review.',
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.DISCOUNT_WINDOW_REQUESTS).doc(id).set(requestRecord);

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'DISCOUNT_WINDOW_REQUEST_SUBMITTED',
      resourceType: 'discountWindowRequests',
      resourceId: id,
      summary: `Submitted Discount Window ${facilityType} request ${
        requestRecord.requestNumber
      } for ${formatMinorToUSD(requestedAmountMinor)} by ${acc.institutionName}.`,
    });

    res.status(201).json({
      success: true,
      request: requestRecord,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function approveAndDisburseDiscountWindowRequest(req, res, next) {
  try {
    const { id } = req.params;
    const { action = 'APPROVE', reviewNotes = '' } = req.body;
    const reqRef = db.collection(COLLECTIONS.DISCOUNT_WINDOW_REQUESTS).doc(id);
    const reqDoc = await reqRef.get();

    if (!reqDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Discount window request not found.',
      });
    }

    const dwReq = reqDoc.data();
    if (dwReq.status !== 'Pending Review') {
      return res.status(422).json({
        success: false,
        error: 'INVALID_STATUS',
        message: `Request is already ${dwReq.status}.`,
      });
    }

    if (action === 'REJECT') {
      await reqRef.update({
        status: 'Rejected',
        reviewedByStaffId: req.user.id,
        reviewNotes: reviewNotes || 'Collateral coverage insufficient under simulator rules.',
      });
      return res.json({
        success: true,
        request: { ...dwReq, status: 'Rejected', reviewNotes },
        simulatedLabel: BRAND.BADGE_LABEL,
      });
    }

    // Atomic Double-Entry Disbursement to Institution's Reserve Account
    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: `dw_disburse_${dwReq.id}`,
      transactionType: 'DISCOUNT_WINDOW_DISBURSEMENT',
      sourceAccountId: BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      destinationAccountId: dwReq.reserveAccountId,
      amountMinor: dwReq.requestedAmountMinor,
      description: `Simulated Discount Window ${dwReq.facilityType} Disbursement [${dwReq.requestNumber}]`,
      initiatedByUserId: req.user.id,
      approvedByUserId: req.user.id,
      allowCentralBankOverdraft: true,
    });

    const nowISO = new Date().toISOString();
    const loanId = `dwl_${Date.now()}_${randomCode(4)}`;
    const accruedInterestMinor = Math.round(
      (dwReq.requestedAmountMinor *
        (dwReq.quotedInterestRateBps / 10000) *
        dwReq.durationDays) /
        360
    );

    const loanRecord = {
      id: loanId,
      loanNumber: `CR-DWL-${formatDateTag()}-${randomCode(4)}`,
      requestId: dwReq.id,
      institutionId: dwReq.institutionId,
      institutionName: dwReq.institutionName,
      reserveAccountId: dwReq.reserveAccountId,
      reserveAccountNumber: dwReq.reserveAccountNumber,
      facilityType: dwReq.facilityType,
      principalAmountMinor: dwReq.requestedAmountMinor,
      accruedInterestMinor,
      outstandingBalanceMinor: dwReq.requestedAmountMinor + accruedInterestMinor,
      interestRateBps: dwReq.quotedInterestRateBps,
      durationDays: dwReq.durationDays,
      collateralType: dwReq.collateralType,
      collateralValueMinor: dwReq.collateralPledgedValueMinor,
      disbursedTransactionId: txRes.transaction.id,
      repaymentTransactionIds: [],
      status: 'Active',
      simulatedLabel: BRAND.BADGE_LABEL,
      disbursedAt: nowISO,
      maturityDate: dayjs(nowISO).add(dwReq.durationDays, 'day').format('YYYY-MM-DD'),
      repaidAt: null,
    };

    await db.collection(COLLECTIONS.DISCOUNT_WINDOW_LOANS).doc(loanId).set(loanRecord);
    await reqRef.update({
      status: 'Disbursed',
      reviewedByStaffId: req.user.id,
      reviewNotes:
        reviewNotes || 'Approved and disbursed via Central Reserve Double-Entry Accounting Engine.',
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'DISCOUNT_WINDOW_LOAN_DISBURSED',
      resourceType: 'discountWindowLoans',
      resourceId: loanId,
      summary: `Approved & disbursed Discount Window loan ${
        loanRecord.loanNumber
      } (${formatMinorToUSD(loanRecord.principalAmountMinor)}) to ${dwReq.institutionName}.`,
    });

    res.json({
      success: true,
      request: { ...dwReq, status: 'Disbursed' },
      loan: loanRecord,
      transaction: txRes.transaction,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function repayDiscountWindowLoan(req, res, next) {
  try {
    const { id } = req.params;
    const loanRef = db.collection(COLLECTIONS.DISCOUNT_WINDOW_LOANS).doc(id);
    const loanDoc = await loanRef.get();

    if (!loanDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Discount window loan not found.',
      });
    }

    const loan = loanDoc.data();
    if (!assertInstitutionScope(req, loan.institutionId)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN_INSTITUTION_SCOPE',
        message: 'You can only repay loans belonging to your own institution.',
      });
    }
    if (loan.status === 'Repaid') {
      return res.status(422).json({
        success: false,
        error: 'ALREADY_REPAID',
        message: 'This discount window loan has already been repaid in full.',
      });
    }

    const repaymentAmountMinor = Number(
      loan.outstandingBalanceMinor || loan.principalAmountMinor
    );

    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: `dw_repay_${loan.id}`,
      transactionType: 'DISCOUNT_WINDOW_REPAYMENT',
      sourceAccountId: loan.reserveAccountId,
      destinationAccountId: BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      amountMinor: repaymentAmountMinor,
      description: `Simulated Discount Window Loan Repayment [${loan.loanNumber}] (Principal + Accrued Interest)`,
      initiatedByUserId: req.user.id,
      approvedByUserId: req.user.id,
    });

    const repaidAt = new Date().toISOString();
    await loanRef.update({
      status: 'Repaid',
      outstandingBalanceMinor: 0,
      repaymentTransactionIds: [...(loan.repaymentTransactionIds || []), txRes.transaction.id],
      repaidAt,
    });

    if (loan.requestId) {
      await db
        .collection(COLLECTIONS.DISCOUNT_WINDOW_REQUESTS)
        .doc(loan.requestId)
        .update({ status: 'Repaid' });
    }

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'DISCOUNT_WINDOW_LOAN_REPAID',
      resourceType: 'discountWindowLoans',
      resourceId: id,
      summary: `Repaid Discount Window loan ${loan.loanNumber} (${formatMinorToUSD(
        repaymentAmountMinor
      )}) from ${loan.reserveAccountNumber}.`,
    });

    res.json({
      success: true,
      loan: { ...loan, status: 'Repaid', outstandingBalanceMinor: 0, repaidAt },
      transaction: txRes.transaction,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// 7. CURRENCY SERVICES SIMULATOR
// ============================================================================
async function getCurrencyOverview(req, res, next) {
  try {
    const [invSnap, reqSnap] = await Promise.all([
      db.collection(COLLECTIONS.CURRENCY_INVENTORY).get(),
      db.collection(COLLECTIONS.CURRENCY_REQUESTS).orderBy('createdAt', 'desc').get(),
    ]);

    let requests = reqSnap.docs.map((d) => d.data());
    if (req.user.portalType === 'CUSTOMER' && req.user.institutionId) {
      requests = requests.filter((r) => r.institutionId === req.user.institutionId);
    }

    res.json({
      success: true,
      inventory: invSnap.docs.map((d) => d.data()),
      requests,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function createCurrencyRequest(req, res, next) {
  try {
    const {
      reserveAccountId,
      requestType = 'DISTRIBUTION_ORDER', // DISTRIBUTION_ORDER, CURRENCY_RETURN, DAMAGED_UNFIT_RETURN
      denominationCode = 'USD_20',
      notesCount,
      damagedSerialSample,
    } = req.body;

    const accDoc = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(reserveAccountId).get();
    const invSnap = await db
      .collection(COLLECTIONS.CURRENCY_INVENTORY)
      .where('denominationCode', '==', denominationCode)
      .limit(1)
      .get();

    if (!accDoc.exists || invSnap.empty) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Reserve account or currency denomination not found.',
      });
    }

    const acc = accDoc.data();
    if (!assertInstitutionScope(req, acc.institutionId)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN_INSTITUTION_SCOPE',
        message: 'You can only submit currency orders for your own institution account.',
      });
    }
    const denom = invSnap.docs[0].data();
    const count = Math.floor(Number(notesCount));
    if (!Number.isInteger(count) || count <= 0 || count > 1_000_000) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_NOTES_COUNT',
        message: 'notesCount must be a positive integer between 1 and 1,000,000.',
      });
    }
    const totalValueMinor = count * Number(denom.unitValueMinor);

    const id = `creq_${Date.now()}_${randomCode(4)}`;
    const reqRecord = {
      id,
      requestNumber: `CR-CUR-${formatDateTag()}-${randomCode(4)}`,
      institutionId: acc.institutionId,
      institutionName: acc.institutionName,
      reserveAccountId: acc.id,
      reserveAccountNumber: acc.accountNumber,
      requestType,
      denominationCode,
      notesCount: count,
      totalValueMinor,
      damagedSerialSample: damagedSerialSample || null,
      status: 'Submitted',
      processedByStaffId: null,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
      processedAt: null,
    };

    await db.collection(COLLECTIONS.CURRENCY_REQUESTS).doc(id).set(reqRecord);
    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'CURRENCY_REQUEST_CREATED',
      resourceType: 'currencyRequests',
      resourceId: id,
      summary: `Submitted ${requestType} for ${count} x ${denominationCode} (${formatMinorToUSD(totalValueMinor)}).`,
    });
    res.status(201).json({
      success: true,
      request: reqRecord,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function processCurrencyRequest(req, res, next) {
  try {
    const { id } = req.params;
    const { action = 'FULFILL' } = req.body;
    const reqRef = db.collection(COLLECTIONS.CURRENCY_REQUESTS).doc(id);
    const reqDoc = await reqRef.get();

    if (!reqDoc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Currency request not found.',
      });
    }

    const cr = reqDoc.data();
    if (cr.status === 'Fulfilled') {
      return res.status(422).json({
        success: false,
        error: 'ALREADY_FULFILLED',
        message: 'Currency request is already fulfilled.',
      });
    }

    if (action === 'REJECT') {
      await reqRef.update({
        status: 'Rejected',
        processedByStaffId: req.user.id,
        processedAt: new Date().toISOString(),
      });
      return res.json({
        success: true,
        request: { ...cr, status: 'Rejected' },
        simulatedLabel: BRAND.BADGE_LABEL,
      });
    }

    const invSnap = await db
      .collection(COLLECTIONS.CURRENCY_INVENTORY)
      .where('denominationCode', '==', cr.denominationCode)
      .limit(1)
      .get();
    const invDoc = invSnap.docs[0];
    const inv = invDoc.data();

    const isDistribution = cr.requestType === 'DISTRIBUTION_ORDER';
    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: `currency_fulfill_${cr.id}`,
      transactionType: isDistribution ? 'RESERVE_DEBIT' : 'RESERVE_CREDIT',
      sourceAccountId: isDistribution ? cr.reserveAccountId : BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      destinationAccountId: isDistribution ? BRAND.MASTER_OMNIBUS_ACCOUNT_ID : cr.reserveAccountId,
      amountMinor: cr.totalValueMinor,
      description: `Simulated Currency Vault ${cr.requestType} [${cr.requestNumber}] (${cr.notesCount.toLocaleString()} x ${
        cr.denominationCode
      })`,
      initiatedByUserId: req.user.id,
      approvedByUserId: req.user.id,
      allowCentralBankOverdraft: !isDistribution,
    });

    const delta = isDistribution ? -cr.notesCount : cr.notesCount;
    const newVaultNotes = Math.max(0, Number(inv.vaultNotesCount) + delta);
    const newUnfit =
      cr.requestType === 'DAMAGED_UNFIT_RETURN'
        ? Number(inv.unfitDamagedNotesCount || 0) + cr.notesCount
        : Number(inv.unfitDamagedNotesCount || 0);

    await invDoc.ref.update({
      vaultNotesCount: newVaultNotes,
      fitNotesCount: Math.max(0, newVaultNotes - newUnfit),
      unfitDamagedNotesCount: newUnfit,
      totalValueMinor: newVaultNotes * Number(inv.unitValueMinor),
      updatedAt: new Date().toISOString(),
    });

    const processedAt = new Date().toISOString();
    await reqRef.update({
      status: 'Fulfilled',
      transactionId: txRes.transaction.id,
      processedByStaffId: req.user.id,
      processedAt,
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'CURRENCY_REQUEST_FULFILLED',
      resourceType: 'currencyRequests',
      resourceId: id,
      summary: `Fulfilled currency request ${cr.requestNumber} (${formatMinorToUSD(cr.totalValueMinor)}).`,
    });

    res.json({
      success: true,
      request: {
        ...cr,
        status: 'Fulfilled',
        transactionId: txRes.transaction.id,
        processedAt,
      },
      transaction: txRes.transaction,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// 8. NOTIFICATIONS, EMAIL TEMPLATES, ADMIN & RBAC
// ============================================================================
async function listNotifications(req, res, next) {
  try {
    const snap = await db
      .collection(COLLECTIONS.NOTIFICATIONS)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();
    let list = snap.docs.map((d) => d.data());
    if (req.user.portalType === 'CUSTOMER') {
      list = list.filter(
        (n) =>
          n.recipientInstitutionId === req.user.institutionId ||
          n.recipientUserId === req.user.id ||
          n.recipientRole === 'ALL' ||
          n.recipientRole === 'CUSTOMER'
      );
    }
    res.json({
      success: true,
      notifications: list,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    const { id } = req.params;
    if (!isSafeDocId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid notification ID.' });
    }
    const ref = db.collection(COLLECTIONS.NOTIFICATIONS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    const notif = doc.data();
    const isOwner =
      req.user.role === ROLES.ADMIN ||
      notif.recipientUserId === req.user.id ||
      (notif.recipientInstitutionId && notif.recipientInstitutionId === req.user.institutionId) ||
      notif.recipientRole === 'ALL';
    if (!isOwner) {
      return res.status(403).json({ success: false, message: 'Access denied to this notification.' });
    }
    await ref.update({ read: true });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

async function listEmailTemplates(req, res, next) {
  try {
    const snap = await db.collection(COLLECTIONS.EMAIL_TEMPLATES).get();
    res.json({
      success: true,
      templates: snap.docs.map((d) => d.data()),
      sentEmailLog: getSentEmailLog(),
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function updateEmailTemplate(req, res, next) {
  try {
    const { id } = req.params;
    const { subject, headerTitle, logoText, bodyHtml, footerText, category } = req.body;
    const ref = db.collection(COLLECTIONS.EMAIL_TEMPLATES).doc(id);
    const doc = await ref.get();
    if (!doc.exists) {
      return res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Email template not found.',
      });
    }

    const updates = {
      subject: subject ?? doc.data().subject,
      headerTitle: headerTitle ?? doc.data().headerTitle,
      logoText: logoText ?? doc.data().logoText,
      bodyHtml: bodyHtml !== undefined ? sanitizeHtmlBody(bodyHtml) : doc.data().bodyHtml,
      footerText: footerText || BRAND.WATERMARK,
      category: category ?? doc.data().category,
      updatedAt: new Date().toISOString(),
    };

    await ref.update(updates);

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'EMAIL_TEMPLATE_UPDATED',
      resourceType: 'emailTemplates',
      resourceId: id,
      summary: `Updated email template ${doc.data().templateKey}.`,
    });

    res.json({
      success: true,
      template: { ...doc.data(), ...updates },
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function getAdminUsersAndRoles(req, res, next) {
  try {
    const [usersSnap, staffSnap, settingsDoc] = await Promise.all([
      db.collection(COLLECTIONS.USERS).get(),
      db.collection(COLLECTIONS.STAFF_PROFILES).get(),
      db.collection(COLLECTIONS.SYSTEM_SETTINGS).doc('GLOBAL_SETTINGS').get(),
    ]);

    const roleMatrix = settingsDoc.exists
      ? settingsDoc.data().rolePermissionsMatrix || DEFAULT_ROLE_PERMISSIONS
      : DEFAULT_ROLE_PERMISSIONS;

    const sanitizedUsers = usersSnap.docs.map((d) => {
      const { passwordHash, passwordPlainDemo, ...safeUser } = d.data();
      return safeUser;
    });

    res.json({
      success: true,
      users: sanitizedUsers,
      staffProfiles: staffSnap.docs.map((d) => d.data()),
      roles: Object.values(ROLES),
      allPermissions: Object.values(PERMISSIONS),
      rolePermissionsMatrix: roleMatrix,
      systemSettings: settingsDoc.exists ? settingsDoc.data() : {},
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function updateRolePermissions(req, res, next) {
  try {
    const { role } = req.params;
    if (!Object.values(ROLES).includes(role)) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_ROLE',
        message: 'Role must be ADMIN, STAFF, or CUSTOMER.',
      });
    }
    const { permissions = [] } = req.body;
    const settingsRef = db.collection(COLLECTIONS.SYSTEM_SETTINGS).doc('GLOBAL_SETTINGS');
    const settingsDoc = await settingsRef.get();
    const currentMatrix = settingsDoc.exists
      ? settingsDoc.data().rolePermissionsMatrix || DEFAULT_ROLE_PERMISSIONS
      : DEFAULT_ROLE_PERMISSIONS;

    const updatedMatrix = {
      ...currentMatrix,
      [role]: permissions,
    };

    await settingsRef.update({
      rolePermissionsMatrix: updatedMatrix,
      updatedAt: new Date().toISOString(),
    });

    // Also update all users with that role
    const usersSnap = await db.collection(COLLECTIONS.USERS).where('role', '==', role).get();
    for (const uDoc of usersSnap.docs) {
      await uDoc.ref.update({ permissions });
    }

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'ROLE_PERMISSIONS_UPDATED',
      resourceType: 'systemSettings',
      resourceId: role,
      summary: `Updated granular permissions for role ${role} (${permissions.length} permissions granted).`,
    });

    res.json({
      success: true,
      role,
      permissions,
      rolePermissionsMatrix: updatedMatrix,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function createStaffMember(req, res, next) {
  try {
    const { email, displayName, role = ROLES.CUSTOMER, institutionId = null, password } = req.body;
    const normalizedRole = [ROLES.ADMIN, ROLES.STAFF, ROLES.CUSTOMER].includes(role) ? role : ROLES.CUSTOMER;
    const portalType = normalizedRole === ROLES.CUSTOMER ? 'CUSTOMER' : 'ADMIN';
    const userId = `usr_${normalizedRole.toLowerCase()}_${Date.now()}`;
    const permissions = DEFAULT_ROLE_PERMISSIONS[normalizedRole] || [];
    const nowISO = new Date().toISOString();

    let institutionName = normalizedRole === ROLES.CUSTOMER ? null : 'CENTRAL RESERVE Administration';
    let resolvedInstitutionId = normalizedRole === ROLES.CUSTOMER ? (institutionId || 'inst_01_meridian') : null;

    if (resolvedInstitutionId) {
      const instDoc = await db.collection(COLLECTIONS.INSTITUTIONS).doc(resolvedInstitutionId).get();
      if (instDoc.exists) institutionName = instDoc.data().name;
    }

    const tempPassword = password || `CR-${crypto.randomBytes(9).toString('base64url')}!9`;
    const passwordHash = await bcrypt.hash(String(tempPassword), 12);

    const userRecord = {
      id: userId,
      email: String(email).trim().toLowerCase(),
      passwordHash,
      tokenVersion: 1,
      failedLoginAttempts: 0,
      lockedUntil: null,
      displayName,
      role: normalizedRole,
      portalType,
      department: normalizedRole === ROLES.STAFF ? (req.body.department || 'Operations') : null,
      institutionId: resolvedInstitutionId,
      institutionName,
      permissions,
      mfaEnabled: true,
      status: 'ACTIVE',
      simulatedLabel: BRAND.BADGE_LABEL,
      lastLoginAt: nowISO,
      createdAt: nowISO,
    };

    await db.collection(COLLECTIONS.USERS).doc(userId).set(userRecord);

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'USER_PROVISIONED',
      resourceType: 'users',
      resourceId: userId,
      summary: `Provisioned ${normalizedRole} account for ${displayName} (${userRecord.email}).`,
    });

    const { passwordHash: _omitted, ...safeUser } = userRecord;
    res.status(201).json({ success: true, user: safeUser, simulatedLabel: BRAND.BADGE_LABEL });
  } catch (err) {
    next(err);
  }
}

async function getAuditAndSecurityLogs(req, res, next) {
  try {
    const [auditSnap, secSnap] = await Promise.all([
      db.collection(COLLECTIONS.AUDIT_LOGS).orderBy('timestamp', 'desc').limit(100).get(),
      db.collection(COLLECTIONS.SECURITY_EVENTS).orderBy('timestamp', 'desc').limit(100).get(),
    ]);

    res.json({
      success: true,
      auditLogs: auditSnap.docs.map((d) => d.data()),
      securityEvents: secSnap.docs.map((d) => d.data()),
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function resetDemoData(req, res, next) {
  try {
    const seedResult = await seedDatabase({ forceReset: true });
    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'DEMO_DATA_RESET_AND_RESEEDED',
      resourceType: 'systemSettings',
      resourceId: 'GLOBAL_SETTINGS',
      summary:
        'Administrator executed full dataset reset across all collections.',
    });
    res.json({
      success: true,
      seedResult,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// 9. WATERMARKED PDF DOCUMENT GENERATOR & ANALYTICS REPORTS
// ============================================================================
async function downloadWatermarkedPdf(req, res, next) {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to download financial documents.',
      });
    }

    const { type, id } = req.params;
    if (!ALLOWED_PDF_TYPES.has(type) || !isSafeDocId(id)) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_DOCUMENT_REQUEST',
        message: 'Invalid document type or identifier.',
      });
    }

    const docNum = `CR-DOC-${formatDateTag()}-${randomCode(5)}`;
    let documentTitle = 'Simulated Institutional Financial Document';
    let subtitle = type.toUpperCase();
    let metadataRows = [];
    let tableHeaders = [];
    let tableRows = [];
    let summaryNotes =
      'This document was dynamically generated by CENTRAL RESERVE (Educational Banking Simulator). All balances, accounts, and transactions are strictly simulated for educational and software-engineering purposes and do not represent a real bank account or financial instrument.';

    if (
      type === 'account-statement' ||
      type === 'account-summary' ||
      type === 'account-confirmation'
    ) {
      const accDoc = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(id).get();
      if (!accDoc.exists) {
        return res.status(404).json({ success: false, error: 'NOT_FOUND', message: 'Account not found.' });
      }
      const acc = accDoc.data();
      if (!assertInstitutionScope(req, acc.institutionId)) {
        return res.status(403).json({
          success: false,
          error: 'FORBIDDEN_DOCUMENT_SCOPE',
          message: 'Access denied to this account document.',
        });
      }

      const ledgerSnap = await db
        .collection(COLLECTIONS.LEDGER_ENTRIES)
        .where('accountId', '==', acc.id)
        .orderBy('createdAt', 'desc')
        .limit(15)
        .get();

      documentTitle =
        type === 'account-confirmation'
          ? 'Reserve Account Confirmation'
          : type === 'account-summary'
          ? 'Account Summary Statement'
          : 'Account Ledger Statement';

      metadataRows = [
        ['Document Classification', BRAND.WATERMARK],
        ['Institution / Account Holder', acc.institutionName],
        ['Account Number', acc.accountNumber],
        ['Account Title', acc.accountTitle],
        ['Account Category', acc.accountType],
        ['Operational Status', acc.status],
        ['Current Ledger Balance', `${formatMinorToUSD(acc.balanceMinor)} USD`],
        ['Available Balance', `${formatMinorToUSD(acc.availableBalanceMinor)} USD`],
      ];

      tableHeaders = ['Timestamp (UTC)', 'Reference', 'Direction', 'Amount (USD)', 'Balance After'];
      tableRows = ledgerSnap.docs.map((d) => {
        const l = d.data();
        return [
          (l.createdAt || '').slice(0, 16).replace('T', ' '),
          l.referenceNumber || l.journalNumber,
          l.direction,
          formatMinorToUSD(l.amountMinor),
          formatMinorToUSD(l.balanceAfterMinor),
        ];
      });
    } else if (type === 'transaction-receipt') {
      let txDoc = await db.collection(COLLECTIONS.TRANSACTIONS).doc(id).get();
      if (!txDoc.exists) {
        const fwDoc = await db.collection(COLLECTIONS.FEDWIRE_SIMULATIONS).doc(id).get();
        if (fwDoc.exists && fwDoc.data().transactionId) {
          txDoc = await db
            .collection(COLLECTIONS.TRANSACTIONS)
            .doc(fwDoc.data().transactionId)
            .get();
        }
      }
      if (!txDoc.exists) {
        return res.status(404).json({ success: false, error: 'NOT_FOUND', message: 'Transaction not found.' });
      }
      const tx = txDoc.data();
      const canViewTx =
        req.user.role === ROLES.ADMIN ||
        assertInstitutionScope(req, tx.sourceInstitutionId) ||
        assertInstitutionScope(req, tx.destinationInstitutionId);
      if (!canViewTx) {
        return res.status(403).json({
          success: false,
          error: 'FORBIDDEN_DOCUMENT_SCOPE',
          message: 'Access denied to this transaction receipt.',
        });
      }

      documentTitle = 'Transaction Receipt';
      metadataRows = [
        ['Document Classification', BRAND.WATERMARK],
        ['Transaction Reference', tx.referenceNumber],
        ['Journal Entry Reference', tx.journalNumber || 'Balanced Double-Entry Journal'],
        ['Transaction Channel', tx.transactionType],
        ['Originating Account', `${tx.sourceInstitutionName} (${tx.sourceAccountNumber})`],
        [
          'Receiving Account',
          `${tx.destinationInstitutionName} (${tx.destinationAccountNumber})`,
        ],
        ['Amount', `${formatMinorToUSD(tx.amountMinor)} USD`],
        ['Settlement Status', tx.status],
        ['Timestamp', tx.createdAt],
      ];
      tableHeaders = ['Leg Type', 'Account Number', 'Institution', 'Amount', 'Status'];
      tableRows = [
        [
          'DEBIT LEG',
          tx.sourceAccountNumber,
          tx.sourceInstitutionName,
          formatMinorToUSD(tx.amountMinor),
          'IMMUTABLE POSTED',
        ],
        [
          'CREDIT LEG',
          tx.destinationAccountNumber,
          tx.destinationInstitutionName,
          formatMinorToUSD(tx.amountMinor),
          'IMMUTABLE POSTED',
        ],
      ];
    } else if (type === 'direct-deposit-form') {
      const accDoc = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(id).get();
      if (!accDoc.exists) {
        return res.status(404).json({ success: false, error: 'NOT_FOUND', message: 'Account not found.' });
      }
      const acc = accDoc.data();
      if (!assertInstitutionScope(req, acc.institutionId)) {
        return res.status(403).json({
          success: false,
          error: 'FORBIDDEN_DOCUMENT_SCOPE',
          message: 'Access denied to this direct deposit form.',
        });
      }
      const instDoc = acc.institutionId
        ? await db.collection(COLLECTIONS.INSTITUTIONS).doc(acc.institutionId).get()
        : null;
      const inst = instDoc && instDoc.exists ? instDoc.data() : { demoRoutingId: 'CR-INST-100101' };

      documentTitle = 'Direct Deposit Authorization Form (Pre-Filled)';
      subtitle = 'DIRECT DEPOSIT PAYROLL & ELECTRONIC CREDIT SETUP';
      metadataRows = [
        ['Document Classification', BRAND.WATERMARK],
        ['Account Holder / Entity', acc.institutionName],
        ['Financial Institution', BRAND.NAME],
        ['Routing Number', inst.demoRoutingId || 'CR-INST-100101'],
        ['Account Number', acc.accountNumber],
        ['Account Title & Type', `${acc.accountTitle} (${acc.accountType})`],
        ['Deposit Allocation', '100% of Net Pay (or Specified Dollar Amount)'],
      ];
      tableHeaders = ['Field', 'Pre-Filled Instruction'];
      tableRows = [
        ['Employer / Payer Name', '______________________________________________'],
        ['Employee / Payee Signature', '______________________________________________'],
        ['Effective Date', dayjs().format('YYYY-MM-DD')],
        ['Authorization Note', 'I authorize recurring electronic direct deposits to the account above.'],
      ];
    } else {
      // settlement-report, compliance-report, lending-summary, financial-activity-report
      if (req.user.role !== ROLES.ADMIN) {
        return res.status(403).json({
          success: false,
          error: 'FORBIDDEN_ROLE',
          message: 'System-wide regulatory reports require Administrator privileges.',
        });
      }
      const txSnap = await db
        .collection(COLLECTIONS.TRANSACTIONS)
        .orderBy('createdAt', 'desc')
        .limit(14)
        .get();
      documentTitle = `${type.replace(/-/g, ' ').toUpperCase()}`;
      metadataRows = [
        ['Document Classification', BRAND.WATERMARK],
        ['Report Type', documentTitle],
        ['Issuing Platform', `${BRAND.NAME} — ${BRAND.SUBTITLE}`],
        ['Generated By', `${req.user.displayName} (${req.user.role})`],
      ];
      tableHeaders = ['Date', 'Reference', 'Type', 'Source -> Destination', 'Amount (USD)'];
      tableRows = txSnap.docs.map((d) => {
        const t = d.data();
        return [
          (t.createdAt || '').slice(0, 10),
          t.referenceNumber,
          t.transactionType,
          `${t.sourceAccountNumber} -> ${t.destinationAccountNumber}`,
          formatMinorToUSD(t.amountMinor),
        ];
      });
    }

    const pdfBuffer = await generateWatermarkedPdfBuffer({
      documentType: type,
      documentTitle,
      documentNumber: docNum,
      subtitle,
      metadataRows,
      tableHeaders,
      tableRows,
      summaryNotes,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="CENTRAL-RESERVE-${type}-${id}.pdf"`
    );
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

async function getComprehensiveReportsData(req, res, next) {
  try {
    const [
      institutionsSnap,
      accountsSnap,
      txSnap,
      settlementsSnap,
      treasuryTxSnap,
      policyHistorySnap,
      casesSnap,
      risksSnap,
      loansSnap,
      auditSnap,
    ] = await Promise.all([
      db.collection(COLLECTIONS.INSTITUTIONS).get(),
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).get(),
      db.collection(COLLECTIONS.TRANSACTIONS).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.SETTLEMENT_RECORDS).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.TREASURY_TRANSACTIONS).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.POLICY_HISTORY).orderBy('effectiveDate', 'desc').get(),
      db.collection(COLLECTIONS.SUPERVISION_CASES).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.RISK_ASSESSMENTS).orderBy('createdAt', 'desc').get(),
      db.collection(COLLECTIONS.DISCOUNT_WINDOW_LOANS).orderBy('disbursedAt', 'desc').get(),
      db.collection(COLLECTIONS.AUDIT_LOGS).orderBy('timestamp', 'desc').limit(100).get(),
    ]);

    res.json({
      success: true,
      reports: {
        institutions: institutionsSnap.docs
          .map((d) => d.data())
          .filter((i) => i.id !== 'inst_central_reserve_master'),
        reserveAccounts: accountsSnap.docs
          .map((d) => d.data())
          .filter((a) => a.id !== BRAND.MASTER_OMNIBUS_ACCOUNT_ID),
        transactions: txSnap.docs.map((d) => d.data()),
        settlements: settlementsSnap.docs.map((d) => d.data()),
        treasuryTransactions: treasuryTxSnap.docs.map((d) => d.data()),
        policyHistory: policyHistorySnap.docs.map((d) => d.data()),
        supervisionCases: casesSnap.docs.map((d) => d.data()),
        riskAssessments: risksSnap.docs.map((d) => d.data()),
        discountWindowLoans: loansSnap.docs.map((d) => d.data()),
        auditLogs: auditSnap.docs.map((d) => d.data()),
      },
      watermarkText: BRAND.WATERMARK,
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// 10. CUSTOMER ONLINE BANKING SERVICES (DISPUTES, STOP PAYMENTS, TRAVEL, PREFS)
// ============================================================================
async function getCustomerServices(req, res, next) {
  try {
    const institutionId = req.query.institutionId || req.user.institutionId || 'inst_01_meridian';
    if (!assertInstitutionScope(req, institutionId)) {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN_SCOPE',
        message: 'Access denied to this customer service record.',
      });
    }

    const [ticketsSnap, profileDoc] = await Promise.all([
      db.collection(COLLECTIONS.SUPPORT_TICKETS).where('institutionId', '==', institutionId).get(),
      db.collection(COLLECTIONS.USER_PROFILES).doc(`prof_${req.user.id}`).get(),
    ]);

    const items = ticketsSnap.docs
      .map((d) => d.data())
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const profile = profileDoc.exists ? profileDoc.data() : {};

    res.json({
      success: true,
      disputes: items.filter((i) => i.serviceType === 'DISPUTE'),
      stopPayments: items.filter((i) => i.serviceType === 'STOP_PAYMENT'),
      travelNotices: items.filter((i) => i.serviceType === 'TRAVEL_NOTICE'),
      preferences: {
        eStatementsEnrolled: Boolean(profile.eStatementsEnrolled),
        mobilePhone: profile.phone || '+1 (555) 019-2800',
        passwordLastUpdatedAt: profile.passwordLastUpdatedAt || null,
        savingsGoalName: profile.savingsGoalName || 'Emergency Liquidity Reserve Goal',
        savingsGoalTargetMinor: Number(profile.savingsGoalTargetMinor || 250000000),
        cardFrozenDemo: Boolean(profile.cardFrozenDemo),
      },
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

async function createCustomerDispute(req, res, next) {
  try {
    const institutionId =
      req.user.role === ROLES.ADMIN && req.body.institutionId
        ? req.body.institutionId
        : req.user.institutionId || 'inst_01_meridian';
    const { transactionRef, amountMinor = 0, reason, details } = req.body;
    const id = `dsp_${Date.now()}_${randomCode(4)}`;
    const record = {
      id,
      ticketNumber: `CR-DSP-${randomCode(5)}`,
      serviceType: 'DISPUTE',
      institutionId,
      submittedByUserId: req.user.id,
      submittedByName: req.user.displayName,
      submittedByEmail: req.user.email,
      transactionRef: transactionRef || 'N/A',
      amountMinor: Number(amountMinor || 0),
      category: reason || 'Unauthorized or Incorrect Transaction (Simulated)',
      subject: `Dispute: ${transactionRef || 'Account Transaction'}`,
      message: details || reason || 'Customer submitted simulated transaction dispute.',
      status: 'Under Review',
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.SUPPORT_TICKETS).doc(id).set(record);
    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'CUSTOMER_DISPUTE_SUBMITTED',
      resourceType: 'supportTickets',
      resourceId: id,
      summary: `Submitted simulated transaction dispute ${record.ticketNumber} for ${record.transactionRef}.`,
    });

    res.status(201).json({ success: true, dispute: record, simulatedLabel: BRAND.BADGE_LABEL });
  } catch (err) {
    next(err);
  }
}

async function createStopPayment(req, res, next) {
  try {
    const institutionId =
      req.user.role === ROLES.ADMIN && req.body.institutionId
        ? req.body.institutionId
        : req.user.institutionId || 'inst_01_meridian';
    const { accountNumber, payeeName, checkOrReference, amountMinor = 0, reason } = req.body;
    const id = `stp_${Date.now()}_${randomCode(4)}`;
    const record = {
      id,
      ticketNumber: `CR-STP-${randomCode(5)}`,
      serviceType: 'STOP_PAYMENT',
      institutionId,
      submittedByUserId: req.user.id,
      submittedByName: req.user.displayName,
      submittedByEmail: req.user.email,
      accountNumber: accountNumber || 'Primary Account',
      payeeName: payeeName || 'Counterparty',
      checkOrReference: checkOrReference || 'N/A',
      amountMinor: Number(amountMinor || 0),
      category: 'Stop Payment Order',
      subject: `Stop Payment: ${payeeName || checkOrReference}`,
      message: reason || 'Customer requested simulated stop payment.',
      status: 'Active',
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.SUPPORT_TICKETS).doc(id).set(record);
    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'CUSTOMER_STOP_PAYMENT_CREATED',
      resourceType: 'supportTickets',
      resourceId: id,
      summary: `Logged simulated stop payment ${record.ticketNumber} on ${record.accountNumber}.`,
    });

    res.status(201).json({ success: true, stopPayment: record, simulatedLabel: BRAND.BADGE_LABEL });
  } catch (err) {
    next(err);
  }
}

async function createTravelNotice(req, res, next) {
  try {
    const institutionId =
      req.user.role === ROLES.ADMIN && req.body.institutionId
        ? req.body.institutionId
        : req.user.institutionId || 'inst_01_meridian';
    const { destination, startDate, endDate, notes } = req.body;
    const id = `trv_${Date.now()}_${randomCode(4)}`;
    const record = {
      id,
      ticketNumber: `CR-TRV-${randomCode(5)}`,
      serviceType: 'TRAVEL_NOTICE',
      institutionId,
      submittedByUserId: req.user.id,
      submittedByName: req.user.displayName,
      submittedByEmail: req.user.email,
      destination: destination || 'International / Out-of-State',
      startDate: startDate || dayjs().format('YYYY-MM-DD'),
      endDate: endDate || dayjs().add(7, 'day').format('YYYY-MM-DD'),
      category: 'Travel Notification',
      subject: `Travel Notice: ${destination || 'Upcoming Travel'}`,
      message: notes || 'Simulated travel notice for uninterrupted account access.',
      status: 'Active',
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.SUPPORT_TICKETS).doc(id).set(record);
    res.status(201).json({ success: true, travelNotice: record, simulatedLabel: BRAND.BADGE_LABEL });
  } catch (err) {
    next(err);
  }
}

async function updateCustomerPreferences(req, res, next) {
  try {
    const {
      eStatementsEnrolled,
      mobilePhone,
      passwordUpdated,
      savingsGoalName,
      savingsGoalTargetMinor,
      cardFrozenDemo,
    } = req.body;

    const profRef = db.collection(COLLECTIONS.USER_PROFILES).doc(`prof_${req.user.id}`);
    const profDoc = await profRef.get();
    const existing = profDoc.exists ? profDoc.data() : { id: `prof_${req.user.id}`, userId: req.user.id };

    const updates = {
      ...existing,
      updatedAt: new Date().toISOString(),
    };
    if (eStatementsEnrolled !== undefined) updates.eStatementsEnrolled = Boolean(eStatementsEnrolled);
    if (mobilePhone !== undefined) updates.phone = String(mobilePhone);
    if (passwordUpdated) updates.passwordLastUpdatedAt = new Date().toISOString();
    if (savingsGoalName !== undefined) updates.savingsGoalName = String(savingsGoalName);
    if (savingsGoalTargetMinor !== undefined)
      updates.savingsGoalTargetMinor = Number(savingsGoalTargetMinor);
    if (cardFrozenDemo !== undefined) updates.cardFrozenDemo = Boolean(cardFrozenDemo);

    await profRef.set(updates, { merge: true });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'CUSTOMER_PREFERENCES_UPDATED',
      resourceType: 'userProfiles',
      resourceId: `prof_${req.user.id}`,
      summary: `Updated customer online banking preferences/security settings for ${req.user.email}.`,
    });

    res.json({
      success: true,
      preferences: {
        eStatementsEnrolled: Boolean(updates.eStatementsEnrolled),
        mobilePhone: updates.phone,
        passwordLastUpdatedAt: updates.passwordLastUpdatedAt || null,
        savingsGoalName: updates.savingsGoalName || 'Emergency Liquidity Reserve Goal',
        savingsGoalTargetMinor: Number(updates.savingsGoalTargetMinor || 250000000),
        cardFrozenDemo: Boolean(updates.cardFrozenDemo),
      },
      simulatedLabel: BRAND.BADGE_LABEL,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listFedwireTransfers,
  initiateFedwireTransfer,
  processQueuedFedwire,
  reverseFedwireTransfer,
  listAchBatches,
  createAchBatch,
  settleAchBatch,
  returnAchEntry,
  getTreasuryOverview,
  executeTreasuryOperation,
  getMonetaryPolicy,
  updateMonetaryPolicy,
  getEconomicIndicators,
  addEconomicDataPoint,
  getSupervisionOverview,
  createSupervisionCase,
  updateSupervisionCase,
  createExamination,
  getDiscountWindowOverview,
  submitDiscountWindowRequest,
  approveAndDisburseDiscountWindowRequest,
  repayDiscountWindowLoan,
  getCurrencyOverview,
  createCurrencyRequest,
  processCurrencyRequest,
  listNotifications,
  markNotificationRead,
  listEmailTemplates,
  updateEmailTemplate,
  getAdminUsersAndRoles,
  updateRolePermissions,
  createStaffMember,
  getAuditAndSecurityLogs,
  resetDemoData,
  downloadWatermarkedPdf,
  getComprehensiveReportsData,
  getCustomerServices,
  createCustomerDispute,
  createStopPayment,
  createTravelNotice,
  updateCustomerPreferences,
};

// ============================================================================
// CENTRAL RESERVE — CUSTOMER CARDS, TRANSFERS HUB & LOAN PRE-QUALIFICATION API
// ============================================================================

const dayjs = require('dayjs');
const { db } = require('../config/firebaseAdmin');
const { BRAND, COLLECTIONS } = require('../config/constants');
const {
  postDoubleEntryTransaction,
  formatMinorToUSD,
  randomCode,
  formatDateTag,
} = require('../services/accountingEngine');
const { recordAuditLog, createNotification } = require('../services/auditService');
const {
  assertInstitutionScope,
  isSafeDocId,
  requireOwnedAccount,
} = require('../middleware/rbacMiddleware');
const { getClientIdempotencyKey } = require('../middleware/securityMiddleware');

const MAX_ACTIVE_VIRTUAL_CARDS = 5;
const MAX_AUTO_CREDIT_LIMIT_MINOR = 100_000_00; // $100,000 hard auto-approval cap

function sanitizeCardForList(card) {
  const { cardNumberDemo, cvvDemo, ...safeCard } = card;
  return safeCard;
}

function generateDemoCardDigits(prefix = '4532') {
  const g2 = String(Math.floor(1000 + Math.random() * 8999));
  const g3 = String(Math.floor(1000 + Math.random() * 8999));
  const g4 = String(Math.floor(1000 + Math.random() * 8999));
  return {
    full: `${prefix} ${g2} ${g3} ${g4}`,
    masked: `•••• •••• •••• ${g4}`,
    last4: g4,
    cvv: String(Math.floor(100 + Math.random() * 899)),
    expiry: dayjs().add(4, 'year').format('MM/YY'),
  };
}

function calculateMonthlyPaymentMinor(principalMinor, aprBps, termMonths) {
  const P = Number(principalMinor || 0);
  const n = Math.max(1, Number(termMonths || 12));
  const r = Number(aprBps || 0) / 10000 / 12;
  if (r <= 0) return Math.round(P / n);
  const factor = Math.pow(1 + r, n);
  return Math.round((P * (r * factor)) / (factor - 1));
}

// ============================================================================
// CATEGORY 2: DEBIT & CREDIT CARDS, CONTROLS, REPLACEMENT, PIN & REWARDS
// ============================================================================
async function getCustomerCards(req, res, next) {
  try {
    const institutionId = req.query.institutionId || req.user.institutionId || 'inst_01_meridian';
    if (!assertInstitutionScope(req, institutionId)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const [cardsSnap, reqSnap] = await Promise.all([
      db.collection(COLLECTIONS.CUSTOMER_CARDS).where('institutionId', '==', institutionId).get(),
      db.collection(COLLECTIONS.CARD_REQUESTS).where('institutionId', '==', institutionId).get(),
    ]);

    const cards = cardsSnap.docs
      .map((d) => sanitizeCardForList(d.data()))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const cardRequests = reqSnap.docs
      .map((d) => d.data())
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const totalRewardsPoints = cards.reduce((s, c) => s + Number(c.rewardsPoints || 0), 0);

    res.json({
      success: true,
      cards,
      cardRequests,
      totalRewardsPoints,
      rewardsCashValueMinor: totalRewardsPoints, // 100 points = $1.00 = 100 cents
    });
  } catch (err) {
    next(err);
  }
}

async function revealCardDetails(req, res, next) {
  try {
    const { id } = req.params;
    if (!isSafeDocId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid card ID.' });
    }
    const cardDoc = await db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(id).get();
    if (!cardDoc.exists) {
      return res.status(404).json({ success: false, message: 'Card not found.' });
    }
    const card = cardDoc.data();
    if (!assertInstitutionScope(req, card.institutionId)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'CARD_DETAILS_REVEALED',
      resourceType: 'customerCards',
      resourceId: id,
      summary: `Revealed card details for ${card.cardLabel} (•••• ${card.last4}).`,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      cardId: card.id,
      cardNumberDemo: card.cardNumberDemo,
      cvvDemo: card.cvvDemo,
      expiry: card.expiry,
    });
  } catch (err) {
    next(err);
  }
}

async function issueVirtualCard(req, res, next) {
  try {
    const institutionId = req.user.institutionId || 'inst_01_meridian';
    const {
      cardType = 'DEBIT',
      cardLabel = 'Virtual Everyday Card',
      linkedAccountId = null,
      dailySpendLimitMinor = 5000_00,
    } = req.body;

    if (linkedAccountId) {
      await requireOwnedAccount(req, linkedAccountId, 'linked account');
    }

    // Cap active virtual cards per institution to prevent abuse
    const existingCardsSnap = await db
      .collection(COLLECTIONS.CUSTOMER_CARDS)
      .where('institutionId', '==', institutionId)
      .get();
    const activeVirtualCount = existingCardsSnap.docs
      .map((d) => d.data())
      .filter((c) => c.cardFormat === 'VIRTUAL' && c.status !== 'Replaced').length;
    if (activeVirtualCount >= MAX_ACTIVE_VIRTUAL_CARDS) {
      return res.status(422).json({
        success: false,
        error: 'VIRTUAL_CARD_LIMIT_REACHED',
        message: `Maximum of ${MAX_ACTIVE_VIRTUAL_CARDS} active virtual cards allowed per account.`,
      });
    }

    const digits = generateDemoCardDigits(cardType === 'CREDIT' ? '5412' : '4532');
    const id = `crd_${Date.now()}_${randomCode(4)}`;
    const nowISO = new Date().toISOString();

    const newCard = {
      id,
      institutionId,
      userId: req.user.id,
      cardholderName: req.user.displayName,
      cardType: cardType === 'CREDIT' ? 'CREDIT' : 'DEBIT',
      cardFormat: 'VIRTUAL',
      cardLabel,
      linkedAccountId,
      last4: digits.last4,
      maskedNumber: digits.masked,
      cardNumberDemo: digits.full,
      expiry: digits.expiry,
      cvvDemo: digits.cvv,
      status: 'Active',
      dailySpendLimitMinor: Number(dailySpendLimitMinor || 5000_00),
      atmLimitMinor: 1000_00,
      allowInternational: true,
      allowOnline: true,
      allowContactless: true,
      pinSet: true,
      creditLimitMinor: cardType === 'CREDIT' ? 25000_00 : 0,
      currentBalanceMinor: 0,
      // New cards start at 0 rewards points; points accrue only via settled spend
      rewardsPoints: 0,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO,
      updatedAt: nowISO,
    };

    await db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(id).set(newCard);

    const reqId = `creq_crd_${Date.now()}`;
    await db.collection(COLLECTIONS.CARD_REQUESTS).doc(reqId).set({
      id: reqId,
      institutionId,
      userId: req.user.id,
      cardId: id,
      requestType: 'NEW_VIRTUAL_CARD',
      reason: `Issued ${cardLabel} ending in ${digits.last4}`,
      status: 'Completed',
      createdAt: nowISO,
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'VIRTUAL_CARD_ISSUED',
      resourceType: 'customerCards',
      resourceId: id,
      summary: `Issued virtual ${newCard.cardType} card (${cardLabel}, ending in ${digits.last4}).`,
    });

    res.status(201).json({ success: true, card: sanitizeCardForList(newCard) });
  } catch (err) {
    next(err);
  }
}

async function updateCardControls(req, res, next) {
  try {
    const { id } = req.params;
    const ref = db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, message: 'Card not found.' });
    }

    const card = doc.data();
    if (!assertInstitutionScope(req, card.institutionId)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (card.status === 'Replaced') {
      return res.status(422).json({
        success: false,
        message: 'This card has been replaced and can no longer be modified.',
      });
    }

    const {
      status,
      dailySpendLimitMinor,
      atmLimitMinor,
      allowInternational,
      allowOnline,
      allowContactless,
      newPin,
    } = req.body;

    const updates = { updatedAt: new Date().toISOString() };
    if (status === 'Active' || status === 'Locked') updates.status = status;
    if (dailySpendLimitMinor !== undefined)
      updates.dailySpendLimitMinor = Math.max(100_00, Number(dailySpendLimitMinor));
    if (atmLimitMinor !== undefined)
      updates.atmLimitMinor = Math.max(100_00, Number(atmLimitMinor));
    if (allowInternational !== undefined) updates.allowInternational = Boolean(allowInternational);
    if (allowOnline !== undefined) updates.allowOnline = Boolean(allowOnline);
    if (allowContactless !== undefined) updates.allowContactless = Boolean(allowContactless);
    if (newPin && /^\d{4}$/.test(String(newPin))) {
      updates.pinSet = true;
      updates.pinLastUpdatedAt = new Date().toISOString();
    }

    await ref.update(updates);

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'CARD_CONTROLS_UPDATED',
      resourceType: 'customerCards',
      resourceId: id,
      summary: `Updated card controls for ${card.cardLabel} (•••• ${card.last4}).`,
    });

    res.json({ success: true, card: sanitizeCardForList({ ...card, ...updates }) });
  } catch (err) {
    next(err);
  }
}

async function replaceCard(req, res, next) {
  try {
    const { id } = req.params;
    const { reason = 'Damaged Card Replacement', reportLostOrStolen = false } = req.body;
    const ref = db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, message: 'Card not found.' });
    }

    const oldCard = doc.data();
    if (!assertInstitutionScope(req, oldCard.institutionId)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const nowISO = new Date().toISOString();
    await ref.update({
      status: 'Replaced',
      replacedReason: reason,
      updatedAt: nowISO,
    });

    const digits = generateDemoCardDigits(oldCard.cardType === 'CREDIT' ? '5412' : '4532');
    const newId = `crd_${Date.now()}_${randomCode(4)}`;
    const replacementCard = {
      ...oldCard,
      id: newId,
      last4: digits.last4,
      maskedNumber: digits.masked,
      cardNumberDemo: digits.full,
      cvvDemo: digits.cvv,
      expiry: digits.expiry,
      status: 'Active',
      replacedCardId: oldCard.id,
      createdAt: nowISO,
      updatedAt: nowISO,
    };

    await db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(newId).set(replacementCard);

    const reqId = `creq_rep_${Date.now()}`;
    await db.collection(COLLECTIONS.CARD_REQUESTS).doc(reqId).set({
      id: reqId,
      institutionId: oldCard.institutionId,
      userId: req.user.id,
      cardId: newId,
      requestType: reportLostOrStolen ? 'LOST_STOLEN' : 'REPLACEMENT',
      reason: `${reason} (Old •••• ${oldCard.last4} retired → New •••• ${digits.last4} active)`,
      status: 'Completed',
      createdAt: nowISO,
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: reportLostOrStolen ? 'CARD_REPORTED_LOST_REPLACED' : 'CARD_REPLACED',
      resourceType: 'customerCards',
      resourceId: newId,
      summary: `Retired card •••• ${oldCard.last4} and issued instant replacement •••• ${digits.last4}.`,
    });

    res.status(201).json({
      success: true,
      retiredCardId: oldCard.id,
      replacementCard: sanitizeCardForList(replacementCard),
    });
  } catch (err) {
    next(err);
  }
}

async function requestCreditLimitIncrease(req, res, next) {
  try {
    const { id } = req.params;
    const { requestedLimitMinor, annualIncomeMinor = 0, reason = 'Expanded spending capacity' } =
      req.body;

    const ref = db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, message: 'Card not found.' });
    }

    const card = doc.data();
    if (!assertInstitutionScope(req, card.institutionId)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const newLimit = Number(requestedLimitMinor || 0);
    if (newLimit <= Number(card.creditLimitMinor || 0)) {
      return res.status(400).json({
        success: false,
        message: 'Requested credit limit must exceed your current credit limit.',
      });
    }

    const nowISO = new Date().toISOString();
    const withinCooldown =
      card.lastCreditLimitIncreaseAt &&
      dayjs().diff(dayjs(card.lastCreditLimitIncreaseAt), 'day') < 30;
    const autoApprove =
      !withinCooldown &&
      newLimit <= MAX_AUTO_CREDIT_LIMIT_MINOR &&
      newLimit <= Number(card.creditLimitMinor || 25000_00) * 1.5;

    if (autoApprove) {
      await ref.update({
        creditLimitMinor: newLimit,
        lastCreditLimitIncreaseAt: nowISO,
        updatedAt: nowISO,
      });
    }

    const reqId = `creq_cli_${Date.now()}`;
    const record = {
      id: reqId,
      institutionId: card.institutionId,
      userId: req.user.id,
      cardId: card.id,
      requestType: 'CREDIT_LIMIT_INCREASE',
      previousLimitMinor: Number(card.creditLimitMinor || 0),
      requestedLimitMinor: newLimit,
      annualIncomeMinor: Number(annualIncomeMinor || 0),
      reason,
      status: autoApprove ? 'Approved' : 'Pending Review',
      createdAt: nowISO,
    };

    await db.collection(COLLECTIONS.CARD_REQUESTS).doc(reqId).set(record);

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'CREDIT_LIMIT_INCREASE_REQUESTED',
      resourceType: 'customerCards',
      resourceId: card.id,
      summary: `Credit limit increase request on •••• ${card.last4} to ${formatMinorToUSD(newLimit)} (${record.status}).`,
    });

    res.status(201).json({
      success: true,
      request: record,
      updatedCreditLimitMinor: autoApprove ? newLimit : card.creditLimitMinor,
    });
  } catch (err) {
    next(err);
  }
}

async function redeemCardRewards(req, res, next) {
  try {
    const { id } = req.params;
    const { pointsToRedeem, destinationAccountId } = req.body;
    const points = Math.floor(Number(pointsToRedeem || 0));

    if (!isSafeDocId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid card ID.' });
    }
    if (!Number.isInteger(points) || points < 500) {
      return res.status(400).json({
        success: false,
        message: 'Minimum redemption is 500 points ($5.00).',
      });
    }

    // Verify caller owns the destination deposit account
    await requireOwnedAccount(req, destinationAccountId, 'destination account');

    const cardRef = db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(id);
    const preCheckDoc = await cardRef.get();
    if (!preCheckDoc.exists) {
      return res.status(404).json({ success: false, message: 'Card not found.' });
    }
    const preCard = preCheckDoc.data();
    if (!assertInstitutionScope(req, preCard.institutionId)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    // 100 points = $1.00 = 100 minor units (cents)
    const cashMinor = points;
    const idemKey = getClientIdempotencyKey(
      req,
      `rewards_redeem_${id}`,
      `rewards_redeem_${id}_${Date.now()}_${randomCode(4)}`
    );

    // Atomically verify & deduct rewardsPoints inside the exact same Firestore transaction
    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: idemKey,
      transactionType: 'RESERVE_CREDIT',
      sourceAccountId: BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      destinationAccountId,
      amountMinor: cashMinor,
      description: `Cashback Rewards Redemption (${points.toLocaleString()} pts from •••• ${preCard.last4})`,
      initiatedByUserId: req.user.id,
      approvedByUserId: req.user.id,
      allowCentralBankOverdraft: true,
      atomicHook: async (t, { nowISO }) => {
        const liveCardDoc = await t.get(cardRef);
        if (!liveCardDoc.exists) {
          throw Object.assign(new Error('Card not found.'), { statusCode: 404 });
        }
        const liveCard = liveCardDoc.data();
        const availablePts = Number(liveCard.rewardsPoints || 0);
        if (availablePts < points) {
          throw Object.assign(
            new Error(`Insufficient rewards points. Available: ${availablePts} pts.`),
            { statusCode: 422, code: 'INSUFFICIENT_REWARDS_POINTS' }
          );
        }
        const nextPoints = availablePts - points;
        return {
          value: { remainingPoints: nextPoints },
          write: () => t.update(cardRef, { rewardsPoints: nextPoints, updatedAt: nowISO }),
        };
      },
    });

    const refreshedCard = await cardRef.get();
    const remainingPoints = refreshedCard.exists
      ? Number(refreshedCard.data().rewardsPoints || 0)
      : 0;

    if (!txRes.idempotentReplay) {
      await recordAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'CARD_REWARDS_REDEEMED',
        resourceType: 'customerCards',
        resourceId: preCard.id,
        summary: `Redeemed ${points} points (${formatMinorToUSD(cashMinor)}) into account ${destinationAccountId}.`,
      });
    }

    res.json({
      success: true,
      redeemedPoints: points,
      cashAmountMinor: cashMinor,
      remainingPoints,
      idempotentReplay: Boolean(txRes.idempotentReplay),
      transaction: txRes.transaction,
    });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// CATEGORY 3: P2P, SAVED PAYEES, SCHEDULED TRANSFERS & WIRE TEMPLATES
// ============================================================================
async function getTransfersHub(req, res, next) {
  try {
    const institutionId = req.query.institutionId || req.user.institutionId || 'inst_01_meridian';
    if (!assertInstitutionScope(req, institutionId)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const [p2pSnap, payeesSnap, schedSnap, tplSnap] = await Promise.all([
      db.collection(COLLECTIONS.P2P_TRANSFERS).get(),
      db.collection(COLLECTIONS.SAVED_PAYEES).where('institutionId', '==', institutionId).get(),
      db.collection(COLLECTIONS.SCHEDULED_TRANSFERS).where('institutionId', '==', institutionId).get(),
      db.collection(COLLECTIONS.WIRE_TEMPLATES).where('institutionId', '==', institutionId).get(),
    ]);

    const p2pTransfers = p2pSnap.docs
      .map((d) => d.data())
      .filter(
        (p) =>
          p.institutionId === institutionId ||
          p.recipientEmail === req.user.email ||
          p.senderEmail === req.user.email
      )
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    res.json({
      success: true,
      p2pTransfers,
      savedPayees: payeesSnap.docs
        .map((d) => d.data())
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      scheduledTransfers: schedSnap.docs
        .map((d) => d.data())
        .sort((a, b) => (a.nextRunDate || '').localeCompare(b.nextRunDate || '')),
      wireTemplates: tplSnap.docs
        .map((d) => d.data())
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    next(err);
  }
}

async function createP2pTransfer(req, res, next) {
  try {
    const institutionId = req.user.institutionId || 'inst_01_meridian';
    const {
      direction = 'SEND', // SEND or REQUEST
      fromAccountId,
      recipientEmail,
      recipientAccountNumber,
      routingNumber,
      recipientName,
      amountMinor,
      memo = 'P2P Transfer',
    } = req.body;

    const recipientIdentifier = String(recipientAccountNumber || recipientEmail || '').trim();
    const normalizedRouting = String(routingNumber || '').trim();
    const amt = Math.round(Number(amountMinor || 0));
    if (amt <= 0 || !recipientIdentifier || !normalizedRouting) {
      return res.status(400).json({
        success: false,
        message: 'Valid recipient account number, routing number, and positive amount are required.',
      });
    }

    const normalizedRecipient = recipientIdentifier;
    const normalizedRecipientAccount = recipientAccountNumber ? String(recipientAccountNumber).trim() : null;
    const id = `p2p_${Date.now()}_${randomCode(4)}`;
    const nowISO = new Date().toISOString();

    let txId = null;
    let status = 'Pending';

    if (fromAccountId) {
      await requireOwnedAccount(req, fromAccountId, 'source account');
    } else if (direction === 'SEND') {
      return res.status(400).json({
        success: false,
        message: 'A valid owned source account (fromAccountId) is required to send money.',
      });
    }

    if (direction === 'SEND') {
      // Resolve recipient by account number (preferred) or legacy email
      let destinationAccountId = BRAND.MASTER_OMNIBUS_ACCOUNT_ID;
      if (normalizedRecipientAccount) {
        const byNumber = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS)
          .where('accountNumber', '==', normalizedRecipientAccount).limit(1).get();
        if (!byNumber.empty && byNumber.docs[0].id !== fromAccountId) {
          destinationAccountId = byNumber.docs[0].id;
        }
      } else {
        const recipientUserSnap = await db
          .collection(COLLECTIONS.USERS)
          .where('email', '==', String(normalizedRecipient).toLowerCase())
          .limit(1)
          .get();
        if (!recipientUserSnap.empty) {
          const recUser = recipientUserSnap.docs[0].data();
          if (recUser.institutionId) {
            const recAccSnap = await db
              .collection(COLLECTIONS.RESERVE_ACCOUNTS)
              .where('institutionId', '==', recUser.institutionId)
              .limit(1)
              .get();
            if (!recAccSnap.empty && recAccSnap.docs[0].id !== fromAccountId) {
              destinationAccountId = recAccSnap.docs[0].id;
            }
          }
        }
      }

      const txRes = await postDoubleEntryTransaction({
        idempotencyKey: getClientIdempotencyKey(req, 'p2p_send', `p2p_send_${id}`),
        transactionType: 'FEDWIRE_TRANSFER',
        sourceAccountId: fromAccountId,
        destinationAccountId,
        amountMinor: amt,
        description: `Payment to ${recipientName || normalizedRecipient}${normalizedRouting ? ` (Routing ${normalizedRouting})` : ''}: ${memo}`,
        initiatedByUserId: req.user.id,
        approvedByUserId: req.user.id,
      });

      txId = txRes.transaction.id;
      status = 'Completed';
    }

    const p2pRecord = {
      id,
      referenceNumber: `CR-P2P-${formatDateTag()}-${randomCode(4)}`,
      institutionId,
      fromAccountId: fromAccountId || null,
      senderUserId: req.user.id,
      senderName: req.user.displayName,
      senderEmail: req.user.email,
      recipientEmail: normalizedRecipientAccount ? null : (String(normalizedRecipient).includes('@') ? String(normalizedRecipient).toLowerCase() : null),
      recipientAccountNumber: normalizedRecipientAccount,
      routingNumber: normalizedRouting,
      recipientName: recipientName || (normalizedRecipientAccount ? `Acct ${normalizedRecipientAccount}` : normalizedRecipient.split('@')[0]),
      direction,
      amountMinor: amt,
      memo,
      status,
      transactionId: txId,
      createdAt: nowISO,
    };

    await db.collection(COLLECTIONS.P2P_TRANSFERS).doc(id).set(p2pRecord);

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: direction === 'SEND' ? 'P2P_TRANSFER_SENT' : 'P2P_REQUEST_CREATED',
      resourceType: 'p2pTransfers',
      resourceId: id,
      summary: `P2P ${direction} of ${formatMinorToUSD(amt)} to ${normalizedRecipient}.`,
    });

    await createNotification({
      recipientInstitutionId: institutionId,
      category: 'PAYMENT',
      title:
        direction === 'SEND'
          ? `Sent ${formatMinorToUSD(amt)} to ${p2pRecord.recipientName}`
          : `Requested ${formatMinorToUSD(amt)} from ${p2pRecord.recipientName}`,
      message: memo,
      actionUrl: '/customer/payments',
    });

    res.status(201).json({ success: true, p2p: p2pRecord });
  } catch (err) {
    next(err);
  }
}

async function respondToP2pRequest(req, res, next) {
  try {
    const { id } = req.params;
    if (!isSafeDocId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid P2P request ID.' });
    }
    const { action = 'PAY', fromAccountId } = req.body; // PAY or DECLINE
    const ref = db.collection(COLLECTIONS.P2P_TRANSFERS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, message: 'P2P request not found.' });
    }

    const p2p = doc.data();
    const isAuthorizedTarget =
      p2p.recipientEmail === req.user.email || assertInstitutionScope(req, p2p.institutionId);
    if (!isAuthorizedTarget) {
      return res.status(403).json({ success: false, message: 'Access denied to this P2P request.' });
    }

    if (p2p.status !== 'Pending') {
      return res.status(422).json({ success: false, message: `Request is already ${p2p.status}.` });
    }

    if (action === 'DECLINE') {
      await ref.update({ status: 'Declined', updatedAt: new Date().toISOString() });
      await recordAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'P2P_REQUEST_DECLINED',
        resourceType: 'p2pTransfers',
        resourceId: id,
        summary: `Declined P2P request ${p2p.referenceNumber}.`,
      });
      return res.json({ success: true, p2p: { ...p2p, status: 'Declined' } });
    }

    // Verify caller owns the source account being debited
    await requireOwnedAccount(req, fromAccountId, 'source account');

    const destAccountId =
      p2p.fromAccountId && p2p.fromAccountId !== fromAccountId
        ? p2p.fromAccountId
        : BRAND.MASTER_OMNIBUS_ACCOUNT_ID;

    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: `p2p_req_pay_${id}`,
      transactionType: 'FEDWIRE_TRANSFER',
      sourceAccountId: fromAccountId,
      destinationAccountId: destAccountId,
      amountMinor: p2p.amountMinor,
      description: `P2P Request Fulfilled (${p2p.referenceNumber}): ${p2p.memo}`,
      initiatedByUserId: req.user.id,
      approvedByUserId: req.user.id,
      atomicHook: async (t, { txId, nowISO }) => {
        const liveDoc = await t.get(ref);
        if (!liveDoc.exists || liveDoc.data().status !== 'Pending') {
          throw Object.assign(new Error('P2P request has already been processed.'), { statusCode: 422 });
        }
        return {
          value: null,
          write: () => t.update(ref, { status: 'Completed', transactionId: txId, updatedAt: nowISO }),
        };
      },
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'P2P_REQUEST_PAID',
      resourceType: 'p2pTransfers',
      resourceId: id,
      summary: `Fulfilled P2P request ${p2p.referenceNumber} (${formatMinorToUSD(p2p.amountMinor)}).`,
    });

    res.json({
      success: true,
      p2p: { ...p2p, status: 'Completed', transactionId: txRes.transaction.id },
      transaction: txRes.transaction,
    });
  } catch (err) {
    next(err);
  }
}

async function createSavedPayee(req, res, next) {
  try {
    const institutionId = req.user.institutionId || 'inst_01_meridian';
    const { name, category = 'Utilities', accountEnding = '4410', routingRef = 'CR-PAYEE', defaultAccountId = null } =
      req.body;
    if (!name) {
      return res.status(400).json({ success: false, message: 'Payee name is required.' });
    }

    const id = `pay_${Date.now()}_${randomCode(3)}`;
    const payee = {
      id,
      institutionId,
      name: String(name).trim(),
      category,
      accountEnding: String(accountEnding).slice(-4),
      routingRef,
      defaultAccountId,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.SAVED_PAYEES).doc(id).set(payee);
    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'SAVED_PAYEE_CREATED',
      resourceType: 'savedPayees',
      resourceId: id,
      summary: `Added saved payee ${payee.name} (ending ${payee.accountEnding}).`,
    });
    res.status(201).json({ success: true, payee });
  } catch (err) {
    next(err);
  }
}

async function deleteSavedPayee(req, res, next) {
  try {
    const { id } = req.params;
    const ref = db.collection(COLLECTIONS.SAVED_PAYEES).doc(id);
    const doc = await ref.get();
    if (doc.exists) {
      if (!assertInstitutionScope(req, doc.data().institutionId)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      await ref.delete();
      await recordAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'SAVED_PAYEE_DELETED',
        resourceType: 'savedPayees',
        resourceId: id,
        summary: `Deleted saved payee ${doc.data().name}.`,
      });
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

async function createScheduledTransfer(req, res, next) {
  try {
    const institutionId = req.user.institutionId || 'inst_01_meridian';
    const {
      fromAccountId,
      toLabel,
      toAccountId = null,
      payeeId = null,
      transferType = 'BILL_PAY',
      amountMinor,
      frequency = 'MONTHLY',
      nextRunDate,
      memo = 'Scheduled Payment',
    } = req.body;

    const amt = Math.round(Number(amountMinor || 0));
    if (!fromAccountId || !toLabel || amt <= 0) {
      return res.status(400).json({
        success: false,
        message: 'From account, payee/destination label, and positive amount are required.',
      });
    }

    // Verify caller owns the source account being scheduled
    await requireOwnedAccount(req, fromAccountId, 'source account');

    const id = `sch_${Date.now()}_${randomCode(4)}`;
    const record = {
      id,
      scheduleNumber: `CR-SCH-${randomCode(5)}`,
      institutionId,
      userId: req.user.id,
      fromAccountId,
      toLabel,
      toAccountId,
      payeeId,
      transferType,
      amountMinor: amt,
      frequency,
      nextRunDate: nextRunDate || dayjs().add(7, 'day').format('YYYY-MM-DD'),
      status: 'Scheduled',
      memo,
      executionsCount: 0,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.SCHEDULED_TRANSFERS).doc(id).set(record);
    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'SCHEDULED_TRANSFER_CREATED',
      resourceType: 'scheduledTransfers',
      resourceId: id,
      summary: `Scheduled ${record.frequency} transfer (${formatMinorToUSD(amt)}) to ${record.toLabel}.`,
    });
    res.status(201).json({ success: true, scheduledTransfer: record });
  } catch (err) {
    next(err);
  }
}

async function executeScheduledTransfer(req, res, next) {
  try {
    const { id } = req.params;
    const ref = db.collection(COLLECTIONS.SCHEDULED_TRANSFERS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, message: 'Scheduled transfer not found.' });
    }

    const sched = doc.data();
    if (!assertInstitutionScope(req, sched.institutionId)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (sched.status !== 'Scheduled') {
      return res.status(422).json({
        success: false,
        message: `Scheduled transfer cannot be executed from status ${sched.status}.`,
      });
    }

    // Re-verify account ownership before execution
    await requireOwnedAccount(req, sched.fromAccountId, 'source account');

    const isRecurring = sched.frequency === 'WEEKLY' || sched.frequency === 'MONTHLY';
    const nextDate =
      sched.frequency === 'WEEKLY'
        ? dayjs(sched.nextRunDate).add(7, 'day').format('YYYY-MM-DD')
        : sched.frequency === 'MONTHLY'
        ? dayjs(sched.nextRunDate).add(1, 'month').format('YYYY-MM-DD')
        : sched.nextRunDate;

    const idemKey = getClientIdempotencyKey(
      req,
      `sched_exec_${sched.id}`,
      `sched_exec_${sched.id}_${Number(sched.executionsCount || 0) + 1}`
    );

    let appliedUpdates = null;
    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: idemKey,
      transactionType: 'FEDWIRE_TRANSFER',
      sourceAccountId: sched.fromAccountId,
      destinationAccountId: sched.toAccountId || BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      amountMinor: sched.amountMinor,
      description: `Scheduled ${sched.transferType} to ${sched.toLabel}: ${sched.memo}`,
      initiatedByUserId: req.user.id,
      approvedByUserId: req.user.id,
      atomicHook: async (t, { txId, nowISO }) => {
        const liveDoc = await t.get(ref);
        if (!liveDoc.exists || liveDoc.data().status !== 'Scheduled') {
          throw Object.assign(new Error('Scheduled transfer is no longer active.'), { statusCode: 422 });
        }
        appliedUpdates = {
          status: isRecurring ? 'Scheduled' : 'Completed',
          nextRunDate: nextDate,
          lastExecutedAt: nowISO,
          lastTransactionId: txId,
          executionsCount: Number(liveDoc.data().executionsCount || 0) + 1,
        };
        return {
          value: null,
          write: () => t.update(ref, appliedUpdates),
        };
      },
    });

    if (!txRes.idempotentReplay) {
      await recordAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'SCHEDULED_TRANSFER_EXECUTED',
        resourceType: 'scheduledTransfers',
        resourceId: sched.id,
        summary: `Executed scheduled transfer ${sched.scheduleNumber} (${formatMinorToUSD(sched.amountMinor)}) to ${sched.toLabel}.`,
      });
    }

    const latestDoc = await ref.get();
    res.json({
      success: true,
      scheduledTransfer: latestDoc.exists ? latestDoc.data() : { ...sched, ...appliedUpdates },
      transaction: txRes.transaction,
    });
  } catch (err) {
    next(err);
  }
}

async function cancelScheduledTransfer(req, res, next) {
  try {
    const { id } = req.params;
    const ref = db.collection(COLLECTIONS.SCHEDULED_TRANSFERS).doc(id);
    const doc = await ref.get();
    if (doc.exists) {
      if (!assertInstitutionScope(req, doc.data().institutionId)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      await ref.update({ status: 'Cancelled', updatedAt: new Date().toISOString() });
      await recordAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'SCHEDULED_TRANSFER_CANCELLED',
        resourceType: 'scheduledTransfers',
        resourceId: id,
        summary: `Cancelled scheduled transfer ${doc.data().scheduleNumber}.`,
      });
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

async function createWireTemplate(req, res, next) {
  try {
    const institutionId = req.user.institutionId || 'inst_01_meridian';
    const {
      templateName,
      receiverAccountId,
      receiverName,
      defaultAmountMinor = 10000_00,
      currency = 'USD',
      referenceCode = 'WIRE-TPL',
      description = 'Saved Wire Template',
    } = req.body;

    if (!templateName || !receiverAccountId) {
      return res.status(400).json({
        success: false,
        message: 'Template name and receiving account are required.',
      });
    }

    const id = `wtpl_${Date.now()}_${randomCode(3)}`;
    const tpl = {
      id,
      institutionId,
      templateName: String(templateName).trim(),
      receiverAccountId,
      receiverName: receiverName || receiverAccountId,
      defaultAmountMinor: Number(defaultAmountMinor || 0),
      currency,
      referenceCode,
      description,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.WIRE_TEMPLATES).doc(id).set(tpl);
    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'WIRE_TEMPLATE_CREATED',
      resourceType: 'wireTemplates',
      resourceId: id,
      summary: `Saved wire template ${tpl.templateName}.`,
    });
    res.status(201).json({ success: true, template: tpl });
  } catch (err) {
    next(err);
  }
}

async function deleteWireTemplate(req, res, next) {
  try {
    const { id } = req.params;
    const ref = db.collection(COLLECTIONS.WIRE_TEMPLATES).doc(id);
    const doc = await ref.get();
    if (doc.exists) {
      if (!assertInstitutionScope(req, doc.data().institutionId)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      await ref.delete();
      await recordAuditLog({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'SAVED_PAYEE_DELETED',
        resourceType: 'savedPayees',
        resourceId: id,
        summary: `Deleted saved payee ${doc.data().name}.`,
      });
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// LOAN CALCULATORS & PRE-QUALIFICATION
// ============================================================================
async function getLoanPrequalifications(req, res, next) {
  try {
    const institutionId = req.query.institutionId || req.user.institutionId || 'inst_01_meridian';
    if (!assertInstitutionScope(req, institutionId)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const snap = await db
      .collection(COLLECTIONS.LOAN_PREQUALIFICATIONS)
      .where('institutionId', '==', institutionId)
      .get();

    const prequalifications = snap.docs
      .map((d) => d.data())
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    res.json({ success: true, prequalifications });
  } catch (err) {
    next(err);
  }
}

async function evaluateLoanPrequalification(req, res, next) {
  try {
    const institutionId = req.user.institutionId || 'inst_01_meridian';
    const {
      loanCategory = 'PERSONAL', // PERSONAL, AUTO, MORTGAGE
      requestedAmountMinor,
      downPaymentMinor = 0,
      termMonths = 36,
      annualIncomeMinor = 120000_00,
      creditTier = 'EXCELLENT', // EXCELLENT (760+), GOOD (700-759), FAIR (640-699)
    } = req.body;

    const grossAmount = Math.round(Number(requestedAmountMinor || 0));
    const downPayment = Math.round(Number(downPaymentMinor || 0));
    const principalMinor = Math.max(100_00, grossAmount - downPayment);
    const months = Math.max(6, Number(termMonths || 36));
    const incomeMinor = Math.max(1000_00, Number(annualIncomeMinor || 120000_00));

    // Base APR by loan category + credit tier adjustment (in basis points)
    const baseAprByCategory = {
      PERSONAL: 749, // 7.49%
      AUTO: 589, // 5.89%
      MORTGAGE: 615, // 6.15%
    };
    const tierSpreadBps = {
      EXCELLENT: 0,
      GOOD: 85,
      FAIR: 210,
    };

    const estimatedAprBps =
      (baseAprByCategory[loanCategory] || 749) + (tierSpreadBps[creditTier] || 0);
    const estimatedMonthlyPaymentMinor = calculateMonthlyPaymentMinor(
      principalMinor,
      estimatedAprBps,
      months
    );
    const totalPaymentMinor = estimatedMonthlyPaymentMinor * months;
    const totalInterestMinor = Math.max(0, totalPaymentMinor - principalMinor);

    const monthlyIncomeMinor = incomeMinor / 12;
    const paymentToIncomePct = Number(
      ((estimatedMonthlyPaymentMinor / monthlyIncomeMinor) * 100).toFixed(1)
    );
    const decision = paymentToIncomePct <= 38 ? 'Pre-Qualified' : 'Conditional Review';

    const id = `preq_${Date.now()}_${randomCode(4)}`;
    const offer = {
      id,
      offerNumber: `CR-PRQ-${formatDateTag()}-${randomCode(4)}`,
      institutionId,
      userId: req.user.id,
      loanCategory,
      grossAmountMinor: grossAmount,
      downPaymentMinor: downPayment,
      principalMinor,
      termMonths: months,
      estimatedAprBps,
      estimatedMonthlyPaymentMinor,
      totalInterestMinor,
      totalPaymentMinor,
      annualIncomeMinor: incomeMinor,
      creditTier,
      paymentToIncomePct,
      decision,
      status: 'Offered',
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.LOAN_PREQUALIFICATIONS).doc(id).set(offer);

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'LOAN_PREQUAL_EVALUATED',
      resourceType: 'loanPrequalifications',
      resourceId: id,
      summary: `Evaluated ${loanCategory} loan pre-qualification (${offer.offerNumber}): ${decision}.`,
    });

    res.status(201).json({ success: true, prequalification: offer });
  } catch (err) {
    next(err);
  }
}

async function applyFromPrequalification(req, res, next) {
  try {
    const { id } = req.params;
    const { reserveAccountId } = req.body;
    const ref = db.collection(COLLECTIONS.LOAN_PREQUALIFICATIONS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, message: 'Pre-qualification offer not found.' });
    }

    const offer = doc.data();
    if (!assertInstitutionScope(req, offer.institutionId)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (offer.status === 'Applied') {
      return res.status(409).json({
        success: false,
        message: 'This pre-qualification offer has already been converted to an application.',
      });
    }

    // Verify caller owns the target deposit account
    const acc = await requireOwnedAccount(req, reserveAccountId, 'deposit account');

    // Recompute authoritative underwriting benchmark APR server-side from current policy
    const policyDoc = await db.collection(COLLECTIONS.MONETARY_POLICY).doc('CURRENT_POLICY').get();
    const policyBaseBps = policyDoc.exists
      ? Number(policyDoc.data().discountWindowPrimaryRateBps || 475)
      : 475;
    const categoryMarginBps = { PERSONAL: 325, AUTO: 175, MORTGAGE: 190 };
    const authoritativeAprBps = Math.max(
      Number(offer.estimatedAprBps || 0),
      policyBaseBps + (categoryMarginBps[offer.loanCategory] || 300)
    );

    const dwReqId = `dwr_${Date.now()}_${randomCode(4)}`;
    const loanReq = {
      id: dwReqId,
      requestNumber: `CR-LN-${formatDateTag()}-${randomCode(4)}`,
      institutionId: acc.institutionId,
      institutionName: acc.institutionName,
      reserveAccountId: acc.id,
      reserveAccountNumber: acc.accountNumber,
      facilityType: `${offer.loanCategory}_LOAN`,
      requestedAmountMinor: offer.principalMinor,
      quotedInterestRateBps: authoritativeAprBps,
      durationDays: offer.termMonths * 30,
      collateralType:
        offer.loanCategory === 'MORTGAGE'
          ? 'RESIDENTIAL_PROPERTY_SIM'
          : offer.loanCategory === 'AUTO'
          ? 'VEHICLE_TITLE_SIM'
          : 'UNSECURED_INCOME_VERIFIED',
      collateralPledgedValueMinor: Math.round(offer.principalMinor * 1.1),
      haircutBps: 0,
      status: 'Pending Review',
      reviewedByStaffId: null,
      reviewNotes: `Converted from ${offer.offerNumber} (Self-reported income/tier pending underwriting verification; benchmark ${(
        authoritativeAprBps / 100
      ).toFixed(2)}% APR, ${offer.termMonths} months).`,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: new Date().toISOString(),
    };

    await db.collection(COLLECTIONS.DISCOUNT_WINDOW_REQUESTS).doc(dwReqId).set(loanReq);
    await ref.update({
      status: 'Applied',
      loanRequestId: dwReqId,
      appliedAt: new Date().toISOString(),
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'LOAN_APPLICATION_FROM_PREQUAL',
      resourceType: 'discountWindowRequests',
      resourceId: dwReqId,
      summary: `Converted pre-qualification ${offer.offerNumber} into loan application ${loanReq.requestNumber}.`,
    });

    res.status(201).json({
      success: true,
      prequalification: { ...offer, status: 'Applied', loanRequestId: dwReqId },
      loanRequest: loanReq,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getCustomerCards,
  revealCardDetails,
  issueVirtualCard,
  updateCardControls,
  replaceCard,
  requestCreditLimitIncrease,
  redeemCardRewards,
  getTransfersHub,
  createP2pTransfer,
  respondToP2pRequest,
  createSavedPayee,
  deleteSavedPayee,
  createScheduledTransfer,
  executeScheduledTransfer,
  cancelScheduledTransfer,
  createWireTemplate,
  deleteWireTemplate,
  getLoanPrequalifications,
  evaluateLoanPrequalification,
  applyFromPrequalification,
};

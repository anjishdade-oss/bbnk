// ============================================================================
// CORE BANKING SIMULATION EXTENSIONS
// - Customers, Balance Adjustment Approvals (maker-checker), Manual Settlements
// - Beneficiaries alias, Banking reports
// Integrates with existing double-entry accounting engine (no direct balance edits).
// ============================================================================

const crypto = require('crypto');
const dayjs = require('dayjs');
const { db } = require('../config/firebaseAdmin');
const { BRAND, COLLECTIONS, ROLES } = require('../config/constants');
const {
  postDoubleEntryTransaction,
  reverseTransaction,
  formatMinorToUSD,
  randomCode,
} = require('../services/accountingEngine');
const { recordAuditLog, recordSecurityEvent, createNotification } = require('../services/auditService');
const { assertInstitutionScope, isSafeDocId } = require('../middleware/rbacMiddleware');
const { getClientIdempotencyKey } = require('../middleware/securityMiddleware');

function nowISO() { return new Date().toISOString(); }
function makeId(prefix) { return `${prefix}_${Date.now()}_${randomCode(4)}`; }

function requireRole(req, roles) {
  return req.user && (req.user.role === ROLES.ADMIN || roles.includes(req.user.role));
}

function ensureMakerChecker(request, approverUserId) {
  if (request.createdByUserId && request.createdByUserId === approverUserId) {
    const err = new Error('Maker-checker violation: the requester cannot approve their own request.');
    err.statusCode = 403; err.code = 'MAKER_CHECKER_VIOLATION'; throw err;
  }
}

// ----------------------------- Customers -----------------------------------
async function listCustomers(req, res, next) {
  try {
    const { status, q } = req.query;
    let snap = await db.collection(COLLECTIONS.CUSTOMERS).get();
    let items = snap.docs.map(d => d.data());
    if (status && status !== 'ALL') items = items.filter(c => c.status === status);
    if (q) {
      const s = String(q).toLowerCase();
      items = items.filter(c => [c.customerNumber, c.firstName, c.lastName, c.email, c.phone].filter(Boolean).some(v => String(v).toLowerCase().includes(s)));
    }
    // Customers (role) can only see self
    if (req.user.role === ROLES.CUSTOMER) {
      items = items.filter(c => c.userId === req.user.id || c.institutionId === req.user.institutionId);
    }
    items.sort((a,b)=> (b.createdAt||'').localeCompare(a.createdAt||''));
    res.json({ success: true, customers: items, total: items.length });
  } catch (err) { next(err); }
}

async function getCustomer(req, res, next) {
  try {
    const { id } = req.params;
    if (!isSafeDocId(id)) return res.status(400).json({ success:false, message:'Invalid customer id' });
    const doc = await db.collection(COLLECTIONS.CUSTOMERS).doc(id).get();
    if (!doc.exists) return res.status(404).json({ success:false, message:'Customer not found' });
    const customer = doc.data();
    if (req.user.role === ROLES.CUSTOMER && customer.userId !== req.user.id && customer.institutionId !== req.user.institutionId) {
      return res.status(403).json({ success:false, message:'Access denied' });
    }
    const [accountsSnap, cardsSnap, txSnap] = await Promise.all([
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).get(),
      db.collection(COLLECTIONS.CUSTOMER_CARDS).get(),
      db.collection(COLLECTIONS.TRANSACTIONS).get(),
    ]);
    const accounts = accountsSnap.docs.map(d=>d.data()).filter(a => a.institutionId === customer.institutionId);
    const cards = cardsSnap.docs.map(d=>d.data()).filter(c => c.institutionId === customer.institutionId);
    const txs = txSnap.docs.map(d=>d.data()).filter(t => t.sourceInstitutionId === customer.institutionId || t.destinationInstitutionId === customer.institutionId)
      .sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'')).slice(0,100);
    res.json({ success:true, customer, accounts, cards, transactions: txs });
  } catch (err) { next(err); }
}

async function createCustomer(req, res, next) {
  try {
    const { firstName, lastName, email, phone, address, dateOfBirth, customerCategory='Retail', status='Active', institutionId=null } = req.body;
    if (!firstName || !lastName) return res.status(400).json({ success:false, message:'firstName and lastName are required' });
    const normalizedEmail = email ? String(email).trim().toLowerCase() : null;
    if (normalizedEmail) {
      const existing = await db.collection(COLLECTIONS.CUSTOMERS).where('email','==',normalizedEmail).limit(1).get();
      if (!existing.empty) return res.status(409).json({ success:false, message:'A customer with this email already exists.' });
    }
    const id = makeId('cust');
    const customerNumber = `CR-CUST-${dayjs().format('YYYYMMDD')}-${randomCode(5)}`;
    const record = {
      id, customerNumber, firstName:String(firstName).trim(), lastName:String(lastName).trim(),
      fullName: `${String(firstName).trim()} ${String(lastName).trim()}`,
      email: normalizedEmail, phone: phone||null, address: address||null, dateOfBirth: dateOfBirth||null,
      customerCategory, status, registrationDate: nowISO(), institutionId: institutionId || null,
      createdByUserId: req.user.id, updatedAt: nowISO(), createdAt: nowISO(), simulatedLabel: BRAND.BADGE_LABEL,
    };
    await db.collection(COLLECTIONS.CUSTOMERS).doc(id).set(record);
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'CUSTOMER_CREATED', resourceType:'customers', resourceId:id, summary:`Created customer ${record.customerNumber} (${record.fullName}).` });
    res.status(201).json({ success:true, customer: record });
  } catch (err) { next(err); }
}

async function updateCustomer(req, res, next) {
  try {
    const { id } = req.params;
    const ref = db.collection(COLLECTIONS.CUSTOMERS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) return res.status(404).json({ success:false, message:'Customer not found' });
    const before = doc.data();
    const allowed = ['firstName','lastName','email','phone','address','dateOfBirth','customerCategory','status','institutionId'];
    const updates = { updatedAt: nowISO() };
    for (const k of allowed) if (req.body[k] !== undefined) updates[k] = req.body[k];
    if (updates.firstName || updates.lastName) updates.fullName = `${updates.firstName||before.firstName} ${updates.lastName||before.lastName}`.trim();
    if (updates.email) updates.email = String(updates.email).trim().toLowerCase();
    await ref.update(updates);
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'CUSTOMER_UPDATED', resourceType:'customers', resourceId:id, beforeState: before, afterState:{...before,...updates}, summary:`Updated customer ${before.customerNumber}.` });
    res.json({ success:true, customer: { ...before, ...updates } });
  } catch (err) { next(err); }
}

// --------------------- Balance Adjustments (Maker-Checker) -----------------
async function createAdjustmentRequest(req, res, next) {
  try {
    const { accountId, operationType='CREDIT', amountMinor, reason, description, idempotencyKey, currency='USD' } = req.body;
    const amt = Number(amountMinor);
    if (!accountId || !Number.isInteger(amt) || amt <= 0) return res.status(400).json({ success:false, message:'accountId and positive integer amountMinor are required.' });
    if (!['CREDIT','DEBIT'].includes(operationType)) return res.status(400).json({ success:false, message:'operationType must be CREDIT or DEBIT.' });
    if (!reason) return res.status(400).json({ success:false, message:'Reason is required for balance adjustments.' });

    const accDoc = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(accountId).get();
    if (!accDoc.exists) return res.status(404).json({ success:false, message:'Account not found.' });
    const acc = accDoc.data();
    // scope: staff/admin can act; customers cannot
    if (req.user.role === ROLES.CUSTOMER) return res.status(403).json({ success:false, message:'Customers cannot create balance adjustments.' });

    const id = makeId('apr');
    const record = {
      id,
      requestType: 'BALANCE_ADJUSTMENT',
      status: 'PENDING_APPROVAL',
      operationType,
      accountId: acc.id,
      accountNumber: acc.accountNumber,
      institutionId: acc.institutionId,
      institutionName: acc.institutionName,
      amountMinor: amt,
      currency,
      reason,
      description: description || reason,
      createdByUserId: req.user.id,
      createdByEmail: req.user.email,
      approvedByUserId: null,
      approvedByEmail: null,
      approvalNotes: null,
      transactionId: null,
      referenceNumber: `CR-ADJ-${dayjs().format('YYYYMMDD')}-${randomCode(5)}`,
      idempotencyKey: idempotencyKey || `adj_${id}`,
      createdAt: nowISO(),
      updatedAt: nowISO(),
      simulatedLabel: BRAND.BADGE_LABEL,
    };
    await db.collection(COLLECTIONS.APPROVALS).doc(id).set(record);
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'ADJUSTMENT_REQUEST_CREATED', resourceType:'approvals', resourceId:id, summary:`Created ${operationType} adjustment ${record.referenceNumber} for ${acc.accountNumber} (${formatMinorToUSD(amt)}).` });
    await createNotification({ recipientRole: ROLES.ADMIN, category:'APPROVAL', title:'Balance adjustment pending approval', message:`${record.referenceNumber} (${operationType} ${formatMinorToUSD(amt)}) requires approval.`, actionUrl:'/admin/accounts', priority:'WARNING' });
    res.status(201).json({ success:true, approval: record });
  } catch (err) { next(err); }
}

async function listApprovals(req, res, next) {
  try {
    const { status, type } = req.query;
    let items = (await db.collection(COLLECTIONS.APPROVALS).get()).docs.map(d=>d.data());
    if (status && status !== 'ALL') items = items.filter(a=>a.status === status);
    if (type && type !== 'ALL') items = items.filter(a=>a.requestType === type);
    if (req.user.role === ROLES.CUSTOMER) return res.status(403).json({ success:false, message:'Access denied.' });
    items.sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
    res.json({ success:true, approvals: items });
  } catch (err) { next(err); }
}

async function approveAdjustmentRequest(req, res, next) {
  try {
    const { id } = req.params;
    const { action='APPROVE', notes='' } = req.body; // APPROVE or REJECT
    const ref = db.collection(COLLECTIONS.APPROVALS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) return res.status(404).json({ success:false, message:'Approval request not found.' });
    const reqRec = doc.data();
    if (reqRec.requestType !== 'BALANCE_ADJUSTMENT') return res.status(400).json({ success:false, message:'Not a balance adjustment request.' });
    if (reqRec.status !== 'PENDING_APPROVAL') return res.status(422).json({ success:false, message:`Request is already ${reqRec.status}.` });

    if (action === 'REJECT') {
      await ref.update({ status:'REJECTED', approvedByUserId:req.user.id, approvedByEmail:req.user.email, approvalNotes:notes||'Rejected', updatedAt: nowISO() });
      await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'ADJUSTMENT_REJECTED', resourceType:'approvals', resourceId:id, summary:`Rejected adjustment ${reqRec.referenceNumber}.` });
      return res.json({ success:true, approval: { ...reqRec, status:'REJECTED' } });
    }

    ensureMakerChecker(reqRec, req.user.id);

    // post via double-entry engine (no direct balance mutation)
    let sourceAccountId, destinationAccountId, allowCentralBankOverdraft=false;
    if (reqRec.operationType === 'CREDIT') {
      sourceAccountId = BRAND.MASTER_OMNIBUS_ACCOUNT_ID; destinationAccountId = reqRec.accountId; allowCentralBankOverdraft = true;
    } else {
      sourceAccountId = reqRec.accountId; destinationAccountId = BRAND.MASTER_OMNIBUS_ACCOUNT_ID;
    }
    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: reqRec.idempotencyKey || `adj_post_${id}`,
      transactionType: 'ADJUSTMENT',
      sourceAccountId, destinationAccountId,
      amountMinor: reqRec.amountMinor,
      description: `Balance Adjustment ${reqRec.referenceNumber}: ${reqRec.description || reqRec.reason}`,
      initiatedByUserId: reqRec.createdByUserId,
      approvedByUserId: req.user.id,
      allowCentralBankOverdraft,
      metadata: { approvalId: id, reason: reqRec.reason, requestType:'BALANCE_ADJUSTMENT' },
    });

    await ref.update({ status:'APPROVED_POSTED', approvedByUserId:req.user.id, approvedByEmail:req.user.email, approvalNotes:notes||'Approved', transactionId: txRes.transaction.id, postedTransactionRef: txRes.transaction.referenceNumber, updatedAt: nowISO(), postedAt: nowISO() });
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'ADJUSTMENT_APPROVED_POSTED', resourceType:'approvals', resourceId:id, summary:`Approved and posted adjustment ${reqRec.referenceNumber} (${formatMinorToUSD(reqRec.amountMinor)}). Tx: ${txRes.transaction.referenceNumber}.` });
    res.json({ success:true, approval: { ...reqRec, status:'APPROVED_POSTED', transactionId: txRes.transaction.id }, transaction: txRes.transaction });
  } catch (err) { next(err); }
}

// ----------------------------- Settlements ---------------------------------
async function listSettlements(req, res, next) {
  try {
    const { status } = req.query;
    let items = (await db.collection(COLLECTIONS.SETTLEMENT_RECORDS).get()).docs.map(d=>d.data());
    // only show extended manual settlements and also existing ones; keep all
    if (status && status !== 'ALL') items = items.filter(s => s.status === status);
    if (req.user.role === ROLES.CUSTOMER) {
      items = items.filter(s => s.institutionId === req.user.institutionId || s.counterpartyInstitutionId === req.user.institutionId);
    }
    items.sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
    res.json({ success:true, settlements: items });
  } catch (err) { next(err); }
}

async function createSettlement(req, res, next) {
  try {
    const { settlementType='MANUAL_SETTLEMENT', sourceAccountId, destinationAccountId, amountMinor, currency='USD', externalReference=null, description='', settlementDate } = req.body;
    const amt = Number(amountMinor);
    if (!sourceAccountId || !destinationAccountId || !Number.isInteger(amt) || amt <= 0) return res.status(400).json({ success:false, message:'sourceAccountId, destinationAccountId and positive integer amountMinor are required.' });
    if (sourceAccountId === destinationAccountId) return res.status(400).json({ success:false, message:'Source and destination accounts must differ.' });
    const [srcDoc, dstDoc] = await Promise.all([
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(sourceAccountId).get(),
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(destinationAccountId).get(),
    ]);
    if (!srcDoc.exists || !dstDoc.exists) return res.status(404).json({ success:false, message:'Source or destination account not found.' });
    const src = srcDoc.data(); const dst = dstDoc.data();
    const id = makeId('stl');
    const record = {
      id,
      settlementId: `CR-STL-${dayjs().format('YYYYMMDD')}-${randomCode(6)}`,
      settlementType,
      settlementDate: settlementDate || dayjs().format('YYYY-MM-DD'),
      sourceAccountId: src.id, sourceAccountNumber: src.accountNumber,
      destinationAccountId: dst.id, destinationAccountNumber: dst.accountNumber,
      institutionId: src.institutionId, institutionName: src.institutionName,
      counterpartyInstitutionId: dst.institutionId, counterpartyInstitutionName: dst.institutionName,
      amountMinor: amt, currency,
      externalReference: externalReference || null,
      description: description || `${settlementType} settlement`,
      status: 'PENDING_APPROVAL',
      createdByUserId: req.user.id,
      createdByEmail: req.user.email,
      approvedByUserId: null,
      transactionId: null,
      reconciliationStatus: 'PENDING',
      actualAmountMinor: null,
      discrepancyMinor: null,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO(), updatedAt: nowISO(),
    };
    await db.collection(COLLECTIONS.SETTLEMENT_RECORDS).doc(id).set(record);
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'SETTLEMENT_CREATED', resourceType:'settlementRecords', resourceId:id, summary:`Created settlement ${record.settlementId} (${formatMinorToUSD(amt)}) pending approval.` });
    res.status(201).json({ success:true, settlement: record });
  } catch (err) { next(err); }
}

async function approveSettlement(req, res, next) {
  try {
    const { id } = req.params; const { action='APPROVE', notes='' } = req.body;
    const ref = db.collection(COLLECTIONS.SETTLEMENT_RECORDS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) return res.status(404).json({ success:false, message:'Settlement not found.' });
    const s = doc.data();
    if (!['PENDING_APPROVAL','DRAFT'].includes(s.status)) return res.status(422).json({ success:false, message:`Settlement cannot be approved from status ${s.status}.` });
    if (action === 'REJECT') {
      await ref.update({ status:'REJECTED', approvalNotes: notes, approvedByUserId:req.user.id, updatedAt: nowISO() });
      await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'SETTLEMENT_REJECTED', resourceType:'settlementRecords', resourceId:id, summary:`Rejected settlement ${s.settlementId||s.id}.` });
      return res.json({ success:true, settlement: { ...s, status:'REJECTED' } });
    }
    ensureMakerChecker(s, req.user.id);
    await ref.update({ status:'APPROVED', approvedByUserId:req.user.id, approvedByEmail:req.user.email, approvalNotes: notes||'Approved', approvedAt: nowISO(), updatedAt: nowISO() });
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'SETTLEMENT_APPROVED', resourceType:'settlementRecords', resourceId:id, summary:`Approved settlement ${s.settlementId||s.id}.` });
    res.json({ success:true, settlement: { ...s, status:'APPROVED', approvedByUserId:req.user.id } });
  } catch (err) { next(err); }
}

async function processSettlement(req, res, next) {
  try {
    const { id } = req.params;
    const ref = db.collection(COLLECTIONS.SETTLEMENT_RECORDS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) return res.status(404).json({ success:false, message:'Settlement not found.' });
    const s = doc.data();
    if (s.status === 'SETTLED' || s.status === 'Settled') return res.status(422).json({ success:false, message:'Settlement already settled.' });
    if (s.status !== 'APPROVED') return res.status(422).json({ success:false, message:'Settlement must be APPROVED before processing.' });
    if (s.transactionId) return res.status(422).json({ success:false, message:'Settlement already has a posted transaction (duplicate posting prevented).' });

    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: `settlement_post_${s.id}`,
      transactionType: 'SETTLEMENT',
      sourceAccountId: s.sourceAccountId,
      destinationAccountId: s.destinationAccountId,
      amountMinor: s.amountMinor,
      description: `Manual Settlement ${s.settlementId}: ${s.description || s.settlementType}`,
      initiatedByUserId: s.createdByUserId || req.user.id,
      approvedByUserId: req.user.id,
      metadata: { settlementId: s.id, externalReference: s.externalReference, settlementType: s.settlementType },
    });

    await ref.update({ status:'SETTLED', transactionId: txRes.transaction.id, referenceNumber: txRes.transaction.referenceNumber, settledAt: nowISO(), updatedAt: nowISO(), reconciliationStatus: 'MATCHED', actualAmountMinor: s.amountMinor, discrepancyMinor: 0 });
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'SETTLEMENT_SETTLED', resourceType:'settlementRecords', resourceId:id, summary:`Settled ${s.settlementId} (${formatMinorToUSD(s.amountMinor)}) Tx ${txRes.transaction.referenceNumber}.` });
    res.json({ success:true, settlement: { ...s, status:'SETTLED', transactionId: txRes.transaction.id }, transaction: txRes.transaction });
  } catch (err) { next(err); }
}

async function reverseSettlement(req, res, next) {
  try {
    const { id } = req.params; const { reason='Settlement reversal' } = req.body;
    const ref = db.collection(COLLECTIONS.SETTLEMENT_RECORDS).doc(id);
    const doc = await ref.get();
    if (!doc.exists) return res.status(404).json({ success:false, message:'Settlement not found.' });
    const s = doc.data();
    if (!s.transactionId) return res.status(422).json({ success:false, message:'No posted transaction to reverse.' });
    if (s.status === 'REVERSED') return res.status(422).json({ success:false, message:'Settlement already reversed.' });
    const rev = await reverseTransaction({ transactionId: s.transactionId, reason: `Settlement ${s.settlementId} reversal: ${reason}`, actorUser: req.user });
    await ref.update({ status:'REVERSED', reversedAt: nowISO(), reversalReason: reason, reversalTransactionId: rev.transaction.id, updatedAt: nowISO() });
    res.json({ success:true, settlement: { ...s, status:'REVERSED' }, reversal: rev.transaction });
  } catch (err) { next(err); }
}

async function reconcileSettlements(req, res, next) {
  try {
    const items = (await db.collection(COLLECTIONS.SETTLEMENT_RECORDS).get()).docs.map(d=>d.data());
    const report = items.map(s => {
      const expected = Number(s.amountMinor || 0);
      const actual = s.actualAmountMinor == null ? null : Number(s.actualAmountMinor);
      const discrepancy = actual == null ? null : (actual - expected);
      let matchStatus = 'PENDING';
      if (s.status === 'SETTLED' || s.status === 'Settled') matchStatus = discrepancy === 0 ? 'MATCHED' : 'AMOUNT_MISMATCH';
      if (s.status === 'REVERSED') matchStatus = 'REVERSED';
      if (['FAILED','REJECTED'].includes(s.status)) matchStatus = s.status;
      return { id: s.id, settlementId: s.settlementId || s.id, reference: s.referenceNumber || s.settlementId || s.id, date: s.settlementDate || (s.createdAt||'').slice(0,10), expectedAmountMinor: expected, actualAmountMinor: actual, discrepancyMinor: discrepancy, status: s.status, matchStatus, externalReference: s.externalReference||null };
    });
    // detect duplicate references
    const refCounts = {};
    for (const r of report) { const k = r.reference; refCounts[k] = (refCounts[k]||0)+1; }
    for (const r of report) if (refCounts[r.reference] > 1) r.duplicateReference = true;
    const summary = {
      total: report.length,
      matched: report.filter(r=>r.matchStatus==='MATCHED').length,
      pending: report.filter(r=>r.matchStatus==='PENDING').length,
      mismatched: report.filter(r=>r.matchStatus==='AMOUNT_MISMATCH').length,
      duplicates: report.filter(r=>r.duplicateReference).length,
    };
    res.json({ success:true, summary, items: report });
  } catch (err) { next(err); }
}

// ----------------------------- Beneficiaries ------------------------------
// Map beneficiaries to existing savedPayees collection for compatibility.
async function listBeneficiaries(req, res, next) {
  try {
    const institutionId = req.query.institutionId || (req.user.role !== ROLES.ADMIN ? req.user.institutionId : null);
    let items = (await db.collection(COLLECTIONS.SAVED_PAYEES).get()).docs.map(d=>d.data());
    if (institutionId) items = items.filter(p => p.institutionId === institutionId);
    if (req.user.role === ROLES.CUSTOMER) items = items.filter(p => p.institutionId === req.user.institutionId);
    items.sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
    res.json({ success:true, beneficiaries: items });
  } catch (err) { next(err); }
}

async function createBeneficiary(req, res, next) {
  try {
    const institutionId = req.body.institutionId || req.user.institutionId || 'inst_01_meridian';
    if (req.user.role === ROLES.CUSTOMER && institutionId !== req.user.institutionId) return res.status(403).json({ success:false, message:'Access denied.' });
    const { name, accountNumber, bankName='CENTRAL RESERVE (SIM)', category='Personal', routingRef='CR-PAYEE', defaultAccountId=null } = req.body;
    if (!name || !accountNumber) return res.status(400).json({ success:false, message:'name and accountNumber are required.' });
    const id = makeId('ben');
    const record = {
      id, institutionId, name: String(name).trim(), accountNumber: String(accountNumber).trim(),
      accountEnding: String(accountNumber).slice(-4), bankName, category, routingRef, defaultAccountId,
      verified: true, verificationStatus: 'VERIFIED',
      createdByUserId: req.user.id, createdAt: nowISO(), updatedAt: nowISO(), simulatedLabel: BRAND.BADGE_LABEL,
    };
    await db.collection(COLLECTIONS.SAVED_PAYEES).doc(id).set(record);
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'BENEFICIARY_CREATED', resourceType:'savedPayees', resourceId:id, summary:`Added beneficiary ${record.name} (${record.accountEnding}).` });
    res.status(201).json({ success:true, beneficiary: record });
  } catch (err) { next(err); }
}

async function updateBeneficiary(req, res, next) {
  try {
    const { id } = req.params; const ref = db.collection(COLLECTIONS.SAVED_PAYEES).doc(id);
    const doc = await ref.get(); if (!doc.exists) return res.status(404).json({ success:false, message:'Beneficiary not found.' });
    const before = doc.data();
    if (req.user.role === ROLES.CUSTOMER && before.institutionId !== req.user.institutionId) return res.status(403).json({ success:false, message:'Access denied.' });
    const updates = { updatedAt: nowISO() };
    for (const k of ['name','accountNumber','bankName','category','routingRef','defaultAccountId']) if (req.body[k] !== undefined) updates[k] = req.body[k];
    if (updates.accountNumber) updates.accountEnding = String(updates.accountNumber).slice(-4);
    await ref.update(updates);
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'BENEFICIARY_UPDATED', resourceType:'savedPayees', resourceId:id, summary:`Updated beneficiary ${before.name}.` });
    res.json({ success:true, beneficiary: { ...before, ...updates } });
  } catch (err) { next(err); }
}

async function deleteBeneficiary(req, res, next) {
  try {
    const { id } = req.params; const ref = db.collection(COLLECTIONS.SAVED_PAYEES).doc(id);
    const doc = await ref.get(); if (!doc.exists) return res.status(404).json({ success:false, message:'Beneficiary not found.' });
    const before = doc.data();
    if (req.user.role === ROLES.CUSTOMER && before.institutionId !== req.user.institutionId) return res.status(403).json({ success:false, message:'Access denied.' });
    await ref.delete();
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'BENEFICIARY_DELETED', resourceType:'savedPayees', resourceId:id, summary:`Deleted beneficiary ${before.name}.` });
    res.json({ success:true });
  } catch (err) { next(err); }
}

// ----------------------------- Reports ------------------------------------
async function getBankingReports(req, res, next) {
  try {
    const [customersSnap, accountsSnap, txSnap, settlementsSnap, approvalsSnap] = await Promise.all([
      db.collection(COLLECTIONS.CUSTOMERS).get(),
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).get(),
      db.collection(COLLECTIONS.TRANSACTIONS).get(),
      db.collection(COLLECTIONS.SETTLEMENT_RECORDS).get(),
      db.collection(COLLECTIONS.APPROVALS).get(),
    ]);
    const customers = customersSnap.docs.map(d=>d.data());
    const accounts = accountsSnap.docs.map(d=>d.data()).filter(a=>a.id !== BRAND.MASTER_OMNIBUS_ACCOUNT_ID);
    const txs = txSnap.docs.map(d=>d.data());
    const settlements = settlementsSnap.docs.map(d=>d.data());
    const approvals = approvalsSnap.docs.map(d=>d.data());

    const totalDepositsMinor = txs.filter(t=>['RESERVE_CREDIT','TREASURY_DEPOSIT'].includes(t.transactionType) && t.status==='Settled').reduce((s,t)=>s+Number(t.amountMinor||0),0);
    const totalWithdrawalsMinor = txs.filter(t=>['RESERVE_DEBIT','TREASURY_DISBURSEMENT'].includes(t.transactionType) && t.status==='Settled').reduce((s,t)=>s+Number(t.amountMinor||0),0);
    const byDay = {};
    for (const t of txs) { const day=(t.createdAt||'').slice(0,10); if(!day) continue; byDay[day]=(byDay[day]||0)+Number(t.amountMinor||0); }
    const dailyActivity = Object.entries(byDay).sort(([a],[b])=>a.localeCompare(b)).slice(-14).map(([date,volumeMinor])=>({date,volumeMinor}));

    res.json({ success:true, report:{
      totalCustomers: customers.length,
      activeCustomers: customers.filter(c=>c.status==='Active').length,
      suspendedCustomers: customers.filter(c=>c.status==='Suspended').length,
      totalAccounts: accounts.length,
      activeAccounts: accounts.filter(a=>a.status==='Active').length,
      suspendedAccounts: accounts.filter(a=>['Restricted','Frozen','Suspended'].includes(a.status)).length,
      totalSimulatedDepositsMinor: totalDepositsMinor,
      totalSimulatedWithdrawalsMinor: totalWithdrawalsMinor,
      totalTransactionVolume: txs.length,
      settledTransactions: txs.filter(t=>t.status==='Settled').length,
      failedTransactions: txs.filter(t=>['Failed','Rejected'].includes(t.status)).length,
      pendingApprovals: approvals.filter(a=>a.status==='PENDING_APPROVAL').length,
      settlementSummary: { total: settlements.length, settled: settlements.filter(s=>['SETTLED','Settled'].includes(s.status)).length, pending: settlements.filter(s=>['PENDING_APPROVAL','APPROVED','Pending'].includes(s.status)).length },
      dailyActivity,
      generatedAt: nowISO(), simulatedLabel: BRAND.BADGE_LABEL,
    }});
  } catch (err) { next(err); }
}

module.exports = {
  listCustomers, getCustomer, createCustomer, updateCustomer,
  createAdjustmentRequest, listApprovals, approveAdjustmentRequest,
  listSettlements, createSettlement, approveSettlement, processSettlement, reverseSettlement, reconcileSettlements,
  listBeneficiaries, createBeneficiary, updateBeneficiary, deleteBeneficiary,
  getBankingReports,
  // simplified admin flows
  adminCreateCustomerLogin, adminListCustomerLogins, adminCreateCustomerAccount, adminDepositToAccount, adminCreateCardForCustomer, adminGetAccountStatement, adminSendNotification,
};

// ------------------------- Admin-focused simplified flows ------------------
// Create customer login credentials + customer profile + dedicated institution (scope container)
async function adminCreateCustomerLogin(req, res, next) {
  try {
    const bcrypt = require('bcryptjs');
    const { customerId, password, fullName, email, phone, address } = req.body;
    const loginEmail = String(email || customerId || '').trim().toLowerCase();
    if (!loginEmail || !password || !fullName) {
      return res.status(400).json({ success: false, message: 'fullName, customerId/email, and password are required.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }

    const existingUser = await db.collection(COLLECTIONS.USERS).where('email', '==', loginEmail).limit(1).get();
    if (!existingUser.empty) return res.status(409).json({ success: false, message: 'A login with this customer ID/email already exists.' });

    // create a dedicated institution for this customer so existing account/card scoping works
    const instId = `inst_cust_${Date.now()}_${randomCode(4)}`;
    const instNumber = `CR-INST-${randomCode(6)}`;
    const now = nowISO();
    const [firstName, ...rest] = String(fullName).trim().split(/\s+/);
    const lastName = rest.join(' ') || 'Customer';
    const institution = {
      id: instId,
      institutionNumber: instNumber,
      name: `${fullName.trim()} (Customer)`,
      shortCode: `C${randomCode(5)}`,
      category: 'Retail Customer',
      tier: 'Retail',
      charterType: 'Retail Customer',
      headquarters: { city: 'N/A', state: 'NA' },
      address: { street: address || 'N/A', city: 'N/A', state: 'NA', postalCode: '00000' },
      contactEmail: loginEmail,
      contactPhone: phone || 'N/A',
      status: 'Active',
      verificationStatus: 'Verified',
      riskRating: 'LOW',
      reserveBalanceMinor: 0,
      fdicInsured: false,
      establishedDate: now.slice(0,10),
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: now,
      updatedAt: now,
    };
    await db.collection(COLLECTIONS.INSTITUTIONS).doc(instId).set(institution);

    const userId = `usr_customer_${Date.now()}_${randomCode(4)}`;
    const passwordHash = await bcrypt.hash(String(password), 12);
    const userRecord = {
      id: userId,
      email: loginEmail,
      passwordHash,
      tokenVersion: 1,
      failedLoginAttempts: 0,
      lockedUntil: null,
      displayName: String(fullName).trim(),
      role: ROLES.CUSTOMER,
      portalType: 'CUSTOMER',
      department: null,
      institutionId: instId,
      institutionName: institution.name,
      permissions: ['VIEW_CUSTOMER_PORTAL','INITIATE_PAYMENTS','REQUEST_DISCOUNT_WINDOW','REQUEST_CURRENCY','GENERATE_REPORTS','MANAGE_BENEFICIARIES','VIEW_TRANSACTIONS'],
      mfaEnabled: false,
      status: 'ACTIVE',
      simulatedLabel: BRAND.BADGE_LABEL,
      lastLoginAt: now,
      createdAt: now,
    };
    await db.collection(COLLECTIONS.USERS).doc(userId).set(userRecord);

    const custId = makeId('cust');
    const customerNumber = `CR-CUST-${dayjs().format('YYYYMMDD')}-${randomCode(5)}`;
    const customer = {
      id: custId, customerNumber, firstName, lastName, fullName: String(fullName).trim(),
      email: loginEmail, phone: phone || null, address: address || null,
      customerCategory: 'Retail', status: 'Active', registrationDate: now,
      institutionId: instId, userId, createdByUserId: req.user.id,
      updatedAt: now, createdAt: now, simulatedLabel: BRAND.BADGE_LABEL,
    };
    await db.collection(COLLECTIONS.CUSTOMERS).doc(custId).set(customer);

    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'CUSTOMER_LOGIN_CREATED', resourceType:'users', resourceId:userId, summary:`Admin created customer login ${loginEmail} (${customerNumber}).` });
    const { passwordHash: _ph, ...safeUser } = userRecord;
    res.status(201).json({ success:true, customer, user: safeUser, institution });
  } catch (err) { next(err); }
}

async function adminListCustomerLogins(req, res, next) {
  try {
    const [custSnap, usersSnap, accountsSnap, cardsSnap] = await Promise.all([
      db.collection(COLLECTIONS.CUSTOMERS).get(),
      db.collection(COLLECTIONS.USERS).get(),
      db.collection(COLLECTIONS.RESERVE_ACCOUNTS).get(),
      db.collection(COLLECTIONS.CUSTOMER_CARDS).get(),
    ]);
    const users = usersSnap.docs.map(d=>{ const {passwordHash, ...u}=d.data(); return u; });
    const accounts = accountsSnap.docs.map(d=>d.data()).filter(a=>a.id !== BRAND.MASTER_OMNIBUS_ACCOUNT_ID);
    const cards = cardsSnap.docs.map(d=>{ const {cardNumberDemo, cvvDemo, ...c}=d.data(); return c; });
    const customers = custSnap.docs.map(d=>d.data()).map(c => ({
      ...c,
      login: users.find(u=>u.id===c.userId || u.email===c.email) || null,
      accounts: accounts.filter(a=>a.institutionId===c.institutionId),
      cards: cards.filter(card=>card.institutionId===c.institutionId),
    })).sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
    res.json({ success:true, customers });
  } catch (err) { next(err); }
}

async function adminCreateCustomerAccount(req, res, next) {
  try {
    const { customerId, accountType='Checking Account', accountTitle, initialDepositMinor=0, depositDescription } = req.body;
    if (!customerId) return res.status(400).json({ success:false, message:'customerId is required.' });
    const custDoc = await db.collection(COLLECTIONS.CUSTOMERS).doc(customerId).get();
    if (!custDoc.exists) return res.status(404).json({ success:false, message:'Customer not found.' });
    const cust = custDoc.data();
    if (!['Checking Account','Savings Account'].includes(accountType)) {
      return res.status(400).json({ success:false, message:'accountType must be Checking Account or Savings Account.' });
    }
    const instDoc = await db.collection(COLLECTIONS.INSTITUTIONS).doc(cust.institutionId).get();
    if (!instDoc.exists) return res.status(404).json({ success:false, message:'Customer institution not found.' });
    const inst = instDoc.data();

    const id = `acc_${Date.now()}_${randomCode(4)}`;
    const accountNumber = `CR-${accountType === 'Savings Account' ? 'SVG' : 'CHK'}-${randomCode(8)}`;
    const now = nowISO();
    const newAccount = {
      id, accountNumber, institutionId: inst.id, institutionName: inst.name,
      accountTitle: accountTitle || `${cust.fullName} ${accountType}`,
      accountType, status: 'Active', currency: 'USD',
      balanceMinor: 0, availableBalanceMinor: 0, pendingBalanceMinor: 0,
      minimumRequiredReserveMinor: 0, interestBearing: accountType === 'Savings Account',
      customerId: cust.id, customerName: cust.fullName,
      simulatedLabel: BRAND.BADGE_LABEL, openedAt: now, updatedAt: now,
    };
    await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(id).set(newAccount);

    let fundingTx = null;
    const amt = Number(initialDepositMinor||0);
    if (Number.isInteger(amt) && amt > 0) {
      const txRes = await postDoubleEntryTransaction({
        transactionType: 'RESERVE_CREDIT',
        sourceAccountId: BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
        destinationAccountId: id,
        amountMinor: amt,
        description: depositDescription || `Initial deposit - ${accountTitle || accountType} (${cust.fullName})`,
        initiatedByUserId: req.user.id,
        approvedByUserId: req.user.id,
        allowCentralBankOverdraft: true,
        metadata: { customerId: cust.id, depositedBy: req.user.displayName || 'Admin' },
      });
      fundingTx = txRes.transaction;
    }

    const updated = (await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(id).get()).data();
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'CUSTOMER_ACCOUNT_CREATED', resourceType:'reserveAccounts', resourceId:id, summary:`Created ${accountType} ${accountNumber} for ${cust.fullName}${amt>0?` with ${formatMinorToUSD(amt)}`:''}.` });
    res.status(201).json({ success:true, account: updated, fundingTransaction: fundingTx });
  } catch (err) { next(err); }
}

async function adminDepositToAccount(req, res, next) {
  try {
    const { accountId, amountMinor, description } = req.body;
    const amt = Number(amountMinor);
    if (!accountId || !Number.isInteger(amt) || amt <= 0) return res.status(400).json({ success:false, message:'accountId and positive integer amountMinor are required.' });
    const accDoc = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(accountId).get();
    if (!accDoc.exists) return res.status(404).json({ success:false, message:'Account not found.' });
    const acc = accDoc.data();
    const txRes = await postDoubleEntryTransaction({
      idempotencyKey: req.body.idempotencyKey || `admin_dep_${Date.now()}_${randomCode(4)}`,
      transactionType: 'RESERVE_CREDIT',
      sourceAccountId: BRAND.MASTER_OMNIBUS_ACCOUNT_ID,
      destinationAccountId: acc.id,
      amountMinor: amt,
      description: description || `Deposit by ${req.user.displayName || 'Admin'}`,
      initiatedByUserId: req.user.id,
      approvedByUserId: req.user.id,
      allowCentralBankOverdraft: true,
      metadata: { depositedBy: req.user.displayName || 'Admin' },
    });
    const updated = (await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(accountId).get()).data();
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'ADMIN_DEPOSIT_POSTED', resourceType:'reserveAccounts', resourceId:acc.id, summary:`Deposited ${formatMinorToUSD(amt)} to ${acc.accountNumber}. ${description||''}` });
    res.status(201).json({ success:true, account: updated, transaction: txRes.transaction });
  } catch (err) { next(err); }
}

async function adminCreateCardForCustomer(req, res, next) {
  try {
    const { customerId, cardType='DEBIT', cardNetwork, cardLabel, linkedAccountId, dailySpendLimitMinor=500000, creditLimitMinor=0 } = req.body;
    if (!customerId) return res.status(400).json({ success:false, message:'customerId is required.' });
    const custDoc = await db.collection(COLLECTIONS.CUSTOMERS).doc(customerId).get();
    if (!custDoc.exists) return res.status(404).json({ success:false, message:'Customer not found.' });
    const cust = custDoc.data();
    const prefix = cardNetwork === 'AMEX' ? '3782' : (cardNetwork === 'MASTERCARD' ? '5454' : '4532');
    const network = cardNetwork || (cardType === 'CREDIT' ? 'MASTERCARD' : 'VISA');
    // generate card numbers
    const g2 = String(Math.floor(1000 + Math.random() * 8999));
    const g3 = String(Math.floor(1000 + Math.random() * 8999));
    const g4 = String(Math.floor(1000 + Math.random() * 8999));
    const id = `card_${Date.now()}_${randomCode(4)}`;
    const card = {
      id,
      institutionId: cust.institutionId,
      createdByUserId: req.user.id,
      cardLabel: cardLabel || `${network} ${cardType === 'CREDIT' ? 'Credit' : 'Debit'} Card`,
      cardholderName: cust.fullName,
      cardType,
      cardNetwork: network,
      cardCategory: 'PHYSICAL',
      status: 'Active',
      cardNumberDemo: `${prefix} ${g2} ${g3} ${g4}`,
      maskedNumber: `•••• •••• •••• ${g4}`,
      last4: g4,
      cvvDemo: String(Math.floor(100 + Math.random() * 899)),
      expiry: dayjs().add(4, 'year').format('MM/YY'),
      linkedAccountId: linkedAccountId || null,
      dailySpendLimitMinor: Number(dailySpendLimitMinor||0),
      atmLimitMinor: 100000,
      onlinePurchaseLimitMinor: Number(dailySpendLimitMinor||0),
      allowInternational: false,
      allowOnlinePurchases: true,
      allowContactless: true,
      creditLimitMinor: cardType === 'CREDIT' ? Number(creditLimitMinor||500000) : 0,
      availableCreditMinor: cardType === 'CREDIT' ? Number(creditLimitMinor||500000) : 0,
      rewardsPoints: 0,
      rewardsTier: 'Standard',
      pinSet: true,
      simulatedLabel: BRAND.BADGE_LABEL,
      createdAt: nowISO(),
      updatedAt: nowISO(),
    };
    await db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(id).set(card);
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'ADMIN_CARD_ISSUED', resourceType:'customerCards', resourceId:id, summary:`Issued ${network} ${cardType} card (${card.last4}) for ${cust.fullName}.` });
    const { cardNumberDemo, cvvDemo, ...safeCard } = card;
    res.status(201).json({ success:true, card: safeCard });
  } catch (err) { next(err); }
}

async function adminGetAccountStatement(req, res, next) {
  try {
    const { accountId } = req.params;
    const accDoc = await db.collection(COLLECTIONS.RESERVE_ACCOUNTS).doc(accountId).get();
    if (!accDoc.exists) return res.status(404).json({ success:false, message:'Account not found.' });
    const account = accDoc.data();
    const txSnap = await db.collection(COLLECTIONS.TRANSACTIONS).get();
    const txs = txSnap.docs.map(d=>d.data())
      .filter(t => t.sourceAccountId === accountId || t.destinationAccountId === accountId)
      .sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''))
      .slice(0,200)
      .map(t => {
        const isCredit = t.destinationAccountId === accountId;
        const counterparty = isCredit ? (t.sourceInstitutionName || t.sourceAccountNumber || 'CENTRAL RESERVE') : (t.destinationInstitutionName || t.destinationAccountNumber || 'CENTRAL RESERVE');
        return { ...t, direction: isCredit ? 'CREDIT' : 'DEBIT', counterparty, displayDescription: t.description };
      });
    res.json({ success:true, account, transactions: txs });
  } catch (err) { next(err); }
}

async function adminSendNotification(req, res, next) {
  try {
    const { customerId='ALL', title, message, category='ANNOUNCEMENT', priority='INFO' } = req.body;
    if (!title || !String(title).trim() || !message || !String(message).trim()) {
      return res.status(400).json({ success:false, message:'title and message are required.' });
    }
    let recipientInstitutionId = null;
    let recipientUserId = null;
    let recipientRole = null;
    let targetLabel = 'all customers';
    if (customerId && customerId !== 'ALL') {
      const custDoc = await db.collection(COLLECTIONS.CUSTOMERS).doc(customerId).get();
      if (!custDoc.exists) return res.status(404).json({ success:false, message:'Customer not found.' });
      const cust = custDoc.data();
      recipientInstitutionId = cust.institutionId || null;
      recipientUserId = cust.userId || null;
      targetLabel = cust.fullName || cust.email || customerId;
    } else {
      recipientRole = 'CUSTOMER';
    }
    const notif = await createNotification({
      recipientUserId, recipientInstitutionId, recipientRole,
      category, title: String(title).trim(), message: String(message).trim(), actionUrl: '/customer', priority,
    });
    await recordAuditLog({ actorUserId:req.user.id, actorEmail:req.user.email, actorRole:req.user.role, action:'ADMIN_NOTIFICATION_SENT', resourceType:'notifications', resourceId:notif.id, summary:`Sent notification "${String(title).trim()}" to ${targetLabel}.` });
    res.status(201).json({ success:true, notification: notif });
  } catch (err) { next(err); }
}


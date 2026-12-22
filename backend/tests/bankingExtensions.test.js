const assert = require('assert');
const http = require('http');
const app = require('../src/app');
const { seedDatabase } = require('../src/seed/seedData');
const { reconcileAllAccounts } = require('../src/services/accountingEngine');

function requestJson(server, method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json', 'X-Firebase-AppCheck': 'test-token' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);
    const req = http.request({ hostname: '127.0.0.1', port: addr.port, path: `/api/v1${path}`, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(Buffer.concat(chunks).toString('utf-8')) }); }
        catch (e) { resolve({ status: res.statusCode, raw: Buffer.concat(chunks).toString('utf-8') }); }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function run() {
  console.log('== Banking extensions test ==');
  await seedDatabase({ forceReset: true });
  const server = app.listen(0);
  try {
    const adminLogin = await requestJson(server,'POST','/auth/login',{email:'admin@centralreserve.org',password:'CentralReserve#2026'});
    assert.strictEqual(adminLogin.status,200); const adminToken = adminLogin.data.token;
    const custLogin = await requestJson(server,'POST','/auth/login',{email:'customer@meridianbank.com',password:'Customer#2026'});
    assert.strictEqual(custLogin.status,200); const custToken = custLogin.data.token;

    // Create a staff user (admin only)
    const staffCreate = await requestJson(server,'POST','/admin/users',{email:'staff@centralreserve.org',displayName:'Staff Ops',role:'STAFF',password:'Staff#2026Pass'},adminToken);
    assert.strictEqual(staffCreate.status,201);
    const staffLogin = await requestJson(server,'POST','/auth/login',{email:'staff@centralreserve.org',password:'Staff#2026Pass'});
    assert.strictEqual(staffLogin.status,200); const staffToken = staffLogin.data.token;

    // Customer provisioning
    const cRes = await requestJson(server,'POST','/customers',{firstName:'Jane',lastName:'Doe',email:'jane.doe@example.com',phone:'+15550001111',customerCategory:'Retail'},staffToken);
    assert.strictEqual(cRes.status,201); assert.ok(cRes.data.customer.customerNumber);
    const listC = await requestJson(server,'GET','/customers',null,adminToken);
    assert.strictEqual(listC.status,200); assert.ok(listC.data.customers.some(c=>c.email==='jane.doe@example.com'));

    // Balance adjustment maker-checker
    const adj = await requestJson(server,'POST','/banking/adjustments',{accountId:'acc_01_primary',operationType:'CREDIT',amountMinor:50000,reason:'Test credit adjustment',description:'QA credit'},staffToken);
    assert.strictEqual(adj.status,201); assert.strictEqual(adj.data.approval.status,'PENDING_APPROVAL');
    // staff cannot approve
    const staffApprove = await requestJson(server,'POST',`/banking/approvals/${adj.data.approval.id}/decision`,{action:'APPROVE'},staffToken);
    assert.strictEqual(staffApprove.status,403);
    // maker cannot approve own request (admin creates then tries to approve? create as admin)
    const adj2 = await requestJson(server,'POST','/banking/adjustments',{accountId:'acc_01_primary',operationType:'DEBIT',amountMinor:10000,reason:'Admin created'},adminToken);
    assert.strictEqual(adj2.status,201);
    const selfApprove = await requestJson(server,'POST',`/banking/approvals/${adj2.data.approval.id}/decision`,{action:'APPROVE'},adminToken);
    assert.strictEqual(selfApprove.status,403); // maker-checker
    // admin approves staff's request
    const approve = await requestJson(server,'POST',`/banking/approvals/${adj.data.approval.id}/decision`,{action:'APPROVE',notes:'ok'},adminToken);
    assert.strictEqual(approve.status,200); assert.strictEqual(approve.data.approval.status,'APPROVED_POSTED'); assert.ok(approve.data.transaction.referenceNumber);

    // Settlement maker-checker + process + reconcile
    const stl = await requestJson(server,'POST','/banking/settlements',{sourceAccountId:'acc_01_primary',destinationAccountId:'acc_02_primary',amountMinor:25000,settlementType:'MANUAL_SETTLEMENT',description:'Manual test settlement'},staffToken);
    assert.strictEqual(stl.status,201); assert.strictEqual(stl.data.settlement.status,'PENDING_APPROVAL');
    const stlApprove = await requestJson(server,'POST',`/banking/settlements/${stl.data.settlement.id}/approve`,{action:'APPROVE'},adminToken);
    assert.strictEqual(stlApprove.status,200); assert.strictEqual(stlApprove.data.settlement.status,'APPROVED');
    const stlProcess = await requestJson(server,'POST',`/banking/settlements/${stl.data.settlement.id}/process`,{},adminToken);
    assert.strictEqual(stlProcess.status,200); assert.strictEqual(stlProcess.data.settlement.status,'SETTLED'); assert.ok(stlProcess.data.transaction.id);
    const stlProcessDup = await requestJson(server,'POST',`/banking/settlements/${stl.data.settlement.id}/process`,{},adminToken);
    assert.strictEqual(stlProcessDup.status,422); // duplicate posting prevented

    const recon = await requestJson(server,'GET','/banking/settlements/reconcile',null,adminToken);
    assert.strictEqual(recon.status,200); assert.ok(recon.data.summary.total >= 1);

    // Beneficiaries
    const ben = await requestJson(server,'POST','/banking/beneficiaries',{name:'Alice Beneficiary',accountNumber:'1234567890',bankName:'CENTRAL RESERVE (SIM)'},custToken);
    assert.strictEqual(ben.status,201);
    const bens = await requestJson(server,'GET','/banking/beneficiaries',null,custToken);
    assert.strictEqual(bens.status,200); assert.ok(bens.data.beneficiaries.some(b=>b.id===ben.data.beneficiary.id));

    // Reports
    const rep = await requestJson(server,'GET','/banking/reports/summary',null,adminToken);
    assert.strictEqual(rep.status,200); assert.ok(rep.data.report.totalAccounts > 0);

    const finalRecon = await reconcileAllAccounts();
    assert.strictEqual(finalRecon.isGloballyBalanced, true);
    assert.strictEqual(finalRecon.discrepancyCount, 0);

    console.log('PASS: banking extensions (customers, maker-checker adjustments, settlements, beneficiaries, reports, ledger balanced)');
  } finally {
    server.close();
  }
}

run().catch((e)=>{ console.error(e); process.exit(1); });

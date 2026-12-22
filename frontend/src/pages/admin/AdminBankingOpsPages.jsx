import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Plus, RefreshCw, CreditCard, Landmark, Eye, Bell, UserPlus, Wallet, ArrowDownCircle, Building2 } from 'lucide-react';
import apiClient from '../../api/client';
import { showToast } from '../../store';
import { formatMinorToUSD, dollarsToMinor } from '../../utils/formatters';
import { StatusBadge, Modal } from '../../components/common/UIPrimitives';

function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="text-[11px] font-semibold text-slate-700">{label}</span>
      <div className="mt-1">{children}</div>
      {hint ? <p className="mt-1 text-[11px] text-slate-500">{hint}</p> : null}
    </label>
  );
}
const input = "w-full border border-cream-300 rounded-md px-3 py-2 text-sm bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-bank-blue/15 focus:border-bank-blue/50";

export function AdminBankingOpsPage() {
  const dispatch = useDispatch();
  const [loading, setLoading] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  const [showCust, setShowCust] = useState(false);
  const [showAcct, setShowAcct] = useState(false);
  const [showDeposit, setShowDeposit] = useState(false);
  const [showCard, setShowCard] = useState(false);
  const [showStmt, setShowStmt] = useState(false);
  const [showNotif, setShowNotif] = useState(false);

  const [custForm, setCustForm] = useState({ fullName:'', customerId:'', password:'', email:'', phone:'', address:'' });
  const [acctForm, setAcctForm] = useState({ accountType:'Checking Account', accountTitle:'', initialDeposit:'', depositDescription:'' });
  const [depForm, setDepForm] = useState({ accountId:'', amount:'', description:'' });
  const [cardForm, setCardForm] = useState({ cardType:'DEBIT', cardNetwork:'VISA', cardLabel:'', linkedAccountId:'', dailySpendLimit:'5000', creditLimit:'5000' });
  const [statement, setStatement] = useState({ account:null, transactions:[] });
  const [loadingStmt, setLoadingStmt] = useState(false);
  const [notifForm, setNotifForm] = useState({ customerId:'ALL', title:'', message:'', priority:'INFO' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/admin/banking/customers');
      const list = data.customers || [];
      setCustomers(list);
      setSelectedId(prev => prev && list.find(c=>c.id===prev) ? prev : (list[0]?.id || null));
    } catch (e) {
      dispatch(showToast({ type:'error', title:'Load failed', message: e.response?.data?.message || e.message }));
    } finally { setLoading(false); }
  }, [dispatch]);

  useEffect(() => { load(); }, [load]);

  const selected = useMemo(() => customers.find(c => c.id === selectedId) || null, [customers, selectedId]);
  const accounts = selected?.accounts || [];
  const cards = selected?.cards || [];
  const totalBalance = accounts.reduce((sum, a) => sum + Number(a.balanceMinor || 0), 0);

  async function createCustomer(e) {
    e.preventDefault();
    try {
      const payload = { ...custForm, email: custForm.email || custForm.customerId };
      const { data } = await apiClient.post('/admin/banking/customers', payload);
      dispatch(showToast({ type:'success', title:'Customer login created', message:`Login: ${data.user.email} / password set.` }));
      setShowCust(false);
      setCustForm({ fullName:'', customerId:'', password:'', email:'', phone:'', address:'' });
      await load();
      if (data.customer?.id) setSelectedId(data.customer.id);
    } catch (err) { dispatch(showToast({ type:'error', title:'Create failed', message: err.response?.data?.message || 'Error' })); }
  }

  async function createAccount(e) {
    e.preventDefault();
    if (!selected) return;
    try {
      const amountMinor = acctForm.initialDeposit ? dollarsToMinor(acctForm.initialDeposit) : 0;
      await apiClient.post('/admin/banking/accounts', {
        customerId: selected.id,
        accountType: acctForm.accountType,
        accountTitle: acctForm.accountTitle || undefined,
        initialDepositMinor: amountMinor,
        depositDescription: acctForm.depositDescription || undefined,
      });
      dispatch(showToast({ type:'success', title:'Account created', message:`${acctForm.accountType} added${amountMinor>0?` with ${formatMinorToUSD(amountMinor)}`:''}.` }));
      setShowAcct(false);
      setAcctForm({ accountType:'Checking Account', accountTitle:'', initialDeposit:'', depositDescription:'' });
      load();
    } catch (err) { dispatch(showToast({ type:'error', title:'Create failed', message: err.response?.data?.message || 'Error' })); }
  }

  async function deposit(e) {
    e.preventDefault();
    try {
      const amountMinor = dollarsToMinor(depForm.amount);
      await apiClient.post('/admin/banking/deposit', {
        accountId: depForm.accountId,
        amountMinor,
        description: depForm.description || 'Deposit by Admin',
        idempotencyKey: `dep_${Date.now()}_${Math.random().toString(36).slice(2,8)}`,
      });
      dispatch(showToast({ type:'success', title:'Balance added', message:`${formatMinorToUSD(amountMinor)} deposited. Statement updated.` }));
      setShowDeposit(false);
      setDepForm(f => ({ ...f, amount:'', description:'' }));
      load();
      if (showStmt && statement.account?.id === depForm.accountId) openStatement(depForm.accountId);
    } catch (err) { dispatch(showToast({ type:'error', title:'Deposit failed', message: err.response?.data?.message || 'Error' })); }
  }

  async function issueCard(e) {
    e.preventDefault();
    if (!selected) return;
    try {
      await apiClient.post('/admin/banking/cards', {
        customerId: selected.id,
        cardType: cardForm.cardType,
        cardNetwork: cardForm.cardNetwork,
        cardLabel: cardForm.cardLabel || undefined,
        linkedAccountId: cardForm.linkedAccountId || undefined,
        dailySpendLimitMinor: dollarsToMinor(cardForm.dailySpendLimit || '0'),
        creditLimitMinor: cardForm.cardType === 'CREDIT' ? dollarsToMinor(cardForm.creditLimit || '0') : 0,
      });
      dispatch(showToast({ type:'success', title:'Card added', message:`${cardForm.cardNetwork} ${cardForm.cardType} card issued.` }));
      setShowCard(false);
      setCardForm({ cardType:'DEBIT', cardNetwork:'VISA', cardLabel:'', linkedAccountId:'', dailySpendLimit:'5000', creditLimit:'5000' });
      load();
    } catch (err) { dispatch(showToast({ type:'error', title:'Card failed', message: err.response?.data?.message || 'Error' })); }
  }

  async function openStatement(accountId) {
    setLoadingStmt(true); setShowStmt(true);
    try {
      const { data } = await apiClient.get(`/admin/banking/accounts/${accountId}/statement`);
      setStatement({ account: data.account, transactions: data.transactions || [] });
    } catch (err) {
      dispatch(showToast({ type:'error', title:'Statement failed', message: err.response?.data?.message || 'Error' }));
    } finally { setLoadingStmt(false); }
  }

  async function sendNotification(e) {
    e.preventDefault();
    try {
      await apiClient.post('/admin/banking/notifications', notifForm);
      dispatch(showToast({ type:'success', title:'Notification sent', message: notifForm.customerId === 'ALL' ? 'Sent to all customers.' : 'Sent to selected customer.' }));
      setShowNotif(false);
      setNotifForm({ customerId: selected?.id || 'ALL', title:'', message:'', priority:'INFO' });
    } catch (err) {
      dispatch(showToast({ type:'error', title:'Send failed', message: err.response?.data?.message || 'Error' }));
    }
  }

  const openDeposit = (accountId='') => { setDepForm(f=>({ ...f, accountId: accountId || accounts[0]?.id || '' })); setShowDeposit(true); };
  const openCard = () => { setCardForm(f=>({ ...f, linkedAccountId: accounts[0]?.id || '' })); setShowCard(true); };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-bank-blue">Admin Console</p>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">Banking Operations</h1>
            <p className="text-sm text-slate-500 mt-1 max-w-2xl">Create customer logins, open checking/savings accounts, add balances with statement descriptions, issue cards, and send notifications.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={load} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">
              <RefreshCw className={`w-4 h-4 ${loading?'animate-spin':''}`} />Refresh
            </button>
            <button onClick={()=>{ setNotifForm(f=>({...f, customerId: selected?.id || 'ALL'})); setShowNotif(true); }} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-bank-blue/20 bg-bank-blueSoft/60 text-bank-blue text-sm font-semibold hover:bg-bank-blueSoft">
              <Bell className="w-4 h-4" />Send Notification
            </button>
            <button onClick={()=>setShowCust(true)} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-bank-blue text-white text-sm font-semibold shadow-sm hover:opacity-95">
              <UserPlus className="w-4 h-4"/>Create Customer Login
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
          <div className="rounded-lg border border-cream-200 bg-cream-50/70 px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Customers</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{customers.length}</div>
          </div>
          <div className="rounded-lg border border-cream-200 bg-cream-50/70 px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Selected Customer Accounts</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{selected ? accounts.length : '—'}</div>
          </div>
          <div className="rounded-lg border border-cream-200 bg-cream-50/70 px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Selected Total Balance</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{selected ? formatMinorToUSD(totalBalance) : '—'}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-cream-200 bg-cream-50/60 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Customers</h2>
              <p className="text-[11px] text-slate-500">Select a customer to manage</p>
            </div>
            <span className="text-[11px] font-semibold px-2 py-1 rounded-full bg-white border border-cream-200 text-slate-600">{customers.length}</span>
          </div>
          <div className="p-3 space-y-2 max-h-[640px] overflow-auto">
            {customers.map(c => (
              <button key={c.id} onClick={()=>setSelectedId(c.id)} className={`w-full text-left p-3.5 rounded-lg border transition-colors ${selectedId===c.id?'border-bank-blue/40 bg-bank-blueSoft/40 ring-1 ring-bank-blue/10':'border-cream-200 bg-white hover:bg-cream-50'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate">{c.fullName}</div>
                    <div className="text-[11px] text-slate-600 mt-1 font-mono truncate">{c.login?.email || c.email}</div>
                  </div>
                  <StatusBadge status={c.status||'Active'} />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-mono">{c.customerNumber}</span>
                  <span>{(c.accounts||[]).length} account(s)</span>
                </div>
              </button>
            ))}
            {customers.length===0 && (
              <div className="text-sm text-slate-500 p-6 border border-dashed border-cream-300 rounded-lg text-center bg-cream-50/50">
                <UserPlus className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                No customers yet.
                <div className="text-[11px] mt-1">Create a customer login to get started.</div>
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-8 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
            {!selected ? (
              <div className="py-10 text-center">
                <Building2 className="w-10 h-10 mx-auto text-slate-300 mb-3" />
                <div className="text-sm font-semibold text-slate-700">Select a customer</div>
                <p className="text-sm text-slate-500 mt-1">Choose a customer from the left to manage accounts, balances, cards, and statements.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-cream-200">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-xl font-bold text-slate-900">{selected.fullName}</h2>
                      <StatusBadge status={selected.status || 'Active'} />
                    </div>
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
                      <div className="text-slate-600"><span className="text-slate-500">Customer ID:</span> <span className="font-mono font-semibold text-slate-900">{selected.login?.email || selected.email}</span></div>
                      <div className="text-slate-600"><span className="text-slate-500">Record:</span> <span className="font-mono text-slate-800">{selected.customerNumber}</span></div>
                      <div className="text-slate-600"><span className="text-slate-500">Phone:</span> <span className="text-slate-800">{selected.phone || '—'}</span></div>
                      <div className="text-slate-600"><span className="text-slate-500">Password:</span> <span className="text-slate-800">Set by admin (hidden)</span></div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={()=>setShowAcct(true)} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-bank-blue text-white text-sm font-semibold hover:opacity-95"><Plus className="w-4 h-4"/>Add Account</button>
                    <button onClick={()=>openDeposit()} disabled={accounts.length===0} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm font-semibold hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed"><Landmark className="w-4 h-4"/>Add Balance</button>
                    <button onClick={openCard} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50"><CreditCard className="w-4 h-4"/>Add Card</button>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2"><Wallet className="w-4 h-4 text-bank-blue" />Accounts</h3>
                    <span className="text-[11px] text-slate-500">Checking / Savings</span>
                  </div>
                  <div className="overflow-x-auto border border-cream-200 rounded-lg">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-cream-50 text-slate-600 text-xs uppercase tracking-wider">
                        <tr><th className="px-4 py-3">Account</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Balance</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr>
                      </thead>
                      <tbody className="divide-y divide-cream-200 bg-white">
                        {accounts.map(a => (
                          <tr key={a.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3"><div className="font-semibold text-slate-900">{a.accountTitle}</div><div className="font-mono text-xs text-slate-500 mt-0.5">{a.accountNumber}</div></td>
                            <td className="px-4 py-3 text-slate-700">{a.accountType}</td>
                            <td className="px-4 py-3 font-mono font-semibold text-slate-900">{formatMinorToUSD(a.balanceMinor)}</td>
                            <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap justify-end gap-2">
                                <button onClick={()=>openDeposit(a.id)} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"><ArrowDownCircle className="w-3.5 h-3.5" />Add Balance</button>
                                <button onClick={()=>openStatement(a.id)} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"><Eye className="w-3.5 h-3.5"/>Statement</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        {accounts.length===0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">No accounts yet. Add a Checking or Savings account for this customer.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="mt-6">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2"><CreditCard className="w-4 h-4 text-bank-blue" />Cards</h3>
                    <span className="text-[11px] text-slate-500">Visa / Mastercard</span>
                  </div>
                  <div className="overflow-x-auto border border-cream-200 rounded-lg">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-cream-50 text-slate-600 text-xs uppercase tracking-wider">
                        <tr><th className="px-4 py-3">Card</th><th className="px-4 py-3">Network</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Linked Account</th><th className="px-4 py-3">Status</th></tr>
                      </thead>
                      <tbody className="divide-y divide-cream-200 bg-white">
                        {cards.map(c => (
                          <tr key={c.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3"><div className="font-semibold text-slate-900">{c.cardLabel}</div><div className="font-mono text-xs text-slate-500 mt-0.5">{c.maskedNumber || `•••• ${c.last4||''}`}</div></td>
                            <td className="px-4 py-3 text-slate-700">{c.cardNetwork}</td>
                            <td className="px-4 py-3 text-slate-700">{c.cardType}</td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-700">{(accounts.find(a=>a.id===c.linkedAccountId)?.accountNumber) || '—'}</td>
                            <td className="px-4 py-3"><StatusBadge status={c.status || 'Active'} /></td>
                          </tr>
                        ))}
                        {cards.length===0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">No cards yet. Add a Visa or Mastercard for this customer.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-600">
            <span className="font-semibold text-slate-800">Flow:</span> Create customer login → add Checking/Savings account → add balance with a description like <span className="font-mono text-slate-800">"Deposited by Employer"</span>. The deposit is posted to the ledger and appears in the statement.
          </div>
        </div>
      </div>

      <Modal open={showCust} onClose={()=>setShowCust(false)} title="Create Customer Login" subtitle="Set the customer ID and password the customer will use to sign in.">
        <form onSubmit={createCustomer} className="space-y-4">
          <Field label="Full name"><input className={input} value={custForm.fullName} onChange={e=>setCustForm({...custForm,fullName:e.target.value})} placeholder="e.g. Jane Doe" required /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Customer ID (login)" hint="This is what the customer enters to sign in."><input className={input} value={custForm.customerId} onChange={e=>setCustForm({...custForm,customerId:e.target.value})} placeholder="e.g. jane01" required /></Field>
            <Field label="Password"><input className={input} type="text" value={custForm.password} onChange={e=>setCustForm({...custForm,password:e.target.value})} placeholder="Set a password" required /></Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Email (optional)"><input className={input} value={custForm.email} onChange={e=>setCustForm({...custForm,email:e.target.value})} placeholder="Defaults to Customer ID" /></Field>
            <Field label="Phone (optional)"><input className={input} value={custForm.phone} onChange={e=>setCustForm({...custForm,phone:e.target.value})} /></Field>
          </div>
          <Field label="Address (optional)"><input className={input} value={custForm.address} onChange={e=>setCustForm({...custForm,address:e.target.value})} /></Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-cream-200">
            <button type="button" onClick={()=>setShowCust(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-bank-blue text-white text-sm font-semibold hover:opacity-95">Create Login</button>
          </div>
        </form>
      </Modal>

      <Modal open={showAcct} onClose={()=>setShowAcct(false)} title="Add Account" subtitle={selected ? `Create a checking or savings account for ${selected.fullName}.` : ''}>
        <form onSubmit={createAccount} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Account type">
              <select className={input} value={acctForm.accountType} onChange={e=>setAcctForm({...acctForm,accountType:e.target.value})}>
                <option>Checking Account</option>
                <option>Savings Account</option>
              </select>
            </Field>
            <Field label="Starting balance (USD, optional)"><input className={input} type="number" min="0" step="0.01" value={acctForm.initialDeposit} onChange={e=>setAcctForm({...acctForm,initialDeposit:e.target.value})} placeholder="0.00" /></Field>
          </div>
          <Field label="Account name (optional)"><input className={input} value={acctForm.accountTitle} onChange={e=>setAcctForm({...acctForm,accountTitle:e.target.value})} placeholder="e.g. Jane Checking" /></Field>
          <Field label="Deposit description (shown on statement)" hint='Example: "Deposited by Employer" or "Cash deposit by Admin"'><input className={input} value={acctForm.depositDescription} onChange={e=>setAcctForm({...acctForm,depositDescription:e.target.value})} placeholder="Deposited by..." /></Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-cream-200">
            <button type="button" onClick={()=>setShowAcct(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-bank-blue text-white text-sm font-semibold hover:opacity-95">Create Account</button>
          </div>
        </form>
      </Modal>

      <Modal open={showDeposit} onClose={()=>setShowDeposit(false)} title="Add Balance" subtitle="Post a deposit to the account. It will appear on the statement with your description.">
        <form onSubmit={deposit} className="space-y-4">
          <Field label="Account">
            <select className={input} value={depForm.accountId} onChange={e=>setDepForm({...depForm,accountId:e.target.value})} required>
              <option value="">Select account</option>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.accountNumber} — {a.accountTitle} ({formatMinorToUSD(a.balanceMinor)})</option>)}
            </select>
          </Field>
          <Field label="Amount (USD)"><input className={input} type="number" min="0.01" step="0.01" value={depForm.amount} onChange={e=>setDepForm({...depForm,amount:e.target.value})} placeholder="0.00" required /></Field>
          <Field label="Statement description (what customer sees)" hint='This exact text is shown in the statement, e.g. "Deposited by John Smith".'><input className={input} value={depForm.description} onChange={e=>setDepForm({...depForm,description:e.target.value})} placeholder="Deposited by John Smith" /></Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-cream-200">
            <button type="button" onClick={()=>setShowDeposit(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">Add Balance</button>
          </div>
        </form>
      </Modal>

      <Modal open={showCard} onClose={()=>setShowCard(false)} title="Add Card" subtitle={selected ? `Issue a card for ${selected.fullName}.` : ''}>
        <form onSubmit={issueCard} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Card network">
              <select className={input} value={cardForm.cardNetwork} onChange={e=>setCardForm({...cardForm,cardNetwork:e.target.value})}>
                <option value="VISA">Visa</option>
                <option value="MASTERCARD">Mastercard</option>
                <option value="AMEX">Amex</option>
              </select>
            </Field>
            <Field label="Card type">
              <select className={input} value={cardForm.cardType} onChange={e=>setCardForm({...cardForm,cardType:e.target.value})}>
                <option value="DEBIT">Debit</option>
                <option value="CREDIT">Credit</option>
              </select>
            </Field>
          </div>
          <Field label="Card label (optional)"><input className={input} value={cardForm.cardLabel} onChange={e=>setCardForm({...cardForm,cardLabel:e.target.value})} placeholder="e.g. Everyday Visa Debit" /></Field>
          <Field label="Link to account (optional)">
            <select className={input} value={cardForm.linkedAccountId} onChange={e=>setCardForm({...cardForm,linkedAccountId:e.target.value})}>
              <option value="">No linked account</option>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.accountNumber} — {a.accountTitle}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Daily spend limit (USD)"><input className={input} type="number" min="0" step="0.01" value={cardForm.dailySpendLimit} onChange={e=>setCardForm({...cardForm,dailySpendLimit:e.target.value})} /></Field>
            {cardForm.cardType === 'CREDIT' && <Field label="Credit limit (USD)"><input className={input} type="number" min="0" step="0.01" value={cardForm.creditLimit} onChange={e=>setCardForm({...cardForm,creditLimit:e.target.value})} /></Field>}
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-cream-200">
            <button type="button" onClick={()=>setShowCard(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-bank-blue text-white text-sm font-semibold hover:opacity-95">Issue Card</button>
          </div>
        </form>
      </Modal>

      <Modal open={showStmt} onClose={()=>setShowStmt(false)} title={`Statement — ${statement.account?.accountTitle || ''}`} subtitle={statement.account ? `${statement.account.accountNumber} • Balance ${formatMinorToUSD(statement.account.balanceMinor)}` : ''} maxWidth="max-w-4xl">
        {loadingStmt ? <div className="text-sm text-slate-500 py-8 text-center">Loading statement...</div> : (
          <div className="overflow-x-auto border border-cream-200 rounded-lg">
            <table className="w-full text-sm text-left">
              <thead className="bg-cream-50 text-slate-600 text-xs uppercase tracking-wider"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Description</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Reference</th></tr></thead>
              <tbody className="divide-y divide-cream-200 bg-white">
                {statement.transactions.map(t => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{(t.createdAt||'').slice(0,10)}</td>
                    <td className="px-4 py-3 text-slate-800">{t.displayDescription || t.description}</td>
                    <td className="px-4 py-3"><span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${t.direction==='CREDIT'?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700'}`}>{t.direction}</span></td>
                    <td className={`px-4 py-3 font-mono font-semibold ${t.direction==='CREDIT'?'text-emerald-700':'text-slate-900'}`}>{t.direction==='CREDIT'?'+':'-'}{formatMinorToUSD(t.amountMinor)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{t.referenceNumber}</td>
                  </tr>
                ))}
                {statement.transactions.length===0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">No transactions yet for this account.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <Modal open={showNotif} onClose={()=>setShowNotif(false)} title="Send Notification" subtitle="Send a message to one customer or all customers.">
        <form onSubmit={sendNotification} className="space-y-4">
          <Field label="Send to">
            <select className={input} value={notifForm.customerId} onChange={e=>setNotifForm({...notifForm,customerId:e.target.value})}>
              <option value="ALL">All customers</option>
              {customers.map(c => <option key={c.id} value={c.id}>{c.fullName} ({c.login?.email || c.email})</option>)}
            </select>
          </Field>
          <Field label="Title"><input className={input} value={notifForm.title} onChange={e=>setNotifForm({...notifForm,title:e.target.value})} placeholder="e.g. Account Update" required /></Field>
          <Field label="Message"><textarea className={input} rows={4} value={notifForm.message} onChange={e=>setNotifForm({...notifForm,message:e.target.value})} placeholder="Write the notification message..." required /></Field>
          <Field label="Priority">
            <select className={input} value={notifForm.priority} onChange={e=>setNotifForm({...notifForm,priority:e.target.value})}>
              <option value="INFO">Info</option>
              <option value="WARNING">Important</option>
              <option value="URGENT">Urgent</option>
            </select>
          </Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-cream-200">
            <button type="button" onClick={()=>setShowNotif(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-bank-blue text-white text-sm font-semibold hover:opacity-95">Send Notification</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

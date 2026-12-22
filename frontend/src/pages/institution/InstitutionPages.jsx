import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import dayjs from 'dayjs';
import {
  Wallet,
  ArrowLeftRight,
  Banknote,
  Coins,
  ShieldCheck,
  FileSpreadsheet,
  Plus,
  Send,
  RefreshCw,
  UserPlus,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Bell,
  Mail,
  Receipt,
  PieChart,
  Target,
  Clock,
  FileText,
  Lock,
  Plane,
  Calculator,
  Gauge,
  AlertCircle,
  Search,
  SlidersHorizontal,
  Ban,
  ShieldAlert,
  CreditCard,
  CheckCircle2,
  Building2,
} from 'lucide-react';
import apiClient from '../../api/client';
import { showToast, setNotificationDrawerOpen } from '../../store';
import {
  formatMinorToUSD,
  formatMinorCompact,
  dollarsToMinor,
  exportRowsToCsv,
} from '../../utils/formatters';
import {
  KpiCard,
  StatusBadge,
  SimulatedBadge,
  Modal,
  PdfDownloadButton,
} from '../../components/common/UIPrimitives';

function useCustomerPortalData() {
  const { user } = useSelector((state) => state.auth);
  const [data, setData] = useState(null);
  const [allAccounts, setAllAccounts] = useState([]);
  const [currencyData, setCurrencyData] = useState({ inventory: [], requests: [] });
  const [services, setServices] = useState({
    disputes: [],
    stopPayments: [],
    travelNotices: [],
    preferences: {
      eStatementsEnrolled: false,
      mobilePhone: '+1 (555) 019-2800 ',
      passwordLastUpdatedAt: null,
      savingsGoalName: 'Emergency Liquidity Reserve Goal',
      savingsGoalTargetMinor: 250000000,
      cardFrozenDemo: false,
    },
  });
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const instId = user?.institutionId || 'inst_01_meridian';
      const [dashRes, accRes, curRes, srvRes] = await Promise.all([
        apiClient.get('/dashboard/customer', { params: { institutionId: instId } }),
        apiClient.get('/accounts', { params: { forCounterparty: 'true' } }),
        apiClient.get('/currency'),
        apiClient.get('/customer/services', { params: { institutionId: instId } }),
      ]);
      setData(dashRes.data);
      setAllAccounts(accRes.data.accounts || []);
      setCurrencyData(curRes.data);
      setServices(srvRes.data);
    } catch (err) {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [user?.institutionId]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, allAccounts, currencyData, services, loading, reload };
}

// ============================================================================
// 1. ACCOUNT SUMMARY DASHBOARD (CLEAN WHITE & CREAM ONLINE BANKING LAYOUT)
// ============================================================================
export function InstitutionDashboardPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.auth);
  const { data, allAccounts, services, loading, reload } = useCustomerPortalData();

  const inst = data?.institution || {};
  const accounts = data?.accounts || [];
  const loans = data?.discountWindowLoans || [];
  const transactions = data?.transactions || [];
  const notifications = data?.notifications || [];
  const prefs = services.preferences || {};

  // Collapsible section toggles (inspired by Image 1 & 3)
  const [openChecking, setOpenChecking] = useState(true);
  const [openSavings, setOpenSavings] = useState(true);
  const [openLoans, setOpenLoans] = useState(true);

  // Interactive Modals from Activity Center & Tools
  const [quickViewAccount, setQuickViewAccount] = useState(null);
  const [activeToolModal, setActiveToolModal] = useState(null); // PAY_BILLS | BUDGET | GOALS | CREDIT_SCORE | DTI | TRAVEL | PASSWORD | OPEN_ACCOUNT
  const [dtiInputs, setDtiInputs] = useState({ monthlyDebt: '2400', monthlyIncome: '9500' });
  const [goalForm, setGoalForm] = useState({
    name: 'Liquidity Reserve Goal',
    targetDollars: '2500000',
  });
  const [travelForm, setTravelForm] = useState({
    destination: '',
    startDate: dayjs().format('YYYY-MM-DD'),
    endDate: dayjs().add(7, 'day').format('YYYY-MM-DD'),
    notes: '',
  });
  const [billForm, setBillForm] = useState({
    senderAccountId: '',
    receiverAccountId: '',
    payeeLabel: 'Simulated Utility & Correspondent Settlement',
    amountDollars: '25000',
  });
  const [openAccForm, setOpenAccForm] = useState({
    requestedAccountType: 'Settlement Account',
    requestedTitle: '',
    purposeJustification: '',
  });
  const [pwdForm, setPwdForm] = useState({ current: '', nextPwd: '', confirmPwd: '' });

  useEffect(() => {
    if (accounts.length > 0 && !billForm.senderAccountId) {
      const otherAcc = allAccounts.find((a) => a.institutionId !== accounts[0].institutionId);
      setBillForm((prev) => ({
        ...prev,
        senderAccountId: accounts[0].id,
        receiverAccountId: otherAcc ? otherAcc.id : '',
      }));
    }
  }, [accounts, allAccounts]);

  // Split accounts into Checking/Settlement vs Savings/Primary Reserves
  const checkingAccounts = accounts.filter(
    (a) =>
      a.accountType === 'Settlement Account' ||
      a.accountType === 'Special Purpose Account'
  );
  const savingsAccounts = accounts.filter(
    (a) =>
      a.accountType === 'Primary Reserve Account' ||
      a.accountType === 'Treasury Account'
  );

  const totalCheckingMinor = checkingAccounts.reduce(
    (s, a) => s + Number(a.balanceMinor || 0),
    0
  );
  const totalSavingsMinor = savingsAccounts.reduce(
    (s, a) => s + Number(a.balanceMinor || 0),
    0
  );
  const totalLoanBalanceMinor = loans
    .filter((l) => l.status === 'Active')
    .reduce((s, l) => s + Number(l.outstandingBalanceMinor || 0), 0);

  const firstName = (user?.displayName || 'Customer').split(' ')[0];

  async function handleEnrollEStatements() {
    try {
      const nextState = !prefs.eStatementsEnrolled;
      await apiClient.patch('/customer/preferences', { eStatementsEnrolled: nextState });
      dispatch(
        showToast({
          type: 'success',
          title: nextState ? 'Enrolled in eStatements' : 'eStatements Preference Updated',
          message: nextState
            ? 'Electronic statements are now enabled for your simulated accounts.'
            : 'Paperless eStatements paused.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({ type: 'error', title: 'Update Error', message: 'Unable to update eStatements.' })
      );
    }
  }

  async function handlePayBill(e) {
    e.preventDefault();
    try {
      const amountMinor = dollarsToMinor(billForm.amountDollars);
      await apiClient.post('/payments/fedwire', {
        senderAccountId: billForm.senderAccountId,
        receiverAccountId: billForm.receiverAccountId,
        amountMinor,
        paymentReference: `BILLPAY-${dayjs().format('YYYYMMDD')}`,
        description: `Bill Payment: ${billForm.payeeLabel}`,
        immediateSettlement: true,
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'Bill Payment Processed',
          message: `Paid ${formatMinorToUSD(amountMinor)} to ${billForm.payeeLabel}.`,
        })
      );
      setActiveToolModal(null);
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Bill Pay Error',
          message: err.response?.data?.message || 'Unable to process bill payment.',
        })
      );
    }
  }

  async function handleRepayLoan(loanId) {
    try {
      await apiClient.post(`/discount-window/loans/${loanId}/repay`);
      dispatch(
        showToast({
          type: 'success',
          title: 'Loan Payment Settled',
          message: 'Loan principal and accrued interest settled via double-entry ledger.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Payment Failed',
          message: err.response?.data?.message || 'Unable to process loan payment.',
        })
      );
    }
  }

  async function handleSaveGoal(e) {
    e.preventDefault();
    try {
      await apiClient.patch('/customer/preferences', {
        savingsGoalName: goalForm.name,
        savingsGoalTargetMinor: dollarsToMinor(goalForm.targetDollars),
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'Savings Goal Updated',
          message: `Target "${goalForm.name}" saved to your customer profile.`,
        })
      );
      setActiveToolModal(null);
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Could not save goal.' }));
    }
  }

  async function handleSubmitTravel(e) {
    e.preventDefault();
    try {
      await apiClient.post('/customer/travel-notices', travelForm);
      dispatch(
        showToast({
          type: 'success',
          title: 'Travel Notification Submitted',
          message: `Travel notice logged for ${travelForm.destination}.`,
        })
      );
      setActiveToolModal(null);
      reload();
    } catch (err) {
      dispatch(
        showToast({ type: 'error', title: 'Error', message: 'Unable to submit travel notice.' })
      );
    }
  }

  async function handlePasswordUpdate(e) {
    e.preventDefault();
    if (pwdForm.nextPwd !== pwdForm.confirmPwd) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Passwords Do Not Match',
          message: 'Please ensure new password and confirmation match.',
        })
      );
      return;
    }
    try {
      await apiClient.patch('/customer/preferences', { passwordUpdated: true });
      dispatch(
        showToast({
          type: 'success',
          title: 'Security Password Review Logged',
          message: 'Simulated password update recorded in Security Center.',
        })
      );
      setPwdForm({ current: '', nextPwd: '', confirmPwd: '' });
      setActiveToolModal(null);
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Unable to update password.' }));
    }
  }

  async function handleOpenAccountRequest(e) {
    e.preventDefault();
    try {
      await apiClient.post('/accounts/applications', {
        institutionId: inst.id,
        ...openAccForm,
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'New Account Application Submitted',
          message: 'Your simulated account request has been submitted for Admin review.',
        })
      );
      setActiveToolModal(null);
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Submission failed.' }));
    }
  }

  const dtiRatio = useMemo(() => {
    const inc = parseFloat(dtiInputs.monthlyIncome) || 1;
    const debt = parseFloat(dtiInputs.monthlyDebt) || 0;
    return ((debt / inc) * 100).toFixed(1);
  }, [dtiInputs]);

  return (
    <div className="space-y-5">
      {/* Top Security Reminder Banner (Image 1 wording) */}
      <div className="bg-white border border-cream-200 rounded-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
        <div className="flex items-center gap-2 text-slate-700">
          <Lock className="w-4 h-4 text-bank-blue shrink-0" />
          <span>
            Help us keep your account safe by updating your password.{' '}
            <button
              onClick={() => setActiveToolModal('PASSWORD')}
              className="text-bank-blue font-semibold hover:underline"
            >
              Change Password Now &gt;
            </button>
          </span>
        </div>
        <div className="text-[11px] text-slate-500">
          Last login: <strong className="text-slate-700">{dayjs().format('dddd, M/D/YYYY h:mm A')}</strong>
        </div>
      </div>

      {/* Greeting Row (Image 5 & Image 3 wording) */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-1">
        <div>
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Hello, {firstName}
            </h1>
            <div className="text-xs text-bank-blue flex items-center gap-2 font-medium">
              <Link to="/customer/statements" className="hover:underline">
                Update Profile
              </Link>
              <span className="text-cream-300">|</span>
              <Link to="/customer/security" className="hover:underline">
                Security Center
              </Link>
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Account Summary for <strong className="text-slate-800">{inst.name || 'Customer Account'}</strong>{' '}
            <span className="font-mono text-slate-400">({inst.demoRoutingId || 'CR-INST-100101'})</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={reload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-cream-300 bg-white text-xs font-medium text-slate-700 hover:bg-cream-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Balances</span>
          </button>
          <SimulatedBadge />
        </div>
      </div>

      {/* eStatements Enrollment Strip (Image 3 wording) */}
      <div className="bg-cream-100/70 border border-cream-200 rounded-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-slate-700">
          {prefs.eStatementsEnrolled ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-800 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              You are enrolled in electronic eStatements.{' '}
              <button
                onClick={handleEnrollEStatements}
                className="text-bank-blue underline ml-1 font-semibold"
              >
                Manage
              </button>
            </span>
          ) : (
            <span>
              You are not currently enrolled in eStatements.{' '}
              <button
                onClick={handleEnrollEStatements}
                className="text-bank-blue font-bold hover:underline"
              >
                Enroll
              </button>
            </span>
          )}
        </div>
        <Link to="/customer/statements" className="text-bank-blue font-semibold hover:underline">
          View Statements &gt;
        </Link>
      </div>

      {/* Main Two-Column Online Banking Layout (Left: Grouped Account Summary, Right: Activity Center & Tools) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (8 cols): CHECKING, SAVINGS, LOAN & CREDIT GROUPS */}
        <div className="lg:col-span-8 space-y-5">
          {/* GROUP 1: CHECKING & SETTLEMENT ACCOUNTS */}
          <div className="bg-white border border-cream-200 rounded-md overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={() => setOpenChecking(!openChecking)}
              className="w-full bg-bank-blue text-white px-4 py-3 flex items-center justify-between text-xs font-bold tracking-wide"
            >
              <div className="flex items-center gap-2 uppercase">
                {openChecking ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                <span>Checking &amp; Settlement Accounts</span>
              </div>
              <div className="tabular-nums font-semibold">
                Total On Deposit{' '}
                <span className="text-sm font-bold ml-1">{formatMinorToUSD(totalCheckingMinor)}</span>
              </div>
            </button>

            {openChecking && (
              <div className="divide-y divide-cream-200">
                {checkingAccounts.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500">
                    <span>No checking or settlement accounts found.</span>
                  </div>
                ) : (
                  checkingAccounts.map((acc) => {
                    const isLow = Number(acc.availableBalanceMinor) < 10_000_00;
                    return (
                      <div
                        key={acc.id}
                        className="p-4 hover:bg-cream-50/70 transition-colors flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <Link
                            to={`/customer/history?accountId=${acc.id}`}
                            className="text-sm font-bold text-bank-blue hover:underline"
                          >
                            {acc.accountTitle} — ...{acc.accountNumber.slice(-4)}
                          </Link>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                            <button
                              onClick={() => setQuickViewAccount(acc)}
                              className="text-slate-600 hover:text-bank-blue font-medium"
                            >
                              Quick View
                            </button>
                            <span className="text-cream-300">|</span>
                            <Link
                              to={`/customer/history?accountId=${acc.id}`}
                              className="text-slate-600 hover:text-bank-blue font-medium"
                            >
                              Account History
                            </Link>
                            <span className="text-cream-300">|</span>
                            <span className="font-mono text-[11px]">{acc.accountNumber}</span>
                            {isLow && (
                              <span className="inline-flex items-center gap-1 text-red-600 font-semibold">
                                <Bell className="w-3 h-3" /> Low balance
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-lg font-bold text-slate-900 tabular-nums">
                            {formatMinorToUSD(acc.availableBalanceMinor)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Available balance • Current: {formatMinorToUSD(acc.balanceMinor)}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* GROUP 2: SAVINGS & PRIMARY RESERVE ACCOUNTS (Share Accounts style) */}
          <div className="bg-white border border-cream-200 rounded-md overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={() => setOpenSavings(!openSavings)}
              className="w-full bg-bank-blue text-white px-4 py-3 flex items-center justify-between text-xs font-bold tracking-wide"
            >
              <div className="flex items-center gap-2 uppercase">
                {openSavings ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                <span>Savings &amp; Primary Reserve Accounts</span>
              </div>
              <div className="tabular-nums font-semibold">
                Total On Deposit{' '}
                <span className="text-sm font-bold ml-1">{formatMinorToUSD(totalSavingsMinor)}</span>
              </div>
            </button>

            {openSavings && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-cream-50 text-slate-600 border-b border-cream-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Account Name</th>
                      <th className="px-4 py-2.5 font-semibold">Account</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Available</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Balance</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200">
                    {savingsAccounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-cream-50/70">
                        <td className="px-4 py-3">
                          <Link
                            to={`/customer/history?accountId=${acc.id}`}
                            className="font-bold text-bank-blue hover:underline block"
                          >
                            {acc.accountTitle}
                          </Link>
                          <button
                            onClick={() => setQuickViewAccount(acc)}
                            className="text-[11px] text-slate-500 hover:text-bank-blue mt-0.5"
                          >
                            Quick View • {acc.accountType}
                          </button>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">{acc.accountNumber}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-800 tabular-nums">
                          {formatMinorToUSD(acc.availableBalanceMinor)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                          {formatMinorToUSD(acc.balanceMinor)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <PdfDownloadButton
                            type="account-statement"
                            id={acc.id}
                            label="Statement"
                            compact
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-cream-50 border-t border-cream-200 font-bold text-slate-900">
                    <tr>
                      <td colSpan={2} className="px-4 py-2.5">
                        Total Deposit &amp; Reserve Balances
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatMinorToUSD(totalSavingsMinor)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatMinorToUSD(totalSavingsMinor)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Link
                          to="/customer/accounts"
                          className="text-[11px] text-bank-blue font-semibold hover:underline"
                        >
                          Account Details &gt;
                        </Link>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          {/* GROUP 3: CREDIT & LOAN ACCOUNTS (Image 1 & Image 3 card-detail wording) */}
          <div className="bg-white border border-cream-200 rounded-md overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={() => setOpenLoans(!openLoans)}
              className="w-full bg-bank-blue text-white px-4 py-3 flex items-center justify-between text-xs font-bold tracking-wide"
            >
              <div className="flex items-center gap-2 uppercase">
                {openLoans ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                <span>Loan &amp; Credit Facility Accounts</span>
              </div>
              <div className="tabular-nums font-semibold">
                Total Current Balance{' '}
                <span className="text-sm font-bold ml-1">
                  {formatMinorToUSD(totalLoanBalanceMinor)}
                </span>
              </div>
            </button>

            {openLoans && (
              <div className="divide-y divide-cream-200">
                {loans.length === 0 ? (
                  <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        No Active Credit or Loan Balances
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Apply for a simulated collateralized Discount Window liquidity facility or
                        credit line at current policy rates.
                      </p>
                    </div>
                    <Link
                      to="/customer/discount-window"
                      className="px-4 py-2 rounded bg-bank-blue hover:bg-bank-blueDark text-white text-xs font-semibold"
                    >
                      Apply Now &gt;
                    </Link>
                  </div>
                ) : (
                  loans.map((loan) => {
                    const minDueMinor = Math.round(Number(loan.accruedInterestMinor || 0));
                    return (
                      <div key={loan.id} className="p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-7 rounded bg-gradient-to-br from-bank-blue to-navy-900 text-white flex items-center justify-center text-[10px] font-mono font-bold shadow-sm">
                              CR
                            </div>
                            <div>
                              <Link
                                to="/customer/discount-window"
                                className="text-sm font-bold text-bank-blue hover:underline"
                              >
                                {loan.facilityType.replace(/_/g, ' ')} — {loan.loanNumber} &gt;
                              </Link>
                              <div className="text-[11px] text-slate-500">
                                Rate: {(Number(loan.interestRateBps || 475) / 100).toFixed(2)}% APR
                                • Status: <StatusBadge status={loan.status} />
                              </div>
                            </div>
                          </div>

                          {loan.status === 'Active' ? (
                            <button
                              onClick={() => handleRepayLoan(loan.id)}
                              className="text-xs font-semibold text-bank-blue hover:underline"
                            >
                              Make a payment
                            </button>
                          ) : (
                            <PdfDownloadButton
                              type="lending-summary"
                              id={loan.id}
                              label="Loan Summary PDF"
                              compact
                            />
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-cream-200 text-xs">
                          <div className="space-y-1">
                            <div className="text-slate-500">Current Balance</div>
                            <div className="text-xl font-bold text-slate-900 tabular-nums">
                              {formatMinorToUSD(loan.outstandingBalanceMinor)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Pledged Collateral Limit: {formatMinorToUSD(loan.collateralValueMinor)}
                            </div>
                          </div>

                          <div className="space-y-1 sm:border-l sm:border-cream-200 sm:pl-4">
                            <div className="text-slate-500">Last Statement Principal</div>
                            <div className="text-xl font-bold text-slate-900 tabular-nums">
                              {formatMinorToUSD(loan.principalAmountMinor)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Accrued Interest Due: {formatMinorToUSD(minDueMinor)} • Maturity:{' '}
                              {loan.maturityDate}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Clean Disclaimer Footer inside Summary (Image 3 wording) */}
          <div className="bg-white border border-cream-200 rounded-md p-4 text-[11px] text-slate-500 space-y-1">
            <p>
              ¹ Available balances reflect pending transactions and any simulated reserve holds.
            </p>
            <p>
              To view your current or past statements electronically, please go to the{' '}
              <Link to="/customer/statements" className="text-bank-blue font-semibold hover:underline">
                View Statements
              </Link>{' '}
              page.
            </p>
          </div>
        </div>

        {/* RIGHT COLUMN (4 cols): ACTIVITY CENTER 3×3 GRID, ALERTS, SECURITY & PLANNING TOOLS */}
        <div className="lg:col-span-4 space-y-5">
          {/* ACTIVITY CENTER 3×3 TILE GRID (Image 5) */}
          <div className="bg-cream-100/80 border border-cream-200 rounded-md p-3.5 space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Activity Center
              </h2>
              <span className="text-[10px] font-mono text-slate-500">Quick Actions</span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                {
                  label: 'Alerts',
                  icon: Bell,
                  badge: notifications.filter((n) => !n.read).length || null,
                  onClick: () => dispatch(setNotificationDrawerOpen(true)),
                },
                {
                  label: 'Pay Bills',
                  icon: Receipt,
                  onClick: () => setActiveToolModal('PAY_BILLS'),
                },
                {
                  label: 'Inbox',
                  icon: Mail,
                  badge: notifications.length || null,
                  onClick: () => dispatch(setNotificationDrawerOpen(true)),
                },
                {
                  label: 'Cards & Rewards',
                  icon: CreditCard,
                  onClick: () => navigate('/customer/cards'),
                },
                {
                  label: 'Spending & Budgeting',
                  icon: PieChart,
                  onClick: () => setActiveToolModal('BUDGET'),
                },
                {
                  label: 'Goals',
                  icon: Target,
                  onClick: () => setActiveToolModal('GOALS'),
                },
                {
                  label: 'Pending ACH',
                  icon: Clock,
                  onClick: () => navigate('/customer/payments'),
                },
                {
                  label: 'Direct Deposits',
                  icon: ArrowLeftRight,
                  onClick: () => navigate('/customer/history'),
                },
                {
                  label: 'Statements',
                  icon: FileText,
                  onClick: () => navigate('/customer/statements'),
                },
              ].map((tile) => {
                const Icon = tile.icon;
                return (
                  <button
                    key={tile.label}
                    type="button"
                    onClick={tile.onClick}
                    className="relative bg-white hover:bg-bank-blueSoft/60 border border-cream-200 hover:border-bank-blue/40 rounded p-3 flex flex-col items-center justify-center text-center gap-1.5 transition-colors min-h-[82px]"
                  >
                    {tile.badge && (
                      <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center">
                        {tile.badge}
                      </span>
                    )}
                    <Icon className="w-5 h-5 text-bank-blue" />
                    <span className="text-[11px] font-medium text-slate-700 leading-tight">
                      {tile.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* CREDIT HEALTH SCORE WIDGET (Image 1 & Image 5) */}
          <button
            type="button"
            onClick={() => setActiveToolModal('CREDIT_SCORE')}
            className="w-full bg-white hover:bg-cream-50 border border-cream-200 rounded-md p-4 flex items-center justify-between text-left transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-bank-blueSoft text-bank-blue flex items-center justify-center">
                <Gauge className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold text-bank-blue">
                  View your Credit Health Score &gt;
                </div>
                <div className="text-[11px] text-slate-500">
                  Simulated Institutional &amp; Account Rating: <strong>782 (Excellent)</strong>
                </div>
              </div>
            </div>
          </button>

          {/* SECURITY TOOLS CARD (Image 2 & Image 3 wording) */}
          <div className="bg-white border border-cream-200 rounded-md overflow-hidden">
            <div className="bg-cream-100/80 px-4 py-2.5 border-b border-cream-200 flex items-center gap-2 text-xs font-bold text-slate-800">
              <ShieldCheck className="w-4 h-4 text-bank-blue" />
              <span>Security Tools &amp; Related Links</span>
            </div>
            <div className="divide-y divide-cream-200 text-xs">
              <Link
                to="/customer/security"
                className="px-4 py-3 flex items-center justify-between text-slate-700 hover:bg-cream-50 hover:text-bank-blue"
              >
                <span>Visit the Security Center</span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </Link>
              <button
                type="button"
                onClick={() => setActiveToolModal('PASSWORD')}
                className="w-full px-4 py-3 flex items-center justify-between text-slate-700 hover:bg-cream-50 hover:text-bank-blue"
              >
                <span>Change Password &amp; Mobile Alerts</span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => setActiveToolModal('TRAVEL')}
                className="w-full px-4 py-3 flex items-center justify-between text-slate-700 hover:bg-cream-50 hover:text-bank-blue"
              >
                <span>Submit Travel Notification</span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
              <Link
                to="/customer/payments"
                className="px-4 py-3 flex items-center justify-between text-slate-700 hover:bg-cream-50 hover:text-bank-blue"
              >
                <span>Transfer Funds</span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </Link>
            </div>
          </div>

          {/* PLANNING & TOOLS CARD (Image 2 wording) */}
          <div className="bg-white border border-cream-200 rounded-md overflow-hidden">
            <div className="bg-cream-100/80 px-4 py-2.5 border-b border-cream-200 flex items-center gap-2 text-xs font-bold text-slate-800">
              <Calculator className="w-4 h-4 text-bank-blue" />
              <span>Planning &amp; Tools</span>
            </div>
            <div className="divide-y divide-cream-200 text-xs">
              <button
                type="button"
                onClick={() => setActiveToolModal('DTI')}
                className="w-full px-4 py-3 flex items-center justify-between text-slate-700 hover:bg-cream-50 hover:text-bank-blue"
              >
                <span>Calculate debt-to-income ratio</span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => setActiveToolModal('GOALS')}
                className="w-full px-4 py-3 flex items-center justify-between text-slate-700 hover:bg-cream-50 hover:text-bank-blue"
              >
                <span>Savings &amp; Liquidity Goals</span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* QUICK VIEW ACCOUNT MODAL */}
      <Modal
        open={Boolean(quickViewAccount)}
        onClose={() => setQuickViewAccount(null)}
        title={`Quick View — ${quickViewAccount?.accountTitle || ''}`}
        subtitle={`Account ${quickViewAccount?.accountNumber || ''} • ${quickViewAccount?.accountType || ''}`}
      >
        {quickViewAccount && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded bg-cream-50 border border-cream-200">
                <div className="text-slate-500">Available Balance</div>
                <div className="text-lg font-bold text-slate-900 font-mono mt-1">
                  {formatMinorToUSD(quickViewAccount.availableBalanceMinor)}
                </div>
              </div>
              <div className="p-3.5 rounded bg-cream-50 border border-cream-200">
                <div className="text-slate-500">Current Ledger Balance</div>
                <div className="text-lg font-bold text-slate-900 font-mono mt-1">
                  {formatMinorToUSD(quickViewAccount.balanceMinor)}
                </div>
              </div>
            </div>
            <div className="p-3.5 rounded border border-cream-200 space-y-1.5">
              <div>
                <strong>Account Number:</strong>{' '}
                <span className="font-mono">{quickViewAccount.accountNumber}</span>
              </div>
              <div>
                <strong>Routing Number:</strong>{' '}
                <span className="font-mono">{inst.demoRoutingId}</span>
              </div>
              <div>
                <strong>Status:</strong> <StatusBadge status={quickViewAccount.status} showDemoTag />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <PdfDownloadButton
                type="account-statement"
                id={quickViewAccount.id}
                label="Download Statement PDF"
              />
              <Link
                to={`/customer/history?accountId=${quickViewAccount.id}`}
                onClick={() => setQuickViewAccount(null)}
                className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
              >
                Open Full Account History &gt;
              </Link>
            </div>
          </div>
        )}
      </Modal>

      {/* PAY BILLS MODAL */}
      <Modal
        open={activeToolModal === 'PAY_BILLS'}
        onClose={() => setActiveToolModal(null)}
        title="Pay Bills (Simulated Double-Entry Payment)"
        subtitle="Settle bills directly from your available deposit balance"
      >
        <form onSubmit={handlePayBill} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Pay From Account</label>
            <select
              value={billForm.senderAccountId}
              onChange={(e) => setBillForm({ ...billForm, senderAccountId: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.accountTitle} ({a.accountNumber}) — {formatMinorToUSD(a.availableBalanceMinor)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Payee / Receiving Account</label>
            <select
              value={billForm.receiverAccountId}
              onChange={(e) => setBillForm({ ...billForm, receiverAccountId: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
            >
              {allAccounts
                .filter((a) => a.id !== billForm.senderAccountId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.institutionName} ({a.accountNumber})
                  </option>
                ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Bill Memo / Payee</label>
              <input
                required
                value={billForm.payeeLabel}
                onChange={(e) => setBillForm({ ...billForm, payeeLabel: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Amount (USD)</label>
              <input
                required
                type="number"
                min="1"
                step="0.01"
                value={billForm.amountDollars}
                onChange={(e) => setBillForm({ ...billForm, amountDollars: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActiveToolModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Submit Bill Payment
            </button>
          </div>
        </form>
      </Modal>

      {/* SPENDING & BUDGETING MODAL */}
      <Modal
        open={activeToolModal === 'BUDGET'}
        onClose={() => setActiveToolModal(null)}
        title="Spending & Cash Flow Overview"
        subtitle="Calculated dynamically from your settled double-entry transactions"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded bg-emerald-50 border border-emerald-200">
              <div className="text-emerald-800 font-semibold">Total Credits / Deposits</div>
              <div className="text-lg font-bold text-emerald-900 font-mono mt-1">
                {formatMinorToUSD(data?.metrics?.incomingVolumeMinor || 0)}
              </div>
              <div className="text-[11px] text-emerald-700">
                {data?.metrics?.incomingCount || 0} posted deposits
              </div>
            </div>
            <div className="p-4 rounded bg-cream-100 border border-cream-300">
              <div className="text-slate-700 font-semibold">Total Debits / Transfers Out</div>
              <div className="text-lg font-bold text-slate-900 font-mono mt-1">
                {formatMinorToUSD(data?.metrics?.outgoingVolumeMinor || 0)}
              </div>
              <div className="text-[11px] text-slate-600">
                {data?.metrics?.outgoingCount || 0} posted payments
              </div>
            </div>
          </div>
          <div className="p-3.5 rounded bg-cream-50 border border-cream-200">
            <div className="font-bold text-slate-800 mb-1">Recent Activity Summary</div>
            <p className="text-slate-600">
              Your net reserve position across {accounts.length} accounts is{' '}
              <strong>{formatMinorToUSD(data?.metrics?.totalReserveBalanceMinor || 0)}</strong>.
            </p>
          </div>
        </div>
      </Modal>

      {/* SAVINGS GOALS MODAL */}
      <Modal
        open={activeToolModal === 'GOALS'}
        onClose={() => setActiveToolModal(null)}
        title="Savings & Liquidity Goals"
        subtitle="Track progress toward your simulated reserve target"
      >
        <form onSubmit={handleSaveGoal} className="space-y-4 text-xs">
          <div className="p-4 rounded bg-cream-50 border border-cream-200 space-y-2">
            <div className="flex justify-between font-semibold text-slate-800">
              <span>Current Goal: {prefs.savingsGoalName}</span>
              <span className="font-mono">{formatMinorToUSD(prefs.savingsGoalTargetMinor)}</span>
            </div>
            <div className="w-full bg-cream-200 h-2.5 rounded-full overflow-hidden">
              <div
                className="bg-bank-blue h-full rounded-full"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      ((data?.metrics?.totalReserveBalanceMinor || 0) /
                        Math.max(1, prefs.savingsGoalTargetMinor || 1)) *
                        100
                    )
                  )}%`,
                }}
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Goal Name</label>
            <input
              required
              value={goalForm.name}
              onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Target Amount (USD)</label>
            <input
              required
              type="number"
              value={goalForm.targetDollars}
              onChange={(e) => setGoalForm({ ...goalForm, targetDollars: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveToolModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Close
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Save Goal
            </button>
          </div>
        </form>
      </Modal>

      {/* CREDIT HEALTH SCORE MODAL */}
      <Modal
        open={activeToolModal === 'CREDIT_SCORE'}
        onClose={() => setActiveToolModal(null)}
        title="Simulated Credit Health Score"
        subtitle="Score derived from your compliance and reserve standing"
      >
        <div className="space-y-4 text-xs">
          <div className="p-6 rounded-lg bg-cream-50 border border-cream-200 text-center space-y-2">
            <div className="text-[11px] font-mono uppercase text-slate-500">
              Simulated Credit Standing (Range 300 – 850)
            </div>
            <div className="text-4xl font-bold text-bank-blue tabular-nums">782</div>
            <div className="inline-block px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
              Excellent Standing
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded border border-cream-200">
              <div className="text-slate-500">Payment History</div>
              <div className="font-bold text-emerald-700 mt-1">100% On-Time</div>
            </div>
            <div className="p-3 rounded border border-cream-200">
              <div className="text-slate-500">Compliance Score</div>
              <div className="font-bold text-slate-900 mt-1">{inst.complianceScore || 96}/100</div>
            </div>
            <div className="p-3 rounded border border-cream-200">
              <div className="text-slate-500">Risk Rating</div>
              <div className="font-bold text-slate-900 mt-1">{inst.riskRating || 'LOW'}</div>
            </div>
          </div>
        </div>
      </Modal>

      {/* DEBT-TO-INCOME CALCULATOR MODAL */}
      <Modal
        open={activeToolModal === 'DTI'}
        onClose={() => setActiveToolModal(null)}
        title="Debt-to-Income (DTI) Ratio Calculator"
        subtitle="Interactive financial planning tool"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Total Monthly Debt Payments ($)
              </label>
              <input
                type="number"
                value={dtiInputs.monthlyDebt}
                onChange={(e) => setDtiInputs({ ...dtiInputs, monthlyDebt: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Gross Monthly Income ($)
              </label>
              <input
                type="number"
                value={dtiInputs.monthlyIncome}
                onChange={(e) => setDtiInputs({ ...dtiInputs, monthlyIncome: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div className="p-4 rounded bg-cream-50 border border-cream-200 flex items-center justify-between">
            <div>
              <div className="font-semibold text-slate-700">Estimated DTI Ratio</div>
              <div className="text-[11px] text-slate-500">
                {Number(dtiRatio) <= 36
                  ? 'Healthy range (36% or lower)'
                  : 'Elevated — consider lowering monthly obligations'}
              </div>
            </div>
            <div className="text-2xl font-bold text-bank-blue font-mono">{dtiRatio}%</div>
          </div>
        </div>
      </Modal>

      {/* SUBMIT TRAVEL NOTIFICATION MODAL */}
      <Modal
        open={activeToolModal === 'TRAVEL'}
        onClose={() => setActiveToolModal(null)}
        title="Submit Travel Notification"
        subtitle="Helps keep your simulated account access uninterrupted while traveling"
      >
        <form onSubmit={handleSubmitTravel} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Destination(s)</label>
            <input
              required
              value={travelForm.destination}
              onChange={(e) => setTravelForm({ ...travelForm, destination: e.target.value })}
              placeholder="e.g. London, UK / New York, NY"
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Departure Date</label>
              <input
                type="date"
                value={travelForm.startDate}
                onChange={(e) => setTravelForm({ ...travelForm, startDate: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Return Date</label>
              <input
                type="date"
                value={travelForm.endDate}
                onChange={(e) => setTravelForm({ ...travelForm, endDate: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveToolModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Submit Travel Notice
            </button>
          </div>
        </form>
      </Modal>

      {/* CHANGE PASSWORD MODAL */}
      <Modal
        open={activeToolModal === 'PASSWORD'}
        onClose={() => setActiveToolModal(null)}
        title="Update Account Password "
        subtitle="Help us keep your simulated account safe"
      >
        <form onSubmit={handlePasswordUpdate} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Current Password</label>
            <input
              required
              type="password"
              value={pwdForm.current}
              onChange={(e) => setPwdForm({ ...pwdForm, current: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">New Password</label>
            <input
              required
              type="password"
              value={pwdForm.nextPwd}
              onChange={(e) => setPwdForm({ ...pwdForm, nextPwd: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Confirm New Password</label>
            <input
              required
              type="password"
              value={pwdForm.confirmPwd}
              onChange={(e) => setPwdForm({ ...pwdForm, confirmPwd: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveToolModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Update Password
            </button>
          </div>
        </form>
      </Modal>

      {/* OPEN AN ACCOUNT MODAL */}
      <Modal
        open={activeToolModal === 'OPEN_ACCOUNT'}
        onClose={() => setActiveToolModal(null)}
        title="Open a New Simulated Account"
        subtitle="Submit an online application for a new Checking, Savings, or Settlement account"
      >
        <form onSubmit={handleOpenAccountRequest} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Account Category</label>
            <select
              value={openAccForm.requestedAccountType}
              onChange={(e) =>
                setOpenAccForm({ ...openAccForm, requestedAccountType: e.target.value })
              }
              className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
            >
              <option>Settlement Account</option>
              <option>Primary Reserve Account</option>
              <option>Special Purpose Account</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Account Nickname / Title</label>
            <input
              required
              value={openAccForm.requestedTitle}
              onChange={(e) => setOpenAccForm({ ...openAccForm, requestedTitle: e.target.value })}
              placeholder="e.g. Everyday Checking Account"
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Purpose</label>
            <textarea
              required
              rows={3}
              value={openAccForm.purposeJustification}
              onChange={(e) =>
                setOpenAccForm({ ...openAccForm, purposeJustification: e.target.value })
              }
              placeholder="Describe how you plan to use this simulated account..."
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveToolModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Submit Application
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ============================================================================
// 2. ACCOUNT HISTORY & ACTION TOOLBAR PAGE (INSPIRED BY IMAGE 4)
// ============================================================================
export function CustomerAccountHistoryPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { data, services, reload } = useCustomerPortalData();
  const accounts = data?.accounts || [];
  const inst = data?.institution || {};

  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [ledgerEntries, setLedgerEntries] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState('DATE_NEWEST');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const [activeActionModal, setActiveActionModal] = useState(null); // DETAILS | DISPUTE | STOP_PAYMENT | CONTROLS | BENEFICIARY
  const [disputeForm, setDisputeForm] = useState({
    transactionRef: '',
    amountDollars: '',
    reason: 'Unauthorized or Unrecognized Entry ',
    details: '',
  });
  const [stopForm, setStopForm] = useState({
    payeeName: '',
    checkOrReference: '',
    amountDollars: '',
    reason: 'Cancel pending or recurring payment',
  });
  const [benForm, setBenForm] = useState({
    fullName: '',
    title: 'Joint Account Owner / Beneficiary',
    email: '',
    authorizationLevel: 'VIEW_ONLY',
  });

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) || accounts[0] || null,
    [accounts, selectedAccountId]
  );

  useEffect(() => {
    if (accounts.length > 0 && !selectedAccountId) {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('accountId');
      setSelectedAccountId(
        fromUrl && accounts.some((a) => a.id === fromUrl) ? fromUrl : accounts[0].id
      );
    }
  }, [accounts, selectedAccountId]);

  useEffect(() => {
    if (!selectedAccount) return;
    apiClient
      .get(`/accounts/${selectedAccount.id}/ledger`)
      .then((res) => setLedgerEntries(res.data.ledgerEntries || []))
      .catch(() => setLedgerEntries([]));
  }, [selectedAccount?.id, data]);

  const filteredEntries = useMemo(() => {
    let list = [...ledgerEntries];
    if (typeFilter === 'CREDIT') list = list.filter((e) => e.direction === 'CREDIT');
    if (typeFilter === 'DEBIT') list = list.filter((e) => e.direction === 'DEBIT');
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      list = list.filter(
        (e) =>
          (e.narrative || '').toLowerCase().includes(q) ||
          (e.referenceNumber || '').toLowerCase().includes(q) ||
          (e.journalNumber || '').toLowerCase().includes(q)
      );
    }
    if (sortBy === 'DATE_OLDEST') {
      list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    } else if (sortBy === 'AMOUNT_HIGH') {
      list.sort((a, b) => Number(b.amountMinor || 0) - Number(a.amountMinor || 0));
    } else {
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }
    return list;
  }, [ledgerEntries, typeFilter, searchTerm, sortBy]);

  async function handleSubmitDispute(e) {
    e.preventDefault();
    try {
      await apiClient.post('/customer/disputes', {
        transactionRef: disputeForm.transactionRef,
        amountMinor: dollarsToMinor(disputeForm.amountDollars),
        reason: disputeForm.reason,
        details: disputeForm.details,
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'Transaction Dispute Filed',
          message: 'Your simulated dispute has been logged for review.',
        })
      );
      setActiveActionModal(null);
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Failed to submit dispute.' }));
    }
  }

  async function handleSubmitStopPayment(e) {
    e.preventDefault();
    try {
      await apiClient.post('/customer/stop-payments', {
        accountNumber: selectedAccount?.accountNumber,
        payeeName: stopForm.payeeName,
        checkOrReference: stopForm.checkOrReference,
        amountMinor: dollarsToMinor(stopForm.amountDollars),
        reason: stopForm.reason,
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'Stop Payment Order Active',
          message: `Stop payment recorded on ${selectedAccount?.accountNumber}.`,
        })
      );
      setActiveActionModal(null);
      reload();
    } catch (err) {
      dispatch(
        showToast({ type: 'error', title: 'Error', message: 'Failed to create stop payment.' })
      );
    }
  }

  async function handleToggleCardFreeze() {
    try {
      const next = !services.preferences?.cardFrozenDemo;
      await apiClient.patch('/customer/preferences', { cardFrozenDemo: next });
      dispatch(
        showToast({
          type: 'info',
          title: next ? 'Account Card Locked ' : 'Account Card Unlocked',
          message: 'Card & debit control status updated.',
        })
      );
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Unable to update controls.' }));
    }
  }

  async function handleAddBeneficiary(e) {
    e.preventDefault();
    try {
      await apiClient.post(`/institutions/${inst.id}/representatives`, benForm);
      dispatch(
        showToast({
          type: 'success',
          title: 'Owner / Beneficiary Added',
          message: `${benForm.fullName} added to your account record.`,
        })
      );
      setActiveActionModal(null);
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Unable to add beneficiary.' }));
    }
  }

  return (
    <div className="space-y-5">
      {/* Account History Header Panel (Image 4 layout & wording) */}
      <div className="bg-white border border-cream-200 rounded-md p-5 space-y-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 pb-3">
          <h1 className="text-xl font-bold text-slate-900">Account History</h1>
          <SimulatedBadge />
        </div>

        {/* Account Selector + Available / Current Prominent Readout */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-5 space-y-2.5">
            <div className="text-base font-bold text-slate-900 uppercase tracking-tight">
              {selectedAccount
                ? `${selectedAccount.accountTitle} ***${selectedAccount.accountNumber.slice(-4)}`
                : 'Select Account'}
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <select
                value={selectedAccount?.id || ''}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="border border-cream-300 bg-cream-50 rounded px-3 py-1.5 text-xs font-semibold text-slate-800 max-w-full min-w-0 truncate"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    Switch Account: {a.accountTitle} (...{a.accountNumber.slice(-4)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setActiveActionModal('DETAILS')}
                className="px-3.5 py-1.5 rounded bg-bank-blue hover:bg-bank-blueDark text-white text-xs font-semibold"
              >
                Account Details
              </button>
            </div>
          </div>

          <div className="md:col-span-3 md:border-l md:border-cream-200 md:pl-5">
            <div className="text-xs text-slate-500 font-medium">Available</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
              {formatMinorToUSD(selectedAccount?.availableBalanceMinor || 0)}
            </div>
          </div>

          <div className="md:col-span-4 md:border-l md:border-cream-200 md:pl-5">
            <div className="text-xs text-slate-500 font-medium">Current</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
              {formatMinorToUSD(selectedAccount?.balanceMinor || 0)}
            </div>
          </div>
        </div>

        {/* Action Button Toolbar (Image 4 wording) */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-cream-200">
          <button
            type="button"
            onClick={() => navigate('/customer/payments')}
            className="px-3.5 py-1.5 rounded border border-cream-300 bg-cream-50 hover:bg-bank-blueSoft hover:border-bank-blue/40 text-xs font-semibold text-slate-700"
          >
            Move Money
          </button>
          <button
            type="button"
            onClick={() => setActiveActionModal('DISPUTE')}
            className="px-3.5 py-1.5 rounded border border-cream-300 bg-cream-50 hover:bg-bank-blueSoft hover:border-bank-blue/40 text-xs font-semibold text-slate-700"
          >
            Dispute
          </button>
          <button
            type="button"
            onClick={() => setActiveActionModal('CONTROLS')}
            className="px-3.5 py-1.5 rounded border border-cream-300 bg-cream-50 hover:bg-bank-blueSoft hover:border-bank-blue/40 text-xs font-semibold text-slate-700"
          >
            Card Controls
          </button>
          <button
            type="button"
            onClick={() => setActiveActionModal('STOP_PAYMENT')}
            className="px-3.5 py-1.5 rounded border border-cream-300 bg-cream-50 hover:bg-bank-blueSoft hover:border-bank-blue/40 text-xs font-semibold text-slate-700"
          >
            Stop Payment
          </button>
          <button
            type="button"
            onClick={() => setActiveActionModal('BENEFICIARY')}
            className="px-3.5 py-1.5 rounded border border-cream-300 bg-cream-50 hover:bg-bank-blueSoft hover:border-bank-blue/40 text-xs font-semibold text-slate-700"
          >
            Add Owner / Beneficiary
          </button>
          {selectedAccount && (
            <div className="ml-auto">
              <PdfDownloadButton
                type="account-statement"
                id={selectedAccount.id}
                label="Download Statement PDF"
                compact
              />
            </div>
          )}
        </div>

        {/* Search, Sort By, and Filters Bar (Image 4 wording) */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search deposit, wire, ACH, or reference..."
              className="w-full border border-cream-300 rounded pl-9 pr-3 py-2 text-xs bg-white"
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="border border-cream-300 rounded px-2.5 py-2 bg-white font-semibold text-slate-800"
            >
              <option value="DATE_NEWEST">DATE (Newest)</option>
              <option value="DATE_OLDEST">DATE (Oldest)</option>
              <option value="AMOUNT_HIGH">AMOUNT (Highest)</option>
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="border border-cream-300 rounded px-2.5 py-2 bg-white font-semibold text-slate-800"
            >
              <option value="ALL">All Transaction Types</option>
              <option value="CREDIT">Deposits / Credits Only</option>
              <option value="DEBIT">Withdrawals / Debits Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* Posted Transactions Table */}
      <div className="bg-white border border-cream-200 rounded-md overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="bg-cream-50 px-5 py-3 border-b border-cream-200 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-800">
            Posted Transactions ({filteredEntries.length} items)
          </span>
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                `account-history-${selectedAccount?.accountNumber || 'export'}`,
                ['Date', 'Reference', 'Direction', 'Description', 'Amount', 'Balance'],
                filteredEntries.map((e) => [
                  (e.createdAt || '').slice(0, 10),
                  e.referenceNumber,
                  e.direction,
                  e.narrative,
                  formatMinorToUSD(e.amountMinor),
                  formatMinorToUSD(e.balanceAfterMinor),
                ])
              )
            }
            className="text-bank-blue font-semibold hover:underline"
          >
            Export CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-cream-100/60 text-slate-600 uppercase font-semibold border-b border-cream-200">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5">Reference</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5 text-right">Balance</th>
                <th className="px-4 py-2.5 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-200">
              {filteredEntries.map((entry) => (
                <tr key={entry.id} className="hover:bg-cream-50/80">
                  <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                    {dayjs(entry.createdAt).format('MMM D, YYYY')}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{entry.narrative}</div>
                    <div className="text-[11px] text-slate-500">
                      Posted • {entry.direction === 'CREDIT' ? 'Electronic Deposit / Credit' : 'Electronic Debit / Transfer'}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                    {entry.referenceNumber}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono font-bold tabular-nums ${
                      entry.direction === 'CREDIT' ? 'text-emerald-700' : 'text-slate-900'
                    }`}
                  >
                    {entry.direction === 'CREDIT' ? '+' : '-'}
                    {formatMinorToUSD(entry.amountMinor)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                    {formatMinorToUSD(entry.balanceAfterMinor)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <PdfDownloadButton
                      type="transaction-receipt"
                      id={entry.transactionId || entry.id}
                      label="Receipt"
                      compact
                    />
                  </td>
                </tr>
              ))}
              {filteredEntries.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No posted transactions match your current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ACCOUNT DETAILS MODAL */}
      <Modal
        open={activeActionModal === 'DETAILS'}
        onClose={() => setActiveActionModal(null)}
        title="Account Details"
        subtitle={selectedAccount?.accountTitle}
      >
        {selectedAccount && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-cream-50 p-4 rounded border border-cream-200">
              <div>
                <div className="text-slate-500">Account Number</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5">
                  {selectedAccount.accountNumber}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Routing Number</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5">
                  {inst.demoRoutingId}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Account Category</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {selectedAccount.accountType}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Opened Date</div>
                <div className="font-mono text-slate-900 mt-0.5">
                  {(selectedAccount.openedAt || '').slice(0, 10)}
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <PdfDownloadButton
                type="account-confirmation"
                id={selectedAccount.id}
                label="Download Account Confirmation PDF"
              />
            </div>
          </div>
        )}
      </Modal>

      {/* DISPUTE MODAL */}
      <Modal
        open={activeActionModal === 'DISPUTE'}
        onClose={() => setActiveActionModal(null)}
        title="File a Transaction Dispute "
        subtitle="Disputes are saved to your customer service & security record"
      >
        <form onSubmit={handleSubmitDispute} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Transaction Reference #
              </label>
              <input
                required
                value={disputeForm.transactionRef}
                onChange={(e) =>
                  setDisputeForm({ ...disputeForm, transactionRef: e.target.value })
                }
                placeholder="e.g. CR-TXN-20261127-..."
                className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Disputed Amount ($)</label>
              <input
                required
                type="number"
                step="0.01"
                value={disputeForm.amountDollars}
                onChange={(e) =>
                  setDisputeForm({ ...disputeForm, amountDollars: e.target.value })
                }
                className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Reason</label>
            <select
              value={disputeForm.reason}
              onChange={(e) => setDisputeForm({ ...disputeForm, reason: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
            >
              <option>Unauthorized or Unrecognized Entry </option>
              <option>Duplicate Posting / Incorrect Amount</option>
              <option>Counterparty Settlement Discrepancy</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Additional Details</label>
            <textarea
              required
              rows={3}
              value={disputeForm.details}
              onChange={(e) => setDisputeForm({ ...disputeForm, details: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveActionModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Submit Dispute
            </button>
          </div>
        </form>
      </Modal>

      {/* STOP PAYMENT MODAL */}
      <Modal
        open={activeActionModal === 'STOP_PAYMENT'}
        onClose={() => setActiveActionModal(null)}
        title="Place a Stop Payment Order "
        subtitle={`Account: ${selectedAccount?.accountNumber || ''}`}
      >
        <form onSubmit={handleSubmitStopPayment} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Payee Name</label>
              <input
                required
                value={stopForm.payeeName}
                onChange={(e) => setStopForm({ ...stopForm, payeeName: e.target.value })}
                placeholder="e.g. Harborview Utility Corp"
                className="w-full border border-cream-300 rounded px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Check / Reference Number
              </label>
              <input
                required
                value={stopForm.checkOrReference}
                onChange={(e) => setStopForm({ ...stopForm, checkOrReference: e.target.value })}
                placeholder="e.g. CHK-1042"
                className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Amount (USD)</label>
            <input
              required
              type="number"
              step="0.01"
              value={stopForm.amountDollars}
              onChange={(e) => setStopForm({ ...stopForm, amountDollars: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveActionModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Confirm Stop Payment
            </button>
          </div>
        </form>
      </Modal>

      {/* CARD / ACCOUNT CONTROLS MODAL */}
      <Modal
        open={activeActionModal === 'CONTROLS'}
        onClose={() => setActiveActionModal(null)}
        title="Card & Account Controls "
        subtitle="Temporarily lock or unlock debit/card access on your simulated account"
      >
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded bg-cream-50 border border-cream-200 flex items-center justify-between">
            <div>
              <div className="font-bold text-slate-900">
                Simulated Debit / Access Card Lock
              </div>
              <div className="text-slate-500 mt-0.5">
                Current Status:{' '}
                <strong>
                  {services.preferences?.cardFrozenDemo ? 'LOCKED (Frozen)' : 'ACTIVE (Unlocked)'}
                </strong>
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleCardFreeze}
              className={`px-4 py-2 rounded font-semibold text-white ${
                services.preferences?.cardFrozenDemo
                  ? 'bg-emerald-700 hover:bg-emerald-600'
                  : 'bg-red-700 hover:bg-red-600'
              }`}
            >
              {services.preferences?.cardFrozenDemo ? 'Unlock Card' : 'Lock Card Now'}
            </button>
          </div>
        </div>
      </Modal>

      {/* ADD OWNER / BENEFICIARY MODAL */}
      <Modal
        open={activeActionModal === 'BENEFICIARY'}
        onClose={() => setActiveActionModal(null)}
        title="Add Owner / Beneficiary"
        subtitle="Register an authorized co-owner or beneficiary on your simulated account"
      >
        <form onSubmit={handleAddBeneficiary} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Full Legal Name</label>
            <input
              required
              value={benForm.fullName}
              onChange={(e) => setBenForm({ ...benForm, fullName: e.target.value })}
              placeholder="e.g. Clara Mercer"
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Email</label>
            <input
              required
              type="email"
              value={benForm.email}
              onChange={(e) => setBenForm({ ...benForm, email: e.target.value })}
              placeholder="clara@meridianbank.com"
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveActionModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Save Owner / Beneficiary
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ============================================================================
// 3. CUSTOMER SECURITY CENTER PAGE
// ============================================================================
export function CustomerSecurityCenterPage() {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const { services, reload } = useCustomerPortalData();
  const prefs = services.preferences || {};
  const [phoneInput, setPhoneInput] = useState(prefs.mobilePhone || '');

  useEffect(() => {
    if (prefs.mobilePhone) setPhoneInput(prefs.mobilePhone);
  }, [prefs.mobilePhone]);

  async function handleUpdatePhone(e) {
    e.preventDefault();
    try {
      await apiClient.patch('/customer/preferences', { mobilePhone: phoneInput });
      dispatch(
        showToast({
          type: 'success',
          title: 'Mobile Number Updated',
          message: 'Your simulated 2FA & alert mobile number has been saved.',
        })
      );
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Failed to update phone.' }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-cream-200 rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Security Center</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage your simulated online security controls, mobile alerts, travel notifications,
            disputes, and stop payments
          </p>
        </div>
        <SimulatedBadge />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-cream-200 rounded-md p-5 space-y-4 text-xs">
          <h2 className="text-sm font-bold text-slate-900 border-b border-cream-200 pb-2">
            Account Security &amp; Mobile Alerts
          </h2>
          <form onSubmit={handleUpdatePhone} className="space-y-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Verified Mobile Number
              </label>
              <input
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Save Mobile Number
            </button>
          </form>

          <div className="pt-3 border-t border-cream-200 space-y-1.5 text-slate-600">
            <div>
              <strong>Login Email:</strong> <span className="font-mono">{user?.email}</span>
            </div>
            <div>
              <strong>Multi-Factor Status:</strong>{' '}
              <StatusBadge status="Active" />
            </div>
            <div>
              <strong>eStatements:</strong>{' '}
              <StatusBadge status={prefs.eStatementsEnrolled ? 'Enrolled' : 'Pending'} />
            </div>
            <div>
              <strong>Card Lock Status:</strong>{' '}
              <StatusBadge status={prefs.cardFrozenDemo ? 'Frozen' : 'Active'} />
            </div>
          </div>
        </div>

        <div className="bg-white border border-cream-200 rounded-md p-5 space-y-4 text-xs">
          <h2 className="text-sm font-bold text-slate-900 border-b border-cream-200 pb-2">
            Active Travel Notices, Disputes &amp; Stop Payments
          </h2>
          <div className="space-y-2.5 max-h-72 overflow-y-auto">
            {[
              ...(services.travelNotices || []),
              ...(services.disputes || []),
              ...(services.stopPayments || []),
            ].map((item) => (
              <div
                key={item.id}
                className="p-3 rounded bg-cream-50 border border-cream-200 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-mono font-bold text-bank-blue">{item.ticketNumber}</div>
                  <div className="font-semibold text-slate-900">{item.subject}</div>
                  <div className="text-slate-500">{item.message}</div>
                </div>
                <StatusBadge status={item.status} />
              </div>
            ))}
            {(services.travelNotices || []).length +
              (services.disputes || []).length +
              (services.stopPayments || []).length ===
              0 && (
              <div className="text-slate-500 py-4 text-center">
                No disputes, stop payments, or travel notices currently on file.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. CUSTOMER RESERVE ACCOUNTS & IMMUTABLE LEDGER PAGE
// ============================================================================
export function InstitutionAccountsPage() {
  const dispatch = useDispatch();
  const { data, reload } = useCustomerPortalData();
  const accounts = data?.accounts || [];
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [ledgerEntries, setLedgerEntries] = useState([]);
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [appForm, setAppForm] = useState({
    requestedAccountType: 'Settlement Account',
    requestedTitle: '',
    purposeJustification: '',
  });

  async function inspectAccountLedger(acc) {
    setSelectedAccount(acc);
    try {
      const res = await apiClient.get(`/accounts/${acc.id}/ledger`);
      setLedgerEntries(res.data.ledgerEntries || []);
    } catch (err) {
      setLedgerEntries([]);
    }
  }

  useEffect(() => {
    if (accounts.length > 0 && !selectedAccount) {
      inspectAccountLedger(accounts[0]);
    }
  }, [accounts]);

  async function handleApplicationSubmit(e) {
    e.preventDefault();
    try {
      await apiClient.post('/accounts/applications', {
        institutionId: data?.institution?.id,
        ...appForm,
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'Account Application Submitted',
          message: 'Your simulated account request was sent for Admin review.',
        })
      );
      setAppModalOpen(false);
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Submission Failed',
          message: err.response?.data?.message || 'Unable to submit application.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-cream-200 rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Account Details &amp; Double-Entry Ledger Explorer
          </h1>
          <p className="text-xs text-slate-500">
            Inspect immutable Debit/Credit ledger postings and download watermarked statements
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SimulatedBadge />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {accounts.map((acc) => (
          <div
            key={acc.id}
            onClick={() => inspectAccountLedger(acc)}
            className={`cursor-pointer rounded-md border p-5 bg-white transition-all ${
              selectedAccount?.id === acc.id
                ? 'border-bank-blue ring-2 ring-bank-blue/15'
                : 'border-cream-200 hover:border-cream-300'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-xs font-bold text-bank-blue">{acc.accountNumber}</span>
              <StatusBadge status={acc.status} showDemoTag />
            </div>
            <div className="text-sm font-bold text-slate-900">{acc.accountTitle}</div>
            <div className="text-xs text-slate-500 mb-3">{acc.accountType}</div>
            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-cream-200">
              <div>
                <div className="text-[10px] font-mono uppercase text-slate-400">Balance</div>
                <div className="text-base font-bold text-slate-900 font-mono tabular-nums">
                  {formatMinorToUSD(acc.balanceMinor)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase text-slate-400">Available</div>
                <div className="text-base font-bold text-emerald-700 font-mono tabular-nums">
                  {formatMinorToUSD(acc.availableBalanceMinor)}
                </div>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-cream-200 flex items-center justify-between">
              <PdfDownloadButton
                type="account-confirmation"
                id={acc.id}
                label="Confirmation PDF"
                compact
              />
              <PdfDownloadButton
                type="account-statement"
                id={acc.id}
                label="Statement PDF"
                compact
              />
            </div>
          </div>
        ))}
      </div>

      {selectedAccount && (
        <div className="bg-white border border-cream-200 rounded-md p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Ledger History — {selectedAccount.accountNumber} ({selectedAccount.accountTitle})
              </h3>
              <p className="text-xs text-slate-500">
                Showing {ledgerEntries.length} posted ledger entries
              </p>
            </div>
            <SimulatedBadge />
          </div>

          <div className="overflow-x-auto border border-cream-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-cream-50 text-slate-700 uppercase font-semibold border-b border-cream-200">
                <tr>
                  <th className="px-3 py-2.5">Date (UTC)</th>
                  <th className="px-3 py-2.5">Journal #</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Description</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {ledgerEntries.map((l) => (
                  <tr key={l.id} className="hover:bg-cream-50/70">
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {(l.createdAt || '').slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                      {l.journalNumber}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={l.direction} />
                    </td>
                    <td className="px-3 py-2 text-slate-600 max-w-md truncate">{l.narrative}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                      {l.direction === 'CREDIT' ? '+' : '-'}
                      {formatMinorToUSD(l.amountMinor)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatMinorToUSD(l.balanceAfterMinor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={appModalOpen}
        onClose={() => setAppModalOpen(false)}
        title="Open an Additional Simulated Account"
      >
        <form onSubmit={handleApplicationSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Account Type</label>
            <select
              value={appForm.requestedAccountType}
              onChange={(e) => setAppForm({ ...appForm, requestedAccountType: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
            >
              <option>Settlement Account</option>
              <option>Special Purpose Account</option>
              <option>Primary Reserve Account</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Account Title</label>
            <input
              required
              value={appForm.requestedTitle}
              onChange={(e) => setAppForm({ ...appForm, requestedTitle: e.target.value })}
              placeholder="e.g. Everyday Checking Account"
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Purpose</label>
            <textarea
              required
              rows={3}
              value={appForm.purposeJustification}
              onChange={(e) => setAppForm({ ...appForm, purposeJustification: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAppModalOpen(false)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Submit Application
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ============================================================================
// 5. MOVE MONEY & PAY (FEDWIRE & FEDACH SIMULATOR)
// ============================================================================
export function InstitutionPaymentsPage() {
  const dispatch = useDispatch();
  const { data, allAccounts, reload } = useCustomerPortalData();
  const myAccounts = data?.accounts || [];
  const fedwires = data?.fedwireTransfers || [];
  const achBatches = data?.achBatches || [];

  const [activeTab, setActiveTab] = useState('FEDWIRE');
  const [wireForm, setWireForm] = useState({
    senderAccountId: '',
    receiverAccountId: '',
    amountDollars: '125000',
    paymentReference: 'TRF-2026',
    description: 'Simulated Online Wire / Funds Transfer',
  });

  const [achForm, setAchForm] = useState({
    originatingAccountId: '',
    receivingAccountId: '',
    batchType: 'ACH_CREDIT',
    secCode: 'CCD',
    effectiveDate: dayjs().add(1, 'day').format('YYYY-MM-DD'),
    processingWindow: 'WINDOW_2_1300',
    counterpartyName: 'Simulated Direct Deposit / ACH Batch',
    amountDollars: '45000',
  });

  useEffect(() => {
    if (myAccounts.length > 0 && !wireForm.senderAccountId) {
      const otherAcc = allAccounts.find((a) => a.institutionId !== myAccounts[0].institutionId);
      setWireForm((prev) => ({
        ...prev,
        senderAccountId: myAccounts[0].id,
        receiverAccountId: otherAcc ? otherAcc.id : '',
      }));
      setAchForm((prev) => ({
        ...prev,
        originatingAccountId: myAccounts[0].id,
        receivingAccountId: otherAcc ? otherAcc.id : '',
      }));
    }
  }, [myAccounts, allAccounts]);

  async function handleInitiateWire(e) {
    e.preventDefault();
    try {
      const amountMinor = dollarsToMinor(wireForm.amountDollars);
      const res = await apiClient.post('/payments/fedwire', {
        senderAccountId: wireForm.senderAccountId,
        receiverAccountId: wireForm.receiverAccountId,
        amountMinor,
        paymentReference: wireForm.paymentReference,
        description: wireForm.description,
        immediateSettlement: true,
      });
      dispatch(
        showToast({
          type: 'success',
          title: `Transfer ${res.data.wire.imadReference} (${res.data.wire.status})`,
          message: `Processed ${formatMinorToUSD(amountMinor)} via Double-Entry Engine.`,
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Transfer Rejected',
          message: err.response?.data?.message || 'Unable to execute simulated transfer.',
        })
      );
    }
  }

  async function handleSubmitAchBatch(e) {
    e.preventDefault();
    try {
      const amountMinor = dollarsToMinor(achForm.amountDollars);
      const res = await apiClient.post('/payments/ach/batches', {
        originatingAccountId: achForm.originatingAccountId,
        receivingAccountId: achForm.receivingAccountId,
        batchType: achForm.batchType,
        secCode: achForm.secCode,
        effectiveDate: achForm.effectiveDate,
        processingWindow: achForm.processingWindow,
        entries: [
          {
            individualName: `${achForm.counterpartyName} — Entry 1`,
            companyIdentification: 'SIM-ACH-01',
            amountMinor: Math.round(amountMinor * 0.6),
          },
          {
            individualName: `${achForm.counterpartyName} — Entry 2`,
            companyIdentification: 'SIM-ACH-02',
            amountMinor: amountMinor - Math.round(amountMinor * 0.6),
          },
        ],
      });
      dispatch(
        showToast({
          type: 'success',
          title: `ACH Batch ${res.data.batch.batchNumber} Settled`,
          message: `Cleared entries totaling ${formatMinorToUSD(amountMinor)}.`,
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'ACH Submission Error',
          message: err.response?.data?.message || 'Unable to submit ACH batch.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-cream-200 rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Move Money — Transfers, Wires &amp; Pending ACH
          </h1>
          <p className="text-xs text-slate-500">
            Send real-time wire transfers (Fedwire) or originate ACH batches (FedACH
            )
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('FEDWIRE')}
            className={`px-3.5 py-1.5 rounded text-xs font-semibold ${
              activeTab === 'FEDWIRE'
                ? 'bg-bank-blue text-white'
                : 'bg-cream-100 text-slate-700 hover:bg-cream-200'
            }`}
          >
            Transfer Funds / Wire (RTGS)
          </button>
          <button
            onClick={() => setActiveTab('FEDACH')}
            className={`px-3.5 py-1.5 rounded text-xs font-semibold ${
              activeTab === 'FEDACH'
                ? 'bg-bank-blue text-white'
                : 'bg-cream-100 text-slate-700 hover:bg-cream-200'
            }`}
          >
            ACH &amp; Direct Deposit Batches
          </button>
        </div>
      </div>

      {activeTab === 'FEDWIRE' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Send Money / Wire Transfer</h3>
              <SimulatedBadge />
            </div>

            <form onSubmit={handleInitiateWire} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">From Account</label>
                <select
                  value={wireForm.senderAccountId}
                  onChange={(e) => setWireForm({ ...wireForm, senderAccountId: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                >
                  {myAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountTitle} (...{a.accountNumber.slice(-4)}) — Avail:{' '}
                      {formatMinorToUSD(a.availableBalanceMinor)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">To Account</label>
                <select
                  value={wireForm.receiverAccountId}
                  onChange={(e) => setWireForm({ ...wireForm, receiverAccountId: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                >
                  {allAccounts
                    .filter((a) => a.id !== wireForm.senderAccountId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.institutionName} ({a.accountNumber})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount (USD)</label>
                  <input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    value={wireForm.amountDollars}
                    onChange={(e) => setWireForm({ ...wireForm, amountDollars: e.target.value })}
                    className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Reference</label>
                  <input
                    required
                    value={wireForm.paymentReference}
                    onChange={(e) =>
                      setWireForm({ ...wireForm, paymentReference: e.target.value })
                    }
                    className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Memo / Description</label>
                <input
                  required
                  value={wireForm.description}
                  onChange={(e) => setWireForm({ ...wireForm, description: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2"
                />
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 bg-bank-blue hover:bg-bank-blueDark text-white font-semibold py-2.5 rounded"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit Transfer Now</span>
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Recent Transfers &amp; Wires</h3>
              <SimulatedBadge />
            </div>
            <div className="overflow-x-auto border border-cream-200 rounded">
              <table className="w-full text-xs text-left">
                <thead className="bg-cream-50 text-slate-700 uppercase font-semibold border-b border-cream-200">
                  <tr>
                    <th className="px-3 py-2">Reference</th>
                    <th className="px-3 py-2">From → To</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-200">
                  {fedwires.slice(0, 15).map((w) => (
                    <tr key={w.id} className="hover:bg-cream-50/70">
                      <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                        {w.imadReference}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">{w.senderInstitutionName}</div>
                        <div className="text-[11px] text-slate-500">
                          → {w.receiverInstitutionName}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                        {formatMinorToUSD(w.amountMinor)}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge status={w.status} />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <PdfDownloadButton
                          type="transaction-receipt"
                          id={w.transactionId || w.id}
                          label="Receipt"
                          compact
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Originate ACH / Direct Deposit</h3>
              <SimulatedBadge />
            </div>

            <form onSubmit={handleSubmitAchBatch} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Originating Account</label>
                <select
                  value={achForm.originatingAccountId}
                  onChange={(e) =>
                    setAchForm({ ...achForm, originatingAccountId: e.target.value })
                  }
                  className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                >
                  {myAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountNumber} — {a.accountTitle}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Receiving Account</label>
                <select
                  value={achForm.receivingAccountId}
                  onChange={(e) => setAchForm({ ...achForm, receivingAccountId: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                >
                  {allAccounts
                    .filter((a) => a.id !== achForm.originatingAccountId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.institutionName} ({a.accountNumber})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Batch Type</label>
                  <select
                    value={achForm.batchType}
                    onChange={(e) => setAchForm({ ...achForm, batchType: e.target.value })}
                    className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                  >
                    <option value="ACH_CREDIT">ACH Credit</option>
                    <option value="ACH_DEBIT">ACH Debit</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount (USD)</label>
                  <input
                    required
                    type="number"
                    min="10"
                    value={achForm.amountDollars}
                    onChange={(e) => setAchForm({ ...achForm, amountDollars: e.target.value })}
                    className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full bg-bank-blue hover:bg-bank-blueDark text-white font-semibold py-2.5 rounded"
              >
                Submit &amp; Settle ACH Batch
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">ACH &amp; Pending Clearing Batches</h3>
            <div className="overflow-x-auto border border-cream-200 rounded">
              <table className="w-full text-xs text-left">
                <thead className="bg-cream-50 text-slate-700 uppercase font-semibold border-b border-cream-200">
                  <tr>
                    <th className="px-3 py-2">Batch Number</th>
                    <th className="px-3 py-2">Type / Window</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-200">
                  {achBatches.map((b) => (
                    <tr key={b.id} className="hover:bg-cream-50/70">
                      <td className="px-3 py-2 font-mono font-bold text-slate-900">
                        {b.batchNumber}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px]">
                        {b.batchType} • {b.processingWindow}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                        {formatMinorToUSD(b.totalAmountMinor)}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge status={b.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 6. BORROW MONEY (DISCOUNT WINDOW & PERSONAL/INSTITUTIONAL LENDING)
// ============================================================================
export function InstitutionDiscountWindowPage() {
  const dispatch = useDispatch();
  const { data, reload } = useCustomerPortalData();
  const accounts = data?.accounts || [];
  const requests = data?.discountWindowRequests || [];
  const loans = data?.discountWindowLoans || [];

  const [form, setForm] = useState({
    reserveAccountId: '',
    facilityType: 'PRIMARY_CREDIT',
    amountDollars: '1000000',
    durationDays: 14,
    collateralType: 'US_TREASURY_SECURITIES_SIM',
    collateralDollars: '1200000',
  });

  useEffect(() => {
    if (accounts.length > 0 && !form.reserveAccountId) {
      setForm((prev) => ({ ...prev, reserveAccountId: accounts[0].id }));
    }
  }, [accounts]);

  async function handleRequestSubmit(e) {
    e.preventDefault();
    try {
      await apiClient.post('/discount-window/requests', {
        reserveAccountId: form.reserveAccountId,
        facilityType: form.facilityType,
        requestedAmountMinor: dollarsToMinor(form.amountDollars),
        durationDays: Number(form.durationDays),
        collateralType: form.collateralType,
        collateralPledgedValueMinor: dollarsToMinor(form.collateralDollars),
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'Loan Request Submitted',
          message: 'Your simulated loan request has been submitted for Admin approval.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Request Failed',
          message: err.response?.data?.message || 'Unable to submit loan application.',
        })
      );
    }
  }

  async function handleRepayLoan(loanId) {
    try {
      await apiClient.post(`/discount-window/loans/${loanId}/repay`);
      dispatch(
        showToast({
          type: 'success',
          title: 'Loan Repaid in Full',
          message: 'Principal + accrued interest settled via Double-Entry Engine.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Repayment Failed',
          message: err.response?.data?.message || 'Unable to repay loan.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-cream-200 rounded-md p-5 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Borrow Money — Credit &amp; Discount Window Loans
          </h1>
          <p className="text-xs text-slate-500">
            Apply for simulated liquidity loans, view active balances, and make loan payments
          </p>
        </div>
        <SimulatedBadge />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-cream-200 rounded-md p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 border-b border-cream-200 pb-3">
            Apply for a Simulated Credit Facility
          </h3>
          <form onSubmit={handleRequestSubmit} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Deposit To Account</label>
              <select
                value={form.reserveAccountId}
                onChange={(e) => setForm({ ...form, reserveAccountId: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountNumber} — {a.accountTitle}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Facility Type</label>
                <select
                  value={form.facilityType}
                  onChange={(e) => setForm({ ...form, facilityType: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                >
                  <option value="PRIMARY_CREDIT">Primary Credit (4.75%)</option>
                  <option value="SECONDARY_CREDIT">Secondary Credit (5.25%)</option>
                  <option value="SEASONAL_CREDIT">Seasonal Credit (4.75%)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Term (Days)</label>
                <input
                  type="number"
                  min="1"
                  max="90"
                  value={form.durationDays}
                  onChange={(e) => setForm({ ...form, durationDays: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Requested Amount ($)
                </label>
                <input
                  type="number"
                  value={form.amountDollars}
                  onChange={(e) => setForm({ ...form, amountDollars: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Collateral Value ($)
                </label>
                <input
                  type="number"
                  value={form.collateralDollars}
                  onChange={(e) => setForm({ ...form, collateralDollars: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full bg-bank-blue hover:bg-bank-blueDark text-white font-semibold py-2.5 rounded"
            >
              Submit Loan Application
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white border border-cream-200 rounded-md p-5 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-3">Active &amp; Paid Loans</h3>
            <div className="overflow-x-auto border border-cream-200 rounded">
              <table className="w-full text-xs text-left">
                <thead className="bg-cream-50 text-slate-700 uppercase font-semibold border-b border-cream-200">
                  <tr>
                    <th className="px-3 py-2">Loan #</th>
                    <th className="px-3 py-2">Principal</th>
                    <th className="px-3 py-2">Outstanding</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-200">
                  {loans.map((l) => (
                    <tr key={l.id} className="hover:bg-cream-50/70">
                      <td className="px-3 py-2 font-mono font-bold text-slate-900">
                        {l.loanNumber}
                      </td>
                      <td className="px-3 py-2 font-mono">
                        {formatMinorToUSD(l.principalAmountMinor)}
                      </td>
                      <td className="px-3 py-2 font-mono font-bold">
                        {formatMinorToUSD(l.outstandingBalanceMinor)}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge status={l.status} />
                      </td>
                      <td className="px-3 py-2 text-right">
                        {l.status === 'Active' ? (
                          <button
                            onClick={() => handleRepayLoan(l.id)}
                            className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-[11px]"
                          >
                            Make a Payment
                          </button>
                        ) : (
                          <PdfDownloadButton
                            type="lending-summary"
                            id={l.id}
                            label="PDF"
                            compact
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                  {loans.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                        No active loans.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-3">Pending &amp; Recent Requests</h3>
            <div className="overflow-x-auto border border-cream-200 rounded">
              <table className="w-full text-xs text-left">
                <thead className="bg-cream-50 text-slate-700 uppercase font-semibold border-b border-cream-200">
                  <tr>
                    <th className="px-3 py-2">Request #</th>
                    <th className="px-3 py-2">Facility</th>
                    <th className="px-3 py-2">Amount</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-200">
                  {requests.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-mono font-semibold">{r.requestNumber}</td>
                      <td className="px-3 py-2">{r.facilityType}</td>
                      <td className="px-3 py-2 font-mono font-bold">
                        {formatMinorToUSD(r.requestedAmountMinor)}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge status={r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 7. ACCOUNT SERVICES (CURRENCY VAULT ORDERS & RETURNS)
// ============================================================================
export function InstitutionCurrencyPage() {
  const dispatch = useDispatch();
  const { data, currencyData, reload } = useCustomerPortalData();
  const accounts = data?.accounts || [];
  const [form, setForm] = useState({
    reserveAccountId: '',
    requestType: 'DISTRIBUTION_ORDER',
    denominationCode: 'USD_20',
    notesCount: 50000,
    damagedSerialSample: '',
  });

  useEffect(() => {
    if (accounts.length > 0 && !form.reserveAccountId) {
      setForm((prev) => ({ ...prev, reserveAccountId: accounts[0].id }));
    }
  }, [accounts]);

  async function handleCurrencySubmit(e) {
    e.preventDefault();
    try {
      await apiClient.post('/currency/requests', form);
      dispatch(
        showToast({
          type: 'success',
          title: 'Currency Request Submitted',
          message: 'Order logged for Admin vault fulfillment.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Order Failed',
          message: err.response?.data?.message || 'Unable to submit currency request.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-cream-200 rounded-md p-5 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Account Services — Cash Orders &amp; Currency Returns
          </h1>
          <p className="text-xs text-slate-500">
            Order simulated cash shipments or return damaged/unfit currency
          </p>
        </div>
        <SimulatedBadge />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-cream-200 rounded-md p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 border-b border-cream-200 pb-3">
            Submit Cash Order / Return
          </h3>
          <form onSubmit={handleCurrencySubmit} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Settlement Account</label>
              <select
                value={form.reserveAccountId}
                onChange={(e) => setForm({ ...form, reserveAccountId: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountNumber} — {a.accountTitle}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Service Type</label>
              <select
                value={form.requestType}
                onChange={(e) => setForm({ ...form, requestType: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
              >
                <option value="DISTRIBUTION_ORDER">Currency Order (Debit Account)</option>
                <option value="CURRENCY_RETURN">Currency Return (Credit Account)</option>
                <option value="DAMAGED_UNFIT_RETURN">Damaged Currency Return</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Denomination</label>
                <select
                  value={form.denominationCode}
                  onChange={(e) => setForm({ ...form, denominationCode: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                >
                  <option value="USD_1">$1 Note</option>
                  <option value="USD_5">$5 Note</option>
                  <option value="USD_10">$10 Note</option>
                  <option value="USD_20">$20 Note</option>
                  <option value="USD_50">$50 Note</option>
                  <option value="USD_100">$100 Note</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Note Count</label>
                <input
                  type="number"
                  min="1000"
                  step="1000"
                  value={form.notesCount}
                  onChange={(e) => setForm({ ...form, notesCount: Number(e.target.value) })}
                  className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full bg-bank-blue hover:bg-bank-blueDark text-white font-semibold py-2.5 rounded"
            >
              Submit Service Request
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white border border-cream-200 rounded-md p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Order &amp; Return History</h3>
          <div className="overflow-x-auto border border-cream-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-cream-50 text-slate-700 uppercase font-semibold border-b border-cream-200">
                <tr>
                  <th className="px-3 py-2">Request #</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Denomination</th>
                  <th className="px-3 py-2 text-right">Value</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {(currencyData.requests || []).map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-mono font-bold">{r.requestNumber}</td>
                    <td className="px-3 py-2">{r.requestType}</td>
                    <td className="px-3 py-2 font-mono">{r.denominationCode}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">
                      {formatMinorToUSD(r.totalValueMinor)}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 8. ALERTS & COMPLIANCE PAGE
// ============================================================================
export function InstitutionCompliancePage() {
  const dispatch = useDispatch();
  const { data, reload } = useCustomerPortalData();
  const cases = data?.supervisionCases || [];
  const [responseNote, setResponseNote] = useState('');
  const [selectedCase, setSelectedCase] = useState(null);

  async function handleSubmitResponse(e) {
    e.preventDefault();
    if (!selectedCase) return;
    try {
      await apiClient.patch(`/supervision/cases/${selectedCase.id}`, {
        reviewNote: `[CUSTOMER RESPONSE]: ${responseNote}`,
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'Response Logged',
          message: `Added note to ${selectedCase.caseNumber}.`,
        })
      );
      setResponseNote('');
      setSelectedCase(null);
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Update Failed', message: 'Unable to submit.' }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-cream-200 rounded-md p-5 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Account Alerts &amp; Compliance Reviews
          </h1>
          <p className="text-xs text-slate-500">
            Track compliance notices, submit documentation responses, and download watermarked
            reports
          </p>
        </div>
        <PdfDownloadButton
          type="compliance-report"
          id={data?.institution?.id || 'inst_01_meridian'}
          label="Download Compliance Report PDF"
        />
      </div>

      <div className="bg-white border border-cream-200 rounded-md p-5">
        <div className="overflow-x-auto border border-cream-200 rounded">
          <table className="w-full text-xs text-left">
            <thead className="bg-cream-50 text-slate-700 uppercase font-semibold border-b border-cream-200">
              <tr>
                <th className="px-4 py-2.5">Case #</th>
                <th className="px-4 py-2.5">Title</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-200">
              {cases.map((c) => (
                <tr key={c.id} className="hover:bg-cream-50/70">
                  <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{c.caseNumber}</td>
                  <td className="px-4 py-2.5 font-medium">{c.title}</td>
                  <td className="px-4 py-2.5">{c.riskCategory}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={c.status} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => setSelectedCase(c)}
                      className="px-2.5 py-1 rounded bg-bank-blue text-white text-[11px] font-semibold"
                    >
                      Submit Response
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(selectedCase)}
        onClose={() => setSelectedCase(null)}
        title={`Submit Response — ${selectedCase?.caseNumber || ''}`}
      >
        <form onSubmit={handleSubmitResponse} className="space-y-4 text-xs">
          <textarea
            required
            rows={4}
            value={responseNote}
            onChange={(e) => setResponseNote(e.target.value)}
            placeholder="Enter response or remediation details..."
            className="w-full border border-cream-300 rounded px-3 py-2"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSelectedCase(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Submit Response
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ============================================================================
// 9. STATEMENTS & PROFILE / OWNERS PAGE
// ============================================================================
export function InstitutionStatementsPage() {
  const dispatch = useDispatch();
  const { data, reload } = useCustomerPortalData();
  const inst = data?.institution || {};
  const accounts = data?.accounts || [];
  const reps = data?.representatives || [];
  const [repForm, setRepForm] = useState({
    fullName: '',
    title: 'Authorized Account Signatory',
    email: '',
    authorizationLevel: 'PAYMENT_INITIATOR',
  });

  async function handleAddRep(e) {
    e.preventDefault();
    try {
      await apiClient.post(`/institutions/${inst.id}/representatives`, repForm);
      dispatch(
        showToast({
          type: 'success',
          title: 'Owner / Representative Added',
          message: `${repForm.fullName} added to ${inst.name}.`,
        })
      );
      setRepForm({
        fullName: '',
        title: 'Authorized Account Signatory',
        email: '',
        authorizationLevel: 'PAYMENT_INITIATOR',
      });
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Unable to add contact.' }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-cream-200 rounded-md p-5 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            View Statements, Documents &amp; Account Profile
          </h1>
          <p className="text-xs text-slate-500">
            Download watermarked PDF statements and manage authorized owners &amp; beneficiaries
          </p>
        </div>
        <SimulatedBadge />
      </div>

      <div className="bg-white border border-cream-200 rounded-md p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900">Electronic Statements &amp; Confirmations</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {accounts.map((acc) => (
            <React.Fragment key={acc.id}>
              <div className="p-3.5 rounded border border-cream-200 bg-cream-50 space-y-2">
                <div className="text-xs font-bold text-slate-900">
                  Statement ({acc.accountNumber.slice(-4)})
                </div>
                <div className="text-[11px] text-slate-500">{acc.accountTitle}</div>
                <PdfDownloadButton
                  type="account-statement"
                  id={acc.id}
                  label="Download Statement PDF"
                />
              </div>
              <div className="p-3.5 rounded border border-cream-200 bg-cream-50 space-y-2">
                <div className="text-xs font-bold text-slate-900">
                  Account Confirmation ({acc.accountNumber.slice(-4)})
                </div>
                <div className="text-[11px] text-slate-500">Simulated Balance Verification</div>
                <PdfDownloadButton
                  type="account-confirmation"
                  id={acc.id}
                  label="Download Confirmation PDF"
                />
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-cream-200 rounded-md p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 border-b border-cream-200 pb-3">
            Add Owner / Authorized Representative
          </h3>
          <form onSubmit={handleAddRep} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Full Name</label>
              <input
                required
                value={repForm.fullName}
                onChange={(e) => setRepForm({ ...repForm, fullName: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Role / Title</label>
              <input
                required
                value={repForm.title}
                onChange={(e) => setRepForm({ ...repForm, title: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Email</label>
              <input
                required
                type="email"
                value={repForm.email}
                onChange={(e) => setRepForm({ ...repForm, email: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 bg-bank-blue text-white font-semibold py-2.5 rounded"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Owner / Representative</span>
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white border border-cream-200 rounded-md p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">
            Authorized Account Owners &amp; Signatories
          </h3>
          <div className="overflow-x-auto border border-cream-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-cream-50 text-slate-700 uppercase font-semibold border-b border-cream-200">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Title</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {reps.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-bold text-slate-900">{r.fullName}</td>
                    <td className="px-3 py-2">{r.title}</td>
                    <td className="px-3 py-2 font-mono">{r.email}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useState, useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  ArrowLeftRight,
  Wallet,
  ShieldCheck,
  Banknote,
  Coins,
  Landmark,
  CheckCircle2,
  XCircle,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import apiClient from '../../api/client';
import { showToast } from '../../store';
import { formatMinorToUSD, formatMinorCompact, formatBpsToPercent } from '../../utils/formatters';
import {
  KpiCard,
  StatusBadge,
  SimulatedBadge,
  PdfDownloadButton,
} from '../../components/common/UIPrimitives';

export function StaffPortalWorkbench({ section = 'OVERVIEW' }) {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const [dashData, setDashData] = useState(null);
  const [wires, setWires] = useState([]);
  const [batches, setBatches] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [currency, setCurrency] = useState({ inventory: [], requests: [] });
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, fwRes, achRes, accRes, curRes] = await Promise.all([
        apiClient.get('/dashboard/staff'),
        apiClient.get('/payments/fedwire'),
        apiClient.get('/payments/ach/batches'),
        apiClient.get('/accounts'),
        apiClient.get('/currency'),
      ]);
      setDashData(dRes.data);
      setWires(fwRes.data.wires || []);
      setBatches(achRes.data.batches || []);
      setAccounts(accRes.data.accounts || []);
      setCurrency(curRes.data);
    } catch (err) {
      // handled
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload, section]);

  async function handleProcessWire(wireId, action) {
    try {
      await apiClient.post(`/payments/fedwire/${wireId}/process`, {
        action,
        reason: `Processed by ${user?.displayName} (${user?.department})`,
      });
      dispatch(
        showToast({
          type: 'success',
          title: `Fedwire ${action === 'SETTLE' ? 'Settled' : 'Rejected'}`,
          message: 'Double-entry ledger and settlement records updated.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Operation Failed',
          message: err.response?.data?.message || 'Insufficient permission or balance.',
        })
      );
    }
  }

  async function handleReverseWire(wireId) {
    try {
      await apiClient.post(`/payments/fedwire/${wireId}/reverse`, {
        reason: `Compensating Double-Entry Reversal executed by ${user?.displayName}`,
      });
      dispatch(
        showToast({
          type: 'info',
          title: 'Compensating Reversal Posted',
          message: 'Inverse journal entry created without mutating original ledger rows.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Reversal Denied',
          message: err.response?.data?.message || 'Unable to reverse wire.',
        })
      );
    }
  }

  async function handleReturnAchEntry(entryId, returnCode) {
    try {
      await apiClient.post(`/payments/ach/entries/${entryId}/return`, {
        returnCode,
        returnReason: `Simulated ACH Return ${returnCode} processed by Payment Officer`,
      });
      dispatch(
        showToast({
          type: 'info',
          title: `ACH Entry Returned (${returnCode})`,
          message: 'Compensating return entry posted to reserve accounts.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'ACH Return Failed',
          message: err.response?.data?.message || 'Unable to return ACH entry.',
        })
      );
    }
  }

  async function handleAccountStatus(accountId, status) {
    try {
      await apiClient.patch(`/accounts/${accountId}/status`, {
        status,
        reason: `Operational status updated by ${user?.displayName}`,
      });
      dispatch(
        showToast({
          type: 'success',
          title: `Account Status → ${status}`,
          message: 'Reserve account status updated & audit log recorded.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Status Change Denied',
          message: err.response?.data?.message || 'Requires Account Officer permission.',
        })
      );
    }
  }

  async function handleApproveDiscountWindow(reqId, action) {
    try {
      await apiClient.post(`/discount-window/requests/${reqId}/approve`, {
        action,
        reviewNotes: `Reviewed by ${user?.displayName}`,
      });
      dispatch(
        showToast({
          type: 'success',
          title: `Discount Window Request ${action === 'APPROVE' ? 'Disbursed' : 'Rejected'}`,
          message:
            action === 'APPROVE'
              ? 'Funds credited to borrower reserve account via Double-Entry Engine.'
              : 'Request rejected.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Underwriting Action Failed',
          message: err.response?.data?.message || 'Requires Discount Window permission.',
        })
      );
    }
  }

  async function handleProcessCurrencyRequest(reqId, action) {
    try {
      await apiClient.post(`/currency/requests/${reqId}/process`, { action });
      dispatch(
        showToast({
          type: 'success',
          title: `Currency Request ${action === 'FULFILL' ? 'Fulfilled' : 'Rejected'}`,
          message: 'Vault denomination inventory & reserve account ledger updated.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Currency Fulfillment Error',
          message: err.response?.data?.message || 'Requires Currency Vault permission.',
        })
      );
    }
  }

  async function handleUpdateSupervisionCase(caseId, status) {
    try {
      await apiClient.patch(`/supervision/cases/${caseId}`, {
        status,
        reviewNote: `Status transitioned to ${status} by ${user?.displayName} (${user?.department})`,
      });
      dispatch(
        showToast({
          type: 'success',
          title: `Case Updated to ${status}`,
          message: 'Supervision record and audit trail updated.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Update Failed',
          message: err.response?.data?.message || 'Unable to update case.',
        })
      );
    }
  }

  const queues = dashData?.queues || {};
  const staffProfile = dashData?.staffProfile;

  return (
    <div className="space-y-6">
      {/* Admin Operations Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-navy-900">
              Admin Operations Workbench
            </h1>
            <SimulatedBadge />
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono">
            Administrator: <strong>{user?.displayName}</strong> • Role: <strong>{user?.role}</strong>
          </div>
        </div>
        <button
          onClick={reload}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white text-xs font-medium hover:bg-slate-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync Queues</span>
        </button>
      </div>

      {/* Queue KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Queued Fedwire Transfers"
          value={(queues.pendingWires || []).length}
          subtext="Awaiting RTGS Officer Release"
          icon={ArrowLeftRight}
        />
        <KpiCard
          label="Open Supervision Cases"
          value={(queues.openCases || []).length}
          subtext="Prudential & Compliance Reviews"
          icon={ShieldCheck}
        />
        <KpiCard
          label="Pending Discount Window"
          value={(queues.pendingDwRequests || []).length}
          subtext="Collateral Underwriting Queue"
          icon={Banknote}
        />
        <KpiCard
          label="Pending Currency Orders"
          value={(queues.pendingCurrencyRequests || []).length}
          subtext="Vault Shipment & Return Requests"
          icon={Coins}
        />
      </div>

      {/* Payment Operations: Fedwire Queue & Reversal Workbench */}
      {(section === 'OVERVIEW' || section === 'PAYMENTS') && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-navy-900 uppercase tracking-wider">
                Payment Operations — Fedwire RTGS Settlement Queue &amp; Reversal Controls
              </h2>
              <p className="text-xs text-slate-500">
                Release queued high-value wires or execute compensating double-entry reversals
              </p>
            </div>
            <SimulatedBadge />
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5">IMAD Reference</th>
                  <th className="px-3 py-2.5">Sender</th>
                  <th className="px-3 py-2.5">Receiver</th>
                  <th className="px-3 py-2.5 text-right">Amount (USD)</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Officer Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {wires.slice(0, 15).map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono font-bold text-navy-900">
                      {w.imadReference}
                    </td>
                    <td className="px-3 py-2">
                      <div>{w.senderInstitutionName}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {w.senderAccountNumber}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div>{w.receiverInstitutionName}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {w.receiverAccountNumber}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                      {formatMinorToUSD(w.amountMinor)}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={w.status} />
                    </td>
                    <td className="px-3 py-2 text-right space-x-1.5">
                      {['Initiated', 'Pending', 'Processing'].includes(w.status) && (
                        <>
                          <button
                            onClick={() => handleProcessWire(w.id, 'SETTLE')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-[11px]"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Release &amp; Settle
                          </button>
                          <button
                            onClick={() => handleProcessWire(w.id, 'REJECT')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-700 hover:bg-red-600 text-white font-semibold text-[11px]"
                          >
                            <XCircle className="w-3 h-3" /> Reject
                          </button>
                        </>
                      )}
                      {w.status === 'Settled' && (
                        <button
                          onClick={() => handleReverseWire(w.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold text-[11px]"
                        >
                          <RotateCcw className="w-3 h-3" /> Reverse
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* FedACH Batches & Return Codes */}
          <div className="pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-navy-900 mb-2">
              FedACH Clearing Batches & Entry Returns (R01 / R02 / R29)
            </h3>
            <div className="overflow-x-auto border border-slate-200 rounded">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2">Batch Number</th>
                    <th className="px-3 py-2">Originating Institution</th>
                    <th className="px-3 py-2">Type / Window</th>
                    <th className="px-3 py-2 text-right">Total Amount</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Simulate Entry Return</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {batches.slice(0, 8).map((b) => {
                    const activeEntry = (b.entries || []).find((e) => e.status === 'Settled');
                    return (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono font-bold">{b.batchNumber}</td>
                        <td className="px-3 py-2">{b.originatingInstitutionName}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {b.batchType} • {b.processingWindow}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold">
                          {formatMinorToUSD(b.totalAmountMinor)}
                        </td>
                        <td className="px-3 py-2">
                          <StatusBadge status={b.status} />
                        </td>
                        <td className="px-3 py-2 text-right">
                          {activeEntry ? (
                            <button
                              onClick={() => handleReturnAchEntry(activeEntry.id, 'R01')}
                              className="px-2.5 py-1 rounded border border-red-300 bg-red-50 text-red-800 hover:bg-red-100 font-semibold text-[11px]"
                            >
                              Simulate R01 Return ({formatMinorToUSD(activeEntry.amountMinor)})
                            </button>
                          ) : (
                            <span className="text-slate-400 text-[11px]">Reconciled</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Reserve Account Operations */}
      {(section === 'OVERVIEW' || section === 'ACCOUNTS') && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-navy-900 uppercase tracking-wider">
                Reserve Account Operations — Account Status Controls (No Direct Balance Edits)
              </h2>
              <p className="text-xs text-slate-500">
                Staff can activate, restrict, or freeze reserve accounts; balances are strictly
                controlled by the Double-Entry Accounting Engine.
              </p>
            </div>
            <SimulatedBadge />
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Account Number</th>
                  <th className="px-3 py-2">Institution</th>
                  <th className="px-3 py-2">Account Title</th>
                  <th className="px-3 py-2 text-right">Calculated Balance</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Operational Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {accounts.slice(0, 12).map((acc) => (
                  <tr key={acc.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono font-bold text-navy-900">
                      {acc.accountNumber}
                    </td>
                    <td className="px-3 py-2">{acc.institutionName}</td>
                    <td className="px-3 py-2">{acc.accountTitle}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                      {formatMinorToUSD(acc.balanceMinor)}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={acc.status} />
                    </td>
                    <td className="px-3 py-2 text-right space-x-1">
                      {acc.status !== 'Active' && (
                        <button
                          onClick={() => handleAccountStatus(acc.id, 'Active')}
                          className="px-2 py-1 rounded bg-emerald-700 text-white text-[11px] font-semibold"
                        >
                          Activate
                        </button>
                      )}
                      {acc.status !== 'Restricted' && (
                        <button
                          onClick={() => handleAccountStatus(acc.id, 'Restricted')}
                          className="px-2 py-1 rounded bg-amber-600 text-white text-[11px] font-semibold"
                        >
                          Restrict
                        </button>
                      )}
                      {acc.status !== 'Frozen' && (
                        <button
                          onClick={() => handleAccountStatus(acc.id, 'Frozen')}
                          className="px-2 py-1 rounded bg-red-700 text-white text-[11px] font-semibold"
                        >
                          Freeze
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Banking Supervision & Examinations */}
      {(section === 'OVERVIEW' || section === 'SUPERVISION') && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-navy-900 uppercase tracking-wider">
              Banking Supervision &amp; Compliance Case Queue
            </h2>
            <SimulatedBadge />
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Case #</th>
                  <th className="px-3 py-2">Institution</th>
                  <th className="px-3 py-2">Risk Category</th>
                  <th className="px-3 py-2">Title</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Workflow Transition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(queues.openCases || []).map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono font-bold">{c.caseNumber}</td>
                    <td className="px-3 py-2 font-medium">{c.institutionName}</td>
                    <td className="px-3 py-2">{c.riskCategory}</td>
                    <td className="px-3 py-2">{c.title}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-3 py-2 text-right space-x-1">
                      <button
                        onClick={() => handleUpdateSupervisionCase(c.id, 'Under Review')}
                        className="px-2 py-1 rounded border border-slate-300 text-[11px]"
                      >
                        Review
                      </button>
                      <button
                        onClick={() => handleUpdateSupervisionCase(c.id, 'Resolved')}
                        className="px-2 py-1 rounded bg-emerald-700 text-white text-[11px] font-semibold"
                      >
                        Resolve
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Discount Window & Currency Vault Fulfillment Queues */}
      {(section === 'OVERVIEW' ||
        section === 'DISCOUNT_WINDOW' ||
        section === 'CURRENCY' ||
        section === 'TREASURY_POLICY') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-navy-900">
                Discount Window Underwriting &amp; Disbursement Queue
              </h3>
              <SimulatedBadge />
            </div>
            {(queues.pendingDwRequests || []).length === 0 ? (
              <div className="text-xs text-slate-500 py-4">
                No pending Discount Window applications awaiting underwriting.
              </div>
            ) : (
              (queues.pendingDwRequests || []).map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded border border-slate-200 bg-slate-50 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-navy-900">
                      {r.requestNumber} • {r.facilityType}
                    </div>
                    <div className="font-medium">{r.institutionName}</div>
                    <div className="text-slate-600 mt-0.5">
                      Principal: <strong>{formatMinorToUSD(r.requestedAmountMinor)}</strong> •
                      Collateral: {formatMinorToUSD(r.collateralPledgedValueMinor)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleApproveDiscountWindow(r.id, 'APPROVE')}
                      className="px-3 py-1.5 rounded bg-emerald-700 text-white font-semibold"
                    >
                      Approve &amp; Disburse
                    </button>
                    <button
                      onClick={() => handleApproveDiscountWindow(r.id, 'REJECT')}
                      className="px-2.5 py-1.5 rounded bg-red-700 text-white font-semibold"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-navy-900">
                Currency Services Vault — Distribution &amp; Return Orders
              </h3>
              <SimulatedBadge />
            </div>
            {(currency.requests || []).slice(0, 6).map((cr) => (
              <div
                key={cr.id}
                className="p-3.5 rounded border border-slate-200 bg-slate-50 flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-mono font-bold text-navy-900">
                    {cr.requestNumber} • {cr.requestType}
                  </div>
                  <div className="font-medium">{cr.institutionName}</div>
                  <div className="text-slate-600 mt-0.5">
                    {Number(cr.notesCount).toLocaleString()} × {cr.denominationCode} ={' '}
                    <strong>{formatMinorToUSD(cr.totalValueMinor)}</strong>
                  </div>
                </div>
                <div>
                  {cr.status === 'Submitted' ? (
                    <button
                      onClick={() => handleProcessCurrencyRequest(cr.id, 'FULFILL')}
                      className="px-3 py-1.5 rounded bg-navy-900 text-white font-semibold"
                    >
                      Fulfill Vault Order
                    </button>
                  ) : (
                    <StatusBadge status={cr.status} />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

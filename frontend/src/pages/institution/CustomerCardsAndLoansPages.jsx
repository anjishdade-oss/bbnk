import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import dayjs from 'dayjs';
import {
  CreditCard,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Gift,
  KeyRound,
  ArrowUpRight,
  Send,
  Users,
  Receipt,
  CalendarClock,
  Globe,
  FileDown,
  Trash2,
  Play,
  XCircle,
  CheckCircle2,
  Bookmark,
  Calculator,
  Car,
  Home,
  Wallet,
  Sparkles,
} from 'lucide-react';
import apiClient, { createIdempotencyKey } from '../../api/client';
import { showToast } from '../../store';
import {
  formatMinorToUSD,
  dollarsToMinor,
} from '../../utils/formatters';
import {
  StatusBadge,
  Modal,
  PdfDownloadButton,
} from '../../components/common/UIPrimitives';

// ============================================================================
// CATEGORY 2: DEBIT & CREDIT CARDS, CONTROLS, PIN, REPLACEMENT & REWARDS
// ============================================================================
export function CustomerCardsPage() {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const [cards, setCards] = useState([]);
  const [cardRequests, setCardRequests] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [selectedCardId, setSelectedCardId] = useState('');
  const [revealNumber, setRevealNumber] = useState(false);
  const [revealedDetails, setRevealedDetails] = useState(null);
  const [loading, setLoading] = useState(true);

  // Modals
  const [activeModal, setActiveModal] = useState(null); // VIRTUAL | PIN | REPLACE | CLI | REDEEM
  const [virtualForm, setVirtualForm] = useState({
    cardType: 'DEBIT',
    cardLabel: 'Online Shopping Virtual Card',
    dailySpendDollars: '2500',
  });
  const [pinInput, setPinInput] = useState('');
  const [replaceForm, setReplaceForm] = useState({
    reason: 'Lost or Stolen Card',
    reportLostOrStolen: true,
  });
  const [cliForm, setCliForm] = useState({
    requestedLimitDollars: '35000',
    annualIncomeDollars: '145000',
    reason: 'Higher monthly business & travel spend',
  });
  const [redeemForm, setRedeemForm] = useState({
    pointsToRedeem: '5000',
    destinationAccountId: '',
  });

  // Editable limits for selected card
  const [limitInputs, setLimitInputs] = useState({ dailySpend: '5000', atm: '1000' });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const instId = user?.institutionId || 'inst_01_meridian';
      const [cRes, aRes] = await Promise.all([
        apiClient.get('/customer/cards', { params: { institutionId: instId } }),
        apiClient.get('/accounts'),
      ]);
      const cardList = cRes.data.cards || [];
      setCards(cardList);
      setCardRequests(cRes.data.cardRequests || []);
      const accList = aRes.data.accounts || [];
      setAccounts(accList);

      if (accList.length > 0 && !redeemForm.destinationAccountId) {
        setRedeemForm((prev) => ({ ...prev, destinationAccountId: accList[0].id }));
      }
      if (cardList.length > 0) {
        const activeFirst = cardList.find((c) => c.status !== 'Replaced') || cardList[0];
        setSelectedCardId((prev) =>
          prev && cardList.some((c) => c.id === prev) ? prev : activeFirst.id
        );
      }
    } catch (err) {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [user?.institutionId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) || cards[0] || null,
    [cards, selectedCardId]
  );

  useEffect(() => {
    if (selectedCard) {
      setLimitInputs({
        dailySpend: String(Math.round(Number(selectedCard.dailySpendLimitMinor || 5000_00) / 100)),
        atm: String(Math.round(Number(selectedCard.atmLimitMinor || 1000_00) / 100)),
      });
    }
  }, [selectedCard?.id]);

  async function handleUpdateControls(payload, successTitle = 'Card Controls Updated') {
    if (!selectedCard) return;
    try {
      await apiClient.patch(`/customer/cards/${selectedCard.id}/controls`, payload);
      dispatch(showToast({ type: 'success', title: successTitle, message: 'Changes saved.' }));
      loadData();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Update Failed',
          message: err.response?.data?.message || 'Unable to update card controls.',
        })
      );
    }
  }

  async function handleIssueVirtual(e) {
    e.preventDefault();
    try {
      const res = await apiClient.post('/customer/cards', {
        cardType: virtualForm.cardType,
        cardLabel: virtualForm.cardLabel,
        linkedAccountId: accounts[0]?.id || null,
        dailySpendLimitMinor: dollarsToMinor(virtualForm.dailySpendDollars),
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'Virtual Card Issued',
          message: `${res.data.card.cardLabel} ending in ${res.data.card.last4} is ready.`,
        })
      );
      setActiveModal(null);
      setSelectedCardId(res.data.card.id);
      loadData();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Unable to issue card.' }));
    }
  }

  async function handlePinSubmit(e) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinInput)) {
      dispatch(
        showToast({ type: 'error', title: 'Invalid PIN', message: 'PIN must be exactly 4 digits.' })
      );
      return;
    }
    await handleUpdateControls({ newPin: pinInput }, 'Card PIN Updated');
    setPinInput('');
    setActiveModal(null);
  }

  async function handleReplaceSubmit(e) {
    e.preventDefault();
    if (!selectedCard) return;
    try {
      const res = await apiClient.post(`/customer/cards/${selectedCard.id}/replace`, replaceForm);
      dispatch(
        showToast({
          type: 'success',
          title: 'Replacement Card Issued',
          message: `Old card retired. New card ending in ${res.data.replacementCard.last4} is active.`,
        })
      );
      setSelectedCardId(res.data.replacementCard.id);
      setActiveModal(null);
      loadData();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Unable to replace card.' }));
    }
  }

  async function handleCliSubmit(e) {
    e.preventDefault();
    if (!selectedCard) return;
    try {
      const res = await apiClient.post(`/customer/cards/${selectedCard.id}/credit-limit`, {
        requestedLimitMinor: dollarsToMinor(cliForm.requestedLimitDollars),
        annualIncomeMinor: dollarsToMinor(cliForm.annualIncomeDollars),
        reason: cliForm.reason,
      });
      dispatch(
        showToast({
          type: 'success',
          title: `Credit Limit Request: ${res.data.request.status}`,
          message:
            res.data.request.status === 'Approved'
              ? `New credit limit is ${formatMinorToUSD(res.data.updatedCreditLimitMinor)}.`
              : 'Submitted for review.',
        })
      );
      setActiveModal(null);
      loadData();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Request Failed',
          message: err.response?.data?.message || 'Unable to request limit increase.',
        })
      );
    }
  }

  async function handleToggleReveal() {
    if (!selectedCard) return;
    if (revealNumber) {
      setRevealNumber(false);
      setRevealedDetails(null);
      return;
    }
    try {
      const res = await apiClient.post(`/customer/cards/${selectedCard.id}/reveal`);
      setRevealedDetails(res.data);
      setRevealNumber(true);
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Unable to Reveal Details',
          message: err.response?.data?.message || 'Could not retrieve card details.',
        })
      );
    }
  }

  async function handleRedeemRewards(e) {
    e.preventDefault();
    if (!selectedCard) return;
    try {
      const res = await apiClient.post(
        `/customer/cards/${selectedCard.id}/redeem-rewards`,
        {
          pointsToRedeem: Number(redeemForm.pointsToRedeem),
          destinationAccountId: redeemForm.destinationAccountId,
        },
        { headers: { 'Idempotency-Key': createIdempotencyKey() } }
      );
      dispatch(
        showToast({
          type: 'success',
          title: 'Cashback Redeemed!',
          message: `${formatMinorToUSD(res.data.cashAmountMinor)} deposited into your account.`,
        })
      );
      setActiveModal(null);
      loadData();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Redemption Failed',
          message: err.response?.data?.message || 'Unable to redeem rewards.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-cream-200 rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Debit &amp; Credit Cards</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage physical &amp; virtual cards, daily spending limits, PIN, replacements, and
            cashback rewards
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveModal('VIRTUAL')}
            className="inline-flex items-center gap-1.5 bg-bank-blue hover:bg-bank-blueDark text-white text-xs font-semibold px-4 py-2 rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Issue Virtual Card</span>
          </button>
          <button
            onClick={loadData}
            className="p-2 rounded border border-cream-300 bg-white text-slate-600 hover:bg-cream-50"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Cards Carousel + Active Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Card Selector & Visual Card Preview */}
        <div className="lg:col-span-5 space-y-4">
          {selectedCard ? (
            <div
              className={`rounded-xl p-6 text-white shadow-md relative overflow-hidden ${
                selectedCard.status === 'Locked' || selectedCard.status === 'Replaced'
                  ? 'bg-gradient-to-br from-slate-600 to-slate-800'
                  : selectedCard.cardType === 'CREDIT'
                  ? 'bg-gradient-to-br from-navy-900 via-navy-800 to-bank-blue'
                  : 'bg-gradient-to-br from-bank-blue to-sky-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs mb-6">
                <div>
                  <div className="font-bold tracking-wider uppercase text-white/95">
                    CENTRAL RESERVE
                  </div>
                  <div className="text-[11px] text-white/75">{selectedCard.cardLabel}</div>
                </div>
                <span className="px-2 py-0.5 rounded bg-white/15 border border-white/25 font-mono text-[10px] uppercase font-bold">
                  {selectedCard.cardFormat} {selectedCard.cardType}
                </span>
              </div>

              <div className="font-mono text-lg sm:text-xl tracking-widest font-semibold my-5">
                {revealNumber && revealedDetails?.cardId === selectedCard.id
                  ? revealedDetails.cardNumberDemo
                  : selectedCard.maskedNumber}
              </div>

              <div className="flex items-end justify-between text-xs pt-2">
                <div>
                  <div className="text-[10px] uppercase text-white/65">Cardholder</div>
                  <div className="font-semibold mt-0.5">{selectedCard.cardholderName}</div>
                </div>
                <div className="flex items-center gap-5 font-mono">
                  <div>
                    <div className="text-[10px] uppercase text-white/65">Expires</div>
                    <div className="font-semibold">{selectedCard.expiry}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-white/65">CVV</div>
                    <div className="font-semibold">
                      {revealNumber && revealedDetails?.cardId === selectedCard.id
                        ? revealedDetails.cvvDemo
                        : '•••'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-cream-200 rounded-lg p-6 text-center text-xs text-slate-500">
              No cards yet. Click <strong>Issue Virtual Card</strong> to create one.
            </div>
          )}

          {selectedCard && (
            <div className="flex items-center justify-between bg-white border border-cream-200 rounded-md px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-500">Card Status:</span>
                <StatusBadge status={selectedCard.status} />
              </div>
              <button
                type="button"
                onClick={handleToggleReveal}
                className="inline-flex items-center gap-1.5 text-bank-blue font-semibold hover:underline"
              >
                {revealNumber ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{revealNumber ? 'Hide Details' : 'Show Card Number & CVV'}</span>
              </button>
            </div>
          )}

          {/* Switch Between Cards */}
          <div className="bg-white border border-cream-200 rounded-md p-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              Your Cards ({cards.length})
            </div>
            {cards.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedCardId(c.id);
                  setRevealNumber(false);
                  setRevealedDetails(null);
                }}
                className={`w-full p-3 rounded-md border text-left text-xs flex items-center justify-between transition-colors ${
                  selectedCard?.id === c.id
                    ? 'bg-bank-blueSoft/70 border-bank-blue/50'
                    : 'bg-cream-50/70 border-cream-200 hover:bg-cream-100'
                }`}
              >
                <div>
                  <div className="font-bold text-slate-900">
                    {c.cardLabel} •••• {c.last4}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {c.cardFormat} {c.cardType} • {Number(c.rewardsPoints || 0).toLocaleString()} pts
                  </div>
                </div>
                <StatusBadge status={c.status} />
              </button>
            ))}
          </div>

          {/* Rewards & Cashback Center */}
          {selectedCard && (
            <div className="bg-white border border-cream-200 rounded-md p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Gift className="w-4 h-4 text-bank-blue" />
                  <h3 className="text-sm font-bold text-slate-900">Rewards &amp; Cashback</h3>
                </div>
                <span className="text-[11px] text-slate-500">100 pts = $1.00</span>
              </div>
              <div className="p-3.5 rounded bg-cream-50 border border-cream-200 flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-slate-500">Available Points</div>
                  <div className="text-xl font-bold text-slate-900 tabular-nums">
                    {Number(selectedCard.rewardsPoints || 0).toLocaleString()} pts
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">Cashback Value</div>
                  <div className="text-lg font-bold text-emerald-700 tabular-nums">
                    {formatMinorToUSD(selectedCard.rewardsPoints || 0)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={Number(selectedCard.rewardsPoints || 0) < 500}
                onClick={() => {
                  setRedeemForm((prev) => ({
                    ...prev,
                    pointsToRedeem: String(Math.min(5000, selectedCard.rewardsPoints || 0)),
                  }));
                  setActiveModal('REDEEM');
                }}
                className="w-full py-2 rounded bg-bank-blue hover:bg-bank-blueDark disabled:opacity-40 text-white text-xs font-semibold"
              >
                Redeem Cashback to Account
              </button>
            </div>
          )}
        </div>

        {/* Right: Per-Card Controls, Spending Limits & Card Services */}
        <div className="lg:col-span-7 space-y-5">
          {selectedCard && (
            <>
              {/* Quick Card Action Bar */}
              <div className="bg-white border border-cream-200 rounded-md p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cream-200 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Card Controls — {selectedCard.cardLabel} (•••• {selectedCard.last4})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Instant lock, spending permissions, PIN, and replacement actions
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={selectedCard.status === 'Replaced'}
                    onClick={() =>
                      handleUpdateControls(
                        { status: selectedCard.status === 'Locked' ? 'Active' : 'Locked' },
                        selectedCard.status === 'Locked' ? 'Card Unlocked' : 'Card Locked'
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded text-xs font-semibold text-white disabled:opacity-40 ${
                      selectedCard.status === 'Locked'
                        ? 'bg-emerald-700 hover:bg-emerald-600'
                        : 'bg-red-700 hover:bg-red-600'
                    }`}
                  >
                    {selectedCard.status === 'Locked' ? (
                      <>
                        <Unlock className="w-3.5 h-3.5" /> Unlock Card
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5" /> Lock Card Temporarily
                      </>
                    )}
                  </button>
                </div>

                {/* Permission Toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {[
                    ['allowOnline', 'Online & E-Commerce'],
                    ['allowInternational', 'International Use'],
                    ['allowContactless', 'Contactless / Tap'],
                  ].map(([field, label]) => {
                    const enabled = Boolean(selectedCard[field]);
                    return (
                      <button
                        key={field}
                        type="button"
                        disabled={selectedCard.status === 'Replaced'}
                        onClick={() => handleUpdateControls({ [field]: !enabled })}
                        className={`p-3 rounded-md border text-left flex items-center justify-between transition-colors ${
                          enabled
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                            : 'bg-cream-50 border-cream-200 text-slate-600'
                        }`}
                      >
                        <span className="font-semibold">{label}</span>
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            enabled ? 'bg-emerald-700 text-white' : 'bg-slate-300 text-slate-700'
                          }`}
                        >
                          {enabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Daily Spending & ATM Limits */}
                <div className="pt-3 border-t border-cream-200 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Daily Spending Limit (USD)
                    </label>
                    <input
                      type="number"
                      min="100"
                      step="100"
                      value={limitInputs.dailySpend}
                      onChange={(e) =>
                        setLimitInputs({ ...limitInputs, dailySpend: e.target.value })
                      }
                      className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Daily ATM Withdrawal Limit (USD)
                    </label>
                    <input
                      type="number"
                      min="100"
                      step="100"
                      value={limitInputs.atm}
                      onChange={(e) => setLimitInputs({ ...limitInputs, atm: e.target.value })}
                      className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={selectedCard.status === 'Replaced'}
                    onClick={() =>
                      handleUpdateControls(
                        {
                          dailySpendLimitMinor: dollarsToMinor(limitInputs.dailySpend),
                          atmLimitMinor: dollarsToMinor(limitInputs.atm),
                        },
                        'Spending & ATM Limits Saved'
                      )
                    }
                    className="px-4 py-2 rounded bg-bank-blue hover:bg-bank-blueDark text-white text-xs font-semibold disabled:opacity-40"
                  >
                    Save Daily Limits
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={selectedCard.status === 'Replaced'}
                      onClick={() => setActiveModal('PIN')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-cream-300 bg-cream-50 hover:bg-cream-100 text-xs font-semibold text-slate-700"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-bank-blue" />
                      <span>Change PIN</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedCard.status === 'Replaced'}
                      onClick={() => setActiveModal('REPLACE')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Replace / Lost Card</span>
                    </button>
                    {selectedCard.cardType === 'CREDIT' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCliForm((prev) => ({
                            ...prev,
                            requestedLimitDollars: String(
                              Math.round((Number(selectedCard.creditLimitMinor || 25000_00) * 1.4) / 100)
                            ),
                          }));
                          setActiveModal('CLI');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-bank-blue/30 bg-bank-blueSoft text-bank-blue text-xs font-semibold hover:bg-blue-100/70"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>Credit Limit Increase</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Credit Line Snapshot if Credit Card */}
                {selectedCard.cardType === 'CREDIT' && (
                  <div className="pt-3 border-t border-cream-200 grid grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded bg-cream-50 border border-cream-200">
                      <div className="text-slate-500">Current Balance</div>
                      <div className="font-mono font-bold text-slate-900 mt-0.5">
                        {formatMinorToUSD(selectedCard.currentBalanceMinor)}
                      </div>
                    </div>
                    <div className="p-3 rounded bg-cream-50 border border-cream-200">
                      <div className="text-slate-500">Credit Limit</div>
                      <div className="font-mono font-bold text-slate-900 mt-0.5">
                        {formatMinorToUSD(selectedCard.creditLimitMinor)}
                      </div>
                    </div>
                    <div className="p-3 rounded bg-cream-50 border border-cream-200">
                      <div className="text-slate-500">Available Credit</div>
                      <div className="font-mono font-bold text-emerald-700 mt-0.5">
                        {formatMinorToUSD(
                          Math.max(
                            0,
                            Number(selectedCard.creditLimitMinor || 0) -
                              Number(selectedCard.currentBalanceMinor || 0)
                          )
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Card Activity & Request Log */}
              <div className="bg-white border border-cream-200 rounded-md p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Card Service Requests History</h3>
                {cardRequests.length === 0 ? (
                  <div className="text-xs text-slate-500 py-3">
                    No replacement, virtual card, or credit limit requests yet.
                  </div>
                ) : (
                  <div className="divide-y divide-cream-200 text-xs">
                    {cardRequests.slice(0, 6).map((req) => (
                      <div key={req.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900">
                            {req.requestType.replace(/_/g, ' ')}
                          </div>
                          <div className="text-slate-500">{req.reason}</div>
                        </div>
                        <StatusBadge status={req.status} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* ISSUE VIRTUAL CARD MODAL */}
      <Modal
        open={activeModal === 'VIRTUAL'}
        onClose={() => setActiveModal(null)}
        title="Issue a New Virtual Card"
        subtitle="Create a virtual debit or credit card for online purchases"
      >
        <form onSubmit={handleIssueVirtual} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Card Type</label>
            <select
              value={virtualForm.cardType}
              onChange={(e) => setVirtualForm({ ...virtualForm, cardType: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
            >
              <option value="DEBIT">Virtual Debit Card</option>
              <option value="CREDIT">Virtual Rewards Credit Card</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Card Nickname</label>
            <input
              required
              value={virtualForm.cardLabel}
              onChange={(e) => setVirtualForm({ ...virtualForm, cardLabel: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Daily Spending Limit (USD)
            </label>
            <input
              type="number"
              min="100"
              value={virtualForm.dailySpendDollars}
              onChange={(e) =>
                setVirtualForm({ ...virtualForm, dailySpendDollars: e.target.value })
              }
              className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Issue Card Now
            </button>
          </div>
        </form>
      </Modal>

      {/* CHANGE PIN MODAL */}
      <Modal
        open={activeModal === 'PIN'}
        onClose={() => setActiveModal(null)}
        title="Set / Change 4-Digit Card PIN"
      >
        <form onSubmit={handlePinSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Enter New 4-Digit PIN</label>
            <input
              required
              type="password"
              maxLength={4}
              pattern="\d{4}"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
              className="w-full border border-cream-300 rounded px-3 py-2 font-mono text-lg tracking-widest"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Save PIN
            </button>
          </div>
        </form>
      </Modal>

      {/* ORDER REPLACEMENT / LOST CARD MODAL */}
      <Modal
        open={activeModal === 'REPLACE'}
        onClose={() => setActiveModal(null)}
        title="Order Replacement or Report Lost / Stolen Card"
        subtitle="Retires the old card immediately and activates a replacement card"
      >
        <form onSubmit={handleReplaceSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Reason</label>
            <select
              value={replaceForm.reason}
              onChange={(e) =>
                setReplaceForm({
                  reason: e.target.value,
                  reportLostOrStolen: e.target.value.includes('Lost'),
                })
              }
              className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
            >
              <option>Lost or Stolen Card</option>
              <option>Damaged / Worn Chip</option>
              <option>Suspected Unauthorized Use</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-red-700 text-white font-semibold"
            >
              Retire Old Card &amp; Issue Replacement
            </button>
          </div>
        </form>
      </Modal>

      {/* CREDIT LIMIT INCREASE MODAL */}
      <Modal
        open={activeModal === 'CLI'}
        onClose={() => setActiveModal(null)}
        title="Request a Credit Limit Increase"
      >
        <form onSubmit={handleCliSubmit} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Requested New Limit (USD)
              </label>
              <input
                required
                type="number"
                value={cliForm.requestedLimitDollars}
                onChange={(e) =>
                  setCliForm({ ...cliForm, requestedLimitDollars: e.target.value })
                }
                className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Annual Income (USD)
              </label>
              <input
                required
                type="number"
                value={cliForm.annualIncomeDollars}
                onChange={(e) => setCliForm({ ...cliForm, annualIncomeDollars: e.target.value })}
                className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Reason</label>
            <input
              value={cliForm.reason}
              onChange={(e) => setCliForm({ ...cliForm, reason: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-bank-blue text-white font-semibold"
            >
              Submit Request
            </button>
          </div>
        </form>
      </Modal>

      {/* REDEEM CASHBACK REWARDS MODAL */}
      <Modal
        open={activeModal === 'REDEEM'}
        onClose={() => setActiveModal(null)}
        title="Redeem Cashback Rewards"
        subtitle="Deposits cashback directly into your Checking or Savings balance"
      >
        <form onSubmit={handleRedeemRewards} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Points to Redeem (Min 500 pts • Available: {selectedCard?.rewardsPoints || 0} pts)
            </label>
            <input
              required
              type="number"
              min="500"
              max={selectedCard?.rewardsPoints || 500}
              step="100"
              value={redeemForm.pointsToRedeem}
              onChange={(e) => setRedeemForm({ ...redeemForm, pointsToRedeem: e.target.value })}
              className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
            />
            <div className="text-[11px] text-emerald-700 font-semibold mt-1">
              Cash Deposit Value: {formatMinorToUSD(Number(redeemForm.pointsToRedeem || 0))}
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Deposit To Account</label>
            <select
              value={redeemForm.destinationAccountId}
              onChange={(e) =>
                setRedeemForm({ ...redeemForm, destinationAccountId: e.target.value })
              }
              className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.accountTitle} (...{a.accountNumber.slice(-4)})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="px-4 py-2 rounded border border-cream-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-emerald-700 text-white font-semibold"
            >
              Redeem Now
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ============================================================================
// CATEGORY 3: PAYMENTS & TRANSFERS HUB (P2P, PAYEES, SCHEDULED, WIRES+FX, ACH)
// ============================================================================
const FX_RATES = {
  USD: { rate: 1.0, symbol: '$', feeUsd: 0 },
  EUR: { rate: 0.92, symbol: '€', feeUsd: 15 },
  GBP: { rate: 0.79, symbol: '£', feeUsd: 15 },
  CAD: { rate: 1.38, symbol: 'CA$', feeUsd: 12 },
  JPY: { rate: 151.4, symbol: '¥', feeUsd: 18 },
  AUD: { rate: 1.53, symbol: 'A$', feeUsd: 15 },
  CHF: { rate: 0.88, symbol: 'CHF ', feeUsd: 15 },
};

export function CustomerPaymentsHubPage() {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const [tab, setTab] = useState('P2P'); // P2P | BILLPAY | SCHEDULED | WIRES | ACH
  const [myAccounts, setMyAccounts] = useState([]);
  const [allAccounts, setAllAccounts] = useState([]);
  const [wires, setWires] = useState([]);
  const [achBatches, setAchBatches] = useState([]);
  const [hub, setHub] = useState({
    p2pTransfers: [],
    savedPayees: [],
    scheduledTransfers: [],
    wireTemplates: [],
  });

  // P2P Form
  const [p2pForm, setP2pForm] = useState({
    direction: 'SEND',
    fromAccountId: '',
    recipientAccountNumber: '',
    routingNumber: '',
    recipientName: '',
    amountDollars: '250',
    memo: 'Payment',
  });

  // Saved Payee + Recurring Bill Form
  const [payeeForm, setPayeeForm] = useState({
    name: '',
    category: 'Utilities',
    accountEnding: '4490',
  });
  const [billForm, setBillForm] = useState({
    fromAccountId: '',
    payeeId: '',
    toLabel: '',
    amountDollars: '225',
    frequency: 'MONTHLY',
    nextRunDate: dayjs().add(7, 'day').format('YYYY-MM-DD'),
    memo: 'Monthly Bill Payment',
  });

  // Wire + FX Form
  const [wireForm, setWireForm] = useState({
    senderAccountId: '',
    receiverAccountId: '',
    amountDollars: '5000',
    currency: 'USD',
    paymentReference: 'WIRE-2026',
    description: 'Domestic / International Wire Transfer',
    templateName: '',
  });

  // ACH Form
  const [achForm, setAchForm] = useState({
    originatingAccountId: '',
    receivingAccountId: '',
    batchType: 'ACH_CREDIT',
    amountDollars: '2500',
    counterpartyName: 'Direct Deposit / ACH Transfer',
  });

  const reload = useCallback(async () => {
    try {
      const instId = user?.institutionId || 'inst_01_meridian';
      const [dashRes, allAccRes, hubRes] = await Promise.all([
        apiClient.get('/dashboard/customer', { params: { institutionId: instId } }),
        apiClient.get('/accounts', { params: { forCounterparty: 'true' } }),
        apiClient.get('/customer/transfers-hub', { params: { institutionId: instId } }),
      ]);
      const mine = dashRes.data.accounts || [];
      const everyone = allAccRes.data.accounts || [];
      setMyAccounts(mine);
      setAllAccounts(everyone);
      setWires(dashRes.data.fedwireTransfers || []);
      setAchBatches(dashRes.data.achBatches || []);
      setHub(hubRes.data);

      if (mine.length > 0) {
        const firstMine = mine[0].id;
        const firstOther = everyone.find((a) => a.institutionId !== mine[0].institutionId)?.id || '';
        setP2pForm((p) => ({ ...p, fromAccountId: p.fromAccountId || firstMine }));
        setBillForm((b) => ({
          ...b,
          fromAccountId: b.fromAccountId || firstMine,
          toLabel: b.toLabel || hubRes.data.savedPayees?.[0]?.name || 'Metro Electric & Gas Utility',
        }));
        setWireForm((w) => ({
          ...w,
          senderAccountId: w.senderAccountId || firstMine,
          receiverAccountId: w.receiverAccountId || firstOther,
        }));
        setAchForm((a) => ({
          ...a,
          originatingAccountId: a.originatingAccountId || firstMine,
          receivingAccountId: a.receivingAccountId || firstOther,
        }));
      }
    } catch (err) {
      // handled
    }
  }, [user?.institutionId]);

  useEffect(() => {
    reload();
  }, [reload]);

  async function handleP2pSubmit(e) {
    e.preventDefault();
    try {
      const amountMinor = dollarsToMinor(p2pForm.amountDollars);
      await apiClient.post('/customer/p2p', {
        ...p2pForm,
        amountMinor,
      });
      dispatch(
        showToast({
          type: 'success',
          title: p2pForm.direction === 'SEND' ? 'Payment Sent' : 'Money Request Sent',
          message: `${formatMinorToUSD(amountMinor)} ${
            p2pForm.direction === 'SEND' ? 'sent to' : 'requested from'
          } ${p2pForm.recipientAccountNumber || 'recipient'}.`,
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'P2P Failed',
          message: err.response?.data?.message || 'Unable to process P2P transfer.',
        })
      );
    }
  }

  async function handleP2pRespond(id, action) {
    try {
      await apiClient.post(`/customer/p2p/${id}/respond`, {
        action,
        fromAccountId: myAccounts[0]?.id,
      });
      dispatch(
        showToast({
          type: 'success',
          title: action === 'PAY' ? 'Request Paid' : 'Request Declined',
          message: 'P2P status updated.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Action Failed',
          message: err.response?.data?.message || 'Unable to update P2P request.',
        })
      );
    }
  }

  async function handleAddPayee(e) {
    e.preventDefault();
    try {
      await apiClient.post('/customer/payees', payeeForm);
      dispatch(showToast({ type: 'success', title: 'Payee Saved', message: payeeForm.name }));
      setPayeeForm({ name: '', category: 'Utilities', accountEnding: '4490' });
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Unable to save payee.' }));
    }
  }

  async function handleScheduleBill(e) {
    e.preventDefault();
    try {
      await apiClient.post('/customer/scheduled-transfers', {
        fromAccountId: billForm.fromAccountId,
        toLabel: billForm.toLabel,
        transferType: 'BILL_PAY',
        amountMinor: dollarsToMinor(billForm.amountDollars),
        frequency: billForm.frequency,
        nextRunDate: billForm.nextRunDate,
        memo: billForm.memo,
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'Bill Payment Scheduled',
          message: `${billForm.frequency} payment to ${billForm.toLabel} scheduled.`,
        })
      );
      setTab('SCHEDULED');
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'Error', message: 'Unable to schedule bill.' }));
    }
  }

  async function handleRunScheduledNow(id) {
    try {
      await apiClient.post(`/customer/scheduled-transfers/${id}/execute`);
      dispatch(
        showToast({
          type: 'success',
          title: 'Scheduled Payment Executed',
          message: 'Settled through Double-Entry Accounting Engine.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Execution Failed',
          message: err.response?.data?.message || 'Unable to run scheduled transfer.',
        })
      );
    }
  }

  async function handleCancelScheduled(id) {
    await apiClient.delete(`/customer/scheduled-transfers/${id}`);
    dispatch(showToast({ type: 'info', title: 'Schedule Cancelled', message: 'Removed from queue.' }));
    reload();
  }

  async function handleSendWire(e) {
    e.preventDefault();
    try {
      const amountMinor = dollarsToMinor(wireForm.amountDollars);
      const fx = FX_RATES[wireForm.currency] || FX_RATES.USD;
      const convertedLabel =
        wireForm.currency !== 'USD'
          ? ` [FX Est: ${fx.symbol}${(Number(wireForm.amountDollars) * fx.rate).toLocaleString(
              undefined,
              { maximumFractionDigits: 2 }
            )} ${wireForm.currency}]`
          : '';

      const res = await apiClient.post('/payments/fedwire', {
        senderAccountId: wireForm.senderAccountId,
        receiverAccountId: wireForm.receiverAccountId,
        amountMinor,
        paymentReference: wireForm.paymentReference,
        description: `${wireForm.description}${convertedLabel}`,
        immediateSettlement: true,
      });
      dispatch(
        showToast({
          type: 'success',
          title: `Wire ${res.data.wire.imadReference} Sent`,
          message: `${formatMinorToUSD(amountMinor)} settled.`,
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Wire Failed',
          message: err.response?.data?.message || 'Unable to execute wire.',
        })
      );
    }
  }

  async function handleSaveWireTemplate() {
    if (!wireForm.templateName.trim()) {
      dispatch(
        showToast({ type: 'error', title: 'Template Name Needed', message: 'Enter a template name.' })
      );
      return;
    }
    const rec = allAccounts.find((a) => a.id === wireForm.receiverAccountId);
    await apiClient.post('/customer/wire-templates', {
      templateName: wireForm.templateName,
      receiverAccountId: wireForm.receiverAccountId,
      receiverName: rec ? `${rec.institutionName} (${rec.accountNumber})` : wireForm.receiverAccountId,
      defaultAmountMinor: dollarsToMinor(wireForm.amountDollars),
      currency: wireForm.currency,
      referenceCode: wireForm.paymentReference,
      description: wireForm.description,
    });
    dispatch(
      showToast({
        type: 'success',
        title: 'Wire Template Saved',
        message: `Saved "${wireForm.templateName}" for 1-click reuse.`,
      })
    );
    setWireForm((w) => ({ ...w, templateName: '' }));
    reload();
  }

  async function handleAchSubmit(e) {
    e.preventDefault();
    try {
      const amountMinor = dollarsToMinor(achForm.amountDollars);
      await apiClient.post('/payments/ach/batches', {
        originatingAccountId: achForm.originatingAccountId,
        receivingAccountId: achForm.receivingAccountId,
        batchType: achForm.batchType,
        secCode: 'PPD',
        effectiveDate: dayjs().add(1, 'day').format('YYYY-MM-DD'),
        processingWindow: 'WINDOW_2_1300',
        entries: [{ individualName: achForm.counterpartyName, amountMinor }],
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'ACH Transfer Settled',
          message: `Processed ${formatMinorToUSD(amountMinor)}.`,
        })
      );
      reload();
    } catch (err) {
      dispatch(showToast({ type: 'error', title: 'ACH Error', message: 'Unable to submit ACH.' }));
    }
  }

  const fxInfo = FX_RATES[wireForm.currency] || FX_RATES.USD;
  const fxConvertedAmount = (Number(wireForm.amountDollars || 0) * fxInfo.rate).toLocaleString(
    undefined,
    { minimumFractionDigits: 2, maximumFractionDigits: 2 }
  );

  return (
    <div className="space-y-6">
      {/* Header + 5-Tab Bar */}
      <div className="bg-white border border-cream-200 rounded-md p-5 space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Pay &amp; Transfer</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Instant P2P send &amp; request, saved bill payees, scheduled recurring transfers, wire
            templates with FX estimator, and Direct Deposit setup
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-cream-200 pt-3">
          {[
            ['P2P', 'Send & Request (P2P)', Users],
            ['BILLPAY', 'Bill Pay & Saved Payees', Receipt],
            ['SCHEDULED', `Scheduled Transfers (${hub.scheduledTransfers.filter((s) => s.status === 'Scheduled').length})`, CalendarClock],
            ['WIRES', 'Wires, Templates & FX', Globe],
            ['ACH', 'ACH & Direct Deposit Form', FileDown],
          ].map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors ${
                tab === key
                  ? 'bg-bank-blue text-white shadow-sm'
                  : 'bg-cream-50 text-slate-700 border border-cream-200 hover:bg-cream-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: P2P SEND & REQUEST MONEY */}
      {tab === 'P2P' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <div className="grid grid-cols-2 gap-2 p-1 rounded bg-cream-100 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setP2pForm({ ...p2pForm, direction: 'SEND' })}
                className={`py-2 rounded ${
                  p2pForm.direction === 'SEND' ? 'bg-white text-bank-blue shadow-sm' : 'text-slate-600'
                }`}
              >
                Send Money
              </button>
              <button
                type="button"
                onClick={() => setP2pForm({ ...p2pForm, direction: 'REQUEST' })}
                className={`py-2 rounded ${
                  p2pForm.direction === 'REQUEST'
                    ? 'bg-white text-bank-blue shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Request Money
              </button>
            </div>

            <form onSubmit={handleP2pSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {p2pForm.direction === 'SEND' ? 'From Account' : 'Deposit To Account'}
                </label>
                <select
                  value={p2pForm.fromAccountId}
                  onChange={(e) => setP2pForm({ ...p2pForm, fromAccountId: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                >
                  {myAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountTitle} (...{a.accountNumber.slice(-4)}) —{' '}
                      {formatMinorToUSD(a.availableBalanceMinor)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Recipient Account Number
                </label>
                <input
                  required
                  type="text"
                  value={p2pForm.recipientAccountNumber}
                  onChange={(e) => setP2pForm({ ...p2pForm, recipientAccountNumber: e.target.value })}
                  placeholder="Enter account number"
                  className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Routing Number
                </label>
                <input
                  required
                  type="text"
                  value={p2pForm.routingNumber}
                  onChange={(e) => setP2pForm({ ...p2pForm, routingNumber: e.target.value })}
                  placeholder="Routing number"
                  className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Recipient Name</label>
                  <input
                    required
                    value={p2pForm.recipientName}
                    onChange={(e) => setP2pForm({ ...p2pForm, recipientName: e.target.value })}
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
                    value={p2pForm.amountDollars}
                    onChange={(e) => setP2pForm({ ...p2pForm, amountDollars: e.target.value })}
                    className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Memo / Note</label>
                <input
                  value={p2pForm.memo}
                  onChange={(e) => setP2pForm({ ...p2pForm, memo: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-bank-blue hover:bg-bank-blueDark text-white font-semibold py-2.5 rounded-md"
              >
                {p2pForm.direction === 'SEND' ? 'Send Payment' : 'Send Money Request'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">P2P Activity &amp; Pending Requests</h3>
            <div className="divide-y divide-cream-200 text-xs">
              {hub.p2pTransfers.map((p) => (
                <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-slate-900">
                      {p.direction === 'SEND' ? `Sent to ${p.recipientName}` : `Request: ${p.senderName} → ${p.recipientName}`}
                    </div>
                    <div className="text-slate-500">
                      {p.memo} • <span className="font-mono">{p.referenceNumber}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="font-mono font-bold text-slate-900">
                      {formatMinorToUSD(p.amountMinor)}
                    </div>
                    <StatusBadge status={p.status} />
                    {p.status === 'Pending' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleP2pRespond(p.id, 'PAY')}
                          className="px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold text-[11px]"
                        >
                          Pay
                        </button>
                        <button
                          onClick={() => handleP2pRespond(p.id, 'DECLINE')}
                          className="px-2.5 py-1 rounded border border-cream-300 text-slate-600 text-[11px]"
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {hub.p2pTransfers.length === 0 && (
                <div className="py-6 text-center text-slate-500">No P2P transfers yet.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BILL PAY & SAVED PAYEES */}
      {tab === 'BILLPAY' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-cream-200 pb-2.5">
              Schedule Recurring or One-Time Bill Payment
            </h3>
            <form onSubmit={handleScheduleBill} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Pay From Account</label>
                <select
                  value={billForm.fromAccountId}
                  onChange={(e) => setBillForm({ ...billForm, fromAccountId: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                >
                  {myAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountTitle} (...{a.accountNumber.slice(-4)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Saved Payee</label>
                <input
                  required
                  list="saved-payees-list"
                  value={billForm.toLabel}
                  onChange={(e) => setBillForm({ ...billForm, toLabel: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2"
                />
                <datalist id="saved-payees-list">
                  {hub.savedPayees.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount ($)</label>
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
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Frequency</label>
                  <select
                    value={billForm.frequency}
                    onChange={(e) => setBillForm({ ...billForm, frequency: e.target.value })}
                    className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                  >
                    <option value="ONE_TIME">One-Time</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly Autopay</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">First Date</label>
                  <input
                    type="date"
                    value={billForm.nextRunDate}
                    onChange={(e) => setBillForm({ ...billForm, nextRunDate: e.target.value })}
                    className="w-full border border-cream-300 rounded px-3 py-2"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full bg-bank-blue hover:bg-bank-blueDark text-white font-semibold py-2.5 rounded-md"
              >
                Save Scheduled Bill Payment
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-cream-200 pb-2.5">
              Saved Payees Directory
            </h3>
            <form onSubmit={handleAddPayee} className="grid grid-cols-12 gap-2 text-xs">
              <input
                required
                placeholder="New payee name..."
                value={payeeForm.name}
                onChange={(e) => setPayeeForm({ ...payeeForm, name: e.target.value })}
                className="col-span-5 border border-cream-300 rounded px-2.5 py-2"
              />
              <select
                value={payeeForm.category}
                onChange={(e) => setPayeeForm({ ...payeeForm, category: e.target.value })}
                className="col-span-4 border border-cream-300 rounded px-2 py-2 bg-white"
              >
                <option>Utilities</option>
                <option>Rent/Mortgage</option>
                <option>Credit Card</option>
                <option>Telecom</option>
                <option>Vendor</option>
              </select>
              <button
                type="submit"
                className="col-span-3 bg-bank-blue text-white font-semibold rounded px-2 py-2"
              >
                + Save
              </button>
            </form>

            <div className="divide-y divide-cream-200 text-xs">
              {hub.savedPayees.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{p.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {p.category} • Acct •••• {p.accountEnding}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBillForm((b) => ({ ...b, toLabel: p.name }))}
                      className="text-bank-blue font-semibold hover:underline"
                    >
                      Select
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.delete(`/customer/payees/${p.id}`);
                        reload();
                      }}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SCHEDULED & RECURRING TRANSFERS */}
      {tab === 'SCHEDULED' && (
        <div className="bg-white border border-cream-200 rounded-md p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Scheduled &amp; Future-Dated Transfers
            </h3>
            <button
              onClick={() => setTab('BILLPAY')}
              className="text-xs font-semibold text-bank-blue hover:underline"
            >
              + Schedule New Payment
            </button>
          </div>
          <div className="overflow-x-auto border border-cream-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-cream-50 text-slate-700 uppercase font-semibold border-b border-cream-200">
                <tr>
                  <th className="px-3 py-2.5">Schedule #</th>
                  <th className="px-3 py-2.5">Payee / Destination</th>
                  <th className="px-3 py-2.5">Frequency</th>
                  <th className="px-3 py-2.5">Next Date</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {hub.scheduledTransfers.map((s) => (
                  <tr key={s.id} className="hover:bg-cream-50/70">
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-900">
                      {s.scheduleNumber}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{s.toLabel}</div>
                      <div className="text-[11px] text-slate-500">{s.memo}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">{s.frequency}</td>
                    <td className="px-3 py-2.5 font-mono">{s.nextRunDate}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold">
                      {formatMinorToUSD(s.amountMinor)}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="px-3 py-2.5 text-right space-x-1.5">
                      {s.status === 'Scheduled' && (
                        <>
                          <button
                            onClick={() => handleRunScheduledNow(s.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold text-[11px]"
                          >
                            <Play className="w-3 h-3" /> Pay Now
                          </button>
                          <button
                            onClick={() => handleCancelScheduled(s.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-200 text-red-700 bg-red-50 text-[11px] font-semibold"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: WIRE TRANSFERS, SAVED TEMPLATES & INTERNATIONAL FX ESTIMATOR */}
      {tab === 'WIRES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-cream-200 pb-2.5">
              Domestic &amp; International Wire Transfer + FX Estimator
            </h3>
            <form onSubmit={handleSendWire} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">From Account</label>
                <select
                  value={wireForm.senderAccountId}
                  onChange={(e) => setWireForm({ ...wireForm, senderAccountId: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                >
                  {myAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountTitle} (...{a.accountNumber.slice(-4)}) —{' '}
                      {formatMinorToUSD(a.availableBalanceMinor)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Recipient Account</label>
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
                  <label className="block font-semibold text-slate-700 mb-1">Send Amount (USD)</label>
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
                  <label className="block font-semibold text-slate-700 mb-1">
                    Recipient Currency (FX)
                  </label>
                  <select
                    value={wireForm.currency}
                    onChange={(e) => setWireForm({ ...wireForm, currency: e.target.value })}
                    className="w-full border border-cream-300 rounded px-3 py-2 bg-white font-mono"
                  >
                    {Object.keys(FX_RATES).map((cur) => (
                      <option key={cur} value={cur}>
                        {cur} (1 USD = {FX_RATES[cur].rate} {cur})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Live International FX Preview Box */}
              <div className="p-3.5 rounded bg-cream-50 border border-cream-200 flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-slate-500">Estimated Recipient Receives</div>
                  <div className="text-lg font-bold text-bank-blue font-mono">
                    {fxInfo.symbol}
                    {fxConvertedAmount} {wireForm.currency}
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-500">
                  <div>Rate: 1 USD = {fxInfo.rate} {wireForm.currency}</div>
                  <div>Estimated Wire Fee: ${fxInfo.feeUsd}.00</div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description / Memo</label>
                <input
                  required
                  value={wireForm.description}
                  onChange={(e) => setWireForm({ ...wireForm, description: e.target.value })}
                  className="w-full border border-cream-300 rounded px-3 py-2"
                />
              </div>

              {/* Save as Template Inline */}
              <div className="flex items-center gap-2 pt-1">
                <input
                  placeholder="Optional: Name to save as reusable template..."
                  value={wireForm.templateName}
                  onChange={(e) => setWireForm({ ...wireForm, templateName: e.target.value })}
                  className="flex-1 border border-cream-300 rounded px-3 py-2"
                />
                <button
                  type="button"
                  onClick={handleSaveWireTemplate}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded border border-cream-300 bg-cream-50 hover:bg-cream-100 font-semibold text-slate-700"
                >
                  <Bookmark className="w-3.5 h-3.5 text-bank-blue" /> Save Template
                </button>
              </div>

              <button
                type="submit"
                className="w-full bg-bank-blue hover:bg-bank-blueDark text-white font-semibold py-2.5 rounded-md"
              >
                Send Wire Transfer Now
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 space-y-5">
            {/* Saved Wire Templates */}
            <div className="bg-white border border-cream-200 rounded-md p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Saved Wire Templates</h3>
              {hub.wireTemplates.length === 0 ? (
                <div className="text-xs text-slate-500">No saved wire templates yet.</div>
              ) : (
                <div className="divide-y divide-cream-200 text-xs">
                  {hub.wireTemplates.map((t) => (
                    <div key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900">{t.templateName}</div>
                        <div className="text-[11px] text-slate-500">
                          {t.receiverName} • {formatMinorToUSD(t.defaultAmountMinor)} ({t.currency})
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setWireForm((w) => ({
                              ...w,
                              receiverAccountId: t.receiverAccountId,
                              amountDollars: String(Math.round(Number(t.defaultAmountMinor || 0) / 100)),
                              currency: t.currency || 'USD',
                              paymentReference: t.referenceCode || 'WIRE-TPL',
                              description: t.description || t.templateName,
                            }))
                          }
                          className="px-2.5 py-1 rounded bg-bank-blueSoft text-bank-blue font-semibold"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiClient.delete(`/customer/wire-templates/${t.id}`);
                            reload();
                          }}
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Wires */}
            <div className="bg-white border border-cream-200 rounded-md p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Recent Wires</h3>
              <div className="divide-y divide-cream-200 text-xs">
                {wires.slice(0, 5).map((w) => (
                  <div key={w.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-mono font-semibold text-slate-900">{w.imadReference}</div>
                      <div className="text-[11px] text-slate-500">{w.receiverInstitutionName}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold">{formatMinorToUSD(w.amountMinor)}</span>
                      <PdfDownloadButton
                        type="transaction-receipt"
                        id={w.transactionId || w.id}
                        label="Receipt"
                        compact
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: ACH & PRE-FILLED DIRECT DEPOSIT SETUP FORM */}
      {tab === 'ACH' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-cream-200 pb-2.5">
              Pre-Filled Direct Deposit Setup Forms (PDF)
            </h3>
            <p className="text-xs text-slate-600">
              Download a ready-to-sign Direct Deposit Authorization form pre-filled with your
              account and routing details to share with your employer or payer.
            </p>
            <div className="space-y-2.5">
              {myAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="p-3.5 rounded bg-cream-50 border border-cream-200 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">{acc.accountTitle}</div>
                    <div className="font-mono text-[11px] text-slate-500">{acc.accountNumber}</div>
                  </div>
                  <PdfDownloadButton
                    type="direct-deposit-form"
                    id={acc.id}
                    label="Download Direct Deposit PDF"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-cream-200 pb-2.5">
              Originate ACH Batch Transfer
            </h3>
            <form onSubmit={handleAchSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">From Account</label>
                <select
                  value={achForm.originatingAccountId}
                  onChange={(e) =>
                    setAchForm({ ...achForm, originatingAccountId: e.target.value })
                  }
                  className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                >
                  {myAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountTitle} ({a.accountNumber})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">To Account</label>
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
                  <label className="block font-semibold text-slate-700 mb-1">ACH Direction</label>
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
                    min="1"
                    value={achForm.amountDollars}
                    onChange={(e) => setAchForm({ ...achForm, amountDollars: e.target.value })}
                    className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full bg-bank-blue hover:bg-bank-blueDark text-white font-semibold py-2.5 rounded-md"
              >
                Submit ACH Transfer
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// LOAN CALCULATORS (PERSONAL, AUTO, MORTGAGE) & INSTANT PRE-QUALIFICATION
// ============================================================================
export function CustomerLoansPrequalPage() {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const [loanCategory, setLoanCategory] = useState('PERSONAL'); // PERSONAL | AUTO | MORTGAGE
  const [amountDollars, setAmountDollars] = useState('25000');
  const [downPaymentDollars, setDownPaymentDollars] = useState('0');
  const [aprPercent, setAprPercent] = useState('7.49');
  const [termMonths, setTermMonths] = useState('36');
  const [annualIncomeDollars, setAnnualIncomeDollars] = useState('120000');
  const [creditTier, setCreditTier] = useState('EXCELLENT');

  const [prequals, setPrequals] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loans, setLoans] = useState([]);
  const [requests, setRequests] = useState([]);

  const reload = useCallback(async () => {
    try {
      const instId = user?.institutionId || 'inst_01_meridian';
      const [pRes, dRes] = await Promise.all([
        apiClient.get('/customer/loan-prequal', { params: { institutionId: instId } }),
        apiClient.get('/dashboard/customer', { params: { institutionId: instId } }),
      ]);
      setPrequals(pRes.data.prequalifications || []);
      setAccounts(dRes.data.accounts || []);
      setLoans(dRes.data.discountWindowLoans || []);
      setRequests(dRes.data.discountWindowRequests || []);
    } catch (err) {
      // ignore
    }
  }, [user?.institutionId]);

  useEffect(() => {
    reload();
  }, [reload]);

  function switchCategory(cat) {
    setLoanCategory(cat);
    if (cat === 'PERSONAL') {
      setAmountDollars('25000');
      setDownPaymentDollars('0');
      setAprPercent('7.49');
      setTermMonths('36');
    } else if (cat === 'AUTO') {
      setAmountDollars('38000');
      setDownPaymentDollars('5000');
      setAprPercent('5.89');
      setTermMonths('60');
    } else {
      setAmountDollars('420000');
      setDownPaymentDollars('84000');
      setAprPercent('6.15');
      setTermMonths('360');
    }
  }

  // Live Amortization Math
  const calc = useMemo(() => {
    const gross = Math.max(0, Number(amountDollars || 0));
    const down = loanCategory === 'PERSONAL' ? 0 : Math.max(0, Number(downPaymentDollars || 0));
    const principal = Math.max(100, gross - down);
    const n = Math.max(1, Number(termMonths || 12));
    const r = Math.max(0, Number(aprPercent || 0)) / 100 / 12;

    let monthly = principal / n;
    if (r > 0) {
      const factor = Math.pow(1 + r, n);
      monthly = (principal * (r * factor)) / (factor - 1);
    }

    const totalCost = monthly * n;
    const totalInterest = Math.max(0, totalCost - principal);

    // First 6 months schedule preview
    const schedule = [];
    let bal = principal;
    for (let m = 1; m <= Math.min(6, n); m++) {
      const interest = bal * r;
      const princPaid = Math.min(bal, monthly - interest);
      bal = Math.max(0, bal - princPaid);
      schedule.push({ month: m, payment: monthly, principal: princPaid, interest, balance: bal });
    }

    return { principal, monthly, totalInterest, totalCost, schedule };
  }, [amountDollars, downPaymentDollars, aprPercent, termMonths, loanCategory]);

  async function handleCheckPrequal(e) {
    e.preventDefault();
    try {
      const res = await apiClient.post('/customer/loan-prequal', {
        loanCategory,
        requestedAmountMinor: dollarsToMinor(amountDollars),
        downPaymentMinor:
          loanCategory === 'PERSONAL' ? 0 : dollarsToMinor(downPaymentDollars),
        termMonths: Number(termMonths),
        annualIncomeMinor: dollarsToMinor(annualIncomeDollars),
        creditTier,
      });
      dispatch(
        showToast({
          type: 'success',
          title: `Result: ${res.data.prequalification.decision}`,
          message: `Estimated ${(res.data.prequalification.estimatedAprBps / 100).toFixed(
            2
          )}% APR • ${formatMinorToUSD(res.data.prequalification.estimatedMonthlyPaymentMinor)}/mo.`,
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({ type: 'error', title: 'Error', message: 'Unable to check pre-qualification.' })
      );
    }
  }

  async function handleApplyOffer(offerId) {
    if (!accounts[0]) return;
    try {
      await apiClient.post(`/customer/loan-prequal/${offerId}/apply`, {
        reserveAccountId: accounts[0].id,
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'Loan Application Submitted',
          message: 'Your pre-qualified offer has been sent for Admin approval.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({ type: 'error', title: 'Application Error', message: 'Unable to apply.' })
      );
    }
  }

  async function handleRepayLoan(loanId) {
    try {
      await apiClient.post(`/discount-window/loans/${loanId}/repay`);
      dispatch(
        showToast({
          type: 'success',
          title: 'Loan Payment Processed',
          message: 'Settled via Double-Entry Accounting Engine.',
        })
      );
      reload();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Repayment Failed',
          message: err.response?.data?.message || 'Unable to process repayment.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Loan Type Tabs */}
      <div className="bg-white border border-cream-200 rounded-md p-5 space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Borrow Money — Loan Calculators &amp; Instant Pre-Qualification
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Estimate monthly payments for Personal Loans, Auto Loans, and Mortgages, check instant
            pre-qualification, and manage active loans
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-cream-200 pt-3">
          {[
            ['PERSONAL', 'Personal Loan', Wallet],
            ['AUTO', 'Auto Loan', Car],
            ['MORTGAGE', 'Home Mortgage', Home],
          ].map(([cat, label, Icon]) => (
            <button
              key={cat}
              type="button"
              onClick={() => switchCategory(cat)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors ${
                loanCategory === cat
                  ? 'bg-bank-blue text-white shadow-sm'
                  : 'bg-cream-50 text-slate-700 border border-cream-200 hover:bg-cream-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Calculator + Instant Pre-Qualification Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Interactive Inputs + Pre-Qualification Form */}
        <form
          onSubmit={handleCheckPrequal}
          className="lg:col-span-5 bg-white border border-cream-200 rounded-md p-5 space-y-4 text-xs"
        >
          <div className="flex items-center gap-2 border-b border-cream-200 pb-2.5">
            <Calculator className="w-4 h-4 text-bank-blue" />
            <h2 className="text-sm font-bold text-slate-900">
              {loanCategory === 'PERSONAL'
                ? 'Personal Loan Calculator'
                : loanCategory === 'AUTO'
                ? 'Auto Loan Calculator'
                : 'Mortgage Calculator'}
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {loanCategory === 'MORTGAGE'
                  ? 'Home Price ($)'
                  : loanCategory === 'AUTO'
                  ? 'Vehicle Price ($)'
                  : 'Loan Amount ($)'}
              </label>
              <input
                type="number"
                min="1000"
                step="500"
                value={amountDollars}
                onChange={(e) => setAmountDollars(e.target.value)}
                className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
              />
            </div>

            {loanCategory !== 'PERSONAL' ? (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Down Payment ($)</label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={downPaymentDollars}
                  onChange={(e) => setDownPaymentDollars(e.target.value)}
                  className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                />
              </div>
            ) : (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Estimated APR (%)</label>
                <input
                  type="number"
                  min="0"
                  max="35"
                  step="0.05"
                  value={aprPercent}
                  onChange={(e) => setAprPercent(e.target.value)}
                  className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            {loanCategory !== 'PERSONAL' && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Estimated APR (%)</label>
                <input
                  type="number"
                  min="0"
                  max="35"
                  step="0.05"
                  value={aprPercent}
                  onChange={(e) => setAprPercent(e.target.value)}
                  className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                />
              </div>
            )}
            <div className={loanCategory === 'PERSONAL' ? 'col-span-2' : ''}>
              <label className="block font-semibold text-slate-700 mb-1">Loan Term</label>
              <select
                value={termMonths}
                onChange={(e) => setTermMonths(e.target.value)}
                className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
              >
                {loanCategory === 'MORTGAGE' ? (
                  <>
                    <option value="180">15 Years (180 months)</option>
                    <option value="240">20 Years (240 months)</option>
                    <option value="360">30 Years (360 months)</option>
                  </>
                ) : (
                  <>
                    <option value="24">24 Months (2 Years)</option>
                    <option value="36">36 Months (3 Years)</option>
                    <option value="48">48 Months (4 Years)</option>
                    <option value="60">60 Months (5 Years)</option>
                    <option value="72">72 Months (6 Years)</option>
                  </>
                )}
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-cream-200 space-y-3">
            <div className="font-bold text-slate-800 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-bank-blue" />
              <span>Instant Pre-Qualification Check (No Credit Impact)</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Annual Gross Income ($)
                </label>
                <input
                  required
                  type="number"
                  min="10000"
                  value={annualIncomeDollars}
                  onChange={(e) => setAnnualIncomeDollars(e.target.value)}
                  className="w-full border border-cream-300 rounded px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Credit Score Tier</label>
                <select
                  value={creditTier}
                  onChange={(e) => setCreditTier(e.target.value)}
                  className="w-full border border-cream-300 rounded px-3 py-2 bg-white"
                >
                  <option value="EXCELLENT">Excellent (760+)</option>
                  <option value="GOOD">Good (700 – 759)</option>
                  <option value="FAIR">Fair (640 – 699)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="w-full bg-bank-blue hover:bg-bank-blueDark text-white font-semibold py-2.5 rounded-md shadow-sm"
            >
              Check Instant Pre-Qualification
            </button>
          </div>
        </form>

        {/* Right: Live Payment Breakdown + Amortization Preview */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white border border-cream-200 rounded-md p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-lg bg-bank-blueSoft/70 border border-bank-blue/25">
                <div className="text-[11px] font-semibold uppercase text-bank-blue">
                  Est. Monthly Payment
                </div>
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                  ${calc.monthly.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-cream-50 border border-cream-200">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  Total Interest
                </div>
                <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                  ${calc.totalInterest.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-cream-50 border border-cream-200">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  Total Loan Cost
                </div>
                <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                  ${calc.totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                First 6 Months Amortization Schedule Preview
              </h3>
              <div className="overflow-x-auto border border-cream-200 rounded">
                <table className="w-full text-xs text-left">
                  <thead className="bg-cream-50 text-slate-600 uppercase font-semibold border-b border-cream-200">
                    <tr>
                      <th className="px-3 py-2">Month</th>
                      <th className="px-3 py-2 text-right">Payment</th>
                      <th className="px-3 py-2 text-right">Principal</th>
                      <th className="px-3 py-2 text-right">Interest</th>
                      <th className="px-3 py-2 text-right">Remaining Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200 font-mono">
                    {calc.schedule.map((row) => (
                      <tr key={row.month}>
                        <td className="px-3 py-2 font-semibold text-slate-700">Month {row.month}</td>
                        <td className="px-3 py-2 text-right">${row.payment.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right text-emerald-700">
                          ${row.principal.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-600">
                          ${row.interest.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">
                          ${row.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Saved Pre-Qualification Offers */}
          <div className="bg-white border border-cream-200 rounded-md p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Your Pre-Qualification Offers</h3>
            {prequals.length === 0 ? (
              <div className="text-xs text-slate-500 py-2">
                Click <strong>Check Instant Pre-Qualification</strong> to generate a tailored rate
                offer.
              </div>
            ) : (
              <div className="divide-y divide-cream-200 text-xs">
                {prequals.slice(0, 5).map((offer) => (
                  <div
                    key={offer.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">
                          {offer.loanCategory} LOAN — {formatMinorToUSD(offer.principalMinor)}
                        </span>
                        <StatusBadge
                          status={offer.decision === 'Pre-Qualified' ? 'Approved' : 'Under Review'}
                        />
                      </div>
                      <div className="text-slate-500 mt-0.5">
                        {(offer.estimatedAprBps / 100).toFixed(2)}% APR • {offer.termMonths} months
                        • Est. {formatMinorToUSD(offer.estimatedMonthlyPaymentMinor)}/mo
                      </div>
                    </div>
                    <div>
                      {offer.status === 'Offered' ? (
                        <button
                          onClick={() => handleApplyOffer(offer.id)}
                          className="px-3.5 py-1.5 rounded bg-bank-blue hover:bg-bank-blueDark text-white font-semibold"
                        >
                          Apply Now
                        </button>
                      ) : (
                        <StatusBadge status={offer.status} />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Existing Active Loans & Applications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-cream-200 rounded-md p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Active &amp; Paid Loans</h3>
          <div className="overflow-x-auto border border-cream-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-cream-50 text-slate-600 uppercase font-semibold border-b border-cream-200">
                <tr>
                  <th className="px-3 py-2">Loan #</th>
                  <th className="px-3 py-2 text-right">Outstanding</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {loans.map((l) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2 font-mono font-bold text-slate-900">{l.loanNumber}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">
                      {formatMinorToUSD(l.outstandingBalanceMinor)}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={l.status} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      {l.status === 'Active' ? (
                        <button
                          onClick={() => handleRepayLoan(l.id)}
                          className="px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold text-[11px]"
                        >
                          Make a Payment
                        </button>
                      ) : (
                        <PdfDownloadButton type="lending-summary" id={l.id} label="PDF" compact />
                      )}
                    </td>
                  </tr>
                ))}
                {loans.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-4 text-center text-slate-500">
                      No active loans.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-cream-200 rounded-md p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Submitted Loan Applications</h3>
          <div className="overflow-x-auto border border-cream-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-cream-50 text-slate-600 uppercase font-semibold border-b border-cream-200">
                <tr>
                  <th className="px-3 py-2">Application #</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-mono font-semibold">{r.requestNumber}</td>
                    <td className="px-3 py-2">{r.facilityType}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">
                      {formatMinorToUSD(r.requestedAmountMinor)}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
                {requests.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-4 text-center text-slate-500">
                      No submitted loan applications yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

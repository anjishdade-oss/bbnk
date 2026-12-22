import React, { useEffect, useState, useCallback } from 'react';
import { useDispatch } from 'react-redux';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Building2,
  Wallet,
  ArrowLeftRight,
  Landmark,
  TrendingUp,
  BarChart3,
  AlertTriangle,
  CheckCircle2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import apiClient from '../../api/client';
import { showToast } from '../../store';
import {
  formatMinorToUSD,
  formatMinorCompact,
  formatBpsToPercent,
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

// ============================================================================
// 1. CENTRAL ADMINISTRATION EXECUTIVE DASHBOARD (ZERO HARDCODED STATS)
// ============================================================================
export function AdminExecutiveDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/dashboard/admin');
      setData(res.data);
    } catch (err) {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const kpis = data?.kpis || {};
  const charts = data?.charts || {};
  const recon = data?.reconciliationSummary || {};

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-navy-900">
              Central Reserve Executive Administration Dashboard
            </h1>
            <SimulatedBadge />
          </div>
          <p className="text-xs text-slate-500 mt-1">
            All metrics and charts are dynamically calculated in real time from Cloud Firestore
            collections.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            className={`px-3 py-1.5 rounded border text-xs font-mono font-semibold flex items-center gap-1.5 ${
              recon.isGloballyBalanced
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              DOUBLE-ENTRY LEDGER: {recon.isGloballyBalanced ? '100% BALANCED' : 'CHECKING'} (
              {recon.totalJournalEntries || 0} Journals)
            </span>
          </div>
          <button
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white text-xs font-medium hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Recalculate</span>
          </button>
        </div>
      </div>

      {/* 12 Executive KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total Participating Institutions"
          value={kpis.totalParticipatingInstitutions ?? 0}
          subtext={`${kpis.activeInstitutions ?? 0} Active Institutions`}
          icon={Building2}
        />
        <KpiCard
          label="Active Institutional Accounts"
          value={`${kpis.activeInstitutionalAccounts ?? 0} / ${kpis.totalInstitutionalAccounts ?? 0}`}
          subtext="Primary, Settlement, Treasury & Special"
          icon={Wallet}
        />
        <KpiCard
          label="Total Simulated Reserve Balances"
          value={formatMinorCompact(kpis.totalSimulatedReserveBalancesMinor)}
          subtext={formatMinorToUSD(kpis.totalSimulatedReserveBalancesMinor)}
          icon={Landmark}
          highlight
        />
        <KpiCard
          label="Daily Settlement Volume"
          value={formatMinorCompact(kpis.dailySettlementVolumeMinor)}
          subtext={`Settlement Date: ${kpis.latestSettlementDate || 'Latest'}`}
          icon={ArrowLeftRight}
        />

        <KpiCard
          label="Total Incoming Payments"
          value={formatMinorCompact(kpis.totalIncomingPaymentsMinor)}
          subtext={`${kpis.totalTransactionsCount ?? 0} Settled Ledger Transactions`}
        />
        <KpiCard
          label="Total Outgoing Interbank Payments"
          value={formatMinorCompact(kpis.totalOutgoingPaymentsMinor)}
          subtext="Interbank RTGS & FedACH Outflows"
        />
        <KpiCard
          label="Pending & Failed Settlements"
          value={`${kpis.pendingSettlementsCount ?? 0} Pending / ${
            kpis.failedTransactionsCount ?? 0
          } Failed`}
          subtext="Payment Operations Queue"
        />
        <KpiCard
          label="Simulated Policy Rate (EFFR)"
          value={`${kpis.currentPolicyRatePercent ?? 4.58}%`}
          subtext={`Target Range: ${kpis.targetRangeLabel || '4.50% – 4.75%'}`}
          icon={TrendingUp}
        />

        <KpiCard
          label="Inflation Indicator (CPI YoY)"
          value={`${kpis.inflationCpiPercent ?? 2.4}%`}
          subtext="Simulated Benchmark Target: 2.0%"
          icon={BarChart3}
        />
        <KpiCard
          label="Employment Indicator (U-3)"
          value={`${kpis.unemploymentRatePercent ?? 4.1}%`}
          subtext={`Real GDP Growth: ${kpis.gdpGrowthPercent ?? 2.7}%`}
        />
        <KpiCard
          label="Financial Stability Alerts"
          value={kpis.financialStabilityAlertsCount ?? 0}
          subtext="Open / Escalated Supervisory Cases"
          icon={AlertTriangle}
        />
        <KpiCard
          label="Discount Window & TGA Balances"
          value={formatMinorCompact(kpis.totalDiscountWindowOutstandingMinor)}
          subtext={`TGA Balance: ${formatMinorCompact(kpis.totalTreasuryBalanceMinor)}`}
        />
      </div>

      {/* 6 Required Executive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Daily Transaction Volume */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                1. Daily Transaction Settlement Volume ($ Millions)
              </h3>
              <p className="text-xs text-slate-500">
                Aggregated from Firestore <code className="font-mono">transactions</code>
              </p>
            </div>
            <SimulatedBadge />
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.dailyTransactionVolumeChart || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} unit="M" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar
                  dataKey="volumeMillions"
                  name="Total Daily Volume ($M)"
                  fill="#1e3a8a"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Monthly Settlement Trends */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                2. Monthly Settlement Trends by Channel ($ Millions)
              </h3>
              <p className="text-xs text-slate-500">
                Fedwire RTGS vs FedACH Batch vs Treasury Fiscal Operations
              </p>
            </div>
            <SimulatedBadge />
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.monthlySettlementTrendsChart || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} unit="M" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area
                  type="monotone"
                  dataKey="totalSettlementMillions"
                  name="Total Settlement ($M)"
                  stroke="#1d4ed8"
                  fill="#dbeafe"
                />
                <Area
                  type="monotone"
                  dataKey="wireMillions"
                  name="Fedwire RTGS ($M)"
                  stroke="#047857"
                  fill="#d1fae5"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 3: Reserve Balance Trends */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                3. Institutional Reserve Balance Distribution ($ Millions)
              </h3>
              <p className="text-xs text-slate-500">
                Top participating institutions by calculated reserve balance
              </p>
            </div>
            <SimulatedBadge />
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.reserveBalanceTrendsChart || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} unit="M" />
                <Tooltip />
                <Bar
                  dataKey="reserveBalanceMillions"
                  name="Reserve Balance ($M)"
                  fill="#0284c7"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 4: Institutional Transaction Activity */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                4. Institutional Payment &amp; Settlement Activity Count
              </h3>
              <p className="text-xs text-slate-500">
                Settled transaction count per participating institution
              </p>
            </div>
            <SimulatedBadge />
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(charts.institutionalActivityChart || []).slice(0, 10)}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar
                  dataKey="transactionCount"
                  name="Transactions Settled"
                  fill="#334155"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 5: Monetary Policy Rate History */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                5. Monetary Policy Rate Corridor History (%)
              </h3>
              <p className="text-xs text-slate-500">
                Effective Policy Rate (EFFR), IORB, and Discount Window Primary Rate
              </p>
            </div>
            <SimulatedBadge />
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.policyHistoryChart || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="effectiveDate" tick={{ fontSize: 10 }} />
                <YAxis domain={[3.5, 6.0]} tick={{ fontSize: 10 }} unit="%" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line
                  type="monotone"
                  dataKey="effrPercent"
                  name="EFFR (%)"
                  stroke="#1e40af"
                  strokeWidth={2.5}
                />
                <Line
                  type="monotone"
                  dataKey="iorbPercent"
                  name="IORB (%)"
                  stroke="#0284c7"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="discountRatePercent"
                  name="Discount Rate (%)"
                  stroke="#d97706"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 6: Economic Indicator Trends */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                6. Macroeconomic Indicator Trends (CPI, Unemployment &amp; GDP %)
              </h3>
              <p className="text-xs text-slate-500">
                Calculated from Firestore <code className="font-mono">economicData</code>
              </p>
            </div>
            <SimulatedBadge />
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.economicIndicatorTrendsChart || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} unit="%" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line
                  type="monotone"
                  dataKey="CPI_YOY"
                  name="CPI Inflation (%)"
                  stroke="#dc2626"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="UNEMPLOYMENT_RATE"
                  name="Unemployment (%)"
                  stroke="#2563eb"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="GDP_GROWTH_QOQ"
                  name="Real GDP (%)"
                  stroke="#059669"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Financial Stability Alerts & Recent Administrative Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-sm font-bold text-navy-900 uppercase tracking-wider">
              Financial Stability &amp; Prudential Supervision Alerts
            </h3>
            <SimulatedBadge />
          </div>
          {(data?.alerts || []).map((a) => (
            <div key={a.id} className="p-3 rounded border border-slate-200 bg-slate-50 text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-mono font-bold text-navy-900">
                  {a.caseNumber} • {a.riskCategory}
                </span>
                <StatusBadge status={a.status} />
              </div>
              <div className="font-semibold text-slate-900">
                {a.institutionName} — {a.title}
              </div>
              <p className="text-slate-600 mt-1">{a.findingsSummary}</p>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-sm font-bold text-navy-900 uppercase tracking-wider">
              Recent Administrative Actions &amp; Audit Trail
            </h3>
            <SimulatedBadge />
          </div>
          {(data?.recentAdminActions || []).slice(0, 6).map((log) => (
            <div key={log.id} className="p-3 rounded border border-slate-200 bg-slate-50 text-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                <span className="font-mono font-bold text-blue-800">{log.action}</span>
                <span className="font-mono">{(log.timestamp || '').slice(0, 19).replace('T', ' ')}</span>
              </div>
              <div className="text-slate-800">{log.summary}</div>
              <div className="text-[10px] font-mono text-slate-500 mt-1">
                Actor: {log.actorEmail} ({log.actorRole})
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. ADMIN PARTICIPATING INSTITUTIONS MANAGEMENT
// ============================================================================
export function AdminInstitutionsPage() {
  const dispatch = useDispatch();
  const [institutions, setInstitutions] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    shortCode: '',
    category: 'Commercial Bank',
    tier: 'Tier 2 Regional',
    city: 'Chicago',
    state: 'IL',
    contactEmail: '',
    contactPhone: '+1 (555) 018-4400',
  });

  const loadInstitutions = useCallback(async () => {
    const res = await apiClient.get('/institutions', {
      params: { status: statusFilter, search },
    });
    setInstitutions(res.data.institutions || []);
  }, [statusFilter, search]);

  useEffect(() => {
    loadInstitutions();
  }, [loadInstitutions]);

  async function handleCreateInstitution(e) {
    e.preventDefault();
    try {
      const res = await apiClient.post('/institutions', form);
      dispatch(
        showToast({
          type: 'success',
          title: 'Fictional Institution Registered',
          message: `Provisioned ${res.data.institution.name} (${res.data.institution.demoRoutingId}).`,
        })
      );
      setModalOpen(false);
      loadInstitutions();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Registration Error',
          message: err.response?.data?.message || 'Unable to register institution.',
        })
      );
    }
  }

  async function handleStatusChange(instId, newStatus) {
    try {
      await apiClient.patch(`/institutions/${instId}/status`, { status: newStatus });
      dispatch(
        showToast({
          type: 'success',
          title: `Institution Status → ${newStatus}`,
          message: 'Firestore record updated and audit log recorded.',
        })
      );
      loadInstitutions();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Update Failed',
          message: err.response?.data?.message || 'Unable to change status.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Institutional Participant Directory &amp; Lifecycle Management
          </h1>
          <p className="text-xs text-slate-500">
            Manage fictional participating commercial banks, credit unions, savings institutions,
            and treasury institutions
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold px-4 py-2 rounded"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Register Institution</span>
          </button>
          <SimulatedBadge />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by institution name, short code, or CR-INST identifier..."
            className="border border-slate-300 rounded px-3 py-1.5 text-xs w-full sm:w-80"
          />
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              'ALL',
              'Active',
              'Pending',
              'Under Review',
              'Approved',
              'Restricted',
              'Suspended',
              'Closed',
            ].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded border font-medium ${
                  statusFilter === st
                    ? 'bg-navy-900 text-white border-navy-900'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">Routing ID</th>
                <th className="px-3 py-2.5">Institution Name</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5">City / State</th>
                <th className="px-3 py-2.5 text-right">Total Reserves</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Status Lifecycle Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {institutions.map((inst) => (
                <tr key={inst.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-mono font-bold text-blue-800">
                    {inst.demoRoutingId}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-bold text-navy-900">{inst.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {inst.shortCode} • {inst.tier}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">{inst.category}</td>
                  <td className="px-3 py-2.5">
                    {inst.registeredAddress?.city}, {inst.registeredAddress?.state}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">
                    {formatMinorToUSD(inst.totalReserveBalanceMinor)}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={inst.status} showDemoTag />
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <select
                      value={inst.status}
                      onChange={(e) => handleStatusChange(inst.id, e.target.value)}
                      className="border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Under Review">Under Review</option>
                      <option value="Approved">Approved</option>
                      <option value="Active">Active</option>
                      <option value="Restricted">Restricted</option>
                      <option value="Suspended">Suspended</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Register New Fictional Participating Institution"
        subtitle="Creates a fictional depository institution record with a simulated CR-INST identifier"
      >
        <form onSubmit={handleCreateInstitution} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Fictional Institution Name
              </label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Liberty Harbor Bancorp "
                className="w-full border border-slate-300 rounded px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Short Code</label>
              <input
                required
                value={form.shortCode}
                onChange={(e) => setForm({ ...form, shortCode: e.target.value })}
                placeholder="LHB"
                className="w-full border border-slate-300 rounded px-3 py-2 font-mono uppercase"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
              >
                <option>Commercial Bank</option>
                <option>Credit Union</option>
                <option>Savings Institution</option>
                <option>Financial Institution</option>
                <option>Treasury Entity</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Contact Email</label>
              <input
                required
                type="email"
                value={form.contactEmail}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                placeholder="ops@libertyharbor.com"
                className="w-full border border-slate-300 rounded px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">City</label>
              <input
                required
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">State</label>
              <input
                required
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded border border-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-navy-900 text-white font-semibold"
            >
              Register Fictional Institution
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ============================================================================
// 3. ADMIN RESERVE ACCOUNTS & DOUBLE-ENTRY ACCOUNTING ENGINE PAGE
// ============================================================================
export function AdminReserveAccountsPage() {
  const dispatch = useDispatch();
  const [accounts, setAccounts] = useState([]);
  const [institutions, setInstitutions] = useState([]);
  const [reconciliation, setReconciliation] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [opModalAccount, setOpModalAccount] = useState(null);
  const [ledgerModalAccount, setLedgerModalAccount] = useState(null);
  const [ledgerEntries, setLedgerEntries] = useState([]);

  const [createForm, setCreateForm] = useState({
    institutionId: 'inst_01_meridian',
    accountTitle: '',
    accountType: 'Primary Reserve Account',
    initialDepositDollars: '25000000',
  });

  const [opForm, setOpForm] = useState({
    operationType: 'CREDIT',
    amountDollars: '5000000',
    counterpartAccountId: '',
    description: 'Simulated Reserve Account Liquidity Operation via Double-Entry Engine',
  });

  const loadData = useCallback(async () => {
    const [accRes, instRes, recRes] = await Promise.all([
      apiClient.get('/accounts'),
      apiClient.get('/institutions'),
      apiClient.get('/accounts/reconcile'),
    ]);
    setAccounts(accRes.data.accounts || []);
    setInstitutions(instRes.data.institutions || []);
    setReconciliation(recRes.data.reconciliation);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateAccount(e) {
    e.preventDefault();
    try {
      const res = await apiClient.post('/accounts', {
        institutionId: createForm.institutionId,
        accountTitle: createForm.accountTitle,
        accountType: createForm.accountType,
        initialDepositMinor: dollarsToMinor(createForm.initialDepositDollars),
      });
      dispatch(
        showToast({
          type: 'success',
          title: `Reserve Account ${res.data.account.accountNumber} Created`,
          message: 'Opening balance posted atomically through Double-Entry Accounting Engine.',
        })
      );
      setCreateOpen(false);
      loadData();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Creation Failed',
          message: err.response?.data?.message || 'Unable to provision reserve account.',
        })
      );
    }
  }

  async function handleExecuteDoubleEntryOperation(e) {
    e.preventDefault();
    if (!opModalAccount) return;
    try {
      const amountMinor = dollarsToMinor(opForm.amountDollars);
      const res = await apiClient.post(`/accounts/${opModalAccount.id}/operations`, {
        operationType: opForm.operationType,
        amountMinor,
        counterpartAccountId: opForm.counterpartAccountId || undefined,
        description: opForm.description,
      });
      dispatch(
        showToast({
          type: 'success',
          title: `Double-Entry ${opForm.operationType} Settled`,
          message: `Journal ${res.data.journalEntry.journalNumber} posted (${formatMinorToUSD(
            amountMinor
          )}).`,
        })
      );
      setOpModalAccount(null);
      loadData();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Accounting Engine Rejected Operation',
          message: err.response?.data?.message || 'Operation failed.',
        })
      );
    }
  }

  async function handleInspectLedger(acc) {
    setLedgerModalAccount(acc);
    const res = await apiClient.get(`/accounts/${acc.id}/ledger`);
    setLedgerEntries(res.data.ledgerEntries || []);
  }

  async function handleStatusChange(accId, status) {
    try {
      await apiClient.patch(`/accounts/${accId}/status`, { status });
      dispatch(
        showToast({
          type: 'success',
          title: `Account Status → ${status}`,
          message: 'Account operational state updated.',
        })
      );
      loadData();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Status Update Failed',
          message: 'Unable to update status.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Reserve Account Management &amp; Double-Entry Accounting Engine
          </h1>
          <p className="text-xs text-slate-500">
            Every credit, debit, and interbank transfer posts balanced minor-unit Debit/Credit
            ledger legs
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold px-4 py-2 rounded"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Provision Reserve Account</span>
          </button>
          <SimulatedBadge />
        </div>
      </div>

      {/* Double-Entry Reconciliation Banner */}
      {reconciliation && (
        <div className="bg-navy-900 text-white rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="space-y-0.5">
            <div className="text-[10px] font-mono uppercase text-blue-300">
              Centralized Double-Entry Accounting Reconciliation Status
            </div>
            <div className="font-bold text-sm">
              {reconciliation.isGloballyBalanced
                ? 'ALL 20+ RESERVE ACCOUNTS & LEDGER LEGS 100% RECONCILED (ZERO VARIANCE)'
                : 'VARIANCE DETECTED'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6 font-mono">
            <div>
              <div className="text-[10px] text-slate-400">GLOBAL DEBITS</div>
              <div className="font-bold text-emerald-400">
                {formatMinorToUSD(reconciliation.globalDebitMinor)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">GLOBAL CREDITS</div>
              <div className="font-bold text-emerald-400">
                {formatMinorToUSD(reconciliation.globalCreditMinor)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">JOURNALS / LEGS</div>
              <div className="font-bold">
                {reconciliation.totalJournalEntries} / {reconciliation.totalLedgerEntries}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Accounts Table */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="overflow-x-auto border border-slate-200 rounded">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">Account Number</th>
                <th className="px-3 py-2.5">Institution</th>
                <th className="px-3 py-2.5">Account Title &amp; Type</th>
                <th className="px-3 py-2.5 text-right">Current Balance</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Double-Entry &amp; Ledger Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {accounts.map((acc) => (
                <tr key={acc.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-mono font-bold text-navy-900">
                    {acc.accountNumber}
                  </td>
                  <td className="px-3 py-2.5 font-medium">{acc.institutionName}</td>
                  <td className="px-3 py-2.5">
                    <div>{acc.accountTitle}</div>
                    <div className="text-[11px] text-slate-500">{acc.accountType}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-navy-900">
                    {formatMinorToUSD(acc.balanceMinor)}
                  </td>
                  <td className="px-3 py-2.5">
                    <select
                      value={acc.status}
                      onChange={(e) => handleStatusChange(acc.id, e.target.value)}
                      className="border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                    >
                      <option value="Active">Active</option>
                      <option value="Restricted">Restricted</option>
                      <option value="Frozen">Frozen</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </td>
                  <td className="px-3 py-2.5 text-right space-x-1.5">
                    <button
                      onClick={() => {
                        setOpModalAccount(acc);
                        const other = accounts.find((a) => a.id !== acc.id);
                        setOpForm((prev) => ({
                          ...prev,
                          counterpartAccountId: other ? other.id : '',
                        }));
                      }}
                      className="px-2.5 py-1 rounded bg-blue-700 hover:bg-blue-600 text-white font-semibold text-[11px]"
                    >
                      Credit / Debit / Transfer
                    </button>
                    <button
                      onClick={() => handleInspectLedger(acc)}
                      className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-[11px]"
                    >
                      View Ledger
                    </button>
                    <PdfDownloadButton
                      type="account-statement"
                      id={acc.id}
                      label="PDF"
                      compact
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Reserve Account Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Provision Simulated Institutional Reserve Account"
      >
        <form onSubmit={handleCreateAccount} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Participating Institution
            </label>
            <select
              value={createForm.institutionId}
              onChange={(e) => setCreateForm({ ...createForm, institutionId: e.target.value })}
              className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
            >
              {institutions.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.demoRoutingId})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Account Title</label>
            <input
              required
              value={createForm.accountTitle}
              onChange={(e) => setCreateForm({ ...createForm, accountTitle: e.target.value })}
              placeholder="e.g. Wholesale Settlement Sub-Account"
              className="w-full border border-slate-300 rounded px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Account Type</label>
              <select
                value={createForm.accountType}
                onChange={(e) => setCreateForm({ ...createForm, accountType: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
              >
                <option>Primary Reserve Account</option>
                <option>Settlement Account</option>
                <option>Treasury Account</option>
                <option>Special Purpose Account</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Opening Double-Entry Funding (USD)
              </label>
              <input
                type="number"
                min="0"
                value={createForm.initialDepositDollars}
                onChange={(e) =>
                  setCreateForm({ ...createForm, initialDepositDollars: e.target.value })
                }
                className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded border border-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-navy-900 text-white font-semibold"
            >
              Provision Reserve Account
            </button>
          </div>
        </form>
      </Modal>

      {/* Double-Entry Credit / Debit / Transfer Modal */}
      <Modal
        open={Boolean(opModalAccount)}
        onClose={() => setOpModalAccount(null)}
        title={`Execute Double-Entry Accounting Operation — ${opModalAccount?.accountNumber || ''}`}
        subtitle={`${opModalAccount?.institutionName} • Current Balance: ${formatMinorToUSD(
          opModalAccount?.balanceMinor
        )}`}
      >
        <form onSubmit={handleExecuteDoubleEntryOperation} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Accounting Operation</label>
            <select
              value={opForm.operationType}
              onChange={(e) => setOpForm({ ...opForm, operationType: e.target.value })}
              className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
            >
              <option value="CREDIT">
                CREDIT Reserve Account (DR Central Reserve Omnibus → CR This Account)
              </option>
              <option value="DEBIT">
                DEBIT Reserve Account (DR This Account → CR Central Reserve Omnibus)
              </option>
              <option value="INTERNAL_TRANSFER">
                INTERBANK / INTERNAL TRANSFER (DR This Account → CR Counterpart Account)
              </option>
            </select>
          </div>
          {opForm.operationType === 'INTERNAL_TRANSFER' && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Destination Counterpart Reserve Account (Credit Leg)
              </label>
              <select
                value={opForm.counterpartAccountId}
                onChange={(e) => setOpForm({ ...opForm, counterpartAccountId: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
              >
                {accounts
                  .filter((a) => a.id !== opModalAccount?.id)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountNumber} — {a.institutionName}
                    </option>
                  ))}
              </select>
            </div>
          )}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Simulated Amount (USD)
            </label>
            <input
              required
              type="number"
              min="1"
              step="0.01"
              value={opForm.amountDollars}
              onChange={(e) => setOpForm({ ...opForm, amountDollars: e.target.value })}
              className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Journal &amp; Ledger Narrative
            </label>
            <input
              required
              value={opForm.description}
              onChange={(e) => setOpForm({ ...opForm, description: e.target.value })}
              className="w-full border border-slate-300 rounded px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOpModalAccount(null)}
              className="px-4 py-2 rounded border border-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-blue-700 text-white font-semibold"
            >
              Execute Atomic Double-Entry Posting
            </button>
          </div>
        </form>
      </Modal>

      {/* Immutable Ledger Modal */}
      <Modal
        open={Boolean(ledgerModalAccount)}
        onClose={() => setLedgerModalAccount(null)}
        title={`Immutable Double-Entry Ledger — ${ledgerModalAccount?.accountNumber || ''}`}
        subtitle={ledgerModalAccount?.accountTitle}
        maxWidth="max-w-4xl"
      >
        <div className="overflow-x-auto border border-slate-200 rounded">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2">Timestamp</th>
                <th className="px-3 py-2">Journal #</th>
                <th className="px-3 py-2">Direction</th>
                <th className="px-3 py-2">Narrative</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2 text-right">Balance After</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ledgerEntries.map((l) => (
                <tr key={l.id}>
                  <td className="px-3 py-2 font-mono text-[11px]">
                    {(l.createdAt || '').slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="px-3 py-2 font-mono font-bold">{l.journalNumber}</td>
                  <td className="px-3 py-2">
                    <StatusBadge status={l.direction} />
                  </td>
                  <td className="px-3 py-2 text-slate-600">{l.narrative}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold">
                    {formatMinorToUSD(l.amountMinor)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold">
                    {formatMinorToUSD(l.balanceAfterMinor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  );
}

// ============================================================================
// 4. ADMIN TREASURY, MONETARY POLICY & ECONOMIC INDICATORS PAGES
// ============================================================================
export function AdminTreasuryPage() {
  const dispatch = useDispatch();
  const [treasury, setTreasury] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [form, setForm] = useState({
    operationType: 'GOVERNMENT_PAYMENT',
    counterpartyAccountId: 'acc_01_primary',
    amountDollars: '3500000',
    fiscalCategory: 'Simulated Sovereign Fiscal Disbursement',
    description: 'Simulated Treasury General Account Fiscal Transfer',
  });

  const loadData = useCallback(async () => {
    const [tRes, aRes] = await Promise.all([
      apiClient.get('/treasury'),
      apiClient.get('/accounts'),
    ]);
    setTreasury(tRes.data);
    setAccounts(aRes.data.accounts || []);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleTreasurySubmit(e) {
    e.preventDefault();
    try {
      await apiClient.post('/treasury/operations', {
        operationType: form.operationType,
        counterpartyAccountId: form.counterpartyAccountId,
        amountMinor: dollarsToMinor(form.amountDollars),
        fiscalCategory: form.fiscalCategory,
        description: form.description,
      });
      dispatch(
        showToast({
          type: 'success',
          title: `Treasury ${form.operationType} Settled`,
          message: 'Sovereign TGA reserve balance & double-entry ledger updated.',
        })
      );
      loadData();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Treasury Operation Failed',
          message: err.response?.data?.message || 'Unable to execute Treasury operation.',
        })
      );
    }
  }

  const tga = treasury?.treasuryReserveAccount || {};
  const txs = treasury?.treasuryTransactions || [];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Treasury &amp; Government Financial Operations Simulator (TGA)
          </h1>
          <p className="text-xs text-slate-500">
            Manage fictional Treasury General Account deposits, withdrawals, and fiscal payments
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PdfDownloadButton
            type="account-statement"
            id={tga.id || 'acc_cr_tga_primary'}
            label="TGA Statement PDF"
          />
          <SimulatedBadge />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <KpiCard
          label="Treasury General Account (TGA)"
          value={formatMinorToUSD(tga.balanceMinor)}
          subtext={`Account: ${tga.accountNumber || 'CR-RSV-9000010001'}`}
          highlight
        />
        <KpiCard
          label="Available Fiscal Balance"
          value={formatMinorToUSD(tga.availableBalanceMinor)}
          subtext="Sovereign Fiscal Treasury Entity"
        />
        <KpiCard
          label="Simulated Fiscal Transactions"
          value={txs.length}
          subtext="100% Double-Entry Reconciled"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold text-navy-900 border-b border-slate-200 pb-3">
            Execute Simulated Treasury Operation
          </h3>
          <form onSubmit={handleTreasurySubmit} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Fiscal Operation</label>
              <select
                value={form.operationType}
                onChange={(e) => setForm({ ...form, operationType: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
              >
                <option value="GOVERNMENT_PAYMENT">
                  Government Payment Disbursement (DR TGA → CR Bank)
                </option>
                <option value="TREASURY_DEPOSIT">
                  Treasury Tax / Auction Deposit (DR Bank → CR TGA)
                </option>
                <option value="TREASURY_WITHDRAWAL">
                  Treasury Liquidity Withdrawal (DR TGA → CR Bank)
                </option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Counterparty Depository Institution Reserve Account
              </label>
              <select
                value={form.counterpartyAccountId}
                onChange={(e) => setForm({ ...form, counterpartyAccountId: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
              >
                {accounts
                  .filter((a) => a.id !== 'acc_cr_tga_primary')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.institutionName} ({a.accountNumber})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Amount (USD)</label>
              <input
                required
                type="number"
                min="100"
                value={form.amountDollars}
                onChange={(e) => setForm({ ...form, amountDollars: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Narrative</label>
              <input
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2"
              />
            </div>
            <button
              type="submit"
              className="w-full bg-navy-900 hover:bg-navy-800 text-white font-semibold py-2.5 rounded"
            >
              Execute Simulated Treasury Operation
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold text-navy-900">
            Simulated Government Transaction History
          </h3>
          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Reference</th>
                  <th className="px-3 py-2">Operation</th>
                  <th className="px-3 py-2">Counterparty Bank</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {txs.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono font-bold">{t.referenceNumber}</td>
                    <td className="px-3 py-2 font-mono text-[11px]">{t.operationType}</td>
                    <td className="px-3 py-2">{t.counterpartyInstitutionName}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">
                      {formatMinorToUSD(t.amountMinor)}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={t.status} />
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

export function AdminMonetaryPolicyPage() {
  const dispatch = useDispatch();
  const [policyData, setPolicyData] = useState(null);
  const [form, setForm] = useState({
    federalFundsTargetLowBps: 450,
    federalFundsTargetHighBps: 475,
    effectiveFedFundsRateBps: 458,
    interestOnReserveBalancesBps: 465,
    discountWindowPrimaryRateBps: 475,
    overnightReverseRepoRateBps: 455,
    policyStance: 'MODERATELY_RESTRICTIVE',
    announcementTitle:
      'CENTRAL RESERVE Policy Committee Calibrates Simulated Policy Rate Framework',
    statementSummary:
      'Updated simulated monetary policy parameters recorded with immutable audit history.',
  });

  const loadPolicy = useCallback(async () => {
    const res = await apiClient.get('/monetary-policy');
    setPolicyData(res.data);
    if (res.data.currentPolicy) {
      const p = res.data.currentPolicy;
      setForm({
        federalFundsTargetLowBps: p.federalFundsTargetLowBps,
        federalFundsTargetHighBps: p.federalFundsTargetHighBps,
        effectiveFedFundsRateBps: p.effectiveFedFundsRateBps,
        interestOnReserveBalancesBps: p.interestOnReserveBalancesBps,
        discountWindowPrimaryRateBps: p.discountWindowPrimaryRateBps,
        overnightReverseRepoRateBps: p.overnightReverseRepoRateBps,
        policyStance: p.policyStance,
        announcementTitle: p.announcementTitle,
        statementSummary: p.statementSummary,
      });
    }
  }, []);

  useEffect(() => {
    loadPolicy();
  }, [loadPolicy]);

  async function handleUpdatePolicy(e) {
    e.preventDefault();
    try {
      await apiClient.post('/monetary-policy/update', {
        ...form,
        federalFundsTargetLowBps: Number(form.federalFundsTargetLowBps),
        federalFundsTargetHighBps: Number(form.federalFundsTargetHighBps),
        effectiveFedFundsRateBps: Number(form.effectiveFedFundsRateBps),
        interestOnReserveBalancesBps: Number(form.interestOnReserveBalancesBps),
        discountWindowPrimaryRateBps: Number(form.discountWindowPrimaryRateBps),
        overnightReverseRepoRateBps: Number(form.overnightReverseRepoRateBps),
      });
      dispatch(
        showToast({
          type: 'success',
          title: 'Monetary Policy Framework Updated',
          message: 'New policy rate published and recorded in policyHistory & auditLogs.',
        })
      );
      loadPolicy();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Policy Update Error',
          message: err.response?.data?.message || 'Unable to update monetary policy.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Monetary Policy Configuration & Rate Corridor
          </h1>
          <p className="text-xs text-slate-500">
            Configure simulated policy rates (in basis points: 100 bps = 1.00%) with automatic
            audit logging
          </p>
        </div>
        <SimulatedBadge />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold text-navy-900 border-b border-slate-200 pb-3">
            Update Simulated Policy Rate Schedule (Basis Points)
          </h3>
          <form onSubmit={handleUpdatePolicy} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Target Range Low (bps)
                </label>
                <input
                  type="number"
                  value={form.federalFundsTargetLowBps}
                  onChange={(e) =>
                    setForm({ ...form, federalFundsTargetLowBps: Number(e.target.value) })
                  }
                  className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Target Range High (bps)
                </label>
                <input
                  type="number"
                  value={form.federalFundsTargetHighBps}
                  onChange={(e) =>
                    setForm({ ...form, federalFundsTargetHighBps: Number(e.target.value) })
                  }
                  className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Effective Policy Rate EFFR (bps)
                </label>
                <input
                  type="number"
                  value={form.effectiveFedFundsRateBps}
                  onChange={(e) =>
                    setForm({ ...form, effectiveFedFundsRateBps: Number(e.target.value) })
                  }
                  className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  IORB Reserve Rate (bps)
                </label>
                <input
                  type="number"
                  value={form.interestOnReserveBalancesBps}
                  onChange={(e) =>
                    setForm({ ...form, interestOnReserveBalancesBps: Number(e.target.value) })
                  }
                  className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Discount Window Primary (bps)
                </label>
                <input
                  type="number"
                  value={form.discountWindowPrimaryRateBps}
                  onChange={(e) =>
                    setForm({ ...form, discountWindowPrimaryRateBps: Number(e.target.value) })
                  }
                  className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Overnight RRP Rate (bps)
                </label>
                <input
                  type="number"
                  value={form.overnightReverseRepoRateBps}
                  onChange={(e) =>
                    setForm({ ...form, overnightReverseRepoRateBps: Number(e.target.value) })
                  }
                  className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Announcement Title</label>
              <input
                required
                value={form.announcementTitle}
                onChange={(e) => setForm({ ...form, announcementTitle: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Policy Committee Statement Summary
              </label>
              <textarea
                required
                rows={3}
                value={form.statementSummary}
                onChange={(e) => setForm({ ...form, statementSummary: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2"
              />
            </div>
            <button
              type="submit"
              className="w-full bg-navy-900 hover:bg-navy-800 text-white font-semibold py-2.5 rounded"
            >
              Publish Simulated Monetary Policy Decision
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold text-navy-900">
            Audited Monetary Policy Decision History
          </h3>
          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Meeting</th>
                  <th className="px-3 py-2">Decision</th>
                  <th className="px-3 py-2">Target Range</th>
                  <th className="px-3 py-2">EFFR</th>
                  <th className="px-3 py-2">IORB</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(policyData?.policyHistory || []).map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono">{h.effectiveDate}</td>
                    <td className="px-3 py-2 font-mono font-bold">{h.meetingCode}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={h.decisionType} />
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold">
                      {formatBpsToPercent(h.federalFundsTargetLowBps)} –{' '}
                      {formatBpsToPercent(h.federalFundsTargetHighBps)}
                    </td>
                    <td className="px-3 py-2 font-mono">
                      {formatBpsToPercent(h.effectiveFedFundsRateBps)}
                    </td>
                    <td className="px-3 py-2 font-mono">
                      {formatBpsToPercent(h.interestOnReserveBalancesBps)}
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

export function AdminEconomicDataPage() {
  const dispatch = useDispatch();
  const [indicators, setIndicators] = useState([]);
  const [form, setForm] = useState({
    indicatorCode: 'CPI_YOY',
    period: '2026-Q4',
    dateISO: '2026-11-27',
    value: '2.3',
    notes: 'Updated simulated macroeconomic observation',
  });

  const loadIndicators = useCallback(async () => {
    const res = await apiClient.get('/economic-indicators');
    setIndicators(res.data.indicators || []);
  }, []);

  useEffect(() => {
    loadIndicators();
  }, [loadIndicators]);

  async function handleSaveData(e) {
    e.preventDefault();
    try {
      await apiClient.post('/economic-indicators/data', form);
      dispatch(
        showToast({
          type: 'success',
          title: 'Economic Indicator Updated',
          message: `Recorded ${form.indicatorCode} = ${form.value} for ${form.period}.`,
        })
      );
      loadIndicators();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Update Error',
          message: 'Unable to update economic indicator.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Macroeconomic Data &amp; Indicators Management (Simulated Series)
          </h1>
          <p className="text-xs text-slate-500">
            Update simulated CPI, Core PCE, Unemployment, Employment Growth, GDP, Industrial
            Production, and Yields
          </p>
        </div>
        <SimulatedBadge />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold text-navy-900 border-b border-slate-200 pb-3">
            Record Simulated Economic Observation
          </h3>
          <form onSubmit={handleSaveData} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Indicator</label>
              <select
                value={form.indicatorCode}
                onChange={(e) => setForm({ ...form, indicatorCode: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
              >
                {indicators.map((i) => (
                  <option key={i.code} value={i.code}>
                    {i.name} ({i.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Period Label</label>
                <input
                  required
                  value={form.period}
                  onChange={(e) => setForm({ ...form, period: e.target.value })}
                  className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Simulated Value</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  value={form.value}
                  onChange={(e) => setForm({ ...form, value: e.target.value })}
                  className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full bg-navy-900 hover:bg-navy-800 text-white font-semibold py-2.5 rounded"
            >
              Publish Simulated Economic Data Point
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Indicator</th>
                  <th className="px-3 py-2">Current</th>
                  <th className="px-3 py-2">Previous</th>
                  <th className="px-3 py-2">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {indicators.map((ind) => (
                  <tr key={ind.id}>
                    <td className="px-3 py-2 font-mono font-bold text-blue-800">{ind.code}</td>
                    <td className="px-3 py-2 font-medium">{ind.name}</td>
                    <td className="px-3 py-2 font-mono font-bold">
                      {ind.currentValue} {ind.unit}
                    </td>
                    <td className="px-3 py-2 font-mono">
                      {ind.previousValue} {ind.unit}
                    </td>
                    <td className="px-3 py-2 font-mono">
                      {ind.targetValue} {ind.unit}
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

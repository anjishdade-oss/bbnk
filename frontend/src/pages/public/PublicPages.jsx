import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Landmark,
  ShieldCheck,
  TrendingUp,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Lock,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Building2,
  FileText,
  Send,
  UserCheck,
  Layers,
} from 'lucide-react';
import apiClient from '../../api/client';
import { loginUser, registerUser, clearAuthError } from '../../store';
import {
  formatMinorToUSD,
  formatMinorCompact,
  formatBpsToPercent,
  exportRowsToCsv,
} from '../../utils/formatters';
import {
  SimulatedBadge,
  StatusBadge,
  KpiCard,
  PdfDownloadButton,
} from '../../components/common/UIPrimitives';
import logo from '../../assets/central-reserve-logo.png';

function usePublicOverview() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    apiClient
      .get('/public/overview')
      .then((res) => {
        if (mounted) {
          setData(res.data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  return { data, loading };
}

// ============================================================================
// 1. SHORT & SWEET HOME PAGE (CLEAN WHITE & WARM CREAM)
// ============================================================================
export function HomePage() {
  return (
    <div className="bg-cream-50">
      {/* Hero */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-14 text-center space-y-6">
        <div className="flex justify-center">
          <div className="inline-flex items-center gap-4 bg-white border border-cream-200 rounded-2xl px-5 py-4 shadow-sm">
            <img src={logo} alt="Federal Reserve Bank of New York" className="w-14 h-14 object-contain" />
            <div className="text-left">
              <div className="text-xs font-bold tracking-[0.2em] text-slate-500 uppercase">Federal Reserve Bank</div>
              <div className="text-sm text-slate-700">of New York</div>
            </div>
          </div>
        </div>

        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 max-w-3xl mx-auto leading-[1.15]">
          Secure banking.
          <span className="block text-bank-blue">Clear control.</span>
        </h1>

        <p className="text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
          Access accounts, manage balances, issue cards, and handle payments from one clean dashboard.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            to="/login"
            className="inline-flex items-center gap-2 bg-bank-blue hover:bg-bank-blueDark text-white text-sm font-semibold px-6 py-3 rounded-md shadow-sm transition-colors"
          >
            <Lock className="w-4 h-4" />
            <span>Sign In</span>
          </Link>
        </div>
      </section>

      {/* 3 Clean Feature Cards */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white border border-cream-200 rounded-lg p-6 space-y-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="w-10 h-10 rounded-lg bg-bank-blueSoft text-bank-blue flex items-center justify-center">
              <Landmark className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">Checking &amp; Savings</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              View available and current balances, download statements, and track every posted
              transaction in real time.
            </p>
          </div>

          <div className="bg-white border border-cream-200 rounded-lg p-6 space-y-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="w-10 h-10 rounded-lg bg-bank-blueSoft text-bank-blue flex items-center justify-center">
              <ArrowLeftRight className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">Transfers &amp; Bill Pay</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Move money, pay bills, and send ACH or wire transfers quickly with instant receipts.
            </p>
          </div>

          <div className="bg-white border border-cream-200 rounded-lg p-6 space-y-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="w-10 h-10 rounded-lg bg-bank-blueSoft text-bank-blue flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">Security &amp; Controls</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Lock cards, submit travel notices, file disputes, place stop payments, and manage
              alerts in seconds.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

// ============================================================================
// 2. ABOUT CENTRAL RESERVE SIMULATOR PAGE
// ============================================================================
export function AboutPage() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">
              About CENTRAL RESERVE — Central Reserve
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Banking platform
            </p>
          </div>
          <SimulatedBadge />
        </div>

        <div className="bg-amber-50 border border-amber-300 rounded p-4 text-xs text-amber-950 space-y-1.5">
          <div className="font-bold uppercase tracking-wider">
            Strict Identity &amp; Non-Affiliation Statement
          </div>
          <p>
            <strong>CENTRAL RESERVE</strong> is an independent educational and software engineering
            demonstration project. It is <strong>NOT the Federal Reserve System</strong>, and it
            does not claim affiliation, authorization, endorsement, or official status from the
            Federal Reserve Board, any Federal Reserve Bank, the U.S. Department of the Treasury, or
            any government institution.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
          <div className="p-4 rounded border border-slate-200 bg-slate-50">
            <h3 className="text-sm font-bold text-navy-900 mb-2">
              1. Atomic Double-Entry Accounting
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every simulated balance change executes through a centralized minor-unit (cents)
              double-entry engine creating immutable Journal Headers and balanced Debit/Credit
              Ledger Legs in Cloud Firestore.
            </p>
          </div>
          <div className="p-4 rounded border border-slate-200 bg-slate-50">
            <h3 className="text-sm font-bold text-navy-900 mb-2">
              2. Strictly Admin &amp; Customer Role Access
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Provides clean, role-based portals tailored strictly for Public visitors, Customer
              account holders, and Platform Administrators.
            </p>
          </div>
          <div className="p-4 rounded border border-slate-200 bg-slate-50">
            <h3 className="text-sm font-bold text-navy-900 mb-2">
              3. Mandatory Watermarked Artifacts
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every generated PDF statement, receipt, settlement report, and email template visibly
              carries the watermark:{' '}
              <span className="font-mono font-semibold">
                CENTRAL RESERVE — OFFICIAL DOCUMENT
              </span>
              .
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. CENTRAL BANKING OVERVIEW PAGE
// ============================================================================
export function OverviewPage() {
  const pillars = [
    {
      title: 'Conducting Simulated Monetary Policy',
      desc: 'Calibrating the simulated policy rate target range, Interest on Reserve Balances (IORB), and Overnight Reverse Repo rate to model price stability and macroeconomic transmission.',
    },
    {
      title: 'Operating Wholesale & Batch Payment Systems',
      desc: 'Simulating Fedwire-style Real-Time Gross Settlement (RTGS) and FedACH multi-window batch clearing between participating depository institutions.',
    },
    {
      title: 'Prudential Banking Supervision & Regulation',
      desc: 'Conducting simulated CAMELS-style examinations, 6-category risk assessments (Credit, Liquidity, Operational, Market, Compliance, Cybersecurity), and tracking corrective actions.',
    },
    {
      title: 'Lender of Last Resort (Discount Window )',
      desc: 'Providing collateralized Primary, Secondary, and Seasonal liquidity credit with automated haircut verification and double-entry reserve disbursement.',
    },
    {
      title: 'Fiscal Agent & Sovereign Treasury Operations',
      desc: 'Maintaining the simulated Treasury General Account (TGA), processing government deposits, withdrawals, and fiscal disbursements.',
    },
    {
      title: 'Currency Vault & Cash Lifecycle Services',
      desc: 'Managing fictional reserve note inventory ($1 to $100 denominations), institutional distribution orders, and damaged/unfit currency returns.',
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">
              Central Banking Operations Overview
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Six core central banking operational functions modeled inside CENTRAL RESERVE
            </p>
          </div>
          <SimulatedBadge />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {pillars.map((p, idx) => (
            <div key={p.title} className="border border-slate-200 rounded-lg p-4 bg-slate-50/70">
              <div className="text-[11px] font-mono font-bold text-blue-800 mb-1">
                FUNCTION 0{idx + 1}
              </div>
              <h3 className="text-sm font-bold text-navy-900 mb-2">{p.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{p.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. MONETARY POLICY PUBLIC PAGE
// ============================================================================
export function MonetaryPolicyPublicPage() {
  const { data } = usePublicOverview();
  const policy = data?.currentPolicy || {};
  const history = data?.policyHistory || [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">
              Simulated Monetary Policy &amp; Administered Rates
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Current simulated target range, administered corridor rates, and policy decision
              history
            </p>
          </div>
          <SimulatedBadge />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Policy Rate Target Range"
            value={`${formatBpsToPercent(policy.federalFundsTargetLowBps || 450)} – ${formatBpsToPercent(
              policy.federalFundsTargetHighBps || 475
            )}`}
            subtext={`Stance: ${policy.policyStance || 'MODERATELY_RESTRICTIVE'}`}
          />
          <KpiCard
            label="Effective Policy Rate (EFFR)"
            value={formatBpsToPercent(policy.effectiveFedFundsRateBps || 458)}
            subtext={`Effective Date: ${policy.effectiveDate || '2026-11-07'}`}
          />
          <KpiCard
            label="Interest on Reserve Balances (IORB)"
            value={formatBpsToPercent(policy.interestOnReserveBalancesBps || 465)}
            subtext="Remuneration on Eligible Reserve Accounts"
          />
          <KpiCard
            label="Discount Window Primary Rate"
            value={formatBpsToPercent(policy.discountWindowPrimaryRateBps || 475)}
            subtext={`ON RRP Rate: ${formatBpsToPercent(policy.overnightReverseRepoRateBps || 455)}`}
          />
        </div>

        <div className="bg-navy-900 text-white rounded-lg p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase text-blue-300">
              Latest Simulated Policy Statement ({policy.effectiveDate})
            </span>
            <SimulatedBadge />
          </div>
          <h3 className="text-base font-bold">{policy.announcementTitle}</h3>
          <p className="text-xs text-slate-300 leading-relaxed">{policy.statementSummary}</p>
        </div>

        <div>
          <h3 className="text-sm font-bold text-navy-900 mb-3">
            Historical Simulated Policy Rate Decisions
          </h3>
          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Effective Date</th>
                  <th className="px-4 py-2.5">Meeting Code</th>
                  <th className="px-4 py-2.5">Decision</th>
                  <th className="px-4 py-2.5">Target Range</th>
                  <th className="px-4 py-2.5">EFFR</th>
                  <th className="px-4 py-2.5">IORB</th>
                  <th className="px-4 py-2.5">Discount Rate</th>
                  <th className="px-4 py-2.5">Statement Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono">{h.effectiveDate}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-navy-900">
                      {h.meetingCode}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={h.decisionType} />
                    </td>
                    <td className="px-4 py-2.5 tabular-nums font-semibold">
                      {formatBpsToPercent(h.federalFundsTargetLowBps)} –{' '}
                      {formatBpsToPercent(h.federalFundsTargetHighBps)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {formatBpsToPercent(h.effectiveFedFundsRateBps)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {formatBpsToPercent(h.interestOnReserveBalancesBps)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {formatBpsToPercent(h.discountWindowPrimaryRateBps)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{h.statementText}</td>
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
// 5. PAYMENT SYSTEMS PUBLIC PAGE
// ============================================================================
export function PaymentSystemsPublicPage() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">
              Simulated Wholesale &amp; Retail Payment Systems Architecture
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Fedwire Funds (RTGS) and FedACH Batch Clearing workflows
              (not connected to real payment rails)
            </p>
          </div>
          <SimulatedBadge />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="border border-slate-200 rounded-lg p-5 bg-slate-50 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-blue-800">
                MODULE A // RTGS SIMULATOR
              </span>
              <SimulatedBadge />
            </div>
            <h3 className="text-base font-bold text-navy-900">
              Fedwire Funds Service
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Simulates real-time gross settlement (RTGS) of high-value, time-critical wholesale
              interbank funds transfers. Every payment validates available reserve balances in
              integer minor units (cents), generates unique IMAD/OMAD references (
              <code className="font-mono">CR-FW-YYYYMMDD-XXXXXX</code>), and posts atomic
              double-entry debit and credit legs.
            </p>
            <ul className="text-xs text-slate-700 space-y-1 list-disc pl-4">
              <li>Lifecycle: Initiated → Pending → Processing → Settled / Rejected / Reversed</li>
              <li>High-value officer release queue &amp; compensating double-entry reversal engine</li>
              <li>Instant watermarked PDF transaction receipt generation</li>
            </ul>
          </div>

          <div className="border border-slate-200 rounded-lg p-5 bg-slate-50 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-blue-800">
                MODULE B // BATCH CLEARING SIMULATOR
              </span>
              <SimulatedBadge />
            </div>
            <h3 className="text-base font-bold text-navy-900">FedACH Automated Clearing</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Simulates multi-entry batch clearing for ACH Credit and ACH Debit originations across
              three daily settlement windows (<code className="font-mono">WINDOW_1_0800</code>,{' '}
              <code className="font-mono">WINDOW_2_1300</code>,{' '}
              <code className="font-mono">WINDOW_3_1700</code>).
            </p>
            <ul className="text-xs text-slate-700 space-y-1 list-disc pl-4">
              <li>Supports CCD, PPD, and CTX Standard Entry Class codes</li>
              <li>
                Entry-level Return Code simulation (<code className="font-mono">R01</code>{' '}
                Insufficient Funds, <code className="font-mono">R02</code> Account Closed,{' '}
                <code className="font-mono">R29</code> Unauthorized)
              </li>
              <li>Automated batch settlement and ledger reconciliation</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 6. ECONOMIC INDICATORS PUBLIC PAGE
// ============================================================================
export function EconomicIndicatorsPublicPage() {
  const { data } = usePublicOverview();
  const indicators = data?.economicIndicators || [];
  const timeSeries = data?.economicTimeSeries || [];

  function handleExportCsv() {
    exportRowsToCsv(
      'economic-indicators',
      ['Code', 'Indicator Name', 'Category', 'Current Value', 'Previous Value', 'Target', 'Unit', 'Source'],
      indicators.map((i) => [
        i.code,
        i.name,
        i.category,
        i.currentValue,
        i.previousValue,
        i.targetValue,
        i.unit,
        i.dataSourceLabel,
      ])
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">
              Simulated Macroeconomic Indicators Dashboard
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Clearly distinguished macroeconomic indicator series stored in Cloud Firestore
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Export CSV
            </button>
            <SimulatedBadge />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {indicators.map((ind) => (
            <div key={ind.id} className="border border-slate-200 rounded-lg p-4 bg-slate-50/60">
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mb-1">
                <span>{ind.category}</span>
                <span className="text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                  CR
                </span>
              </div>
              <div className="text-xs font-bold text-navy-900 line-clamp-1">{ind.name}</div>
              <div className="text-2xl font-bold text-navy-900 tabular-nums mt-2">
                {ind.currentValue}
                {ind.unit === '%' ? '%' : ` ${ind.unit}`}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1">
                <span>
                  Prev: {ind.previousValue}
                  {ind.unit === '%' ? '%' : ''}
                </span>
                <span>
                  Target: {ind.targetValue}
                  {ind.unit === '%' ? '%' : ''}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="border border-slate-200 rounded-lg p-5">
          <h3 className="text-sm font-bold text-navy-900 mb-4">
            Historical Simulated Comparison: Policy EFFR vs 10Y Treasury Yield &amp; Core PCE (%)
          </h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} unit="%" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line
                  type="monotone"
                  dataKey="POLICY_EFFR"
                  name="Policy Rate EFFR (%)"
                  stroke="#1e3a8a"
                  strokeWidth={2.5}
                />
                <Line
                  type="monotone"
                  dataKey="TREASURY_10Y_YIELD"
                  name="10Y Sovereign Yield (%)"
                  stroke="#0284c7"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="CORE_PCE"
                  name="Core PCE Inflation (%)"
                  stroke="#dc2626"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 7. FINANCIAL STABILITY PAGE
// ============================================================================
export function FinancialStabilityPage() {
  const { data } = usePublicOverview();
  const kpis = data?.systemSummary || {};

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">
              Financial Stability &amp; Prudential Risk Monitoring ()
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Six-dimension supervisory risk framework and systemic reserve liquidity monitoring
            </p>
          </div>
          <SimulatedBadge />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <KpiCard
            label="Aggregate Reserve Liquidity"
            value={formatMinorCompact(kpis.totalSimulatedReserveBalancesMinor || 181570000000)}
            subtext="100% Double-Entry Reconciled"
          />
          <KpiCard
            label="Discount Window Credit Active"
            value={formatMinorCompact(kpis.totalDiscountWindowOutstandingMinor || 10500000000)}
            subtext="Collateralized Primary & Secondary Credit"
          />
          <KpiCard
            label="Active Supervisory Alerts"
            value={kpis.financialStabilityAlertsCount ?? 4}
            subtext="Monitored by Banking Supervision Division"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
          {[
            ['Credit Risk', 'Counterparty loan quality, concentration limits, and allowance adequacy.'],
            ['Liquidity Risk', 'Intraday RTGS reserve buffers, LCR coverage, and contingency funding.'],
            ['Operational Risk', 'Core ledger resilience, settlement continuity, and internal controls.'],
            ['Market Risk', 'Interest rate duration sensitivity and securities portfolio valuation.'],
            ['Compliance Risk', 'BSA/AML wire screening, charter adherence, and supervisory MRAs.'],
            ['Cybersecurity Risk', 'Cryptographic authentication, endpoint integrity, and failover drills.'],
          ].map(([cat, desc]) => (
            <div key={cat} className="p-4 rounded border border-slate-200 bg-slate-50">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-navy-900">{cat}</span>
                <SimulatedBadge />
              </div>
              <p className="text-xs text-slate-600">{desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 8. RESEARCH AND PUBLICATIONS PAGE
// ============================================================================
export function ResearchPublicationsPage() {
  const { data } = usePublicOverview();
  const publications = data?.publications || [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">
              Simulated Research, Working Papers &amp; Publications
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              System reports and downloadable documents
            </p>
          </div>
          <SimulatedBadge />
        </div>

        <div className="space-y-4">
          {publications.map((pub) => (
            <div
              key={pub.id}
              className="border border-slate-200 rounded-lg p-5 bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 max-w-3xl">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-blue-800">{pub.code}</span>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-600 font-medium">{pub.category}</span>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-500">{pub.publishedDate}</span>
                </div>
                <h3 className="text-base font-bold text-navy-900">{pub.title}</h3>
                <div className="text-xs text-slate-500">{pub.author}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{pub.abstract}</p>
              </div>
              <div className="shrink-0">
                <PdfDownloadButton
                  type="financial-activity-report"
                  id={pub.code}
                  label="Download Simulated PDF"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 9. CONTACT AND SUPPORT PAGE
// ============================================================================
export function ContactSupportPage() {
  const [form, setForm] = useState({
    submittedByName: '',
    submittedByEmail: '',
    category: 'Institutional Onboarding Inquiry',
    subject: '',
    message: '',
  });
  const [submittedTicket, setSubmittedTicket] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    const { data } = await apiClient.post('/public/support-tickets', form);
    setSubmittedTicket(data.ticket);
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">
              Contact & Technical Support Desk
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Submit a simulated support inquiry to the CENTRAL RESERVE Operations Desk (saved to
              Cloud Firestore <code className="font-mono">supportTickets</code>)
            </p>
          </div>
          <SimulatedBadge />
        </div>

        {submittedTicket ? (
          <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-5 text-xs space-y-2">
            <div className="font-bold text-emerald-900 text-sm">
              Simulated Support Ticket Logged: {submittedTicket.ticketNumber}
            </div>
            <p className="text-emerald-800">
              Thank you, {submittedTicket.submittedByName}. Your inquiry has been stored in the
              CENTRAL RESERVE Firestore <code className="font-mono">supportTickets</code>{' '}
              collection.
            </p>
            <button
              onClick={() => setSubmittedTicket(null)}
              className="mt-2 px-3 py-1.5 rounded bg-navy-900 text-white font-semibold"
            >
              Submit Another Inquiry
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  required
                  value={form.submittedByName}
                  onChange={(e) => setForm({ ...form, submittedByName: e.target.value })}
                  placeholder="e.g. Jordan Vance"
                  className="w-full border border-slate-300 rounded px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email Address</label>
                <input
                  required
                  type="email"
                  value={form.submittedByEmail}
                  onChange={(e) => setForm({ ...form, submittedByEmail: e.target.value })}
                  placeholder="jordan@institution.com"
                  className="w-full border border-slate-300 rounded px-3 py-2"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Inquiry Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
                >
                  <option>Institutional Onboarding Inquiry</option>
                  <option>Fedwire & ACH Operations</option>
                  <option>Reserve Account &amp; Double-Entry Ledger</option>
                  <option>Discount Window &amp; Supervision Module</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Subject</label>
                <input
                  required
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder="Brief summary of your question"
                  className="w-full border border-slate-300 rounded px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Message</label>
              <textarea
                required
                rows={4}
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                placeholder="Describe your simulated operational question..."
                className="w-full border border-slate-300 rounded px-3 py-2"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 bg-navy-900 hover:bg-navy-800 text-white font-semibold px-5 py-2.5 rounded"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Submit Simulated Support Ticket</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 10. CLEAN LOGIN PAGE (ADMIN & CUSTOMER)
// ============================================================================
export function DemoLoginPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { loading, error } = useSelector((state) => state.auth);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const sessionExpired = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('reason') === 'session_expired';

  useEffect(() => {
    dispatch(clearAuthError());
  }, [dispatch]);

  function routeForPortal(portalType) {
    if (portalType === 'ADMIN') return '/admin';
    return '/customer';
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    const res = await dispatch(loginUser({ email, password }));
    if (res.meta.requestStatus === 'fulfilled') {
      navigate(routeForPortal(res.payload.user.portalType));
    }
  }

  async function handleQuickAccess(targetEmail, targetPassword) {
    setEmail(targetEmail);
    setPassword(targetPassword);
    const res = await dispatch(loginUser({ email: targetEmail, password: targetPassword }));
    if (res.meta.requestStatus === 'fulfilled') {
      navigate(routeForPortal(res.payload.user.portalType));
    }
  }

  return (
    <div className="w-full max-w-md mx-auto px-4 py-12">
      <div className="bg-white border border-cream-200 rounded-xl shadow-sm overflow-hidden">
        <div className="p-6 sm:p-8 space-y-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Welcome back</h1>
            <p className="text-xs text-slate-500 mt-1">
              Sign in to access your account.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1.5">Customer ID / Email</label>
              <input
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Customer ID or email"
                className="w-full border border-cream-300 rounded-md px-3 py-2.5 text-sm focus:outline-none focus:border-bank-blue"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1.5">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full border border-cream-300 rounded-md px-3 py-2.5 text-sm focus:outline-none focus:border-bank-blue"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-bank-blue hover:bg-bank-blueDark text-white font-semibold text-sm py-2.5 rounded-md shadow-sm transition-colors"
            >
              {loading ? 'Please wait...' : 'Log In'}
            </button>
          </form>

          <div className="pt-4 border-t border-cream-200 space-y-2.5">
            <div className="text-[11px] font-medium text-slate-500 text-center">
              Quick Sign In
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  handleQuickAccess('customer@meridianbank.com', 'Customer#2026')
                }
                className="px-3 py-2 rounded-md border border-cream-300 bg-cream-50 hover:bg-bank-blueSoft hover:border-bank-blue/40 text-xs font-semibold text-slate-800 transition-colors"
              >
                Customer Login
              </button>
              <button
                type="button"
                onClick={() =>
                  handleQuickAccess('admin@centralreserve.org', 'CentralReserve#2026')
                }
                className="px-3 py-2 rounded-md border border-cream-300 bg-cream-50 hover:bg-bank-blueSoft hover:border-bank-blue/40 text-xs font-semibold text-slate-800 transition-colors"
              >
                Admin Login
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

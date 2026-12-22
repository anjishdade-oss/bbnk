import React from 'react';
import {
  X,
  FileDown,
  CheckCircle2,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { downloadAuthenticatedPdf } from '../../api/client';
import logo from '../../assets/central-reserve-logo.webp';

/**
 * Top banner removed for clean UI.
 */
export function DemoWatermarkBanner() {
  return null;
}

/**
 * Brand logo (used across portal header).
 */
export function BrandLogo({ light = false, compact = false, size = 'md' }) {
  const large = size === 'lg';
  return (
    <div className={`flex items-center select-none min-w-0 ${large ? 'gap-3 sm:gap-4' : 'gap-2.5'}`}>
      <img
        src={logo}
        alt="Central Reserve Bank"
        className={`shrink-0 object-contain block ${
          large ? 'w-14 h-14 sm:w-28 sm:h-28' : 'w-11 h-11 sm:w-16 sm:h-16'
        } ${light ? 'brightness-0 invert' : ''}`}
      />
      {!compact && (
        <div className="min-w-0 flex flex-col justify-center">
          <span
            className={`font-extrabold tracking-[0.01em] block leading-[1.15] ${
              large ? 'text-[13px] sm:text-[22px]' : 'text-[12px] sm:text-[15px]'
            } ${light ? 'text-white' : 'text-slate-900'}`}
          >
            Central Reserve Bank
          </span>
          <span
            className={`block tracking-[0.2em] uppercase font-semibold leading-none ${
              large ? 'text-[8px] sm:text-[11px] mt-1 sm:mt-1.5' : 'text-[8px] sm:text-[9px] mt-1'
            } ${light ? 'text-slate-300' : 'text-slate-500'}`}
          >
            OF NEW YORK
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * Semantic Status Badge
 */
export function StatusBadge({ status }) {
  const s = String(status || 'Active');
  let colorClass = 'bg-cream-100 text-slate-700 border-cream-300';

  if (
    [
      'Active',
      'Settled',
      'Approved',
      'Fulfilled',
      'Resolved',
      'Completed',
      'RECONCILED',
      'Repaid',
      'Enrolled',
      'Posted',
    ].includes(s)
  ) {
    colorClass = 'bg-emerald-50 text-emerald-800 border-emerald-200';
  } else if (
    [
      'Pending',
      'Under Review',
      'Pending Review',
      'Processing',
      'Initiated',
      'Queued',
      'Submitted',
      'Scheduled',
      'In Progress',
      'In Remediation',
      'Open',
    ].includes(s)
  ) {
    colorClass = 'bg-amber-50 text-amber-800 border-amber-200';
  } else if (
    [
      'Restricted',
      'Frozen',
      'Suspended',
      'Closed',
      'Rejected',
      'Failed',
      'Escalated',
      'Action Required',
      'HIGH',
      'CRITICAL',
      'ELEVATED',
      'Low balance',
    ].includes(s)
  ) {
    colorClass = 'bg-red-50 text-red-700 border-red-200';
  } else if (['Reversed', 'Partially Returned', 'Disbursed', 'CUT', 'HIKE', 'HOLD'].includes(s)) {
    colorClass = 'bg-sky-50 text-sky-800 border-sky-200';
  }

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${colorClass}`}
    >
      {s}
    </span>
  );
}

/**
 * Badge removed for clean UI.
 */
export function SimulatedBadge() {
  return null;
}

/**
 * Clean White/Cream Metric Card
 */
export function KpiCard({ label, value, subtext, icon: Icon, highlight = false }) {
  return (
    <div
      className={`rounded-lg border p-4 bg-white transition-shadow hover:shadow-sm ${
        highlight ? 'border-bank-blue/50 ring-1 ring-bank-blue/10' : 'border-cream-200'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {label}
        </span>
        {Icon && <Icon className="w-4 h-4 text-bank-blue" />}
      </div>
      <div className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">{value}</div>
      {subtext && <div className="text-xs text-slate-500 mt-1.5">{subtext}</div>}
    </div>
  );
}

/**
 * Clean White Modal Dialog
 */
export function Modal({ open, onClose, title, subtitle, children, maxWidth = 'max-w-2xl' }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4 overflow-y-auto">
      <div
        className={`bg-white border border-slate-200 rounded-xl shadow-2xl w-full ${maxWidth} overflow-hidden`}
      >
        <div className="bg-white px-5 py-4 flex items-start justify-between gap-4 border-b border-cream-200">
          <div>
            <h3 className="text-base font-bold tracking-tight text-slate-900">{title}</h3>
            {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-md hover:bg-slate-100 transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 max-h-[80vh] overflow-y-auto bg-white">{children}</div>
      </div>
    </div>
  );
}

/**
 * Clean PDF Download Link Button
 */
export function PdfDownloadButton({ type, id, label = 'Download PDF', compact = false }) {
  const [downloading, setDownloading] = React.useState(false);

  async function handleDownload() {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadAuthenticatedPdf(type, id);
    } catch (err) {
      console.error('Failed to download PDF:', err);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={downloading}
      className={`inline-flex items-center gap-1.5 font-medium rounded border border-cream-300 bg-white text-slate-700 hover:bg-cream-50 hover:border-bank-blue/50 hover:text-bank-blue disabled:opacity-50 transition-colors ${
        compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs'
      }`}
    >
      <FileDown className="w-3.5 h-3.5 text-bank-blue" />
      <span>{downloading ? 'Downloading...' : label}</span>
    </button>
  );
}

/**
 * Clean Light Toast Banner
 */
export function ToastBanner({ toast, onDismiss }) {
  if (!toast) return null;
  const isError = toast.type === 'error';
  const isSuccess = toast.type === 'success';
  return (
    <div className="fixed bottom-5 right-5 z-50 max-w-md bg-white text-slate-900 border border-cream-300 rounded-lg shadow-lg p-4 flex items-start gap-3">
      {isError ? (
        <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
      ) : isSuccess ? (
        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
      ) : (
        <Info className="w-5 h-5 text-bank-blue shrink-0 mt-0.5" />
      )}
      <div className="flex-1 text-xs">
        <div className="font-bold text-sm text-slate-900">{toast.title}</div>
        <div className="text-slate-600 mt-1">{toast.message}</div>
      </div>
      <button onClick={onDismiss} className="text-slate-400 hover:text-slate-700">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

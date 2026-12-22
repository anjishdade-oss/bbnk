import React, { useEffect, useState, useCallback } from 'react';
import { useDispatch } from 'react-redux';
import {
  Users,
  Mail,
  FileSpreadsheet,
  FileSearch,
  Settings,
  ShieldCheck,
  RefreshCw,
  Download,
  Plus,
  Check,
} from 'lucide-react';
import apiClient from '../../api/client';
import { showToast } from '../../store';
import { formatMinorToUSD, exportRowsToCsv } from '../../utils/formatters';
import {
  StatusBadge,
  SimulatedBadge,
  Modal,
  PdfDownloadButton,
} from '../../components/common/UIPrimitives';

// ============================================================================
// 1. USERS & PERMISSIONS MANAGEMENT (ADMIN & CUSTOMER ROLES ONLY)
// ============================================================================
export function AdminStaffRbacPage() {
  const dispatch = useDispatch();
  const [data, setData] = useState(null);
  const [institutions, setInstitutions] = useState([]);
  const [selectedRole, setSelectedRole] = useState('CUSTOMER');
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [userForm, setUserForm] = useState({
    displayName: '',
    email: '',
    role: 'CUSTOMER',
    institutionId: 'inst_01_meridian',
  });

  const loadData = useCallback(async () => {
    const [uRes, instRes] = await Promise.all([
      apiClient.get('/admin/users-roles'),
      apiClient.get('/institutions'),
    ]);
    setData(uRes.data);
    setInstitutions(instRes.data.institutions || []);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const roleMatrix = data?.rolePermissionsMatrix || {};
  const allPermissions = data?.allPermissions || [];
  const activeRolePerms = roleMatrix[selectedRole] || [];
  const roles = (data?.roles || ['ADMIN','STAFF','CUSTOMER']).filter(r => ['ADMIN','STAFF','CUSTOMER'].includes(r));

  async function handleTogglePermission(perm) {
    const nextPerms = activeRolePerms.includes(perm)
      ? activeRolePerms.filter((p) => p !== perm)
      : [...activeRolePerms, perm];

    try {
      await apiClient.patch(`/admin/roles/${selectedRole}`, { permissions: nextPerms });
      dispatch(
        showToast({
          type: 'success',
          title: `Updated ${selectedRole} Permissions`,
          message: `Role now has ${nextPerms.length} granular permissions.`,
        })
      );
      loadData();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Permission Update Failed',
          message: err.response?.data?.message || 'Requires Admin role.',
        })
      );
    }
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    try {
      await apiClient.post('/admin/users', userForm);
      dispatch(
        showToast({
          type: 'success',
          title: `${userForm.role} Account Created`,
          message: `${userForm.displayName} (${userForm.email}) provisioned successfully.`,
        })
      );
      setUserModalOpen(false);
      setUserForm({
        displayName: '',
        email: '',
        role: 'CUSTOMER',
        institutionId: 'inst_01_meridian',
      });
      loadData();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Provisioning Error',
          message: err.response?.data?.message || 'Unable to create user account.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Users &amp; Permissions Management (Admin / Staff / Customer)
          </h1>
          <p className="text-xs text-slate-500">
            Manage platform Admin and Customer accounts and configure role-based authorization
            grants
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setUserModalOpen(true)}
            className="inline-flex items-center gap-1.5 bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold px-4 py-2 rounded"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Admin / Staff / Customer User</span>
          </button>
          <SimulatedBadge />
        </div>
      </div>

      {/* Interactive Granular RBAC Permission Matrix (ADMIN & CUSTOMER) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-bold text-navy-900 uppercase tracking-wider">
              Role Permission Matrix Configurator (Admin / Staff / Customer)
            </h2>
            <p className="text-xs text-slate-500">
              Select a role and toggle server-enforced permission grants (maker-checker enforced for sensitive ops).
            </p>
          </div>
          <select
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
            className="border border-slate-300 rounded px-3 py-1.5 text-xs font-mono font-bold bg-white"
          >
            {(data?.roles || ['ADMIN', 'STAFF', 'CUSTOMER']).map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {allPermissions.map((perm) => {
            const granted = activeRolePerms.includes(perm);
            return (
              <button
                key={perm}
                type="button"
                onClick={() => handleTogglePermission(perm)}
                className={`p-2.5 rounded border text-left text-xs flex items-center justify-between transition-colors ${
                  granted
                    ? 'bg-blue-50 border-blue-300 text-navy-900 font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                }`}
              >
                <span className="font-mono text-[11px] truncate">{perm}</span>
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center ${
                    granted ? 'bg-blue-700 text-white' : 'border border-slate-300 bg-white'
                  }`}
                >
                  {granted && <Check className="w-3 h-3" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Users Directory Table (Admin & Customer) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <h3 className="text-sm font-bold text-navy-900">
          Registered Platform Users (Admin &amp; Customer Directory)
        </h3>
        <div className="overflow-x-auto border border-slate-200 rounded">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">Display Name</th>
                <th className="px-3 py-2.5">Email</th>
                <th className="px-3 py-2.5">User Role</th>
                <th className="px-3 py-2.5">Assigned Entity / Institution</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(data?.users || []).map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-bold text-navy-900">{u.displayName}</td>
                  <td className="px-3 py-2 font-mono">{u.email}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                        u.role === 'ADMIN'
                          ? 'bg-red-100 text-red-900'
                          : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-600">
                    {u.institutionName || 'CENTRAL RESERVE Administration'}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge status={u.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title="Provision New Admin / Staff / Customer User"
      >
        <form onSubmit={handleCreateUser} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Full Name</label>
            <input
              required
              value={userForm.displayName}
              onChange={(e) => setUserForm({ ...userForm, displayName: e.target.value })}
              placeholder="e.g. Jordan Mercer"
              className="w-full border border-slate-300 rounded px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Email Address</label>
            <input
              required
              type="email"
              value={userForm.email}
              onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
              placeholder="jordan@centralreserve.org"
              className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">User Type / Role</label>
            <select
              value={userForm.role}
              onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
              className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
            >
              <option value="CUSTOMER">CUSTOMER</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
          {userForm.role === 'CUSTOMER' && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Linked Participating Institution
              </label>
              <select
                value={userForm.institutionId}
                onChange={(e) => setUserForm({ ...userForm, institutionId: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
              >
                {institutions.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name} ({inst.demoRoutingId})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUserModalOpen(false)}
              className="px-4 py-2 rounded border border-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-navy-900 text-white font-semibold"
            >
              Create {userForm.role} User
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ============================================================================
// 2. EMAIL TEMPLATE EDITOR & WATERMARKED PDF DOCUMENT GENERATOR
// ============================================================================
export function AdminEmailDocumentsPage() {
  const dispatch = useDispatch();
  const [templates, setTemplates] = useState([]);
  const [sentLog, setSentLog] = useState([]);
  const [selectedTpl, setSelectedTpl] = useState(null);

  const loadTemplates = useCallback(async () => {
    const res = await apiClient.get('/email-templates');
    const list = res.data.templates || [];
    setTemplates(list);
    setSentLog(res.data.sentEmailLog || []);
    if (list.length > 0 && !selectedTpl) {
      setSelectedTpl(list[0]);
    }
  }, [selectedTpl]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  async function handleSaveTemplate(e) {
    e.preventDefault();
    if (!selectedTpl) return;
    try {
      await apiClient.put(`/email-templates/${selectedTpl.id}`, selectedTpl);
      dispatch(
        showToast({
          type: 'success',
          title: 'Email Template Saved',
          message: `Updated ${selectedTpl.templateKey} configuration in Cloud Firestore.`,
        })
      );
      loadTemplates();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Save Error',
          message: 'Unable to update email template.',
        })
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Email Notification Template Editor &amp; Watermarked PDF Document Suite
          </h1>
          <p className="text-xs text-slate-500">
            Configure all 9 institutional email notification templates and generate all 8
            official PDF statements
          </p>
        </div>
        <SimulatedBadge />
      </div>

      {/* All 8 Required Watermarked PDF Documents Suite */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-navy-900 uppercase tracking-wider">
              Watermarked Institutional PDF Document Generator (8 Document Types)
            </h2>
            <p className="text-xs text-slate-500">
              All PDF statements include official CENTRAL RESERVE document formatting

            </p>
          </div>
          <SimulatedBadge />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            ['account-summary', 'acc_01_primary', '1. Institutional Account Summary'],
            ['account-confirmation', 'acc_01_primary', '2. Simulated Account Confirmation'],
            ['account-statement', 'acc_01_primary', '3. Reserve Account Statement'],
            ['transaction-receipt', 'fw_sim_1000', '4. Double-Entry Transaction Receipt'],
            ['settlement-report', 'CR-STL-DAILY', '5. RTGS & ACH Settlement Report'],
            ['compliance-report', 'inst_01_meridian', '6. Prudential Compliance Report'],
            ['lending-summary', 'dwl_seed_100', '7. Discount Window Lending Summary'],
            ['financial-activity-report', 'CR-EXEC-2026', '8. Financial Activity Report'],
          ].map(([type, id, title]) => (
            <div
              key={type}
              className="p-3.5 rounded border border-slate-200 bg-slate-50 flex flex-col justify-between gap-2.5"
            >
              <div>
                <div className="text-xs font-bold text-navy-900">{title}</div>
                <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                  Official Electronic Document
                </div>
              </div>
              <PdfDownloadButton type={type} id={id} label="Generate Watermarked PDF" />
            </div>
          ))}
        </div>
      </div>

      {/* Email Template Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-navy-900 mb-2">
            9 Notification Template Categories
          </h3>
          {templates.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedTpl(t)}
              className={`w-full text-left p-2.5 rounded border text-xs transition-colors ${
                selectedTpl?.id === t.id
                  ? 'bg-navy-900 text-white border-navy-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="font-bold">{t.name}</div>
              <div className="text-[10px] font-mono opacity-80">{t.templateKey}</div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-5">
          {selectedTpl && (
            <form onSubmit={handleSaveTemplate} className="space-y-3.5 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-navy-900">
                    Editing Template: {selectedTpl.name}
                  </h3>
                  <div className="text-[11px] font-mono text-slate-500">
                    Dynamic Variables: {(selectedTpl.variables || []).map((v) => `{{${v}}}`).join(', ')}
                  </div>
                </div>
                <SimulatedBadge />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Logo Header Text
                  </label>
                  <input
                    value={selectedTpl.logoText || ''}
                    onChange={(e) =>
                      setSelectedTpl({ ...selectedTpl, logoText: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Notification Category
                  </label>
                  <input
                    value={selectedTpl.category || ''}
                    onChange={(e) =>
                      setSelectedTpl({ ...selectedTpl, category: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email Subject</label>
                <input
                  value={selectedTpl.subject || ''}
                  onChange={(e) => setSelectedTpl({ ...selectedTpl, subject: e.target.value })}
                  className="w-full border border-slate-300 rounded px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Banner Header</label>
                <input
                  value={selectedTpl.headerTitle || ''}
                  onChange={(e) =>
                    setSelectedTpl({ ...selectedTpl, headerTitle: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  HTML Body Content (Supports Dynamic Variables)
                </label>
                <textarea
                  rows={4}
                  value={selectedTpl.bodyHtml || ''}
                  onChange={(e) => setSelectedTpl({ ...selectedTpl, bodyHtml: e.target.value })}
                  className="w-full border border-slate-300 rounded px-3 py-2 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mandatory Watermark Footer
                </label>
                <input
                  value={selectedTpl.footerText || ''}
                  onChange={(e) =>
                    setSelectedTpl({ ...selectedTpl, footerText: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded px-3 py-2 font-mono bg-slate-50"
                />
              </div>

              <button
                type="submit"
                className="bg-navy-900 hover:bg-navy-800 text-white font-semibold px-5 py-2.5 rounded"
              >
                Save Email Template Configuration
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. REPORTING AND ANALYTICS CENTER (CSV & WATERMARKED PDF EXPORT)
// ============================================================================
export function AdminReportsAnalyticsPage() {
  const [reportData, setReportData] = useState(null);
  const [activeCategory, setActiveCategory] = useState('transactions');
  const [search, setSearch] = useState('');

  useEffect(() => {
    apiClient
      .get('/reports/analytics')
      .then((res) => setReportData(res.data.reports))
      .catch(() => {});
  }, []);

  const categories = [
    { key: 'transactions', label: 'Daily & Monthly Transactions', pdfType: 'financial-activity-report' },
    { key: 'reserveAccounts', label: 'Reserve Balance Reports', pdfType: 'account-summary' },
    { key: 'settlements', label: 'Settlement Reports', pdfType: 'settlement-report' },
    { key: 'treasuryTransactions', label: 'Treasury Activity Reports', pdfType: 'financial-activity-report' },
    { key: 'policyHistory', label: 'Monetary Policy Reports', pdfType: 'financial-activity-report' },
    { key: 'supervisionCases', label: 'Compliance & Supervision', pdfType: 'compliance-report' },
    { key: 'discountWindowLoans', label: 'Discount Window Lending', pdfType: 'lending-summary' },
    { key: 'auditLogs', label: 'Staff & Administrative Audit', pdfType: 'financial-activity-report' },
  ];

  const rows = (reportData?.[activeCategory] || []).filter((item) =>
    JSON.stringify(item).toLowerCase().includes(search.toLowerCase())
  );

  function handleExportCurrentCsv() {
    if (rows.length === 0) return;
    const keys = Object.keys(rows[0]).filter((k) => typeof rows[0][k] !== 'object');
    exportRowsToCsv(
      `report-${activeCategory}`,
      keys,
      rows.map((r) => keys.map((k) => r[k]))
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Enterprise Reporting &amp; Analytics Center
          </h1>
          <p className="text-xs text-slate-500">
            Generate, filter, and export CSV and watermarked PDF reports across all 11 reporting
            domains
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCurrentCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5 text-blue-700" />
            <span>Export Current Report CSV</span>
          </button>
          <PdfDownloadButton
            type="financial-activity-report"
            id={activeCategory}
            label="Export Watermarked PDF"
          />
          <SimulatedBadge />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((c) => (
              <button
                key={c.key}
                onClick={() => setActiveCategory(c.key)}
                className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                  activeCategory === c.key
                    ? 'bg-navy-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter records..."
            className="border border-slate-300 rounded px-3 py-1.5 text-xs w-64"
          />
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2">Record ID / Reference</th>
                <th className="px-3 py-2">Primary Entity / Account</th>
                <th className="px-3 py-2">Classification / Type</th>
                <th className="px-3 py-2 text-right">Metric / Value</th>
                <th className="px-3 py-2">Status / Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.slice(0, 30).map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-mono font-bold text-navy-900">
                    {r.referenceNumber ||
                      r.accountNumber ||
                      r.settlementId ||
                      r.caseNumber ||
                      r.loanNumber ||
                      r.meetingCode ||
                      r.id}
                  </td>
                  <td className="px-3 py-2">
                    {r.institutionName ||
                      r.sourceInstitutionName ||
                      r.counterpartyInstitutionName ||
                      r.actorEmail ||
                      'CENTRAL RESERVE'}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px]">
                    {r.transactionType ||
                      r.accountType ||
                      r.channel ||
                      r.riskCategory ||
                      r.facilityType ||
                      r.action ||
                      r.decisionType}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                    {r.amountMinor !== undefined
                      ? formatMinorToUSD(r.amountMinor)
                      : r.balanceMinor !== undefined
                      ? formatMinorToUSD(r.balanceMinor)
                      : r.grossVolumeMinor !== undefined
                      ? formatMinorToUSD(r.grossVolumeMinor)
                      : r.principalAmountMinor !== undefined
                      ? formatMinorToUSD(r.principalAmountMinor)
                      : r.effectiveFedFundsRateBps !== undefined
                      ? `${(r.effectiveFedFundsRateBps / 100).toFixed(2)}%`
                      : r.resourceType || 'N/A'}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge
                      status={
                        r.status ||
                        r.decisionType ||
                        (r.timestamp || r.createdAt || '').slice(0, 10)
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. AUDIT LOGS, SECURITY EVENTS & SYSTEM DEMO DATA RESET PAGE
// ============================================================================
export function AdminAuditSecurityPage() {
  const dispatch = useDispatch();
  const [logs, setLogs] = useState({ auditLogs: [], securityEvents: [] });
  const [resetting, setResetting] = useState(false);

  const loadLogs = useCallback(async () => {
    const res = await apiClient.get('/admin/audit-logs');
    setLogs(res.data);
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  async function handleResetDemoSeed() {
    setResetting(true);
    try {
      const res = await apiClient.post('/admin/seed-reset');
      dispatch(
        showToast({
          type: 'success',
          title: 'Dataset Restored',
          message: `Re-seeded ${res.data.seedResult.institutionsCount} institutions, ${res.data.seedResult.reserveAccountsCount} reserve accounts, and ${res.data.seedResult.transactionsCount} double-entry transactions.`,
        })
      );
      loadLogs();
    } catch (err) {
      dispatch(
        showToast({
          type: 'error',
          title: 'Reset Error',
          message: err.response?.data?.message || 'Unable to reset dataset.',
        })
      );
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-navy-900">
            Audit Logs, Security Events &amp; System Data Management
          </h1>
          <p className="text-xs text-slate-500">
            Immutable administrative audit trail, authentication security monitor, and 1-click
            database reset
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleResetDemoSeed}
            disabled={resetting}
            className="inline-flex items-center gap-1.5 bg-red-800 hover:bg-red-700 text-white text-xs font-semibold px-4 py-2 rounded"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
            <span>
              {resetting ? 'Re-Seeding 35 Collections...' : 'Reset & Re-Seed Dataset'}
            </span>
          </button>
          <SimulatedBadge />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-bold text-navy-900">
            Immutable Administrative &amp; Ledger Audit Trail (<code className="font-mono">auditLogs</code>)
          </h3>
          <div className="overflow-x-auto border border-slate-200 rounded max-h-[480px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Timestamp</th>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(logs.auditLogs || []).map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                      {(a.timestamp || '').slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-navy-900">{a.actorEmail}</div>
                      <div className="font-mono text-[10px] text-slate-500">{a.actorRole}</div>
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-blue-800">{a.action}</td>
                    <td className="px-3 py-2 text-slate-700">{a.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-bold text-navy-900">
            Security &amp; Authentication Events (<code className="font-mono">securityEvents</code>)
          </h3>
          <div className="space-y-2.5 max-h-[480px] overflow-y-auto">
            {(logs.securityEvents || []).map((s) => (
              <div key={s.id} className="p-3 rounded border border-slate-200 bg-slate-50 text-xs">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-mono font-bold text-navy-900">{s.eventType}</span>
                  <StatusBadge status={s.severity} />
                </div>
                <div className="text-slate-700">{s.details}</div>
                <div className="text-[10px] font-mono text-slate-500 mt-1">
                  User: {s.email} • {(s.timestamp || '').slice(0, 19).replace('T', ' ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

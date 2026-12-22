import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  LayoutDashboard,
  Building2,
  Wallet,
  ArrowLeftRight,
  Landmark,
  TrendingUp,
  BarChart3,
  ShieldCheck,
  Banknote,
  Coins,
  Users,
  Mail,
  FileSpreadsheet,
  FileSearch,
  Settings,
  Bell,
  LogOut,
  Menu,
  Globe,
  Check,
  History,
  UserCircle2,
  Lock,
} from 'lucide-react';
import {
  logoutUser,
  toggleSidebar,
  setNotificationDrawerOpen,
  clearToast,
} from '../../store';
import apiClient from '../../api/client';
import {
  DemoWatermarkBanner,
  BrandLogo,
  SimulatedBadge,
  ToastBanner,
} from '../common/UIPrimitives';

const ADMIN_MENU = [
  { to: '/admin', label: 'Banking Operations', icon: Users, end: true },
];

const CUSTOMER_TOP_TABS = [
  { to: '/customer', label: 'Account Summary', end: true },
  { to: '/customer/history', label: 'Account History' },
  { to: '/customer/cards', label: 'Cards & Rewards' },
  { to: '/customer/payments', label: 'Pay & Transfer' },
  { to: '/customer/discount-window', label: 'Borrow Money' },
  { to: '/customer/currency', label: 'Services' },
  { to: '/customer/statements', label: 'Statements & Profile' },
  { to: '/customer/security', label: 'Security Center' },
];

export default function PortalLayout({ portalType = 'ADMIN' }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useSelector((state) => state.auth);
  const { sidebarCollapsed, notificationDrawerOpen, toast } = useSelector((state) => state.ui);
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    let mounted = true;
    async function loadNotifs() {
      try {
        const { data } = await apiClient.get('/notifications');
        if (mounted) setNotifications(data.notifications || []);
      } catch (err) {
        // ignore
      }
    }
    loadNotifs();
    return () => {
      mounted = false;
    };
  }, [location.pathname]);

  async function handleMarkRead(id) {
    try {
      await apiClient.patch(`/notifications/${id}/read`);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch (err) {
      // ignore
    }
  }

  function handleSignOut() {
    dispatch(logoutUser());
    navigate('/login');
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  // ============================================================================
  // CUSTOMER ONLINE BANKING TOP-TABBED WHITE & CREAM SHELL
  // (Inspired by classic clean online banking layouts in the uploaded images)
  // ============================================================================
  if (portalType === 'CUSTOMER') {
    const firstName = (user?.displayName || 'Customer').split(' ')[0];
    return (
      <div className="min-h-screen flex flex-col bg-cream-50 text-slate-900">
        <DemoWatermarkBanner />

        {/* Clean White Online Banking Header */}
        <header className="bg-white border-b border-cream-200 sticky top-0 z-40 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between py-3 gap-3">
              <div className="flex items-center justify-between gap-3 min-w-0">
                <Link to="/customer" className="block shrink-0 min-w-0">
                  <BrandLogo size="lg" />
                </Link>
                <button
                  onClick={handleSignOut}
                  className="sm:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded border border-cream-300 bg-white text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200 font-medium text-xs"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Sign Off</span>
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs flex-wrap sm:justify-end">
                {user?.role === 'ADMIN' && (
                  <Link
                    to="/admin"
                    className="px-3 py-2 sm:py-1.5 rounded border border-bank-blue/30 bg-bank-blueSoft text-bank-blue font-semibold hover:bg-blue-100/70 whitespace-nowrap"
                  >
                    Admin Portal
                  </Link>
                )}

                <Link
                  to="/customer/statements"
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded text-slate-600 hover:text-bank-blue hover:bg-cream-50 border border-transparent"
                >
                  <UserCircle2 className="w-4 h-4 text-slate-500" />
                  <span className="hidden md:inline">Profile &amp; Settings</span>
                  <span className="md:hidden">Profile</span>
                </Link>

                <button
                  onClick={() => dispatch(setNotificationDrawerOpen(!notificationDrawerOpen))}
                  className="relative inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded border border-cream-200 bg-cream-50 text-slate-700 hover:border-bank-blue/40"
                  title="Alerts & Inbox"
                >
                  <Bell className="w-4 h-4 text-bank-blue" />
                  <span className="hidden sm:inline">Inbox</span>
                  {unreadCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold inline-flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                <button
                  onClick={handleSignOut}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-cream-300 bg-white text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200 font-medium"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Sign Off</span>
                </button>
              </div>
            </div>

            {/* Clean Online Banking Primary Tab Bar */}
            <nav className="flex items-center gap-1 overflow-x-auto border-t border-cream-200 py-2 text-xs -mx-4 px-4 sm:mx-0 sm:px-0">
              {CUSTOMER_TOP_TABS.map((tab) => (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end={tab.end}
                  className={({ isActive }) =>
                    `px-3 sm:px-3.5 py-2 rounded font-semibold whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-bank-blue text-white shadow-sm'
                        : 'text-slate-700 hover:bg-cream-100 hover:text-bank-blue'
                    }`
                  }
                >
                  {tab.label}
                </NavLink>
              ))}
            </nav>
          </div>

          {/* Subtle Warm Cream Sub-Link Strip */}
          <div className="bg-cream-100/80 border-t border-cream-200">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-3 text-slate-600 overflow-x-auto whitespace-nowrap pb-0.5">
                <Link to="/customer" className="hover:text-bank-blue font-medium">Summary</Link>
                <span className="text-cream-300">|</span>
                <Link to="/customer/history" className="hover:text-bank-blue font-medium">History</Link>
                <span className="text-cream-300">|</span>
                <Link to="/customer/accounts" className="hover:text-bank-blue font-medium">Account Details</Link>
                <span className="text-cream-300">|</span>
                <Link to="/customer/payments" className="hover:text-bank-blue font-medium">Pending ACH &amp; Wires</Link>
                <span className="text-cream-300">|</span>
                <Link to="/customer/discount-window" className="hover:text-bank-blue font-medium">Loan &amp; Credit</Link>
                <span className="text-cream-300">|</span>
                <Link to="/customer/statements" className="hover:text-bank-blue font-medium">Statements &amp; Download</Link>
              </div>
              <div className="text-slate-500 shrink-0">
                Welcome, <strong className="text-slate-800">{firstName}</strong>
              </div>
            </div>
          </div>
        </header>

        {/* Notification Drawer */}
        {notificationDrawerOpen && (
          <div className="bg-white border-b border-cream-300 shadow-sm">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
              <div className="flex items-center justify-between mb-3 gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Alerts &amp; Messages Inbox
                  </h4>
                </div>
                <button
                  onClick={() => dispatch(setNotificationDrawerOpen(false))}
                  className="text-xs text-bank-blue font-medium hover:underline shrink-0"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 max-h-64 overflow-y-auto">
                {notifications.slice(0, 6).map((n) => (
                  <div
                    key={n.id}
                    className={`p-3 rounded border text-xs flex flex-col justify-between ${
                      n.read
                        ? 'bg-cream-50 border-cream-200 text-slate-600'
                        : 'bg-bank-blueSoft/60 border-bank-blue/30 text-slate-900'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-[10px] mb-1">
                        <span className="font-mono uppercase font-semibold text-bank-blue">
                          {n.category}
                        </span>
                        <span className="text-slate-400">{(n.createdAt || '').slice(0, 10)}</span>
                      </div>
                      <div className="font-semibold text-slate-900">{n.title}</div>
                      <div className="text-slate-600 mt-0.5 line-clamp-2">{n.message}</div>
                    </div>
                    {!n.read && (
                      <button
                        onClick={() => handleMarkRead(n.id)}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] text-bank-blue font-medium hover:underline self-start"
                      >
                        <Check className="w-3 h-3" /> Mark Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Main Customer Online Banking Workspace */}
        <main className="flex-1 py-6">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <Outlet />
          </div>
        </main>

        {/* Clean Online Banking Footer */}
        <footer className="bg-white border-t border-cream-200 py-5 mt-8 text-xs text-slate-500">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="break-words">
              <strong>Federal Reserve Bank of New York</strong>
            </div>
            <div className="text-[11px] text-slate-400">
              © {new Date().getFullYear()} Federal Reserve Bank of New York
            </div>
          </div>
        </footer>

        <ToastBanner toast={toast} onDismiss={() => dispatch(clearToast())} />
      </div>
    );
  }

  // ============================================================================
  // ADMIN PORTAL CLEAN WHITE & CREAM SIDEBAR SHELL
  // ============================================================================
  return (
    <div className="min-h-screen flex flex-col bg-cream-50 text-slate-900">
      <DemoWatermarkBanner />

      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Admin Sidebar / Mobile Top Menu */}
        <aside className="bg-white text-slate-700 border-b md:border-b-0 md:border-r border-cream-200 flex flex-col shrink-0 md:w-64">
          <div className="px-4 py-3 bg-cream-50 border-b border-cream-200">
            <div className="text-[10px] font-mono uppercase tracking-wider text-bank-blue font-semibold">
              Administration Console
            </div>
            <div className="text-xs font-bold text-slate-900 truncate mt-0.5">ADMIN PORTAL</div>
          </div>

          <nav className="overflow-x-auto md:overflow-y-auto py-2 md:py-3 px-2 flex md:block gap-1 md:space-y-0.5">
            {ADMIN_MENU.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={item.label}
                  className={({ isActive }) =>
                    `flex items-center gap-2 md:gap-3 px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-bank-blue text-white shadow-sm'
                        : 'text-slate-700 hover:bg-cream-100 hover:text-slate-900'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {user?.role === 'ADMIN' && (
            <div className="p-3 border-t border-cream-200 bg-cream-50 space-y-1.5">
              <div className="text-[10px] font-mono uppercase text-slate-500 hidden md:block">Portal Switcher</div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <Link to="/admin" className="text-center py-2 md:py-1.5 rounded border bg-bank-blue border-bank-blue text-white font-semibold">Admin</Link>
                <Link to="/customer" className="text-center py-2 md:py-1.5 rounded border border-cream-300 bg-white text-slate-700 hover:bg-cream-100 font-semibold">Customer</Link>
              </div>
            </div>
          )}

          <div className="p-3 border-t border-cream-200 md:mt-auto">
            <button
              onClick={handleSignOut}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Off</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header className="bg-white border-b border-cream-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
                <span className="font-bold text-slate-900 truncate">Federal Reserve Bank of New York</span>
              </div>
            </div>

            <div className="flex items-center gap-3 justify-between sm:justify-end">


              <button
                onClick={() => dispatch(setNotificationDrawerOpen(!notificationDrawerOpen))}
                className="relative p-2 rounded border border-cream-200 bg-cream-50 text-slate-600 hover:bg-white"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              <div className="flex items-center gap-2.5 pl-2 border-l border-cream-200 min-w-0">
                <div className="w-8 h-8 rounded bg-bank-blue text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {(user?.displayName || 'AD').slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 text-left">
                  <div className="text-xs font-semibold text-slate-900 leading-none truncate">
                    {user?.displayName}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 mt-1">{user?.role}</div>
                </div>
              </div>
            </div>
          </header>

          {notificationDrawerOpen && (
            <div className="bg-white border-b border-cream-300 px-6 py-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Notification Center
                  </h4>
                  <SimulatedBadge />
                </div>
                <button
                  onClick={() => dispatch(setNotificationDrawerOpen(false))}
                  className="text-xs text-bank-blue hover:underline"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 max-h-48 overflow-y-auto">
                {notifications.slice(0, 6).map((n) => (
                  <div
                    key={n.id}
                    className={`p-3 rounded border text-xs flex flex-col justify-between ${
                      n.read
                        ? 'bg-cream-50 border-cream-200 text-slate-600'
                        : 'bg-bank-blueSoft/60 border-bank-blue/30 text-slate-900'
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{n.title}</div>
                      <div className="text-slate-600 mt-0.5 line-clamp-2">{n.message}</div>
                    </div>
                    {!n.read && (
                      <button
                        onClick={() => handleMarkRead(n.id)}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] text-bank-blue font-medium hover:underline self-start"
                      >
                        <Check className="w-3 h-3" /> Mark Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <main className="flex-1 overflow-y-auto p-6 bg-cream-50">
            <div className="max-w-7xl mx-auto space-y-6">
              <Outlet />
            </div>
          </main>
        </div>
      </div>

      <ToastBanner toast={toast} onDismiss={() => dispatch(clearToast())} />
    </div>
  );
}

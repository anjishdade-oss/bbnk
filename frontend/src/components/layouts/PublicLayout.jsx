import React from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { ArrowRight } from 'lucide-react';
import { DemoWatermarkBanner } from '../common/UIPrimitives';

export default function PublicLayout() {
  const { user } = useSelector((state) => state.auth);
  const navigate = useNavigate();

  function getActivePortalPath() {
    if (!user) return '/login';
    if (user.role === 'ADMIN' || user.portalType === 'ADMIN') return '/admin';
    return '/customer';
  }

  return (
    <div className="min-h-screen flex flex-col bg-cream-50 text-slate-900">
      <DemoWatermarkBanner />
      {/* Minimal Clean White Top Bar (no Home link, no Sign Up) */}
      {user && (
        <header className="bg-white border-b border-cream-200 sticky top-0 z-40">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-end gap-4">
            <button
              onClick={() => navigate(getActivePortalPath())}
              className="inline-flex items-center gap-2 bg-bank-blue hover:bg-bank-blueDark text-white text-xs font-semibold px-4 py-2 rounded-md transition-colors"
            >
              <span>Go to {user.role === 'ADMIN' ? 'Admin' : 'Account'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col justify-center">
        <Outlet />
      </main>

      {/* Minimal Clean Footer */}
      <footer className="bg-white border-t border-cream-200 py-5 text-xs text-slate-500">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-center text-center">
          <div className="font-medium text-slate-700 break-words">
            © {new Date().getFullYear()} Federal Reserve Bank of New York.
          </div>
        </div>
      </footer>
    </div>
  );
}

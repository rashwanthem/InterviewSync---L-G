import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, MonitorPlay, Layers, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import StatusBadge from './StatusBadge';

export default function Layout({ title, subtitle, actions, children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="relative min-h-screen bg-white">
      {/* Subtle ambient top glow for visual depth */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-56 bg-gradient-to-b from-indigo-50/50 via-slate-50/20 to-transparent" />

      <header className="sticky top-0 z-30 border-b border-[#E5E7EB]/90 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/" className="group flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#4F46E5] to-indigo-700 text-white shadow-sm transition group-hover:scale-105 group-hover:shadow-md">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-extrabold leading-none tracking-tight text-slate-900">
                  InterviewSync
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                  On-Site Drive Orchestrator
                </p>
              </div>
            </Link>
            {user && (
              <div className="ml-2 hidden sm:inline-flex">
                <StatusBadge value={user.role} />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {user?.role === 'ADMIN' && location.pathname !== '/admin' && (
              <Link to="/admin" className="btn-secondary !px-3 !py-1.5 text-xs">
                <Shield className="h-3.5 w-3.5 text-[#4F46E5]" />
                Admin
              </Link>
            )}
            {user && user.role !== 'CANDIDATE' && (
              <Link to="/lobby" className="btn-secondary !px-3 !py-1.5 text-xs">
                <MonitorPlay className="h-3.5 w-3.5 text-[#059669]" />
                Live Lobby
              </Link>
            )}
            {user && (
              <>
                <div className="hidden items-center gap-2 rounded-xl border border-[#E5E7EB] bg-slate-50/70 px-3 py-1 sm:flex">
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#4F46E5] to-violet-600 text-[10px] font-bold text-white">
                    {String(user.name || 'U').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="text-left leading-tight">
                    <p className="text-xs font-semibold text-slate-900">{user.name}</p>
                    <p className="text-[10px] text-slate-500">{user.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn-secondary !px-3 !py-1.5 text-xs hover:!border-rose-200 hover:!bg-rose-50 hover:!text-[#DC2626]"
                  title="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {(title || actions) && (
          <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {title}
              </h1>
              {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

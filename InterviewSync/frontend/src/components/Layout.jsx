import { Link, useNavigate } from 'react-router-dom';
import { LogOut, MonitorPlay, Layers } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Layout({ title, subtitle, actions, children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold leading-none text-slate-900">InterviewSync</p>
                <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                  On-Site Drive Orchestrator
                </p>
              </div>
            </Link>
            {user && (
              <span className="ml-2 hidden rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700 sm:inline-flex">
                {user.role}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link to="/lobby" className="btn-secondary !px-3 !py-1.5 text-xs">
              <MonitorPlay className="h-3.5 w-3.5" />
              Live Lobby
            </Link>
            {user && (
              <>
                <div className="hidden text-right sm:block">
                  <p className="text-xs font-semibold text-slate-900">{user.name}</p>
                  <p className="text-[11px] text-slate-500">{user.email}</p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn-secondary !px-3 !py-1.5 text-xs"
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

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {(title || actions) && (
          <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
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

import { Link } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getHomePathForRole } from '../components/ProtectedRoute';

export default function AccessDeniedPage({ requiredRoles = [] }) {
  const { user } = useAuth();
  const homePath = user ? getHomePathForRole(user.role) : '/login';

  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-4">
      <div className="card max-w-md p-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-[#DC2626]">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <p className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">
          403 Access Denied
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          You don’t have permission to view this page
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Your current role is <span className="font-semibold text-slate-900">{user?.role || 'Guest'}</span>
          {requiredRoles.length > 0 && (
            <>
              . This route requires{' '}
              <span className="font-semibold text-slate-900">{requiredRoles.join(' or ')}</span>.
            </>
          )}
        </p>
        <div className="mt-6 flex justify-center">
          <Link to={homePath} className="btn-primary">
            <ArrowLeft className="h-4 w-4" />
            Return to Your Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

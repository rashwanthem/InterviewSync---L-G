import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AccessDeniedPage from '../pages/AccessDeniedPage';

export function getHomePathForRole(role) {
  if (role === 'ADMIN') return '/admin';
  if (role === 'HR') return '/hr';
  if (role === 'INTERVIEWER') return '/interviewer';
  if (role === 'CANDIDATE') return '/candidate';
  return '/login';
}

export default function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#4F46E5] border-t-transparent" />
          Loading InterviewSync...
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <AccessDeniedPage requiredRoles={allowedRoles} />;
  }

  return children;
}

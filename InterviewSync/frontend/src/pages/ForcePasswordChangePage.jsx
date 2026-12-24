import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, CheckCircle2, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getHomePathForRole } from '../components/ProtectedRoute';

export default function ForcePasswordChangePage() {
  const { user, changePassword, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('New password must be different from your temporary password.');
      return;
    }

    setSubmitting(true);
    try {
      const updatedUser = await changePassword(currentPassword, newPassword);
      navigate(getHomePathForRole(updatedUser.role), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 via-white to-indigo-50/60 p-4">
      <div className="bg-dot-grid pointer-events-none absolute inset-0 opacity-60" />
      <div className="animate-blob-slow pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-200/40 blur-3xl" />
      <div className="animate-blob-reverse pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-emerald-200/40 blur-3xl" />

      <div className="animate-popup-in relative w-full max-w-md overflow-hidden rounded-3xl border border-[#E5E7EB] bg-white/95 shadow-2xl backdrop-blur-xl">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#D97706] via-[#4F46E5] to-[#059669]" />
        <div className="p-7 sm:p-8">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-[#D97706] ring-1 ring-amber-200">
            <Lock className="h-5 w-5" />
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Set Your Permanent Password
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Welcome, <span className="font-semibold text-slate-900">{user?.name}</span> (
            <span className="font-semibold text-[#4F46E5]">{user?.role}</span>). Your account was
            created with a temporary password. Choose a new password to continue.
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-[#DC2626]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Current Temporary Password
              </label>
              <input
                type="password"
                className="input-field"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter temporary password"
                required
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700">New Password</label>
                <span
                  className={`text-[11px] font-medium ${
                    newPassword.length >= 8 ? 'text-[#059669]' : 'text-slate-400'
                  }`}
                >
                  {newPassword.length} / 8 min chars
                </span>
              </div>
              <input
                type="password"
                className="input-field"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Confirm New Password
              </label>
              <input
                type="password"
                className="input-field"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                required
              />
            </div>

            <button type="submit" disabled={submitting} className="btn-success w-full !py-2.5">
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? 'Updating Password...' : 'Save Password & Continue'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/login');
            }}
            className="btn-secondary mt-3 w-full !py-2 text-xs"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

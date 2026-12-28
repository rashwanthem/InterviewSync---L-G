import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Layers,
  Users,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PasswordInput from '../components/PasswordInput';
import { getHomePathForRole } from '../components/ProtectedRoute';

export default function LoginPage() {
  const { login, register, sessionMessage, clearSessionMessage } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [primaryStackInput, setPrimaryStackInput] = useState('React, Node.js, MongoDB');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    clearSessionMessage();
    setSubmitting(true);

    try {
      let loggedInUser;
      if (mode === 'login') {
        loggedInUser = await login(email, password);
      } else {
        const primaryTechStack = primaryStackInput
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
        if (collegeName.trim().length < 2) {
          setError('Please enter your college name (at least 2 characters).');
          setSubmitting(false);
          return;
        }
        loggedInUser = await register({
          name,
          email,
          password,
          phone,
          collegeName: collegeName.trim(),
          primaryTechStack,
        });
      }
      navigate(getHomePathForRole(loggedInUser.role), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-br from-slate-50 via-white to-indigo-50/60 text-slate-900">
      {/* Animated background dot-grid & floating ambient gradient orbs */}
      <div className="bg-dot-grid pointer-events-none absolute inset-0 opacity-60" />
      <div className="animate-blob-slow pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-indigo-300/35 blur-3xl" />
      <div className="animate-blob-reverse pointer-events-none absolute -bottom-28 right-0 h-[28rem] w-[28rem] rounded-full bg-emerald-200/40 blur-3xl" />
      <div className="animate-blob-pulse pointer-events-none absolute left-1/3 top-1/3 h-72 w-72 rounded-full bg-sky-200/40 blur-3xl" />

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col justify-center px-4 py-10 sm:px-6 lg:flex-row lg:items-center lg:gap-14">
        {/* Left brand & quick demo credential helper */}
        <div className="animate-card-in mb-10 flex-1 lg:mb-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200/70 bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-[#4F46E5] shadow-sm backdrop-blur">
            <span className="h-2 w-2 rounded-full bg-[#059669] animate-pulse" />
            On-Site Hiring Drive Orchestration
          </div>

          <h1 className="mt-5 flex items-center gap-3 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#4F46E5] to-violet-600 text-white shadow-lg shadow-indigo-200">
              <Layers className="h-7 w-7" />
            </span>
            <span>
              Interview<span className="text-[#4F46E5]">Sync</span>
            </span>
          </h1>

          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
            Eliminate lobby bottlenecks with real-time floor &amp; cabin routing, drag-and-drop
            interviewer matching, collaborative conference rooms, and strict role-based security.
          </p>

          {/* Compact trust highlights */}
          <div className="mt-5 flex flex-wrap gap-3 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 ring-1 ring-[#E5E7EB]">
              <Users className="h-3.5 w-3.5 text-sky-600" />
              Conference Panel Rooms
            </span>
          </div>

          <p className="mt-6 max-w-md text-xs leading-relaxed text-slate-500">
            Staff accounts (Admin, HR, Interviewer) are provisioned by an administrator and routed
            automatically based on role after sign-in. Candidates can self-register using the{' '}
            <strong className="text-slate-700">Candidate Sign Up</strong> tab.
          </p>
        </div>

        {/* Right glass-white auth card */}
        <div className="animate-popup-in w-full max-w-md overflow-hidden rounded-3xl border border-white/80 bg-white/90 shadow-2xl shadow-indigo-900/10 backdrop-blur-xl">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#4F46E5] via-sky-500 to-[#059669]" />
          <div className="p-7 sm:p-8">
            <div className="mb-6 flex rounded-xl border border-[#E5E7EB] bg-slate-100/80 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 rounded-lg py-2 text-sm font-semibold transition-all ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`flex-1 rounded-lg py-2 text-sm font-semibold transition-all ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                Candidate Sign Up
              </button>
            </div>

            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
              {mode === 'login' ? 'Welcome back' : 'Register as a Candidate'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {mode === 'login'
                ? 'Sign in with your assigned drive account.'
                : 'Public signup creates a Candidate account only.'}
            </p>

            {sessionMessage && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-[#D97706]">
                <Clock className="h-4 w-4 shrink-0" />
                {sessionMessage}
              </div>
            )}

            {error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-[#DC2626]">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Full Name
                    </label>
                    <input
                      className="input-field"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g., Priya Sharma"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label>
                    <input
                      className="input-field"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      College Name *
                    </label>
                    <input
                      className="input-field"
                      value={collegeName}
                      onChange={(e) => setCollegeName(e.target.value)}
                      placeholder="e.g., NIT Surathkal"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Primary Tech Stack (comma-separated)
                    </label>
                    <input
                      className="input-field"
                      value={primaryStackInput}
                      onChange={(e) => setPrimaryStackInput(e.target.value)}
                      placeholder="React, Node.js, MongoDB"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  className="input-field"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@yopmail.com"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Password</label>
                <PasswordInput
                  name="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </div>

              <button type="submit" disabled={submitting} className="btn-primary w-full !py-2.5">
                {submitting ? (
                  'Please wait...'
                ) : mode === 'login' ? (
                  <>
                    Sign In
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  'Register & Enter Queue'
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

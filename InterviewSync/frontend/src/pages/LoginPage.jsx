import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Layers,
  Shield,
  Briefcase,
  UserCheck,
  Users,
  Clock,
  ArrowRight,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PasswordInput from '../components/PasswordInput';
import { getHomePathForRole } from '../components/ProtectedRoute';

const DEMO_ACCOUNTS = [
  {
    label: 'Admin',
    email: 'admin_1@yopmail.com',
    password: 'Test@1234',
    icon: Shield,
    accent: 'from-slate-900 to-slate-700',
    ring: 'hover:border-slate-400',
    desc: 'User & role management, interview structures, audit logs',
  },
  {
    label: 'HR Coordinator',
    email: 'hr_1@yopmail.com',
    password: 'Test@1234',
    icon: Briefcase,
    accent: 'from-[#4F46E5] to-indigo-700',
    ring: 'hover:border-[#4F46E5]',
    desc: 'Skill matching, drag-and-drop, rooms & result release',
  },
  {
    label: 'Interviewer',
    email: 'interviewer_1@yopmail.com',
    password: 'Test@1234',
    icon: UserCheck,
    accent: 'from-sky-600 to-cyan-600',
    ring: 'hover:border-sky-500',
    desc: 'Slot lock manager, accept/reject & evaluations',
  },
  {
    label: 'Candidate',
    email: 'candidate_1@yopmail.com',
    password: 'Test@1234',
    icon: Users,
    accent: 'from-[#059669] to-teal-600',
    ring: 'hover:border-[#059669]',
    desc: 'Portfolio links & gated live routing',
  },
];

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

  const applyDemoAccount = (demo) => {
    setMode('login');
    setEmail(demo.email);
    setPassword(demo.password);
    setError('');
    clearSessionMessage();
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
              <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
              Atomic Double-Booking Lock
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 ring-1 ring-[#E5E7EB]">
              <Lock className="h-3.5 w-3.5 text-[#4F46E5]" />
              15-Min Idle Auto-Logout
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 ring-1 ring-[#E5E7EB]">
              <Users className="h-3.5 w-3.5 text-sky-600" />
              Conference Panel Rooms
            </span>
          </div>

          <div className="mt-8 space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Quick Demo Credentials (Local Testing)
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {DEMO_ACCOUNTS.map((demo, idx) => {
                const Icon = demo.icon;
                return (
                  <button
                    key={demo.email}
                    type="button"
                    onClick={() => applyDemoAccount(demo)}
                    style={{ animationDelay: `${idx * 65}ms` }}
                    className={`animate-card-in card-interactive group rounded-2xl border border-[#E5E7EB] bg-white/85 p-3.5 text-left shadow-sm backdrop-blur ${demo.ring}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br ${demo.accent} text-white shadow-sm transition group-hover:scale-105`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <p className="text-sm font-bold text-slate-900">{demo.label}</p>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#4F46E5]" />
                    </div>
                    <p className="mt-2 text-[11px] leading-snug text-slate-500">{demo.desc}</p>
                    <p className="mt-1 font-mono text-[10px] text-slate-400">{demo.email}</p>
                  </button>
                );
              })}
            </div>
          </div>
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

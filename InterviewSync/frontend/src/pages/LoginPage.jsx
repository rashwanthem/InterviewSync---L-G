import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Layers, MonitorPlay, ArrowRight, UserCheck, Users, Briefcase } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getHomePathForRole } from '../components/ProtectedRoute';

const DEMO_ACCOUNTS = [
  {
    label: 'HR Coordinator',
    email: 'hr@interviewsync.demo',
    role: 'HR',
    icon: Briefcase,
    desc: 'Smart Matching, Room Allocator & Exceptions',
  },
  {
    label: 'Interviewer',
    email: 'arjun.interviewer@interviewsync.demo',
    role: 'INTERVIEWER',
    icon: UserCheck,
    desc: 'Slot Lock Manager & Evaluation Console',
  },
  {
    label: 'Candidate',
    email: 'karthik.candidate@interviewsync.demo',
    role: 'CANDIDATE',
    icon: Users,
    desc: 'Portfolio Builder & Live Queue Routing',
  },
];

export default function LoginPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [primaryStackInput, setPrimaryStackInput] = useState('React, Node.js, MongoDB');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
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
        loggedInUser = await register({
          name,
          email,
          password,
          phone,
          role: 'CANDIDATE',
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

  const applyDemoAccount = (demoEmail) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword('Password@123');
    setError('');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center px-4 py-10 sm:px-6 lg:flex-row lg:items-center lg:gap-12">
        {/* Left brand & demo shortcuts */}
        <div className="mb-10 flex-1 lg:mb-0">
          <div className="inline-flex items-center gap-2.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-indigo-200 ring-1 ring-white/15">
            <Layers className="h-4 w-4 text-indigo-300" />
            On-Site Hiring Drive Orchestration
          </div>
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight sm:text-5xl">
            InterviewSync
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300">
            Eliminate lobby bottlenecks with real-time floor & cabin routing, skill-based smart
            interviewer matching, double-booking prevention, and multi-round feedback timelines.
          </p>

          <div className="mt-8 space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              Quick Demo Credentials (Password: Password@123)
            </p>
            <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {DEMO_ACCOUNTS.map(({ label, email: demoEmail, desc, icon: Icon }) => (
                <button
                  key={demoEmail}
                  type="button"
                  onClick={() => applyDemoAccount(demoEmail)}
                  className="rounded-2xl border border-white/10 bg-white/5 p-3.5 text-left transition hover:border-indigo-400/50 hover:bg-white/10"
                >
                  <Icon className="h-4 w-4 text-indigo-300" />
                  <p className="mt-2 text-sm font-semibold text-white">{label}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-300">{desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6">
            <Link
              to="/lobby"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              <MonitorPlay className="h-4 w-4 text-emerald-400" />
              Open Public Live Lobby Display
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Right auth card */}
        <div className="w-full max-w-md rounded-3xl bg-white p-7 text-slate-900 shadow-2xl">
          <div className="mb-6 flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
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
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              Candidate Walk-In
            </button>
          </div>

          <h2 className="text-xl font-bold text-slate-900">
            {mode === 'login' ? 'Welcome back' : 'Register for today’s drive'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {mode === 'login'
              ? 'Sign in with your drive credentials.'
              : 'Join the live queue and complete your portfolio links.'}
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name</label>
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
                placeholder="you@interviewsync.demo"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Password</label>
              <input
                type="password"
                className="input-field"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full !py-2.5">
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : 'Register & Enter Queue'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

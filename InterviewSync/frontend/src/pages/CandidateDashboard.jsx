import { useEffect, useState, useCallback } from 'react';
import {
  MapPin,
  Clock,
  Save,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import CandidateLinks from '../components/CandidateLinks';
import FeedbackTimeline from '../components/FeedbackTimeline';
import { apiRequest } from '../api/client';

export default function CandidateDashboard() {
  const [candidate, setCandidate] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [waitPrediction, setWaitPrediction] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    primaryTechStack: '',
    secondaryTechStack: '',
    experienceYears: 0,
    linkedin: '',
    leetcode: '',
    github: '',
    portfolio: '',
  });

  const loadData = useCallback(async () => {
    setError('');
    try {
      const data = await apiRequest('/candidates/me/routing');
      const cand = data.candidate;
      setCandidate(cand);
      setTimeline(data.timeline || []);
      setForm({
        fullName: cand.fullName || '',
        phone: cand.phone || '',
        primaryTechStack: (cand.primaryTechStack || []).join(', '),
        secondaryTechStack: (cand.secondaryTechStack || []).join(', '),
        experienceYears: cand.experienceYears || 0,
        linkedin: cand.links?.linkedin || '',
        leetcode: cand.links?.leetcode || '',
        github: cand.links?.github || '',
        portfolio: cand.links?.portfolio || '',
      });

      const waitData = await apiRequest(`/ai/wait-time/${cand._id}`).catch(() => null);
      setWaitPrediction(waitData);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 15000);
    return () => clearInterval(interval);
  }, [loadData]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setToast('');
    try {
      const payload = {
        fullName: form.fullName,
        phone: form.phone,
        primaryTechStack: form.primaryTechStack
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        secondaryTechStack: form.secondaryTechStack
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        experienceYears: Number(form.experienceYears) || 0,
        links: {
          linkedin: form.linkedin.trim(),
          leetcode: form.leetcode.trim(),
          github: form.github.trim(),
          portfolio: form.portfolio.trim(),
        },
      };
      const updated = await apiRequest('/candidates/me/profile', {
        method: 'PUT',
        body: payload,
      });
      setCandidate((prev) => ({ ...prev, ...updated }));
      setToast('Profile and portfolio links updated successfully.');
      setTimeout(() => setToast(''), 4000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Layout title="Candidate Portal" subtitle="Loading your live routing status...">
        <div className="card p-10 text-center text-sm text-slate-500">Loading...</div>
      </Layout>
    );
  }

  const graceRemainingMin = candidate?.delayGraceUntil
    ? Math.max(0, Math.ceil((new Date(candidate.delayGraceUntil).getTime() - Date.now()) / 60000))
    : null;

  return (
    <Layout
      title={`Welcome, ${candidate?.fullName || 'Candidate'}`}
      subtitle="Live interview routing, queue position, and portfolio profile builder."
      actions={
        <button type="button" onClick={loadData} className="btn-secondary">
          <RefreshCw className="h-4 w-4" />
          Refresh Status
        </button>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {toast && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" />
          {toast}
        </div>
      )}

      {/* Location Privacy Gate: awaiting interviewer acceptance vs confirmed Floor/Cabin */}
      {candidate?.routingStatus === 'AWAITING_INTERVIEWER_CONFIRMATION' ? (
        <div className="mb-6 rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#D97706] text-white">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#D97706]">
                Awaiting Interviewer Confirmation
              </p>
              <p className="mt-0.5 text-base font-bold text-slate-900">
                Your assignment is pending acceptance by the interviewer.
              </p>
              <p className="mt-0.5 text-xs text-slate-700">
                For privacy and coordination, your floor and cabin number will appear here
                immediately once the interviewer accepts.
              </p>
            </div>
          </div>
        </div>
      ) : (
        candidate?.assignedFloor &&
        candidate?.assignedCabin && (
          <div className="mb-6 rounded-2xl border-2 border-[#4F46E5] bg-indigo-50/60 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#4F46E5] text-white">
                  <MapPin className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#4F46E5]">
                    You Are Assigned — Please Proceed Now
                  </p>
                  <p className="mt-0.5 text-xl font-extrabold text-slate-900">
                    Floor {candidate.assignedFloor}, Cabin {candidate.assignedCabin}
                  </p>
                  <p className="mt-0.5 text-sm text-slate-700">
                    Round:{' '}
                    <span className="font-semibold">
                      {String(candidate.currentRound || '').replace(/_/g, ' ')}
                    </span>
                    {candidate.assignedInterviewId?.interviewerId?.fullName && (
                      <>
                        {' '}
                        • Interviewer:{' '}
                        <span className="font-semibold">
                          {candidate.assignedInterviewId.interviewerId.fullName}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              <StatusBadge value={candidate.status} />
            </div>
          </div>
        )
      )}

      {/* Result Privacy Banner */}
      {candidate?.resultVisibility !== 'RELEASED' && (
        <div className="mb-6 rounded-2xl border border-[#E5E7EB] bg-slate-50 px-4 py-3 text-xs text-slate-700">
          <span className="font-bold text-slate-900">Result Status: PENDING HR RELEASE.</span>{' '}
          Your final outcome and round verdicts stay hidden until HR explicitly releases your
          result.
        </div>
      )}

      {/* Live routing summary cards */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Status</p>
          <div className="mt-2.5 flex items-center gap-2">
            <StatusBadge value={candidate?.status} />
          </div>
          {candidate?.status === 'DELAYED' && graceRemainingMin !== null && (
            <p className="mt-2 flex items-center gap-1 text-xs font-medium text-orange-700">
              <AlertTriangle className="h-3.5 w-3.5" />
              {graceRemainingMin} min grace window left
            </p>
          )}
        </div>

        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Current Round
          </p>
          <div className="mt-2.5">
            <StatusBadge value={candidate?.currentRound} />
          </div>
          <p className="mt-2 text-xs text-slate-500">Flow: TECH 1 → TECH 2 → GENERAL HR</p>
        </div>

        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Queue Position
          </p>
          <p className="mt-1 text-3xl font-extrabold text-slate-900">
            {candidate?.queuePosition ? `#${candidate.queuePosition}` : '—'}
          </p>
          {waitPrediction && candidate?.status === 'WAITING' && (
            <p className="mt-1 flex items-center gap-1 text-xs text-indigo-700">
              <Sparkles className="h-3 w-3" />
              Est. wait: {waitPrediction.rangeLabel}
            </p>
          )}
        </div>

        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Assigned Location
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 text-lg font-bold text-slate-900">
            <MapPin className="h-4 w-4 text-brand-600" />
            {candidate?.assignedFloor
              ? `Floor ${candidate.assignedFloor}, Cabin ${candidate.assignedCabin}`
              : 'Lobby Waiting Area'}
          </p>
          {candidate?.assignedInterviewId?.interviewerId?.fullName && (
            <p className="mt-1 text-xs text-slate-500">
              Panel: {candidate.assignedInterviewId.interviewerId.fullName}
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Profile & Portfolio Builder */}
        <div className="card p-6 lg:col-span-2">
          <h2 className="text-lg font-bold text-slate-900">Profile & Portfolio Builder</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Keep your tech stack and clickable links updated so interviewers can review them before
            your round.
          </p>

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name</label>
                <input
                  className="input-field"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label>
                <input
                  className="input-field"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Primary Tech Stack (comma-separated)
                </label>
                <input
                  className="input-field"
                  value={form.primaryTechStack}
                  onChange={(e) => setForm({ ...form, primaryTechStack: e.target.value })}
                  placeholder="React, Node.js, MongoDB"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Secondary Tech Stack
                </label>
                <input
                  className="input-field"
                  value={form.secondaryTechStack}
                  onChange={(e) => setForm({ ...form, secondaryTechStack: e.target.value })}
                  placeholder="Express, Docker, TypeScript"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  LinkedIn URL
                </label>
                <input
                  className="input-field"
                  value={form.linkedin}
                  onChange={(e) => setForm({ ...form, linkedin: e.target.value })}
                  placeholder="https://linkedin.com/in/..."
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  LeetCode URL
                </label>
                <input
                  className="input-field"
                  value={form.leetcode}
                  onChange={(e) => setForm({ ...form, leetcode: e.target.value })}
                  placeholder="https://leetcode.com/u/..."
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  GitHub URL
                </label>
                <input
                  className="input-field"
                  value={form.github}
                  onChange={(e) => setForm({ ...form, github: e.target.value })}
                  placeholder="https://github.com/..."
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Hosted Live Project URL
                </label>
                <input
                  className="input-field"
                  value={form.portfolio}
                  onChange={(e) => setForm({ ...form, portfolio: e.target.value })}
                  placeholder="https://your-project.vercel.app"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <CandidateLinks links={candidate?.links} />
              <button type="submit" disabled={saving} className="btn-primary">
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>

        {/* Live routing timeline & wait-time predictor */}
        <div className="space-y-6">
          <div className="card p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Clock className="h-4 w-4 text-brand-600" />
              Wait-Time Predictor
              <span className="ml-auto rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                {waitPrediction?.mode || 'stub'}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {candidate?.status === 'WAITING' && waitPrediction
                ? `Estimated wait is ${waitPrediction.rangeLabel} based on ${waitPrediction.queueAhead} candidate(s) ahead and ${waitPrediction.eligiblePanels} active panel(s) for ${candidate.currentRound}.`
                : `Wait timer is inactive while your status is ${candidate?.status}.`}
            </p>
          </div>

          <div className="card p-5">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Your Drive Timeline</h3>
            <FeedbackTimeline roundLogs={timeline} />
          </div>
        </div>
      </div>
    </Layout>
  );
}

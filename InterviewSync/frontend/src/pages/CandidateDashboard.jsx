import { useEffect, useState, useCallback } from 'react';
import {
  MapPin,
  Clock,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import CandidateLinks from '../components/CandidateLinks';
import ToastViewport from '../components/ToastViewport';
import { apiRequest } from '../api/client';

export default function CandidateDashboard() {
  const [candidate, setCandidate] = useState(null);
  const [completedRounds, setCompletedRounds] = useState([]);
  const [activeStructure, setActiveStructure] = useState(null);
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
      setCompletedRounds(data.completedRounds || []);
      setActiveStructure(data.activeStructure || null);
      setForm({
        fullName: cand.fullName || '',
        phone: cand.phone || '',
        collegeName: cand.collegeName || '',
        primaryTechStack: (cand.primaryTechStack || []).join(', '),
        secondaryTechStack: (cand.secondaryTechStack || []).join(', '),
        experienceYears: cand.experienceYears || 0,
        linkedin: cand.links?.linkedin || '',
        leetcode: cand.links?.leetcode || '',
        github: cand.links?.github || '',
        portfolio: cand.links?.portfolio || '',
      });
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
        collegeName: String(form.collegeName || '').trim(),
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
      <ToastViewport
        error={error}
        toast={toast}
        onDismissError={() => setError('')}
        onDismissToast={() => setToast('')}
      />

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
                    Floor {candidate.assignedFloor}
                    {candidate.assignedWing ? `, ${candidate.assignedWing === 'NORTH' ? 'North' : 'South'} Wing` : ''}
                    , Cabin {candidate.assignedCabin}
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
          <p className="mt-2 text-xs text-slate-500">
            {activeStructure?.rounds?.length
              ? `Flow: ${activeStructure.rounds
                  .map((r) => r.name || String(r.code || '').replace(/_/g, ' '))
                  .join(' → ')}`
              : 'No active interview structure set yet.'}
          </p>
        </div>

        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Queue Position
          </p>
          <p className="mt-1 text-3xl font-extrabold text-slate-900">
            {candidate?.queuePosition ? `#${candidate.queuePosition}` : '—'}
          </p>
        </div>

        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Assigned Location
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 text-lg font-bold text-slate-900">
            <MapPin className="h-4 w-4 text-brand-600" />
            {candidate?.assignedFloor
              ? `Floor ${candidate.assignedFloor}${
                  candidate.assignedWing
                    ? `, ${candidate.assignedWing === 'NORTH' ? 'North' : 'South'} Wing`
                    : ''
                }, Cabin ${candidate.assignedCabin}`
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
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  College Name *
                </label>
                <input
                  className="input-field"
                  value={form.collegeName || ''}
                  onChange={(e) => setForm({ ...form, collegeName: e.target.value })}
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
              {(() => {
                const origFullName = String(candidate?.fullName || '').trim();
                const origPhone = String(candidate?.phone || '').trim();
                const origCollege = String(candidate?.collegeName || '').trim();
                const origPrimary = (candidate?.primaryTechStack || []).join(', ').trim();
                const origSecondary = (candidate?.secondaryTechStack || []).join(', ').trim();
                const origExp = String(candidate?.experienceYears ?? 0);
                const origLinkedin = String(candidate?.links?.linkedin || '').trim();
                const origLeetcode = String(candidate?.links?.leetcode || '').trim();
                const origGithub = String(candidate?.links?.github || '').trim();
                const origPortfolio = String(candidate?.links?.portfolio || '').trim();

                const hasProfileChanges =
                  String(form.fullName || '').trim() !== origFullName ||
                  String(form.phone || '').trim() !== origPhone ||
                  String(form.collegeName || '').trim() !== origCollege ||
                  String(form.primaryTechStack || '').trim() !== origPrimary ||
                  String(form.secondaryTechStack || '').trim() !== origSecondary ||
                  String(form.experienceYears ?? 0) !== origExp ||
                  String(form.linkedin || '').trim() !== origLinkedin ||
                  String(form.leetcode || '').trim() !== origLeetcode ||
                  String(form.github || '').trim() !== origGithub ||
                  String(form.portfolio || '').trim() !== origPortfolio;

                return (
                  <button
                    type="submit"
                    disabled={saving || !hasProfileChanges}
                    className={
                      saving || !hasProfileChanges
                        ? 'inline-flex cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-400'
                        : 'btn-primary'
                    }
                  >
                    <Save className="h-4 w-4" />
                    {saving ? 'Saving...' : 'Save Profile'}
                  </button>
                );
              })()}
            </div>
          </form>
        </div>

        {/* Completed Rounds, Results & Released Feedback */}
        <div className="space-y-6">
          <div className="card p-5">
            <h3 className="mb-3 text-sm font-bold text-slate-900">
              Your Rounds &amp; Results
            </h3>
            {completedRounds.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#E5E7EB] p-4 text-center text-xs text-slate-500">
                No rounds completed yet.
              </p>
            ) : (
              <div className="space-y-3">
                {completedRounds.map((round) => (
                  <div
                    key={round.id}
                    className="rounded-xl border border-[#E5E7EB] bg-slate-50/60 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge value={round.round} />
                      <StatusBadge value={round.result} />
                    </div>
                    <p className="mt-2 text-xs text-slate-600">
                      <span className="font-semibold text-slate-800">Interviewer(s):</span>{' '}
                      {(round.interviewers || []).length > 0
                        ? round.interviewers.join(', ')
                        : 'Assigned Panel'}
                    </p>
                    {round.feedback && (
                      <div className="mt-2.5 space-y-1.5 border-t border-[#E5E7EB] pt-2.5 text-xs text-slate-700">
                        <div className="flex flex-wrap gap-3 font-semibold text-slate-600">
                          <span>Tech: {round.feedback.technicalScore}/5</span>
                          <span>Comm: {round.feedback.communicationScore}/5</span>
                          <span>PS: {round.feedback.problemSolvingScore}/5</span>
                        </div>
                        <p className="text-slate-800">{round.feedback.comments}</p>
                        {round.feedback.strengths && (
                          <p className="text-[#059669]">
                            <span className="font-semibold">Strengths:</span>{' '}
                            {round.feedback.strengths}
                          </p>
                        )}
                        {round.feedback.concerns && (
                          <p className="text-[#D97706]">
                            <span className="font-semibold">Areas to improve:</span>{' '}
                            {round.feedback.concerns}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}

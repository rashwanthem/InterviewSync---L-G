import { useEffect, useState, useCallback } from 'react';
import {
  Sparkles,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Wrench,
  Clock,
  UserX,
  PauseCircle,
  RotateCcw,
  Plus,
  History,
  MapPin,
} from 'lucide-react';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import FeedbackTimeline from '../components/FeedbackTimeline';
import CandidateLinks from '../components/CandidateLinks';
import { apiRequest } from '../api/client';

export default function HrDashboard() {
  const [overview, setOverview] = useState({
    candidates: [],
    interviewers: [],
    rooms: [],
    interviews: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [activeTab, setActiveTab] = useState('queue');

  // Smart matching
  const [matchResult, setMatchResult] = useState(null);
  const [matchingLoading, setMatchingLoading] = useState(false);

  // History + AI Summary modal
  const [historyData, setHistoryData] = useState(null);
  const [aiSummary, setAiSummary] = useState(null);

  // Exception action modal
  const [exceptionAction, setExceptionAction] = useState(null);
  const [exceptionReason, setExceptionReason] = useState('');

  // Room creation modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [newRoom, setNewRoom] = useState({
    name: '',
    code: '',
    floor: 2,
    cabin: '',
    capacity: 2,
  });

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 5000);
  };

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const data = await apiRequest('/hr/overview');
      setOverview(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleFindMatches = async (candidate) => {
    setMatchingLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/hr/recommendations/${candidate._id}`);
      setMatchResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setMatchingLoading(false);
    }
  };

  const handleApproveMatch = async (suggestion) => {
    if (!matchResult) return;
    try {
      await apiRequest('/hr/matches/approve', {
        method: 'POST',
        body: {
          candidateId: matchResult.candidate.id,
          interviewerId: suggestion.interviewer.id,
          slotId: suggestion.slot.id,
          roomId: suggestion.room.id,
        },
      });
      notify(
        `Matched ${matchResult.candidate.fullName} with ${suggestion.interviewer.fullName} (${suggestion.locationLabel}, ${suggestion.matchPercentage}% match).`
      );
      setMatchResult(null);
      loadOverview();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleOpenHistory = async (candidateId) => {
    try {
      const [history, summary] = await Promise.all([
        apiRequest(`/candidates/${candidateId}/history`),
        apiRequest(`/ai/feedback-summary/${candidateId}`).catch(() => null),
      ]);
      setHistoryData(history);
      setAiSummary(summary);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleConfirmException = async () => {
    if (!exceptionAction) return;
    try {
      if (exceptionAction.type === 'NO_SHOW') {
        await apiRequest(`/hr/interviews/${exceptionAction.id}/no-show`, {
          method: 'POST',
          body: { reason: exceptionReason },
        });
        notify('Marked NO_SHOW. Room and interviewer slot released immediately.');
      } else if (exceptionAction.type === 'DELAYED') {
        await apiRequest(`/hr/interviews/${exceptionAction.id}/delay`, {
          method: 'POST',
          body: { reason: exceptionReason },
        });
        notify('Marked DELAYED with 10-minute grace period. Room and slot released.');
      } else if (exceptionAction.type === 'ON_HOLD') {
        await apiRequest(`/hr/candidates/${exceptionAction.id}/on-hold`, {
          method: 'POST',
          body: { reason: exceptionReason },
        });
        notify('Candidate moved to ON_HOLD without locking a room or interviewer.');
      }
      setExceptionAction(null);
      setExceptionReason('');
      loadOverview();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRequeue = async (candidateId) => {
    try {
      await apiRequest(`/hr/candidates/${candidateId}/requeue`, { method: 'POST' });
      notify('Candidate returned to WAITING queue.');
      loadOverview();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleToggleMaintenance = async (room) => {
    try {
      const nextStatus = room.status === 'MAINTENANCE' ? 'AVAILABLE' : 'MAINTENANCE';
      await apiRequest(`/rooms/${room._id}/status`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          maintenanceReason: nextStatus === 'MAINTENANCE' ? 'Flagged by HR coordinator' : '',
        },
      });
      notify(`${room.name} set to ${nextStatus}.`);
      loadOverview();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/rooms', {
        method: 'POST',
        body: {
          ...newRoom,
          floor: Number(newRoom.floor),
          capacity: Number(newRoom.capacity),
        },
      });
      setRoomModalOpen(false);
      setNewRoom({ name: '', code: '', floor: 2, cabin: '', capacity: 2 });
      notify('Room added to floor allocator.');
      loadOverview();
    } catch (err) {
      setError(err.message);
    }
  };

  const waitingCandidates = overview.candidates.filter((c) => c.status === 'WAITING');
  const activeInterviews = overview.interviews.filter((i) =>
    ['SCHEDULED', 'IN_PROGRESS'].includes(i.status)
  );
  const availableRooms = overview.rooms.filter((r) => r.status === 'AVAILABLE');
  const freeInterviewers = overview.interviewers.filter(
    (i) => i.isCurrentlyFree && !i.emergencyMode
  );

  return (
    <Layout
      title="HR Drive Coordinator"
      subtitle="Smart skill-based matching, room & floor allocation, and real-time exception handling."
      actions={
        <button type="button" onClick={loadOverview} className="btn-secondary">
          <RefreshCw className="h-4 w-4" />
          Refresh Board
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

      {/* KPI Strip */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Waiting Queue
          </p>
          <p className="mt-1 text-3xl font-extrabold text-amber-600">{waitingCandidates.length}</p>
          <p className="mt-1 text-xs text-slate-500">
            {overview.candidates.filter((c) => c.isDuplicateFlag).length} flagged duplicate(s)
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Active Rounds
          </p>
          <p className="mt-1 text-3xl font-extrabold text-indigo-600">{activeInterviews.length}</p>
          <p className="mt-1 text-xs text-slate-500">Atomic lock protected</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Free Interviewers
          </p>
          <p className="mt-1 text-3xl font-extrabold text-emerald-600">{freeInterviewers.length}</p>
          <p className="mt-1 text-xs text-slate-500">
            of {overview.interviewers.length} total panelist(s)
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Rooms Available
          </p>
          <p className="mt-1 text-3xl font-extrabold text-slate-900">{availableRooms.length}</p>
          <p className="mt-1 text-xs text-slate-500">
            {overview.rooms.filter((r) => r.status === 'MAINTENANCE').length} in maintenance
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { key: 'queue', label: `Candidates & Queue (${overview.candidates.length})` },
          { key: 'active', label: `Active Interviews (${activeInterviews.length})` },
          { key: 'rooms', label: `Rooms & Floors (${overview.rooms.length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === tab.key
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card p-10 text-center text-sm text-slate-500">Loading drive data...</div>
      ) : activeTab === 'queue' ? (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Queue</th>
                  <th className="px-4 py-3">Candidate</th>
                  <th className="px-4 py-3">Tech Stack</th>
                  <th className="px-4 py-3">Round & Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.candidates.map((candidate) => (
                  <tr key={candidate._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 font-bold text-slate-700">
                      {candidate.queuePosition ? `#${candidate.queuePosition}` : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{candidate.fullName}</span>
                        {candidate.isDuplicateFlag && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800"
                            title={(candidate.duplicateReasons || []).join('; ')}
                          >
                            <AlertTriangle className="h-3 w-3" />
                            Duplicate Flag
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">{candidate.email}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1">
                        {(candidate.primaryTechStack || []).map((skill) => (
                          <span
                            key={skill}
                            className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge value={candidate.currentRound} />
                        <StatusBadge value={candidate.status} />
                      </div>
                      {candidate.assignedFloor && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                          <MapPin className="h-3 w-3" />
                          Floor {candidate.assignedFloor}, Cabin {candidate.assignedCabin}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {candidate.status === 'WAITING' && (
                          <button
                            type="button"
                            onClick={() => handleFindMatches(candidate)}
                            className="btn-primary !px-3 !py-1.5 text-xs"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            Smart Match
                          </button>
                        )}
                        {['DELAYED', 'ON_HOLD', 'NO_SHOW'].includes(candidate.status) && (
                          <button
                            type="button"
                            onClick={() => handleRequeue(candidate._id)}
                            className="btn-secondary !px-2.5 !py-1.5 text-xs"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Re-queue
                          </button>
                        )}
                        {candidate.status === 'WAITING' && (
                          <button
                            type="button"
                            onClick={() =>
                              setExceptionAction({
                                type: 'ON_HOLD',
                                id: candidate._id,
                                label: candidate.fullName,
                              })
                            }
                            className="btn-secondary !px-2.5 !py-1.5 text-xs"
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                            Hold
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenHistory(candidate._id)}
                          className="btn-secondary !px-2.5 !py-1.5 text-xs"
                        >
                          <History className="h-3.5 w-3.5" />
                          Timeline
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'active' ? (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Candidate</th>
                  <th className="px-4 py-3">Interviewer</th>
                  <th className="px-4 py-3">Location & Match</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Exception Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeInterviews.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                      No active interviews right now.
                    </td>
                  </tr>
                ) : (
                  activeInterviews.map((interview) => (
                    <tr key={interview._id}>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {interview.candidateId?.fullName}
                        </p>
                        <StatusBadge value={interview.round} className="mt-1" />
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">
                        {interview.interviewerId?.fullName}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs font-semibold text-slate-800">
                          Floor {interview.floor}, Cabin {interview.cabin}
                        </p>
                        <p className="text-xs text-emerald-700">{interview.matchScore}% match</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge value={interview.status} />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExceptionAction({
                                type: 'DELAYED',
                                id: interview._id,
                                label: interview.candidateId?.fullName,
                              })
                            }
                            className="btn-secondary !px-2.5 !py-1.5 text-xs text-orange-700"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            Delay (10m)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setExceptionAction({
                                type: 'NO_SHOW',
                                id: interview._id,
                                label: interview.candidateId?.fullName,
                              })
                            }
                            className="btn-danger !px-2.5 !py-1.5 text-xs"
                          >
                            <UserX className="h-3.5 w-3.5" />
                            No-Show
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div>
          <div className="mb-4 flex justify-end">
            <button type="button" onClick={() => setRoomModalOpen(true)} className="btn-primary">
              <Plus className="h-4 w-4" />
              Add Cabin
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {overview.rooms.map((room) => (
              <div key={room._id} className="card p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{room.name}</h3>
                    <p className="text-xs text-slate-500">
                      {room.code} • Floor {room.floor}, Cabin {room.cabin}
                    </p>
                  </div>
                  <StatusBadge value={room.status} />
                </div>

                {room.status === 'OCCUPIED' && room.currentInterviewId && (
                  <p className="mt-3 rounded-xl bg-indigo-50 p-2.5 text-xs text-indigo-800">
                    Occupied by{' '}
                    <span className="font-semibold">
                      {room.currentInterviewId.candidateId?.fullName}
                    </span>{' '}
                    ({room.currentInterviewId.round})
                  </p>
                )}

                {room.status === 'MAINTENANCE' && (
                  <p className="mt-3 rounded-xl bg-slate-100 p-2.5 text-xs text-slate-600">
                    Excluded from matching: {room.maintenanceReason || 'Under maintenance'}
                  </p>
                )}

                {room.status !== 'OCCUPIED' && (
                  <button
                    type="button"
                    onClick={() => handleToggleMaintenance(room)}
                    className="btn-secondary mt-4 w-full !py-1.5 text-xs"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    {room.status === 'MAINTENANCE'
                      ? 'Restore to Available'
                      : 'Mark Maintenance'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Smart Recommendation Engine Modal */}
      <Modal
        open={Boolean(matchResult) || matchingLoading}
        title={
          matchResult
            ? `Smart Matches for ${matchResult.candidate.fullName}`
            : 'Computing Smart Matches...'
        }
        subtitle={
          matchResult
            ? `Round: ${matchResult.candidate.currentRound} • Required: ${matchResult.candidate.primaryTechStack.join(', ')}`
            : 'Applying hard filters & skill overlap formula...'
        }
        maxWidth="max-w-2xl"
        onClose={() => setMatchResult(null)}
      >
        {matchingLoading ? (
          <div className="py-8 text-center text-sm text-slate-500">Ranking interviewers...</div>
        ) : matchResult?.suggestions?.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No eligible interviewer + available room pairs found right now. Verify locked slots or
            room maintenance status.
          </div>
        ) : (
          <div className="space-y-3">
            {matchResult?.suggestions.map((suggestion) => (
              <div
                key={`${suggestion.interviewer.id}-${suggestion.slot.id}`}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-base font-bold text-slate-900">
                        {suggestion.interviewer.fullName}
                      </p>
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-extrabold text-emerald-800">
                        {suggestion.matchPercentage}% Match ({suggestion.matchedCount}/
                        {suggestion.totalRequired})
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {suggestion.locationLabel} • Window: {suggestion.slot.startTime}–
                      {suggestion.slot.endTime} ({suggestion.slot.label})
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleApproveMatch(suggestion)}
                    className="btn-primary !px-3.5 !py-2 text-xs"
                  >
                    Approve & Route
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {suggestion.matchingSkills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200"
                    >
                      ✓ {skill}
                    </span>
                  ))}
                  {suggestion.missingSkills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Candidate Multi-Round Timeline & AI Summary Modal */}
      <Modal
        open={Boolean(historyData)}
        title={`Timeline — ${historyData?.candidate?.fullName || ''}`}
        subtitle={historyData?.candidate?.email}
        maxWidth="max-w-2xl"
        onClose={() => {
          setHistoryData(null);
          setAiSummary(null);
        }}
      >
        {historyData && (
          <div className="space-y-5">
            <CandidateLinks links={historyData.candidate.links} />

            {aiSummary && (
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                    Feedback Summarizer
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                    {aiSummary.mode}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-slate-900">{aiSummary.headline}</p>
                <p className="mt-1 text-xs text-slate-700">{aiSummary.recommendation}</p>
              </div>
            )}

            <FeedbackTimeline
              interviews={historyData.interviews}
              roundLogs={historyData.roundLogs}
            />
          </div>
        )}
      </Modal>

      {/* Exception Action Modal */}
      <Modal
        open={Boolean(exceptionAction)}
        title={`${exceptionAction?.type?.replace(/_/g, ' ')} — ${exceptionAction?.label || ''}`}
        subtitle="Releases locked interviewer slots and cabins immediately where applicable."
        onClose={() => setExceptionAction(null)}
      >
        <div className="space-y-4">
          <textarea
            rows={3}
            className="input-field"
            value={exceptionReason}
            onChange={(e) => setExceptionReason(e.target.value)}
            placeholder="Optional note or reason..."
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setExceptionAction(null)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="button" onClick={handleConfirmException} className="btn-danger">
              Confirm Action
            </button>
          </div>
        </div>
      </Modal>

      {/* Add Room Modal */}
      <Modal
        open={roomModalOpen}
        title="Add Interview Cabin"
        onClose={() => setRoomModalOpen(false)}
      >
        <form onSubmit={handleCreateRoom} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input
              className="input-field"
              placeholder="Room Name (Cabin 205)"
              value={newRoom.name}
              onChange={(e) => setNewRoom({ ...newRoom, name: e.target.value })}
              required
            />
            <input
              className="input-field"
              placeholder="Code (F2-205)"
              value={newRoom.code}
              onChange={(e) => setNewRoom({ ...newRoom, code: e.target.value })}
              required
            />
            <input
              type="number"
              min="1"
              className="input-field"
              placeholder="Floor"
              value={newRoom.floor}
              onChange={(e) => setNewRoom({ ...newRoom, floor: e.target.value })}
              required
            />
            <input
              className="input-field"
              placeholder="Cabin Number (205)"
              value={newRoom.cabin}
              onChange={(e) => setNewRoom({ ...newRoom, cabin: e.target.value })}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRoomModalOpen(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Create Cabin
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}

import { useEffect, useState, useCallback } from 'react';
import {
  Lock,
  Unlock,
  Plus,
  AlertOctagon,
  CheckCircle2,
  MapPin,
  Save,
  RefreshCw,
  Users,
  Trash2,
  UserPlus,
} from 'lucide-react';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import CandidateLinks from '../components/CandidateLinks';
import Modal from '../components/Modal';
import ToastViewport from '../components/ToastViewport';
import EmptyState from '../components/EmptyState';
import { apiRequest } from '../api/client';

const ROUND_OPTIONS = ['TECH_1', 'TECH_2', 'GENERAL_HR'];

export default function InterviewerDashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Slot creation
  const [newSlot, setNewSlot] = useState({ startTime: '14:00', endTime: '15:30' });

  // Profile editor
  const [profileForm, setProfileForm] = useState({
    floor: 3,
    cabin: '301',
    defaultRoomId: '',
    preferredStacks: '',
    eligibleRounds: [],
  });

  // Feedback modal
  const [evalTarget, setEvalTarget] = useState(null);
  const [evalError, setEvalError] = useState('');
  const [evalSubmitting, setEvalSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({
    verdict: 'PASS',
    technicalScore: 4,
    communicationScore: 4,
    problemSolvingScore: 4,
    strengths: '',
    concerns: '',
    comments: '',
  });

  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [emergencyReason, setEmergencyReason] = useState('Urgent production incident');
  const [emergencyError, setEmergencyError] = useState('');

  // Reject assignment modal
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');

  // Conference rooms & all rooms for location selector
  const [conferenceRooms, setConferenceRooms] = useState([]);
  const [allRooms, setAllRooms] = useState([]);
  const [allInterviewers, setAllInterviewers] = useState([]);
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [createRoomError, setCreateRoomError] = useState('');
  const [roomForm, setRoomForm] = useState({
    name: '',
    code: '',
    floor: 3,
    wing: 'NORTH',
    cabin: '',
    capacity: 6,
    invitedInterviewerIds: [],
  });
  const [inviteChoice, setInviteChoice] = useState({});
  const [deleteRoomTarget, setDeleteRoomTarget] = useState(null);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4500);
  };

  const loadDashboard = useCallback(async () => {
    setError('');
    try {
      const [data, roomsData, interviewersData] = await Promise.all([
        apiRequest('/interviewers/me/dashboard'),
        apiRequest('/rooms').catch(() => []),
        apiRequest('/interviewers').catch(() => []),
      ]);
      setDashboard(data);
      setAllRooms(roomsData);
      setConferenceRooms(roomsData.filter((r) => r.roomType === 'CONFERENCE_ROOM'));
      setAllInterviewers(interviewersData);
      setProfileForm({
        floor: data.profile.floor ?? '',
        wing: data.profile.wing || '',
        cabin: data.profile.cabin || '',
        defaultRoomId: data.profile.defaultRoomId?._id || data.profile.defaultRoomId || '',
        preferredStacks: (data.profile.preferredStacks || []).join(', '),
        eligibleRounds: data.profile.eligibleRounds || [],
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleCreateSlot = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/interviewers/me/slots', {
        method: 'POST',
        body: {
          label: `${newSlot.startTime} - ${newSlot.endTime}`,
          startTime: newSlot.startTime,
          endTime: newSlot.endTime,
        },
      });
      setNewSlot({ startTime: '14:00', endTime: '15:30' });
      notify('New availability window added and locked as available.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleToggleSlot = async (slot) => {
    try {
      const lock = slot.status !== 'LOCKED_AVAILABLE';
      await apiRequest(`/interviewers/me/slots/${slot._id}`, {
        method: 'PATCH',
        body: { lock },
      });
      notify(`Slot ${lock ? 'locked as available' : 'unlocked'}.`);
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setError('');
    const floorNum = Number(profileForm.floor);
    if (!Number.isInteger(floorNum) || floorNum < 1 || floorNum > 50) {
      setError('Please enter a valid floor number between 1 and 50.');
      return;
    }
    if (!['NORTH', 'SOUTH'].includes(profileForm.wing)) {
      setError('Please select a wing (North or South).');
      return;
    }
    if (!String(profileForm.cabin || '').trim()) {
      setError('Please enter a cabin or conference room name.');
      return;
    }
    if (!Array.isArray(profileForm.eligibleRounds) || profileForm.eligibleRounds.length === 0) {
      setError('Please select at least one eligible round.');
      return;
    }
    try {
      await apiRequest('/interviewers/me/profile', {
        method: 'PUT',
        body: {
          floor: floorNum,
          wing: profileForm.wing,
          cabin: profileForm.cabin.trim(),
          defaultRoomId: profileForm.defaultRoomId || null,
          preferredStacks: profileForm.preferredStacks
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          eligibleRounds: profileForm.eligibleRounds,
        },
      });
      notify('Stack & cabin preferences updated.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleRoundEligibility = (round) => {
    setProfileForm((prev) => {
      const exists = prev.eligibleRounds.includes(round);
      const next = exists
        ? prev.eligibleRounds.filter((r) => r !== round)
        : [...prev.eligibleRounds, round];
      return { ...prev, eligibleRounds: next.length ? next : [round] };
    });
  };

  const handleAcceptAssignment = async (interviewId) => {
    setError('');
    try {
      await apiRequest(`/interviewers/interviews/${interviewId}/accept`, { method: 'POST' });
      notify('Assignment accepted — interview round has started automatically.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRejectAssignment = async (e) => {
    e.preventDefault();
    setRejectError('');
    if (rejectReason.trim().length < 3) {
      setRejectError('Please provide a brief rejection reason (at least 3 characters).');
      return;
    }
    try {
      await apiRequest(`/interviewers/interviews/${rejectTarget._id}/reject`, {
        method: 'POST',
        body: { reason: rejectReason.trim() },
      });
      setRejectTarget(null);
      setRejectReason('');
      notify('Assignment rejected. Candidate has been returned to the waiting queue.');
      loadDashboard();
    } catch (err) {
      setRejectError(err.message);
    }
  };

  const handleStartRound = async (interviewId) => {
    try {
      await apiRequest(`/interviewers/interviews/${interviewId}/start`, { method: 'POST' });
      notify('Interview round marked IN PROGRESS.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    setEvalError('');

    const trimmedComments = feedback.comments.trim();
    if (trimmedComments.length < 5) {
      setEvalError('Feedback comments must be at least 5 characters.');
      return;
    }

    const tech = Number(feedback.technicalScore);
    const comm = Number(feedback.communicationScore);
    const ps = Number(feedback.problemSolvingScore);
    if (
      [tech, comm, ps].some((score) => !Number.isInteger(score) || score < 1 || score > 5)
    ) {
      setEvalError('All scores must be whole numbers between 1 and 5.');
      return;
    }

    setEvalSubmitting(true);
    try {
      const result = await apiRequest(`/interviewers/interviews/${evalTarget._id}/feedback`, {
        method: 'POST',
        body: {
          ...feedback,
          comments: trimmedComments,
          technicalScore: tech,
          communicationScore: comm,
          problemSolvingScore: ps,
        },
      });
      setEvalTarget(null);
      setEvalError('');
      notify(
        `Feedback submitted. Candidate moved to ${result.nextStatus}${
          result.nextStatus === 'WAITING' ? ` (${result.nextRound})` : ''
        }.`
      );
      loadDashboard();
    } catch (err) {
      setEvalError(err.message);
    } finally {
      setEvalSubmitting(false);
    }
  };

  const handleCreateConferenceRoom = async (e) => {
    e.preventDefault();
    setCreateRoomError('');
    try {
      await apiRequest('/rooms/conference', {
        method: 'POST',
        body: {
          ...roomForm,
          floor: Number(roomForm.floor),
          wing: roomForm.wing,
          capacity: Number(roomForm.capacity),
        },
      });
      setCreateRoomOpen(false);
      setRoomForm({
        name: '',
        code: '',
        floor: 3,
        wing: 'NORTH',
        cabin: '',
        capacity: 6,
        invitedInterviewerIds: [],
      });
      notify('Conference room created and selected interviewers invited.');
      loadDashboard();
    } catch (err) {
      setCreateRoomError(err.message);
    }
  };

  const handleAcceptRoomInvite = async (roomId) => {
    setError('');
    try {
      await apiRequest(`/rooms/${roomId}/accept`, { method: 'POST' });
      notify('Invite accepted! Your location has temporarily shifted to this conference room.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRejectRoomInvite = async (roomId) => {
    setError('');
    try {
      await apiRequest(`/rooms/${roomId}/reject`, { method: 'POST' });
      notify('Conference room invite declined.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleLeaveConferenceRoom = async (roomId) => {
    setError('');
    try {
      await apiRequest(`/rooms/${roomId}/leave`, { method: 'POST' });
      notify('Left conference room. Your location has been restored.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRemoveRoomMember = async (roomId, interviewerId, name) => {
    setError('');
    try {
      await apiRequest(`/rooms/${roomId}/members/${interviewerId}`, { method: 'DELETE' });
      notify(`Removed ${name || 'interviewer'} from conference room (home location restored).`);
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleJoinConferenceRoom = async (roomId) => {
    setError('');
    try {
      await apiRequest(`/rooms/${roomId}/join`, { method: 'POST' });
      notify('Joined conference room! Your location has temporarily shifted here.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleInviteToRoom = async (roomId) => {
    const interviewerId = inviteChoice[roomId];
    if (!interviewerId) return;
    setError('');
    try {
      await apiRequest(`/rooms/${roomId}/members`, {
        method: 'POST',
        body: { interviewerId },
      });
      setInviteChoice((prev) => ({ ...prev, [roomId]: '' }));
      notify('Interviewer added to conference room.');
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteConferenceRoom = async () => {
    if (!deleteRoomTarget) return;
    setError('');
    try {
      await apiRequest(`/rooms/${deleteRoomTarget._id}`, { method: 'DELETE' });
      notify(`Deleted conference room "${deleteRoomTarget.name}".`);
      setDeleteRoomTarget(null);
      loadDashboard();
    } catch (err) {
      setError(err.message);
      setDeleteRoomTarget(null);
    }
  };

  const toggleInviteCheckbox = (interviewerId) => {
    setRoomForm((prev) => {
      const exists = prev.invitedInterviewerIds.includes(interviewerId);
      return {
        ...prev,
        invitedInterviewerIds: exists
          ? prev.invitedInterviewerIds.filter((id) => id !== interviewerId)
          : [...prev.invitedInterviewerIds, interviewerId],
      };
    });
  };

  const handleToggleUnavailableForDay = async () => {
    setError('');
    const nextUnavailable = !dashboard?.profile?.unavailableForDay;
    try {
      await apiRequest('/interviewers/me/unavailable-day', {
        method: 'POST',
        body: {
          unavailable: nextUnavailable,
          reason: nextUnavailable ? 'Not available for the whole day' : '',
        },
      });
      notify(
        nextUnavailable
          ? 'Marked as not available for the whole day. HR cannot assign or invite you today.'
          : 'You are now marked available again for today.'
      );
      loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleTriggerEmergency = async () => {
    setEmergencyError('');
    if (emergencyReason.trim().length < 3) {
      setEmergencyError('Please provide a brief emergency reason (at least 3 characters).');
      return;
    }
    try {
      const result = await apiRequest('/interviewers/me/emergency', {
        method: 'POST',
        body: { reason: emergencyReason.trim() },
      });
      setEmergencyModalOpen(false);
      notify(
        `Emergency triggered: ${result.cancelledInterviewsCount} interview(s) re-queued and remaining slots cancelled.`
      );
      loadDashboard();
    } catch (err) {
      setEmergencyError(err.message);
    }
  };

  if (loading) {
    return (
      <Layout title="Interviewer Console" subtitle="Loading your slots and active rounds...">
        <div className="card p-10 text-center text-sm text-slate-500">Loading...</div>
      </Layout>
    );
  }

  return (
    <Layout
      title={`Panel: ${dashboard?.profile.fullName}`}
      subtitle={`${
        dashboard?.profile.floor && dashboard?.profile.cabin
          ? `Floor ${dashboard.profile.floor}, Cabin ${dashboard.profile.cabin}`
          : 'Location not set — please complete your profile'
      }${
        dashboard?.profile.homeFloor
          ? ` (Temporarily in conference — Home: Floor ${dashboard.profile.homeFloor}, Cabin ${dashboard.profile.homeCabin})`
          : ''
      } • Manage slots, location, and evaluations.`}
      actions={
        <>
          <button
            type="button"
            onClick={handleToggleUnavailableForDay}
            className={
              dashboard?.profile.unavailableForDay ? 'btn-success' : 'btn-warning'
            }
          >
            {dashboard?.profile.unavailableForDay
              ? 'Mark Available Again'
              : 'Not Available for Whole Day'}
          </button>
          <button
            type="button"
            onClick={() => {
              setCreateRoomError('');
              setCreateRoomOpen(true);
            }}
            className="btn-primary"
          >
            <Plus className="h-4 w-4" />
            Create Conference Room
          </button>
          <button type="button" onClick={loadDashboard} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setEmergencyModalOpen(true)}
            className="btn-danger"
          >
            <AlertOctagon className="h-4 w-4" />
            Emergency Cancel
          </button>
        </>
      }
    >
      <ToastViewport
        error={error}
        toast={toast}
        onDismissError={() => setError('')}
        onDismissToast={() => setToast('')}
      />

      {dashboard?.profile.unavailableForDay && (
        <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
          <p className="font-bold">Marked as Not Available for Whole Day</p>
          <p className="mt-0.5 text-xs">
            You will appear as unavailable to HR and cannot be added to interviews or conference
            rooms today. Click <strong>Mark Available Again</strong> above to resume.
          </p>
        </div>
      )}

      {(() => {
        const p = dashboard?.profile;
        if (p?.unavailableForDay) return null;
        const missing = [];
        if (!p?.floor || !String(p?.cabin || '').trim()) missing.push('Floor & Cabin');
        if (!Array.isArray(p?.eligibleRounds) || p.eligibleRounds.length === 0) {
          missing.push('Eligible Round(s) (TECH / HR)');
        }
        const hasUnlocked = (dashboard?.slots || []).some((s) => s.status === 'UNLOCKED');
        if (!hasUnlocked && !p?.unavailableForDay) {
          missing.push('At least one AVAILABLE slot (or mark Not Available for Whole Day)');
        }
        if (missing.length === 0) return null;
        return (
          <div className="mb-6 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-900">
            <p className="font-bold">Complete your profile to activate your account</p>
            <p className="mt-1 text-xs text-indigo-800">
              Still needed: <strong>{missing.join(' • ')}</strong>. Once completed, your account
              automatically switches to <strong>ACTIVE</strong> so HR can schedule interviews with you.
            </p>
          </div>
        );
      })()}

      {dashboard?.profile.emergencyMode && (
        <div className="mb-6 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800">
          <p className="font-bold">Emergency mode is active</p>
          <p className="mt-0.5 text-xs">
            Reason: {dashboard.profile.emergencyReason}. Remaining slots were cancelled and
            assigned candidates were re-queued for HR re-routing.
          </p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left: Evaluation console */}
        <div className="space-y-6 lg:col-span-2">
          <section>
            <h2 className="mb-3 text-lg font-bold text-slate-900">Active Evaluation Console</h2>
            {(dashboard?.activeInterviews || []).length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="No active interview assigned right now"
                description="Lock an availability window so the HR Smart Recommendation Engine can match you with waiting candidates."
              />
            ) : (
              <div className="space-y-4">
                {dashboard.activeInterviews.map((interview) => {
                  const myMember = (interview.panelMembers || []).find(
                    (m) =>
                      String(m.interviewerId?._id || m.interviewerId) ===
                      String(dashboard.profile._id)
                  );
                  const isPending =
                    myMember
                      ? myMember.status === 'PENDING_INTERVIEWER_ACCEPTANCE'
                      : interview.assignmentStatus === 'PENDING_INTERVIEWER_ACCEPTANCE';

                  return (
                  <div
                    key={interview._id}
                    className={`card p-5 ${isPending ? 'border-2 border-amber-300 bg-amber-50/30' : ''}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-bold text-slate-900">
                            {interview.candidateId?.fullName}
                          </h3>
                          <StatusBadge value={interview.round} />
                          <StatusBadge value={isPending ? 'PENDING_INTERVIEWER_ACCEPTANCE' : interview.status} />
                          {interview.assignmentMode === 'PANEL_CONFERENCE' && (
                            <StatusBadge value="PANEL_CONFERENCE" />
                          )}
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                            {interview.matchScore}% match
                          </span>
                        </div>
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                          <MapPin className="h-3.5 w-3.5" />
                          Floor {interview.floor}, Cabin {interview.cabin} •{' '}
                          {interview.slotId?.startTime}–{interview.slotId?.endTime}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {isPending ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAcceptAssignment(interview._id)}
                              className="btn-success !py-1.5 text-xs"
                            >
                              Accept Assignment
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(interview);
                                setRejectReason('');
                                setRejectError('');
                              }}
                              className="btn-danger !py-1.5 text-xs"
                            >
                              Reject
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEvalTarget(interview);
                                setFeedback({
                                  verdict: 'PASS',
                                  technicalScore: 4,
                                  communicationScore: 4,
                                  problemSolvingScore: 4,
                                  strengths: '',
                                  concerns: '',
                                  comments: '',
                                });
                              }}
                              className="btn-primary !py-1.5 text-xs"
                            >
                              Submit Evaluation
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {interview.assignmentMode === 'PANEL_CONFERENCE' &&
                      (interview.panelMembers || []).length > 0 && (
                        <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50/50 p-3">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-violet-700">
                            Conference Panel Roster
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-2">
                            {interview.panelMembers.map((pm) => (
                              <span
                                key={pm.interviewerId?._id || pm.interviewerId}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
                              >
                                {pm.interviewerId?.fullName || 'Panelist'}
                                <StatusBadge value={pm.status} />
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {(interview.candidateId?.primaryTechStack || []).map((skill) => (
                        <span
                          key={skill}
                          className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>

                    <div className="mt-3">
                      <CandidateLinks links={interview.candidateId?.links} />
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Candidates Queued Specifically for This Interviewer */}
          {(dashboard?.myQueuedInterviews || []).length > 0 && (
            <section className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
              <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-blue-700">
                Queued for You ({dashboard.myQueuedInterviews.length})
              </p>
              <div className="space-y-2">
                {dashboard.myQueuedInterviews.map((q) => (
                  <div
                    key={q._id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-100 bg-white px-3.5 py-2.5 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-blue-100 px-2 py-0.5 text-xs font-extrabold text-blue-700">
                        #{q.roomQueuePosition}
                      </span>
                      <span className="font-bold text-slate-900">
                        {q.candidateId?.fullName}
                      </span>
                      <StatusBadge value={q.round} />
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-[#059669]">
                      {q.matchScore}% match
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Collaborative Conference Rooms */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Conference Rooms</h3>
                <p className="text-xs text-slate-500">
                  Assemble multiple interviewers in one room. Owners invite available interviewers
                  and manage members; interviewers can only belong to one conference room at a time.
                </p>
              </div>
              {(() => {
                const myId = String(dashboard.profile._id);
                const myConfRoom = conferenceRooms.find((r) =>
                  (r.panelMembers || []).some((m) => String(m._id || m) === myId)
                );
                if (myConfRoom) {
                  return (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700">
                      <Users className="h-3.5 w-3.5" />
                      In {myConfRoom.name}
                    </span>
                  );
                }
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setCreateRoomError('');
                      setCreateRoomOpen(true);
                    }}
                    className="btn-secondary !px-3 !py-1.5 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create Room
                  </button>
                );
              })()}
            </div>

            {conferenceRooms.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No conference rooms yet"
                description="Create a conference room to assemble multiple interviewers for panel interviews."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {(() => {
                  const myId = String(dashboard.profile._id);
                  const myActiveConfRoom = conferenceRooms.find((r) =>
                    (r.panelMembers || []).some((m) => String(m._id || m) === myId)
                  );
                  const inAnyConfRoomIds = new Set();
                  for (const cr of conferenceRooms) {
                    for (const pm of cr.panelMembers || []) {
                      inAnyConfRoomIds.add(String(pm._id || pm));
                    }
                  }

                  return conferenceRooms.map((room) => {
                    const members = room.panelMembers || [];
                    const pendingInvites = room.pendingInvites || [];
                    const ownerId = String(room.createdByInterviewerId?._id || room.createdByInterviewerId || '');
                    const isOwner = Boolean(ownerId) && ownerId === myId;
                    const isMember = members.some((m) => String(m._id || m) === myId);
                    const isInvited = pendingInvites.some((p) => String(p._id || p) === myId);
                    const inAnotherConfRoom =
                      Boolean(myActiveConfRoom) && String(myActiveConfRoom._id) !== String(room._id);
                    const hasActiveCandidate = (dashboard.activeInterviews || []).length > 0;
                    const memberIds = new Set(members.map((m) => String(m._id || m)));
                    const invitedIds = new Set(pendingInvites.map((p) => String(p._id || p)));
                    const invitable = allInterviewers.filter((iv) => {
                      const hasOpenSlot = (iv.slots || []).some(
                        (s) => s.status === 'UNLOCKED'
                      );
                      return (
                        !memberIds.has(String(iv._id)) &&
                        !invitedIds.has(String(iv._id)) &&
                        !inAnyConfRoomIds.has(String(iv._id)) &&
                        iv.isCurrentlyFree &&
                        !iv.emergencyMode &&
                        !iv.unavailableForDay &&
                        hasOpenSlot
                      );
                    });
                    const roomLabel = members.length > 1 ? 'CONFERENCE ROOM' : 'CABIN';

                  return (
                    <div
                      key={room._id}
                      className={`card animate-card-in card-interactive overflow-hidden border-2 ${
                        isInvited
                          ? 'border-amber-300 bg-amber-50/30'
                          : isMember
                          ? 'border-violet-300 bg-violet-50/25'
                          : 'border-[#E5E7EB]'
                      }`}
                    >
                      <div
                        className={`h-1.5 w-full ${
                          isInvited ? 'bg-[#D97706]' : isMember ? 'bg-violet-600' : 'bg-slate-300'
                        }`}
                      />
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h4 className="text-sm font-bold text-slate-900">{room.name}</h4>
                              <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[9px] font-bold text-violet-700">
                                {roomLabel}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500">
                              {room.code} • Floor {room.floor}, {room.cabin} • {members.length}/
                              {room.capacity} joined
                            </p>
                          </div>
                          <StatusBadge value={room.status} />
                        </div>

                        {/* Current Candidate in room if occupied */}
                        {room.currentInterviewId?.candidateId?.fullName && (
                          <div className="mt-2.5 rounded-lg border border-indigo-200 bg-indigo-50/60 px-2.5 py-1.5 text-[11px] font-semibold text-[#4F46E5]">
                            Candidate here: {room.currentInterviewId.candidateId.fullName} (
                            {room.currentInterviewId.round})
                          </div>
                        )}

                        {/* Roster of assembled interviewers */}
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {members.length === 0 ? (
                            <span className="text-xs text-slate-400">No interviewers joined yet</span>
                          ) : (
                            members.map((m) => {
                              const mId = String(m._id || m);
                              const mIsOwner = Boolean(ownerId) && mId === ownerId;
                              return (
                                <span
                                  key={mId}
                                  className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-violet-800"
                                >
                                  <Users className="h-3 w-3" />
                                  {m.fullName || 'Interviewer'}
                                  {mIsOwner && (
                                    <span className="rounded bg-violet-100 px-1 text-[9px] font-bold text-violet-700">
                                      Owner
                                    </span>
                                  )}
                                  {isOwner && !mIsOwner && (
                                    <button
                                      type="button"
                                      title="Remove from room"
                                      onClick={() =>
                                        handleRemoveRoomMember(room._id, mId, m.fullName)
                                      }
                                      className="ml-0.5 rounded-full px-1 text-rose-500 hover:bg-rose-100 hover:text-[#DC2626]"
                                    >
                                      ×
                                    </button>
                                  )}
                                </span>
                              );
                            })
                          )}
                          {pendingInvites.map((p) => (
                            <span
                              key={p._id || p}
                              className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-[#D97706]"
                            >
                              {p.fullName || 'Invited'} (Pending)
                            </span>
                          ))}
                        </div>

                        {isInvited ? (
                          <div className="mt-3 flex gap-2 border-t border-amber-200 pt-3">
                            <button
                              type="button"
                              disabled={hasActiveCandidate || inAnotherConfRoom}
                              onClick={() => handleAcceptRoomInvite(room._id)}
                              className="btn-success flex-1 !py-1.5 text-xs"
                              title={
                                inAnotherConfRoom
                                  ? `Already in ${myActiveConfRoom.name}`
                                  : hasActiveCandidate
                                  ? 'Finish your current candidate before joining'
                                  : 'Accept invite and temporarily move to this room'
                              }
                            >
                              {inAnotherConfRoom ? 'In Another Room' : 'Accept Invite'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRejectRoomInvite(room._id)}
                              className="btn-danger flex-1 !py-1.5 text-xs"
                            >
                              Decline
                            </button>
                          </div>
                        ) : !isMember ? (
                          <button
                            type="button"
                            disabled={hasActiveCandidate || inAnotherConfRoom}
                            onClick={() => handleJoinConferenceRoom(room._id)}
                            title={
                              inAnotherConfRoom
                                ? `Already in ${myActiveConfRoom.name}`
                                : hasActiveCandidate
                                ? 'Cannot join while you have an active candidate'
                                : 'Join this conference room'
                            }
                            className="btn-primary mt-3 w-full !py-1.5 text-xs"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            {inAnotherConfRoom
                              ? `Already in ${myActiveConfRoom.name}`
                              : hasActiveCandidate
                              ? 'Busy with Candidate'
                              : 'Join Conference'}
                          </button>
                        ) : (
                          <div className="mt-3 space-y-2 border-t border-[#E5E7EB] pt-3">
                            {isOwner && (
                              <div className="flex gap-1.5">
                                <select
                                  aria-label="Add co-interviewer"
                                  disabled={invitable.length === 0}
                                  className="input-field !py-1 text-xs disabled:opacity-60"
                                  value={inviteChoice[room._id] || ''}
                                  onChange={(e) =>
                                    setInviteChoice((prev) => ({
                                      ...prev,
                                      [room._id]: e.target.value,
                                    }))
                                  }
                                >
                                  <option value="">
                                    {invitable.length === 0
                                      ? 'No available interviewers'
                                      : 'Add co-interviewer...'}
                                  </option>
                                  {invitable.map((iv) => (
                                    <option key={iv._id} value={iv._id}>
                                      {iv.fullName} (F{iv.floor})
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={!inviteChoice[room._id] || invitable.length === 0}
                                  onClick={() => handleInviteToRoom(room._id)}
                                  className="btn-success !px-3 !py-1 text-xs"
                                >
                                  Request
                                </button>
                              </div>
                            )}
                            {isOwner ? (
                              <button
                                type="button"
                                disabled={room.status === 'OCCUPIED'}
                                onClick={() => setDeleteRoomTarget(room)}
                                className="btn-danger w-full !py-1.5 text-xs"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete Conference Room
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleLeaveConferenceRoom(room._id)}
                                className="btn-warning w-full !py-1.5 text-xs"
                              >
                                Leave Conference Room
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                  });
                })()}
              </div>
            )}
          </section>

          {/* Completed history */}
          <section className="card p-5">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Recent Completed Rounds</h3>
            {(dashboard?.completedInterviews || []).length === 0 ? (
              <p className="text-xs text-slate-500">No completed evaluations yet today.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs uppercase tracking-wider text-slate-400">
                      <th className="py-2 pr-4">Candidate</th>
                      <th className="py-2 pr-4">Round</th>
                      <th className="py-2 pr-4">Location</th>
                      <th className="py-2">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dashboard.completedInterviews.map((item) => (
                      <tr key={item._id}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">
                          {item.candidateId?.fullName}
                        </td>
                        <td className="py-2.5 pr-4">
                          <StatusBadge value={item.round} />
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-slate-500">
                          F{item.floor} / {item.cabin}
                        </td>
                        <td className="py-2.5">
                          <StatusBadge value={item.feedback?.verdict || item.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right: Slot & Stack Manager */}
        <div className="space-y-6">
          <div className="card p-5">
            <h3 className="text-sm font-bold text-slate-900">Availability Slot Manager</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Only <span className="font-semibold">LOCKED AVAILABLE</span> windows are matched.
            </p>

            <div className="mt-4 space-y-2.5">
              {(dashboard?.slots || []).map((slot) => (
                <div
                  key={slot._id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900">{slot.label}</p>
                    <p className="text-[11px] text-slate-500">
                      {slot.startTime} – {slot.endTime}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={slot.status} />
                    {['LOCKED_AVAILABLE', 'UNLOCKED'].includes(slot.status) && (
                      <button
                        type="button"
                        onClick={() => handleToggleSlot(slot)}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                        title={slot.status === 'LOCKED_AVAILABLE' ? 'Unlock slot' : 'Lock slot'}
                      >
                        {slot.status === 'LOCKED_AVAILABLE' ? (
                          <Unlock className="h-3.5 w-3.5" />
                        ) : (
                          <Lock className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleCreateSlot} className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-700">Add Window</p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Start Time
                  </label>
                  <input
                    type="time"
                    className="input-field cursor-pointer"
                    value={newSlot.startTime}
                    onChange={(e) => setNewSlot({ ...newSlot, startTime: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    End Time
                  </label>
                  <input
                    type="time"
                    className="input-field cursor-pointer"
                    value={newSlot.endTime}
                    onChange={(e) => setNewSlot({ ...newSlot, endTime: e.target.value })}
                    required
                  />
                </div>
              </div>
              <button type="submit" className="btn-secondary w-full !py-1.5 text-xs">
                <Plus className="h-3.5 w-3.5" />
                Add & Lock Slot
              </button>
            </form>
          </div>

          <div className="card p-5">
            <h3 className="text-sm font-bold text-slate-900">
              Location, Stack &amp; Round Eligibility
            </h3>
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Quick Select Cabin / Conference Room
                </label>
                <select
                  className="input-field cursor-pointer"
                  value={profileForm.defaultRoomId}
                  onChange={(e) => {
                    const roomId = e.target.value;
                    const chosen = allRooms.find((r) => String(r._id) === String(roomId));
                    setProfileForm((prev) => ({
                      ...prev,
                      defaultRoomId: roomId,
                      floor: chosen ? chosen.floor : prev.floor,
                      cabin: chosen ? chosen.cabin : prev.cabin,
                    }));
                  }}
                >
                  <option value="">Custom location (enter below)</option>
                  {allRooms.map((room) => (
                    <option key={room._id} value={room._id}>
                      {room.name} — Floor {room.floor}, {room.cabin} (
                      {room.roomType === 'CONFERENCE_ROOM' ? 'Conference' : 'Cabin'})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Floor</label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    className="input-field"
                    value={profileForm.floor}
                    onChange={(e) => setProfileForm({ ...profileForm, floor: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Wing</label>
                  <select
                    className="input-field"
                    value={profileForm.wing || ''}
                    onChange={(e) => setProfileForm({ ...profileForm, wing: e.target.value })}
                    required
                  >
                    <option value="">Select...</option>
                    <option value="NORTH">North Wing</option>
                    <option value="SOUTH">South Wing</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Cabin / Room
                  </label>
                  <input
                    className="input-field"
                    placeholder="e.g., 301"
                    value={profileForm.cabin}
                    onChange={(e) => setProfileForm({ ...profileForm, cabin: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Preferred Tech Stacks
                </label>
                <input
                  className="input-field"
                  value={profileForm.preferredStacks}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, preferredStacks: e.target.value })
                  }
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Eligible Rounds
                </label>
                <div className="flex flex-wrap gap-2">
                  {ROUND_OPTIONS.map((round) => {
                    const active = profileForm.eligibleRounds.includes(round);
                    return (
                      <button
                        key={round}
                        type="button"
                        onClick={() => toggleRoundEligibility(round)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                          active
                            ? 'bg-brand-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {round.replace(/_/g, ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(() => {
                const p = dashboard?.profile;
                const origFloor = String(p?.floor ?? '');
                const origWing = String(p?.wing || '');
                const origCabin = String(p?.cabin || '').trim();
                const origRoomId = String(p?.defaultRoomId?._id || p?.defaultRoomId || '');
                const origStacks = (p?.preferredStacks || []).join(', ').trim();
                const origRounds = [...(p?.eligibleRounds || [])].sort().join(',');

                const currFloor = String(profileForm.floor ?? '').trim();
                const currWing = String(profileForm.wing || '');
                const currCabin = String(profileForm.cabin || '').trim();
                const currRoomId = String(profileForm.defaultRoomId || '');
                const currStacks = String(profileForm.preferredStacks || '').trim();
                const currRounds = [...(profileForm.eligibleRounds || [])].sort().join(',');

                const hasProfileChanges =
                  currFloor !== origFloor ||
                  currWing !== origWing ||
                  currCabin !== origCabin ||
                  currRoomId !== origRoomId ||
                  currStacks !== origStacks ||
                  currRounds !== origRounds;

                return (
                  <button
                    type="submit"
                    disabled={!hasProfileChanges}
                    className={`w-full !py-2 text-xs ${
                      hasProfileChanges
                        ? 'btn-primary'
                        : 'inline-flex cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 font-semibold text-slate-400'
                    }`}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Preferences
                  </button>
                );
              })()}
            </form>
          </div>
        </div>
      </div>

      {/* Feedback Submission Modal */}
      <Modal
        open={Boolean(evalTarget)}
        title={`Evaluate ${evalTarget?.candidateId?.fullName || ''}`}
        subtitle={`Round: ${evalTarget?.round} • Floor ${evalTarget?.floor}, Cabin ${evalTarget?.cabin}`}
        onClose={() => {
          setEvalTarget(null);
          setEvalError('');
        }}
      >
        <form onSubmit={handleSubmitFeedback} noValidate className="space-y-4">
          {evalError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-[#DC2626]">
              {evalError}
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            {[
              { key: 'technicalScore', label: 'Technical (1-5)' },
              { key: 'communicationScore', label: 'Comm. (1-5)' },
              { key: 'problemSolvingScore', label: 'DSA / PS (1-5)' },
            ].map(({ key, label }) => (
              <div key={key}>
                <label className="mb-1 block text-xs font-semibold text-slate-700">{label}</label>
                <input
                  type="number"
                  min="1"
                  max="5"
                  className="input-field"
                  value={feedback[key]}
                  onChange={(e) => setFeedback({ ...feedback, [key]: e.target.value })}
                  required
                />
              </div>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Verdict</label>
            <select
              className="input-field"
              value={feedback.verdict}
              onChange={(e) => setFeedback({ ...feedback, verdict: e.target.value })}
            >
              <option value="PASS">PASS (Auto-queue for next round)</option>
              <option value="SELECT">SELECT (Advance / Final Select)</option>
              <option value="HOLD">HOLD (Panel review without locking cabin)</option>
              <option value="REJECT">REJECT</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Strengths</label>
            <input
              className="input-field"
              value={feedback.strengths}
              onChange={(e) => setFeedback({ ...feedback, strengths: e.target.value })}
              placeholder="e.g., Clean API design, solid React patterns"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Concerns</label>
            <input
              className="input-field"
              value={feedback.concerns}
              onChange={(e) => setFeedback({ ...feedback, concerns: e.target.value })}
              placeholder="e.g., Needs stronger indexing knowledge"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">
                Structured Comments *
              </label>
              <span
                className={`text-[11px] font-medium ${
                  feedback.comments.trim().length < 5 ? 'text-[#D97706]' : 'text-[#059669]'
                }`}
              >
                {feedback.comments.trim().length} / 5 min chars
              </span>
            </div>
            <textarea
              rows={3}
              className={`input-field ${
                evalError && feedback.comments.trim().length < 5
                  ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-rose-200'
                  : ''
              }`}
              value={feedback.comments}
              onChange={(e) => {
                setFeedback({ ...feedback, comments: e.target.value });
                if (evalError && e.target.value.trim().length >= 5) {
                  setEvalError('');
                }
              }}
              placeholder="Summarize evaluation evidence and recommendation (min 5 characters)..."
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setEvalTarget(null);
                setEvalError('');
              }}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={evalSubmitting} className="btn-primary">
              {evalSubmitting ? 'Submitting...' : 'Submit & Release Cabin'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reject Assignment Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        title={`Reject Assignment — ${rejectTarget?.candidateId?.fullName || ''}`}
        subtitle="Candidate routing will remain hidden and HR will be notified to re-route."
        onClose={() => {
          setRejectTarget(null);
          setRejectError('');
        }}
      >
        <form onSubmit={handleRejectAssignment} noValidate className="space-y-4">
          {rejectError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-[#DC2626]">
              {rejectError}
            </div>
          )}
          <textarea
            rows={3}
            className="input-field"
            value={rejectReason}
            onChange={(e) => {
              setRejectReason(e.target.value);
              if (rejectError) setRejectError('');
            }}
            placeholder="Reason for rejecting this assignment (min 3 characters)..."
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setRejectTarget(null);
                setRejectError('');
              }}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="btn-danger">
              Confirm Reject
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Conference Room Modal */}
      <Modal
        open={createRoomOpen}
        title="Create Conference Room"
        subtitle="You are automatically added as a member. Invite co-interviewers to assemble here."
        onClose={() => {
          setCreateRoomOpen(false);
          setCreateRoomError('');
        }}
      >
        <form onSubmit={handleCreateConferenceRoom} className="space-y-4">
          {createRoomError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-[#DC2626]">
              {createRoomError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Room Name</label>
              <input
                className="input-field"
                placeholder="e.g., Panel Hub B"
                value={roomForm.name}
                onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Code</label>
              <input
                className="input-field"
                placeholder="e.g., F3-CONF-B"
                value={roomForm.code}
                onChange={(e) => setRoomForm({ ...roomForm, code: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Floor</label>
              <input
                type="number"
                min="1"
                max="50"
                className="input-field"
                value={roomForm.floor}
                onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Wing</label>
              <select
                className="input-field"
                value={roomForm.wing}
                onChange={(e) => setRoomForm({ ...roomForm, wing: e.target.value })}
                required
              >
                <option value="NORTH">North Wing</option>
                <option value="SOUTH">South Wing</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Cabin / Conference Room Name
              </label>
              <input
                className="input-field"
                placeholder="e.g., CONF-B or Cabin 302"
                value={roomForm.cabin}
                onChange={(e) => setRoomForm({ ...roomForm, cabin: e.target.value })}
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Capacity (interviewers)
            </label>
            <input
              type="number"
              min="2"
              max="50"
              className="input-field"
              value={roomForm.capacity}
              onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })}
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Invite Co-Interviewers (Optional)
            </label>
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-[#E5E7EB] p-2.5">
              {(() => {
                const inAnyConfRoomIds = new Set();
                for (const cr of conferenceRooms) {
                  for (const pm of cr.panelMembers || []) {
                    inAnyConfRoomIds.add(String(pm._id || pm));
                  }
                }
                const eligibleForInvite = allInterviewers.filter((iv) => {
                  const hasOpenSlot = (iv.slots || []).some(
                    (s) => s.status === 'UNLOCKED'
                  );
                  return (
                    String(iv._id) !== String(dashboard.profile._id) &&
                    iv.isCurrentlyFree &&
                    !iv.emergencyMode &&
                    !iv.unavailableForDay &&
                    hasOpenSlot &&
                    !inAnyConfRoomIds.has(String(iv._id))
                  );
                });
                if (eligibleForInvite.length === 0) {
                  return (
                    <p className="py-2 text-center text-xs text-slate-400">
                      No free, unlocked interviewers available to invite right now.
                    </p>
                  );
                }
                return eligibleForInvite.map((iv) => {
                  const checked = roomForm.invitedInterviewerIds.includes(iv._id);
                  return (
                    <label
                      key={iv._id}
                      className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleInviteCheckbox(iv._id)}
                        />
                        <span className="font-semibold text-slate-800">{iv.fullName}</span>
                      </span>
                      <span className="text-slate-400">
                        Floor {iv.floor}, Cabin {iv.cabin}
                      </span>
                    </label>
                  );
                });
              })()}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateRoomOpen(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="btn-success">
              Create & Assemble
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Conference Room Confirmation */}
      <Modal
        open={Boolean(deleteRoomTarget)}
        title={`Delete ${deleteRoomTarget?.name || 'Conference Room'}?`}
        subtitle="Any member interviewer can delete this conference room when no interview is in progress."
        onClose={() => setDeleteRoomTarget(null)}
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setDeleteRoomTarget(null)}
            className="btn-secondary"
          >
            Cancel
          </button>
          <button type="button" onClick={handleDeleteConferenceRoom} className="btn-danger">
            Confirm Delete
          </button>
        </div>
      </Modal>

      {/* Emergency Cancel Modal */}
      <Modal
        open={emergencyModalOpen}
        title="Trigger Interviewer Emergency Cancel"
        subtitle="Cancels all remaining slots, frees active cabins, and auto-requeues affected candidates for HR re-routing."
        onClose={() => {
          setEmergencyModalOpen(false);
          setEmergencyError('');
        }}
      >
        <div className="space-y-4">
          {emergencyError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-[#DC2626]">
              {emergencyError}
            </div>
          )}
          <textarea
            rows={3}
            className="input-field"
            value={emergencyReason}
            onChange={(e) => {
              setEmergencyReason(e.target.value);
              if (emergencyError) setEmergencyError('');
            }}
            placeholder="Brief reason for emergency unavailability (min 3 characters)"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEmergencyModalOpen(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="button" onClick={handleTriggerEmergency} className="btn-danger">
              Confirm Emergency Cancel
            </button>
          </div>
        </div>
      </Modal>
    </Layout>
  );
}

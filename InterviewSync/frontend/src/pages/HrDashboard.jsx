import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Wrench,
  PauseCircle,
  RotateCcw,
  Plus,
  History,
  MapPin,
  Eye,
  EyeOff,
  GitBranch,
  ArrowRight,
  Users,
  LayoutGrid,
  GripVertical,
} from 'lucide-react';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import FeedbackTimeline from '../components/FeedbackTimeline';
import CandidateLinks from '../components/CandidateLinks';
import CoInterviewerPicker from '../components/CoInterviewerPicker';
import ToastViewport from '../components/ToastViewport';
import { apiRequest } from '../api/client';

function normalizeSkill(skill) {
  return String(skill || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function getRoundType(structure, roundCode) {
  const match = structure?.rounds?.find((r) => r.code === roundCode);
  if (match) return match.type;
  return roundCode === 'GENERAL_HR' ? 'HR' : 'TECH';
}

function isInterviewerTypeEligible(interviewer, roundCode, roundType) {
  const rounds = interviewer?.eligibleRounds || [];
  if (!rounds.includes(roundCode)) return false;
  if (roundType === 'HR') return rounds.includes('GENERAL_HR');
  return rounds.some((r) => r === 'TECH_1' || r === 'TECH_2');
}

/**
 * Pure deterministic skill-overlap matcher (no AI).
 * Formula: (matchingPrimarySkills / totalCandidatePrimarySkills) * 100
 */
function computeCandidateMatch(candidate, interviewer) {
  const required = candidate.primaryTechStack || [];
  const interviewerSet = new Set((interviewer.preferredStacks || []).map(normalizeSkill));
  const matchingSkills = required.filter((s) => interviewerSet.has(normalizeSkill(s)));
  const missingSkills = required.filter((s) => !interviewerSet.has(normalizeSkill(s)));
  const matchPercentage =
    required.length === 0 ? 0 : Math.round((matchingSkills.length / required.length) * 100);

  return {
    matchPercentage,
    matchingSkills,
    missingSkills,
    matchedCount: matchingSkills.length,
    totalRequired: required.length,
  };
}

function toMinutes(hhmm) {
  const parts = String(hhmm || '').split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function pickCurrentOrNextSlot(slots) {
  if (!Array.isArray(slots) || slots.length === 0) return null;
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const sorted = [...slots].sort((a, b) => (toMinutes(a.startTime) ?? 0) - (toMinutes(b.startTime) ?? 0));

  const ongoingNow = sorted.find((s) => {
    const start = toMinutes(s.startTime);
    const end = toMinutes(s.endTime);
    return start !== null && end !== null && start <= nowMinutes && nowMinutes < end;
  });
  if (ongoingNow) return ongoingNow;

  const upcoming = sorted.find((s) => {
    const start = toMinutes(s.startTime);
    return start !== null && start > nowMinutes;
  });
  return upcoming || sorted[0];
}

function getInterviewerVisualState(interviewer, activeInterview) {
  if (interviewer.emergencyMode) {
    return {
      key: 'UNAVAILABLE',
      label: 'Emergency / Unavailable',
      borderClass: 'border-rose-300 bg-rose-50/40',
      headerBarClass: 'bg-[#DC2626]',
      dotClass: 'bg-[#DC2626]',
      badgeClass: 'bg-rose-100 text-[#DC2626] ring-rose-200',
    };
  }
  if (interviewer.unavailableForDay) {
    return {
      key: 'UNAVAILABLE',
      label: 'Unavailable Today',
      borderClass: 'border-rose-300 bg-rose-50/40',
      headerBarClass: 'bg-[#DC2626]',
      dotClass: 'bg-[#DC2626]',
      badgeClass: 'bg-rose-100 text-[#DC2626] ring-rose-200',
    };
  }
  if (activeInterview || !interviewer.isCurrentlyFree) {
    return {
      key: 'ONGOING',
      label: 'Interview Ongoing',
      borderClass: 'border-indigo-300 bg-indigo-50/40',
      headerBarClass: 'bg-[#4F46E5]',
      dotClass: 'bg-[#4F46E5] animate-pulse',
      badgeClass: 'bg-indigo-100 text-[#4F46E5] ring-indigo-200',
    };
  }
  const openSlots = (interviewer.slots || []).filter((s) => s.status === 'UNLOCKED');
  if (openSlots.length === 0) {
    return {
      key: 'UNAVAILABLE',
      label: 'No Available Slot',
      borderClass: 'border-rose-200 bg-rose-50/30',
      headerBarClass: 'bg-[#DC2626]',
      dotClass: 'bg-[#DC2626]',
      badgeClass: 'bg-rose-100 text-[#DC2626] ring-rose-200',
    };
  }
  return {
    key: 'FREE',
    label: 'Free & Available',
    borderClass: 'border-emerald-300 bg-emerald-50/30',
    headerBarClass: 'bg-[#059669]',
    dotClass: 'bg-[#059669]',
    badgeClass: 'bg-emerald-100 text-[#059669] ring-emerald-200',
  };
}

export default function HrDashboard() {
  const [overview, setOverview] = useState({
    candidates: [],
    interviewers: [],
    rooms: [],
    interviews: [],
  });
  const [activeStructure, setActiveStructure] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [activeTab, setActiveTab] = useState('board');
  const [draggedCandidate, setDraggedCandidate] = useState(null);
  const [dragOverInterviewerId, setDragOverInterviewerId] = useState('');

  // Click-and-hold (long-press) interviewer picker popup (on candidate)
  const holdTimerRef = useRef(null);
  const [holdCandidate, setHoldCandidate] = useState(null);
  const [holdingId, setHoldingId] = useState('');

  // Click-and-hold (long-press) candidate picker popup (on interviewer card)
  const ivHoldTimerRef = useRef(null);
  const [holdInterviewer, setHoldInterviewer] = useState(null);
  const [holdingIvId, setHoldingIvId] = useState('');

  // History modal
  const [historyData, setHistoryData] = useState(null);

  // Exception action modal
  const [exceptionAction, setExceptionAction] = useState(null);
  const [exceptionReason, setExceptionReason] = useState('');

  // Room creation modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [newRoom, setNewRoom] = useState({
    name: '',
    code: '',
    floor: 2,
    wing: 'NORTH',
    cabin: '',
    capacity: 2,
    roomType: 'CABIN',
  });
  const [panelChoice, setPanelChoice] = useState({});

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 5000);
  };

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const [data, structure] = await Promise.all([
        apiRequest('/hr/overview'),
        apiRequest('/structures/active').catch(() => null),
      ]);
      setOverview(data);
      setActiveStructure(structure);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const waitingCandidates = useMemo(
    () => overview.candidates.filter((c) => c.status === 'WAITING'),
    [overview.candidates]
  );

  const activeInterviews = useMemo(
    () => overview.interviews.filter((i) => ['SCHEDULED', 'IN_PROGRESS'].includes(i.status)),
    [overview.interviews]
  );

  const availableRooms = useMemo(
    () => overview.rooms.filter((r) => r.status === 'AVAILABLE'),
    [overview.rooms]
  );

  const activeByInterviewerId = useMemo(() => {
    const map = new Map();
    for (const interview of activeInterviews) {
      const id = interview.interviewerId?._id || interview.interviewerId;
      if (id) map.set(String(id), interview);
    }
    return map;
  }, [activeInterviews]);

  const coPanelByInterviewerId = useMemo(() => {
    const map = new Map();
    for (const interview of activeInterviews) {
      const primaryId = String(interview.interviewerId?._id || interview.interviewerId || '');
      for (const pm of interview.panelMembers || []) {
        const pmId = String(pm.interviewerId?._id || pm.interviewerId || '');
        if (pmId && pmId !== primaryId && !map.has(pmId)) {
          map.set(pmId, { interview, panelMember: pm });
        }
      }
    }
    return map;
  }, [activeInterviews]);

  const queuedByInterviewerId = useMemo(() => {
    const map = new Map();
    for (const interview of overview.interviews) {
      if (interview.status === 'QUEUED') {
        const id = interview.interviewerId?._id || interview.interviewerId;
        if (!id) continue;
        const key = String(id);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(interview);
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.roomQueuePosition || 0) - (b.roomQueuePosition || 0));
    }
    return map;
  }, [overview.interviews]);

  const conferenceRoomByInterviewerId = useMemo(() => {
    const map = new Map();
    for (const room of overview.rooms || []) {
      if (room.roomType !== 'CONFERENCE_ROOM') continue;
      for (const pm of room.panelMembers || []) {
        const pmId = String(pm._id || pm);
        if (pmId) map.set(pmId, room);
      }
    }
    return map;
  }, [overview.rooms]);

  const queuedCandidateIds = useMemo(() => {
    const set = new Set();
    for (const interview of overview.interviews) {
      if (interview.status === 'QUEUED') {
        const candId = interview.candidateId?._id || interview.candidateId;
        if (candId) set.add(String(candId));
      }
    }
    return set;
  }, [overview.interviews]);

  // Only truly unmapped candidates (not assigned and not already queued for any interviewer).
  const unmappedWaitingCandidates = useMemo(
    () =>
      waitingCandidates.filter(
        (c) => !c.assignedInterviewId && !queuedCandidateIds.has(String(c._id))
      ),
    [waitingCandidates, queuedCandidateIds]
  );

  const candidatesWithFeedback = useMemo(() => {
    const set = new Set();
    for (const interview of overview.interviews) {
      if (interview.status === 'COMPLETED' && interview.feedback) {
        const candId = interview.candidateId?._id || interview.candidateId;
        if (candId) set.add(String(candId));
      }
    }
    return set;
  }, [overview.interviews]);

  const pickRoomForInterviewer = useCallback(
    (interviewer) => {
      if (availableRooms.length === 0) return null;
      const defaultId = interviewer.defaultRoomId?._id || interviewer.defaultRoomId;
      return (
        availableRooms.find((r) => defaultId && String(r._id) === String(defaultId)) ||
        availableRooms.find((r) => r.floor === interviewer.floor) ||
        availableRooms[0]
      );
    },
    [availableRooms]
  );

  const handleUnqueueFromInterviewer = async (queuedInterview) => {
    const key = `unqueue-${queuedInterview._id}`;
    setBusyKey(key);
    setError('');
    try {
      await apiRequest(`/hr/interviews/queue/${queuedInterview._id}`, {
        method: 'DELETE',
      });
      notify(
        `Removed ${queuedInterview.candidateId?.fullName || 'candidate'} from queue.`
      );
      loadOverview();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  };

  const handleQueueForInterviewer = async (candidate, interviewer) => {
    const key = `queue-${interviewer._id}-${candidate._id}`;
    setBusyKey(key);
    setError('');
    try {
      const queued = await apiRequest('/hr/interviews/queue', {
        method: 'POST',
        body: {
          candidateId: candidate._id,
          interviewerId: interviewer._id,
        },
      });
      notify(
        `Added ${candidate.fullName} to ${interviewer.fullName}'s queue (#${queued.roomQueuePosition}).`
      );
      loadOverview();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  };

  const handleQuickAssign = async ({ candidate, interviewer, slot, room, matchPercentage }) => {
    const key = `${interviewer._id}-${candidate._id}`;
    setBusyKey(key);
    setError('');
    try {
      await apiRequest('/hr/matches/approve', {
        method: 'POST',
        body: {
          candidateId: candidate._id,
          interviewerId: interviewer._id,
          slotId: slot._id,
          roomId: room._id,
        },
      });
      notify(
        `Assigned ${candidate.fullName} to ${interviewer.fullName} in Floor ${room.floor}, Cabin ${room.cabin} (${matchPercentage}% skill match).`
      );
      loadOverview();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  };

  const handleDragStartCandidate = (e, candidate) => {
    cancelHold();
    setDraggedCandidate(candidate);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', candidate._id);
  };

  const startHoldCandidate = (candidate) => {
    cancelHold();
    setHoldingId(candidate._id);
    holdTimerRef.current = setTimeout(() => {
      setHoldingId('');
      setHoldCandidate(candidate);
    }, 450);
  };

  const cancelHold = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldingId('');
  };

  const startHoldInterviewer = (e, interviewer) => {
    // Do not trigger card long-press when interacting with nested buttons, links, selects, or draggable candidates.
    if (e.target.closest('button, select, input, a, [draggable="true"]')) return;
    cancelHoldInterviewer();
    setHoldingIvId(interviewer._id);
    ivHoldTimerRef.current = setTimeout(() => {
      setHoldingIvId('');
      setHoldInterviewer(interviewer);
    }, 450);
  };

  const cancelHoldInterviewer = () => {
    if (ivHoldTimerRef.current) {
      clearTimeout(ivHoldTimerRef.current);
      ivHoldTimerRef.current = null;
    }
    setHoldingIvId('');
  };

  useEffect(
    () => () => {
      cancelHold();
      cancelHoldInterviewer();
    },
    []
  );

  const handleDragEndCandidate = () => {
    setDraggedCandidate(null);
    setDragOverInterviewerId('');
  };

  const handleDragOverInterviewer = (e, interviewer, isFree) => {
    if (!draggedCandidate) return;
    if (isFree) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dragOverInterviewerId !== interviewer._id) {
        setDragOverInterviewerId(interviewer._id);
      }
    }
  };

  const handleDropOnInterviewer = async (e, interviewer, visualKey, openSlots, assignedRoom) => {
    e.preventDefault();
    const candidate = draggedCandidate;
    setDraggedCandidate(null);
    setDragOverInterviewerId('');

    if (!candidate) return;

    if (!activeStructure) {
      setError('Cannot assign candidate: no active interview structure is set by Admin.');
      return;
    }

    const candRoundType = getRoundType(activeStructure, candidate.currentRound);
    if (!isInterviewerTypeEligible(interviewer, candidate.currentRound, candRoundType)) {
      setError(
        `Round type mismatch: ${candidate.fullName} is in a ${candRoundType} round (${candidate.currentRound}) and can only be assigned to a ${candRoundType} interviewer.`
      );
      return;
    }

    // Ongoing interviewer -> automatically add dropped candidate to their FIFO queue.
    if (visualKey === 'ONGOING') {
      await handleQueueForInterviewer(candidate, interviewer);
      return;
    }

    if (visualKey !== 'FREE' || openSlots.length === 0) {
      setError(`${interviewer.fullName} is not currently free to accept a candidate.`);
      return;
    }
    if (!assignedRoom) {
      setError('No available room right now. Free a room or restore one from maintenance.');
      return;
    }

    const chosenSlot = pickCurrentOrNextSlot(openSlots);
    if (!chosenSlot) {
      setError('No available slot for this interviewer.');
      return;
    }
    const match = computeCandidateMatch(candidate, interviewer);
    await handleQuickAssign({
      candidate,
      interviewer,
      slot: chosenSlot,
      room: assignedRoom,
      matchPercentage: match.matchPercentage,
    });
  };

  const handleOpenHistory = async (candidateId) => {
    try {
      const history = await apiRequest(`/candidates/${candidateId}/history`);
      setHistoryData(history);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleConfirmException = async () => {
    if (!exceptionAction) return;
    setError('');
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
        notify('Marked DELAYED with 10-minute grace window. Room and slot released.');
      } else if (exceptionAction.type === 'ON_HOLD') {
        await apiRequest(`/hr/candidates/${exceptionAction.id}/on-hold`, {
          method: 'POST',
          body: { reason: exceptionReason },
        });
        notify('Candidate placed ON_HOLD without locking a room or interviewer.');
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

  const handleToggleResultVisibility = async (candidate) => {
    const nextVisibility = candidate.resultVisibility === 'RELEASED' ? 'HIDDEN' : 'RELEASED';
    try {
      await apiRequest(`/hr/candidates/${candidate._id}/result-visibility`, {
        method: 'PATCH',
        body: { visibility: nextVisibility },
      });
      notify(
        `${candidate.fullName}'s result is now ${
          nextVisibility === 'RELEASED' ? 'visible to candidate' : 'hidden from candidate'
        }.`
      );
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

  const handleAddPanelMember = async (interviewId) => {
    const interviewerId = panelChoice[interviewId];
    if (!interviewerId) return;
    setError('');
    try {
      await apiRequest(`/hr/interviews/${interviewId}/panel`, {
        method: 'POST',
        body: { interviewerId },
      });
      setPanelChoice((prev) => ({ ...prev, [interviewId]: '' }));
      notify('Added co-interviewer (marked unavailable until panel ends or removed).');
      loadOverview();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRemovePanelMember = async (interviewId, interviewerId, name) => {
    setError('');
    try {
      await apiRequest(`/hr/interviews/${interviewId}/panel/${interviewerId}`, {
        method: 'DELETE',
      });
      notify(`Removed ${name || 'co-interviewer'} from panel (now free & available).`);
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
      setNewRoom({ name: '', code: '', floor: 2, cabin: '', capacity: 2, roomType: 'CABIN' });
      notify('Room added to floor allocator.');
      loadOverview();
    } catch (err) {
      setError(err.message);
    }
  };

  const freeCount = overview.interviewers.filter((i) => {
    const active = activeByInterviewerId.get(String(i._id));
    return getInterviewerVisualState(i, active).key === 'FREE';
  }).length;
  const unavailableCount = overview.interviewers.filter((i) => {
    const active = activeByInterviewerId.get(String(i._id));
    return getInterviewerVisualState(i, active).key === 'UNAVAILABLE';
  }).length;

  return (
    <Layout
      title="HR Drive Coordinator"
      subtitle="Color-coded interviewer board with rule-based skill overlap recommendations and one-click routing."
      actions={
        <button type="button" onClick={loadOverview} className="btn-secondary">
          <RefreshCw className="h-4 w-4" />
          Refresh Board
        </button>
      }
    >
      <ToastViewport
        error={error}
        toast={toast}
        onDismissError={() => setError('')}
        onDismissToast={() => setToast('')}
      />

      {/* Active Interview Structure Banner */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-slate-50/70 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <GitBranch className="h-4 w-4 text-[#4F46E5]" />
          <span className="font-bold text-slate-900">
            {activeStructure
              ? `Active Structure: ${activeStructure.name}`
              : 'No Active Interview Structure (Scheduling Blocked)'}
          </span>
          {activeStructure?.rounds?.map((r, i) => (
            <span
              key={r.code}
              className="rounded-lg border border-[#E5E7EB] bg-white px-2 py-0.5 font-medium text-slate-700"
            >
              {i + 1}. {r.code} ({r.type})
            </span>
          ))}
        </div>

        {/* Status color legend */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#059669]" />
            Free ({freeCount})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#4F46E5] animate-pulse" />
            Ongoing ({activeInterviews.length})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
            Unavailable ({unavailableCount})
          </span>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="card animate-card-in p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Waiting Queue
          </p>
          <p className="mt-1 text-3xl font-extrabold text-[#D97706]">{waitingCandidates.length}</p>
          <p className="mt-1 text-xs text-slate-500">
            {overview.candidates.filter((c) => c.isDuplicateFlag).length} flagged duplicate(s)
          </p>
        </div>
        <div className="card animate-card-in p-5" style={{ animationDelay: '50ms' }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Free Interviewers
          </p>
          <p className="mt-1 text-3xl font-extrabold text-[#059669]">{freeCount}</p>
          <p className="mt-1 text-xs text-slate-500">Ready to accept candidates</p>
        </div>
        <div className="card animate-card-in p-5" style={{ animationDelay: '100ms' }}>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Ongoing Rounds
          </p>
          <p className="mt-1 text-3xl font-extrabold text-[#4F46E5]">{activeInterviews.length}</p>
          <p className="mt-1 text-xs text-slate-500">Atomic lock protected</p>
        </div>
        <div className="card animate-card-in p-5" style={{ animationDelay: '150ms' }}>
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
      <div className="mb-5 flex flex-wrap gap-2 border-b border-[#E5E7EB] pb-3">
        {[
          { key: 'board', label: `Interviewer Board (${overview.interviewers.length})`, icon: LayoutGrid },
          { key: 'queue', label: `Candidates & Queue (${overview.candidates.length})`, icon: Users },
          { key: 'rooms', label: `Rooms & Floors (${overview.rooms.length})`, icon: MapPin },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                activeTab === tab.key
                  ? 'bg-[#4F46E5] text-white shadow-sm'
                  : 'border border-[#E5E7EB] bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="card p-10 text-center text-sm text-slate-500">Loading drive board...</div>
      ) : activeTab === 'board' ? (
        <div className="space-y-5">
          {/* Draggable Waiting Queue Tray (unmapped candidates only) */}
          {unmappedWaitingCandidates.length > 0 && (
            <div className="rounded-2xl border border-[#E5E7EB] bg-slate-50/70 p-4">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Drag onto a Green Card — or Click &amp; Hold a Candidate for Quick Match Popup
                </p>
                <span className="text-[11px] text-slate-500">
                  {unmappedWaitingCandidates.length} unmapped
                </span>
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {unmappedWaitingCandidates.map((cand) => (
                  <div
                    key={cand._id}
                    draggable
                    onDragStart={(e) => handleDragStartCandidate(e, cand)}
                    onDragEnd={handleDragEndCandidate}
                    onPointerDown={() => startHoldCandidate(cand)}
                    onPointerUp={cancelHold}
                    onPointerLeave={cancelHold}
                    onPointerCancel={cancelHold}
                    title="Drag to a free interviewer, or click and hold to view all matching interviewers"
                    className={`flex shrink-0 cursor-grab select-none items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 shadow-sm transition-all duration-150 hover:border-[#4F46E5] active:cursor-grabbing ${
                      holdingId === cand._id
                        ? 'scale-95 border-[#4F46E5] bg-indigo-50 ring-2 ring-[#4F46E5]/40'
                        : draggedCandidate?._id === cand._id
                        ? 'scale-95 opacity-60 ring-2 ring-[#4F46E5]'
                        : ''
                    }`}
                  >
                    <GripVertical className="h-4 w-4 text-slate-400" />
                    <div>
                      <p className="text-xs font-bold text-slate-900">{cand.fullName}</p>
                      <p className="text-[10px] text-slate-500">
                        {cand.currentRound} • {(cand.primaryTechStack || []).slice(0, 2).join(', ')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {overview.interviewers.map((interviewer, idx) => {
            const activeInterview = activeByInterviewerId.get(String(interviewer._id)) || null;
            const coPanelInfo = !activeInterview
              ? coPanelByInterviewerId.get(String(interviewer._id)) || null
              : null;
            const visual = getInterviewerVisualState(interviewer, activeInterview || coPanelInfo?.interview || null);
            const openSlots = (interviewer.slots || []).filter(
              (s) => s.status === 'UNLOCKED'
            );
            const preferredSlot = pickCurrentOrNextSlot(openSlots);
            const assignedRoom = pickRoomForInterviewer(interviewer);
            const isTypeMatch =
              Boolean(draggedCandidate) &&
              isInterviewerTypeEligible(
                interviewer,
                draggedCandidate.currentRound,
                getRoundType(activeStructure, draggedCandidate.currentRound)
              );
            const isDropFreeEligible = isTypeMatch && visual.key === 'FREE' && openSlots.length > 0;
            const isDropQueueEligible = isTypeMatch && visual.key === 'ONGOING';
            const isDropEligible = isDropFreeEligible || isDropQueueEligible;
            const isDimmed = Boolean(draggedCandidate) && !isDropEligible;
            const isDropActive = dragOverInterviewerId === interviewer._id && isDropEligible;
            const dragMatch = isDropEligible
              ? computeCandidateMatch(draggedCandidate, interviewer)
              : null;

            // Compute top rule-based candidate recommendations directly for this interviewer card
            const recommendations =
              visual.key === 'FREE'
                ? unmappedWaitingCandidates
                    .filter((cand) =>
                      isInterviewerTypeEligible(
                        interviewer,
                        cand.currentRound,
                        getRoundType(activeStructure, cand.currentRound)
                      )
                    )
                    .map((cand) => ({
                      candidate: cand,
                      ...computeCandidateMatch(cand, interviewer),
                    }))
                    .sort((a, b) => b.matchPercentage - a.matchPercentage)
                    .slice(0, 2)
                : [];

            return (
              <article
                key={interviewer._id}
                onDragOver={(e) => handleDragOverInterviewer(e, interviewer, isDropEligible)}
                onDragLeave={() => {
                  if (dragOverInterviewerId === interviewer._id) {
                    setDragOverInterviewerId('');
                  }
                }}
                onDrop={(e) =>
                  handleDropOnInterviewer(e, interviewer, visual.key, openSlots, assignedRoom)
                }
                onPointerDown={(e) => startHoldInterviewer(e, interviewer)}
                onPointerUp={cancelHoldInterviewer}
                onPointerLeave={cancelHoldInterviewer}
                onPointerCancel={cancelHoldInterviewer}
                style={{ animationDelay: `${idx * 60}ms` }}
                className={`animate-card-in overflow-hidden rounded-2xl border-2 shadow-sm transition-all duration-200 ${
                  isDropActive
                    ? isDropQueueEligible
                      ? 'scale-[1.03] border-dashed border-[#D97706] bg-amber-50 shadow-xl ring-4 ring-amber-200/80'
                      : 'scale-[1.03] border-dashed border-[#059669] bg-emerald-50 shadow-xl ring-4 ring-emerald-200/80'
                    : isDropEligible
                    ? isDropQueueEligible
                      ? 'scale-[1.01] border-dashed border-[#D97706] bg-white shadow-md ring-2 ring-amber-200/60'
                      : 'scale-[1.01] border-dashed border-[#059669] bg-white shadow-md ring-2 ring-emerald-200/60'
                    : isDimmed
                    ? 'scale-[0.97] border-slate-200 bg-slate-100 opacity-35 grayscale'
                    : holdingIvId === interviewer._id
                    ? 'scale-[0.98] border-[#4F46E5] ring-2 ring-[#4F46E5]/40'
                    : `card-interactive ${visual.borderClass}`
                }`}
              >
                {/* Colored top status stripe */}
                <div className={`h-1.5 w-full ${visual.headerBarClass}`} />

                <div className="p-5">
                  {isDropEligible && (
                    <div
                      className={`mb-3 rounded-xl border border-dashed bg-white px-3 py-2 text-center text-xs font-bold ${
                        isDropQueueEligible
                          ? 'border-[#D97706] text-[#D97706]'
                          : 'border-[#059669] text-[#059669]'
                      }`}
                    >
                      {isDropQueueEligible
                        ? `Drop ${draggedCandidate.fullName} here to add to queue (${dragMatch.matchPercentage}% match)`
                        : `Drop ${draggedCandidate.fullName} here to assign (${dragMatch.matchPercentage}% skill match)`}
                    </div>
                  )}
                  {/* Card header */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        {interviewer.fullName}
                      </h3>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
                        <MapPin className="h-3.5 w-3.5" />
                        Floor {interviewer.floor}, Cabin {interviewer.cabin}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${visual.badgeClass}`}
                    >
                      <span className={`h-2 w-2 rounded-full ${visual.dotClass}`} />
                      {visual.label}
                    </span>
                  </div>

                  {/* Eligible rounds & stack tags */}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(interviewer.eligibleRounds || []).map((round) => (
                      <StatusBadge key={round} value={round} />
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(interviewer.preferredStacks || []).map((stack) => (
                      <span
                        key={stack}
                        className="rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {stack}
                      </span>
                    ))}
                  </div>

                  {/* State-specific body */}
                  {visual.key === 'ONGOING' && activeInterview ? (
                    <div className="mt-4 rounded-xl border border-indigo-200 bg-white p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-[#4F46E5]">
                          {activeInterview.assignmentStatus === 'PENDING_INTERVIEWER_ACCEPTANCE'
                            ? 'Awaiting Acceptance'
                            : 'Currently Interviewing'}
                        </p>
                        <StatusBadge
                          value={
                            activeInterview.assignmentStatus === 'PENDING_INTERVIEWER_ACCEPTANCE'
                              ? 'PENDING_INTERVIEWER_ACCEPTANCE'
                              : activeInterview.status
                          }
                        />
                      </div>
                      <p className="mt-1 text-sm font-bold text-slate-900">
                        {activeInterview.candidateId?.fullName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {activeInterview.round} • Floor {activeInterview.floor}, Cabin{' '}
                        {activeInterview.cabin} • {activeInterview.matchScore}% match
                      </p>
                      {activeInterview.assignmentMode === 'PANEL_CONFERENCE' && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <StatusBadge value="PANEL_CONFERENCE" />
                          {(activeInterview.panelMembers || []).map((pm) => {
                            const pmId = String(pm.interviewerId?._id || pm.interviewerId);
                            const isPrimary = pmId === String(interviewer._id);
                            return (
                              <span
                                key={pmId}
                                className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800"
                              >
                                {pm.interviewerId?.fullName || 'Panelist'}
                                <span className="text-[9px] opacity-70">
                                  {pm.status === 'ACCEPTED' ? '✓' : '…'}
                                </span>
                                {!isPrimary && (
                                  <button
                                    type="button"
                                    title="Remove co-interviewer"
                                    onClick={() =>
                                      handleRemovePanelMember(
                                        activeInterview._id,
                                        pmId,
                                        pm.interviewerId?.fullName
                                      )
                                    }
                                    className="ml-0.5 rounded-full px-1 text-rose-500 transition hover:bg-rose-100 hover:text-[#DC2626]"
                                  >
                                    ×
                                  </button>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      )}
                      {((queuedByInterviewerId.get(String(interviewer._id)) || []).length > 0) && (
                        <div className="mt-3 space-y-1.5 rounded-xl border border-blue-200 bg-blue-50/70 p-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                            Queued Next ({(queuedByInterviewerId.get(String(interviewer._id)) || []).length})
                          </p>
                          {(queuedByInterviewerId.get(String(interviewer._id)) || []).map((q, qIdx) => (
                            <div
                              key={q._id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-blue-100 bg-white px-2.5 py-1.5 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-1.5 truncate font-semibold text-slate-900">
                                <span className="inline-flex h-5 min-w-[1.5rem] items-center justify-center rounded-md bg-blue-100 px-1 text-[10px] font-extrabold text-blue-700">
                                  #{q.roomQueuePosition || qIdx + 1}
                                </span>
                                <span className="truncate">{q.candidateId?.fullName}</span>
                                <span className="text-[10px] font-medium text-emerald-700">
                                  {q.matchScore}%
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={busyKey === `unqueue-${q._id}`}
                                onClick={() => handleUnqueueFromInterviewer(q)}
                                className="shrink-0 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white disabled:opacity-50"
                              >
                                Unqueue
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      {(() => {
                        const primaryConfRoom = conferenceRoomByInterviewerId.get(
                          String(interviewer._id)
                        );
                        const primaryOwnerId = String(
                          primaryConfRoom?.createdByInterviewerId?._id ||
                            primaryConfRoom?.createdByInterviewerId ||
                            ''
                        );
                        const canAddCoInterviewer =
                          !primaryConfRoom ||
                          !primaryOwnerId ||
                          primaryOwnerId === String(interviewer._id);

                        if (!canAddCoInterviewer) return null;

                        const existingMemberIds = new Set(
                          (activeInterview.panelMembers || []).map((m) =>
                            String(m.interviewerId?._id || m.interviewerId)
                          )
                        );
                        const availableCoInterviewers = overview.interviewers.filter((iv) => {
                          const hasOpenSlot = (iv.slots || []).some(
                            (s) => s.status === 'UNLOCKED'
                          );
                          const inAnotherConfRoom = conferenceRoomByInterviewerId.has(
                            String(iv._id)
                          );
                          return (
                            String(iv._id) !== String(interviewer._id) &&
                            !existingMemberIds.has(String(iv._id)) &&
                            iv.isCurrentlyFree &&
                            !iv.emergencyMode &&
                            !iv.unavailableForDay &&
                            hasOpenSlot &&
                            !inAnotherConfRoom
                          );
                        });

                        return (
                          <CoInterviewerPicker
                            options={availableCoInterviewers}
                            value={panelChoice[activeInterview._id] || ''}
                            onChange={(id) =>
                              setPanelChoice((prev) => ({
                                ...prev,
                                [activeInterview._id]: id,
                              }))
                            }
                            onAdd={() => handleAddPanelMember(activeInterview._id)}
                          />
                        );
                      })()}
                    </div>
                  ) : visual.key === 'ONGOING' && coPanelInfo ? (
                    <div className="mt-4 rounded-xl border border-violet-200 bg-white p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-violet-700">
                          Co-Interviewer on Panel
                        </p>
                        <StatusBadge
                          value={
                            coPanelInfo.panelMember?.status === 'ACCEPTED'
                              ? 'ACCEPTED'
                              : 'PENDING_INTERVIEWER_ACCEPTANCE'
                          }
                        />
                      </div>
                      <p className="mt-1 text-sm font-bold text-slate-900">
                        {coPanelInfo.interview.candidateId?.fullName || 'Candidate'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {coPanelInfo.interview.round} • Floor {coPanelInfo.interview.floor}, Cabin{' '}
                        {coPanelInfo.interview.cabin} • Lead:{' '}
                        {coPanelInfo.interview.interviewerId?.fullName || 'Interviewer'}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          handleRemovePanelMember(
                            coPanelInfo.interview._id,
                            interviewer._id,
                            interviewer.fullName
                          )
                        }
                        className="mt-3 w-full rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-[#DC2626] transition hover:bg-rose-100"
                      >
                        Remove from Panel &amp; Free Up
                      </button>
                    </div>
                  ) : visual.key === 'ONGOING' ? (
                    <div className="mt-4 rounded-xl border border-indigo-200 bg-white p-3.5 text-xs text-indigo-700">
                      Currently occupied / unavailable.
                    </div>
                  ) : visual.key === 'UNAVAILABLE' ? (
                    <div className="mt-4 rounded-xl border border-rose-200 bg-white p-3.5 text-xs text-[#DC2626]">
                      {interviewer.emergencyMode
                        ? `Emergency active: ${interviewer.emergencyReason || 'Unavailable'}`
                        : interviewer.unavailableForDay
                        ? interviewer.unavailableForDayReason || 'Not available for the whole day.'
                        : 'Waiting for this interviewer to mark an available slot.'}
                    </div>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                        <span>
                          {preferredSlot
                            ? `Open Slot: ${preferredSlot.startTime}–${preferredSlot.endTime}`
                            : 'No open slot'}
                        </span>
                        <span>
                          {assignedRoom
                            ? `Room: F${assignedRoom.floor}-${assignedRoom.cabin}`
                            : 'No free room'}
                        </span>
                      </div>

                      <div className="space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                          Recommended Waiting Candidates
                        </p>
                        {recommendations.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-emerald-200 bg-white p-3 text-center text-xs text-slate-500">
                            No waiting candidate matches this interviewer’s eligible rounds.
                          </div>
                        ) : (
                          recommendations.map((rec) => {
                            const actionKey = `${interviewer._id}-${rec.candidate._id}`;
                            return (
                              <div
                                key={rec.candidate._id}
                                draggable
                                onDragStart={(e) => handleDragStartCandidate(e, rec.candidate)}
                                onDragEnd={handleDragEndCandidate}
                                onPointerDown={() => startHoldCandidate(rec.candidate)}
                                onPointerUp={cancelHold}
                                onPointerLeave={cancelHold}
                                onPointerCancel={cancelHold}
                                title="Drag to reassign, or click and hold to see all matching interviewers"
                                className={`cursor-grab select-none rounded-xl border border-emerald-200 bg-white p-3 transition-all duration-150 hover:border-[#059669] active:cursor-grabbing ${
                                  holdingId === rec.candidate._id
                                    ? 'scale-[0.98] border-[#4F46E5] bg-indigo-50/60 ring-2 ring-[#4F46E5]/40'
                                    : draggedCandidate?._id === rec.candidate._id
                                    ? 'opacity-50 ring-2 ring-[#4F46E5]'
                                    : ''
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex min-w-0 items-start gap-1.5">
                                    <GripVertical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                                    <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="truncate text-sm font-bold text-slate-900">
                                        {rec.candidate.fullName}
                                      </p>
                                      {rec.candidate.isDuplicateFlag && (
                                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-[#D97706]">
                                          <AlertTriangle className="h-2.5 w-2.5" />
                                          Dup
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-500">
                                      {rec.candidate.currentRound} • {rec.matchedCount}/
                                      {rec.totalRequired} skills matched
                                    </p>
                                    </div>
                                  </div>
                                  <span className="whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-extrabold text-[#059669]">
                                    {rec.matchPercentage}%
                                  </span>
                                </div>

                                <div className="mt-2 flex flex-wrap gap-1">
                                  {rec.matchingSkills.map((s) => (
                                    <span
                                      key={s}
                                      className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#059669]"
                                    >
                                      ✓ {s}
                                    </span>
                                  ))}
                                  {rec.missingSkills.map((s) => (
                                    <span
                                      key={s}
                                      className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400"
                                    >
                                      {s}
                                    </span>
                                  ))}
                                </div>

                                <button
                                  type="button"
                                  disabled={
                                    !assignedRoom || !activeStructure || busyKey === actionKey
                                  }
                                  onClick={() =>
                                    handleQuickAssign({
                                      candidate: rec.candidate,
                                      interviewer,
                                      slot: preferredSlot,
                                      room: assignedRoom,
                                      matchPercentage: rec.matchPercentage,
                                    })
                                  }
                                  className="btn-success mt-2.5 w-full !py-1.5 text-xs"
                                >
                                  {busyKey === actionKey ? (
                                    'Assigning...'
                                  ) : (
                                    <>
                                      Assign & Route
                                      <ArrowRight className="h-3.5 w-3.5" />
                                    </>
                                  )}
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
          </div>
        </div>
      ) : activeTab === 'queue' ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {overview.candidates.map((candidate, idx) => (
            <div
              key={candidate._id}
              style={{ animationDelay: `${idx * 45}ms` }}
              className="card animate-card-in card-interactive p-5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{candidate.fullName}</h3>
                    {candidate.queuePosition && (
                      <span className="rounded-lg bg-amber-50 px-2 py-0.5 text-xs font-bold text-[#D97706] ring-1 ring-amber-200">
                        #{candidate.queuePosition}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">{candidate.email}</p>
                </div>
                <StatusBadge value={candidate.status} />
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <StatusBadge value={candidate.currentRound} />
                <StatusBadge value={candidate.resultVisibility || 'HIDDEN'} />
                {candidate.isDuplicateFlag && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-[#D97706]"
                    title={(candidate.duplicateReasons || []).join('; ')}
                  >
                    <AlertTriangle className="h-3 w-3" />
                    Duplicate Flag
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-1">
                {(candidate.primaryTechStack || []).map((skill) => (
                  <span
                    key={skill}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                  >
                    {skill}
                  </span>
                ))}
              </div>

              {candidate.assignedFloor && (
                <p className="mt-2.5 flex items-center gap-1 text-xs font-semibold text-[#4F46E5]">
                  <MapPin className="h-3.5 w-3.5" />
                  Floor {candidate.assignedFloor}, Cabin {candidate.assignedCabin}
                </p>
              )}

              <div className="mt-4 flex flex-wrap gap-2 border-t border-[#E5E7EB] pt-3">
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
                    className="btn-warning !px-2.5 !py-1.5 text-xs"
                  >
                    <PauseCircle className="h-3.5 w-3.5" />
                    Hold
                  </button>
                )}
                {(() => {
                  const hasFeedback = candidatesWithFeedback.has(String(candidate._id));
                  const isReleased = candidate.resultVisibility === 'RELEASED';
                  const canRelease = hasFeedback || isReleased;
                  return (
                    <button
                      type="button"
                      disabled={!canRelease}
                      onClick={() => handleToggleResultVisibility(candidate)}
                      title={
                        canRelease
                          ? 'Toggle whether candidate can see their result'
                          : 'Disabled until an interviewer submits evaluation feedback'
                      }
                      className={
                        isReleased
                          ? 'btn-secondary !px-2.5 !py-1.5 text-xs'
                          : canRelease
                          ? 'btn-success !px-2.5 !py-1.5 text-xs'
                          : 'inline-flex cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-400'
                      }
                    >
                      {isReleased ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Hide Result
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Release Result
                        </>
                      )}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => handleOpenHistory(candidate._id)}
                  className="btn-secondary !px-2.5 !py-1.5 text-xs"
                >
                  <History className="h-3.5 w-3.5" />
                  Timeline
                </button>
              </div>
            </div>
          ))}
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
            {overview.rooms.map((room, idx) => {
              const roomBorder =
                room.status === 'AVAILABLE'
                  ? 'border-emerald-300 bg-emerald-50/20'
                  : room.status === 'OCCUPIED'
                  ? 'border-indigo-300 bg-indigo-50/30'
                  : 'border-rose-200 bg-rose-50/30';
              return (
                <div
                  key={room._id}
                  style={{ animationDelay: `${idx * 45}ms` }}
                  className={`animate-card-in card-interactive rounded-2xl border-2 p-5 shadow-sm ${roomBorder}`}
                >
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
                    <p className="mt-3 rounded-xl border border-indigo-200 bg-white p-2.5 text-xs text-indigo-800">
                      Occupied by{' '}
                      <span className="font-semibold">
                        {room.currentInterviewId.candidateId?.fullName}
                      </span>{' '}
                      ({room.currentInterviewId.round})
                    </p>
                  )}

                  {room.status === 'MAINTENANCE' && (
                    <p className="mt-3 rounded-xl border border-rose-200 bg-white p-2.5 text-xs text-[#DC2626]">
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
              );
            })}
          </div>
        </div>
      )}

      {/* Click-and-Hold Animated Interviewer Picker Popup */}
      {holdCandidate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setHoldCandidate(null)}
        >
          <div
            className="animate-popup-in w-full max-w-xl overflow-hidden rounded-3xl border border-[#E5E7EB] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-[#4F46E5]" />
            <div className="p-6">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#4F46E5]">
                    Map Candidate to Interviewer
                  </p>
                  <h3 className="mt-0.5 text-xl font-bold text-slate-900">
                    {holdCandidate.fullName}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Round: {holdCandidate.currentRound} • Skills:{' '}
                    {(holdCandidate.primaryTechStack || []).join(', ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHoldCandidate(null)}
                  className="btn-secondary !px-3 !py-1.5 text-xs"
                >
                  Close
                </button>
              </div>

              {(() => {
                const eligible = overview.interviewers
                  .map((iv) => {
                    const active = activeByInterviewerId.get(String(iv._id));
                    const visual = getInterviewerVisualState(iv, active);
                    const openSlots = (iv.slots || []).filter(
                      (s) => s.status === 'UNLOCKED'
                    );
                    const preferredSlot = pickCurrentOrNextSlot(openSlots);
                    const room = pickRoomForInterviewer(iv);
                    const match = computeCandidateMatch(holdCandidate, iv);
                    return { iv, visual, openSlots, preferredSlot, room, match };
                  })
                  .filter(
                    ({ iv, visual, openSlots }) =>
                      visual.key === 'FREE' &&
                      openSlots.length > 0 &&
                      isInterviewerTypeEligible(
                        iv,
                        holdCandidate.currentRound,
                        getRoundType(activeStructure, holdCandidate.currentRound)
                      )
                  )
                  .sort((a, b) => b.match.matchPercentage - a.match.matchPercentage);

                if (eligible.length === 0) {
                  return (
                    <div className="rounded-2xl border border-dashed border-[#E5E7EB] bg-slate-50 p-6 text-center text-sm text-slate-500">
                      No free eligible interviewers right now for {holdCandidate.currentRound}.
                    </div>
                  );
                }

                return (
                  <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
                    {eligible.map(({ iv, preferredSlot, room, match }, idx) => (
                      <div
                        key={iv._id}
                        style={{ animationDelay: `${idx * 55}ms` }}
                        className="animate-card-in flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-200 bg-emerald-50/30 p-3.5 transition hover:border-[#059669]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-slate-900">{iv.fullName}</p>
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-[#059669]">
                              {match.matchPercentage}% match
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-600">
                            Floor {room ? room.floor : iv.floor}, Cabin{' '}
                            {room ? room.cabin : iv.cabin} • {preferredSlot.startTime}–
                            {preferredSlot.endTime}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {match.matchingSkills.map((s) => (
                              <span
                                key={s}
                                className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-[#059669]"
                              >
                                ✓ {s}
                              </span>
                            ))}
                            {match.missingSkills.map((s) => (
                              <span
                                key={s}
                                className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-400 ring-1 ring-[#E5E7EB]"
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!room || !activeStructure}
                          onClick={async () => {
                            await handleQuickAssign({
                              candidate: holdCandidate,
                              interviewer: iv,
                              slot: preferredSlot,
                              room,
                              matchPercentage: match.matchPercentage,
                            });
                            setHoldCandidate(null);
                          }}
                          className="btn-success !px-3.5 !py-2 text-xs"
                        >
                          Assign &amp; Route
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Click-and-Hold Interviewer -> Animated Candidate Match List Popup */}
      <Modal
        open={Boolean(holdInterviewer)}
        title={`Candidates for ${holdInterviewer?.fullName || ''}`}
        subtitle={
          holdInterviewer
            ? `Floor ${holdInterviewer.floor}, Cabin ${holdInterviewer.cabin} • Eligible: ${(holdInterviewer.eligibleRounds || []).join(', ')}`
            : ''
        }
        maxWidth="max-w-xl"
        onClose={() => setHoldInterviewer(null)}
      >
        {holdInterviewer &&
          (() => {
            const active = activeByInterviewerId.get(String(holdInterviewer._id));
            const visual = getInterviewerVisualState(holdInterviewer, active);
            const openSlots = (holdInterviewer.slots || []).filter(
              (s) => s.status === 'UNLOCKED'
            );
            const preferredSlot = pickCurrentOrNextSlot(openSlots);
            const room = pickRoomForInterviewer(holdInterviewer);

            // Strictly exclude candidates whose interview is already ongoing (IN_ROUND) or finalized.
            const mappableCandidates = overview.candidates
              .filter((c) => ['WAITING', 'ON_HOLD', 'DELAYED'].includes(c.status))
              .filter((c) =>
                isInterviewerTypeEligible(
                  holdInterviewer,
                  c.currentRound,
                  getRoundType(activeStructure, c.currentRound)
                )
              )
              .map((c) => ({ candidate: c, ...computeCandidateMatch(c, holdInterviewer) }))
              .sort((a, b) => b.matchPercentage - a.matchPercentage);

            if (mappableCandidates.length === 0) {
              return (
                <div className="rounded-2xl border border-dashed border-[#E5E7EB] bg-slate-50 p-6 text-center text-sm text-slate-500">
                  No available candidates match this interviewer’s eligible round type right now.
                </div>
              );
            }

            const getStateStyle = (candidate) => {
              if (candidate.status === 'ON_HOLD') {
                return 'border-purple-200 bg-purple-50/40 hover:border-purple-400';
              }
              if (
                candidate.assignedInterviewId ||
                queuedCandidateIds.has(String(candidate._id)) ||
                candidate.status === 'DELAYED'
              ) {
                return 'border-blue-200 bg-blue-50/40 hover:border-blue-400';
              }
              return 'border-emerald-200 bg-emerald-50/40 hover:border-[#059669]';
            };

            const queuedForThisIv = queuedByInterviewerId.get(String(holdInterviewer._id)) || [];

            return (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-3 text-[11px] font-semibold text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#059669]" />
                    Available
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                    Assigned (Waiting in Queue)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-purple-400" />
                    On Hold
                  </span>
                </div>

                <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
                  {mappableCandidates.map((item, idx) => (
                    <div
                      key={item.candidate._id}
                      style={{ animationDelay: `${idx * 45}ms` }}
                      className={`animate-card-in flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-3.5 transition ${getStateStyle(
                        item.candidate
                      )}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-slate-900">
                            {item.candidate.fullName}
                          </p>
                          <StatusBadge value={item.candidate.status} />
                          <StatusBadge value={item.candidate.currentRound} />
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-[#059669]">
                            {item.matchPercentage}% match
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {item.matchingSkills.map((s) => (
                            <span
                              key={s}
                              className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-[#059669]"
                            >
                              ✓ {s}
                            </span>
                          ))}
                          {item.missingSkills.map((s) => (
                            <span
                              key={s}
                              className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-400 ring-1 ring-[#E5E7EB]"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </div>

                      {visual.key === 'ONGOING' ? (
                        (() => {
                          const existingEntry = queuedForThisIv.find(
                            (q) =>
                              String(q.candidateId?._id || q.candidateId) ===
                              String(item.candidate._id)
                          );
                          if (existingEntry) {
                            return (
                              <button
                                type="button"
                                disabled={busyKey === `unqueue-${existingEntry._id}`}
                                onClick={() => handleUnqueueFromInterviewer(existingEntry)}
                                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white disabled:opacity-50"
                              >
                                Unqueue (#{existingEntry.roomQueuePosition})
                              </button>
                            );
                          }
                          const qKey = `queue-${holdInterviewer._id}-${item.candidate._id}`;
                          return (
                            <button
                              type="button"
                              disabled={!activeStructure || busyKey === qKey}
                              onClick={async () => {
                                await handleQueueForInterviewer(item.candidate, holdInterviewer);
                              }}
                              className="btn-warning !px-3.5 !py-2 text-xs"
                            >
                              {busyKey === qKey ? 'Queueing...' : 'Add to Queue'}
                            </button>
                          );
                        })()
                      ) : (
                        <button
                          type="button"
                          disabled={
                            visual.key !== 'FREE' ||
                            openSlots.length === 0 ||
                            !room ||
                            !activeStructure
                          }
                          onClick={async () => {
                            await handleQuickAssign({
                              candidate: item.candidate,
                              interviewer: holdInterviewer,
                              slot: preferredSlot,
                              room,
                              matchPercentage: item.matchPercentage,
                            });
                            setHoldInterviewer(null);
                          }}
                          className="btn-success !px-3.5 !py-2 text-xs"
                          title={
                            visual.key !== 'FREE'
                              ? 'Interviewer is currently unavailable'
                              : 'Assign candidate to this interviewer'
                          }
                        >
                          Assign &amp; Route
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
      </Modal>

      {/* Candidate Multi-Round Timeline Modal */}
      <Modal
        open={Boolean(historyData)}
        title={`Timeline — ${historyData?.candidate?.fullName || ''}`}
        subtitle={historyData?.candidate?.email}
        maxWidth="max-w-2xl"
        onClose={() => setHistoryData(null)}
      >
        {historyData && (
          <div className="space-y-5">
            <CandidateLinks links={historyData.candidate.links} />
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
              max="50"
              className="input-field"
              placeholder="Floor (1-50)"
              value={newRoom.floor}
              onChange={(e) => setNewRoom({ ...newRoom, floor: e.target.value })}
              required
            />
            <select
              className="input-field"
              value={newRoom.wing}
              onChange={(e) => setNewRoom({ ...newRoom, wing: e.target.value })}
              required
            >
              <option value="NORTH">North Wing</option>
              <option value="SOUTH">South Wing</option>
            </select>
            <input
              className="input-field col-span-2"
              placeholder="Cabin / Conference Room Name (e.g., 205 or CONF-A)"
              value={newRoom.cabin}
              onChange={(e) => setNewRoom({ ...newRoom, cabin: e.target.value })}
              required
            />
            <select
              className="input-field col-span-2"
              value={newRoom.roomType}
              onChange={(e) =>
                setNewRoom({
                  ...newRoom,
                  roomType: e.target.value,
                  capacity: e.target.value === 'CONFERENCE_ROOM' ? 6 : 2,
                })
              }
            >
              <option value="CABIN">Solo Cabin (CABIN)</option>
              <option value="CONFERENCE_ROOM">Conference Room (CONFERENCE_ROOM — Multi-Panel)</option>
            </select>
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

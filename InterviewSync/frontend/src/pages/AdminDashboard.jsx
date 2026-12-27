import { useEffect, useState, useCallback, useRef } from 'react';
import {
  UserPlus,
  Trash2,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Ban,
  Check,
  FileText,
  Search,
  GitBranch,
  Plus,
  Lock,
  Eye,
  EyeOff,
  Copy,
  GripVertical,
  Pencil,
  Clock,
} from 'lucide-react';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

const ROLE_OPTIONS = ['ADMIN', 'HR', 'INTERVIEWER', 'CANDIDATE'];

function getUserCardVisual(user) {
  if (user.status === 'DISABLED') {
    return {
      stripe: 'bg-[#DC2626]',
      avatar: 'from-rose-500 to-red-600',
      dot: 'bg-[#DC2626]',
      hoverBorder: 'hover:border-rose-300',
    };
  }
  if (user.role === 'ADMIN') {
    return {
      stripe: 'bg-slate-900',
      avatar: 'from-slate-800 to-slate-950',
      dot: 'bg-[#059669]',
      hoverBorder: 'hover:border-slate-400',
    };
  }
  if (user.role === 'HR') {
    return {
      stripe: 'bg-[#4F46E5]',
      avatar: 'from-[#4F46E5] to-violet-600',
      dot: 'bg-[#059669]',
      hoverBorder: 'hover:border-indigo-300',
    };
  }
  if (user.role === 'INTERVIEWER') {
    return {
      stripe: 'bg-sky-500',
      avatar: 'from-sky-500 to-cyan-600',
      dot: 'bg-[#059669]',
      hoverBorder: 'hover:border-sky-300',
    };
  }
  return {
    stripe: 'bg-[#059669]',
    avatar: 'from-emerald-500 to-teal-600',
    dot: 'bg-[#059669]',
    hoverBorder: 'hover:border-emerald-300',
  };
}

export default function AdminDashboard() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [structures, setStructures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('candidates');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [busyId, setBusyId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Long-press / History detail modal
  const holdTimerRef = useRef(null);
  const [holdingUserId, setHoldingUserId] = useState('');
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showTodayAvailability, setShowTodayAvailability] = useState(false);

  // Create / edit structure modal
  const [structureOpen, setStructureOpen] = useState(false);
  const [editingStructureId, setEditingStructureId] = useState(null);
  const [dragRoundIdx, setDragRoundIdx] = useState(null);
  const [dragOverRoundIdx, setDragOverRoundIdx] = useState(null);
  const [newStructure, setNewStructure] = useState({
    name: '',
    description: '',
    rounds: [
      { code: 'TECH_1', name: 'Technical Round 1', type: 'TECH', order: 1 },
      { code: 'GENERAL_HR', name: 'General HR Round', type: 'HR', order: 2 },
    ],
  });

  // Create user modal
  const [createOpen, setCreateOpen] = useState(false);
  const [showTempPassword, setShowTempPassword] = useState(true);
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    role: 'HR',
    status: 'DISABLED',
  });

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState(null);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4500);
  };

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [usersData, logsData, structuresData] = await Promise.all([
        apiRequest('/admin/users'),
        apiRequest('/admin/audit-logs?limit=60'),
        apiRequest('/structures'),
      ]);
      setUsers(usersData);
      setAuditLogs(logsData);
      setStructures(structuresData);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/admin/users', { method: 'POST', body: newUser });
      setCreateOpen(false);
      const isStaffOnboarding = ['HR', 'INTERVIEWER'].includes(newUser.role);
      setNewUser({ name: '', email: '', password: '', phone: '', role: 'HR', status: 'DISABLED' });
      notify(
        isStaffOnboarding
          ? 'User created as DISABLED until they change their temporary password and complete their profile.'
          : 'User created successfully.'
      );
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRoleChange = async (userId, role) => {
    setError('');
    setBusyId(userId);
    try {
      await apiRequest(`/admin/users/${userId}`, { method: 'PATCH', body: { role } });
      notify(`Updated role to ${role}.`);
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const handleToggleStatus = async (user) => {
    setError('');
    const nextStatus = user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';

    if (
      nextStatus === 'ACTIVE' &&
      user.profileComplete === false &&
      Array.isArray(user.missingProfileSteps) &&
      user.missingProfileSteps.length > 0
    ) {
      const msg = `${user.name} has not completed their profile yet (pending: ${user.missingProfileSteps.join(
        ', '
      )}). They will activate automatically once completed.`;
      setError(msg);
      notify(msg);
      return;
    }

    setBusyId(user.id);
    try {
      await apiRequest(`/admin/users/${user.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      notify(`${user.email} is now ${nextStatus}.`);
      loadData();
    } catch (err) {
      setError(err.message);
      notify(err.message);
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setError('');
    setBusyId(deleteTarget.id);
    try {
      await apiRequest(`/admin/users/${deleteTarget.id}`, { method: 'DELETE' });
      notify(`Removed ${deleteTarget.email}.`);
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const openNewStructureModal = () => {
    setEditingStructureId(null);
    setNewStructure({
      name: '',
      description: '',
      rounds: [
        { code: 'TECH_1', name: 'Technical Round 1', type: 'TECH', order: 1 },
        { code: 'GENERAL_HR', name: 'General HR Round', type: 'HR', order: 2 },
      ],
    });
    setStructureOpen(true);
  };

  const openEditStructureModal = (structure) => {
    setEditingStructureId(structure._id);
    setNewStructure({
      name: structure.name || '',
      description: structure.description || '',
      rounds: [...(structure.rounds || [])]
        .sort((a, b) => a.order - b.order)
        .map((r, i) => ({ code: r.code, name: r.name, type: r.type, order: i + 1 })),
    });
    setStructureOpen(true);
  };

  const handleSaveStructure = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        ...newStructure,
        rounds: newStructure.rounds.map((r, i) => ({ ...r, order: i + 1 })),
      };
      if (editingStructureId) {
        await apiRequest(`/structures/${editingStructureId}`, {
          method: 'PATCH',
          body: payload,
        });
        notify('Interview structure updated.');
      } else {
        await apiRequest('/structures', {
          method: 'POST',
          body: payload,
        });
        notify('Interview structure draft created.');
      }
      setStructureOpen(false);
      setEditingStructureId(null);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleActivateStructure = async (structureId) => {
    setError('');
    setBusyId(structureId);
    try {
      await apiRequest(`/structures/${structureId}/activate`, { method: 'POST' });
      notify('Interview structure activated. All other structures have been deactivated.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const handleDeactivateStructure = async (structureId) => {
    setError('');
    setBusyId(structureId);
    try {
      await apiRequest(`/structures/${structureId}/deactivate`, { method: 'POST' });
      notify('Interview structure deactivated. Scheduling is paused until one is active.');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const addDraftRound = () => {
    setNewStructure((prev) => ({
      ...prev,
      rounds: [
        ...prev.rounds,
        {
          code: `ROUND_${prev.rounds.length + 1}`,
          name: `Round ${prev.rounds.length + 1}`,
          type: 'TECH',
          order: prev.rounds.length + 1,
        },
      ],
    }));
  };

  const removeDraftRound = (idx) => {
    setNewStructure((prev) => ({
      ...prev,
      rounds: prev.rounds.filter((_, i) => i !== idx),
    }));
  };

  const handleRoundDrop = (targetIdx) => {
    if (dragRoundIdx === null || dragRoundIdx === targetIdx) {
      setDragRoundIdx(null);
      setDragOverRoundIdx(null);
      return;
    }

    setNewStructure((prev) => {
      const next = [...prev.rounds];
      const [moved] = next.splice(dragRoundIdx, 1);
      next.splice(targetIdx, 0, moved);
      return {
        ...prev,
        rounds: next.map((r, i) => ({ ...r, order: i + 1 })),
      };
    });

    setDragRoundIdx(null);
    setDragOverRoundIdx(null);
  };

  const openUserDetails = async (userId) => {
    setShowTodayAvailability(false);
    setDetailLoading(true);
    setDetailData({ loading: true });
    try {
      const data = await apiRequest(`/admin/users/${userId}/details`);
      setDetailData(data);
    } catch (err) {
      setDetailData(null);
      setError(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const startHoldUser = (e, user) => {
    if (e.target.closest('button, select, input, a')) return;
    cancelHoldUser();
    setHoldingUserId(user.id);
    holdTimerRef.current = setTimeout(() => {
      setHoldingUserId('');
      openUserDetails(user.id);
    }, 450);
  };

  const cancelHoldUser = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldingUserId('');
  };

  useEffect(() => () => cancelHoldUser(), []);

  const candidatesList = users.filter((u) => u.role === 'CANDIDATE');
  const interviewersList = users.filter((u) => u.role === 'INTERVIEWER');
  const staffList = users.filter((u) => u.role === 'HR' || u.role === 'ADMIN');

  const isUserTab = ['candidates', 'interviewers', 'staff'].includes(activeTab);
  const tabUsers =
    activeTab === 'candidates'
      ? candidatesList
      : activeTab === 'interviewers'
      ? interviewersList
      : staffList;

  const filteredUsers = tabUsers.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'ALL' || u.status === statusFilter;
    return matchesQuery && matchesStatus;
  });

  const duplicatesCount = users.filter((u) => u.isDuplicateFlag).length;
  const activeAdminsCount = users.filter((u) => u.role === 'ADMIN' && u.status === 'ACTIVE').length;

  return (
    <Layout
      title="Admin Console"
      subtitle="Manage user accounts, role permissions, account status, duplicate flags, and audit logs."
      actions={
        <>
          <button type="button" onClick={loadData} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
            <UserPlus className="h-4 w-4" />
            Add User
          </button>
        </>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-[#DC2626]">
          {error}
        </div>
      )}
      {toast && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-[#059669]">
          <CheckCircle2 className="h-4 w-4" />
          {toast}
        </div>
      )}

      {/* KPI Strip */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Users</p>
          <p className="mt-1 text-3xl font-extrabold text-slate-900">{users.length}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Other Admins</p>
          <p className="mt-1 text-3xl font-extrabold text-[#4F46E5]">{activeAdminsCount}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Duplicate Flags</p>
          <p className="mt-1 text-3xl font-extrabold text-[#D97706]">{duplicatesCount}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Audit Events</p>
          <p className="mt-1 text-3xl font-extrabold text-[#059669]">{auditLogs.length}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-5 flex flex-wrap gap-2 border-b border-[#E5E7EB] pb-3">
        {[
          { key: 'candidates', label: `Candidates (${candidatesList.length})` },
          { key: 'interviewers', label: `Interviewers (${interviewersList.length})` },
          { key: 'staff', label: `HR & Admins (${staffList.length})` },
        ].map((tab) => (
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
            <ShieldCheck className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setActiveTab('structures')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
            activeTab === 'structures'
              ? 'bg-[#4F46E5] text-white'
              : 'border border-[#E5E7EB] bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <GitBranch className="h-4 w-4" />
          Interview Structures ({structures.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('logs')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
            activeTab === 'logs'
              ? 'bg-[#4F46E5] text-white'
              : 'border border-[#E5E7EB] bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <FileText className="h-4 w-4" />
          Audit Logs ({auditLogs.length})
        </button>
      </div>

      {loading ? (
        <div className="card p-10 text-center text-sm text-slate-500">Loading admin data...</div>
      ) : isUserTab ? (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className="input-field !pl-9"
                placeholder="Search by name or email... (Tip: Long-press any card for full history)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              className="input-field sm:w-44"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="DISABLED">DISABLED</option>
            </select>
          </div>

          {filteredUsers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E5E7EB] bg-slate-50/50 p-10 text-center text-sm text-slate-500">
              No users match your search or filter.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredUsers.map((user, idx) => {
                const isSelf = user.id === currentUser?.id;
                const isBusy = busyId === user.id;
                const visual = getUserCardVisual(user);

                return (
                  <article
                    key={user.id}
                    onPointerDown={(e) => startHoldUser(e, user)}
                    onPointerUp={cancelHoldUser}
                    onPointerLeave={cancelHoldUser}
                    onPointerCancel={cancelHoldUser}
                    style={{ animationDelay: `${idx * 45}ms` }}
                    title="Long-press to inspect full history, queue, and feedback"
                    className={`animate-card-in group select-none overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg ${visual.hoverBorder} ${
                      holdingUserId === user.id ? 'scale-[0.98] ring-2 ring-[#4F46E5]/40' : ''
                    } ${user.status === 'DISABLED' ? 'opacity-85' : ''}`}
                  >
                    <div className={`h-1 w-full ${visual.stripe}`} />
                    <div className="p-5">
                      {/* Header with Avatar + Name + Email */}
                      <div className="flex items-start gap-3.5">
                        <div className="relative shrink-0">
                          <div
                            className={`flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br ${visual.avatar} text-sm font-extrabold text-white shadow-sm transition-transform duration-200 group-hover:scale-105`}
                          >
                            {String(user.name || 'U').slice(0, 1).toUpperCase()}
                          </div>
                          <span
                            title={user.status}
                            className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white ${visual.dot}`}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-[15px] font-bold text-slate-900">
                              {user.name}
                            </p>
                            {isSelf && (
                              <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-[#4F46E5] ring-1 ring-indigo-200">
                                You
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-slate-500">{user.email}</p>

                          {/* Only show meaningful status/warning badges (no clutter) */}
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <StatusBadge value={user.status} />
                            {user.candidateSummary && (
                              <>
                                <StatusBadge value={user.candidateSummary.currentRound} />
                                <StatusBadge value={user.candidateSummary.status} />
                              </>
                            )}
                            {user.interviewerSummary && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${
                                  user.interviewerSummary.emergencyMode
                                    ? 'bg-rose-50 text-[#DC2626] ring-rose-200'
                                    : user.interviewerSummary.unavailableForDay
                                    ? 'bg-rose-50 text-[#DC2626] ring-rose-200'
                                    : user.profileComplete === false
                                    ? 'bg-amber-50 text-[#D97706] ring-amber-200'
                                    : user.interviewerSummary.isCurrentlyFree
                                    ? 'bg-emerald-50 text-[#059669] ring-emerald-200'
                                    : 'bg-indigo-50 text-[#4F46E5] ring-indigo-200'
                                }`}
                              >
                                {user.interviewerSummary.emergencyMode
                                  ? 'EMERGENCY'
                                  : user.interviewerSummary.unavailableForDay
                                  ? 'UNAVAILABLE TODAY'
                                  : user.profileComplete === false
                                  ? 'PROFILE INCOMPLETE'
                                  : user.interviewerSummary.isCurrentlyFree
                                  ? 'FREE'
                                  : 'IN ROUND'}
                              </span>
                            )}
                            {user.mustChangePassword && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-[#D97706] ring-1 ring-amber-200">
                                <Lock className="h-2.5 w-2.5" />
                                Temp Password
                              </span>
                            )}
                            {user.isDuplicateFlag && (
                              <span
                                className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-[#D97706] ring-1 ring-amber-200"
                                title={(user.duplicateReasons || []).join('; ')}
                              >
                                <AlertTriangle className="h-2.5 w-2.5" />
                                Duplicate
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Footer: Inline role selector + refined action pills */}
                      <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                        <select
                          aria-label={`Role for ${user.email}`}
                          disabled={isSelf || isBusy}
                          value={user.role}
                          onChange={(e) => handleRoleChange(user.id, e.target.value)}
                          className="rounded-lg border border-[#E5E7EB] bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/15 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {ROLE_OPTIONS.map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openUserDetails(user.id)}
                            title="View full history & feedback"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-slate-50 px-2 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-indigo-50 hover:text-[#4F46E5]"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            History
                          </button>
                          {(() => {
                            const isIncomplete =
                              user.status !== 'ACTIVE' && user.profileComplete === false;
                            const missingText = Array.isArray(user.missingProfileSteps)
                              ? user.missingProfileSteps.join(', ')
                              : '';
                            return (
                              <button
                                type="button"
                                disabled={isSelf || isBusy || isIncomplete}
                                title={
                                  isIncomplete
                                    ? `Profile incomplete (pending: ${missingText})`
                                    : undefined
                                }
                                onClick={() => handleToggleStatus(user)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95 disabled:cursor-not-allowed ${
                                  isIncomplete
                                    ? 'border-slate-200 bg-slate-100 text-slate-400'
                                    : user.status === 'ACTIVE'
                                    ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 disabled:opacity-40'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-40'
                                }`}
                              >
                                {user.status === 'ACTIVE' ? (
                                  <>
                                    <Ban className="h-3.5 w-3.5" />
                                    Disable
                                  </>
                                ) : (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    Enable
                                  </>
                                )}
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            disabled={isSelf || isBusy}
                            onClick={() => setDeleteTarget(user)}
                            title="Delete user"
                            className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 transition-all duration-150 hover:bg-[#DC2626] hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : activeTab === 'structures' ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={openNewStructureModal} className="btn-primary">
              <Plus className="h-4 w-4" />
              New Structure Draft
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {structures.map((structure, idx) => (
              <article
                key={structure._id}
                style={{ animationDelay: `${idx * 50}ms` }}
                className={`animate-card-in overflow-hidden rounded-2xl border bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                  structure.isActive
                    ? 'border-emerald-300 ring-1 ring-emerald-200'
                    : 'border-[#E5E7EB] opacity-80'
                }`}
              >
                <div
                  className={`h-1 w-full ${
                    structure.isActive ? 'bg-[#059669]' : 'bg-slate-300'
                  }`}
                />
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{structure.name}</h3>
                      {structure.description && (
                        <p className="mt-0.5 text-xs text-slate-500">{structure.description}</p>
                      )}
                    </div>
                    {structure.isActive ? (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-[#059669] ring-1 ring-emerald-200">
                        <span className="h-2 w-2 rounded-full bg-[#059669] animate-pulse" />
                        Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-500 ring-1 ring-slate-200">
                        Deactivated
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {[...(structure.rounds || [])]
                      .sort((a, b) => a.order - b.order)
                      .map((round, i) => (
                        <div
                          key={round.code}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-slate-50 px-3 py-1.5 text-xs"
                        >
                          <span className="font-bold text-slate-500">{i + 1}.</span>
                          <span className="font-semibold text-slate-900">{round.name}</span>
                          <StatusBadge value={round.type} />
                        </div>
                      ))}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5">
                    <span className="text-[11px] font-medium text-slate-500">
                      {structure.isActive
                        ? 'Followed for current drive scheduling'
                        : 'Inactive — not used for scheduling'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === structure._id}
                        onClick={() => openEditStructureModal(structure)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                      {structure.isActive ? (
                        <button
                          type="button"
                          disabled={busyId === structure._id}
                          onClick={() => handleDeactivateStructure(structure._id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-100 disabled:opacity-50"
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === structure._id}
                          onClick={() => handleActivateStructure(structure._id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-[#059669] hover:text-white disabled:opacity-50"
                        >
                          <Lock className="h-3 w-3" />
                          Set Active
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="divide-y divide-[#E5E7EB]">
            {auditLogs.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">No audit events recorded yet.</p>
            ) : (
              auditLogs.map((log) => (
                <div
                  key={log._id}
                  className="flex flex-col justify-between gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge value={log.round} />
                    <span className="font-mono text-[11px] font-semibold text-slate-500">
                      {log.eventType}
                    </span>
                    <span className="text-slate-800">{log.summary}</span>
                  </div>
                  <span className="whitespace-nowrap text-xs text-slate-500">
                    {log.actorName} ({log.actorRole}) • {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        title="Create New User"
        subtitle="Only administrators can create privileged accounts (ADMIN, HR, INTERVIEWER)."
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name</label>
            <input
              className="input-field"
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
            <input
              type="email"
              className="input-field"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              required
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">
                Temporary Password *
              </label>
              <button
                type="button"
                onClick={() => {
                  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
                  let pass = 'IS@';
                  for (let i = 0; i < 6; i += 1) {
                    pass += chars.charAt(Math.floor(Math.random() * chars.length));
                  }
                  setNewUser((prev) => ({ ...prev, password: pass }));
                  setShowTempPassword(true);
                }}
                className="text-[11px] font-semibold text-[#4F46E5] hover:underline"
              >
                Auto-generate
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type={showTempPassword ? 'text' : 'password'}
                minLength={6}
                className="input-field font-mono"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                placeholder="Enter temp password (min 6 chars)"
                required
              />
              <button
                type="button"
                onClick={() => setShowTempPassword((prev) => !prev)}
                className="btn-secondary !px-2.5"
                title={showTempPassword ? 'Hide password' : 'Show password'}
              >
                {showTempPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
              <button
                type="button"
                disabled={!newUser.password}
                onClick={() => {
                  const text = `Email: ${newUser.email}\nTemporary Password: ${newUser.password}`;
                  navigator.clipboard?.writeText(text);
                  notify('Copied email & temporary password to clipboard.');
                }}
                className="btn-secondary !px-2.5"
                title="Copy email & temporary password"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Share this temporary password with the user. They will be forced to set a new
              permanent password on their first login.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Role</label>
              <select
                className="input-field"
                value={newUser.role}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  setNewUser({
                    ...newUser,
                    role: nextRole,
                    status: ['HR', 'INTERVIEWER'].includes(nextRole) ? 'DISABLED' : 'ACTIVE',
                  });
                }}
              >
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Status</label>
              <select
                className="input-field"
                value={newUser.status}
                disabled={['HR', 'INTERVIEWER'].includes(newUser.role)}
                onChange={(e) => setNewUser({ ...newUser, status: e.target.value })}
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="DISABLED">DISABLED</option>
              </select>
              {['HR', 'INTERVIEWER'].includes(newUser.role) && (
                <p className="mt-1 text-[11px] font-medium text-amber-700">
                  Defaults to DISABLED until they change password
                  {newUser.role === 'INTERVIEWER' ? ' and mark availability for today.' : '.'}
                </p>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-success">
              Create User
            </button>
          </div>
        </form>
      </Modal>

      {/* Full User History & Details Modal (Long-Press or History button) */}
      <Modal
        open={Boolean(detailData)}
        title={detailData?.user ? `${detailData.user.name} (${detailData.user.role})` : 'Loading...'}
        subtitle={detailData?.user?.email || 'Fetching complete history and feedback...'}
        maxWidth="max-w-2xl"
        onClose={() => setDetailData(null)}
      >
        {detailLoading || detailData?.loading ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading full details...</div>
        ) : detailData?.user?.role === 'CANDIDATE' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-slate-50 p-3 text-xs">
              <StatusBadge value={detailData.profile?.status || 'UNKNOWN'} />
              <StatusBadge value={detailData.profile?.currentRound || 'TECH_1'} />
              <StatusBadge value={detailData.profile?.resultVisibility || 'HIDDEN'} />
              {detailData.profile?.assignedFloor && (
                <span className="font-semibold text-[#4F46E5]">
                  Floor {detailData.profile.assignedFloor}, Cabin {detailData.profile.assignedCabin}
                </span>
              )}
            </div>

            {detailData.profile?.primaryTechStack?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {detailData.profile.primaryTechStack.map((s) => (
                  <span key={s} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {s}
                  </span>
                ))}
              </div>
            )}

            {detailData.queuedFor?.length > 0 && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                  Queued For
                </p>
                {detailData.queuedFor.map((q) => (
                  <p key={q._id} className="mt-1 text-xs font-semibold text-slate-800">
                    #{q.roomQueuePosition} with {q.interviewerId?.fullName} ({q.round})
                  </p>
                ))}
              </div>
            )}

            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                All Interviews &amp; Feedback ({detailData.interviews?.length || 0})
              </h4>
              {(detailData.interviews || []).length === 0 ? (
                <p className="text-xs text-slate-400">No interviews recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {detailData.interviews.map((iv) => (
                    <div key={iv._id} className="rounded-xl border border-[#E5E7EB] bg-slate-50/50 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <StatusBadge value={iv.round} />
                          <StatusBadge value={iv.feedback?.verdict || iv.status} />
                        </div>
                        <span className="text-slate-500">
                          {iv.interviewerId?.fullName || 'Panel'} • F{iv.floor}-{iv.cabin}
                        </span>
                      </div>
                      {iv.feedback && (
                        <div className="mt-2 space-y-1 text-slate-700">
                          <p className="font-semibold">
                            Tech {iv.feedback.technicalScore}/5 • Comm {iv.feedback.communicationScore}/5 • PS {iv.feedback.problemSolvingScore}/5
                          </p>
                          <p>{iv.feedback.comments}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : detailData?.user?.role === 'INTERVIEWER' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-slate-50 p-3 text-xs">
              {(() => {
                const p = detailData.profile;
                const hasLocation = p?.floor !== null && p?.floor !== undefined && Boolean(String(p?.cabin || '').trim());
                const rounds = p?.eligibleRounds || [];
                const profileIncomplete =
                  detailData.user?.mustChangePassword || !hasLocation || rounds.length === 0;
                return (
                  <>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        p?.emergencyMode || p?.unavailableForDay
                          ? 'bg-rose-100 text-[#DC2626]'
                          : profileIncomplete
                          ? 'bg-amber-100 text-[#D97706]'
                          : p?.isCurrentlyFree
                          ? 'bg-emerald-100 text-[#059669]'
                          : 'bg-indigo-100 text-[#4F46E5]'
                      }`}
                    >
                      {p?.emergencyMode
                        ? 'EMERGENCY'
                        : p?.unavailableForDay
                        ? 'UNAVAILABLE TODAY'
                        : profileIncomplete
                        ? 'PROFILE INCOMPLETE'
                        : p?.isCurrentlyFree
                        ? 'AVAILABLE NOW'
                        : 'BUSY / IN ROUND'}
                    </span>
                    <span className="font-medium text-slate-700">
                      {hasLocation ? `Floor ${p.floor}, Cabin ${p.cabin}` : 'Location not set yet'}
                    </span>
                    {rounds.length > 0 ? (
                      rounds.map((r) => <StatusBadge key={r} value={r} />)
                    ) : (
                      <span className="text-slate-400">No eligible rounds selected yet</span>
                    )}
                  </>
                );
              })()}
              <button
                type="button"
                onClick={() => setShowTodayAvailability((prev) => !prev)}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4F46E5] shadow-sm transition hover:bg-indigo-50"
              >
                <Clock className="h-3.5 w-3.5" />
                {showTodayAvailability ? "Hide Today's Availability" : "View Today's Availability"}
              </button>
            </div>

            {showTodayAvailability && (
              <div className="animate-popup-in rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#059669]">
                    Today’s Availability ({new Date().toLocaleDateString()})
                  </p>
                  <span className="text-[10px] font-semibold text-slate-500">
                    {(detailData.slots || []).length} slot(s)
                  </span>
                </div>
                {(detailData.slots || []).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No availability slots added for today.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {detailData.slots.map((slot) => (
                      <div
                        key={slot._id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-100 bg-white px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-bold text-slate-900">{slot.label}</p>
                          <p className="text-[11px] text-slate-500">
                            {slot.startTime} – {slot.endTime}
                          </p>
                        </div>
                        <StatusBadge value={slot.status} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {detailData.queuedCandidates?.length > 0 && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                  Queued Candidates ({detailData.queuedCandidates.length})
                </p>
                {detailData.queuedCandidates.map((q) => (
                  <p key={q._id} className="mt-1 text-xs font-semibold text-slate-800">
                    #{q.roomQueuePosition} {q.candidateId?.fullName} ({q.round}) • {q.matchScore}% match
                  </p>
                ))}
              </div>
            )}

            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                Completed Interviews &amp; Feedback Given ({detailData.conductedInterviews?.length || 0})
              </h4>
              {(detailData.conductedInterviews || []).length === 0 ? (
                <p className="text-xs text-slate-400">No completed interviews yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {detailData.conductedInterviews.map((iv) => (
                    <div key={iv._id} className="rounded-xl border border-[#E5E7EB] bg-slate-50/50 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{iv.candidateId?.fullName}</span>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge value={iv.round} />
                          <StatusBadge value={iv.feedback?.verdict || iv.status} />
                        </div>
                      </div>
                      {iv.feedback && (
                        <p className="mt-1.5 text-slate-700">{iv.feedback.comments}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Actions Performed ({detailData?.auditLogs?.length || 0})
            </h4>
            {(detailData?.auditLogs || []).length === 0 ? (
              <p className="text-xs text-slate-400">No audit actions logged yet.</p>
            ) : (
              detailData.auditLogs.map((log) => (
                <div key={log._id} className="rounded-xl border border-[#E5E7EB] bg-slate-50/60 p-2.5 text-xs">
                  <p className="font-semibold text-slate-800">{log.summary}</p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {log.eventType} • {new Date(log.createdAt).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name || 'User'}?`}
        subtitle={`This permanently removes ${deleteTarget?.email} and any associated profile.`}
        onClose={() => setDeleteTarget(null)}
      >
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={() => setDeleteTarget(null)} className="btn-secondary">
            Cancel
          </button>
          <button type="button" onClick={handleConfirmDelete} className="btn-danger">
            Confirm Delete
          </button>
        </div>
      </Modal>

      {/* Create / Edit Interview Structure Modal */}
      <Modal
        open={structureOpen}
        title={editingStructureId ? 'Edit Interview Structure' : 'New Interview Structure'}
        subtitle="Define round order and type (TECH or HR). Drag rounds up or down to reorder."
        maxWidth="max-w-xl"
        onClose={() => {
          setStructureOpen(false);
          setEditingStructureId(null);
        }}
      >
        <form onSubmit={handleSaveStructure} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Structure Name</label>
            <input
              className="input-field"
              value={newStructure.name}
              onChange={(e) => setNewStructure({ ...newStructure, name: e.target.value })}
              placeholder="e.g., Campus Hiring Drive 2026"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Description</label>
            <input
              className="input-field"
              value={newStructure.description}
              onChange={(e) => setNewStructure({ ...newStructure, description: e.target.value })}
              placeholder="Optional description"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Ordered Rounds <span className="font-normal text-slate-400">(drag to reorder)</span>
              </label>
              <button type="button" onClick={addDraftRound} className="btn-secondary !px-2.5 !py-1 text-xs">
                <Plus className="h-3 w-3" />
                Add Round
              </button>
            </div>
            {newStructure.rounds.map((round, idx) => {
              const isDragging = dragRoundIdx === idx;
              const isDragOver = dragOverRoundIdx === idx && dragRoundIdx !== idx;
              return (
                <div
                  key={`${idx}-${round.code}`}
                  draggable
                  onDragStart={() => setDragRoundIdx(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverRoundIdx !== idx) setDragOverRoundIdx(idx);
                  }}
                  onDragLeave={() => {
                    if (dragOverRoundIdx === idx) setDragOverRoundIdx(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleRoundDrop(idx);
                  }}
                  onDragEnd={() => {
                    setDragRoundIdx(null);
                    setDragOverRoundIdx(null);
                  }}
                  className={`flex cursor-grab items-center gap-2 rounded-xl border p-2 transition-all duration-150 active:cursor-grabbing ${
                    isDragOver
                      ? 'scale-[1.01] border-dashed border-[#4F46E5] bg-indigo-50/70 ring-2 ring-[#4F46E5]/20'
                      : isDragging
                      ? 'border-[#4F46E5] bg-slate-50 opacity-60'
                      : 'border-[#E5E7EB] bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex shrink-0 items-center gap-1 text-slate-400" title="Drag to reorder">
                    <GripVertical className="h-4 w-4" />
                    <span className="w-5 text-center text-[11px] font-bold text-slate-500">
                      #{idx + 1}
                    </span>
                  </div>
                  <div className="grid flex-1 grid-cols-12 gap-2">
                    <input
                      className="input-field col-span-4 !py-1.5 text-xs"
                      placeholder="Code"
                      value={round.code}
                      onChange={(e) => {
                        const next = [...newStructure.rounds];
                        next[idx] = { ...next[idx], code: e.target.value };
                        setNewStructure({ ...newStructure, rounds: next });
                      }}
                      required
                    />
                    <input
                      className="input-field col-span-4 !py-1.5 text-xs"
                      placeholder="Round Name"
                      value={round.name}
                      onChange={(e) => {
                        const next = [...newStructure.rounds];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setNewStructure({ ...newStructure, rounds: next });
                      }}
                      required
                    />
                    <select
                      className="input-field col-span-4 !py-1.5 text-xs"
                      value={round.type}
                      onChange={(e) => {
                        const next = [...newStructure.rounds];
                        next[idx] = { ...next[idx], type: e.target.value };
                        setNewStructure({ ...newStructure, rounds: next });
                      }}
                    >
                      <option value="TECH">TECH</option>
                      <option value="HR">HR</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={newStructure.rounds.length <= 1}
                    onClick={() => removeDraftRound(idx)}
                    className="flex shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] p-1.5 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-[#DC2626] disabled:opacity-30"
                    title="Remove round"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setStructureOpen(false);
                setEditingStructureId(null);
              }}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {editingStructureId ? 'Save Changes' : 'Save Draft Structure'}
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}

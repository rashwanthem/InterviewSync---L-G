import { useEffect, useState, useCallback } from 'react';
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
  const [activeTab, setActiveTab] = useState('users');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [busyId, setBusyId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Create structure modal
  const [structureOpen, setStructureOpen] = useState(false);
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
    status: 'ACTIVE',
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
      setNewUser({ name: '', email: '', password: '', phone: '', role: 'HR', status: 'ACTIVE' });
      notify('User created successfully.');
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
    setBusyId(user.id);
    const nextStatus = user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    try {
      await apiRequest(`/admin/users/${user.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      notify(`${user.email} is now ${nextStatus}.`);
      loadData();
    } catch (err) {
      setError(err.message);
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

  const handleCreateStructure = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/structures', {
        method: 'POST',
        body: {
          ...newStructure,
          rounds: newStructure.rounds.map((r, i) => ({ ...r, order: i + 1 })),
        },
      });
      setStructureOpen(false);
      notify('Interview structure draft created.');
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
      notify('Interview structure activated and locked for drive scheduling.');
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

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
    const matchesStatus = statusFilter === 'ALL' || u.status === statusFilter;
    return matchesQuery && matchesRole && matchesStatus;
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
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Active Admins</p>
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
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
            activeTab === 'users'
              ? 'bg-[#4F46E5] text-white'
              : 'border border-[#E5E7EB] bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          Users & Roles ({users.length})
        </button>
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
      ) : activeTab === 'users' ? (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className="input-field !pl-9"
                placeholder="Search by name or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              className="input-field sm:w-44"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="ALL">All Roles</option>
              {ROLE_OPTIONS.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
            <select
              className="input-field sm:w-40"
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
                    style={{ animationDelay: `${idx * 45}ms` }}
                    className={`animate-card-in group overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg ${visual.hoverBorder} ${
                      user.status === 'DISABLED' ? 'opacity-85' : ''
                    }`}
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
                            disabled={isSelf || isBusy}
                            onClick={() => handleToggleStatus(user)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${
                              user.status === 'ACTIVE'
                                ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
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
            <button type="button" onClick={() => setStructureOpen(true)} className="btn-primary">
              <Plus className="h-4 w-4" />
              New Structure Draft
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {structures.map((structure) => (
              <div key={structure._id} className="card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{structure.name}</h3>
                    {structure.description && (
                      <p className="mt-0.5 text-xs text-slate-500">{structure.description}</p>
                    )}
                  </div>
                  {structure.isActive ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-[#059669] ring-1 ring-emerald-200">
                      <Lock className="h-3 w-3" />
                      Active
                    </span>
                  ) : (
                    <StatusBadge value="HIDDEN" />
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

                {!structure.isActive && (
                  <button
                    type="button"
                    disabled={busyId === structure._id}
                    onClick={() => handleActivateStructure(structure._id)}
                    className="btn-success mt-4 w-full !py-2 text-xs"
                  >
                    Activate & Lock Structure
                  </button>
                )}
              </div>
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
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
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
                onChange={(e) => setNewUser({ ...newUser, status: e.target.value })}
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="DISABLED">DISABLED</option>
              </select>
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

      {/* Create Interview Structure Modal */}
      <Modal
        open={structureOpen}
        title="New Interview Structure"
        subtitle="Define round order and type (TECH or HR). Activate to lock for drive scheduling."
        maxWidth="max-w-xl"
        onClose={() => setStructureOpen(false)}
      >
        <form onSubmit={handleCreateStructure} className="space-y-4">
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
              <label className="text-xs font-semibold text-slate-700">Ordered Rounds</label>
              <button type="button" onClick={addDraftRound} className="btn-secondary !px-2.5 !py-1 text-xs">
                <Plus className="h-3 w-3" />
                Add Round
              </button>
            </div>
            {newStructure.rounds.map((round, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2">
                <input
                  className="input-field col-span-4"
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
                  className="input-field col-span-4"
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
                  className="input-field col-span-3"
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
                <button
                  type="button"
                  disabled={newStructure.rounds.length <= 1}
                  onClick={() => removeDraftRound(idx)}
                  className="col-span-1 flex items-center justify-center rounded-xl border border-[#E5E7EB] text-slate-500 hover:bg-rose-50 hover:text-[#DC2626] disabled:opacity-30"
                  title="Remove round"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setStructureOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Save Draft Structure
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
}

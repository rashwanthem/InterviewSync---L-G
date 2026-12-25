const STATUS_STYLES = {
  WAITING: 'bg-amber-50 text-amber-700 ring-amber-200',
  IN_ROUND: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  IN_PROGRESS: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  SCHEDULED: 'bg-sky-50 text-sky-700 ring-sky-200',
  PASSED_ROUND: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  SELECTED: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  PASS: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  SELECT: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  ON_HOLD: 'bg-purple-50 text-purple-700 ring-purple-200',
  HOLD: 'bg-purple-50 text-purple-700 ring-purple-200',
  DELAYED: 'bg-orange-50 text-orange-700 ring-orange-200',
  NO_SHOW: 'bg-rose-50 text-rose-700 ring-rose-200',
  REJECTED: 'bg-rose-100 text-rose-800 ring-rose-300',
  REJECT: 'bg-rose-50 text-rose-700 ring-rose-200',
  AVAILABLE: 'bg-emerald-50 text-[#059669] ring-emerald-200',
  OCCUPIED: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  MAINTENANCE: 'bg-slate-200 text-slate-700 ring-slate-300',
  LOCKED_AVAILABLE: 'bg-rose-50 text-[#DC2626] ring-rose-200',
  BOOKED: 'bg-rose-50 text-[#DC2626] ring-rose-200',
  UNLOCKED: 'bg-emerald-50 text-[#059669] ring-emerald-200',
  CANCELLED: 'bg-rose-50 text-rose-700 ring-rose-200',
  CANCELLED_EMERGENCY: 'bg-rose-50 text-rose-700 ring-rose-200',
  COMPLETED: 'bg-slate-100 text-slate-700 ring-slate-200',
  TECH_1: 'bg-blue-50 text-blue-700 ring-blue-200',
  TECH_2: 'bg-violet-50 text-violet-700 ring-violet-200',
  GENERAL_HR: 'bg-teal-50 text-teal-700 ring-teal-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  DISABLED: 'bg-rose-50 text-rose-700 ring-rose-200',
  ADMIN: 'bg-slate-900 text-white ring-slate-900',
  HR: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  INTERVIEWER: 'bg-sky-50 text-sky-700 ring-sky-200',
  CANDIDATE: 'bg-amber-50 text-amber-700 ring-amber-200',
  PENDING_HR_RELEASE: 'bg-slate-100 text-slate-600 ring-slate-300',
  RELEASED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  HIDDEN: 'bg-slate-100 text-slate-600 ring-slate-200',
  TECH: 'bg-blue-50 text-blue-700 ring-blue-200',
  PENDING_INTERVIEWER_ACCEPTANCE: 'bg-amber-50 text-[#D97706] ring-amber-200',
  ACCEPTED: 'bg-emerald-50 text-[#059669] ring-emerald-200',
  PANEL_CONFERENCE: 'bg-violet-50 text-violet-700 ring-violet-200',
  CONFERENCE_ROOM: 'bg-violet-50 text-violet-700 ring-violet-200',
  CABIN: 'bg-slate-100 text-slate-600 ring-slate-200',
};

const LABEL_OVERRIDES = {
  UNLOCKED: 'AVAILABLE',
  LOCKED_AVAILABLE: 'UNAVAILABLE',
};

export default function StatusBadge({ value, className = '' }) {
  const style = STATUS_STYLES[value] || 'bg-slate-100 text-slate-700 ring-slate-200';
  const label = LABEL_OVERRIDES[value] || String(value || 'UNKNOWN').replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${style} ${className}`}
    >
      {label}
    </span>
  );
}

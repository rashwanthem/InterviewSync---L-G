import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Layers, RefreshCw, MapPin, Clock, ArrowLeft, Radio } from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import { apiRequest } from '../api/client';

function getRoomVisual(status) {
  if (status === 'OCCUPIED') {
    return {
      border: 'border-indigo-300 bg-indigo-50/40',
      stripe: 'bg-[#4F46E5]',
      dot: 'bg-[#4F46E5] animate-pulse',
    };
  }
  if (status === 'MAINTENANCE') {
    return {
      border: 'border-rose-200 bg-rose-50/35',
      stripe: 'bg-[#DC2626]',
      dot: 'bg-[#DC2626]',
    };
  }
  return {
    border: 'border-emerald-300 bg-emerald-50/30',
    stripe: 'bg-[#059669]',
    dot: 'bg-[#059669]',
  };
}

export default function LobbyDisplayPage() {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [clock, setClock] = useState(new Date());

  const loadLobby = useCallback(async () => {
    try {
      const data = await apiRequest('/lobby');
      setSnapshot(data);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    loadLobby();
    const clockTimer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(clockTimer);
  }, [loadLobby]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const poll = setInterval(loadLobby, 10000);
    return () => clearInterval(poll);
  }, [autoRefresh, loadLobby]);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#4F46E5] text-white shadow-sm">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                InterviewSync Live Lobby
              </h1>
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#059669]">
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                Live Floor & Cabin Routing Board (Staff View)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg border border-[#E5E7EB] bg-slate-50 px-3 py-1.5 font-mono text-xs font-semibold text-slate-700">
              {clock.toLocaleTimeString()}
            </span>
            <button
              type="button"
              onClick={() => setAutoRefresh((prev) => !prev)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                autoRefresh
                  ? 'border border-emerald-200 bg-emerald-50 text-[#059669]'
                  : 'border border-[#E5E7EB] bg-white text-slate-600'
              }`}
            >
              Auto-refresh: {autoRefresh ? 'ON (10s)' : 'PAUSED'}
            </button>
            <button
              type="button"
              onClick={loadLobby}
              className="btn-secondary !px-3 !py-1.5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <Link to="/" className="btn-secondary !px-3 !py-1.5 text-xs">
              <ArrowLeft className="h-3.5 w-3.5" />
              Portal
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-[#DC2626]">
            {error}
          </div>
        )}

        {/* Color legend */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-slate-50/70 px-4 py-2.5 text-xs font-semibold text-slate-600">
          <span>Cabin Status Legend</span>
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#059669]" />
              Available ({snapshot?.roomStats.available ?? 0})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#4F46E5] animate-pulse" />
              Occupied ({snapshot?.roomStats.occupied ?? 0})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
              Maintenance ({snapshot?.roomStats.maintenance ?? 0})
            </span>
          </div>
        </div>

        {/* KPI strip */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Active Rounds', value: snapshot?.stats.activeRounds ?? '—', color: 'text-[#4F46E5]' },
            { label: 'Waiting Queue', value: snapshot?.stats.waitingCount ?? '—', color: 'text-[#D97706]' },
            { label: 'Rooms Open', value: snapshot?.roomStats.available ?? '—', color: 'text-[#059669]' },
            { label: 'Maintenance', value: snapshot?.roomStats.maintenance ?? '—', color: 'text-[#DC2626]' },
            { label: 'Delayed', value: snapshot?.stats.delayedCount ?? '—', color: 'text-[#D97706]' },
            { label: 'Selected', value: snapshot?.stats.selectedCount ?? '—', color: 'text-emerald-700' },
          ].map((stat, idx) => (
            <div
              key={stat.label}
              style={{ animationDelay: `${idx * 40}ms` }}
              className="card animate-card-in p-4"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {stat.label}
              </p>
              <p className={`mt-1 text-2xl font-extrabold ${stat.color}`}>{stat.value}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Active Rooms & Routing Containers */}
          <section className="lg:col-span-2">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Active Cabins & Current Routing
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {(snapshot?.rooms || []).map((room, idx) => {
                const visual = getRoomVisual(room.status);
                return (
                  <article
                    key={room.id}
                    style={{ animationDelay: `${idx * 50}ms` }}
                    className={`animate-card-in card-interactive overflow-hidden rounded-2xl border-2 shadow-sm ${visual.border}`}
                  >
                    <div className={`h-1.5 w-full ${visual.stripe}`} />
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-base font-bold text-slate-900">{room.name}</p>
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
                            <MapPin className="h-3.5 w-3.5" />
                            Floor {room.floor}, Cabin {room.cabin}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`h-2 w-2 rounded-full ${visual.dot}`} />
                          <StatusBadge value={room.status} />
                        </span>
                      </div>

                      {room.status === 'OCCUPIED' ? (
                        <div className="mt-3 rounded-xl border border-indigo-200 bg-white p-3">
                          <p className="text-sm font-bold text-slate-900">
                            {room.currentCandidate}
                          </p>
                          <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
                            <span>Panel: {room.currentInterviewer}</span>
                            <StatusBadge value={room.currentRound} />
                          </div>
                        </div>
                      ) : room.status === 'MAINTENANCE' ? (
                        <div className="mt-3 rounded-xl border border-rose-200 bg-white p-3 text-xs text-[#DC2626]">
                          {room.maintenanceReason || 'Unavailable for allocation'}
                        </div>
                      ) : (
                        <div className="mt-3 rounded-xl border border-emerald-200 bg-white p-3 text-xs font-semibold text-[#059669]">
                          Ready for next allocation
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Next-Up Queue Cards */}
          <section>
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Next Up in Queue
            </h2>
            <div className="space-y-2.5">
              {(snapshot?.nextUpQueue || []).length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#E5E7EB] bg-slate-50/50 p-6 text-center text-sm text-slate-500">
                  Queue is currently empty.
                </div>
              ) : (
                snapshot.nextUpQueue.map((item, idx) => (
                  <div
                    key={item.id}
                    style={{ animationDelay: `${idx * 45}ms` }}
                    className="card animate-card-in card-interactive flex items-center gap-3 p-3.5"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-sm font-extrabold text-[#D97706]">
                      #{item.queuePosition}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900">{item.fullName}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <StatusBadge value={item.currentRound} />
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {item.waitingMinutes}m wait
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

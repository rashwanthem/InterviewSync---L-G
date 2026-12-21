import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Layers, RefreshCw, MapPin, Clock, ArrowLeft, Radio } from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import { apiRequest } from '../api/client';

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
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600">
              <Layers className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">InterviewSync Live Lobby</h1>
              <p className="flex items-center gap-1.5 text-xs text-emerald-400">
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                Live Floor & Cabin Routing Board
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono text-sm font-semibold text-slate-300">
              {clock.toLocaleTimeString()}
            </span>
            <button
              type="button"
              onClick={() => setAutoRefresh((prev) => !prev)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                autoRefresh
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 ring-1 ring-slate-700'
              }`}
            >
              Auto-refresh: {autoRefresh ? 'ON (10s)' : 'PAUSED'}
            </button>
            <button
              type="button"
              onClick={loadLobby}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Portal
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-6">
        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            {error}
          </div>
        )}

        {/* Stats strip */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Active Rounds', value: snapshot?.stats.activeRounds ?? '—', color: 'text-indigo-400' },
            { label: 'Waiting Queue', value: snapshot?.stats.waitingCount ?? '—', color: 'text-amber-400' },
            { label: 'Rooms Open', value: snapshot?.roomStats.available ?? '—', color: 'text-emerald-400' },
            { label: 'Maintenance', value: snapshot?.roomStats.maintenance ?? '—', color: 'text-slate-400' },
            { label: 'Delayed', value: snapshot?.stats.delayedCount ?? '—', color: 'text-orange-400' },
            { label: 'Selected', value: snapshot?.stats.selectedCount ?? '—', color: 'text-teal-400' },
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {stat.label}
              </p>
              <p className={`mt-1 text-2xl font-extrabold ${stat.color}`}>{stat.value}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Active Rooms & Routing */}
          <section className="lg:col-span-2">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-400">
              Active Cabins & Current Routing
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {(snapshot?.rooms || []).map((room) => (
                <div
                  key={room.id}
                  className={`rounded-2xl border p-4 transition ${
                    room.status === 'OCCUPIED'
                      ? 'border-indigo-500/40 bg-indigo-950/40'
                      : room.status === 'MAINTENANCE'
                      ? 'border-slate-700 bg-slate-900/50 opacity-75'
                      : 'border-emerald-500/30 bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-base font-bold text-white">{room.name}</p>
                      <p className="flex items-center gap-1 text-xs text-slate-400">
                        <MapPin className="h-3 w-3" />
                        Floor {room.floor}, Cabin {room.cabin}
                      </p>
                    </div>
                    <StatusBadge value={room.status} />
                  </div>

                  {room.status === 'OCCUPIED' ? (
                    <div className="mt-3 rounded-xl bg-slate-900/70 p-3">
                      <p className="text-sm font-semibold text-white">{room.currentCandidate}</p>
                      <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
                        <span>Panel: {room.currentInterviewer}</span>
                        <StatusBadge value={room.currentRound} />
                      </div>
                    </div>
                  ) : room.status === 'MAINTENANCE' ? (
                    <p className="mt-3 text-xs text-slate-400">
                      {room.maintenanceReason || 'Unavailable for allocation'}
                    </p>
                  ) : (
                    <p className="mt-3 text-xs font-medium text-emerald-400">
                      Ready for next allocation
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Next-Up Queue */}
          <section>
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-400">
              Next Up in Queue
            </h2>
            <div className="space-y-2.5">
              {(snapshot?.nextUpQueue || []).length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 p-6 text-center text-sm text-slate-500">
                  Queue is currently empty.
                </div>
              ) : (
                snapshot.nextUpQueue.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-3.5"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600/20 text-sm font-bold text-indigo-300">
                      #{item.queuePosition}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white">{item.fullName}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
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

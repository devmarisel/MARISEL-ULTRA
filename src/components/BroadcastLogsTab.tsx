import { useMemo, useState, type FormEvent } from 'react';
import { Megaphone, Search, Trash2 } from 'lucide-react';
import { formatLogTime } from '../lib/format';
import type { ActivityLogEntry, BotRuntimeState, LogCategory } from '../types';

interface BroadcastLogsTabProps {
  state: BotRuntimeState;
  logs: ActivityLogEntry[];
  onBroadcast: (
    message: string
  ) => Promise<{ total: number; sent: number; failed: number }>;
  onClearLogs: () => Promise<void>;
}

export function BroadcastLogsTab({
  state,
  logs,
  onBroadcast,
  onClearLogs,
}: BroadcastLogsTabProps) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<'all' | LogCategory>(
    'all'
  );
  const [search, setSearch] = useState('');

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        (entry.actor || '').toLowerCase().includes(q)
      );
    });
  }, [logs, categoryFilter, search]);

  const handleBroadcast = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResultMsg(null);
    if (!message.trim()) return;

    setSending(true);
    try {
      const res = await onBroadcast(message.trim());
      setResultMsg(
        `Broadcast completed: ${res.sent} delivered, ${res.failed} failed out of ${res.total} known chat(s).`
      );
      setMessage('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Broadcast dispatch failed.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Broadcast Composer */}
      <section className="bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Broadcast Dispatcher
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Send an announcement to all recorded active chats ({state.knownChatsCount} targets)
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400">
            Command equivalent: {state.config.prefix}broadcast
          </span>
        </div>

        <form onSubmit={handleBroadcast} className="space-y-3">
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            disabled={state.status !== 'connected' || sending}
            placeholder={
              state.status === 'connected'
                ? 'Type announcement to broadcast across active WhatsApp chats...'
                : 'Connect WhatsApp first to enable broadcasts...'
            }
            className="w-full bg-[#090D14] border border-white/[0.1] rounded-lg p-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
          />

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
              {errorMsg}
            </div>
          )}

          {resultMsg && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
              {resultMsg}
            </div>
          )}

          <div className="flex items-center justify-between gap-4">
            <p className="text-xs text-slate-500">
              Messages are throttled automatically (350ms interval) to protect
              account reputation.
            </p>
            <button
              type="submit"
              disabled={
                state.status !== 'connected' || sending || !message.trim()
              }
              className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Megaphone className="w-4 h-4" />
              <span>{sending ? 'Broadcasting...' : 'Send Broadcast'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Live Activity Log Stream */}
      <section className="bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-white">
              Live Activity Logs
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Real-time Socket.IO event stream · {filteredLogs.length} entries
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter log category"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'all' | LogCategory)
              }
              className="h-9 bg-[#090D14] border border-white/[0.09] rounded-lg px-3 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">All Categories</option>
              <option value="connection">Connection</option>
              <option value="command">Commands</option>
              <option value="viewonce">View-Once</option>
              <option value="ai">Gemini AI</option>
              <option value="security">Security</option>
              <option value="error">Errors</option>
              <option value="system">System</option>
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search logs..."
                className="h-9 w-48 bg-[#090D14] border border-white/[0.09] rounded-lg pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <button
              type="button"
              onClick={() => void onClearLogs()}
              className="h-9 px-3 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-xs font-medium text-slate-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No log entries match the current filter.
          </div>
        ) : (
          <div className="rounded-lg bg-[#090D14] border border-white/[0.07] divide-y divide-white/[0.05] max-h-[440px] overflow-y-auto">
            {filteredLogs.map((entry) => {
              const levelClass =
                entry.level === 'error'
                  ? 'text-red-400'
                  : entry.level === 'warn'
                    ? 'text-amber-400'
                    : entry.level === 'success'
                      ? 'text-emerald-400'
                      : 'text-slate-400';

              return (
                <div
                  key={entry.id}
                  className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4 text-xs"
                >
                  <div className="min-w-0 flex items-baseline gap-2">
                    <span
                      className={`font-mono uppercase text-[11px] shrink-0 ${levelClass}`}
                    >
                      {entry.category}
                    </span>
                    <span className="text-slate-200 break-words">
                      {entry.message}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 shrink-0">
                    {formatLogTime(entry.timestamp)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Eye,
  Image as ImageIcon,
  Power,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  formatLogTime,
  formatPhoneDisplay,
  formatUptime,
  getStatusLabel,
} from '../lib/format';
import type {
  ActivityLogEntry,
  BotConfig,
  BotRuntimeState,
  DashboardTab,
} from '../types';

interface OverviewTabProps {
  state: BotRuntimeState;
  logs: ActivityLogEntry[];
  actionBusy: boolean;
  onConnect: () => Promise<void>;
  onDisconnect: (clearSession: boolean) => Promise<void>;
  onUpdateConfig: (patch: Partial<BotConfig>) => Promise<void>;
  onNavigate: (tab: DashboardTab) => void;
}

export function OverviewTab({
  state,
  logs,
  actionBusy,
  onConnect,
  onDisconnect,
  onUpdateConfig,
  onNavigate,
}: OverviewTabProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const isConnected = state.status === 'connected';
  const sessionUptime = isConnected
    ? formatUptime(state.connectedAt, nowMs)
    : '00:00:00';
  const serverUptime = formatUptime(state.serverStartedAt, nowMs);

  const statusTextColor =
    state.status === 'connected'
      ? 'text-emerald-400'
      : state.status === 'reconnecting' ||
          state.status === 'connecting' ||
          state.status === 'pairing_required'
        ? 'text-amber-400'
        : 'text-slate-400';

  const statusDotColor =
    state.status === 'connected'
      ? 'bg-emerald-400'
      : state.status === 'reconnecting' ||
          state.status === 'connecting' ||
          state.status === 'pairing_required'
        ? 'bg-amber-400'
        : 'bg-slate-500';

  return (
    <div className="space-y-6">
      {/* Primary Connection Overview */}
      <section className="bg-[#101622] border border-white/[0.07] rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${statusDotColor}`}
                aria-hidden="true"
              />
              <span className={`text-sm font-medium ${statusTextColor}`}>
                WhatsApp {getStatusLabel(state.status)}
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-slate-400 font-mono">
                Prefix {state.config.prefix}
              </span>
            </div>

            <h2 className="text-2xl font-semibold tracking-tight text-white">
              {isConnected
                ? `${state.botPushName || state.config.botName} (${formatPhoneDisplay(state.botPhone)})`
                : state.pairingCode
                  ? `Awaiting Device Link (${state.pairingCode})`
                  : state.hasSession
                    ? 'Saved Multi-Device Session Ready'
                    : 'No Linked WhatsApp Device'}
            </h2>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
              <span>
                Session Uptime{' '}
                <strong className="font-mono text-slate-200 font-medium">
                  {sessionUptime}
                </strong>
              </span>
              <span className="text-slate-700" aria-hidden="true">
                ·
              </span>
              <span>
                Server Uptime{' '}
                <strong className="font-mono text-slate-200 font-medium">
                  {serverUptime}
                </strong>
              </span>
              <span className="text-slate-700" aria-hidden="true">
                ·
              </span>
              <span>
                Owner{' '}
                <strong className="text-slate-200 font-medium">
                  {state.config.ownerName}
                  {state.config.ownerNumber
                    ? ` (+${state.config.ownerNumber})`
                    : ''}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {!isConnected && state.hasSession && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void onConnect()}
                className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reconnect Session</span>
              </button>
            )}

            {!isConnected && (
              <button
                type="button"
                onClick={() => onNavigate('pairing')}
                className="h-10 px-4 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-slate-100 text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Smartphone className="w-4 h-4 text-emerald-400" />
                <span>
                  {state.pairingCode ? 'View Pairing Code' : 'Pair Phone Number'}
                </span>
              </button>
            )}

            {isConnected && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void onDisconnect(false)}
                className="h-10 px-4 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-slate-200 text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Power className="w-4 h-4 text-amber-400" />
                <span>Pause Connection</span>
              </button>
            )}

            {(isConnected || state.hasSession) && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void onDisconnect(true)}
                className="h-10 px-4 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-300 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Logout & Clear Session
              </button>
            )}
          </div>
        </div>

        {state.lastError && (
          <div className="mt-5 pt-4 border-t border-white/[0.06] text-xs text-red-300">
            Last notice: {state.lastError}
          </div>
        )}
      </section>

      {/* 4-Column Tabular Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-[#101622] border border-white/[0.07] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06]">
        <div className="p-5">
          <p className="text-xs text-slate-400">Messages Received</p>
          <p className="mt-2 text-2xl font-semibold font-mono text-white">
            {state.stats.messagesReceived.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono">
            {state.knownChatsCount} active chats ·{' '}
            {state.stats.messagesSent.toLocaleString()} sent
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-400">Commands Executed</p>
          <p className="mt-2 text-2xl font-semibold font-mono text-white">
            {state.stats.commandsUsed.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono">
            {state.totalCommandsCount.toLocaleString()} registered handlers
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-400">View-Once Recovered</p>
          <p className="mt-2 text-2xl font-semibold font-mono text-white">
            {state.stats.viewOnceRecovered.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono">
            {state.vaultCount} in vault · {state.stats.deletedRecovered}{' '}
            anti-delete
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-400">Gemini AI Replies</p>
          <p className="mt-2 text-2xl font-semibold font-mono text-white">
            {state.stats.aiReplies.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono">
            {state.config.aiEnabled ? state.config.aiModel : 'Engine disabled'}
          </p>
        </div>
      </section>

      {/* Two-Column Split: Quick Controls + Live Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">Bot Controls</h3>
            <button
              type="button"
              onClick={() => onNavigate('vault')}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>View-Once Vault</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-white/[0.06]">
            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Auto View-Once Retrieve</span>
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Decrypt & save incoming View-Once media automatically
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.config.autoViewOnce}
                onClick={() =>
                  void onUpdateConfig({
                    autoViewOnce: !state.config.autoViewOnce,
                  })
                }
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  state.config.autoViewOnce
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-[#151D2C] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {state.config.autoViewOnce ? 'Active' : 'Off'}
              </button>
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  <span>Active Anti-Delete</span>
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Recover revoked messages and repost to chat
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.config.antiDelete}
                onClick={() =>
                  void onUpdateConfig({ antiDelete: !state.config.antiDelete })
                }
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  state.config.antiDelete
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-[#151D2C] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {state.config.antiDelete ? 'Active' : 'Off'}
              </button>
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-100">
                  Gemini AI Engine
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Allow {state.config.prefix}ai and contextual chatbot replies
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.config.aiEnabled}
                onClick={() =>
                  void onUpdateConfig({ aiEnabled: !state.config.aiEnabled })
                }
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  state.config.aiEnabled
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-[#151D2C] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {state.config.aiEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Global Auto-Chatbot</span>
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Auto-reply to direct messages without prefix
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.config.aiChatbotGlobal}
                onClick={() =>
                  void onUpdateConfig({
                    aiChatbotGlobal: !state.config.aiChatbotGlobal,
                  })
                }
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  state.config.aiChatbotGlobal
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-[#151D2C] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {state.config.aiChatbotGlobal ? 'Active' : 'Off'}
              </button>
            </div>

            <div className="pt-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                  <span>Menu Banner Image</span>
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Attach header artwork to {state.config.prefix}menu replies
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.config.menuImageEnabled}
                onClick={() =>
                  void onUpdateConfig({
                    menuImageEnabled: !state.config.menuImageEnabled,
                  })
                }
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  state.config.menuImageEnabled
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-[#151D2C] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {state.config.menuImageEnabled ? 'Attached' : 'Text Only'}
              </button>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 bg-[#101622] border border-white/[0.07] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-white">
              Recent Activity
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('broadcast')}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>Full log console</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {logs.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No recent activity recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.05] max-h-[380px] overflow-y-auto pr-1">
              {logs.slice(0, 14).map((entry) => {
                const levelColor =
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
                    className="py-2.5 flex items-start justify-between gap-4 text-xs"
                  >
                    <div className="min-w-0">
                      <span className={`font-medium capitalize ${levelColor}`}>
                        {entry.category}
                      </span>
                      <span className="mx-2 text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-200 break-words">
                        {entry.message}
                      </span>
                    </div>
                    <span className="font-mono text-slate-500 shrink-0">
                      {formatLogTime(entry.timestamp)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

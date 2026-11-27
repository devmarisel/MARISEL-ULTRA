import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Eye,
  LayoutDashboard,
  Lock,
  Megaphone,
  Menu,
  Power,
  Settings,
  ShieldCheck,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { AuthGate } from './components/AuthGate';
import { AiEngineTab } from './components/AiEngineTab';
import { BroadcastLogsTab } from './components/BroadcastLogsTab';
import { CommandsTab } from './components/CommandsTab';
import { OverviewTab } from './components/OverviewTab';
import { PairingTab } from './components/PairingTab';
import { SettingsTab } from './components/SettingsTab';
import { VaultTab } from './components/VaultTab';
import { getStatusLabel } from './lib/format';
import type {
  ActivityLogEntry,
  AuthStatus,
  BotConfig,
  BotRuntimeState,
  CommandItem,
  DashboardTab,
  ViewOnceVaultItem,
} from './types';

const EMBLEM_SRC = '/src/assets/images/marisel_brand_emblem_1795799722725.jpg';

const NAV_ITEMS: Array<{
  id: DashboardTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'pairing', label: 'Pairing & Session', icon: Smartphone },
  { id: 'vault', label: 'View-Once Vault', icon: Eye },
  { id: 'commands', label: 'Commands', icon: Terminal },
  { id: 'ai', label: 'AI Engine', icon: Bot },
  { id: 'broadcast', label: 'Broadcast & Logs', icon: Megaphone },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [botState, setBotState] = useState<BotRuntimeState | null>(null);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [commands, setCommands] = useState<CommandItem[]>([]);
  const [vaultItems, setVaultItems] = useState<ViewOnceVaultItem[]>([]);
  const [actionBusy, setActionBusy] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);
  const [emblemFailed, setEmblemFailed] = useState(false);

  const fetchAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', {
        credentials: 'same-origin',
      });
      const data = (await res.json()) as AuthStatus;
      setAuthStatus(data);

      // Hydrate session seamlessly on page refresh via HttpOnly cookie
      if (data.authenticated) {
        const sockRes = await fetch('/api/auth/socket-token', {
          credentials: 'same-origin',
        });
        if (sockRes.ok) {
          const sockData = (await sockRes.json()) as { token?: string };
          if (sockData.token) {
            setToken(sockData.token);
          }
        }
      }
    } catch {
      setAuthError('Unable to connect to the MARISEL-X ULTRA backend server.');
    }
  }, []);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  const apiFetch = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const res = await fetch(url, {
        ...init,
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(init?.headers || {}),
        },
      });
      const data = (await res.json().catch(() => ({}))) as T & {
        error?: string;
      };
      if (res.status === 401) {
        setToken(null);
        void fetchAuthStatus();
        throw new Error(data.error || 'Session expired. Please sign in again.');
      }
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    },
    [token, fetchAuthStatus]
  );

  // Initial state load & live Socket.IO subscription once authenticated
  useEffect(() => {
    if (!token) return;

    let active = true;
    let socket: Socket | null = null;

    const loadInitial = async () => {
      try {
        const [stateRes, cmdsRes, vaultRes] = await Promise.all([
          apiFetch<{ state: BotRuntimeState; logs: ActivityLogEntry[] }>(
            '/api/bot/state'
          ),
          apiFetch<{ commands: CommandItem[] }>('/api/commands'),
          apiFetch<{ items: ViewOnceVaultItem[] }>('/api/vault'),
        ]);
        if (!active) return;
        setBotState(stateRes.state);
        setLogs(stateRes.logs);
        setCommands(cmdsRes.commands);
        setVaultItems(vaultRes.items);
      } catch (err) {
        if (!active) return;
        setBannerNotice({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Failed to load dashboard state.',
        });
      }
    };

    void loadInitial();

    socket = io({
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    socket.on('bot:state', (nextState: BotRuntimeState) => {
      if (!active) return;
      setBotState(nextState);
      setCommands((prev) =>
        prev.map((cmd) => ({
          ...cmd,
          usageCount: nextState.stats.commandUsageByName[cmd.name] || 0,
        }))
      );
    });

    socket.on('bot:logs', (nextLogs: ActivityLogEntry[]) => {
      if (!active) return;
      setLogs(nextLogs);
    });

    socket.on('bot:log', (entry: ActivityLogEntry) => {
      if (!active) return;
      setLogs((prev) => {
        if (prev.some((item) => item.id === entry.id)) return prev;
        return [entry, ...prev].slice(0, 150);
      });
    });

    socket.on('bot:vault', (items: ViewOnceVaultItem[]) => {
      if (!active) return;
      setVaultItems(items);
    });

    socket.on('connect_error', (err) => {
      if (!active) return;
      if (err.message === 'Unauthorized') {
        setToken(null);
        void fetchAuthStatus();
      }
    });

    return () => {
      active = false;
      if (socket) {
        socket.disconnect();
      }
    };
  }, [token, apiFetch, fetchAuthStatus]);

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    } catch {
      // Ignore logout network error
    }
    setToken(null);
    setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
  };

  const handleConnect = async () => {
    setActionBusy(true);
    setBannerNotice(null);
    try {
      const res = await apiFetch<{ state: BotRuntimeState }>('/api/bot/connect', {
        method: 'POST',
      });
      setBotState(res.state);
      setBannerNotice({
        type: 'success',
        text: 'WhatsApp reconnection initiated.',
      });
    } catch (err) {
      setBannerNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to reconnect.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleDisconnect = async (clearSession: boolean) => {
    setActionBusy(true);
    setBannerNotice(null);
    try {
      const res = await apiFetch<{ state: BotRuntimeState }>(
        '/api/bot/disconnect',
        {
          method: 'POST',
          body: JSON.stringify({ clearSession }),
        }
      );
      setBotState(res.state);
      setBannerNotice({
        type: 'success',
        text: clearSession
          ? 'WhatsApp logged out and session credentials cleared.'
          : 'WhatsApp connection paused.',
      });
    } catch (err) {
      setBannerNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to disconnect.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleRequestPairingCode = async (phoneNumber: string) => {
    setBannerNotice(null);
    const res = await apiFetch<{ pairingCode: string; state: BotRuntimeState }>(
      '/api/bot/pair',
      {
        method: 'POST',
        body: JSON.stringify({ phoneNumber }),
      }
    );
    setBotState(res.state);
    setBannerNotice({
      type: 'success',
      text: `Pairing code ${res.pairingCode} generated. Enter it in WhatsApp Linked Devices.`,
    });
    return res.pairingCode;
  };

  const handleUpdateConfig = async (patch: Partial<BotConfig>) => {
    const res = await apiFetch<{ config: BotConfig; state: BotRuntimeState }>(
      '/api/config',
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    setBotState(res.state);
  };

  const handleRunCommand = async (commandLine: string) => {
    const res = await apiFetch<{
      commandName: string;
      outputs: string[];
      durationMs: number;
      state: BotRuntimeState;
    }>('/api/commands/run', {
      method: 'POST',
      body: JSON.stringify({ command: commandLine }),
    });
    setBotState(res.state);
    return {
      commandName: res.commandName,
      outputs: res.outputs,
      durationMs: res.durationMs,
    };
  };

  const handleDeleteVaultItem = async (id: string) => {
    const res = await apiFetch<{
      items: ViewOnceVaultItem[];
      state: BotRuntimeState;
    }>(`/api/vault/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    setVaultItems(res.items);
    setBotState(res.state);
  };

  const handleClearVault = async () => {
    const res = await apiFetch<{
      items: ViewOnceVaultItem[];
      state: BotRuntimeState;
    }>('/api/vault/clear', {
      method: 'POST',
    });
    setVaultItems(res.items);
    setBotState(res.state);
  };

  const handleTestAi = async (prompt: string) => {
    const res = await apiFetch<{
      reply: string;
      model: string;
      state: BotRuntimeState;
    }>('/api/ai/test', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    });
    setBotState(res.state);
    return { reply: res.reply, model: res.model };
  };

  const handleClearContexts = async () => {
    const res = await apiFetch<{ cleared: number; state: BotRuntimeState }>(
      '/api/ai/clear-contexts',
      { method: 'POST' }
    );
    setBotState(res.state);
    return res.cleared;
  };

  const handleBroadcast = async (message: string) => {
    const res = await apiFetch<{
      total: number;
      sent: number;
      failed: number;
      state: BotRuntimeState;
    }>('/api/broadcast', {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
    setBotState(res.state);
    return { total: res.total, sent: res.sent, failed: res.failed };
  };

  const handleClearLogs = async () => {
    await apiFetch('/api/logs/clear', { method: 'POST' });
  };

  const handleChangePasscode = async (
    currentPasscode: string,
    nextPasscode: string
  ) => {
    await apiFetch('/api/auth/change-passcode', {
      method: 'POST',
      body: JSON.stringify({ currentPasscode, nextPasscode }),
    });
  };

  if (authError) {
    return (
      <div className="min-h-screen bg-[#090D14] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#101622] border border-red-500/30 rounded-xl p-6 space-y-3">
          <h1 className="text-lg font-semibold text-white">Connection Error</h1>
          <p className="text-sm text-slate-300">{authError}</p>
          <button
            type="button"
            onClick={() => {
              setAuthError(null);
              void fetchAuthStatus();
            }}
            className="h-10 px-4 rounded-lg bg-emerald-600 text-white text-sm font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-[#090D14] text-slate-300 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm">
          <Activity className="w-4 h-4 text-emerald-400 animate-spin" />
          <span>Initializing MARISEL-X ULTRA console...</span>
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <AuthGate
        authStatus={authStatus}
        onAuthenticated={(newToken) => {
          setToken(newToken);
          setAuthStatus((prev) =>
            prev ? { ...prev, setupRequired: false, authenticated: true } : prev
          );
        }}
      />
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];
  const isConnected = botState?.status === 'connected';
  const statusColor =
    botState?.status === 'connected'
      ? 'text-emerald-400'
      : botState?.status === 'reconnecting' ||
          botState?.status === 'connecting' ||
          botState?.status === 'pairing_required'
        ? 'text-amber-400'
        : 'text-slate-400';

  return (
    <div className="min-h-screen bg-[#090D14] text-[#F1F5F9] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#0B1019] border-r border-white/[0.07]">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-white/[0.06]">
          <div className="w-8 h-8 rounded-lg overflow-hidden bg-[#151D2C] border border-white/[0.08] shrink-0 flex items-center justify-center">
            {!emblemFailed ? (
              <img
                src={EMBLEM_SRC}
                alt="MARISEL-X ULTRA"
                referrerPolicy="no-referrer"
                onError={() => setEmblemFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            )}
          </div>
          <span className="font-display font-semibold text-base tracking-tight text-white whitespace-nowrap truncate">
            MARISEL-X ULTRA
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const selected = activeTab === item.id;
            const dynamicLabel =
              item.id === 'commands' && botState
                ? `Commands (${botState.totalCommandsCount})`
                : item.id === 'vault' && vaultItems.length > 0
                  ? `View-Once Vault (${vaultItems.length})`
                  : item.label;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full h-10 px-3 rounded-lg flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  selected
                    ? 'bg-[#151D2C] text-white'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.03]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    selected ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                />
                <span className="truncate">{dynamicLabel}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/[0.06] space-y-2.5">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>MARISEL DEV</span>
            <span className={`font-mono ${statusColor}`}>
              {botState ? getStatusLabel(botState.status) : 'Loading'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full h-9 px-3 rounded-lg bg-[#101622] hover:bg-[#151D2C] border border-white/[0.07] text-xs font-medium text-slate-300 flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock Console</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0B1019] border-r border-white/[0.08] flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.06]">
              <span className="font-display font-semibold text-base text-white">
                MARISEL-X ULTRA
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const selected = activeTab === item.id;
                const dynamicLabel =
                  item.id === 'commands' && botState
                    ? `Commands (${botState.totalCommandsCount})`
                    : item.id === 'vault' && vaultItems.length > 0
                      ? `View-Once Vault (${vaultItems.length})`
                      : item.label;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#151D2C] text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        selected ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    />
                    <span className="truncate">{dynamicLabel}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  void handleSignOut();
                  setMobileMenuOpen(false);
                }}
                className="w-full h-10 rounded-lg bg-[#101622] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center justify-center gap-2"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock Console</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-white/[0.07] bg-[#090D14]/95 sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-2 text-slate-300 hover:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline">Console</span>
              <span className="text-slate-700 hidden sm:inline">/</span>
              <h1 className="font-medium text-white truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className={`hidden sm:inline text-xs font-medium ${statusColor}`}>
              {botState ? getStatusLabel(botState.status) : 'Loading'}
            </span>
            {isConnected ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleDisconnect(true)}
                className="h-9 px-3.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('pairing')}
                className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Pair Device</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1280px] w-full mx-auto space-y-6">
          {bannerNotice && (
            <div
              role="status"
              className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-4 ${
                bannerNotice.type === 'error'
                  ? 'bg-red-500/10 border-red-500/25 text-red-200'
                  : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
              }`}
            >
              <span>{bannerNotice.text}</span>
              <button
                type="button"
                aria-label="Dismiss notice"
                onClick={() => setBannerNotice(null)}
                className="text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {!botState ? (
            <div className="bg-[#101622] border border-white/[0.07] rounded-xl p-10 text-center text-sm text-slate-400">
              Loading WhatsApp Multi-Device runtime telemetry...
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewTab
                  state={botState}
                  logs={logs}
                  actionBusy={actionBusy}
                  onConnect={handleConnect}
                  onDisconnect={handleDisconnect}
                  onUpdateConfig={handleUpdateConfig}
                  onNavigate={setActiveTab}
                />
              )}

              {activeTab === 'pairing' && (
                <PairingTab
                  state={botState}
                  actionBusy={actionBusy}
                  onRequestPairingCode={handleRequestPairingCode}
                  onConnect={handleConnect}
                  onDisconnect={handleDisconnect}
                />
              )}

              {activeTab === 'vault' && (
                <VaultTab
                  token={token}
                  state={botState}
                  items={vaultItems}
                  onUpdateConfig={handleUpdateConfig}
                  onDeleteItem={handleDeleteVaultItem}
                  onClearVault={handleClearVault}
                />
              )}

              {activeTab === 'commands' && (
                <CommandsTab
                  state={botState}
                  commands={commands}
                  onRunCommand={handleRunCommand}
                />
              )}

              {activeTab === 'ai' && (
                <AiEngineTab
                  state={botState}
                  onUpdateConfig={handleUpdateConfig}
                  onTestAi={handleTestAi}
                  onClearContexts={handleClearContexts}
                />
              )}

              {activeTab === 'broadcast' && (
                <BroadcastLogsTab
                  state={botState}
                  logs={logs}
                  onBroadcast={handleBroadcast}
                  onClearLogs={handleClearLogs}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsTab
                  state={botState}
                  authStatus={authStatus}
                  onUpdateConfig={handleUpdateConfig}
                  onChangePasscode={handleChangePasscode}
                  onSignOut={() => void handleSignOut()}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

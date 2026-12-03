import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Eye,
  Film,
  LayoutDashboard,
  Lock,
  Megaphone,
  Menu,
  Mic,
  MicOff,
  Music,
  Palette,
  Power,
  Search,
  Settings,
  Smartphone,
  Terminal,
  Users,
  Wrench,
  X,
  Sparkles,
  Calendar,
  Webhook,
  Zap,
  Cpu,
  Cloud,
  BookOpen,
  Briefcase,
  Sun,
  Moon,
  Languages,
} from 'lucide-react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { io, type Socket } from 'socket.io-client';
import { auth, syncUserFirestoreProfile } from './lib/firebase';
import { AuthGate } from './components/AuthGate';
import { AiEngineTab } from './components/AiEngineTab';
import { BroadcastLogsTab } from './components/BroadcastLogsTab';
import { CommandsTab } from './components/CommandsTab';
import { OverviewTab } from './components/OverviewTab';
import { PairingTab } from './components/PairingTab';
import { SettingsTab } from './components/SettingsTab';
import { AiDevCopilotTab } from './components/AiDevCopilotTab';
import { VaultTab } from './components/VaultTab';
import { AdminUsersTab } from './components/AdminUsersTab';
import { MusicStudioTab } from './components/MusicStudioTab';
import { MovieStudioTab } from './components/MovieStudioTab';
import { ToolsStudioTab } from './components/ToolsStudioTab';
import { AiSandboxTab } from './components/AiSandboxTab';
import { SchedulerTab } from './components/SchedulerTab';
import { IntegrationsTab } from './components/IntegrationsTab';
import { UltraHubTab } from './components/UltraHubTab';
import { AppForgeCloudTab } from './components/AppForgeCloudTab';
import { CommunityAcademyTab } from './components/CommunityAcademyTab';
import { BusinessGameApiTab } from './components/BusinessGameApiTab';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import {
  MariselLogo,
  OfflineIndicator,
  PWAInstallButton,
  TRANSLATIONS,
  type AppLang,
} from './hooks/usePWAInstall';
import { getStatusLabel } from './lib/format';
import type {
  ActivityLogEntry,
  AuthStatus,
  BotConfig,
  BotRuntimeState,
  CommandItem,
  CommandMediaAttachment,
  DashboardTab,
  ViewOnceVaultItem,
} from './types';

const EMBLEM_SRC = '/assets/images/marisel_brand_emblem_1795799722725.jpg';

type AccentTheme = 'emerald' | 'sky' | 'violet' | 'amber';
const ACCENT_THEMES: Array<{ id: AccentTheme; label: string; dot: string }> = [
  { id: 'emerald', label: 'Emerald', dot: 'bg-emerald-500' },
  { id: 'sky', label: 'Cyan Sky', dot: 'bg-sky-500' },
  { id: 'violet', label: 'Violet', dot: 'bg-violet-500' },
  { id: 'amber', label: 'Solar Amber', dot: 'bg-amber-500' },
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
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [adminUsersSignal, setAdminUsersSignal] = useState(0);
  const [systemAlert, setSystemAlert] = useState<{
    message: string;
    level: 'info' | 'warning' | 'critical';
    sender?: string;
  } | null>(null);
  const [bannerNotice, setBannerNotice] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);
  const [emblemFailed, setEmblemFailed] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    return !reduced;
  });

  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(() =>
    typeof localStorage !== 'undefined' && localStorage.getItem('mx_theme') === 'light'
      ? 'light'
      : 'dark'
  );
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('mx_accent') : null;
    return saved === 'sky' || saved === 'violet' || saved === 'amber' ? saved : 'emerald';
  });
  const [lang, setLang] = useState<AppLang>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('mx_lang') : null;
    return saved === 'fr' || saved === 'es' ? saved : 'en';
  });

  useEffect(() => {
    if (!showSplash) return;
    const t = setTimeout(() => setShowSplash(false), 520);
    return () => clearTimeout(t);
  }, [showSplash]);

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
    }
    try {
      localStorage.setItem('mx_theme', themeMode);
    } catch {
      // Ignore storage failures
    }
  }, [themeMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accentTheme);
    try {
      localStorage.setItem('mx_accent', accentTheme);
    } catch {
      // Ignore storage failures
    }
  }, [accentTheme]);

  useEffect(() => {
    try {
      localStorage.setItem('mx_lang', lang);
    } catch {
      // Ignore storage failures
    }
  }, [lang]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const fetchAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', {
        credentials: 'same-origin',
      });
      const data = (await res.json()) as AuthStatus;
      setAuthStatus(data);

      if (data.authenticated) {
        const sockRes = await fetch('/api/auth/socket-token', {
          credentials: 'same-origin',
        });
        if (sockRes.ok) {
          const sockData = (await sockRes.json()) as {
            token?: string;
            user?: AuthStatus['user'];
          };
          if (sockData.token) {
            setToken(sockData.token);
          }
          if (sockData.user) {
            setAuthStatus({ authenticated: true, user: sockData.user });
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

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser && token) {
        void syncUserFirestoreProfile(
          fbUser.uid,
          fbUser.displayName || fbUser.email?.split('@')[0] || 'MARISEL User',
          fbUser.email,
          accentTheme
        ).catch(() => {});
      }
    });
    return () => unsub();
  }, [token, accentTheme]);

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

  const isAdmin =
    authStatus?.user?.role === 'admin' ||
    authStatus?.user?.email?.toLowerCase() === 'affulnana112@gmail.com';

  useEffect(() => {
    if (!token) return;

    let active = true;
    let socket: Socket | null = null;

    const refreshAdminPendingCount = async () => {
      if (!isAdmin) return;
      try {
        const res = await apiFetch<{ users: Array<{ status: string }> }>('/api/admin/users');
        if (!active) return;
        const count = (res.users || []).filter((u) => u.status === 'pending').length;
        setPendingApprovalsCount(count);
      } catch {
        // Ignore if non-admin or transient error
      }
    };

    const loadInitial = async () => {
      try {
        const [stateRes, cmdsRes, vaultRes, alertRes] = await Promise.all([
          apiFetch<{ state: BotRuntimeState; logs: ActivityLogEntry[] }>('/api/bot/state'),
          apiFetch<{ commands: CommandItem[] }>('/api/commands'),
          apiFetch<{ items: ViewOnceVaultItem[] }>('/api/vault'),
          fetch('/api/system/alert')
            .then((r) => (r.ok ? r.json() : { alert: null }))
            .catch(() => ({ alert: null })),
        ]);
        if (!active) return;
        setBotState(stateRes.state);
        setLogs(stateRes.logs);
        setCommands(cmdsRes.commands);
        setVaultItems(vaultRes.items);
        if (alertRes?.alert?.message) {
          setSystemAlert(alertRes.alert);
        }
        await refreshAdminPendingCount();
      } catch (err) {
        if (!active) return;
        setBannerNotice({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to load dashboard state.',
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

    socket.on('admin:users-changed', () => {
      if (!active || !isAdmin) return;
      setAdminUsersSignal((n) => n + 1);
      void refreshAdminPendingCount();
    });

    socket.on(
      'system:alert',
      (alert: { message: string; level: 'info' | 'warning' | 'critical'; sender?: string } | null) => {
        if (!active) return;
        setSystemAlert(alert && alert.message ? alert : null);
      }
    );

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
  }, [token, isAdmin, apiFetch, fetchAuthStatus]);

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch {
      // Ignore if not signed in via Firebase Auth
    }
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
    setBotState(null);
    setLogs([]);
    setVaultItems([]);
    setCommands([]);
    setPendingApprovalsCount(0);
    setActiveTab('overview');
    setAuthStatus({ authenticated: false, user: null });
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
      const res = await apiFetch<{ state: BotRuntimeState }>('/api/bot/disconnect', {
        method: 'POST',
        body: JSON.stringify({ clearSession }),
      });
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
    const res = await apiFetch<{ pairingCode: string; state: BotRuntimeState }>('/api/bot/pair', {
      method: 'POST',
      body: JSON.stringify({ phoneNumber }),
    });
    setBotState(res.state);
    setBannerNotice({
      type: 'success',
      text: `Pairing code ${res.pairingCode} generated. Enter it in WhatsApp Linked Devices.`,
    });
    return res.pairingCode;
  };

  const handleUpdateConfig = async (patch: Partial<BotConfig>) => {
    const res = await apiFetch<{ config: BotConfig; state: BotRuntimeState }>('/api/config', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setBotState(res.state);
  };

  const handleRunCommand = async (commandLine: string) => {
    const res = await apiFetch<{
      commandName: string;
      outputs: string[];
      durationMs: number;
      media?: CommandMediaAttachment;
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
      media: res.media,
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

  const handleChangePasscode = async (currentPasscode: string, nextPasscode: string) => {
    await apiFetch('/api/auth/change-passcode', {
      method: 'POST',
      body: JSON.stringify({ currentPasscode, nextPasscode }),
    });
  };

  const handleVoiceControl = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setBannerNotice({
        type: 'error',
        text: 'Voice recognition is not supported in this browser.',
      });
      return;
    }
    if (voiceListening) return;
    try {
      const rec = new SpeechRec();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setVoiceListening(true);

      rec.onresult = (event: any) => {
        const spoken = String(event?.results?.[0]?.[0]?.transcript || '')
          .toLowerCase()
          .trim();
        setVoiceListening(false);
        if (!spoken) return;

        if (
          spoken.includes('ultra') ||
          spoken.includes('temp') ||
          spoken.includes('gmail') ||
          spoken.includes('beat') ||
          spoken.includes('react')
        ) {
          setActiveTab('ultra-hub');
          setBannerNotice({ type: 'success', text: `Voice command: Opened Ultra Hub ("${spoken}")` });
        } else if (spoken.includes('music')) {
          setActiveTab('music-studio');
          setBannerNotice({ type: 'success', text: `Voice command: Opened Music Studio ("${spoken}")` });
        } else if (spoken.includes('movie') || spoken.includes('cinema')) {
          setActiveTab('movie-studio');
          setBannerNotice({ type: 'success', text: `Voice command: Opened Movie Cinema ("${spoken}")` });
        } else if (spoken.includes('vault') || spoken.includes('view once')) {
          setActiveTab('vault');
          setBannerNotice({ type: 'success', text: `Voice command: Opened View-Once Vault ("${spoken}")` });
        } else if (spoken.includes('sandbox') || spoken.includes('ai')) {
          setActiveTab('ai-sandbox');
          setBannerNotice({ type: 'success', text: `Voice command: Opened AI Sandbox ("${spoken}")` });
        } else if (spoken.includes('tool')) {
          setActiveTab('tools-studio');
          setBannerNotice({ type: 'success', text: `Voice command: Opened Power Tools ("${spoken}")` });
        } else if (spoken.includes('overview') || spoken.includes('home')) {
          setActiveTab('overview');
          setBannerNotice({ type: 'success', text: `Voice command: Opened Overview ("${spoken}")` });
        } else if (spoken.includes('pair') || spoken.includes('device')) {
          setActiveTab('pairing');
          setBannerNotice({ type: 'success', text: `Voice command: Opened Device Pairing ("${spoken}")` });
        } else if (spoken.includes('command')) {
          setActiveTab('commands');
          setBannerNotice({ type: 'success', text: `Voice command: Opened Commands ("${spoken}")` });
        } else if (spoken.startsWith('run ')) {
          const cmd = spoken.slice(4).trim();
          void handleRunCommand(cmd)
            .then((r) =>
              setBannerNotice({
                type: 'success',
                text: `Voice executed "${cmd}": ${r.outputs[0] || 'Done'}`,
              })
            )
            .catch((err) =>
              setBannerNotice({
                type: 'error',
                text: err instanceof Error ? err.message : 'Voice command execution failed.',
              })
            );
        } else {
          setSearchModalOpen(true);
          setBannerNotice({ type: 'success', text: `Voice captured: "${spoken}"` });
        }
      };

      rec.onerror = () => {
        setVoiceListening(false);
        setBannerNotice({
          type: 'error',
          text: 'Microphone unavailable or permission denied for voice navigation.',
        });
      };
      rec.onend = () => setVoiceListening(false);
      rec.start();
    } catch {
      setVoiceListening(false);
    }
  };

  if (authError) {
    return (
      <div className="min-h-screen bg-[#04070E] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0A101C] border border-red-500/30 rounded-xl p-6 space-y-3">
          <h1 className="text-lg font-semibold text-white">Connection Error</h1>
          <p className="text-sm text-slate-300">{authError}</p>
          <button
            type="button"
            onClick={() => {
              setAuthError(null);
              void fetchAuthStatus();
            }}
            className="h-10 px-4 rounded-lg mx-accent-btn text-sm font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-[#04070E] text-slate-300 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm">
          <Activity className="w-4 h-4 mx-accent-text animate-spin" />
          <span>Initializing MARISEL-X ULTRA...</span>
        </div>
      </div>
    );
  }

  const splashOverlay = showSplash ? (
    <div
      className="fixed inset-0 z-[100] bg-[#04070E] flex flex-col items-center justify-center gap-4 px-6"
      aria-hidden="true"
    >
      <div className="mx-splash-enter flex flex-col items-center gap-3">
        <div className="w-16 h-16 rounded-2xl overflow-hidden border border-white/[0.12] bg-[#0A101C] flex items-center justify-center">
          <MariselLogo className="w-14 h-14" />
        </div>
        <div className="text-center space-y-1">
          <p className="font-display text-lg font-bold tracking-tight text-white">
            MARISEL-X ULTRA
          </p>
          <p className="text-[11px] font-mono text-slate-400">
            One Platform. Every Technology.
          </p>
        </div>
      </div>
    </div>
  ) : null;

  if (!token) {
    return (
      <>
        {splashOverlay}
        <AuthGate
          authStatus={authStatus}
          onAuthenticated={(newToken, signedInUser) => {
            setToken(newToken);
            setAuthStatus({
              authenticated: true,
              user: signedInUser
                ? {
                    userId: signedInUser.userId || signedInUser.id || '',
                    email: signedInUser.email,
                    role: signedInUser.role,
                  }
                : authStatus.user,
            });
            if (!signedInUser) {
              void fetchAuthStatus();
            }
          }}
        />
      </>
    );
  }

  const t = TRANSLATIONS[lang];

  type NavItem = {
    id: DashboardTab;
    label: string;
    icon: typeof LayoutDashboard;
  };

  const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
    {
      title: 'Command Center',
      items: [
        { id: 'overview', label: t.overview, icon: LayoutDashboard },
        { id: 'pairing', label: t.pairing, icon: Smartphone },
        { id: 'commands', label: t.commands, icon: Terminal },
        { id: 'vault', label: t.vault, icon: Eye },
      ],
    },
    {
      title: 'AI & Studios',
      items: [
        { id: 'ai-sandbox', label: t.aiSandbox, icon: Sparkles },
        { id: 'appforge-cloud', label: t.appforgeCloud, icon: Cloud },
        { id: 'ai-dev-copilot', label: t.aiCopilot, icon: Cpu },
        { id: 'music-studio', label: t.musicStudio, icon: Music },
        { id: 'movie-studio', label: t.movieStudio, icon: Film },
      ],
    },
    {
      title: 'Cyber & Automation',
      items: [
        { id: 'ultra-hub', label: t.ultraHub, icon: Zap },
        { id: 'tools-studio', label: t.toolsStudio, icon: Wrench },
        { id: 'scheduler', label: t.scheduler, icon: Calendar },
        { id: 'integrations', label: t.integrations, icon: Webhook },
      ],
    },
    {
      title: 'Ecosystem & Venture',
      items: [
        { id: 'community-academy', label: t.communityAcademy, icon: BookOpen },
        { id: 'business-games-api', label: t.businessGamesApi, icon: Briefcase },
      ],
    },
    {
      title: 'System & Core',
      items: [
        { id: 'broadcast', label: t.broadcastLogs, icon: Megaphone },
        { id: 'ai', label: t.aiEngine, icon: Bot },
        { id: 'settings', label: t.settings, icon: Settings },
        ...(isAdmin
          ? [{ id: 'admin' as DashboardTab, label: t.adminPanel, icon: Users }]
          : []),
      ],
    },
  ];

  const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);
  const activeNav = ALL_NAV_ITEMS.find((n) => n.id === activeTab) || ALL_NAV_ITEMS[0];
  const activeGroup =
    NAV_GROUPS.find((g) => g.items.some((item) => item.id === activeTab))?.title || 'Console';
  const isConnected = botState?.status === 'connected';
  const statusColor =
    botState?.status === 'connected'
      ? 'text-emerald-400'
      : botState?.status === 'reconnecting' ||
          botState?.status === 'connecting' ||
          botState?.status === 'pairing_required'
        ? 'text-amber-400'
        : 'text-slate-400';

  const cycleAccent = () => {
    const idx = ACCENT_THEMES.findIndex((a) => a.id === accentTheme);
    const next = ACCENT_THEMES[(idx + 1) % ACCENT_THEMES.length];
    setAccentTheme(next.id);
    setBannerNotice({ type: 'success', text: `Interface accent set to ${next.label}.` });
  };

  const renderNavGroups = (onPick?: () => void) => (
    <div className="space-y-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.title} className="space-y-1">
          <p className="px-3 text-[10px] font-mono uppercase tracking-wider text-slate-500">
            {group.title}
          </p>
          {group.items.map((item) => {
            const Icon = item.icon;
            const selected = activeTab === item.id;
            const dynamicLabel =
              item.id === 'commands' && botState
                ? `${item.label} (${botState.totalCommandsCount})`
                : item.id === 'vault' && vaultItems.length > 0
                  ? `${item.label} (${vaultItems.length})`
                  : item.label;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (onPick) onPick();
                }}
                className={`w-full h-10 px-3 rounded-lg flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  selected
                    ? 'mx-accent-soft border text-white'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    selected ? 'mx-accent-text' : 'text-slate-500'
                  }`}
                />
                <span className="truncate">{dynamicLabel}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  return (
    <>
      {splashOverlay}
      <div className="min-h-screen text-[#F1F5F9] flex">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex md:w-[268px] md:flex-col md:fixed md:inset-y-0 bg-[#070B12]/95 backdrop-blur-xl border-r border-white/[0.07]">
          <div className="h-16 px-5 flex items-center gap-3 border-b border-white/[0.06] shrink-0">
            <div className="w-8 h-8 rounded-lg overflow-hidden bg-[#151D2C] border border-white/[0.1] shrink-0 flex items-center justify-center">
              {!emblemFailed ? (
                <img
                  src={EMBLEM_SRC}
                  alt="MARISEL-X ULTRA"
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <MariselLogo className="w-8 h-8" />
              )}
            </div>
            <span className="font-display font-semibold text-sm tracking-tight text-white truncate">
              MARISEL-X ULTRA
            </span>
          </div>

          <nav className="flex-1 px-3 py-4 overflow-y-auto">{renderNavGroups()}</nav>

          <div className="p-4 border-t border-white/[0.06] space-y-2.5 shrink-0">
            <div className="text-xs text-slate-400 flex items-center justify-between gap-2">
              <span className="truncate font-mono text-[11px]">
                {authStatus.user?.email}
              </span>
              <span className={`font-mono shrink-0 ${statusColor}`}>
                {botState ? getStatusLabel(botState.status) : 'Loading'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full h-10 px-3 rounded-lg bg-[#101622] hover:bg-[#151D2C] border border-white/[0.08] text-xs font-medium text-slate-300 flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{t.lockConsole}</span>
            </button>
          </div>
        </aside>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <div
              className="fixed inset-0 bg-black/75 backdrop-blur-xs"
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
              <nav className="flex-1 p-3 overflow-y-auto">
                {renderNavGroups(() => setMobileMenuOpen(false))}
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
                  <span>{t.lockConsole}</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 md:pl-[268px] flex flex-col min-w-0">
          <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-white/[0.08] bg-[#060A11]/88 backdrop-blur-xl sticky top-0 z-30 flex items-center justify-between gap-4">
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
                <span className="text-slate-500 hidden sm:inline">{activeGroup}</span>
                <span className="text-slate-700 hidden sm:inline">/</span>
                <h1 className="font-display font-semibold text-white truncate">
                  {activeNav.label}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() =>
                  setLang((prev) => (prev === 'en' ? 'fr' : prev === 'fr' ? 'es' : 'en'))
                }
                className="h-10 px-2.5 rounded-lg bg-[#111927] hover:bg-[#172235] border border-white/[0.08] text-xs font-mono text-slate-200 flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                title="Switch interface language (EN / FR / ES)"
              >
                <Languages className="w-3.5 h-3.5 text-sky-400" />
                <span className="uppercase">{lang}</span>
              </button>
              <button
                type="button"
                onClick={cycleAccent}
                className="h-10 w-10 rounded-lg bg-[#111927] hover:bg-[#172235] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                title={`Cycle accent theme (${accentTheme})`}
                aria-label="Cycle accent color theme"
              >
                <Palette className="w-4 h-4 mx-accent-text" />
              </button>
              <button
                type="button"
                onClick={() => setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                className="h-10 w-10 rounded-lg bg-[#111927] hover:bg-[#172235] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                title={themeMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label="Toggle color theme"
              >
                {themeMode === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-300" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-700" />
                )}
              </button>
              <button
                type="button"
                onClick={handleVoiceControl}
                className={`h-10 w-10 rounded-lg border flex items-center justify-center transition cursor-pointer shrink-0 ${
                  voiceListening
                    ? 'mx-accent-soft mx-accent-text'
                    : 'bg-[#111927] hover:bg-[#172235] border-white/[0.08] text-slate-300 hover:text-white'
                }`}
                title="Voice Navigation (e.g. 'Open music studio', 'Run ping')"
                aria-label="Voice navigation command"
              >
                {voiceListening ? (
                  <Mic className="w-4 h-4" />
                ) : (
                  <MicOff className="w-4 h-4 opacity-80" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setSearchModalOpen(true)}
                className="h-10 px-3 rounded-lg bg-[#111927] hover:bg-[#172235] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
                title="Command Palette (Ctrl+K / Cmd+K)"
              >
                <Search className="w-3.5 h-3.5 mx-accent-text" />
                <span className="hidden md:inline">{t.search}</span>
                <kbd className="hidden xl:inline px-1.5 py-0.5 rounded bg-[#05080F] border border-white/[0.08] text-[10px] font-mono text-slate-400">
                  Ctrl K
                </kbd>
              </button>
              {isConnected ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleDisconnect(true)}
                  className="h-10 px-3.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Disconnect</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('pairing')}
                  className="h-10 px-4 rounded-lg mx-accent-btn text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Pair Device</span>
                </button>
              )}
            </div>
          </header>

          <OfflineIndicator />

          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1320px] w-full mx-auto space-y-6">
            {systemAlert && (
              <div
                role="alert"
                className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-4 ${
                  systemAlert.level === 'critical'
                    ? 'bg-red-500/15 border-red-500/35 text-red-200'
                    : systemAlert.level === 'warning'
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                }`}
              >
                <div>
                  <strong className="uppercase tracking-wider mr-2 font-mono">
                    {systemAlert.level} Alert
                  </strong>
                  <span>{systemAlert.message}</span>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss system alert"
                  onClick={() => setSystemAlert(null)}
                  className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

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
                    isAdmin={isAdmin}
                    pendingApprovalsCount={pendingApprovalsCount}
                    userEmail={authStatus.user?.email}
                    slogan={t.slogan}
                    onConnect={handleConnect}
                    onDisconnect={handleDisconnect}
                    onUpdateConfig={handleUpdateConfig}
                    onNavigate={setActiveTab}
                    onRunCommand={handleRunCommand}
                  />
                )}

                {activeTab === 'pairing' && (
                  <PairingTab
                    state={botState}
                    actionBusy={actionBusy}
                    userEmail={authStatus.user?.email}
                    onRequestPairingCode={handleRequestPairingCode}
                    onConnect={handleConnect}
                    onDisconnect={handleDisconnect}
                    apiFetch={apiFetch}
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
                    onUpdateConfig={handleUpdateConfig}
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

                {activeTab === 'ai-dev-copilot' && (
                  <AiDevCopilotTab apiFetch={apiFetch} />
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

                {activeTab === 'admin' && isAdmin && (
                  <AdminUsersTab
                    apiFetch={apiFetch}
                    refreshSignal={adminUsersSignal}
                    onPendingCountChange={setPendingApprovalsCount}
                  />
                )}

                {activeTab === 'tools-studio' && <ToolsStudioTab apiFetch={apiFetch} />}

                {activeTab === 'ai-sandbox' && <AiSandboxTab apiFetch={apiFetch} />}

                {activeTab === 'scheduler' && <SchedulerTab apiFetch={apiFetch} />}

                {activeTab === 'integrations' && <IntegrationsTab apiFetch={apiFetch} />}

                {activeTab === 'music-studio' && <MusicStudioTab apiFetch={apiFetch} />}

                {activeTab === 'movie-studio' && <MovieStudioTab apiFetch={apiFetch} />}

                {activeTab === 'ultra-hub' && <UltraHubTab apiFetch={apiFetch} />}

                {activeTab === 'appforge-cloud' && <AppForgeCloudTab apiFetch={apiFetch} />}

                {activeTab === 'community-academy' && (
                  <CommunityAcademyTab
                    apiFetch={apiFetch}
                    currentUserEmail={authStatus.user?.email}
                    isAdmin={isAdmin}
                  />
                )}

                {activeTab === 'business-games-api' && (
                  <BusinessGameApiTab apiFetch={apiFetch} />
                )}
              </>
            )}
          </main>
        </div>
        <GlobalSearchModal
          isOpen={searchModalOpen}
          onClose={() => setSearchModalOpen(false)}
          commands={commands}
          logs={logs}
          vaultItems={vaultItems}
          onNavigate={setActiveTab}
          isAdmin={isAdmin}
        />
      </div>
    </>
  );
}

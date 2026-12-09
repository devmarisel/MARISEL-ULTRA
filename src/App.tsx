import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Eye,
  Film,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  Megaphone,
  Menu,
  MessageSquare,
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
  Code2,
  ShieldCheck,
} from 'lucide-react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { io, type Socket } from 'socket.io-client';
import { auth, syncUserFirestoreProfile, testFirestoreConnection } from './lib/firebase';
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
import { WhatsAppWebTab } from './components/WhatsAppWebTab';
import { WebDevSandboxTab } from './components/WebDevSandboxTab';
import { TermsRulesTab } from './components/TermsRulesTab';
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
  AuthUserInfo,
  BotConfig,
  BotRuntimeState,
  CommandItem,
  CommandMediaAttachment,
  DashboardTab,
  MaintenanceStatus,
  ViewOnceVaultItem,
  WaChatMessage,
  WaChatSummary,
  WaSocketEvent,
} from './types';

const EMBLEM_SRC = '/assets/images/marisel_brand_emblem_1795799722725.jpg';

type AccentTheme = 'prismatic' | 'sunset' | 'ocean' | 'berry' | 'amber' | 'emerald';
const ACCENT_THEMES: Array<{ id: AccentTheme; label: string; dot: string }> = [
  { id: 'prismatic', label: 'Prismatic Spectrum', dot: 'bg-indigo-500' },
  { id: 'sunset', label: 'Solar Sunset', dot: 'bg-rose-500' },
  { id: 'ocean', label: 'Electric Ocean', dot: 'bg-cyan-500' },
  { id: 'berry', label: 'Neon Berry', dot: 'bg-fuchsia-500' },
  { id: 'amber', label: 'Gold Horizon', dot: 'bg-amber-500' },
  { id: 'emerald', label: 'Emerald Mint', dot: 'bg-emerald-500' },
];

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<DashboardTab>(() => {
    if (typeof window === 'undefined') return 'overview';
    const param = new URLSearchParams(window.location.search).get('tab');
    const validTabs: DashboardTab[] = [
      'overview',
      'whatsapp-web',
      'appforge-cloud',
      'community-academy',
      'business-games-api',
      'ultra-hub',
      'tools-studio',
      'ai-sandbox',
      'scheduler',
      'integrations',
      'pairing',
      'music-studio',
      'movie-studio',
      'vault',
      'commands',
      'ai',
      'ai-dev-copilot',
      'broadcast',
      'settings',
      'dev-sandbox',
      'terms-rules',
      'admin',
    ];
    return validTabs.includes(param as DashboardTab) ? (param as DashboardTab) : 'overview';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [botState, setBotState] = useState<BotRuntimeState | null>(null);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [commands, setCommands] = useState<CommandItem[]>([]);
  const [vaultItems, setVaultItems] = useState<ViewOnceVaultItem[]>([]);
  const [waChats, setWaChats] = useState<WaChatSummary[]>([]);
  const [waMessagesByChat, setWaMessagesByChat] = useState<Record<string, WaChatMessage[]>>({});
  const [socketRef, setSocketRef] = useState<Socket | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [adminUsersSignal, setAdminUsersSignal] = useState(0);
  const [systemAlert, setSystemAlert] = useState<{
    message: string;
    level: 'info' | 'warning' | 'critical';
    sender?: string;
  } | null>(null);
  const [maintenance, setMaintenance] = useState<MaintenanceStatus | null>(null);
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
    return saved === 'sunset' ||
      saved === 'ocean' ||
      saved === 'berry' ||
      saved === 'amber' ||
      saved === 'emerald'
      ? saved
      : 'prismatic';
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
    if (typeof window === 'undefined') return;
    try {
      const nextUrl =
        activeTab === 'overview' ? '/' : `/?tab=${encodeURIComponent(activeTab)}`;
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // Ignore history restrictions
    }
  }, [activeTab]);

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
      if (data.maintenance) {
        setMaintenance(data.maintenance);
      }

      if (data.authenticated) {
        const sockRes = await fetch('/api/auth/socket-token', {
          credentials: 'same-origin',
        });
        if (sockRes.ok) {
          const sockData = (await sockRes.json()) as {
            token?: string;
            user?: AuthStatus['user'];
            maintenance?: MaintenanceStatus;
          };
          if (sockData.token) {
            setToken(sockData.token);
          }
          if (sockData.maintenance) {
            setMaintenance(sockData.maintenance);
          }
          if (sockData.user) {
            setAuthStatus({
              authenticated: true,
              maintenance: sockData.maintenance ?? data.maintenance,
              user: sockData.user,
            });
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
        void testFirestoreConnection();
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
        const [stateRes, cmdsRes, vaultRes, waChatsRes, alertRes] = await Promise.all([
          apiFetch<{ state: BotRuntimeState; logs: ActivityLogEntry[] }>('/api/bot/state'),
          apiFetch<{ commands: CommandItem[] }>('/api/commands'),
          apiFetch<{ items: ViewOnceVaultItem[] }>('/api/vault'),
          apiFetch<{ chats: WaChatSummary[] }>('/api/wa/chats').catch(() => ({ chats: [] })),
          fetch('/api/system/alert')
            .then((r) => (r.ok ? r.json() : { alert: null }))
            .catch(() => ({ alert: null })),
        ]);
        if (!active) return;
        setBotState(stateRes.state);
        setLogs(stateRes.logs);
        setCommands(cmdsRes.commands);
        setVaultItems(vaultRes.items);
        setWaChats(waChatsRes.chats || []);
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
    setSocketRef(socket);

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

    socket.on('wa:event', (event: WaSocketEvent) => {
      if (!active || !event) return;
      if (event.type === 'chats') {
        setWaChats(event.payload);
      } else if (event.type === 'message') {
        const { chat, message } = event.payload;
        setWaChats((prev) => {
          const rest = prev.filter((c) => c.jid !== chat.jid);
          return [chat, ...rest].sort(
            (a, b) => b.lastMessageTimestamp - a.lastMessageTimestamp
          );
        });
        setWaMessagesByChat((prev) => {
          const existing = prev[chat.jid] || [];
          const idx = existing.findIndex((m) => m.id === message.id);
          const nextList =
            idx !== -1
              ? existing.map((m, i) => (i === idx ? message : m))
              : [...existing, message].slice(-150);
          return { ...prev, [chat.jid]: nextList };
        });
      } else if (event.type === 'message-update') {
        const { chatJid, messageId, patch } = event.payload;
        setWaMessagesByChat((prev) => {
          const existing = prev[chatJid];
          if (!existing) return prev;
          return {
            ...prev,
            [chatJid]: existing.map((m) =>
              m.id === messageId ? { ...m, ...patch } : m
            ),
          };
        });
      } else if (event.type === 'presence') {
        const { chatJid, presence } = event.payload;
        setWaChats((prev) =>
          prev.map((c) => (c.jid === chatJid ? { ...c, presence } : c))
        );
      }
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

    socket.on('system:maintenance', (nextMaint: MaintenanceStatus) => {
      if (!active || !nextMaint) return;
      setMaintenance(nextMaint);
    });

    socket.on('user:plan-updated', (updatedUser: Partial<AuthUserInfo>) => {
      if (!active || !updatedUser) return;
      setAuthStatus((prev) =>
        prev && prev.user
          ? {
              ...prev,
              user: {
                ...prev.user,
                plan: updatedUser.plan ?? prev.user.plan,
                trialStartedAt: updatedUser.trialStartedAt ?? prev.user.trialStartedAt,
                trialExpiresAt:
                  updatedUser.trialExpiresAt !== undefined
                    ? updatedUser.trialExpiresAt
                    : prev.user.trialExpiresAt,
                daysRemaining: updatedUser.daysRemaining ?? prev.user.daysRemaining,
                hoursRemaining: updatedUser.hoursRemaining ?? prev.user.hoursRemaining,
                isTrialExpired: updatedUser.isTrialExpired ?? prev.user.isTrialExpired,
              },
            }
          : prev
      );
      void fetchAuthStatus();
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
      setSocketRef(null);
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
    setWaChats([]);
    setWaMessagesByChat({});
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
          authStatus={{ ...authStatus, maintenance: maintenance ?? authStatus.maintenance }}
          onAuthenticated={(newToken, signedInUser) => {
            setToken(newToken);
            setAuthStatus({
              authenticated: true,
              maintenance: maintenance ?? authStatus.maintenance,
              user: signedInUser
                ? {
                    userId: signedInUser.userId || signedInUser.id || '',
                    email: signedInUser.email,
                    role: signedInUser.role,
                    plan: signedInUser.plan,
                    trialStartedAt: signedInUser.trialStartedAt,
                    trialExpiresAt: signedInUser.trialExpiresAt,
                    daysRemaining: signedInUser.daysRemaining,
                    hoursRemaining: signedInUser.hoursRemaining,
                    isTrialExpired: signedInUser.isTrialExpired,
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

  const maintenanceActive = Boolean(maintenance?.enabled);
  const trialExpired = !isAdmin && Boolean(authStatus.user?.isTrialExpired);

  if (maintenanceActive && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#04070E] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-[#0A101C] border border-amber-500/35 rounded-2xl p-8 space-y-5 text-center shadow-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
            <Wrench className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-wider text-amber-400">
              Platform Maintenance
            </p>
            <h1 className="font-display text-2xl font-bold text-white">
              Scheduled Maintenance In Progress
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              {maintenance?.message ||
                'MARISEL-X ULTRA is undergoing scheduled maintenance. Please check back shortly.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void fetchAuthStatus()}
              className="h-10 px-4 rounded-xl mx-accent-btn text-xs font-semibold cursor-pointer"
            >
              Check Status Again
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="h-10 px-4 rounded-xl bg-[#151D2C] border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (trialExpired) {
    return (
      <div className="min-h-screen bg-[#04070E] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-[#0A101C] border border-rose-500/35 rounded-2xl p-8 space-y-5 text-center shadow-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-wider text-rose-400">
              10-Day Free Trial Ended
            </p>
            <h1 className="font-display text-2xl font-bold text-white">
              Upgrade to Continue Using MARISEL-X ULTRA
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Your 10-day free trial for <strong className="text-white">{authStatus.user?.email}</strong> has ended. Please contact the platform administrator to activate a Pro plan or extend your trial.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void fetchAuthStatus()}
              className="h-10 px-4 rounded-xl mx-accent-btn text-xs font-semibold cursor-pointer"
            >
              Refresh Subscription
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="h-10 px-4 rounded-xl bg-[#151D2C] border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const t = TRANSLATIONS[lang];

  type NavItem = {
    id: DashboardTab;
    label: string;
    icon: typeof LayoutDashboard;
    color: string;
    activeBorder: string;
  };

  const NAV_GROUPS: Array<{ title: string; titleColor: string; items: NavItem[] }> = [
    {
      title: 'Command Center',
      titleColor: 'text-cyan-400/80',
      items: [
        { id: 'overview', label: t.overview, icon: LayoutDashboard, color: 'text-cyan-400', activeBorder: 'border-cyan-500/40 bg-cyan-500/12' },
        { id: 'whatsapp-web', label: t.whatsappWeb, icon: MessageSquare, color: 'text-emerald-400', activeBorder: 'border-emerald-500/40 bg-emerald-500/12' },
        { id: 'pairing', label: t.pairing, icon: Smartphone, color: 'text-sky-400', activeBorder: 'border-sky-500/40 bg-sky-500/12' },
        { id: 'commands', label: t.commands, icon: Terminal, color: 'text-violet-400', activeBorder: 'border-violet-500/40 bg-violet-500/12' },
        { id: 'vault', label: t.vault, icon: Eye, color: 'text-fuchsia-400', activeBorder: 'border-fuchsia-500/40 bg-fuchsia-500/12' },
      ],
    },
    {
      title: 'AI & Studios',
      titleColor: 'text-fuchsia-400/80',
      items: [
        { id: 'ai-sandbox', label: t.aiSandbox, icon: Sparkles, color: 'text-amber-400', activeBorder: 'border-amber-500/40 bg-amber-500/12' },
        { id: 'appforge-cloud', label: t.appforgeCloud, icon: Cloud, color: 'text-sky-400', activeBorder: 'border-sky-500/40 bg-sky-500/12' },
        { id: 'ai-dev-copilot', label: t.aiCopilot, icon: Cpu, color: 'text-indigo-400', activeBorder: 'border-indigo-500/40 bg-indigo-500/12' },
        { id: 'music-studio', label: t.musicStudio, icon: Music, color: 'text-pink-400', activeBorder: 'border-pink-500/40 bg-pink-500/12' },
        { id: 'movie-studio', label: t.movieStudio, icon: Film, color: 'text-rose-400', activeBorder: 'border-rose-500/40 bg-rose-500/12' },
      ],
    },
    {
      title: 'Cyber & Automation',
      titleColor: 'text-amber-400/80',
      items: [
        { id: 'ultra-hub', label: t.ultraHub, icon: Zap, color: 'text-amber-400', activeBorder: 'border-amber-500/40 bg-amber-500/12' },
        { id: 'tools-studio', label: t.toolsStudio, icon: Wrench, color: 'text-orange-400', activeBorder: 'border-orange-500/40 bg-orange-500/12' },
        { id: 'scheduler', label: t.scheduler, icon: Calendar, color: 'text-teal-400', activeBorder: 'border-teal-500/40 bg-teal-500/12' },
        { id: 'integrations', label: t.integrations, icon: Webhook, color: 'text-indigo-400', activeBorder: 'border-indigo-500/40 bg-indigo-500/12' },
        { id: 'dev-sandbox', label: 'Dev Sandbox', icon: Code2, color: 'text-cyan-400', activeBorder: 'border-cyan-500/40 bg-cyan-500/12' },
      ],
    },
    {
      title: 'Ecosystem & Venture',
      titleColor: 'text-violet-400/80',
      items: [
        { id: 'community-academy', label: t.communityAcademy, icon: BookOpen, color: 'text-emerald-400', activeBorder: 'border-emerald-500/40 bg-emerald-500/12' },
        { id: 'business-games-api', label: t.businessGamesApi, icon: Briefcase, color: 'text-violet-400', activeBorder: 'border-violet-500/40 bg-violet-500/12' },
        { id: 'terms-rules', label: 'Terms & Rules', icon: ShieldCheck, color: 'text-rose-400', activeBorder: 'border-rose-500/40 bg-rose-500/12' },
      ],
    },
    {
      title: 'System & Core',
      titleColor: 'text-rose-400/80',
      items: [
        { id: 'broadcast', label: t.broadcastLogs, icon: Megaphone, color: 'text-orange-400', activeBorder: 'border-orange-500/40 bg-orange-500/12' },
        { id: 'ai', label: t.aiEngine, icon: Bot, color: 'text-indigo-400', activeBorder: 'border-indigo-500/40 bg-indigo-500/12' },
        { id: 'settings', label: t.settings, icon: Settings, color: 'text-slate-300', activeBorder: 'border-slate-400/40 bg-slate-500/12' },
        ...(isAdmin
          ? [{ id: 'admin' as DashboardTab, label: t.adminPanel, icon: Users, color: 'text-pink-400', activeBorder: 'border-pink-500/40 bg-pink-500/12' }]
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
      ? 'text-cyan-400'
      : botState?.status === 'reconnecting' ||
          botState?.status === 'connecting' ||
          botState?.status === 'pairing_required'
        ? 'text-amber-400'
        : 'text-slate-400';

  const cycleAccent = () => {
    const idx = ACCENT_THEMES.findIndex((a) => a.id === accentTheme);
    const next = ACCENT_THEMES[(idx + 1) % ACCENT_THEMES.length];
    setAccentTheme(next.id);
    setBannerNotice({ type: 'success', text: `Palette switched to ${next.label}.` });
  };

  const renderNavGroups = (onPick?: () => void) => (
    <div className="space-y-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.title} className="space-y-1">
          <p className={`px-3 text-[10px] font-mono uppercase tracking-wider ${group.titleColor}`}>
            {group.title}
          </p>
          {group.items.map((item) => {
            const Icon = item.icon;
            const selected = activeTab === item.id;
            const waUnreadTotal = waChats.reduce((acc, c) => acc + (c.unreadCount || 0), 0);
            const dynamicLabel =
              item.id === 'whatsapp-web' && waUnreadTotal > 0
                ? `${item.label} (${waUnreadTotal})`
                : item.id === 'commands' && botState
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
                className={`w-full h-10 px-3 rounded-lg flex items-center gap-3 text-sm font-medium transition-all whitespace-nowrap cursor-pointer ${
                  selected
                    ? `${item.activeBorder} border text-white`
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    selected ? item.color : `${item.color} opacity-75`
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
      <div className="min-h-screen text-[#F1F5F9] flex flex-col">
        <div className="spectrum-top-strip sticky top-0 z-50" aria-hidden="true" />
        <div className="flex flex-1">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex md:w-[268px] md:flex-col md:fixed md:inset-y-0 md:top-[2px] bg-[#070B16]/95 backdrop-blur-xl border-r border-white/[0.08]">
          <div className="h-16 px-5 flex items-center gap-3 border-b border-white/[0.06] shrink-0">
            <div className="w-8 h-8 rounded-lg overflow-hidden bg-[#151D2C] border border-indigo-400/35 shrink-0 flex items-center justify-center">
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
            <span className="font-display font-bold text-sm tracking-tight spectrum-text truncate">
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
            {!isAdmin && authStatus.user?.plan === 'trial' && (
              <div className="text-[11px] font-mono text-amber-300/90 flex items-center justify-between tabular-nums">
                <span>10-Day Free Trial</span>
                <span>{authStatus.user.daysRemaining ?? 10}d left</span>
              </div>
            )}
            {!isAdmin && authStatus.user?.plan === 'pro' && (
              <div className="text-[11px] font-mono text-fuchsia-300">
                Pro Membership Active
              </div>
            )}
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
              <div className="p-4 border-t border-white/[0.06] space-y-2">
                <PWAInstallButton compact />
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

          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-8 max-w-[1320px] w-full mx-auto space-y-6">
            {isAdmin && maintenanceActive && (
              <div
                role="status"
                className="p-3.5 rounded-lg border border-amber-500/40 bg-amber-500/12 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <strong className="uppercase tracking-wider mr-2 font-mono text-amber-300">
                    Maintenance Mode Active
                  </strong>
                  <span>Standard user access is currently paused. Admins retain full control.</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  className="px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-amber-200 font-medium cursor-pointer"
                >
                  Manage in Admin
                </button>
              </div>
            )}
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
                    userPlan={authStatus.user?.plan}
                    daysRemaining={authStatus.user?.daysRemaining}
                    trialExpiresAt={authStatus.user?.trialExpiresAt}
                    slogan={t.slogan}
                    onConnect={handleConnect}
                    onDisconnect={handleDisconnect}
                    onUpdateConfig={handleUpdateConfig}
                    onNavigate={setActiveTab}
                    onRunCommand={handleRunCommand}
                    onTestSelfChat={() =>
                      apiFetch<{
                        ok: boolean;
                        selfJid: string;
                        latencyMs: number;
                        batteryLevel: number | null;
                        phonePlugged: boolean | null;
                      }>('/api/bot/test-self', { method: 'POST' })
                    }
                  />
                )}

                {activeTab === 'whatsapp-web' && (
                  <WhatsAppWebTab
                    state={botState}
                    chats={waChats}
                    messagesByChat={waMessagesByChat}
                    apiFetch={apiFetch}
                    onOpenPairing={() => setActiveTab('pairing')}
                    onChatsSynced={(nextChats) => setWaChats(nextChats)}
                    onMessagesLoaded={(chatJid, msgs) => {
                      setWaMessagesByChat((prev) => ({ ...prev, [chatJid]: msgs }));
                      setWaChats((prev) =>
                        prev.map((c) =>
                          c.jid === chatJid ? { ...c, unreadCount: 0 } : c
                        )
                      );
                    }}
                    onMessageOptimistic={(chatJid, msg) => {
                      setWaMessagesByChat((prev) => {
                        const existing = prev[chatJid] || [];
                        if (existing.some((m) => m.id === msg.id)) return prev;
                        return { ...prev, [chatJid]: [...existing, msg] };
                      });
                    }}
                    onEmitPresence={(chatJid, presence) => {
                      socketRef?.emit('wa:presence', { chatJid, presence });
                    }}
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
                    onOpenWhatsAppWeb={() => setActiveTab('whatsapp-web')}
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
                    isAdmin={isAdmin}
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

                {activeTab === 'dev-sandbox' && <WebDevSandboxTab />}

                {activeTab === 'terms-rules' && <TermsRulesTab />}
              </>
            )}

            {/* Platform Footer */}
            <footer className="pt-8 pb-4 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
              <div className="flex flex-wrap items-center gap-2 font-mono">
                <span className="font-semibold spectrum-text">MARISEL-X ULTRA</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span>Multi-Device Companion & AI Cloud Platform</span>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('terms-rules')}
                  className="hover:text-cyan-300 transition-colors cursor-pointer"
                >
                  Rules & Warnings
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('commands')}
                  className="hover:text-violet-300 transition-colors cursor-pointer"
                >
                  Commands
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('dev-sandbox')}
                  className="hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Dev Sandbox
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('pairing')}
                  className="hover:text-pink-300 transition-colors cursor-pointer"
                >
                  Pair Phone
                </button>
              </div>
            </footer>
          </main>
        </div>
        </div>

        {/* Native Mobile Bottom App Dock */}
        <nav
          aria-label="Mobile app navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#070B16]/95 backdrop-blur-xl border-t border-white/[0.1] px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))]"
        >
          <div className="grid grid-cols-5 gap-1">
            {[
              { id: 'overview' as DashboardTab, label: 'Home', icon: LayoutDashboard, color: 'text-cyan-400' },
              { id: 'whatsapp-web' as DashboardTab, label: 'Chats', icon: MessageSquare, color: 'text-emerald-400', badge: waChats.reduce((a, c) => a + (c.unreadCount || 0), 0) },
              { id: 'ai-sandbox' as DashboardTab, label: 'AI', icon: Sparkles, color: 'text-amber-400' },
              { id: 'music-studio' as DashboardTab, label: 'Music', icon: Music, color: 'text-pink-400' },
            ].map((dock) => {
              const Icon = dock.icon;
              const isSelected = activeTab === dock.id;
              return (
                <button
                  key={dock.id}
                  type="button"
                  onClick={() => setActiveTab(dock.id)}
                  className={`relative flex flex-col items-center justify-center py-1.5 rounded-xl transition-colors cursor-pointer ${
                    isSelected ? 'bg-white/[0.08]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <div className="relative">
                    <Icon className={`w-5 h-5 ${isSelected ? dock.color : 'text-slate-400'}`} />
                    {dock.badge && dock.badge > 0 ? (
                      <span className="absolute -top-1 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-emerald-500 text-[9px] font-mono font-bold text-slate-950 flex items-center justify-center">
                        {dock.badge > 99 ? '99+' : dock.badge}
                      </span>
                    ) : null}
                  </div>
                  <span className={`text-[10px] mt-0.5 font-medium ${isSelected ? 'text-white' : 'text-slate-400'}`}>
                    {dock.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex flex-col items-center justify-center py-1.5 rounded-xl text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <LayoutGrid className="w-5 h-5 text-violet-400" />
              <span className="text-[10px] mt-0.5 font-medium">Apps</span>
            </button>
          </div>
        </nav>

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

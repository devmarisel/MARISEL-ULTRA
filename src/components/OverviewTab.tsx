import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Battery,
  BatteryCharging,
  Bookmark,
  BookmarkPlus,
  BookOpen,
  Briefcase,
  Check,
  Cloud,
  Cpu,
  Eye,
  Film,
  Image as ImageIcon,
  Music,
  Play,
  Power,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Users,
  Wrench,
  X,
  Zap,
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
  CommandMediaAttachment,
  DashboardTab,
} from '../types';
import { CommandMediaCard } from './CommandMediaCard';

interface OverviewTabProps {
  state: BotRuntimeState;
  logs: ActivityLogEntry[];
  actionBusy: boolean;
  isAdmin?: boolean;
  pendingApprovalsCount?: number;
  userEmail?: string;
  userPlan?: 'trial' | 'pro' | 'unlimited';
  daysRemaining?: number;
  trialExpiresAt?: string | null;
  slogan?: string;
  onConnect: () => Promise<void>;
  onDisconnect: (clearSession: boolean) => Promise<void>;
  onUpdateConfig: (patch: Partial<BotConfig>) => Promise<void>;
  onNavigate: (tab: DashboardTab) => void;
  onRunCommand?: (commandLine: string) => Promise<{
    commandName: string;
    outputs: string[];
    durationMs: number;
    media?: CommandMediaAttachment;
  }>;
  onTestSelfChat?: () => Promise<{
    ok: boolean;
    selfJid: string;
    latencyMs: number;
    batteryLevel: number | null;
    phonePlugged: boolean | null;
  }>;
}

const HERO_BANNER = '/assets/images/marisel_hero_architectural_1796323759843.jpg';
const APPFORGE_BANNER = '/assets/images/marisel_appforge_nexus_1796323759603.jpg';
const CYBERLAB_BANNER = '/assets/images/marisel_cyberlab_shield_1796323759687.jpg';
const MUSIC_BANNER = '/assets/images/music_studio_cover.jpg';

const BAR_SPECTRUM = [
  '#22d3ee',
  '#a78bfa',
  '#f472b6',
  '#fbbf24',
  '#34d399',
  '#fb7185',
];

export function OverviewTab({
  state,
  logs,
  actionBusy,
  isAdmin = false,
  pendingApprovalsCount = 0,
  userEmail,
  userPlan = 'trial',
  daysRemaining = 10,
  trialExpiresAt,
  slogan,
  onConnect,
  onDisconnect,
  onUpdateConfig,
  onNavigate,
  onRunCommand,
  onTestSelfChat,
}: OverviewTabProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [quickCmd, setQuickCmd] = useState('buttons');
  const [cmdRunning, setCmdRunning] = useState(false);
  const [cmdOutput, setCmdOutput] = useState<{
    commandName: string;
    outputs: string[];
    durationMs: number;
    media?: CommandMediaAttachment;
  } | null>(null);
  const [cmdError, setCmdError] = useState<string | null>(null);
  const [pingBusy, setPingBusy] = useState(false);
  const [pingStatus, setPingStatus] = useState<string | null>(null);
  const [pinnedTabs, setPinnedTabs] = useState<Array<{ id: DashboardTab; label: string }>>(() => {
    try {
      const raw = localStorage.getItem('marisel_pinned_tabs_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Array<{ id: DashboardTab; label: string }>;
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [
      { id: 'whatsapp-web', label: 'WhatsApp Web' },
      { id: 'ai-sandbox', label: 'AI Sandbox' },
      { id: 'appforge-cloud', label: 'AppForge' },
      { id: 'music-studio', label: 'Music Studio' },
    ];
  });
  const [pinSelect, setPinSelect] = useState<DashboardTab>('tools-studio');
  const telemetryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [telemetryHistory, setTelemetryHistory] = useState<
    Array<{ rx: number; tx: number; cmd: number; time: string }>
  >(() => [
    {
      rx: state.stats.messagesReceived,
      tx: state.stats.messagesSent,
      cmd: state.stats.commandsUsed,
      time: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    },
  ]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const sample = {
      rx: state.stats.messagesReceived,
      tx: state.stats.messagesSent,
      cmd: state.stats.commandsUsed,
      time: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    };
    setTelemetryHistory((prev) => [...prev.slice(-29), sample]);
  }, [
    state.stats.messagesReceived,
    state.stats.messagesSent,
    state.stats.commandsUsed,
  ]);

  useEffect(() => {
    const id = setInterval(() => {
      setTelemetryHistory((prev) => [
        ...prev.slice(-29),
        {
          rx: state.stats.messagesReceived,
          tx: state.stats.messagesSent,
          cmd: state.stats.commandsUsed,
          time: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        },
      ]);
    }, 5000);
    return () => clearInterval(id);
  }, [
    state.stats.messagesReceived,
    state.stats.messagesSent,
    state.stats.commandsUsed,
  ]);

  useEffect(() => {
    const canvas = telemetryCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 150;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = (height / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const pts =
      telemetryHistory.length >= 2
        ? telemetryHistory
        : [telemetryHistory[0], telemetryHistory[0]];

    const values = pts.flatMap((p) => [p.rx, p.tx, p.cmd]);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const span = Math.max(1, maxVal - minVal);
    const padY = 18;
    const drawH = height - padY * 2;

    const drawSeries = (
      selector: (p: { rx: number; tx: number; cmd: number }) => number,
      stroke: string,
      fillTop: string
    ) => {
      const coords = pts.map((p, i) => {
        const x = (i / Math.max(1, pts.length - 1)) * (width - 16) + 8;
        const norm = (selector(p) - minVal) / span;
        const y = height - padY - norm * drawH;
        return { x, y };
      });

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, fillTop);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.beginPath();
      ctx.moveTo(coords[0].x, height);
      coords.forEach((c) => ctx.lineTo(c.x, c.y));
      ctx.lineTo(coords[coords.length - 1].x, height);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      coords.forEach((c, idx) => {
        if (idx === 0) ctx.moveTo(c.x, c.y);
        else ctx.lineTo(c.x, c.y);
      });
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.stroke();

      const last = coords[coords.length - 1];
      ctx.beginPath();
      ctx.arc(last.x, last.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = stroke;
      ctx.fill();
    };

    drawSeries((p) => p.rx, '#22D3EE', 'rgba(34, 211, 238, 0.22)');
    drawSeries((p) => p.cmd, '#A78BFA', 'rgba(167, 139, 250, 0.16)');
    drawSeries((p) => p.tx, '#FBBF24', 'rgba(251, 191, 36, 0.14)');
  }, [telemetryHistory]);

  const isConnected = state.status === 'connected';
  const sessionUptime = isConnected
    ? formatUptime(state.connectedAt, nowMs)
    : '00:00:00';
  const serverUptime = formatUptime(state.serverStartedAt, nowMs);

  const hasBattery =
    state.batteryLevel !== undefined && state.batteryLevel !== null;
  const batteryPct = hasBattery ? Math.max(0, Math.min(100, Number(state.batteryLevel))) : null;
  const batteryColorClass =
    batteryPct === null
      ? 'text-slate-400'
      : batteryPct >= 50
        ? 'text-cyan-400'
        : batteryPct >= 20
          ? 'text-amber-400'
          : 'text-rose-400';
  const batteryFillClass =
    batteryPct === null
      ? 'bg-slate-600'
      : batteryPct >= 50
        ? 'bg-gradient-to-r from-cyan-400 to-emerald-400'
        : batteryPct >= 20
          ? 'bg-gradient-to-r from-amber-400 to-orange-400'
          : 'bg-gradient-to-r from-rose-500 to-pink-500';

  const statusTextColor =
    state.status === 'connected'
      ? 'text-cyan-400'
      : state.status === 'reconnecting' ||
          state.status === 'connecting' ||
          state.status === 'pairing_required'
        ? 'text-amber-400'
        : 'text-slate-400';

  const topCommands = Object.entries(state.stats.commandUsageByName || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const maxCmdCount = topCommands.length > 0 ? Math.max(1, topCommands[0][1]) : 1;

  const handleQuickRun = async (e: FormEvent) => {
    e.preventDefault();
    if (!onRunCommand || !quickCmd.trim() || cmdRunning) return;
    setCmdRunning(true);
    setCmdError(null);
    try {
      const res = await onRunCommand(quickCmd.trim());
      setCmdOutput(res);
    } catch (err) {
      setCmdError(err instanceof Error ? err.message : 'Command failed.');
    } finally {
      setCmdRunning(false);
    }
  };

  const handleSelfPing = async () => {
    if (!onTestSelfChat || pingBusy) return;
    setPingBusy(true);
    setPingStatus(null);
    try {
      const res = await onTestSelfChat();
      setPingStatus(`Pinged Message Yourself (${res.latencyMs}ms)`);
    } catch (err) {
      setPingStatus(err instanceof Error ? err.message : 'Ping failed');
    } finally {
      setPingBusy(false);
    }
  };

  const savePins = (next: Array<{ id: DashboardTab; label: string }>) => {
    setPinnedTabs(next);
    try {
      localStorage.setItem('marisel_pinned_tabs_v1', JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  };

  const PIN_CATALOG: Array<{ id: DashboardTab; label: string }> = [
    { id: 'whatsapp-web', label: 'WhatsApp Web' },
    { id: 'pairing', label: 'Pair Phone' },
    { id: 'ai-sandbox', label: 'AI Sandbox' },
    { id: 'appforge-cloud', label: 'AppForge' },
    { id: 'ultra-hub', label: 'CyberLab & Hub' },
    { id: 'music-studio', label: 'Music Studio' },
    { id: 'movie-studio', label: 'Movie Cinema' },
    { id: 'tools-studio', label: 'Power Tools' },
    { id: 'vault', label: 'View-Once Vault' },
    { id: 'commands', label: 'Commands' },
    { id: 'dev-sandbox', label: 'Web Dev Lab' },
    { id: 'settings', label: 'Settings' },
  ];

  const handleAddPin = () => {
    if (pinnedTabs.some((p) => p.id === pinSelect)) return;
    const found = PIN_CATALOG.find((p) => p.id === pinSelect);
    if (!found) return;
    savePins([...pinnedTabs.slice(0, 7), found]);
  };

  const handleRemovePin = (id: DashboardTab) => {
    savePins(pinnedTabs.filter((p) => p.id !== id));
  };

  return (
    <div className="space-y-6">
      {/* Architectural Spectrum Hero Command Deck */}
      <section className="relative rounded-2xl overflow-hidden border border-indigo-400/20 bg-[#0A1020]">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-20 pointer-events-none"
          style={{ backgroundImage: `url(${HERO_BANNER})` }}
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(125deg, rgba(6,10,22,0.94) 15%, rgba(28,16,58,0.82) 55%, rgba(12,32,54,0.86) 100%)',
          }}
          aria-hidden="true"
        />

        <div className="relative p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 border-b border-white/[0.08] pb-3.5">
            <span className="font-semibold spectrum-text">
              {slogan || 'One Platform. Every Technology. Infinite Possibilities.'}
            </span>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
              {userPlan === 'unlimited' || isAdmin ? (
                <span className="text-emerald-300 font-semibold">
                  Unlimited Admin Plan
                </span>
              ) : userPlan === 'pro' ? (
                <span className="text-fuchsia-300 font-semibold">
                  Pro Member Active
                </span>
              ) : (
                <span
                  className="text-amber-300 font-semibold tabular-nums"
                  title={
                    trialExpiresAt
                      ? `Trial ends ${new Date(trialExpiresAt).toLocaleDateString()}`
                      : undefined
                  }
                >
                  10-Day Free Trial · {daysRemaining}d left
                </span>
              )}
              {userEmail && (
                <>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="text-sky-300/90">{userEmail}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className={`font-semibold ${statusTextColor}`}>
                  WhatsApp {getStatusLabel(state.status)}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-violet-300 font-mono">
                  Prefix {state.config.prefix}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-amber-300 font-mono">
                  {state.totalCommandsCount} Commands Loaded
                </span>
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {isConnected
                  ? `${state.botPushName || state.config.botName} (${formatPhoneDisplay(state.botPhone)})`
                  : state.pairingCode
                    ? `Awaiting Device Link (${state.pairingCode})`
                    : state.hasSession
                      ? 'Saved Multi-Device Session Ready'
                      : 'Connect Your WhatsApp Account'}
              </h2>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                <span>
                  Session Uptime{' '}
                  <strong className="font-mono text-cyan-300 font-medium">
                    {sessionUptime}
                  </strong>
                </span>
                <span className="text-slate-700" aria-hidden="true">·</span>
                <span>
                  Server Uptime{' '}
                  <strong className="font-mono text-violet-300 font-medium">
                    {serverUptime}
                  </strong>
                </span>
                <span className="text-slate-700" aria-hidden="true">·</span>
                <span>
                  Owner{' '}
                  <strong className="text-pink-300 font-medium">
                    {state.config.ownerName}
                    {state.config.ownerNumber ? ` (+${state.config.ownerNumber})` : ''}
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
                  className="h-10 px-4 rounded-lg mx-accent-btn disabled:opacity-50 text-sm font-semibold flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Reconnect Session</span>
                </button>
              )}

              {!isConnected && (
                <button
                  type="button"
                  onClick={() => onNavigate('pairing')}
                  className="h-10 px-4 rounded-lg mx-accent-btn text-sm font-semibold flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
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
                  className="h-10 px-4 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-amber-400/25 text-slate-200 text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                  className="h-10 px-4 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Logout & Clear Session
                </button>
              )}
            </div>
          </div>

          {state.lastError && (
            <div className="pt-4 border-t border-white/[0.06] text-xs text-rose-300">
              Last notice: {state.lastError}
            </div>
          )}
        </div>
      </section>

      {isAdmin && (
        <section className="rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#0B1120] border-pink-500/25">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 bg-pink-500/15 text-pink-400 border border-pink-500/30">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                Super Admin Panel · Users, Firewall & Telemetry
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {pendingApprovalsCount > 0
                  ? `${pendingApprovalsCount} legacy pending record${pendingApprovalsCount === 1 ? '' : 's'} · All new sign-ups activate automatically.`
                  : 'Manage accounts, roles, IP firewall rules, audit logs, and global announcements.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="h-10 px-4 rounded-lg mx-accent-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open Admin Panel</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* Connected Phone & Live Baileys Battery Telemetry */}
      <section className="bg-[#0B1120] border border-cyan-500/20 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500/20 via-indigo-500/20 to-violet-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
            <Smartphone className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-white">
                Connected Phone Telemetry
              </h3>
              <span className="text-slate-600 text-xs" aria-hidden="true">·</span>
              <span className={`text-xs font-mono font-medium ${isConnected ? 'text-cyan-400' : 'text-slate-400'}`}>
                {isConnected ? 'Linked Active' : 'Offline'}
              </span>
              <span className="text-slate-600 text-xs" aria-hidden="true">·</span>
              <span className="text-xs font-mono text-violet-300">
                {state.devicePlatform || 'Multi-Device'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1 font-mono">
              {state.botPhone ? `+${state.botPhone}` : 'No phone linked'}
              {state.botPushName ? ` · ${state.botPushName}` : ''}
              {state.lastLatencyMs ? ` · ${state.lastLatencyMs}ms ping` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-4 py-2.5 rounded-xl bg-[#070B14] border border-white/[0.08] flex items-center gap-3">
            {state.phonePlugged ? (
              <BatteryCharging className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Battery className={`w-4 h-4 ${batteryColorClass} shrink-0`} />
            )}
            <div>
              <p className="text-[10px] text-slate-400 uppercase font-mono">Battery Level</p>
              <p className={`text-sm font-mono font-semibold tabular-nums ${batteryColorClass}`}>
                {batteryPct !== null ? `${batteryPct}%` : 'Awaiting Sync'}
              </p>
            </div>
            <div className="w-10 h-4 rounded border border-white/20 p-0.5 flex items-center">
              <div
                className={`h-full rounded-xs transition-all ${batteryFillClass}`}
                style={{ width: `${batteryPct !== null ? Math.max(6, batteryPct) : 0}%` }}
              />
            </div>
          </div>

          <div className="px-4 py-2.5 rounded-xl bg-[#070B14] border border-white/[0.08]">
            <p className="text-[10px] text-slate-400 uppercase font-mono">Power Source</p>
            <p className="text-xs font-mono font-medium text-slate-200 mt-0.5">
              {state.phonePlugged === true
                ? 'Charging (Plugged)'
                : state.phonePlugged === false
                  ? 'Battery (Unplugged)'
                  : 'Pending Device Event'}
            </p>
          </div>

          {onTestSelfChat && (
            <button
              type="button"
              disabled={!isConnected || pingBusy}
              onClick={() => void handleSelfPing()}
              className="h-10 px-3.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-45 border border-cyan-400/30 text-xs font-medium text-cyan-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {pingStatus ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Send className="w-3.5 h-3.5 text-cyan-400" />
              )}
              <span>{pingBusy ? 'Pinging...' : pingStatus || 'Test Self-Chat'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('terms-rules')}
            className="h-10 px-3.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/30 text-xs font-medium text-indigo-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
            <span>Rules & Terms</span>
          </button>
        </div>
      </section>

      {/* Quick Pinned Workspace Bookmarks */}
      <section className="bg-[#0B1120] border border-white/[0.08] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5 mr-1">
            <Bookmark className="w-3.5 h-3.5 text-amber-400" />
            <span>Pinned</span>
          </span>
          {pinnedTabs.map((pin) => (
            <div
              key={pin.id}
              className="inline-flex items-center rounded-lg bg-[#121A2F] border border-white/[0.08] text-xs"
            >
              <button
                type="button"
                onClick={() => onNavigate(pin.id)}
                className="px-2.5 py-1 text-slate-200 hover:text-cyan-300 transition-colors cursor-pointer"
              >
                {pin.label}
              </button>
              <button
                type="button"
                aria-label={`Unpin ${pin.label}`}
                onClick={() => handleRemovePin(pin.id)}
                className="pr-2 text-slate-500 hover:text-rose-400 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <select
            value={pinSelect}
            onChange={(e) => setPinSelect(e.target.value as DashboardTab)}
            aria-label="Choose workspace to pin"
            className="h-8 rounded-lg bg-[#070B14] border border-white/[0.1] px-2.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
          >
            {PIN_CATALOG.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddPin}
            className="h-8 px-2.5 rounded-lg bg-[#151D2C] hover:bg-[#1E2940] border border-white/[0.1] text-xs text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-amber-400" />
            <span>Pin</span>
          </button>
        </div>
      </section>

      {/* 4-Column Multi-Hue Tabular Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 spatial-surface rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-white/[0.07] tabular-nums">
        <div className="p-5">
          <p className="text-xs font-medium text-cyan-300">Messages Received</p>
          <p className="mt-2 text-2xl font-semibold font-mono text-white">
            {state.stats.messagesReceived.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono">
            {state.knownChatsCount} active chats ·{' '}
            {state.stats.messagesSent.toLocaleString()} sent
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-violet-300">Commands Executed</p>
          <p className="mt-2 text-2xl font-semibold font-mono text-white">
            {state.stats.commandsUsed.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono">
            {state.totalCommandsCount.toLocaleString()} registered handlers
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-fuchsia-300">View-Once Recovered</p>
          <p className="mt-2 text-2xl font-semibold font-mono text-white">
            {state.stats.viewOnceRecovered.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono">
            {state.vaultCount} in vault · {state.stats.deletedRecovered} anti-delete
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-amber-300">Gemini AI Replies</p>
          <p className="mt-2 text-2xl font-semibold font-mono text-white">
            {state.stats.aiReplies.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono">
            {state.config.aiEnabled ? state.config.aiModel : 'Engine disabled'}
          </p>
        </div>
      </section>

      {/* Flagship Studio Showcase Grid */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            tab: 'appforge-cloud' as DashboardTab,
            title: 'AppForge & Cloud',
            meta: 'AI Website Builder · Private Storage',
            desc: 'Build responsive HTML/JS apps with Gemini, preview live, and sync versioned cloud workspaces.',
            image: APPFORGE_BANNER,
            icon: Cloud,
            accentText: 'text-sky-400',
            hoverBorder: 'hover:border-sky-400/45',
          },
          {
            tab: 'ultra-hub' as DashboardTab,
            title: 'Ethical CyberLab & Hub',
            meta: 'Security Audits · Temp Inbox · 56 Tools',
            desc: 'Analyze TLS certificates, DNS SPF/DMARC, security headers, temp OTP mail, and acoustic beat pads.',
            image: CYBERLAB_BANNER,
            icon: Zap,
            accentText: 'text-amber-400',
            hoverBorder: 'hover:border-amber-400/45',
          },
          {
            tab: 'music-studio' as DashboardTab,
            title: 'Music & Media Studio',
            meta: 'Full Tracks · Cover Art · Inline Play',
            desc: 'Stream full-length audio with real-time EQ, cover art, lyrics, and WhatsApp .play integration.',
            image: MUSIC_BANNER,
            icon: Music,
            accentText: 'text-pink-400',
            hoverBorder: 'hover:border-pink-400/45',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.tab}
              type="button"
              onClick={() => onNavigate(card.tab)}
              className={`group text-left rounded-2xl overflow-hidden border border-white/[0.08] ${card.hoverBorder} bg-[#0B1120] transition-colors cursor-pointer flex flex-col`}
            >
              <div className="relative h-36 w-full overflow-hidden">
                <img
                  src={card.image}
                  alt={card.title}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-[#0B1120] via-[#0B1120]/40 to-transparent"
                  aria-hidden="true"
                />
                <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between">
                  <span className={`text-[11px] font-mono ${card.accentText}`}>{card.meta}</span>
                  <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-white transition-colors" />
                </div>
              </div>
              <div className="p-4 space-y-1.5 flex-1">
                <p className="text-base font-display font-semibold text-white flex items-center gap-2">
                  <Icon className={`w-4 h-4 ${card.accentText} shrink-0`} />
                  <span>{card.title}</span>
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">{card.desc}</p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Secondary Ecosystem Launchers */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            tab: 'ai-sandbox' as DashboardTab,
            label: 'Marisel AI',
            sub: 'Gemini Chat & Tools',
            icon: Sparkles,
            color: 'text-amber-400',
            borderHover: 'hover:border-amber-400/40',
          },
          {
            tab: 'community-academy' as DashboardTab,
            label: 'Academy & Market',
            sub: 'Courses, Forum, Kits',
            icon: BookOpen,
            color: 'text-emerald-400',
            borderHover: 'hover:border-emerald-400/40',
          },
          {
            tab: 'business-games-api' as DashboardTab,
            label: 'Business & APIs',
            sub: 'Invoices, Games, v1',
            icon: Briefcase,
            color: 'text-violet-400',
            borderHover: 'hover:border-violet-400/40',
          },
          {
            tab: 'movie-studio' as DashboardTab,
            label: 'Movie Cinema',
            sub: 'In-Web 1080p MP4',
            icon: Film,
            color: 'text-rose-400',
            borderHover: 'hover:border-rose-400/40',
          },
          {
            tab: 'tools-studio' as DashboardTab,
            label: 'Power Tools',
            sub: 'Dev & Encoders',
            icon: Wrench,
            color: 'text-cyan-400',
            borderHover: 'hover:border-cyan-400/40',
          },
          {
            tab: 'ai-dev-copilot' as DashboardTab,
            label: 'AI Dev Copilot',
            sub: 'Architect & Debug',
            icon: Cpu,
            color: 'text-indigo-400',
            borderHover: 'hover:border-indigo-400/40',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.tab}
              type="button"
              onClick={() => onNavigate(item.tab)}
              className={`text-left p-4 rounded-xl bg-[#0B1120] hover:bg-[#121A2F] border border-white/[0.08] ${item.borderHover} transition-colors cursor-pointer group`}
            >
              <div className="flex items-center justify-between">
                <Icon className={`w-4 h-4 ${item.color}`} />
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-200 transition-colors" />
              </div>
              <p className="mt-3 text-sm font-medium text-white truncate">{item.label}</p>
              <p className="mt-0.5 text-[11px] text-slate-400 font-mono truncate">{item.sub}</p>
            </button>
          );
        })}
      </section>

      {/* Live Canvas Multi-Spectrum Session Telemetry Waveform */}
      <section className="spatial-surface rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">
              Live Session Telemetry Stream
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums text-slate-400">
            <span className="flex items-center gap-1.5 text-cyan-300">
              <span className="w-2 h-2 rounded-xs bg-cyan-400" />
              Inbound ({state.stats.messagesReceived})
            </span>
            <span className="flex items-center gap-1.5 text-violet-300">
              <span className="w-2 h-2 rounded-xs bg-violet-400" />
              Commands ({state.stats.commandsUsed})
            </span>
            <span className="flex items-center gap-1.5 text-amber-300">
              <span className="w-2 h-2 rounded-xs bg-amber-400" />
              Outbound ({state.stats.messagesSent})
            </span>
            <span className="text-slate-500">{telemetryHistory.length} samples</span>
          </div>
        </div>
        <div className="rounded-xl bg-[#060A15] border border-white/[0.06] p-2">
          <canvas ref={telemetryCanvasRef} className="w-full h-[140px] block" />
        </div>
      </section>

      {/* Inline Quick Command Runner & Top Command Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {onRunCommand && (
          <section className="lg:col-span-6 bg-[#0B1120] border border-white/[0.08] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-cyan-400" />
                <span>Quick Command Runner</span>
              </h3>
              <span className="text-xs text-violet-300 font-mono">
                Prefix {state.config.prefix}
              </span>
            </div>

            <form onSubmit={handleQuickRun} className="flex gap-2">
              <input
                type="text"
                value={quickCmd}
                onChange={(e) => setQuickCmd(e.target.value)}
                placeholder={`Try ${state.config.prefix}buttons, ${state.config.prefix}phone, or ${state.config.prefix}play`}
                className="flex-1 h-10 bg-[#070B14] border border-white/[0.09] rounded-lg px-3.5 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                disabled={cmdRunning || !quickCmd.trim()}
                className="h-10 px-4 rounded-lg mx-accent-btn disabled:opacity-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{cmdRunning ? 'Running...' : 'Run'}</span>
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {['buttons', 'phone', 'rules', 'ping', 'shield'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setQuickCmd(preset)}
                  className="px-2.5 py-1 rounded-md bg-[#121A2F] hover:bg-[#1A2542] border border-white/[0.08] text-[11px] font-mono text-slate-300 hover:text-cyan-300 transition-colors cursor-pointer"
                >
                  {state.config.prefix}
                  {preset}
                </button>
              ))}
            </div>

            {cmdError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
                {cmdError}
              </div>
            )}

            {cmdOutput && (
              <div className="p-3.5 rounded-lg bg-[#070B14] border border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span className="text-cyan-300">
                    {state.config.prefix}
                    {cmdOutput.commandName}
                  </span>
                  <span className="text-amber-300">{cmdOutput.durationMs}ms</span>
                </div>
                <pre className="text-xs text-slate-200 whitespace-pre-wrap font-mono max-h-40 overflow-y-auto">
                  {cmdOutput.outputs.join('\n') || 'Executed cleanly.'}
                </pre>
                {cmdOutput.media && <CommandMediaCard media={cmdOutput.media} />}
              </div>
            )}
          </section>
        )}

        <section
          className={`${
            onRunCommand ? 'lg:col-span-6' : 'lg:col-span-12'
          } bg-[#0B1120] border border-white/[0.08] rounded-xl p-6 space-y-4`}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-violet-400" />
              <span>Top Command Telemetry</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('commands')}
              className="text-xs text-slate-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
            >
              <span>All {state.totalCommandsCount}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {topCommands.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Run commands from WhatsApp or the Quick Runner to populate command usage telemetry.
            </p>
          ) : (
            <div className="space-y-3">
              {topCommands.map(([name, count], idx) => {
                const pct = Math.max(6, Math.round((count / maxCmdCount) * 100));
                const barHex = BAR_SPECTRUM[idx % BAR_SPECTRUM.length];
                return (
                  <div key={name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-slate-200">
                        {state.config.prefix}
                        {name}
                      </span>
                      <span style={{ color: barHex }}>{count}</span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-[#070B14] overflow-hidden">
                      <div
                        className="h-full rounded transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: barHex,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Two-Column Split: Quick Controls + Live Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-[#0B1120] border border-white/[0.08] rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">Bot Controls</h3>
            <button
              type="button"
              onClick={() => onNavigate('vault')}
              className="text-xs text-slate-400 hover:text-fuchsia-300 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>View-Once Vault</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-white/[0.06]">
            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-fuchsia-400" />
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
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  state.config.autoViewOnce
                    ? 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/35'
                    : 'bg-[#151D2C] text-slate-400 border-white/[0.08]'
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
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  state.config.antiDelete
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                    : 'bg-[#151D2C] text-slate-400 border-white/[0.08]'
                }`}
              >
                {state.config.antiDelete ? 'Active' : 'Off'}
              </button>
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-100">Gemini AI Engine</p>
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
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  state.config.aiEnabled
                    ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                    : 'bg-[#151D2C] text-slate-400 border-white/[0.08]'
                }`}
              >
                {state.config.aiEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-violet-400" />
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
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  state.config.aiChatbotGlobal
                    ? 'bg-violet-500/15 text-violet-300 border-violet-500/35'
                    : 'bg-[#151D2C] text-slate-400 border-white/[0.08]'
                }`}
              >
                {state.config.aiChatbotGlobal ? 'Active' : 'Off'}
              </button>
            </div>

            <div className="pt-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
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
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  state.config.menuImageEnabled
                    ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                    : 'bg-[#151D2C] text-slate-400 border-white/[0.08]'
                }`}
              >
                {state.config.menuImageEnabled ? 'Attached' : 'Text Only'}
              </button>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 bg-[#0B1120] border border-white/[0.08] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-white">Recent Activity</h3>
            <button
              type="button"
              onClick={() => onNavigate('broadcast')}
              className="text-xs text-slate-400 hover:text-cyan-300 flex items-center gap-1 transition-colors cursor-pointer"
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
                    ? 'text-rose-400'
                    : entry.level === 'warn'
                      ? 'text-amber-400'
                      : entry.level === 'success'
                        ? 'text-cyan-400'
                        : 'text-violet-300';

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
                      <span className="text-slate-200 break-words">{entry.message}</span>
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

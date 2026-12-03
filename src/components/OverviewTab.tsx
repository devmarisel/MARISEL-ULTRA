import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Briefcase,
  Cloud,
  Cpu,
  Eye,
  Film,
  Image as ImageIcon,
  Music,
  Play,
  Power,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Terminal,
  Users,
  Wrench,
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
}

const HERO_BANNER = '/assets/images/marisel_hero_architectural_1796323759843.jpg';
const APPFORGE_BANNER = '/assets/images/marisel_appforge_nexus_1796323759603.jpg';
const CYBERLAB_BANNER = '/assets/images/marisel_cyberlab_shield_1796323759687.jpg';
const MUSIC_BANNER = '/assets/images/music_studio_cover.jpg';

export function OverviewTab({
  state,
  logs,
  actionBusy,
  isAdmin = false,
  pendingApprovalsCount = 0,
  userEmail,
  slogan,
  onConnect,
  onDisconnect,
  onUpdateConfig,
  onNavigate,
  onRunCommand,
}: OverviewTabProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [quickCmd, setQuickCmd] = useState('ping');
  const [cmdRunning, setCmdRunning] = useState(false);
  const [cmdOutput, setCmdOutput] = useState<{
    commandName: string;
    outputs: string[];
    durationMs: number;
    media?: CommandMediaAttachment;
  } | null>(null);
  const [cmdError, setCmdError] = useState<string | null>(null);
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

    const accentHex =
      getComputedStyle(document.documentElement)
        .getPropertyValue('--accent-primary')
        .trim() || '#10B981';

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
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
      fillAlpha: string
    ) => {
      const coords = pts.map((p, i) => {
        const x = (i / Math.max(1, pts.length - 1)) * (width - 16) + 8;
        const norm = (selector(p) - minVal) / span;
        const y = height - padY - norm * drawH;
        return { x, y };
      });

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, fillAlpha);
      grad.addColorStop(1, 'rgba(16, 185, 129, 0)');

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

    drawSeries((p) => p.rx, accentHex, 'rgba(16, 185, 129, 0.20)');
    drawSeries((p) => p.cmd, '#38BDF8', 'rgba(56, 189, 248, 0.14)');
  }, [telemetryHistory]);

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

  return (
    <div className="space-y-6">
      {/* Architectural Hero Command Deck */}
      <section className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#090F1B]">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-20 pointer-events-none"
          style={{ backgroundImage: `url(${HERO_BANNER})` }}
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#070B13] via-[#070B13]/90 to-[#070B13]/70 pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 border-b border-white/[0.07] pb-3.5">
            <span className="font-medium mx-accent-text">
              {slogan || 'One Platform. Every Technology. Infinite Possibilities.'}
            </span>
            {userEmail && (
              <span className="font-mono text-[11px] text-slate-400">
                Account · {userEmail}
              </span>
            )}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotColor}`} aria-hidden="true" />
                <span className={`font-medium ${statusTextColor}`}>
                  WhatsApp {getStatusLabel(state.status)}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-400 font-mono">
                  Prefix {state.config.prefix}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-400 font-mono">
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
                  <strong className="font-mono text-slate-200 font-medium">
                    {sessionUptime}
                  </strong>
                </span>
                <span className="text-slate-700" aria-hidden="true">·</span>
                <span>
                  Server Uptime{' '}
                  <strong className="font-mono text-slate-200 font-medium">
                    {serverUptime}
                  </strong>
                </span>
                <span className="text-slate-700" aria-hidden="true">·</span>
                <span>
                  Owner{' '}
                  <strong className="text-slate-200 font-medium">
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
                  className="h-10 px-4 rounded-lg mx-accent-btn disabled:opacity-50 text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Reconnect Session</span>
                </button>
              )}

              {!isConnected && (
                <button
                  type="button"
                  onClick={() => onNavigate('pairing')}
                  className="h-10 px-4 rounded-lg mx-accent-btn text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                  className="h-10 px-4 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.1] text-slate-200 text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                  className="h-10 px-4 rounded-lg bg-red-500/12 hover:bg-red-500/22 border border-red-500/28 text-red-300 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Logout & Clear Session
                </button>
              )}
            </div>
          </div>

          {state.lastError && (
            <div className="pt-4 border-t border-white/[0.06] text-xs text-red-300">
              Last notice: {state.lastError}
            </div>
          )}
        </div>
      </section>

      {isAdmin && (
        <section className="rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#0B121E] border-white/[0.08]">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 mx-accent-soft mx-accent-text border">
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
            className="h-10 px-4 rounded-lg mx-accent-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open Admin Panel</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* 4-Column Tabular Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 spatial-surface rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06] tabular-nums">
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
            {state.vaultCount} in vault · {state.stats.deletedRecovered} anti-delete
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
          },
          {
            tab: 'ultra-hub' as DashboardTab,
            title: 'Ethical CyberLab & Hub',
            meta: 'Security Audits · Temp Inbox · 56 Tools',
            desc: 'Analyze TLS certificates, DNS SPF/DMARC, security headers, temp OTP mail, and acoustic beat pads.',
            image: CYBERLAB_BANNER,
            icon: Zap,
          },
          {
            tab: 'music-studio' as DashboardTab,
            title: 'Music & Media Studio',
            meta: 'Full Tracks · Cover Art · Inline Play',
            desc: 'Stream full-length audio with real-time EQ, cover art, lyrics, and WhatsApp .play integration.',
            image: MUSIC_BANNER,
            icon: Music,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.tab}
              type="button"
              onClick={() => onNavigate(card.tab)}
              className="group text-left rounded-2xl overflow-hidden border border-white/[0.08] hover:border-emerald-500/40 bg-[#0A101C] transition-colors cursor-pointer flex flex-col"
            >
              <div className="relative h-36 w-full overflow-hidden">
                <img
                  src={card.image}
                  alt={card.title}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-[#0A101C] via-[#0A101C]/40 to-transparent"
                  aria-hidden="true"
                />
                <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between">
                  <span className="text-[11px] font-mono mx-accent-text">{card.meta}</span>
                  <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-white transition-colors" />
                </div>
              </div>
              <div className="p-4 space-y-1.5 flex-1">
                <p className="text-base font-display font-semibold text-white flex items-center gap-2">
                  <Icon className="w-4 h-4 mx-accent-text shrink-0" />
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
          },
          {
            tab: 'community-academy' as DashboardTab,
            label: 'Academy & Market',
            sub: 'Courses, Forum, Kits',
            icon: BookOpen,
          },
          {
            tab: 'business-games-api' as DashboardTab,
            label: 'Business & APIs',
            sub: 'Invoices, Games, v1',
            icon: Briefcase,
          },
          {
            tab: 'movie-studio' as DashboardTab,
            label: 'Movie Cinema',
            sub: 'In-Web 1080p MP4',
            icon: Film,
          },
          {
            tab: 'tools-studio' as DashboardTab,
            label: 'Power Tools',
            sub: 'Dev & Encoders',
            icon: Wrench,
          },
          {
            tab: 'ai-dev-copilot' as DashboardTab,
            label: 'AI Dev Copilot',
            sub: 'Architect & Debug',
            icon: Cpu,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.tab}
              type="button"
              onClick={() => onNavigate(item.tab)}
              className="text-left p-4 rounded-xl bg-[#0A101C] hover:bg-[#11192A] border border-white/[0.07] hover:border-white/[0.16] transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <Icon className="w-4 h-4 mx-accent-text" />
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-600 group-hover:text-slate-200 transition-colors" />
              </div>
              <p className="mt-3 text-sm font-medium text-white truncate">{item.label}</p>
              <p className="mt-0.5 text-[11px] text-slate-400 font-mono truncate">{item.sub}</p>
            </button>
          );
        })}
      </section>

      {/* Live Canvas Session Telemetry Waveform */}
      <section className="spatial-surface rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 mx-accent-text" />
            <h3 className="text-sm font-semibold text-white">
              Live Session Telemetry Stream
            </h3>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-mono tabular-nums text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-sm bg-emerald-400" />
              Inbound ({state.stats.messagesReceived})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-sm bg-sky-400" />
              Commands ({state.stats.commandsUsed})
            </span>
            <span className="text-slate-500">{telemetryHistory.length} samples</span>
          </div>
        </div>
        <div className="rounded-xl bg-[#060A13] border border-white/[0.06] p-2">
          <canvas ref={telemetryCanvasRef} className="w-full h-[136px] block" />
        </div>
      </section>

      {/* Inline Quick Command Runner & Top Command Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {onRunCommand && (
          <section className="lg:col-span-6 bg-[#0A101C] border border-white/[0.08] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 mx-accent-text" />
                <span>Quick Command Runner</span>
              </h3>
              <span className="text-xs text-slate-500 font-mono">
                Prefix {state.config.prefix}
              </span>
            </div>

            <form onSubmit={handleQuickRun} className="flex gap-2">
              <input
                type="text"
                value={quickCmd}
                onChange={(e) => setQuickCmd(e.target.value)}
                placeholder={`Try ${state.config.prefix}play Blinding Lights, ${state.config.prefix}ping, or ai hello`}
                className="flex-1 h-10 bg-[#060A13] border border-white/[0.09] rounded-lg px-3.5 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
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

            {cmdError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
                {cmdError}
              </div>
            )}

            {cmdOutput && (
              <div className="p-3.5 rounded-lg bg-[#060A13] border border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span className="mx-accent-text">
                    {state.config.prefix}
                    {cmdOutput.commandName}
                  </span>
                  <span>{cmdOutput.durationMs}ms</span>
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
          } bg-[#0A101C] border border-white/[0.08] rounded-xl p-6 space-y-4`}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 mx-accent-text" />
              <span>Top Command Telemetry</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('commands')}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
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
              {topCommands.map(([name, count]) => {
                const pct = Math.max(6, Math.round((count / maxCmdCount) * 100));
                return (
                  <div key={name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-slate-200">
                        {state.config.prefix}
                        {name}
                      </span>
                      <span className="mx-accent-text">{count}</span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-[#060A13] overflow-hidden">
                      <div
                        className="h-full rounded"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: 'var(--accent-primary)',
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
        <section className="lg:col-span-5 bg-[#0A101C] border border-white/[0.08] rounded-xl p-6 space-y-5">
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
                  <Eye className="w-3.5 h-3.5 mx-accent-text" />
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
                    ? 'mx-accent-soft mx-accent-text'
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
                    ? 'mx-accent-soft mx-accent-text'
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
                    ? 'mx-accent-soft mx-accent-text'
                    : 'bg-[#151D2C] text-slate-400 border-white/[0.08]'
                }`}
              >
                {state.config.aiEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 mx-accent-text" />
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
                    ? 'mx-accent-soft mx-accent-text'
                    : 'bg-[#151D2C] text-slate-400 border-white/[0.08]'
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
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  state.config.menuImageEnabled
                    ? 'mx-accent-soft mx-accent-text'
                    : 'bg-[#151D2C] text-slate-400 border-white/[0.08]'
                }`}
              >
                {state.config.menuImageEnabled ? 'Attached' : 'Text Only'}
              </button>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 bg-[#0A101C] border border-white/[0.08] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-white">Recent Activity</h3>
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

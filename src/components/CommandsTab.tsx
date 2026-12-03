import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  Film,
  Flame,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Layers,
  Music,
  Palette,
  Play,
  RotateCcw,
  Search,
  Shield,
  Sliders,
  Sparkles,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import { formatDuration, formatUptime } from '../lib/format';
import type {
  BotConfig,
  BotRuntimeState,
  CommandCategory,
  CommandItem,
  CommandMediaAttachment,
  MenuStyle,
} from '../types';
import { CommandMediaCard } from './CommandMediaCard';

interface CommandsTabProps {
  state: BotRuntimeState;
  commands: CommandItem[];
  onRunCommand: (commandLine: string) => Promise<{
    commandName: string;
    outputs: string[];
    durationMs: number;
    media?: CommandMediaAttachment;
  }>;
  onUpdateConfig?: (patch: Partial<BotConfig>) => Promise<void>;
}

const MENU_BANNER_SRC = '/assets/images/marisel_menu_banner_1795799723777.jpg';
const BACKUP_BANNER_SRC = '/assets/images/marisel_hero_architectural_1796323759843.jpg';

const CATEGORIES: ReadonlyArray<'All' | CommandCategory> = [
  'All',
  'View-Once',
  'Music & Media',
  'Automation & Plugins',
  'Cyber Security',
  'AI',
  'General',
  'Group',
  'Developer',
  'Converters',
  'Math & Finance',
  'Web & Fun',
  'Owner',
];

const MENU_STYLES: Array<{
  id: MenuStyle;
  label: string;
  badge: string;
  desc: string;
}> = [
  {
    id: 'ultra',
    label: 'Ultra Nexus',
    badge: 'DEFAULT',
    desc: 'Flagship cyber deck with telemetry strip and categorized grid',
  },
  {
    id: 'matrix',
    label: 'Cyber Matrix',
    badge: 'TERMINAL',
    desc: 'Hacker console with ASCII borders and prompt brackets',
  },
  {
    id: 'minimal',
    label: 'Minimal Obsidian',
    badge: 'LIGHTWEIGHT',
    desc: 'Clean editorial typography, lightweight and high-speed',
  },
  {
    id: 'aesthetic',
    label: 'Creative Studio',
    badge: 'VISUAL',
    desc: 'Vibrant visual markers and interactive studio hotkeys',
  },
];

const PAGE_SIZE = 40;

export function CommandsTab({
  state,
  commands,
  onRunCommand,
  onUpdateConfig,
}: CommandsTabProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | CommandCategory>('All');
  const [accessFilter, setAccessFilter] = useState<'all' | 'public' | 'owner'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'usage'>('name');
  const [page, setPage] = useState(1);
  const [bannerError, setBannerError] = useState(false);

  // Menu preview & style switcher state
  const [selectedStyle, setSelectedStyle] = useState<MenuStyle>(
    state.config.menuStyle || 'ultra'
  );
  const [previewCategory, setPreviewCategory] = useState<'all' | CommandCategory>('all');
  const [savingStyle, setSavingStyle] = useState(false);
  const [styleSavedNotice, setStyleSavedNotice] = useState<string | null>(null);
  const [copiedMenu, setCopiedMenu] = useState(false);

  // Command Runner State
  const [cmdInput, setCmdInput] = useState('');
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<{
    commandName: string;
    outputs: string[];
    durationMs: number;
    media?: CommandMediaAttachment;
  } | null>(null);

  // Command Inspector Modal
  const [inspectedCmd, setInspectedCmd] = useState<CommandItem | null>(null);
  const [copiedUsage, setCopiedUsage] = useState(false);

  const prefix = state.config.prefix;

  useEffect(() => {
    if (state.config.menuStyle) {
      setSelectedStyle(state.config.menuStyle);
    }
  }, [state.config.menuStyle]);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { All: commands.length };
    for (const c of commands) {
      map[c.category] = (map[c.category] || 0) + 1;
    }
    return map;
  }, [commands]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = commands.filter((cmd) => {
      if (category !== 'All' && cmd.category !== category) return false;
      if (accessFilter === 'public' && cmd.ownerOnly) return false;
      if (accessFilter === 'owner' && !cmd.ownerOnly) return false;
      if (!q) return true;
      return (
        cmd.name.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        cmd.category.toLowerCase().includes(q) ||
        (cmd.aliases || []).some((a) => a.toLowerCase().includes(q))
      );
    });

    if (sortBy === 'usage') {
      list = [...list].sort((a, b) => b.usageCount - a.usageCount);
    } else {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [commands, search, category, accessFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  const pageItems = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, currentPage]);

  useEffect(() => {
    setPage(1);
  }, [search, category, accessFilter, sortBy]);

  const executeLine = async (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    setRunning(true);
    setRunError(null);
    try {
      const res = await onRunCommand(trimmed);
      setRunResult(res);
    } catch (err) {
      setRunError(
        err instanceof Error ? err.message : 'Unable to execute command.'
      );
    } finally {
      setRunning(false);
    }
  };

  const handleRunSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await executeLine(cmdInput);
  };

  const handleApplyStyle = async (styleToSave: MenuStyle) => {
    if (!onUpdateConfig) return;
    setSavingStyle(true);
    setStyleSavedNotice(null);
    try {
      await onUpdateConfig({ menuStyle: styleToSave });
      setStyleSavedNotice(`Default WhatsApp menu set to ${MENU_STYLES.find((s) => s.id === styleToSave)?.label}.`);
      setTimeout(() => setStyleSavedNotice(null), 3000);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Failed to update style.');
    } finally {
      setSavingStyle(false);
    }
  };

  const handleToggleBanner = async () => {
    if (!onUpdateConfig) return;
    try {
      await onUpdateConfig({
        menuImageEnabled: !state.config.menuImageEnabled,
      });
    } catch {
      // Handled silently
    }
  };

  // Generate realistic menu output matching server styles
  const previewMenuText = useMemo(() => {
    const p = prefix;
    const uptimeStr = state.connectedAt
      ? formatUptime(state.connectedAt, Date.now())
      : formatUptime(state.serverStartedAt, Date.now());
    const owner = state.config.ownerNumber
      ? `${state.config.ownerName} (+${state.config.ownerNumber})`
      : state.config.ownerName;

    const targetCategories =
      previewCategory === 'all'
        ? (CATEGORIES.filter((c) => c !== 'All') as CommandCategory[])
        : [previewCategory];

    if (selectedStyle === 'matrix') {
      const header = [
        `╔════════════════════════════════════════════╗`,
        `║  *MARISEL-X ULTRA // CYBER MATRIX OS*      ║`,
        `╠════════════════════════════════════════════╣`,
        `║ > ROOT_ADMIN : ${owner}`,
        `║ > CALLER_UID : Console Commander`,
        `║ > CMD_PREFIX : [ ${p} ]`,
        `║ > SYS_UPTIME : ${uptimeStr}`,
        `║ > LATENCY    : 0.05s`,
        `║ > HOST_RAM   : [████████░░] 78%`,
        `║ > ACTIVE_MOD : ${commands.length} HANDLERS`,
        `║ > UI_THEME   : Matrix Console`,
        `╚════════════════════════════════════════════╝`,
      ];
      const blocks = targetCategories.map((cat) => {
        const catCmds = commands.filter((c) => c.category === cat);
        const rows: string[] = [];
        for (let i = 0; i < Math.min(catCmds.length, 6); i += 3) {
          const r = catCmds.slice(i, i + 3).map((c) => `${p}${c.name}`).join('   ');
          rows.push(`│ > ${r}`);
        }
        if (catCmds.length > 6) {
          rows.push(`│ > ... +${catCmds.length - 6} more in \`${p}menu ${cat.toLowerCase().split(' ')[0]}\``);
        }
        return `┌──[ ⚡ ${cat.toUpperCase()} :: ${catCmds.length} ]──\n${rows.join('\n')}\n└────────────────────────────────────────────`;
      });
      return `${header.join('\n')}\n... Read more\n\n${blocks.join('\n\n')}\n\n// MARISEL DEV CYBERLAB INFRASTRUCTURE`;
    }

    if (selectedStyle === 'minimal') {
      const header = [
        `*${state.config.botName.toUpperCase()} ULTRA*`,
        `_One Platform. Every Technology. Infinite Possibilities._`,
        ``,
        `• *Owner* : ${owner}`,
        `• *User* : Console Commander`,
        `• *Prefix* : \`${p}\``,
        `• *Commands* : ${commands.length} active`,
        `• *Uptime* : ${uptimeStr} · 0.05s`,
        `• *Style* : Minimal Obsidian`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
      ];
      const blocks = targetCategories.map((cat) => {
        const catCmds = commands.filter((c) => c.category === cat);
        const rows: string[] = [];
        for (let i = 0; i < Math.min(catCmds.length, 8); i += 4) {
          const r = catCmds.slice(i, i + 4).map((c) => `${p}${c.name}`).join('  ·  ');
          rows.push(`• ${r}`);
        }
        if (catCmds.length > 8) {
          rows.push(`• ... +${catCmds.length - 8} more in \`${p}menu ${cat.toLowerCase().split(' ')[0]}\``);
        }
        return `*${cat.toUpperCase()}* (${catCmds.length})\n${rows.join('\n')}`;
      });
      return `${header.join('\n')}\n... Read more\n\n${blocks.join('\n\n')}\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n_MARISEL DEV_`;
    }

    if (selectedStyle === 'aesthetic') {
      const header = [
        `╭━━━ 🌟 *MARISEL-X STUDIO* 🌟 ━━━╮`,
        `│ ✦ *Creator*   : ${state.config.developer}`,
        `│ ✦ *User*      : Console Commander`,
        `│ ✦ *Prefix*    : [ ${p} ]`,
        `│ ✦ *Engine*    : Online & Synced (0.05s)`,
        `│ ✦ *Library*   : ${commands.length} Tools`,
        `│ ✦ *Uptime*    : ${uptimeStr}`,
        `│ ✦ *Interface* : Creative Studio`,
        `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯`,
      ];
      const blocks = targetCategories.map((cat) => {
        const catCmds = commands.filter((c) => c.category === cat);
        const rows: string[] = [];
        for (let i = 0; i < Math.min(catCmds.length, 6); i += 3) {
          const r = catCmds.slice(i, i + 3).map((c) => `${p}${c.name}`).join('  •  ');
          rows.push(`│ 💫 ${r}`);
        }
        if (catCmds.length > 6) {
          rows.push(`│ 💫 ... +${catCmds.length - 6} more in \`${p}menu ${cat.toLowerCase().split(' ')[0]}\``);
        }
        return `╭── ✨ *${cat}* (${catCmds.length})\n${rows.join('\n')}\n╰─────────────────────────────`;
      });
      return `${header.join('\n')}\n... Read more\n\n${blocks.join('\n\n')}\n\n╭── 🔮 *STUDIO HOTKEYS*\n│ 🎵 Play Music : \`${p}play <title>\`\n│ 👁️ View Once  : \`${p}vv\`\n│ 🤖 Gemini AI   : \`${p}ai <prompt>\`\n│ 🎨 Style Hub   : \`${p}menustyle\`\n╰─────────────────────────────\n_Crafted with passion by ${state.config.developer}_`;
    }

    // Default: Ultra Nexus
    const header = [
      `┏━━━❖ *${state.config.botName.toUpperCase()} ULTRA* ❖━━━`,
      `┃ 👤 *OWNER*  : ${owner}`,
      `┃ 👥 *USER*   : Console Commander`,
      `┃ ⚡ *PREFIX* : [ ${p} ]`,
      `┃ 🖥️ *HOST*   : Cloud Node (linux)`,
      `┃ 📦 *PLUGINS*: ${commands.length} active`,
      `┃ 🎨 *STYLE*  : Ultra Nexus`,
      `┃ 🛡️ *MODE*   : ${state.config.aiChatbotGlobal ? 'Auto-AI Live' : 'Public Secure'}`,
      `┃ 🚀 *SPEED*  : 0.05s`,
      `┃ ⏱️ *UPTIME* : ${uptimeStr}`,
      `┃ 💾 *MEMORY* : 142 MB / 8 GB`,
      `┃ 🔋 *RAM*    : [████████░░] 78%`,
      `┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    ];
    const blocks = targetCategories.map((cat) => {
      const catCmds = commands.filter((c) => c.category === cat);
      const rows: string[] = [];
      for (let i = 0; i < Math.min(catCmds.length, 6); i += 3) {
        const r = catCmds.slice(i, i + 3).map((c) => `${p}${c.name}${c.ownerOnly ? '👑' : ''}`).join('  ·  ');
        rows.push(`┃ ◈ ${r}`);
      }
      if (catCmds.length > 6) {
        rows.push(`┃ _Run \`${p}menu ${cat.toLowerCase().split(' ')[0]}\` for descriptions (+${catCmds.length - 6} more)_`);
      }
      return `┏━━『 *${cat.toUpperCase()}* (${catCmds.length}) 』\n${rows.join('\n')}\n┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
    });
    return `${header.join('\n')}\n... Read more\n\n${blocks.join('\n\n')}\n\n┏━━『 *MASTER QUICK GUIDE* 』\n┃ • View-Once Recovery : Reply \`${p}vv\` or \`${p}vv2\`\n┃ • Full Track & Audio : \`${p}play <song title>\`\n┃ • Gemini AI Engine   : \`${p}ai <prompt>\`\n┃ • Change Menu Style  : \`${p}menustyle <ultra|matrix|minimal|aesthetic>\`\n┃ • Search ${commands.length}+ Cmds : \`${p}searchcmd <keyword>\`\n┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n_🔥 ${state.config.botName} · Powered by MARISEL DEV_`;
  }, [prefix, state, commands, selectedStyle, previewCategory]);

  const handleCopyMenu = async () => {
    try {
      await navigator.clipboard.writeText(previewMenuText);
      setCopiedMenu(true);
      setTimeout(() => setCopiedMenu(false), 2000);
    } catch {
      // Handled silently
    }
  };

  const handleCopyInspected = async () => {
    if (!inspectedCmd) return;
    try {
      await navigator.clipboard.writeText(`${prefix}${inspectedCmd.usage}`);
      setCopiedUsage(true);
      setTimeout(() => setCopiedUsage(false), 1800);
    } catch {
      // Handled silently
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Interactive Menu Style Studio */}
      <section className="bg-[#0A101C] border border-white/[0.08] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono mx-accent-text">
              <Palette className="w-3.5 h-3.5" />
              <span>WHATSAPP MENU CUSTOMIZER · 4 BESPOKE THEMES</span>
            </div>
            <h2 className="text-xl font-display font-bold text-white tracking-tight">
              Interactive Menu Style & Output Engine
            </h2>
            <p className="text-xs text-slate-400">
              Select how your WhatsApp bot renders its command menu. Changes sync automatically across all linked devices.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleBanner}
              className={`h-10 px-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                state.config.menuImageEnabled
                  ? 'mx-accent-soft mx-accent-text'
                  : 'bg-[#101726] border-white/[0.08] text-slate-400 hover:text-white'
              }`}
              title="Toggle attaching header banner artwork to WhatsApp .menu replies"
            >
              <ImageIcon className="w-4 h-4" />
              <span>Banner: {state.config.menuImageEnabled ? 'Attached' : 'Text Only'}</span>
            </button>

            <button
              type="button"
              disabled={savingStyle}
              onClick={() => void handleApplyStyle(selectedStyle)}
              className="h-10 px-4 rounded-xl mx-accent-btn text-xs font-semibold flex items-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-950/40"
            >
              {savingStyle ? (
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Set as Default WhatsApp Style</span>
            </button>
          </div>
        </div>

        {styleSavedNotice && (
          <div
            role="status"
            className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>{styleSavedNotice}</span>
          </div>
        )}

        {/* 4 Selectable Style Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {MENU_STYLES.map((style) => {
            const isSelected = selectedStyle === style.id;
            const isCurrentDefault = (state.config.menuStyle || 'ultra') === style.id;
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => setSelectedStyle(style.id)}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer relative flex flex-col justify-between ${
                  isSelected
                    ? 'bg-[#101828] border-emerald-500/40 text-white shadow-md'
                    : 'bg-[#060A13] border-white/[0.07] text-slate-400 hover:border-white/[0.14] hover:text-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-mono tracking-wider px-2 py-0.5 rounded bg-white/[0.04] text-slate-400 border border-white/[0.06]">
                      {style.badge}
                    </span>
                    {isCurrentDefault && (
                      <span className="text-[10px] font-mono text-emerald-400 font-semibold">
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <p className="font-display font-semibold text-sm text-white">
                    {style.label}
                  </p>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    {style.desc}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-slate-500">
                  <span>.{'menu --' + style.id}</span>
                  <span className={isSelected ? 'text-emerald-400 font-medium' : ''}>
                    {isSelected ? 'Previewing' : 'Click to view'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Interactive Command Runner Sandbox */}
      <section className="bg-[#0A101C] border border-white/[0.08] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-semibold text-white flex items-center gap-2">
              <Terminal className="w-4 h-4 mx-accent-text" />
              <span>Interactive Command Tester</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Execute any command directly from this web console with live audio, media, and text returns.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {commands.length.toLocaleString()} commands registered
          </span>
        </div>

        {/* Quick Command Suggestions */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-500 font-mono text-[11px] mr-1">Try:</span>
          {[
            'ping',
            'play Blinding Lights',
            'menu',
            'menustyle matrix',
            'randomcmd',
            'topcmds',
            'vvstatus',
            'sslcheck github.com',
            'ai explain quantum computing in 2 sentences',
          ].map((quick) => (
            <button
              key={quick}
              type="button"
              onClick={() => {
                setCmdInput(`${prefix}${quick}`);
                void executeLine(`${prefix}${quick}`);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#060A13] hover:bg-[#121A2A] border border-white/[0.07] text-slate-300 font-mono text-[11px] transition cursor-pointer"
            >
              {prefix}{quick}
            </button>
          ))}
        </div>

        <form onSubmit={handleRunSubmit} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={cmdInput}
            onChange={(e) => setCmdInput(e.target.value)}
            placeholder={`Type a command, e.g. ${prefix}play Burna Boy City Boys or ${prefix}menustyle matrix`}
            className="flex-1 h-11 bg-[#060A13] border border-white/[0.1] rounded-xl px-4 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={running || !cmdInput.trim()}
            className="h-11 px-5 rounded-xl mx-accent-btn disabled:opacity-50 text-xs font-semibold flex items-center justify-center gap-2 transition whitespace-nowrap shrink-0 cursor-pointer shadow-lg shadow-emerald-950/40"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{running ? 'Running...' : 'Execute Command'}</span>
          </button>
        </form>

        {runError && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300">
            {runError}
          </div>
        )}

        {runResult && (
          <div className="p-4 rounded-xl bg-[#060A13] border border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400">
              <span className="mx-accent-text font-semibold">
                {prefix}
                {runResult.commandName}
              </span>
              <span className="tabular-nums">{runResult.durationMs} ms</span>
            </div>
            {runResult.outputs.map((out, idx) => (
              <pre
                key={idx}
                className="text-xs font-mono text-slate-100 whitespace-pre-wrap break-words leading-relaxed max-h-56 overflow-y-auto"
              >
                {out}
              </pre>
            ))}
            {runResult.media && <CommandMediaCard media={runResult.media} />}
          </div>
        )}
      </section>

      {/* Main Two-Column Layout: Command Registry + WhatsApp Preview Pane */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Command Registry Table */}
        <section className="xl:col-span-7 bg-[#0A101C] border border-white/[0.08] rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-display font-bold text-white tracking-tight">
                Command Registry Explorer
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Showing {filtered.length.toLocaleString()} of{' '}
                {commands.length.toLocaleString()} commands · Prefix{' '}
                <span className="font-mono text-emerald-400">{prefix}</span>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSortBy((s) => (s === 'name' ? 'usage' : 'name'))}
                className="h-9 px-3 rounded-lg bg-[#060A13] border border-white/[0.08] text-xs font-mono text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
                title="Toggle sort order"
              >
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                <span>Sort: {sortBy === 'name' ? 'A-Z' : 'Most Popular'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setAccessFilter((a) =>
                    a === 'all' ? 'public' : a === 'public' ? 'owner' : 'all'
                  )
                }
                className="h-9 px-3 rounded-lg bg-[#060A13] border border-white/[0.08] text-xs font-mono text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
                title="Filter by permission tier"
              >
                <Shield className="w-3.5 h-3.5 text-sky-400" />
                <span className="capitalize">{accessFilter} Access</span>
              </button>
            </div>
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search all ${commands.length} commands by name, alias, or description...`}
              className="w-full h-11 bg-[#060A13] border border-white/[0.09] rounded-xl pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Category Filter Strip */}
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#060A13] border border-white/[0.06] rounded-xl">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  category === cat
                    ? 'bg-[#151D2C] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat}{' '}
                <span className="font-mono text-[11px] text-slate-500">
                  {categoryCounts[cat] || 0}
                </span>
              </button>
            ))}
          </div>

          {pageItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No matching commands found.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                      <th className="py-2.5 pr-4 font-medium">Command</th>
                      <th className="py-2.5 pr-4 font-medium">Description</th>
                      <th className="py-2.5 pr-4 font-medium">Metadata</th>
                      <th className="py-2.5 text-right font-medium">Runs</th>
                      <th className="py-2.5 pl-3 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-sm">
                    {pageItems.map((cmd) => (
                      <tr
                        key={cmd.name}
                        className="hover:bg-white/[0.02] transition-colors group"
                      >
                        <td className="py-3 pr-4 align-top whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setCmdInput(`${prefix}${cmd.usage}`);
                              window.scrollTo({ top: 120, behavior: 'smooth' });
                            }}
                            title="Load into Command Tester"
                            className="text-left font-mono text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                          >
                            {prefix}
                            {cmd.name}
                          </button>
                        </td>
                        <td className="py-3 pr-4 align-top text-xs text-slate-200 leading-relaxed max-w-xs">
                          {cmd.description}
                        </td>
                        <td className="py-3 pr-4 align-top text-xs text-slate-400 whitespace-nowrap">
                          <span>{cmd.category}</span>
                          <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                          <span className="font-mono">{cmd.cooldownSec}s</span>
                          {cmd.ownerOnly && (
                            <>
                              <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                              <span className="text-amber-300 font-mono">Owner</span>
                            </>
                          )}
                        </td>
                        <td className="py-3 align-top text-right font-mono text-xs text-slate-300 whitespace-nowrap tabular-nums">
                          {cmd.usageCount.toLocaleString()}
                        </td>
                        <td className="py-3 pl-3 align-top text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setInspectedCmd(cmd)}
                              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-slate-400 hover:text-white transition cursor-pointer"
                              title="Inspect command details"
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCmdInput(`${prefix}${cmd.usage}`);
                                void executeLine(`${prefix}${cmd.usage}`);
                              }}
                              className="p-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 transition cursor-pointer"
                              title="Run immediately"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-400">
                  <span className="font-mono tabular-nums">
                    Page {currentPage} of {totalPages} ({filtered.length} total)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-8 px-2.5 rounded-lg bg-[#060A13] border border-white/[0.08] text-slate-200 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="h-8 px-2.5 rounded-lg bg-[#060A13] border border-white/[0.08] text-slate-200 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* Right Column: Live WhatsApp Menu Output Preview */}
        <section className="xl:col-span-5 bg-[#0A101C] border border-white/[0.08] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-display font-semibold text-white">
                Live WhatsApp {prefix}menu Preview
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Exact text dispatched to WhatsApp under style *{MENU_STYLES.find((s) => s.id === selectedStyle)?.label}*
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyMenu}
              className="h-8 px-3 rounded-lg bg-[#060A13] border border-white/[0.08] text-xs font-mono text-slate-300 hover:text-white flex items-center gap-1.5 transition cursor-pointer"
            >
              {copiedMenu ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedMenu ? 'Copied!' : 'Copy Text'}</span>
            </button>
          </div>

          {state.config.menuImageEnabled && (
            <div className="rounded-xl overflow-hidden border border-white/[0.08] bg-[#060A13]">
              <div className="aspect-video overflow-hidden relative">
                <img
                  src={!bannerError ? MENU_BANNER_SRC : BACKUP_BANNER_SRC}
                  alt={`${state.config.botName} Menu Banner`}
                  onError={() => setBannerError(true)}
                  className="w-full h-full object-cover object-center"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-[#060A13] via-transparent to-transparent"
                  aria-hidden="true"
                />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">
                    {state.config.botName} ULTRA
                  </span>
                  <span className="text-[10px] font-mono text-emerald-400">
                    Active Banner
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Category Filter for Menu Preview */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 shrink-0">Filter Preview:</span>
            <select
              value={previewCategory}
              onChange={(e) => setPreviewCategory(e.target.value as any)}
              className="flex-1 h-8 bg-[#060A13] border border-white/[0.08] rounded-lg px-2 text-xs text-slate-200 focus:outline-none"
            >
              <option value="all">Full Menu (All 12 Categories)</option>
              {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                <option key={cat} value={cat}>
                  {cat} ({categoryCounts[cat] || 0})
                </option>
              ))}
            </select>
          </div>

          <pre className="p-4 rounded-xl bg-[#060A13] border border-white/[0.07] text-[11px] leading-relaxed font-mono text-slate-200 whitespace-pre-wrap overflow-x-auto max-h-[580px]">
            {previewMenuText}
          </pre>
        </section>
      </div>

      {/* Command Inspector Modal / Drawer */}
      {inspectedCmd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="max-w-md w-full bg-[#0A101C] border border-white/[0.12] rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 mx-accent-text" />
                <h3 className="font-display font-semibold text-base text-white">
                  Command Specification
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close command inspector"
                onClick={() => setInspectedCmd(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-400 block text-[11px] uppercase font-mono">
                  Primary Command & Usage
                </span>
                <p className="font-mono text-sm text-emerald-400 font-semibold mt-0.5">
                  {prefix}{inspectedCmd.usage}
                </p>
              </div>

              <div>
                <span className="text-slate-400 block text-[11px] uppercase font-mono">
                  Description
                </span>
                <p className="text-slate-200 text-xs mt-0.5 leading-relaxed">
                  {inspectedCmd.description}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06]">
                <div className="p-2.5 rounded-lg bg-[#060A13] border border-white/[0.05]">
                  <span className="text-slate-500 block text-[10px] font-mono">Category</span>
                  <span className="font-medium text-slate-200">{inspectedCmd.category}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-[#060A13] border border-white/[0.05]">
                  <span className="text-slate-500 block text-[10px] font-mono">Permissions</span>
                  <span className={inspectedCmd.ownerOnly ? 'text-amber-400' : 'text-emerald-400'}>
                    {inspectedCmd.ownerOnly ? '👑 Owner Only' : '👥 Public / All'}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-[#060A13] border border-white/[0.05]">
                  <span className="text-slate-500 block text-[10px] font-mono">Cooldown</span>
                  <span className="font-mono text-slate-200">{inspectedCmd.cooldownSec} seconds</span>
                </div>
                <div className="p-2.5 rounded-lg bg-[#060A13] border border-white/[0.05]">
                  <span className="text-slate-500 block text-[10px] font-mono">Total Runs</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {inspectedCmd.usageCount.toLocaleString()} runs
                  </span>
                </div>
              </div>

              {inspectedCmd.aliases && inspectedCmd.aliases.length > 0 && (
                <div>
                  <span className="text-slate-400 block text-[11px] uppercase font-mono">
                    Aliases
                  </span>
                  <div className="flex flex-wrap gap-1 mt-1 font-mono text-[11px] text-slate-300">
                    {inspectedCmd.aliases.map((a) => (
                      <span key={a} className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.06]">
                        {prefix}{a}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-white/[0.06] flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyInspected}
                className="flex-1 h-10 rounded-xl bg-[#060A13] hover:bg-[#121A2A] border border-white/[0.09] text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {copiedUsage ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUsage ? 'Copied Syntax!' : 'Copy Syntax'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCmdInput(`${prefix}${inspectedCmd.usage}`);
                  setInspectedCmd(null);
                  window.scrollTo({ top: 120, behavior: 'smooth' });
                  void executeLine(`${prefix}${inspectedCmd.usage}`);
                }}
                className="flex-1 h-10 rounded-xl mx-accent-btn text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Run in Tester</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

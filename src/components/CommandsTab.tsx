import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Search,
  Shield,
  Terminal,
} from 'lucide-react';
import { formatUptime } from '../lib/format';
import type {
  BotRuntimeState,
  CommandCategory,
  CommandItem,
  CommandMediaAttachment,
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
}

const MENU_BANNER_SRC = '/assets/aistudio/dbea63705042847012930d6ca41f0e31_2a2abc28.jpg';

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

const PAGE_SIZE = 50;

export function CommandsTab({
  state,
  commands,
  onRunCommand,
}: CommandsTabProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | CommandCategory>('All');
  const [page, setPage] = useState(1);
  const [bannerError, setBannerError] = useState(false);

  const [cmdInput, setCmdInput] = useState('');
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<{
    commandName: string;
    outputs: string[];
    durationMs: number;
    media?: CommandMediaAttachment;
  } | null>(null);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { All: commands.length };
    for (const c of commands) {
      map[c.category] = (map[c.category] || 0) + 1;
    }
    return map;
  }, [commands]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return commands.filter((cmd) => {
      if (category !== 'All' && cmd.category !== category) return false;
      if (!q) return true;
      return (
        cmd.name.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        (cmd.aliases || []).some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [commands, search, category]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  const pageItems = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, currentPage]);

  useEffect(() => {
    setPage(1);
  }, [search, category]);

  const prefix = state.config.prefix;
  const uptimeDisplay = state.connectedAt
    ? formatUptime(state.connectedAt, Date.now())
    : formatUptime(state.serverStartedAt, Date.now());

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

  return (
    <div className="space-y-6">
      {/* Live Command Runner Sandbox */}
      <section className="bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Terminal className="w-4 h-4 text-emerald-400" />
              <span>Interactive Command Tester</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Execute any command directly from the console (e.g.{' '}
              <code className="font-mono text-emerald-400">
                {prefix}play The Weeknd Blinding Lights
              </code>
              ,{' '}
              <code className="font-mono text-emerald-400">
                {prefix}sslcheck github.com
              </code>
              ,{' '}
              <code className="font-mono text-emerald-400">
                {prefix}vvstatus
              </code>
              ,{' '}
              <code className="font-mono text-emerald-400">{prefix}uuidv4</code>).
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400 shrink-0">
            {commands.length.toLocaleString()} working commands
          </span>
        </div>

        <form
          onSubmit={handleRunSubmit}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={cmdInput}
            onChange={(e) => setCmdInput(e.target.value)}
            placeholder={`Type a command, e.g. ${prefix}ping or ${prefix}weather Accra`}
            className="flex-1 h-10 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={running || !cmdInput.trim()}
            className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{running ? 'Running...' : 'Run Command'}</span>
          </button>
        </form>

        {runError && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
            {runError}
          </div>
        )}

        {runResult && (
          <div className="p-4 rounded-lg bg-[#090D14] border border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-mono text-emerald-400">
                {prefix}
                {runResult.commandName}
              </span>
              <span className="font-mono">{runResult.durationMs} ms</span>
            </div>
            {runResult.outputs.map((out, idx) => (
              <pre
                key={idx}
                className="text-xs font-mono text-slate-100 whitespace-pre-wrap break-words leading-relaxed"
              >
                {out}
              </pre>
            ))}
            {runResult.media && <CommandMediaCard media={runResult.media} />}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Command Registry Table */}
        <section className="xl:col-span-8 bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Command Registry
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Showing {filtered.length.toLocaleString()} of{' '}
                {commands.length.toLocaleString()} commands · Active prefix{' '}
                <span className="font-mono text-emerald-400">{prefix}</span>
              </p>
            </div>
          </div>

          {/* Category Filter Strip */}
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#090D14] border border-white/[0.07] rounded-lg">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search all ${commands.length} commands by name, alias, or description...`}
              className="w-full h-10 bg-[#090D14] border border-white/[0.09] rounded-lg pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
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
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-sm">
                    {pageItems.map((cmd) => (
                      <tr
                        key={cmd.name}
                        className="hover:bg-white/[0.02] transition-colors"
                      >
                        <td className="py-3 pr-4 align-top whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setCmdInput(`${prefix}${cmd.name}`);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            title="Load into Command Tester"
                            className="text-left font-mono text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                          >
                            {prefix}
                            {cmd.usage}
                          </button>
                        </td>
                        <td className="py-3 pr-4 align-top text-xs text-slate-200 leading-relaxed">
                          {cmd.description}
                        </td>
                        <td className="py-3 pr-4 align-top text-xs text-slate-400 whitespace-nowrap">
                          <span>{cmd.category}</span>
                          <span
                            className="mx-1.5 text-slate-600"
                            aria-hidden="true"
                          >
                            ·
                          </span>
                          <span className="font-mono">{cmd.cooldownSec}s</span>
                          {cmd.ownerOnly && (
                            <>
                              <span
                                className="mx-1.5 text-slate-600"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="text-amber-300">Owner Only</span>
                            </>
                          )}
                        </td>
                        <td className="py-3 align-top text-right font-mono text-xs text-slate-300 whitespace-nowrap">
                          {cmd.usageCount.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-400">
                  <span className="font-mono">
                    Page {currentPage} of {totalPages}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-8 px-2.5 rounded-lg bg-[#090D14] border border-white/[0.08] text-slate-200 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() =>
                        setPage((p) => Math.min(totalPages, p + 1))
                      }
                      className="h-8 px-2.5 rounded-lg bg-[#090D14] border border-white/[0.08] text-slate-200 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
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

        {/* Live WhatsApp Menu Preview */}
        <section className="xl:col-span-4 bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">
              WhatsApp {prefix}menu Output
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Live preview of the categorized menu dispatched by {prefix}menu
            </p>
          </div>

          {state.config.menuImageEnabled && (
            <div className="rounded-lg overflow-hidden border border-white/[0.08] bg-[#090D14]">
              <div className="aspect-video overflow-hidden">
                {!bannerError ? (
                  <img
                    src={MENU_BANNER_SRC}
                    alt="MARISEL-X ULTRA Sukuna card thumbnail"
                    referrerPolicy="no-referrer"
                    onError={() => setBannerError(true)}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-400 bg-gradient-to-br from-[#0D1420] to-[#090D14]">
                    <Shield className="w-6 h-6 text-emerald-400" />
                    <span className="text-xs font-medium">{state.config.botName}</span>
                  </div>
                )}
              </div>
              <div className="px-3 py-2 bg-[#131B29] border-t border-white/[0.06]">
                <p className="text-xs font-semibold text-white truncate">
                  {state.config.botName}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  {state.config.developer}
                </p>
              </div>
            </div>
          )}

          <pre className="p-4 rounded-lg bg-[#090D14] border border-white/[0.07] text-[11px] leading-relaxed font-mono text-slate-200 whitespace-pre-wrap overflow-x-auto max-h-[520px]">
{`┌─❖ ◈ *${state.config.botName}* ◈
│ OWNER   : ${state.config.ownerName}${state.config.ownerNumber ? ` (+${state.config.ownerNumber})` : ''}
│ USER    : ${state.config.ownerName}
│ PREFIX  : [ ${prefix} ]
│ HOST    : Panel (linux)
│ PLUGINS : ${commands.length}
│ MODE    : ${state.config.aiChatbotGlobal ? 'Auto-AI' : 'Public'}
│ VERSION : 2.0.0
│ UPTIME  : ${uptimeDisplay}
│ SPEED   : 0.1s
│ RAM     : [████████░░] 80%
└─❖
... Read more

${CATEGORIES.filter((c) => c !== 'All')
  .map((cat) => {
    const sample = commands
      .filter((cmd) => cmd.category === cat)
      .slice(0, 5)
      .map((cmd) => `│ ◈ ${prefix}${cmd.name}`)
      .join('\n');
    return `┌──『 *${cat}* (${categoryCounts[cat] || 0}) 』\n${sample}${(categoryCounts[cat] || 0) > 5 ? '\n│ ...' : ''}\n└──────────────────────────`;
  })
  .join('\n\n')}`}
          </pre>
        </section>
      </div>
    </div>
  );
}

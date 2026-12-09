import { useState, useEffect, useRef } from 'react';
import {
  Search,
  Terminal,
  Eye,
  Activity,
  X,
  ArrowRight,
  Compass,
  Music,
  Film,
  Sparkles,
  Wrench,
  LayoutDashboard,
  Smartphone,
  Bot,
  Calendar,
  Webhook,
  Megaphone,
  Settings,
  Users,
  Zap,
  Cloud,
  BookOpen,
  Briefcase,
  Cpu,
  MessageSquare,
  Code2,
  ShieldCheck,
} from 'lucide-react';
import type {
  CommandItem,
  ActivityLogEntry,
  ViewOnceVaultItem,
  DashboardTab,
} from '../types';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  commands: CommandItem[];
  logs: ActivityLogEntry[];
  vaultItems: ViewOnceVaultItem[];
  onNavigate: (tab: DashboardTab) => void;
  isAdmin?: boolean;
}

const WORKSPACES: Array<{
  id: DashboardTab;
  label: string;
  keywords: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview & Telemetry', keywords: 'home dashboard stats overview', icon: LayoutDashboard },
  { id: 'whatsapp-web', label: 'WhatsApp Web Client', keywords: 'whatsapp web chats messages groups reply voice note', icon: MessageSquare },
  { id: 'appforge-cloud', label: 'AppForge & Cloud Storage', keywords: 'appforge ai website builder html playground cloud storage upload files', icon: Cloud },
  { id: 'community-academy', label: 'Community, Academy & Marketplace', keywords: 'academy courses quiz certificate community posts marketplace templates', icon: BookOpen },
  { id: 'business-games-api', label: 'Business Suite, GameZone & APIs', keywords: 'invoice expenses tasks snake reflex gamezone leaderboard api key developer v1', icon: Briefcase },
  { id: 'ultra-hub', label: 'Ultra Hub & CyberLab (60+)', keywords: 'temp numbers sms otp gmail alias tempmail beat wav reactions cyber ctf phishing 56 tools', icon: Zap },
  { id: 'music-studio', label: 'Web Music Studio', keywords: 'audio mp3 songs lyrics eq visualizer', icon: Music },
  { id: 'movie-studio', label: 'Movie & Series Cinema', keywords: 'film video mp4 cinema watchlist', icon: Film },
  { id: 'ai-sandbox', label: 'Marisel AI Sandbox', keywords: 'gemini prompt playground chat voice translator debugger tutor', icon: Sparkles },
  { id: 'ai-dev-copilot', label: 'AI Dev Copilot', keywords: 'copilot engineer code helper plugins', icon: Cpu },
  { id: 'tools-studio', label: 'Power Tools Suite', keywords: 'qr aes crypto jwt stickers broadcast', icon: Wrench },
  { id: 'vault', label: 'View-Once Vault', keywords: 'recovered media images viewonce', icon: Eye },
  { id: 'commands', label: 'Command Registry', keywords: 'bot commands terminal', icon: Terminal },
  { id: 'pairing', label: 'Bot Studio & Pairing', keywords: 'qr phone link whatsapp baileys', icon: Smartphone },
  { id: 'scheduler', label: 'Task Scheduler', keywords: 'cron schedule reminders', icon: Calendar },
  { id: 'integrations', label: 'Webhooks & Integrations', keywords: 'webhooks integrations endpoints', icon: Webhook },
  { id: 'ai', label: 'AI Engine Settings', keywords: 'gemini model personality', icon: Bot },
  { id: 'broadcast', label: 'Broadcast & Logs', keywords: 'logs console broadcast', icon: Megaphone },
  { id: 'dev-sandbox', label: 'Web Dev & Preview Lab', keywords: 'html css js live preview code editor sandbox', icon: Code2 },
  { id: 'terms-rules', label: 'Rules, Warnings & Terms', keywords: 'rules warnings terms conditions safety compliance', icon: ShieldCheck },
  { id: 'settings', label: 'Marisel ID & Settings', keywords: 'config prefix owner security account trial backup', icon: Settings },
  { id: 'admin', label: 'Admin Panel', keywords: 'users firewall bans telemetry audit maintenance trial', icon: Users },
];

export function GlobalSearchModal({
  isOpen,
  onClose,
  commands,
  logs,
  vaultItems,
  onNavigate,
  isAdmin = false,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQuery('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();

  const availableWorkspaces = WORKSPACES.filter((w) => isAdmin || w.id !== 'admin');

  const matchedWorkspaces = q
    ? availableWorkspaces.filter(
        (w) =>
          w.label.toLowerCase().includes(q) ||
          w.keywords.toLowerCase().includes(q)
      )
    : availableWorkspaces.slice(0, 6);

  const matchedCommands = q
    ? commands
        .filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.description.toLowerCase().includes(q) ||
            c.category.toLowerCase().includes(q)
        )
        .slice(0, 6)
    : [];

  const matchedLogs = q
    ? logs
        .filter(
          (l) =>
            l.message.toLowerCase().includes(q) ||
            l.category.toLowerCase().includes(q)
        )
        .slice(0, 5)
    : [];

  const matchedVault = q
    ? vaultItems
        .filter(
          (v) =>
            v.caption.toLowerCase().includes(q) ||
            v.senderName.toLowerCase().includes(q) ||
            v.mediaType.toLowerCase().includes(q)
        )
        .slice(0, 5)
    : [];

  const hasResults =
    matchedWorkspaces.length > 0 ||
    matchedCommands.length > 0 ||
    matchedLogs.length > 0 ||
    matchedVault.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-20 px-4">
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative w-full max-w-2xl bg-[#0B111C] border border-white/[0.12] rounded-xl shadow-2xl overflow-hidden z-10 flex flex-col max-h-[80vh]">
        <div className="flex items-center px-4 py-3.5 border-b border-white/[0.08] gap-3">
          <Search className="w-4 h-4 text-emerald-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to workspace, search commands, logs, or vault items..."
            className="w-full bg-transparent text-white placeholder-slate-500 text-sm focus:outline-none"
          />
          <kbd className="hidden sm:inline px-1.5 py-0.5 rounded bg-[#05080F] border border-white/[0.08] text-[10px] font-mono text-slate-400">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search palette"
            className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-white/[0.05] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {!hasResults ? (
            <div className="text-center py-12 text-slate-400 text-sm">
              No matching workspaces, commands, logs, or vault items found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <>
              {matchedWorkspaces.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{q ? 'Matching Workspaces' : 'Quick Jump Workspaces'}</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {matchedWorkspaces.map((w) => {
                      const Icon = w.icon;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => {
                            onNavigate(w.id);
                            onClose();
                          }}
                          className="text-left px-3 py-2.5 rounded-lg bg-[#111927] hover:bg-[#172235] border border-white/[0.06] flex items-center justify-between transition-colors cursor-pointer group"
                        >
                          <span className="flex items-center gap-2.5 text-xs font-medium text-slate-200 group-hover:text-white">
                            <Icon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>{w.label}</span>
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400 transition-colors" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {matchedCommands.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Commands ({matchedCommands.length})</span>
                  </h3>
                  <div className="space-y-1">
                    {matchedCommands.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => {
                          onNavigate('commands');
                          onClose();
                        }}
                        className="w-full text-left p-2.5 rounded-lg hover:bg-[#172235] border border-transparent hover:border-white/[0.06] flex items-center justify-between transition group cursor-pointer"
                      >
                        <div>
                          <span className="font-mono text-xs text-emerald-400 font-medium">
                            {c.name}
                          </span>
                          <p className="text-xs text-slate-300 mt-0.5">{c.description}</p>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-white transition opacity-0 group-hover:opacity-100" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchedVault.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-sky-400" />
                    <span>View-Once Vault ({matchedVault.length})</span>
                  </h3>
                  <div className="space-y-1">
                    {matchedVault.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          onNavigate('vault');
                          onClose();
                        }}
                        className="w-full text-left p-2.5 rounded-lg hover:bg-[#172235] border border-transparent hover:border-white/[0.06] flex items-center justify-between transition group cursor-pointer"
                      >
                        <div>
                          <span className="text-xs text-white font-medium">
                            {v.senderName} ({v.senderPhone})
                          </span>
                          <p className="text-xs text-slate-400 mt-0.5 truncate">
                            {v.caption || v.mediaType}
                          </p>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-white transition opacity-0 group-hover:opacity-100" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchedLogs.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Activity Logs ({matchedLogs.length})</span>
                  </h3>
                  <div className="space-y-1">
                    {matchedLogs.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => {
                          onNavigate('broadcast');
                          onClose();
                        }}
                        className="w-full text-left p-2.5 rounded-lg hover:bg-[#172235] border border-transparent hover:border-white/[0.06] flex items-center justify-between transition group cursor-pointer"
                      >
                        <div className="min-w-0 pr-2">
                          <span className="text-[11px] text-slate-400 capitalize font-mono">
                            {l.category}
                          </span>
                          <p className="text-xs text-slate-200 mt-0.5 truncate">{l.message}</p>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-white transition opacity-0 group-hover:opacity-100 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  Download,
  Eye,
  FileAudio,
  FileText,
  Film,
  Image as ImageIcon,
  MessageSquare,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { formatLogTime } from '../lib/format';
import type { BotConfig, BotRuntimeState, ViewOnceVaultItem } from '../types';

interface VaultTabProps {
  token: string;
  state: BotRuntimeState;
  items: ViewOnceVaultItem[];
  onUpdateConfig: (patch: Partial<BotConfig>) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onClearVault: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function VaultMediaPreview({
  item,
  token,
}: {
  item: ViewOnceVaultItem;
  token: string;
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    const load = async () => {
      try {
        const res = await fetch(`/api/vault/${item.id}/media`, {
          credentials: 'same-origin',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (!res.ok) throw new Error('Media load failed');
        const blob = await res.blob();
        createdUrl = URL.createObjectURL(blob);
        if (active) setObjectUrl(createdUrl);
      } catch {
        if (active) setFailed(true);
      }
    };

    void load();

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [item.id, token]);

  if (failed) {
    return (
      <div className="h-44 rounded-lg bg-[#090D14] border border-white/[0.06] flex items-center justify-center text-xs text-slate-500">
        Media file unavailable
      </div>
    );
  }

  if (!objectUrl) {
    return (
      <div className="h-44 rounded-lg bg-[#090D14] border border-white/[0.06] flex items-center justify-center text-xs text-slate-500">
        Decrypting preview...
      </div>
    );
  }

  if (item.mediaType === 'image') {
    return (
      <div className="rounded-lg overflow-hidden bg-[#090D14] border border-white/[0.06] h-48">
        <img
          src={objectUrl}
          alt={item.caption || 'Recovered view-once image'}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  if (item.mediaType === 'video') {
    return (
      <div className="rounded-lg overflow-hidden bg-[#090D14] border border-white/[0.06] h-48">
        <video
          src={objectUrl}
          controls
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  if (item.mediaType === 'document') {
    return (
      <div className="h-48 rounded-lg bg-[#090D14] border border-white/[0.06] p-4 flex flex-col items-center justify-center gap-2 text-center">
        <FileText className="w-8 h-8 text-emerald-400" />
        <p className="text-xs font-mono text-slate-300 truncate max-w-full">
          {item.filename}
        </p>
        <p className="text-[11px] text-slate-500">{item.mimetype}</p>
      </div>
    );
  }

  return (
    <div className="h-48 rounded-lg bg-[#090D14] border border-white/[0.06] p-4 flex flex-col items-center justify-center gap-3">
      <FileAudio className="w-7 h-7 text-emerald-400" />
      <audio src={objectUrl} controls className="w-full" />
    </div>
  );
}

export function VaultTab({
  token,
  state,
  items,
  onUpdateConfig,
  onDeleteItem,
  onClearVault,
}: VaultTabProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const handleDownload = async (item: ViewOnceVaultItem) => {
    try {
      const res = await fetch(`/api/vault/${item.id}/media`, {
        credentials: 'same-origin',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Ignore download failure
    }
  };

  const prefix = state.config.prefix;

  return (
    <div className="space-y-6">
      {/* View-Once & Recovery Controls */}
      <section className="bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Eye className="w-5 h-5 text-emerald-400" />
              <span>Active View-Once Retrieve & Vault</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Automatically decrypts incoming View-Once photos, videos, and
              voice notes, or reply to any View-Once message with{' '}
              <code className="font-mono text-emerald-400">{prefix}vv</code> or{' '}
              <code className="font-mono text-emerald-400">{prefix}vv2</code>.
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-400 shrink-0">
            <span>
              Recovered{' '}
              <strong className="font-mono text-white">
                {state.stats.viewOnceRecovered}
              </strong>
            </span>
            <span className="text-slate-700" aria-hidden="true">
              ·
            </span>
            <span>
              Anti-Delete{' '}
              <strong className="font-mono text-white">
                {state.stats.deletedRecovered}
              </strong>
            </span>
            {items.length > 0 && (
              <button
                type="button"
                disabled={clearing}
                onClick={() => {
                  setClearing(true);
                  void onClearVault().finally(() => setClearing(false));
                }}
                className="h-9 px-3 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{clearing ? 'Clearing...' : 'Clear Vault'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-[#090D14] border border-white/[0.07] flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-white">
                Auto View-Once Capture
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Decrypt & save incoming View-Once media
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.config.autoViewOnce}
              onClick={() =>
                void onUpdateConfig({ autoViewOnce: !state.config.autoViewOnce })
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

          <div className="p-4 rounded-lg bg-[#090D14] border border-white/[0.07] flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-white flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
                <span>Reveal in Chat (.antivv)</span>
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Auto-send recovered View-Once back in chat
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.config.autoViewOnceRevealInChat}
              onClick={() =>
                void onUpdateConfig({
                  autoViewOnceRevealInChat: !state.config.autoViewOnceRevealInChat,
                })
              }
              className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                state.config.autoViewOnceRevealInChat
                  ? 'bg-cyan-600/20 text-cyan-300 border border-cyan-500/30'
                  : 'bg-[#151D2C] text-slate-400 border border-white/[0.08]'
              }`}
            >
              {state.config.autoViewOnceRevealInChat ? 'In Chat' : 'Hidden'}
            </button>
          </div>

          <div className="p-4 rounded-lg bg-[#090D14] border border-white/[0.07] flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-white flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5 text-emerald-400" />
                <span>Forward to Owner DM</span>
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Send recovered View-Once privately to Owner
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.config.autoViewOnceForward}
              onClick={() =>
                void onUpdateConfig({
                  autoViewOnceForward: !state.config.autoViewOnceForward,
                })
              }
              className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                state.config.autoViewOnceForward
                  ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                  : 'bg-[#151D2C] text-slate-400 border border-white/[0.08]'
              }`}
            >
              {state.config.autoViewOnceForward ? 'Forwarding' : 'Vault Only'}
            </button>
          </div>

          <div className="p-4 rounded-lg bg-[#090D14] border border-white/[0.07] flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-white flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                <span>Active Anti-Delete</span>
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Recover revoked messages in chats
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
        </div>
      </section>

      {/* Vault Media Grid */}
      {items.length === 0 ? (
        <section className="bg-[#101622] border border-white/[0.07] rounded-xl p-12 text-center space-y-2">
          <p className="text-sm font-medium text-slate-200">
            View-Once Vault is empty
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            When Auto View-Once Capture is active or when someone runs{' '}
            <code className="font-mono text-emerald-400">{prefix}vv</code> /{' '}
            <code className="font-mono text-emerald-400">{prefix}vv2</code> in
            WhatsApp, decrypted media appears here for instant preview and
            download.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {items.map((item) => {
            const Icon =
              item.mediaType === 'image'
                ? ImageIcon
                : item.mediaType === 'video'
                  ? Film
                  : item.mediaType === 'document'
                    ? FileText
                    : FileAudio;
            return (
              <article
                key={item.id}
                className="bg-[#101622] border border-white/[0.07] rounded-xl p-4 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="font-medium text-white truncate">
                        {item.senderName || `+${item.senderPhone}`}
                      </span>
                    </div>
                    <span className="font-mono text-slate-400 shrink-0">
                      {formatLogTime(item.timestamp)}
                    </span>
                  </div>

                  <VaultMediaPreview item={item} token={token} />

                  <div className="text-xs text-slate-400 space-y-1">
                    <div className="flex items-center justify-between font-mono">
                      <span className="uppercase">{item.mediaType}</span>
                      <span>{formatBytes(item.sizeBytes)}</span>
                    </div>
                    <p className="font-mono text-slate-500 truncate">
                      +{item.senderPhone}
                    </p>
                    {item.caption && (
                      <p className="text-slate-200 leading-relaxed break-words">
                        {item.caption}
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDownload(item)}
                    className="h-8 px-3 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => {
                      setBusyId(item.id);
                      void onDeleteItem(item.id).finally(() => setBusyId(null));
                    }}
                    className="h-8 px-2.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-xs text-red-300 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{busyId === item.id ? '...' : 'Delete'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

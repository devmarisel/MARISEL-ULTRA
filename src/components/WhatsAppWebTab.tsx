import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  Download,
  FileText,
  MessageSquare,
  MessageSquarePlus,
  Mic,
  Paperclip,
  Phone,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Smartphone,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { formatPhoneDisplay } from '../lib/format';
import type { BotRuntimeState, WaChatMessage, WaChatSummary } from '../types';

interface WhatsAppWebTabProps {
  state: BotRuntimeState;
  chats: WaChatSummary[];
  messagesByChat: Record<string, WaChatMessage[]>;
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
  onOpenPairing: () => void;
  onChatsSynced: (chats: WaChatSummary[]) => void;
  onMessagesLoaded: (chatJid: string, messages: WaChatMessage[]) => void;
  onMessageOptimistic: (chatJid: string, message: WaChatMessage) => void;
  onEmitPresence: (chatJid: string, presence: 'composing' | 'recording' | 'paused') => void;
}

type ChatFilter = 'all' | 'unread' | 'groups';

interface PendingAttachment {
  base64: string;
  mimetype: string;
  fileName: string;
  kind: 'image' | 'video' | 'audio' | 'ptt' | 'document';
  previewUrl?: string;
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const COMPOSER_EMOJIS = ['😊', '😂', '❤️', '👍', '🔥', '🎉', '🙏', '😭', '👏', '✨', '🤝', '💯'];

function formatChatTime(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isSameDay) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatMessageTime(ts: number): string {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getInitials(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N}\s]/gu, '').trim();
  if (!clean) return 'WA';
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function formatRecordingTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function WhatsAppWebTab({
  state,
  chats,
  messagesByChat,
  apiFetch,
  onOpenPairing,
  onChatsSynced,
  onMessagesLoaded,
  onMessageOptimistic,
  onEmitPresence,
}: WhatsAppWebTabProps) {
  const isConnected = state.status === 'connected';
  const [selectedJid, setSelectedJid] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [avatars, setAvatars] = useState<Record<string, string | null>>({});

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState('');
  const [startingChat, setStartingChat] = useState(false);

  const [draftText, setDraftText] = useState('');
  const [replyTo, setReplyTo] = useState<WaChatMessage | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactionTargetId, setReactionTargetId] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [refreshingChats, setRefreshingChats] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const lastTypingEmitRef = useRef(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingCancelledRef = useRef(false);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return chats.filter((c) => {
      if (filter === 'unread' && c.unreadCount === 0) return false;
      if (filter === 'groups' && !c.isGroup) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.lastMessageText.toLowerCase().includes(q)
      );
    });
  }, [chats, filter, searchQuery]);

  const activeChat = useMemo(
    () => chats.find((c) => c.jid === selectedJid) || null,
    [chats, selectedJid]
  );

  const activeMessages = useMemo(
    () => (selectedJid ? messagesByChat[selectedJid] || [] : []),
    [messagesByChat, selectedJid]
  );

  const fetchAvatar = useCallback(
    async (jid: string) => {
      if (jid in avatars) return;
      setAvatars((prev) => ({ ...prev, [jid]: null }));
      try {
        const res = await apiFetch<{ url: string | null }>(
          `/api/wa/avatar/${encodeURIComponent(jid)}`
        );
        setAvatars((prev) => ({ ...prev, [jid]: res.url || null }));
      } catch {
        // Ignore avatar fetch failures
      }
    },
    [apiFetch, avatars]
  );

  const loadChatMessages = useCallback(
    async (chatJid: string) => {
      setLoadingMessages(true);
      try {
        const res = await apiFetch<{ messages: WaChatMessage[] }>(
          `/api/wa/chats/${encodeURIComponent(chatJid)}/messages`
        );
        onMessagesLoaded(chatJid, res.messages || []);
        void apiFetch(`/api/wa/chats/${encodeURIComponent(chatJid)}/read`, {
          method: 'POST',
        }).catch(() => {});
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Unable to load chat history.');
      } finally {
        setLoadingMessages(false);
      }
    },
    [apiFetch, onMessagesLoaded]
  );

  const handleRefreshChats = async () => {
    setRefreshingChats(true);
    try {
      const res = await apiFetch<{ chats: WaChatSummary[] }>('/api/wa/chats');
      onChatsSynced(res.chats || []);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to refresh chats.');
    } finally {
      setRefreshingChats(false);
    }
  };

  useEffect(() => {
    if (!selectedJid) return;
    void loadChatMessages(selectedJid);
    void fetchAvatar(selectedJid);
    setReplyTo(null);
    setReactionTargetId(null);
  }, [selectedJid]);

  useEffect(() => {
    const visible = filteredChats.slice(0, 18);
    for (const c of visible) {
      if (!(c.jid in avatars) && isConnected) {
        void fetchAvatar(c.jid);
      }
    }
  }, [filteredChats, isConnected]);

  useEffect(() => {
    const el = messageListRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [selectedJid, activeMessages.length]);

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (pendingAttachment?.previewUrl) URL.revokeObjectURL(pendingAttachment.previewUrl);
    };
  }, [pendingAttachment]);

  const handleStartNewChat = async (e: FormEvent) => {
    e.preventDefault();
    const digits = newChatPhone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setNotice('Enter a valid phone number with country code (7 to 15 digits).');
      return;
    }
    setStartingChat(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ chat: WaChatSummary; chats: WaChatSummary[] }>(
        '/api/wa/chats/start',
        {
          method: 'POST',
          body: JSON.stringify({ phone: digits }),
        }
      );
      if (res.chats) onChatsSynced(res.chats);
      setSelectedJid(res.chat.jid);
      setNewChatPhone('');
      setNewChatOpen(false);
      setTimeout(() => composerRef.current?.focus(), 60);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not start chat.');
    } finally {
      setStartingChat(false);
    }
  };

  const handleFilePicked = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setNotice('Please select a file under 15 MB.');
      return;
    }

    const mime = file.type || 'application/octet-stream';
    const kind: PendingAttachment['kind'] = mime.startsWith('image/')
      ? 'image'
      : mime.startsWith('video/')
        ? 'video'
        : mime.startsWith('audio/')
          ? 'audio'
          : 'document';

    const reader = new FileReader();
    reader.onload = () => {
      const base64 = typeof reader.result === 'string' ? reader.result : '';
      if (!base64) return;
      if (pendingAttachment?.previewUrl) {
        URL.revokeObjectURL(pendingAttachment.previewUrl);
      }
      setPendingAttachment({
        base64,
        mimetype: mime,
        fileName: file.name,
        kind,
        previewUrl: kind === 'image' ? URL.createObjectURL(file) : undefined,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSendMessage = async () => {
    if (!selectedJid || sending) return;
    const text = draftText.trim();
    if (!text && !pendingAttachment) return;
    if (!isConnected) {
      setNotice('Reconnect your paired WhatsApp session to send messages.');
      return;
    }

    setSending(true);
    setNotice(null);
    onEmitPresence(selectedJid, 'paused');

    try {
      const res = await apiFetch<{ message: WaChatMessage }>('/api/wa/messages/send', {
        method: 'POST',
        body: JSON.stringify({
          chatJid: selectedJid,
          text,
          quotedMessageId: replyTo?.id,
          attachment: pendingAttachment
            ? {
                base64: pendingAttachment.base64,
                mimetype: pendingAttachment.mimetype,
                fileName: pendingAttachment.fileName,
                kind: pendingAttachment.kind,
              }
            : undefined,
        }),
      });
      if (res.message) {
        onMessageOptimistic(selectedJid, res.message);
      }
      setDraftText('');
      setReplyTo(null);
      if (pendingAttachment?.previewUrl) {
        URL.revokeObjectURL(pendingAttachment.previewUrl);
      }
      setPendingAttachment(null);
      setShowEmojiPicker(false);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Message failed to send.');
    } finally {
      setSending(false);
    }
  };

  const handleDraftChange = (value: string) => {
    setDraftText(value);
    if (!selectedJid || !isConnected) return;
    const now = Date.now();
    if (value.trim() && now - lastTypingEmitRef.current > 2800) {
      lastTypingEmitRef.current = now;
      onEmitPresence(selectedJid, 'composing');
    } else if (!value.trim()) {
      onEmitPresence(selectedJid, 'paused');
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage();
    }
  };

  const handleReact = async (messageId: string, emoji: string) => {
    if (!selectedJid) return;
    setReactionTargetId(null);
    try {
      await apiFetch('/api/wa/messages/react', {
        method: 'POST',
        body: JSON.stringify({
          chatJid: selectedJid,
          messageId,
          emoji,
        }),
      });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to react.');
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!selectedJid) return;
    try {
      await apiFetch('/api/wa/messages/delete', {
        method: 'POST',
        body: JSON.stringify({
          chatJid: selectedJid,
          messageId,
        }),
      });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to delete message.');
    }
  };

  const startVoiceRecording = async () => {
    if (!selectedJid || !isConnected || isRecording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setNotice('Voice recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
      recordingChunksRef.current = [];
      recordingCancelledRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordingChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
        setIsRecording(false);
        setRecordingSec(0);
        if (selectedJid) onEmitPresence(selectedJid, 'paused');

        if (recordingCancelledRef.current || recordingChunksRef.current.length === 0 || !selectedJid) {
          return;
        }

        const blob = new Blob(recordingChunksRef.current, { type: preferredMime });
        const reader = new FileReader();
        reader.onload = async () => {
          const base64 = typeof reader.result === 'string' ? reader.result : '';
          if (!base64) return;
          setSending(true);
          try {
            const res = await apiFetch<{ message: WaChatMessage }>('/api/wa/messages/send', {
              method: 'POST',
              body: JSON.stringify({
                chatJid: selectedJid,
                attachment: {
                  base64,
                  mimetype: 'audio/ogg; codecs=opus',
                  fileName: 'voice-note.ogg',
                  kind: 'ptt',
                },
              }),
            });
            if (res.message) onMessageOptimistic(selectedJid, res.message);
          } catch (err) {
            setNotice(err instanceof Error ? err.message : 'Voice note failed to send.');
          } finally {
            setSending(false);
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSec(0);
      onEmitPresence(selectedJid, 'recording');
      recordingTimerRef.current = setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch {
      setNotice('Microphone permission was denied.');
    }
  };

  const stopVoiceRecording = (cancel: boolean) => {
    recordingCancelledRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  // Disconnected onboarding when no session or zero synced chats yet
  if (!isConnected && chats.length === 0) {
    return (
      <div className="bg-[#0B111C] border border-white/[0.08] rounded-2xl p-8 md:p-12 text-center max-w-2xl mx-auto my-6 space-y-6">
        <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mx-auto">
          <MessageSquare className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-display font-semibold text-white">
            Use WhatsApp Directly on Web
          </h2>
          <p className="text-sm text-slate-400 max-w-lg mx-auto leading-relaxed">
            Once you pair your phone, all your direct messages, groups, photos, videos, voice notes, and replies sync here just like WhatsApp Web on PC—while your bot commands keep running automatically in the background.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left text-xs">
          <div className="p-3.5 rounded-xl bg-[#101622] border border-white/[0.06] space-y-1">
            <p className="font-semibold text-white">Real-Time Sync</p>
            <p className="text-slate-400">Read chats, send texts, voice notes, images & documents live.</p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#101622] border border-white/[0.06] space-y-1">
            <p className="font-semibold text-white">Replies & Reactions</p>
            <p className="text-slate-400">Quote messages, react with emojis, and track read receipts.</p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#101622] border border-white/[0.06] space-y-1">
            <p className="font-semibold text-white">Persistent Link</p>
            <p className="text-slate-400">Your paired session stays connected across updates.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenPairing}
          className="h-11 px-6 rounded-xl mx-accent-btn text-sm font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <Smartphone className="w-4 h-4" />
          <span>Pair WhatsApp Device</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!isConnected && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <span>
            WhatsApp connection status: <strong className="font-mono">{state.status}</strong>. Cached chats remain visible while reconnecting.
          </span>
          <button
            type="button"
            onClick={onOpenPairing}
            className="text-amber-300 hover:text-white underline font-medium cursor-pointer whitespace-nowrap"
          >
            Open Pairing Console
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-200 flex items-center justify-between gap-3"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Two-Pane WhatsApp Web Shell */}
      <div className="bg-[#090E17] border border-white/[0.08] rounded-2xl overflow-hidden flex h-[calc(100vh-11.5rem)] min-h-[540px]">
        {/* Left Pane: Conversations List */}
        <aside
          className={`w-full md:w-[340px] lg:w-[365px] shrink-0 border-r border-white/[0.08] bg-[#0B111C] flex flex-col ${
            selectedJid ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Linked Account Header */}
          <div className="h-16 px-4 border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 flex items-center justify-center font-semibold text-xs shrink-0">
                {getInitials(state.botPushName || state.config.botName)}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {state.botPushName || 'Linked WhatsApp'}
                </p>
                <p className="text-[11px] font-mono text-slate-400 truncate">
                  {formatPhoneDisplay(state.botPhone)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setNewChatOpen((prev) => !prev)}
                title="Start new chat by phone number"
                aria-label="New chat"
                className="w-9 h-9 rounded-lg hover:bg-white/[0.06] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void handleRefreshChats()}
                disabled={refreshingChats}
                title="Refresh chats"
                aria-label="Refresh chats"
                className="w-9 h-9 rounded-lg hover:bg-white/[0.06] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${refreshingChats ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* New Chat by Phone Form */}
          {newChatOpen && (
            <form
              onSubmit={(e) => void handleStartNewChat(e)}
              className="p-3 border-b border-white/[0.07] bg-[#0F1726] space-y-2"
            >
              <label
                htmlFor="wa-new-chat-phone"
                className="block text-[11px] font-medium text-slate-300"
              >
                Message any WhatsApp number (include country code)
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Phone className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="wa-new-chat-phone"
                    type="tel"
                    value={newChatPhone}
                    onChange={(e) => setNewChatPhone(e.target.value)}
                    placeholder="e.g. 233501234567"
                    className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#080C14] border border-white/[0.1] text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={startingChat}
                  className="h-9 px-3 rounded-lg mx-accent-btn text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  {startingChat ? '...' : 'Chat'}
                </button>
              </div>
            </form>
          )}

          {/* Search & Filter Controls */}
          <div className="p-3 border-b border-white/[0.06] space-y-2.5 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chats or numbers..."
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#070B12] border border-white/[0.08] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
              />
            </div>

            <div className="grid grid-cols-3 gap-1 bg-[#070B12] p-1 rounded-lg border border-white/[0.06]">
              {(['all', 'unread', 'groups'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`h-7 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                    filter === tab
                      ? 'bg-[#151F30] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {/* Chats List */}
          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.04]">
            {filteredChats.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                <p>No conversations match this filter yet.</p>
                <button
                  type="button"
                  onClick={() => setNewChatOpen(true)}
                  className="text-emerald-400 hover:text-emerald-300 underline cursor-pointer"
                >
                  Start a new chat
                </button>
              </div>
            ) : (
              filteredChats.map((chat) => {
                const active = chat.jid === selectedJid;
                const avatarUrl = avatars[chat.jid];
                const isTyping =
                  chat.presence === 'composing' || chat.presence === 'recording';
                return (
                  <button
                    key={chat.jid}
                    type="button"
                    onClick={() => setSelectedJid(chat.jid)}
                    className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      active ? 'bg-[#152033]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={chat.name}
                        className="w-11 h-11 rounded-full object-cover border border-white/[0.08] shrink-0"
                      />
                    ) : (
                      <div
                        className={`w-11 h-11 rounded-full flex items-center justify-center font-semibold text-xs shrink-0 border ${
                          chat.isGroup
                            ? 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                            : 'bg-slate-800 border-white/[0.08] text-slate-200'
                        }`}
                      >
                        {chat.isGroup ? (
                          <Users className="w-4 h-4" />
                        ) : (
                          getInitials(chat.name)
                        )}
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-white truncate">
                          {chat.name}
                        </p>
                        <span
                          className={`text-[11px] font-mono tabular-nums shrink-0 ${
                            chat.unreadCount > 0 ? 'text-emerald-400' : 'text-slate-500'
                          }`}
                        >
                          {formatChatTime(chat.lastMessageTimestamp)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p
                          className={`text-xs truncate ${
                            isTyping ? 'text-emerald-400 font-medium' : 'text-slate-400'
                          }`}
                        >
                          {chat.presence === 'composing'
                            ? 'typing...'
                            : chat.presence === 'recording'
                              ? 'recording audio...'
                              : chat.lastMessageFromMe && chat.lastMessageText
                                ? `You: ${chat.lastMessageText}`
                                : chat.lastMessageText || 'No messages synced yet'}
                        </p>
                        {chat.unreadCount > 0 && (
                          <span className="min-w-5 h-5 px-1.5 rounded-full bg-emerald-500 text-[#04100B] text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0">
                            {chat.unreadCount > 99 ? '99+' : chat.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Pane: Active Conversation */}
        <section
          className={`flex-1 flex flex-col min-w-0 bg-[#070B13] ${
            selectedJid ? 'flex' : 'hidden md:flex'
          }`}
        >
          {!activeChat ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-[#101827] border border-white/[0.08] flex items-center justify-center text-emerald-400">
                <MessageSquare className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h3 className="text-lg font-display font-semibold text-white">
                  MARISEL WhatsApp Web
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Pick a conversation on the left or start a new chat by phone number. All messages, media, voice notes, and reactions flow live through your linked WhatsApp account.
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-2">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>End-to-end encrypted Multi-Device companion session</span>
              </div>
            </div>
          ) : (
            <>
              {/* Active Chat Header */}
              <header className="h-16 px-4 border-b border-white/[0.08] bg-[#0B111C] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedJid(null)}
                    aria-label="Back to chats"
                    className="md:hidden p-1.5 -ml-1 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>

                  {avatars[activeChat.jid] ? (
                    <img
                      src={avatars[activeChat.jid]!}
                      alt={activeChat.name}
                      className="w-10 h-10 rounded-full object-cover border border-white/[0.08] shrink-0"
                    />
                  ) : (
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-xs shrink-0 border ${
                        activeChat.isGroup
                          ? 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                          : 'bg-slate-800 border-white/[0.08] text-slate-200'
                      }`}
                    >
                      {activeChat.isGroup ? (
                        <Users className="w-4 h-4" />
                      ) : (
                        getInitials(activeChat.name)
                      )}
                    </div>
                  )}

                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-white truncate">
                      {activeChat.name}
                    </h2>
                    <p
                      className={`text-[11px] truncate ${
                        activeChat.presence === 'composing' ||
                        activeChat.presence === 'recording'
                          ? 'text-emerald-400 font-medium'
                          : 'text-slate-400 font-mono'
                      }`}
                    >
                      {activeChat.presence === 'composing'
                        ? 'typing...'
                        : activeChat.presence === 'recording'
                          ? 'recording audio...'
                          : activeChat.isGroup
                            ? `Group${activeChat.participantCount ? ` · ${activeChat.participantCount} members` : ''}`
                            : activeChat.phone
                              ? `+${activeChat.phone}`
                              : activeChat.jid}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void loadChatMessages(activeChat.jid)}
                  disabled={loadingMessages}
                  className="h-9 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-slate-300 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingMessages ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Sync</span>
                </button>
              </header>

              {/* Message Feed */}
              <div
                ref={messageListRef}
                className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-2.5"
              >
                {loadingMessages && activeMessages.length === 0 ? (
                  <div className="text-center py-12 text-xs text-slate-500">
                    Loading messages...
                  </div>
                ) : activeMessages.length === 0 ? (
                  <div className="text-center py-12 text-xs text-slate-500">
                    No messages cached for this conversation yet. Send a message below to start chatting.
                  </div>
                ) : (
                  activeMessages.map((msg) => {
                    const mediaSrc = msg.hasMedia
                      ? `/api/wa/media/${encodeURIComponent(msg.id)}`
                      : null;
                    const reactionGroups = msg.reactions.reduce<Record<string, number>>(
                      (acc, r) => {
                        acc[r.emoji] = (acc[r.emoji] || 0) + 1;
                        return acc;
                      },
                      {}
                    );

                    return (
                      <div
                        key={msg.id}
                        className={`group flex flex-col ${
                          msg.fromMe ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div className="relative max-w-[85%] sm:max-w-[70%]">
                          {/* Hover Actions */}
                          {!msg.deleted && (
                            <div
                              className={`hidden group-hover:flex items-center gap-1 absolute top-1 z-10 bg-[#0F1725] border border-white/[0.1] rounded-lg px-1.5 py-1 shadow-xl ${
                                msg.fromMe ? '-left-24' : '-right-20'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyTo(msg);
                                  composerRef.current?.focus();
                                }}
                                title="Reply"
                                className="p-1 text-slate-300 hover:text-white cursor-pointer"
                              >
                                <Reply className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setReactionTargetId((prev) =>
                                    prev === msg.id ? null : msg.id
                                  )
                                }
                                title="React"
                                className="p-1 text-slate-300 hover:text-white cursor-pointer"
                              >
                                <Smile className="w-3.5 h-3.5" />
                              </button>
                              {msg.fromMe && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteMessage(msg.id)}
                                  title="Delete for everyone"
                                  className="p-1 text-slate-300 hover:text-red-400 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}

                          {/* Reaction Picker Popover */}
                          {reactionTargetId === msg.id && (
                            <div
                              className={`absolute -top-10 z-20 flex items-center gap-1 bg-[#101827] border border-white/[0.12] rounded-xl px-2 py-1 shadow-xl ${
                                msg.fromMe ? 'right-0' : 'left-0'
                              }`}
                            >
                              {QUICK_REACTIONS.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => void handleReact(msg.id, emoji)}
                                  className="w-7 h-7 rounded-lg hover:bg-white/[0.08] text-base flex items-center justify-center cursor-pointer"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Message Bubble */}
                          <div
                            className={`rounded-2xl px-3.5 py-2.5 text-sm border ${
                              msg.fromMe
                                ? 'bg-[#0E3A2F] border-emerald-500/25 text-slate-100 rounded-tr-sm'
                                : 'bg-[#111927] border-white/[0.08] text-slate-100 rounded-tl-sm'
                            }`}
                          >
                            {activeChat.isGroup && !msg.fromMe && (
                              <p className="text-[11px] font-semibold text-sky-300 mb-1">
                                {msg.senderName}
                              </p>
                            )}

                            {msg.quoted && (
                              <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-black/30 border-l-2 border-emerald-400 text-xs">
                                <p className="font-semibold text-emerald-300 truncate">
                                  {msg.quoted.senderName || 'Quoted'}
                                </p>
                                <p className="text-slate-300 truncate">{msg.quoted.text}</p>
                              </div>
                            )}

                            {msg.deleted ? (
                              <p className="italic text-xs text-slate-400">
                                This message was deleted
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {mediaSrc && msg.messageType === 'image' && (
                                  <a
                                    href={mediaSrc}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="block"
                                  >
                                    <img
                                      src={mediaSrc}
                                      alt={msg.caption || 'WhatsApp image'}
                                      loading="lazy"
                                      className="max-h-72 rounded-xl object-cover border border-white/[0.08]"
                                    />
                                  </a>
                                )}

                                {mediaSrc && msg.messageType === 'sticker' && (
                                  <img
                                    src={mediaSrc}
                                    alt="Sticker"
                                    loading="lazy"
                                    className="w-28 h-28 object-contain"
                                  />
                                )}

                                {mediaSrc && msg.messageType === 'video' && (
                                  <video
                                    src={mediaSrc}
                                    controls
                                    preload="metadata"
                                    className="max-h-72 w-full rounded-xl border border-white/[0.08] bg-black"
                                  />
                                )}

                                {mediaSrc &&
                                  (msg.messageType === 'audio' || msg.messageType === 'ptt') && (
                                    <audio
                                      src={mediaSrc}
                                      controls
                                      preload="metadata"
                                      className="w-60 max-w-full h-9"
                                    />
                                  )}

                                {mediaSrc && msg.messageType === 'document' && (
                                  <a
                                    href={`${mediaSrc}?download=1`}
                                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-black/30 border border-white/[0.08] hover:border-emerald-500/40 transition-colors"
                                  >
                                    <FileText className="w-5 h-5 text-emerald-400 shrink-0" />
                                    <span className="text-xs text-slate-200 truncate flex-1">
                                      {msg.fileName || 'Document'}
                                    </span>
                                    <Download className="w-4 h-4 text-slate-400 shrink-0" />
                                  </a>
                                )}

                                {msg.text && (
                                  <p className="whitespace-pre-wrap break-words leading-relaxed text-[13.5px]">
                                    {msg.text}
                                  </p>
                                )}
                              </div>
                            )}

                            {/* Timestamp & Delivery Status Ticks */}
                            <div className="mt-1 flex items-center justify-end gap-1 text-[10px] font-mono tabular-nums text-slate-400">
                              {msg.isViewOnce && (
                                <span className="text-amber-300 mr-1">View Once</span>
                              )}
                              <span>{formatMessageTime(msg.timestamp)}</span>
                              {msg.fromMe && !msg.deleted && (
                                <span className="inline-flex items-center">
                                  {msg.status === 'pending' ? (
                                    <Clock className="w-3 h-3 text-slate-400" />
                                  ) : msg.status === 'read' ? (
                                    <CheckCheck className="w-3.5 h-3.5 text-sky-400" />
                                  ) : msg.status === 'delivered' ? (
                                    <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Reactions Row */}
                          {Object.keys(reactionGroups).length > 0 && (
                            <div
                              className={`flex flex-wrap gap-1 mt-1 ${
                                msg.fromMe ? 'justify-end' : 'justify-start'
                              }`}
                            >
                              {Object.entries(reactionGroups).map(([emoji, count]) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => void handleReact(msg.id, emoji)}
                                  className="px-1.5 py-0.5 rounded-full bg-[#121B2B] border border-white/[0.1] text-xs text-slate-200 flex items-center gap-1 cursor-pointer hover:border-emerald-500/40"
                                >
                                  <span>{emoji}</span>
                                  {count > 1 && (
                                    <span className="text-[10px] font-mono text-slate-400">
                                      {count}
                                    </span>
                                  )}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Composer Bars: Reply & Pending Attachment */}
              <div className="border-t border-white/[0.08] bg-[#0B111C] p-3 space-y-2.5 shrink-0">
                {replyTo && (
                  <div className="px-3 py-2 rounded-xl bg-[#101827] border-l-2 border-emerald-400 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-emerald-300 truncate">
                        Replying to {replyTo.fromMe ? 'yourself' : replyTo.senderName}
                      </p>
                      <p className="text-slate-400 truncate">
                        {replyTo.text || `[${replyTo.messageType}]`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {pendingAttachment && (
                  <div className="px-3 py-2 rounded-xl bg-[#101827] border border-white/[0.08] flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {pendingAttachment.previewUrl ? (
                        <img
                          src={pendingAttachment.previewUrl}
                          alt={pendingAttachment.fileName}
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <FileText className="w-5 h-5 text-emerald-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-white font-medium truncate">
                          {pendingAttachment.fileName}
                        </p>
                        <p className="text-slate-400 capitalize">{pendingAttachment.kind}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (pendingAttachment.previewUrl) {
                          URL.revokeObjectURL(pendingAttachment.previewUrl);
                        }
                        setPendingAttachment(null);
                      }}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {showEmojiPicker && (
                  <div className="flex flex-wrap gap-1.5 p-2 rounded-xl bg-[#0F1726] border border-white/[0.08]">
                    {COMPOSER_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          setDraftText((prev) => `${prev}${emoji}`);
                          composerRef.current?.focus();
                        }}
                        className="w-8 h-8 rounded-lg hover:bg-white/[0.08] text-lg flex items-center justify-center cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}

                {/* Main Input Row */}
                {isRecording ? (
                  <div className="flex items-center justify-between gap-3 h-11 px-4 rounded-xl bg-red-500/10 border border-red-500/30">
                    <div className="flex items-center gap-2.5 text-xs text-red-200 font-mono">
                      <Mic className="w-4 h-4 text-red-400" />
                      <span>Recording voice note · {formatRecordingTimer(recordingSec)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => stopVoiceRecording(true)}
                        className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => stopVoiceRecording(false)}
                        className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>Send Voice Note</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-end gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.zip,.txt"
                      onChange={handleFilePicked}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEmojiPicker((prev) => !prev)}
                      title="Insert emoji"
                      aria-label="Toggle emoji picker"
                      className="w-10 h-10 rounded-xl bg-[#070B12] hover:bg-white/[0.06] border border-white/[0.08] text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Smile className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Attach photo, video, audio, or document"
                      aria-label="Attach media"
                      className="w-10 h-10 rounded-xl bg-[#070B12] hover:bg-white/[0.06] border border-white/[0.08] text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>

                    <textarea
                      ref={composerRef}
                      rows={1}
                      value={draftText}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      onBlur={() => {
                        if (selectedJid && isConnected) onEmitPresence(selectedJid, 'paused');
                      }}
                      placeholder="Type a message (Enter to send, Shift+Enter for new line)"
                      className="flex-1 min-h-10 max-h-28 py-2.5 px-3.5 rounded-xl bg-[#070B12] border border-white/[0.09] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/70 resize-none"
                    />

                    {draftText.trim() || pendingAttachment ? (
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => void handleSendMessage()}
                        aria-label="Send message"
                        className="w-10 h-10 rounded-xl mx-accent-btn flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void startVoiceRecording()}
                        title="Record voice note"
                        aria-label="Record voice note"
                        className="w-10 h-10 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-emerald-300 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Mic className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

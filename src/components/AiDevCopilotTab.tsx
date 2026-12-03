import { useState, useRef, useEffect, type FormEvent } from 'react';
import { Bot, Cpu, Send, Sparkles, Terminal, Trash2, Zap } from 'lucide-react';

interface AiDevCopilotTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
}

interface ChatMessage {
  id: string;
  sender: 'admin' | 'ai';
  text: string;
  timestamp: string;
}

const QUICK_PROMPTS = [
  'How do I add a new custom Baileys command plugin?',
  'Explain how the Ethical Hacking & SQLi Lab works.',
  'How do I configure the AI model and persona?',
  'Give me a snippet for a scheduled broadcast task.',
  'How does the 100% in-web Temp SMS inbox function?',
];

export function AiDevCopilotTab({ apiFetch }: AiDevCopilotTabProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome_1',
      sender: 'ai',
      text: 'Hello Admin! I am your embedded AI Developer clone for MARISEL-X ULTRA. Ask me anything about writing custom WhatsApp commands, modifying bot features, debugging runtime logs, or optimizing your platform!',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  const handleSend = async (textToSend?: string) => {
    const prompt = (textToSend || input).trim();
    if (!prompt || busy) return;

    if (!textToSend) setInput('');
    setError(null);

    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}`,
      sender: 'admin',
      text: prompt,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setBusy(true);

    try {
      const res = await apiFetch<{ reply: string }>('/api/dev-copilot/chat', {
        method: 'POST',
        body: JSON.stringify({ prompt }),
      });

      const aiMsg: ChatMessage = {
        id: `ai_${Date.now()}`,
        sender: 'ai',
        text: res.reply || 'I processed your request, but received an empty response.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Copilot request failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="spatial-surface rounded-2xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5" />
              <span>Embedded AI Developer Copilot · Direct Architectural Assistance</span>
            </p>
            <h1 className="text-xl md:text-2xl font-semibold text-white tracking-tight mt-1">
              AI Dev Copilot Console
            </h1>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Collaborate with your AI developer clone right here on the web to generate code, design custom WhatsApp commands, inspect security modules, and update your platform in real time.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setMessages([
                  {
                    id: 'welcome_1',
                    sender: 'ai',
                    text: 'Chat history cleared. How can I assist you with your platform updates today?',
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  },
                ])
              }
              className="h-9 px-3.5 rounded-xl bg-[#0D1524] hover:bg-red-500/15 border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-red-300 flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Chat</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-2 border-t border-white/[0.06]">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp}
              type="button"
              disabled={busy}
              onClick={() => void handleSend(qp)}
              className="px-3 py-1.5 rounded-xl bg-[#090F1A] hover:bg-[#142035] border border-white/[0.07] text-xs text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-emerald-400" />
              <span>{qp}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Chat Messages Console */}
      <section className="spatial-surface rounded-2xl p-5 flex flex-col h-[520px]">
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.06] text-xs font-mono text-slate-400">
          <span className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-emerald-400" />
            <span>MARISEL-X ULTRA AI Developer Engine (@google/genai)</span>
          </span>
          <span className="text-emerald-400 flex items-center gap-1">
            <Zap className="w-3 h-3" />
            <span>Ready</span>
          </span>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-2">
          {messages.map((m) => {
            const isAdmin = m.sender === 'admin';
            return (
              <div
                key={m.id}
                className={`flex gap-3 max-w-3xl ${isAdmin ? 'ml-auto flex-row-reverse' : 'mr-auto'}`}
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isAdmin ? 'bg-emerald-600 text-white' : 'bg-[#152238] text-emerald-400 border border-white/[0.08]'
                  }`}
                >
                  {isAdmin ? <Bot className="w-4 h-4" /> : <Cpu className="w-4 h-4" />}
                </div>
                <div
                  className={`p-4 rounded-2xl space-y-1 text-xs leading-relaxed ${
                    isAdmin
                      ? 'bg-emerald-600/20 border border-emerald-500/30 text-white rounded-tr-none'
                      : 'bg-[#0A101B] border border-white/[0.07] text-slate-200 rounded-tl-none font-mono'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4 text-[10px] opacity-65 mb-1">
                    <span className="font-semibold">{isAdmin ? 'Admin (You)' : 'AI Developer Clone'}</span>
                    <span>{m.timestamp}</span>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans break-words">{m.text}</pre>
                </div>
              </div>
            );
          })}
          {busy && (
            <div className="flex gap-3 max-w-md mr-auto items-center">
              <div className="w-8 h-8 rounded-xl bg-[#152238] text-emerald-400 border border-white/[0.08] flex items-center justify-center">
                <Cpu className="w-4 h-4 animate-pulse" />
              </div>
              <div className="p-3.5 rounded-2xl bg-[#0A101B] border border-white/[0.07] text-xs text-slate-400 font-mono flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                <span>AI Developer is thinking & writing code...</span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {error && (
          <div className="p-3 mb-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300">
            {error}
          </div>
        )}

        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void handleSend();
          }}
          className="flex gap-2 pt-3 border-t border-white/[0.06]"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={busy}
            placeholder="Ask your AI Developer clone for code updates, command plugins, or architectural help..."
            className="flex-1 h-11 bg-[#070B12] border border-white/[0.08] rounded-xl px-4 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </form>
      </section>
    </div>
  );
}

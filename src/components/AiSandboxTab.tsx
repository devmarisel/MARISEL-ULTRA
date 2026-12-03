import { useRef, useState, type FormEvent } from 'react';
import {
  Bot,
  Send,
  RefreshCw,
  Cpu,
  MessageSquare,
  Copy,
  Check,
  Zap,
  Mic,
  MicOff,
  Volume2,
  Square,
  Download,
} from 'lucide-react';

interface AiSandboxTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
}

const PERSONA_PRESETS = [
  {
    name: 'MARISEL-X ULTRA Core',
    desc: 'Balanced, sharp WhatsApp Multi-Device assistant engineered by MARISEL DEV.',
    prompt:
      'You are MARISEL-X ULTRA, a sharp, helpful, and reliable WhatsApp Multi-Device assistant engineered by MARISEL DEV. Assist directly with educational, technical, coding, productivity, and general user questions clearly and concisely.',
  },
  {
    name: 'Senior Full-Stack Architect',
    desc: 'TypeScript, Node.js, React, and systems architecture with production code.',
    prompt:
      'You are an elite Principal Software Engineer. Provide robust, clean, and production-ready code with concise explanations focused on performance, type safety, and security.',
  },
  {
    name: 'Quantitative Market Analyst',
    desc: 'Objective financial risk evaluation, macro trends, and valuation math.',
    prompt:
      'You are a senior quantitative financial analyst. Provide objective market analysis, risk evaluation, and financial math formulas.',
  },
  {
    name: 'Technical Copywriter',
    desc: 'Crisp product documentation, release notes, and clear messaging.',
    prompt:
      'You are a senior technical writer and copywriter specializing in crisp, scannable copy and clear product communication.',
  },
  {
    name: 'AI Bug Fixer & Debugger',
    desc: 'Root-cause stack trace diagnostics and patched code fixes.',
    prompt:
      'You are an expert software debugger. Diagnose the root cause concisely, highlight edge cases, and output the fixed TypeScript/JavaScript snippet.',
  },
  {
    name: 'AI Study Tutor & Summarizer',
    desc: 'Break down dense topics into step-by-step explanations and bullet summaries.',
    prompt:
      'You are a clear, patient technical tutor. Summarize complex material cleanly, give concrete examples, and check key takeaways.',
  },
  {
    name: 'AI Multi-Language Translator',
    desc: 'Translate technical & natural copy cleanly preserving tone and formatting.',
    prompt:
      'You are a precision translator. Translate user text accurately into the requested language while preserving markdown formatting and nuance.',
  },
];

export function AiSandboxTab({ apiFetch }: AiSandboxTabProps) {
  const [selectedPersona, setSelectedPersona] = useState(PERSONA_PRESETS[0]);
  const [customSystemPrompt, setCustomSystemPrompt] = useState(PERSONA_PRESETS[0].prompt);
  const [userPrompt, setUserPrompt] = useState('');
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(1024);
  const [modelName, setModelName] = useState('gemini-4-hydrogen');
  const [chatHistory, setChatHistory] = useState<
    Array<{ role: 'user' | 'assistant'; text: string; time: string; model?: string }>
  >([
    {
      role: 'assistant',
      text: 'Live Gemini AI Sandbox ready. Select a persona, tune temperature or max tokens, and send a real prompt below.',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [dictating, setDictating] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const recognitionRef = useRef<any>(null);

  const handleSelectPersona = (p: (typeof PERSONA_PRESETS)[0]) => {
    setSelectedPersona(p);
    setCustomSystemPrompt(p.prompt);
  };

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSpeakToggle = (text: string, idx: number) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setError('Speech synthesis is not supported by this browser.');
      return;
    }
    if (speakingIdx === idx) {
      window.speechSynthesis.cancel();
      setSpeakingIdx(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    utterance.onend = () => setSpeakingIdx(null);
    utterance.onerror = () => setSpeakingIdx(null);
    setSpeakingIdx(idx);
    window.speechSynthesis.speak(utterance);
  };

  const handleToggleDictation = () => {
    if (dictating && recognitionRef.current) {
      recognitionRef.current.stop();
      setDictating(false);
      return;
    }
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice dictation is not supported in this browser.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setUserPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setDictating(false);
    rec.onend = () => setDictating(false);
    recognitionRef.current = rec;
    setDictating(true);
    rec.start();
  };

  const handleExportTranscript = () => {
    const md = chatHistory
      .map(
        (m) =>
          `### ${m.role === 'user' ? 'User' : selectedPersona.name} (${m.time})\n\n${m.text}\n`
      )
      .join('\n---\n\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marisel-ai-transcript-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearSandbox = async () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingIdx(null);
    setChatHistory([]);
    setError(null);
    try {
      await apiFetch('/api/ai/clear-contexts', { method: 'POST' });
    } catch {
      // Ignore server context reset error
    }
  };

  const handleSendPrompt = async (e: FormEvent) => {
    e.preventDefault();
    if (!userPrompt.trim() || submitting) return;

    const q = userPrompt.trim();
    setUserPrompt('');
    setError(null);

    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setChatHistory((prev) => [...prev, { role: 'user', text: q, time: now }]);
    setSubmitting(true);

    try {
      const res = await apiFetch<{ reply: string; model: string }>('/api/ai/test', {
        method: 'POST',
        body: JSON.stringify({
          prompt: q,
          systemInstruction: customSystemPrompt,
          temperature,
          maxOutputTokens: maxTokens,
          model: modelName,
          sandbox: true,
        }),
      });

      setChatHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          model: res.model,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gemini AI request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="spatial-surface rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
            <Bot className="w-3.5 h-3.5" />
            <span>Live Gemini API Inference</span>
          </p>
          <h1 className="text-xl md:text-2xl font-semibold text-white tracking-tight mt-1">
            AI Sandbox & Persona Playground
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Test real prompts directly against Google Gemini with voice dictation, speech readout, custom instructions, and sampling parameters.
          </p>
        </div>

        <div className="px-3 py-1.5 rounded-lg bg-[#0A101B] border border-white/[0.08] text-xs font-mono text-slate-300 flex items-center gap-2 shrink-0">
          <Zap className="w-3.5 h-3.5 text-emerald-400" />
          <span>{modelName}</span>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 spatial-surface rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Cpu className="w-4 h-4 text-emerald-400" />
            <span>Model & Persona Config</span>
          </h3>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Gemini Model Variant
            </label>
            <select
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              className="w-full h-10 bg-[#090D14] border border-white/[0.09] rounded-lg px-3 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (Fast)</option>
              <option value="gemini-2.5-pro">gemini-2.5-pro (Reasoning)</option>
              <option value="gemini-2.5-flash">gemini-2.5-flash (Balanced)</option>
            </select>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-300">
              Preset System Personas
            </label>
            <div className="space-y-2">
              {PERSONA_PRESETS.map((p) => {
                const active = selectedPersona.name === p.name;
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => handleSelectPersona(p)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600/15 border-emerald-500/40 text-white'
                        : 'bg-[#151D2C] border-white/[0.06] text-slate-300 hover:text-white hover:border-white/[0.14]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{p.name}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">{p.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Active System Instruction
            </label>
            <textarea
              value={customSystemPrompt}
              onChange={(e) => setCustomSystemPrompt(e.target.value)}
              rows={4}
              className="w-full bg-[#090D14] border border-white/[0.09] rounded-lg p-3 text-xs text-white focus:outline-none focus:border-emerald-500 resize-none font-mono"
            />
          </div>

          <div className="space-y-3 pt-2 border-t border-white/[0.06]">
            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>Temperature</span>
                <span className="font-mono text-emerald-400">{temperature}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={temperature}
                onChange={(e) => setTemperature(Number(e.target.value))}
                className="w-full h-1 bg-white/[0.1] rounded-lg accent-emerald-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>Max Output Tokens</span>
                <span className="font-mono text-emerald-400">{maxTokens}</span>
              </div>
              <input
                type="range"
                min={256}
                max={4096}
                step={256}
                value={maxTokens}
                onChange={(e) => setMaxTokens(Number(e.target.value))}
                className="w-full h-1 bg-white/[0.1] rounded-lg accent-emerald-500 cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 spatial-surface rounded-2xl p-5 flex flex-col h-[680px]">
          <div className="flex items-center justify-between pb-4 border-b border-white/[0.07]">
            <div className="flex items-center gap-2.5">
              <MessageSquare className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-white">Live Gemini Conversation</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={chatHistory.length === 0}
                onClick={handleExportTranscript}
                className="px-3 py-1.5 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] disabled:opacity-40 text-xs font-medium text-slate-300 transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                <span>Export .MD</span>
              </button>
              <button
                type="button"
                onClick={() => void handleClearSandbox()}
                className="px-3 py-1.5 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] text-xs font-medium text-slate-300 transition-colors cursor-pointer"
              >
                Clear Context
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
            {chatHistory.map((msg, idx) => (
              <div
                key={idx}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                    <Bot className="w-4 h-4" />
                  </div>
                )}
                <div
                  className={`max-w-[82%] p-3.5 rounded-xl text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#151D2C] border border-white/[0.07] text-slate-200 whitespace-pre-wrap'
                  }`}
                >
                  <div className="text-[10px] opacity-75 mb-1.5 flex items-center justify-between gap-4 font-mono">
                    <span>
                      {msg.role === 'user'
                        ? 'You'
                        : `${selectedPersona.name}${msg.model ? ` · ${msg.model}` : ''}`}
                    </span>
                    <span className="flex items-center gap-2">
                      <span>{msg.time}</span>
                      {msg.role === 'assistant' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSpeakToggle(msg.text, idx)}
                            title={speakingIdx === idx ? 'Stop readout' : 'Neural voice readout'}
                            className="hover:text-white cursor-pointer"
                          >
                            {speakingIdx === idx ? (
                              <Square className="w-3 h-3 text-sky-400" />
                            ) : (
                              <Volume2 className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopy(msg.text, idx)}
                            title="Copy response"
                            className="hover:text-white cursor-pointer"
                          >
                            {copiedIdx === idx ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          </button>
                        </>
                      )}
                    </span>
                  </div>
                  <div className="break-words">{msg.text}</div>
                </div>
              </div>
            ))}
            {submitting && (
              <div className="flex gap-2.5 items-center text-slate-400 text-xs">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                <span>Generating response via Gemini API...</span>
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 mb-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSendPrompt} className="pt-4 border-t border-white/[0.07] flex gap-2.5">
            <button
              type="button"
              onClick={handleToggleDictation}
              title={dictating ? 'Stop voice dictation' : 'Dictate prompt by voice'}
              className={`h-11 w-11 rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                dictating
                  ? 'bg-red-500/20 border-red-500/40 text-red-300'
                  : 'bg-[#090D14] border-white/[0.09] text-slate-300 hover:text-white hover:border-emerald-500/40'
              }`}
            >
              {dictating ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={userPrompt}
              onChange={(e) => setUserPrompt(e.target.value)}
              placeholder={dictating ? 'Listening for voice prompt...' : 'Send a prompt to Gemini...'}
              disabled={submitting}
              className="flex-1 h-11 bg-[#090D14] border border-white/[0.09] rounded-lg px-4 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={submitting || !userPrompt.trim()}
              className="h-11 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

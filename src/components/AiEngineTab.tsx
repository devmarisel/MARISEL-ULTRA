import { useEffect, useState, type FormEvent } from 'react';
import { Eraser, Save, Send, Sparkles } from 'lucide-react';
import type { BotConfig, BotRuntimeState, SupportedAiModel } from '../types';

interface AiEngineTabProps {
  state: BotRuntimeState;
  onUpdateConfig: (patch: Partial<BotConfig>) => Promise<void>;
  onTestAi: (prompt: string) => Promise<{ reply: string; model: string }>;
  onClearContexts: () => Promise<number>;
}

export function AiEngineTab({
  state,
  onUpdateConfig,
  onTestAi,
  onClearContexts,
}: AiEngineTabProps) {
  const [aiEnabled, setAiEnabled] = useState(state.config.aiEnabled);
  const [aiModel, setAiModel] = useState<SupportedAiModel>(state.config.aiModel);
  const [aiChatbotGlobal, setAiChatbotGlobal] = useState(
    state.config.aiChatbotGlobal
  );
  const [aiPersonality, setAiPersonality] = useState(state.config.aiPersonality);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [testPrompt, setTestPrompt] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    prompt: string;
    reply: string;
    model: string;
  } | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    setAiEnabled(state.config.aiEnabled);
    setAiModel(state.config.aiModel);
    setAiChatbotGlobal(state.config.aiChatbotGlobal);
    setAiPersonality(state.config.aiPersonality);
  }, [
    state.config.aiEnabled,
    state.config.aiModel,
    state.config.aiChatbotGlobal,
    state.config.aiPersonality,
  ]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      await onUpdateConfig({
        aiEnabled,
        aiModel,
        aiChatbotGlobal,
        aiPersonality,
      });
      setSaveMessage('AI settings saved and applied immediately.');
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to save AI settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (e: FormEvent) => {
    e.preventDefault();
    if (!testPrompt.trim()) return;
    setTesting(true);
    setTestError(null);
    try {
      const currentPrompt = testPrompt.trim();
      const res = await onTestAi(currentPrompt);
      setTestResult({
        prompt: currentPrompt,
        reply: res.reply,
        model: res.model,
      });
      setTestPrompt('');
    } catch (err) {
      setTestError(
        err instanceof Error ? err.message : 'Gemini test request failed.'
      );
    } finally {
      setTesting(false);
    }
  };

  const handleClearMemory = async () => {
    setClearing(true);
    setSaveMessage(null);
    try {
      const cleared = await onClearContexts();
      setSaveMessage(`Cleared ${cleared} active conversation context(s).`);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Failed to clear contexts.'
      );
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-7 bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Google Gemini AI Configuration
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Server key status:{' '}
              <span
                className={
                  state.geminiConfigured ? 'text-emerald-400' : 'text-amber-400'
                }
              >
                {state.geminiConfigured
                  ? 'Configured via server environment'
                  : 'Not detected (set GEMINI_API_KEY in Settings > Secrets)'}
              </span>
            </p>
          </div>

          <button
            type="button"
            disabled={clearing}
            onClick={() => void handleClearMemory()}
            className="h-9 px-3.5 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5 text-slate-400" />
            <span>
              Clear AI Memory ({state.activeAiContextsCount})
            </span>
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg bg-[#090D14] border border-white/[0.07] flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-white">Enable AI</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Controls {state.config.prefix}ai and chatbot replies
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={aiEnabled}
                onClick={() => setAiEnabled((v) => !v)}
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  aiEnabled
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-[#151D2C] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {aiEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div className="p-4 rounded-lg bg-[#090D14] border border-white/[0.07] flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-white">
                  Global Auto-Chatbot
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Auto-reply in all direct chats
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={aiChatbotGlobal}
                onClick={() => setAiChatbotGlobal((v) => !v)}
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  aiChatbotGlobal
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-[#151D2C] text-slate-400 border border-white/[0.08]'
                }`}
              >
                {aiChatbotGlobal ? 'Active' : 'Off'}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="gemini-model"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Gemini Model
            </label>
            <select
              id="gemini-model"
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value as SupportedAiModel)}
              className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 text-sm text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="gemini-4-hydrogen">
                gemini-4-hydrogen (Balanced intelligence & speed)
              </option>
              <option value="gemini-3.1-flash-lite">
                gemini-3.1-flash-lite (Ultra-low latency)
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="ai-personality"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              AI Personality & System Instruction
            </label>
            <textarea
              id="ai-personality"
              rows={5}
              value={aiPersonality}
              onChange={(e) => setAiPersonality(e.target.value)}
              className="w-full bg-[#090D14] border border-white/[0.1] rounded-lg p-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 leading-relaxed"
              placeholder="Define how MARISEL-X ULTRA responds to users..."
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Applied to every contextual {state.config.prefix}ai and{' '}
              {state.config.prefix}chatbot conversation.
            </p>
          </div>

          {saveError && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
              {saveError}
            </div>
          )}

          {saveMessage && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
              {saveMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save AI Settings'}</span>
          </button>
        </form>
      </section>

      <section className="lg:col-span-5 bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-400" />
          <h3 className="text-base font-semibold text-white">
            Live Gemini Sandbox
          </h3>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Send a real test prompt through the backend Gemini client using your
          saved model and personality instructions.
        </p>

        <form onSubmit={handleTest} className="space-y-3">
          <textarea
            rows={3}
            value={testPrompt}
            onChange={(e) => setTestPrompt(e.target.value)}
            placeholder="Ask MARISEL-X ULTRA anything..."
            className="w-full bg-[#090D14] border border-white/[0.1] rounded-lg p-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={testing || !testPrompt.trim()}
            className="w-full h-10 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] disabled:opacity-50 text-sm font-medium text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Send className="w-4 h-4 text-emerald-400" />
            <span>{testing ? 'Generating...' : 'Run Live AI Test'}</span>
          </button>
        </form>

        {testError && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
            {testError}
          </div>
        )}

        {testResult && (
          <div className="pt-4 border-t border-white/[0.06] space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Response</span>
              <span className="font-mono text-emerald-400">
                {testResult.model}
              </span>
            </div>
            <div className="p-3.5 rounded-lg bg-[#090D14] border border-white/[0.07] text-xs text-slate-200 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
              {testResult.reply}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

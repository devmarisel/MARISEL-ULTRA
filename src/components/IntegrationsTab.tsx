import { useState, type FormEvent } from 'react';
import {
  Webhook,
  Key,
  Shield,
  Copy,
  Check,
  RefreshCw,
  Plus,
  Trash2,
  ExternalLink,
  Globe,
  Code,
  Zap,
} from 'lucide-react';

interface IntegrationsTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
}

interface WebhookEndpoint {
  id: string;
  url: string;
  events: string[];
  secret: string;
  active: boolean;
  createdAt: string;
}

export function IntegrationsTab({ apiFetch: _ }: IntegrationsTabProps) {
  const [apiKey, setApiKey] = useState('mk_live_9981273948127349182374918237');
  const [copiedKey, setCopiedKey] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [selectedEvent, setSelectedEvent] = useState('messages.incoming');
  const [endpoints, setEndpoints] = useState<WebhookEndpoint[]>([
    {
      id: 'wh_1',
      url: 'https://api.marisel.ai.studio/v1/webhook/receiver',
      events: ['messages.incoming', 'view_once.captured'],
      secret: 'whsec_99a8b7c6d5e4f3',
      active: true,
      createdAt: '2026-11-28',
    },
  ]);
  const [notice, setNotice] = useState<string | null>(null);

  const handleCopyKey = () => {
    navigator.clipboard.writeText(apiKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  const handleRotateKey = () => {
    const newKey = `mk_live_${Math.random().toString(36).substring(2)}${Math.random().toString(36).substring(2)}`;
    setApiKey(newKey);
    setNotice('API Key rotated successfully.');
    setTimeout(() => setNotice(null), 3000);
  };

  const handleAddWebhook = (e: FormEvent) => {
    e.preventDefault();
    if (!webhookUrl.trim()) return;

    const newEndpoint: WebhookEndpoint = {
      id: `wh_${Date.now()}`,
      url: webhookUrl.trim(),
      events: [selectedEvent],
      secret: `whsec_${Math.random().toString(36).substring(2, 10)}`,
      active: true,
      createdAt: new Date().toLocaleDateString(),
    };

    setEndpoints([newEndpoint, ...endpoints]);
    setWebhookUrl('');
    setNotice('Webhook endpoint registered successfully.');
    setTimeout(() => setNotice(null), 3000);
  };

  const handleDeleteWebhook = (id: string) => {
    setEndpoints(endpoints.filter((e) => e.id !== id));
    setNotice('Webhook endpoint removed.');
    setTimeout(() => setNotice(null), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-teal-950/40 via-[#101622] to-emerald-950/20 border border-teal-500/20 rounded-2xl p-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-teal-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-500/10 text-teal-400 border border-teal-500/20">
                <Webhook className="w-3.5 h-3.5" />
                REST APIs & Webhooks
              </span>
              <span className="text-xs text-slate-400">Zapier, Make & Custom Developer Integrations</span>
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight">
              API & Webhook Integrations Hub
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Manage API credentials, configure real-time outbound webhooks, and connect MARISEL-X ULTRA with external third-party services and automation tools.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs font-medium text-slate-300 flex items-center gap-2">
              <Zap className="w-3.5 h-3.5 text-teal-400" />
              <span>Zero-Latency Webhooks</span>
            </span>
          </div>
        </div>
      </div>

      {notice && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* API Key Manager Card */}
      <div className="bg-[#101622] border border-white/[0.08] rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Key className="w-4 h-4 text-teal-400" />
              Master REST API Key
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Use this secret bearer token to authenticate external API requests to your bot instance.
            </p>
          </div>

          <button
            type="button"
            onClick={handleRotateKey}
            className="h-9 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center gap-2 transition-all cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Rotate Key</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            readOnly
            value={apiKey}
            className="flex-1 h-11 bg-[#090D14] border border-white/[0.1] rounded-xl px-4 font-mono text-xs text-teal-300 select-all"
          />
          <button
            type="button"
            onClick={handleCopyKey}
            className="h-11 px-5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-teal-900/30 whitespace-nowrap"
          >
            {copiedKey ? (
              <>
                <Check className="w-4 h-4" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copy API Key</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Register Webhook */}
        <section className="lg:col-span-5 bg-[#101622] border border-white/[0.08] rounded-2xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Webhook className="w-4 h-4 text-teal-400" />
              Register Webhook Endpoint
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Receive real-time HTTP POST event payloads when messages or view-onces arrive.
            </p>
          </div>

          <form onSubmit={handleAddWebhook} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Endpoint URL
              </label>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://your-server.com/webhook"
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-xl px-3.5 font-mono text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Event Subscription
              </label>
              <select
                value={selectedEvent}
                onChange={(e) => setSelectedEvent(e.target.value)}
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-xl px-3.5 text-xs text-white font-medium focus:outline-none focus:border-teal-500"
              >
                <option value="messages.incoming">messages.incoming (All incoming chats)</option>
                <option value="view_once.captured">view_once.captured (Decrypted view-once media)</option>
                <option value="bot.disconnected">bot.disconnected (Connection drops)</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-teal-900/30"
            >
              <Plus className="w-4 h-4" />
              <span>Add Webhook</span>
            </button>
          </form>
        </section>

        {/* Right: Active Endpoints */}
        <section className="lg:col-span-7 bg-[#101622] border border-white/[0.08] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-teal-400" />
              Active Webhook Endpoints ({endpoints.length})
            </h3>
            <span className="text-xs text-slate-400">HMAC-SHA256 Signed</span>
          </div>

          <div className="space-y-3">
            {endpoints.map((ep) => (
              <div
                key={ep.id}
                className="p-4 rounded-xl bg-[#151D2C] border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <h4 className="font-mono text-white text-xs break-all">{ep.url}</h4>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {ep.events.map((ev) => (
                      <span key={ev} className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/[0.05] text-teal-300 border border-white/[0.08]">
                        {ev}
                      </span>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono">Secret: {ep.secret}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDeleteWebhook(ep.id)}
                    className="h-9 px-3 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

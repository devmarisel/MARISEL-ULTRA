import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Power,
  RefreshCw,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { formatPhoneDisplay, getStatusLabel } from '../lib/format';
import type { BotRuntimeState } from '../types';

interface PairingTabProps {
  state: BotRuntimeState;
  actionBusy: boolean;
  onRequestPairingCode: (phoneNumber: string) => Promise<string>;
  onConnect: () => Promise<void>;
  onDisconnect: (clearSession: boolean) => Promise<void>;
}

export function PairingTab({
  state,
  actionBusy,
  onRequestPairingCode,
  onConnect,
  onDisconnect,
}: PairingTabProps) {
  const [phoneInput, setPhoneInput] = useState(
    state.config.ownerNumber || ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const isConnected = state.status === 'connected';

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setError(
        'Enter 7 to 15 digits including country code without spaces or "+" (e.g. 233501234567).'
      );
      return;
    }

    setSubmitting(true);
    try {
      await onRequestPairingCode(digits);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to generate pairing code.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCode = async () => {
    if (!state.pairingCode) return;
    try {
      await navigator.clipboard.writeText(state.pairingCode.replace('-', ''));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-7 bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-6">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Phone-Number Multi-Device Pairing
          </h2>
          <p className="text-sm text-slate-400 mt-1 leading-relaxed">
            Link MARISEL-X ULTRA directly to your WhatsApp account using an
            8-character pairing code from Baileys Multi-Device.
          </p>
        </div>

        {isConnected ? (
          <div className="p-5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 space-y-3">
            <p className="text-sm font-medium text-emerald-300">
              Device Already Linked
            </p>
            <p className="text-xs text-slate-300 leading-relaxed">
              Connected as{' '}
              <span className="font-mono text-white">
                {formatPhoneDisplay(state.botPhone)}
              </span>{' '}
              ({state.botPushName || state.config.botName}). To link a different
              WhatsApp number, logout and clear the active session first.
            </p>
            <div className="pt-1">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void onDisconnect(true)}
                className="h-10 px-4 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Logout & Clear Session</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label
                htmlFor="pairing-phone"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                WhatsApp Phone Number (Country Code + Digits)
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  id="pairing-phone"
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="233501234567"
                  disabled={submitting || state.hasSession}
                  className="flex-1 h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={submitting || actionBusy || state.hasSession}
                  className="h-11 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>
                    {submitting ? 'Requesting Code...' : 'Generate Pairing Code'}
                  </span>
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Include your international dialing code without + or spaces
                (example: 14155550199 or 233501234567).
              </p>
            </div>

            {state.hasSession && (
              <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-amber-200">
                  A saved session is currently stored on disk. Reconnect it or
                  clear it to pair a new phone.
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void onConnect()}
                    className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reconnect</span>
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void onDisconnect(true)}
                    className="h-9 px-3 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 text-xs font-medium whitespace-nowrap cursor-pointer"
                  >
                    Clear Session
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300"
              >
                {error}
              </div>
            )}
          </form>
        )}

        {state.pairingCode && !isConnected && (
          <div className="pt-5 border-t border-white/[0.06] space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-400">
                  Active Pairing Code for +{state.pairingPhoneNumber}
                </p>
                <p className="mt-2 text-3xl sm:text-4xl font-mono font-semibold tracking-[0.18em] text-emerald-400">
                  {state.pairingCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="h-10 px-4 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-xs font-medium text-slate-100 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Code</span>
                  </>
                )}
              </button>
            </div>

            <ol className="space-y-1.5 text-xs text-slate-300 list-decimal list-inside leading-relaxed">
              <li>Open WhatsApp on your primary mobile device.</li>
              <li>Go to Settings (or Menu) and tap Linked Devices.</li>
              <li>Tap Link a Device, then choose Link with phone number instead.</li>
              <li>Enter the 8-character code shown above before it expires.</li>
            </ol>
          </div>
        )}
      </section>

      <section className="lg:col-span-5 bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Smartphone className="w-4 h-4 text-emerald-400" />
          <h3 className="text-base font-semibold text-white">
            Session Diagnostics
          </h3>
        </div>

        <dl className="divide-y divide-white/[0.06] text-sm">
          <div className="py-3 flex items-center justify-between gap-4">
            <dt className="text-slate-400">Connection State</dt>
            <dd className="font-mono text-slate-100">
              {getStatusLabel(state.status)}
            </dd>
          </div>
          <div className="py-3 flex items-center justify-between gap-4">
            <dt className="text-slate-400">Stored Credentials</dt>
            <dd className="font-mono text-slate-100">
              {state.hasSession ? 'Saved (Protected)' : 'None'}
            </dd>
          </div>
          <div className="py-3 flex items-center justify-between gap-4">
            <dt className="text-slate-400">Linked Account</dt>
            <dd className="font-mono text-slate-100">
              {formatPhoneDisplay(state.botPhone)}
            </dd>
          </div>
          <div className="py-3 flex items-center justify-between gap-4">
            <dt className="text-slate-400">Reconnect Attempts</dt>
            <dd className="font-mono text-slate-100">
              {state.reconnectAttempt}
            </dd>
          </div>
          <div className="py-3 flex items-start justify-between gap-4">
            <dt className="text-slate-400 shrink-0">Last Notice</dt>
            <dd className="text-xs text-right text-slate-300 break-words">
              {state.lastDisconnectReason || 'No disconnection events'}
            </dd>
          </div>
        </dl>

        <div className="pt-2 flex flex-wrap gap-2.5">
          {isConnected && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void onDisconnect(false)}
              className="h-10 px-4 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Power className="w-4 h-4 text-amber-400" />
              <span>Pause Socket</span>
            </button>
          )}
          {(isConnected || state.hasSession || state.pairingCode) && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void onDisconnect(true)}
              className="h-10 px-4 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-xs font-medium text-red-300 flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Disconnect & Wipe Session</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

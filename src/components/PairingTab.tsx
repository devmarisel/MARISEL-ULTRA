import { useState, useEffect, type FormEvent } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Power,
  RefreshCw,
  Smartphone,
  Trash2,
  QrCode,
  Radio,
  Timer,
  ShieldCheck,
  ArrowRight,
  ExternalLink,
  Flame,
  Globe,
  MessageSquare,
  Sliders,
} from 'lucide-react';
import { formatPhoneDisplay, getStatusLabel } from '../lib/format';
import type { BotRuntimeState } from '../types';

interface PairingTabProps {
  state: BotRuntimeState;
  actionBusy: boolean;
  userEmail?: string;
  onRequestPairingCode: (phoneNumber: string) => Promise<string>;
  onConnect: () => Promise<void>;
  onDisconnect: (clearSession: boolean) => Promise<void>;
  onOpenWhatsAppWeb?: () => void;
  apiFetch?: <T>(url: string, init?: RequestInit) => Promise<T>;
}

const COUNTRY_PRESETS = [
  { code: '233', flag: '🇬🇭', label: 'Ghana (+233)' },
  { code: '234', flag: '🇳🇬', label: 'Nigeria (+234)' },
  { code: '1', flag: '🇺🇸', label: 'USA / Canada (+1)' },
  { code: '44', flag: '🇬🇧', label: 'UK (+44)' },
  { code: '91', flag: '🇮🇳', label: 'India (+91)' },
  { code: '254', flag: '🇰🇪', label: 'Kenya (+254)' },
  { code: '27', flag: '🇿🇦', label: 'South Africa (+27)' },
  { code: '55', flag: '🇧🇷', label: 'Brazil (+55)' },
  { code: '49', flag: '🇩🇪', label: 'Germany (+49)' },
];

export function PairingTab({
  state,
  actionBusy,
  userEmail,
  onRequestPairingCode,
  onConnect,
  onDisconnect,
  onOpenWhatsAppWeb,
  apiFetch,
}: PairingTabProps) {
  const [pairingMode, setPairingMode] = useState<'code' | 'qr'>('code');
  const [selectedCountry, setSelectedCountry] = useState(COUNTRY_PRESETS[0].code);
  const [phoneInput, setPhoneInput] = useState(
    state.config.ownerNumber || state.botPhone || ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [localQrDataUrl, setLocalQrDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [timeLeft, setTimeLeft] = useState(180);

  const isConnected = state.status === 'connected';

  useEffect(() => {
    setPhoneInput(state.config.ownerNumber || state.botPhone || '');
    setLocalQrDataUrl(null);
    setError(null);
    setSuccessNotice(null);
  }, [userEmail]);

  // 180s countdown timer when pairing code is active
  useEffect(() => {
    if (!state.pairingCode || isConnected) {
      setTimeLeft(180);
      return;
    }
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [state.pairingCode, isConnected]);

  const handleCountrySelect = (code: string) => {
    setSelectedCountry(code);
    const raw = phoneInput.replace(/\D/g, '');
    // If the input already started with an old country code, replace or prefix
    if (!raw.startsWith(code)) {
      setPhoneInput(`${code}${raw.replace(/^(233|234|1|44|91|254|27|55|49)/, '')}`);
    }
  };

  const handleGenerate = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setError(
        'Please enter a valid phone number (7 to 15 digits) including your country code.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const code = await onRequestPairingCode(digits);
      setTimeLeft(180);
      setSuccessNotice(`Active pairing code generated: ${code}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to generate pairing code.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestQr = async () => {
    setError(null);
    setSuccessNotice(null);
    setQrLoading(true);
    try {
      if (apiFetch) {
        const res = await apiFetch<{ ok: boolean; qrCodeDataUrl: string }>('/api/bot/pair-qr', {
          method: 'POST',
        });
        if (res.qrCodeDataUrl) {
          setLocalQrDataUrl(res.qrCodeDataUrl);
          setSuccessNotice('QR Code generated! Open WhatsApp > Linked Devices and scan.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'QR Code generation failed. Use Phone Pairing Code instead.');
    } finally {
      setQrLoading(false);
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

  const activeQr = localQrDataUrl || state.qrCodeDataUrl;

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-emerald-950/40 via-[#101622] to-[#101622] border border-emerald-500/20 rounded-2xl p-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mb-1.5">
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                <Radio className="w-3.5 h-3.5" />
                <span>Isolated Multi-Device Core</span>
              </span>
              {userEmail && (
                <>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="font-mono text-slate-300">Account {userEmail}</span>
                </>
              )}
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>Private phone session</span>
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight">
              WhatsApp Multi-Device Pairing Engine
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Your WhatsApp device link is completely isolated to your account. Pair your own phone via 8-character code or camera QR without affecting any other user.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPairingMode('code')}
              className={`h-10 px-4 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
                pairingMode === 'code'
                  ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/30'
                  : 'bg-white/[0.04] text-slate-400 hover:text-white border border-white/[0.08]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Pairing Code Mode</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPairingMode('qr');
                if (!activeQr) void handleRequestQr();
              }}
              className={`h-10 px-4 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
                pairingMode === 'qr'
                  ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/30'
                  : 'bg-white/[0.04] text-slate-400 hover:text-white border border-white/[0.08]'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Camera QR Scanner</span>
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Pairing Console */}
        <section className="lg:col-span-7 bg-[#101622] border border-white/[0.07] rounded-2xl p-6 space-y-6">
          {isConnected ? (
            <div className="p-6 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-emerald-300">
                    Active Multi-Device Session Connected
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Operating as <span className="font-mono text-white font-medium">{formatPhoneDisplay(state.botPhone)}</span> ({state.botPushName || state.config.botName})
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-black/40 border border-white/[0.06] text-xs text-slate-300 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Linked Account:</span>
                  <span className="font-mono text-white">+{state.botPhone || 'Synced'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Total Commands Ready:</span>
                  <span className="text-emerald-400 font-semibold">{state.totalCommandsCount} Commands</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Decrypted Media Vault:</span>
                  <span className="text-cyan-400 font-semibold">{state.vaultCount} Items</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {onOpenWhatsAppWeb && (
                  <button
                    type="button"
                    onClick={onOpenWhatsAppWeb}
                    className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-900/30 whitespace-nowrap"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>Open WhatsApp Web</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void onDisconnect(true)}
                  className="h-10 px-4 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Logout & Re-Pair Different Phone</span>
                </button>
              </div>
            </div>
          ) : state.status === 'reconnecting' ? (
            <div className="p-6 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-3 text-center">
              <RefreshCw className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
              <h3 className="text-base font-semibold text-amber-200">
                Completing Multi-Device Handshake...
              </h3>
              <p className="text-xs text-slate-300 max-w-md mx-auto">
                {state.lastDisconnectReason || 'Syncing encrypted session keys with WhatsApp servers. Please keep this page open for a few seconds.'}
              </p>
            </div>
          ) : pairingMode === 'code' ? (
            /* Phone Pairing Mode */
            <div className="space-y-6">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-emerald-400" />
                  Step 1: Enter Phone Number
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Select your country prefix or enter your full international number with country code.
                </p>
              </div>

              {/* Country Quick Chips */}
              <div className="space-y-2">
                <span className="text-[11px] font-semibold tracking-wider uppercase text-slate-400">
                  Quick Country Selectors
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {COUNTRY_PRESETS.map((country) => (
                    <button
                      key={country.code}
                      type="button"
                      onClick={() => handleCountrySelect(country.code)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-all cursor-pointer ${
                        selectedCountry === country.code
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white'
                      }`}
                    >
                      <span>{country.flag}</span>
                      <span>{country.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleGenerate} className="space-y-4">
                <div>
                  <label
                    htmlFor="pairing-phone"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Target WhatsApp Phone Number
                  </label>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      id="pairing-phone"
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="e.g. 233501234567 or 14155550199"
                      disabled={submitting}
                      className="flex-1 h-11 bg-[#090D14] border border-white/[0.1] rounded-xl px-4 font-mono text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 transition-colors"
                    />
                    <button
                      type="submit"
                      disabled={submitting || actionBusy}
                      className="h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 shadow-lg shadow-emerald-900/30 cursor-pointer"
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>
                        {submitting ? 'Generating Code...' : 'Generate 8-Char Code'}
                      </span>
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300 flex items-center justify-between gap-3"
                  >
                    <span>{error}</span>
                    <button
                      type="button"
                      onClick={() => void onDisconnect(true)}
                      className="underline text-red-400 hover:text-red-300 text-xs font-medium shrink-0 cursor-pointer"
                    >
                      Reset Session Files
                    </button>
                  </div>
                )}

                {successNotice && (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0 text-emerald-400" />
                    <span>{successNotice}</span>
                  </div>
                )}
              </form>

              {/* Active Pairing Code Display */}
              {state.pairingCode && !isConnected && (
                <div className="pt-6 border-t border-white/[0.08] space-y-4">
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-950/40 via-black/40 to-black/60 border border-emerald-500/30 relative overflow-hidden">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-medium text-emerald-300">
                            Active Link Code for +{state.pairingPhoneNumber}
                          </span>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                            <Timer className="w-3 h-3" />
                            {timeLeft}s valid
                          </span>
                        </div>
                        <p className="mt-2 text-3xl sm:text-4xl font-mono font-bold tracking-[0.25em] text-emerald-400 drop-shadow-[0_0_15px_rgba(16,185,129,0.3)]">
                          {state.pairingCode}
                        </p>
                      </div>

                      <div className="flex sm:flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyCode()}
                          className="h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2 transition-all shadow-lg shadow-emerald-900/40 cursor-pointer"
                        >
                          {copied ? (
                            <>
                              <Check className="w-4 h-4" />
                              <span>Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" />
                              <span>Copy 8 Digits</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleGenerate()}
                          disabled={submitting}
                          className="h-11 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-slate-300 flex items-center gap-2 transition-all cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${submitting ? 'animate-spin' : ''}`} />
                          <span>Get Fresh Code</span>
                        </button>
                      </div>
                    </div>

                    {/* Expiration Progress Bar */}
                    <div className="mt-4 w-full h-1.5 rounded-full bg-white/[0.05] overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-1000 ease-linear rounded-full"
                        style={{ width: `${(timeLeft / 180) * 100}%` }}
                      />
                    </div>
                  </div>

                  {/* Step By Step Instructions */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Step 2: Enter this code in WhatsApp
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-300">
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold shrink-0 text-[11px]">
                          1
                        </span>
                        <span>Open WhatsApp on your phone & tap <strong>Settings (or 3 dots)</strong>.</span>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold shrink-0 text-[11px]">
                          2
                        </span>
                        <span>Tap <strong>Linked Devices</strong>, then <strong>Link a Device</strong>.</span>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold shrink-0 text-[11px]">
                          3
                        </span>
                        <span>Choose <strong>"Link with phone number instead"</strong> at the bottom.</span>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold shrink-0 text-[11px]">
                          4
                        </span>
                        <span>Type <strong>{state.pairingCode}</strong>. WhatsApp links in 2 seconds!</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Live Camera QR Scanner Mode */
            <div className="space-y-6 text-center">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center justify-center gap-2">
                  <QrCode className="w-4 h-4 text-emerald-400" />
                  Companion Camera QR Scanner
                </h2>
                <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                  Scan this live QR code directly with your WhatsApp companion camera scanner.
                </p>
              </div>

              <div className="flex flex-col items-center justify-center p-6 rounded-2xl bg-black/40 border border-white/[0.08] max-w-sm mx-auto">
                {activeQr ? (
                  <div className="p-3 bg-white rounded-xl shadow-2xl">
                    <img
                      src={activeQr}
                      alt="WhatsApp QR Code"
                      className="w-56 h-56 object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-56 h-56 rounded-xl border border-dashed border-white/[0.15] flex flex-col items-center justify-center gap-3 text-slate-500">
                    <QrCode className="w-12 h-12 stroke-[1.5]" />
                    <span className="text-xs">Click below to generate live QR</span>
                  </div>
                )}

                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRequestQr()}
                    disabled={qrLoading}
                    className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-900/30"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${qrLoading ? 'animate-spin' : ''}`} />
                    <span>{qrLoading ? 'Generating QR...' : activeQr ? 'Refresh QR Code' : 'Generate QR Code'}</span>
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300 text-left max-w-md mx-auto"
                >
                  {error}
                </div>
              )}

              <div className="text-xs text-slate-400 max-w-md mx-auto text-left space-y-1">
                <p>1. Open WhatsApp on phone &gt; Settings &gt; Linked Devices.</p>
                <p>2. Tap "Link a Device" and point camera at the QR code above.</p>
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Session Diagnostics & Reset Controls */}
        <section className="lg:col-span-5 bg-[#101622] border border-white/[0.07] rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-4 h-4 text-emerald-400" />
              <h3 className="text-base font-semibold text-white">
                Multi-Device Diagnostics
              </h3>
            </div>
            <span className={`text-xs font-mono font-semibold ${
              isConnected
                ? 'text-emerald-400'
                : state.status === 'pairing_required'
                  ? 'text-amber-400'
                  : 'text-slate-400'
            }`}>
              {getStatusLabel(state.status)}
            </span>
          </div>

          <dl className="divide-y divide-white/[0.06] text-xs">
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Connection Engine</dt>
              <dd className="font-mono text-emerald-400 font-medium">Baileys v7.0.0-rc14</dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Stored Credentials</dt>
              <dd className="font-mono text-slate-200">
                {state.hasSession ? 'Saved (Authenticated)' : 'Awaiting Pair'}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Companion Account</dt>
              <dd className="font-mono text-slate-100">
                {formatPhoneDisplay(state.botPhone)}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-400">Handshake Attempts</dt>
              <dd className="font-mono text-slate-200">{state.reconnectAttempt}</dd>
            </div>
            <div className="py-3 flex items-start justify-between gap-4">
              <dt className="text-slate-400 shrink-0">Socket Notice</dt>
              <dd className="text-right text-slate-300 break-words font-mono text-[11px]">
                {state.lastDisconnectReason || 'Socket ready'}
              </dd>
            </div>
          </dl>

          <div className="pt-2 border-t border-white/[0.06] space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Session Management
            </h4>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void onDisconnect(true)}
                className="w-full h-10 px-4 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-xs font-semibold text-red-200 flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Wipe Stale Session & Clean Reset</span>
              </button>

              {state.hasSession && !isConnected && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void onConnect()}
                  className="w-full h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-900/30"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Resume Saved Session</span>
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

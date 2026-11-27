import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type { AuthStatus } from '../types';

interface AuthGateProps {
  authStatus: AuthStatus;
  onAuthenticated: (token: string) => void;
}

type AuthViewMode = 'setup' | 'login' | 'recover';

const EMBLEM_SRC = '/src/assets/images/marisel_brand_emblem_1795799722725.jpg';

export function AuthGate({ authStatus, onAuthenticated }: AuthGateProps) {
  const [mode, setMode] = useState<AuthViewMode>(
    authStatus.setupRequired ? 'setup' : 'login'
  );
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryOtpSent, setRecoveryOtpSent] = useState(false);
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setMode((prev) => {
      if (prev === 'recover') return 'recover';
      return authStatus.setupRequired ? 'setup' : 'login';
    });
  }, [authStatus.setupRequired]);

  const switchMode = (next: AuthViewMode, infoMessage?: string) => {
    setMode(next);
    setError(null);
    setNotice(infoMessage || null);
    setPasscode('');
    setConfirmPasscode('');
    setRecoveryCode('');
    setRecoveryOtpSent(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === 'setup') {
      if (passcode.trim().length < 6) {
        setError('Passcode must be at least 6 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setError('Passcodes do not match.');
        return;
      }
    }

    if (mode === 'recover' && recoveryOtpSent) {
      if (recoveryCode.trim().length < 6) {
        setError('Enter the 6-digit OTP delivered to the owner WhatsApp DM.');
        return;
      }
      if (passcode.trim().length < 6) {
        setError('New passcode must be at least 6 characters.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'recover' && !recoveryOtpSent) {
        const res = await fetch('/api/auth/recover-request', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
        const data = (await res.json()) as {
          ok?: boolean;
          message?: string;
          error?: string;
        };
        if (!res.ok) {
          setError(data.error || 'Could not dispatch recovery OTP.');
          return;
        }
        setRecoveryOtpSent(true);
        setNotice(
          data.message ||
            'A 6-digit recovery OTP was sent to the owner WhatsApp DM.'
        );
        return;
      }

      const endpoint =
        mode === 'setup'
          ? '/api/auth/setup'
          : mode === 'recover'
            ? '/api/auth/recover-verify'
            : '/api/auth/login';

      const payload =
        mode === 'recover'
          ? { code: recoveryCode, nextPasscode: passcode }
          : { passcode };

      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        token?: string;
        error?: string;
        alreadyConfigured?: boolean;
        setupRequired?: boolean;
      };

      if (mode === 'setup' && (res.status === 409 || data.alreadyConfigured)) {
        switchMode(
          'login',
          'A dashboard passcode is already configured. Enter your existing passcode below to unlock the console.'
        );
        return;
      }

      if (mode === 'login' && data.setupRequired) {
        switchMode(
          'setup',
          'No passcode is saved yet. Create a new administrator passcode below.'
        );
        return;
      }

      if (!res.ok || !data.token) {
        setError(data.error || 'Authentication failed.');
        return;
      }

      onAuthenticated(data.token);
    } catch {
      setError('Unable to reach server. Please check your connection.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090D14] text-slate-100 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-[#101622] border border-white/[0.08] rounded-xl p-8">
        <div className="flex items-center gap-4 mb-8">
          <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#151D2C] border border-white/[0.08] shrink-0 flex items-center justify-center">
            {!imgFailed ? (
              <img
                src={EMBLEM_SRC}
                alt="MARISEL-X ULTRA emblem"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <ShieldCheck className="w-6 h-6 text-emerald-400" />
            )}
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-white">
              MARISEL-X ULTRA
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              WhatsApp Multi-Device Console · MARISEL DEV
            </p>
          </div>
        </div>

        <div className="mb-6">
          <h2 className="text-lg font-medium text-white">
            {mode === 'setup'
              ? 'Set Dashboard Admin Passcode'
              : mode === 'recover'
                ? 'Recover Dashboard Passcode'
                : 'Administrator Sign In'}
          </h2>
          <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
            {mode === 'setup'
              ? 'Create an administrator passcode to protect WhatsApp pairing, View-Once Vault, and bot controls.'
              : mode === 'recover'
                ? 'Request a 6-digit recovery code sent privately to your linked WhatsApp owner account.'
                : 'Enter your administrator passcode to access the live bot control console.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'recover' && recoveryOtpSent && (
            <div>
              <label
                htmlFor="recovery-otp"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                6-Digit WhatsApp Recovery OTP
              </label>
              <input
                id="recovery-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                autoFocus
                required
                placeholder="123456"
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 font-mono text-sm tracking-widest text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {(mode !== 'recover' || recoveryOtpSent) && (
            <div>
              <label
                htmlFor="dashboard-passcode"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                {mode === 'setup'
                  ? 'New Passcode (min. 6 characters)'
                  : mode === 'recover'
                    ? 'New Passcode (min. 6 characters)'
                    : 'Passcode'}
              </label>
              <div className="relative">
                <input
                  id="dashboard-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  autoFocus={mode !== 'recover'}
                  required
                  placeholder="Enter passcode"
                  className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 pr-10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((prev) => !prev)}
                  aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  {showPasscode ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          {mode === 'setup' && (
            <div>
              <label
                htmlFor="confirm-passcode"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Confirm Passcode
              </label>
              <input
                id="confirm-passcode"
                type={showPasscode ? 'text' : 'password'}
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                required
                placeholder="Re-enter passcode"
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200 leading-relaxed"
            >
              {notice}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300 leading-relaxed"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-medium rounded-lg px-4 flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {mode === 'recover' ? (
              <KeyRound className="w-4 h-4" />
            ) : (
              <Lock className="w-4 h-4" />
            )}
            <span>
              {submitting
                ? 'Verifying...'
                : mode === 'setup'
                  ? 'Save Passcode & Enter Console'
                  : mode === 'recover'
                    ? recoveryOtpSent
                      ? 'Reset Passcode & Sign In'
                      : 'Send 6-Digit OTP to Owner DM'
                    : 'Unlock Console'}
            </span>
            {!submitting && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>

        {!authStatus.envManaged && (
          <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between gap-3 text-xs">
            {mode === 'setup' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                Already configured? Sign in
              </button>
            )}
            {mode === 'login' && (
              <button
                type="button"
                onClick={() => switchMode('recover')}
                className="text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                Forgot passcode? Recover via WhatsApp
              </button>
            )}
            {mode === 'recover' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-slate-400 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Sign In</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { ShieldCheck, Mail, Lock, UserPlus, LogIn, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { AuthStatus } from '../types';

interface AuthenticatedUserInfo {
  id?: string;
  userId?: string;
  email: string;
  role: 'admin' | 'user';
}

interface AuthGateProps {
  authStatus: AuthStatus;
  onAuthenticated: (token: string, user?: AuthenticatedUserInfo | null) => void;
}

const EMBLEM_SRC = '/src/assets/images/marisel_brand_emblem_1795799722725.jpg';

export function AuthGate({ onAuthenticated }: AuthGateProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setPendingNotice(false);

    if (!email.trim() || !password) {
      setError('Please enter both email and password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const res = await fetch('/api/auth/signup', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          needsApproval?: boolean;
          message?: string;
        };

        if (!res.ok) {
          setError(data.error || 'Signup failed.');
          return;
        }

        if (data.needsApproval) {
          setPendingNotice(true);
          setNotice(
            data.message ||
              'Account created successfully! Please wait for Marisel (Super Admin) to approve your registration.'
          );
        } else {
          // Auto sign in if super admin
          const loginRes = await fetch('/api/auth/signin', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({ email, password }),
          });
          const loginData = (await loginRes.json()) as {
            token?: string;
            user?: AuthenticatedUserInfo;
            error?: string;
          };
          if (loginRes.ok && loginData.token) {
            onAuthenticated(loginData.token, loginData.user ?? null);
          } else {
            setMode('signin');
            setNotice('Account created successfully! Please sign in now.');
          }
        }
      } else {
        const res = await fetch('/api/auth/signin', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json()) as {
          token?: string;
          user?: AuthenticatedUserInfo;
          error?: string;
        };

        if (!res.ok || !data.token) {
          setError(data.error || 'Sign in failed.');
          return;
        }

        onAuthenticated(data.token, data.user ?? null);
      }
    } catch {
      setError('Unable to reach server. Please check your connection.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090D14] text-slate-100 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-[#101622] border border-white/[0.08] rounded-2xl p-8 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 via-cyan-500 to-emerald-500" />

        <div className="flex items-center gap-4 mb-8">
          <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#151D2C] border border-white/[0.08] shrink-0 flex items-center justify-center">
            {!imgFailed ? (
              <img
                src={EMBLEM_SRC}
                alt="MARISEL-X ULTRA emblem"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <ShieldCheck className="w-7 h-7 text-emerald-400" />
            )}
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              MARISEL-X ULTRA
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              WhatsApp Multi-Device Portal · MARISEL DEV
            </p>
          </div>
        </div>

        <div className="flex bg-[#151D2C] p-1 rounded-xl mb-6 border border-white/[0.06]">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
              setNotice(null);
              setPendingNotice(false);
            }}
            className={`flex-1 py-2 text-xs font-medium rounded-lg transition ${
              mode === 'signin'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
              setNotice(null);
              setPendingNotice(false);
            }}
            className={`flex-1 py-2 text-xs font-medium rounded-lg transition ${
              mode === 'signup'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div className="mb-6 bg-rose-500/10 border border-rose-500/20 rounded-xl p-3.5 text-rose-300 text-sm flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div
            className={`mb-6 border rounded-xl p-3.5 text-sm flex items-start gap-2.5 ${
              pendingNotice
                ? 'bg-amber-500/10 border-amber-500/20 text-amber-300'
                : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
            }`}
          >
            {pendingNotice ? (
              <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <Mail className="w-4 h-4" />
              </div>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full mt-2 py-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white font-medium rounded-xl text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/20"
          >
            {submitting ? (
              <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : mode === 'signin' ? (
              <>
                <LogIn className="w-4 h-4" />
                Sign In to Dashboard
              </>
            ) : (
              <>
                <UserPlus className="w-4 h-4" />
                Submit Registration for Approval
              </>
            )}
          </button>
        </form>

        <div className="mt-6 text-center text-xs text-slate-500">
          Super Admin: <span className="text-slate-400">affulnana112@gmail.com</span>
        </div>
      </div>
    </div>
  );
}

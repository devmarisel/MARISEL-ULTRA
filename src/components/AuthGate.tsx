import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Cloud,
  Cpu,
  Lock,
  LogIn,
  Mail,
  Music,
  Shield,
  Smartphone,
  Sparkles,
  Terminal,
  UserPlus,
} from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { MariselLogo } from '../hooks/usePWAInstall';
import { auth, googleAuthProvider, syncUserFirestoreProfile } from '../lib/firebase';
import type { AuthStatus } from '../types';

interface AuthenticatedUserInfo {
  id?: string;
  userId?: string;
  email: string;
  role: 'admin' | 'user';
  plan?: 'trial' | 'pro' | 'unlimited';
  trialStartedAt?: string;
  trialExpiresAt?: string | null;
  daysRemaining?: number;
  hoursRemaining?: number;
  isTrialExpired?: boolean;
}

interface AuthGateProps {
  authStatus: AuthStatus;
  onAuthenticated: (token: string, user?: AuthenticatedUserInfo | null) => void;
}

const HERO_IMG = '/assets/images/marisel_hero_architectural_1796323759843.jpg';
const APPFORGE_IMG = '/assets/images/marisel_appforge_nexus_1796323759603.jpg';
const CYBERLAB_IMG = '/assets/images/marisel_cyberlab_shield_1796323759687.jpg';
const EMBLEM_IMG = '/assets/images/marisel_brand_emblem_1795799722725.jpg';

const ECOSYSTEM_PILLARS = [
  {
    id: 'bot',
    title: 'Isolated WhatsApp Bot Core',
    metric: '10-Day Free Trial',
    summary:
      'Every new account unlocks a full 10-day free trial with isolated WhatsApp Multi-Device pairing, View-Once vault, and full-track music.',
    icon: Smartphone,
    image: HERO_IMG,
  },
  {
    id: 'forge',
    title: 'AppForge & Personal Cloud',
    metric: 'AI Builder + Workspace',
    summary:
      'Generate interactive HTML/JS apps with Gemini, preview live in the browser, and store versioned files in your private cloud.',
    icon: Cloud,
    image: APPFORGE_IMG,
  },
  {
    id: 'cyber',
    title: 'Ethical CyberLab & Dev Suite',
    metric: 'Security + 56 Utilities',
    summary:
      'Inspect TLS certificates, DNS SPF/DMARC records, security headers, hashes, regex, JWT tokens, and API endpoints.',
    icon: Shield,
    image: CYBERLAB_IMG,
  },
] as const;

export function AuthGate({ authStatus, onAuthenticated }: AuthGateProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [activePillar, setActivePillar] = useState<string>('bot');
  const [liveCmdCount, setLiveCmdCount] = useState<number>(651);
  const maintenance = authStatus?.maintenance;

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { commands?: number } | null) => {
        if (active && typeof data?.commands === 'number' && data.commands > 0) {
          setLiveCmdCount(data.commands);
        }
      })
      .catch(() => {
        // Keep default fallback when offline
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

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
          token?: string;
          user?: AuthenticatedUserInfo;
          message?: string;
        };

        if (!res.ok) {
          setError(data.error || 'Signup failed.');
          return;
        }

        if (data.token) {
          onAuthenticated(data.token, data.user ?? null);
          return;
        }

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
          setNotice('Account activated. Sign in with your new credentials.');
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

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      await syncUserFirestoreProfile(
        cred.user.uid,
        cred.user.displayName || cred.user.email?.split('@')[0] || 'MARISEL User',
        cred.user.email
      ).catch(() => {});

      const res = await fetch('/api/auth/firebase', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ idToken }),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: AuthenticatedUserInfo;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setError(data.error || 'Google sign-in failed.');
        return;
      }
      onAuthenticated(data.token, data.user ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const selectedPillar =
    ECOSYSTEM_PILLARS.find((p) => p.id === activePillar) || ECOSYSTEM_PILLARS[0];

  return (
    <div className="min-h-screen bg-[#04070E] text-slate-100 flex flex-col">
      {/* Minimal Brand Top Strip */}
      <header className="border-b border-white/[0.06] bg-[#04070E]/90 backdrop-blur-md">
        <div className="max-w-[1340px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg overflow-hidden border border-white/[0.1] bg-[#0C1320] shrink-0">
              {!imgFailed ? (
                <img
                  src={EMBLEM_IMG}
                  alt="MARISEL-X ULTRA"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <MariselLogo className="w-9 h-9" />
              )}
            </div>
            <span className="font-display font-semibold tracking-tight text-base text-white">
              MARISEL-X ULTRA
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-6 text-xs text-slate-400 font-mono tabular-nums">
            <span>{liveCmdCount} Commands</span>
            <span className="text-slate-700" aria-hidden="true">·</span>
            <span>Per-Account Bot Isolation</span>
            <span className="text-slate-700" aria-hidden="true">·</span>
            <span>MARISEL DEV</span>
          </div>
        </div>
      </header>

      {/* Flagship Split Portal */}
      <main className="flex-1 max-w-[1340px] w-full mx-auto px-5 sm:px-8 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left Editorial Platform Showcase */}
        <section className="lg:col-span-7 space-y-6">
          <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#090F1B]">
            <div className="relative h-56 sm:h-72 w-full overflow-hidden">
              <img
                src={selectedPillar.image}
                alt={selectedPillar.title}
                className="w-full h-full object-cover object-center transition-opacity duration-300"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#060A13] via-[#060A13]/65 to-transparent"
                aria-hidden="true"
              />
              <div className="absolute bottom-5 left-5 right-5 space-y-1.5">
                <p className="text-xs font-mono text-emerald-400 tracking-wide uppercase">
                  {selectedPillar.metric}
                </p>
                <h1 className="font-display font-bold tracking-tight text-white text-2xl sm:text-4xl leading-tight">
                  One Platform. Every Technology. Infinite Possibilities.
                </h1>
              </div>
            </div>

            <div className="p-5 sm:p-6 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#080D17]">
              <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
                {selectedPillar.summary}
              </p>
              <span className="text-xs font-mono text-slate-500 shrink-0">
                Built by MARISEL DEV
              </span>
            </div>
          </div>

          {/* Interactive Pillar Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {ECOSYSTEM_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              const isSelected = activePillar === pillar.id;
              return (
                <button
                  key={pillar.id}
                  type="button"
                  onClick={() => setActivePillar(pillar.id)}
                  className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#0F1726] border-emerald-500/45 text-white'
                      : 'bg-[#090F1B] border-white/[0.07] text-slate-400 hover:border-white/[0.14] hover:text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Icon
                      className={`w-4 h-4 ${
                        isSelected ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    />
                    <span className="text-[11px] font-mono text-slate-500">
                      {pillar.metric}
                    </span>
                  </div>
                  <p className="mt-3 text-sm font-semibold text-white">
                    {pillar.title}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Core Modules Index Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
            {[
              { icon: Sparkles, label: 'Marisel AI & Copilot', meta: 'Gemini Studio' },
              { icon: Music, label: 'Music & Cinema', meta: 'Full tracks + MP4' },
              { icon: Terminal, label: `${liveCmdCount} Commands`, meta: 'WhatsApp + Web' },
              { icon: Cpu, label: 'Business & APIs', meta: 'Invoices, Games, v1' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="p-3.5 rounded-xl bg-[#080D17] border border-white/[0.06] flex items-start gap-2.5"
                >
                  <Icon className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-medium text-slate-200 truncate">{item.label}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                      {item.meta}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right Instant Account Access Console */}
        <section className="lg:col-span-5">
          <div className="w-full max-w-md mx-auto bg-[#0A101C] border border-white/[0.09] rounded-2xl p-6 sm:p-8 relative overflow-hidden">
            <div className="mb-6">
              <div className="flex items-center gap-2 text-xs font-mono text-emerald-400 mb-1.5">
                <Bot className="w-3.5 h-3.5" />
                <span>MARISEL ID · INSTANT ACCESS</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-white tracking-tight">
                {mode === 'signin'
                  ? 'Sign in to your workspace'
                  : 'Create your instant account'}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {mode === 'signin'
                  ? 'Access your private WhatsApp bot pairing, cloud files, AI studio, and tools.'
                  : 'Starts with a full 10-day free trial — private WhatsApp pairing, AI studio, and cloud storage.'}
              </p>
            </div>

            {maintenance?.enabled && (
              <div
                role="status"
                className="mb-5 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 text-amber-200 text-xs flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-amber-300">Scheduled Maintenance Active</p>
                  <p className="text-amber-200/85 mt-0.5">{maintenance.message}</p>
                </div>
              </div>
            )}

            <div className="flex bg-[#0F1726] p-1 rounded-xl mb-6 border border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 h-9 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-emerald-600 text-white'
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
                }}
                className={`flex-1 h-9 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 bg-rose-500/10 border border-rose-500/25 rounded-xl p-3.5 text-rose-300 text-xs flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="mb-5 bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-3.5 text-emerald-300 text-xs flex items-start gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full h-11 bg-[#060A13] border border-white/[0.09] rounded-xl pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={4}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 4 characters"
                    className="w-full h-11 bg-[#060A13] border border-white/[0.09] rounded-xl pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 mt-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-xl text-sm transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? (
                  <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : mode === 'signin' ? (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>Enter Console</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>Create Instant Account</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-white/[0.08]" />
              <span className="text-[11px] font-mono uppercase text-slate-500">or</span>
              <div className="h-px flex-1 bg-white/[0.08]" />
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleGoogleSignIn()}
              className="w-full h-11 bg-[#0F1726] hover:bg-[#172338] border border-white/[0.1] disabled:opacity-50 text-slate-100 font-medium rounded-xl text-sm transition flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="mt-6 pt-5 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-slate-500 font-mono">
              <span>Isolated Multi-Device Engine</span>
              <span>PWA Ready</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

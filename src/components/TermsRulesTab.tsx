import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FileText,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

export function TermsRulesTab() {
  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0B1120] p-6 sm:p-8 space-y-3">
        <div
          className="absolute inset-0 pointer-events-none opacity-45"
          style={{
            background:
              'radial-gradient(circle at 15% 20%, rgba(6,182,212,0.18), transparent 45%), radial-gradient(circle at 85% 15%, rgba(236,72,153,0.18), transparent 45%), radial-gradient(circle at 50% 100%, rgba(139,92,246,0.16), transparent 50%)',
          }}
          aria-hidden="true"
        />
        <div className="relative space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="text-cyan-400 font-semibold">MARISEL-X ULTRA</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-violet-300">Official Policy, Warnings & Safety Charter</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight spectrum-text">
            Terms of Service, Warnings & Community Rules
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
            Review our safety standards, WhatsApp anti-ban safeguards, Anti-Bug Shield protections, and platform terms as we prepare the dedicated MARISEL-X ULTRA mobile and web app experience.
          </p>
        </div>
      </section>

      {/* Community Rules Section */}
      <section className="bg-[#0B1120] border border-cyan-500/20 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3 pb-4 border-b border-white/[0.08]">
          <div className="p-2.5 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-display font-semibold text-white">
              Community Rules & Fair Usage
            </h2>
            <p className="text-xs text-slate-400">
              Standards for operating your WhatsApp companion bot and dashboard responsibly.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            {
              title: '1. Respect User Privacy',
              desc: 'Never harvest, leak, sell, or misuse personal phone numbers, chat logs, or View-Once media captured during your session.',
              iconColor: 'text-cyan-400',
              borderColor: 'border-cyan-500/20',
            },
            {
              title: '2. Zero Unsolicited Spam Blasts',
              desc: 'Do not flood strangers or non-consenting groups with repetitive advertisements, phishing links, or automated cold broadcasts.',
              iconColor: 'text-violet-400',
              borderColor: 'border-violet-500/20',
            },
            {
              title: '3. Group Admin Etiquette',
              desc: 'Respect group administrator authority when deploying Anti-Link, Auto-Approve, or automated moderation tools.',
              iconColor: 'text-fuchsia-400',
              borderColor: 'border-fuchsia-500/20',
            },
            {
              title: '4. Keep Anti-Bug Shield Active',
              desc: 'Leave the Anti-Bug Shield enabled to automatically neutralize virtex text bombs, oversized vCards, and UI-freeze payloads.',
              iconColor: 'text-emerald-400',
              borderColor: 'border-emerald-500/20',
            },
          ].map((rule) => (
            <div
              key={rule.title}
              className={`p-4 rounded-xl bg-[#070B14] border ${rule.borderColor} space-y-1.5`}
            >
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <CheckCircle2 className={`w-4 h-4 ${rule.iconColor} shrink-0`} />
                <span>{rule.title}</span>
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">{rule.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Warnings & Anti-Ban Best Practices */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#0B1120] border border-amber-500/25 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-white/[0.08]">
            <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-display font-semibold text-white">
                Account Warnings & Anti-Ban Guide
              </h2>
              <p className="text-xs text-slate-400">
                Critical safety rules to protect your phone number.
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
            <p>
              <strong className="text-amber-300">Companion Notice:</strong> MARISEL-X ULTRA connects via Multi-Device Linked Companion protocol. Follow these safeguards strictly:
            </p>
            <ul className="space-y-2 text-slate-400">
              <li className="flex items-start gap-2">
                <span className="text-amber-400 font-mono">01.</span>
                <span>Keep <strong className="text-slate-200">Anti-Ban Outbound Pacing</strong> and <strong className="text-slate-200">Humanized Typing Presence</strong> turned ON in Settings.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-amber-400 font-mono">02.</span>
                <span>Avoid messaging dozens of unsaved numbers rapidly in a short window—WhatsApp automated filters flag sudden cold bursts.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-amber-400 font-mono">03.</span>
                <span>Use interactive <strong className="text-cyan-300">.buttons</strong> and <strong className="text-cyan-300">.rules</strong> responsibly within active opt-in conversations.</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="bg-[#0B1120] border border-rose-500/25 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-white/[0.08]">
            <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-display font-semibold text-white">
                Prohibited Conduct & Zero-Tolerance Policy
              </h2>
              <p className="text-xs text-slate-400">
                Violations trigger automatic session protection blocks.
              </p>
            </div>
          </div>

          <ul className="space-y-2.5 text-xs text-slate-400 leading-relaxed">
            <li className="flex items-start gap-2">
              <span className="text-rose-400 font-mono">✕</span>
              <span>Creating, forwarding, or testing WhatsApp crash bugs (trava zap, oversized bidi markers, corrupted vCard arrays).</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-rose-400 font-mono">✕</span>
              <span>Impersonating MARISEL DEV staff, platform moderators, or financial institutions to deceive users.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-rose-400 font-mono">✕</span>
              <span>Attempting unauthorized access, credential brute-forcing, or bypassing tenant isolation boundaries.</span>
            </li>
          </ul>
        </div>
      </section>

      {/* Terms and Conditions + App Roadmap */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#0B1120] border border-indigo-500/25 rounded-2xl p-6 sm:p-7 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-white/[0.08]">
            <div className="p-2.5 rounded-xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-display font-semibold text-white">
                Terms and Conditions
              </h2>
              <p className="text-xs text-slate-400">Platform software agreement & tenant data ownership.</p>
            </div>
          </div>

          <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
            <p>
              By pairing a device or operating MARISEL-X ULTRA, you acknowledge full responsibility for your WhatsApp messaging activity and compliance with applicable laws and platform policies. MARISEL DEV provides these automation, AI, music, and security features on an as-is basis.
            </p>
            <p className="text-slate-400">
              Your paired WhatsApp credentials, View-Once vault captures, cloud projects, and analytics remain strictly isolated under your private tenant account. You may revoke device pairing or clear stored credentials at any moment from the Pairing or Settings tabs.
            </p>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#0B1120] border border-fuchsia-500/25 rounded-2xl p-6 sm:p-7 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-white/[0.08]">
            <div className="p-2.5 rounded-xl bg-fuchsia-500/15 text-fuchsia-400 border border-fuchsia-500/30">
              <Rocket className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-display font-semibold text-white">
                Upcoming Native App Ready
              </h2>
              <p className="text-xs text-slate-400">Built for web, PWA, and mobile companion launch.</p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs text-slate-400 leading-relaxed">
            <p className="flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-fuchsia-400 shrink-0 mt-0.5" />
              <span>PWA offline caching, mobile install prompt, and synchronized battery telemetry are live right now.</span>
            </p>
            <p className="flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
              <span>Run <strong className="font-mono text-slate-200">.rules</strong> or <strong className="font-mono text-slate-200">.buttons</strong> on WhatsApp anytime to share these guidelines and interactive shortcuts directly in chat.</span>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

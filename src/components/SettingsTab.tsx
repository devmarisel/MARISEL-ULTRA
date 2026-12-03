import { useEffect, useState, type FormEvent } from 'react';
import { Lock, Save, ShieldCheck } from 'lucide-react';
import type { AuthStatus, BotConfig, BotRuntimeState } from '../types';

interface SettingsTabProps {
  state: BotRuntimeState;
  authStatus: AuthStatus;
  onUpdateConfig: (patch: Partial<BotConfig>) => Promise<void>;
  onChangePasscode: (
    currentPasscode: string,
    nextPasscode: string
  ) => Promise<void>;
  onSignOut: () => void;
}

export function SettingsTab({
  state,
  authStatus,
  onUpdateConfig,
  onChangePasscode,
  onSignOut,
}: SettingsTabProps) {
  const [prefix, setPrefix] = useState(state.config.prefix);
  const [ownerName, setOwnerName] = useState(state.config.ownerName);
  const [ownerNumber, setOwnerNumber] = useState(state.config.ownerNumber);
  const [repoUrl, setRepoUrl] = useState(state.config.repoUrl);
  const [cooldown, setCooldown] = useState(state.config.antiSpamCooldownSec);
  const [maxPerMin, setMaxPerMin] = useState(state.config.antiSpamMaxPerMinute);
  const [autoReconnect, setAutoReconnect] = useState(state.config.autoReconnect);
  const [menuImageEnabled, setMenuImageEnabled] = useState(
    state.config.menuImageEnabled
  );
  const [autoViewOnce, setAutoViewOnce] = useState(state.config.autoViewOnce);
  const [autoViewOnceForward, setAutoViewOnceForward] = useState(
    state.config.autoViewOnceForward
  );
  const [antiDelete, setAntiDelete] = useState(state.config.antiDelete);
  const [autoStatusView, setAutoStatusView] = useState(
    state.config.autoStatusView
  );
  const [antiLinkEnabled, setAntiLinkEnabled] = useState(
    state.config.antiLinkEnabled
  );
  const [autoApproveMembers, setAutoApproveMembers] = useState(
    state.config.autoApproveMembers
  );

  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<string | null>(null);
  const [configErr, setConfigErr] = useState<string | null>(null);

  const [currentPass, setCurrentPass] = useState('');
  const [nextPass, setNextPass] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const [passMsg, setPassMsg] = useState<string | null>(null);
  const [passErr, setPassErr] = useState<string | null>(null);

  useEffect(() => {
    setPrefix(state.config.prefix);
    setOwnerName(state.config.ownerName);
    setOwnerNumber(state.config.ownerNumber);
    setRepoUrl(state.config.repoUrl);
    setCooldown(state.config.antiSpamCooldownSec);
    setMaxPerMin(state.config.antiSpamMaxPerMinute);
    setAutoReconnect(state.config.autoReconnect);
    setMenuImageEnabled(state.config.menuImageEnabled);
    setAutoViewOnce(state.config.autoViewOnce);
    setAutoViewOnceForward(state.config.autoViewOnceForward);
    setAntiDelete(state.config.antiDelete);
    setAutoStatusView(state.config.autoStatusView);
    setAntiLinkEnabled(state.config.antiLinkEnabled);
    setAutoApproveMembers(state.config.autoApproveMembers);
  }, [state.config]);

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigErr(null);
    setConfigMsg(null);
    try {
      await onUpdateConfig({
        prefix,
        ownerName,
        ownerNumber,
        repoUrl,
        antiSpamCooldownSec: Number(cooldown),
        antiSpamMaxPerMinute: Number(maxPerMin),
        autoReconnect,
        menuImageEnabled,
        autoViewOnce,
        autoViewOnceForward,
        antiDelete,
        autoStatusView,
        antiLinkEnabled,
        autoApproveMembers,
      });
      setConfigMsg('Bot and owner configuration updated.');
    } catch (err) {
      setConfigErr(
        err instanceof Error ? err.message : 'Unable to save settings.'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSavePasscode = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    setPassErr(null);
    setPassMsg(null);
    try {
      await onChangePasscode(currentPass, nextPass);
      setCurrentPass('');
      setNextPass('');
      setPassMsg('Dashboard passcode updated.');
    } catch (err) {
      setPassErr(
        err instanceof Error ? err.message : 'Unable to update passcode.'
      );
    } finally {
      setSavingPass(false);
    }
  };

  const toggleItems: Array<{
    label: string;
    desc: string;
    checked: boolean;
    onToggle: () => void;
    activeLabel: string;
    offLabel: string;
  }> = [
    {
      label: 'Auto-Reconnect',
      desc: 'Reconnect dropped Multi-Device sockets',
      checked: autoReconnect,
      onToggle: () => setAutoReconnect((v) => !v),
      activeLabel: 'Enabled',
      offLabel: 'Off',
    },
    {
      label: 'Menu Banner Image',
      desc: 'Send banner with menu replies',
      checked: menuImageEnabled,
      onToggle: () => setMenuImageEnabled((v) => !v),
      activeLabel: 'Attached',
      offLabel: 'Text Only',
    },
    {
      label: 'Auto View-Once Retrieve',
      desc: 'Decrypt incoming View-Once to Vault',
      checked: autoViewOnce,
      onToggle: () => setAutoViewOnce((v) => !v),
      activeLabel: 'Active',
      offLabel: 'Off',
    },
    {
      label: 'Forward View-Once DM',
      desc: 'Mirror captured View-Once to Owner DM',
      checked: autoViewOnceForward,
      onToggle: () => setAutoViewOnceForward((v) => !v),
      activeLabel: 'Forwarding',
      offLabel: 'Vault Only',
    },
    {
      label: 'Active Anti-Delete',
      desc: 'Recover and repost deleted messages',
      checked: antiDelete,
      onToggle: () => setAntiDelete((v) => !v),
      activeLabel: 'Active',
      offLabel: 'Off',
    },
    {
      label: 'Auto Status View',
      desc: 'Automatically read WhatsApp Status updates',
      checked: autoStatusView,
      onToggle: () => setAutoStatusView((v) => !v),
      activeLabel: 'Active',
      offLabel: 'Off',
    },
    {
      label: 'Group Anti-Link Guard',
      desc: 'Delete WhatsApp invite links in groups',
      checked: antiLinkEnabled,
      onToggle: () => setAntiLinkEnabled((v) => !v),
      activeLabel: 'Protected',
      offLabel: 'Off',
    },
    {
      label: 'Auto Approve New Members',
      desc: 'Automatically approve pending group join requests',
      checked: autoApproveMembers,
      onToggle: () => setAutoApproveMembers((v) => !v),
      activeLabel: 'Auto-Approving',
      offLabel: 'Off',
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-7 bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-6">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Bot, Owner & Protection Settings
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure owner privileges, command prefix, View-Once automation,
            Anti-Delete, and flood protection.
          </p>
        </div>

        <form onSubmit={handleSaveConfig} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="cfg-owner-name"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Owner Display Name
              </label>
              <input
                id="cfg-owner-name"
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                required
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-owner-number"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Owner WhatsApp Number (Digits)
              </label>
              <input
                id="cfg-owner-number"
                type="tel"
                value={ownerNumber}
                onChange={(e) => setOwnerNumber(e.target.value)}
                placeholder="233501234567"
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="cfg-prefix"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Command Prefix
              </label>
              <input
                id="cfg-prefix"
                type="text"
                maxLength={3}
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                required
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 font-mono text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-cooldown"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Anti-Spam Cooldown (sec)
              </label>
              <input
                id="cfg-cooldown"
                type="number"
                min={0}
                max={60}
                value={cooldown}
                onChange={(e) => setCooldown(Number(e.target.value))}
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 font-mono text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-max-min"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Max Commands / Min
              </label>
              <input
                id="cfg-max-min"
                type="number"
                min={3}
                max={120}
                value={maxPerMin}
                onChange={(e) => setMaxPerMin(Number(e.target.value))}
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 font-mono text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="cfg-repo"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Repository URL ({state.config.prefix}repo command)
            </label>
            <input
              id="cfg-repo"
              type="url"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {toggleItems.map((item) => (
              <div
                key={item.label}
                className="p-4 rounded-lg bg-[#090D14] border border-white/[0.07] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {item.label}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">{item.desc}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.checked}
                  onClick={item.onToggle}
                  className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    item.checked
                      ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-[#151D2C] text-slate-400 border border-white/[0.08]'
                  }`}
                >
                  {item.checked ? item.activeLabel : item.offLabel}
                </button>
              </div>
            ))}
          </div>

          {configErr && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
              {configErr}
            </div>
          )}

          {configMsg && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
              {configMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={savingConfig}
            className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{savingConfig ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </form>
      </section>

      <div className="lg:col-span-5 space-y-6">
        {/* Owner & Architecture Info */}
        <section className="bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h3 className="text-base font-semibold text-white">
              Owner & Application Info
            </h3>
          </div>
          <dl className="divide-y divide-white/[0.06] text-xs">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-400">Application</dt>
              <dd className="text-slate-100 font-medium">
                {state.config.botName}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-400">Developer</dt>
              <dd className="text-slate-100 font-medium">
                {state.config.developer}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-400">Owner Number</dt>
              <dd className="font-mono text-slate-100">
                {state.config.ownerNumber
                  ? `+${state.config.ownerNumber}`
                  : 'Not set'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-400">Registered Commands</dt>
              <dd className="font-mono text-slate-100">
                {state.totalCommandsCount.toLocaleString()}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-400">Credential Isolation</dt>
              <dd className="text-emerald-400">Server-Only</dd>
            </div>
          </dl>
        </section>

        {/* Dashboard Security */}
        <section className="bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-400" />
              <h3 className="text-base font-semibold text-white">
                Dashboard Access
              </h3>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="h-8 px-3 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              Lock Console
            </button>
          </div>

          <div className="bg-[#151D2C] border border-white/[0.08] rounded-xl p-4 text-xs text-slate-300 space-y-1">
            <p className="font-medium text-white">Signed in Account</p>
            <p className="text-slate-400 font-mono">{authStatus.user?.email || 'Admin User'}</p>
            <p className="text-[11px] text-slate-500">
              Role: <span className="text-emerald-400">{authStatus.user?.role || 'admin'}</span>
            </p>
          </div>
            <form onSubmit={handleSavePasscode} className="space-y-3">
              <div>
                <label
                  htmlFor="cur-pass"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Current Passcode
                </label>
                <input
                  id="cur-pass"
                  type="password"
                  value={currentPass}
                  onChange={(e) => setCurrentPass(e.target.value)}
                  required
                  className="w-full h-10 bg-[#090D14] border border-white/[0.1] rounded-lg px-3 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label
                  htmlFor="new-pass"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  New Passcode (min. 6 characters)
                </label>
                <input
                  id="new-pass"
                  type="password"
                  value={nextPass}
                  onChange={(e) => setNextPass(e.target.value)}
                  required
                  className="w-full h-10 bg-[#090D14] border border-white/[0.1] rounded-lg px-3 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              {passErr && (
                <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
                  {passErr}
                </div>
              )}

              {passMsg && (
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
                  {passMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={savingPass}
                className="h-9 px-4 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-xs font-medium text-white transition-colors cursor-pointer"
              >
                {savingPass ? 'Updating...' : 'Update Passcode'}
              </button>
            </form>
        </section>
      </div>
    </div>
  );
}

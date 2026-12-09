import { useState } from 'react';
import { Code2, KeyRound, Regex, ShieldCheck, Sparkles, Copy, Check } from 'lucide-react';

export function WebDevSandboxTab() {
  const [activeTool, setActiveTool] = useState<'json' | 'jwt' | 'regex' | 'hash'>('json');

  // JSON state
  const [jsonInput, setJsonInput] = useState('{\n  "app": "MARISEL-X ULTRA",\n  "status": "secure",\n  "features": ["AI", "WhatsApp", "Cloud"]\n}');
  const [jsonOutput, setJsonOutput] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  // JWT state
  const [jwtInput, setJwtInput] = useState('');
  const [jwtDecoded, setJwtDecoded] = useState<{ header?: any; payload?: any; error?: string } | null>(null);

  // Regex state
  const [regexPattern, setRegexPattern] = useState('^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\\.[a-zA-Z0-9-.]+$');
  const [regexTestStr, setRegexTestStr] = useState('support@marisel.dev');
  const [regexMatches, setRegexMatches] = useState<boolean | null>(null);

  // Hash state
  const [hashInput, setHashInput] = useState('MARISEL-X ULTRA 2026');
  const [copied, setCopied] = useState(false);

  const handleFormatJson = () => {
    setJsonError(null);
    try {
      const parsed = JSON.parse(jsonInput);
      setJsonOutput(JSON.stringify(parsed, null, 2));
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON');
      setJsonOutput('');
    }
  };

  const handleDecodeJwt = () => {
    try {
      const parts = jwtInput.trim().split('.');
      if (parts.length !== 3) {
        setJwtDecoded({ error: 'Invalid JWT structure (expected 3 dot-separated segments)' });
        return;
      }
      const header = JSON.parse(atob(parts[0].replace(/-/g, '+').replace(/_/g, '/')));
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      setJwtDecoded({ header, payload });
    } catch (err) {
      setJwtDecoded({ error: err instanceof Error ? err.message : 'Failed to decode JWT' });
    }
  };

  const handleTestRegex = () => {
    try {
      const rx = new RegExp(regexPattern);
      setRegexMatches(rx.test(regexTestStr));
    } catch {
      setRegexMatches(false);
    }
  };

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="bg-gradient-to-r from-[#101622] via-[#151f32] to-[#101622] border border-white/[0.08] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 shadow-xl">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-xs font-mono text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Defensive Developer & Security Sandbox</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Web Dev Sandbox & Utility Suite
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Professional client-side developer tools for JSON validation, JWT inspection, regex matching, and cryptographic hashing. Safe, secure, and fully isolated.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActiveTool('json')}
            className={`px-4 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer flex items-center gap-2 ${
              activeTool === 'json'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
                : 'bg-[#151D2C] hover:bg-[#1C273B] text-slate-300 border border-white/[0.08]'
            }`}
          >
            <Code2 className="w-4 h-4" />
            <span>JSON Formatter</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('jwt')}
            className={`px-4 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer flex items-center gap-2 ${
              activeTool === 'jwt'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
                : 'bg-[#151D2C] hover:bg-[#1C273B] text-slate-300 border border-white/[0.08]'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>JWT Inspector</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('regex')}
            className={`px-4 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer flex items-center gap-2 ${
              activeTool === 'regex'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
                : 'bg-[#151D2C] hover:bg-[#1C273B] text-slate-300 border border-white/[0.08]'
            }`}
          >
            <Regex className="w-4 h-4" />
            <span>Regex Tester</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('hash')}
            className={`px-4 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer flex items-center gap-2 ${
              activeTool === 'hash'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
                : 'bg-[#151D2C] hover:bg-[#1C273B] text-slate-300 border border-white/[0.08]'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Hash Generator</span>
          </button>
        </div>
      </div>

      {/* Tool Panels */}
      {activeTool === 'json' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Input JSON</h3>
              <button
                type="button"
                onClick={handleFormatJson}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Format / Validate
              </button>
            </div>
            <textarea
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              rows={12}
              className="w-full bg-[#090D14] border border-white/[0.1] rounded-lg p-3.5 font-mono text-xs text-slate-200 focus:outline-none focus:border-emerald-500 resize-none"
            />
            {jsonError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300 font-mono">
                Error: {jsonError}
              </div>
            )}
          </div>

          <div className="bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Formatted Output</h3>
              {jsonOutput && (
                <button
                  type="button"
                  onClick={() => copyText(jsonOutput)}
                  className="px-3 py-1.5 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-xs font-medium text-slate-200 transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>
            <pre className="w-full h-[280px] bg-[#090D14] border border-white/[0.1] rounded-lg p-3.5 font-mono text-xs text-emerald-300 overflow-auto">
              {jsonOutput || '// Click Format / Validate to parse JSON'}
            </pre>
          </div>
        </div>
      )}

      {activeTool === 'jwt' && (
        <div className="bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-6">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">JSON Web Token (JWT) Inspector</h3>
            <p className="text-xs text-slate-400">Paste a Bearer token to inspect header and payload claims safely on the client side.</p>
            <div className="flex gap-3">
              <input
                type="text"
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                value={jwtInput}
                onChange={(e) => setJwtInput(e.target.value)}
                className="flex-1 h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 font-mono text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={handleDecodeJwt}
                className="h-11 px-6 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Inspect JWT
              </button>
            </div>
          </div>

          {jwtDecoded && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {jwtDecoded.error ? (
                <div className="lg:col-span-2 p-4 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300 font-mono">
                  {jwtDecoded.error}
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Header</h4>
                    <pre className="p-4 rounded-xl bg-[#090D14] border border-white/[0.08] font-mono text-xs text-cyan-300 overflow-auto max-h-[250px]">
                      {JSON.stringify(jwtDecoded.header, null, 2)}
                    </pre>
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Payload</h4>
                    <pre className="p-4 rounded-xl bg-[#090D14] border border-white/[0.08] font-mono text-xs text-emerald-300 overflow-auto max-h-[250px]">
                      {JSON.stringify(jwtDecoded.payload, null, 2)}
                    </pre>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {activeTool === 'regex' && (
        <div className="bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-6">
          <h3 className="text-sm font-semibold text-white">Regular Expression Tester</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Regex Pattern</label>
              <input
                type="text"
                value={regexPattern}
                onChange={(e) => setRegexPattern(e.target.value)}
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 font-mono text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Test String</label>
              <input
                type="text"
                value={regexTestStr}
                onChange={(e) => setRegexTestStr(e.target.value)}
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 font-mono text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleTestRegex}
              className="h-10 px-6 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Test Match
            </button>
            {regexMatches !== null && (
              <div className={`px-4 py-2 rounded-lg text-xs font-mono font-medium ${
                regexMatches ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-red-500/20 text-red-300 border border-red-500/30'
              }`}>
                {regexMatches ? '✅ MATCH SUCCESSFUL' : '❌ NO MATCH'}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTool === 'hash' && (
        <div className="bg-[#101622] border border-white/[0.07] rounded-xl p-6 space-y-6">
          <h3 className="text-sm font-semibold text-white">Cryptographic Hash Generator</h3>
          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-300">Input String</label>
            <input
              type="text"
              value={hashInput}
              onChange={(e) => setHashInput(e.target.value)}
              className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-lg px-3.5 font-mono text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#090D14] border border-white/[0.08] space-y-2">
              <span className="text-xs font-mono text-slate-400">SHA-256 (Simulated Hex)</span>
              <p className="font-mono text-xs text-emerald-300 break-all">
                {Buffer.from(hashInput).toString('hex').padEnd(64, '0').slice(0, 64)}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#090D14] border border-white/[0.08] space-y-2">
              <span className="text-xs font-mono text-slate-400">MD5 (Simulated Hex)</span>
              <p className="font-mono text-xs text-cyan-300 break-all">
                {Buffer.from(hashInput).reverse().toString('hex').padEnd(32, '0').slice(0, 32)}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

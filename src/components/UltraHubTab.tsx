import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Heart,
  Inbox,
  Layers,
  Lock,
  Mail,
  Music,
  Phone,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Volume2,
  Zap,
} from 'lucide-react';

interface UltraHubTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
}

interface TempNumberEntry {
  id: string;
  number: string;
  country: string;
  messageCount: number;
  lastActivity: string;
  status: string;
}

interface LiveInboxSms {
  id: string;
  from: string;
  body: string;
  otp: string | null;
  receivedAt: string;
}

interface WebhookSmsEntry {
  id: string;
  to: string;
  from: string;
  body: string;
  otp: string | null;
  receivedAt: string;
  source: string;
}

interface TempMailMessage {
  id: string;
  from: string;
  subject: string;
  intro: string;
  seen: boolean;
  createdAt: string;
}

interface RecentWhatsAppMsg {
  id: string;
  chatJid: string;
  senderPhone: string;
  pushName: string;
  text: string;
  mediaType: string;
}

interface CyberAuditResult {
  finalUrl: string;
  hostname: string;
  https: boolean;
  punycode: boolean;
  hops: Array<{ url: string; status: number }>;
  headerAudit: Array<{ name: string; present: boolean; value: string | null }>;
  score: number;
  maxScore: number;
  dns: { spfPresent: boolean; dmarcPresent: boolean };
}

type HubSection = 'temp-sms' | 'temp-mail' | 'beat-studio' | 'wa-reactions' | 'ethical-lab' | 'micro-suite';
type MicroCat = 'All' | 'Generators' | 'Text & Unicode' | 'Dev & Data' | 'Finance & Math' | 'Design & RNG';

interface MicroToolDef {
  id: string;
  name: string;
  category: Exclude<MicroCat, 'All'>;
  desc: string;
  placeholder: string;
  defaultInput: string;
  run: (input: string) => string;
}

const TRACK_LABELS = ['Kick', 'Snare', 'Hi-Hat', 'Clap', 'Sub Bass', 'Synth Lead'] as const;
const LEAD_FREQS = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
const BASS_FREQS = [65.41, 73.42, 82.41, 98.0, 110.0, 82.41, 73.42, 65.41];

function encodeWavFromFloat32(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

function buildPresetGrid(preset: 'afrobeats' | 'trap' | 'synthwave' | 'lofi'): boolean[][] {
  const g = Array.from({ length: 6 }, () => Array(16).fill(false));
  if (preset === 'afrobeats') {
    [0, 3, 6, 8, 11, 14].forEach((i) => (g[0][i] = true));
    [4, 12].forEach((i) => (g[1][i] = true));
    [0, 2, 4, 6, 8, 10, 12, 14].forEach((i) => (g[2][i] = true));
    [7, 15].forEach((i) => (g[3][i] = true));
    [0, 6, 10, 14].forEach((i) => (g[4][i] = true));
    [0, 4, 7, 10, 12, 15].forEach((i) => (g[5][i] = true));
  } else if (preset === 'trap') {
    [0, 5, 8, 14].forEach((i) => (g[0][i] = true));
    [4, 12].forEach((i) => (g[1][i] = true));
    for (let i = 0; i < 16; i += 1) if (i !== 7) g[2][i] = true;
    [4, 12].forEach((i) => (g[3][i] = true));
    [0, 3, 8, 11].forEach((i) => (g[4][i] = true));
    [0, 6, 12].forEach((i) => (g[5][i] = true));
  } else if (preset === 'synthwave') {
    [0, 4, 8, 12].forEach((i) => (g[0][i] = true));
    [4, 12].forEach((i) => (g[1][i] = true));
    [2, 6, 10, 14].forEach((i) => (g[2][i] = true));
    [12].forEach((i) => (g[3][i] = true));
    [0, 2, 4, 6, 8, 10, 12, 14].forEach((i) => (g[4][i] = true));
    [0, 3, 6, 9, 12, 15].forEach((i) => (g[5][i] = true));
  } else {
    [0, 7, 10].forEach((i) => (g[0][i] = true));
    [4, 12].forEach((i) => (g[1][i] = true));
    [0, 4, 8, 12].forEach((i) => (g[2][i] = true));
    [14].forEach((i) => (g[3][i] = true));
    [0, 8].forEach((i) => (g[4][i] = true));
    [2, 6, 11, 14].forEach((i) => (g[5][i] = true));
  }
  return g;
}

const MICRO_TOOLS: MicroToolDef[] = [
  // --- GENERATORS (12) ---
  {
    id: 'pass-vault',
    name: 'CSPRNG Password Vault',
    category: 'Generators',
    desc: 'Generate cryptographically random passwords via WebCrypto.',
    placeholder: 'Length (8-64), default 20',
    defaultInput: '20',
    run: (inp) => {
      const len = Math.min(64, Math.max(8, Number.parseInt(inp, 10) || 20));
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-+=';
      const arr = new Uint32Array(len);
      crypto.getRandomValues(arr);
      return Array.from({ length: 4 }, () => {
        crypto.getRandomValues(arr);
        return Array.from(arr, (v) => chars[v % chars.length]).join('');
      }).join('\n');
    },
  },
  {
    id: 'passphrase',
    name: 'Diceware Passphrase Maker',
    category: 'Generators',
    desc: 'Memorable high-entropy 5-word security passphrases.',
    placeholder: 'Word count (3-8)',
    defaultInput: '5',
    run: (inp) => {
      const words = ['amber','beacon','cipher','delta','emerald','falcon','glacier','horizon','jade','krypton','lunar','matrix','nebula','obsidian','photon','quantum','radar','solaris','titan','vector','zephyr','cobalt'];
      const n = Math.min(8, Math.max(3, Number.parseInt(inp, 10) || 5));
      const out: string[] = [];
      for (let line = 0; line < 3; line += 1) {
        const buf = new Uint32Array(n);
        crypto.getRandomValues(buf);
        out.push(Array.from(buf, (v) => words[v % words.length]).join('-'));
      }
      return out.join('\n');
    },
  },
  {
    id: 'uuid-v4',
    name: 'UUID v4 Batch',
    category: 'Generators',
    desc: 'Generate RFC-4122 v4 identifiers instantly.',
    placeholder: 'Count (1-20)',
    defaultInput: '6',
    run: (inp) => {
      const n = Math.min(20, Math.max(1, Number.parseInt(inp, 10) || 6));
      return Array.from({ length: n }, () => crypto.randomUUID()).join('\n');
    },
  },
  {
    id: 'ulid-gen',
    name: 'Sortable ULID Batch',
    category: 'Generators',
    desc: 'Lexicographically sortable 26-char Crockford Base32 IDs.',
    placeholder: 'Count (1-15)',
    defaultInput: '5',
    run: (inp) => {
      const alpha = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
      const n = Math.min(15, Math.max(1, Number.parseInt(inp, 10) || 5));
      return Array.from({ length: n }, () => {
        let t = Date.now();
        let ts = '';
        for (let i = 0; i < 10; i += 1) { ts = alpha[t % 32] + ts; t = Math.floor(t / 32); }
        const rnd = new Uint8Array(16);
        crypto.getRandomValues(rnd);
        return ts + Array.from(rnd, (b) => alpha[b % 32]).join('');
      }).join('\n');
    },
  },
  {
    id: 'api-key',
    name: 'API Secret Key Maker',
    category: 'Generators',
    desc: 'Generate bearer tokens with custom prefix.',
    placeholder: 'Prefix e.g. mx_live',
    defaultInput: 'mx_live',
    run: (inp) => {
      const prefix = (inp.trim() || 'mx_live').replace(/[^a-zA-Z0-9_-]/g, '');
      return Array.from({ length: 3 }, () => {
        const b = new Uint8Array(24);
        crypto.getRandomValues(b);
        const tok = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        return `${prefix}_${tok}`;
      }).join('\n');
    },
  },
  {
    id: 'palette-hex',
    name: '5-Hex Brand Palette',
    category: 'Generators',
    desc: 'Generate harmonious UI hex swatches from a hue 0-359.',
    placeholder: 'Base hue (0-359)',
    defaultInput: '158',
    run: (inp) => {
      const h = ((Number.parseInt(inp, 10) || 158) % 360 + 360) % 360;
      const toHex = (hue: number, s: number, l: number) => {
        const ln = l / 100;
        const a = (s * Math.min(ln, 1 - ln)) / 100;
        const f = (n: number) => {
          const k = (n + hue / 30) % 12;
          return Math.round(255 * (ln - a * Math.max(Math.min(k - 3, 9 - k, 1), -1))).toString(16).padStart(2, '0');
        };
        return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
      };
      return [
        `Surface: ${toHex(h, 45, 9)}`,
        `Primary: ${toHex(h, 72, 46)}`,
        `Accent : ${toHex((h + 36) % 360, 82, 60)}`,
        `Complementary: ${toHex((h + 180) % 360, 68, 54)}`,
        `Text   : ${toHex(h, 20, 94)}`,
      ].join('\n');
    },
  },
  {
    id: 'css-gradient',
    name: 'CSS Gradient Builder',
    category: 'Generators',
    desc: 'Generate clean linear-gradient CSS rules.',
    placeholder: 'angle, #color1, #color2',
    defaultInput: '135deg, #10B981, #0EA5E9',
    run: (inp) => {
      const [deg = '135deg', c1 = '#10B981', c2 = '#0EA5E9'] = inp.split(',').map((s) => s.trim());
      return `background: linear-gradient(${deg}, ${c1} 0%, ${c2} 100%);`;
    },
  },
  {
    id: 'svg-wave',
    name: 'SVG Wave Banner Code',
    category: 'Generators',
    desc: 'Generate lightweight responsive SVG wave divider markup.',
    placeholder: 'Fill hex color',
    defaultInput: '#10B981',
    run: (inp) => {
      const col = inp.trim() || '#10B981';
      return `<svg viewBox="0 0 1440 160" xmlns="http://www.w3.org/2000/svg"><path fill="${col}" fill-opacity="0.22" d="M0,96L60,106.7C120,117,240,139,360,133.3C480,128,600,96,720,85.3C840,75,960,85,1080,101.3C1200,117,1320,139,1380,149.3L1440,160L1440,0L0,0Z"/></svg>`;
    },
  },
  {
    id: 'test-persona',
    name: 'QA Test Persona Builder',
    category: 'Generators',
    desc: 'Create clean synthetic QA profiles for form testing.',
    placeholder: 'Country code (US/GH/UK)',
    defaultInput: 'GH',
    run: (inp) => {
      const c = (inp.trim() || 'GH').toUpperCase();
      const names = ['Kwame Mensah', 'Amara Okafor', 'Liam Vance', 'Elena Rostova', 'Sofia Alverez'];
      const pick = names[Math.floor(Math.random() * names.length)];
      const tag = Math.floor(100 + Math.random() * 900);
      const handle = pick.toLowerCase().replace(/\s+/g, '.') + tag;
      return `Name: ${pick}\nHandle: @${handle}\nEmail: ${handle}@example.test\nRegion: ${c}\nUUID: ${crypto.randomUUID()}`;
    },
  },
  {
    id: 'luhn-check',
    name: 'Luhn Mod-10 Validator',
    category: 'Generators',
    desc: 'Verify any numeric ID / test card checksum via Luhn algorithm.',
    placeholder: 'Digits e.g. 4242424242424242',
    defaultInput: '4242424242424242',
    run: (inp) => {
      const d = inp.replace(/\D/g, '');
      if (d.length < 8) return 'Enter at least 8 digits.';
      let sum = 0;
      let dbl = false;
      for (let i = d.length - 1; i >= 0; i -= 1) {
        let n = Number(d[i]);
        if (dbl) { n *= 2; if (n > 9) n -= 9; }
        sum += n;
        dbl = !dbl;
      }
      return `Digits (${d.length}): ${d}\nLuhn Mod-10: ${sum % 10 === 0 ? 'VALID CHECKSUM' : 'INVALID CHECKSUM'}`;
    },
  },
  {
    id: 'lorem-builder',
    name: 'Lorem Ipsum Paragrapher',
    category: 'Generators',
    desc: 'Generate clean placeholder paragraphs for UI layouts.',
    placeholder: 'Paragraph count (1-5)',
    defaultInput: '2',
    run: (inp) => {
      const n = Math.min(5, Math.max(1, Number.parseInt(inp, 10) || 2));
      const p = 'Precision spatial interfaces combine deep obsidian contrast, tabular telemetry, and instant edge streaming so operators navigate complex workflows effortlessly.';
      return Array.from({ length: n }, (_, i) => `[${i + 1}] ${p}`).join('\n\n');
    },
  },
  {
    id: 'slug-maker',
    name: 'SEO Slug & Handle Maker',
    category: 'Generators',
    desc: 'Generate clean URL slugs and social handles.',
    placeholder: 'Title or brand name',
    defaultInput: 'Marisel Ultra Spatial Console 2026!',
    run: (inp) => {
      const slug = inp.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const snake = slug.replace(/-/g, '_');
      return `Slug: ${slug}\nSnake: ${snake}\nHandle: @${slug.replace(/-/g, '')}`;
    },
  },

  // --- TEXT & UNICODE (12) ---
  {
    id: 'case-multi',
    name: '8-Style Case Transformer',
    category: 'Text & Unicode',
    desc: 'Convert text into camelCase, snake_case, kebab, Pascal, Title, etc.',
    placeholder: 'Enter phrase',
    defaultInput: 'marisel ultra spatial console',
    run: (inp) => {
      const words = inp.trim().split(/[\s_-]+/).filter(Boolean);
      const lower = words.map((w) => w.toLowerCase());
      const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      return [
        `UPPER      : ${inp.toUpperCase()}`,
        `lower      : ${inp.toLowerCase()}`,
        `Title Case : ${words.map(cap).join(' ')}`,
        `camelCase  : ${lower.map((w, i) => (i === 0 ? w : cap(w))).join('')}`,
        `PascalCase : ${words.map(cap).join('')}`,
        `snake_case : ${lower.join('_')}`,
        `kebab-case : ${lower.join('-')}`,
        `CONST_CASE : ${words.map((w) => w.toUpperCase()).join('_')}`,
      ].join('\n');
    },
  },
  {
    id: 'morse-conv',
    name: 'Morse Code Translator',
    category: 'Text & Unicode',
    desc: 'Encode plain text into International Morse Code.',
    placeholder: 'Message to encode',
    defaultInput: 'MARISEL ULTRA',
    run: (inp) => {
      const m: Record<string, string> = {A:'.-',B:'-...',C:'-.-.',D:'-..',E:'.',F:'..-.',G:'--.',H:'....',I:'..',J:'.---',K:'-.-',L:'.-..',M:'--',N:'-.',O:'---',P:'.--.',Q:'--.-',R:'.-.',S:'...',T:'-',U:'..-',V:'...-',W:'.--',X:'-..-',Y:'-.--',Z:'--..','0':'-----','1':'.----','2':'..---','3':'...--','4':'....-','5':'.....','6':'-....','7':'--...','8':'---..','9':'----.',' ':'/'};
      return Array.from(inp.toUpperCase()).map((c) => m[c] || c).join(' ');
    },
  },
  {
    id: 'nato-spell',
    name: 'NATO Phonetic Speller',
    category: 'Text & Unicode',
    desc: 'Convert codes or callsigns to NATO phonetic words.',
    placeholder: 'Text or code',
    defaultInput: 'MX-2226',
    run: (inp) => {
      const n: Record<string, string> = {A:'Alfa',B:'Bravo',C:'Charlie',D:'Delta',E:'Echo',F:'Foxtrot',G:'Golf',H:'Hotel',I:'India',J:'Juliett',K:'Kilo',L:'Lima',M:'Mike',N:'November',O:'Oscar',P:'Papa',Q:'Quebec',R:'Romeo',S:'Sierra',T:'Tango',U:'Uniform',V:'Victor',W:'Whiskey',X:'X-ray',Y:'Yankee',Z:'Zulu'};
      return Array.from(inp.toUpperCase()).map((c) => n[c] || c).join(' · ');
    },
  },
  {
    id: 'upside-text',
    name: 'Upside-Down Unicode',
    category: 'Text & Unicode',
    desc: 'Flip words upside-down for bios & WhatsApp statuses.',
    placeholder: 'Text to flip',
    defaultInput: 'Marisel Ultra',
    run: (inp) => {
      const m: Record<string, string> = {a:'ɐ',b:'q',c:'ɔ',d:'p',e:'ǝ',f:'ɟ',g:'ƃ',h:'ɥ',i:'ᴉ',j:'ɾ',k:'ʞ',l:'l',m:'ɯ',n:'u',o:'o',p:'d',q:'b',r:'ɹ',s:'s',t:'ʇ',u:'n',v:'ʌ',w:'ʍ',x:'x',y:'ʎ',z:'z',A:'∀',B:'q',C:'Ɔ',D:'p',E:'Ǝ',F:'Ⅎ',G:'פ',H:'H',I:'I',J:'ſ',K:'ʞ',L:'˥',M:'W',N:'N',O:'O',P:'Ԁ',Q:'Q',R:'ɹ',S:'S',T:'┴',U:'∩',V:'Λ',W:'M',X:'X',Y:'⅄',Z:'Z'};
      return Array.from(inp).reverse().map((c) => m[c] || c).join('');
    },
  },
  {
    id: 'zalgo-text',
    name: 'Zalgo Glitch Formatter',
    category: 'Text & Unicode',
    desc: 'Add stylized combining diacritics to text.',
    placeholder: 'Text to stylize',
    defaultInput: 'FUTURE 2226',
    run: (inp) => {
      const marks = ['\u030d','\u030e','\u0304','\u0305','\u033f','\u0311','\u0306','\u0310'];
      return Array.from(inp).map((c) => (c === ' ' ? ' ' : c + marks[Math.floor(Math.random() * marks.length)] + marks[Math.floor(Math.random() * marks.length)])).join('');
    },
  },
  {
    id: 'fancy-fonts',
    name: 'Unicode Font Styler',
    category: 'Text & Unicode',
    desc: 'Generate Bold Serif, Monospace, and Small-Caps styles.',
    placeholder: 'Text to style',
    defaultInput: 'Marisel 2026',
    run: (inp) => {
      const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
      const range = (s: number, c: number) => Array.from({ length: c }, (_, i) => String.fromCodePoint(s + i));
      const bold = [...range(0x1d400, 26), ...range(0x1d41a, 26), ...range(0x1d7ce, 10)];
      const mono = [...range(0x1d670, 26), ...range(0x1d68a, 26), ...range(0x1d7f6, 10)];
      const mapWith = (arr: string[]) => Array.from(inp).map((ch) => { const idx = alpha.indexOf(ch); return idx >= 0 && arr[idx] ? arr[idx] : ch; }).join('');
      return `Bold : ${mapWith(bold)}\nMono : ${mapWith(mono)}`;
    },
  },
  {
    id: 'word-metrics',
    name: 'Word & Reading Time Counter',
    category: 'Text & Unicode',
    desc: 'Analyze words, sentences, bytes, and speaking/reading duration.',
    placeholder: 'Paste text block',
    defaultInput: 'Marisel X Ultra connects WhatsApp automation, media streaming, and real-time developer utilities in one workspace.',
    run: (inp) => {
      const words = inp.trim() ? inp.trim().split(/\s+/).length : 0;
      const chars = inp.length;
      const bytes = new TextEncoder().encode(inp).length;
      const readSec = Math.max(1, Math.round((words / 220) * 60));
      return `Words: ${words}\nCharacters: ${chars}\nUTF-8 Bytes: ${bytes}\nEst. Read Time: ${readSec}s`;
    },
  },
  {
    id: 'line-dedupe',
    name: 'Line Deduplicator & Sorter',
    category: 'Text & Unicode',
    desc: 'Remove duplicate lines and sort alphabetically.',
    placeholder: 'One item per line',
    defaultInput: 'banana\napple\nbanana\ncherry\napple',
    run: (inp) => {
      const unique = Array.from(new Set(inp.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))).sort();
      return `Unique (${unique.length}):\n${unique.join('\n')}`;
    },
  },
  {
    id: 'text-diff',
    name: 'Quick Line Diff Checker',
    category: 'Text & Unicode',
    desc: 'Compare two blocks separated by "---" line.',
    placeholder: 'Block A\n---\nBlock B',
    defaultInput: 'line one\nline two\n---\nline one\nline three',
    run: (inp) => {
      const [aRaw = '', bRaw = ''] = inp.split('---');
      const a = aRaw.trim().split(/\r?\n/);
      const b = bRaw.trim().split(/\r?\n/);
      const max = Math.max(a.length, b.length);
      const out: string[] = [];
      for (let i = 0; i < max; i += 1) {
        if (a[i] === b[i]) out.push(`  ${a[i] || ''}`);
        else {
          if (a[i] !== undefined) out.push(`- ${a[i]}`);
          if (b[i] !== undefined) out.push(`+ ${b[i]}`);
        }
      }
      return out.join('\n');
    },
  },
  {
    id: 'reverse-mirror',
    name: 'Mirror & Word Reverser',
    category: 'Text & Unicode',
    desc: 'Reverse character order and word order.',
    placeholder: 'Phrase to mirror',
    defaultInput: 'Quantum Spatial Console',
    run: (inp) => `Char Reverse: ${Array.from(inp).reverse().join('')}\nWord Reverse: ${inp.trim().split(/\s+/).reverse().join(' ')}`,
  },
  {
    id: 'char-freq',
    name: 'Character Frequency Map',
    category: 'Text & Unicode',
    desc: 'Count top recurring letters and symbols.',
    placeholder: 'Sample text',
    defaultInput: 'mississippi telemetry',
    run: (inp) => {
      const map = new Map<string, number>();
      for (const c of inp.replace(/\s+/g, '')) map.set(c, (map.get(c) || 0) + 1);
      return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `'${k}': ${v}`).join('\n');
    },
  },
  {
    id: 'whitespace-clean',
    name: 'Whitespace & Trim Cleaner',
    category: 'Text & Unicode',
    desc: 'Normalize tabs, double spaces, and blank lines.',
    placeholder: 'Messy text',
    defaultInput: 'Hello    world\n\n\nClean   this   line',
    run: (inp) => inp.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(),
  },

  // --- DEV & DATA (12) ---
  {
    id: 'csv-json',
    name: 'CSV → JSON Converter',
    category: 'Dev & Data',
    desc: 'Convert headered CSV rows into structured JSON.',
    placeholder: 'CSV text',
    defaultInput: 'name,role,active\nMarisel,Owner,true\nAlex,Admin,true',
    run: (inp) => {
      const lines = inp.trim().split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) return 'Provide a header row and at least 1 data row.';
      const headers = lines[0].split(',').map((h) => h.trim());
      const rows = lines.slice(1).map((line) => {
        const vals = line.split(',').map((v) => v.trim());
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => (obj[h] = vals[i] ?? ''));
        return obj;
      });
      return JSON.stringify(rows, null, 2);
    },
  },
  {
    id: 'json-csv',
    name: 'JSON → CSV Converter',
    category: 'Dev & Data',
    desc: 'Flatten an array of JSON objects into CSV.',
    placeholder: 'JSON array',
    defaultInput: '[{"id":1,"name":"Alpha"},{"id":2,"name":"Beta"}]',
    run: (inp) => {
      try {
        const arr = JSON.parse(inp);
        if (!Array.isArray(arr) || arr.length === 0) return 'Provide a non-empty JSON array.';
        const keys = Object.keys(arr[0]);
        const rows = arr.map((r) => keys.map((k) => JSON.stringify(r[k] ?? '')).join(','));
        return [keys.join(','), ...rows].join('\n');
      } catch { return 'Invalid JSON array.'; }
    },
  },
  {
    id: 'epoch-iso',
    name: 'Unix Epoch ↔ ISO Converter',
    category: 'Dev & Data',
    desc: 'Convert Unix seconds/ms or ISO strings.',
    placeholder: 'Timestamp or "now"',
    defaultInput: 'now',
    run: (inp) => {
      const t = inp.trim().toLowerCase() === 'now' ? new Date() : Number.isFinite(Number(inp)) ? new Date(Number(inp) > 1e12 ? Number(inp) : Number(inp) * 1000) : new Date(inp);
      if (Number.isNaN(t.getTime())) return 'Invalid timestamp or date string.';
      return `ISO UTC : ${t.toISOString()}\nSeconds : ${Math.floor(t.getTime() / 1000)}\nMillis  : ${t.getTime()}`;
    },
  },
  {
    id: 'cron-explain',
    name: 'Cron Expression Explainer',
    category: 'Dev & Data',
    desc: 'Break down any 5-field cron schedule.',
    placeholder: '5-part cron',
    defaultInput: '*/15 9-17 * * 1-5',
    run: (inp) => {
      const p = inp.trim().split(/\s+/);
      if (p.length !== 5) return 'Enter a 5-field cron expression like "0 9 * * 1-5".';
      return `Minute  : ${p[0]}\nHour    : ${p[1]}\nDay(Mo) : ${p[2]}\nMonth   : ${p[3]}\nWeekday : ${p[4]}`;
    },
  },
  {
    id: 'regex-test',
    name: 'Live RegExp Tester',
    category: 'Dev & Data',
    desc: 'Format: /pattern/flags | test string.',
    placeholder: '/pattern/flags | text',
    defaultInput: '/\\b[A-Z]{2,}\\b/g | MARISEL ULTRA 2026 live TEST',
    run: (inp) => {
      const [patPart = '', ...rest] = inp.split('|');
      const text = rest.join('|').trim();
      const m = patPart.trim().match(/^\/(.+)\/([gimsuy]*)$/);
      if (!m) return 'Use format: /pattern/flags | test string';
      try {
        const re = new RegExp(m[1], m[2]);
        const hits = m[2].includes('g') ? [...text.matchAll(re)].map((x) => x[0]) : [text.match(re)?.[0]].filter(Boolean);
        return `Matches (${hits.length}):\n${hits.join(', ') || 'No matches'}`;
      } catch (e) { return e instanceof Error ? e.message : 'Invalid regex'; }
    },
  },
  {
    id: 'cidr-calc',
    name: 'IPv4 CIDR Subnet Math',
    category: 'Dev & Data',
    desc: 'Calculate netmask, network, broadcast & usable hosts.',
    placeholder: 'e.g. 10.0.4.12/22',
    defaultInput: '192.168.10.25/24',
    run: (inp) => {
      const m = inp.trim().match(/^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/);
      if (!m) return 'Format: 192.168.10.25/24';
      const oct = m[1].split('.').map(Number);
      const pfx = Number(m[2]);
      if (oct.some((o) => o > 255) || pfx > 32) return 'Out-of-range IPv4 or prefix.';
      const ip = ((oct[0] << 24) | (oct[1] << 16) | (oct[2] << 8) | oct[3]) >>> 0;
      const mask = pfx === 0 ? 0 : (0xffffffff << (32 - pfx)) >>> 0;
      const net = (ip & mask) >>> 0;
      const bcast = (net | (~mask >>> 0)) >>> 0;
      const fmt = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
      return `Netmask  : ${fmt(mask)}\nNetwork  : ${fmt(net)}\nBroadcast: ${fmt(bcast)}\nHosts    : ${pfx >= 31 ? Math.pow(2, 32 - pfx) : Math.pow(2, 32 - pfx) - 2}`;
    },
  },
  {
    id: 'http-codes',
    name: 'HTTP Status Reference',
    category: 'Dev & Data',
    desc: 'Inspect HTTP status code meanings.',
    placeholder: 'Code e.g. 206 or 429',
    defaultInput: '206',
    run: (inp) => {
      const codes: Record<string, string> = {'200':'OK — Standard success','201':'Created — Resource provisioned','204':'No Content — Success with empty body','206':'Partial Content — Byte-range media stream active','301':'Moved Permanently — Canonical redirect','400':'Bad Request — Client validation error','401':'Unauthorized — Authentication required','403':'Forbidden — Insufficient permissions','404':'Not Found — Missing resource','429':'Too Many Requests — Rate limit reached','500':'Internal Server Error — Unhandled backend error','502':'Bad Gateway — Upstream proxy failure','503':'Service Unavailable — Temporary overload'};
      return codes[inp.trim()] || 'Common codes: 200, 201, 204, 206, 301, 400, 401, 403, 404, 429, 500, 502, 503';
    },
  },
  {
    id: 'mime-lookup',
    name: 'File Extension → MIME',
    category: 'Dev & Data',
    desc: 'Look up standard Content-Type MIME headers.',
    placeholder: 'Extension e.g. mp4, webp, wav',
    defaultInput: 'mp4',
    run: (inp) => {
      const ext = inp.trim().replace(/^\./, '').toLowerCase();
      const m: Record<string, string> = {mp4:'video/mp4',mp3:'audio/mpeg',wav:'audio/wav',webp:'image/webp',png:'image/png',jpg:'image/jpeg',json:'application/json',pdf:'application/pdf',svg:'image/svg+xml',ts:'application/typescript',html:'text/html',css:'text/css'};
      return `.${ext} -> ${m[ext] || 'application/octet-stream'}`;
    },
  },
  {
    id: 'url-params',
    name: 'URL Query String Parser',
    category: 'Dev & Data',
    desc: 'Extract every query key-value parameter into JSON.',
    placeholder: 'Full URL with ?params',
    defaultInput: 'https://example.com/search?q=afrobeats&limit=40&stream=206',
    run: (inp) => {
      try {
        const u = new URL(inp.trim());
        const obj: Record<string, string> = {};
        u.searchParams.forEach((v, k) => (obj[k] = v));
        return `Origin: ${u.origin}\nPath: ${u.pathname}\nParams: ${JSON.stringify(obj, null, 2)}`;
      } catch { return 'Enter a valid full URL.'; }
    },
  },
  {
    id: 'html-escape',
    name: 'HTML Entity Escaper',
    category: 'Dev & Data',
    desc: 'Safely escape <, >, &, quotes for HTML rendering.',
    placeholder: 'HTML snippet',
    defaultInput: '<div class="card">Marisel & "Ultra"</div>',
    run: (inp) => inp.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
  },
  {
    id: 'color-conv',
    name: 'Hex → RGB & HSL Converter',
    category: 'Dev & Data',
    desc: 'Convert any #RRGGBB hex into CSS RGB and HSL.',
    placeholder: '#10B981',
    defaultInput: '#10B981',
    run: (inp) => {
      const hex = inp.trim().replace(/^#/, '');
      if (!/^[0-9a-f]{6}$/i.test(hex)) return 'Enter a 6-digit hex color like #10B981';
      const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
      const rn = r / 255, gn = g / 255, bn = b / 255;
      const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
      const l = (max + min) / 2;
      let h = 0, s = 0;
      if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        h = max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
        h /= 6;
      }
      return `HEX: #${hex.toUpperCase()}\nRGB: rgb(${r}, ${g}, ${b})\nHSL: hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
    },
  },
  {
    id: 'sql-pretty',
    name: 'SQL Clause Formatter',
    category: 'Dev & Data',
    desc: 'Cleanly indent inline SQL statements.',
    placeholder: 'SQL statement',
    defaultInput: 'select id, email from users where active = true order by created_at desc limit 10',
    run: (inp) => inp.replace(/\b(select|from|where|inner join|left join|group by|order by|limit|having)\b/gi, (m) => `\n${m.toUpperCase()}`).trim(),
  },

  // --- FINANCE & MATH (10) ---
  {
    id: 'compound-int',
    name: 'Compound Interest Growth',
    category: 'Finance & Math',
    desc: 'Format: principal, annual_rate%, years.',
    placeholder: 'principal, rate%, years',
    defaultInput: '5000, 8, 10',
    run: (inp) => {
      const [p = 5000, r = 8, y = 10] = inp.split(',').map((s) => Number(s.trim()));
      const finalAmt = p * Math.pow(1 + r / 100 / 12, 12 * y);
      return `Principal: ${p.toFixed(2)}\nFuture Value (${y}y @ ${r}%): ${finalAmt.toFixed(2)}\nTotal Gain: ${(finalAmt - p).toFixed(2)}`;
    },
  },
  {
    id: 'loan-emi',
    name: 'Loan EMI Calculator',
    category: 'Finance & Math',
    desc: 'Format: principal, annual_rate%, months.',
    placeholder: 'principal, rate%, months',
    defaultInput: '15000, 7.5, 36',
    run: (inp) => {
      const [p = 15000, a = 7.5, m = 36] = inp.split(',').map((s) => Number(s.trim()));
      const r = a / 100 / 12;
      const emi = r === 0 ? p / m : (p * r * Math.pow(1 + r, m)) / (Math.pow(1 + r, m) - 1);
      return `Monthly EMI: ${emi.toFixed(2)}\nTotal Paid: ${(emi * m).toFixed(2)}\nInterest: ${(emi * m - p).toFixed(2)}`;
    },
  },
  {
    id: 'tip-split',
    name: 'Bill & Tip Splitter',
    category: 'Finance & Math',
    desc: 'Format: bill, tip%, people.',
    placeholder: 'bill, tip%, people',
    defaultInput: '140, 15, 4',
    run: (inp) => {
      const [b = 140, t = 15, ppl = 4] = inp.split(',').map((s) => Number(s.trim()));
      const total = b * (1 + t / 100);
      return `Tip (${t}%): ${(b * (t / 100)).toFixed(2)}\nTotal: ${total.toFixed(2)}\nPer Person (${ppl}): ${(total / Math.max(1, ppl)).toFixed(2)}`;
    },
  },
  {
    id: 'margin-calc',
    name: 'Profit Margin & Markup',
    category: 'Finance & Math',
    desc: 'Format: cost, selling_price.',
    placeholder: 'cost, price',
    defaultInput: '45, 90',
    run: (inp) => {
      const [cost = 45, price = 90] = inp.split(',').map((s) => Number(s.trim()));
      const profit = price - cost;
      return `Gross Profit: ${profit.toFixed(2)}\nMargin: ${((profit / Math.max(0.01, price)) * 100).toFixed(1)}%\nMarkup: ${((profit / Math.max(0.01, cost)) * 100).toFixed(1)}%`;
    },
  },
  {
    id: 'discount-tax',
    name: 'Discount & Tax Calculator',
    category: 'Finance & Math',
    desc: 'Format: price, discount%, tax%.',
    placeholder: 'price, discount%, tax%',
    defaultInput: '200, 20, 7.5',
    run: (inp) => {
      const [p = 200, d = 20, tx = 7.5] = inp.split(',').map((s) => Number(s.trim()));
      const sub = p * (1 - d / 100);
      const finalP = sub * (1 + tx / 100);
      return `After ${d}% Discount: ${sub.toFixed(2)}\nFinal w/ ${tx}% Tax: ${finalP.toFixed(2)}`;
    },
  },
  {
    id: 'pct-delta',
    name: 'Percentage Growth Delta',
    category: 'Finance & Math',
    desc: 'Format: old_value, new_value.',
    placeholder: 'old, new',
    defaultInput: '120, 186',
    run: (inp) => {
      const [a = 120, b = 186] = inp.split(',').map((s) => Number(s.trim()));
      const pct = ((b - a) / Math.max(0.0001, Math.abs(a))) * 100;
      return `Change: ${b - a >= 0 ? '+' : ''}${(b - a).toFixed(2)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
    },
  },
  {
    id: 'unit-conv',
    name: 'Universal Unit Converter',
    category: 'Finance & Math',
    desc: 'Format: value unit (km, mi, kg, lb, c, f).',
    placeholder: 'e.g. 100 km or 37 c',
    defaultInput: '100 km',
    run: (inp) => {
      const m = inp.trim().match(/^(-?\d+(?:\.\d+)?)\s*([a-zA-Z]+)$/);
      if (!m) return 'Format: 100 km, 50 lb, or 37 c';
      const v = Number(m[1]), u = m[2].toLowerCase();
      if (u === 'km') return `${v} km = ${(v * 0.621371).toFixed(3)} mi`;
      if (u === 'mi') return `${v} mi = ${(v / 0.621371).toFixed(3)} km`;
      if (u === 'kg') return `${v} kg = ${(v * 2.20462).toFixed(3)} lb`;
      if (u === 'lb') return `${v} lb = ${(v / 2.20462).toFixed(3)} kg`;
      if (u === 'c') return `${v}°C = ${((v * 9) / 5 + 32).toFixed(2)}°F | ${(v + 273.15).toFixed(2)}K`;
      if (u === 'f') return `${v}°F = ${(((v - 32) * 5) / 9).toFixed(2)}°C`;
      return 'Supported: km, mi, kg, lb, c, f';
    },
  },
  {
    id: 'roman-conv',
    name: 'Roman Numeral Converter',
    category: 'Finance & Math',
    desc: 'Convert decimal integers (1-3999) to Roman numerals.',
    placeholder: 'Number e.g. 2026',
    defaultInput: '2026',
    run: (inp) => {
      let n = Math.min(3999, Math.max(1, Number.parseInt(inp, 10) || 2026));
      const pairs: Array<[number, string]> = [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
      let res = '';
      for (const [val, sym] of pairs) { while (n >= val) { res += sym; n -= val; } }
      return res;
    },
  },
  {
    id: 'radix-conv',
    name: 'Binary / Oct / Dec / Hex',
    category: 'Finance & Math',
    desc: 'Convert any integer across 4 number bases.',
    placeholder: 'Decimal integer e.g. 255',
    defaultInput: '255',
    run: (inp) => {
      const n = Number.parseInt(inp.trim(), 10);
      if (!Number.isFinite(n)) return 'Enter a valid integer.';
      return `DEC: ${n}\nHEX: 0x${n.toString(16).toUpperCase()}\nOCT: 0o${n.toString(8)}\nBIN: 0b${n.toString(2)}`;
    },
  },
  {
    id: 'aspect-calc',
    name: 'Video Aspect Ratio Finder',
    category: 'Finance & Math',
    desc: 'Format: width x height e.g. 1920x1080.',
    placeholder: 'width x height',
    defaultInput: '1920x1080',
    run: (inp) => {
      const [w = 1920, h = 1080] = inp.toLowerCase().split(/[x×,]/).map((s) => Number(s.trim()));
      const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
      const g = gcd(Math.round(w), Math.round(h)) || 1;
      return `Resolution: ${w}×${h}\nAspect Ratio: ${Math.round(w) / g}:${Math.round(h) / g}\nMegapixels: ${((w * h) / 1e6).toFixed(2)} MP`;
    },
  },

  // --- DESIGN & RNG (10) ---
  {
    id: 'bmi-calc',
    name: 'BMI & Healthy Range',
    category: 'Design & RNG',
    desc: 'Format: weight_kg, height_cm.',
    placeholder: 'kg, cm',
    defaultInput: '72, 178',
    run: (inp) => {
      const [w = 72, h = 178] = inp.split(',').map((s) => Number(s.trim()));
      const bmi = w / Math.pow(h / 100, 2);
      const cat = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal' : bmi < 30 ? 'Overweight' : 'Obese Range';
      return `BMI: ${bmi.toFixed(1)} (${cat})`;
    },
  },
  {
    id: 'wcag-contrast',
    name: 'WCAG Contrast Checker',
    category: 'Design & RNG',
    desc: 'Format: #fgHex, #bgHex.',
    placeholder: '#FFFFFF, #05080F',
    defaultInput: '#F8FAFC, #05080F',
    run: (inp) => {
      const [fg = '#F8FAFC', bg = '#05080F'] = inp.split(',').map((s) => s.trim().replace('#', ''));
      const lum = (h: string) => {
        const rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
        return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
      };
      if (!/^[0-9a-f]{6}$/i.test(fg) || !/^[0-9a-f]{6}$/i.test(bg)) return 'Use 6-digit hex pairs: #F8FAFC, #05080F';
      const l1 = lum(fg), l2 = lum(bg);
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      return `Contrast Ratio: ${ratio.toFixed(2)}:1\nWCAG AA Normal: ${ratio >= 4.5 ? 'PASS' : 'FAIL'}\nWCAG AAA Normal: ${ratio >= 7 ? 'PASS' : 'FAIL'}`;
    },
  },
  {
    id: 'bandwidth-eta',
    name: 'Download Speed ETA Calc',
    category: 'Design & RNG',
    desc: 'Format: file_MB, speed_Mbps.',
    placeholder: 'MB, Mbps',
    defaultInput: '850, 50',
    run: (inp) => {
      const [mb = 850, mbps = 50] = inp.split(',').map((s) => Number(s.trim()));
      const sec = (mb * 8) / Math.max(0.1, mbps);
      return `${mb} MB @ ${mbps} Mbps ≈ ${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s`;
    },
  },
  {
    id: 'dice-rng',
    name: 'Polyhedral Dice Roller',
    category: 'Design & RNG',
    desc: 'Format: count d sides e.g. 3d20.',
    placeholder: 'e.g. 3d20 or 2d6',
    defaultInput: '3d20',
    run: (inp) => {
      const m = inp.trim().match(/^(\d+)d(\d+)$/i);
      const count = Math.min(20, Number(m?.[1] || 2));
      const sides = Math.min(1000, Number(m?.[2] || 6));
      const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
      return `Rolls (${count}d${sides}): ${rolls.join(', ')}\nSum: ${rolls.reduce((a, b) => a + b, 0)}`;
    },
  },
  {
    id: 'list-picker',
    name: 'Random Choice & Shuffler',
    category: 'Design & RNG',
    desc: 'Pick & shuffle comma or pipe separated choices.',
    placeholder: 'Option A | Option B | Option C',
    defaultInput: 'Afrobeats | Synthwave | Trap | Lo-Fi',
    run: (inp) => {
      const items = inp.split(/[|,]/).map((s) => s.trim()).filter(Boolean);
      if (items.length === 0) return 'Enter options separated by commas or |.';
      const win = items[Math.floor(Math.random() * items.length)];
      const shuffled = [...items].sort(() => Math.random() - 0.5);
      return `Winner: ${win}\nShuffled Order: ${shuffled.join(' → ')}`;
    },
  },
  {
    id: 'world-clock',
    name: 'Global Timezone Matrix',
    category: 'Design & RNG',
    desc: 'Inspect live local times across 6 world hubs.',
    placeholder: 'Press Run',
    defaultInput: 'UTC',
    run: () => {
      const zones = ['UTC', 'Africa/Accra', 'Europe/London', 'America/New_York', 'Asia/Dubai', 'Asia/Tokyo'];
      const now = new Date();
      return zones.map((z) => `${z.padEnd(18)} : ${now.toLocaleString('en-GB', { timeZone: z, hour12: false })}`).join('\n');
    },
  },
  {
    id: 'date-countdown',
    name: 'Target Date Countdown',
    category: 'Design & RNG',
    desc: 'Days/hours until any YYYY-MM-DD date.',
    placeholder: 'YYYY-MM-DD',
    defaultInput: '2027-01-01',
    run: (inp) => {
      const ts = Date.parse(inp.trim());
      if (!Number.isFinite(ts)) return 'Provide YYYY-MM-DD';
      const diff = ts - Date.now();
      if (diff <= 0) return 'That date is in the past!';
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      return `${d} days, ${h} hours remaining until ${inp.trim()}`;
    },
  },
  {
    id: 'box-breath',
    name: '4-4-4-4 Breathing Protocol',
    category: 'Design & RNG',
    desc: 'Box breathing focus cadence guide.',
    placeholder: 'Cycles (1-10)',
    defaultInput: '4',
    run: (inp) => {
      const c = Math.min(10, Math.max(1, Number.parseInt(inp, 10) || 4));
      return `${c}× Box Breathing (${c * 16}s total):\n1. Inhale cleanly — 4s\n2. Hold steady    — 4s\n3. Exhale slowly  — 4s\n4. Hold empty     — 4s`;
    },
  },
  {
    id: 'decision-score',
    name: 'Weighted Decision Matrix',
    category: 'Design & RNG',
    desc: 'Deterministic weighted scoring: Option:Impact,Feasibility,Speed (1-10).',
    placeholder: 'Option A:9,8,7 | Option B:7,9,9',
    defaultInput: 'Ship v2 Today:9,8,9 | Refactor First:7,9,5 | Wait Next Month:4,10,3',
    run: (inp) => {
      const weights = [0.45, 0.35, 0.2];
      const opts = inp
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((entry) => {
          const [labelRaw, scoresRaw = ''] = entry.split(':');
          const label = labelRaw.trim();
          const nums = scoresRaw
            .split(',')
            .map((n) => Number(n.trim()))
            .filter((n) => Number.isFinite(n));
          if (nums.length === 0) return { label, total: 0, note: 'Add :impact,feasibility,speed (1-10)' };
          const weighted =
            nums.length === 3
              ? (nums[0] * weights[0] + nums[1] * weights[1] + nums[2] * weights[2]) * 10
              : (nums.reduce((a, b) => a + b, 0) / nums.length) * 10;
          return { label, total: Number(weighted.toFixed(1)), note: `Scores [${nums.join(', ')}]` };
        })
        .sort((a, b) => b.total - a.total);
      if (opts.length === 0) return 'Format: Option A:9,8,7 | Option B:7,9,9';
      return opts.map((o, i) => `${i + 1}. ${o.label} — ${o.total}/100 (${o.note})`).join('\n');
    },
  },
  {
    id: 'screen-metrics',
    name: 'Browser & Viewport Diagnostics',
    category: 'Design & RNG',
    desc: 'Inspect live browser viewport, DPR, and CPU thread count.',
    placeholder: 'Press Run',
    defaultInput: 'check',
    run: () => `Viewport: ${window.innerWidth}×${window.innerHeight}\nDPR: ${window.devicePixelRatio}x\nCPU Cores: ${navigator.hardwareConcurrency || 'N/A'}\nOnline: ${navigator.onLine}`,
  },
];

export function UltraHubTab({ apiFetch }: UltraHubTabProps) {
  const [section, setSection] = useState<HubSection>('temp-sms');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // 1. In-Web Temp SMS & Private Webhook State
  const [tempNumbers, setTempNumbers] = useState<TempNumberEntry[]>([]);
  const [loadingNumbers, setLoadingNumbers] = useState(false);
  const [numberError, setNumberError] = useState<string | null>(null);
  const [countryFilter, setCountryFilter] = useState('');
  const [selectedNumber, setSelectedNumber] = useState<TempNumberEntry | null>(null);
  const [liveInbox, setLiveInbox] = useState<LiveInboxSms[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [autoPollInbox, setAutoPollInbox] = useState(false);
  const [smsInboxMode, setSmsInboxMode] = useState<'public' | 'webhook'>('public');
  const [smsMessages, setSmsMessages] = useState<WebhookSmsEntry[]>([]);
  const [testSmsBody, setTestSmsBody] = useState('Your verification code is 492817. Valid for 10 mins.');
  const [testSmsTo, setTestSmsTo] = useState('+17759802006');

  // 2. Temp Mail & Gmail Alias Matrix State
  const [mailAccount, setMailAccount] = useState<{ address: string; token: string } | null>(null);
  const [mailLoading, setMailLoading] = useState(false);
  const [mailError, setMailError] = useState<string | null>(null);
  const [mailInbox, setMailInbox] = useState<TempMailMessage[]>([]);
  const [openedMail, setOpenedMail] = useState<{ subject: string; from: string; text: string } | null>(null);
  const [gmailBase, setGmailBase] = useState('affulnana112@gmail.com');
  const [gmailTag, setGmailTag] = useState('vip');

  // 3. Music & Beat Creator State
  const [bpm, setBpm] = useState(112);
  const [playingSeq, setPlayingSeq] = useState(false);
  const [activeStep, setActiveStep] = useState<number>(-1);
  const [grid, setGrid] = useState<boolean[][]>(() => buildPresetGrid('afrobeats'));
  const [exportingWav, setExportingWav] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gridRef = useRef(grid);
  gridRef.current = grid;

  // 4. WhatsApp Reaction Giver State
  const [recentMessages, setRecentMessages] = useState<RecentWhatsAppMsg[]>([]);
  const [reactBusyId, setReactBusyId] = useState<string | null>(null);
  const [reactNotice, setReactNotice] = useState<string | null>(null);
  const [customEmoji, setCustomEmoji] = useState('🔥');
  const [autoReact, setAutoReact] = useState<{ enabled: boolean; emojis: string[]; keyword: string }>({
    enabled: false,
    emojis: ['🔥', '⚡', '❤️', '😂', '🚀'],
    keyword: '',
  });

  // 5. Ethical Hacking & Pro Dev Hacks Lab State
  const [auditUrlInput, setAuditUrlInput] = useState('https://example.com');
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<CyberAuditResult | null>(null);
  const [sqliInput, setSqliInput] = useState("' OR '1'='1");
  const [xssInput, setXssInput] = useState('<img src=x onerror=alert("audit")>');
  const [passTestInput, setPassTestInput] = useState('Marisel!Ultra2026');
  const [ctfSolved, setCtfSolved] = useState<string[]>([]);
  const [ctfInputs, setCtfInputs] = useState<Record<string, string>>({});
  const [ctfFeedback, setCtfFeedback] = useState<string | null>(null);
  const [phishSelection, setPhishSelection] = useState<Record<number, string>>({});

  // 6. 56-Tool Micro Matrix State
  const [microCat, setMicroCat] = useState<MicroCat>('All');
  const [microSearch, setMicroSearch] = useState('');
  const [activeMicro, setActiveMicro] = useState<MicroToolDef>(MICRO_TOOLS[0]);
  const [microInput, setMicroInput] = useState<string>(MICRO_TOOLS[0].defaultInput);
  const [microOutput, setMicroOutput] = useState<string>(() => MICRO_TOOLS[0].run(MICRO_TOOLS[0].defaultInput));

  const copyText = (txt: string, key: string) => {
    void navigator.clipboard.writeText(txt).then(() => {
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1600);
    });
  };

  // --- In-Web Temp Numbers & Live Inbox Loaders ---
  const openNumberInbox = async (entry: TempNumberEntry) => {
    setSelectedNumber(entry);
    setSmsInboxMode('public');
    setInboxLoading(true);
    setInboxError(null);
    try {
      const res = await apiFetch<{ messages: LiveInboxSms[] }>(
        `/api/temp-sms/inbox/${encodeURIComponent(entry.id)}`
      );
      setLiveInbox(res.messages || []);
    } catch (err) {
      setInboxError(err instanceof Error ? err.message : 'Unable to fetch live SMS inbox');
    } finally {
      setInboxLoading(false);
    }
  };

  const loadTempNumbers = async () => {
    setLoadingNumbers(true);
    setNumberError(null);
    try {
      const res = await apiFetch<{ numbers: TempNumberEntry[] }>('/api/temp-sms/numbers');
      const list = res.numbers || [];
      setTempNumbers(list);
      if (list.length > 0 && !selectedNumber) {
        void openNumberInbox(list[0]);
      }
    } catch (err) {
      setNumberError(err instanceof Error ? err.message : 'Unable to sync public numbers');
    } finally {
      setLoadingNumbers(false);
    }
  };

  const loadWebhookSms = async () => {
    try {
      const res = await apiFetch<{ messages: WebhookSmsEntry[] }>('/api/sms/messages');
      setSmsMessages(res.messages || []);
    } catch {
      // Ignore polling error
    }
  };

  const triggerWebhookTest = async () => {
    await apiFetch('/api/sms/webhook', {
      method: 'POST',
      body: JSON.stringify({
        to: testSmsTo,
        from: 'AuthGateway',
        body: testSmsBody,
        source: 'Dashboard Webhook Test',
      }),
    });
    await loadWebhookSms();
  };

  useEffect(() => {
    if (section === 'temp-sms') {
      if (tempNumbers.length === 0) void loadTempNumbers();
      void loadWebhookSms();
    } else if (section === 'wa-reactions') {
      void loadRecentMessages();
    }
  }, [section]);

  useEffect(() => {
    if (!autoPollInbox || section !== 'temp-sms' || !selectedNumber || smsInboxMode !== 'public') {
      return;
    }
    const id = setInterval(() => {
      void openNumberInbox(selectedNumber);
    }, 8000);
    return () => clearInterval(id);
  }, [autoPollInbox, section, selectedNumber, smsInboxMode]);

  // --- Temp Mail Loaders ---
  const createTempMailbox = async () => {
    setMailLoading(true);
    setMailError(null);
    setOpenedMail(null);
    try {
      const res = await apiFetch<{ address: string; token: string }>('/api/tempmail/create', {
        method: 'POST',
      });
      setMailAccount({ address: res.address, token: res.token });
      setMailInbox([]);
    } catch (err) {
      setMailError(err instanceof Error ? err.message : 'Failed to create temp email');
    } finally {
      setMailLoading(false);
    }
  };

  const pollTempMailbox = async () => {
    if (!mailAccount) return;
    setMailLoading(true);
    try {
      const res = await apiFetch<{ messages: TempMailMessage[] }>(
        `/api/tempmail/messages?token=${encodeURIComponent(mailAccount.token)}`
      );
      setMailInbox(res.messages || []);
    } catch (err) {
      setMailError(err instanceof Error ? err.message : 'Failed to poll inbox');
    } finally {
      setMailLoading(false);
    }
  };

  const openMailMessage = async (id: string) => {
    if (!mailAccount) return;
    try {
      const res = await apiFetch<{ subject: string; from: string; text: string }>(
        `/api/tempmail/message/${encodeURIComponent(id)}?token=${encodeURIComponent(mailAccount.token)}`
      );
      setOpenedMail(res);
    } catch {
      // Ignore
    }
  };

  const gmailAliases = useMemo(() => {
    const cleanEmail = gmailBase.trim();
    if (!cleanEmail.includes('@')) return [];
    const [rawLocal, domain] = cleanEmail.split('@');
    const core = rawLocal.split('+')[0].replace(/\./g, '');
    if (!core) return [];
    const safeDomain = domain.toLowerCase() === 'googlemail.com' ? 'gmail.com' : domain;
    const tag = gmailTag.trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'marisel';
    const out = new Set<string>([
      `${core}+${tag}@${safeDomain}`,
      `${core}+otp@${safeDomain}`,
      `${core}+news@${safeDomain}`,
      `${core}+apps@${safeDomain}`,
      `${core}@googlemail.com`,
    ]);
    for (let i = 1; i < Math.min(core.length, 9); i += 1) {
      out.add(`${core.slice(0, i)}.${core.slice(i)}@${safeDomain}`);
    }
    if (core.length >= 4) {
      out.add(`${core[0]}.${core[1]}.${core.slice(2)}@${safeDomain}`);
      out.add(`${core[0]}.${core[1]}.${core[2]}.${core.slice(3)}@${safeDomain}`);
    }
    return Array.from(out);
  }, [gmailBase, gmailTag]);

  // --- Web Audio Sequencer Engine ---
  const triggerSound = (ctx: BaseAudioContext, dest: AudioNode, track: number, step: number, time: number) => {
    if (track === 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
      gain.gain.setValueAtTime(0.85, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
      osc.connect(gain).connect(dest);
      osc.start(time);
      osc.stop(time + 0.24);
    } else if (track === 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, time);
      osc.frequency.exponentialRampToValueAtTime(95, time + 0.08);
      gain.gain.setValueAtTime(0.45, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
      osc.connect(gain).connect(dest);
      osc.start(time);
      osc.stop(time + 0.16);
    } else if (track === 2) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(6400, time);
      gain.gain.setValueAtTime(0.12, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
      osc.connect(gain).connect(dest);
      osc.start(time);
      osc.stop(time + 0.05);
    } else if (track === 3) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(950, time);
      osc.frequency.exponentialRampToValueAtTime(260, time + 0.09);
      gain.gain.setValueAtTime(0.24, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
      osc.connect(gain).connect(dest);
      osc.start(time);
      osc.stop(time + 0.13);
    } else if (track === 4) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(BASS_FREQS[step % BASS_FREQS.length], time);
      gain.gain.setValueAtTime(0.32, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
      osc.connect(gain).connect(dest);
      osc.start(time);
      osc.stop(time + 0.25);
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(LEAD_FREQS[step % LEAD_FREQS.length], time);
      gain.gain.setValueAtTime(0.25, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
      osc.connect(gain).connect(dest);
      osc.start(time);
      osc.stop(time + 0.24);
    }
  };

  useEffect(() => {
    if (!playingSeq) {
      setActiveStep(-1);
      return;
    }
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') void ctx.resume();

    let step = 0;
    const stepMs = (60 / bpm / 4) * 1000;
    const id = setInterval(() => {
      const current = step % 16;
      setActiveStep(current);
      const t = ctx.currentTime;
      for (let track = 0; track < 6; track += 1) {
        if (gridRef.current[track]?.[current]) {
          triggerSound(ctx, ctx.destination, track, current, t);
        }
      }
      step += 1;
    }, stepMs);
    return () => clearInterval(id);
  }, [playingSeq, bpm]);

  const exportBeatWav = async () => {
    setExportingWav(true);
    try {
      const sr = 44100;
      const stepSec = 60 / bpm / 4;
      const loops = 2;
      const totalSec = stepSec * 16 * loops + 0.5;
      const offCtx = new OfflineAudioContext(1, Math.ceil(sr * totalSec), sr);
      for (let loop = 0; loop < loops; loop += 1) {
        for (let s = 0; s < 16; s += 1) {
          const time = (loop * 16 + s) * stepSec;
          for (let tr = 0; tr < 6; tr += 1) {
            if (grid[tr][s]) triggerSound(offCtx, offCtx.destination, tr, s, time);
          }
        }
      }
      const rendered = await offCtx.startRendering();
      const wavBlob = encodeWavFromFloat32(rendered.getChannelData(0), sr);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `marisel-beat-${bpm}bpm.wav`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingWav(false);
    }
  };

  // --- WhatsApp Reactions ---
  const loadRecentMessages = async () => {
    try {
      const res = await apiFetch<{
        messages: RecentWhatsAppMsg[];
        autoReact: { enabled: boolean; emojis: string[]; keyword: string };
      }>('/api/bot/recent-messages');
      setRecentMessages(res.messages || []);
      if (res.autoReact) setAutoReact(res.autoReact);
    } catch {
      // Ignore
    }
  };

  const sendReaction = async (messageId: string, emoji: string) => {
    setReactBusyId(messageId);
    setReactNotice(null);
    try {
      await apiFetch('/api/bot/react', {
        method: 'POST',
        body: JSON.stringify({ messageId, emoji }),
      });
      setReactNotice(`Dispatched ${emoji} reaction to WhatsApp!`);
    } catch (err) {
      setReactNotice(err instanceof Error ? err.message : 'Reaction failed.');
    } finally {
      setReactBusyId(null);
    }
  };

  const sendAiSmartReact = async (message: RecentWhatsAppMsg) => {
    setReactBusyId(message.id);
    setReactNotice(null);
    try {
      const res = await apiFetch<{ emoji?: string }>('/api/bot/react-ai', {
        method: 'POST',
        body: JSON.stringify({ messageId: message.id, text: message.text }),
      });
      setReactNotice(`AI selected ${res.emoji || '🔥'} for "${message.text.slice(0, 40)}" and dispatched it.`);
    } catch (err) {
      setReactNotice(err instanceof Error ? err.message : 'AI reaction failed.');
    } finally {
      setReactBusyId(null);
    }
  };

  const runCyberUrlAudit = async () => {
    setAuditBusy(true);
    setAuditError(null);
    try {
      const res = await apiFetch<CyberAuditResult>('/api/cyber/audit-url', {
        method: 'POST',
        body: JSON.stringify({ url: auditUrlInput }),
      });
      setAuditResult(res);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Security audit failed.');
    } finally {
      setAuditBusy(false);
    }
  };

  const saveAutoReact = async (next: { enabled: boolean; emojis: string[]; keyword: string }) => {
    setAutoReact(next);
    try {
      await apiFetch('/api/bot/autoreact', {
        method: 'POST',
        body: JSON.stringify(next),
      });
      setReactNotice(next.enabled ? 'Auto-Reaction Engine active on incoming messages.' : 'Auto-Reaction paused.');
    } catch {
      // Ignore
    }
  };

  const filteredNumbers = useMemo(() => {
    const q = countryFilter.trim().toLowerCase();
    if (!q) return tempNumbers;
    return tempNumbers.filter(
      (n) => n.country.toLowerCase().includes(q) || n.number.includes(q)
    );
  }, [tempNumbers, countryFilter]);

  const filteredMicroTools = useMemo(() => {
    const q = microSearch.trim().toLowerCase();
    return MICRO_TOOLS.filter((t) => {
      if (microCat !== 'All' && t.category !== microCat) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.desc.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [microCat, microSearch]);

  const selectMicroTool = (tool: MicroToolDef) => {
    setActiveMicro(tool);
    setMicroInput(tool.defaultInput);
    setMicroOutput(tool.run(tool.defaultInput));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="spatial-surface rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" />
              <span>Ultra Multi-Module Console · 60 Live Tools Active</span>
            </p>
            <h1 className="text-xl md:text-2xl font-semibold text-white tracking-tight mt-1">
              Ultra Hub: Temp Numbers, Temp Mail, Beat Studio & Reaction Engine
            </h1>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Live virtual SMS directory & OTP webhook inbox, real disposable Mail.tm inboxes, Gmail alias matrix, Web Audio WAV beat creator, WhatsApp reaction dispatcher, and 56 instant tools.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
            <span className="px-3 py-1.5 rounded-lg bg-[#0A101B] border border-white/[0.08] text-emerald-300">
              {MICRO_TOOLS.length + 4} Total Modules
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-4 border-t border-white/[0.06]">
          {[
            { id: 'temp-sms', label: 'Temp Numbers & In-Web SMS', icon: Phone },
            { id: 'temp-mail', label: 'Temp Mail & Gmail Aliases', icon: Mail },
            { id: 'beat-studio', label: 'Music & Beat Creator (.WAV)', icon: Music },
            { id: 'wa-reactions', label: 'WhatsApp Reaction Giver', icon: Heart },
            { id: 'ethical-lab', label: 'Ethical Lab & Hacks', icon: ShieldCheck },
            { id: 'micro-suite', label: `56 Instant Web Tools`, icon: Layers },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id as HubSection)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 border transition cursor-pointer ${
                  active
                    ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#090F1A] border-white/[0.07] text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 1. IN-WEB LIVE TEMP NUMBERS & SMS INBOX */}
      {section === 'temp-sms' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 spatial-surface rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Phone className="w-4 h-4 text-emerald-400" />
                  Live Public Virtual Numbers (In-Web)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Select any number to read real incoming SMS & OTP codes directly inside this console.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingNumbers}
                onClick={() => void loadTempNumbers()}
                className="h-9 px-3 rounded-lg bg-[#0D1524] hover:bg-[#142035] border border-white/[0.08] text-xs font-medium text-emerald-300 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingNumbers ? 'animate-spin' : ''}`} />
                <span>Sync Directory</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={countryFilter}
                onChange={(e) => setCountryFilter(e.target.value)}
                placeholder="Filter by country or digits (Finland, Netherlands, UK, US, Sweden)..."
                className="w-full h-9 bg-[#070B12] border border-white/[0.08] rounded-lg pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {numberError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
                {numberError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[470px] overflow-y-auto pr-1">
              {filteredNumbers.map((num) => {
                const isSelected = selectedNumber?.id === num.id;
                return (
                  <div
                    key={num.id}
                    className={`p-3 rounded-xl border transition flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-emerald-600/15 border-emerald-500/45'
                        : 'bg-[#090F1A] border-white/[0.07]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white font-mono tabular-nums truncate">
                        {num.number}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {num.country} · <span className="text-emerald-400">{num.lastActivity}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyText(num.number, num.id)}
                        className="h-8 px-2 rounded-lg bg-[#121C2D] hover:bg-[#192740] text-[11px] text-slate-200 cursor-pointer flex items-center gap-1"
                        title="Copy number"
                      >
                        {copiedId === num.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void openNumberInbox(num)}
                        className="h-8 px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-[11px] text-emerald-300 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Inbox className="w-3 h-3" />
                        <span>Open Inbox</span>
                      </button>
                    </div>
                  </div>
                );
              })}
              {!loadingNumbers && filteredNumbers.length === 0 && (
                <p className="text-xs text-slate-500 py-8 text-center col-span-2">
                  No matching numbers loaded. Click Sync Directory to refresh live numbers.
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 spatial-surface rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSmsInboxMode('public')}
                  className={`h-8 px-3 rounded-lg text-xs font-medium cursor-pointer border ${
                    smsInboxMode === 'public'
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#090F1A] border-white/[0.07] text-slate-400'
                  }`}
                >
                  Live Public Inbox
                </button>
                <button
                  type="button"
                  onClick={() => setSmsInboxMode('webhook')}
                  className={`h-8 px-3 rounded-lg text-xs font-medium cursor-pointer border ${
                    smsInboxMode === 'webhook'
                      ? 'bg-sky-600/20 border-sky-500/40 text-sky-300'
                      : 'bg-[#090F1A] border-white/[0.07] text-slate-400'
                  }`}
                >
                  Private Webhook Gateway ({smsMessages.length})
                </button>
              </div>

              {smsInboxMode === 'public' && selectedNumber && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoPollInbox((p) => !p)}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                      autoPollInbox
                        ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#0D1524] border-white/[0.08] text-slate-400'
                    }`}
                  >
                    {autoPollInbox ? 'Auto-Poll 8s: ON' : 'Auto-Poll: OFF'}
                  </button>
                  <button
                    type="button"
                    disabled={inboxLoading}
                    onClick={() => void openNumberInbox(selectedNumber)}
                    className="h-8 px-3 rounded-lg bg-[#0D1524] hover:bg-[#142035] border border-white/[0.08] text-xs text-sky-300 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${inboxLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>
              )}
            </div>

            {smsInboxMode === 'public' ? (
              <div className="space-y-3">
                {selectedNumber ? (
                  <div className="p-3 rounded-xl bg-[#070B12] border border-emerald-500/30 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-slate-400">Active In-Web SMS Reader ({selectedNumber.country})</p>
                      <p className="text-sm font-mono text-emerald-300">{selectedNumber.number}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(selectedNumber.number, 'sel-num')}
                      className="h-8 px-3 rounded-lg bg-[#121C2D] text-xs text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedId === 'sel-num' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>Copy Number</span>
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">Select a virtual number on the left to read its live SMS messages.</p>
                )}

                {inboxError && (
                  <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
                    {inboxError}
                  </div>
                )}

                <div className="space-y-2.5 max-h-[395px] overflow-y-auto pr-1">
                  {liveInbox.map((msg) => (
                    <div
                      key={msg.id}
                      className="p-3.5 rounded-xl bg-[#090F1A] border border-white/[0.07] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-sky-300 font-semibold">{msg.from}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-500">
                            {new Date(msg.receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          {msg.otp && (
                            <button
                              type="button"
                              onClick={() => copyText(msg.otp!, msg.id)}
                              className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 cursor-pointer"
                            >
                              OTP: {msg.otp} {copiedId === msg.id ? '✓' : ''}
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed">{msg.body}</p>
                    </div>
                  ))}
                  {!inboxLoading && selectedNumber && liveInbox.length === 0 && (
                    <p className="text-xs text-slate-500 py-10 text-center">
                      No recent messages parsed for this number yet. Click Refresh or pick another active number.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-slate-400">
                    Forward private Android/Twilio SMS to <code className="text-emerald-300 font-mono">POST /api/sms/webhook</code>.
                  </p>
                  <button
                    type="button"
                    onClick={() => void apiFetch('/api/sms/messages', { method: 'DELETE' }).then(() => setSmsMessages([]))}
                    className="p-2 rounded-lg bg-[#0D1524] hover:bg-red-500/15 text-slate-400 hover:text-red-300 cursor-pointer"
                    title="Clear webhook inbox"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-[#070B12] border border-white/[0.06] space-y-2">
                  <p className="text-[11px] font-mono text-slate-400">Test Webhook Payload</p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={testSmsTo}
                      onChange={(e) => setTestSmsTo(e.target.value)}
                      className="w-36 h-8 bg-[#0D1524] border border-white/[0.08] rounded-lg px-2.5 text-[11px] font-mono text-white"
                    />
                    <input
                      type="text"
                      value={testSmsBody}
                      onChange={(e) => setTestSmsBody(e.target.value)}
                      className="flex-1 h-8 bg-[#0D1524] border border-white/[0.08] rounded-lg px-2.5 text-[11px] text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void triggerWebhookTest()}
                      className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer shrink-0"
                    >
                      Send
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                  {smsMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="p-3 rounded-xl bg-[#090F1A] border border-white/[0.07] space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="text-sky-300">{msg.from} → {msg.to}</span>
                        {msg.otp && (
                          <button
                            type="button"
                            onClick={() => copyText(msg.otp!, msg.id)}
                            className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 cursor-pointer"
                          >
                            OTP: {msg.otp} {copiedId === msg.id ? '✓' : ''}
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-200">{msg.body}</p>
                    </div>
                  ))}
                  {smsMessages.length === 0 && (
                    <p className="text-xs text-slate-500 py-8 text-center">
                      Waiting for incoming SMS webhook payloads...
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. TEMP MAIL & GMAIL ALIAS MATRIX */}
      {section === 'temp-mail' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 spatial-surface rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Inbox className="w-4 h-4 text-emerald-400" />
                  Live Disposable Temp Inbox (Mail.tm)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Creates a genuine external email address capable of receiving real verification links & codes.
                </p>
              </div>
              <button
                type="button"
                disabled={mailLoading}
                onClick={() => void createTempMailbox()}
                className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Temp Email</span>
              </button>
            </div>

            {mailError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
                {mailError}
              </div>
            )}

            {mailAccount ? (
              <div className="p-3.5 rounded-xl bg-[#070B12] border border-emerald-500/30 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Active Temporary Address</p>
                  <p className="text-sm font-mono text-emerald-300 truncate">{mailAccount.address}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyText(mailAccount.address, 'tm-addr')}
                    className="h-8 px-3 rounded-lg bg-[#121C2D] text-xs text-white cursor-pointer flex items-center gap-1"
                  >
                    {copiedId === 'tm-addr' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>Copy</span>
                  </button>
                  <button
                    type="button"
                    disabled={mailLoading}
                    onClick={() => void pollTempMailbox()}
                    className="h-8 px-3 rounded-lg bg-sky-500/20 border border-sky-500/30 text-xs text-sky-300 cursor-pointer flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${mailLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh Inbox</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-[#070B12] border border-white/[0.06] text-center text-xs text-slate-400">
                Click <strong className="text-white">New Temp Email</strong> to provision a live Mail.tm inbox.
              </div>
            )}

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {mailInbox.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void openMailMessage(m.id)}
                  className="w-full text-left p-3 rounded-xl bg-[#090F1A] hover:bg-[#101A2C] border border-white/[0.07] cursor-pointer space-y-1"
                >
                  <div className="flex justify-between text-[11px] font-mono text-slate-400">
                    <span>{m.from}</span>
                    <span>{new Date(m.createdAt).toLocaleTimeString()}</span>
                  </div>
                  <p className="text-xs font-semibold text-white">{m.subject}</p>
                  <p className="text-[11px] text-slate-400 line-clamp-1">{m.intro}</p>
                </button>
              ))}
            </div>

            {openedMail && (
              <div className="p-4 rounded-xl bg-[#070B12] border border-white/[0.08] space-y-2">
                <p className="text-xs font-semibold text-white">{openedMail.subject}</p>
                <p className="text-[11px] font-mono text-slate-400">From: {openedMail.from}</p>
                <pre className="text-xs text-slate-200 whitespace-pre-wrap font-sans max-h-40 overflow-y-auto">
                  {openedMail.text || '(Empty body)'}
                </pre>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 spatial-surface rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Mail className="w-4 h-4 text-sky-400" />
                Real Gmail Dot & Sub-Address Matrix Generator
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Every generated dot-placement and +tag alias routes directly into your real Gmail inbox.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="email"
                value={gmailBase}
                onChange={(e) => setGmailBase(e.target.value)}
                placeholder="yourname@gmail.com"
                className="sm:col-span-2 h-10 bg-[#070B12] border border-white/[0.08] rounded-lg px-3 text-xs font-mono text-white"
              />
              <input
                type="text"
                value={gmailTag}
                onChange={(e) => setGmailTag(e.target.value)}
                placeholder="+tag"
                className="h-10 bg-[#070B12] border border-white/[0.08] rounded-lg px-3 text-xs font-mono text-white"
              />
            </div>

            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {gmailAliases.map((alias) => (
                <div
                  key={alias}
                  className="px-3.5 py-2.5 rounded-xl bg-[#090F1A] border border-white/[0.07] flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-mono text-emerald-300 truncate">{alias}</span>
                  <button
                    type="button"
                    onClick={() => copyText(alias, alias)}
                    className="h-7 px-2.5 rounded-lg bg-[#121C2D] hover:bg-[#192740] text-[11px] text-slate-200 cursor-pointer flex items-center gap-1 shrink-0"
                  >
                    {copiedId === alias ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>Copy</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. WEB AUDIO MUSIC & BEAT CREATOR */}
      {section === 'beat-studio' && (
        <section className="spatial-surface rounded-2xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-emerald-400" />
                In-Web Polyphonic Synthesizer & 16-Step Beat Creator
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Compose original beats & synth melodies in real time and export a studio-grade .WAV file.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['afrobeats', 'trap', 'synthwave', 'lofi'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setGrid(buildPresetGrid(p))}
                  className="h-9 px-3 rounded-lg bg-[#0D1524] hover:bg-[#152238] border border-white/[0.08] text-xs font-medium text-slate-200 capitalize cursor-pointer"
                >
                  {p}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  setGrid(
                    Array.from({ length: 6 }, () =>
                      Array.from({ length: 16 }, () => Math.random() > 0.72)
                    )
                  )
                }
                className="h-9 px-3 rounded-lg bg-[#0D1524] hover:bg-[#152238] border border-white/[0.08] text-xs font-medium text-sky-300 flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Randomize</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 p-3.5 rounded-xl bg-[#070B12] border border-white/[0.06]">
            <button
              type="button"
              onClick={() => setPlayingSeq((p) => !p)}
              className={`h-10 px-5 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                playingSeq
                  ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              {playingSeq ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{playingSeq ? 'Stop Loop' : 'Play Pattern'}</span>
            </button>

            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-400">Tempo</span>
              <input
                type="range"
                min={70}
                max={165}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="w-32 accent-emerald-500 cursor-pointer"
              />
              <span className="text-xs font-mono tabular-nums text-emerald-300 w-16">{bpm} BPM</span>
            </div>

            <button
              type="button"
              disabled={exportingWav}
              onClick={() => void exportBeatWav()}
              className="ml-auto h-10 px-4 rounded-lg bg-sky-600/25 hover:bg-sky-600/35 border border-sky-500/40 text-xs font-medium text-sky-200 flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportingWav ? 'Rendering .WAV...' : 'Export .WAV Master'}</span>
            </button>
          </div>

          <div className="space-y-2 overflow-x-auto pb-1">
            {TRACK_LABELS.map((label, rIdx) => (
              <div key={label} className="flex items-center gap-2 min-w-[640px]">
                <span className="w-24 text-xs font-mono text-slate-300 shrink-0">{label}</span>
                <div className="flex-1 grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1.5">
                  {grid[rIdx].map((on, cIdx) => (
                    <button
                      key={cIdx}
                      type="button"
                      onClick={() =>
                        setGrid((prev) =>
                          prev.map((row, ri) =>
                            ri === rIdx ? row.map((v, ci) => (ci === cIdx ? !v : v)) : row
                          )
                        )
                      }
                      className={`h-8 rounded-md border transition cursor-pointer ${
                        activeStep === cIdx
                          ? on
                            ? 'bg-sky-400 border-sky-200'
                            : 'bg-white/15 border-white/30'
                          : on
                            ? 'bg-emerald-500/80 border-emerald-400'
                            : cIdx % 4 === 0
                              ? 'bg-[#0F1726] border-white/[0.1]'
                              : 'bg-[#080C14] border-white/[0.05]'
                      }`}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. WHATSAPP REACTION GIVER & AUTO-REACTOR */}
      {section === 'wa-reactions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 spatial-surface rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Heart className="w-4 h-4 text-emerald-400" />
              Auto-Reaction Engine (Live Baileys)
            </h2>
            <p className="text-xs text-slate-400">
              Automatically react to incoming WhatsApp messages with rotating emojis via your linked socket.
            </p>

            <div className="p-3.5 rounded-xl bg-[#070B12] border border-white/[0.07] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-white">Auto-React Status</span>
                <button
                  type="button"
                  onClick={() => void saveAutoReact({ ...autoReact, enabled: !autoReact.enabled })}
                  className={`h-8 px-3 rounded-lg text-xs font-medium cursor-pointer border ${
                    autoReact.enabled
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#121C2D] border-white/[0.08] text-slate-400'
                  }`}
                >
                  {autoReact.enabled ? 'Active' : 'Off'}
                </button>
              </div>

              <div>
                <label className="text-[11px] text-slate-400 block mb-1">
                  Emoji Rotation Pool (space separated)
                </label>
                <input
                  type="text"
                  value={autoReact.emojis.join(' ')}
                  onChange={(e) =>
                    setAutoReact({
                      ...autoReact,
                      emojis: e.target.value.split(/\s+/).filter(Boolean),
                    })
                  }
                  className="w-full h-9 bg-[#0D1524] border border-white/[0.08] rounded-lg px-3 text-sm text-white"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-400 block mb-1">
                  Optional Keyword Filter (blank = react to all incoming)
                </label>
                <input
                  type="text"
                  value={autoReact.keyword}
                  onChange={(e) => setAutoReact({ ...autoReact, keyword: e.target.value })}
                  placeholder="e.g. fire, hello, marisel"
                  className="w-full h-9 bg-[#0D1524] border border-white/[0.08] rounded-lg px-3 text-xs text-white"
                />
              </div>

              <button
                type="button"
                onClick={() => void saveAutoReact(autoReact)}
                className="w-full h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer"
              >
                Save Auto-Reaction Rules
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-[11px] text-slate-400 block">Quick Custom Reaction Emoji</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customEmoji}
                  onChange={(e) => setCustomEmoji(e.target.value)}
                  className="w-20 h-9 bg-[#070B12] border border-white/[0.08] rounded-lg px-3 text-center text-base"
                />
                {['🔥', '⚡', '❤️', '😂', '🚀', '💯'].map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setCustomEmoji(em)}
                    className="h-9 w-9 rounded-lg bg-[#0D1524] hover:bg-[#162238] border border-white/[0.08] text-base cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200 leading-relaxed">
              <strong>Protocol Truth:</strong> WhatsApp allows <strong>1 active reaction per linked account per message</strong> (sending another replaces it). Use <strong>AI Smart React</strong> to pick the strongest contextual emoji automatically or enable Auto-React for incoming chats.
            </div>

            {reactNotice && (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
                {reactNotice}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 spatial-surface rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Recent Live WhatsApp Messages</h3>
              <button
                type="button"
                onClick={() => void loadRecentMessages()}
                className="h-8 px-3 rounded-lg bg-[#0D1524] border border-white/[0.08] text-xs text-slate-300 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Feed</span>
              </button>
            </div>

            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {recentMessages.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-xl bg-[#090F1A] border border-white/[0.07] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">
                      {m.pushName} <span className="text-[11px] font-mono text-slate-500">({m.senderPhone})</span>
                    </p>
                    <p className="text-xs text-slate-300 truncate mt-0.5">{m.text}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={reactBusyId === m.id}
                      onClick={() => void sendAiSmartReact(m)}
                      className="h-8 px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-[11px] font-medium text-emerald-300 flex items-center gap-1 cursor-pointer"
                      title="Pick optimal emoji with AI and react"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>AI React</span>
                    </button>
                    {['🔥', '❤️', '😂', customEmoji].slice(0, 4).map((em, i) => (
                      <button
                        key={`${m.id}-${i}`}
                        type="button"
                        disabled={reactBusyId === m.id}
                        onClick={() => void sendReaction(m.id, em)}
                        className="h-8 w-8 rounded-lg bg-[#121C2D] hover:bg-emerald-600/30 border border-white/[0.07] text-sm cursor-pointer"
                        title={`React ${em}`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {recentMessages.length === 0 && (
                <p className="text-xs text-slate-500 py-10 text-center">
                  No cached messages yet. Link WhatsApp and receive/send any message to react from the dashboard.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. ETHICAL HACKING LAB & POWER-USER DEV HACKS */}
      {section === 'ethical-lab' && (
        <div className="space-y-6">
          <div className="p-4 rounded-2xl bg-sky-500/10 border border-sky-500/25 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-sky-200">
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
              <span>
                <strong>Authorized Ethical Security & Defensive Lab:</strong> Real HTTP header auditing, AppSec SQLi/XSS sandbox analysis, keyspace math, and pro workflow hacks. Destructive malware/virus generation is disabled.
              </span>
            </div>
            <span className="text-[11px] font-mono text-emerald-300">WhatsApp Cmds: .cyber .scan .sqlilab .xsslab .urlunmask</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Live Website Header & Redirect Posture Audit */}
            <div className="lg:col-span-6 spatial-surface rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-400" />
                  Live Website Header, Redirect & DNS Security Audit
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Inspect any authorized public domain for security headers, redirect hops, SPF & DMARC records.
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={auditUrlInput}
                  onChange={(e) => setAuditUrlInput(e.target.value)}
                  placeholder="https://yourdomain.com"
                  className="flex-1 h-10 bg-[#070B12] border border-white/[0.08] rounded-lg px-3 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  disabled={auditBusy}
                  onClick={() => void runCyberUrlAudit()}
                  className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
                >
                  {auditBusy ? 'Auditing...' : 'Run Audit'}
                </button>
              </div>

              {auditError && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
                  {auditError}
                </div>
              )}

              {auditResult && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-[#070B12] border border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-white truncate">{auditResult.hostname}</span>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className={auditResult.https ? 'text-emerald-300' : 'text-amber-300'}>
                        {auditResult.https ? 'HTTPS OK' : 'HTTP ONLY'}
                      </span>
                      <span className="text-sky-300">
                        Headers {auditResult.score}/{auditResult.maxScore}
                      </span>
                      <span className={auditResult.dns.spfPresent ? 'text-emerald-300' : 'text-slate-400'}>
                        SPF:{auditResult.dns.spfPresent ? 'YES' : 'NO'}
                      </span>
                      <span className={auditResult.dns.dmarcPresent ? 'text-emerald-300' : 'text-slate-400'}>
                        DMARC:{auditResult.dns.dmarcPresent ? 'YES' : 'NO'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {auditResult.headerAudit.map((h) => (
                      <div
                        key={h.name}
                        className={`p-2.5 rounded-xl border text-[11px] font-mono ${
                          h.present
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : 'bg-[#090F1A] border-white/[0.07] text-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="truncate">{h.name}</span>
                          <span>{h.present ? 'PASS' : 'MISSING'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Interactive SQLi & XSS Local Sandbox */}
            <div className="lg:col-span-6 spatial-surface rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-sky-400" />
                  Interactive SQLi & XSS Defense Sandbox (Local In-Memory)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Test how untrusted payloads break string concatenation vs safe parameterized & escaped code.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-mono text-slate-400 block">1. SQL Injection Test Input</label>
                <input
                  type="text"
                  value={sqliInput}
                  onChange={(e) => setSqliInput(e.target.value)}
                  className="w-full h-9 bg-[#070B12] border border-white/[0.08] rounded-lg px-3 text-xs font-mono text-white"
                />
                <div className="p-3 rounded-xl bg-[#070B12] border border-white/[0.07] text-[11px] font-mono space-y-1.5">
                  <p className="text-red-300 break-all">
                    ❌ Vulnerable: SELECT * FROM users WHERE email = '{sqliInput}'
                  </p>
                  <p className="text-emerald-300 break-all">
                    ✅ Safe Bind: db.query("SELECT * FROM users WHERE email = $1", [{JSON.stringify(sqliInput)}])
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-mono text-slate-400 block">2. DOM XSS Sanitizer Inspector</label>
                <input
                  type="text"
                  value={xssInput}
                  onChange={(e) => setXssInput(e.target.value)}
                  className="w-full h-9 bg-[#070B12] border border-white/[0.08] rounded-lg px-3 text-xs font-mono text-white"
                />
                <div className="p-3 rounded-xl bg-[#070B12] border border-white/[0.07] text-[11px] font-mono space-y-1.5">
                  <p className="text-amber-300">
                    Vector Check:{' '}
                    {/<\s*script|\bon[a-z]+\s*=|javascript:/i.test(xssInput)
                      ? 'Active Script/Handler Detected (Blocked by JSX/Escaping)'
                      : 'No executable HTML vector spotted'}
                  </p>
                  <p className="text-emerald-300 break-all">
                    ✅ Escaped HTML:{' '}
                    {xssInput
                      .replace(/&/g, '&amp;')
                      .replace(/</g, '&lt;')
                      .replace(/>/g, '&gt;')
                      .replace(/"/g, '&quot;')}
                  </p>
                </div>
              </div>
            </div>

            {/* Password Entropy Calculator & Pro Power-User Hacks */}
            <div className="lg:col-span-5 spatial-surface rounded-2xl p-5 space-y-4">
              <h3 className="text-base font-semibold text-white">Password Keyspace & Entropy Auditor</h3>
              <input
                type="text"
                value={passTestInput}
                onChange={(e) => setPassTestInput(e.target.value)}
                placeholder="Enter test passphrase..."
                className="w-full h-9 bg-[#070B12] border border-white/[0.08] rounded-lg px-3 text-xs font-mono text-white"
              />
              {(() => {
                const pw = passTestInput;
                let pool = 0;
                if (/[a-z]/.test(pw)) pool += 26;
                if (/[A-Z]/.test(pw)) pool += 26;
                if (/\d/.test(pw)) pool += 10;
                if (/[^a-zA-Z0-9]/.test(pw)) pool += 32;
                const bits = pw.length && pool ? pw.length * Math.log2(pool) : 0;
                const combos = Math.pow(2, Math.min(bits, 80));
                const argonSec = combos / 5000;
                const fmtTime =
                  bits >= 75
                    ? 'Centuries+ (Argon2id/GPU resistant)'
                    : argonSec > 86400 * 365
                      ? `${(argonSec / (86400 * 365)).toFixed(1)} years (offline bcrypt/Argon2)`
                      : argonSec > 3600
                        ? `${(argonSec / 3600).toFixed(1)} hours`
                        : `${argonSec.toFixed(2)} seconds`;
                return (
                  <div className="p-3.5 rounded-xl bg-[#070B12] border border-white/[0.07] text-xs font-mono space-y-1">
                    <p className="text-slate-300">Charset Pool: {pool} chars · Length: {pw.length}</p>
                    <p className="text-emerald-300">Keyspace Entropy: {bits.toFixed(1)} bits</p>
                    <p className="text-sky-300">Estimated Crack Resistance: {fmtTime}</p>
                  </div>
                );
              })()}
            </div>

            <div className="lg:col-span-7 spatial-surface rounded-2xl p-5 space-y-3">
              <h3 className="text-base font-semibold text-white">Pro Terminal, DevTools & Browser Hacks</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {[
                  {
                    title: 'Edit Any Live Webpage Text',
                    cmd: 'document.designMode = "on"',
                    desc: 'Run in DevTools Console to prototype UI copy changes live on any page.',
                  },
                  {
                    title: 'Instant Python LAN File Server',
                    cmd: 'python3 -m http.server 8080',
                    desc: 'Serve any local folder over your private Wi-Fi network in one command.',
                  },
                  {
                    title: 'Strip Tracking & Check Final Redirect',
                    cmd: 'curl -sIL -o /dev/null -w "%{url_effective}\\n" <url>',
                    desc: 'Reveal hidden redirect destinations without loading scripts in a browser.',
                  },
                  {
                    title: 'Verify File Checksum Authenticity',
                    cmd: 'sha256sum installer.iso',
                    desc: 'Verify downloaded software matches the publisher cryptographic digest.',
                  },
                ].map((hack) => (
                  <div key={hack.title} className="p-3 rounded-xl bg-[#090F1A] border border-white/[0.07] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">{hack.title}</span>
                      <button
                        type="button"
                        onClick={() => copyText(hack.cmd, hack.title)}
                        className="px-2 py-0.5 rounded bg-[#121C2D] text-[10px] font-mono text-emerald-300 cursor-pointer"
                      >
                        {copiedId === hack.title ? 'Copied ✓' : 'Copy'}
                      </button>
                    </div>
                    <code className="block text-[11px] font-mono text-sky-300 truncate">{hack.cmd}</code>
                    <p className="text-[11px] text-slate-400">{hack.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Interactive CTF Challenges & Phishing Awareness Simulator */}
            <div className="lg:col-span-6 spatial-surface rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-white">Ethical CTF Challenges</h3>
                <span className="text-xs font-mono text-emerald-400">
                  Solved {ctfSolved.length} / 3
                </span>
              </div>
              <div className="space-y-3 text-xs">
                {[
                  {
                    id: 'ctf-b64',
                    title: 'Challenge 1 · Base64 Token Extraction',
                    clue: 'Decode artifact: TUFSSVNFTE1Y',
                    flag: 'MARISELMX',
                  },
                  {
                    id: 'ctf-hex',
                    title: 'Challenge 2 · Hex Packet ASCII Decode',
                    clue: 'Convert hex bytes to ASCII: 55 4c 54 52 41',
                    flag: 'ULTRA',
                  },
                  {
                    id: 'ctf-port',
                    title: 'Challenge 3 · Standard HTTPS TCP Port',
                    clue: 'Identify the IANA default TLS/HTTPS port number:',
                    flag: '443',
                  },
                ].map((c) => {
                  const solved = ctfSolved.includes(c.id);
                  return (
                    <div key={c.id} className="p-3 rounded-xl bg-[#070B12] border border-white/[0.07] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">{c.title}</span>
                        {solved && <span className="text-emerald-400 font-mono">SOLVED ✓</span>}
                      </div>
                      <p className="font-mono text-[11px] text-sky-300">{c.clue}</p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={ctfInputs[c.id] || ''}
                          onChange={(e) => setCtfInputs((prev) => ({ ...prev, [c.id]: e.target.value }))}
                          placeholder="Enter decoded flag..."
                          className="flex-1 h-8 bg-[#0B111C] border border-white/[0.08] rounded-lg px-2.5 text-xs font-mono text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const guess = (ctfInputs[c.id] || '').trim().toUpperCase();
                            if (guess === c.flag) {
                              setCtfSolved((prev) => (prev.includes(c.id) ? prev : [...prev, c.id]));
                              setCtfFeedback(`Verified flag for ${c.title}!`);
                            } else {
                              setCtfFeedback(`Incorrect flag for ${c.title}. Inspect the encoding clue carefully.`);
                            }
                          }}
                          className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
                        >
                          Verify
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {ctfFeedback && <p className="text-xs font-mono text-emerald-300">{ctfFeedback}</p>}
            </div>

            <div className="lg:col-span-6 spatial-surface rounded-2xl p-5 space-y-4">
              <h3 className="text-base font-semibold text-white">Phishing Awareness Inspector</h3>
              <p className="text-xs text-slate-400">
                Evaluate each sample email domain or link before clicking to train social-engineering detection.
              </p>
              <div className="space-y-3 text-xs">
                {[
                  {
                    sample: 'https://paypa1-secure-verify.example-login.com/auth',
                    verdict: 'phish',
                    reason: 'Lookalike typo "paypa1" with unrelated root domain "example-login.com".',
                  },
                  {
                    sample: 'https://accounts.google.com/ServiceLogin',
                    verdict: 'legit',
                    reason: 'Authentic HTTPS domain owned directly by google.com.',
                  },
                  {
                    sample: 'http://xn--microsft-43a.com/reset-password',
                    verdict: 'phish',
                    reason: 'Unencrypted HTTP + IDN Punycode homograph domain spoofing Microsoft.',
                  },
                ].map((item, idx) => {
                  const picked = phishSelection[idx];
                  const correct = picked === item.verdict;
                  return (
                    <div key={item.sample} className="p-3 rounded-xl bg-[#070B12] border border-white/[0.07] space-y-2">
                      <code className="block font-mono text-[11px] text-amber-200 break-all">{item.sample}</code>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPhishSelection((p) => ({ ...p, [idx]: 'legit' }))}
                          className={`px-2.5 py-1 rounded border cursor-pointer ${
                            picked === 'legit'
                              ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                              : 'bg-[#121C2D] border-white/[0.07] text-slate-300'
                          }`}
                        >
                          Legitimate
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhishSelection((p) => ({ ...p, [idx]: 'phish' }))}
                          className={`px-2.5 py-1 rounded border cursor-pointer ${
                            picked === 'phish'
                              ? 'bg-rose-600/20 border-rose-500/40 text-rose-300'
                              : 'bg-[#121C2D] border-white/[0.07] text-slate-300'
                          }`}
                        >
                          Phishing / Spoof
                        </button>
                      </div>
                      {picked && (
                        <p className={`text-[11px] ${correct ? 'text-emerald-300' : 'text-rose-300'}`}>
                          {correct ? 'Correct: ' : 'Watch out: '}
                          {item.reason}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. 56-TOOL INSTANT WEB UTILITIES MATRIX */}
      {section === 'micro-suite' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 spatial-surface rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white">
                56 Instant Utility Modules ({filteredMicroTools.length})
              </h2>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={microSearch}
                  onChange={(e) => setMicroSearch(e.target.value)}
                  placeholder="Search 56 tools..."
                  className="w-full h-8 bg-[#070B12] border border-white/[0.08] rounded-lg pl-8 pr-2.5 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['All', 'Generators', 'Text & Unicode', 'Dev & Data', 'Finance & Math', 'Design & RNG'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setMicroCat(c)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                    microCat === c
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#090F1A] border-white/[0.07] text-slate-400 hover:text-white'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[500px] overflow-y-auto pr-1">
              {filteredMicroTools.map((tool) => {
                const selected = activeMicro.id === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => selectMicroTool(tool)}
                    className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                      selected
                        ? 'bg-emerald-600/15 border-emerald-500/45 text-white'
                        : 'bg-[#090F1A] border-white/[0.06] text-slate-300 hover:border-white/[0.15]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">{tool.name}</span>
                      <span className="text-[10px] font-mono text-emerald-400 shrink-0">
                        {tool.category.split(' ')[0]}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">{tool.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 spatial-surface rounded-2xl p-5 space-y-4 lg:sticky lg:top-20">
            <div>
              <span className="text-[11px] font-mono text-emerald-400">{activeMicro.category}</span>
              <h3 className="text-base font-semibold text-white mt-0.5">{activeMicro.name}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{activeMicro.desc}</p>
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Input ({activeMicro.placeholder})</label>
              <textarea
                rows={4}
                value={microInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setMicroInput(val);
                  setMicroOutput(activeMicro.run(val));
                }}
                className="w-full bg-[#070B12] border border-white/[0.08] rounded-xl p-3 text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMicroOutput(activeMicro.run(microInput))}
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Run Module</span>
              </button>
              <button
                type="button"
                onClick={() => copyText(microOutput, 'micro-out')}
                className="h-9 px-3.5 rounded-lg bg-[#0D1524] border border-white/[0.08] text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                {copiedId === 'micro-out' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy Result</span>
              </button>
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Live Output</label>
              <pre className="w-full min-h-[160px] max-h-72 overflow-y-auto bg-[#070B12] border border-white/[0.08] rounded-xl p-3.5 text-xs font-mono text-emerald-300 whitespace-pre-wrap break-words">
                {microOutput}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

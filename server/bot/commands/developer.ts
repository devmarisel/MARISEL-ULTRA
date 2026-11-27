import crypto from 'crypto';
import dns from 'dns/promises';
import QRCode from 'qrcode';
import zlib from 'zlib';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

function getTextInput(ctx: CommandContext): string {
  const quoted =
    ctx.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation ||
    ctx.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage
      ?.text ||
    '';
  return (ctx.rawArgs || quoted).trim();
}

const MORSE_MAP: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.',
  H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.',
  O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-',
  V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
  '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  ' ': '/',
};
const MORSE_REVERSE = Object.fromEntries(
  Object.entries(MORSE_MAP).map(([k, v]) => [v, k])
);

function rot13(str: string): string {
  return str.replace(/[a-zA-Z]/g, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function rot47(str: string): string {
  return str.replace(/[\x21-\x7e]/g, (c) =>
    String.fromCharCode(33 + ((c.charCodeAt(0) - 33 + 47) % 94))
  );
}

function caesarShift(str: string, shift: number): string {
  const s = ((shift % 26) + 26) % 26;
  return str.replace(/[a-zA-Z]/g, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + s) % 26) + base);
  });
}

function luhnCheck(digits: string): boolean {
  const clean = digits.replace(/\D/g, '');
  if (clean.length < 12) return false;
  let sum = 0;
  let dbl = false;
  for (let i = clean.length - 1; i >= 0; i -= 1) {
    let n = Number(clean[i]);
    if (dbl) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

function ipToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    const v = Number(p);
    if (!Number.isInteger(v) || v < 0 || v > 255) return null;
    num = (num << 8) | v;
  }
  return num >>> 0;
}

function intToIp(n: number): string {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

export function registerDeveloperCommands(): void {
  const reg = (
    name: string,
    description: string,
    usage: string,
    fn: (ctx: CommandContext) => Promise<void> | void
  ) => {
    commandRegistry.register({
      name,
      category: 'Developer',
      description,
      usage,
      ownerOnly: false,
      cooldownSec: 1,
      execute: async (ctx) => {
        await fn(ctx);
      },
    });
  };

  // Real QR Code PNG Generator
  reg('qr', 'Generate a scannable QR code image for any text or URL', 'qr <text or url>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) {
      await ctx.reply(`Usage: \`${ctx.prefix}qr https://example.com\``);
      return;
    }
    const pngBuffer = await QRCode.toBuffer(input, { width: 512, margin: 2 });
    await ctx.sendToChat(
      ctx.chatJid,
      { image: pngBuffer, caption: `QR Code for:\n${input.slice(0, 200)}` },
      ctx.msg
    );
  });

  reg('qrascii', 'Render a compact UTF-8 text QR code', 'qrascii <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) {
      await ctx.reply(`Usage: \`${ctx.prefix}qrascii hello\``);
      return;
    }
    const ascii = await QRCode.toString(input, { type: 'utf8' });
    await ctx.reply(`\`\`\`\n${ascii}\n\`\`\``);
  });

  // Cryptographic Hashing & Generators
  for (const algo of ['md5', 'sha1', 'sha224', 'sha256', 'sha384', 'sha512', 'sha3-256', 'sha3-512', 'blake2b512', 'blake2s256'] as const) {
    reg(algo.replace(/[^a-z0-9]/gi, ''), `Compute ${algo.toUpperCase()} cryptographic digest`, `${algo.replace(/[^a-z0-9]/gi, '')} <text>`, async (ctx) => {
      const input = getTextInput(ctx);
      if (!input) {
        await ctx.reply(`Usage: \`${ctx.prefix}${ctx.commandName} hello\``);
        return;
      }
      const digest = crypto.createHash(algo).update(input, 'utf8').digest('hex');
      await ctx.reply(`*${algo.toUpperCase()}*:\n\`${digest}\``);
    });
  }

  reg('hmac256', 'Compute HMAC-SHA256 signature for key and message', 'hmac256 <secret> | <message>', async (ctx) => {
    const [secret, ...rest] = ctx.rawArgs.split('|');
    const msg = rest.join('|').trim();
    if (!secret?.trim() || !msg) {
      await ctx.reply(`Usage: \`${ctx.prefix}hmac256 mysecret | hello world\``);
      return;
    }
    const sig = crypto.createHmac('sha256', secret.trim()).update(msg).digest('hex');
    await ctx.reply(`*HMAC-SHA256*:\n\`${sig}\``);
  });

  reg('hmac512', 'Compute HMAC-SHA512 signature for key and message', 'hmac512 <secret> | <message>', async (ctx) => {
    const [secret, ...rest] = ctx.rawArgs.split('|');
    const msg = rest.join('|').trim();
    if (!secret?.trim() || !msg) {
      await ctx.reply(`Usage: \`${ctx.prefix}hmac512 mysecret | hello world\``);
      return;
    }
    const sig = crypto.createHmac('sha512', secret.trim()).update(msg).digest('hex');
    await ctx.reply(`*HMAC-SHA512*:\n\`${sig}\``);
  });

  reg('uuid', 'Generate random UUID v4 identifier(s)', 'uuid [count]', async (ctx) => {
    const count = Math.min(20, Math.max(1, Number(ctx.args[0]) || 1));
    const list = Array.from({ length: count }, () => crypto.randomUUID());
    await ctx.reply(list.map((u) => `\`${u}\``).join('\n'));
  });

  reg('nanoid', 'Generate compact URL-safe random ID', 'nanoid [length]', async (ctx) => {
    const len = Math.min(64, Math.max(6, Number(ctx.args[0]) || 21));
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
    const bytes = crypto.randomBytes(len);
    const id = Array.from(bytes, (b) => chars[b % chars.length]).join('');
    await ctx.reply(`\`${id}\``);
  });

  reg('passgen', 'Generate a cryptographically secure random password', 'passgen [length]', async (ctx) => {
    const len = Math.min(64, Math.max(8, Number(ctx.args[0]) || 16));
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-+=';
    const bytes = crypto.randomBytes(len);
    const pw = Array.from(bytes, (b) => charset[b % charset.length]).join('');
    await ctx.reply(`*Generated Password (${len} chars)*:\n\`${pw}\``);
  });

  reg('pin', 'Generate a secure numeric PIN code', 'pin [digits]', async (ctx) => {
    const len = Math.min(12, Math.max(4, Number(ctx.args[0]) || 6));
    let out = '';
    for (let i = 0; i < len; i += 1) out += String(crypto.randomInt(0, 10));
    await ctx.reply(`*PIN*: \`${out}\``);
  });

  reg('token', 'Generate a cryptographically random hex token', 'token [bytes]', async (ctx) => {
    const bytes = Math.min(64, Math.max(8, Number(ctx.args[0]) || 32));
    await ctx.reply(`\`${crypto.randomBytes(bytes).toString('hex')}\``);
  });

  reg('apikey', 'Generate a prefixed API key string', 'apikey [prefix]', async (ctx) => {
    const pfx = (ctx.args[0] || 'mxu').replace(/[^a-z0-9_]/gi, '').slice(0, 10) || 'mxu';
    await ctx.reply(`\`${pfx}_${crypto.randomBytes(24).toString('base64url')}\``);
  });

  reg('scrypt', 'Derive a salted scrypt hash for a password/string', 'scrypt <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) {
      await ctx.reply(`Usage: \`${ctx.prefix}scrypt mysecret\``);
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(input, salt, 32).toString('hex');
    await ctx.reply(`\`scrypt:${salt}:${hash}\``);
  });

  // Encodings & Ciphers
  reg('base64', 'Encode text to Base64', 'base64 <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}base64 hello\``));
    await ctx.reply(`\`${Buffer.from(input, 'utf8').toString('base64')}\``);
  });

  reg('unbase64', 'Decode Base64 back to UTF-8 text', 'unbase64 <base64>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}unbase64 aGVsbG8=\``));
    await ctx.reply(Buffer.from(input, 'base64').toString('utf8'));
  });

  reg('base64url', 'Encode text to URL-safe Base64url', 'base64url <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}base64url hello\``));
    await ctx.reply(`\`${Buffer.from(input, 'utf8').toString('base64url')}\``);
  });

  reg('hex', 'Encode UTF-8 text to hexadecimal', 'hex <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}hex hello\``));
    await ctx.reply(`\`${Buffer.from(input, 'utf8').toString('hex')}\``);
  });

  reg('unhex', 'Decode hexadecimal string to UTF-8 text', 'unhex <hex>', async (ctx) => {
    const input = getTextInput(ctx).replace(/\s+/g, '');
    if (!input || !/^[0-9a-fA-F]+$/.test(input)) {
      await ctx.reply(`Usage: \`${ctx.prefix}unhex 68656c6c6f\``);
      return;
    }
    await ctx.reply(Buffer.from(input, 'hex').toString('utf8'));
  });

  reg('binary', 'Convert text into 8-bit binary string', 'binary <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}binary hi\``));
    const bin = Array.from(Buffer.from(input, 'utf8'))
      .map((b) => b.toString(2).padStart(8, '0'))
      .join(' ');
    await ctx.reply(`\`${bin}\``);
  });

  reg('unbinary', 'Convert 8-bit binary string back to text', 'unbinary <bits>', async (ctx) => {
    const tokens = getTextInput(ctx).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}unbinary 01101000 01101001\``));
    const bytes = tokens.map((t) => parseInt(t, 2));
    if (bytes.some((n) => Number.isNaN(n))) {
      await ctx.reply('Invalid binary input.');
      return;
    }
    await ctx.reply(Buffer.from(bytes).toString('utf8'));
  });

  reg('octal', 'Convert text to octal byte representation', 'octal <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}octal hi\``));
    const oct = Array.from(Buffer.from(input, 'utf8'))
      .map((b) => b.toString(8).padStart(3, '0'))
      .join(' ');
    await ctx.reply(`\`${oct}\``);
  });

  reg('unoctal', 'Decode octal byte sequence to text', 'unoctal <octal>', async (ctx) => {
    const tokens = getTextInput(ctx).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}unoctal 150 151\``));
    const bytes = tokens.map((t) => parseInt(t, 8));
    await ctx.reply(Buffer.from(bytes).toString('utf8'));
  });

  reg('ascii', 'Convert text to decimal ASCII/UTF-8 byte codes', 'ascii <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}ascii ABC\``));
    await ctx.reply(Array.from(Buffer.from(input)).join(' '));
  });

  reg('fromascii', 'Convert decimal byte codes back to text', 'fromascii <codes>', async (ctx) => {
    const nums = getTextInput(ctx)
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (nums.length === 0 || nums.some((n) => !Number.isInteger(n))) {
      await ctx.reply(`Usage: \`${ctx.prefix}fromascii 65 66 67\``);
      return;
    }
    await ctx.reply(Buffer.from(nums).toString('utf8'));
  });

  reg('urlenc', 'URL-encode a string (encodeURIComponent)', 'urlenc <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}urlenc hello world?\``));
    await ctx.reply(`\`${encodeURIComponent(input)}\``);
  });

  reg('urldec', 'Decode a URL-encoded string', 'urldec <encoded>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}urldec hello%20world%3F\``));
    await ctx.reply(decodeURIComponent(input));
  });

  reg('htmlenc', 'Escape HTML special characters safely', 'htmlenc <html>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}htmlenc <div>hi</div>\``));
    const esc = input
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
    await ctx.reply(`\`${esc}\``);
  });

  reg('htmldec', 'Unescape common HTML entities', 'htmldec <escaped>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}htmldec &lt;div&gt;\``));
    const dec = input
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
    await ctx.reply(dec);
  });

  reg('rot13', 'Apply ROT13 substitution cipher', 'rot13 <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}rot13 hello\``));
    await ctx.reply(rot13(input));
  });

  reg('rot47', 'Apply ROT47 ASCII substitution cipher', 'rot47 <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}rot47 hello!\``));
    await ctx.reply(rot47(input));
  });

  reg('caesar', 'Encrypt text using Caesar shift cipher', 'caesar <shift> <text>', async (ctx) => {
    const shift = Number(ctx.args[0]);
    const text = ctx.args.slice(1).join(' ');
    if (!Number.isFinite(shift) || !text) {
      await ctx.reply(`Usage: \`${ctx.prefix}caesar 3 hello world\``);
      return;
    }
    await ctx.reply(caesarShift(text, shift));
  });

  reg('uncaesar', 'Decrypt Caesar cipher with shift', 'uncaesar <shift> <text>', async (ctx) => {
    const shift = Number(ctx.args[0]);
    const text = ctx.args.slice(1).join(' ');
    if (!Number.isFinite(shift) || !text) {
      await ctx.reply(`Usage: \`${ctx.prefix}uncaesar 3 khoor zruog\``);
      return;
    }
    await ctx.reply(caesarShift(text, -shift));
  });

  reg('morse', 'Encode text into Morse code', 'morse <text>', async (ctx) => {
    const input = getTextInput(ctx).toUpperCase();
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}morse SOS\``));
    const out = Array.from(input)
      .map((c) => MORSE_MAP[c] || c)
      .join(' ');
    await ctx.reply(`\`${out}\``);
  });

  reg('unmorse', 'Decode Morse code back into text', 'unmorse <morse>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}unmorse ... --- ...\``));
    const out = input
      .split(/\s+/)
      .map((tok) => (tok === '/' ? ' ' : MORSE_REVERSE[tok] || '?'))
      .join('');
    await ctx.reply(out);
  });

  reg('gzipb64', 'Compress text with gzip and output Base64', 'gzipb64 <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}gzipb64 repeated text...\``));
    const gz = zlib.gzipSync(Buffer.from(input, 'utf8')).toString('base64');
    await ctx.reply(`Compressed (${input.length}B -> ${gz.length} chars):\n\`${gz}\``);
  });

  reg('ungzipb64', 'Decompress Base64-encoded gzip payload', 'ungzipb64 <base64>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}ungzipb64 H4sI...\``));
    const text = zlib.gunzipSync(Buffer.from(input, 'base64')).toString('utf8');
    await ctx.reply(text);
  });

  // JWT, JSON & Structured Data
  reg('jwtdecode', 'Decode JWT header & payload claims without secret', 'jwtdecode <jwt>', async (ctx) => {
    const token = getTextInput(ctx);
    const parts = token.split('.');
    if (parts.length < 2) {
      await ctx.reply(`Usage: \`${ctx.prefix}jwtdecode eyJ...\``);
      return;
    }
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    await ctx.reply(
      `*JWT Decoded*\n*Header:*\n\`\`\`json\n${JSON.stringify(header, null, 2)}\n\`\`\`\n*Payload:*\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``
    );
  });

  reg('jsonformat', 'Pretty-print and validate a JSON string', 'jsonformat <json>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}jsonformat {"a":1}\``));
    const parsed = JSON.parse(input);
    await ctx.reply(`\`\`\`json\n${JSON.stringify(parsed, null, 2)}\n\`\`\``);
  });

  reg('jsonminify', 'Minify JSON by removing whitespace', 'jsonminify <json>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}jsonminify { "a": 1 }\``));
    await ctx.reply(`\`${JSON.stringify(JSON.parse(input))}\``);
  });

  reg('jsonvalidate', 'Check whether a string is valid JSON', 'jsonvalidate <json>', async (ctx) => {
    const input = getTextInput(ctx);
    try {
      const val = JSON.parse(input);
      const kind = Array.isArray(val) ? `Array (${val.length} items)` : typeof val;
      await ctx.reply(`Valid JSON (${kind}).`);
    } catch (err) {
      await ctx.reply(`Invalid JSON: ${err instanceof Error ? err.message : 'Syntax error'}`);
    }
  });

  reg('jsonkeys', 'Extract top-level keys from a JSON object', 'jsonkeys <json>', async (ctx) => {
    const parsed = JSON.parse(getTextInput(ctx)) as Record<string, unknown>;
    const keys = Object.keys(parsed);
    await ctx.reply(`*Keys (${keys.length})*: ${keys.map((k) => `\`${k}\``).join(', ')}`);
  });

  reg('csvtojson', 'Convert simple CSV lines into a JSON array', 'csvtojson <csv>', async (ctx) => {
    const lines = getTextInput(ctx).split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) {
      await ctx.reply(`Usage: \`${ctx.prefix}csvtojson name,age\\nAda,28\``);
      return;
    }
    const headers = lines[0].split(',').map((h) => h.trim());
    const rows = lines.slice(1).map((line) => {
      const cols = line.split(',');
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        obj[h] = (cols[i] || '').trim();
      });
      return obj;
    });
    await ctx.reply(`\`\`\`json\n${JSON.stringify(rows, null, 2)}\n\`\`\``);
  });

  reg('jsontocsv', 'Convert a JSON array of objects into CSV', 'jsontocsv <json array>', async (ctx) => {
    const arr = JSON.parse(getTextInput(ctx)) as Array<Record<string, unknown>>;
    if (!Array.isArray(arr) || arr.length === 0) {
      await ctx.reply('Provide a non-empty JSON array of objects.');
      return;
    }
    const headers = Array.from(new Set(arr.flatMap((o) => Object.keys(o))));
    const csv = [
      headers.join(','),
      ...arr.map((row) => headers.map((h) => JSON.stringify(row[h] ?? '')).join(',')),
    ].join('\n');
    await ctx.reply(`\`\`\`csv\n${csv}\n\`\`\``);
  });

  // String & Text Engineering Utilities
  reg('slugify', 'Convert text into a clean URL-friendly slug', 'slugify <text>', async (ctx) => {
    const input = getTextInput(ctx);
    const slug = input
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    await ctx.reply(`\`${slug}\``);
  });

  reg('camelcase', 'Convert words into camelCase', 'camelcase <text>', async (ctx) => {
    const words = getTextInput(ctx).match(/[a-zA-Z0-9]+/g) || [];
    const res = words
      .map((w, i) =>
        i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()
      )
      .join('');
    await ctx.reply(`\`${res}\``);
  });

  reg('snakecase', 'Convert words into snake_case', 'snakecase <text>', async (ctx) => {
    const words = getTextInput(ctx).match(/[a-zA-Z0-9]+/g) || [];
    await ctx.reply(`\`${words.map((w) => w.toLowerCase()).join('_')}\``);
  });

  reg('kebabcase', 'Convert words into kebab-case', 'kebabcase <text>', async (ctx) => {
    const words = getTextInput(ctx).match(/[a-zA-Z0-9]+/g) || [];
    await ctx.reply(`\`${words.map((w) => w.toLowerCase()).join('-')}\``);
  });

  reg('pascalcase', 'Convert words into PascalCase', 'pascalcase <text>', async (ctx) => {
    const words = getTextInput(ctx).match(/[a-zA-Z0-9]+/g) || [];
    const res = words
      .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
      .join('');
    await ctx.reply(`\`${res}\``);
  });

  reg('constantcase', 'Convert words into SCREAMING_SNAKE_CASE', 'constantcase <text>', async (ctx) => {
    const words = getTextInput(ctx).match(/[a-zA-Z0-9]+/g) || [];
    await ctx.reply(`\`${words.map((w) => w.toUpperCase()).join('_')}\``);
  });

  reg('titlecase', 'Convert text into Title Case', 'titlecase <text>', async (ctx) => {
    const res = getTextInput(ctx).replace(
      /\w\S*/g,
      (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
    );
    await ctx.reply(res);
  });

  reg('upper', 'Convert text to UPPERCASE', 'upper <text>', async (ctx) => {
    await ctx.reply(getTextInput(ctx).toUpperCase() || 'Provide text.');
  });

  reg('lower', 'Convert text to lowercase', 'lower <text>', async (ctx) => {
    await ctx.reply(getTextInput(ctx).toLowerCase() || 'Provide text.');
  });

  reg('reverse', 'Reverse text character-by-character', 'reverse <text>', async (ctx) => {
    const input = getTextInput(ctx);
    await ctx.reply(Array.from(input).reverse().join('') || 'Provide text.');
  });

  reg('palindrome', 'Check if a word or phrase is a palindrome', 'palindrome <text>', async (ctx) => {
    const raw = getTextInput(ctx);
    const norm = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
    const isPal = norm.length > 0 && norm === Array.from(norm).reverse().join('');
    await ctx.reply(`"${raw}" is ${isPal ? '*a palindrome*' : '*not a palindrome*'}.`);
  });

  reg('wordcount', 'Count words, characters, sentences, and lines', 'wordcount <text>', async (ctx) => {
    const input = getTextInput(ctx);
    const words = input ? input.trim().split(/\s+/).length : 0;
    const chars = input.length;
    const charsNoSpace = input.replace(/\s/g, '').length;
    const lines = input ? input.split(/\r?\n/).length : 0;
    await ctx.reply(
      `• Words: ${words}\n• Characters: ${chars} (${charsNoSpace} without spaces)\n• Lines: ${lines}`
    );
  });

  reg('charfreq', 'Analyze character frequency distribution', 'charfreq <text>', async (ctx) => {
    const input = getTextInput(ctx).replace(/\s+/g, '');
    const counts = new Map<string, number>();
    for (const ch of input) counts.set(ch, (counts.get(ch) || 0) + 1);
    const top = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([c, n]) => `\`${c}\`: ${n}`)
      .join(' · ');
    await ctx.reply(top || 'Provide text.');
  });

  reg('dedupe', 'Remove duplicate lines from multi-line text', 'dedupe <lines>', async (ctx) => {
    const lines = getTextInput(ctx).split(/\r?\n/);
    await ctx.reply(Array.from(new Set(lines)).join('\n'));
  });

  reg('sortlines', 'Sort lines alphabetically', 'sortlines <lines>', async (ctx) => {
    const lines = getTextInput(ctx).split(/\r?\n/).sort((a, b) => a.localeCompare(b));
    await ctx.reply(lines.join('\n'));
  });

  reg('reverselines', 'Reverse the order of lines', 'reverselines <lines>', async (ctx) => {
    const lines = getTextInput(ctx).split(/\r?\n/).reverse();
    await ctx.reply(lines.join('\n'));
  });

  reg('shufflelines', 'Randomly shuffle lines of text', 'shufflelines <lines>', async (ctx) => {
    const lines = getTextInput(ctx).split(/\r?\n/);
    for (let i = lines.length - 1; i > 0; i -= 1) {
      const j = crypto.randomInt(0, i + 1);
      [lines[i], lines[j]] = [lines[j], lines[i]];
    }
    await ctx.reply(lines.join('\n'));
  });

  reg('striphtml', 'Strip all HTML tags from text', 'striphtml <html>', async (ctx) => {
    await ctx.reply(getTextInput(ctx).replace(/<[^>]*>/g, '').trim() || 'Empty.');
  });

  reg('extracturls', 'Extract all HTTP/HTTPS URLs from text', 'extracturls <text>', async (ctx) => {
    const matches = getTextInput(ctx).match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || [];
    await ctx.reply(matches.length ? Array.from(new Set(matches)).join('\n') : 'No URLs found.');
  });

  reg('extractemails', 'Extract all email addresses from text', 'extractemails <text>', async (ctx) => {
    const matches = getTextInput(ctx).match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
    await ctx.reply(matches.length ? Array.from(new Set(matches)).join('\n') : 'No emails found.');
  });

  reg('extractnums', 'Extract all numbers from text', 'extractnums <text>', async (ctx) => {
    const matches = getTextInput(ctx).match(/-?\d+(?:\.\d+)?/g) || [];
    await ctx.reply(matches.length ? matches.join(', ') : 'No numbers found.');
  });

  reg('trimlines', 'Trim leading/trailing whitespace on every line', 'trimlines <lines>', async (ctx) => {
    await ctx.reply(
      getTextInput(ctx)
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .join('\n')
    );
  });

  // Network, DNS, Subnet & Validators
  reg('cidr', 'Calculate IPv4 CIDR network range, broadcast, and host count', 'cidr <ip/prefix>', async (ctx) => {
    const raw = (ctx.args[0] || '').trim();
    const [ipStr, maskStr] = raw.split('/');
    const ipInt = ipToInt(ipStr || '');
    const prefixLen = Number(maskStr);
    if (ipInt === null || !Number.isInteger(prefixLen) || prefixLen < 0 || prefixLen > 32) {
      await ctx.reply(`Usage: \`${ctx.prefix}cidr 192.168.1.10/24\``);
      return;
    }
    const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
    const network = (ipInt & mask) >>> 0;
    const broadcast = (network | (~mask >>> 0)) >>> 0;
    const total = Math.pow(2, 32 - prefixLen);
    const usable = prefixLen >= 31 ? total : Math.max(0, total - 2);
    await ctx.reply(
      [
        `*CIDR Subnet Breakdown (${raw})*`,
        `• Network: \`${intToIp(network)}\``,
        `• Subnet Mask: \`${intToIp(mask)}\``,
        `• Broadcast: \`${intToIp(broadcast)}\``,
        `• First Usable: \`${intToIp(prefixLen >= 31 ? network : network + 1)}\``,
        `• Last Usable: \`${intToIp(prefixLen >= 31 ? broadcast : broadcast - 1)}\``,
        `• Usable Hosts: ${usable.toLocaleString()}`,
      ].join('\n')
    );
  });

  reg('dnslookup', 'Query A and AAAA DNS records for a domain', 'dnslookup <domain>', async (ctx) => {
    const domain = (ctx.args[0] || '').replace(/^https?:\/\//, '').split('/')[0];
    if (!domain) return void (await ctx.reply(`Usage: \`${ctx.prefix}dnslookup google.com\``));
    const [a, aaaa] = await Promise.all([
      dns.resolve4(domain).catch(() => []),
      dns.resolve6(domain).catch(() => []),
    ]);
    await ctx.reply(
      [
        `*DNS Records — ${domain}*`,
        `• A: ${a.length ? a.join(', ') : 'None'}`,
        `• AAAA: ${aaaa.length ? aaaa.join(', ') : 'None'}`,
      ].join('\n')
    );
  });

  reg('mx', 'Query MX mail exchange records for a domain', 'mx <domain>', async (ctx) => {
    const domain = (ctx.args[0] || '').replace(/^https?:\/\//, '').split('/')[0];
    if (!domain) return void (await ctx.reply(`Usage: \`${ctx.prefix}mx gmail.com\``));
    const records = await dns.resolveMx(domain);
    const list = records
      .sort((a, b) => a.priority - b.priority)
      .map((r) => `• [${r.priority}] ${r.exchange}`)
      .join('\n');
    await ctx.reply(`*MX Records — ${domain}*\n${list || 'None'}`);
  });

  reg('txt', 'Query DNS TXT records (SPF/DKIM/verification)', 'txt <domain>', async (ctx) => {
    const domain = (ctx.args[0] || '').replace(/^https?:\/\//, '').split('/')[0];
    if (!domain) return void (await ctx.reply(`Usage: \`${ctx.prefix}txt github.com\``));
    const records = await dns.resolveTxt(domain);
    const lines = records.slice(0, 10).map((r) => `• ${r.join('')}`);
    await ctx.reply(`*TXT Records — ${domain}*\n${lines.join('\n') || 'None'}`);
  });

  reg('ns', 'Query authoritative DNS nameservers for a domain', 'ns <domain>', async (ctx) => {
    const domain = (ctx.args[0] || '').replace(/^https?:\/\//, '').split('/')[0];
    if (!domain) return void (await ctx.reply(`Usage: \`${ctx.prefix}ns cloudflare.com\``));
    const records = await dns.resolveNs(domain);
    await ctx.reply(`*Nameservers — ${domain}*\n${records.map((r) => `• ${r}`).join('\n')}`);
  });

  reg('urlparse', 'Parse a URL into protocol, host, path, and query params', 'urlparse <url>', async (ctx) => {
    const raw = ctx.args[0]?.trim();
    if (!raw) return void (await ctx.reply(`Usage: \`${ctx.prefix}urlparse https://example.com:8080/api?x=1\``));
    const u = new URL(raw);
    const params = Array.from(u.searchParams.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join(', ');
    await ctx.reply(
      [
        `*URL Breakdown*`,
        `• Protocol: ${u.protocol}`,
        `• Host: ${u.hostname}`,
        `• Port: ${u.port || 'default'}`,
        `• Path: ${u.pathname}`,
        `• Query: ${params || 'None'}`,
        `• Hash: ${u.hash || 'None'}`,
      ].join('\n')
    );
  });

  reg('chmod', 'Convert between Unix numeric (755) and symbolic (rwxr-xr-x) modes', 'chmod <755 or rwxr-xr-x>', async (ctx) => {
    const val = (ctx.args[0] || '').trim();
    const mapDigit = (d: number) =>
      `${d & 4 ? 'r' : '-'}${d & 2 ? 'w' : '-'}${d & 1 ? 'x' : '-'}`;
    if (/^[0-7]{3}$/.test(val)) {
      const sym = val.split('').map((c) => mapDigit(Number(c))).join('');
      await ctx.reply(`Numeric \`${val}\` = Symbolic \`${sym}\``);
      return;
    }
    if (/^[rwx-]{9}$/.test(val)) {
      const chunks = [val.slice(0, 3), val.slice(3, 6), val.slice(6, 9)];
      const num = chunks
        .map((c) => (c[0] === 'r' ? 4 : 0) + (c[1] === 'w' ? 2 : 0) + (c[2] === 'x' ? 1 : 0))
        .join('');
      await ctx.reply(`Symbolic \`${val}\` = Numeric \`${num}\``);
      return;
    }
    await ctx.reply(`Usage: \`${ctx.prefix}chmod 755\` or \`${ctx.prefix}chmod rwxr-xr-x\``);
  });

  reg('cron', 'Explain a 5-field cron schedule expression', 'cron <min hr dom mon dow>', async (ctx) => {
    const fields = ctx.args.slice(0, 5);
    if (fields.length < 5) {
      await ctx.reply(`Usage: \`${ctx.prefix}cron */15 * * * 1-5\``);
      return;
    }
    const labels = ['Minute (0-59)', 'Hour (0-23)', 'Day of Month (1-31)', 'Month (1-12)', 'Day of Week (0-6)'];
    const lines = fields.map((f, i) => `• ${labels[i]}: \`${f}\``);
    await ctx.reply(`*Cron Breakdown*\n${lines.join('\n')}`);
  });

  reg('semver', 'Compare two semantic version numbers (e.g. 1.2.3 vs 1.10.0)', 'semver <v1> <v2>', async (ctx) => {
    const parse = (s: string) => s.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    const v1 = ctx.args[0];
    const v2 = ctx.args[1];
    if (!v1 || !v2) return void (await ctx.reply(`Usage: \`${ctx.prefix}semver 1.2.0 1.10.0\``));
    const a = parse(v1);
    const b = parse(v2);
    let cmp = 0;
    for (let i = 0; i < 3; i += 1) {
      if ((a[i] || 0) !== (b[i] || 0)) {
        cmp = (a[i] || 0) > (b[i] || 0) ? 1 : -1;
        break;
      }
    }
    const rel = cmp === 0 ? 'equals' : cmp > 0 ? 'is newer than' : 'is older than';
    await ctx.reply(`\`${v1}\` *${rel}* \`${v2}\``);
  });

  reg('luhn', 'Validate a card/IMEI number using the Luhn checksum', 'luhn <digits>', async (ctx) => {
    const digits = (ctx.args[0] || '').replace(/\D/g, '');
    if (!digits) return void (await ctx.reply(`Usage: \`${ctx.prefix}luhn 79927398713\``));
    await ctx.reply(`Luhn Checksum: *${luhnCheck(digits) ? 'VALID' : 'INVALID'}*`);
  });

  reg('ibancheck', 'Validate an IBAN bank account structure & mod-97 checksum', 'ibancheck <iban>', async (ctx) => {
    const iban = getTextInput(ctx).replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) {
      await ctx.reply('Invalid IBAN format.');
      return;
    }
    const rearranged = iban.slice(4) + iban.slice(0, 4);
    const numeric = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
    let rem = 0;
    for (const ch of numeric) rem = (rem * 10 + Number(ch)) % 97;
    await ctx.reply(`IBAN \`${iban}\`: *${rem === 1 ? 'VALID (mod-97 passed)' : 'INVALID'}*`);
  });

  reg('b64size', 'Calculate decoded byte size of a Base64 string', 'b64size <base64>', async (ctx) => {
    const input = getTextInput(ctx);
    const bytes = Buffer.from(input, 'base64').length;
    await ctx.reply(`Decoded size: *${bytes.toLocaleString()} bytes* (${(bytes / 1024).toFixed(2)} KB)`);
  });

  reg('regextest', 'Test a regular expression against sample text', 'regextest /pattern/flags | text', async (ctx) => {
    const [patRaw, ...rest] = ctx.rawArgs.split('|');
    const text = rest.join('|').trim();
    const m = patRaw?.trim().match(/^\/(.+)\/([gimsuy]*)$/);
    if (!m || !text) {
      await ctx.reply(`Usage: \`${ctx.prefix}regextest /\\d+/g | order 42 and 99\``);
      return;
    }
    const re = new RegExp(m[1], m[2]);
    const matches = text.match(re) || [];
    await ctx.reply(`Matches (${matches.length}): ${matches.map((x) => `\`${x}\``).join(', ') || 'None'}`);
  });

  reg('macgen', 'Generate a random unicast MAC address', 'macgen', async (ctx) => {
    const b = crypto.randomBytes(6);
    b[0] = (b[0] | 0x02) & 0xfe;
    const mac = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(':');
    await ctx.reply(`\`${mac.toUpperCase()}\``);
  });

  reg('ipv4gen', 'Generate random private or public IPv4 address(es)', 'ipv4gen [count]', async (ctx) => {
    const count = Math.min(10, Math.max(1, Number(ctx.args[0]) || 1));
    const ips = Array.from({ length: count }, () =>
      `${crypto.randomInt(1, 224)}.${crypto.randomInt(0, 256)}.${crypto.randomInt(0, 256)}.${crypto.randomInt(1, 255)}`
    );
    await ctx.reply(ips.map((i) => `\`${i}\``).join('\n'));
  });

  reg('pwstrength', 'Evaluate password entropy and strength score', 'pwstrength <password>', async (ctx) => {
    const pw = ctx.rawArgs;
    if (!pw) return void (await ctx.reply(`Usage: \`${ctx.prefix}pwstrength MyP@ss2026!\``));
    let pool = 0;
    if (/[a-z]/.test(pw)) pool += 26;
    if (/[A-Z]/.test(pw)) pool += 26;
    if (/\d/.test(pw)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(pw)) pool += 32;
    const entropy = pw.length * Math.log2(Math.max(1, pool));
    const rating = entropy < 36 ? 'Weak' : entropy < 60 ? 'Moderate' : entropy < 80 ? 'Strong' : 'Very Strong';
    await ctx.reply(`Length: ${pw.length} · Entropy: ${entropy.toFixed(1)} bits · Rating: *${rating}*`);
  });
}

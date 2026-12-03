import crypto from 'crypto';
import dns from 'dns/promises';
import QRCode from 'qrcode';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

function getTextInput(ctx: CommandContext): string {
  const quoted =
    ctx.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation ||
    ctx.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage
      ?.text ||
    '';
  return (ctx.rawArgs || quoted).trim();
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

  reg('qr', 'Generate a scannable QR code PNG image for any text or URL', 'qr <text or url>', async (ctx) => {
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

  reg('hash', 'Compute or compare MD5, SHA-1, SHA-256, or SHA-512 cryptographic hashes', 'hash <md5|sha1|sha256|sha512|compare> <text_or_hash1> [hash2]', async (ctx) => {
    const sub = (ctx.args[0] || '').toLowerCase();
    if (sub === 'compare' && ctx.args.length >= 3) {
      const h1 = ctx.args[1].trim().toLowerCase();
      const h2 = ctx.args[2].trim().toLowerCase();
      const b1 = Buffer.from(h1, 'utf8');
      const b2 = Buffer.from(h2, 'utf8');
      const match = b1.length === b2.length && crypto.timingSafeEqual(b1, b2);
      await ctx.reply(
        `*🔎 HASH COMPARISON*\n• Status: *${match ? '✅ EXACT MATCH' : '❌ MISMATCH'}*\n• Length: \`${h1.length}\` vs \`${h2.length}\``
      );
      return;
    }
    const supported = ['md5', 'sha1', 'sha256', 'sha512'];
    if (!supported.includes(sub) || ctx.args.length < 2) {
      await ctx.reply(`Usage: \`${ctx.prefix}hash sha256 hello world\` or \`${ctx.prefix}hash compare <h1> <h2>\``);
      return;
    }
    const text = ctx.args.slice(1).join(' ');
    const digest = crypto.createHash(sub).update(text, 'utf8').digest('hex');
    await ctx.reply(`*${sub.toUpperCase()}*:\n\`${digest}\``);
  });

  reg('sha256', 'Compute SHA-256 hash of text or replied message', 'sha256 <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}sha256 hello\``));
    const digest = crypto.createHash('sha256').update(input, 'utf8').digest('hex');
    await ctx.reply(`*SHA-256*:\n\`${digest}\``);
  });

  reg('md5', 'Compute MD5 hash of text or replied message', 'md5 <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}md5 hello\``));
    const digest = crypto.createHash('md5').update(input, 'utf8').digest('hex');
    await ctx.reply(`*MD5*:\n\`${digest}\``);
  });

  reg('uuid', 'Generate random UUID v4 identifier(s)', 'uuid [count]', async (ctx) => {
    const count = Math.min(20, Math.max(1, Number(ctx.args[0]) || 1));
    const list = Array.from({ length: count }, () => crypto.randomUUID());
    await ctx.reply(list.map((u) => `\`${u}\``).join('\n'));
  });

  reg('passgen', 'Generate a cryptographically secure random password', 'passgen [length]', async (ctx) => {
    const len = Math.min(64, Math.max(8, Number(ctx.args[0]) || 16));
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-+=';
    const bytes = crypto.randomBytes(len);
    const pw = Array.from(bytes, (b) => charset[b % charset.length]).join('');
    await ctx.reply(`*Generated Password (${len} chars)*:\n\`${pw}\``);
  });

  reg('token', 'Generate a cryptographically random hex token', 'token [bytes]', async (ctx) => {
    const bytes = Math.min(64, Math.max(8, Number(ctx.args[0]) || 32));
    await ctx.reply(`\`${crypto.randomBytes(bytes).toString('hex')}\``);
  });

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

  reg('urlenc', 'URL-encode a string', 'urlenc <text>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}urlenc hello world?\``));
    await ctx.reply(`\`${encodeURIComponent(input)}\``);
  });

  reg('urldec', 'Decode a URL-encoded string', 'urldec <encoded>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}urldec hello%20world%3F\``));
    await ctx.reply(decodeURIComponent(input));
  });

  reg('jwtdecode', 'Decode JWT header & payload claims', 'jwtdecode <jwt>', async (ctx) => {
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

  reg('jsonformat', 'Pretty-print and validate JSON', 'jsonformat <json>', async (ctx) => {
    const input = getTextInput(ctx);
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}jsonformat {"a":1}\``));
    const parsed = JSON.parse(input);
    await ctx.reply(`\`\`\`json\n${JSON.stringify(parsed, null, 2)}\n\`\`\``);
  });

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

  reg('dnslookup', 'Query live A, AAAA, and MX DNS records for a domain', 'dnslookup <domain>', async (ctx) => {
    const domain = (ctx.args[0] || '').replace(/^https?:\/\//, '').split('/')[0];
    if (!domain) return void (await ctx.reply(`Usage: \`${ctx.prefix}dnslookup google.com\``));
    const [a, aaaa, mx] = await Promise.all([
      dns.resolve4(domain).catch(() => []),
      dns.resolve6(domain).catch(() => []),
      dns.resolveMx(domain).catch(() => []),
    ]);
    await ctx.reply(
      [
        `*DNS Records — ${domain}*`,
        `• A: ${a.length ? a.join(', ') : 'None'}`,
        `• AAAA: ${aaaa.length ? aaaa.join(', ') : 'None'}`,
        `• MX: ${mx.length ? mx.sort((x, y) => x.priority - y.priority).map((r) => `${r.exchange} (${r.priority})`).slice(0, 3).join(', ') : 'None'}`,
      ].join('\n')
    );
  });

  reg('pwstrength', 'Evaluate password entropy and strength rating', 'pwstrength <password>', async (ctx) => {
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

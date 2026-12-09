import crypto from 'crypto';
import net from 'net';
import tls from 'tls';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';
import { inspectMessageForCrashPayload, inspectTextPayload } from '../antiCrash.ts';
import { getConfigStore } from '../../config/store.ts';

const EICAR_SIGNATURE =
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const EICAR_SHA256 =
  '275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f';
const EICAR_MD5 = '44d88612fea8a8f36de82e1278abb02f';

function getInputOrQuoted(ctx: CommandContext): string {
  const direct = ctx.rawArgs.trim();
  if (direct) return direct;
  const q = ctx.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (!q) return '';
  return (
    q.conversation ||
    q.extendedTextMessage?.text ||
    q.imageMessage?.caption ||
    q.videoMessage?.caption ||
    q.documentMessage?.fileName ||
    ''
  ).trim();
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (/^(127\.|10\.|192\.168\.|0\.|169\.254\.)/.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

function normalizeDomain(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .split(':')[0]
    .trim();
}

function shannonEntropy(text: string): number {
  if (!text) return 0;
  const counts = new Map<string, number>();
  for (const ch of text) counts.set(ch, (counts.get(ch) || 0) + 1);
  let ent = 0;
  for (const c of counts.values()) {
    const p = c / text.length;
    ent -= p * Math.log2(p);
  }
  return Number(ent.toFixed(2));
}

async function fetchDoH(name: string, type: string): Promise<Array<{ data: string; TTL: number }>> {
  const res = await fetch(
    `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`,
    { signal: AbortSignal.timeout(7000) }
  );
  if (!res.ok) return [];
  const data = (await res.json()) as { Answer?: Array<{ data: string; TTL: number }> };
  return data.Answer || [];
}

async function inspectTlsCertificate(host: string, port = 443): Promise<{
  protocol: string | null;
  cipher: string;
  subjectCN: string;
  issuerO: string;
  validFrom: string;
  validTo: string;
  daysLeft: number;
  authorized: boolean;
  sanCount: number;
}> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      {
        host,
        port,
        servername: host,
        rejectUnauthorized: false,
        timeout: 6500,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate(false);
          const cipher = socket.getCipher();
          const proto = socket.getProtocol();
          const authorized = socket.authorized;
          socket.end();
          if (!cert || !cert.valid_to) {
            reject(new Error('No peer TLS certificate presented.'));
            return;
          }
          const expMs = Date.parse(cert.valid_to);
          const daysLeft = Number.isFinite(expMs)
            ? Math.round((expMs - Date.now()) / 86400000)
            : 0;
          const sanList = typeof cert.subjectaltname === 'string'
            ? cert.subjectaltname.split(',').length
            : 0;
          resolve({
            protocol: proto,
            cipher: cipher?.name || 'Unknown',
            subjectCN: String(cert.subject?.CN || host),
            issuerO: String(cert.issuer?.O || cert.issuer?.CN || 'Unknown CA'),
            validFrom: cert.valid_from,
            validTo: cert.valid_to,
            daysLeft,
            authorized,
            sanCount: sanList,
          });
        } catch (err) {
          socket.destroy();
          reject(err);
        }
      }
    );
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error('TLS handshake timed out.'));
    });
    socket.on('error', (err) => {
      socket.destroy();
      reject(err);
    });
  });
}

function checkLocalTcpPort(host: string, port: number, timeoutMs = 450): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    let settled = false;
    const finish = (open: boolean) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      resolve(open);
    };
    sock.setTimeout(timeoutMs);
    sock.on('connect', () => finish(true));
    sock.on('timeout', () => finish(false));
    sock.on('error', () => finish(false));
    sock.connect(port, host);
  });
}

const DEFENSIVE_LESSONS: Record<string, string> = {
  sqli:
    `*🎓 LESSON: SQL INJECTION (CWE-89)*\n\n` +
    `• *Root Cause:* Building SQL queries via raw string concatenation lets untrusted user input alter query structure.\n` +
    `• *Vulnerable Pattern:* \`"SELECT * FROM users WHERE email = '" + input + "'"\`\n` +
    `• *Secure Remediation:* Always use parameterized prepared statements or an ORM query builder:\n` +
    `  \`db.query("SELECT * FROM users WHERE email = $1", [input])\`\n` +
    `• *Defense in Depth:* Apply least-privilege DB roles & strict input schema validation (Zod).`,
  xss:
    `*🎓 LESSON: CROSS-SITE SCRIPTING / XSS (CWE-79)*\n\n` +
    `• *Root Cause:* Rendering untrusted strings directly into DOM HTML sinks (\`innerHTML\`, \`dangerouslySetInnerHTML\`).\n` +
    `• *Secure Remediation:* Use context-aware auto-escaping bindings (e.g., React JSX \`{text}\` or \`textContent\`), enforce a strict \`Content-Security-Policy\`, and mark auth cookies \`HttpOnly\`.`,
  csrf:
    `*🎓 LESSON: CROSS-SITE REQUEST FORGERY (CWE-352)*\n\n` +
    `• *Root Cause:* State-changing routes trusting ambient session cookies without origin verification.\n` +
    `• *Secure Remediation:* Set cookies to \`SameSite=Lax/Strict\`, require anti-CSRF custom headers or per-session CSRF tokens, and check \`Origin\`/\`Referer\`.`,
  auth:
    `*🎓 LESSON: BROKEN AUTHENTICATION & SESSION HYGIENE*\n\n` +
    `• *Best Practices:* Hash passwords with Argon2id or bcrypt/scrypt (never plain SHA-256), rotate session IDs on login, rate-limit failed attempts, and require MFA/TOTP.`,
  tls:
    `*🎓 LESSON: TLS / TRANSPORT SECURITY*\n\n` +
    `• *Best Practices:* Enforce TLS 1.2/1.3 only, enable HSTS (\`Strict-Transport-Security\`), monitor certificate expiration, and configure DNS CAA records.`,
  malware:
    `*🎓 LESSON: MALWARE TRIAGE & SANDBOXING*\n\n` +
    `• *Static Analysis:* Inspect SHA-256 hashes, file headers/magic bytes, Shannon entropy (packed binaries score >7.0), and suspicious API imports without executing the sample.\n` +
    `• *Dynamic Analysis:* Run unknown artifacts strictly inside disposable VMs with snapshots and isolated virtual networks.`,
};

export function registerCyberSecurityCommands(): void {
  const reg = (
    name: string,
    description: string,
    usage: string,
    fn: (ctx: CommandContext) => Promise<void> | void,
    options: { aliases?: string[]; cooldownSec?: number } = {}
  ) => {
    commandRegistry.register({
      name,
      aliases: options.aliases,
      category: 'Cyber Security',
      description,
      usage,
      ownerOnly: false,
      cooldownSec: options.cooldownSec ?? 2,
      execute: async (ctx) => {
        await fn(ctx);
      },
    });
  };

  reg(
    'cyber',
    'Overview of Cyber Security Lab & interactive defensive lessons',
    'cyber [sqli|xss|csrf|auth|tls|malware]',
    async (ctx) => {
      const topic = (ctx.args[0] || '').toLowerCase();
      if (topic && DEFENSIVE_LESSONS[topic]) {
        await ctx.reply(DEFENSIVE_LESSONS[topic]);
        return;
      }
      const p = ctx.prefix;
      await ctx.reply(
        `┏━━『 *🛡️ MARISEL-X CYBER SECURITY LAB* 』\n` +
        `┃ *Defensive Assessment & Malware Research Suite*\n` +
        `┃\n` +
        `┃ *Web & Network Audits*\n` +
        `┃ • \`${p}scan <url>\` — Full passive security posture audit\n` +
        `┃ • \`${p}sslcheck <domain>\` — Live TLS certificate & cipher audit\n` +
        `┃ • \`${p}dnscheck <domain>\` — SPF, DMARC, MX & CAA security audit\n` +
        `┃ • \`${p}webcheck <url>\` — HTTP security headers inspection\n` +
        `┃ • \`${p}ipinfo <ip|domain>\` — Public IP geolocation & ASN lookup\n` +
        `┃ • \`${p}portscan localhost\` — Local loopback listener audit\n` +
        `┃\n` +
        `┃ *Malware Lab & WhatsApp Defense*\n` +
        `┃ • \`${p}malwarecheck <text|hash>\` — Static signature & entropy lab\n` +
        `┃ • \`${p}sandbox <snippet>\` — Isolated static artifact inspector\n` +
        `┃ • \`${p}phishingcheck <url|msg>\` — Anti-phishing link scanner\n` +
        `┃ • \`${p}virussim <type>\` — Non-destructive Blue-Team trace demo\n` +
        `┃ • \`${p}securityreport\` — Live bot & session security audit\n` +
        `┃ • \`${p}cyber <sqli|xss|csrf|auth|tls|malware>\` — Security lessons\n` +
        `┃ • \`${p}sqlilab <input>\` — Safe SQLi vs parameterized query analyzer\n` +
        `┃ • \`${p}xsslab <snippet>\` — Safe XSS sink & sanitizer inspector\n` +
        `┃ • \`${p}cspgen <domain>\` — Strict CSP & security headers builder\n` +
        `┃ • \`${p}urlunmask <url>\` — Redirect hop & homograph inspector\n` +
        `┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━`
      );
    }
  );

  reg(
    'cyberhelp',
    'Detailed manual for all Cyber Security & Research commands',
    'cyberhelp [topic]',
    async (ctx) => {
      const topic = (ctx.args[0] || '').toLowerCase();
      if (topic && DEFENSIVE_LESSONS[topic]) {
        await ctx.reply(DEFENSIVE_LESSONS[topic]);
        return;
      }
      const cmds = commandRegistry.listByCategory('Cyber Security');
      const list = cmds
        .map((c) => `• \`${ctx.prefix}${c.usage}\`\n  └─ ${c.description}`)
        .join('\n');
      await ctx.reply(
        `*🛡️ CYBER SECURITY COMMAND MANUAL (${cmds.length})*\n\n${list}\n\n` +
        `_Lessons: \`${ctx.prefix}cyberhelp sqli\`, \`xss\`, \`csrf\`, \`auth\`, \`tls\`, \`malware\`_`
      );
    }
  );

  reg(
    'sslcheck',
    'Inspect live SSL/TLS certificate chain, expiry & cipher suite',
    'sslcheck <domain[:port]>',
    async (ctx) => {
      const raw = (ctx.args[0] || '').trim();
      if (!raw) {
        await ctx.reply(`Usage: \`${ctx.prefix}sslcheck github.com\``);
        return;
      }
      const cleanHost = normalizeDomain(raw);
      const portMatch = raw.match(/:(\d+)$/);
      const port = portMatch ? Math.min(65535, Math.max(1, Number(portMatch[1]))) : 443;
      if (!cleanHost || isPrivateOrBlockedHost(cleanHost)) {
        await ctx.reply('Provide a valid public hostname for TLS inspection.');
        return;
      }
      try {
        const info = await inspectTlsCertificate(cleanHost, port);
        const expiryNote =
          info.daysLeft < 0
            ? `❌ EXPIRED (${Math.abs(info.daysLeft)}d ago)`
            : info.daysLeft < 21
              ? `⚠️ Renew Soon (${info.daysLeft}d left)`
              : `✅ Healthy (${info.daysLeft}d left)`;
        await ctx.reply(
          `*🔐 SSL/TLS CERTIFICATE INSPECTION*\n\n` +
          `• Host: \`${cleanHost}:${port}\`\n` +
          `• Chain Trusted: *${info.authorized ? 'Yes (Valid CA)' : 'Untrusted / Self-Signed'}*\n` +
          `• Protocol / Cipher: \`${info.protocol || 'Unknown'}\` · \`${info.cipher}\`\n` +
          `• Subject CN: \`${info.subjectCN}\` (${info.sanCount} SANs)\n` +
          `• Issuer: *${info.issuerO}*\n` +
          `• Valid Until: \`${info.validTo}\`\n` +
          `• Status: *${expiryNote}*`
        );
      } catch (err) {
        await ctx.reply(
          `TLS inspection failed for \`${cleanHost}:${port}\`: ${err instanceof Error ? err.message : 'Handshake error'}`
        );
      }
    }
  );

  reg(
    'dnscheck',
    'Audit DNS security records (A, MX, SPF, DMARC & CAA)',
    'dnscheck <domain>',
    async (ctx) => {
      const domain = normalizeDomain(ctx.args[0] || '');
      if (!domain || !domain.includes('.') || isPrivateOrBlockedHost(domain)) {
        await ctx.reply(`Usage: \`${ctx.prefix}dnscheck github.com\``);
        return;
      }
      try {
        const [aRecs, mxRecs, txtRecs, dmarcRecs, caaRecs] = await Promise.all([
          fetchDoH(domain, 'A'),
          fetchDoH(domain, 'MX'),
          fetchDoH(domain, 'TXT'),
          fetchDoH(`_dmarc.${domain}`, 'TXT'),
          fetchDoH(domain, 'CAA'),
        ]);
        const spf = txtRecs.find((r) => /v=spf1/i.test(r.data));
        const dmarc = dmarcRecs.find((r) => /v=DMARC1/i.test(r.data));
        await ctx.reply(
          `*🌐 DNS SECURITY AUDIT: ${domain}*\n\n` +
          `• *A Records:* ${aRecs.length ? aRecs.slice(0, 3).map((r) => `\`${r.data}\``).join(', ') : 'None'}\n` +
          `• *MX Mail Servers:* ${mxRecs.length ? `${mxRecs.length} configured` : 'None'}\n` +
          `• *SPF Policy:* ${spf ? `✅ Present (\`${spf.data.slice(0, 90)}\`)` : '⚠️ Missing SPF record'}\n` +
          `• *DMARC Policy:* ${dmarc ? `✅ Present (\`${dmarc.data.slice(0, 90)}\`)` : '⚠️ Missing _dmarc record'}\n` +
          `• *CAA Cert Lock:* ${caaRecs.length ? `✅ ${caaRecs.length} CAA rule(s)` : 'ℹ️ No CAA restriction'}`
        );
      } catch {
        await ctx.reply(`DNS security lookup failed for \`${domain}\`.`);
      }
    }
  );

  reg(
    'webcheck',
    'Analyze HTTP security headers & server exposure on a public site',
    'webcheck <https://domain>',
    async (ctx) => {
      const raw = (ctx.args[0] || '').trim();
      if (!raw) {
        await ctx.reply(`Usage: \`${ctx.prefix}webcheck https://github.com\``);
        return;
      }
      const target = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      try {
        const u = new URL(target);
        if (isPrivateOrBlockedHost(u.hostname)) {
          await ctx.reply('Private/internal network hosts are blocked for security.');
          return;
        }
        const res = await fetch(u.toString(), {
          method: 'HEAD',
          redirect: 'follow',
          signal: AbortSignal.timeout(7000),
        });
        const headersToAudit = [
          'strict-transport-security',
          'content-security-policy',
          'x-frame-options',
          'x-content-type-options',
          'referrer-policy',
          'permissions-policy',
        ];
        const lines = headersToAudit.map((h) => {
          const v = res.headers.get(h);
          return `${v ? '✅' : '⚠️'} \`${h}\`: ${v ? 'Present' : 'Missing'}`;
        });
        const serverLeak = res.headers.get('server') || res.headers.get('x-powered-by');
        await ctx.reply(
          `*🌍 WEBSITE SECURITY HEADERS (${u.hostname})*\n` +
          `Status: *HTTP ${res.status}* · Final URL: \`${res.url.slice(0, 70)}\`\n\n` +
          `${lines.join('\n')}\n` +
          `• Server Banner: ${serverLeak ? `\`${serverLeak}\` (Consider hiding version)` : '✅ Minimal/Hidden'}`
        );
      } catch {
        await ctx.reply('Unable to inspect HTTP headers for that URL.');
      }
    }
  );

  reg(
    'scan',
    'Run combined authorized passive security posture scan (TLS + Headers + DNS)',
    'scan <https://domain>',
    async (ctx) => {
      const raw = (ctx.args[0] || '').trim();
      if (!raw) {
        await ctx.reply(`Usage: \`${ctx.prefix}scan https://github.com\``);
        return;
      }
      const target = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      try {
        const u = new URL(target);
        if (isPrivateOrBlockedHost(u.hostname)) {
          await ctx.reply('Scan restricted to public authorized domains (private RFC1918 targets blocked).');
          return;
        }
        const [tlsRes, httpRes, spfRes, dmarcRes] = await Promise.allSettled([
          inspectTlsCertificate(u.hostname, 443),
          fetch(u.toString(), { method: 'HEAD', signal: AbortSignal.timeout(6500) }),
          fetchDoH(u.hostname, 'TXT'),
          fetchDoH(`_dmarc.${u.hostname}`, 'TXT'),
        ]);

        let score = 0;
        const findings: string[] = [];

        if (tlsRes.status === 'fulfilled') {
          if (tlsRes.value.authorized && tlsRes.value.daysLeft > 0) {
            score += 30;
            findings.push(`✅ TLS ${tlsRes.value.protocol || ''} Valid (${tlsRes.value.daysLeft}d remaining)`);
          } else {
            findings.push(`⚠️ TLS Certificate untrusted or expired`);
          }
        } else {
          findings.push(`❌ HTTPS/TLS unreachable`);
        }

        if (httpRes.status === 'fulfilled') {
          const h = httpRes.value.headers;
          const hsts = h.get('strict-transport-security');
          const csp = h.get('content-security-policy');
          const xfo = h.get('x-frame-options');
          const xcto = h.get('x-content-type-options');
          if (hsts) { score += 15; findings.push('✅ HSTS Enforced'); } else findings.push('⚠️ Missing HSTS header');
          if (csp) { score += 15; findings.push('✅ CSP Policy Present'); } else findings.push('⚠️ Missing Content-Security-Policy');
          if (xfo) { score += 10; findings.push('✅ Clickjacking Guard (X-Frame-Options)'); } else findings.push('⚠️ Missing X-Frame-Options');
          if (xcto) { score += 10; findings.push('✅ MIME Sniff Protection'); } else findings.push('⚠️ Missing X-Content-Type-Options');
        } else {
          findings.push('⚠️ HTTP HEAD unreachable');
        }

        const hasSpf =
          spfRes.status === 'fulfilled' && spfRes.value.some((r) => /v=spf1/i.test(r.data));
        const hasDmarc =
          dmarcRes.status === 'fulfilled' && dmarcRes.value.some((r) => /v=DMARC1/i.test(r.data));
        if (hasSpf) { score += 10; findings.push('✅ DNS SPF Configured'); } else findings.push('ℹ️ No SPF record');
        if (hasDmarc) { score += 10; findings.push('✅ DNS DMARC Configured'); } else findings.push('ℹ️ No DMARC record');

        const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D';
        await ctx.reply(
          `*🛡️ SECURITY POSTURE REPORT: ${u.hostname}*\n` +
          `Score: *${score}/100 (Grade ${grade})*\n\n` +
          `${findings.join('\n')}`
        );
      } catch {
        await ctx.reply('Provide a valid public domain or URL.');
      }
    },
    { cooldownSec: 4 }
  );

  reg(
    'portscan',
    'Inspect open local loopback service ports on this host (localhost/127.0.0.1 only)',
    'portscan [localhost] [comma_ports]',
    async (ctx) => {
      const host = (ctx.args[0] || '127.0.0.1').trim().toLowerCase();
      if (host !== 'localhost' && host !== '127.0.0.1') {
        await ctx.reply(
          `⚠️ *Authorized Boundary:* \`${ctx.prefix}portscan\` only checks local loopback services (\`localhost\` or \`127.0.0.1\`). External network scanning is disabled.`
        );
        return;
      }
      const defaultPorts = [22, 80, 443, 3000, 3306, 5432, 6379, 8080, 27017];
      const customPorts = ctx.args[1]
        ? ctx.args[1]
            .split(',')
            .map((p) => Number.parseInt(p.trim(), 10))
            .filter((p) => p >= 1 && p <= 65535)
            .slice(0, 15)
        : defaultPorts;

      const results = await Promise.all(
        customPorts.map(async (port) => ({
          port,
          open: await checkLocalTcpPort('127.0.0.1', port),
        }))
      );
      const lines = results.map(
        (r) => `${r.open ? '🟢 OPEN  ' : '⚪ CLOSED'} · Port \`${r.port}\``
      );
      await ctx.reply(
        `*🔌 LOCALHOST LOOPBACK PORT AUDIT (127.0.0.1)*\n\n${lines.join('\n')}`
      );
    }
  );

  reg(
    'ipinfo',
    'Look up public IP geolocation, ISP, ASN & hostname',
    'ipinfo <ip_or_domain>',
    async (ctx) => {
      let target = normalizeDomain(ctx.args[0] || '');
      if (!target) {
        await ctx.reply(`Usage: \`${ctx.prefix}ipinfo 8.8.8.8\` or \`${ctx.prefix}ipinfo github.com\``);
        return;
      }
      try {
        if (!/^\d+\.\d+\.\d+\.\d+$/.test(target) && !target.includes(':')) {
          const aRecs = await fetchDoH(target, 'A');
          if (aRecs[0]?.data) target = aRecs[0].data;
        }
        const res = await fetch(`https://ipwho.is/${encodeURIComponent(target)}`, {
          signal: AbortSignal.timeout(7000),
        });
        const data = (await res.json()) as any;
        if (!data?.success) {
          await ctx.reply(`IP lookup failed: ${data?.message || 'Invalid or private IP.'}`);
          return;
        }
        await ctx.reply(
          `*🌍 IP & ASN INTELLIGENCE*\n\n` +
          `• IP: \`${data.ip}\` (${data.type || 'IPv4'})\n` +
          `• Location: *${data.city || '?'}, ${data.region || '?'}, ${data.country || '?'}*\n` +
          `• ISP / Org: *${data.connection?.isp || data.connection?.org || 'Unknown'}*\n` +
          `• ASN: \`AS${data.connection?.asn || '?'}\`\n` +
          `• Timezone: \`${data.timezone?.id || 'UTC'}\``
        );
      } catch {
        await ctx.reply('Unable to reach IP intelligence service right now.');
      }
    }
  );

  reg(
    'phishingcheck',
    'Analyze any URL or message for phishing, homographs & link traps',
    'phishingcheck <url or replied message>',
    async (ctx) => {
      const input = getInputOrQuoted(ctx);
      if (!input) {
        await ctx.reply(`Usage: \`${ctx.prefix}phishingcheck https://example.com\` or reply to a suspicious message.`);
        return;
      }
      const urls = input.match(/https?:\/\/[^\s]+/gi) || (/^[^\s]+\.[^\s]{2,}$/.test(input) ? [`https://${input}`] : []);
      const flags: string[] = [];
      let risk = 0;

      for (const rawUrl of urls.slice(0, 5)) {
        try {
          const u = new URL(rawUrl);
          if (u.protocol !== 'https:') { risk += 20; flags.push(`Unencrypted HTTP scheme (${u.hostname})`); }
          if (u.hostname.includes('xn--')) { risk += 35; flags.push(`Punycode IDN homograph domain (${u.hostname})`); }
          if (/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) { risk += 30; flags.push(`Raw IPv4 host instead of domain (${u.hostname})`); }
          if (u.username || u.password) { risk += 35; flags.push(`Embedded @ credential mask in URL`); }
          if (u.hostname.split('.').length >= 5) { risk += 20; flags.push(`Deeply nested subdomains (${u.hostname})`); }
          if (/\.(zip|mov|exe|scr|apk|bat|ps1)$/i.test(u.pathname)) { risk += 30; flags.push(`Executable/archive download path`); }
        } catch {
          risk += 10;
          flags.push('Malformed URL syntax');
        }
      }

      if (/(urgent|verify your account|suspended|24 hours|seed phrase|otp code|claim reward)/i.test(input)) {
        risk += 25;
        flags.push('Social-engineering urgency or credential lure keywords detected');
      }
      if (/wa\.me|bit\.ly|tinyurl\.com|t\.co|cutt\.ly/i.test(input)) {
        risk += 10;
        flags.push('Contains URL shortener (inspect final destination carefully)');
      }

      const clamped = Math.min(100, risk);
      const level = clamped >= 50 ? '🔴 HIGH RISK' : clamped >= 25 ? '🟡 CAUTION' : '🟢 LOW RISK';
      await ctx.reply(
        `*🎣 ANTI-PHISHING ANALYSIS*\n` +
        `Risk Score: *${clamped}/100 (${level})*\n` +
        `URLs Inspected: *${urls.length}*\n\n` +
        (flags.length ? flags.map((f) => `• ${f}`).join('\n') : '• No deceptive link or lure indicators detected.')
      );
    }
  );

  reg(
    'malwarecheck',
    'Static malware signature, EICAR test & entropy analyzer (read-only)',
    'malwarecheck <text, hash, filename, or reply>',
    async (ctx) => {
      const sample = getInputOrQuoted(ctx);
      if (!sample) {
        await ctx.reply(`Usage: \`${ctx.prefix}malwarecheck <hash, filename, or reply to text>\``);
        return;
      }
      const sha256 = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
      const md5 = crypto.createHash('md5').update(sample, 'utf8').digest('hex');
      const entropy = shannonEntropy(sample);
      const findings: string[] = [];
      let severity = 'CLEAN / BENIGN';

      const lower = sample.toLowerCase();
      if (
        sample.includes(EICAR_SIGNATURE) ||
        lower === EICAR_SHA256 ||
        lower === EICAR_MD5
      ) {
        severity = 'TEST SIGNATURE MATCH (EICAR)';
        findings.push('Matched harmless standard EICAR antivirus verification signature.');
      }
      if (/\.(pdf|jpg|png|docx|xlsx)\.(exe|scr|bat|vbs|ps1|cmd|msi)\b/i.test(sample)) {
        severity = 'SUSPICIOUS (DOUBLE EXTENSION)';
        findings.push('Masqueraded double file extension detected.');
      }
      if (/(eval\s*\(\s*atob|powershell\s+-enc|fromcharcode|wscript\.shell|invoke-expression)/i.test(sample)) {
        severity = 'SUSPICIOUS (OBFUSCATED SCRIPT)';
        findings.push('Static heuristic matched dynamic execution / encoded script pattern.');
      }
      if (sample.length >= 40 && entropy >= 5.2) {
        findings.push(`Elevated string entropy (${entropy} bits/char) — inspect for Base64/XOR encoding.`);
      }

      await ctx.reply(
        `*🔬 STATIC MALWARE LAB REPORT*\n\n` +
        `• Verdict: *${severity}*\n` +
        `• Length: *${sample.length} bytes* · Entropy: *${entropy}*\n` +
        `• SHA-256: \`${sha256}\`\n` +
        `• MD5: \`${md5}\`\n\n` +
        (findings.length ? `*Findings:*\n${findings.map((f) => `• ${f}`).join('\n')}` : '• No known suspicious signatures matched.')
      );
    },
    { aliases: ['virustotal', 'hashcheck'] }
  );

  reg(
    'sandbox',
    'Safely inspect untrusted code/text snippets in read-only static sandbox',
    'sandbox <code or text or reply>',
    async (ctx) => {
      const code = getInputOrQuoted(ctx);
      if (!code) {
        await ctx.reply(`Usage: \`${ctx.prefix}sandbox <snippet>\` or reply to a message.`);
        return;
      }
      const urls = code.match(/https?:\/\/[^\s'"]+/gi) || [];
      const b64Matches = code.match(/[A-Za-z0-9+/]{28,}={0,2}/g) || [];
      const riskyApis = ['eval(', 'Function(', 'exec(', 'spawn(', 'child_process', 'innerHTML', 'document.write'].filter(
        (tok) => code.includes(tok)
      );
      const ent = shannonEntropy(code);
      await ctx.reply(
        `*📦 ISOLATED STATIC SANDBOX (NO EXECUTION)*\n\n` +
        `• Bytes Inspected: *${code.length}* · Shannon Entropy: *${ent}*\n` +
        `• Embedded URLs: *${urls.length}*${urls[0] ? ` (\`${urls[0].slice(0, 50)}\`)` : ''}\n` +
        `• Encoded Blobs (B64-like): *${b64Matches.length}*\n` +
        `• Sensitive Sinks Found: ${riskyApis.length ? riskyApis.map((a) => `\`${a}\``).join(', ') : 'None'}\n` +
        `• Safe Verdict: *${riskyApis.length > 0 ? 'Review sinks before trusting' : 'No high-risk execution sinks spotted'}*`
      );
    }
  );

  reg(
    'virussim',
    'Non-destructive Blue-Team educational simulation of attack stages & defenses',
    'virussim <ransomware|worm|trojan|phish>',
    async (ctx) => {
      const mode = (ctx.args[0] || 'ransomware').toLowerCase();
      const traces: Record<string, string> = {
        ransomware:
          `*🧪 EDUCATIONAL SIMULATION: RANSOMWARE DEFENSE TRACE*\n_(100% conceptual dry-run — zero files modified)_\n\n` +
          `1. *Delivery:* Malicious macro/archive triggers script interpreter.\n` +
          `   └─ 🛡️ *Defense:* Block macros from internet, enforce AppLocker/WDAC.\n` +
          `2. *Discovery & Shadow Check:* Process enumerates volumes.\n` +
          `   └─ 🛡️ *Defense:* EDR alerts on \`vssadmin\` / anomalous process trees.\n` +
          `3. *High-Entropy File Writes:* Canary decoy files modified rapidly.\n` +
          `   └─ 🛡️ *Defense:* Canary tripwire + immutable offline backups stop blast radius.`,
        worm:
          `*🧪 EDUCATIONAL SIMULATION: NETWORK WORM TRACE*\n_(100% conceptual dry-run — zero network packets sent)_\n\n` +
          `1. *Lateral Sweep:* Compromised host probes adjacent LAN subnets.\n` +
          `   └─ 🛡️ *Defense:* Micro-segmentation & east-west firewall rules block scan.\n` +
          `2. *Service Auth Burst:* Repeated SMB/SSH auth failures flagged.\n` +
          `   └─ 🛡️ *Defense:* IDS rate threshold auto-quarantines host.`,
        trojan:
          `*🧪 EDUCATIONAL SIMULATION: TROJAN DROPPER TRACE*\n_(100% conceptual dry-run)_\n\n` +
          `1. *Masquerade:* Unsigned binary mimics legitimate installer.\n` +
          `   └─ 🛡️ *Defense:* Verify Authenticode/SHA-256 checksums before execution.\n` +
          `2. *Egress Beaconing:* Periodic outbound DNS/TLS callbacks.\n` +
          `   └─ 🛡️ *Defense:* Egress DNS filtering & TLS JA3 inspection catch beaconing.`,
        phish:
          `*🧪 EDUCATIONAL SIMULATION: CREDENTIAL PHISH DEFENSE*\n\n` +
          `1. *Lookalike Domain:* Homograph URL mimics login portal.\n` +
          `   └─ 🛡️ *Defense:* FIDO2/WebAuthn passkeys cryptographically bind to real origin and refuse phish domains.`,
      };
      await ctx.reply(traces[mode] || traces.ransomware);
    }
  );

  reg(
    'securityreport',
    'Generate real-time WhatsApp session & bot security posture report',
    'securityreport',
    async (ctx) => {
      const st = ctx.getRuntimeState();
      const cfg = st.config;
      const checks = [
        `${st.status === 'connected' ? '🟢' : '🟡'} Session State: *${st.status}*`,
        `${cfg.ownerNumber ? '✅' : '⚠️'} Owner Lock: ${cfg.ownerNumber ? `\`+${cfg.ownerNumber}\`` : 'Unset (Configure owner number!)'}`,
        `${cfg.antiSpamCooldownSec >= 2 ? '✅' : '⚠️'} Anti-Spam Cooldown: *${cfg.antiSpamCooldownSec}s* (${cfg.antiSpamMaxPerMinute}/min max)`,
        `${cfg.antiLinkEnabled ? '✅' : 'ℹ️'} Group Anti-Link Guard: *${cfg.antiLinkEnabled ? 'Enabled' : 'Disabled'}*`,
        `${cfg.antiDelete ? '✅' : 'ℹ️'} Anti-Delete Recovery: *${cfg.antiDelete ? 'Active' : 'Off'}*`,
        `${cfg.autoViewOnce ? '✅' : 'ℹ️'} Auto View-Once Vault: *${cfg.autoViewOnce ? 'Active' : 'Off'}* (${st.vaultCount} stored)`,
        `${st.geminiConfigured ? '✅' : 'ℹ️'} Gemini API Key: *${st.geminiConfigured ? 'Configured Server-Side' : 'Missing'}*`,
      ];
      await ctx.reply(
        `*🛡️ MARISEL-X ULTRA SECURITY REPORT*\n\n` +
        `${checks.join('\n')}\n\n` +
        `• Commands Executed: *${st.stats.commandsUsed}*\n` +
        `• Known Chats Monitored: *${st.knownChatsCount}*\n` +
        `• Last Notice: ${st.lastError ? `\`${st.lastError.slice(0, 100)}\`` : 'None — clean runtime'}`
      );
    }
  );

  reg(
    'sqlilab',
    'Local dry-run SQL Injection vs Parameterized Query defense analyzer',
    'sqlilab <test_input>',
    async (ctx) => {
      const sample = getInputOrQuoted(ctx) || "' OR '1'='1";
      const patterns: Array<[RegExp, string]> = [
        [/'\s*(or|and)\s+['\d]/i, 'Boolean tautology injection'],
        [/\bunion\s+(all\s+)?select\b/i, 'UNION SELECT column extraction'],
        [/(--|\/\*|\*\/|#)/, 'SQL comment truncation'],
        [/;\s*(drop|delete|update|insert|alter|exec)\b/i, 'Stacked statement attempt'],
        [/\b(sleep|benchmark|waitfor\s+delay)\s*\(/i, 'Time-based blind probe'],
      ];
      const matched = patterns.filter(([re]) => re.test(sample)).map(([, label]) => label);
      const vulnerableQuery = `SELECT id, role FROM users WHERE email = '${sample}' LIMIT 1;`;
      await ctx.reply(
        `*🧪 SQL INJECTION DEFENSE LAB (IN-MEMORY)*\n\n` +
        `• Input: \`${sample.slice(0, 120)}\`\n` +
        `• Verdict: *${matched.length ? `⚠️ RISK DETECTED (${matched.length} vectors)` : '✅ Clean Literal Input'}*\n` +
        (matched.length ? `• Vectors: ${matched.join(', ')}\n\n` : '\n') +
        `❌ *Vulnerable Concatenation:*\n\`${vulnerableQuery}\`\n\n` +
        `✅ *Safe Parameterized Query:*\n\`db.query("SELECT id, role FROM users WHERE email = $1 LIMIT 1", [input])\`\n` +
        `_(Driver binds input strictly as a literal string—syntax injection is impossible.)_`
      );
    }
  );

  reg(
    'xsslab',
    'Local DOM XSS sink analyzer & context-aware HTML sanitizer preview',
    'xsslab <html_or_payload>',
    async (ctx) => {
      const sample = getInputOrQuoted(ctx) || '<img src=x onerror=alert(1)>';
      const vectors: string[] = [];
      if (/<\s*script\b/i.test(sample)) vectors.push('<script> tag execution');
      if (/\bon[a-z]+\s*=/i.test(sample)) vectors.push('Inline DOM event handler (onerror/onload/etc.)');
      if (/javascript\s*:/i.test(sample)) vectors.push('javascript: pseudo-protocol URI');
      if (/<\s*(iframe|svg|object|embed|math)\b/i.test(sample)) vectors.push('Active embed/SVG vector');

      const escaped = sample
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

      await ctx.reply(
        `*🧪 XSS & DOM SANITIZER LAB*\n\n` +
        `• Input: \`${sample.slice(0, 120)}\`\n` +
        `• Vectors Spotted: *${vectors.length ? vectors.join(', ') : 'None (benign text)'}*\n\n` +
        `✅ *Entity-Escaped Output (Safe in HTML body):*\n\`${escaped.slice(0, 200)}\`\n\n` +
        `🛡️ *Hardening:* Use \`element.textContent\` or React JSX \`{val}\`, never \`innerHTML\`, and add \`Content-Security-Policy: default-src 'self'; object-src 'none'\`.`
      );
    }
  );

  reg(
    'cspgen',
    'Generate strict Content-Security-Policy & OWASP security headers',
    'cspgen [api_or_cdn_domain]',
    async (ctx) => {
      const extraDomain = ctx.args[0] ? normalizeDomain(ctx.args[0]) : '';
      const connectSrc = extraDomain ? `'self' https://${extraDomain}` : `'self'`;
      const csp = `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src ${connectSrc}; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; upgrade-insecure-requests;`;
      await ctx.reply(
        `*🔐 STRICT OWASP SECURITY HEADERS*\n\n` +
        `\`Content-Security-Policy: ${csp}\`\n` +
        `\`Strict-Transport-Security: max-age=31536000; includeSubDomains; preload\`\n` +
        `\`X-Content-Type-Options: nosniff\`\n` +
        `\`X-Frame-Options: DENY\`\n` +
        `\`Referrer-Policy: strict-origin-when-cross-origin\`\n` +
        `\`Permissions-Policy: camera=(), microphone=(), geolocation=()\``
      );
    }
  );

  reg(
    'urlunmask',
    'Trace URL redirect hops safely & strip tracking parameters',
    'urlunmask <https://url>',
    async (ctx) => {
      const raw = getInputOrQuoted(ctx);
      if (!raw || !/^https?:\/\//i.test(raw)) {
        await ctx.reply(`Usage: \`${ctx.prefix}urlunmask https://example.com/?utm_source=test\``);
        return;
      }
      let current = raw;
      const hops: string[] = [];
      try {
        for (let i = 0; i < 5; i += 1) {
          const parsed = new URL(current);
          if (isPrivateOrBlockedHost(parsed.hostname)) {
            await ctx.reply('Blocked private/loopback URL target for SSRF safety.');
            return;
          }
          hops.push(`${i + 1}. ${parsed.hostname}${parsed.pathname}`);
          const res = await fetch(current, {
            method: 'HEAD',
            redirect: 'manual',
            signal: AbortSignal.timeout(6000),
          });
          const loc = res.headers.get('location');
          if (res.status >= 300 && res.status < 400 && loc) {
            current = new URL(loc, current).toString();
          } else {
            break;
          }
        }
        const finalUrl = new URL(current);
        const trackingKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid', 'mc_cid', 'mc_eid'];
        trackingKeys.forEach((k) => finalUrl.searchParams.delete(k));
        const hasPunycode = finalUrl.hostname.includes('xn--');
        await ctx.reply(
          `*🔍 URL REDIRECT & TRACKER UNMASKER*\n\n` +
          `• Redirect Hops (${hops.length}):\n${hops.join('\n')}\n\n` +
          `• Final Host: \`${finalUrl.hostname}\`${hasPunycode ? ' ⚠️ Punycode/IDN!' : ''}\n` +
          `• Clean Tracker-Free URL:\n\`${finalUrl.toString()}\``
        );
      } catch (err) {
        await ctx.reply(`Could not inspect URL: ${err instanceof Error ? err.message : 'Network error'}`);
      }
    }
  );

  reg(
    'shield',
    'View & manage Anti-Crash Bug Shield & Anti-Ban defenses',
    'shield [on|off|autoblock on|autoblock off]',
    async (ctx) => {
      const store = ctx.store || getConfigStore(ctx.userId);
      const config = store.getConfig();
      const stats = store.getStats();
      const arg = ctx.rawArgs.trim().toLowerCase();

      if (arg === 'on' || arg === 'enable') {
        if (!ctx.isOwner) {
          await ctx.reply('Only the bot owner can configure shield settings.');
          return;
        }
        store.updateConfig({ antiBugShield: true, antiBanProtection: true });
        await ctx.reply('🛡️ *Anti-Bug Shield & Anti-Ban Protection ACTIVATED*\n\nMalicious crash codes (virtex/trava) and automated ban triggers are actively blocked.');
        return;
      }

      if (arg === 'off' || arg === 'disable') {
        if (!ctx.isOwner) {
          await ctx.reply('Only the bot owner can configure shield settings.');
          return;
        }
        store.updateConfig({ antiBugShield: false });
        await ctx.reply('⚠️ *Anti-Bug Shield DEACTIVATED*\n\nWhatsApp client is no longer protected against crash payloads.');
        return;
      }

      if (arg === 'autoblock on' || arg === 'autoblock enable') {
        if (!ctx.isOwner) {
          await ctx.reply('Only the bot owner can configure shield settings.');
          return;
        }
        store.updateConfig({ autoBlockBugSenders: true });
        await ctx.reply('🚫 *Auto-Block Bug Attackers ACTIVATED*\n\nSenders of crash codes will be instantly blocked.');
        return;
      }

      if (arg === 'autoblock off' || arg === 'autoblock disable') {
        if (!ctx.isOwner) {
          await ctx.reply('Only the bot owner can configure shield settings.');
          return;
        }
        store.updateConfig({ autoBlockBugSenders: false });
        await ctx.reply('ℹ️ *Auto-Block Bug Attackers DEACTIVATED*\n\nAttackers will be deflected and deleted from groups, but not automatically blocked.');
        return;
      }

      const pfx = ctx.prefix;
      const text = [
        `*🛡️ ${config.botName} CYBER DEFENSE SHIELD*`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `• *Anti-Bug (Trava Zap / Virtex) Shield:* ${config.antiBugShield ? '🟢 ACTIVE' : '🔴 DISABLED'}`,
        `• *Auto-Block Attackers:* ${config.autoBlockBugSenders ? '🟢 ACTIVE' : '⚪ OFF'}`,
        `• *Anti-Ban Outbound Engine:* ${config.antiBanProtection ? '🟢 ACTIVE' : '🔴 DISABLED'}`,
        `• *Humanized Typing & Voice Presence:* ${config.humanizedDelays ? '🟢 ON' : '⚪ OFF'}`,
        `• *Safe Pacing Interval:* ${config.safePacingDelayMs || 750}ms`,
        ``,
        `*📊 Defense Statistics:*`,
        `• Crash Payloads Intercepted: *${(stats.crashPayloadsBlocked || 0).toLocaleString()}*`,
        `• Anti-Ban Pacing Delays Applied: *${(stats.antiBanDelaysApplied || 0).toLocaleString()}*`,
        ``,
        `*ℹ️ Official Meta API vs Unofficial Companion:*`,
        `Meta Cloud API requires an official Meta Business Manager, per-message charges, and cannot use the mobile app. Companion Web bots connect over WhatsApp Web. Our Anti-Ban defense keeps your account safe by simulating natural human typing presence, anti-burst queuing, and safe broadcast pacing.`,
        ``,
        `*⚡ Quick Controls:*`,
        `• \`${pfx}shield on\` / \`${pfx}shield off\``,
        `• \`${pfx}shield autoblock on\` / \`${pfx}shield autoblock off\``,
        `• \`${pfx}antiban on\` / \`${pfx}antiban off\``,
        `• \`${pfx}inspectbug\` (reply to suspicious text to test it)`,
      ].join('\n');

      await ctx.reply(text);
    }
  );

  reg(
    'antibug',
    'Alias for .shield — Anti-crash protection',
    'antibug [on|off]',
    async (ctx) => {
      const arg = ctx.rawArgs.trim().toLowerCase();
      if (arg) {
        const store = ctx.store || getConfigStore(ctx.userId);
        const sub = arg === '1' || arg === 'on' ? 'on' : arg === '0' || arg === 'off' ? 'off' : arg;
        if (!ctx.isOwner) {
          await ctx.reply('Only the bot owner can configure shield settings.');
          return;
        }
        store.updateConfig({ antiBugShield: sub === 'on' });
        await ctx.reply(`🛡️ Anti-Bug Shield is now ${sub === 'on' ? 'ENABLED' : 'DISABLED'}.`);
        return;
      }
      await commandRegistry.get('shield')?.execute(ctx);
    }
  );

  reg(
    'antiban',
    'Configure Anti-Ban pacing and presence simulation',
    'antiban [on|off|pacing <ms>]',
    async (ctx) => {
      const arg = ctx.rawArgs.trim().toLowerCase();
      if (!arg) {
        await commandRegistry.get('shield')?.execute(ctx);
        return;
      }

      if (!ctx.isOwner) {
        await ctx.reply('Only the bot owner can configure anti-ban protection.');
        return;
      }

      const store = ctx.store || getConfigStore(ctx.userId);

      if (arg === 'on' || arg === 'enable') {
        store.updateConfig({ antiBanProtection: true, humanizedDelays: true });
        await ctx.reply('✅ Anti-Ban outbound pacing and humanized presence enabled.');
        return;
      }

      if (arg === 'off' || arg === 'disable') {
        store.updateConfig({ antiBanProtection: false });
        await ctx.reply('⚠️ Anti-Ban protection turned OFF (instant sending mode).');
        return;
      }

      const matchPacing = arg.match(/^pacing\s+(\d+)$/);
      if (matchPacing) {
        const ms = parseInt(matchPacing[1], 10);
        if (ms < 250 || ms > 5000) {
          await ctx.reply('Pacing delay must be between 250ms and 5000ms.');
          return;
        }
        store.updateConfig({ safePacingDelayMs: ms });
        await ctx.reply(`✅ Safe anti-ban pacing delay set to *${ms}ms*.`);
        return;
      }

      await ctx.reply(`Usage: \`${ctx.prefix}antiban on\`, \`${ctx.prefix}antiban off\`, or \`${ctx.prefix}antiban pacing 800\``);
    }
  );

  reg(
    'inspectbug',
    'Inspect a text or quoted message for malicious crash/virtex patterns',
    'inspectbug [or reply to message]',
    async (ctx) => {
      const raw = getInputOrQuoted(ctx);
      if (!raw) {
        await ctx.reply('Reply to a message or provide text: `.inspectbug <text>`');
        return;
      }

      const store = ctx.store || getConfigStore(ctx.userId);
      const textCheck = inspectTextPayload(raw);
      const isDangerous = Boolean(textCheck && textCheck.isCrash);

      const invisibleMatches = raw.match(/[\u200B-\u200D\uFEFF\u200E\u200F\u202A-\u202E\u2060-\u206F\u0000-\u0008\u000B\u000C\u000E-\u001F]/g);
      const zalgoMatches = raw.match(/[\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]/g);

      const report = [
        `*🔬 PAYLOAD & CRASH CODE INSPECTION REPORT*`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `• *Verdict:* ${isDangerous ? '🚨 MALICIOUS CRASH PAYLOAD DETECTED' : '✅ SAFE / BENIGN'}`,
        isDangerous ? `• *Threat Reason:* ${textCheck?.reason}` : '',
        isDangerous ? `• *Exploit Type:* ${textCheck?.type}` : '',
        `• Character Count: ${raw.length.toLocaleString()}`,
        `• Zero-Width / Invisible Chars: ${invisibleMatches ? invisibleMatches.length : 0}`,
        `• Stacked Zalgo Diacritics: ${zalgoMatches ? zalgoMatches.length : 0}`,
        `• Repetitive Overflow Test: ${/(.)\1{100,}/.test(raw) ? '⚠️ Warning' : 'Normal'}`,
        ``,
        isDangerous
          ? `🛡️ *Action:* If Anti-Bug Shield is enabled, ${store.getConfig().botName} automatically drops this payload before your WhatsApp client can crash.`
          : `This text does not exhibit WhatsApp freeze/trava zap characteristics.`,
      ]
        .filter(Boolean)
        .join('\n');

      await ctx.reply(report);
    }
  );
}

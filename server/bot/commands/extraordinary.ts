import crypto from 'crypto';
import QRCode from 'qrcode';
import { geminiService } from '../../ai/gemini.ts';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';
import { WHATSAPP_READ_MORE } from '../menuFormatter.ts';

// Per-user persistent in-memory workspace state (notes & tasks)
const userNotes = new Map<string, string[]>();
const userTodos = new Map<string, Array<{ text: string; done: boolean }>>();

function extractQuotedText(ctx: CommandContext): string {
  const quoted = ctx.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (!quoted) return '';
  return (
    quoted.conversation ||
    quoted.extendedTextMessage?.text ||
    quoted.imageMessage?.caption ||
    quoted.videoMessage?.caption ||
    ''
  );
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 8500): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'MARISEL-X-ULTRA/2.0',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from upstream service`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function deriveAes256Key(passphrase: string, salt: Buffer): Buffer {
  return crypto.pbkdf2Sync(passphrase, salt, 120000, 32, 'sha256');
}

function encryptMx256(passphrase: string, plaintext: string): string {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveAes256Key(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Match WebCrypto AES-GCM output where 16-byte tag is appended to ciphertext
  const combined = Buffer.concat([encrypted, tag]);
  return `MX256.${salt.toString('base64')}.${iv.toString('base64')}.${combined.toString('base64')}`;
}

function decryptMx256(passphrase: string, token: string): string {
  const parts = token.trim().split('.');
  if (parts.length !== 4 || parts[0] !== 'MX256') {
    throw new Error('Invalid MX256 token format.');
  }
  const salt = Buffer.from(parts[1], 'base64');
  const iv = Buffer.from(parts[2], 'base64');
  const combined = Buffer.from(parts[3], 'base64');
  if (combined.length < 17) {
    throw new Error('Corrupted ciphertext payload.');
  }
  const ciphertext = combined.subarray(0, combined.length - 16);
  const tag = combined.subarray(combined.length - 16);
  const key = deriveAes256Key(passphrase, salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

function parsePipeArgs(raw: string): string[] {
  return raw
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

const EXCUSES: Record<string, string[]> = {
  late: [
    'My router decided to run a 20-minute firmware update right when I was checking the route.',
    'A delivery courier blocked my driveway while asking for directions to the wrong street.',
    'My calendar synced in UTC instead of local time after an OS update—heading out right now.',
  ],
  meeting: [
    'I got pulled into an urgent client escalation on another line—can you drop the key action items here?',
    'Audio driver crashed mid-reboot; give me 5 minutes to hop back in.',
    'Overlapping review ran over time, joining shortly.',
  ],
  call: [
    'Cell signal dropped inside the elevator—can we switch to quick voice notes or text?',
    'I am in a loud transit area right now; drop what you need here and I will reply immediately.',
  ],
  work: [
    'Waiting on an upstream API/build dependency to clear before I push the final update.',
    'Double-checking edge cases so nothing breaks in production—sending it over shortly.',
  ],
};

const RIDDLES: Array<{ q: string; hint: string; a: string }> = [
  {
    q: 'I speak without a mouth and hear without ears. I have nobody, but I come alive with wind. What am I?',
    hint: 'Think of caves and canyons.',
    a: 'An echo',
  },
  {
    q: 'The more of me you take, the more you leave behind. What am I?',
    hint: 'You make them when walking.',
    a: 'Footsteps',
  },
  {
    q: 'I have cities, but no houses. I have mountains, but no trees. I have water, but no fish. What am I?',
    hint: 'Found in navigation apps and atlases.',
    a: 'A map',
  },
  {
    q: 'What can travel around the world while staying in a single corner?',
    hint: 'Used on mailed envelopes.',
    a: 'A postage stamp',
  },
  {
    q: 'I have keys that open no locks, space without a room, and you can enter yet never go outside. What am I?',
    hint: 'Right in front of programmers.',
    a: 'A keyboard',
  },
];

const REGEX_LIBRARY: Record<string, { pattern: string; flags: string; desc: string; sample: string }> = {
  email: {
    pattern: '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$',
    flags: 'i',
    desc: 'Standard RFC-like email address validation',
    sample: 'hello@marisel.dev',
  },
  phone: {
    pattern: '^\\+?[1-9]\\d{7,14}$',
    flags: '',
    desc: 'International E.164 phone number (8 to 15 digits)',
    sample: '+233595866608',
  },
  url: {
    pattern: '^https?:\\/\\/(?:[\\w-]+\\.)+[a-zA-Z]{2,}(?:\\/[^\\s]*)?$',
    flags: 'i',
    desc: 'HTTP or HTTPS web URL with domain and optional path',
    sample: 'https://api.example.com/v1/status',
  },
  ipv4: {
    pattern: '^(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)$',
    flags: '',
    desc: 'Strict IPv4 dotted-quad address (0.0.0.0 - 255.255.255.255)',
    sample: '192.168.1.1',
  },
  password: {
    pattern: '^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^A-Za-z0-9]).{12,}$',
    flags: '',
    desc: 'Strong password: 12+ chars with upper, lower, digit, symbol',
    sample: 'Str0ng!Pass#2026',
  },
  date: {
    pattern: '^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$',
    flags: '',
    desc: 'ISO-8601 date format YYYY-MM-DD',
    sample: '2026-12-02',
  },
  slug: {
    pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    flags: '',
    desc: 'URL-safe kebab-case slug',
    sample: 'marisel-x-ultra',
  },
  jwt: {
    pattern: '^[A-Za-z0-9-_]+\\.[A-Za-z0-9-_]+\\.[A-Za-z0-9-_]+$',
    flags: '',
    desc: '3-segment JSON Web Token structure',
    sample: 'eyJhbGci.eyJzdWIi.SflKxwRJ',
  },
  hex: {
    pattern: '^#?(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$',
    flags: '',
    desc: 'CSS hex color code (#RGB, #RRGGBB, #RRGGBBAA)',
    sample: '#10B981',
  },
};

export function registerExtraordinaryCommands(): void {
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
      category: 'Automation & Plugins',
      description,
      usage,
      ownerOnly: false,
      cooldownSec: options.cooldownSec ?? 2,
      execute: async (ctx) => {
        await fn(ctx);
      },
    });
  };

  // =========================================================
  // 1. LAZY-PERSON AI & EXECUTIVE PRODUCTIVITY PLUGINS
  // =========================================================

  reg('tldr', 'Summarize any long message or replied chat into 3 bullets', 'tldr <text or reply>', async (ctx) => {
    const source = ctx.rawArgs.trim() || extractQuotedText(ctx);
    if (!source || source.length < 20) {
      await ctx.reply(`Reply to a long message with \`${ctx.prefix}tldr\` or pass text after it.`);
      return;
    }
    try {
      if (ctx.config.aiEnabled && geminiService.isConfigured()) {
        const replyText = await geminiService.generateReply(
          `${ctx.chatJid}:tldr`,
          `Summarize this into exactly 3 ultra-concise bullet points with the core takeaway:\n\n${source.slice(0, 4000)}`,
          {
            useContext: false,
            systemInstruction: 'You are an executive summarizer. Reply ONLY with 3 crisp bullets.',
          }
        );
        await ctx.reply(`*⚡ TL;DR BRIEFING*\n\n${replyText}`);
        return;
      }
    } catch {
      // Fall through to deterministic extractive summary
    }
    const sentences = source
      .replace(/\s+/g, ' ')
      .split(/(?<=[.!?])\s+/)
      .filter((s) => s.length > 10);
    const picked = sentences.slice(0, 3);
    const out = (picked.length > 0 ? picked : [source.slice(0, 180)])
      .map((s) => `• ${s}`)
      .join('\n');
    await ctx.reply(`*⚡ TL;DR SUMMARY*\n\n${out}`);
  }, { aliases: ['summarize', 'brief'] });

  reg('replydraft', 'Auto-draft a WhatsApp reply in your chosen tone', 'replydraft <polite|pro|short|witty> <message or reply>', async (ctx) => {
    const toneArg = (ctx.args[0] || '').toLowerCase();
    const validTones = new Set(['polite', 'pro', 'short', 'witty']);
    const tone = validTones.has(toneArg) ? toneArg : 'pro';
    const body = validTones.has(toneArg)
      ? ctx.args.slice(1).join(' ').trim() || extractQuotedText(ctx)
      : ctx.rawArgs.trim() || extractQuotedText(ctx);

    if (!body) {
      await ctx.reply(`Usage: \`${ctx.prefix}replydraft polite Hey can we move our call to tomorrow?\` (or reply to a message)`);
      return;
    }

    try {
      if (ctx.config.aiEnabled && geminiService.isConfigured()) {
        const replyText = await geminiService.generateReply(
          `${ctx.chatJid}:replydraft`,
          `Draft a ready-to-send WhatsApp reply in a ${tone} tone to this message:\n"${body.slice(0, 1500)}"`,
          {
            useContext: false,
            systemInstruction: 'Return only the ready-to-send reply text without quotes or explanations.',
          }
        );
        await ctx.reply(`*✍️ READY REPLY (${tone.toUpperCase()})*\n\n${replyText}`);
        return;
      }
    } catch {
      // Deterministic template fallback
    }

    const templates: Record<string, string> = {
      polite: `Thanks so much for reaching out! I got your message ("${body.slice(0, 60)}"). Let me review this right away and get back to you shortly.`,
      pro: `Received—thank you. I will look into "${body.slice(0, 60)}" and follow up with an update shortly.`,
      short: `Got it, thanks! Checking on this now and will update you soon.`,
      witty: `Message received loud and clear! Putting my best brain cells on "${body.slice(0, 45)}"—be right back.`,
    };
    await ctx.reply(`*✍️ READY REPLY (${tone.toUpperCase()})*\n\n${templates[tone]}`);
  }, { aliases: ['lazyreply', 'autodraft'] });

  reg('excuse', 'Generate a believable instant excuse for any situation', 'excuse [late|meeting|call|work]', async (ctx) => {
    const key = (ctx.args[0] || 'late').toLowerCase();
    const pool = EXCUSES[key] || Object.values(EXCUSES).flat();
    const choice = pool[crypto.randomInt(0, pool.length)];
    await ctx.reply(`*🎭 INSTANT EXCUSE (${key.toUpperCase()})*\n\n"${choice}"`);
  });

  reg('invoice', 'Generate a clean WhatsApp invoice & receipt ID', 'invoice <client> | <service> | <amount>', async (ctx) => {
    const parts = parsePipeArgs(ctx.rawArgs);
    if (parts.length < 3) {
      await ctx.reply(`Usage: \`${ctx.prefix}invoice Acme Corp | Bot Automation Setup | $250\``);
      return;
    }
    const [client, service, amount] = parts;
    const invId = `INV-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const issued = new Date().toISOString().slice(0, 10);
    await ctx.reply(
      `┏━━『 *OFFICIAL INVOICE* 』\n` +
      `┃ 🧾 *ID*      : ${invId}\n` +
      `┃ 📅 *DATE*    : ${issued}\n` +
      `┃ 👤 *CLIENT*  : ${client}\n` +
      `┃ 🛠️ *ITEM*    : ${service}\n` +
      `┃ 💰 *TOTAL*   : *${amount}*\n` +
      `┃ 📌 *STATUS*  : PENDING PAYMENT\n` +
      `┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `_Generated by ${ctx.config.botName}_`
    );
  });

  reg('pitch', 'Create a crisp 30-second elevator bio or resume pitch', 'pitch <role> | <skills>', async (ctx) => {
    const [role, skills] = parsePipeArgs(ctx.rawArgs);
    if (!role) {
      await ctx.reply(`Usage: \`${ctx.prefix}pitch Full-Stack Engineer | TypeScript, React, Node.js, AI\``);
      return;
    }
    await ctx.reply(
      `*🚀 30-SECOND ELEVATOR PITCH*\n\n` +
      `Hi, I am a *${role}* specializing in ${skills || 'modern high-impact execution'}. ` +
      `I focus on turning complex bottlenecks into fast, reliable, scalable systems that save teams hours every week. ` +
      `If you need someone who ships cleanly from idea to production, let's connect.`
    );
  });

  reg('emaildraft', 'Draft a complete professional email template', 'emaildraft <recipient> | <topic>', async (ctx) => {
    const [recipient, topic] = parsePipeArgs(ctx.rawArgs);
    if (!recipient || !topic) {
      await ctx.reply(`Usage: \`${ctx.prefix}emaildraft Sarah | Partnership Proposal for Q2\``);
      return;
    }
    await ctx.reply(
      `*📧 EMAIL DRAFT*\n\n` +
      `*Subject:* ${topic}\n\n` +
      `Hi ${recipient},\n\n` +
      `I hope your week is going well. I am reaching out regarding *${topic}*.\n\n` +
      `I have put together a clear plan to move forward efficiently and would love to align on next steps at your convenience. Please let me know a time that works best for a quick sync.\n\n` +
      `Best regards,\n${ctx.pushName || ctx.config.ownerName}`
    );
  });

  reg('note', 'Save, list, delete, or clear personal quick notes', 'note <add text | list | del # | clear>', async (ctx) => {
    const sub = (ctx.args[0] || 'list').toLowerCase();
    const rest = ctx.args.slice(1).join(' ').trim();
    const key = ctx.senderPhone || ctx.senderJid;
    const notes = userNotes.get(key) || [];

    if (sub === 'add') {
      if (!rest) {
        await ctx.reply(`Usage: \`${ctx.prefix}note add Buy domain tomorrow\``);
        return;
      }
      notes.push(rest);
      userNotes.set(key, notes);
      await ctx.reply(`📝 Saved note #${notes.length}: "${rest}"`);
      return;
    }
    if (sub === 'del' || sub === 'delete') {
      const idx = Number.parseInt(rest, 10) - 1;
      if (!Number.isInteger(idx) || idx < 0 || idx >= notes.length) {
        await ctx.reply(`Provide a valid note number (1-${Math.max(1, notes.length)}).`);
        return;
      }
      const [removed] = notes.splice(idx, 1);
      userNotes.set(key, notes);
      await ctx.reply(`🗑️ Deleted note: "${removed}"`);
      return;
    }
    if (sub === 'clear') {
      userNotes.delete(key);
      await ctx.reply('🧹 Cleared all your saved notes.');
      return;
    }
    if (notes.length === 0) {
      await ctx.reply(`You have no notes yet. Add one with \`${ctx.prefix}note add <text>\`.`);
      return;
    }
    await ctx.reply(`*📓 YOUR SAVED NOTES (${notes.length})*\n\n${notes.map((n, i) => `${i + 1}. ${n}`).join('\n')}`);
  });

  reg('todo', 'Interactive personal checklist inside WhatsApp', 'todo <add task | done # | list | clear>', async (ctx) => {
    const sub = (ctx.args[0] || 'list').toLowerCase();
    const rest = ctx.args.slice(1).join(' ').trim();
    const key = ctx.senderPhone || ctx.senderJid;
    const items = userTodos.get(key) || [];

    if (sub === 'add') {
      if (!rest) {
        await ctx.reply(`Usage: \`${ctx.prefix}todo add Deploy bot update\``);
        return;
      }
      items.push({ text: rest, done: false });
      userTodos.set(key, items);
      await ctx.reply(`✅ Added task #${items.length}: ${rest}`);
      return;
    }
    if (sub === 'done' || sub === 'check') {
      const idx = Number.parseInt(rest, 10) - 1;
      if (!Number.isInteger(idx) || idx < 0 || idx >= items.length) {
        await ctx.reply(`Provide a valid task number (1-${Math.max(1, items.length)}).`);
        return;
      }
      items[idx].done = !items[idx].done;
      userTodos.set(key, items);
      await ctx.reply(`${items[idx].done ? '☑️ Completed' : '⬜ Reopened'}: ${items[idx].text}`);
      return;
    }
    if (sub === 'clear') {
      userTodos.delete(key);
      await ctx.reply('🧹 Cleared your checklist.');
      return;
    }
    if (items.length === 0) {
      await ctx.reply(`Checklist empty. Add tasks with \`${ctx.prefix}todo add <task>\`.`);
      return;
    }
    const listText = items
      .map((t, i) => `${i + 1}. ${t.done ? '✅' : '⬜'} ${t.text}`)
      .join('\n');
    await ctx.reply(`*📋 YOUR CHECKLIST*\n\n${listText}`);
  });

  reg('timer', 'Start a live second-precision countdown alert in chat', 'timer <seconds> [label]', async (ctx) => {
    const sec = Number.parseInt(ctx.args[0] || '', 10);
    if (!Number.isFinite(sec) || sec < 3 || sec > 3600) {
      await ctx.reply(`Usage: \`${ctx.prefix}timer 30 Tea is ready\` (between 3 and 3600 seconds)`);
      return;
    }
    const label = ctx.args.slice(1).join(' ').trim() || 'Countdown finished';
    await ctx.reply(`⏱️ Timer started for *${sec}s* — "${label}". I will ping this chat when time is up.`);
    setTimeout(() => {
      void ctx.sendToChat(
        ctx.chatJid,
        { text: `⏰ *TIMER COMPLETE (${sec}s)*\n${label}` },
        ctx.msg
      ).catch(() => {});
    }, sec * 1000);
  });

  reg('pomodoro', 'Start a deep-work Pomodoro focus session alert', 'pomodoro [minutes] [task]', async (ctx) => {
    const mins = Math.min(90, Math.max(1, Number.parseInt(ctx.args[0] || '25', 10) || 25));
    const task = Number.isNaN(Number.parseInt(ctx.args[0] || '', 10))
      ? ctx.rawArgs.trim() || 'Deep Work'
      : ctx.args.slice(1).join(' ').trim() || 'Deep Work';
    await ctx.reply(`🍅 *Pomodoro Started:* ${mins} min focus block for *${task}*. Stay locked in!`);
    setTimeout(() => {
      void ctx.sendToChat(
        ctx.chatJid,
        { text: `🍅 *POMODORO COMPLETE!*\nGreat job finishing *${mins}m* on: *${task}*. Take a 5-minute break.` },
        ctx.msg
      ).catch(() => {});
    }, mins * 60 * 1000);
  });

  reg('decide', 'Weighted smart decision maker for indecisive moments', 'decide <opt1> | <opt2> | <opt3>', async (ctx) => {
    const opts = parsePipeArgs(ctx.rawArgs);
    if (opts.length < 2) {
      await ctx.reply(`Usage: \`${ctx.prefix}decide Pizza | Shawarma | Tacos\``);
      return;
    }
    const pick = opts[crypto.randomInt(0, opts.length)];
    const confidence = 78 + crypto.randomInt(0, 21);
    await ctx.reply(
      `*🎯 SMART DECISION ENGINE*\n\n` +
      `Options: ${opts.join(' · ')}\n` +
      `Winner: *${pick}*\n` +
      `Confidence: *${confidence}%*`
    );
  });

  reg('agenda', 'Build a time-boxed meeting agenda automatically', 'agenda <topic> | <total_mins>', async (ctx) => {
    const [topic, rawMins] = parsePipeArgs(ctx.rawArgs);
    if (!topic) {
      await ctx.reply(`Usage: \`${ctx.prefix}agenda Q2 Product Launch | 45\``);
      return;
    }
    const total = Math.max(15, Number.parseInt(rawMins || '30', 10) || 30);
    const intro = Math.max(3, Math.round(total * 0.15));
    const core = Math.max(5, Math.round(total * 0.5));
    const blockers = Math.max(4, Math.round(total * 0.2));
    const wrap = Math.max(3, total - intro - core - blockers);
    await ctx.reply(
      `*🗓️ MEETING AGENDA: ${topic.toUpperCase()} (${total}m)*\n\n` +
      `1. Context & Goal Alignment — *${intro}m*\n` +
      `2. Core Deep Dive: ${topic} — *${core}m*\n` +
      `3. Risks, Blockers & Trade-offs — *${blockers}m*\n` +
      `4. Action Owners & Deadlines — *${wrap}m*`
    );
  });

  reg('standup', 'Format a clean daily engineering or team standup', 'standup <yesterday> | <today> | [blocker]', async (ctx) => {
    const [yesterday, today, blocker] = parsePipeArgs(ctx.rawArgs);
    if (!yesterday || !today) {
      await ctx.reply(`Usage: \`${ctx.prefix}standup Shipped auth API | Building media cache | None\``);
      return;
    }
    await ctx.reply(
      `*📌 DAILY STANDUP (${new Date().toISOString().slice(0, 10)})*\n\n` +
      `• *Yesterday:* ${yesterday}\n` +
      `• *Today:* ${today}\n` +
      `• *Blockers:* ${blocker || 'None — smooth sailing'}`
    );
  });

  reg('roastme', 'Playful lighthearted comedy roast for group chats', 'roastme [name]', async (ctx) => {
    const target = ctx.rawArgs.trim() || ctx.pushName || 'friend';
    const lines = [
      `${target} has the kind of confidence usually reserved for people who push a "Pull" door three times.`,
      `${target} brings everyone so much joy... mostly right when they finally stop typing a 6-paragraph voice-note explanation.`,
      `Even Google Autocomplete pauses when ${target} starts typing.`,
      `${target}'s battery stays at 3% all day just to feel the adrenaline rush.`,
    ];
    await ctx.reply(`🔥 ${lines[crypto.randomInt(0, lines.length)]}`);
  });

  reg('hype', 'Send an instant confidence boost / hype message', 'hype [name]', async (ctx) => {
    const target = ctx.rawArgs.trim() || ctx.pushName || 'Legend';
    const lines = [
      `${target}, you are operating three steps ahead of the room today. Keep shipping!`,
      `Reminder for ${target}: your consistency beats everyone else's excuses. Lock in!`,
      `${target} is quietly building something massive—respect the craft!`,
    ];
    await ctx.reply(`⚡ ${lines[crypto.randomInt(0, lines.length)]}`);
  });

  reg('ship', 'Deterministic compatibility score between two names', 'ship <name1> | <name2>', async (ctx) => {
    const [a, b] = parsePipeArgs(ctx.rawArgs);
    if (!a || !b) {
      await ctx.reply(`Usage: \`${ctx.prefix}ship Alex | Jordan\``);
      return;
    }
    const seed = crypto
      .createHash('sha256')
      .update([a.toLowerCase(), b.toLowerCase()].sort().join('::'))
      .digest();
    const score = seed[0] % 101;
    const filled = Math.round(score / 10);
    const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);
    const verdict =
      score >= 85
        ? 'Cosmic Power Duo'
        : score >= 65
          ? 'Strong Chemistry'
          : score >= 40
            ? 'Interesting Dynamic'
            : 'Better as Rivals';
    await ctx.reply(`*💘 COMPATIBILITY METER*\n\n*${a}* × *${b}*\n\`[${bar}] ${score}%\`\nVerdict: *${verdict}*`);
  });

  reg('riddle', 'Get a brain-teaser riddle with tap-to-reveal answer', 'riddle', async (ctx) => {
    const r = RIDDLES[crypto.randomInt(0, RIDDLES.length)];
    await ctx.reply(
      `*🧠 RIDDLE CHALLENGE*\n\n${r.q}\n\n_Hint: ${r.hint}_${WHATSAPP_READ_MORE}\n\n*Answer:* ${r.a}`
    );
  });

  reg('trivia', 'Fetch a live trivia challenge question', 'trivia', async (ctx) => {
    try {
      const data = await fetchJsonSafe<{
        results?: Array<{
          category: string;
          difficulty: string;
          question: string;
          correct_answer: string;
          incorrect_answers: string[];
        }>;
      }>('https://opentdb.com/api.php?amount=1&type=multiple');
      const item = data.results?.[0];
      if (!item) throw new Error('No question');
      const decode = (s: string) =>
        s
          .replace(/&quot;/g, '"')
          .replace(/&#039;/g, "'")
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>');
      const opts = [...item.incorrect_answers, item.correct_answer]
        .map(decode)
        .sort(() => Math.random() - 0.5);
      await ctx.reply(
        `*🎯 LIVE TRIVIA (${item.difficulty.toUpperCase()})*\n` +
        `Category: ${decode(item.category)}\n\n` +
        `${decode(item.question)}\n\n` +
        opts.map((o, idx) => `${String.fromCharCode(65 + idx)}. ${o}`).join('\n') +
        `${WHATSAPP_READ_MORE}\n*Correct Answer:* ${decode(item.correct_answer)}`
      );
    } catch {
      await ctx.reply('Live trivia service is busy right now. Try again in a moment!');
    }
  });

  reg('anime', 'Look up live anime score, episodes & synopsis', 'anime <title>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    if (!q) {
      await ctx.reply(`Usage: \`${ctx.prefix}anime Solo Leveling\``);
      return;
    }
    try {
      const res = await fetchJsonSafe<{
        data?: Array<{
          title: string;
          score?: number;
          episodes?: number;
          status?: string;
          year?: number;
          synopsis?: string;
        }>;
      }>(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(q)}&limit=1`);
      const a = res.data?.[0];
      if (!a) {
        await ctx.reply(`No anime found matching "${q}".`);
        return;
      }
      await ctx.reply(
        `*🎌 ${a.title}*\n` +
        `⭐ Score: ${a.score ?? 'N/A'} | 📺 Episodes: ${a.episodes ?? '?'} | ${a.status ?? ''}\n\n` +
        `${(a.synopsis || 'No synopsis available.').slice(0, 420)}...`
      );
    } catch {
      await ctx.reply('Unable to reach anime index right now.');
    }
  });

  // =========================================================
  // 2. RICH WHATSAPP MEDIA & VISUAL CARD PLUGINS
  // =========================================================

  reg('qrimg', 'Send a scannable QR code PNG directly in WhatsApp', 'qrimg <url or text>', async (ctx) => {
    const payload = ctx.rawArgs.trim();
    if (!payload) {
      await ctx.reply(`Usage: \`${ctx.prefix}qrimg https://example.com\``);
      return;
    }
    const png = await QRCode.toBuffer(payload, { width: 512, margin: 2 });
    await ctx.sendToChat(ctx.chatJid, {
      image: png,
      caption: `*📲 QR CODE GENERATED*\nPayload: \`${payload.slice(0, 120)}\``,
    }, ctx.msg);
  }, { aliases: ['qrcode', 'makeqr'] });

  reg('wifiqr', 'Send a Wi-Fi auto-connect QR PNG image to chat', 'wifiqr <ssid> | <password> | [WPA]', async (ctx) => {
    const [ssid, pass = '', auth = 'WPA'] = parsePipeArgs(ctx.rawArgs);
    if (!ssid) {
      await ctx.reply(`Usage: \`${ctx.prefix}wifiqr MyWiFi | MyPass123 | WPA\``);
      return;
    }
    const wifiStr = `WIFI:S:${ssid};T:${auth.toUpperCase()};P:${pass};;`;
    const png = await QRCode.toBuffer(wifiStr, { width: 512, margin: 2 });
    await ctx.sendToChat(ctx.chatJid, {
      image: png,
      caption: `*📶 WI-FI AUTO-JOIN QR*\nNetwork: *${ssid}* (${auth.toUpperCase()})\nScan with any camera to connect immediately.`,
    }, ctx.msg);
  });

  reg('readmore', 'Create a WhatsApp Read-More expandable message', 'readmore <visible teaser> | <hidden text>', async (ctx) => {
    const [top, bottom] = parsePipeArgs(ctx.rawArgs);
    if (!top || !bottom) {
      await ctx.reply(`Usage: \`${ctx.prefix}readmore Tap below to see the secret | Surprise!\``);
      return;
    }
    await ctx.reply(`${top}${WHATSAPP_READ_MORE}\n${bottom}`);
  });

  reg('spoiler', 'Hide a secret behind an expandable WhatsApp spoiler', 'spoiler <title> | <secret>', async (ctx) => {
    const [title, secret] = parsePipeArgs(ctx.rawArgs);
    if (!title || !secret) {
      await ctx.reply(`Usage: \`${ctx.prefix}spoiler Movie Ending | Hero survives\``);
      return;
    }
    await ctx.reply(`*🔒 SPOILER: ${title}*\nTap Read More only if you want to see it:${WHATSAPP_READ_MORE}\n\n${secret}`);
  });

  reg('progressbar', 'Render a clean visual progress telemetry bar', 'progressbar <percent> [label]', async (ctx) => {
    const pct = Math.min(100, Math.max(0, Number.parseInt(ctx.args[0] || '50', 10) || 50));
    const label = ctx.args.slice(1).join(' ').trim() || 'Progress';
    const blocks = Math.round(pct / 5);
    const bar = '█'.repeat(blocks) + '░'.repeat(20 - blocks);
    await ctx.reply(`*📊 ${label.toUpperCase()}*\n\`[${bar}] ${pct}%\``);
  });

  reg('quotebox', 'Format any quote in a sleek typographic frame', 'quotebox <author> | <quote>', async (ctx) => {
    const [author, quote] = parsePipeArgs(ctx.rawArgs);
    if (!author || !quote) {
      await ctx.reply(`Usage: \`${ctx.prefix}quotebox Marcus Aurelius | Waste no more time arguing what a good person should be. Be one.\``);
      return;
    }
    await ctx.reply(
      `┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `┃ “${quote}”\n` +
      `┃\n` +
      `┃ — *${author}*\n` +
      `┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━`
    );
  });

  reg('pollcard', 'Create an instant native WhatsApp interactive poll', 'pollcard <question> | <opt1> | <opt2> [| opt3...]', async (ctx) => {
    const parts = parsePipeArgs(ctx.rawArgs);
    if (parts.length < 3) {
      await ctx.reply(`Usage: \`${ctx.prefix}pollcard Best language? | TypeScript | Python | Rust\``);
      return;
    }
    const [question, ...options] = parts;
    await ctx.sendToChat(ctx.chatJid, {
      poll: {
        name: question,
        values: options.slice(0, 12),
        selectableCount: 1,
      },
    });
  });

  reg('banner', 'Render text inside a sleek architectural box banner', 'banner <text>', async (ctx) => {
    const txt = ctx.rawArgs.trim().toUpperCase();
    if (!txt) {
      await ctx.reply(`Usage: \`${ctx.prefix}banner MARISEL ULTRA\``);
      return;
    }
    const line = '═'.repeat(Math.min(34, txt.length + 4));
    await ctx.reply(`\`\`\`\n╔${line}╗\n║  ${txt.slice(0, 30)}  ║\n╚${line}╝\n\`\`\``);
  });

  reg('countdown', 'Calculate exact days, hours & minutes to a future date', 'countdown <YYYY-MM-DD> [event]', async (ctx) => {
    const dateStr = ctx.args[0];
    if (!dateStr) {
      await ctx.reply(`Usage: \`${ctx.prefix}countdown 2027-01-01 New Year\``);
      return;
    }
    const target = Date.parse(dateStr);
    if (!Number.isFinite(target)) {
      await ctx.reply('Provide a valid date like `2027-01-01`.');
      return;
    }
    const diff = target - Date.now();
    const label = ctx.args.slice(1).join(' ').trim() || dateStr;
    if (diff <= 0) {
      await ctx.reply(`🎉 *${label}* has already arrived!`);
      return;
    }
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    await ctx.reply(`*⏳ COUNTDOWN: ${label.toUpperCase()}*\n\n*${days}* days · *${hours}* hours · *${mins}* minutes remaining.`);
  });

  // =========================================================
  // 3. LAZY DEVELOPER & AUTOMATION GENERATORS
  // =========================================================

  reg('sqlgen', 'Generate clean parameterized SQL from plain English', 'sqlgen <description>', async (ctx) => {
    const desc = ctx.rawArgs.trim();
    if (!desc) {
      await ctx.reply(`Usage: \`${ctx.prefix}sqlgen top 10 users by order total in last 30 days\``);
      return;
    }
    try {
      if (ctx.config.aiEnabled && geminiService.isConfigured()) {
        const replyText = await geminiService.generateReply(
          `${ctx.chatJid}:sqlgen`,
          `Write clean PostgreSQL SQL for: ${desc}`,
          {
            useContext: false,
            systemInstruction: 'Output a clean parameterized SQL snippet plus a 1-line index tip.',
          }
        );
        await ctx.reply(replyText);
        return;
      }
    } catch {
      // Fallback
    }
    await ctx.reply(
      `\`\`\`sql\n-- Query template for: ${desc}\nSELECT id, created_at, status\nFROM records\nWHERE created_at >= NOW() - INTERVAL '30 days'\nORDER BY created_at DESC\nLIMIT 25;\n\`\`\``
    );
  });

  reg('regex', 'Instant battle-tested RegExp patterns with examples', 'regex <email|phone|url|ipv4|password|date|slug|jwt|hex>', async (ctx) => {
    const key = (ctx.args[0] || '').toLowerCase();
    const entry = REGEX_LIBRARY[key];
    if (!entry) {
      await ctx.reply(`Available patterns: \`${Object.keys(REGEX_LIBRARY).join('`, `')}\`\nExample: \`${ctx.prefix}regex email\``);
      return;
    }
    await ctx.reply(
      `*🧩 REGEX: ${key.toUpperCase()}*\n` +
      `Pattern: \`/${entry.pattern}/${entry.flags}\`\n` +
      `Purpose: ${entry.desc}\n` +
      `Matches: \`${entry.sample}\``
    );
  });

  reg('cron', 'Translate plain schedule phrases or inspect cron syntax', 'cron <every 5m | hourly | daily 9am | weekdays | 0 9 * * 1-5>', async (ctx) => {
    const q = ctx.rawArgs.trim().toLowerCase();
    if (!q) {
      await ctx.reply(`Usage: \`${ctx.prefix}cron every 5m\` or \`${ctx.prefix}cron weekdays 9am\``);
      return;
    }
    const presets: Array<[RegExp, string, string]> = [
      [/every\s*(\d+)\s*m/, '*/$1 * * * *', 'Runs every $1 minute(s)'],
      [/hourly|every hour/, '0 * * * *', 'Runs at minute 0 of every hour'],
      [/midnight|daily/, '0 0 * * *', 'Runs once daily at 00:00 UTC'],
      [/weekday/, '0 9 * * 1-5', 'Runs Monday–Friday at 09:00 UTC'],
      [/weekly|sunday/, '0 0 * * 0', 'Runs every Sunday at 00:00 UTC'],
      [/monthly/, '0 0 1 * *', 'Runs on the 1st of every month at 00:00 UTC'],
    ];
    for (const [re, expr, explain] of presets) {
      const m = q.match(re);
      if (m) {
        const finalExpr = expr.replace('$1', m[1] || '5');
        const finalExplain = explain.replace('$1', m[1] || '5');
        await ctx.reply(`*⏰ CRON BUILDER*\nExpression: \`${finalExpr}\`\nSchedule: ${finalExplain}`);
        return;
      }
    }
    const fields = q.split(/\s+/);
    if (fields.length === 5) {
      await ctx.reply(
        `*⏰ CRON INSPECTOR*\n\`${fields.join(' ')}\`\n` +
        `• Minute: \`${fields[0]}\`\n• Hour: \`${fields[1]}\`\n• Day(Mo): \`${fields[2]}\`\n• Month: \`${fields[3]}\`\n• Weekday: \`${fields[4]}\``
      );
      return;
    }
    await ctx.reply(`Try \`every 15m\`, \`hourly\`, \`daily\`, \`weekdays\`, or a 5-part cron expression.`);
  });

  reg('commitmsg', 'Format a clean Conventional Commit message', 'commitmsg <feat|fix|chore|docs> <scope>: <summary>', async (ctx) => {
    const text = ctx.rawArgs.trim();
    if (!text) {
      await ctx.reply(`Usage: \`${ctx.prefix}commitmsg feat media: add resilient audio proxy stream\``);
      return;
    }
    const type = (ctx.args[0] || 'feat').toLowerCase();
    const rest = ctx.args.slice(1).join(' ').trim() || text;
    await ctx.reply(`\`\`\`\n${type}: ${rest}\n\`\`\``);
  });

  reg('dockerfile', 'Generate a production multi-stage Dockerfile template', 'dockerfile <node|python|go|nextjs>', async (ctx) => {
    const stack = (ctx.args[0] || 'node').toLowerCase();
    const templates: Record<string, string> = {
      node: `FROM node:22-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY . .\nEXPOSE 3000\nCMD ["npm", "start"]`,
      python: `FROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY . .\nCMD ["python", "main.py"]`,
      go: `FROM golang:1.23-alpine AS build\nWORKDIR /src\nCOPY . .\nRUN go build -o /app/server .\nFROM alpine:3.20\nCOPY --from=build /app/server /server\nCMD ["/server"]`,
      nextjs: `FROM node:22-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build\nEXPOSE 3000\nCMD ["npm", "start"]`,
    };
    const body = templates[stack];
    if (!body) {
      await ctx.reply(`Supported stacks: \`node\`, \`python\`, \`go\`, \`nextjs\``);
      return;
    }
    await ctx.reply(`*🐳 DOCKERFILE (${stack.toUpperCase()})*\n\`\`\`dockerfile\n${body}\n\`\`\``);
  });

  reg('gitignore', 'Generate a clean .gitignore template for your stack', 'gitignore <node|python|react|android>', async (ctx) => {
    const stack = (ctx.args[0] || 'node').toLowerCase();
    const maps: Record<string, string> = {
      node: 'node_modules/\ndist/\n.env\n.env.local\n*.log\ncoverage/',
      python: '__pycache__/\n*.py[cod]\n.venv/\nvenv/\n.env\ndist/\n*.egg-info/',
      react: 'node_modules/\ndist/\nbuild/\n.env*\n*.local\n.DS_Store',
      android: '*.apk\n*.aab\n.gradle/\nlocal.properties\nbuild/\n.idea/',
    };
    const out = maps[stack];
    if (!out) {
      await ctx.reply(`Supported stacks: \`node\`, \`python\`, \`react\`, \`android\``);
      return;
    }
    await ctx.reply(`*📁 .GITIGNORE (${stack.toUpperCase()})*\n\`\`\`\n${out}\n\`\`\``);
  });

  reg('readme', 'Generate a clean GitHub README.md skeleton', 'readme <project> | <description>', async (ctx) => {
    const [proj, desc] = parsePipeArgs(ctx.rawArgs);
    if (!proj) {
      await ctx.reply(`Usage: \`${ctx.prefix}readme MariselBot | Multi-Device WhatsApp Automation Platform\``);
      return;
    }
    await ctx.reply(
      `\`\`\`markdown\n# ${proj}\n\n${desc || 'Fast, modular automation toolkit.'}\n\n## Quick Start\n\`\`\`bash\nnpm install\nnpm run dev\n\`\`\`\n\n## License\nMIT\n\`\`\``
    );
  });

  reg('apikey', 'Generate a cryptographically random API secret key', 'apikey [prefix]', async (ctx) => {
    const prefix = (ctx.args[0] || 'mx_live').replace(/[^a-zA-Z0-9_-]/g, '');
    const key = `${prefix}_${crypto.randomBytes(24).toString('base64url')}`;
    await ctx.reply(`*🔑 GENERATED API KEY*\n\`${key}\`\n_Generated locally via CSPRNG; never logged._`);
  });

  reg('uuidbatch', 'Generate a clean batch of RFC-4122 v4 UUIDs', 'uuidbatch [count 1-20]', async (ctx) => {
    const count = Math.min(20, Math.max(1, Number.parseInt(ctx.args[0] || '5', 10) || 5));
    const list = Array.from({ length: count }, () => crypto.randomUUID()).join('\n');
    await ctx.reply(`*🆔 ${count}× UUID v4*\n\`\`\`\n${list}\n\`\`\``);
  });

  // =========================================================
  // 4. DEFENSIVE CYBER, AUDIT & NETWORK INSPECTION PLUGINS
  // =========================================================

  reg('passaudit', 'Audit password entropy, diversity & offline crack resistance', 'passaudit <password>', async (ctx) => {
    const pw = ctx.rawArgs;
    if (!pw) {
      await ctx.reply(`Usage: \`${ctx.prefix}passaudit My$ecurePass2026!\``);
      return;
    }
    let pool = 0;
    if (/[a-z]/.test(pw)) pool += 26;
    if (/[A-Z]/.test(pw)) pool += 26;
    if (/[0-9]/.test(pw)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
    const entropy = Math.round(pw.length * Math.log2(Math.max(1, pool)));
    const rating =
      entropy >= 80 ? 'VERY STRONG' : entropy >= 60 ? 'STRONG' : entropy >= 40 ? 'MODERATE' : 'WEAK';
    await ctx.reply(
      `*🛡️ PASSWORD ENTROPY AUDIT*\n\n` +
      `• Length: *${pw.length} chars*\n` +
      `• Charset Pool: *${pool} symbols*\n` +
      `• Entropy: *~${entropy} bits*\n` +
      `• Rating: *${rating}*\n` +
      `_Audited in RAM and never saved._`
    );
  });

  reg('linkaudit', 'Defensive URL safety & phishing-heuristic inspector', 'linkaudit <https://url>', async (ctx) => {
    const raw = ctx.rawArgs.trim();
    if (!raw) {
      await ctx.reply(`Usage: \`${ctx.prefix}linkaudit https://example.com\``);
      return;
    }
    try {
      const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
      const flags: string[] = [];
      if (parsed.protocol !== 'https:') flags.push('Uses unencrypted HTTP instead of HTTPS');
      if (parsed.hostname.includes('xn--')) flags.push('Contains Punycode/IDN lookalike domain (xn--)');
      if (/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname)) flags.push('Raw IPv4 host instead of domain name');
      if (parsed.hostname.split('.').length >= 5) flags.push('Deeply nested subdomains (common in deceptive links)');
      if (parsed.username || parsed.password) flags.push('Contains embedded userinfo (@) in URL authority');
      if (/\.(zip|mov|exe|scr|apk)$/i.test(parsed.pathname)) flags.push('Points directly to an executable/archive file');

      const verdict = flags.length === 0 ? 'CLEAN / LOW RISK' : `CAUTION (${flags.length} flag${flags.length > 1 ? 's' : ''})`;
      await ctx.reply(
        `*🔍 DEFENSIVE LINK AUDIT*\n\n` +
        `Host: \`${parsed.hostname}\`\n` +
        `Scheme: \`${parsed.protocol.replace(':', '')}\`\n` +
        `Verdict: *${verdict}*\n` +
        (flags.length > 0 ? `\n*Findings:*\n${flags.map((f) => `• ${f}`).join('\n')}` : '• No deceptive URL patterns detected.')
      );
    } catch {
      await ctx.reply('Malformed URL. Provide a valid web address.');
    }
  });

  reg('dnslookup', 'Live DNS record lookup via DNS-over-HTTPS', 'dnslookup <domain> [A|AAAA|MX|TXT|NS]', async (ctx) => {
    const domain = (ctx.args[0] || '').replace(/^https?:\/\//i, '').split('/')[0].trim();
    const rtype = (ctx.args[1] || 'A').toUpperCase();
    if (!domain) {
      await ctx.reply(`Usage: \`${ctx.prefix}dnslookup github.com MX\``);
      return;
    }
    try {
      const res = await fetchJsonSafe<{
        Status: number;
        Answer?: Array<{ name: string; type: number; TTL: number; data: string }>;
      }>(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${encodeURIComponent(rtype)}`);
      const answers = res.Answer || [];
      if (answers.length === 0) {
        await ctx.reply(`No *${rtype}* records found for \`${domain}\`.`);
        return;
      }
      const lines = answers
        .slice(0, 10)
        .map((a) => `• \`${a.data}\` (TTL ${a.TTL}s)`);
      await ctx.reply(`*🌐 DNS ${rtype} RECORDS: ${domain}*\n\n${lines.join('\n')}`);
    } catch {
      await ctx.reply('DNS lookup failed or timed out.');
    }
  }, { aliases: ['dns'] });

  reg('whois', 'Live RDAP domain registration & registrar lookup', 'whois <domain>', async (ctx) => {
    const domain = (ctx.args[0] || '').replace(/^https?:\/\//i, '').split('/')[0].trim();
    if (!domain || !domain.includes('.')) {
      await ctx.reply(`Usage: \`${ctx.prefix}whois openai.com\``);
      return;
    }
    try {
      const data = await fetchJsonSafe<{
        ldhName?: string;
        status?: string[];
        events?: Array<{ eventAction?: string; eventDate?: string }>;
        nameservers?: Array<{ ldhName?: string }>;
      }>(`https://rdap.org/domain/${encodeURIComponent(domain)}`);
      const created = data.events?.find((e) => e.eventAction === 'registration')?.eventDate?.slice(0, 10) || 'Unknown';
      const expires = data.events?.find((e) => e.eventAction === 'expiration')?.eventDate?.slice(0, 10) || 'Unknown';
      const ns = (data.nameservers || []).map((n) => n.ldhName).filter(Boolean).slice(0, 4).join(', ') || 'None';
      await ctx.reply(
        `*📋 DOMAIN RDAP DOSSIER*\n\n` +
        `Domain: \`${data.ldhName || domain}\`\n` +
        `Registered: *${created}*\n` +
        `Expires: *${expires}*\n` +
        `Status: ${(data.status || []).slice(0, 2).join(', ') || 'Active'}\n` +
        `Nameservers: ${ns}`
      );
    } catch {
      await ctx.reply(`RDAP WHOIS data unavailable for \`${domain}\`.`);
    }
  });

  reg('headerscan', 'Audit defensive HTTP security headers on any public URL', 'headerscan <https://domain>', async (ctx) => {
    const raw = ctx.rawArgs.trim();
    if (!raw) {
      await ctx.reply(`Usage: \`${ctx.prefix}headerscan https://github.com\``);
      return;
    }
    const target = raw.startsWith('http') ? raw : `https://${raw}`;
    try {
      const parsed = new URL(target);
      // Block private loopback/RFC1918 targets to keep SSRF safe
      if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0)/i.test(parsed.hostname)) {
        await ctx.reply('Private or local network addresses cannot be scanned.');
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(parsed.toString(), { method: 'HEAD', signal: controller.signal });
      clearTimeout(timer);

      const checks = [
        'strict-transport-security',
        'content-security-policy',
        'x-frame-options',
        'x-content-type-options',
        'referrer-policy',
      ];
      const report = checks.map((h) => {
        const val = res.headers.get(h);
        return `${val ? '✅' : '⚠️'} \`${h}\`: ${val ? 'Configured' : 'Missing'}`;
      });
      await ctx.reply(
        `*🛡️ HTTP SECURITY HEADERS (${parsed.hostname})*\n` +
        `HTTP Status: *${res.status}*\n\n${report.join('\n')}`
      );
    } catch {
      await ctx.reply('Could not reach host for security header inspection.');
    }
  });

  reg('subnet', 'Calculate IPv4 CIDR network, broadcast & host range', 'subnet <ip/cidr>', async (ctx) => {
    const input = (ctx.args[0] || '').trim();
    const match = input.match(/^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/);
    if (!match) {
      await ctx.reply(`Usage: \`${ctx.prefix}subnet 192.168.10.25/24\``);
      return;
    }
    const octets = match[1].split('.').map(Number);
    const prefix = Number(match[2]);
    if (octets.some((o) => o < 0 || o > 255) || prefix < 0 || prefix > 32) {
      await ctx.reply('Invalid IPv4 address or CIDR prefix (0-32).');
      return;
    }
    const ipInt = ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
    const maskInt = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const netInt = (ipInt & maskInt) >>> 0;
    const bcastInt = (netInt | (~maskInt >>> 0)) >>> 0;
    const toIp = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
    const total = Math.pow(2, 32 - prefix);
    const usable = prefix >= 31 ? total : Math.max(0, total - 2);

    await ctx.reply(
      `*🖧 IPV4 SUBNET CALCULATOR (${input})*\n\n` +
      `• Netmask: \`${toIp(maskInt)}\`\n` +
      `• Network: \`${toIp(netInt)}\`\n` +
      `• Broadcast: \`${toIp(bcastInt)}\`\n` +
      `• Usable Hosts: *${usable.toLocaleString()}*\n` +
      `• First–Last: \`${prefix >= 31 ? toIp(netInt) : toIp(netInt + 1)}\` → \`${prefix >= 31 ? toIp(bcastInt) : toIp(bcastInt - 1)}\``
    );
  });

  reg('jwtdecode', 'Safely inspect JWT header, claims & expiration offline', 'jwtdecode <token>', async (ctx) => {
    const token = ctx.rawArgs.trim();
    const parts = token.split('.');
    if (parts.length < 2) {
      await ctx.reply(`Usage: \`${ctx.prefix}jwtdecode eyJhbGci...\``);
      return;
    }
    try {
      const decodeSeg = (seg: string) => JSON.parse(Buffer.from(seg, 'base64url').toString('utf8'));
      const header = decodeSeg(parts[0]);
      const payload = decodeSeg(parts[1]);
      const expText =
        typeof payload.exp === 'number'
          ? payload.exp * 1000 < Date.now()
            ? `EXPIRED (${new Date(payload.exp * 1000).toISOString()})`
            : `VALID until ${new Date(payload.exp * 1000).toISOString()}`
          : 'No exp claim';
      await ctx.reply(
        `*🔐 JWT INSPECTOR*\n` +
        `Status: *${expText}*\n\n` +
        `\`\`\`json\n${JSON.stringify({ header, payload }, null, 2).slice(0, 1400)}\n\`\`\``
      );
    } catch {
      await ctx.reply('Malformed JWT token.');
    }
  });

  reg('aeslock', 'Encrypt text with AES-256-GCM (compatible with Web Tools Studio)', 'aeslock <passphrase> | <plaintext>', async (ctx) => {
    const [pass, ...rest] = ctx.rawArgs.split('|');
    const plain = rest.join('|').trim();
    if (!pass?.trim() || !plain) {
      await ctx.reply(`Usage: \`${ctx.prefix}aeslock mySecretKey | Top secret message\``);
      return;
    }
    const token = encryptMx256(pass.trim(), plain);
    await ctx.reply(`*🔐 AES-256-GCM SEALED PAYLOAD*\n\`\`\`\n${token}\n\`\`\`\nDecrypt with \`${ctx.prefix}aesunlock ${pass.trim()} | <token>\` or in Web Tools Studio.`);
  });

  reg('aesunlock', 'Decrypt an MX256.* AES-256-GCM payload', 'aesunlock <passphrase> | <MX256_token>', async (ctx) => {
    const [pass, token] = parsePipeArgs(ctx.rawArgs);
    if (!pass || !token) {
      await ctx.reply(`Usage: \`${ctx.prefix}aesunlock mySecretKey | MX256....\``);
      return;
    }
    try {
      const plain = decryptMx256(pass, token);
      await ctx.reply(`*🔓 DECRYPTED MESSAGE*\n\n${plain}`);
    } catch {
      await ctx.reply('Decryption failed: wrong passphrase or corrupted ciphertext.');
    }
  });

  // =========================================================
  // 5. TEMP IDENTITY, MUSIC THEORY, REACTIONS & ENCODERS
  // =========================================================

  reg('gmailgen', 'Generate real working Gmail dot & +tag alias addresses', 'gmailgen <yourname@gmail.com> [tag]', async (ctx) => {
    const email = (ctx.args[0] || '').trim();
    const tag = (ctx.args[1] || 'marisel').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!email.includes('@')) {
      await ctx.reply(`Usage: \`${ctx.prefix}gmailgen affulnana112@gmail.com shopping\``);
      return;
    }
    const [rawLocal, domainPart] = email.split('@');
    const clean = rawLocal.split('+')[0].replace(/\./g, '');
    const domain = domainPart.toLowerCase() === 'googlemail.com' ? 'gmail.com' : domainPart;
    const aliases = new Set<string>([
      `${clean}+${tag}@${domain}`,
      `${clean}+vip@${domain}`,
      `${clean}+otp@${domain}`,
      `${clean}@googlemail.com`,
    ]);
    for (let i = 1; i < Math.min(clean.length, 6); i += 1) {
      aliases.add(`${clean.slice(0, i)}.${clean.slice(i)}@${domain}`);
    }
    if (clean.length >= 4) {
      aliases.add(`${clean[0]}.${clean[1]}.${clean.slice(2)}@${domain}`);
    }
    await ctx.reply(
      `*📧 REAL GMAIL ALIAS MATRIX*\nEvery address routes directly to \`${clean}@${domain}\`:\n\n` +
      Array.from(aliases).slice(0, 10).map((a) => `• \`${a}\``).join('\n')
    );
  });

  reg('tempmail', 'Provision a live disposable Mail.tm email address', 'tempmail', async (ctx) => {
    try {
      const domRes = await fetchJsonSafe<{ 'hydra:member'?: Array<{ domain: string; isActive?: boolean }> }>(
        'https://api.mail.tm/domains'
      );
      const activeDom = domRes['hydra:member']?.find((d) => d.isActive)?.domain || domRes['hydra:member']?.[0]?.domain;
      if (!activeDom) throw new Error('No active temp domain.');
      const address = `mx${Date.now().toString(36)}@${activeDom}`;
      const password = `Mx!${crypto.randomBytes(6).toString('hex')}9`;
      const accRes = await fetch('https://api.mail.tm/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, password }),
        signal: AbortSignal.timeout(7000),
      });
      if (!accRes.ok) throw new Error('Account create failed');
      await ctx.reply(
        `*📬 LIVE TEMP MAILBOX CREATED*\n\n` +
        `• Address: \`${address}\`\n` +
        `• Password: \`${password}\`\n` +
        `_Open the Web Ultra Hub → Temp Mail tab to generate & poll live OTP emails cleanly in one click!_`
      );
    } catch {
      await ctx.reply('Unable to provision Mail.tm inbox right now. Try again shortly.');
    }
  });

  reg('tempnum', 'Fetch live online public virtual SMS numbers (in-bot & in-web)', 'tempnum [country]', async (ctx) => {
    const filter = ctx.rawArgs.trim().toLowerCase();
    try {
      const r = await fetch('https://anonymsms.com/free-phone-numbers', {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html',
        },
        signal: AbortSignal.timeout(9500),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const html = await r.text();
      const matches = [...html.matchAll(/<a[^>]*href="\/number\/(\d{7,16})"[^>]*>([\s\S]*?)<\/a>/gi)];
      const seen = new Set<string>();
      const rows: string[] = [];
      let sampleDigits = '';
      for (const m of matches) {
        const digits = m[1];
        if (seen.has(digits)) continue;
        seen.add(digits);
        const cleanText = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const countryMatch = cleanText.match(/\+\d+\s+(.+?)\s+(\d+)\s+(just now|\d+[smhd]\s+ago|[\d/:,\s]+)$/i);
        const country = countryMatch ? countryMatch[1].trim() : 'International';
        const msgCount = countryMatch ? countryMatch[2] : '0';
        const activity = countryMatch ? countryMatch[3].trim() : 'Active';
        if (filter && !country.toLowerCase().includes(filter) && !digits.includes(filter)) continue;
        if (!sampleDigits) sampleDigits = digits;
        rows.push(`• *+${digits}* (${country} · ${msgCount} SMS · ${activity})`);
        if (rows.length >= 12) break;
      }
      if (rows.length === 0) {
        await ctx.reply(`No online public numbers matched "${filter || 'any'}".`);
        return;
      }
      await ctx.reply(
        `*📱 LIVE PUBLIC VIRTUAL NUMBERS*\n\n${rows.join('\n')}\n\n` +
        `_Read live incoming SMS & OTPs directly here with:_ \`${ctx.prefix}tempinbox ${sampleDigits}\``
      );
    } catch {
      await ctx.reply('Could not reach virtual SMS directory right now. Try again shortly.');
    }
  });

  reg('tempinbox', 'Read live incoming SMS & OTP messages for any virtual number', 'tempinbox <number_digits>', async (ctx) => {
    const digits = ctx.rawArgs.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 16) {
      await ctx.reply(`Usage: \`${ctx.prefix}tempinbox 3584573997768\`\nRun \`${ctx.prefix}tempnum\` first to browse active numbers.`);
      return;
    }
    try {
      const r = await fetch(`https://anonymsms.com/number/${digits}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html',
        },
        signal: AbortSignal.timeout(9500),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const html = await r.text();
      const decode = (s: string) =>
        s
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&#x27;/g, "'")
          .replace(/&nbsp;/g, ' ');
      const cards = [...html.matchAll(/<div class="ring-gradient rounded-2xl bg-white\/\[0\.03\] p-5">([\s\S]*?)<\/p>/gi)];
      if (cards.length === 0) {
        await ctx.reply(
          `*📥 INBOX FOR +${digits}*\n\nNo recent public SMS messages found in the current directory snapshot for this number. Try refreshing shortly or picking a recently active number with \`${ctx.prefix}tempnum\`.`
        );
        return;
      }
      const formatted = cards.slice(0, 8).map((c, i) => {
        const block = c[1];
        const sender = decode((block.match(/<a[^>]*>([\s\S]*?)<\/a>/i)?.[1] || 'Service').replace(/<[^>]+>/g, '').trim());
        const timeStr = block.match(/<time[^>]*>([\s\S]*?)<\/time>/i)?.[1]?.replace(/<[^>]+>/g, '').trim() || 'Recent';
        const body = decode((block.match(/<p[^>]*>([\s\S]*)$/i)?.[1] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
        const otpMatch = body.match(/\b(\d{4,8})\b/) || body.match(/\b(\d{3}-\d{3})\b/);
        const otpTag = otpMatch ? ` · *OTP: \`${otpMatch[1].replace('-', '')}\`*` : '';
        return `${i + 1}. *${sender}* (${timeStr})${otpTag}\n   ${body.slice(0, 180)}`;
      });
      await ctx.reply(`*📥 LIVE INBOX FOR +${digits}*\n\n${formatted.join('\n\n')}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Directory unreachable';
      await ctx.reply(`Could not fetch live SMS inbox for +${digits} (${msg}). Try again shortly or pick another number from \`${ctx.prefix}tempnum\`.`);
    }
  }, { aliases: ['smsinbox', 'readotp'] });

  reg('burstreact', 'Send a sequence of WhatsApp reactions to the replied message', 'burstreact <emojis e.g. 🔥⚡🚀>', async (ctx) => {
    const quoted = ctx.msg.message?.extendedTextMessage?.contextInfo;
    if (!quoted?.stanzaId) {
      await ctx.reply(`Reply to any message with \`${ctx.prefix}burstreact 🔥⚡🚀\``);
      return;
    }
    const raw = ctx.rawArgs.trim() || '🔥 ⚡ 🚀';
    const emojis = Array.from(raw.replace(/\s+/g, '')).slice(0, 6);
    const targetKey = {
      remoteJid: ctx.chatJid,
      id: quoted.stanzaId,
      fromMe: false,
      participant: quoted.participant || undefined,
    };
    for (const emoji of emojis) {
      await ctx.sendToChat(ctx.chatJid, { react: { text: emoji, key: targetKey } });
      await new Promise((res) => setTimeout(res, 260));
    }
  });

  reg('morse', 'Translate text into International Morse Code', 'morse <text>', async (ctx) => {
    const table: Record<string, string> = {
      A:'.-',B:'-...',C:'-.-.',D:'-..',E:'.',F:'..-.',G:'--.',H:'....',I:'..',J:'.---',
      K:'-.-',L:'.-..',M:'--',N:'-.',O:'---',P:'.--.',Q:'--.-',R:'.-.',S:'...',T:'-',
      U:'..-',V:'...-',W:'.--',X:'-..-',Y:'-.--',Z:'--..',
      '0':'-----','1':'.----','2':'..---','3':'...--','4':'....-','5':'.....',
      '6':'-....','7':'--...','8':'---..','9':'----.',' ':'/',
    };
    const txt = ctx.rawArgs.trim().toUpperCase();
    if (!txt) {
      await ctx.reply(`Usage: \`${ctx.prefix}morse SOS MARISEL\``);
      return;
    }
    const out = Array.from(txt).map((c) => table[c] || c).join(' ');
    await ctx.reply(`*📡 MORSE CODE*\n\`${out}\``);
  });

  reg('nato', 'Spell any word or code using the NATO phonetic alphabet', 'nato <text>', async (ctx) => {
    const natoMap: Record<string, string> = {
      A:'Alfa',B:'Bravo',C:'Charlie',D:'Delta',E:'Echo',F:'Foxtrot',G:'Golf',H:'Hotel',
      I:'India',J:'Juliett',K:'Kilo',L:'Lima',M:'Mike',N:'November',O:'Oscar',P:'Papa',
      Q:'Quebec',R:'Romeo',S:'Sierra',T:'Tango',U:'Uniform',V:'Victor',W:'Whiskey',X:'X-ray',
      Y:'Yankee',Z:'Zulu',
    };
    const txt = ctx.rawArgs.trim().toUpperCase();
    if (!txt) {
      await ctx.reply(`Usage: \`${ctx.prefix}nato MARISEL\``);
      return;
    }
    const out = Array.from(txt).map((c) => natoMap[c] || c).join(' · ');
    await ctx.reply(`*📻 NATO PHONETIC*\n${out}`);
  });

  reg('slug', 'Convert any headline into a clean SEO URL slug', 'slug <title text>', async (ctx) => {
    const txt = ctx.rawArgs.trim();
    if (!txt) {
      await ctx.reply(`Usage: \`${ctx.prefix}slug How To Build A Fast Bot 2026!\``);
      return;
    }
    const s = txt.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    await ctx.reply(`\`${s}\``);
  });

  reg('epoch', 'Convert Unix timestamps to ISO UTC & vice-versa', 'epoch [unix_seconds_or_now]', async (ctx) => {
    const arg = (ctx.args[0] || '').trim();
    if (!arg || arg.toLowerCase() === 'now') {
      const now = Date.now();
      await ctx.reply(`*⏱️ CURRENT EPOCH*\n• Seconds: \`${Math.floor(now / 1000)}\`\n• Millis: \`${now}\`\n• ISO UTC: \`${new Date(now).toISOString()}\``);
      return;
    }
    const n = Number(arg);
    const d = Number.isFinite(n) ? new Date(n > 1e12 ? n : n * 1000) : new Date(arg);
    if (Number.isNaN(d.getTime())) {
      await ctx.reply(`Usage: \`${ctx.prefix}epoch 1796270400\` or \`${ctx.prefix}epoch now\``);
      return;
    }
    await ctx.reply(`*⏱️ TIMESTAMP CONVERTER*\n• ISO UTC: \`${d.toISOString()}\`\n• Seconds: \`${Math.floor(d.getTime() / 1000)}\``);
  });

  reg('bmi', 'Calculate Body Mass Index & health category', 'bmi <weight_kg> <height_cm>', async (ctx) => {
    const w = Number(ctx.args[0]);
    const h = Number(ctx.args[1]);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}bmi 72 178\``);
      return;
    }
    const bmi = w / Math.pow(h / 100, 2);
    const cat = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal Weight' : bmi < 30 ? 'Overweight' : 'Obesity Range';
    await ctx.reply(`*⚖️ BMI RESULT*\nScore: *${bmi.toFixed(1)}* (${cat})`);
  });

  reg('loan', 'Calculate monthly loan EMI & total interest', 'loan <principal> <annual_rate_pct> <months>', async (ctx) => {
    const p = Number(ctx.args[0]);
    const annual = Number(ctx.args[1]);
    const months = Number(ctx.args[2]);
    if (!Number.isFinite(p) || !Number.isFinite(annual) || !Number.isFinite(months) || p <= 0 || months <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}loan 10000 8.5 24\``);
      return;
    }
    const r = annual / 100 / 12;
    const emi = r === 0 ? p / months : (p * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
    const total = emi * months;
    await ctx.reply(
      `*🏦 LOAN EMI BREAKDOWN*\n` +
      `• Monthly Payment: *${emi.toFixed(2)}*\n` +
      `• Total Repayment: *${total.toFixed(2)}*\n` +
      `• Total Interest: *${(total - p).toFixed(2)}*`
    );
  });

  reg('ulid', 'Generate sortable Crockford Base32 ULID identifiers', 'ulid [count 1-10]', async (ctx) => {
    const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    const count = Math.min(10, Math.max(1, Number.parseInt(ctx.args[0] || '3', 10) || 3));
    const genUlid = () => {
      let t = Date.now();
      let timeStr = '';
      for (let i = 0; i < 10; i += 1) {
        timeStr = alphabet[t % 32] + timeStr;
        t = Math.floor(t / 32);
      }
      const randBytes = crypto.randomBytes(16);
      let randStr = '';
      for (let i = 0; i < 16; i += 1) {
        randStr += alphabet[randBytes[i] % 32];
      }
      return timeStr + randStr;
    };
    const out = Array.from({ length: count }, genUlid).join('\n');
    await ctx.reply(`*🆔 GENERATED ULIDs*\n\`\`\`\n${out}\n\`\`\``);
  });

  reg('chords', 'Generate chord progressions & BPM keys for music production', 'chords [afrobeats|trap|lofi|pop|cinema]', async (ctx) => {
    const genre = (ctx.args[0] || 'afrobeats').toLowerCase();
    const map: Record<string, { bpm: number; key: string; prog: string }> = {
      afrobeats: { bpm: 104, key: 'F# Minor', prog: 'F#m7 → Dmaj7 → A → E' },
      trap: { bpm: 140, key: 'C Minor', prog: 'Cm → Ab → G7 → Cm' },
      lofi: { bpm: 82, key: 'Eb Major', prog: 'Ebmaj7 → Cm9 → Fm9 → Bb13' },
      pop: { bpm: 120, key: 'G Major', prog: 'G → D → Em7 → C9' },
      cinema: { bpm: 96, key: 'D Minor', prog: 'Dm → Bb → F → C' },
    };
    const pick = map[genre] || map.afrobeats;
    await ctx.reply(`*🎹 MUSIC PROGRESSION (${genre.toUpperCase()})*\n• Key: *${pick.key}*\n• Tempo: *${pick.bpm} BPM*\n• Chords: \`${pick.prog}\``);
  });

  reg('palette', 'Generate a cohesive 5-hex design color palette', 'palette [seed_word]', async (ctx) => {
    const seed = ctx.rawArgs.trim() || String(Date.now());
    const h = crypto.createHash('sha256').update(seed).digest();
    const baseHue = ((h[0] << 8) | h[1]) % 360;
    const hslToHex = (hue: number, sat: number, lig: number) => {
      const l = lig / 100;
      const a = (sat * Math.min(l, 1 - l)) / 100;
      const f = (n: number) => {
        const k = (n + hue / 30) % 12;
        const col = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
        return Math.round(255 * col).toString(16).padStart(2, '0');
      };
      return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
    };
    const swatches = [
      hslToHex(baseHue, 70, 12),
      hslToHex(baseHue, 68, 46),
      hslToHex((baseHue + 32) % 360, 75, 58),
      hslToHex((baseHue + 180) % 360, 62, 54),
      hslToHex(baseHue, 24, 92),
    ];
    await ctx.reply(`*🎨 5-HEX COLOR PALETTE*\n${swatches.map((hex, i) => `${i + 1}. \`${hex}\``).join('\n')}`);
  });

  reg('tipcalc', 'Split a bill & calculate tip per person cleanly', 'tipcalc <amount> <tip_pct> <people>', async (ctx) => {
    const bill = Number(ctx.args[0]);
    const tipPct = Number(ctx.args[1] ?? 15);
    const people = Math.max(1, Number.parseInt(ctx.args[2] || '1', 10) || 1);
    if (!Number.isFinite(bill) || bill <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}tipcalc 120 15 4\``);
      return;
    }
    const tip = bill * (tipPct / 100);
    const total = bill + tip;
    await ctx.reply(`*🧾 BILL SPLIT*\n• Tip (${tipPct}%): *${tip.toFixed(2)}*\n• Total: *${total.toFixed(2)}*\n• Per Person (${people}): *${(total / people).toFixed(2)}*`);
  });

  reg('upsidedown', 'Flip any text upside-down in Unicode', 'upsidedown <text>', async (ctx) => {
    const txt = ctx.rawArgs.trim();
    if (!txt) {
      await ctx.reply(`Usage: \`${ctx.prefix}upsidedown Marisel Ultra\``);
      return;
    }
    const map: Record<string, string> = {
      a:'ɐ',b:'q',c:'ɔ',d:'p',e:'ǝ',f:'ɟ',g:'ƃ',h:'ɥ',i:'ᴉ',j:'ɾ',k:'ʞ',l:'l',m:'ɯ',n:'u',o:'o',p:'d',q:'b',r:'ɹ',s:'s',t:'ʇ',u:'n',v:'ʌ',w:'ʍ',x:'x',y:'ʎ',z:'z',
      A:'∀',B:'q',C:'Ɔ',D:'p',E:'Ǝ',F:'Ⅎ',G:'פ',H:'H',I:'I',J:'ſ',K:'ʞ',L:'˥',M:'W',N:'N',O:'O',P:'Ԁ',Q:'Q',R:'ɹ',S:'S',T:'┴',U:'∩',V:'Λ',W:'M',X:'X',Y:'⅄',Z:'Z',
      '!':'¡','?':'¿','.':'˙',',':'\'',
    };
    const out = Array.from(txt).reverse().map((c) => map[c] || c).join('');
    await ctx.reply(out);
  });

  reg('zalgo', 'Generate stylized glitch Unicode text cleanly', 'zalgo <text>', async (ctx) => {
    const txt = ctx.rawArgs.trim();
    if (!txt) {
      await ctx.reply(`Usage: \`${ctx.prefix}zalgo MARISEL\``);
      return;
    }
    const marks = ['\u030d','\u030e','\u0304','\u0305','\u033f','\u0311','\u0306','\u0310','\u0352','\u0317','\u0318','\u0319'];
    const out = Array.from(txt)
      .map((c) => (c === ' ' ? ' ' : c + marks[crypto.randomInt(0, marks.length)] + marks[crypto.randomInt(0, marks.length)]))
      .join('');
    await ctx.reply(out);
  });
}

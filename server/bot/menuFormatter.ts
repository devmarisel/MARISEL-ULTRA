import fs from 'fs';
import os from 'os';
import path from 'path';
import type { BotConfig, CommandCategory, CommandDefinition } from '../types.ts';

const MENU_IMAGE_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/dbea63705042847012930d6ca41f0e31_2a2abc28.jpg'
);

// WhatsApp collapses long messages at ~4000 left-to-right marks with a native "Read more" toggle
export const WHATSAPP_READ_MORE = '\u200e'.repeat(4001);

export const ALL_CATEGORIES: ReadonlyArray<CommandCategory> = [
  'View-Once',
  'Music & Media',
  'Automation & Plugins',
  'Cyber Security',
  'AI',
  'General',
  'Group',
  'Developer',
  'Converters',
  'Math & Finance',
  'Web & Fun',
  'Owner',
];

const CATEGORY_BADGES: Record<CommandCategory, string> = {
  'View-Once': '👁️ VIEW-ONCE & MEDIA VAULT',
  'Music & Media': '🎵 MUSIC & MEDIA DOWNLOADER',
  'Automation & Plugins': '🚀 EXTRAORDINARY PLUGINS & AUTOMATION',
  'Cyber Security': '🛡️ CYBER SECURITY & RESEARCH LAB',
  AI: '🤖 GEMINI AI & INTELLIGENCE',
  General: '⚡ CORE & SYSTEM TELEMETRY',
  Group: '🛡️ GROUP ADMINISTRATION',
  Developer: '💻 DEVELOPER & UTILITIES',
  Converters: '🔄 SMART CONVERTERS',
  'Math & Finance': '📐 MATH & FINANCE',
  'Web & Fun': '🌐 LIVE WEB APIS & GAMES',
  Owner: '👑 OWNER & PRIVILEGED CONTROLS',
};

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0s';
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(' ');
}

export function getMenuImageBuffer(): Buffer | null {
  const candidates = [
    MENU_IMAGE_PATH,
    path.resolve(process.cwd(), 'public/pwa-512x512.png'),
    path.resolve(process.cwd(), 'public/apple-touch-icon.png'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate);
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function resolveCategoryArg(raw: string | undefined): CommandCategory | null {
  if (!raw) return null;
  const q = raw.trim().toLowerCase();
  if (!q) return null;
  const aliases: Record<string, CommandCategory> = {
    general: 'General',
    core: 'General',
    viewonce: 'View-Once',
    'view-once': 'View-Once',
    vo: 'View-Once',
    vv: 'View-Once',
    music: 'Music & Media',
    media: 'Music & Media',
    song: 'Music & Media',
    play: 'Music & Media',
    group: 'Group',
    groups: 'Group',
    admin: 'Group',
    ai: 'AI',
    gemini: 'AI',
    translate: 'AI',
    dev: 'Developer',
    developer: 'Developer',
    code: 'Developer',
    crypto: 'Developer',
    convert: 'Converters',
    converters: 'Converters',
    unit: 'Converters',
    math: 'Math & Finance',
    finance: 'Math & Finance',
    'math & finance': 'Math & Finance',
    web: 'Web & Fun',
    fun: 'Web & Fun',
    games: 'Web & Fun',
    'web & fun': 'Web & Fun',
    owner: 'Owner',
    system: 'Owner',
    plugins: 'Automation & Plugins',
    plugin: 'Automation & Plugins',
    automation: 'Automation & Plugins',
    auto: 'Automation & Plugins',
    extra: 'Automation & Plugins',
    cyber: 'Cyber Security',
    cybersecurity: 'Cyber Security',
    security: 'Cyber Security',
    sec: 'Cyber Security',
  };
  return aliases[q] || null;
}

function buildRamBar(percent: number): string {
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));
  const filled = Math.round((clamped / 100) * 10);
  return `[${'█'.repeat(filled)}${'░'.repeat(10 - filled)}] ${clamped}%`;
}

export function buildMenuText(params: {
  config: BotConfig;
  commands: CommandDefinition[];
  uptimeMs: number;
  userName: string;
  latencyMs?: number;
  categoryFilter?: CommandCategory | null;
  page?: number;
  includeReadMore?: boolean;
}): string {
  const {
    config,
    commands,
    uptimeMs,
    userName,
    latencyMs = 120,
    categoryFilter,
    page = 1,
    includeReadMore = true,
  } = params;
  const p = config.prefix;
  const ownerDisplay = config.ownerNumber
    ? `${config.ownerName} (+${config.ownerNumber})`
    : config.ownerName;

  if (categoryFilter) {
    const items = commands.filter((c) => c.category === categoryFilter);
    const pageSize = 45;
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const slice = items.slice((safePage - 1) * pageSize, safePage * pageSize);

    const lines = [
      `┏━━━❖ *${config.botName.toUpperCase()}* ❖━━━`,
      `┃ CATEGORY : ${CATEGORY_BADGES[categoryFilter] || categoryFilter}`,
      `┃ COMMANDS : ${items.length} loaded`,
      `┃ PAGE     : ${safePage} / ${totalPages}`,
      `┃ PREFIX   : [ ${p} ]`,
      `┗━━━━━━━━━━━━━━━━━━━━━━`,
      ``,
    ];

    for (const cmd of slice) {
      const tag = cmd.ownerOnly ? ' 👑 (Owner)' : '';
      lines.push(`┃ ◈ \`${p}${cmd.name}\`${tag}\n┃   └─ ${cmd.description}`);
    }

    if (totalPages > 1) {
      lines.push(``);
      lines.push(
        `_Next page: \`${p}menu ${categoryFilter.toLowerCase().split(' ')[0]} ${safePage < totalPages ? safePage + 1 : 1}\`_`
      );
    }
    return lines.join('\n');
  }

  const rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  const totalRamBytes = os.totalmem();
  const freeRamBytes = os.freemem();
  const totalRamGb = Math.max(1, Math.round(totalRamBytes / 1024 / 1024 / 1024));
  const usedHostPct = Math.round(((totalRamBytes - freeRamBytes) / totalRamBytes) * 100);
  const speedStr = `${(Math.max(50, latencyMs) / 1000).toFixed(2)}s`;

  const headerLines: string[] = [
    `┏━━━❖ *${config.botName.toUpperCase()} ULTRA* ❖━━━`,
    `┃ 👤 *OWNER*  : ${ownerDisplay}`,
    `┃ 👥 *USER*   : ${userName}`,
    `┃ ⚡ *PREFIX* : [ ${p} ]`,
    `┃ 🖥️ *HOST*   : Cloud Node (${os.platform()})`,
    `┃ 📦 *PLUGINS*: ${commands.length} active`,
    `┃ 🛡️ *MODE*   : ${config.aiChatbotGlobal ? 'Auto-AI Live' : 'Public Secure'}`,
    `┃ 🚀 *SPEED*  : ${speedStr}`,
    `┃ ⏱️ *UPTIME* : ${formatDuration(uptimeMs)}`,
    `┃ 💾 *MEMORY* : ${rssMb} MB / ${totalRamGb} GB`,
    `┃ 🔋 *RAM*    : ${buildRamBar(usedHostPct)}`,
    `┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
  ];

  const categoryBlocks: string[] = [];
  const compactMode = commands.length > 300;
  for (const cat of ALL_CATEGORIES) {
    const catCmds = commands.filter((c) => c.category === cat);
    if (catCmds.length === 0) continue;

    const block: string[] = [
      `┏━━『 *${CATEGORY_BADGES[cat]}* (${catCmds.length}) 』`,
    ];

    if (compactMode) {
      for (let i = 0; i < catCmds.length; i += 3) {
        const row = catCmds
          .slice(i, i + 3)
          .map((c) => `${p}${c.name}${c.ownerOnly ? '👑' : ''}`)
          .join('  ·  ');
        block.push(`┃ ◈ ${row}`);
      }
      block.push(`┃ _Run \`${p}menu ${cat.toLowerCase().split(' ')[0]}\` for descriptions_`);
    } else {
      for (const c of catCmds) {
        const tag = c.ownerOnly ? ' 👑' : '';
        block.push(`┃ ◈ \`${p}${c.name}\`${tag} — ${c.description}`);
      }
    }
    block.push(`┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    categoryBlocks.push(block.join('\n'));
  }

  const footerLines = [
    ``,
    `┏━━『 *MASTER QUICK GUIDE* 』`,
    `┃ • View-Once Recovery: Reply \`${p}vv\` or \`${p}vv2\``,
    `┃ • Full Song + Artwork: \`${p}play <song title>\``,
    `┃ • AI Assistant Chat: \`${p}ai <prompt>\``,
    `┃ • Smart Translator: \`${p}translate <lang> <text>\``,
    `┃ • Category Browser: \`${p}menu <category> [page]\``,
    `┃ • Search ${commands.length}+ Cmds: \`${p}searchcmd <keyword>\``,
    `┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `_🔥 Powered by ${config.botName} · Developed by ${config.developer}_`,
  ];

  const separator = includeReadMore ? `${WHATSAPP_READ_MORE}\n` : '\n\n';
  return `${headerLines.join('\n')}${separator}${categoryBlocks.join('\n\n')}\n${footerLines.join('\n')}`;
}

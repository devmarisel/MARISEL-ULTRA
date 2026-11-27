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
  'View-Once': '👁️ VIEW-ONCE & PRIVACY',
  'Music & Media': '🎵 MUSIC & MEDIA DOWNLOADER',
  AI: '🤖 GEMINI AI & TRANSLATE',
  General: '⚡ CORE & TELEMETRY',
  Group: '🛡️ GROUP ADMINISTRATION',
  Developer: '💻 DEVELOPER & CRYPTO',
  Converters: '🔄 SMART CONVERTERS',
  'Math & Finance': '📐 MATH & FINANCE',
  'Web & Fun': '🌐 LIVE WEB APIS & GAMES',
  Owner: '👑 OWNER CONTROLS',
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
  try {
    if (fs.existsSync(MENU_IMAGE_PATH)) {
      return fs.readFileSync(MENU_IMAGE_PATH);
    }
    return null;
  } catch {
    return null;
  }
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
    const pageSize = 40;
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const slice = items.slice((safePage - 1) * pageSize, safePage * pageSize);

    const lines = [
      `┌─❖ ◈ *${config.botName}* ◈`,
      `│ CATEGORY : ${CATEGORY_BADGES[categoryFilter] || categoryFilter} (${items.length})`,
      `│ PAGE     : ${safePage} / ${totalPages}`,
      `│ PREFIX   : [ ${p} ]`,
      `└─❖`,
      ``,
    ];

    for (const cmd of slice) {
      const tag = cmd.ownerOnly ? ' *(Owner)*' : '';
      lines.push(`│ ◈ \`${p}${cmd.name}\`${tag} — ${cmd.description}`);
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
  const speedStr = `${(Math.max(50, latencyMs) / 1000).toFixed(1)}s`;

  const headerLines: string[] = [
    `┌─❖ ◈ *${config.botName}* ◈`,
    `│ OWNER   : ${ownerDisplay}`,
    `│ USER    : ${userName}`,
    `│ PREFIX  : [ ${p} ]`,
    `│ HOST    : Panel (${os.platform()})`,
    `│ PLUGINS : ${commands.length}`,
    `│ MODE    : ${config.aiChatbotGlobal ? 'Auto-AI' : 'Public'}`,
    `│ VERSION : 2.0.0`,
    `│ UPTIME  : ${formatDuration(uptimeMs)}`,
    `│ SPEED   : ${speedStr}`,
    `│ USAGE   : ${rssMb} MB of ${totalRamGb} GB`,
    `│ RAM     : ${buildRamBar(usedHostPct)}`,
    `└─❖`,
  ];

  const categoryBlocks: string[] = [];
  for (const cat of ALL_CATEGORIES) {
    const catCmds = commands.filter((c) => c.category === cat);
    if (catCmds.length === 0) continue;

    const block: string[] = [
      `┌──『 *${CATEGORY_BADGES[cat]}* (${catCmds.length}) 』`,
    ];

    for (const c of catCmds) {
      const tag = c.ownerOnly ? ' 👑' : '';
      block.push(`│ ◈ \`${p}${c.name}\`${tag}`);
    }
    block.push(`└──────────────────────────`);
    categoryBlocks.push(block.join('\n'));
  }

  const footerLines = [
    ``,
    `┌──『 *QUICK GUIDE* 』`,
    `│ • Reply to View-Once with \`${p}vv\` or \`${p}vv2\``,
    `│ • Download MP3 song with \`${p}play <song>\``,
    `│ • Translate anything with \`${p}translate <lang> <text>\``,
    `│ • Ask Gemini AI with \`${p}ai <prompt>\``,
    `│ • Command syntax: \`${p}help <command>\``,
    `└──────────────────────────`,
    `_⚡ Powered by ${config.botName} · ${config.developer}_`,
  ];

  const separator = includeReadMore ? `${WHATSAPP_READ_MORE}\n` : '\n\n';
  return `${headerLines.join('\n')}${separator}${categoryBlocks.join('\n\n')}\n${footerLines.join('\n')}`;
}

import fs from 'fs';
import path from 'path';
import type { BotConfig, CommandCategory, CommandDefinition } from '../types.ts';

const MENU_IMAGE_PATH = path.resolve(
  process.cwd(),
  'src/assets/images/marisel_menu_banner_1795799723777.jpg'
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
  'Translate',
  'Owner',
];

const CATEGORY_BADGES: Record<CommandCategory, string> = {
  'View-Once': '👁️ VIEW-ONCE & PRIVACY',
  'Music & Media': '🎵 MUSIC & MEDIA DOWNLOADER',
  AI: '🤖 GEMINI AI STUDIO',
  General: '⚡ CORE & TELEMETRY',
  Group: '🛡️ GROUP ADMINISTRATION',
  Developer: '💻 DEVELOPER & CRYPTO',
  Converters: '🔄 UNIT CONVERTERS',
  'Math & Finance': '📐 MATH & FINANCE',
  'Web & Fun': '🌐 LIVE WEB APIS & GAMES',
  Translate: '🌍 INSTANT TRANSLATE',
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
    translate: 'Translate',
    lang: 'Translate',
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

export function buildMenuBannerCaption(config: BotConfig, commandCount: number): string {
  return [
    `╔══════════════════════════════╗`,
    `║   ⚡ *𝐌𝐀𝐑𝐈𝐒𝐄𝐋-𝐗 𝐔𝐋𝐓𝐑𝐀* ⚡   ║`,
    `╚══════════════════════════════╝`,
    `◈ *Developer:* ${config.developer}`,
    `◈ *Prefix:* [ ${config.prefix} ] · *Commands:* ${commandCount}`,
    `◈ *Full Command Codex follows below* 👇`,
  ].join('\n');
}

export function buildMenuText(params: {
  config: BotConfig;
  commands: CommandDefinition[];
  uptimeMs: number;
  userName: string;
  categoryFilter?: CommandCategory | null;
  page?: number;
  includeReadMore?: boolean;
}): string {
  const {
    config,
    commands,
    uptimeMs,
    userName,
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
      `╭───〔 *${config.botName}* 〕───╮`,
      `│ Category : ${CATEGORY_BADGES[categoryFilter] || categoryFilter} (${items.length})`,
      `│ Page     : ${safePage} / ${totalPages}`,
      `│ Prefix   : [ ${p} ]`,
      `╰──────────────────────────╯`,
      ``,
    ];

    for (const cmd of slice) {
      const tag = cmd.ownerOnly ? ' *(Owner)*' : '';
      lines.push(`┃ ◈ \`${p}${cmd.name}\`${tag} — ${cmd.description}`);
    }

    if (totalPages > 1) {
      lines.push(``);
      lines.push(
        `_Next page: \`${p}menu ${categoryFilter.toLowerCase().split(' ')[0]} ${safePage < totalPages ? safePage + 1 : 1}\`_`
      );
    }
    return lines.join('\n');
  }

  const headerLines: string[] = [
    `╔═══════════════════════════════╗`,
    `║   ⚡ *𝐌𝐀𝐑𝐈𝐒𝐄𝐋-𝐗 𝐔𝐋𝐓𝐑𝐀* ⚡    ║`,
    `╚═══════════════════════════════╝`,
    `╭─❖ *𝐒𝐘𝐒𝐓𝐄𝐌 𝐓𝐄𝐋𝐄𝐌𝐄𝐓𝐑𝐘* ❖─╮`,
    `┃ ✦ *User*      : ${userName}`,
    `┃ ✦ *Developer* : ${config.developer}`,
    `┃ ✦ *Owner*     : ${ownerDisplay}`,
    `┃ ✦ *Prefix*    : [ ${p} ]`,
    `┃ ✦ *Uptime*    : ${formatDuration(uptimeMs)}`,
    `┃ ✦ *Commands*  : ${commands.length} Active`,
    `┃ ✦ *View-Once* : ${config.autoViewOnce ? 'Auto-Vault ON' : 'Manual (.vv)'}`,
    `┃ ✦ *Anti-Del*  : ${config.antiDelete ? 'Active' : 'Off'}`,
    `┃ ✦ *Music DL*  : MP3 Engine Ready`,
    `┃ ✦ *AI Engine* : ${config.aiEnabled ? config.aiModel : 'Disabled'}`,
    `╰──────────────────────────╯`,
    ``,
    `✨ *Tap "Read more" to view ALL ${commands.length} commands* ✨`,
  ];

  const categoryBlocks: string[] = [];
  for (const cat of ALL_CATEGORIES) {
    const catCmds = commands.filter((c) => c.category === cat);
    if (catCmds.length === 0) continue;

    const block: string[] = [
      `╭━━━〔 ${CATEGORY_BADGES[cat]} (${catCmds.length}) 〕━━━╮`,
    ];

    const perRow = 3;
    for (let i = 0; i < catCmds.length; i += perRow) {
      const row = catCmds
        .slice(i, i + perRow)
        .map((c) => `\`${p}${c.name}\``)
        .join('  ·  ');
      block.push(`┃ ◈ ${row}`);
    }
    block.push(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯`);
    categoryBlocks.push(block.join('\n'));
  }

  const footerLines = [
    ``,
    `╭─❖ *𝐐𝐔𝐈𝐂𝐊 𝐒𝐓𝐀𝐑𝐓* ❖─╮`,
    `┃ • \`${p}vv\` / \`${p}vv2\` — Retrieve View-Once media`,
    `┃ • \`${p}play <song>\` — Download MP3 music`,
    `┃ • \`${p}lyrics <song>\` — Live song lyrics`,
    `┃ • \`${p}ai <prompt>\` — Ask Google Gemini`,
    `┃ • \`${p}help <cmd>\` — View exact usage`,
    `┃ • \`${p}searchcmd <word>\` — Find any command`,
    `╰──────────────────────────╯`,
    `_Powered by ${config.botName} · ${config.developer}_`,
  ];

  const separator = includeReadMore ? `${WHATSAPP_READ_MORE}\n\n` : '\n\n';
  return `${headerLines.join('\n')}${separator}${categoryBlocks.join('\n\n')}\n${footerLines.join('\n')}`;
}

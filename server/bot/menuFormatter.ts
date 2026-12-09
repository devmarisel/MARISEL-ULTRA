import fs from 'fs';
import os from 'os';
import path from 'path';
import type { BotConfig, CommandCategory, CommandDefinition, MenuStyle } from '../types.ts';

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

export const CATEGORY_BADGES: Record<CommandCategory, string> = {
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

export const MENU_STYLE_LABELS: Record<MenuStyle, { title: string; desc: string }> = {
  ultra: {
    title: 'MARISEL-X Ultra Nexus',
    desc: 'Flagship cyber deck with telemetry strip and categorized grid',
  },
  matrix: {
    title: 'Cyber Matrix Terminal',
    desc: 'Monospace hacker console with ASCII telemetry boxes',
  },
  minimal: {
    title: 'Minimal Obsidian',
    desc: 'Clean editorial typography, lightweight and high-speed',
  },
  aesthetic: {
    title: 'Creative Studio',
    desc: 'Vibrant visual markers and interactive studio hotkeys',
  },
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
    path.resolve(process.cwd(), 'public/assets/images/marisel_menu_banner_1795799723777.jpg'),
    path.resolve(process.cwd(), 'public/assets/images/marisel_hero_architectural_1796323759843.jpg'),
    path.resolve(process.cwd(), 'public/assets/images/marisel_brand_emblem_1795799722725.jpg'),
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

export function resolveStyleArg(raw: string | undefined): MenuStyle | null {
  if (!raw) return null;
  const q = raw.trim().toLowerCase().replace(/^--?style=|^--?/, '');
  if (q === '1' || q === 'ultra' || q === 'nexus') return 'ultra';
  if (q === '2' || q === 'matrix' || q === 'terminal' || q === 'cyber') return 'matrix';
  if (q === '3' || q === 'minimal' || q === 'clean' || q === 'simple') return 'minimal';
  if (q === '4' || q === 'aesthetic' || q === 'studio' || q === 'creative') return 'aesthetic';
  return null;
}

function buildRamBar(percent: number): string {
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));
  const filled = Math.round((clamped / 100) * 10);
  return `[${'█'.repeat(filled)}${'░'.repeat(10 - filled)}] ${clamped}%`;
}

interface MenuParams {
  config: BotConfig;
  commands: CommandDefinition[];
  uptimeMs: number;
  userName: string;
  latencyMs?: number;
  categoryFilter?: CommandCategory | null;
  page?: number;
  includeReadMore?: boolean;
  styleOverride?: MenuStyle | null;
}

export function buildMenuText(params: MenuParams): string {
  const style: MenuStyle =
    params.styleOverride || params.config.menuStyle || 'ultra';

  switch (style) {
    case 'matrix':
      return buildMatrixMenu(params);
    case 'minimal':
      return buildMinimalMenu(params);
    case 'aesthetic':
      return buildAestheticMenu(params);
    case 'ultra':
    default:
      return buildUltraMenu(params);
  }
}

// ─────────────────────────────────────────────────────────────
// STYLE 1: MARISEL-X ULTRA (Flagship Cyber Deck)
// ─────────────────────────────────────────────────────────────
function buildUltraMenu(params: MenuParams): string {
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
    return buildCategoryBrowser(params, 'ultra');
  }

  const rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  const totalRamBytes = os.totalmem();
  const freeRamBytes = os.freemem();
  const totalRamGb = Math.max(1, Math.round(totalRamBytes / 1024 / 1024 / 1024));
  const usedHostPct = Math.round(((totalRamBytes - freeRamBytes) / totalRamBytes) * 100);
  const speedStr = `${(Math.max(45, latencyMs) / 1000).toFixed(2)}s`;

  const headerLines: string[] = [
    `┏━━━❖ *${config.botName.toUpperCase()} ULTRA* ❖━━━`,
    `┃ 👤 *OWNER*  : ${ownerDisplay}`,
    `┃ 👥 *USER*   : ${userName}`,
    `┃ ⚡ *PREFIX* : [ ${p} ]`,
    `┃ 🖥️ *HOST*   : Cloud Node (${os.platform()})`,
    `┃ 📦 *PLUGINS*: ${commands.length} active`,
    `┃ 🎨 *STYLE*  : Ultra Nexus`,
    `┃ 🛡️ *MODE*   : ${config.aiChatbotGlobal ? 'Auto-AI Live' : 'Public Secure'}`,
    `┃ 🚀 *SPEED*  : ${speedStr}`,
    `┃ ⏱️ *UPTIME* : ${formatDuration(uptimeMs)}`,
    `┃ 💾 *MEMORY* : ${rssMb} MB / ${totalRamGb} GB`,
    `┃ 🔋 *RAM*    : ${buildRamBar(usedHostPct)}`,
    `┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
  ];

  const categoryBlocks: string[] = [];
  const compactMode = commands.length > 250;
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
    `┃ • Interactive Buttons : \`${p}buttons\` · Quick Action Deck`,
    `┃ • Phone & Battery     : \`${p}phone\` · Live device telemetry`,
    `┃ • View-Once Recovery  : Reply \`${p}vv\` or \`${p}vv2\``,
    `┃ • Full Track & Audio  : \`${p}play <song title>\``,
    `┃ • Gemini AI Engine    : \`${p}ai <prompt>\``,
    `┃ • Rules & Warnings    : \`${p}rules\` · Terms & Anti-Ban guide`,
    `┃ • Change Menu Style   : \`${p}menustyle <ultra|matrix|minimal|aesthetic>\``,
    `┃ • Category Browser    : \`${p}menu <category> [page]\``,
    `┃ • Search ${commands.length}+ Cmds  : \`${p}searchcmd <keyword>\``,
    `┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `_🌈 ${config.botName} · Powered by MARISEL DEV_`,
  ];

  const separator = includeReadMore ? `${WHATSAPP_READ_MORE}\n` : '\n\n';
  return `${headerLines.join('\n')}${separator}${categoryBlocks.join('\n\n')}\n${footerLines.join('\n')}`;
}

// ─────────────────────────────────────────────────────────────
// STYLE 2: MATRIX TERMINAL (Monospace Hacker Console)
// ─────────────────────────────────────────────────────────────
function buildMatrixMenu(params: MenuParams): string {
  const {
    config,
    commands,
    uptimeMs,
    userName,
    latencyMs = 120,
    categoryFilter,
    includeReadMore = true,
  } = params;
  const p = config.prefix;
  const ownerDisplay = config.ownerNumber
    ? `${config.ownerName} (+${config.ownerNumber})`
    : config.ownerName;

  if (categoryFilter) {
    return buildCategoryBrowser(params, 'matrix');
  }

  const speedStr = `${(Math.max(45, latencyMs) / 1000).toFixed(2)}s`;
  const totalRamBytes = os.totalmem();
  const freeRamBytes = os.freemem();
  const usedHostPct = Math.round(((totalRamBytes - freeRamBytes) / totalRamBytes) * 100);

  const headerLines = [
    `╔════════════════════════════════════════════╗`,
    `║  *MARISEL-X ULTRA // CYBER MATRIX OS*      ║`,
    `╠════════════════════════════════════════════╣`,
    `║ > ROOT_ADMIN : ${ownerDisplay}`,
    `║ > CALLER_UID : ${userName}`,
    `║ > CMD_PREFIX : [ ${p} ]`,
    `║ > SYS_UPTIME : ${formatDuration(uptimeMs)}`,
    `║ > LATENCY    : ${speedStr}`,
    `║ > HOST_RAM   : ${buildRamBar(usedHostPct)}`,
    `║ > ACTIVE_MOD : ${commands.length} HANDLERS`,
    `║ > UI_THEME   : Matrix Console`,
    `╚════════════════════════════════════════════╝`,
  ];

  const categoryBlocks: string[] = [];
  for (const cat of ALL_CATEGORIES) {
    const catCmds = commands.filter((c) => c.category === cat);
    if (catCmds.length === 0) continue;

    const block: string[] = [
      `┌──[ ⚡ ${cat.toUpperCase()} :: ${catCmds.length} ]──`,
    ];
    for (let i = 0; i < catCmds.length; i += 3) {
      const row = catCmds
        .slice(i, i + 3)
        .map((c) => `${p}${c.name}${c.ownerOnly ? '*' : ''}`)
        .join('   ');
      block.push(`│ > ${row}`);
    }
    block.push(`└────────────────────────────────────────────`);
    categoryBlocks.push(block.join('\n'));
  }

  const footerLines = [
    ``,
    `┌──[ 💡 TERMINAL CHEAT SHEET ]─────────────────`,
    `│ > ${p}play <title>   : Full song audio + cover art`,
    `│ > ${p}vv             : Retrieve view-once media`,
    `│ > ${p}ai <prompt>    : Gemini intelligence call`,
    `│ > ${p}menustyle <id> : Switch menu interface`,
    `└────────────────────────────────────────────`,
    `// MARISEL DEV CYBERLAB INFRASTRUCTURE`,
  ];

  const separator = includeReadMore ? `${WHATSAPP_READ_MORE}\n` : '\n\n';
  return `${headerLines.join('\n')}${separator}${categoryBlocks.join('\n\n')}\n${footerLines.join('\n')}`;
}

// ─────────────────────────────────────────────────────────────
// STYLE 3: MINIMAL OBSIDIAN (Clean Editorial Luxury)
// ─────────────────────────────────────────────────────────────
function buildMinimalMenu(params: MenuParams): string {
  const {
    config,
    commands,
    uptimeMs,
    userName,
    latencyMs = 120,
    categoryFilter,
    includeReadMore = true,
  } = params;
  const p = config.prefix;
  const ownerDisplay = config.ownerNumber
    ? `${config.ownerName} (+${config.ownerNumber})`
    : config.ownerName;

  if (categoryFilter) {
    return buildCategoryBrowser(params, 'minimal');
  }

  const speedStr = `${(Math.max(45, latencyMs) / 1000).toFixed(2)}s`;

  const headerLines = [
    `*${config.botName.toUpperCase()} ULTRA*`,
    `_One Platform. Every Technology. Infinite Possibilities._`,
    ``,
    `• *Owner* : ${ownerDisplay}`,
    `• *User* : ${userName}`,
    `• *Prefix* : \`${p}\``,
    `• *Commands* : ${commands.length} active`,
    `• *Uptime* : ${formatDuration(uptimeMs)} · ${speedStr}`,
    `• *Style* : Minimal Obsidian`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
  ];

  const categoryBlocks: string[] = [];
  for (const cat of ALL_CATEGORIES) {
    const catCmds = commands.filter((c) => c.category === cat);
    if (catCmds.length === 0) continue;

    const block: string[] = [`*${cat.toUpperCase()}* (${catCmds.length})`];
    for (let i = 0; i < catCmds.length; i += 4) {
      const row = catCmds
        .slice(i, i + 4)
        .map((c) => `${p}${c.name}`)
        .join('  ·  ');
      block.push(`• ${row}`);
    }
    categoryBlocks.push(block.join('\n'));
  }

  const footerLines = [
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `Quick: \`${p}play <track>\` · \`${p}vv\` · \`${p}ai <query>\` · \`${p}menustyle\``,
    `_MARISEL DEV_`,
  ];

  const separator = includeReadMore ? `${WHATSAPP_READ_MORE}\n\n` : '\n\n';
  return `${headerLines.join('\n')}${separator}${categoryBlocks.join('\n\n')}\n\n${footerLines.join('\n')}`;
}

// ─────────────────────────────────────────────────────────────
// STYLE 4: CREATIVE STUDIO (Vibrant Emojis & Studio Hotkeys)
// ─────────────────────────────────────────────────────────────
function buildAestheticMenu(params: MenuParams): string {
  const {
    config,
    commands,
    uptimeMs,
    userName,
    latencyMs = 120,
    categoryFilter,
    includeReadMore = true,
  } = params;
  const p = config.prefix;

  if (categoryFilter) {
    return buildCategoryBrowser(params, 'aesthetic');
  }

  const speedStr = `${(Math.max(45, latencyMs) / 1000).toFixed(2)}s`;

  const headerLines = [
    `╭━━━ 🌟 *MARISEL-X STUDIO* 🌟 ━━━╮`,
    `│ ✦ *Creator*   : ${config.developer}`,
    `│ ✦ *User*      : ${userName}`,
    `│ ✦ *Prefix*    : [ ${p} ]`,
    `│ ✦ *Engine*    : Online & Synced (${speedStr})`,
    `│ ✦ *Library*   : ${commands.length} Tools`,
    `│ ✦ *Uptime*    : ${formatDuration(uptimeMs)}`,
    `│ ✦ *Interface* : Creative Studio`,
    `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯`,
  ];

  const categoryBlocks: string[] = [];
  for (const cat of ALL_CATEGORIES) {
    const catCmds = commands.filter((c) => c.category === cat);
    if (catCmds.length === 0) continue;

    const block: string[] = [`╭── ✨ *${cat}* (${catCmds.length})`];
    for (let i = 0; i < catCmds.length; i += 3) {
      const row = catCmds
        .slice(i, i + 3)
        .map((c) => `${p}${c.name}`)
        .join('  •  ');
      block.push(`│ 💫 ${row}`);
    }
    block.push(`╰─────────────────────────────`);
    categoryBlocks.push(block.join('\n'));
  }

  const footerLines = [
    ``,
    `╭── 🔮 *STUDIO HOTKEYS* ─────────`,
    `│ 🎵 *Music Stream* : \`${p}play <title>\``,
    `│ 👁️ *View-Once*    : \`${p}vv\` or \`${p}vv2\``,
    `│ 🤖 *Gemini AI*    : \`${p}ai <prompt>\``,
    `│ 🎨 *Style Hub*    : \`${p}menustyle\``,
    `╰─────────────────────────────`,
    `_Crafted with passion by ${config.developer}_`,
  ];

  const separator = includeReadMore ? `${WHATSAPP_READ_MORE}\n` : '\n\n';
  return `${headerLines.join('\n')}${separator}${categoryBlocks.join('\n\n')}\n${footerLines.join('\n')}`;
}

// ─────────────────────────────────────────────────────────────
// Category Browser Drilldown (Works with all styles)
// ─────────────────────────────────────────────────────────────
function buildCategoryBrowser(params: MenuParams, style: MenuStyle): string {
  const { config, commands, categoryFilter, page = 1 } = params;
  if (!categoryFilter) return '';
  const p = config.prefix;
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
    `┃ STYLE    : ${MENU_STYLE_LABELS[style]?.title || style}`,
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

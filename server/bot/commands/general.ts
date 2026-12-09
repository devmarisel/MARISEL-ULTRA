import dns from 'dns/promises';
import os from 'os';
import { userManager } from '../../auth/userManager.ts';
import { commandRegistry } from '../commandRegistry.ts';
import {
  ALL_CATEGORIES,
  buildMenuText,
  formatDuration,
  getMenuImageBuffer,
  resolveCategoryArg,
  resolveStyleArg,
  MENU_STYLE_LABELS,
} from '../menuFormatter.ts';

export function registerGeneralCommands(): void {
  commandRegistry.register({
    name: 'menu',
    aliases: ['commands', 'cmd', 'allcmds', 'fullmenu'],
    category: 'General',
    description: 'Display the full MARISEL-X ULTRA command menu with customizable styles',
    usage: 'menu [category|style] [page]',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const state = ctx.getRuntimeState();
      const uptimeMs = state.connectedAt
        ? Date.now() - new Date(state.connectedAt).getTime()
        : process.uptime() * 1000;

      const styleOverride = resolveStyleArg(ctx.args[0]) || resolveStyleArg(ctx.args[1]);
      const cat = !resolveStyleArg(ctx.args[0]) ? resolveCategoryArg(ctx.args[0]) : null;
      const page = Number(ctx.args[1]) || Number(ctx.args[0]) || 1;
      const isDashboard = ctx.chatJid === 'dashboard@local';

      if (!isDashboard && ctx.sock) {
        await ctx.sock
          .sendMessage(ctx.chatJid, { react: { text: '⚡', key: ctx.msg.key } })
          .catch(() => {});
      }

      const latencyMs = Math.max(45, Date.now() - ctx.receivedAtMs);
      const text = buildMenuText({
        config: ctx.config,
        commands: commandRegistry.listDefinitions(),
        uptimeMs,
        userName: ctx.pushName || 'User',
        latencyMs,
        categoryFilter: cat,
        page,
        includeReadMore: !isDashboard,
        styleOverride,
      });

      if (!isDashboard && ctx.config.menuImageEnabled) {
        const imgBuffer = getMenuImageBuffer();
        if (imgBuffer) {
          await ctx.sendToChat(
            ctx.chatJid,
            {
              text,
              contextInfo: {
                externalAdReply: {
                  title: `${ctx.config.botName} ULTRA`,
                  body: ctx.config.developer,
                  thumbnail: imgBuffer,
                  mediaType: 1,
                  renderLargerThumbnail: true,
                  sourceUrl: ctx.config.repoUrl,
                  showAdAttribution: true,
                },
              },
            },
            ctx.msg
          );
          return;
        }
      }

      await ctx.reply(text);
    },
  });

  commandRegistry.register({
    name: 'help',
    aliases: ['h'],
    category: 'General',
    description: 'Show usage details for a command or list categories',
    usage: 'help [command]',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const target = ctx.args[0]?.toLowerCase().replace(/^[.!#/]/, '');
      if (target) {
        const cmd = commandRegistry.get(target);
        if (!cmd) {
          await ctx.reply(
            `No command named "${target}" was found. Try \`${ctx.prefix}searchcmd ${target}\` or \`${ctx.prefix}menu\`.`
          );
          return;
        }
        const aliasesText = cmd.aliases?.length
          ? cmd.aliases.map((a) => `${ctx.prefix}${a}`).join(', ')
          : 'None';
        await ctx.reply(
          [
            `*Command Help — ${ctx.prefix}${cmd.name}*`,
            `• Category: ${cmd.category}`,
            `• Description: ${cmd.description}`,
            `• Usage: \`${ctx.prefix}${cmd.usage}\``,
            `• Aliases: ${aliasesText}`,
            `• Access: ${cmd.ownerOnly ? 'Owner Only' : 'Everyone'}`,
            `• Cooldown: ${cmd.cooldownSec}s`,
          ].join('\n')
        );
        return;
      }

      const counts = ALL_CATEGORIES.map((cat) => {
        const len = commandRegistry.listByCategory(cat).length;
        return `• *${cat}* — ${len} commands`;
      }).join('\n');

      await ctx.reply(
        [
          `*${ctx.config.botName} Help (${commandRegistry.count()} Commands)*`,
          ``,
          counts,
          ``,
          `Use \`${ctx.prefix}menu <category>\` to browse, \`${ctx.prefix}searchcmd <keyword>\` to search, or \`${ctx.prefix}help <command>\` for syntax.`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'searchcmd',
    aliases: ['findcmd'],
    category: 'General',
    description: 'Search all registered commands by keyword',
    usage: 'searchcmd <keyword>',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const q = ctx.rawArgs.trim().toLowerCase();
      if (!q) {
        await ctx.reply(`Usage: \`${ctx.prefix}searchcmd weather\``);
        return;
      }
      const matches = commandRegistry
        .listDefinitions()
        .filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.description.toLowerCase().includes(q) ||
            c.category.toLowerCase().includes(q)
        )
        .slice(0, 25);

      if (matches.length === 0) {
        await ctx.reply(`No commands matched "${q}".`);
        return;
      }

      const lines = matches.map(
        (c) => `• \`${ctx.prefix}${c.name}\` [${c.category}] — ${c.description}`
      );
      await ctx.reply(
        `*Search Results for "${q}" (${matches.length} shown)*\n\n${lines.join('\n')}`
      );
    },
  });

  commandRegistry.register({
    name: 'menustyle',
    aliases: ['stylemenu', 'setstyle', 'menutheme'],
    category: 'General',
    description: 'Switch WhatsApp menu style (ultra, matrix, minimal, aesthetic)',
    usage: 'menustyle [ultra|matrix|minimal|aesthetic|1|2|3|4]',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const current = ctx.config.menuStyle || 'ultra';
      const arg = ctx.args[0];
      const target = resolveStyleArg(arg);

      if (!target) {
        await ctx.reply(
          [
            `*MARISEL-X ULTRA — Menu Style Hub*`,
            `Active Style: *${MENU_STYLE_LABELS[current]?.title || current}*`,
            ``,
            `Available Interface Styles:`,
            `1. \`${ctx.prefix}menustyle ultra\` — ${MENU_STYLE_LABELS.ultra.desc}`,
            `2. \`${ctx.prefix}menustyle matrix\` — ${MENU_STYLE_LABELS.matrix.desc}`,
            `3. \`${ctx.prefix}menustyle minimal\` — ${MENU_STYLE_LABELS.minimal.desc}`,
            `4. \`${ctx.prefix}menustyle aesthetic\` — ${MENU_STYLE_LABELS.aesthetic.desc}`,
            ``,
            `_Or preview instantly: \`${ctx.prefix}menu matrix\` without changing default._`,
          ].join('\n')
        );
        return;
      }

      if (ctx.store) {
        ctx.store.updateConfig({ menuStyle: target });
      }

      await ctx.reply(
        `✅ Menu style updated to *${MENU_STYLE_LABELS[target].title}*!\nTry \`${ctx.prefix}menu\` to see your new interface.`
      );
    },
  });

  commandRegistry.register({
    name: 'randomcmd',
    aliases: ['rcmd', 'surprise'],
    category: 'General',
    description: 'Discover a random command from the 650+ tool registry',
    usage: 'randomcmd',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const list = commandRegistry.listDefinitions();
      const pick = list[Math.floor(Math.random() * list.length)];
      await ctx.reply(
        [
          `🎲 *Random Command Discovery*`,
          `• Name: \`${ctx.prefix}${pick.name}\``,
          `• Usage: \`${ctx.prefix}${pick.usage}\``,
          `• Category: ${pick.category}`,
          `• Description: ${pick.description}`,
          `• Access: ${pick.ownerOnly ? '👑 Owner Only' : '👥 Public'}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'topcmds',
    aliases: ['popularcmds', 'hotcmds'],
    category: 'General',
    description: 'Display the most frequently used bot commands',
    usage: 'topcmds',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const state = ctx.getRuntimeState();
      const usage = state.stats.commandUsageByName || {};
      const sorted = Object.entries(usage)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

      if (sorted.length === 0) {
        await ctx.reply(`No command usage recorded yet. Start executing commands!`);
        return;
      }

      const lines = sorted.map(
        ([name, count], i) => `${i + 1}. \`${ctx.prefix}${name}\` — *${count.toLocaleString()}* runs`
      );

      await ctx.reply(
        [
          `🔥 *Top Executed Commands (${ctx.config.botName})*`,
          ``,
          ...lines,
          ``,
          `Total system executions: ${state.stats.commandsUsed.toLocaleString()}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'cmdinfo',
    aliases: ['commandinfo', 'inspectcmd'],
    category: 'General',
    description: 'Inspect complete metadata, aliases, and syntax for any command',
    usage: 'cmdinfo <command>',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const target = (ctx.args[0] || '').toLowerCase().replace(/^[.!#/]/, '');
      if (!target) {
        await ctx.reply(`Usage: \`${ctx.prefix}cmdinfo play\``);
        return;
      }
      const cmd = commandRegistry.get(target);
      if (!cmd) {
        await ctx.reply(`Command \`${target}\` was not found. Try \`${ctx.prefix}searchcmd ${target}\`.`);
        return;
      }

      const state = ctx.getRuntimeState();
      const runs = state.stats.commandUsageByName?.[cmd.name] || 0;

      await ctx.reply(
        [
          `📋 *Command Inspector — ${ctx.prefix}${cmd.name}*`,
          `• Category    : ${cmd.category}`,
          `• Description : ${cmd.description}`,
          `• Syntax      : \`${ctx.prefix}${cmd.usage}\``,
          `• Aliases     : ${cmd.aliases?.length ? cmd.aliases.map((a) => `\`${ctx.prefix}${a}\``).join(', ') : 'None'}`,
          `• Permissions : ${cmd.ownerOnly ? '👑 Owner Only' : '👥 Public / All Users'}`,
          `• Cooldown    : ${cmd.cooldownSec}s`,
          `• Total Runs  : ${runs.toLocaleString()} executions`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'categories',
    category: 'General',
    description: 'List all command categories and counts',
    usage: 'categories',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const lines = ALL_CATEGORIES.map(
        (cat) => `• *${cat}*: ${commandRegistry.listByCategory(cat).length}`
      );
      await ctx.reply(
        `*Command Categories (${commandRegistry.count()} total)*\n\n${lines.join('\n')}`
      );
    },
  });

  commandRegistry.register({
    name: 'ping',
    category: 'General',
    description: 'Check live response latency',
    usage: 'ping',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const deltaMs = Math.max(1, Date.now() - ctx.receivedAtMs);
      await ctx.reply(
        `*Pong!*\n• Response Latency: \`${deltaMs} ms\`\n• Engine: ${ctx.config.botName}`
      );
    },
  });

  commandRegistry.register({
    name: 'alive',
    category: 'General',
    description: 'Verify bot availability and runtime summary',
    usage: 'alive',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const state = ctx.getRuntimeState();
      const waUptime = state.connectedAt
        ? formatDuration(Date.now() - new Date(state.connectedAt).getTime())
        : 'Connecting';
      const memMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
      await ctx.reply(
        [
          `*${ctx.config.botName} is Active*`,
          `• Developer: ${ctx.config.developer}`,
          `• Session Uptime: ${waUptime}`,
          `• Registered Commands: ${state.totalCommandsCount}`,
          `• View-Once Auto: ${state.config.autoViewOnce ? 'Active' : 'Manual'}`,
          `• Gemini AI: ${ctx.config.aiEnabled ? `Enabled (${ctx.config.aiModel})` : 'Disabled'}`,
          `• Memory RSS: ${memMb} MB`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'info',
    aliases: ['botinfo'],
    category: 'General',
    description: 'Display bot, environment, and platform specifications',
    usage: 'info',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const memUsed = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1);
      const totalMem = (os.totalmem() / 1024 / 1024 / 1024).toFixed(2);
      await ctx.reply(
        [
          `*${ctx.config.botName} System Info*`,
          `• Developer: ${ctx.config.developer}`,
          `• Owner: ${ctx.config.ownerName}${ctx.config.ownerNumber ? ` (+${ctx.config.ownerNumber})` : ''}`,
          `• Protocol: WhatsApp Multi-Device (Baileys)`,
          `• Commands Loaded: ${commandRegistry.count()}`,
          `• AI Provider: Google Gemini (${ctx.config.aiModel})`,
          `• Node.js: ${process.version}`,
          `• Host OS: ${os.platform()} (${os.arch()})`,
          `• Heap Used: ${memUsed} MB / Host RAM: ${totalMem} GB`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'runtime',
    aliases: ['uptime'],
    category: 'General',
    description: 'Show current bot session and server uptime',
    usage: 'runtime',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const state = ctx.getRuntimeState();
      const serverUptime = formatDuration(process.uptime() * 1000);
      const sessionUptime = state.connectedAt
        ? formatDuration(Date.now() - new Date(state.connectedAt).getTime())
        : 'Not connected';
      await ctx.reply(
        [
          `*Runtime Telemetry*`,
          `• WhatsApp Session Uptime: ${sessionUptime}`,
          `• Server Process Uptime: ${serverUptime}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'speed',
    category: 'General',
    description: 'Measure real event-loop and execution speed',
    usage: 'speed',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const startNs = process.hrtime.bigint();
      await new Promise((resolve) => setImmediate(resolve));
      const loopMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      const msgDeltaMs = Math.max(1, Date.now() - ctx.receivedAtMs);
      await ctx.reply(
        [
          `*Speed Diagnostics*`,
          `• Dispatch Latency: \`${msgDeltaMs} ms\``,
          `• Event Loop Tick: \`${loopMs.toFixed(2)} ms\``,
          `• CPU Cores: ${os.cpus().length}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'repo',
    aliases: ['source'],
    category: 'General',
    description: 'View project repository and stack details',
    usage: 'repo',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      await ctx.reply(
        [
          `*${ctx.config.botName} Repository*`,
          `• Developer: ${ctx.config.developer}`,
          `• Repository: ${ctx.config.repoUrl}`,
          `• Stack: Node.js · Baileys MD · Google Gemini · Express · Socket.IO`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'status',
    aliases: ['stats'],
    category: 'General',
    description: 'View live traffic counters and operational status',
    usage: 'status',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const state = ctx.getRuntimeState();
      await ctx.reply(
        [
          `*${ctx.config.botName} Live Status*`,
          `• Connection: ${state.status.toUpperCase()}`,
          `• Messages Received: ${state.stats.messagesReceived}`,
          `• Messages Sent: ${state.stats.messagesSent}`,
          `• Commands Executed: ${state.stats.commandsUsed}`,
          `• AI Replies Sent: ${state.stats.aiReplies}`,
          `• View-Once Recovered: ${state.stats.viewOnceRecovered}`,
          `• Deleted Recovered: ${state.stats.deletedRecovered}`,
          `• Known Chats: ${state.knownChatsCount}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'jid',
    category: 'General',
    description: 'Show the WhatsApp JID of the current chat and sender',
    usage: 'jid',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      await ctx.reply(
        [
          `*WhatsApp Identifiers*`,
          `• Chat JID: \`${ctx.chatJid}\``,
          `• Sender JID: \`${ctx.senderJid}\``,
          `• Phone Digits: \`+${ctx.senderPhone}\``,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'whoami',
    category: 'General',
    description: 'Display your sender profile and owner permission status',
    usage: 'whoami',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      await ctx.reply(
        [
          `*Sender Identity*`,
          `• Name: ${ctx.pushName}`,
          `• Number: +${ctx.senderPhone}`,
          `• Owner Privileges: ${ctx.isOwner ? 'Yes (Owner)' : 'Standard User'}`,
          `• Chat Type: ${ctx.isGroup ? 'Group' : 'Direct Message'}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'ram',
    category: 'General',
    description: 'Check live Node.js process and host RAM usage',
    usage: 'ram',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const mem = process.memoryUsage();
      const freeMb = (os.freemem() / 1024 / 1024).toFixed(0);
      const totalMb = (os.totalmem() / 1024 / 1024).toFixed(0);
      await ctx.reply(
        [
          `*Memory Usage*`,
          `• RSS: ${(mem.rss / 1024 / 1024).toFixed(1)} MB`,
          `• Heap Used: ${(mem.heapUsed / 1024 / 1024).toFixed(1)} MB`,
          `• Host Free / Total: ${freeMb} MB / ${totalMb} MB`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'cpu',
    category: 'General',
    description: 'Show CPU architecture, model, and load averages',
    usage: 'cpu',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const cpus = os.cpus();
      const load = os.loadavg().map((n) => n.toFixed(2)).join(', ');
      await ctx.reply(
        [
          `*CPU Diagnostics*`,
          `• Model: ${cpus[0]?.model || 'Unknown'}`,
          `• Cores: ${cpus.length}`,
          `• Load Avg (1m/5m/15m): ${load}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'nodever',
    category: 'General',
    description: 'Display Node.js runtime and V8 versions',
    usage: 'nodever',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      await ctx.reply(
        `Node.js: \`${process.version}\` · V8: \`${process.versions.v8}\` · OpenSSL: \`${process.versions.openssl}\``
      );
    },
  });

  commandRegistry.register({
    name: 'pinghost',
    category: 'General',
    description: 'Measure DNS + TCP resolution time for a domain',
    usage: 'pinghost <domain>',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      const domain = (ctx.args[0] || 'whatsapp.com')
        .replace(/^https?:\/\//i, '')
        .split('/')[0]
        .trim();
      const start = Date.now();
      try {
        const res = await dns.lookup(domain);
        const ms = Date.now() - start;
        await ctx.reply(
          `Resolved \`${domain}\` -> \`${res.address}\` (IPv${res.family}) in \`${ms} ms\`.`
        );
      } catch (err) {
        await ctx.reply(
          `Failed to resolve ${domain}: ${err instanceof Error ? err.message : 'Error'}`
        );
      }
    },
  });

  commandRegistry.register({
    name: 'syshealth',
    aliases: ['health', 'diagnostics'],
    category: 'General',
    description: 'Run full bot, battery, memory, shield, and uptime health diagnostics',
    usage: 'syshealth',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const state = ctx.getRuntimeState();
      const mem = process.memoryUsage();
      const rssMb = (mem.rss / 1024 / 1024).toFixed(1);
      const heapMb = (mem.heapUsed / 1024 / 1024).toFixed(1);
      const serverUp = formatDuration(process.uptime() * 1000);
      const waUp = state.connectedAt
        ? formatDuration(Date.now() - new Date(state.connectedAt).getTime())
        : 'Offline';
      const batteryStr =
        state.batteryLevel !== undefined && state.batteryLevel !== null
          ? `${state.batteryLevel}% (${state.phonePlugged ? '🔌 Charging' : '🔋 Battery'})`
          : 'Awaiting phone sync';

      await ctx.reply(
        [
          `🩺 *${ctx.config.botName} System Health*`,
          `• 📡 WhatsApp Link: *${state.status.toUpperCase()}* (${state.devicePlatform || os.platform()})`,
          `• 🔋 Phone Battery: ${batteryStr}`,
          `• ⏱️ Session Uptime: ${waUp} · Server: ${serverUp}`,
          `• 🧠 Memory Usage: ${heapMb} MB heap · ${rssMb} MB RSS`,
          `• 🛡️ Anti-Bug Shield: ${state.stats.crashPayloadsBlocked || 0} blocked · ${state.stats.antiBanDelaysApplied || 0} paced`,
          `• 🤖 AI Engine: ${state.geminiConfigured ? `Ready (${ctx.config.aiModel})` : 'Key Required'}`,
          `• ⚙️ Commands Loaded: ${state.totalCommandsCount}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'plan',
    aliases: ['trial', 'subscription'],
    category: 'General',
    description: 'Check your 10-day free trial status, remaining days, or Pro plan tier',
    usage: 'plan',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const safe = ctx.userId ? userManager.getSafeUserById(ctx.userId) : undefined;
      if (!safe) {
        await ctx.reply(
          `💎 *${ctx.config.botName} Membership*\n• Active Tier: 10-Day Free Trial / Multi-Device Sandbox\n• Commands Loaded: ${commandRegistry.count()}`
        );
        return;
      }

      if (safe.role === 'admin' || safe.plan === 'unlimited') {
        await ctx.reply(
          [
            `👑 *${ctx.config.botName} Unlimited Plan*`,
            `• Account: ${safe.email}`,
            `• Plan Tier: *UNLIMITED ADMIN*`,
            `• Expiration: Never expires`,
          ].join('\n')
        );
        return;
      }

      if (safe.plan === 'pro') {
        await ctx.reply(
          [
            `💎 *${ctx.config.botName} Pro Membership*`,
            `• Account: ${safe.email}`,
            `• Plan Tier: *PRO ACTIVE*`,
            `• Status: Full access unlocked`,
          ].join('\n')
        );
        return;
      }

      const expLabel = safe.trialExpiresAt
        ? new Date(safe.trialExpiresAt).toLocaleDateString()
        : 'Active 10-day window';
      await ctx.reply(
        [
          `⏳ *${ctx.config.botName} 10-Day Free Trial*`,
          `• Account: ${safe.email}`,
          `• Remaining Time: *${safe.daysRemaining} day(s)* (${safe.hoursRemaining}h left)`,
          `• Status: ${safe.isTrialExpired ? '❌ Trial Expired' : '✅ Active Trial'}`,
          `• Ends On: ${expLabel}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'prefixinfo',
    category: 'General',
    description: 'Display current active bot command prefix',
    usage: 'prefixinfo',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      await ctx.reply(`Active command prefix is \`${ctx.prefix}\`. Example: \`${ctx.prefix}menu\``);
    },
  });

  commandRegistry.register({
    name: 'hostuptime',
    category: 'General',
    description: 'Display host operating system uptime',
    usage: 'hostuptime',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      await ctx.reply(`Host OS Uptime: *${formatDuration(os.uptime() * 1000)}*`);
    },
  });
}

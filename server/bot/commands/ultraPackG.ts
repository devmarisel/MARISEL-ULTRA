import crypto from 'crypto';
import os from 'os';
import QRCode from 'qrcode';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';
import { formatDuration } from '../menuFormatter.ts';

export function registerUltraPackG(): void {
  const reg = (
    name: string,
    description: string,
    usage: string,
    execute: (ctx: CommandContext) => Promise<void>,
    category: 'General' | 'Automation & Plugins' | 'Music & Media' | 'Web & Fun' = 'General',
    aliases?: string[]
  ) => {
    commandRegistry.register({
      name,
      description,
      usage,
      category,
      aliases,
      cooldownSec: 2,
      ownerOnly: false,
      execute,
    });
  };

  reg(
    'buttons',
    'Open the interactive WhatsApp quick-action button deck',
    'buttons',
    async (ctx) => {
      const p = ctx.prefix;
      const state = ctx.getRuntimeState();
      const batteryStr =
        state.batteryLevel !== undefined && state.batteryLevel !== null
          ? `🔋 ${state.batteryLevel}% ${state.phonePlugged ? '⚡ Charging' : ''}`
          : '📱 Synced';

      const body = [
        `🌈 *${ctx.config.botName} INTERACTIVE CONSOLE*`,
        `👋 Hello *${ctx.pushName}*! Tap a quick-action button below or reply with a command:`,
        ``,
        `📱 *Phone:* ${state.botPhone ? `+${state.botPhone}` : 'Linked'} (${batteryStr})`,
        `🛡️ *Shields:* Anti-Bug ${ctx.config.antiBugShield ? '🟢 ON' : '🔴 OFF'} · Anti-Ban ${ctx.config.antiBanProtection ? '🟢 ON' : '🔴 OFF'}`,
        `📦 *Plugins:* ${state.totalCommandsCount} ready`,
      ].join('\n');

      if (ctx.sendButtons) {
        await ctx.sendButtons(
          ctx.chatJid,
          {
            title: `✨ ${ctx.config.botName} Quick Deck`,
            body,
            footer: '⚡ Powered by MARISEL DEV · Tap any button',
            buttons: [
              { id: `${p}menu`, text: '📜 Full Menu' },
              { id: `${p}phone`, text: '🔋 Phone & Battery' },
              { id: `${p}shield`, text: '🛡️ Security Shield' },
              { id: `${p}rules`, text: '⚖️ Rules & Terms' },
            ],
          },
          ctx.msg
        );
        return;
      }

      await ctx.reply(body);
    },
    'General',
    ['quick', 'btn', 'quickmenu', 'panel']
  );

  reg(
    'phone',
    'Pull live battery percentage, charging state, and connected phone telemetry',
    'phone',
    async (ctx) => {
      const state = ctx.getRuntimeState();
      const uptimeMs = state.connectedAt
        ? Date.now() - new Date(state.connectedAt).getTime()
        : 0;
      const batteryPct =
        state.batteryLevel !== undefined && state.batteryLevel !== null
          ? `${state.batteryLevel}%`
          : 'Awaiting live phone sync event';
      const powerStatus =
        state.phonePlugged === true
          ? '⚡ Charging (Plugged in)'
          : state.phonePlugged === false
            ? '🔋 Running on Battery'
            : '🔌 Power telemetry pending';

      const lines = [
        `📱 *CONNECTED PHONE & BATTERY TELEMETRY*`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `• Number: *${state.botPhone ? `+${state.botPhone}` : 'Not linked'}*`,
        `• Account Name: *${state.botPushName || 'MARISEL Device'}*`,
        `• Connection: ${state.status === 'connected' ? '🟢 Online & Linked' : '🟡 ' + state.status}`,
        `• Battery Percentage: *${batteryPct}*`,
        `• Power State: *${powerStatus}*`,
        `• Device Platform: *${state.devicePlatform || os.platform()}*`,
        `• Latency: *${state.lastLatencyMs ? `${state.lastLatencyMs}ms` : 'Measuring...'}*`,
        `• Session Uptime: *${uptimeMs > 0 ? formatDuration(uptimeMs) : '0s'}*`,
      ];

      if (ctx.sendButtons) {
        await ctx.sendButtons(
          ctx.chatJid,
          {
            title: '📱 Device & Battery Status',
            body: lines.join('\n'),
            footer: '🔋 Real-time WhatsApp Multi-Device Telemetry',
            buttons: [
              { id: `${ctx.prefix}phone`, text: '🔄 Refresh Battery' },
              { id: `${ctx.prefix}buttons`, text: '🎛️ Quick Deck' },
            ],
          },
          ctx.msg
        );
        return;
      }

      await ctx.reply(lines.join('\n'));
    },
    'General',
    ['battery', 'device', 'phonestatus']
  );

  reg(
    'rules',
    'View MARISEL-X ULTRA community rules, anti-ban warnings, and terms & conditions',
    'rules',
    async (ctx) => {
      const p = ctx.prefix;
      const text = [
        `📜 *${ctx.config.botName} — RULES, WARNINGS & TERMS*`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `⚖️ *COMMUNITY RULES:*`,
        `1️⃣ *Respect Privacy:* Never stalk, harass, or redistribute private View-Once media maliciously.`,
        `2️⃣ *Zero Spam Policy:* Do not flood groups or DMs with unsolicited bulk promotions.`,
        `3️⃣ *Zero Crash Payloads:* Sending virtex/trava crash bugs results in automatic Anti-Bug Shield blocks.`,
        ``,
        `⚠️ *ANTI-BAN WARNINGS:*`,
        `• Keep \`${p}antiban on\` active so replies simulate natural human typing.`,
        `• Never blast unknown contacts repeatedly — WhatsApp flags rapid cold bursts.`,
        `• Official Meta Cloud API requires paid business templates; companion bots stay safe via smart pacing.`,
        ``,
        `📑 *TERMS & CONDITIONS:*`,
        `• You remain solely responsible for compliance with WhatsApp Terms of Service.`,
        `• MARISEL DEV provides automation, AI, and security shields "as-is" to protect and empower your account.`,
      ].join('\n');

      await ctx.reply(text);
    },
    'General',
    ['terms', 'warns', 'tos', 'policy']
  );

  reg(
    'qr',
    'Generate a crisp QR code image from any link or text',
    'qr <text or url>',
    async (ctx) => {
      const input = ctx.rawArgs.trim();
      if (!input) {
        await ctx.reply(`🔗 Usage: \`${ctx.prefix}qr https://example.com\``);
        return;
      }
      try {
        const buffer = await QRCode.toBuffer(input, {
          width: 512,
          margin: 2,
          color: { dark: '#0F172A', light: '#FFFFFF' },
        });
        await ctx.sendToChat(
          ctx.chatJid,
          {
            image: buffer,
            caption: `🔗 *QR Code Generated*\n📦 Content: \`${input.slice(0, 120)}\``,
          },
          ctx.msg
        );
      } catch (err) {
        await ctx.reply(`⚠️ Failed to generate QR code: ${err instanceof Error ? err.message : 'Error'}`);
      }
    },
    'Automation & Plugins',
    ['qrcode', 'makeqr']
  );

  reg(
    'shorturl',
    'Shorten a long web URL cleanly using is.gd',
    'shorturl <https://url>',
    async (ctx) => {
      const url = ctx.rawArgs.trim();
      if (!/^https?:\/\//i.test(url)) {
        await ctx.reply(`🔗 Usage: \`${ctx.prefix}shorturl https://github.com/whiskeysockets/Baileys\``);
        return;
      }
      try {
        const res = await fetch(
          `https://is.gd/create.php?format=simple&url=${encodeURIComponent(url)}`,
          { signal: AbortSignal.timeout(7000) }
        );
        const short = (await res.text()).trim();
        if (!res.ok || !short.startsWith('http')) {
          throw new Error(short || 'Shortener failed');
        }
        await ctx.reply(`🔗 *SHORTENED LINK READY*\n\n• Original: ${url}\n• Short URL: *${short}*`);
      } catch (err) {
        await ctx.reply(`⚠️ URL shortener unavailable: ${err instanceof Error ? err.message : 'Error'}`);
      }
    },
    'Automation & Plugins',
    ['shorten', 'tiny']
  );

  reg(
    'github',
    'Fetch live GitHub user profile statistics',
    'github <username>',
    async (ctx) => {
      const user = ctx.rawArgs.trim().replace(/^@/, '');
      if (!user) {
        await ctx.reply(`💻 Usage: \`${ctx.prefix}github torvalds\``);
        return;
      }
      try {
        const res = await fetch(`https://api.github.com/users/${encodeURIComponent(user)}`, {
          headers: { 'User-Agent': 'MARISEL-X-ULTRA' },
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) {
          await ctx.reply(`⚠️ GitHub user "${user}" was not found.`);
          return;
        }
        const data = (await res.json()) as any;
        await ctx.reply(
          [
            `💻 *GITHUB PROFILE — ${data.login}*`,
            `• Name: *${data.name || data.login}*`,
            `• Bio: ${data.bio || 'No bio set'}`,
            `• Public Repos: *${data.public_repos ?? 0}*`,
            `• Followers: *${data.followers ?? 0}* · Following: *${data.following ?? 0}*`,
            `• Location: ${data.location || 'Remote'}`,
            `• Profile: ${data.html_url}`,
          ].join('\n')
        );
      } catch (err) {
        await ctx.reply(`⚠️ GitHub lookup failed: ${err instanceof Error ? err.message : 'Network error'}`);
      }
    },
    'Automation & Plugins',
    ['gh', 'gituser']
  );

  reg(
    'flip',
    'Flip a coin (Heads or Tails)',
    'flip',
    async (ctx) => {
      const res = crypto.randomInt(0, 2) === 0 ? 'Heads 🪙' : 'Tails 🪙';
      await ctx.reply(`🪙 *Coin Flip Result:* *${res}*`);
    },
    'Web & Fun',
    ['coinflip', 'toss']
  );

  reg(
    'roll',
    'Roll a 6-sided or N-sided dice',
    'roll [sides]',
    async (ctx) => {
      const sides = Math.min(1000, Math.max(2, parseInt(ctx.rawArgs.trim(), 10) || 6));
      const rolled = crypto.randomInt(1, sides + 1);
      await ctx.reply(`🎲 *Dice Roll (d${sides}):* You rolled *${rolled}*!`);
    },
    'Web & Fun',
    ['dice']
  );

  reg(
    '8ball',
    'Ask the Magic 8-Ball a yes/no question',
    '8ball <question>',
    async (ctx) => {
      const q = ctx.rawArgs.trim();
      if (!q) {
        await ctx.reply(`🎱 Ask a question: \`${ctx.prefix}8ball Will today be awesome?\``);
        return;
      }
      const answers = [
        'It is certain ✅',
        'Without a doubt 🌟',
        'Yes — definitely 🎯',
        'Most likely 👍',
        'Ask again later ⏳',
        'Cannot predict now 🔮',
        'Don’t count on it ❌',
        'Outlook not so good ⚠️',
      ];
      const pick = answers[crypto.randomInt(0, answers.length)];
      await ctx.reply(`🎱 *Magic 8-Ball*\n• Question: _${q}_\n• Answer: *${pick}*`);
    },
    'Web & Fun',
    ['magic8', 'fortune']
  );

  reg(
    'color',
    'Inspect HEX/RGB color values and complementary palette notes',
    'color <hex>',
    async (ctx) => {
      const raw = ctx.rawArgs.trim().replace(/^#/, '');
      if (!/^[0-9a-fA-F]{6}$/.test(raw)) {
        await ctx.reply(`🎨 Usage: \`${ctx.prefix}color #7C3AED\``);
        return;
      }
      const r = parseInt(raw.slice(0, 2), 16);
      const g = parseInt(raw.slice(2, 4), 16);
      const b = parseInt(raw.slice(4, 6), 16);
      const inv = [255 - r, 255 - g, 255 - b]
        .map((n) => n.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
      await ctx.reply(
        `🎨 *COLOR PALETTE INSPECTOR*\n\n` +
        `• HEX: \`#${raw.toUpperCase()}\`\n` +
        `• RGB: \`rgb(${r}, ${g}, ${b})\`\n` +
        `• Complementary HEX: \`#${inv}\``
      );
    },
    'Automation & Plugins',
    ['hex', 'palette']
  );
}

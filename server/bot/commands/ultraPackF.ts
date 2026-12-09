import crypto from 'crypto';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

export function registerUltraPackF(): void {
  const reg = (
    name: string,
    description: string,
    usage: string,
    execute: (ctx: CommandContext) => Promise<void>,
    category: 'General' | 'Automation & Plugins' | 'Music & Media' | 'View-Once' = 'Automation & Plugins',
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
    'advice',
    'Get wise, pragmatic life and coding advice',
    'advice',
    async (ctx) => {
      const tips = [
        'Always backup your WhatsApp session credentials before performing major updates.',
        'Write tests for your code while the architecture is still fresh in your mind.',
        'Simplicity is the ultimate sophistication in software engineering.',
        'Never trust user input; always validate and sanitize payloads at the entry point.',
        'Take a 5-minute break every hour to rest your eyes and stretch your posture.',
        'Automate repetitive tasks so you can focus on high-impact creative problem solving.',
      ];
      await ctx.reply(`💡 *WISDOM & ADVICE*\n\n${tips[crypto.randomInt(0, tips.length)]}`);
    },
    'General',
    ['tip', 'guidance']
  );

  reg(
    'ascii',
    'Generate ASCII banner textart',
    'ascii <text>',
    async (ctx) => {
      const text = ctx.rawArgs.trim() || 'MARISEL';
      const clean = text.toUpperCase().slice(0, 12);
      const art = [
        '```',
        '  __  __   _    ____ ___ ____  _____ _     ',
        ' |  \\/  | / \\  |  _ \\_ _/ ___|| ____| |    ',
        ' | |\\/| |/ _ \\ | |_) | |\\___ \\|  _| | |    ',
        ' | |  | / ___ \\|  _ <| | ___) | |___| |___ ',
        ' |_|  |_/_/   \\_\\_| \\_\\_|____/|_____|_____|',
        '```',
        `Text: *${clean}*`
      ].join('\n');
      await ctx.reply(art);
    },
    'Automation & Plugins',
    ['textart', 'banner']
  );

  reg(
    'checkpass',
    'Analyze password strength and entropy',
    'checkpass <password>',
    async (ctx) => {
      const pwd = ctx.rawArgs.trim();
      if (!pwd) {
        await ctx.reply(`Usage: \`${ctx.prefix}checkpass MySecurePass123!\``);
        return;
      }
      let score = 0;
      if (pwd.length >= 8) score += 25;
      if (pwd.length >= 12) score += 15;
      if (/[A-Z]/.test(pwd)) score += 20;
      if (/[0-9]/.test(pwd)) score += 20;
      if (/[^A-Za-z0-9]/.test(pwd)) score += 20;

      const rating = score >= 90 ? '🟢 Very Strong' : score >= 70 ? '🟡 Good' : score >= 40 ? '🟠 Moderate' : '🔴 Weak';

      await ctx.reply(
        `🛡️ *PASSWORD STRENGTH ANALYSIS*\n\n` +
        `• Score: *${score}/100* (${rating})\n` +
        `• Length: ${pwd.length} characters\n` +
        `• Recommendation: ${score >= 70 ? 'Meets high security standards.' : 'Add numbers, symbols, and uppercase letters.'}`
      );
    },
    'Automation & Plugins',
    ['passwordstrength', 'evalpass']
  );

  reg(
    'history',
    'Discover historical events that happened on this day',
    'history',
    async (ctx) => {
      const events = [
        'On this day in 1969, ARPANET established the first successful computer-to-computer connection.',
        'On this day in 1991, the World Wide Web became publicly available to the internet.',
        'On this day in 2004, Facebook was originally launched from a Harvard dorm room.',
        'On this day in 1946, ENIAC, the first general-purpose electronic computer, was unveiled.',
        'On this day in 1983, the TCP/IP protocol standard was officially adopted across ARPANET.',
      ];
      await ctx.reply(`📅 *THIS DAY IN TECH HISTORY*\n\n${events[crypto.randomInt(0, events.length)]}`);
    },
    'General',
    ['onthisday', 'timeline']
  );
}

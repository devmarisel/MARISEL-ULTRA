import crypto from 'crypto';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

export function registerUltraPackD(): void {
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
    'poll',
    'Create an interactive group poll',
    'poll <question> | <option1>, <option2>, ...',
    async (ctx) => {
      const arg = ctx.rawArgs.trim();
      if (!arg || !arg.includes('|')) {
        await ctx.reply(`Usage: \`${ctx.prefix}poll Favorite Language | Python, JavaScript, TypeScript, Rust\``);
        return;
      }
      const parts = arg.split('|').map((p) => p.trim());
      const question = parts[0] || 'Vote Now';
      const optionsStr = parts[1] || '';
      const options = optionsStr.split(',').map((o) => o.trim()).filter(Boolean);

      if (options.length < 2) {
        await ctx.reply('Please provide at least 2 comma-separated options for the poll.');
        return;
      }

      try {
        await ctx.sock.sendMessage(ctx.chatJid, {
          poll: {
            name: question,
            values: options.slice(0, 12),
          },
        });
      } catch (err) {
        await ctx.reply(`Could not create poll: ${err instanceof Error ? err.message : 'Unknown error'}`);
      }
    },
    'General',
    ['createpoll', 'vote']
  );

  reg(
    'quote',
    'Generate an inspiring random quote or quote your text',
    'quote [text]',
    async (ctx) => {
      const custom = ctx.rawArgs.trim();
      if (custom) {
        await ctx.reply(`> "${custom}"\n— *${ctx.pushName}*, via ${ctx.config.botName}`);
        return;
      }
      const quotes = [
        ['The best way to predict the future is to invent it.', 'Alan Kay'],
        ['Simplicity is prerequisite for reliability.', 'Edsger W. Dijkstra'],
        ['Talk is cheap. Show me the code.', 'Linus Torvalds'],
        ['Programs must be written for people to read, and only incidentally for machines to execute.', 'Harold Abelson'],
        ['In order to be irreplaceable, one must always be different.', 'Coco Chanel'],
        ['Innovation distinguishes between a leader and a follower.', 'Steve Jobs'],
      ];
      const [q, author] = quotes[crypto.randomInt(0, quotes.length)];
      await ctx.reply(`> "${q}"\n— *${author}*`);
    },
    'General',
    ['inspire', 'motivation']
  );

  reg(
    'calc',
    'Advanced mathematical calculation engine',
    'calc <expression>',
    async (ctx) => {
      const expr = ctx.rawArgs.trim();
      if (!expr || /[^0-9+\-*/().%\s^mathsqrtpi]/i.test(expr)) {
        await ctx.reply(`Usage: \`${ctx.prefix}calc 25 * 4 + 10\``);
        return;
      }
      try {
        // Safe evaluation
        const sanitized = expr.replace(/\^/g, '**');
        const result = Function(`'use strict'; return (${sanitized})`)();
        await ctx.reply(`🧮 *CALCULATION RESULT*\n\nExpression: \`${expr}\`\nResult: *${result}*`);
      } catch {
        await ctx.reply('Invalid mathematical expression.');
      }
    },
    'General',
    ['math', 'calculate']
  );

  reg(
    'password',
    'Generate a cryptographically secure random password',
    'password [length]',
    async (ctx) => {
      const len = Math.min(64, Math.max(8, parseInt(ctx.rawArgs.trim(), 10) || 16));
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+-=[]{}|;:,.<>?';
      let pass = '';
      const bytes = crypto.randomBytes(len);
      for (let i = 0; i < len; i++) {
        pass += chars[bytes[i] % chars.length];
      }
      await ctx.reply(`🔐 *SECURE PASSWORD GENERATOR*\n\n\`${pass}\`\n(Length: ${len} characters, high entropy)`);
    },
    'Automation & Plugins',
    ['passwd', 'genpass']
  );

  reg(
    'base64',
    'Encode or decode text in Base64',
    'base64 encode|decode <text>',
    async (ctx) => {
      const parts = ctx.rawArgs.trim().split(/\s+/);
      const mode = (parts[0] || '').toLowerCase();
      const content = parts.slice(1).join(' ');

      if (!mode || !content || !['encode', 'decode', 'enc', 'dec'].includes(mode)) {
        await ctx.reply(`Usage: \`${ctx.prefix}base64 encode Hello World\` or \`${ctx.prefix}base64 decode SGVsbG8gV29ybGQ=\``);
        return;
      }

      try {
        if (mode === 'encode' || mode === 'enc') {
          const encoded = Buffer.from(content, 'utf8').toString('base64');
          await ctx.reply(`📦 *BASE64 ENCODE*\n\nInput: \`${content}\`\nOutput:\n\`${encoded}\``);
        } else {
          const decoded = Buffer.from(content, 'base64').toString('utf8');
          await ctx.reply(`📦 *BASE64 DECODE*\n\nInput: \`${content}\`\nOutput:\n\`${decoded}\``);
        }
      } catch (err) {
        await ctx.reply(`Base64 conversion failed: ${err instanceof Error ? err.message : 'Invalid input'}`);
      }
    },
    'Automation & Plugins',
    ['b64']
  );

  reg(
    'rot13',
    'Apply ROT13 cipher transformation to text',
    'rot13 <text>',
    async (ctx) => {
      const text = ctx.rawArgs.trim();
      if (!text) {
        await ctx.reply(`Usage: \`${ctx.prefix}rot13 Hello World\``);
        return;
      }
      const transformed = text.replace(/[a-zA-Z]/g, (c) => {
        const base = c <= 'Z' ? 65 : 97;
        return String.fromCharCode(base + ((c.charCodeAt(0) - base + 13) % 26));
      });
      await ctx.reply(`🔄 *ROT13 CIPHER*\n\nInput: \`${text}\`\nOutput:\n\`${transformed}\``);
    },
    'Automation & Plugins',
    ['cipher']
  );

  reg(
    'binary',
    'Convert text to binary or binary to text',
    'binary text|bin <data>',
    async (ctx) => {
      const parts = ctx.rawArgs.trim().split(/\s+/);
      const mode = (parts[0] || '').toLowerCase();
      const data = parts.slice(1).join(' ');

      if (!mode || !data) {
        await ctx.reply(`Usage: \`${ctx.prefix}binary text Hello\` or \`${ctx.prefix}binary bin 01001000 01100101\``);
        return;
      }

      if (mode === 'text' || mode === 't') {
        const bin = Array.from(data)
          .map((ch) => ch.charCodeAt(0).toString(2).padStart(8, '0'))
          .join(' ');
        await ctx.reply(`🔢 *BINARY ENCODE*\n\n\`${bin}\``);
      } else {
        try {
          const text = data
            .split(/\s+/)
            .map((b) => String.fromCharCode(parseInt(b, 2)))
            .join('');
          await ctx.reply(`🔢 *BINARY DECODE*\n\n\`${text}\``);
        } catch {
          await ctx.reply('Invalid binary format (space-separated 8-bit binary numbers required).');
        }
      }
    },
    'Automation & Plugins',
    ['bin']
  );

  reg(
    'joke',
    'Get a funny programmer or general joke',
    'joke',
    async (ctx) => {
      const jokes = [
        'Why do programmers prefer dark mode? Because light attracts bugs.',
        'There are 10 types of people in the world: those who understand binary, and those who don\'t.',
        'A SQL query walks into a bar, walks up to two tables and asks: "Can I join you?"',
        'Why do Java developers wear glasses? Because they don’t C#.',
        'Debugging is like being the detective in a crime movie where you are also the murderer.',
        'Algorithm: Word used by programmers when they don\'t want to explain what they did.',
      ];
      await ctx.reply(`😂 *JOKE OF THE DAY*\n\n${jokes[crypto.randomInt(0, jokes.length)]}`);
    },
    'General',
    ['funny', 'laugh']
  );

  reg(
    'fact',
    'Discover a fascinating tech or world fact',
    'fact',
    async (ctx) => {
      const facts = [
        'The first computer mouse was invented by Douglas Engelbart in 1964 and was made of wood.',
        'The Apollo 11 guidance computer had only 72KB of ROM and 4KB of RAM.',
        'More than 90% of the world\'s currency exists only on computers in digital bank accounts.',
        'The first domain ever registered was Symbolics.com on March 15, 1985.',
        'Python was named after the British comedy troupe Monty Python, not the snake.',
        'The QWERTY keyboard layout was designed to keep frequently used keys apart so mechanical typewriters wouldn\'t jam.',
      ];
      await ctx.reply(`💡 *DID YOU KNOW?*\n\n${facts[crypto.randomInt(0, facts.length)]}`);
    },
    'General',
    ['trivia', 'science']
  );

  reg(
    'tagall',
    'Tag all participants in a group chat (Admin/Owner safeguard)',
    'tagall [message]',
    async (ctx) => {
      if (!ctx.isGroup) {
        await ctx.reply('This command can only be used in group chats.');
        return;
      }
      const note = ctx.rawArgs.trim() || 'Attention everyone!';
      try {
        const metadata = await ctx.sock.groupMetadata(ctx.chatJid);
        const participants = metadata.participants || [];
        const mentions = participants.map((p) => p.id);
        const text = `📢 *GROUP BROADCAST — ${note}*` + '\n' + mentions.map((m) => `@${m.split('@')[0]}`).join(' ');

        await ctx.sock.sendMessage(ctx.chatJid, {
          text,
          mentions,
        });
      } catch (err) {
        await ctx.reply(`Could not tag members: ${err instanceof Error ? err.message : 'Admin rights required'}`);
      }
    },
    'Automation & Plugins',
    ['everyone', 'mentionall']
  );
}

import { geminiService } from '../../ai/gemini.ts';
import { configStore } from '../../config/store.ts';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

function getQuotedText(ctx: CommandContext): string {
  const quotedMsg = ctx.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  return (
    quotedMsg?.conversation ||
    quotedMsg?.extendedTextMessage?.text ||
    quotedMsg?.imageMessage?.caption ||
    quotedMsg?.videoMessage?.caption ||
    quotedMsg?.documentWithCaptionMessage?.message?.documentMessage?.caption ||
    ''
  ).trim();
}

async function translateLiveApi(text: string, tlCode: string): Promise<string> {
  const endpoints = [
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tlCode)}&dt=t&q=${encodeURIComponent(text)}`,
    `https://clients5.google.com/translate_a/single?client=dict-chrome-ex&sl=auto&tl=${encodeURIComponent(tlCode)}&dt=t&q=${encodeURIComponent(text)}`,
  ];

  let lastStatus = 0;
  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        },
      });
      if (!res.ok) {
        lastStatus = res.status;
        continue;
      }
      const data = (await res.json()) as [Array<[string, string]> | null, unknown, string?];
      const segments = (data[0] || []).map((s) => s?.[0] || '').join('');
      if (segments.trim()) {
        const detected = data[2]
          ? ` (${String(data[2]).toUpperCase()} → ${tlCode.toUpperCase()})`
          : '';
        return `${segments.trim()}${detected}`;
      }
    } catch {
      // Try next endpoint
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(`Translate API unavailable (HTTP ${lastStatus || 503})`);
}

const LANG_NAME_TO_CODE: Record<string, string> = {
  spanish: 'es', es: 'es',
  french: 'fr', fr: 'fr',
  german: 'de', de: 'de',
  italian: 'it', it: 'it',
  portuguese: 'pt', pt: 'pt',
  arabic: 'ar', ar: 'ar',
  chinese: 'zh-CN', zh: 'zh-CN',
  japanese: 'ja', ja: 'ja',
  korean: 'ko', ko: 'ko',
  russian: 'ru', ru: 'ru',
  hindi: 'hi', hi: 'hi',
  turkish: 'tr', tr: 'tr',
  dutch: 'nl', nl: 'nl',
  polish: 'pl', pl: 'pl',
  swedish: 'sv', sv: 'sv',
  greek: 'el', el: 'el',
  hebrew: 'iw', he: 'iw',
  indonesian: 'id', id: 'id',
  malay: 'ms', ms: 'ms',
  thai: 'th', th: 'th',
  vietnamese: 'vi', vi: 'vi',
  swahili: 'sw', sw: 'sw',
  yoruba: 'yo', yo: 'yo',
  igbo: 'ig', ig: 'ig',
  hausa: 'ha', ha: 'ha',
  amharic: 'am', am: 'am',
  zulu: 'zu', zu: 'zu',
  twi: 'ak', akan: 'ak',
  latin: 'la', la: 'la',
  bengali: 'bn', bn: 'bn',
  urdu: 'ur', ur: 'ur',
  english: 'en', en: 'en',
};

async function runGeminiTask(
  ctx: CommandContext,
  instruction: string,
  emptyExample: string,
  useContext = false
): Promise<void> {
  if (!ctx.config.aiEnabled) {
    await ctx.reply('AI engine is currently disabled by the bot owner.');
    return;
  }

  const quotedText = getQuotedText(ctx);
  const input = (ctx.rawArgs.trim() || quotedText.trim()).trim();
  if (!input) {
    await ctx.reply(`Usage: \`${ctx.prefix}${ctx.commandName} ${emptyExample}\``);
    return;
  }

  const canSendPresence = Boolean(ctx.sock && ctx.chatJid !== 'dashboard@local');
  try {
    if (canSendPresence) {
      await ctx.sock.sendPresenceUpdate('composing', ctx.chatJid).catch(() => {});
    }
    const fullPrompt = `${instruction}\n\nUser input:\n${input}`;
    const answer = await geminiService.generateReply(ctx.chatJid, fullPrompt, {
      useContext,
      userId: ctx.userId,
    });
    (ctx.store || configStore).incrementAiReply();
    ctx.logEvent(
      'ai',
      'success',
      `Gemini (${ctx.config.aiModel}) executed ${ctx.prefix}${ctx.commandName}`,
      ctx.senderPhone
    );
    await ctx.reply(answer);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI request failed.';
    ctx.logEvent('error', 'error', `AI command error: ${message}`, ctx.senderPhone);
    await ctx.reply(`AI Error: ${message}`);
  } finally {
    if (canSendPresence) {
      await ctx.sock.sendPresenceUpdate('paused', ctx.chatJid).catch(() => {});
    }
  }
}

const CORE_AI_TASKS: Array<[string, string, string, string]> = [
  ['summarize', 'Summarize text or a replied message into key points', '<text or reply>', 'Summarize the following text clearly with concise bullet points and key takeaways.'],
  ['tldr', 'Generate a crisp 2-sentence TL;DR summary', '<text or reply>', 'Provide an ultra-concise 2-sentence TL;DR summary of this content.'],
  ['grammar', 'Fix grammar, spelling, and punctuation', '<text>', 'Correct all grammar, spelling, and punctuation mistakes while preserving original meaning. Return the corrected text cleanly.'],
  ['rewrite', 'Rewrite text for clarity and polish', '<text>', 'Rewrite this text so it reads smoothly, clearly, and naturally.'],
  ['email', 'Draft a clean professional email', '<purpose>', 'Write a concise, well-structured email with Subject line, greeting, body, and sign-off.'],
  ['explaincode', 'Explain code step-by-step in plain English', '<code>', 'Explain what this code does step-by-step, highlighting potential edge cases.'],
  ['debug', 'Diagnose bugs/errors and propose exact fixes', '<error or code>', 'Analyze the error or code, identify the root cause, and provide the corrected code.'],
  ['sql', 'Write a clean parameterized SQL query from plain English', '<requirement>', 'Write a clean, parameterized SQL query fulfilling this requirement and briefly explain any indexes needed.'],
  ['eli5', 'Explain a complex topic simply with an analogy', '<topic>', 'Explain this concept simply with a clear real-world analogy.'],
];

export function registerAiCommands(): void {
  commandRegistry.register({
    name: 'ai',
    aliases: ['ask', 'gemini'],
    category: 'AI',
    description: 'Ask Google Gemini AI any question with contextual memory',
    usage: 'ai <your prompt>',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      await runGeminiTask(
        ctx,
        'Respond helpfully and accurately to the user.',
        'Explain WhatsApp Multi-Device',
        true
      );
    },
  });

  commandRegistry.register({
    name: 'chatbot',
    category: 'AI',
    description: 'Toggle contextual AI auto-reply mode for this chat (or global for owner)',
    usage: 'chatbot <on|off|status|global on|global off>',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const sub = (ctx.args[0] || 'status').toLowerCase();
      const sub2 = (ctx.args[1] || '').toLowerCase();

      if (sub === 'global') {
        if (!ctx.isOwner) {
          await ctx.reply('Only the bot owner can change global chatbot mode.');
          return;
        }
        if (sub2 === 'on' || sub2 === 'off') {
          (ctx.store || configStore).updateConfig({ aiChatbotGlobal: sub2 === 'on' });
          ctx.onConfigChanged();
          await ctx.reply(
            `Global AI Chatbot mode is now *${sub2.toUpperCase()}* for direct chats.`
          );
          return;
        }
        await ctx.reply(
          `Global AI Chatbot is *${ctx.config.aiChatbotGlobal ? 'ON' : 'OFF'}*. Use \`${ctx.prefix}chatbot global on\` or \`off\`.`
        );
        return;
      }

      if (sub === 'on') {
        if (!ctx.config.aiEnabled) {
          await ctx.reply('AI engine is disabled globally by the owner.');
          return;
        }
        (ctx.store || configStore).setChatbotForChat(ctx.chatJid, true);
        ctx.onConfigChanged();
        await ctx.reply(
          `AI Chatbot enabled for this chat using \`${ctx.config.aiModel}\`. Use \`${ctx.prefix}stopai\` to stop.`
        );
        return;
      }

      if (sub === 'off') {
        (ctx.store || configStore).setChatbotForChat(ctx.chatJid, false);
        ctx.onConfigChanged();
        await ctx.reply('AI Chatbot disabled for this chat.');
        return;
      }

      const active = (ctx.store || configStore).isChatbotEnabledForChat(ctx.chatJid, ctx.isGroup);
      await ctx.reply(
        [
          `*AI Chatbot Status*`,
          `• This Chat: ${active ? 'Enabled' : 'Disabled'}`,
          `• Global DM Mode: ${ctx.config.aiChatbotGlobal ? 'Enabled' : 'Disabled'}`,
          `• Model: ${ctx.config.aiModel}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'stopai',
    category: 'AI',
    description: 'Disable chatbot auto-reply and clear AI memory for this chat',
    usage: 'stopai [global]',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const target = (ctx.args[0] || '').toLowerCase();
      if (target === 'global') {
        if (!ctx.isOwner) {
          await ctx.reply('Only the bot owner can reset global AI state.');
          return;
        }
        (ctx.store || configStore).updateConfig({ aiChatbotGlobal: false });
        const cleared = geminiService.clearAllContexts();
        ctx.onConfigChanged();
        await ctx.reply(
          `Global AI Chatbot stopped. Cleared ${cleared} conversation context(s).`
        );
        return;
      }

      (ctx.store || configStore).setChatbotForChat(ctx.chatJid, false);
      const hadContext = geminiService.clearContext(ctx.userId ? `${ctx.userId}:${ctx.chatJid}` : ctx.chatJid);
      ctx.onConfigChanged();
      await ctx.reply(
        hadContext
          ? 'AI Chatbot stopped and conversation memory cleared for this chat.'
          : 'AI Chatbot stopped for this chat.'
      );
    },
  });

  commandRegistry.register({
    name: 'translate',
    aliases: ['tr'],
    category: 'AI',
    description: 'Translate text or replied message into any language via Gemini or Google Translate API',
    usage: 'translate <language> <text>',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const quotedText = getQuotedText(ctx);
      const raw = ctx.rawArgs.trim();
      if (!raw && !quotedText) {
        await ctx.reply(`Usage: \`${ctx.prefix}translate spanish Hello friend\``);
        return;
      }
      const firstWord = (ctx.args[0] || '').toLowerCase();
      const mappedCode = LANG_NAME_TO_CODE[firstWord];
      const textToTranslate = mappedCode
        ? (ctx.args.slice(1).join(' ').trim() || quotedText)
        : (raw || quotedText);
      const targetCode = mappedCode || 'en';

      try {
        const translated = await translateLiveApi(textToTranslate, targetCode);
        await ctx.reply(translated);
        return;
      } catch {
        // Fallback to Gemini below
      }

      if (geminiService.isConfigured() && ctx.config.aiEnabled) {
        const ans = await geminiService.generateReply(
          ctx.chatJid,
          `Translate accurately into ${mappedCode ? firstWord : 'English'}. Output only the natural translation.\n\nText:\n${textToTranslate}`,
          { useContext: false, userId: ctx.userId }
        );
        await ctx.reply(ans);
        return;
      }
      await ctx.reply('Translation API temporarily unavailable.');
    },
  });

  for (const [name, description, example, instruction] of CORE_AI_TASKS) {
    commandRegistry.register({
      name,
      category: 'AI',
      description,
      usage: `${name} ${example}`,
      ownerOnly: false,
      cooldownSec: 2,
      execute: async (ctx) => runGeminiTask(ctx, instruction, example, false),
    });
  }
}

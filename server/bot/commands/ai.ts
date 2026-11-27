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
  spanish: 'es', french: 'fr', german: 'de', italian: 'it', portuguese: 'pt',
  arabic: 'ar', chinese: 'zh-CN', japanese: 'ja', korean: 'ko', russian: 'ru',
  hindi: 'hi', turkish: 'tr', dutch: 'nl', polish: 'pl', swedish: 'sv',
  danish: 'da', norwegian: 'no', finnish: 'fi', greek: 'el', hebrew: 'iw',
  indonesian: 'id', malay: 'ms', thai: 'th', vietnamese: 'vi', swahili: 'sw',
  yoruba: 'yo', igbo: 'ig', hausa: 'ha', amharic: 'am', zulu: 'zu',
  twi: 'ak', akan: 'ak', latin: 'la', bengali: 'bn', urdu: 'ur', punjabi: 'pa',
  english: 'en',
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
    });
    configStore.incrementAiReply();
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

const AI_WORKFLOW_SPECS: Array<[string, string, string, string]> = [
  ['summarize', 'Summarize text into crisp key points', '<text or reply>', 'Summarize the following text clearly with bullet points and key takeaways.'],
  ['tldr', 'Generate a 2-sentence TL;DR summary', '<text or reply>', 'Provide an ultra-concise 2-sentence TL;DR summary of this content.'],
  ['eli5', 'Explain a complex topic like I am 5', '<topic>', 'Explain this concept simply with an intuitive real-world analogy suitable for a beginner.'],
  ['grammar', 'Fix grammar, spelling, and punctuation', '<text>', 'Correct all grammar, spelling, and punctuation mistakes while preserving the original meaning. Show the corrected version clearly.'],
  ['proofread', 'Proofread and polish writing clarity', '<text>', 'Proofread this text, provide a polished version, and briefly list key improvements made.'],
  ['rewrite', 'Rewrite text for clarity and impact', '<text>', 'Rewrite this text so it reads smoothly, clearly, and persuasively.'],
  ['formal', 'Rewrite text in professional formal tone', '<text>', 'Rewrite this text in a polished, formal business tone.'],
  ['casual', 'Rewrite text in friendly conversational tone', '<text>', 'Rewrite this text in a warm, natural, casual tone.'],
  ['expand', 'Expand a short note into full detail', '<idea>', 'Expand this brief note into a well-structured, detailed explanation.'],
  ['shorten', 'Condense text without losing meaning', '<text>', 'Condense this text to roughly half its length while retaining all critical facts.'],
  ['bullets', 'Convert text into structured bullet points', '<text>', 'Convert this text into clean, scannable bullet points grouped logically.'],
  ['titlegen', 'Generate 8 compelling titles or subject lines', '<topic>', 'Generate 8 concise, high-impact titles for this topic.'],
  ['headline', 'Create punchy editorial or landing headlines', '<product/topic>', 'Write 6 crisp, memorable headlines for this subject.'],
  ['slogan', 'Generate 6 memorable brand slogans', '<brand description>', 'Create 6 short, memorable brand slogans with brief rationale.'],
  ['tagline', 'Craft 5 concise product taglines', '<product>', 'Generate 5 sharp taglines under 8 words each.'],
  ['bio', 'Write a clean social or WhatsApp bio', '<details>', 'Write 3 concise, tasteful profile bio options based on these details.'],
  ['caption', 'Generate social media post captions', '<topic>', 'Write 4 engaging social captions tailored for clarity and engagement.'],
  ['hashtags', 'Generate relevant niche hashtags', '<topic>', 'Provide 15 relevant, non-spammy hashtags organized by reach (broad, medium, niche).'],
  ['tweet', 'Draft a concise X/Twitter post or thread', '<topic>', 'Draft a sharp, engaging post under 280 characters plus an optional 3-part thread outline.'],
  ['linkedin', 'Draft a professional LinkedIn post', '<topic>', 'Write a thoughtful, authentic LinkedIn post with a strong opening hook and clear takeaway.'],
  ['email', 'Draft a clear professional email', '<purpose>', 'Write a concise, well-structured email with Subject line, greeting, body, and sign-off.'],
  ['coldemail', 'Write an outreach email with value prop', '<offer & audience>', 'Draft a short, respectful cold outreach email focused on value and a low-friction CTA.'],
  ['apology', 'Draft a sincere professional apology', '<situation>', 'Write a sincere, accountable, and constructive apology message.'],
  ['coverletter', 'Draft a tailored job cover letter', '<role & background>', 'Write a concise, persuasive cover letter tailored to this role and background.'],
  ['resume', 'Improve resume bullet points with impact', '<experience>', 'Rewrite these resume bullets using strong action verbs and measurable outcomes.'],
  ['interview', 'Generate interview questions & sample answers', '<role>', 'List 6 likely interview questions for this role with concise model answer strategies.'],
  ['pitch', 'Create a 60-second startup elevator pitch', '<idea>', 'Craft a crisp 60-second elevator pitch covering problem, solution, market, and traction angle.'],
  ['swot', 'Perform a SWOT analysis', '<business/project>', 'Provide a structured SWOT analysis (Strengths, Weaknesses, Opportunities, Threats).'],
  ['prd', 'Draft a concise Product Requirements outline', '<feature>', 'Write a practical mini-PRD with Problem, Goals, User Stories, Acceptance Criteria, and Risks.'],
  ['roadmap', 'Build a phased project execution roadmap', '<project>', 'Create a realistic phased roadmap (Phase 1 MVP, Phase 2 Growth, Phase 3 Scale).'],
  ['okrs', 'Generate measurable Objectives & Key Results', '<goal>', 'Write 2 clear Objectives with 3 measurable Key Results each.'],
  ['userstory', 'Write Agile user stories & acceptance criteria', '<feature>', 'Write Agile user stories in As-a/I-want/So-that format with Given/When/Then criteria.'],
  ['bugreport', 'Format a clean engineering bug report', '<issue description>', 'Format this into a structured bug report: Summary, Steps to Reproduce, Expected vs Actual, Severity.'],
  ['changelog', 'Draft release notes from raw commits/notes', '<changes>', 'Convert these raw notes into clean user-facing release notes grouped by Added, Fixed, Improved.'],
  ['docs', 'Generate technical documentation for code/API', '<code or spec>', 'Write clear technical documentation including overview, parameters, examples, and edge cases.'],
  ['readme', 'Generate a clean GitHub README.md template', '<project>', 'Generate a concise, practical README.md outline for this project.'],
  ['explaincode', 'Explain code line-by-line in plain English', '<code>', 'Explain what this code does step-by-step, highlighting potential edge cases.'],
  ['debug', 'Diagnose bugs and propose exact fixes', '<error or code>', 'Analyze the error or code, identify the root cause, and provide the corrected code.'],
  ['refactor', 'Refactor code for readability and safety', '<code>', 'Refactor this code cleanly without changing behavior, explaining key improvements.'],
  ['codereview', 'Perform a senior security & quality review', '<code>', 'Review this code for bugs, security risks, edge cases, and performance bottlenecks.'],
  ['unittest', 'Generate unit tests for code/function', '<code>', 'Write comprehensive unit tests covering normal cases and boundary edge cases.'],
  ['regex', 'Create and explain a regular expression', '<pattern requirement>', 'Provide the exact regular expression, sample matches/non-matches, and breakdown.'],
  ['sql', 'Write an optimized SQL query from plain English', '<requirement>', 'Write a clean, parameterized SQL query fulfilling this requirement and explain any indexes needed.'],
  ['bash', 'Generate a safe shell/bash command or script', '<task>', 'Provide a clean, safe bash command or script with brief explanation of flags.'],
  ['dockerfile', 'Generate a production multi-stage Dockerfile', '<stack>', 'Write a secure, lean multi-stage Dockerfile for this stack.'],
  ['ts', 'Write TypeScript types/functions for a task', '<requirement>', 'Provide clean, strictly typed TypeScript code for this requirement.'],
  ['py', 'Write clean Python code for a task', '<requirement>', 'Provide clean, idiomatic Python code for this requirement.'],
  ['js', 'Write modern JavaScript code for a task', '<requirement>', 'Provide clean ES2022+ JavaScript code for this requirement.'],
  ['rust', 'Write safe Rust code for a task', '<requirement>', 'Provide idiomatic Rust code with proper error handling.'],
  ['go', 'Write idiomatic Go code for a task', '<requirement>', 'Provide clean Go code with proper error handling.'],
  ['htmlcss', 'Generate clean responsive HTML/Tailwind snippet', '<component>', 'Write clean semantic HTML with Tailwind CSS classes for this component.'],
  ['apiplan', 'Design REST API endpoints & schemas', '<resource>', 'Design clean RESTful endpoints, HTTP methods, status codes, and JSON payloads.'],
  ['dbschema', 'Design relational database tables & relations', '<app idea>', 'Design normalized database tables, columns, primary/foreign keys, and indexes.'],
  ['bigo', 'Analyze time and space complexity', '<algorithm or code>', 'Determine the Big-O time and space complexity with clear reasoning.'],
  ['algo', 'Explain an algorithm with pseudocode', '<algorithm>', 'Explain how this algorithm works, its complexity, and clean pseudocode.'],
  ['mathsolve', 'Solve a math problem step-by-step', '<problem>', 'Solve this math problem showing clear step-by-step reasoning and final answer.'],
  ['physics', 'Explain or solve a physics problem', '<question>', 'Explain the physics principles and solve the problem with proper SI units.'],
  ['chem', 'Explain chemistry concepts or balance equations', '<topic/equation>', 'Answer clearly, balance chemical equations if present, and explain the reaction/concept.'],
  ['biology', 'Explain biology concepts clearly', '<topic>', 'Provide an accurate, well-structured biology explanation.'],
  ['history', 'Summarize historical events & context', '<event/era>', 'Summarize the key dates, causes, major figures, and historical impact.'],
  ['geo', 'Provide geographical facts & overview', '<place>', 'Provide accurate geography, climate, population context, and key facts.'],
  ['flashcards', 'Create Q&A study flashcards from a topic', '<topic/notes>', 'Generate 8 concise Question & Answer flashcards for active recall study.'],
  ['studyplan', 'Build a focused study schedule', '<subject & timeframe>', 'Create a realistic, structured study plan with milestones.'],
  ['quizai', 'Generate a 5-question multiple-choice quiz', '<topic>', 'Create 5 multiple-choice questions on this topic with the answer key at the bottom.'],
  ['debate', 'Present strong arguments for both sides', '<motion>', 'Present the strongest arguments FOR and AGAINST this proposition objectively.'],
  ['proscons', 'List structured pros and cons', '<option>', 'Provide a balanced Pros and Cons breakdown to aid decision-making.'],
  ['decision', 'Build a weighted decision matrix', '<options>', 'Compare these options across key criteria and give a clear recommendation.'],
  ['brainstorm', 'Generate 10 creative ideas for a goal', '<goal>', 'Brainstorm 10 practical, original ideas grouped by angle.'],
  ['naming', 'Generate 10 brand or project names', '<description>', 'Suggest 10 distinctive, easy-to-pronounce names with short meaning notes.'],
  ['recipe', 'Create a step-by-step recipe from ingredients', '<ingredients/dish>', 'Write a clear recipe with ingredients list, prep time, and numbered steps.'],
  ['workout', 'Design a tailored exercise routine', '<goal & equipment>', 'Create a safe, structured workout plan with sets, reps, and rest times.'],
  ['mealplan', 'Draft a balanced daily meal plan', '<goal/diet>', 'Create a practical breakfast, lunch, dinner, and snack meal plan.'],
  ['budget', 'Create a monthly budget allocation plan', '<income & goals>', 'Propose a practical budget allocation breakdown with savings targets.'],
  ['tripplan', 'Plan a day-by-day travel itinerary', '<destination & days>', 'Create a realistic day-by-day travel itinerary with local highlights.'],
  ['itinerary', 'Organize an event or trip schedule', '<details>', 'Build a clean time-blocked itinerary for this event or trip.'],
  ['story', 'Write a captivating short story', '<premise>', 'Write a vivid, engaging short story based on this premise.'],
  ['poem', 'Compose an original poem', '<theme>', 'Write an expressive original poem on this theme.'],
  ['haiku', 'Write 3 haikus (5-7-5) on a theme', '<theme>', 'Compose 3 traditional 5-7-5 haikus on this theme.'],
  ['lyrics', 'Write original song lyrics', '<mood/theme>', 'Write original song lyrics with Verse, Chorus, and Bridge sections.'],
  ['script', 'Write a short video or skit script', '<concept>', 'Write a punchy short script with scene cues and dialogue.'],
  ['speech', 'Draft an impactful speech', '<occasion>', 'Write a memorable speech with a strong opening, core message, and closing.'],
  ['businessplan', 'Outline a lean one-page business plan', '<idea>', 'Create a lean business plan: Value Prop, Target Customer, Channels, Revenue, Costs.'],
  ['marketing', 'Suggest practical marketing channels & tactics', '<product>', 'Recommend 6 high-ROI marketing tactics tailored to this product.'],
  ['seo', 'Generate SEO keywords & meta description', '<page topic>', 'Provide primary/secondary SEO keywords, title tag, and meta description (<160 chars).'],
  ['motivate', 'Deliver grounded, practical encouragement', '<situation>', 'Offer thoughtful, motivating encouragement focused on actionable next steps.'],
  ['roast', 'Write a playful, lighthearted friendly roast', '<topic/name>', 'Write a clever, lighthearted, non-offensive playful roast.'],
];

const TRANSLATION_TARGETS: Array<[string, string, string]> = [
  ['toes', 'Spanish', 'es'],
  ['tofr', 'French', 'fr'],
  ['tode', 'German', 'de'],
  ['toit', 'Italian', 'it'],
  ['topt', 'Portuguese', 'pt'],
  ['toar', 'Arabic', 'ar'],
  ['tozh', 'Simplified Chinese', 'zh-CN'],
  ['toja', 'Japanese', 'ja'],
  ['toko', 'Korean', 'ko'],
  ['toru', 'Russian', 'ru'],
  ['tohi', 'Hindi', 'hi'],
  ['totr', 'Turkish', 'tr'],
  ['tonl', 'Dutch', 'nl'],
  ['topl', 'Polish', 'pl'],
  ['tosv', 'Swedish', 'sv'],
  ['toda', 'Danish', 'da'],
  ['tono', 'Norwegian', 'no'],
  ['tofi', 'Finnish', 'fi'],
  ['toel', 'Greek', 'el'],
  ['tohe', 'Hebrew', 'iw'],
  ['toid', 'Indonesian', 'id'],
  ['toms', 'Malay', 'ms'],
  ['toth', 'Thai', 'th'],
  ['tovi', 'Vietnamese', 'vi'],
  ['tosw', 'Swahili', 'sw'],
  ['toyo', 'Yoruba', 'yo'],
  ['toig', 'Igbo', 'ig'],
  ['toha', 'Hausa', 'ha'],
  ['toam', 'Amharic', 'am'],
  ['tozu', 'Zulu', 'zu'],
  ['totw', 'Twi (Akan)', 'ak'],
  ['tolatin', 'Latin', 'la'],
  ['topidgin', 'West African Pidgin', 'en'],
  ['tobn', 'Bengali', 'bn'],
  ['tour', 'Urdu', 'ur'],
  ['topa', 'Punjabi', 'pa'],
];

export function registerAiCommands(): void {
  commandRegistry.register({
    name: 'ai',
    aliases: ['ask', 'gemini'],
    category: 'AI',
    description: 'Ask Google Gemini AI a question with contextual memory',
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
          configStore.updateConfig({ aiChatbotGlobal: sub2 === 'on' });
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
        configStore.setChatbotForChat(ctx.chatJid, true);
        ctx.onConfigChanged();
        await ctx.reply(
          `AI Chatbot enabled for this chat using \`${ctx.config.aiModel}\`. Use \`${ctx.prefix}stopai\` to stop.`
        );
        return;
      }

      if (sub === 'off') {
        configStore.setChatbotForChat(ctx.chatJid, false);
        ctx.onConfigChanged();
        await ctx.reply('AI Chatbot disabled for this chat.');
        return;
      }

      const active = configStore.isChatbotEnabledForChat(ctx.chatJid, ctx.isGroup);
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
        configStore.updateConfig({ aiChatbotGlobal: false });
        const cleared = geminiService.clearAllContexts();
        ctx.onConfigChanged();
        await ctx.reply(
          `Global AI Chatbot stopped. Cleared ${cleared} conversation context(s).`
        );
        return;
      }

      configStore.setChatbotForChat(ctx.chatJid, false);
      const hadContext = geminiService.clearContext(ctx.chatJid);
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
    category: 'AI',
    description: 'Translate text into any target language via Gemini or live Translate API',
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

      if (geminiService.isConfigured() && ctx.config.aiEnabled) {
        try {
          const ans = await geminiService.generateReply(
            ctx.chatJid,
            `Translate accurately into ${mappedCode ? firstWord : 'English'}. Output only the natural translation.\n\nText:\n${textToTranslate}`,
            { useContext: false }
          );
          await ctx.reply(ans);
          return;
        } catch {
          // Fallback to live Google Translate API below
        }
      }
      const translated = await translateLiveApi(textToTranslate, targetCode);
      await ctx.reply(translated);
    },
  });

  for (const [name, description, example, instruction] of AI_WORKFLOW_SPECS) {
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

  for (const [cmdName, language, langCode] of TRANSLATION_TARGETS) {
    commandRegistry.register({
      name: cmdName,
      category: 'Translate',
      description: `Translate text or replied message into ${language}`,
      usage: `${cmdName} <text or reply>`,
      ownerOnly: false,
      cooldownSec: 2,
      execute: async (ctx) => {
        const input = (ctx.rawArgs.trim() || getQuotedText(ctx)).trim();
        if (!input) {
          await ctx.reply(`Usage: \`${ctx.prefix}${cmdName} Hello, how are you?\``);
          return;
        }
        if (geminiService.isConfigured() && ctx.config.aiEnabled && cmdName === 'topidgin') {
          try {
            const ans = await geminiService.generateReply(
              ctx.chatJid,
              `Translate the user's text naturally into ${language}. Return only the clean translation.\n\nUser input:\n${input}`,
              { useContext: false }
            );
            await ctx.reply(ans);
            return;
          } catch {
            // Fallback below
          }
        }
        try {
          const translated = await translateLiveApi(input, langCode);
          await ctx.reply(`*${language}:*\n${translated}`);
        } catch (err) {
          if (geminiService.isConfigured() && ctx.config.aiEnabled) {
            await runGeminiTask(
              ctx,
              `Translate the user's text naturally and accurately into ${language}.`,
              'Hello, how are you?',
              false
            );
            return;
          }
          await ctx.reply(`Translation error: ${err instanceof Error ? err.message : 'Failed'}`);
        }
      },
    });
  }
}

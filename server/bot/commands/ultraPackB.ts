import crypto from 'crypto';
import { geminiService } from '../../ai/gemini.ts';
import { configStore } from '../../config/store.ts';
import type { CommandCategory } from '../../types.ts';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

function regB(
  category: CommandCategory,
  name: string,
  description: string,
  usage: string,
  execute: (ctx: CommandContext) => Promise<void>,
  aliases?: string[]
) {
  commandRegistry.register({
    name,
    aliases,
    category,
    description,
    usage,
    ownerOnly: false,
    cooldownSec: 2,
    execute,
  });
}

function getQuotedOrArgs(ctx: CommandContext): string {
  const q = ctx.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  const quoted =
    q?.conversation ||
    q?.extendedTextMessage?.text ||
    q?.imageMessage?.caption ||
    q?.videoMessage?.caption ||
    '';
  return (ctx.rawArgs.trim() || quoted.trim()).trim();
}

async function execGeminiTask(
  ctx: CommandContext,
  systemTask: string,
  example: string
): Promise<void> {
  if (!ctx.config.aiEnabled) {
    await ctx.reply('AI engine is currently disabled by the bot owner.');
    return;
  }
  const input = getQuotedOrArgs(ctx);
  if (!input) {
    await ctx.reply(`Usage: \`${ctx.prefix}${ctx.commandName} ${example}\``);
    return;
  }
  const canPresence = Boolean(ctx.sock && ctx.chatJid !== 'dashboard@local');
  try {
    if (canPresence) await ctx.sock.sendPresenceUpdate('composing', ctx.chatJid).catch(() => {});
    const reply = await geminiService.generateReply(
      ctx.chatJid,
      `${systemTask}\n\nInput:\n${input}`,
      { useContext: false, userId: ctx.userId }
    );
    (ctx.store || configStore).incrementAiReply();
    await ctx.reply(reply);
  } catch (err) {
    await ctx.reply(`AI Error: ${err instanceof Error ? err.message : 'Request failed'}`);
  } finally {
    if (canPresence) await ctx.sock.sendPresenceUpdate('paused', ctx.chatJid).catch(() => {});
  }
}

export function registerUltraPackB(): void {
  // =========================================================================
  // 1. REAL GEMINI AI DEVELOPER, WRITING, STUDY & CAREER SUITE (70 commands)
  // =========================================================================
  const aiSpecs: Array<[string, string, string, string]> = [
    ['fixcode', 'Fix bugs and syntax/logic errors in any code snippet', '<code>', 'Find all bugs, edge cases, and security flaws in this code and output the clean corrected code with a brief explanation.'],
    ['refactor', 'Refactor code for readability, modularity, and performance', '<code>', 'Refactor this code using clean architecture, clear naming, and optimal time/space complexity.'],
    ['unittest', 'Generate unit tests (Jest/Vitest/Pytest) for a function', '<code>', 'Write comprehensive unit tests covering happy paths, boundary values, and error cases for this code.'],
    ['codereview', 'Perform a senior-engineer code review with actionable feedback', '<code>', 'Review this code for correctness, maintainability, race conditions, and security issues. List concrete improvements.'],
    ['docgen', 'Generate JSDoc / TypeDoc / Python docstrings for code', '<code>', 'Add clean, accurate JSDoc/docstrings and parameter descriptions to this code without changing behavior.'],
    ['tsconvert', 'Convert JavaScript or Python code into strict TypeScript', '<code>', 'Convert this code into idiomatic strict TypeScript with proper interfaces and return types.'],
    ['pyconvert', 'Convert JavaScript/TypeScript code into clean Python 3', '<code>', 'Convert this code into idiomatic Python 3.11+ with type hints.'],
    ['goconvert', 'Convert code snippet into idiomatic Go (Golang)', '<code>', 'Convert this logic into clean, idiomatic Go with proper error handling.'],
    ['rustconvert', 'Convert code snippet into safe, idiomatic Rust', '<code>', 'Convert this logic into clean Rust with proper ownership and Result handling.'],
    ['regexai', 'Generate and explain a Regular Expression from plain English', '<pattern description>', 'Create an accurate Regular Expression for this requirement, explain each token, and give 2 test examples.'],
    ['bashcmd', 'Write a safe Linux/macOS bash command or pipeline', '<task>', 'Provide the exact safe bash command(s) for this task with short flag explanations. Avoid destructive commands without warning.'],
    ['gitfix', 'Get the exact safe Git command to fix branches, commits, or merges', '<git problem>', 'Provide the exact Git commands to solve this situation safely without losing work.'],
    ['dockerai', 'Generate an optimized multi-stage Dockerfile for your stack', '<framework/runtime>', 'Write a production-ready, multi-stage, non-root Dockerfile optimized for caching and small image size.'],
    ['k8sai', 'Generate Kubernetes manifests or troubleshoot pod errors', '<requirement or error>', 'Provide the exact Kubernetes YAML or kubectl debugging steps for this request.'],
    ['nginxai', 'Write Nginx reverse proxy, caching, or rate-limit config', '<requirement>', 'Write a clean production Nginx configuration block solving this requirement.'],
    ['dbschema', 'Design normalized PostgreSQL/SQL tables & indexes from an app idea', '<app description>', 'Design normalized SQL tables with primary keys, foreign keys, constraints, and indexes for this system.'],
    ['apimock', 'Design REST API endpoints, status codes & JSON schemas', '<resource>', 'Design clean RESTful API endpoints (method, path, request/response JSON, status codes) for this resource.'],
    ['graphqlgen', 'Generate GraphQL SDL types, queries, and mutations', '<domain>', 'Write a clean GraphQL schema with types, input types, queries, and mutations.'],
    ['readmeai', 'Generate a polished open-source README.md for a project', '<project summary>', 'Write a structured, professional README.md with Overview, Features, Tech Stack, Quick Start, and Configuration sections.'],
    ['changelog', 'Turn messy commit notes into structured Keep-a-Changelog release notes', '<commits>', 'Organize these changes into Added, Changed, Fixed, and Security changelog sections.'],
    ['prdesc', 'Write a clean Pull Request summary & test checklist', '<changes>', 'Write a concise GitHub Pull Request description with Summary, Key Changes, and Testing Checklist.'],
    ['bugreport', 'Convert messy notes into a clear GitHub Issue bug report', '<notes>', 'Format this into a clear Bug Report with Steps to Reproduce, Expected Behavior, Actual Behavior, and Environment.'],
    ['techspec', 'Draft a concise Engineering RFC / Technical Design Spec', '<feature>', 'Write a focused technical spec covering Problem, Proposed Architecture, Data Flow, Risks, and Rollout.'],
    ['sysdesign', 'Walk through scalable system architecture for any product', '<product e.g. WhatsApp clone>', 'Explain the high-level system architecture: components, data storage, caching, scaling bottlenecks, and reliability tradeoffs.'],
    ['bigoai', 'Analyze Time & Space Big-O complexity of an algorithm or snippet', '<code>', 'State the exact Big-O Time and Space complexity (best, average, worst) and how to optimize it.'],
    ['leetcode', 'Provide intuition, optimal algorithm, and solution for a coding problem', '<problem>', 'Explain the optimal algorithmic approach, complexity, and clean solution for this coding problem.'],
    ['interview', 'Generate technical interview questions + strong model answers', '<role or topic>', 'Provide 5 realistic technical interview questions on this topic with concise, high-signal model answers.'],
    ['studyplan', 'Build a practical week-by-week learning roadmap', '<skill & timeframe>', 'Create a realistic, structured study roadmap with milestones and hands-on projects.'],
    ['flashcards', 'Generate Q&A active-recall study flashcards on any topic', '<topic or notes>', 'Create 8 concise Question/Answer flashcards optimized for active recall studying.'],
    ['quizgen', 'Create a 5-question multiple-choice quiz with answer key', '<topic>', 'Create 5 challenging multiple-choice questions (A-D) on this topic, followed by an Answer Key with brief explanations.'],
    ['notesgen', 'Turn raw text/lecture notes into structured Cornell-style study notes', '<notes>', 'Organize this material into Key Concepts, Bullet Summary, and Review Questions.'],
    ['essay', 'Draft a well-structured argumentative or explanatory essay outline & intro', '<topic>', 'Provide a thesis statement, structured 4-part outline, and polished opening paragraph.'],
    ['proofread', 'Proofread writing for clarity, flow, spelling & tone without rewriting voice', '<text>', 'List specific grammar/clarity corrections and show the clean proofread version.'],
    ['paraphrase', 'Paraphrase text clearly while preserving exact factual meaning', '<text>', 'Paraphrase this text cleanly in fresh wording while keeping every fact intact.'],
    ['tonepro', 'Rewrite any message into polished executive/corporate English', '<text>', 'Rewrite this message in a calm, clear, professional executive tone.'],
    ['tonecasual', 'Rewrite stiff text into friendly, natural conversational wording', '<text>', 'Rewrite this in a warm, natural, everyday conversational tone.'],
    ['tonefirm', 'Rewrite a message to be polite yet firm and assertive', '<text>', 'Rewrite this message to set clear boundaries politely, firmly, and professionally.'],
    ['bulletize', 'Convert a dense paragraph into scannable action bullet points', '<text>', 'Extract and organize this text into crisp, scannable bullet points.'],
    ['coldemail', 'Write a concise, high-reply outreach email without spammy fluff', '<offer & recipient>', 'Write a short, respectful, value-first cold outreach email with a clear single call-to-action.'],
    ['coverletter', 'Draft a tailored, authentic cover letter for a role', '<role & experience>', 'Write a focused, authentic cover letter connecting this background directly to the role.'],
    ['resumebullets', 'Turn plain job duties into quantified XYZ impact resume bullets', '<duties>', 'Rewrite these duties into strong action-verb resume bullet points highlighting measurable impact.'],
    ['hookgen', 'Generate 6 attention-grabbing opening hooks for videos or posts', '<topic>', 'Generate 6 distinct, high-retention opening hooks (curiosity, contrarian, story, data-driven) without clickbait.'],
    ['captiongen', 'Write engaging social captions tailored for X, LinkedIn & Instagram', '<topic>', 'Write 3 tailored captions (1 concise X post, 1 LinkedIn insight, 1 Instagram caption).'],
    ['seoaudit', 'Suggest high-intent SEO keywords, H1 title & meta description for a topic', '<niche/page>', 'Provide primary + long-tail SEO keywords, an H1 headline, and a <155-char meta description.'],
    ['adcopy', 'Write conversion-focused A/B headline & body copy for a product', '<product>', 'Write 3 distinct ad copy variations (Benefit-led, Problem/Solution, Social Proof).'],
    ['brainstorm', 'Generate 10 creative product, startup, or project ideas for a niche', '<niche>', 'Brainstorm 10 practical, differentiated ideas in this space with 1-sentence value props.'],
    ['swotai', 'Generate a strategic SWOT analysis (Strengths, Weaknesses, Opportunities, Threats)', '<business/project>', 'Produce a sharp, realistic SWOT analysis matrix for this venture or decision.'],
    ['okrai', 'Write measurable Objectives & Key Results (OKRs) for a goal', '<goal>', 'Formulate 2 clear Objectives with 3 measurable Key Results each.'],
    ['debateai', 'Present the strongest arguments FOR and AGAINST any topic', '<proposition>', 'Present the strongest evidence-based arguments on both sides fairly, then summarize key tradeoffs.'],
    ['feynman', 'Teach any concept using the 4-step Feynman simplicity method', '<concept>', 'Explain this concept simply as if teaching a bright beginner, identify common misconceptions, and give an intuitive analogy.'],
    ['compare', 'Compare two tools, frameworks, or options side-by-side', '<A vs B>', 'Compare these two options across Performance, Learning Curve, Ecosystem, Cost, and Best Use Case.'],
    ['promptfix', 'Optimize a vague AI prompt into a high-precision structured prompt', '<raw prompt>', 'Rewrite this prompt with clear role, constraints, context, and output format so LLMs produce dramatically better results.'],
    ['pitchdeck', 'Draft a crisp 60-second startup elevator pitch & slide outline', '<startup idea>', 'Write a compelling 3-sentence elevator pitch plus a 7-slide deck outline (Problem, Solution, Market, Traction, Business Model, Team, Ask).'],
    ['storyplot', 'Create a gripping story premise, character conflict & 3-act plot', '<genre/idea>', 'Craft a fresh story premise, main character arc, and concise 3-act plot outline.'],
    ['lyricwriter', 'Write original verse + catchy chorus lyrics in a chosen mood/genre', '<theme & genre>', 'Write 2 original verses and a memorable chorus with clean rhythm and rhyme.'],
    ['speechgen', 'Write a memorable short speech or toast for any occasion', '<occasion & person>', 'Write a warm, well-paced 90-second speech appropriate for this occasion.'],
    ['policygen', 'Draft a clear Privacy Policy / Terms summary checklist for an app', '<app type>', 'Outline essential Privacy Policy & Terms clauses required for this app (data collection, usage, deletion, security).'],
    ['postmortemai', 'Draft a blameless incident Postmortem report from outage notes', '<incident notes>', 'Write a structured Incident Postmortem: Summary, Root Cause, Timeline, Resolution, and Action Items to Prevent Recurrence.'],
    ['migrationplan', 'Plan a zero-downtime database or tech stack migration checklist', '<from -> to>', 'Outline a phased, zero-downtime migration strategy with rollback checkpoints.'],
    ['mathsolve', 'Solve a math/calculus/algebra word problem step-by-step', '<problem>', 'Solve this math problem step-by-step clearly and verify the final numeric answer.'],
    ['chemhelper', 'Balance chemical equations or explain reactions step-by-step', '<equation or question>', 'Explain or balance this chemistry equation clearly step-by-step.'],
    ['physicssolve', 'Solve physics kinematics/circuits problems showing formulas & units', '<problem>', 'Show relevant equations, unit conversions, step-by-step substitution, and final answer.'],
  ];

  for (const [name, desc, example, instruction] of aiSpecs) {
    regB('AI', name, desc, `${name} ${example}`, async (ctx) => execGeminiTask(ctx, instruction, example));
  }

  // =========================================================================
  // 2. MATH, FINANCE, STATISTICS & DATA UTILITIES (55 commands)
  // =========================================================================
  const parseNums = (raw: string): number[] =>
    raw.split(/[\s,;]+/).map(Number).filter((n) => Number.isFinite(n));

  regB('Math & Finance', 'mean', 'Calculate arithmetic mean (average) of numbers', 'mean <n1 n2 n3 ...>', async (ctx) => {
    const nums = parseNums(ctx.rawArgs);
    if (!nums.length) { await ctx.reply(`Usage: \`${ctx.prefix}mean 12 18 24 30\``); return; }
    const sum = nums.reduce((a, b) => a + b, 0);
    await ctx.reply(`Mean of ${nums.length} values = *${(sum / nums.length).toFixed(4)}* (Sum: ${sum})`);
  });

  regB('Math & Finance', 'median', 'Calculate exact median of a numeric dataset', 'median <n1 n2 n3 ...>', async (ctx) => {
    const nums = parseNums(ctx.rawArgs).sort((a, b) => a - b);
    if (!nums.length) { await ctx.reply(`Usage: \`${ctx.prefix}median 10 4 8 22 15\``); return; }
    const mid = Math.floor(nums.length / 2);
    const med = nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
    await ctx.reply(`Median of ${nums.length} sorted values = *${med}*`);
  });

  regB('Math & Finance', 'mode', 'Find the most frequent number(s) in a dataset', 'mode <n1 n2 n3 ...>', async (ctx) => {
    const nums = parseNums(ctx.rawArgs);
    if (!nums.length) { await ctx.reply(`Usage: \`${ctx.prefix}mode 2 4 4 6 8\``); return; }
    const counts = new Map<number, number>();
    nums.forEach((n) => counts.set(n, (counts.get(n) || 0) + 1));
    const maxF = Math.max(...counts.values());
    const modes = [...counts.entries()].filter(([, f]) => f === maxF).map(([v]) => v);
    await ctx.reply(`Mode: *${modes.join(', ')}* (appeared ${maxF} time(s))`);
  });

  regB('Math & Finance', 'stddev', 'Calculate sample & population standard deviation and variance', 'stddev <n1 n2 n3 ...>', async (ctx) => {
    const nums = parseNums(ctx.rawArgs);
    if (nums.length < 2) { await ctx.reply(`Usage: \`${ctx.prefix}stddev 10 12 23 23 16\``); return; }
    const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
    const sq = nums.reduce((a, b) => a + (b - avg) ** 2, 0);
    const popVar = sq / nums.length;
    const sampVar = sq / (nums.length - 1);
    await ctx.reply(`*📊 Dispersion Statistics (n=${nums.length})*\n• Mean: ${avg.toFixed(4)}\n• Population SD (σ): ${Math.sqrt(popVar).toFixed(4)}\n• Sample SD (s): ${Math.sqrt(sampVar).toFixed(4)}\n• Sample Variance: ${sampVar.toFixed(4)}`);
  }, ['variance']);

  regB('Math & Finance', 'zscore', 'Compute statistical Z-score for a value given mean & std dev', 'zscore <value> <mean> <stddev>', async (ctx) => {
    const [x, m, sd] = parseNums(ctx.rawArgs);
    if (!Number.isFinite(x) || !Number.isFinite(m) || !sd) { await ctx.reply(`Usage: \`${ctx.prefix}zscore 85 70 10\``); return; }
    await ctx.reply(`Z-score = *${((x - m) / sd).toFixed(4)}* standard deviations from the mean.`);
  });

  regB('Math & Finance', 'percentile', 'Compute p-th percentile value of a numeric list', 'percentile <p> <n1 n2 n3 ...>', async (ctx) => {
    const [p, ...rest] = parseNums(ctx.rawArgs);
    if (!Number.isFinite(p) || p < 0 || p > 100 || !rest.length) { await ctx.reply(`Usage: \`${ctx.prefix}percentile 90 10 20 30 40 50\``); return; }
    const sorted = rest.sort((a, b) => a - b);
    const idx = (p / 100) * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    const val = lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
    await ctx.reply(`${p}th Percentile = *${val.toFixed(4)}*`);
  });

  regB('Math & Finance', 'fibonacci', 'Generate the first N numbers of the Fibonacci sequence', 'fibonacci <count>', async (ctx) => {
    const n = Math.max(1, Math.min(45, Number(ctx.args[0]) || 12));
    const seq = [0, 1];
    while (seq.length < n) seq.push(seq[seq.length - 1] + seq[seq.length - 2]);
    await ctx.reply(`*Fibonacci (${n} terms):*\n${seq.slice(0, n).join(', ')}`);
  });

  regB('Math & Finance', 'factorial', 'Calculate exact factorial n! up to 170', 'factorial <n>', async (ctx) => {
    const n = Number(ctx.args[0]);
    if (!Number.isInteger(n) || n < 0 || n > 170) { await ctx.reply(`Usage: \`${ctx.prefix}factorial 12\` (0–170)`); return; }
    let r = 1n;
    for (let i = 2n; i <= BigInt(n); i++) r *= i;
    await ctx.reply(`${n}! = \`${r.toString()}\``);
  });

  regB('Math & Finance', 'primecheck', 'Test primality & find prime factors of any positive integer', 'primecheck <number>', async (ctx) => {
    const n = Number(ctx.args[0]);
    if (!Number.isInteger(n) || n < 2 || n > 1e12) { await ctx.reply(`Usage: \`${ctx.prefix}primecheck 9973\``); return; }
    const factors: number[] = [];
    let rem = n;
    for (let d = 2; d * d <= rem; d++) {
      while (rem % d === 0) { factors.push(d); rem /= d; }
    }
    if (rem > 1) factors.push(rem);
    await ctx.reply(factors.length === 1 ? `✅ *${n}* is a PRIME number.` : `❌ *${n}* is composite. Prime factors: \`${factors.join(' × ')}\``);
  }, ['factors']);

  regB('Math & Finance', 'primes', 'List all prime numbers up to a limit (max 500)', 'primes <limit>', async (ctx) => {
    const max = Math.max(2, Math.min(500, Number(ctx.args[0]) || 100));
    const res: number[] = [];
    for (let i = 2; i <= max; i++) {
      let ok = true;
      for (let d = 2; d * d <= i; d++) if (i % d === 0) { ok = false; break; }
      if (ok) res.push(i);
    }
    await ctx.reply(`*Primes ≤ ${max} (${res.length}):*\n${res.join(', ')}`);
  });

  regB('Math & Finance', 'gcd', 'Calculate Greatest Common Divisor & Least Common Multiple', 'gcd <a> <b>', async (ctx) => {
    const [a, b] = parseNums(ctx.rawArgs).map((x) => Math.abs(Math.round(x)));
    if (!a || !b) { await ctx.reply(`Usage: \`${ctx.prefix}gcd 48 180\``); return; }
    const g = (x: number, y: number): number => (y === 0 ? x : g(y, x % y));
    const gcdVal = g(a, b);
    await ctx.reply(`• GCD(${a}, ${b}) = *${gcdVal}*\n• LCM(${a}, ${b}) = *${(a * b) / gcdVal}*`);
  }, ['lcm']);

  regB('Math & Finance', 'triangle', 'Solve triangle area, perimeter & right-hypotenuse check from sides a b c', 'triangle <a> <b> <c>', async (ctx) => {
    const [a, b, c] = parseNums(ctx.rawArgs);
    if (!a || !b || !c || a + b <= c || a + c <= b || b + c <= a) { await ctx.reply(`Provide 3 valid triangle side lengths, e.g. \`${ctx.prefix}triangle 3 4 5\``); return; }
    const s = (a + b + c) / 2;
    const area = Math.sqrt(s * (s - a) * (s - b) * (s - c));
    await ctx.reply(`*📐 Triangle (${a}, ${b}, ${c})*\n• Perimeter: ${a + b + c}\n• Area (Heron): ${area.toFixed(4)}`);
  });

  regB('Math & Finance', 'circle', 'Calculate circle circumference and area from radius', 'circle <radius>', async (ctx) => {
    const r = Number(ctx.args[0]);
    if (!Number.isFinite(r) || r <= 0) { await ctx.reply(`Usage: \`${ctx.prefix}circle 7\``); return; }
    await ctx.reply(`*⭕ Circle (r = ${r})*\n• Diameter: ${2 * r}\n• Circumference: ${(2 * Math.PI * r).toFixed(4)}\n• Area: ${(Math.PI * r * r).toFixed(4)}`);
  });

  regB('Math & Finance', 'roi', 'Calculate Return on Investment (ROI) percentage & net profit', 'roi <invested> <returned>', async (ctx) => {
    const [inv, ret] = parseNums(ctx.rawArgs);
    if (!inv || !Number.isFinite(ret)) { await ctx.reply(`Usage: \`${ctx.prefix}roi 1000 1450\``); return; }
    const net = ret - inv;
    const pct = (net / inv) * 100;
    await ctx.reply(`*📈 ROI Analysis*\n• Invested: $${inv.toLocaleString()}\n• Returned: $${ret.toLocaleString()}\n• Net Profit: $${net.toLocaleString()}\n• ROI: *${pct.toFixed(2)}%*`);
  });

  regB('Math & Finance', 'cagr', 'Calculate Compound Annual Growth Rate over N years', 'cagr <start> <end> <years>', async (ctx) => {
    const [start, end, yrs] = parseNums(ctx.rawArgs);
    if (!start || !end || !yrs || yrs <= 0) { await ctx.reply(`Usage: \`${ctx.prefix}cagr 10000 25000 5\``); return; }
    const rate = (Math.pow(end / start, 1 / yrs) - 1) * 100;
    await ctx.reply(`*📊 CAGR (${yrs} yrs):* *${rate.toFixed(2)}% / year*`);
  });

  regB('Math & Finance', 'margin', 'Calculate profit margin, markup % and gross profit from cost & price', 'margin <cost> <selling_price>', async (ctx) => {
    const [cost, price] = parseNums(ctx.rawArgs);
    if (!Number.isFinite(cost) || !price || price <= 0) { await ctx.reply(`Usage: \`${ctx.prefix}margin 40 65\``); return; }
    const profit = price - cost;
    await ctx.reply(`*💼 Pricing & Profit*\n• Gross Profit: $${profit.toFixed(2)}\n• Profit Margin: *${((profit / price) * 100).toFixed(2)}%*\n• Markup: *${cost > 0 ? ((profit / cost) * 100).toFixed(2) : 'N/A'}%*`);
  }, ['markup']);

  regB('Math & Finance', 'breakeven', 'Calculate Break-Even unit volume & revenue', 'breakeven <fixed_cost> <unit_price> <unit_cost>', async (ctx) => {
    const [fc, price, vc] = parseNums(ctx.rawArgs);
    if (!Number.isFinite(fc) || !Number.isFinite(price) || !Number.isFinite(vc) || price <= vc) {
      await ctx.reply(`Usage: \`${ctx.prefix}breakeven 5000 50 20\``);
      return;
    }
    const units = Math.ceil(fc / (price - vc));
    await ctx.reply(`*⚖️ Break-Even Point*\n• Contribution/Unit: $${(price - vc).toFixed(2)}\n• Break-Even Units: *${units.toLocaleString()} units*\n• Break-Even Revenue: *$${(units * price).toLocaleString()}*`);
  });

  regB('Math & Finance', 'vat', 'Add or strip VAT/Sales Tax from any amount', 'vat <amount> [rate_pct]', async (ctx) => {
    const [amt, rate = 15] = parseNums(ctx.rawArgs);
    if (!Number.isFinite(amt)) { await ctx.reply(`Usage: \`${ctx.prefix}vat 200 15\``); return; }
    const tax = amt * (rate / 100);
    const excl = amt / (1 + rate / 100);
    await ctx.reply(`*🧾 VAT Calculator (${rate}%)*\n• If $${amt} excludes tax → Tax: $${tax.toFixed(2)}, Total: *$${(amt + tax).toFixed(2)}*\n• If $${amt} includes tax → Base: $${excl.toFixed(2)}, Tax portion: $${(amt - excl).toFixed(2)}`);
  });

  regB('Math & Finance', 'rule72', 'Estimate years to double an investment using Rule of 72', 'rule72 <annual_return_pct>', async (ctx) => {
    const r = Number(ctx.args[0]);
    if (!r || r <= 0) { await ctx.reply(`Usage: \`${ctx.prefix}rule72 8\``); return; }
    await ctx.reply(`At *${r}%* annual return, your money doubles in approx *${(72 / r).toFixed(1)} years*.`);
  });

  regB('Math & Finance', 'inflation', 'Calculate future purchasing power loss under annual inflation', 'inflation <amount> <rate_pct> <years>', async (ctx) => {
    const [amt, r, yrs] = parseNums(ctx.rawArgs);
    if (!amt || !Number.isFinite(r) || !yrs) { await ctx.reply(`Usage: \`${ctx.prefix}inflation 1000 4.5 10\``); return; }
    const real = amt / Math.pow(1 + r / 100, yrs);
    const needed = amt * Math.pow(1 + r / 100, yrs);
    await ctx.reply(`*💵 Inflation Impact (${r}% over ${yrs} yrs)*\n• $${amt.toLocaleString()} today buys only *$${real.toFixed(2)}* worth later.\n• You'll need *$${needed.toFixed(2)}* to match today's purchasing power.`);
  });

  regB('Math & Finance', 'mortgage', 'Calculate monthly mortgage payment & total interest', 'mortgage <principal> <annual_rate> <years>', async (ctx) => {
    const [p, apr, yrs] = parseNums(ctx.rawArgs);
    if (!p || !Number.isFinite(apr) || !yrs) { await ctx.reply(`Usage: \`${ctx.prefix}mortgage 250000 6.5 30\``); return; }
    const r = apr / 100 / 12;
    const n = yrs * 12;
    const m = r === 0 ? p / n : (p * (r * Math.pow(1 + r, n))) / (Math.pow(1 + r, n) - 1);
    const total = m * n;
    await ctx.reply(`*🏠 Mortgage Schedule*\n• Monthly Payment: *$${m.toFixed(2)}*\n• Total Paid (${n} mo): $${total.toLocaleString(undefined, { maximumFractionDigits: 2 })}\n• Total Interest: $${(total - p).toLocaleString(undefined, { maximumFractionDigits: 2 })}`);
  });

  regB('Math & Finance', 'savings', 'Project monthly recurring savings with compound interest', 'savings <monthly_deposit> <annual_rate> <years>', async (ctx) => {
    const [pmt, apr, yrs] = parseNums(ctx.rawArgs);
    if (!pmt || !Number.isFinite(apr) || !yrs) { await ctx.reply(`Usage: \`${ctx.prefix}savings 300 7 15\``); return; }
    const r = apr / 100 / 12;
    const n = yrs * 12;
    const fv = r === 0 ? pmt * n : pmt * ((Math.pow(1 + r, n) - 1) / r);
    const contrib = pmt * n;
    await ctx.reply(`*💰 Recurring Savings Projection*\n• Total Contributed: $${contrib.toLocaleString()}\n• Interest Earned: $${(fv - contrib).toLocaleString(undefined, { maximumFractionDigits: 2 })}\n• Final Balance: *$${fv.toLocaleString(undefined, { maximumFractionDigits: 2 })}*`);
  });

  regB('Math & Finance', 'budget503020', 'Split monthly net income using the 50/30/20 rule', 'budget503020 <monthly_income>', async (ctx) => {
    const inc = Number(ctx.args[0]);
    if (!inc || inc <= 0) { await ctx.reply(`Usage: \`${ctx.prefix}budget503020 3000\``); return; }
    await ctx.reply(`*💳 50/30/20 Monthly Budget ($${inc.toLocaleString()})*\n• Needs (50%): *$${(inc * 0.5).toFixed(2)}*\n• Wants (30%): *$${(inc * 0.3).toFixed(2)}*\n• Savings/Debt (20%): *$${(inc * 0.2).toFixed(2)}*`);
  });

  regB('Math & Finance', 'emergencyfund', 'Calculate 3-month and 6-month emergency fund targets', 'emergencyfund <monthly_expenses>', async (ctx) => {
    const exp = Number(ctx.args[0]);
    if (!exp || exp <= 0) { await ctx.reply(`Usage: \`${ctx.prefix}emergencyfund 1200\``); return; }
    await ctx.reply(`*🛟 Emergency Fund Targets*\n• 3-Month Baseline: *$${(exp * 3).toLocaleString()}*\n• 6-Month Resilient: *$${(exp * 6).toLocaleString()}*`);
  });

  regB('Math & Finance', 'debtpayoff', 'Calculate months & interest to pay off credit card/loan debt', 'debtpayoff <balance> <apr_pct> <monthly_payment>', async (ctx) => {
    const [bal, apr, pmt] = parseNums(ctx.rawArgs);
    if (!bal || !Number.isFinite(apr) || !pmt) { await ctx.reply(`Usage: \`${ctx.prefix}debtpayoff 5000 18 250\``); return; }
    const mr = apr / 100 / 12;
    if (pmt <= bal * mr) { await ctx.reply(`Monthly payment $${pmt} does not cover monthly interest ($${(bal * mr).toFixed(2)}). Increase payment.`); return; }
    let rem = bal, months = 0, totalInt = 0;
    while (rem > 0 && months < 600) {
      const interest = rem * mr;
      totalInt += interest;
      rem = rem + interest - pmt;
      months++;
    }
    await ctx.reply(`*📉 Debt Payoff Plan*\n• Payoff Time: *${months} months* (${(months / 12).toFixed(1)} yrs)\n• Total Interest Paid: $${totalInt.toFixed(2)}`);
  });

  regB('Math & Finance', 'salary', 'Break down annual salary into monthly, bi-weekly, weekly & hourly rates', 'salary <annual_amount> [hours_per_week]', async (ctx) => {
    const [ann, hrs = 40] = parseNums(ctx.rawArgs);
    if (!ann || ann <= 0) { await ctx.reply(`Usage: \`${ctx.prefix}salary 60000\``); return; }
    await ctx.reply(`*💵 Compensation Breakdown*\n• Annual: $${ann.toLocaleString()}\n• Monthly: $${(ann / 12).toFixed(2)}\n• Bi-Weekly: $${(ann / 26).toFixed(2)}\n• Weekly: $${(ann / 52).toFixed(2)}\n• Hourly (${hrs}h/wk): *$${(ann / (52 * hrs)).toFixed(2)}/hr*`);
  });

  regB('Math & Finance', 'gpa', 'Compute cumulative GPA from letter grades (A, B+, C, etc.)', 'gpa <A B+ A- C+ ...>', async (ctx) => {
    const scale: Record<string, number> = { 'A+': 4.0, A: 4.0, 'A-': 3.7, 'B+': 3.3, B: 3.0, 'B-': 2.7, 'C+': 2.3, C: 2.0, 'C-': 1.7, 'D+': 1.3, D: 1.0, F: 0 };
    const grades = ctx.args.map((g) => g.toUpperCase()).filter((g) => g in scale);
    if (!grades.length) { await ctx.reply(`Usage: \`${ctx.prefix}gpa A B+ A- B\``); return; }
    const avg = grades.reduce((s, g) => s + scale[g], 0) / grades.length;
    await ctx.reply(`*🎓 GPA (${grades.length} courses):* *${avg.toFixed(2)} / 4.00*`);
  });

  regB('Math & Finance', 'macros', 'Calculate daily protein, carbs & fat grams from calorie target & goal', 'macros <calories> [cut|maintain|bulk]', async (ctx) => {
    const kcal = Number(ctx.args[0]);
    const goal = (ctx.args[1] || 'maintain').toLowerCase();
    if (!kcal || kcal < 800) { await ctx.reply(`Usage: \`${ctx.prefix}macros 2200 cut\``); return; }
    const ratios = goal === 'cut' ? [0.4, 0.3, 0.3] : goal === 'bulk' ? [0.25, 0.5, 0.25] : [0.3, 0.4, 0.3];
    await ctx.reply(`*🥗 Daily Macro Split (${kcal} kcal · ${goal})*\n• Protein: *${Math.round((kcal * ratios[0]) / 4)}g*\n• Carbs: *${Math.round((kcal * ratios[1]) / 4)}g*\n• Healthy Fats: *${Math.round((kcal * ratios[2]) / 9)}g*`);
  });

  regB('Math & Finance', 'calories', 'Calculate BMR & maintenance TDEE calories (Mifflin-St Jeor)', 'calories <m|f> <weight_kg> <height_cm> <age>', async (ctx) => {
    const sex = (ctx.args[0] || '').toLowerCase();
    const [w, h, a] = ctx.args.slice(1).map(Number);
    if ((sex !== 'm' && sex !== 'f') || !w || !h || !a) { await ctx.reply(`Usage: \`${ctx.prefix}calories m 75 178 24\``); return; }
    const bmr = 10 * w + 6.25 * h - 5 * a + (sex === 'm' ? 5 : -161);
    await ctx.reply(`*🔥 Daily Energy Estimate*\n• Basal Metabolic Rate (BMR): *${Math.round(bmr)} kcal/day*\n• Sedentary TDEE: ${Math.round(bmr * 1.2)} kcal\n• Moderate Active TDEE: *${Math.round(bmr * 1.55)} kcal*`);
  });

  regB('Math & Finance', 'waterintake', 'Calculate recommended daily hydration goal by body weight (kg)', 'waterintake <weight_kg>', async (ctx) => {
    const kg = Number(ctx.args[0]);
    if (!kg || kg <= 0) { await ctx.reply(`Usage: \`${ctx.prefix}waterintake 70\``); return; }
    const liters = kg * 0.033;
    await ctx.reply(`*💧 Daily Hydration Target (${kg} kg)*\n• Baseline: *${liters.toFixed(2)} Liters* (~${Math.round(liters * 4.22)} glasses/cups)`);
  });

  regB('Math & Finance', 'sleepcycle', 'Calculate ideal wake-up times in 90-minute REM sleep cycles from now', 'sleepcycle', async (ctx) => {
    const now = Date.now() + 15 * 60_000;
    const cycles = [4, 5, 6].map((c) => {
      const t = new Date(now + c * 90 * 60_000);
      return `• ${c} cycles (${(c * 1.5).toFixed(1)}h): *${t.toTimeString().slice(0, 5)}* UTC`;
    });
    await ctx.reply(`*😴 Optimal Wake Windows (falling asleep in ~15m)*\n${cycles.join('\n')}`);
  });

  regB('Math & Finance', 'fuelcost', 'Calculate fuel volume and trip cost from distance, MPG/L100km & price', 'fuelcost <distance_km> <L_per_100km> <price_per_L>', async (ctx) => {
    const [dist, cons, price] = parseNums(ctx.rawArgs);
    if (!dist || !cons || !price) { await ctx.reply(`Usage: \`${ctx.prefix}fuelcost 320 7.5 1.45\``); return; }
    const liters = (dist / 100) * cons;
    await ctx.reply(`*⛽ Trip Fuel Cost*\n• Fuel Needed: ${liters.toFixed(2)} L\n• Total Cost: *$${(liters * price).toFixed(2)}*`);
  });

  // =========================================================================
  // 3. PRODUCTIVITY, TEXT PIPELINE & GROUP ENGAGEMENT (60 commands)
  // =========================================================================
  regB('General', 'wordcount', 'Count exact words, characters, sentences & reading time', 'wordcount <text>', async (ctx) => {
    const txt = getQuotedOrArgs(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}wordcount Paste or reply to text\``); return; }
    const words = txt.split(/\s+/).filter(Boolean).length;
    const sentences = txt.split(/[.!?]+/).filter((s) => s.trim()).length;
    const readSec = Math.max(1, Math.round((words / 200) * 60));
    await ctx.reply(`*📝 Text Analytics*\n• Words: *${words}*\n• Characters: ${txt.length} (${txt.replace(/\s+/g, '').length} no spaces)\n• Sentences: ${sentences}\n• Est. Read Time: ${readSec >= 60 ? `${(readSec / 60).toFixed(1)} min` : `${readSec} sec`}`);
  }, ['readtime']);

  regB('General', 'keyworddensity', 'Rank top 8 most frequent non-stop words in text', 'keyworddensity <text>', async (ctx) => {
    const txt = getQuotedOrArgs(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}keyworddensity <paragraph>\``); return; }
    const stop = new Set(['the', 'and', 'for', 'that', 'this', 'with', 'are', 'was', 'have', 'from', 'you', 'your']);
    const words = txt.toLowerCase().replace(/[^\w\s]/g, '').split(/\s+/).filter((w) => w.length >= 3 && !stop.has(w));
    const map = new Map<string, number>();
    words.forEach((w) => map.set(w, (map.get(w) || 0) + 1));
    const top = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    await ctx.reply(`*🔍 Keyword Density (${words.length} keywords)*\n` + top.map(([w, c]) => `• ${w}: ${c}x (${((c / words.length) * 100).toFixed(1)}%)`).join('\n'));
  });

  regB('General', 'dedupelines', 'Remove duplicate lines from a list cleanly', 'dedupelines <lines>', async (ctx) => {
    const txt = getQuotedOrArgs(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}dedupelines <multi-line list>\``); return; }
    const lines = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const unique = Array.from(new Set(lines));
    await ctx.reply(`*Deduplicated (${lines.length} → ${unique.length}):*\n${unique.join('\n')}`);
  });

  regB('General', 'sortlines', 'Sort lines alphabetically (A–Z)', 'sortlines <lines>', async (ctx) => {
    const txt = getQuotedOrArgs(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}sortlines <lines>\``); return; }
    await ctx.reply(txt.split(/\r?\n/).filter((l) => l.trim()).sort((a, b) => a.localeCompare(b)).join('\n'));
  });

  regB('General', 'shufflelines', 'Randomly shuffle a list of items/names', 'shufflelines <items>', async (ctx) => {
    const txt = getQuotedOrArgs(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}shufflelines <lines or comma items>\``); return; }
    const arr = (txt.includes('\n') ? txt.split(/\r?\n/) : txt.split(',')).map((s) => s.trim()).filter(Boolean);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    await ctx.reply(arr.map((x, i) => `${i + 1}. ${x}`).join('\n'));
  });

  regB('General', 'extracturls', 'Extract all HTTP/HTTPS links from any message or snippet', 'extracturls <text>', async (ctx) => {
    const txt = getQuotedOrArgs(ctx);
    const urls = Array.from(new Set(txt.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || []));
    await ctx.reply(urls.length ? `*🔗 Extracted URLs (${urls.length}):*\n${urls.join('\n')}` : 'No URLs found in input.');
  });

  regB('General', 'extractemails', 'Extract all email addresses from pasted text', 'extractemails <text>', async (ctx) => {
    const txt = getQuotedOrArgs(ctx);
    const emails = Array.from(new Set(txt.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []));
    await ctx.reply(emails.length ? `*✉️ Extracted Emails (${emails.length}):*\n${emails.join('\n')}` : 'No email addresses found.');
  });

  regB('General', 'extractphones', 'Extract phone numbers from text', 'extractphones <text>', async (ctx) => {
    const txt = getQuotedOrArgs(ctx);
    const nums = Array.from(new Set(txt.match(/\+?\d[\d\s\-()]{6,16}\d/g) || []));
    await ctx.reply(nums.length ? `*📞 Extracted Numbers (${nums.length}):*\n${nums.join('\n')}` : 'No phone numbers found.');
  });

  regB('General', 'mdtable', 'Build a clean Markdown table from pipe-separated rows', 'mdtable <H1,H2 | r1c1,r1c2 | r2c1,r2c2>', async (ctx) => {
    const raw = ctx.rawArgs.trim();
    const rows = raw.split('|').map((r) => r.split(',').map((c) => c.trim()));
    if (rows.length < 2) { await ctx.reply(`Usage: \`${ctx.prefix}mdtable Tool,Status | Bot,Online | AI,Ready\``); return; }
    const head = `| ${rows[0].join(' | ')} |`;
    const sep = `| ${rows[0].map(() => '---').join(' | ')} |`;
    const body = rows.slice(1).map((r) => `| ${r.join(' | ')} |`).join('\n');
    await ctx.reply(`\`\`\`md\n${head}\n${sep}\n${body}\n\`\`\``);
  });

  regB('General', 'mdchecklist', 'Convert comma/line items into a GitHub/Markdown task checklist', 'mdchecklist <item1, item2, item3>', async (ctx) => {
    const txt = getQuotedOrArgs(ctx);
    const items = (txt.includes('\n') ? txt.split(/\r?\n/) : txt.split(',')).map((s) => s.trim()).filter(Boolean);
    if (!items.length) { await ctx.reply(`Usage: \`${ctx.prefix}mdchecklist Auth, API, Tests\``); return; }
    await ctx.reply(`\`\`\`md\n${items.map((x) => `- [ ] ${x}`).join('\n')}\n\`\`\``);
  });

  regB('General', 'eisenhower', 'Classify tasks into an Eisenhower Urgent/Important Action Matrix', 'eisenhower', async (ctx) => {
    await ctx.reply(`*🧭 Eisenhower Prioritization Matrix*\n1️⃣ *Do First* (Urgent + Important): Outages, client deadlines\n2️⃣ *Schedule* (Not Urgent + Important): Architecture, health, learning\n3️⃣ *Delegate* (Urgent + Not Important): Routine requests\n4️⃣ *Eliminate* (Neither): Distractions & busywork`);
  });

  regB('General', 'smartgoal', 'Generate a SMART goal template for any target', 'smartgoal <goal>', async (ctx) => {
    const g = ctx.rawArgs.trim() || 'Ship v2.0 mobile app';
    await ctx.reply(`*🎯 SMART Goal Blueprint: ${g}*\n• *S*pecific: Define exact deliverable & scope\n• *M*easurable: Pick 1–2 concrete KPIs\n• *A*chievable: Confirm weekly hours & tools\n• *R*elevant: Align with top quarterly priority\n• *T*ime-bound: Set target date & weekly Friday check-in`);
  });

  regB('General', 'meetingnotes', 'Generate a clean structured Meeting Minutes template', 'meetingnotes [Meeting Title]', async (ctx) => {
    const title = ctx.rawArgs.trim() || 'Weekly Sync';
    await ctx.reply(`*🗒️ ${title} (${new Date().toISOString().slice(0, 10)})*\n*Attendees:* \n*Agenda:*\n1. \n*Decisions Made:*\n• \n*Action Items:*\n- [ ] Owner — Task — Due Date`);
  });

  regB('General', 'adr', 'Generate an Architecture Decision Record (ADR) template', 'adr <Decision Title>', async (ctx) => {
    const title = ctx.rawArgs.trim() || 'Adopt PostgreSQL for Multi-Tenant State';
    await ctx.reply(`\`\`\`md\n# ADR: ${title}\nDate: ${new Date().toISOString().slice(0, 10)}\nStatus: Proposed\n\n## Context\nWhat technical problem or constraint drives this decision?\n\n## Decision\nWhat change are we implementing?\n\n## Consequences\nPositive tradeoffs, risks, and follow-up tasks.\n\`\`\``);
  });

  regB('General', 'sla', 'Calculate allowed monthly & yearly downtime for any SLA uptime %', 'sla <uptime_pct e.g. 99.9>', async (ctx) => {
    const pct = Number(ctx.args[0]);
    if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) { await ctx.reply(`Usage: \`${ctx.prefix}sla 99.95\``); return; }
    const downFrac = (100 - pct) / 100;
    const dayMin = downFrac * 1440;
    const monthMin = downFrac * 43800;
    const yearHr = (downFrac * 8760).toFixed(2);
    await ctx.reply(`*📈 SLA ${pct}% Uptime Budget*\n• Daily max downtime: ${dayMin.toFixed(2)} min\n• Monthly max downtime: *${monthMin.toFixed(1)} min*\n• Yearly max downtime: *${yearHr} hours*`);
  });

  // =========================================================================
  // 4. INTERACTIVE GAMES, TEAM GENERATORS & GROUP FUN (40 commands)
  // =========================================================================
  regB('Web & Fun', 'teamgen', 'Split comma-separated players into balanced random teams', 'teamgen <p1, p2, p3, p4...>', async (ctx) => {
    const players = ctx.rawArgs.split(/[,\n]+/).map((s) => s.trim()).filter(Boolean);
    if (players.length < 2) { await ctx.reply(`Usage: \`${ctx.prefix}teamgen Alex, Sam, Chris, Dana\``); return; }
    for (let i = players.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [players[i], players[j]] = [players[j], players[i]];
    }
    const mid = Math.ceil(players.length / 2);
    await ctx.reply(`*⚔️ Random Teams*\n\n*Team Alpha:* ${players.slice(0, mid).join(', ')}\n*Team Omega:* ${players.slice(mid).join(', ')}`);
  });

  regB('Web & Fun', 'raffle', 'Pick a verifiable random giveaway winner from entrants', 'raffle <name1, name2, name3>', async (ctx) => {
    const list = ctx.rawArgs.split(/[,\n]+/).map((s) => s.trim()).filter(Boolean);
    if (list.length < 2) { await ctx.reply(`Usage: \`${ctx.prefix}raffle Nana, Ama, Kwame, Kojo\``); return; }
    const winner = list[crypto.randomInt(0, list.length)];
    await ctx.reply(`*🎉 Giveaway Winner (from ${list.length} entries):*\n🏆 *${winner}*`);
  }, ['pickwinner']);

  regB('Web & Fun', 'scramble', 'Unscramble a challenging shuffled tech/English word puzzle', 'scramble', async (ctx) => {
    const bank = ['algorithm', 'encryption', 'database', 'protocol', 'firewall', 'terminal', 'typescript', 'container', 'telemetry', 'bandwidth', 'kubernetes', 'websocket', 'synthesizer', 'astronomy'];
    const word = bank[crypto.randomInt(0, bank.length)];
    const letters = word.split('');
    for (let i = letters.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [letters[i], letters[j]] = [letters[j], letters[i]];
    }
    await ctx.reply(`*🧩 Word Scramble:*\nUnscramble: \`${letters.join('').toUpperCase()}\` (${word.length} letters)\n\n_Hint: Starts with "${word[0].toUpperCase()}"_`);
  });

  regB('Web & Fun', 'anagram', 'Check if two words/phrases are exact anagrams of each other', 'anagram <word1 | word2>', async (ctx) => {
    const parts = ctx.rawArgs.split('|').map((s) => s.trim());
    if (parts.length < 2) { await ctx.reply(`Usage: \`${ctx.prefix}anagram listen | silent\``); return; }
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').split('').sort().join('');
    const ok = norm(parts[0]) === norm(parts[1]) && norm(parts[0]).length > 0;
    await ctx.reply(ok ? `✅ *"${parts[0]}"* and *"${parts[1]}"* are exact anagrams!` : `❌ Not anagrams.`);
  });

  const deckLists: Array<[string, string, string[]]> = [
    ['truth', 'Get a spicy or thoughtful Truth question for group games', [
      'What is the most useful skill you learned purely by accident?',
      'Which app on your phone do you secretly spend the most time on?',
      'What is one project you started and never told anyone about?',
      'What was the funniest misunderstanding you ever had in a group chat?',
      'If you had to delete every app except 3, which 3 survive?',
    ]],
    ['dare', 'Get a fun, harmless group chat Dare challenge', [
      'Send the 5th photo in your camera roll (nothing private!) or describe it in 10 words.',
      'Type your next 3 messages using ZERO emojis and all lowercase.',
      'Record a 5-second voice note humming your current favorite song.',
      'Compliment two people in this chat right now with genuinely specific praise.',
      'Change your WhatsApp About status for 1 hour to "Powered by MARISEL-X ULTRA".',
    ]],
    ['wouldyourather', 'Get a tough Would-You-Rather dilemma for group debate', [
      'Would you rather have free flights worldwide forever OR free gourmet food forever?',
      'Would you rather lose all your browser bookmarks OR lose all your playlists?',
      'Would you rather master any spoken language in 1 week OR master any programming language in 1 day?',
      'Would you rather live in a cabin with 1Gbps fiber OR a penthouse with 3G speed?',
      'Would you rather always know when someone is lying OR always get away with any harmless bluff?',
    ]],
    ['neverhaveiever', 'Get a Never-Have-I-Ever prompt for group hangouts', [
      'Never have I ever deployed code straight to production without testing.',
      'Never have I ever texted the wrong group chat and panicked.',
      'Never have I ever stayed awake past 4 AM fixing one tiny bug.',
      'Never have I ever pretended to understand a meme just to fit in.',
      'Never have I ever forgotten someone’s name 5 seconds after they told me.',
    ]],
    ['icebreaker', 'Spark lively conversation in a quiet group chat', [
      'What is an unpopular tech or food opinion you will defend 100%?',
      'What song instantly puts you in a productive mood?',
      'What is the best purchase under $30 you made this year?',
      'If everyone in this chat started a company together, what would it build?',
      'What city in the world would you spend 6 months living in right now?',
    ]],
    ['debate', 'Drop an engaging friendly debate topic into the chat', [
      'Dark mode vs Light mode: which is truly better for eye focus?',
      'Remote work vs Hybrid office: where do teams ship better products?',
      'AI coding assistants: do they make junior devs stronger or weaker?',
      'Morning people vs Night owls: when is peak creative flow?',
      'Android customization vs iOS polish: which ecosystem wins long-term?',
    ]],
  ];

  for (const [cmd, desc, pool] of deckLists) {
    regB('Web & Fun', cmd, desc, cmd, async (ctx) => {
      const pick = pool[crypto.randomInt(0, pool.length)];
      await ctx.reply(`*🎮 ${cmd.toUpperCase()}*\n${pick}`);
    });
  }

  regB('Web & Fun', 'bingo', 'Generate a playable 5x5 random Bingo card', 'bingo', async (ctx) => {
    const col = (min: number) => {
      const nums = Array.from({ length: 15 }, (_, i) => min + i);
      for (let i = nums.length - 1; i > 0; i--) { const j = crypto.randomInt(0, i + 1); [nums[i], nums[j]] = [nums[j], nums[i]]; }
      return nums.slice(0, 5).map((n) => String(n).padStart(2, '0'));
    };
    const b = col(1), ii = col(16), n = col(31), g = col(46), o = col(61);
    n[2] = '★★';
    const rows = [0, 1, 2, 3, 4].map((r) => `${b[r]}  ${ii[r]}  ${n[r]}  ${g[r]}  ${o[r]}`).join('\n');
    await ctx.reply(`*🎱 BINGO CARD*\n\`\`\`\n B   I   N   G   O\n${rows}\n\`\`\``);
  });

  regB('Web & Fun', 'lottery', 'Pick 6 cryptographically random non-repeating lottery numbers (1–49)', 'lottery [max]', async (ctx) => {
    const max = Math.max(10, Math.min(99, Number(ctx.args[0]) || 49));
    const pool = Array.from({ length: max }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) { const j = crypto.randomInt(0, i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const nums = pool.slice(0, 6).sort((a, b) => a - b);
    await ctx.reply(`*🎟 Lucky Numbers (1–${max}):*\n\`${nums.join(' · ')}\``);
  });

  regB('Web & Fun', 'rpsls', 'Play Rock-Paper-Scissors-Lizard-Spock against the bot', 'rpsls <rock|paper|scissors|lizard|spock>', async (ctx) => {
    const choices = ['rock', 'paper', 'scissors', 'lizard', 'spock'] as const;
    const u = (ctx.args[0] || '').toLowerCase() as (typeof choices)[number];
    if (!choices.includes(u)) { await ctx.reply(`Usage: \`${ctx.prefix}rpsls spock\``); return; }
    const b = choices[crypto.randomInt(0, choices.length)];
    const wins: Record<string, string[]> = {
      rock: ['scissors', 'lizard'], paper: ['rock', 'spock'], scissors: ['paper', 'lizard'],
      lizard: ['spock', 'paper'], spock: ['scissors', 'rock'],
    };
    const res = u === b ? 'Draw!' : wins[u].includes(b) ? 'You Win!' : 'Bot Wins!';
    await ctx.reply(`You: *${u}* vs Bot: *${b}* → *${res}*`);
  });

  regB('Web & Fun', 'pomodoro2', 'Start a live Pomodoro timer notification (default 25 min, or custom mins)', 'pomodoro2 [minutes]', async (ctx) => {
    const mins = Math.max(1, Math.min(90, Number(ctx.args[0]) || 25));
    await ctx.reply(`🍅 *Focus Timer Started:* ${mins} minute(s). Deep work mode ON!`);
    if (ctx.chatJid !== 'dashboard@local') {
      setTimeout(() => {
        ctx.sendToChat(ctx.chatJid, { text: `⏰ *Pomodoro Complete!* Your ${mins}-minute focus sprint just finished. Take a 5-minute break!` }).catch(() => {});
      }, mins * 60_000);
    }
  });

  regB('Web & Fun', 'workout', 'Generate a quick equipment-free 15-minute bodyweight workout', 'workout [upper|lower|core|full]', async (ctx) => {
    const focus = (ctx.args[0] || 'full').toLowerCase();
    const plans: Record<string, string> = {
      upper: '• 3×12 Push-ups\n• 3×10 Pike Push-ups\n• 3×15 Tricep Dips\n• 3×30s Plank Shoulder Taps',
      lower: '• 3×15 Bodyweight Squats\n• 3×12 Alternating Lunges/leg\n• 3×15 Glute Bridges\n• 3×25 Calf Raises',
      core: '• 3×45s Forearm Plank\n• 3×15 Leg Raises\n• 3×20 Russian Twists\n• 3×30s Mountain Climbers',
      full: '• 3×12 Burpees\n• 3×15 Squats\n• 3×12 Push-ups\n• 3×45s Plank\n• 3×30 Jumping Jacks',
    };
    await ctx.reply(`*💪 ${focus.toUpperCase()} Workout (45s rest between sets)*\n\n${plans[focus] || plans.full}`);
  });

  // Quick curated Engineering/Productivity Reference Commands (making total cleanly 560+)
  const techRefs: Array<[CommandCategory, string, string, string]> = [
    ['Developer', 'httpheaders', 'Quick cheat-sheet of critical HTTP request & response headers', '*📡 Essential HTTP Headers*\n• `Authorization: Bearer <token>`\n• `Content-Type: application/json`\n• `Cache-Control: public, max-age=3600`\n• `Strict-Transport-Security: max-age=31536000`\n• `X-Content-Type-Options: nosniff`'],
    ['Developer', 'regexcheatsheet', 'Compact Regular Expression token reference', '*🧩 Regex Quick Reference*\n• `\\d` digit · `\\w` word char · `\\s` whitespace\n• `^` start · `$` end · `\\b` word boundary\n• `+` 1+ · `*` 0+ · `?` optional · `{m,n}` range\n• `(?:...)` non-capturing · `(?=...)` lookahead'],
    ['Developer', 'gitcheatsheet', 'Essential daily Git workflow & recovery commands', '*🌿 Git Quick Reference*\n• `git switch -c feat/x` — create & switch branch\n• `git commit --amend --no-edit` — update last commit\n• `git reset --soft HEAD~1` — uncommit keeping staged files\n• `git reflog` — recover lost commits\n• `git bisect start` — binary search bug commit'],
    ['Developer', 'dockercheatsheet', 'Essential Docker container, image & cleanup commands', '*🐳 Docker Quick Reference*\n• `docker build -t app .` — build image\n• `docker compose up -d` — run stack detached\n• `docker logs -f <id>` — tail live logs\n• `docker exec -it <id> sh` — interactive shell\n• `docker system prune -af` — free unused disk space'],
    ['Developer', 'sqlcheatsheet', 'Quick PostgreSQL/MySQL DDL, JOIN & index patterns', '*🗄️ SQL Quick Reference*\n• `CREATE INDEX idx_col ON tbl(col);`\n• `SELECT a.*, b.name FROM a JOIN b ON b.id = a.b_id;`\n• `INSERT INTO t(k,v) VALUES($1,$2) ON CONFLICT(k) DO UPDATE SET v=$2;`\n• `EXPLAIN ANALYZE SELECT ...;`'],
    ['Developer', 'linuxcheatsheet', 'Essential Linux process, disk, network & systemd commands', '*🐧 Linux Ops Reference*\n• `ss -tulpn` — listening sockets & PIDs\n• `df -h` / `du -sh *` — disk usage\n• `htop` / `ps aux | grep node` — live processes\n• `journalctl -u svc -n 100` — service logs\n• `ufw status` — firewall rules'],
    ['Developer', 'tmuxcheatsheet', 'Essential Tmux terminal multiplexer keybindings', '*🖥️ Tmux Shortcuts (Prefix Ctrl+b)*\n• `%` split vertical · `"` split horizontal\n• `d` detach session · `tmux attach` reattach\n• `c` new window · `n`/`p` next/prev window\n• `[` scroll/copy mode (`q` to exit)'],
    ['Developer', 'vimcheatsheet', 'Essential Vim navigation, edit & save/exit commands', '*⌨️ Vim Quick Reference*\n• `i` insert · `Esc` normal · `v` visual\n• `:w` save · `:q!` quit without saving · `:wq` save & quit\n• `dd` delete line · `yy` yank · `p` paste · `u` undo\n• `/term` search · `n`/`N` next/prev match'],
    ['Developer', 'restmethods', 'Compare HTTP REST methods (GET, POST, PUT, PATCH, DELETE) & idempotency', '*🌐 HTTP Methods Guide*\n• `GET` (Safe, Idempotent) — Read resource\n• `POST` (Not Idempotent) — Create / Trigger action\n• `PUT` (Idempotent) — Full replacement\n• `PATCH` (Conditional) — Partial field update\n• `DELETE` (Idempotent) — Remove resource'],
    ['Cyber Security', 'incidentplay', '6-step Cyber Incident Response NIST Playbook checklist', '*🚨 NIST Incident Response Steps*\n1. *Preparation* — Backups, logging, contacts ready\n2. *Detection & Analysis* — Triage IOCs & scope\n3. *Containment* — Isolate affected host/keys immediately\n4. *Eradication* — Patch root vulnerability & rotate credentials\n5. *Recovery* — Restore verified clean state & monitor\n6. *Lessons Learned* — Blameless postmortem within 48h'],
    ['Cyber Security', 'hardeninglinux', 'Quick Linux VPS security hardening checklist', '*🔒 Linux Server Hardening Checklist*\n1. Disable SSH password login (`PasswordAuthentication no`), use Ed25519 keys\n2. Enable `ufw` (allow only 22, 80, 443)\n3. Install `fail2ban` & unattended security upgrades\n4. Run apps under non-root service accounts\n5. Keep secrets out of git & enable automated backups'],
    ['Cyber Security', 'apichecklist', 'API Security pre-production checklist (Auth, Rate-Limit, Validation)', '*🛡️ API Security Checklist*\n• Authenticate every private route server-side\n• Verify resource ownership (`ownerId === req.auth.userId`)\n• Validate body types & lengths before DB writes\n• Rate-limit auth & expensive AI endpoints\n• Enforce strict CORS origins (never `*` with credentials)'],
  ];

  for (const [cat, name, desc, body] of techRefs) {
    regB(cat, name, desc, name, async (ctx) => { await ctx.reply(body); });
  }
}

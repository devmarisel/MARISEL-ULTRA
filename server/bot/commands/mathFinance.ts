import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

function safeEvaluateMath(expr: string): number {
  const cleaned = expr
    .replace(/\bpi\b/gi, String(Math.PI))
    .replace(/\be\b/gi, String(Math.E))
    .replace(/\s+/g, '');
  if (!/^[0-9+\-*/%^().]+$/.test(cleaned)) {
    throw new Error('Only numbers and operators + - * / % ^ ( ) pi e are allowed.');
  }
  let pos = 0;

  const peek = () => cleaned[pos];
  const consume = () => cleaned[pos++];

  const parseExpr = (): number => {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const rhs = parsePower();
      if (op === '*') val *= rhs;
      else if (op === '/') {
        if (rhs === 0) throw new Error('Division by zero.');
        val /= rhs;
      } else {
        val %= rhs;
      }
    }
    return val;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (peek() === '(') {
      consume();
      const val = parseExpr();
      if (consume() !== ')') throw new Error('Unmatched parenthesis.');
      return val;
    }
    const start = pos;
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) pos += 1;
    if (start === pos) throw new Error('Unexpected token in expression.');
    const num = Number(cleaned.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Invalid number.');
    return num;
  };

  const result = parseExpr();
  if (pos !== cleaned.length) throw new Error('Unexpected trailing input.');
  return result;
}

function parseNums(args: string[]): number[] {
  return args
    .join(' ')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isFinite(n));
}

export function registerMathFinanceCommands(): void {
  const reg = (
    name: string,
    description: string,
    usage: string,
    fn: (ctx: CommandContext) => Promise<void> | void
  ) => {
    commandRegistry.register({
      name,
      category: 'Math & Finance',
      description,
      usage,
      ownerOnly: false,
      cooldownSec: 1,
      execute: async (ctx) => {
        await fn(ctx);
      },
    });
  };

  reg('calc', 'Evaluate mathematical expressions safely (+ - * / % ^ pi e)', 'calc <expression>', async (ctx) => {
    const expr = ctx.rawArgs.trim();
    if (!expr) return void (await ctx.reply(`Usage: \`${ctx.prefix}calc (25 * 4) + 2^5\``));
    const val = safeEvaluateMath(expr);
    await ctx.reply(`\`${expr}\` = *${Number(val.toPrecision(12))}*`);
  });

  reg('pct', 'Calculate P% of a value', 'pct <percent> <value>', async (ctx) => {
    const [p, v] = parseNums(ctx.args);
    if (p === undefined || v === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}pct 15 240\``));
    await ctx.reply(`${p}% of ${v} = *${((p / 100) * v).toFixed(4)}*`);
  });

  reg('pctchange', 'Calculate percentage increase or decrease between two values', 'pctchange <old> <new>', async (ctx) => {
    const [a, b] = parseNums(ctx.args);
    if (!a || b === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}pctchange 80 100\``));
    const ch = ((b - a) / a) * 100;
    await ctx.reply(`Change: *${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%*`);
  });

  reg('discount', 'Calculate final price and amount saved after a discount %', 'discount <price> <percent>', async (ctx) => {
    const [price, pct] = parseNums(ctx.args);
    if (price === undefined || pct === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}discount 120 25\``));
    const save = (price * pct) / 100;
    await ctx.reply(`Final Price: *${(price - save).toFixed(2)}* · Saved: *${save.toFixed(2)}*`);
  });

  reg('loanemi', 'Compute monthly loan payment (EMI) & total interest', 'loanemi <principal> <annual_rate%> <months>', async (ctx) => {
    const [p, annualR, months] = parseNums(ctx.args);
    if (!p || annualR === undefined || !months) return void (await ctx.reply(`Usage: \`${ctx.prefix}loanemi 10000 7.5 36\``));
    const r = annualR / 100 / 12;
    const emi = r === 0 ? p / months : (p * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
    const total = emi * months;
    await ctx.reply(`Monthly EMI: *${emi.toFixed(2)}* · Total Paid: *${total.toFixed(2)}* · Interest: *${(total - p).toFixed(2)}*`);
  });

  reg('compoundint', 'Calculate compound interest growth over years', 'compoundint <principal> <rate%> <years> [compounds/yr]', async (ctx) => {
    const [p, r, t, n = 12] = parseNums(ctx.args);
    if (p === undefined || r === undefined || t === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}compoundint 1000 8 5 12\``));
    const total = p * Math.pow(1 + r / 100 / n, n * t);
    await ctx.reply(`Final Amount: *${total.toFixed(2)}* · Interest Earned: *${(total - p).toFixed(2)}*`);
  });

  reg('bmi', 'Compute Body Mass Index and health category', 'bmi <weight_kg> <height_cm>', async (ctx) => {
    const [kg, cm] = parseNums(ctx.args);
    if (!kg || !cm) return void (await ctx.reply(`Usage: \`${ctx.prefix}bmi 72 175\``));
    const m = cm / 100;
    const bmi = kg / (m * m);
    const cat = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal' : bmi < 30 ? 'Overweight' : 'Obese';
    await ctx.reply(`BMI: *${bmi.toFixed(1)}* (${cat})`);
  });

  reg('datediff', 'Calculate exact days and weeks between two dates', 'datediff <YYYY-MM-DD> <YYYY-MM-DD>', async (ctx) => {
    const d1 = new Date(ctx.args[0] || '');
    const d2 = new Date(ctx.args[1] || '');
    if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}datediff 2026-01-01 2026-12-31\``));
    }
    const days = Math.round(Math.abs(d2.getTime() - d1.getTime()) / 86400000);
    await ctx.reply(`Difference: *${days} days* (${(days / 7).toFixed(1)} weeks)`);
  });

  reg('age', 'Calculate exact age in years and days from date of birth', 'age <YYYY-MM-DD>', async (ctx) => {
    const dob = new Date(ctx.args[0] || '');
    if (Number.isNaN(dob.getTime())) return void (await ctx.reply(`Usage: \`${ctx.prefix}age 1998-05-14\``));
    const now = new Date();
    let years = now.getUTCFullYear() - dob.getUTCFullYear();
    const m = now.getUTCMonth() - dob.getUTCMonth();
    if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) years -= 1;
    const days = Math.floor((now.getTime() - dob.getTime()) / 86400000);
    await ctx.reply(`Age: *${years} years* (${days.toLocaleString()} days)`);
  });

  reg('quadratic', 'Solve quadratic equation ax² + bx + c = 0', 'quadratic <a> <b> <c>', async (ctx) => {
    const [a, b, c] = parseNums(ctx.args);
    if (a === undefined || b === undefined || c === undefined || a === 0) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}quadratic 1 -5 6\``));
    }
    const disc = b * b - 4 * a * c;
    if (disc > 0) {
      const r1 = (-b + Math.sqrt(disc)) / (2 * a);
      const r2 = (-b - Math.sqrt(disc)) / (2 * a);
      await ctx.reply(`Two real roots: x₁ = *${r1}*, x₂ = *${r2}*`);
    } else if (disc === 0) {
      await ctx.reply(`One real root: x = *${-b / (2 * a)}*`);
    } else {
      const real = (-b / (2 * a)).toFixed(4);
      const imag = (Math.sqrt(-disc) / (2 * a)).toFixed(4);
      await ctx.reply(`Complex roots: *${real} ± ${imag}i*`);
    }
  });

  reg('statslist', 'Compute sum, mean, median, min, max & std deviation for a dataset', 'statslist <n1 n2 ...>', async (ctx) => {
    const nums = parseNums(ctx.args);
    if (nums.length < 2) return void (await ctx.reply(`Usage: \`${ctx.prefix}statslist 10 20 35 50\``));
    const sorted = [...nums].sort((a, b) => a - b);
    const sum = nums.reduce((a, b) => a + b, 0);
    const mean = sum / nums.length;
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    const variance = nums.reduce((acc, v) => acc + (v - mean) ** 2, 0) / nums.length;
    await ctx.reply(
      [
        `*Dataset Statistics (n=${nums.length})*`,
        `• Sum: *${sum}* · Mean: *${mean.toFixed(4)}* · Median: *${median}*`,
        `• Min: *${sorted[0]}* · Max: *${sorted[sorted.length - 1]}* · StdDev: *${Math.sqrt(variance).toFixed(4)}*`,
      ].join('\n')
    );
  });
}

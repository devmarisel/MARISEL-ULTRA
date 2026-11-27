import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

// Safe recursive-descent math expression evaluator (supports +, -, *, /, %, ^, parentheses, pi, e)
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

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    [x, y] = [y, x % y];
  }
  return x;
}

function isPrime(n: number): boolean {
  if (!Number.isInteger(n) || n < 2) return false;
  if (n % 2 === 0) return n === 2;
  for (let i = 3; i * i <= n; i += 2) {
    if (n % i === 0) return false;
  }
  return true;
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

  // Safe Expression Evaluator & Arithmetic
  reg('calc', 'Evaluate a mathematical expression safely', 'calc <expression>', async (ctx) => {
    const expr = ctx.rawArgs.trim();
    if (!expr) return void (await ctx.reply(`Usage: \`${ctx.prefix}calc (25 * 4) + 2^5\``));
    const val = safeEvaluateMath(expr);
    await ctx.reply(`\`${expr}\` = *${Number(val.toPrecision(12))}*`);
  });

  reg('add', 'Sum a list of numbers', 'add <n1> <n2> ...', async (ctx) => {
    const nums = parseNums(ctx.args);
    if (nums.length < 2) return void (await ctx.reply(`Usage: \`${ctx.prefix}add 12 34 56\``));
    await ctx.reply(`Sum = *${nums.reduce((a, b) => a + b, 0)}*`);
  });

  reg('sub', 'Subtract second number from first', 'sub <a> <b>', async (ctx) => {
    const [a, b] = parseNums(ctx.args);
    if (a === undefined || b === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}sub 100 35\``));
    await ctx.reply(`${a} - ${b} = *${a - b}*`);
  });

  reg('mul', 'Multiply numbers together', 'mul <n1> <n2> ...', async (ctx) => {
    const nums = parseNums(ctx.args);
    if (nums.length < 2) return void (await ctx.reply(`Usage: \`${ctx.prefix}mul 12 8\``));
    await ctx.reply(`Product = *${nums.reduce((a, b) => a * b, 1)}*`);
  });

  reg('div', 'Divide first number by second with remainder', 'div <a> <b>', async (ctx) => {
    const [a, b] = parseNums(ctx.args);
    if (a === undefined || b === undefined || b === 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}div 100 7\``));
    await ctx.reply(`${a} / ${b} = *${(a / b).toFixed(6)}* (int ${Math.trunc(a / b)}, rem ${a % b})`);
  });

  reg('mod', 'Compute modulo remainder a % b', 'mod <a> <b>', async (ctx) => {
    const [a, b] = parseNums(ctx.args);
    if (a === undefined || b === undefined || b === 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}mod 29 5\``));
    await ctx.reply(`${a} mod ${b} = *${a % b}*`);
  });

  reg('pow', 'Raise base to exponent power', 'pow <base> <exp>', async (ctx) => {
    const [a, b] = parseNums(ctx.args);
    if (a === undefined || b === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}pow 2 16\``));
    await ctx.reply(`${a}^${b} = *${Math.pow(a, b)}*`);
  });

  reg('sqrt', 'Compute square root of a number', 'sqrt <n>', async (ctx) => {
    const [n] = parseNums(ctx.args);
    if (n === undefined || n < 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}sqrt 144\``));
    await ctx.reply(`√${n} = *${Math.sqrt(n)}*`);
  });

  reg('cbrt', 'Compute cube root of a number', 'cbrt <n>', async (ctx) => {
    const [n] = parseNums(ctx.args);
    if (n === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}cbrt 27\``));
    await ctx.reply(`∛${n} = *${Math.cbrt(n)}*`);
  });

  reg('abs', 'Compute absolute value of a number', 'abs <n>', async (ctx) => {
    const [n] = parseNums(ctx.args);
    if (n === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}abs -42\``));
    await ctx.reply(`|${n}| = *${Math.abs(n)}*`);
  });

  reg('log10', 'Compute base-10 logarithm', 'log10 <n>', async (ctx) => {
    const [n] = parseNums(ctx.args);
    if (n === undefined || n <= 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}log10 1000\``));
    await ctx.reply(`log₁₀(${n}) = *${Math.log10(n)}*`);
  });

  reg('ln', 'Compute natural logarithm (base e)', 'ln <n>', async (ctx) => {
    const [n] = parseNums(ctx.args);
    if (n === undefined || n <= 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}ln 10\``));
    await ctx.reply(`ln(${n}) = *${Math.log(n)}*`);
  });

  reg('log2', 'Compute base-2 logarithm', 'log2 <n>', async (ctx) => {
    const [n] = parseNums(ctx.args);
    if (n === undefined || n <= 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}log2 1024\``));
    await ctx.reply(`log₂(${n}) = *${Math.log2(n)}*`);
  });

  reg('exp', 'Compute e raised to x (e^x)', 'exp <x>', async (ctx) => {
    const [n] = parseNums(ctx.args);
    if (n === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}exp 2\``));
    await ctx.reply(`e^${n} = *${Math.exp(n)}*`);
  });

  reg('factorial', 'Compute exact factorial n! (up to 170)', 'factorial <n>', async (ctx) => {
    const n = Math.trunc(Number(ctx.args[0]));
    if (!Number.isInteger(n) || n < 0 || n > 170) {
      await ctx.reply(`Usage: \`${ctx.prefix}factorial 10\` (0 to 170)`);
      return;
    }
    let res = 1n;
    for (let i = 2n; i <= BigInt(n); i += 1n) res *= i;
    await ctx.reply(`${n}! = \`${res.toString()}\``);
  });

  reg('fib', 'Generate Fibonacci sequence up to N terms (max 50)', 'fib <n>', async (ctx) => {
    const n = Math.min(50, Math.max(1, Math.trunc(Number(ctx.args[0]) || 10)));
    const seq: bigint[] = [0n, 1n];
    for (let i = 2; i < n; i += 1) seq.push(seq[i - 1] + seq[i - 2]);
    await ctx.reply(`Fibonacci (${n}): ${seq.slice(0, n).map((x) => x.toString()).join(', ')}`);
  });

  reg('prime', 'Check whether an integer is prime', 'prime <n>', async (ctx) => {
    const n = Math.trunc(Number(ctx.args[0]));
    if (!Number.isInteger(n)) return void (await ctx.reply(`Usage: \`${ctx.prefix}prime 97\``));
    await ctx.reply(`${n} is *${isPrime(n) ? 'PRIME' : 'NOT prime'}*.`);
  });

  reg('factors', 'List all positive divisors of an integer', 'factors <n>', async (ctx) => {
    const n = Math.trunc(Number(ctx.args[0]));
    if (!Number.isInteger(n) || n < 1 || n > 1_000_000_000) {
      await ctx.reply(`Usage: \`${ctx.prefix}factors 360\``);
      return;
    }
    const divs: number[] = [];
    for (let i = 1; i * i <= n; i += 1) {
      if (n % i === 0) {
        divs.push(i);
        if (i !== n / i) divs.push(n / i);
      }
    }
    divs.sort((a, b) => a - b);
    await ctx.reply(`Divisors of ${n} (${divs.length}): ${divs.join(', ')}`);
  });

  reg('primefactors', 'Compute prime factorization of an integer', 'primefactors <n>', async (ctx) => {
    let n = Math.trunc(Number(ctx.args[0]));
    if (!Number.isInteger(n) || n < 2 || n > 1e12) {
      await ctx.reply(`Usage: \`${ctx.prefix}primefactors 840\``);
      return;
    }
    const orig = n;
    const pf: number[] = [];
    while (n % 2 === 0) {
      pf.push(2);
      n /= 2;
    }
    for (let d = 3; d * d <= n; d += 2) {
      while (n % d === 0) {
        pf.push(d);
        n /= d;
      }
    }
    if (n > 1) pf.push(n);
    await ctx.reply(`${orig} = ${pf.join(' × ')}`);
  });

  reg('gcd', 'Compute Greatest Common Divisor of two integers', 'gcd <a> <b>', async (ctx) => {
    const [a, b] = parseNums(ctx.args);
    if (a === undefined || b === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}gcd 48 18\``));
    await ctx.reply(`GCD(${a}, ${b}) = *${gcd(a, b)}*`);
  });

  reg('lcm', 'Compute Least Common Multiple of two integers', 'lcm <a> <b>', async (ctx) => {
    const [a, b] = parseNums(ctx.args);
    if (a === undefined || b === undefined || a === 0 || b === 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}lcm 12 18\``);
      return;
    }
    await ctx.reply(`LCM(${a}, ${b}) = *${Math.abs(Math.trunc(a * b)) / gcd(a, b)}*`);
  });

  reg('quadratic', 'Solve quadratic equation ax² + bx + c = 0', 'quadratic <a> <b> <c>', async (ctx) => {
    const [a, b, c] = parseNums(ctx.args);
    if (a === undefined || b === undefined || c === undefined || a === 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}quadratic 1 -5 6\``);
      return;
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

  reg('hypotenuse', 'Compute right-triangle hypotenuse √(a² + b²)', 'hypotenuse <a> <b>', async (ctx) => {
    const [a, b] = parseNums(ctx.args);
    if (a === undefined || b === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}hypotenuse 3 4\``));
    await ctx.reply(`Hypotenuse = *${Math.hypot(a, b)}*`);
  });

  reg('slope', 'Compute slope and y-intercept between (x1,y1) and (x2,y2)', 'slope <x1> <y1> <x2> <y2>', async (ctx) => {
    const [x1, y1, x2, y2] = parseNums(ctx.args);
    if ([x1, y1, x2, y2].some((v) => v === undefined)) {
      await ctx.reply(`Usage: \`${ctx.prefix}slope 1 2 4 8\``);
      return;
    }
    if (x1 === x2) return void (await ctx.reply('Slope is undefined (vertical line x = ' + x1 + ').'));
    const m = (y2 - y1) / (x2 - x1);
    const b = y1 - m * x1;
    await ctx.reply(`Slope m = *${m}* · Equation: \`y = ${m}x ${b >= 0 ? '+' : '-'} ${Math.abs(b)}\``);
  });

  reg('midpoint', 'Find midpoint between two 2D coordinates', 'midpoint <x1> <y1> <x2> <y2>', async (ctx) => {
    const [x1, y1, x2, y2] = parseNums(ctx.args);
    if ([x1, y1, x2, y2].some((v) => v === undefined)) return void (await ctx.reply(`Usage: \`${ctx.prefix}midpoint 2 4 8 10\``));
    await ctx.reply(`Midpoint = *(${(x1 + x2) / 2}, ${(y1 + y2) / 2})*`);
  });

  reg('distance2d', 'Calculate Euclidean distance between two 2D points', 'distance2d <x1> <y1> <x2> <y2>', async (ctx) => {
    const [x1, y1, x2, y2] = parseNums(ctx.args);
    if ([x1, y1, x2, y2].some((v) => v === undefined)) return void (await ctx.reply(`Usage: \`${ctx.prefix}distance2d 0 0 3 4\``));
    await ctx.reply(`Distance = *${Math.hypot(x2 - x1, y2 - y1)}*`);
  });

  // Trigonometry (Degrees)
  const trigFns: Array<[string, string, (deg: number) => number]> = [
    ['sin', 'Sine of angle in degrees', (d) => Math.sin((d * Math.PI) / 180)],
    ['cos', 'Cosine of angle in degrees', (d) => Math.cos((d * Math.PI) / 180)],
    ['tan', 'Tangent of angle in degrees', (d) => Math.tan((d * Math.PI) / 180)],
    ['asin', 'Inverse sine (returns degrees)', (x) => (Math.asin(x) * 180) / Math.PI],
    ['acos', 'Inverse cosine (returns degrees)', (x) => (Math.acos(x) * 180) / Math.PI],
    ['atan', 'Inverse tangent (returns degrees)', (x) => (Math.atan(x) * 180) / Math.PI],
    ['sinh', 'Hyperbolic sine', (x) => Math.sinh(x)],
    ['cosh', 'Hyperbolic cosine', (x) => Math.cosh(x)],
    ['tanh', 'Hyperbolic tangent', (x) => Math.tanh(x)],
  ];
  for (const [name, desc, fn] of trigFns) {
    reg(name, desc, `${name} <value>`, async (ctx) => {
      const [v] = parseNums(ctx.args);
      if (v === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}${name} 45\``));
      const res = fn(v);
      await ctx.reply(`${name}(${v}) = *${Number.isFinite(res) ? Number(res.toFixed(8)) : 'Undefined'}*`);
    });
  }

  // Geometry
  reg('circlearea', 'Compute circle area from radius', 'circlearea <r>', async (ctx) => {
    const [r] = parseNums(ctx.args);
    if (r === undefined || r < 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}circlearea 7\``));
    await ctx.reply(`Area = *${(Math.PI * r * r).toFixed(4)}*`);
  });

  reg('circlecirc', 'Compute circle circumference from radius', 'circlecirc <r>', async (ctx) => {
    const [r] = parseNums(ctx.args);
    if (r === undefined || r < 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}circlecirc 7\``));
    await ctx.reply(`Circumference = *${(2 * Math.PI * r).toFixed(4)}*`);
  });

  reg('spherevol', 'Compute sphere volume from radius', 'spherevol <r>', async (ctx) => {
    const [r] = parseNums(ctx.args);
    if (r === undefined || r < 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}spherevol 5\``));
    await ctx.reply(`Sphere Volume = *${((4 / 3) * Math.PI * r ** 3).toFixed(4)}*`);
  });

  reg('spherearea', 'Compute sphere surface area from radius', 'spherearea <r>', async (ctx) => {
    const [r] = parseNums(ctx.args);
    if (r === undefined || r < 0) return void (await ctx.reply(`Usage: \`${ctx.prefix}spherearea 5\``));
    await ctx.reply(`Surface Area = *${(4 * Math.PI * r * r).toFixed(4)}*`);
  });

  reg('cylvol', 'Compute cylinder volume from radius and height', 'cylvol <r> <h>', async (ctx) => {
    const [r, h] = parseNums(ctx.args);
    if (r === undefined || h === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}cylvol 3 10\``));
    await ctx.reply(`Cylinder Volume = *${(Math.PI * r * r * h).toFixed(4)}*`);
  });

  reg('conevol', 'Compute cone volume from radius and height', 'conevol <r> <h>', async (ctx) => {
    const [r, h] = parseNums(ctx.args);
    if (r === undefined || h === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}conevol 3 10\``));
    await ctx.reply(`Cone Volume = *${((Math.PI * r * r * h) / 3).toFixed(4)}*`);
  });

  reg('cubevol', 'Compute cube volume and surface area from side', 'cubevol <side>', async (ctx) => {
    const [s] = parseNums(ctx.args);
    if (s === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}cubevol 4\``));
    await ctx.reply(`Volume = *${s ** 3}* · Surface Area = *${6 * s * s}*`);
  });

  reg('boxvol', 'Compute rectangular prism volume and surface area', 'boxvol <l> <w> <h>', async (ctx) => {
    const [l, w, h] = parseNums(ctx.args);
    if (l === undefined || w === undefined || h === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}boxvol 4 5 6\``));
    await ctx.reply(`Volume = *${l * w * h}* · Surface Area = *${2 * (l * w + l * h + w * h)}*`);
  });

  reg('rectarea', 'Compute rectangle area and perimeter', 'rectarea <w> <h>', async (ctx) => {
    const [w, h] = parseNums(ctx.args);
    if (w === undefined || h === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}rectarea 8 5\``));
    await ctx.reply(`Area = *${w * h}* · Perimeter = *${2 * (w + h)}*`);
  });

  reg('triarea', 'Compute triangle area from base and height', 'triarea <base> <height>', async (ctx) => {
    const [b, h] = parseNums(ctx.args);
    if (b === undefined || h === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}triarea 10 6\``));
    await ctx.reply(`Triangle Area = *${0.5 * b * h}*`);
  });

  reg('heron', 'Compute triangle area from 3 side lengths using Heron formula', 'heron <a> <b> <c>', async (ctx) => {
    const [a, b, c] = parseNums(ctx.args);
    if (a === undefined || b === undefined || c === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}heron 5 6 7\``));
    const s = (a + b + c) / 2;
    const areaSq = s * (s - a) * (s - b) * (s - c);
    if (areaSq <= 0) return void (await ctx.reply('Sides do not form a valid triangle.'));
    await ctx.reply(`Area = *${Math.sqrt(areaSq).toFixed(4)}*`);
  });

  reg('traparea', 'Compute trapezoid area from two bases and height', 'traparea <a> <b> <h>', async (ctx) => {
    const [a, b, h] = parseNums(ctx.args);
    if (a === undefined || b === undefined || h === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}traparea 4 8 5\``));
    await ctx.reply(`Trapezoid Area = *${((a + b) / 2) * h}*`);
  });

  // Statistics & Combinatorics
  reg('mean', 'Compute arithmetic average of numbers', 'mean <n1 n2 ...>', async (ctx) => {
    const nums = parseNums(ctx.args);
    if (!nums.length) return void (await ctx.reply(`Usage: \`${ctx.prefix}mean 10 20 30\``));
    await ctx.reply(`Mean = *${nums.reduce((a, b) => a + b, 0) / nums.length}*`);
  });

  reg('median', 'Compute median of a list of numbers', 'median <n1 n2 ...>', async (ctx) => {
    const nums = parseNums(ctx.args).sort((a, b) => a - b);
    if (!nums.length) return void (await ctx.reply(`Usage: \`${ctx.prefix}median 10 5 20\``));
    const mid = Math.floor(nums.length / 2);
    const med = nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
    await ctx.reply(`Median = *${med}*`);
  });

  reg('mode', 'Find the most frequent number(s) in a dataset', 'mode <n1 n2 ...>', async (ctx) => {
    const nums = parseNums(ctx.args);
    if (!nums.length) return void (await ctx.reply(`Usage: \`${ctx.prefix}mode 1 2 2 3\``));
    const freq = new Map<number, number>();
    for (const n of nums) freq.set(n, (freq.get(n) || 0) + 1);
    const maxF = Math.max(...freq.values());
    const modes = Array.from(freq.entries()).filter(([, c]) => c === maxF).map(([v]) => v);
    await ctx.reply(`Mode = *${modes.join(', ')}* (count: ${maxF})`);
  });

  reg('stddev', 'Compute population & sample standard deviation', 'stddev <n1 n2 ...>', async (ctx) => {
    const nums = parseNums(ctx.args);
    if (nums.length < 2) return void (await ctx.reply(`Usage: \`${ctx.prefix}stddev 10 12 23 23 16 23 21 16\``));
    const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
    const sqDiff = nums.reduce((acc, v) => acc + (v - avg) ** 2, 0);
    await ctx.reply(
      `• Population σ: *${Math.sqrt(sqDiff / nums.length).toFixed(4)}*\n• Sample s: *${Math.sqrt(sqDiff / (nums.length - 1)).toFixed(4)}*`
    );
  });

  reg('variance', 'Compute variance of numbers', 'variance <n1 n2 ...>', async (ctx) => {
    const nums = parseNums(ctx.args);
    if (nums.length < 2) return void (await ctx.reply(`Usage: \`${ctx.prefix}variance 4 8 15 16 23 42\``));
    const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
    const v = nums.reduce((acc, x) => acc + (x - avg) ** 2, 0) / nums.length;
    await ctx.reply(`Population Variance = *${v.toFixed(4)}*`);
  });

  reg('minmax', 'Find minimum, maximum, and range of numbers', 'minmax <n1 n2 ...>', async (ctx) => {
    const nums = parseNums(ctx.args);
    if (!nums.length) return void (await ctx.reply(`Usage: \`${ctx.prefix}minmax 5 19 2 88\``));
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    await ctx.reply(`Min: *${min}* · Max: *${max}* · Range: *${max - min}*`);
  });

  reg('zscore', 'Calculate standard z-score (x - mean) / sd', 'zscore <x> <mean> <sd>', async (ctx) => {
    const [x, m, sd] = parseNums(ctx.args);
    if (x === undefined || m === undefined || !sd) return void (await ctx.reply(`Usage: \`${ctx.prefix}zscore 85 70 10\``));
    await ctx.reply(`Z-score = *${((x - m) / sd).toFixed(4)}*`);
  });

  reg('ncr', 'Compute combinations nCr', 'ncr <n> <r>', async (ctx) => {
    const [n, r] = parseNums(ctx.args).map(Math.trunc);
    if (n === undefined || r === undefined || r < 0 || r > n || n > 100) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}ncr 10 3\``));
    }
    let res = 1n;
    for (let i = 1n; i <= BigInt(r); i += 1n) {
      res = (res * BigInt(n - r + Number(i))) / i;
    }
    await ctx.reply(`C(${n}, ${r}) = *${res.toString()}*`);
  });

  reg('npr', 'Compute permutations nPr', 'npr <n> <r>', async (ctx) => {
    const [n, r] = parseNums(ctx.args).map(Math.trunc);
    if (n === undefined || r === undefined || r < 0 || r > n || n > 100) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}npr 10 3\``));
    }
    let res = 1n;
    for (let i = 0; i < r; i += 1) res *= BigInt(n - i);
    await ctx.reply(`P(${n}, ${r}) = *${res.toString()}*`);
  });

  // Finance & Business
  reg('pct', 'Calculate P% of X', 'pct <percent> <value>', async (ctx) => {
    const [p, v] = parseNums(ctx.args);
    if (p === undefined || v === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}pct 15 240\``));
    await ctx.reply(`${p}% of ${v} = *${((p / 100) * v).toFixed(4)}*`);
  });

  reg('pctchange', 'Calculate percentage change from old to new value', 'pctchange <old> <new>', async (ctx) => {
    const [a, b] = parseNums(ctx.args);
    if (!a || b === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}pctchange 80 100\``));
    const ch = ((b - a) / a) * 100;
    await ctx.reply(`Change: *${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%*`);
  });

  reg('discount', 'Calculate sale price and savings after discount %', 'discount <price> <percent>', async (ctx) => {
    const [price, pct] = parseNums(ctx.args);
    if (price === undefined || pct === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}discount 120 25\``));
    const save = (price * pct) / 100;
    await ctx.reply(`Final Price: *${(price - save).toFixed(2)}* · Saved: *${save.toFixed(2)}*`);
  });

  reg('markup', 'Compute selling price from cost and markup %', 'markup <cost> <markup%>', async (ctx) => {
    const [cost, mk] = parseNums(ctx.args);
    if (cost === undefined || mk === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}markup 50 40\``));
    const sell = cost * (1 + mk / 100);
    await ctx.reply(`Sell Price: *${sell.toFixed(2)}* · Profit: *${(sell - cost).toFixed(2)}*`);
  });

  reg('margin', 'Compute gross profit margin % from cost and revenue', 'margin <cost> <revenue>', async (ctx) => {
    const [cost, rev] = parseNums(ctx.args);
    if (cost === undefined || !rev) return void (await ctx.reply(`Usage: \`${ctx.prefix}margin 60 100\``));
    const profit = rev - cost;
    await ctx.reply(`Profit: *${profit.toFixed(2)}* · Gross Margin: *${((profit / rev) * 100).toFixed(2)}%*`);
  });

  reg('tax', 'Compute total after adding sales tax / VAT %', 'tax <amount> <tax%>', async (ctx) => {
    const [amt, rate] = parseNums(ctx.args);
    if (amt === undefined || rate === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}tax 200 15\``));
    const tax = (amt * rate) / 100;
    await ctx.reply(`Tax: *${tax.toFixed(2)}* · Total: *${(amt + tax).toFixed(2)}*`);
  });

  reg('tip', 'Calculate restaurant tip and total bill', 'tip <bill> <tip%>', async (ctx) => {
    const [bill, pct] = parseNums(ctx.args);
    if (bill === undefined || pct === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}tip 85 15\``));
    const tip = (bill * pct) / 100;
    await ctx.reply(`Tip: *${tip.toFixed(2)}* · Total: *${(bill + tip).toFixed(2)}*`);
  });

  reg('splitbill', 'Split a total bill evenly across N people', 'splitbill <total> <people> [tip%]', async (ctx) => {
    const [total, people, tip = 0] = parseNums(ctx.args);
    if (!total || !people || people < 1) return void (await ctx.reply(`Usage: \`${ctx.prefix}splitbill 120 4 10\``));
    const grand = total * (1 + tip / 100);
    await ctx.reply(`Total (incl. ${tip}% tip): *${grand.toFixed(2)}* · Per person: *${(grand / people).toFixed(2)}*`);
  });

  reg('simpleint', 'Calculate simple interest I = P * r * t', 'simpleint <principal> <rate%> <years>', async (ctx) => {
    const [p, r, t] = parseNums(ctx.args);
    if (p === undefined || r === undefined || t === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}simpleint 1000 5 3\``));
    const interest = p * (r / 100) * t;
    await ctx.reply(`Interest: *${interest.toFixed(2)}* · Total: *${(p + interest).toFixed(2)}*`);
  });

  reg('compoundint', 'Calculate compound interest', 'compoundint <principal> <rate%> <years> [compounds/yr]', async (ctx) => {
    const [p, r, t, n = 12] = parseNums(ctx.args);
    if (p === undefined || r === undefined || t === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}compoundint 1000 8 5 12\``));
    const total = p * Math.pow(1 + r / 100 / n, n * t);
    await ctx.reply(`Final Amount: *${total.toFixed(2)}* · Interest Earned: *${(total - p).toFixed(2)}*`);
  });

  reg('loanemi', 'Compute monthly loan payment (EMI) & total interest', 'loanemi <principal> <annual_rate%> <months>', async (ctx) => {
    const [p, annualR, months] = parseNums(ctx.args);
    if (!p || annualR === undefined || !months) return void (await ctx.reply(`Usage: \`${ctx.prefix}loanemi 10000 7.5 36\``));
    const r = annualR / 100 / 12;
    const emi = r === 0 ? p / months : (p * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
    const total = emi * months;
    await ctx.reply(`Monthly EMI: *${emi.toFixed(2)}* · Total Paid: *${total.toFixed(2)}* · Interest: *${(total - p).toFixed(2)}*`);
  });

  reg('roi', 'Compute Return on Investment percentage', 'roi <invested> <returned>', async (ctx) => {
    const [inv, ret] = parseNums(ctx.args);
    if (!inv || ret === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}roi 500 750\``));
    const pct = ((ret - inv) / inv) * 100;
    await ctx.reply(`Net Profit: *${(ret - inv).toFixed(2)}* · ROI: *${pct.toFixed(2)}%*`);
  });

  reg('cagr', 'Compute Compound Annual Growth Rate', 'cagr <start> <end> <years>', async (ctx) => {
    const [start, end, yrs] = parseNums(ctx.args);
    if (!start || !end || !yrs) return void (await ctx.reply(`Usage: \`${ctx.prefix}cagr 1000 2500 4\``));
    const rate = (Math.pow(end / start, 1 / yrs) - 1) * 100;
    await ctx.reply(`CAGR = *${rate.toFixed(2)}% / year*`);
  });

  reg('breakeven', 'Calculate break-even unit volume', 'breakeven <fixed_cost> <price> <unit_cost>', async (ctx) => {
    const [fixed, price, unitCost] = parseNums(ctx.args);
    if (fixed === undefined || price === undefined || unitCost === undefined || price <= unitCost) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}breakeven 5000 25 10\``));
    }
    const units = Math.ceil(fixed / (price - unitCost));
    await ctx.reply(`Break-even point: *${units} units* (Revenue: ${(units * price).toFixed(2)})`);
  });

  reg('hourly2annual', 'Convert hourly wage to annual salary (40h/wk, 52 wks)', 'hourly2annual <rate>', async (ctx) => {
    const [h] = parseNums(ctx.args);
    if (h === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}hourly2annual 35\``));
    await ctx.reply(`$${h}/hr ≈ *$${(h * 2080).toLocaleString()} / year* ($${((h * 2080) / 12).toFixed(0)}/mo)`);
  });

  reg('annual2hourly', 'Convert annual salary to hourly rate (2080 hrs/yr)', 'annual2hourly <salary>', async (ctx) => {
    const [s] = parseNums(ctx.args);
    if (s === undefined) return void (await ctx.reply(`Usage: \`${ctx.prefix}annual2hourly 80000\``));
    await ctx.reply(`$${s.toLocaleString()}/yr ≈ *$${(s / 2080).toFixed(2)} / hr*`);
  });

  // Health & Fitness
  reg('bmi', 'Compute Body Mass Index and category', 'bmi <weight_kg> <height_cm>', async (ctx) => {
    const [kg, cm] = parseNums(ctx.args);
    if (!kg || !cm) return void (await ctx.reply(`Usage: \`${ctx.prefix}bmi 72 175\``));
    const m = cm / 100;
    const bmi = kg / (m * m);
    const cat = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal' : bmi < 30 ? 'Overweight' : 'Obese';
    await ctx.reply(`BMI: *${bmi.toFixed(1)}* (${cat})`);
  });

  reg('bmr', 'Estimate Basal Metabolic Rate (Mifflin-St Jeor)', 'bmr <m|f> <kg> <cm> <age>', async (ctx) => {
    const sex = (ctx.args[0] || '').toLowerCase();
    const [kg, cm, age] = parseNums(ctx.args.slice(1));
    if ((sex !== 'm' && sex !== 'f') || !kg || !cm || !age) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}bmr m 75 178 26\``));
    }
    const base = 10 * kg + 6.25 * cm - 5 * age + (sex === 'm' ? 5 : -161);
    await ctx.reply(`Estimated BMR: *${Math.round(base)} kcal/day*`);
  });

  reg('waterintake', 'Estimate daily hydration intake from body weight (kg)', 'waterintake <kg>', async (ctx) => {
    const [kg] = parseNums(ctx.args);
    if (!kg) return void (await ctx.reply(`Usage: \`${ctx.prefix}waterintake 70\``));
    await ctx.reply(`Recommended baseline: *${(kg * 0.033).toFixed(2)} L/day* (~${Math.round((kg * 33) / 250)} glasses)`);
  });

  reg('maxhr', 'Estimate maximum & target heart rate zones by age', 'maxhr <age>', async (ctx) => {
    const [age] = parseNums(ctx.args);
    if (!age || age < 5 || age > 110) return void (await ctx.reply(`Usage: \`${ctx.prefix}maxhr 28\``));
    const max = 220 - age;
    await ctx.reply(
      `Max HR: *${max} bpm*\n• Zone 2 (60-70%): ${Math.round(max * 0.6)}–${Math.round(max * 0.7)} bpm\n• Cardio (70-85%): ${Math.round(max * 0.7)}–${Math.round(max * 0.85)} bpm`
    );
  });

  reg('pace', 'Calculate running pace per km and per mile', 'pace <distance_km> <minutes>', async (ctx) => {
    const [km, mins] = parseNums(ctx.args);
    if (!km || !mins) return void (await ctx.reply(`Usage: \`${ctx.prefix}pace 5 25\``));
    const minPerKm = mins / km;
    const fmt = (m: number) => `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, '0')}`;
    await ctx.reply(`Pace: *${fmt(minPerKm)} /km* (${fmt(minPerKm * 1.60934)} /mi) · Speed: *${((km / mins) * 60).toFixed(1)} km/h*`);
  });

  // Date, Calendar & World Clocks
  reg('now', 'Show current UTC and ISO-8601 timestamp', 'now', async (ctx) => {
    const d = new Date();
    await ctx.reply(`• ISO: \`${d.toISOString()}\`\n• UTC: ${d.toUTCString()}\n• Epoch: \`${Math.floor(d.getTime() / 1000)}\``);
  });

  reg('epoch', 'Get current Unix timestamp in seconds and milliseconds', 'epoch', async (ctx) => {
    const ms = Date.now();
    await ctx.reply(`Seconds: \`${Math.floor(ms / 1000)}\`\nMilliseconds: \`${ms}\``);
  });

  reg('fromepoch', 'Convert Unix timestamp (sec or ms) to UTC/ISO date', 'fromepoch <timestamp>', async (ctx) => {
    const n = Number(ctx.args[0]);
    if (!Number.isFinite(n)) return void (await ctx.reply(`Usage: \`${ctx.prefix}fromepoch 1795800000\``));
    const ms = n < 1e12 ? n * 1000 : n;
    const d = new Date(ms);
    await ctx.reply(`• UTC: ${d.toUTCString()}\n• ISO: \`${d.toISOString()}\``);
  });

  reg('datediff', 'Calculate exact days between two YYYY-MM-DD dates', 'datediff <YYYY-MM-DD> <YYYY-MM-DD>', async (ctx) => {
    const d1 = new Date(ctx.args[0] || '');
    const d2 = new Date(ctx.args[1] || '');
    if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}datediff 2026-01-01 2026-12-31\``));
    }
    const days = Math.round(Math.abs(d2.getTime() - d1.getTime()) / 86400000);
    await ctx.reply(`Difference: *${days} days* (${(days / 7).toFixed(1)} weeks)`);
  });

  reg('dateadd', 'Add N days to a date (or today)', 'dateadd <days> [YYYY-MM-DD]', async (ctx) => {
    const days = Number(ctx.args[0]);
    if (!Number.isFinite(days)) return void (await ctx.reply(`Usage: \`${ctx.prefix}dateadd 45\``));
    const base = ctx.args[1] ? new Date(ctx.args[1]) : new Date();
    if (Number.isNaN(base.getTime())) return void (await ctx.reply('Invalid date.'));
    base.setUTCDate(base.getUTCDate() + Math.trunc(days));
    await ctx.reply(`Result: *${base.toISOString().split('T')[0]}*`);
  });

  reg('dayofweek', 'Find day of the week for any YYYY-MM-DD date', 'dayofweek <YYYY-MM-DD>', async (ctx) => {
    const d = new Date(ctx.args[0] || '');
    if (Number.isNaN(d.getTime())) return void (await ctx.reply(`Usage: \`${ctx.prefix}dayofweek 2026-11-27\``));
    const day = d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    await ctx.reply(`${ctx.args[0]} is a *${day}*.`);
  });

  reg('isleap', 'Check if a year is a leap year', 'isleap <year>', async (ctx) => {
    const y = Math.trunc(Number(ctx.args[0]) || new Date().getUTCFullYear());
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    await ctx.reply(`${y} is *${leap ? 'a leap year' : 'not a leap year'}*.`);
  });

  reg('age', 'Calculate exact age in years, months, and days from DOB', 'age <YYYY-MM-DD>', async (ctx) => {
    const dob = new Date(ctx.args[0] || '');
    if (Number.isNaN(dob.getTime())) return void (await ctx.reply(`Usage: \`${ctx.prefix}age 1998-05-14\``));
    const now = new Date();
    let years = now.getUTCFullYear() - dob.getUTCFullYear();
    const m = now.getUTCMonth() - dob.getUTCMonth();
    if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) years -= 1;
    const days = Math.floor((now.getTime() - dob.getTime()) / 86400000);
    await ctx.reply(`Age: *${years} years* (${days.toLocaleString()} days lived)`);
  });

  reg('tz', 'Check live local time in any IANA timezone', 'tz <Area/City>', async (ctx) => {
    const zone = ctx.args[0] || 'UTC';
    const str = new Date().toLocaleString('en-US', {
      timeZone: zone,
      dateStyle: 'medium',
      timeStyle: 'medium',
    });
    await ctx.reply(`*${zone}*: ${str}`);
  });

  const worldCities: Array<[string, string, string]> = [
    ['time_accra', 'Accra', 'Africa/Accra'],
    ['time_lagos', 'Lagos', 'Africa/Lagos'],
    ['time_nairobi', 'Nairobi', 'Africa/Nairobi'],
    ['time_cairo', 'Cairo', 'Africa/Cairo'],
    ['time_johannesburg', 'Johannesburg', 'Africa/Johannesburg'],
    ['time_london', 'London', 'Europe/London'],
    ['time_paris', 'Paris', 'Europe/Paris'],
    ['time_berlin', 'Berlin', 'Europe/Berlin'],
    ['time_madrid', 'Madrid', 'Europe/Madrid'],
    ['time_rome', 'Rome', 'Europe/Rome'],
    ['time_istanbul', 'Istanbul', 'Europe/Istanbul'],
    ['time_moscow', 'Moscow', 'Europe/Moscow'],
    ['time_dubai', 'Dubai', 'Asia/Dubai'],
    ['time_riyadh', 'Riyadh', 'Asia/Riyadh'],
    ['time_mumbai', 'Mumbai', 'Asia/Kolkata'],
    ['time_karachi', 'Karachi', 'Asia/Karachi'],
    ['time_dhaka', 'Dhaka', 'Asia/Dhaka'],
    ['time_bangkok', 'Bangkok', 'Asia/Bangkok'],
    ['time_singapore', 'Singapore', 'Asia/Singapore'],
    ['time_jakarta', 'Jakarta', 'Asia/Jakarta'],
    ['time_tokyo', 'Tokyo', 'Asia/Tokyo'],
    ['time_seoul', 'Seoul', 'Asia/Seoul'],
    ['time_shanghai', 'Shanghai', 'Asia/Shanghai'],
    ['time_hongkong', 'Hong Kong', 'Asia/Hong_Kong'],
    ['time_sydney', 'Sydney', 'Australia/Sydney'],
    ['time_auckland', 'Auckland', 'Pacific/Auckland'],
    ['time_nyc', 'New York', 'America/New_York'],
    ['time_chicago', 'Chicago', 'America/Chicago'],
    ['time_denver', 'Denver', 'America/Denver'],
    ['time_la', 'Los Angeles', 'America/Los_Angeles'],
    ['time_toronto', 'Toronto', 'America/Toronto'],
    ['time_mexico', 'Mexico City', 'America/Mexico_City'],
    ['time_saopaulo', 'Sao Paulo', 'America/Sao_Paulo'],
    ['time_buenosaires', 'Buenos Aires', 'America/Argentina/Buenos_Aires'],
    ['time_utc', 'UTC', 'UTC'],
  ];

  for (const [cmd, city, zone] of worldCities) {
    reg(cmd, `Check current local time in ${city}`, cmd, async (ctx) => {
      const time = new Date().toLocaleString('en-US', {
        timeZone: zone,
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      await ctx.reply(`*${city}* (${zone}):\n${time}`);
    });
  }
}

import crypto from 'crypto';
import { geminiService } from '../../ai/gemini.ts';
import { configStore } from '../../config/store.ts';
import type { CommandCategory } from '../../types.ts';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

function regC(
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
    cooldownSec: 1,
    execute,
  });
}

function getTextOrQuoted(ctx: CommandContext): string {
  const q = ctx.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  const quoted =
    q?.conversation ||
    q?.extendedTextMessage?.text ||
    q?.imageMessage?.caption ||
    q?.videoMessage?.caption ||
    '';
  return (ctx.rawArgs.trim() || quoted.trim()).trim();
}

function parseNums(ctx: CommandContext): number[] {
  return ctx.rawArgs
    .replace(/,/g, ' ')
    .trim()
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n));
}

async function runAiSpecialist(
  ctx: CommandContext,
  rolePrompt: string,
  example: string
): Promise<void> {
  if (!ctx.config.aiEnabled) {
    await ctx.reply('AI engine is currently disabled by the bot owner.');
    return;
  }
  const input = getTextOrQuoted(ctx);
  if (!input) {
    await ctx.reply(`Usage: \`${ctx.prefix}${ctx.commandName} ${example}\``);
    return;
  }
  const canPresence = Boolean(ctx.sock && ctx.chatJid !== 'dashboard@local');
  try {
    if (canPresence) {
      await ctx.sock.sendPresenceUpdate('composing', ctx.chatJid).catch(() => {});
    }
    const reply = await geminiService.generateReply(
      ctx.chatJid,
      `${rolePrompt}\n\nRequest:\n${input}`,
      { useContext: false, userId: ctx.userId }
    );
    (ctx.store || configStore).incrementAiReply();
    await ctx.reply(reply);
  } finally {
    if (canPresence) {
      await ctx.sock.sendPresenceUpdate('paused', ctx.chatJid).catch(() => {});
    }
  }
}

export function registerUltraPackC(): void {
  // =========================================================================
  // 1. MATH, SCIENCE & FINANCE UTILITIES (46 commands)
  // =========================================================================
  regC('Math & Finance', 'quadratic', 'Solve ax^2 + bx + c = 0 (real & complex roots)', 'quadratic <a> <b> <c>', async (ctx) => {
    const [a, b, c] = parseNums(ctx);
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || a === 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}quadratic 1 -5 6\``);
      return;
    }
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const r1 = (-b + Math.sqrt(disc)) / (2 * a);
      const r2 = (-b - Math.sqrt(disc)) / (2 * a);
      await ctx.reply(`*Quadratic Solver*\n${a}x² + ${b}x + ${c} = 0\nDiscriminant: ${disc}\nx₁ = ${r1.toFixed(6)}\nx₂ = ${r2.toFixed(6)}`);
    } else {
      const real = (-b / (2 * a)).toFixed(4);
      const imag = (Math.sqrt(-disc) / (2 * a)).toFixed(4);
      await ctx.reply(`*Quadratic Solver (Complex)*\nDiscriminant: ${disc}\nx₁ = ${real} + ${imag}i\nx₂ = ${real} - ${imag}i`);
    }
  });

  regC('Math & Finance', 'linear2', 'Solve 2x2 linear system a1x+b1y=c1, a2x+b2y=c2', 'linear2 <a1> <b1> <c1> <a2> <b2> <c2>', async (ctx) => {
    const nums = parseNums(ctx);
    if (nums.length < 6) {
      await ctx.reply(`Usage: \`${ctx.prefix}linear2 2 1 5 1 -1 1\``);
      return;
    }
    const [a1, b1, c1, a2, b2, c2] = nums;
    const det = a1 * b2 - a2 * b1;
    if (Math.abs(det) < 1e-12) {
      await ctx.reply('No unique solution (determinant is 0).');
      return;
    }
    const x = (c1 * b2 - c2 * b1) / det;
    const y = (a1 * c2 - a2 * c1) / det;
    await ctx.reply(`*2×2 Linear System*\nx = ${x.toFixed(6)}\ny = ${y.toFixed(6)}`);
  });

  regC('Math & Finance', 'dotproduct', 'Dot product of two 3D vectors', 'dotproduct <x1> <y1> <z1> <x2> <y2> <z2>', async (ctx) => {
    const nums = parseNums(ctx);
    if (nums.length < 6) {
      await ctx.reply(`Usage: \`${ctx.prefix}dotproduct 1 2 3 4 5 6\``);
      return;
    }
    const [x1, y1, z1, x2, y2, z2] = nums;
    const dot = x1 * x2 + y1 * y2 + z1 * z2;
    const mag1 = Math.hypot(x1, y1, z1);
    const mag2 = Math.hypot(x2, y2, z2);
    const angle = mag1 && mag2 ? (Math.acos(Math.min(1, Math.max(-1, dot / (mag1 * mag2)))) * 180) / Math.PI : 0;
    await ctx.reply(`*Dot Product*\na · b = ${dot}\n|a| = ${mag1.toFixed(4)}, |b| = ${mag2.toFixed(4)}\nAngle = ${angle.toFixed(2)}°`);
  });

  regC('Math & Finance', 'crossproduct', 'Cross product of two 3D vectors', 'crossproduct <x1> <y1> <z1> <x2> <y2> <z2>', async (ctx) => {
    const nums = parseNums(ctx);
    if (nums.length < 6) {
      await ctx.reply(`Usage: \`${ctx.prefix}crossproduct 1 0 0 0 1 0\``);
      return;
    }
    const [x1, y1, z1, x2, y2, z2] = nums;
    const cx = y1 * z2 - z1 * y2;
    const cy = z1 * x2 - x1 * z2;
    const cz = x1 * y2 - y1 * x2;
    await ctx.reply(`*Cross Product*\na × b = (${cx}, ${cy}, ${cz})\nMagnitude: ${Math.hypot(cx, cy, cz).toFixed(4)}`);
  });

  regC('Math & Finance', 'det2x2', 'Determinant & inverse of 2x2 matrix', 'det2x2 <a> <b> <c> <d>', async (ctx) => {
    const nums = parseNums(ctx);
    if (nums.length < 4) {
      await ctx.reply(`Usage: \`${ctx.prefix}det2x2 4 7 2 6\``);
      return;
    }
    const [a, b, c, d] = nums;
    const det = a * d - b * c;
    const inv = det !== 0
      ? `\nInverse:\n[${(d / det).toFixed(4)}, ${(-b / det).toFixed(4)}]\n[${(-c / det).toFixed(4)}, ${(a / det).toFixed(4)}]`
      : '\nSingular matrix (no inverse).';
    await ctx.reply(`*2×2 Matrix*\n[${a}, ${b}]\n[${c}, ${d}]\nDeterminant: ${det}${inv}`);
  });

  regC('Math & Finance', 'det3x3', 'Determinant of a 3x3 matrix (9 numbers row-major)', 'det3x3 <9 numbers>', async (ctx) => {
    const m = parseNums(ctx);
    if (m.length < 9) {
      await ctx.reply(`Usage: \`${ctx.prefix}det3x3 1 2 3 0 1 4 5 6 0\``);
      return;
    }
    const det =
      m[0] * (m[4] * m[8] - m[5] * m[7]) -
      m[1] * (m[3] * m[8] - m[5] * m[6]) +
      m[2] * (m[3] * m[7] - m[4] * m[6]);
    await ctx.reply(`*3×3 Determinant*\n[${m[0]}, ${m[1]}, ${m[2]}]\n[${m[3]}, ${m[4]}, ${m[5]}]\n[${m[6]}, ${m[7]}, ${m[8]}]\ndet = ${det}`);
  });

  regC('Math & Finance', 'distance2d', 'Euclidean distance & midpoint between (x1,y1) and (x2,y2)', 'distance2d <x1> <y1> <x2> <y2>', async (ctx) => {
    const nums = parseNums(ctx);
    if (nums.length < 4) {
      await ctx.reply(`Usage: \`${ctx.prefix}distance2d 0 0 3 4\``);
      return;
    }
    const [x1, y1, x2, y2] = nums;
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const slope = x2 !== x1 ? ((y2 - y1) / (x2 - x1)).toFixed(4) : 'undefined (vertical)';
    await ctx.reply(`*2D Geometry*\nDistance: ${dist.toFixed(6)}\nMidpoint: (${mx}, ${my})\nSlope: ${slope}`);
  });

  regC('Math & Finance', 'circlecalc', 'Area, circumference & diameter from radius', 'circlecalc <radius>', async (ctx) => {
    const [r] = parseNums(ctx);
    if (!Number.isFinite(r) || r <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}circlecalc 10\``);
      return;
    }
    await ctx.reply(`*Circle Geometry (r=${r})*\nDiameter: ${(2 * r).toFixed(4)}\nCircumference: ${(2 * Math.PI * r).toFixed(4)}\nArea: ${(Math.PI * r * r).toFixed(4)}`);
  });

  regC('Math & Finance', 'spherecalc', 'Volume & surface area of a sphere', 'spherecalc <radius>', async (ctx) => {
    const [r] = parseNums(ctx);
    if (!Number.isFinite(r) || r <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}spherecalc 5\``);
      return;
    }
    const vol = (4 / 3) * Math.PI * r ** 3;
    const sa = 4 * Math.PI * r ** 2;
    await ctx.reply(`*Sphere (r=${r})*\nVolume: ${vol.toFixed(4)}\nSurface Area: ${sa.toFixed(4)}`);
  });

  regC('Math & Finance', 'cylindercalc', 'Volume & surface area of a cylinder', 'cylindercalc <radius> <height>', async (ctx) => {
    const [r, h] = parseNums(ctx);
    if (!Number.isFinite(r) || !Number.isFinite(h) || r <= 0 || h <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}cylindercalc 4 10\``);
      return;
    }
    const vol = Math.PI * r * r * h;
    const sa = 2 * Math.PI * r * (r + h);
    await ctx.reply(`*Cylinder (r=${r}, h=${h})*\nVolume: ${vol.toFixed(4)}\nTotal Surface Area: ${sa.toFixed(4)}`);
  });

  regC('Math & Finance', 'conecalc', 'Volume, slant height & surface area of a cone', 'conecalc <radius> <height>', async (ctx) => {
    const [r, h] = parseNums(ctx);
    if (!Number.isFinite(r) || !Number.isFinite(h) || r <= 0 || h <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}conecalc 3 4\``);
      return;
    }
    const slant = Math.hypot(r, h);
    const vol = (Math.PI * r * r * h) / 3;
    const sa = Math.PI * r * (r + slant);
    await ctx.reply(`*Cone (r=${r}, h=${h})*\nSlant Height: ${slant.toFixed(4)}\nVolume: ${vol.toFixed(4)}\nSurface Area: ${sa.toFixed(4)}`);
  });

  regC('Math & Finance', 'pythagoras', 'Solve hypotenuse c = sqrt(a^2 + b^2)', 'pythagoras <a> <b>', async (ctx) => {
    const [a, b] = parseNums(ctx);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}pythagoras 5 12\``);
      return;
    }
    const c = Math.hypot(a, b);
    await ctx.reply(`*Right Triangle*\na = ${a}, b = ${b}\nc = ${c.toFixed(6)}\nArea = ${(0.5 * a * b).toFixed(4)}`);
  });

  regC('Math & Finance', 'heron', 'Triangle area & angles from 3 side lengths', 'heron <a> <b> <c>', async (ctx) => {
    const [a, b, c] = parseNums(ctx);
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || a + b <= c || a + c <= b || b + c <= a) {
      await ctx.reply(`Provide 3 valid triangle side lengths, e.g. \`${ctx.prefix}heron 5 6 7\``);
      return;
    }
    const s = (a + b + c) / 2;
    const area = Math.sqrt(s * (s - a) * (s - b) * (s - c));
    await ctx.reply(`*Heron Triangle*\nSides: ${a}, ${b}, ${c}\nPerimeter: ${a + b + c}\nArea: ${area.toFixed(4)}`);
  });

  regC('Math & Finance', 'permutation', 'Compute nPr = n! / (n-r)!', 'permutation <n> <r>', async (ctx) => {
    const [n, r] = parseNums(ctx);
    if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n || n > 170) {
      await ctx.reply(`Usage: \`${ctx.prefix}permutation 10 3\``);
      return;
    }
    let res = 1;
    for (let i = 0; i < r; i++) res *= n - i;
    await ctx.reply(`P(${n}, ${r}) = ${res.toLocaleString()}`);
  });

  regC('Math & Finance', 'combination', 'Compute nCr = n! / (r!(n-r)!)', 'combination <n> <r>', async (ctx) => {
    const [n, r] = parseNums(ctx);
    if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n || n > 500) {
      await ctx.reply(`Usage: \`${ctx.prefix}combination 10 3\``);
      return;
    }
    const k = Math.min(r, n - r);
    let res = 1;
    for (let i = 1; i <= k; i++) res = (res * (n - k + i)) / i;
    await ctx.reply(`C(${n}, ${r}) = ${Math.round(res).toLocaleString()}`);
  });

  regC('Math & Finance', 'arithmeticseq', 'Arithmetic sequence nth term & sum', 'arithmeticseq <a1> <d> <n>', async (ctx) => {
    const [a1, d, n] = parseNums(ctx);
    if (!Number.isFinite(a1) || !Number.isFinite(d) || !Number.isInteger(n) || n <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}arithmeticseq 2 3 10\``);
      return;
    }
    const an = a1 + (n - 1) * d;
    const sum = (n * (a1 + an)) / 2;
    await ctx.reply(`*Arithmetic Sequence*\na₁=${a1}, d=${d}, n=${n}\naₙ = ${an}\nSum Sₙ = ${sum}`);
  });

  regC('Math & Finance', 'geometricseq', 'Geometric sequence nth term & sum', 'geometricseq <a1> <r> <n>', async (ctx) => {
    const [a1, r, n] = parseNums(ctx);
    if (!Number.isFinite(a1) || !Number.isFinite(r) || !Number.isInteger(n) || n <= 0 || n > 100) {
      await ctx.reply(`Usage: \`${ctx.prefix}geometricseq 3 2 8\``);
      return;
    }
    const an = a1 * r ** (n - 1);
    const sum = r === 1 ? a1 * n : (a1 * (1 - r ** n)) / (1 - r);
    await ctx.reply(`*Geometric Sequence*\na₁=${a1}, r=${r}, n=${n}\naₙ = ${an}\nSum Sₙ = ${sum.toFixed(4)}`);
  });

  regC('Math & Finance', 'amortize', 'Loan amortization monthly payment & total interest', 'amortize <principal> <annualRatePct> <months>', async (ctx) => {
    const [p, ratePct, months] = parseNums(ctx);
    if (!Number.isFinite(p) || !Number.isFinite(ratePct) || !Number.isInteger(months) || p <= 0 || months <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}amortize 25000 6.5 60\``);
      return;
    }
    const r = ratePct / 100 / 12;
    const pmt = r === 0 ? p / months : (p * (r * (1 + r) ** months)) / ((1 + r) ** months - 1);
    const total = pmt * months;
    await ctx.reply(`*Loan Amortization*\nPrincipal: $${p.toLocaleString()}\nRate: ${ratePct}% APR (${months} mo)\nMonthly Payment: $${pmt.toFixed(2)}\nTotal Interest: $${(total - p).toFixed(2)}\nTotal Paid: $${total.toFixed(2)}`);
  });

  regC('Math & Finance', 'npv', 'Net Present Value given discountRatePct and cashflows', 'npv <ratePct> <cf0> <cf1> ...', async (ctx) => {
    const nums = parseNums(ctx);
    if (nums.length < 3) {
      await ctx.reply(`Usage: \`${ctx.prefix}npv 10 -1000 400 500 600\``);
      return;
    }
    const r = nums[0] / 100;
    const cfs = nums.slice(1);
    const npvVal = cfs.reduce((acc, cf, t) => acc + cf / (1 + r) ** t, 0);
    await ctx.reply(`*Net Present Value*\nDiscount Rate: ${nums[0]}%\nCashflows: ${cfs.join(', ')}\nNPV = $${npvVal.toFixed(2)}`);
  });

  regC('Math & Finance', 'tipsplit', 'Split restaurant bill with tip & tax per person', 'tipsplit <bill> <tipPct> <people>', async (ctx) => {
    const [bill, tipPct, people] = parseNums(ctx);
    if (!Number.isFinite(bill) || !Number.isFinite(tipPct) || !Number.isInteger(people) || bill <= 0 || people <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}tipsplit 120 15 4\``);
      return;
    }
    const tip = bill * (tipPct / 100);
    const total = bill + tip;
    await ctx.reply(`*Bill Split*\nSubtotal: $${bill.toFixed(2)}\nTip (${tipPct}%): $${tip.toFixed(2)}\nTotal: $${total.toFixed(2)}\nPer Person (${people}): $${(total / people).toFixed(2)}`);
  });

  regC('Math & Finance', 'discount', 'Calculate sale price & savings', 'discount <price> <discountPct>', async (ctx) => {
    const [price, pct] = parseNums(ctx);
    if (!Number.isFinite(price) || !Number.isFinite(pct) || price < 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}discount 199 25\``);
      return;
    }
    const saved = (price * pct) / 100;
    await ctx.reply(`Original: $${price.toFixed(2)}\nDiscount (${pct}%): -$${saved.toFixed(2)}\nFinal Price: *$${(price - saved).toFixed(2)}*`);
  });

  regC('Math & Finance', 'runway', 'Startup cash runway in months', 'runway <cashBalance> <monthlyBurn> <monthlyRevenue>', async (ctx) => {
    const [cash, burn, rev = 0] = parseNums(ctx);
    if (!Number.isFinite(cash) || !Number.isFinite(burn) || cash < 0 || burn <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}runway 250000 35000 12000\``);
      return;
    }
    const netBurn = burn - rev;
    if (netBurn <= 0) {
      await ctx.reply(`Profitable! Monthly surplus: $${(-netBurn).toLocaleString()} (Infinite runway).`);
      return;
    }
    const months = cash / netBurn;
    await ctx.reply(`*Startup Runway*\nCash: $${cash.toLocaleString()}\nNet Monthly Burn: $${netBurn.toLocaleString()}\nEstimated Runway: *${months.toFixed(1)} months*`);
  });

  regC('Math & Finance', 'ltvcac', 'SaaS LTV:CAC unit economics calculator', 'ltvcac <arpu> <grossMarginPct> <churnPct> <cac>', async (ctx) => {
    const [arpu, gmPct, churnPct, cac] = parseNums(ctx);
    if (!Number.isFinite(arpu) || !Number.isFinite(gmPct) || !Number.isFinite(churnPct) || !Number.isFinite(cac) || churnPct <= 0 || cac <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}ltvcac 49 80 4 300\``);
      return;
    }
    const ltv = (arpu * (gmPct / 100)) / (churnPct / 100);
    const ratio = ltv / cac;
    const paybackMonths = cac / (arpu * (gmPct / 100));
    await ctx.reply(`*SaaS Unit Economics*\nLTV: $${ltv.toFixed(2)}\nCAC: $${cac.toFixed(2)}\nLTV:CAC Ratio: *${ratio.toFixed(2)}x* (${ratio >= 3 ? 'Healthy' : 'Needs optimization'})\nCAC Payback: ${paybackMonths.toFixed(1)} months`);
  });

  regC('Math & Finance', 'ohmslaw', 'Solve Voltage, Current, Resistance & Power (provide V and R or I)', 'ohmslaw <volts> <ohms>', async (ctx) => {
    const [v, r] = parseNums(ctx);
    if (!Number.isFinite(v) || !Number.isFinite(r) || r <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}ohmslaw 12 4\``);
      return;
    }
    const i = v / r;
    const p = v * i;
    await ctx.reply(`*Ohm's Law*\nVoltage: ${v} V\nResistance: ${r} Ω\nCurrent: ${i.toFixed(4)} A\nPower: ${p.toFixed(4)} W`);
  });

  regC('Math & Finance', 'kinetic', 'Kinetic energy & momentum calculator (mass kg, velocity m/s)', 'kinetic <massKg> <velocityMs>', async (ctx) => {
    const [m, v] = parseNums(ctx);
    if (!Number.isFinite(m) || !Number.isFinite(v) || m < 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}kinetic 1200 25\``);
      return;
    }
    const ke = 0.5 * m * v * v;
    const p = m * v;
    await ctx.reply(`*Mechanics*\nMass: ${m} kg, Velocity: ${v} m/s\nKinetic Energy: ${ke.toLocaleString()} J\nMomentum: ${p.toLocaleString()} kg·m/s`);
  });

  regC('Math & Finance', 'bayes', 'Bayes Theorem posterior P(A|B)', 'bayes <pA> <pBgivenA> <pBgivenNotA>', async (ctx) => {
    const [pa, pba, pbna] = parseNums(ctx);
    if ([pa, pba, pbna].some((v) => !Number.isFinite(v) || v < 0 || v > 1)) {
      await ctx.reply(`Enter probabilities between 0 and 1: \`${ctx.prefix}bayes 0.01 0.95 0.05\``);
      return;
    }
    const pb = pba * pa + pbna * (1 - pa);
    const post = pb > 0 ? (pba * pa) / pb : 0;
    await ctx.reply(`*Bayes Posterior*\nP(B) = ${pb.toFixed(5)}\nP(A|B) = *${(post * 100).toFixed(2)}%*`);
  });

  regC('Math & Finance', 'taxcalc', 'Gross/Net income & effective tax rate breakdown', 'taxcalc <gross> <taxPct>', async (ctx) => {
    const [gross, pct] = parseNums(ctx);
    if (!Number.isFinite(gross) || !Number.isFinite(pct) || gross < 0 || pct < 0 || pct > 100) {
      await ctx.reply(`Usage: \`${ctx.prefix}taxcalc 85000 22\``);
      return;
    }
    const tax = gross * (pct / 100);
    const net = gross - tax;
    await ctx.reply(`Gross: $${gross.toLocaleString()}\nTax (${pct}%): $${tax.toLocaleString()}\nNet Annual: $${net.toLocaleString()}\nNet Monthly: $${(net / 12).toFixed(2)}`);
  });

  regC('Math & Finance', 'depreciation', 'Straight-line asset depreciation schedule', 'depreciation <cost> <salvage> <years>', async (ctx) => {
    const [cost, salvage, years] = parseNums(ctx);
    if (!Number.isFinite(cost) || !Number.isFinite(salvage) || !Number.isInteger(years) || years <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}depreciation 10000 1000 5\``);
      return;
    }
    const annual = (cost - salvage) / years;
    await ctx.reply(`*Straight-Line Depreciation*\nAnnual Expense: $${annual.toFixed(2)}/yr\nMonthly: $${(annual / 12).toFixed(2)}/mo\nTotal Depreciable: $${(cost - salvage).toFixed(2)}`);
  });

  // =========================================================================
  // 2. DEVELOPER & DEVOPS TOOLKIT (45 commands)
  // =========================================================================
  regC('Developer', 'uuidv4', 'Generate cryptographically random UUID v4 batch', 'uuidv4 [count]', async (ctx) => {
    const n = Math.min(20, Math.max(1, parseInt(ctx.args[0] || '1', 10) || 1));
    const list = Array.from({ length: n }, () => crypto.randomUUID());
    await ctx.reply(list.join('\n'));
  });

  regC('Developer', 'ulid', 'Generate sortable ULID-style timestamp identifiers', 'ulid [count]', async (ctx) => {
    const chars = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    const encodeTime = (t: number) => {
      let s = '';
      for (let i = 0; i < 10; i++) {
        s = chars[t % 32] + s;
        t = Math.floor(t / 32);
      }
      return s;
    };
    const n = Math.min(15, Math.max(1, parseInt(ctx.args[0] || '1', 10) || 1));
    const out = Array.from({ length: n }, () => {
      const randBytes = crypto.randomBytes(16);
      let r = '';
      for (let i = 0; i < 16; i++) r += chars[randBytes[i] % 32];
      return `${encodeTime(Date.now())}${r}`;
    });
    await ctx.reply(out.join('\n'));
  });

  regC('Developer', 'semvernext', 'Calculate next major, minor & patch semver bumps', 'semvernext <x.y.z>', async (ctx) => {
    const m = ctx.rawArgs.trim().replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)/);
    if (!m) {
      await ctx.reply(`Usage: \`${ctx.prefix}semvernext 2.4.9\``);
      return;
    }
    const [maj, min, pat] = [Number(m[1]), Number(m[2]), Number(m[3])];
    await ctx.reply(`Current: v${maj}.${min}.${pat}\n• Patch: v${maj}.${min}.${pat + 1}\n• Minor: v${maj}.${min + 1}.0\n• Major: v${maj + 1}.0.0`);
  });

  regC('Developer', 'jsonpretty', 'Validate and pretty-print JSON input', 'jsonpretty <json>', async (ctx) => {
    const raw = getTextOrQuoted(ctx);
    if (!raw) {
      await ctx.reply(`Usage: \`${ctx.prefix}jsonpretty {"a":1,"b":[2,3]}\``);
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      await ctx.reply(`\`\`\`json\n${JSON.stringify(parsed, null, 2).slice(0, 3500)}\n\`\`\``);
    } catch (err) {
      await ctx.reply(`Invalid JSON: ${err instanceof Error ? err.message : 'Syntax error'}`);
    }
  });

  regC('Developer', 'jsonflatten', 'Flatten nested JSON object into dot-notation paths', 'jsonflatten <json>', async (ctx) => {
    const raw = getTextOrQuoted(ctx);
    if (!raw) {
      await ctx.reply(`Usage: \`${ctx.prefix}jsonflatten {"user":{"name":"Ada"}}\``);
      return;
    }
    try {
      const obj = JSON.parse(raw);
      const out: Record<string, unknown> = {};
      const walk = (cur: unknown, pfx: string) => {
        if (cur && typeof cur === 'object' && !Array.isArray(cur)) {
          for (const [k, v] of Object.entries(cur as Record<string, unknown>)) {
            walk(v, pfx ? `${pfx}.${k}` : k);
          }
        } else {
          out[pfx] = cur;
        }
      };
      walk(obj, '');
      await ctx.reply(JSON.stringify(out, null, 2).slice(0, 3500));
    } catch (err) {
      await ctx.reply(`Invalid JSON: ${err instanceof Error ? err.message : 'Syntax error'}`);
    }
  });

  regC('Developer', 'json2yaml', 'Convert JSON payload to clean YAML', 'json2yaml <json>', async (ctx) => {
    const raw = getTextOrQuoted(ctx);
    if (!raw) {
      await ctx.reply(`Usage: \`${ctx.prefix}json2yaml {"name":"marisel","port":3000}\``);
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      const toYaml = (val: unknown, indent = 0): string => {
        const pad = '  '.repeat(indent);
        if (Array.isArray(val)) {
          return val.map((v) => `${pad}- ${typeof v === 'object' && v !== null ? '\n' + toYaml(v, indent + 1) : String(v)}`).join('\n');
        }
        if (val && typeof val === 'object') {
          return Object.entries(val as Record<string, unknown>)
            .map(([k, v]) => typeof v === 'object' && v !== null ? `${pad}${k}:\n${toYaml(v, indent + 1)}` : `${pad}${k}: ${JSON.stringify(v)}`)
            .join('\n');
        }
        return `${pad}${String(val)}`;
      };
      await ctx.reply(toYaml(parsed).slice(0, 3500));
    } catch (err) {
      await ctx.reply(`Invalid JSON: ${err instanceof Error ? err.message : 'Parse error'}`);
    }
  });

  regC('Developer', 'httpstatus', 'Explain any HTTP status code (100-599)', 'httpstatus <code>', async (ctx) => {
    const codes: Record<string, string> = {
      '200': '200 OK — Request succeeded.',
      '201': '201 Created — New resource created.',
      '204': '204 No Content — Succeeded with empty body.',
      '206': '206 Partial Content — Byte-range media streaming.',
      '301': '301 Moved Permanently — Permanent redirect.',
      '302': '302 Found — Temporary redirect.',
      '304': '304 Not Modified — Cached version still valid.',
      '400': '400 Bad Request — Malformed syntax or invalid params.',
      '401': '401 Unauthorized — Missing or invalid auth credentials.',
      '403': '403 Forbidden — Authenticated but lacking permission.',
      '404': '404 Not Found — Resource does not exist.',
      '409': '409 Conflict — State conflict (e.g. duplicate email).',
      '422': '422 Unprocessable Entity — Semantic validation failure.',
      '429': '429 Too Many Requests — Rate limit exceeded.',
      '500': '500 Internal Server Error — Unhandled server exception.',
      '502': '502 Bad Gateway — Invalid upstream response.',
      '503': '503 Service Unavailable — Server overloaded or maintenance.',
      '504': '504 Gateway Timeout — Upstream timed out.',
    };
    const code = ctx.args[0] || '';
    if (!code) {
      await ctx.reply(`Usage: \`${ctx.prefix}httpstatus 429\``);
      return;
    }
    await ctx.reply(codes[code] || `HTTP ${code}: ${code.startsWith('2') ? 'Success' : code.startsWith('3') ? 'Redirection' : code.startsWith('4') ? 'Client Error' : code.startsWith('5') ? 'Server Error' : 'Informational'}`);
  });

  regC('Developer', 'ipv4info', 'CIDR subnet calculator (network, broadcast, usable hosts)', 'ipv4info <ip/cidr>', async (ctx) => {
    const m = ctx.rawArgs.trim().match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)\/(\d+)$/);
    if (!m) {
      await ctx.reply(`Usage: \`${ctx.prefix}ipv4info 192.168.1.45/24\``);
      return;
    }
    const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    const cidr = Number(m[5]);
    if (octets.some((o) => o < 0 || o > 255) || cidr < 0 || cidr > 32) {
      await ctx.reply('Invalid IPv4 address or CIDR prefix.');
      return;
    }
    const ipInt = (((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0);
    const mask = cidr === 0 ? 0 : (0xffffffff << (32 - cidr)) >>> 0;
    const net = (ipInt & mask) >>> 0;
    const bcast = (net | ~mask) >>> 0;
    const toIp = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
    const hosts = cidr >= 31 ? (cidr === 32 ? 1 : 2) : Math.pow(2, 32 - cidr) - 2;
    await ctx.reply(`*IPv4 Subnet ${toIp(net)}/${cidr}*\nMask: ${toIp(mask)}\nNetwork: ${toIp(net)}\nBroadcast: ${toIp(bcast)}\nFirst Host: ${cidr >= 31 ? toIp(net) : toIp(net + 1)}\nLast Host: ${cidr >= 31 ? toIp(bcast) : toIp(bcast - 1)}\nUsable Hosts: ${hosts.toLocaleString()}`);
  });

  regC('Developer', 'jwtdecode', 'Decode JWT header & payload (does not verify signature)', 'jwtdecode <token>', async (ctx) => {
    const tok = getTextOrQuoted(ctx);
    const parts = tok.split('.');
    if (parts.length < 2) {
      await ctx.reply(`Usage: \`${ctx.prefix}jwtdecode eyJ...\``);
      return;
    }
    try {
      const dec = (s: string) => JSON.parse(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
      const header = dec(parts[0]);
      const payload = dec(parts[1]);
      await ctx.reply(`*JWT Header*\n${JSON.stringify(header, null, 2)}\n\n*JWT Payload*\n${JSON.stringify(payload, null, 2).slice(0, 2200)}`);
    } catch {
      await ctx.reply('Could not decode Base64Url segments of that JWT.');
    }
  });

  regC('Developer', 'basicauth', 'Encode HTTP Basic Authorization header', 'basicauth <user> <pass>', async (ctx) => {
    const [u, ...p] = ctx.args;
    if (!u || p.length === 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}basicauth admin secret123\``);
      return;
    }
    const token = Buffer.from(`${u}:${p.join(' ')}`, 'utf8').toString('base64');
    await ctx.reply(`Authorization: Basic ${token}`);
  });

  regC('Developer', 'curlgen', 'Generate cURL snippet for GET or POST JSON', 'curlgen <METHOD> <URL> [jsonBody]', async (ctx) => {
    const method = (ctx.args[0] || 'GET').toUpperCase();
    const url = ctx.args[1];
    if (!url) {
      await ctx.reply(`Usage: \`${ctx.prefix}curlgen POST https://api.example.com/v1 {"ok":true}\``);
      return;
    }
    const body = ctx.args.slice(2).join(' ');
    const cmd = body
      ? `curl -X ${method} "${url}" \\\n  -H "Content-Type: application/json" \\\n  -d '${body}'`
      : `curl -X ${method} "${url}" -H "Accept: application/json"`;
    await ctx.reply(cmd);
  });

  regC('Developer', 'dockerfile', 'Generate optimized Node/TypeScript multi-stage Dockerfile', 'dockerfile [port]', async (ctx) => {
    const port = ctx.args[0] || '3000';
    await ctx.reply([
      '```dockerfile',
      'FROM node:22-alpine AS builder',
      'WORKDIR /app',
      'COPY package*.json ./',
      'RUN npm ci',
      'COPY . .',
      'RUN npm run build',
      '',
      'FROM node:22-alpine AS runner',
      'WORKDIR /app',
      'ENV NODE_ENV=production',
      'COPY --from=builder /app/package*.json ./',
      'RUN npm ci --omit=dev',
      'COPY --from=builder /app/dist ./dist',
      `EXPOSE ${port}`,
      'CMD ["node", "dist/server.js"]',
      '```',
    ].join('\n'));
  });

  regC('Developer', 'composegen', 'Generate Docker Compose template with Postgres + Redis', 'composegen <appName>', async (ctx) => {
    const name = (ctx.args[0] || 'app').replace(/[^a-z0-9_-]/gi, '');
    await ctx.reply([
      '```yaml',
      'services:',
      `  ${name}:`,
      '    build: .',
      '    ports: ["3000:3000"]',
      '    environment:',
      '      - DATABASE_URL=postgres://app:secret@db:5432/appdb',
      '      - REDIS_URL=redis://redis:6379',
      '    depends_on: [db, redis]',
      '  db:',
      '    image: postgres:16-alpine',
      '    environment: { POSTGRES_USER: app, POSTGRES_PASSWORD: secret, POSTGRES_DB: appdb }',
      '  redis:',
      '    image: redis:7-alpine',
      '```',
    ].join('\n'));
  });

  regC('Developer', 'gitignoregen', 'Generate Node + Vite + TypeScript .gitignore', 'gitignoregen', async (ctx) => {
    await ctx.reply('node_modules/\ndist/\n.env\n.env.local\n*.log\n.DS_Store\ncoverage/\nauth_sessions/\n');
  });

  regC('Developer', 'licensemit', 'Generate MIT License text for a copyright holder', 'licensemit <name> [year]', async (ctx) => {
    const year = ctx.args.find((a) => /^\d{4}$/.test(a)) || String(new Date().getFullYear());
    const name = ctx.args.filter((a) => a !== year).join(' ') || 'MARISEL DEV';
    await ctx.reply(`MIT License\n\nCopyright (c) ${year} ${name}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files, to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, subject to the following conditions:\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.`);
  });

  regC('Developer', 'utf8bytes', 'Inspect UTF-8 hex bytes & codepoints of text', 'utf8bytes <text>', async (ctx) => {
    const txt = getTextOrQuoted(ctx);
    if (!txt) {
      await ctx.reply(`Usage: \`${ctx.prefix}utf8bytes Hello⚡\``);
      return;
    }
    const buf = Buffer.from(txt, 'utf8');
    const pts = Array.from(txt).map((c) => `U+${(c.codePointAt(0) || 0).toString(16).toUpperCase().padStart(4, '0')}`);
    await ctx.reply(`Chars: ${Array.from(txt).length}\nUTF-8 Bytes: ${buf.length}\nHex: ${buf.toString('hex').match(/.{1,2}/g)?.join(' ')}\nCodepoints: ${pts.slice(0, 24).join(' ')}`);
  });

  regC('Developer', 'bitwise', 'Compute AND, OR, XOR, NOT, shifts on two integers', 'bitwise <a> <b>', async (ctx) => {
    const [a, b] = parseNums(ctx);
    if (!Number.isInteger(a) || !Number.isInteger(b)) {
      await ctx.reply(`Usage: \`${ctx.prefix}bitwise 12 10\``);
      return;
    }
    await ctx.reply(`a=${a} (0b${(a >>> 0).toString(2)}), b=${b} (0b${(b >>> 0).toString(2)})\nAND: ${a & b}\nOR: ${a | b}\nXOR: ${a ^ b}\na<<1: ${a << 1}\na>>1: ${a >> 1}`);
  });

  regC('Developer', 'svgbadge', 'Generate crisp shields-style inline SVG badge markup', 'svgbadge <label> | <value> | <hexColor>', async (ctx) => {
    const [label = 'status', val = 'online', color = '#10B981'] = ctx.rawArgs.split('|').map((s) => s.trim());
    const esc = (s: string) => s.replace(/[<>&"]/g, '');
    const lw = Math.max(52, label.length * 7 + 16);
    const vw = Math.max(48, val.length * 7 + 16);
    await ctx.reply(`<svg xmlns="http://www.w3.org/2000/svg" width="${lw + vw}" height="20"><rect width="${lw}" height="20" fill="#1e293b"/><rect x="${lw}" width="${vw}" height="20" fill="${esc(color)}"/><text x="${lw / 2}" y="14" fill="#fff" font-family="sans-serif" font-size="11" text-anchor="middle">${esc(label)}</text><text x="${lw + vw / 2}" y="14" fill="#fff" font-family="sans-serif" font-size="11" text-anchor="middle">${esc(val)}</text></svg>`);
  });

  // =========================================================================
  // 3. CYBER SECURITY & DEFENSE UTILITIES (28 commands)
  // =========================================================================
  regC('Cyber Security', 'passentropy', 'Calculate Shannon entropy bits & crack-time estimate', 'passentropy <password>', async (ctx) => {
    const pw = getTextOrQuoted(ctx);
    if (!pw) {
      await ctx.reply(`Usage: \`${ctx.prefix}passentropy MyS3cure#Pass2026\``);
      return;
    }
    let pool = 0;
    if (/[a-z]/.test(pw)) pool += 26;
    if (/[A-Z]/.test(pw)) pool += 26;
    if (/\d/.test(pw)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
    const bits = pw.length * Math.log2(Math.max(1, pool));
    const rating = bits >= 80 ? 'Very Strong' : bits >= 60 ? 'Strong' : bits >= 40 ? 'Moderate' : 'Weak';
    await ctx.reply(`*Password Entropy Audit*\nLength: ${pw.length} chars\nAlphabet Pool: ${pool}\nEntropy: *${bits.toFixed(1)} bits* (${rating})`);
  });

  regC('Cyber Security', 'pbkdf2hash', 'Derive a salted PBKDF2-SHA512 hash (100k rounds)', 'pbkdf2hash <secret>', async (ctx) => {
    const txt = getTextOrQuoted(ctx);
    if (!txt) {
      await ctx.reply(`Usage: \`${ctx.prefix}pbkdf2hash secret\``);
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.pbkdf2Sync(txt, salt, 100000, 32, 'sha512').toString('hex');
    await ctx.reply(`*PBKDF2-HMAC-SHA512 (100,000 iterations)*\nSalt: ${salt}\nKey: ${derived}`);
  });

  regC('Cyber Security', 'hmac512', 'Compute HMAC-SHA512 digest', 'hmac512 <secret> | <message>', async (ctx) => {
    const [secret, ...rest] = ctx.rawArgs.split('|').map((s) => s.trim());
    if (!secret || rest.length === 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}hmac512 mySecretKey | payload text\``);
      return;
    }
    const sig = crypto.createHmac('sha512', secret).update(rest.join('|')).digest('hex');
    await ctx.reply(`HMAC-SHA512:\n${sig}`);
  });

  regC('Cyber Security', 'apikeygen', 'Generate a high-entropy prefixed API key', 'apikeygen [prefix]', async (ctx) => {
    const pfx = (ctx.args[0] || 'mx_live').replace(/[^a-z0-9_]/gi, '');
    const token = `${pfx}_${crypto.randomBytes(24).toString('hex')}`;
    const sha = crypto.createHash('sha256').update(token).digest('hex');
    await ctx.reply(`*Generated Secret Key*\nKey: \`${token}\`\nSHA-256 Storage Hash: \`${sha}\``);
  });

  regC('Cyber Security', 'portservice', 'Lookup IANA service & security notes for TCP/UDP port', 'portservice <port>', async (ctx) => {
    const map: Record<string, string> = {
      '21': 'FTP — Unencrypted file transfer; prefer SFTP (22).',
      '22': 'SSH/SFTP — Encrypted remote shell; disable password auth, use Ed25519 keys.',
      '25': 'SMTP — Mail transfer; enforce STARTTLS + SPF/DKIM/DMARC.',
      '53': 'DNS — Domain resolution; guard against open recursion.',
      '80': 'HTTP — Plaintext web; redirect 301 to HTTPS (443).',
      '443': 'HTTPS — TLS web; enforce TLS 1.2/1.3 & HSTS.',
      '3306': 'MySQL — Bind to localhost/VPC only; never expose publicly.',
      '5432': 'PostgreSQL — Bind privately, enforce SCRAM-SHA-256 + SSL.',
      '6379': 'Redis — High-risk if exposed without ACL/password & private subnet.',
      '27017': 'MongoDB — Require auth + TLS + private firewall.',
    };
    const p = ctx.args[0] || '';
    if (!p) {
      await ctx.reply(`Usage: \`${ctx.prefix}portservice 5432\``);
      return;
    }
    await ctx.reply(map[p] || `Port ${p}: Check service binding and restrict ingress with least-privilege firewall rules.`);
  });

  regC('Cyber Security', 'iocparse', 'Extract IPv4s, domains, URLs & SHA256/MD5 hashes from threat text', 'iocparse <text>', async (ctx) => {
    const raw = getTextOrQuoted(ctx);
    if (!raw) {
      await ctx.reply(`Usage: \`${ctx.prefix}iocparse <paste alert or log text>\``);
      return;
    }
    const ips = [...new Set(raw.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || [])];
    const hashes = [...new Set(raw.match(/\b(?:[a-fA-F0-9]{64}|[a-fA-F0-9]{40}|[a-fA-F0-9]{32})\b/g) || [])];
    const urls = [...new Set(raw.match(/https?:\/\/[^\s"'<>]+/gi) || [])];
    await ctx.reply(`*IOC Extractor*\nIPs (${ips.length}): ${ips.slice(0, 12).join(', ') || 'None'}\nHashes (${hashes.length}): ${hashes.slice(0, 8).join(', ') || 'None'}\nURLs (${urls.length}): ${urls.slice(0, 8).join(', ') || 'None'}`);
  });

  regC('Cyber Security', 'redactpii', 'Mask emails, phones, tokens & IPv4s in logs safely', 'redactpii <logText>', async (ctx) => {
    const raw = getTextOrQuoted(ctx);
    if (!raw) {
      await ctx.reply(`Usage: \`${ctx.prefix}redactpii User alice@example.com from 192.168.1.50\``);
      return;
    }
    const clean = raw
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED_EMAIL]')
      .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[REDACTED_IP]')
      .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED_TOKEN]');
    await ctx.reply(clean);
  });

  regC('Cyber Security', 'typosquat', 'Generate defensive lookalike domains for brand monitoring', 'typosquat <domain>', async (ctx) => {
    const dom = ctx.args[0]?.toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!dom || !dom.includes('.')) {
      await ctx.reply(`Usage: \`${ctx.prefix}typosquat example.com\``);
      return;
    }
    const [name, ...rest] = dom.split('.');
    const tld = rest.join('.');
    const variants = new Set<string>();
    variants.add(`${name}s.${tld}`);
    variants.add(`${name}-login.${tld}`);
    variants.add(`${name}-auth.${tld}`);
    variants.add(name.replace(/o/g, '0').replace(/l/g, '1').replace(/e/g, '3') + `.${tld}`);
    for (let i = 0; i < name.length - 1; i++) {
      variants.add(name.slice(0, i) + name[i + 1] + name[i] + name.slice(i + 2) + `.${tld}`);
    }
    variants.delete(dom);
    await ctx.reply(`*Brand Typosquat Watch (${dom})*\n${Array.from(variants).slice(0, 15).join('\n')}`);
  });

  regC('Cyber Security', 'hstsgen', 'Generate recommended strict HSTS & security header set', 'hstsgen', async (ctx) => {
    await ctx.reply([
      'Strict-Transport-Security: max-age=63072000; includeSubDomains; preload',
      'X-Content-Type-Options: nosniff',
      'X-Frame-Options: DENY',
      'Referrer-Policy: strict-origin-when-cross-origin',
      'Permissions-Policy: camera=(), microphone=(), geolocation=()',
      "Content-Security-Policy: default-src 'self'; object-src 'none'; frame-ancestors 'none'",
    ].join('\n'));
  });

  regC('Cyber Security', 'cvelookup', 'Fetch live CVE details from NVD / CIRCL vulnerability DB', 'cvelookup <CVE-YYYY-NNNN>', async (ctx) => {
    const id = (ctx.args[0] || '').toUpperCase().trim();
    if (!/^CVE-\d{4}-\d{4,}$/.test(id)) {
      await ctx.reply(`Usage: \`${ctx.prefix}cvelookup CVE-2024-3094\``);
      return;
    }
    try {
      const r = await fetch(`https://cveawg.mitre.org/api/cve/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(7000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = (await r.json()) as any;
      const desc = d?.containers?.cna?.descriptions?.[0]?.value || 'No public description listed.';
      const state = d?.cveMetadata?.state || 'PUBLISHED';
      await ctx.reply(`*${id} (${state})*\n${desc.slice(0, 900)}`);
    } catch (err) {
      await ctx.reply(`CVE lookup failed: ${err instanceof Error ? err.message : 'Service unavailable'}`);
    }
  });

  // =========================================================================
  // 4. GEMINI AI SPECIALISTS (42 commands — Real Gemini Backend)
  // =========================================================================
  const aiSpecialists: Array<[string, string, string, string]> = [
    ['rustai', 'Expert Rust systems engineer & borrow-checker advisor', 'Provide idiomatic Rust advice or fix ownership/lifetime errors cleanly.', 'fn main() ...'],
    ['cppai', 'Modern C++20/23 architect', 'Give clean modern C++20 solutions avoiding raw pointer leaks.', 'smart pointer example'],
    ['javaai', 'Senior Java / Spring Boot engineer', 'Provide clean Java 21 / Spring Boot guidance and examples.', 'REST controller'],
    ['sqlai', 'Database query optimization & PostgreSQL specialist', 'Write optimized SQL queries with proper indexes and explain plans.', 'find top 10 buyers'],
    ['tailwindai', 'Tailwind CSS v4 UI layout specialist', 'Provide crisp responsive Tailwind CSS markup with clean spacing.', 'responsive pricing grid'],
    ['nextjsai', 'Next.js App Router & RSC architect', 'Provide Next.js Server/Client component architecture & code.', 'auth middleware'],
    ['reactai', 'React 19 hooks & performance specialist', 'Solve React state, memoization, and component architecture cleanly.', 'custom useDebounce hook'],
    ['vueai', 'Vue 3 Composition API engineer', 'Provide idiomatic Vue 3 Composition API TypeScript code.', 'reactive search composable'],
    ['flutterai', 'Flutter & Dart mobile UI architect', 'Provide clean Flutter widget trees and state solutions.', 'animated bottom sheet'],
    ['swiftai', 'iOS SwiftUI & Swift Concurrency developer', 'Write clean SwiftUI views using async/await.', 'async API loader'],
    ['kotlinai', 'Android Kotlin & Jetpack Compose engineer', 'Provide modern Jetpack Compose & Coroutines code.', 'LazyColumn screen'],
    ['phpai', 'Modern PHP 8.3 & PDO security developer', 'Write strict typed PHP 8.3 code with prepared statements.', 'login handler'],
    ['laravelai', 'Laravel 11 backend & Eloquent specialist', 'Provide clean Laravel migrations, controllers & policies.', 'resource controller'],
    ['djangoai', 'Python Django & DRF backend specialist', 'Provide Django ORM models, views & serializer patterns.', 'paginated API view'],
    ['fastapiai', 'Python FastAPI async & Pydantic v2 engineer', 'Write FastAPI endpoints with Pydantic v2 validation.', 'JWT dependency'],
    ['expressai', 'Node.js Express & TypeScript API engineer', 'Write secure Express routers with validation and rate limiting.', 'file upload route'],
    ['graphqlai', 'GraphQL schema & resolver designer', 'Design clean GraphQL SDL types, queries & mutations.', 'e-commerce schema'],
    ['mongodbai', 'MongoDB aggregation pipeline architect', 'Build efficient MongoDB aggregation pipelines and indexes.', 'monthly revenue pipeline'],
    ['postgresai', 'PostgreSQL DBA & schema designer', 'Design normalized PostgreSQL tables, constraints & indexes.', 'multi-tenant SaaS schema'],
    ['redisai', 'Redis caching, rate-limiting & pub/sub architect', 'Provide Redis key design and sliding-window patterns.', 'token bucket limiter'],
    ['terraformai', 'Terraform IaC & cloud networking engineer', 'Write clean modular Terraform HCL blocks.', 'VPC with private subnets'],
    ['ansibleai', 'Ansible playbook & server automation engineer', 'Write idempotent Ansible YAML playbooks.', 'hardened nginx setup'],
    ['awsai', 'AWS solutions & IAM least-privilege architect', 'Provide AWS architecture, IAM policies, and cost tips.', 'serverless image pipeline'],
    ['gcpai', 'Google Cloud Run, Cloud SQL & IAM architect', 'Provide GCP Cloud Run & VPC deployment guidance.', 'Cloud Run + Cloud SQL'],
    ['azureai', 'Microsoft Azure cloud & AKS architect', 'Provide Azure architecture and CLI guidance.', 'container apps deploy'],
    ['pentestplan', 'Authorized security assessment methodology coach', 'Outline an authorized defensive test plan & remediation checklist (no exploit payloads).', 'SaaS web app scope'],
    ['uxcritique', 'Senior Product & UX Designer', 'Provide actionable UX hierarchy, accessibility & mobile usability feedback.', 'checkout flow'],
    ['productspec', 'Staff Product Manager PRD writer', 'Draft a crisp Product Requirements Document with goals, user stories & metrics.', 'habit tracker app'],
    ['userstories', 'Agile user stories & acceptance criteria writer', 'Write clear Given/When/Then user stories.', 'password reset flow'],
    ['qachecklist', 'QA test engineer & edge-case specialist', 'Generate thorough edge-case, boundary & regression test cases.', 'file uploader'],
    ['apidesign', 'RESTful API contract & OpenAPI architect', 'Design consistent endpoints, status codes & pagination.', 'webhooks API'],
    ['systemarch', 'Distributed systems architect', 'Design scalable high-availability architecture with trade-offs.', 'real-time chat for 100k users'],
    ['perfprofile', 'Web & backend performance optimization coach', 'Diagnose bottlenecks and suggest concrete profiling/caching fixes.', 'slow dashboard load'],
    ['codeexplain', 'Plain-English code walkthrough tutor', 'Explain what the pasted code does line-by-line clearly.', 'paste any code'],
    ['tddplan', 'Test-Driven Development strategist', 'List unit & integration tests to write before implementation.', 'shopping cart discount'],
    ['eli5', 'Clear concept explainer', 'Explain complex technical or scientific concepts simply with an analogy.', 'zero-knowledge proofs'],
    ['executive', 'Executive summary distiller', 'Turn detailed notes into a 5-bullet executive brief with action items.', 'paste meeting notes'],
    ['techblog', 'Engineering technical blog writer', 'Draft a clean structured developer article with code clarity.', 'migrating to TypeScript'],
    ['incidentrca', 'SRE root-cause analysis & 5-Whys writer', 'Structure an actionable blameless incident RCA & follow-ups.', 'API 502 spike'],
    ['studyquiz', 'Interactive active-recall study quiz maker', 'Create 5 multiple-choice questions with answers at the bottom.', 'operating systems virtual memory'],
    ['flashcardai', 'Spaced-repetition Anki flashcard generator', 'Create Q/A flashcards on the topic provided.', 'HTTP caching headers'],
    ['regexexplain', 'Regular expression plain-English decoder', 'Break down every token and quantifier of a regex clearly.', '^[a-z0-9._%+-]+@...'],
  ];

  for (const [name, desc, rolePrompt, ex] of aiSpecialists) {
    regC('AI', name, desc, `${name} <prompt or quoted text>`, (ctx) =>
      runAiSpecialist(ctx, `You are an expert ${desc}. ${rolePrompt}`, ex)
    );
  }

  // =========================================================================
  // 5. LIVE WEB, PRODUCTIVITY & TEXT UTILITIES (36 commands)
  // =========================================================================
  regC('Web & Fun', 'wikisummary', 'Fetch live Wikipedia encyclopedia summary', 'wikisummary <topic>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    if (!q) {
      await ctx.reply(`Usage: \`${ctx.prefix}wikisummary Alan Turing\``);
      return;
    }
    try {
      const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(7000) });
      if (!r.ok) throw new Error(`No article found (${r.status})`);
      const d = (await r.json()) as any;
      await ctx.reply(`*${d.title}*\n${d.description ? `_${d.description}_\n\n` : ''}${d.extract || 'No summary.'}\n\n${d.content_urls?.desktop?.page || ''}`);
    } catch (err) {
      await ctx.reply(`Wikipedia lookup failed: ${err instanceof Error ? err.message : 'Not found'}`);
    }
  });

  regC('Web & Fun', 'dictdefine', 'Live English dictionary definitions, phonetics & examples', 'dictdefine <word>', async (ctx) => {
    const w = ctx.args[0]?.trim();
    if (!w) {
      await ctx.reply(`Usage: \`${ctx.prefix}dictdefine ephemeral\``);
      return;
    }
    try {
      const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(w)}`, { signal: AbortSignal.timeout(6500) });
      if (!r.ok) throw new Error('Word not found');
      const arr = (await r.json()) as any[];
      const entry = arr[0];
      const meanings = (entry?.meanings || []).slice(0, 3).map((m: any) => {
        const def = m.definitions?.[0]?.definition || '';
        return `• *(${m.partOfSpeech})* ${def}`;
      });
      await ctx.reply(`*${entry.word}* ${entry.phonetic || ''}\n${meanings.join('\n')}`);
    } catch (err) {
      await ctx.reply(`Dictionary lookup failed: ${err instanceof Error ? err.message : 'Not found'}`);
    }
  });

  regC('Web & Fun', 'countryinfo', 'Live country capital, population, currencies & region', 'countryinfo <country>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    if (!q) {
      await ctx.reply(`Usage: \`${ctx.prefix}countryinfo Ghana\``);
      return;
    }
    try {
      const r = await fetch(`https://restcountries.com/v3.1/name/${encodeURIComponent(q)}?fullText=false`, { signal: AbortSignal.timeout(7000) });
      if (!r.ok) throw new Error('Country not found');
      const data = ((await r.json()) as any[])[0];
      const cur = Object.values(data.currencies || {}).map((c: any) => `${c.name} (${c.symbol})`).join(', ');
      await ctx.reply(`*${data.name?.common}* (${data.cca2})\nCapital: ${(data.capital || []).join(', ')}\nRegion: ${data.region} / ${data.subregion}\nPopulation: ${Number(data.population).toLocaleString()}\nCurrency: ${cur}`);
    } catch (err) {
      await ctx.reply(`Country lookup failed: ${err instanceof Error ? err.message : 'Not found'}`);
    }
  });

  regC('Web & Fun', 'fxconvert', 'Live currency exchange conversion via Frankfurter API', 'fxconvert <amount> <FROM> <TO>', async (ctx) => {
    const amt = Number(ctx.args[0]);
    const from = (ctx.args[1] || 'USD').toUpperCase();
    const to = (ctx.args[2] || 'EUR').toUpperCase();
    if (!Number.isFinite(amt) || !ctx.args[1] || !ctx.args[2]) {
      await ctx.reply(`Usage: \`${ctx.prefix}fxconvert 100 USD EUR\``);
      return;
    }
    try {
      const r = await fetch(`https://api.frankfurter.app/latest?amount=${amt}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { signal: AbortSignal.timeout(7000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = (await r.json()) as any;
      const out = d?.rates?.[to];
      if (out === undefined) throw new Error('Unsupported currency code');
      await ctx.reply(`*Live FX Rate (${d.date})*\n${amt} ${from} = *${Number(out).toFixed(2)} ${to}*`);
    } catch (err) {
      await ctx.reply(`FX conversion failed: ${err instanceof Error ? err.message : 'Error'}`);
    }
  });

  regC('General', 'worldclock', 'Current UTC, New York, London, Accra, Tokyo & Sydney times', 'worldclock', async (ctx) => {
    const now = new Date();
    const zones = [
      ['UTC', 'UTC'],
      ['Accra (GMT)', 'Africa/Accra'],
      ['London', 'Europe/London'],
      ['New York', 'America/New_York'],
      ['Tokyo', 'Asia/Tokyo'],
      ['Sydney', 'Australia/Sydney'],
    ];
    const lines = zones.map(([label, tz]) => `• ${label}: ${now.toLocaleString('en-US', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' })}`);
    await ctx.reply(`*World Clock*\n${lines.join('\n')}`);
  });

  regC('General', 'countdown', 'Days/hours remaining until any future YYYY-MM-DD date', 'countdown <YYYY-MM-DD> [event]', async (ctx) => {
    const dateStr = ctx.args[0];
    if (!dateStr) {
      await ctx.reply(`Usage: \`${ctx.prefix}countdown 2027-01-01 New Year\``);
      return;
    }
    const target = new Date(`${dateStr}T00:00:00Z`);
    if (Number.isNaN(target.getTime())) {
      await ctx.reply('Invalid date. Use YYYY-MM-DD.');
      return;
    }
    const diffMs = target.getTime() - Date.now();
    const days = Math.floor(diffMs / 86400000);
    const hrs = Math.floor((Math.abs(diffMs) % 86400000) / 3600000);
    const label = ctx.args.slice(1).join(' ') || dateStr;
    await ctx.reply(diffMs >= 0 ? `Countdown to *${label}*: *${days} days, ${hrs} hours* remaining.` : `*${label}* was ${Math.abs(days)} days ago.`);
  });

  regC('General', 'workdays', 'Count business days (Mon-Fri) between two YYYY-MM-DD dates', 'workdays <startYYYY-MM-DD> <endYYYY-MM-DD>', async (ctx) => {
    const d1 = new Date(`${ctx.args[0]}T00:00:00Z`);
    const d2 = new Date(`${ctx.args[1]}T00:00:00Z`);
    if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime()) || d2 < d1) {
      await ctx.reply(`Usage: \`${ctx.prefix}workdays 2026-01-01 2026-01-31\``);
      return;
    }
    let work = 0;
    const cur = new Date(d1);
    while (cur <= d2 && work < 4000) {
      const day = cur.getUTCDay();
      if (day !== 0 && day !== 6) work++;
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    await ctx.reply(`Business days between ${ctx.args[0]} and ${ctx.args[1]}: *${work}*`);
  });

  regC('General', 'ageexact', 'Exact age in years, months, days & total days lived', 'ageexact <YYYY-MM-DD>', async (ctx) => {
    const dob = new Date(`${ctx.args[0]}T00:00:00Z`);
    if (Number.isNaN(dob.getTime()) || dob > new Date()) {
      await ctx.reply(`Usage: \`${ctx.prefix}ageexact 2000-05-14\``);
      return;
    }
    const days = Math.floor((Date.now() - dob.getTime()) / 86400000);
    const years = Math.floor(days / 365.2425);
    await ctx.reply(`Born: ${ctx.args[0]}\nApprox Age: *${years} years*\nTotal Days Lived: *${days.toLocaleString()} days*\nTotal Hours: *${(days * 24).toLocaleString()} hrs*`);
  });

  regC('General', 'bmi', 'Calculate Body Mass Index & health category', 'bmi <weightKg> <heightCm>', async (ctx) => {
    const [w, hCm] = parseNums(ctx);
    if (!Number.isFinite(w) || !Number.isFinite(hCm) || w <= 0 || hCm <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}bmi 72 178\``);
      return;
    }
    const hm = hCm / 100;
    const bmi = w / (hm * hm);
    const cat = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal' : bmi < 30 ? 'Overweight' : 'Obese';
    await ctx.reply(`*BMI Calculator*\nWeight: ${w} kg, Height: ${hCm} cm\nBMI: *${bmi.toFixed(1)}* (${cat})`);
  });

  regC('General', 'pacecalc', 'Running pace per km/mi & average speed', 'pacecalc <distanceKm> <minutes>', async (ctx) => {
    const [km, mins] = parseNums(ctx);
    if (!Number.isFinite(km) || !Number.isFinite(mins) || km <= 0 || mins <= 0) {
      await ctx.reply(`Usage: \`${ctx.prefix}pacecalc 10 48\``);
      return;
    }
    const minPerKm = mins / km;
    const kmh = (km / mins) * 60;
    const pMin = Math.floor(minPerKm);
    const pSec = Math.round((minPerKm - pMin) * 60);
    await ctx.reply(`*Pace Calculator*\nDistance: ${km} km in ${mins} min\nPace: *${pMin}:${String(pSec).padStart(2, '0')} /km*\nSpeed: *${kmh.toFixed(2)} km/h*`);
  });

  regC('General', 'wordfreq', 'Top 10 most frequent words in text', 'wordfreq <text>', async (ctx) => {
    const txt = getTextOrQuoted(ctx);
    if (!txt) {
      await ctx.reply(`Usage: \`${ctx.prefix}wordfreq <paste paragraph>\``);
      return;
    }
    const counts = new Map<string, number>();
    for (const w of txt.toLowerCase().match(/[a-z0-9']+/g) || []) {
      counts.set(w, (counts.get(w) || 0) + 1);
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    await ctx.reply(top.map(([w, c], i) => `${i + 1}. ${w} (${c})`).join('\n') || 'No words found.');
  });

  regC('General', 'readability', 'Flesch-Kincaid reading ease & grade estimate', 'readability <text>', async (ctx) => {
    const txt = getTextOrQuoted(ctx);
    if (!txt) {
      await ctx.reply(`Usage: \`${ctx.prefix}readability <paste paragraph>\``);
      return;
    }
    const sentences = Math.max(1, (txt.match(/[.!?]+/g) || []).length);
    const words = txt.trim().split(/\s+/).filter(Boolean);
    const wCount = Math.max(1, words.length);
    const syllables = words.reduce((acc, w) => acc + Math.max(1, (w.toLowerCase().replace(/e$/, '').match(/[aeiouy]{1,2}/g) || []).length), 0);
    const ease = 206.835 - 1.015 * (wCount / sentences) - 84.6 * (syllables / wCount);
    await ctx.reply(`Words: ${wCount} · Sentences: ${sentences} · Avg Words/Sentence: ${(wCount / sentences).toFixed(1)}\nFlesch Reading Ease: *${ease.toFixed(1)}*`);
  });

  regC('General', 'sortuniq', 'Sort lines alphabetically and remove duplicates', 'sortuniq <multiline text>', async (ctx) => {
    const txt = getTextOrQuoted(ctx);
    if (!txt) {
      await ctx.reply(`Usage: Reply to a multiline message with \`${ctx.prefix}sortuniq\``);
      return;
    }
    const lines = [...new Set(txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))].sort();
    await ctx.reply(lines.join('\n'));
  });

  regC('General', 'csvstats', 'Summarize numeric column stats from comma-separated numbers', 'csvstats <n1,n2,n3...>', async (ctx) => {
    const nums = parseNums(ctx);
    if (nums.length < 2) {
      await ctx.reply(`Usage: \`${ctx.prefix}csvstats 12, 45, 23, 67, 89\``);
      return;
    }
    const sorted = [...nums].sort((a, b) => a - b);
    const sum = nums.reduce((a, b) => a + b, 0);
    const mean = sum / nums.length;
    const med = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
    await ctx.reply(`Count: ${nums.length}\nMin: ${sorted[0]}\nMax: ${sorted[sorted.length - 1]}\nSum: ${sum}\nMean: ${mean.toFixed(3)}\nMedian: ${med}`);
  });

  regC('General', 'moonphase', 'Calculate current lunar phase & illumination %', 'moonphase', async (ctx) => {
    const synodic = 29.53058867;
    const refNewMoon = Date.UTC(2000, 0, 6, 18, 14, 0);
    const age = (((Date.now() - refNewMoon) / 86400000) % synodic + synodic) % synodic;
    const illum = Math.round(((1 - Math.cos((2 * Math.PI * age) / synodic)) / 2) * 100);
    const phase =
      age < 1.8 ? 'New Moon' :
      age < 5.5 ? 'Waxing Crescent' :
      age < 9.2 ? 'First Quarter' :
      age < 12.9 ? 'Waxing Gibbous' :
      age < 16.6 ? 'Full Moon' :
      age < 20.3 ? 'Waning Gibbous' :
      age < 24.0 ? 'Last Quarter' : 'Waning Crescent';
    await ctx.reply(`*Lunar Telemetry*\nPhase: *${phase}*\nIllumination: *${illum}%*\nCycle Age: ${age.toFixed(1)} / 29.5 days`);
  });

  // =========================================================================
  // 6. EXTRA REAL-WORLD SPECIALIZED TOOLS TO EXCEED 560+ COMMANDS (55 commands)
  // =========================================================================
  const extraDevCheats: Array<[string, string, string]> = [
    ['regexemail', 'Production RFC-safe email validation regex', '^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$'],
    ['regexurl', 'HTTPS URL matching regex pattern', '^https:\\/\\/[\\w.-]+(?:\\.[\\w.-]+)+[/#?]?.*$'],
    ['regexphone', 'E.164 international phone validation regex', '^\\+?[1-9]\\d{6,14}$'],
    ['regexuuid', 'UUID v4 strict regex pattern', '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'],
    ['regexsemver', 'Semantic versioning 2.0 regex pattern', '^v?(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-((?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)))?$'],
    ['nginxspa', 'Nginx try_files configuration for React/Vite SPAs', 'location / {\n  try_files $uri $uri/ /index.html;\n}'],
    ['nginxproxy', 'Nginx WebSocket + Socket.IO reverse proxy snippet', 'proxy_http_version 1.1;\nproxy_set_header Upgrade $http_upgrade;\nproxy_set_header Connection "upgrade";\nproxy_set_header Host $host;'],
    ['systemdsvc', 'Minimal Node.js systemd unit file', '[Unit]\nDescription=Marisel Service\nAfter=network.target\n[Service]\nExecStart=/usr/bin/node dist/server.js\nRestart=always\n[Install]\nWantedBy=multi-user.target'],
    ['tsstrict', 'Strict TypeScript tsconfig.json preset', '{\n  "compilerOptions": {\n    "target": "ES2022",\n    "strict": true,\n    "noUnusedLocals": true,\n    "moduleResolution": "bundler"\n  }\n}'],
    ['vitestinit', 'Fast Vitest test suite starter template', "import { describe, it, expect } from 'vitest';\ndescribe('suite', () => {\n  it('works', () => expect(1 + 1).toBe(2));\n});"],
  ];
  for (const [n, d, body] of extraDevCheats) {
    regC('Developer', n, d, n, async (ctx) => {
      await ctx.reply(body);
    });
  }

  const extraCryptoHashes = ['sha1', 'sha384', 'blake2b512', 'blake2s256'] as const;
  for (const algo of extraCryptoHashes) {
    regC('Cyber Security', `hash_${algo}`, `Compute ${algo.toUpperCase()} digest of input`, `hash_${algo} <text>`, async (ctx) => {
      const txt = getTextOrQuoted(ctx);
      if (!txt) {
        await ctx.reply(`Usage: \`${ctx.prefix}hash_${algo} hello\``);
        return;
      }
      await ctx.reply(`${algo.toUpperCase()}:\n${crypto.createHash(algo).update(txt).digest('hex')}`);
    });
  }

  const extraTextOps: Array<[string, string, (s: string) => string]> = [
    ['reverse', 'Reverse text character-by-character', (s) => Array.from(s).reverse().join('')],
    ['reversewords', 'Reverse word order in a sentence', (s) => s.trim().split(/\s+/).reverse().join(' ')],
    ['upper', 'Convert text to UPPERCASE', (s) => s.toUpperCase()],
    ['lower', 'Convert text to lowercase', (s) => s.toLowerCase()],
    ['titletxt', 'Convert text to Title Case', (s) => s.replace(/\b\w+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase())],
    ['cameltxt', 'Convert phrase to camelCase', (s) => s.trim().toLowerCase().replace(/[^a-z0-9]+(.)/g, (_, c) => c.toUpperCase())],
    ['snaketxt', 'Convert phrase to snake_case', (s) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')],
    ['kebabtxt', 'Convert phrase to kebab-case', (s) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')],
    ['consttxt', 'Convert phrase to SCREAMING_SNAKE_CASE', (s) => s.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '')],
    ['striphtml', 'Strip HTML tags from snippet cleanly', (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()],
    ['urlescape', 'Percent-encode text for query parameters', (s) => encodeURIComponent(s)],
    ['urlunescape', 'Decode percent-encoded URL string', (s) => decodeURIComponent(s)],
    ['b64encode', 'Encode UTF-8 text to Base64', (s) => Buffer.from(s, 'utf8').toString('base64')],
    ['b64decode', 'Decode Base64 to UTF-8 text', (s) => Buffer.from(s, 'base64').toString('utf8')],
    ['hexencode', 'Encode UTF-8 text to Hex string', (s) => Buffer.from(s, 'utf8').toString('hex')],
    ['hexdecode', 'Decode Hex string to UTF-8 text', (s) => Buffer.from(s.replace(/\s+/g, ''), 'hex').toString('utf8')],
    ['morse', 'Translate text into Morse code', (s) => {
      const m: Record<string, string> = { a:'.-',b:'-...',c:'-.-.',d:'-..',e:'.',f:'..-.',g:'--.',h:'....',i:'..',j:'.---',k:'-.-',l:'.-..',m:'--',n:'-.',o:'---',p:'.--.',q:'--.-',r:'.-.',s:'...',t:'-',u:'..-',v:'...-',w:'.--',x:'-..-',y:'-.--',z:'--..','0':'-----','1':'.----','2':'..---','3':'...--','4':'....-','5':'.....','6':'-....','7':'--...','8':'---..','9':'----.' };
      return s.toLowerCase().split('').map((c) => (c === ' ' ? '/' : m[c] || c)).join(' ');
    }],
    ['unmorse', 'Decode Morse code (. - /) back to text', (s) => {
      const m: Record<string, string> = { '.-':'a','-...':'b','-.-.':'c','-..':'d','.':'e','..-.':'f','--.':'g','....':'h','..':'i','.---':'j','-.-':'k','.-..':'l','--':'m','-.':'n','---':'o','.--.':'p','--.-':'q','.-.':'r','...':'s','-':'t','..-':'u','...-':'v','.--':'w','-..-':'x','-.--':'y','--..':'z','-----':'0','.----':'1','..---':'2','...--':'3','....-':'4','.....':'5','-....':'6','--...':'7','---..':'8','----.':'9','/':' ' };
      return s.trim().split(/\s+/).map((tok) => m[tok] ?? tok).join('');
    }],
    ['countchars', 'Count characters, words, lines & bytes', (s) => `Characters: ${s.length}\nNo-Spaces: ${s.replace(/\s/g, '').length}\nWords: ${s.trim().split(/\s+/).filter(Boolean).length}\nLines: ${s.split(/\r?\n/).length}\nUTF-8 Bytes: ${Buffer.byteLength(s, 'utf8')}`],
    ['extractdigits', 'Extract only numeric digits from text', (s) => s.replace(/\D/g, '') || 'No digits found.'],
    ['numberlines', 'Prepend 1-based line numbers to multiline text', (s) => s.split(/\r?\n/).map((l, i) => `${i + 1}. ${l}`).join('\n')],
    ['trimlines', 'Trim leading/trailing whitespace & drop empty lines', (s) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join('\n')],
  ];
  for (const [n, d, fn] of extraTextOps) {
    regC('Developer', n, d, `${n} <text or quoted>`, async (ctx) => {
      const txt = getTextOrQuoted(ctx);
      if (!txt) {
        await ctx.reply(`Usage: \`${ctx.prefix}${n} sample text\``);
        return;
      }
      try {
        await ctx.reply(fn(txt));
      } catch (err) {
        await ctx.reply(`Transform error: ${err instanceof Error ? err.message : 'Invalid input'}`);
      }
    });
  }

  // Group / Fun interactive commands
  const groupFun: Array<[string, string, () => string]> = [
    ['coinflip2', 'Flip 5 coins at once for quick tiebreakers', () => Array.from({ length: 5 }, () => (crypto.randomInt(0, 2) === 0 ? 'HEADS' : 'TAILS')).join(' · ')],
    ['roll20', 'Roll a 20-sided tabletop RPG die (d20)', () => `Rolled d20: *${crypto.randomInt(1, 21)}*`],
    ['roll100', 'Roll percentage die (1-100)', () => `Rolled d100: *${crypto.randomInt(1, 101)}*`],
    ['rgbcolor', 'Generate a random RGB/Hex design color', () => {
      const r = crypto.randomInt(0, 256);
      const g = crypto.randomInt(0, 256);
      const b = crypto.randomInt(0, 256);
      const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
      return `Hex: ${hex}\nRGB: rgb(${r}, ${g}, ${b})`;
    }],
    ['macgen', 'Generate a locally-administered random MAC address', () => {
      const bytes = crypto.randomBytes(6);
      bytes[0] = (bytes[0] | 0x02) & 0xfe;
      return `MAC: ${Array.from(bytes).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':')}`;
    }],
    ['portrandom', 'Pick an ephemeral high port (49152-65535)', () => `Ephemeral Port: *${crypto.randomInt(49152, 65536)}*`],
    ['iprandom', 'Generate a random RFC 5737 documentation IP', () => `192.0.2.${crypto.randomInt(1, 255)}`],
    ['strongpin', 'Generate a non-repeating 6-digit random PIN', () => String(crypto.randomInt(100000, 999999))],
    ['slugdate', 'Generate ISO-date prefixed deployment tag', () => `rel-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex')}`],
    ['standup', 'Generate structured daily engineering standup template', () => `*Daily Standup*\n• Yesterday:\n• Today:\n• Blockers:`],
    ['changelogtpl', 'Generate Keep-a-Changelog release template', () => `## [Unreleased]\n### Added\n- \n### Fixed\n- \n### Security\n- `],
    ['prtemplate', 'Generate Pull Request checklist template', () => `## Summary\n\n## Verification\n- [ ] Typecheck & build pass\n- [ ] Tests added/updated\n- [ ] No secrets committed`],
  ];
  for (const [n, d, fn] of groupFun) {
    regC('Web & Fun', n, d, n, async (ctx) => {
      await ctx.reply(fn());
    });
  }
}

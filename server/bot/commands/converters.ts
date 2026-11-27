import { commandRegistry } from '../commandRegistry.ts';

type LinearUnitDef = { group: string; toBase: number; label: string };

const LINEAR_UNITS: Record<string, LinearUnitDef> = {
  // Length (base: meter)
  mm: { group: 'length', toBase: 0.001, label: 'mm' },
  cm: { group: 'length', toBase: 0.01, label: 'cm' },
  m: { group: 'length', toBase: 1, label: 'm' },
  km: { group: 'length', toBase: 1000, label: 'km' },
  in: { group: 'length', toBase: 0.0254, label: 'in' },
  ft: { group: 'length', toBase: 0.3048, label: 'ft' },
  yd: { group: 'length', toBase: 0.9144, label: 'yd' },
  mi: { group: 'length', toBase: 1609.344, label: 'mi' },
  nmi: { group: 'length', toBase: 1852, label: 'nmi' },
  // Mass (base: kilogram)
  mg: { group: 'mass', toBase: 1e-6, label: 'mg' },
  g: { group: 'mass', toBase: 0.001, label: 'g' },
  kg: { group: 'mass', toBase: 1, label: 'kg' },
  t: { group: 'mass', toBase: 1000, label: 't' },
  oz: { group: 'mass', toBase: 0.0283495231, label: 'oz' },
  lb: { group: 'mass', toBase: 0.45359237, label: 'lb' },
  // Speed (base: m/s)
  ms: { group: 'speed', toBase: 1, label: 'm/s' },
  kmh: { group: 'speed', toBase: 1 / 3.6, label: 'km/h' },
  mph: { group: 'speed', toBase: 0.44704, label: 'mph' },
  kt: { group: 'speed', toBase: 0.5144444, label: 'knots' },
  // Digital Data (base: byte)
  b: { group: 'data', toBase: 1, label: 'B' },
  kb: { group: 'data', toBase: 1024, label: 'KB' },
  mb: { group: 'data', toBase: 1024 ** 2, label: 'MB' },
  gb: { group: 'data', toBase: 1024 ** 3, label: 'GB' },
  tb: { group: 'data', toBase: 1024 ** 4, label: 'TB' },
  // Volume (base: liter)
  ml: { group: 'volume', toBase: 0.001, label: 'mL' },
  l: { group: 'volume', toBase: 1, label: 'L' },
  gal: { group: 'volume', toBase: 3.78541178, label: 'US gal' },
  cup: { group: 'volume', toBase: 0.236588237, label: 'cups' },
  // Area (base: sq meter)
  sqm: { group: 'area', toBase: 1, label: 'm²' },
  sqft: { group: 'area', toBase: 0.09290304, label: 'ft²' },
  ha: { group: 'area', toBase: 10000, label: 'ha' },
  acre: { group: 'area', toBase: 4046.85642, label: 'acres' },
  // Pressure (base: kPa)
  kpa: { group: 'pressure', toBase: 1, label: 'kPa' },
  bar: { group: 'pressure', toBase: 100, label: 'bar' },
  psi: { group: 'pressure', toBase: 6.89475729, label: 'psi' },
  atm: { group: 'pressure', toBase: 101.325, label: 'atm' },
};

function formatNum(v: number): string {
  if (!Number.isFinite(v)) return 'NaN';
  if (Math.abs(v) >= 1e9 || (Math.abs(v) > 0 && Math.abs(v) < 1e-6)) {
    return v.toExponential(6);
  }
  return Number(v.toPrecision(8)).toString();
}

function convertTemp(value: number, from: string, to: string): number {
  const f = from.toLowerCase();
  const t = to.toLowerCase();
  const c = f === 'c' ? value : f === 'f' ? ((value - 32) * 5) / 9 : value - 273.15;
  return t === 'c' ? c : t === 'f' ? (c * 9) / 5 + 32 : c + 273.15;
}

function toRoman(num: number): string {
  if (num < 1 || num > 3999) throw new Error('Roman numerals support 1 to 3999.');
  const table: Array<[number, string]> = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let n = Math.floor(num);
  let out = '';
  for (const [val, sym] of table) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function numberToWords(n: number): string {
  if (!Number.isInteger(n) || Math.abs(n) > 999_999_999_999) {
    throw new Error('Provide an integer up to 999 billion.');
  }
  if (n === 0) return 'zero';
  if (n < 0) return `minus ${numberToWords(-n)}`;
  const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
    'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const below1000 = (num: number): string => {
    if (num === 0) return '';
    if (num < 20) return ones[num];
    if (num < 100) return tens[Math.floor(num / 10)] + (num % 10 ? `-${ones[num % 10]}` : '');
    return `${ones[Math.floor(num / 100)]} hundred${num % 100 ? ` ${below1000(num % 100)}` : ''}`;
  };
  const scales: Array<[number, string]> = [
    [1_000_000_000, 'billion'],
    [1_000_000, 'million'],
    [1_000, 'thousand'],
    [1, ''],
  ];
  const parts: string[] = [];
  let rem = n;
  for (const [div, label] of scales) {
    if (rem >= div) {
      const q = Math.floor(rem / div);
      rem %= div;
      parts.push(below1000(q) + (label ? ` ${label}` : ''));
    }
  }
  return parts.join(' ');
}

export function registerConverterCommands(): void {
  commandRegistry.register({
    name: 'convert',
    aliases: ['unit', 'conv'],
    category: 'Converters',
    description: 'Universal unit converter (length, mass, temp, speed, data, volume, area, pressure)',
    usage: 'convert <value> <from> <to>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const value = Number(ctx.args[0]);
      const from = (ctx.args[1] || '').toLowerCase();
      const to = (ctx.args[2] || '').toLowerCase();
      if (!Number.isFinite(value) || !from || !to) {
        await ctx.reply(
          [
            `Usage: \`${ctx.prefix}convert 42.2 km mi\``,
            `• Length: mm, cm, m, km, in, ft, yd, mi, nmi`,
            `• Mass: mg, g, kg, t, oz, lb`,
            `• Temp: c, f, k`,
            `• Speed: ms, kmh, mph, kt`,
            `• Data: b, kb, mb, gb, tb`,
            `• Volume/Area/Pressure: ml, l, gal, cup | sqm, sqft, ha, acre | kpa, bar, psi, atm`,
          ].join('\n')
        );
        return;
      }

      if (['c', 'f', 'k'].includes(from) && ['c', 'f', 'k'].includes(to)) {
        const res = convertTemp(value, from, to);
        await ctx.reply(`${value} °${from.toUpperCase()} = *${formatNum(res)} °${to.toUpperCase()}*`);
        return;
      }

      const uFrom = LINEAR_UNITS[from];
      const uTo = LINEAR_UNITS[to];
      if (!uFrom || !uTo || uFrom.group !== uTo.group) {
        await ctx.reply(`Cannot convert from "${from}" to "${to}". Run \`${ctx.prefix}convert\` to view supported units.`);
        return;
      }

      const result = (value * uFrom.toBase) / uTo.toBase;
      await ctx.reply(`${value} ${uFrom.label} = *${formatNum(result)} ${uTo.label}*`);
    },
  });

  commandRegistry.register({
    name: 'c2f',
    category: 'Converters',
    description: 'Convert Celsius to Fahrenheit',
    usage: 'c2f <celsius>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const c = Number(ctx.args[0]);
      if (!Number.isFinite(c)) return void (await ctx.reply(`Usage: \`${ctx.prefix}c2f 30\``));
      await ctx.reply(`${c} °C = *${formatNum((c * 9) / 5 + 32)} °F*`);
    },
  });

  commandRegistry.register({
    name: 'f2c',
    category: 'Converters',
    description: 'Convert Fahrenheit to Celsius',
    usage: 'f2c <fahrenheit>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const f = Number(ctx.args[0]);
      if (!Number.isFinite(f)) return void (await ctx.reply(`Usage: \`${ctx.prefix}f2c 86\``));
      await ctx.reply(`${f} °F = *${formatNum(((f - 32) * 5) / 9)} °C*`);
    },
  });

  commandRegistry.register({
    name: 'base',
    category: 'Converters',
    description: 'Convert integers between binary, octal, decimal, and hexadecimal (bases 2–36)',
    usage: 'base <value> <fromBase> <toBase>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const raw = ctx.args[0]?.trim();
      const fromBase = Number(ctx.args[1] || 10);
      const toBase = Number(ctx.args[2] || 16);
      if (
        !raw ||
        !Number.isInteger(fromBase) ||
        !Number.isInteger(toBase) ||
        fromBase < 2 ||
        fromBase > 36 ||
        toBase < 2 ||
        toBase > 36
      ) {
        await ctx.reply(`Usage: \`${ctx.prefix}base 255 10 16\` or \`${ctx.prefix}base FF 16 2\``);
        return;
      }
      const parsed = parseInt(raw, fromBase);
      if (!Number.isFinite(parsed)) {
        await ctx.reply(`"${raw}" is not valid in base ${fromBase}.`);
        return;
      }
      await ctx.reply(`Base ${fromBase} \`${raw}\` = Base ${toBase} \`${parsed.toString(toBase).toUpperCase()}\``);
    },
  });

  commandRegistry.register({
    name: 'roman',
    category: 'Converters',
    description: 'Convert an integer (1–3999) to Roman numerals',
    usage: 'roman <number>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const n = Number(ctx.args[0]);
      if (!Number.isFinite(n)) return void (await ctx.reply(`Usage: \`${ctx.prefix}roman 2026\``));
      await ctx.reply(`${Math.floor(n)} = *${toRoman(n)}*`);
    },
  });

  commandRegistry.register({
    name: 'num2words',
    category: 'Converters',
    description: 'Spell out an integer in English words',
    usage: 'num2words <integer>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const n = Number(ctx.args[0]);
      if (!Number.isInteger(n)) return void (await ctx.reply(`Usage: \`${ctx.prefix}num2words 1450\``));
      await ctx.reply(`*${n.toLocaleString()}*: ${numberToWords(n)}`);
    },
  });

  commandRegistry.register({
    name: 'hex2rgb',
    category: 'Converters',
    description: 'Convert HEX color (#10B981) to RGB',
    usage: 'hex2rgb <#hex>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const hex = (ctx.args[0] || '').replace('#', '').trim();
      if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
        await ctx.reply(`Usage: \`${ctx.prefix}hex2rgb #10B981\``);
        return;
      }
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      await ctx.reply(`#${hex.toUpperCase()} = \`rgb(${r}, ${g}, ${b})\``);
    },
  });

  commandRegistry.register({
    name: 'rgb2hex',
    category: 'Converters',
    description: 'Convert RGB values to HEX color code',
    usage: 'rgb2hex <r> <g> <b>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const [r, g, b] = ctx.args.slice(0, 3).map(Number);
      if ([r, g, b].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
        await ctx.reply(`Usage: \`${ctx.prefix}rgb2hex 16 185 129\``);
        return;
      }
      const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
      await ctx.reply(`rgb(${r}, ${g}, ${b}) = \`#${toHex(r)}${toHex(g)}${toHex(b)}\``);
    },
  });
}

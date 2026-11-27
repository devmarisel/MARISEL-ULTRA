import { commandRegistry } from '../commandRegistry.ts';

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

function fromRoman(str: string): number {
  const map: Record<string, number> = {
    I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000,
  };
  const s = str.toUpperCase().trim();
  let total = 0;
  for (let i = 0; i < s.length; i += 1) {
    const cur = map[s[i]];
    const next = map[s[i + 1]] || 0;
    if (!cur) throw new Error('Invalid Roman numeral.');
    total += cur < next ? -cur : cur;
  }
  return total;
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

function formatNum(v: number): string {
  if (!Number.isFinite(v)) return 'NaN';
  if (Math.abs(v) >= 1e9 || (Math.abs(v) > 0 && Math.abs(v) < 1e-6)) {
    return v.toExponential(6);
  }
  return Number(v.toPrecision(8)).toString();
}

export function registerConverterCommands(): void {
  const linearPairs: Array<[string, string, string, number]> = [
    // Length
    ['km2mi', 'km', 'mi', 0.621371192],
    ['mi2km', 'mi', 'km', 1.609344],
    ['m2ft', 'm', 'ft', 3.280839895],
    ['ft2m', 'ft', 'm', 0.3048],
    ['cm2in', 'cm', 'in', 0.393700787],
    ['in2cm', 'in', 'cm', 2.54],
    ['mm2in', 'mm', 'in', 0.0393700787],
    ['in2mm', 'in', 'mm', 25.4],
    ['yd2m', 'yd', 'm', 0.9144],
    ['m2yd', 'm', 'yd', 1.0936133],
    ['m2cm', 'm', 'cm', 100],
    ['cm2m', 'cm', 'm', 0.01],
    ['km2m', 'km', 'm', 1000],
    ['m2km', 'm', 'km', 0.001],
    ['ft2in', 'ft', 'in', 12],
    ['in2ft', 'in', 'ft', 1 / 12],
    ['mi2yd', 'mi', 'yd', 1760],
    ['yd2mi', 'yd', 'mi', 1 / 1760],
    ['nmi2km', 'nmi', 'km', 1.852],
    ['km2nmi', 'km', 'nmi', 1 / 1.852],
    ['nmi2mi', 'nmi', 'mi', 1.15077945],
    ['mi2nmi', 'mi', 'nmi', 0.86897624],
    ['um2mm', 'µm', 'mm', 0.001],
    ['mm2um', 'mm', 'µm', 1000],
    ['au2km', 'AU', 'km', 149597870.7],
    ['ly2km', 'ly', 'km', 9.46073047e12],
    // Mass & Weight
    ['kg2lb', 'kg', 'lb', 2.20462262],
    ['lb2kg', 'lb', 'kg', 0.45359237],
    ['g2oz', 'g', 'oz', 0.0352739619],
    ['oz2g', 'oz', 'g', 28.3495231],
    ['kg2g', 'kg', 'g', 1000],
    ['g2kg', 'g', 'kg', 0.001],
    ['mg2g', 'mg', 'g', 0.001],
    ['g2mg', 'g', 'mg', 1000],
    ['t2kg', 't', 'kg', 1000],
    ['kg2t', 'kg', 't', 0.001],
    ['st2kg', 'stone', 'kg', 6.35029318],
    ['kg2st', 'kg', 'stone', 0.15747304],
    ['lb2oz', 'lb', 'oz', 16],
    ['oz2lb', 'oz', 'lb', 0.0625],
    ['tonus2kg', 'US ton', 'kg', 907.18474],
    ['kg2tonus', 'kg', 'US ton', 0.00110231],
    // Speed
    ['kmh2mph', 'km/h', 'mph', 0.621371192],
    ['mph2kmh', 'mph', 'km/h', 1.609344],
    ['ms2kmh', 'm/s', 'km/h', 3.6],
    ['kmh2ms', 'km/h', 'm/s', 1 / 3.6],
    ['ms2mph', 'm/s', 'mph', 2.23693629],
    ['mph2ms', 'mph', 'm/s', 0.44704],
    ['kt2kmh', 'knots', 'km/h', 1.852],
    ['kmh2kt', 'km/h', 'knots', 1 / 1.852],
    ['mach2ms', 'Mach', 'm/s', 343],
    ['ms2mach', 'm/s', 'Mach', 1 / 343],
    // Area
    ['sqm2sqft', 'm²', 'ft²', 10.7639104],
    ['sqft2sqm', 'ft²', 'm²', 0.09290304],
    ['acre2ha', 'acres', 'ha', 0.404685642],
    ['ha2acre', 'ha', 'acres', 2.47105381],
    ['sqkm2sqmi', 'km²', 'mi²', 0.386102159],
    ['sqmi2sqkm', 'mi²', 'km²', 2.58998811],
    ['acre2sqm', 'acres', 'm²', 4046.85642],
    ['sqm2acre', 'm²', 'acres', 1 / 4046.85642],
    ['ha2sqm', 'ha', 'm²', 10000],
    ['sqm2ha', 'm²', 'ha', 0.0001],
    // Volume
    ['l2gal', 'L', 'US gal', 0.264172052],
    ['gal2l', 'US gal', 'L', 3.78541178],
    ['l2ml', 'L', 'mL', 1000],
    ['ml2l', 'mL', 'L', 0.001],
    ['ml2floz', 'mL', 'fl oz', 0.0338140227],
    ['floz2ml', 'fl oz', 'mL', 29.5735296],
    ['cup2ml', 'cups', 'mL', 236.588237],
    ['ml2cup', 'mL', 'cups', 1 / 236.588237],
    ['tbsp2ml', 'tbsp', 'mL', 14.7867648],
    ['ml2tbsp', 'mL', 'tbsp', 1 / 14.7867648],
    ['tsp2ml', 'tsp', 'mL', 4.92892159],
    ['ml2tsp', 'mL', 'tsp', 1 / 4.92892159],
    ['cbm2l', 'm³', 'L', 1000],
    ['l2cbm', 'L', 'm³', 0.001],
    ['pt2l', 'pints', 'L', 0.473176473],
    ['l2pt', 'L', 'pints', 2.11337642],
    ['qt2l', 'quarts', 'L', 0.946352946],
    ['l2qt', 'L', 'quarts', 1.05668821],
    // Digital Storage & Bandwidth
    ['b2kb', 'Bytes', 'KB', 1 / 1024],
    ['kb2b', 'KB', 'Bytes', 1024],
    ['kb2mb', 'KB', 'MB', 1 / 1024],
    ['mb2kb', 'MB', 'KB', 1024],
    ['mb2gb', 'MB', 'GB', 1 / 1024],
    ['gb2mb', 'GB', 'MB', 1024],
    ['gb2tb', 'GB', 'TB', 1 / 1024],
    ['tb2gb', 'TB', 'GB', 1024],
    ['tb2pb', 'TB', 'PB', 1 / 1024],
    ['pb2tb', 'PB', 'TB', 1024],
    ['bit2byte', 'bits', 'Bytes', 0.125],
    ['byte2bit', 'Bytes', 'bits', 8],
    ['mbps2mbs', 'Mbps', 'MB/s', 0.125],
    ['mbs2mbps', 'MB/s', 'Mbps', 8],
    ['gbps2mbs', 'Gbps', 'MB/s', 125],
    ['mbs2gbps', 'MB/s', 'Gbps', 0.008],
    // Time
    ['ms2sec', 'ms', 'sec', 0.001],
    ['sec2ms', 'sec', 'ms', 1000],
    ['sec2min', 'sec', 'min', 1 / 60],
    ['min2sec', 'min', 'sec', 60],
    ['min2hr', 'min', 'hr', 1 / 60],
    ['hr2min', 'hr', 'min', 60],
    ['hr2sec', 'hr', 'sec', 3600],
    ['sec2hr', 'sec', 'hr', 1 / 3600],
    ['hr2day', 'hr', 'days', 1 / 24],
    ['day2hr', 'days', 'hr', 24],
    ['day2wk', 'days', 'weeks', 1 / 7],
    ['wk2day', 'weeks', 'days', 7],
    ['yr2day', 'years', 'days', 365.2425],
    ['day2yr', 'days', 'years', 1 / 365.2425],
    ['yr2hr', 'years', 'hours', 8765.82],
    // Energy, Power, Pressure, Force, Angle, Frequency
    ['j2cal', 'J', 'cal', 0.239005736],
    ['cal2j', 'cal', 'J', 4.184],
    ['j2kcal', 'J', 'kcal', 0.0002390057],
    ['kcal2j', 'kcal', 'J', 4184],
    ['kwh2j', 'kWh', 'J', 3_600_000],
    ['j2kwh', 'J', 'kWh', 1 / 3_600_000],
    ['kwh2btu', 'kWh', 'BTU', 3412.14163],
    ['btu2kwh', 'BTU', 'kWh', 0.000293071],
    ['kw2hp', 'kW', 'hp', 1.34102209],
    ['hp2kw', 'hp', 'kW', 0.745699872],
    ['w2dbm', 'mW', 'W', 0.001],
    ['bar2psi', 'bar', 'psi', 14.5037738],
    ['psi2bar', 'psi', 'bar', 0.0689475729],
    ['atm2kpa', 'atm', 'kPa', 101.325],
    ['kpa2atm', 'kPa', 'atm', 1 / 101.325],
    ['kpa2psi', 'kPa', 'psi', 0.145037738],
    ['psi2kpa', 'psi', 'kPa', 6.89475729],
    ['deg2rad', 'deg', 'rad', Math.PI / 180],
    ['rad2deg', 'rad', 'deg', 180 / Math.PI],
    ['hz2rpm', 'Hz', 'RPM', 60],
    ['rpm2hz', 'RPM', 'Hz', 1 / 60],
    ['n2lbf', 'N', 'lbf', 0.224808943],
    ['lbf2n', 'lbf', 'N', 4.44822162],
  ];

  for (const [name, fromUnit, toUnit, factor] of linearPairs) {
    commandRegistry.register({
      name,
      category: 'Converters',
      description: `Convert ${fromUnit} to ${toUnit}`,
      usage: `${name} <value>`,
      ownerOnly: false,
      cooldownSec: 1,
      execute: async (ctx) => {
        const val = Number(ctx.args[0]);
        if (!Number.isFinite(val)) {
          await ctx.reply(`Usage: \`${ctx.prefix}${name} 10\``);
          return;
        }
        await ctx.reply(`${val} ${fromUnit} = *${formatNum(val * factor)} ${toUnit}*`);
      },
    });
  }

  // Temperature conversions
  const tempSpecs: Array<[string, string, (v: number) => string]> = [
    ['c2f', 'Convert Celsius to Fahrenheit', (c) => `${c} °C = *${formatNum((c * 9) / 5 + 32)} °F*`],
    ['f2c', 'Convert Fahrenheit to Celsius', (f) => `${f} °F = *${formatNum(((f - 32) * 5) / 9)} °C*`],
    ['c2k', 'Convert Celsius to Kelvin', (c) => `${c} °C = *${formatNum(c + 273.15)} K*`],
    ['k2c', 'Convert Kelvin to Celsius', (k) => `${k} K = *${formatNum(k - 273.15)} °C*`],
    ['f2k', 'Convert Fahrenheit to Kelvin', (f) => `${f} °F = *${formatNum(((f - 32) * 5) / 9 + 273.15)} K*`],
    ['k2f', 'Convert Kelvin to Fahrenheit', (k) => `${k} K = *${formatNum(((k - 273.15) * 9) / 5 + 32)} °F*`],
  ];
  for (const [name, desc, fn] of tempSpecs) {
    commandRegistry.register({
      name,
      category: 'Converters',
      description: desc,
      usage: `${name} <value>`,
      ownerOnly: false,
      cooldownSec: 1,
      execute: async (ctx) => {
        const v = Number(ctx.args[0]);
        if (!Number.isFinite(v)) {
          await ctx.reply(`Usage: \`${ctx.prefix}${name} 25\``);
          return;
        }
        await ctx.reply(fn(v));
      },
    });
  }

  // Number Base & Numeral Conversions
  const baseCommands: Array<[string, string, string, (raw: string) => string]> = [
    ['dec2bin', 'Convert decimal integer to binary', 'dec2bin <int>', (s) => BigInt(s).toString(2)],
    ['bin2dec', 'Convert binary integer to decimal', 'bin2dec <bits>', (s) => BigInt(`0b${s.replace(/^0b/i, '')}`).toString(10)],
    ['dec2hex', 'Convert decimal integer to hexadecimal', 'dec2hex <int>', (s) => BigInt(s).toString(16).toUpperCase()],
    ['hex2dec', 'Convert hexadecimal integer to decimal', 'hex2dec <hex>', (s) => BigInt(`0x${s.replace(/^0x/i, '')}`).toString(10)],
    ['dec2oct', 'Convert decimal integer to octal', 'dec2oct <int>', (s) => BigInt(s).toString(8)],
    ['oct2dec', 'Convert octal integer to decimal', 'oct2dec <oct>', (s) => BigInt(`0o${s.replace(/^0o/i, '')}`).toString(10)],
    ['hex2bin', 'Convert hexadecimal to binary', 'hex2bin <hex>', (s) => BigInt(`0x${s.replace(/^0x/i, '')}`).toString(2)],
    ['bin2hex', 'Convert binary to hexadecimal', 'bin2hex <bits>', (s) => BigInt(`0b${s.replace(/^0b/i, '')}`).toString(16).toUpperCase()],
    ['roman', 'Convert integer (1-3999) to Roman numerals', 'roman <number>', (s) => toRoman(Number(s))],
    ['fromroman', 'Convert Roman numerals to integer', 'fromroman <roman>', (s) => String(fromRoman(s))],
    ['num2words', 'Spell out an integer in English words', 'num2words <integer>', (s) => numberToWords(Number(s))],
  ];
  for (const [name, desc, usage, fn] of baseCommands) {
    commandRegistry.register({
      name,
      category: 'Converters',
      description: desc,
      usage,
      ownerOnly: false,
      cooldownSec: 1,
      execute: async (ctx) => {
        const raw = ctx.args[0]?.trim();
        if (!raw) return void (await ctx.reply(`Usage: \`${ctx.prefix}${usage}\``));
        try {
          await ctx.reply(`\`${fn(raw)}\``);
        } catch (err) {
          await ctx.reply(`Error: ${err instanceof Error ? err.message : 'Invalid input.'}`);
        }
      },
    });
  }

  // Color Space Conversions
  commandRegistry.register({
    name: 'hex2rgb',
    category: 'Converters',
    description: 'Convert HEX color (#10B981) to RGB values',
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
    description: 'Convert RGB (r g b) values to HEX color',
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

  commandRegistry.register({
    name: 'rgb2hsl',
    category: 'Converters',
    description: 'Convert RGB values to HSL color space',
    usage: 'rgb2hsl <r> <g> <b>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const [r0, g0, b0] = ctx.args.slice(0, 3).map(Number);
      if ([r0, g0, b0].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
        await ctx.reply(`Usage: \`${ctx.prefix}rgb2hsl 16 185 129\``);
        return;
      }
      const r = r0 / 255;
      const g = g0 / 255;
      const b = b0 / 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const l = (max + min) / 2;
      let h = 0;
      let s = 0;
      if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h /= 6;
      }
      await ctx.reply(
        `\`hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)\``
      );
    },
  });

  commandRegistry.register({
    name: 'rgb2cmyk',
    category: 'Converters',
    description: 'Convert RGB values to print CMYK percentages',
    usage: 'rgb2cmyk <r> <g> <b>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const [r0, g0, b0] = ctx.args.slice(0, 3).map(Number);
      if ([r0, g0, b0].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
        await ctx.reply(`Usage: \`${ctx.prefix}rgb2cmyk 16 185 129\``);
        return;
      }
      const r = r0 / 255;
      const g = g0 / 255;
      const b = b0 / 255;
      const k = 1 - Math.max(r, g, b);
      if (k === 1) {
        await ctx.reply('`cmyk(0%, 0%, 0%, 100%)`');
        return;
      }
      const c = Math.round(((1 - r - k) / (1 - k)) * 100);
      const m = Math.round(((1 - g - k) / (1 - k)) * 100);
      const y = Math.round(((1 - b - k) / (1 - k)) * 100);
      await ctx.reply(`\`cmyk(${c}%, ${m}%, ${y}%, ${Math.round(k * 100)}%)\``);
    },
  });

  commandRegistry.register({
    name: 'mpg2kml',
    category: 'Converters',
    description: 'Convert US MPG fuel economy to km/L',
    usage: 'mpg2kml <mpg>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const v = Number(ctx.args[0]);
      if (!Number.isFinite(v)) return void (await ctx.reply(`Usage: \`${ctx.prefix}mpg2kml 30\``));
      await ctx.reply(`${v} MPG = *${formatNum(v * 0.425143707)} km/L*`);
    },
  });

  commandRegistry.register({
    name: 'kml2mpg',
    category: 'Converters',
    description: 'Convert km/L fuel economy to US MPG',
    usage: 'kml2mpg <km/L>',
    ownerOnly: false,
    cooldownSec: 1,
    execute: async (ctx) => {
      const v = Number(ctx.args[0]);
      if (!Number.isFinite(v)) return void (await ctx.reply(`Usage: \`${ctx.prefix}kml2mpg 12\``));
      await ctx.reply(`${v} km/L = *${formatNum(v * 2.35214583)} MPG*`);
    },
  });
}

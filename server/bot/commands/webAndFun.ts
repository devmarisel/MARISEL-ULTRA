import crypto from 'crypto';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

async function fetchJson<T>(url: string, timeoutMs = 9000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'MARISEL-X-ULTRA/2.0',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from upstream API`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFxRate(from: string, to: string): Promise<number | null> {
  try {
    const data = await fetchJson<{ rates?: Record<string, number> }>(
      `https://open.er-api.com/v6/latest/${from}`,
      7000
    );
    if (typeof data.rates?.[to] === 'number') return data.rates[to];
  } catch {
    // Fallback below
  }
  const f = from.toLowerCase();
  const t = to.toLowerCase();
  const fallback = await fetchJson<Record<string, Record<string, number>>>(
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${f}.json`,
    7000
  );
  const val = fallback[f]?.[t];
  return typeof val === 'number' ? val : null;
}

const ASCII_ALPHA_NUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function makeRange(startCode: number, count: number): string[] {
  return Array.from({ length: count }, (_, i) => String.fromCodePoint(startCode + i));
}
function mapChars(text: string, styled: string[]): string {
  const map = new Map<string, string>();
  for (let i = 0; i < ASCII_ALPHA_NUM.length; i += 1) {
    if (styled[i]) map.set(ASCII_ALPHA_NUM[i], styled[i]);
  }
  return Array.from(text).map((c) => map.get(c) || c).join('');
}
const BOLD_CHARS = [...makeRange(0x1d400, 26), ...makeRange(0x1d41a, 26), ...makeRange(0x1d7ce, 10)];
const MONO_CHARS = [...makeRange(0x1d670, 26), ...makeRange(0x1d68a, 26), ...makeRange(0x1d7f6, 10)];
const SCRIPT_CHARS = [
  '𝓐','𝓑','𝓒','𝓓','𝓔','𝓕','𝓖','𝓗','𝓘','𝓙','𝓚','𝓛','𝓜','𝓝','𝓞','𝓟','𝓠','𝓡','𝓢','𝓣','𝓤','𝓥','𝓦','𝓧','𝓨','𝓩',
  ...makeRange(0x1d4ea, 26),
  ...'0123456789'.split(''),
];
const SMALL_CAPS_MAP: Record<string, string> = {
  a:'ᴀ',b:'ʙ',c:'ᴄ',d:'ᴅ',e:'ᴇ',f:'ғ',g:'ɢ',h:'ʜ',i:'ɪ',j:'ᴊ',k:'ᴋ',l:'ʟ',m:'ᴍ',
  n:'ɴ',o:'ᴏ',p:'ᴘ',q:'ǫ',r:'ʀ',s:'s',t:'ᴛ',u:'ᴜ',v:'ᴠ',w:'ᴡ',x:'x',y:'ʏ',z:'ᴢ',
};

const EIGHT_BALL = [
  'It is certain.', 'Without a doubt.', 'Yes, definitely.', 'Most likely.',
  'Outlook good.', 'Reply hazy, try again.', 'Ask again later.',
  'Cannot predict now.', 'Don’t count on it.', 'My sources say no.',
];

const PERIODIC_ELEMENTS: Array<[number, string, string, number, string]> = [
  [1,'H','Hydrogen',1.008,'Nonmetal'],[2,'He','Helium',4.0026,'Noble Gas'],
  [3,'Li','Lithium',6.94,'Alkali Metal'],[4,'Be','Beryllium',9.0122,'Alkaline Earth'],
  [5,'B','Boron',10.81,'Metalloid'],[6,'C','Carbon',12.011,'Nonmetal'],
  [7,'N','Nitrogen',14.007,'Nonmetal'],[8,'O','Oxygen',15.999,'Nonmetal'],
  [9,'F','Fluorine',18.998,'Halogen'],[10,'Ne','Neon',20.18,'Noble Gas'],
  [11,'Na','Sodium',22.99,'Alkali Metal'],[12,'Mg','Magnesium',24.305,'Alkaline Earth'],
  [13,'Al','Aluminum',26.982,'Post-Transition'],[14,'Si','Silicon',28.085,'Metalloid'],
  [15,'P','Phosphorus',30.974,'Nonmetal'],[16,'S','Sulfur',32.06,'Nonmetal'],
  [17,'Cl','Chlorine',35.45,'Halogen'],[18,'Ar','Argon',39.948,'Noble Gas'],
  [19,'K','Potassium',39.098,'Alkali Metal'],[20,'Ca','Calcium',40.078,'Alkaline Earth'],
  [26,'Fe','Iron',55.845,'Transition Metal'],[29,'Cu','Copper',63.546,'Transition Metal'],
  [30,'Zn','Zinc',65.38,'Transition Metal'],[47,'Ag','Silver',107.87,'Transition Metal'],
  [53,'I','Iodine',126.9,'Halogen'],[78,'Pt','Platinum',195.08,'Transition Metal'],
  [79,'Au','Gold',196.97,'Transition Metal'],[80,'Hg','Mercury',200.59,'Transition Metal'],
  [82,'Pb','Lead',207.2,'Post-Transition'],[92,'U','Uranium',238.03,'Actinide'],
];

const HTTP_CODES: Record<number, string> = {
  200:'OK',201:'Created',204:'No Content',301:'Moved Permanently',302:'Found',
  400:'Bad Request',401:'Unauthorized',403:'Forbidden',404:'Not Found',
  408:'Request Timeout',429:'Too Many Requests',500:'Internal Server Error',
  502:'Bad Gateway',503:'Service Unavailable',504:'Gateway Timeout',
};

export function registerWebAndFunCommands(): void {
  const reg = (
    name: string,
    description: string,
    usage: string,
    fn: (ctx: CommandContext) => Promise<void> | void,
    cooldownSec = 2
  ) => {
    commandRegistry.register({
      name,
      category: 'Web & Fun',
      description,
      usage,
      ownerOnly: false,
      cooldownSec,
      execute: async (ctx) => {
        await fn(ctx);
      },
    });
  };

  reg('weather', 'Get live weather forecast for any city', 'weather <city>', async (ctx) => {
    const city = ctx.rawArgs.trim();
    if (!city) return void (await ctx.reply(`Usage: \`${ctx.prefix}weather Accra\``));
    const geo = await fetchJson<{ results?: Array<{ name: string; country: string; latitude: number; longitude: number }> }>(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`
    );
    const place = geo.results?.[0];
    if (!place) return void (await ctx.reply(`Location "${city}" not found.`));
    const wx = await fetchJson<{
      current?: { temperature_2m: number; relative_humidity_2m: number; wind_speed_10m: number; apparent_temperature: number };
    }>(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m`
    );
    const cur = wx.current;
    if (!cur) return void (await ctx.reply('Weather telemetry unavailable.'));
    await ctx.reply(
      [
        `*Weather — ${place.name}, ${place.country}*`,
        `• Temperature: *${cur.temperature_2m}°C* (Feels like ${cur.apparent_temperature}°C)`,
        `• Humidity: ${cur.relative_humidity_2m}%`,
        `• Wind Speed: ${cur.wind_speed_10m} km/h`,
      ].join('\n')
    );
  }, 3);

  reg('define', 'Look up English dictionary definition & phonetics', 'define <word>', async (ctx) => {
    const word = ctx.args[0]?.trim();
    if (!word) return void (await ctx.reply(`Usage: \`${ctx.prefix}define ephemeral\``));
    const data = await fetchJson<Array<{ word: string; phonetic?: string; meanings: Array<{ partOfSpeech: string; definitions: Array<{ definition: string }> }> }>>(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`
    );
    const entry = data[0];
    const meaning = entry?.meanings?.[0];
    await ctx.reply(
      `*${entry.word}* ${entry.phonetic || ''}\n• _${meaning?.partOfSpeech || ''}_: ${meaning?.definitions?.[0]?.definition || 'No definition.'}`
    );
  });

  reg('wiki', 'Fetch live Wikipedia summary for any topic', 'wiki <topic>', async (ctx) => {
    const topic = ctx.rawArgs.trim();
    if (!topic) return void (await ctx.reply(`Usage: \`${ctx.prefix}wiki Ada Lovelace\``));
    const data = await fetchJson<{ title: string; extract: string; content_urls?: { desktop?: { page?: string } } }>(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topic.replace(/\s+/g, '_'))}`
    );
    await ctx.reply(
      `*${data.title}*\n\n${data.extract}\n\n${data.content_urls?.desktop?.page || ''}`
    );
  });

  reg('github', 'Look up a GitHub user profile or repository stats', 'github <user or owner/repo>', async (ctx) => {
    const target = ctx.args[0]?.trim();
    if (!target) return void (await ctx.reply(`Usage: \`${ctx.prefix}github torvalds\``));
    if (target.includes('/')) {
      const r = await fetchJson<{ full_name: string; description: string; stargazers_count: number; forks_count: number; language: string; html_url: string }>(
        `https://api.github.com/repos/${target}`
      );
      await ctx.reply(
        `*${r.full_name}*\n• ${r.description || 'No description'}\n• Stars: ${r.stargazers_count.toLocaleString()} · Forks: ${r.forks_count.toLocaleString()} · Lang: ${r.language || 'N/A'}\n• ${r.html_url}`
      );
      return;
    }
    const u = await fetchJson<{ login: string; name?: string; bio?: string; public_repos: number; followers: number; html_url: string }>(
      `https://api.github.com/users/${encodeURIComponent(target)}`
    );
    await ctx.reply(
      `*${u.name || u.login}* (@${u.login})\n• Bio: ${u.bio || 'None'}\n• Repos: ${u.public_repos} · Followers: ${u.followers.toLocaleString()}\n• ${u.html_url}`
    );
  });

  reg('npm', 'Look up npm package version, description, and license', 'npm <package>', async (ctx) => {
    const pkg = ctx.args[0]?.trim();
    if (!pkg) return void (await ctx.reply(`Usage: \`${ctx.prefix}npm @whiskeysockets/baileys\``));
    const data = await fetchJson<{ name: string; description?: string; license?: string; 'dist-tags'?: { latest?: string } }>(
      `https://registry.npmjs.org/${encodeURIComponent(pkg)}`
    );
    await ctx.reply(
      `*npm: ${data.name}*\n• Latest: \`${data['dist-tags']?.latest || 'N/A'}\`\n• License: ${data.license || 'N/A'}\n• ${data.description || ''}`
    );
  });

  reg('country', 'Fetch live country facts, capital, population & currency', 'country <name>', async (ctx) => {
    const name = ctx.rawArgs.trim();
    if (!name) return void (await ctx.reply(`Usage: \`${ctx.prefix}country Ghana\``));
    const postCountry = async <T>(endpoint: string): Promise<T | null> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const res = await fetch(`https://countriesnow.space/api/v0.1/countries/${endpoint}`, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ country: name }),
        });
        if (!res.ok) return null;
        return (await res.json()) as T;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    const [capRes, curRes, popRes, regRes] = await Promise.all([
      postCountry<{ error?: boolean; data?: { name?: string; capital?: string; iso2?: string } }>('capital'),
      postCountry<{ error?: boolean; data?: { name?: string; currency?: string } }>('currency'),
      postCountry<{ error?: boolean; data?: { populationCounts?: Array<{ year: number; value: number }> } }>('population'),
      fetchJson<{ data?: Record<string, { country?: string; region?: string }> }>(
        `https://api.first.org/data/v1/countries?q=${encodeURIComponent(name)}`,
        6000
      ).catch(() => null),
    ]);

    const regEntry = regRes?.data ? Object.values(regRes.data)[0] : undefined;
    const displayName = capRes?.data?.name || curRes?.data?.name || regEntry?.country;
    if (!displayName) {
      return void (await ctx.reply(`Country "${name}" not found.`));
    }
    const latestPop = popRes?.data?.populationCounts?.slice(-1)[0];
    await ctx.reply(
      [
        `*${displayName}*${capRes?.data?.iso2 ? ` (${capRes.data.iso2})` : ''}`,
        `• Capital: ${capRes?.data?.capital || 'N/A'}`,
        `• Region: ${regEntry?.region || 'N/A'}`,
        `• Population: ${latestPop ? `${latestPop.value.toLocaleString()} (${latestPop.year})` : 'N/A'}`,
        `• Currency: ${curRes?.data?.currency || 'N/A'}`,
      ].join('\n')
    );
  });

  reg('currency', 'Convert live currency amounts using real exchange rates', 'currency <amount> <FROM> <TO>', async (ctx) => {
    const amt = Number(ctx.args[0]);
    const from = (ctx.args[1] || '').toUpperCase();
    const to = (ctx.args[2] || '').toUpperCase();
    if (!Number.isFinite(amt) || from.length !== 3 || to.length !== 3) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}currency 100 USD GHS\``));
    }
    const rate = await fetchFxRate(from, to);
    if (!rate) return void (await ctx.reply(`Currency pair ${from}/${to} not found.`));
    await ctx.reply(`${amt} ${from} = *${(amt * rate).toFixed(2)} ${to}* (1 ${from} = ${rate.toFixed(4)} ${to})`);
  });

  reg('crypto', 'Get live cryptocurrency price in USD & 24h change', 'crypto <coin id>', async (ctx) => {
    const coin = (ctx.args[0] || 'bitcoin').toLowerCase();
    try {
      const data = await fetchJson<Record<string, { usd?: number; usd_24h_change?: number }>>(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coin)}&vs_currencies=usd&include_24hr_change=true`
      );
      const entry = data[coin];
      if (entry?.usd) {
        const ch = entry.usd_24h_change?.toFixed(2) || '0.00';
        await ctx.reply(`*${coin.toUpperCase()}*: *$${entry.usd.toLocaleString()}* (24h: ${Number(ch) >= 0 ? '+' : ''}${ch}%)`);
        return;
      }
    } catch {
      // Fallback below
    }
    const cap = await fetchJson<{ data?: { id: string; symbol: string; priceUsd: string; changePercent24Hr: string } }>(
      `https://api.coincap.io/v2/assets/${encodeURIComponent(coin)}`
    );
    if (!cap.data?.priceUsd) {
      return void (await ctx.reply(`Coin "${coin}" not found (try bitcoin, ethereum, solana).`));
    }
    const price = Number(cap.data.priceUsd);
    const ch = Number(cap.data.changePercent24Hr || 0).toFixed(2);
    await ctx.reply(`*${cap.data.symbol}*: *$${price.toLocaleString(undefined, { maximumFractionDigits: 4 })}* (24h: ${Number(ch) >= 0 ? '+' : ''}${ch}%)`);
  });

  reg('ipcheck', 'Look up geolocation & ISP for a public IP address', 'ipcheck <ip>', async (ctx) => {
    const ip = (ctx.args[0] || '').trim();
    if (!ip) return void (await ctx.reply(`Usage: \`${ctx.prefix}ipcheck 8.8.8.8\``));
    try {
      const d = await fetchJson<{ ip: string; city?: string; country_name?: string; org?: string; timezone?: string }>(
        `https://ipapi.co/${encodeURIComponent(ip)}/json/`
      );
      if (d.ip) {
        await ctx.reply(`*IP ${d.ip}*\n• Location: ${d.city || 'N/A'}, ${d.country_name || 'N/A'}\n• Org/ISP: ${d.org || 'N/A'}\n• Timezone: ${d.timezone || 'N/A'}`);
        return;
      }
    } catch {
      // Fallback
    }
    const w = await fetchJson<{ ip?: string; city?: string; country?: string; connection?: { isp?: string }; timezone?: { id?: string } }>(
      `https://ipwho.is/${encodeURIComponent(ip)}`
    );
    await ctx.reply(`*IP ${w.ip || ip}*\n• Location: ${w.city || 'N/A'}, ${w.country || 'N/A'}\n• Org/ISP: ${w.connection?.isp || 'N/A'}\n• Timezone: ${w.timezone?.id || 'N/A'}`);
  });

  reg('shorturl', 'Shorten any public HTTP/HTTPS link cleanly', 'shorturl <https://url>', async (ctx) => {
    const raw = ctx.args[0]?.trim();
    if (!raw || !/^https?:\/\//i.test(raw)) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}shorturl https://github.com/whiskeysockets/baileys\``));
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(
        `https://is.gd/create.php?format=simple&url=${encodeURIComponent(raw)}`,
        { signal: controller.signal, headers: { 'User-Agent': 'MARISEL-X-ULTRA/2.0' } }
      );
      const short = (await res.text()).trim();
      if (res.ok && short.startsWith('http')) {
        await ctx.reply(`*Shortened Link*\n${short}`);
        return;
      }
      const tiny = await fetch(
        `https://tinyurl.com/api-create.php?url=${encodeURIComponent(raw)}`,
        { signal: controller.signal }
      );
      const tinyUrl = (await tiny.text()).trim();
      if (tiny.ok && tinyUrl.startsWith('http')) {
        await ctx.reply(`*Shortened Link*\n${tinyUrl}`);
        return;
      }
      throw new Error('Shortener service unavailable.');
    } finally {
      clearTimeout(timer);
    }
  });

  reg('iss', 'Track real-time coordinates & speed of the ISS space station', 'iss', async (ctx) => {
    const d = await fetchJson<{ latitude: number; longitude: number; altitude: number; velocity: number }>(
      'https://api.wheretheiss.at/v1/satellites/25544'
    );
    await ctx.reply(
      `*ISS Live Telemetry*\n• Lat: ${d.latitude.toFixed(4)}° · Lon: ${d.longitude.toFixed(4)}°\n• Altitude: ${d.altitude.toFixed(1)} km · Velocity: ${d.velocity.toFixed(0)} km/h`
    );
  });

  reg('spacex', 'Fetch details of the latest SpaceX launch', 'spacex', async (ctx) => {
    try {
      const d = await fetchJson<{ name: string; date_utc: string; success: boolean | null; details?: string }>(
        'https://api.spacexdata.com/v5/launches/latest',
        4500
      );
      await ctx.reply(`*SpaceX Latest: ${d.name}*\n• Date: ${d.date_utc}\n• Outcome: ${d.success ? 'Success' : 'Pending/Other'}\n• ${d.details || ''}`);
      return;
    } catch {
      // Fallback
    }
    const sd = await fetchJson<{
      results?: Array<{ name: string; net: string; status?: { name?: string }; mission?: { description?: string } }>;
    }>('https://ll.thespacedevs.com/2.2.0/launch/previous/?lsp__name=SpaceX&limit=1', 7000);
    const launch = sd.results?.[0];
    if (!launch) return void (await ctx.reply('SpaceX launch telemetry unavailable right now.'));
    await ctx.reply(
      `*SpaceX Latest: ${launch.name}*\n• Date: ${launch.net}\n• Status: ${launch.status?.name || 'Completed'}\n• ${launch.mission?.description || ''}`
    );
  });

  reg('hackernews', 'Fetch top 5 trending stories from Hacker News', 'hackernews', async (ctx) => {
    const ids = await fetchJson<number[]>('https://hacker-news.firebaseio.com/v0/topstories.json');
    const top = await Promise.all(
      ids.slice(0, 5).map((id) =>
        fetchJson<{ title: string; url?: string; score: number }>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)
      )
    );
    const lines = top.map((s, i) => `${i + 1}. *${s.title}* (${s.score} pts)\n   ${s.url || ''}`);
    await ctx.reply(`*Hacker News Top 5*\n\n${lines.join('\n\n')}`);
  });

  reg('joke', 'Fetch a fresh joke from live Joke APIs', 'joke', async (ctx) => {
    try {
      const j = await fetchJson<{ setup?: string; delivery?: string; joke?: string }>(
        'https://v2.jokeapi.dev/joke/Programming,Misc?blacklistFlags=nsfw,religious,political,racist,sexist,explicit',
        5000
      );
      if (j.setup && j.delivery) return void (await ctx.reply(`${j.setup}\n\n*${j.delivery}*`));
      if (j.joke) return void (await ctx.reply(j.joke));
    } catch {
      // Fallback
    }
    const dad = await fetchJson<{ joke?: string }>('https://icanhazdadjoke.com/', 5000);
    await ctx.reply(dad.joke || 'Why do programmers prefer dark mode? Because light attracts bugs.');
  });

  reg('advice', 'Fetch a random piece of practical advice', 'advice', async (ctx) => {
    const a = await fetchJson<{ slip: { advice: string } }>('https://api.adviceslip.com/advice');
    await ctx.reply(`"${a.slip.advice}"`);
  });

  reg('bible', 'Fetch a Bible verse (e.g. John 3:16 or Psalm 23)', 'bible <book chapter:verse>', async (ctx) => {
    const ref = ctx.rawArgs.trim() || 'John 3:16';
    const d = await fetchJson<{ reference: string; text: string; translation_name: string }>(
      `https://bible-api.com/${encodeURIComponent(ref)}`
    );
    await ctx.reply(`*${d.reference}* (${d.translation_name})\n\n${d.text.trim()}`);
  });

  reg('quran', 'Fetch a Quran ayah in English (e.g. 2:255 or 1:1)', 'quran <surah:ayah>', async (ctx) => {
    const ref = ctx.args[0]?.trim() || '1:1';
    const d = await fetchJson<{ data: { text: string; surah: { englishName: string; number: number }; numberInSurah: number } }>(
      `https://api.alquran.cloud/v1/ayah/${encodeURIComponent(ref)}/en.asad`
    );
    await ctx.reply(`*Surah ${d.data.surah.englishName} (${d.data.surah.number}:${d.data.numberInSurah})*\n\n${d.data.text}`);
  });

  reg('urban', 'Search Urban Dictionary definitions', 'urban <term>', async (ctx) => {
    const term = ctx.rawArgs.trim();
    if (!term) return void (await ctx.reply(`Usage: \`${ctx.prefix}urban yeet\``));
    const d = await fetchJson<{ list: Array<{ word: string; definition: string; example: string }> }>(
      `https://api.urbandictionary.com/v0/define?term=${encodeURIComponent(term)}`
    );
    const first = d.list?.[0];
    if (!first) return void (await ctx.reply(`No definition found for "${term}".`));
    await ctx.reply(`*${first.word}*\n${first.definition.replace(/[\[\]]/g, '')}\n\n_Example:_ ${first.example.replace(/[\[\]]/g, '')}`);
  });

  reg('pokemon', 'Look up Pokémon stats & types from PokéAPI', 'pokemon <name>', async (ctx) => {
    const p = (ctx.args[0] || 'pikachu').toLowerCase();
    const d = await fetchJson<{ name: string; height: number; weight: number; types: Array<{ type: { name: string } }> }>(
      `https://pokeapi.co/api/v2/pokemon/${encodeURIComponent(p)}`
    );
    await ctx.reply(`*${d.name.toUpperCase()}*\n• Types: ${d.types.map((t) => t.type.name).join(', ')}\n• Height: ${d.height / 10}m · Weight: ${d.weight / 10}kg`);
  });

  reg('meal', 'Fetch a random or searched meal recipe from TheMealDB', 'meal [dish]', async (ctx) => {
    const q = ctx.rawArgs.trim();
    const url = q
      ? `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`
      : 'https://www.themealdb.com/api/json/v1/1/random.php';
    const d = await fetchJson<{ meals: Array<{ strMeal: string; strCategory: string; strArea: string; strInstructions: string }> | null }>(url);
    const m = d.meals?.[0];
    if (!m) return void (await ctx.reply('No recipe found.'));
    await ctx.reply(`*${m.strMeal}* (${m.strArea} · ${m.strCategory})\n\n${m.strInstructions.slice(0, 900)}...`);
  });

  reg('tz', 'Check live local time in any IANA timezone (e.g. Africa/Accra)', 'tz <Area/City>', async (ctx) => {
    const zone = ctx.args[0] || 'UTC';
    const str = new Date().toLocaleString('en-US', {
      timeZone: zone,
      dateStyle: 'medium',
      timeStyle: 'medium',
    });
    await ctx.reply(`*${zone}*: ${str}`);
  }, 1);

  reg('periodic', 'Look up a chemical element by symbol, name, or atomic number', 'periodic <symbol|name|number>', async (ctx) => {
    const q = ctx.rawArgs.trim().toLowerCase();
    if (!q) return void (await ctx.reply(`Usage: \`${ctx.prefix}periodic Au\` or \`${ctx.prefix}periodic 79\``));
    const el = PERIODIC_ELEMENTS.find(
      ([num, sym, name]) => String(num) === q || sym.toLowerCase() === q || name.toLowerCase() === q
    );
    if (!el) return void (await ctx.reply(`Element "${q}" not found.`));
    await ctx.reply(`*${el[2]} (${el[1]})*\n• Atomic Number: ${el[0]}\n• Atomic Mass: ${el[3]} u\n• Group: ${el[4]}`);
  }, 1);

  reg('httpcode', 'Explain any HTTP status code (e.g. 404, 429, 502)', 'httpcode <code>', async (ctx) => {
    const code = Number(ctx.args[0]);
    const label = HTTP_CODES[code];
    if (!label) return void (await ctx.reply(`Unknown HTTP code. Try 200, 201, 400, 401, 403, 404, 429, 500, 502, 503.`));
    await ctx.reply(`HTTP *${code}* — ${label}`);
  }, 1);

  reg('fancy', 'Format text in stylish Unicode fonts (bold, script, mono, smallcaps)', 'fancy <text>', async (ctx) => {
    const input = ctx.rawArgs.trim();
    if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}fancy MARISEL ULTRA\``));
    await ctx.reply(
      [
        `• Bold: ${mapChars(input, BOLD_CHARS)}`,
        `• Script: ${mapChars(input, SCRIPT_CHARS)}`,
        `• Mono: ${mapChars(input, MONO_CHARS)}`,
        `• SmallCaps: ${Array.from(input.toLowerCase()).map((c) => SMALL_CAPS_MAP[c] || c).join('')}`,
      ].join('\n')
    );
  }, 1);

  reg('roll', 'Roll a die with custom sides (default 6)', 'roll [sides]', async (ctx) => {
    const sides = Math.min(10000, Math.max(2, Number(ctx.args[0]) || 6));
    await ctx.reply(`Rolled a d${sides}: *${crypto.randomInt(1, sides + 1)}*`);
  }, 1);

  reg('flip', 'Flip a fair coin (Heads or Tails)', 'flip', async (ctx) => {
    await ctx.reply(`Coin Flip: *${crypto.randomInt(0, 2) === 0 ? 'Heads' : 'Tails'}*`);
  }, 1);

  reg('8ball', 'Ask the Magic 8-Ball a yes/no question', '8ball <question>', async (ctx) => {
    if (!ctx.rawArgs.trim()) return void (await ctx.reply(`Usage: \`${ctx.prefix}8ball Will it rain today?\``));
    await ctx.reply(`*8-Ball*: ${EIGHT_BALL[crypto.randomInt(0, EIGHT_BALL.length)]}`);
  }, 1);

  reg('choose', 'Randomly pick one option from a pipe/comma list', 'choose <a | b | c>', async (ctx) => {
    const opts = ctx.rawArgs.split(/[|,]/).map((s) => s.trim()).filter(Boolean);
    if (opts.length < 2) return void (await ctx.reply(`Usage: \`${ctx.prefix}choose Pizza | Tacos | Ramen\``));
    await ctx.reply(`Chosen: *${opts[crypto.randomInt(0, opts.length)]}*`);
  }, 1);

  reg('rps', 'Play Rock-Paper-Scissors against the bot', 'rps <rock|paper|scissors>', async (ctx) => {
    const user = (ctx.args[0] || '').toLowerCase();
    const valid = ['rock', 'paper', 'scissors'] as const;
    if (!valid.includes(user as (typeof valid)[number])) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}rps rock\``));
    }
    const bot = valid[crypto.randomInt(0, 3)];
    const win =
      (user === 'rock' && bot === 'scissors') ||
      (user === 'paper' && bot === 'rock') ||
      (user === 'scissors' && bot === 'paper');
    const outcome = user === bot ? 'Draw!' : win ? 'You Win!' : 'Bot Wins!';
    await ctx.reply(`You: *${user}* · Bot: *${bot}* → *${outcome}*`);
  }, 1);

  reg('remind', 'Schedule an active reminder message in this chat', 'remind <minutes> <message>', async (ctx) => {
    const mins = Number(ctx.args[0]);
    const note = ctx.args.slice(1).join(' ').trim();
    if (!Number.isFinite(mins) || mins <= 0 || mins > 1440 || !note) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}remind 15 Check server deployment\``));
    }
    await ctx.reply(`Reminder scheduled for *${mins} minute(s)* from now.`);
    setTimeout(() => {
      ctx.sendToChat(ctx.chatJid, {
        text: `*Reminder for @${ctx.senderPhone}*\n\n${note}`,
        mentions: [ctx.senderJid],
      }).catch(() => {});
    }, mins * 60_000);
  }, 2);
}

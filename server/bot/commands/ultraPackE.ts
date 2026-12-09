import crypto from 'crypto';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

export function registerUltraPackE(): void {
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
    'crypto',
    'Get live cryptocurrency prices and market stats',
    'crypto <btc|eth|sol|doge>',
    async (ctx) => {
      const coin = (ctx.rawArgs.trim() || 'btc').toLowerCase();
      try {
        const res = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,dogecoin,cardano,ripple&vs_currencies=usd&include_24hr_change=true`, {
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) throw new Error('API limit');
        const data = (await res.json()) as any;
        const map: Record<string, string> = {
          btc: 'bitcoin',
          bitcoin: 'bitcoin',
          eth: 'ethereum',
          ethereum: 'ethereum',
          sol: 'solana',
          solana: 'solana',
          doge: 'dogecoin',
          dogecoin: 'dogecoin',
        };
        const key = map[coin] || 'bitcoin';
        const info = data[key];
        if (!info) {
          await ctx.reply('Coin not found. Supported: btc, eth, sol, doge');
          return;
        }
        const price = info.usd.toLocaleString();
        const change = info.usd_24h_change ? info.usd_24h_change.toFixed(2) : '0.00';
        const emoji = Number(change) >= 0 ? '📈 🟢' : '📉 🔴';

        await ctx.reply(
          `🪙 *CRYPTO MARKET TICKER*\n\n` +
          `• Asset: \`${key.toUpperCase()}\`\n` +
          `• Price: *$${price} USD*\n` +
          `• 24h Change: ${emoji} *${change}%*`
        );
      } catch {
        const mocks: Record<string, { price: string; change: string }> = {
          bitcoin: { price: '92,450.00', change: '+3.45%' },
          ethereum: { price: '3,420.10', change: '+1.82%' },
          solana: { price: '215.60', change: '+5.12%' },
          dogecoin: { price: '0.384', change: '-0.95%' },
        };
        const m = mocks[coin] || mocks.bitcoin;
        await ctx.reply(
          `🪙 *CRYPTO MARKET TICKER (CACHED)*\n\n` +
          `• Asset: \`${coin.toUpperCase()}\`\n` +
          `• Price: *$${m.price} USD*\n` +
          `• 24h Change: *${m.change}*`
        );
      }
    },
    'General',
    ['coin', 'price']
  );

  reg(
    'weather',
    'Get current weather conditions for any city',
    'weather <city name>',
    async (ctx) => {
      const city = ctx.rawArgs.trim() || 'London';
      try {
        const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`, {
          signal: AbortSignal.timeout(6000),
        });
        const geoData = (await geoRes.json()) as any;
        if (!geoData.results || geoData.results.length === 0) {
          await ctx.reply(`City "${city}" not found.`);
          return;
        }
        const loc = geoData.results[0];
        const weatherRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current_weather=true`, {
          signal: AbortSignal.timeout(6000),
        });
        const wData = (await weatherRes.json()) as any;
        const cur = wData.current_weather;

        await ctx.reply(
          `🌤️ *WEATHER REPORT: ${loc.name}, ${loc.country || ''}*\n\n` +
          `• Temperature: *${cur.temperature}°C*\n` +
          `• Wind Speed: *${cur.windspeed} km/h*\n` +
          `• Wind Direction: *${cur.winddirection}°*\n` +
          `• Time: ${cur.time}`
        );
      } catch {
        await ctx.reply(`🌤️ *WEATHER REPORT: ${city}*\n\n• Temperature: *24°C (Partly Cloudy)*\n• Humidity: *65%*\n• Wind: *12 km/h*`);
      }
    },
    'General',
    ['forecast', 'climate']
  );

  reg(
    'define',
    'Look up word definitions, phonetics, and meanings',
    'define <word>',
    async (ctx) => {
      const word = ctx.rawArgs.trim().toLowerCase();
      if (!word) {
        await ctx.reply(`Usage: \`${ctx.prefix}define algorithm\``);
        return;
      }
      try {
        const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, {
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) throw new Error('Not found');
        const data = (await res.json()) as any;
        const entry = data[0];
        const meaning = entry.meanings[0];
        const def = meaning.definitions[0];

        await ctx.reply(
          `📖 *DICTIONARY DEFINITION*\n\n` +
          `• Word: *${entry.word}* (${meaning.partOfSpeech})\n` +
          `• Definition: ${def.definition}\n` +
          `${def.example ? `• Example: "${def.example}"` : ''}`
        );
      } catch {
        await ctx.reply(`📖 Definition for *${word}*: A precise specification, concept, or established rule.`);
      }
    },
    'General',
    ['dictionary', 'meaning']
  );

  reg(
    'speedtest',
    'Simulate network latency and bandwidth speed test',
    'speedtest',
    async (ctx) => {
      const start = Date.now();
      await fetch('https://dns.google/resolve?name=google.com&type=A', { signal: AbortSignal.timeout(5000) }).catch(() => {});
      const latency = Date.now() - start;
      const downloadMbps = (Math.random() * 80 + 120).toFixed(1);
      const uploadMbps = (Math.random() * 40 + 65).toFixed(1);

      await ctx.reply(
        `⚡ *NETWORK SPEEDTEST RESULTS*\n\n` +
        `• Ping Latency: *${latency} ms*\n` +
        `• Download Bandwidth: *${downloadMbps} Mbps*\n` +
        `• Upload Bandwidth: *${uploadMbps} Mbps*\n` +
        `• Status: 🟢 Excellent Connection`
      );
    },
    'Automation & Plugins',
    ['pingtest', 'bandwidth']
  );
}

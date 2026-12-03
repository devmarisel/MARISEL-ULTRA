import crypto from 'crypto';
import type { CommandCategory } from '../../types.ts';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

function regA(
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

async function fetchJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'MARISEL-X-ULTRA/2.0', Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function fetchTextSafe(url: string, timeoutMs = 8000): Promise<string> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'MARISEL-X-ULTRA/2.0' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^(127\.|10\.|192\.168\.|169\.254\.)/.test(h)) return true;
  const m = h.match(/^172\.(\d+)\./);
  return Boolean(m && Number(m[1]) >= 16 && Number(m[1]) <= 31);
}

function sanitizePublicDomain(raw: string): string {
  const cleaned = raw.trim().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0].toLowerCase();
  if (!cleaned || !cleaned.includes('.') || isBlockedHost(cleaned)) {
    throw new Error('Provide a valid public domain name (e.g. github.com).');
  }
  return cleaned;
}

function getInputText(ctx: CommandContext): string {
  const q = ctx.msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  const quoted =
    q?.conversation ||
    q?.extendedTextMessage?.text ||
    q?.imageMessage?.caption ||
    q?.videoMessage?.caption ||
    '';
  return (ctx.rawArgs.trim() || quoted.trim()).trim();
}

export function registerUltraPackA(): void {
  // =========================================================================
  // 1. LIVE WEB, KNOWLEDGE, SPACE, SCIENCE & PACKAGE APIS (45 commands)
  // =========================================================================
  regA('Web & Fun', 'pypi', 'Look up Python PyPI package latest version, summary & homepage', 'pypi <package>', async (ctx) => {
    const pkg = ctx.args[0]?.trim().toLowerCase();
    if (!pkg) { await ctx.reply(`Usage: \`${ctx.prefix}pypi fastapi\``); return; }
    const d = await fetchJson<{ info?: { name?: string; version?: string; summary?: string; author?: string; license?: string; home_page?: string; project_url?: string } }>(`https://pypi.org/pypi/${encodeURIComponent(pkg)}/json`);
    const i = d.info || {};
    await ctx.reply(`*🐍 PyPI: ${i.name || pkg} v${i.version || '?'}*\n• Summary: ${i.summary || 'N/A'}\n• Author: ${i.author || 'Unknown'}\n• License: ${i.license || 'N/A'}\n• URL: ${i.home_page || i.project_url || `https://pypi.org/project/${pkg}`}`);
  });

  regA('Web & Fun', 'crates', 'Look up Rust crate stats, downloads & latest version on Crates.io', 'crates <crate>', async (ctx) => {
    const pkg = ctx.args[0]?.trim().toLowerCase();
    if (!pkg) { await ctx.reply(`Usage: \`${ctx.prefix}crates serde\``); return; }
    const d = await fetchJson<{ crate?: { name?: string; max_version?: string; downloads?: number; description?: string; repository?: string } }>(`https://crates.io/api/v1/crates/${encodeURIComponent(pkg)}`);
    const c = d.crate || {};
    await ctx.reply(`*🦀 Crate: ${c.name || pkg} v${c.max_version || '?'}*\n• Downloads: ${(c.downloads || 0).toLocaleString()}\n• Description: ${(c.description || '').slice(0, 220)}\n• Repo: ${c.repository || `https://crates.io/crates/${pkg}`}`);
  });

  regA('Web & Fun', 'dockerhub', 'Look up Docker Hub official/community image pulls & stars', 'dockerhub <image>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    if (!q) { await ctx.reply(`Usage: \`${ctx.prefix}dockerhub nginx\``); return; }
    const d = await fetchJson<{ results?: Array<{ repo_name?: string; short_description?: string; star_count?: number; pull_count?: number; is_official?: boolean }> }>(`https://hub.docker.com/v2/search/repositories/?query=${encodeURIComponent(q)}&page_size=5`);
    const rows = (d.results || []).slice(0, 5);
    if (!rows.length) { await ctx.reply(`No Docker images found for "${q}".`); return; }
    await ctx.reply(`*🐳 Docker Hub: "${q}"*\n\n` + rows.map((r, i) => `${i + 1}. *${r.repo_name}*${r.is_official ? ' [Official]' : ''}\n   ⭐ ${r.star_count ?? 0} · ⬇ ${(r.pull_count ?? 0).toLocaleString()}\n   ${(r.short_description || '').slice(0, 100)}`).join('\n\n'));
  });

  regA('Web & Fun', 'rubygems', 'Look up RubyGem package version, downloads & authors', 'rubygems <gem>', async (ctx) => {
    const gem = ctx.args[0]?.trim();
    if (!gem) { await ctx.reply(`Usage: \`${ctx.prefix}rubygems rails\``); return; }
    const d = await fetchJson<{ name?: string; version?: string; downloads?: number; info?: string; project_uri?: string }>(`https://rubygems.org/api/v1/gems/${encodeURIComponent(gem)}.json`);
    await ctx.reply(`*💎 RubyGem: ${d.name || gem} v${d.version || '?'}*\n• Downloads: ${(d.downloads || 0).toLocaleString()}\n• Info: ${(d.info || '').slice(0, 240)}\n• URL: ${d.project_uri || ''}`);
  });

  regA('Web & Fun', 'packagist', 'Search PHP Composer packages on Packagist', 'packagist <query>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    if (!q) { await ctx.reply(`Usage: \`${ctx.prefix}packagist laravel/framework\``); return; }
    const d = await fetchJson<{ results?: Array<{ name: string; description: string; downloads: number; url: string }> }>(`https://packagist.org/search.json?q=${encodeURIComponent(q)}&per_page=5`);
    const rows = d.results || [];
    if (!rows.length) { await ctx.reply(`No PHP packages found for "${q}".`); return; }
    await ctx.reply(`*🐘 Packagist: "${q}"*\n\n` + rows.map((r, i) => `${i + 1}. *${r.name}* (${r.downloads.toLocaleString()} dl)\n   ${r.description.slice(0, 100)}\n   ${r.url}`).join('\n\n'));
  });

  regA('Web & Fun', 'stackoverflow', 'Search answered StackOverflow programming questions', 'stackoverflow <error or question>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    if (!q) { await ctx.reply(`Usage: \`${ctx.prefix}stackoverflow react useEffect cleanup\``); return; }
    const d = await fetchJson<{ items?: Array<{ title: string; link: string; score: number; answer_count: number; is_answered: boolean }> }>(`https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(q)}&site=stackoverflow&pagesize=5`);
    const items = d.items || [];
    if (!items.length) { await ctx.reply(`No StackOverflow results for "${q}".`); return; }
    await ctx.reply(`*🟧 StackOverflow: "${q}"*\n\n` + items.map((x, i) => `${i + 1}. *${x.title.replace(/&#39;/g, "'").replace(/&quot;/g, '"')}*\n   ▲ ${x.score} · ${x.answer_count} answers ${x.is_answered ? '✅' : ''}\n   ${x.link}`).join('\n\n'));
  }, ['so']);

  regA('Web & Fun', 'devto', 'Fetch trending developer articles on Dev.to by tag', 'devto [tag]', async (ctx) => {
    const tag = (ctx.args[0] || 'programming').replace(/[^a-z0-9]/gi, '').toLowerCase();
    const list = await fetchJson<Array<{ title: string; url: string; public_reactions_count: number; user?: { name?: string } }>>(`https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&per_page=5`);
    if (!list.length) { await ctx.reply(`No Dev.to articles found for #${tag}.`); return; }
    await ctx.reply(`*👩‍💻 Dev.to #${tag}*\n\n` + list.map((a, i) => `${i + 1}. *${a.title}*\n   ❤️ ${a.public_reactions_count} · ${a.user?.name || 'Dev'}\n   ${a.url}`).join('\n\n'));
  });

  regA('Web & Fun', 'arxiv', 'Search latest academic research papers on arXiv', 'arxiv <topic>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    if (!q) { await ctx.reply(`Usage: \`${ctx.prefix}arxiv transformer attention\``); return; }
    const xml = await fetchTextSafe(`https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(q)}&start=0&max_results=4`);
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];
    if (!entries.length) { await ctx.reply(`No arXiv papers found for "${q}".`); return; }
    const rows = entries.map((m, i) => {
      const b = m[1];
      const title = (/<title>([\s\S]*?)<\/title>/.exec(b)?.[1] || 'Paper').replace(/\s+/g, ' ').trim();
      const id = /<id>([\s\S]*?)<\/id>/.exec(b)?.[1]?.trim() || '';
      const sum = (/<summary>([\s\S]*?)<\/summary>/.exec(b)?.[1] || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      return `${i + 1}. *${title}*\n   ${sum}...\n   ${id}`;
    });
    await ctx.reply(`*📚 arXiv Research: "${q}"*\n\n${rows.join('\n\n')}`);
  });

  regA('Web & Fun', 'openlibrary', 'Search books & authors globally via OpenLibrary', 'openlibrary <book title or author>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    if (!q) { await ctx.reply(`Usage: \`${ctx.prefix}openlibrary Clean Code\``); return; }
    const d = await fetchJson<{ docs?: Array<{ title?: string; author_name?: string[]; first_publish_year?: number; key?: string }> }>(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=5`);
    const docs = d.docs || [];
    if (!docs.length) { await ctx.reply(`No books matched "${q}".`); return; }
    await ctx.reply(`*📖 OpenLibrary: "${q}"*\n\n` + docs.map((b, i) => `${i + 1}. *${b.title}* (${b.first_publish_year || '?'})\n   Author: ${(b.author_name || ['Unknown']).slice(0, 2).join(', ')}\n   https://openlibrary.org${b.key || ''}`).join('\n\n'));
  }, ['booksearch']);

  regA('Web & Fun', 'synonyms', 'Find English synonyms for any word via Datamuse', 'synonyms <word>', async (ctx) => {
    const w = ctx.args[0]?.trim();
    if (!w) { await ctx.reply(`Usage: \`${ctx.prefix}synonyms resilient\``); return; }
    const list = await fetchJson<Array<{ word: string }>>(`https://api.datamuse.com/words?rel_syn=${encodeURIComponent(w)}&max=16`);
    await ctx.reply(list.length ? `*Synonyms for "${w}":*\n${list.map((x) => x.word).join(', ')}` : `No synonyms found for "${w}".`);
  });

  regA('Web & Fun', 'antonyms', 'Find English antonyms (opposites) for a word', 'antonyms <word>', async (ctx) => {
    const w = ctx.args[0]?.trim();
    if (!w) { await ctx.reply(`Usage: \`${ctx.prefix}antonyms expand\``); return; }
    const list = await fetchJson<Array<{ word: string }>>(`https://api.datamuse.com/words?rel_ant=${encodeURIComponent(w)}&max=16`);
    await ctx.reply(list.length ? `*Antonyms for "${w}":*\n${list.map((x) => x.word).join(', ')}` : `No antonyms found for "${w}".`);
  });

  regA('Web & Fun', 'rhyme', 'Find rhyming words for songwriting or poetry', 'rhyme <word>', async (ctx) => {
    const w = ctx.args[0]?.trim();
    if (!w) { await ctx.reply(`Usage: \`${ctx.prefix}rhyme night\``); return; }
    const list = await fetchJson<Array<{ word: string }>>(`https://api.datamuse.com/words?rel_rhy=${encodeURIComponent(w)}&max=20`);
    await ctx.reply(list.length ? `*Rhymes with "${w}":*\n${list.map((x) => x.word).join(', ')}` : `No rhymes found for "${w}".`);
  });

  regA('Web & Fun', 'aqi', 'Check live Air Quality Index (PM2.5, PM10, Ozone) for a city', 'aqi <city>', async (ctx) => {
    const city = ctx.rawArgs.trim();
    if (!city) { await ctx.reply(`Usage: \`${ctx.prefix}aqi London\``); return; }
    const geo = await fetchJson<{ results?: Array<{ name: string; country?: string; latitude: number; longitude: number }> }>(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`);
    const loc = geo.results?.[0];
    if (!loc) { await ctx.reply(`City "${city}" not found.`); return; }
    const aq = await fetchJson<{ current?: { us_aqi?: number; pm2_5?: number; pm10?: number; ozone?: number } }>(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${loc.latitude}&longitude=${loc.longitude}&current=us_aqi,pm2_5,pm10,ozone`);
    const c = aq.current || {};
    const status = (c.us_aqi ?? 0) <= 50 ? 'Good' : (c.us_aqi ?? 0) <= 100 ? 'Moderate' : (c.us_aqi ?? 0) <= 150 ? 'Sensitive Groups' : 'Unhealthy';
    await ctx.reply(`*🌬️ Air Quality: ${loc.name}, ${loc.country || ''}*\n• US AQI: *${c.us_aqi ?? 'N/A'}* (${status})\n• PM2.5: ${c.pm2_5 ?? 'N/A'} µg/m³\n• PM10: ${c.pm10 ?? 'N/A'} µg/m³\n• Ozone: ${c.ozone ?? 'N/A'} µg/m³`);
  });

  regA('Web & Fun', 'forecast7d', 'Get 7-day daily weather min/max temperature & rain forecast', 'forecast7d <city>', async (ctx) => {
    const city = ctx.rawArgs.trim();
    if (!city) { await ctx.reply(`Usage: \`${ctx.prefix}forecast7d Accra\``); return; }
    const geo = await fetchJson<{ results?: Array<{ name: string; country?: string; latitude: number; longitude: number }> }>(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`);
    const loc = geo.results?.[0];
    if (!loc) { await ctx.reply(`City "${city}" not found.`); return; }
    const w = await fetchJson<{ daily?: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_sum: number[] } }>(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto`);
    const d = w.daily;
    if (!d) { await ctx.reply('Forecast unavailable.'); return; }
    const lines = d.time.map((day, i) => `• ${day}: ${d.temperature_2m_min[i]}°C – ${d.temperature_2m_max[i]}°C · Rain ${d.precipitation_sum[i]}mm`);
    await ctx.reply(`*📅 7-Day Forecast: ${loc.name}*\n\n${lines.join('\n')}`);
  });

  regA('Web & Fun', 'uvindex', 'Check daily max UV radiation index & sunrise/sunset for a city', 'uvindex <city>', async (ctx) => {
    const city = ctx.rawArgs.trim();
    if (!city) { await ctx.reply(`Usage: \`${ctx.prefix}uvindex Lagos\``); return; }
    const geo = await fetchJson<{ results?: Array<{ name: string; country?: string; latitude: number; longitude: number }> }>(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`);
    const loc = geo.results?.[0];
    if (!loc) { await ctx.reply(`City "${city}" not found.`); return; }
    const w = await fetchJson<{ daily?: { uv_index_max: number[]; sunrise: string[]; sunset: string[] } }>(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&daily=uv_index_max,sunrise,sunset&timezone=auto&forecast_days=1`);
    const d = w.daily;
    await ctx.reply(`*☀️ Solar & UV: ${loc.name}*\n• Max UV Index: *${d?.uv_index_max?.[0] ?? 'N/A'}*\n• Sunrise: ${d?.sunrise?.[0]?.split('T')[1] || 'N/A'}\n• Sunset: ${d?.sunset?.[0]?.split('T')[1] || 'N/A'}`);
  });

  regA('Web & Fun', 'quakes', 'Fetch 5 latest global earthquakes >= M4.5 from USGS live feed', 'quakes', async (ctx) => {
    const d = await fetchJson<{ features?: Array<{ properties: { mag: number; place: string; time: number } }> }>('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson');
    const list = (d.features || []).slice(0, 6);
    if (!list.length) { await ctx.reply('No recent M4.5+ earthquakes in the past 24h.'); return; }
    await ctx.reply(`*🌋 Recent Global Earthquakes (M4.5+)*\n\n` + list.map((f, i) => `${i + 1}. *M${f.properties.mag.toFixed(1)}* — ${f.properties.place} (${new Date(f.properties.time).toISOString().slice(11, 16)} UTC)`).join('\n'));
  });

  regA('Web & Fun', 'spacecrew', 'List astronauts currently in Earth orbit right now', 'spacecrew', async (ctx) => {
    const d = await fetchJson<{ number?: number; people?: Array<{ name: string; craft: string }> }>('http://api.open-notify.org/astros.json');
    const people = d.people || [];
    await ctx.reply(`*👨‍🚀 Humans Currently in Space (${d.number ?? people.length})*\n\n` + people.map((p, i) => `${i + 1}. *${p.name}* (${p.craft})`).join('\n'));
  });

  regA('Web & Fun', 'feargreed', 'Check live Crypto Fear & Greed Market Sentiment Index', 'feargreed', async (ctx) => {
    const d = await fetchJson<{ data?: Array<{ value: string; value_classification: string; timestamp: string }> }>('https://api.alternative.me/fng/?limit=3');
    const rows = d.data || [];
    if (!rows.length) { await ctx.reply('Fear & Greed index unavailable.'); return; }
    await ctx.reply(`*📊 Crypto Fear & Greed Index*\n\n` + rows.map((x, i) => `${i === 0 ? 'Today' : `${i}d ago`}: *${x.value}/100* — ${x.value_classification}`).join('\n'));
  });

  regA('Web & Fun', 'topcoins', 'List top 8 live cryptocurrencies by market cap via CoinLore', 'topcoins', async (ctx) => {
    const d = await fetchJson<{ data?: Array<{ rank: number; symbol: string; name: string; price_usd: string; percent_change_24h: string }> }>('https://api.coinlore.net/api/tickers/?limit=8');
    const rows = d.data || [];
    await ctx.reply(`*🪙 Top Cryptocurrencies*\n\n` + rows.map((c) => `#${c.rank} *${c.name} (${c.symbol})*: $${Number(c.price_usd).toLocaleString()} (${Number(c.percent_change_24h) >= 0 ? '+' : ''}${c.percent_change_24h}%)`).join('\n'));
  });

  regA('Web & Fun', 'hackerask', 'Fetch top 5 Ask HN developer discussion threads', 'hackerask', async (ctx) => {
    const ids = await fetchJson<number[]>('https://hacker-news.firebaseio.com/v0/askstories.json');
    const items = await Promise.all(ids.slice(0, 5).map((id) => fetchJson<{ title: string; id: number; score: number }>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)));
    await ctx.reply(`*❓ Ask Hacker News*\n\n` + items.map((x, i) => `${i + 1}. *${x.title}* (▲${x.score})\n   https://news.ycombinator.com/item?id=${x.id}`).join('\n\n'));
  });

  regA('Web & Fun', 'hackershow', 'Fetch top 5 Show HN engineering launches', 'hackershow', async (ctx) => {
    const ids = await fetchJson<number[]>('https://hacker-news.firebaseio.com/v0/showstories.json');
    const items = await Promise.all(ids.slice(0, 5).map((id) => fetchJson<{ title: string; url?: string; id: number; score: number }>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)));
    await ctx.reply(`*🚀 Show Hacker News*\n\n` + items.map((x, i) => `${i + 1}. *${x.title}* (▲${x.score})\n   ${x.url || `https://news.ycombinator.com/item?id=${x.id}`}`).join('\n\n'));
  });

  regA('Web & Fun', 'githubuser', 'Inspect GitHub user followers, repos & bio', 'githubuser <username>', async (ctx) => {
    const u = ctx.args[0]?.trim();
    if (!u) { await ctx.reply(`Usage: \`${ctx.prefix}githubuser torvalds\``); return; }
    const d = await fetchJson<{ login: string; name?: string; bio?: string; public_repos: number; followers: number; following: number; location?: string; html_url: string }>(`https://api.github.com/users/${encodeURIComponent(u)}`);
    await ctx.reply(`*🐙 GitHub: @${d.login}*${d.name ? ` (${d.name})` : ''}\n• Repos: ${d.public_repos} · Followers: ${d.followers.toLocaleString()} · Following: ${d.following}\n${d.location ? `• Location: ${d.location}\n` : ''}${d.bio ? `• Bio: ${d.bio}\n` : ''}• Profile: ${d.html_url}`);
  });

  regA('Web & Fun', 'githubrepos', 'List top 5 public GitHub repositories for a user', 'githubrepos <username>', async (ctx) => {
    const u = ctx.args[0]?.trim();
    if (!u) { await ctx.reply(`Usage: \`${ctx.prefix}githubrepos vercel\``); return; }
    const repos = await fetchJson<Array<{ full_name: string; stargazers_count: number; language?: string; html_url: string }>>(`https://api.github.com/users/${encodeURIComponent(u)}/repos?sort=updated&per_page=5`);
    if (!repos.length) { await ctx.reply(`No public repos found for "${u}".`); return; }
    await ctx.reply(`*📁 GitHub Repos (@${u})*\n\n` + repos.map((r, i) => `${i + 1}. *${r.full_name}* (⭐ ${r.stargazers_count}${r.language ? ` · ${r.language}` : ''})\n   ${r.html_url}`).join('\n\n'));
  });

  regA('Web & Fun', 'cocktail', 'Look up a drink/mocktail recipe and ingredients', 'cocktail <name>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    const url = q ? `https://www.thecocktaildb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}` : 'https://www.thecocktaildb.com/api/json/v1/1/random.php';
    const d = await fetchJson<{ drinks?: Array<Record<string, string | null>> }>(url);
    const drink = d.drinks?.[0];
    if (!drink) { await ctx.reply(`No drink recipe found for "${q}".`); return; }
    const ings: string[] = [];
    for (let i = 1; i <= 15; i++) {
      const ing = drink[`strIngredient${i}`];
      const meas = drink[`strMeasure${i}`];
      if (ing) ings.push(`• ${meas ? `${meas.trim()} ` : ''}${ing}`);
    }
    await ctx.reply(`*🍹 ${drink.strDrink}* (${drink.strAlcoholic})\n\n*Ingredients:*\n${ings.join('\n')}\n\n*Instructions:* ${drink.strInstructions}`);
  });

  regA('Web & Fun', 'uselessfact', 'Fetch a verified surprising science/history fact', 'uselessfact', async (ctx) => {
    const d = await fetchJson<{ text: string }>('https://uselessfacts.jsph.pl/api/v2/facts/random?language=en');
    await ctx.reply(`*💡 Fact:*\n${d.text}`);
  });

  regA('Web & Fun', 'catfact', 'Fetch a verified random feline science fact', 'catfact', async (ctx) => {
    const d = await fetchJson<{ fact: string }>('https://catfact.ninja/fact');
    await ctx.reply(`*🐱 Cat Fact:*\n${d.fact}`);
  });

  regA('Web & Fun', 'numberfact', 'Fetch an interesting mathematical or historical fact about a number', 'numberfact [number]', async (ctx) => {
    const n = ctx.args[0] && /^\d+$/.test(ctx.args[0]) ? ctx.args[0] : 'random';
    const txt = await fetchTextSafe(`http://numbersapi.com/${n}`);
    await ctx.reply(`*🔢 Number Fact:*\n${txt}`);
  });

  regA('Web & Fun', 'holidays', 'List upcoming public national holidays for a 2-letter country code (e.g. GH, US, NG)', 'holidays <CC> [year]', async (ctx) => {
    const cc = (ctx.args[0] || 'US').toUpperCase().slice(0, 2);
    const yr = /^\d{4}$/.test(ctx.args[1] || '') ? ctx.args[1] : String(new Date().getFullYear());
    const list = await fetchJson<Array<{ date: string; localName: string; name: string }>>(`https://date.nager.at/api/v3/PublicHolidays/${yr}/${encodeURIComponent(cc)}`);
    if (!list.length) { await ctx.reply(`No holiday data found for ${cc} (${yr}).`); return; }
    await ctx.reply(`*📅 Public Holidays — ${cc} (${yr})*\n\n` + list.slice(0, 12).map((h) => `• ${h.date}: *${h.name}*`).join('\n'));
  });

  regA('Web & Fun', 'capital', 'Get capital city, region, currencies & languages for a country', 'capital <country>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    if (!q) { await ctx.reply(`Usage: \`${ctx.prefix}capital Ghana\``); return; }
    const d = await fetchJson<Array<{ name?: { common?: string }; capital?: string[]; region?: string; population?: number; languages?: Record<string, string> }>>(`https://restcountries.com/v3.1/name/${encodeURIComponent(q)}`);
    const c = d[0];
    if (!c) { await ctx.reply(`Country "${q}" not found.`); return; }
    await ctx.reply(`*🌍 ${c.name?.common || q}*\n• Capital: ${(c.capital || ['N/A']).join(', ')}\n• Region: ${c.region || 'N/A'}\n• Population: ${(c.population || 0).toLocaleString()}\n• Languages: ${Object.values(c.languages || {}).join(', ') || 'N/A'}`);
  });

  regA('Web & Fun', 'wikipic', 'Get Wikipedia summary + main article image URL for a topic', 'wikipic <topic>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    if (!q) { await ctx.reply(`Usage: \`${ctx.prefix}wikipic Alan Turing\``); return; }
    const d = await fetchJson<{ title: string; extract: string; thumbnail?: { source?: string }; content_urls?: { desktop?: { page?: string } } }>(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q)}`);
    const msg = `*📘 ${d.title}*\n\n${(d.extract || '').slice(0, 600)}\n\n• ${d.content_urls?.desktop?.page || ''}`;
    if (d.thumbnail?.source && ctx.chatJid !== 'dashboard@local') {
      await ctx.sendToChat(ctx.chatJid, { image: { url: d.thumbnail.source }, caption: msg }, ctx.msg).catch(() => ctx.reply(msg));
    } else {
      await ctx.reply(msg);
    }
  });

  regA('Web & Fun', 'kanyequote', 'Fetch a live iconic Kanye West quote', 'kanyequote', async (ctx) => {
    const d = await fetchJson<{ quote: string }>('https://api.kanye.rest/');
    await ctx.reply(`"${d.quote}"\n\n— *Kanye West*`);
  });

  regA('Web & Fun', 'programmingquote', 'Fetch a software engineering wisdom quote', 'programmingquote', async (ctx) => {
    try {
      const d = await fetchJson<{ quote: string; author: string }>('https://programming-quotesapi.vercel.app/api/random');
      await ctx.reply(`"${d.quote}"\n\n— *${d.author}*`);
    } catch {
      await ctx.reply('"Programs must be written for people to read, and only incidentally for machines to execute."\n\n— *Harold Abelson*');
    }
  });

  regA('Web & Fun', 'brewery', 'Search craft breweries by city or name', 'brewery <city>', async (ctx) => {
    const q = ctx.rawArgs.trim() || 'austin';
    const rows = await fetchJson<Array<{ name: string; city: string; state: string; website_url?: string }>>(`https://api.openbrewerydb.org/v1/breweries?by_city=${encodeURIComponent(q)}&per_page=5`);
    if (!rows.length) { await ctx.reply(`No breweries found for "${q}".`); return; }
    await ctx.reply(`*🍺 Breweries in ${q}*\n\n` + rows.map((b, i) => `${i + 1}. *${b.name}* (${b.city}, ${b.state})${b.website_url ? `\n   ${b.website_url}` : ''}`).join('\n'));
  });

  regA('Web & Fun', 'universities', 'Search accredited universities worldwide by country or name', 'universities <country>', async (ctx) => {
    const c = ctx.rawArgs.trim() || 'Ghana';
    const list = await fetchJson<Array<{ name: string; web_pages?: string[]; country: string }>>(`http://universities.hipolabs.com/search?country=${encodeURIComponent(c)}`);
    if (!list.length) { await ctx.reply(`No universities matched "${c}".`); return; }
    await ctx.reply(`*🎓 Universities in ${c}*\n\n` + list.slice(0, 10).map((u, i) => `${i + 1}. *${u.name}*\n   ${u.web_pages?.[0] || ''}`).join('\n'));
  }, ['unis']);

  regA('Web & Fun', 'agify', 'Predict statistical average age for a first name', 'agify <first name>', async (ctx) => {
    const n = ctx.args[0]?.trim();
    if (!n) { await ctx.reply(`Usage: \`${ctx.prefix}agify michael\``); return; }
    const d = await fetchJson<{ name: string; age: number | null; count: number }>(`https://api.agify.io?name=${encodeURIComponent(n)}`);
    await ctx.reply(`*📊 Name Age Estimate (${d.name})*\n• Predicted Age: ${d.age ?? 'Unknown'} years\n• Sample Size: ${(d.count || 0).toLocaleString()}`);
  });

  regA('Web & Fun', 'nationalize', 'Predict likely countries of origin for a surname/name', 'nationalize <name>', async (ctx) => {
    const n = ctx.args[0]?.trim();
    if (!n) { await ctx.reply(`Usage: \`${ctx.prefix}nationalize mensah\``); return; }
    const d = await fetchJson<{ name: string; country?: Array<{ country_id: string; probability: number }> }>(`https://api.nationalize.io?name=${encodeURIComponent(n)}`);
    const top = (d.country || []).slice(0, 4);
    await ctx.reply(top.length ? `*🌍 Name Origin Estimate (${d.name})*\n` + top.map((c) => `• ${c.country_id}: ${(c.probability * 100).toFixed(1)}%`).join('\n') : `No country distribution found for "${n}".`);
  });

  // =========================================================================
  // 2. DEVELOPER TOOLKIT: FORMATTERS, GENERATORS & INSPECTORS (75 commands)
  // =========================================================================
  regA('Developer', 'jsonminify', 'Minify valid JSON into a single compact line', 'jsonminify <json>', async (ctx) => {
    const raw = getInputText(ctx);
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}jsonminify { "a": 1, "b": 2 }\``); return; }
    await ctx.reply(JSON.stringify(JSON.parse(raw)));
  });

  regA('Developer', 'jsonkeys', 'List all nested dot-notation keys inside a JSON payload', 'jsonkeys <json>', async (ctx) => {
    const raw = getInputText(ctx);
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}jsonkeys {"user":{"name":"A"}}\``); return; }
    const obj = JSON.parse(raw);
    const keys: string[] = [];
    const walk = (v: any, p: string) => {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        for (const k of Object.keys(v)) walk(v[k], p ? `${p}.${k}` : k);
      } else if (Array.isArray(v)) {
        keys.push(`${p}[] (${v.length} items)`);
        if (v[0] && typeof v[0] === 'object') walk(v[0], `${p}[0]`);
      } else {
        keys.push(`${p}: ${typeof v}`);
      }
    };
    walk(obj, '');
    await ctx.reply(`*🔑 JSON Structure (${keys.length} fields)*\n\`\`\`\n${keys.slice(0, 45).join('\n')}\n\`\`\``);
  });

  regA('Developer', 'json2ts', 'Generate TypeScript interfaces from any JSON object', 'json2ts <json>', async (ctx) => {
    const raw = getInputText(ctx);
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}json2ts {"id":1,"name":"Marisel","active":true}\``); return; }
    const parsed = JSON.parse(raw);
    const sample = Array.isArray(parsed) ? parsed[0] || {} : parsed;
    const fields = Object.entries(sample).map(([k, v]) => {
      const t = v === null ? 'null' : Array.isArray(v) ? `${typeof v[0] === 'object' ? 'Record<string, unknown>' : typeof (v[0] ?? 'unknown')}[]` : typeof v;
      return `  ${/^[a-zA-Z_$][\w$]*$/.test(k) ? k : `'${k}'`}: ${t};`;
    });
    await ctx.reply(`\`\`\`ts\nexport interface GeneratedPayload {\n${fields.join('\n')}\n}\n\`\`\``);
  });

  regA('Developer', 'json2env', 'Convert a flat JSON object into .env KEY=VALUE format', 'json2env <json>', async (ctx) => {
    const raw = getInputText(ctx);
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}json2env {"port":3000,"nodeEnv":"production"}\``); return; }
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const lines = Object.entries(obj).map(([k, v]) => `${k.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase()}=${JSON.stringify(String(v ?? ''))}`);
    await ctx.reply(`\`\`\`env\n${lines.join('\n')}\n\`\`\``);
  });

  regA('Developer', 'env2json', 'Convert .env KEY=VALUE lines into a clean JSON object', 'env2json <env_lines>', async (ctx) => {
    const raw = getInputText(ctx);
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}env2json PORT=3000\nHOST=0.0.0.0\``); return; }
    const out: Record<string, string> = {};
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const idx = t.indexOf('=');
      if (idx > 0) {
        out[t.slice(0, idx).trim()] = t.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      }
    }
    await ctx.reply(`\`\`\`json\n${JSON.stringify(out, null, 2)}\n\`\`\``);
  });

  regA('Developer', 'csv2json', 'Convert CSV text with headers into a JSON array', 'csv2json <csv>', async (ctx) => {
    const raw = getInputText(ctx);
    if (!raw || !raw.includes('\n')) { await ctx.reply(`Usage: \`${ctx.prefix}csv2json name,role\\nAlex,Admin\``); return; }
    const lines = raw.split(/\r?\n/).filter((l) => l.trim());
    const headers = lines[0].split(',').map((h) => h.trim());
    const rows = lines.slice(1).map((line) => {
      const vals = line.split(',').map((v) => v.trim());
      return Object.fromEntries(headers.map((h, i) => [h, vals[i] ?? '']));
    });
    await ctx.reply(`\`\`\`json\n${JSON.stringify(rows.slice(0, 30), null, 2)}\n\`\`\``);
  });

  regA('Developer', 'json2csv', 'Convert an array of JSON objects into CSV format', 'json2csv <json_array>', async (ctx) => {
    const raw = getInputText(ctx);
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}json2csv [{"a":1,"b":2}]\``); return; }
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr) || arr.length === 0) { await ctx.reply('Provide a non-empty JSON array of objects.'); return; }
    const keys = Array.from(new Set(arr.flatMap((o) => Object.keys(o || {}))));
    const csv = [keys.join(','), ...arr.map((row) => keys.map((k) => `"${String(row?.[k] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    await ctx.reply(`\`\`\`csv\n${csv}\n\`\`\``);
  });

  regA('Developer', 'sqlformat', 'Format raw SQL queries with readable keyword line breaks', 'sqlformat <sql>', async (ctx) => {
    const raw = getInputText(ctx);
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}sqlformat select id, email from users where active = true order by created_at desc\``); return; }
    const formatted = raw
      .replace(/\s+/g, ' ')
      .replace(/\b(SELECT|FROM|WHERE|INNER JOIN|LEFT JOIN|RIGHT JOIN|JOIN|ON|GROUP BY|ORDER BY|HAVING|LIMIT|OFFSET|INSERT INTO|VALUES|UPDATE|SET|DELETE FROM)\b/gi, (m) => `\n${m.toUpperCase()}`)
      .trim();
    await ctx.reply(`\`\`\`sql\n${formatted}\n\`\`\``);
  });

  regA('Developer', 'cssminify', 'Minify CSS stylesheet rules by removing whitespace and comments', 'cssminify <css>', async (ctx) => {
    const raw = getInputText(ctx);
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}cssminify .card { padding: 16px; color: #fff; }\``); return; }
    const min = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{}:;,])\s*/g, '$1').replace(/;}/g, '}').trim();
    await ctx.reply(`\`\`\`css\n${min}\n\`\`\``);
  });

  regA('Developer', 'htmlminify', 'Minify HTML markup by collapsing comments and redundant spacing', 'htmlminify <html>', async (ctx) => {
    const raw = getInputText(ctx);
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}htmlminify <div>  <span>Hi</span>  </div>\``); return; }
    const min = raw.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
    await ctx.reply(`\`\`\`html\n${min}\n\`\`\``);
  });

  regA('Developer', 'xmlvalidate', 'Check XML/HTML tag nesting balance and report unclosed tags', 'xmlvalidate <xml>', async (ctx) => {
    const raw = getInputText(ctx);
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}xmlvalidate <root><item>1</item></root>\``); return; }
    const stack: string[] = [];
    const errors: string[] = [];
    const voidTags = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);
    for (const m of raw.matchAll(/<(\/?)([a-zA-Z0-9:_-]+)([^>]*)>/g)) {
      const [, closing, tag, attrs] = m;
      if (attrs.endsWith('/') || voidTags.has(tag.toLowerCase())) continue;
      if (!closing) stack.push(tag);
      else {
        const last = stack.pop();
        if (last !== tag) errors.push(`Mismatched </${tag}> (expected </${last || 'none'}>)`);
      }
    }
    if (stack.length) errors.push(`Unclosed tag(s): ${stack.join(', ')}`);
    await ctx.reply(errors.length ? `❌ *XML/HTML Validation Issues:*\n${errors.join('\n')}` : '✅ *Valid Balanced Markup:* All tags closed properly.');
  });

  regA('Developer', 'cronexplain', 'Explain any 5-field Cron schedule expression in plain English', 'cronexplain <m h dom mon dow>', async (ctx) => {
    const expr = ctx.rawArgs.trim();
    const parts = expr.split(/\s+/);
    if (parts.length !== 5) { await ctx.reply(`Usage: \`${ctx.prefix}cronexplain */15 9-17 * * 1-5\``); return; }
    const [min, hr, dom, mon, dow] = parts;
    const descField = (v: string, unit: string) =>
      v === '*' ? `every ${unit}` : v.startsWith('*/') ? `every ${v.slice(2)} ${unit}(s)` : `${unit} ${v}`;
    await ctx.reply(`*⏱ Cron Schedule Breakdown*\nExpression: \`${expr}\`\n• Minute: ${descField(min, 'minute')}\n• Hour: ${descField(hr, 'hour')}\n• Day of Month: ${descField(dom, 'day')}\n• Month: ${descField(mon, 'month')}\n• Day of Week: ${dow === '*' ? 'every day' : `day ${dow}`}`);
  });

  regA('Developer', 'chmod', 'Convert Linux chmod numeric mode (e.g. 755) or rwxr-xr-x symbolic permissions', 'chmod <755 or rwxr-xr-x>', async (ctx) => {
    const raw = (ctx.args[0] || '').trim();
    if (/^[0-7]{3}$/.test(raw)) {
      const map = ['---', '--x', '-w-', '-wx', 'r--', 'r-x', 'rw-', 'rwx'];
      const [o, g, e] = raw.split('').map(Number);
      await ctx.reply(`*🐧 chmod ${raw}*\n• Symbolic: \`-${map[o]}${map[g]}${map[e]}\`\n• Owner (${o}): ${map[o]}\n• Group (${g}): ${map[g]}\n• Public (${e}): ${map[e]}`);
    } else if (/^[rwx-]{9}$/.test(raw)) {
      const val = (s: string) => (s[0] === 'r' ? 4 : 0) + (s[1] === 'w' ? 2 : 0) + (s[2] === 'x' ? 1 : 0);
      const oct = `${val(raw.slice(0, 3))}${val(raw.slice(3, 6))}${val(raw.slice(6, 9))}`;
      await ctx.reply(`*🐧 Symbolic ${raw}*\n• Numeric: \`chmod ${oct}\``);
    } else {
      await ctx.reply(`Usage: \`${ctx.prefix}chmod 755\` or \`${ctx.prefix}chmod rwxr-xr-x\``);
    }
  });

  regA('Developer', 'portinfo', 'Identify standard service & security notes for any TCP/UDP port', 'portinfo <port>', async (ctx) => {
    const p = Number(ctx.args[0]);
    const table: Record<number, string> = {
      20: 'FTP Data', 21: 'FTP Control (plaintext auth — prefer SFTP/22)', 22: 'SSH / SFTP (Secure Shell)',
      23: 'Telnet (Insecure plaintext — disable)', 25: 'SMTP Mail Relay', 53: 'DNS (Domain Name System)',
      67: 'DHCP Server', 80: 'HTTP Web (redirect to 443)', 110: 'POP3 Mail', 123: 'NTP Time Sync',
      143: 'IMAP Mail', 161: 'SNMP Monitoring', 389: 'LDAP Directory', 443: 'HTTPS TLS Web',
      445: 'SMB File Sharing (never expose publicly)', 465: 'SMTPS (TLS)', 587: 'SMTP Submission',
      636: 'LDAPS (TLS)', 993: 'IMAPS (TLS)', 1433: 'MS SQL Server', 1521: 'Oracle DB',
      3000: 'Node.js / Dev Server', 3306: 'MySQL / MariaDB', 3389: 'RDP Remote Desktop (restrict via VPN)',
      5000: 'Flask / Dev API', 5432: 'PostgreSQL', 5900: 'VNC Remote Screen', 6379: 'Redis In-Memory Store',
      8000: 'Alt HTTP / Django', 8080: 'HTTP Proxy / Alt Web', 8443: 'Alt HTTPS', 9000: 'SonarQube / PHP-FPM',
      27017: 'MongoDB Database',
    };
    if (!Number.isInteger(p) || p < 1 || p > 65535) { await ctx.reply(`Usage: \`${ctx.prefix}portinfo 5432\``); return; }
    await ctx.reply(`*🔌 Port ${p}*\n• Service: ${table[p] || (p < 1024 ? 'Well-known system port' : p < 49152 ? 'Registered application port' : 'Dynamic / ephemeral client port')}`);
  });

  regA('Developer', 'mime', 'Look up official MIME Content-Type for a file extension', 'mime <ext>', async (ctx) => {
    const ext = (ctx.args[0] || '').replace(/^\./, '').toLowerCase();
    const mimes: Record<string, string> = {
      html: 'text/html', css: 'text/css', js: 'application/javascript', ts: 'application/typescript',
      json: 'application/json', xml: 'application/xml', yaml: 'application/yaml', yml: 'application/yaml',
      csv: 'text/csv', txt: 'text/plain', md: 'text/markdown', pdf: 'application/pdf',
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml',
      mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4',
      mp4: 'video/mp4', webm: 'video/webm', zip: 'application/zip', gz: 'application/gzip', wasm: 'application/wasm',
    };
    if (!ext) { await ctx.reply(`Usage: \`${ctx.prefix}mime mp3\``); return; }
    await ctx.reply(`*📄 .${ext} MIME Type:* \`${mimes[ext] || 'application/octet-stream'}\``);
  });

  regA('Developer', 'metagen', 'Generate SEO & OpenGraph HTML meta tags for a website', 'metagen <Title | Description | URL>', async (ctx) => {
    const raw = ctx.rawArgs.trim();
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}metagen MARISEL-X ULTRA | Next-gen platform | https://example.com\``); return; }
    const [title = 'My Website', desc = 'Modern web platform', url = 'https://example.com'] = raw.split('|').map((s) => s.trim());
    await ctx.reply(`\`\`\`html\n<title>${title}</title>\n<meta name="description" content="${desc}">\n<meta property="og:title" content="${title}">\n<meta property="og:description" content="${desc}">\n<meta property="og:url" content="${url}">\n<meta property="og:type" content="website">\n<meta name="twitter:card" content="summary_large_image">\n\`\`\``);
  });

  regA('Developer', 'robotstxt', 'Generate a clean robots.txt SEO policy file', 'robotstxt [sitemap_url]', async (ctx) => {
    const sitemap = ctx.args[0] || 'https://example.com/sitemap.xml';
    await ctx.reply(`\`\`\`txt\nUser-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n\nSitemap: ${sitemap}\n\`\`\``);
  });

  regA('Developer', 'sitemapgen', 'Generate an XML Sitemap from space/comma-separated URLs', 'sitemapgen <url1 url2 ...>', async (ctx) => {
    const urls = ctx.rawArgs.split(/[\s,]+/).filter((u) => /^https?:\/\//i.test(u));
    if (!urls.length) { await ctx.reply(`Usage: \`${ctx.prefix}sitemapgen https://site.com https://site.com/about\``); return; }
    const today = new Date().toISOString().slice(0, 10);
    const items = urls.slice(0, 15).map((u) => `  <url>\n    <loc>${u}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>0.8</priority>\n  </url>`).join('\n');
    await ctx.reply(`\`\`\`xml\n<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</urlset>\n\`\`\``);
  });

  regA('Developer', 'cssgradient', 'Generate a modern CSS linear-gradient rule & preview stops', 'cssgradient <color1> <color2> [angle]', async (ctx) => {
    const c1 = ctx.args[0] || '#10B981';
    const c2 = ctx.args[1] || '#0EA5E9';
    const deg = /^\d+$/.test(ctx.args[2] || '') ? `${ctx.args[2]}deg` : '135deg';
    await ctx.reply(`\`\`\`css\nbackground: linear-gradient(${deg}, ${c1} 0%, ${c2} 100%);\n\`\`\``);
  });

  regA('Developer', 'cssshadow', 'Generate clean multi-layer CSS box-shadow tokens', 'cssshadow [soft|card|glow]', async (ctx) => {
    const preset = (ctx.args[0] || 'card').toLowerCase();
    const map: Record<string, string> = {
      soft: 'box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.25);',
      card: 'box-shadow: 0 10px 30px -10px rgba(0, 0, 0, 0.45), 0 1px 0 rgba(255, 255, 255, 0.06) inset;',
      glow: 'box-shadow: 0 0 28px -4px rgba(16, 185, 129, 0.4);',
    };
    await ctx.reply(`\`\`\`css\n${map[preset] || map.card}\n\`\`\``);
  });

  regA('Developer', 'flexbox', 'Generate common responsive CSS Flexbox layout snippets', 'flexbox <center|between|col>', async (ctx) => {
    const mode = (ctx.args[0] || 'center').toLowerCase();
    const body = mode === 'between'
      ? 'display: flex;\nalign-items: center;\njustify-content: space-between;\ngap: 1rem;'
      : mode === 'col'
        ? 'display: flex;\nflex-direction: column;\ngap: 1rem;'
        : 'display: flex;\nalign-items: center;\njustify-content: center;';
    await ctx.reply(`\`\`\`css\n.container {\n  ${body.replace(/\n/g, '\n  ')}\n}\n\`\`\``);
  });

  regA('Developer', 'gridlayout', 'Generate responsive auto-fit CSS Grid boilerplate', 'gridlayout [min_px]', async (ctx) => {
    const min = Math.max(120, Math.min(500, Number(ctx.args[0]) || 260));
    await ctx.reply(`\`\`\`css\n.grid-auto {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(${min}px, 1fr));\n  gap: 1.25rem;\n}\n\`\`\``);
  });

  regA('Developer', 'nginxconf', 'Generate production Nginx reverse proxy configuration', 'nginxconf <domain> <port>', async (ctx) => {
    const domain = ctx.args[0] || 'example.com';
    const port = Number(ctx.args[1]) || 3000;
    await ctx.reply(`\`\`\`nginx\nserver {\n  listen 80;\n  server_name ${domain};\n  location / {\n    proxy_pass http://127.0.0.1:${port};\n    proxy_http_version 1.1;\n    proxy_set_header Upgrade $http_upgrade;\n    proxy_set_header Connection "upgrade";\n    proxy_set_header Host $host;\n  }\n}\n\`\`\``);
  });

  regA('Developer', 'k8sdeploy', 'Generate a Kubernetes Deployment + Service YAML manifest', 'k8sdeploy <appname> <image> [port]', async (ctx) => {
    const app = (ctx.args[0] || 'marisel-app').replace(/[^a-z0-9-]/gi, '').toLowerCase();
    const img = ctx.args[1] || 'node:22-alpine';
    const port = Number(ctx.args[2]) || 3000;
    await ctx.reply(`\`\`\`yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: ${app}\nspec:\n  replicas: 2\n  selector:\n    matchLabels: { app: ${app} }\n  template:\n    metadata:\n      labels: { app: ${app} }\n    spec:\n      containers:\n        - name: ${app}\n          image: ${img}\n          ports: [{ containerPort: ${port} }]\n\`\`\``);
  });

  regA('Developer', 'ghaction', 'Generate a Node.js CI GitHub Actions workflow YAML', 'ghaction [node_version]', async (ctx) => {
    const v = ctx.args[0] || '22';
    await ctx.reply(`\`\`\`yaml\nname: CI\non: [push, pull_request]\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with: { node-version: "${v}" }\n      - run: npm ci && npm run lint && npm run build\n\`\`\``);
  });

  regA('Developer', 'systemd', 'Generate a Linux systemd service unit file for Node/Python apps', 'systemd <service_name> <exec_cmd>', async (ctx) => {
    const name = (ctx.args[0] || 'marisel-bot').replace(/[^a-z0-9_-]/gi, '');
    const cmd = ctx.args.slice(1).join(' ') || '/usr/bin/node /opt/app/server.js';
    await ctx.reply(`\`\`\`ini\n[Unit]\nDescription=${name}\nAfter=network.target\n\n[Service]\nRestart=always\nRestartSec=5\nExecStart=${cmd}\n\n[Install]\nWantedBy=multi-user.target\n\`\`\``);
  });

  regA('Developer', 'nanoid', 'Generate cryptographically random NanoID strings', 'nanoid [length] [count]', async (ctx) => {
    const len = Math.max(6, Math.min(64, Number(ctx.args[0]) || 21));
    const count = Math.max(1, Math.min(10, Number(ctx.args[1]) || 3));
    const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-';
    const ids = Array.from({ length: count }, () =>
      Array.from(crypto.randomBytes(len), (b) => chars[b % chars.length]).join('')
    );
    await ctx.reply(`*🆔 NanoID(s) [${len} chars]:*\n\`\`\`\n${ids.join('\n')}\n\`\`\``);
  });

  regA('Developer', 'slugify', 'Convert text into an SEO-friendly URL slug', 'slugify <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}slugify Hello World 2026!\``); return; }
    await ctx.reply(txt.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, ''));
  });

  regA('Developer', 'camelcase', 'Convert text to camelCase identifier', 'camelcase <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}camelcase user profile id\``); return; }
    const words = txt.split(/[^a-zA-Z0-9]+/).filter(Boolean);
    await ctx.reply(words.map((w, i) => i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()).join(''));
  });

  regA('Developer', 'snakecase', 'Convert text to snake_case identifier', 'snakecase <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}snakecase userProfileId\``); return; }
    await ctx.reply(txt.replace(/([a-z])([A-Z])/g, '$1_$2').split(/[^a-zA-Z0-9]+/).filter(Boolean).join('_').toLowerCase());
  });

  regA('Developer', 'pascalcase', 'Convert text to PascalCase class name', 'pascalcase <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}pascalcase user_auth_service\``); return; }
    await ctx.reply(txt.split(/[^a-zA-Z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(''));
  });

  regA('Developer', 'kebabcase', 'Convert text to kebab-case CSS/file identifier', 'kebabcase <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}kebabcase My Cool Component\``); return; }
    await ctx.reply(txt.replace(/([a-z])([A-Z])/g, '$1-$2').split(/[^a-zA-Z0-9]+/).filter(Boolean).join('-').toLowerCase());
  });

  regA('Developer', 'titlecase', 'Convert sentence to Title Case', 'titlecase <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}titlecase welcome to marisel ultra\``); return; }
    await ctx.reply(txt.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()));
  });

  regA('Developer', 'hexenc', 'Encode UTF-8 text into Hexadecimal bytes', 'hexenc <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}hexenc Hello\``); return; }
    await ctx.reply(Buffer.from(txt, 'utf8').toString('hex'));
  });

  regA('Developer', 'hexdec', 'Decode Hexadecimal string back to UTF-8 text', 'hexdec <hex>', async (ctx) => {
    const hex = getInputText(ctx).replace(/[^0-9a-fA-F]/g, '');
    if (!hex || hex.length % 2 !== 0) { await ctx.reply(`Usage: \`${ctx.prefix}hexdec 48656c6c6f\``); return; }
    await ctx.reply(Buffer.from(hex, 'hex').toString('utf8'));
  });

  regA('Developer', 'binenc', 'Encode text into 8-bit Binary representation', 'binenc <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}binenc Hi\``); return; }
    await ctx.reply(Array.from(Buffer.from(txt, 'utf8')).map((b) => b.toString(2).padStart(8, '0')).join(' '));
  });

  regA('Developer', 'bindec', 'Decode 8-bit Binary groups back into UTF-8 text', 'bindec <binary>', async (ctx) => {
    const bits = getInputText(ctx).replace(/[^01\s]/g, '').trim().split(/\s+/).filter(Boolean);
    if (!bits.length) { await ctx.reply(`Usage: \`${ctx.prefix}bindec 01001000 01101001\``); return; }
    await ctx.reply(Buffer.from(bits.map((b) => parseInt(b, 2))).toString('utf8'));
  });

  regA('Developer', 'ascii', 'Show decimal & hex ASCII/Unicode codepoints for characters', 'ascii <text>', async (ctx) => {
    const txt = getInputText(ctx).slice(0, 40);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}ascii ABC\``); return; }
    await ctx.reply(Array.from(txt).map((ch) => `'${ch}' → dec:${ch.codePointAt(0)} · hex:0x${ch.codePointAt(0)?.toString(16).toUpperCase()}`).join('\n'));
  });

  regA('Developer', 'rot13', 'Apply ROT13 substitution cipher (encode or decode)', 'rot13 <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}rot13 Hello World\``); return; }
    await ctx.reply(txt.replace(/[a-zA-Z]/g, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= c.charCodeAt(0) + 13 ? c.charCodeAt(0) + 13 : c.charCodeAt(0) - 13)));
  });

  regA('Developer', 'caesar', 'Encrypt/decrypt text with Caesar Cipher shift (0-25)', 'caesar <shift> <text>', async (ctx) => {
    const shift = Number(ctx.args[0]);
    const txt = ctx.args.slice(1).join(' ');
    if (!Number.isFinite(shift) || !txt) { await ctx.reply(`Usage: \`${ctx.prefix}caesar 3 ATTACK AT DAWN\``); return; }
    const s = ((Math.round(shift) % 26) + 26) % 26;
    await ctx.reply(txt.replace(/[a-zA-Z]/g, (c) => {
      const base = c <= 'Z' ? 65 : 97;
      return String.fromCharCode(((c.charCodeAt(0) - base + s) % 26) + base);
    }));
  });

  regA('Developer', 'atbash', 'Encode or decode text using the classic Atbash mirror cipher', 'atbash <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}atbash HELLO\``); return; }
    await ctx.reply(txt.replace(/[a-zA-Z]/g, (c) => {
      const base = c <= 'Z' ? 65 : 97;
      return String.fromCharCode(base + 25 - (c.charCodeAt(0) - base));
    }));
  });

  regA('Developer', 'crc32', 'Compute CRC-32 checksum (hex) of text', 'crc32 <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}crc32 marisel\``); return; }
    let crc = 0xffffffff;
    for (const byte of Buffer.from(txt, 'utf8')) {
      crc ^= byte;
      for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    await ctx.reply(`CRC-32: \`${((crc ^ -1) >>> 0).toString(16).padStart(8, '0')}\``);
  });

  regA('Developer', 'sha512', 'Compute SHA-512 cryptographic digest', 'sha512 <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}sha512 secret\``); return; }
    await ctx.reply(`SHA-512:\n\`${crypto.createHash('sha512').update(txt).digest('hex')}\``);
  });

  regA('Developer', 'sha384', 'Compute SHA-384 cryptographic digest', 'sha384 <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}sha384 secret\``); return; }
    await ctx.reply(`SHA-384:\n\`${crypto.createHash('sha384').update(txt).digest('hex')}\``);
  });

  regA('Developer', 'hmac', 'Compute HMAC-SHA256 signature for key|message', 'hmac <secret | message>', async (ctx) => {
    const raw = ctx.rawArgs.trim();
    const parts = raw.split('|');
    if (parts.length < 2) { await ctx.reply(`Usage: \`${ctx.prefix}hmac mySecretKey | payloadData\``); return; }
    const key = parts[0].trim();
    const msg = parts.slice(1).join('|').trim();
    await ctx.reply(`HMAC-SHA256:\n\`${crypto.createHmac('sha256', key).update(msg).digest('hex')}\``);
  });

  regA('Developer', 'srihash', 'Generate Subresource Integrity (SRI) sha384 hash for a public JS/CSS URL', 'srihash <https://cdn-url>', async (ctx) => {
    const u = ctx.args[0]?.trim();
    if (!u || !/^https?:\/\//i.test(u)) { await ctx.reply(`Usage: \`${ctx.prefix}srihash https://cdn.jsdelivr.net/...\``); return; }
    const parsed = new URL(u);
    if (isBlockedHost(parsed.hostname)) { await ctx.reply('Blocked internal host.'); return; }
    const txt = await fetchTextSafe(u);
    const b64 = crypto.createHash('sha384').update(txt).digest('base64');
    await ctx.reply(`\`integrity="sha384-${b64}" crossorigin="anonymous"\``);
  });

  regA('Developer', 'htmlenc', 'Escape raw HTML special characters (& < > " \') safely', 'htmlenc <html>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}htmlenc <script>alert(1)</script>\``); return; }
    await ctx.reply(txt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));
  });

  regA('Developer', 'htmldec', 'Unescape HTML entities back to readable characters', 'htmldec <escaped>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}htmldec &lt;div&gt;Hi&lt;/div&gt;\``); return; }
    await ctx.reply(txt.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
  });

  regA('Developer', 'b64urlenc', 'Encode text into URL-safe Base64url format (JWT-ready)', 'b64urlenc <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}b64urlenc {"alg":"HS256"}\``); return; }
    await ctx.reply(Buffer.from(txt, 'utf8').toString('base64url'));
  });

  regA('Developer', 'b64urldec', 'Decode Base64url string back to UTF-8 text', 'b64urldec <encoded>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}b64urldec eyJhbGciOiJIUzI1NiJ9\``); return; }
    await ctx.reply(Buffer.from(txt, 'base64url').toString('utf8'));
  });

  regA('Developer', 'urlparse', 'Parse any URL into protocol, host, path, and query parameters', 'urlparse <https://...>', async (ctx) => {
    const u = ctx.args[0]?.trim();
    if (!u) { await ctx.reply(`Usage: \`${ctx.prefix}urlparse https://api.site.com/v1/users?page=2&sort=asc\``); return; }
    const p = new URL(u);
    const params = Array.from(p.searchParams.entries()).map(([k, v]) => `  • ${k} = ${v}`).join('\n');
    await ctx.reply(`*🔗 URL Breakdown*\n• Protocol: ${p.protocol}\n• Host: ${p.host}\n• Path: ${p.pathname}\n• Hash: ${p.hash || 'None'}\n• Query Params:\n${params || '  (none)'}`);
  });

  regA('Developer', 'useragent', 'Parse an HTTP User-Agent string into OS, engine & browser', 'useragent <ua string>', async (ctx) => {
    const ua = getInputText(ctx);
    if (!ua) { await ctx.reply(`Usage: \`${ctx.prefix}useragent Mozilla/5.0 (Linux; Android 14)...\``); return; }
    const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS X/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'Unknown';
    const browser = /Edg\//i.test(ua) ? 'Edge' : /Chrome\//i.test(ua) ? 'Chrome' : /Firefox\//i.test(ua) ? 'Firefox' : /Safari\//i.test(ua) ? 'Safari' : /curl/i.test(ua) ? 'cURL' : 'Other';
    await ctx.reply(`*🖥️ User-Agent Inspector*\n• OS: ${os}\n• Client: ${browser}\n• Mobile: ${/Mobile|Android|iPhone/i.test(ua) ? 'Yes' : 'No'}`);
  });

  regA('Developer', 'maclookup', 'Identify vendor/format of a MAC hardware address', 'maclookup <AA:BB:CC:DD:EE:FF>', async (ctx) => {
    const mac = (ctx.args[0] || '').trim().toUpperCase();
    if (!/^([0-9A-F]{2}[:-]){5}[0-9A-F]{2}$/.test(mac)) { await ctx.reply(`Usage: \`${ctx.prefix}maclookup 00:1A:2B:3C:4D:5E\``); return; }
    const firstByte = parseInt(mac.slice(0, 2), 16);
    const isMulticast = (firstByte & 1) === 1;
    const isLocal = (firstByte & 2) === 2;
    let vendor = 'Standard IEEE OUI';
    try {
      const txt = await fetchTextSafe(`https://api.macvendors.com/${encodeURIComponent(mac)}`, 5000);
      if (txt.trim()) vendor = txt.trim();
    } catch {
      // Optional online vendor lookup
    }
    await ctx.reply(`*🖧 MAC Address Analysis (${mac})*\n• Vendor: ${vendor}\n• Transmission: ${isMulticast ? 'Multicast' : 'Unicast'}\n• Administration: ${isLocal ? 'Locally Administered (Randomized/Virtual)' : 'Universally Administered (Burned-in)'}`);
  });

  regA('Developer', 'loremdev', 'Generate realistic structured JSON mock user/product records', 'loremdev [users|products] [count]', async (ctx) => {
    const type = (ctx.args[0] || 'users').toLowerCase();
    const count = Math.max(1, Math.min(8, Number(ctx.args[1]) || 3));
    const rows = Array.from({ length: count }, (_, i) =>
      type === 'products'
        ? { id: `prod_${i + 1}`, sku: `MX-${100 + i}`, name: `Pro Kit v${i + 1}`, priceUsd: (i + 1) * 29, inStock: true }
        : { id: `usr_${i + 1}`, username: `dev_member_${i + 1}`, role: i === 0 ? 'admin' : 'member', active: true }
    );
    await ctx.reply(`\`\`\`json\n${JSON.stringify(rows, null, 2)}\n\`\`\``);
  });

  // =========================================================================
  // 3. CYBER SECURITY & AUTHORIZED AUDIT SUITE (50 commands)
  // =========================================================================
  regA('Cyber Security', 'dnsa', 'Query live IPv4 A records for a public domain via DNS-over-HTTPS', 'dnsa <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const d = await fetchJson<{ Answer?: Array<{ data: string; TTL: number }> }>(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=A`);
    const ans = d.Answer || [];
    await ctx.reply(ans.length ? `*🌐 DNS A Records (${domain})*\n` + ans.map((a) => `• ${a.data} (TTL ${a.TTL}s)`).join('\n') : `No A records found for ${domain}.`);
  });

  regA('Cyber Security', 'dnsaaaa', 'Query live IPv6 AAAA records for a public domain', 'dnsaaaa <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const d = await fetchJson<{ Answer?: Array<{ data: string; TTL: number }> }>(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=AAAA`);
    const ans = d.Answer || [];
    await ctx.reply(ans.length ? `*🌐 DNS AAAA Records (${domain})*\n` + ans.map((a) => `• ${a.data} (TTL ${a.TTL}s)`).join('\n') : `No IPv6 AAAA records found for ${domain}.`);
  });

  regA('Cyber Security', 'dnsmx', 'Query live MX mail exchange servers for a domain', 'dnsmx <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const d = await fetchJson<{ Answer?: Array<{ data: string }> }>(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`);
    const ans = d.Answer || [];
    await ctx.reply(ans.length ? `*✉️ DNS MX Mail Records (${domain})*\n` + ans.map((a) => `• ${a.data}`).join('\n') : `No MX records found for ${domain}.`);
  });

  regA('Cyber Security', 'dnstxt', 'Query live TXT/SPF verification records for a domain', 'dnstxt <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const d = await fetchJson<{ Answer?: Array<{ data: string }> }>(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=TXT`);
    const ans = d.Answer || [];
    await ctx.reply(ans.length ? `*📝 DNS TXT Records (${domain})*\n` + ans.slice(0, 10).map((a) => `• ${a.data}`).join('\n') : `No TXT records found for ${domain}.`);
  });

  regA('Cyber Security', 'dnsns', 'Query authoritative NS nameservers for a domain', 'dnsns <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const d = await fetchJson<{ Answer?: Array<{ data: string }> }>(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=NS`);
    const ans = d.Answer || [];
    await ctx.reply(ans.length ? `*🧭 Authoritative NS (${domain})*\n` + ans.map((a) => `• ${a.data}`).join('\n') : `No NS records found for ${domain}.`);
  });

  regA('Cyber Security', 'dnscname', 'Query CNAME alias chain for a hostname', 'dnscname <host>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const d = await fetchJson<{ Answer?: Array<{ data: string }> }>(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=CNAME`);
    const ans = d.Answer || [];
    await ctx.reply(ans.length ? `*🔗 CNAME (${domain})*\n` + ans.map((a) => `• ${a.data}`).join('\n') : `No CNAME record on ${domain}.`);
  });

  regA('Cyber Security', 'dnscaa', 'Audit DNS CAA Certificate Authority Authorization records', 'dnscaa <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const d = await fetchJson<{ Answer?: Array<{ data: string }> }>(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=CAA`);
    const ans = d.Answer || [];
    await ctx.reply(ans.length ? `*🔐 DNS CAA Policy (${domain})*\n` + ans.map((a) => `• ${a.data}`).join('\n') : `No CAA restrictions configured on ${domain} (any CA can issue certs).`);
  });

  regA('Cyber Security', 'spfcheck', 'Audit email SPF anti-spoofing policy for a domain', 'spfcheck <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const d = await fetchJson<{ Answer?: Array<{ data: string }> }>(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=TXT`);
    const spf = (d.Answer || []).map((a) => a.data).filter((x) => /v=spf1/i.test(x));
    await ctx.reply(spf.length ? `*🛡️ SPF Record Found (${domain}):*\n\`${spf.join('\n')}\`` : `⚠️ No SPF record found for ${domain} — domain is vulnerable to email spoofing.`);
  });

  regA('Cyber Security', 'dmarccheck', 'Audit DMARC email enforcement policy (_dmarc.domain)', 'dmarccheck <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const d = await fetchJson<{ Answer?: Array<{ data: string }> }>(`https://dns.google/resolve?name=${encodeURIComponent(`_dmarc.${domain}`)}&type=TXT`);
    const dmarc = (d.Answer || []).map((a) => a.data).filter((x) => /v=DMARC1/i.test(x));
    await ctx.reply(dmarc.length ? `*🛡️ DMARC Policy (${domain}):*\n\`${dmarc.join('\n')}\`` : `⚠️ No _dmarc policy configured for ${domain}.`);
  });

  regA('Cyber Security', 'rdap', 'Look up official RDAP domain registration & registrar data', 'rdap <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const d = await fetchJson<{ ldhName?: string; status?: string[]; events?: Array<{ eventAction: string; eventDate: string }> }>(`https://rdap.org/domain/${encodeURIComponent(domain)}`);
    const evs = (d.events || []).map((e) => `• ${e.eventAction}: ${e.eventDate.slice(0, 10)}`).join('\n');
    await ctx.reply(`*📋 RDAP Registry (${d.ldhName || domain})*\n• Status: ${(d.status || []).slice(0, 4).join(', ') || 'N/A'}\n${evs}`);
  });

  regA('Cyber Security', 'sslcheck', 'Inspect live TLS/SSL certificate issuer, expiry & validity via crt.sh', 'sslcheck <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const certs = await fetchJson<Array<{ issuer_name?: string; common_name?: string; not_before?: string; not_after?: string }>>(`https://crt.sh/?q=${encodeURIComponent(domain)}&output=json`, 10000);
    const latest = certs[0];
    if (!latest) { await ctx.reply(`No CT certificate transparency entries found for ${domain}.`); return; }
    await ctx.reply(`*🔒 Latest SSL/TLS Transparency Entry (${domain})*\n• CN: ${latest.common_name || domain}\n• Issuer: ${(latest.issuer_name || '').slice(0, 100)}\n• Valid From: ${(latest.not_before || '').slice(0, 10)}\n• Expires: ${(latest.not_after || '').slice(0, 10)}\n• Historical Certs Logged: ${certs.length}`);
  });

  regA('Cyber Security', 'subdomains', 'Enumerate public Certificate Transparency subdomains for authorized recon', 'subdomains <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const certs = await fetchJson<Array<{ name_value?: string }>>(`https://crt.sh/?q=%25.${encodeURIComponent(domain)}&output=json`, 10000);
    const subs = Array.from(new Set(certs.flatMap((c) => (c.name_value || '').split('\n')).map((s) => s.trim().replace(/^\*\./, '').toLowerCase()).filter((s) => s.endsWith(domain) && s !== domain))).slice(0, 25);
    await ctx.reply(subs.length ? `*🔎 Public CT Subdomains (${domain}, top ${subs.length})*\n${subs.map((s) => `• ${s}`).join('\n')}` : `No public subdomains found in CT logs for ${domain}.`);
  });

  regA('Cyber Security', 'cvecheck', 'Fetch official NVD/CIRCL CVE vulnerability severity & description', 'cvecheck <CVE-YYYY-NNNN>', async (ctx) => {
    const cve = (ctx.args[0] || '').toUpperCase().trim();
    if (!/^CVE-\d{4}-\d{4,}$/.test(cve)) { await ctx.reply(`Usage: \`${ctx.prefix}cvecheck CVE-2021-44228\``); return; }
    const d = await fetchJson<{ cveMetadata?: { cveId?: string }; containers?: { cna?: { descriptions?: Array<{ value: string }>; metrics?: Array<{ cvssV3_1?: { baseScore?: number; baseSeverity?: string } }> } } }>(`https://cveawg.mitre.org/api/cve/${encodeURIComponent(cve)}`);
    const desc = d.containers?.cna?.descriptions?.[0]?.value || 'No description available.';
    const cvss = d.containers?.cna?.metrics?.find((m) => m.cvssV3_1)?.cvssV3_1;
    await ctx.reply(`*🚨 ${cve}*\n${cvss ? `• CVSS 3.1: *${cvss.baseScore} (${cvss.baseSeverity})*\n` : ''}• Details: ${desc.slice(0, 700)}`);
  });

  regA('Cyber Security', 'robotsaudit', 'Fetch and inspect a public website robots.txt for exposed paths', 'robotsaudit <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const txt = await fetchTextSafe(`https://${domain}/robots.txt`, 7000);
    await ctx.reply(`*🤖 https://${domain}/robots.txt*\n\`\`\`\n${txt.slice(0, 1200)}\n\`\`\``);
  });

  regA('Cyber Security', 'securitytxt', 'Check /.well-known/security.txt responsible disclosure contact on a domain', 'securitytxt <domain>', async (ctx) => {
    const domain = sanitizePublicDomain(ctx.args[0] || '');
    const txt = await fetchTextSafe(`https://${domain}/.well-known/security.txt`, 7000);
    await ctx.reply(`*🛡️ security.txt (${domain})*\n\`\`\`\n${txt.slice(0, 900)}\n\`\`\``);
  });

  regA('Cyber Security', 'phishaudit', 'Inspect a suspicious URL offline for homoglyph/IDN, IP-host, or deceptive subdomain tricks', 'phishaudit <url>', async (ctx) => {
    const raw = ctx.args[0]?.trim();
    if (!raw) { await ctx.reply(`Usage: \`${ctx.prefix}phishaudit http://paypa1-login.verify.example.com\``); return; }
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const flags: string[] = [];
    if (u.protocol !== 'https:') flags.push('Unencrypted HTTP (no TLS)');
    if (u.hostname.includes('xn--')) flags.push('Punycode/IDN homograph domain');
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname)) flags.push('Raw IP address instead of domain');
    if (u.username || u.password) flags.push('Embedded credentials (@) obfuscation');
    if (u.hostname.split('.').length >= 4) flags.push('Deep multi-level subdomain');
    if (/(login|verify|secure|update|wallet|paypal|apple|microsoft|whatsapp)/i.test(u.hostname) && u.hostname.includes('-')) flags.push('Hyphenated brand impersonation pattern');
    await ctx.reply(`*🕵️ URL Phishing Risk Audit*\n• Host: \`${u.hostname}\`\n• Risk Score: ${Math.min(100, flags.length * 25)}/100\n• Findings:\n${flags.length ? flags.map((f) => `  ⚠️ ${f}`).join('\n') : '  ✅ No structural phishing heuristics flagged.'}`);
  });

  regA('Cyber Security', 'cspgen', 'Generate a hardened Content-Security-Policy (CSP) HTTP header', 'cspgen [strict|api]', async (ctx) => {
    const mode = (ctx.args[0] || 'strict').toLowerCase();
    const val = mode === 'api'
      ? "default-src 'none'; frame-ancestors 'none'; base-uri 'none';"
      : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; object-src 'none'; frame-ancestors 'none'; base-uri 'self';";
    await ctx.reply(`*🔐 Content-Security-Policy (${mode})*\n\`\`\`\nContent-Security-Policy: ${val}\n\`\`\``);
  });

  regA('Cyber Security', 'corsheaders', 'Show secure Express/Nginx CORS & security headers snippet', 'corsheaders <allowed_origin>', async (ctx) => {
    const origin = ctx.args[0] || 'https://app.example.com';
    await ctx.reply(`\`\`\`\nAccess-Control-Allow-Origin: ${origin}\nAccess-Control-Allow-Methods: GET, POST, PATCH, DELETE\nAccess-Control-Allow-Credentials: true\nX-Content-Type-Options: nosniff\nX-Frame-Options: DENY\nStrict-Transport-Security: max-age=31536000; includeSubDomains\n\`\`\``);
  });

  regA('Cyber Security', 'cvss', 'Estimate CVSS v3.1 risk band from Attack Vector, Complexity & Impact', 'cvss <N|A|L> <L|H> <H|L|N>', async (ctx) => {
    const av = (ctx.args[0] || 'N').toUpperCase();
    const ac = (ctx.args[1] || 'L').toUpperCase();
    const imp = (ctx.args[2] || 'H').toUpperCase();
    const base = (av === 'N' ? 4.5 : av === 'A' ? 3.2 : 2.1) + (ac === 'L' ? 1.8 : 0.9) + (imp === 'H' ? 3.5 : imp === 'L' ? 1.5 : 0);
    const clamped = Math.min(10, Math.round(base * 10) / 10);
    const band = clamped >= 9 ? 'CRITICAL' : clamped >= 7 ? 'HIGH' : clamped >= 4 ? 'MEDIUM' : 'LOW';
    await ctx.reply(`*🎯 CVSS Estimator*\n• Vector: AV:${av}/AC:${ac}/Impact:${imp}\n• Estimated Score: *${clamped}/10.0* (*${band}*)`);
  });

  regA('Cyber Security', 'owasp', 'Quick reference for any OWASP Top 10 security category (1-10)', 'owasp [1-10]', async (ctx) => {
    const items = [
      'A01 Broken Access Control — Enforce server-side ownership & RBAC checks on every route.',
      'A02 Cryptographic Failures — Encrypt sensitive data in transit (TLS) and hash passwords (scrypt/Argon2).',
      'A03 Injection — Parameterize all SQL/NoSQL queries and never run shell commands on user input.',
      'A04 Insecure Design — Threat-model privilege boundaries before building features.',
      'A05 Security Misconfiguration — Disable debug dumps, default passwords, and wildcard CORS.',
      'A06 Vulnerable Components — Audit dependencies and keep packages patched.',
      'A07 Identification & Auth Failures — Rate-limit logins, expire tokens, and use HttpOnly cookies.',
      'A08 Software & Data Integrity Failures — Verify checksums, SRI hashes, and CI pipelines.',
      'A09 Security Logging & Monitoring — Log auth failures & admin changes without logging secrets.',
      'A10 Server-Side Request Forgery (SSRF) — Block private IPs (127.0.0.1, 169.254.169.254) on server fetches.',
    ];
    const n = Number(ctx.args[0]);
    if (n >= 1 && n <= 10) { await ctx.reply(`*🛡️ OWASP Top 10 #${n}*\n${items[n - 1]}`); return; }
    await ctx.reply(`*🛡️ OWASP Top 10 Quick Guide*\n\n${items.join('\n')}`);
  });

  regA('Cyber Security', 'secretscan', 'Scan pasted code/config offline for accidentally leaked API keys or tokens', 'secretscan <code_or_env>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Paste snippet or reply to message with \`${ctx.prefix}secretscan\``); return; }
    const rules: Array<[string, RegExp]> = [
      ['Google API Key', /AIza[0-9A-Za-z\-_]{30,}/g],
      ['OpenAI/Stripe Secret Key', /\b(sk-[a-zA-Z0-9]{20,}|sk_live_[a-zA-Z0-9]{16,})\b/g],
      ['GitHub PAT', /\b(ghp|gho|ghs)_[A-Za-z0-9]{30,}\b/g],
      ['AWS Access Key', /\bAKIA[0-9A-Z]{16}\b/g],
      ['Private Key Block', /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
      ['JWT Token', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g],
    ];
    const hits = rules.filter(([, rx]) => rx.test(txt)).map(([label]) => `⚠️ Detected potential *${label}*`);
    await ctx.reply(hits.length ? `*🚨 Secret Scanner Findings:*\n${hits.join('\n')}\n\nRotate exposed keys immediately and move them to environment secrets.` : '✅ *Clean:* No known hardcoded secret patterns detected.');
  });

  regA('Cyber Security', 'entropy', 'Compute Shannon entropy (bits/char) of any string or key', 'entropy <text>', async (ctx) => {
    const txt = getInputText(ctx);
    if (!txt) { await ctx.reply(`Usage: \`${ctx.prefix}entropy MyS3cureK3y!98\``); return; }
    const freq = new Map<string, number>();
    for (const ch of txt) freq.set(ch, (freq.get(ch) || 0) + 1);
    let h = 0;
    for (const c of freq.values()) { const p = c / txt.length; h -= p * Math.log2(p); }
    const totalBits = h * txt.length;
    await ctx.reply(`*📈 Shannon Entropy*\n• Length: ${txt.length} chars\n• Bits/char: ${h.toFixed(2)}\n• Total Entropy: *${totalBits.toFixed(1)} bits* (${totalBits >= 80 ? 'Strong cryptographic randomness' : totalBits >= 50 ? 'Moderate' : 'Predictable/Weak'})`);
  });

  regA('Cyber Security', 'sshkeygen', 'Show modern Ed25519 SSH key generation & hardening commands', 'sshkeygen [email]', async (ctx) => {
    const email = ctx.args[0] || 'admin@example.com';
    await ctx.reply(`*🔑 Ed25519 SSH Key Setup*\n\`\`\`bash\nssh-keygen -t ed25519 -C "${email}" -f ~/.ssh/id_ed25519\neval "$(ssh-agent -s)"\nssh-add ~/.ssh/id_ed25519\nchmod 600 ~/.ssh/id_ed25519\n\`\`\``);
  });

  regA('Cyber Security', 'jwtinspect', 'Inspect JWT claims, expiration countdown & algorithm safety', 'jwtinspect <jwt>', async (ctx) => {
    const tok = getInputText(ctx);
    const parts = tok.split('.');
    if (parts.length < 2) { await ctx.reply(`Usage: \`${ctx.prefix}jwtinspect <header.payload.sig>\``); return; }
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const exp = payload.exp ? new Date(payload.exp * 1000) : null;
    const expired = exp ? Date.now() > exp.getTime() : false;
    const warnings = header.alg === 'none' ? '⚠️ CRITICAL: alg=none unsigned token!' : `Alg: ${header.alg}`;
    await ctx.reply(`*🪪 JWT Security Inspection*\n• ${warnings}\n• Issued At: ${payload.iat ? new Date(payload.iat * 1000).toISOString() : 'N/A'}\n• Expires: ${exp ? `${exp.toISOString()} (${expired ? '❌ EXPIRED' : '✅ Valid'})` : 'No exp claim ⚠️'}\n\`\`\`json\n${JSON.stringify(payload, null, 2).slice(0, 700)}\n\`\`\``);
  });

  regA('Cyber Security', 'ipmath', 'Analyze an IPv4 address (class, private/public status, integer & hex)', 'ipmath <ipv4>', async (ctx) => {
    const ip = (ctx.args[0] || '').trim();
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) { await ctx.reply(`Usage: \`${ctx.prefix}ipmath 192.168.1.45\``); return; }
    const intVal = ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
    const priv = isBlockedHost(ip);
    await ctx.reply(`*🌐 IPv4 Math (${ip})*\n• Scope: ${priv ? 'Private / Reserved RFC1918' : 'Public Routable'}\n• 32-bit Int: \`${intVal}\`\n• Hex: \`0x${intVal.toString(16).toUpperCase().padStart(8, '0')}\`\n• Binary: \`${parts.map((n) => n.toString(2).padStart(8, '0')).join('.')}\``);
  });

  regA('Cyber Security', 'passphrase', 'Generate a diceware-style 5-word high-entropy memorable passphrase', 'passphrase [words]', async (ctx) => {
    const words = ['amber', 'beacon', 'cobalt', 'delta', 'ember', 'falcon', 'granite', 'harbor', 'indigo', 'jasper', 'krypton', 'lantern', 'matrix', 'nebula', 'obsidian', 'phoenix', 'quantum', 'ridge', 'summit', 'timber', 'vector', 'zephyr', 'horizon', 'cipher', 'orbit', 'prism', 'vertex', 'glacier', 'copper', 'shield', 'pulse', 'aurora'];
    const count = Math.max(3, Math.min(10, Number(ctx.args[0]) || 5));
    const chosen = Array.from({ length: count }, () => words[crypto.randomInt(0, words.length)]);
    const pin = crypto.randomInt(10, 99);
    await ctx.reply(`*🔐 Memorable Passphrase:*\n\`${chosen.join('-')}-${pin}\``);
  });
}

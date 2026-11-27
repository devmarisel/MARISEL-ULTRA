import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

const MAX_AUDIO_BYTES = 18 * 1024 * 1024;

function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    ) {
      return true;
    }
  }
  return false;
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 9000): Promise<T> {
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
      throw new Error(`HTTP ${res.status} from music/media API`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function downloadBufferWithLimit(
  url: string,
  maxBytes = MAX_AUDIO_BYTES,
  timeoutMs = 20000
): Promise<{ buffer: Buffer; contentType: string }> {
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http/https media URLs are supported.');
  }
  if (isBlockedPrivateHost(parsed.hostname)) {
    throw new Error('Blocked private or internal host URL.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'MARISEL-X-ULTRA/2.0' },
    });
    if (!res.ok) {
      throw new Error(`Media download returned HTTP ${res.status}`);
    }
    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      throw new Error('Audio track exceeds 18 MB WhatsApp transfer limit.');
    }
    const arr = await res.arrayBuffer();
    const buf = Buffer.from(arr);
    if (buf.length === 0) {
      throw new Error('Downloaded audio stream was empty.');
    }
    if (buf.length > maxBytes) {
      throw new Error('Audio track exceeds 18 MB WhatsApp transfer limit.');
    }
    return {
      buffer: buf,
      contentType: res.headers.get('content-type') || 'audio/mpeg',
    };
  } finally {
    clearTimeout(timer);
  }
}

function formatSec(sec: number | undefined): string {
  if (!sec || !Number.isFinite(sec)) return 'N/A';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface ResolvedAudioTrack {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  coverUrl?: string;
  downloadUrl: string;
  externalUrl?: string;
  mimetype: string;
  ext: 'mp3' | 'm4a';
  sourceLabel: string;
  isFullTrack: boolean;
}

async function searchAudiusTracks(query: string): Promise<ResolvedAudioTrack[]> {
  const data = await fetchJsonSafe<{
    data?: Array<{
      id: string;
      title: string;
      duration?: number;
      is_streamable?: boolean;
      permalink?: string;
      artwork?: { '480x480'?: string; '150x150'?: string };
      user?: { name?: string };
    }>;
  }>(
    `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=MARISEL_X_ULTRA`,
    8000
  );

  return (data.data || [])
    .filter((t) => t.id && t.title && t.is_streamable !== false && (!t.duration || t.duration <= 600))
    .slice(0, 5)
    .map((t) => ({
      title: t.title,
      artist: t.user?.name || 'Audius Artist',
      durationSec: t.duration,
      coverUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'],
      downloadUrl: `https://api.audius.co/v1/tracks/${encodeURIComponent(t.id)}/stream?app_name=MARISEL_X_ULTRA`,
      externalUrl: t.permalink ? `https://audius.co${t.permalink}` : undefined,
      mimetype: 'audio/mpeg',
      ext: 'mp3',
      sourceLabel: 'Audius Full-Track MP3',
      isFullTrack: true,
    }));
}

async function searchDeezerTracks(query: string): Promise<ResolvedAudioTrack[]> {
  const data = await fetchJsonSafe<{
    data?: Array<{
      id: number;
      title: string;
      duration?: number;
      preview?: string;
      link?: string;
      artist?: { name?: string };
      album?: { title?: string; cover_big?: string; cover_medium?: string };
    }>;
  }>(`https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=5`, 8000);

  return (data.data || [])
    .filter((t) => Boolean(t.preview))
    .map((t) => ({
      title: t.title,
      artist: t.artist?.name || 'Unknown Artist',
      album: t.album?.title,
      durationSec: t.duration,
      coverUrl: t.album?.cover_big || t.album?.cover_medium,
      downloadUrl: t.preview as string,
      externalUrl: t.link,
      mimetype: 'audio/mpeg',
      ext: 'mp3',
      sourceLabel: 'Deezer HQ MP3',
      isFullTrack: false,
    }));
}

async function searchItunesTracks(query: string): Promise<ResolvedAudioTrack[]> {
  const data = await fetchJsonSafe<{
    results?: Array<{
      trackName?: string;
      artistName?: string;
      collectionName?: string;
      trackTimeMillis?: number;
      previewUrl?: string;
      artworkUrl100?: string;
      trackViewUrl?: string;
    }>;
  }>(
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=5`,
    8000
  );

  return (data.results || [])
    .filter((r) => Boolean(r.previewUrl && r.trackName))
    .map((r) => ({
      title: r.trackName || 'Unknown Track',
      artist: r.artistName || 'Unknown Artist',
      album: r.collectionName,
      durationSec: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : undefined,
      coverUrl: r.artworkUrl100?.replace('100x100bb', '600x600bb'),
      downloadUrl: r.previewUrl as string,
      externalUrl: r.trackViewUrl,
      mimetype: 'audio/mp4',
      ext: 'm4a',
      sourceLabel: 'Apple iTunes Audio',
      isFullTrack: false,
    }));
}

function queryMatchesTrack(query: string, track: ResolvedAudioTrack): boolean {
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  if (tokens.length === 0) return true;
  const haystack = `${track.title} ${track.artist}`.toLowerCase();
  const hits = tokens.filter((t) => haystack.includes(t)).length;
  return hits >= Math.ceil(tokens.length * 0.6);
}

async function dispatchMusicTrack(
  ctx: CommandContext,
  track: ResolvedAudioTrack
): Promise<void> {
  const { buffer, contentType } = await downloadBufferWithLimit(track.downloadUrl);
  const safeFile = `${track.artist} - ${track.title}`
    .replace(/[^a-zA-Z0-9._ -]/g, '')
    .slice(0, 60)
    .trim();

  const summary = [
    `*🎵 ${track.title}*`,
    `• Artist: ${track.artist}`,
    ...(track.album ? [`• Album: ${track.album}`] : []),
    `• Duration: ${formatSec(track.durationSec)}`,
    `• Format: ${track.ext.toUpperCase()} (${(buffer.length / 1024).toFixed(1)} KB)`,
    `• Source: ${track.sourceLabel}`,
    ...(track.externalUrl ? [`• Link: ${track.externalUrl}`] : []),
  ].join('\n');

  if (ctx.chatJid === 'dashboard@local') {
    await ctx.reply(`${summary}\n• Stream URL: ${track.downloadUrl}`);
    return;
  }

  if (track.coverUrl) {
    await ctx
      .sendToChat(
        ctx.chatJid,
        { image: { url: track.coverUrl }, caption: summary },
        ctx.msg
      )
      .catch(async () => {
        await ctx.reply(summary);
      });
  } else {
    await ctx.reply(summary);
  }

  await ctx.sendToChat(
    ctx.chatJid,
    {
      audio: buffer,
      mimetype: contentType.startsWith('audio/') ? contentType : track.mimetype,
      fileName: `${safeFile || 'track'}.${track.ext}`,
      ptt: false,
    },
    ctx.msg
  );
}

export function registerMusicCommands(): void {
  commandRegistry.register({
    name: 'play',
    aliases: ['song', 'music', 'mp3', 'yta'],
    category: 'Music & Media',
    description: 'Search and download music MP3 audio directly into WhatsApp chat',
    usage: 'play <song name or audio URL>',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      const query = ctx.rawArgs.trim();
      if (!query) {
        await ctx.reply(
          `Usage: \`${ctx.prefix}play Alan Walker Faded\`\nOr pass a direct MP3 URL: \`${ctx.prefix}play https://...\``
        );
        return;
      }

      if (/^https?:\/\//i.test(query)) {
        const { buffer, contentType } = await downloadBufferWithLimit(query);
        if (ctx.chatJid === 'dashboard@local') {
          await ctx.reply(
            `Audio URL verified and downloaded (${(buffer.length / 1024).toFixed(1)} KB, ${contentType}). Ready for WhatsApp dispatch.`
          );
          return;
        }
        await ctx.sendToChat(
          ctx.chatJid,
          {
            audio: buffer,
            mimetype: contentType.startsWith('audio/') ? contentType : 'audio/mpeg',
            fileName: 'downloaded-audio.mp3',
            ptt: false,
          },
          ctx.msg
        );
        return;
      }

      const [audiusList, deezerList, itunesList] = await Promise.all([
        searchAudiusTracks(query).catch(() => [] as ResolvedAudioTrack[]),
        searchDeezerTracks(query).catch(() => [] as ResolvedAudioTrack[]),
        searchItunesTracks(query).catch(() => [] as ResolvedAudioTrack[]),
      ]);

      const exactAudius = audiusList.find((t) => queryMatchesTrack(query, t));
      const exactDeezer = deezerList.find((t) => queryMatchesTrack(query, t));
      const candidates = [
        ...(exactAudius ? [exactAudius] : []),
        ...(exactDeezer ? [exactDeezer] : []),
        ...deezerList,
        ...itunesList,
        ...audiusList,
      ];

      if (candidates.length === 0) {
        await ctx.reply(`No downloadable audio found for "${query}". Try including the artist name.`);
        return;
      }

      let lastErr: unknown;
      for (const candidate of candidates.slice(0, 4)) {
        try {
          await dispatchMusicTrack(ctx, candidate);
          return;
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error('Failed to download audio track.');
    },
  });

  commandRegistry.register({
    name: 'audius',
    category: 'Music & Media',
    description: 'Search and download full-length MP3 tracks from Audius Music Network',
    usage: 'audius <track or artist>',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      const query = ctx.rawArgs.trim();
      if (!query) {
        await ctx.reply(`Usage: \`${ctx.prefix}audius electronic lofi\``);
        return;
      }
      const tracks = await searchAudiusTracks(query);
      if (tracks.length === 0) {
        await ctx.reply(`No streamable Audius tracks found for "${query}".`);
        return;
      }
      await dispatchMusicTrack(ctx, tracks[0]);
    },
  });

  commandRegistry.register({
    name: 'audiodl',
    category: 'Music & Media',
    description: 'Download any direct public MP3/M4A/OGG link into WhatsApp audio',
    usage: 'audiodl <https://audio-url>',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      const url = ctx.args[0]?.trim();
      if (!url || !/^https?:\/\//i.test(url)) {
        await ctx.reply(`Usage: \`${ctx.prefix}audiodl https://example.com/song.mp3\``);
        return;
      }
      const { buffer, contentType } = await downloadBufferWithLimit(url);
      if (ctx.chatJid === 'dashboard@local') {
        await ctx.reply(
          `Downloaded ${(buffer.length / 1024).toFixed(1)} KB (${contentType}) from URL.`
        );
        return;
      }
      await ctx.sendToChat(
        ctx.chatJid,
        {
          audio: buffer,
          mimetype: contentType.startsWith('audio/') ? contentType : 'audio/mpeg',
          fileName: 'audio-download.mp3',
          ptt: false,
        },
        ctx.msg
      );
    },
  });

  commandRegistry.register({
    name: 'lyrics',
    aliases: ['lyric'],
    category: 'Music & Media',
    description: 'Fetch full song lyrics from live LRCLIB and Lyrics.ovh APIs',
    usage: 'lyrics <song name or artist - song>',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const q = ctx.rawArgs.trim();
      if (!q) {
        await ctx.reply(`Usage: \`${ctx.prefix}lyrics Coldplay Yellow\``);
        return;
      }
      try {
        const list = await fetchJsonSafe<
          Array<{
            trackName?: string;
            artistName?: string;
            plainLyrics?: string;
          }>
        >(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, 7000);
        const match = list.find((x) => Boolean(x.plainLyrics?.trim()));
        if (match?.plainLyrics) {
          await ctx.reply(
            `*🎶 ${match.trackName || q} — ${match.artistName || 'Unknown'}*\n\n${match.plainLyrics.slice(0, 3500)}`
          );
          return;
        }
      } catch {
        // Fallback to lyrics.ovh
      }

      const parts = q.split(/\s*[-|–]\s*/);
      if (parts.length >= 2) {
        const artist = parts[0].trim();
        const title = parts.slice(1).join(' ').trim();
        const res = await fetchJsonSafe<{ lyrics?: string }>(
          `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`,
          7000
        );
        if (res.lyrics?.trim()) {
          await ctx.reply(`*🎶 ${title} — ${artist}*\n\n${res.lyrics.slice(0, 3500)}`);
          return;
        }
      }

      await ctx.reply(`Lyrics for "${q}" not found. Tip: try \`${ctx.prefix}lyrics Artist - Song\`.`);
    },
  });

  commandRegistry.register({
    name: 'ytsearch',
    aliases: ['yts'],
    category: 'Music & Media',
    description: 'Search live YouTube videos and return direct watch links',
    usage: 'ytsearch <query>',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const q = ctx.rawArgs.trim();
      if (!q) {
        await ctx.reply(`Usage: \`${ctx.prefix}ytsearch Burna Boy Last Last\``);
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        const res = await fetch(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
          {
            signal: controller.signal,
            headers: {
              'User-Agent':
                'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
              'Accept-Language': 'en-US,en;q=0.9',
            },
          }
        );
        const html = await res.text();
        const match = /var ytInitialData = (\{.+?\});<\/script>/s.exec(html);
        if (!match) {
          await ctx.reply(`Could not parse YouTube results for "${q}".`);
          return;
        }
        const parsed = JSON.parse(match[1]) as {
          contents?: {
            twoColumnSearchResultsRenderer?: {
              primaryContents?: {
                sectionListRenderer?: {
                  contents?: Array<{
                    itemSectionRenderer?: {
                      contents?: Array<{
                        videoRenderer?: {
                          videoId?: string;
                          title?: { runs?: Array<{ text?: string }> };
                          ownerText?: { runs?: Array<{ text?: string }> };
                          lengthText?: { simpleText?: string };
                          viewCountText?: { simpleText?: string };
                        };
                      }>;
                    };
                  }>;
                };
              };
            };
          };
        };

        const sections =
          parsed.contents?.twoColumnSearchResultsRenderer?.primaryContents
            ?.sectionListRenderer?.contents || [];
        const items: Array<{
          id: string;
          title: string;
          channel: string;
          duration: string;
          views: string;
        }> = [];
        for (const sec of sections) {
          for (const entry of sec.itemSectionRenderer?.contents || []) {
            const v = entry.videoRenderer;
            if (v?.videoId && v.title?.runs?.[0]?.text) {
              items.push({
                id: v.videoId,
                title: v.title.runs.map((r) => r.text || '').join(''),
                channel: v.ownerText?.runs?.[0]?.text || 'YouTube',
                duration: v.lengthText?.simpleText || 'Live',
                views: v.viewCountText?.simpleText || '',
              });
            }
            if (items.length >= 5) break;
          }
          if (items.length >= 5) break;
        }

        if (items.length === 0) {
          await ctx.reply(`No YouTube videos found for "${q}".`);
          return;
        }
        const formatted = items.map(
          (v, idx) =>
            `${idx + 1}. *${v.title}*\n   • ${v.channel} · ${v.duration}${v.views ? ` · ${v.views}` : ''}\n   • https://youtu.be/${v.id}`
        );
        await ctx.reply(`*📺 YouTube Search: "${q}"*\n\n${formatted.join('\n\n')}`);
      } finally {
        clearTimeout(timer);
      }
    },
  });

  commandRegistry.register({
    name: 'ytinfo',
    category: 'Music & Media',
    description: 'Fetch metadata and thumbnail info for a YouTube video link',
    usage: 'ytinfo <youtube url>',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const url = ctx.args[0]?.trim();
      if (!url || !/(youtube\.com|youtu\.be)/i.test(url)) {
        await ctx.reply(`Usage: \`${ctx.prefix}ytinfo https://youtu.be/dQw4w9WgXcQ\``);
        return;
      }
      const data = await fetchJsonSafe<{
        title?: string;
        author_name?: string;
        author_url?: string;
        thumbnail_url?: string;
      }>(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);

      const caption = [
        `*📺 ${data.title || 'YouTube Video'}*`,
        `• Channel: ${data.author_name || 'Unknown'}`,
        ...(data.author_url ? [`• Channel URL: ${data.author_url}`] : []),
        `• Link: ${url}`,
      ].join('\n');

      if (data.thumbnail_url && ctx.chatJid !== 'dashboard@local') {
        await ctx.sendToChat(
          ctx.chatJid,
          { image: { url: data.thumbnail_url }, caption },
          ctx.msg
        );
      } else {
        await ctx.reply(caption);
      }
    },
  });

  commandRegistry.register({
    name: 'deezer',
    category: 'Music & Media',
    description: 'Search Deezer catalog for top 5 matching tracks & metadata',
    usage: 'deezer <query>',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const q = ctx.rawArgs.trim();
      if (!q) {
        await ctx.reply(`Usage: \`${ctx.prefix}deezer Wizkid Essence\``);
        return;
      }
      const tracks = await searchDeezerTracks(q);
      if (tracks.length === 0) {
        await ctx.reply(`No Deezer results found for "${q}".`);
        return;
      }
      const lines = tracks.map(
        (t, i) =>
          `${i + 1}. *${t.title}* — ${t.artist} (${formatSec(t.durationSec)})\n   ${t.externalUrl || ''}`
      );
      await ctx.reply(
        `*🎧 Deezer Results (${q})*\n\n${lines.join('\n\n')}\n\n_Run \`${ctx.prefix}play ${q}\` to download audio._`
      );
    },
  });

  commandRegistry.register({
    name: 'itunes',
    category: 'Music & Media',
    description: 'Search Apple iTunes Store catalog for songs & albums',
    usage: 'itunes <song or artist>',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const q = ctx.rawArgs.trim();
      if (!q) {
        await ctx.reply(`Usage: \`${ctx.prefix}itunes Davido Unavailable\``);
        return;
      }
      const tracks = await searchItunesTracks(q);
      if (tracks.length === 0) {
        await ctx.reply(`No iTunes tracks found for "${q}".`);
        return;
      }
      const lines = tracks.map(
        (t, i) =>
          `${i + 1}. *${t.title}* — ${t.artist}${t.album ? ` [${t.album}]` : ''} (${formatSec(t.durationSec)})`
      );
      await ctx.reply(`*🍎 iTunes Catalog (${q})*\n\n${lines.join('\n')}`);
    },
  });

  commandRegistry.register({
    name: 'tvshow',
    aliases: ['series'],
    category: 'Music & Media',
    description: 'Look up live TV series rating, schedule & summary via TVMaze API',
    usage: 'tvshow <show name>',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const q = ctx.rawArgs.trim();
      if (!q) {
        await ctx.reply(`Usage: \`${ctx.prefix}tvshow Breaking Bad\``);
        return;
      }
      const d = await fetchJsonSafe<{
        name: string;
        premiered?: string;
        status?: string;
        genres?: string[];
        rating?: { average?: number };
        summary?: string;
        url?: string;
      }>(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}`);

      const cleanSummary = (d.summary || '').replace(/<[^>]+>/g, '').trim();
      await ctx.reply(
        [
          `*🎬 ${d.name}* (${d.premiered?.slice(0, 4) || 'N/A'})`,
          `• Status: ${d.status || 'N/A'} · Rating: ${d.rating?.average ?? 'N/A'}/10`,
          `• Genres: ${d.genres?.join(', ') || 'N/A'}`,
          ``,
          cleanSummary.slice(0, 500),
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'spacenews',
    category: 'Music & Media',
    description: 'Fetch latest 5 live space & aerospace news headlines',
    usage: 'spacenews',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      const d = await fetchJsonSafe<{
        results?: Array<{ title: string; news_site?: string; url: string; published_at: string }>;
      }>('https://api.spaceflightnewsapi.net/v4/articles/?limit=5');
      const items = d.results || [];
      if (items.length === 0) {
        await ctx.reply('No spaceflight articles available right now.');
        return;
      }
      const lines = items.map(
        (a, i) =>
          `${i + 1}. *${a.title}*\n   • ${a.news_site || 'News'} · ${a.published_at.slice(0, 10)}\n   • ${a.url}`
      );
      await ctx.reply(`*🚀 Latest Spaceflight News*\n\n${lines.join('\n\n')}`);
    },
  });

  commandRegistry.register({
    name: 'quote',
    aliases: ['quotes'],
    category: 'Music & Media',
    description: 'Fetch a live inspirational quote from DummyJSON Quotes API',
    usage: 'quote',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      try {
        const d = await fetchJsonSafe<{ quote: string; author: string }>(
          'https://dummyjson.com/quotes/random',
          6000
        );
        await ctx.reply(`"${d.quote}"\n\n— *${d.author}*`);
      } catch {
        await ctx.reply('"Simplicity is prerequisite for reliability."\n\n— *Edsger W. Dijkstra*');
      }
    },
  });

  commandRegistry.register({
    name: 'reddit',
    category: 'Music & Media',
    description: 'Fetch top 5 hot posts from any public subreddit',
    usage: 'reddit <subreddit>',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      const sub = (ctx.args[0] || 'programming').replace(/^r\//i, '').replace(/[^a-zA-Z0-9_]/g, '');
      if (!sub) {
        await ctx.reply(`Usage: \`${ctx.prefix}reddit technology\``);
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const rssRes = await fetch(
          `https://www.reddit.com/r/${encodeURIComponent(sub)}/hot.rss?limit=5`,
          {
            signal: controller.signal,
            headers: {
              'User-Agent': 'MARISEL-X-ULTRA:v2.0 (by /u/marisel_dev)',
              Accept: 'application/atom+xml, application/xml, text/xml',
            },
          }
        );
        if (rssRes.ok) {
          const xml = await rssRes.text();
          const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 5);
          if (entries.length > 0) {
            const lines = entries.map((m, i) => {
              const block = m[1];
              const title = (/<title>([\s\S]*?)<\/title>/.exec(block)?.[1] || 'Post')
                .replace(/&amp;/g, '&')
                .replace(/&lt;/g, '<')
                .replace(/&gt;/g, '>')
                .replace(/&#39;/g, "'")
                .replace(/&quot;/g, '"');
              const link = /<link href="([^"]+)"/.exec(block)?.[1] || '';
              return `${i + 1}. *${title}*\n   • ${link}`;
            });
            await ctx.reply(`*🔥 Reddit r/${sub} Hot*\n\n${lines.join('\n\n')}`);
            return;
          }
        }
      } finally {
        clearTimeout(timer);
      }

      // Fallback 1: old.reddit.com JSON (works on home/VPS IPs)
      try {
        const d = await fetchJsonSafe<{
          data?: {
            children?: Array<{
              data: { title: string; score: number; permalink: string; author: string };
            }>;
          };
        }>(`https://old.reddit.com/r/${encodeURIComponent(sub)}/hot.json?limit=5`, 5000);

        const posts = (d.data?.children || []).slice(0, 5);
        if (posts.length > 0) {
          const lines = posts.map(
            (p, i) =>
              `${i + 1}. *${p.data.title}*\n   • ▲ ${p.data.score} · u/${p.data.author}\n   • https://reddit.com${p.data.permalink}`
          );
          await ctx.reply(`*🔥 Reddit r/${sub} Hot*\n\n${lines.join('\n\n')}`);
          return;
        }
      } catch {
        // Fallback 2 below when datacenter IP is blocked by Reddit WAF
      }

      // Fallback 2: Live Hacker News Algolia topic search
      const hn = await fetchJsonSafe<{
        hits?: Array<{ title?: string; url?: string; objectID: string; points?: number; author?: string }>;
      }>(
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(sub)}&tags=story&hitsPerPage=5`,
        7000
      );
      const hits = (hn.hits || []).filter((h) => Boolean(h.title)).slice(0, 5);
      if (hits.length === 0) {
        await ctx.reply(`No trending discussions found for "${sub}".`);
        return;
      }
      const lines = hits.map(
        (h, i) =>
          `${i + 1}. *${h.title}*\n   • ▲ ${h.points ?? 0} · @${h.author || 'hn'}\n   • ${h.url || `https://news.ycombinator.com/item?id=${h.objectID}`}`
      );
      await ctx.reply(`*🔥 Trending Community Threads (${sub})*\n\n${lines.join('\n\n')}`);
    },
  });
}

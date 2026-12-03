import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

const MAX_AUDIO_BYTES = 24 * 1024 * 1024;
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface CachedAudioEntry {
  id: string;
  buffer: Buffer;
  filename: string;
  contentType: string;
  createdAt: number;
}

const cachedAudioMap = new Map<string, CachedAudioEntry>();
const MAX_CACHED_AUDIO = 25;

export function putCachedAudio(
  buffer: Buffer,
  filename: string,
  contentType = 'audio/mpeg'
): string {
  const id = crypto.randomBytes(8).toString('hex');
  cachedAudioMap.set(id, {
    id,
    buffer,
    filename: filename.replace(/[^\w\s.-]/g, '_'),
    contentType,
    createdAt: Date.now(),
  });
  while (cachedAudioMap.size > MAX_CACHED_AUDIO) {
    const oldest = cachedAudioMap.keys().next().value;
    if (oldest) cachedAudioMap.delete(oldest);
  }
  return id;
}

export function getCachedAudio(id: string): CachedAudioEntry | null {
  return cachedAudioMap.get(id) || null;
}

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

async function fetchJsonSafe<T>(
  url: string,
  timeoutMs = 9000,
  extraHeaders?: Record<string, string>
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'application/json',
        ...(extraHeaders || {}),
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
  timeoutMs = 24000,
  extraHeaders?: Record<string, string>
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
      headers: {
        'User-Agent': BROWSER_UA,
        ...(extraHeaders || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`Media download returned HTTP ${res.status}`);
    }
    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      throw new Error('Audio track exceeds 24 MB WhatsApp transfer limit.');
    }
    const arr = await res.arrayBuffer();
    const buf = Buffer.from(arr);
    if (buf.length < 2048) {
      throw new Error('Downloaded audio stream was empty or incomplete.');
    }
    if (buf.length > maxBytes) {
      throw new Error('Audio track exceeds 24 MB WhatsApp transfer limit.');
    }
    return {
      buffer: buf,
      contentType: res.headers.get('content-type') || 'audio/mpeg',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function downloadCoverBuffer(coverUrl?: string): Promise<Buffer | undefined> {
  if (!coverUrl || !/^https?:\/\//i.test(coverUrl)) return undefined;
  try {
    const parsed = new URL(coverUrl);
    if (isBlockedPrivateHost(parsed.hostname)) return undefined;
    const res = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(7000),
      headers: { 'User-Agent': BROWSER_UA },
    });
    if (!res.ok) return undefined;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 500 || buf.length > 5 * 1024 * 1024) return undefined;
    return buf;
  } catch {
    return undefined;
  }
}

async function transcodeToMp3WithFfmpeg(
  inputUrl: string,
  extraHeaders?: Record<string, string>
): Promise<Buffer> {
  const parsed = new URL(inputUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Unsupported media protocol');
  }
  if (isBlockedPrivateHost(parsed.hostname)) {
    throw new Error('Blocked private host');
  }

  const outPath = path.join(
    os.tmpdir(),
    `mx_audio_${Date.now()}_${crypto.randomBytes(5).toString('hex')}.mp3`
  );

  const headerLines: string[] = [`User-Agent: ${BROWSER_UA}`];
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headerLines.push(`${k}: ${v}`);
    }
  }

  try {
    await new Promise<void>((resolve, reject) => {
      const args = [
        '-y',
        '-loglevel',
        'error',
        '-headers',
        headerLines.join('\r\n') + '\r\n',
        '-i',
        parsed.toString(),
        '-vn',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '128k',
        '-ar',
        '44100',
        '-f',
        'mp3',
        outPath,
      ];
      const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      const killTimer = setTimeout(() => {
        proc.kill('SIGKILL');
        reject(new Error('Audio transcode timed out'));
      }, 38000);

      proc.stderr.on('data', (chunk) => {
        stderr += String(chunk);
      });

      proc.on('error', (err) => {
        clearTimeout(killTimer);
        reject(err);
      });

      proc.on('close', (code) => {
        clearTimeout(killTimer);
        if (code === 0 && fs.existsSync(outPath)) {
          resolve();
        } else {
          reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(0, 180)}`));
        }
      });
    });

    const buf = fs.readFileSync(outPath);
    if (buf.length < 8000) {
      throw new Error('Transcoded MP3 output was too small.');
    }
    if (buf.length > MAX_AUDIO_BYTES) {
      throw new Error('Audio exceeds 24 MB WhatsApp transfer cap.');
    }
    return buf;
  } finally {
    try {
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    } catch {
      // Ignore cleanup error
    }
  }
}

export function formatSec(sec: number | undefined): string {
  if (!sec || !Number.isFinite(sec)) return 'N/A';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface CanonicalMeta {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  coverUrl?: string;
  externalUrl?: string;
  previewUrl?: string;
}

interface ResolvedAudioCandidate {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  coverUrl?: string;
  externalUrl?: string;
  sourceLabel: string;
  isFullTrack: boolean;
  score: number;
  fetchMp3Buffer: () => Promise<Buffer>;
}

const PENALTY_TERMS = [
  'remix',
  'cover',
  'slowed',
  'reverb',
  'nightcore',
  '8d audio',
  'mashup',
  'karaoke',
  'instrumental',
  'sped up',
  'ringtone',
  'parody',
  'reaction',
  'tutorial',
  'piano cover',
  'guitar cover',
  'bass boosted',
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !['the', 'and', 'feat', 'ft', 'official', 'audio', 'video'].includes(w));
}

function scoreMatch(
  query: string,
  canonical: CanonicalMeta | null,
  candidateTitle: string,
  candidateArtist: string,
  candidateDurationSec?: number
): number {
  const qLower = query.toLowerCase();
  const hay = `${candidateTitle} ${candidateArtist}`.toLowerCase();
  const qTokens = tokenize(query);
  const cTokens = canonical ? tokenize(`${canonical.title} ${canonical.artist}`) : [];
  const allTokens = Array.from(new Set([...qTokens, ...cTokens]));

  let score = 0;
  let tokenHits = 0;
  for (const tok of allTokens) {
    if (hay.includes(tok)) {
      tokenHits += 1;
      score += 14;
    }
  }
  if (allTokens.length > 0 && tokenHits === 0) {
    score -= 80;
  }
  if (canonical && candidateTitle.toLowerCase().includes(canonical.title.toLowerCase().slice(0, 14))) {
    score += 22;
  }
  if (/\b(official\s*audio|official\s*music\s*video|official\s*lyric|hq|topic)\b/i.test(candidateTitle)) {
    score += 12;
  }
  for (const pTerm of PENALTY_TERMS) {
    if (candidateTitle.toLowerCase().includes(pTerm) && !qLower.includes(pTerm)) {
      score -= 32;
    }
  }
  if (canonical?.durationSec && candidateDurationSec && candidateDurationSec > 0) {
    const diff = Math.abs(canonical.durationSec - candidateDurationSec);
    if (diff <= 12) score += 28;
    else if (diff <= 25) score += 15;
    else if (diff > 90) score -= 24;
  }
  if (candidateDurationSec && candidateDurationSec < 55) {
    score -= 35;
  }
  return score;
}

async function fetchCanonicalTrackMetadata(query: string): Promise<CanonicalMeta[]> {
  const [itunesRes, deezerRes] = await Promise.allSettled([
    fetchJsonSafe<{
      results?: Array<{
        trackName?: string;
        artistName?: string;
        collectionName?: string;
        trackTimeMillis?: number;
        previewUrl?: string;
        artworkUrl100?: string;
        trackViewUrl?: string;
      }>;
    }>(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=6`, 6500),
    fetchJsonSafe<{
      data?: Array<{
        title?: string;
        duration?: number;
        preview?: string;
        link?: string;
        artist?: { name?: string };
        album?: { title?: string; cover_big?: string; cover_medium?: string };
      }>;
    }>(`https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=6`, 6000),
  ]);

  const list: CanonicalMeta[] = [];
  if (itunesRes.status === 'fulfilled') {
    for (const r of itunesRes.value.results || []) {
      if (!r.trackName) continue;
      list.push({
        title: r.trackName,
        artist: r.artistName || 'Unknown Artist',
        album: r.collectionName,
        durationSec: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : undefined,
        coverUrl: r.artworkUrl100?.replace('100x100bb', '600x600bb'),
        externalUrl: r.trackViewUrl,
        previewUrl: r.previewUrl,
      });
    }
  }
  if (deezerRes.status === 'fulfilled') {
    for (const d of deezerRes.value.data || []) {
      if (!d.title) continue;
      list.push({
        title: d.title,
        artist: d.artist?.name || 'Unknown Artist',
        album: d.album?.title,
        durationSec: d.duration,
        coverUrl: d.album?.cover_big || d.album?.cover_medium,
        externalUrl: d.link,
        previewUrl: d.preview,
      });
    }
  }
  return list;
}

// =========================================================================
// Source 1: Bilibili Full Audio Engine (Cached buvid3 + DASH playurl)
// =========================================================================
let cachedBiliCookie = '';
let cachedBiliAt = 0;

async function getBilibiliCookie(): Promise<string> {
  if (cachedBiliCookie && Date.now() - cachedBiliAt < 30 * 60 * 1000) {
    return cachedBiliCookie;
  }
  try {
    const res = await fetch('https://www.bilibili.com/', {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(6000),
    });
    const rawSetCookie = (res.headers as any).getSetCookie?.() || [];
    const cookies = (Array.isArray(rawSetCookie) ? rawSetCookie : [res.headers.get('set-cookie') || ''])
      .map((c: string) => c.split(';')[0].trim())
      .filter(Boolean);
    if (cookies.length > 0) {
      cachedBiliCookie = cookies.join('; ');
      cachedBiliAt = Date.now();
    }
  } catch {
    // Continue even without cookie
  }
  return cachedBiliCookie;
}

function parseBiliDuration(durStr?: string): number | undefined {
  if (!durStr) return undefined;
  const parts = durStr.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

async function searchBilibiliCandidates(
  query: string,
  canonical: CanonicalMeta | null
): Promise<ResolvedAudioCandidate[]> {
  try {
    const cookie = await getBilibiliCookie();
    const searchTerm = canonical ? `${canonical.artist} ${canonical.title}` : query;
    const headers: Record<string, string> = {
      Referer: 'https://www.bilibili.com/',
      'User-Agent': BROWSER_UA,
      ...(cookie ? { Cookie: cookie } : {}),
    };
    const res = await fetchJsonSafe<{
      code?: number;
      data?: {
        result?: Array<{
          bvid?: string;
          title?: string;
          author?: string;
          duration?: string;
          pic?: string;
          arcurl?: string;
        }>;
      };
    }>(
      `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(searchTerm)}&page_size=8`,
      7500,
      headers
    );

    const rows = res.data?.result || [];
    const candidates: ResolvedAudioCandidate[] = [];
    for (const r of rows) {
      if (!r.bvid || !r.title) continue;
      const cleanTitle = r.title.replace(/<[^>]+>/g, '').trim();
      const durSec = parseBiliDuration(r.duration);
      if (durSec && durSec > 900) continue; // Skip >15 min mixes/compilations
      const score = scoreMatch(query, canonical, cleanTitle, r.author || '', durSec);
      if (score < 8) continue;

      const cover = r.pic
        ? r.pic.startsWith('//')
          ? `https:${r.pic}`
          : r.pic
        : undefined;

      candidates.push({
        title: canonical?.title || cleanTitle,
        artist: canonical?.artist || r.author || 'Music Master',
        album: canonical?.album,
        durationSec: canonical?.durationSec || durSec,
        coverUrl: canonical?.coverUrl || cover,
        externalUrl: canonical?.externalUrl || r.arcurl || `https://www.bilibili.com/video/${r.bvid}`,
        sourceLabel: 'Full-Length Master Audio',
        isFullTrack: true,
        score: score + 10,
        fetchMp3Buffer: async () => {
          const c = await getBilibiliCookie();
          const h: Record<string, string> = {
            Referer: `https://www.bilibili.com/video/${r.bvid}`,
            'User-Agent': BROWSER_UA,
            ...(c ? { Cookie: c } : {}),
          };
          const viewRes = await fetchJsonSafe<{
            data?: { cid?: number; pages?: Array<{ cid?: number }> };
          }>(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(r.bvid!)}`, 7000, h);
          const cid = viewRes.data?.cid || viewRes.data?.pages?.[0]?.cid;
          if (!cid) throw new Error('Bilibili track CID missing');

          const playRes = await fetchJsonSafe<{
            data?: {
              dash?: {
                audio?: Array<{ baseUrl?: string; backupUrl?: string[] }>;
              };
              durl?: Array<{ url?: string }>;
            };
          }>(
            `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(r.bvid!)}&cid=${cid}&fnval=16&qn=64`,
            7000,
            h
          );
          const audioStreamUrl =
            playRes.data?.dash?.audio?.[0]?.baseUrl ||
            playRes.data?.dash?.audio?.[0]?.backupUrl?.[0] ||
            playRes.data?.durl?.[0]?.url;
          if (!audioStreamUrl) throw new Error('No Bilibili DASH audio stream found');

          return transcodeToMp3WithFfmpeg(audioStreamUrl, {
            Referer: `https://www.bilibili.com/video/${r.bvid}`,
          });
        },
      });
    }
    return candidates;
  } catch {
    return [];
  }
}

// =========================================================================
// Source 2: SoundCloud v2 API (Dynamic client_id + progressive/hls unencrypted)
// =========================================================================
let cachedScClientId = '';
let cachedScAt = 0;

async function getSoundCloudClientId(): Promise<string> {
  if (cachedScClientId && Date.now() - cachedScAt < 60 * 60 * 1000) {
    return cachedScClientId;
  }
  const pageHtml = await fetch('https://soundcloud.com/', {
    headers: { 'User-Agent': BROWSER_UA },
    signal: AbortSignal.timeout(7000),
  }).then((r) => r.text());

  const scripts = [...pageHtml.matchAll(/<script[^>]+src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g)]
    .map((m) => m[1])
    .reverse();

  for (const jsUrl of scripts.slice(0, 6)) {
    try {
      const jsText = await fetch(jsUrl, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: AbortSignal.timeout(6000),
      }).then((r) => r.text());
      const m = /client_id:"([a-zA-Z0-9]{20,40})"/.exec(jsText);
      if (m?.[1]) {
        cachedScClientId = m[1];
        cachedScAt = Date.now();
        return cachedScClientId;
      }
    } catch {
      // Try next script asset
    }
  }
  throw new Error('Could not resolve SoundCloud client ID');
}

async function searchSoundCloudCandidates(
  query: string,
  canonical: CanonicalMeta | null
): Promise<ResolvedAudioCandidate[]> {
  try {
    const clientId = await getSoundCloudClientId();
    const searchTerm = canonical ? `${canonical.artist} ${canonical.title}` : query;
    const data = await fetchJsonSafe<{
      collection?: Array<{
        id?: number;
        title?: string;
        duration?: number;
        snipped?: boolean;
        permalink_url?: string;
        artwork_url?: string;
        user?: { username?: string };
        media?: {
          transcodings?: Array<{
            url?: string;
            snipped?: boolean;
            format?: { protocol?: string; mime_type?: string };
          }>;
        };
      }>;
    }>(
      `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(searchTerm)}&client_id=${encodeURIComponent(clientId)}&limit=18`,
      7500
    );

    const out: ResolvedAudioCandidate[] = [];
    for (const t of data.collection || []) {
      if (!t.title || t.snipped) continue;
      const transcodings = (t.media?.transcodings || []).filter(
        (tr) =>
          !tr.snipped &&
          tr.url &&
          (tr.format?.protocol === 'progressive' || tr.format?.protocol === 'hls')
      );
      if (transcodings.length === 0) continue;

      const progressive = transcodings.find((tr) => tr.format?.protocol === 'progressive');
      const chosen = progressive || transcodings[0];
      const durSec = t.duration ? Math.round(t.duration / 1000) : undefined;
      if (durSec && durSec > 900) continue;

      const artist = t.user?.username || canonical?.artist || 'Artist';
      const score = scoreMatch(query, canonical, t.title, artist, durSec);
      if (score < 10) continue;

      const highArt = t.artwork_url ? t.artwork_url.replace('-large.', '-t500x500.') : undefined;
      out.push({
        title: canonical?.title || t.title,
        artist: canonical?.artist || artist,
        album: canonical?.album,
        durationSec: durSec || canonical?.durationSec,
        coverUrl: canonical?.coverUrl || highArt,
        externalUrl: t.permalink_url || canonical?.externalUrl,
        sourceLabel: 'SoundCloud Full Master',
        isFullTrack: true,
        score: score + 6,
        fetchMp3Buffer: async () => {
          const cid = await getSoundCloudClientId();
          const sep = chosen.url!.includes('?') ? '&' : '?';
          const resolved = await fetchJsonSafe<{ url?: string }>(
            `${chosen.url}${sep}client_id=${encodeURIComponent(cid)}`,
            7000
          );
          if (!resolved.url) throw new Error('SoundCloud stream URL unavailable');
          if (chosen.format?.protocol === 'progressive') {
            const dl = await downloadBufferWithLimit(resolved.url);
            return dl.buffer;
          }
          return transcodeToMp3WithFfmpeg(resolved.url);
        },
      });
    }
    return out;
  } catch {
    return [];
  }
}

// =========================================================================
// Source 3: Audius Strict Full MP3 Search
// =========================================================================
async function searchAudiusCandidates(
  query: string,
  canonical: CanonicalMeta | null
): Promise<ResolvedAudioCandidate[]> {
  try {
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
      `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=MARISEL_X_ULTRA&limit=10`,
      7500
    );

    const list: ResolvedAudioCandidate[] = [];
    for (const t of data.data || []) {
      if (!t.id || !t.title || t.is_streamable === false) continue;
      if (t.duration && t.duration > 720) continue;
      const artist = t.user?.name || 'Audius Artist';
      const score = scoreMatch(query, canonical, t.title, artist, t.duration);
      if (score < 16) continue;
      const streamUrl = `https://api.audius.co/v1/tracks/${encodeURIComponent(t.id)}/stream?app_name=MARISEL_X_ULTRA`;
      list.push({
        title: t.title,
        artist,
        durationSec: t.duration,
        coverUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'] || canonical?.coverUrl,
        externalUrl: t.permalink ? `https://audius.co${t.permalink}` : undefined,
        sourceLabel: 'Audius Full-Track MP3',
        isFullTrack: true,
        score,
        fetchMp3Buffer: async () => (await downloadBufferWithLimit(streamUrl)).buffer,
      });
    }
    return list;
  } catch {
    return [];
  }
}

async function resolveAndDispatchTrack(
  ctx: CommandContext,
  candidate: ResolvedAudioCandidate
): Promise<void> {
  const [mp3Buffer, coverBuffer] = await Promise.all([
    candidate.fetchMp3Buffer(),
    downloadCoverBuffer(candidate.coverUrl),
  ]);

  const safeFile = `${candidate.artist} - ${candidate.title}`
    .replace(/[^a-zA-Z0-9._ -]/g, '')
    .slice(0, 64)
    .trim() || 'marisel-track';

  const audioId = putCachedAudio(mp3Buffer, `${safeFile}.mp3`, 'audio/mpeg');
  const streamPath = `/api/media/cached-audio/${audioId}`;
  const downloadPath = `/api/media/cached-audio/${audioId}?download=1`;

  ctx.attachMedia?.({
    type: 'audio',
    url: streamPath,
    downloadUrl: downloadPath,
    title: candidate.title,
    artist: candidate.artist,
    album: candidate.album,
    coverUrl: candidate.coverUrl,
    durationSec: candidate.durationSec,
    isFullTrack: candidate.isFullTrack,
    source: candidate.sourceLabel,
  });

  const summary = [
    `*🎵 ${candidate.title}*`,
    `• Artist: ${candidate.artist}`,
    ...(candidate.album ? [`• Album: ${candidate.album}`] : []),
    `• Duration: ${formatSec(candidate.durationSec)}`,
    `• Audio: MP3 128kbps (${(mp3Buffer.length / (1024 * 1024)).toFixed(2)} MB)`,
    `• Track Type: ${candidate.isFullTrack ? 'Full-Length Song' : '30s Radio Preview'} (${candidate.sourceLabel})`,
    ...(candidate.externalUrl ? [`• Reference: ${candidate.externalUrl}`] : []),
  ].join('\n');

  if (ctx.chatJid === 'dashboard@local') {
    await ctx.reply(summary);
    return;
  }

  // WhatsApp Delivery: First send artwork card caption, then full MP3 with embedded externalAdReply cover & native Play/Pause/Continue controls
  if (coverBuffer || candidate.coverUrl) {
    await ctx
      .sendToChat(
        ctx.chatJid,
        {
          image: coverBuffer ? coverBuffer : { url: candidate.coverUrl! },
          caption: summary,
        },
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
      audio: mp3Buffer,
      mimetype: 'audio/mpeg',
      fileName: `${safeFile}.mp3`,
      ptt: false,
      contextInfo: {
        externalAdReply: {
          title: candidate.title,
          body: `${candidate.artist} · ${formatSec(candidate.durationSec)}`,
          mediaType: 2,
          renderLargerThumbnail: true,
          ...(coverBuffer ? { thumbnail: coverBuffer } : {}),
          ...(candidate.coverUrl ? { thumbnailUrl: candidate.coverUrl } : {}),
          sourceUrl: candidate.externalUrl || candidate.coverUrl || ctx.config.repoUrl,
        },
      },
    } as any,
    ctx.msg
  );
}

// Catalog helper for /api/media/search-music
export async function searchEnhancedCatalogTracks(query: string): Promise<Array<{
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  durationSec: number;
  coverUrl: string;
  streamUrl: string;
  downloadUrl: string;
  year: string;
  isFullTrack: boolean;
  source: string;
}>> {
  const canonicals = await fetchCanonicalTrackMetadata(query).catch(() => [] as CanonicalMeta[]);
  const primary = canonicals[0] || null;
  const [bili, sc, audius] = await Promise.all([
    searchBilibiliCandidates(query, primary),
    searchSoundCloudCandidates(query, primary),
    searchAudiusCandidates(query, primary),
  ]);

  const ranked = [...sc, ...bili, ...audius].sort((a, b) => b.score - a.score);
  const out: Array<any> = [];
  const seen = new Set<string>();

  for (let i = 0; i < ranked.length && out.length < 12; i++) {
    const item = ranked[i];
    const key = `${item.artist.toLowerCase()}::${item.title.toLowerCase()}::${item.sourceLabel}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `full_${i}_${Date.now()}`,
      title: item.title,
      artist: item.artist,
      album: item.album || 'Full Master',
      genre: 'Global Music',
      durationSec: item.durationSec || 210,
      coverUrl: item.coverUrl || '/src/assets/images/music_studio_cover.jpg',
      streamUrl: `/api/media/play-query?q=${encodeURIComponent(`${item.artist} ${item.title}`)}`,
      downloadUrl: `/api/media/play-query?q=${encodeURIComponent(`${item.artist} ${item.title}`)}&download=1`,
      year: '2025',
      isFullTrack: true,
      source: item.sourceLabel,
    });
  }
  return out;
}

export async function resolveBestFullTrackForApi(query: string): Promise<{
  id: string;
  buffer: Buffer;
  filename: string;
  title: string;
  artist: string;
  coverUrl?: string;
  durationSec?: number;
}> {
  const canonicals = await fetchCanonicalTrackMetadata(query).catch(() => [] as CanonicalMeta[]);
  const primary = canonicals[0] || null;
  const [sc, bili, audius] = await Promise.all([
    searchSoundCloudCandidates(query, primary),
    searchBilibiliCandidates(query, primary),
    searchAudiusCandidates(query, primary),
  ]);
  const ranked = [...sc, ...bili, ...audius].sort((a, b) => b.score - a.score);
  for (const cand of ranked.slice(0, 5)) {
    try {
      const buf = await cand.fetchMp3Buffer();
      const safeFile = `${cand.artist} - ${cand.title}`.replace(/[^a-zA-Z0-9._ -]/g, '').slice(0, 64).trim() || 'track';
      const id = putCachedAudio(buf, `${safeFile}.mp3`, 'audio/mpeg');
      return {
        id,
        buffer: buf,
        filename: `${safeFile}.mp3`,
        title: cand.title,
        artist: cand.artist,
        coverUrl: cand.coverUrl,
        durationSec: cand.durationSec,
      };
    } catch {
      // Try next candidate
    }
  }
  throw new Error(`Unable to resolve full audio track for "${query}".`);
}

export function registerMusicCommands(): void {
  commandRegistry.register({
    name: 'play',
    aliases: ['song', 'music', 'mp3', 'yta', 'playaudio'],
    category: 'Music & Media',
    description: 'Download & play any full-length song with cover art and native Play/Pause controls',
    usage: 'play <song name or artist - title>',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      const query = ctx.rawArgs.trim();
      if (!query) {
        await ctx.reply(
          `Usage: \`${ctx.prefix}play The Weeknd Blinding Lights\`\nOr pass a direct MP3 URL: \`${ctx.prefix}play https://...\``
        );
        return;
      }

      if (/^https?:\/\//i.test(query)) {
        const { buffer, contentType } = await downloadBufferWithLimit(query);
        const audioId = putCachedAudio(buffer, 'direct-track.mp3', contentType);
        ctx.attachMedia?.({
          type: 'audio',
          url: `/api/media/cached-audio/${audioId}`,
          downloadUrl: `/api/media/cached-audio/${audioId}?download=1`,
          title: 'Direct Audio Stream',
          artist: 'External URL',
          isFullTrack: true,
          source: 'Direct URL',
        });
        if (ctx.chatJid === 'dashboard@local') {
          await ctx.reply(
            `Audio URL verified and buffered (${(buffer.length / 1024).toFixed(1)} KB, ${contentType}). Use player controls below.`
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

      const canonicals = await fetchCanonicalTrackMetadata(query).catch(() => [] as CanonicalMeta[]);
      const primaryCanonical = canonicals[0] || null;

      const [scList, biliList, audiusList] = await Promise.all([
        searchSoundCloudCandidates(query, primaryCanonical),
        searchBilibiliCandidates(query, primaryCanonical),
        searchAudiusCandidates(query, primaryCanonical),
      ]);

      const ranked = [...scList, ...biliList, ...audiusList].sort((a, b) => b.score - a.score);

      for (const candidate of ranked.slice(0, 6)) {
        try {
          await resolveAndDispatchTrack(ctx, candidate);
          return;
        } catch {
          // Try next full-track master
        }
      }

      // Strictly last-resort fallback ONLY if full-track sources cannot resolve
      const previewMeta = canonicals.find((c) => Boolean(c.previewUrl));
      if (previewMeta?.previewUrl) {
        const previewCandidate: ResolvedAudioCandidate = {
          title: previewMeta.title,
          artist: previewMeta.artist,
          album: previewMeta.album,
          durationSec: 30,
          coverUrl: previewMeta.coverUrl,
          externalUrl: previewMeta.externalUrl,
          sourceLabel: 'Catalog Preview Fallback (30s)',
          isFullTrack: false,
          score: 1,
          fetchMp3Buffer: async () => transcodeToMp3WithFfmpeg(previewMeta.previewUrl!),
        };
        await resolveAndDispatchTrack(ctx, previewCandidate);
        return;
      }

      await ctx.reply(`No downloadable audio matched "${query}". Try specifying both artist and song title.`);
    },
  });

  commandRegistry.register({
    name: 'audius',
    category: 'Music & Media',
    description: 'Search and play full-length MP3 tracks from Audius Music Network',
    usage: 'audius <track or artist>',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      const query = ctx.rawArgs.trim();
      if (!query) {
        await ctx.reply(`Usage: \`${ctx.prefix}audius electronic lofi\``);
        return;
      }
      const tracks = await searchAudiusCandidates(query, null);
      if (tracks.length === 0) {
        await ctx.reply(`No matching streamable Audius tracks found for "${query}". Try \`${ctx.prefix}play ${query}\`.`);
        return;
      }
      await resolveAndDispatchTrack(ctx, tracks[0]);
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
      const audioId = putCachedAudio(buffer, 'audio-download.mp3', 'audio/mpeg');
      ctx.attachMedia?.({
        type: 'audio',
        url: `/api/media/cached-audio/${audioId}`,
        downloadUrl: `/api/media/cached-audio/${audioId}?download=1`,
        title: 'Downloaded Audio File',
        artist: new URL(url).hostname,
        isFullTrack: true,
        source: 'Direct URL',
      });
      if (ctx.chatJid === 'dashboard@local') {
        await ctx.reply(
          `Downloaded ${(buffer.length / 1024).toFixed(1)} KB (${contentType}) from URL. Player ready below.`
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
      const res = await fetchJsonSafe<{
        data?: Array<{
          title: string;
          duration?: number;
          link?: string;
          artist?: { name?: string };
        }>;
      }>(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=5`, 8000);
      const tracks = res.data || [];
      if (tracks.length === 0) {
        await ctx.reply(`No Deezer results found for "${q}".`);
        return;
      }
      const lines = tracks.map(
        (t, i) =>
          `${i + 1}. *${t.title}* — ${t.artist?.name || 'Artist'} (${formatSec(t.duration)})\n   ${t.link || ''}`
      );
      await ctx.reply(
        `*🎧 Deezer Results (${q})*\n\n${lines.join('\n\n')}\n\n_Run \`${ctx.prefix}play ${q}\` to play the full track._`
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
      const res = await fetchJsonSafe<{
        results?: Array<{
          trackName?: string;
          artistName?: string;
          collectionName?: string;
          trackTimeMillis?: number;
        }>;
      }>(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=5`, 8000);
      const tracks = res.results || [];
      if (tracks.length === 0) {
        await ctx.reply(`No iTunes tracks found for "${q}".`);
        return;
      }
      const lines = tracks.map(
        (t, i) =>
          `${i + 1}. *${t.trackName}* — ${t.artistName}${t.collectionName ? ` [${t.collectionName}]` : ''} (${formatSec(t.trackTimeMillis ? Math.round(t.trackTimeMillis / 1000) : undefined)})`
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

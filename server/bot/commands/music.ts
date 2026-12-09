import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

const MAX_VIDEO_BYTES = 36 * 1024 * 1024;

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
const MAX_CACHED_AUDIO = 40;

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
  timeoutMs = 26000,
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
    if (!res.ok && res.status !== 206) {
      throw new Error(`Media download returned HTTP ${res.status}`);
    }
    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      throw new Error('Media exceeds WhatsApp transfer size limit.');
    }
    const reader = res.body?.getReader();
    if (!reader) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > maxBytes) {
        throw new Error('Media exceeds WhatsApp transfer size limit.');
      }
      if (buf.length < 2048) {
        throw new Error('Downloaded media stream was empty or incomplete.');
      }
      return {
        buffer: buf,
        contentType: res.headers.get('content-type') || 'audio/mpeg',
      };
    }

    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('Media exceeds WhatsApp transfer size limit.');
      }
      chunks.push(chunk);
    }

    const buf = Buffer.concat(chunks);
    if (buf.length < 2048) {
      throw new Error('Downloaded media stream was empty or incomplete.');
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
      signal: AbortSignal.timeout(6000),
      headers: { 'User-Agent': BROWSER_UA },
    });
    if (!res.ok) return undefined;
    const raw = Buffer.from(await res.arrayBuffer());
    if (raw.length < 500) return undefined;
    // Normalize to crisp JPEG buffer
    return await sharp(raw)
      .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer()
      .catch(() => raw);
  } catch {
    return undefined;
  }
}

async function createOptimizedThumbnail(
  coverUrl?: string,
  rawBuffer?: Buffer
): Promise<Buffer | undefined> {
  try {
    let source = rawBuffer;
    if (!source && coverUrl && /^https?:\/\//i.test(coverUrl)) {
      const parsed = new URL(coverUrl);
      if (!isBlockedPrivateHost(parsed.hostname)) {
        const res = await fetch(parsed.toString(), {
          signal: AbortSignal.timeout(4000),
          headers: { 'User-Agent': BROWSER_UA },
        });
        if (res.ok) {
          source = Buffer.from(await res.arrayBuffer());
        }
      }
    }
    if (!source || source.length < 100) return undefined;
    // WhatsApp externalAdReply requires lightweight JPEG thumbnail (< 30KB)
    return await sharp(source)
      .resize(300, 300, { fit: 'cover' })
      .jpeg({ quality: 75 })
      .toBuffer();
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

async function transcodeBufferToMp3WithFfmpeg(
  inputBuffer: Buffer,
  ext = 'm4s'
): Promise<Buffer> {
  const stamp = `${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
  const inPath = path.join(os.tmpdir(), `mx_in_${stamp}.${ext}`);
  const outPath = path.join(os.tmpdir(), `mx_out_${stamp}.mp3`);

  try {
    fs.writeFileSync(inPath, inputBuffer);
    await new Promise<void>((resolve, reject) => {
      const args = [
        '-y',
        '-loglevel',
        'error',
        '-i',
        inPath,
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
      if (fs.existsSync(inPath)) fs.unlinkSync(inPath);
    } catch {
      // Ignore
    }
    try {
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    } catch {
      // Ignore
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
  'flip',
  'mashup',
  'slowed',
  'reverb',
  'nightcore',
  '8d audio',
  '8d',
  'karaoke',
  'instrumental',
  'sped up',
  'speed up',
  'ringtone',
  'parody',
  'reaction',
  'tutorial',
  'piano cover',
  'guitar cover',
  'piano version',
  'lullaby',
  'bass boosted',
  '1 hour',
  'loop',
  'extended',
  'drill',
  'remake',
  'repitched',
  'tribute',
  'orchestral',
  'tiktok',
  'minecraft',
  'roblox',
  'meme',
  'ai cover',
  'cover',
  'choreography',
  'concert',
  'fancam',
  '翻唱',
  '伴奏',
  '教程',
  '钢琴',
  '吉他',
  '舞力全开',
  '现场',
  '演唱会',
  '降调',
  '男版',
  '女版',
  '中文填词',
  '有氧',
  '燃脂',
  '开箱',
  '模板',
  '编舞',
  '舞台',
];

function stripParenTitle(text: string): string {
  return String(text || '')
    .replace(/\s*[\(\[].*?[\)\]]/g, ' ')
    .replace(/\s+(feat\.|ft\.|with)\s+.*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeHtmlEntities(text: string): string {
  return String(text || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'");
}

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
  const cTitle = (candidateTitle || '').toLowerCase();
  const cArtist = (candidateArtist || '').toLowerCase();
  const combined = `${cTitle} ${cArtist}`;

  let score = 50;

  for (const pTerm of PENALTY_TERMS) {
    if (combined.includes(pTerm) && !qLower.includes(pTerm)) {
      score -= 260;
    }
  }

  if ((cTitle.includes('/') || cTitle.includes(' vs ')) && !qLower.includes('/') && !qLower.includes(' vs ')) {
    score -= 180;
  }

  if (canonical) {
    const coreTitle = stripParenTitle(canonical.title).toLowerCase();
    const coreArtist = stripParenTitle(canonical.artist).split(/[,&]/)[0].trim().toLowerCase();
    const titleToks = tokenize(coreTitle);
    const artToks = tokenize(coreArtist);

    const allTitleHit = titleToks.length > 0 && titleToks.every((t) => cTitle.includes(t));
    const anyArtHit = artToks.length > 0 && artToks.some((t) => combined.includes(t));

    if (coreTitle && cTitle.includes(coreTitle)) {
      score += 120;
    } else if (allTitleHit) {
      score += 90;
    } else {
      score -= 260;
    }

    if (coreArtist && (combined.includes(coreArtist) || anyArtHit)) {
      score += 85;
    } else if (coreArtist) {
      score -= 150;
    }

    if (/(\[mv\]|\bmv\b|\bofficial\b|hi-res|无损|音源|中英|original|master)/i.test(cTitle)) {
      score += 40;
    }

    if (canonical.durationSec && candidateDurationSec && candidateDurationSec > 0) {
      const diff = Math.abs(canonical.durationSec - candidateDurationSec);
      if (diff <= 10) score += 110;
      else if (diff <= 25) score += 65;
      else if (diff > 60) score -= 180;
      else if (diff > 120) score -= 350;
    }
  } else {
    const qTokens = tokenize(query);
    for (const tok of qTokens) {
      if (combined.includes(tok)) {
        score += 25;
      }
    }
  }

  if (candidateDurationSec && candidateDurationSec < 50) {
    score -= 250;
  }

  return score;
}

async function fetchCanonicalTrackMetadata(query: string): Promise<CanonicalMeta[]> {
  const qClean = query.replace(/[^\w\s'-]/g, ' ').trim();
  const [deezerRes, itunesRes] = await Promise.allSettled([
    fetchJsonSafe<{
      data?: Array<{
        title?: string;
        duration?: number;
        preview?: string;
        link?: string;
        artist?: { name?: string };
        album?: { title?: string; cover_big?: string; cover_medium?: string };
      }>;
    }>(`https://api.deezer.com/search?q=${encodeURIComponent(qClean)}&limit=8`, 5500),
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
    }>(`https://itunes.apple.com/search?term=${encodeURIComponent(qClean)}&media=music&entity=song&limit=8`, 5500),
  ]);

  const list: CanonicalMeta[] = [];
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

  const qLower = query.toLowerCase();
  // Prefer studio original songs over "(On Vacation Version)", "(Piano Version)", remixes, lullabies, etc.
  list.sort((a, b) => {
    const aMod =
      /\b(remix|karaoke|tribute|cover|piano|lullaby|vacation|sped|slowed|instrumental|acoustic|live)\b/i.test(
        `${a.title} ${a.artist}`
      ) && !qLower.includes('remix') && !qLower.includes('live')
        ? 1
        : 0;
    const bMod =
      /\b(remix|karaoke|tribute|cover|piano|lullaby|vacation|sped|slowed|instrumental|acoustic|live)\b/i.test(
        `${b.title} ${b.artist}`
      ) && !qLower.includes('remix') && !qLower.includes('live')
        ? 1
        : 0;
    return aMod - bMod;
  });

  return list;
}

// =========================================================================
// Source 1: SoundCloud v2 API (Live Client ID Scraper + Plain HLS / Progressive)
// =========================================================================
let cachedScClientId = '';
let cachedScAt = 0;

async function getSoundCloudClientId(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedScClientId && Date.now() - cachedScAt < 30 * 60 * 1000) {
    return cachedScClientId;
  }
  try {
    const pageHtml = await fetch('https://soundcloud.com/', {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(4500),
    }).then((r) => r.text());

    const scripts = [...pageHtml.matchAll(/<script[^>]+src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g)]
      .map((m) => m[1])
      .reverse();

    for (const jsUrl of scripts.slice(0, 5)) {
      try {
        const jsText = await fetch(jsUrl, {
          headers: { 'User-Agent': BROWSER_UA },
          signal: AbortSignal.timeout(3500),
        }).then((r) => r.text());
        const m = /client_id:"([a-zA-Z0-9]{20,40})"/.exec(jsText);
        if (m?.[1]) {
          cachedScClientId = m[1];
          cachedScAt = Date.now();
          return cachedScClientId;
        }
      } catch {
        // Continue
      }
    }
  } catch {
    // Ignore
  }
  return cachedScClientId || 'EIaYzZALUWVfppZ7Y5MXb70vtNM4b2D3';
}

async function searchSoundCloudCandidates(
  query: string,
  canonical: CanonicalMeta | null
): Promise<ResolvedAudioCandidate[]> {
  try {
    let clientId = await getSoundCloudClientId();
    const searchTerms: string[] = [];
    if (canonical) {
      const cleanT = stripParenTitle(canonical.title);
      const cleanA = stripParenTitle(canonical.artist).split(/[,&]/)[0].trim();
      searchTerms.push(`${cleanA} ${cleanT}`);
    }
    if (!searchTerms.includes(query)) {
      searchTerms.push(query);
    }

    const fetchTerm = async (term: string, cid: string) =>
      fetchJsonSafe<{
        collection?: Array<{
          id?: number;
          title?: string;
          duration?: number;
          snipped?: boolean;
          policy?: string;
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
        `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(term)}&client_id=${encodeURIComponent(cid)}&limit=10`,
        5500
      );

    let results = await Promise.all(
      searchTerms.map((term) => fetchTerm(term, clientId).catch(() => ({ collection: [] })))
    );

    if (results.every((r) => !r.collection || r.collection.length === 0)) {
      clientId = await getSoundCloudClientId(true);
      results = await Promise.all(
        searchTerms.map((term) => fetchTerm(term, clientId).catch(() => ({ collection: [] })))
      );
    }

    const out: ResolvedAudioCandidate[] = [];
    const seenIds = new Set<number>();

    for (const data of results) {
      for (const t of data.collection || []) {
        if (!t.title || !t.id || t.snipped || t.policy === 'SNIP' || seenIds.has(t.id)) continue;
        seenIds.add(t.id);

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
        if (durSec && (durSec > 720 || durSec < 45)) continue;

        const artist = t.user?.username || canonical?.artist || 'Artist';
        const score = scoreMatch(query, canonical, t.title, artist, durSec);
        if (score < 40) continue;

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
          score: score + 10,
          fetchMp3Buffer: async () => {
            const cid = await getSoundCloudClientId();
            const sep = chosen.url!.includes('?') ? '&' : '?';
            const resolved = await fetchJsonSafe<{ url?: string }>(
              `${chosen.url}${sep}client_id=${encodeURIComponent(cid)}`,
              6500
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
    }
    return out;
  } catch {
    return [];
  }
}

// =========================================================================
// Source 2: Bilibili Hi-Res Audio & Progressive MP4 Video Engine (SPI Cookies)
// =========================================================================
let cachedBiliCookie = '';
let cachedBiliAt = 0;

async function getBilibiliHeaders(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && cachedBiliCookie && Date.now() - cachedBiliAt < 45 * 60 * 1000) {
    return {
      'User-Agent': BROWSER_UA,
      Referer: 'https://www.bilibili.com/',
      Cookie: cachedBiliCookie,
    };
  }
  try {
    const spi = await fetchJsonSafe<{
      code?: number;
      data?: { b_3?: string; b_4?: string };
    }>('https://api.bilibili.com/x/frontend/finger/spi', 5000, {
      Referer: 'https://www.bilibili.com/',
    });
    if (spi.data?.b_3 && spi.data?.b_4) {
      cachedBiliCookie = `buvid3=${spi.data.b_3}; buvid4=${spi.data.b_4};`;
      cachedBiliAt = Date.now();
    }
  } catch {
    // Proceed without SPI if unavailable
  }
  return {
    'User-Agent': BROWSER_UA,
    Referer: 'https://www.bilibili.com/',
    ...(cachedBiliCookie ? { Cookie: cachedBiliCookie } : {}),
  };
}

interface BilibiliSearchHit {
  bvid?: string;
  aid?: number;
  title?: string;
  duration?: string;
  author?: string;
  pic?: string;
}

async function searchBilibiliVideosRaw(
  keyword: string,
  headers: Record<string, string>
): Promise<BilibiliSearchHit[] | null> {
  try {
    const res = await fetch(
      `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(keyword)}`,
      { headers, signal: AbortSignal.timeout(6500) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      code?: number;
      data?: { result?: BilibiliSearchHit[] };
    };
    if (data.code && data.code !== 0) return null;
    return data.data?.result || [];
  } catch {
    return null;
  }
}

async function fetchBilibiliAudioMp3(bvid: string): Promise<Buffer> {
  const headers = await getBilibiliHeaders();
  const pagelist = await fetchJsonSafe<{
    data?: Array<{ cid?: number }>;
  }>(`https://api.bilibili.com/x/player/pagelist?bvid=${encodeURIComponent(bvid)}`, 6000, headers);
  const cid = pagelist.data?.[0]?.cid;
  if (!cid) throw new Error('Bilibili video cid missing');

  const play = await fetchJsonSafe<{
    data?: {
      dash?: {
        audio?: Array<{
          id?: number;
          bandwidth?: number;
          baseUrl?: string;
          backupUrl?: string[];
        }>;
      };
    };
  }>(
    `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(bvid)}&cid=${cid}&qn=64&fnval=16`,
    6500,
    headers
  );

  const audioStreams = [...(play.data?.dash?.audio || [])].sort(
    (a, b) => (a.bandwidth || 0) - (b.bandwidth || 0)
  );
  // Prefer crisp ~128-192kbps AAC stream (id 30232/30280) so conversion is fast & under 24MB
  const preferred =
    audioStreams.find((s) => s.id === 30232) ||
    audioStreams.find((s) => (s.bandwidth || 0) >= 96000 && (s.bandwidth || 0) <= 260000) ||
    audioStreams[0];

  if (!preferred?.baseUrl) {
    throw new Error('No Bilibili DASH audio stream found');
  }

  const urlsToTry = [preferred.baseUrl, ...(preferred.backupUrl || [])].filter(Boolean);
  urlsToTry.sort((a, b) => {
    const aFast = a.includes('akamaized.net') ? 0 : 1;
    const bFast = b.includes('akamaized.net') ? 0 : 1;
    return aFast - bFast;
  });
  let lastErr: unknown = null;
  for (const mediaUrl of urlsToTry) {
    try {
      const dl = await downloadBufferWithLimit(mediaUrl, MAX_AUDIO_BYTES, 24000, {
        ...headers,
        Range: 'bytes=0-',
      });
      return await transcodeBufferToMp3WithFfmpeg(dl.buffer, 'm4s');
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Failed to fetch Bilibili audio');
}

async function fetchBilibiliVideoMp4(
  query: string,
  canonical: CanonicalMeta | null
): Promise<{ buffer: Buffer; title: string; bvid: string } | null> {
  let headers = await getBilibiliHeaders();
  const cleanCore = canonical
    ? `${stripParenTitle(canonical.artist).split(/[,&]/)[0].trim()} ${stripParenTitle(canonical.title)}`
    : query;
  let hits = await searchBilibiliVideosRaw(cleanCore, headers);
  if (hits === null || hits.length === 0) {
    headers = await getBilibiliHeaders(true);
    hits = (await searchBilibiliVideosRaw(`${cleanCore} MV`, headers)) ||
      (await searchBilibiliVideosRaw(query, headers));
  }

  const seen = new Set<string>();
  const scored: Array<{ bvid: string; title: string; score: number }> = [];
  for (const v of hits || []) {
    if (!v.bvid || seen.has(v.bvid)) continue;
    seen.add(v.bvid);
    const title = decodeHtmlEntities(v.title || '');
    const durSec = parseTimestampSec(v.duration);
    if (durSec && (durSec > 720 || durSec < 30)) continue;
    let s = scoreMatch(query, canonical, title, v.author || '', durSec);
    if (/(\[mv\]|\bmv\b|official\s*(music\s*)?video)/i.test(title)) s += 60;
    scored.push({ bvid: v.bvid, title, score: s });
  }
  scored.sort((a, b) => b.score - a.score);

  for (const cand of scored.slice(0, 3)) {
    try {
      const pagelist = await fetchJsonSafe<{ data?: Array<{ cid?: number }> }>(
        `https://api.bilibili.com/x/player/pagelist?bvid=${encodeURIComponent(cand.bvid)}`,
        6000,
        headers
      );
      const cid = pagelist.data?.[0]?.cid;
      if (!cid) continue;

      for (const qn of [64, 32, 16]) {
        const play = await fetchJsonSafe<{
          data?: { durl?: Array<{ url?: string; backup_url?: string[]; size?: number }> };
        }>(
          `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(cand.bvid)}&cid=${cid}&qn=${qn}&fnval=1`,
          6500,
          headers
        );
        const durl = play.data?.durl?.[0];
        if (!durl?.url) continue;
        if (durl.size && durl.size > MAX_VIDEO_BYTES) continue;

        const candidates = [durl.url, ...(durl.backup_url || [])].filter(Boolean);
        candidates.sort((a, b) => {
          const aFast = a.includes('akamaized.net') ? 0 : 1;
          const bFast = b.includes('akamaized.net') ? 0 : 1;
          return aFast - bFast;
        });

        for (const videoUrl of candidates) {
          try {
            const dl = await downloadBufferWithLimit(videoUrl, MAX_VIDEO_BYTES, 22000, {
              ...headers,
              Range: 'bytes=0-',
            });
            return { buffer: dl.buffer, title: cand.title, bvid: cand.bvid };
          } catch {
            // Try next mirror URL
          }
        }
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function searchBilibiliCandidates(
  query: string,
  canonical: CanonicalMeta | null
): Promise<ResolvedAudioCandidate[]> {
  try {
    let headers = await getBilibiliHeaders();
    const searchTerm = canonical
      ? `${stripParenTitle(canonical.artist).split(/[,&]/)[0].trim()} ${stripParenTitle(canonical.title)}`
      : query;

    let hits = await searchBilibiliVideosRaw(searchTerm, headers);
    if (hits === null) {
      headers = await getBilibiliHeaders(true);
      hits = await searchBilibiliVideosRaw(searchTerm, headers);
    }
    if ((!hits || hits.length === 0) && searchTerm.toLowerCase() !== query.toLowerCase()) {
      hits = await searchBilibiliVideosRaw(query, headers);
    }

    const out: ResolvedAudioCandidate[] = [];
    const seen = new Set<string>();
    for (const v of hits || []) {
      if (!v.bvid || seen.has(v.bvid)) continue;
      seen.add(v.bvid);
      const cleanTitle = decodeHtmlEntities(v.title || '');
      const durSec = parseTimestampSec(v.duration);
      if (durSec && (durSec > 720 || durSec < 45)) continue;

      const score = scoreMatch(query, canonical, cleanTitle, v.author || '', durSec);
      if (score < 40) continue;

      const coverRaw = v.pic
        ? v.pic.startsWith('//')
          ? `https:${v.pic}`
          : v.pic
        : undefined;
      const bvid = v.bvid;

      out.push({
        title: canonical?.title || cleanTitle,
        artist: canonical?.artist || v.author || 'Artist',
        album: canonical?.album,
        durationSec: durSec || canonical?.durationSec,
        coverUrl: canonical?.coverUrl || coverRaw,
        externalUrl: `https://www.bilibili.com/video/${bvid}`,
        sourceLabel: 'Hi-Res Global Audio Engine',
        isFullTrack: true,
        score: score + 15,
        fetchMp3Buffer: () => fetchBilibiliAudioMp3(bvid),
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

interface YouTubeSearchVideo {
  videoId: string;
  title: string;
  url: string;
  thumbnail: string;
  timestamp: string;
  durationSec?: number;
  views: string;
  ago: string;
  author: string;
}

function parseTimestampSec(ts?: string): number | undefined {
  if (!ts) return undefined;
  const parts = ts.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => !Number.isFinite(n))) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

async function searchYouTubeTopVideo(query: string): Promise<YouTubeSearchVideo | null> {
  try {
    const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, {
      signal: AbortSignal.timeout(5500),
      headers: {
        'User-Agent': BROWSER_UA,
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) return null;
    const html = await res.text();

    const match = /var ytInitialData = (\{.+?\});<\/script>/s.exec(html);
    if (!match) return null;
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
                      publishedTimeText?: { simpleText?: string };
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

    for (const sec of sections) {
      for (const entry of sec.itemSectionRenderer?.contents || []) {
        const v = entry.videoRenderer;
        if (v?.videoId && v.title?.runs?.[0]?.text) {
          const title = v.title.runs.map((r) => r.text || '').join('').trim();
          const timestamp = v.lengthText?.simpleText?.trim() || 'LIVE';
          const viewsRaw = v.viewCountText?.simpleText?.replace(/\s*views?/i, '').trim() || '-';
          const ago = v.publishedTimeText?.simpleText?.trim() || '-';
          const author = v.ownerText?.runs?.[0]?.text?.trim() || '-';
          return {
            videoId: v.videoId,
            title,
            url: `https://youtube.com/watch?v=${v.videoId}`,
            thumbnail: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
            timestamp,
            durationSec: parseTimestampSec(timestamp),
            views: viewsRaw,
            ago,
            author,
          };
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

interface CachedQueryAudio {
  audioId: string;
  buffer: Buffer;
  fileName: string;
  title: string;
  artist: string;
  coverUrl?: string;
  durationSec?: number;
  sourceLabel: string;
  video?: YouTubeSearchVideo | null;
}

const queryAudioCache = new Map<string, CachedQueryAudio>();

function storeQueryAudioCache(cacheKey: string, entry: CachedQueryAudio): void {
  queryAudioCache.set(cacheKey, entry);
  while (queryAudioCache.size > 40) {
    const oldest = queryAudioCache.keys().next().value;
    if (oldest) queryAudioCache.delete(oldest);
  }
}

function buildPlayerCaption(
  type: 'audio' | 'song' | 'video',
  botName: string,
  video: YouTubeSearchVideo
): string {
  const banner = type === 'video' ? `${botName} VIDEO PLAYER` : `${botName} SONG PLAYER`;
  return (
    `*${banner}*\n\n` +
    `╭───────────────◆\n` +
    `│⿻ *Title:* ${video.title}\n` +
    `│⿻ *Duration:* ${video.timestamp || 'LIVE'}\n` +
    `│⿻ *Views:* ${video.views || '-'}\n` +
    `│⿻ *Uploaded:* ${video.ago || '-'}\n` +
    `│⿻ *Channel:* ${video.author || '-'}\n` +
    `╰────────────────◆\n\n` +
    `🔗 ${video.url}`
  );
}

async function resolveAndDispatchTrack(
  ctx: CommandContext,
  candidate: ResolvedAudioCandidate,
  skipCardIfAlreadySent = false,
  preloaded?: { mp3Buffer: Buffer; coverBuffer?: Buffer | null },
  cacheContext?: { cacheKey: string; video?: YouTubeSearchVideo | null }
): Promise<void> {
  const [mp3Buffer, coverBuffer] = preloaded
    ? [preloaded.mp3Buffer, preloaded.coverBuffer ?? undefined]
    : await Promise.all([
        candidate.fetchMp3Buffer(),
        downloadCoverBuffer(candidate.coverUrl),
      ]);

  const thumbBuffer = await createOptimizedThumbnail(candidate.coverUrl, coverBuffer);

  const safeFile = `${candidate.artist} - ${candidate.title}`
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/[^a-zA-Z0-9._ -]/g, '')
    .slice(0, 64)
    .trim() || 'marisel-track';

  const fileName = `${safeFile}.mp3`;
  const audioId = putCachedAudio(mp3Buffer, fileName, 'audio/mpeg');
  const streamPath = `/api/media/cached-audio/${audioId}`;
  const downloadPath = `/api/media/cached-audio/${audioId}?download=1`;

  if (cacheContext && candidate.isFullTrack) {
    storeQueryAudioCache(cacheContext.cacheKey, {
      audioId,
      buffer: mp3Buffer,
      fileName,
      title: candidate.title,
      artist: candidate.artist,
      coverUrl: candidate.coverUrl,
      durationSec: candidate.durationSec,
      sourceLabel: candidate.sourceLabel,
      video: cacheContext.video ?? null,
    });
  }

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
    `▶️ *Control:* Tap Play on the audio message to Play, Pause & Resume.`,
  ].join('\n');

  if (ctx.chatJid === 'dashboard@local') {
    await ctx.reply(summary);
    return;
  }

  // 1. WhatsApp Delivery: Send visual album cover card (unless YouTube Search card was already dispatched early)
  if (!skipCardIfAlreadySent) {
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
          await ctx.reply(summary).catch(() => {});
        });
    } else {
      await ctx.reply(summary).catch(() => {});
    }
  }

  // 2. WhatsApp Delivery: Send playable MP3 audio message with exact seconds (avoids Baileys music-metadata lookup) and embedded cover art
  const audioPayload: Record<string, any> = {
    audio: mp3Buffer,
    mimetype: 'audio/mpeg',
    fileName: `${safeFile}.mp3`,
    ptt: false,
    ...(candidate.durationSec ? { seconds: Math.round(candidate.durationSec) } : {}),
  };

  if (thumbBuffer) {
    audioPayload.contextInfo = {
      externalAdReply: {
        title: candidate.title,
        body: `${candidate.artist} · ${formatSec(candidate.durationSec)}`,
        mediaType: 1,
        renderLargerThumbnail: true,
        thumbnail: thumbBuffer,
        sourceUrl: candidate.externalUrl || candidate.coverUrl || ctx.config.repoUrl,
        showAdAttribution: false,
      },
    };
  }

  try {
    await ctx.sendToChat(ctx.chatJid, audioPayload as any, ctx.msg);
  } catch {
    await ctx.sendToChat(
      ctx.chatJid,
      {
        audio: mp3Buffer,
        mimetype: 'audio/mpeg',
        fileName: `${safeFile}.mp3`,
        ptt: false,
        ...(candidate.durationSec ? { seconds: Math.round(candidate.durationSec) } : {}),
      } as any,
      ctx.msg
    );
  }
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
    const key = `${item.artist.toLowerCase()}::${item.title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `full_${i}_${Date.now()}`,
      title: item.title,
      artist: item.artist,
      album: item.album || 'Full Master',
      genre: 'Global Music',
      durationSec: item.durationSec || 210,
      coverUrl: item.coverUrl || '/assets/images/music_studio_cover.jpg',
      streamUrl: `/api/media/play-query?q=${encodeURIComponent(`${item.artist} ${item.title}`)}`,
      downloadUrl: `/api/media/play-query?q=${encodeURIComponent(`${item.artist} ${item.title}`)}&download=1`,
      year: '2026',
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
  const cacheKey = query.toLowerCase().trim();
  const existing = queryAudioCache.get(cacheKey);
  if (existing) {
    if (!getCachedAudio(existing.audioId)) {
      existing.audioId = putCachedAudio(existing.buffer, existing.fileName, 'audio/mpeg');
    }
    return {
      id: existing.audioId,
      buffer: existing.buffer,
      filename: existing.fileName,
      title: existing.title,
      artist: existing.artist,
      coverUrl: existing.coverUrl,
      durationSec: existing.durationSec,
    };
  }

  const canonicals = await fetchCanonicalTrackMetadata(query).catch(() => [] as CanonicalMeta[]);
  const primary = canonicals[0] || null;
  const [bili, sc, audius] = await Promise.all([
    searchBilibiliCandidates(query, primary),
    searchSoundCloudCandidates(query, primary),
    searchAudiusCandidates(query, primary),
  ]);
  const ranked = [...sc, ...bili, ...audius].sort((a, b) => b.score - a.score);
  for (const cand of ranked.slice(0, 5)) {
    try {
      const buf = await cand.fetchMp3Buffer();
      const safeFile = `${cand.artist} - ${cand.title}`.replace(/[^a-zA-Z0-9._ -]/g, '').slice(0, 64).trim() || 'track';
      const fileName = `${safeFile}.mp3`;
      const id = putCachedAudio(buf, fileName, 'audio/mpeg');
      storeQueryAudioCache(cacheKey, {
        audioId: id,
        buffer: buf,
        fileName,
        title: cand.title,
        artist: cand.artist,
        coverUrl: cand.coverUrl,
        durationSec: cand.durationSec,
        sourceLabel: cand.sourceLabel,
      });
      return {
        id,
        buffer: buf,
        filename: fileName,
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

async function executeMediaPlayerCommand(
  ctx: CommandContext,
  kind: 'audio' | 'document' | 'video'
): Promise<void> {
  const query = ctx.rawArgs.trim();
  if (!query) {
    const sample =
      kind === 'video'
        ? `${ctx.prefix}video Burna Boy Last Last`
        : `${ctx.prefix}${kind === 'document' ? 'song' : 'play'} Sabrina Carpenter Espresso`;
    await ctx.reply(
      `Please provide a ${kind === 'video' ? 'video' : 'song'} name or keyword.\nExample: \`${sample}\``
    );
    return;
  }

  if (/^https?:\/\//i.test(query) && kind !== 'video') {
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
    const payload =
      kind === 'document'
        ? {
            document: buffer,
            mimetype: contentType.startsWith('audio/') ? contentType : 'audio/mpeg',
            fileName: 'downloaded-audio.mp3',
          }
        : {
            audio: buffer,
            mimetype: contentType.startsWith('audio/') ? contentType : 'audio/mpeg',
            fileName: 'downloaded-audio.mp3',
            ptt: false,
          };
    await ctx.sendToChat(ctx.chatJid, payload, ctx.msg);
    return;
  }

  if (ctx.sock && ctx.chatJid !== 'dashboard@local') {
    void ctx.sock.sendPresenceUpdate(kind === 'video' ? 'composing' : 'recording', ctx.chatJid).catch(() => {});
  }

  // Check instant memory cache first for audio/song queries
  const cacheKey = query.toLowerCase();
  if (kind !== 'video') {
    const cached = queryAudioCache.get(cacheKey);
    if (cached) {
      if (!getCachedAudio(cached.audioId)) {
        cached.audioId = putCachedAudio(cached.buffer, cached.fileName, 'audio/mpeg');
      }
      ctx.attachMedia?.({
        type: 'audio',
        url: `/api/media/cached-audio/${cached.audioId}`,
        downloadUrl: `/api/media/cached-audio/${cached.audioId}?download=1`,
        title: cached.title,
        artist: cached.artist,
        coverUrl: cached.coverUrl,
        durationSec: cached.durationSec,
        isFullTrack: true,
        source: cached.sourceLabel,
      });
      if (ctx.chatJid === 'dashboard@local') {
        const dashMsg = cached.video
          ? buildPlayerCaption(kind === 'document' ? 'song' : 'audio', ctx.config.botName, cached.video)
          : `*🎵 ${cached.title}*`;
        await ctx.reply(`${dashMsg}\n\n▶️ Full Audio ready (${(cached.buffer.length / (1024 * 1024)).toFixed(2)} MB).`);
        return;
      }
      if (cached.video) {
        const caption = buildPlayerCaption(kind === 'document' ? 'song' : 'audio', ctx.config.botName, cached.video);
        const coverBuf = await downloadCoverBuffer(cached.video.thumbnail);
        await ctx
          .sendToChat(ctx.chatJid, { image: coverBuf || { url: cached.video.thumbnail }, caption }, ctx.msg)
          .catch(() => {});
      }
      if (kind === 'document') {
        await ctx.sendToChat(
          ctx.chatJid,
          { document: cached.buffer, mimetype: 'audio/mpeg', fileName: cached.fileName },
          ctx.msg
        );
      } else {
        const thumbBuffer = await createOptimizedThumbnail(cached.coverUrl);
        await ctx.sendToChat(
          ctx.chatJid,
          {
            audio: cached.buffer,
            mimetype: 'audio/mpeg',
            fileName: cached.fileName,
            ptt: false,
            ...(cached.durationSec ? { seconds: Math.round(cached.durationSec) } : {}),
            ...(thumbBuffer
              ? {
                  contextInfo: {
                    externalAdReply: {
                      title: cached.title,
                      body: cached.artist,
                      mediaType: 1,
                      renderLargerThumbnail: true,
                      thumbnail: thumbBuffer,
                      sourceUrl: cached.video?.url || ctx.config.repoUrl,
                      showAdAttribution: false,
                    },
                  },
                }
              : {}),
          } as any,
          ctx.msg
        );
      }
      return;
    }
  }

  // Parallel: canonical metadata (Deezer + iTunes) + YouTube preview card
  const [canonicals, video] = await Promise.all([
    fetchCanonicalTrackMetadata(query).catch(() => [] as CanonicalMeta[]),
    searchYouTubeTopVideo(query),
  ]);
  const primaryCanonical = canonicals[0] || null;

  if (kind === 'video') {
    const caption = video
      ? buildPlayerCaption('video', ctx.config.botName, video)
      : `*${ctx.config.botName} VIDEO PLAYER*\n\n🎬 ${primaryCanonical ? `${primaryCanonical.artist} - ${primaryCanonical.title}` : query}`;

    const videoPromise = fetchBilibiliVideoMp4(query, primaryCanonical).catch(() => null);

    if (ctx.chatJid !== 'dashboard@local') {
      const thumbUrl = video?.thumbnail || primaryCanonical?.coverUrl;
      const thumbBuf = thumbUrl ? await downloadCoverBuffer(thumbUrl) : undefined;
      if (thumbBuf || thumbUrl) {
        await ctx
          .sendToChat(
            ctx.chatJid,
            {
              image: thumbBuf || { url: thumbUrl! },
              caption,
            },
            ctx.msg
          )
          .catch(async () => {
            await ctx.reply(caption).catch(() => {});
          });
      } else {
        await ctx.reply(caption).catch(() => {});
      }
    }

    const mp4 = await videoPromise;
    if (mp4) {
      const safeTitle = (mp4.title || video?.title || query)
        .replace(/[\\/:*?"<>|]/g, '')
        .slice(0, 64)
        .trim() || 'video';
      if (ctx.chatJid === 'dashboard@local') {
        await ctx.reply(`${caption}\n\n• MP4 Ready (${(mp4.buffer.length / (1024 * 1024)).toFixed(2)} MB)`);
        return;
      }
      await ctx.sendToChat(
        ctx.chatJid,
        {
          video: mp4.buffer,
          mimetype: 'video/mp4',
          fileName: `${safeTitle}.mp4`,
          caption: `🎬 ${video?.title || mp4.title}`,
        },
        ctx.msg
      );
      return;
    }

    await ctx.reply(
      `${caption}\n\nUnable to download a direct MP4 under 36 MB for "${query}".${video?.url ? ` Watch here:\n${video.url}` : ''}`
    );
    return;
  }

  // Audio (.play) / Document (.song): resolve full-track candidates across Bilibili, SoundCloud & Audius in parallel
  const [biliList, scList, audiusList] = await Promise.all([
    searchBilibiliCandidates(query, primaryCanonical),
    searchSoundCloudCandidates(query, primaryCanonical),
    searchAudiusCandidates(query, primaryCanonical),
  ]);
  const ranked = [...scList, ...biliList, ...audiusList].sort((a, b) => b.score - a.score);

  // Send visual card immediately on WhatsApp while the audio MP3 is fetched & transcoded
  let cardSentOnWhatsApp = false;
  if (ctx.chatJid !== 'dashboard@local') {
    const thumbUrl = video?.thumbnail || primaryCanonical?.coverUrl || ranked[0]?.coverUrl;
    const caption = video
      ? buildPlayerCaption(kind === 'document' ? 'song' : 'audio', ctx.config.botName, video)
      : [
          `*${ctx.config.botName} ${kind === 'document' ? 'SONG' : 'MUSIC'} PLAYER*`,
          ``,
          `╭───────────────◆`,
          `│⿻ *Title:* ${primaryCanonical?.title || ranked[0]?.title || query}`,
          `│⿻ *Artist:* ${primaryCanonical?.artist || ranked[0]?.artist || '-'}`,
          `│⿻ *Duration:* ${formatSec(primaryCanonical?.durationSec || ranked[0]?.durationSec)}`,
          `╰────────────────◆`,
        ].join('\n');

    const coverBuf = thumbUrl ? await downloadCoverBuffer(thumbUrl) : undefined;
    if (coverBuf || thumbUrl) {
      await ctx
        .sendToChat(
          ctx.chatJid,
          {
            image: coverBuf || { url: thumbUrl! },
            caption,
          },
          ctx.msg
        )
        .then(() => {
          cardSentOnWhatsApp = true;
        })
        .catch(() => {});
    }
  }

  for (const candidate of ranked.slice(0, 5)) {
    try {
      if (kind === 'document' && ctx.chatJid !== 'dashboard@local') {
        const buf = await candidate.fetchMp3Buffer();
        const safeFile = `${candidate.artist} - ${candidate.title}`
          .replace(/[\\/:*?"<>|]/g, '')
          .slice(0, 64)
          .trim() || 'marisel-track';
        const fileName = `${safeFile}.mp3`;
        const audioId = putCachedAudio(buf, fileName, 'audio/mpeg');
        storeQueryAudioCache(cacheKey, {
          audioId,
          buffer: buf,
          fileName,
          title: candidate.title,
          artist: candidate.artist,
          coverUrl: candidate.coverUrl,
          durationSec: candidate.durationSec,
          sourceLabel: candidate.sourceLabel,
          video,
        });
        await ctx.sendToChat(
          ctx.chatJid,
          { document: buf, mimetype: 'audio/mpeg', fileName },
          ctx.msg
        );
        return;
      }
      await resolveAndDispatchTrack(ctx, candidate, cardSentOnWhatsApp, undefined, { cacheKey, video });
      return;
    } catch {
      // Try next candidate
    }
  }

  // Last-resort preview fallback ONLY if all full-track sources failed
  const previewMeta = canonicals.find((c) => Boolean(c.previewUrl));
  if (previewMeta?.previewUrl) {
    try {
      const dl = await downloadBufferWithLimit(previewMeta.previewUrl, MAX_AUDIO_BYTES, 12000);
      const buf = await transcodeBufferToMp3WithFfmpeg(dl.buffer, 'm4a');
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
        fetchMp3Buffer: async () => buf,
      };
      await resolveAndDispatchTrack(ctx, previewCandidate, cardSentOnWhatsApp, {
        mp3Buffer: buf,
        coverBuffer: await downloadCoverBuffer(previewMeta.coverUrl),
      });
      return;
    } catch {
      // Fall through
    }
  }

  await ctx.reply(`No downloadable audio matched "${query}". Try specifying both artist and song title.`);
}

export function registerMusicCommands(): void {
  commandRegistry.register({
    name: 'play',
    aliases: ['music', 'mp3', 'yta', 'playaudio'],
    category: 'Music & Media',
    description: 'Fast YouTube & full-track audio player with cover card and Play/Pause controls',
    usage: 'play <song name or artist - title>',
    ownerOnly: false,
    cooldownSec: 2,
    execute: (ctx) => executeMediaPlayerCommand(ctx, 'audio'),
  });

  commandRegistry.register({
    name: 'song',
    aliases: ['songdl', 'mp3doc'],
    category: 'Music & Media',
    description: 'Download any full-length song as an MP3 document file with cover details',
    usage: 'song <song name or artist - title>',
    ownerOnly: false,
    cooldownSec: 2,
    execute: (ctx) => executeMediaPlayerCommand(ctx, 'document'),
  });

  commandRegistry.register({
    name: 'video',
    aliases: ['ytmp4', 'ytv', 'mp4'],
    category: 'Music & Media',
    description: 'Search and download YouTube videos directly as MP4 with preview card',
    usage: 'video <video title or query>',
    ownerOnly: false,
    cooldownSec: 3,
    execute: (ctx) => executeMediaPlayerCommand(ctx, 'video'),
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

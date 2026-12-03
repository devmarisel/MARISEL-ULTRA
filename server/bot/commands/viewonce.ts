import {
  downloadContentFromMessage,
  downloadMediaMessage,
  extractMessageContent,
  getMediaKeys,
  normalizeMessageContent,
  type MediaType,
  type proto,
  type WAMessage,
  type WASocket,
} from '@whiskeysockets/baileys';
import crypto from 'crypto';
import fs from 'fs';
import pino from 'pino';
import {
  configStore,
  type RawViewOnceKeyRecord,
} from '../../config/store.ts';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

const silentLogger = pino({ level: 'silent' });

export interface ExtractedViewOnceMedia {
  mediaType: 'image' | 'video' | 'audio' | 'document';
  hkdfMediaType?: MediaType;
  mimetype: string;
  caption: string;
  ptt: boolean;
  fileName?: string;
  innerMessage: proto.IMessage;
  isEphemeral?: boolean;
  ephemeralExpiration?: number;
  mediaNode:
    | proto.Message.IImageMessage
    | proto.Message.IVideoMessage
    | proto.Message.IAudioMessage
    | proto.Message.IDocumentMessage
    | proto.Message.IStickerMessage;
}

export interface ValidatedViewOnceKeys {
  valid: boolean;
  reason?: string;
  mediaKey?: Buffer;
  directPath?: string;
  url?: string;
  fileSha256?: Buffer;
  fileEncSha256?: Buffer;
  fileLength?: number;
}

export function validateViewOnceMediaKeys(
  mediaNode: unknown
): ValidatedViewOnceKeys {
  if (!mediaNode || typeof mediaNode !== 'object') {
    return { valid: false, reason: 'Media node is missing or empty' };
  }
  const node = mediaNode as Record<string, unknown>;
  const mediaKey = normalizeBinaryField(node.mediaKey);
  if (!mediaKey) {
    return { valid: false, reason: 'Missing mediaKey in payload' };
  }
  if (mediaKey.length !== 32) {
    return {
      valid: false,
      reason: `Corrupted mediaKey length: ${mediaKey.length} bytes (expected 32-byte AES-256 HKDF key)`,
    };
  }

  const directPath =
    typeof node.directPath === 'string' ? node.directPath.trim() : '';
  const url = typeof node.url === 'string' ? node.url.trim() : '';
  if (!directPath && !url) {
    return {
      valid: false,
      reason: 'Missing media download path (both directPath and url are empty)',
    };
  }

  const fileSha256 = normalizeBinaryField(node.fileSha256);
  const fileEncSha256 = normalizeBinaryField(node.fileEncSha256);
  const fileLength = Number(node.fileLength || 0);

  return {
    valid: true,
    mediaKey,
    directPath: directPath || undefined,
    url: url || undefined,
    fileSha256,
    fileEncSha256,
    fileLength: fileLength > 0 ? fileLength : undefined,
  };
}

export function normalizeBinaryField(val: unknown): Buffer | undefined {
  if (!val) return undefined;
  if (Buffer.isBuffer(val)) return val.length > 0 ? val : undefined;
  if (val instanceof Uint8Array) {
    return val.byteLength > 0 ? Buffer.from(val) : undefined;
  }
  if (Array.isArray(val)) {
    const buf = Buffer.from(val);
    return buf.length > 0 ? buf : undefined;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return undefined;
    const buf = Buffer.from(trimmed, 'base64');
    return buf.length > 0 ? buf : undefined;
  }
  if (typeof val === 'object') {
    const record = val as Record<string, unknown>;
    const numericKeys = Object.keys(record)
      .filter((k) => /^\d+$/.test(k))
      .sort((a, b) => Number(a) - Number(b));
    if (numericKeys.length > 0) {
      const bytes = numericKeys.map((k) => Number(record[k]) & 0xff);
      return Buffer.from(bytes);
    }
  }
  return undefined;
}

function unwrapMessageRecursive(
  raw: proto.IMessage | null | undefined
): {
  message: proto.IMessage;
  isViewOnceWrapper: boolean;
  isEphemeral: boolean;
  ephemeralExpiration?: number;
} | null {
  let current = raw;
  let isViewOnceWrapper = false;
  let isEphemeral = false;
  let ephemeralExpiration: number | undefined;

  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (
      current.viewOnceMessage?.message ||
      current.viewOnceMessageV2?.message ||
      current.viewOnceMessageV2Extension?.message
    ) {
      isViewOnceWrapper = true;
      current =
        current.viewOnceMessage?.message ||
        current.viewOnceMessageV2?.message ||
        current.viewOnceMessageV2Extension?.message;
      continue;
    }
    if (current.ephemeralMessage?.message) {
      isEphemeral = true;
      const eph = current.ephemeralMessage as { expiration?: number; message?: proto.IMessage };
      if (typeof eph.expiration === 'number') {
        ephemeralExpiration = eph.expiration;
      }
      current = current.ephemeralMessage.message;
      continue;
    }
    if (current.deviceSentMessage?.message) {
      current = current.deviceSentMessage.message;
      continue;
    }
    if (current.documentWithCaptionMessage?.message) {
      current = current.documentWithCaptionMessage.message;
      continue;
    }
    if (current.editedMessage?.message) {
      current = current.editedMessage.message;
      continue;
    }
    if (current.botInvokeMessage?.message) {
      current = current.botInvokeMessage.message;
      continue;
    }
    if (current.associatedChildMessage?.message) {
      current = current.associatedChildMessage.message;
      continue;
    }
    if (current.groupStatusMessage?.message) {
      current = current.groupStatusMessage.message;
      continue;
    }
    if (current.groupStatusMessageV2?.message) {
      current = current.groupStatusMessageV2.message;
      continue;
    }
    if (current.groupMentionedMessage?.message) {
      current = current.groupMentionedMessage.message;
      continue;
    }
    if (current.lottieStickerMessage?.message) {
      current = current.lottieStickerMessage.message;
      continue;
    }
    if (current.eventCoverImage?.message) {
      current = current.eventCoverImage.message;
      continue;
    }
    if (current.pollCreationOptionImageMessage?.message) {
      current = current.pollCreationOptionImageMessage.message;
      continue;
    }
    if (current.statusMentionMessage?.message) {
      current = current.statusMentionMessage.message;
      continue;
    }
    break;
  }

  if (!current) return null;
  const normalized =
    extractMessageContent(current) || normalizeMessageContent(current) || current;
  return {
    message: normalized,
    isViewOnceWrapper,
    isEphemeral,
    ephemeralExpiration,
  };
}

export function extractViewOnceMedia(
  rawMessage: proto.IMessage | null | undefined,
  allowUnflaggedMedia = false
): ExtractedViewOnceMedia | null {
  const unwrappedResult = unwrapMessageRecursive(rawMessage);
  if (!unwrappedResult) return null;

  const { message: unwrapped, isViewOnceWrapper, isEphemeral, ephemeralExpiration } =
    unwrappedResult;

  if (
    unwrapped.imageMessage &&
    (allowUnflaggedMedia || isViewOnceWrapper || unwrapped.imageMessage.viewOnce)
  ) {
    return {
      mediaType: 'image',
      hkdfMediaType: 'image',
      mimetype: unwrapped.imageMessage.mimetype || 'image/jpeg',
      caption: unwrapped.imageMessage.caption || '',
      ptt: false,
      isEphemeral,
      ephemeralExpiration,
      innerMessage: { imageMessage: unwrapped.imageMessage },
      mediaNode: unwrapped.imageMessage,
    };
  }

  if (
    unwrapped.videoMessage &&
    (allowUnflaggedMedia || isViewOnceWrapper || unwrapped.videoMessage.viewOnce)
  ) {
    return {
      mediaType: 'video',
      hkdfMediaType: 'video',
      mimetype: unwrapped.videoMessage.mimetype || 'video/mp4',
      caption: unwrapped.videoMessage.caption || '',
      ptt: false,
      isEphemeral,
      ephemeralExpiration,
      innerMessage: { videoMessage: unwrapped.videoMessage },
      mediaNode: unwrapped.videoMessage,
    };
  }

  if (
    unwrapped.ptvMessage &&
    (allowUnflaggedMedia || isViewOnceWrapper || unwrapped.ptvMessage.viewOnce)
  ) {
    return {
      mediaType: 'video',
      hkdfMediaType: 'ptv',
      mimetype: unwrapped.ptvMessage.mimetype || 'video/mp4',
      caption: unwrapped.ptvMessage.caption || '',
      ptt: false,
      isEphemeral,
      ephemeralExpiration,
      innerMessage: { ptvMessage: unwrapped.ptvMessage },
      mediaNode: unwrapped.ptvMessage,
    };
  }

  if (
    unwrapped.audioMessage &&
    (allowUnflaggedMedia || isViewOnceWrapper || unwrapped.audioMessage.viewOnce)
  ) {
    return {
      mediaType: 'audio',
      hkdfMediaType: unwrapped.audioMessage.ptt ? 'ptt' : 'audio',
      mimetype: unwrapped.audioMessage.mimetype || 'audio/ogg; codecs=opus',
      caption: '',
      ptt: Boolean(unwrapped.audioMessage.ptt),
      isEphemeral,
      ephemeralExpiration,
      innerMessage: { audioMessage: unwrapped.audioMessage },
      mediaNode: unwrapped.audioMessage,
    };
  }

  if (
    unwrapped.documentMessage &&
    (allowUnflaggedMedia ||
      isViewOnceWrapper ||
      Boolean((unwrapped.documentMessage as { viewOnce?: boolean | null }).viewOnce))
  ) {
    return {
      mediaType: 'document',
      hkdfMediaType: 'document',
      mimetype: unwrapped.documentMessage.mimetype || 'application/octet-stream',
      caption: unwrapped.documentMessage.caption || '',
      ptt: false,
      fileName: unwrapped.documentMessage.fileName || 'viewonce-file',
      isEphemeral,
      ephemeralExpiration,
      innerMessage: { documentMessage: unwrapped.documentMessage },
      mediaNode: unwrapped.documentMessage,
    };
  }

  if (
    unwrapped.stickerMessage &&
    (allowUnflaggedMedia ||
      isViewOnceWrapper ||
      Boolean((unwrapped.stickerMessage as { viewOnce?: boolean | null }).viewOnce))
  ) {
    return {
      mediaType: 'image',
      hkdfMediaType: 'sticker',
      mimetype: unwrapped.stickerMessage.mimetype || 'image/webp',
      caption: '',
      ptt: false,
      isEphemeral,
      ephemeralExpiration,
      innerMessage: { stickerMessage: unwrapped.stickerMessage },
      mediaNode: unwrapped.stickerMessage,
    };
  }

  return null;
}

export function toRawViewOnceKeyRecord(params: {
  messageId: string;
  chatJid: string;
  senderPhone: string;
  participant?: string;
  fromMe?: boolean;
  extracted: ExtractedViewOnceMedia;
}): RawViewOnceKeyRecord | null {
  if (!params.messageId) return null;

  const validation = validateViewOnceMediaKeys(params.extracted.mediaNode);
  const mediaKeyBuf = validation.mediaKey;
  if (!mediaKeyBuf) return null;

  const shaBuf = validation.fileSha256;
  const encShaBuf = validation.fileEncSha256;

  return {
    messageId: params.messageId,
    timestamp: new Date().toISOString(),
    chatJid: params.chatJid,
    senderPhone: params.senderPhone,
    mediaType: params.extracted.mediaType,
    mimetype: params.extracted.mimetype,
    caption: params.extracted.caption,
    ptt: params.extracted.ptt,
    fileName: params.extracted.fileName,
    mediaKeyBase64: mediaKeyBuf.toString('base64'),
    ...(shaBuf ? { fileSha256Base64: shaBuf.toString('base64') } : {}),
    ...(encShaBuf ? { fileEncSha256Base64: encShaBuf.toString('base64') } : {}),
    ...(validation.directPath ? { directPath: validation.directPath } : {}),
    ...(validation.url ? { url: validation.url } : {}),
    ...(params.participant ? { participant: params.participant } : {}),
    ...(typeof params.fromMe === 'boolean' ? { fromMe: params.fromMe } : {}),
    isEphemeral: Boolean(params.extracted.isEphemeral),
    ...(typeof params.extracted.ephemeralExpiration === 'number'
      ? { ephemeralExpiration: params.extracted.ephemeralExpiration }
      : {}),
    validatedKeyLength: mediaKeyBuf.length,
    status: validation.valid ? 'captured' : 'corrupted',
  };
}

function hydrateExtractedFromRecord(record: RawViewOnceKeyRecord): ExtractedViewOnceMedia {
  const mediaKey = Buffer.from(record.mediaKeyBase64, 'base64');
  const fileSha256 = record.fileSha256Base64
    ? Buffer.from(record.fileSha256Base64, 'base64')
    : undefined;
  const fileEncSha256 = record.fileEncSha256Base64
    ? Buffer.from(record.fileEncSha256Base64, 'base64')
    : undefined;

  const baseNode = {
    mediaKey,
    ...(fileSha256 ? { fileSha256 } : {}),
    ...(fileEncSha256 ? { fileEncSha256 } : {}),
    ...(record.directPath ? { directPath: record.directPath } : {}),
    ...(record.url ? { url: record.url } : {}),
    mimetype: record.mimetype,
  };

  if (record.mediaType === 'image') {
    const node: proto.Message.IImageMessage = { ...baseNode, caption: record.caption };
    return {
      mediaType: 'image',
      mimetype: record.mimetype,
      caption: record.caption,
      ptt: false,
      innerMessage: { imageMessage: node },
      mediaNode: node,
    };
  }
  if (record.mediaType === 'video') {
    const node: proto.Message.IVideoMessage = { ...baseNode, caption: record.caption };
    return {
      mediaType: 'video',
      mimetype: record.mimetype,
      caption: record.caption,
      ptt: false,
      innerMessage: { videoMessage: node },
      mediaNode: node,
    };
  }
  if (record.mediaType === 'document') {
    const node: proto.Message.IDocumentMessage = {
      ...baseNode,
      caption: record.caption,
      fileName: record.fileName || 'viewonce-file',
    };
    return {
      mediaType: 'document',
      mimetype: record.mimetype,
      caption: record.caption,
      ptt: false,
      fileName: record.fileName,
      innerMessage: { documentMessage: node },
      mediaNode: node,
    };
  }

  const node: proto.Message.IAudioMessage = { ...baseNode, ptt: record.ptt };
  return {
    mediaType: 'audio',
    mimetype: record.mimetype,
    caption: '',
    ptt: record.ptt,
    innerMessage: { audioMessage: node },
    mediaNode: node,
  };
}

async function streamToBuffer(stream: AsyncIterable<Uint8Array | Buffer>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function buildCandidateDownloadUrls(directPath?: string, url?: string): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];
  const push = (u?: string) => {
    if (!u || !u.startsWith('http')) return;
    if (!seen.has(u)) {
      seen.add(u);
      urls.push(u);
    }
  };

  push(url);
  if (directPath) {
    const cleanPath = directPath.startsWith('/') ? directPath : `/${directPath}`;
    if (url) {
      try {
        const parsedHost = new URL(url).host;
        push(`https://${parsedHost}${cleanPath}`);
      } catch {
        // Ignore malformed URL
      }
    }
    push(`https://mmg.whatsapp.net${cleanPath}`);
    push(`https://mms.whatsapp.net${cleanPath}`);
  }
  return urls;
}

async function fetchAndDecryptDirect(
  downloadUrl: string,
  mediaKey: Buffer,
  hkdfType: MediaType,
  expectedFileSha256?: Buffer
): Promise<Buffer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  let encBuf: Buffer;
  try {
    const res = await fetch(downloadUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Origin: 'https://web.whatsapp.com',
        'User-Agent': 'WhatsApp/2.24.24.78 Mozilla/5.0',
      },
    });
    if (!res.ok) {
      const err = new Error(`WhatsApp CDN returned HTTP ${res.status}`) as Error & {
        statusCode?: number;
      };
      err.statusCode = res.status;
      throw err;
    }
    const arr = await res.arrayBuffer();
    encBuf = Buffer.from(arr);
  } finally {
    clearTimeout(timer);
  }

  if (encBuf.length <= 16) {
    throw new Error('Encrypted media payload was too small.');
  }

  const { cipherKey, iv, macKey } = await getMediaKeys(mediaKey, hkdfType);

  // WhatsApp media blobs end with a 10-byte HMAC-SHA256 MAC
  let ciphertext = encBuf;
  if (encBuf.length > 26 && (encBuf.length - 10) % 16 === 0) {
    const candidateCipher = encBuf.subarray(0, encBuf.length - 10);
    const trailingMac = encBuf.subarray(encBuf.length - 10);
    if (macKey) {
      const computedMac = crypto
        .createHmac('sha256', macKey)
        .update(iv)
        .update(candidateCipher)
        .digest()
        .subarray(0, 10);
      if (crypto.timingSafeEqual(trailingMac, computedMac)) {
        ciphertext = candidateCipher;
      } else {
        ciphertext = candidateCipher;
      }
    } else {
      ciphertext = candidateCipher;
    }
  }

  const decipher = crypto.createDecipheriv('aes-256-cbc', cipherKey, iv);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  if (decrypted.length === 0) {
    throw new Error('Decrypted media buffer was empty.');
  }

  if (expectedFileSha256 && expectedFileSha256.length === 32) {
    const actualSha = crypto.createHash('sha256').update(decrypted).digest();
    if (!crypto.timingSafeEqual(actualSha, expectedFileSha256)) {
      throw new Error('Decrypted SHA-256 mismatch.');
    }
  }

  return decrypted;
}

export async function decryptViewOnceBuffer(
  sock: WASocket | undefined | null,
  key: proto.IMessageKey,
  extracted: ExtractedViewOnceMedia
): Promise<Buffer> {
  const mediaKey = normalizeBinaryField(extracted.mediaNode.mediaKey);
  if (!mediaKey || mediaKey.length === 0) {
    throw new Error(
      'View-once payload missing mediaKey; WhatsApp withheld decryption keys.'
    );
  }

  let directPath = extracted.mediaNode.directPath || undefined;
  let url = extracted.mediaNode.url || undefined;
  const fileSha256 = normalizeBinaryField(extracted.mediaNode.fileSha256);
  const fileEncSha256 = normalizeBinaryField(extracted.mediaNode.fileEncSha256);
  const mediaType = (extracted.hkdfMediaType || extracted.mediaType) as MediaType;
  const hkdfCandidates: MediaType[] = Array.from(
    new Set<MediaType>([
      mediaType,
      extracted.mediaType as MediaType,
      ...(extracted.mediaType === 'audio' ? (['ptt', 'audio'] as MediaType[]) : []),
      ...(extracted.mediaType === 'video' ? (['ptv', 'video'] as MediaType[]) : []),
      ...(extracted.mediaType === 'image' ? (['sticker', 'image'] as MediaType[]) : []),
    ])
  );

  const tryAllDownloadStrategies = async (
    currUrl?: string,
    currDirectPath?: string
  ): Promise<{ buffer?: Buffer; lastErr?: unknown; needsReupload: boolean }> => {
    let lastErr: unknown;
    let needsReupload = false;

    // Strategy 1: Baileys downloadContentFromMessage across full URL, directPath, and CDN hosts
    const dcAttempts: Array<() => Promise<Buffer>> = [];
    if (currUrl) {
      dcAttempts.push(async () => {
        const stream = await downloadContentFromMessage({ mediaKey, url: currUrl }, mediaType);
        return streamToBuffer(stream);
      });
    }
    if (currDirectPath || currUrl) {
      dcAttempts.push(async () => {
        const stream = await downloadContentFromMessage(
          { mediaKey, directPath: currDirectPath, url: currUrl },
          mediaType
        );
        return streamToBuffer(stream);
      });
      dcAttempts.push(async () => {
        const stream = await downloadContentFromMessage(
          { mediaKey, directPath: currDirectPath, url: currUrl },
          mediaType,
          { host: 'mmg.whatsapp.net' } as Record<string, unknown>
        );
        return streamToBuffer(stream);
      });
      dcAttempts.push(async () => {
        const stream = await downloadContentFromMessage(
          { mediaKey, directPath: currDirectPath, url: currUrl },
          mediaType,
          { host: 'mms.whatsapp.net' } as Record<string, unknown>
        );
        return streamToBuffer(stream);
      });
    }

    for (const run of dcAttempts) {
      try {
        const buf = await run();
        if (buf && buf.length > 0) return { buffer: buf, needsReupload: false };
      } catch (err) {
        lastErr = err;
        const status =
          (err as { output?: { statusCode?: number }; statusCode?: number; status?: number })
            ?.output?.statusCode ??
          (err as { statusCode?: number })?.statusCode ??
          (err as { status?: number })?.status;
        if (status === 403 || status === 404 || status === 410 || status === 412) {
          needsReupload = true;
        }
      }
    }

    // Strategy 2: Direct fetch + manual HKDF + AES-256-CBC decryption across CDN URLs & HKDF mappings
    const candidateUrls = buildCandidateDownloadUrls(currDirectPath, currUrl);
    for (const candidateUrl of candidateUrls) {
      for (const hkdfType of hkdfCandidates) {
        try {
          const buf = await fetchAndDecryptDirect(candidateUrl, mediaKey, hkdfType, fileSha256);
          if (buf && buf.length > 0) return { buffer: buf, needsReupload: false };
        } catch (err) {
          lastErr = err;
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 403 || status === 404 || status === 410 || status === 412) {
            needsReupload = true;
          }
        }
      }
    }

    return { lastErr, needsReupload };
  };

  const firstPass = await tryAllDownloadStrategies(url, directPath);
  if (firstPass.buffer) return firstPass.buffer;

  // Strategy 3: Explicitly request WhatsApp media re-upload (bypasses Baileys v7 Boom.status bug!)
  if (sock && typeof sock.updateMediaMessage === 'function' && key?.id && key?.remoteJid) {
    const syntheticUrl =
      url || (directPath ? `https://mmg.whatsapp.net${directPath.startsWith('/') ? directPath : `/${directPath}`}` : undefined);

    const buildSyntheticMsg = (fromMeOverride: boolean): WAMessage => {
      const normalizedNode = {
        ...extracted.mediaNode,
        mediaKey,
        ...(syntheticUrl ? { url: syntheticUrl } : {}),
        ...(directPath ? { directPath } : {}),
        ...(fileSha256 ? { fileSha256 } : {}),
        ...(fileEncSha256 ? { fileEncSha256 } : {}),
      };
      const innerMsg: proto.IMessage =
        extracted.mediaType === 'image'
          ? { imageMessage: normalizedNode as proto.Message.IImageMessage }
          : extracted.mediaType === 'video'
            ? { videoMessage: normalizedNode as proto.Message.IVideoMessage }
            : extracted.mediaType === 'document'
              ? { documentMessage: normalizedNode as proto.Message.IDocumentMessage }
              : { audioMessage: normalizedNode as proto.Message.IAudioMessage };
      return {
        key: { ...key, fromMe: fromMeOverride },
        message: innerMsg,
      };
    };

    const fromMeCandidates = Array.from(
      new Set<boolean>([Boolean(key.fromMe), !Boolean(key.fromMe)])
    );

    for (const fromMeVal of fromMeCandidates) {
      try {
        const syntheticMsg = buildSyntheticMsg(fromMeVal);
        const refreshedMsg = await Promise.race([
          sock.updateMediaMessage(syntheticMsg),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Media re-upload request timed out')), 6000)
          ),
        ]);
        const refreshedContent = extractMessageContent(refreshedMsg.message);
        const refreshedMedia =
          refreshedContent?.imageMessage ||
          refreshedContent?.videoMessage ||
          refreshedContent?.audioMessage ||
          refreshedContent?.documentMessage ||
          refreshedContent?.stickerMessage;

        if (refreshedMedia?.url || refreshedMedia?.directPath) {
          url = refreshedMedia.url || url;
          directPath = refreshedMedia.directPath || directPath;
          const retryPass = await tryAllDownloadStrategies(url, directPath);
          if (retryPass.buffer) return retryPass.buffer;
        }

        // Also try Baileys downloadMediaMessage with syntheticUrl guaranteed present
        const buf = await downloadMediaMessage(
          syntheticMsg,
          'buffer',
          {},
          {
            reuploadRequest: sock.updateMediaMessage,
            logger: silentLogger,
          }
        );
        const out = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
        if (out.length > 0) return out;
      } catch {
        // Continue to next reupload attempt
      }
    }
  }

  throw firstPass.lastErr instanceof Error
    ? firstPass.lastErr
    : new Error(
        'Unable to decrypt view-once media (CDN link may have expired or mediaKey was withheld).'
      );
}

function getQuotedContextInfo(msg: WAMessage): proto.IContextInfo | undefined {
  let m = msg.message;
  for (let depth = 0; depth < 7 && m; depth += 1) {
    if (m.ephemeralMessage?.message) {
      m = m.ephemeralMessage.message;
      continue;
    }
    if (m.deviceSentMessage?.message) {
      m = m.deviceSentMessage.message;
      continue;
    }
    if (m.editedMessage?.message) {
      m = m.editedMessage.message;
      continue;
    }
    if (m.documentWithCaptionMessage?.message) {
      m = m.documentWithCaptionMessage.message;
      continue;
    }
    if (m.associatedChildMessage?.message) {
      m = m.associatedChildMessage.message;
      continue;
    }
    if (m.botInvokeMessage?.message) {
      m = m.botInvokeMessage.message;
      continue;
    }
    if (m.viewOnceMessage?.message) {
      m = m.viewOnceMessage.message;
      continue;
    }
    if (m.viewOnceMessageV2?.message) {
      m = m.viewOnceMessageV2.message;
      continue;
    }
    if (m.viewOnceMessageV2Extension?.message) {
      m = m.viewOnceMessageV2Extension.message;
      continue;
    }
    if (m.groupMentionedMessage?.message) {
      m = m.groupMentionedMessage.message;
      continue;
    }
    if (m.groupStatusMessage?.message) {
      m = m.groupStatusMessage.message;
      continue;
    }
    if (m.groupStatusMessageV2?.message) {
      m = m.groupStatusMessageV2.message;
      continue;
    }
    break;
  }
  if (!m) return undefined;

  const direct =
    m.extendedTextMessage?.contextInfo ||
    m.imageMessage?.contextInfo ||
    m.videoMessage?.contextInfo ||
    m.ptvMessage?.contextInfo ||
    m.audioMessage?.contextInfo ||
    m.documentMessage?.contextInfo ||
    m.stickerMessage?.contextInfo ||
    m.interactiveMessage?.contextInfo ||
    m.buttonsMessage?.contextInfo ||
    m.listMessage?.contextInfo;
  if (direct) return direct;

  for (const val of Object.values(m)) {
    if (val && typeof val === 'object' && 'contextInfo' in val) {
      const ci = (val as { contextInfo?: proto.IContextInfo }).contextInfo;
      if (ci && (ci.quotedMessage || ci.stanzaId)) {
        return ci;
      }
    }
  }
  return undefined;
}

async function handleViewOnceRetrieve(
  ctx: CommandContext,
  sendToOwnerDm: boolean
): Promise<void> {
  const store = ctx.store || configStore;
  const isDashboard = ctx.chatJid === 'dashboard@local';
  if (isDashboard) {
    const items = store.getVaultItems();
    if (items.length === 0) {
      await ctx.reply(
        `Reply to a View-Once photo, video, audio, or document in WhatsApp with \`${ctx.prefix}${ctx.commandName}\`, or enable Auto View-Once Capture to populate the Vault.`
      );
      return;
    }
    const latest = items.slice(0, 5).map(
      (item, idx) =>
        `${idx + 1}. ${item.mediaType.toUpperCase()} from +${item.senderPhone} (${(item.sizeBytes / 1024).toFixed(1)} KB)`
    );
    await ctx.reply(
      `*View-Once Vault (${items.length} saved)*\n\n${latest.join('\n')}\n\nOpen the *View-Once Vault* tab to preview or download recovered media.`
    );
    return;
  }

  if (ctx.sock) {
    await ctx.sock
      .sendMessage(ctx.chatJid, { react: { text: '🐳', key: ctx.msg.key } })
      .catch(() => {});
  }

  if (!ctx.sock) {
    await ctx.reply('WhatsApp must be connected to retrieve View-Once media.');
    return;
  }

  const contextInfo = getQuotedContextInfo(ctx.msg);
  const stanzaId = contextInfo?.stanzaId || '';
  const quoted = contextInfo?.quotedMessage;

  if (!quoted && !stanzaId) {
    await ctx.reply(
      `🍁 Please reply to a view-once photo, video, voice note, or file with \`${ctx.prefix}${ctx.commandName}\`!`
    );
    return;
  }

  const senderDigits =
    (contextInfo?.participant || ctx.senderPhone).split('@')[0].replace(/\D/g, '') ||
    ctx.senderPhone;

  // 1. Vault cache hit (already decrypted on arrival)
  if (stanzaId) {
    const vaulted = store.getVaultFileByMessageId(stanzaId);
    if (vaulted) {
      const buffer = fs.readFileSync(vaulted.filePath);
      const captionLines = [
        `*View-Once Retrieved — ${ctx.config.botName}*`,
        `• Type: ${vaulted.item.mediaType.toUpperCase()}`,
        `• Sender: +${vaulted.item.senderPhone}`,
        ...(vaulted.item.caption ? [`• Caption: ${vaulted.item.caption}`] : []),
      ].join('\n');

      const payload =
        vaulted.item.mediaType === 'image'
          ? { image: buffer, mimetype: vaulted.item.mimetype || 'image/jpeg', caption: captionLines }
          : vaulted.item.mediaType === 'video'
            ? { video: buffer, mimetype: vaulted.item.mimetype || 'video/mp4', caption: captionLines }
            : vaulted.item.mediaType === 'document'
              ? {
                  document: buffer,
                  mimetype: vaulted.item.mimetype,
                  fileName: vaulted.item.filename,
                  caption: captionLines,
                }
              : {
                  audio: buffer,
                  mimetype: vaulted.item.mimetype || 'audio/mp4',
                  ptt: Boolean(vaulted.item.ptt),
                };

      if (sendToOwnerDm) {
        const sent = await ctx.sendOwnerDm(payload);
        if (sent) {
          await ctx.reply('View-Once media recovered from Vault and forwarded privately to Owner DM.');
        } else if (!ctx.isGroup) {
          await ctx.sendToChat(ctx.chatJid, payload, ctx.msg);
        } else {
          await ctx.reply('View-Once media is saved in your Dashboard Vault (set Owner Number in Settings for DM forwarding).');
        }
      } else {
        await ctx.sendToChat(ctx.chatJid, payload, ctx.msg);
      }
      return;
    }
  }

  // 2. Build decryption candidates from: live memory cache -> disk raw key store -> quoted payload
  const candidates: Array<{ extracted: ExtractedViewOnceMedia; key: proto.IMessageKey }> = [];

  const cachedOriginal = stanzaId ? ctx.lookupCachedMessage?.(stanzaId) : undefined;
  const extractedFromCached = cachedOriginal
    ? extractViewOnceMedia(cachedOriginal.message, true)
    : null;
  if (extractedFromCached) {
    candidates.push({
      extracted: extractedFromCached,
      key: cachedOriginal?.key || {
        remoteJid: ctx.chatJid,
        id: stanzaId || undefined,
        participant: contextInfo?.participant || undefined,
        fromMe: false,
      },
    });
  }

  const diskMeta = stanzaId ? store.getRawViewOnceMeta(stanzaId) : null;
  if (diskMeta) {
    candidates.push({
      extracted: hydrateExtractedFromRecord(diskMeta),
      key: {
        remoteJid: diskMeta.chatJid || ctx.chatJid,
        id: diskMeta.messageId,
        participant: diskMeta.participant || contextInfo?.participant || undefined,
        fromMe: diskMeta.fromMe ?? false,
      },
    });
  }

  const extractedFromQuoted = quoted ? extractViewOnceMedia(quoted, true) : null;
  if (extractedFromQuoted) {
    candidates.push({
      extracted: extractedFromQuoted,
      key: {
        remoteJid: ctx.chatJid,
        id: stanzaId || undefined,
        participant: contextInfo?.participant || undefined,
        fromMe: false,
      },
    });
  }

  const hasKeyedCandidate = candidates.some((c) =>
    Boolean(normalizeBinaryField(c.extracted.mediaNode.mediaKey))
  );

  // 3. If WhatsApp stripped mediaKey from quotedMessage and we didn't have it cached yet,
  // ask the primary phone for a placeholder resend and wait briefly for messages.upsert to populate cache/disk.
  if (
    !hasKeyedCandidate &&
    stanzaId &&
    typeof ctx.sock.requestPlaceholderResend === 'function'
  ) {
    const ownDigits = new Set(
      [
        ctx.sock.user?.id?.split('@')[0]?.split(':')[0]?.replace(/\D/g, ''),
        (ctx.sock.user as { lid?: string } | undefined)?.lid
          ?.split('@')[0]
          ?.split(':')[0]
          ?.replace(/\D/g, ''),
      ].filter((d): d is string => Boolean(d))
    );
    const quotedPartDigits = contextInfo?.participant
      ? contextInfo.participant.split('@')[0]?.split(':')[0]?.replace(/\D/g, '')
      : '';
    const likelyFromMe = Boolean(quotedPartDigits && ownDigits.has(quotedPartDigits));

    const reqKey: proto.IMessageKey = {
      remoteJid: ctx.chatJid,
      id: stanzaId,
      participant: contextInfo?.participant || undefined,
      fromMe: likelyFromMe,
    };
    ctx.sock.requestPlaceholderResend(reqKey).catch(() => {});

    for (let waitIdx = 0; waitIdx < 15; waitIdx += 1) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const freshCached = ctx.lookupCachedMessage?.(stanzaId);
      const freshFromCached = freshCached
        ? extractViewOnceMedia(freshCached.message, true)
        : null;
      if (freshFromCached && normalizeBinaryField(freshFromCached.mediaNode.mediaKey)) {
        candidates.unshift({
          extracted: freshFromCached,
          key: freshCached?.key || reqKey,
        });
        break;
      }
      const freshDiskMeta = store.getRawViewOnceMeta(stanzaId);
      if (freshDiskMeta) {
        candidates.unshift({
          extracted: hydrateExtractedFromRecord(freshDiskMeta),
          key: {
            remoteJid: freshDiskMeta.chatJid || ctx.chatJid,
            id: freshDiskMeta.messageId,
            participant: freshDiskMeta.participant || contextInfo?.participant || undefined,
            fromMe: freshDiskMeta.fromMe ?? false,
          },
        });
        break;
      }
    }
  }

  if (candidates.length === 0) {
    if (stanzaId && ctx.isWithheldViewOnce?.(stanzaId)) {
      await ctx.reply(
        'WhatsApp withheld this View-Once message from the linked session (`view_once_unavailable_fanout`). If you paired before updating, click *Disconnect & Clear Session* on the dashboard and re-pair once so WhatsApp links as an Android companion.'
      );
      return;
    }
    await ctx.reply(
      'No photo, video, voice note, or document found in the replied message.'
    );
    return;
  }

  let decryptedBuffer: Buffer | null = null;
  let usedExtracted = candidates[0].extracted;
  let lastErr: unknown;

  for (const cand of candidates) {
    try {
      decryptedBuffer = await decryptViewOnceBuffer(ctx.sock, cand.key, cand.extracted);
      usedExtracted = cand.extracted;
      break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!decryptedBuffer) {
    const msg = lastErr instanceof Error ? lastErr.message : String(lastErr || 'Unknown error');
    ctx.logEvent('error', 'error', `View-Once decrypt failed: ${msg}`);
    if (/withheld decryption keys|missing mediaKey/i.test(msg)) {
      await ctx.reply(
        'Failed to retrieve View-Once media: WhatsApp withheld the decryption key for this message on the linked session. If this session was paired before the Android profile update, click *Disconnect & Clear Session* and re-pair once, then ask for a fresh View-Once.'
      );
      return;
    }
    await ctx.reply(`Failed to retrieve View-Once media: ${msg}`);
    return;
  }

  store.incrementViewOnceRecovered();
  store.saveVaultItem({
    messageId: stanzaId || undefined,
    chatJid: ctx.chatJid,
    senderPhone: senderDigits,
    senderName: ctx.pushName,
    mediaType: usedExtracted.mediaType,
    mimetype: usedExtracted.mimetype,
    ptt: usedExtracted.ptt,
    caption: usedExtracted.caption,
    buffer: decryptedBuffer,
  });

  const captionLines = [
    `*View-Once Retrieved — ${ctx.config.botName}*`,
    `• Type: ${usedExtracted.mediaType.toUpperCase()}`,
    `• Sender: +${senderDigits}`,
    ...(usedExtracted.caption ? [`• Caption: ${usedExtracted.caption}`] : []),
  ].join('\n');

  const payload =
    usedExtracted.mediaType === 'image'
      ? { image: decryptedBuffer, mimetype: usedExtracted.mimetype || 'image/jpeg', caption: captionLines }
      : usedExtracted.mediaType === 'video'
        ? { video: decryptedBuffer, mimetype: usedExtracted.mimetype || 'video/mp4', caption: captionLines }
        : usedExtracted.mediaType === 'document'
          ? {
              document: decryptedBuffer,
              mimetype: usedExtracted.mimetype,
              fileName: usedExtracted.fileName || 'viewonce-file',
              caption: captionLines,
            }
          : {
              audio: decryptedBuffer,
              mimetype: usedExtracted.mimetype || 'audio/mp4',
              ptt: usedExtracted.ptt,
            };

  if (sendToOwnerDm) {
    const sent = await ctx.sendOwnerDm(payload);
    if (sent) {
      await ctx.reply('View-Once media decrypted and saved privately to Owner DM & Vault.');
    } else if (!ctx.isGroup) {
      await ctx.sendToChat(ctx.chatJid, payload, ctx.msg);
    } else {
      await ctx.reply('View-Once media decrypted and saved to your Dashboard Vault (configure Owner Number for DM forwarding).');
    }
  } else {
    await ctx.sendToChat(ctx.chatJid, payload, ctx.msg);
  }

  ctx.logEvent(
    'viewonce',
    'success',
    `Retrieved View-Once ${usedExtracted.mediaType} (${(decryptedBuffer.length / 1024).toFixed(1)} KB) via ${ctx.prefix}${ctx.commandName}`,
    senderDigits
  );
  ctx.onConfigChanged();
}

export function registerViewOnceCommands(): void {
  commandRegistry.register({
    name: 'vv',
    aliases: ['viewonce', 'retrieve', 'retrive', 'readvo', 'extractvo'],
    category: 'View-Once',
    description: 'Decrypt and reveal a replied View-Once photo, video, voice note, or file',
    usage: 'vv (reply to view-once)',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => handleViewOnceRetrieve(ctx, false),
  });

  commandRegistry.register({
    name: 'vv2',
    aliases: ['vvdm', 'savevo'],
    category: 'View-Once',
    description: 'Decrypt replied View-Once media privately to Owner DM & Vault',
    usage: 'vv2 (reply to view-once)',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => handleViewOnceRetrieve(ctx, true),
  });

  commandRegistry.register({
    name: 'antivv',
    aliases: ['antiviewonce', 'autovv', 'antivo'],
    category: 'View-Once',
    description: 'Turn On/Off automatic View-Once downloader & chat reveal (on / off / dm)',
    usage: 'antivv <on|off|dm>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const store = ctx.store || configStore;
      const mode = (ctx.args[0] || '').trim().toLowerCase();
      if (mode === 'on' || mode === 'enable' || mode === 'act' || mode === 'chat') {
        store.updateConfig({
          autoViewOnce: true,
          autoViewOnceRevealInChat: true,
        });
        ctx.onConfigChanged();
        await ctx.reply('*AntiViewOnce Successfully Enabled!* Auto-downloading View-Once media into chat & Vault.');
        return;
      }
      if (mode === 'dm' || mode === 'private') {
        store.updateConfig({
          autoViewOnce: true,
          autoViewOnceRevealInChat: false,
          autoViewOnceForward: true,
        });
        ctx.onConfigChanged();
        await ctx.reply('*AntiViewOnce Private Mode Enabled!* Auto-saving to Vault & forwarding to Owner DM.');
        return;
      }
      if (mode === 'off' || mode === 'disable' || mode === 'deact') {
        store.updateConfig({
          autoViewOnce: false,
          autoViewOnceRevealInChat: false,
        });
        ctx.onConfigChanged();
        await ctx.reply('*AntiViewOnce Successfully Deactivated.*');
        return;
      }

      const cfg = ctx.config;
      await ctx.reply(
        [
          `*AntiViewOnce Settings*`,
          `• Auto-Capture: ${cfg.autoViewOnce ? 'ON' : 'OFF'}`,
          `• Reveal in Chat: ${cfg.autoViewOnceRevealInChat ? 'ON' : 'OFF'}`,
          `• Forward to Owner DM: ${cfg.autoViewOnceForward ? 'ON' : 'OFF'}`,
          ``,
          `Usage: \`${ctx.prefix}antivv on\` | \`${ctx.prefix}antivv dm\` | \`${ctx.prefix}antivv off\``,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'vvstatus',
    category: 'View-Once',
    description: 'Check Auto View-Once retriever status and Vault count',
    usage: 'vvstatus',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const state = ctx.getRuntimeState();
      await ctx.reply(
        [
          `*View-Once Engine Status*`,
          `• Auto-Retrieve: ${state.config.autoViewOnce ? 'Enabled' : 'Disabled'}`,
          `• Reveal in Chat: ${state.config.autoViewOnceRevealInChat ? 'Enabled' : 'Disabled'}`,
          `• Forward to Owner DM: ${state.config.autoViewOnceForward ? 'Enabled' : 'Disabled'}`,
          `• Total Recovered: ${state.stats.viewOnceRecovered}`,
          `• Stored in Vault: ${state.vaultCount}`,
          `• Tip: Reply to any View-Once with \`${ctx.prefix}vv\` or \`${ctx.prefix}vv2\`.`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'autovvon',
    category: 'View-Once',
    description: 'Enable automatic background View-Once interception (Owner only)',
    usage: 'autovvon',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      (ctx.store || configStore).updateConfig({ autoViewOnce: true, autoViewOnceRevealInChat: true });
      ctx.onConfigChanged();
      await ctx.reply('Auto View-Once interception & chat reveal is now *ENABLED*.');
    },
  });

  commandRegistry.register({
    name: 'autovvoff',
    category: 'View-Once',
    description: 'Disable automatic background View-Once interception (Owner only)',
    usage: 'autovvoff',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      (ctx.store || configStore).updateConfig({ autoViewOnce: false, autoViewOnceRevealInChat: false });
      ctx.onConfigChanged();
      await ctx.reply('Auto View-Once interception is now *DISABLED*.');
    },
  });

  commandRegistry.register({
    name: 'getpp',
    category: 'View-Once',
    description: 'Fetch high-resolution WhatsApp profile picture of replied user or number',
    usage: 'getpp [number or reply]',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      if (!ctx.sock) {
        await ctx.reply('WhatsApp must be connected to fetch profile pictures.');
        return;
      }
      const quoted = getQuotedContextInfo(ctx.msg);
      const argDigits = ctx.args[0]?.replace(/\D/g, '');
      const targetJid = argDigits
        ? `${argDigits}@s.whatsapp.net`
        : quoted?.participant || ctx.chatJid;
      try {
        const url = await ctx.sock.profilePictureUrl(targetJid, 'image');
        if (!url) {
          await ctx.reply('Profile picture is hidden by privacy settings.');
          return;
        }
        await ctx.sendToChat(
          ctx.chatJid,
          { image: { url }, caption: `Profile picture for ${targetJid.split('@')[0]}` },
          ctx.msg
        );
      } catch {
        await ctx.reply('Unable to fetch profile picture (may be private or unavailable).');
      }
    },
  });

  commandRegistry.register({
    name: 'quoted',
    category: 'View-Once',
    description: 'Inspect metadata and payload keys of a replied message',
    usage: 'quoted (reply to a message)',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      const contextInfo = getQuotedContextInfo(ctx.msg);
      if (!contextInfo?.quotedMessage) {
        await ctx.reply('Reply to any message to inspect its metadata.');
        return;
      }
      const keys = Object.keys(contextInfo.quotedMessage).join(', ');
      await ctx.reply(
        [
          `*Quoted Message Inspector*`,
          `• Stanza ID: ${contextInfo.stanzaId || 'N/A'}`,
          `• Participant: ${contextInfo.participant || ctx.chatJid}`,
          `• Payload Keys: ${keys}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'delmsg',
    category: 'View-Once',
    description: 'Delete a bot-sent or admin-deletable message (reply to message)',
    usage: 'delmsg (reply to message)',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      if (!ctx.sock) {
        await ctx.reply('WhatsApp must be connected to delete messages.');
        return;
      }
      const contextInfo = getQuotedContextInfo(ctx.msg);
      if (!contextInfo?.stanzaId) {
        await ctx.reply('Reply to the message you want to delete.');
        return;
      }
      await ctx.sock.sendMessage(ctx.chatJid, {
        delete: {
          remoteJid: ctx.chatJid,
          id: contextInfo.stanzaId,
          participant: contextInfo.participant || undefined,
          fromMe: !contextInfo.participant,
        },
      });
    },
  });

  commandRegistry.register({
    name: 'react',
    category: 'View-Once',
    description: 'Send a reaction emoji to the replied message',
    usage: 'react <emoji>',
    ownerOnly: false,
    cooldownSec: 2,
    execute: async (ctx) => {
      if (!ctx.sock) {
        await ctx.reply('WhatsApp must be connected to send reactions.');
        return;
      }
      const emoji = ctx.args[0] || '✅';
      const contextInfo = getQuotedContextInfo(ctx.msg);
      const key = contextInfo?.stanzaId
        ? {
            remoteJid: ctx.chatJid,
            id: contextInfo.stanzaId,
            participant: contextInfo.participant || undefined,
          }
        : ctx.msg.key;
      await ctx.sock.sendMessage(ctx.chatJid, {
        react: { text: emoji, key },
      });
    },
  });

  commandRegistry.register({
    name: 'poll',
    category: 'View-Once',
    description: 'Create a native WhatsApp interactive poll',
    usage: 'poll Question | Option 1 | Option 2 | Option 3',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      const parts = ctx.rawArgs
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length < 3) {
        await ctx.reply(
          `Usage: \`${ctx.prefix}poll Favorite stack? | Node.js | Python | Go\``
        );
        return;
      }
      const [question, ...options] = parts;
      await ctx.sendToChat(ctx.chatJid, {
        poll: {
          name: question,
          values: options.slice(0, 12),
          selectableCount: 1,
        },
      });
    },
  });

  commandRegistry.register({
    name: 'vcard',
    category: 'View-Once',
    description: 'Generate and send a WhatsApp contact card',
    usage: 'vcard <number> <name>',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const phone = (ctx.args[0] || '').replace(/\D/g, '');
      const name = ctx.args.slice(1).join(' ').trim();
      if (phone.length < 7 || !name) {
        await ctx.reply(`Usage: \`${ctx.prefix}vcard 233501234567 Marisel Dev\``);
        return;
      }
      const vcard = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${name}`,
        `TEL;type=CELL;type=VOICE;waid=${phone}:+${phone}`,
        'END:VCARD',
      ].join('\n');
      await ctx.sendToChat(ctx.chatJid, {
        contacts: { displayName: name, contacts: [{ vcard }] },
      });
    },
  });
}

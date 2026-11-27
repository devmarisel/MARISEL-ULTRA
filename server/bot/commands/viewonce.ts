import {
  downloadContentFromMessage,
  downloadMediaMessage,
  extractMessageContent,
  normalizeMessageContent,
  type MediaType,
  type proto,
  type WAMessage,
  type WASocket,
} from '@whiskeysockets/baileys';
import fs from 'fs';
import pino from 'pino';
import { configStore } from '../../config/store.ts';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

const silentLogger = pino({ level: 'silent' });

export interface ExtractedViewOnceMedia {
  mediaType: 'image' | 'video' | 'audio' | 'document';
  mimetype: string;
  caption: string;
  ptt: boolean;
  fileName?: string;
  innerMessage: proto.IMessage;
  mediaNode:
    | proto.Message.IImageMessage
    | proto.Message.IVideoMessage
    | proto.Message.IAudioMessage
    | proto.Message.IDocumentMessage;
}

function unwrapMessageRecursive(
  raw: proto.IMessage | null | undefined
): { message: proto.IMessage; isViewOnceWrapper: boolean } | null {
  let current = raw;
  let isViewOnceWrapper = false;

  for (let depth = 0; depth < 6 && current; depth += 1) {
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
    break;
  }

  if (!current) return null;
  const normalized =
    extractMessageContent(current) || normalizeMessageContent(current) || current;
  return { message: normalized, isViewOnceWrapper };
}

export function extractViewOnceMedia(
  rawMessage: proto.IMessage | null | undefined,
  allowUnflaggedMedia = false
): ExtractedViewOnceMedia | null {
  const unwrappedResult = unwrapMessageRecursive(rawMessage);
  if (!unwrappedResult) return null;

  const { message: unwrapped, isViewOnceWrapper } = unwrappedResult;

  if (
    unwrapped.imageMessage &&
    (allowUnflaggedMedia || isViewOnceWrapper || unwrapped.imageMessage.viewOnce)
  ) {
    return {
      mediaType: 'image',
      mimetype: unwrapped.imageMessage.mimetype || 'image/jpeg',
      caption: unwrapped.imageMessage.caption || '',
      ptt: false,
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
      mimetype: unwrapped.videoMessage.mimetype || 'video/mp4',
      caption: unwrapped.videoMessage.caption || '',
      ptt: false,
      innerMessage: { videoMessage: unwrapped.videoMessage },
      mediaNode: unwrapped.videoMessage,
    };
  }

  if (
    unwrapped.audioMessage &&
    (allowUnflaggedMedia || isViewOnceWrapper || unwrapped.audioMessage.viewOnce)
  ) {
    return {
      mediaType: 'audio',
      mimetype: unwrapped.audioMessage.mimetype || 'audio/ogg; codecs=opus',
      caption: '',
      ptt: Boolean(unwrapped.audioMessage.ptt),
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
      mimetype: unwrapped.documentMessage.mimetype || 'application/octet-stream',
      caption: unwrapped.documentMessage.caption || '',
      ptt: false,
      fileName: unwrapped.documentMessage.fileName || 'viewonce-file',
      innerMessage: { documentMessage: unwrapped.documentMessage },
      mediaNode: unwrapped.documentMessage,
    };
  }

  return null;
}

async function streamToBuffer(stream: AsyncIterable<Uint8Array | Buffer>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function decryptViewOnceBuffer(
  sock: WASocket,
  key: proto.IMessageKey,
  extracted: ExtractedViewOnceMedia
): Promise<Buffer> {
  const rawMediaKey = extracted.mediaNode.mediaKey;
  if (!rawMediaKey || (rawMediaKey as Uint8Array).length === 0) {
    throw new Error(
      'View-once payload missing mediaKey; WhatsApp withheld decryption keys.'
    );
  }

  try {
    const stream = await downloadContentFromMessage(
      extracted.mediaNode,
      extracted.mediaType as MediaType
    );
    const combined = await streamToBuffer(stream);
    if (combined.length > 0) {
      return combined;
    }
  } catch {
    // Fallback to Baileys downloadMediaMessage with CDN reupload request below
  }

  const syntheticMsg: WAMessage = {
    key,
    message: extracted.innerMessage,
  };
  const buffer = await downloadMediaMessage(
    syntheticMsg,
    'buffer',
    {},
    {
      reuploadRequest: sock.updateMediaMessage,
      logger: silentLogger,
    }
  );
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Downloaded view-once media buffer was empty.');
  }
  return buffer;
}

function getQuotedContextInfo(msg: WAMessage): proto.IContextInfo | undefined {
  let m = msg.message;
  for (let depth = 0; depth < 6 && m; depth += 1) {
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
    break;
  }
  if (!m) return undefined;
  return (
    m.extendedTextMessage?.contextInfo ||
    m.imageMessage?.contextInfo ||
    m.videoMessage?.contextInfo ||
    m.audioMessage?.contextInfo ||
    m.documentMessage?.contextInfo ||
    m.stickerMessage?.contextInfo ||
    undefined
  );
}

async function handleViewOnceRetrieve(
  ctx: CommandContext,
  sendToOwnerDm: boolean
): Promise<void> {
  // Dashboard shortcut: summarize recent Vault items when no WhatsApp reply exists
  if (ctx.chatJid === 'dashboard@local') {
    const items = configStore.getVaultItems();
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

  if (!ctx.sock) {
    await ctx.reply('WhatsApp must be connected to retrieve View-Once media.');
    return;
  }

  const contextInfo = getQuotedContextInfo(ctx.msg);
  const stanzaId = contextInfo?.stanzaId || '';
  const quoted = contextInfo?.quotedMessage;

  if (!quoted && !stanzaId) {
    await ctx.reply(
      `Reply to a View-Once photo, video, voice note, or file with \`${ctx.prefix}${ctx.commandName}\` to retrieve it.`
    );
    return;
  }

  const senderDigits =
    (contextInfo?.participant || ctx.senderPhone).split('@')[0].replace(/\D/g, '') ||
    ctx.senderPhone;

  // 1. Check if this View-Once message was already decrypted into the Vault on arrival
  if (stanzaId) {
    const vaulted = configStore.getVaultFileByMessageId(stanzaId);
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
          ? { image: buffer, caption: captionLines }
          : vaulted.item.mediaType === 'video'
            ? { video: buffer, caption: captionLines }
            : vaulted.item.mediaType === 'document'
              ? {
                  document: buffer,
                  mimetype: vaulted.item.mimetype,
                  fileName: vaulted.item.filename,
                  caption: captionLines,
                }
              : { audio: buffer, mimetype: vaulted.item.mimetype, ptt: false };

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
        if (vaulted.item.mediaType === 'audio') {
          await ctx.reply(captionLines);
        }
      }
      return;
    }
  }

  // 2. Prefer full cached original WAMessage (intact media keys) or fallback to quoted payload.
  // Allow unflagged media on explicit .vv replies because newer WhatsApp builds strip viewOnce wrappers in quotes.
  const cachedOriginal = stanzaId ? ctx.lookupCachedMessage?.(stanzaId) : undefined;
  const extractedFromCached = cachedOriginal
    ? extractViewOnceMedia(cachedOriginal.message, true)
    : null;
  const extractedFromQuoted = quoted ? extractViewOnceMedia(quoted, true) : null;
  const extracted = extractedFromCached || extractedFromQuoted;

  if (!extracted) {
    await ctx.reply(
      'No photo, video, voice note, or document found in the replied message.'
    );
    return;
  }

  const key: proto.IMessageKey = cachedOriginal?.key || {
    remoteJid: ctx.chatJid,
    id: stanzaId || undefined,
    participant: contextInfo?.participant || undefined,
    fromMe: false,
  };

  try {
    let buffer: Buffer;
    try {
      buffer = await decryptViewOnceBuffer(ctx.sock, key, extracted);
    } catch (firstErr) {
      if (extractedFromCached && extractedFromQuoted && extracted === extractedFromCached) {
        buffer = await decryptViewOnceBuffer(
          ctx.sock,
          {
            remoteJid: ctx.chatJid,
            id: stanzaId || undefined,
            participant: contextInfo?.participant || undefined,
          },
          extractedFromQuoted
        );
      } else {
        throw firstErr;
      }
    }

    configStore.incrementViewOnceRecovered();
    configStore.saveVaultItem({
      messageId: stanzaId || undefined,
      chatJid: ctx.chatJid,
      senderPhone: senderDigits,
      senderName: ctx.pushName,
      mediaType: extracted.mediaType,
      mimetype: extracted.mimetype,
      caption: extracted.caption,
      buffer,
    });

    const captionLines = [
      `*View-Once Retrieved — ${ctx.config.botName}*`,
      `• Type: ${extracted.mediaType.toUpperCase()}`,
      `• Sender: +${senderDigits}`,
      ...(extracted.caption ? [`• Caption: ${extracted.caption}`] : []),
    ].join('\n');

    const payload =
      extracted.mediaType === 'image'
        ? { image: buffer, caption: captionLines }
        : extracted.mediaType === 'video'
          ? { video: buffer, caption: captionLines }
          : extracted.mediaType === 'document'
            ? {
                document: buffer,
                mimetype: extracted.mimetype,
                fileName: extracted.fileName || 'viewonce-file',
                caption: captionLines,
              }
            : { audio: buffer, mimetype: extracted.mimetype, ptt: extracted.ptt };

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
      if (extracted.mediaType === 'audio') {
        await ctx.reply(captionLines);
      }
    }

    ctx.logEvent(
      'viewonce',
      'success',
      `Retrieved View-Once ${extracted.mediaType} (${(buffer.length / 1024).toFixed(1)} KB) via ${ctx.prefix}${ctx.commandName}`,
      senderDigits
    );
    ctx.onConfigChanged();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    ctx.logEvent('error', 'error', `View-Once decrypt failed: ${msg}`);
    await ctx.reply(`Failed to retrieve View-Once media: ${msg}`);
  }
}

export function registerViewOnceCommands(): void {
  const publicRetrieveNames = [
    { name: 'vv', desc: 'Retrieve and reveal a replied View-Once photo, video, or audio' },
    { name: 'viewonce', desc: 'Decrypt a replied View-Once media message into this chat' },
    { name: 'retrieve', desc: 'Recover and resend a View-Once message cleanly' },
    { name: 'readvo', desc: 'Unwrap and display a replied View-Once media file' },
    { name: 'extractvo', desc: 'Extract decrypted View-Once media to the chat' },
  ];

  for (const item of publicRetrieveNames) {
    commandRegistry.register({
      name: item.name,
      category: 'View-Once',
      description: item.desc,
      usage: `${item.name} (reply to view-once)`,
      ownerOnly: false,
      cooldownSec: 2,
      execute: async (ctx) => handleViewOnceRetrieve(ctx, false),
    });
  }

  const privateRetrieveNames = [
    { name: 'vv2', desc: 'Decrypt replied View-Once media privately to Owner DM & Vault' },
    { name: 'vvdm', desc: 'Forward decrypted View-Once media privately to Owner DM' },
    { name: 'savevo', desc: 'Save replied View-Once media to Owner DM and Dashboard Vault' },
  ];

  for (const item of privateRetrieveNames) {
    commandRegistry.register({
      name: item.name,
      category: 'View-Once',
      description: item.desc,
      usage: `${item.name} (reply to view-once)`,
      ownerOnly: true,
      cooldownSec: 2,
      execute: async (ctx) => handleViewOnceRetrieve(ctx, true),
    });
  }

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
      configStore.updateConfig({ autoViewOnce: true });
      ctx.onConfigChanged();
      await ctx.reply('Auto View-Once interception is now *ENABLED*.');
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
      configStore.updateConfig({ autoViewOnce: false });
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
    description: 'Inspect metadata and raw text of a replied message',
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

  commandRegistry.register({
    name: 'sendmsg',
    category: 'View-Once',
    description: 'Send a direct WhatsApp message to any phone number (Owner only)',
    usage: 'sendmsg <number> <message>',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      const phone = (ctx.args[0] || '').replace(/\D/g, '');
      const text = ctx.args.slice(1).join(' ').trim();
      if (phone.length < 7 || !text) {
        await ctx.reply(`Usage: \`${ctx.prefix}sendmsg 233501234567 Hello from MARISEL-X ULTRA\``);
        return;
      }
      await ctx.sendToChat(`${phone}@s.whatsapp.net`, { text });
      await ctx.reply(`Message delivered to +${phone}.`);
    },
  });
}

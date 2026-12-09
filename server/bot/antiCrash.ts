import { proto, type WAMessage } from '@whiskeysockets/baileys';

/**
 * Anti-Crash & Anti-Bug (Trava Zap / Virtex) Shield
 * Protects WhatsApp clients, mobile devices, and the bot runtime from
 * malformed, malicious payloads, zero-width bombs, vCard bombs, and mention floods.
 */

// Invisible, zero-width, and directional override control characters used in trava zap
const INVISIBLE_REGEX = /[\u200B-\u200D\uFEFF\u200E\u200F\u202A-\u202E\u2060-\u206F\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

// Stacked combining diacritical marks (Zalgo text)
const COMBINING_DIACRITICS_REGEX = /[\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]/g;

export interface CrashInspectionResult {
  isCrash: boolean;
  reason?: string;
  type?:
    | 'zero_width_flood'
    | 'oversized_text'
    | 'zalgo_bomb'
    | 'vcard_bomb'
    | 'mention_bomb'
    | 'location_exploit'
    | 'nested_context_bomb'
    | 'repetitive_buffer';
  severity: 'high' | 'critical';
}

function unwrapRawMessage(raw: proto.IMessage | null | undefined): proto.IMessage | null | undefined {
  let cur = raw;
  for (let i = 0; i < 6 && cur; i++) {
    if (cur.ephemeralMessage?.message) {
      cur = cur.ephemeralMessage.message;
      continue;
    }
    if (cur.viewOnceMessage?.message) {
      cur = cur.viewOnceMessage.message;
      continue;
    }
    if (cur.viewOnceMessageV2?.message) {
      cur = cur.viewOnceMessageV2.message;
      continue;
    }
    if (cur.viewOnceMessageV2Extension?.message) {
      cur = cur.viewOnceMessageV2Extension.message;
      continue;
    }
    if (cur.documentWithCaptionMessage?.message) {
      cur = cur.documentWithCaptionMessage.message;
      continue;
    }
    if (cur.editedMessage?.message) {
      cur = cur.editedMessage.message;
      continue;
    }
    break;
  }
  return cur;
}

export function inspectTextPayload(text: string | null | undefined): CrashInspectionResult | null {
  if (!text || typeof text !== 'string') return null;

  const len = text.length;
  if (len > 32_000) {
    return {
      isCrash: true,
      reason: `Text payload length exceeds safe threshold (${len.toLocaleString()} characters)`,
      type: 'oversized_text',
      severity: 'critical',
    };
  }

  // Count invisible / zero-width characters
  const invisibleMatches = text.match(INVISIBLE_REGEX);
  const invisibleCount = invisibleMatches ? invisibleMatches.length : 0;
  if (invisibleCount > 120 || (len > 80 && invisibleCount / len > 0.15)) {
    return {
      isCrash: true,
      reason: `High density of zero-width and invisible control characters (${invisibleCount} detected)`,
      type: 'zero_width_flood',
      severity: 'critical',
    };
  }

  // Count stacked combining diacritics (Zalgo text)
  const combiningMatches = text.match(COMBINING_DIACRITICS_REGEX);
  const combiningCount = combiningMatches ? combiningMatches.length : 0;
  if (combiningCount > 150 || (len > 50 && combiningCount / len > 0.35)) {
    return {
      isCrash: true,
      reason: `Stacked combining diacritics bomb detected (${combiningCount} zalgo marks)`,
      type: 'zalgo_bomb',
      severity: 'critical',
    };
  }

  // Check for abnormal repetitive character runs (> 3500 repeating symbols)
  if (len > 3500 && /(.)\1{3499,}/.test(text)) {
    return {
      isCrash: true,
      reason: 'Massive repetitive character buffer overflow pattern',
      type: 'repetitive_buffer',
      severity: 'high',
    };
  }

  return null;
}

export function inspectMessageForCrashPayload(msg: WAMessage): CrashInspectionResult {
  if (!msg.message) {
    return { isCrash: false, severity: 'high' };
  }

  const content = unwrapRawMessage(msg.message) || msg.message;

  // 1. Direct text fields inspection
  const candidates = [
    content.conversation,
    content.extendedTextMessage?.text,
    content.imageMessage?.caption,
    content.videoMessage?.caption,
    content.documentMessage?.caption,
    content.buttonsResponseMessage?.selectedDisplayText,
    content.listResponseMessage?.title,
    content.templateButtonReplyMessage?.selectedDisplayText,
  ];

  for (const text of candidates) {
    const textResult = inspectTextPayload(text);
    if (textResult) return textResult;
  }

  // 2. Mention Spam / Trava Menção inspection
  const context = content.extendedTextMessage?.contextInfo || content.imageMessage?.contextInfo || content.videoMessage?.contextInfo;
  if (context?.mentionedJid && Array.isArray(context.mentionedJid)) {
    if (context.mentionedJid.length > 35) {
      return {
        isCrash: true,
        reason: `Excessive mentioned JIDs bomb (${context.mentionedJid.length} recipients)`,
        type: 'mention_bomb',
        severity: 'critical',
      };
    }
  }

  // 3. VCard / Contact Bomb (Trava Contato) inspection
  if (content.contactMessage?.vcard) {
    const vcard = content.contactMessage.vcard;
    if (vcard.length > 4000) {
      return {
        isCrash: true,
        reason: `Oversized malicious contact vCard (${vcard.length} bytes)`,
        type: 'vcard_bomb',
        severity: 'critical',
      };
    }
    const vcardCheck = inspectTextPayload(vcard);
    if (vcardCheck) return vcardCheck;
  }

  if (content.contactsArrayMessage?.contacts && Array.isArray(content.contactsArrayMessage.contacts)) {
    if (content.contactsArrayMessage.contacts.length > 20) {
      return {
        isCrash: true,
        reason: `Excessive contacts array burst (${content.contactsArrayMessage.contacts.length} cards)`,
        type: 'vcard_bomb',
        severity: 'critical',
      };
    }
    for (const c of content.contactsArrayMessage.contacts) {
      if (c.vcard && c.vcard.length > 4000) {
        return {
          isCrash: true,
          reason: `Oversized vCard entry in contacts array (${c.vcard.length} bytes)`,
          type: 'vcard_bomb',
          severity: 'critical',
        };
      }
    }
  }

  // 4. Coordinates & Location Exploit inspection
  const loc = content.locationMessage || content.liveLocationMessage;
  if (loc) {
    const lat = Number(loc.degreesLatitude);
    const lon = Number(loc.degreesLongitude);
    if (Number.isNaN(lat) || Number.isNaN(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return {
        isCrash: true,
        reason: 'Malformed or out-of-range geographical coordinates exploit',
        type: 'location_exploit',
        severity: 'high',
      };
    }
    const commentOrCaption =
      ('comment' in loc && typeof (loc as any).comment === 'string' ? (loc as any).comment : '') ||
      ('caption' in loc && typeof (loc as any).caption === 'string' ? (loc as any).caption : '');
    if (commentOrCaption && commentOrCaption.length > 4000) {
      return {
        isCrash: true,
        reason: 'Oversized location comment payload',
        type: 'location_exploit',
        severity: 'high',
      };
    }
  }

  // 5. Deep Quoted Context Inspection
  if (context?.quotedMessage) {
    try {
      const serialized = JSON.stringify(context.quotedMessage);
      if (serialized.length > 30_000) {
        return {
          isCrash: true,
          reason: `Oversized nested quoted message context (${serialized.length} bytes)`,
          type: 'nested_context_bomb',
          severity: 'critical',
        };
      }
    } catch {
      return {
        isCrash: true,
        reason: 'Circular or malformed quoted message reference',
        type: 'nested_context_bomb',
        severity: 'critical',
      };
    }
  }

  return { isCrash: false, severity: 'high' };
}

export function sanitizeTextForLog(text?: string | null, maxLen = 80): string {
  if (!text) return '';
  const cleaned = text
    .replace(INVISIBLE_REGEX, '')
    .replace(COMBINING_DIACRITICS_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen)}...`;
}

import { Boom } from '@hapi/boom';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  generateWAMessageFromContent,
  makeCacheableSignalKeyStore,
  proto,
  type AnyMessageContent,
  type CacheStore,
  type WAMessage,
  type WASocket,
} from '@whiskeysockets/baileys';
import crypto from 'crypto';
import fs from 'fs';
import NodeCache from 'node-cache';
import os from 'os';
import path from 'path';
import pino from 'pino';
import QRCode from 'qrcode';
import { geminiService } from '../ai/gemini.ts';
import { userManager } from '../auth/userManager.ts';
import {
  DEFAULT_TENANT_ID,
  flushAllConfigWrites,
  getConfigStore,
  hydrateAllConfigStoresFromDb,
  sanitizeTenantId,
  type ConfigStore,
} from '../config/store.ts';
import {
  clearPersistentAuthState,
  flushAllAuthWrites,
  hasRegisteredSessionCached,
  hydrateAuthCacheFromDb,
  usePersistentAuthState,
} from './authStore.ts';
import type {
  ActivityLogEntry,
  BotConnectionStatus,
  BotRuntimeState,
  CommandMediaAttachment,
  LogCategory,
  LogLevel,
  ViewOnceVaultItem,
} from '../types.ts';
import { antiSpamGuard } from './antiSpam.ts';
import {
  commandRegistry,
  type CommandContext,
  type InteractiveButtonPayload,
} from './commandRegistry.ts';
import { registerAiCommands } from './commands/ai.ts';
import { registerConverterCommands } from './commands/converters.ts';
import { registerDeveloperCommands } from './commands/developer.ts';
import { registerGeneralCommands } from './commands/general.ts';
import { registerGroupCommands } from './commands/groups.ts';
import { registerMathFinanceCommands } from './commands/mathFinance.ts';
import { registerMusicCommands } from './commands/music.ts';
import { registerOwnerCommands } from './commands/owner.ts';
import {
  decryptViewOnceBuffer,
  extractViewOnceMedia,
  registerViewOnceCommands,
  toRawViewOnceKeyRecord,
  validateViewOnceMediaKeys,
} from './commands/viewonce.ts';
import { registerWebAndFunCommands } from './commands/webAndFun.ts';
import { registerExtraordinaryCommands } from './commands/extraordinary.ts';
import { registerCyberSecurityCommands } from './commands/cyberSecurity.ts';
import { registerUltraPackA } from './commands/ultraPackA.ts';
import { registerUltraPackB } from './commands/ultraPackB.ts';
import { registerUltraPackC } from './commands/ultraPackC.ts';
import { registerUltraPackD } from './commands/ultraPackD.ts';
import { registerUltraPackE } from './commands/ultraPackE.ts';
import { registerUltraPackF } from './commands/ultraPackF.ts';
import { registerUltraPackG } from './commands/ultraPackG.ts';
import { inspectMessageForCrashPayload } from './antiCrash.ts';
import { enrichTextWithContextualEmojis } from './emojiFormatter.ts';

const LEGACY_AUTH_DIR = path.resolve(process.cwd(), 'auth_info_baileys');
const AUTH_SESSIONS_ROOT = path.resolve(process.cwd(), 'auth_sessions');
const MAX_LOGS = 150;
const MAX_CACHED_MESSAGES = 800;
const silentLogger = pino({ level: 'silent' });

function toBaileysCacheStore(cache: NodeCache): CacheStore {
  return {
    get: <T>(key: string) => cache.get<T>(key),
    set: <T>(key: string, value: T) => cache.set(key, value),
    del: (key: string) => cache.del(key),
    flushAll: () => cache.flushAll(),
    close: () => cache.close(),
  };
}

let cachedBaileysVersion: [number, number, number] | undefined;
let cachedBaileysVersionAt = 0;

async function getCachedBaileysVersion(): Promise<[number, number, number] | undefined> {
  if (cachedBaileysVersion && Date.now() - cachedBaileysVersionAt < 6 * 60 * 60 * 1000) {
    return cachedBaileysVersion;
  }
  try {
    const latest = await Promise.race([
      fetchLatestBaileysVersion(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Version lookup timeout')), 3500)),
    ]);
    cachedBaileysVersion = latest.version;
    cachedBaileysVersionAt = Date.now();
    return cachedBaileysVersion;
  } catch {
    return cachedBaileysVersion;
  }
}

registerGeneralCommands();
registerViewOnceCommands();
registerMusicCommands();
registerGroupCommands();
registerOwnerCommands();
registerAiCommands();
registerDeveloperCommands();
registerConverterCommands();
registerMathFinanceCommands();
registerWebAndFunCommands();
registerExtraordinaryCommands();
registerCyberSecurityCommands();
registerUltraPackA();
registerUltraPackB();
registerUltraPackC();
registerUltraPackD();
registerUltraPackE();
registerUltraPackF();
registerUltraPackG();

function extractDigitsFromJid(jid: string | undefined | null): string {
  if (!jid) return '';
  const userPart = jid.split('@')[0] || '';
  const baseNumber = userPart.split(':')[0] || '';
  return baseNumber.replace(/\D/g, '');
}

function unwrapEnvelope(
  raw: proto.IMessage | null | undefined
): proto.IMessage | null | undefined {
  let current = raw;
  for (let depth = 0; depth < 6 && current; depth += 1) {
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
    if (current.groupMentionedMessage?.message) {
      current = current.groupMentionedMessage.message;
      continue;
    }
    if (current.lottieStickerMessage?.message) {
      current = current.lottieStickerMessage.message;
      continue;
    }
    if (current.statusMentionMessage?.message) {
      current = current.statusMentionMessage.message;
      continue;
    }
    if (current.viewOnceMessage?.message) {
      current = current.viewOnceMessage.message;
      continue;
    }
    if (current.viewOnceMessageV2?.message) {
      current = current.viewOnceMessageV2.message;
      continue;
    }
    if (current.viewOnceMessageV2Extension?.message) {
      current = current.viewOnceMessageV2Extension.message;
      continue;
    }
    break;
  }
  return current;
}

function extractMessageText(msg: WAMessage): string {
  const content = unwrapEnvelope(msg.message);
  if (!content) return '';
  if (content.conversation) return content.conversation;
  if (content.extendedTextMessage?.text) return content.extendedTextMessage.text;
  if (content.imageMessage?.caption) return content.imageMessage.caption;
  if (content.videoMessage?.caption) return content.videoMessage.caption;
  if (content.documentMessage?.caption) return content.documentMessage.caption;
  if (content.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson) {
    try {
      const parsed = JSON.parse(
        content.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson
      ) as { id?: string; display_text?: string };
      if (parsed?.id) return parsed.id;
      if (parsed?.display_text) return parsed.display_text;
    } catch {
      // Ignore malformed JSON
    }
  }
  if (content.interactiveResponseMessage?.body?.text) {
    return content.interactiveResponseMessage.body.text;
  }
  if (content.buttonsResponseMessage?.selectedButtonId) {
    return content.buttonsResponseMessage.selectedButtonId;
  }
  if (content.buttonsResponseMessage?.selectedDisplayText) {
    return content.buttonsResponseMessage.selectedDisplayText;
  }
  if (content.templateButtonReplyMessage?.selectedId) {
    return content.templateButtonReplyMessage.selectedId;
  }
  if (content.templateButtonReplyMessage?.selectedDisplayText) {
    return content.templateButtonReplyMessage.selectedDisplayText;
  }
  if (content.listResponseMessage?.singleSelectReply?.selectedRowId) {
    return content.listResponseMessage.singleSelectReply.selectedRowId;
  }
  if (content.listResponseMessage?.title) {
    return content.listResponseMessage.title;
  }
  return '';
}

export interface WaChatSummary {
  jid: string;
  name: string;
  phone: string;
  isGroup: boolean;
  unreadCount: number;
  lastMessageText: string;
  lastMessageTimestamp: number;
  lastMessageFromMe: boolean;
  presence?: 'composing' | 'recording' | 'available' | 'unavailable';
  participantCount?: number;
}

export interface WaChatMessage {
  id: string;
  chatJid: string;
  fromMe: boolean;
  senderJid: string;
  senderPhone: string;
  senderName: string;
  timestamp: number;
  text: string;
  messageType:
    | 'text'
    | 'image'
    | 'video'
    | 'audio'
    | 'ptt'
    | 'document'
    | 'sticker'
    | 'location'
    | 'contact'
    | 'system';
  mimetype?: string;
  fileName?: string;
  caption?: string;
  hasMedia: boolean;
  quoted?: {
    id?: string;
    senderName?: string;
    text?: string;
  };
  reactions: Array<{ emoji: string; senderJid: string; fromMe: boolean }>;
  status?: 'pending' | 'sent' | 'delivered' | 'read';
  isViewOnce?: boolean;
  deleted?: boolean;
}

export type WaSocketEvent =
  | { type: 'chats'; payload: WaChatSummary[] }
  | { type: 'message'; payload: { chat: WaChatSummary; message: WaChatMessage } }
  | {
      type: 'message-update';
      payload: {
        chatJid: string;
        messageId: string;
        patch: Partial<WaChatMessage>;
      };
    }
  | {
      type: 'presence';
      payload: {
        chatJid: string;
        presence: 'composing' | 'recording' | 'available' | 'unavailable';
      };
    };

function normalizeTimestampMs(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (raw && typeof raw === 'object' && 'toNumber' in raw && typeof (raw as any).toNumber === 'function') {
    const n = (raw as any).toNumber();
    return n > 1e12 ? n : n * 1000;
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw)) {
    const n = Number(raw);
    return n > 1e12 ? n : n * 1000;
  }
  return Date.now();
}

function summarizeMessageForPreview(msg: WaChatMessage): string {
  if (msg.deleted) return 'This message was deleted';
  if (msg.text) return msg.text;
  switch (msg.messageType) {
    case 'image':
      return '📷 Photo';
    case 'video':
      return '🎬 Video';
    case 'ptt':
      return '🎤 Voice message';
    case 'audio':
      return '🎵 Audio';
    case 'document':
      return `📄 ${msg.fileName || 'Document'}`;
    case 'sticker':
      return '💟 Sticker';
    case 'location':
      return '📍 Location';
    case 'contact':
      return '👤 Contact card';
    default:
      return 'Message';
  }
}

export class WhatsAppBotManager {
  public readonly userId: string;
  public readonly store: ConfigStore;
  private readonly authDir: string;

  private sock: WASocket | null = null;
  private status: BotConnectionStatus = 'disconnected';
  private connectedAt: string | null = null;
  private readonly serverStartedAt = new Date().toISOString();
  private pairingCode: string | null = null;
  private pairingPhoneNumber: string | null = null;
  private pairingRequestedAt: string | null = null;
  private qrCode: string | null = null;
  private qrCodeDataUrl: string | null = null;
  private botJid: string | null = null;
  private botPhone: string | null = null;
  private botPushName: string | null = null;
  private lastError: string | null = null;
  private lastDisconnectReason: string | null = null;
  private reconnectAttempt = 0;
  private lastLatencyMs: number | null = null;
  private manualDisconnect = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private isConnecting = false;
  private credsSaveChain: Promise<void> = Promise.resolve();

  private logs: ActivityLogEntry[] = [];
  private sentMessageIds = new Set<string>();
  private withheldViewOnceIds = new Set<string>();
  private placeholderRetries = new Map<
    string,
    {
      key: proto.IMessageKey;
      chatJid: string;
      senderPhone: string;
      isEphemeral: boolean;
      attempts: number;
      maxAttempts: number;
      timer?: ReturnType<typeof setTimeout>;
    }
  >();
  private rawMessagesCache = new Map<string, WAMessage>();
  private msgRetryCounterCache = new NodeCache({ stdTTL: 60 * 60, useClones: false });
  private mediaCache = new NodeCache({ stdTTL: 60 * 30, useClones: false });
  private userDevicesCache = new NodeCache({ stdTTL: 60 * 60, useClones: false });
  private recentMessagesCache = new Map<
    string,
    {
      chatJid: string;
      senderPhone: string;
      pushName: string;
      text: string;
      mediaType: string;
    }
  >();
  private stateListeners = new Set<(state: BotRuntimeState) => void>();
  private logListeners = new Set<(entry: ActivityLogEntry) => void>();
  private vaultListeners = new Set<(items: ViewOnceVaultItem[]) => void>();
  private waListeners = new Set<(event: WaSocketEvent) => void>();
  private waContacts = new Map<string, string>();
  private waChats = new Map<string, WaChatSummary>();
  private waMessages = new Map<string, WaChatMessage[]>();
  private waAvatars = new Map<string, { url: string | null; fetchedAt: number }>();
  private waMediaDecryptedCache = new Map<
    string,
    { buffer: Buffer; mimetype: string; fileName?: string }
  >();
  private lastSentTimestampByJid = new Map<string, number>();
  private batteryLevel: number | null = null;
  private phonePlugged: boolean | null = null;
  private devicePlatform: string | null = null;
  private pendingButtonShortcuts = new Map<string, Map<string, string>>();
  private shuttingDown = false;
  private autoReactConfig: { enabled: boolean; emojis: string[]; keyword: string } = {
    enabled: false,
    emojis: ['🔥', '⚡', '❤️', '😂', '🚀'],
    keyword: '',
  };
  private autoApproveInterval: NodeJS.Timeout | null = null;
  private stateEmitTimer: ReturnType<typeof setTimeout> | null = null;
  private waChatsEmitTimer: ReturnType<typeof setTimeout> | null = null;

  private stopAutoApproveWatcher() {
    if (this.autoApproveInterval) {
      clearInterval(this.autoApproveInterval);
      this.autoApproveInterval = null;
    }
  }

  private startAutoApproveWatcher() {
    this.stopAutoApproveWatcher();
    this.autoApproveInterval = setInterval(async () => {
      const cfg = this.store.getConfig();
      if (!cfg.autoApproveMembers || this.status !== 'connected' || !this.sock) return;
      const sock = this.sock;
      try {
        const groups = await sock.groupFetchAllParticipating();
        for (const groupJid of Object.keys(groups)) {
          try {
            const reqs = await sock.groupRequestParticipantsList(groupJid);
            if (reqs && reqs.length > 0) {
              const jids = reqs.map((p: any) => p.jid).filter(Boolean);
              if (jids.length > 0) {
                await sock.groupRequestParticipantsUpdate(groupJid, jids, 'approve');
                this.addLog('autoapprove', 'success', `Auto-approved ${jids.length} new member(s) in group ${groupJid}`);
              }
            }
          } catch {
            // Not admin
          }
        }
      } catch {
        // Ignore fetch error
      }
    }, 45000);
  }

  private migrateLegacyAdminSession(): void {
    if (this.userId !== DEFAULT_TENANT_ID) return;
    const legacyCreds = path.join(LEGACY_AUTH_DIR, 'creds.json');
    const tenantCreds = path.join(this.authDir, 'creds.json');
    if (fs.existsSync(legacyCreds) && !fs.existsSync(tenantCreds)) {
      try {
        fs.mkdirSync(this.authDir, { recursive: true });
        for (const entry of fs.readdirSync(LEGACY_AUTH_DIR)) {
          const src = path.join(LEGACY_AUTH_DIR, entry);
          const dst = path.join(this.authDir, entry);
          if (fs.statSync(src).isFile()) {
            fs.copyFileSync(src, dst);
          }
        }
      } catch {
        // Ignore non-fatal migration errors
      }
    }
  }

  constructor(userId: string = DEFAULT_TENANT_ID) {
    this.userId = sanitizeTenantId(userId);
    this.store = getConfigStore(this.userId);
    this.authDir = path.join(AUTH_SESSIONS_ROOT, this.userId);
    this.migrateLegacyAdminSession();
    this.addLog(
      'system',
      'info',
      `${this.store.getConfig().botName} session engine ready for account ${this.userId} (${commandRegistry.count()} commands)`
    );
  }

  onStateChange(listener: (state: BotRuntimeState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onLog(listener: (entry: ActivityLogEntry) => void): () => void {
    this.logListeners.add(listener);
    return () => this.logListeners.delete(listener);
  }

  onVaultChange(listener: (items: ViewOnceVaultItem[]) => void): () => void {
    this.vaultListeners.add(listener);
    return () => this.vaultListeners.delete(listener);
  }

  onWaEvent(listener: (event: WaSocketEvent) => void): () => void {
    this.waListeners.add(listener);
    return () => this.waListeners.delete(listener);
  }

  private emitWaEvent(event: WaSocketEvent): void {
    for (const listener of this.waListeners) {
      try {
        listener(event);
      } catch {
        // Ignore socket listener errors
      }
    }
  }

  private scheduleWaChatsEmit(delayMs = 200): void {
    if (this.waChatsEmitTimer) return;
    this.waChatsEmitTimer = setTimeout(() => {
      this.waChatsEmitTimer = null;
      this.emitWaEvent({ type: 'chats', payload: this.getWaChats() });
    }, delayMs);
  }

  getAutoReactConfig() {
    return { ...this.autoReactConfig };
  }

  setAutoReactConfig(patch: { enabled?: boolean; emojis?: string[]; keyword?: string }) {
    if (typeof patch.enabled === 'boolean') {
      this.autoReactConfig.enabled = patch.enabled;
    }
    if (Array.isArray(patch.emojis) && patch.emojis.length > 0) {
      this.autoReactConfig.emojis = patch.emojis.slice(0, 12);
    }
    if (typeof patch.keyword === 'string') {
      this.autoReactConfig.keyword = patch.keyword.trim();
    }
    return this.getAutoReactConfig();
  }

  getRecentMessagesForUi(limit = 30) {
    const entries = Array.from(this.recentMessagesCache.entries()).reverse();
    return entries.slice(0, Math.min(80, Math.max(1, limit))).map(([id, info]) => ({
      id,
      ...info,
    }));
  }

  async sendReaction(params: {
    messageId?: string;
    chatJid?: string;
    emoji: string;
  }): Promise<{ ok: boolean; chatJid: string; emoji: string }> {
    if (!this.sock || this.status !== 'connected') {
      throw new Error('WhatsApp bot is not connected.');
    }
    const emoji = (params.emoji || '🔥').trim();
    let targetMsg: WAMessage | undefined;
    if (params.messageId) {
      targetMsg = this.rawMessagesCache.get(params.messageId);
    }
    if (!targetMsg && params.chatJid) {
      const all = Array.from(this.rawMessagesCache.values()).reverse();
      targetMsg = all.find((m) => m.key?.remoteJid === params.chatJid);
    }
    if (!targetMsg?.key?.remoteJid) {
      throw new Error('Target message not found in live session cache yet. Send or receive a message first.');
    }
    await this.sock.sendMessage(targetMsg.key.remoteJid, {
      react: {
        text: emoji,
        key: targetMsg.key,
      },
    });
    this.store.incrementMessageSent();
    this.addLog(
      'command',
      'success',
      `Sent WhatsApp reaction ${emoji} to ${targetMsg.key.remoteJid}`
    );
    return { ok: true, chatJid: targetMsg.key.remoteJid, emoji };
  }

  emitVault(): void {
    const items = this.store.getVaultItems();
    for (const listener of this.vaultListeners) {
      try {
        listener(items);
      } catch {
        // Ignore socket listener errors
      }
    }
  }

  emitState(): void {
    if (this.stateEmitTimer) {
      clearTimeout(this.stateEmitTimer);
      this.stateEmitTimer = null;
    }
    const snapshot = this.getState();
    for (const listener of this.stateListeners) {
      try {
        listener(snapshot);
      } catch {
        // Ignore socket listener errors
      }
    }
  }

  scheduleStateEmit(delayMs = 150): void {
    if (this.stateEmitTimer) return;
    this.stateEmitTimer = setTimeout(() => {
      this.stateEmitTimer = null;
      this.emitState();
    }, delayMs);
  }

  addLog(
    category: LogCategory,
    level: LogLevel,
    message: string,
    actor?: string
  ): void {
    const entry: ActivityLogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      category,
      level,
      message,
      actor,
    };
    this.logs.unshift(entry);
    if (this.logs.length > MAX_LOGS) {
      this.logs.length = MAX_LOGS;
    }
    for (const listener of this.logListeners) {
      try {
        listener(entry);
      } catch {
        // Ignore socket listener errors
      }
    }
  }

  getLogs(): ActivityLogEntry[] {
    return [...this.logs];
  }

  clearLogs(): void {
    this.logs = [];
    this.addLog('system', 'info', 'Activity log cleared from dashboard');
  }

  hasRegisteredSession(): boolean {
    return hasRegisteredSessionCached(this.userId, this.authDir);
  }

  private async clearAuthDirectory(): Promise<void> {
    try {
      await clearPersistentAuthState(this.userId, this.authDir);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.addLog('error', 'error', `Failed to clear session store: ${msg}`);
    }
  }

  getState(): BotRuntimeState {
    return {
      status: this.status,
      hasSession: this.hasRegisteredSession(),
      connectedAt: this.connectedAt,
      serverStartedAt: this.serverStartedAt,
      pairingCode: this.pairingCode,
      pairingPhoneNumber: this.pairingPhoneNumber,
      pairingRequestedAt: this.pairingRequestedAt,
      qrCode: this.qrCode,
      qrCodeDataUrl: this.qrCodeDataUrl,
      botJid: this.botJid,
      botPhone: this.botPhone,
      botPushName: this.botPushName,
      lastError: this.lastError,
      lastDisconnectReason: this.lastDisconnectReason,
      reconnectAttempt: this.reconnectAttempt,
      lastLatencyMs: this.lastLatencyMs,
      knownChatsCount: this.store.getKnownChats().length,
      pairedSelfChatsCount: getAllPairedSelfChatTargets().length,
      activeAiContextsCount: geminiService.getActiveContextCount(),
      totalCommandsCount: commandRegistry.count(),
      vaultCount: this.store.getVaultItems().length,
      geminiConfigured: geminiService.isConfigured(),
      batteryLevel: this.batteryLevel,
      phonePlugged: this.phonePlugged,
      devicePlatform: this.devicePlatform,
      config: this.store.getConfig(),
      stats: this.store.getStats(),
    };
  }

  isConnected(): boolean {
    return this.status === 'connected';
  }

  getSelfChatJid(): string | null {
    const selfDigits =
      this.botPhone ||
      extractDigitsFromJid(this.sock?.user?.id) ||
      extractDigitsFromJid(this.botJid) ||
      this.store.getConfig().ownerNumber;
    return selfDigits ? `${selfDigits}@s.whatsapp.net` : null;
  }

  async sendSelfChatAnnouncement(formattedText: string): Promise<boolean> {
    if (!this.sock || this.status !== 'connected') {
      return false;
    }
    const selfJid = this.getSelfChatJid();
    if (!selfJid) return false;
    await this.sendSafeMessage(this.sock, selfJid, { text: formattedText });
    return true;
  }

  async sendSelfTestPing(): Promise<{
    ok: boolean;
    selfJid: string;
    latencyMs: number;
    batteryLevel: number | null;
    phonePlugged: boolean | null;
  }> {
    if (!this.sock || this.status !== 'connected') {
      throw new Error('WhatsApp must be connected to send a self-chat diagnostic ping.');
    }
    const selfJid = this.getSelfChatJid();
    if (!selfJid) {
      throw new Error('Paired Message-Yourself JID is not ready yet.');
    }
    const started = Date.now();
    const batterySummary =
      this.batteryLevel !== null
        ? `${this.batteryLevel}% (${this.phonePlugged ? 'Charging' : 'Battery'})`
        : 'Pending phone sync';
    const text = [
      `📡 *${this.store.getConfig().botName} Self-Diagnostic Ping*`,
      `• Connection: Active Multi-Device`,
      `• Battery Telemetry: ${batterySummary}`,
      `• Platform: ${this.devicePlatform || os.platform()}`,
      `• Commands Ready: ${commandRegistry.count()}`,
      `• Timestamp: ${new Date().toISOString()}`,
    ].join('\n');
    await this.sendSafeMessage(this.sock, selfJid, { text });
    const latencyMs = Math.max(1, Date.now() - started);
    this.lastLatencyMs = latencyMs;
    this.addLog(
      'system',
      'success',
      `Self-chat diagnostic ping delivered to ${selfJid} (${latencyMs}ms)`
    );
    this.emitState();
    return {
      ok: true,
      selfJid,
      latencyMs,
      batteryLevel: this.batteryLevel,
      phonePlugged: this.phonePlugged,
    };
  }

  private applyBatteryNode(json: any): void {
    try {
      const attrs =
        json?.content?.[0]?.attrs ||
        (Array.isArray(json?.content)
          ? json.content.find((c: any) => c?.tag === 'battery')?.attrs
          : undefined) ||
        json?.attrs;
      if (!attrs) return;
      const rawVal = attrs.value ?? attrs.battery;
      if (rawVal === undefined || rawVal === null) return;
      const val = Number(rawVal);
      if (Number.isFinite(val) && val >= 0 && val <= 100) {
        this.batteryLevel = Math.round(val);
        if (attrs.plugged !== undefined || attrs.live !== undefined) {
          this.phonePlugged =
            attrs.plugged === 'true' ||
            attrs.plugged === true ||
            attrs.live === 'true' ||
            attrs.live === true;
        }
        this.emitState();
      }
    } catch {
      // Ignore malformed battery stanza
    }
  }

  async initializeOnBoot(): Promise<void> {
    if (this.hasRegisteredSession()) {
      this.addLog(
        'connection',
        'info',
        'Existing Multi-Device session detected — restoring WhatsApp connection'
      );
      await this.connect().catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.addLog('error', 'error', `Auto-restore failed: ${msg}`);
      });
    } else {
      this.addLog(
        'connection',
        'info',
        'No active WhatsApp session found. Use Phone Pairing on the dashboard to link a device.'
      );
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private async teardownSocket(endError?: Error): Promise<void> {
    this.isConnecting = false;
    this.stopAutoApproveWatcher();
    if (this.sock) {
      const current = this.sock;
      this.sock = null;
      try {
        current.ev.removeAllListeners('connection.update');
        current.ev.removeAllListeners('creds.update');
        current.ev.removeAllListeners('messages.upsert');
        current.ev.removeAllListeners('messaging-history.set');
        current.ev.removeAllListeners('messages.update');
        current.ev.removeAllListeners('chats.upsert');
        current.ev.removeAllListeners('chats.update');
        current.ev.removeAllListeners('contacts.upsert');
        current.ev.removeAllListeners('contacts.update');
        current.ev.removeAllListeners('presence.update');
        current.ev.removeAllListeners('group-participants.update');
        await current.end(endError);
      } catch {
        // Ignore teardown error
      }
    }
  }

  async prepareShutdown(): Promise<void> {
    this.shuttingDown = true;
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    await this.credsSaveChain.catch(() => {});
    await this.teardownSocket(undefined);
  }

  async connect(options?: { forPairing?: boolean }): Promise<WASocket> {
    this.clearReconnectTimer();
    this.manualDisconnect = false;

    if (this.sock && this.status === 'connected') {
      return this.sock;
    }

    if (this.isConnecting && this.sock && !options?.forPairing) {
      return this.sock;
    }

    this.isConnecting = true;
    this.lastError = null;
    this.status = options?.forPairing ? 'pairing_required' : 'connecting';
    this.emitState();

    try {
      if (!fs.existsSync(this.authDir)) {
        fs.mkdirSync(this.authDir, { recursive: true });
      }

      await this.credsSaveChain.catch(() => {});
      const { state, saveCreds } = await usePersistentAuthState(this.userId, this.authDir);

      const version = await getCachedBaileysVersion();

      await this.teardownSocket(undefined);
      this.isConnecting = true;

      const sock = makeWASocket({
        ...(version ? { version } : {}),
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, silentLogger),
        },
        logger: silentLogger,
        // Keep identical browser identity across pairing and all update reconnects so WhatsApp never invalidates the session
        browser: Browsers.ubuntu('Chrome'),
        markOnlineOnConnect: true,
        syncFullHistory: false,
        generateHighQualityLinkPreview: false,
        connectTimeoutMs: 30_000,
        keepAliveIntervalMs: 25_000,
        retryRequestDelayMs: 250,
        maxMsgRetryCount: 5,
        enableAutoSessionRecreation: true,
        enableRecentMessageCache: true,
        msgRetryCounterCache: toBaileysCacheStore(this.msgRetryCounterCache),
        mediaCache: toBaileysCacheStore(this.mediaCache),
        userDevicesCache: toBaileysCacheStore(this.userDevicesCache),
        getMessage: async (key) => {
          if (!key.id) return undefined;
          return this.rawMessagesCache.get(key.id)?.message || undefined;
        },
      });

      this.sock = sock;

      sock.ev.on('creds.update', () => {
        this.credsSaveChain = this.credsSaveChain
          .then(() => saveCreds())
          .catch(() => {});
      });

      sock.ev.on('connection.update', async (update) => {
        if (this.sock !== sock) return;

        const { connection, lastDisconnect, qr } = update;

        if (qr && !sock.authState.creds.registered) {
          this.qrCode = qr;
          try {
            this.qrCodeDataUrl = await QRCode.toDataURL(qr, { margin: 2, scale: 6 });
          } catch {
            this.qrCodeDataUrl = null;
          }
          this.status = 'pairing_required';
          this.emitState();
        }

        if (connection === 'connecting') {
          if (!this.pairingCode && !this.qrCode) {
            this.status = options?.forPairing ? 'pairing_required' : 'connecting';
          }
          this.emitState();
        }

        if (connection === 'open') {
          this.isConnecting = false;
          this.status = 'connected';
          this.connectedAt = new Date().toISOString();
          this.pairingCode = null;
          this.pairingPhoneNumber = null;
          this.pairingRequestedAt = null;
          this.qrCode = null;
          this.qrCodeDataUrl = null;
          this.lastError = null;
          this.lastDisconnectReason = null;
          this.reconnectAttempt = 0;

          const me = sock.user;
          this.botJid = me?.id || null;
          this.botPhone = extractDigitsFromJid(me?.id) || null;
          this.devicePlatform =
            (sock.authState?.creds as { platform?: string } | undefined)?.platform ||
            os.platform();
          const cfg = this.store.getConfig();
          this.botPushName = me?.name || cfg.botName;
          if (this.botPhone && (!cfg.ownerNumber || this.userId !== DEFAULT_TENANT_ID)) {
            if (!cfg.ownerNumber) {
              this.store.updateConfig({ ownerNumber: this.botPhone });
            }
          }

          this.addLog(
            'connection',
            'success',
            `Connected to WhatsApp Multi-Device (${this.botPhone ? `+${this.botPhone}` : 'Active Session'})`
          );
          this.startAutoApproveWatcher();
          this.syncParticipatingGroupsForWeb(sock);
          this.emitState();
          this.scheduleWaChatsEmit(100);
        }

        if (connection === 'close') {
          this.isConnecting = false;
          const boomError = lastDisconnect?.error as Boom | undefined;
          const statusCode = boomError?.output?.statusCode;
          const reasonMessage =
            boomError?.message || 'WhatsApp connection closed';

          if (this.sock === sock) {
            this.sock = null;
          }

          if (this.manualDisconnect || this.shuttingDown) {
            this.status = 'disconnected';
            this.connectedAt = null;
            this.lastDisconnectReason = this.shuttingDown
              ? 'Server updating — session preserved'
              : 'Disconnected by user';
            this.emitState();
            return;
          }

          const isLoggedOut =
            statusCode === DisconnectReason.loggedOut || statusCode === 401;
          const isRestartRequired =
            statusCode === DisconnectReason.restartRequired || statusCode === 515;
          const isConnectionReplaced =
            statusCode === DisconnectReason.connectionReplaced || statusCode === 440;

          if (isLoggedOut) {
            await this.clearAuthDirectory();
            this.status = 'disconnected';
            this.connectedAt = null;
            this.botJid = null;
            this.botPhone = null;
            this.botPushName = null;
            this.pairingCode = null;
            this.pairingPhoneNumber = null;
            this.lastDisconnectReason =
              'Session logged out from primary WhatsApp device';
            this.lastError = this.lastDisconnectReason;
            this.addLog(
              'connection',
              'warn',
              'WhatsApp session logged out. Session credentials cleared; please re-pair.'
            );
            this.emitState();
            return;
          }

          const config = this.store.getConfig();
          const canReconnect =
            isRestartRequired ||
            (config.autoReconnect && this.hasRegisteredSession());

          if (canReconnect) {
            this.reconnectAttempt += 1;
            const delayMs = isRestartRequired
              ? 1000
              : isConnectionReplaced
                ? 14_000 + crypto.randomInt(0, 4000)
                : Math.min(30_000, 1500 * Math.pow(2, this.reconnectAttempt - 1));
            this.status = 'reconnecting';
            this.connectedAt = null;
            this.lastDisconnectReason = `${reasonMessage}${statusCode ? ` (code ${statusCode})` : ''}`;
            this.addLog(
              'connection',
              'warn',
              `${isRestartRequired ? 'Completing Multi-Device handshake restart' : isConnectionReplaced ? 'Socket replaced during update; backing off before resuming' : `Connection interrupted (${this.lastDisconnectReason})`}. Reconnecting in ${Math.round(delayMs / 1000)}s...`
            );
            this.emitState();

            this.clearReconnectTimer();
            this.reconnectTimer = setTimeout(() => {
              this.connect().catch((err) => {
                const msg = err instanceof Error ? err.message : String(err);
                this.lastError = msg;
                this.addLog('error', 'error', `Reconnect error: ${msg}`);
                this.emitState();
              });
            }, delayMs);
          } else {
            this.status = 'disconnected';
            this.connectedAt = null;
            this.lastDisconnectReason = reasonMessage;
            this.lastError = this.pairingPhoneNumber
              ? 'Pairing window closed before link completed. Request a fresh pairing code.'
              : reasonMessage;
            this.pairingCode = null;
            this.addLog('connection', 'warn', `Disconnected: ${this.lastError}`);
            this.emitState();
          }
        }
      });

      sock.ev.on('messages.upsert', (event) => {
        const config = this.store.getConfig();
        if (event.type !== 'notify') {
          for (const msg of event.messages) {
            if (config.antiBugShield) {
              const crashCheck = inspectMessageForCrashPayload(msg);
              if (crashCheck.isCrash) {
                this.store.incrementCrashPayloadsBlocked();
                const senderJid = msg.key.participant || msg.key.remoteJid || 'unknown';
                const senderPhone = extractDigitsFromJid(senderJid) || 'unknown';
                this.addLog(
                  'security',
                  'warn',
                  `[Anti-Bug Shield] Intercepted sync crash payload (${crashCheck.reason}) from +${senderPhone}`,
                  senderPhone
                );
                continue;
              }
            }
            this.cacheSyncedMessage(msg);
            this.recordWaMessage(msg, { emit: true });
          }
          return;
        }
        for (const msg of event.messages) {
          if (config.antiBugShield) {
            const crashCheck = inspectMessageForCrashPayload(msg);
            if (crashCheck.isCrash) {
              this.store.incrementCrashPayloadsBlocked();
              const senderJid = msg.key.participant || msg.key.remoteJid || 'unknown';
              const senderPhone = extractDigitsFromJid(senderJid) || 'unknown';
              const chatJid = msg.key.remoteJid || '';
              const isGroup = chatJid.endsWith('@g.us');

              this.addLog(
                'security',
                'warn',
                `[Anti-Bug Shield] Defended WhatsApp from crash payload (${crashCheck.reason}) from +${senderPhone}`,
                senderPhone
              );

              if (isGroup && chatJid && msg.key.id) {
                sock.sendMessage(chatJid, { delete: msg.key }).catch(() => {});
              }

              if (config.autoBlockBugSenders && !msg.key.fromMe) {
                const ownerDigits = config.ownerNumber.replace(/\D/g, '');
                if (senderPhone && (!ownerDigits || !senderPhone.includes(ownerDigits))) {
                  sock.updateBlockStatus(senderJid, 'block').catch(() => {});
                  this.addLog(
                    'security',
                    'warn',
                    `[Anti-Bug Shield] Auto-blocked malicious sender +${senderPhone}`,
                    senderPhone
                  );
                }
              }

              this.emitState();
              continue;
            }
          }

          this.recordWaMessage(msg, { emit: true });
          void this.handleIncomingMessage(sock, msg).catch((err) => {
            const errMsg = err instanceof Error ? err.message : String(err);
            this.addLog('error', 'error', `Message handler error: ${errMsg}`);
          });
        }
      });

      sock.ev.on('CB:action,im:battery' as any, (json: any) => {
        this.applyBatteryNode(json);
      });
      sock.ev.on('CB:ib,,battery' as any, (json: any) => {
        this.applyBatteryNode(json);
      });
      const ws = (sock as unknown as { ws?: { on?: (ev: string, fn: (n: any) => void) => void } }).ws;
      ws?.on?.('CB:action,im:battery', (json: any) => {
        this.applyBatteryNode(json);
      });
      ws?.on?.('CB:ib,,battery', (json: any) => {
        this.applyBatteryNode(json);
      });

      sock.ev.on('group-participants.update', async (update) => {
        if (!this.store.getConfig().autoApproveMembers || this.sock !== sock) return;
        if (update.action === 'add') {
          try {
            const reqs = await sock.groupRequestParticipantsList(update.id);
            if (reqs && reqs.length > 0) {
              const jids = reqs.map((p: any) => p.jid).filter(Boolean);
              if (jids.length > 0) {
                await sock.groupRequestParticipantsUpdate(groupJidOrUpdate(update.id), jids, 'approve');
                this.addLog('autoapprove', 'success', `Auto-approved ${jids.length} member(s) in group ${update.id}`);
              }
            }
          } catch {
            // Not admin
          }
        }
      });

      sock.ev.on('messaging-history.set', ({ chats, contacts, messages }) => {
        if (Array.isArray(contacts)) {
          for (const c of contacts) {
            this.upsertWaContact(c.id, c.name || c.notify || c.verifiedName);
          }
        }
        if (Array.isArray(chats)) {
          for (const ch of chats) {
            if (!ch.id || ch.id === 'status@broadcast' || ch.id.endsWith('@newsletter')) continue;
            this.ensureWaChat(ch.id, ch.name || undefined, Number(ch.unreadCount || 0));
          }
        }
        if (Array.isArray(messages)) {
          for (const msg of messages) {
            this.cacheSyncedMessage(msg);
            this.recordWaMessage(msg, { emit: false });
          }
        }
        this.scheduleWaChatsEmit(150);
      });

      sock.ev.on('contacts.upsert', (contacts) => {
        for (const c of contacts) {
          this.upsertWaContact(c.id, c.name || c.notify || c.verifiedName);
        }
        this.scheduleWaChatsEmit(250);
      });

      sock.ev.on('contacts.update', (updates) => {
        for (const c of updates) {
          if (c.id) {
            this.upsertWaContact(c.id, c.name || c.notify || c.verifiedName);
          }
        }
        this.scheduleWaChatsEmit(250);
      });

      sock.ev.on('chats.upsert', (chats) => {
        for (const ch of chats) {
          if (!ch.id || ch.id === 'status@broadcast' || ch.id.endsWith('@newsletter')) continue;
          this.ensureWaChat(ch.id, ch.name || undefined, typeof ch.unreadCount === 'number' ? ch.unreadCount : undefined);
        }
        this.scheduleWaChatsEmit(200);
      });

      sock.ev.on('chats.update', (updates) => {
        for (const ch of updates) {
          if (!ch.id || ch.id === 'status@broadcast' || ch.id.endsWith('@newsletter')) continue;
          const existing = this.waChats.get(ch.id);
          if (existing) {
            if (ch.name) existing.name = ch.name;
            if (typeof ch.unreadCount === 'number') existing.unreadCount = ch.unreadCount;
          }
        }
        this.scheduleWaChatsEmit(200);
      });

      sock.ev.on('presence.update', ({ id, presences }) => {
        if (!id || id === 'status@broadcast') return;
        const values = Object.values(presences || {});
        const latest = values[0]?.lastKnownPresence;
        const mapped: WaChatSummary['presence'] =
          latest === 'composing'
            ? 'composing'
            : latest === 'recording'
              ? 'recording'
              : latest === 'available'
                ? 'available'
                : 'unavailable';
        const chat = this.waChats.get(id);
        if (chat) {
          chat.presence = mapped;
        }
        this.emitWaEvent({ type: 'presence', payload: { chatJid: id, presence: mapped } });
      });

      sock.ev.on('messages.update', async (updates) => {
        for (const item of updates) {
          if (item.key?.remoteJid && item.key?.id && typeof item.update?.status === 'number') {
            const mappedStatus: WaChatMessage['status'] =
              item.update.status >= 4
                ? 'read'
                : item.update.status === 3
                  ? 'delivered'
                  : 'sent';
            this.patchWaMessage(item.key.remoteJid, item.key.id, { status: mappedStatus });
          }

          if (item.update?.message && item.key) {
            const fakeMsg = {
              key: item.key,
              message: item.update.message,
            } as WAMessage;
            this.cacheSyncedMessage(fakeMsg);
            this.recordWaMessage(fakeMsg, { emit: true });

            const msgId = item.key.id;
            if (
              msgId &&
              (this.placeholderRetries.has(msgId) || this.withheldViewOnceIds.has(msgId))
            ) {
              const chatJid = item.key.remoteJid || '';
              const senderPhone =
                extractDigitsFromJid(item.key.participant || chatJid) || 'unknown';
              const viewOncePayload = this.persistViewOnceKeys(fakeMsg, senderPhone);
              if (viewOncePayload) {
                const validation = validateViewOnceMediaKeys(viewOncePayload.mediaNode);
                if (validation.valid) {
                  this.cancelPlaceholderRetry(msgId);
                  const config = this.store.getConfig();
                  if (config.autoViewOnce) {
                    try {
                      const buffer = await decryptViewOnceBuffer(sock, item.key, viewOncePayload);
                      this.store.incrementViewOnceRecovered();
                      this.store.saveVaultItem({
                        messageId: msgId,
                        chatJid,
                        senderPhone,
                        senderName: senderPhone,
                        mediaType: viewOncePayload.mediaType,
                        mimetype: viewOncePayload.mimetype,
                        ptt: viewOncePayload.ptt,
                        caption: viewOncePayload.caption,
                        buffer,
                      });
                      this.emitVault();
                      this.emitState();
                      this.addLog(
                        'viewonce',
                        'success',
                        `Successfully decrypted retransmitted placeholder View-Once ${viewOncePayload.mediaType} (${viewOncePayload.isEphemeral ? 'ephemeral ' : ''}from +${senderPhone})`
                      );
                    } catch (decErr) {
                      this.addLog(
                        'viewonce',
                        'warn',
                        `Failed to decrypt resolved placeholder View-Once: ${decErr}`
                      );
                    }
                  }
                }
              }
            }
          }
        }
      });

      return sock;
    } catch (err) {
      this.isConnecting = false;
      const msg = err instanceof Error ? err.message : String(err);
      this.status = 'disconnected';
      this.lastError = msg;
      this.addLog('error', 'error', `Connection initialization failed: ${msg}`);
      this.emitState();
      throw err;
    }
  }

  async requestPairingCode(phoneNumber: string): Promise<string> {
    const cleanNumber = phoneNumber.replace(/\D/g, '');
    if (cleanNumber.length < 7 || cleanNumber.length > 15) {
      throw new Error(
        'Enter a valid international phone number (7 to 15 digits, including country code without +).'
      );
    }

    this.manualDisconnect = false;
    this.clearReconnectTimer();

    // Start from a fresh auth state for reliable pairing
    await this.teardownSocket(undefined);
    await this.clearAuthDirectory();
    this.pairingCode = null;
    this.pairingPhoneNumber = cleanNumber;
    this.pairingRequestedAt = new Date().toISOString();
    this.qrCode = null;
    this.qrCodeDataUrl = null;
    this.lastError = null;

    this.addLog(
      'connection',
      'info',
      `Requesting WhatsApp Multi-Device pairing code for +${cleanNumber}`
    );

    const sock = await this.connect({ forPairing: true });

    try {
      // Wait for Baileys WebSocket & Noise handshake to open cleanly
      await Promise.race([
        sock.waitForSocketOpen(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Timed out opening WhatsApp WebSocket')), 12_000)
        ),
      ]);

      // Wait until initial Noise/registration handshake yields QR or settles (~1.2s)
      const handshakeStart = Date.now();
      while (!this.qrCode && Date.now() - handshakeStart < 3_000) {
        if (this.sock !== sock) {
          throw new Error('Pairing superseded by another request.');
        }
        await new Promise((resolve) => setTimeout(resolve, 150));
      }

      const rawCode = await sock.requestPairingCode(cleanNumber);
      const formattedCode = rawCode.match(/.{1,4}/g)?.join('-') || rawCode;

      this.pairingCode = formattedCode;
      this.status = 'pairing_required';
      this.addLog(
        'connection',
        'success',
        `Pairing code generated for +${cleanNumber}: ${formattedCode}`
      );
      this.emitState();
      return formattedCode;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to request pairing code.';
      this.lastError = msg;
      this.pairingCode = null;
      this.pairingPhoneNumber = null;
      this.status = 'disconnected';
      await this.teardownSocket(undefined);
      await this.clearAuthDirectory();
      this.addLog('error', 'error', `Pairing request failed: ${msg}`);
      this.emitState();
      throw new Error(msg);
    }
  }

  async requestQrCode(): Promise<string> {
    this.manualDisconnect = false;
    this.clearReconnectTimer();
    await this.teardownSocket(undefined);
    await this.clearAuthDirectory();
    this.pairingCode = null;
    this.pairingPhoneNumber = null;
    this.pairingRequestedAt = null;
    this.qrCode = null;
    this.qrCodeDataUrl = null;
    this.lastError = null;

    this.addLog('connection', 'info', 'Generating WhatsApp QR code for camera scan...');
    await this.connect({ forPairing: true });

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        clearInterval(check);
        if (this.qrCodeDataUrl) {
          resolve(this.qrCodeDataUrl);
        } else {
          reject(new Error('QR Code generation timed out after 15s. Please use Phone Pairing code instead.'));
        }
      }, 15000);

      const check = setInterval(() => {
        if (this.qrCodeDataUrl) {
          clearTimeout(timeout);
          clearInterval(check);
          resolve(this.qrCodeDataUrl);
        }
      }, 250);
    });
  }

  async disconnect(clearSession = false): Promise<void> {
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    this.isConnecting = false;

    const currentSock = this.sock;
    if (clearSession && currentSock && this.hasRegisteredSession()) {
      try {
        await currentSock.logout('Disconnected from MARISEL-X ULTRA dashboard');
      } catch {
        // Fallback to direct teardown if already offline
      }
    }

    await this.teardownSocket(undefined);

    if (clearSession) {
      await this.clearAuthDirectory();
      this.botJid = null;
      this.botPhone = null;
      this.botPushName = null;
    }

    this.status = 'disconnected';
    this.connectedAt = null;
    this.pairingCode = null;
    this.pairingPhoneNumber = null;
    this.pairingRequestedAt = null;
    this.qrCode = null;
    this.qrCodeDataUrl = null;
    this.reconnectAttempt = 0;
    this.lastDisconnectReason = clearSession
      ? 'Logged out and session cleared'
      : 'Paused from dashboard';

    this.addLog(
      'connection',
      'info',
      clearSession
        ? 'WhatsApp disconnected and session credentials cleared'
        : 'WhatsApp connection paused from dashboard'
    );
    this.emitState();
  }

  private async sendSafeMessage(
    sock: WASocket,
    jid: string,
    content: AnyMessageContent,
    quoted?: WAMessage
  ): Promise<void> {
    const config = this.store.getConfig();

    if (config.antiBanProtection && jid && !jid.endsWith('@newsletter') && jid !== 'status@broadcast') {
      const lastSent = this.lastSentTimestampByJid.get(jid) || 0;
      const now = Date.now();
      const pacing = config.safePacingDelayMs || 750;
      const elapsed = now - lastSent;

      if (elapsed < pacing) {
        const waitMs = pacing - elapsed + Math.floor(Math.random() * 180);
        this.store.incrementAntiBanDelaysApplied();
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }

      if (config.humanizedDelays) {
        try {
          const isAudio = 'audio' in content;
          const presenceType = isAudio ? 'recording' : 'composing';
          await sock.sendPresenceUpdate(presenceType, jid);
          const presenceWait = isAudio
            ? 500 + Math.floor(Math.random() * 400)
            : 350 + Math.floor(Math.random() * 350);
          await new Promise((resolve) => setTimeout(resolve, presenceWait));
          await sock.sendPresenceUpdate('paused', jid).catch(() => {});
        } catch {
          // Ignore presence update error
        }
      }
    }

    let preparedContent: AnyMessageContent = content;
    if (typeof content === 'object' && content !== null) {
      const cloned = { ...(content as Record<string, unknown>) };
      if (typeof cloned.text === 'string') {
        cloned.text = enrichTextWithContextualEmojis(cloned.text);
      }
      if (typeof cloned.caption === 'string') {
        cloned.caption = enrichTextWithContextualEmojis(cloned.caption);
      }
      preparedContent = cloned as AnyMessageContent;
    }

    const sent = await sock.sendMessage(
      jid,
      preparedContent,
      quoted ? { quoted } : undefined
    );
    this.lastSentTimestampByJid.set(jid, Date.now());

    if (sent?.key?.id) {
      this.sentMessageIds.add(sent.key.id);
      if (this.sentMessageIds.size > 500) {
        const first = this.sentMessageIds.values().next().value;
        if (first) this.sentMessageIds.delete(first);
      }
      this.cacheRawMessage(sent);
      this.recordWaMessage(sent, { emit: true });
    }
    this.store.incrementMessageSent();
    this.scheduleStateEmit();
  }

  private async sendInteractiveButtons(
    sock: WASocket,
    jid: string,
    payload: InteractiveButtonPayload,
    quoted?: WAMessage
  ): Promise<void> {
    const config = this.store.getConfig();
    const safeButtons = payload.buttons.slice(0, 8);
    const shortcutMap = new Map<string, string>();
    safeButtons.forEach((btn, idx) => {
      shortcutMap.set(String(idx + 1), btn.id);
    });
    this.pendingButtonShortcuts.set(jid, shortcutMap);
    if (this.pendingButtonShortcuts.size > 200) {
      const oldest = this.pendingButtonShortcuts.keys().next().value;
      if (oldest) this.pendingButtonShortcuts.delete(oldest);
    }

    const enrichedBody = enrichTextWithContextualEmojis(payload.body);
    const footerText = payload.footer || `⚡ ${config.botName} · Tap a button or reply 1-${safeButtons.length}`;

    try {
      const nativeButtons = safeButtons.slice(0, 5).map((btn) => ({
        name: 'quick_reply',
        buttonParamsJson: JSON.stringify({
          display_text: btn.text,
          id: btn.id,
        }),
      }));

      const waMsg = generateWAMessageFromContent(
        jid,
        {
          viewOnceMessage: {
            message: {
              messageContextInfo: {
                deviceListMetadata: {},
                deviceListMetadataVersion: 2,
              },
              interactiveMessage: proto.Message.InteractiveMessage.create({
                header: proto.Message.InteractiveMessage.Header.create({
                  title: payload.title || `✨ ${config.botName}`,
                  subtitle: '',
                  hasMediaAttachment: false,
                }),
                body: proto.Message.InteractiveMessage.Body.create({
                  text: enrichedBody,
                }),
                footer: proto.Message.InteractiveMessage.Footer.create({
                  text: footerText,
                }),
                nativeFlowMessage:
                  proto.Message.InteractiveMessage.NativeFlowMessage.create({
                    buttons: nativeButtons,
                  }),
              }),
            },
          },
        },
        {
          userJid: sock.user?.id || jid,
          quoted,
        }
      );

      if (waMsg?.message && waMsg.key?.id) {
        await sock.relayMessage(jid, waMsg.message, {
          messageId: waMsg.key.id,
        });
        this.lastSentTimestampByJid.set(jid, Date.now());
        this.sentMessageIds.add(waMsg.key.id);
        this.store.incrementMessageSent();
        this.scheduleStateEmit();
        return;
      }
    } catch {
      // Fall back cleanly to universal numbered quick-reply action card
    }

    const numberedActions = safeButtons
      .map((btn, idx) => `┃ [${idx + 1}️⃣] *${btn.text}*  →  \`${btn.id}\``)
      .join('\n');

    const fallbackText = [
      enrichedBody,
      ``,
      `┏━━『 🎛️ *QUICK ACTION BUTTONS* 』`,
      numberedActions,
      `┗━━━━━━━━━━━━━━━━━━━━━━━`,
      `_${footerText}_`,
    ].join('\n');

    await this.sendSafeMessage(sock, jid, { text: fallbackText }, quoted);
  }

  async sendOwnerDm(content: AnyMessageContent): Promise<boolean> {
    if (!this.sock || this.status !== 'connected') {
      return false;
    }
    const configuredOwner = this.store.getConfig().ownerNumber;
    const selfDigits = this.botPhone || extractDigitsFromJid(this.sock.user?.id);
    const ownerDigits = configuredOwner || selfDigits;
    if (!ownerDigits) return false;
    try {
      await this.sendSafeMessage(
        this.sock,
        `${ownerDigits}@s.whatsapp.net`,
        content
      );
      return true;
    } catch (err) {
      if (selfDigits && ownerDigits !== selfDigits) {
        try {
          await this.sendSafeMessage(
            this.sock,
            `${selfDigits}@s.whatsapp.net`,
            content
          );
          return true;
        } catch {
          // Fall through to log below
        }
      }
      const msg = err instanceof Error ? err.message : String(err);
      this.addLog('error', 'warn', `Owner DM delivery failed: ${msg}`);
      return false;
    }
  }

  async broadcastMessage(
    text: string
  ): Promise<{ total: number; sent: number; failed: number }> {
    if (!this.sock || this.status !== 'connected') {
      throw new Error('WhatsApp must be connected to send a broadcast.');
    }
    const cleanText = text.trim();
    if (!cleanText) {
      throw new Error('Broadcast message cannot be empty.');
    }

    const selfJid = this.getSelfChatJid();
    if (!selfJid) {
      throw new Error('Paired phone Message-Yourself chat is not available yet.');
    }

    const config = this.store.getConfig();
    const formatted = `📣 *${config.botName} Announcement*\n\n${cleanText}`;

    try {
      await this.sendSafeMessage(this.sock, selfJid, { text: formatted });
      return { total: 1, sent: 1, failed: 0 };
    } catch {
      return { total: 1, sent: 0, failed: 1 };
    }
  }

  async executeDashboardCommand(rawInput: string): Promise<{
    commandName: string;
    outputs: string[];
    durationMs: number;
    media?: CommandMediaAttachment;
  }> {
    if (userManager.isUserTrialExpired(this.userId)) {
      throw new Error(
        'Your 10-day free trial has ended. Contact the administrator to upgrade to Pro or extend your trial.'
      );
    }
    const config = this.store.getConfig();
    let trimmed = rawInput.trim();
    if (!trimmed) {
      throw new Error('Enter a command to execute (e.g. .ping or calc 24*7).');
    }
    if (trimmed.startsWith(config.prefix)) {
      trimmed = trimmed.slice(config.prefix.length).trim();
    } else if (/^[.!#/]/.test(trimmed)) {
      trimmed = trimmed.slice(1).trim();
    }
    const parts = trimmed.split(/\s+/);
    const cmdName = (parts[0] || '').toLowerCase();
    const args = parts.slice(1);
    const rawArgs = trimmed.slice(cmdName.length).trim();

    const command = commandRegistry.get(cmdName);
    if (!command) {
      throw new Error(
        `Unknown command "${cmdName}". Search commands in the registry or run ${config.prefix}help.`
      );
    }

    const socketOnlyCategories = new Set(['Group']);
    const socketOnlyNames = new Set([
      'getpp',
      'quoted',
      'delmsg',
      'react',
      'poll',
      'vcard',
      'sendmsg',
      'setbio',
      'setbotname',
      'block',
      'unblock',
      'blocklist',
      'join',
    ]);

    if (
      (socketOnlyCategories.has(command.category) ||
        socketOnlyNames.has(command.name)) &&
      (!this.sock || this.status !== 'connected')
    ) {
      throw new Error(
        `"${config.prefix}${command.name}" requires an active WhatsApp chat/message context.`
      );
    }

    const outputs: string[] = [];
    let attachedMedia: CommandMediaAttachment | undefined;
    const started = Date.now();
    const virtualJid = 'dashboard@local';
    const dummyMsg = {
      key: { remoteJid: virtualJid, fromMe: true, id: crypto.randomUUID() },
      message: { conversation: rawInput },
    } as WAMessage;

    const ctx: CommandContext = {
      userId: this.userId,
      store: this.store,
      sock: this.sock as WASocket,
      msg: dummyMsg,
      chatJid: virtualJid,
      senderJid: virtualJid,
      senderPhone: config.ownerNumber || this.botPhone || 'dashboard',
      pushName: config.ownerName || 'Administrator',
      isGroup: false,
      isOwner: true,
      prefix: config.prefix,
      commandName: command.name,
      args,
      rawArgs,
      receivedAtMs: started,
      config,
      reply: async (text) => {
        outputs.push(text);
      },
      sendToChat: async (_jid, content) => {
        if ('text' in content && content.text) {
          outputs.push(enrichTextWithContextualEmojis(content.text));
        } else if ('caption' in content && content.caption) {
          outputs.push(enrichTextWithContextualEmojis(content.caption));
        } else if ('image' in content && !attachedMedia) {
          outputs.push('🖼️ [Generated image attachment ready for WhatsApp dispatch]');
        }
      },
      sendButtons: async (_jid, payload) => {
        const lines = [
          payload.title ? `*${payload.title}*` : '',
          enrichTextWithContextualEmojis(payload.body),
          '',
          ...payload.buttons.map((b, i) => `[${i + 1}] ${b.text} (${b.id})`),
          payload.footer ? `\n_${payload.footer}_` : '',
        ].filter(Boolean);
        outputs.push(lines.join('\n'));
      },
      sendOwnerDm: async () => false,
      attachMedia: (media) => {
        attachedMedia = media;
      },
      getRuntimeState: () => this.getState(),
      getKnownChats: () => this.store.getKnownChats(),
      getPairedSelfChatsCount: () => getAllPairedSelfChatTargets().length,
      isPlatformAdmin: userManager.isAdminUser(this.userId),
      lookupCachedMessage: (id) => this.rawMessagesCache.get(id),
      broadcastMessage: (bText) => this.broadcastMessage(bText),
      broadcastToAllPairedSelfChats: (bText) => broadcastToAllPairedSelfChats(bText),
      onConfigChanged: () => {
        this.emitState();
        this.emitVault();
      },
      logEvent: (category, level, message, actor) =>
        this.addLog(category, level, message, actor),
    };

    await command.execute(ctx);
    const durationMs = Math.max(1, Date.now() - started);
    this.store.incrementCommandUsed(command.name);
    this.addLog(
      'command',
      'info',
      `Dashboard executed ${config.prefix}${command.name} (${durationMs}ms)`,
      'dashboard'
    );
    this.emitState();

    return {
      commandName: command.name,
      outputs: outputs.length > 0 ? outputs : ['Command executed cleanly.'],
      durationMs,
      media: attachedMedia,
    };
  }

  private cacheRawMessage(msg: WAMessage): void {
    const msgId = msg.key?.id;
    if (!msgId || !msg.message) return;
    this.rawMessagesCache.set(msgId, msg);
    if (this.rawMessagesCache.size > 1000) {
      const oldestRaw = this.rawMessagesCache.keys().next().value;
      if (oldestRaw) this.rawMessagesCache.delete(oldestRaw);
    }
  }

  private queuePlaceholderRetry(
    sock: WASocket,
    key: proto.IMessageKey,
    chatJid: string,
    senderPhone: string,
    isEphemeral = false,
    reason = 'withheld or corrupted'
  ): void {
    const msgId = key.id;
    if (!msgId) return;

    const existing = this.placeholderRetries.get(msgId);
    const attempt = existing ? existing.attempts + 1 : 1;
    const maxAttempts = 4;

    if (attempt > maxAttempts) {
      this.addLog(
        'viewonce',
        'warn',
        `[Placeholder Retry] View-once ${msgId} (+${senderPhone}) reached max retry attempts (${reason})`
      );
      this.placeholderRetries.delete(msgId);
      return;
    }

    if (existing?.timer) {
      clearTimeout(existing.timer);
    }

    const delays = [0, 2000, 5000, 10000];
    const delay = delays[attempt - 1] ?? 5000;

    const doRequest = () => {
      if (typeof sock.requestPlaceholderResend === 'function') {
        this.addLog(
          'viewonce',
          'info',
          `[Placeholder Resend] Requesting resend for ${isEphemeral ? 'ephemeral ' : ''}view-once ${msgId} (attempt ${attempt}/${maxAttempts})`
        );
        sock.requestPlaceholderResend(key).catch((err) => {
          this.addLog('viewonce', 'warn', `requestPlaceholderResend error: ${err}`);
        });
      }
    };

    if (delay === 0) {
      doRequest();
      this.placeholderRetries.set(msgId, {
        key,
        chatJid,
        senderPhone,
        isEphemeral,
        attempts: attempt,
        maxAttempts,
      });
    } else {
      const timer = setTimeout(doRequest, delay);
      this.placeholderRetries.set(msgId, {
        key,
        chatJid,
        senderPhone,
        isEphemeral,
        attempts: attempt,
        maxAttempts,
        timer,
      });
    }
  }

  private cancelPlaceholderRetry(msgId: string): void {
    const existing = this.placeholderRetries.get(msgId);
    if (existing?.timer) {
      clearTimeout(existing.timer);
    }
    this.placeholderRetries.delete(msgId);
    this.withheldViewOnceIds.delete(msgId);
  }

  private persistViewOnceKeys(
    msg: WAMessage,
    senderPhone: string
  ): ReturnType<typeof extractViewOnceMedia> {
    if (!msg.message || !msg.key?.id || !msg.key?.remoteJid) return null;
    const isEphemeral = Boolean(
      msg.message.ephemeralMessage ||
        (msg.key as { ephemeralExpiration?: number }).ephemeralExpiration ||
        (msg.message as Record<string, any>).viewOnceMessage?.message?.ephemeralMessage
    );
    const viewOncePayload = extractViewOnceMedia(
      msg.message,
      Boolean(msg.key.isViewOnce)
    );
    if (!viewOncePayload) return null;

    const validation = validateViewOnceMediaKeys(viewOncePayload.mediaNode);
    const record = toRawViewOnceKeyRecord({
      messageId: msg.key.id,
      chatJid: msg.key.remoteJid,
      senderPhone,
      participant: msg.key.participant || msg.key.participantAlt || undefined,
      fromMe: Boolean(msg.key.fromMe),
      extracted: {
        ...viewOncePayload,
        isEphemeral: isEphemeral || viewOncePayload.isEphemeral,
      },
    });
    if (record) {
      this.store.saveRawViewOnceMeta(record);
      if (!validation.valid) {
        this.addLog(
          'viewonce',
          'warn',
          `Captured view-once keys for ${msg.key.id} (${isEphemeral ? 'ephemeral' : 'standard'}) with warning: ${validation.reason || 'corrupted parameters'}`
        );
      }
    }
    return viewOncePayload;
  }

  private cacheSyncedMessage(msg: WAMessage): void {
    if (!msg.message || !msg.key) return;
    const chatJid = msg.key.remoteJid;
    if (!chatJid || chatJid === 'status@broadcast' || chatJid.endsWith('@newsletter')) {
      return;
    }
    this.cacheRawMessage(msg);
    const isGroup = chatJid.endsWith('@g.us');
    const rawSenderJid = isGroup
      ? msg.key.participant || msg.key.participantAlt || chatJid
      : msg.key.remoteJidAlt || chatJid;
    const altSenderJid = isGroup ? msg.key.participantAlt : msg.key.remoteJidAlt;
    const senderPhone =
      extractDigitsFromJid(altSenderJid) ||
      extractDigitsFromJid(rawSenderJid) ||
      'unknown';
    this.persistViewOnceKeys(msg, senderPhone);
  }

  private cacheRecentMessage(
    msg: WAMessage,
    chatJid: string,
    senderPhone: string
  ): void {
    const id = msg.key?.id;
    if (!id || !msg.message) return;
    const unwrapped = unwrapEnvelope(msg.message) || msg.message;
    const text = extractMessageText(msg).trim();
    const mediaType = unwrapped.imageMessage
      ? 'image'
      : unwrapped.videoMessage
        ? 'video'
        : unwrapped.audioMessage
          ? 'audio'
          : unwrapped.documentMessage
            ? 'document'
            : 'text';
    if (!text && mediaType === 'text') return;

    this.recentMessagesCache.set(id, {
      chatJid,
      senderPhone,
      pushName: msg.pushName || senderPhone,
      text: text || `[${mediaType} message]`,
      mediaType,
    });
    if (this.recentMessagesCache.size > MAX_CACHED_MESSAGES) {
      const oldestKey = this.recentMessagesCache.keys().next().value;
      if (oldestKey) this.recentMessagesCache.delete(oldestKey);
    }
  }

  private async handleIncomingMessage(
    sock: WASocket,
    msg: WAMessage
  ): Promise<void> {
    if (!msg.key) return;

    const msgId = msg.key.id || '';
    if (msgId && this.sentMessageIds.has(msgId)) {
      return;
    }

    const chatJid = msg.key.remoteJid;
    if (!chatJid || chatJid.endsWith('@newsletter')) {
      return;
    }

    const isGroup = chatJid.endsWith('@g.us');
    const rawSenderJid = isGroup
      ? msg.key.participant || msg.key.participantAlt || chatJid
      : msg.key.remoteJidAlt || chatJid;
    const altSenderJid = isGroup ? msg.key.participantAlt : msg.key.remoteJidAlt;

    const senderPhone =
      extractDigitsFromJid(altSenderJid) ||
      extractDigitsFromJid(rawSenderJid) ||
      'unknown';

    if (!msg.message) {
      const stubParams: string[] = Array.isArray(msg.messageStubParameters)
        ? msg.messageStubParameters
        : [];
      const isWithheldStub =
        msg.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT ||
        Boolean(msg.key.isViewOnce) ||
        stubParams.some((p: string) => /absent|view_once|unavailable/i.test(String(p)));

      if (isWithheldStub && msgId) {
        this.withheldViewOnceIds.add(msgId);
        if (this.withheldViewOnceIds.size > 500) {
          const first = this.withheldViewOnceIds.values().next().value;
          if (first) this.withheldViewOnceIds.delete(first);
        }
        this.queuePlaceholderRetry(
          sock,
          msg.key,
          chatJid,
          senderPhone,
          Boolean(msg.key.isViewOnce),
          stubParams.join(', ') || 'CIPHERTEXT'
        );
      }
      return;
    }

    const config = this.store.getConfig();

    // Auto Status View interception
    if (chatJid === 'status@broadcast') {
      if (config.autoStatusView && msg.key.id && !msg.key.fromMe) {
        await sock.readMessages([msg.key]).catch(() => {});
      }
      return;
    }

    const receivedAtMs = Date.now();

    // Active Anti-Delete recovery on revoked messages
    const protocolMsg = msg.message.protocolMessage;
    if (
      protocolMsg &&
      protocolMsg.type === proto.Message.ProtocolMessage.Type.REVOKE &&
      protocolMsg.key?.id
    ) {
      this.patchWaMessage(chatJid, protocolMsg.key.id, { deleted: true });
      if (config.antiDelete && !msg.key.fromMe) {
        const recovered = this.recentMessagesCache.get(protocolMsg.key.id);
        if (recovered) {
          this.store.incrementDeletedRecovered();
          const notice = [
            `*Anti-Delete Recovered — ${config.botName}*`,
            `• Sender: +${recovered.senderPhone} (${recovered.pushName})`,
            `• Type: ${recovered.mediaType}`,
            `• Content: ${recovered.text}`,
          ].join('\n');
          await this.sendSafeMessage(sock, chatJid, { text: notice }).catch(() => {});
          this.addLog(
            'security',
            'info',
            `Recovered deleted ${recovered.mediaType} message from +${recovered.senderPhone}`,
            recovered.senderPhone
          );
          this.emitState();
        }
      }
      return;
    }

    // Cache raw WAMessage (keeps View-Once media keys intact even if opened later)
    this.cacheRawMessage(msg);

    // Cache non-protocol incoming messages for Anti-Delete
    if (!msg.key.fromMe) {
      this.cacheRecentMessage(msg, chatJid, senderPhone);
    }

    const botOwnPhone = this.botPhone || extractDigitsFromJid(sock.user?.id);
    const botOwnLid = extractDigitsFromJid((sock.user as { lid?: string } | undefined)?.lid);
    const isSelfChat =
      Boolean(botOwnPhone && extractDigitsFromJid(chatJid) === botOwnPhone) ||
      Boolean(botOwnLid && extractDigitsFromJid(chatJid) === botOwnLid);

    // Persist View-Once decryption keys to disk immediately (so manual .vv works even after restarts)
    const viewOncePayload = this.persistViewOnceKeys(msg, senderPhone);
    if (viewOncePayload) {
      const validation = validateViewOnceMediaKeys(viewOncePayload.mediaNode);
      if (!validation.valid) {
        this.queuePlaceholderRetry(
          sock,
          msg.key,
          chatJid,
          senderPhone,
          Boolean(viewOncePayload.isEphemeral),
          validation.reason || 'corrupted media keys'
        );
      } else if (msgId) {
        this.cancelPlaceholderRetry(msgId);
      }
    }
    if (viewOncePayload && config.autoViewOnce && (!msg.key.fromMe || isSelfChat)) {
      void (async () => {
        try {
          const buffer = await decryptViewOnceBuffer(
            sock,
            msg.key,
            viewOncePayload
          );
          this.store.incrementViewOnceRecovered();
          this.store.saveVaultItem({
            messageId: msgId || undefined,
            chatJid,
            senderPhone,
            senderName: msg.pushName || senderPhone,
            mediaType: viewOncePayload.mediaType,
            mimetype: viewOncePayload.mimetype,
            ptt: viewOncePayload.ptt,
            caption: viewOncePayload.caption,
            buffer,
          });
          this.emitVault();
          this.addLog(
            'viewonce',
            'success',
            `Auto-captured View-Once ${viewOncePayload.mediaType} (${(buffer.length / 1024).toFixed(1)} KB) from +${senderPhone}`,
            senderPhone
          );

          const buildMediaPayload = (captionText: string): AnyMessageContent =>
            viewOncePayload.mediaType === 'image'
              ? {
                  image: buffer,
                  mimetype: viewOncePayload.mimetype || 'image/jpeg',
                  caption: captionText,
                }
              : viewOncePayload.mediaType === 'video'
                ? {
                    video: buffer,
                    mimetype: viewOncePayload.mimetype || 'video/mp4',
                    caption: captionText,
                  }
                : viewOncePayload.mediaType === 'document'
                  ? {
                      document: buffer,
                      mimetype: viewOncePayload.mimetype,
                      fileName: viewOncePayload.fileName || 'viewonce-file',
                      caption: captionText,
                    }
                  : {
                      audio: buffer,
                      mimetype: viewOncePayload.mimetype || 'audio/mp4',
                      ptt: viewOncePayload.ptt,
                    };

          if (config.autoViewOnceRevealInChat) {
            const revealCaption = [
              `*AntiViewOnce Recovered — ${config.botName}*`,
              `• Type: ${viewOncePayload.mediaType.toUpperCase()}`,
              `• Sender: +${senderPhone} (${msg.pushName || 'Unknown'})`,
              ...(viewOncePayload.caption ? [`• Caption: ${viewOncePayload.caption}`] : []),
            ].join('\n');

            const revealMsg = buildMediaPayload(revealCaption);
            const detectedQuoteStub: WAMessage = {
              key: { ...msg.key },
              message: { conversation: '```[VIEWONCE DETECTED] downloading!```' },
            };

            try {
              await this.sendSafeMessage(sock, chatJid, revealMsg, detectedQuoteStub);
            } catch {
              await this.sendSafeMessage(sock, chatJid, revealMsg, msg).catch(async () => {
                await this.sendSafeMessage(sock, chatJid, revealMsg);
              });
            }
          }

          const ownerTargetDigits = config.ownerNumber || botOwnPhone;
          const chatDigits = extractDigitsFromJid(chatJid);
          const alreadyRevealedInOwnerChat = Boolean(
            config.autoViewOnceRevealInChat &&
              !isGroup &&
              ownerTargetDigits &&
              chatDigits === ownerTargetDigits
          );

          if (config.autoViewOnceForward && !alreadyRevealedInOwnerChat) {
            const forwardCaption = [
              `*Auto View-Once Captured — ${config.botName}*`,
              `• Type: ${viewOncePayload.mediaType.toUpperCase()}`,
              `• Sender: +${senderPhone} (${msg.pushName || 'Unknown'})`,
              `• Chat: ${isGroup ? 'Group' : 'Direct Message'}`,
              ...(viewOncePayload.caption
                ? [`• Caption: ${viewOncePayload.caption}`]
                : []),
            ].join('\n');

            await this.sendOwnerDm(buildMediaPayload(forwardCaption));
          }
          this.emitState();
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          this.addLog(
            'error',
            'warn',
            `Auto View-Once capture skipped: ${errMsg}`,
            senderPhone
          );
        }
      })();
    }

    const rawText = extractMessageText(msg).trim();
    if (!rawText) return;

    const shortcutMapped =
      /^[1-9]$/.test(rawText) && this.pendingButtonShortcuts.get(chatJid)?.get(rawText);
    const text = shortcutMapped || rawText;

    const isOwner =
      Boolean(msg.key.fromMe) ||
      (Boolean(config.ownerNumber) &&
        (senderPhone === config.ownerNumber ||
          extractDigitsFromJid(rawSenderJid) === config.ownerNumber)) ||
      (Boolean(botOwnLid) && extractDigitsFromJid(rawSenderJid) === botOwnLid) ||
      (Boolean(botOwnPhone) && senderPhone === botOwnPhone && Boolean(msg.key.fromMe));

    if (!msg.key.fromMe) {
      this.store.incrementMessageReceived();
      this.store.recordKnownChat(chatJid);
      this.scheduleStateEmit();
    }

    // Group Anti-Link protection
    if (
      isGroup &&
      config.antiLinkEnabled &&
      !isOwner &&
      /https?:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+/i.test(text)
    ) {
      await sock
        .sendMessage(chatJid, {
          delete: msg.key,
        })
        .catch(() => {});
      await this.sendSafeMessage(sock, chatJid, {
        text: `Anti-Link Guard: External WhatsApp group invite links are blocked here (@${senderPhone}).`,
      }).catch(() => {});
      this.addLog(
        'security',
        'warn',
        `Anti-Link blocked invite URL from +${senderPhone}`,
        senderPhone
      );
      return;
    }

    const reply = async (replyText: string): Promise<void> => {
      await this.sendSafeMessage(sock, chatJid, { text: replyText }, msg);
    };

    const prefix = config.prefix;
    if (text.startsWith(prefix)) {
      const body = text.slice(prefix.length).trim();
      if (!body) return;
      const parts = body.split(/\s+/);
      const commandName = (parts[0] || '').toLowerCase();
      const args = parts.slice(1);
      const rawArgs = body.slice(commandName.length).trim();

      const command = commandRegistry.get(commandName);
      if (!command) {
        return;
      }

      if (userManager.isUserTrialExpired(this.userId)) {
        if (isOwner) {
          await reply(
            '⏳ Your 10-day free trial for MARISEL-X ULTRA has ended. Please renew or contact the administrator to restore bot commands.'
          ).catch(() => {});
        }
        return;
      }

      if (command.ownerOnly && !isOwner) {
        this.addLog(
          'security',
          'warn',
          `Unauthorized owner command "${prefix}${command.name}" blocked from +${senderPhone}`,
          senderPhone
        );
        await reply(
          `Access Denied: \`${prefix}${command.name}\` is restricted to the configured bot owner.`
        );
        return;
      }

      const rateCheck = antiSpamGuard.check(
        `${this.userId}:${senderPhone || chatJid}`,
        command.cooldownSec,
        isOwner,
        {
          antiSpamCooldownSec: config.antiSpamCooldownSec,
          antiSpamMaxPerMinute: config.antiSpamMaxPerMinute,
        }
      );
      if (!rateCheck.allowed) {
        if (rateCheck.notifyUser) {
          await reply(
            `Slow down: please wait ${rateCheck.waitSeconds}s before using another command.`
          );
        }
        return;
      }

      const ctx: CommandContext = {
        userId: this.userId,
        store: this.store,
        sock,
        msg,
        chatJid,
        senderJid: rawSenderJid,
        senderPhone,
        pushName: msg.pushName || senderPhone,
        isGroup,
        isOwner,
        isPlatformAdmin: userManager.isAdminUser(this.userId),
        prefix,
        commandName: command.name,
        args,
        rawArgs,
        receivedAtMs,
        config,
        reply,
        sendToChat: (targetJid, content, quoted) =>
          this.sendSafeMessage(sock, targetJid, content, quoted),
        sendButtons: (targetJid, payload, quoted) =>
          this.sendInteractiveButtons(sock, targetJid, payload, quoted),
        sendOwnerDm: (content) => this.sendOwnerDm(content),
        getRuntimeState: () => this.getState(),
        getKnownChats: () => this.store.getKnownChats(),
        getPairedSelfChatsCount: () => getAllPairedSelfChatTargets().length,
        lookupCachedMessage: (id) => this.rawMessagesCache.get(id),
        isWithheldViewOnce: (id) => this.withheldViewOnceIds.has(id),
        broadcastMessage: (bText) => this.broadcastMessage(bText),
        broadcastToAllPairedSelfChats: (bText) => broadcastToAllPairedSelfChats(bText),
        onConfigChanged: () => {
          this.emitState();
          this.emitVault();
        },
        logEvent: (category, level, message, actor) =>
          this.addLog(category, level, message, actor),
      };

      try {
        await command.execute(ctx);
        this.lastLatencyMs = Math.max(1, Date.now() - receivedAtMs);
        this.store.incrementCommandUsed(command.name);
        this.addLog(
          'command',
          'info',
          `Executed ${prefix}${command.name} for ${msg.pushName || senderPhone} (${this.lastLatencyMs}ms)`,
          senderPhone
        );
        this.scheduleStateEmit();
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        this.addLog(
          'error',
          'error',
          `Command ${prefix}${command.name} failed: ${errMsg}`,
          senderPhone
        );
      await reply(`Command failed: ${errMsg}`).catch(() => {});
      }
      return;
    }

    // Contextual Auto-Reactor & AI Chatbot auto-reply (non-command messages)
    if (msg.key.fromMe) return;

    if (this.autoReactConfig.enabled && this.autoReactConfig.emojis.length > 0) {
      const kw = this.autoReactConfig.keyword.toLowerCase();
      if (!kw || text.toLowerCase().includes(kw)) {
        const chosenEmoji =
          this.autoReactConfig.emojis[
            crypto.randomInt(0, this.autoReactConfig.emojis.length)
          ];
        void sock
          .sendMessage(chatJid, {
            react: { text: chosenEmoji, key: msg.key },
          })
          .catch(() => {});
      }
    }

    if (!config.aiEnabled) return;

    const chatbotActive = this.store.isChatbotEnabledForChat(chatJid, isGroup);

    if (!chatbotActive) return;

    const aiRateCheck = antiSpamGuard.check(
      `${this.userId}:ai:${senderPhone}`,
      2,
      isOwner,
      {
        antiSpamCooldownSec: config.antiSpamCooldownSec,
        antiSpamMaxPerMinute: config.antiSpamMaxPerMinute,
      }
    );
    if (!aiRateCheck.allowed) return;

    try {
      void sock.sendPresenceUpdate('composing', chatJid).catch(() => {});
      const aiReply = await geminiService.generateReply(chatJid, text, {
        useContext: true,
        userId: this.userId,
      });
      this.store.incrementAiReply();
      this.addLog(
        'ai',
        'info',
        `Chatbot replied to ${msg.pushName || senderPhone} via ${config.aiModel}`,
        senderPhone
      );
      await reply(aiReply);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.addLog('error', 'error', `Chatbot reply error: ${errMsg}`, senderPhone);
    } finally {
      void sock.sendPresenceUpdate('paused', chatJid).catch(() => {});
    }
  }

  // =========================================================================
  // WhatsApp Web Companion Engine (Normal PC-style WhatsApp inside Web UI)
  // =========================================================================

  private upsertWaContact(jid: string | undefined | null, name: string | undefined | null): void {
    if (!jid || !name || !name.trim()) return;
    const cleanName = name.trim();
    this.waContacts.set(jid, cleanName);
    const digits = extractDigitsFromJid(jid);
    if (digits) {
      this.waContacts.set(digits, cleanName);
    }
    const chat = this.waChats.get(jid);
    if (chat && (!chat.name || chat.name === chat.phone || chat.name === jid)) {
      chat.name = cleanName;
    }
  }

  private resolveChatDisplayName(jid: string, fallbackPushName?: string): string {
    const existing = this.waChats.get(jid)?.name;
    if (existing && existing !== jid && !/^\d+$/.test(existing)) return existing;
    const byJid = this.waContacts.get(jid);
    if (byJid) return byJid;
    const digits = extractDigitsFromJid(jid);
    const byDigits = digits ? this.waContacts.get(digits) : undefined;
    if (byDigits) return byDigits;
    if (fallbackPushName && fallbackPushName.trim()) return fallbackPushName.trim();
    if (digits) return `+${digits}`;
    return jid.split('@')[0] || jid;
  }

  private ensureWaChat(
    jid: string,
    explicitName?: string,
    unreadCount?: number,
    participantCount?: number
  ): WaChatSummary {
    const isGroup = jid.endsWith('@g.us');
    const phone = isGroup ? '' : extractDigitsFromJid(jid);
    let chat = this.waChats.get(jid);
    if (!chat) {
      chat = {
        jid,
        name: explicitName?.trim() || this.resolveChatDisplayName(jid),
        phone,
        isGroup,
        unreadCount: typeof unreadCount === 'number' ? Math.max(0, unreadCount) : 0,
        lastMessageText: '',
        lastMessageTimestamp: 0,
        lastMessageFromMe: false,
        ...(typeof participantCount === 'number' ? { participantCount } : {}),
      };
      this.waChats.set(jid, chat);
    } else {
      if (explicitName && explicitName.trim()) chat.name = explicitName.trim();
      if (typeof unreadCount === 'number') chat.unreadCount = Math.max(0, unreadCount);
      if (typeof participantCount === 'number') chat.participantCount = participantCount;
    }
    return chat;
  }

  private syncParticipatingGroupsForWeb(sock: WASocket): void {
    void sock
      .groupFetchAllParticipating()
      .then((groups) => {
        for (const [jid, meta] of Object.entries(groups || {})) {
          this.ensureWaChat(
            jid,
            meta.subject || undefined,
            undefined,
            Array.isArray(meta.participants) ? meta.participants.length : undefined
          );
          this.store.recordKnownChat(jid);
        }
        for (const knownJid of this.store.getKnownChats()) {
          if (!this.waChats.has(knownJid)) {
            this.ensureWaChat(knownJid);
          }
        }
        this.scheduleWaChatsEmit(100);
      })
      .catch(() => {
        for (const knownJid of this.store.getKnownChats()) {
          if (!this.waChats.has(knownJid)) {
            this.ensureWaChat(knownJid);
          }
        }
        this.scheduleWaChatsEmit(100);
      });
  }

  private patchWaMessage(
    chatJid: string,
    messageId: string,
    patch: Partial<WaChatMessage>
  ): void {
    const list = this.waMessages.get(chatJid);
    if (!list) return;
    const target = list.find((m) => m.id === messageId);
    if (!target) return;
    Object.assign(target, patch);
    if (patch.deleted) {
      const chat = this.waChats.get(chatJid);
      if (chat && list[list.length - 1]?.id === messageId) {
        chat.lastMessageText = 'This message was deleted';
        this.scheduleWaChatsEmit(100);
      }
    }
    this.emitWaEvent({
      type: 'message-update',
      payload: { chatJid, messageId, patch },
    });
  }

  private recordWaMessage(
    msg: WAMessage,
    options: { emit?: boolean } = {}
  ): WaChatMessage | null {
    if (!msg.key?.remoteJid || !msg.message) return null;
    const chatJid = msg.key.remoteJid;
    if (chatJid === 'status@broadcast' || chatJid.endsWith('@newsletter')) return null;

    const rawMsg = msg.message;
    const unwrapped = unwrapEnvelope(rawMsg) || rawMsg;

    // Handle reactions cleanly onto the referenced target message
    if (unwrapped.reactionMessage?.key?.id) {
      const targetId = unwrapped.reactionMessage.key.id;
      const emoji = unwrapped.reactionMessage.text || '';
      const senderJid =
        msg.key.participant ||
        (msg.key.fromMe ? this.botJid || 'me' : chatJid);
      const list = this.waMessages.get(chatJid);
      if (list) {
        const target = list.find((m) => m.id === targetId);
        if (target) {
          target.reactions = target.reactions.filter((r) => r.senderJid !== senderJid);
          if (emoji) {
            target.reactions.push({
              emoji,
              senderJid,
              fromMe: Boolean(msg.key.fromMe),
            });
          }
          if (options.emit) {
            this.emitWaEvent({
              type: 'message-update',
              payload: {
                chatJid,
                messageId: targetId,
                patch: { reactions: [...target.reactions] },
              },
            });
          }
        }
      }
      return null;
    }

    if (
      unwrapped.protocolMessage?.type === proto.Message.ProtocolMessage.Type.REVOKE &&
      unwrapped.protocolMessage.key?.id
    ) {
      this.patchWaMessage(chatJid, unwrapped.protocolMessage.key.id, { deleted: true });
      return null;
    }

    // Ignore internal history/app-state protocol frames
    if (
      unwrapped.protocolMessage ||
      unwrapped.senderKeyDistributionMessage ||
      unwrapped.messageContextInfo && Object.keys(unwrapped).length === 1
    ) {
      return null;
    }

    const msgId = msg.key.id || crypto.randomUUID();
    const isGroup = chatJid.endsWith('@g.us');
    const fromMe = Boolean(msg.key.fromMe);
    const senderJid = isGroup
      ? msg.key.participantAlt || msg.key.participant || chatJid
      : fromMe
        ? this.botJid || 'me'
        : msg.key.remoteJidAlt || chatJid;
    const senderPhone = fromMe
      ? this.botPhone || 'You'
      : extractDigitsFromJid(senderJid) || 'unknown';

    if (!fromMe && msg.pushName) {
      this.upsertWaContact(isGroup ? senderJid : chatJid, msg.pushName);
    }

    const senderName = fromMe
      ? this.botPushName || 'You'
      : this.waContacts.get(senderJid) || msg.pushName || `+${senderPhone}`;

    let messageType: WaChatMessage['messageType'] = 'text';
    let mimetype: string | undefined;
    let fileName: string | undefined;
    let caption: string | undefined;
    let hasMedia = false;

    if (unwrapped.imageMessage) {
      messageType = 'image';
      mimetype = unwrapped.imageMessage.mimetype || 'image/jpeg';
      caption = unwrapped.imageMessage.caption || undefined;
      hasMedia = true;
    } else if (unwrapped.videoMessage) {
      messageType = 'video';
      mimetype = unwrapped.videoMessage.mimetype || 'video/mp4';
      caption = unwrapped.videoMessage.caption || undefined;
      hasMedia = true;
    } else if (unwrapped.audioMessage) {
      messageType = unwrapped.audioMessage.ptt ? 'ptt' : 'audio';
      mimetype = unwrapped.audioMessage.mimetype || 'audio/ogg; codecs=opus';
      hasMedia = true;
    } else if (unwrapped.documentMessage) {
      messageType = 'document';
      mimetype = unwrapped.documentMessage.mimetype || 'application/octet-stream';
      fileName = unwrapped.documentMessage.fileName || 'Document';
      caption = unwrapped.documentMessage.caption || undefined;
      hasMedia = true;
    } else if (unwrapped.stickerMessage) {
      messageType = 'sticker';
      mimetype = unwrapped.stickerMessage.mimetype || 'image/webp';
      hasMedia = true;
    } else if (unwrapped.locationMessage || unwrapped.liveLocationMessage) {
      messageType = 'location';
    } else if (unwrapped.contactMessage || unwrapped.contactsArrayMessage) {
      messageType = 'contact';
    }

    const text = extractMessageText(msg).trim();
    if (!text && !hasMedia && messageType === 'text') {
      return null;
    }

    const contextInfo =
      unwrapped.extendedTextMessage?.contextInfo ||
      unwrapped.imageMessage?.contextInfo ||
      unwrapped.videoMessage?.contextInfo ||
      unwrapped.documentMessage?.contextInfo ||
      unwrapped.audioMessage?.contextInfo;

    let quoted: WaChatMessage['quoted'] | undefined;
    if (contextInfo?.quotedMessage) {
      const qFake = { key: { remoteJid: chatJid }, message: contextInfo.quotedMessage } as WAMessage;
      const qText = extractMessageText(qFake).trim();
      const qParticipant = contextInfo.participant || '';
      const qDigits = extractDigitsFromJid(qParticipant);
      quoted = {
        id: contextInfo.stanzaId || undefined,
        senderName:
          (qParticipant && this.waContacts.get(qParticipant)) ||
          (qDigits ? `+${qDigits}` : 'Message'),
        text: qText || 'Media message',
      };
    }

    const isViewOnce = Boolean(
      msg.key.isViewOnce ||
        rawMsg.viewOnceMessage ||
        rawMsg.viewOnceMessageV2 ||
        rawMsg.viewOnceMessageV2Extension
    );

    const timestamp = normalizeTimestampMs(msg.messageTimestamp);

    const chatMsg: WaChatMessage = {
      id: msgId,
      chatJid,
      fromMe,
      senderJid,
      senderPhone,
      senderName,
      timestamp,
      text: text || caption || '',
      messageType,
      mimetype,
      fileName,
      caption,
      hasMedia,
      quoted,
      reactions: [],
      status: fromMe ? 'sent' : undefined,
      isViewOnce,
    };

    this.cacheRawMessage(msg);
    this.store.recordKnownChat(chatJid);

    const list = this.waMessages.get(chatJid) || [];
    const existingIdx = list.findIndex((m) => m.id === msgId);
    if (existingIdx !== -1) {
      chatMsg.reactions = list[existingIdx].reactions;
      list[existingIdx] = chatMsg;
    } else {
      list.push(chatMsg);
      list.sort((a, b) => a.timestamp - b.timestamp);
      if (list.length > 150) {
        list.splice(0, list.length - 150);
      }
      this.waMessages.set(chatJid, list);
    }

    const chat = this.ensureWaChat(
      chatJid,
      !isGroup && !fromMe && msg.pushName ? msg.pushName : undefined
    );
    if (timestamp >= chat.lastMessageTimestamp) {
      chat.lastMessageTimestamp = timestamp;
      chat.lastMessageText = summarizeMessageForPreview(chatMsg);
      chat.lastMessageFromMe = fromMe;
      chat.presence = undefined;
    }
    if (options.emit && !fromMe && existingIdx === -1) {
      chat.unreadCount += 1;
    }

    if (options.emit) {
      this.emitWaEvent({
        type: 'message',
        payload: { chat: { ...chat }, message: chatMsg },
      });
      this.scheduleWaChatsEmit(150);
    }

    return chatMsg;
  }

  getWaChats(): WaChatSummary[] {
    return Array.from(this.waChats.values()).sort(
      (a, b) => b.lastMessageTimestamp - a.lastMessageTimestamp
    );
  }

  getWaMessages(chatJid: string): WaChatMessage[] {
    const chat = this.waChats.get(chatJid);
    if (chat && chat.unreadCount > 0) {
      chat.unreadCount = 0;
      this.scheduleWaChatsEmit(100);
    }
    return [...(this.waMessages.get(chatJid) || [])];
  }

  async markWaChatRead(chatJid: string): Promise<void> {
    const chat = this.waChats.get(chatJid);
    if (chat) {
      chat.unreadCount = 0;
      this.scheduleWaChatsEmit(100);
    }
    if (!this.sock || this.status !== 'connected') return;
    const msgs = this.waMessages.get(chatJid) || [];
    const unreadIncoming = msgs
      .filter((m) => !m.fromMe)
      .slice(-5)
      .map((m) => this.rawMessagesCache.get(m.id)?.key)
      .filter((k): k is proto.IMessageKey => Boolean(k));
    if (unreadIncoming.length > 0) {
      await this.sock.readMessages(unreadIncoming).catch(() => {});
    }
  }

  async sendWaPresence(
    chatJid: string,
    presence: 'composing' | 'recording' | 'paused'
  ): Promise<void> {
    if (!this.sock || this.status !== 'connected') return;
    await this.sock.sendPresenceUpdate(presence, chatJid).catch(() => {});
  }

  async startWaChatByPhone(rawPhone: string): Promise<WaChatSummary> {
    const digits = rawPhone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      throw new Error('Enter a valid international phone number (7 to 15 digits).');
    }
    let jid = `${digits}@s.whatsapp.net`;
    if (this.sock && this.status === 'connected') {
      try {
        const checks = await this.sock.onWhatsApp(digits);
        const match = Array.isArray(checks) ? checks[0] : undefined;
        if (match && match.exists === false) {
          throw new Error(`+${digits} is not registered on WhatsApp.`);
        }
        if (match?.jid) {
          jid = match.jid;
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('not registered')) {
          throw err;
        }
      }
    }
    const chat = this.ensureWaChat(jid);
    if (!chat.lastMessageTimestamp) {
      chat.lastMessageTimestamp = Date.now();
    }
    this.store.recordKnownChat(jid);
    this.scheduleWaChatsEmit(50);
    return { ...chat };
  }

  async sendWaWebMessage(params: {
    chatJid: string;
    text?: string;
    quotedMessageId?: string;
    attachment?: {
      base64: string;
      mimetype: string;
      fileName?: string;
      kind: 'image' | 'video' | 'audio' | 'ptt' | 'document';
    };
  }): Promise<WaChatMessage> {
    if (!this.sock || this.status !== 'connected') {
      throw new Error('WhatsApp is not connected. Pair your device first.');
    }
    const chatJid = params.chatJid.trim();
    if (!chatJid) {
      throw new Error('Target chat JID is required.');
    }

    const text = (params.text || '').trim();
    if (!text && !params.attachment) {
      throw new Error('Enter a message or attach a file to send.');
    }

    let content: AnyMessageContent;
    if (params.attachment) {
      const b64 = params.attachment.base64.includes(',')
        ? params.attachment.base64.split(',').pop() || ''
        : params.attachment.base64;
      const buf = Buffer.from(b64, 'base64');
      if (buf.length === 0 || buf.length > 16 * 1024 * 1024) {
        throw new Error('Attachment must be non-empty and under 16 MB.');
      }
      const kind = params.attachment.kind;
      if (kind === 'image') {
        content = {
          image: buf,
          mimetype: params.attachment.mimetype || 'image/jpeg',
          ...(text ? { caption: text } : {}),
        };
      } else if (kind === 'video') {
        content = {
          video: buf,
          mimetype: params.attachment.mimetype || 'video/mp4',
          ...(text ? { caption: text } : {}),
        };
      } else if (kind === 'ptt' || kind === 'audio') {
        content = {
          audio: buf,
          mimetype: params.attachment.mimetype || 'audio/mp4',
          ptt: kind === 'ptt',
        };
      } else {
        content = {
          document: buf,
          mimetype: params.attachment.mimetype || 'application/octet-stream',
          fileName: params.attachment.fileName || 'file',
          ...(text ? { caption: text } : {}),
        };
      }
    } else {
      content = { text };
    }

    const quotedRaw = params.quotedMessageId
      ? this.rawMessagesCache.get(params.quotedMessageId)
      : undefined;

    const sent = await this.sock.sendMessage(
      chatJid,
      content,
      quotedRaw ? { quoted: quotedRaw } : undefined
    );

    if (sent?.key?.id) {
      this.sentMessageIds.add(sent.key.id);
      this.cacheRawMessage(sent);
    }
    this.store.incrementMessageSent();
    this.store.recordKnownChat(chatJid);
    this.scheduleStateEmit();

    const recorded = sent ? this.recordWaMessage(sent, { emit: true }) : null;
    if (recorded) return recorded;

    const fallbackMsg: WaChatMessage = {
      id: sent?.key?.id || crypto.randomUUID(),
      chatJid,
      fromMe: true,
      senderJid: this.botJid || 'me',
      senderPhone: this.botPhone || 'You',
      senderName: this.botPushName || 'You',
      timestamp: Date.now(),
      text,
      messageType: params.attachment ? params.attachment.kind : 'text',
      mimetype: params.attachment?.mimetype,
      fileName: params.attachment?.fileName,
      hasMedia: Boolean(params.attachment),
      reactions: [],
      status: 'sent',
    };
    const list = this.waMessages.get(chatJid) || [];
    list.push(fallbackMsg);
    this.waMessages.set(chatJid, list);
    const chat = this.ensureWaChat(chatJid);
    chat.lastMessageTimestamp = fallbackMsg.timestamp;
    chat.lastMessageText = summarizeMessageForPreview(fallbackMsg);
    chat.lastMessageFromMe = true;
    this.emitWaEvent({ type: 'message', payload: { chat: { ...chat }, message: fallbackMsg } });
    this.scheduleWaChatsEmit(100);
    return fallbackMsg;
  }

  async reactToWaMessage(
    chatJid: string,
    messageId: string,
    emoji: string
  ): Promise<void> {
    if (!this.sock || this.status !== 'connected') {
      throw new Error('WhatsApp is not connected.');
    }
    const raw = this.rawMessagesCache.get(messageId);
    if (!raw?.key) {
      throw new Error('Message reference not available in live cache.');
    }
    await this.sock.sendMessage(chatJid, {
      react: { text: emoji, key: raw.key },
    });
    const list = this.waMessages.get(chatJid);
    const target = list?.find((m) => m.id === messageId);
    if (target) {
      const meJid = this.botJid || 'me';
      target.reactions = target.reactions.filter((r) => r.senderJid !== meJid);
      if (emoji) {
        target.reactions.push({ emoji, senderJid: meJid, fromMe: true });
      }
      this.emitWaEvent({
        type: 'message-update',
        payload: {
          chatJid,
          messageId,
          patch: { reactions: [...target.reactions] },
        },
      });
    }
  }

  async deleteWaMessage(chatJid: string, messageId: string): Promise<void> {
    if (!this.sock || this.status !== 'connected') {
      throw new Error('WhatsApp is not connected.');
    }
    const raw = this.rawMessagesCache.get(messageId);
    if (!raw?.key) {
      throw new Error('Message reference not available in live cache.');
    }
    await this.sock.sendMessage(chatJid, { delete: raw.key });
    this.patchWaMessage(chatJid, messageId, { deleted: true });
  }

  async getWaAvatarUrl(jid: string): Promise<string | null> {
    const cached = this.waAvatars.get(jid);
    if (cached && Date.now() - cached.fetchedAt < 30 * 60 * 1000) {
      return cached.url;
    }
    if (!this.sock || this.status !== 'connected') {
      return cached?.url ?? null;
    }
    try {
      const url = await this.sock.profilePictureUrl(jid, 'image');
      this.waAvatars.set(jid, { url: url || null, fetchedAt: Date.now() });
      return url || null;
    } catch {
      this.waAvatars.set(jid, { url: null, fetchedAt: Date.now() });
      return null;
    }
  }

  async getWaMediaBuffer(
    messageId: string
  ): Promise<{ buffer: Buffer; mimetype: string; fileName?: string } | null> {
    const cached = this.waMediaDecryptedCache.get(messageId);
    if (cached) return cached;

    const vaultHit = this.store.getVaultFileByMessageId(messageId);
    if (vaultHit && fs.existsSync(vaultHit.filePath)) {
      const buf = fs.readFileSync(vaultHit.filePath);
      return {
        buffer: buf,
        mimetype: vaultHit.item.mimetype,
        fileName: vaultHit.item.filename,
      };
    }

    const raw = this.rawMessagesCache.get(messageId);
    if (!raw?.message || !this.sock) return null;

    const unwrapped = unwrapEnvelope(raw.message) || raw.message;
    const mimetype =
      unwrapped.imageMessage?.mimetype ||
      unwrapped.videoMessage?.mimetype ||
      unwrapped.audioMessage?.mimetype ||
      unwrapped.documentMessage?.mimetype ||
      unwrapped.stickerMessage?.mimetype ||
      'application/octet-stream';
    const fileName = unwrapped.documentMessage?.fileName || undefined;

    try {
      const buffer = (await downloadMediaMessage(
        raw,
        'buffer',
        {},
        {
          logger: silentLogger,
          reuploadRequest: this.sock.updateMediaMessage,
        }
      )) as Buffer;

      if (Buffer.isBuffer(buffer) && buffer.length > 0) {
        this.waMediaDecryptedCache.set(messageId, { buffer, mimetype, fileName });
        if (this.waMediaDecryptedCache.size > 80) {
          const oldest = this.waMediaDecryptedCache.keys().next().value;
          if (oldest) this.waMediaDecryptedCache.delete(oldest);
        }
        return { buffer, mimetype, fileName };
      }
    } catch {
      // Fallback for view-once wrapped payloads
      const vo = extractViewOnceMedia(raw.message, Boolean(raw.key?.isViewOnce));
      if (vo) {
        try {
          const buf = await decryptViewOnceBuffer(this.sock, raw.key, vo);
          return { buffer: buf, mimetype: vo.mimetype, fileName: vo.fileName };
        } catch {
          return null;
        }
      }
    }
    return null;
  }
}

function groupJidOrUpdate(id: string): string {
  return id;
}

type SocketEmitter = {
  to: (room: string) => { emit: (event: string, payload: unknown) => void };
};

const managerPool = new Map<string, WhatsAppBotManager>();
let socketIoServer: SocketEmitter | null = null;

function bindSocketListeners(mgr: WhatsAppBotManager): void {
  const room = `user:${mgr.userId}`;
  mgr.onStateChange((state) => {
    socketIoServer?.to(room).emit('bot:state', state);
  });
  mgr.onLog((entry) => {
    socketIoServer?.to(room).emit('bot:log', entry);
  });
  mgr.onVaultChange((items) => {
    socketIoServer?.to(room).emit('bot:vault', items);
  });
  mgr.onWaEvent((event) => {
    socketIoServer?.to(room).emit('wa:event', event);
  });
}

export function setSocketIoServer(io: SocketEmitter): void {
  socketIoServer = io;
}

export function getWhatsAppManager(userId?: string | null): WhatsAppBotManager {
  const safeId = sanitizeTenantId(userId || DEFAULT_TENANT_ID);
  let mgr = managerPool.get(safeId);
  if (!mgr) {
    mgr = new WhatsAppBotManager(safeId);
    bindSocketListeners(mgr);
    managerPool.set(safeId, mgr);
  }
  return mgr;
}

export async function initializeAllWhatsAppSessionsOnBoot(): Promise<void> {
  await userManager.hydrateFromDb();
  await hydrateAllConfigStoresFromDb();
  const dbTenants = await hydrateAuthCacheFromDb();

  const discovered = new Set<string>([DEFAULT_TENANT_ID, ...dbTenants]);
  try {
    if (fs.existsSync(AUTH_SESSIONS_ROOT)) {
      for (const entry of fs.readdirSync(AUTH_SESSIONS_ROOT)) {
        const creds = path.join(AUTH_SESSIONS_ROOT, entry, 'creds.json');
        if (fs.existsSync(creds)) {
          discovered.add(sanitizeTenantId(entry));
        }
      }
    }
  } catch {
    // Ignore scan failure
  }

  for (const tenantId of discovered) {
    const mgr = getWhatsAppManager(tenantId);
    if (mgr.hasRegisteredSession() || tenantId === DEFAULT_TENANT_ID) {
      await mgr.initializeOnBoot().catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        mgr.addLog('error', 'error', `Boot restore failed: ${msg}`);
      });
    }
  }
}

export async function shutdownAllWhatsAppManagers(): Promise<void> {
  await Promise.allSettled(
    Array.from(managerPool.values()).map((mgr) => mgr.prepareShutdown())
  );
  await Promise.allSettled([flushAllAuthWrites(), flushAllConfigWrites()]);
}

export function getAllPairedSelfChatTargets(): Array<{
  userId: string;
  jid: string;
  phone: string;
}> {
  const seenJids = new Set<string>();
  const targets: Array<{ userId: string; jid: string; phone: string }> = [];
  for (const m of managerPool.values()) {
    if (!m.isConnected()) continue;
    const jid = m.getSelfChatJid();
    if (!jid || seenJids.has(jid)) continue;
    seenJids.add(jid);
    targets.push({
      userId: m.userId,
      jid,
      phone: jid.split('@')[0] || '',
    });
  }
  return targets;
}

export async function broadcastToAllPairedSelfChats(
  text: string
): Promise<{ total: number; sent: number; failed: number }> {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error('Broadcast message cannot be empty.');
  }

  const seenJids = new Set<string>();
  const connectedManagers: WhatsAppBotManager[] = [];
  for (const m of managerPool.values()) {
    if (!m.isConnected()) continue;
    const selfJid = m.getSelfChatJid();
    if (!selfJid || seenJids.has(selfJid)) continue;
    seenJids.add(selfJid);
    connectedManagers.push(m);
  }

  if (connectedManagers.length === 0) {
    throw new Error('No paired WhatsApp bot users are currently connected.');
  }

  const formatted = [
    `📣 *MARISEL-X ULTRA Announcement*`,
    ``,
    cleanText,
    ``,
    `_Delivered safely to your Message-Yourself chat._`,
  ].join('\n');

  let sent = 0;
  let failed = 0;
  for (const mgr of connectedManagers) {
    try {
      const ok = await mgr.sendSelfChatAnnouncement(formatted);
      if (ok) {
        sent += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  return { total: connectedManagers.length, sent, failed };
}

export function getAllActiveManagerStats(): Array<{
  userId: string;
  status: BotConnectionStatus;
  botPhone: string | null;
}> {
  return Array.from(managerPool.values()).map((m) => {
    const st = m.getState();
    return {
      userId: m.userId,
      status: st.status,
      botPhone: st.botPhone,
    };
  });
}

export const whatsappManager = getWhatsAppManager(DEFAULT_TENANT_ID);

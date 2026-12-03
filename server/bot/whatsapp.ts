import { Boom } from '@hapi/boom';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  proto,
  useMultiFileAuthState,
  type AnyMessageContent,
  type CacheStore,
  type WAMessage,
  type WASocket,
} from '@whiskeysockets/baileys';
import crypto from 'crypto';
import fs from 'fs';
import NodeCache from 'node-cache';
import path from 'path';
import pino from 'pino';
import QRCode from 'qrcode';
import { geminiService } from '../ai/gemini.ts';
import {
  DEFAULT_TENANT_ID,
  getConfigStore,
  sanitizeTenantId,
  type ConfigStore,
} from '../config/store.ts';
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
import { commandRegistry, type CommandContext } from './commandRegistry.ts';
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
  if (content.buttonsResponseMessage?.selectedDisplayText) {
    return content.buttonsResponseMessage.selectedDisplayText;
  }
  if (content.listResponseMessage?.title) {
    return content.listResponseMessage.title;
  }
  return '';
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
  private autoReactConfig: { enabled: boolean; emojis: string[]; keyword: string } = {
    enabled: false,
    emojis: ['🔥', '⚡', '❤️', '😂', '🚀'],
    keyword: '',
  };
  private autoApproveInterval: NodeJS.Timeout | null = null;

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
    const snapshot = this.getState();
    for (const listener of this.stateListeners) {
      try {
        listener(snapshot);
      } catch {
        // Ignore socket listener errors
      }
    }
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
    try {
      const credsPath = path.join(this.authDir, 'creds.json');
      if (!fs.existsSync(credsPath)) return false;
      const raw = fs.readFileSync(credsPath, 'utf8');
      const creds = JSON.parse(raw) as { registered?: boolean; me?: { id?: string } };
      return Boolean(creds.registered === true && creds.me?.id);
    } catch {
      return false;
    }
  }

  private clearAuthDirectory(): void {
    try {
      if (fs.existsSync(this.authDir)) {
        fs.rmSync(this.authDir, { recursive: true, force: true });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.addLog('error', 'error', `Failed to clear session folder: ${msg}`);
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
      activeAiContextsCount: geminiService.getActiveContextCount(),
      totalCommandsCount: commandRegistry.count(),
      vaultCount: this.store.getVaultItems().length,
      geminiConfigured: geminiService.isConfigured(),
      config: this.store.getConfig(),
      stats: this.store.getStats(),
    };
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
        current.ev.removeAllListeners('group-participants.update');
        await current.end(endError);
      } catch {
        // Ignore teardown error
      }
    }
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
      const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
      const isRegistered = Boolean(state.creds.registered && state.creds.me?.id);
      const usePairingBrowser = Boolean(options?.forPairing) || !isRegistered;

      let version: [number, number, number] | undefined;
      try {
        const latest = await fetchLatestBaileysVersion();
        version = latest.version;
      } catch {
        version = undefined;
      }

      await this.teardownSocket(undefined);
      this.isConnecting = true;

      const sock = makeWASocket({
        ...(version ? { version } : {}),
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, silentLogger),
        },
        logger: silentLogger,
        // Use desktop Chrome during pairing handshake; keep Android Chrome strictly for registered bot socket (fixes late-2026 view-once)
        browser: usePairingBrowser
          ? Browsers.ubuntu('Chrome')
          : Browsers.android('Chrome'),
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
          this.emitState();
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

          if (this.manualDisconnect) {
            this.status = 'disconnected';
            this.connectedAt = null;
            this.lastDisconnectReason = 'Disconnected by user';
            this.emitState();
            return;
          }

          const isLoggedOut =
            statusCode === DisconnectReason.loggedOut || statusCode === 401;
          const isRestartRequired =
            statusCode === DisconnectReason.restartRequired || statusCode === 515;

          if (isLoggedOut) {
            this.clearAuthDirectory();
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
              : Math.min(30_000, 1500 * Math.pow(2, this.reconnectAttempt - 1));
            this.status = 'reconnecting';
            this.connectedAt = null;
            this.lastDisconnectReason = `${reasonMessage}${statusCode ? ` (code ${statusCode})` : ''}`;
            this.addLog(
              'connection',
              'warn',
              `${isRestartRequired ? 'Completing Multi-Device handshake restart' : `Connection interrupted (${this.lastDisconnectReason})`}. Reconnecting in ${Math.round(delayMs / 1000)}s...`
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
        if (event.type !== 'notify') {
          for (const msg of event.messages) {
            this.cacheSyncedMessage(msg);
          }
          return;
        }
        for (const msg of event.messages) {
          void this.handleIncomingMessage(sock, msg).catch((err) => {
            const errMsg = err instanceof Error ? err.message : String(err);
            this.addLog('error', 'error', `Message handler error: ${errMsg}`);
          });
        }
      });

      sock.ev.on('group-participants.update', async (update) => {
        if (!this.store.getConfig().autoApproveMembers || this.sock !== sock) return;
        if (update.action === 'add') {
          try {
            const reqs = await sock.groupRequestParticipantsList(update.id);
            if (reqs && reqs.length > 0) {
              const jids = reqs.map((p: any) => p.jid).filter(Boolean);
              if (jids.length > 0) {
                await sock.groupRequestParticipantsUpdate(update.id, jids, 'approve');
                this.addLog('autoapprove', 'success', `Auto-approved ${jids.length} member(s) in group ${update.id}`);
              }
            }
          } catch {
            // Not admin
          }
        }
      });

      sock.ev.on('messaging-history.set', ({ messages }) => {
        for (const msg of messages) {
          this.cacheSyncedMessage(msg);
        }
      });

      sock.ev.on('messages.update', async (updates) => {
        for (const item of updates) {
          if (item.update?.message && item.key) {
            const fakeMsg = {
              key: item.key,
              message: item.update.message,
            } as WAMessage;
            this.cacheSyncedMessage(fakeMsg);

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

    // Start from a fresh auth directory for reliable pairing
    await this.teardownSocket(undefined);
    this.clearAuthDirectory();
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
      this.clearAuthDirectory();
      this.addLog('error', 'error', `Pairing request failed: ${msg}`);
      this.emitState();
      throw new Error(msg);
    }
  }

  async requestQrCode(): Promise<string> {
    this.manualDisconnect = false;
    this.clearReconnectTimer();
    await this.teardownSocket(undefined);
    this.clearAuthDirectory();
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
      this.clearAuthDirectory();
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
    const sent = await sock.sendMessage(
      jid,
      content,
      quoted ? { quoted } : undefined
    );
    if (sent?.key?.id) {
      this.sentMessageIds.add(sent.key.id);
      if (this.sentMessageIds.size > 500) {
        const first = this.sentMessageIds.values().next().value;
        if (first) this.sentMessageIds.delete(first);
      }
    }
    this.store.incrementMessageSent();
    this.emitState();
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

    const targets = this.store.getKnownChats();
    let sent = 0;
    let failed = 0;
    const config = this.store.getConfig();
    const formatted = `*${config.botName} Broadcast*\n\n${cleanText}`;

    for (const jid of targets) {
      try {
        await this.sendSafeMessage(this.sock, jid, { text: formatted });
        sent += 1;
      } catch {
        failed += 1;
      }
      await new Promise((resolve) => setTimeout(resolve, 350));
    }

    return { total: targets.length, sent, failed };
  }

  async executeDashboardCommand(rawInput: string): Promise<{
    commandName: string;
    outputs: string[];
    durationMs: number;
    media?: CommandMediaAttachment;
  }> {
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
          outputs.push(content.text);
        } else if ('caption' in content && content.caption) {
          outputs.push(content.caption);
        } else if ('image' in content && !attachedMedia) {
          outputs.push('[Generated image attachment ready for WhatsApp dispatch]');
        }
      },
      sendOwnerDm: async () => false,
      attachMedia: (media) => {
        attachedMedia = media;
      },
      getRuntimeState: () => this.getState(),
      getKnownChats: () => this.store.getKnownChats(),
      lookupCachedMessage: (id) => this.rawMessagesCache.get(id),
      broadcastMessage: (bText) => this.broadcastMessage(bText),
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

    const text = extractMessageText(msg).trim();
    if (!text) return;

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
      this.emitState();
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
        prefix,
        commandName: command.name,
        args,
        rawArgs,
        receivedAtMs,
        config,
        reply,
        sendToChat: (targetJid, content, quoted) =>
          this.sendSafeMessage(sock, targetJid, content, quoted),
        sendOwnerDm: (content) => this.sendOwnerDm(content),
        getRuntimeState: () => this.getState(),
        getKnownChats: () => this.store.getKnownChats(),
        lookupCachedMessage: (id) => this.rawMessagesCache.get(id),
        isWithheldViewOnce: (id) => this.withheldViewOnceIds.has(id),
        broadcastMessage: (bText) => this.broadcastMessage(bText),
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
        this.emitState();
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
      await sock.sendPresenceUpdate('composing', chatJid);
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
      await sock.sendPresenceUpdate('paused', chatJid).catch(() => {});
    }
  }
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
  const discovered = new Set<string>([DEFAULT_TENANT_ID]);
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

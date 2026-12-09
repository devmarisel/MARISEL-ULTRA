import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db, isCloudSqlConfigured } from '../../src/db/index.ts';
import { whatsappTenantStates } from '../../src/db/schema.ts';
import type {
  BotConfig,
  BotStats,
  SupportedAiModel,
  ViewOnceVaultItem,
} from '../types.ts';

const ROOT_DATA_DIR = path.resolve(process.cwd(), 'data');
const TENANTS_DIR = path.join(ROOT_DATA_DIR, 'tenants');
const MAX_VAULT_ITEMS = 100;
const MAX_RAW_KEY_ITEMS = 250;
export const DEFAULT_TENANT_ID = 'admin_super_1';

export interface RawViewOnceKeyRecord {
  messageId: string;
  timestamp: string;
  chatJid: string;
  senderPhone: string;
  mediaType: 'image' | 'video' | 'audio' | 'document';
  mimetype: string;
  caption: string;
  ptt: boolean;
  fileName?: string;
  mediaKeyBase64: string;
  fileSha256Base64?: string;
  fileEncSha256Base64?: string;
  directPath?: string;
  url?: string;
  participant?: string;
  fromMe?: boolean;
  isEphemeral?: boolean;
  ephemeralExpiration?: number;
  validatedKeyLength?: number;
  status?: 'captured' | 'corrupted' | 'decrypted';
}

const SUPPORTED_MODELS: ReadonlyArray<SupportedAiModel> = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
];

export function sanitizeTenantId(userId?: string | null): string {
  const cleaned = String(userId || DEFAULT_TENANT_ID)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned || DEFAULT_TENANT_ID;
}

function defaultConfig(isDefaultAdmin: boolean): BotConfig {
  const envPrefix = (process.env.BOT_PREFIX || '.').trim().slice(0, 3) || '.';
  const envOwner = isDefaultAdmin ? (process.env.OWNER_NUMBER || '').replace(/\D/g, '') : '';
  return {
    botName: 'MARISEL-X ULTRA',
    developer: 'MARISEL DEV',
    prefix: envPrefix,
    ownerNumber: envOwner,
    ownerName: isDefaultAdmin ? 'MARISEL DEV' : 'Account Owner',
    repoUrl: 'https://github.com/marisel-dev/marisel-x-ultra',
    autoReconnect: true,
    antiSpamCooldownSec: 2,
    antiSpamMaxPerMinute: 25,
    menuImageEnabled: true,
    aiEnabled: true,
    aiModel: 'gemini-4-hydrogen',
    aiPersonality:
      'You are MARISEL-X ULTRA, a sharp, helpful, and reliable WhatsApp Multi-Device assistant engineered by MARISEL DEV. Assist directly with educational, technical, coding, productivity, and general user questions clearly and concisely for mobile WhatsApp screens.',
    aiChatbotGlobal: false,
    autoViewOnce: true,
    autoViewOnceForward: true,
    autoViewOnceRevealInChat: true,
    antiDelete: true,
    autoStatusView: false,
    antiLinkEnabled: false,
    autoApproveMembers: false,
    antiBugShield: true,
    autoBlockBugSenders: false,
    antiBanProtection: true,
    humanizedDelays: true,
    safePacingDelayMs: 750,
  };
}

function defaultStats(): BotStats {
  return {
    messagesReceived: 0,
    messagesSent: 0,
    commandsUsed: 0,
    aiReplies: 0,
    viewOnceRecovered: 0,
    deletedRecovered: 0,
    crashPayloadsBlocked: 0,
    antiBanDelaysApplied: 0,
    commandUsageByName: {},
  };
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function writeJsonFile(dataDir: string, vaultDir: string, filePath: string, value: unknown): void {
  ensureDir(dataDir);
  ensureDir(vaultDir);
  const tempFile = `${filePath}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tempFile, filePath);
}

const pendingDebouncedWrites = new Map<string, { timer: NodeJS.Timeout; flush: () => void }>();

function scheduleJsonWrite(
  dataDir: string,
  vaultDir: string,
  filePath: string,
  getValue: () => unknown,
  delayMs = 1200
): void {
  const existing = pendingDebouncedWrites.get(filePath);
  if (existing) {
    return;
  }
  const flush = () => {
    const entry = pendingDebouncedWrites.get(filePath);
    if (entry) {
      clearTimeout(entry.timer);
      pendingDebouncedWrites.delete(filePath);
    }
    try {
      ensureDir(dataDir);
      ensureDir(vaultDir);
      const serialized = JSON.stringify(getValue(), null, 2);
      const tempFile = `${filePath}.tmp`;
      fs.promises
        .writeFile(tempFile, serialized, 'utf8')
        .then(() => fs.promises.rename(tempFile, filePath))
        .catch(() => {});
    } catch {
      // Ignore background flush error
    }
  };

  const timer = setTimeout(flush, delayMs);
  if (typeof timer.unref === 'function') timer.unref();
  pendingDebouncedWrites.set(filePath, { timer, flush });
}

function flushAllPendingWritesSync(): void {
  for (const [filePath, entry] of pendingDebouncedWrites.entries()) {
    clearTimeout(entry.timer);
    pendingDebouncedWrites.delete(filePath);
    entry.flush();
  }
}

const pendingDbTenantSyncs = new Map<string, { timer: NodeJS.Timeout; flush: () => Promise<void> }>();

function scheduleDbTenantSync(tenantId: string, flushFn: () => Promise<void>, delayMs = 1500): void {
  if (!isCloudSqlConfigured()) return;
  if (pendingDbTenantSyncs.has(tenantId)) return;
  const run = async () => {
    const entry = pendingDbTenantSyncs.get(tenantId);
    if (entry) {
      clearTimeout(entry.timer);
      pendingDbTenantSyncs.delete(tenantId);
    }
    try {
      await flushFn();
    } catch {
      // Ignore background DB sync warning
    }
  };
  const timer = setTimeout(() => {
    void run();
  }, delayMs);
  if (typeof timer.unref === 'function') timer.unref();
  pendingDbTenantSyncs.set(tenantId, { timer, flush: run });
}

export async function flushAllConfigWrites(): Promise<void> {
  flushAllPendingWritesSync();
  const tasks: Promise<void>[] = [];
  for (const [, entry] of pendingDbTenantSyncs.entries()) {
    clearTimeout(entry.timer);
    tasks.push(entry.flush());
  }
  pendingDbTenantSyncs.clear();
  await Promise.allSettled(tasks);
}

process.once('beforeExit', flushAllPendingWritesSync);

export class ConfigStore {
  readonly tenantId: string;
  private readonly dataDir: string;
  private readonly configFile: string;
  private readonly statsFile: string;
  private readonly chatsFile: string;
  private readonly chatbotChatsFile: string;
  private readonly vaultDir: string;
  private readonly vaultIndexFile: string;
  private readonly rawKeysFile: string;

  private config: BotConfig;
  private stats: BotStats;
  private knownChats: Set<string>;
  private chatbotEnabledChats: Set<string>;
  private vaultItems: ViewOnceVaultItem[];
  private rawKeyItems: RawViewOnceKeyRecord[];

  constructor(userId: string = DEFAULT_TENANT_ID) {
    this.tenantId = sanitizeTenantId(userId);
    const isDefaultAdmin = this.tenantId === DEFAULT_TENANT_ID;
    this.dataDir = isDefaultAdmin
      ? ROOT_DATA_DIR
      : path.join(TENANTS_DIR, this.tenantId);

    this.configFile = path.join(this.dataDir, 'bot-config.json');
    this.statsFile = path.join(this.dataDir, 'bot-stats.json');
    this.chatsFile = path.join(this.dataDir, 'known-chats.json');
    this.chatbotChatsFile = path.join(this.dataDir, 'chatbot-chats.json');
    this.vaultDir = path.join(this.dataDir, 'viewonce-vault');
    this.vaultIndexFile = path.join(this.dataDir, 'viewonce-index.json');
    this.rawKeysFile = path.join(this.dataDir, 'viewonce-keys.json');

    ensureDir(this.dataDir);
    ensureDir(this.vaultDir);

    const savedConfig = readJsonFile<Partial<BotConfig>>(this.configFile, {});
    const merged = { ...defaultConfig(isDefaultAdmin), ...savedConfig };
    if (!SUPPORTED_MODELS.includes(merged.aiModel)) {
      merged.aiModel = 'gemini-4-hydrogen';
    }
    this.config = merged;
    writeJsonFile(this.dataDir, this.vaultDir, this.configFile, this.config);

    const savedStats = readJsonFile<Partial<BotStats>>(this.statsFile, {});
    this.stats = {
      ...defaultStats(),
      ...savedStats,
      commandUsageByName: { ...(savedStats.commandUsageByName || {}) },
    };

    const savedChats = readJsonFile<string[]>(this.chatsFile, []);
    this.knownChats = new Set(Array.isArray(savedChats) ? savedChats : []);

    const savedChatbotChats = readJsonFile<string[]>(this.chatbotChatsFile, []);
    this.chatbotEnabledChats = new Set(
      Array.isArray(savedChatbotChats) ? savedChatbotChats : []
    );

    const savedVault = readJsonFile<ViewOnceVaultItem[]>(this.vaultIndexFile, []);
    this.vaultItems = Array.isArray(savedVault) ? savedVault : [];

    const savedRawKeys = readJsonFile<RawViewOnceKeyRecord[]>(this.rawKeysFile, []);
    this.rawKeyItems = Array.isArray(savedRawKeys) ? savedRawKeys : [];
  }

  private queueDbSync(immediate = false): void {
    const payload = () =>
      db
        .insert(whatsappTenantStates)
        .values({
          tenantId: this.tenantId,
          configJson: JSON.stringify(this.config),
          knownChatsJson: JSON.stringify(Array.from(this.knownChats)),
          chatbotChatsJson: JSON.stringify(Array.from(this.chatbotEnabledChats)),
          statsJson: JSON.stringify(this.stats),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: whatsappTenantStates.tenantId,
          set: {
            configJson: JSON.stringify(this.config),
            knownChatsJson: JSON.stringify(Array.from(this.knownChats)),
            chatbotChatsJson: JSON.stringify(Array.from(this.chatbotEnabledChats)),
            statsJson: JSON.stringify(this.stats),
            updatedAt: new Date(),
          },
        })
        .then(() => undefined);

    if (immediate) {
      if (isCloudSqlConfigured()) {
        void payload().catch(() => {});
      }
      return;
    }
    scheduleDbTenantSync(this.tenantId, payload);
  }

  hydrateFromDbRow(row: {
    configJson?: string | null;
    knownChatsJson?: string | null;
    chatbotChatsJson?: string | null;
    statsJson?: string | null;
  }): void {
    const isDefaultAdmin = this.tenantId === DEFAULT_TENANT_ID;
    if (row.configJson) {
      try {
        const parsed = JSON.parse(row.configJson) as Partial<BotConfig>;
        const merged = { ...defaultConfig(isDefaultAdmin), ...parsed };
        if (!SUPPORTED_MODELS.includes(merged.aiModel)) {
          merged.aiModel = 'gemini-4-hydrogen';
        }
        this.config = merged;
        writeJsonFile(this.dataDir, this.vaultDir, this.configFile, this.config);
      } catch {
        // Ignore malformed DB config JSON
      }
    }
    if (row.knownChatsJson) {
      try {
        const chats = JSON.parse(row.knownChatsJson) as string[];
        if (Array.isArray(chats)) {
          for (const c of chats) this.knownChats.add(c);
          scheduleJsonWrite(this.dataDir, this.vaultDir, this.chatsFile, () => Array.from(this.knownChats));
        }
      } catch {
        // Ignore
      }
    }
    if (row.chatbotChatsJson) {
      try {
        const cChats = JSON.parse(row.chatbotChatsJson) as string[];
        if (Array.isArray(cChats)) {
          for (const c of cChats) this.chatbotEnabledChats.add(c);
        }
      } catch {
        // Ignore
      }
    }
    if (row.statsJson) {
      try {
        const parsedStats = JSON.parse(row.statsJson) as Partial<BotStats>;
        this.stats = {
          ...defaultStats(),
          ...parsedStats,
          commandUsageByName: { ...(parsedStats.commandUsageByName || {}) },
        };
      } catch {
        // Ignore
      }
    }
  }

  getConfig(): BotConfig {
    return { ...this.config };
  }

  updateConfig(patch: Partial<BotConfig>): BotConfig {
    const next = { ...this.config };

    if (typeof patch.botName === 'string') {
      const cleanName = patch.botName.trim();
      if (cleanName && cleanName.length <= 48) {
        next.botName = cleanName;
      }
    }

    if (typeof patch.prefix === 'string') {
      const cleaned = patch.prefix.trim();
      if (cleaned.length < 1 || cleaned.length > 3 || /\s/.test(cleaned)) {
        throw new Error('Prefix must be 1 to 3 non-whitespace characters.');
      }
      next.prefix = cleaned;
    }

    if (typeof patch.ownerNumber === 'string') {
      const digits = patch.ownerNumber.replace(/\D/g, '');
      if (digits.length > 0 && (digits.length < 7 || digits.length > 15)) {
        throw new Error('Owner number must be 7 to 15 digits with country code.');
      }
      next.ownerNumber = digits;
    }

    if (typeof patch.ownerName === 'string') {
      const name = patch.ownerName.trim();
      if (!name || name.length > 48) {
        throw new Error('Owner name must be 1 to 48 characters.');
      }
      next.ownerName = name;
    }

    if (typeof patch.repoUrl === 'string') {
      const urlStr = patch.repoUrl.trim();
      if (urlStr) {
        let parsed: URL;
        try {
          parsed = new URL(urlStr);
        } catch {
          throw new Error('Repository URL must be a valid http or https URL.');
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('Repository URL must use http or https.');
        }
        next.repoUrl = parsed.toString();
      }
    }

    const booleanKeys: Array<
      keyof Pick<
        BotConfig,
        | 'autoReconnect'
        | 'menuImageEnabled'
        | 'aiEnabled'
        | 'aiChatbotGlobal'
        | 'autoViewOnce'
        | 'autoViewOnceForward'
        | 'autoViewOnceRevealInChat'
        | 'antiDelete'
        | 'autoStatusView'
        | 'antiLinkEnabled'
        | 'autoApproveMembers'
        | 'antiBugShield'
        | 'autoBlockBugSenders'
        | 'antiBanProtection'
        | 'humanizedDelays'
      >
    > = [
      'autoReconnect',
      'menuImageEnabled',
      'aiEnabled',
      'aiChatbotGlobal',
      'autoViewOnce',
      'autoViewOnceForward',
      'autoViewOnceRevealInChat',
      'antiDelete',
      'autoStatusView',
      'antiLinkEnabled',
      'autoApproveMembers',
      'antiBugShield',
      'autoBlockBugSenders',
      'antiBanProtection',
      'humanizedDelays',
    ];

    for (const key of booleanKeys) {
      if (typeof patch[key] === 'boolean') {
        next[key] = patch[key] as boolean;
      }
    }

    if (typeof patch.safePacingDelayMs === 'number') {
      const val = Math.round(patch.safePacingDelayMs);
      if (val >= 250 && val <= 5000) {
        next.safePacingDelayMs = val;
      }
    }

    if (typeof patch.antiSpamCooldownSec === 'number') {
      const val = Math.round(patch.antiSpamCooldownSec);
      if (val < 0 || val > 60) {
        throw new Error('Anti-spam cooldown must be between 0 and 60 seconds.');
      }
      next.antiSpamCooldownSec = val;
    }

    if (typeof patch.antiSpamMaxPerMinute === 'number') {
      const val = Math.round(patch.antiSpamMaxPerMinute);
      if (val < 3 || val > 120) {
        throw new Error('Anti-spam max commands/min must be between 3 and 120.');
      }
      next.antiSpamMaxPerMinute = val;
    }

    if (typeof patch.aiModel === 'string') {
      if (!SUPPORTED_MODELS.includes(patch.aiModel as SupportedAiModel)) {
        throw new Error('Unsupported Gemini model selected.');
      }
      next.aiModel = patch.aiModel as SupportedAiModel;
    }

    if (typeof patch.aiPersonality === 'string') {
      const p = patch.aiPersonality.trim();
      if (p.length < 5 || p.length > 1500) {
        throw new Error('AI personality must be between 5 and 1500 characters.');
      }
      next.aiPersonality = p;
    }

    if (typeof patch.menuStyle === 'string') {
      const s = patch.menuStyle.trim().toLowerCase();
      if (['ultra', 'matrix', 'minimal', 'aesthetic'].includes(s)) {
        next.menuStyle = s as any;
      }
    }

    this.config = next;
    writeJsonFile(this.dataDir, this.vaultDir, this.configFile, this.config);
    this.queueDbSync(true);
    return this.getConfig();
  }

  getStats(): BotStats {
    return {
      ...this.stats,
      commandUsageByName: { ...this.stats.commandUsageByName },
    };
  }

  incrementMessageReceived(): void {
    this.stats.messagesReceived += 1;
    scheduleJsonWrite(this.dataDir, this.vaultDir, this.statsFile, () => this.stats);
    this.queueDbSync();
  }

  incrementMessageSent(): void {
    this.stats.messagesSent += 1;
    scheduleJsonWrite(this.dataDir, this.vaultDir, this.statsFile, () => this.stats);
    this.queueDbSync();
  }

  incrementCommandUsed(commandName: string): void {
    this.stats.commandsUsed += 1;
    this.stats.commandUsageByName[commandName] =
      (this.stats.commandUsageByName[commandName] || 0) + 1;
    scheduleJsonWrite(this.dataDir, this.vaultDir, this.statsFile, () => this.stats);
    this.queueDbSync();
  }

  incrementAiReply(): void {
    this.stats.aiReplies += 1;
    scheduleJsonWrite(this.dataDir, this.vaultDir, this.statsFile, () => this.stats);
    this.queueDbSync();
  }

  incrementViewOnceRecovered(): void {
    this.stats.viewOnceRecovered += 1;
    scheduleJsonWrite(this.dataDir, this.vaultDir, this.statsFile, () => this.stats);
    this.queueDbSync();
  }

  incrementDeletedRecovered(): void {
    this.stats.deletedRecovered += 1;
    scheduleJsonWrite(this.dataDir, this.vaultDir, this.statsFile, () => this.stats);
    this.queueDbSync();
  }

  incrementCrashPayloadsBlocked(): void {
    this.stats.crashPayloadsBlocked = (this.stats.crashPayloadsBlocked || 0) + 1;
    scheduleJsonWrite(this.dataDir, this.vaultDir, this.statsFile, () => this.stats);
    this.queueDbSync();
  }

  incrementAntiBanDelaysApplied(): void {
    this.stats.antiBanDelaysApplied = (this.stats.antiBanDelaysApplied || 0) + 1;
    scheduleJsonWrite(this.dataDir, this.vaultDir, this.statsFile, () => this.stats);
    this.queueDbSync();
  }

  recordKnownChat(jid: string): void {
    if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) {
      return;
    }
    if (!this.knownChats.has(jid)) {
      this.knownChats.add(jid);
      scheduleJsonWrite(this.dataDir, this.vaultDir, this.chatsFile, () => Array.from(this.knownChats));
      this.queueDbSync();
    }
  }

  getKnownChats(): string[] {
    return Array.from(this.knownChats);
  }

  isChatbotEnabledForChat(jid: string, isGroup = false): boolean {
    if (!isGroup && this.config.aiChatbotGlobal) return true;
    return this.chatbotEnabledChats.has(jid);
  }

  setChatbotForChat(jid: string, enabled: boolean): void {
    if (enabled) {
      this.chatbotEnabledChats.add(jid);
    } else {
      this.chatbotEnabledChats.delete(jid);
    }
    writeJsonFile(
      this.dataDir,
      this.vaultDir,
      this.chatbotChatsFile,
      Array.from(this.chatbotEnabledChats)
    );
    this.queueDbSync(true);
  }

  saveVaultItem(params: {
    messageId?: string;
    chatJid: string;
    senderPhone: string;
    senderName: string;
    mediaType: 'image' | 'video' | 'audio' | 'document';
    mimetype: string;
    ptt?: boolean;
    caption: string;
    buffer: Buffer;
  }): ViewOnceVaultItem {
    ensureDir(this.vaultDir);
    if (params.messageId) {
      const existing = this.vaultItems.find(
        (v) => v.messageId && v.messageId === params.messageId
      );
      if (existing) return existing;
    }

    const id = crypto.randomUUID();
    const ext =
      params.mediaType === 'image'
        ? params.mimetype.includes('png')
          ? 'png'
          : 'jpg'
        : params.mediaType === 'video'
          ? 'mp4'
          : params.mediaType === 'audio'
            ? 'ogg'
            : params.mimetype.includes('pdf')
              ? 'pdf'
              : 'bin';
    const filename = `${id}.${ext}`;
    const filePath = path.join(this.vaultDir, filename);
    fs.writeFileSync(filePath, params.buffer);

    const item: ViewOnceVaultItem = {
      id,
      ...(params.messageId ? { messageId: params.messageId } : {}),
      timestamp: new Date().toISOString(),
      chatJid: params.chatJid,
      senderPhone: params.senderPhone,
      senderName: params.senderName,
      mediaType: params.mediaType,
      mimetype: params.mimetype,
      ...(typeof params.ptt === 'boolean' ? { ptt: params.ptt } : {}),
      caption: params.caption,
      sizeBytes: params.buffer.length,
      filename,
    };

    this.vaultItems.unshift(item);
    while (this.vaultItems.length > MAX_VAULT_ITEMS) {
      const removed = this.vaultItems.pop();
      if (removed) {
        const oldPath = path.resolve(this.vaultDir, path.basename(removed.filename));
        if (oldPath.startsWith(this.vaultDir + path.sep) && fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }
    }

    writeJsonFile(this.dataDir, this.vaultDir, this.vaultIndexFile, this.vaultItems);
    return item;
  }

  getVaultItems(): ViewOnceVaultItem[] {
    return [...this.vaultItems];
  }

  getVaultFile(id: string): { item: ViewOnceVaultItem; filePath: string } | null {
    const item = this.vaultItems.find((v) => v.id === id);
    if (!item) return null;
    const resolved = path.resolve(this.vaultDir, path.basename(item.filename));
    if (!resolved.startsWith(this.vaultDir + path.sep) || !fs.existsSync(resolved)) {
      return null;
    }
    return { item, filePath: resolved };
  }

  getVaultFileByMessageId(
    messageId: string
  ): { item: ViewOnceVaultItem; filePath: string } | null {
    const item = this.vaultItems.find((v) => v.messageId === messageId);
    if (!item) return null;
    return this.getVaultFile(item.id);
  }

  deleteVaultItem(id: string): boolean {
    const idx = this.vaultItems.findIndex((v) => v.id === id);
    if (idx === -1) return false;
    const [removed] = this.vaultItems.splice(idx, 1);
    const resolved = path.resolve(this.vaultDir, path.basename(removed.filename));
    if (resolved.startsWith(this.vaultDir + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    writeJsonFile(this.dataDir, this.vaultDir, this.vaultIndexFile, this.vaultItems);
    return true;
  }

  clearVault(): number {
    const count = this.vaultItems.length;
    for (const item of this.vaultItems) {
      const resolved = path.resolve(this.vaultDir, path.basename(item.filename));
      if (resolved.startsWith(this.vaultDir + path.sep) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    }
    this.vaultItems = [];
    writeJsonFile(this.dataDir, this.vaultDir, this.vaultIndexFile, []);
    return count;
  }

  saveRawViewOnceMeta(record: RawViewOnceKeyRecord): void {
    if (!record.messageId || !record.mediaKeyBase64) return;
    const idx = this.rawKeyItems.findIndex((r) => r.messageId === record.messageId);
    if (idx !== -1) {
      this.rawKeyItems[idx] = record;
    } else {
      this.rawKeyItems.unshift(record);
      if (this.rawKeyItems.length > MAX_RAW_KEY_ITEMS) {
        this.rawKeyItems.length = MAX_RAW_KEY_ITEMS;
      }
    }
    scheduleJsonWrite(this.dataDir, this.vaultDir, this.rawKeysFile, () => this.rawKeyItems);
  }

  getRawViewOnceMeta(messageId: string): RawViewOnceKeyRecord | null {
    return this.rawKeyItems.find((r) => r.messageId === messageId) || null;
  }
}

const tenantStores = new Map<string, ConfigStore>();

export function getConfigStore(userId?: string | null): ConfigStore {
  const tid = sanitizeTenantId(userId);
  let store = tenantStores.get(tid);
  if (!store) {
    store = new ConfigStore(tid);
    tenantStores.set(tid, store);
  }
  return store;
}

export async function hydrateAllConfigStoresFromDb(): Promise<void> {
  if (!isCloudSqlConfigured()) return;
  try {
    const rows = await db.select().from(whatsappTenantStates);
    for (const row of rows) {
      const store = getConfigStore(row.tenantId);
      store.hydrateFromDbRow(row);
    }
  } catch (err) {
    console.error('[ConfigStore] Cloud SQL hydrate warning:', err);
  }
}

export const configStore = getConfigStore(DEFAULT_TENANT_ID);

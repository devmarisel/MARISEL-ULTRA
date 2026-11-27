import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  BotConfig,
  BotStats,
  SupportedAiModel,
  ViewOnceVaultItem,
} from '../types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'bot-config.json');
const STATS_FILE = path.join(DATA_DIR, 'bot-stats.json');
const CHATS_FILE = path.join(DATA_DIR, 'known-chats.json');
const CHATBOT_CHATS_FILE = path.join(DATA_DIR, 'chatbot-chats.json');
const VAULT_DIR = path.join(DATA_DIR, 'viewonce-vault');
const VAULT_INDEX_FILE = path.join(DATA_DIR, 'viewonce-index.json');
const RAW_KEYS_FILE = path.join(DATA_DIR, 'viewonce-keys.json');
const MAX_VAULT_ITEMS = 40;
const MAX_RAW_KEY_ITEMS = 60;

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
}

const SUPPORTED_MODELS: ReadonlyArray<SupportedAiModel> = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
];

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(VAULT_DIR)) {
    fs.mkdirSync(VAULT_DIR, { recursive: true });
  }
}

function defaultConfig(): BotConfig {
  const envPrefix = (process.env.BOT_PREFIX || '.').trim().slice(0, 3) || '.';
  const envOwner = (process.env.OWNER_NUMBER || '').replace(/\D/g, '');
  return {
    botName: 'MARISEL-X ULTRA',
    developer: 'MARISEL DEV',
    prefix: envPrefix,
    ownerNumber: envOwner,
    ownerName: 'MARISEL DEV',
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
    antiDelete: true,
    autoStatusView: false,
    antiLinkEnabled: false,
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

function writeJsonFile(filePath: string, value: unknown): void {
  ensureDataDir();
  const tempFile = `${filePath}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tempFile, filePath);
}

class ConfigStore {
  private config: BotConfig;
  private stats: BotStats;
  private knownChats: Set<string>;
  private chatbotEnabledChats: Set<string>;
  private vaultItems: ViewOnceVaultItem[];
  private rawKeyItems: RawViewOnceKeyRecord[];

  constructor() {
    ensureDataDir();
    const savedConfig = readJsonFile<Partial<BotConfig>>(CONFIG_FILE, {});
    const merged = { ...defaultConfig(), ...savedConfig };
    if (!SUPPORTED_MODELS.includes(merged.aiModel)) {
      merged.aiModel = 'gemini-4-hydrogen';
    }
    this.config = merged;
    writeJsonFile(CONFIG_FILE, this.config);

    const savedStats = readJsonFile<Partial<BotStats>>(STATS_FILE, {});
    this.stats = {
      ...defaultStats(),
      ...savedStats,
      commandUsageByName: { ...(savedStats.commandUsageByName || {}) },
    };

    const savedChats = readJsonFile<string[]>(CHATS_FILE, []);
    this.knownChats = new Set(Array.isArray(savedChats) ? savedChats : []);

    const savedChatbotChats = readJsonFile<string[]>(CHATBOT_CHATS_FILE, []);
    this.chatbotEnabledChats = new Set(
      Array.isArray(savedChatbotChats) ? savedChatbotChats : []
    );

    const savedVault = readJsonFile<ViewOnceVaultItem[]>(VAULT_INDEX_FILE, []);
    this.vaultItems = Array.isArray(savedVault) ? savedVault : [];

    const savedRawKeys = readJsonFile<RawViewOnceKeyRecord[]>(RAW_KEYS_FILE, []);
    this.rawKeyItems = Array.isArray(savedRawKeys) ? savedRawKeys : [];
  }

  getConfig(): BotConfig {
    return { ...this.config };
  }

  updateConfig(patch: Partial<BotConfig>): BotConfig {
    const next = { ...this.config };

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
        | 'antiDelete'
        | 'autoStatusView'
        | 'antiLinkEnabled'
      >
    > = [
      'autoReconnect',
      'menuImageEnabled',
      'aiEnabled',
      'aiChatbotGlobal',
      'autoViewOnce',
      'autoViewOnceForward',
      'antiDelete',
      'autoStatusView',
      'antiLinkEnabled',
    ];

    for (const key of booleanKeys) {
      if (typeof patch[key] === 'boolean') {
        next[key] = patch[key] as boolean;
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

    this.config = next;
    writeJsonFile(CONFIG_FILE, this.config);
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
    writeJsonFile(STATS_FILE, this.stats);
  }

  incrementMessageSent(): void {
    this.stats.messagesSent += 1;
    writeJsonFile(STATS_FILE, this.stats);
  }

  incrementCommandUsed(commandName: string): void {
    this.stats.commandsUsed += 1;
    this.stats.commandUsageByName[commandName] =
      (this.stats.commandUsageByName[commandName] || 0) + 1;
    writeJsonFile(STATS_FILE, this.stats);
  }

  incrementAiReply(): void {
    this.stats.aiReplies += 1;
    writeJsonFile(STATS_FILE, this.stats);
  }

  incrementViewOnceRecovered(): void {
    this.stats.viewOnceRecovered += 1;
    writeJsonFile(STATS_FILE, this.stats);
  }

  incrementDeletedRecovered(): void {
    this.stats.deletedRecovered += 1;
    writeJsonFile(STATS_FILE, this.stats);
  }

  recordKnownChat(jid: string): void {
    if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) {
      return;
    }
    if (!this.knownChats.has(jid)) {
      this.knownChats.add(jid);
      writeJsonFile(CHATS_FILE, Array.from(this.knownChats));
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
    writeJsonFile(CHATBOT_CHATS_FILE, Array.from(this.chatbotEnabledChats));
  }

  // View-Once Vault Persistence
  saveVaultItem(params: {
    messageId?: string;
    chatJid: string;
    senderPhone: string;
    senderName: string;
    mediaType: 'image' | 'video' | 'audio' | 'document';
    mimetype: string;
    caption: string;
    buffer: Buffer;
  }): ViewOnceVaultItem {
    ensureDataDir();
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
    const filePath = path.join(VAULT_DIR, filename);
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
      caption: params.caption,
      sizeBytes: params.buffer.length,
      filename,
    };

    this.vaultItems.unshift(item);
    while (this.vaultItems.length > MAX_VAULT_ITEMS) {
      const removed = this.vaultItems.pop();
      if (removed) {
        const oldPath = path.resolve(VAULT_DIR, path.basename(removed.filename));
        if (oldPath.startsWith(VAULT_DIR + path.sep) && fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }
    }

    writeJsonFile(VAULT_INDEX_FILE, this.vaultItems);
    return item;
  }

  getVaultItems(): ViewOnceVaultItem[] {
    return [...this.vaultItems];
  }

  getVaultFile(id: string): { item: ViewOnceVaultItem; filePath: string } | null {
    const item = this.vaultItems.find((v) => v.id === id);
    if (!item) return null;
    const resolved = path.resolve(VAULT_DIR, path.basename(item.filename));
    if (!resolved.startsWith(VAULT_DIR + path.sep) || !fs.existsSync(resolved)) {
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
    const resolved = path.resolve(VAULT_DIR, path.basename(removed.filename));
    if (resolved.startsWith(VAULT_DIR + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    writeJsonFile(VAULT_INDEX_FILE, this.vaultItems);
    return true;
  }

  clearVault(): number {
    const count = this.vaultItems.length;
    for (const item of this.vaultItems) {
      const resolved = path.resolve(VAULT_DIR, path.basename(item.filename));
      if (resolved.startsWith(VAULT_DIR + path.sep) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    }
    this.vaultItems = [];
    writeJsonFile(VAULT_INDEX_FILE, []);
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
    writeJsonFile(RAW_KEYS_FILE, this.rawKeyItems);
  }

  getRawViewOnceMeta(messageId: string): RawViewOnceKeyRecord | null {
    return this.rawKeyItems.find((r) => r.messageId === messageId) || null;
  }
}

export const configStore = new ConfigStore();

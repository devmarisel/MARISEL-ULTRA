export type BotConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'pairing_required'
  | 'connected'
  | 'reconnecting';

export type LogCategory =
  | 'connection'
  | 'command'
  | 'message'
  | 'ai'
  | 'viewonce'
  | 'security'
  | 'system'
  | 'error';

export type LogLevel = 'info' | 'warn' | 'error' | 'success';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  category: LogCategory;
  level: LogLevel;
  message: string;
  actor?: string;
}

export type SupportedAiModel = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export interface BotConfig {
  botName: string;
  developer: string;
  prefix: string;
  ownerNumber: string;
  ownerName: string;
  repoUrl: string;
  autoReconnect: boolean;
  antiSpamCooldownSec: number;
  antiSpamMaxPerMinute: number;
  menuImageEnabled: boolean;
  aiEnabled: boolean;
  aiModel: SupportedAiModel;
  aiPersonality: string;
  aiChatbotGlobal: boolean;
  autoViewOnce: boolean;
  autoViewOnceForward: boolean;
  antiDelete: boolean;
  autoStatusView: boolean;
  antiLinkEnabled: boolean;
}

export interface BotStats {
  messagesReceived: number;
  messagesSent: number;
  commandsUsed: number;
  aiReplies: number;
  viewOnceRecovered: number;
  deletedRecovered: number;
  commandUsageByName: Record<string, number>;
}

export interface ViewOnceVaultItem {
  id: string;
  timestamp: string;
  chatJid: string;
  senderPhone: string;
  senderName: string;
  mediaType: 'image' | 'video' | 'audio' | 'document';
  mimetype: string;
  caption: string;
  sizeBytes: number;
  filename: string;
}

export interface BotRuntimeState {
  status: BotConnectionStatus;
  hasSession: boolean;
  connectedAt: string | null;
  serverStartedAt: string;
  pairingCode: string | null;
  pairingPhoneNumber: string | null;
  pairingRequestedAt: string | null;
  botJid: string | null;
  botPhone: string | null;
  botPushName: string | null;
  lastError: string | null;
  lastDisconnectReason: string | null;
  reconnectAttempt: number;
  lastLatencyMs: number | null;
  knownChatsCount: number;
  activeAiContextsCount: number;
  totalCommandsCount: number;
  vaultCount: number;
  geminiConfigured: boolean;
  config: BotConfig;
  stats: BotStats;
}

export type CommandCategory =
  | 'General'
  | 'View-Once'
  | 'Music & Media'
  | 'Group'
  | 'AI'
  | 'Translate'
  | 'Developer'
  | 'Converters'
  | 'Math & Finance'
  | 'Web & Fun'
  | 'Owner';

export interface CommandItem {
  name: string;
  aliases?: string[];
  category: CommandCategory;
  description: string;
  usage: string;
  ownerOnly: boolean;
  cooldownSec: number;
  usageCount: number;
}

export interface AuthStatus {
  setupRequired: boolean;
  envManaged: boolean;
  authenticated: boolean;
}

export type DashboardTab =
  | 'overview'
  | 'pairing'
  | 'vault'
  | 'commands'
  | 'ai'
  | 'broadcast'
  | 'settings';

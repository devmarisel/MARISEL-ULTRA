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
  | 'error'
  | 'autoapprove';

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
export type MenuStyle = 'ultra' | 'matrix' | 'minimal' | 'aesthetic';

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
  menuStyle?: MenuStyle;
  aiEnabled: boolean;
  aiModel: SupportedAiModel;
  aiPersonality: string;
  aiChatbotGlobal: boolean;
  autoViewOnce: boolean;
  autoViewOnceForward: boolean;
  autoViewOnceRevealInChat: boolean;
  antiDelete: boolean;
  autoStatusView: boolean;
  antiLinkEnabled: boolean;
  autoApproveMembers: boolean;
  antiBugShield: boolean;
  autoBlockBugSenders: boolean;
  antiBanProtection: boolean;
  humanizedDelays: boolean;
  safePacingDelayMs: number;
}

export interface BotStats {
  messagesReceived: number;
  messagesSent: number;
  commandsUsed: number;
  aiReplies: number;
  viewOnceRecovered: number;
  deletedRecovered: number;
  crashPayloadsBlocked: number;
  antiBanDelaysApplied: number;
  commandUsageByName: Record<string, number>;
}

export interface ViewOnceVaultItem {
  id: string;
  messageId?: string;
  timestamp: string;
  chatJid: string;
  senderPhone: string;
  senderName: string;
  mediaType: 'image' | 'video' | 'audio' | 'document';
  mimetype: string;
  ptt?: boolean;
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
  qrCode?: string | null;
  qrCodeDataUrl?: string | null;
  botJid: string | null;
  botPhone: string | null;
  botPushName: string | null;
  lastError: string | null;
  lastDisconnectReason: string | null;
  reconnectAttempt: number;
  lastLatencyMs: number | null;
  knownChatsCount: number;
  pairedSelfChatsCount?: number;
  activeAiContextsCount: number;
  totalCommandsCount: number;
  vaultCount: number;
  geminiConfigured: boolean;
  batteryLevel?: number | null;
  phonePlugged?: boolean | null;
  devicePlatform?: string | null;
  config: BotConfig;
  stats: BotStats;
}

export type CommandCategory =
  | 'General'
  | 'View-Once'
  | 'Music & Media'
  | 'Automation & Plugins'
  | 'Cyber Security'
  | 'Group'
  | 'AI'
  | 'Developer'
  | 'Converters'
  | 'Math & Finance'
  | 'Web & Fun'
  | 'Owner';

export interface CommandDefinition {
  name: string;
  aliases?: string[];
  category: CommandCategory;
  description: string;
  usage: string;
  ownerOnly: boolean;
  cooldownSec: number;
}

export interface CommandMediaAttachment {
  type: 'audio' | 'image';
  url: string;
  downloadUrl?: string;
  title?: string;
  artist?: string;
  album?: string;
  coverUrl?: string;
  durationSec?: number;
  isFullTrack?: boolean;
  source?: string;
}


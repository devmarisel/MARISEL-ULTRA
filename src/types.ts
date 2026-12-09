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


export type SubscriptionPlan = 'trial' | 'pro' | 'unlimited';

export interface MaintenanceStatus {
  enabled: boolean;
  message: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AuthUserInfo {
  userId: string;
  email: string;
  role: 'admin' | 'user';
  plan?: SubscriptionPlan;
  trialStartedAt?: string;
  trialExpiresAt?: string | null;
  daysRemaining?: number;
  hoursRemaining?: number;
  isTrialExpired?: boolean;
}

export interface AuthStatus {
  authenticated: boolean;
  maintenance?: MaintenanceStatus;
  user: AuthUserInfo | null;
}

export type DashboardTab =
  | 'overview'
  | 'whatsapp-web'
  | 'appforge-cloud'
  | 'community-academy'
  | 'business-games-api'
  | 'pairing'
  | 'ultra-hub'
  | 'tools-studio'
  | 'music-studio'
  | 'movie-studio'
  | 'vault'
  | 'commands'
  | 'ai'
  | 'ai-sandbox'
  | 'scheduler'
  | 'integrations'
  | 'broadcast'
  | 'settings'
  | 'admin'
  | 'ai-dev-copilot'
  | 'dev-sandbox'
  | 'terms-rules';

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

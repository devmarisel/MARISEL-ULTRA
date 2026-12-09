import type { AnyMessageContent, WASocket, WAMessage } from '@whiskeysockets/baileys';
import type { ConfigStore } from '../config/store.ts';
import type {
  BotConfig,
  BotRuntimeState,
  CommandCategory,
  CommandDefinition,
  CommandMediaAttachment,
} from '../types.ts';

export interface InteractiveButtonPayload {
  title?: string;
  body: string;
  footer?: string;
  buttons: Array<{
    id: string;
    text: string;
  }>;
}

export interface CommandContext {
  userId?: string;
  store?: ConfigStore;
  sock: WASocket;
  msg: WAMessage;
  chatJid: string;
  senderJid: string;
  senderPhone: string;
  pushName: string;
  isGroup: boolean;
  isOwner: boolean;
  isPlatformAdmin?: boolean;
  prefix: string;
  commandName: string;
  args: string[];
  rawArgs: string;
  receivedAtMs: number;
  config: BotConfig;
  reply: (text: string) => Promise<void>;
  sendToChat: (jid: string, content: AnyMessageContent, quoted?: WAMessage) => Promise<void>;
  sendButtons?: (jid: string, payload: InteractiveButtonPayload, quoted?: WAMessage) => Promise<void>;
  sendOwnerDm: (content: AnyMessageContent) => Promise<boolean>;
  attachMedia?: (media: CommandMediaAttachment) => void;
  getRuntimeState: () => BotRuntimeState;
  getKnownChats: () => string[];
  getPairedSelfChatsCount?: () => number;
  lookupCachedMessage?: (messageId: string) => WAMessage | undefined;
  isWithheldViewOnce?: (messageId: string) => boolean;
  broadcastMessage: (
    text: string
  ) => Promise<{ total: number; sent: number; failed: number }>;
  broadcastToAllPairedSelfChats?: (
    text: string
  ) => Promise<{ total: number; sent: number; failed: number }>;
  onConfigChanged: () => void;
  logEvent: (
    category: 'command' | 'ai' | 'viewonce' | 'security' | 'system' | 'error',
    level: 'info' | 'warn' | 'error' | 'success',
    message: string,
    actor?: string
  ) => void;
}

export interface BotCommand extends CommandDefinition {
  execute: (ctx: CommandContext) => Promise<void>;
}

class CommandRegistry {
  private commands = new Map<string, BotCommand>();
  private aliasMap = new Map<string, string>();

  register(command: BotCommand): void {
    const key = command.name.toLowerCase();
    if (this.commands.has(key)) {
      return;
    }
    this.commands.set(key, command);
    if (command.aliases) {
      for (const alias of command.aliases) {
        const aliasKey = alias.toLowerCase();
        if (!this.aliasMap.has(aliasKey) && !this.commands.has(aliasKey)) {
          this.aliasMap.set(aliasKey, key);
        }
      }
    }
  }

  get(nameOrAlias: string): BotCommand | undefined {
    const lower = nameOrAlias.toLowerCase();
    const direct = this.commands.get(lower);
    if (direct) return direct;
    const resolved = this.aliasMap.get(lower);
    if (resolved) return this.commands.get(resolved);
    return undefined;
  }

  count(): number {
    return this.commands.size;
  }

  listAll(): BotCommand[] {
    return Array.from(this.commands.values());
  }

  listByCategory(category: CommandCategory): BotCommand[] {
    return this.listAll().filter((c) => c.category === category);
  }

  listDefinitions(): CommandDefinition[] {
    return this.listAll().map((cmd) => ({
      name: cmd.name,
      aliases: cmd.aliases,
      category: cmd.category,
      description: cmd.description,
      usage: cmd.usage,
      ownerOnly: cmd.ownerOnly,
      cooldownSec: cmd.cooldownSec,
    }));
  }
}

export const commandRegistry = new CommandRegistry();

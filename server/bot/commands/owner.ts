import { geminiService } from '../../ai/gemini.ts';
import { configStore } from '../../config/store.ts';
import { commandRegistry } from '../commandRegistry.ts';

export function registerOwnerCommands(): void {
  commandRegistry.register({
    name: 'owner',
    aliases: ['dev', 'creator'],
    category: 'General',
    description: 'Display owner and developer contact information',
    usage: 'owner',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      const ownerNum = ctx.config.ownerNumber;
      const lines = [
        `*Owner & Developer Information*`,
        `• Bot: ${ctx.config.botName}`,
        `• Developer: ${ctx.config.developer}`,
        `• Owner Name: ${ctx.config.ownerName}`,
        `• Owner Number: ${ownerNum ? `+${ownerNum}` : 'Not configured yet'}`,
      ];
      await ctx.reply(lines.join('\n'));

      if (ownerNum) {
        const vcard = [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `FN:${ctx.config.ownerName}`,
          `ORG:${ctx.config.botName};`,
          `TEL;type=CELL;type=VOICE;waid=${ownerNum}:+${ownerNum}`,
          'END:VCARD',
        ].join('\n');

        await ctx.sendToChat(ctx.chatJid, {
          contacts: {
            displayName: ctx.config.ownerName,
            contacts: [{ vcard }],
          },
        });
      }
    },
  });

  commandRegistry.register({
    name: 'setprefix',
    aliases: ['prefix'],
    category: 'Owner',
    description: 'Change the bot command prefix (Owner only)',
    usage: 'setprefix <symbol>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const nextPrefix = ctx.args[0]?.trim();
      if (!nextPrefix) {
        await ctx.reply(
          `Current prefix is \`${ctx.prefix}\`. Usage: \`${ctx.prefix}setprefix !\``
        );
        return;
      }

      try {
        const updated = (ctx.store || configStore).updateConfig({ prefix: nextPrefix });
        ctx.onConfigChanged();
        ctx.logEvent(
          'security',
          'info',
          `Command prefix updated to "${updated.prefix}" by ${ctx.senderPhone}`,
          ctx.senderPhone
        );
        await ctx.reply(
          `Command prefix updated to \`${updated.prefix}\`. Try \`${updated.prefix}menu\`.`
        );
      } catch (err) {
        await ctx.reply(
          `Error: ${err instanceof Error ? err.message : 'Unable to update prefix.'}`
        );
      }
    },
  });

  commandRegistry.register({
    name: 'broadcast',
    aliases: ['bc'],
    category: 'Owner',
    description:
      'Safely broadcast an announcement only to paired bots’ "Message Yourself" self-chats (never spams contacts or groups)',
    usage: 'broadcast <message>',
    ownerOnly: true,
    cooldownSec: 10,
    execute: async (ctx) => {
      const message = ctx.rawArgs.trim();
      if (!message) {
        await ctx.reply(
          `Please specify a broadcast message.\nUsage: \`${ctx.prefix}broadcast New update is live!\``
        );
        return;
      }

      const usePlatformSelfChats =
        Boolean(ctx.isPlatformAdmin) &&
        typeof ctx.broadcastToAllPairedSelfChats === 'function';
      const pairedCount = ctx.getPairedSelfChatsCount?.() ?? 1;

      if (usePlatformSelfChats && pairedCount === 0) {
        await ctx.reply(
          'No paired WhatsApp bots are currently connected to receive a Message Yourself broadcast.'
        );
        return;
      }

      await ctx.reply(
        usePlatformSelfChats
          ? `📣 Dispatching safe broadcast to ${pairedCount} paired bot user(s) via their "Message Yourself" self-chat...`
          : `📣 Sending safe announcement to your paired "Message Yourself" self-chat...`
      );

      const result = usePlatformSelfChats
        ? await ctx.broadcastToAllPairedSelfChats!(message)
        : await ctx.broadcastMessage(message);

      ctx.logEvent(
        'command',
        'success',
        `Message-Yourself broadcast sent by ${ctx.senderPhone}: ${result.sent}/${result.total} delivered`,
        ctx.senderPhone
      );
      await ctx.reply(
        [
          `✅ *Broadcast Complete (Message Yourself Only)*`,
          `• Paired Self-Chat Targets: ${result.total}`,
          `• Delivered: ${result.sent}`,
          `• Failed: ${result.failed}`,
          `• External Contacts/Groups Spammed: 0 (Protected)`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'autovv',
    category: 'Owner',
    description: 'Toggle automatic View-Once interception (on/off)',
    usage: 'autovv <on|off>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const mode = (ctx.args[0] || '').toLowerCase();
      if (mode !== 'on' && mode !== 'off') {
        await ctx.reply(
          `Auto View-Once is currently *${ctx.config.autoViewOnce ? 'ON' : 'OFF'}*. Use \`${ctx.prefix}autovv on\` or \`off\`.`
        );
        return;
      }
      (ctx.store || configStore).updateConfig({ autoViewOnce: mode === 'on' });
      ctx.onConfigChanged();
      await ctx.reply(`Auto View-Once set to *${mode.toUpperCase()}*.`);
    },
  });

  commandRegistry.register({
    name: 'antidelete',
    category: 'Owner',
    description: 'Toggle deleted message recovery (on/off)',
    usage: 'antidelete <on|off>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const mode = (ctx.args[0] || '').toLowerCase();
      if (mode !== 'on' && mode !== 'off') {
        await ctx.reply(
          `Anti-Delete is currently *${ctx.config.antiDelete ? 'ON' : 'OFF'}*. Use \`${ctx.prefix}antidelete on\` or \`off\`.`
        );
        return;
      }
      (ctx.store || configStore).updateConfig({ antiDelete: mode === 'on' });
      ctx.onConfigChanged();
      await ctx.reply(`Anti-Delete recovery set to *${mode.toUpperCase()}*.`);
    },
  });

  commandRegistry.register({
    name: 'autostatus',
    category: 'Owner',
    description: 'Toggle automatic WhatsApp status viewing (on/off)',
    usage: 'autostatus <on|off>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const mode = (ctx.args[0] || '').toLowerCase();
      if (mode !== 'on' && mode !== 'off') {
        await ctx.reply(
          `Auto Status View is currently *${ctx.config.autoStatusView ? 'ON' : 'OFF'}*. Use \`${ctx.prefix}autostatus on\` or \`off\`.`
        );
        return;
      }
      (ctx.store || configStore).updateConfig({ autoStatusView: mode === 'on' });
      ctx.onConfigChanged();
      await ctx.reply(`Auto Status View set to *${mode.toUpperCase()}*.`);
    },
  });

  commandRegistry.register({
    name: 'antilink',
    category: 'Owner',
    description: 'Toggle WhatsApp group invite link guard (on/off)',
    usage: 'antilink <on|off>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const mode = (ctx.args[0] || '').toLowerCase();
      if (mode !== 'on' && mode !== 'off') {
        await ctx.reply(
          `Anti-Link guard is currently *${ctx.config.antiLinkEnabled ? 'ON' : 'OFF'}*. Use \`${ctx.prefix}antilink on\` or \`off\`.`
        );
        return;
      }
      (ctx.store || configStore).updateConfig({ antiLinkEnabled: mode === 'on' });
      ctx.onConfigChanged();
      await ctx.reply(`Anti-Link guard set to *${mode.toUpperCase()}*.`);
    },
  });

  commandRegistry.register({
    name: 'setbio',
    category: 'Owner',
    description: 'Update the connected WhatsApp account About/Bio status',
    usage: 'setbio <status text>',
    ownerOnly: true,
    cooldownSec: 4,
    execute: async (ctx) => {
      const text = ctx.rawArgs.trim();
      if (!text) {
        await ctx.reply(`Usage: \`${ctx.prefix}setbio Powered by MARISEL-X ULTRA\``);
        return;
      }
      await ctx.sock.updateProfileStatus(text);
      await ctx.reply('WhatsApp About/Bio updated.');
    },
  });

  commandRegistry.register({
    name: 'setbotname',
    category: 'Owner',
    description: 'Update the connected WhatsApp profile display name',
    usage: 'setbotname <name>',
    ownerOnly: true,
    cooldownSec: 4,
    execute: async (ctx) => {
      const name = ctx.rawArgs.trim();
      if (!name) {
        await ctx.reply(`Usage: \`${ctx.prefix}setbotname MARISEL-X ULTRA\``);
        return;
      }
      await ctx.sock.updateProfileName(name);
      await ctx.reply(`WhatsApp display name updated to *${name}*.`);
    },
  });

  commandRegistry.register({
    name: 'block',
    category: 'Owner',
    description: 'Block a user on WhatsApp (number or current DM)',
    usage: 'block [number]',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      const digits = ctx.args[0]?.replace(/\D/g, '');
      const target = digits ? `${digits}@s.whatsapp.net` : ctx.chatJid;
      await ctx.sock.updateBlockStatus(target, 'block');
      await ctx.reply(`Blocked ${target.split('@')[0]}.`);
    },
  });

  commandRegistry.register({
    name: 'unblock',
    category: 'Owner',
    description: 'Unblock a user on WhatsApp',
    usage: 'unblock <number>',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      const digits = ctx.args[0]?.replace(/\D/g, '');
      if (!digits) {
        await ctx.reply(`Usage: \`${ctx.prefix}unblock 233501234567\``);
        return;
      }
      await ctx.sock.updateBlockStatus(`${digits}@s.whatsapp.net`, 'unblock');
      await ctx.reply(`Unblocked +${digits}.`);
    },
  });

  commandRegistry.register({
    name: 'blocklist',
    category: 'Owner',
    description: 'View numbers currently blocked by this WhatsApp account',
    usage: 'blocklist',
    ownerOnly: true,
    cooldownSec: 4,
    execute: async (ctx) => {
      const list = await ctx.sock.fetchBlocklist();
      if (!list || list.length === 0) {
        await ctx.reply('No blocked contacts.');
        return;
      }
      const lines = list
        .filter(Boolean)
        .slice(0, 40)
        .map((j, i) => `${i + 1}. +${String(j).split('@')[0]}`);
      await ctx.reply(`*Blocked Contacts (${list.length})*\n\n${lines.join('\n')}`);
    },
  });

  commandRegistry.register({
    name: 'join',
    category: 'Owner',
    description: 'Join a WhatsApp group via invite URL or code',
    usage: 'join <invite_url_or_code>',
    ownerOnly: true,
    cooldownSec: 5,
    execute: async (ctx) => {
      const raw = ctx.args[0]?.trim();
      if (!raw) {
        await ctx.reply(`Usage: \`${ctx.prefix}join https://chat.whatsapp.com/...\``);
        return;
      }
      const code = raw.split('chat.whatsapp.com/').pop()?.split('?')[0] || raw;
      const gid = await ctx.sock.groupAcceptInvite(code);
      await ctx.reply(`Joined group: \`${gid || 'success'}\``);
    },
  });

  commandRegistry.register({
    name: 'toggleai',
    category: 'Owner',
    description: 'Enable or disable the Gemini AI engine globally',
    usage: 'toggleai <on|off>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const mode = (ctx.args[0] || '').toLowerCase();
      const next = mode === 'on' ? true : mode === 'off' ? false : !ctx.config.aiEnabled;
      (ctx.store || configStore).updateConfig({ aiEnabled: next });
      ctx.onConfigChanged();
      await ctx.reply(`Gemini AI Engine is now *${next ? 'ENABLED' : 'DISABLED'}*.`);
    },
  });

  commandRegistry.register({
    name: 'setmodel',
    category: 'Owner',
    description: 'Switch active Gemini AI model (hydrogen or lite)',
    usage: 'setmodel <hydrogen|lite>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const choice = (ctx.args[0] || '').toLowerCase();
      const model =
        choice.includes('lite') || choice === '3.1'
          ? 'gemini-3.1-flash-lite'
          : 'gemini-4-hydrogen';
      (ctx.store || configStore).updateConfig({ aiModel: model });
      ctx.onConfigChanged();
      await ctx.reply(`Active Gemini model set to \`${model}\`.`);
    },
  });

  commandRegistry.register({
    name: 'setpersonality',
    category: 'Owner',
    description: 'Update the Gemini AI system personality instruction',
    usage: 'setpersonality <instruction>',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      const text = ctx.rawArgs.trim();
      if (text.length < 5) {
        await ctx.reply(`Usage: \`${ctx.prefix}setpersonality You are a helpful tech advisor.\``);
        return;
      }
      (ctx.store || configStore).updateConfig({ aiPersonality: text });
      ctx.onConfigChanged();
      await ctx.reply('AI personality system instruction updated.');
    },
  });

  commandRegistry.register({
    name: 'clearai',
    category: 'Owner',
    description: 'Clear all active Gemini AI conversation contexts',
    usage: 'clearai',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const cleared = geminiService.clearAllContexts();
      ctx.onConfigChanged();
      await ctx.reply(`Cleared ${cleared} active AI chat memory context(s).`);
    },
  });

  commandRegistry.register({
    name: 'togglemenuimg',
    category: 'Owner',
    description: 'Toggle attaching the banner image to .menu replies',
    usage: 'togglemenuimg <on|off>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const mode = (ctx.args[0] || '').toLowerCase();
      const next =
        mode === 'on' ? true : mode === 'off' ? false : !ctx.config.menuImageEnabled;
      (ctx.store || configStore).updateConfig({ menuImageEnabled: next });
      ctx.onConfigChanged();
      await ctx.reply(`Menu banner image is now *${next ? 'ENABLED' : 'TEXT ONLY'}*.`);
    },
  });

  commandRegistry.register({
    name: 'setcooldown',
    category: 'Owner',
    description: 'Set anti-spam command cooldown in seconds (0-60)',
    usage: 'setcooldown <seconds>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const sec = Number(ctx.args[0]);
      if (!Number.isFinite(sec)) {
        await ctx.reply(`Usage: \`${ctx.prefix}setcooldown 2\``);
        return;
      }
      const updated = (ctx.store || configStore).updateConfig({ antiSpamCooldownSec: sec });
      ctx.onConfigChanged();
      await ctx.reply(`Anti-spam cooldown set to *${updated.antiSpamCooldownSec}s*.`);
    },
  });

  commandRegistry.register({
    name: 'setratelimit',
    category: 'Owner',
    description: 'Set maximum commands allowed per user per minute (3-120)',
    usage: 'setratelimit <count>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const val = Number(ctx.args[0]);
      if (!Number.isFinite(val)) {
        await ctx.reply(`Usage: \`${ctx.prefix}setratelimit 25\``);
        return;
      }
      const updated = (ctx.store || configStore).updateConfig({ antiSpamMaxPerMinute: val });
      ctx.onConfigChanged();
      await ctx.reply(`Rate limit set to *${updated.antiSpamMaxPerMinute} commands/min*.`);
    },
  });

  commandRegistry.register({
    name: 'setownername',
    category: 'Owner',
    description: 'Update the displayed bot owner name',
    usage: 'setownername <name>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const name = ctx.rawArgs.trim();
      if (!name) {
        await ctx.reply(`Usage: \`${ctx.prefix}setownername MARISEL DEV\``);
        return;
      }
      (ctx.store || configStore).updateConfig({ ownerName: name });
      ctx.onConfigChanged();
      await ctx.reply(`Owner name updated to *${name}*.`);
    },
  });

  commandRegistry.register({
    name: 'setrepo',
    category: 'Owner',
    description: 'Update the repository URL returned by .repo',
    usage: 'setrepo <https://...>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const url = ctx.args[0]?.trim();
      if (!url) {
        await ctx.reply(`Usage: \`${ctx.prefix}setrepo https://github.com/...\``);
        return;
      }
      (ctx.store || configStore).updateConfig({ repoUrl: url });
      ctx.onConfigChanged();
      await ctx.reply(`Repository URL updated to ${url}`);
    },
  });

  commandRegistry.register({
    name: 'clearvault',
    category: 'Owner',
    description: 'Clear all saved media files in the View-Once Vault',
    usage: 'clearvault',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      const count = (ctx.store || configStore).clearVault();
      ctx.onConfigChanged();
      await ctx.reply(`Cleared ${count} item(s) from the View-Once Vault.`);
    },
  });

  commandRegistry.register({
    name: 'knownchats',
    category: 'Owner',
    description: 'Show recorded chats and safe paired Message-Yourself broadcast targets',
    usage: 'knownchats',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const chats = ctx.getKnownChats();
      const groups = chats.filter((j) => j.endsWith('@g.us')).length;
      const dms = chats.length - groups;
      const pairedTargets = ctx.getPairedSelfChatsCount?.() ?? 1;
      await ctx.reply(
        [
          `*Chat Telemetry*`,
          `• Paired Message-Yourself Targets: ${pairedTargets}`,
          `• Recorded Chats (DM/Group): ${chats.length} (${dms} direct, ${groups} groups)`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'sendmsg',
    category: 'Owner',
    description: 'Send a direct WhatsApp message to any phone number (Owner only)',
    usage: 'sendmsg <number> <message>',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      const phone = (ctx.args[0] || '').replace(/\D/g, '');
      const text = ctx.args.slice(1).join(' ').trim();
      if (phone.length < 7 || !text) {
        await ctx.reply(
          `Usage: \`${ctx.prefix}sendmsg 233501234567 Hello from MARISEL-X ULTRA\``
        );
        return;
      }
      await ctx.sendToChat(`${phone}@s.whatsapp.net`, { text });
      await ctx.reply(`Message delivered to +${phone}.`);
    },
  });

  commandRegistry.register({
    name: 'selfnote',
    aliases: ['note', 'savemyself'],
    category: 'Owner',
    description: 'Save a formatted personal note directly to your WhatsApp Message-Yourself chat',
    usage: 'selfnote <your note>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const noteText = ctx.rawArgs.trim();
      if (!noteText) {
        await ctx.reply(`Usage: \`${ctx.prefix}selfnote Renew API keys on Friday\``);
        return;
      }
      const formatted = [
        `📝 *Personal Note (${ctx.config.botName})*`,
        `🕒 ${new Date().toLocaleString()}`,
        ``,
        noteText,
      ].join('\n');
      const result = await ctx.broadcastMessage(formatted);
      if (result.sent > 0) {
        await ctx.reply(`✅ Saved note directly to your *Message Yourself* chat.`);
      } else {
        await ctx.reply(`⚠️ Could not deliver note to your Message-Yourself chat.`);
      }
    },
  });
}

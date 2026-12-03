import { commandRegistry, type CommandContext } from '../commandRegistry.ts';
import { configStore } from '../../config/store.ts';

async function requireGroup(ctx: CommandContext): Promise<boolean> {
  if (!ctx.isGroup) {
    await ctx.reply('This command can only be used inside a WhatsApp group.');
    return false;
  }
  return true;
}

function resolveTargetUsers(ctx: CommandContext): string[] {
  const mentioned =
    ctx.msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
  if (mentioned.length > 0) return mentioned;
  const quotedParticipant =
    ctx.msg.message?.extendedTextMessage?.contextInfo?.participant;
  if (quotedParticipant) return [quotedParticipant];
  const digits = ctx.args
    .map((a) => a.replace(/\D/g, ''))
    .filter((d) => d.length >= 7 && d.length <= 15);
  return digits.map((d) => `${d}@s.whatsapp.net`);
}

export function registerGroupCommands(): void {
  commandRegistry.register({
    name: 'groupinfo',
    category: 'Group',
    description: 'Show group subject, description, member count, and settings',
    usage: 'groupinfo',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const meta = await ctx.sock.groupMetadata(ctx.chatJid);
      const admins = meta.participants.filter((p) => p.admin).length;
      await ctx.reply(
        [
          `*Group Information*`,
          `• Subject: ${meta.subject}`,
          `• ID: ${meta.id}`,
          `• Members: ${meta.participants.length} (${admins} admins)`,
          `• Locked Settings: ${meta.restrict ? 'Yes' : 'No'}`,
          `• Only Admins Send: ${meta.announce ? 'Yes' : 'No'}`,
          `• Description: ${meta.desc || 'None'}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'tagall',
    category: 'Group',
    description: 'Mention all group members with an optional announcement',
    usage: 'tagall [message]',
    ownerOnly: true,
    cooldownSec: 8,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const meta = await ctx.sock.groupMetadata(ctx.chatJid);
      const mentions = meta.participants.map((p) => p.id);
      const header = ctx.rawArgs.trim() || 'Group Announcement';
      const lines = [
        `*${header}*`,
        ``,
        ...meta.participants.map((p) => `• @${p.id.split('@')[0]}`),
      ];
      await ctx.sendToChat(ctx.chatJid, {
        text: lines.join('\n'),
        mentions,
      });
    },
  });

  commandRegistry.register({
    name: 'hidetag',
    category: 'Group',
    description: 'Send a message that silently notifies all group participants',
    usage: 'hidetag <message>',
    ownerOnly: true,
    cooldownSec: 6,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const text = ctx.rawArgs.trim();
      if (!text) {
        await ctx.reply(`Usage: \`${ctx.prefix}hidetag Meeting starts in 10 minutes\``);
        return;
      }
      const meta = await ctx.sock.groupMetadata(ctx.chatJid);
      const mentions = meta.participants.map((p) => p.id);
      await ctx.sendToChat(ctx.chatJid, { text, mentions });
    },
  });

  commandRegistry.register({
    name: 'admins',
    category: 'Group',
    description: 'List and mention all admins in the current group',
    usage: 'admins',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const meta = await ctx.sock.groupMetadata(ctx.chatJid);
      const admins = meta.participants.filter((p) => p.admin);
      const mentions = admins.map((a) => a.id);
      const list = admins
        .map((a) => `• @${a.id.split('@')[0]} (${a.admin})`)
        .join('\n');
      await ctx.sendToChat(ctx.chatJid, {
        text: `*Group Admins (${admins.length})*\n\n${list}`,
        mentions,
      });
    },
  });

  commandRegistry.register({
    name: 'participants',
    category: 'Group',
    description: 'Count and list group member phone identifiers',
    usage: 'participants',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const meta = await ctx.sock.groupMetadata(ctx.chatJid);
      const sample = meta.participants
        .slice(0, 50)
        .map((p, i) => `${i + 1}. +${p.id.split('@')[0]}${p.admin ? ` [${p.admin}]` : ''}`)
        .join('\n');
      await ctx.reply(
        `*Participants (${meta.participants.length})*\n\n${sample}${
          meta.participants.length > 50 ? '\n...truncated at 50 entries.' : ''
        }`
      );
    },
  });

  commandRegistry.register({
    name: 'grouplink',
    category: 'Group',
    description: 'Fetch the current WhatsApp group invite link',
    usage: 'grouplink',
    ownerOnly: true,
    cooldownSec: 4,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const code = await ctx.sock.groupInviteCode(ctx.chatJid);
      await ctx.reply(`https://chat.whatsapp.com/${code}`);
    },
  });

  commandRegistry.register({
    name: 'revokelink',
    category: 'Group',
    description: 'Revoke the current group invite link and generate a new one',
    usage: 'revokelink',
    ownerOnly: true,
    cooldownSec: 5,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const code = await ctx.sock.groupRevokeInvite(ctx.chatJid);
      await ctx.reply(
        `Group invite link reset.\nNew link: https://chat.whatsapp.com/${code}`
      );
    },
  });

  commandRegistry.register({
    name: 'mute',
    category: 'Group',
    description: 'Restrict group messaging to admins only',
    usage: 'mute',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      await ctx.sock.groupSettingUpdate(ctx.chatJid, 'announcement');
      await ctx.reply('Group muted: only admins can send messages.');
    },
  });

  commandRegistry.register({
    name: 'unmute',
    category: 'Group',
    description: 'Allow all members to send messages in the group',
    usage: 'unmute',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      await ctx.sock.groupSettingUpdate(ctx.chatJid, 'not_announcement');
      await ctx.reply('Group unmuted: all participants can send messages.');
    },
  });

  commandRegistry.register({
    name: 'lockgroup',
    category: 'Group',
    description: 'Restrict editing group info to admins only',
    usage: 'lockgroup',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      await ctx.sock.groupSettingUpdate(ctx.chatJid, 'locked');
      await ctx.reply('Group settings locked to admins only.');
    },
  });

  commandRegistry.register({
    name: 'unlockgroup',
    category: 'Group',
    description: 'Allow all members to edit group info',
    usage: 'unlockgroup',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      await ctx.sock.groupSettingUpdate(ctx.chatJid, 'unlocked');
      await ctx.reply('Group settings unlocked.');
    },
  });

  commandRegistry.register({
    name: 'setgname',
    category: 'Group',
    description: 'Update the group subject title',
    usage: 'setgname <new title>',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const subject = ctx.rawArgs.trim();
      if (!subject) {
        await ctx.reply(`Usage: \`${ctx.prefix}setgname MARISEL Community\``);
        return;
      }
      await ctx.sock.groupUpdateSubject(ctx.chatJid, subject);
      await ctx.reply(`Group name updated to *${subject}*.`);
    },
  });

  commandRegistry.register({
    name: 'setgdesc',
    category: 'Group',
    description: 'Update the group description',
    usage: 'setgdesc <description>',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const desc = ctx.rawArgs.trim();
      if (!desc) {
        await ctx.reply(`Usage: \`${ctx.prefix}setgdesc Welcome to the group!\``);
        return;
      }
      await ctx.sock.groupUpdateDescription(ctx.chatJid, desc);
      await ctx.reply('Group description updated.');
    },
  });

  commandRegistry.register({
    name: 'kick',
    category: 'Group',
    description: 'Remove mentioned/replied user or phone number from group',
    usage: 'kick @user',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const targets = resolveTargetUsers(ctx);
      if (targets.length === 0) {
        await ctx.reply('Mention, reply to, or enter the number of the user to remove.');
        return;
      }
      await ctx.sock.groupParticipantsUpdate(ctx.chatJid, targets, 'remove');
      await ctx.reply(`Removed ${targets.length} participant(s).`);
    },
  });

  commandRegistry.register({
    name: 'add',
    category: 'Group',
    description: 'Add a phone number to the current WhatsApp group',
    usage: 'add <number>',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const targets = resolveTargetUsers(ctx);
      if (targets.length === 0) {
        await ctx.reply(`Usage: \`${ctx.prefix}add 233501234567\``);
        return;
      }
      await ctx.sock.groupParticipantsUpdate(ctx.chatJid, targets, 'add');
      await ctx.reply(`Processed add request for ${targets.length} number(s).`);
    },
  });

  commandRegistry.register({
    name: 'promote',
    category: 'Group',
    description: 'Promote a group member to admin',
    usage: 'promote @user',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const targets = resolveTargetUsers(ctx);
      if (targets.length === 0) {
        await ctx.reply('Mention or reply to the user to promote.');
        return;
      }
      await ctx.sock.groupParticipantsUpdate(ctx.chatJid, targets, 'promote');
      await ctx.reply(`Promoted ${targets.length} participant(s) to admin.`);
    },
  });

  commandRegistry.register({
    name: 'demote',
    category: 'Group',
    description: 'Demote a group admin back to regular member',
    usage: 'demote @user',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const targets = resolveTargetUsers(ctx);
      if (targets.length === 0) {
        await ctx.reply('Mention or reply to the admin to demote.');
        return;
      }
      await ctx.sock.groupParticipantsUpdate(ctx.chatJid, targets, 'demote');
      await ctx.reply(`Demoted ${targets.length} admin(s).`);
    },
  });

  commandRegistry.register({
    name: 'ephemeral',
    category: 'Group',
    description: 'Enable 24h, 7d, or 90d disappearing messages in group',
    usage: 'ephemeral <24h|7d|90d>',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const map: Record<string, number> = {
        '24h': 86400,
        '7d': 604800,
        '90d': 7776000,
      };
      const val = map[(ctx.args[0] || '7d').toLowerCase()];
      if (!val) {
        await ctx.reply(`Usage: \`${ctx.prefix}ephemeral 24h | 7d | 90d\``);
        return;
      }
      await ctx.sock.groupToggleEphemeral(ctx.chatJid, val);
      await ctx.reply(`Disappearing messages set to ${ctx.args[0] || '7d'}.`);
    },
  });

  commandRegistry.register({
    name: 'ephemeraloff',
    category: 'Group',
    description: 'Turn off disappearing messages in the group',
    usage: 'ephemeraloff',
    ownerOnly: true,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      await ctx.sock.groupToggleEphemeral(ctx.chatJid, 0);
      await ctx.reply('Disappearing messages disabled.');
    },
  });

  commandRegistry.register({
    name: 'pending',
    category: 'Group',
    description: 'List pending group membership join requests',
    usage: 'pending',
    ownerOnly: true,
    cooldownSec: 4,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const list = await ctx.sock.groupRequestParticipantsList(ctx.chatJid);
      if (!list || list.length === 0) {
        await ctx.reply('No pending join requests in this group.');
        return;
      }
      const lines = list.map((p, i) => `${i + 1}. +${(p.jid || '').split('@')[0]}`);
      await ctx.reply(`*Pending Join Requests (${list.length})*\n\n${lines.join('\n')}`);
    },
  });

  commandRegistry.register({
    name: 'approveall',
    category: 'Group',
    description: 'Approve all pending join requests in the group',
    usage: 'approveall',
    ownerOnly: true,
    cooldownSec: 4,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const list = await ctx.sock.groupRequestParticipantsList(ctx.chatJid);
      const jids = list.map((p) => p.jid).filter(Boolean);
      if (jids.length === 0) {
        await ctx.reply('No pending requests to approve.');
        return;
      }
      await ctx.sock.groupRequestParticipantsUpdate(ctx.chatJid, jids, 'approve');
      await ctx.reply(`Approved ${jids.length} pending join request(s).`);
    },
  });

  commandRegistry.register({
    name: 'rejectall',
    category: 'Group',
    description: 'Reject all pending join requests in the group',
    usage: 'rejectall',
    ownerOnly: true,
    cooldownSec: 4,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const list = await ctx.sock.groupRequestParticipantsList(ctx.chatJid);
      const jids = list.map((p) => p.jid).filter(Boolean);
      if (jids.length === 0) {
        await ctx.reply('No pending requests to reject.');
        return;
      }
      await ctx.sock.groupRequestParticipantsUpdate(ctx.chatJid, jids, 'reject');
      await ctx.reply(`Rejected ${jids.length} pending join request(s).`);
    },
  });

  commandRegistry.register({
    name: 'autoapprove',
    category: 'Group',
    description: 'Toggle automatic approval of new group membership join requests',
    usage: 'autoapprove <on|off>',
    ownerOnly: true,
    cooldownSec: 2,
    execute: async (ctx) => {
      const store = ctx.store || configStore;
      const mode = (ctx.args[0] || '').toLowerCase();
      if (mode !== 'on' && mode !== 'off') {
        const current = store.getConfig().autoApproveMembers;
        await ctx.reply(`Auto-approve new members is currently *${current ? 'ON' : 'OFF'}*. Use \`${ctx.prefix}autoapprove on\` or \`off\`.`);
        return;
      }
      const enabled = mode === 'on';
      store.updateConfig({ autoApproveMembers: enabled });
      ctx.onConfigChanged();
      await ctx.reply(`Auto-approve new members is now *${enabled ? 'ENABLED' : 'DISABLED'}*.`);
    },
  });

  commandRegistry.register({
    name: 'leavegroup',
    category: 'Group',
    description: 'Make the bot leave the current group (Owner only)',
    usage: 'leavegroup',
    ownerOnly: true,
    cooldownSec: 5,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      await ctx.reply('Leaving group now.');
      await ctx.sock.groupLeave(ctx.chatJid);
    },
  });

  commandRegistry.register({
    name: 'groupstats',
    category: 'Group',
    description: 'Analyze admin/member ratio and creation date of group',
    usage: 'groupstats',
    ownerOnly: false,
    cooldownSec: 4,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const meta = await ctx.sock.groupMetadata(ctx.chatJid);
      const total = meta.participants.length;
      const admins = meta.participants.filter((p) => p.admin).length;
      const created = meta.creation
        ? new Date(meta.creation * 1000).toISOString().split('T')[0]
        : 'Unknown';
      await ctx.reply(
        [
          `*Group Analytics — ${meta.subject}*`,
          `• Total Members: ${total}`,
          `• Admins: ${admins} (${total ? ((admins / total) * 100).toFixed(1) : 0}%)`,
          `• Regular Members: ${total - admins}`,
          `• Created On: ${created}`,
        ].join('\n')
      );
    },
  });

  commandRegistry.register({
    name: 'groupowner',
    category: 'Group',
    description: 'Display the creator/owner of the current WhatsApp group',
    usage: 'groupowner',
    ownerOnly: false,
    cooldownSec: 3,
    execute: async (ctx) => {
      if (!(await requireGroup(ctx))) return;
      const meta = await ctx.sock.groupMetadata(ctx.chatJid);
      const ownerJid = meta.owner || meta.participants.find((p) => p.admin === 'superadmin')?.id;
      if (!ownerJid) {
        await ctx.reply('Group creator could not be determined.');
        return;
      }
      await ctx.sendToChat(ctx.chatJid, {
        text: `Group Owner: @${ownerJid.split('@')[0]}`,
        mentions: [ownerJid],
      });
    },
  });
}

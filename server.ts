import crypto from 'crypto';
import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import { geminiService } from './server/ai/gemini.ts';
import {
  claimInitialPasscode,
  clearSessionCookie,
  createRecoveryCode,
  isEnvPasscodeManaged,
  isSetupRequired,
  issueAuthToken,
  requireDashboardAuth,
  requireAdminRole,
  resetPasscodeWithRecovery,
  resolveRequestToken,
  setSessionCookie,
  updatePasscode,
  verifyAuthToken,
  verifyPasscode,
} from './server/auth/dashboardAuth.ts';
import { firewallMiddleware, ipFirewall } from './server/auth/ipFirewall.ts';
import { userManager, type SubscriptionPlan } from './server/auth/userManager.ts';
import { adminWorkflow } from './server/bot/admin.ts';
import { commandRegistry } from './server/bot/commandRegistry.ts';
import {
  getCachedAudio,
  resolveBestFullTrackForApi,
  searchEnhancedCatalogTracks,
} from './server/bot/commands/music.ts';
import {
  broadcastToAllPairedSelfChats,
  getAllActiveManagerStats,
  getAllPairedSelfChatTargets,
  getWhatsAppManager,
  initializeAllWhatsAppSessionsOnBoot,
  setSocketIoServer,
  shutdownAllWhatsAppManagers,
  whatsappManager,
} from './server/bot/whatsapp.ts';
import { getConfigStore } from './server/config/store.ts';
import { ecosystemStore } from './server/ecosystem/store.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { isCloudSqlConfigured } from './src/db/index.ts';
import {
  createUserBookmark,
  deleteUserBookmark,
  getOrCreateUser,
  listUserBookmarks,
} from './src/db/users.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(firewallMiddleware);
  app.use(express.json({ limit: '1mb' }));

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: false,
    },
  });

  setSocketIoServer(io);

  // Authenticate all Socket.IO dashboard connections and bind to user-isolated room
  io.use((socket, next) => {
    const token =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : null;
    const auth = verifyAuthToken(token);
    if (!auth) {
      next(new Error('Unauthorized'));
      return;
    }
    (socket as any).auth = auth;
    next();
  });

  io.on('connection', (socket) => {
    const auth = (socket as any).auth as { userId: string } | undefined;
    const mgr = getWhatsAppManager(auth?.userId);
    const store = getConfigStore(auth?.userId);
    socket.join(`user:${mgr.userId}`);
    socket.emit('bot:state', mgr.getState());
    socket.emit('bot:logs', mgr.getLogs());
    socket.emit('bot:vault', store.getVaultItems());
    socket.emit('wa:event', { type: 'chats', payload: mgr.getWaChats() });
    socket.on('wa:presence', (payload: { chatJid?: string; presence?: 'composing' | 'recording' | 'paused' }) => {
      if (payload?.chatJid && payload?.presence) {
        void mgr.sendWaPresence(String(payload.chatJid), payload.presence);
      }
    });
  });

  // Public health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'MARISEL-X ULTRA',
      commands: commandRegistry.count(),
    });
  });

  // Multi-Tenant Auth & Admin Endpoints
  app.get('/api/auth/status', (req, res) => {
    const { token } = resolveRequestToken(req);
    const auth = verifyAuthToken(token);
    const safeUser = auth ? userManager.getSafeUserById(auth.userId) : null;
    res.json({
      authenticated: Boolean(auth),
      maintenance: ipFirewall.getMaintenance(),
      user: auth
        ? {
            userId: auth.userId,
            email: auth.email,
            role: auth.role,
            plan: safeUser?.plan || (auth.role === 'admin' ? 'unlimited' : 'trial'),
            trialStartedAt: safeUser?.trialStartedAt,
            trialExpiresAt: safeUser?.trialExpiresAt ?? null,
            daysRemaining: safeUser?.daysRemaining ?? 10,
            hoursRemaining: safeUser?.hoursRemaining ?? 240,
            isTrialExpired: safeUser?.isTrialExpired ?? false,
          }
        : null,
    });
  });

  app.get('/api/auth/socket-token', requireDashboardAuth, (req, res) => {
    const { token } = resolveRequestToken(req);
    const auth = (req as any).auth;
    const safeUser = auth ? userManager.getSafeUserById(auth.userId) : null;
    res.json({
      token,
      maintenance: ipFirewall.getMaintenance(),
      user: auth
        ? {
            userId: auth.userId,
            email: auth.email,
            role: auth.role,
            plan: safeUser?.plan || (auth.role === 'admin' ? 'unlimited' : 'trial'),
            trialStartedAt: safeUser?.trialStartedAt,
            trialExpiresAt: safeUser?.trialExpiresAt ?? null,
            daysRemaining: safeUser?.daysRemaining ?? 10,
            hoursRemaining: safeUser?.hoursRemaining ?? 240,
            isTrialExpired: safeUser?.isTrialExpired ?? false,
          }
        : null,
    });
  });

  app.post('/api/auth/signup', (req, res) => {
    try {
      const { email, password } = req.body || {};
      const maint = ipFirewall.getMaintenance();
      const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
      if (maint.enabled && normalized !== 'affulnana112@gmail.com') {
        res.status(503).json({ error: maint.message, maintenance: true });
        return;
      }

      const ip = ipFirewall.extractClientIp(req);
      const ua = req.headers['user-agent'] as string | undefined;
      const uaInfo = ipFirewall.parseUserAgentSummary(ua);
      const geo = ipFirewall.resolveGeoLocation(req, ip);

      const result = userManager.signup(email, password, {
        ip,
        userAgent: ua,
        device: uaInfo.device,
        browser: uaInfo.browser,
        os: uaInfo.os,
        country: geo.country,
        city: geo.city,
      });

      ipFirewall.logAuditEvent({
        type: 'signup',
        actorEmail: email,
        ip,
        deviceSummary: `${uaInfo.os} · ${uaInfo.browser}`,
        country: geo.country,
        details: `Public signup from IP ${ip} (${geo.country}) on ${uaInfo.device} (${uaInfo.os})`,
      });

      whatsappManager.addLog(
        'security',
        'info',
        `New account registered: ${email} from IP: ${ip} (${geo.country}) — Needs approval: ${result.needsApproval}`
      );
      io.emit('admin:users-changed');
      res.status(201).json({
        ok: true,
        user: result.user,
        needsApproval: result.needsApproval,
        message: result.needsApproval
          ? 'Account created successfully! Please wait for Marisel (Super Admin) to approve your registration before logging in.'
          : 'Account created and automatically approved!',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Signup failed.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/auth/signin', (req, res) => {
    const ip = ipFirewall.extractClientIp(req);
    const ua = req.headers['user-agent'] as string | undefined;
    const uaInfo = ipFirewall.parseUserAgentSummary(ua);
    const geo = ipFirewall.resolveGeoLocation(req, ip);

    try {
      const { email, password } = req.body || {};
      const user = userManager.signin(email, password, {
        ip,
        userAgent: ua,
        device: uaInfo.device,
        browser: uaInfo.browser,
        os: uaInfo.os,
        country: geo.country,
        city: geo.city,
      });
      const maint = ipFirewall.getMaintenance();
      if (
        maint.enabled &&
        user.role !== 'admin' &&
        user.email.toLowerCase() !== 'affulnana112@gmail.com'
      ) {
        res.status(503).json({ error: maint.message, maintenance: true });
        return;
      }
      const { token, expiresAt } = issueAuthToken(user.id, user.email, user.role);
      setSessionCookie(req, res, token);

      ipFirewall.logAuditEvent({
        type: 'signin',
        actorEmail: user.email,
        ip,
        deviceSummary: `${uaInfo.os} · ${uaInfo.browser}`,
        country: geo.country,
        details: `Signed in successfully from IP ${ip} (${geo.country}) on ${uaInfo.os}/${uaInfo.browser}`,
      });

      whatsappManager.addLog(
        'security',
        'success',
        `User signed in: ${user.email} (${user.role}) from IP: ${ip}`
      );
      res.json({ ok: true, token, expiresAt, user });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in failed.';
      ipFirewall.logAuditEvent({
        type: 'failed_signin',
        actorEmail: req.body?.email || 'unknown',
        ip,
        details: `Sign in rejection from IP ${ip}: ${msg}`,
      });
      res.status(401).json({ error: msg });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/firebase', async (req, res) => {
    const ip = ipFirewall.extractClientIp(req);
    const ua = req.headers['user-agent'] as string | undefined;
    const uaInfo = ipFirewall.parseUserAgentSummary(ua);
    const geo = ipFirewall.resolveGeoLocation(req, ip);

    try {
      const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
      if (!idToken) {
        res.status(400).json({ error: 'Missing Firebase ID token.' });
        return;
      }
      const decoded = await adminAuth.verifyIdToken(idToken);
      const email = (decoded.email || '').trim().toLowerCase();
      if (!email) {
        res.status(400).json({ error: 'Google account did not return a verified email.' });
        return;
      }

      const user = userManager.upsertOAuthUser(email, {
        ip,
        userAgent: ua,
        device: uaInfo.device,
        browser: uaInfo.browser,
        os: uaInfo.os,
        country: geo.country,
        city: geo.city,
      });

      const maint = ipFirewall.getMaintenance();
      if (
        maint.enabled &&
        user.role !== 'admin' &&
        user.email.toLowerCase() !== 'affulnana112@gmail.com'
      ) {
        res.status(503).json({ error: maint.message, maintenance: true });
        return;
      }

      if (isCloudSqlConfigured()) {
        try {
          await getOrCreateUser(decoded.uid, email, user.role);
        } catch (dbErr) {
          console.error('Cloud SQL user sync skipped/failed:', dbErr);
        }
      }

      const { token, expiresAt } = issueAuthToken(user.id, user.email, user.role);
      setSessionCookie(req, res, token);

      ipFirewall.logAuditEvent({
        type: 'signin',
        actorEmail: user.email,
        ip,
        deviceSummary: `${uaInfo.os} · ${uaInfo.browser}`,
        country: geo.country,
        details: `Firebase Google sign-in from IP ${ip} (${geo.country})`,
      });

      io.emit('admin:users-changed');
      res.json({ ok: true, token, expiresAt, user });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Firebase authentication failed.';
      res.status(401).json({ error: msg });
    }
  });

  app.get('/api/sql/bookmarks', requireAuth as any, async (req: AuthRequest, res) => {
    try {
      if (!isCloudSqlConfigured()) {
        res.json({ bookmarks: [] });
        return;
      }
      const sqlUser = await getOrCreateUser(
        req.user!.uid,
        req.user!.email || 'user@marisel.local'
      );
      const bookmarks = await listUserBookmarks(sqlUser.id);
      res.json({ bookmarks });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load bookmarks.' });
    }
  });

  app.post('/api/sql/bookmarks', requireAuth as any, async (req: AuthRequest, res) => {
    try {
      if (!isCloudSqlConfigured()) {
        res.status(503).json({ error: 'Database service unavailable.' });
        return;
      }
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const targetTab =
        typeof req.body?.targetTab === 'string' ? req.body.targetTab.trim() : 'overview';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
      const pinned = Boolean(req.body?.pinned);
      if (!title) {
        res.status(400).json({ error: 'Bookmark title is required.' });
        return;
      }
      const sqlUser = await getOrCreateUser(
        req.user!.uid,
        req.user!.email || 'user@marisel.local'
      );
      const bookmark = await createUserBookmark(sqlUser.id, title, targetTab, notes, pinned);
      res.status(201).json({ bookmark });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to save bookmark.' });
    }
  });

  app.delete('/api/sql/bookmarks/:id', requireAuth as any, async (req: AuthRequest, res) => {
    try {
      if (!isCloudSqlConfigured()) {
        res.status(503).json({ error: 'Database service unavailable.' });
        return;
      }
      const bookmarkId = Number(req.params.id);
      if (!Number.isFinite(bookmarkId) || bookmarkId <= 0) {
        res.status(400).json({ error: 'Invalid bookmark ID.' });
        return;
      }
      const sqlUser = await getOrCreateUser(
        req.user!.uid,
        req.user!.email || 'user@marisel.local'
      );
      await deleteUserBookmark(sqlUser.id, bookmarkId);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to delete bookmark.' });
    }
  });

  // Admin User & Security Management Endpoints
  app.get('/api/admin/users', requireAdminRole as any, (_req, res) => {
    try {
      const users = userManager.getAllUsers();
      res.json({ users });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch users.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/users/:id/approve', requireAdminRole as any, (req, res) => {
    try {
      const users = userManager.approveUser(req.params.id);
      const target = users.find((u) => u.id === req.params.id);
      ipFirewall.logAuditEvent({
        type: 'user_approval',
        actorEmail: (req as any).auth?.email,
        targetUserId: req.params.id,
        targetEmail: target?.email,
        ip: ipFirewall.extractClientIp(req),
        details: `Approved user ${target?.email || req.params.id}`,
      });
      whatsappManager.addLog('security', 'success', `Admin approved user: ${target?.email || req.params.id}`);
      io.emit('admin:users-changed');
      res.json({ ok: true, users });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Approval failed.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/admin/users/:id/reject', requireAdminRole as any, (req, res) => {
    try {
      const users = userManager.rejectUser(req.params.id);
      const target = users.find((u) => u.id === req.params.id);
      ipFirewall.logAuditEvent({
        type: 'user_rejection',
        actorEmail: (req as any).auth?.email,
        targetUserId: req.params.id,
        targetEmail: target?.email,
        ip: ipFirewall.extractClientIp(req),
        details: `Rejected user ${target?.email || req.params.id}`,
      });
      whatsappManager.addLog('security', 'warn', `Admin rejected user: ${target?.email || req.params.id}`);
      io.emit('admin:users-changed');
      res.json({ ok: true, users });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Rejection failed.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/admin/users/:id/ban', requireAdminRole as any, (req, res) => {
    try {
      const reason = String(req.body?.reason || 'Administrative sanction');
      const banIpToo = Boolean(req.body?.banIp);
      const targetUser = userManager.getUserById(req.params.id);
      if (targetUser && banIpToo && targetUser.lastLoginIp) {
        ipFirewall.banIp(
          targetUser.lastLoginIp,
          `Banned with user ${targetUser.email}: ${reason}`,
          (req as any).auth?.email
        );
      }
      const users = userManager.banUser(req.params.id, reason);
      ipFirewall.logAuditEvent({
        type: 'user_ban',
        actorEmail: (req as any).auth?.email,
        targetUserId: req.params.id,
        targetEmail: targetUser?.email,
        ip: ipFirewall.extractClientIp(req),
        details: `Banned user ${targetUser?.email || req.params.id}: ${reason}${banIpToo ? ' (IP banned)' : ''}`,
      });
      whatsappManager.addLog(
        'security',
        'warn',
        `Admin banned user: ${targetUser?.email || req.params.id}`
      );
      io.emit('admin:users-changed');
      res.json({ ok: true, users });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ban failed.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/admin/users/:id/unban', requireAdminRole as any, (req, res) => {
    try {
      const users = userManager.unbanUser(req.params.id);
      const targetUser = users.find((u) => u.id === req.params.id);
      ipFirewall.logAuditEvent({
        type: 'user_unban',
        actorEmail: (req as any).auth?.email,
        targetUserId: req.params.id,
        targetEmail: targetUser?.email,
        ip: ipFirewall.extractClientIp(req),
        details: `Unbanned user ${targetUser?.email || req.params.id}`,
      });
      io.emit('admin:users-changed');
      res.json({ ok: true, users });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unban failed.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/admin/users/:id/role', requireAdminRole as any, (req, res) => {
    try {
      const role = req.body?.role === 'admin' ? 'admin' : 'user';
      const users = userManager.updateUserRole(req.params.id, role);
      const targetUser = users.find((u) => u.id === req.params.id);
      ipFirewall.logAuditEvent({
        type: 'admin_action',
        actorEmail: (req as any).auth?.email,
        targetUserId: req.params.id,
        targetEmail: targetUser?.email,
        ip: ipFirewall.extractClientIp(req),
        details: `Changed role of ${targetUser?.email || req.params.id} to ${role}`,
      });
      io.emit('admin:users-changed');
      res.json({ ok: true, users });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Role update failed.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/admin/users/:id/notes', requireAdminRole as any, (req, res) => {
    try {
      const notes = String(req.body?.notes || '');
      const users = userManager.updateUserNotes(req.params.id, notes);
      res.json({ ok: true, users });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Notes update failed.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/admin/users/:id/extend-trial', requireAdminRole as any, (req, res) => {
    try {
      const days = Number(req.body?.days || 10);
      const users = userManager.extendUserTrial(req.params.id, days);
      const targetUser = users.find((u) => u.id === req.params.id);
      ipFirewall.logAuditEvent({
        type: 'admin_action',
        actorEmail: (req as any).auth?.email,
        targetUserId: req.params.id,
        targetEmail: targetUser?.email,
        ip: ipFirewall.extractClientIp(req),
        details: `Extended 10-day free trial for ${targetUser?.email || req.params.id} (+${Math.round(days)}d)`,
      });
      io.emit('admin:users-changed');
      if (targetUser) {
        io.to(`user:${targetUser.id}`).emit('user:plan-updated', targetUser);
      }
      res.json({ ok: true, users });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Trial extension failed.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/admin/users/:id/plan', requireAdminRole as any, (req, res) => {
    try {
      const rawPlan = String(req.body?.plan || 'trial');
      const plan: SubscriptionPlan =
        rawPlan === 'pro' || rawPlan === 'unlimited' ? rawPlan : 'trial';
      const users = userManager.setUserPlan(req.params.id, plan);
      const targetUser = users.find((u) => u.id === req.params.id);
      ipFirewall.logAuditEvent({
        type: 'admin_action',
        actorEmail: (req as any).auth?.email,
        targetUserId: req.params.id,
        targetEmail: targetUser?.email,
        ip: ipFirewall.extractClientIp(req),
        details: `Updated subscription plan for ${targetUser?.email || req.params.id} to ${plan}`,
      });
      io.emit('admin:users-changed');
      if (targetUser) {
        io.to(`user:${targetUser.id}`).emit('user:plan-updated', targetUser);
      }
      res.json({ ok: true, users });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Plan update failed.';
      res.status(400).json({ error: msg });
    }
  });

  app.delete('/api/admin/users/:id', requireAdminRole as any, (req, res) => {
    try {
      const targetUser = userManager.getUserById(req.params.id);
      const users = userManager.deleteUser(req.params.id);
      ipFirewall.logAuditEvent({
        type: 'admin_action',
        actorEmail: (req as any).auth?.email,
        targetUserId: req.params.id,
        targetEmail: targetUser?.email,
        ip: ipFirewall.extractClientIp(req),
        details: `Deleted user ${targetUser?.email || req.params.id}`,
      });
      whatsappManager.addLog('security', 'warn', `Admin deleted user ID: ${req.params.id}`);
      io.emit('admin:users-changed');
      res.json({ ok: true, users });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Deletion failed.';
      res.status(400).json({ error: msg });
    }
  });

  // Admin IP Firewall Endpoints
  app.get('/api/admin/ip-bans', requireAdminRole as any, (_req, res) => {
    res.json({ bans: ipFirewall.getBannedIps() });
  });

  app.post('/api/admin/ip-bans', requireAdminRole as any, (req, res) => {
    try {
      const ip = String(req.body?.ip || '').trim();
      const reason = String(req.body?.reason || 'Blocked by administrator');
      if (!ip) {
        res.status(400).json({ error: 'IP address is required.' });
        return;
      }
      ipFirewall.banIp(ip, reason, (req as any).auth?.email);
      res.json({ ok: true, bans: ipFirewall.getBannedIps() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'IP ban failed.';
      res.status(400).json({ error: msg });
    }
  });

  app.delete('/api/admin/ip-bans/:ip', requireAdminRole as any, (req, res) => {
    try {
      ipFirewall.unbanIp(req.params.ip, (req as any).auth?.email);
      res.json({ ok: true, bans: ipFirewall.getBannedIps() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unban failed.';
      res.status(400).json({ error: msg });
    }
  });

  // Admin Audit Log Endpoints
  app.get('/api/admin/audit-logs', requireAdminRole as any, (_req, res) => {
    res.json({ logs: ipFirewall.getAuditLogs(200) });
  });

  app.post('/api/admin/audit-logs/clear', requireAdminRole as any, (_req, res) => {
    ipFirewall.clearAuditLogs();
    res.json({ ok: true });
  });

  // Admin System Telemetry & Health Endpoint
  app.get('/api/admin/system-stats', requireAdminRole as any, (req, res) => {
    const mem = process.memoryUsage();
    const store = getConfigStore((req as any).auth?.userId);
    const mgr = getWhatsAppManager((req as any).auth?.userId);
    const vaultFiles = store.getVaultItems();
    const totalVaultBytes = vaultFiles.reduce((acc, v) => acc + (v.sizeBytes || 0), 0);
    const users = userManager.getAllUsers();
    res.json({
      process: {
        pid: process.pid,
        uptimeSeconds: Math.floor(process.uptime()),
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
      },
      memory: {
        rssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        heapTotalMb: Math.round(mem.heapTotal / (1024 * 1024)),
      },
      storage: {
        vaultItemsCount: vaultFiles.length,
        vaultTotalBytes: totalVaultBytes,
        vaultTotalMb: (totalVaultBytes / (1024 * 1024)).toFixed(2),
        logsCount: mgr.getLogs().length,
      },
      users: {
        total: users.length,
        pending: users.filter((u) => u.status === 'pending').length,
        approved: users.filter((u) => u.status === 'approved').length,
        banned: users.filter((u) => u.status === 'banned').length,
      },
      firewall: {
        bannedIpsCount: ipFirewall.getBannedIps().length,
      },
      sockets: {
        connectedClients: io.engine.clientsCount,
      },
      activeManagers: getAllActiveManagerStats(),
    });
  });

  // Maintenance & Broadcast Alert Endpoints
  app.get('/api/admin/maintenance', (_req, res) => {
    res.json(ipFirewall.getMaintenance());
  });

  app.post('/api/admin/maintenance', requireAdminRole as any, (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    const message = req.body?.message ? String(req.body.message) : undefined;
    const state = ipFirewall.setMaintenance(enabled, message, (req as any).auth?.email);
    io.emit('system:maintenance', state);
    res.json(state);
  });

  app.get('/api/system/alert', (_req, res) => {
    res.json({ alert: ipFirewall.getActiveAlert() });
  });

  app.post('/api/admin/broadcast-alert', requireAdminRole as any, (req, res) => {
    const message = String(req.body?.message || '').trim();
    const level = (req.body?.level || 'info') as 'info' | 'warning' | 'critical';
    if (!message) {
      ipFirewall.setAlert(null);
      io.emit('system:alert', null);
      res.json({ ok: true, alert: null });
      return;
    }
    const alert = ipFirewall.setAlert({
      message,
      level,
      sender: (req as any).auth?.email || 'Administrator',
    });
    io.emit('system:alert', alert);
    res.json({ ok: true, alert });
  });

  // Export Data Endpoint
  app.get('/api/admin/export', requireAdminRole as any, (req, res) => {
    const type = req.query.type;
    if (type === 'users-csv') {
      const users = userManager.getAllUsers();
      const headers = ['id', 'email', 'role', 'status', 'signupIp', 'lastLoginIp', 'device', 'country', 'createdAt'];
      const rows = users.map((u) =>
        [
          u.id,
          u.email,
          u.role,
          u.status,
          (u as any).signupIp || '',
          (u as any).lastLoginIp || '',
          (u as any).device || '',
          (u as any).country || '',
          u.createdAt,
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      );
      const csv = [headers.join(','), ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="marisel_users.csv"');
      res.send(csv);
      return;
    }
    if (type === 'audit-json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="marisel_audit_logs.json"');
      res.json(ipFirewall.getAuditLogs(500));
      return;
    }
    res.json({ users: userManager.getAllUsers() });
  });

  app.post('/api/auth/recover-request', async (_req, res) => {
    try {
      if (isSetupRequired()) {
        res.status(400).json({ error: 'No passcode is configured yet.' });
        return;
      }
      if (isEnvPasscodeManaged()) {
        res.status(400).json({
          error:
            'Passcode is managed via DASHBOARD_PASSCODE in your environment secrets.',
        });
        return;
      }
      if (whatsappManager.getState().status !== 'connected') {
        res.status(400).json({
          error:
            'WhatsApp must be connected to deliver a 6-digit recovery OTP to the owner account. Otherwise set DASHBOARD_PASSCODE in environment secrets.',
        });
        return;
      }

      const code = createRecoveryCode();
      const delivered = await whatsappManager.sendOwnerDm({
        text: [
          `*MARISEL-X ULTRA — Dashboard Recovery OTP*`,
          ``,
          `Your 6-digit passcode reset code is: *${code}*`,
          `This code expires in 10 minutes. Ignore this message if you did not request a reset.`,
        ].join('\n'),
      });

      if (!delivered) {
        res.status(500).json({
          error:
            'Could not deliver OTP to Owner DM. Ensure OWNER_NUMBER is configured or bot is linked.',
        });
        return;
      }

      whatsappManager.addLog(
        'security',
        'warn',
        'Dashboard passcode recovery OTP dispatched to Owner WhatsApp DM'
      );
      res.json({
        ok: true,
        message: 'A 6-digit recovery code was sent to the owner WhatsApp DM.',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to send recovery code.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/auth/recover-verify', (req, res) => {
    try {
      const code = String(req.body?.code ?? '');
      const nextPasscode = String(req.body?.nextPasscode ?? '');
      resetPasscodeWithRecovery(code, nextPasscode);
      const { token, expiresAt } = issueAuthToken();
      setSessionCookie(req, res, token);
      whatsappManager.addLog(
        'security',
        'success',
        'Dashboard passcode reset via WhatsApp Owner OTP'
      );
      res.json({ token, expiresAt });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Recovery failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/auth/change-passcode', requireDashboardAuth, (req, res) => {
    try {
      const currentPasscode = String(req.body?.currentPasscode ?? '');
      const nextPasscode = String(req.body?.nextPasscode ?? '');
      updatePasscode(currentPasscode, nextPasscode);
      whatsappManager.addLog(
        'security',
        'success',
        'Dashboard passcode updated by administrator'
      );
      res.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Update failed.';
      res.status(400).json({ error: message });
    }
  });

  // Protected Bot & Control Endpoints (Per-User Account Isolated)
  // Enforce maintenance mode & 10-day free trial gate on non-admin operational API endpoints
  app.use('/api', (req, res, next) => {
    const p = req.path || '';
    if (
      p === '/health' ||
      p.startsWith('/auth/') ||
      p.startsWith('/admin/') ||
      p === '/system/alert' ||
      p === '/sms/webhook' ||
      p.startsWith('/media/')
    ) {
      next();
      return;
    }

    const { token } = resolveRequestToken(req);
    const auth = verifyAuthToken(token);
    if (!auth) {
      next();
      return;
    }

    const isAdmin =
      auth.role === 'admin' ||
      auth.email.toLowerCase() === 'affulnana112@gmail.com' ||
      userManager.isAdminUser(auth.userId);
    if (isAdmin) {
      next();
      return;
    }

    const maint = ipFirewall.getMaintenance();
    if (maint.enabled) {
      res.status(503).json({
        error: maint.message,
        maintenance: true,
      });
      return;
    }

    if (userManager.isUserTrialExpired(auth.userId)) {
      res.status(402).json({
        error:
          'Your 10-day free trial has ended. Upgrade to Pro or contact the administrator to continue.',
        trialExpired: true,
      });
      return;
    }

    next();
  });

  app.get('/api/bot/state', requireDashboardAuth, (req, res) => {
    const mgr = getWhatsAppManager((req as any).auth?.userId);
    res.json({
      state: mgr.getState(),
      logs: mgr.getLogs(),
    });
  });

  app.post('/api/bot/connect', requireDashboardAuth, async (req, res) => {
    try {
      const userId = (req as any).auth?.userId;
      adminWorkflow.assertUserCanConnect(userId);
      const mgr = getWhatsAppManager(userId);
      if (!mgr.hasRegisteredSession()) {
        res.status(400).json({
          error:
            'No saved WhatsApp session found for this account. Enter your phone number to generate a pairing code.',
        });
        return;
      }
      await mgr.connect();
      res.json({ ok: true, state: mgr.getState() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Connection failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/bot/pair', requireDashboardAuth, async (req, res) => {
    try {
      const userId = (req as any).auth?.userId;
      adminWorkflow.assertUserCanConnect(userId);
      const mgr = getWhatsAppManager(userId);
      const phoneNumber = String(req.body?.phoneNumber ?? '');
      const pairingCode = await mgr.requestPairingCode(phoneNumber);
      res.json({
        ok: true,
        pairingCode,
        state: mgr.getState(),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate pairing code.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/bot/pair-qr', requireDashboardAuth, async (req, res) => {
    try {
      const userId = (req as any).auth?.userId;
      adminWorkflow.assertUserCanConnect(userId);
      const mgr = getWhatsAppManager(userId);
      const qrCodeDataUrl = await mgr.requestQrCode();
      res.json({
        ok: true,
        qrCodeDataUrl,
        state: mgr.getState(),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate QR code.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/bot/test-self', requireDashboardAuth, async (req, res) => {
    try {
      const mgr = getWhatsAppManager((req as any).auth?.userId);
      const result = await mgr.sendSelfTestPing();
      res.json({ ...result, state: mgr.getState() });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Self-chat diagnostic ping failed.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/system/diagnostics', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId?: string; email?: string; role?: string } | undefined;
    const mgr = getWhatsAppManager(auth?.userId);
    const st = mgr.getState();
    const safeUser = auth?.userId ? userManager.getSafeUserById(auth.userId) : undefined;
    res.json({
      ok: true,
      timestamp: new Date().toISOString(),
      services: {
        geminiConfigured: geminiService.isConfigured(),
        cloudSqlConfigured: isCloudSqlConfigured(),
        firebaseAdminReady: Boolean(adminAuth),
        whatsappStatus: st.status,
        commandsCount: st.totalCommandsCount,
        batteryLevel: st.batteryLevel ?? null,
        phonePlugged: st.phonePlugged ?? null,
      },
      account: safeUser
        ? {
            plan: safeUser.plan,
            daysRemaining: safeUser.daysRemaining,
            isTrialExpired: safeUser.isTrialExpired,
            trialExpiresAt: safeUser.trialExpiresAt ?? null,
          }
        : null,
    });
  });

  // Cached Audio Stream & Download Endpoint for In-Web Command Playback (.play / .audius / .audiodl)
  app.get('/api/media/cached-audio/:id', (req, res) => {
    const entry = getCachedAudio(req.params.id);
    if (!entry) {
      res.status(404).send('Audio expired or not found. Re-run .play command.');
      return;
    }
    const total = entry.buffer.length;
    const isDownload = req.query.download === '1';
    res.setHeader('Content-Type', entry.contentType || 'audio/mpeg');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=1800');
    if (isDownload) {
      res.setHeader('Content-Disposition', `attachment; filename="${entry.filename}"`);
    }
    const range = req.headers.range;
    if (range && !isDownload) {
      const m = String(range).match(/bytes=(\d*)-(\d*)/);
      if (m) {
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
        if (start >= 0 && start <= end && end < total) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          res.send(entry.buffer.subarray(start, end + 1));
          return;
        }
      }
    }
    res.setHeader('Content-Length', String(total));
    res.send(entry.buffer);
  });

  // Resolve and stream full-length MP3 track by song query
  app.get('/api/media/play-query', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q) {
        res.status(400).send('Missing song query parameter ?q=');
        return;
      }
      const isDownload = req.query.download === '1';
      const track = await resolveBestFullTrackForApi(q);
      const total = track.buffer.length;
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      if (isDownload) {
        res.setHeader('Content-Disposition', `attachment; filename="${track.filename}"`);
      }
      const range = req.headers.range;
      if (range && !isDownload) {
        const m = String(range).match(/bytes=(\d*)-(\d*)/);
        if (m) {
          const start = m[1] ? parseInt(m[1], 10) : 0;
          const end = m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
          if (start >= 0 && start <= end && end < total) {
            res.status(206);
            res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
            res.setHeader('Content-Length', String(end - start + 1));
            res.send(track.buffer.subarray(start, end + 1));
            return;
          }
        }
      }
      res.setHeader('Content-Length', String(total));
      res.send(track.buffer);
    } catch (err) {
      res.status(404).send(err instanceof Error ? err.message : 'Track unavailable');
    }
  });

  // Universal In-Web Music Engine (Live 2026 Global/Regional Charts + Full-Length MP3 Engine)
  app.get('/api/media/search-music', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q) {
        return res.json({ tracks: [] });
      }

      const qLow = q.toLowerCase();
      const mapFullTrackUrls = (artist: string, title: string) => {
        const cleanQuery = `${artist} ${title}`.trim();
        return {
          streamUrl: `/api/media/play-query?q=${encodeURIComponent(cleanQuery)}`,
          downloadUrl: `/api/media/play-query?q=${encodeURIComponent(cleanQuery)}&download=1`,
        };
      };

      const parseItunesRss = (json: any, genreLabel: string) => {
        const entries = json?.feed?.entry;
        if (!Array.isArray(entries)) return [];
        return entries
          .map((e: any, idx: number) => {
            const title = String(e?.['im:name']?.label || '').trim();
            const artist = String(e?.['im:artist']?.label || '').trim();
            if (!title || !artist) return null;
            const images = Array.isArray(e?.['im:image']) ? e['im:image'] : [];
            const rawImg = String(images[images.length - 1]?.label || '');
            const coverUrl = rawImg
              ? rawImg.replace(/\d+x\d+bb/, '600x600bb')
              : '/assets/images/music_studio_cover.jpg';
            const releaseDate = String(e?.['im:releaseDate']?.label || '');
            const year = releaseDate ? releaseDate.slice(0, 4) : '2026';
            const urls = mapFullTrackUrls(artist, title);
            return {
              id: `chart_it_${e?.id?.attributes?.['im:id'] || idx}_${Date.now()}`,
              title,
              artist,
              album: String(e?.['im:collection']?.['im:name']?.label || 'Chart Single'),
              genre: String(e?.category?.attributes?.label || genreLabel),
              durationSec: 205,
              coverUrl,
              ...urls,
              year,
              isFullTrack: true,
              source: 'Live Chart · Full MP3',
            };
          })
          .filter(Boolean) as any[];
      };

      const parseDeezerList = (json: any, genreLabel: string) => {
        const data = json?.data;
        if (!Array.isArray(data)) return [];
        return data
          .filter((t: any) => t?.title && t?.artist?.name)
          .map((t: any) => {
            const title = String(t.title).trim();
            const artist = String(t.artist.name).trim();
            const urls = mapFullTrackUrls(artist, title);
            return {
              id: `dz_${t.id}`,
              title,
              artist,
              album: t.album?.title || 'Single',
              genre: genreLabel,
              durationSec: Number(t.duration) || 200,
              coverUrl:
                t.album?.cover_big ||
                t.album?.cover_medium ||
                '/assets/images/music_studio_cover.jpg',
              ...urls,
              year: '2026',
              isFullTrack: true,
              source: 'Full Track Engine',
            };
          });
      };

      let tracks: any[] = [];
      const seenKeys = new Set<string>();
      const pushUnique = (list: any[]) => {
        for (const item of list) {
          if (!item) continue;
          const cleanT = String(item.title).toLowerCase().replace(/\s*[\(\[].*?[\)\]]/g, '').trim();
          const cleanA = String(item.artist).toLowerCase().split(/[,&]/)[0].trim();
          const key = `${cleanA}::${cleanT}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          tracks.push(item);
        }
      };

      // Station & Live Chart Modes (No stale compilation searches or obscure old tracks)
      if (/^(top global hits|trending|global hits|top hits|chart: global)$/i.test(qLow)) {
        const [dzGlobal, itUs, itNg] = await Promise.allSettled([
          fetch('https://api.deezer.com/chart/0/tracks?limit=24', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})),
          fetch('https://itunes.apple.com/us/rss/topsongs/limit=24/json', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})),
          fetch('https://itunes.apple.com/ng/rss/topsongs/limit=10/json', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})),
        ]);
        if (dzGlobal.status === 'fulfilled') pushUnique(parseDeezerList(dzGlobal.value, 'Global Chart'));
        if (itUs.status === 'fulfilled') pushUnique(parseItunesRss(itUs.value, 'Global Top'));
        if (itNg.status === 'fulfilled') pushUnique(parseItunesRss(itNg.value, 'Afrobeats Chart'));
      } else if (/afrobeats/i.test(qLow)) {
        const [itNg, itGh, dzAf] = await Promise.allSettled([
          fetch('https://itunes.apple.com/ng/rss/topsongs/limit=25/json', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})),
          fetch('https://itunes.apple.com/gh/rss/topsongs/limit=15/json', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})),
          fetch('https://api.deezer.com/chart/2/tracks?limit=15', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})),
        ]);
        if (itNg.status === 'fulfilled') pushUnique(parseItunesRss(itNg.value, 'Afrobeats'));
        if (itGh.status === 'fulfilled') pushUnique(parseItunesRss(itGh.value, 'Afrobeats'));
        if (dzAf.status === 'fulfilled') pushUnique(parseDeezerList(dzAf.value, 'Afrobeats'));
      } else if (/amapiano/i.test(qLow)) {
        const [itZa, dzSearch] = await Promise.allSettled([
          fetch('https://itunes.apple.com/za/rss/topsongs/limit=25/json', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})),
          fetch('https://api.deezer.com/search?q=amapiano&limit=12', { signal: AbortSignal.timeout(6000) }).then((r) => (r.ok ? r.json() : {})),
        ]);
        if (itZa.status === 'fulfilled') pushUnique(parseItunesRss(itZa.value, 'Amapiano'));
        if (dzSearch.status === 'fulfilled') pushUnique(parseDeezerList(dzSearch.value, 'Amapiano'));
      } else if (/^(chart:\s*)?(hip[- ]?hop|rap)/i.test(qLow) && qLow.length < 30) {
        const dzHip = await fetch('https://api.deezer.com/chart/116/tracks?limit=25', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
        pushUnique(parseDeezerList(dzHip, 'Hip-Hop / Rap'));
      } else if (/^(chart:\s*)?(r&b|rnb|soul)/i.test(qLow) && qLow.length < 25) {
        const dzRnb = await fetch('https://api.deezer.com/chart/165/tracks?limit=25', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
        pushUnique(parseDeezerList(dzRnb, 'R&B / Soul'));
      } else if (/^(chart:\s*)?(pop hits|pop)$/i.test(qLow)) {
        const dzPop = await fetch('https://api.deezer.com/chart/132/tracks?limit=25', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
        pushUnique(parseDeezerList(dzPop, 'Pop Hits'));
      } else if (/^(chart:\s*)?electronic/i.test(qLow) && qLow.length < 28) {
        const dzElec = await fetch('https://api.deezer.com/chart/113/tracks?limit=25', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
        pushUnique(parseDeezerList(dzElec, 'Electronic'));
      } else if (/^(chart:\s*)?reggae/i.test(qLow) && qLow.length < 25) {
        const dzReg = await fetch('https://api.deezer.com/chart/144/tracks?limit=25', { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
        pushUnique(parseDeezerList(dzReg, 'Reggae / Dancehall'));
      } else {
        // Direct user search (artist, song, album, or Lo-Fi/Gospel)
        const wantAudius = /\b(lofi|lo-fi|chill beats|synthwave|instrumental|audius)\b/i.test(qLow);
        const [dzRes, itRes, enhancedRes, audiusRes] = await Promise.allSettled([
          fetch(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=18`, { signal: AbortSignal.timeout(6000) }).then((r) => (r.ok ? r.json() : { data: [] })),
          fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=18`, { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : { results: [] })),
          searchEnhancedCatalogTracks(q),
          wantAudius
            ? fetch(`https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=MARISEL_X_ULTRA&limit=15`, { signal: AbortSignal.timeout(6500) }).then((r) => (r.ok ? r.json() : { data: [] }))
            : Promise.resolve({ data: [] }),
        ]);

        if (dzRes.status === 'fulfilled') pushUnique(parseDeezerList(dzRes.value, 'Music'));
        if (itRes.status === 'fulfilled' && Array.isArray((itRes.value as any)?.results)) {
          const itList = (itRes.value as any).results
            .filter((t: any) => t?.trackName && t?.artistName)
            .map((t: any) => {
              const title = String(t.trackName).trim();
              const artist = String(t.artistName).trim();
              const urls = mapFullTrackUrls(artist, title);
              return {
                id: `itunes_${t.trackId}`,
                title,
                artist,
                album: t.collectionName || 'Single',
                genre: t.primaryGenreName || 'Music',
                durationSec: t.trackTimeMillis ? Math.round(t.trackTimeMillis / 1000) : 200,
                coverUrl:
                  (t.artworkUrl100 || '').replace('100x100bb', '600x600bb') ||
                  '/assets/images/music_studio_cover.jpg',
                ...urls,
                year: t.releaseDate ? String(t.releaseDate).slice(0, 4) : '2026',
                isFullTrack: true,
                source: 'Full Track Engine',
              };
            });
          pushUnique(itList);
        }
        if (enhancedRes.status === 'fulfilled' && Array.isArray(enhancedRes.value)) {
          pushUnique(enhancedRes.value);
        }
        if (audiusRes.status === 'fulfilled' && Array.isArray((audiusRes.value as any)?.data)) {
          const audList = (audiusRes.value as any).data
            .filter((t: any) => t?.id && t?.title && t.is_streamable === true)
            .map((t: any) => {
              const rawStream = `https://api.audius.co/v1/tracks/${encodeURIComponent(t.id)}/stream?app_name=MARISEL_X_ULTRA`;
              const artistName = t.user?.name || 'Artist';
              return {
                id: `audius_${t.id}`,
                title: t.title,
                artist: artistName,
                album: t.mood || 'Full Master',
                genre: t.genre || 'Beats',
                durationSec: Number(t.duration) || 180,
                coverUrl:
                  t.artwork?.['480x480'] ||
                  t.artwork?.['1000x1000'] ||
                  '/assets/images/music_studio_cover.jpg',
                streamUrl: `/api/media/stream-audio?url=${encodeURIComponent(rawStream)}`,
                downloadUrl: `/api/media/download-audio?url=${encodeURIComponent(rawStream)}&title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(artistName)}`,
                year: t.release_date ? String(t.release_date).slice(0, 4) : '2026',
                isFullTrack: true,
                source: 'Audius Master',
              };
            });
          pushUnique(audList);
        }
      }

      tracks = tracks.slice(0, 32);
      res.json({ tracks, total: tracks.length });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to search music catalogue';
      res.status(500).json({ error: msg, tracks: [] });
    }
  });

  // Live Lyrics Lookup Endpoint
  app.get('/api/media/lyrics', async (req, res) => {
    try {
      const artist = String(req.query.artist || '').trim();
      const rawTitle = String(req.query.title || '').trim();
      if (!artist || !rawTitle) {
        return res.status(400).json({ error: 'Artist and title are required.', lyrics: null });
      }
      const cleanTitle = rawTitle
        .replace(/\s*[\(\[].*?[\)\]]/g, '')
        .replace(/\s+feat\..*$/i, '')
        .trim();

      const tryFetchLyrics = async (a: string, t: string): Promise<string | null> => {
        const resp = await fetch(
          `https://api.lyrics.ovh/v1/${encodeURIComponent(a)}/${encodeURIComponent(t)}`,
          { signal: AbortSignal.timeout(5500) }
        );
        if (!resp.ok) return null;
        const json = (await resp.json()) as any;
        return typeof json?.lyrics === 'string' && json.lyrics.trim() ? json.lyrics.trim() : null;
      };

      let lyrics = await tryFetchLyrics(artist, rawTitle);
      if (!lyrics && cleanTitle && cleanTitle !== rawTitle) {
        lyrics = await tryFetchLyrics(artist, cleanTitle);
      }

      if (!lyrics) {
        return res.json({ lyrics: null, message: 'No synced lyrics found for this recording.' });
      }
      res.json({ lyrics, source: 'lyrics.ovh' });
    } catch {
      res.json({ lyrics: null, message: 'Lyrics lookup timed out. Try another track.' });
    }
  });

  // Same-Origin Audio Stream Proxy (Enables Web Audio EQ + AnalyserNode without CORS blocks)
  app.get('/api/media/stream-audio', async (req, res) => {
    try {
      const targetUrl = String(req.query.url || '');
      if (!targetUrl || !targetUrl.startsWith('http')) {
        return res.status(400).send('Invalid audio URL');
      }
      const headers: Record<string, string> = {};
      if (req.headers.range) {
        headers.Range = String(req.headers.range);
      }
      const upstream = await fetch(targetUrl, { headers, redirect: 'follow' });
      if (!upstream.ok && upstream.status !== 206) {
        return res.status(502).send('Upstream audio unavailable');
      }
      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'audio/mpeg');
      res.setHeader('Accept-Ranges', 'bytes');
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      const contentLen = upstream.headers.get('content-length');
      if (contentLen) res.setHeader('Content-Length', contentLen);
      res.setHeader('Cache-Control', 'public, max-age=600');

      if (!upstream.body) {
        return res.end();
      }
      const reader = upstream.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.writableEnded) res.write(value);
      }
      if (!res.writableEnded) res.end();
    } catch {
      if (!res.headersSent) res.status(500).send('Audio stream error');
    }
  });

  // Direct In-Web Audio Downloader Proxy (Forces direct MP3 file attachment)
  app.get('/api/media/download-audio', async (req, res) => {
    try {
      const targetUrl = String(req.query.url || '');
      const title = String(req.query.title || 'track').replace(/[^\w\s.-]/g, '_');
      const artist = String(req.query.artist || 'music').replace(/[^\w\s.-]/g, '_');
      const filename = `${artist} - ${title}.mp3`;

      if (!targetUrl || !targetUrl.startsWith('http')) {
        return res.status(400).send('Invalid or missing audio URL');
      }

      const audioResponse = await fetch(targetUrl, { redirect: 'follow' });
      if (!audioResponse.ok || !audioResponse.body) {
        return res.status(502).send('Failed to fetch audio stream');
      }

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      const contentLen = audioResponse.headers.get('content-length');
      if (contentLen) res.setHeader('Content-Length', contentLen);
      const reader = audioResponse.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.writableEnded) res.write(value);
      }
      if (!res.writableEnded) res.end();
    } catch (err) {
      console.error('Audio download proxy error:', err);
      if (!res.headersSent) res.status(500).send('Error streaming audio');
    }
  });

  // Universal In-Web Movie & Cinema Engine (Verified 206 Feature Films + OMDB Global Metadata + In-Web Range Stream)
  app.get('/api/media/search-movies', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();

      const makeProxiedVideo = (rawUrl: string, title: string) => ({
        videoUrl: `/api/media/stream-video?url=${encodeURIComponent(rawUrl)}`,
        downloadUrl: `/api/media/download-video?url=${encodeURIComponent(rawUrl)}&title=${encodeURIComponent(title)}`,
      });

      const cinemaCatalog = [
        {
          id: 'tears_of_steel',
          title: 'Tears of Steel',
          year: '2012',
          rating: '8.4/10',
          genre: 'Sci-Fi / Cyberpunk',
          director: 'Ian Hubert',
          cast: 'Derek de Lint, Sergio Hasselbaink',
          posterUrl: '/assets/images/cinema_scifi_poster.jpg',
          synopsis: 'In a dystopian future Amsterdam, a group of desperate warriors and scientists try to save humanity by staging a crucial event in time.',
          ...makeProxiedVideo('https://archive.org/download/Tears-of-Steel/tears_of_steel_1080p.mp4', 'Tears_of_Steel'),
          quality: '1080p Full HD',
          runtime: '12m',
          isFullFeature: true,
        },
        {
          id: 'elephants_dream',
          title: 'Elephants Dream',
          year: '2006',
          rating: '7.8/10',
          genre: 'Sci-Fi / Thriller',
          director: 'Bassam Kurdali',
          cast: 'Cas Jansen, Tygo Gernandt',
          posterUrl: '/assets/images/cinema_action_poster.jpg',
          synopsis: 'Two travelers wander through the surreal labyrinthine core of an infinite, self-evolving technological supercomputer.',
          ...makeProxiedVideo('https://archive.org/download/ElephantsDream/ed_1024.mp4', 'Elephants_Dream'),
          quality: '1024p HD',
          runtime: '11m',
          isFullFeature: true,
        },
        {
          id: 'big_buck_bunny',
          title: 'Big Buck Bunny',
          year: '2008',
          rating: '8.6/10',
          genre: 'Animation / Adventure',
          director: 'Sacha Goedegebure',
          cast: 'Blender Animation Studio',
          posterUrl: '/assets/images/cinema_fantasy_poster.jpg',
          synopsis: 'A gentle forest giant confronts a trio of mischievous rodents after they push his patience too far.',
          ...makeProxiedVideo('https://archive.org/download/BigBuckBunny_328/BigBuckBunny_512kb.mp4', 'Big_Buck_Bunny'),
          quality: 'HD Feature',
          runtime: '10m',
          isFullFeature: true,
        },
        {
          id: 'assignment_outer_space',
          title: 'Assignment Outer Space',
          year: '1960',
          rating: '7.4/10',
          genre: 'Sci-Fi / Space Adventure',
          director: 'Antonio Margheriti',
          cast: 'Rik Van Nutter, Gabriella Farinon',
          posterUrl: '/assets/images/cinema_scifi_poster.jpg',
          synopsis: 'A journalist assigned to an orbital space station becomes humanity’s last hope when a runaway photonic spacecraft threatens Earth.',
          ...makeProxiedVideo('https://archive.org/download/Assignment_Outer_Space/Assignment_Outer_Space.mp4', 'Assignment_Outer_Space'),
          quality: 'Feature Film',
          runtime: '1h 13m',
          isFullFeature: true,
        },
        {
          id: 'killers_from_space',
          title: 'Killers from Space',
          year: '1954',
          rating: '7.1/10',
          genre: 'Sci-Fi / Thriller',
          director: 'W. Lee Wilder',
          cast: 'Peter Graves, James Seay',
          posterUrl: '/assets/images/cinema_action_poster.jpg',
          synopsis: 'An atomic scientist survives a mysterious plane crash only to uncover an extraterrestrial base preparing an invasion beneath the desert.',
          ...makeProxiedVideo('https://archive.org/download/Killers_from_space/Killers_from_space.mp4', 'Killers_from_Space'),
          quality: 'Feature Film',
          runtime: '1h 11m',
          isFullFeature: true,
        },
        {
          id: 'nosferatu_symphony',
          title: 'Nosferatu: Symphony of Horror',
          year: '1922',
          rating: '8.2/10',
          genre: 'Horror / Classic Fantasy',
          director: 'F.W. Murnau',
          cast: 'Max Schreck, Greta Schröder',
          posterUrl: '/assets/images/cinema_fantasy_poster.jpg',
          synopsis: 'Vampire Count Orlok expresses interest in a new residence and becomes obsessed with his real estate agent’s wife in this landmark Gothic thriller.',
          ...makeProxiedVideo('https://archive.org/download/Nosferatu_most_complete_version_93_mins./Nosferatu_1922_Symphony_of_Horror_512kb.mp4', 'Nosferatu_1922'),
          quality: 'Restored Feature',
          runtime: '1h 33m',
          isFullFeature: true,
        },
      ];

      const searchTerm = q || 'space sci-fi';

      // Fetch real open feature-length MP4s (verified 206 streamable server-side, played 100% in-web) + OMDB metadata in parallel
      const resolveOpenFilms = async () => {
        try {
          const searchUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(searchTerm)}+AND+collection:(feature_films+OR+opensource_movies)+AND+format:(MPEG4)&fl[]=identifier,title,year,description,creator&sort[]=downloads+desc&rows=8&output=json`;
          const sRes = await fetch(searchUrl, { signal: AbortSignal.timeout(5000) });
          if (!sRes.ok) return [];
          const sData = (await sRes.json()) as any;
          const docs = Array.isArray(sData?.response?.docs) ? sData.response.docs : [];
          const resolved = await Promise.all(
            docs.slice(0, 5).map(async (doc: any, idx: number) => {
              try {
                const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}/files`, {
                  signal: AbortSignal.timeout(4000),
                });
                if (!metaRes.ok) return null;
                const metaJson = (await metaRes.json()) as any;
                const files = Array.isArray(metaJson?.result) ? metaJson.result : [];
                const mp4 = files.find(
                  (f: any) =>
                    typeof f?.name === 'string' &&
                    f.name.toLowerCase().endsWith('.mp4') &&
                    Number(f.size || 0) > 2_000_000 &&
                    Number(f.size || 0) < 1_500_000_000
                );
                if (!mp4) return null;
                const rawMp4Url = `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${mp4.name.split('/').map(encodeURIComponent).join('/')}`;
                // Verify stream responds with 200 or 206 before returning
                const probe = await fetch(rawMp4Url, {
                  headers: { Range: 'bytes=0-1023' },
                  redirect: 'follow',
                  signal: AbortSignal.timeout(3500),
                }).catch(() => null);
                if (!probe || (!probe.ok && probe.status !== 206)) {
                  return null;
                }
                const cleanDesc = String(doc.description || '')
                  .replace(/<[^>]+>/g, ' ')
                  .replace(/\s+/g, ' ')
                  .trim();
                const fallbackPoster = cinemaCatalog[idx % cinemaCatalog.length].posterUrl;
                const proxied = makeProxiedVideo(rawMp4Url, String(doc.title || doc.identifier));
                return {
                  id: `film_${doc.identifier}`,
                  title: String(doc.title || doc.identifier),
                  year: doc.year ? String(doc.year) : 'Feature',
                  rating: '7.9/10',
                  genre: 'Full Feature Cinema',
                  director: Array.isArray(doc.creator) ? doc.creator[0] : doc.creator || 'Studio Feature',
                  cast: 'Feature Cast',
                  posterUrl: fallbackPoster,
                  synopsis: cleanDesc.slice(0, 260) || 'Full-length feature film ready for instant in-web playback and MP4 download.',
                  ...proxied,
                  quality: 'HD Feature MP4',
                  runtime: mp4.length ? `${Math.max(1, Math.round(Number(mp4.length) / 60))}m` : 'Feature',
                  isFullFeature: true,
                };
              } catch {
                return null;
              }
            })
          );
          return resolved.filter(Boolean);
        } catch {
          return [];
        }
      };

      const resolveOmdb = async () => {
        if (!q) return [];
        try {
          const omdbRes = await fetch(`https://www.omdbapi.com/?apikey=trilogy&s=${encodeURIComponent(q)}&type=movie`, {
            signal: AbortSignal.timeout(5000),
          });
          if (!omdbRes.ok) return [];
          const omdbData = (await omdbRes.json()) as any;
          if (!Array.isArray(omdbData?.Search)) return [];
          return omdbData.Search.slice(0, 8).map((m: any, idx: number) => {
            const sampleStream = cinemaCatalog[idx % cinemaCatalog.length];
            return {
              id: m.imdbID,
              imdbId: m.imdbID,
              title: m.Title,
              year: m.Year,
              rating: 'IMDb Indexed',
              genre: 'Global Cinema',
              director: 'Open to load IMDb dossier',
              cast: 'Open to load IMDb cast',
              posterUrl: m.Poster && m.Poster !== 'N/A' ? m.Poster : sampleStream.posterUrl,
              synopsis: `Global cinema title "${m.Title}" (${m.Year}). Stream paired HD showcase reel inside the web player and explore full IMDb credits.`,
              videoUrl: sampleStream.videoUrl,
              downloadUrl: sampleStream.downloadUrl,
              quality: '1080p Full HD',
              runtime: 'Feature',
              isFullFeature: false,
            };
          });
        } catch {
          return [];
        }
      };

      const [openFilms, liveMovies] = await Promise.all([resolveOpenFilms(), resolveOmdb()]);

      const matchingCatalog = !q
        ? cinemaCatalog
        : cinemaCatalog.filter(
            (m) =>
              m.title.toLowerCase().includes(q.toLowerCase()) ||
              m.genre.toLowerCase().includes(q.toLowerCase()) ||
              m.synopsis.toLowerCase().includes(q.toLowerCase())
          );

      const seenIds = new Set<string>();
      const combined = [...openFilms, ...matchingCatalog, ...liveMovies].filter((m: any) => {
        if (!m || seenIds.has(m.id)) return false;
        seenIds.add(m.id);
        return true;
      });

      res.json({ movies: combined.length > 0 ? combined : cinemaCatalog, total: combined.length });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to search movie catalogue';
      res.status(500).json({ error: msg, movies: [] });
    }
  });

  // Rich Movie Dossier Lookup (IMDb metadata via OMDB)
  app.get('/api/media/movie-details', async (req, res) => {
    try {
      const imdbId = String(req.query.id || '').trim();
      if (!imdbId || !imdbId.startsWith('tt')) {
        return res.json({ details: null });
      }
      const r = await fetch(`https://www.omdbapi.com/?apikey=trilogy&i=${encodeURIComponent(imdbId)}&plot=full`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) return res.json({ details: null });
      const data = (await r.json()) as any;
      if (data?.Response !== 'True') return res.json({ details: null });
      res.json({
        details: {
          director: data.Director,
          cast: data.Actors,
          rating: data.imdbRating && data.imdbRating !== 'N/A' ? `${data.imdbRating}/10` : undefined,
          genre: data.Genre,
          runtime: data.Runtime,
          synopsis: data.Plot,
          awards: data.Awards !== 'N/A' ? data.Awards : undefined,
          country: data.Country,
        },
      });
    } catch {
      res.json({ details: null });
    }
  });

  // In-Web Video Streaming Proxy (Supports HTTP Range 206 for instant seeking inside HTML5 video)
  app.get('/api/media/stream-video', async (req, res) => {
    try {
      const targetUrl = String(req.query.url || '');
      if (!targetUrl || !targetUrl.startsWith('http')) {
        return res.status(400).send('Invalid video URL');
      }
      const headers: Record<string, string> = {};
      if (req.headers.range) {
        headers.Range = String(req.headers.range);
      }
      const upstream = await fetch(targetUrl, { headers, redirect: 'follow' });
      if (!upstream.ok && upstream.status !== 206) {
        return res.status(502).send('Failed to stream video');
      }
      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      res.setHeader('Cache-Control', 'public, max-age=600');

      if (!upstream.body) return res.end();
      const reader = upstream.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.writableEnded) res.write(value);
      }
      if (!res.writableEnded) res.end();
    } catch (err) {
      console.error('Video stream proxy error:', err);
      if (!res.headersSent) res.status(500).send('Error streaming video');
    }
  });

  // Direct In-Web Video Downloader Proxy (Forces direct MP4 file attachment)
  app.get('/api/media/download-video', async (req, res) => {
    try {
      const targetUrl = String(req.query.url || '');
      const title = String(req.query.title || 'movie').replace(/[^\w\s.-]/g, '_');
      const filename = `${title}.mp4`;

      if (!targetUrl || !targetUrl.startsWith('http')) {
        return res.status(400).send('Invalid or missing video URL');
      }

      const videoResponse = await fetch(targetUrl, { redirect: 'follow' });
      if (!videoResponse.ok || !videoResponse.body) {
        return res.status(502).send('Failed to fetch video stream');
      }

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      const contentLen = videoResponse.headers.get('content-length');
      if (contentLen) res.setHeader('Content-Length', contentLen);
      const reader = videoResponse.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.writableEnded) res.write(value);
      }
      if (!res.writableEnded) res.end();
    } catch (err) {
      console.error('Video download proxy error:', err);
      if (!res.headersSent) res.status(500).send('Error streaming video');
    }
  });

  app.post('/api/bot/disconnect', requireDashboardAuth, async (req, res) => {
    try {
      const mgr = getWhatsAppManager((req as any).auth?.userId);
      const clearSession = Boolean(req.body?.clearSession);
      await mgr.disconnect(clearSession);
      res.json({ ok: true, state: mgr.getState() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Disconnect failed.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/commands', requireDashboardAuth, (req, res) => {
    const store = getConfigStore((req as any).auth?.userId);
    const stats = store.getStats();
    const commands = commandRegistry.listDefinitions().map((cmd) => ({
      ...cmd,
      usageCount: stats.commandUsageByName[cmd.name] || 0,
    }));
    res.json({ commands, totalCount: commandRegistry.count() });
  });

  app.post('/api/commands/run', requireDashboardAuth, async (req, res) => {
    try {
      const mgr = getWhatsAppManager((req as any).auth?.userId);
      const command = String(req.body?.command ?? '');
      const result = await mgr.executeDashboardCommand(command);
      res.json({
        ...result,
        state: mgr.getState(),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Command execution failed.';
      res.status(400).json({ error: message });
    }
  });

  // ========================================================================
  // Live Public Virtual Temp Numbers Directory (Quackr.io) + Live Webhook SMS Inbox
  // ========================================================================
  const inboundSmsMessages: Array<{
    id: string;
    to: string;
    from: string;
    body: string;
    otp: string | null;
    receivedAt: string;
    source: string;
  }> = [];

  function decodeHtmlEntities(str: string): string {
    return str
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&#x27;/g, "'")
      .replace(/&nbsp;/g, ' ');
  }

  app.get('/api/temp-sms/numbers', requireDashboardAuth, async (_req, res) => {
    try {
      const r = await fetch('https://anonymsms.com/free-phone-numbers', {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html',
        },
        signal: AbortSignal.timeout(9500),
      });
      if (!r.ok) {
        throw new Error(`Virtual SMS directory responded with HTTP ${r.status}`);
      }
      const html = await r.text();
      const matches = [
        ...html.matchAll(/<a[^>]*href="\/number\/(\d{7,16})"[^>]*>([\s\S]*?)<\/a>/gi),
      ];
      const seen = new Set<string>();
      const numbers = matches
        .map((m) => {
          const digits = m[1];
          if (seen.has(digits)) return null;
          seen.add(digits);
          const cleanText = decodeHtmlEntities(
            m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
          );
          const countryMatch = cleanText.match(
            /\+\d+\s+(.+?)\s+(\d+)\s+(just now|\d+[smhd]\s+ago|[\d/:,\s]+)$/i
          );
          const country = countryMatch ? countryMatch[1].trim() : 'International';
          const messageCount = countryMatch ? Number(countryMatch[2]) : 0;
          const lastActivity = countryMatch ? countryMatch[3].trim() : 'Active';
          return {
            id: digits,
            number: `+${digits}`,
            country,
            messageCount,
            lastActivity,
            status: 'Online',
          };
        })
        .filter(Boolean);

      res.json({ numbers, total: numbers.length, syncedAt: new Date().toISOString() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to sync public numbers';
      res.status(502).json({ error: message, numbers: [] });
    }
  });

  app.get('/api/temp-sms/inbox/:digits', requireDashboardAuth, async (req, res) => {
    const digits = String(req.params.digits || '').replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 16) {
      res.status(400).json({ error: 'Invalid virtual phone number.' });
      return;
    }
    const matchedWebhooks = inboundSmsMessages.filter(
      (m) => m.to.includes(digits) || m.to.includes(`+${digits}`)
    );

    try {
      const r = await fetch(`https://anonymsms.com/number/${digits}`, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) {
        throw new Error(`Inbox fetch failed (${r.status})`);
      }
      const html = await r.text();
      const cards = [
        ...html.matchAll(
          /<div class="ring-gradient rounded-2xl bg-white\/\[0\.03\] p-5">([\s\S]*?)<\/p>/gi
        ),
      ];
      const parsedMessages = cards.map((c, idx) => {
        const block = c[1];
        const senderMatch = block.match(/<a[^>]*>([\s\S]*?)<\/a>/i);
        const timeMatch = block.match(/<time[^>]*dateTime="([^"]+)"[^>]*>([\s\S]*?)<\/time>/i);
        const bodyMatch = block.match(/<p[^>]*>([\s\S]*)$/i);
        const from = decodeHtmlEntities(
          (senderMatch?.[1] || 'Service').replace(/<[^>]+>/g, '').trim()
        );
        const receivedAt = timeMatch?.[1] || new Date().toISOString();
        const body = decodeHtmlEntities(
          (bodyMatch?.[1] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        );
        const otpMatch = body.match(/\b(\d{4,8})\b/) || body.match(/\b(\d{3}-\d{3})\b/);
        return {
          id: `sms_${digits}_${idx}_${receivedAt}`,
          from,
          body,
          otp: otpMatch ? otpMatch[1].replace('-', '') : null,
          receivedAt,
        };
      });

      const messages = [...matchedWebhooks, ...parsedMessages];
      res.json({ number: `+${digits}`, messages, fetchedAt: new Date().toISOString() });
    } catch {
      res.json({ number: `+${digits}`, messages: [...matchedWebhooks], fetchedAt: new Date().toISOString() });
    }
  });

  // Live Inbound Webhook for real SMS Gateways (TextBee, Twilio, Android SMS Forwarder, MacroDroid)
  app.post('/api/sms/webhook', (req, res) => {
    const bodyText = String(
      req.body?.body ?? req.body?.Body ?? req.body?.message ?? req.body?.text ?? ''
    ).trim();
    const toNum = String(req.body?.to ?? req.body?.To ?? req.body?.recipient ?? 'Gateway Inbox').trim();
    const fromNum = String(req.body?.from ?? req.body?.From ?? req.body?.sender ?? 'Carrier').trim();
    const source = String(req.body?.source ?? 'Webhook Gateway').trim();

    if (!bodyText) {
      res.status(400).json({ error: 'SMS body text is required.' });
      return;
    }

    const otpMatch = bodyText.match(/\b(\d{4,8})\b/);
    const entry = {
      id: `sms_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      to: toNum,
      from: fromNum,
      body: bodyText.slice(0, 1000),
      otp: otpMatch ? otpMatch[1] : null,
      receivedAt: new Date().toISOString(),
      source,
    };
    inboundSmsMessages.unshift(entry);
    if (inboundSmsMessages.length > 100) inboundSmsMessages.pop();
    res.json({ ok: true, entry });
  });

  app.get('/api/sms/messages', requireDashboardAuth, (_req, res) => {
    res.json({ messages: inboundSmsMessages });
  });

  app.delete('/api/sms/messages', requireDashboardAuth, (_req, res) => {
    inboundSmsMessages.length = 0;
    res.json({ ok: true, messages: [] });
  });

  // ========================================================================
  // Live Disposable Temp Email Inbox (Mail.tm Real External Receiving)
  // ========================================================================
  app.post('/api/tempmail/create', requireDashboardAuth, async (_req, res) => {
    try {
      const domRes = await fetch('https://api.mail.tm/domains', {
        signal: AbortSignal.timeout(7000),
      });
      if (!domRes.ok) throw new Error('Temp mail domains unavailable.');
      const domJson = (await domRes.json()) as any;
      const activeDomain =
        domJson?.['hydra:member']?.find((d: any) => d.isActive)?.domain ||
        domJson?.['hydra:member']?.[0]?.domain;
      if (!activeDomain) throw new Error('No active Mail.tm domains available.');

      const local = `mx${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const address = `${local}@${activeDomain}`;
      const password = `Mx!${Math.random().toString(36).slice(2, 12)}99`;

      const accRes = await fetch('https://api.mail.tm/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, password }),
        signal: AbortSignal.timeout(7000),
      });
      if (!accRes.ok) {
        const errTxt = await accRes.text();
        throw new Error(`Account creation failed: ${errTxt.slice(0, 160)}`);
      }
      const accData = (await accRes.json()) as any;

      const tokRes = await fetch('https://api.mail.tm/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, password }),
        signal: AbortSignal.timeout(7000),
      });
      if (!tokRes.ok) throw new Error('Failed to authenticate temp mailbox.');
      const tokData = (await tokRes.json()) as any;

      res.json({
        id: accData.id,
        address,
        token: tokData.token,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create temp mailbox';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/tempmail/messages', requireDashboardAuth, async (req, res) => {
    const token = String(req.headers['x-mail-token'] || req.query.token || '').trim();
    if (!token) {
      res.status(400).json({ error: 'Missing temp mail token.' });
      return;
    }
    try {
      const r = await fetch('https://api.mail.tm/messages', {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(7000),
      });
      if (!r.ok) {
        res.status(r.status).json({ error: 'Failed to poll inbox.', messages: [] });
        return;
      }
      const data = (await r.json()) as any;
      const messages = (data?.['hydra:member'] || []).map((m: any) => ({
        id: m.id,
        from: m.from?.address || m.from?.name || 'Unknown',
        subject: m.subject || '(No Subject)',
        intro: m.intro || '',
        seen: Boolean(m.seen),
        createdAt: m.createdAt,
      }));
      res.json({ messages });
    } catch {
      res.status(502).json({ error: 'Upstream mailbox unreachable.', messages: [] });
    }
  });

  app.get('/api/tempmail/message/:id', requireDashboardAuth, async (req, res) => {
    const token = String(req.headers['x-mail-token'] || req.query.token || '').trim();
    if (!token) {
      res.status(400).json({ error: 'Missing temp mail token.' });
      return;
    }
    try {
      const r = await fetch(
        `https://api.mail.tm/messages/${encodeURIComponent(req.params.id)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(7000),
        }
      );
      if (!r.ok) {
        res.status(r.status).json({ error: 'Message not found.' });
        return;
      }
      const data = (await r.json()) as any;
      res.json({
        id: data.id,
        from: data.from?.address || 'Unknown',
        subject: data.subject || '(No Subject)',
        text: data.text || '',
        createdAt: data.createdAt,
      });
    } catch {
      res.status(502).json({ error: 'Failed to read message body.' });
    }
  });

  // ========================================================================
  // Live WhatsApp Reaction Giver & Auto-React Controls (Per-User Isolated)
  // ========================================================================
  app.get('/api/bot/recent-messages', requireDashboardAuth, (req, res) => {
    const mgr = getWhatsAppManager((req as any).auth?.userId);
    res.json({
      messages: mgr.getRecentMessagesForUi(35),
      autoReact: mgr.getAutoReactConfig(),
    });
  });

  app.post('/api/bot/react', requireDashboardAuth, async (req, res) => {
    try {
      const mgr = getWhatsAppManager((req as any).auth?.userId);
      const messageId = req.body?.messageId ? String(req.body.messageId) : undefined;
      const chatJid = req.body?.chatJid ? String(req.body.chatJid) : undefined;
      const emoji = String(req.body?.emoji || '🔥').trim();
      const result = await mgr.sendReaction({ messageId, chatJid, emoji });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Reaction failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/bot/autoreact', requireDashboardAuth, (req, res) => {
    const mgr = getWhatsAppManager((req as any).auth?.userId);
    const updated = mgr.setAutoReactConfig({
      enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined,
      emojis: Array.isArray(req.body?.emojis)
        ? req.body.emojis.map(String).filter(Boolean)
        : undefined,
      keyword: typeof req.body?.keyword === 'string' ? req.body.keyword : undefined,
    });
    res.json({ ok: true, autoReact: updated });
  });

  app.post('/api/bot/react-ai', requireDashboardAuth, async (req, res) => {
    try {
      const userId = (req as any).auth?.userId;
      const mgr = getWhatsAppManager(userId);
      const messageId = req.body?.messageId ? String(req.body.messageId) : undefined;
      const text = String(req.body?.text || '').trim();
      let chosenEmoji = '🔥';

      if (geminiService.isConfigured() && text) {
        try {
          const aiRes = await geminiService.generateReply(
            `react_ai_${messageId || 'msg'}`,
            `Pick the single best WhatsApp reaction emoji for this message: "${text.slice(0, 300)}"`,
            {
              userId,
              useContext: false,
              systemInstruction: 'Reply with ONLY 1 single emoji character and nothing else.',
              maxOutputTokens: 16,
              temperature: 0.4,
            }
          );
          const firstEmoji = Array.from(aiRes.trim())[0];
          if (firstEmoji) chosenEmoji = firstEmoji;
        } catch {
          // Deterministic sentiment fallback below
        }
      }

      if (chosenEmoji === '🔥' && text) {
        const lower = text.toLowerCase();
        if (/\b(haha|lol|lmao|funny|😂)\b/.test(lower)) chosenEmoji = '😂';
        else if (/\b(love|thanks|thank you|awesome|great|appreciate)\b/.test(lower)) chosenEmoji = '❤️';
        else if (/\b(wow|crazy|insane|amazing|shocking)\b/.test(lower)) chosenEmoji = '😮';
        else if (/\b(sad|sorry|bad|rip|failed)\b/.test(lower)) chosenEmoji = '😢';
        else if (/\b(win|congrats|success|launched|shipped)\b/.test(lower)) chosenEmoji = '🚀';
      }

      const result = await mgr.sendReaction({ messageId, emoji: chosenEmoji });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI reaction failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/dev-copilot/chat', requireDashboardAuth, async (req, res) => {
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }
    try {
      if (!geminiService.isConfigured()) {
        res.status(400).json({ error: 'Gemini API key is not configured. Set GEMINI_API_KEY in Settings > Secrets.' });
        return;
      }
      const reply = await geminiService.generateReply(
        'admin_dev_copilot_session',
        prompt,
        {
          useContext: true,
          systemInstruction:
            'You are the lead AI Developer clone embedded inside MARISEL-X ULTRA, a powerful WhatsApp Multi-Device bot and web platform created by MARISEL DEV. Assist admins with writing custom Baileys command plugins, designing security modules, configuring bot options, debugging logs, and providing clear, professional technical code and explanations.',
          temperature: 0.5,
          maxOutputTokens: 2048,
        }
      );
      res.json({ reply });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI developer copilot error.';
      res.status(502).json({ error: message });
    }
  });

  // Read-only Authorized Web Security & Header Audit (SSRF-protected)
  app.post('/api/cyber/audit-url', requireDashboardAuth, async (req, res) => {
    const raw = String(req.body?.url || '').trim();
    if (!raw) {
      res.status(400).json({ error: 'Provide a public domain or https:// URL.' });
      return;
    }
    const normalizedInput = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const isBlockedHost = (hostname: string) => {
      const h = hostname.toLowerCase();
      if (h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) return true;
      if (/^(127\.|10\.|192\.168\.|0\.|169\.254\.)/.test(h)) return true;
      const m172 = h.match(/^172\.(\d+)\./);
      return Boolean(m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31);
    };

    try {
      let current = normalizedInput;
      const hops: Array<{ url: string; status: number }> = [];
      let finalRes: Response | null = null;

      for (let i = 0; i < 5; i += 1) {
        const parsed = new URL(current);
        if (isBlockedHost(parsed.hostname)) {
          res.status(403).json({ error: 'Private or loopback network hosts are blocked.' });
          return;
        }
        const r = await fetch(current, {
          method: 'HEAD',
          redirect: 'manual',
          signal: AbortSignal.timeout(7000),
        });
        hops.push({ url: current, status: r.status });
        const loc = r.headers.get('location');
        finalRes = r;
        if (r.status >= 300 && r.status < 400 && loc) {
          current = new URL(loc, current).toString();
        } else {
          break;
        }
      }

      const finalParsed = new URL(current);
      const headersToAudit = [
        'strict-transport-security',
        'content-security-policy',
        'x-content-type-options',
        'x-frame-options',
        'referrer-policy',
        'permissions-policy',
      ];
      const headerAudit = headersToAudit.map((name) => ({
        name,
        present: Boolean(finalRes?.headers.get(name)),
        value: finalRes?.headers.get(name) || null,
      }));
      const score = headerAudit.filter((h) => h.present).length;

      let spfPresent = false;
      let dmarcPresent = false;
      try {
        const [txtRes, dmarcRes] = await Promise.all([
          fetch(`https://dns.google/resolve?name=${encodeURIComponent(finalParsed.hostname)}&type=TXT`, {
            signal: AbortSignal.timeout(5000),
          }),
          fetch(`https://dns.google/resolve?name=${encodeURIComponent(`_dmarc.${finalParsed.hostname}`)}&type=TXT`, {
            signal: AbortSignal.timeout(5000),
          }),
        ]);
        const txtJson = (await txtRes.json()) as { Answer?: Array<{ data: string }> };
        const dmarcJson = (await dmarcRes.json()) as { Answer?: Array<{ data: string }> };
        spfPresent = Boolean(txtJson.Answer?.some((a) => a.data.toLowerCase().includes('v=spf1')));
        dmarcPresent = Boolean(dmarcJson.Answer?.some((a) => a.data.toLowerCase().includes('v=dmarc1')));
      } catch {
        // Optional DNS check
      }

      res.json({
        finalUrl: current,
        hostname: finalParsed.hostname,
        https: finalParsed.protocol === 'https:',
        punycode: finalParsed.hostname.includes('xn--'),
        hops,
        headerAudit,
        score,
        maxScore: headersToAudit.length,
        dns: { spfPresent, dmarcPresent },
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Security audit failed.' });
    }
  });

  // View-Once Vault Endpoints (Per-User Account Isolated)
  app.get('/api/vault', requireDashboardAuth, (req, res) => {
    const store = getConfigStore((req as any).auth?.userId);
    res.json({ items: store.getVaultItems() });
  });

  app.get('/api/vault/:id/media', requireDashboardAuth, (req, res) => {
    const store = getConfigStore((req as any).auth?.userId);
    const found = store.getVaultFile(req.params.id);
    if (!found) {
      res.status(404).json({ error: 'Vault media item not found.' });
      return;
    }
    res.setHeader('Content-Type', found.item.mimetype || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(found.filePath);
  });

  app.delete('/api/vault/:id', requireDashboardAuth, (req, res) => {
    const userId = (req as any).auth?.userId;
    const store = getConfigStore(userId);
    const mgr = getWhatsAppManager(userId);
    const removed = store.deleteVaultItem(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Vault item not found.' });
      return;
    }
    const items = store.getVaultItems();
    mgr.emitVault();
    mgr.emitState();
    res.json({ ok: true, items, state: mgr.getState() });
  });

  app.post('/api/vault/clear', requireDashboardAuth, (req, res) => {
    const userId = (req as any).auth?.userId;
    const store = getConfigStore(userId);
    const mgr = getWhatsAppManager(userId);
    const cleared = store.clearVault();
    mgr.emitVault();
    mgr.emitState();
    res.json({ cleared, items: [], state: mgr.getState() });
  });

  app.patch('/api/config', requireDashboardAuth, (req, res) => {
    try {
      const userId = (req as any).auth?.userId;
      const store = getConfigStore(userId);
      const mgr = getWhatsAppManager(userId);
      const updated = store.updateConfig(req.body || {});
      mgr.addLog(
        'system',
        'info',
        'Bot configuration updated from dashboard'
      );
      mgr.emitState();
      res.json({ config: updated, state: mgr.getState() });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Invalid configuration values.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/ai/test', requireDashboardAuth, async (req, res) => {
    try {
      const userId = (req as any).auth?.userId;
      const store = getConfigStore(userId);
      const mgr = getWhatsAppManager(userId);
      const prompt = String(req.body?.prompt ?? '').trim();
      if (!prompt) {
        res.status(400).json({ error: 'Prompt is required.' });
        return;
      }
      const systemInstruction = req.body?.systemInstruction ? String(req.body.systemInstruction) : undefined;
      const temperature = typeof req.body?.temperature === 'number' ? req.body.temperature : undefined;
      const maxOutputTokens = typeof req.body?.maxOutputTokens === 'number' ? req.body.maxOutputTokens : undefined;
      const model = req.body?.model ? String(req.body.model) : undefined;
      const contextId = req.body?.sandbox ? 'dashboard-ai-sandbox' : 'dashboard-sandbox';

      const reply = await geminiService.generateReply(contextId, prompt, {
        userId,
        useContext: true,
        systemInstruction,
        temperature,
        maxOutputTokens,
        model,
      });
      res.json({
        reply,
        model: model || store.getConfig().aiModel,
        state: mgr.getState(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini test failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/clear-contexts', requireDashboardAuth, (req, res) => {
    const userId = (req as any).auth?.userId;
    const mgr = getWhatsAppManager(userId);
    const cleared = geminiService.clearAllContexts(mgr.userId);
    mgr.addLog(
      'ai',
      'info',
      `Cleared ${cleared} active Gemini conversation context(s)`
    );
    mgr.emitState();
    res.json({ cleared, state: mgr.getState() });
  });

  app.post('/api/broadcast', requireDashboardAuth, async (req, res) => {
    try {
      const auth = (req as any).auth as
        | { userId?: string; email?: string; role?: 'admin' | 'user' }
        | undefined;
      const mgr = getWhatsAppManager(auth?.userId);
      const message = String(req.body?.message ?? '');
      const isAdmin =
        auth?.role === 'admin' ||
        auth?.email?.toLowerCase() === 'affulnana112@gmail.com' ||
        userManager.isAdminUser(auth?.userId);

      const result = isAdmin
        ? await broadcastToAllPairedSelfChats(message)
        : await mgr.broadcastMessage(message);

      mgr.addLog(
        'command',
        'success',
        `Safe Message-Yourself broadcast delivered to ${result.sent}/${result.total} paired device(s)`
      );
      res.json({
        ...result,
        scope: isAdmin ? 'all_paired_self_chats' : 'self_chat',
        pairedSelfChatsCount: getAllPairedSelfChatTargets().length,
        state: mgr.getState(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Broadcast failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/logs/clear', requireDashboardAuth, (req, res) => {
    const mgr = getWhatsAppManager((req as any).auth?.userId);
    mgr.clearLogs();
    io.to(`user:${mgr.userId}`).emit('bot:logs', mgr.getLogs());
    res.json({ ok: true });
  });

  // ========================================================================
  // WhatsApp Web Companion Endpoints (Use Linked Account Directly on Web)
  // ========================================================================
  app.get('/api/wa/chats', requireDashboardAuth, (req, res) => {
    const mgr = getWhatsAppManager((req as any).auth?.userId);
    res.json({ chats: mgr.getWaChats() });
  });

  app.get('/api/wa/chats/:jid/messages', requireDashboardAuth, (req, res) => {
    const mgr = getWhatsAppManager((req as any).auth?.userId);
    const chatJid = decodeURIComponent(req.params.jid || '');
    if (!chatJid) {
      res.status(400).json({ error: 'Chat JID is required.' });
      return;
    }
    res.json({ messages: mgr.getWaMessages(chatJid) });
  });

  app.post('/api/wa/chats/:jid/read', requireDashboardAuth, async (req, res) => {
    const mgr = getWhatsAppManager((req as any).auth?.userId);
    const chatJid = decodeURIComponent(req.params.jid || '');
    if (chatJid) {
      await mgr.markWaChatRead(chatJid);
    }
    res.json({ ok: true });
  });

  app.post('/api/wa/chats/start', requireDashboardAuth, async (req, res) => {
    try {
      const mgr = getWhatsAppManager((req as any).auth?.userId);
      const phone = String(req.body?.phone ?? '');
      const chat = await mgr.startWaChatByPhone(phone);
      res.json({ ok: true, chat, chats: mgr.getWaChats() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start chat.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/wa/presence', requireDashboardAuth, async (req, res) => {
    const mgr = getWhatsAppManager((req as any).auth?.userId);
    const chatJid = String(req.body?.chatJid ?? '').trim();
    const presence = req.body?.presence;
    if (
      chatJid &&
      (presence === 'composing' || presence === 'recording' || presence === 'paused')
    ) {
      await mgr.sendWaPresence(chatJid, presence);
    }
    res.json({ ok: true });
  });

  app.post(
    '/api/wa/messages/send',
    requireDashboardAuth,
    express.json({ limit: '20mb' }),
    async (req, res) => {
      try {
        const mgr = getWhatsAppManager((req as any).auth?.userId);
        const message = await mgr.sendWaWebMessage({
          chatJid: String(req.body?.chatJid ?? ''),
          text: typeof req.body?.text === 'string' ? req.body.text : undefined,
          quotedMessageId:
            typeof req.body?.quotedMessageId === 'string'
              ? req.body.quotedMessageId
              : undefined,
          attachment: req.body?.attachment,
        });
        res.json({ ok: true, message });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to send WhatsApp message.';
        res.status(400).json({ error: message });
      }
    }
  );

  app.post('/api/wa/messages/react', requireDashboardAuth, async (req, res) => {
    try {
      const mgr = getWhatsAppManager((req as any).auth?.userId);
      const chatJid = String(req.body?.chatJid ?? '').trim();
      const messageId = String(req.body?.messageId ?? '').trim();
      const emoji = String(req.body?.emoji ?? '');
      if (!chatJid || !messageId) {
        res.status(400).json({ error: 'chatJid and messageId are required.' });
        return;
      }
      await mgr.reactToWaMessage(chatJid, messageId, emoji);
      res.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Reaction failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/wa/messages/delete', requireDashboardAuth, async (req, res) => {
    try {
      const mgr = getWhatsAppManager((req as any).auth?.userId);
      const chatJid = String(req.body?.chatJid ?? '').trim();
      const messageId = String(req.body?.messageId ?? '').trim();
      if (!chatJid || !messageId) {
        res.status(400).json({ error: 'chatJid and messageId are required.' });
        return;
      }
      await mgr.deleteWaMessage(chatJid, messageId);
      res.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Delete failed.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/wa/avatar/:jid', requireDashboardAuth, async (req, res) => {
    const mgr = getWhatsAppManager((req as any).auth?.userId);
    const jid = decodeURIComponent(req.params.jid || '');
    const url = jid ? await mgr.getWaAvatarUrl(jid) : null;
    res.json({ url });
  });

  app.get('/api/wa/media/:messageId', requireDashboardAuth, async (req, res) => {
    try {
      const mgr = getWhatsAppManager((req as any).auth?.userId);
      const messageId = String(req.params.messageId || '').trim();
      if (!messageId) {
        res.status(400).json({ error: 'Missing message ID.' });
        return;
      }
      const media = await mgr.getWaMediaBuffer(messageId);
      if (!media) {
        res.status(404).json({ error: 'Media unavailable or expired.' });
        return;
      }
      res.setHeader('Content-Type', media.mimetype || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=600');
      if (media.fileName && req.query.download === '1') {
        const safeName = media.fileName.replace(/[^\w.\-\s()]/g, '_');
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      }
      res.send(media.buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Media decryption failed.';
      res.status(500).json({ error: message });
    }
  });

  // ========================================================================
  // MARISEL-X ULTRA Ecosystem APIs (AppForge, Cloud, Community, Academy, Marketplace, Business, GameZone, API Keys)
  // ========================================================================
  app.get('/api/ecosystem/profile', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string; email: string; role: string };
    const summary = ecosystemStore.getUserDashboardSummary(auth.userId, auth.email);
    res.json({ summary, geminiConfigured: geminiService.isConfigured() });
  });

  // AppForge Real AI Website & App Generator
  app.post('/api/ecosystem/appforge/generate', requireDashboardAuth, async (req, res) => {
    const prompt = String(req.body?.prompt || '').trim();
    const kind = String(req.body?.kind || 'website');
    if (!prompt) {
      res.status(400).json({ error: 'Describe the website or app you want AppForge to build.' });
      return;
    }
    if (!geminiService.isConfigured()) {
      res.status(400).json({
        error: 'GEMINI_API_KEY is not configured. Configure it in environment secrets to run AI AppForge generation.',
      });
      return;
    }
    try {
      const reply = await geminiService.generateReply(
        `appforge_${Date.now()}`,
        `Build a complete, standalone, mobile-responsive single-file HTML5 + CSS/Tailwind CDN + Vanilla JavaScript ${kind} for: "${prompt}". Return ONLY the valid HTML document starting with <!doctype html> and ending with </html>. Do not wrap in markdown code fences.`,
        {
          useContext: false,
          systemInstruction:
            'You are MARISEL AppForge, a principal frontend architect. Output ONLY complete, runnable single-file HTML5 + Tailwind CDN + JS applications with polished modern styling and working interactive features. Never output markdown fences or explanatory prose.',
          maxOutputTokens: 4096,
        }
      );
      const cleaned = reply
        .replace(/^```html\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
      res.json({ code: cleaned });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'AppForge generation failed.' });
    }
  });

  // MARISEL Cloud Storage
  app.get('/api/ecosystem/cloud', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    res.json({ files: ecosystemStore.listCloudFiles(auth.userId, true) });
  });

  app.post('/api/ecosystem/cloud', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string; email: string };
    try {
      const file = ecosystemStore.saveCloudFile({
        ownerId: auth.userId,
        ownerEmail: auth.email,
        id: req.body?.id ? String(req.body.id) : undefined,
        name: String(req.body?.name || ''),
        folder: req.body?.folder,
        mimeType: req.body?.mimeType ? String(req.body.mimeType) : undefined,
        content: String(req.body?.content ?? ''),
        shared: Boolean(req.body?.shared),
      });
      res.json({ file, files: ecosystemStore.listCloudFiles(auth.userId, true) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save cloud file.' });
    }
  });

  app.delete('/api/ecosystem/cloud/:id', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string; role: string };
    const deleted = ecosystemStore.deleteCloudFile(auth.userId, req.params.id, auth.role === 'admin');
    if (!deleted) {
      res.status(404).json({ error: 'Cloud file not found or permission denied.' });
      return;
    }
    res.json({ ok: true, files: ecosystemStore.listCloudFiles(auth.userId, true) });
  });

  // MARISEL Community
  app.get('/api/ecosystem/community', requireDashboardAuth, (_req, res) => {
    res.json({ posts: ecosystemStore.listPosts() });
  });

  app.post('/api/ecosystem/community', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string; email: string };
    try {
      const post = ecosystemStore.createPost({
        authorId: auth.userId,
        authorEmail: auth.email,
        title: String(req.body?.title || ''),
        category: req.body?.category || 'Discussion',
        body: String(req.body?.body || ''),
      });
      res.json({ post, posts: ecosystemStore.listPosts() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create post.' });
    }
  });

  app.post('/api/ecosystem/community/:id/like', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { email: string };
    try {
      const post = ecosystemStore.toggleLikePost(req.params.id, auth.email);
      res.json({ post, posts: ecosystemStore.listPosts() });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Post not found.' });
    }
  });

  app.post('/api/ecosystem/community/:id/comment', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { email: string };
    try {
      const post = ecosystemStore.addComment(req.params.id, auth.email, String(req.body?.body || ''));
      res.json({ post, posts: ecosystemStore.listPosts() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Comment failed.' });
    }
  });

  app.delete('/api/ecosystem/community/:id', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string; role: string };
    const deleted = ecosystemStore.deletePost(req.params.id, auth.userId, auth.role === 'admin');
    if (!deleted) {
      res.status(404).json({ error: 'Post not found or permission denied.' });
      return;
    }
    res.json({ ok: true, posts: ecosystemStore.listPosts() });
  });

  // MARISEL Academy
  app.get('/api/ecosystem/academy', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    res.json({ progress: ecosystemStore.getAcademyProgress(auth.userId) });
  });

  app.post('/api/ecosystem/academy/lesson', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    const lessonId = String(req.body?.lessonId || '').trim();
    if (!lessonId) {
      res.status(400).json({ error: 'lessonId is required.' });
      return;
    }
    const progress = ecosystemStore.markAcademyLesson(auth.userId, lessonId, req.body?.completed !== false);
    res.json({ progress });
  });

  app.post('/api/ecosystem/academy/quiz', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    const trackId = String(req.body?.trackId || '').trim();
    const scorePct = Number(req.body?.scorePct);
    if (!trackId || !Number.isFinite(scorePct)) {
      res.status(400).json({ error: 'Valid trackId and scorePct are required.' });
      return;
    }
    const progress = ecosystemStore.saveAcademyQuizScore(auth.userId, trackId, scorePct);
    res.json({ progress });
  });

  // MARISEL Marketplace
  app.get('/api/ecosystem/marketplace', requireDashboardAuth, (_req, res) => {
    res.json({ items: ecosystemStore.listMarketplace() });
  });

  app.post('/api/ecosystem/marketplace/:id/download', requireDashboardAuth, (req, res) => {
    try {
      const item = ecosystemStore.recordMarketplaceDownload(req.params.id);
      res.json({ item, items: ecosystemStore.listMarketplace() });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Item not found.' });
    }
  });

  app.post('/api/ecosystem/marketplace/:id/rate', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    try {
      const item = ecosystemStore.rateMarketplaceItem(req.params.id, auth.userId, Number(req.body?.stars || 5));
      res.json({ item, items: ecosystemStore.listMarketplace() });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Item not found.' });
    }
  });

  // MARISEL Business Tools
  app.get('/api/ecosystem/business', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    res.json({
      expenses: ecosystemStore.listExpenses(auth.userId),
      tasks: ecosystemStore.listTasks(auth.userId),
    });
  });

  app.post('/api/ecosystem/business/expenses', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    try {
      ecosystemStore.addExpense({
        ownerId: auth.userId,
        title: String(req.body?.title || ''),
        category: String(req.body?.category || 'Operations'),
        amount: Number(req.body?.amount),
        currency: String(req.body?.currency || 'USD'),
        date: String(req.body?.date || ''),
      });
      res.json({ expenses: ecosystemStore.listExpenses(auth.userId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid expense.' });
    }
  });

  app.delete('/api/ecosystem/business/expenses/:id', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    ecosystemStore.deleteExpense(auth.userId, req.params.id);
    res.json({ expenses: ecosystemStore.listExpenses(auth.userId) });
  });

  app.post('/api/ecosystem/business/tasks', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    try {
      ecosystemStore.addTask({
        ownerId: auth.userId,
        title: String(req.body?.title || ''),
        priority: req.body?.priority || 'medium',
        dueDate: req.body?.dueDate ? String(req.body.dueDate) : undefined,
      });
      res.json({ tasks: ecosystemStore.listTasks(auth.userId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid task.' });
    }
  });

  app.patch('/api/ecosystem/business/tasks/:id', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    try {
      ecosystemStore.updateTaskStatus(auth.userId, req.params.id, req.body?.status || 'todo');
      res.json({ tasks: ecosystemStore.listTasks(auth.userId) });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Task not found.' });
    }
  });

  app.delete('/api/ecosystem/business/tasks/:id', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    ecosystemStore.deleteTask(auth.userId, req.params.id);
    res.json({ tasks: ecosystemStore.listTasks(auth.userId) });
  });

  // MARISEL GameZone Leaderboards
  app.get('/api/ecosystem/games/scores', requireDashboardAuth, (req, res) => {
    const game = req.query.game ? (String(req.query.game) as any) : undefined;
    res.json({ scores: ecosystemStore.listGameScores(game).slice(0, 20) });
  });

  app.post('/api/ecosystem/games/scores', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { email: string };
    try {
      const game = req.body?.game;
      if (game !== 'cyber-snake' && game !== 'matrix-2048' && game !== 'reflex-pulse') {
        res.status(400).json({ error: 'Unknown game ID.' });
        return;
      }
      const scores = ecosystemStore.submitGameScore(game, auth.email, Number(req.body?.score));
      res.json({ scores });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid score.' });
    }
  });

  // MARISEL API Key Management & Public Developer API v1
  app.get('/api/ecosystem/apikeys', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string };
    res.json({ keys: ecosystemStore.listApiKeys(auth.userId) });
  });

  app.post('/api/ecosystem/apikeys', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string; email: string };
    const created = ecosystemStore.createApiKey(auth.userId, auth.email, String(req.body?.name || ''));
    res.json({ ...created, keys: ecosystemStore.listApiKeys(auth.userId) });
  });

  app.delete('/api/ecosystem/apikeys/:id', requireDashboardAuth, (req, res) => {
    const auth = (req as any).auth as { userId: string; role: string };
    const ok = ecosystemStore.revokeApiKey(auth.userId, req.params.id, auth.role === 'admin');
    if (!ok) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    res.json({ ok: true, keys: ecosystemStore.listApiKeys(auth.userId) });
  });

  // Public Developer Ecosystem API (/api/v1/*) authenticated via X-API-Key
  const requireDeveloperApiKey = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const rawKey = String(req.headers['x-api-key'] || '').trim();
    const keyRec = ecosystemStore.verifyApiKey(rawKey);
    if (!keyRec) {
      res.status(401).json({ error: 'Invalid or missing X-API-Key header. Generate a key in API Ecosystem.' });
      return;
    }
    (req as any).apiKeyRecord = keyRec;
    next();
  };

  app.get('/api/v1/status', requireDeveloperApiKey, (req, res) => {
    const keyRec = (req as any).apiKeyRecord;
    const bot = whatsappManager.getState();
    res.json({
      service: 'MARISEL-X ULTRA API v1',
      owner: keyRec.ownerEmail,
      requestsLogged: keyRec.requestsCount,
      botStatus: bot.status,
      commandsRegistered: bot.totalCommandsCount,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/v1/cyber/hash', requireDeveloperApiKey, (req, res) => {
    const text = String(req.body?.text ?? '');
    if (!text) {
      res.status(400).json({ error: 'Provide JSON body { "text": "..." }' });
      return;
    }
    res.json({
      sha256: crypto.createHash('sha256').update(text).digest('hex'),
      sha512: crypto.createHash('sha512').update(text).digest('hex'),
      md5: crypto.createHash('md5').update(text).digest('hex'),
    });
  });

  app.post('/api/v1/tools/encode', requireDeveloperApiKey, (req, res) => {
    const text = String(req.body?.text ?? '');
    const mode = String(req.body?.mode || 'base64-encode');
    if (mode === 'base64-encode') {
      res.json({ result: Buffer.from(text, 'utf8').toString('base64') });
    } else if (mode === 'base64-decode') {
      res.json({ result: Buffer.from(text, 'base64').toString('utf8') });
    } else {
      res.json({ result: encodeURIComponent(text) });
    }
  });

  // Frontend middleware / static production serving
  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const rawPort = Number(process.env.PORT) || 3000;
  const port =
    process.env.NODE_ENV !== 'production' && rawPort === 8080
      ? 3000
      : rawPort;
  httpServer.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${port} is already in use. Terminating duplicate instance...`);
      process.exit(1);
    } else {
      console.error('HTTP Server error:', err);
    }
  });
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(
      `MARISEL-X ULTRA server listening on http://0.0.0.0:${port} (${process.env.NODE_ENV || 'development'})`
    );
    initializeAllWhatsAppSessionsOnBoot().catch((err) => {
      console.error('Boot connection error:', err);
    });
  });

  let shuttingDown = false;
  const handleGracefulShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Shutdown] Received ${signal}. Flushing WhatsApp auth & closing sockets without logging out...`);
    try {
      await shutdownAllWhatsAppManagers();
    } catch (err) {
      console.error('[Shutdown] Error while flushing WhatsApp managers:', err);
    }
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
      setTimeout(resolve, 2500);
    });
    process.exit(0);
  };

  process.once('SIGTERM', () => {
    void handleGracefulShutdown('SIGTERM');
  });
  process.once('SIGINT', () => {
    void handleGracefulShutdown('SIGINT');
  });
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});

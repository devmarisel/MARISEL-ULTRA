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
  resetPasscodeWithRecovery,
  resolveRequestToken,
  setSessionCookie,
  updatePasscode,
  verifyAuthToken,
  verifyPasscode,
} from './server/auth/dashboardAuth.ts';
import { commandRegistry } from './server/bot/commandRegistry.ts';
import { whatsappManager } from './server/bot/whatsapp.ts';
import { configStore } from './server/config/store.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: false,
    },
  });

  // Authenticate all Socket.IO dashboard connections
  io.use((socket, next) => {
    const token =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : null;
    if (!verifyAuthToken(token)) {
      next(new Error('Unauthorized'));
      return;
    }
    next();
  });

  io.on('connection', (socket) => {
    socket.emit('bot:state', whatsappManager.getState());
    socket.emit('bot:logs', whatsappManager.getLogs());
    socket.emit('bot:vault', configStore.getVaultItems());
  });

  whatsappManager.onStateChange((state) => {
    io.emit('bot:state', state);
  });

  whatsappManager.onLog((entry) => {
    io.emit('bot:log', entry);
  });

  whatsappManager.onVaultChange((items) => {
    io.emit('bot:vault', items);
  });

  // Public health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'MARISEL-X ULTRA',
      commands: commandRegistry.count(),
    });
  });

  // Auth status & bootstrap endpoints (supports cookie and Bearer tokens)
  app.get('/api/auth/status', (req, res) => {
    const { token } = resolveRequestToken(req);
    res.json({
      setupRequired: isSetupRequired(),
      envManaged: isEnvPasscodeManaged(),
      authenticated: verifyAuthToken(token),
    });
  });

  app.get('/api/auth/socket-token', requireDashboardAuth, (req, res) => {
    const { token } = resolveRequestToken(req);
    if (token && verifyAuthToken(token)) {
      res.json({ token });
      return;
    }
    const issued = issueAuthToken();
    setSessionCookie(req, res, issued.token);
    res.json({ token: issued.token, expiresAt: issued.expiresAt });
  });

  app.post('/api/auth/setup', (req, res) => {
    if (!isSetupRequired()) {
      res.status(409).json({
        error:
          'Dashboard passcode is already configured. Please sign in with your existing passcode.',
        alreadyConfigured: true,
      });
      return;
    }
    try {
      const passcode = String(req.body?.passcode ?? '');
      claimInitialPasscode(passcode);
      const { token, expiresAt } = issueAuthToken();
      setSessionCookie(req, res, token);
      whatsappManager.addLog(
        'security',
        'success',
        'Dashboard admin passcode configured via first-run setup'
      );
      res.status(201).json({ token, expiresAt });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Setup failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    if (isSetupRequired()) {
      res.status(400).json({
        error: 'Dashboard passcode is not set yet. Complete first-run setup.',
        setupRequired: true,
      });
      return;
    }
    const passcode = String(req.body?.passcode ?? '');
    if (!verifyPasscode(passcode)) {
      whatsappManager.addLog(
        'security',
        'warn',
        'Failed dashboard sign-in attempt rejected'
      );
      res.status(401).json({ error: 'Invalid dashboard passcode.' });
      return;
    }
    const { token, expiresAt } = issueAuthToken();
    setSessionCookie(req, res, token);
    res.json({ token, expiresAt });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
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

  // Protected Bot & Control Endpoints
  app.get('/api/bot/state', requireDashboardAuth, (_req, res) => {
    res.json({
      state: whatsappManager.getState(),
      logs: whatsappManager.getLogs(),
    });
  });

  app.post('/api/bot/connect', requireDashboardAuth, async (_req, res) => {
    try {
      if (!whatsappManager.hasRegisteredSession()) {
        res.status(400).json({
          error:
            'No saved WhatsApp session found. Enter a phone number to generate a pairing code.',
        });
        return;
      }
      await whatsappManager.connect();
      res.json({ ok: true, state: whatsappManager.getState() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Connection failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/bot/pair', requireDashboardAuth, async (req, res) => {
    try {
      const phoneNumber = String(req.body?.phoneNumber ?? '');
      const pairingCode = await whatsappManager.requestPairingCode(phoneNumber);
      res.json({
        ok: true,
        pairingCode,
        state: whatsappManager.getState(),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate pairing code.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/bot/disconnect', requireDashboardAuth, async (req, res) => {
    try {
      const clearSession = Boolean(req.body?.clearSession);
      await whatsappManager.disconnect(clearSession);
      res.json({ ok: true, state: whatsappManager.getState() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Disconnect failed.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/commands', requireDashboardAuth, (_req, res) => {
    const stats = configStore.getStats();
    const commands = commandRegistry.listDefinitions().map((cmd) => ({
      ...cmd,
      usageCount: stats.commandUsageByName[cmd.name] || 0,
    }));
    res.json({ commands, totalCount: commandRegistry.count() });
  });

  app.post('/api/commands/run', requireDashboardAuth, async (req, res) => {
    try {
      const command = String(req.body?.command ?? '');
      const result = await whatsappManager.executeDashboardCommand(command);
      res.json({
        ...result,
        state: whatsappManager.getState(),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Command execution failed.';
      res.status(400).json({ error: message });
    }
  });

  // View-Once Vault Endpoints
  app.get('/api/vault', requireDashboardAuth, (_req, res) => {
    res.json({ items: configStore.getVaultItems() });
  });

  app.get('/api/vault/:id/media', requireDashboardAuth, (req, res) => {
    const found = configStore.getVaultFile(req.params.id);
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
    const removed = configStore.deleteVaultItem(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Vault item not found.' });
      return;
    }
    const items = configStore.getVaultItems();
    whatsappManager.emitVault();
    whatsappManager.emitState();
    res.json({ ok: true, items, state: whatsappManager.getState() });
  });

  app.post('/api/vault/clear', requireDashboardAuth, (_req, res) => {
    const cleared = configStore.clearVault();
    whatsappManager.emitVault();
    whatsappManager.emitState();
    res.json({ cleared, items: [], state: whatsappManager.getState() });
  });

  app.patch('/api/config', requireDashboardAuth, (req, res) => {
    try {
      const updated = configStore.updateConfig(req.body || {});
      whatsappManager.addLog(
        'system',
        'info',
        'Bot configuration updated from dashboard'
      );
      whatsappManager.emitState();
      res.json({ config: updated, state: whatsappManager.getState() });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Invalid configuration values.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/ai/test', requireDashboardAuth, async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      if (!prompt) {
        res.status(400).json({ error: 'Prompt is required.' });
        return;
      }
      const reply = await geminiService.generateReply('dashboard-sandbox', prompt, {
        useContext: true,
      });
      res.json({
        reply,
        model: configStore.getConfig().aiModel,
        state: whatsappManager.getState(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini test failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/clear-contexts', requireDashboardAuth, (_req, res) => {
    const cleared = geminiService.clearAllContexts();
    whatsappManager.addLog(
      'ai',
      'info',
      `Cleared ${cleared} active Gemini conversation context(s)`
    );
    whatsappManager.emitState();
    res.json({ cleared, state: whatsappManager.getState() });
  });

  app.post('/api/broadcast', requireDashboardAuth, async (req, res) => {
    try {
      const message = String(req.body?.message ?? '');
      const result = await whatsappManager.broadcastMessage(message);
      whatsappManager.addLog(
        'command',
        'success',
        `Dashboard broadcast delivered to ${result.sent}/${result.total} chat(s)`
      );
      res.json({ ...result, state: whatsappManager.getState() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Broadcast failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/logs/clear', requireDashboardAuth, (_req, res) => {
    whatsappManager.clearLogs();
    io.emit('bot:logs', whatsappManager.getLogs());
    res.json({ ok: true });
  });

  // Frontend middleware / static production serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(
      `MARISEL-X ULTRA server listening on http://0.0.0.0:${port} (${process.env.NODE_ENV || 'development'})`
    );
    whatsappManager.initializeOnBoot().catch((err) => {
      console.error('Boot connection error:', err);
    });
  });
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const IP_BANS_FILE = path.join(DATA_DIR, 'ip_bans.json');
const AUDIT_LOGS_FILE = path.join(DATA_DIR, 'security_audit.json');
const MAINTENANCE_FILE = path.join(DATA_DIR, 'maintenance.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export interface IpBanRecord {
  ip: string;
  bannedAt: string;
  reason: string;
  bannedBy: string;
  requestHits: number;
  lastHitAt?: string;
}

export interface SecurityAuditEvent {
  id: string;
  timestamp: string;
  type:
    | 'signup'
    | 'signin'
    | 'failed_signin'
    | 'ip_ban'
    | 'ip_unban'
    | 'user_approval'
    | 'user_rejection'
    | 'user_ban'
    | 'user_unban'
    | 'admin_action'
    | 'maintenance_toggle'
    | 'broadcast_alert';
  actorEmail?: string;
  targetUserId?: string;
  targetEmail?: string;
  ip: string;
  deviceSummary?: string;
  country?: string;
  details: string;
}

export interface MaintenanceState {
  enabled: boolean;
  message: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ActiveAlert {
  id: string;
  message: string;
  level: 'info' | 'warning' | 'critical';
  sender: string;
  createdAt: string;
}

class IpFirewallManager {
  private bans: Map<string, IpBanRecord> = new Map();
  private auditEvents: SecurityAuditEvent[] = [];
  private maintenance: MaintenanceState = {
    enabled: false,
    message: 'System is undergoing scheduled maintenance. Please check back shortly.',
    updatedAt: new Date().toISOString(),
    updatedBy: 'System',
  };
  private activeAlert: ActiveAlert | null = null;

  constructor() {
    ensureDataDir();
    this.loadBans();
    this.loadAuditEvents();
    this.loadMaintenance();
  }

  private loadBans(): void {
    try {
      if (fs.existsSync(IP_BANS_FILE)) {
        const raw = fs.readFileSync(IP_BANS_FILE, 'utf-8');
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          for (const item of list) {
            if (item && item.ip) {
              this.bans.set(item.ip.trim(), item);
            }
          }
        }
      }
    } catch (e) {
      console.error('Failed to load ip_bans.json:', e);
    }
  }

  private saveBans(): void {
    ensureDataDir();
    const list = Array.from(this.bans.values());
    fs.writeFileSync(IP_BANS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  }

  private loadAuditEvents(): void {
    try {
      if (fs.existsSync(AUDIT_LOGS_FILE)) {
        const raw = fs.readFileSync(AUDIT_LOGS_FILE, 'utf-8');
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          this.auditEvents = list.slice(-500); // keep last 500 in memory
        }
      }
    } catch (e) {
      console.error('Failed to load security_audit.json:', e);
    }
  }

  private saveAuditEvents(): void {
    ensureDataDir();
    fs.writeFileSync(
      AUDIT_LOGS_FILE,
      JSON.stringify(this.auditEvents.slice(-500), null, 2),
      'utf-8'
    );
  }

  private loadMaintenance(): void {
    try {
      if (fs.existsSync(MAINTENANCE_FILE)) {
        const raw = fs.readFileSync(MAINTENANCE_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.enabled === 'boolean') {
          this.maintenance = parsed;
        }
      }
    } catch {
      // Ignore
    }
  }

  private saveMaintenance(): void {
    ensureDataDir();
    fs.writeFileSync(
      MAINTENANCE_FILE,
      JSON.stringify(this.maintenance, null, 2),
      'utf-8'
    );
  }

  extractClientIp(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      const parts = forwarded.split(',').map((p) => p.trim());
      if (parts[0]) return parts[0];
    }
    if (Array.isArray(forwarded) && forwarded[0]) {
      return forwarded[0].trim();
    }
    const realIp = req.headers['x-real-ip'];
    if (typeof realIp === 'string' && realIp.trim()) {
      return realIp.trim();
    }
    const cfIp = req.headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) {
      return cfIp.trim();
    }
    return req.ip || req.socket.remoteAddress || '127.0.0.1';
  }

  parseUserAgentSummary(ua?: string): { device: string; browser: string; os: string } {
    if (!ua) return { device: 'Unknown', browser: 'Unknown', os: 'Unknown' };
    let os = 'Linux / Other';
    if (/windows nt 10/i.test(ua)) os = 'Windows 10/11';
    else if (/windows/i.test(ua)) os = 'Windows';
    else if (/macintosh|mac os x/i.test(ua)) os = 'macOS';
    else if (/android/i.test(ua)) os = 'Android';
    else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
    else if (/linux/i.test(ua)) os = 'Linux';

    let browser = 'Web Browser';
    if (/edg\//i.test(ua)) browser = 'Edge';
    else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
    else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
    else if (/safari/i.test(ua) && !/chrome/i.test(ua)) browser = 'Safari';
    else if (/opr\//i.test(ua)) browser = 'Opera';

    let device = 'Desktop';
    if (/mobile/i.test(ua)) device = 'Mobile Phone';
    else if (/tablet|ipad/i.test(ua)) device = 'Tablet';

    return { device, browser, os };
  }

  resolveGeoLocation(req: Request, ip: string): { country: string; city: string; isLocal: boolean } {
    const cleanIp = ip.replace(/^::ffff:/, '');
    const isLocal =
      cleanIp === '127.0.0.1' ||
      cleanIp === '::1' ||
      cleanIp.startsWith('10.') ||
      cleanIp.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(cleanIp);

    if (isLocal) {
      return { country: 'Local / Internal', city: 'Sandbox VPC', isLocal: true };
    }

    const countryHeader =
      (req.headers['x-appengine-country'] as string) ||
      (req.headers['cf-ipcountry'] as string) ||
      '';
    const cityHeader = (req.headers['x-appengine-city'] as string) || '';

    return {
      country: countryHeader.toUpperCase() || 'Global Internet',
      city: cityHeader || 'Online Node',
      isLocal: false,
    };
  }

  isIpBanned(ip: string): boolean {
    const cleanIp = ip.trim().replace(/^::ffff:/, '');
    return this.bans.has(cleanIp);
  }

  banIp(ip: string, reason: string, bannedBy = 'Administrator'): void {
    const cleanIp = ip.trim().replace(/^::ffff:/, '');
    if (!cleanIp) return;
    this.bans.set(cleanIp, {
      ip: cleanIp,
      bannedAt: new Date().toISOString(),
      reason: reason || 'Suspicious automated activity / security violation',
      bannedBy,
      requestHits: 0,
    });
    this.saveBans();
    this.logAuditEvent({
      type: 'ip_ban',
      actorEmail: bannedBy,
      ip: cleanIp,
      details: `IP ${cleanIp} permanently banned: ${reason}`,
    });
  }

  unbanIp(ip: string, actorEmail = 'Administrator'): boolean {
    const cleanIp = ip.trim().replace(/^::ffff:/, '');
    const removed = this.bans.delete(cleanIp);
    if (removed) {
      this.saveBans();
      this.logAuditEvent({
        type: 'ip_unban',
        actorEmail,
        ip: cleanIp,
        details: `IP ${cleanIp} unbanned by administrator`,
      });
    }
    return removed;
  }

  recordBannedHit(ip: string): void {
    const cleanIp = ip.trim().replace(/^::ffff:/, '');
    const item = this.bans.get(cleanIp);
    if (item) {
      item.requestHits += 1;
      item.lastHitAt = new Date().toISOString();
      this.saveBans();
    }
  }

  getBannedIps(): IpBanRecord[] {
    return Array.from(this.bans.values()).sort(
      (a, b) => new Date(b.bannedAt).getTime() - new Date(a.bannedAt).getTime()
    );
  }

  logAuditEvent(event: Omit<SecurityAuditEvent, 'id' | 'timestamp'>): void {
    const fullEvent: SecurityAuditEvent = {
      id: 'aud_' + crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      ...event,
    };
    this.auditEvents.unshift(fullEvent);
    if (this.auditEvents.length > 500) {
      this.auditEvents.length = 500;
    }
    this.saveAuditEvents();
  }

  getAuditLogs(limit = 150): SecurityAuditEvent[] {
    return this.auditEvents.slice(0, limit);
  }

  clearAuditLogs(): void {
    this.auditEvents = [];
    this.saveAuditEvents();
  }

  setMaintenance(enabled: boolean, message?: string, updatedBy = 'Administrator'): MaintenanceState {
    this.maintenance = {
      enabled,
      message: message || this.maintenance.message,
      updatedAt: new Date().toISOString(),
      updatedBy,
    };
    this.saveMaintenance();
    this.logAuditEvent({
      type: 'maintenance_toggle',
      actorEmail: updatedBy,
      ip: '127.0.0.1',
      details: `Maintenance mode ${enabled ? 'ENABLED' : 'DISABLED'}: ${this.maintenance.message}`,
    });
    return this.maintenance;
  }

  getMaintenance(): MaintenanceState {
    return { ...this.maintenance };
  }

  setAlert(alert: { message: string; level: 'info' | 'warning' | 'critical'; sender: string } | null): ActiveAlert | null {
    if (!alert) {
      this.activeAlert = null;
      return null;
    }
    this.activeAlert = {
      id: 'alert_' + crypto.randomBytes(4).toString('hex'),
      message: alert.message,
      level: alert.level,
      sender: alert.sender,
      createdAt: new Date().toISOString(),
    };
    this.logAuditEvent({
      type: 'broadcast_alert',
      actorEmail: alert.sender,
      ip: '127.0.0.1',
      details: `System Alert published: [${alert.level}] ${alert.message}`,
    });
    return this.activeAlert;
  }

  getActiveAlert(): ActiveAlert | null {
    return this.activeAlert;
  }
}

export const ipFirewall = new IpFirewallManager();

export function firewallMiddleware(req: Request, res: Response, next: NextFunction): void {
  const ip = ipFirewall.extractClientIp(req);
  if (ipFirewall.isIpBanned(ip)) {
    ipFirewall.recordBannedHit(ip);
    res.status(403).json({
      error: `Access Denied: Your IP address (${ip}) has been blocked by the MARISEL-X ULTRA security firewall.`,
      ipBanned: true,
      ip,
    });
    return;
  }
  next();
}

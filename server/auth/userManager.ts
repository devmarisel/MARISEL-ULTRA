import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db, isCloudSqlConfigured } from '../../src/db/index.ts';
import { dashboardAccounts } from '../../src/db/schema.ts';

export interface UserClientMetadata {
  ip?: string;
  userAgent?: string;
  device?: string;
  browser?: string;
  os?: string;
  country?: string;
  city?: string;
}

export type SubscriptionPlan = 'trial' | 'pro' | 'unlimited';

export interface UserAccount {
  id: string;
  email: string;
  passwordHash: string;
  salt: string;
  role: 'admin' | 'user';
  status: 'pending' | 'approved' | 'rejected' | 'banned';
  createdAt: string;
  plan?: SubscriptionPlan;
  trialStartedAt?: string;
  trialExpiresAt?: string | null;
  signupIp?: string;
  lastLoginIp?: string;
  userAgent?: string;
  device?: string;
  browser?: string;
  os?: string;
  country?: string;
  city?: string;
  lastActiveAt?: string;
  loginCount?: number;
  banReason?: string;
  bannedAt?: string;
  adminNotes?: string;
}

export interface SafeUserAccount extends Omit<UserAccount, 'passwordHash' | 'salt'> {
  plan: SubscriptionPlan;
  trialStartedAt?: string;
  trialExpiresAt?: string | null;
  daysRemaining: number;
  hoursRemaining: number;
  isTrialExpired: boolean;
}

export const FREE_TRIAL_DAYS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const SUPER_ADMIN_EMAIL = 'affulnana112@gmail.com';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function hashPassword(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
}

function isSuperAdminEmail(email?: string): boolean {
  return (email || '').trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

function normalizeUserTrial(user: UserAccount): boolean {
  let mutated = false;
  const now = Date.now();
  const isAdmin = user.role === 'admin' || isSuperAdminEmail(user.email);

  if (isAdmin) {
    if (user.plan !== 'unlimited') {
      user.plan = 'unlimited';
      mutated = true;
    }
    if (!user.trialStartedAt) {
      user.trialStartedAt = user.createdAt || new Date(now).toISOString();
      mutated = true;
    }
    return mutated;
  }

  if (!user.plan) {
    user.plan = 'trial';
    mutated = true;
  }

  if (user.plan === 'trial' && !user.trialExpiresAt) {
    user.trialStartedAt = new Date(now).toISOString();
    user.trialExpiresAt = new Date(now + FREE_TRIAL_DAYS * DAY_MS).toISOString();
    mutated = true;
  }

  return mutated;
}

function toSafeUser(user: UserAccount): SafeUserAccount {
  const { passwordHash: _, salt: __, ...rest } = user;
  const isAdmin = user.role === 'admin' || isSuperAdminEmail(user.email);
  const plan: SubscriptionPlan = isAdmin ? 'unlimited' : user.plan || 'trial';

  if (plan === 'unlimited' || plan === 'pro') {
    return {
      ...rest,
      plan,
      trialStartedAt: user.trialStartedAt,
      trialExpiresAt: null,
      daysRemaining: 999,
      hoursRemaining: 999 * 24,
      isTrialExpired: false,
    };
  }

  const expiryMs = user.trialExpiresAt
    ? Date.parse(user.trialExpiresAt)
    : Date.now() + FREE_TRIAL_DAYS * DAY_MS;
  const remainingMs = Number.isFinite(expiryMs) ? expiryMs - Date.now() : 0;
  const isTrialExpired = remainingMs <= 0;
  const daysRemaining = isTrialExpired ? 0 : Math.ceil(remainingMs / DAY_MS);
  const hoursRemaining = isTrialExpired ? 0 : Math.ceil(remainingMs / HOUR_MS);

  return {
    ...rest,
    plan,
    trialStartedAt: user.trialStartedAt,
    trialExpiresAt: user.trialExpiresAt || null,
    daysRemaining,
    hoursRemaining,
    isTrialExpired,
  };
}

export const userManager = {
  loadUsers(): UserAccount[] {
    ensureDataDir();
    if (!fs.existsSync(USERS_FILE)) {
      const salt = crypto.randomBytes(16).toString('hex');
      const nowIso = new Date().toISOString();
      const defaultAdmin: UserAccount = {
        id: 'admin_super_1',
        email: SUPER_ADMIN_EMAIL,
        passwordHash: hashPassword('marisel123', salt),
        salt,
        role: 'admin',
        status: 'approved',
        plan: 'unlimited',
        trialStartedAt: nowIso,
        createdAt: nowIso,
        signupIp: '127.0.0.1',
        lastLoginIp: '127.0.0.1',
        device: 'Desktop',
        browser: 'Chrome / Dashboard',
        os: 'Cloud',
        country: 'Global',
        city: 'Administrator HQ',
        loginCount: 1,
      };
      const initial = [defaultAdmin];
      fs.writeFileSync(USERS_FILE, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    try {
      const raw = fs.readFileSync(USERS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        let mutated = false;
        for (const u of parsed as UserAccount[]) {
          if (normalizeUserTrial(u)) {
            mutated = true;
          }
        }
        if (mutated) {
          fs.writeFileSync(USERS_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
        }
        return parsed;
      }
    } catch (e) {
      console.error('Failed to parse users.json:', e);
    }
    return [];
  },

  saveUsers(users: UserAccount[]) {
    ensureDataDir();
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf-8');
    if (isCloudSqlConfigured()) {
      void (async () => {
        try {
          for (const u of users) {
            await db
              .insert(dashboardAccounts)
              .values({
                accountId: u.id,
                email: u.email.toLowerCase(),
                accountJson: JSON.stringify(u),
                updatedAt: new Date(),
              })
              .onConflictDoUpdate({
                target: dashboardAccounts.accountId,
                set: {
                  email: u.email.toLowerCase(),
                  accountJson: JSON.stringify(u),
                  updatedAt: new Date(),
                },
              });
          }
        } catch (err) {
          console.error('[UserManager] Cloud SQL sync warning:', err);
        }
      })();
    }
  },

  async hydrateFromDb(): Promise<void> {
    if (!isCloudSqlConfigured()) return;
    try {
      const rows = await db.select().from(dashboardAccounts);
      const localUsers = this.loadUsers();
      const byId = new Map<string, UserAccount>();
      for (const u of localUsers) {
        byId.set(u.id, u);
      }
      let changed = false;
      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.accountJson) as UserAccount;
          if (parsed?.id && parsed?.email) {
            normalizeUserTrial(parsed);
            if (!byId.has(parsed.id)) {
              byId.set(parsed.id, parsed);
              changed = true;
            }
          }
        } catch {
          // Ignore malformed row
        }
      }
      if (changed) {
        ensureDataDir();
        fs.writeFileSync(
          USERS_FILE,
          JSON.stringify(Array.from(byId.values()), null, 2),
          'utf-8'
        );
      } else if (rows.length === 0 && localUsers.length > 0) {
        this.saveUsers(localUsers);
      }
    } catch (err) {
      console.error('[UserManager] Cloud SQL hydrate warning:', err);
    }
  },

  getAllUsers(): SafeUserAccount[] {
    const users = this.loadUsers();
    return users.map(toSafeUser);
  },

  getUserById(id: string): UserAccount | null {
    const users = this.loadUsers();
    return users.find((u) => u.id === id) || null;
  },

  getSafeUserById(id: string): SafeUserAccount | null {
    const user = this.getUserById(id);
    return user ? toSafeUser(user) : null;
  },

  getUserByEmail(email: string): UserAccount | null {
    const users = this.loadUsers();
    const normalized = email.trim().toLowerCase();
    return users.find((u) => u.email.trim().toLowerCase() === normalized) || null;
  },

  isAdminUser(userId?: string | null): boolean {
    if (!userId) return false;
    if (userId === 'admin_super_1') return true;
    const u = this.getUserById(userId);
    if (!u) return false;
    return u.role === 'admin' || isSuperAdminEmail(u.email);
  },

  isUserTrialExpired(userId?: string | null): boolean {
    if (!userId || userId === 'admin_super_1') return false;
    const safe = this.getSafeUserById(userId);
    if (!safe) return false;
    return safe.isTrialExpired;
  },

  signup(
    email: string,
    pass: string,
    meta?: UserClientMetadata
  ): { user: SafeUserAccount; needsApproval: boolean } {
    const users = this.loadUsers();
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !pass) {
      throw new Error('Email and password are required.');
    }
    if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      throw new Error('An account with this email already exists.');
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(pass, salt);
    const isSuperAdmin = isSuperAdminEmail(normalizedEmail);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const newUser: UserAccount = {
      id: 'user_' + crypto.randomBytes(6).toString('hex'),
      email: normalizedEmail,
      passwordHash,
      salt,
      role: isSuperAdmin ? 'admin' : 'user',
      status: 'approved',
      plan: isSuperAdmin ? 'unlimited' : 'trial',
      trialStartedAt: nowIso,
      ...(isSuperAdmin
        ? {}
        : { trialExpiresAt: new Date(now + FREE_TRIAL_DAYS * DAY_MS).toISOString() }),
      createdAt: nowIso,
      signupIp: meta?.ip || '127.0.0.1',
      lastLoginIp: meta?.ip || '127.0.0.1',
      userAgent: meta?.userAgent,
      device: meta?.device || 'Unknown',
      browser: meta?.browser || 'Browser',
      os: meta?.os || 'OS',
      country: meta?.country || 'Global',
      city: meta?.city || '',
      lastActiveAt: nowIso,
      loginCount: 0,
    };

    users.push(newUser);
    this.saveUsers(users);

    return {
      user: toSafeUser(newUser),
      needsApproval: false,
    };
  },

  signin(
    email: string,
    pass: string,
    meta?: UserClientMetadata
  ): SafeUserAccount {
    const users = this.loadUsers();
    const normalizedEmail = email.trim().toLowerCase();
    const user = users.find((u) => u.email.toLowerCase() === normalizedEmail);

    if (!user) {
      throw new Error('Invalid email or password.');
    }

    const testHash = hashPassword(pass, user.salt);
    if (testHash !== user.passwordHash) {
      throw new Error('Invalid email or password.');
    }

    if (user.status === 'banned') {
      throw new Error(
        `Your account has been banned: ${user.banReason || 'Administrative security sanction'}.`
      );
    }

    normalizeUserTrial(user);
    user.lastLoginIp = meta?.ip || user.lastLoginIp || '127.0.0.1';
    user.lastActiveAt = new Date().toISOString();
    user.loginCount = (user.loginCount || 0) + 1;
    if (meta?.userAgent) user.userAgent = meta.userAgent;
    if (meta?.device) user.device = meta.device;
    if (meta?.browser) user.browser = meta.browser;
    if (meta?.os) user.os = meta.os;
    if (meta?.country && (!user.country || user.country === 'Global')) user.country = meta.country;
    if (meta?.city && !user.city) user.city = meta.city;

    this.saveUsers(users);

    return toSafeUser(user);
  },

  upsertOAuthUser(
    email: string,
    meta?: UserClientMetadata
  ): SafeUserAccount {
    const users = this.loadUsers();
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      throw new Error('Valid email from Google sign-in is required.');
    }

    const existing = users.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (existing) {
      if (existing.status === 'banned') {
        throw new Error(
          `Your account has been banned: ${existing.banReason || 'Administrative security sanction'}.`
        );
      }
      if (existing.status !== 'approved') {
        existing.status = 'approved';
      }
      normalizeUserTrial(existing);
      existing.lastLoginIp = meta?.ip || existing.lastLoginIp || '127.0.0.1';
      existing.lastActiveAt = new Date().toISOString();
      existing.loginCount = (existing.loginCount || 0) + 1;
      if (meta?.userAgent) existing.userAgent = meta.userAgent;
      if (meta?.device) existing.device = meta.device;
      if (meta?.browser) existing.browser = meta.browser;
      if (meta?.os) existing.os = meta.os;
      this.saveUsers(users);
      return toSafeUser(existing);
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const randomPass = crypto.randomBytes(24).toString('hex');
    const isSuperAdmin = isSuperAdminEmail(normalizedEmail);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const newUser: UserAccount = {
      id: 'user_' + crypto.randomBytes(6).toString('hex'),
      email: normalizedEmail,
      passwordHash: hashPassword(randomPass, salt),
      salt,
      role: isSuperAdmin ? 'admin' : 'user',
      status: 'approved',
      plan: isSuperAdmin ? 'unlimited' : 'trial',
      trialStartedAt: nowIso,
      ...(isSuperAdmin
        ? {}
        : { trialExpiresAt: new Date(now + FREE_TRIAL_DAYS * DAY_MS).toISOString() }),
      createdAt: nowIso,
      signupIp: meta?.ip || '127.0.0.1',
      lastLoginIp: meta?.ip || '127.0.0.1',
      userAgent: meta?.userAgent,
      device: meta?.device || 'Unknown',
      browser: meta?.browser || 'Browser',
      os: meta?.os || 'OS',
      country: meta?.country || 'Global',
      city: meta?.city || '',
      lastActiveAt: nowIso,
      loginCount: 1,
    };

    users.push(newUser);
    this.saveUsers(users);
    return toSafeUser(newUser);
  },

  approveUser(id: string): SafeUserAccount[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    user.status = 'approved';
    normalizeUserTrial(user);
    this.saveUsers(users);
    return this.getAllUsers();
  },

  rejectUser(id: string): SafeUserAccount[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    user.status = 'rejected';
    this.saveUsers(users);
    return this.getAllUsers();
  },

  banUser(id: string, reason = 'Security policy violation'): SafeUserAccount[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    if (isSuperAdminEmail(user.email)) {
      throw new Error('Cannot ban super admin account.');
    }
    user.status = 'banned';
    user.banReason = reason;
    user.bannedAt = new Date().toISOString();
    this.saveUsers(users);
    return this.getAllUsers();
  },

  unbanUser(id: string): SafeUserAccount[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    user.status = 'approved';
    user.banReason = undefined;
    user.bannedAt = undefined;
    this.saveUsers(users);
    return this.getAllUsers();
  },

  updateUserRole(id: string, role: 'admin' | 'user'): SafeUserAccount[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    if (isSuperAdminEmail(user.email) && role !== 'admin') {
      throw new Error('Cannot demote super admin.');
    }
    user.role = role;
    if (role === 'admin') {
      user.plan = 'unlimited';
    } else if (user.plan === 'unlimited') {
      user.plan = 'trial';
      user.trialStartedAt = new Date().toISOString();
      user.trialExpiresAt = new Date(Date.now() + FREE_TRIAL_DAYS * DAY_MS).toISOString();
    }
    this.saveUsers(users);
    return this.getAllUsers();
  },

  extendUserTrial(id: string, days = FREE_TRIAL_DAYS): SafeUserAccount[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    const safeDays = Math.max(1, Math.min(365, Math.round(days)));
    const currentExpiry = user.trialExpiresAt ? Date.parse(user.trialExpiresAt) : 0;
    const baseMs = Math.max(Date.now(), Number.isFinite(currentExpiry) ? currentExpiry : 0);
    user.plan = 'trial';
    if (!user.trialStartedAt) {
      user.trialStartedAt = new Date().toISOString();
    }
    user.trialExpiresAt = new Date(baseMs + safeDays * DAY_MS).toISOString();
    this.saveUsers(users);
    return this.getAllUsers();
  },

  setUserPlan(id: string, plan: SubscriptionPlan): SafeUserAccount[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    if (isSuperAdminEmail(user.email) && plan !== 'unlimited') {
      throw new Error('Super admin remains on the unlimited plan.');
    }
    user.plan = plan;
    if (plan === 'trial') {
      const now = Date.now();
      const existingExp = user.trialExpiresAt ? Date.parse(user.trialExpiresAt) : 0;
      if (!Number.isFinite(existingExp) || existingExp <= now) {
        user.trialStartedAt = new Date(now).toISOString();
        user.trialExpiresAt = new Date(now + FREE_TRIAL_DAYS * DAY_MS).toISOString();
      }
    }
    this.saveUsers(users);
    return this.getAllUsers();
  },

  updateUserNotes(id: string, notes: string): SafeUserAccount[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    user.adminNotes = notes;
    this.saveUsers(users);
    return this.getAllUsers();
  },

  deleteUser(id: string): SafeUserAccount[] {
    let users = this.loadUsers();
    const target = users.find((u) => u.id === id);
    if (target && isSuperAdminEmail(target.email)) {
      throw new Error('Cannot delete super admin account.');
    }
    users = users.filter((u) => u.id !== id);
    this.saveUsers(users);
    if (isCloudSqlConfigured()) {
      void db
        .delete(dashboardAccounts)
        .where(eq(dashboardAccounts.accountId, id))
        .catch(() => {});
    }
    return this.getAllUsers();
  },
};

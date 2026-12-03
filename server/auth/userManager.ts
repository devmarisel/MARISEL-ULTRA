import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface UserClientMetadata {
  ip?: string;
  userAgent?: string;
  device?: string;
  browser?: string;
  os?: string;
  country?: string;
  city?: string;
}

export interface UserAccount {
  id: string;
  email: string;
  passwordHash: string;
  salt: string;
  role: 'admin' | 'user';
  status: 'pending' | 'approved' | 'rejected' | 'banned';
  createdAt: string;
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

export const userManager = {
  loadUsers(): UserAccount[] {
    ensureDataDir();
    if (!fs.existsSync(USERS_FILE)) {
      // Seed default admin
      const salt = crypto.randomBytes(16).toString('hex');
      const defaultAdmin: UserAccount = {
        id: 'admin_super_1',
        email: 'affulnana112@gmail.com',
        passwordHash: hashPassword('marisel123', salt),
        salt,
        role: 'admin',
        status: 'approved',
        createdAt: new Date().toISOString(),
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
  },

  getAllUsers(): Omit<UserAccount, 'passwordHash' | 'salt'>[] {
    const users = this.loadUsers();
    return users.map(({ passwordHash, salt, ...rest }) => rest);
  },

  getUserById(id: string): UserAccount | null {
    const users = this.loadUsers();
    return users.find((u) => u.id === id) || null;
  },

  getUserByEmail(email: string): UserAccount | null {
    const users = this.loadUsers();
    const normalized = email.trim().toLowerCase();
    return users.find((u) => u.email.trim().toLowerCase() === normalized) || null;
  },

  signup(
    email: string,
    pass: string,
    meta?: UserClientMetadata
  ): { user: Omit<UserAccount, 'passwordHash' | 'salt'>; needsApproval: boolean } {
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
    const isSuperAdmin = normalizedEmail === 'affulnana112@gmail.com';

    const newUser: UserAccount = {
      id: 'user_' + crypto.randomBytes(6).toString('hex'),
      email: normalizedEmail,
      passwordHash,
      salt,
      role: isSuperAdmin ? 'admin' : 'user',
      status: 'approved',
      createdAt: new Date().toISOString(),
      signupIp: meta?.ip || '127.0.0.1',
      lastLoginIp: meta?.ip || '127.0.0.1',
      userAgent: meta?.userAgent,
      device: meta?.device || 'Unknown',
      browser: meta?.browser || 'Browser',
      os: meta?.os || 'OS',
      country: meta?.country || 'Global',
      city: meta?.city || '',
      lastActiveAt: new Date().toISOString(),
      loginCount: 0,
    };

    users.push(newUser);
    this.saveUsers(users);

    const { passwordHash: _, salt: __, ...safeUser } = newUser;
    return {
      user: safeUser,
      needsApproval: false,
    };
  },

  signin(
    email: string,
    pass: string,
    meta?: UserClientMetadata
  ): Omit<UserAccount, 'passwordHash' | 'salt'> {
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

    // Update login footprint & IP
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

    const { passwordHash: _, salt: __, ...safeUser } = user;
    return safeUser;
  },

  upsertOAuthUser(
    email: string,
    meta?: UserClientMetadata
  ): Omit<UserAccount, 'passwordHash' | 'salt'> {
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
      existing.lastLoginIp = meta?.ip || existing.lastLoginIp || '127.0.0.1';
      existing.lastActiveAt = new Date().toISOString();
      existing.loginCount = (existing.loginCount || 0) + 1;
      if (meta?.userAgent) existing.userAgent = meta.userAgent;
      if (meta?.device) existing.device = meta.device;
      if (meta?.browser) existing.browser = meta.browser;
      if (meta?.os) existing.os = meta.os;
      this.saveUsers(users);
      const { passwordHash: _, salt: __, ...safeUser } = existing;
      return safeUser;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const randomPass = crypto.randomBytes(24).toString('hex');
    const isSuperAdmin = normalizedEmail === 'affulnana112@gmail.com';
    const newUser: UserAccount = {
      id: 'user_' + crypto.randomBytes(6).toString('hex'),
      email: normalizedEmail,
      passwordHash: hashPassword(randomPass, salt),
      salt,
      role: isSuperAdmin ? 'admin' : 'user',
      status: 'approved',
      createdAt: new Date().toISOString(),
      signupIp: meta?.ip || '127.0.0.1',
      lastLoginIp: meta?.ip || '127.0.0.1',
      userAgent: meta?.userAgent,
      device: meta?.device || 'Unknown',
      browser: meta?.browser || 'Browser',
      os: meta?.os || 'OS',
      country: meta?.country || 'Global',
      city: meta?.city || '',
      lastActiveAt: new Date().toISOString(),
      loginCount: 1,
    };

    users.push(newUser);
    this.saveUsers(users);
    const { passwordHash: _, salt: __, ...safeUser } = newUser;
    return safeUser;
  },

  approveUser(id: string): Omit<UserAccount, 'passwordHash' | 'salt'>[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    user.status = 'approved';
    this.saveUsers(users);
    return this.getAllUsers();
  },

  rejectUser(id: string): Omit<UserAccount, 'passwordHash' | 'salt'>[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    user.status = 'rejected';
    this.saveUsers(users);
    return this.getAllUsers();
  },

  banUser(id: string, reason = 'Security policy violation'): Omit<UserAccount, 'passwordHash' | 'salt'>[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    if (user.email.toLowerCase() === 'affulnana112@gmail.com') {
      throw new Error('Cannot ban super admin account.');
    }
    user.status = 'banned';
    user.banReason = reason;
    user.bannedAt = new Date().toISOString();
    this.saveUsers(users);
    return this.getAllUsers();
  },

  unbanUser(id: string): Omit<UserAccount, 'passwordHash' | 'salt'>[] {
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

  updateUserRole(id: string, role: 'admin' | 'user'): Omit<UserAccount, 'passwordHash' | 'salt'>[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    if (user.email.toLowerCase() === 'affulnana112@gmail.com' && role !== 'admin') {
      throw new Error('Cannot demote super admin.');
    }
    user.role = role;
    this.saveUsers(users);
    return this.getAllUsers();
  },

  updateUserNotes(id: string, notes: string): Omit<UserAccount, 'passwordHash' | 'salt'>[] {
    const users = this.loadUsers();
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new Error('User not found.');
    }
    user.adminNotes = notes;
    this.saveUsers(users);
    return this.getAllUsers();
  },

  deleteUser(id: string): Omit<UserAccount, 'passwordHash' | 'salt'>[] {
    let users = this.loadUsers();
    const target = users.find((u) => u.id === id);
    if (target && target.email.toLowerCase() === 'affulnana112@gmail.com') {
      throw new Error('Cannot delete super admin account.');
    }
    users = users.filter((u) => u.id !== id);
    this.saveUsers(users);
    return this.getAllUsers();
  },
};

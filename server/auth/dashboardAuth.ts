import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const SESSION_COOKIE_NAME = 'marisel_session';

interface StoredAuthRecord {
  salt: string;
  hash: string;
  updatedAt: string;
}

const RUNTIME_SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

let pendingRecoveryCode: { codeHash: string; expiresAt: number } | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readStoredAuth(): StoredAuthRecord | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAuthRecord>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return parsed as StoredAuthRecord;
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredAuth(passcode: string): void {
  ensureDataDir();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  const payload: StoredAuthRecord = {
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
  const tempFile = `${AUTH_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tempFile, AUTH_FILE);
}

function getEnvPasscode(): string | null {
  const raw = process.env.DASHBOARD_PASSCODE;
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw.trim();
  }
  return null;
}

export function isSetupRequired(): boolean {
  if (getEnvPasscode() !== null) return false;
  return readStoredAuth() === null;
}

export function isEnvPasscodeManaged(): boolean {
  return getEnvPasscode() !== null;
}

export function claimInitialPasscode(passcode: string): void {
  if (!isSetupRequired()) {
    throw new Error(
      'Dashboard passcode is already configured. Please sign in with your existing passcode.'
    );
  }
  const clean = passcode.trim();
  if (clean.length < 6 || clean.length > 128) {
    throw new Error('Passcode must be between 6 and 128 characters.');
  }
  writeStoredAuth(clean);
}

export function verifyPasscode(passcode: string): boolean {
  const clean = passcode.trim();
  if (!clean) return false;

  const envPass = getEnvPasscode();
  if (envPass !== null) {
    const a = crypto.createHash('sha256').update(clean).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }

  const stored = readStoredAuth();
  if (!stored) return false;

  const derived = crypto.scryptSync(clean, stored.salt, 64);
  const expected = Buffer.from(stored.hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function updatePasscode(currentPasscode: string, nextPasscode: string): void {
  if (isEnvPasscodeManaged()) {
    throw new Error(
      'Passcode is managed via the DASHBOARD_PASSCODE environment variable.'
    );
  }
  if (!verifyPasscode(currentPasscode)) {
    throw new Error('Current passcode is incorrect.');
  }
  const cleanNext = nextPasscode.trim();
  if (cleanNext.length < 6 || cleanNext.length > 128) {
    throw new Error('New passcode must be between 6 and 128 characters.');
  }
  writeStoredAuth(cleanNext);
}

export function createRecoveryCode(): string {
  if (isEnvPasscodeManaged()) {
    throw new Error(
      'Passcode is managed via DASHBOARD_PASSCODE in environment secrets.'
    );
  }
  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  pendingRecoveryCode = {
    codeHash,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
  return code;
}

export function resetPasscodeWithRecovery(code: string, nextPasscode: string): void {
  if (isEnvPasscodeManaged()) {
    throw new Error(
      'Passcode is managed via DASHBOARD_PASSCODE in environment secrets.'
    );
  }
  if (!pendingRecoveryCode || Date.now() > pendingRecoveryCode.expiresAt) {
    pendingRecoveryCode = null;
    throw new Error('Recovery code expired or not requested. Request a new code.');
  }
  const cleanCode = code.trim();
  const submittedHash = crypto.createHash('sha256').update(cleanCode).digest();
  const expectedHash = Buffer.from(pendingRecoveryCode.codeHash, 'hex');
  if (
    submittedHash.length !== expectedHash.length ||
    !crypto.timingSafeEqual(submittedHash, expectedHash)
  ) {
    throw new Error('Invalid recovery code.');
  }

  const cleanNext = nextPasscode.trim();
  if (cleanNext.length < 6 || cleanNext.length > 128) {
    throw new Error('New passcode must be between 6 and 128 characters.');
  }
  pendingRecoveryCode = null;
  writeStoredAuth(cleanNext);
}

export interface TokenPayload {
  exp: number;
  nonce: string;
  userId: string;
  email: string;
  role: 'admin' | 'user';
}

export function issueAuthToken(userId: string = 'admin_super_1', email: string = 'affulnana112@gmail.com', role: 'admin' | 'user' = 'admin'): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payloadJson: TokenPayload = { exp: expiresAt, nonce, userId, email, role };
  const payload = Buffer.from(JSON.stringify(payloadJson), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

export function verifyAuthToken(token: string | undefined | null): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (typeof decoded.exp !== 'number' || Date.now() > decoded.exp) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  if (!authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

export function extractCookieToken(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      return decodeURIComponent(pair.slice(idx + 1).trim()) || null;
    }
  }
  return null;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(TOKEN_TTL_MS / 1000)}`,
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function isOriginOrHeaderValidForCookieMutation(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function resolveRequestToken(req: Request): {
  token: string | null;
  viaCookie: boolean;
} {
  const bearer = extractBearerToken(req.headers.authorization);
  if (bearer) {
    return { token: bearer, viaCookie: false };
  }
  const cookieToken = extractCookieToken(req);
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export interface AuthenticatedRequest extends Request {
  auth?: TokenPayload;
}

export function requireDashboardAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const { token, viaCookie } = resolveRequestToken(req);
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Unauthorized. Please sign in to the dashboard.' });
    return;
  }
  if (viaCookie && !isOriginOrHeaderValidForCookieMutation(req)) {
    res.status(403).json({ error: 'Cross-origin mutation blocked.' });
    return;
  }
  req.auth = payload;
  next();
}

export function requireAdminRole(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  requireDashboardAuth(req, res, () => {
    if (req.auth?.role !== 'admin' && req.auth?.email !== 'affulnana112@gmail.com') {
      res.status(403).json({ error: 'Forbidden. Administrator privileges required.' });
      return;
    }
    next();
  });
}

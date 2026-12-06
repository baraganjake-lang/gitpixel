import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';

export const SESSION_COOKIE_NAME = 'gitframe_sid';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export const ROOT_ADMIN_USERNAMES = new Set(['meta', 'serpent', 'oath']);

export function isRootAdminUsername(username: string): boolean {
  return ROOT_ADMIN_USERNAMES.has(username.trim().toLowerCase());
}

export interface AuthUser {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  banner_url: string;
  bio: string;
  headline: string;
  skills: string[];
  status_text: string;
  location: string;
  website: string;
  firebase_uid: string | null;
  theme: 'light' | 'dark';
  is_admin: boolean;
  is_root_admin: boolean;
  is_banned: boolean;
  created_at: string;
}

export interface RawUserRow {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  banner_url: string;
  bio: string;
  headline?: string;
  skills?: string;
  status_text?: string;
  location: string;
  website: string;
  firebase_uid: string | null;
  theme?: string;
  is_admin?: number | boolean;
  is_banned?: number | boolean;
  created_at: string;
}

export function parseSkillsJson(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean).slice(0, 12);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x).trim()).filter(Boolean).slice(0, 12);
      }
    } catch {
      return raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);
    }
  }
  return [];
}

export function formatAuthUser(row: RawUserRow): AuthUser {
  const isRoot = isRootAdminUsername(row.username);
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    avatar_url: row.avatar_url || '',
    banner_url: row.banner_url || '',
    bio: row.bio || '',
    headline: row.headline || '',
    skills: parseSkillsJson(row.skills),
    status_text: row.status_text || '',
    location: row.location || '',
    website: row.website || '',
    firebase_uid: row.firebase_uid ?? null,
    theme: row.theme === 'light' ? 'light' : 'dark',
    is_admin: isRoot || Boolean(row.is_admin),
    is_root_admin: isRoot,
    is_banned: isRoot ? false : Boolean(row.is_banned),
    created_at: row.created_at,
  };
}

export const USER_PUBLIC_SELECT = `
  id, username, display_name, avatar_url, banner_url, bio,
  COALESCE(headline, '') as headline,
  COALESCE(skills, '[]') as skills,
  COALESCE(status_text, '') as status_text,
  location, website, firebase_uid,
  COALESCE(theme, 'dark') as theme,
  COALESCE(is_admin, 0) as is_admin,
  COALESCE(is_banned, 0) as is_banned,
  created_at
`;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isRequestHttps(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const https = isRequestHttps(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isRequestHttps(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function createSession(userId: number): string {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    expiresAt
  );
  return token;
}

export function getUserBySessionToken(token: string | undefined): AuthUser | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.banner_url, u.bio,
              COALESCE(u.headline, '') as headline,
              COALESCE(u.skills, '[]') as skills,
              COALESCE(u.status_text, '') as status_text,
              u.location, u.website, u.firebase_uid,
              COALESCE(u.theme, 'dark') as theme,
              COALESCE(u.is_admin, 0) as is_admin,
              COALESCE(u.is_banned, 0) as is_banned,
              u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token) as (RawUserRow & { expires_at: string }) | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  if (row.is_banned && !isRootAdminUsername(row.username)) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  return formatAuthUser(row);
}

export interface AuthedRequest extends Request {
  user?: AuthUser | null;
}

export function attachUser(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  req.user = getUserBySessionToken(token);
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!req.user.is_admin) {
    res.status(403).json({ error: 'Admin panel access required.' });
    return;
  }
  next();
}

export function verifyCsrf(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'GitFrame') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through
    }
  }
  res.status(403).json({ error: 'Missing required request verification header.' });
}

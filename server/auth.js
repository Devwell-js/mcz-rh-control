import crypto from 'node:crypto';
import { queryGet, execute } from './db.js';

export const SESSION_COOKIE = 'mcz_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const isSecureCookie = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

export async function createSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await execute(
    'INSERT INTO sessions (token, user_id, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
    [token, user.id, user.role, now.toISOString(), expiresAt.toISOString()]
  );
  return { token, expiresAt };
}

export async function deleteSession(token) {
  if (!token) return;
  await execute('DELETE FROM sessions WHERE token = ?', [token]);
}

export function setSessionCookie(res, token) {
  const secureFlag = isSecureCookie ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secureFlag}`
  );
}

export function clearSessionCookie(res) {
  const secureFlag = isSecureCookie ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secureFlag}`
  );
}

export async function requireAuth(req, res, next) {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE];
    if (!token) {
      return res.status(401).json({ error: 'Não autenticado.' });
    }

    const row = await queryGet(
      `SELECT s.token, s.expires_at, u.id AS user_id, u.username, u.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`,
      [token]
    );

    if (!row) {
      clearSessionCookie(res);
      return res.status(401).json({ error: 'Sessão inválida.' });
    }

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await deleteSession(token);
      clearSessionCookie(res);
      return res.status(401).json({ error: 'Sessão expirada.' });
    }

    req.sessionToken = row.token;
    req.user = {
      id: row.user_id,
      username: row.username,
      role: row.role
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Acesso restrito ao administrador.' });
  }
  next();
}

import express from 'express';
import { z } from 'zod';
import { queryGet, execute } from '../db.js';
import {
  hashPassword,
  verifyPassword,
  createSession,
  deleteSession,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  requireAdmin,
  createLoginRateLimiter
} from '../auth.js';
import { ah, logAudit } from '../utils/audit.js';
import { parseWithSchema } from '../utils/validation.js';

const router = express.Router();
const loginLimiter = createLoginRateLimiter({ maxAttempts: 10, windowMs: 15 * 60 * 1000 });

const loginSchema = z.object({
  username: z.string({ error: 'Informe usuário e senha.' }).trim().min(1, 'Informe usuário e senha.'),
  password: z.string({ error: 'Informe usuário e senha.' }).min(1, 'Informe usuário e senha.')
});

const credentialsSchema = z.object({
  username: z.string({ error: 'Informe o usuário.' }).trim().min(1, 'Informe o usuário.'),
  password: z.string().optional().default('')
});

router.post(
  '/auth/login',
  ah(async (req, res) => {
    const ip = loginLimiter.getClientIp(req);
    if (loginLimiter.isBlocked(ip)) {
      return res
        .status(429)
        .json({ error: 'Muitas tentativas de login. Aguarde 15 minutos e tente novamente.' });
    }

    const parsed = parseWithSchema(loginSchema, req.body);
    if (!parsed.ok) {
      return res.status(400).json({ error: parsed.error });
    }

    const { username, password } = parsed.data;
    const user = await queryGet('SELECT * FROM users WHERE username = ?', [username]);
    if (!user || !verifyPassword(password, user.password_hash)) {
      loginLimiter.recordFailure(ip);
      return res.status(401).json({ error: 'Usuário ou senha incorretos.' });
    }

    loginLimiter.clear(ip);
    const { token } = await createSession(user);
    setSessionCookie(res, token);
    await logAudit({ user }, 'LOGIN', 'auth', user.id, `Login de ${user.username} (${user.role})`);
    return res.json({
      user: {
        username: user.username,
        role: user.role
      }
    });
  })
);

router.post(
  '/auth/logout',
  ah(async (req, res) => {
    const cookieHeader = req.headers.cookie || '';
    const match = cookieHeader.match(/(?:^|;\s*)mcz_session=([^;]+)/);
    if (match) {
      try {
        await deleteSession(decodeURIComponent(match[1]));
      } catch {
        await deleteSession(match[1]);
      }
    }
    clearSessionCookie(res);
    return res.json({ ok: true });
  })
);

router.get('/auth/me', requireAuth, (req, res) => {
  return res.json({ user: { username: req.user.username, role: req.user.role } });
});

router.put(
  '/auth/credentials',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const parsed = parseWithSchema(credentialsSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const { username, password } = parsed.data;
    if (password && password.length < 6) {
      return res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
    }

    const conflict = await queryGet('SELECT id FROM users WHERE username = ? AND id != ?', [
      username,
      req.user.id
    ]);
    if (conflict) {
      return res.status(409).json({ error: 'Nome de usuário já está em uso.' });
    }

    const now = new Date().toISOString();
    if (password) {
      await execute('UPDATE users SET username = ?, password_hash = ?, updated_at = ? WHERE id = ?', [
        username,
        hashPassword(password),
        now,
        req.user.id
      ]);
    } else {
      await execute('UPDATE users SET username = ?, updated_at = ? WHERE id = ?', [
        username,
        now,
        req.user.id
      ]);
    }

    await logAudit(req, 'UPDATE', 'auth_credentials', req.user.id, `Credenciais alteradas para ${username}`);
    return res.json({ ok: true, username });
  })
);

export default router;

import express from 'express';
import { z } from 'zod';
import { queryAll, queryGet, execute, uid } from '../db.js';
import { hashPassword, requireAuth, requireAdmin } from '../auth.js';
import { ah, logAudit } from '../utils/audit.js';
import { parseWithSchema } from '../utils/validation.js';

const router = express.Router();

const createUserSchema = z.object({
  username: z.string({ error: 'Informe o usuário.' }).trim().min(1, 'Informe usuário e senha.'),
  password: z
    .string({ error: 'Informe usuário e senha.' })
    .min(6, 'A senha deve ter pelo menos 6 caracteres.'),
  role: z.enum(['admin', 'operational'], { error: 'Perfil inválido.' })
});

const updateUserSchema = z.object({
  username: z.string({ error: 'Informe o usuário.' }).trim().min(1, 'Informe o usuário.'),
  password: z.string().optional().default(''),
  role: z.enum(['admin', 'operational'], { error: 'Perfil inválido.' }).optional()
});

router.get(
  '/users',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const users = await queryAll(
      'SELECT id, username, role, created_at, updated_at FROM users ORDER BY role ASC, username ASC'
    );
    return res.json(users);
  })
);

router.post(
  '/users',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const parsed = parseWithSchema(createUserSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const { username, password, role } = parsed.data;
    const exists = await queryGet('SELECT id FROM users WHERE username = ?', [username]);
    if (exists) {
      return res.status(409).json({ error: 'Nome de usuário já está em uso.' });
    }

    const id = uid('u_');
    const now = new Date().toISOString();
    await execute(
      'INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, username, hashPassword(password), role, now, now]
    );
    await logAudit(req, 'CREATE', 'user', id, `Usuário criado: ${username} (${role})`);
    return res.status(201).json({ id, username, role, created_at: now, updated_at: now });
  })
);

router.put(
  '/users/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Usuário não encontrado.' });

    const parsed = parseWithSchema(updateUserSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const { username, password, role } = parsed.data;
    if (password && password.length < 6) {
      return res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
    }

    const nextRole = role || existing.role;
    if (existing.role === 'admin' && nextRole !== 'admin') {
      const adminRow = await queryGet("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'");
      if (Number(adminRow?.count || 0) <= 1) {
        return res.status(400).json({ error: 'Não é possível rebaixar o único administrador.' });
      }
    }

    const conflict = await queryGet('SELECT id FROM users WHERE username = ? AND id != ?', [
      username,
      req.params.id
    ]);
    if (conflict) return res.status(409).json({ error: 'Nome de usuário já está em uso.' });

    const now = new Date().toISOString();
    if (password) {
      await execute(
        'UPDATE users SET username = ?, password_hash = ?, role = ?, updated_at = ? WHERE id = ?',
        [username, hashPassword(password), nextRole, now, req.params.id]
      );
    } else {
      await execute('UPDATE users SET username = ?, role = ?, updated_at = ? WHERE id = ?', [
        username,
        nextRole,
        now,
        req.params.id
      ]);
    }
    await logAudit(req, 'UPDATE', 'user', req.params.id, `Usuário atualizado: ${username} (${nextRole})`);
    return res.json({ id: req.params.id, username, role: nextRole, updated_at: now });
  })
);

router.delete(
  '/users/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Usuário não encontrado.' });
    if (existing.id === req.user.id) {
      return res.status(400).json({ error: 'Não é possível excluir o usuário logado.' });
    }
    if (existing.role === 'admin') {
      const adminRow = await queryGet("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'");
      if (Number(adminRow?.count || 0) <= 1) {
        return res.status(400).json({ error: 'Não é possível excluir o único administrador.' });
      }
    }
    await execute('DELETE FROM users WHERE id = ?', [req.params.id]);
    await logAudit(req, 'DELETE', 'user', req.params.id, `Usuário excluído: ${existing.username}`);
    return res.json({ ok: true });
  })
);

export default router;

import express from 'express';
import { z } from 'zod';
import { queryGet, execute, uid } from '../db.js';
import { requireAuth, requireAdmin } from '../auth.js';
import { ah, logAudit } from '../utils/audit.js';
import { mapSector } from '../utils/mappers.js';
import { parseWithSchema } from '../utils/validation.js';

const router = express.Router();

const sectorSchema = z.object({
  name: z.string({ error: 'Informe o nome do setor.' }).trim().min(1, 'Informe o nome do setor.'),
  active: z.union([z.boolean(), z.string()]).optional(),
  order: z.union([z.number(), z.string()]).optional()
});

router.post(
  '/sectors',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const parsed = parseWithSchema(sectorSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const { name, active, order } = parsed.data;
    const countRow = await queryGet('SELECT COUNT(*) AS count FROM sectors');
    const id = uid('s');
    const isActive = active === false || active === 'Inativo' ? 0 : 1;
    const sortOrder = Number(order) || Number(countRow?.count || 0) + 1;

    await execute('INSERT INTO sectors (id, name, active, deleted, sort_order) VALUES (?, ?, ?, 0, ?)', [
      id,
      name,
      isActive,
      sortOrder
    ]);

    const created = await queryGet('SELECT * FROM sectors WHERE id = ?', [id]);
    await logAudit(req, 'CREATE', 'sector', id, `Setor criado: ${name}`);
    return res.status(201).json(mapSector(created));
  })
);

router.put(
  '/sectors/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM sectors WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Setor não encontrado.' });

    const parsed = parseWithSchema(sectorSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const { name, active, order } = parsed.data;
    const isActive = active === false || active === 'Inativo' ? 0 : 1;
    const deleted = isActive === 1 ? 0 : Number(existing.deleted);
    const sortOrder = Number(order) || Number(existing.sort_order);

    await execute('UPDATE sectors SET name = ?, active = ?, deleted = ?, sort_order = ? WHERE id = ?', [
      name,
      isActive,
      deleted,
      sortOrder,
      req.params.id
    ]);

    const updated = await queryGet('SELECT * FROM sectors WHERE id = ?', [req.params.id]);
    await logAudit(req, 'UPDATE', 'sector', req.params.id, `Setor atualizado: ${name}`);
    return res.json(mapSector(updated));
  })
);

router.delete(
  '/sectors/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM sectors WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Setor não encontrado.' });

    await execute('UPDATE sectors SET active = 0, deleted = 1 WHERE id = ?', [req.params.id]);
    await logAudit(req, 'DELETE', 'sector', req.params.id, `Setor desativado: ${existing.name}`);
    return res.json({ ok: true });
  })
);

export default router;

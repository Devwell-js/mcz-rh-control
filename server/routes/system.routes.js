import express from 'express';
import { queryAll, queryGet, execute, withTransaction, uid, isRemoteDb } from '../db.js';
import { requireAuth, requireAdmin } from '../auth.js';
import { ah, logAudit } from '../utils/audit.js';
import { buildState } from '../utils/mappers.js';

const router = express.Router();

router.get(
  '/health',
  ah(async (req, res) => {
    await queryGet('SELECT 1 AS ok');
    return res.json({
      ok: true,
      status: 'healthy',
      storageMode: isRemoteDb ? 'turso' : 'local',
      timestamp: new Date().toISOString()
    });
  })
);

router.get(
  '/state',
  requireAuth,
  ah(async (req, res) => {
    return res.json(await buildState(req.user.role));
  })
);

router.get(
  '/audit',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const entity = String(req.query.entity || '').trim();
    const clauses = [];
    const args = [];

    if (entity) {
      clauses.push('entity = ?');
      args.push(entity);
    }
    if (q) {
      clauses.push('(LOWER(username) LIKE ? OR LOWER(action) LIKE ? OR LOWER(entity) LIKE ? OR LOWER(summary) LIKE ?)');
      const pattern = `%${q}%`;
      args.push(pattern, pattern, pattern, pattern);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const logs = await queryAll(
      `SELECT id, user_id, username, action, entity, entity_id, summary, created_at
       FROM audit_logs ${where}
       ORDER BY created_at DESC LIMIT 200`,
      args
    );
    return res.json(logs);
  })
);

router.get(
  '/backup/export',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const nowBr = new Date().toLocaleString('pt-BR');
    await execute(
      "INSERT INTO app_meta (key, value) VALUES ('lastBackup', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [nowBr]
    );
    const exported = await buildState('admin');
    return res.json(exported);
  })
);

router.post(
  '/backup/import',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const data = req.body;
    if (!data || !Array.isArray(data.sectors)) {
      return res.status(400).json({ error: 'Arquivo de backup inválido.' });
    }

    await withTransaction(async (tx) => {
      for (const table of [
        'schedule_cells',
        'courses',
        'credentials',
        'delays',
        'leaves',
        'notices',
        'compensations',
        'overtime',
        'reminders',
        'employees',
        'sectors'
      ]) {
        await tx.run(`DELETE FROM ${table}`);
      }

      for (const s of data.sectors) {
        await tx.run(
          'INSERT INTO sectors (id, name, active, deleted, sort_order) VALUES (?, ?, ?, ?, ?)',
          [s.id || uid('s'), String(s.name || ''), s.active ? 1 : 0, s.deleted ? 1 : 0, Number(s.order) || 1]
        );
      }

      for (const e of data.employees || []) {
        const addressParts = String(e.address || '')
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
        const street = e.street || addressParts[0] || '';
        const houseNumber =
          e.houseNumber ||
          addressParts
            .find((x) => /^n.?[ºo°]*\s*\d/i.test(x) || /^n[uú]mero/i.test(x) || /^\d+$/.test(x))
            ?.replace(/^n.?[ºo°]*\s*/i, '') ||
          '';
        const neighborhood = e.neighborhood || addressParts[1] || '';
        const city = e.city || addressParts[2] || '';
        const dependentsList = Array.isArray(e.dependentsList)
          ? e.dependentsList
          : e.dependentName
            ? [e.dependentName]
            : [];
        const childrenList = Array.isArray(e.childrenList)
          ? e.childrenList
          : e.childName
            ? [{ name: e.childName, age: e.childAge || '' }]
            : [];

        await tx.run(
          `INSERT INTO employees (
            id, name, role, sector_id, entry_time, exit_time, status, notes, cpf, admission,
            periodic_date, birth_date, sex, marital_status, street, house_number, neighborhood,
            city, address, address_full, cep, dependents, dependents_list, has_children,
            children_list, cnh_type, cnh_expiry, phone, email, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            e.id || uid('e'),
            String(e.name || ''),
            e.role || '',
            e.sectorId || '',
            e.entry || '',
            e.exit || '',
            e.status || 'ativo',
            e.notes || '',
            e.cpf || '',
            e.admission || '',
            e.periodicDate || '',
            e.birthDate || '',
            e.sex || '',
            e.maritalStatus || '',
            street,
            houseNumber,
            neighborhood,
            city,
            e.address || '',
            e.addressFull || '',
            e.cep || '',
            e.dependents || 'Não',
            JSON.stringify(dependentsList),
            e.hasChildren || 'Não',
            JSON.stringify(childrenList),
            e.cnhType || '',
            e.cnhExpiry || '',
            e.phone || '',
            e.email || '',
            e.createdAt || '',
            e.updatedAt || ''
          ]
        );
      }

      for (const [schKey, schVal] of Object.entries(data.schedules || {})) {
        const cells = schVal?.cells || {};
        for (const [cellKey, cell] of Object.entries(cells)) {
          const lastDash = cellKey.lastIndexOf('-');
          if (lastDash <= 0) continue;
          const empId = cellKey.slice(0, lastDash);
          const day = Number(cellKey.slice(lastDash + 1));
          if (!empId || !Number.isInteger(day)) continue;
          await tx.run(
            'INSERT INTO schedule_cells (schedule_key, employee_id, day, entry, exit, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [
              schKey,
              empId,
              day,
              String(cell.entry ?? cell.value ?? ''),
              String(cell.exit ?? ''),
              String(cell.status ?? ''),
              String(cell.notes ?? '')
            ]
          );
        }
      }

      for (const c of data.courses || []) {
        await tx.run(
          'INSERT INTO courses (id, name, employee_id, start_date, expiry_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [
            c.id || uid('c'),
            String(c.name || ''),
            c.employeeId || '',
            c.start || '',
            c.expiry || '',
            c.createdAt || '',
            c.updatedAt || ''
          ]
        );
      }

      for (const q of data.credentials || []) {
        await tx.run(
          'INSERT INTO credentials (id, employee_id, date, type, expiry_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [
            q.id || uid('q'),
            q.employeeId || '',
            q.date || '',
            q.type || 'Temporária',
            q.expiry || '',
            q.createdAt || '',
            q.updatedAt || ''
          ]
        );
      }

      for (const d of data.delays || []) {
        await tx.run(
          `INSERT INTO delays (id, employee_id, employee_name, date, expected_entry, expected_exit, actual_entry, actual_exit, entry_late, exit_early, exit_late, overtime_minutes, night_minutes, night_hours, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            d.id || uid('d'),
            d.employeeId || '',
            d.employeeName || '',
            d.date || '',
            d.expectedEntry || '',
            d.expectedExit || '',
            d.actualEntry || '',
            d.actualExit || '',
            Number(d.entryLate) || 0,
            Number(d.exitEarly) || 0,
            Number(d.exitLate) || 0,
            Number(d.overtimeMinutes) || 0,
            Number(d.nightMinutes) || 0,
            Number(d.nightHours) || 0,
            d.createdAt || '',
            d.updatedAt || ''
          ]
        );
      }

      for (const l of data.leaves || []) {
        await tx.run(
          `INSERT INTO leaves (id, type, employee_id, sector_id, start_date, end_date, return_date, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            l.id || uid('l'),
            l.type === 'Dispensa médica' ? 'Atestado' : l.type || 'Férias',
            l.employeeId || '',
            l.sectorId || '',
            l.start || '',
            l.end || '',
            l.returnDate || '',
            l.notes || '',
            l.createdAt || '',
            l.updatedAt || ''
          ]
        );
      }

      for (const n of data.notices || []) {
        await tx.run(
          `INSERT INTO notices (id, employee_id, sector_id, type, start_date, end_date, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            n.id || uid('n'),
            n.employeeId || '',
            n.sectorId || '',
            n.type || '',
            n.start || '',
            n.end || '',
            n.notes || '',
            n.createdAt || '',
            n.updatedAt || ''
          ]
        );
      }

      for (const c of data.compensations || []) {
        await tx.run(
          `INSERT INTO compensations (id, employee_id, sector_id, holiday, work_date, hours, leave_date, status, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            c.id || uid('c'),
            c.employeeId || '',
            c.sectorId || '',
            c.holiday || '',
            c.workDate || '',
            Number(c.hours) || 0,
            c.leaveDate || '',
            c.status || 'pendente',
            c.notes || '',
            c.createdAt || '',
            c.updatedAt || ''
          ]
        );
      }

      for (const o of data.overtime || []) {
        await tx.run(
          `INSERT INTO overtime (id, source_delay_id, employee_id, employee_name, sector_id, date, expected_time, actual_time, manual_hours, reason, notes, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            o.id || uid('o'),
            o.sourceDelayId || '',
            o.employeeId || '',
            o.employeeName || '',
            o.sectorId || '',
            o.date || '',
            o.expected || '',
            o.actual || '',
            Number(o.manualHours) || 0,
            o.reason || '',
            o.notes || '',
            o.status || 'pendente',
            o.createdAt || '',
            o.updatedAt || ''
          ]
        );
      }

      for (const r of data.reminders || []) {
        await tx.run(
          `INSERT INTO reminders (id, title, text, date, done, notes, manual, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            r.id || uid('r'),
            r.title || r.text || 'Lembrete',
            r.text || r.title || 'Lembrete',
            r.date || '',
            r.done ? 1 : 0,
            r.notes || '',
            r.manual === false ? 0 : 1,
            r.createdAt || '',
            r.updatedAt || ''
          ]
        );
      }

      if (data.settings?.lastBackup !== undefined) {
        await tx.run(
          "INSERT INTO app_meta (key, value) VALUES ('lastBackup', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
          [String(data.settings.lastBackup || '')]
        );
      }
    });

    await logAudit(req, 'IMPORT', 'backup', '', 'Backup JSON restaurado');
    return res.json({ ok: true });
  })
);

export default router;

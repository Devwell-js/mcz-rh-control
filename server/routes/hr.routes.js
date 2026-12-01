import express from 'express';
import { z } from 'zod';
import { queryGet, execute, withTransaction, uid } from '../db.js';
import { requireAuth, requireAdmin } from '../auth.js';
import { ah, logAudit } from '../utils/audit.js';
import { calcHours, calcDelayMetrics } from '../utils/domain.js';
import { canOperationalAccessEmployee, syncLeaveToSchedules } from '../utils/mappers.js';
import { parseWithSchema } from '../utils/validation.js';

const router = express.Router();

const courseSchema = z.object({
  name: z.string({ error: 'Preencha o curso, colaborador, início e validade.' }).trim().min(1, 'Preencha o curso, colaborador, início e validade.'),
  employeeId: z.string({ error: 'Preencha o curso, colaborador, início e validade.' }).min(1, 'Preencha o curso, colaborador, início e validade.'),
  start: z.string({ error: 'Preencha o curso, colaborador, início e validade.' }).min(1, 'Preencha o curso, colaborador, início e validade.'),
  expiry: z.string({ error: 'Preencha o curso, colaborador, início e validade.' }).min(1, 'Preencha o curso, colaborador, início e validade.')
});

const credentialSchema = z.object({
  employeeId: z.string({ error: 'Selecione o colaborador e informe a data.' }).min(1, 'Selecione o colaborador e informe a data.'),
  date: z.string({ error: 'Selecione o colaborador e informe a data.' }).min(1, 'Selecione o colaborador e informe a data.'),
  type: z.string().optional().default('Temporária'),
  expiry: z.string().optional().default('')
});

const delaySchema = z.object({
  employeeId: z.string({ error: 'Selecione o colaborador e informe a data.' }).min(1, 'Selecione o colaborador e informe a data.'),
  date: z.string({ error: 'Selecione o colaborador e informe a data.' }).min(1, 'Selecione o colaborador e informe a data.'),
  actualEntry: z.string().optional().default(''),
  actualExit: z.string().optional().default('')
});

const leaveSchema = z.object({
  type: z.string().optional().default('Férias'),
  employeeId: z.string({ error: 'Selecione um colaborador e um período válido.' }).min(1, 'Selecione um colaborador e um período válido.'),
  start: z.string({ error: 'Selecione um colaborador e um período válido.' }).min(1, 'Selecione um colaborador e um período válido.'),
  end: z.string({ error: 'Selecione um colaborador e um período válido.' }).min(1, 'Selecione um colaborador e um período válido.'),
  returnDate: z.string().optional().default(''),
  notes: z.string().optional().default('')
});

const noticeSchema = z.object({
  employeeId: z.string({ error: 'Selecione um colaborador e um período válido.' }).min(1, 'Selecione um colaborador e um período válido.'),
  type: z.string().optional().default('Aviso prévio trabalhado'),
  start: z.string({ error: 'Selecione um colaborador e um período válido.' }).min(1, 'Selecione um colaborador e um período válido.'),
  end: z.string({ error: 'Selecione um colaborador e um período válido.' }).min(1, 'Selecione um colaborador e um período válido.'),
  notes: z.string().optional().default('')
});

const compensationSchema = z.object({
  employeeId: z.string({ error: 'Selecione o colaborador.' }).min(1, 'Selecione o colaborador.'),
  holiday: z.string().optional().default(''),
  workDate: z.string().optional().default(''),
  hours: z.union([z.number(), z.string()]).optional().default(0),
  leaveDate: z.string().optional().default(''),
  status: z.string().optional().default('pendente'),
  notes: z.string().optional().default('')
});

const overtimeSchema = z.object({
  employeeId: z.string({ error: 'Selecione o colaborador e a data.' }).min(1, 'Selecione o colaborador e a data.'),
  date: z.string({ error: 'Selecione o colaborador e a data.' }).min(1, 'Selecione o colaborador e a data.'),
  expected: z.string().optional().default(''),
  actual: z.string().optional().default(''),
  manualHours: z.union([z.number(), z.string(), z.null()]).optional(),
  reason: z.string().optional().default(''),
  notes: z.string().optional().default(''),
  status: z.string().optional().default('pendente')
});

const reminderSchema = z.object({
  title: z.string({ error: 'Informe o título.' }).trim().min(1, 'Informe o título.'),
  date: z.string().optional().default(''),
  done: z.union([z.boolean(), z.string()]).optional().default(false),
  notes: z.string().optional().default('')
});

// ---------- COURSES ----------
router.post(
  '/courses',
  requireAuth,
  ah(async (req, res) => {
    const parsed = parseWithSchema(courseSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { name, employeeId, start, expiry } = parsed.data;

    if (req.user.role === 'operational' && !(await canOperationalAccessEmployee(employeeId))) {
      return res
        .status(403)
        .json({ error: 'Acesso permitido apenas para colaboradores do setor Motoristas.' });
    }
    const id = uid('c');
    const now = new Date().toISOString();
    await execute(
      'INSERT INTO courses (id, name, employee_id, start_date, expiry_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, name, employeeId, start, expiry, now, now]
    );
    await logAudit(req, 'CREATE', 'course', id, `Curso criado: ${name}`);

    return res.status(201).json({
      id,
      name,
      employeeId,
      start,
      expiry,
      createdAt: now,
      updatedAt: now
    });
  })
);

router.put(
  '/courses/:id',
  requireAuth,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM courses WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Curso não encontrado.' });

    const parsed = parseWithSchema(courseSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { name, employeeId, start, expiry } = parsed.data;

    if (
      req.user.role === 'operational' &&
      (!(await canOperationalAccessEmployee(existing.employee_id)) ||
        !(await canOperationalAccessEmployee(employeeId)))
    ) {
      return res
        .status(403)
        .json({ error: 'Acesso permitido apenas para colaboradores do setor Motoristas.' });
    }

    const now = new Date().toISOString();
    await execute(
      'UPDATE courses SET name = ?, employee_id = ?, start_date = ?, expiry_date = ?, updated_at = ? WHERE id = ?',
      [name, employeeId, start, expiry, now, req.params.id]
    );
    await logAudit(req, 'UPDATE', 'course', req.params.id, `Curso atualizado: ${name}`);

    return res.json({
      id: req.params.id,
      name,
      employeeId,
      start,
      expiry,
      createdAt: existing.created_at || '',
      updatedAt: now
    });
  })
);

router.delete(
  '/courses/:id',
  requireAuth,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM courses WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Curso não encontrado.' });
    if (req.user.role === 'operational' && !(await canOperationalAccessEmployee(existing.employee_id))) {
      return res
        .status(403)
        .json({ error: 'Acesso permitido apenas para colaboradores do setor Motoristas.' });
    }
    await execute('DELETE FROM courses WHERE id = ?', [req.params.id]);
    await logAudit(req, 'DELETE', 'course', req.params.id, `Curso excluído: ${existing.name}`);
    return res.json({ ok: true });
  })
);

// ---------- CREDENTIALS ----------
router.post(
  '/credentials',
  requireAuth,
  ah(async (req, res) => {
    const parsed = parseWithSchema(credentialSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { employeeId, date, type, expiry } = parsed.data;

    if (type === 'Temporária' && !expiry) {
      return res.status(400).json({ error: 'Informe o vencimento da credencial temporária.' });
    }
    if (req.user.role === 'operational' && !(await canOperationalAccessEmployee(employeeId))) {
      return res
        .status(403)
        .json({ error: 'Acesso permitido apenas para colaboradores do setor Motoristas.' });
    }

    const id = uid('q');
    const now = new Date().toISOString();
    const cleanExpiry = type === 'Permanente' ? '' : expiry || '';
    await execute(
      'INSERT INTO credentials (id, employee_id, date, type, expiry_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, employeeId, date, type || 'Temporária', cleanExpiry, now, now]
    );
    await logAudit(req, 'CREATE', 'credential', id, `Credencial criada (${type || 'Temporária'})`);

    return res.status(201).json({
      id,
      employeeId,
      date,
      type: type || 'Temporária',
      expiry: cleanExpiry,
      createdAt: now,
      updatedAt: now
    });
  })
);

router.put(
  '/credentials/:id',
  requireAuth,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM credentials WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Credencial não encontrada.' });

    const parsed = parseWithSchema(credentialSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { employeeId, date, type, expiry } = parsed.data;

    if (type === 'Temporária' && !expiry) {
      return res.status(400).json({ error: 'Informe o vencimento da credencial temporária.' });
    }
    if (
      req.user.role === 'operational' &&
      (!(await canOperationalAccessEmployee(existing.employee_id)) ||
        !(await canOperationalAccessEmployee(employeeId)))
    ) {
      return res
        .status(403)
        .json({ error: 'Acesso permitido apenas para colaboradores do setor Motoristas.' });
    }

    const now = new Date().toISOString();
    const cleanExpiry = type === 'Permanente' ? '' : expiry || '';
    await execute(
      'UPDATE credentials SET employee_id = ?, date = ?, type = ?, expiry_date = ?, updated_at = ? WHERE id = ?',
      [employeeId, date, type || 'Temporária', cleanExpiry, now, req.params.id]
    );
    await logAudit(req, 'UPDATE', 'credential', req.params.id, `Credencial atualizada (${type || 'Temporária'})`);

    return res.json({
      id: req.params.id,
      employeeId,
      date,
      type: type || 'Temporária',
      expiry: cleanExpiry,
      createdAt: existing.created_at || '',
      updatedAt: now
    });
  })
);

router.delete(
  '/credentials/:id',
  requireAuth,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM credentials WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Credencial não encontrada.' });
    if (req.user.role === 'operational' && !(await canOperationalAccessEmployee(existing.employee_id))) {
      return res
        .status(403)
        .json({ error: 'Acesso permitido apenas para colaboradores do setor Motoristas.' });
    }
    await execute('DELETE FROM credentials WHERE id = ?', [req.params.id]);
    await logAudit(req, 'DELETE', 'credential', req.params.id, 'Credencial excluída');
    return res.json({ ok: true });
  })
);

// ---------- DELAYS (+ auto overtime & night shift) ----------
async function saveDelayAndOvertime(delayId, body, isUpdate) {
  const employee = await queryGet('SELECT * FROM employees WHERE id = ?', [body.employeeId]);
  if (!employee || !body.date) {
    const err = new Error('Selecione o colaborador e informe a data.');
    err.status = 400;
    throw err;
  }

  const expectedEntry = employee.entry_time || '';
  const expectedExit = employee.exit_time || '';
  const actualEntry = body.actualEntry || '';
  const actualExit = body.actualExit || '';

  const { entryLate, exitEarly, overtimeMinutes, nightMinutes, nightHours } = calcDelayMetrics({
    expectedEntry,
    expectedExit,
    actualEntry,
    actualExit
  });
  const now = new Date().toISOString();

  return withTransaction(async (tx) => {
    await tx.run('DELETE FROM overtime WHERE source_delay_id = ?', [delayId]);

    if (isUpdate) {
      await tx.run(
        `UPDATE delays SET
          employee_id = ?, employee_name = ?, date = ?, expected_entry = ?, expected_exit = ?,
          actual_entry = ?, actual_exit = ?, entry_late = ?, exit_early = ?, exit_late = 0,
          overtime_minutes = ?, night_minutes = ?, night_hours = ?, updated_at = ?
        WHERE id = ?`,
        [
          employee.id,
          employee.name,
          body.date,
          expectedEntry,
          expectedExit,
          actualEntry,
          actualExit,
          entryLate,
          exitEarly,
          overtimeMinutes,
          nightMinutes,
          nightHours,
          now,
          delayId
        ]
      );
    } else {
      await tx.run(
        `INSERT INTO delays (
          id, employee_id, employee_name, date, expected_entry, expected_exit,
          actual_entry, actual_exit, entry_late, exit_early, exit_late, overtime_minutes,
          night_minutes, night_hours, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
        [
          delayId,
          employee.id,
          employee.name,
          body.date,
          expectedEntry,
          expectedExit,
          actualEntry,
          actualExit,
          entryLate,
          exitEarly,
          overtimeMinutes,
          nightMinutes,
          nightHours,
          now,
          now
        ]
      );
    }

    if (overtimeMinutes > 0) {
      const extraHours = Math.round((overtimeMinutes / 60) * 100) / 100;
      await tx.run(
        `INSERT INTO overtime (
          id, source_delay_id, employee_id, employee_name, sector_id, date,
          expected_time, actual_time, manual_hours, reason, notes, status,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendente', ?, ?)`,
        [
          uid('o'),
          delayId,
          employee.id,
          employee.name,
          employee.sector_id || '',
          body.date,
          expectedExit,
          actualExit,
          extraHours,
          'Hora extra gerada automaticamente pela saída registrada',
          `Saída excedeu o horário cadastrado em ${overtimeMinutes} minuto(s).`,
          now,
          now
        ]
      );
    }

    return tx.get('SELECT * FROM delays WHERE id = ?', [delayId]);
  });
}

router.post(
  '/delays',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const parsed = parseWithSchema(delaySchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    try {
      const saved = await saveDelayAndOvertime(uid('d'), parsed.data, false);
      await logAudit(
        req,
        'CREATE',
        'delay',
        saved.id,
        `Registro de horário/atraso para ${saved.employee_name} em ${saved.date}`
      );
      return res.status(201).json(saved);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  })
);

router.put(
  '/delays/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT id FROM delays WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Registro de atraso não encontrado.' });

    const parsed = parseWithSchema(delaySchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    try {
      const saved = await saveDelayAndOvertime(req.params.id, parsed.data, true);
      await logAudit(
        req,
        'UPDATE',
        'delay',
        saved.id,
        `Atraso atualizado para ${saved.employee_name} em ${saved.date}`
      );
      return res.json(saved);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  })
);

router.delete(
  '/delays/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT id, employee_name, date FROM delays WHERE id = ?', [
      req.params.id
    ]);
    if (!existing) return res.status(404).json({ error: 'Registro de atraso não encontrado.' });

    await withTransaction(async (tx) => {
      await tx.run('DELETE FROM delays WHERE id = ?', [req.params.id]);
      await tx.run('DELETE FROM overtime WHERE source_delay_id = ?', [req.params.id]);
    });
    await logAudit(
      req,
      'DELETE',
      'delay',
      req.params.id,
      `Atraso excluído: ${existing.employee_name} (${existing.date})`
    );
    return res.json({ ok: true });
  })
);

// ---------- LEAVES ----------
router.post(
  '/leaves',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const parsed = parseWithSchema(leaveSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const { type, employeeId, start, end, returnDate, notes } = parsed.data;
    if (end < start) {
      return res.status(400).json({ error: 'Selecione um colaborador e um período válido.' });
    }
    const overlap = await queryGet(
      'SELECT id, type, start_date, end_date FROM leaves WHERE employee_id = ? AND start_date <= ? AND end_date >= ?',
      [employeeId, end, start]
    );
    if (overlap) {
      return res.status(409).json({
        error: `Já existe um período cadastrado (${overlap.type}: ${overlap.start_date} a ${overlap.end_date}) que conflita com estas datas.`
      });
    }
    const emp = await queryGet('SELECT name, sector_id FROM employees WHERE id = ?', [employeeId]);
    const id = uid('l');
    const now = new Date().toISOString();
    const cleanType = type === 'Dispensa médica' ? 'Atestado' : type || 'Férias';

    await withTransaction(async (tx) => {
      await tx.run(
        `INSERT INTO leaves (id, type, employee_id, sector_id, start_date, end_date, return_date, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, cleanType, employeeId, emp?.sector_id || '', start, end, returnDate || '', notes || '', now, now]
      );
      await syncLeaveToSchedules(tx, employeeId, emp?.sector_id || '', start, end, cleanType);
    });

    await logAudit(req, 'CREATE', 'leave', id, `${cleanType}: ${emp?.name || employeeId} (${start} a ${end})`);
    return res.status(201).json({ id });
  })
);

router.put(
  '/leaves/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT id FROM leaves WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Período não encontrado.' });

    const parsed = parseWithSchema(leaveSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const { type, employeeId, start, end, returnDate, notes } = parsed.data;
    if (end < start) {
      return res.status(400).json({ error: 'Selecione um colaborador e um período válido.' });
    }
    const overlap = await queryGet(
      'SELECT id, type, start_date, end_date FROM leaves WHERE employee_id = ? AND id != ? AND start_date <= ? AND end_date >= ?',
      [employeeId, req.params.id, end, start]
    );
    if (overlap) {
      return res.status(409).json({
        error: `Já existe um período cadastrado (${overlap.type}: ${overlap.start_date} a ${overlap.end_date}) que conflita com estas datas.`
      });
    }
    const emp = await queryGet('SELECT name, sector_id FROM employees WHERE id = ?', [employeeId]);
    const now = new Date().toISOString();
    const cleanType = type === 'Dispensa médica' ? 'Atestado' : type || 'Férias';

    await withTransaction(async (tx) => {
      await tx.run(
        `UPDATE leaves SET type = ?, employee_id = ?, sector_id = ?, start_date = ?, end_date = ?, return_date = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
        [cleanType, employeeId, emp?.sector_id || '', start, end, returnDate || '', notes || '', now, req.params.id]
      );
      await syncLeaveToSchedules(tx, employeeId, emp?.sector_id || '', start, end, cleanType);
    });

    await logAudit(
      req,
      'UPDATE',
      'leave',
      req.params.id,
      `${cleanType} atualizado: ${emp?.name || employeeId} (${start} a ${end})`
    );
    return res.json({ ok: true });
  })
);

router.delete(
  '/leaves/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    await execute('DELETE FROM leaves WHERE id = ?', [req.params.id]);
    await logAudit(req, 'DELETE', 'leave', req.params.id, `Período excluído (${req.params.id})`);
    return res.json({ ok: true });
  })
);

// ---------- NOTICES ----------
router.post(
  '/notices',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const parsed = parseWithSchema(noticeSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { employeeId, type, start, end, notes } = parsed.data;
    if (end < start) {
      return res.status(400).json({ error: 'Selecione um colaborador e um período válido.' });
    }
    const emp = await queryGet('SELECT sector_id FROM employees WHERE id = ?', [employeeId]);
    const id = uid('n');
    const now = new Date().toISOString();

    await execute(
      `INSERT INTO notices (id, employee_id, sector_id, type, start_date, end_date, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, employeeId, emp?.sector_id || '', type || 'Aviso prévio trabalhado', start, end, notes || '', now, now]
    );
    await logAudit(req, 'CREATE', 'notice', id, `Aviso prévio criado (${type || 'Aviso prévio trabalhado'})`);

    return res.status(201).json({ id });
  })
);

router.put(
  '/notices/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT id FROM notices WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Aviso prévio não encontrado.' });

    const parsed = parseWithSchema(noticeSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { employeeId, type, start, end, notes } = parsed.data;
    if (end < start) {
      return res.status(400).json({ error: 'Selecione um colaborador e um período válido.' });
    }
    const emp = await queryGet('SELECT sector_id FROM employees WHERE id = ?', [employeeId]);
    const now = new Date().toISOString();

    await execute(
      `UPDATE notices SET employee_id = ?, sector_id = ?, type = ?, start_date = ?, end_date = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [employeeId, emp?.sector_id || '', type || 'Aviso prévio trabalhado', start, end, notes || '', now, req.params.id]
    );
    await logAudit(req, 'UPDATE', 'notice', req.params.id, 'Aviso prévio atualizado');

    return res.json({ ok: true });
  })
);

router.delete(
  '/notices/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    await execute('DELETE FROM notices WHERE id = ?', [req.params.id]);
    await logAudit(req, 'DELETE', 'notice', req.params.id, 'Aviso prévio excluído');
    return res.json({ ok: true });
  })
);

// ---------- COMPENSATIONS ----------
router.post(
  '/compensations',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const parsed = parseWithSchema(compensationSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { employeeId, holiday, workDate, hours, leaveDate, status, notes } = parsed.data;
    const emp = await queryGet('SELECT sector_id FROM employees WHERE id = ?', [employeeId]);
    const id = uid('c');
    const now = new Date().toISOString();

    await execute(
      `INSERT INTO compensations (id, employee_id, sector_id, holiday, work_date, hours, leave_date, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        employeeId,
        emp?.sector_id || '',
        holiday || '',
        workDate || '',
        Number(hours) || 0,
        leaveDate || '',
        status || 'pendente',
        notes || '',
        now,
        now
      ]
    );
    await logAudit(req, 'CREATE', 'compensation', id, 'Compensação criada');

    return res.status(201).json({ id });
  })
);

router.put(
  '/compensations/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT id FROM compensations WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Compensação não encontrada.' });

    const parsed = parseWithSchema(compensationSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { employeeId, holiday, workDate, hours, leaveDate, status, notes } = parsed.data;
    const emp = await queryGet('SELECT sector_id FROM employees WHERE id = ?', [employeeId]);
    const now = new Date().toISOString();

    await execute(
      `UPDATE compensations SET employee_id = ?, sector_id = ?, holiday = ?, work_date = ?, hours = ?, leave_date = ?, status = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [
        employeeId,
        emp?.sector_id || '',
        holiday || '',
        workDate || '',
        Number(hours) || 0,
        leaveDate || '',
        status || 'pendente',
        notes || '',
        now,
        req.params.id
      ]
    );
    await logAudit(req, 'UPDATE', 'compensation', req.params.id, 'Compensação atualizada');

    return res.json({ ok: true });
  })
);

router.delete(
  '/compensations/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    await execute('DELETE FROM compensations WHERE id = ?', [req.params.id]);
    await logAudit(req, 'DELETE', 'compensation', req.params.id, 'Compensação excluída');
    return res.json({ ok: true });
  })
);

// ---------- OVERTIME ----------
router.post(
  '/overtime',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const parsed = parseWithSchema(overtimeSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { employeeId, date, expected, actual, manualHours, reason, notes, status } = parsed.data;

    const emp = await queryGet('SELECT name, sector_id FROM employees WHERE id = ?', [employeeId]);
    const calculated = calcHours(expected, actual);
    const hours =
      manualHours !== '' && manualHours !== undefined && manualHours !== null
        ? Number(manualHours)
        : calculated;
    const id = uid('o');
    const now = new Date().toISOString();

    await execute(
      `INSERT INTO overtime (id, source_delay_id, employee_id, employee_name, sector_id, date, expected_time, actual_time, manual_hours, reason, notes, status, created_at, updated_at)
       VALUES (?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        employeeId,
        emp?.name || '',
        emp?.sector_id || '',
        date,
        expected || '',
        actual || '',
        hours,
        reason || '',
        notes || '',
        status || 'pendente',
        now,
        now
      ]
    );
    await logAudit(req, 'CREATE', 'overtime', id, `Hora extra criada (${hours}h)`);

    return res.status(201).json({ id });
  })
);

router.put(
  '/overtime/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM overtime WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Lançamento de hora extra não encontrado.' });

    const parsed = parseWithSchema(overtimeSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { employeeId, date, expected, actual, manualHours, reason, notes, status } = parsed.data;

    const emp = await queryGet('SELECT name, sector_id FROM employees WHERE id = ?', [employeeId]);
    const calculated = calcHours(expected, actual);
    const hours =
      manualHours !== '' && manualHours !== undefined && manualHours !== null
        ? Number(manualHours)
        : calculated;
    const now = new Date().toISOString();

    await execute(
      `UPDATE overtime SET employee_id = ?, employee_name = ?, sector_id = ?, date = ?, expected_time = ?, actual_time = ?, manual_hours = ?, reason = ?, notes = ?, status = ?, updated_at = ?
       WHERE id = ?`,
      [
        employeeId,
        emp?.name || existing.employee_name || '',
        emp?.sector_id || '',
        date,
        expected || '',
        actual || '',
        hours,
        reason || '',
        notes || '',
        status || 'pendente',
        now,
        req.params.id
      ]
    );
    await logAudit(req, 'UPDATE', 'overtime', req.params.id, `Hora extra atualizada (${hours}h)`);

    return res.json({ ok: true });
  })
);

router.delete(
  '/overtime/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    await execute('DELETE FROM overtime WHERE id = ?', [req.params.id]);
    await logAudit(req, 'DELETE', 'overtime', req.params.id, 'Hora extra excluída');
    return res.json({ ok: true });
  })
);

// ---------- REMINDERS ----------
router.post(
  '/reminders',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const parsed = parseWithSchema(reminderSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { title, date, done, notes } = parsed.data;

    const id = uid('r');
    const now = new Date().toISOString();
    const isDone = done === true || done === 'Concluído' ? 1 : 0;

    await execute(
      `INSERT INTO reminders (id, title, text, date, done, notes, manual, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, title, title, date || '', isDone, notes || '', now, now]
    );
    await logAudit(req, 'CREATE', 'reminder', id, `Lembrete criado: ${title}`);

    return res.status(201).json({ id });
  })
);

router.put(
  '/reminders/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT id FROM reminders WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Lembrete não encontrado.' });

    const parsed = parseWithSchema(reminderSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { title, date, done, notes } = parsed.data;

    const now = new Date().toISOString();
    const isDone = done === true || done === 'Concluído' ? 1 : 0;

    await execute(
      `UPDATE reminders SET title = ?, text = ?, date = ?, done = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [title, title, date || '', isDone, notes || '', now, req.params.id]
    );
    await logAudit(req, 'UPDATE', 'reminder', req.params.id, `Lembrete atualizado: ${title}`);

    return res.json({ ok: true });
  })
);

router.delete(
  '/reminders/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    await execute('DELETE FROM reminders WHERE id = ?', [req.params.id]);
    await logAudit(req, 'DELETE', 'reminder', req.params.id, 'Lembrete excluído');
    return res.json({ ok: true });
  })
);

export default router;

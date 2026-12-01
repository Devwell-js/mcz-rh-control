import express from 'express';
import { queryAll, queryGet, execute, withTransaction, uid, isRemoteDb } from './db.js';
import {
  hashPassword,
  verifyPassword,
  createSession,
  deleteSession,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  requireAdmin
} from './auth.js';

const router = express.Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function timeMinutes(v) {
  if (!v || typeof v !== 'string') return 0;
  const parts = v.split(':').map(Number);
  return parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])
    ? parts[0] * 60 + parts[1]
    : 0;
}

function calcHours(expected, actual) {
  if (!expected || !actual) return 0;
  const a = expected.split(':').map(Number);
  const b = actual.split(':').map(Number);
  if (a.length !== 2 || b.length !== 2) return 0;
  let bm = a[0] * 60 + a[1];
  let am = b[0] * 60 + b[1];
  if (am < bm) am += 1440;
  return Math.round((am - bm) / 6) / 10;
}

function calcNightShift(entryTime, exitTime) {
  if (!entryTime || !exitTime) return { nightMinutes: 0, nightHours: 0 };
  const start = timeMinutes(entryTime);
  let end = timeMinutes(exitTime);
  if (end <= start) end += 1440;
  const windows = [
    [0, 300],
    [1320, 1740],
    [2760, 3180]
  ];
  let nightMinutes = 0;
  for (const [wStart, wEnd] of windows) {
    nightMinutes += Math.max(0, Math.min(end, wEnd) - Math.max(start, wStart));
  }
  const nightHours = Math.round((nightMinutes / 52.5) * 100) / 100;
  return { nightMinutes, nightHours };
}

function parseJsonArray(raw, fallback = []) {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function normalizeCpfDigits(cpf) {
  return String(cpf || '').replace(/\D/g, '');
}

function isValidCPF(cpf) {
  const digits = normalizeCpfDigits(cpf);
  if (!digits) return true;
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
  let rev = (sum * 10) % 11;
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== Number(digits[9])) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
  rev = (sum * 10) % 11;
  if (rev === 10 || rev === 11) rev = 0;
  return rev === Number(digits[10]);
}

async function logAudit(req, action, entity, entityId = '', summary = '') {
  try {
    await execute(
      `INSERT INTO audit_logs (id, user_id, username, action, entity, entity_id, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uid('log_'),
        req.user?.id || '',
        req.user?.username || 'sistema',
        action,
        entity,
        String(entityId || ''),
        String(summary || ''),
        new Date().toISOString()
      ]
    );
  } catch {
    // audit log must not block main operation
  }
}

async function syncLeaveToSchedules(tx, employeeId, sectorId, start, end, leaveType) {
  if (!sectorId || !start || !end) return;
  const label = leaveType === 'Férias' ? 'Férias' : 'Atestado';
  const status = leaveType === 'Férias' ? 'ferias' : 'atestado';
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  if (!sy || !ey) return;
  const current = new Date(Date.UTC(sy, sm - 1, sd));
  const last = new Date(Date.UTC(ey, em - 1, ed));
  const sql = `
    INSERT INTO schedule_cells (schedule_key, employee_id, day, entry, exit, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, '')
    ON CONFLICT(schedule_key, employee_id, day) DO UPDATE SET
      entry = excluded.entry,
      exit = excluded.exit,
      status = excluded.status
  `;
  while (current <= last) {
    const year = current.getUTCFullYear();
    const month = current.getUTCMonth() + 1;
    const day = current.getUTCDate();
    const key = `${year}-${String(month).padStart(2, '0')}-${sectorId}`;
    await tx.run(sql, [key, employeeId, day, label, label, status]);
    current.setUTCDate(current.getUTCDate() + 1);
  }
}

async function getMotoristasSector() {
  const sectors = await queryAll('SELECT id, name, active, deleted, sort_order FROM sectors');
  return sectors.find(
    (s) =>
      Number(s.active) === 1 &&
      Number(s.deleted) === 0 &&
      s.name.trim().toLocaleLowerCase('pt-BR') === 'motoristas'
  );
}

function mapSector(row) {
  return {
    id: row.id,
    name: row.name,
    active: Boolean(Number(row.active)),
    deleted: Boolean(Number(row.deleted)),
    order: Number(row.sort_order)
  };
}

function mapEmployee(row) {
  return {
    id: row.id,
    name: row.name,
    role: row.role || '',
    sectorId: row.sector_id || '',
    entry: row.entry_time || '',
    exit: row.exit_time || '',
    status: row.status || 'ativo',
    notes: row.notes || '',
    cpf: row.cpf || '',
    admission: row.admission || '',
    periodicDate: row.periodic_date || '',
    birthDate: row.birth_date || '',
    sex: row.sex || '',
    maritalStatus: row.marital_status || '',
    street: row.street || '',
    houseNumber: row.house_number || '',
    neighborhood: row.neighborhood || '',
    city: row.city || '',
    address: row.address || '',
    addressFull: row.address_full || '',
    cep: row.cep || '',
    dependents: row.dependents || 'Não',
    dependentsList: parseJsonArray(row.dependents_list),
    hasChildren: row.has_children || 'Não',
    childrenList: parseJsonArray(row.children_list),
    cnhType: row.cnh_type || '',
    cnhExpiry: row.cnh_expiry || '',
    phone: row.phone || '',
    email: row.email || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || ''
  };
}

async function buildState(userRole = 'admin') {
  const adminUser = await queryGet("SELECT username FROM users WHERE role = 'admin' LIMIT 1");
  const lastBackupRow = await queryGet("SELECT value FROM app_meta WHERE key = 'lastBackup'");
  const sectors = (
    await queryAll('SELECT id, name, active, deleted, sort_order FROM sectors ORDER BY sort_order ASC')
  ).map(mapSector);

  const allEmployees = (await queryAll('SELECT * FROM employees')).map(mapEmployee);
  const allCourses = (await queryAll('SELECT * FROM courses')).map((c) => ({
    id: c.id,
    name: c.name,
    employeeId: c.employee_id,
    start: c.start_date,
    expiry: c.expiry_date,
    createdAt: c.created_at || '',
    updatedAt: c.updated_at || ''
  }));
  const allCredentials = (await queryAll('SELECT * FROM credentials')).map((q) => ({
    id: q.id,
    employeeId: q.employee_id,
    date: q.date,
    type: q.type,
    expiry: q.expiry_date || '',
    createdAt: q.created_at || '',
    updatedAt: q.updated_at || ''
  }));

  const scheduleRows = await queryAll('SELECT * FROM schedule_cells');
  const schedules = {};
  for (const cell of scheduleRows) {
    if (!schedules[cell.schedule_key]) {
      schedules[cell.schedule_key] = { rows: {}, cells: {} };
    }
    const obj = { entry: cell.entry || '', exit: cell.exit || '' };
    if (cell.status) obj.status = cell.status;
    if (cell.notes) obj.notes = cell.notes;
    schedules[cell.schedule_key].cells[`${cell.employee_id}-${Number(cell.day)}`] = obj;
  }

  if (userRole === 'operational') {
    const driverSector = sectors.find(
      (s) => s.active && !s.deleted && s.name.trim().toLocaleLowerCase('pt-BR') === 'motoristas'
    );
    const driverSectorId = driverSector?.id || '';
    const employees = driverSectorId ? allEmployees.filter((e) => e.sectorId === driverSectorId) : [];
    const empIds = new Set(employees.map((e) => e.id));
    const filteredSchedules = {};
    if (driverSectorId) {
      for (const [key, val] of Object.entries(schedules)) {
        if (key.endsWith(`-${driverSectorId}`)) {
          filteredSchedules[key] = val;
        }
      }
    }
    return {
      settings: {
        username: adminUser?.username || 'Cateringmcz',
        lastBackup: '',
        storageMode: isRemoteDb ? 'turso' : 'local'
      },
      sectors,
      employees,
      schedules: filteredSchedules,
      leaves: [],
      notices: [],
      compensations: [],
      overtime: [],
      reminders: [],
      courses: allCourses.filter((c) => empIds.has(c.employeeId)),
      credentials: allCredentials.filter((q) => empIds.has(q.employeeId)),
      delays: []
    };
  }

  const leaves = (await queryAll('SELECT * FROM leaves')).map((l) => ({
    id: l.id,
    type: l.type === 'Dispensa médica' ? 'Atestado' : l.type,
    employeeId: l.employee_id,
    sectorId: l.sector_id || '',
    start: l.start_date,
    end: l.end_date,
    returnDate: l.return_date || '',
    notes: l.notes || '',
    createdAt: l.created_at || '',
    updatedAt: l.updated_at || ''
  }));

  const notices = (await queryAll('SELECT * FROM notices')).map((n) => ({
    id: n.id,
    employeeId: n.employee_id,
    sectorId: n.sector_id || '',
    type: n.type,
    start: n.start_date,
    end: n.end_date,
    notes: n.notes || '',
    createdAt: n.created_at || '',
    updatedAt: n.updated_at || ''
  }));

  const compensations = (await queryAll('SELECT * FROM compensations')).map((c) => ({
    id: c.id,
    employeeId: c.employee_id,
    sectorId: c.sector_id || '',
    holiday: c.holiday || '',
    workDate: c.work_date || '',
    hours: Number(c.hours) || 0,
    leaveDate: c.leave_date || '',
    status: c.status || 'pendente',
    notes: c.notes || '',
    createdAt: c.created_at || '',
    updatedAt: c.updated_at || ''
  }));

  const overtime = (await queryAll('SELECT * FROM overtime')).map((o) => ({
    id: o.id,
    sourceDelayId: o.source_delay_id || '',
    employeeId: o.employee_id,
    employeeName: o.employee_name || '',
    sectorId: o.sector_id || '',
    date: o.date,
    expected: o.expected_time || '',
    actual: o.actual_time || '',
    manualHours: Number(o.manual_hours) || 0,
    reason: o.reason || '',
    notes: o.notes || '',
    status: o.status || 'pendente',
    createdAt: o.created_at || '',
    updatedAt: o.updated_at || ''
  }));

  const delays = (await queryAll('SELECT * FROM delays')).map((d) => ({
    id: d.id,
    employeeId: d.employee_id,
    employeeName: d.employee_name || '',
    date: d.date,
    expectedEntry: d.expected_entry || '',
    expectedExit: d.expected_exit || '',
    actualEntry: d.actual_entry || '',
    actualExit: d.actual_exit || '',
    entryLate: Number(d.entry_late) || 0,
    exitEarly: Number(d.exit_early) || 0,
    exitLate: Number(d.exit_late) || 0,
    overtimeMinutes: Number(d.overtime_minutes) || 0,
    nightMinutes: Number(d.night_minutes) || 0,
    nightHours: Number(d.night_hours) || 0,
    createdAt: d.created_at || '',
    updatedAt: d.updated_at || ''
  }));

  const reminders = (await queryAll('SELECT * FROM reminders')).map((r) => ({
    id: r.id,
    title: r.title,
    text: r.text || r.title,
    date: r.date || '',
    done: Boolean(Number(r.done)),
    notes: r.notes || '',
    manual: Boolean(Number(r.manual)),
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  }));

  return {
    settings: {
      username: adminUser?.username || 'Cateringmcz',
      lastBackup: lastBackupRow?.value || '',
      storageMode: isRemoteDb ? 'turso' : 'local'
    },
    sectors,
    employees: allEmployees,
    schedules,
    leaves,
    notices,
    compensations,
    overtime,
    reminders,
    courses: allCourses,
    credentials: allCredentials,
    delays
  };
}

function getScheduleSectorId(scheduleKey) {
  const match = String(scheduleKey || '').match(/^\d{4}-\d{2}-(.+)$/);
  return match ? match[1] : '';
}

// ---------- AUTH ROUTES ----------
const loginAttempts = new Map();
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

router.post(
  '/auth/login',
  ah(async (req, res) => {
    const ip = getClientIp(req);
    const now = Date.now();
    const record = loginAttempts.get(ip);
    if (record && record.resetAt > now && record.count >= LOGIN_MAX_ATTEMPTS) {
      return res
        .status(429)
        .json({ error: 'Muitas tentativas de login. Aguarde 15 minutos e tente novamente.' });
    }

    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'Informe usuário e senha.' });
    }
    const user = await queryGet('SELECT * FROM users WHERE username = ?', [String(username)]);
    if (!user || !verifyPassword(String(password), user.password_hash)) {
      if (!record || record.resetAt <= now) {
        loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
      } else {
        record.count += 1;
      }
      return res.status(401).json({ error: 'Usuário ou senha incorretos.' });
    }
    loginAttempts.delete(ip);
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
    const { username, password } = req.body || {};
    const trimmed = String(username || '').trim();
    if (!trimmed) {
      return res.status(400).json({ error: 'Informe o usuário.' });
    }
    const conflict = await queryGet('SELECT id FROM users WHERE username = ? AND id != ?', [
      trimmed,
      req.user.id
    ]);
    if (conflict) {
      return res.status(409).json({ error: 'Nome de usuário já está em uso.' });
    }

    const now = new Date().toISOString();
    if (password && String(password).length > 0) {
      await execute('UPDATE users SET username = ?, password_hash = ?, updated_at = ? WHERE id = ?', [
        trimmed,
        hashPassword(String(password)),
        now,
        req.user.id
      ]);
    } else {
      await execute('UPDATE users SET username = ?, updated_at = ? WHERE id = ?', [
        trimmed,
        now,
        req.user.id
      ]);
    }

    await logAudit(req, 'UPDATE', 'auth_credentials', req.user.id, `Credenciais alteradas para ${trimmed}`);
    return res.json({ ok: true, username: trimmed });
  })
);

// ---------- USERS MANAGEMENT ----------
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
    const { username, password, role } = req.body || {};
    const trimmed = String(username || '').trim();
    if (!trimmed || !password) {
      return res.status(400).json({ error: 'Informe usuário e senha.' });
    }
    if (!['admin', 'operational'].includes(role)) {
      return res.status(400).json({ error: 'Perfil inválido.' });
    }
    const exists = await queryGet('SELECT id FROM users WHERE username = ?', [trimmed]);
    if (exists) {
      return res.status(409).json({ error: 'Nome de usuário já está em uso.' });
    }
    const id = uid('u_');
    const now = new Date().toISOString();
    await execute(
      'INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, trimmed, hashPassword(String(password)), role, now, now]
    );
    await logAudit(req, 'CREATE', 'user', id, `Usuário criado: ${trimmed} (${role})`);
    return res.status(201).json({ id, username: trimmed, role, created_at: now, updated_at: now });
  })
);

router.put(
  '/users/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Usuário não encontrado.' });

    const { username, password, role } = req.body || {};
    const trimmed = String(username || '').trim();
    if (!trimmed) return res.status(400).json({ error: 'Informe o usuário.' });
    const nextRole = role || existing.role;
    if (!['admin', 'operational'].includes(nextRole)) {
      return res.status(400).json({ error: 'Perfil inválido.' });
    }

    if (existing.role === 'admin' && nextRole !== 'admin') {
      const adminRow = await queryGet("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'");
      if (Number(adminRow?.count || 0) <= 1) {
        return res.status(400).json({ error: 'Não é possível rebaixar o único administrador.' });
      }
    }

    const conflict = await queryGet('SELECT id FROM users WHERE username = ? AND id != ?', [
      trimmed,
      req.params.id
    ]);
    if (conflict) return res.status(409).json({ error: 'Nome de usuário já está em uso.' });

    const now = new Date().toISOString();
    if (password && String(password).length > 0) {
      await execute(
        'UPDATE users SET username = ?, password_hash = ?, role = ?, updated_at = ? WHERE id = ?',
        [trimmed, hashPassword(String(password)), nextRole, now, req.params.id]
      );
    } else {
      await execute('UPDATE users SET username = ?, role = ?, updated_at = ? WHERE id = ?', [
        trimmed,
        nextRole,
        now,
        req.params.id
      ]);
    }
    await logAudit(req, 'UPDATE', 'user', req.params.id, `Usuário atualizado: ${trimmed} (${nextRole})`);
    return res.json({ id: req.params.id, username: trimmed, role: nextRole, updated_at: now });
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

// ---------- AUDIT LOG ----------
router.get(
  '/audit',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const logs = await queryAll(
      'SELECT id, user_id, username, action, entity, entity_id, summary, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 200'
    );
    return res.json(logs);
  })
);

// ---------- STATE ----------
router.get(
  '/state',
  requireAuth,
  ah(async (req, res) => {
    return res.json(await buildState(req.user.role));
  })
);

// ---------- SECTORS ----------
router.post(
  '/sectors',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const { name, active, order } = req.body || {};
    const trimmed = String(name || '').trim();
    if (!trimmed) return res.status(400).json({ error: 'Informe o nome do setor.' });

    const countRow = await queryGet('SELECT COUNT(*) AS count FROM sectors');
    const id = uid('s');
    const isActive = active === false || active === 'Inativo' ? 0 : 1;
    const sortOrder = Number(order) || Number(countRow?.count || 0) + 1;

    await execute('INSERT INTO sectors (id, name, active, deleted, sort_order) VALUES (?, ?, ?, 0, ?)', [
      id,
      trimmed,
      isActive,
      sortOrder
    ]);

    const created = await queryGet('SELECT * FROM sectors WHERE id = ?', [id]);
    await logAudit(req, 'CREATE', 'sector', id, `Setor criado: ${trimmed}`);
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

    const { name, active, order } = req.body || {};
    const trimmed = String(name || '').trim();
    if (!trimmed) return res.status(400).json({ error: 'Informe o nome do setor.' });

    const isActive = active === false || active === 'Inativo' ? 0 : 1;
    const deleted = isActive === 1 ? 0 : Number(existing.deleted);
    const sortOrder = Number(order) || Number(existing.sort_order);

    await execute('UPDATE sectors SET name = ?, active = ?, deleted = ?, sort_order = ? WHERE id = ?', [
      trimmed,
      isActive,
      deleted,
      sortOrder,
      req.params.id
    ]);

    const updated = await queryGet('SELECT * FROM sectors WHERE id = ?', [req.params.id]);
    await logAudit(req, 'UPDATE', 'sector', req.params.id, `Setor atualizado: ${trimmed}`);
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

async function findEmployeeByCpfDigits(digits, excludeId = '') {
  if (!digits) return null;
  const rows = await queryAll("SELECT id, name, cpf FROM employees WHERE cpf != ''");
  return rows.find((r) => r.id !== excludeId && normalizeCpfDigits(r.cpf) === digits) || null;
}

// ---------- EMPLOYEES ----------
router.post(
  '/employees',
  requireAuth,
  ah(async (req, res) => {
    const body = req.body || {};
    const trimmedName = String(body.name || '').trim();
    if (!trimmedName) return res.status(400).json({ error: 'Informe o nome.' });

    if (!isValidCPF(body.cpf)) {
      return res.status(400).json({ error: 'CPF inválido. Verifique os números informados.' });
    }
    const cpfDigits = normalizeCpfDigits(body.cpf);
    const dupCpf = await findEmployeeByCpfDigits(cpfDigits);
    if (dupCpf) {
      return res
        .status(409)
        .json({ error: `Já existe um colaborador cadastrado com este CPF (${dupCpf.name}).` });
    }

    const isOp = req.user.role === 'operational';
    const driverSector = isOp ? await getMotoristasSector() : null;
    if (isOp && !driverSector) {
      return res.status(400).json({ error: 'O setor Motoristas não está cadastrado.' });
    }

    const sectorId = isOp ? driverSector.id : String(body.sectorId || '');
    const role = isOp ? 'MOTORISTA' : String(body.role || '').trim();
    const status = isOp ? 'ativo' : String(body.status || 'ativo');

    const dependentsList = Array.isArray(body.dependentsList) ? body.dependentsList : [];
    const childrenList = Array.isArray(body.childrenList) ? body.childrenList : [];
    const address = [body.street, body.houseNumber || '', body.neighborhood, body.city]
      .filter(Boolean)
      .join(', ');
    const addressFull = body.addressFull || `${address}${body.cep ? ` - CEP ${body.cep}` : ''}`;

    const id = uid('e');
    const now = new Date().toISOString();

    await execute(
      `INSERT INTO employees (
        id, name, role, sector_id, entry_time, exit_time, status, notes, cpf, admission,
        periodic_date, birth_date, sex, marital_status, street, house_number, neighborhood,
        city, address, address_full, cep, dependents, dependents_list, has_children,
        children_list, cnh_type, cnh_expiry, phone, email, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        trimmedName,
        role,
        sectorId,
        body.entry || '',
        body.exit || '',
        status,
        body.notes || '',
        body.cpf || '',
        body.admission || '',
        body.periodicDate || '',
        body.birthDate || '',
        body.sex || '',
        body.maritalStatus || '',
        body.street || '',
        body.houseNumber || '',
        body.neighborhood || '',
        body.city || '',
        address,
        addressFull,
        body.cep || '',
        body.dependents || 'Não',
        JSON.stringify(dependentsList),
        body.hasChildren || 'Não',
        JSON.stringify(childrenList),
        body.cnhType || '',
        body.cnhExpiry || '',
        body.phone || '',
        body.email || '',
        now,
        now
      ]
    );

    const created = await queryGet('SELECT * FROM employees WHERE id = ?', [id]);
    await logAudit(req, 'CREATE', 'employee', id, `Colaborador cadastrado: ${trimmedName}`);
    return res.status(201).json(mapEmployee(created));
  })
);

router.put(
  '/employees/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM employees WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Colaborador não encontrado.' });

    const body = req.body || {};
    const trimmedName = String(body.name || '').trim();
    if (!trimmedName) return res.status(400).json({ error: 'Informe o nome.' });

    if (!isValidCPF(body.cpf)) {
      return res.status(400).json({ error: 'CPF inválido. Verifique os números informados.' });
    }
    const cpfDigits = normalizeCpfDigits(body.cpf);
    const dupCpf = await findEmployeeByCpfDigits(cpfDigits, req.params.id);
    if (dupCpf) {
      return res
        .status(409)
        .json({ error: `Já existe outro colaborador cadastrado com este CPF (${dupCpf.name}).` });
    }

    const dependentsList = Array.isArray(body.dependentsList) ? body.dependentsList : [];
    const childrenList = Array.isArray(body.childrenList) ? body.childrenList : [];
    const address = [body.street, body.houseNumber || '', body.neighborhood, body.city]
      .filter(Boolean)
      .join(', ');
    const addressFull = body.addressFull || `${address}${body.cep ? ` - CEP ${body.cep}` : ''}`;
    const now = new Date().toISOString();

    await execute(
      `UPDATE employees SET
        name = ?, role = ?, sector_id = ?, entry_time = ?, exit_time = ?, status = ?, notes = ?,
        cpf = ?, admission = ?, periodic_date = ?, birth_date = ?, sex = ?, marital_status = ?,
        street = ?, house_number = ?, neighborhood = ?, city = ?, address = ?, address_full = ?,
        cep = ?, dependents = ?, dependents_list = ?, has_children = ?, children_list = ?,
        cnh_type = ?, cnh_expiry = ?, phone = ?, email = ?, updated_at = ?
      WHERE id = ?`,
      [
        trimmedName,
        String(body.role || '').trim(),
        String(body.sectorId || ''),
        body.entry || '',
        body.exit || '',
        body.status || 'ativo',
        body.notes || '',
        body.cpf || '',
        body.admission || '',
        body.periodicDate || '',
        body.birthDate || '',
        body.sex || '',
        body.maritalStatus || '',
        body.street || '',
        body.houseNumber || '',
        body.neighborhood || '',
        body.city || '',
        address,
        addressFull,
        body.cep || '',
        body.dependents || 'Não',
        JSON.stringify(dependentsList),
        body.hasChildren || 'Não',
        JSON.stringify(childrenList),
        body.cnhType || '',
        body.cnhExpiry || '',
        body.phone || '',
        body.email || '',
        now,
        req.params.id
      ]
    );

    const updated = await queryGet('SELECT * FROM employees WHERE id = ?', [req.params.id]);
    await logAudit(req, 'UPDATE', 'employee', req.params.id, `Colaborador atualizado: ${trimmedName}`);
    return res.json(mapEmployee(updated));
  })
);

router.delete(
  '/employees/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT id, name FROM employees WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Colaborador não encontrado.' });

    const historyTables = [
      'leaves',
      'notices',
      'delays',
      'overtime',
      'compensations',
      'courses',
      'credentials',
      'schedule_cells'
    ];
    for (const table of historyTables) {
      const found = await queryGet(`SELECT 1 AS ok FROM ${table} WHERE employee_id = ? LIMIT 1`, [
        req.params.id
      ]);
      if (found) {
        return res.status(409).json({
          error:
            'Este colaborador possui histórico registrado (escalas, férias, atrasos, cursos ou credenciais). Inative o cadastro em vez de excluir.',
          hasHistory: true
        });
      }
    }

    await execute('DELETE FROM employees WHERE id = ?', [req.params.id]);
    await logAudit(req, 'DELETE', 'employee', req.params.id, `Colaborador excluído: ${existing.name}`);
    return res.json({ ok: true });
  })
);

// ---------- SCHEDULES ----------
router.put(
  '/schedules/:key',
  requireAuth,
  ah(async (req, res) => {
    const scheduleKey = req.params.key;
    const sectorId = getScheduleSectorId(scheduleKey);
    if (!sectorId) return res.status(400).json({ error: 'Chave de escala inválida.' });

    if (req.user.role === 'operational') {
      const driverSector = await getMotoristasSector();
      if (!driverSector || driverSector.id !== sectorId) {
        return res.status(403).json({ error: 'Acesso permitido apenas à escala de Motoristas.' });
      }
    }

    const cells = req.body?.cells || {};
    await withTransaction(async (tx) => {
      await tx.run('DELETE FROM schedule_cells WHERE schedule_key = ?', [scheduleKey]);
      const sql = `
        INSERT INTO schedule_cells (schedule_key, employee_id, day, entry, exit, status, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `;
      for (const [cellKey, cell] of Object.entries(cells)) {
        if (!cell || typeof cell !== 'object') continue;
        const lastDash = cellKey.lastIndexOf('-');
        if (lastDash <= 0) continue;
        const employeeId = cellKey.slice(0, lastDash);
        const day = Number(cellKey.slice(lastDash + 1));
        if (!employeeId || !Number.isInteger(day) || day < 1 || day > 31) continue;
        const entry = String(cell.entry ?? cell.value ?? '');
        const exit = String(cell.exit ?? '');
        const status = String(cell.status ?? '');
        const notes = String(cell.notes ?? '');
        if (!entry && !exit && !status && !notes) continue;
        await tx.run(sql, [scheduleKey, employeeId, day, entry, exit, status, notes]);
      }
    });

    await logAudit(req, 'UPDATE', 'schedule', scheduleKey, `Escala salva (${scheduleKey})`);
    return res.json({ ok: true });
  })
);

router.delete(
  '/schedules/:key',
  requireAuth,
  ah(async (req, res) => {
    const scheduleKey = req.params.key;
    const sectorId = getScheduleSectorId(scheduleKey);
    if (!sectorId) return res.status(400).json({ error: 'Chave de escala inválida.' });

    if (req.user.role === 'operational') {
      const driverSector = await getMotoristasSector();
      if (!driverSector || driverSector.id !== sectorId) {
        return res.status(403).json({ error: 'Acesso permitido apenas à escala de Motoristas.' });
      }
    }

    await execute('DELETE FROM schedule_cells WHERE schedule_key = ?', [scheduleKey]);
    await logAudit(req, 'DELETE', 'schedule', scheduleKey, `Escala removida (${scheduleKey})`);
    return res.json({ ok: true });
  })
);

async function canOperationalAccessEmployee(employeeId) {
  const driverSector = await getMotoristasSector();
  if (!driverSector) return false;
  const emp = await queryGet('SELECT sector_id FROM employees WHERE id = ?', [employeeId]);
  return Boolean(emp && emp.sector_id === driverSector.id);
}

// ---------- COURSES ----------
router.post(
  '/courses',
  requireAuth,
  ah(async (req, res) => {
    const { name, employeeId, start, expiry } = req.body || {};
    if (!String(name || '').trim() || !employeeId || !start || !expiry) {
      return res.status(400).json({ error: 'Preencha o curso, colaborador, início e validade.' });
    }
    if (req.user.role === 'operational' && !(await canOperationalAccessEmployee(employeeId))) {
      return res
        .status(403)
        .json({ error: 'Acesso permitido apenas para colaboradores do setor Motoristas.' });
    }
    const id = uid('c');
    const now = new Date().toISOString();
    await execute(
      'INSERT INTO courses (id, name, employee_id, start_date, expiry_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, String(name).trim(), employeeId, start, expiry, now, now]
    );
    await logAudit(req, 'CREATE', 'course', id, `Curso criado: ${String(name).trim()}`);

    return res.status(201).json({
      id,
      name: String(name).trim(),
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

    const { name, employeeId, start, expiry } = req.body || {};
    if (!String(name || '').trim() || !employeeId || !start || !expiry) {
      return res.status(400).json({ error: 'Preencha o curso, colaborador, início e validade.' });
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
    await execute(
      'UPDATE courses SET name = ?, employee_id = ?, start_date = ?, expiry_date = ?, updated_at = ? WHERE id = ?',
      [String(name).trim(), employeeId, start, expiry, now, req.params.id]
    );
    await logAudit(req, 'UPDATE', 'course', req.params.id, `Curso atualizado: ${String(name).trim()}`);

    return res.json({
      id: req.params.id,
      name: String(name).trim(),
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
    const { employeeId, date, type, expiry } = req.body || {};
    if (!employeeId || !date) {
      return res.status(400).json({ error: 'Selecione o colaborador e informe a data.' });
    }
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

    const { employeeId, date, type, expiry } = req.body || {};
    if (!employeeId || !date) {
      return res.status(400).json({ error: 'Selecione o colaborador e informe a data.' });
    }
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

  const expectedEntryMin = timeMinutes(expectedEntry);
  let actualEntryMin = timeMinutes(actualEntry);
  if (actualEntry && expectedEntry && actualEntryMin < expectedEntryMin - 720) {
    actualEntryMin += 1440;
  }
  const entryDiff = actualEntry && expectedEntry ? Math.max(0, actualEntryMin - expectedEntryMin) : 0;

  let expectedExitMinutes = timeMinutes(expectedExit);
  let actualExitMinutes = timeMinutes(actualExit);
  if (expectedEntry && expectedExit && expectedExitMinutes <= expectedEntryMin) {
    expectedExitMinutes += 1440;
    if (actualExit && actualExitMinutes < expectedEntryMin - 120) {
      actualExitMinutes += 1440;
    }
  } else if (actualExit && expectedExit && actualExitMinutes < expectedExitMinutes - 720) {
    actualExitMinutes += 1440;
  }

  const exitEarly =
    actualExit && expectedExit && actualExitMinutes < expectedExitMinutes
      ? expectedExitMinutes - actualExitMinutes
      : 0;
  const overtimeMinutes =
    actualExit && expectedExit && actualExitMinutes > expectedExitMinutes
      ? actualExitMinutes - expectedExitMinutes
      : 0;
  const entryLate = entryDiff > 10 ? entryDiff : 0;
  const { nightMinutes, nightHours } = calcNightShift(
    actualEntry || expectedEntry,
    actualExit || expectedExit
  );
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
    try {
      const saved = await saveDelayAndOvertime(uid('d'), req.body || {}, false);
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
    try {
      const saved = await saveDelayAndOvertime(req.params.id, req.body || {}, true);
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
    const { type, employeeId, start, end, returnDate, notes } = req.body || {};
    if (!employeeId || !start || !end || end < start) {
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

    const { type, employeeId, start, end, returnDate, notes } = req.body || {};
    if (!employeeId || !start || !end || end < start) {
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
    const { employeeId, type, start, end, notes } = req.body || {};
    if (!employeeId || !start || !end || end < start) {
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

    const { employeeId, type, start, end, notes } = req.body || {};
    if (!employeeId || !start || !end || end < start) {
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
    const { employeeId, holiday, workDate, hours, leaveDate, status, notes } = req.body || {};
    if (!employeeId) return res.status(400).json({ error: 'Selecione o colaborador.' });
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

    const { employeeId, holiday, workDate, hours, leaveDate, status, notes } = req.body || {};
    if (!employeeId) return res.status(400).json({ error: 'Selecione o colaborador.' });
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
    const { employeeId, date, expected, actual, manualHours, reason, notes, status } = req.body || {};
    if (!employeeId || !date) return res.status(400).json({ error: 'Selecione o colaborador e a data.' });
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

    const { employeeId, date, expected, actual, manualHours, reason, notes, status } = req.body || {};
    if (!employeeId || !date) return res.status(400).json({ error: 'Selecione o colaborador e a data.' });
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
    const { title, date, done, notes } = req.body || {};
    const trimmed = String(title || '').trim();
    if (!trimmed) return res.status(400).json({ error: 'Informe o título.' });
    const id = uid('r');
    const now = new Date().toISOString();
    const isDone = done === true || done === 'Concluído' ? 1 : 0;

    await execute(
      `INSERT INTO reminders (id, title, text, date, done, notes, manual, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, trimmed, trimmed, date || '', isDone, notes || '', now, now]
    );
    await logAudit(req, 'CREATE', 'reminder', id, `Lembrete criado: ${trimmed}`);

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

    const { title, date, done, notes } = req.body || {};
    const trimmed = String(title || '').trim();
    if (!trimmed) return res.status(400).json({ error: 'Informe o título.' });
    const now = new Date().toISOString();
    const isDone = done === true || done === 'Concluído' ? 1 : 0;

    await execute(
      `UPDATE reminders SET title = ?, text = ?, date = ?, done = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [trimmed, trimmed, date || '', isDone, notes || '', now, req.params.id]
    );
    await logAudit(req, 'UPDATE', 'reminder', req.params.id, `Lembrete atualizado: ${trimmed}`);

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

// ---------- BACKUP / RESTORE ----------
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

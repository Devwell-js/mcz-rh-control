import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClient } from '@libsql/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, '..', 'data');

export const isRemoteDb = Boolean(process.env.TURSO_DATABASE_URL);

export const dbPath = isRemoteDb
  ? process.env.TURSO_DATABASE_URL
  : process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.join(dataDir, 'mcz-rh.db');

if (!isRemoteDb) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}

export const client = createClient(
  isRemoteDb
    ? {
        url: process.env.TURSO_DATABASE_URL,
        authToken: process.env.TURSO_AUTH_TOKEN
      }
    : {
        url: pathToFileURL(dbPath).href
      }
);

export function uid(prefix = 'id') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export async function queryAll(sql, args = []) {
  const res = await client.execute({ sql, args });
  return res.rows;
}

export async function queryGet(sql, args = []) {
  const res = await client.execute({ sql, args });
  return res.rows[0] || undefined;
}

export async function execute(sql, args = []) {
  return client.execute({ sql, args });
}

export async function withTransaction(fn) {
  const tx = await client.transaction('write');
  const txDb = {
    async all(sql, args = []) {
      const res = await tx.execute({ sql, args });
      return res.rows;
    },
    async get(sql, args = []) {
      const res = await tx.execute({ sql, args });
      return res.rows[0] || undefined;
    },
    async run(sql, args = []) {
      return tx.execute({ sql, args });
    }
  };
  try {
    const result = await fn(txDb);
    await tx.commit();
    return result;
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

let initPromise = null;

export async function ensureDatabase() {
  if (!initPromise) {
    initPromise = initDatabase().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function initDatabase() {
  if (!isRemoteDb) {
    await client.execute('PRAGMA journal_mode = WAL;');
  }
  await client.execute('PRAGMA foreign_keys = ON;');

  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'operational')),
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS sectors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      deleted INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT DEFAULT '',
      sector_id TEXT,
      entry_time TEXT DEFAULT '',
      exit_time TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ativo',
      notes TEXT DEFAULT '',
      cpf TEXT DEFAULT '',
      admission TEXT DEFAULT '',
      periodic_date TEXT DEFAULT '',
      birth_date TEXT DEFAULT '',
      sex TEXT DEFAULT '',
      marital_status TEXT DEFAULT '',
      street TEXT DEFAULT '',
      house_number TEXT DEFAULT '',
      neighborhood TEXT DEFAULT '',
      city TEXT DEFAULT '',
      address TEXT DEFAULT '',
      address_full TEXT DEFAULT '',
      cep TEXT DEFAULT '',
      dependents TEXT DEFAULT 'Não',
      dependents_list TEXT DEFAULT '[]',
      has_children TEXT DEFAULT 'Não',
      children_list TEXT DEFAULT '[]',
      cnh_type TEXT DEFAULT '',
      cnh_expiry TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS schedule_cells (
      schedule_key TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      day INTEGER NOT NULL,
      entry TEXT DEFAULT '',
      exit TEXT DEFAULT '',
      status TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      PRIMARY KEY (schedule_key, employee_id, day)
    );

    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      start_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS credentials (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      date TEXT NOT NULL,
      type TEXT NOT NULL,
      expiry_date TEXT DEFAULT '',
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS delays (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      employee_name TEXT DEFAULT '',
      date TEXT NOT NULL,
      expected_entry TEXT DEFAULT '',
      expected_exit TEXT DEFAULT '',
      actual_entry TEXT DEFAULT '',
      actual_exit TEXT DEFAULT '',
      entry_late INTEGER DEFAULT 0,
      exit_early INTEGER DEFAULT 0,
      exit_late INTEGER DEFAULT 0,
      overtime_minutes INTEGER DEFAULT 0,
      night_minutes INTEGER DEFAULT 0,
      night_hours REAL DEFAULT 0,
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS leaves (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      sector_id TEXT DEFAULT '',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      return_date TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS notices (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      sector_id TEXT DEFAULT '',
      type TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS compensations (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      sector_id TEXT DEFAULT '',
      holiday TEXT DEFAULT '',
      work_date TEXT DEFAULT '',
      hours REAL DEFAULT 0,
      leave_date TEXT DEFAULT '',
      status TEXT DEFAULT 'pendente',
      notes TEXT DEFAULT '',
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS overtime (
      id TEXT PRIMARY KEY,
      source_delay_id TEXT DEFAULT '',
      employee_id TEXT NOT NULL,
      employee_name TEXT DEFAULT '',
      sector_id TEXT DEFAULT '',
      date TEXT NOT NULL,
      expected_time TEXT DEFAULT '',
      actual_time TEXT DEFAULT '',
      manual_hours REAL DEFAULT 0,
      reason TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      status TEXT DEFAULT 'pendente',
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      text TEXT DEFAULT '',
      date TEXT DEFAULT '',
      done INTEGER DEFAULT 0,
      notes TEXT DEFAULT '',
      manual INTEGER DEFAULT 1,
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT DEFAULT '',
      username TEXT DEFAULT '',
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT DEFAULT '',
      summary TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  const empCols = (await queryAll('PRAGMA table_info(employees)')).map((c) => c.name);
  if (!empCols.includes('phone')) {
    await execute("ALTER TABLE employees ADD COLUMN phone TEXT DEFAULT '';");
  }
  if (!empCols.includes('email')) {
    await execute("ALTER TABLE employees ADD COLUMN email TEXT DEFAULT '';");
  }

  const delayCols = (await queryAll('PRAGMA table_info(delays)')).map((c) => c.name);
  if (!delayCols.includes('night_minutes')) {
    await execute('ALTER TABLE delays ADD COLUMN night_minutes INTEGER DEFAULT 0;');
  }
  if (!delayCols.includes('night_hours')) {
    await execute('ALTER TABLE delays ADD COLUMN night_hours REAL DEFAULT 0;');
  }

<<<<<<< HEAD
  await client.executeMultiple(`
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_employees_sector_status ON employees(sector_id, status);
    CREATE INDEX IF NOT EXISTS idx_schedule_cells_employee ON schedule_cells(employee_id);
    CREATE INDEX IF NOT EXISTS idx_delays_date ON delays(date);
    CREATE INDEX IF NOT EXISTS idx_delays_employee ON delays(employee_id);
    CREATE INDEX IF NOT EXISTS idx_overtime_date ON overtime(date);
    CREATE INDEX IF NOT EXISTS idx_overtime_source_delay ON overtime(source_delay_id);
    CREATE INDEX IF NOT EXISTS idx_leaves_employee_dates ON leaves(employee_id, start_date, end_date);
    CREATE INDEX IF NOT EXISTS idx_courses_employee ON courses(employee_id);
    CREATE INDEX IF NOT EXISTS idx_credentials_employee ON credentials(employee_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
  `);

=======
>>>>>>> e0aeadf59795789209355382c11d712530b6104f
  const sectorCountRow = await queryGet('SELECT COUNT(*) AS count FROM sectors');
  if (Number(sectorCountRow?.count || 0) === 0) {
    const defaults = [
      ['s1', 'Produção Fria', 1],
      ['s2', 'Produção Quente', 2],
      ['s3', 'Triagem', 3],
      ['s4', 'Motoristas', 4],
      ['s5', 'Administração', 5]
    ];
    for (const [id, name, order] of defaults) {
      await execute(
        'INSERT INTO sectors (id, name, active, deleted, sort_order) VALUES (?, ?, 1, 0, ?)',
        [id, name, order]
      );
    }
  }

  const userCountRow = await queryGet('SELECT COUNT(*) AS count FROM users');
  if (Number(userCountRow?.count || 0) === 0) {
    const { hashPassword } = await import('./auth.js');
    const now = new Date().toISOString();
    await execute(
      'INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      ['u_admin', 'Cateringmcz', hashPassword('Fhricciardimcz'), 'admin', now, now]
    );
    await execute(
      'INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      ['u_operacional', 'Operacionalmcz', hashPassword('opmcz2027'), 'operational', now, now]
    );
  }
}

export async function cleanupExpiredSessions() {
  const now = new Date().toISOString();
  await execute('DELETE FROM sessions WHERE expires_at <= ?', [now]);
}

export async function runDailyBackup(targetDir = path.join(path.dirname(dbPath), 'backups')) {
  if (isRemoteDb) return null;
  fs.mkdirSync(targetDir, { recursive: true });
  const todayStr = new Date().toISOString().slice(0, 10);
  const backupFile = path.join(targetDir, `mcz-rh-${todayStr}.db`);
  if (!fs.existsSync(backupFile)) {
    const escapedPath = backupFile.replace(/'/g, "''");
    await execute(`VACUUM INTO '${escapedPath}'`);
  }
  const files = fs
    .readdirSync(targetDir)
    .filter((f) => /^mcz-rh-\d{4}-\d{2}-\d{2}\.db$/.test(f))
    .sort();
  while (files.length > 30) {
    const oldest = files.shift();
    try {
      fs.unlinkSync(path.join(targetDir, oldest));
    } catch {
      // ignore unlink failure
    }
  }
  return backupFile;
}

export async function closeDatabase() {
  client.close();
}

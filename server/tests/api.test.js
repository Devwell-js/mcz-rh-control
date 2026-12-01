import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcz-rh-test-'));
process.env.DB_PATH = path.join(tempDir, 'test-mcz-rh.db');

const { createApp } = await import('../index.js');
const { ensureDatabase, closeDatabase } = await import('../db.js');

let server;
let baseUrl;

async function req(route, { method = 'GET', body, cookie, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const setCookie = res.headers.get('set-cookie');
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, setCookie, headers: res.headers };
}

function extractSessionCookie(setCookieHeader) {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

describe('API Integration Tests — MCZ RH Control', () => {
  before(async () => {
    await ensureDatabase();
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closeDatabase();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup lock on Windows
    }
  });

  it('GET /api/health responde status saudável e /api/state exige autenticação', async () => {
    const health = await req('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.status, 'healthy');

    const unauth = await req('/api/state');
    assert.equal(unauth.status, 401);
  });

  it('autenticação, proteção CSRF por Origin, CRUD e regras de negócio', async () => {
    // 1. Login inválido
    const badLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { username: 'Cateringmcz', password: 'wrong' }
    });
    assert.equal(badLogin.status, 401);

    // 2. Login admin válido
    const loginRes = await req('/api/auth/login', {
      method: 'POST',
      body: { username: 'Cateringmcz', password: 'Fhricciardimcz' }
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.user.role, 'admin');
    const adminCookie = extractSessionCookie(loginRes.setCookie);
    assert.ok(adminCookie.startsWith('mcz_session='));

    // 3. CSRF guard bloqueia Origin externa
    const csrfBlocked = await req('/api/sectors', {
      method: 'POST',
      cookie: adminCookie,
      headers: { Origin: 'https://malicious.example' },
      body: { name: 'Setor Hacker', active: true }
    });
    assert.equal(csrfBlocked.status, 403);

    // 4. Criar setor
    const secRes = await req('/api/sectors', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Logística Teste', active: true, order: 10 }
    });
    assert.equal(secRes.status, 201);
    const sectorId = secRes.data.id;

    // 5. Validação de CPF inválido e duplicado
    const badCpf = await req('/api/employees', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'João Teste', cpf: '111.111.111-11', sectorId }
    });
    assert.equal(badCpf.status, 400);

    const emp1 = await req('/api/employees', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        name: 'Maria Silva',
        role: 'Cozinheira',
        sectorId,
        entry: '08:00',
        exit: '17:00',
        cpf: '529.982.247-25',
        status: 'ativo'
      }
    });
    assert.equal(emp1.status, 201);
    const empId = emp1.data.id;

    const dupCpf = await req('/api/employees', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Outro Nome', cpf: '52998224725', sectorId }
    });
    assert.equal(dupCpf.status, 409);

    // 6. Salvar escala e validar bloqueio de exclusão por histórico
    const schRes = await req(`/api/schedules/2026-11-${sectorId}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        cells: {
          [`${empId}-1`]: { entry: '08:00', exit: '17:00' },
          [`${empId}-2`]: { entry: 'Folga', exit: 'Folga' }
        }
      }
    });
    assert.equal(schRes.status, 200);

    const delBlocked = await req(`/api/employees/${empId}`, {
      method: 'DELETE',
      cookie: adminCookie
    });
    assert.equal(delBlocked.status, 409);
    assert.equal(delBlocked.data.hasHistory, true);

    // 7. Atraso gerando hora extra automaticamente e limpeza atômica ao excluir
    const delayRes = await req('/api/delays', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        employeeId: empId,
        date: '2026-11-10',
        actualEntry: '08:20',
        actualExit: '18:30'
      }
    });
    assert.equal(delayRes.status, 201);
    assert.equal(Number(delayRes.data.entry_late), 20);
    assert.equal(Number(delayRes.data.overtime_minutes), 90);

    let stateRes = await req('/api/state', { cookie: adminCookie });
    assert.equal(stateRes.status, 200);
    assert.equal(stateRes.data.overtime.length, 1);
    assert.equal(stateRes.data.overtime[0].manualHours, 1.5);

    const delDelay = await req(`/api/delays/${delayRes.data.id}`, {
      method: 'DELETE',
      cookie: adminCookie
    });
    assert.equal(delDelay.status, 200);

    stateRes = await req('/api/state', { cookie: adminCookie });
    assert.equal(stateRes.data.overtime.length, 0);

    // 8. Férias sincronizam escala e bloqueiam sobreposição
    const leaveRes = await req('/api/leaves', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        type: 'Férias',
        employeeId: empId,
        start: '2026-12-01',
        end: '2026-12-05',
        returnDate: '2026-12-06'
      }
    });
    assert.equal(leaveRes.status, 201);

    const overlapLeave = await req('/api/leaves', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        type: 'Atestado',
        employeeId: empId,
        start: '2026-12-03',
        end: '2026-12-04'
      }
    });
    assert.equal(overlapLeave.status, 409);

    stateRes = await req('/api/state', { cookie: adminCookie });
    const syncedSchedule = stateRes.data.schedules[`2026-12-${sectorId}`];
    assert.ok(syncedSchedule);
    assert.equal(syncedSchedule.cells[`${empId}-1`].status, 'ferias');

    // 9. Backup Export e Import
    const exportRes = await req('/api/backup/export', { cookie: adminCookie });
    assert.equal(exportRes.status, 200);
    assert.ok(Array.isArray(exportRes.data.sectors));

    const importRes = await req('/api/backup/import', {
      method: 'POST',
      cookie: adminCookie,
      body: exportRes.data
    });
    assert.equal(importRes.status, 200);

    // 10. Logout invalida sessão
    const logoutRes = await req('/api/auth/logout', {
      method: 'POST',
      cookie: adminCookie
    });
    assert.equal(logoutRes.status, 200);
    const afterLogout = await req('/api/auth/me', { cookie: adminCookie });
    assert.equal(afterLogout.status, 401);
  });

  it('perfil operacional (Motoristas) tem acesso estritamente isolado', async () => {
    const loginOp = await req('/api/auth/login', {
      method: 'POST',
      body: { username: 'Operacionalmcz', password: 'opmcz2027' }
    });
    assert.equal(loginOp.status, 200);
    assert.equal(loginOp.data.user.role, 'operational');
    const opCookie = extractSessionCookie(loginOp.setCookie);

    const opState = await req('/api/state', { cookie: opCookie });
    assert.equal(opState.status, 200);
    assert.deepEqual(opState.data.leaves, []);
    assert.deepEqual(opState.data.delays, []);
    assert.deepEqual(opState.data.overtime, []);
    assert.ok(opState.data.employees.every((e) => e.sectorId === 's4'));

    const usersForbidden = await req('/api/users', { cookie: opCookie });
    assert.equal(usersForbidden.status, 403);

    const nonDriverSchedule = await req('/api/schedules/2026-11-s1', {
      method: 'PUT',
      cookie: opCookie,
      body: { cells: {} }
    });
    assert.equal(nonDriverSchedule.status, 403);
  });
});

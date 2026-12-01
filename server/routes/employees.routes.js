import express from 'express';
import { z } from 'zod';
import { queryAll, queryGet, execute, uid } from '../db.js';
import { requireAuth, requireAdmin } from '../auth.js';
import { ah, logAudit } from '../utils/audit.js';
import { isValidCPF, normalizeCpfDigits } from '../utils/domain.js';
import { getMotoristasSector, mapEmployee } from '../utils/mappers.js';
import { parseWithSchema } from '../utils/validation.js';

const router = express.Router();

const employeeSchema = z.object({
  name: z.string({ error: 'Informe o nome.' }).trim().min(1, 'Informe o nome.'),
  role: z.string().optional().default(''),
  sectorId: z.string().optional().default(''),
  entry: z.string().optional().default(''),
  exit: z.string().optional().default(''),
  status: z.string().optional().default('ativo'),
  notes: z.string().optional().default(''),
  cpf: z.string().optional().default(''),
  admission: z.string().optional().default(''),
  periodicDate: z.string().optional().default(''),
  birthDate: z.string().optional().default(''),
  sex: z.string().optional().default(''),
  maritalStatus: z.string().optional().default(''),
  street: z.string().optional().default(''),
  houseNumber: z.string().optional().default(''),
  neighborhood: z.string().optional().default(''),
  city: z.string().optional().default(''),
  address: z.string().optional().default(''),
  addressFull: z.string().optional().default(''),
  cep: z.string().optional().default(''),
  dependents: z.string().optional().default('Não'),
  dependentsList: z.array(z.string()).optional().default([]),
  hasChildren: z.string().optional().default('Não'),
  childrenList: z
    .array(
      z.object({
        name: z.string().optional().default(''),
        age: z.union([z.string(), z.number()]).optional().default('')
      })
    )
    .optional()
    .default([]),
  cnhType: z.string().optional().default(''),
  cnhExpiry: z.string().optional().default(''),
  phone: z.string().optional().default(''),
  email: z.string().optional().default('')
});

async function findEmployeeByCpfDigits(digits, excludeId = '') {
  if (!digits) return null;
  const rows = await queryAll("SELECT id, name, cpf FROM employees WHERE cpf != ''");
  return rows.find((r) => r.id !== excludeId && normalizeCpfDigits(r.cpf) === digits) || null;
}

router.post(
  '/employees',
  requireAuth,
  ah(async (req, res) => {
    const parsed = parseWithSchema(employeeSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const body = parsed.data;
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

    const sectorId = isOp ? driverSector.id : body.sectorId;
    const role = isOp ? 'MOTORISTA' : body.role.trim();
    const status = isOp ? 'ativo' : body.status || 'ativo';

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
        body.name,
        role,
        sectorId,
        body.entry,
        body.exit,
        status,
        body.notes,
        body.cpf,
        body.admission,
        body.periodicDate,
        body.birthDate,
        body.sex,
        body.maritalStatus,
        body.street,
        body.houseNumber,
        body.neighborhood,
        body.city,
        address,
        addressFull,
        body.cep,
        body.dependents,
        JSON.stringify(body.dependentsList),
        body.hasChildren,
        JSON.stringify(body.childrenList),
        body.cnhType,
        body.cnhExpiry,
        body.phone,
        body.email,
        now,
        now
      ]
    );

    const created = await queryGet('SELECT * FROM employees WHERE id = ?', [id]);
    await logAudit(req, 'CREATE', 'employee', id, `Colaborador cadastrado: ${body.name}`);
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

    const parsed = parseWithSchema(employeeSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const body = parsed.data;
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
        body.name,
        body.role.trim(),
        body.sectorId,
        body.entry,
        body.exit,
        body.status || 'ativo',
        body.notes,
        body.cpf,
        body.admission,
        body.periodicDate,
        body.birthDate,
        body.sex,
        body.maritalStatus,
        body.street,
        body.houseNumber,
        body.neighborhood,
        body.city,
        address,
        addressFull,
        body.cep,
        body.dependents,
        JSON.stringify(body.dependentsList),
        body.hasChildren,
        JSON.stringify(body.childrenList),
        body.cnhType,
        body.cnhExpiry,
        body.phone,
        body.email,
        now,
        req.params.id
      ]
    );

    const updated = await queryGet('SELECT * FROM employees WHERE id = ?', [req.params.id]);
    await logAudit(req, 'UPDATE', 'employee', req.params.id, `Colaborador atualizado: ${body.name}`);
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

export default router;

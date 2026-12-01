import React, { useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api, ApiError } from '../../lib/api';
import { isValidCPF, maskCEP, maskCPF, maskPhone } from '../../lib/formatters';
import type { ChildInfo, Employee } from '../../types/rh';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';

type TabId = 'personal' | 'work' | 'address' | 'family';

interface FormState {
  name: string;
  role: string;
  sectorId: string;
  entry: string;
  exit: string;
  status: string;
  notes: string;
  cpf: string;
  phone: string;
  email: string;
  admission: string;
  periodicDate: string;
  birthDate: string;
  sex: string;
  maritalStatus: string;
  cep: string;
  street: string;
  houseNumber: string;
  neighborhood: string;
  city: string;
  dependents: string;
  dependentsList: string[];
  hasChildren: string;
  childrenList: ChildInfo[];
  cnhType: string;
  cnhExpiry: string;
}

export function EmployeeFormModal({
  open,
  employee,
  onClose
}: {
  open: boolean;
  employee: Employee | null;
  onClose: () => void;
}) {
  const { state, isOperational, motoristasSector, refreshState, setSaveStatus } = useApp();
  const toast = useToast();

  const [tab, setTab] = useState<TabId>('personal');
  const [saving, setSaving] = useState(false);
  const [lookingUpCep, setLookingUpCep] = useState(false);
  const [lastLookedUpCep, setLastLookedUpCep] = useState('');
  const [form, setForm] = useState<FormState>({
    name: '',
    role: '',
    sectorId: '',
    entry: '',
    exit: '',
    status: 'ativo',
    notes: '',
    cpf: '',
    phone: '',
    email: '',
    admission: '',
    periodicDate: '',
    birthDate: '',
    sex: '',
    maritalStatus: '',
    cep: '',
    street: '',
    houseNumber: '',
    neighborhood: '',
    city: '',
    dependents: 'Não',
    dependentsList: [],
    hasChildren: 'Não',
    childrenList: [],
    cnhType: '',
    cnhExpiry: ''
  });

  useEffect(() => {
    if (!open) return;
    setTab('personal');
    const defaultSector = isOperational
      ? motoristasSector?.id || ''
      : state.sectors.find((s) => s.active && !s.deleted)?.id || '';

    if (employee) {
      setLastLookedUpCep((employee.cep || '').replace(/\D/g, ''));
      setForm({
        name: employee.name || '',
        role: employee.role || '',
        sectorId: employee.sectorId || defaultSector,
        entry: employee.entry || '',
        exit: employee.exit || '',
        status: employee.status || 'ativo',
        notes: employee.notes || '',
        cpf: maskCPF(employee.cpf || ''),
        phone: maskPhone(employee.phone || ''),
        email: employee.email || '',
        admission: employee.admission || '',
        periodicDate: employee.periodicDate || '',
        birthDate: employee.birthDate || '',
        sex: employee.sex || '',
        maritalStatus: employee.maritalStatus || '',
        cep: maskCEP(employee.cep || ''),
        street: employee.street || employee.address || '',
        houseNumber: employee.houseNumber || '',
        neighborhood: employee.neighborhood || '',
        city: employee.city || '',
        dependents: employee.dependents || 'Não',
        dependentsList: Array.isArray(employee.dependentsList) ? [...employee.dependentsList] : [],
        hasChildren: employee.hasChildren || 'Não',
        childrenList: Array.isArray(employee.childrenList)
          ? employee.childrenList.map((c) => ({ name: c.name || '', age: c.age || '' }))
          : [],
        cnhType: employee.cnhType || '',
        cnhExpiry: employee.cnhExpiry || ''
      });
    } else {
      setLastLookedUpCep('');
      setForm({
        name: '',
        role: isOperational ? 'MOTORISTA' : '',
        sectorId: defaultSector,
        entry: '',
        exit: '',
        status: 'ativo',
        notes: '',
        cpf: '',
        phone: '',
        email: '',
        admission: '',
        periodicDate: '',
        birthDate: '',
        sex: '',
        maritalStatus: '',
        cep: '',
        street: '',
        houseNumber: '',
        neighborhood: '',
        city: '',
        dependents: 'Não',
        dependentsList: [],
        hasChildren: 'Não',
        childrenList: [],
        cnhType: '',
        cnhExpiry: ''
      });
    }
  }, [open, employee, isOperational, motoristasSector, state.sectors]);

  const handleCepChange = async (raw: string) => {
    const masked = maskCEP(raw);
    setForm((prev) => ({ ...prev, cep: masked }));
    const digits = masked.replace(/\D/g, '');
    if (digits.length < 8) {
      setLastLookedUpCep('');
      return;
    }
    if (digits.length === 8 && digits !== lastLookedUpCep) {
      setLastLookedUpCep(digits);
      setLookingUpCep(true);
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
        if (res.ok) {
          const data = (await res.json()) as {
            erro?: boolean;
            logradouro?: string;
            bairro?: string;
            localidade?: string;
          };
          if (!data.erro) {
            setForm((prev) => ({
              ...prev,
              street: data.logradouro || prev.street,
              neighborhood: data.bairro || prev.neighborhood,
              city: data.localidade || prev.city
            }));
          }
        }
      } catch {
        // ignore network lookup error
      } finally {
        setLookingUpCep(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setTab('personal');
      toast.error('Informe o nome completo do colaborador.');
      return;
    }
    if (!isValidCPF(form.cpf)) {
      setTab('personal');
      toast.error('CPF inválido. Verifique os dígitos informados.');
      return;
    }
    if (isOperational && !motoristasSector) {
      toast.error('O setor Motoristas não está cadastrado.');
      return;
    }

    const address = [form.street, form.houseNumber, form.neighborhood, form.city]
      .filter(Boolean)
      .join(', ');
    const payload = {
      name: form.name.trim(),
      role: isOperational ? 'MOTORISTA' : form.role.trim(),
      sectorId: isOperational ? motoristasSector!.id : form.sectorId,
      entry: form.entry,
      exit: form.exit,
      status: isOperational ? 'ativo' : form.status,
      notes: form.notes,
      cpf: maskCPF(form.cpf),
      phone: maskPhone(form.phone),
      email: form.email.trim(),
      admission: form.admission,
      periodicDate: form.periodicDate,
      birthDate: form.birthDate,
      sex: form.sex,
      maritalStatus: form.maritalStatus,
      street: form.street,
      houseNumber: form.houseNumber,
      neighborhood: form.neighborhood,
      city: form.city,
      address,
      addressFull: `${address}${form.cep ? ` - CEP ${maskCEP(form.cep)}` : ''}`,
      cep: maskCEP(form.cep),
      dependents: form.dependents,
      dependentsList: form.dependentsList.map((d) => d.trim()).filter(Boolean),
      hasChildren: form.hasChildren,
      childrenList: form.childrenList
        .filter((c) => c.name.trim())
        .map((c) => ({ name: c.name.trim(), age: String(c.age || '').trim() })),
      cnhType: form.cnhType,
      cnhExpiry: form.cnhExpiry
    };

    setSaving(true);
    setSaveStatus('saving');
    try {
      if (employee) {
        await api.updateEmployee(employee.id, payload);
        toast.success('Colaborador atualizado com sucesso.');
      } else {
        await api.createEmployee(payload);
        toast.success(isOperational ? 'Motorista cadastrado com sucesso.' : 'Colaborador cadastrado com sucesso.');
      }
      await refreshState();
      setSaveStatus('saved');
      onClose();
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar colaborador.');
    } finally {
      setSaving(false);
    }
  };

  const availableSectors = state.sectors.filter(
    (s) => (s.active && !s.deleted) || s.id === form.sectorId
  );

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'personal', label: 'Dados Pessoais' },
    { id: 'work', label: 'Profissional & Jornada' },
    { id: 'address', label: 'Endereço' },
    { id: 'family', label: 'Dependentes & CNH' }
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        employee
          ? `Editar colaborador — ${employee.name}`
          : isOperational
            ? 'Cadastrar motorista'
            : 'Novo colaborador'
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="employee-form" loading={saving}>
            {saving ? 'Salvando...' : 'Salvar cadastro'}
          </Button>
        </>
      }
    >
      <form id="employee-form" onSubmit={handleSubmit} className="space-y-5">
        <div className="flex overflow-x-auto border-b border-[var(--border-subtle)] gap-1 -mx-1 px-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-[#0b3b6e] text-[#0b3b6e] dark:border-blue-400 dark:text-blue-400'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'personal' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Nome completo *" className="sm:col-span-2">
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Nome completo do colaborador"
                required
              />
            </Field>
            <Field label="CPF">
              <Input
                value={form.cpf}
                maxLength={14}
                onChange={(e) => setForm({ ...form, cpf: maskCPF(e.target.value) })}
                placeholder="000.000.000-00"
              />
            </Field>
            <Field label="Data de nascimento">
              <Input
                type="date"
                value={form.birthDate}
                onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
              />
            </Field>
            <Field label="Telefone / WhatsApp">
              <Input
                value={form.phone}
                maxLength={15}
                onChange={(e) => setForm({ ...form, phone: maskPhone(e.target.value) })}
                placeholder="(82) 99999-9999"
              />
            </Field>
            <Field label="E-mail">
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="email@exemplo.com"
              />
            </Field>
            <Field label="Sexo">
              <Select value={form.sex} onChange={(e) => setForm({ ...form, sex: e.target.value })}>
                <option value="">Selecione</option>
                <option value="Masculino">Masculino</option>
                <option value="Feminino">Feminino</option>
              </Select>
            </Field>
            <Field label="Estado civil">
              <Select
                value={form.maritalStatus}
                onChange={(e) => setForm({ ...form, maritalStatus: e.target.value })}
              >
                <option value="">Selecione</option>
                <option value="Solteiro(a)">Solteiro(a)</option>
                <option value="Casado(a)">Casado(a)</option>
                <option value="Divorciado(a)">Divorciado(a)</option>
                <option value="Viúvo(a)">Viúvo(a)</option>
                <option value="União estável">União estável</option>
              </Select>
            </Field>
          </div>
        )}

        {tab === 'work' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {!isOperational && (
              <>
                <Field label="Função / Cargo">
                  <Input
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    placeholder="Ex.: Cozinheiro(a), Auxiliar, Motorista"
                  />
                </Field>
                <Field label="Setor">
                  <Select
                    value={form.sectorId}
                    onChange={(e) => setForm({ ...form, sectorId: e.target.value })}
                  >
                    {availableSectors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {s.deleted ? ' (excluído)' : ''}
                      </option>
                    ))}
                  </Select>
                </Field>
              </>
            )}
            <Field label="Data de admissão">
              <Input
                type="date"
                value={form.admission}
                onChange={(e) => setForm({ ...form, admission: e.target.value })}
              />
            </Field>
            <Field label="Data do exame periódico" hint="Vencimento calculado em +365 dias">
              <Input
                type="date"
                value={form.periodicDate}
                onChange={(e) => setForm({ ...form, periodicDate: e.target.value })}
              />
            </Field>
            <Field label="Horário de entrada">
              <Input
                type="time"
                value={form.entry}
                onChange={(e) => setForm({ ...form, entry: e.target.value })}
              />
            </Field>
            <Field label="Horário de saída">
              <Input
                type="time"
                value={form.exit}
                onChange={(e) => setForm({ ...form, exit: e.target.value })}
              />
            </Field>
            {!isOperational && (
              <Field label="Situação">
                <Select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                >
                  <option value="ativo">Ativo</option>
                  <option value="inativo">Inativo</option>
                </Select>
              </Field>
            )}
            <Field label="Observações" className="sm:col-span-2">
              <Textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Anotações internas sobre o colaborador..."
              />
            </Field>
          </div>
        )}

        {tab === 'address' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="CEP"
              hint={lookingUpCep ? 'Consultando endereço via ViaCEP...' : 'Digite 8 dígitos para preenchimento automático'}
            >
              <div className="relative">
                <Input
                  value={form.cep}
                  maxLength={9}
                  onChange={(e) => void handleCepChange(e.target.value)}
                  placeholder="00000-000"
                />
                {lookingUpCep && (
                  <Loader2 className="h-4 w-4 animate-spin text-[#0b3b6e] absolute right-3 top-2.5" />
                )}
              </div>
            </Field>
            <Field label="Número da casa">
              <Input
                value={form.houseNumber}
                onChange={(e) => setForm({ ...form, houseNumber: e.target.value })}
                placeholder="Ex.: 142 ou S/N"
              />
            </Field>
            <Field label="Rua / Avenida" className="sm:col-span-2">
              <Input
                value={form.street}
                onChange={(e) => setForm({ ...form, street: e.target.value })}
                placeholder="Logradouro"
              />
            </Field>
            <Field label="Bairro">
              <Input
                value={form.neighborhood}
                onChange={(e) => setForm({ ...form, neighborhood: e.target.value })}
                placeholder="Bairro"
              />
            </Field>
            <Field label="Cidade">
              <Input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Maceió"
              />
            </Field>
          </div>
        )}

        {tab === 'family' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Tipo da CNH">
                <Select
                  value={form.cnhType}
                  onChange={(e) => setForm({ ...form, cnhType: e.target.value })}
                >
                  <option value="">Não informado</option>
                  {['A', 'B', 'C', 'D', 'E', 'ACC', 'AB', 'AC', 'AD', 'AE'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Vencimento da CNH">
                <Input
                  type="date"
                  value={form.cnhExpiry}
                  onChange={(e) => setForm({ ...form, cnhExpiry: e.target.value })}
                />
              </Field>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Field label="Possui dependentes?" className="w-44">
                  <Select
                    value={form.dependents}
                    onChange={(e) => setForm({ ...form, dependents: e.target.value })}
                  >
                    <option value="Não">Não</option>
                    <option value="Sim">Sim</option>
                  </Select>
                </Field>
                {form.dependents === 'Sim' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        dependentsList: [...prev.dependentsList, '']
                      }))
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar dependente
                  </Button>
                )}
              </div>

              {form.dependents === 'Sim' && (
                <div className="space-y-2">
                  {form.dependentsList.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      Clique em "Adicionar dependente" para listar os nomes.
                    </p>
                  ) : (
                    form.dependentsList.map((dep, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <Input
                          value={dep}
                          placeholder={`Nome do dependente ${idx + 1}`}
                          onChange={(e) => {
                            const next = [...form.dependentsList];
                            next[idx] = e.target.value;
                            setForm({ ...form, dependentsList: next });
                          }}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              ...form,
                              dependentsList: form.dependentsList.filter((_, i) => i !== idx)
                            })
                          }
                          aria-label="Remover dependente"
                          className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Field label="Possui filhos?" className="w-44">
                  <Select
                    value={form.hasChildren}
                    onChange={(e) => setForm({ ...form, hasChildren: e.target.value })}
                  >
                    <option value="Não">Não</option>
                    <option value="Sim">Sim</option>
                  </Select>
                </Field>
                {form.hasChildren === 'Sim' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        childrenList: [...prev.childrenList, { name: '', age: '' }]
                      }))
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar filho(a)
                  </Button>
                )}
              </div>

              {form.hasChildren === 'Sim' && (
                <div className="space-y-2">
                  {form.childrenList.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      Clique em "Adicionar filho(a)" para informar nome e idade.
                    </p>
                  ) : (
                    form.childrenList.map((child, idx) => (
                      <div key={idx} className="grid grid-cols-[1fr_96px_auto] gap-2 items-center">
                        <Input
                          value={child.name}
                          placeholder="Nome do(a) filho(a)"
                          onChange={(e) => {
                            const next = [...form.childrenList];
                            next[idx] = { ...next[idx], name: e.target.value };
                            setForm({ ...form, childrenList: next });
                          }}
                        />
                        <Input
                          value={child.age}
                          placeholder="Idade"
                          onChange={(e) => {
                            const next = [...form.childrenList];
                            next[idx] = { ...next[idx], age: e.target.value };
                            setForm({ ...form, childrenList: next });
                          }}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              ...form,
                              childrenList: form.childrenList.filter((_, i) => i !== idx)
                            })
                          }
                          aria-label="Remover filho"
                          className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}

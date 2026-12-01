import React, { useMemo, useState } from 'react';
import { Clock, Download, Moon, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api, ApiError } from '../../lib/api';
import { exportCSV, formatDateBR, getEmployeeName, todayISO } from '../../lib/formatters';
import type { DelayRecord } from '../../types/rh';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field, Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

export function DelaysPage() {
  const { state, refreshState, setSaveStatus } = useApp();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DelayRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [employeeId, setEmployeeId] = useState('');
  const [date, setDate] = useState('');
  const [actualEntry, setActualEntry] = useState('');
  const [actualExit, setActualExit] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.delays.filter((d) => {
      if (monthFilter && !(d.date || '').startsWith(monthFilter)) return false;
      if (q && !getEmployeeName(state, d.employeeId).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [state, search, monthFilter]);

  const summary = useMemo(() => {
    const lateMin = filtered.reduce((n, x) => n + (Number(x.entryLate) || 0), 0);
    const otMin = filtered.reduce((n, x) => n + (Number(x.overtimeMinutes) || 0), 0);
    const nightH = Math.round(filtered.reduce((n, x) => n + (Number(x.nightHours) || 0), 0) * 100) / 100;
    return { count: filtered.length, lateMin, otMin, nightH };
  }, [filtered]);

  const selectedEmployee = useMemo(
    () => state.employees.find((e) => e.id === employeeId),
    [state.employees, employeeId]
  );

  const openModal = (rec: DelayRecord | null) => {
    setEditing(rec);
    setEmployeeId(rec?.employeeId || state.employees[0]?.id || '');
    setDate(rec?.date || todayISO());
    setActualEntry(rec?.actualEntry || '');
    setActualExit(rec?.actualExit || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId || !date) {
      toast.error('Selecione o colaborador e informe a data.');
      return;
    }
    setSaving(true);
    setSaveStatus('saving');
    try {
      const payload = { employeeId, date, actualEntry, actualExit };
      if (editing) {
        await api.updateDelay(editing.id, payload);
        toast.success('Registro de horário atualizado.');
      } else {
        await api.createDelay(payload);
        toast.success('Horário registrado com cálculo automático CLT.');
      }
      await refreshState();
      setSaveStatus('saved');
      setModalOpen(false);
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar registro.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rec: DelayRecord) => {
    const ok = await toast.confirm({
      title: 'Excluir registro de atraso',
      description: `Excluir o registro de ${getEmployeeName(state, rec.employeeId)} em ${formatDateBR(rec.date)} e eventual hora extra gerada automaticamente?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    setSaveStatus('saving');
    try {
      await api.deleteDelay(rec.id);
      await refreshState();
      setSaveStatus('saved');
      toast.success('Registro excluído.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir registro.');
    }
  };

  const handleExportCsv = () => {
    exportCSV(
      `atrasos-${todayISO()}.csv`,
      [
        'Data',
        'Colaborador',
        'Entrada Cadastrada',
        'Entrada Registrada',
        'Atraso (min)',
        'Saída Cadastrada',
        'Saída Registrada',
        'Saída Antecipada (min)',
        'Hora Extra (min)',
        'Adicional Noturno (min)',
        'Horas Noturnas (52m30s)'
      ],
      filtered.map((x) => [
        formatDateBR(x.date),
        getEmployeeName(state, x.employeeId),
        x.expectedEntry,
        x.actualEntry,
        x.entryLate || 0,
        x.expectedExit,
        x.actualExit,
        x.exitEarly || 0,
        x.overtimeMinutes || 0,
        x.nightMinutes || 0,
        x.nightHours || 0
      ])
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Controle de Atrasos e Ponto"
        description="Tolerância de 10 min na entrada, hora extra automática na saída excedida e cálculo CLT de adicional noturno (52m30s entre 22h e 05h)."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </Button>
            <Button size="sm" onClick={() => openModal(null)}>
              <Plus className="h-3.5 w-3.5" />
              Registrar horário
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
          <span className="text-[11px] font-semibold text-[var(--text-muted)]">Registros</span>
          <strong className="font-mono-num block text-xl font-bold mt-1">{summary.count}</strong>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
          <span className="text-[11px] font-semibold text-[var(--text-muted)]">Atrasos acumulados</span>
          <strong className="font-mono-num block text-xl font-bold mt-1 text-rose-600 dark:text-rose-400">
            {summary.lateMin} min
          </strong>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
          <span className="text-[11px] font-semibold text-[var(--text-muted)]">Extras geradas</span>
          <strong className="font-mono-num block text-xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
            {summary.otMin} min
          </strong>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
          <span className="text-[11px] font-semibold text-[var(--text-muted)]">Adicional noturno</span>
          <strong className="font-mono-num block text-xl font-bold mt-1 text-indigo-600 dark:text-indigo-400">
            {summary.nightH}h
          </strong>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-xs)]">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar colaborador..."
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-9 pr-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0b3b6e] focus:outline-none"
          />
        </div>
        <input
          type="month"
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          aria-label="Filtrar por mês"
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
        />
      </div>

      <Panel>
        {filtered.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="Nenhum registro de horário"
            description="Registre horários de entrada e saída para calcular atrasos, extras automáticas e adicional noturno."
            action={
              <Button size="sm" onClick={() => openModal(null)}>
                <Plus className="h-3.5 w-3.5" />
                Registrar horário
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-3.5 py-3">Data</th>
                  <th className="px-3.5 py-3">Colaborador</th>
                  <th className="px-3.5 py-3">Entrada (Prev / Reg)</th>
                  <th className="px-3.5 py-3">Atraso</th>
                  <th className="px-3.5 py-3">Saída (Prev / Reg)</th>
                  <th className="px-3.5 py-3">Antecipada</th>
                  <th className="px-3.5 py-3">Extra</th>
                  <th className="px-3.5 py-3">Noturno CLT</th>
                  <th className="px-3.5 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-[var(--bg-subtle)]/50">
                    <td className="px-3.5 py-3 font-mono-num whitespace-nowrap">
                      {formatDateBR(d.date)}
                    </td>
                    <td className="px-3.5 py-3 font-semibold text-[var(--text-primary)]">
                      {getEmployeeName(state, d.employeeId)}
                    </td>
                    <td className="px-3.5 py-3 font-mono-num">
                      <span className="text-[var(--text-muted)]">{d.expectedEntry || '—'}</span>
                      {' → '}
                      <span className="font-semibold">{d.actualEntry || '—'}</span>
                    </td>
                    <td className="px-3.5 py-3 font-mono-num">
                      {d.entryLate > 0 ? (
                        <Badge tone="danger">{d.entryLate} min</Badge>
                      ) : (
                        <span className="text-[var(--text-muted)]">0 min</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 font-mono-num">
                      <span className="text-[var(--text-muted)]">{d.expectedExit || '—'}</span>
                      {' → '}
                      <span className="font-semibold">{d.actualExit || '—'}</span>
                    </td>
                    <td className="px-3.5 py-3 font-mono-num">
                      {d.exitEarly > 0 ? (
                        <Badge tone="warning">{d.exitEarly} min</Badge>
                      ) : (
                        <span className="text-[var(--text-muted)]">0 min</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 font-mono-num">
                      {d.overtimeMinutes > 0 ? (
                        <Badge tone="success">+{d.overtimeMinutes} min</Badge>
                      ) : (
                        <span className="text-[var(--text-muted)]">0 min</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 font-mono-num">
                      {d.nightMinutes > 0 ? (
                        <Badge tone="purple">
                          <Moon className="h-3 w-3" />
                          {d.nightHours}h ({d.nightMinutes}m)
                        </Badge>
                      ) : (
                        <span className="text-[var(--text-muted)]">0h</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => openModal(d)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => void handleDelete(d)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar registro de horário' : 'Registrar horário / atraso'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="delay-form" loading={saving}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="delay-form" onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field
            label="Colaborador *"
            className="sm:col-span-2"
            hint={
              selectedEmployee
                ? `Jornada cadastrada: ${selectedEmployee.entry || '--:--'} às ${selectedEmployee.exit || '--:--'}`
                : undefined
            }
          >
            <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
              {state.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Data *" className="sm:col-span-2">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label="Entrada registrada">
            <Input
              type="time"
              value={actualEntry}
              onChange={(e) => setActualEntry(e.target.value)}
            />
          </Field>
          <Field label="Saída registrada">
            <Input type="time" value={actualExit} onChange={(e) => setActualExit(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}

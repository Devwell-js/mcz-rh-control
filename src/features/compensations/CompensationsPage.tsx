import React, { useMemo, useState } from 'react';
import { Download, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api, ApiError } from '../../lib/api';
import {
  exportCSV,
  formatDateBR,
  getEmployeeName,
  getSectorName,
  todayISO
} from '../../lib/formatters';
import type { CompensationRecord } from '../../types/rh';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field, Input, Select, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

export function CompensationsPage() {
  const { state, refreshState, setSaveStatus } = useApp();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CompensationRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [employeeId, setEmployeeId] = useState('');
  const [holiday, setHoliday] = useState('');
  const [workDate, setWorkDate] = useState('');
  const [hours, setHours] = useState('');
  const [leaveDate, setLeaveDate] = useState('');
  const [status, setStatus] = useState('pendente');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.compensations.filter((c) => {
      if (statusFilter && c.status !== statusFilter) return false;
      if (
        q &&
        !getEmployeeName(state, c.employeeId).toLowerCase().includes(q) &&
        !(c.holiday || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [state, search, statusFilter]);

  const openModal = (rec: CompensationRecord | null) => {
    setEditing(rec);
    setEmployeeId(rec?.employeeId || state.employees[0]?.id || '');
    setHoliday(rec?.holiday || '');
    setWorkDate(rec?.workDate || '');
    setHours(rec ? String(rec.hours || '') : '');
    setLeaveDate(rec?.leaveDate || '');
    setStatus(rec?.status || 'pendente');
    setNotes(rec?.notes || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId) {
      toast.error('Selecione o colaborador.');
      return;
    }
    setSaving(true);
    setSaveStatus('saving');
    try {
      const payload = { employeeId, holiday, workDate, hours, leaveDate, status, notes };
      if (editing) {
        await api.updateCompensation(editing.id, payload);
        toast.success('Compensação atualizada.');
      } else {
        await api.createCompensation(payload);
        toast.success('Compensação cadastrada.');
      }
      await refreshState();
      setSaveStatus('saved');
      setModalOpen(false);
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar compensação.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rec: CompensationRecord) => {
    const ok = await toast.confirm({
      title: 'Excluir compensação',
      description: `Excluir compensação de ${getEmployeeName(state, rec.employeeId)}?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    setSaveStatus('saving');
    try {
      await api.deleteCompensation(rec.id);
      await refreshState();
      setSaveStatus('saved');
      toast.success('Compensação excluída.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir compensação.');
    }
  };

  const handleExportCsv = () => {
    exportCSV(
      `compensacoes-${todayISO()}.csv`,
      ['Colaborador', 'Setor', 'Feriado', 'Trabalhou em', 'Horas', 'Folga', 'Situação'],
      filtered.map((x) => [
        getEmployeeName(state, x.employeeId),
        getSectorName(state.sectors, x.sectorId),
        x.holiday,
        formatDateBR(x.workDate),
        x.hours || 0,
        formatDateBR(x.leaveDate),
        x.status
      ])
    );
  };

  const renderBadge = (st: string) => {
    if (st === 'compensada') return <Badge tone="success">Compensada</Badge>;
    if (st === 'programada') return <Badge tone="info">Programada</Badge>;
    return <Badge tone="warning">Pendente</Badge>;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Compensações"
        description="Controle de feriados trabalhados e folgas compensatórias."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </Button>
            <Button size="sm" onClick={() => openModal(null)}>
              <Plus className="h-3.5 w-3.5" />
              Nova compensação
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-xs)]">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar colaborador ou feriado..."
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-9 pr-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0b3b6e] focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
        >
          <option value="">Todas situações</option>
          <option value="pendente">Pendente</option>
          <option value="programada">Programada</option>
          <option value="compensada">Compensada</option>
        </select>
      </div>

      <Panel>
        {filtered.length === 0 ? (
          <EmptyState
            icon={RefreshCw}
            title="Nenhuma compensação cadastrada"
            description="Registre feriados trabalhados e acompanhe o agendamento das folgas."
            action={
              <Button size="sm" onClick={() => openModal(null)}>
                <Plus className="h-3.5 w-3.5" />
                Nova compensação
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-4 py-3">Colaborador</th>
                  <th className="px-4 py-3">Setor</th>
                  <th className="px-4 py-3">Feriado</th>
                  <th className="px-4 py-3">Trabalhou em</th>
                  <th className="px-4 py-3">Horas</th>
                  <th className="px-4 py-3">Folga</th>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[var(--bg-subtle)]/50">
                    <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                      {getEmployeeName(state, c.employeeId)}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">
                      {getSectorName(state.sectors, c.sectorId)}
                    </td>
                    <td className="px-4 py-3">{c.holiday || '—'}</td>
                    <td className="px-4 py-3 font-mono-num">{formatDateBR(c.workDate) || '—'}</td>
                    <td className="px-4 py-3 font-mono-num">{c.hours || 0}h</td>
                    <td className="px-4 py-3 font-mono-num">{formatDateBR(c.leaveDate) || '—'}</td>
                    <td className="px-4 py-3">{renderBadge(c.status)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => openModal(c)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => void handleDelete(c)}>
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
        title={editing ? 'Editar compensação' : 'Nova compensação'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="comp-form" loading={saving}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="comp-form" onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Colaborador *" className="sm:col-span-2">
            <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
              {state.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Feriado de origem">
            <Input
              value={holiday}
              onChange={(e) => setHoliday(e.target.value)}
              placeholder="Ex.: Proclamação da República"
            />
          </Field>
          <Field label="Data trabalhada">
            <Input type="date" value={workDate} onChange={(e) => setWorkDate(e.target.value)} />
          </Field>
          <Field label="Quantidade de horas">
            <Input
              type="number"
              step="0.01"
              min="0"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          </Field>
          <Field label="Folga compensatória">
            <Input type="date" value={leaveDate} onChange={(e) => setLeaveDate(e.target.value)} />
          </Field>
          <Field label="Situação" className="sm:col-span-2">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="pendente">Pendente</option>
              <option value="programada">Programada</option>
              <option value="compensada">Compensada</option>
            </Select>
          </Field>
          <Field label="Observações" className="sm:col-span-2">
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}

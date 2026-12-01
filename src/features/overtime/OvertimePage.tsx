import React, { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Timer, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api, ApiError } from '../../lib/api';
import {
  calcHours,
  exportCSV,
  formatDateBR,
  getEmployeeName,
  getSectorName,
  todayISO
} from '../../lib/formatters';
import type { OvertimeRecord } from '../../types/rh';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field, Input, Select, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

export function OvertimePage() {
  const { state, refreshState, setSaveStatus } = useApp();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<OvertimeRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [employeeId, setEmployeeId] = useState('');
  const [date, setDate] = useState('');
  const [expected, setExpected] = useState('16:00');
  const [actual, setActual] = useState('18:30');
  const [manualHours, setManualHours] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('pendente');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.overtime.filter((o) => {
      if (sectorFilter && o.sectorId !== sectorFilter) return false;
      if (statusFilter && o.status !== statusFilter) return false;
      if (monthFilter && !(o.date || '').startsWith(monthFilter)) return false;
      const empName = o.employeeName || getEmployeeName(state, o.employeeId);
      if (q && !empName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [state, search, sectorFilter, statusFilter, monthFilter]);

  const totalHours = useMemo(
    () =>
      Math.round(filtered.reduce((sum, x) => sum + (Number(x.manualHours) || 0), 0) * 100) / 100,
    [filtered]
  );

  const openModal = (rec: OvertimeRecord | null) => {
    setEditing(rec);
    setEmployeeId(rec?.employeeId || state.employees[0]?.id || '');
    setDate(rec?.date || todayISO());
    setExpected(rec?.expected || '16:00');
    setActual(rec?.actual || '18:30');
    setManualHours(rec && rec.manualHours != null ? String(rec.manualHours) : '');
    setReason(rec?.reason || '');
    setNotes(rec?.notes || '');
    setStatus(rec?.status || 'pendente');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId || !date) {
      toast.error('Selecione o colaborador e a data.');
      return;
    }
    setSaving(true);
    setSaveStatus('saving');
    try {
      const payload = { employeeId, date, expected, actual, manualHours, reason, notes, status };
      if (editing) {
        await api.updateOvertime(editing.id, payload);
        toast.success('Hora extra atualizada.');
      } else {
        await api.createOvertime(payload);
        toast.success('Hora extra registrada.');
      }
      await refreshState();
      setSaveStatus('saved');
      setModalOpen(false);
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar hora extra.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rec: OvertimeRecord) => {
    const ok = await toast.confirm({
      title: 'Excluir hora extra',
      description: `Excluir lançamento de ${rec.employeeName || getEmployeeName(state, rec.employeeId)} em ${formatDateBR(rec.date)}?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    setSaveStatus('saving');
    try {
      await api.deleteOvertime(rec.id);
      await refreshState();
      setSaveStatus('saved');
      toast.success('Hora extra excluída.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir hora extra.');
    }
  };

  const handleExportCsv = () => {
    exportCSV(
      `horas-extras-${todayISO()}.csv`,
      ['Colaborador', 'Setor', 'Data', 'Prevista', 'Efetiva', 'Total (h)', 'Situação', 'Motivo'],
      filtered.map((x) => [
        x.employeeName || getEmployeeName(state, x.employeeId),
        getSectorName(state.sectors, x.sectorId),
        formatDateBR(x.date),
        x.expected,
        x.actual,
        Number(x.manualHours) || 0,
        x.status,
        x.reason
      ])
    );
  };

  const renderStatus = (st: string) => {
    if (st === 'aprovada') return <Badge tone="success">Aprovada</Badge>;
    if (st === 'conferida') return <Badge tone="info">Conferida</Badge>;
    if (st === 'arquivada') return <Badge tone="neutral">Arquivada</Badge>;
    return <Badge tone="warning">Pendente</Badge>;
  };

  const previewAutoHours = calcHours(expected, actual);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Horas Extras"
        description="Lançamentos manuais ou gerados automaticamente pelos registros de ponto."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </Button>
            <Button size="sm" onClick={() => openModal(null)}>
              <Plus className="h-3.5 w-3.5" />
              Registrar horas extras
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-xs)]">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar colaborador..."
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-9 pr-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0b3b6e] focus:outline-none"
          />
        </div>
        <select
          value={sectorFilter}
          onChange={(e) => setSectorFilter(e.target.value)}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
        >
          <option value="">Todos os setores</option>
          {state.sectors
            .filter((s) => !s.deleted)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
        >
          <option value="">Todas situações</option>
          <option value="pendente">Pendente</option>
          <option value="conferida">Conferida</option>
          <option value="aprovada">Aprovada</option>
          <option value="arquivada">Arquivada</option>
        </select>
        <input
          type="month"
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          aria-label="Filtrar por mês"
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
        />
        <Badge tone="gold" className="font-mono-num">
          Total filtrado: {totalHours}h
        </Badge>
      </div>

      <Panel>
        {filtered.length === 0 ? (
          <EmptyState
            icon={Timer}
            title="Nenhum lançamento de hora extra"
            description="Registre horas extras manualmente ou através do controle de atrasos e ponto."
            action={
              <Button size="sm" onClick={() => openModal(null)}>
                <Plus className="h-3.5 w-3.5" />
                Registrar horas extras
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
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Prevista</th>
                  <th className="px-4 py-3">Efetiva</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((o) => (
                  <tr key={o.id} className="hover:bg-[var(--bg-subtle)]/50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[var(--text-primary)]">
                        {o.employeeName || getEmployeeName(state, o.employeeId)}
                      </div>
                      {o.reason && (
                        <div className="text-[11px] text-[var(--text-muted)] truncate max-w-xs">
                          {o.reason}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">
                      {getSectorName(state.sectors, o.sectorId)}
                    </td>
                    <td className="px-4 py-3 font-mono-num">{formatDateBR(o.date)}</td>
                    <td className="px-4 py-3 font-mono-num">{o.expected || '—'}</td>
                    <td className="px-4 py-3 font-mono-num">{o.actual || '—'}</td>
                    <td className="px-4 py-3 font-mono-num font-bold text-[var(--text-primary)]">
                      {Number(o.manualHours) || 0}h
                    </td>
                    <td className="px-4 py-3">{renderStatus(o.status)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => openModal(o)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => void handleDelete(o)}>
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
        title={editing ? 'Editar horas extras' : 'Registrar horas extras'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="ot-form" loading={saving}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="ot-form" onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Colaborador *" className="sm:col-span-2">
            <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
              {state.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Data *">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label="Situação">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="pendente">Pendente</option>
              <option value="conferida">Conferida</option>
              <option value="aprovada">Aprovada</option>
              <option value="arquivada">Arquivada</option>
            </Select>
          </Field>
          <Field label="Saída prevista">
            <Input type="time" value={expected} onChange={(e) => setExpected(e.target.value)} />
          </Field>
          <Field label="Saída efetiva">
            <Input type="time" value={actual} onChange={(e) => setActual(e.target.value)} />
          </Field>
          <Field
            label="Lançamento manual (horas)"
            hint={`Se vazio, será calculado automaticamente (${previewAutoHours}h)`}
          >
            <Input
              type="number"
              step="0.01"
              min="0"
              value={manualHours}
              onChange={(e) => setManualHours(e.target.value)}
              placeholder={`${previewAutoHours}`}
            />
          </Field>
          <Field label="Motivo">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Field label="Observações" className="sm:col-span-2">
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { Download, FileWarning, Palmtree, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api, ApiError } from '../../lib/api';
import {
  addDays,
  diffDays,
  exportCSV,
  formatDateBR,
  getEmployeeName,
  getSectorName,
  todayISO
} from '../../lib/formatters';
import type { LeaveRecord, NoticeRecord } from '../../types/rh';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field, Input, Select, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

export function LeavePage() {
  const { state, refreshState, setSaveStatus } = useApp();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  // Leave modal state
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [editingLeave, setEditingLeave] = useState<LeaveRecord | null>(null);
  const [leaveType, setLeaveType] = useState('Férias');
  const [leaveEmp, setLeaveEmp] = useState('');
  const [leaveStart, setLeaveStart] = useState('');
  const [leaveEnd, setLeaveEnd] = useState('');
  const [leaveReturn, setLeaveReturn] = useState('');
  const [leaveNotes, setLeaveNotes] = useState('');
  const [savingLeave, setSavingLeave] = useState(false);

  // Notice modal state
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [editingNotice, setEditingNotice] = useState<NoticeRecord | null>(null);
  const [noticeEmp, setNoticeEmp] = useState('');
  const [noticeType, setNoticeType] = useState('Aviso prévio trabalhado');
  const [noticeStart, setNoticeStart] = useState('');
  const [noticeEnd, setNoticeEnd] = useState('');
  const [noticeNotes, setNoticeNotes] = useState('');
  const [savingNotice, setSavingNotice] = useState(false);

  const filteredLeaves = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.leaves.filter((l) => {
      const normType = l.type === 'Dispensa médica' ? 'Atestado' : l.type;
      if (typeFilter && normType !== typeFilter) return false;
      if (q && !getEmployeeName(state, l.employeeId).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [state, search, typeFilter]);

  const openLeaveModal = (l: LeaveRecord | null) => {
    setEditingLeave(l);
    const t = todayISO();
    setLeaveType(l?.type === 'Dispensa médica' ? 'Atestado' : l?.type || 'Férias');
    setLeaveEmp(l?.employeeId || state.employees[0]?.id || '');
    setLeaveStart(l?.start || t);
    setLeaveEnd(l?.end || t);
    setLeaveReturn(l?.returnDate || addDays(l?.end || t, 1));
    setLeaveNotes(l?.notes || '');
    setLeaveOpen(true);
  };

  const handleSaveLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveEmp || !leaveStart || !leaveEnd || leaveEnd < leaveStart) {
      toast.error('Selecione um colaborador e um período válido.');
      return;
    }
    setSavingLeave(true);
    setSaveStatus('saving');
    try {
      const payload = {
        type: leaveType,
        employeeId: leaveEmp,
        start: leaveStart,
        end: leaveEnd,
        returnDate: leaveReturn,
        notes: leaveNotes
      };
      if (editingLeave) {
        await api.updateLeave(editingLeave.id, payload);
        toast.success('Período atualizado e sincronizado na escala.');
      } else {
        await api.createLeave(payload);
        toast.success('Período cadastrado e sincronizado na escala.');
      }
      await refreshState();
      setSaveStatus('saved');
      setLeaveOpen(false);
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar período.');
    } finally {
      setSavingLeave(false);
    }
  };

  const handleDeleteLeave = async (l: LeaveRecord) => {
    const ok = await toast.confirm({
      title: 'Excluir período',
      description: `Excluir ${l.type} de ${getEmployeeName(state, l.employeeId)} (${formatDateBR(l.start)} a ${formatDateBR(l.end)})?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    setSaveStatus('saving');
    try {
      await api.deleteLeave(l.id);
      await refreshState();
      setSaveStatus('saved');
      toast.success('Período excluído.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir período.');
    }
  };

  const openNoticeModal = (n: NoticeRecord | null) => {
    setEditingNotice(n);
    const t = todayISO();
    setNoticeEmp(n?.employeeId || state.employees[0]?.id || '');
    setNoticeType(n?.type || 'Aviso prévio trabalhado');
    setNoticeStart(n?.start || t);
    setNoticeEnd(n?.end || t);
    setNoticeNotes(n?.notes || '');
    setNoticeOpen(true);
  };

  const handleSaveNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeEmp || !noticeStart || !noticeEnd || noticeEnd < noticeStart) {
      toast.error('Selecione um colaborador e um período válido.');
      return;
    }
    setSavingNotice(true);
    setSaveStatus('saving');
    try {
      const payload = {
        employeeId: noticeEmp,
        type: noticeType,
        start: noticeStart,
        end: noticeEnd,
        notes: noticeNotes
      };
      if (editingNotice) {
        await api.updateNotice(editingNotice.id, payload);
        toast.success('Aviso prévio atualizado.');
      } else {
        await api.createNotice(payload);
        toast.success('Aviso prévio cadastrado.');
      }
      await refreshState();
      setSaveStatus('saved');
      setNoticeOpen(false);
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar aviso prévio.');
    } finally {
      setSavingNotice(false);
    }
  };

  const handleDeleteNotice = async (n: NoticeRecord) => {
    const ok = await toast.confirm({
      title: 'Excluir aviso prévio',
      description: `Excluir aviso prévio de ${getEmployeeName(state, n.employeeId)}?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    setSaveStatus('saving');
    try {
      await api.deleteNotice(n.id);
      await refreshState();
      setSaveStatus('saved');
      toast.success('Aviso prévio excluído.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir aviso prévio.');
    }
  };

  const handleExportCsv = () => {
    exportCSV(
      `ferias-afastamentos-${todayISO()}.csv`,
      ['Tipo', 'Colaborador', 'Setor', 'Início', 'Término', 'Duração (dias)', 'Retorno'],
      filteredLeaves.map((l) => [
        l.type,
        getEmployeeName(state, l.employeeId),
        getSectorName(state.sectors, l.sectorId),
        formatDateBR(l.start),
        formatDateBR(l.end),
        diffDays(l.start, l.end),
        formatDateBR(l.returnDate)
      ])
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Férias, Afastamentos e Avisos Prévios"
        description="Férias e atestados são sincronizados automaticamente com a grade da escala mensal."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={() => openNoticeModal(null)}>
              <Plus className="h-3.5 w-3.5" />
              Novo aviso prévio
            </Button>
            <Button size="sm" onClick={() => openLeaveModal(null)}>
              <Plus className="h-3.5 w-3.5" />
              Novo período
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
            placeholder="Pesquisar colaborador..."
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-9 pr-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0b3b6e] focus:outline-none"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
        >
          <option value="">Todos os tipos</option>
          <option value="Férias">Férias</option>
          <option value="Atestado">Atestado</option>
        </select>
      </div>

      <Panel title="Férias e Atestados">
        {filteredLeaves.length === 0 ? (
          <EmptyState
            icon={Palmtree}
            title="Nenhum período registrado"
            description="Cadastre férias ou atestados médicos para atualizar a escala automaticamente e evitar conflitos."
            action={
              <Button size="sm" onClick={() => openLeaveModal(null)}>
                <Plus className="h-3.5 w-3.5" />
                Novo período
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Colaborador</th>
                  <th className="px-4 py-3">Setor</th>
                  <th className="px-4 py-3">Início</th>
                  <th className="px-4 py-3">Término</th>
                  <th className="px-4 py-3">Duração</th>
                  <th className="px-4 py-3">Retorno</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredLeaves.map((l) => (
                  <tr key={l.id} className="hover:bg-[var(--bg-subtle)]/50">
                    <td className="px-4 py-3">
                      <Badge tone={l.type === 'Férias' ? 'gold' : 'danger'}>{l.type}</Badge>
                    </td>
                    <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                      {getEmployeeName(state, l.employeeId)}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">
                      {getSectorName(state.sectors, l.sectorId)}
                    </td>
                    <td className="px-4 py-3 font-mono-num">{formatDateBR(l.start)}</td>
                    <td className="px-4 py-3 font-mono-num">{formatDateBR(l.end)}</td>
                    <td className="px-4 py-3 font-mono-num">
                      {(() => {
                        const days = diffDays(l.start, l.end);
                        return `${days} ${days === 1 ? 'dia' : 'dias'}`;
                      })()}
                    </td>
                    <td className="px-4 py-3 font-mono-num">
                      {formatDateBR(l.returnDate) || '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => openLeaveModal(l)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => void handleDeleteLeave(l)}
                        >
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

      <Panel
        title="Avisos Prévios"
        actions={
          <Button size="sm" variant="secondary" onClick={() => openNoticeModal(null)}>
            <Plus className="h-3.5 w-3.5" />
            Cadastrar aviso
          </Button>
        }
      >
        {state.notices.length === 0 ? (
          <EmptyState
            icon={FileWarning}
            title="Nenhum aviso prévio cadastrado"
            description="Acompanhe prazos de aviso prévio trabalhado, indenizado ou cumprido em casa."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-4 py-3">Colaborador</th>
                  <th className="px-4 py-3">Setor</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Início</th>
                  <th className="px-4 py-3">Término</th>
                  <th className="px-4 py-3">Período</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {state.notices.map((n) => (
                  <tr key={n.id} className="hover:bg-[var(--bg-subtle)]/50">
                    <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                      {getEmployeeName(state, n.employeeId)}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">
                      {getSectorName(state.sectors, n.sectorId)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="info">{n.type}</Badge>
                    </td>
                    <td className="px-4 py-3 font-mono-num">{formatDateBR(n.start)}</td>
                    <td className="px-4 py-3 font-mono-num">{formatDateBR(n.end)}</td>
                    <td className="px-4 py-3 font-mono-num">
                      {(() => {
                        const days = diffDays(n.start, n.end);
                        return `${days} ${days === 1 ? 'dia' : 'dias'}`;
                      })()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => openNoticeModal(n)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => void handleDeleteNotice(n)}
                        >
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

      {/* Leave Modal */}
      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title={editingLeave ? 'Editar período' : 'Novo período (Férias / Atestado)'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLeaveOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="leave-form" loading={savingLeave}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="leave-form" onSubmit={handleSaveLeave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Tipo *">
            <Select value={leaveType} onChange={(e) => setLeaveType(e.target.value)}>
              <option value="Férias">Férias</option>
              <option value="Atestado">Atestado</option>
            </Select>
          </Field>
          <Field label="Colaborador *">
            <Select value={leaveEmp} onChange={(e) => setLeaveEmp(e.target.value)} required>
              {state.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Data de início *">
            <Input
              type="date"
              value={leaveStart}
              onChange={(e) => setLeaveStart(e.target.value)}
              required
            />
          </Field>
          <Field label="Data de término *">
            <Input
              type="date"
              value={leaveEnd}
              onChange={(e) => {
                setLeaveEnd(e.target.value);
                if (e.target.value) setLeaveReturn(addDays(e.target.value, 1));
              }}
              required
            />
          </Field>
          <Field label="Retorno previsto" className="sm:col-span-2">
            <Input
              type="date"
              value={leaveReturn}
              onChange={(e) => setLeaveReturn(e.target.value)}
            />
          </Field>
          <Field label="Observações administrativas" className="sm:col-span-2">
            <Textarea value={leaveNotes} onChange={(e) => setLeaveNotes(e.target.value)} />
          </Field>
        </form>
      </Modal>

      {/* Notice Modal */}
      <Modal
        open={noticeOpen}
        onClose={() => setNoticeOpen(false)}
        title={editingNotice ? 'Editar aviso prévio' : 'Cadastrar aviso prévio'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setNoticeOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="notice-form" loading={savingNotice}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="notice-form" onSubmit={handleSaveNotice} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Colaborador *" className="sm:col-span-2">
            <Select value={noticeEmp} onChange={(e) => setNoticeEmp(e.target.value)} required>
              {state.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tipo de aviso" className="sm:col-span-2">
            <Select value={noticeType} onChange={(e) => setNoticeType(e.target.value)}>
              <option value="Aviso prévio trabalhado">Aviso prévio trabalhado</option>
              <option value="Aviso prévio indenizado">Aviso prévio indenizado</option>
              <option value="Aviso prévio cumprido em casa">Aviso prévio cumprido em casa</option>
            </Select>
          </Field>
          <Field label="Data de início *">
            <Input
              type="date"
              value={noticeStart}
              onChange={(e) => setNoticeStart(e.target.value)}
              required
            />
          </Field>
          <Field label="Data de término *">
            <Input
              type="date"
              value={noticeEnd}
              onChange={(e) => setNoticeEnd(e.target.value)}
              required
            />
          </Field>
          <Field label="Observações" className="sm:col-span-2">
            <Textarea value={noticeNotes} onChange={(e) => setNoticeNotes(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}

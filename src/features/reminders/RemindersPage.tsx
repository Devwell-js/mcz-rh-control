import React, { useMemo, useState } from 'react';
import { Bell, CheckCircle2, Circle, History, Pencil, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api, ApiError } from '../../lib/api';
import { addDays, formatDateBR, getEmployeeName, todayISO } from '../../lib/formatters';
import type { ReminderRecord } from '../../types/rh';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field, Input, Select, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

interface ReminderFeedItem {
  id?: string;
  date: string;
  text: string;
  manual: boolean;
  done?: boolean;
  record?: ReminderRecord;
}

export function RemindersPage() {
  const { state, refreshState, setSaveStatus } = useApp();
  const toast = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ReminderRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [done, setDone] = useState('Pendente');
  const [notes, setNotes] = useState('');

  const t = todayISO();

  const allReminders = useMemo<ReminderFeedItem[]>(() => {
    const limit = addDays(t, 60);
    const auto: ReminderFeedItem[] = [];

    state.leaves.forEach((l) => {
      auto.push({ date: l.start, text: `Início de ${l.type}: ${getEmployeeName(state, l.employeeId)}`, manual: false });
      auto.push({ date: l.end, text: `Término de ${l.type}: ${getEmployeeName(state, l.employeeId)}`, manual: false });
      if (l.returnDate) {
        auto.push({ date: l.returnDate, text: `Retorno previsto: ${getEmployeeName(state, l.employeeId)}`, manual: false });
      }
    });

    state.overtime
      .filter((x) => x.status === 'pendente')
      .forEach((x) => {
        auto.push({ date: x.date, text: `Hora extra pendente: ${getEmployeeName(state, x.employeeId)}`, manual: false });
      });

    state.compensations
      .filter((x) => x.status === 'pendente' || x.status === 'programada')
      .forEach((x) => {
        auto.push({ date: x.leaveDate || x.workDate, text: `Compensação pendente: ${getEmployeeName(state, x.employeeId)}`, manual: false });
      });

    state.employees.forEach((e) => {
      if (e.periodicDate) {
        const expiry = addDays(e.periodicDate, 365);
        if (expiry <= limit) {
          auto.push({
            date: expiry,
            text: expiry < t ? `Periódico vencido: ${e.name}` : `Periódico vence em breve: ${e.name}`,
            manual: false
          });
        }
      }
      if (e.cnhExpiry && e.cnhExpiry <= limit) {
        auto.push({
          date: e.cnhExpiry,
          text: e.cnhExpiry < t ? `CNH vencida: ${e.name}` : `CNH vence em breve: ${e.name}`,
          manual: false
        });
      }
    });

    state.courses.forEach((x) => {
      if (x.expiry && x.expiry <= limit) {
        auto.push({
          date: x.expiry,
          text:
            x.expiry < t
              ? `Curso vencido: ${x.name} — ${getEmployeeName(state, x.employeeId)}`
              : `Curso vence em breve: ${x.name} — ${getEmployeeName(state, x.employeeId)}`,
          manual: false
        });
      }
    });

    state.credentials.forEach((x) => {
      if (x.type === 'Temporária' && x.expiry && x.expiry <= limit) {
        auto.push({
          date: x.expiry,
          text:
            x.expiry < t
              ? `Credencial vencida: ${getEmployeeName(state, x.employeeId)}`
              : `Credencial vence em breve: ${getEmployeeName(state, x.employeeId)}`,
          manual: false
        });
      }
    });

    const manualItems: ReminderFeedItem[] = state.reminders.map((r) => ({
      id: r.id,
      date: r.date,
      text: r.title || r.text || 'Lembrete',
      manual: true,
      done: r.done,
      record: r
    }));

    return [...auto, ...manualItems].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }, [state, t]);

  const recentEntries = useMemo(() => {
    return [
      ...state.employees.map((x) => ({
        date: x.updatedAt || x.createdAt || x.admission || '',
        text: `Colaborador: ${x.name}`
      })),
      ...state.leaves.map((x) => ({
        date: x.updatedAt || x.createdAt || x.start,
        text: `${x.type}: ${getEmployeeName(state, x.employeeId)}`
      })),
      ...state.notices.map((x) => ({
        date: x.updatedAt || x.createdAt || x.start,
        text: `${x.type}: ${getEmployeeName(state, x.employeeId)}`
      })),
      ...state.compensations.map((x) => ({
        date: x.updatedAt || x.createdAt || x.workDate,
        text: `Compensação: ${getEmployeeName(state, x.employeeId)}`
      })),
      ...state.overtime.map((x) => ({
        date: x.updatedAt || x.createdAt || x.date,
        text: `Hora extra: ${getEmployeeName(state, x.employeeId)}`
      })),
      ...state.reminders.map((x) => ({
        date: x.updatedAt || x.createdAt || x.date,
        text: `Lembrete: ${x.title || x.text}`
      }))
    ]
      .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
      .slice(0, 30);
  }, [state]);

  const openModal = (r: ReminderRecord | null) => {
    setEditing(r);
    setTitle(r?.title || '');
    setDate(r?.date || todayISO());
    setDone(r?.done ? 'Concluído' : 'Pendente');
    setNotes(r?.notes || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Informe o título do lembrete.');
      return;
    }
    setSaving(true);
    setSaveStatus('saving');
    try {
      const payload = { title: title.trim(), date, done: done === 'Concluído', notes };
      if (editing) {
        await api.updateReminder(editing.id, payload);
        toast.success('Lembrete atualizado.');
      } else {
        await api.createReminder(payload);
        toast.success('Lembrete criado.');
      }
      await refreshState();
      setSaveStatus('saved');
      setModalOpen(false);
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar lembrete.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDone = async (r: ReminderRecord) => {
    setSaveStatus('saving');
    try {
      await api.updateReminder(r.id, {
        title: r.title,
        date: r.date,
        done: !r.done,
        notes: r.notes
      });
      await refreshState();
      setSaveStatus('saved');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao atualizar lembrete.');
    }
  };

  const handleDelete = async (r: ReminderRecord) => {
    const ok = await toast.confirm({
      title: 'Excluir lembrete',
      description: `Deseja excluir o lembrete "${r.title}"?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    setSaveStatus('saving');
    try {
      await api.deleteReminder(r.id);
      await refreshState();
      setSaveStatus('saved');
      toast.success('Lembrete excluído.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir lembrete.');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Lembretes e Alertas"
        description="Agenda manual do RH combinada com alertas automáticos de vencimentos e pendências."
        actions={
          <Button size="sm" onClick={() => openModal(null)}>
            <Plus className="h-3.5 w-3.5" />
            Novo lembrete
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel
          title="Últimos lançamentos no sistema"
          subtitle="Histórico recente de alterações por módulo"
          bodyClassName="p-4"
        >
          {recentEntries.length === 0 ? (
            <EmptyState
              icon={History}
              title="Nenhum lançamento recente"
              description="As movimentações cadastradas aparecerão aqui automaticamente."
            />
          ) : (
            <div className="max-h-96 overflow-y-auto space-y-2 pr-1">
              {recentEntries.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-medium text-[var(--text-primary)] truncate">
                    {item.text}
                  </span>
                  <span className="font-mono-num text-[11px] text-[var(--text-muted)] shrink-0">
                    {item.date ? new Date(item.date).toLocaleString('pt-BR') : '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Lembretes e vencimentos"
          subtitle="Clique no ícone à esquerda de lembretes manuais para marcar como concluído"
          bodyClassName="p-4"
        >
          {allReminders.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="Nenhum lembrete pendente"
              description="Crie um novo lembrete manual ou aguarde alertas automáticos."
            />
          ) : (
            <div className="max-h-96 overflow-y-auto space-y-2 pr-1">
              {allReminders.map((item, idx) => {
                const urgent = !item.done && Boolean(item.date && item.date <= t);
                return (
                  <div
                    key={item.id || `auto-${idx}`}
                    className={`flex items-center justify-between gap-2.5 rounded-xl border-l-4 border border-[var(--border-subtle)] px-3 py-2.5 text-xs ${
                      item.done
                        ? 'border-l-slate-400 bg-[var(--bg-subtle)]/40 text-[var(--text-muted)] opacity-75'
                        : urgent
                          ? 'border-l-rose-600 bg-rose-50/70 dark:bg-rose-950/35'
                          : 'border-l-[#0b3b6e] bg-blue-50/40 dark:border-l-blue-500 dark:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.manual && item.record ? (
                        <button
                          type="button"
                          onClick={() => void handleToggleDone(item.record!)}
                          aria-label={item.done ? 'Marcar como pendente' : 'Marcar como concluído'}
                          className="shrink-0 text-[var(--text-muted)] hover:text-[#0b3b6e] cursor-pointer"
                        >
                          {item.done ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <Circle className="h-4 w-4" />
                          )}
                        </button>
                      ) : (
                        <Bell className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      )}
                      <div className="min-w-0">
                        <p
                          className={`font-medium truncate ${
                            item.done ? 'line-through' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {item.text}
                        </p>
                        <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                          {formatDateBR(item.date) || 'Sem data'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {!item.manual && (
                        <Badge tone={urgent ? 'danger' : 'info'}>Automático</Badge>
                      )}
                      {item.manual && item.record && (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openModal(item.record!)}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => void handleDelete(item.record!)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar lembrete' : 'Novo lembrete'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="reminder-form" loading={saving}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="reminder-form" onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Título *" className="sm:col-span-2">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
          </Field>
          <Field label="Data">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Situação">
            <Select value={done} onChange={(e) => setDone(e.target.value)}>
              <option value="Pendente">Pendente</option>
              <option value="Concluído">Concluído</option>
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

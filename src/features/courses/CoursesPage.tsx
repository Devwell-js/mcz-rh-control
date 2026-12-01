import React, { useMemo, useState } from 'react';
import { Award, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api, ApiError } from '../../lib/api';
import {
  exportCSV,
  formatDateBR,
  getEmployeeName,
  getValidityStatus,
  todayISO
} from '../../lib/formatters';
import type { Course } from '../../types/rh';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field, Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

export function CoursesPage() {
  const { state, isOperational, motoristasSector, refreshState, setSaveStatus } = useApp();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [validityFilter, setValidityFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Course | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [start, setStart] = useState('');
  const [expiry, setExpiry] = useState('');

  const availableEmployees = useMemo(
    () =>
      isOperational
        ? state.employees.filter((e) => e.sectorId === motoristasSector?.id && e.status === 'ativo')
        : state.employees,
    [state.employees, isOperational, motoristasSector]
  );

  const baseCourses = useMemo(() => {
    if (!isOperational) return state.courses;
    return state.courses.filter(
      (c) => state.employees.find((e) => e.id === c.employeeId)?.sectorId === motoristasSector?.id
    );
  }, [state.courses, state.employees, isOperational, motoristasSector]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseCourses.filter((c) => {
      const validity = getValidityStatus(c.expiry);
      if (validityFilter && validity !== validityFilter) return false;
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !getEmployeeName(state, c.employeeId).toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [baseCourses, search, validityFilter, state]);

  const openModal = (course: Course | null) => {
    setEditing(course);
    setName(course?.name || '');
    setEmployeeId(course?.employeeId || availableEmployees[0]?.id || '');
    setStart(course?.start || todayISO());
    setExpiry(course?.expiry || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !employeeId || !start || !expiry) {
      toast.error('Preencha o curso, colaborador, início e validade.');
      return;
    }
    setSaving(true);
    setSaveStatus('saving');
    try {
      const payload = { name: name.trim(), employeeId, start, expiry };
      if (editing) {
        await api.updateCourse(editing.id, payload);
        toast.success('Curso atualizado.');
      } else {
        await api.createCourse(payload);
        toast.success('Curso adicionado.');
      }
      await refreshState();
      setSaveStatus('saved');
      setModalOpen(false);
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar curso.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (course: Course) => {
    const ok = await toast.confirm({
      title: 'Excluir curso',
      description: `Deseja excluir o curso "${course.name}" de ${getEmployeeName(state, course.employeeId)}?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    setSaveStatus('saving');
    try {
      await api.deleteCourse(course.id);
      await refreshState();
      setSaveStatus('saved');
      toast.success('Curso excluído.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir curso.');
    }
  };

  const handleExportCsv = () => {
    exportCSV(
      `cursos-${todayISO()}.csv`,
      ['Curso', 'Colaborador', 'Início', 'Validade'],
      filtered.map((x) => [
        x.name,
        getEmployeeName(state, x.employeeId),
        formatDateBR(x.start),
        formatDateBR(x.expiry)
      ])
    );
  };

  const statusBadge = (expiryDate: string) => {
    const st = getValidityStatus(expiryDate);
    if (st === 'expired') return <Badge tone="danger">Vencido</Badge>;
    if (st === 'expiring') return <Badge tone="warning">Vence em 60d</Badge>;
    return <Badge tone="success">Válido</Badge>;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Cursos dos Colaboradores"
        description="Controle de certificações, treinamentos obrigatórios e vencimentos."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </Button>
            <Button size="sm" onClick={() => openModal(null)}>
              <Plus className="h-3.5 w-3.5" />
              Adicionar curso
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
            placeholder="Pesquisar curso ou colaborador..."
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-9 pr-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0b3b6e] focus:outline-none"
          />
        </div>
        <select
          value={validityFilter}
          onChange={(e) => setValidityFilter(e.target.value)}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
        >
          <option value="">Todas validades</option>
          <option value="valid">Válidos</option>
          <option value="expiring">Vencendo em 60 dias</option>
          <option value="expired">Vencidos</option>
        </select>
      </div>

      <Panel>
        {filtered.length === 0 ? (
          <EmptyState
            icon={Award}
            title="Nenhum curso cadastrado"
            description="Registre treinamentos e certificações para acompanhar datas de reciclagem."
            action={
              <Button size="sm" onClick={() => openModal(null)}>
                <Plus className="h-3.5 w-3.5" />
                Adicionar curso
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-4 py-3">Curso</th>
                  <th className="px-4 py-3">Colaborador</th>
                  <th className="px-4 py-3">Início</th>
                  <th className="px-4 py-3">Validade</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[var(--bg-subtle)]/50">
                    <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">{c.name}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">
                      {getEmployeeName(state, c.employeeId)}
                    </td>
                    <td className="px-4 py-3 font-mono-num">{formatDateBR(c.start) || '—'}</td>
                    <td className="px-4 py-3 font-mono-num">{formatDateBR(c.expiry) || '—'}</td>
                    <td className="px-4 py-3">{statusBadge(c.expiry)}</td>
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
        title={editing ? 'Editar curso' : 'Novo curso'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="course-form" loading={saving}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="course-form" onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Nome do curso *" className="sm:col-span-2">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Direção Defensiva, Boas Práticas"
              required
            />
          </Field>
          <Field label="Colaborador *" className="sm:col-span-2">
            <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
              {availableEmployees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Data de início *">
            <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
          </Field>
          <Field label="Validade *">
            <Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} required />
          </Field>
        </form>
      </Modal>
    </div>
  );
}

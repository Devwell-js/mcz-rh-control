import { useEffect, useMemo, useState } from 'react';
import { Download, FileText, Moon, Pencil, Plus, Search, Trash2, UserPlus, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api, ApiError } from '../../lib/api';
import {
  exportCSV,
  formatDateBR,
  getSectorName,
  hasNightShift,
  todayISO
} from '../../lib/formatters';
import type { Employee } from '../../types/rh';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmployeeFormModal } from './EmployeeFormModal';
import { EmployeeRecordModal } from './EmployeeRecordModal';

export function EmployeesPage({
  externalRecordId,
  onClearExternalRecord
}: {
  externalRecordId?: string | null;
  onClearExternalRecord?: () => void;
}) {
  const { state, isOperational, motoristasSector, refreshState, setSaveStatus } = useApp();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [recordEmployee, setRecordEmployee] = useState<Employee | null>(null);

  useEffect(() => {
    if (!externalRecordId) return;
    const found = state.employees.find((e) => e.id === externalRecordId);
    if (found) setRecordEmployee(found);
    onClearExternalRecord?.();
  }, [externalRecordId, state.employees, onClearExternalRecord]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.employees.filter((e) => {
      if (isOperational && e.sectorId !== motoristasSector?.id) return false;
      if (sectorFilter && e.sectorId !== sectorFilter) return false;
      if (statusFilter && e.status !== statusFilter) return false;
      if (
        q &&
        !e.name.toLowerCase().includes(q) &&
        !(e.cpf || '').toLowerCase().includes(q) &&
        !(e.role || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [state.employees, isOperational, motoristasSector, sectorFilter, statusFilter, search]);

  const stats = useMemo(() => {
    const base = isOperational
      ? state.employees.filter((e) => e.sectorId === motoristasSector?.id)
      : state.employees;
    return {
      total: base.length,
      active: base.filter((e) => e.status === 'ativo').length,
      inactive: base.filter((e) => e.status !== 'ativo').length,
      night: base.filter((e) => hasNightShift(e.entry, e.exit)).length
    };
  }, [state.employees, isOperational, motoristasSector]);

  const handleDelete = async (employee: Employee) => {
    const ok = await toast.confirm({
      title: 'Excluir colaborador',
      description: `Deseja excluir permanentemente o cadastro de ${employee.name}?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;

    setSaveStatus('saving');
    try {
      await api.deleteEmployee(employee.id);
      await refreshState();
      setSaveStatus('saved');
      toast.success('Colaborador excluído com sucesso.');
    } catch (err) {
      setSaveStatus('error');
      if (err instanceof ApiError && err.status === 409 && err.data?.hasHistory) {
        const inactivate = await toast.confirm({
          title: 'Colaborador possui histórico',
          description: `${err.message} Deseja INATIVAR o cadastro de ${employee.name} agora?`,
          confirmLabel: 'Inativar cadastro',
          variant: 'primary'
        });
        if (inactivate) {
          setSaveStatus('saving');
          try {
            await api.updateEmployee(employee.id, { ...employee, status: 'inativo' });
            await refreshState();
            setSaveStatus('saved');
            toast.success(`${employee.name} foi marcado como inativo.`);
          } catch (e2) {
            setSaveStatus('error');
            toast.error(e2 instanceof ApiError ? e2.message : 'Erro ao inativar cadastro.');
          }
        }
      } else {
        toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir colaborador.');
      }
    }
  };

  const handleExportCsv = () => {
    exportCSV(
      `colaboradores-${todayISO()}.csv`,
      ['Nome', 'CPF', 'Função', 'Setor', 'Telefone', 'E-mail', 'Entrada', 'Saída', 'Admissão', 'Situação'],
      filtered.map((e) => [
        e.name,
        e.cpf,
        e.role,
        getSectorName(state.sectors, e.sectorId),
        e.phone,
        e.email,
        e.entry,
        e.exit,
        formatDateBR(e.admission),
        e.status
      ])
    );
  };

  const openNew = () => {
    if (isOperational && !motoristasSector) {
      toast.error('O setor Motoristas não está cadastrado. Solicite ao administrador.');
      return;
    }
    setEditingEmployee(null);
    setFormOpen(true);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={isOperational ? 'Cadastro de Motoristas' : 'Colaboradores'}
        description={
          isOperational
            ? 'Cadastro e consulta de fichas cadastrais do setor Motoristas.'
            : 'Gestão completa do quadro de pessoal, jornadas, documentos e fichas cadastrais.'
        }
        actions={
          <>
            {!isOperational && (
              <Button variant="secondary" size="sm" onClick={handleExportCsv}>
                <Download className="h-3.5 w-3.5" />
                Exportar CSV
              </Button>
            )}
            <Button size="sm" onClick={openNew}>
              <UserPlus className="h-3.5 w-3.5" />
              {isOperational ? 'Cadastrar motorista' : 'Cadastrar colaborador'}
            </Button>
          </>
        }
      />

      {/* Quick Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total cadastrado', value: stats.total, tone: 'text-[var(--text-primary)]' },
          { label: 'Ativos', value: stats.active, tone: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Inativos', value: stats.inactive, tone: 'text-rose-600 dark:text-rose-400' },
          { label: 'Turno noturno', value: stats.night, tone: 'text-indigo-600 dark:text-indigo-400' }
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--shadow-xs)]"
          >
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">{s.label}</span>
            <strong className={`font-mono-num block text-xl font-bold mt-1 ${s.tone}`}>
              {s.value}
            </strong>
          </div>
        ))}
      </div>

      {/* Filters */}
      {!isOperational && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-xs)]">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar por nome, CPF ou função..."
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
            <option value="ativo">Ativo</option>
            <option value="inativo">Inativo</option>
          </select>
        </div>
      )}

      <Panel>
        {filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Nenhum colaborador encontrado"
            description="Ajuste os filtros de busca ou cadastre um novo colaborador para começar."
            action={
              <Button size="sm" onClick={openNew}>
                <Plus className="h-3.5 w-3.5" />
                Cadastrar
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-4 py-3">Colaborador</th>
                  <th className="px-4 py-3">Função</th>
                  <th className="px-4 py-3">Setor</th>
                  <th className="px-4 py-3">Telefone</th>
                  <th className="px-4 py-3">Jornada</th>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((emp) => {
                  const night = hasNightShift(emp.entry, emp.exit);
                  return (
                    <tr key={emp.id} className="hover:bg-[var(--bg-subtle)]/50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[var(--text-primary)]">{emp.name}</div>
                        {emp.cpf && (
                          <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                            {emp.cpf}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        {emp.role || '—'}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        {getSectorName(state.sectors, emp.sectorId)}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-[var(--text-secondary)]">
                        {emp.phone || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-num text-[var(--text-primary)]">
                            {emp.entry || '--:--'} às {emp.exit || '--:--'}
                          </span>
                          {night && (
                            <Badge tone="purple">
                              <Moon className="h-3 w-3" />
                              Noturno
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={emp.status === 'ativo' ? 'success' : 'danger'}>
                          {emp.status === 'ativo' ? 'Ativo' : 'Inativo'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setRecordEmployee(emp)}
                            title="Abrir ficha cadastral"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Ficha</span>
                          </Button>
                          {!isOperational && (
                            <>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setEditingEmployee(emp);
                                  setFormOpen(true);
                                }}
                                title="Editar cadastro"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => void handleDelete(emp)}
                                title="Excluir cadastro"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <EmployeeFormModal
        open={formOpen}
        employee={editingEmployee}
        onClose={() => setFormOpen(false)}
      />

      <EmployeeRecordModal
        employee={recordEmployee}
        onClose={() => setRecordEmployee(null)}
      />
    </div>
  );
}

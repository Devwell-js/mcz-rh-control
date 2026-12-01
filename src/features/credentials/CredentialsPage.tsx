import React, { useMemo, useState } from 'react';
import { CreditCard, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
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
import type { Credential } from '../../types/rh';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field, Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

export function CredentialsPage() {
  const { state, isOperational, motoristasSector, refreshState, setSaveStatus } = useApp();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Credential | null>(null);
  const [saving, setSaving] = useState(false);

  const [employeeId, setEmployeeId] = useState('');
  const [date, setDate] = useState('');
  const [type, setType] = useState('Temporária');
  const [expiry, setExpiry] = useState('');

  const availableEmployees = useMemo(
    () =>
      isOperational
        ? state.employees.filter((e) => e.sectorId === motoristasSector?.id && e.status === 'ativo')
        : state.employees,
    [state.employees, isOperational, motoristasSector]
  );

  const baseRows = useMemo(() => {
    if (!isOperational) return state.credentials;
    return state.credentials.filter(
      (q) => state.employees.find((e) => e.id === q.employeeId)?.sectorId === motoristasSector?.id
    );
  }, [state.credentials, state.employees, isOperational, motoristasSector]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseRows.filter((item) => {
      if (typeFilter && item.type !== typeFilter) return false;
      if (q && !getEmployeeName(state, item.employeeId).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [baseRows, typeFilter, search, state]);

  const openModal = (cred: Credential | null) => {
    setEditing(cred);
    setEmployeeId(cred?.employeeId || availableEmployees[0]?.id || '');
    setDate(cred?.date || todayISO());
    setType(cred?.type || 'Temporária');
    setExpiry(cred?.expiry || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId || !date) {
      toast.error('Selecione o colaborador e informe a data.');
      return;
    }
    if (type === 'Temporária' && !expiry) {
      toast.error('Informe o vencimento da credencial temporária.');
      return;
    }
    setSaving(true);
    setSaveStatus('saving');
    try {
      const payload = {
        employeeId,
        date,
        type,
        expiry: type === 'Permanente' ? '' : expiry
      };
      if (editing) {
        await api.updateCredential(editing.id, payload);
        toast.success('Credencial atualizada.');
      } else {
        await api.createCredential(payload);
        toast.success('Credencial registrada.');
      }
      await refreshState();
      setSaveStatus('saved');
      setModalOpen(false);
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar credencial.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cred: Credential) => {
    const ok = await toast.confirm({
      title: 'Excluir credencial',
      description: `Deseja excluir a credencial de ${getEmployeeName(state, cred.employeeId)}?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    setSaveStatus('saving');
    try {
      await api.deleteCredential(cred.id);
      await refreshState();
      setSaveStatus('saved');
      toast.success('Credencial excluída.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir credencial.');
    }
  };

  const handleExportCsv = () => {
    exportCSV(
      `credenciais-${todayISO()}.csv`,
      ['Colaborador', 'Data', 'Tipo', 'Vencimento'],
      filtered.map((x) => [
        getEmployeeName(state, x.employeeId),
        formatDateBR(x.date),
        x.type,
        formatDateBR(x.expiry)
      ])
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Credenciais"
        description="Gerenciamento de credenciais aeroportuárias e acessos temporários ou permanentes."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </Button>
            <Button size="sm" onClick={() => openModal(null)}>
              <Plus className="h-3.5 w-3.5" />
              Adicionar credencial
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
          <option value="Temporária">Temporária</option>
          <option value="Permanente">Permanente</option>
        </select>
      </div>

      <Panel>
        {filtered.length === 0 ? (
          <EmptyState
            icon={CreditCard}
            title="Nenhuma credencial cadastrada"
            description="Cadastre as credenciais dos colaboradores para monitorar prazos de renovação."
            action={
              <Button size="sm" onClick={() => openModal(null)}>
                <Plus className="h-3.5 w-3.5" />
                Adicionar credencial
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-4 py-3">Colaborador</th>
                  <th className="px-4 py-3">Emissão</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Vencimento</th>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((q) => {
                  const st = q.type === 'Temporária' ? getValidityStatus(q.expiry) : 'valid';
                  return (
                    <tr key={q.id} className="hover:bg-[var(--bg-subtle)]/50">
                      <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                        {getEmployeeName(state, q.employeeId)}
                      </td>
                      <td className="px-4 py-3 font-mono-num">{formatDateBR(q.date) || '—'}</td>
                      <td className="px-4 py-3">
                        <Badge tone={q.type === 'Permanente' ? 'info' : 'gold'}>{q.type}</Badge>
                      </td>
                      <td className="px-4 py-3 font-mono-num">{formatDateBR(q.expiry) || '—'}</td>
                      <td className="px-4 py-3">
                        {q.type === 'Permanente' ? (
                          <Badge tone="success">Sem validade</Badge>
                        ) : st === 'expired' ? (
                          <Badge tone="danger">Vencida</Badge>
                        ) : st === 'expiring' ? (
                          <Badge tone="warning">Vence em 60d</Badge>
                        ) : (
                          <Badge tone="success">Regular</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => openModal(q)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => void handleDelete(q)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar credencial' : 'Nova credencial'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="credential-form" loading={saving}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="credential-form" onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Colaborador *" className="sm:col-span-2">
            <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
              {availableEmployees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Data de emissão *">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label="Tipo">
            <Select
              value={type}
              onChange={(e) => {
                const next = e.target.value;
                setType(next);
                if (next === 'Permanente') setExpiry('');
              }}
            >
              <option value="Temporária">Temporária</option>
              <option value="Permanente">Permanente</option>
            </Select>
          </Field>
          {type !== 'Permanente' && (
            <Field label="Vencimento *" className="sm:col-span-2">
              <Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} required />
            </Field>
          )}
        </form>
      </Modal>
    </div>
  );
}

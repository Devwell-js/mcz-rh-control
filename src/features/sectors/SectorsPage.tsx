import React, { useMemo, useState } from 'react';
import { Building2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api, ApiError } from '../../lib/api';
import type { Sector } from '../../types/rh';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field, Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

export function SectorsPage() {
  const { state, refreshState, setSaveStatus } = useApp();
  const toast = useToast();

  const [showDeleted, setShowDeleted] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Sector | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [active, setActive] = useState('Ativo');
  const [order, setOrder] = useState('1');

  const sectors = useMemo(
    () =>
      [...state.sectors]
        .filter((s) => showDeleted || !s.deleted)
        .sort((a, b) => a.order - b.order),
    [state.sectors, showDeleted]
  );

  const openModal = (s: Sector | null) => {
    setEditing(s);
    setName(s?.name || '');
    setActive(s ? (s.active ? 'Ativo' : 'Inativo') : 'Ativo');
    setOrder(String(s ? s.order : state.sectors.length + 1));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Informe o nome do setor.');
      return;
    }
    setSaving(true);
    setSaveStatus('saving');
    try {
      const payload = {
        name: name.trim(),
        active: active === 'Ativo',
        order: Number(order) || (editing?.order ?? state.sectors.length + 1)
      };
      if (editing) {
        await api.updateSector(editing.id, payload);
        toast.success('Setor atualizado.');
      } else {
        await api.createSector(payload);
        toast.success('Setor criado.');
      }
      await refreshState();
      setSaveStatus('saved');
      setModalOpen(false);
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar setor.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (s: Sector) => {
    const ok = await toast.confirm({
      title: 'Excluir setor',
      description: `Excluir o setor "${s.name}"? Ele será removido da listagem mantendo o histórico de escalas e lançamentos.`,
      confirmLabel: 'Excluir setor',
      variant: 'danger'
    });
    if (!ok) return;
    setSaveStatus('saving');
    try {
      await api.deleteSector(s.id);
      await refreshState();
      setSaveStatus('saved');
      toast.success('Setor removido da listagem ativa.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir setor.');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Setores da Empresa"
        description="Organização das áreas operacionais e administrativas exibidas nas escalas e relatórios."
        actions={
          <>
            <label className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={showDeleted}
                onChange={(e) => setShowDeleted(e.target.checked)}
                className="accent-[#0b3b6e]"
              />
              Mostrar excluídos
            </label>
            <Button size="sm" onClick={() => openModal(null)}>
              <Plus className="h-3.5 w-3.5" />
              Adicionar setor
            </Button>
          </>
        }
      />

      <Panel>
        {sectors.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Nenhum setor ativo"
            description="Cadastre setores para organizar colaboradores e gerar escalas mensais."
            action={
              <Button size="sm" onClick={() => openModal(null)}>
                <Plus className="h-3.5 w-3.5" />
                Adicionar setor
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-4 py-3 w-20">Ordem</th>
                  <th className="px-4 py-3">Nome do setor</th>
                  <th className="px-4 py-3">Colaboradores ativos</th>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {sectors.map((s) => {
                  const empCount = state.employees.filter(
                    (e) => e.sectorId === s.id && e.status === 'ativo'
                  ).length;
                  return (
                    <tr key={s.id} className="hover:bg-[var(--bg-subtle)]/50">
                      <td className="px-4 py-3 font-mono-num">{s.order}</td>
                      <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">{s.name}</td>
                      <td className="px-4 py-3 font-mono-num text-[var(--text-secondary)]">
                        {empCount}
                      </td>
                      <td className="px-4 py-3">
                        {s.deleted ? (
                          <Badge tone="danger">Excluído</Badge>
                        ) : s.active ? (
                          <Badge tone="success">Ativo</Badge>
                        ) : (
                          <Badge tone="neutral">Inativo</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => openModal(s)}>
                            <Pencil className="h-3.5 w-3.5" />
                            Editar
                          </Button>
                          {!s.deleted && (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => void handleDelete(s)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar setor' : 'Novo setor'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="sector-form" loading={saving}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="sector-form" onSubmit={handleSave} className="space-y-4">
          <Field label="Nome do setor *">
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Situação">
              <Select value={active} onChange={(e) => setActive(e.target.value)}>
                <option value="Ativo">Ativo</option>
                <option value="Inativo">Inativo</option>
              </Select>
            </Field>
            <Field label="Ordem">
              <Input
                type="number"
                min="1"
                value={order}
                onChange={(e) => setOrder(e.target.value)}
              />
            </Field>
          </div>
        </form>
      </Modal>
    </div>
  );
}

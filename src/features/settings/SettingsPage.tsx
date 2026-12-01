import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Database,
  Download,
  KeyRound,
  Pencil,
  Plus,
  Search,
  Shield,
  Trash2,
  Upload
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api, ApiError } from '../../lib/api';
import { todayISO } from '../../lib/formatters';
import type { AuditLog, UserAccount, UserRole } from '../../types/rh';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { Field, Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

export function SettingsPage() {
  const { user, state, refreshState, setSaveStatus } = useApp();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Own credentials
  const [ownUser, setOwnUser] = useState(user?.username || state.settings.username || '');
  const [ownPass, setOwnPass] = useState('');
  const [savingCreds, setSavingCreds] = useState(false);

  // Users CRUD
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [uName, setUName] = useState('');
  const [uPass, setUPass] = useState('');
  const [uRole, setURole] = useState<UserRole>('operational');
  const [savingUser, setSavingUser] = useState(false);

  // Audit Log
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditEntity, setAuditEntity] = useState('');

  const loadUsers = useCallback(async () => {
    try {
      const list = await api.listUsers();
      setUsers(list);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erro ao carregar usuários.');
    }
  }, [toast]);

  const loadAudit = useCallback(async (q = '', entity = '') => {
    try {
      const logs = await api.listAudit(q, entity);
      setAuditLogs(logs);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erro ao carregar auditoria.');
    }
  }, [toast]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadAudit(auditSearch, auditEntity);
    }, 200);
    return () => clearTimeout(t);
  }, [auditSearch, auditEntity, loadAudit]);

  const handleUpdateOwnCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ownUser.trim();
    if (!trimmed) {
      toast.error('Informe o nome de usuário.');
      return;
    }
    if (ownPass && ownPass.length < 6) {
      toast.error('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    setSavingCreds(true);
    setSaveStatus('saving');
    try {
      await api.updateOwnCredentials(trimmed, ownPass);
      setOwnPass('');
      await refreshState();
      await loadUsers();
      await loadAudit(auditSearch, auditEntity);
      setSaveStatus('saved');
      toast.success('Credenciais atualizadas com sucesso.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao atualizar credenciais.');
    } finally {
      setSavingCreds(false);
    }
  };

  const openUserModal = (u: UserAccount | null) => {
    setEditingUser(u);
    setUName(u?.username || '');
    setUPass('');
    setURole(u?.role || 'operational');
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uName.trim()) {
      toast.error('Informe o usuário.');
      return;
    }
    if (!editingUser && uPass.length < 6) {
      toast.error('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (editingUser && uPass && uPass.length < 6) {
      toast.error('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    setSavingUser(true);
    try {
      if (editingUser) {
        await api.updateUser(editingUser.id, {
          username: uName.trim(),
          password: uPass,
          role: uRole
        });
        toast.success('Usuário atualizado.');
      } else {
        await api.createUser({
          username: uName.trim(),
          password: uPass,
          role: uRole
        });
        toast.success('Usuário criado.');
      }
      setUserModalOpen(false);
      await loadUsers();
      await loadAudit(auditSearch, auditEntity);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar usuário.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (u: UserAccount) => {
    const ok = await toast.confirm({
      title: 'Excluir usuário',
      description: `Remover o acesso de "${u.username}" do sistema?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      await api.deleteUser(u.id);
      toast.success('Usuário excluído.');
      await loadUsers();
      await loadAudit(auditSearch, auditEntity);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir usuário.');
    }
  };

  const handleExportBackup = async () => {
    setSaveStatus('saving');
    try {
      const data = await api.exportBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `MCZ-RH-Backup-${todayISO()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      await refreshState();
      setSaveStatus('saved');
      toast.success('Backup JSON exportado com sucesso.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof ApiError ? err.message : 'Erro ao exportar backup.');
    }
  };

  const handleImportFile = async (file?: File) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { sectors?: unknown };
      if (!parsed || !Array.isArray(parsed.sectors)) {
        throw new Error('Formato de arquivo de backup inválido.');
      }
      const ok = await toast.confirm({
        title: 'Restaurar backup JSON',
        description:
          'A importação substituirá os dados atuais de escalas, colaboradores e lançamentos pelos dados do arquivo selecionado. Deseja continuar?',
        confirmLabel: 'Sim, restaurar backup',
        variant: 'danger'
      });
      if (!ok) return;

      setSaveStatus('saving');
      await api.importBackup(parsed);
      await refreshState();
      await loadAudit(auditSearch, auditEntity);
      setSaveStatus('saved');
      toast.success('Backup restaurado com sucesso.');
    } catch (err) {
      setSaveStatus('error');
      toast.error(err instanceof Error ? err.message : 'Arquivo de backup inválido.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const isTurso = state.settings.storageMode === 'turso';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configurações do Sistema"
        description="Gerenciamento de acessos, backups JSON, integridade do banco de dados e log de auditoria."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#0b3b6e] dark:text-blue-400" />
              Meu acesso (Administrador)
            </span>
          }
          bodyClassName="p-4"
        >
          <form onSubmit={handleUpdateOwnCreds} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Usuário">
                <Input
                  value={ownUser}
                  onChange={(e) => setOwnUser(e.target.value)}
                  required
                />
              </Field>
              <Field label="Nova senha (opcional)" hint="Mínimo 6 caracteres para alterar">
                <Input
                  type="password"
                  value={ownPass}
                  onChange={(e) => setOwnPass(e.target.value)}
                  placeholder="Deixe vazio para manter"
                />
              </Field>
            </div>
            <Button type="submit" size="sm" loading={savingCreds}>
              Alterar minhas credenciais
            </Button>
          </form>
        </Panel>

        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <Database className="h-4 w-4 text-[#c49a3d]" />
              Backup e Armazenamento ({isTurso ? 'Turso Nuvem' : 'SQLite Local'})
            </span>
          }
          bodyClassName="p-4 space-y-3"
        >
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {isTurso
              ? 'Os dados são armazenados na nuvem via Turso / libSQL com acesso compartilhado.'
              : 'Os dados são gravados localmente em SQLite (data/mcz-rh.db) com backup automático diário em data/backups/ (retenção de 30 dias).'}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Último backup manual:{' '}
            <strong className="text-[var(--text-primary)]">
              {state.settings.lastBackup || 'Nenhum backup registrado'}
            </strong>
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" onClick={() => void handleExportBackup()}>
              <Download className="h-3.5 w-3.5" />
              Exportar JSON
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              Importar JSON
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleImportFile(e.target.files?.[0])}
            />
          </div>
        </Panel>
      </div>

      {/* Users Management */}
      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#0b3b6e] dark:text-blue-400" />
            Gestão de Usuários (Admin e Operacional)
          </span>
        }
        actions={
          <Button size="sm" onClick={() => openUserModal(null)}>
            <Plus className="h-3.5 w-3.5" />
            Novo usuário
          </Button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <th className="px-4 py-3">Usuário</th>
                <th className="px-4 py-3">Perfil</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-[var(--bg-subtle)]/50">
                  <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                    {u.username}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={u.role === 'admin' ? 'info' : 'gold'}>
                      {u.role === 'admin' ? 'Administrador' : 'Operacional (Motoristas)'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => openUserModal(u)}>
                        <Pencil className="h-3.5 w-3.5" />
                        Editar / Senha
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => void handleDeleteUser(u)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Audit Logs */}
      <Panel
        title="Log de Auditoria (últimas 200 ações)"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-2.5 top-2" />
              <input
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filtrar auditoria..."
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-8 pr-2.5 py-1 text-xs text-[var(--text-primary)] focus:border-[#0b3b6e] focus:outline-none"
              />
            </div>
            <select
              value={auditEntity}
              onChange={(e) => setAuditEntity(e.target.value)}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
            >
              <option value="">Todos módulos</option>
              <option value="auth">Autenticação</option>
              <option value="employee">Colaboradores</option>
              <option value="schedule">Escalas</option>
              <option value="delay">Atrasos</option>
              <option value="overtime">Horas extras</option>
              <option value="leave">Férias/Atestados</option>
              <option value="sector">Setores</option>
              <option value="user">Usuários</option>
            </select>
          </div>
        }
      >
        <div className="max-h-80 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] sticky top-0">
                <th className="px-4 py-2.5">Data/Hora</th>
                <th className="px-4 py-2.5">Usuário</th>
                <th className="px-4 py-2.5">Ação</th>
                <th className="px-4 py-2.5">Módulo</th>
                <th className="px-4 py-2.5">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[var(--text-muted)]">
                    Nenhum registro encontrado.
                  </td>
                </tr>
              ) : (
                auditLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-[var(--bg-subtle)]/40">
                    <td className="px-4 py-2 font-mono-num whitespace-nowrap">
                      {new Date(l.created_at).toLocaleString('pt-BR')}
                    </td>
                    <td className="px-4 py-2 font-medium">{l.username}</td>
                    <td className="px-4 py-2">
                      <Badge tone={l.action === 'DELETE' ? 'danger' : l.action === 'CREATE' ? 'success' : 'neutral'}>
                        {l.action}
                      </Badge>
                    </td>
                    <td className="px-4 py-2 text-[var(--text-muted)]">{l.entity}</td>
                    <td className="px-4 py-2">{l.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? 'Editar usuário' : 'Novo usuário'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setUserModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="user-form" loading={savingUser}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="user-form" onSubmit={handleSaveUser} className="space-y-4">
          <Field label="Usuário *">
            <Input value={uName} onChange={(e) => setUName(e.target.value)} required />
          </Field>
          <Field
            label={editingUser ? 'Nova senha (opcional)' : 'Senha *'}
            hint="Mínimo 6 caracteres"
          >
            <Input
              type="password"
              value={uPass}
              onChange={(e) => setUPass(e.target.value)}
              required={!editingUser}
            />
          </Field>
          <Field label="Perfil">
            <Select value={uRole} onChange={(e) => setURole(e.target.value as UserRole)}>
              <option value="admin">Administrador</option>
              <option value="operational">Operacional (Motoristas)</option>
            </Select>
          </Field>
        </form>
      </Modal>
    </div>
  );
}

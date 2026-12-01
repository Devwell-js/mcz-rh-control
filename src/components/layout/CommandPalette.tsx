import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  Building2,
  CalendarDays,
  Clock,
  CreditCard,
  LayoutDashboard,
  Palmtree,
  RefreshCw,
  Search,
  Settings,
  Timer,
  User,
  Users
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getSectorName } from '../../lib/formatters';
import type { ViewId } from '../../types/rh';

const NAV_COMMANDS: Array<{ id: ViewId; label: string; group: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard Geral', group: 'Visão Geral', icon: LayoutDashboard },
  { id: 'scales', label: 'Escalas Mensais', group: 'Operação', icon: CalendarDays },
  { id: 'delays', label: 'Controle de Atrasos e Ponto', group: 'Operação', icon: Clock },
  { id: 'overtime', label: 'Horas Extras', group: 'Operação', icon: Timer },
  { id: 'compensations', label: 'Compensações de Feriados', group: 'Operação', icon: RefreshCw },
  { id: 'employees', label: 'Colaboradores', group: 'Pessoas', icon: Users },
  { id: 'leave', label: 'Férias, Afastamentos e Avisos', group: 'Pessoas', icon: Palmtree },
  { id: 'courses', label: 'Cursos dos Colaboradores', group: 'Pessoas', icon: Award },
  { id: 'credentials', label: 'Credenciais', group: 'Pessoas', icon: CreditCard },
  { id: 'sectors', label: 'Setores da Empresa', group: 'Gestão', icon: Building2 },
  { id: 'reminders', label: 'Lembretes e Alertas', group: 'Gestão', icon: Bell },
  { id: 'settings', label: 'Configurações, Usuários e Auditoria', group: 'Gestão', icon: Settings }
];

export function CommandPalette({
  open,
  onClose,
  onSelectEmployee
}: {
  open: boolean;
  onClose: () => void;
  onSelectEmployee: (employeeId: string) => void;
}) {
  const { state, navigate, isOperational } = useApp();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const allowedViews = useMemo(() => {
    const q = query.trim().toLowerCase();
    return NAV_COMMANDS.filter((item) => {
      if (isOperational && !['scales', 'employees', 'courses', 'credentials'].includes(item.id)) {
        return false;
      }
      if (!q) return true;
      return item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q);
    });
  }, [isOperational, query]);

  const matchedEmployees = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return state.employees.slice(0, 5);
    return state.employees
      .filter(
        (e) =>
          e.name.toLowerCase().includes(q) ||
          (e.role || '').toLowerCase().includes(q) ||
          (e.cpf || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [state.employees, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Busca rápida"
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 backdrop-blur-xs pt-16 sm:pt-24 px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ir para módulo ou buscar colaborador por nome, cargo ou CPF..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-3">
          {allowedViews.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Módulos do sistema
              </p>
              <div className="mt-1 space-y-0.5">
                {allowedViews.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        navigate(item.id);
                        onClose();
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 text-[#0b3b6e] dark:text-blue-400" />
                        <span className="font-medium">{item.label}</span>
                      </span>
                      <span className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                        {item.group}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchedEmployees.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Colaboradores ({matchedEmployees.length})
              </p>
              <div className="mt-1 space-y-0.5">
                {matchedEmployees.map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => {
                      onSelectEmployee(emp.id);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <User className="h-4 w-4 text-[#c49a3d] shrink-0" />
                      <span className="truncate font-medium">{emp.name}</span>
                    </span>
                    <span className="text-xs text-[var(--text-muted)] shrink-0 ml-2">
                      {emp.role || getSectorName(state.sectors, emp.sectorId)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {allowedViews.length === 0 && matchedEmployees.length === 0 && (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              Nenhum módulo ou colaborador encontrado para "{query}".
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Moon,
  Palmtree,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Timer,
  Users,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { ViewId } from '../../types/rh';

interface NavGroup {
  label: string;
  items: Array<{
    id: ViewId;
    label: string;
    icon: typeof LayoutDashboard;
    operational?: boolean;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Visão Geral',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }]
  },
  {
    label: 'Operação',
    items: [
      { id: 'scales', label: 'Escalas Mensais', icon: CalendarDays, operational: true },
      { id: 'delays', label: 'Atrasos e Ponto', icon: Clock },
      { id: 'overtime', label: 'Horas Extras', icon: Timer },
      { id: 'compensations', label: 'Compensações', icon: RefreshCw }
    ]
  },
  {
    label: 'Pessoas',
    items: [
      { id: 'employees', label: 'Colaboradores', icon: Users, operational: true },
      { id: 'leave', label: 'Férias e Afastamentos', icon: Palmtree },
      { id: 'courses', label: 'Cursos', icon: Award, operational: true },
      { id: 'credentials', label: 'Credenciais', icon: CreditCard, operational: true }
    ]
  },
  {
    label: 'Gestão',
    items: [
      { id: 'sectors', label: 'Setores', icon: Building2 },
      { id: 'reminders', label: 'Lembretes', icon: Bell },
      { id: 'settings', label: 'Configurações', icon: Settings }
    ]
  }
];

const VIEW_TITLES: Record<ViewId, string> = {
  dashboard: 'Dashboard',
  scales: 'Escalas Mensais',
  employees: 'Colaboradores',
  courses: 'Cursos dos Colaboradores',
  credentials: 'Credenciais',
  delays: 'Controle de Atrasos',
  sectors: 'Setores',
  leave: 'Férias e Afastamentos',
  compensations: 'Compensações',
  overtime: 'Horas Extras',
  reminders: 'Lembretes e Alertas',
  settings: 'Configurações'
};

export function AppShell({
  onOpenCommandPalette,
  children
}: {
  onOpenCommandPalette: () => void;
  children: React.ReactNode;
}) {
  const { user, activeView, navigate, isOperational, saveStatus, theme, toggleTheme, logout } =
    useApp();

  const [sidebarHidden, setSidebarHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mcz-sidebar-hidden') === '1';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const toggleDesktopSidebar = () => {
    setSidebarHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('mcz-sidebar-hidden', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenCommandPalette();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpenCommandPalette]);

  const todayFormatted = new Date().toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  const saveIndicator =
    saveStatus === 'saving' ? (
      <span className="inline-flex items-center gap-1.5 text-xs text-amber-300">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Salvando...
      </span>
    ) : saveStatus === 'error' ? (
      <span className="inline-flex items-center gap-1.5 text-xs text-rose-300">
        <AlertCircle className="h-3.5 w-3.5" />
        Erro ao salvar
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
        Sincronizado
      </span>
    );

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#071b36] via-[#092447] to-[#06152a] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-24 shrink-0 items-center justify-center rounded-xl bg-white px-2 py-1.5 shadow-sm">
            <img
              src="/assets/logo-horizontal.png"
              alt="Catering MCZ"
              className="max-h-full max-w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <strong className="block truncate text-sm font-bold tracking-tight text-white">
              MCZ RH Control
            </strong>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#e0b85a]">
              Catering MCZ
            </span>
          </div>
        </div>
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar menu"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Menu principal">
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((i) => !isOperational || i.operational);
          if (items.length === 0) return null;
          return (
            <div key={group.label}>
              <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        navigate(item.id);
                        if (isMobile) setMobileMenuOpen(false);
                      }}
                      className={`group flex w-full items-center gap-2.5 rounded-lg border-l-2 px-3 py-2 text-left text-[13px] transition-colors cursor-pointer ${
                        active
                          ? 'border-[#e0b85a] bg-white/12 font-semibold text-white'
                          : 'border-transparent text-slate-300 hover:bg-white/8 hover:text-white font-medium'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-[#e0b85a]' : 'text-slate-400 group-hover:text-slate-200'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3.5 space-y-3 bg-black/15">
        <div className="flex items-center justify-between gap-2">{saveIndicator}</div>
        <div className="flex items-center justify-between gap-2 rounded-lg bg-white/8 px-2.5 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="h-4 w-4 text-[#e0b85a] shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{user?.username}</p>
              <p className="text-[10px] text-slate-300">
                {isOperational ? 'Operacional (Motoristas)' : 'Administrador'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            title="Sair do sistema"
            aria-label="Sair do sistema"
            className="rounded-md p-1.5 text-slate-300 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="app-shell-root min-h-screen flex overflow-x-clip bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      {!sidebarHidden && (
        <aside className="no-print hidden lg:block w-64 shrink-0 border-r border-[var(--border-subtle)] sticky top-0 h-screen">
          {renderSidebarContent(false)}
        </aside>
      )}

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-sm px-4 sm:px-6 shadow-[var(--shadow-xs)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="lg:hidden rounded-lg border border-[var(--border-strong)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              title={sidebarHidden ? 'Mostrar menu lateral' : 'Ocultar menu lateral'}
              aria-label={sidebarHidden ? 'Mostrar menu lateral' : 'Ocultar menu lateral'}
              className="hidden lg:inline-flex rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {sidebarHidden ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
            <span className="text-sm font-bold text-[var(--text-primary)] truncate">
              {VIEW_TITLES[activeView]}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)]/70 px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Busca rápida</span>
              <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label="Busca rápida"
              className="sm:hidden rounded-lg border border-[var(--border-strong)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Search className="h-4 w-4" />
            </button>

            <span className="hidden md:inline-block text-xs text-[var(--text-muted)] capitalize px-1.5">
              {todayFormatted}
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Claro' : 'Escuro'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0 overflow-x-clip p-4 sm:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}

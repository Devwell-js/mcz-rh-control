import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Calendar,
  Clock,
  FileWarning,
  Moon,
  Palmtree,
  RefreshCw,
  Stethoscope,
  Timer,
  Users
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { useApp } from '../../context/AppContext';
import {
  addDays,
  diffDays,
  formatDateBR,
  getEmployeeName,
  getSectorName,
  isScheduledFolga,
  monthlyNightRecords,
  parseDate,
  todayISO
} from '../../lib/formatters';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Card';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

interface DetailRow {
  date: string;
  employee: string;
  info: string;
  period: string;
  observation: string;
}

export function DashboardPage() {
  const { state, navigate } = useApp();
  const [detailModal, setDetailModal] = useState<{ key: string; title: string } | null>(null);

  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const t = todayISO();

  const metrics = useMemo(() => {
    const activeEmployees = state.employees.filter((e) => e.status === 'ativo').length;
    const monthPrefix = `${y}-${String(m + 1).padStart(2, '0')}-`;
    const folgas = Object.entries(state.schedules)
      .filter(([k]) => k.startsWith(monthPrefix))
      .reduce(
        (sum, [, v]) => sum + Object.values(v.cells || {}).filter(isScheduledFolga).length,
        0
      );

    const currentVac = state.leaves.filter(
      (x) => x.type === 'Férias' && x.start <= t && x.end >= t
    ).length;
    const currentAbs = state.leaves.filter(
      (x) => x.type === 'Atestado' && x.start <= t && x.end >= t
    ).length;

    const end30 = addDays(t, 30);
    const end7 = addDays(t, 7);
    const vacationsStarting = state.leaves.filter(
      (x) => x.type === 'Férias' && x.start >= t && x.start <= end30
    ).length;
    const absencesEnding = state.leaves.filter(
      (x) => x.type === 'Atestado' && x.end >= t && x.end <= end7
    ).length;

    const activeNotices = state.notices.filter((x) => x.start <= t && x.end >= t).length;
    const upcomingNotices = state.notices
      .filter((x) => x.end >= t && x.end <= end30)
      .sort((a, b) => a.end.localeCompare(b.end));

    const pendingComp = state.compensations.filter(
      (x) => x.status === 'pendente' || x.status === 'programada'
    ).length;

    const overtimeMonth =
      Math.round(
        state.overtime
          .filter((x) => {
            const d = parseDate(x.date);
            return d && d.getFullYear() === y && d.getMonth() === m;
          })
          .reduce((n, x) => n + (Number(x.manualHours) || 0), 0) * 100
      ) / 100;

    const nightHoursMonth =
      Math.round(monthlyNightRecords(state, y, m).reduce((n, x) => n + x.nightHours, 0) * 100) /
      100;

    return {
      activeEmployees,
      folgas,
      currentVac,
      currentAbs,
      vacationsStarting,
      absencesEnding,
      activeNotices,
      upcomingNotices,
      pendingComp,
      overtimeMonth,
      nightHoursMonth
    };
  }, [state, y, m, t]);

  const visibleSectors = useMemo(() => state.sectors.filter((s) => !s.deleted), [state.sectors]);

  const sectorChartData = useMemo(
    () =>
      visibleSectors.map((s) => ({
        id: s.id,
        name: s.name,
        total: state.employees.filter((e) => e.sectorId === s.id && e.status === 'ativo').length
      })),
    [visibleSectors, state.employees]
  );

  const overtimeChartData = useMemo(
    () =>
      visibleSectors.map((s) => ({
        id: s.id,
        name: s.name,
        total:
          Math.round(
            state.overtime
              .filter((x) => x.sectorId === s.id)
              .reduce((n, x) => n + (Number(x.manualHours) || 0), 0) * 100
          ) / 100
      })),
    [visibleSectors, state.overtime]
  );

  const compChartData = useMemo(
    () => [
      {
        status: 'pendente',
        name: 'Pendente',
        total: state.compensations.filter((x) => x.status === 'pendente').length,
        color: '#d97706'
      },
      {
        status: 'programada',
        name: 'Programada',
        total: state.compensations.filter((x) => x.status === 'programada').length,
        color: '#0b3b6e'
      },
      {
        status: 'compensada',
        name: 'Compensada',
        total: state.compensations.filter((x) => x.status === 'compensada').length,
        color: '#059669'
      }
    ],
    [state.compensations]
  );

  const alerts = useMemo(() => {
    const limitDate = addDays(t, 60);
    const list: Array<{ date: string; text: string; detailKey: string; urgent: boolean }> = [];

    state.leaves.forEach((x) => {
      if (x.start >= t && diffDays(t, x.start) <= 30) {
        list.push({
          date: x.start,
          text: `Início de ${x.type.toLowerCase()}: ${getEmployeeName(state, x.employeeId)} em ${formatDateBR(x.start)}`,
          detailKey: `reminder-leave:${x.id}`,
          urgent: x.start === t
        });
      }
      if (x.end >= t && diffDays(t, x.end) <= 30) {
        list.push({
          date: x.end,
          text: `Término de ${x.type.toLowerCase()}: ${getEmployeeName(state, x.employeeId)} em ${formatDateBR(x.end)}`,
          detailKey: `reminder-leave:${x.id}`,
          urgent: x.end === t
        });
      }
      if (x.returnDate && x.returnDate >= t && diffDays(t, x.returnDate) <= 30) {
        list.push({
          date: x.returnDate,
          text: `Retorno previsto: ${getEmployeeName(state, x.employeeId)} em ${formatDateBR(x.returnDate)}`,
          detailKey: `reminder-leave:${x.id}`,
          urgent: x.returnDate === t
        });
      }
    });

    state.notices
      .filter((x) => x.end >= t && x.end <= addDays(t, 30))
      .forEach((x) => {
        list.push({
          date: x.end,
          text: `Término do aviso prévio: ${getEmployeeName(state, x.employeeId)} — ${x.type} em ${formatDateBR(x.end)}`,
          detailKey: `reminder-notice:${x.id}`,
          urgent: x.end <= t
        });
      });

    state.overtime
      .filter((x) => x.status === 'pendente')
      .forEach((x) => {
        list.push({
          date: x.date,
          text: `Hora extra pendente: ${getEmployeeName(state, x.employeeId)} em ${formatDateBR(x.date)}`,
          detailKey: `reminder-overtime:${x.id}`,
          urgent: x.date <= t
        });
      });

    state.compensations
      .filter((x) => x.status === 'pendente' || x.status === 'programada')
      .forEach((x) => {
        const d = x.leaveDate || x.workDate || t;
        list.push({
          date: d,
          text: `Compensação ${x.status}: ${getEmployeeName(state, x.employeeId)}`,
          detailKey: `reminder-compensation:${x.id}`,
          urgent: d <= t
        });
      });

    state.employees.forEach((e) => {
      if (e.periodicDate) {
        const expiry = addDays(e.periodicDate, 365);
        if (expiry <= limitDate) {
          list.push({
            date: expiry,
            text:
              expiry < t
                ? `Periódico vencido: ${e.name} (${formatDateBR(expiry)})`
                : `Periódico a vencer: ${e.name} em ${formatDateBR(expiry)}`,
            detailKey: 'employees-active',
            urgent: expiry <= t
          });
        }
      }
      if (e.cnhExpiry && e.cnhExpiry <= limitDate) {
        list.push({
          date: e.cnhExpiry,
          text:
            e.cnhExpiry < t
              ? `CNH vencida: ${e.name} (${formatDateBR(e.cnhExpiry)})`
              : `CNH a vencer: ${e.name} em ${formatDateBR(e.cnhExpiry)}`,
          detailKey: 'employees-active',
          urgent: e.cnhExpiry <= t
        });
      }
    });

    state.courses.forEach((x) => {
      if (x.expiry && x.expiry <= limitDate) {
        list.push({
          date: x.expiry,
          text:
            x.expiry < t
              ? `Curso vencido: ${x.name} — ${getEmployeeName(state, x.employeeId)}`
              : `Curso a vencer: ${x.name} — ${getEmployeeName(state, x.employeeId)} em ${formatDateBR(x.expiry)}`,
          detailKey: 'employees-active',
          urgent: x.expiry <= t
        });
      }
    });

    state.credentials
      .filter((x) => x.type === 'Temporária' && x.expiry && x.expiry <= limitDate)
      .forEach((x) => {
        list.push({
          date: x.expiry,
          text:
            x.expiry < t
              ? `Credencial vencida: ${getEmployeeName(state, x.employeeId)}`
              : `Credencial a vencer: ${getEmployeeName(state, x.employeeId)} em ${formatDateBR(x.expiry)}`,
          detailKey: 'employees-active',
          urgent: x.expiry <= t
        });
      });

    return list.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  }, [state, t]);

  const detailRows = useMemo((): DetailRow[] => {
    if (!detailModal) return [];
    const key = detailModal.key;
    const [group, value] = key.split(':');
    const end30 = addDays(t, 30);
    const end7 = addDays(t, 7);
    const rec = (
      date: string,
      employeeId: string,
      info: string,
      observation: string,
      period = ''
    ): DetailRow => ({
      date,
      employee: getEmployeeName(state, employeeId),
      info,
      period: period || '—',
      observation: observation || 'Sem observações'
    });

    if (key === 'employees-active') {
      return state.employees
        .filter((x) => x.status === 'ativo')
        .map((x) => rec('', x.id, x.role || 'Colaborador', x.notes, getSectorName(state.sectors, x.sectorId)));
    }
    if (group === 'employees-sector') {
      return state.employees
        .filter((x) => x.status === 'ativo' && x.sectorId === value)
        .map((x) => rec('', x.id, x.role || 'Colaborador', x.notes, `${x.entry || '--'} às ${x.exit || '--'}`));
    }
    if (key === 'folgas-month') {
      const prefix = `${y}-${String(m + 1).padStart(2, '0')}-`;
      return Object.entries(state.schedules)
        .filter(([schedule]) => schedule.startsWith(prefix))
        .flatMap(([schedule, data]) =>
          Object.entries(data.cells || {})
            .filter(([, cell]) => isScheduledFolga(cell))
            .map(([cellKey, cell]) => {
              const sectorId = schedule.slice(prefix.length);
              const day = Number(cellKey.split('-').pop());
              const empId = cellKey.slice(0, cellKey.lastIndexOf('-'));
              return rec(
                `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
                empId,
                'Folga programada',
                cell.notes || cell.entry || 'Folga registrada na escala',
                getSectorName(state.sectors, sectorId)
              );
            })
        );
    }
    if (key === 'vacations-current') {
      return state.leaves
        .filter((x) => x.type === 'Férias' && x.start <= t && x.end >= t)
        .map((x) => rec(x.start, x.employeeId, x.type, x.notes, `${formatDateBR(x.start)} a ${formatDateBR(x.end)}`));
    }
    if (key === 'absences-current') {
      return state.leaves
        .filter((x) => x.type === 'Atestado' && x.start <= t && x.end >= t)
        .map((x) => rec(x.start, x.employeeId, x.type, x.notes, `${formatDateBR(x.start)} a ${formatDateBR(x.end)}`));
    }
    if (key === 'vacations-starting') {
      return state.leaves
        .filter((x) => x.type === 'Férias' && x.start >= t && x.start <= end30)
        .map((x) => rec(x.start, x.employeeId, x.type, x.notes, `${formatDateBR(x.start)} a ${formatDateBR(x.end)}`));
    }
    if (key === 'absences-ending') {
      return state.leaves
        .filter((x) => x.type === 'Atestado' && x.end >= t && x.end <= end7)
        .map((x) => rec(x.end, x.employeeId, x.type, x.notes, `${formatDateBR(x.start)} a ${formatDateBR(x.end)}`));
    }
    if (key === 'notices-current') {
      return state.notices
        .filter((x) => x.start <= t && x.end >= t)
        .map((x) => rec(x.start, x.employeeId, x.type, x.notes, `${formatDateBR(x.start)} a ${formatDateBR(x.end)}`));
    }
    if (key === 'notices-upcoming') {
      return state.notices
        .filter((x) => x.end >= t && x.end <= end30)
        .sort((a, b) => a.end.localeCompare(b.end))
        .map((x) => rec(x.end, x.employeeId, x.type, x.notes, `${formatDateBR(x.start)} a ${formatDateBR(x.end)}`));
    }
    if (key === 'compensations-pending' || group === 'comp-status') {
      return state.compensations
        .filter((x) =>
          group === 'comp-status'
            ? x.status === value
            : x.status === 'pendente' || x.status === 'programada'
        )
        .map((x) =>
          rec(
            x.workDate || x.leaveDate,
            x.employeeId,
            `Compensação — ${x.status}`,
            x.notes,
            `Trabalhou: ${formatDateBR(x.workDate) || '—'} | Folga: ${formatDateBR(x.leaveDate) || '—'} (${x.hours || 0}h)`
          )
        );
    }
    if (key === 'overtime-month') {
      return state.overtime
        .filter((x) => {
          const d = parseDate(x.date);
          return d && d.getFullYear() === y && d.getMonth() === m;
        })
        .map((x) =>
          rec(x.date, x.employeeId, `Hora extra — ${x.status}`, x.notes || x.reason, `${Number(x.manualHours) || 0}h`)
        );
    }
    if (key === 'night-month') {
      return monthlyNightRecords(state, y, m).map((x) =>
        rec(x.date, x.employeeId, x.type, x.observation, `${x.nightHours}h (${x.period})`)
      );
    }
    if (group === 'overtime-sector') {
      return state.overtime
        .filter((x) => x.sectorId === value)
        .map((x) =>
          rec(x.date, x.employeeId, `Hora extra — ${x.status}`, x.notes || x.reason, `${Number(x.manualHours) || 0}h`)
        );
    }
    if (group === 'reminder-leave') {
      return state.leaves
        .filter((x) => x.id === value)
        .map((x) => rec(x.start, x.employeeId, x.type, x.notes, `${formatDateBR(x.start)} a ${formatDateBR(x.end)}`));
    }
    if (group === 'reminder-notice') {
      return state.notices
        .filter((x) => x.id === value)
        .map((x) => rec(x.end, x.employeeId, x.type, x.notes, `${formatDateBR(x.start)} a ${formatDateBR(x.end)}`));
    }
    if (group === 'reminder-overtime') {
      return state.overtime
        .filter((x) => x.id === value)
        .map((x) =>
          rec(x.date, x.employeeId, `Hora extra — ${x.status}`, x.notes || x.reason, `${Number(x.manualHours) || 0}h`)
        );
    }
    if (group === 'reminder-compensation') {
      return state.compensations
        .filter((x) => x.id === value)
        .map((x) =>
          rec(
            x.workDate || x.leaveDate,
            x.employeeId,
            `Compensação — ${x.status}`,
            x.notes,
            `Trabalhou: ${formatDateBR(x.workDate) || '—'} | Folga: ${formatDateBR(x.leaveDate) || '—'}`
          )
        );
    }
    return [];
  }, [detailModal, state, t, y, m]);

  const kpiCards = [
    {
      key: 'employees-active',
      label: 'Colaboradores ativos',
      value: String(metrics.activeEmployees),
      accent: 'border-t-[#0b3b6e]',
      icon: Users,
      iconColor: 'text-[#0b3b6e] dark:text-blue-400'
    },
    {
      key: 'folgas-month',
      label: 'Folgas no mês',
      value: String(metrics.folgas),
      accent: 'border-t-slate-500',
      icon: Calendar,
      iconColor: 'text-slate-500'
    },
    {
      key: 'vacations-current',
      label: 'Em férias agora',
      value: String(metrics.currentVac),
      accent: 'border-t-[#c49a3d]',
      icon: Palmtree,
      iconColor: 'text-[#c49a3d]'
    },
    {
      key: 'absences-current',
      label: 'Atestados ativos',
      value: String(metrics.currentAbs),
      accent: 'border-t-rose-600',
      icon: Stethoscope,
      iconColor: 'text-rose-600'
    },
    {
      key: 'vacations-starting',
      label: 'Férias em 30 dias',
      value: String(metrics.vacationsStarting),
      accent: 'border-t-[#c49a3d]',
      icon: Palmtree,
      iconColor: 'text-[#c49a3d]'
    },
    {
      key: 'absences-ending',
      label: 'Afastamentos encerrando (7d)',
      value: String(metrics.absencesEnding),
      accent: 'border-t-rose-500',
      icon: AlertTriangle,
      iconColor: 'text-rose-500'
    },
    {
      key: 'notices-current',
      label: 'Avisos prévios ativos',
      value: String(metrics.activeNotices),
      accent: 'border-t-blue-600',
      icon: FileWarning,
      iconColor: 'text-blue-600'
    },
    {
      key: 'compensations-pending',
      label: 'Compensações pendentes',
      value: String(metrics.pendingComp),
      accent: 'border-t-amber-600',
      icon: RefreshCw,
      iconColor: 'text-amber-600'
    },
    {
      key: 'overtime-month',
      label: 'Horas extras no mês',
      value: `${metrics.overtimeMonth}h`,
      accent: 'border-t-emerald-600',
      icon: Timer,
      iconColor: 'text-emerald-600'
    },
    {
      key: 'night-month',
      label: 'Adicional noturno no mês',
      value: `${metrics.nightHoursMonth}h`,
      accent: 'border-t-indigo-600',
      icon: Moon,
      iconColor: 'text-indigo-500'
    }
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Visão Geral de RH"
        description="Indicadores operacionais em tempo real — clique em qualquer cartão ou barra para detalhar os registros."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => navigate('scales')}>
              Abrir escalas
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" onClick={() => navigate('employees')}>
              Gerenciar colaboradores
            </Button>
          </>
        }
      />

      {/* 10 KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setDetailModal({ key: card.key, title: card.label })}
              className={`group text-left rounded-xl border border-[var(--border-subtle)] border-t-3 ${card.accent} bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)] transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-md)] focus-visible:outline-2 focus-visible:outline-[#0b3b6e] cursor-pointer`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--text-muted)] leading-tight">
                  {card.label}
                </span>
                <Icon className={`h-4 w-4 shrink-0 ${card.iconColor} opacity-80 group-hover:opacity-100`} />
              </div>
              <strong className="font-mono-num mt-2 block text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                {card.value}
              </strong>
            </button>
          );
        })}
      </div>

      {/* Reminders + Sector Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel
          title="Lembretes e vencimentos importantes"
          subtitle="Alertas automáticos de férias, ponto, CNH, cursos e periódicos"
          actions={
            <Button variant="ghost" size="sm" onClick={() => navigate('reminders')}>
              Ver todos
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          }
          bodyClassName="p-4 space-y-2"
        >
          {alerts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-8 text-center text-xs text-[var(--text-muted)]">
              Nenhum alerta pendente para os próximos 60 dias.
            </div>
          ) : (
            alerts.map((a, idx) => (
              <button
                key={`${a.detailKey}-${idx}`}
                type="button"
                onClick={() => setDetailModal({ key: a.detailKey, title: 'Detalhamento do alerta' })}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border-l-4 px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                  a.urgent
                    ? 'border-l-rose-600 bg-rose-50/70 text-rose-950 hover:bg-rose-100/70 dark:bg-rose-950/35 dark:text-rose-100 dark:hover:bg-rose-950/55'
                    : 'border-l-[#0b3b6e] bg-blue-50/50 text-[var(--text-primary)] hover:bg-blue-100/50 dark:border-l-blue-500 dark:bg-slate-800/60 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-start gap-2 min-w-0 flex-1">
                  <Bell className="h-3.5 w-3.5 shrink-0 opacity-75 mt-0.5" />
                  <span className="font-medium leading-snug break-words">{a.text}</span>
                </span>
                <Badge tone={a.urgent ? 'danger' : 'info'} className="shrink-0">
                  {a.urgent ? 'Urgente' : 'Próximo'}
                </Badge>
              </button>
            ))
          )}
        </Panel>

        <Panel
          title="Colaboradores ativos por setor"
          subtitle="Clique em uma barra para listar a equipe do setor"
          bodyClassName="p-4"
        >
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sectorChartData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={120}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(11, 59, 110, 0.06)' }}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    fontSize: '12px'
                  }}
                />
                <Bar
                  dataKey="total"
                  name="Colaboradores"
                  radius={[0, 6, 6, 0]}
                  className="cursor-pointer"
                  onClick={(_, index) => {
                    const item = sectorChartData[index];
                    if (item) {
                      setDetailModal({
                        key: `employees-sector:${item.id}`,
                        title: `Colaboradores — ${item.name}`
                      });
                    }
                  }}
                >
                  {sectorChartData.map((_, i) => (
                    <Cell key={i} fill={i % 2 === 0 ? '#0b3b6e' : '#1d5fa3'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Overtime by Sector + Compensations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel
          title="Horas extras acumuladas por setor"
          subtitle="Soma total de horas extras registradas por área"
          bodyClassName="p-4"
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={overtimeChartData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={120}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(196, 154, 61, 0.08)' }}
                  formatter={(v) => [`${v}h`, 'Horas extras']}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    fontSize: '12px'
                  }}
                />
                <Bar
                  dataKey="total"
                  name="Horas"
                  fill="#c49a3d"
                  radius={[0, 6, 6, 0]}
                  className="cursor-pointer"
                  onClick={(_, index) => {
                    const item = overtimeChartData[index];
                    if (item) {
                      setDetailModal({
                        key: `overtime-sector:${item.id}`,
                        title: `Horas extras — ${item.name}`
                      });
                    }
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Situação das compensações"
          subtitle="Clique em uma situação para conferir os colaboradores"
          bodyClassName="p-4"
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compChartData} margin={{ top: 10, right: 20, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    fontSize: '12px'
                  }}
                />
                <Bar
                  dataKey="total"
                  name="Registros"
                  radius={[6, 6, 0, 0]}
                  className="cursor-pointer"
                  onClick={(_, index) => {
                    const item = compChartData[index];
                    if (item) {
                      setDetailModal({
                        key: `comp-status:${item.status}`,
                        title: `Compensações — ${item.name}`
                      });
                    }
                  }}
                >
                  {compChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Upcoming Notices */}
      <Panel
        title="Avisos prévios próximos do término (30 dias)"
        actions={
          <Button variant="ghost" size="sm" onClick={() => navigate('leave')}>
            Gerenciar avisos
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        }
        bodyClassName="p-4"
      >
        {metrics.upcomingNotices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-6 text-center text-xs text-[var(--text-muted)]">
            Nenhum aviso prévio com término previsto nos próximos 30 dias.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {metrics.upcomingNotices.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() =>
                  setDetailModal({
                    key: 'notices-upcoming',
                    title: 'Avisos prévios próximos do término'
                  })
                }
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-3.5 py-2.5 text-left text-xs hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--text-primary)] truncate">
                    {getEmployeeName(state, n.employeeId)}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">{n.type}</p>
                </div>
                <Badge tone="warning">
                  <Clock className="h-3 w-3" />
                  Término {formatDateBR(n.end)}
                </Badge>
              </button>
            ))}
          </div>
        )}
      </Panel>

      {/* Detail Drill-down Modal */}
      <Modal
        open={Boolean(detailModal)}
        onClose={() => setDetailModal(null)}
        title={detailModal?.title || 'Detalhamento'}
        subtitle={`${detailRows.length} registro(s) encontrado(s)`}
        size="xl"
        footer={
          <Button variant="secondary" onClick={() => setDetailModal(null)}>
            Fechar
          </Button>
        }
      >
        {detailRows.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--text-muted)]">
            Nenhum registro encontrado para esta seleção.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-3.5 py-2.5">Data</th>
                  <th className="px-3.5 py-2.5">Colaborador</th>
                  <th className="px-3.5 py-2.5">Informação</th>
                  <th className="px-3.5 py-2.5">Período / Total</th>
                  <th className="px-3.5 py-2.5">Observações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {detailRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[var(--bg-subtle)]/50">
                    <td className="px-3.5 py-2.5 font-mono-num whitespace-nowrap">
                      {formatDateBR(row.date) || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 font-semibold text-[var(--text-primary)]">
                      {row.employee}
                    </td>
                    <td className="px-3.5 py-2.5">{row.info}</td>
                    <td className="px-3.5 py-2.5">{row.period}</td>
                    <td className="px-3.5 py-2.5 text-[var(--text-secondary)]">{row.observation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}

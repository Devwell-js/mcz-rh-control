import type { AppState, Employee, ScheduleCell, Sector } from '../types/rh';

export const MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
];

export const SCHEDULE_STATUS_OPTIONS = [
  { key: 'normal', label: 'Normal', className: 'cell-normal' },
  { key: 'folga', label: 'Folga', className: 'cell-folga' },
  { key: 'compensacao', label: 'Compensação', className: 'cell-compensacao' },
  { key: 'ferias', label: 'Férias', className: 'cell-ferias' },
  { key: 'atestado', label: 'Atestado', className: 'cell-atestado' },
  { key: 'dispensa', label: 'Dispensa', className: 'cell-dispensa' },
  { key: 'feriado', label: 'Feriado', className: 'cell-feriado' },
  { key: 'falta', label: 'Falta', className: 'cell-falta' }
] as const;

export function maskCPF(v: string): string {
  const d = String(v || '').replace(/\D/g, '').slice(0, 11);
  return d
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

export function isValidCPF(v: string): boolean {
  const d = String(v || '').replace(/\D/g, '');
  if (!d) return true;
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  let s = 0;
  for (let i = 0; i < 9; i++) s += Number(d[i]) * (10 - i);
  let r = (s * 10) % 11;
  if (r === 10 || r === 11) r = 0;
  if (r !== Number(d[9])) return false;
  s = 0;
  for (let i = 0; i < 10; i++) s += Number(d[i]) * (11 - i);
  r = (s * 10) % 11;
  if (r === 10 || r === 11) r = 0;
  return r === Number(d[10]);
}

export function maskCEP(v: string): string {
  const d = String(v || '').replace(/\D/g, '').slice(0, 8);
  return d.replace(/(\d{5})(\d)/, '$1-$2');
}

export function maskPhone(v: string): string {
  const d = String(v || '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 10) {
    return d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2');
  }
  return d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
}

export function formatTimeInput(v: string): string {
  const s = String(v || '').trim();
  if (!s || /[a-zA-ZÀ-ÿ]/.test(s)) return v;
  if (/^\d{1,2}:\d{1,2}$/.test(s)) {
    const [hh, mm] = s.split(':');
    const h = Math.min(23, Number(hh));
    const m = mm.length === 1 ? Math.min(59, Number(mm) * 10) : Math.min(59, Number(mm));
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const d = s.replace(/\D/g, '').slice(0, 4);
  if (!d) return v;
  if (d.length <= 2) {
    const h = Math.min(23, Number(d));
    return `${String(h).padStart(2, '0')}:00`;
  }
  if (d.length === 3) {
    const h = Math.min(23, Number(d[0]));
    const m = Math.min(59, Number(d.slice(1)));
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const h = Math.min(23, Number(d.slice(0, 2)));
  const m = Math.min(59, Number(d.slice(2, 4)));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function maskTimeOrText(v: string): string {
  const raw = String(v ?? '');
  if (/[a-zA-ZÀ-ÿ]/.test(raw)) return raw;
  const d = raw.replace(/\D/g, '').slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)}:${d.slice(2)}`;
}

export function cellStatusClass(cell?: Partial<ScheduleCell> | null): string {
  const raw = String(cell?.status || cell?.entry || cell?.value || '')
    .trim()
    .toLocaleLowerCase('pt-BR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!raw) return 'cell-normal';
  if (raw.includes('folga')) return 'cell-folga';
  if (raw.includes('compensac')) return 'cell-compensacao';
  if (raw.includes('ferias')) return 'cell-ferias';
  if (raw.includes('atestado')) return 'cell-atestado';
  if (raw.includes('dispensa')) return 'cell-dispensa';
  if (raw.includes('feriado')) return 'cell-feriado';
  if (raw.includes('falta')) return 'cell-falta';
  return 'cell-normal';
}

export function timeMinutes(v: string): number {
  if (!v) return 0;
  const p = v.split(':').map(Number);
  return p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? p[0] * 60 + p[1] : 0;
}

export function calcHours(expected: string, actual: string): number {
  if (!expected || !actual) return 0;
  const a = actual.split(':').map(Number);
  const b = expected.split(':').map(Number);
  if (a.length !== 2 || b.length !== 2) return 0;
  let am = a[0] * 60 + a[1];
  const bm = b[0] * 60 + b[1];
  if (am < bm) am += 1440;
  return Math.round((am - bm) / 6) / 10;
}

export function calcNightShiftClient(entry: string, exit: string) {
  const e = String(entry || '').trim();
  const x = String(exit || '').trim();
  if (!/^\d{1,2}:\d{2}$/.test(e) || !/^\d{1,2}:\d{2}$/.test(x)) {
    return { nightMinutes: 0, nightHours: 0 };
  }
  const start = timeMinutes(e);
  let end = timeMinutes(x);
  if (end <= start) end += 1440;
  let nightMinutes = 0;
  for (const [ws, we] of [
    [0, 300],
    [1320, 1740],
    [2760, 3180]
  ]) {
    nightMinutes += Math.max(0, Math.min(end, we) - Math.max(start, ws));
  }
  return { nightMinutes, nightHours: Math.round((nightMinutes / 52.5) * 100) / 100 };
}

export function hasNightShift(entry: string, exit: string): boolean {
  return calcNightShiftClient(entry, exit).nightMinutes > 0;
}

export function formatDateBR(d?: string | null): string {
  if (!d) return '';
  const s = String(d).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const [y, m, day] = s.split('-');
  return `${day}/${m}/${y}`;
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDate(s?: string | null): Date | null {
  if (!s) return null;
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  if (!d) return '';
  d.setDate(d.getDate() + n);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function diffDays(a: string, b: string): number {
  const da = parseDate(a);
  const db = parseDate(b);
  if (!da || !db) return 0;
  return Math.round((db.getTime() - da.getTime()) / 86400000) + 1;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

export function scheduleKey(year: number, month: number, sectorId: string): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${sectorId}`;
}

export function isScheduledFolga(cell?: Partial<ScheduleCell> | null): boolean {
  if (!cell) return false;
  return cell.status === 'folga' || /^folga$/i.test(String(cell.entry ?? cell.value ?? '').trim());
}

export function getSectorName(sectors: Sector[], id: string): string {
  return sectors.find((s) => s.id === id)?.name || '—';
}

export function getEmployeeName(state: AppState, id: string): string {
  const employee = state.employees.find((e) => e.id === id);
  if (employee?.name) return employee.name;
  const overtime = state.overtime?.find((x) => x.employeeId === id && x.employeeName);
  if (overtime?.employeeName) return overtime.employeeName;
  const delay = state.delays?.find((x) => x.employeeId === id && x.employeeName);
  return delay?.employeeName || '—';
}

export function exportCSV(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const csvEsc = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.map(csvEsc).join(';'), ...rows.map((r) => r.map(csvEsc).join(';'))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export interface NightRecord {
  date: string;
  employeeId: string;
  type: string;
  period: string;
  nightMinutes: number;
  nightHours: number;
  observation: string;
}

export function monthlyNightRecords(state: AppState, y: number, m: number): NightRecord[] {
  const prefix = `${y}-${String(m + 1).padStart(2, '0')}-`;
  const map = new Map<string, NightRecord>();

  Object.entries(state.schedules)
    .filter(([k]) => k.startsWith(prefix))
    .forEach(([schedule, data]) => {
      const sector = schedule.slice(prefix.length);
      Object.entries(data.cells || {}).forEach(([cellKey, cell]) => {
        const lastDash = cellKey.lastIndexOf('-');
        if (lastDash <= 0) return;
        const employeeId = cellKey.slice(0, lastDash);
        const day = Number(cellKey.slice(lastDash + 1));
        const entry = cell.entry ?? cell.value ?? '';
        const exit = cell.exit || '';
        const { nightMinutes, nightHours } = calcNightShiftClient(entry, exit);
        if (nightMinutes <= 0) return;
        const date = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        map.set(`${employeeId}|${date}`, {
          date,
          employeeId,
          type: `Adicional noturno — Escala (${getSectorName(state.sectors, sector)})`,
          period: `${entry} às ${exit}`,
          nightMinutes,
          nightHours,
          observation: `${nightHours}h noturnas (${nightMinutes} min entre 22h e 05h)`
        });
      });
    });

  state.delays.forEach((x) => {
    const d = parseDate(x.date);
    if (!d || d.getFullYear() !== y || d.getMonth() !== m) return;
    const mins = Number(x.nightMinutes) || 0;
    const hrs = Number(x.nightHours) || 0;
    if (mins <= 0) {
      map.delete(`${x.employeeId}|${x.date}`);
    } else {
      map.set(`${x.employeeId}|${x.date}`, {
        date: x.date,
        employeeId: x.employeeId,
        type: 'Adicional noturno — Ponto/Atraso',
        period: `${x.actualEntry || x.expectedEntry} às ${x.actualExit || x.expectedExit}`,
        nightMinutes: mins,
        nightHours: hrs,
        observation: `${hrs}h noturnas (${mins} min entre 22h e 05h)`
      });
    }
  });

  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function normalizeEmployee(e: Employee): Employee {
  const addressParts = String(e.address || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  return {
    ...e,
    street: e.street || addressParts[0] || '',
    houseNumber:
      e.houseNumber ||
      addressParts
        .find((x) => /^n.?[ºo°]*\s*\d/i.test(x) || /^n[uú]mero/i.test(x) || /^\d+$/.test(x))
        ?.replace(/^n.?[ºo°]*\s*/i, '') ||
      '',
    neighborhood: e.neighborhood || addressParts[1] || '',
    city: e.city || addressParts[2] || '',
    dependentsList: Array.isArray(e.dependentsList) ? e.dependentsList : [],
    childrenList: Array.isArray(e.childrenList) ? e.childrenList : []
  };
}

export function getValidityStatus(expiryDate?: string | null): 'none' | 'expired' | 'expiring' | 'valid' {
  if (!expiryDate) return 'none';
  const t = todayISO();
  if (expiryDate < t) return 'expired';
  if (expiryDate <= addDays(t, 60)) return 'expiring';
  return 'valid';
}

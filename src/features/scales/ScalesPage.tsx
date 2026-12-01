import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, Printer, Undo2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../lib/api';
import {
  MONTHS,
  SCHEDULE_STATUS_OPTIONS,
  cellStatusClass,
  daysInMonth,
  exportCSV,
  formatTimeInput,
  getSectorName,
  maskTimeOrText,
  scheduleKey
} from '../../lib/formatters';
import type { ScheduleCell } from '../../types/rh';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { CalendarDays } from 'lucide-react';

interface ScaleSelection {
  dayStart: number;
  dayEnd: number;
  colStart: number;
  colEnd: number;
}

interface ScaleUndoSnapshot {
  key: string;
  hadTarget: boolean;
  previousCells: Record<string, ScheduleCell> | null;
}

export function ScalesPage() {
  const { state, setState, setSaveStatus, isOperational, motoristasSector } = useApp();
  const toast = useToast();

  const now = new Date();
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth());
  const [selectedSectorId, setSelectedSectorId] = useState<string>('');
  const [selection, setSelection] = useState<ScaleSelection | null>(null);
  const [fillTargetDays, setFillTargetDays] = useState<{ employeeId: string; days: number[] } | null>(null);
  const [undoCopy, setUndoCopy] = useState<ScaleUndoSnapshot | null>(null);

  const activeSectors = useMemo(
    () => state.sectors.filter((s) => s.active && !s.deleted),
    [state.sectors]
  );

  const effectiveSectorId = useMemo(() => {
    if (isOperational) return motoristasSector?.id || '';
    if (selectedSectorId && activeSectors.some((s) => s.id === selectedSectorId)) {
      return selectedSectorId;
    }
    return activeSectors[0]?.id || '';
  }, [isOperational, motoristasSector, selectedSectorId, activeSectors]);

  const activeKey = useMemo(
    () => (effectiveSectorId ? scheduleKey(year, month, effectiveSectorId) : ''),
    [year, month, effectiveSectorId]
  );

  const sectorEmployees = useMemo(
    () =>
      state.employees.filter(
        (e) => e.sectorId === effectiveSectorId && e.status === 'ativo'
      ),
    [state.employees, effectiveSectorId]
  );

  const activeCells = useMemo(
    () => state.schedules[activeKey]?.cells || {},
    [state.schedules, activeKey]
  );

  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const latestSchedulesRef = useRef(state.schedules);
  latestSchedulesRef.current = state.schedules;

  const flushScheduleSave = useCallback(
    async (key: string, isDelete = false, useKeepalive = false) => {
      const existingTimer = saveTimersRef.current.get(key);
      if (existingTimer) {
        clearTimeout(existingTimer);
        saveTimersRef.current.delete(key);
      }
      try {
        if (isDelete) {
          await api.deleteSchedule(key, useKeepalive);
        } else {
          const cells = latestSchedulesRef.current[key]?.cells || {};
          await api.saveSchedule(key, cells, useKeepalive);
        }
        if (saveTimersRef.current.size === 0) {
          setSaveStatus('saved');
        }
      } catch {
        setSaveStatus('error');
        toast.error('Erro ao salvar alterações na escala.');
      }
    },
    [setSaveStatus, toast]
  );

  const queueScheduleSave = useCallback(
    (key: string, isDelete = false) => {
      if (!key) return;
      const old = saveTimersRef.current.get(key);
      if (old) clearTimeout(old);
      setSaveStatus('saving');
      const timer = setTimeout(() => {
        saveTimersRef.current.delete(key);
        void flushScheduleSave(key, isDelete);
      }, 300);
      saveTimersRef.current.set(key, timer);
    },
    [flushScheduleSave, setSaveStatus]
  );

  useEffect(() => {
    const onBeforeUnload = () => {
      for (const [key, timer] of saveTimersRef.current.entries()) {
        clearTimeout(timer);
        const isDelete = !Object.prototype.hasOwnProperty.call(latestSchedulesRef.current, key);
        void flushScheduleSave(key, isDelete, true);
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [flushScheduleSave]);

  const mutateCells = useCallback(
    (key: string, updater: (prev: Record<string, ScheduleCell>) => Record<string, ScheduleCell>) => {
      setState((prev) => {
        const currentCells = prev.schedules[key]?.cells || {};
        const nextCells = updater({ ...currentCells });
        return {
          ...prev,
          schedules: {
            ...prev.schedules,
            [key]: { rows: prev.schedules[key]?.rows || {}, cells: nextCells }
          }
        };
      });
    },
    [setState]
  );

  const handleCellInput = (
    employeeId: string,
    day: number,
    part: 'entry' | 'exit',
    rawValue: string
  ) => {
    if (!activeKey) return;
    if (undoCopy?.key === activeKey) setUndoCopy(null);

    const masked = maskTimeOrText(rawValue);
    const cellKey = `${employeeId}-${day}`;

    mutateCells(activeKey, (cells) => {
      const cell: ScheduleCell = { ...(cells[cellKey] || { entry: '', exit: '' }) };
      if (part === 'entry' && !/\d/.test(masked)) {
        cell.entry = masked;
        cell.exit = masked;
      } else {
        if (part === 'entry' && cell.entry === cell.exit && !/\d/.test(cell.entry || '')) {
          cell.exit = '';
        }
        cell[part] = masked;
      }
      delete cell.value;
      delete cell.status;
      cells[cellKey] = cell;
      return cells;
    });

    queueScheduleSave(activeKey);
  };

  const handleCellBlur = (employeeId: string, day: number, part: 'entry' | 'exit', rawValue: string) => {
    if (!activeKey) return;
    const formatted = formatTimeInput(rawValue);
    if (formatted === rawValue) return;
    const cellKey = `${employeeId}-${day}`;

    mutateCells(activeKey, (cells) => {
      const cell: ScheduleCell = { ...(cells[cellKey] || { entry: '', exit: '' }) };
      cell[part] = formatted;
      cells[cellKey] = cell;
      return cells;
    });
    queueScheduleSave(activeKey);
  };

  // Delete / Backspace clears range selection
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!selection || !activeKey || !['Delete', 'Backspace'].includes(event.key)) return;
      const targetEl = event.target as HTMLElement | null;
      // Only clear multi-cell selection when user holds Shift or more than 1 cell is selected, OR when not actively editing text inside an input
      const multiSelected =
        selection.dayStart !== selection.dayEnd || selection.colStart !== selection.colEnd;
      if (!multiSelected && targetEl?.tagName === 'INPUT') return;

      event.preventDefault();
      if (undoCopy?.key === activeKey) setUndoCopy(null);

      mutateCells(activeKey, (cells) => {
        for (let d = selection.dayStart; d <= selection.dayEnd; d++) {
          for (let c = selection.colStart; c <= selection.colEnd; c++) {
            const emp = sectorEmployees[c];
            if (emp) {
              delete cells[`${emp.id}-${d}`];
            }
          }
        }
        return cells;
      });
      setSelection(null);
      queueScheduleSave(activeKey);
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (selection && !target?.closest('.scale-grid-table')) {
        setSelection(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [selection, activeKey, sectorEmployees, mutateCells, queueScheduleSave, undoCopy]);

  const startRangeDrag = (day: number, col: number, event: React.PointerEvent) => {
    if (event.button !== 0) return;
    let moved = false;
    setSelection({ dayStart: day, dayEnd: day, colStart: col, colEnd: col });

    const onMove = (ev: PointerEvent) => {
      const cell = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest<HTMLElement>('td[data-day][data-col]');
      if (!cell) return;
      const tDay = Number(cell.dataset.day);
      const tCol = Number(cell.dataset.col);
      if (tDay === day && tCol === col) return;
      moved = true;
      window.getSelection()?.removeAllRanges();
      setSelection({
        dayStart: Math.min(day, tDay),
        dayEnd: Math.max(day, tDay),
        colStart: Math.min(col, tCol),
        colEnd: Math.max(col, tCol)
      });
    };

    const onEnd = () => {
      document.removeEventListener('pointermove', onMove);
      if (!moved) {
        setSelection({ dayStart: day, dayEnd: day, colStart: col, colEnd: col });
      }
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onEnd, { once: true });
    document.addEventListener('pointercancel', onEnd, { once: true });
  };

  const startFillDrag = (employeeId: string, sourceDay: number, event: React.PointerEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const sourceCell = activeCells[`${employeeId}-${sourceDay}`];
    const entry = sourceCell?.entry ?? sourceCell?.value ?? '';
    const exit = sourceCell?.exit ?? '';
    let targetDay: number | null = null;

    const onMove = (ev: PointerEvent) => {
      const cell = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest<HTMLElement>('td[data-employee][data-day]');
      if (!cell || cell.dataset.employee !== employeeId) {
        targetDay = null;
        setFillTargetDays(null);
        return;
      }
      const d = Number(cell.dataset.day);
      if (d <= sourceDay) {
        targetDay = null;
        setFillTargetDays(null);
        return;
      }
      targetDay = d;
      const days: number[] = [];
      for (let i = sourceDay + 1; i <= d; i++) days.push(i);
      setFillTargetDays({ employeeId, days });
    };

    const onEnd = () => {
      document.removeEventListener('pointermove', onMove);
      setFillTargetDays(null);
      if (!targetDay || targetDay <= sourceDay || !activeKey) return;
      if (undoCopy?.key === activeKey) setUndoCopy(null);

      const finalTargetDay = targetDay;
      mutateCells(activeKey, (cells) => {
        for (let d = sourceDay + 1; d <= finalTargetDay; d++) {
          const k = `${employeeId}-${d}`;
          const prevCell = cells[k] || { entry: '', exit: '' };
          cells[k] = { ...prevCell, entry, exit };
          delete cells[k].value;
        }
        return cells;
      });
      queueScheduleSave(activeKey);
      toast.success(`Horário replicado até o dia ${finalTargetDay}.`);
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onEnd, { once: true });
    document.addEventListener('pointercancel', onEnd, { once: true });
  };

  const handleCopyPreviousMonth = () => {
    if (!effectiveSectorId) {
      toast.error('O setor Motoristas não está cadastrado.');
      return;
    }
    const py = month === 0 ? year - 1 : year;
    const pm = month === 0 ? 11 : month - 1;
    const sourceKey = scheduleKey(py, pm, effectiveSectorId);
    const src = state.schedules[sourceKey];
    if (!src || Object.keys(src.cells || {}).length === 0) {
      toast.warning(`Não há escala cadastrada em ${MONTHS[pm]} ${py} para este setor.`);
      return;
    }
    const hadTarget = Object.prototype.hasOwnProperty.call(state.schedules, activeKey);
    const previousCells = hadTarget
      ? JSON.parse(JSON.stringify(state.schedules[activeKey].cells || {}))
      : null;

    setUndoCopy({ key: activeKey, hadTarget, previousCells });
    setState((prev) => ({
      ...prev,
      schedules: {
        ...prev.schedules,
        [activeKey]: JSON.parse(JSON.stringify(src))
      }
    }));
    queueScheduleSave(activeKey);
    toast.success(`Escala copiada de ${MONTHS[pm]} ${py}. Você pode editar livremente ou desfazer.`);
  };

  const handleUndoCopy = () => {
    if (!undoCopy || undoCopy.key !== activeKey) return;
    const hadTarget = undoCopy.hadTarget;
    const previousCells = undoCopy.previousCells;
    setState((prev) => {
      const nextSchedules = { ...prev.schedules };
      if (hadTarget && previousCells) {
        nextSchedules[activeKey] = { rows: {}, cells: previousCells };
      } else {
        delete nextSchedules[activeKey];
      }
      return { ...prev, schedules: nextSchedules };
    });
    setUndoCopy(null);
    queueScheduleSave(activeKey, !hadTarget);
    toast.info('Cópia da escala desfeita.');
  };

  const handleExportCsv = () => {
    if (!effectiveSectorId) return;
    const count = daysInMonth(year, month);
    const headers = [
      'Data',
      'Dia da semana',
      ...sectorEmployees.flatMap((e) => [`${e.name} (Entrada)`, `${e.name} (Saída)`])
    ];
    const rows: Array<Array<string>> = [];
    for (let d = 1; d <= count; d++) {
      const date = new Date(year, month, d);
      const row = [
        `${String(d).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`,
        date.toLocaleDateString('pt-BR', { weekday: 'long' })
      ];
      sectorEmployees.forEach((e) => {
        const cell = activeCells[`${e.id}-${d}`];
        row.push(cell?.entry ?? cell?.value ?? '', cell?.exit || '');
      });
      rows.push(row);
    }
    exportCSV(
      `escala-${getSectorName(state.sectors, effectiveSectorId)}-${year}-${String(month + 1).padStart(2, '0')}.csv`,
      headers,
      rows
    );
  };

  const totalDays = daysInMonth(year, month);
  const sectorTitle = getSectorName(state.sectors, effectiveSectorId);

  if (isOperational && !effectiveSectorId) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
        O setor Motoristas não está cadastrado. Solicite ao administrador que o cadastre em Setores.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Escala Mensal"
        description={`${MONTHS[month]} de ${year} — ${sectorTitle} (${sectorEmployees.length} colaborador(es) ativo(s))`}
        actions={
          <>
            <Button variant="teal" size="sm" onClick={handleCopyPreviousMonth}>
              <Copy className="h-3.5 w-3.5" />
              Copiar mês anterior
            </Button>
            {undoCopy && undoCopy.key === activeKey && (
              <Button variant="amber" size="sm" onClick={handleUndoCopy}>
                <Undo2 className="h-3.5 w-3.5" />
                Desfazer cópia
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              Imprimir / PDF
            </Button>
          </>
        }
      />

      {/* Filter Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-xs)]">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
            Ano
            <input
              type="number"
              value={year}
              onChange={(e) => setYear(Number(e.target.value) || now.getFullYear())}
              className="w-22 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-mono-num text-[var(--text-primary)]"
            />
          </label>

          {isOperational ? (
            <span className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]">
              Setor: {sectorTitle}
            </span>
          ) : (
            <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
              Setor
              <select
                value={effectiveSectorId}
                onChange={(e) => setSelectedSectorId(e.target.value)}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                {activeSectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Status Legend */}
        <div className="flex flex-wrap items-center gap-1.5">
          {SCHEDULE_STATUS_OPTIONS.map((item) => (
            <span
              key={item.key}
              className={`rounded-full border border-slate-900/10 px-2.5 py-0.5 text-[11px] font-semibold ${item.className}`}
            >
              {item.label}
            </span>
          ))}
        </div>
      </div>

      {/* Month Tabs */}
      <div className="no-print flex overflow-x-auto border-b border-[var(--border-subtle)] gap-1">
        {MONTHS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setMonth(idx)}
            className={`px-3.5 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              idx === month
                ? 'border-[#0b3b6e] text-[#0b3b6e] dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Printable + Interactive Schedule Area */}
      <div className="scale-print-container">
        <div className="print-only-scale">
          <img src="/assets/logo-horizontal.png" alt="Catering MCZ" />
          <div>
            <strong className="block text-[11pt]">CATERING MCZ — RH CONTROL</strong>
            <span className="block text-[10pt] font-bold">
              ESCALA MÊS DE {MONTHS[month].toLocaleUpperCase('pt-BR')}
            </span>
          </div>
          <div className="text-right text-[9pt]">
            <div>{year}</div>
            <div className="font-semibold">{sectorTitle}</div>
          </div>
        </div>

        {sectorEmployees.length === 0 ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <EmptyState
              icon={CalendarDays}
              title="Nenhum colaborador ativo neste setor"
              description="Cadastre ou vincule colaboradores ativos a este setor para preencher a escala mensal."
            />
          </div>
        ) : (
          <div className="scale-print-wrap overflow-auto max-h-[calc(100vh-310px)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]">
            <table className="scale-grid-table scale-print-table w-max table-fixed border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                  <th className="sticky left-0 top-0 z-20 w-[68px] min-w-[68px] border-r border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-2 text-left text-[11px] font-bold uppercase text-[var(--text-muted)]">
                    Data
                  </th>
                  <th className="sticky left-[68px] top-0 z-20 w-[112px] min-w-[112px] border-r border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2 py-2 text-left text-[11px] font-bold uppercase text-[var(--text-muted)]">
                    Dia
                  </th>
                  {sectorEmployees.map((e) => {
                    const width = Math.min(
                      186,
                      Math.max(124, Math.max(e.name.length * 5.4, (e.role || '').length * 4.5) + 42)
                    );
                    return (
                      <th
                        key={e.id}
                        style={{ width, minWidth: width }}
                        className="sticky top-0 z-10 border-r border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-2 text-center align-top"
                      >
                        <div className="text-xs font-bold text-[var(--text-primary)] leading-tight break-words">
                          {e.name}
                        </div>
                        {e.role && (
                          <div className="text-[10px] font-medium text-[var(--text-muted)] truncate mt-0.5">
                            {e.role}
                          </div>
                        )}
                        <div className="mt-1 text-[9.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Entrada | Saída
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: totalDays }, (_, idx) => {
                  const d = idx + 1;
                  const date = new Date(year, month, d);
                  const dow = date.getDay();
                  const isWeekend = dow === 0 || dow === 6;
                  const weekdayName = date.toLocaleDateString('pt-BR', { weekday: 'long' });

                  return (
                    <tr
                      key={d}
                      className={`border-b border-[var(--border-subtle)] last:border-b-0 ${
                        isWeekend ? 'bg-slate-50/60 dark:bg-slate-900/35' : ''
                      }`}
                    >
                      <td className="font-mono-num sticky left-0 z-10 w-[68px] min-w-[68px] border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-left text-xs font-semibold text-[var(--text-primary)]">
                        {String(d).padStart(2, '0')}/{String(month + 1).padStart(2, '0')}
                      </td>
                      <td
                        className={`sticky left-[68px] z-10 w-[112px] min-w-[112px] border-r border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1.5 text-left text-xs capitalize ${
                          isWeekend
                            ? 'font-semibold text-amber-700 dark:text-amber-400'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {weekdayName}
                      </td>
                      {sectorEmployees.map((e, col) => {
                        const cell = activeCells[`${e.id}-${d}`] || { entry: '', exit: '' };
                        const entryVal = cell.entry ?? cell.value ?? '';
                        const exitVal = cell.exit || '';
                        const statusClass = cellStatusClass(cell);
                        const isSelected =
                          selection &&
                          d >= selection.dayStart &&
                          d <= selection.dayEnd &&
                          col >= selection.colStart &&
                          col <= selection.colEnd;
                        const isFillTarget =
                          fillTargetDays &&
                          fillTargetDays.employeeId === e.id &&
                          fillTargetDays.days.includes(d);

                        return (
                          <td
                            key={`${e.id}-${d}`}
                            data-employee={e.id}
                            data-day={d}
                            data-col={col}
                            className={`border-r border-[var(--border-subtle)] p-1 transition-colors ${statusClass} ${
                              isSelected ? 'scale-range-selected' : ''
                            } ${isFillTarget ? 'scale-fill-target' : ''}`}
                          >
                            <div className="relative flex items-center gap-1 pr-2.5">
                              <input
                                type="text"
                                aria-label={`Entrada ou observação de ${e.name} — dia ${d}`}
                                placeholder="Ent."
                                value={entryVal}
                                onChange={(ev) => handleCellInput(e.id, d, 'entry', ev.target.value)}
                                onBlur={(ev) => handleCellBlur(e.id, d, 'entry', ev.target.value)}
                                onPointerDown={(ev) => startRangeDrag(d, col, ev)}
                                onKeyDown={(ev) => {
                                  if (ev.key === 'Enter') {
                                    ev.preventDefault();
                                    (ev.target as HTMLInputElement).blur();
                                  }
                                }}
                                className="font-mono-num w-1/2 min-w-0 rounded border border-slate-300/80 bg-white/85 px-1 py-1 text-center text-[11px] text-slate-900 focus:border-[#0b3b6e] focus:outline-none dark:border-slate-600/80 dark:bg-slate-900/75 dark:text-slate-100"
                              />
                              <input
                                type="text"
                                aria-label={`Saída de ${e.name} — dia ${d}`}
                                placeholder="Saí."
                                value={exitVal}
                                onChange={(ev) => handleCellInput(e.id, d, 'exit', ev.target.value)}
                                onBlur={(ev) => handleCellBlur(e.id, d, 'exit', ev.target.value)}
                                onPointerDown={(ev) => startRangeDrag(d, col, ev)}
                                onKeyDown={(ev) => {
                                  if (ev.key === 'Enter') {
                                    ev.preventDefault();
                                    (ev.target as HTMLInputElement).blur();
                                  }
                                }}
                                className="font-mono-num w-1/2 min-w-0 rounded border border-slate-300/80 bg-white/85 px-1 py-1 text-center text-[11px] text-slate-900 focus:border-[#0b3b6e] focus:outline-none dark:border-slate-600/80 dark:bg-slate-900/75 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                title="Arraste para baixo para duplicar horários"
                                aria-label={`Duplicar horários de ${e.name} a partir do dia ${d}`}
                                onPointerDown={(ev) => startFillDrag(e.id, d, ev)}
                                className="fill-handle absolute right-0 bottom-0 h-2.5 w-2.5 rounded-[2px] border border-white bg-[#0b3b6e] hover:bg-[#082e57] cursor-crosshair touch-none"
                              />
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="no-print text-xs text-[var(--text-muted)]">
        Dica: digite horários sem dois-pontos (ex.: <code className="font-mono-num">0800</code> vira{' '}
        <code className="font-mono-num">08:00</code>) ou textos como <b>Folga</b>, <b>Férias</b>,{' '}
        <b>Atestado</b> ou <b>Feriado</b> para colorir a célula. Arraste o quadrado azul no canto da
        célula para replicar dias seguintes ou selecione um bloco e pressione <b>Delete</b> para limpar.
      </p>
    </div>
  );
}

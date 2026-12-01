/**
 * Funções puras de domínio trabalhista (CLT), validações e parsing do MCZ RH Control.
 */

export function timeMinutes(v) {
  if (!v || typeof v !== 'string') return 0;
  const parts = v.split(':').map(Number);
  return parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])
    ? parts[0] * 60 + parts[1]
    : 0;
}

export function calcHours(expected, actual) {
  if (!expected || !actual) return 0;
  const a = String(expected).split(':').map(Number);
  const b = String(actual).split(':').map(Number);
  if (a.length !== 2 || b.length !== 2 || a.some(Number.isNaN) || b.some(Number.isNaN)) return 0;
  const bm = a[0] * 60 + a[1];
  let am = b[0] * 60 + b[1];
  if (am < bm) am += 1440;
  return Math.round((am - bm) / 6) / 10;
}

/**
 * Calcula horas e minutos noturnos CLT (22h00 às 05h00, hora reduzida de 52m30s).
 */
export function calcNightShift(entryTime, exitTime) {
  if (!entryTime || !exitTime) return { nightMinutes: 0, nightHours: 0 };
  if (!/^\d{1,2}:\d{2}$/.test(String(entryTime).trim()) || !/^\d{1,2}:\d{2}$/.test(String(exitTime).trim())) {
    return { nightMinutes: 0, nightHours: 0 };
  }
  const start = timeMinutes(entryTime);
  let end = timeMinutes(exitTime);
  if (end <= start) end += 1440;
  const windows = [
    [0, 300],
    [1320, 1740],
    [2760, 3180]
  ];
  let nightMinutes = 0;
  for (const [wStart, wEnd] of windows) {
    nightMinutes += Math.max(0, Math.min(end, wEnd) - Math.max(start, wStart));
  }
  const nightHours = Math.round((nightMinutes / 52.5) * 100) / 100;
  return { nightMinutes, nightHours };
}

/**
 * Calcula atraso de entrada (tolerância de 10 min), saída antecipada,
 * hora extra (considerando virada noturna) e adicional noturno.
 */
export function calcDelayMetrics({ expectedEntry = '', expectedExit = '', actualEntry = '', actualExit = '' }) {
  const expectedEntryMin = timeMinutes(expectedEntry);
  let actualEntryMin = timeMinutes(actualEntry);
  if (actualEntry && expectedEntry && actualEntryMin < expectedEntryMin - 720) {
    actualEntryMin += 1440;
  }
  const entryDiff = actualEntry && expectedEntry ? Math.max(0, actualEntryMin - expectedEntryMin) : 0;

  let expectedExitMinutes = timeMinutes(expectedExit);
  let actualExitMinutes = timeMinutes(actualExit);
  if (expectedEntry && expectedExit && expectedExitMinutes <= expectedEntryMin) {
    expectedExitMinutes += 1440;
    if (actualExit && actualExitMinutes < expectedEntryMin - 120) {
      actualExitMinutes += 1440;
    }
  } else if (actualExit && expectedExit && actualExitMinutes < expectedExitMinutes - 720) {
    actualExitMinutes += 1440;
  }

  const exitEarly =
    actualExit && expectedExit && actualExitMinutes < expectedExitMinutes
      ? expectedExitMinutes - actualExitMinutes
      : 0;
  const overtimeMinutes =
    actualExit && expectedExit && actualExitMinutes > expectedExitMinutes
      ? actualExitMinutes - expectedExitMinutes
      : 0;
  const entryLate = entryDiff > 10 ? entryDiff : 0;
  const { nightMinutes, nightHours } = calcNightShift(
    actualEntry || expectedEntry,
    actualExit || expectedExit
  );

  return {
    entryLate,
    exitEarly,
    overtimeMinutes,
    nightMinutes,
    nightHours
  };
}

export function parseJsonArray(raw, fallback = []) {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function normalizeCpfDigits(cpf) {
  return String(cpf || '').replace(/\D/g, '');
}

export function isValidCPF(cpf) {
  const digits = normalizeCpfDigits(cpf);
  if (!digits) return true;
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
  let rev = (sum * 10) % 11;
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== Number(digits[9])) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
  rev = (sum * 10) % 11;
  if (rev === 10 || rev === 11) rev = 0;
  return rev === Number(digits[10]);
}

export function getScheduleSectorId(scheduleKey) {
  const match = String(scheduleKey || '').match(/^\d{4}-\d{2}-(.+)$/);
  return match ? match[1] : '';
}

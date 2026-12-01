import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcDelayMetrics,
  calcHours,
  calcNightShift,
  getScheduleSectorId,
  isValidCPF,
  normalizeCpfDigits
} from '../utils/domain.js';

describe('Domain rules — CPF', () => {
  it('aceita CPF vazio (campo opcional) e valida dígitos verificadores', () => {
    assert.equal(isValidCPF(''), true);
    assert.equal(isValidCPF('529.982.247-25'), true);
    assert.equal(isValidCPF('529.982.247-26'), false);
    assert.equal(isValidCPF('111.111.111-11'), false);
    assert.equal(isValidCPF('12345'), false);
    assert.equal(normalizeCpfDigits('529.982.247-25'), '52998224725');
  });
});

describe('Domain rules — Adicional Noturno CLT (52m30s)', () => {
  it('retorna zero para jornada diurna', () => {
    assert.deepEqual(calcNightShift('08:00', '17:00'), { nightMinutes: 0, nightHours: 0 });
  });

  it('calcula 8 horas noturnas reduzidas para turno completo 22:00 às 05:00 (420 min / 52.5)', () => {
    assert.deepEqual(calcNightShift('22:00', '05:00'), { nightMinutes: 420, nightHours: 8 });
  });

  it('calcula turno misto atravessando a meia-noite (19:00 às 03:00)', () => {
    assert.deepEqual(calcNightShift('19:00', '03:00'), { nightMinutes: 300, nightHours: 5.71 });
  });

  it('calcula turno iniciado na madrugada (00:00 às 06:00)', () => {
    assert.deepEqual(calcNightShift('00:00', '06:00'), { nightMinutes: 300, nightHours: 5.71 });
  });
});

describe('Domain rules — Atrasos, Saída Antecipada e Hora Extra', () => {
  it('aplica tolerância de 10 minutos na entrada', () => {
    const onTime = calcDelayMetrics({
      expectedEntry: '08:00',
      expectedExit: '17:00',
      actualEntry: '08:10',
      actualExit: '17:00'
    });
    assert.equal(onTime.entryLate, 0);

    const late = calcDelayMetrics({
      expectedEntry: '08:00',
      expectedExit: '17:00',
      actualEntry: '08:15',
      actualExit: '17:00'
    });
    assert.equal(late.entryLate, 15);
  });

  it('identifica saída antecipada e hora extra em turno diurno', () => {
    const early = calcDelayMetrics({
      expectedEntry: '08:00',
      expectedExit: '17:00',
      actualEntry: '08:00',
      actualExit: '16:30'
    });
    assert.equal(early.exitEarly, 30);
    assert.equal(early.overtimeMinutes, 0);

    const extra = calcDelayMetrics({
      expectedEntry: '08:00',
      expectedExit: '17:00',
      actualEntry: '08:00',
      actualExit: '18:30'
    });
    assert.equal(extra.exitEarly, 0);
    assert.equal(extra.overtimeMinutes, 90);
  });

  it('calcula hora extra e adicional noturno corretamente em virada de turno', () => {
    const overnight = calcDelayMetrics({
      expectedEntry: '22:00',
      expectedExit: '05:00',
      actualEntry: '22:00',
      actualExit: '06:00'
    });
    assert.equal(overnight.overtimeMinutes, 60);
    assert.equal(overnight.nightMinutes, 420);
    assert.equal(overnight.nightHours, 8);
  });
});

describe('Domain rules — Utilitários de hora e escala', () => {
  it('calcula diferença de horas incluindo virada noturna', () => {
    assert.equal(calcHours('16:00', '18:30'), 2.5);
    assert.equal(calcHours('23:00', '01:00'), 2);
  });

  it('extrai sectorId da chave de escala mensal', () => {
    assert.equal(getScheduleSectorId('2026-11-s4'), 's4');
    assert.equal(getScheduleSectorId('invalido'), '');
  });
});

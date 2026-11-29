import { describe, expect, it } from 'vitest';
import { bedInTime, fromMin, hm, napMinutes, nightMinutes, pctBySleep, sleepWeek } from '../src/lib/sleep';
import type { DayLog } from '../src/lib/types';

const log = (bed?: string, wake?: string, naps: { at: string; min: number }[] = []): DayLog => ({ core: {}, extra: {}, sleep: { ...(bed ? { bed } : {}), ...(wake ? { wake } : {}), ...(naps.length ? { naps } : {}) } });

describe('Mi sueño', () => {
  it('cuenta la noche aunque pase la medianoche', () => {
    expect(nightMinutes(log('23:40', '06:05').sleep)).toBe(6 * 60 + 25);
    expect(nightMinutes(log('00:40', '06:05').sleep)).toBe(5 * 60 + 25);
    expect(nightMinutes(log('02:00', '06:00').sleep)).toBe(240);
    expect(nightMinutes(log('23:00').sleep)).toBeNull();
    expect(nightMinutes(log('06:30', '06:00').sleep)).toBeNull();
    expect(napMinutes(log(undefined, undefined, [{ at: '14:00', min: 20 }, { at: '17:00', min: 10 }]).sleep)).toBe(30);
    expect(hm(325)).toBe('5 h 25 min');
    expect(fromMin(-20)).toBe('23:40');
  });

  it('«Dormir» se cumple si te fuiste a la cama hasta las 00:00', () => {
    expect(bedInTime('22:30')).toBe(true);
    expect(bedInTime('23:59')).toBe(true);
    expect(bedInTime('00:00')).toBe(true);
    expect(bedInTime('00:30')).toBe(false);
    expect(bedInTime('01:00')).toBe(false);
  });

  it('la semana: promedio, lo que te faltó para 7 h, siestas y hora promedio de dormir', () => {
    const days: Record<string, DayLog> = {
      '2026-11-23': log('23:00', '06:00'),
      '2026-11-24': log('00:00', '06:00', [{ at: '14:00', min: 20 }]),
      '2026-11-25': log('01:00', '06:00'),
      '2026-11-20': log('20:00', '08:00'),
    };
    const w = sleepWeek(days, '2026-11-27');
    expect(w).toMatchObject({ nights: 3, avg: 360, debt: 0 + 60 + 120, naps: 20, bedAvg: '00:00' });
    expect(w.list).toHaveLength(7);
    expect(w.list.find((x) => x.date === '2026-11-25')).toEqual({ date: '2026-11-25', min: 300, nap: 0 });
  });

  it('tu % según cuánto dormiste, solo con al menos 3 días de cada lado', () => {
    const days: Record<string, DayLog> = {};
    const pct: Record<string, number> = {};
    ['2026-11-01', '2026-11-02', '2026-11-03'].forEach((d) => ((days[d] = log('23:00', '06:00')), (pct[d] = 90)));
    ['2026-11-04', '2026-11-05'].forEach((d) => ((days[d] = log('01:30', '06:00')), (pct[d] = 40)));
    expect(pctBySleep(days, '2026-11-01', '2026-11-07', (d) => pct[d] ?? 0)).toBeNull();
    days['2026-11-06'] = log('02:00', '06:00');
    pct['2026-11-06'] = 55;
    expect(pctBySleep(days, '2026-11-01', '2026-11-07', (d) => pct[d] ?? 0)).toEqual({ rested: 90, tired: 45, nRested: 3, nTired: 3 });
  });
});

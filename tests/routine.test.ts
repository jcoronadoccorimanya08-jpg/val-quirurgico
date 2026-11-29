import { describe, expect, it } from 'vitest';
import { MORNING_GUIDE } from '../src/lib/config';
import { clockOf, currentStep, plannedMinutes, routineHistory, summarize } from '../src/lib/routine';
import type { RoutineRun } from '../src/lib/types';

const at = (date: string, hhmm: string, sec = 0) => new Date(`${date}T${hhmm}:${String(sec).padStart(2, '0')}-04:00`).getTime();

describe('rutina guiada', () => {
  it('3 pasos de la mañana: unos 31 minutos', () => {
    expect(plannedMinutes(MORNING_GUIDE)).toBe(31);
    expect(MORNING_GUIDE.steps[0]).toMatchObject({ name: 'Tender la cama y ducha', min: 10, alt: 'Solo cara y aseo' });
  });

  it('va un paso a la vez y al terminar dice cuánto tardaste, de qué hora a qué hora', () => {
    const d = '2026-11-28';
    const run: RoutineRun = { start: at(d, '06:04'), done: [at(d, '06:13')] };
    expect(currentStep(undefined, MORNING_GUIDE)).toBe(0);
    expect(currentStep(run, MORNING_GUIDE)).toBe(1);
    expect(summarize(run, MORNING_GUIDE)).toBeNull();
    const done: RoutineRun = { start: at(d, '06:04'), done: [at(d, '06:13'), at(d, '06:31'), at(d, '06:35')], alt: [0], end: at(d, '06:35') };
    expect(currentStep(done, MORNING_GUIDE)).toBeNull();
    const s = summarize(done, MORNING_GUIDE)!;
    expect(s).toMatchObject({ total: 31, planned: 31, from: '06:04', to: '06:35', late: 4 });
    expect(s.steps).toEqual([
      { name: 'Solo cara y aseo', planned: 10, real: 9, alt: true },
      { name: 'Desayuno', planned: 15, real: 18, alt: false },
      { name: 'Agradecimiento y afirmaciones', planned: 6, real: 4, alt: false },
    ]);
    expect(clockOf(at(d, '23:15'))).toBe('23:15');
  });

  it('el historial muestra solo las rutinas terminadas', () => {
    const d1 = '2026-11-27';
    const d2 = '2026-11-28';
    const days = {
      [d1]: { core: {}, extra: {}, routines: { rutina: { start: at(d1, '05:58'), done: [at(d1, '06:05'), at(d1, '06:20'), at(d1, '06:26')], end: at(d1, '06:26') } } },
      [d2]: { core: {}, extra: {}, routines: { rutina: { start: at(d2, '06:10'), done: [] } } },
    };
    const h = routineHistory(days, 'rutina', MORNING_GUIDE, d2);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ date: d1, sum: { from: '05:58', total: 28, late: -2 } });
  });
});

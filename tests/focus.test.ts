import { describe, expect, it } from 'vitest';
import { focusMarks, marksText, parseFocusDays, type FocusDays } from '../src/lib/focus';
import { initialState } from '../src/lib/store';

const day = (m: number, a: Partial<FocusDays[string]['a']> = {}, nap: { at: string; min: number }[] = []) => ({ m, meta: false, a: { lec: 0, lecU: 0, gym: 0, med: 0, anki: 0, ...a }, nap });

describe('Focus Flow → Val Q', () => {
  it('lee solo números y fechas válidas (también lo de la 1.2, sin actividades)', () => {
    expect(parseFocusDays('{"v":1,"days":{"2026-11-26":{"m":30,"meta":false},"x":{"m":5},"2026-11-25":{"m":"a"}}}')).toEqual({ '2026-11-26': day(30) });
    expect(parseFocusDays('basura')).toEqual({});
    const full = parseFocusDays(JSON.stringify({ v: 1, days: { '2026-11-27': { m: 50, meta: true, a: { lec: 30, gym: 45, raro: 9 }, nap: [{ at: '14:05', min: 20 }, { at: 'mal', min: 3 }] } } }));
    expect(full['2026-11-27']).toEqual({ m: 50, meta: true, a: { lec: 30, lecU: 0, gym: 45, med: 0, anki: 0 }, nap: [{ at: '14:05', min: 20 }] });
  });

  it('marca el Bloque profundo con 25 min o más, sin repetir ni pisar (como en la 3.10)', () => {
    const s = initialState('2026-11-20', null);
    const days: FocusDays = { '2026-11-25': day(25), '2026-11-26': day(10), '2026-11-27': day(120), '2026-11-10': day(300) };
    const dates = (st: typeof s) => focusMarks(st, days, '2026-11-27').marks.filter((m) => m.habit === 'estudio').map((m) => m.date);
    expect(dates(s)).toEqual(['2026-11-25', '2026-11-27']);
    expect(dates({ ...s, days: { '2026-11-25': { core: { estudio: true }, extra: {} } } })).toEqual(['2026-11-27']);
    // Lo anotado por la 3.10 (solo la fecha) también cuenta.
    expect(dates({ ...s, settings: { ...s.settings, focusApplied: ['2026-11-27'] } })).toEqual(['2026-11-25']);
  });

  it('marca Lectura, Gym, Lectura de la U, Meditar y Anki desde su mínimo, y las siestas', () => {
    const s = initialState('2026-11-20', null);
    const days: FocusDays = {
      '2026-11-27': day(0, { lec: 15, lecU: 20, gym: 20, med: 10, anki: 9 }, [{ at: '14:05', min: 20 }]),
      '2026-11-26': day(0, { lec: 14, gym: 19, med: 9, anki: 10 }),
    };
    const { marks, naps } = focusMarks(s, days, '2026-11-27');
    expect(marks.map((m) => `${m.date}:${m.habit}`).sort()).toEqual(['2026-11-26:anki', '2026-11-27:gym', '2026-11-27:lectura', '2026-11-27:lectura30', '2026-11-27:meditar']);
    expect(marks.find((m) => m.habit === 'gym')).toMatchObject({ kind: 'core', key: '2026-11-27:gym' });
    expect(marks.find((m) => m.habit === 'lectura')).toMatchObject({ kind: 'extra' });
    expect(naps).toEqual([{ date: '2026-11-27', at: '14:05', min: 20, key: '2026-11-27:nap:14:05' }]);
    expect(marksText(marks.filter((m) => m.date === '2026-11-27' && m.kind === 'core'))).toBe('Lectura y Gym');
  });

  it('en modo examen la lectura de la U también vale para la Lectura del núcleo', () => {
    const s = initialState('2026-11-20', null);
    const exam = { ...s, settings: { ...s.settings, exam: { from: '2026-11-20', to: '2026-12-20' } } };
    const normal = { ...s, settings: { ...s.settings, exam: null } };
    const days: FocusDays = { '2026-11-27': day(0, { lec: 5, lecU: 12 }) };
    expect(focusMarks(exam, days, '2026-11-27').marks.map((m) => m.habit)).toContain('lectura30');
    expect(focusMarks(normal, days, '2026-11-27').marks.map((m) => m.habit)).not.toContain('lectura30');
  });

  it('lo que quitaste a mano no vuelve, y una siesta que ya está no se repite', () => {
    const s = initialState('2026-11-20', null);
    const days: FocusDays = { '2026-11-27': day(0, { gym: 60 }, [{ at: '14:05', min: 20 }]) };
    const applied = { ...s, settings: { ...s.settings, focusApplied: ['2026-11-27:gym'] }, days: { '2026-11-27': { core: {}, extra: {}, sleep: { naps: [{ at: '14:05', min: 25 }] } } } };
    expect(focusMarks(applied, days, '2026-11-27')).toEqual({ marks: [], naps: [] });
  });
});

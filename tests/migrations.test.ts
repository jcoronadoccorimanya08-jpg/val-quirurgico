import { describe, expect, it } from 'vitest';
import { DEFAULT_CORE, DEFAULT_EXTRAS, MORNING_GUIDE, NIGHT_HABIT, READING_CORE } from '../src/lib/config';
import { countedHabits, dayPct, isWon, weights, wonStreak } from '../src/lib/engine';
import { addNightRoutine, addReadingToCore, applyMigrations, clarity311 } from '../src/lib/migrations';
import { sanitizeState } from '../src/lib/sanitize';
import { initialState } from '../src/lib/store';
import type { AppState } from '../src/lib/types';

const START = '2026-11-09';

/** Como estaban tus datos antes: núcleo de 4 y 7 secundarios. */
function oldState(): AppState {
  const st = initialState(START, null);
  st.settings.core = st.settings.core.filter((h) => h.id !== READING_CORE.id);
  st.settings.extras = st.settings.extras.filter((h) => h.id !== NIGHT_HABIT.id);
  return st;
}

/** Como estaban tus datos en la 3.10 (con los textos de antes). */
function state310(): AppState {
  const st = initialState(START, null);
  st.settings.applied = [READING_CORE.id];
  st.settings.extras = st.settings.extras.filter((h) => h.id !== NIGHT_HABIT.id).map((h) => (h.id === 'lectura' ? { ...h, name: 'Lectura de la U (cualquier tema)' } : h));
  st.settings.core = st.settings.core.map((h) => {
    if (h.id === 'sueno') return { ...h, name: 'Dormir 23:00 – 6:00', min: 'Día malo: acostarte antes de las 00:00 y dormir 7 h.' };
    if (h.id === 'lectura30') return { ...h, name: 'Lectura 30 min', min: 'Día malo: 15 minutos.', since: '2026-11-10' };
    if (h.id === 'rutina') {
      const { guide: _g, ...rest } = h;
      void _g;
      return { ...rest, steps: ['Levantarte y tender la cama', 'Aseo y uniforme (ducha de 5 min; cara, dientes y barba)', 'Cocinar y comer tu desayuno', 'Agradecimiento y afirmaciones en el camino'] };
    }
    return h;
  });
  return st;
}

const CORE4 = Object.fromEntries(DEFAULT_CORE.filter((h) => h.id !== READING_CORE.id).map((h) => [h.id, true]));
const EXTRA = { [DEFAULT_EXTRAS[0]!.id]: true };

describe('lectura 30 min entra al núcleo', () => {
  it('cuenta desde hoy, con el mismo peso; tus días pasados no cambian', () => {
    const st = oldState();
    st.days['2026-11-09'] = { core: CORE4, extra: EXTRA };
    const before = Math.round(dayPct(st.settings, st.days, '2026-11-09'));
    const next = addReadingToCore(st, '2026-11-10');
    const reading = next.settings.core.find((h) => h.id === READING_CORE.id)!;
    expect(next.settings.core).toHaveLength(5);
    expect(reading).toMatchObject({ name: READING_CORE.name, min: READING_CORE.min, since: '2026-11-10' });
    expect(next.settings.applied).toEqual([READING_CORE.id]);
    // Ayer: igual que antes (4 del núcleo, 15 % c/u). Hoy: 5 del núcleo, 12 % c/u.
    expect(Math.round(dayPct(next.settings, next.days, '2026-11-09'))).toBe(before);
    expect(isWon(next.settings, next.days, '2026-11-09')).toBe(true);
    expect(weights(next.settings, '2026-11-09').core).toBe(15);
    expect(weights(next.settings, '2026-11-10').core).toBe(12);
    expect(countedHabits(next.settings, '2026-11-10').core.map((h) => h.id)).toContain(READING_CORE.id);
    expect(wonStreak(next.settings, next.days, '2026-11-10')).toBe(1);
  });

  it('si hoy ya ganaste el día, empieza mañana para no quitártelo', () => {
    const st = oldState();
    st.days['2026-11-10'] = { core: CORE4, extra: EXTRA };
    expect(isWon(st.settings, st.days, '2026-11-10')).toBe(true);
    const next = addReadingToCore(st, '2026-11-10');
    expect(next.settings.core.at(-1)!.since).toBe('2026-11-11');
    expect(isWon(next.settings, next.days, '2026-11-10')).toBe(true);
  });

  it('en el viaje también cuenta', () => {
    const st = oldState();
    st.settings.trip = { from: '2026-12-22', to: '2027-02-15', habits: ['sueno', 'rutina', 'gym'], dayGoal: 60 };
    const next = addReadingToCore(st, '2026-11-10');
    expect(next.settings.trip!.habits).toEqual(['sueno', 'rutina', 'gym', READING_CORE.id]);
    expect(countedHabits(next.settings, '2026-12-25').core.map((h) => h.id)).toEqual(['sueno', 'rutina', 'gym', READING_CORE.id]);
  });

  it('una sola vez: no se repite ni vuelve si después la quitas', () => {
    const st = oldState();
    const once = applyMigrations(st, '2026-11-10');
    expect(applyMigrations(once, '2026-11-12')).toBe(once);
    const removed = { ...once, settings: { ...once.settings, core: once.settings.core.filter((h) => h.id !== READING_CORE.id) } };
    expect(applyMigrations(removed, '2026-11-12')).toBe(removed);
    // Un ciclo nuevo ya la trae: solo se anota como aplicada.
    const fresh = initialState(START, null);
    const done = applyMigrations(fresh, '2026-11-10');
    // 3.15: 13 que valen igual + 5 del fin de semana.
    expect(done.settings.core).toHaveLength(18);
    expect(done.settings.extras).toHaveLength(0);
    expect(done.settings.applied).toEqual([READING_CORE.id, 'claro-3-11', 'rutina-noche', 'estrellas-3-13', 'nucleo-3-14', 'plan-3-15']);
    expect([...done.settings.core, ...done.settings.extras].filter((h) => h.id === NIGHT_HABIT.id)).toHaveLength(1);
  });

  it('antes del ciclo cuenta desde el primer día', () => {
    const next = addReadingToCore(oldState(), '2026-11-08');
    expect(next.settings.core.at(-1)!.since).toBeUndefined();
  });

  it('el respaldo guarda la fecha de inicio y lo ya aplicado', () => {
    const next = addReadingToCore(oldState(), '2026-11-10');
    const back = sanitizeState(JSON.parse(JSON.stringify(next)))!;
    expect(back.settings.core.at(-1)!.since).toBe('2026-11-10');
    expect(back.settings.applied).toEqual([READING_CORE.id]);
  });
});

describe('3.11: lo que se contradecía queda claro y llega la rutina de la noche', () => {
  it('cambia los textos de lectura y dormir y pasa la rutina a 3 pasos guiados', () => {
    const next = clarity311(state310());
    const core = Object.fromEntries(next.settings.core.map((h) => [h.id, h]));
    expect(core.lectura30).toMatchObject({ name: 'Lectura 30 min (libro tuyo, no de la U)', min: 'Día malo: 15 minutos. En modo examen vale leer de la U.', since: '2026-11-10' });
    expect(core.sueno).toMatchObject({ name: 'Dormir: a la cama a las 23:00' });
    expect(core.sueno!.min).toContain('antes de las 00:00');
    expect(core.rutina!.guide).toEqual(MORNING_GUIDE);
    expect(core.rutina!.steps).toEqual(['Tender la cama y ducha, 10 min (o solo cara y aseo)', 'Desayuno, 15 min', 'Agradecimiento y afirmaciones, 6 min']);
    expect(next.settings.extras.find((h) => h.id === 'lectura')!.name).toBe('Lectura de la U 15 min');
    expect(clarity311(next)).toBe(next);
  });

  it('lo que cambiaste a mano no se toca', () => {
    const st = state310();
    st.settings.core = st.settings.core.map((h) => (h.id === 'sueno' ? { ...h, name: 'Dormir 22:30' } : h));
    expect(clarity311(st).settings.core.find((h) => h.id === 'sueno')!.name).toBe('Dormir 22:30');
  });

  it('la rutina de la noche cuenta desde hoy (o mañana si hoy ya ganaste), sin cambiar tus días pasados', () => {
    const st = state310();
    const CORE5 = Object.fromEntries(st.settings.core.map((h) => [h.id, true]));
    st.days['2026-11-20'] = { core: CORE5, extra: {} };
    const before = dayPct(st.settings, st.days, '2026-11-20');
    const next = addNightRoutine(st, '2026-11-21');
    expect(next.settings.extras.at(-1)).toMatchObject({ id: 'noche', since: '2026-11-21' });
    expect(dayPct(next.settings, next.days, '2026-11-20')).toBe(before);
    next.days['2026-11-21'] = { core: CORE5, extra: { anki: true } };
    const won = addNightRoutine({ ...st, days: { ...st.days, '2026-11-21': { core: CORE5, extra: { anki: true } } } }, '2026-11-21');
    expect(won.settings.extras.at(-1)!.since).toBe('2026-11-22');
    expect(addNightRoutine(next, '2026-11-25')).toBe(next);
  });
});

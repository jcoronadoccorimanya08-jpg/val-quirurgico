import { describe, expect, it } from 'vitest';
import { keepNewFields } from '../src/lib/compat';
import { AWAY_DAYS, CORE_WEIGHT_314, NIGHT_GUIDE, NIGHT_STEPS_313, READING_GUIDE, READING_NAME, READING_NAME_311, RESTART_GOAL, WEEKEND_HABITS, guideSteps } from '../src/lib/config';
import { addDays, rangeDates } from '../src/lib/dates';
import { backDays, countedHabits, goalOn, habitOnDay, isDone, isWon, planOn, weights, type Days } from '../src/lib/engine';
import { applyMigrations, changeFrom, keepPastPlan, nucleo314 } from '../src/lib/migrations';
import { sanitizeState } from '../src/lib/sanitize';
import { initialState } from '../src/lib/store';
import type { AppState, Habit } from '../src/lib/types';

// 2026-11-09 es lunes; 2026-11-14, sábado; 2026-11-15, domingo.
const START = '2026-11-09';
const MONDAY = '2026-11-16';
const SATURDAY = '2026-11-14';
const SUNDAY = '2026-11-15';

/** Alguien que tenía la 3.13: núcleo de 5, la rutina de la noche vieja como secundario y su aviso a las 23:00. */
function user313(): AppState {
  const st = initialState(START, null);
  const s = st.settings;
  s.applied = ['lectura30', 'claro-3-11', 'rutina-noche', 'estrellas-3-13'];
  s.core = s.core.map((h) => (h.id === 'lectura30' ? { ...h, name: READING_NAME_311, guide: undefined } : h));
  const oldNight = { at: '22:30', steps: NIGHT_STEPS_313.map((name) => ({ name, min: 5 })) };
  s.extras = s.extras.map((h) => (h.id === 'noche' ? { ...h, guide: oldNight, steps: guideSteps(oldNight) } : h));
  s.avisos = { manana: '06:05', noche: '23:00', cama: '23:30' };
  return st;
}

/** Ganar un día con el plan de la 3.13: todo el núcleo y un secundario (60 % + 5 %). */
function win313(st: AppState, dates: string[]): Days {
  const core = Object.fromEntries(st.settings.core.map((h) => [h.id, true]));
  for (const d of dates) st.days[d] = { core, extra: { [st.settings.extras[0]!.id]: true } };
  return st.days;
}

const ids = (list: Habit[]) => list.map((h) => h.id);

describe('3.14: el núcleo nuevo', () => {
  it('Anki, Meditar, Diario y la rutina de la noche pasan al núcleo; lo del fin de semana entra; Atrium, ajedrez y sudoku siguen como secundarios', () => {
    const next = nucleo314(user313(), '2026-11-12');
    const s = next.settings;
    expect(ids(s.core)).toEqual(['sueno', 'rutina', 'gym', 'estudio', 'lectura30', 'anki', 'meditar', 'diario', 'noche', ...ids(WEEKEND_HABITS)]);
    expect(ids(s.extras)).toEqual(['atrium', 'ajedrez', 'sudoku']);
    expect(ids(s.vacation)).toContain('lectura');
    expect(s.coreWeight).toBe(CORE_WEIGHT_314);
    expect(s.applied).toContain('nucleo-3-14');
    // Una sola lectura, con cronómetro de 30 min.
    expect(s.core.find((h) => h.id === 'lectura30')).toMatchObject({ name: READING_NAME, guide: READING_GUIDE });
    // La rutina de la noche nueva (sin «celular a cargar») y su aviso a las 22:00.
    const night = s.core.find((h) => h.id === 'noche')!;
    expect(night.guide).toEqual(NIGHT_GUIDE);
    expect(night.guide!.steps.map((x) => [x.name, x.min])).toEqual([
      ['Pendientes: decirlos o ponerlos en el calendario', 10],
      ['Mochila y ropa lista', 10],
      ['Repasar una materia', 15],
    ]);
    expect(JSON.stringify(night)).not.toContain('Celular');
    expect(s.avisos).toEqual({ manana: '06:05', noche: '22:00', cama: '23:30' });
    // Una sola vez.
    expect(nucleo314(next, '2026-11-13')).toBe(next);
  });

  it('lo que cambiaste a mano no se toca: tu rutina de la noche, tu aviso y un hábito de fin de semana que ya tenías', () => {
    const st = user313();
    const mine = { at: '21:45', steps: [{ name: 'Mi paso', min: 20 }] };
    st.settings.extras = st.settings.extras.map((h) => (h.id === 'noche' ? { ...h, guide: mine, steps: guideSteps(mine) } : h));
    st.settings.extras.push({ id: 'ropa', name: 'Lavar ropa (mío)' });
    st.settings.avisos = { manana: '06:05', noche: '21:30', cama: null };
    const s = nucleo314(st, '2026-11-12').settings;
    expect(s.core.find((h) => h.id === 'noche')!.guide).toEqual(mine);
    expect([...s.core, ...s.extras].filter((h) => h.id === 'ropa')).toHaveLength(1);
    expect(s.avisos).toEqual({ manana: '06:05', noche: '21:30', cama: null });
  });

  it('tus días pasados se calculan como eran: lo ganado no se pierde y hoy ganado tampoco', () => {
    const st = user313();
    win313(st, rangeDates(START, '2026-11-11'));
    const next = nucleo314(st, '2026-11-12');
    for (const d of rangeDates(START, '2026-11-11')) expect(isWon(next.settings, next.days, d)).toBe(true);
    // Sin el plan guardado esos días habrían perdido (5 de 9 del núcleo nuevo no llega al 65 %).
    expect(isWon({ ...next.settings, plans: undefined }, next.days, '2026-11-10')).toBe(false);
    expect(planOn(next.settings, '2026-11-11').coreWeight).toBe(60);
    expect(planOn(next.settings, '2026-11-12').coreWeight).toBe(CORE_WEIGHT_314);

    // Si hoy ya lo ganaste, el cambio vale desde mañana.
    const won = user313();
    win313(won, rangeDates(START, '2026-11-12'));
    expect(changeFrom(won.settings, won.days, '2026-11-12')).toBe('2026-11-13');
    const after = nucleo314(won, '2026-11-12');
    expect(isWon(after.settings, after.days, '2026-11-12')).toBe(true);
    expect(planOn(after.settings, '2026-11-13').coreWeight).toBe(CORE_WEIGHT_314);
  });

  it('antes de empezar el ciclo no hace falta guardar nada; cada cambio guarda un plan solo una vez por día', () => {
    const st = user313();
    expect(keepPastPlan(st.settings, st.days, '2026-11-08')).toBe(st.settings);
    const once = keepPastPlan(st.settings, st.days, '2026-11-12');
    expect(once.plans).toHaveLength(1);
    expect(keepPastPlan(once, st.days, '2026-11-12')).toBe(once);
  });

  it('un hábito que pasó al núcleo cuenta aunque se haya marcado cuando era secundario', () => {
    const days: Days = { [MONDAY]: { core: {}, extra: { anki: true } } };
    expect(isDone(days, MONDAY, 'core', 'anki')).toBe(true);
    expect(isDone(days, MONDAY, 'core', 'meditar')).toBe(false);
  });
});

/** Un estado nuevo como quedaba en la 3.14 (sin el plan de la 3.15). */
function fresh314(): AppState {
  const st = initialState(START, null);
  st.settings.applied = ['plan-3-15'];
  return applyMigrations(st, START);
}

describe('3.14: hábitos de fin de semana', () => {
  const s = fresh314().settings;

  it('el sábado y el domingo aparecen los suyos; entre semana, ninguno', () => {
    const sat = ids(countedHabits(s, SATURDAY).core);
    const sun = ids(countedHabits(s, SUNDAY).core);
    const mon = ids(countedHabits(s, MONDAY).core);
    expect(sat).toEqual(expect.arrayContaining(['ropa', 'cuarto', 'estantes', 'cuadernos', 'aseo']));
    expect(sat).not.toContain('compras');
    expect(sun).toContain('compras');
    expect(sun).not.toContain('ropa');
    expect(mon).toHaveLength(9);
    expect(WEEKEND_HABITS.every((h) => !habitOnDay(h, MONDAY))).toBe(true);
  });

  it('pesan como un hábito más del núcleo (el núcleo vale 85 %)', () => {
    expect(weights(s, MONDAY).core).toBeCloseTo(85 / 9);
    expect(weights(s, SATURDAY).core).toBeCloseTo(85 / 14);
    expect(weights(s, SUNDAY).core).toBeCloseTo(85 / 10);
    expect(weights(s, MONDAY).extra).toBeCloseTo(15 / 3);
  });

  it('un lunes se gana con 7 del núcleo, aunque no hayas hecho lo del sábado', () => {
    const core = Object.fromEntries(['sueno', 'rutina', 'gym', 'estudio', 'lectura30', 'anki', 'meditar'].map((id) => [id, true]));
    const days: Days = { [MONDAY]: { core, extra: {} } };
    expect(isWon(s, days, MONDAY)).toBe(true);
  });
});

describe('3.14: modo «volver»', () => {
  const base = () => {
    const st = applyMigrations(initialState(START, null), START);
    st.days[START] = { core: { sueno: true }, extra: {} };
    return st;
  };

  it(`después de ${AWAY_DAYS} días sin marcar te recibe una vez`, () => {
    const st = base();
    expect(backDays(st.settings, st.days, addDays(START, AWAY_DAYS))).toBe(0);
    expect(backDays(st.settings, st.days, addDays(START, AWAY_DAYS + 1))).toBe(AWAY_DAYS);
    // «Seguir normal»: no vuelve a salir por esta ausencia.
    const today = addDays(START, AWAY_DAYS + 1);
    const seen = { ...st.settings, backSeen: today };
    expect(backDays(seen, st.days, addDays(today, 1))).toBe(0);
    // Si vuelves a marcar y otra vez te vas 3 días, sí sale.
    st.days[addDays(today, 1)] = { core: { gym: true }, extra: {} };
    expect(backDays(seen, st.days, addDays(today, 5))).toBe(AWAY_DAYS);
  });

  it(`la semana de reinicio baja la meta a ${RESTART_GOAL} % y después vuelve la de siempre`, () => {
    const st = base();
    const from = '2026-11-13';
    const s = { ...st.settings, restart: { from, to: addDays(from, 6), dayGoal: RESTART_GOAL }, backSeen: from };
    expect(goalOn(s, from)).toBe(RESTART_GOAL);
    expect(goalOn(s, addDays(from, 6))).toBe(RESTART_GOAL);
    expect(goalOn(s, addDays(from, 7))).toBe(s.dayGoal);
    expect(backDays(s, st.days, addDays(from, 2))).toBe(0);
  });
});

describe('3.14: se guarda y se sincroniza', () => {
  it('se validan los días de la semana, los planes, el reinicio y el gran premio reclamado', () => {
    const st = nucleo314(user313(), '2026-11-12');
    st.settings.restart = { from: '2026-11-13', to: '2026-11-19', dayGoal: 40 };
    st.settings.backSeen = '2026-11-13';
    st.settings.grand = { name: 'Gran premio', weeks: 9, claimedAt: '2027-01-30T12:00:00.000Z' };
    st.settings.extras.push({ id: 'raro', name: 'Raro', days: [7, -1, 3, 3, 1.5] as number[] }, { id: 'todos', name: 'Todos', days: [0, 1, 2, 3, 4, 5, 6] });
    const back = sanitizeState(JSON.parse(JSON.stringify(st)))!;
    expect(back.settings.core.find((h) => h.id === 'compras')!.days).toEqual([0]);
    expect(back.settings.extras.find((h) => h.id === 'raro')!.days).toEqual([3]);
    expect(back.settings.extras.find((h) => h.id === 'todos')!.days).toBeUndefined();
    expect(back.settings.plans).toEqual(st.settings.plans);
    expect(back.settings.restart).toEqual(st.settings.restart);
    expect(back.settings.backSeen).toBe('2026-11-13');
    expect(back.settings.grand?.claimedAt).toBe('2027-01-30T12:00:00.000Z');
    expect(back.settings.core.find((h) => h.id === 'lectura30')!.guide).toEqual(READING_GUIDE);
    // Terminada (null) se queda terminada.
    expect(sanitizeState(JSON.parse(JSON.stringify({ ...st, settings: { ...st.settings, restart: null } })))!.settings.restart).toBeNull();
  });

  it('si la tablet todavía tiene la 3.13, lo nuevo se recupera de lo que había aquí', () => {
    const local = nucleo314(user313(), '2026-11-12');
    local.settings.restart = { from: '2026-11-13', to: '2026-11-19', dayGoal: 40 };
    local.settings.backSeen = '2026-11-13';
    local.settings.grand = { name: 'Gran premio', weeks: 9, claimedAt: '2027-01-30T12:00:00.000Z' };
    const remote = structuredClone(local);
    delete remote.settings.plans;
    delete remote.settings.restart;
    delete remote.settings.backSeen;
    remote.settings.grand = { name: 'Gran premio', weeks: 9 };
    remote.settings.core = remote.settings.core.map(({ days: _d, ...h }) => h);
    const fixed = keepNewFields(remote, local);
    expect(fixed.settings.plans).toEqual(local.settings.plans);
    expect(fixed.settings.restart).toEqual(local.settings.restart);
    expect(fixed.settings.backSeen).toBe('2026-11-13');
    expect(fixed.settings.grand?.claimedAt).toBe('2027-01-30T12:00:00.000Z');
    expect(fixed.settings.core.find((h) => h.id === 'ropa')!.days).toEqual([6]);
  });
});

import { describe, expect, it } from 'vitest';
import { keepNewFields } from '../src/lib/compat';
import { GOAL_315, GOAL_MAX, SICK_ITEMS, SICK_ITEMS_314, TRIP_WASH, WAKE_315 } from '../src/lib/config';
import { addDays, rangeDates } from '../src/lib/dates';
import {
  canSetFree,
  countedHabits,
  dayPct,
  doneOn,
  goalBumpDue,
  habitFor,
  habitShown,
  isFreeDay,
  isWon,
  otherDayDone,
  placeOn,
  sickItemsOn,
  streakInfo,
  weights,
  type Days,
} from '../src/lib/engine';
import { applyMigrations, plan315 } from '../src/lib/migrations';
import { audioTypeOf, holdLockForPicker, looksLikeAudio, takePickerHold } from '../src/lib/picker';
import { currencyOf, placeShare } from '../src/lib/place';
import { sanitizeState } from '../src/lib/sanitize';
import { initialState } from '../src/lib/store';
import type { AppState, Habit } from '../src/lib/types';

// 2026-11-09 es lunes; 2026-11-14, sábado; 2026-11-15, domingo.
const START = '2026-11-09';
const SATURDAY = '2026-11-14';
const SUNDAY = '2026-11-15';
const MONDAY = '2026-11-16';

function fresh(): AppState {
  return applyMigrations(initialState(START, null), START);
}
const byId = (st: AppState, id: string) => st.settings.core.find((h) => h.id === id)!;
/** Marca todos los hábitos que cuentan ese día. */
function winAll(st: AppState, dates: string[]): Days {
  for (const d of dates) st.days[d] = { core: Object.fromEntries(countedHabits(st.settings, d).core.map((h) => [h.id, true])), extra: {} };
  return st.days;
}

describe('3.15: el plan de vacaciones', () => {
  it('todos valen igual, meta 60 %, gratitud siempre, alarma 05:15 y solo queda el parapente', () => {
    const st = fresh();
    const s = st.settings;
    expect(s.equal).toBe(true);
    expect(s.dayGoal).toBe(GOAL_315);
    expect(s.extras).toEqual([]);
    expect(s.core.map((h) => h.id)).toEqual(expect.arrayContaining(['gracias', 'atrium', 'ajedrez', 'sudoku', 'anki', 'meditar', 'diario', 'noche', 'programa']));
    expect(s.avisos?.manana).toBe(WAKE_315);
    expect(s.catalog.every((c) => /parapente/i.test(c.name))).toBe(true);
    expect(s.applied).toContain('plan-3-15');
    // Un lunes cada hábito pesa igual: 100 / cuántos cuentan.
    const n = countedHabits(s, MONDAY).core.length;
    expect(weights(s, MONDAY).core).toBeCloseTo(100 / n);
    // Una sola vez.
    expect(plan315(st, '2026-11-20')).toBe(st);
  });

  it('tus días pasados no cambian y tus premios propios se quedan solo si son el parapente', () => {
    const st = initialState(START, null);
    st.settings.applied = ['plan-3-15'];
    const old = applyMigrations(st, START);
    winAll(old, rangeDates(START, '2026-11-11'));
    old.settings.applied = old.settings.applied!.filter((x) => x !== 'plan-3-15');
    const next = plan315(old, '2026-11-12');
    for (const d of rangeDates(START, '2026-11-11')) expect(isWon(next.settings, next.days, d)).toBe(true);
    expect(next.days).toBe(old.days);
  });

  it('se gana con el 60 %: la versión mínima cuenta igual', () => {
    const st = fresh();
    const list = countedHabits(st.settings, MONDAY).core;
    const need = Math.ceil(list.length * 0.6);
    st.days[MONDAY] = { core: Object.fromEntries(list.slice(0, need).map((h) => [h.id, true])), extra: {} };
    expect(isWon(st.settings, st.days, MONDAY)).toBe(true);
    st.days[MONDAY] = { core: Object.fromEntries(list.slice(0, need - 1).map((h) => [h.id, true])), extra: {} };
    expect(isWon(st.settings, st.days, MONDAY)).toBe(false);
  });
});

describe('3.15: lugares', () => {
  const s = fresh().settings;

  it('Casa Bolivia por defecto; el lugar vale desde la fecha que lo eliges', () => {
    const places = { places: [{ from: '2026-11-12', place: 'viaje' as const }, { from: '2026-11-14', place: 'peru' as const }] };
    expect(placeOn({}, MONDAY)).toBe('bolivia');
    expect(placeOn(places, '2026-11-11')).toBe('bolivia');
    expect(placeOn(places, '2026-11-13')).toBe('viaje');
    expect(placeOn(places, MONDAY)).toBe('peru');
  });

  it('viaje: sin gym ni compras, y la ducha pasa a cara, dientes y barba', () => {
    const trip = { ...s, places: [{ from: START, place: 'viaje' as const }] };
    const peru = { ...s, places: [{ from: START, place: 'peru' as const }] };
    const gym = s.core.find((h) => h.id === 'gym')!;
    const compras = s.core.find((h) => h.id === 'compras')!;
    expect(habitShown(s, gym, MONDAY)).toBe(true);
    expect(habitShown(trip, gym, MONDAY)).toBe(false);
    expect(habitShown(s, compras, SATURDAY)).toBe(true);
    expect(habitShown(peru, compras, SATURDAY)).toBe(false);
    expect(countedHabits(trip, MONDAY).core.map((h) => h.id)).not.toContain('gym');
    const rutina: Habit = { id: 'rutina', name: 'Rutina', guide: { at: '05:15', steps: [{ name: 'Ducha', min: 10 }, { name: 'Agradecimiento y afirmaciones', min: 5 }] } };
    expect(habitFor(rutina, 'viaje').guide!.steps[0]).toEqual(TRIP_WASH);
    expect(habitFor(rutina, 'peru')).toBe(rutina);
  });

  it('a BilleFlash solo va el lugar y la moneda', () => {
    expect(currencyOf('bolivia')).toBe('BOB');
    expect(currencyOf('peru')).toBe('PEN');
    expect(currencyOf('viaje')).toBe('PEN');
    expect(Object.keys(placeShare('peru', new Date('2026-12-13T12:00:00Z'))).sort()).toEqual(['at', 'lugar', 'moneda', 'v']);
  });
});

describe('3.15: fin de semana (vale el sábado o el domingo)', () => {
  it('hecho el sábado cuenta también el domingo, y no se pide dos veces', () => {
    const st = fresh();
    const ropa = byId(st, 'ropa');
    st.days[SATURDAY] = { core: { ropa: true }, extra: {} };
    expect(doneOn(st.days, SATURDAY, ropa)).toBe(true);
    expect(doneOn(st.days, SUNDAY, ropa)).toBe(true);
    expect(otherDayDone(st.days, SUNDAY, ropa)).toBe(SATURDAY);
    expect(doneOn(st.days, MONDAY, ropa)).toBe(false);
    expect(dayPct(st.settings, st.days, SUNDAY)).toBeGreaterThan(0);
  });

  it('la revisión de la semana es solo el domingo', () => {
    const s = fresh().settings;
    expect(countedHabits(s, SUNDAY).core.map((h) => h.id)).toContain('revision');
    expect(countedHabits(s, SATURDAY).core.map((h) => h.id)).not.toContain('revision');
  });
});

describe('3.15: racha congelada ❄️', () => {
  it('un día sin ganar la congela; ganas y sigue; con 3 seguidos se reinicia', () => {
    const st = fresh();
    winAll(st, rangeDates(START, '2026-11-11'));
    expect(streakInfo(st.settings, st.days, '2026-11-12')).toMatchObject({ n: 3, frozen: false });
    expect(streakInfo(st.settings, st.days, '2026-11-13')).toMatchObject({ n: 3, frozen: true, missed: 1 });
    // La retomas el 13: se descongela y suma.
    winAll(st, ['2026-11-13']);
    expect(streakInfo(st.settings, st.days, '2026-11-13')).toMatchObject({ n: 4, frozen: false });
    // 3 días seguidos sin volver: se reinicia.
    expect(streakInfo(st.settings, st.days, '2026-11-17')).toMatchObject({ n: 0, frozen: false, missed: 3 });
  });
});

describe('3.15: día libre 🌴', () => {
  it('uno por semana: no cuenta y la racha no se pierde', () => {
    const st = fresh();
    winAll(st, rangeDates(START, '2026-11-10'));
    expect(canSetFree(st.settings, st.days, '2026-11-11')).toBe(true);
    st.days['2026-11-11'] = { core: {}, extra: {}, free: true };
    expect(isFreeDay(st.days, '2026-11-11')).toBe(true);
    expect(canSetFree(st.settings, st.days, '2026-11-12')).toBe(false);
    // La semana siguiente sí.
    expect(canSetFree(st.settings, st.days, MONDAY)).toBe(true);
    winAll(st, ['2026-11-12']);
    expect(streakInfo(st.settings, st.days, '2026-11-12')).toMatchObject({ n: 3, frozen: false });
  });

  it('se guarda en el respaldo y una versión vieja no lo borra', () => {
    const st = fresh();
    st.days['2026-11-11'] = { core: {}, extra: {}, free: true, napStart: 1_700_000_000_000 };
    const back = sanitizeState(JSON.parse(JSON.stringify(st)))!;
    expect(back.days['2026-11-11']).toMatchObject({ free: true, napStart: 1_700_000_000_000 });
    const remote = structuredClone(back);
    delete remote.days['2026-11-11']!.free;
    delete remote.settings.equal;
    delete remote.settings.goalBump;
    const fixed = keepNewFields(remote, back);
    expect(fixed.days['2026-11-11']!.free).toBe(true);
    expect(fixed.settings.equal).toBe(true);
    expect(fixed.settings.goalBump).toBe(START);
  });
});

describe('3.15: la meta sube sola', () => {
  it('+5 % cada 2 semanas ganadas seguidas, hasta 85 %', () => {
    const st = fresh();
    expect(goalBumpDue(st.settings, st.days, addDays(START, 14))).toBeNull();
    winAll(st, rangeDates(START, addDays(START, 13)));
    expect(goalBumpDue(st.settings, st.days, addDays(START, 13))).toBeNull();
    expect(goalBumpDue(st.settings, st.days, addDays(START, 14))).toBe(GOAL_315 + 5);
    // Después de subir, cuentan solo las semanas que empiezan desde ahí.
    const after = { ...st.settings, dayGoal: GOAL_315 + 5, goalBump: addDays(START, 14) };
    expect(goalBumpDue(after, st.days, addDays(START, 15))).toBeNull();
    expect(goalBumpDue({ ...st.settings, dayGoal: GOAL_MAX }, st.days, addDays(START, 14))).toBeNull();
    expect(goalBumpDue({ ...st.settings, dayGoal: 83 }, st.days, addDays(START, 14))).toBe(GOAL_MAX);
  });
});

describe('3.15: modo enfermo nuevo', () => {
  it('dormir, agua o medicina, agradecimiento y diario; los días viejos siguen con lo suyo', () => {
    expect(SICK_ITEMS.map((x) => x.id)).toEqual(['dormir', 'agua', 'gracias', 'diario']);
    const days: Days = {
      [MONDAY]: { core: {}, extra: {}, sick: true, sickDone: { dormir: true } },
      [SATURDAY]: { core: {}, extra: {}, sick: true, sickDone: { [SICK_ITEMS_314[0]!.id]: true } },
    };
    expect(sickItemsOn(days, MONDAY)).toBe(SICK_ITEMS);
    expect(sickItemsOn(days, SATURDAY)).toBe(SICK_ITEMS_314);
  });
});

describe('3.15: elegir el audio sin que se bloquee', () => {
  it('acepta audios sin tipo (Android) por la extensión', () => {
    expect(looksLikeAudio({ type: 'audio/mpeg', name: 'a.mp3' })).toBe(true);
    expect(looksLikeAudio({ type: '', name: 'Afirmaciones.M4A' })).toBe(true);
    expect(looksLikeAudio({ type: 'application/octet-stream', name: 'x.opus' })).toBe(true);
    expect(looksLikeAudio({ type: 'image/png', name: 'x.png' })).toBe(false);
    expect(looksLikeAudio({ type: '', name: 'nota.txt' })).toBe(false);
    expect(audioTypeOf({ type: '', name: 'a.m4a' })).toBe('audio/mp4');
    expect(audioTypeOf({ type: '', name: 'a.mp3' })).toBe('audio/mpeg');
  });

  it('mientras eliges el archivo, volver a la app no la bloquea (una sola vez, hasta 10 min)', () => {
    const t = 1_000_000;
    holdLockForPicker(t);
    expect(takePickerHold(t + 60_000)).toBe(true);
    expect(takePickerHold(t + 61_000)).toBe(false);
    holdLockForPicker(t);
    expect(takePickerHold(t + 11 * 60_000)).toBe(false);
  });
});

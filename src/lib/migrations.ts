/**
 * Cambios de una sola vez sobre tus datos, sin perder nada. Cada uno queda anotado en `settings.applied`
 * para no repetirse (si después lo cambias a mano, no vuelve). Funciones puras, con pruebas en tests/migrations.test.ts.
 */
import { guideSteps, MAX_EXTRAS, MORNING_GUIDE, NIGHT_HABIT, READING_CORE, READING_MIN, READING_NAME, READING_U_NAME, SLEEP_MIN, SLEEP_NAME } from './config';
import { addDays, type ISODate } from './dates';
import { cyclePhase, isWon } from './engine';
import type { AppState, Habit, Settings } from './types';

/**
 * Lectura 30 min entra al núcleo (día malo: 15 min), con el mismo peso que los otros. Cuenta desde hoy; si hoy ya
 * ganaste el día, desde mañana, para no quitártelo. Los días anteriores no cambian. En el modo viaje también cuenta.
 */
export function addReadingToCore(state: AppState, today: ISODate): AppState {
  const s = state.settings;
  const id = READING_CORE.id;
  if ((s.applied ?? []).includes(id)) return state;
  const applied = [...(s.applied ?? []), id];
  if (s.core.some((h) => h.id === id)) return { ...state, settings: { ...s, applied } };
  const phase = cyclePhase(s, today);
  const since = phase === 'before' ? undefined : phase === 'active' && !isWon(s, state.days, today) ? today : addDays(today, 1);
  const habit = since && since > s.startDate ? { ...READING_CORE, since } : { ...READING_CORE };
  const trip = s.trip && !s.trip.habits.includes(id) ? { ...s.trip, habits: [...s.trip.habits, id] } : s.trip;
  return { ...state, settings: { ...s, core: [...s.core, habit], trip, applied } };
}

/** Desde cuándo cuenta un hábito nuevo: hoy, o mañana si hoy ya ganaste el día (para no quitártelo). */
function sinceFor(s: Settings, state: AppState, today: ISODate): ISODate | undefined {
  const phase = cyclePhase(s, today);
  const since = phase === 'before' ? undefined : phase === 'active' && !isWon(s, state.days, today) ? today : addDays(today, 1);
  return since && since > s.startDate ? since : undefined;
}

/**
 * 3.11, lo que se contradecía queda claro (solo si todavía tiene los textos de antes; lo que cambiaste a mano no se toca):
 * - Lectura del núcleo: «libro tuyo, no de la U» (en modo examen vale la de la U); la secundaria: «de la U, 15 min».
 * - Dormir: se cumple por la hora de acostarte (23:00; día malo, antes de las 00:00), porque igual te levantas a las 6.
 * - Rutina de la mañana: 3 pasos guiados (cama y ducha o solo cara, desayuno, agradecimiento y afirmaciones).
 */
export function clarity311(state: AppState): AppState {
  const ID = 'claro-3-11';
  const s = state.settings;
  if ((s.applied ?? []).includes(ID)) return state;
  const core = s.core.map((h): Habit => {
    if (h.id === 'lectura30' && h.name === 'Lectura 30 min') return { ...h, name: READING_NAME, ...(h.min === 'Día malo: 15 minutos.' ? { min: READING_MIN } : {}) };
    if (h.id === 'sueno' && h.name === 'Dormir 23:00 – 6:00') return { ...h, name: SLEEP_NAME, ...(h.min === 'Día malo: acostarte antes de las 00:00 y dormir 7 h.' ? { min: SLEEP_MIN } : {}) };
    if (h.id === 'rutina' && !h.guide) return { ...h, steps: guideSteps(MORNING_GUIDE), guide: MORNING_GUIDE };
    return h;
  });
  const extras = s.extras.map((h): Habit => (h.id === 'lectura' && h.name === 'Lectura de la U (cualquier tema)' ? { ...h, name: READING_U_NAME } : h));
  return { ...state, settings: { ...s, core, extras, applied: [...(s.applied ?? []), ID] } };
}

/** 3.11: «Rutina de la noche» entra como secundario. Cuenta desde hoy (o mañana, si hoy ya ganaste el día). */
export function addNightRoutine(state: AppState, today: ISODate): AppState {
  const ID = 'rutina-noche';
  const s = state.settings;
  if ((s.applied ?? []).includes(ID)) return state;
  const applied = [...(s.applied ?? []), ID];
  if (s.extras.some((h) => h.id === NIGHT_HABIT.id) || s.extras.length >= MAX_EXTRAS) return { ...state, settings: { ...s, applied } };
  const since = sinceFor(s, state, today);
  return { ...state, settings: { ...s, extras: [...s.extras, since ? { ...NIGHT_HABIT, since } : { ...NIGHT_HABIT }], applied } };
}

/** Todo lo de una sola vez, en orden. Devuelve el mismo objeto si no cambió nada. */
export function applyMigrations(state: AppState, today: ISODate): AppState {
  return addNightRoutine(clarity311(addReadingToCore(state, today)), today);
}

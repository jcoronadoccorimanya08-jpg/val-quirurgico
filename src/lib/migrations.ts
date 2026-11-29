/**
 * Cambios de una sola vez sobre tus datos, sin perder nada. Cada uno queda anotado en `settings.applied`
 * para no repetirse (si después lo cambias a mano, no vuelve). Funciones puras, con pruebas en tests/migrations.test.ts.
 */
import { guideSteps, MAX_EXTRAS, MORNING_GUIDE, NIGHT_HABIT, READING_CORE, READING_MIN, READING_NAME, READING_U_NAME, SLEEP_MIN, SLEEP_NAME, STARTER_PRIZES } from './config';
import { addDays, type ISODate } from './dates';
import { allSegmentProgress, buildSegments, cycleEnd, cyclePhase, isWon, segmentFor } from './engine';
import { CHEST_BONUS } from './rewards';
import { starsFromBs, tierForStars } from './stars';
import type { AppState, CatalogItem, Habit, Settings } from './types';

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

/**
 * 3.13, premios con ⭐: tu fondo en Bs se convierte a ⭐ (Bs 100 = 30 ⭐) y desde el inicio de esta semana del ciclo
 * ganas ⭐ en tus 4 apps. Cada premio de tu lista queda con su costo en ⭐ y su escala (sale de su precio; después lo
 * cambias si quieres), y se suman 3 premios para las escalas de abajo (los puedes quitar). Tus canjes de antes no se
 * tocan.
 *
 * Da lo mismo en el celular y en la tablet aunque se actualicen en días distintos (así al sincronizar no se pisan):
 * todo sale de tus datos y del inicio de la semana, no de la hora en que se abre.
 * - Fondo convertido: semanas ganadas que terminaron antes de esta semana + cofres abiertos antes − todo lo canjeado
 *   con Bs (los canjes sin ⭐).
 * - Lo de esta semana en adelante (días, la semana si la ganas, cofres) ya suma ⭐.
 */
export function stars313(state: AppState, today: ISODate): AppState {
  const ID = 'estrellas-3-13';
  const s = state.settings;
  if ((s.applied ?? []).includes(ID)) return state;
  const applied = [...(s.applied ?? []), ID];
  if (state.stars) return { ...state, settings: { ...s, applied } };
  const segs = buildSegments(s);
  const phase = cyclePhase(s, today);
  const since = phase === 'before' ? s.startDate : phase === 'finished' ? addDays(cycleEnd(s), 1) : (segmentFor(segs, today)?.start ?? today);
  // 00:00 de La Paz de ese día.
  const at = `${since}T04:00:00.000Z`;
  const progress = allSegmentProgress(s, state.days, today);
  const weeksBefore = progress.filter((p) => p.status === 'won' && p.segment.end < since).length;
  const bonus = Object.values(state.chests)
    .filter((c) => c.openedAt && c.openedAt < at)
    .reduce((sum, c) => sum + CHEST_BONUS[c.outcome], 0);
  const spentBs = state.redemptions.filter((r) => r.stars === undefined).reduce((sum, r) => sum + r.price, 0);
  const opening = starsFromBs(Math.max(0, weeksBefore * s.fundPerWeek + bonus - spentBs));
  const catalog: CatalogItem[] = s.catalog.map((c) => {
    const stars = c.stars ?? starsFromBs(c.price);
    return { ...c, stars, tier: c.tier ?? tierForStars(stars) };
  });
  for (const p of STARTER_PRIZES) if (!catalog.some((c) => c.id === p.id)) catalog.push({ ...p });
  return { ...state, stars: { since, at, opening, apps: {} }, settings: { ...s, catalog, applied } };
}

/** Todo lo de una sola vez, en orden. Devuelve el mismo objeto si no cambió nada. */
export function applyMigrations(state: AppState, today: ISODate): AppState {
  return stars313(addNightRoutine(clarity311(addReadingToCore(state, today)), today), today);
}

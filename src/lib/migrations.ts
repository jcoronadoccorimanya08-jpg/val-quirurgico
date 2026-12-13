/**
 * Cambios de una sola vez sobre tus datos, sin perder nada. Cada uno queda anotado en `settings.applied`
 * para no repetirse (si después lo cambias a mano, no vuelve). Funciones puras, con pruebas en tests/migrations.test.ts.
 */
import {
  CORE_WEIGHT_314,
  DEFAULT_CORE,
  DEFAULT_EXTRAS,
  GOAL_315,
  GRATITUDE_HABIT,
  GYM_MIN_315,
  MEDITATE_NAME_315,
  NIGHT_GUIDE_315,
  READING_GUIDE_315,
  READING_MIN_315,
  READING_NAME_315,
  SLEEP_MIN_315,
  SPECIAL_315,
  WAKE_315,
  WEEKEND_315,
  WEEKEND_OUT_315,
  guideSteps,
  MAX_EXTRAS,
  MORNING_GUIDE,
  NIGHT_GUIDE,
  NIGHT_HABIT,
  NIGHT_STEPS_313,
  READING_CORE,
  READING_GUIDE,
  READING_MIN,
  READING_MIN_311,
  READING_NAME,
  READING_NAME_311,
  READING_U_NAME,
  SLEEP_MIN,
  SLEEP_NAME,
  STARTER_PRIZES,
  TO_CORE_314,
  WEEKEND_HABITS,
} from './config';
import { addDays, type ISODate } from './dates';
import { allSegmentProgress, buildSegments, cycleEnd, cyclePhase, isWon, segmentFor, type Days } from './engine';
import { CHEST_BONUS } from './rewards';
import { starsFromBs, tierForStars } from './stars';
import type { AppState, CatalogItem, Habit, PastPlan, Settings } from './types';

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
    if (h.id === 'lectura30' && h.name === 'Lectura 30 min') return { ...h, name: READING_NAME_311, ...(h.min === 'Día malo: 15 minutos.' ? { min: READING_MIN_311 } : {}) };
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

// ---------- 3.14 ----------

/**
 * Desde cuándo vale un cambio de hábitos o de pesos: hoy, o mañana si hoy ya ganaste el día (para no quitártelo).
 * null si el ciclo todavía no empezó (no hay días pasados que cuidar).
 */
export function changeFrom(s: Settings, days: Days, today: ISODate): ISODate | null {
  const phase = cyclePhase(s, today);
  if (phase === 'before') return null;
  if (phase === 'finished') return addDays(today, 1);
  return isWon(s, days, today) ? addDays(today, 1) : today;
}

/**
 * Antes de cambiar tus hábitos o pesos: guarda el plan de ahora para los días anteriores al cambio (`plans`), así
 * tus días pasados se siguen calculando como eran y ningún día ganado se pierde.
 */
export function keepPastPlan(s: Settings, days: Days, today: ISODate): Settings {
  const from = changeFrom(s, days, today);
  if (!from || from <= s.startDate) return s;
  const until = addDays(from, -1);
  if ((s.plans ?? []).some((p) => p.until >= until)) return s;
  const plan: PastPlan = { until, core: s.core, extras: s.extras, coreWeight: s.coreWeight, dayGoal: s.dayGoal, ...(s.equal ? { equal: true as const } : {}) };
  return { ...s, plans: [...(s.plans ?? []), plan] };
}

const sameSteps = (h: Habit, names: string[]) => Boolean(h.guide) && h.guide!.steps.length === names.length && h.guide!.steps.every((x, i) => x.name === names[i]);

/** Un hábito con los textos y pasos de la 3.14 (solo si todavía tenía los de antes: lo que cambiaste a mano no se toca). */
function refresh314(h: Habit): Habit {
  if (h.id === 'lectura30') {
    const next: Habit = { ...h };
    if (h.name === READING_NAME_311) next.name = READING_NAME;
    if (h.min === READING_MIN_311) next.min = READING_MIN;
    if (!h.guide) next.guide = READING_GUIDE;
    return next;
  }
  if (h.id === 'noche' && sameSteps(h, NIGHT_STEPS_313)) return { ...h, guide: NIGHT_GUIDE, steps: guideSteps(NIGHT_GUIDE) };
  return h;
}

/**
 * El orden de hábitos de la 3.14 (función pura, también para un estado nuevo):
 * - Núcleo: los de siempre + Anki, Meditar, Diario del día y Rutina de la noche (lo que haces sí o sí), y los de fin
 *   de semana (solo sábado o domingo).
 * - Secundarios: lo demás (Atrium, ajedrez, sudoku y los que agregaste tú). Suman poquito: el núcleo vale 85 %.
 * - «Lectura de la U» se guarda para vacaciones: queda una sola lectura de 30 min, con cronómetro.
 */
export function layout314(s: Settings): Settings {
  const all = [...s.core, ...s.extras, ...s.vacation];
  const base = new Map([...DEFAULT_EXTRAS, NIGHT_HABIT].map((h) => [h.id, h]));
  const moved: Habit[] = [];
  for (const id of TO_CORE_314) {
    if (s.core.some((h) => h.id === id)) continue;
    const h = s.extras.find((x) => x.id === id) ?? s.vacation.find((x) => x.id === id) ?? base.get(id);
    if (h) moved.push(structuredClone(h));
  }
  const weekend = WEEKEND_HABITS.filter((w) => !all.some((h) => h.id === w.id)).map((w) => structuredClone(w));
  const movedIds = new Set<string>(TO_CORE_314);
  const uReading = s.extras.find((h) => h.id === 'lectura');
  const core = [...s.core, ...moved, ...weekend].map(refresh314);
  const extras = s.extras.filter((h) => !movedIds.has(h.id) && h.id !== 'lectura').map(refresh314);
  const vacation = [...s.vacation.filter((h) => !movedIds.has(h.id)), ...(uReading && !s.vacation.some((h) => h.id === 'lectura') ? [uReading] : [])];
  return { ...s, core, extras, vacation, coreWeight: CORE_WEIGHT_314 };
}

/**
 * 3.14, el núcleo nuevo (pedido de la persona): Anki, Meditar, Diario del día y Rutina de la noche pasan al núcleo;
 * entran los hábitos de fin de semana; una sola lectura con cronómetro; la rutina de la noche nueva (35 min, desde las
 * 22:00) y su aviso a las 22:00 si seguía a las 23:00. Tus días pasados se calculan como eran (`keepPastPlan`).
 */
export function nucleo314(state: AppState, today: ISODate): AppState {
  const ID = 'nucleo-3-14';
  const s = state.settings;
  if ((s.applied ?? []).includes(ID)) return state;
  let next = layout314(keepPastPlan(s, state.days, today));
  if (next.avisos?.noche === '23:00') next = { ...next, avisos: { ...next.avisos, noche: '22:00' } };
  return { ...state, settings: { ...next, applied: [...(s.applied ?? []), ID] } };
}

// ---------- 3.15: el plan de vacaciones ----------

/** El orden de tus hábitos desde la 3.15 (todos valen igual). */
export const ORDER_315 = ['sueno', 'rutina', 'gracias', 'lectura30', 'estudio', 'gym', 'anki', 'meditar', 'diario', 'noche', 'atrium', 'ajedrez', 'sudoku'] as const;

/** Un hábito con los textos y pasos de la 3.15 (lo que pediste en el plan). */
function refresh315(h: Habit): Habit {
  const next: Habit = { ...h };
  switch (h.id) {
    case 'sueno':
      if (h.min === SLEEP_MIN) next.min = SLEEP_MIN_315;
      break;
    case 'rutina':
      if (h.guide && h.guide.at === MORNING_GUIDE.at) next.guide = { ...h.guide, at: WAKE_315 };
      break;
    case 'lectura30':
      if (h.name === READING_NAME || h.name === READING_NAME_311) next.name = READING_NAME_315;
      if (!h.min || h.min === READING_MIN || h.min === READING_MIN_311) next.min = READING_MIN_315;
      next.guide = READING_GUIDE_315;
      next.steps = guideSteps(READING_GUIDE_315);
      break;
    case 'gym':
      next.places = ['bolivia', 'peru'];
      if (!h.min || /20 minutos/.test(h.min)) next.min = GYM_MIN_315;
      break;
    case 'meditar':
      delete next.levels;
      next.name = MEDITATE_NAME_315;
      break;
    case 'noche':
      next.guide = { ...NIGHT_GUIDE_315, at: h.guide?.at || NIGHT_GUIDE_315.at };
      next.steps = guideSteps(NIGHT_GUIDE_315);
      break;
  }
  return next;
}

/**
 * El plan de la 3.15 (función pura, también para un estado nuevo):
 * - Todos tus hábitos valen igual (`equal`) y la meta del día es 60 %. Atrium, ajedrez y sudoku suman como los demás.
 * - Agradecimiento y afirmaciones, siempre. Lectura de 15 min, gym de 15 en un día malo, meditar 15 min, la rutina de
 *   la noche nueva y la alarma a las 05:15.
 * - Fin de semana (vale el sábado o el domingo): lavar ropa, limpiar y ordenar el cuarto, programación y Claude Code,
 *   y las compras (solo en Casa Bolivia). El domingo en la noche, la revisión de la semana.
 * - Los de sábado que ya no van (estantes, cuadernos, aseo) se guardan para vacaciones: su historial se conserva.
 */
export function layout315(s: Settings): Settings {
  const all = [...s.core, ...s.extras, ...s.vacation];
  const pool = new Map(all.map((h) => [h.id, h]));
  const base = new Map([...DEFAULT_CORE, ...DEFAULT_EXTRAS, NIGHT_HABIT, GRATITUDE_HABIT].map((h) => [h.id, h]));
  const ordered = new Set<string>(ORDER_315);
  const weekendIds = new Set<string>(WEEKEND_315.map((w) => w.id));
  const outIds = new Set<string>(WEEKEND_OUT_315);
  const core: Habit[] = [];
  for (const id of ORDER_315) {
    const h = pool.get(id) ?? base.get(id);
    if (h) core.push(refresh315(structuredClone(h)));
  }
  // Lo que agregaste tú (núcleo o secundarios) sigue contando, después de los de siempre.
  for (const h of [...s.core, ...s.extras]) if (!ordered.has(h.id) && !weekendIds.has(h.id) && !outIds.has(h.id) && h.id !== 'lectura') core.push(h);
  for (const w of WEEKEND_315) {
    const mine = pool.get(w.id);
    const h: Habit = mine ? { ...mine, name: w.name, days: w.days } : structuredClone(w);
    if (w.either) h.either = true;
    if (w.places) h.places = w.places;
    if (w.guide && !h.guide) ((h.guide = w.guide), (h.steps = w.steps));
    core.push(h);
  }
  const inCore = new Set(core.map((h) => h.id));
  const vacation = [...s.vacation.filter((h) => !inCore.has(h.id)), ...[...s.core, ...s.extras].filter((h) => outIds.has(h.id) && !s.vacation.some((v) => v.id === h.id))];
  return { ...s, core, extras: [], vacation, equal: true, dayGoal: GOAL_315 };
}

/**
 * 3.15, el plan de vacaciones (pedido de la persona, 13/12/2026): `layout315`, la meta en 60 % que sube sola cada 2
 * semanas ganadas, la alarma a las 05:15, el «Día especial» (agradecimiento y diario) y en premios queda solo el
 * parapente. Tus días pasados se calculan como eran (`keepPastPlan`); tus canjes y tu historial no se tocan.
 */
export function plan315(state: AppState, today: ISODate): AppState {
  const ID = 'plan-3-15';
  const s = state.settings;
  if ((s.applied ?? []).includes(ID)) return state;
  const next = layout315(keepPastPlan(s, state.days, today));
  next.goalBump = today;
  if (!next.avisos || next.avisos.manana === '06:05') next.avisos = { ...(next.avisos ?? { noche: '22:00', cama: '23:30' }), manana: WAKE_315 };
  if (next.specialTypes && !next.specialTypes.some((t) => t.id === SPECIAL_315.id)) next.specialTypes = [...next.specialTypes, { ...SPECIAL_315 }];
  next.catalog = s.catalog.filter((c) => /parapente/i.test(c.name));
  return { ...state, settings: { ...next, applied: [...(s.applied ?? []), ID] } };
}

/** Todo lo de una sola vez, en orden. Devuelve el mismo objeto si no cambió nada. */
export function applyMigrations(state: AppState, today: ISODate): AppState {
  return plan315(nucleo314(stars313(addNightRoutine(clarity311(addReadingToCore(state, today)), today), today), today), today);
}

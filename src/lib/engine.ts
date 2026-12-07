/**
 * Reglas del ciclo. Solo funciones puras: reciben los datos y "hoy". Pruebas en tests/engine.test.ts.
 *
 * - Porcentaje del día: el núcleo vale `coreWeight` (85% desde la 3.14; antes 60%) repartido entre sus hábitos y
 *   los secundarios el resto (15%). Se gana el día con `dayGoal` (65%) o más.
 * - Modo examen: esos días solo cuenta el núcleo (cada hábito vale lo mismo).
 * - Modo viaje: esos días solo cuentan los hábitos elegidos (los demás ni suman ni restan) y puede tener otra meta.
 * - Día especial (3.13, por fecha): igual que el viaje, con sus hábitos y su meta. Gana sobre el viaje y los exámenes.
 * - Un día salvado con comodín cuenta como ganado.
 * - 3.14: cada día se calcula con el plan que tenía (`plans`): un cambio de hábitos o de pesos nunca cambia tus días
 *   pasados. Un hábito con `days` (por ejemplo, solo sábado) solo cuenta esos días. En la semana de reinicio (modo
 *   «volver») la meta del día es más baja.
 * - Semanas de 7 días desde el inicio; se gana la semana con `weeklyGoal` días ganados (6 de 7).
 *   El último tramo es más corto y su meta baja en lo que le falta para 7.
 */
import { addDays, diffDays, maxDate, minDate, rangeDates, weekday, type ISODate } from './dates';
import { AWAY_DAYS, DEFAULT_SPECIAL_TYPES, SICK_ITEMS, SICK_MAX_DAYS } from './config';
import type { DayLog, Habit, HabitKind, PastPlan, Settings, SpecialDayType } from './types';

export type Days = Record<ISODate, DayLog>;
type Cycle = Pick<Settings, 'startDate' | 'cycleLength'>;
type Scoring = Pick<Settings, 'core' | 'extras' | 'coreWeight' | 'dayGoal' | 'exam' | 'trip' | 'specialTypes' | 'specialDays' | 'plans' | 'restart'> & { vacation?: Habit[] };

/** Con qué hábitos y pesos se calcula un día (3.14): el plan que tenía ese día, o el de ahora. */
export type Plan = Pick<PastPlan, 'core' | 'extras' | 'coreWeight' | 'dayGoal'>;

export function planOn(s: Pick<Settings, 'core' | 'extras' | 'coreWeight' | 'dayGoal' | 'plans'>, date: ISODate): Plan {
  let best: PastPlan | undefined;
  for (const p of s.plans ?? []) if (date <= p.until && (!best || p.until < best.until)) best = p;
  return best ?? s;
}

const EPS = 1e-9;

export interface Segment {
  index: number;
  start: ISODate;
  end: ISODate;
  length: number;
  goal: number;
  isFinal: boolean;
}

export type CyclePhase = 'before' | 'active' | 'finished';
export type SegmentStatus = 'future' | 'active' | 'won' | 'missed';
export type DayState = 'won' | 'partial' | 'empty' | 'future' | 'outside';

export interface SegmentProgress {
  segment: Segment;
  status: SegmentStatus;
  /** Días ganados hasta hoy dentro del tramo. */
  completed: number;
  elapsed: number;
}

// ---------- Ciclo ----------

export function cycleEnd(s: Cycle): ISODate {
  return addDays(s.startDate, s.cycleLength - 1);
}

export function dayNumber(start: ISODate, date: ISODate): number {
  return diffDays(start, date) + 1;
}

export function cyclePhase(s: Cycle, today: ISODate): CyclePhase {
  if (today < s.startDate) return 'before';
  if (today > cycleEnd(s)) return 'finished';
  return 'active';
}

export function lastPlayableDay(s: Cycle, today: ISODate): ISODate {
  return minDate(today, cycleEnd(s));
}

export function isEditable(s: Cycle, date: ISODate, today: ISODate): boolean {
  return date >= s.startDate && date <= lastPlayableDay(s, today);
}

/** Semana del ciclo (1, 2, …) a la que pertenece una fecha. */
export function weekOf(start: ISODate, date: ISODate): number {
  return Math.floor(diffDays(start, date) / 7) + 1;
}

/** Nombre del hábito para esa fecha (aplica metas por semana, como Meditar 10 → 15 min). */
export function habitLabel(h: Habit, start: ISODate, date: ISODate): string {
  if (!h.levels?.length) return h.name;
  const week = Math.max(1, weekOf(start, date));
  let name = h.levels[0]!.name;
  for (const lv of h.levels) if (week >= lv.fromWeek) name = lv.name;
  return name;
}

// ---------- Porcentaje del día ----------

/**
 * ¿Lo marcaste ese día? Se mira en los dos grupos: un hábito que pasó de secundario a núcleo (3.14) conserva sus
 * marcas de antes. Los ids no se repiten entre grupos.
 */
export function isDone(days: Days, date: ISODate, _kind: HabitKind, id: string): boolean {
  const log = days[date];
  if (!log) return false;
  return Boolean(log.core?.[id] || log.extra?.[id]);
}

export function coreCount(days: Days, date: ISODate, core: Habit[]): number {
  let n = 0;
  for (const h of core) if (isDone(days, date, 'core', h.id)) n++;
  return n;
}

export function extraCount(days: Days, date: ISODate, extras: Habit[]): number {
  let n = 0;
  for (const h of extras) if (isDone(days, date, 'extra', h.id)) n++;
  return n;
}

export function isExamDay(s: Pick<Settings, 'exam'>, date: ISODate): boolean {
  return Boolean(s.exam && date >= s.exam.from && date <= s.exam.to);
}

export function isTripDay(s: Pick<Settings, 'trip'>, date: ISODate): boolean {
  return Boolean(s.trip && date >= s.trip.from && date <= s.trip.to);
}

/** Tus tipos de día especial (si todavía no los cambiaste, los de ejemplo). */
export function specialTypesOf(s: Pick<Settings, 'specialTypes'>): SpecialDayType[] {
  return s.specialTypes ?? DEFAULT_SPECIAL_TYPES;
}

/** El día especial que elegiste para esa fecha (3.13), si su tipo todavía existe. */
export function specialOn(s: Pick<Settings, 'specialTypes' | 'specialDays'>, date: ISODate): SpecialDayType | null {
  const m = s.specialDays?.[date];
  if (!m) return null;
  return specialTypesOf(s).find((t) => t.id === m.t) ?? null;
}

/** ¿Ese día de la semana le toca? (3.14: un hábito de sábado no aparece ni cuenta el lunes). */
export function habitOnDay(h: Habit, date: ISODate): boolean {
  return !h.days || h.days.includes(weekday(date));
}

/** ¿Ese día ya cuenta el hábito? Uno agregado con el ciclo en marcha cuenta desde su «since», y solo sus días. */
export function habitActive(h: Habit, date: ISODate): boolean {
  return (!h.since || date >= h.since) && habitOnDay(h, date);
}

/**
 * Hábitos que cuentan ese día: en viaje, los elegidos (también los guardados «para vacaciones», como secundarios);
 * en exámenes, solo el núcleo; si no, todos. Siempre con el plan de ese día y solo los que le tocan.
 */
export function countedHabits(s: Scoring, date: ISODate): { core: Habit[]; extras: Habit[] } {
  const on = (h: Habit) => habitActive(h, date);
  const p = planOn(s, date);
  // Día especial (3.13): solo los hábitos de su lista (gana sobre el viaje y los exámenes).
  const sp = specialOn(s, date);
  if (sp) {
    const ids = new Set(sp.habits);
    return { core: p.core.filter((h) => ids.has(h.id) && on(h)), extras: p.extras.filter((h) => ids.has(h.id) && on(h)) };
  }
  if (isTripDay(s, date)) {
    const ids = new Set(s.trip!.habits);
    return { core: p.core.filter((h) => ids.has(h.id) && on(h)), extras: [...p.extras, ...(s.vacation ?? [])].filter((h) => ids.has(h.id) && on(h)) };
  }
  if (isExamDay(s, date)) return { core: p.core.filter(on), extras: [] };
  return { core: p.core.filter(on), extras: p.extras.filter(on) };
}

/** ¿Ese día está en tu semana de reinicio (modo «volver»)? */
export function isRestartDay(s: Pick<Settings, 'restart'>, date: ISODate): boolean {
  return Boolean(s.restart && date >= s.restart.from && date <= s.restart.to);
}

/** Meta del día (en un día especial, en viaje o en la semana de reinicio puede ser otra). */
export function goalOn(s: Scoring, date: ISODate): number {
  const base = planOn(s, date).dayGoal;
  const sp = specialOn(s, date);
  if (sp) return sp.dayGoal ?? base;
  const goal = isTripDay(s, date) && s.trip?.dayGoal ? s.trip.dayGoal : base;
  return isRestartDay(s, date) ? Math.min(goal, s.restart!.dayGoal) : goal;
}

/** Cuánto vale cada hábito que cuenta ese día (en puntos de porcentaje). */
export function weights(s: Scoring, date: ISODate): { core: number; extra: number } {
  const { core, extras } = countedHabits(s, date);
  if (core.length === 0) return { core: 0, extra: extras.length ? 100 / extras.length : 0 };
  if (extras.length === 0) return { core: 100 / core.length, extra: 0 };
  const cw = planOn(s, date).coreWeight;
  return { core: cw / core.length, extra: (100 - cw) / extras.length };
}

// ---------- Modo enfermo ----------

export function isSickDay(days: Days, date: ISODate): boolean {
  return Boolean(days[date]?.sick);
}

/** Cuántos mínimos del modo enfermo hiciste ese día. */
export function sickCount(days: Days, date: ISODate): number {
  const done = days[date]?.sickDone ?? {};
  return SICK_ITEMS.filter((x) => done[x.id]).length;
}

/** Días seguidos en modo enfermo que quedarían si ese día también lo fuera (contando los de antes y después). */
export function sickRunWith(days: Days, date: ISODate): number {
  let n = 1;
  for (let d = addDays(date, -1); isSickDay(days, d); d = addDays(d, -1)) n++;
  for (let d = addDays(date, 1); isSickDay(days, d); d = addDays(d, 1)) n++;
  return n;
}

/** ¿Se puede poner ese día en modo enfermo? No más de SICK_MAX_DAYS seguidos. */
export function canSetSick(days: Days, date: ISODate): boolean {
  return isSickDay(days, date) || sickRunWith(days, date) <= SICK_MAX_DAYS;
}

export function dayPct(s: Scoring, days: Days, date: ISODate): number {
  if (isSickDay(days, date)) return (sickCount(days, date) / SICK_ITEMS.length) * 100;
  const w = weights(s, date);
  const { core, extras } = countedHabits(s, date);
  return Math.min(100, coreCount(days, date, core) * w.core + extraCount(days, date, extras) * w.extra);
}

export function isWon(s: Scoring, days: Days, date: ISODate): boolean {
  if (days[date]?.wildcard) return true;
  // Enfermo: se gana solo con todos los mínimos.
  if (isSickDay(days, date)) return sickCount(days, date) === SICK_ITEMS.length;
  return dayPct(s, days, date) >= goalOn(s, date) - EPS;
}

/**
 * Lo mínimo que falta para ganar el día: cuántos del núcleo y cuántos secundarios.
 * Prefiere la opción con menos hábitos; si empatan, la que usa más núcleo.
 */
export function neededToWin(s: Scoring, days: Days, date: ISODate): { core: number; extra: number } | null {
  if (isWon(s, days, date)) return { core: 0, extra: 0 };
  if (isSickDay(days, date)) return { core: SICK_ITEMS.length - sickCount(days, date), extra: 0 };
  const w = weights(s, date);
  const pct = dayPct(s, days, date);
  const goal = goalOn(s, date);
  const { core, extras } = countedHabits(s, date);
  const coreLeft = core.length - coreCount(days, date, core);
  const extraLeft = w.extra > 0 ? extras.length - extraCount(days, date, extras) : 0;
  let best: { core: number; extra: number } | null = null;
  for (let c = 0; c <= coreLeft; c++) {
    for (let e = 0; e <= extraLeft; e++) {
      if (pct + c * w.core + e * w.extra < goal - EPS) continue;
      if (!best || c + e < best.core + best.extra || (c + e === best.core + best.extra && c > best.core)) best = { core: c, extra: e };
      break;
    }
  }
  return best;
}

export function dayState(s: Cycle & Scoring, days: Days, date: ISODate, today: ISODate): DayState {
  if (date < s.startDate || date > cycleEnd(s)) return 'outside';
  if (date > today) return 'future';
  if (isWon(s, days, date)) return 'won';
  return dayPct(s, days, date) > 0 ? 'partial' : 'empty';
}

// ---------- Semanas ----------

export function goalFor(length: number, weeklyGoal: number): number {
  return Math.max(1, Math.min(length, weeklyGoal - (7 - length)));
}

export function buildSegments(s: Pick<Settings, 'startDate' | 'cycleLength' | 'weeklyGoal'>): Segment[] {
  const count = Math.ceil(s.cycleLength / 7);
  const out: Segment[] = [];
  for (let i = 0; i < count; i++) {
    const start = addDays(s.startDate, i * 7);
    const length = Math.min(7, s.cycleLength - i * 7);
    out.push({ index: i + 1, start, end: addDays(start, length - 1), length, goal: goalFor(length, s.weeklyGoal), isFinal: i === count - 1 });
  }
  return out;
}

export function segmentFor(segments: Segment[], date: ISODate): Segment | undefined {
  return segments.find((seg) => date >= seg.start && date <= seg.end);
}

export function segmentProgress(segment: Segment, s: Scoring, days: Days, today: ISODate): SegmentProgress {
  if (today < segment.start) return { segment, status: 'future', completed: 0, elapsed: 0 };
  const counted = rangeDates(segment.start, minDate(today, segment.end));
  const completed = counted.filter((d) => isWon(s, days, d)).length;
  const elapsed = counted.length;
  if (completed >= segment.goal) return { segment, status: 'won', completed, elapsed };
  let open = 0;
  if (today <= segment.end) open = (isWon(s, days, today) ? 0 : 1) + diffDays(today, segment.end);
  return { segment, status: completed + open >= segment.goal ? 'active' : 'missed', completed, elapsed };
}

export function allSegmentProgress(s: Settings, days: Days, today: ISODate): SegmentProgress[] {
  return buildSegments(s).map((seg) => segmentProgress(seg, s, days, today));
}

/** Porcentaje promedio de una semana (días que ya pasaron o son hoy). */
export function segmentPct(seg: Segment, s: Scoring, days: Days, today: ISODate): number {
  if (today < seg.start) return 0;
  const dates = rangeDates(seg.start, minDate(today, seg.end));
  if (!dates.length) return 0;
  return dates.reduce((sum, d) => sum + dayPct(s, days, d), 0) / dates.length;
}

// ---------- Rachas ----------

/** Racha del hábito. Con `h`, los días que no le tocan (3.14, `days`) se saltan: no cortan la racha. */
export function currentStreak(days: Days, kind: HabitKind, id: string, s: Cycle, today: ISODate, h?: Habit): number {
  const ref = lastPlayableDay(s, today);
  if (ref < s.startDate) return 0;
  const skip = (d: ISODate) => Boolean(h?.days) && !habitOnDay(h!, d);
  let d = ref;
  if (ref === today && (skip(d) || !isDone(days, d, kind, id))) d = addDays(d, -1);
  let n = 0;
  while (d >= s.startDate) {
    if (!skip(d)) {
      if (!isDone(days, d, kind, id)) break;
      n++;
    }
    d = addDays(d, -1);
  }
  return n;
}

export function bestStreak(days: Days, kind: HabitKind, id: string, s: Cycle, today: ISODate, h?: Habit): number {
  const ref = lastPlayableDay(s, today);
  if (ref < s.startDate) return 0;
  let best = 0;
  let run = 0;
  for (const d of rangeDates(s.startDate, ref)) {
    if (h?.days && !habitOnDay(h, d)) continue;
    if (isDone(days, d, kind, id)) {
      run++;
      if (run > best) best = run;
    } else run = 0;
  }
  return best;
}

/** Días ganados seguidos. Si hoy todavía no está ganado, cuenta desde ayer. */
export function wonStreak(s: Settings, days: Days, today: ISODate): number {
  const ref = lastPlayableDay(s, today);
  if (ref < s.startDate) return 0;
  let d = ref;
  if (ref === today && !isWon(s, days, d)) d = addDays(d, -1);
  let n = 0;
  while (d >= s.startDate && isWon(s, days, d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

// ---------- Estadísticas ----------

/** Días que cuentan para promedios: los pasados, y hoy solo si ya tiene algo marcado. */
export function countedDays(s: Settings, days: Days, today: ISODate): ISODate[] {
  const ref = lastPlayableDay(s, today);
  if (ref < s.startDate) return [];
  const list = rangeDates(s.startDate, ref);
  if (ref === today && dayPct(s, days, today) === 0 && !days[today]?.wildcard) list.pop();
  return list;
}

export interface CycleStats {
  phase: CyclePhase;
  dayNumber: number;
  wonDays: number;
  avgPct: number;
  segmentsWon: number;
  segmentsTotal: number;
  daysLeft: number;
}

export function cycleStats(s: Settings, days: Days, today: ISODate): CycleStats {
  const phase = cyclePhase(s, today);
  const counted = countedDays(s, days, today);
  const won = counted.filter((d) => isWon(s, days, d)).length;
  const avg = counted.length ? counted.reduce((sum, d) => sum + dayPct(s, days, d), 0) / counted.length : 0;
  const progress = allSegmentProgress(s, days, today);
  return {
    phase,
    dayNumber: Math.max(0, Math.min(s.cycleLength, dayNumber(s.startDate, today))),
    wonDays: won,
    avgPct: Math.round(avg),
    segmentsWon: progress.filter((p) => p.status === 'won').length,
    segmentsTotal: progress.length,
    daysLeft: phase === 'before' ? s.cycleLength : phase === 'finished' ? 0 : diffDays(today, cycleEnd(s)),
  };
}

export interface HabitStat {
  habit: Habit;
  kind: HabitKind;
  done: number;
  counted: number;
  pct: number;
  current: number;
  best: number;
}

export function habitStats(s: Settings, days: Days, today: ISODate, kind: HabitKind): HabitStat[] {
  const counted = countedDays(s, days, today);
  const list = kind === 'core' ? s.core : s.extras;
  return list.map((habit) => {
    const dates = counted.filter((d) => habitActive(habit, d));
    const done = dates.filter((d) => isDone(days, d, kind, habit.id)).length;
    return {
      habit,
      kind,
      done,
      counted: dates.length,
      pct: dates.length ? Math.round((done / dates.length) * 100) : 0,
      current: currentStreak(days, kind, habit.id, s, today, habit),
      best: bestStreak(days, kind, habit.id, s, today, habit),
    };
  });
}

/** Serie diaria para el gráfico de montaña: porcentaje de cada día y promedio móvil de 7 días. */
export function dailySeries(s: Settings, days: Days, today: ISODate): { date: ISODate; pct: number; avg7: number; won: boolean }[] {
  const ref = lastPlayableDay(s, today);
  if (ref < s.startDate) return [];
  const dates = rangeDates(s.startDate, ref);
  const pcts = dates.map((d) => dayPct(s, days, d));
  return dates.map((date, i) => {
    const from = Math.max(0, i - 6);
    const slice = pcts.slice(from, i + 1);
    return { date, pct: pcts[i]!, avg7: slice.reduce((a, b) => a + b, 0) / slice.length, won: isWon(s, days, date) };
  });
}

export function lastDays(today: ISODate, n: number, s: Cycle): ISODate[] {
  const ref = lastPlayableDay(s, today);
  const from = maxDate(s.startDate, addDays(ref, -(n - 1)));
  return ref < s.startDate ? [] : rangeDates(from, ref);
}

/** Porcentaje de cada semana que ya empezó, por fecha de inicio (lo que se comparte para la semana victoriosa). */
export function weeklyPcts(s: Settings, days: Days, today: ISODate): Record<ISODate, number> {
  const out: Record<ISODate, number> = {};
  for (const seg of buildSegments(s)) {
    if (today < seg.start) continue;
    out[seg.start] = Math.round(segmentPct(seg, s, days, today) * 10) / 10;
  }
  return out;
}

// ---------- Modo «volver» (3.14) ----------

/** ¿Marcaste algo ese día? (un hábito, el modo enfermo o un comodín). */
export function hasMarks(log: DayLog | undefined): boolean {
  if (!log) return false;
  const any = (r: Record<string, boolean> | undefined) => Object.values(r ?? {}).some(Boolean);
  return any(log.core) || any(log.extra) || Boolean(log.sick) || Boolean(log.wildcard);
}

/** Días seguidos sin marcar justo antes de hoy y el último día que marcaste. Si hoy ya marcaste algo: 0 (volviste). */
export function awayFrom(s: Cycle, days: Days, today: ISODate): { n: number; last: ISODate | null } {
  if (cyclePhase(s, today) !== 'active' || hasMarks(days[today])) return { n: 0, last: null };
  let n = 0;
  let d = addDays(today, -1);
  while (d >= s.startDate && !hasMarks(days[d])) {
    n++;
    d = addDays(d, -1);
  }
  return { n, last: d >= s.startDate ? d : null };
}

/**
 * ¿Te recibe con «Bienvenido de vuelta»? Devuelve los días que estuviste fuera (0 = no). Solo después de 3 días o
 * más sin marcar, fuera de una semana de reinicio y una sola vez por ausencia (`backSeen`).
 */
export function backDays(s: Cycle & Pick<Settings, 'restart' | 'backSeen'>, days: Days, today: ISODate): number {
  const a = awayFrom(s, days, today);
  if (a.n < AWAY_DAYS || isRestartDay(s, today)) return 0;
  if (s.backSeen && (a.last ?? s.startDate) < s.backSeen) return 0;
  return a.n;
}

export interface MoodStat {
  mood: 1 | 2 | 3 | 4 | 5;
  days: number;
  avgPct: number;
}

/** Cuántos días marcaste cada ánimo y tu porcentaje promedio esos días. */
export function moodStats(s: Settings, days: Days, dates: ISODate[]): MoodStat[] {
  const out: MoodStat[] = [];
  for (const mood of [5, 4, 3, 2, 1] as const) {
    const list = dates.filter((d) => days[d]?.mood === mood);
    if (list.length) out.push({ mood, days: list.length, avgPct: list.reduce((a, d) => a + dayPct(s, days, d), 0) / list.length });
  }
  return out;
}

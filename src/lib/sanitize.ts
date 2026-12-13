/** Validación del estado (al descifrar y al restaurar respaldos). */
import { CYCLE_LENGTH, DEFAULT_CORE_WEIGHT, DEFAULT_DAY_GOAL, DEFAULT_FUND_PER_WEEK, MAX_SPECIAL_TYPES, SICK_ITEMS, SICK_ITEMS_314 } from './config';
import { isValidISODate } from './dates';
import { isAccent, isTextSize, isTheme } from './look';
import { isHHMM } from './sleep';
import type { AppState, CatalogItem, Chest, ChestOutcome, CycleSummary, DayLog, Habit, HabitGuide, Mood, Nap, PastPlan, Place, PlaceMark, Redemption, RestartWeek, RoutineRun, Settings, SharedGrand, SleepLog, SpecialDayMark, SpecialDayType, SpecialPrize, StarApps, StarsState, Theme, TripMode } from './types';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isPlace = (v: unknown): v is Place => v === 'bolivia' || v === 'peru' || v === 'viaje';
const str = (v: unknown, max: number): string | null => (typeof v === 'string' ? v.trim().slice(0, max) : null);
const num = (v: unknown, min: number, max: number, def: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : def;

function guide(v: unknown): HabitGuide | undefined {
  if (!isObj(v) || !Array.isArray(v.steps)) return undefined;
  const steps = v.steps
    .filter(isObj)
    .map((x) => {
      const name = str(x.name, 80);
      const alt = str(x.alt, 60);
      return name ? { name, min: Math.round(num(x.min, 1, 120, 5)), ...(alt ? { alt } : {}) } : null;
    })
    .filter((x): x is HabitGuide['steps'][number] => x !== null)
    .slice(0, 10);
  if (!steps.length) return undefined;
  // 3.14: sin hora («») para el cronómetro de la lectura.
  return { at: isHHMM(v.at) ? v.at : v.at === '' ? '' : '06:00', steps };
}

function routines(v: unknown): Record<string, RoutineRun> | undefined {
  if (!isObj(v)) return undefined;
  const out: Record<string, RoutineRun> = {};
  for (const [id, r] of Object.entries(v).slice(0, 6)) {
    if (!/^[a-z0-9-]{1,40}$/i.test(id) || !isObj(r) || typeof r.start !== 'number' || !Number.isFinite(r.start)) continue;
    const done = Array.isArray(r.done) ? r.done.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x >= (r.start as number)).slice(0, 10) : [];
    const run: RoutineRun = { start: r.start, done };
    if (Array.isArray(r.alt)) {
      const alt = r.alt.filter((x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 10);
      if (alt.length) run.alt = [...new Set(alt)];
    }
    if (typeof r.end === 'number' && Number.isFinite(r.end) && r.end >= r.start) run.end = r.end;
    out[id] = run;
  }
  return out;
}

function sleep(v: unknown): SleepLog | undefined {
  if (!isObj(v)) return undefined;
  const out: SleepLog = {};
  if (isHHMM(v.bed)) out.bed = v.bed;
  if (isHHMM(v.wake)) out.wake = v.wake;
  if (Array.isArray(v.naps)) {
    const naps = v.naps
      .filter(isObj)
      .filter((x) => isHHMM(x.at))
      .map((x): Nap => ({ at: x.at as string, min: Math.round(num(x.min, 1, 240, 20)), ...(x.src === 'focus' ? { src: 'focus' as const } : {}) }))
      .slice(0, 6);
    if (naps.length) out.naps = naps;
  }
  if (v.src === 'auto' || v.src === 'mano') out.src = v.src;
  return out;
}

function habits(v: unknown, withMin: boolean): Habit[] {
  if (!Array.isArray(v)) return [];
  const out: Habit[] = [];
  const seen = new Set<string>();
  for (const item of v) {
    if (!isObj(item)) continue;
    const id = str(item.id, 40);
    const name = str(item.name, 80);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const h: Habit = { id, name };
    if (isValidISODate(item.since)) h.since = item.since;
    if (Array.isArray(item.days)) {
      const days = [...new Set(item.days.filter((x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 6))].sort((a, b) => a - b);
      if (days.length && days.length < 7) h.days = days;
    }
    if (Array.isArray(item.places)) {
      const pl = [...new Set(item.places.filter(isPlace))];
      if (pl.length && pl.length < 3) h.places = pl;
    }
    if (item.either === true && h.days && h.days.length > 1) h.either = true;
    const min = str(item.min, 140);
    if (withMin && min) h.min = min;
    if (Array.isArray(item.steps)) {
      const steps = item.steps.map((x) => str(x, 100)).filter((x): x is string => Boolean(x)).slice(0, 8);
      if (steps.length) h.steps = steps;
    }
    const g = guide(item.guide);
    if (g) h.guide = g;
    if (Array.isArray(item.levels)) {
      const levels = item.levels
        .filter(isObj)
        .map((l) => ({ fromWeek: num(l.fromWeek, 1, 60, 1), name: str(l.name, 80) ?? '' }))
        .filter((l) => l.name)
        .sort((a, b) => a.fromWeek - b.fromWeek)
        .slice(0, 6);
      if (levels.length) h.levels = levels;
    }
    out.push(h);
  }
  return out;
}

function catalog(v: unknown): CatalogItem[] {
  if (!Array.isArray(v)) return [];
  const out: CatalogItem[] = [];
  const seen = new Set<string>();
  for (const c of v) {
    if (!isObj(c)) continue;
    const id = str(c.id, 40);
    const name = str(c.name, 60);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const item: CatalogItem = { id, name, price: Math.round(num(c.price, 0, 100000, 0)), active: c.active !== false };
    if (typeof c.stars === 'number') item.stars = Math.round(num(c.stars, 0, 10000, 0));
    if (typeof c.tier === 'number') item.tier = Math.round(num(c.tier, 1, 5, 1));
    out.push(item);
  }
  return out.slice(0, 30);
}

const ids = (v: unknown, max: number): string[] =>
  Array.isArray(v) ? [...new Set(v.map((x) => str(x, 40)).filter((x): x is string => Boolean(x)))].slice(0, max) : [];

/**
 * Tus tipos de día especial (3.13). Si no hay (estados de antes), queda sin el campo y se usan los de ejemplo
 * (`specialTypesOf`): así se nota si una versión vieja lo borró al sincronizar. Una lista vacía se respeta.
 */
function specialTypes(v: unknown[]): SpecialDayType[] {
  const out: SpecialDayType[] = [];
  const seen = new Set<string>();
  for (const t of v) {
    if (!isObj(t)) continue;
    const id = str(t.id, 40);
    const name = str(t.name, 40);
    const habits = ids(t.habits, 30);
    if (!id || !name || !habits.length || seen.has(id)) continue;
    seen.add(id);
    const out1: SpecialDayType = { id, emoji: str(t.emoji, 16) || '✨', name, habits };
    if (typeof t.dayGoal === 'number') out1.dayGoal = Math.round(num(t.dayGoal, 1, 100, DEFAULT_DAY_GOAL));
    const marks = ids(t.marks, 5);
    if (marks.length) out1.marks = marks;
    if (typeof t.weekMax === 'number') out1.weekMax = Math.round(num(t.weekMax, 1, 7, 1));
    if (t.hidden === true) out1.hidden = true;
    out.push(out1);
  }
  return out.slice(0, MAX_SPECIAL_TYPES * 2);
}

function specialDays(v: unknown): Record<string, SpecialDayMark> | undefined {
  if (!isObj(v)) return undefined;
  const out: Record<string, SpecialDayMark> = {};
  for (const [d, m] of Object.entries(v)) {
    if (!isValidISODate(d) || !isObj(m)) continue;
    const t = str(m.t, 40);
    if (!t) continue;
    const marks = ids(m.m, 5);
    out[d] = marks.length ? { t, m: marks } : { t };
  }
  return out;
}

function special(v: unknown): SpecialPrize | null {
  if (!isObj(v)) return null;
  const name = str(v.name, 60);
  if (!name || !isValidISODate(v.unlockDate)) return null;
  const sp: SpecialPrize = { name, unlockDate: v.unlockDate, requiredWeeks: Math.round(num(v.requiredWeeks, 0, 13, 2)) };
  if (isValidISODate(v.date)) sp.date = v.date;
  const c = str(v.claimedAt, 40);
  if (c) sp.claimedAt = c;
  return sp;
}

function trip(v: unknown): TripMode | null {
  if (!isObj(v) || !isValidISODate(v.from) || !isValidISODate(v.to) || v.from > v.to) return null;
  const habits = Array.isArray(v.habits) ? [...new Set(v.habits.map((x) => str(x, 40)).filter((x): x is string => Boolean(x)))].slice(0, 30) : [];
  if (!habits.length) return null;
  const t: TripMode = { from: v.from, to: v.to, habits };
  if (typeof v.dayGoal === 'number') t.dayGoal = Math.round(num(v.dayGoal, 1, 100, DEFAULT_DAY_GOAL));
  return t;
}

function grand(v: unknown): SharedGrand | null {
  if (!isObj(v)) return null;
  const name = str(v.name, 60);
  if (!name) return null;
  const g: SharedGrand = { name, weeks: Math.round(num(v.weeks, 1, 13, 9)) };
  const at = str(v.claimedAt, 40);
  if (at) g.claimedAt = at;
  return g;
}

/** 3.14: planes anteriores (cómo se calculaban tus días antes de un cambio). */
function plans(v: unknown): PastPlan[] {
  if (!Array.isArray(v)) return [];
  const out: PastPlan[] = [];
  for (const p of v) {
    if (!isObj(p) || !isValidISODate(p.until)) continue;
    const core = habits(p.core, true);
    if (!core.length) continue;
    const plan: PastPlan = { until: p.until, core, extras: habits(p.extras, false), coreWeight: num(p.coreWeight, 0, 100, DEFAULT_CORE_WEIGHT), dayGoal: num(p.dayGoal, 1, 100, DEFAULT_DAY_GOAL) };
    if (p.equal === true) plan.equal = true;
    out.push(plan);
  }
  return out.sort((a, b) => a.until.localeCompare(b.until)).slice(-60);
}

function restart(v: unknown): RestartWeek | null {
  if (!isObj(v) || !isValidISODate(v.from) || !isValidISODate(v.to) || v.from > v.to) return null;
  return { from: v.from, to: v.to, dayGoal: Math.round(num(v.dayGoal, 10, 100, 40)) };
}

function settings(v: unknown): Settings | null {
  if (!isObj(v) || !isValidISODate(v.startDate)) return null;
  const core = habits(v.core, true);
  if (!core.length) return null;
  const theme: Theme = isTheme(v.theme) ? v.theme : 'system';
  const exam = isObj(v.exam) && isValidISODate(v.exam.from) && isValidISODate(v.exam.to) && v.exam.from <= v.exam.to ? { from: v.exam.from, to: v.exam.to } : null;
  const s: Settings = {
    startDate: v.startDate,
    cycleLength: Math.round(num(v.cycleLength, 7, 365, CYCLE_LENGTH)),
    weeklyGoal: Math.round(num(v.weeklyGoal, 1, 7, 6)),
    core,
    extras: habits(v.extras, false),
    vacation: habits(v.vacation, false),
    coreWeight: num(v.coreWeight, 0, 100, DEFAULT_CORE_WEIGHT),
    dayGoal: num(v.dayGoal, 1, 100, DEFAULT_DAY_GOAL),
    exam,
    fundPerWeek: Math.round(num(v.fundPerWeek, 0, 10000, DEFAULT_FUND_PER_WEEK)),
    catalog: catalog(v.catalog),
    special: special(v.special),
    trip: trip(v.trip),
    grand: grand(v.grand),
    theme,
    ...(typeof v.syncCode === 'string' && /^[a-z0-9-]{16,120}$/.test(v.syncCode) ? { syncCode: v.syncCode } : {}),
    autoLockMinutes: Math.round(num(v.autoLockMinutes, 0, 60, 1)),
    createdAt: str(v.createdAt, 40) ?? new Date().toISOString(),
  };
  const lb = str(v.lastBackupAt, 40);
  if (lb) s.lastBackupAt = lb;
  if (isAccent(v.accent) && v.accent !== 'verde') s.accent = v.accent;
  if (isTextSize(v.textSize) && v.textSize !== 'normal') s.textSize = v.textSize;
  const pl = plans(v.plans);
  if (pl.length) s.plans = pl;
  const rs = restart(v.restart);
  // null = la terminaste (o un ciclo nuevo): se guarda así para que la sincronización no la traiga de vuelta.
  if (rs) s.restart = rs;
  else if (v.restart === null) s.restart = null;
  if (isValidISODate(v.backSeen)) s.backSeen = v.backSeen;
  // 3.15
  if (v.equal === true) s.equal = true;
  if (isValidISODate(v.goalBump)) s.goalBump = v.goalBump;
  if (Array.isArray(v.places)) {
    const pl = v.places
      .filter(isObj)
      .filter((x) => isValidISODate(x.from) && isPlace(x.place))
      .map((x): PlaceMark => ({ from: x.from as string, place: x.place as Place }))
      .sort((a, b) => a.from.localeCompare(b.from))
      .slice(-60);
    if (pl.length) s.places = pl;
  }
  if (Array.isArray(v.applied)) {
    const applied = v.applied.map((x) => str(x, 40)).filter((x): x is string => Boolean(x)).slice(0, 20);
    if (applied.length) s.applied = applied;
  }
  if (isObj(v.avisos)) {
    const a = v.avisos;
    const t = (x: unknown) => (isHHMM(x) ? x : null);
    s.avisos = { manana: t(a.manana), noche: t(a.noche), cama: t(a.cama) };
  }
  if (Array.isArray(v.sleepSeen)) {
    const seen = v.sleepSeen.map((x) => str(x, 40)).filter((x): x is string => Boolean(x)).slice(-60);
    if (seen.length) s.sleepSeen = seen;
  }
  if (Array.isArray(v.specialTypes)) s.specialTypes = specialTypes(v.specialTypes);
  const sd = specialDays(v.specialDays);
  if (sd) s.specialDays = sd;
  if (Array.isArray(v.focusApplied)) {
    // «2026-11-29» (Bloque profundo), «2026-11-29:gym» o «2026-11-29:nap:14:05».
    const fa = v.focusApplied.filter((x): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}(:[a-z0-9-]{1,40}(:\d{2}:\d{2})?)?$/.test(x) && isValidISODate(x.slice(0, 10))).slice(-300);
    if (fa.length) s.focusApplied = fa;
  }
  return s;
}

function flags(v: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!isObj(v)) return out;
  for (const [k, val] of Object.entries(v)) if (val === true) out[k.slice(0, 40)] = true;
  return out;
}

const OUTCOMES: ChestOutcome[] = ['bs20', 'bs50', 'wildcard', 'movie'];

function history(v: unknown): CycleSummary[] {
  if (!Array.isArray(v)) return [];
  const out: CycleSummary[] = [];
  for (const c of v) {
    if (!isObj(c) || !isValidISODate(c.start) || !isValidISODate(c.end)) continue;
    const n = (x: unknown, max: number) => Math.round(num(x, 0, max, 0));
    out.push({
      start: c.start,
      end: c.end,
      days: n(c.days, 400),
      daysWon: n(c.daysWon, 400),
      avgPct: n(c.avgPct, 100),
      weeksWon: n(c.weeksWon, 60),
      weeksTotal: n(c.weeksTotal, 60),
      badges: n(c.badges, 20),
      fundEarned: n(c.fundEarned, 1_000_000),
      redeemed: n(c.redeemed, 1000),
      archivedAt: str(c.archivedAt, 40) ?? '',
      ...(typeof c.starsEarned === 'number' ? { starsEarned: n(c.starsEarned, 1_000_000) } : {}),
      ...(typeof c.starsLeft === 'number' ? { starsLeft: n(c.starsLeft, 1_000_000) } : {}),
    });
  }
  return out.slice(-50);
}

export function sanitizeState(raw: unknown): AppState | null {
  if (!isObj(raw) || raw.schema !== 2) return null;
  const s = settings(raw.settings);
  if (!s) return null;
  const state: AppState = { schema: 2, settings: s, days: {}, chests: {}, redemptions: [] };
  if (isObj(raw.days)) {
    for (const [date, log] of Object.entries(raw.days)) {
      if (!isValidISODate(date) || !isObj(log)) continue;
      const day: DayLog = { core: flags(log.core), extra: flags(log.extra) };
      if (log.wildcard === true) day.wildcard = true;
      if (log.sick === true) {
        day.sick = true;
        const done = flags(log.sickDone);
        const ids = new Set<string>([...SICK_ITEMS, ...SICK_ITEMS_314].map((x) => x.id));
        day.sickDone = Object.fromEntries(Object.keys(done).filter((k) => ids.has(k)).map((k) => [k, true]));
      }
      // false = lo quitaste (se guarda así para que la sincronización no lo traiga de vuelta).
      if (typeof log.free === 'boolean') day.free = log.free;
      if (typeof log.napStart === 'number' && Number.isFinite(log.napStart) && log.napStart > 0) day.napStart = log.napStart;
      if (typeof log.mood === 'number' && Number.isInteger(log.mood) && log.mood >= 1 && log.mood <= 5) day.mood = log.mood as Mood;
      const r = routines(log.routines);
      if (r) day.routines = r;
      const sl = sleep(log.sleep);
      if (sl) day.sleep = sl;
      const u = str(log.updatedAt, 40);
      if (u) day.updatedAt = u;
      state.days[date] = day;
    }
  }
  if (isObj(raw.chests)) {
    for (const [k, c] of Object.entries(raw.chests)) {
      if (!/^\d{1,2}$/.test(k) || !isObj(c) || !OUTCOMES.includes(c.outcome as ChestOutcome)) continue;
      const chest: Chest = { outcome: c.outcome as ChestOutcome, openedAt: str(c.openedAt, 40) ?? '' };
      state.chests[k] = chest;
    }
  }
  if (Array.isArray(raw.redemptions)) {
    for (const r of raw.redemptions) {
      if (!isObj(r)) continue;
      const id = str(r.id, 40);
      const itemId = str(r.itemId, 40);
      const name = str(r.name, 60);
      if (!id || !itemId || !name) continue;
      const red: Redemption = { id, itemId, name, price: Math.round(num(r.price, 0, 100000, 0)), at: str(r.at, 40) ?? '' };
      if (typeof r.stars === 'number') red.stars = Math.round(num(r.stars, 0, 10000, 0));
      state.redemptions.push(red);
    }
  }
  const past = history(raw.history);
  if (past.length) state.history = past;
  const st = stars(raw.stars);
  if (st) state.stars = st;
  return state;
}

/** Tus ⭐ (3.13): desde cuándo, con cuántas empezaste y lo que llegó de las otras apps (solo números por fecha). */
function stars(v: unknown): StarsState | undefined {
  if (!isObj(v) || !isValidISODate(v.since)) return undefined;
  const apps: Record<string, StarApps> = {};
  if (isObj(v.apps)) {
    for (const [d, x] of Object.entries(v.apps)) {
      if (!isValidISODate(d) || !isObj(x)) continue;
      const day: StarApps = {};
      for (const k of ['b', 'f', 'd'] as const) {
        const n = typeof x[k] === 'number' && Number.isFinite(x[k]) ? Math.min(10, Math.max(0, Math.round(x[k] as number))) : 0;
        if (n) day[k] = n;
      }
      if (day.b || day.f || day.d) apps[d] = day;
    }
  }
  return { since: v.since, at: str(v.at, 40) ?? `${v.since}T00:00:00.000Z`, opening: Math.round(num(v.opening, 0, 1_000_000, 0)), apps };
}

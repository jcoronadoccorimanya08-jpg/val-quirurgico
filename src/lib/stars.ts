/**
 * ⭐ (3.13): un solo sistema de premios para tus apps (desde la 3.14: Val Q, Bitácora y Focus Flow). Funciones puras, con pruebas en tests/stars.test.ts.
 *
 * - Ganas 1 ⭐ por cada día ganado en Val Q (con comodín no), por cada día limpio en Bitácora, por cada día con tu
 *   meta en Focus Flow (y, hasta la 3.13, por cada día escrito en Mi Diario). Además, +3 ⭐ por cada semana ganada en Val Q y cada
 *   vez que la mejor racha de Bitácora llega a una meta de 3, 7, 14… días (eso lo calcula Bitácora).
 * - Las otras apps publican en este teléfono SOLO números por fecha. Val Q los guarda cifrados (`stars.apps`) para
 *   que no se pierdan cuando esas apps ya no los muestran. Una ⭐ ganada no se pierde.
 * - Escalas: tu mejor racha de días ganados del ciclo abre premios más grandes: 🥉 3 días, 🥈 1 semana, 🥇 2 semanas,
 *   💠 3 y 💎 4. Nunca baja dentro del ciclo.
 * - Presupuesto: `fundPerWeek` Bs por cada semana del ciclo (Bs 100). Cada premio tiene su precio en Bs y la tienda
 *   te avisa si un canje pasa lo que te queda.
 * - Tu fondo de antes se convirtió a ⭐ (Bs 100 = 30 ⭐), así que no perdiste nada.
 */
import { CHEST_STARS } from './config';
import { isValidISODate, localDateOf, maxDate, rangeDates, type ISODate } from './dates';
import { allSegmentProgress, buildSegments, isWon, lastPlayableDay, type Days, type SegmentProgress } from './engine';
import type { AppState, CatalogItem, Settings, StarApps } from './types';

/** Bs 100 = 30 ⭐ (lo que vale una semana muy buena). */
export const STARS_PER_BS = 0.3;
export const WEEK_STARS = 3;
/** Tope de ⭐ por día que acepta de cada app (por si llega algo raro). */
const APP_DAY_MAX = 10;

export interface Tier {
  level: 1 | 2 | 3 | 4 | 5;
  emoji: string;
  name: string;
  /** Racha (días ganados seguidos) que la abre. */
  days: number;
  /** Lo que cuesta, más o menos, un premio de esta escala. */
  stars: number;
  /** «3 días», «1 semana»… */
  label: string;
}

export const TIERS: Tier[] = [
  { level: 1, emoji: '🥉', name: 'Bronce', days: 3, stars: 10, label: '3 días' },
  { level: 2, emoji: '🥈', name: 'Plata', days: 7, stars: 30, label: '1 semana' },
  { level: 3, emoji: '🥇', name: 'Oro', days: 14, stars: 60, label: '2 semanas' },
  { level: 4, emoji: '💠', name: 'Platino', days: 21, stars: 90, label: '3 semanas' },
  { level: 5, emoji: '💎', name: 'Diamante', days: 28, stars: 120, label: '4 semanas' },
];

export const tierInfo = (level: number): Tier => TIERS[Math.min(5, Math.max(1, Math.round(level))) - 1]!;
export const starsFromBs = (bs: number): number => Math.max(0, Math.round(bs * STARS_PER_BS));

/** La escala que corresponde a un costo en ⭐ (para los premios que todavía no la tienen). */
export function tierForStars(stars: number): number {
  for (const t of TIERS) if (stars <= t.stars) return t.level;
  return 5;
}
export const itemStars = (c: CatalogItem): number => c.stars ?? starsFromBs(c.price);
export const itemTier = (c: CatalogItem): number => c.tier ?? tierForStars(itemStars(c));

// ---------- Escalas ----------

/** Tu mejor racha de días ganados en el ciclo (un día con comodín también cuenta). */
export function bestWonStreak(s: Settings, days: Days, today: ISODate): number {
  const ref = lastPlayableDay(s, today);
  if (ref < s.startDate) return 0;
  let best = 0;
  let run = 0;
  for (const d of rangeDates(s.startDate, ref)) {
    if (isWon(s, days, d)) {
      run++;
      if (run > best) best = run;
    } else run = 0;
  }
  return best;
}

/** Tu escala: 0 (todavía ninguna) a 5 (💎 Diamante). */
export function tierLevel(best: number): number {
  let lv = 0;
  for (const t of TIERS) if (best >= t.days) lv = t.level;
  return lv;
}

// ---------- Tus ⭐ ----------

export interface StarTotals {
  opening: number;
  /** Días ganados en Val Q desde que hay ⭐ (sin comodín). */
  days: number;
  /** +3 por cada semana ganada (las que terminaron antes ya estaban en tu fondo). */
  weeks: number;
  chests: number;
  apps: { b: number; f: number; d: number };
  /** Todo lo ganado desde que hay ⭐ (sin contar lo convertido). */
  earned: number;
  spent: number;
  balance: number;
}

const ZERO: StarTotals = { opening: 0, days: 0, weeks: 0, chests: 0, apps: { b: 0, f: 0, d: 0 }, earned: 0, spent: 0, balance: 0 };

export function starTotals(state: AppState, today: ISODate, progress: SegmentProgress[] = allSegmentProgress(state.settings, state.days, today)): StarTotals {
  const st = state.stars;
  if (!st) return ZERO;
  const s = state.settings;
  const ref = lastPlayableDay(s, today);
  const from = maxDate(s.startDate, st.since);
  let days = 0;
  if (ref >= from) for (const d of rangeDates(from, ref)) if (!state.days[d]?.wildcard && isWon(s, state.days, d)) days++;
  const weeks = progress.filter((p) => p.status === 'won' && p.segment.end >= st.since).length * WEEK_STARS;
  const chests = Object.values(state.chests)
    .filter((c) => c.openedAt > st.at)
    .reduce((sum, c) => sum + (CHEST_STARS[c.outcome] ?? 0), 0);
  const apps = { b: 0, f: 0, d: 0 };
  for (const [d, x] of Object.entries(st.apps)) {
    if (d < st.since || d > today) continue;
    apps.b += x.b ?? 0;
    apps.f += x.f ?? 0;
    apps.d += x.d ?? 0;
  }
  const spent = state.redemptions.reduce((sum, r) => sum + (r.stars ?? 0), 0);
  const earned = days + weeks + chests + apps.b + apps.f + apps.d;
  return { opening: st.opening, days, weeks, chests, apps, earned, spent, balance: st.opening + earned - spent };
}

/** ⭐ de cada día de la semana (Val Q y las otras apps), para ver de dónde salieron. */
export function starsOn(state: AppState, date: ISODate): { valq: number } & Required<StarApps> {
  const st = state.stars;
  const x = st?.apps[date] ?? {};
  const valq = st && date >= st.since && date >= state.settings.startDate && !state.days[date]?.wildcard && isWon(state.settings, state.days, date) ? 1 : 0;
  return { valq, b: x.b ?? 0, f: x.f ?? 0, d: x.d ?? 0 };
}

// ---------- Presupuesto ----------

export interface Budget {
  perWeek: number;
  /** Semanas del ciclo que ya empezaron. */
  weeks: number;
  accrued: number;
  spent: number;
  left: number;
}

/** Bs por cada semana del ciclo que ya empezó, menos lo que canjeaste en este ciclo. */
export function budget(s: Settings, state: Pick<AppState, 'redemptions'>, today: ISODate): Budget {
  const weeks = today < s.startDate ? 0 : buildSegments(s).filter((g) => g.start <= today).length;
  const accrued = weeks * s.fundPerWeek;
  const spent = state.redemptions.filter((r) => localDateOf(r.at) >= s.startDate).reduce((sum, r) => sum + r.price, 0);
  return { perWeek: s.fundPerWeek, weeks, accrued, spent, left: accrued - spent };
}

// ---------- La tienda ----------

export type ItemStatus = { kind: 'redeemed'; at: string } | { kind: 'locked'; tier: Tier } | { kind: 'short'; missing: number } | { kind: 'ready' };

export function itemStatus(item: CatalogItem, balance: number, level: number, redeemedAt?: string): ItemStatus {
  if (redeemedAt) return { kind: 'redeemed', at: redeemedAt };
  const tier = itemTier(item);
  if (tier > level) return { kind: 'locked', tier: tierInfo(tier) };
  const cost = itemStars(item);
  return balance >= cost ? { kind: 'ready' } : { kind: 'short', missing: cost - balance };
}

/** El próximo premio para tu meta en Hoy: el primero abierto que todavía no te alcanza (o el más barato). */
export function nextStarGoal(s: Settings, balance: number, level: number, redeemedIds: Set<string>): CatalogItem | null {
  const list = s.catalog.filter((c) => c.active && !redeemedIds.has(c.id)).sort((a, b) => itemStars(a) - itemStars(b));
  const open = list.filter((c) => itemTier(c) <= level);
  return open.find((c) => itemStars(c) > balance) ?? list.find((c) => itemStars(c) > balance) ?? open[0] ?? list[0] ?? null;
}

// ---------- Lo que llega de las otras apps ----------

export type AppKey = 'b' | 'f' | 'd';
export type AppStarsIn = Partial<Record<AppKey, Record<ISODate, number>>>;

/** `{ v: 1, days: { fecha: número } }` → solo fechas válidas y números positivos. */
export function parseDayNumbers(text: string | null): Record<ISODate, number> {
  try {
    const o = JSON.parse(text ?? 'null') as { v?: number; days?: Record<string, unknown> } | null;
    if (!o || o.v !== 1 || typeof o.days !== 'object' || !o.days) return {};
    const out: Record<ISODate, number> = {};
    for (const [d, n] of Object.entries(o.days)) if (isValidISODate(d) && typeof n === 'number' && Number.isFinite(n) && n > 0) out[d] = Math.min(APP_DAY_MAX, Math.round(n));
    return out;
  } catch {
    return {};
  }
}

/**
 * Junta lo que publicaron las otras apps con lo guardado. Por día y por app se queda lo más alto: una ⭐ ganada no se
 * pierde aunque la otra app ya no muestre ese día. Devuelve null si no cambió nada.
 */
export function mergeAppStars(prev: Record<ISODate, StarApps>, incoming: AppStarsIn, since: ISODate, today: ISODate): Record<ISODate, StarApps> | null {
  let changed = false;
  const out: Record<ISODate, StarApps> = { ...prev };
  for (const k of ['b', 'f', 'd'] as const) {
    for (const [d, raw] of Object.entries(incoming[k] ?? {})) {
      if (!isValidISODate(d) || d < since || d > today || !(raw > 0)) continue;
      const v = Math.min(APP_DAY_MAX, Math.round(raw));
      if (v > (out[d]?.[k] ?? 0)) {
        out[d] = { ...out[d], [k]: v };
        changed = true;
      }
    }
  }
  return changed ? out : null;
}

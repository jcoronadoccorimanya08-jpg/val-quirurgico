/**
 * Mi sueño (3.11): cuánto dormiste, tu falta de sueño de la semana y si dormir bien te ayuda a ganar el día.
 * Todo va en el día en que te levantas. Funciones puras con pruebas en tests/sleep.test.ts.
 */
import { BED_LIMIT, SLEEP_TARGET_MIN } from './config';
import { addDays, rangeDates, type ISODate } from './dates';
import type { DayLog, SleepLog } from './types';

export const isHHMM = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const toMin = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export function fromMin(m: number): string {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
}

/** Minutos de la noche, de «bed» a «wake». Si «bed» es antes del mediodía, ya era pasada la medianoche. */
export function nightMinutes(sl: SleepLog | undefined): number | null {
  if (!sl?.bed || !sl.wake) return null;
  const b = toMin(sl.bed);
  const w = toMin(sl.wake);
  const mins = b >= 12 * 60 ? 1440 - b + w : w - b;
  return mins > 0 && mins <= 16 * 60 ? mins : null;
}

export const napMinutes = (sl: SleepLog | undefined): number => (sl?.naps ?? []).reduce((n, x) => n + x.min, 0);

/** «Dormir» se cumple (día malo) si te fuiste a la cama hasta las 00:00. */
export function bedInTime(bed: string): boolean {
  const b = toMin(bed);
  return b >= 18 * 60 || b <= toMin(BED_LIMIT);
}

/** «5 h 25 min», «45 min». */
export function hm(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export interface SleepWeek {
  /** Noches con hora de dormir y de levantarte. */
  nights: number;
  /** Promedio por noche (minutos). */
  avg: number | null;
  /** Lo que te faltó para llegar a 7 h, sumando las noches (minutos). */
  debt: number;
  /** Siestas de la semana (minutos). */
  naps: number;
  /** A qué hora te dormiste en promedio. */
  bedAvg: string | null;
  /** Por noche (para las barras). */
  list: { date: ISODate; min: number | null; nap: number }[];
}

/** Los últimos 7 días (hoy incluido). */
export function sleepWeek(days: Record<ISODate, DayLog>, today: ISODate): SleepWeek {
  let total = 0;
  let nights = 0;
  let debt = 0;
  let naps = 0;
  const beds: number[] = [];
  const list: SleepWeek['list'] = [];
  for (const d of rangeDates(addDays(today, -6), today)) {
    const sl = days[d]?.sleep;
    const nap = napMinutes(sl);
    naps += nap;
    const m = nightMinutes(sl);
    list.push({ date: d, min: m, nap });
    if (m === null) continue;
    nights++;
    total += m;
    debt += Math.max(0, SLEEP_TARGET_MIN - m);
    const b = toMin(sl!.bed!);
    beds.push(b >= 12 * 60 ? b - 1440 : b);
  }
  return {
    nights,
    avg: nights ? Math.round(total / nights) : null,
    debt,
    naps,
    bedAvg: beds.length ? fromMin(beds.reduce((a, b) => a + b, 0) / beds.length) : null,
    list,
  };
}

/**
 * Tu % del día según lo que dormiste la noche antes: con 6 h o más y con menos. Solo da números si hay al menos
 * 3 días de cada lado (si no, sería adivinar).
 */
export function pctBySleep(days: Record<ISODate, DayLog>, from: ISODate, to: ISODate, pctOf: (d: ISODate) => number): { rested: number; tired: number; nRested: number; nTired: number } | null {
  const rested: number[] = [];
  const tired: number[] = [];
  if (to < from) return null;
  for (const d of rangeDates(from, to)) {
    const m = nightMinutes(days[d]?.sleep);
    if (m === null) continue;
    (m >= 6 * 60 ? rested : tired).push(pctOf(d));
  }
  if (rested.length < 3 || tired.length < 3) return null;
  const avg = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
  return { rested: avg(rested), tired: avg(tired), nRested: rested.length, nTired: tired.length };
}

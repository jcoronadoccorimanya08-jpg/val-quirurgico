/**
 * Sueño automático (3.12, con Rachas 3.13). Rachas mira solo cuándo se prende y se apaga la pantalla y manda
 * a qué hora te dormiste, a qué hora te levantaste y las posibles siestas. Aquí solo se proponen: tú confirmas
 * con un toque (nada se anota solo). Lo que rechazas no se vuelve a proponer (`settings.sleepSeen`).
 * Funciones puras con pruebas en tests/autoSleep.test.ts.
 */
import { isValidISODate, type ISODate } from './dates';
import { isHHMM } from './sleep';
import type { Avisos, SleepLog } from './types';

export interface AutoNight {
  d: ISODate;
  bed: string;
  wake: string;
  wakes: number;
}
export interface AutoNap {
  d: ISODate;
  at: string;
  min: number;
}
export interface AutoSleep {
  /** Rachas tiene el permiso «Acceso a datos de uso». */
  acceso: boolean;
  noches: AutoNight[];
  siestas: AutoNap[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseAutoSleep(text: string): AutoSleep | null {
  try {
    const o = JSON.parse(text) as unknown;
    if (!isObj(o) || o.v !== 1 || o.app !== 'rachas' || o.kind !== 'sueno' || typeof o.acceso !== 'boolean') return null;
    const noches = (Array.isArray(o.noches) ? o.noches : [])
      .filter(isObj)
      .filter((n) => isValidISODate(n.d) && isHHMM(n.bed) && isHHMM(n.wake))
      .map((n) => ({ d: n.d as ISODate, bed: n.bed as string, wake: n.wake as string, wakes: typeof n.wakes === 'number' ? Math.max(0, Math.round(n.wakes)) : 0 }))
      .slice(0, 7);
    const siestas = (Array.isArray(o.siestas) ? o.siestas : [])
      .filter(isObj)
      .filter((n) => isValidISODate(n.d) && isHHMM(n.at) && typeof n.min === 'number' && n.min >= 5 && n.min <= 240)
      .map((n) => ({ d: n.d as ISODate, at: n.at as string, min: Math.round(n.min as number) }))
      .slice(0, 10);
    return { acceso: o.acceso, noches, siestas };
  } catch {
    return null;
  }
}

export const nightKey = (n: AutoNight): string => `${n.d}:${n.bed}-${n.wake}`;
export const napKey = (n: AutoNap): string => `nap:${n.d}:${n.at}`;

/** Lo que se te propone para ese día: la noche (si no la anotaste tú) y las siestas que todavía no están. */
export function proposals(auto: AutoSleep | null, date: ISODate, log: SleepLog | undefined, seen: readonly string[] = []): { night: AutoNight | null; naps: AutoNap[] } {
  if (!auto?.acceso) return { night: null, naps: [] };
  const skip = new Set(seen);
  const n = auto.noches.find((x) => x.d === date);
  const same = n && log?.bed === n.bed && log?.wake === n.wake;
  const night = n && !skip.has(nightKey(n)) && !same && !(log?.bed && log?.wake && log.src !== 'auto') ? n : null;
  const naps = auto.siestas.filter((x) => x.d === date && !skip.has(napKey(x)) && !(log?.naps ?? []).some((y) => Math.abs(toMin(y.at) - toMin(x.at)) < 30));
  return { night, naps };
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// ---------------------------------------------------------------- Avisos del celular (Rachas)

export const AVISOS_DEFAULT: Avisos = { manana: '06:05', noche: '23:00', cama: '23:30' };

export const avisosOf = (a: Avisos | undefined): Avisos => a ?? AVISOS_DEFAULT;

/** Lo que va a Rachas: solo las horas (null = apagado). */
export function avisosMessage(a: Avisos | undefined): string {
  const x = avisosOf(a);
  return JSON.stringify({ v: 1, app: 'valq', kind: 'avisos', manana: x.manana, noche: x.noche, cama: x.cama });
}

/**
 * Focus Flow → Val Q. Focus Flow publica en este teléfono SOLO números (`focusflow.dias`): por día, minutos de
 * estudio, minutos de cada actividad y sus siestas. Con eso se marcan solos (desde su mínimo, el de día malo):
 *
 * - «Bloque profundo»: estudio de 25 min o más.
 * - «Lectura» (núcleo): lectura de 15 min o más. Desde la 3.14 hay una sola lectura y vale también la de la U (antes,
 *   solo en modo examen o si «Lectura de la U» no contaba ese día).
 * - «Gym»: ejercicio de 20 min o más.
 * - «Lectura de la U» (si todavía la tienes), «Meditar» y «Anki»: 15, 10 y 10 min. Desde la 3.14 Meditar y Anki son
 *   del núcleo: se marcan en el grupo donde estén ese día.
 * - La café-siesta queda en «Mi sueño».
 *
 * Nunca se desmarca nada, y lo que quitas a mano no vuelve a marcarse (`focusApplied`). Solo la última semana.
 */
import { addDays, isValidISODate, type ISODate } from './dates';
import { countedHabits, habitActive, isDone, isExamDay, planOn } from './engine';
import { isHHMM } from './sleep';
import type { AppState, HabitKind } from './types';

export const FOCUS_KEY = 'focusflow.dias';
/** Compatibilidad con la 3.10: el «Bloque profundo» se anotaba solo con la fecha. */
export const FOCUS_HABIT = 'estudio';
export const FOCUS_MIN = 25;

export interface FocusDay {
  /** Minutos de estudio (Pomodoro y Flow). */
  m: number;
  meta: boolean;
  a: { lec: number; lecU: number; gym: number; med: number; anki: number };
  nap: { at: string; min: number }[];
}
export type FocusDays = Record<ISODate, FocusDay>;

const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

export function parseFocusDays(text: string | null): FocusDays {
  try {
    const o = JSON.parse(text ?? 'null') as { v?: number; days?: Record<string, Record<string, unknown>> } | null;
    if (!o || o.v !== 1 || typeof o.days !== 'object' || !o.days) return {};
    const out: FocusDays = {};
    for (const [d, x] of Object.entries(o.days)) {
      if (!isValidISODate(d) || typeof x !== 'object' || !x || typeof x.m !== 'number' || !Number.isFinite(x.m)) continue;
      const a = (typeof x.a === 'object' && x.a ? x.a : {}) as Record<string, unknown>;
      const nap = Array.isArray(x.nap)
        ? (x.nap as unknown[])
            .filter((z): z is { at: string; min: number } => typeof z === 'object' && z !== null && isHHMM((z as { at?: unknown }).at) && n((z as { min?: unknown }).min) > 0)
            .map((z) => ({ at: z.at, min: Math.min(240, n(z.min)) }))
            .slice(0, 6)
        : [];
      out[d] = { m: Math.max(0, Math.round(x.m)), meta: x.meta === true, a: { lec: n(a.lec), lecU: n(a.lecU), gym: n(a.gym), med: n(a.med), anki: n(a.anki) }, nap };
    }
    return out;
  } catch {
    return {};
  }
}

export function readFocusDays(): FocusDays {
  try {
    return parseFocusDays(localStorage.getItem(FOCUS_KEY));
  } catch {
    return {};
  }
}

interface Rule {
  habit: string;
  kind: HabitKind;
  /** Lo que se ve en el aviso. */
  label: string;
  min: number;
  /** `uOwn`: ese día «Lectura de la U» cuenta aparte (si no, la de la U vale para la lectura de 30 min). */
  value: (d: FocusDay, exam: boolean, uOwn: boolean) => number;
}

export const FOCUS_RULES: Rule[] = [
  { habit: 'estudio', kind: 'core', label: 'Bloque profundo', min: FOCUS_MIN, value: (d) => d.m },
  { habit: 'lectura30', kind: 'core', label: 'Lectura', min: 15, value: (d, exam, uOwn) => d.a.lec + (exam || !uOwn ? d.a.lecU : 0) },
  { habit: 'gym', kind: 'core', label: 'Gym', min: 20, value: (d) => d.a.gym },
  { habit: 'lectura', kind: 'extra', label: 'Lectura de la U', min: 15, value: (d) => d.a.lecU },
  { habit: 'meditar', kind: 'extra', label: 'Meditar', min: 10, value: (d) => d.a.med },
  { habit: 'anki', kind: 'extra', label: 'Anki', min: 10, value: (d) => d.a.anki },
];

export interface FocusMark {
  date: ISODate;
  kind: HabitKind;
  habit: string;
  label: string;
  /** Lo que se anota en `focusApplied`. */
  key: string;
}
export interface FocusNap {
  date: ISODate;
  at: string;
  min: number;
  key: string;
}

/** Lo que se puede marcar solo (y las siestas que faltan en «Mi sueño») en la última semana. */
export function focusMarks(state: AppState, days: FocusDays, today: ISODate): { marks: FocusMark[]; naps: FocusNap[] } {
  const s = state.settings;
  const applied = new Set(s.focusApplied ?? []);
  const marks: FocusMark[] = [];
  const naps: FocusNap[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    const f = days[d];
    if (!f || d < s.startDate) continue;
    const log = state.days[d];
    const exam = isExamDay(s, d);
    // Los hábitos que tenía ese día (3.14): Meditar y Anki pueden estar en el núcleo o en secundarios.
    const plan = planOn(s, d);
    const uOwn = countedHabits(s, d).extras.some((h) => h.id === 'lectura');
    for (const r of FOCUS_RULES) {
      const inCore = plan.core.find((h) => h.id === r.habit);
      const habit = inCore ?? plan.extras.find((h) => h.id === r.habit);
      if (!habit || !habitActive(habit, d)) continue;
      const kind = inCore ? 'core' : 'extra';
      const key = r.habit === FOCUS_HABIT ? d : `${d}:${r.habit}`;
      if (applied.has(key) || r.value(f, exam, uOwn) < r.min) continue;
      if (isDone(state.days, d, kind, r.habit)) continue;
      marks.push({ date: d, kind, habit: r.habit, label: r.label, key });
    }
    for (const x of f.nap) {
      const key = `${d}:nap:${x.at}`;
      if (applied.has(key) || log?.sleep?.naps?.some((y) => y.at === x.at)) continue;
      naps.push({ date: d, at: x.at, min: x.min, key });
    }
  }
  return { marks, naps };
}

/** «Bloque profundo, Lectura y Gym». */
export function marksText(marks: FocusMark[]): string {
  const names = [...new Set(marks.map((m) => m.label))];
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

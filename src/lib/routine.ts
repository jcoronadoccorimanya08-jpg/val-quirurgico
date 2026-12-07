/**
 * Rutinas guiadas (3.11): un paso a la vez y solo «Listo». Si te pasas del tiempo, igual cuenta: es un hábito, no
 * un examen. Al terminar queda «Completada en 31 min · 6:04 → 6:35» para que veas después a qué hora la hiciste.
 * Funciones puras con pruebas en tests/routine.test.ts.
 */
import { addDays, rangeDates, type ISODate } from './dates';
import { toMin } from './sleep';
import type { DayLog, HabitGuide, RoutineRun } from './types';

const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** «06:04» (hora de La Paz) de un momento en milisegundos. */
export const clockOf = (ms: number): string => fmt.format(new Date(ms));
/** La hora de La Paz (0 a 23). */
export const laPazHour = (ms: number = Date.now()): number => Number(clockOf(ms).slice(0, 2));

export const plannedMinutes = (g: HabitGuide): number => g.steps.reduce((n, x) => n + x.min, 0);

/** El paso en el que vas (0, 1, 2…) o null si ya terminaste. */
export function currentStep(run: RoutineRun | undefined, g: HabitGuide): number | null {
  if (!run) return 0;
  if (run.end || run.done.length >= g.steps.length) return null;
  return run.done.length;
}

export interface RoutineSummary {
  /** Minutos de principio a fin. */
  total: number;
  planned: number;
  from: string;
  to: string;
  /** Minutos después (o antes, negativo) de la hora que pensabas empezar. */
  late: number;
  steps: { name: string; planned: number; real: number; alt: boolean }[];
}

export function summarize(run: RoutineRun, g: HabitGuide): RoutineSummary | null {
  if (!run.end) return null;
  const steps = g.steps.map((x, i) => {
    const prev = i === 0 ? run.start : (run.done[i - 1] ?? run.start);
    const at = run.done[i] ?? run.end!;
    return { name: x.alt && run.alt?.includes(i) ? x.alt : x.name, planned: x.min, real: Math.max(0, Math.round((at - prev) / 60_000)), alt: Boolean(run.alt?.includes(i)) };
  });
  const from = clockOf(run.start);
  // Sin hora (el cronómetro de la lectura, 3.14): no hay «antes» ni «después».
  let late = g.at ? toMin(from) - toMin(g.at) : 0;
  if (late < -12 * 60) late += 1440;
  if (late > 12 * 60) late -= 1440;
  return { total: Math.max(1, Math.round((run.end - run.start) / 60_000)), planned: plannedMinutes(g), from, to: clockOf(run.end), late, steps };
}

/** Las rutinas terminadas de los últimos días (para Avance). */
export function routineHistory(days: Record<ISODate, DayLog>, habitId: string, g: HabitGuide, today: ISODate, n = 7): { date: ISODate; sum: RoutineSummary }[] {
  const out: { date: ISODate; sum: RoutineSummary }[] = [];
  for (const d of rangeDates(addDays(today, -(n - 1)), today)) {
    const run = days[d]?.routines?.[habitId];
    const sum = run ? summarize(run, g) : null;
    if (sum) out.push({ date: d, sum });
  }
  return out;
}

/**
 * Lo que las otras apps publican en este teléfono para Val Q (3.13). SOLO números o fechas, nunca lo que escribes:
 *
 * - Mi Diario (`midiario.dias`): qué días escribiste a tiempo → marca solo «Diario del día» y da 1 ⭐ por día.
 * - Bitácora (`bitacora.estrellas`): ⭐ por día (1 por día limpio y +3 el día que llegas a un escalón).
 * - Focus Flow (`focusflow.dias`, ver focus.ts): 1 ⭐ por cada día con tu meta.
 *
 * Igual que con Focus Flow, nunca se desmarca nada y lo que quitas a mano no vuelve a marcarse (`focusApplied`).
 */
import { addDays, type ISODate } from './dates';
import { habitActive } from './engine';
import { FOCUS_KEY, parseFocusDays, type FocusMark } from './focus';
import { parseDayNumbers, type AppStarsIn } from './stars';
import type { AppState } from './types';

export const DIARY_KEY = 'midiario.dias';
export const BITACORA_STARS_KEY = 'bitacora.estrellas';
export const DIARY_HABIT = 'diario';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export function readDiaryDays(): Record<ISODate, number> {
  return parseDayNumbers(read(DIARY_KEY));
}

/** Las ⭐ por día de cada app, leídas de este teléfono. */
export function readAppStars(): AppStarsIn {
  const focus = parseFocusDays(read(FOCUS_KEY));
  const f: Record<ISODate, number> = {};
  for (const [d, x] of Object.entries(focus)) if (x.meta) f[d] = 1;
  const d: Record<ISODate, number> = {};
  for (const date of Object.keys(readDiaryDays())) d[date] = 1;
  return { b: parseDayNumbers(read(BITACORA_STARS_KEY)), f, d };
}

/** «Diario del día» que se puede marcar solo (los días que escribiste en Mi Diario), en la última semana. */
export function diaryMarks(state: AppState, written: Record<ISODate, number>, today: ISODate): FocusMark[] {
  const s = state.settings;
  const habit = s.extras.find((h) => h.id === DIARY_HABIT);
  if (!habit) return [];
  const applied = new Set(s.focusApplied ?? []);
  const out: FocusMark[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    if (!written[d] || d < s.startDate || !habitActive(habit, d)) continue;
    const key = `${d}:${DIARY_HABIT}`;
    if (applied.has(key) || state.days[d]?.extra?.[DIARY_HABIT]) continue;
    out.push({ date: d, kind: 'extra', habit: DIARY_HABIT, label: 'Diario del día', key });
  }
  return out;
}

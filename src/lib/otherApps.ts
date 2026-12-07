/**
 * Lo que las otras apps publican en este teléfono para Val Q (3.13). SOLO números o fechas, nunca lo que escribes:
 *
 * - Bitácora (`bitacora.estrellas`): ⭐ por día (1 por día limpio y +3 el día que tu mejor racha llega a 3, 7, 14… días).
 * - Focus Flow (`focusflow.dias`, ver focus.ts): 1 ⭐ por cada día con tu meta.
 *
 * Desde la 3.14 ya no se lee Mi Diario (`midiario.dias`): dejaste de usarlo y «Diario del día» lo marcas tú. Las ⭐ que
 * ya te dio quedan guardadas.
 */
import type { ISODate } from './dates';
import { FOCUS_KEY, parseFocusDays } from './focus';
import { parseDayNumbers, type AppStarsIn } from './stars';

export const BITACORA_STARS_KEY = 'bitacora.estrellas';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** Las ⭐ por día de cada app, leídas de este teléfono. */
export function readAppStars(): AppStarsIn {
  const focus = parseFocusDays(read(FOCUS_KEY));
  const f: Record<ISODate, number> = {};
  for (const [d, x] of Object.entries(focus)) if (x.meta) f[d] = 1;
  return { b: parseDayNumbers(read(BITACORA_STARS_KEY)), f };
}

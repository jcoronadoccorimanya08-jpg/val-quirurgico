/**
 * Versiones viejas en tu otro dispositivo. Si la tablet todavía tiene la 3.10, al sincronizar manda tus días sin
 * lo nuevo de la 3.11 (rutinas guiadas, «Mi sueño», los pasos con minutos y lo que Focus Flow ya marcó). Antes de
 * usar lo que llega, se recupera eso de lo que ya había aquí: nada se pierde.
 *
 * Funciona porque la 3.11 nunca borra esos campos: «Mi sueño» queda vacío en vez de borrarse y las rutinas no se
 * borran. `focusApplied` solo crece, así que se juntan los dos.
 */
import type { AppState, DayLog, Habit } from './types';

export function keepNewFields(remote: AppState, local: AppState | null | undefined): AppState {
  if (!local) return remote;
  let touched = false;
  const days: Record<string, DayLog> = { ...remote.days };
  for (const [d, log] of Object.entries(remote.days)) {
    const mine = local.days[d];
    if (!mine) continue;
    let next = log;
    if (!log.routines && mine.routines) next = { ...next, routines: mine.routines };
    if (!log.sleep && mine.sleep) next = { ...next, sleep: mine.sleep };
    if (next !== log) {
      days[d] = next;
      touched = true;
    }
  }
  const s = local.settings;
  const guides = new Map([...s.core, ...s.extras, ...s.vacation].filter((h) => h.guide).map((h) => [h.id, h.guide!]));
  const fix = (list: Habit[]): Habit[] =>
    list.map((h) => {
      if (h.guide || !guides.has(h.id)) return h;
      touched = true;
      return { ...h, guide: guides.get(h.id) };
    });
  const settings = { ...remote.settings, core: fix(remote.settings.core), extras: fix(remote.settings.extras), vacation: fix(remote.settings.vacation) };
  if (!settings.avisos && s.avisos) {
    settings.avisos = s.avisos;
    touched = true;
  }
  const seenBefore = remote.settings.sleepSeen ?? [];
  const seen = [...new Set([...seenBefore, ...(s.sleepSeen ?? [])])];
  if (seen.length !== seenBefore.length) {
    settings.sleepSeen = seen.slice(-60);
    touched = true;
  }
  const before = remote.settings.focusApplied ?? [];
  const fa = [...new Set([...before, ...(s.focusApplied ?? [])])];
  if (fa.length !== before.length) {
    settings.focusApplied = fa.slice(-300);
    touched = true;
  }
  return touched ? { ...remote, settings, days } : remote;
}

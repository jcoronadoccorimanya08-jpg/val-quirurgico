/**
 * Versiones viejas en tu otro dispositivo. Si la tablet todavía tiene la 3.10, al sincronizar manda tus días sin
 * lo nuevo de la 3.11 (rutinas guiadas, «Mi sueño», los pasos con minutos y lo que Focus Flow ya marcó). Antes de
 * usar lo que llega, se recupera eso de lo que ya había aquí: nada se pierde.
 *
 * Funciona porque la 3.11 nunca borra esos campos: «Mi sueño» queda vacío en vez de borrarse y las rutinas no se
 * borran. `focusApplied` solo crece, así que se juntan los dos.
 *
 * Desde la 3.13 también: tus ⭐ (`stars`), los días especiales (`specialTypes`, `specialDays`) y las ⭐ de cada premio
 * y de cada canje (por su id).
 *
 * Desde la 3.14: los planes anteriores (`plans`), los días de cada hábito (`days`), la semana de reinicio (`restart`,
 * `backSeen`) y si reclamaste el gran premio (`grand.claimedAt`).
 *
 * Desde la 3.15: el lugar (`places`), `equal`, `goalBump`, los `places` y `either` de cada hábito, y en cada día
 * `free` (día libre) y `napStart` (siesta en curso).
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
    // 3.15: día libre y la siesta en curso.
    if (log.free === undefined && mine.free) next = { ...next, free: mine.free };
    if (log.napStart === undefined && mine.napStart) next = { ...next, napStart: mine.napStart };
    if (next !== log) {
      days[d] = next;
      touched = true;
    }
  }
  const s = local.settings;
  const mineById = new Map([...s.core, ...s.extras, ...s.vacation].map((h) => [h.id, h]));
  const fix = (list: Habit[]): Habit[] =>
    list.map((h) => {
      const mine = mineById.get(h.id);
      let next = h;
      if (!h.guide && mine?.guide) next = { ...next, guide: mine.guide };
      if (!h.days && mine?.days) next = { ...next, days: mine.days };
      if (!h.places && mine?.places) next = { ...next, places: mine.places };
      if (!h.either && mine?.either) next = { ...next, either: mine.either };
      if (next !== h) touched = true;
      return next;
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
  // 3.15: todos valen igual, dónde estás y desde cuándo sube la meta.
  if (!settings.equal && s.equal) {
    settings.equal = s.equal;
    touched = true;
  }
  if (!settings.places && s.places) {
    settings.places = s.places;
    touched = true;
  }
  if (!settings.goalBump && s.goalBump) {
    settings.goalBump = s.goalBump;
    touched = true;
  }
  // 3.14: planes anteriores, semana de reinicio y el gran premio reclamado.
  if (!settings.plans && s.plans) {
    settings.plans = s.plans;
    touched = true;
  }
  if (settings.restart === undefined && s.restart) {
    settings.restart = s.restart;
    touched = true;
  }
  if (!settings.backSeen && s.backSeen) {
    settings.backSeen = s.backSeen;
    touched = true;
  }
  if (settings.grand && !settings.grand.claimedAt && s.grand?.claimedAt) {
    settings.grand = { ...settings.grand, claimedAt: s.grand.claimedAt };
    touched = true;
  }
  // 3.13: días especiales, ⭐ de los premios y de los canjes.
  if (!settings.specialTypes && s.specialTypes) {
    settings.specialTypes = s.specialTypes;
    touched = true;
  }
  if (!settings.specialDays && s.specialDays) {
    settings.specialDays = s.specialDays;
    touched = true;
  }
  const mineItems = new Map(s.catalog.map((c) => [c.id, c]));
  settings.catalog = remote.settings.catalog.map((c) => {
    const mine = mineItems.get(c.id);
    if (!mine || (c.stars !== undefined && c.tier !== undefined) || (mine.stars === undefined && mine.tier === undefined)) return c;
    touched = true;
    return { ...c, ...(c.stars === undefined && mine.stars !== undefined ? { stars: mine.stars } : {}), ...(c.tier === undefined && mine.tier !== undefined ? { tier: mine.tier } : {}) };
  });
  const mineReds = new Map(local.redemptions.map((r) => [r.id, r]));
  const redemptions = remote.redemptions.map((r) => {
    const st = mineReds.get(r.id)?.stars;
    if (r.stars !== undefined || st === undefined) return r;
    touched = true;
    return { ...r, stars: st };
  });
  const stars = remote.stars ?? local.stars;
  if (!remote.stars && local.stars) touched = true;
  return touched ? { ...remote, settings, days, redemptions, ...(stars ? { stars } : {}) } : remote;
}

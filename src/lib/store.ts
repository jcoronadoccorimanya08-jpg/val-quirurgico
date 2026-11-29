/**
 * Estado de Val Q + bloqueo con patrón y huella.
 * Mientras la app está abierta, la llave de los datos vive solo en memoria. Cada cambio se cifra y se guarda al instante.
 */
import { useSyncExternalStore } from 'react';
import { biometricSupport, prfWithBiometric, registerBiometric } from './biometric';
import {
  CYCLE_LENGTH,
  DEFAULT_CATALOG,
  DEFAULT_CORE,
  DEFAULT_CORE_WEIGHT,
  DEFAULT_DAY_GOAL,
  DEFAULT_EXTRAS,
  DEFAULT_FUND_PER_WEEK,
  DEFAULT_VACATION,
  DEFAULT_WEEKLY_GOAL,
  MAX_EXTRAS,
  SHORT_NAME,
  defaultSpecial,
  guideSteps,
} from './config';
import {
  KDF_ITERATIONS,
  decryptBytes,
  decryptJSON,
  deriveKey,
  encryptBytes,
  encryptJSON,
  fromB64,
  importDataKey,
  keyFromPrf,
  newDataKey,
  randomBytes,
  toB64,
} from './crypto';
import { addDays, todayISO, type ISODate } from './dates';
import { canSetSick, habitActive, specialTypesOf, weekOf } from './engine';
import type { FocusMark, FocusNap } from './focus';
import { bedInTime } from './sleep';
import { summarizeCycle } from './history';
import { applyMigrations } from './migrations';
import { chestFromRoll } from './rewards';
import { itemStars, mergeAppStars, starTotals, type AppStarsIn } from './stars';
import { sanitizeState } from './sanitize';
import { AVISOS_DEFAULT } from './autoSleep';
import type { Accent, AppState, Avisos, CatalogItem, DayLog, ExamPeriod, Habit, HabitGuide, HabitKind, Mood, RoutineRun, Settings, SharedGrand, SleepLog, SpecialDayMark, SpecialDayType, SpecialPrize, TextSize, TripMode } from './types';
import { deleteVault, readVault, removeLegacyPlaintext, requestPersistence, writeVault, type LockRecord, type VaultRecord } from './vault';

export type Phase = 'loading' | 'setup' | 'locked' | 'unlocked';

interface Snapshot {
  phase: Phase;
  state: AppState | null;
  /** La huella está activada en este teléfono. */
  hasBio: boolean;
  /** Modo prueba: una copia en memoria con fecha simulada. Nunca se guarda. */
  test: { date: ISODate } | null;
}

let snap: Snapshot = { phase: 'loading', state: null, hasBio: false, test: null };
/** Tus datos reales mientras estás en modo prueba (lo que se ve es una copia). */
let real: AppState | null = null;

/** El estado que se guarda: el real, aunque estés en modo prueba. */
function realState(): AppState | null {
  return snap.test ? real : snap.state;
}
let dkRaw: Uint8Array<ArrayBuffer> | null = null;
let dataKey: CryptoKey | null = null;
let lockRec: LockRecord | null = null;
let writing: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();
const errorListeners = new Set<(m: string) => void>();

function emit() {
  for (const l of listeners) l();
}

function set(next: Partial<Snapshot>) {
  snap = { ...snap, ...next };
  emit();
}

export function useStore(): Snapshot {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snap,
    () => snap,
  );
}

export function getState(): AppState | null {
  return snap.state;
}

export function onSaveError(cb: (m: string) => void): () => void {
  errorListeners.add(cb);
  return () => errorListeners.delete(cb);
}

function persist(): Promise<void> {
  writing = writing.then(async () => {
    const st = realState();
    if (!dataKey || !st || !lockRec) return;
    try {
      const record: VaultRecord = { v: 2, savedAt: Date.now(), lock: lockRec, data: await encryptJSON(dataKey, st) };
      await writeVault(record);
    } catch {
      for (const l of errorListeners) l('No se pudo guardar. Revisa el espacio del teléfono.');
    }
  });
  return writing;
}

export function flush(): Promise<void> {
  return writing;
}

const commitListeners = new Set<(s: AppState, remote: boolean) => void>();
let applyingRemote = false;

/** Avisa cada vez que se guarda algo de verdad (no en modo prueba). remote: vino de la nube. */
export function onCommit(cb: (s: AppState, remote: boolean) => void): () => void {
  commitListeners.add(cb);
  return () => commitListeners.delete(cb);
}

function commit(next: AppState) {
  set({ state: next });
  if (!snap.test) {
    void persist();
    for (const l of commitListeners) l(next, applyingRemote);
  }
}

/** Lo que llegó de tu otro dispositivo: se guarda aquí sin volver a subirlo. */
export function applyRemoteState(next: AppState) {
  if (snap.phase !== 'unlocked' || snap.test) return;
  applyingRemote = true;
  try {
    commit(next);
  } finally {
    applyingRemote = false;
  }
}

/** El estado real (null si está bloqueada o en modo prueba). */
export function realStateForSync(): AppState | null {
  return snap.phase === 'unlocked' && !snap.test ? snap.state : null;
}

/** Guarda (o quita) tu código de sincronización dentro de tus datos cifrados. */
export function setSyncCode(code: string | undefined) {
  if (!snap.state || snap.test) return;
  const settings = { ...snap.state.settings };
  if (code) settings.syncCode = code;
  else delete settings.syncCode;
  commit({ ...snap.state, settings });
}

// ---------- Modo prueba ----------

/** Entra al modo prueba con una copia de tus datos y la fecha dada. Lo que marques no se guarda. */
export function enterTest(date: ISODate) {
  if (snap.phase !== 'unlocked' || !snap.state || snap.test) return;
  real = snap.state;
  set({ state: structuredClone(real), test: { date } });
}

export function setTestDate(date: ISODate) {
  if (snap.test) set({ test: { date } });
}

/** Sale del modo prueba: vuelven tus datos reales, intactos. */
export function exitTest() {
  if (!snap.test) return;
  const back = real;
  real = null;
  set({ state: back, test: null });
}

// ---------- Bóveda ----------

export async function initStore(): Promise<void> {
  removeLegacyPlaintext();
  const v = await readVault();
  lockRec = v?.lock ?? null;
  set({ phase: v ? 'locked' : 'setup', state: null, hasBio: Boolean(v?.lock.bio) });
}

async function patternLock(pattern: string, raw: Uint8Array<ArrayBuffer>) {
  const salt = randomBytes(16);
  const kek = await deriveKey(pattern, salt, KDF_ITERATIONS);
  return { iter: KDF_ITERATIONS, salt: toB64(salt), wrapped: await encryptBytes(kek, raw) };
}

/** Si al abrir se aplicó un cambio de una sola vez (ver migrations.ts), hay que guardarlo. */
let migrated = false;

async function openWith(raw: Uint8Array<ArrayBuffer>, record: VaultRecord): Promise<AppState | null> {
  const key = await importDataKey(raw);
  const loaded = sanitizeState(await decryptJSON(key, record.data));
  if (!loaded) return null;
  const state = applyMigrations(loaded, todayISO());
  migrated = state !== loaded;
  dkRaw = raw;
  dataKey = key;
  return state;
}

function saveIfMigrated() {
  if (!migrated) return;
  migrated = false;
  void persist();
}

export async function createVault(pattern: string, state: AppState): Promise<void> {
  const raw = newDataKey();
  dkRaw = raw;
  dataKey = await importDataKey(raw);
  lockRec = { pattern: await patternLock(pattern, raw) };
  set({ phase: 'unlocked', state, hasBio: false });
  await persist();
  void requestPersistence();
}

/** Devuelve la llave de los datos si el patrón es correcto. */
async function unwrapWithPattern(lock: LockRecord, pattern: string): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const kek = await deriveKey(pattern, fromB64(lock.pattern.salt), lock.pattern.iter);
    return await decryptBytes(kek, lock.pattern.wrapped);
  } catch {
    return null;
  }
}

export async function unlockWithPattern(pattern: string): Promise<boolean> {
  const v = await readVault();
  if (!v) {
    set({ phase: 'setup' });
    return false;
  }
  const raw = await unwrapWithPattern(v.lock, pattern);
  if (!raw) return false;
  const state = await openWith(raw, v);
  if (!state) return false;
  lockRec = v.lock;
  set({ phase: 'unlocked', state, hasBio: Boolean(v.lock.bio) });
  saveIfMigrated();
  return true;
}

/** 'ok' | 'fail' (huella rechazada o cancelada) | 'unavailable' */
export async function unlockWithBiometric(): Promise<'ok' | 'fail' | 'unavailable'> {
  const v = await readVault();
  const bio = v?.lock.bio;
  if (!v || !bio) return 'unavailable';
  try {
    const prf = await prfWithBiometric(bio.credId, bio.prfSalt);
    const raw = await decryptBytes(await keyFromPrf(prf), bio.wrapped);
    const state = await openWith(raw, v);
    if (!state) return 'fail';
    lockRec = v.lock;
    set({ phase: 'unlocked', state, hasBio: true });
    saveIfMigrated();
    return 'ok';
  } catch {
    return 'fail';
  }
}

export async function verifyPattern(pattern: string): Promise<boolean> {
  const v = await readVault();
  return Boolean(v && (await unwrapWithPattern(v.lock, pattern)));
}

export async function changePattern(pattern: string): Promise<void> {
  if (!dkRaw || !lockRec) return;
  await writing;
  lockRec = { ...lockRec, pattern: await patternLock(pattern, dkRaw) };
  await persist();
}

export { biometricSupport };

/** Activa la huella. Lanza 'NOPRF' si el teléfono no lo permite, o 'CANCEL' si se canceló. */
export async function enableBiometric(): Promise<void> {
  if (!dkRaw || !lockRec) throw new Error('LOCKED');
  const reg = await registerBiometric(SHORT_NAME);
  const wrapped = await encryptBytes(await keyFromPrf(reg.prfOutput), dkRaw);
  lockRec = { ...lockRec, bio: { credId: reg.credId, prfSalt: reg.prfSalt, wrapped } };
  set({ hasBio: true });
  await persist();
}

export async function disableBiometric(): Promise<void> {
  if (!lockRec) return;
  const { bio: _bio, ...rest } = lockRec;
  void _bio;
  lockRec = rest;
  set({ hasBio: false });
  await persist();
}

export function lock() {
  if (snap.phase !== 'unlocked') return;
  dkRaw = null;
  dataKey = null;
  real = null;
  set({ phase: 'locked', state: null, test: null });
}

/** Solo para «¿Olvidaste tu patrón?». */
export async function wipeAll(): Promise<void> {
  await writing;
  dkRaw = null;
  dataKey = null;
  lockRec = null;
  await deleteVault();
  real = null;
  set({ phase: 'setup', state: null, hasBio: false, test: null });
}

// ---------- Respaldo ----------

/** Copia cifrada de tus datos, que se abre con tu patrón actual (sin la huella, que es de este teléfono). */
export async function currentBackup(): Promise<Omit<VaultRecord, 'savedAt'> | null> {
  const st = realState();
  if (!dataKey || !lockRec || !st) return null;
  await writing;
  return { v: 2, lock: { pattern: lockRec.pattern }, data: await encryptJSON(dataKey, st) };
}

/** Abre un respaldo con su patrón. null si el patrón no es el correcto. */
export async function openBackup(record: Pick<VaultRecord, 'lock' | 'data'>, pattern: string): Promise<AppState | null> {
  const raw = await unwrapWithPattern(record.lock, pattern);
  if (!raw) return null;
  try {
    return sanitizeState(await decryptJSON(await importDataKey(raw), record.data));
  } catch {
    return null;
  }
}

/** Reemplaza los datos actuales por los de un respaldo (se guardan con tu patrón actual). */
export function replaceState(next: AppState) {
  // Recuperar un respaldo no apaga la sincronización: tu código se queda (y lo recuperado se sube).
  const code = snap.state?.settings.syncCode;
  const settings = { ...next.settings };
  if (code) settings.syncCode = code;
  else delete settings.syncCode;
  commit({ ...next, settings });
}

// ---------- Estado inicial ----------

export function initialState(startDate: ISODate, exam: ExamPeriod | null, theme: Settings['theme'] = 'system'): AppState {
  const settings: Settings = {
    startDate,
    cycleLength: CYCLE_LENGTH,
    weeklyGoal: DEFAULT_WEEKLY_GOAL,
    core: structuredClone(DEFAULT_CORE),
    extras: structuredClone(DEFAULT_EXTRAS),
    vacation: structuredClone(DEFAULT_VACATION),
    coreWeight: DEFAULT_CORE_WEIGHT,
    dayGoal: DEFAULT_DAY_GOAL,
    exam,
    fundPerWeek: DEFAULT_FUND_PER_WEEK,
    catalog: structuredClone(DEFAULT_CATALOG),
    special: defaultSpecial(startDate),
    grand: null,
    theme,
    autoLockMinutes: 1,
    createdAt: new Date().toISOString(),
  };
  // Desde la 3.13 se empieza con ⭐ (en 0) desde el primer día del ciclo.
  return { schema: 2, settings, days: {}, chests: {}, redemptions: [], stars: { since: startDate, at: settings.createdAt, opening: 0, apps: {} } };
}

// ---------- Acciones ----------

function update(fn: (s: AppState) => AppState) {
  if (!snap.state) return;
  commit(fn(snap.state));
}

function updateSettings(fn: (s: Settings) => Settings) {
  update((st) => ({ ...st, settings: fn(st.settings) }));
}

function newId(prefix: string): string {
  return `${prefix}-${toB64(randomBytes(6)).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase()}`;
}

/** Guarda el resumen del ciclo que termina en el historial. */
function archive(st: AppState): AppState {
  const sum = summarizeCycle(st, todayISO());
  return sum ? { ...st, history: [...(st.history ?? []), sum] } : st;
}

export const actions = {
  /**
   * Focus Flow: marca esos hábitos y anota las café-siestas en «Mi sueño» (sin tocar lo demás). Lo que marca queda
   * en `focusApplied` para no volver a marcarlo si lo quitas. Devuelve cuántas cosas anotó.
   */
  markFromFocus(marks: FocusMark[], naps: FocusNap[] = []): number {
    if ((!marks.length && !naps.length) || snap.test) return 0;
    update((st) => {
      const days = { ...st.days };
      const now = new Date().toISOString();
      for (const m of marks) {
        const prev = days[m.date] ?? { core: {}, extra: {} };
        const group = m.kind === 'core' ? 'core' : 'extra';
        days[m.date] = { ...prev, [group]: { ...prev[group], [m.habit]: true }, updatedAt: now };
      }
      for (const x of naps) {
        const prev = days[x.date] ?? { core: {}, extra: {} };
        const list = [...(prev.sleep?.naps ?? [])];
        if (!list.some((y) => y.at === x.at)) list.push({ at: x.at, min: x.min, src: 'focus' });
        list.sort((a, b) => a.at.localeCompare(b.at));
        days[x.date] = { ...prev, sleep: { ...(prev.sleep ?? {}), naps: list }, updatedAt: now };
      }
      const focusApplied = [...(st.settings.focusApplied ?? []), ...marks.map((m) => m.key), ...naps.map((x) => x.key)].slice(-300);
      return { ...st, days, settings: { ...st.settings, focusApplied } };
    });
    return marks.length + naps.length;
  },

  /**
   * Mi sueño: cambia la hora de dormir, de levantarte o las siestas de ese día (el día en que te levantas).
   * Si te fuiste a la cama hasta las 00:00, «Dormir» se marca solo (no se desmarca nunca). Devuelve si lo marcó.
   */
  setSleep(date: ISODate, patch: Partial<Pick<SleepLog, 'bed' | 'wake' | 'naps'>>, src: 'mano' | 'auto' = 'mano'): boolean {
    let marked = false;
    update((st) => {
      const prev = st.days[date] ?? { core: {}, extra: {} };
      // Nunca se borra «sleep» (queda vacío): así una versión vieja en tu otro dispositivo no lo pierde.
      const sleep: SleepLog = { ...(prev.sleep ?? {}), ...patch, src };
      for (const k of ['bed', 'wake'] as const) if (!sleep[k]) delete sleep[k];
      if (sleep.naps && !sleep.naps.length) delete sleep.naps;
      const core = { ...prev.core };
      const habit = st.settings.core.find((h) => h.id === 'sueno');
      if (patch.bed && bedInTime(patch.bed) && habit && habitActive(habit, date) && !core.sueno && !prev.sick) {
        core.sueno = true;
        marked = true;
      }
      return { ...st, days: { ...st.days, [date]: { ...prev, core, sleep, updatedAt: new Date().toISOString() } } };
    });
    return marked;
  },

  /** Rutina guiada: empieza (o vuelve a empezar si nunca terminó un paso). */
  startRoutine(date: ISODate, habitId: string, now = Date.now()) {
    update((st) => {
      const prev = st.days[date] ?? { core: {}, extra: {} };
      const old = prev.routines?.[habitId];
      if (old && (old.end || old.done.length)) return st;
      return { ...st, days: { ...st.days, [date]: { ...prev, routines: { ...(prev.routines ?? {}), [habitId]: { start: now, done: [] } }, updatedAt: new Date().toISOString() } } };
    });
  },

  /**
   * Rutina guiada: «Listo» en el paso actual (con `alt`, la otra opción, como «Solo cara y aseo»). En el último paso
   * la rutina termina y el hábito se marca solo. Devuelve true si terminó.
   */
  routineStep(date: ISODate, habitId: string, steps: number, alt = false, now = Date.now()): boolean {
    let finished = false;
    update((st) => {
      const prev = st.days[date];
      const run = prev?.routines?.[habitId];
      if (!prev || !run || run.end) return st;
      const i = run.done.length;
      const next: RoutineRun = { ...run, done: [...run.done, Math.max(now, run.start)] };
      if (alt) next.alt = [...(run.alt ?? []), i];
      let core = prev.core;
      let extra = prev.extra;
      if (next.done.length >= steps) {
        next.end = Math.max(now, run.start);
        finished = true;
        if (st.settings.core.some((h) => h.id === habitId)) core = { ...core, [habitId]: true };
        else if (st.settings.extras.some((h) => h.id === habitId)) extra = { ...extra, [habitId]: true };
      }
      return { ...st, days: { ...st.days, [date]: { ...prev, core, extra, routines: { ...(prev.routines ?? {}), [habitId]: next }, updatedAt: new Date().toISOString() } } };
    });
    return finished;
  },

  /** Avisos del celular (Rachas): la hora de cada uno o null para apagarlo. */
  setAvisos(patch: Partial<Avisos>) {
    updateSettings((s) => ({ ...s, avisos: { ...(s.avisos ?? AVISOS_DEFAULT), ...patch } }));
  },

  /** «No» a lo que propuso Rachas para «Mi sueño»: no se vuelve a preguntar. */
  dismissSleep(key: string) {
    updateSettings((s) => ({ ...s, sleepSeen: [...(s.sleepSeen ?? []), key].slice(-60) }));
  },

  /** Cambia los pasos o la hora de una rutina guiada (Ajustes). */
  setGuide(habitId: string, guide: HabitGuide) {
    const apply = (list: Habit[]) => list.map((h) => (h.id === habitId ? { ...h, guide, steps: guideSteps(guide) } : h));
    updateSettings((s) => ({ ...s, core: apply(s.core), extras: apply(s.extras) }));
  },

  toggle(date: ISODate, kind: HabitKind, id: string) {
    update((st) => {
      const prev = st.days[date] ?? { core: {}, extra: {} };
      const group = kind === 'core' ? 'core' : 'extra';
      const flags = { ...prev[group] };
      if (flags[id]) delete flags[id];
      else flags[id] = true;
      return { ...st, days: { ...st.days, [date]: { ...prev, [group]: flags, updatedAt: new Date().toISOString() } } };
    });
  },

  /** Pone o quita el modo enfermo de un día (máximo 3 seguidos). Tus marcas normales no se borran. */
  setSick(date: ISODate, on: boolean) {
    update((st) => {
      if (on && !canSetSick(st.days, date)) return st;
      const prev = st.days[date] ?? { core: {}, extra: {} };
      const next: DayLog = { ...prev, updatedAt: new Date().toISOString() };
      if (on) {
        next.sick = true;
        next.sickDone = prev.sickDone ?? {};
      } else {
        delete next.sick;
        delete next.sickDone;
      }
      return { ...st, days: { ...st.days, [date]: next } };
    });
  },

  toggleSickItem(date: ISODate, id: string) {
    update((st) => {
      const prev = st.days[date];
      if (!prev?.sick) return st;
      const done = { ...(prev.sickDone ?? {}) };
      if (done[id]) delete done[id];
      else done[id] = true;
      return { ...st, days: { ...st.days, [date]: { ...prev, sickDone: done, updatedAt: new Date().toISOString() } } };
    });
  },

  useWildcard(date: ISODate) {
    update((st) => {
      const prev = st.days[date] ?? { core: {}, extra: {} };
      return { ...st, days: { ...st.days, [date]: { ...prev, wildcard: true, updatedAt: new Date().toISOString() } } };
    });
  },

  setMood(date: ISODate, mood: Mood | null) {
    update((st) => {
      const prev = st.days[date] ?? { core: {}, extra: {} };
      const next: DayLog = { ...prev, updatedAt: new Date().toISOString() };
      if (mood) next.mood = mood;
      else delete next.mood;
      return { ...st, days: { ...st.days, [date]: next } };
    });
  },

  removeWildcard(date: ISODate) {
    update((st) => {
      const prev = st.days[date];
      if (!prev) return st;
      const { wildcard: _w, ...rest } = prev;
      void _w;
      return { ...st, days: { ...st.days, [date]: rest } };
    });
  },

  /** Abre el cofre de una semana ganada y devuelve lo que salió. */
  openChest(week: number): AppState['chests'][string] | null {
    const st = snap.state;
    if (!st || st.chests[String(week)]) return null;
    const roll = crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
    const chest = { outcome: chestFromRoll(roll), openedAt: new Date().toISOString() };
    commit({ ...st, chests: { ...st.chests, [String(week)]: chest } });
    return chest;
  },

  /** Canjea un premio: se descuentan sus ⭐ (y su precio cuenta para tu presupuesto). */
  redeem(item: CatalogItem) {
    update((st) => ({
      ...st,
      redemptions: [...st.redemptions, { id: newId('r'), itemId: item.id, name: item.name, price: item.price, stars: itemStars(item), at: new Date().toISOString() }],
    }));
  },

  claimSpecial() {
    updateSettings((s) => (s.special ? { ...s, special: { ...s.special, claimedAt: new Date().toISOString() } } : s));
  },

  setSpecial(special: SpecialPrize | null) {
    updateSettings((s) => ({ ...s, special }));
  },

  setGrand(grand: SharedGrand | null) {
    updateSettings((s) => ({ ...s, grand }));
  },

  upsertCatalogItem(item: CatalogItem) {
    updateSettings((s) => {
      const exists = s.catalog.some((c) => c.id === item.id);
      return { ...s, catalog: exists ? s.catalog.map((c) => (c.id === item.id ? item : c)) : [...s.catalog, item] };
    });
  },

  addCatalogItem(name: string, price: number, stars?: number, tier?: number) {
    const clean = name.trim().slice(0, 60);
    if (!clean) return;
    const item: CatalogItem = { id: newId('p'), name: clean, price: Math.max(0, Math.round(price)), active: true };
    if (stars !== undefined) item.stars = Math.max(0, Math.round(stars));
    if (tier !== undefined) item.tier = Math.min(5, Math.max(1, Math.round(tier)));
    updateSettings((s) => ({ ...s, catalog: [...s.catalog, item] }));
  },

  removeCatalogItem(id: string) {
    updateSettings((s) => ({ ...s, catalog: s.catalog.filter((c) => c.id !== id) }));
  },

  setStartDate(startDate: ISODate) {
    updateSettings((s) => ({ ...s, startDate }));
  },

  /**
   * Ciclo nuevo: lo de este se guarda en el historial y tus ⭐ pasan al ciclo nuevo (desde mañana, para no contar dos
   * veces lo de hoy).
   */
  restartCycle(startDate: ISODate) {
    update((st) => {
      const today = todayISO();
      const next: AppState = {
        ...archive(st),
        settings: { ...st.settings, startDate, special: st.settings.special ? { ...st.settings.special, claimedAt: undefined } : null },
        chests: {},
        redemptions: [],
      };
      if (st.stars) {
        const since = startDate > today ? startDate : addDays(today, 1);
        next.stars = { since, at: new Date().toISOString(), opening: Math.max(0, starTotals(st, today).balance), apps: {} };
      }
      return next;
    });
  },

  /** ⭐ que publicaron las otras apps en este teléfono (solo números por fecha). Devuelve si llegó algo nuevo. */
  updateAppStars(incoming: AppStarsIn, today: ISODate): boolean {
    const st = snap.state;
    if (!st?.stars || snap.test) return false;
    const apps = mergeAppStars(st.stars.apps, incoming, st.stars.since, today);
    if (!apps) return false;
    commit({ ...st, stars: { ...st.stars, apps } });
    return true;
  },

  /**
   * Día especial (3.13): pone o quita el tipo de ese día. Lo que el tipo marca solo (🏔️ Aventura → Gym) se marca al
   * elegirlo y se desmarca al quitarlo (solo si lo marcó él). Devuelve cuántos de ese tipo hay en esa semana.
   */
  setSpecialDay(date: ISODate, typeId: string | null): { marked: string[]; inWeek: number } {
    let marked: string[] = [];
    let inWeek = 0;
    update((st) => {
      const s = st.settings;
      const prevMark = s.specialDays?.[date];
      const day = st.days[date] ?? { core: {}, extra: {} };
      const core = { ...day.core };
      const extra = { ...day.extra };
      for (const id of prevMark?.m ?? []) {
        delete core[id];
        delete extra[id];
      }
      const specialDays = { ...(s.specialDays ?? {}) };
      const type = typeId ? specialTypesOf(s).find((t) => t.id === typeId) : undefined;
      if (type) {
        const m: string[] = [];
        for (const id of type.marks ?? []) {
          const inCore = s.core.some((h) => h.id === id);
          const inExtra = s.extras.some((h) => h.id === id);
          if (inCore && !core[id]) {
            core[id] = true;
            m.push(id);
          } else if (!inCore && inExtra && !extra[id]) {
            extra[id] = true;
            m.push(id);
          }
        }
        const mark: SpecialDayMark = m.length ? { t: type.id, m } : { t: type.id };
        specialDays[date] = mark;
        marked = m;
        const w = weekOf(s.startDate, date);
        inWeek = Object.entries(specialDays).filter(([d, x]) => x.t === type.id && weekOf(s.startDate, d) === w).length;
      } else delete specialDays[date];
      return { ...st, settings: { ...s, specialDays }, days: { ...st.days, [date]: { ...day, core, extra, updatedAt: new Date().toISOString() } } };
    });
    return { marked, inWeek };
  },

  /** Guarda un tipo de día especial (nuevo o editado). */
  upsertSpecialType(t: SpecialDayType) {
    updateSettings((s) => {
      const list = specialTypesOf(s);
      const exists = list.some((x) => x.id === t.id);
      return { ...s, specialTypes: exists ? list.map((x) => (x.id === t.id ? t : x)) : [...list, t] };
    });
  },

  /** Quita un tipo. Si ya lo usaste, se oculta (esos días siguen contando igual). */
  removeSpecialType(id: string) {
    updateSettings((s) => {
      const used = Object.values(s.specialDays ?? {}).some((x) => x.t === id);
      const list = specialTypesOf(s);
      return { ...s, specialTypes: used ? list.map((x): SpecialDayType => (x.id === id ? { ...x, hidden: true } : x)) : list.filter((x) => x.id !== id) };
    });
  },

  newSpecialTypeId(): string {
    return newId('d');
  },

  setNumber(key: 'weeklyGoal' | 'dayGoal' | 'coreWeight' | 'fundPerWeek', value: number) {
    updateSettings((s) => ({ ...s, [key]: value }));
  },

  setExam(exam: ExamPeriod | null) {
    updateSettings((s) => ({ ...s, exam }));
  },

  setTrip(trip: TripMode | null) {
    updateSettings((s) => ({ ...s, trip }));
  },

  setTheme(theme: Settings['theme']) {
    updateSettings((s) => ({ ...s, theme }));
  },

  setAccent(accent: Accent) {
    updateSettings((s) => {
      const next = { ...s };
      if (accent === 'verde') delete next.accent;
      else next.accent = accent;
      return next;
    });
  },

  setTextSize(size: TextSize) {
    updateSettings((s) => {
      const next = { ...s };
      if (size === 'normal') delete next.textSize;
      else next.textSize = size;
      return next;
    });
  },

  setAutoLock(minutes: number) {
    updateSettings((s) => ({ ...s, autoLockMinutes: minutes }));
  },

  updateHabit(kind: HabitKind, id: string, patch: { name?: string; min?: string }) {
    updateSettings((s) => {
      const key = kind === 'core' ? 'core' : 'extras';
      return {
        ...s,
        [key]: s[key].map((h) => {
          if (h.id !== id) return h;
          const next: Habit = { ...h };
          if (patch.name !== undefined) {
            next.name = patch.name.slice(0, 80);
            delete next.levels; // si cambias el nombre a mano, deja de cambiar solo por semana
          }
          if (patch.min !== undefined) next.min = patch.min.slice(0, 140);
          return next;
        }),
      };
    });
  },

  addExtra(name: string) {
    const clean = name.trim().slice(0, 80);
    if (!clean) return;
    updateSettings((s) => (s.extras.length >= MAX_EXTRAS ? s : { ...s, extras: [...s.extras, { id: newId('h'), name: clean }] }));
  },

  moveExtra(id: string, dir: -1 | 1) {
    updateSettings((s) => {
      const i = s.extras.findIndex((h) => h.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= s.extras.length) return s;
      const extras = [...s.extras];
      [extras[i], extras[j]] = [extras[j]!, extras[i]!];
      return { ...s, extras };
    });
  },

  /** Guarda un secundario para vacaciones: deja de contar, pero su historial se conserva. */
  toVacation(id: string) {
    updateSettings((s) => {
      const h = s.extras.find((x) => x.id === id);
      if (!h) return s;
      return { ...s, extras: s.extras.filter((x) => x.id !== id), vacation: [...s.vacation, h] };
    });
  },

  fromVacation(id: string) {
    updateSettings((s) => {
      const h = s.vacation.find((x) => x.id === id);
      if (!h || s.extras.length >= MAX_EXTRAS) return s;
      return { ...s, vacation: s.vacation.filter((x) => x.id !== id), extras: [...s.extras, h] };
    });
  },

  markBackup() {
    updateSettings((s) => ({ ...s, lastBackupAt: new Date().toISOString() }));
  },
};

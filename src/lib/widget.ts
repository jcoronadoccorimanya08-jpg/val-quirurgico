/**
 * Puente con el widget de Android (app «Rachas»). Solo funciona cuando Val Q se abre desde esa app:
 * Chrome le entrega a la página un canal (postMessage con un MessagePort) y por ahí le mandamos el resumen
 * que muestra el widget después de cada cambio. Si no hay app nativa, no pasa nada.
 */
import { useSyncExternalStore } from 'react';
import { badgeBlocks, earnedTiers } from './badges';
import { addDays, diffDays, maxDate, minDate, rangeDates, type ISODate } from './dates';
import {
  buildSegments,
  countedHabits,
  cycleEnd,
  cyclePhase,
  dayNumber,
  dayPct,
  goalOn,
  doneOn,
  habitShown,
  isFreeDay,
  isSickDay,
  sickItemsOn,
  streakInfo,
  isWon,
  lastPlayableDay,
  neededToWin,
  planOn,
  segmentFor,
  segmentProgress,
  wonStreak,
} from './engine';
import { avisosMessage, parseAutoSleep, type AutoSleep } from './autoSleep';
import type { Accent, AppState, Avisos } from './types';
import { sendToRojo } from './rojo';

export interface WidgetDay {
  /** Fecha. */
  d: ISODate;
  /** Porcentaje del día (0–100). */
  p: number;
  /** Día ganado. */
  w: boolean;
}

/** Lo que muestra el widget en un día. */
export interface WidgetFrame {
  today: ISODate;
  dayNumber: number;
  cycleLength: number;
  /** Inicio del ciclo. */
  start: ISODate;
  streak: number;
  todayPct: number;
  todayWon: boolean;
  goal: number;
  /** Hábitos que faltan para ganar hoy: 0 si ya lo ganaste; null si hoy ya no alcanza o no es día del ciclo. */
  need: number | null;
  /** Hábitos que cuentan hoy y todavía no marcaste. */
  left: number;
  /** Últimos 14 días del ciclo (hasta hoy). */
  days: WidgetDay[];
  /** La semana del ciclo en la que estás: número, inicio, días, días ganados y meta. */
  week: { n: number; start: ISODate; len: number; won: number; goal: number } | null;
  /** Tu meta: el premio especial mientras no pase su fecha; después, el gran premio compartido. */
  prize?: { name: string; daysLeft: number };
  /** El núcleo de hoy: nombre corto, si ya lo marcaste y si cuenta (en el viaje puede no contar). */
  core: { n: string; done: boolean; counts: boolean }[];
  /** Frase según tu racha. */
  phrase: string;
  /** Insignias ganadas en el ciclo (1 = Bronce … 6 = Leyenda). */
  badges: number;
}

export interface WidgetPayload extends WidgetFrame {
  v: 1;
  app: 'valq';
  /** Color elegido en Ajustes → Apariencia. */
  accent: Accent;
  /** Modo prueba: el widget lo muestra tal cual, marcado como prueba. */
  test?: true;
  /** Mañana y pasado mañana tal como se verían sin abrir la app: así el widget cambia de día solo. */
  ahead: WidgetFrame[];
}

/** 3.14: nombres cortos de los hábitos de siempre en el widget (el núcleo ahora es más largo). */
const SHORT_BY_ID: Record<string, string> = {
  sueno: 'Dormir',
  rutina: 'Mañana',
  gym: 'Gym',
  estudio: 'Estudio',
  lectura30: 'Lectura',
  anki: 'Anki',
  meditar: 'Meditar',
  diario: 'Diario',
  noche: 'Noche',
  // 3.15
  gracias: 'Gracias',
  atrium: 'Atrium',
  ajedrez: 'Ajedrez',
  sudoku: 'Sudoku',
  ropa: 'Ropa',
  cuarto: 'Cuarto',
  programa: 'Código',
  compras: 'Compras',
  revision: 'Revisión',
};

export function shortFor(h: { id: string; name: string }): string {
  return SHORT_BY_ID[h.id] ?? shortName(h.name);
}

/** «Gym (versión mínima)» → «Gym». */
export function shortName(name: string): string {
  const first = name.trim().split(/[\s(·,–-]+/)[0] ?? name;
  return first.length > 8 ? `${first.slice(0, 7)}…` : first;
}

/** Frase del widget según cómo vas. Sin culpa: un día malo es información. */
export function streakPhrase(o: { started: boolean; streak: number; todayWon: boolean; yesterdayWon: boolean; dayNumber: number }): string {
  if (!o.started) return 'Tu ciclo está por empezar';
  if (o.todayWon) return o.streak >= 7 ? '¡Gran racha! Día ganado' : '¡Día ganado!';
  if (o.streak >= 14) return 'Imparable: cuida tu racha';
  if (o.streak >= 7) return '¡Gran racha! Hoy también';
  if (o.streak >= 3) return 'Vas encendido, sigue';
  if (o.streak >= 1) return 'Buen comienzo, sigue';
  if (o.dayNumber > 1 && !o.yesterdayWon) return 'Hoy no se negocia';
  return 'Hoy empieza tu racha';
}

export function buildWidgetFrame(state: AppState, today: ISODate): WidgetFrame {
  const s = state.settings;
  const phase = cyclePhase(s, today);
  const active = phase === 'active';
  const ref = lastPlayableDay(s, today);
  const days =
    phase === 'before' ? [] : rangeDates(maxDate(s.startDate, addDays(ref, -13)), minDate(ref, cycleEnd(s))).map((d) => ({ d, p: Math.round(dayPct(s, state.days, d)), w: isWon(s, state.days, d) }));
  const counted = countedHabits(s, today);
  const needed = active ? neededToWin(s, state.days, today) : null;
  const segs = buildSegments(s);
  const seg = phase === 'before' ? segs[0] : segmentFor(segs, ref);
  const prog = seg ? segmentProgress(seg, s, state.days, ref) : null;
  const streak = wonStreak(s, state.days, today);
  const todayWon = active && isWon(s, state.days, today);
  const day = phase === 'before' ? 0 : Math.min(s.cycleLength, dayNumber(s.startDate, today));
  const yesterday = addDays(today, -1);
  const coreIds = new Set(counted.core.map((h) => h.id));
  const frame: WidgetFrame = {
    today,
    dayNumber: day,
    cycleLength: s.cycleLength,
    start: s.startDate,
    streak,
    todayPct: active ? Math.round(dayPct(s, state.days, today)) : 0,
    todayWon,
    goal: goalOn(s, today),
    need: needed ? needed.core + needed.extra : null,
    left: active ? counted.core.filter((h) => !doneOn(state.days, today, h)).length + counted.extras.filter((h) => !doneOn(state.days, today, h)).length : 0,
    days,
    week: seg && prog ? { n: seg.index, start: seg.start, len: seg.length, won: prog.completed, goal: seg.goal } : null,
    // El núcleo de ese día (3.14: los de fin de semana solo el sábado o el domingo).
    core: planOn(s, today)
      .core.filter((h) => habitShown(s, h, today))
      .map((h) => ({ n: shortFor(h), done: active && doneOn(state.days, today, h), counts: coreIds.has(h.id) })),
    phrase: streakPhrase({ started: phase !== 'before', streak, todayWon, yesterdayWon: yesterday >= s.startDate && isWon(s, state.days, yesterday), dayNumber: day }),
    badges: earnedTiers(badgeBlocks(s, state.days, today)).length,
  };
  // Enfermo: el widget muestra los mínimos del día en vez del núcleo.
  if (active && isSickDay(state.days, today)) {
    const done = state.days[today]?.sickDone ?? {};
    const items = sickItemsOn(state.days, today);
    frame.core = items.map((x) => ({ n: x.short, done: Boolean(done[x.id]), counts: true }));
    frame.left = items.filter((x) => !done[x.id]).length;
    frame.phrase = todayWon ? '¡Día ganado! Ahora descansa' : 'Modo enfermo: cuídate';
  } else if (active && isFreeDay(state.days, today)) {
    // 3.15: día libre, nada que marcar.
    frame.left = 0;
    frame.phrase = 'Día libre: disfruta';
  } else if (active && !todayWon && streakInfo(s, state.days, today).frozen) {
    frame.phrase = '❄️ Racha congelada: hoy la retomas';
  }
  const sp = s.special;
  if (sp && !sp.claimedAt && sp.date && today <= sp.date) frame.prize = { name: sp.name, daysLeft: diffDays(today, sp.date) };
  else if (s.grand) frame.prize = { name: s.grand.name, daysLeft: Math.max(0, diffDays(today, cycleEnd(s))) };
  return frame;
}

/** Cuántos días adelantados se mandan (por si no abres la app): mañana y pasado mañana. */
export const AHEAD_DAYS = 2;

export function buildWidgetPayload(state: AppState, today: ISODate, opts: { test?: boolean } = {}): WidgetPayload {
  const payload: WidgetPayload = {
    v: 1,
    app: 'valq',
    ...buildWidgetFrame(state, today),
    accent: state.settings.accent ?? 'verde',
    // En modo prueba la fecha es simulada: el widget no la cambia solo.
    ahead: opts.test ? [] : Array.from({ length: AHEAD_DAYS }, (_, i) => buildWidgetFrame(state, addDays(today, i + 1))),
  };
  if (opts.test) payload.test = true;
  return payload;
}

// ---------- Canal con la app «Rachas» ----------

/** Paquete de la app nativa «Rachas». */
const APP_PACKAGE = 'io.github.jcoronadoccorimanya08.rachas';

/**
 * ¿El origen es el de Chrome hablando en nombre de la app «Rachas»? Chrome actual lo manda como
 * «android-app://<sitio>» (el origen solo guarda el sitio, sin el paquete); versiones anteriores, como
 * «android-app://<sitio>/<paquete>» o «android-app://<paquete>». Chrome solo abre este canal a una app que
 * assetlinks.json verifica para este sitio, y ahí solo está Rachas. Una página web no puede fingir este origen.
 */
export function isRachasOrigin(origin: string, self: string): boolean {
  if (origin === self) return true;
  if (!origin.startsWith('android-app://')) return false;
  const parts = origin.slice('android-app://'.length).split(/[/?#]/);
  let host = '';
  try {
    host = new URL(self).host;
  } catch {
    /* sin sitio propio */
  }
  return parts.includes(APP_PACKAGE) || (host !== '' && parts[0] === host);
}

/** El primer mensaje del canal: lo manda Chrome (sin ventana de origen), con un solo puerto y con el origen de Rachas. */
export function isRachasChannel(e: { origin: string; source: unknown; ports: readonly unknown[] | null }, self: string): boolean {
  return e.source === null && !!e.ports && e.ports.length === 1 && isRachasOrigin(e.origin, self);
}

/** off: no hay app nativa · connecting: llegó el canal · ready: la app respondió · saved: el widget guardó tu resumen. */
export type BridgeStatus = 'off' | 'connecting' | 'ready' | 'saved';

let port: MessagePort | null = null;
let last: string | null = null;
let lastAvisos: string | null = null;
let autoSleep: AutoSleep | null = null;
const sleepListeners = new Set<() => void>();

/** Lo que mandó Rachas de tu sueño (null si todavía no llegó o no se abrió desde Rachas). */
export function useAutoSleep(): AutoSleep | null {
  return useSyncExternalStore(
    (cb) => {
      sleepListeners.add(cb);
      return () => sleepListeners.delete(cb);
    },
    () => autoSleep,
    () => null,
  );
}
let started = false;
let status: BridgeStatus = 'off';
const listeners = new Set<() => void>();

function setStatus(next: BridgeStatus) {
  if (status === next) return;
  status = next;
  for (const f of listeners) f();
}

/** Estado del canal con el widget, para mostrarlo en Ajustes. */
export function useBridgeStatus(): BridgeStatus {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => status,
    () => 'off',
  );
}

/** Escucha el canal de la app nativa. Se llama al cargar la página, antes de que Chrome entregue el puerto. */
export function initWidgetBridge(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('message', (e: MessageEvent) => {
    if (!isRachasChannel(e, window.location.origin)) return;
    port = e.ports[0]!;
    port.onmessage = (m: MessageEvent) => {
      const text = typeof m.data === 'string' ? m.data : '';
      if (text.startsWith('{')) {
        // Rachas: tu sueño (solo horas).
        const s = parseAutoSleep(text);
        if (s) {
          autoSleep = s;
          for (const f of sleepListeners) f();
        }
      } else if (text.startsWith('rachas:ok')) {
        setStatus('saved');
      } else if (text.startsWith('rachas:avisos')) {
        // Rachas guardó las horas de tus avisos.
      } else if (text.startsWith('rachas:')) {
        // «hola»: la app ya escucha. Lo que se mandó antes pudo perderse, así que se manda otra vez.
        if (status !== 'saved') setStatus('ready');
        if (last) sendRaw(last);
        if (lastAvisos) sendRaw(lastAvisos);
      }
    };
    setStatus('connecting');
    if (last) sendRaw(last);
    if (lastAvisos) sendRaw(lastAvisos);
  });
}

/** Paquete con el que Chrome abre la app desde «Rachas» (document.referrer). */
const RACHAS_REFERRER = `android-app://${APP_PACKAGE}`;

export type WidgetHintKind = 'outside' | 'failed' | null;

/**
 * ¿Avisar que el widget no se actualiza? Solo en Android, abierta como app, si pasados unos segundos no llegó
 * el canal: «outside» si se abrió sin pasar por Rachas (por ejemplo, con el ícono que instaló Chrome),
 * «failed» si se abrió desde Rachas y aun así no conectó.
 */
export function widgetHint(o: { android: boolean; standalone: boolean; waited: boolean; status: BridgeStatus; referrer: string }): WidgetHintKind {
  if (!o.android || !o.standalone || !o.waited || o.status !== 'off') return null;
  return o.referrer.startsWith(RACHAS_REFERRER) ? 'failed' : 'outside';
}

function sendRaw(msg: string) {
  try {
    port?.postMessage(msg);
  } catch {
    port = null;
  }
}

export function sendWidget(payload: WidgetPayload): void {
  last = JSON.stringify(payload);
  sendRaw(last);
  sendToRojo(last);
}

/** Avisos del celular: solo las horas. Rachas los programa. */
export function sendAvisos(a: Avisos | undefined): void {
  lastAvisos = avisosMessage(a);
  sendRaw(lastAvisos);
}

/** Pide otra vez el sueño (por ejemplo, al volver de darle el permiso a Rachas). */
export function askSleep(): void {
  sendRaw('rachas:sueno');
}

/** Abre «Acceso a datos de uso» para Rachas (solo funciona en el teléfono con Rachas instalada). */
export const SLEEP_PERMISSION_URL = `intent://sueno#Intent;scheme=rachas;package=${APP_PACKAGE};end`;

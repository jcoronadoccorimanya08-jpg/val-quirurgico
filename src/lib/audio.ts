/**
 * Audio de la rutina (3.14, pedido de la persona): un audio tuyo que suena en un paso de la rutina guiada (por
 * ejemplo, en «Agradecimiento y afirmaciones»). Se guarda SOLO en este dispositivo, cifrado con la llave de tus datos,
 * en IndexedDB y sin internet: no va en la sincronización ni en el respaldo (pesa mucho), así que en la tablet se
 * elige aparte. Nunca va en el código ni en el sitio.
 *
 * El cifrado lo hace el store (sealForDevice / openForDevice) y llega como parámetro: así este archivo no depende
 * del store.
 */
import { createStore, del, get, set } from 'idb-keyval';
import { audioTypeOf, looksLikeAudio } from './picker';

const db = typeof indexedDB !== 'undefined' ? createStore('val-quirurgico-audio', 'audio') : null;
const KEY = 'rutina';
/** Hasta 40 MB (un audio de 5 minutos pesa unos 9 MB). */
export const AUDIO_MAX_BYTES = 40 * 1024 * 1024;

export interface AudioMeta {
  /** Hábito con rutina guiada donde suena («rutina»). */
  habit: string;
  /** Paso de la rutina (desde 0). */
  step: number;
  name: string;
  type: string;
  size: number;
  at: string;
}

export interface Box {
  iv: Uint8Array<ArrayBuffer>;
  ct: ArrayBuffer;
}

interface AudioRecord {
  v: 1;
  meta: Box;
  file: Box;
}

export type Seal = (bytes: Uint8Array<ArrayBuffer>) => Promise<Box | null>;
export type Open = (box: Box) => Promise<ArrayBuffer | null>;

const enc = new TextEncoder();
const dec = new TextDecoder();

// Lo que se sabe del audio, compartido entre Ajustes y la rutina (undefined = todavía no se leyó).
let cached: AudioMeta | null | undefined;
const subs = new Set<() => void>();
export const audioMetaNow = (): AudioMeta | null | undefined => cached;
export function onAudioMeta(cb: () => void): () => void {
  subs.add(cb);
  return () => subs.delete(cb);
}
function publish(m: AudioMeta | null): void {
  cached = m;
  for (const f of subs) f();
}

function isBox(v: unknown): v is Box {
  const b = v as Box;
  return Boolean(b) && b.iv instanceof Uint8Array && b.ct instanceof ArrayBuffer;
}

async function readRecord(): Promise<AudioRecord | null> {
  if (!db) return null;
  try {
    const r = (await get(KEY, db)) as AudioRecord | undefined;
    return r && r.v === 1 && isBox(r.meta) && isBox(r.file) ? r : null;
  } catch {
    return null;
  }
}

export function parseMeta(raw: unknown): AudioMeta | null {
  const m = raw as Partial<AudioMeta> | null;
  if (!m || typeof m.habit !== 'string' || typeof m.step !== 'number' || !Number.isInteger(m.step) || m.step < 0 || m.step > 9) return null;
  return { habit: m.habit, step: m.step, name: String(m.name ?? 'Audio').slice(0, 120), type: String(m.type ?? 'audio/mpeg').slice(0, 60), size: Number(m.size) || 0, at: String(m.at ?? '').slice(0, 40) };
}

async function sealMeta(meta: AudioMeta, seal: Seal): Promise<Box | null> {
  return seal(enc.encode(JSON.stringify(meta)));
}

/** El paso por defecto: el de las afirmaciones si existe; si no, el primero. */
export function defaultStep(steps: { name: string }[]): number {
  const i = steps.findIndex((x) => /afirmaci/i.test(x.name));
  return i >= 0 ? i : 0;
}

/** Guarda tu audio (reemplaza el anterior). Devuelve lo guardado, o un texto con el problema. */
export async function saveAudio(file: Blob & { name?: string }, where: { habit: string; step: number }, seal: Seal): Promise<AudioMeta | string> {
  if (!db) return 'Este navegador no deja guardar el audio.';
  if (file.size > AUDIO_MAX_BYTES) return 'El audio pesa más de 40 MB. Usa uno más corto o más liviano.';
  // 3.15: Android a veces manda el audio sin tipo o como «application/octet-stream» (notas de voz, .opus, .m4a):
  // se acepta por la extensión.
  if (!looksLikeAudio(file)) return 'Ese archivo no es un audio. Prueba con un mp3 o m4a.';
  const bytes = new Uint8Array(await file.arrayBuffer());
  const meta: AudioMeta = { ...where, name: (file.name ?? 'Audio').slice(0, 120), type: audioTypeOf(file), size: file.size, at: new Date().toISOString() };
  const [m, f] = await Promise.all([sealMeta(meta, seal), seal(bytes)]);
  if (!m || !f) return 'Desbloquea la app para guardar el audio.';
  try {
    await set(KEY, { v: 1, meta: m, file: f } satisfies AudioRecord, db);
  } catch {
    return 'No hay espacio en el teléfono para guardar el audio.';
  }
  publish(meta);
  return meta;
}

/** Lo que se sabe de tu audio (sin abrir el archivo), o null si no hay o no se puede abrir con esta llave. */
export async function readAudioMeta(open: Open): Promise<AudioMeta | null> {
  const r = await readRecord();
  let meta: AudioMeta | null = null;
  const raw = r ? await open(r.meta) : null;
  try {
    meta = raw ? parseMeta(JSON.parse(dec.decode(raw))) : null;
  } catch {
    meta = null;
  }
  publish(meta);
  return meta;
}

/** Cambia el paso donde suena (sin tocar el archivo). */
export async function setAudioStep(step: number, open: Open, seal: Seal): Promise<AudioMeta | null> {
  const r = await readRecord();
  if (!r || !db) return null;
  const meta = await readAudioMeta(open);
  if (!meta) return null;
  const next = { ...meta, step };
  const m = await sealMeta(next, seal);
  if (!m) return null;
  await set(KEY, { ...r, meta: m }, db);
  publish(next);
  return next;
}

/** El audio listo para sonar (una dirección blob: que hay que soltar con URL.revokeObjectURL al terminar). */
export async function audioUrl(open: Open): Promise<string | null> {
  const r = await readRecord();
  if (!r) return null;
  const [rawMeta, rawFile] = await Promise.all([open(r.meta), open(r.file)]);
  if (!rawFile) return null;
  let type = 'audio/mpeg';
  try {
    type = parseMeta(JSON.parse(dec.decode(rawMeta ?? new ArrayBuffer(0))))?.type ?? type;
  } catch {
    /* sin tipo: mp3 */
  }
  return URL.createObjectURL(new Blob([rawFile], { type }));
}

export async function removeAudio(): Promise<void> {
  publish(null);
  if (!db) return;
  try {
    await del(KEY, db);
  } catch {
    /* nada que borrar */
  }
}

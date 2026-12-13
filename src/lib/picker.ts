/**
 * 3.15: elegir un archivo sin que la app se bloquee.
 *
 * En Android, al abrir el selector de archivos la página pasa a segundo plano. Al volver, el bloqueo automático
 * (sobre todo con «al salir») cerraba la app y borraba la llave de tus datos de la memoria: por eso el audio de la
 * rutina de la mañana no se guardaba («no me deja elegir el audio»). Mientras eliges un archivo (hasta 10 minutos),
 * la app no se bloquea al volver. La cortina de privacidad igual se pone.
 */
const HOLD_MS = 10 * 60_000;
let until = 0;

/** Llamar justo antes de abrir el selector de archivos. */
export function holdLockForPicker(now = Date.now()): void {
  until = now + HOLD_MS;
}

/** ¿Se está eligiendo un archivo? (se consume al volver: la próxima salida ya bloquea normal). */
export function takePickerHold(now = Date.now()): boolean {
  const held = now < until;
  until = 0;
  return held;
}

/** Tipos de audio que Android a veces manda sin tipo o como «application/octet-stream». */
const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|amr|3gp|3gpp|flac|weba|webm|mp4|mpeg|mpga)$/i;

/** ¿Es un audio? Por su tipo o, si el teléfono no lo dice, por la extensión del nombre. */
export function looksLikeAudio(file: { type?: string; name?: string }): boolean {
  const t = (file.type ?? '').toLowerCase();
  if (t.startsWith('audio/') || t.startsWith('video/')) return true;
  if (!t || t === 'application/octet-stream' || t === 'application/ogg') return AUDIO_EXT.test(file.name ?? '') || t === 'application/ogg';
  return false;
}

/** El tipo para reproducirlo: el del archivo, o uno según la extensión. */
export function audioTypeOf(file: { type?: string; name?: string }): string {
  const t = (file.type ?? '').toLowerCase();
  if (t.startsWith('audio/') || t.startsWith('video/')) return t;
  const ext = /\.([a-z0-9]+)$/i.exec(file.name ?? '')?.[1]?.toLowerCase();
  const map: Record<string, string> = { m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', amr: 'audio/amr', '3gp': 'audio/3gpp', '3gpp': 'audio/3gpp', flac: 'audio/flac', weba: 'audio/webm', webm: 'audio/webm', mp4: 'audio/mp4' };
  return (ext && map[ext]) || 'audio/mpeg';
}

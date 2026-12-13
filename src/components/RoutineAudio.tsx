/**
 * Tu audio en la rutina guiada (3.14): se elige en Ajustes (rutina de la mañana) y en la rutina aparece «▶ Tu audio»
 * en el paso elegido. Tú le das play: nunca suena solo. Sigue sonando aunque pases al siguiente paso.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { audioMetaNow, audioUrl, defaultStep, onAudioMeta, readAudioMeta, removeAudio, saveAudio, setAudioStep, type AudioMeta } from '../lib/audio';
import { haptic, toast } from '../lib/feedback';
import { holdLockForPicker } from '../lib/picker';
import { openForDevice, sealForDevice } from '../lib/store';
import type { Habit } from '../lib/types';

export function useAudioMeta(): AudioMeta | null {
  const m = useSyncExternalStore(onAudioMeta, audioMetaNow, audioMetaNow);
  useEffect(() => {
    if (audioMetaNow() === undefined) void readAudioMeta(openForDevice);
  }, []);
  return m ?? null;
}

const mmss = (sec: number) => {
  const t = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

const mb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;

/** El paso donde suena (si cambiaste los pasos y ya no existe, el último). */
export function audioStepFor(meta: AudioMeta | null, habit: Habit): number | null {
  const n = habit.guide?.steps.length ?? 0;
  if (!meta || meta.habit !== habit.id || !n) return null;
  return Math.min(meta.step, n - 1);
}

/** Reproductor de la rutina: el audio se descifra recién cuando le das play. */
export function useRoutinePlayer() {
  const el = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  useEffect(
    () => () => {
      el.current?.pause();
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );
  const toggle = async () => {
    haptic(8);
    if (el.current && !el.current.paused) {
      el.current.pause();
      return;
    }
    if (!el.current) {
      setLoading(true);
      const u = await audioUrl(openForDevice);
      setLoading(false);
      if (!u) {
        toast('No se pudo abrir tu audio. Elígelo de nuevo en Ajustes.');
        return;
      }
      url.current = u;
      const a = new Audio(u);
      a.addEventListener('play', () => setPlaying(true));
      a.addEventListener('pause', () => setPlaying(false));
      a.addEventListener('ended', () => setPlaying(false));
      a.addEventListener('timeupdate', () => setPos(a.currentTime));
      a.addEventListener('loadedmetadata', () => setDur(a.duration));
      el.current = a;
    }
    try {
      await el.current.play();
    } catch {
      toast('No se pudo reproducir el audio.');
    }
  };
  return { playing, loading, pos, dur, toggle, started: Boolean(el.current) };
}

export function RoutineAudioButton({ player }: { player: ReturnType<typeof useRoutinePlayer> }) {
  const { playing, loading, pos, dur, toggle } = player;
  return (
    <button type="button" className="btn block routine-ok routine-audio" aria-pressed={playing} onClick={() => void toggle()}>
      {loading ? 'Abriendo tu audio…' : playing ? '⏸ Pausar tu audio' : '🎧 ▶ Tu audio'}
      {dur > 0 && (
        <span className="fine">
          {' '}
          · {mmss(pos)} / {mmss(dur)}
        </span>
      )}
    </button>
  );
}

/** Ajustes: elegir, cambiar o quitar tu audio y en qué paso suena. */
export function AudioSettings({ habit }: { habit: Habit }) {
  const meta = useAudioMeta();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const steps = habit.guide?.steps ?? [];
  const step = audioStepFor(meta, habit);
  const pick = async (file: File) => {
    setBusy(true);
    const r = await saveAudio(file, { habit: habit.id, step: step ?? defaultStep(steps) }, sealForDevice);
    setBusy(false);
    if (typeof r === 'string') toast(r);
    else toast('Audio guardado, cifrado y solo en este teléfono.', 'success');
  };
  return (
    <div className="routine-audio-edit">
      <div className="txt">
        <b>🎧 Tu audio</b>
        <span>
          {meta && step !== null
            ? `${meta.name} · ${mb(meta.size)} · suena en el paso ${step + 1}, cuando le das play.`
            : 'Un audio tuyo (por ejemplo, tus afirmaciones). Se guarda cifrado solo en este teléfono, sin internet. En la tablet se elige aparte.'}
        </span>
      </div>
      <input
        ref={input}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.amr,.3gp,.flac"
        hidden
        aria-label="Elegir audio"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void pick(f);
        }}
      />
      <div className="btn-row">
        <button
          type="button"
          className="btn sm"
          disabled={busy}
          onClick={() => {
            // 3.15: que la app no se bloquee mientras eliges el audio (si no, al volver se perdía).
            holdLockForPicker();
            input.current?.click();
          }}
        >
          {busy ? 'Guardando…' : meta && step !== null ? 'Cambiar audio' : 'Elegir audio'}
        </button>
        {meta && step !== null && (
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => {
              void removeAudio();
              toast('Audio quitado de este teléfono.');
            }}
          >
            Quitar
          </button>
        )}
      </div>
      {meta && step !== null && steps.length > 1 && (
        <label className="lbl-field">
          <span>Suena en</span>
          <select className="field" value={step} aria-label="Paso donde suena tu audio" onChange={(e) => void setAudioStep(Number(e.target.value), openForDevice, sealForDevice)}>
            {steps.map((x, i) => (
              <option key={i} value={i}>
                {`${i + 1}. ${x.name}`}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

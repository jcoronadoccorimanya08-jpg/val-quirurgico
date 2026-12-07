/**
 * Rutina guiada: un paso a la vez y solo «Listo». Si te pasas del tiempo, igual cuenta (es un hábito, no un
 * examen). Al terminar: «Completada en 31 min · sáb 29 nov · 6:04 → 6:35», y el hábito se marca solo.
 */
import { useEffect, useRef, useState } from 'react';
import { celebrate } from './Confetti';
import { Icon } from './Icon';
import { AudioSettings, audioStepFor, RoutineAudioButton, useAudioMeta, useRoutinePlayer } from './RoutineAudio';
import { formatLong, type ISODate } from '../lib/dates';
import { haptic, toast } from '../lib/feedback';
import { clockOf, currentStep, plannedMinutes, summarize, type RoutineSummary } from '../lib/routine';
import { actions } from '../lib/store';
import type { Habit, HabitGuide, RoutineRun, RoutineStep } from '../lib/types';

const mmss = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

function lateText(sum: RoutineSummary, at: string): string {
  if (!at) return '';
  if (Math.abs(sum.late) <= 5) return `a tu hora (${at})`;
  return sum.late > 0 ? `${sum.late} min después de tus ${at}` : `${-sum.late} min antes de tus ${at}`;
}

/** La línea debajo del hábito: empezar, seguir o cómo te fue. */
export function RoutineLine({ habit, run, date, today, onOpen, compact = false }: { habit: Habit; run: RoutineRun | undefined; date: ISODate; today: ISODate; onOpen: () => void; compact?: boolean }) {
  const g = habit.guide;
  if (!g) return null;
  const sum = run ? summarize(run, g) : null;
  if (sum) {
    return (
      <button type="button" className="routine-line done" onClick={onOpen}>
        <Icon name="check" size={16} /> Completada en <b>{sum.total} min</b> · {sum.from} → {sum.to}
      </button>
    );
  }
  if (date !== today) return null;
  const step = currentStep(run, g);
  // 3.14: una rutina de un solo paso es un cronómetro (la lectura de 30 min).
  const timer = g.steps.length === 1;
  const text = timer
    ? run
      ? 'Seguir el cronómetro'
      : `Empezar cronómetro · ${plannedMinutes(g)} min`
    : run && step
      ? `Seguir tu rutina (paso ${step + 1} de ${g.steps.length})`
      : `Empezar rutina guiada · ${plannedMinutes(g)} min`;
  // En la lista de hábitos va discreta; arriba (en la mañana o en la noche), como botón grande.
  return (
    <button type="button" className={compact ? 'routine-line start' : 'btn primary block routine-start'} onClick={onOpen}>
      ▶ {text}
    </button>
  );
}

/** Pantalla completa de la rutina. Mientras está abierta, la pantalla no se apaga. */
export function RoutineOverlay({ habit, run, date, onClose }: { habit: Habit; run: RoutineRun | undefined; date: ISODate; onClose: () => void }) {
  const g = habit.guide as HabitGuide;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!run) actions.startRoutine(date, habit.id);
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock
      ?.request('screen')
      .then((l) => (lock = l))
      .catch(() => undefined);
    return () => {
      window.clearInterval(id);
      void lock?.release().catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const sum = run ? summarize(run, g) : null;
  const i = currentStep(run, g) ?? g.steps.length;
  const step: RoutineStep | undefined = g.steps[i];
  const since = run ? (run.done[i - 1] ?? run.start) : now;
  const stepMs = Math.max(0, now - since);
  const over = step ? stepMs > step.min * 60_000 : false;
  // 3.14: tu audio (si lo elegiste para este paso) y un aviso suave cuando se cumple el tiempo del paso.
  const audioStep = audioStepFor(useAudioMeta(), habit);
  const player = useRoutinePlayer();
  const showAudio = audioStep !== null && (i === audioStep || player.playing);
  const wasOver = useRef(over);
  useEffect(() => {
    if (over && !wasOver.current) haptic([30, 80, 30]);
    wasOver.current = over;
  }, [over]);

  const done = (alt: boolean) => {
    haptic(15);
    if (actions.routineStep(date, habit.id, g.steps.length, alt)) {
      celebrate('day');
      toast(`${habit.name}: ¡completada!`, 'reward');
    }
  };

  return (
    <div className="routine-overlay" role="dialog" aria-modal="true" aria-label={habit.name}>
      <header className="routine-top">
        <span>
          <b>{habit.name}</b>
          <span className="fine">{sum ? 'Completada' : `Paso ${Math.min(i + 1, g.steps.length)} de ${g.steps.length}`}</span>
        </span>
        <button type="button" className="icon-btn" aria-label={sum ? 'Cerrar' : 'Seguir después'} onClick={onClose}>
          <Icon name="x" />
        </button>
      </header>

      {sum ? (
        <div className="routine-body">
          <p className="routine-emoji" aria-hidden="true">
            🎉
          </p>
          <h2 className="routine-title">Completada en {sum.total} min</h2>
          <p className="routine-when">
            {formatLong(date)} · {sum.from} → {sum.to}
          </p>
          <p className="fine">{g.at ? `Empezaste ${lateText(sum, g.at)}. ` : ''}Lo que cuenta es hacerlo.</p>
          {player.playing && <RoutineAudioButton player={player} />}
          <ul className="routine-steps">
            {sum.steps.map((x, k) => (
              <li key={k}>
                <span>{x.name}</span>
                <span className={x.real > x.planned ? 'over' : ''}>
                  {x.real} de {x.planned} min
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className="btn primary block routine-ok" onClick={onClose}>
            Listo
          </button>
        </div>
      ) : step ? (
        <div className="routine-body">
          <div className="routine-dots" aria-hidden="true">
            {g.steps.map((_, k) => (
              <i key={k} className={k < i ? 'on' : k === i ? 'now' : ''} />
            ))}
          </div>
          <h2 className="routine-title">{step.name}</h2>
          <p className="routine-plan">Te das {step.min} min</p>
          <p className={`routine-clock ${over ? 'over' : ''}`} role="timer" aria-label={`Llevas ${mmss(stepMs)} en este paso`}>
            {mmss(stepMs)}
          </p>
          <div className="routine-bar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, (stepMs / (step.min * 60_000)) * 100)}%` }} />
          </div>
          <p className="fine">{over ? 'Sin apuro: lo que cuenta es hacerlo.' : run ? `Empezaste a las ${clockOf(run.start)}` : ' '}</p>
          <div className="routine-actions">
            {showAudio && <RoutineAudioButton player={player} />}
            <button type="button" className="btn primary block routine-ok" onClick={() => done(false)}>
              ✓ Listo
            </button>
            {step.alt && (
              <button type="button" className="btn block routine-ok" onClick={() => done(true)}>
                ✓ {step.alt}
              </button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Ajustes: los pasos (nombre, minutos y otra opción) y la hora en que piensas empezar. */
export function RoutineEditor({ habit }: { habit: Habit }) {
  const g = habit.guide;
  const [draft, setDraft] = useState<HabitGuide | null>(null);
  if (!g) return null;
  const cur = draft ?? g;
  const put = (next: HabitGuide) => setDraft(next);
  const step = (k: number, patch: Partial<RoutineStep>) => put({ ...cur, steps: cur.steps.map((x, j) => (j === k ? { ...x, ...patch } : x)) });
  return (
    <div className="routine-edit">
      {habit.id === 'rutina' && <AudioSettings habit={habit} />}
      <label className="routine-at">
        <span>Empiezas a las</span>
        <input className="field time-field" type="time" value={cur.at} onChange={(e) => e.target.value && put({ ...cur, at: e.target.value })} />
      </label>
      {cur.steps.map((x, k) => (
        <div key={k} className="routine-step-edit">
          <input className="field" value={x.name} maxLength={80} aria-label={`Paso ${k + 1}`} onChange={(e) => step(k, { name: e.target.value })} />
          <input className="field min-field" inputMode="numeric" value={String(x.min)} aria-label={`Minutos del paso ${k + 1}`} onChange={(e) => step(k, { min: Math.max(1, Math.min(120, Number(e.target.value.replace(/\D/g, '')) || 1)) })} />
          <input className="field" value={x.alt ?? ''} maxLength={60} placeholder="Otra opción (opcional)" aria-label={`Otra opción del paso ${k + 1}`} onChange={(e) => step(k, { alt: e.target.value || undefined })} />
          <button type="button" className="icon-btn" aria-label={`Quitar el paso ${k + 1}`} disabled={cur.steps.length <= 1} onClick={() => put({ ...cur, steps: cur.steps.filter((_, j) => j !== k) })}>
            <Icon name="x" size={18} />
          </button>
        </div>
      ))}
      <div className="btn-row">
        <button type="button" className="btn" disabled={cur.steps.length >= 10} onClick={() => put({ ...cur, steps: [...cur.steps, { name: 'Nuevo paso', min: 5 }] })}>
          + Paso
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!draft || cur.steps.some((x) => !x.name.trim())}
          onClick={() => {
            actions.setGuide(habit.id, { ...cur, steps: cur.steps.map((x) => ({ ...x, name: x.name.trim(), ...(x.alt?.trim() ? { alt: x.alt.trim() } : {}) })) });
            setDraft(null);
            toast('Rutina guardada.', 'success');
          }}
        >
          Guardar · {plannedMinutes(cur)} min
        </button>
      </div>
    </div>
  );
}

/**
 * «Mi sueño» en Hoy: con 3 toques (me dormí, me levanté y, si hubo, la siesta) ves cuánto dormiste. Si te fuiste
 * a la cama hasta las 00:00, «Dormir» se marca solo. Va en el día en que te levantas.
 */
import { useEffect, useState } from 'react';
import { BED_CHIPS, NAP_AT_CHIPS, NAP_MIN_CHIPS, WAKE_CHIPS } from '../lib/config';
import { addDays, weekdayShort, type ISODate } from '../lib/dates';
import { haptic, toast } from '../lib/feedback';
import { hm, isHHMM, napMinutes, nightMinutes } from '../lib/sleep';
import { napKey, nightKey, proposals } from '../lib/autoSleep';
// napKey sigue para las siestas que Rachas proponía antes de la 3.15 (ya no propone ninguna).
import { actions } from '../lib/store';
import type { SleepLog } from '../lib/types';
import { SLEEP_PERMISSION_URL, useAutoSleep, useBridgeStatus } from '../lib/widget';

function Chips({ label, chips, value, disabled, onPick }: { label: string; chips: readonly string[]; value?: string; disabled: boolean; onPick: (v: string) => void }) {
  const [other, setOther] = useState(false);
  const custom = value && !chips.includes(value);
  return (
    <div className="sleep-row" role="group" aria-label={label}>
      <span className="sleep-lbl">{label}</span>
      <div className="sleep-chips">
        {chips.map((c) => (
          <button key={c} type="button" className="chip-btn" aria-pressed={value === c} disabled={disabled} onClick={() => onPick(c)}>
            {c}
          </button>
        ))}
        {other || custom ? (
          <input
            className="field time-field"
            type="time"
            aria-label={`${label}: otra hora`}
            defaultValue={value ?? ''}
            disabled={disabled}
            onChange={(e) => {
              if (isHHMM(e.target.value)) onPick(e.target.value);
            }}
          />
        ) : (
          <button type="button" className="chip-btn" disabled={disabled} onClick={() => setOther(true)}>
            Otra…
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * 3.15: «Voy a descansar» (pedido de la persona): las siestas van solo a mano. Tocas al acostarte y «Ya desperté» al
 * levantarte; se anota sola con su hora y sus minutos. La noche la detecta Rachas.
 */
export function NapButton({ date, napStart }: { date: ISODate; napStart?: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!napStart) return;
    const id = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(id);
  }, [napStart]);
  if (napStart) {
    const min = Math.max(0, Math.round((Date.now() - napStart) / 60_000));
    return (
      <div className="nap-now" role="group" aria-label="Siesta en curso">
        <button
          type="button"
          className="btn primary block"
          onClick={() => {
            const m = actions.endNap(date);
            haptic(10);
            toast(`☕ Siesta de ${m} min anotada en «Mi sueño».`, 'success');
          }}
        >
          ☀️ Ya desperté · llevas {min} min
        </button>
        <button type="button" className="link-btn" onClick={() => actions.cancelNap(date)}>
          No era siesta: cancelar
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      className="btn block"
      onClick={() => {
        actions.startNap(date);
        haptic(10);
        toast('😴 Que descanses. Al levantarte toca «Ya desperté».');
      }}
    >
      😴 Voy a descansar
    </button>
  );
}

export function SleepCard({ date, today, log, editable, seen = [], napStart }: { date: ISODate; today: ISODate; log: SleepLog | undefined; editable: boolean; seen?: string[]; napStart?: number }) {
  const auto = useAutoSleep();
  const bridge = useBridgeStatus();
  const prop = proposals(auto, date, log, seen);
  const filled = Boolean(log?.bed && log?.wake);
  const [editing, setEditing] = useState(false);
  const [napAt, setNapAt] = useState<string | null>(null);
  const [addingNap, setAddingNap] = useState(false);
  const night = nightMinutes(log);
  const naps = log?.naps ?? [];
  const napTotal = napMinutes(log);
  const open = editable && (!filled || editing);
  const title = date === today ? 'Anoche' : `Noche del ${weekdayShort(addDays(date, -1)).toLowerCase()} al ${weekdayShort(date).toLowerCase()}`;

  const set = (patch: Partial<SleepLog>) => {
    const marked = actions.setSleep(date, patch);
    haptic(8);
    if (marked) toast('😴 «Dormir» marcado: te fuiste a la cama a tiempo.', 'success');
  };

  return (
    <section className="card sleep-card" aria-label="Mi sueño">
      <div className="sleep-head">
        <div>
          <span className="card-title">😴 {title}</span>
          {night !== null ? (
            <b className="sleep-total">
              {hm(night)}
              {napTotal ? <small> + {napTotal} min de siesta</small> : null}
            </b>
          ) : (
            <span className="fine">¿A qué hora te dormiste y a qué hora te levantaste?</span>
          )}
        </div>
        {filled && editable && (
          <button type="button" className="btn ghost" onClick={() => setEditing((e) => !e)}>
            {editing ? 'Listo' : 'Cambiar'}
          </button>
        )}
      </div>
      {editable && prop.night && (
        <div className="auto-sleep" role="group" aria-label="Lo que calculó Rachas">
          <p>
            📱 Rachas calculó: te dormiste a las <b>{prop.night.bed}</b> y te levantaste a las <b>{prop.night.wake}</b>
            {nightMinutes({ bed: prop.night.bed, wake: prop.night.wake }) !== null ? ` (${hm(nightMinutes({ bed: prop.night.bed, wake: prop.night.wake })!)})` : ''}
            {prop.night.wakes ? ` · prendiste la pantalla ${prop.night.wakes === 1 ? '1 vez' : `${prop.night.wakes} veces`} en la noche` : ''}.
          </p>
          <div className="btn-row">
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                const marked = actions.setSleep(date, { bed: prop.night!.bed, wake: prop.night!.wake }, 'auto');
                haptic(8);
                toast(marked ? '😴 Anotado, y «Dormir» marcado: te fuiste a la cama a tiempo.' : '😴 Anotado.', 'success');
              }}
            >
              ✓ Está bien
            </button>
            <button type="button" className="btn" onClick={() => actions.dismissSleep(nightKey(prop.night!))}>
              No fue así
            </button>
          </div>
        </div>
      )}
      {editable &&
        prop.naps.map((n) => (
          <div key={n.at} className="auto-sleep" role="group" aria-label={`¿Siesta a las ${n.at}?`}>
            <p>
              ☕ ¿Fue siesta? La pantalla estuvo apagada desde las <b>{n.at}</b> ({n.min} min).
            </p>
            <div className="btn-row">
              <button type="button" className="btn primary" onClick={() => set({ naps: [...naps, { at: n.at, min: n.min }].sort((a, b) => a.at.localeCompare(b.at)) })}>
                Sí, siesta
              </button>
              <button type="button" className="btn" onClick={() => actions.dismissSleep(napKey(n))}>
                No
              </button>
            </div>
          </div>
        ))}
      {editable && date === today && auto && !auto.acceso && (
        <div className="auto-sleep" role="group" aria-label="Sueño automático">
          <p>📱 <b>Sueño automático:</b> dale permiso a Rachas y se calcula solo cuándo te dormiste y cuándo te levantaste. Solo mira cuándo prendes y apagas la pantalla, nunca qué apps usas.</p>
          <a className="btn block" href={SLEEP_PERMISSION_URL}>
            Activar en Ajustes del celular
          </a>
          <details className="restricted-help">
            <summary>¿Sale «Función controlada por configuración restringida»?</summary>
            <p>Android lo bloquea en las apps que no vienen de Play Store. Se desbloquea una sola vez:</p>
            <ol>
              <li>Ajustes → Aplicaciones → Rachas.</li>
              <li>Arriba a la derecha, los tres puntitos ⋮ → «Permitir configuración restringida» (con tu huella o PIN).</li>
              <li>Vuelve aquí y toca «Activar» otra vez.</li>
            </ol>
          </details>
        </div>
      )}
      {editable && date === today && !auto && bridge === 'off' && !filled && <p className="fine">Abre Val Q desde Rachas y tu sueño se calcula solo.</p>}
      {filled && !open && (
        <p className="sleep-line">
          Te dormiste a las <b>{log!.bed}</b> y te levantaste a las <b>{log!.wake}</b>
          {log?.src === 'auto' ? ' · lo calculó Rachas' : ''}
        </p>
      )}
      {open && (
        <>
          <Chips label="Me dormí" chips={BED_CHIPS} value={log?.bed} disabled={!editable} onPick={(v) => set({ bed: v })} />
          <Chips
            label="Me levanté"
            chips={WAKE_CHIPS}
            value={log?.wake}
            disabled={!editable}
            onPick={(v) => {
              set({ wake: v });
              if (log?.bed) setEditing(false);
            }}
          />
        </>
      )}
      {naps.length > 0 && (
        <ul className="nap-list">
          {naps.map((n, i) => (
            <li key={`${n.at}-${i}`}>
              ☕ Siesta a las {n.at} · {n.min} min{n.src === 'focus' ? ' (Focus Flow)' : ''}
              {editable && (
                <button type="button" className="link-btn" aria-label={`Quitar la siesta de las ${n.at}`} onClick={() => set({ naps: naps.filter((_, j) => j !== i) })}>
                  Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && date === today && <NapButton date={date} napStart={napStart} />}
      {editable &&
        (addingNap ? (
          <div className="nap-add">
            {!napAt ? (
              <Chips label="Siesta: ¿a qué hora?" chips={NAP_AT_CHIPS} disabled={false} onPick={setNapAt} />
            ) : (
              <div className="sleep-row" role="group" aria-label="Siesta: ¿cuántos minutos?">
                <span className="sleep-lbl">Siesta de las {napAt}: ¿cuántos minutos?</span>
                <div className="sleep-chips">
                  {NAP_MIN_CHIPS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className="chip-btn"
                      onClick={() => {
                        set({ naps: [...naps, { at: napAt, min: m }].sort((a, b) => a.at.localeCompare(b.at)) });
                        setNapAt(null);
                        setAddingNap(false);
                      }}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setAddingNap(false);
                setNapAt(null);
              }}
            >
              Cancelar
            </button>
          </div>
        ) : (
          <button type="button" className="btn ghost block" onClick={() => setAddingNap(true)}>
            ☕ Anotar una siesta que ya pasó
          </button>
        ))}
    </section>
  );
}

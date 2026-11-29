/**
 * «Mi sueño» en Hoy: con 3 toques (me dormí, me levanté y, si hubo, la siesta) ves cuánto dormiste. Si te fuiste
 * a la cama hasta las 00:00, «Dormir» se marca solo. Va en el día en que te levantas.
 */
import { useState } from 'react';
import { BED_CHIPS, NAP_AT_CHIPS, NAP_MIN_CHIPS, WAKE_CHIPS } from '../lib/config';
import { addDays, weekdayShort, type ISODate } from '../lib/dates';
import { haptic, toast } from '../lib/feedback';
import { hm, isHHMM, napMinutes, nightMinutes } from '../lib/sleep';
import { actions } from '../lib/store';
import type { SleepLog } from '../lib/types';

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

export function SleepCard({ date, today, log, editable }: { date: ISODate; today: ISODate; log: SleepLog | undefined; editable: boolean }) {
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
            ☕ Anotar una siesta
          </button>
        ))}
    </section>
  );
}

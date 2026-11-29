/**
 * Días especiales (3.13): en Hoy se elige con un toque (también para días pasados) y en Ajustes se crean o cambian.
 * Ese día solo cuentan los hábitos del tipo, con su meta; los demás ni suman ni restan (como el modo viaje).
 */
import { useState } from 'react';
import { MAX_SPECIAL_TYPES, SPECIAL_EMOJIS } from '../lib/config';
import { type ISODate } from '../lib/dates';
import { habitLabel, specialOn, specialTypesOf } from '../lib/engine';
import { haptic, toast } from '../lib/feedback';
import { actions } from '../lib/store';
import type { Habit, Settings, SpecialDayType } from '../lib/types';
import { Icon } from './Icon';

const habitName = (s: Settings, id: string, date: ISODate): string => {
  const h = [...s.core, ...s.extras].find((x) => x.id === id);
  return h ? habitLabel(h, s.startDate, date) : id;
};

/** En Hoy: «✨ ¿Día especial?» y, si ya elegiste uno, cuál es (con «Quitar»). */
export function SpecialDayPicker({ s, date }: { s: Settings; date: ISODate }) {
  const [open, setOpen] = useState(false);
  const current = specialOn(s, date);
  const types = specialTypesOf(s).filter((t) => !t.hidden);

  if (current)
    return (
      <div className="special-day on" role="status">
        <span className="special-day-emoji" aria-hidden="true">
          {current.emoji}
        </span>
        <span className="special-day-txt">
          <b>Día especial: {current.name}</b>
          <span>Solo cuentan {current.habits.length === 1 ? '1 hábito' : `${current.habits.length} hábitos`}; los demás ni suman ni restan.</span>
        </span>
        <button
          type="button"
          className="btn"
          onClick={() => {
            actions.setSpecialDay(date, null);
            haptic(8);
            toast('Volvió a ser un día normal.');
          }}
        >
          Quitar
        </button>
      </div>
    );

  if (!types.length) return null;
  return (
    <div className="special-day">
      <button type="button" className="btn block ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="sparkles" size={17} /> ¿Día especial? Aventura, familia, descanso…
      </button>
      {open && (
        <div className="special-day-list" role="group" aria-label="Elige el día especial">
          {types.map((t) => (
            <button
              key={t.id}
              type="button"
              className="chip special-chip"
              onClick={() => {
                const r = actions.setSpecialDay(date, t.id);
                haptic(12);
                setOpen(false);
                const parts = [`${t.emoji} ${t.name}: solo cuentan ${t.habits.length === 1 ? '1 hábito' : `${t.habits.length} hábitos`}.`];
                if (r.marked.length) parts.push(`✅ ${r.marked.map((id) => habitName(s, id, date)).join(', ')} marcado.`);
                if (t.weekMax && r.inWeek > t.weekMax) parts.push(`Ojo: van ${r.inWeek} esta semana (te recomiendo máximo ${t.weekMax}).`);
                toast(parts.join(' '), 'success');
              }}
            >
              {t.emoji} {t.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** En Ajustes: tus tipos de día especial. */
export function SpecialTypesEditor({ s, today }: { s: Settings; today: ISODate }) {
  const types = specialTypesOf(s).filter((t) => !t.hidden);
  const [editing, setEditing] = useState<SpecialDayType | null>(null);
  const habits = [...s.core, ...s.extras];

  if (editing) return <TypeForm key={editing.id} type={editing} habits={habits} s={s} today={today} onDone={() => setEditing(null)} />;
  return (
    <div className="group">
      {types.map((t) => (
        <div key={t.id} className="item">
          <span className="special-day-emoji" aria-hidden="true">
            {t.emoji}
          </span>
          <div className="txt">
            <b>{t.name}</b>
            <span>
              Cuentan: {t.habits.map((id) => habitName(s, id, today)).join(', ')} · meta {t.dayGoal ?? s.dayGoal} %
              {t.marks?.length ? ` · marca solo ${t.marks.map((id) => habitName(s, id, today)).join(', ')}` : ''}
              {t.weekMax ? ` · máximo ${t.weekMax} por semana` : ''}
            </span>
          </div>
          <button type="button" className="icon-btn" aria-label={`Editar ${t.name}`} onClick={() => setEditing(t)}>
            <Icon name="sliders" size={18} />
          </button>
        </div>
      ))}
      {types.length < MAX_SPECIAL_TYPES && (
        <div className="item">
          <button type="button" className="btn block" onClick={() => setEditing({ id: actions.newSpecialTypeId(), emoji: '✨', name: '', habits: s.core.filter((h) => h.id === 'sueno' || h.id === 'rutina').map((h) => h.id) })}>
            <Icon name="plus" size={18} /> Agregar un día especial
          </button>
        </div>
      )}
    </div>
  );
}

function TypeForm({ type, habits, s, today, onDone }: { type: SpecialDayType; habits: Habit[]; s: Settings; today: ISODate; onDone: () => void }) {
  const [t, setT] = useState<SpecialDayType>(type);
  const exists = specialTypesOf(s).some((x) => x.id === type.id);
  const goal = t.dayGoal ?? s.dayGoal;
  const valid = t.name.trim() && t.habits.length > 0;
  return (
    <section className="card special-form" aria-label="Día especial">
      <div className="lbl-field">Emoji</div>
      <div className="trip-habits" role="radiogroup" aria-label="Emoji">
        {SPECIAL_EMOJIS.map((e) => (
          <button key={e} type="button" role="radio" aria-checked={t.emoji === e} className="chip emoji-chip" onClick={() => setT({ ...t, emoji: e })}>
            {e}
          </button>
        ))}
      </div>
      <label className="lbl-field">
        Nombre
        <input className="field" value={t.name} maxLength={40} placeholder="Ej.: Parapente, Cumpleaños…" onChange={(e) => setT({ ...t, name: e.target.value })} />
      </label>
      <div className="lbl-field">Qué cuenta ese día</div>
      <div className="trip-habits" role="group" aria-label="Hábitos que cuentan">
        {habits.map((h) => {
          const on = t.habits.includes(h.id);
          return (
            <button key={h.id} type="button" className="chip" aria-pressed={on} onClick={() => setT({ ...t, habits: on ? t.habits.filter((x) => x !== h.id) : [...t.habits, h.id] })}>
              {on ? '✓ ' : ''}
              {habitLabel(h, s.startDate, today)}
            </button>
          );
        })}
      </div>
      <label className="lbl-field">
        Se marca solo al elegirlo
        <select className="field" value={t.marks?.[0] ?? ''} onChange={(e) => setT({ ...t, marks: e.target.value ? [e.target.value] : undefined })}>
          <option value="">Nada</option>
          {habits.map((h) => (
            <option key={h.id} value={h.id}>
              {habitLabel(h, s.startDate, today)}
            </option>
          ))}
        </select>
      </label>
      <div className="row2">
        <label className="lbl-field">
          Meta del día
          <select className="field" value={goal} onChange={(e) => setT({ ...t, dayGoal: Number(e.target.value) })}>
            {[50, 55, 60, 65, 70, 75, 80, 90, 100].map((v) => (
              <option key={v} value={v}>
                {v} %
              </option>
            ))}
          </select>
        </label>
        <label className="lbl-field">
          Por semana
          <select className="field" value={t.weekMax ?? 0} onChange={(e) => setT({ ...t, weekMax: Number(e.target.value) || undefined })}>
            <option value={0}>Sin límite</option>
            <option value={1}>Máximo 1</option>
            <option value={2}>Máximo 2</option>
            <option value={3}>Máximo 3</option>
          </select>
        </label>
      </div>
      <p className="fine">El límite por semana solo te avisa: igual lo puedes elegir.</p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={onDone}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!valid}
          onClick={() => {
            const clean: SpecialDayType = { id: t.id, emoji: t.emoji, name: t.name.trim().slice(0, 40), habits: t.habits };
            if (t.dayGoal !== undefined && t.dayGoal !== s.dayGoal) clean.dayGoal = t.dayGoal;
            if (t.marks?.length) clean.marks = t.marks;
            if (t.weekMax) clean.weekMax = t.weekMax;
            actions.upsertSpecialType(clean);
            toast(`${clean.emoji} ${clean.name} guardado.`, 'success');
            onDone();
          }}
        >
          Guardar
        </button>
      </div>
      {exists && (
        <button
          type="button"
          className="link-btn danger-link"
          onClick={() => {
            actions.removeSpecialType(t.id);
            toast('Listo. Los días que ya lo usaste siguen contando igual.');
            onDone();
          }}
        >
          Quitar este día especial
        </button>
      )}
    </section>
  );
}

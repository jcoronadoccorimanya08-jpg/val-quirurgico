import { useState } from 'react';
import { BadgesCard } from '../components/Badges';
import { celebrate } from '../components/Confetti';
import { Icon } from '../components/Icon';
import { ConfirmDialog, ScreenHeader, SectionTitle } from '../components/ui';
import { CHEST_LABEL, CHEST_LABEL_STARS } from '../lib/config';
import { formatLong, formatRange, formatShort, isValidISODate, localDateOf, rangeDates, minDate, type ISODate } from '../lib/dates';
import { badgeBlocks } from '../lib/badges';
import { allSegmentProgress, buildSegments, cycleEnd, segmentFor, wonStreak } from '../lib/engine';
import { haptic, toast } from '../lib/feedback';
import { pendingChests, specialStatus, wildcards } from '../lib/rewards';
import { STATUS_LABEL } from '../lib/report';
import { bestWonStreak, budget, itemStars, itemStatus, itemTier, starsOn, starTotals, tierInfo, tierLevel, TIERS, WEEK_STARS, type StarTotals } from '../lib/stars';
import { actions } from '../lib/store';
import { OTHER_NAME, VICTORY_PCT, teamFor } from '../lib/team';
import type { AppState, CatalogItem, SharedGrand, SpecialPrize } from '../lib/types';

export function RewardsScreen({ state, today }: { state: AppState; today: ISODate }) {
  const s = state.settings;
  const progress = allSegmentProgress(s, state.days, today);
  const t = starTotals(state, today, progress);
  const b = budget(s, state, today);
  const best = bestWonStreak(s, state.days, today);
  const level = tierLevel(best);
  const chests = pendingChests(progress, state);
  const wild = wildcards(state, progress);
  const redeemed = new Map<string, { n: number; last: string }>();
  for (const r of state.redemptions) {
    const prev = redeemed.get(r.itemId);
    redeemed.set(r.itemId, { n: (prev?.n ?? 0) + 1, last: prev && prev.last > r.at ? prev.last : r.at });
  }
  const active = s.catalog.filter((c) => c.active);
  const later = s.catalog.filter((c) => !c.active);
  const groups = TIERS.map((tier) => ({ tier, items: active.filter((c) => itemTier(c) === tier.level).sort((a, b2) => itemStars(a) - itemStars(b2)) })).filter((g) => g.items.length);
  const [confirm, setConfirm] = useState<CatalogItem | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const starsAt = state.stars?.at ?? '9999';

  const history = [
    ...state.redemptions.map((r) => ({ at: r.at, text: `Canjeaste: ${r.name} (${r.stars !== undefined ? `${r.stars} ⭐ · ` : ''}Bs ${r.price})` })),
    ...Object.entries(state.chests).map(([w, c]) => ({ at: c.openedAt, text: `Cofre de la semana ${w}: ${c.openedAt > starsAt ? CHEST_LABEL_STARS[c.outcome] : CHEST_LABEL[c.outcome]}` })),
    ...(s.special?.claimedAt ? [{ at: s.special.claimedAt, text: `Premio especial: ${s.special.name}` }] : []),
  ].sort((a, b2) => (a.at < b2.at ? 1 : -1));

  const cost = confirm ? itemStars(confirm) : 0;
  const overBudget = confirm ? confirm.price > b.left : false;

  return (
    <>
      <ScreenHeader eyebrow="Premios" title="Tus estrellas" subtitle="Las ganas en Val Q, Bitácora y Focus Flow, y las canjeas aquí" />

      <section className="card fund" aria-label="Tus estrellas">
        <div className="fund-top">
          <span className="fund-icon star" aria-hidden="true">
            ⭐
          </span>
          <div>
            <div className="fund-amount">
              {t.balance} <small>⭐</small>
            </div>
            <div className="muted">{breakdown(t)}</div>
          </div>
        </div>
        <div className="fund-row">
          <span>
            💰 Presupuesto: <b>Bs {b.left}</b>
          </span>
          <span className="muted">Bs {b.perWeek} por semana</span>
        </div>
        <div className="fund-row">
          <span>
            <Icon name="sparkles" size={16} /> Comodines: <b>{wild.available}</b>
          </span>
          <span className="muted">uno cada 2 semanas ganadas</span>
        </div>
      </section>

      <TierCard best={best} run={wonStreak(s, state.days, today)} level={level} />
      <WeekStars state={state} today={today} />

      {chests.map((w) => (
        <section key={w} className="card chest">
          <div className="chest-body">
            <span className="chest-icon" aria-hidden="true">
              🎁
            </span>
            <div>
              <div className="card-title">Cofre de la semana {w}</div>
              <p>Ganaste la semana. Ábrelo y descubre tu sorpresa.</p>
            </div>
          </div>
          <button
            type="button"
            className="btn gold block"
            onClick={() => {
              const c = actions.openChest(w);
              if (!c) return;
              celebrate('week');
              haptic([20, 60, 20, 60, 40]);
              toast(`Te salió: ${CHEST_LABEL_STARS[c.outcome]}`, 'reward');
            }}
          >
            Abrir cofre
          </button>
        </section>
      ))}

      <BadgesCard blocks={badgeBlocks(s, state.days, today)} rule={`Cada insignia se gana con ${s.weeklyGoal * 2} días ganados en 2 semanas.`} />

      <SpecialCard state={state} today={today} />
      <SharedGrandCard state={state} today={today} />

      <SectionTitle aside={`${active.length} premios`}>Tu tienda</SectionTitle>
      {groups.map(({ tier, items }) => (
        <div key={tier.level} className="tier-group">
          <div className={`tier-head ${tier.level <= level ? 'open' : 'locked'}`}>
            <span aria-hidden="true">{tier.emoji}</span> <b>{tier.name}</b>
            <span>{tier.level <= level ? 'abierta' : `🔒 racha de ${tier.label}`}</span>
          </div>
          {items.map((item) => {
            const r = redeemed.get(item.id);
            const st = itemStatus(item, t.balance, level);
            const c = itemStars(item);
            if (editing === item.id) return <ItemEditor key={item.id} item={item} onDone={() => setEditing(null)} />;
            return (
              <article key={item.id} className={`reward ${st.kind === 'ready' ? 'won' : ''} ${st.kind === 'locked' ? 'locked' : ''}`} aria-label={item.name}>
                <div className="reward-head">
                  <div>
                    <div className="reward-title">{item.name}</div>
                    <div className="reward-dates">
                      {c} ⭐ · Bs {item.price}
                    </div>
                  </div>
                  <button type="button" className="icon-btn" aria-label={`Editar ${item.name}`} onClick={() => setEditing(item.id)}>
                    <Icon name="sliders" size={18} />
                  </button>
                </div>
                {r && (
                  <div className="claimed-note">
                    <Icon name="check" size={16} /> {r.n === 1 ? 'Lo canjeaste' : `Lo canjeaste ${r.n} veces`} (el último, el {formatShort(localDateOf(r.last))})
                  </div>
                )}
                {st.kind === 'locked' ? (
                  <p className="muted reward-lock">
                    🔒 Se abre en {st.tier.emoji} {st.tier.name}: {st.tier.days} días ganados seguidos.
                  </p>
                ) : (
                  <>
                    <div className="reward-progress">
                      <div className="bar">
                        <i style={{ width: `${Math.min(100, Math.round((t.balance / Math.max(1, c)) * 100))}%` }} />
                      </div>
                      {Math.min(100, Math.round((t.balance / Math.max(1, c)) * 100))}%
                    </div>
                    <button type="button" className="btn primary block" disabled={st.kind !== 'ready'} onClick={() => setConfirm(item)}>
                      <Icon name="gift" size={18} /> {st.kind === 'ready' ? (r ? 'Canjear otra vez' : 'Canjear') : `Te faltan ${st.kind === 'short' ? st.missing : 0} ⭐`}
                    </button>
                  </>
                )}
              </article>
            );
          })}
        </div>
      ))}

      <AddItem />

      {later.length > 0 && (
        <>
          <SectionTitle>Más adelante</SectionTitle>
          <div className="group">
            {later.map((item) => (
              <div key={item.id} className="item">
                <div className="txt">
                  <b>{item.name}</b>
                  <span>
                    {itemStars(item)} ⭐ · Bs {item.price}
                  </span>
                </div>
                <button type="button" className="btn sm" onClick={() => actions.upsertCatalogItem({ ...item, active: true })}>
                  Activar
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <SectionTitle aside={`${progress.filter((p) => p.status === 'won').length} de ${progress.length}`}>Semanas</SectionTitle>
      <div className="weeks-grid">
        {progress.map((p) => (
          <div key={p.segment.index} className={`wk ${p.status}`} title={`${formatRange(p.segment.start, p.segment.end)} · ${STATUS_LABEL[p.status]}`}>
            <b>{p.segment.isFinal ? 'F' : p.segment.index}</b>
            <span>
              {p.completed}/{p.segment.goal}
            </span>
          </div>
        ))}
      </div>

      {history.length > 0 && (
        <>
          <SectionTitle>Historial de logros</SectionTitle>
          <div className="group">
            {history.map((h, i) => (
              <div key={i} className="item">
                <div className="txt">
                  <b>{h.text}</b>
                  <span>{h.at ? formatLong(localDateOf(h.at)) : ''}</span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm ? `Canjear «${confirm.name}»` : ''}
        body={
          confirm
            ? `Se descuentan ${cost} ⭐: te quedan ${t.balance - cost} ⭐.${overBudget ? ` Ojo: cuesta Bs ${confirm.price} y en tu presupuesto quedan Bs ${b.left}.` : ''} ¡Disfrútalo, te lo ganaste!`
            : ''
        }
        confirmLabel={overBudget ? 'Canjear igual' : 'Canjear'}
        onConfirm={() => {
          if (!confirm) return;
          actions.redeem(confirm);
          celebrate('week');
          toast(`¡${confirm.name}! Te lo ganaste.`, 'reward');
        }}
      />
    </>
  );
}

/** «Val Q 12 · Bitácora 5 · Focus 8 · semanas +3 · de antes 30 · canjeado −45». Mi Diario (hasta la 3.13) solo si te dio ⭐. */
function breakdown(t: StarTotals): string {
  const parts = [`Val Q ${t.days}`, `Bitácora ${t.apps.b}`, `Focus ${t.apps.f}`];
  if (t.apps.d) parts.push(`Diario ${t.apps.d}`);
  if (t.weeks) parts.push(`semanas +${t.weeks}`);
  if (t.chests) parts.push(`cofres +${t.chests}`);
  if (t.opening) parts.push(`de antes ${t.opening}`);
  if (t.spent) parts.push(`canjeado −${t.spent}`);
  return parts.join(' · ');
}

/** Tu escala: sale de tu mejor racha de días ganados del ciclo y nunca baja. */
function TierCard({ best, run, level }: { best: number; run: number; level: number }) {
  const next = TIERS.find((x) => x.level === level + 1);
  return (
    <section className="card tiers" aria-label="Tu escala">
      <div className="tier-row" aria-hidden="true">
        {TIERS.map((x) => (
          <span key={x.level} className={`tier-pill ${x.level <= level ? 'on' : ''} ${x.level === level ? 'now' : ''}`}>
            {x.emoji}
          </span>
        ))}
      </div>
      <p>
        {level === 0 ? (
          <>
            Con <b>3 días ganados seguidos</b> abres 🥉 Bronce <span className="muted">(hoy llevas {run})</span>.
          </>
        ) : (
          <>
            Tu escala: <b>
              {tierInfo(level).emoji} {tierInfo(level).name}
            </b>{' '}
            (tu mejor racha: {best} {best === 1 ? 'día' : 'días'}).
          </>
        )}{' '}
        {level === 0 ? null : next ? (
          <span className="muted">
            Para {next.emoji} {next.name}: {next.days} días seguidos · hoy llevas {run}.
          </span>
        ) : (
          <span className="muted">Tienes todas las escalas abiertas.</span>
        )}
      </p>
      <p className="fine">Cada escala abre premios más grandes. Una racha cortada no te quita la escala.</p>
    </section>
  );
}

/** Las ⭐ de esta semana, de dónde salieron. */
function WeekStars({ state, today }: { state: AppState; today: ISODate }) {
  const s = state.settings;
  const seg = segmentFor(buildSegments(s), today);
  if (!seg || !state.stars) return null;
  const sum = { valq: 0, b: 0, f: 0, d: 0 };
  for (const d of rangeDates(seg.start, minDate(today, seg.end))) {
    const x = starsOn(state, d);
    sum.valq += x.valq;
    sum.b += x.b;
    sum.f += x.f;
    sum.d += x.d;
  }
  const total = sum.valq + sum.b + sum.f + sum.d;
  return (
    <section className="card week-stars" aria-label="Tus estrellas de esta semana">
      <div className="card-title">Esta semana: +{total} ⭐</div>
      <div className="week-stars-row">
        <span>
          <b>{sum.valq}</b> Val Q
        </span>
        <span>
          <b>{sum.b}</b> Bitácora
        </span>
        <span>
          <b>{sum.f}</b> Focus Flow
        </span>
        {sum.d > 0 && (
          <span>
            <b>{sum.d}</b> Diario
          </span>
        )}
      </div>
      <p className="fine">
        1 ⭐ por día ganado en Val Q, día limpio en Bitácora y día con tu meta en Focus Flow. +{WEEK_STARS} por semana ganada y cada vez que tu mejor racha en Bitácora llega a 3, 7, 14… días. Abre cada app en este celular para que lleguen sus ⭐.
      </p>
    </section>
  );
}

function AddItem() {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [tier, setTier] = useState(2);
  return (
    <section className="card add-prize" aria-label="Agregar premio">
      <div className="card-title">Agregar un premio</div>
      <div className="add-row">
        <input className="field" value={name} maxLength={60} placeholder="Nuevo premio" aria-label="Nuevo premio" onChange={(e) => setName(e.target.value)} />
        <input className="field price" value={price} inputMode="numeric" placeholder="Bs" aria-label="Precio en Bs" onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 5))} />
      </div>
      <label className="lbl-field">
        Escala (cuánto esfuerzo vale)
        <select className="field" value={tier} aria-label="Escala del premio" onChange={(e) => setTier(Number(e.target.value))}>
          {TIERS.map((x) => (
            <option key={x.level} value={x.level}>
              {x.emoji} {x.name} · {x.stars} ⭐ · se abre con racha de {x.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="btn primary block"
        style={{ marginTop: 10 }}
        aria-label="Agregar premio"
        disabled={!name.trim() || !price}
        onClick={() => {
          actions.addCatalogItem(name, Number(price), tierInfo(tier).stars, tier);
          setName('');
          setPrice('');
          toast('Premio agregado.');
        }}
      >
        <Icon name="plus" size={20} /> Agregar
      </button>
    </section>
  );
}

function ItemEditor({ item, onDone }: { item: CatalogItem; onDone: () => void }) {
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(String(item.price));
  const [stars, setStars] = useState(String(itemStars(item)));
  const [tier, setTier] = useState(itemTier(item));
  return (
    <article className="reward">
      <input className="field" value={name} maxLength={60} aria-label="Nombre del premio" onChange={(e) => setName(e.target.value)} />
      <div className="row2">
        <label className="lbl-field">
          Precio (Bs)
          <input className="field" value={price} inputMode="numeric" aria-label="Precio en Bs" onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 5))} />
        </label>
        <label className="lbl-field">
          Cuesta (⭐)
          <input className="field" value={stars} inputMode="numeric" aria-label="Costo en estrellas" onChange={(e) => setStars(e.target.value.replace(/\D/g, '').slice(0, 4))} />
        </label>
      </div>
      <label className="lbl-field">
        Escala
        <select className="field" value={tier} aria-label="Escala del premio" onChange={(e) => setTier(Number(e.target.value))}>
          {TIERS.map((x) => (
            <option key={x.level} value={x.level}>
              {x.emoji} {x.name} · se abre con racha de {x.label}
            </option>
          ))}
        </select>
      </label>
      <div className="btn-row">
        <button
          type="button"
          className="btn"
          onClick={() => {
            actions.upsertCatalogItem({ ...item, active: false });
            onDone();
          }}
        >
          Para más adelante
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!name.trim() || !price || !stars}
          onClick={() => {
            actions.upsertCatalogItem({ ...item, name: name.trim(), price: Number(price), stars: Number(stars), tier });
            onDone();
          }}
        >
          Guardar
        </button>
      </div>
      <button
        type="button"
        className="link-btn danger-link"
        onClick={() => {
          actions.removeCatalogItem(item.id);
          onDone();
        }}
      >
        Quitar de la lista
      </button>
    </article>
  );
}

function SpecialCard({ state, today }: { state: AppState; today: ISODate }) {
  const s = state.settings;
  const progress = allSegmentProgress(s, state.days, today);
  const st = specialStatus(s, progress, today);
  const [edit, setEdit] = useState(false);
  const sp = s.special;

  if (edit) return <SpecialEditor sp={sp} start={s.startDate} onDone={() => setEdit(false)} />;
  if (!sp)
    return (
      <button type="button" className="btn block" style={{ marginTop: 10 }} onClick={() => setEdit(true)}>
        <Icon name="target" size={18} /> Agregar un premio especial con fecha
      </button>
    );

  return (
    <section className={`card special ${st.kind === 'available' ? 'ready' : ''}`} aria-label="Premio especial">
      <div className="reward-head">
        <div>
          <div className="goal-eyebrow">Premio especial</div>
          <div className="card-title">{sp.name}</div>
          {sp.date && <div className="reward-dates">{formatLong(sp.date)}</div>}
        </div>
        <button type="button" className="icon-btn" aria-label="Editar premio especial" onClick={() => setEdit(true)}>
          <Icon name="sliders" size={18} />
        </button>
      </div>
      {st.kind === 'claimed' ? (
        <div className="claimed-note">
          <Icon name="check" size={16} /> Reclamado el {formatShort(localDateOf(st.claimedAt))}
        </div>
      ) : st.kind === 'available' ? (
        <button
          type="button"
          className="btn gold block"
          style={{ marginTop: 12 }}
          onClick={() => {
            actions.claimSpecial();
            celebrate('week');
            toast(`¡${sp.name}! Te lo ganaste.`, 'reward');
          }}
        >
          <Icon name="gift" size={18} /> Reclamar
        </button>
      ) : st.kind === 'locked' ? (
        <>
          <div className="reward-progress">
            <div className="bar">
              <i style={{ width: `${Math.min(100, (st.weeksWon / Math.max(1, st.required)) * 100)}%` }} />
            </div>
            {st.weeksWon}/{st.required} semanas
          </div>
          <p className="muted" style={{ marginTop: 8, fontSize: 13.5 }}>
            Se desbloquea desde el {formatLong(st.unlockDate)} con {st.required} semanas ganadas.
          </p>
        </>
      ) : null}
    </section>
  );
}

function SpecialEditor({ sp, start, onDone }: { sp: SpecialPrize | null; start: ISODate; onDone: () => void }) {
  const [name, setName] = useState(sp?.name ?? '');
  const [date, setDate] = useState(sp?.date ?? '');
  const [unlock, setUnlock] = useState(sp?.unlockDate ?? start);
  const [weeks, setWeeks] = useState(String(sp?.requiredWeeks ?? 2));
  const valid = name.trim() && isValidISODate(unlock);
  return (
    <section className="card special">
      <div className="card-title">Premio especial</div>
      <p>Un premio con fecha, por ejemplo un viaje. Se desbloquea desde una fecha si ganaste las semanas que pongas.</p>
      <label className="lbl-field">
        Nombre
        <input className="field" value={name} maxLength={60} placeholder="Ej.: Vuelo a…" onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="lbl-field">
        Fecha del premio (opcional)
        <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="lbl-field">
        Se desbloquea desde
        <input className="field" type="date" value={unlock} onChange={(e) => setUnlock(e.target.value)} />
      </label>
      <label className="lbl-field">
        Semanas ganadas necesarias
        <input className="field" inputMode="numeric" value={weeks} onChange={(e) => setWeeks(e.target.value.replace(/\D/g, '').slice(0, 2))} />
      </label>
      <div className="btn-row">
        <button type="button" className="btn" onClick={onDone}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!valid}
          onClick={() => {
            const next: SpecialPrize = { name: name.trim(), unlockDate: unlock, requiredWeeks: Math.min(13, Number(weeks || 0)) };
            if (isValidISODate(date)) next.date = date;
            if (sp?.claimedAt) next.claimedAt = sp.claimedAt;
            actions.setSpecial(next);
            toast('Premio especial guardado.', 'success');
            onDone();
          }}
        >
          Guardar
        </button>
      </div>
    </section>
  );
}

function SharedGrandCard({ state, today }: { state: AppState; today: ISODate }) {
  const s = state.settings;
  const [edit, setEdit] = useState(false);
  const g = s.grand;
  if (edit) return <SharedGrandEditor grand={g} onDone={() => setEdit(false)} />;
  if (!g)
    return (
      <button type="button" className="btn block" style={{ marginTop: 10 }} onClick={() => setEdit(true)}>
        <Icon name="trophy" size={18} /> Agregar el gran premio compartido con {OTHER_NAME}
      </button>
    );
  const team = teamFor(s, state.days, today);
  const end = cycleEnd(s);
  // 3.14: se reclama aquí, en Val Q (si ya lo habías reclamado en Bitácora, también cuenta).
  const claimedHere = Boolean(g.claimedAt);
  const claimed = claimedHere || Boolean(team.other?.grandClaimed);
  const ready = !claimed && team.victories >= g.weeks && today >= end;
  const hint = !team.other
    ? `Abre ${OTHER_NAME} en este teléfono para sumar sus semanas.`
    : !team.aligned
      ? `${OTHER_NAME} tiene otro inicio de ciclo. Pon la misma fecha en las dos apps para que las semanas coincidan.`
      : ready
        ? '¡Lo lograste!'
        : 'Se reclama aquí el último día del ciclo.';
  return (
    <section className={`card special ${ready ? 'ready' : ''}`} aria-label="Gran premio compartido">
      <div className="reward-head">
        <div>
          <div className="goal-eyebrow">Gran premio compartido</div>
          <div className="card-title">{g.name}</div>
          <div className="reward-dates">
            {formatLong(end)} · {g.weeks} semanas victoriosas
          </div>
        </div>
        <button type="button" className="icon-btn" aria-label="Editar gran premio compartido" onClick={() => setEdit(true)}>
          <Icon name="sliders" size={18} />
        </button>
      </div>
      {claimed ? (
        <div className="claimed-note">
          <Icon name="check" size={16} /> {claimedHere ? 'Reclamado' : `Reclamado en ${OTHER_NAME}`}
        </div>
      ) : (
        <>
          <div className="reward-progress">
            <div className="bar gold">
              <i style={{ width: `${Math.min(100, Math.round((team.victories / Math.max(1, g.weeks)) * 100))}%` }} />
            </div>
            {team.victories}/{g.weeks} semanas
          </div>
          <p className="muted" style={{ marginTop: 8, fontSize: 13.5 }}>
            Semana victoriosa: el promedio de Val Q y {OTHER_NAME} llega a {VICTORY_PCT} %. {hint}
          </p>
          {ready && (
            <button
              type="button"
              className="btn gold block"
              style={{ marginTop: 10 }}
              onClick={() => {
                actions.claimGrand();
                celebrate('week');
                toast(`¡${g.name}! Te lo ganaste.`, 'reward');
              }}
            >
              <Icon name="trophy" size={18} /> Reclamar el gran premio
            </button>
          )}
        </>
      )}
    </section>
  );
}

function SharedGrandEditor({ grand, onDone }: { grand: SharedGrand | null; onDone: () => void }) {
  const [name, setName] = useState(grand?.name ?? '');
  const [weeks, setWeeks] = useState(String(grand?.weeks ?? 9));
  return (
    <section className="card special">
      <div className="card-title">Gran premio compartido</div>
      <p>El mismo premio en Val Q y en {OTHER_NAME}. Se gana con semanas victoriosas: el promedio de las dos apps llega a {VICTORY_PCT} %.</p>
      <label className="lbl-field">
        Nombre
        <input className="field" value={name} maxLength={60} placeholder="Tu gran premio" onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="lbl-field">
        Semanas victoriosas necesarias
        <input className="field" inputMode="numeric" value={weeks} onChange={(e) => setWeeks(e.target.value.replace(/\D/g, '').slice(0, 2))} />
      </label>
      <div className="btn-row">
        <button type="button" className="btn" onClick={onDone}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!name.trim() || !Number(weeks)}
          onClick={() => {
            actions.setGrand({ name: name.trim(), weeks: Math.min(13, Math.max(1, Number(weeks))) });
            toast('Gran premio guardado.', 'success');
            onDone();
          }}
        >
          Guardar
        </button>
      </div>
    </section>
  );
}

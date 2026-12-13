import { Icon } from '../components/Icon';
import { Mountain } from '../components/Mountain';
import { MoodStatsCard } from '../components/MoodPicker';
import { ScreenHeader, SectionTitle } from '../components/ui';
import { SLEEP_TARGET_MIN } from '../lib/config';
import { formatLong, formatRange, rangeDates, weekdayShort, type ISODate } from '../lib/dates';
import { routineHistory } from '../lib/routine';
import { hm, pctBySleep, sleepWeek } from '../lib/sleep';
import { allSegmentProgress, cycleEnd, cycleStats, dailySeries, dayNumber, dayPct, habitLabel, habitStats, isFreeDay, isWon, lastPlayableDay, moodStats } from '../lib/engine';
import { diffDays } from '../lib/dates';
import { OTHER_NAME, VICTORY_PCT, teamFor } from '../lib/team';
import type { AppState } from '../lib/types';

interface Props {
  state: AppState;
  today: ISODate;
  onOpenDay: (d: ISODate) => void;
}

function bucket(pct: number, won: boolean): string {
  if (won) return 's3';
  if (pct >= 40) return 's2';
  if (pct > 0) return 's1';
  return 's0';
}

export function ProgressScreen({ state, today, onOpenDay }: Props) {
  const s = state.settings;
  const stats = cycleStats(s, state.days, today);
  const progress = allSegmentProgress(s, state.days, today);
  const series = dailySeries(s, state.days, today);
  const core = habitStats(s, state.days, today, 'core');
  const extras = habitStats(s, state.days, today, 'extra');
  const team = teamFor(s, state.days, today);

  return (
    <>
      <ScreenHeader eyebrow="Avance" title="Tu ciclo" subtitle={formatRange(s.startDate, cycleEnd(s))} />

      <details className="card guide-card">
        <summary>📖 Cómo leer tu avance (1 minuto)</summary>
        <ul>
          <li>
            <b>Los 4 números de arriba:</b> días ganados (llegaste a tu meta del día, hoy {Math.round(s.dayGoal)} %), tu promedio, las semanas ganadas
            ({s.weeklyGoal} de 7 días) y los días que quedan.
          </li>
          <li>
            <b>La montaña:</b> cada punto es un día; la línea suave es tu promedio de 7 días. Si sube, vas mejorando aunque falles un día.
          </li>
          <li>
            <b>El mapa del ciclo:</b> cada cuadradito numerado es un día (el número es el día del ciclo). Más oscuro = más %, el color fuerte = día
            ganado y 🌴 = día libre. Cada fila es una semana; el ✓ al final, semana ganada. Toca un día para corregirlo.
          </li>
          <li>
            <b>Hábitos:</b> el % es cuántos días lo hiciste de los que te tocaban. Mira el más bajo: ese es el que conviene hacer más fácil (usa la
            versión mínima), no el que tienes que forzar.
          </li>
          <li>
            <b>Tu sueño:</b> si los días después de dormir bien tu % es más alto, acostarte temprano es tu mejor palanca.
          </li>
          <li>
            <b>La racha:</b> si no ganas un día se congela ❄️; ganas el siguiente y sigue. Recién con 3 días seguidos sin volver se reinicia.
          </li>
        </ul>
      </details>

      <div className="tiles">
        <div className="tile">
          <b className="num">{stats.wonDays}</b>
          <span>días ganados</span>
        </div>
        <div className="tile">
          <b className="num">
            {stats.avgPct}
            <small>%</small>
          </b>
          <span>promedio diario</span>
        </div>
        <div className="tile">
          <b className="num">
            {stats.segmentsWon}
            <small>/{stats.segmentsTotal}</small>
          </b>
          <span>semanas ganadas</span>
        </div>
        <div className="tile">
          <b className="num">{stats.daysLeft}</b>
          <span>{stats.phase === 'before' ? 'días de ciclo' : 'días por delante'}</span>
        </div>
      </div>

      <SectionTitle aside="toca para ver un día">Tu montaña</SectionTitle>
      <section className="card">
        {series.length ? (
          <Mountain data={series} goal={s.dayGoal} onPick={onOpenDay} />
        ) : (
          <p style={{ marginTop: 0 }}>Tu montaña aparece cuando empiece el ciclo.</p>
        )}
      </section>

      <SectionTitle aside="toca un día para editarlo">Mapa del ciclo</SectionTitle>
      <section className="card">
        <div className="heat" role="grid" aria-label="Días del ciclo por semana">
          {progress.map((p) => {
            const dates = rangeDates(p.segment.start, p.segment.end);
            return (
              <div key={p.segment.index} role="row" style={{ display: 'contents' }}>
                <span className="wk" role="rowheader">
                  {p.segment.isFinal ? 'Fin' : `S${p.segment.index}`}
                </span>
                {dates.map((d) => {
                  const future = d > today;
                  const pct = dayPct(s, state.days, d);
                  const free = isFreeDay(state.days, d);
                  return (
                    <button
                      key={d}
                      type="button"
                      role="gridcell"
                      className={`cell num ${future ? 'future' : free ? 'free' : bucket(pct, isWon(s, state.days, d))} ${d === today ? 'today' : ''}`}
                      disabled={future}
                      aria-label={`Día ${dayNumber(s.startDate, d)}, ${formatLong(d)}: ${future ? 'por venir' : free ? 'día libre' : `${Math.round(pct)}%`}`}
                      onClick={() => onOpenDay(d)}
                    >
                      {free ? '🌴' : dayNumber(s.startDate, d)}
                    </button>
                  );
                })}
                {Array.from({ length: 7 - dates.length }, (_, i) => (
                  <span key={`pad-${i}`} className="cell void" aria-hidden="true" />
                ))}
                <span className={`tail ${p.segment.isFinal ? 'final' : ''}`}>{p.status === 'won' ? <Icon name="check" size={15} /> : null}</span>
              </div>
            );
          })}
        </div>
        <div className="legend" aria-hidden="true">
          0%
          <i style={{ background: 'var(--heat-0)' }} />
          <i style={{ background: 'var(--heat-1)' }} />
          <i style={{ background: 'var(--heat-2)' }} />
          <i style={{ background: 'var(--heat-3)' }} />
          ganado
        </div>
      </section>

      <SectionTitle aside={`meta ${s.weeklyGoal} de 7`}>Días ganados por semana</SectionTitle>
      <section className="card">
        <div className="weeks-chart" role="img" aria-label="Días ganados en cada semana del ciclo">
          <div className="goal-line" style={{ bottom: `${22 + (s.weeklyGoal / 7) * 96}px` }} />
          {progress.map((p) => (
            <div key={p.segment.index} className={`col ${p.status} ${p.segment.isFinal ? 'final' : ''}`}>
              <div className="track">
                <i style={{ height: `${(p.completed / 7) * 100}%` }} />
              </div>
              <span>{p.segment.isFinal ? 'F' : p.segment.index}</span>
            </div>
          ))}
        </div>
      </section>

      {(s.grand || team.other) && (
        <>
          <SectionTitle aside={`${team.victories} de ${team.list.length}`}>Semanas victoriosas</SectionTitle>
          <section className="card" aria-label="Semanas victoriosas">
            <div className="weeks-chart" role="img" aria-label={`Promedio de Val Q y ${OTHER_NAME} en cada semana`}>
              {team.list.map((w, i) => (
                <div key={w.index} className={`col ${w.victory ? 'victory' : w.avg !== null ? 'active' : ''}`}>
                  <b>{w.avg === null ? '' : Math.round(w.avg)}</b>
                  <div className="track">
                    <i style={{ height: `${w.avg === null ? 0 : Math.max(3, w.avg)}%` }} />
                  </div>
                  <span>{i === team.list.length - 1 ? 'F' : w.index}</span>
                </div>
              ))}
            </div>
            <p className="muted" style={{ fontSize: 13 }}>
              Promedio de Val Q y {OTHER_NAME} en cada semana. Dorado: {VICTORY_PCT} % o más.
              {!team.other ? ` Abre ${OTHER_NAME} en este teléfono para sumar sus semanas.` : !team.aligned ? ` ${OTHER_NAME} tiene otro inicio de ciclo.` : ''}
            </p>
          </section>
        </>
      )}

      <SectionTitle aside="tu % promedio">Tu ánimo</SectionTitle>
      <section className="card" aria-label="Tu ánimo">
        <MoodStatsCard stats={moodStats(s, state.days, today < s.startDate ? [] : rangeDates(s.startDate, lastPlayableDay(s, today)))} unit="tu porcentaje" />
      </section>

      <SleepStats state={state} today={today} />
      <RoutineStats state={state} today={today} />

      <SectionTitle>Núcleo</SectionTitle>
      <section className="card">
        {core.map((h) => (
          <div key={h.habit.id} className="hstat">
            <div className="hstat-head">
              <b>{h.habit.name}</b>
              <span>
                {h.pct}% · racha {h.current} · mejor {h.best}
              </span>
            </div>
            <div className="bar">
              <i style={{ width: `${h.pct}%` }} />
            </div>
          </div>
        ))}
      </section>

      {extras.length > 0 && (
        <>
          <SectionTitle>Secundarios</SectionTitle>
          <section className="card">
            {extras.map((h) => (
              <div key={h.habit.id} className="hstat">
                <div className="hstat-head">
                  <b>{habitLabel(h.habit, s.startDate, today)}</b>
                  <span>
                    {h.done} {h.done === 1 ? 'día' : 'días'} · racha {h.current}
                  </span>
                </div>
                <div className="bar info">
                  <i style={{ width: `${h.pct}%` }} />
                </div>
              </div>
            ))}
          </section>
        </>
      )}

      {state.history && state.history.length > 0 && (
        <>
          <SectionTitle aside={`${state.history.length}`}>Ciclos anteriores</SectionTitle>
          <div className="group" aria-label="Ciclos anteriores">
            {[...state.history].reverse().map((c) => {
              // 3.15: tus días no se borran al empezar un ciclo nuevo: la montaña de cada ciclo se sigue viendo.
              const past = dailySeries({ ...s, startDate: c.start, cycleLength: diffDays(c.start, c.end) + 1 }, state.days, c.end);
              return (
                <div key={c.archivedAt + c.start} className="item stack">
                  <div className="txt">
                    <b>{formatRange(c.start, c.end)}</b>
                    <span>
                      {c.daysWon} de {c.days} días ganados · promedio {c.avgPct} % · {c.weeksWon}/{c.weeksTotal} semanas · {c.badges}{' '}
                      {c.badges === 1 ? 'insignia' : 'insignias'} · {c.starsEarned !== undefined ? `${c.starsEarned} ⭐ ganadas` : `Bs ${c.fundEarned} al fondo`}
                    </span>
                  </div>
                  {past.some((x) => x.pct > 0) && <Mountain data={past} goal={s.dayGoal} onPick={onOpenDay} />}
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

/** Tu sueño: las últimas 7 noches, el promedio, lo que te faltó para 7 h y si dormir bien te ayuda a ganar el día. */
function SleepStats({ state, today }: { state: AppState; today: ISODate }) {
  const s = state.settings;
  const w = sleepWeek(state.days, today);
  if (!w.nights && !w.naps) return null;
  const max = Math.max(9 * 60, ...w.list.map((x) => (x.min ?? 0) + x.nap));
  const cmp = today >= s.startDate ? pctBySleep(state.days, s.startDate, lastPlayableDay(s, today), (d) => dayPct(s, state.days, d)) : null;
  return (
    <>
      <SectionTitle aside={w.avg !== null ? `promedio ${hm(w.avg)}` : undefined}>Tu sueño</SectionTitle>
      <section className="card" aria-label="Tu sueño">
        <div className="sleep-bars" role="img" aria-label="Horas que dormiste cada noche de esta semana">
          {w.list.map((x) => (
            <div key={x.date} className="sleep-bar" title={x.min !== null ? `${formatLong(x.date)}: ${hm(x.min)}` : formatLong(x.date)}>
              <div>
                {x.min !== null && <i className={x.min < SLEEP_TARGET_MIN - 60 ? 'short' : ''} style={{ height: `${(x.min / max) * 100}%` }} />}
                {x.nap > 0 && <i className="nap" style={{ height: `${(x.nap / max) * 100}%` }} />}
              </div>
              <span>{weekdayShort(x.date)}</span>
            </div>
          ))}
        </div>
        <p className="fine" style={{ textAlign: 'left' }}>
          {w.nights ? (
            <>
              Esta semana dormiste <b>{hm(w.avg ?? 0)}</b> por noche{w.bedAvg ? `, a la cama a las ${w.bedAvg} en promedio` : ''}.{' '}
              {w.debt > 0 ? (
                <>
                  Te faltaron <b>{hm(w.debt)}</b> para llegar a 7 h cada noche{w.naps ? ` (las siestas sumaron ${hm(w.naps)})` : ''}. Como te levantas a las 5:15, lo que más ayuda es acostarte antes.
                </>
              ) : (
                'Llegaste a 7 h todas las noches que anotaste. 💪'
              )}
            </>
          ) : (
            `Siestas: ${hm(w.naps)} esta semana.`
          )}
        </p>
        {cmp && (
          <p className="fine" style={{ textAlign: 'left' }}>
            Los días después de dormir 6 h o más, tu promedio es <b>{cmp.rested} %</b>; después de dormir menos, <b>{cmp.tired} %</b>.
          </p>
        )}
      </section>
    </>
  );
}

/** Tus rutinas guiadas de la última semana: a qué hora empezaste y cuánto tardaste. */
function RoutineStats({ state, today }: { state: AppState; today: ISODate }) {
  const s = state.settings;
  const list = [...s.core, ...s.extras].filter((h) => h.guide).map((h) => ({ h, hist: routineHistory(state.days, h.id, h.guide!, today) }));
  if (!list.some((x) => x.hist.length)) return null;
  return (
    <>
      <SectionTitle aside="última semana">Tus rutinas</SectionTitle>
      <section className="card" aria-label="Tus rutinas">
        {list
          .filter((x) => x.hist.length)
          .map(({ h, hist }) => (
            <div key={h.id} className="stack" style={{ marginBottom: 12 }}>
              <b>
                {h.name} · pensabas a las {h.guide!.at}
              </b>
              <ul className="routine-hist">
                {hist.map(({ date, sum }) => (
                  <li key={date}>
                    <span>{formatLong(date)}</span>
                    <span>
                      {sum.from} → {sum.to} · {sum.total} min
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </section>
    </>
  );
}

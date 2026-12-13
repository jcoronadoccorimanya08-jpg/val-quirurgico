import { useEffect, useState } from "react";
import { celebrate } from "../components/Confetti";
import { GoalCard } from "../components/GoalCard";
import { Icon } from "../components/Icon";
import { HowItWorks, WhatsNewBanner } from "../components/HowItWorks";
import { InstallCard } from "../components/InstallCard";
import { WidgetHint } from "../components/WidgetHint";
import { MoodPicker } from "../components/MoodPicker";
import { RoutineLine, RoutineOverlay } from "../components/Routine";
import { SleepCard } from "../components/SleepCard";
import { laPazHour } from "../lib/routine";
import { SectionTitle } from "../components/ui";
import { WeekCard } from "../components/WeekCard";
import { SpecialDayPicker } from "../components/SpecialDay";
import { APP_NAME, FREEZE_DAYS, LEMA, PLACES, RESTART_DAYS, RESTART_GOAL, SICK_MAX_DAYS } from "../lib/config";
import {
  addDays,
  diffDays,
  formatLong,
  localDateOf,
  type ISODate,
} from "../lib/dates";
import {
  allSegmentProgress,
  backDays,
  bestStreak,
  buildSegments,
  canSetFree,
  canSetSick,
  countedHabits,
  currentStreak,
  cyclePhase,
  cycleStats,
  dayPct,
  doneOn,
  goalOn,
  habitActive,
  habitFor,
  habitLabel,
  habitShown,
  isEditable,
  isExamDay,
  isFreeDay,
  isRestartDay,
  isSickDay,
  isTripDay,
  isWon,
  lastPlayableDay,
  neededToWin,
  otherDayDone,
  placeOn,
  planOn,
  segmentFor,
  segmentProgress,
  sickCount,
  sickItemsOn,
  specialOn,
  streakInfo,
  weights,
} from "../lib/engine";
import { weekday } from "../lib/dates";
import { haptic, toast } from "../lib/feedback";
import { badgeBlocks, earnedTiers } from "../lib/badges";
import { wildcards } from "../lib/rewards";
import { WEEK_STARS } from "../lib/stars";
import {
  actions,
  biometricSupport,
  enableBiometric,
  getState,
  lock,
} from "../lib/store";
import type { AppState, Habit, HabitKind, Settings } from "../lib/types";

interface Props {
  state: AppState;
  today: ISODate;
  hasBio: boolean;
  selected: ISODate;
  onSelect: (d: ISODate) => void;
  onGoRewards: () => void;
  onBackup: () => void;
}

const BIO_PROMO_KEY = "val-quirurgico.bio-promo";

export function TodayScreen({
  state,
  today,
  hasBio,
  selected,
  onSelect,
  onGoRewards,
  onBackup,
}: Props) {
  const s = state.settings;
  const phase = cyclePhase(s, today);
  const stats = cycleStats(s, state.days, today);
  const editable = isEditable(s, selected, today);
  const playable = lastPlayableDay(s, today);
  // 3.15: racha congelada (❄️): si no ganas un día no se pierde; con 3 seguidos sin volver, recién se reinicia.
  const streakNow = streakInfo(s, state.days, today);
  const streak = streakNow.n;
  const place = placeOn(s, selected);
  const free = isFreeDay(state.days, selected);
  const canFree = canSetFree(s, state.days, selected);
  // Día especial (3.13): gana sobre el viaje y los exámenes.
  const special = specialOn(s, selected);
  const trip = !special && isTripDay(s, selected);
  const exam = !special && !trip && isExamDay(s, selected);
  const goal = goalOn(s, selected);
  const counted = countedHabits(s, selected);
  // 3.14: los hábitos que tenía ese día (un día de antes de un cambio se ve como era) y solo los que le tocan
  // (un hábito de sábado no aparece el lunes).
  const plan = planOn(s, selected);
  // 3.15: y los que van donde estás (el gym no va en el viaje; las compras, solo en Casa Bolivia).
  const coreShown = plan.core.filter((h) => habitShown(s, h, selected));
  // En el viaje también aparecen los hábitos «para vacaciones» que elegiste.
  const extrasShown = (trip
    ? [...plan.extras, ...s.vacation.filter((h) => s.trip!.habits.includes(h.id))]
    : plan.extras
  ).filter((h) => habitShown(s, h, selected));
  const restart = isRestartDay(s, selected) && !special ? s.restart! : null;
  const away = selected === today ? backDays(s, state.days, today) : 0;
  // Un hábito agregado con el ciclo en marcha no cuenta antes de su fecha («since»).
  const notYet = (h: Habit) => !habitActive(h, selected);
  const countsHabit = (id: string) => {
    const h = [...coreShown, ...extrasShown].find((x) => x.id === id);
    if (h && notYet(h)) return false;
    return (
      !(trip || special) ||
      counted.core.some((x) => x.id === id) ||
      counted.extras.some((x) => x.id === id)
    );
  };
  const pct = Math.round(dayPct(s, state.days, selected));
  const won = isWon(s, state.days, selected);
  const need = neededToWin(s, state.days, selected);
  const w = weights(s, selected);
  const wild = wildcards(state, allSegmentProgress(s, state.days, today));
  const usedWildcard = Boolean(state.days[selected]?.wildcard);
  // Modo enfermo: ese día solo cuentan los mínimos (máximo 3 días seguidos).
  const sick = isSickDay(state.days, selected);
  const sickDone = state.days[selected]?.sickDone ?? {};
  const sickItems = sickItemsOn(state.days, selected);
  const sickLeft = sickItems.length - sickCount(state.days, selected);
  const canSick = canSetSick(state.days, selected);
  const [help, setHelp] = useState(false);
  // Rutina guiada abierta (id del hábito).
  const [runner, setRunner] = useState<string | null>(null);
  const runnerRaw = runner
    ? [...s.core, ...s.extras].find((h) => h.id === runner && h.guide)
    : undefined;
  const runnerHabit = runnerRaw ? habitFor(runnerRaw, placeOn(s, selected)) : undefined;
  const routines = state.days[selected]?.routines ?? {};
  const hour = laPazHour();
  // 3.15: en el viaje la ducha pasa a cara, dientes y barba.
  const rawMorning = [...s.core, ...s.extras].find((h) => h.id === "rutina" && h.guide);
  const morningHabit = rawMorning ? habitFor(rawMorning, place) : undefined;
  // Desde la 3.14 la rutina de la noche es del núcleo.
  const nightHabit = [...s.core, ...s.extras].find((h) => h.id === "noche" && h.guide);
  // 3.15: la revisión de la semana, el domingo en la noche (con el aviso del cierre de la noche).
  const reviewHabit = s.core.find((h) => h.id === "revision" && h.guide);
  const review =
    selected === today &&
    weekday(today) === 0 &&
    (hour >= 18 || hour < 4) &&
    Boolean(reviewHabit) &&
    !routines.revision?.end &&
    habitActive(reviewHabit!, selected);
  // En la mañana de hoy: primero cómo dormiste y tu rutina, arriba de todo.
  const morning =
    selected === today && hour >= 4 && hour < 12 && Boolean(morningHabit);
  const evening =
    selected === today &&
    (hour >= 20 || hour < 4) &&
    Boolean(nightHabit) &&
    !routines.noche?.end &&
    habitActive(nightHabit!, selected);

  const onToggle = (kind: HabitKind, id: string) => {
    if (!editable) return;
    const seg = segmentFor(buildSegments(s), selected);
    const before = getState();
    if (!before) return;
    const wasWon = isWon(s, before.days, selected);
    const weekWasWon = seg
      ? segmentProgress(seg, s, before.days, today).status === "won"
      : false;
    const tiersBefore = earnedTiers(badgeBlocks(s, before.days, today)).length;
    actions.toggle(selected, kind, id);
    haptic(10);
    const after = getState();
    if (!after) return;
    const weekNowWon = seg
      ? segmentProgress(seg, s, after.days, today).status === "won"
      : false;
    const tiers = earnedTiers(badgeBlocks(s, after.days, today));
    if (tiers.length > tiersBefore) {
      celebrate("week");
      haptic([20, 60, 20, 60, 40]);
      toast(
        `¡Insignia ${tiers[tiers.length - 1]}! ${s.weeklyGoal * 2} días ganados en 2 semanas.`,
        "reward",
      );
    } else if (seg && !weekWasWon && weekNowWon) {
      celebrate("week");
      haptic([20, 60, 20, 60, 40]);
      toast(
        `¡Semana ${seg.index} ganada! +${WEEK_STARS} ⭐ y un cofre en Premios.`,
        "reward",
      );
    } else if (!wasWon && isWon(s, after.days, selected)) {
      celebrate("day");
      haptic([15, 40, 15]);
      toast(
        `¡Día ganado! ${Math.round(dayPct(s, after.days, selected))}%`,
        "success",
      );
    }
  };

  const dayLabel =
    selected === today
      ? "Hoy"
      : selected === addDays(today, -1)
        ? "Ayer"
        : `Hace ${diffDays(selected, today)} días`;
  const coreDone = coreShown.filter((h) => doneOn(state.days, selected, h)).length;
  const extrasDone = extrasShown.filter((h) => doneOn(state.days, selected, h)).length;
  const countedDone =
    counted.core.filter((h) => doneOn(state.days, selected, h)).length +
    counted.extras.filter((h) => doneOn(state.days, selected, h)).length;
  // 3.15: un hábito «sábado o domingo» que ya hiciste el otro día no se vuelve a marcar.
  const onTap = (kind: HabitKind, h: Habit) => {
    const other = otherDayDone(state.days, selected, h);
    if (other && !state.days[selected]?.[kind === "core" ? "core" : "extra"]?.[h.id]) {
      toast(`Ya lo hiciste el ${formatLong(other)}: este fin de semana ya cuenta.`);
      return;
    }
    onToggle(kind, h.id);
  };

  return (
    <>
      <header className="screen-head">
        <div className="screen-head-text">
          <div className="eyebrow">{APP_NAME}</div>
          <h1 className="title">
            {phase === "before"
              ? "Tu ciclo está por empezar"
              : phase === "finished"
                ? "Ciclo completado"
                : `Día ${stats.dayNumber} de ${s.cycleLength}`}
          </h1>
          <p className="subtitle">{LEMA}</p>
        </div>
        <div className="head-actions">
          {phase !== "before" && (
            <div
              className={`streak-pill ${streak >= 7 ? "hot" : ""} ${streakNow.frozen ? "frozen" : ""}`}
              title={streakNow.frozen ? "Racha congelada: gana hoy y se descongela" : "Días ganados seguidos"}
            >
              {streakNow.frozen ? <span aria-label="congelada">❄️</span> : <Icon name="flame" size={20} />}
              <b>{streak}</b>
              <span>{streak === 1 ? "día" : "días"}</span>
            </div>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Bloquear ahora"
            onClick={lock}
          >
            <Icon name="lock" />
          </button>
        </div>
      </header>

      {phase !== "before" && (
        <div className="cycle-bar" aria-hidden="true">
          <i style={{ width: `${(stats.dayNumber / s.cycleLength) * 100}%` }} />
        </div>
      )}

      <GoalCard state={state} today={today} onOpen={onGoRewards} />
      {!hasBio && <BioPromo />}
      <InstallCard appName="Val Q" dismissible />
      <WidgetHint />
      <WhatsNewBanner onOpen={() => setHelp(true)} />
      {needsBackup(s, state, today) && (
        <div className="banner">
          <Icon name="shield" />
          <div className="txt">
            <b>Respalda tu avance</b>
            Guárdalo en Drive por si cambias o pierdes el teléfono.
          </div>
          <button type="button" className="btn sm" onClick={onBackup}>
            Respaldar
          </button>
        </div>
      )}

      {phase === "before" ? (
        <BeforeStart s={s} today={today} onGoRewards={onGoRewards} />
      ) : (
        <>
          <nav className="daynav" aria-label="Día que estás marcando">
            <button
              type="button"
              className="arrow"
              aria-label="Día anterior"
              disabled={selected <= s.startDate}
              onClick={() => onSelect(addDays(selected, -1))}
            >
              <Icon name="chevronLeft" />
            </button>
            <div className="label">
              <strong>
                {phase === "finished" && selected === playable
                  ? "Último día"
                  : dayLabel}
              </strong>
              <span>{formatLong(selected)}</span>
            </div>
            <button
              type="button"
              className="arrow"
              aria-label="Día siguiente"
              disabled={selected >= playable}
              onClick={() => onSelect(addDays(selected, 1))}
            >
              <Icon name="chevronRight" />
            </button>
          </nav>
          {selected !== playable && (
            <button
              type="button"
              className="back-today"
              onClick={() => onSelect(playable)}
            >
              Volver a hoy
            </button>
          )}

          {away > 0 && editable && (
            <section className="card back-card" aria-label="Bienvenido de vuelta">
              <span className="card-title">👋 Bienvenido de vuelta</span>
              <p className="fine" style={{ textAlign: "left" }}>
                Pasaron {away} días sin marcar. No pasa nada: un día fallado es
                información, no un fracaso. ¿Empezamos una semana de reinicio?
                Son {RESTART_DAYS} días en los que ganas el día con{" "}
                {RESTART_GOAL} %, para retomar el ritmo sin presión.
              </p>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    actions.startRestart(today);
                    haptic(12);
                    toast(
                      `Semana de reinicio hasta el ${formatLong(addDays(today, RESTART_DAYS - 1))}. ¡Bienvenido!`,
                      "success",
                    );
                  }}
                >
                  Empezar semana de reinicio
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => actions.dismissBack(today)}
                >
                  Seguir normal
                </button>
              </div>
            </section>
          )}

          {selected === today && editable && (
            <section className="card place-card" aria-label="Dónde estás">
              <span className="card-title">📍 ¿Dónde estás?</span>
              <div className="place-chips" role="group" aria-label="Lugar">
                {PLACES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="chip-btn"
                    aria-pressed={place === p.id}
                    onClick={() => {
                      if (place === p.id) return;
                      actions.setPlace(p.id, today);
                      haptic(10);
                      toast(`${p.emoji} ${p.name}. BilleFlash pasa a ${p.id === "bolivia" ? "bolivianos" : "soles"}.`, "success");
                    }}
                  >
                    {p.emoji} {p.name}
                  </button>
                ))}
              </div>
              <p className="fine" style={{ textAlign: "left" }}>
                {PLACES.find((p) => p.id === place)!.detail} Agradecimiento y afirmaciones, siempre.
              </p>
            </section>
          )}

          {streakNow.frozen && selected === today && !won && !free && (
            <section className="card frozen-card" aria-label="Racha congelada">
              <span className="card-title">❄️ ¿Retomas tu racha?</span>
              <p className="fine" style={{ textAlign: "left" }}>
                Tu racha de {streak} {streak === 1 ? "día" : "días"} está congelada, no perdida. Gana hoy y se
                descongela. Si pasan {FREEZE_DAYS} días seguidos sin volver, recién se reinicia
                {FREEZE_DAYS - streakNow.missed - 1 > 0
                  ? ` (te queda${FREEZE_DAYS - streakNow.missed - 1 === 1 ? "" : "n"} ${FREEZE_DAYS - streakNow.missed - 1} día${FREEZE_DAYS - streakNow.missed - 1 === 1 ? "" : "s"} de margen después de hoy)`
                  : ": hoy es el último día para retomarla"}
                .
              </p>
            </section>
          )}

          {free && (
            <section className="card free-card" aria-label="Día libre">
              <span className="card-title">🌴 Día libre</span>
              <p className="fine" style={{ textAlign: "left" }}>
                Hoy no cuenta nada y tu racha no se pierde. Solo disfruta: descansar también es parte del plan.
              </p>
            </section>
          )}

          {review && (
            <section className="card hello-card" aria-label="Revisión de la semana">
              <span className="card-title">🗓️ Revisión de la semana · 5 min</span>
              <p className="fine">Qué funcionó, qué quitas y lo más importante de la semana que viene.</p>
              <RoutineLine habit={reviewHabit!} run={routines.revision} date={selected} today={today} onOpen={() => setRunner("revision")} />
            </section>
          )}

          {morning && (
            <>
              <SleepCard
                date={selected}
                today={today}
                log={state.days[selected]?.sleep}
                editable={editable}
                seen={s.sleepSeen}
                napStart={state.days[selected]?.napStart}
              />
              {!routines.rutina?.end && (
                <section className="card hello-card" aria-label="Tu rutina">
                  <span className="card-title">☀️ Buenos días</span>
                  <p className="fine">
                    {morningHabit!.guide!.steps.map((x) => x.name).join(" · ")}
                  </p>
                  <RoutineLine
                    habit={morningHabit!}
                    run={routines.rutina}
                    date={selected}
                    today={today}
                    onOpen={() => setRunner("rutina")}
                  />
                </section>
              )}
            </>
          )}
          {evening && (
            <section className="card hello-card" aria-label="Tu rutina de la noche">
              <span className="card-title">🌙 Tu rutina de la noche</span>
              <p className="fine">
                {nightHabit!.guide!.steps.map((x) => x.name).join(" · ")}
              </p>
              <RoutineLine
                habit={nightHabit!}
                run={routines.noche}
                date={selected}
                today={today}
                onOpen={() => setRunner("noche")}
              />
            </section>
          )}

          {!free && (
          <section
            className={`card score ${won ? "won" : ""}`}
            aria-label="Porcentaje del día"
          >
            <div className="score-top">
              <div className="score-num">
                <b>{pct}</b>
                <span>%</span>
              </div>
              <div className="score-text">
                <b>
                  {won
                    ? usedWildcard && pct < goal
                      ? "Día salvado con comodín"
                      : "¡Día ganado!"
                    : sick
                      ? "Modo enfermo"
                      : `Meta: ${goal}%`}
                </b>
                <span>
                  {sick
                    ? won
                      ? "Cumpliste los 4 mínimos. Ahora a descansar."
                      : `Te ${sickLeft === 1 ? "falta 1 mínimo" : `faltan ${sickLeft} mínimos`} para ganar el día.`
                    : won
                      ? special || trip
                        ? `${special ? `${special.emoji} ${special.name}` : "Modo viaje"} · ${countedDone}/${counted.core.length + counted.extras.length} de los que cuentan`
                        : `Núcleo ${coreDone}/${coreShown.length}${exam ? " · modo examen" : ` · secundarios ${extrasDone}/${extrasShown.length}`}`
                      : need
                        ? `Te ${need.core + need.extra === 1 ? "falta" : "faltan"} ${describeNeed(need)}.`
                        : "Hoy ya no alcanza la meta."}
                </span>
              </div>
            </div>
            <div className="score-bar" aria-hidden="true">
              <i style={{ width: `${pct}%` }} />
              <em style={{ left: `${sick ? 100 : goal}%` }} />
            </div>
            {exam && !sick && (
              <p className="score-note">
                Modo examen hasta el {formatLong(s.exam!.to)}: solo cuenta el
                núcleo. Ganas con{" "}
                {Math.ceil((goal / 100) * counted.core.length - 1e-9)} de{" "}
                {counted.core.length}.
              </p>
            )}
            {special && !sick && (
              <p className="score-note">
                {special.emoji} {special.name}: cuentan{" "}
                {counted.core.length + counted.extras.length} hábitos y ganas
                con {goal} %. Los demás ni suman ni restan.
              </p>
            )}
            {restart && !sick && (
              <p className="score-note">
                🔄 Semana de reinicio hasta el {formatLong(restart.to)}: ganas
                el día con {goal} %. Lo que cuenta es volver al ritmo.
                {selected === today && editable && (
                  <>
                    {" "}
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => actions.endRestart(today)}
                    >
                      Ya estoy en ritmo: terminarla
                    </button>
                  </>
                )}
              </p>
            )}
            {trip && !sick && (
              <p className="score-note">
                Modo viaje hasta el {formatLong(s.trip!.to)}: cuentan{" "}
                {counted.core.length + counted.extras.length} hábitos y ganas
                con {goal} %. Los demás ni suman ni restan.
              </p>
            )}
            {editable && !won && wild.available > 0 && (
              <button
                type="button"
                className="btn gold block sm"
                style={{ marginTop: 12 }}
                onClick={() => {
                  actions.useWildcard(selected);
                  celebrate("day");
                  toast(
                    "Comodín usado: este día cuenta como ganado.",
                    "reward",
                  );
                }}
              >
                <Icon name="sparkles" size={17} /> Usar un comodín (tienes{" "}
                {wild.available})
              </button>
            )}
            {editable && usedWildcard && (
              <button
                type="button"
                className="link-btn"
                onClick={() => actions.removeWildcard(selected)}
              >
                Quitar el comodín de este día
              </button>
            )}
          </section>
          )}

          {editable && !free && (
            <button
              type="button"
              className={`btn block sm ${sick ? "" : "ghost"}`}
              style={{ marginBottom: 12 }}
              aria-pressed={sick}
              disabled={!sick && !canSick}
              onClick={() => {
                actions.setSick(selected, !sick);
                haptic(10);
              }}
            >
              <Icon name="heart" size={17} />{" "}
              {sick
                ? "Ya estoy bien: volver a mis hábitos"
                : canSick
                  ? "Estoy enfermo este día"
                  : `Ya llevas ${SICK_MAX_DAYS} días seguidos en modo enfermo`}
            </button>
          )}

          {editable && !sick && (
            <button
              type="button"
              className={`btn block sm ${free ? "" : "ghost"}`}
              style={{ marginBottom: 12 }}
              aria-pressed={free}
              disabled={!free && !canFree}
              onClick={() => {
                actions.setFree(selected, !free);
                haptic(10);
                if (!free) toast("🌴 Día libre: hoy no cuenta nada y tu racha no se pierde.", "success");
              }}
            >
              🌴{" "}
              {free
                ? "Quitar el día libre"
                : canFree
                  ? "Hoy es mi día libre (1 por semana)"
                  : "Ya usaste tu día libre de esta semana"}
            </button>
          )}

          {editable && !sick && !free && <SpecialDayPicker s={s} date={selected} />}

          {sick && (
            <>
              <SectionTitle
                aside={`${sickItems.length - sickLeft}/${sickItems.length} · todos para ganar`}
              >
                Modo enfermo
              </SectionTitle>
              {sickItems.map((it) => {
                const on = Boolean(sickDone[it.id]);
                return (
                  <button
                    key={it.id}
                    type="button"
                    className="habit"
                    aria-pressed={on}
                    disabled={!editable}
                    onClick={() => {
                      const was = isWon(s, state.days, selected);
                      actions.toggleSickItem(selected, it.id);
                      haptic(8);
                      const after = getState();
                      if (
                        after &&
                        !was &&
                        isWon(after.settings, after.days, selected)
                      ) {
                        celebrate("day");
                        toast(
                          "¡Día ganado en modo enfermo! Cuídate.",
                          "success",
                        );
                      }
                    }}
                  >
                    <span className="check">
                      <Icon name="check" size={24} />
                    </span>
                    <span className="body">
                      <span className="name">{it.name}</span>
                      <span className="min">{it.detail}</span>
                    </span>
                  </button>
                );
              })}
              <p className="fine">
                Tus hábitos de siempre no se borran: este día solo no cuentan.
                Máximo {SICK_MAX_DAYS} días seguidos.
              </p>
            </>
          )}

          <WeekCard
            s={s}
            state={state}
            date={selected}
            today={today}
            onPickDay={onSelect}
          />

          {/* Enfermo o día libre: tus hábitos de siempre no se muestran (no cuentan ese día). */}
          {!sick && !free && (
            <>
              <SectionTitle
                aside={
                  special
                    ? `${counted.core.length} cuentan hoy`
                    : trip
                      ? `${counted.core.length} cuentan en el viaje`
                      : `${coreDone}/${coreShown.length} · ${Math.round(w.core)}% c/u`
                }
              >
                Núcleo
              </SectionTitle>
              {coreShown.map((h) => {
                const on = doneOn(state.days, selected, h);
                const other = otherDayDone(state.days, selected, h);
                return (
                  <div key={h.id} className="habit-wrap">
                  <button
                    type="button"
                    className={`habit ${countsHabit(h.id) ? "" : "off"}`}
                    aria-pressed={on}
                    disabled={!editable}
                    onClick={() => onTap("core", h)}
                  >
                    <span className="check">
                      <Icon name="check" size={24} />
                    </span>
                    <span className="body">
                      <span className="name">
                        {habitLabel(h, s.startDate, selected)}
                      </span>
                      {h.steps && (
                        <span className="steps-list">
                          {h.steps.map((st) => (
                            <span key={st}>{st}</span>
                          ))}
                        </span>
                      )}
                      {h.min && <span className="min">{h.min}</span>}
                      {h.either && (
                        <span className="min">
                          {other ? `✓ Hecho el ${formatLong(other)}` : "Vale el sábado o el domingo"}
                        </span>
                      )}
                      {!countsHabit(h.id) && (
                        <span className="min">
                          {notYet(h) && h.since
                            ? `Cuenta desde el ${formatLong(h.since)}`
                            : special
                              ? `Hoy no cuenta (${special.emoji} ${special.name})`
                              : "No cuenta en el viaje"}
                        </span>
                      )}
                    </span>
                    <span className="streak">
                      <b>{currentStreak(state.days, "core", h.id, s, today, h)}</b>
                      <span>racha</span>
                      <small>
                        mejor {bestStreak(state.days, "core", h.id, s, today, h)}
                      </small>
                    </span>
                  </button>
                  {h.guide && !(morning && h.id === "rutina" && !routines.rutina?.end) && !(evening && h.id === "noche") && (
                    <RoutineLine
                      habit={h}
                      run={routines[h.id]}
                      date={selected}
                      today={today}
                      onOpen={() => setRunner(h.id)}
                      compact
                    />
                  )}
                  </div>
                );
              })}

              {extrasShown.length > 0 && (
                <>
                  <SectionTitle
                    aside={
                      special
                        ? `${counted.extras.length} cuentan hoy`
                        : trip
                        ? `${counted.extras.length} cuentan en el viaje`
                        : exam
                          ? "no cuentan en exámenes"
                          : `${extrasDone}/${extrasShown.length} · ${w.extra.toFixed(1).replace(".", ",")}% c/u`
                    }
                  >
                    Secundarios
                  </SectionTitle>
                  <div className="list">
                    {extrasShown.map((h) => {
                      const on = doneOn(state.days, selected, h);
                      const run = currentStreak(
                        state.days,
                        "extra",
                        h.id,
                        s,
                        today,
                        h,
                      );
                      return (
                        <div key={h.id} className="row-wrap">
                        <button
                          type="button"
                          className={`row ${countsHabit(h.id) ? "" : "off"}`}
                          aria-pressed={on}
                          disabled={!editable}
                          onClick={() => onTap("extra", h)}
                        >
                          <span className="box">
                            <Icon name="check" size={16} />
                          </span>
                          <span className="label">
                            {habitLabel(h, s.startDate, selected)}
                          </span>
                          <span className="meta">
                            {!countsHabit(h.id)
                              ? "no cuenta"
                              : run > 0
                                ? `${run} d`
                                : ""}
                          </span>
                        </button>
                        {h.guide && !(evening && h.id === "noche") && (
                          <RoutineLine
                            habit={h}
                            run={routines[h.id]}
                            date={selected}
                            today={today}
                            onOpen={() => setRunner(h.id)}
                      compact
                          />
                        )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          )}

          {!morning && (
            <SleepCard
              date={selected}
              today={today}
              log={state.days[selected]?.sleep}
              editable={editable}
              seen={s.sleepSeen}
            />
          )}

          <MoodPicker
            value={state.days[selected]?.mood}
            disabled={!editable}
            onChange={(m) => {
              actions.setMood(selected, m);
              haptic(8);
            }}
          />

          <p className="fine">
            Márcalo cada noche, en el cierre de las 22:00. Si un día se te pasó,
            vuelve atrás y corrígelo.
          </p>
        </>
      )}
      {help && <HowItWorks s={s} onClose={() => setHelp(false)} />}
      {runnerHabit && (
        <RoutineOverlay
          habit={runnerHabit}
          run={routines[runnerHabit.id]}
          date={selected}
          onClose={() => setRunner(null)}
        />
      )}
    </>
  );
}

function describeNeed(n: { core: number; extra: number }): string {
  const parts: string[] = [];
  if (n.core)
    parts.push(n.core === 1 ? "1 del núcleo" : `${n.core} del núcleo`);
  if (n.extra)
    parts.push(n.extra === 1 ? "1 secundario" : `${n.extra} secundarios`);
  return parts.join(" y ");
}

function needsBackup(s: Settings, state: AppState, today: ISODate): boolean {
  const marked = Object.keys(state.days).filter((d) => d >= s.startDate).length;
  if (marked < 5) return false;
  if (!s.lastBackupAt) return true;
  return diffDays(localDateOf(s.lastBackupAt), today) >= 7;
}

function BioPromo() {
  const [support, setSupport] = useState<"yes" | "maybe" | "no" | null>(null);
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(BIO_PROMO_KEY) === "hide";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    void biometricSupport().then(setSupport);
  }, []);
  if (hidden || !support || support === "no") return null;
  const hide = () => {
    try {
      localStorage.setItem(BIO_PROMO_KEY, "hide");
    } catch {
      /* nada */
    }
    setHidden(true);
  };
  return (
    <div className="banner install" role="region" aria-label="Activar huella">
      <Icon name="fingerprint" />
      <div className="txt">
        <b>Entra con tu huella</b>
        Más rápido que el patrón, y tus datos siguen cifrados.
      </div>
      <button
        type="button"
        className="btn primary sm"
        onClick={async () => {
          try {
            await enableBiometric();
            toast("Huella activada.", "success");
          } catch (e) {
            const m = e instanceof Error ? e.message : "";
            if (m === "NOPRF") {
              toast(
                "Tu teléfono no permite usar la huella aquí. Sigue con tu patrón.",
                "error",
              );
              hide();
            } else toast("No se activó la huella.", "error");
          }
        }}
      >
        Activar
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label="Ahora no"
        onClick={hide}
      >
        <Icon name="x" size={18} />
      </button>
    </div>
  );
}

function BeforeStart({
  s,
  today,
  onGoRewards,
}: {
  s: Settings;
  today: ISODate;
  onGoRewards: () => void;
}) {
  const left = diffDays(today, s.startDate);
  return (
    <section className="card">
      <div className="card-title">Empieza el {formatLong(s.startDate)}</div>
      <p>
        {left === 1 ? "Falta 1 día." : `Faltan ${left} días.`} Revisa tus
        premios: ganas ⭐ con cada día ganado y las canjeas en Premios.
      </p>
      <button
        type="button"
        className="btn primary block"
        style={{ marginTop: 14 }}
        onClick={onGoRewards}
      >
        <Icon name="gift" size={18} /> Ver mis premios
      </button>
      <button
        type="button"
        className="btn block"
        style={{ marginTop: 8 }}
        onClick={() => {
          actions.setStartDate(today);
          toast("Tu ciclo empieza hoy.", "success");
        }}
      >
        <Icon name="calendar" size={18} /> Prefiero empezar hoy
      </button>
    </section>
  );
}

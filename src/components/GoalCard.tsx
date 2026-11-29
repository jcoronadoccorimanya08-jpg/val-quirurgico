import { diffDays, formatLong, plural, type ISODate } from '../lib/dates';
import { allSegmentProgress, cycleEnd } from '../lib/engine';
import { specialStatus } from '../lib/rewards';
import { bestWonStreak, itemStars, itemTier, nextStarGoal, starTotals, tierInfo, tierLevel } from '../lib/stars';
import { OTHER_NAME, teamFor } from '../lib/team';
import type { AppState } from '../lib/types';
import { Icon } from './Icon';

/** Tu meta, todos los días arriba en Hoy: el premio especial y, si no hay, el próximo premio del fondo. */
export function GoalCard({ state, today, onOpen }: { state: AppState; today: ISODate; onOpen: () => void }) {
  const s = state.settings;
  const progress = allSegmentProgress(s, state.days, today);
  const sp = s.special;
  const st = specialStatus(s, progress, today);
  const showSpecial = sp && st.kind !== 'none' && st.kind !== 'claimed' && (!sp.date || today <= sp.date);

  if (showSpecial && sp) {
    const days = sp.date ? diffDays(today, sp.date) : null;
    let line: string;
    if (st.kind === 'available') line = '¡Desbloqueado! Ya puedes reclamarlo.';
    else if (st.kind === 'locked' && st.reason === 'date')
      line = `Se desbloquea el ${formatLong(st.unlockDate)} · ya tienes ${st.weeksWon} de ${st.required} semanas.`;
    else if (st.kind === 'locked')
      line = `Llevas ${st.weeksWon} de ${st.required} semanas ganadas${today < st.unlockDate ? ` · se desbloquea el ${formatLong(st.unlockDate)}` : ''}.`;
    else line = '';
    return (
      <button type="button" className={`goal ${st.kind === 'available' ? 'ready' : ''}`} onClick={onOpen} aria-label="Tu meta">
        <span className="goal-icon">
          <Icon name="target" size={22} />
        </span>
        <span className="goal-body">
          <span className="goal-eyebrow">Tu meta</span>
          <b>{sp.name}</b>
          <span className="goal-sub">{line}</span>
        </span>
        {days !== null && days >= 0 && (
          <span className="goal-count">
            <b>{days}</b>
            <small>{days === 1 ? 'día' : 'días'}</small>
          </span>
        )}
      </button>
    );
  }

  // Después del premio especial: el gran premio compartido con Bitácora.
  const g = s.grand;
  const team = g ? teamFor(s, state.days, today) : null;
  if (g && team && !team.other?.grandClaimed) {
    const end = cycleEnd(s);
    const left = diffDays(today, end);
    const ready = team.victories >= g.weeks && today >= end;
    const line = ready
      ? `¡Lo lograste! Reclámalo en ${OTHER_NAME}.`
      : left < 0
        ? `Te faltaron ${plural(g.weeks - team.victories, 'semana victoriosa', 'semanas victoriosas')}. Va de nuevo en tu próximo ciclo.`
        : `${team.victories} de ${g.weeks} semanas victoriosas`;
    return (
      <button type="button" className={`goal ${ready ? 'ready' : ''}`} onClick={onOpen} aria-label="Tu meta">
        <span className="goal-icon">
          <Icon name="trophy" size={22} />
        </span>
        <span className="goal-body">
          <span className="goal-eyebrow">Gran premio compartido</span>
          <b>{g.name}</b>
          <span className="goal-sub">{line}</span>
        </span>
        {left >= 0 && !ready && (
          <span className="goal-count">
            <b>{left}</b>
            <small>{left === 1 ? 'día' : 'días'}</small>
          </span>
        )}
      </button>
    );
  }

  // Desde la 3.13: tu próximo premio en ⭐ (y si su escala todavía no se abrió, qué racha te falta).
  const redeemed = new Set(state.redemptions.map((r) => r.itemId));
  const t = starTotals(state, today, progress);
  const level = tierLevel(bestWonStreak(s, state.days, today));
  const next = nextStarGoal(s, t.balance, level, redeemed);
  if (!next) return null;
  const cost = itemStars(next);
  const tier = tierInfo(itemTier(next));
  const locked = tier.level > level;
  const left = Math.max(0, cost - t.balance);
  const ready = !locked && left === 0;
  return (
    <button type="button" className={`goal ${ready ? 'ready' : ''}`} onClick={onOpen} aria-label="Tu meta">
      <span className="goal-icon">
        <Icon name="gift" size={22} />
      </span>
      <span className="goal-body">
        <span className="goal-eyebrow">Tu próximo premio</span>
        <b>{next.name}</b>
        <span className="goal-sub">
          {ready
            ? '¡Ya te alcanza! Canjéalo en Premios.'
            : locked
              ? `Se abre en ${tier.emoji} ${tier.name} (racha de ${tier.label}) · tienes ${t.balance} ⭐`
              : `Te faltan ${left} ⭐ · tienes ${t.balance} ⭐`}
        </span>
      </span>
      <span className="goal-count">
        <b>{Math.min(100, Math.round((t.balance / Math.max(1, cost)) * 100))}%</b>
        <small>listo</small>
      </span>
    </button>
  );
}

import { useEffect, useState } from 'react';
import { TIERS } from '../lib/badges';
import { TIERS as STAR_TIERS, WEEK_STARS } from '../lib/stars';
import { OTHER_NAME, VICTORY_PCT } from '../lib/team';
import type { Settings } from '../lib/types';
import { Icon } from './Icon';

/** Lo nuevo de esta versión (se muestra una vez después de actualizar). */
export const WHATS_NEW = {
  version: __APP_VERSION__,
  items: [
    '📍 3 lugares que eliges en Hoy: Casa Bolivia (todo, con compras), Casa Perú (sin compras) y Trabajo de viaje (cara, dientes y barba; sin ducha ni gym). BilleFlash cambia sola a bolivianos o soles.',
    '🎯 Meta del día: 60 %, y todos tus hábitos valen igual (Atrium, ajedrez y sudoku también). Sube 5 % cada 2 semanas ganadas seguidas, hasta 85 %. La versión mínima vale.',
    '❄️ Racha congelada: si no ganas un día, tu racha se congela en vez de perderse. Ganas hoy y se descongela. Recién con 3 días seguidos sin volver se reinicia.',
    '🌴 Un día libre por semana: no cuenta nada y la racha no se pierde. Y ⭐ Día especial: solo agradecimiento y diario.',
    '🧺 Fin de semana (sábado o domingo): lavar ropa, limpiar y ordenar el cuarto y aprender programación. El domingo en la noche, la revisión de la semana (5 min).',
    '⏰ Alarma a las 05:15. Lectura de 15 min, rutina de la noche nueva y «😴 Voy a descansar» para las siestas.',
    '🎧 Ya puedes elegir tu audio: la app ya no se bloquea mientras lo buscas.',
    '🏆 En premios queda solo el parapente; agrega, edita o borra los tuyos en Premios.',
  ],
};

const SEEN_KEY = 'val-quirurgico.seen-version';

/** Todas las reglas, con tus números actuales. */
export function HowItWorks({ s, onClose }: { s: Settings; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const extraWeight = 100 - s.coreWeight;
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Cómo funciona">
      <button type="button" className="icon-btn overlay-close" aria-label="Cerrar" onClick={onClose}>
        <Icon name="x" />
      </button>
      <main className="help">
        <div className="eyebrow">Val Q</div>
        <h1 className="title">Cómo funciona</h1>

        <section className="card">
          <div className="card-title">Tu día</div>
          <ul>
            <li>
              El <b>núcleo</b> ({s.core.length} hábitos) vale {s.coreWeight} % y los <b>secundarios</b>, {extraWeight} %. La versión mínima del núcleo también cuenta.
            </li>
            <li>
              <b>Ganas el día con {s.dayGoal} % o más.</b> Un comodín también lo gana.
            </li>
            <li>
              <b>Modo examen:</b> esos días solo cuenta el núcleo, y cada hábito vale lo mismo.
            </li>
            <li>
              <b>Modo viaje</b> (Ajustes → Ciclo): esas fechas solo cuentan los hábitos que elijas, con la meta que pongas. Los demás ni suman ni restan.
            </li>
            <li>
              <b>Días especiales</b> (Hoy → «¿Día especial?»): Aventura, Paseo en familia, Descanso, Sin U o los que crees en Ajustes. Ese día solo cuentan sus hábitos y su meta; Aventura marca solo el gym. Al Descanso te recomiendo máximo uno por semana.
            </li>
            <li>
              <b>Días de cada hábito</b> (Ajustes → Núcleo): un hábito de fin de semana (lavar ropa el sábado, las compras el domingo) solo aparece y cuenta ese día; los otros días ni suma ni resta.
            </li>
            <li>
              <b>Un cambio de hábitos o de pesos vale desde hoy</b> (o desde mañana si hoy ya ganaste): tus días pasados se siguen calculando como eran.
            </li>
            <li>
              <b>Modo «volver»:</b> si pasan 3 días o más sin marcar, te recibe con «Bienvenido de vuelta» y te propone una semana de reinicio: 7 días en los que ganas el día con 40 %.
            </li>
            <li>Márcalo cada noche (a las 22:00 te llega el cierre de la noche). Si un día se te pasó, vuelve atrás con la flecha y corrígelo.</li>
          </ul>
        </section>

        <section className="card">
          <div className="card-title">Tu mañana, tu noche y tu sueño</div>
          <ul>
            <li>
              <b>Rutina guiada:</b> un paso a la vez y solo «Listo». Si te pasas del tiempo, igual cuenta: es un hábito, no un examen. Al terminar se marca sola y ves «Completada en X min» con la hora, para compararla después en Avance.
            </li>
            <li>
              <b>Mi sueño:</b> va en el día en que te levantas. Con 3 toques (me dormí, me levanté, siesta) ves tus horas. Como siempre te levantas a las 6, «Dormir» se cumple por la hora de acostarte: si fue hasta las 00:00, se marca solo.
            </li>
            <li>
              <b>Con Rachas</b> tu sueño se calcula solo: si la pantalla queda apagada 2 horas o más en la noche, ahí te dormiste; prenderla un ratito en la madrugada no corta. Tú confirmas con un toque. Los avisos del celular (06:05, 22:00 el cierre de la noche y 23:30 a la cama) se cambian en Ajustes.
            </li>
            <li>
              <b>Focus Flow</b> (en este teléfono) marca solos Bloque profundo (25 min), Lectura (15; tu libro o lo de la U), Gym (20), Meditar (10) y Anki (10), y anota tu café-siesta. Lo que quitas a mano no vuelve.
            </li>
          </ul>
        </section>

        <section className="card">
          <div className="card-title">Tu semana y tus ⭐</div>
          <ul>
            <li>
              <b>Ganas la semana con {s.weeklyGoal} de 7 días ganados.</b> El tramo final es más corto y su meta baja.
            </li>
            <li>
              <b>1 ⭐</b> por cada día ganado en Val Q (con comodín no), cada día limpio en {OTHER_NAME} y cada día con tu meta en Focus Flow. <b>+{WEEK_STARS} ⭐</b> por semana ganada y cada vez que tu mejor racha en {OTHER_NAME} llega a 3, 7, 14… días. Entre las apps solo viajan números.
            </li>
            <li>
              Cada semana ganada te da un <b>cofre sorpresa</b> (+5 o +10 ⭐, un comodín o una noche de peli) y cada 2 semanas ganadas, un <b>comodín</b> para salvar un día malo.
            </li>
            <li>
              <b>Escalas:</b> tu mejor racha de días ganados abre premios más grandes: {STAR_TIERS.map((t) => `${t.emoji} ${t.name} (${t.label})`).join(', ')}. Una racha cortada no te quita la escala.
            </li>
            <li>
              Cada premio tiene su costo en ⭐ y su precio en Bs. Tu <b>presupuesto es Bs {s.fundPerWeek} por semana</b>: la tienda te avisa si un canje lo pasa. El premio especial se desbloquea desde su fecha con las semanas que elegiste.
            </li>
          </ul>
        </section>

        <section className="card">
          <div className="card-title">Insignias</div>
          <ul>
            <li>
              Cada bloque de 2 semanas con <b>{s.weeklyGoal * 2} días ganados</b> sube un nivel: {TIERS.join(', ')}.
            </li>
            <li>Si un bloque no sale, no pierdes lo que ya ganaste: vas por el siguiente.</li>
          </ul>
        </section>

        <section className="card">
          <div className="card-title">Semana victoriosa con {OTHER_NAME}</div>
          <ul>
            <li>
              Si el promedio de tu semana en Val Q y en {OTHER_NAME} llega a <b>{VICTORY_PCT} %</b>, la semana es victoriosa.
            </li>
            <li>El gran premio compartido se gana con las semanas victoriosas que elegiste y se reclama en {OTHER_NAME} el último día del ciclo.</li>
            <li>Las dos apps se pasan solo esos porcentajes, nunca tus hábitos. Ponles el mismo inicio de ciclo.</li>
          </ul>
        </section>

        <section className="card">
          <div className="card-title">Tu ánimo</div>
          <ul>
            <li>Marca cómo estuvo tu ánimo con un toque. En Avance ves tu porcentaje según tu ánimo.</li>
          </ul>
        </section>

        <section className="card">
          <div className="card-title">Tus datos</div>
          <ul>
            <li>Se guardan cifrados solo en este teléfono y se abren con tu patrón o tu huella.</li>
            <li>
              <b>Haz un respaldo cada semana</b> (Ajustes → Respaldo). Si olvidas el patrón, nadie puede abrir tus datos.
            </li>
          </ul>
        </section>

        <button type="button" className="btn primary block" style={{ marginTop: 16 }} onClick={onClose}>
          Entendido
        </button>
      </main>
    </div>
  );
}

/** Aviso en Hoy: «Cómo funciona» la primera vez y «Novedades» después de cada actualización. */
export function WhatsNewBanner({ onOpen }: { onOpen: () => void }) {
  const [seen, setSeen] = useState<string | null | undefined>(() => {
    try {
      return localStorage.getItem(SEEN_KEY);
    } catch {
      return WHATS_NEW.version;
    }
  });
  if (seen === WHATS_NEW.version) return null;
  const hide = () => {
    try {
      localStorage.setItem(SEEN_KEY, WHATS_NEW.version);
    } catch {
      /* nada */
    }
    setSeen(WHATS_NEW.version);
  };
  const first = seen === null;
  return (
    <div className="banner gold" role="region" aria-label={first ? 'Cómo funciona' : 'Novedades'}>
      <Icon name="sparkles" />
      <div className="txt">
        <b>{first ? '¿Cómo funciona Val Q?' : 'Novedades'}</b>
        {first ? 'Todas las reglas en un minuto.' : WHATS_NEW.items.join(' ')}
      </div>
      <button
        type="button"
        className="btn sm"
        onClick={() => {
          hide();
          onOpen();
        }}
      >
        Ver
      </button>
      <button type="button" className="icon-btn" aria-label="Cerrar aviso" onClick={hide}>
        <Icon name="x" size={18} />
      </button>
    </div>
  );
}

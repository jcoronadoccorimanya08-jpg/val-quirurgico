import type { ISODate } from './dates';

/** Meta que cambia con las semanas del ciclo (por ejemplo, Meditar 10 min → 15 min). */
export interface HabitLevel {
  fromWeek: number;
  name: string;
}

/** Un paso de una rutina guiada: lo que haces, los minutos que te das y, si quieres, otra forma de hacerlo. */
export interface RoutineStep {
  name: string;
  /** Minutos que te das (si te pasas, igual cuenta: es un hábito, no un examen). */
  min: number;
  /** Otra opción que también vale (por ejemplo, «Solo cara y aseo» si hace frío). */
  alt?: string;
}

/** Rutina guiada (desde la 3.11): un paso a la vez, solo con «Listo». */
export interface HabitGuide {
  /** A qué hora piensas empezar («06:00»), para comparar después. Vacío: sin hora (el cronómetro de la lectura). */
  at: string;
  steps: RoutineStep[];
}

export interface Habit {
  /** Identificador estable: el historial se guarda con este id, aunque cambie el nombre. */
  id: string;
  name: string;
  /** Versión mínima para un día malo (núcleo). */
  min?: string;
  /** Pasos que se muestran como guía (por ejemplo, la rutina de la mañana). */
  steps?: string[];
  /** Rutina guiada (pasos con minutos). Si está, se puede hacer paso a paso. */
  guide?: HabitGuide;
  levels?: HabitLevel[];
  /** Desde qué día cuenta (se agregó con el ciclo en marcha): los días anteriores no cambian. */
  since?: ISODate;
  /**
   * 3.14: días de la semana en que cuenta (0 = domingo … 6 = sábado), como lavar ropa el sábado. Los otros días no
   * aparecen ni suman ni restan. Sin esto, todos los días.
   */
  days?: number[];
  /**
   * 3.15: en qué lugares cuenta (Casa Bolivia, Casa Perú, Trabajo de viaje). Sin esto, en todos. El gym no va en el
   * viaje; las compras de la semana, solo en Casa Bolivia.
   */
  places?: Place[];
  /**
   * 3.15: con `days` de más de un día (sábado y domingo), basta hacerlo uno de esos días seguidos: lavar ropa el
   * sábado o el domingo.
   */
  either?: true;
}

/** 3.15: dónde estás. Lo eliges tú en Hoy; BilleFlash cambia sola a bolivianos (Bolivia) o soles (Perú y viaje). */
export type Place = 'bolivia' | 'peru' | 'viaje';

/** 3.15: desde qué día estás en cada lugar (así los días pasados se calculan con el lugar que tenían). */
export interface PlaceMark {
  from: ISODate;
  place: Place;
}

/**
 * 3.14: cómo se calculaba el día antes de un cambio de hábitos o de pesos. Hasta `until` (inclusive) cada día se
 * calcula con este plan, así un cambio nunca cambia tus días pasados (ni quita un día ganado).
 */
export interface PastPlan {
  until: ISODate;
  core: Habit[];
  extras: Habit[];
  coreWeight: number;
  dayGoal: number;
  /** 3.15: todos los hábitos valen igual (sin peso aparte del núcleo). */
  equal?: true;
}

/** 3.14, modo «volver»: una semana de reinicio con meta baja después de unos días sin marcar. */
export interface RestartWeek {
  from: ISODate;
  to: ISODate;
  dayGoal: number;
}

export type Theme = 'system' | 'dark' | 'light' | 'black';
export type Accent = 'verde' | 'violeta' | 'lima' | 'rosa';
export type TextSize = 'normal' | 'grande';

/** Temporada de exámenes: esos días solo cuenta el núcleo. */
export interface ExamPeriod {
  from: ISODate;
  to: ISODate;
}

/**
 * Modo viaje: en esas fechas solo cuentan los hábitos elegidos (los demás ni suman ni restan).
 * Las fechas se escriben en la app: nunca en el código.
 */
export interface TripMode {
  from: ISODate;
  to: ISODate;
  /** Ids de los hábitos (núcleo o secundarios) que cuentan esos días. */
  habits: string[];
  /** Meta del día durante el viaje (si no, la de siempre). */
  dayGoal?: number;
}

export interface CatalogItem {
  id: string;
  name: string;
  /** Precio en Bs (lo que gastas de verdad; cuenta para tu presupuesto). */
  price: number;
  /** false = guardado para "más adelante". */
  active: boolean;
  /** 3.13: cuántas ⭐ cuesta (si no, sale del precio: Bs 100 = 30 ⭐). */
  stars?: number;
  /** 3.13: desde qué escala se abre (1 Bronce … 5 Diamante; si no, sale de las ⭐). */
  tier?: number;
}

/**
 * Tipo de día especial (3.13): nombre, emoji, qué hábitos cuentan y la meta. Se elige con un toque en Hoy (también
 * para días pasados). Lo personal (por ejemplo «Parapente») se escribe en la app.
 */
export interface SpecialDayType {
  id: string;
  emoji: string;
  name: string;
  /** Ids de los hábitos que cuentan ese día (los demás ni suman ni restan). */
  habits: string[];
  /** Meta del día (si no, la de siempre). */
  dayGoal?: number;
  /** Hábitos que se marcan solos al elegirlo (🏔️ Aventura cuenta como gym). */
  marks?: string[];
  /** Recomendación: máximo por semana (😌 Descanso: 1). Solo avisa. */
  weekMax?: number;
  /** Lo quitaste, pero ya lo habías usado: sigue valiendo para esos días y no sale para elegir. */
  hidden?: true;
}

/** Un día especial elegido: el tipo y lo que se marcó solo (para desmarcarlo si lo quitas). */
export interface SpecialDayMark {
  t: string;
  m?: string[];
}

/** Premio especial con fecha (por ejemplo, un viaje). Se escribe en la app: nunca va en el código. */
export interface SpecialPrize {
  name: string;
  /** Fecha del premio (opcional), para la cuenta regresiva. */
  date?: ISODate;
  /** Desde cuándo se puede desbloquear. */
  unlockDate: ISODate;
  /** Semanas ganadas necesarias para desbloquearlo. */
  requiredWeeks: number;
  claimedAt?: string;
}

/** Gran premio compartido con Bitácora: se gana con semanas victoriosas (el promedio de las dos apps llega a 80 %). Se escribe en la app. */
export interface SharedGrand {
  name: string;
  /** Semanas victoriosas necesarias. */
  weeks: number;
  /** 3.14: se reclama en Val Q (antes, en Bitácora). */
  claimedAt?: string;
}

/** Avisos del celular (Rachas 3.13): la hora de cada uno («06:05») o null si está apagado. */
export interface Avisos {
  manana: string | null;
  noche: string | null;
  cama: string | null;
}

export interface Settings {
  startDate: ISODate;
  cycleLength: number;
  /** Días ganados necesarios en una semana de 7 días para ganarla. */
  weeklyGoal: number;
  core: Habit[];
  extras: Habit[];
  /** Hábitos guardados para vacaciones: no cuentan hasta que los actives. */
  vacation: Habit[];
  /** Porcentaje del día que vale el núcleo (el resto, los secundarios). */
  coreWeight: number;
  /** Porcentaje mínimo para ganar el día. */
  dayGoal: number;
  /** 3.15: todos los hábitos valen igual (Atrium, ajedrez y sudoku suman como los demás). */
  equal?: true;
  /** 3.15: dónde estás desde cada fecha (el último que empezó vale). Sin esto, Casa Bolivia. */
  places?: PlaceMark[];
  /**
   * 3.15: la meta sube sola 5 % cada 2 semanas ganadas seguidas, hasta 85 %. Es la fecha desde la que se cuentan
   * las semanas (la última subida o cuando se activó). Sin esto, la meta no sube sola.
   */
  goalBump?: ISODate;
  exam: ExamPeriod | null;
  /** Opcional: los estados guardados antes no lo tienen (se lee como null). */
  trip?: TripMode | null;
  /** Cambios de una sola vez que ya se aplicaron a tus datos (para no repetirlos). */
  applied?: string[];
  /**
   * Lo que Focus Flow ya marcó, para no volver a marcarlo si lo quitas a mano: «2026-11-29» (Bloque profundo,
   * como en la 3.10), «2026-11-29:gym» (un hábito) o «2026-11-29:nap:14:05» (una siesta).
   */
  focusApplied?: string[];
  /** Avisos del celular (Rachas): si no hay, 06:05, 22:00 (cierre de la noche) y 23:30. */
  avisos?: Avisos;
  /** 3.14: planes anteriores (ver PastPlan): tus días pasados se calculan como eran. */
  plans?: PastPlan[];
  /** 3.14: semana de reinicio (modo «volver»). */
  restart?: RestartWeek | null;
  /** 3.14: el último día marcado antes de la ausencia que ya te saludó «Bienvenido de vuelta» (para no repetirlo). */
  backSeen?: ISODate;
  /** Lo que Rachas propuso para «Mi sueño» y dijiste que no (para no volver a preguntar). */
  sleepSeen?: string[];
  /** Bs por semana para premios (desde la 3.13 es tu presupuesto; antes sumaba al fondo cada semana ganada). */
  fundPerWeek: number;
  /** 3.13: tus tipos de día especial y los días que elegiste (por fecha). */
  specialTypes?: SpecialDayType[];
  specialDays?: Record<ISODate, SpecialDayMark>;
  catalog: CatalogItem[];
  special: SpecialPrize | null;
  /** Opcional: los estados guardados antes no lo tienen (se lee como null). */
  grand: SharedGrand | null;
  theme: Theme;
  /** Opcionales: los estados guardados antes no los tienen (verde y normal). */
  accent?: Accent;
  textSize?: TextSize;
  /** Minutos fuera de la app antes de pedir el patrón otra vez (0 = al salir). */
  /** Código de sincronización celular ↔ tablet (solo dentro de tus datos cifrados). */
  syncCode?: string;
  autoLockMinutes: number;
  createdAt: string;
  lastBackupAt?: string;
}

/** Ánimo del día: 1 = muy mal … 5 = muy bien. */
export type Mood = 1 | 2 | 3 | 4 | 5;

/** Una rutina hecha (o en curso) ese día. Las horas van en milisegundos. */
export interface RoutineRun {
  start: number;
  /** Cuándo tocaste «Listo» en cada paso, en orden. */
  done: number[];
  /** Pasos que hiciste con la otra opción (por su número, desde 0). */
  alt?: number[];
  /** Cuándo terminaste todo. */
  end?: number;
}

/** Una siesta: a qué hora empezó y cuántos minutos. */
export interface Nap {
  at: string;
  min: number;
  /** Vino de la café-siesta de Focus Flow. */
  src?: 'focus';
}

/**
 * Mi sueño (desde la 3.11). Va en el día en que te levantas: «bed» es la hora en que te dormiste la noche
 * anterior (o pasada la medianoche) y «wake» la hora en que te levantaste. Las siestas son de ese día.
 */
export interface SleepLog {
  bed?: string;
  wake?: string;
  naps?: Nap[];
  /** «auto»: lo calculó Rachas con la pantalla; «mano»: lo pusiste tú. */
  src?: 'auto' | 'mano';
}

export interface DayLog {
  core: Record<string, boolean>;
  extra: Record<string, boolean>;
  /** Día salvado con un comodín: cuenta como ganado. */
  wildcard?: boolean;
  /** Día en modo enfermo: solo cuentan los mínimos de SICK_ITEMS (en sickDone). */
  sick?: boolean;
  sickDone?: Record<string, boolean>;
  mood?: Mood;
  /** Rutinas guiadas de ese día, por id del hábito («rutina», «noche»). */
  routines?: Record<string, RoutineRun>;
  sleep?: SleepLog;
  /** 3.15: día libre planificado (1 por semana): no cuenta nada y la racha no se pierde. */
  free?: boolean;
  /** 3.15: «Voy a descansar»: cuándo empezó la siesta (milisegundos). Al tocar «Ya desperté» pasa a `sleep.naps`. */
  napStart?: number;
  updatedAt?: string;
}

export type ChestOutcome = 'bs20' | 'bs50' | 'wildcard' | 'movie';

export interface Chest {
  outcome: ChestOutcome;
  openedAt: string;
}

export interface Redemption {
  id: string;
  itemId: string;
  name: string;
  price: number;
  at: string;
  /** 3.13: ⭐ que costó (los canjes de antes se pagaron con el fondo en Bs). */
  stars?: number;
}

/** ⭐ que llegaron de las otras apps ese día (solo números): b = Bitácora, f = Focus Flow, d = Mi Diario (hasta la 3.13). */
export interface StarApps {
  b?: number;
  f?: number;
  d?: number;
}

/** Tus ⭐ (3.13): se ganan en tus apps y se canjean en la tienda de Val Q. */
export interface StarsState {
  /** Desde qué día se ganan ⭐ (cuando llegó la 3.13, o el inicio de un ciclo nuevo). */
  since: ISODate;
  /** Cuándo pasó eso (los cofres abiertos antes ya estaban en tu fondo). */
  at: string;
  /** ⭐ con las que empezaste: tu fondo en Bs convertido (Bs 100 = 30 ⭐) o lo que te quedó del ciclo anterior. */
  opening: number;
  /** Lo que llegó de las otras apps, por día. Una ⭐ ganada no se pierde. */
  apps: Record<ISODate, StarApps>;
}

/** Resumen de un ciclo terminado (se guarda al empezar uno nuevo). */
export interface CycleSummary {
  start: ISODate;
  end: ISODate;
  /** Días que contaron (marcados o pasados). */
  days: number;
  daysWon: number;
  avgPct: number;
  weeksWon: number;
  weeksTotal: number;
  badges: number;
  /** Bs que entraron al fondo (semanas + bonos de cofres). */
  fundEarned: number;
  redeemed: number;
  archivedAt: string;
  /** 3.13: ⭐ ganadas en ese ciclo y las que pasaron al siguiente. */
  starsEarned?: number;
  starsLeft?: number;
}

export interface AppState {
  schema: 2;
  settings: Settings;
  days: Record<ISODate, DayLog>;
  /** Cofres abiertos, por número de semana del ciclo. */
  chests: Record<string, Chest>;
  redemptions: Redemption[];
  /** Opcional: ciclos anteriores (los estados guardados antes no lo tienen). */
  history?: CycleSummary[];
  /** 3.13: tus ⭐ (si no hay, todavía no llegó la 3.13). */
  stars?: StarsState;
}

export type HabitKind = 'core' | 'extra';

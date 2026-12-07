import { addDays, type ISODate } from './dates';
import type { CatalogItem, ExamPeriod, Habit, HabitGuide, SpecialDayType, SpecialPrize } from './types';

export const APP_NAME = 'Val quirúrgico';
export const SHORT_NAME = 'Val Q';
export const LEMA = 'La presión es un privilegio';
export const CYCLE_LENGTH = 90;
export const DEFAULT_WEEKLY_GOAL = 6;
/** Peso del núcleo de la base (3.13). Desde la 3.14 el núcleo nuevo usa CORE_WEIGHT_314. */
export const DEFAULT_CORE_WEIGHT = 60;
export const DEFAULT_DAY_GOAL = 65;
export const DEFAULT_FUND_PER_WEEK = 100;
export const MAX_EXTRAS = 12;
export const AUTOLOCK_OPTIONS = [0, 1, 5] as const;

/** Rutina de la mañana guiada (3.11): unos 31 minutos. */
export const MORNING_GUIDE: HabitGuide = {
  at: '06:00',
  steps: [
    { name: 'Tender la cama y ducha', min: 10, alt: 'Solo cara y aseo' },
    { name: 'Desayuno', min: 15 },
    { name: 'Agradecimiento y afirmaciones', min: 6 },
  ],
};

/** Rutina de la noche guiada (3.14: 35 min, desde las 22:00, con el aviso del cierre de la noche). */
export const NIGHT_GUIDE: HabitGuide = {
  at: '22:00',
  steps: [
    { name: 'Pendientes: decirlos o ponerlos en el calendario', min: 10 },
    { name: 'Mochila y ropa lista', min: 10 },
    { name: 'Repasar una materia', min: 15 },
  ],
};

/** Los pasos de la rutina de la noche hasta la 3.13 (para cambiarlos solo si no los tocaste). */
export const NIGHT_STEPS_313 = ['Pendientes de mañana (en Mi Diario)', 'Mochila lista', 'Celular a cargar lejos de la cama', 'Repasar lo difícil'];

/** 3.14: la lectura (una sola, 30 min) con cronómetro: es una rutina de un paso, sin hora fija. */
export const READING_GUIDE: HabitGuide = { at: '', steps: [{ name: 'Leer', min: 30 }] };

/** Los pasos en texto (para verlos en la lista sin abrir la rutina). */
export const guideSteps = (g: HabitGuide): string[] => g.steps.map((x) => `${x.name}, ${x.min} min${x.alt ? ` (o ${x.alt.charAt(0).toLowerCase()}${x.alt.slice(1)})` : ''}`);

export const SLEEP_NAME = 'Dormir: a la cama a las 23:00';
export const SLEEP_MIN = 'Día malo: a la cama antes de las 00:00 (igual te levantas a las 6). La siesta se anota aparte.';
/** 3.14: una sola lectura de 30 min (vale tu libro o lo de la U), con cronómetro. */
export const READING_NAME = 'Lectura 30 min';
export const READING_MIN = 'Día malo: 15 minutos. Vale tu libro o lo de la U.';
/** Los textos de la lectura de la 3.11 a la 3.13 (para cambiarlos solo si no los tocaste). */
export const READING_NAME_311 = 'Lectura 30 min (libro tuyo, no de la U)';
export const READING_MIN_311 = 'Día malo: 15 minutos. En modo examen vale leer de la U.';
export const READING_U_NAME = 'Lectura de la U 15 min';

/**
 * La base de hábitos (núcleo de 5 y 8 secundarios, como en la 3.13). Un estado nuevo pasa además por el cambio de
 * la 3.14 (`layout314` en migrations.ts): núcleo de 9, hábitos de fin de semana y 3 secundarios.
 */
export const DEFAULT_CORE: Habit[] = [
  { id: 'sueno', name: SLEEP_NAME, min: SLEEP_MIN },
  {
    id: 'rutina',
    name: 'Rutina de la mañana',
    min: 'Día malo: levantarte a tu hora y tender la cama.',
    steps: guideSteps(MORNING_GUIDE),
    guide: MORNING_GUIDE,
  },
  { id: 'gym', name: 'Gym', min: 'Día malo: 20 minutos, aunque sea lo básico.' },
  { id: 'estudio', name: 'Bloque profundo sin celular', min: 'Día malo: un bloque de 25 minutos.' },
  { id: 'lectura30', name: READING_NAME, min: READING_MIN },
];

/** Rutina de la noche: secundario (3.11); desde la 3.14, núcleo. */
export const NIGHT_HABIT: Habit = { id: 'noche', name: 'Rutina de la noche', steps: guideSteps(NIGHT_GUIDE), guide: NIGHT_GUIDE };

// ---------- 3.14: núcleo nuevo ----------

/** Lo que pasa de secundario a núcleo en la 3.14 (en este orden, después de los 5 de siempre). */
export const TO_CORE_314 = ['anki', 'meditar', 'diario', 'noche'] as const;
/** Peso del núcleo desde la 3.14: el núcleo es lo que haces sí o sí; los secundarios suman poquito (5 % c/u). */
export const CORE_WEIGHT_314 = 85;

export const SATURDAY = 6;
export const SUNDAY = 0;
/** Hábitos de fin de semana (3.14): solo aparecen y cuentan ese día. Se cambian en Ajustes. */
export const WEEKEND_HABITS: Habit[] = [
  { id: 'ropa', name: 'Lavar ropa', days: [SATURDAY] },
  { id: 'cuarto', name: 'Limpiar mi cuarto', days: [SATURDAY] },
  { id: 'estantes', name: 'Limpiar mis estantes', days: [SATURDAY] },
  { id: 'cuadernos', name: 'Ordenar cuadernos y tareas', days: [SATURDAY] },
  { id: 'aseo', name: 'Aseo completo (uñas y todo)', days: [SATURDAY] },
  { id: 'compras', name: 'Compras para la semana', days: [SUNDAY] },
];

/** Modo «volver» (3.14): después de estos días seguidos sin marcar, te recibe con «Bienvenido de vuelta». */
export const AWAY_DAYS = 3;
/** Semana de reinicio: 7 días con esta meta del día. */
export const RESTART_DAYS = 7;
export const RESTART_GOAL = 40;

/** Días de la semana para elegir (0 = domingo), en el orden de acá: lunes primero. */
export const WEEK_CHIPS: { d: number; l: string; name: string }[] = [
  { d: 1, l: 'L', name: 'lunes' },
  { d: 2, l: 'M', name: 'martes' },
  { d: 3, l: 'M', name: 'miércoles' },
  { d: 4, l: 'J', name: 'jueves' },
  { d: 5, l: 'V', name: 'viernes' },
  { d: 6, l: 'S', name: 'sábado' },
  { d: 0, l: 'D', name: 'domingo' },
];

// ---------- Mi sueño ----------

/** Horas que tu cuerpo necesita por noche (para la «falta de sueño» de la semana). */
export const SLEEP_TARGET_MIN = 7 * 60;
/** Para cumplir «Dormir» (día malo): a la cama hasta esta hora. */
export const BED_LIMIT = '00:00';
export const BED_CHIPS = ['22:30', '23:00', '23:30', '00:00', '00:30', '01:00', '01:30', '02:00'] as const;
export const WAKE_CHIPS = ['05:30', '06:00', '06:30', '07:00'] as const;
export const NAP_AT_CHIPS = ['13:00', '14:00', '15:00', '16:00'] as const;
export const NAP_MIN_CHIPS = [10, 20, 30, 45, 60] as const;

/** Modo enfermo: el día se reduce a estos mínimos; si haces todos, el día se gana. */
export const SICK_ITEMS = [
  { id: 'recuperar', name: 'Recuperarte', short: 'Recuperar', detail: 'Dormir más, 2 a 3 litros de líquido y comer aunque sea sopa.' },
  {
    id: 'mente',
    name: 'Agradecimiento y afirmaciones + mente',
    short: 'Mente',
    detail: 'Sí o sí tus agradecimientos y afirmaciones. Y una de estas: ajedrez, leer 15 min, un sudoku, un podcast o tu diario.',
  },
  { id: 'academico', name: 'Académico 25 min', short: 'Académico', detail: 'Algo ligero: el audio de la clase, los apuntes de un compañero o Anki.' },
  {
    id: 'pantalla',
    name: 'Pantalla limpia',
    short: 'Pantalla',
    detail: 'Márcalo en la noche si hoy no entraste a TikTok, Instagram, Facebook ni Free Fire. WhatsApp y YouTube para estudiar sí.',
  },
] as const;

/** Máximo de días seguidos en modo enfermo (para que no se vuelva excusa). */
export const SICK_MAX_DAYS = 3;

/** El quinto hábito del núcleo (se agregó con el ciclo en marcha). */
export const READING_CORE: Habit = { id: 'lectura30', name: READING_NAME, min: READING_MIN };

export const DEFAULT_EXTRAS: Habit[] = [
  { id: 'anki', name: 'Anki (10–20 min)' },
  { id: 'atrium', name: 'Un caso en Atrium' },
  { id: 'ajedrez', name: 'Una partida de ajedrez' },
  { id: 'sudoku', name: 'Un sudoku' },
  { id: 'lectura', name: READING_U_NAME },
  { id: 'diario', name: 'Diario del día' },
  {
    id: 'meditar',
    name: 'Meditar',
    levels: [
      { fromWeek: 1, name: 'Meditar 10 min' },
      { fromWeek: 2, name: 'Meditar 15 min' },
    ],
  },
  NIGHT_HABIT,
];

export const DEFAULT_VACATION: Habit[] = [
  { id: 'suenos', name: 'Bitácora de sueños' },
  { id: 'negocio', name: 'Bloque de negocio' },
];

/** Premios para empezar en las escalas de abajo (3.13). Genéricos: los tuyos se escriben en la app. */
export const STARTER_PRIZES: CatalogItem[] = [
  { id: 'antojo', name: 'Un antojo (helado, salteñas o un café)', price: 20, stars: 10, tier: 1, active: true },
  { id: 'cine', name: 'Una peli en el cine', price: 50, stars: 20, tier: 2, active: true },
  { id: 'comida', name: 'Salir a comer', price: 150, stars: 45, tier: 3, active: true },
];

export const DEFAULT_CATALOG: CatalogItem[] = [
  ...STARTER_PRIZES,
  { id: 'perfume', name: 'Perfume', price: 150, stars: 45, tier: 3, active: true },
  { id: 'carne', name: 'Carne en un buen lugar', price: 250, stars: 75, tier: 4, active: true },
  { id: 'experiencia', name: 'Karting o escalada', price: 300, stars: 90, tier: 4, active: true },
  { id: 'zapatillas', name: 'Zapatillas', price: 400, stars: 120, tier: 5, active: true },
  { id: 'ropa', name: 'Ropa deportiva', price: 250, stars: 75, tier: 4, active: false },
  { id: 'gym-extra', name: 'Algo para el gym', price: 200, stars: 60, tier: 3, active: false },
  { id: 'libro', name: 'Libro o curso', price: 150, stars: 45, tier: 3, active: false },
];

/**
 * Días especiales de ejemplo (3.13). Se cambian en Ajustes. Solo cuentan los hábitos de la lista; los demás ni suman
 * ni restan. Ids de los hábitos de siempre (si no existen en tu lista, simplemente no cuentan).
 */
export const DEFAULT_SPECIAL_TYPES: SpecialDayType[] = [
  { id: 'aventura', emoji: '🏔️', name: 'Aventura', habits: ['sueno', 'rutina', 'gym'], marks: ['gym'] },
  { id: 'familia', emoji: '👨‍👩‍👧', name: 'Paseo en familia', habits: ['sueno', 'rutina', 'diario', 'meditar'] },
  { id: 'descanso', emoji: '😌', name: 'Descanso', habits: ['sueno', 'rutina'], weekMax: 1 },
  { id: 'sin-u', emoji: '🏫', name: 'Sin U', habits: ['sueno', 'rutina', 'gym', 'estudio', 'lectura30', 'anki', 'ajedrez', 'sudoku', 'diario', 'meditar', 'noche'] },
];
export const SPECIAL_EMOJIS = ['🏔️', '🚶', '🏍️', '🪂', '👨‍👩‍👧', '😌', '🏫', '🎉', '⚽', '🏖️', '🎂', '🧳'] as const;
export const MAX_SPECIAL_TYPES = 10;

/** Temporada de exámenes sugerida: desde el inicio hasta el 20 de diciembre (si cae dentro del ciclo). */
export function defaultExam(start: ISODate): ExamPeriod {
  const year = Number(start.slice(0, 4));
  let to = `${year}-12-20`;
  if (to < start || to > addDays(start, CYCLE_LENGTH - 1)) to = addDays(start, 41);
  return { from: start, to };
}

/** Premio especial sugerido: se desbloquea al terminar la semana 3 con 2 semanas ganadas. */
export function defaultSpecial(start: ISODate): SpecialPrize {
  return { name: 'Premio especial', unlockDate: addDays(start, 21), requiredWeeks: 2 };
}

export const CHEST_LABEL: Record<'bs20' | 'bs50' | 'wildcard' | 'movie', string> = {
  bs20: '+20 Bs al fondo',
  bs50: '+50 Bs al fondo',
  wildcard: 'Un comodín',
  movie: 'Noche de peli en tu cuarto',
};

/** Desde la 3.13 los cofres dan ⭐ en vez de Bs (mismo cofre, así las versiones viejas lo siguen entendiendo). */
export const CHEST_STARS: Record<'bs20' | 'bs50' | 'wildcard' | 'movie', number> = { bs20: 5, bs50: 10, wildcard: 0, movie: 0 };
export const CHEST_LABEL_STARS: Record<'bs20' | 'bs50' | 'wildcard' | 'movie', string> = {
  bs20: '+5 ⭐',
  bs50: '+10 ⭐',
  wildcard: 'Un comodín',
  movie: 'Noche de peli en tu cuarto',
};

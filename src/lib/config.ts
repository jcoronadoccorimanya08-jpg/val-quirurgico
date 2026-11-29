import { addDays, type ISODate } from './dates';
import type { CatalogItem, ExamPeriod, Habit, HabitGuide, SpecialPrize } from './types';

export const APP_NAME = 'Val quirúrgico';
export const SHORT_NAME = 'Val Q';
export const LEMA = 'La presión es un privilegio';
export const CYCLE_LENGTH = 90;
export const DEFAULT_WEEKLY_GOAL = 6;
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

/** Rutina de la noche guiada (3.11). */
export const NIGHT_GUIDE: HabitGuide = {
  at: '23:00',
  steps: [
    { name: 'Pendientes de mañana (en Mi Diario)', min: 3 },
    { name: 'Mochila lista', min: 5 },
    { name: 'Celular a cargar lejos de la cama', min: 1 },
    { name: 'Repasar lo difícil', min: 10 },
  ],
};

/** Los pasos en texto (para verlos en la lista sin abrir la rutina). */
export const guideSteps = (g: HabitGuide): string[] => g.steps.map((x) => `${x.name}, ${x.min} min${x.alt ? ` (o ${x.alt.charAt(0).toLowerCase()}${x.alt.slice(1)})` : ''}`);

export const SLEEP_NAME = 'Dormir: a la cama a las 23:00';
export const SLEEP_MIN = 'Día malo: a la cama antes de las 00:00 (igual te levantas a las 6). La siesta se anota aparte.';
export const READING_NAME = 'Lectura 30 min (libro tuyo, no de la U)';
export const READING_MIN = 'Día malo: 15 minutos. En modo examen vale leer de la U.';
export const READING_U_NAME = 'Lectura de la U 15 min';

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

/** Rutina de la noche: secundario (3.11). */
export const NIGHT_HABIT: Habit = { id: 'noche', name: 'Rutina de la noche', steps: guideSteps(NIGHT_GUIDE), guide: NIGHT_GUIDE };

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

export const DEFAULT_CATALOG: CatalogItem[] = [
  { id: 'perfume', name: 'Perfume', price: 150, active: true },
  { id: 'carne', name: 'Carne en un buen lugar', price: 250, active: true },
  { id: 'experiencia', name: 'Karting o escalada', price: 300, active: true },
  { id: 'zapatillas', name: 'Zapatillas', price: 400, active: true },
  { id: 'ropa', name: 'Ropa deportiva', price: 250, active: false },
  { id: 'gym-extra', name: 'Algo para el gym', price: 200, active: false },
  { id: 'libro', name: 'Libro o curso', price: 150, active: false },
];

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

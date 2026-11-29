import { describe, expect, it } from 'vitest';
import { keepNewFields } from '../src/lib/compat';
import { DEFAULT_CORE, DEFAULT_EXTRAS, DEFAULT_SPECIAL_TYPES } from '../src/lib/config';
import { rangeDates } from '../src/lib/dates';
import { countedHabits, dayPct, goalOn, isWon, specialOn, specialTypesOf, type Days } from '../src/lib/engine';
import { stars313 } from '../src/lib/migrations';
import { diaryMarks } from '../src/lib/otherApps';
import { sanitizeState } from '../src/lib/sanitize';
import {
  bestWonStreak,
  budget,
  itemStars,
  itemStatus,
  itemTier,
  mergeAppStars,
  nextStarGoal,
  parseDayNumbers,
  starsFromBs,
  starTotals,
  tierForStars,
  tierLevel,
} from '../src/lib/stars';
import { initialState } from '../src/lib/store';
import type { AppState } from '../src/lib/types';

const START = '2026-11-08';
const CORE = DEFAULT_CORE.map((h) => h.id);
const ONE_EXTRA = [DEFAULT_EXTRAS[0]!.id];

function winDays(days: Days, from: string, to: string): Days {
  for (const d of rangeDates(from, to)) days[d] = { core: Object.fromEntries(CORE.map((id) => [id, true])), extra: Object.fromEntries(ONE_EXTRA.map((id) => [id, true])) };
  return days;
}

function withStars(since: string, opening = 0): AppState {
  const st = initialState(START, null);
  st.stars = { since, at: `${since}T12:00:00.000Z`, opening, apps: {} };
  return st;
}

describe('⭐ de tus 4 apps', () => {
  it('1 ⭐ por día ganado (con comodín no), +3 por semana ganada, cofres, otras apps y canjes', () => {
    const st = withStars('2026-11-15', 30);
    winDays(st.days, '2026-11-08', '2026-11-21'); // semanas 1 y 2 ganadas
    st.days['2026-11-22'] = { core: {}, extra: {}, wildcard: true };
    st.chests['1'] = { outcome: 'bs50', openedAt: '2026-11-14T10:00:00.000Z' }; // antes: ya estaba en tu fondo
    st.chests['2'] = { outcome: 'bs20', openedAt: '2026-11-21T22:00:00.000Z' }; // después: +5 ⭐
    st.stars!.apps = { '2026-11-16': { b: 1, f: 1, d: 1 }, '2026-11-17': { b: 4 }, '2026-11-10': { b: 1 } };
    st.redemptions.push({ id: 'r1', itemId: 'antojo', name: 'Un antojo', price: 20, stars: 10, at: '2026-11-20T10:00:00.000Z' });
    st.redemptions.push({ id: 'r0', itemId: 'perfume', name: 'Perfume', price: 150, at: '2026-11-12T10:00:00.000Z' });
    const t = starTotals(st, '2026-11-22');
    // Días ganados desde el 15 hasta el 21 (el 22 fue con comodín).
    expect(t.days).toBe(7);
    // La semana 1 terminó antes (ya estaba en el fondo); la 2 sí suma.
    expect(t.weeks).toBe(3);
    expect(t.chests).toBe(5);
    // El 10 es de antes de las ⭐.
    expect(t.apps).toEqual({ b: 5, f: 1, d: 1 });
    expect(t.spent).toBe(10);
    expect(t.balance).toBe(30 + 7 + 3 + 5 + 7 - 10);
  });

  it('tu fondo en Bs se convierte una sola vez (Bs 100 = 30 ⭐) y cada premio queda con sus ⭐ y su escala', () => {
    const st = initialState(START, null);
    delete st.stars; // un estado de antes de la 3.13
    winDays(st.days, '2026-11-08', '2026-11-14');
    st.settings.catalog = st.settings.catalog.filter((c) => !['antojo', 'cine', 'comida'].includes(c.id)).map(({ stars: _s, tier: _t, ...c }) => c);
    st.chests['1'] = { outcome: 'bs50', openedAt: '2026-11-14T22:00:00.000Z' };
    st.redemptions.push({ id: 'r0', itemId: 'perfume', name: 'Perfume', price: 150, at: '2026-11-14T23:00:00.000Z' });
    // Desde el inicio de esta semana (la 2): la semana 1 (Bs 100) + su cofre (Bs 50) − el canje (Bs 150) = 0… más nada.
    expect(stars313(st, '2026-11-20').stars).toEqual({ since: '2026-11-15', at: '2026-11-15T04:00:00.000Z', opening: 0, apps: {} });
    st.redemptions = [];
    const out = stars313(st, '2026-11-20');
    expect(out.stars).toEqual({ since: '2026-11-15', at: '2026-11-15T04:00:00.000Z', opening: 45, apps: {} });
    // El otro dispositivo, abierto otro día de la misma semana, calcula lo mismo.
    expect(stars313(st, '2026-11-21').stars).toEqual(out.stars);
    const zap = out.settings.catalog.find((c) => c.id === 'zapatillas')!;
    expect(zap).toMatchObject({ stars: 120, tier: 5 });
    expect(out.settings.catalog.find((c) => c.id === 'perfume')).toMatchObject({ stars: 45, tier: 3 });
    // Se suman 3 premios para las escalas de abajo.
    expect(out.settings.catalog.filter((c) => ['antojo', 'cine', 'comida'].includes(c.id))).toHaveLength(3);
    expect(stars313(out, '2026-11-21')).toBe(out);
    expect(starsFromBs(400)).toBe(120);
    expect(tierForStars(45)).toBe(3);
  });

  it('las ⭐ de las otras apps se juntan quedándose con lo más alto: una ⭐ ganada no se pierde', () => {
    const prev = { '2026-11-20': { b: 1 } };
    const out = mergeAppStars(prev, { b: { '2026-11-20': 4, '2026-11-01': 1, '2026-12-30': 1 }, f: { '2026-11-21': 1 }, d: { 'malo': 1 } as Record<string, number> }, '2026-11-15', '2026-11-22');
    expect(out).toEqual({ '2026-11-20': { b: 4 }, '2026-11-21': { f: 1 } });
    expect(mergeAppStars(out!, { b: { '2026-11-20': 1 } }, '2026-11-15', '2026-11-22')).toBeNull();
    expect(parseDayNumbers('{"v":1,"days":{"2026-11-20":1,"2026-11-21":-2,"x":3,"2026-11-22":99}}')).toEqual({ '2026-11-20': 1, '2026-11-22': 10 });
    expect(parseDayNumbers('nada')).toEqual({});
  });
});

describe('escalas, presupuesto y tienda', () => {
  it('tu mejor racha abre las escalas y nunca baja dentro del ciclo', () => {
    const st = initialState(START, null);
    winDays(st.days, '2026-11-08', '2026-11-21'); // 14 días seguidos
    expect(bestWonStreak(st.settings, st.days, '2026-11-25')).toBe(14);
    expect(tierLevel(2)).toBe(0);
    expect(tierLevel(3)).toBe(1);
    expect(tierLevel(7)).toBe(2);
    expect(tierLevel(14)).toBe(3);
    expect(tierLevel(28)).toBe(5);
  });

  it('un premio de una escala más alta está cerrado; si no te alcanza, te dice cuántas ⭐ faltan', () => {
    const st = initialState(START, null);
    const zap = st.settings.catalog.find((c) => c.id === 'zapatillas')!;
    const cine = st.settings.catalog.find((c) => c.id === 'cine')!;
    expect(itemStatus(zap, 500, 3).kind).toBe('locked');
    expect(itemStatus(cine, 5, 2)).toEqual({ kind: 'short', missing: 15 });
    expect(itemStatus(cine, 20, 2)).toEqual({ kind: 'ready' });
    expect(itemStars({ id: 'x', name: 'x', price: 100, active: true })).toBe(30);
    expect(itemTier({ id: 'x', name: 'x', price: 100, active: true })).toBe(2);
    // Tu meta en Hoy: el primero abierto que todavía no te alcanza.
    expect(nextStarGoal(st.settings, 15, 2, new Set())?.id).toBe('cine');
    expect(nextStarGoal(st.settings, 15, 0, new Set())?.id).toBe('cine');
  });

  it('presupuesto: Bs por cada semana que ya empezó, menos lo que canjeaste', () => {
    const st = initialState(START, null);
    st.redemptions.push({ id: 'r1', itemId: 'comida', name: 'Salir a comer', price: 150, stars: 45, at: '2026-11-20T20:00:00.000Z' });
    expect(budget(st.settings, st, '2026-11-22')).toEqual({ perWeek: 100, weeks: 3, accrued: 300, spent: 150, left: 150 });
    expect(budget(st.settings, st, '2026-11-01').weeks).toBe(0);
  });
});

describe('días especiales', () => {
  it('solo cuentan sus hábitos y su meta; ganan sobre el viaje y los exámenes', () => {
    const st = initialState(START, { from: START, to: '2026-12-20' });
    const s = { ...st.settings, specialDays: { '2026-11-20': { t: 'descanso' } } };
    expect(specialOn(s, '2026-11-20')?.name).toBe('Descanso');
    expect(specialOn(s, '2026-11-21')).toBeNull();
    const c = countedHabits(s, '2026-11-20');
    expect(c.core.map((h) => h.id)).toEqual(['sueno', 'rutina']);
    expect(c.extras).toEqual([]);
    const days: Days = { '2026-11-20': { core: { sueno: true }, extra: {} } };
    expect(dayPct(s, days, '2026-11-20')).toBe(50);
    expect(isWon(s, days, '2026-11-20')).toBe(false);
    days['2026-11-20']!.core.rutina = true;
    expect(isWon(s, days, '2026-11-20')).toBe(true);
    expect(goalOn({ ...s, specialTypes: [{ ...DEFAULT_SPECIAL_TYPES[2]!, dayGoal: 100 }] }, '2026-11-20')).toBe(100);
  });

  it('un tipo que quitaste (oculto) sigue valiendo para los días que ya lo usaste', () => {
    const st = initialState(START, null);
    const s = { ...st.settings, specialTypes: specialTypesOf(st.settings).map((t) => (t.id === 'aventura' ? { ...t, hidden: true as const } : t)), specialDays: { '2026-11-20': { t: 'aventura', m: ['gym'] } } };
    expect(specialOn(s, '2026-11-20')?.id).toBe('aventura');
    expect(countedHabits(s, '2026-11-20').core.map((h) => h.id)).toEqual(['sueno', 'gym', 'rutina'].filter((id) => s.core.some((h) => h.id === id)).sort((a, b) => s.core.findIndex((h) => h.id === a) - s.core.findIndex((h) => h.id === b)));
  });
});

describe('Mi Diario → «Diario del día»', () => {
  it('marca solo los días que escribiste en la última semana, sin repetir lo que quitaste', () => {
    const st = initialState(START, null);
    st.settings.focusApplied = ['2026-11-20:diario'];
    st.days['2026-11-21'] = { core: {}, extra: { diario: true } };
    const marks = diaryMarks(st, { '2026-11-10': 1, '2026-11-20': 1, '2026-11-21': 1, '2026-11-22': 1 }, '2026-11-22');
    expect(marks).toEqual([{ date: '2026-11-22', kind: 'extra', habit: 'diario', label: 'Diario del día', key: '2026-11-22:diario' }]);
  });
});

describe('versiones viejas y datos guardados', () => {
  it('lo nuevo de la 3.13 que llegó borrado se recupera de lo que había aquí', () => {
    const local = withStars('2026-11-20', 30);
    local.settings.specialDays = { '2026-11-21': { t: 'familia' } };
    local.settings.specialTypes = DEFAULT_SPECIAL_TYPES.slice(0, 2);
    local.redemptions.push({ id: 'r1', itemId: 'cine', name: 'Cine', price: 50, stars: 20, at: '2026-11-21T10:00:00.000Z' });
    const remote = structuredClone(local);
    delete remote.stars;
    delete remote.settings.specialDays;
    delete remote.settings.specialTypes;
    remote.settings.catalog = remote.settings.catalog.map(({ stars: _s, tier: _t, ...c }) => c);
    remote.redemptions = remote.redemptions.map(({ stars: _s, ...r }) => r);
    const out = keepNewFields(remote, local);
    expect(out.stars).toEqual(local.stars);
    expect(out.settings.specialDays).toEqual(local.settings.specialDays);
    expect(out.settings.specialTypes).toHaveLength(2);
    expect(out.settings.catalog.find((c) => c.id === 'zapatillas')).toMatchObject({ stars: 120, tier: 5 });
    expect(out.redemptions[0]!.stars).toBe(20);
    expect(keepNewFields(out, local)).toBe(out);
  });

  it('se validan al abrir: sin tipos guardados se usan los de ejemplo', () => {
    const st = withStars('2026-11-20', 12);
    st.stars!.apps = { '2026-11-21': { b: 2, f: 99 as number }, malo: { b: 1 } };
    st.settings.specialDays = { '2026-11-21': { t: 'aventura', m: ['gym'] }, x: { t: 'y' } };
    const raw = JSON.parse(JSON.stringify(st)) as Record<string, unknown>;
    const out = sanitizeState(raw)!;
    expect(out.stars).toEqual({ since: '2026-11-20', at: '2026-11-20T12:00:00.000Z', opening: 12, apps: { '2026-11-21': { b: 2, f: 10 } } });
    expect(out.settings.specialDays).toEqual({ '2026-11-21': { t: 'aventura', m: ['gym'] } });
    expect(out.settings.specialTypes).toBeUndefined();
    expect(specialTypesOf(out.settings).map((t) => t.id)).toEqual(['aventura', 'familia', 'descanso', 'sin-u']);
    expect(sanitizeState({ ...raw, settings: { ...(raw.settings as object), specialTypes: [] } })!.settings.specialTypes).toEqual([]);
  });
});

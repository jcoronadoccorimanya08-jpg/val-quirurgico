import { describe, expect, it } from 'vitest';
import { keepNewFields } from '../src/lib/compat';
import { sanitizeState } from '../src/lib/sanitize';
import { initialState } from '../src/lib/store';
import type { AppState } from '../src/lib/types';

function withNew(): AppState {
  const st = initialState('2026-11-20', null);
  st.settings.focusApplied = ['2026-11-25', '2026-11-26:gym', '2026-11-26:nap:14:05'];
  st.days['2026-11-26'] = {
    core: { rutina: true },
    extra: {},
    routines: { rutina: { start: 1, done: [2, 3, 4], alt: [0], end: 4 } },
    sleep: { bed: '23:40', wake: '06:05', naps: [{ at: '14:05', min: 20, src: 'focus' }], src: 'mano' },
  };
  return st;
}

describe('3.11: guardar y sincronizar sin perder lo nuevo', () => {
  it('valida rutinas, sueño, pasos guiados y lo que marcó Focus Flow', () => {
    const st = withNew();
    const back = sanitizeState(JSON.parse(JSON.stringify(st)))!;
    expect(back.days['2026-11-26']).toEqual(st.days['2026-11-26']);
    expect(back.settings.core.find((h) => h.id === 'rutina')!.guide).toEqual(st.settings.core.find((h) => h.id === 'rutina')!.guide);
    expect(back.settings.focusApplied).toEqual(st.settings.focusApplied);
    const bad = sanitizeState(
      JSON.parse(
        JSON.stringify({
          ...st,
          settings: { ...st.settings, focusApplied: ['mal', '2026-11-26:GYM!', '2026-13-01'] },
          days: { '2026-11-27': { core: {}, extra: {}, sleep: { bed: '25:00', wake: '06:00', naps: [{ at: 'x', min: 5 }] }, routines: { rutina: { start: 'ayer' } } } },
        }),
      ),
    )!;
    expect(bad.settings.focusApplied).toBeUndefined();
    expect(bad.days['2026-11-27']).toEqual({ core: {}, extra: {}, sleep: { wake: '06:00' }, routines: {} });
  });

  it('si llega desde la 3.10 (que no conoce lo nuevo), lo recupera de lo que había aquí', () => {
    const local = withNew();
    // La 3.10 borra lo que no conoce: rutinas, sueño, pasos guiados y las marcas nuevas de Focus Flow.
    const old = JSON.parse(JSON.stringify(local)) as AppState;
    delete old.days['2026-11-26']!.routines;
    delete old.days['2026-11-26']!.sleep;
    old.settings.core = old.settings.core.map(({ guide: _g, ...h }) => h);
    old.settings.focusApplied = ['2026-11-25'];
    old.days['2026-11-27'] = { core: { gym: true }, extra: {} };
    const fixed = keepNewFields(old, local);
    expect(fixed.days['2026-11-26']).toEqual(local.days['2026-11-26']);
    expect(fixed.days['2026-11-27']).toEqual({ core: { gym: true }, extra: {} });
    expect(fixed.settings.core.find((h) => h.id === 'rutina')!.guide).toBeDefined();
    expect(fixed.settings.focusApplied).toEqual(['2026-11-25', '2026-11-26:gym', '2026-11-26:nap:14:05']);
    // Si ya viene completo, no se toca.
    expect(keepNewFields(local, local)).toBe(local);
  });
});

import { describe, expect, it } from 'vitest';
import { AVISOS_DEFAULT, avisosMessage, napKey, nightKey, parseAutoSleep, proposals } from '../src/lib/autoSleep';
import { keepNewFields } from '../src/lib/compat';
import { sanitizeState } from '../src/lib/sanitize';
import { initialState } from '../src/lib/store';

const MSG = JSON.stringify({
  v: 1,
  app: 'rachas',
  kind: 'sueno',
  acceso: true,
  noches: [{ d: '2026-11-29', bed: '00:40', wake: '06:02', wakes: 1 }, { d: 'mal', bed: '1', wake: '2' }],
  siestas: [{ d: '2026-11-28', at: '14:10', min: 25 }, { d: '2026-11-28', at: '15:00', min: 900 }],
});

describe('sueño automático (Rachas)', () => {
  it('lee solo horas válidas', () => {
    const s = parseAutoSleep(MSG)!;
    expect(s.noches).toEqual([{ d: '2026-11-29', bed: '00:40', wake: '06:02', wakes: 1 }]);
    expect(s.siestas).toEqual([{ d: '2026-11-28', at: '14:10', min: 25 }]);
    expect(parseAutoSleep('{"v":1,"app":"valq","kind":"sueno","acceso":true}')).toBeNull();
    expect(parseAutoSleep('basura')).toBeNull();
  });

  it('propone la noche y las siestas, sin pisar lo que anotaste a mano ni repetir lo que rechazaste', () => {
    const s = parseAutoSleep(MSG)!;
    expect(proposals(s, '2026-11-29', undefined).night).toMatchObject({ bed: '00:40' });
    expect(proposals(s, '2026-11-29', { bed: '23:30', wake: '06:00', src: 'mano' }).night).toBeNull();
    expect(proposals(s, '2026-11-29', { bed: '00:40', wake: '06:02', src: 'auto' }).night).toBeNull();
    expect(proposals(s, '2026-11-29', undefined, [nightKey(s.noches[0]!)]).night).toBeNull();
    // 3.15: las siestas van solo a mano («Voy a descansar»): Rachas ya no las propone.
    expect(proposals(s, '2026-11-28', undefined).naps).toHaveLength(0);
    expect(proposals(s, '2026-11-28', { naps: [{ at: '14:00', min: 20 }] }).naps).toHaveLength(0);
    expect(proposals(s, '2026-11-28', undefined, [napKey(s.siestas[0]!)]).naps).toHaveLength(0);
    expect(proposals({ ...s, acceso: false }, '2026-11-29', undefined)).toEqual({ night: null, naps: [] });
  });

  it('a Rachas solo van las horas de los avisos', () => {
    expect(JSON.parse(avisosMessage(undefined))).toEqual({ v: 1, app: 'valq', kind: 'avisos', ...AVISOS_DEFAULT });
    expect(JSON.parse(avisosMessage({ manana: '06:15', noche: null, cama: '23:45' }))).toMatchObject({ manana: '06:15', noche: null });
  });

  it('las horas de los avisos se guardan y una versión vieja no las borra', () => {
    const st = initialState('2026-11-20', null);
    st.settings.avisos = { manana: '06:15', noche: null, cama: '23:30' };
    st.settings.sleepSeen = ['nap:2026-11-28:14:10'];
    const back = sanitizeState(JSON.parse(JSON.stringify(st)))!;
    expect(back.settings.avisos).toEqual(st.settings.avisos);
    expect(back.settings.sleepSeen).toEqual(st.settings.sleepSeen);
    const old = JSON.parse(JSON.stringify(st));
    delete old.settings.avisos;
    delete old.settings.sleepSeen;
    const fixed = keepNewFields(old, st);
    expect(fixed.settings.avisos).toEqual(st.settings.avisos);
    expect(fixed.settings.sleepSeen).toEqual(st.settings.sleepSeen);
  });
});

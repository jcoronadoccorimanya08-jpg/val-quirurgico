import { describe, expect, it } from 'vitest';
import { AUDIO_MAX_BYTES, defaultStep, parseMeta, saveAudio } from '../src/lib/audio';
import { DEFAULT_CORE } from '../src/lib/config';

describe('audio de la rutina de la mañana (3.14)', () => {
  it('suena por defecto en «Agradecimiento y afirmaciones»; sin ese paso, en el primero', () => {
    const steps = DEFAULT_CORE.find((h) => h.id === 'rutina')!.guide!.steps;
    expect(steps[defaultStep(steps)]!.name).toBe('Agradecimiento y afirmaciones');
    expect(defaultStep([{ name: 'Leer' }])).toBe(0);
  });

  it('lo guardado se valida al leer', () => {
    expect(parseMeta({ habit: 'rutina', step: 2, name: 'mi-audio.mp3', type: 'audio/mpeg', size: 9, at: 'x' })).toEqual({
      habit: 'rutina',
      step: 2,
      name: 'mi-audio.mp3',
      type: 'audio/mpeg',
      size: 9,
      at: 'x',
    });
    expect(parseMeta({ habit: 'rutina', step: -1 })).toBeNull();
    expect(parseMeta({ habit: 'rutina', step: 1.5 })).toBeNull();
    expect(parseMeta({ step: 1 })).toBeNull();
    expect(parseMeta(null)).toBeNull();
  });

  it('un audio de 5 minutos entra; sin IndexedDB avisa en vez de fallar', async () => {
    expect(AUDIO_MAX_BYTES).toBeGreaterThan(9 * 1024 * 1024);
    const r = await saveAudio(new Blob([new Uint8Array(4)], { type: 'audio/mpeg' }), { habit: 'rutina', step: 2 }, async () => null);
    expect(r).toBe('Este navegador no deja guardar el audio.');
  });
});

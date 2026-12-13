import { expect, test, type Page } from '@playwright/test';

// Sábado 7 de noviembre de 2026, 21:00 en La Paz. "Mañana" = domingo 8.
const SATURDAY_NIGHT = new Date('2026-11-07T21:00:00-04:00');
const PATTERN = [1, 2, 3, 6, 9];

async function draw(page: Page, dots: number[]) {
  const centers = [];
  for (const d of dots) {
    const box = await page.locator(`[data-dot="${d}"]`).first().boundingBox();
    if (!box) throw new Error(`sin punto ${d}`);
    centers.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  await page.mouse.move(centers[0]!.x, centers[0]!.y);
  await page.mouse.down();
  for (const c of centers.slice(1)) await page.mouse.move(c.x, c.y, { steps: 6 });
  await page.mouse.up();
}

async function onboard(page: Page, { exam }: { exam: boolean }) {
  await page.clock.install({ time: SATURDAY_NIGHT });
  await page.goto('./');
  await page.getByRole('button', { name: 'Empezar', exact: true }).click();
  await expect(page.getByRole('heading', { name: '¿Cuándo empiezas?' })).toBeVisible();
  await page.getByRole('button', { name: /^Hoy/ }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByRole('heading', { name: '¿Estás en exámenes?' })).toBeVisible();
  await page.getByRole('button', { name: exam ? /^Sí, hasta el/ : /^No/ }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByRole('heading', { name: 'Crea tu patrón' })).toBeVisible();
  await draw(page, PATTERN);
  await expect(page.getByRole('heading', { name: 'Repite tu patrón' })).toBeVisible();
  await draw(page, PATTERN);
  await expect(page.getByRole('heading', { name: 'Día 1 de 90' })).toBeVisible();
}

// 3.15: los 13 de cada día valen igual (meta 60 %). El fin de semana (sábado o domingo) se suman 4 y el domingo, la revisión.
const CORE = [
  'Dormir: a la cama a las 23:00',
  'Rutina de la mañana',
  'Agradecimiento y afirmaciones',
  'Lectura 15 min',
  'Bloque profundo sin celular',
  'Gym',
  'Anki',
  'Meditar 15 min',
  'Diario del día',
  'Rutina de la noche',
  'Un caso en Atrium',
  'Una partida de ajedrez',
  'Un sudoku',
];
const WEEKEND = ['Lavar ropa', 'Limpiar y ordenar mi cuarto', 'Aprender programación y Claude Code', 'Compras de la semana'];

async function tap(page: Page, name: string) {
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

/** Un WAV de 1 s en silencio (8 kHz, 8 bits): basta para probar que se guarda, se cifra y suena. */
function wav(): Buffer {
  const rate = 8000;
  const b = Buffer.alloc(44 + rate);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + rate, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write('data', 36);
  b.writeUInt32LE(rate, 40);
  b.fill(128, 44);
  return b;
}

test('crea el patrón, gana el día con 60% y lo protege al recargar', async ({ page }) => {
  await onboard(page, { exam: false });
  await expect(page.getByText('Tender la cama y ducha, 10 min (o solo cara y aseo)')).toBeVisible(); // pasos de la rutina
  // Es sábado: aparece lo del fin de semana (con las compras, en Casa Bolivia); la revisión es del domingo.
  for (const name of WEEKEND) await expect(page.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Revisión de la semana/ })).toHaveCount(0);

  for (const name of CORE.slice(0, 10)) await tap(page, name);
  // 10 de los 17 de hoy, todos valen igual = 59 %.
  await expect(page.getByLabel('Porcentaje del día')).toContainText('59');
  await tap(page, 'Lavar ropa');
  // 11 de 17 = 64,7 %: pasa la meta de 60 %.
  await expect(page.getByRole('status').filter({ hasText: '¡Día ganado! 65%' })).toBeVisible();

  // Al recargar pide el patrón; uno incorrecto no abre
  await page.reload();
  await expect(page.getByText('Dibuja tu patrón')).toBeVisible();
  await draw(page, [1, 4, 7, 8]);
  await expect(page.getByRole('alert')).toHaveText('Patrón incorrecto.');
  await draw(page, PATTERN);
  await expect(page.getByRole('heading', { name: 'Día 1 de 90' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Gym/ })).toHaveAttribute('aria-pressed', 'true');

  // Todo queda cifrado: los nombres no aparecen en el almacenamiento
  const raw = await page.evaluate(() => localStorage.getItem('val-quirurgico.vault') ?? '');
  expect(raw.length).toBeGreaterThan(100);
  expect(raw).not.toContain('Bloque profundo');
  expect(raw).not.toContain('Rutina de la mañana');
});

test('ánimo del día con un toque e insignias en Premios', async ({ page }) => {
  await onboard(page, { exam: false });
  const mood = page.getByRole('group', { name: 'Tu ánimo' });
  await mood.getByRole('button', { name: 'Muy bien', exact: true }).click();
  await expect(mood.getByRole('button', { name: 'Muy bien', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('nav.nav').getByRole('button', { name: 'Avance' }).click();
  await expect(page.getByRole('region', { name: 'Tu ánimo' })).toContainText('Muy bien');
  await page.locator('nav.nav').getByRole('button', { name: 'Premios' }).click();
  await expect(page.getByRole('region', { name: 'Insignias' })).toContainText('0 de 6');
});

test('modo examen: solo cuenta el núcleo y ganas con el 60 % de él', async ({ page }) => {
  await onboard(page, { exam: true });
  await expect(page.getByText(/Modo examen hasta el/)).toContainText('Ganas con 11 de 17.');
  for (const name of CORE.slice(0, 10)) await tap(page, name);
  await expect(page.getByLabel('Porcentaje del día')).toContainText('59');
  await tap(page, 'Lavar ropa');
  await expect(page.getByRole('status').filter({ hasText: '¡Día ganado! 65%' })).toBeVisible();
});

test('3.15: meditar y lectura son de 15 minutos desde el primer día', async ({ page }) => {
  await onboard(page, { exam: false });
  await expect(page.getByRole('button', { name: /^Meditar 15 min/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Lectura 15 min/ })).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-11-15T21:00:00-04:00'));
  await page.reload();
  await draw(page, PATTERN);
  await expect(page.getByRole('button', { name: /^Meditar 15 min/ })).toBeVisible();
});

test('premios: agregas, editas y quitas los tuyos, y el premio especial es editable', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.locator('nav.nav').getByRole('button', { name: 'Premios' }).click();
  await expect(page.locator('.fund-amount')).toContainText('0');
  // 3.15: los de ejemplo ya no están; agregas los tuyos.
  await expect(page.getByLabel('Perfume', { exact: true })).toHaveCount(0);
  await page.getByLabel('Nuevo premio').fill('Mi premio');
  await page.getByLabel('Precio en Bs').fill('500');
  await page.getByRole('button', { name: 'Agregar premio' }).click();
  await expect(page.getByLabel('Mi premio', { exact: true })).toContainText('Bs 500');
  await page.getByRole('button', { name: 'Editar Mi premio' }).click();
  await page.getByLabel('Nombre del premio').fill('Otro premio');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByLabel('Otro premio', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Editar Otro premio' }).click();
  await page.getByRole('button', { name: 'Quitar de la lista' }).click();
  await expect(page.getByLabel('Otro premio', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Editar premio especial' }).click();
  await page.getByPlaceholder('Ej.: Vuelo a…').fill('Mi viaje');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('region', { name: 'Premio especial' })).toContainText('Mi viaje');
  await page.locator('nav.nav').getByRole('button', { name: 'Hoy' }).click();
  await expect(page.getByRole('button', { name: 'Tu meta' })).toContainText('Mi viaje');
});

test('semana victoriosa: el promedio con Bitácora suma para el gran premio compartido', async ({ page }) => {
  test.slow();
  await page.addInitScript(() => {
    localStorage.setItem('bitacora.semanas', JSON.stringify({ v: 1, start: '2026-11-07', weeks: { '2026-11-07': 60 }, at: '' }));
  });
  await onboard(page, { exam: true });
  await page.locator('nav.nav').getByRole('button', { name: 'Premios' }).click();
  await page.getByRole('button', { name: 'Agregar el gran premio compartido con Bitácora' }).click();
  await page.getByPlaceholder('Tu gran premio').fill('Premio compartido');
  await page.getByRole('button', { name: 'Guardar' }).click();
  const card = page.getByRole('region', { name: 'Gran premio compartido' });
  await expect(card).toContainText('0/9 semanas');

  // Una semana con el núcleo completo (modo examen: 100 %); Bitácora tuvo 60 % → promedio 80 %.
  await page.clock.setFixedTime(new Date('2026-11-13T21:00:00-04:00'));
  await page.reload();
  await draw(page, PATTERN);
  await expect(page.getByRole('heading', { name: 'Día 7 de 90' })).toBeVisible();
  // Del viernes 13 al sábado 7: el domingo 8 suma lo del fin de semana y la revisión; el sábado 7 ya lo tiene (vale uno de los dos).
  for (let i = 0; i < 7; i++) {
    for (const name of [...CORE, ...(i === 5 ? [...WEEKEND, 'Revisión de la semana'] : [])]) await tap(page, name);
    if (i < 6) await page.getByRole('button', { name: 'Día anterior' }).click();
  }
  await page.locator('nav.nav').getByRole('button', { name: 'Premios' }).click();
  await expect(card).toContainText('1/9 semanas');
  await page.locator('nav.nav').getByRole('button', { name: 'Avance' }).click();
  await expect(page.getByLabel('Semanas victoriosas').locator('.col.victory')).toHaveCount(1);
  const share = await page.evaluate(() => localStorage.getItem('val-quirurgico.semanas') ?? '');
  expect(share).toContain('"2026-11-07":100');
  expect(share).not.toContain('Gym');
});

test('respaldo: se copia como texto y se restaura con su patrón', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await onboard(page, { exam: false });
  await page.getByRole('button', { name: /^Gym/ }).click();
  await page.locator('nav.nav').getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Copiar respaldo' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Respaldo copiado' })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('"app":"val-quirurgico"');
  expect(text).not.toContain('Bloque profundo');

  await page.getByRole('button', { name: 'Restaurar pegando el texto' }).click();
  await page.getByLabel('Texto del respaldo').fill(text);
  await page.getByRole('button', { name: 'Usar este respaldo' }).click();
  await expect(page.getByRole('heading', { name: 'Patrón del respaldo' })).toBeVisible();
  await draw(page, PATTERN);
  await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Respaldo restaurado' })).toBeVisible();
});

test('huella: se activa y abre la app', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  try {
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        ctap2Version: 'ctap2_1',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        hasPrf: true,
        automaticPresenceSimulation: true,
      },
    });
  } catch {
    test.skip(true, 'Este Chromium no simula huella con PRF');
  }
  await onboard(page, { exam: false });
  await page.locator('nav.nav').getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Activar' }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Huella activada.' })).toBeVisible();
  // Al bloquear, la app pide la huella sola y vuelve a abrir.
  await page.getByRole('button', { name: 'Bloquear', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Día 1 de 90' })).toBeVisible();
  // Y al volver a abrir la app también entra con la huella.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Día 1 de 90' })).toBeVisible();
});

test('avance muestra la montaña', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.getByRole('button', { name: /^Gym/ }).click();
  await page.locator('nav.nav').getByRole('button', { name: 'Avance' }).click();
  await expect(page.getByRole('img', { name: /Tu porcentaje diario/ })).toBeVisible();
});

test('«Cómo funciona»: aviso la primera vez y guía en Ajustes', async ({ page }) => {
  await onboard(page, { exam: false });
  const banner = page.getByRole('region', { name: 'Cómo funciona' });
  await expect(banner).toContainText('¿Cómo funciona Val Q?');
  await banner.getByRole('button', { name: 'Ver' }).click();
  const help = page.getByRole('dialog', { name: 'Cómo funciona' });
  await expect(help).toContainText('Insignias');
  await expect(help).toContainText(/semana victoriosa/i);
  await help.getByRole('button', { name: 'Entendido' }).click();
  await expect(banner).toHaveCount(0);
  await page.locator('nav.nav').getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Ver', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Cómo funciona' })).toBeVisible();
});

test('apariencia: negro puro, color y letra grande, también en el bloqueo', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.locator('nav.nav').getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('group', { name: 'Tema' }).getByRole('button', { name: 'Negro' }).click();
  await page.getByRole('group', { name: 'Color' }).getByRole('button', { name: 'Violeta' }).click();
  await page.getByRole('group', { name: 'Tamaño de letra' }).getByRole('button', { name: 'Grande' }).click();
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'black');
  await expect(html).toHaveAttribute('data-accent', 'violeta');
  await expect(html).toHaveAttribute('data-size', 'grande');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(0, 0, 0)');
  await page.reload();
  await expect(page.getByText('Dibuja tu patrón')).toBeVisible();
  await expect(html).toHaveAttribute('data-theme', 'black');
  await expect(html).toHaveAttribute('data-accent', 'violeta');
  await draw(page, PATTERN);
  await expect(page.getByRole('heading', { name: 'Día 1 de 90' })).toBeVisible();
  await expect(html).toHaveAttribute('data-size', 'grande');
});

test('modo viaje: solo cuenta lo que elegiste', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.locator('nav.nav').getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('switch', { name: 'Modo viaje' }).click();
  const trip = page.getByRole('group', { name: 'Hábitos que cuentan en el viaje' });
  await expect(trip.getByRole('button', { name: /Gym/ })).toHaveAttribute('aria-pressed', 'true');
  // Lo de la casa no viaja contigo (si quieres, lo sumas).
  await expect(trip.getByRole('button', { name: /Lavar ropa/ })).toHaveAttribute('aria-pressed', 'false');
  await page.locator('nav.nav').getByRole('button', { name: 'Hoy' }).click();
  await expect(page.getByLabel('Porcentaje del día')).toContainText('Modo viaje hasta el');
  await expect(page.getByRole('button', { name: /^Lavar ropa/ })).toContainText(/no cuenta/i);
  // 8 de los 13 que cuentan = 62 %.
  for (const name of CORE.slice(0, 8)) await tap(page, name);
  await expect(page.getByRole('status').filter({ hasText: '¡Día ganado! 62%' })).toBeVisible();
});

test('historial: al empezar un ciclo nuevo queda el resumen del anterior', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.locator('nav.nav').getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Empezar' }).click();
  await page.locator('nav.nav').getByRole('button', { name: 'Avance' }).click();
  await expect(page.getByLabel('Ciclos anteriores')).toContainText('días ganados');
});

test('modo prueba: mueve la fecha y no toca tus datos reales', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.locator('nav.nav').getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Probar', exact: true }).click();
  const bar = page.getByRole('region', { name: 'Modo prueba' });
  await expect(bar).toContainText('sábado 7 de noviembre');
  await bar.getByRole('button', { name: 'Día siguiente en la prueba' }).click();
  await expect(bar).toContainText('domingo 8 de noviembre');
  await page.locator('nav.nav').getByRole('button', { name: 'Hoy' }).click();
  await expect(page.getByRole('heading', { name: 'Día 2 de 90' })).toBeVisible();
  await page.getByRole('button', { name: /^Gym/ }).click();
  await expect(page.getByRole('button', { name: /^Gym/ })).toHaveAttribute('aria-pressed', 'true');
  await bar.getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByRole('heading', { name: 'Día 1 de 90' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Gym/ })).toHaveAttribute('aria-pressed', 'false');
});

test('la bienvenida funciona sin internet y explica cómo instalar', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('region', { name: 'Instalar la app' })).toContainText('«Instalar aplicación»');
  await expect
    .poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), { timeout: 15_000 })
    .toBeGreaterThan(0);
});

test('si la app ya está instalada, lo dice', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'getInstalledRelatedApps', { value: async () => [{ platform: 'webapp' }] });
  });
  await page.goto('./');
  await expect(page.getByRole('status', { name: 'App instalada' })).toContainText('Ya la tienes instalada');
});

test('mañana: anotas cómo dormiste con 2 toques y haces la rutina guiada paso a paso', async ({ page }) => {
  await onboard(page, { exam: false });
  // Domingo 8, 6:04: la mañana.
  await page.clock.fastForward('09:04:00');
  await page.reload();
  await draw(page, PATTERN);
  await expect(page.getByRole('heading', { name: 'Día 2 de 90' })).toBeVisible();
  const sleep = page.getByRole('region', { name: 'Mi sueño' });
  await expect(sleep).toContainText('Anoche');
  await sleep.getByRole('group', { name: 'Me dormí' }).getByRole('button', { name: '00:00' }).click();
  await expect(page.getByRole('status').filter({ hasText: '«Dormir» marcado' })).toBeVisible();
  await sleep.getByRole('group', { name: 'Me levanté' }).getByRole('button', { name: '06:00' }).click();
  await expect(sleep).toContainText('6 h');
  await expect(sleep).toContainText('Te dormiste a las 00:00 y te levantaste a las 06:00');
  await expect(page.getByRole('button', { name: /^Dormir: a la cama/ })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: '▶ Empezar rutina guiada · 31 min' }).click();
  const run = page.getByRole('dialog', { name: 'Rutina de la mañana' });
  await expect(run).toContainText('Tender la cama y ducha');
  await expect(run).toContainText('Te das 10 min');
  await page.clock.fastForward('09:00');
  await run.getByRole('button', { name: '✓ Solo cara y aseo' }).click();
  await expect(run).toContainText('Desayuno');
  await expect(run).toContainText('Paso 2 de 3');
  await page.clock.fastForward('18:00');
  await expect(run).toContainText('Sin apuro');
  await run.getByRole('button', { name: '✓ Listo' }).click();
  await expect(run).toContainText('Agradecimiento y afirmaciones');
  await page.clock.fastForward('04:00');
  await run.getByRole('button', { name: '✓ Listo' }).click();
  await expect(run).toContainText('Completada en 31 min');
  await expect(run).toContainText('06:04 → 06:35');
  await expect(run).toContainText('Solo cara y aseo');
  await run.getByRole('button', { name: 'Listo', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Rutina de la mañana/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /Completada en 31 min · 06:04 → 06:35/ })).toBeVisible();

  await page.locator('nav.nav').getByRole('button', { name: 'Avance' }).click();
  await expect(page.getByRole('region', { name: 'Tus rutinas' })).toContainText('06:04 → 06:35 · 31 min');
  await expect(page.getByRole('region', { name: 'Tu sueño' })).toContainText('Te faltaron 1 h');
});

test('Focus Flow: marca Bloque profundo, Lectura y Gym y anota tu café-siesta', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.evaluate(() => {
    localStorage.setItem(
      'focusflow.dias',
      JSON.stringify({ v: 1, at: new Date().toISOString(), days: { '2026-11-07': { m: 30, meta: false, a: { lec: 20, gym: 25, anki: 3 }, nap: [{ at: '14:05', min: 20 }] } } }),
    );
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('status').filter({ hasText: /Desde Focus Flow: ✅ Bloque profundo, Lectura.* y Gym · ☕ tu siesta/ })).toBeVisible();
  for (const name of ['Bloque profundo sin celular', 'Lectura 15 min', 'Gym']) await expect(page.getByRole('button', { name: new RegExp(`^${name}`) })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /Anki/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('region', { name: 'Mi sueño' })).toContainText('Siesta a las 14:05 · 20 min (Focus Flow)');
  // Si lo quitas a mano, no vuelve.
  await page.getByRole('button', { name: /^Gym/ }).click();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByRole('button', { name: /^Gym/ })).toHaveAttribute('aria-pressed', 'false');
});

test('con Rachas: el sueño llega solo, lo confirmas con un toque y Rachas recibe las horas de los avisos', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.clock.fastForward('09:04:00');
  await page.reload();
  await draw(page, PATTERN);
  await expect(page.getByRole('heading', { name: 'Día 2 de 90' })).toBeVisible();
  // Como lo hace Chrome desde la app Rachas: un canal con un puerto.
  await page.evaluate(() => {
    const ch = new MessageChannel();
    const w = window as unknown as { __got: string[]; __rachas: MessagePort };
    w.__got = [];
    w.__rachas = ch.port2;
    ch.port2.onmessage = (m) => w.__got.push(String(m.data));
    window.dispatchEvent(new MessageEvent('message', { origin: `android-app://${location.host}`, ports: [ch.port1] }));
    ch.port2.postMessage('rachas:hola');
    ch.port2.postMessage(JSON.stringify({ v: 1, app: 'rachas', kind: 'sueno', acceso: true, noches: [{ d: '2026-11-08', bed: '00:30', wake: '06:00', wakes: 1 }], siestas: [] }));
  });
  const sleep = page.getByRole('region', { name: 'Mi sueño' });
  await expect(sleep).toContainText('Rachas calculó: te dormiste a las 00:30 y te levantaste a las 06:00 (5 h 30 min)');
  await sleep.getByRole('button', { name: '✓ Está bien' }).click();
  await expect(sleep).toContainText('5 h 30 min');
  await expect(sleep).toContainText('lo calculó Rachas');
  await expect(sleep).not.toContainText('Rachas calculó');
  const avisos = () => page.evaluate(() => (window as unknown as { __got: string[] }).__got.filter((x) => x.includes('"kind":"avisos"')).map((x) => JSON.parse(x)));
  // 3.15: la alarma es a las 05:15.
  await expect.poll(async () => (await avisos()).at(-1)).toMatchObject({ manana: '05:15', noche: '22:00', cama: '23:30' });
  await page.locator('nav.nav').getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('switch', { name: '😴 A la cama' }).click();
  await expect.poll(async () => (await avisos()).at(-1)).toMatchObject({ cama: null, manana: '05:15' });
});

test('sin permiso en Rachas: te ofrece activar el sueño automático', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.evaluate(() => {
    const ch = new MessageChannel();
    window.dispatchEvent(new MessageEvent('message', { origin: `android-app://${location.host}`, ports: [ch.port1] }));
    ch.port2.postMessage(JSON.stringify({ v: 1, app: 'rachas', kind: 'sueno', acceso: false }));
  });
  const sleep = page.getByRole('region', { name: 'Mi sueño' });
  await expect(sleep.getByRole('link', { name: 'Activar en Ajustes del celular' })).toHaveAttribute('href', /^intent:\/\/sueno#Intent;scheme=rachas;package=io\.github\.jcoronadoccorimanya08\.rachas;end$/);
});

test('⭐: llegan de Bitácora, la escala se abre con 3 días y canjeas un premio (Mi Diario ya no cuenta)', async ({ page }) => {
  await onboard(page, { exam: false });
  // Bitácora publica solo números y fechas en este teléfono. Lo que quedó de Mi Diario ya no se lee (3.14).
  await page.evaluate(() => {
    const at = new Date().toISOString();
    localStorage.setItem('midiario.dias', JSON.stringify({ v: 1, at, days: { '2026-11-07': 1 } }));
    localStorage.setItem('bitacora.estrellas', JSON.stringify({ v: 1, at, days: { '2026-11-07': 4 } }));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.locator('nav.nav').getByRole('button', { name: 'Premios' }).click();
  await expect(page.locator('.fund-amount')).toContainText('4');
  await page.locator('nav.nav').getByRole('button', { name: 'Hoy' }).click();
  await expect(page.getByRole('button', { name: /^Diario del día/ })).toHaveAttribute('aria-pressed', 'false');

  await page.locator('nav.nav').getByRole('button', { name: 'Premios' }).click();
  await expect(page.getByRole('region', { name: 'Tu escala' })).toContainText('Con 3 días ganados seguidos abres 🥉 Bronce');
  // Tu premio de 🥉 Bronce (10 ⭐).
  await page.getByLabel('Nuevo premio').fill('Un antojo (helado, salteñas o un café)');
  await page.getByLabel('Precio en Bs').fill('20');
  await page.getByLabel('Escala del premio').selectOption('1');
  await page.getByRole('button', { name: 'Agregar premio' }).click();
  await expect(page.getByLabel('Un antojo (helado, salteñas o un café)', { exact: true })).toContainText('🔒 Se abre en 🥉 Bronce');

  // Tres días ganados seguidos (los 13 de cada día).
  const winToday = async (extra: string[] = []) => {
    await page.locator('nav.nav').getByRole('button', { name: 'Hoy' }).click();
    for (const name of [...CORE, ...extra]) await tap(page, name);
    await expect(page.getByLabel('Porcentaje del día')).toContainText('¡Día ganado!');
  };
  await winToday();
  for (const day of ['2026-11-08', '2026-11-09']) {
    await page.clock.setFixedTime(new Date(`${day}T21:00:00-04:00`));
    await page.reload();
    await draw(page, PATTERN);
    await winToday();
  }
  await page.locator('nav.nav').getByRole('button', { name: 'Premios' }).click();
  await expect(page.getByRole('region', { name: 'Tu escala' })).toContainText('Tu escala: 🥉 Bronce');
  // 3 días ganados + 4 de Bitácora = 7: el antojo cuesta 10.
  await expect(page.locator('.fund-amount')).toContainText('7');
  await expect(page.getByLabel('Un antojo (helado, salteñas o un café)', { exact: true }).getByRole('button', { name: 'Te faltan 3 ⭐' })).toBeDisabled();
  await page.evaluate(() => {
    localStorage.setItem('bitacora.estrellas', JSON.stringify({ v: 1, at: new Date().toISOString(), days: { '2026-11-07': 4, '2026-11-09': 3 } }));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('.fund-amount')).toContainText('10');
  await page.getByLabel('Un antojo (helado, salteñas o un café)', { exact: true }).getByRole('button', { name: 'Canjear' }).click();
  await expect(page.getByRole('dialog')).toContainText('Se descuentan 10 ⭐: te quedan 0 ⭐.');
  await page.getByRole('dialog').getByRole('button', { name: 'Canjear' }).click();
  await expect(page.locator('.fund-amount')).toHaveText(/^\s*0/);
  await expect(page.getByText('Canjeaste: Un antojo (helado, salteñas o un café) (10 ⭐ · Bs 20)')).toBeVisible();
});

test('3.13 días especiales: Descanso solo cuenta dormir y la rutina; Aventura marca el gym', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.getByRole('button', { name: /¿Día especial\?/ }).click();
  await page.getByRole('group', { name: 'Elige el día especial' }).getByRole('button', { name: '😌 Descanso' }).click();
  await expect(page.getByLabel('Porcentaje del día')).toContainText('😌 Descanso: cuentan 2 hábitos');
  await expect(page.getByRole('button', { name: /^Gym/ })).toContainText('Hoy no cuenta');
  await page.getByRole('button', { name: /^Dormir/ }).click();
  await page.getByRole('button', { name: /^Rutina de la mañana/ }).click();
  await expect(page.getByRole('status').filter({ hasText: '¡Día ganado! 100%' })).toBeVisible();
  await page.getByRole('button', { name: 'Quitar' }).click();
  await expect(page.getByLabel('Porcentaje del día')).toContainText('Meta: 60%');

  await page.getByRole('button', { name: /¿Día especial\?/ }).click();
  await page.getByRole('group', { name: 'Elige el día especial' }).getByRole('button', { name: '🏔️ Aventura' }).click();
  await expect(page.getByRole('button', { name: /^Gym/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Porcentaje del día')).toContainText('¡Día ganado!');
  await page.getByRole('button', { name: 'Quitar' }).click();
  await expect(page.getByRole('button', { name: /^Gym/ })).toHaveAttribute('aria-pressed', 'false');

  // En Ajustes se crean los tuyos.
  await page.locator('nav.nav').getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Agregar un día especial' }).click();
  await page.getByRole('radio', { name: '🪂' }).click();
  await page.getByPlaceholder('Ej.: Parapente, Cumpleaños…').fill('Parapente');
  await page.getByRole('region', { name: 'Día especial' }).getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.locator('nav.nav').getByRole('button', { name: 'Hoy' }).click();
  await page.getByRole('button', { name: /¿Día especial\?/ }).click();
  await expect(page.getByRole('group', { name: 'Elige el día especial' }).getByRole('button', { name: '🪂 Parapente' })).toBeVisible();
});

test('3.15: la lectura es un cronómetro de 15 min y la rutina de la noche tiene los pasos nuevos', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.getByRole('button', { name: '▶ Empezar cronómetro · 15 min' }).click();
  const read = page.getByRole('dialog', { name: 'Lectura 15 min' });
  await expect(read).toContainText('Leer');
  await expect(read).toContainText('Te das 15 min');
  await page.clock.fastForward('15:00');
  await read.getByRole('button', { name: '✓ Listo' }).click();
  await expect(read).toContainText('Completada en 15 min');
  await read.getByRole('button', { name: 'Listo', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Lectura 15 min/ })).toHaveAttribute('aria-pressed', 'true');

  // En la noche, arriba: tachar el día, pasar lo de mañana al calendario, diario y alistarte (22 min).
  const night = page.getByRole('region', { name: 'Tu rutina de la noche' });
  await expect(night).toContainText('Tachar el día');
  await expect(night).toContainText('Pasar lo de mañana al calendario');
  await night.getByRole('button', { name: '▶ Empezar rutina guiada · 22 min' }).click();
  const run = page.getByRole('dialog', { name: 'Rutina de la noche' });
  await expect(run).toContainText('Paso 1 de 4');
  await expect(run).toContainText('Te das 2 min');
});

test('3.15: lugar, racha congelada, día libre y «Voy a descansar»', async ({ page }) => {
  await onboard(page, { exam: false });
  // Trabajo de viaje: sin gym ni compras; a BilleFlash solo va la moneda.
  const place = page.getByRole('group', { name: 'Lugar' });
  await place.getByRole('button', { name: /Trabajo de viaje/ }).click();
  await expect(page.getByRole('button', { name: /^Gym/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Compras de la semana/ })).toHaveCount(0);
  const share = await page.evaluate(() => JSON.parse(localStorage.getItem('val-quirurgico.lugar') ?? '{}'));
  expect(share).toMatchObject({ v: 1, lugar: 'viaje', moneda: 'PEN' });
  expect(JSON.stringify(share)).not.toContain('Gym');
  await place.getByRole('button', { name: /Casa Bolivia/ }).click();
  await expect(page.getByRole('button', { name: /^Gym/ })).toBeVisible();

  // Gano el sábado; el domingo no marco nada; el lunes la racha está congelada, no perdida.
  for (const name of CORE) await tap(page, name);
  await page.clock.setFixedTime(new Date('2026-11-09T21:00:00-04:00'));
  await page.reload();
  await draw(page, PATTERN);
  const frozen = page.getByRole('region', { name: 'Racha congelada' });
  await expect(frozen).toContainText('¿Retomas tu racha?');
  for (const name of CORE) await tap(page, name);
  await expect(frozen).toHaveCount(0);

  // Día libre: no cuenta nada (1 por semana).
  await page.clock.setFixedTime(new Date('2026-11-10T21:00:00-04:00'));
  await page.reload();
  await draw(page, PATTERN);
  await page.getByRole('button', { name: /Hoy es mi día libre/ }).click();
  await expect(page.getByRole('region', { name: 'Día libre' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Gym/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Quitar el día libre' }).click();
  await expect(page.getByRole('button', { name: /^Gym/ })).toBeVisible();

  // La siesta, solo a mano: «Voy a descansar» y «Ya desperté».
  await page.clock.setFixedTime(new Date('2026-11-11T07:00:00-04:00'));
  await page.reload();
  await draw(page, PATTERN);
  const sleep = page.getByRole('region', { name: 'Mi sueño' });
  await sleep.getByRole('button', { name: '😴 Voy a descansar' }).click();
  await page.clock.setFixedTime(new Date('2026-11-11T07:25:00-04:00'));
  await sleep.getByRole('button', { name: /Ya desperté/ }).click();
  await expect(sleep).toContainText('Siesta a las 07:00 · 25 min');
});

test('3.14: tu audio suena en la rutina de la mañana, cifrado y solo en este teléfono', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.locator('nav.nav').getByRole('button', { name: 'Ajustes' }).click();
  const morning = page.locator('.habit-edit').nth(1);
  await expect(morning.getByLabel('Nombre del núcleo 2')).toHaveValue('Rutina de la mañana');
  await morning.locator('summary', { hasText: 'Pasos de la rutina guiada' }).click();
  await expect(morning.getByRole('button', { name: 'Elegir audio' })).toBeVisible();
  await morning.locator('input[type=file]').setInputFiles({ name: 'mi-rutina.wav', mimeType: 'audio/wav', buffer: wav() });
  await expect(page.getByRole('status').filter({ hasText: 'Audio guardado, cifrado y solo en este teléfono.' })).toBeVisible();
  await expect(morning).toContainText('mi-rutina.wav');
  await expect(morning).toContainText('suena en el paso 3');
  await expect(morning.getByLabel('Paso donde suena tu audio')).toHaveValue('2');

  // Cifrado: en el teléfono no queda ni el audio ni su nombre a la vista.
  const saved = await page.evaluate(
    () =>
      new Promise<{ head: string; named: boolean; size: number }>((resolve, reject) => {
        const open = indexedDB.open('val-quirurgico-audio');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('audio', 'readonly').objectStore('audio').get('rutina');
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            const rec = get.result as { meta: { ct: ArrayBuffer }; file: { ct: ArrayBuffer } };
            const bytes = new Uint8Array(rec.file.ct);
            resolve({
              head: String.fromCharCode(...bytes.slice(0, 4)),
              named: new TextDecoder().decode(new Uint8Array(rec.meta.ct)).includes('mi-rutina'),
              size: bytes.length,
            });
          };
        };
      }),
  );
  expect(saved.head).not.toBe('RIFF');
  expect(saved.named).toBe(false);
  expect(saved.size).toBeGreaterThan(8000);

  // En la rutina aparece en «Agradecimiento y afirmaciones» y suena cuando le das play.
  await page.locator('nav.nav').getByRole('button', { name: 'Hoy' }).click();
  await page.getByRole('button', { name: '▶ Empezar rutina guiada · 31 min' }).click();
  const run = page.getByRole('dialog', { name: 'Rutina de la mañana' });
  await expect(run.getByRole('button', { name: /Tu audio/ })).toHaveCount(0);
  await run.getByRole('button', { name: '✓ Listo' }).click();
  await run.getByRole('button', { name: '✓ Listo' }).click();
  await expect(run).toContainText('Agradecimiento y afirmaciones');
  await run.getByRole('button', { name: /Tu audio/ }).click();
  await expect(run.getByRole('button', { name: /Pausar tu audio/ })).toBeVisible();
  await run.getByRole('button', { name: /Pausar tu audio/ }).click();
  await expect(run.getByRole('button', { name: /▶ Tu audio/ })).toBeVisible();
});

test('3.14 modo «volver»: después de 3 días sin marcar te recibe y te propone una semana de reinicio', async ({ page }) => {
  await onboard(page, { exam: false });
  await tap(page, 'Gym');
  // Miércoles 11: no marcaste domingo, lunes ni martes.
  await page.clock.setFixedTime(new Date('2026-11-11T21:00:00-04:00'));
  await page.reload();
  await draw(page, PATTERN);
  const back = page.getByRole('region', { name: 'Bienvenido de vuelta' });
  await expect(back).toContainText('Pasaron 3 días sin marcar');
  await back.getByRole('button', { name: 'Empezar semana de reinicio' }).click();
  await expect(back).toHaveCount(0);
  await expect(page.getByLabel('Porcentaje del día')).toContainText('Meta: 40%');
  // 6 de los 13 = 46 %: esta semana ya ganas el día.
  for (const name of CORE.slice(0, 6)) await tap(page, name);
  await expect(page.getByRole('status').filter({ hasText: '¡Día ganado! 46%' })).toBeVisible();
  // Al recargar no vuelve a salir.
  await page.reload();
  await draw(page, PATTERN);
  await expect(page.getByRole('heading', { name: 'Día 5 de 90' })).toBeVisible();
  await expect(back).toHaveCount(0);
});

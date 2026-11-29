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

const CORE = ['Dormir: a la cama a las 23:00', 'Rutina de la mañana', 'Gym', 'Bloque profundo sin celular', 'Lectura 30 min'];

test('crea el patrón, gana el día con 65% y lo protege al recargar', async ({ page }) => {
  await onboard(page, { exam: false });
  await expect(page.getByText('Tender la cama y ducha, 10 min (o solo cara y aseo)')).toBeVisible(); // pasos de la rutina

  for (const name of CORE) await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByLabel('Porcentaje del día')).toContainText('60');
  await expect(page.getByLabel('Porcentaje del día')).toContainText('Te falta 1 secundario');
  await page.getByRole('button', { name: /Anki/ }).click();
  // 60 % del núcleo + 40 % / 8 secundarios = 65 %: justo la meta.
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

test('modo examen: con 4 de los 5 del núcleo ganas el día', async ({ page }) => {
  await onboard(page, { exam: true });
  await expect(page.getByText(/Modo examen hasta el/)).toBeVisible();
  for (const name of CORE.slice(0, 4)) await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('status').filter({ hasText: '¡Día ganado! 80%' })).toBeVisible();
});

test('meditar sube a 15 minutos desde la semana 2', async ({ page }) => {
  await onboard(page, { exam: false });
  await expect(page.getByRole('button', { name: /Meditar 10 min/ })).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-11-15T21:00:00-04:00'));
  await page.reload();
  await draw(page, PATTERN);
  await expect(page.getByRole('button', { name: /Meditar 15 min/ })).toBeVisible();
});

test('premios: fondo, lista con precios y premio especial editable', async ({ page }) => {
  await onboard(page, { exam: false });
  await page.locator('nav.nav').getByRole('button', { name: 'Premios' }).click();
  await expect(page.locator('.fund-amount')).toContainText('0');
  for (const p of ['Perfume', 'Carne en un buen lugar', 'Karting o escalada', 'Zapatillas']) await expect(page.getByLabel(p, { exact: true })).toBeVisible();
  await expect(page.getByText('Más adelante')).toBeVisible();
  await page.getByRole('button', { name: 'Editar premio especial' }).click();
  await page.getByPlaceholder('Ej.: Vuelo a…').fill('Mi viaje');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('region', { name: 'Premio especial' })).toContainText('Mi viaje');
  await page.locator('nav.nav').getByRole('button', { name: 'Hoy' }).click();
  await expect(page.getByRole('button', { name: 'Tu meta' })).toContainText('Mi viaje');
});

test('semana victoriosa: el promedio con Bitácora suma para el gran premio compartido', async ({ page }) => {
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
  for (let i = 0; i < 7; i++) {
    for (const name of CORE) await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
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
  await expect(page.getByRole('group', { name: 'Hábitos que cuentan en el viaje' }).getByRole('button', { name: /Gym/ })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('nav.nav').getByRole('button', { name: 'Hoy' }).click();
  await expect(page.getByLabel('Porcentaje del día')).toContainText('Modo viaje hasta el');
  await expect(page.getByRole('button', { name: /Anki/ })).toContainText('no cuenta');
  for (const name of CORE.slice(0, 4)) await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('status').filter({ hasText: '¡Día ganado! 80%' })).toBeVisible();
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
  await expect(page.getByRole('status').filter({ hasText: 'Desde Focus Flow: ✅ Bloque profundo, Lectura y Gym · ☕ tu siesta' })).toBeVisible();
  for (const name of ['Bloque profundo sin celular', 'Lectura 30 min', 'Gym']) await expect(page.getByRole('button', { name: new RegExp(`^${name}`) })).toHaveAttribute('aria-pressed', 'true');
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
  await expect.poll(async () => (await avisos()).at(-1)).toMatchObject({ manana: '06:05', noche: '23:00', cama: '23:30' });
  await page.locator('nav.nav').getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('switch', { name: '😴 A la cama' }).click();
  await expect.poll(async () => (await avisos()).at(-1)).toMatchObject({ cama: null, manana: '06:05' });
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

test('3.13 ⭐: llegan de Mi Diario y Bitácora, la escala se abre con 3 días y canjeas un premio', async ({ page }) => {
  await onboard(page, { exam: false });
  // Mi Diario y Bitácora publican solo números y fechas en este teléfono.
  await page.evaluate(() => {
    const at = new Date().toISOString();
    localStorage.setItem('midiario.dias', JSON.stringify({ v: 1, at, days: { '2026-11-07': 1 } }));
    localStorage.setItem('bitacora.estrellas', JSON.stringify({ v: 1, at, days: { '2026-11-07': 4 } }));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('status').filter({ hasText: 'Desde Mi Diario: ✅ Diario del día' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Diario del día/ })).toHaveAttribute('aria-pressed', 'true');

  await page.locator('nav.nav').getByRole('button', { name: 'Premios' }).click();
  await expect(page.locator('.fund-amount')).toContainText('5');
  await expect(page.getByRole('region', { name: 'Tu escala' })).toContainText('Con 3 días ganados seguidos abres 🥉 Bronce');
  await expect(page.getByLabel('Un antojo (helado, salteñas o un café)', { exact: true })).toContainText('🔒 Se abre en 🥉 Bronce');

  // Tres días ganados seguidos (el núcleo + Anki).
  const winToday = async () => {
    await page.locator('nav.nav').getByRole('button', { name: 'Hoy' }).click();
    for (const name of CORE) await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await page.getByRole('button', { name: /Anki/ }).click();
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
  // 3 días ganados + 4 de Bitácora + 1 del diario = 8: el antojo cuesta 10.
  await expect(page.locator('.fund-amount')).toContainText('8');
  await expect(page.getByLabel('Un antojo (helado, salteñas o un café)', { exact: true }).getByRole('button', { name: 'Te faltan 2 ⭐' })).toBeDisabled();
  await page.evaluate(() => {
    localStorage.setItem('bitacora.estrellas', JSON.stringify({ v: 1, at: new Date().toISOString(), days: { '2026-11-07': 4, '2026-11-09': 3 } }));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('.fund-amount')).toContainText('11');
  await page.getByLabel('Un antojo (helado, salteñas o un café)', { exact: true }).getByRole('button', { name: 'Canjear' }).click();
  await expect(page.getByRole('dialog')).toContainText('Se descuentan 10 ⭐: te quedan 1 ⭐.');
  await page.getByRole('dialog').getByRole('button', { name: 'Canjear' }).click();
  await expect(page.locator('.fund-amount')).toContainText('1');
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
  await expect(page.getByLabel('Porcentaje del día')).toContainText('Meta: 65%');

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

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { encodeLink, plateCode } from '../core/src/link.ts';
import { syntheticTemplate } from '../core/test/helpers/synthetic.ts';

// Recorridos de la web en un navegador real. Los selectores son los id de web/index.html.
const REAL = join(import.meta.dirname, '..', 'fixtures', 'private', 'h2d-pla-torre.gcode.3mf');
const synthetic = { name: 'sintetico.gcode.3mf', mimeType: 'application/octet-stream', buffer: Buffer.from(syntheticTemplate()) };

// Sin animación de «procesando» (1,7 s); también comprueba que la web respeta prefers-reduced-motion.
test.use({ reducedMotion: 'reduce', locale: 'es-ES' });

async function openGood(page: Page): Promise<void> {
  await page.goto('/');
  await page.setInputFiles('#file', synthetic);
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#download')).toBeEnabled();
}

test('archivo bueno: genera, valida y descarga', async ({ page }) => {
  await openGood(page);
  await expect(page.locator('#settings')).toBeVisible();
  await expect(page.locator('#template-error')).toBeHidden();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  expect(dl.suggestedFilename()).toMatch(/\.gcode\.3mf$/);
});

test('archivo real de fixtures/private', async ({ page }) => {
  test.skip(!existsSync(REAL), 'sin fixtures/private/');
  await page.goto('/');
  await page.setInputFiles('#file', REAL);
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#download')).toBeEnabled();
});

test('archivo rechazado: mensaje y sin ajustes', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('#file', { name: 'roto.gcode.3mf', mimeType: 'application/octet-stream', buffer: Buffer.from('esto no es un laminado') });
  await expect(page.locator('#template-error')).toBeVisible();
  await expect(page.locator('#settings')).toBeHidden();
  await expect(page.locator('#result')).toBeHidden();
});

test('la misma ruta elegida dos veces con otro contenido se vuelve a leer', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('#file', { ...synthetic, buffer: Buffer.from('esto no es un laminado') });
  await expect(page.locator('#template-error')).toBeVisible();
  // El campo se vacía tras leerlo: si guardara la ruta, el navegador no avisaría al elegir la misma otra vez.
  await expect(page.locator('#file')).toHaveValue('');
  await page.setInputFiles('#file', synthetic);
  await expect(page.locator('#template-error')).toBeHidden();
  await expect(page.locator('#download')).toBeEnabled();
});

test('un archivo rechazado con la página bajada: el mensaje se lleva a la vista', async ({ page }) => {
  await openGood(page);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.setInputFiles('#file', { name: 'roto.gcode.3mf', mimeType: 'application/octet-stream', buffer: Buffer.from('esto no es un laminado') });
  await expect(page.locator('#template-error')).toBeInViewport();
});

test('editar un campo bloquea la descarga hasta generar de nuevo', async ({ page }) => {
  await openGood(page);
  await page.locator('#temps').press('End');
  await page.locator('#temps').pressSequentially(' ');
  await expect(page.locator('#download')).toBeDisabled();
  await page.click('#generate');
  await expect(page.locator('#download')).toBeEnabled();
});

test('cambio de idioma y se recuerda al recargar', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#forget')).toHaveText('Olvidar mis datos');
  await page.click('#lang');
  await expect(page.locator('#forget')).toHaveText('Forget my data');
  await page.reload();
  await expect(page.locator('#forget')).toHaveText('Forget my data');
});

test('«Olvidar mis datos» pregunta, y solo al aceptar borra el archivo recordado y lo guardado', async ({ page }) => {
  await openGood(page);
  await page.reload();
  await expect(page.locator('#result')).toBeVisible(); // recuperado del navegador
  const asked: string[] = [];
  page.once('dialog', (d) => (asked.push(d.message()), d.dismiss()));
  await page.click('#forget');
  await page.reload();
  await expect(page.locator('#result')).toBeVisible(); // al cancelar no se borra nada
  await page.click('#lang');
  page.once('dialog', (d) => (asked.push(d.message()), d.accept()));
  await Promise.all([page.waitForEvent('load'), page.click('#forget')]);
  expect(asked).toEqual([expect.stringContaining('No se puede deshacer'), expect.stringContaining('cannot be undone')]);
  await expect(page.locator('#settings')).toBeHidden();
  await expect(page.locator('#file-name')).toHaveText('');
  await page.reload();
  await expect(page.locator('#settings')).toBeHidden();
});

test('hoja para imprimir: solo ella al imprimir, con la placa en mm y la regla de 50 mm', async ({ page }) => {
  await page.addInitScript(() => (window.print = () => {})); // el diálogo de impresión no se puede manejar
  await openGood(page);
  await expect(page.locator('#qr-img svg')).toBeVisible(); // el QR de la pantalla y el del papel siguen
  await page.click('#print-sheet');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#sh-qr svg')).toBeVisible();
  await expect(page.locator('#sheet')).toBeVisible();
  await expect(page.locator('main')).toBeHidden();
  await expect(page.locator('#sh-rows tr').first()).toBeVisible();
  expect(await page.locator('.sheet-tile svg').first().getAttribute('width')).toMatch(/^[\d.]+mm$/);
  const ruler = await page.locator('#sh-ruler svg').boundingBox();
  expect(ruler!.width).toBeCloseTo((60 / 25.4) * 96, 0); // 60 mm con su margen: 50 mm entre el 0 y el 50
});

test('«Preparar afinado» durante la animación de abrir: el afinado queda pendiente y se aplica, no se pisa', async ({ page }) => {
  await openGood(page);
  const before = await page.locator('#temps').inputValue();
  await page.emulateMedia({ reducedMotion: 'no-preference' }); // con la animación de 1,7 s
  await page.setInputFiles('#file', []);
  await page.setInputFiles('#file', synthetic);
  await expect(page.locator('body')).toHaveAttribute('data-working', '1');
  await page.locator('#refine').evaluate((b: HTMLButtonElement) => b.click());
  await expect(page.locator('#refine-note')).toHaveText(/./);
  await expect(page.locator('body')).not.toHaveAttribute('data-working', '1');
  await expect(page.locator('#download')).toBeEnabled();
  expect(await page.locator('#temps').inputValue()).not.toBe(before);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bfc:v1') ?? '{}').refine)).toBeUndefined();
});

// --- Qué imprimir y torre única ---
const box = (page: Page, id: string) => page.locator(`#what input[value="${id}"]`);
async function only(page: Page, keep: string): Promise<void> {
  for (const id of ['flow', 'pa', 'vol', 'retract']) await box(page, id).setChecked(id === keep);
  await page.click('#generate');
  await expect(page.locator('#download')).toBeEnabled();
}
const legends = (page: Page) => page.locator('#read .choice:visible > legend');

test('solo retracción: sin filas, solo la torre, y la lectura muestra solo la torre', async ({ page }) => {
  await openGood(page);
  const temps = page.locator('#tower-temp option');
  await expect(page.locator('#tower-temp')).toHaveValue((await temps.first().getAttribute('value'))!); // por defecto, la primera
  const second = (await temps.nth(1).getAttribute('value'))!;
  await page.selectOption('#tower-temp', second);
  await only(page, 'retract');
  await expect(page.locator('#opt-flow')).toBeHidden();
  await expect(page.locator('#stats')).not.toContainText('filas');
  await expect(page.locator('#preview [data-el="t0-b0"]')).toHaveCount(1);
  expect(await page.locator('#preview [data-el^="r0-"]').count()).toBe(0);
  await expect(legends(page)).toHaveText([/retracción/]);
  await expect(page.locator('#retract-at')).toContainText(second);
  await expect(page.locator('#values dt')).toHaveText(['Retracción']);
  await expect(page.locator('#refine-only option:enabled')).toHaveCount(2); // todas y retracción
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  expect(dl.suggestedFilename()).toMatch(/\.gcode\.3mf$/);
});

test('solo caudal: filas sin torre, y la lectura, la hoja y los valores sin lo demás', async ({ page }) => {
  await page.addInitScript(() => (window.print = () => {}));
  await openGood(page);
  await only(page, 'vol');
  await expect(page.locator('#tower-temp')).toBeHidden();
  expect(await page.locator('#preview [data-el^="t0"]').count()).toBe(0);
  await expect(legends(page)).toHaveText([/fila/, /caudal/]);
  await expect(page.locator('#values dt')).toHaveText(['Temperatura de boquilla', 'Caudal máximo']);
  await page.click('#print-sheet');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#sh-th-flow')).toBeHidden();
  await expect(page.locator('#sh-th-vol')).toBeVisible();
  await expect(page.locator('#sh-towers-table')).toBeHidden();
});

test('sin nada marcado: aviso y sin descarga; las casillas se recuerdan al recargar y con otro archivo', async ({ page }) => {
  await openGood(page);
  for (const id of ['flow', 'pa', 'vol', 'retract']) await box(page, id).uncheck();
  await expect(page.locator('#settings-error')).toHaveText('Marca al menos una cosa que imprimir.');
  await expect(page.locator('#download')).toBeDisabled();
  await page.click('#generate');
  await expect(page.locator('#download')).toBeDisabled();
  await box(page, 'vol').check();
  await expect(page.locator('#settings-error')).toBeHidden();
  await page.click('#generate');
  await expect(page.locator('#download')).toBeEnabled();
  await page.reload();
  await expect(page.locator('#result')).toBeVisible();
  await expect(box(page, 'vol')).toBeChecked();
  await expect(box(page, 'flow')).not.toBeChecked();
  await page.setInputFiles('#file', []);
  await page.setInputFiles('#file', synthetic);
  await expect(page.locator('#download')).toBeEnabled();
  await expect(box(page, 'flow')).not.toBeChecked();
});

test('placa guardada por una versión anterior: se avisa del número nuevo y el paso 4 sigue con la impresa', async ({ page }) => {
  await openGood(page);
  // Lo guardado como lo dejaba la versión anterior: sin `tests` ni `towerTemp`, y una retracción por temperatura.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('bfc:v1')!);
    delete s.last.tests;
    delete s.last.towerTemp;
    delete s.last.code;
    delete s.last.nozzle;
    delete s.history;
    delete s.picks;
    localStorage.setItem('bfc:v1', JSON.stringify(s));
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.reload();
  await expect(page.locator('#notes')).toContainText('versión anterior');
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('bfc:v1')!).last.tests);
  expect(await stored()).toBeUndefined();
  await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  expect(await stored()).toHaveLength(4);
  await expect(page.locator('#notes')).not.toContainText('versión anterior');
  expect(errors).toEqual([]);
});

test('afinado de solo la torre: las mismas casillas y la misma temperatura', async ({ page }) => {
  await openGood(page);
  const second = (await page.locator('#tower-temp option').nth(1).getAttribute('value'))!;
  await page.selectOption('#tower-temp', second);
  await only(page, 'retract');
  await page.click('#refine');
  await expect(page.locator('#refine-note')).toContainText('cargados');
  await expect(page.locator('#download')).toBeEnabled();
  await expect(page.locator('#what input:checked')).toHaveCount(1);
  await expect(box(page, 'retract')).toBeChecked();
  await expect(page.locator('#tower-temp')).toHaveValue(second);
});

test('«Qué afinar» solo el caudal desde una placa completa: solo esa casilla y sin torre', async ({ page }) => {
  await openGood(page);
  await page.selectOption('#refine-only', 'vol');
  await page.click('#refine');
  await expect(page.locator('#refine-note')).toContainText('cargados');
  await expect(page.locator('#download')).toBeEnabled();
  await expect(page.locator('#what input:checked')).toHaveCount(1);
  await expect(box(page, 'vol')).toBeChecked();
  await expect(page.locator('#preview [data-el^="t0"]')).toHaveCount(0);
});

test('un error de generación se ve aunque se desmarque la prueba donde salió el anterior', async ({ page }) => {
  await openGood(page);
  await page.fill('#retract', 'abc');
  await page.click('#generate');
  await expect(page.locator('#settings-error')).toBeVisible();
  await box(page, 'retract').uncheck();
  await page.fill('#flow', '3');
  await page.click('#generate');
  await expect(page.locator('#result')).toBeHidden();
  await expect(page.locator('#settings-error')).toBeVisible();
  await expect(page.locator('#settings-error')).toContainText('0,5-1,5');
});

/** Retrasa cada generación en el worker, para poder tocar los ajustes mientras corre. */
const slowRun = (page: Page) =>
  page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, m: { op?: string }) {
      if (m.op === 'run') setTimeout(() => post.call(this, m), 1500);
      else post.call(this, m);
    } as typeof post;
  });

test('desmarcar una prueba durante la primera generación bloquea la descarga', async ({ page }) => {
  await slowRun(page);
  await page.goto('/');
  await page.setInputFiles('#file', synthetic);
  await box(page, 'flow').uncheck();
  await expect(page.locator('#result')).toBeVisible();
  await expect(box(page, 'flow')).not.toBeChecked();
  await expect(page.locator('#download')).toBeDisabled();
  await page.click('#generate');
  await expect(page.locator('#download')).toBeEnabled();
});

test('cambiar la temperatura de la torre durante la primera generación de otro archivo bloquea la descarga', async ({ page }) => {
  await slowRun(page);
  await openGood(page);
  const second = (await page.locator('#tower-temp option').nth(1).getAttribute('value'))!;
  await page.setInputFiles('#file', { ...synthetic, name: 'otro.gcode.3mf' });
  await expect(page.locator('#result')).toBeHidden();
  await page.selectOption('#tower-temp', second); // espera a que los ajustes vuelvan a verse
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#tower-temp')).toHaveValue(second);
  await expect(page.locator('#download')).toBeDisabled();
});

// --- Número de placa: «Tengo una placa impresa» e historial ---
const store = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('bfc:v1')!));
/** Sin archivo recordado, con lo guardado que se diga: como volver otro día. */
async function comeBack(page: Page, saved: object): Promise<void> {
  await page.addInitScript((s) => localStorage.setItem('bfc:v1', s), JSON.stringify({ lang: 'es', ...saved }));
  await page.goto('/');
  await expect(page.locator('#find')).toBeVisible();
}
const OLD = { printer: 'Bambu Lab P1S', material: 'PLA viejo', temps: [220, 215], flow: [0.96, 1], pa: [0.01, 0.02], vol: [15, 20], retract: [0.8] };
const NEW = { ...OLD, material: 'PLA nuevo', tests: ['flow'], code: '04271234', nozzle: 0.4 };
async function type(page: Page, n: string): Promise<void> {
  await page.fill('#find-no', n);
  await page.press('#find-no', 'Enter');
}

test('portada: el número de 8 cifras abre la placa, se marca y el afinado pide el archivo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await comeBack(page, { history: [{ at: 2, last: NEW }, { at: 1, last: OLD }] });
  await expect(page.locator('#read')).toBeHidden();
  await type(page, '99999999');
  await expect(page.locator('#find-note')).toContainText('no está en este navegador');
  await type(page, '12');
  await expect(page.locator('#find-note')).toContainText('4 u 8 cifras');
  await expect(page.locator('#find-no')).toHaveAttribute('aria-invalid', 'true');
  await page.fill('#find-no', '1');
  await expect(page.locator('#find-no')).not.toHaveAttribute('aria-invalid');
  await type(page, '0427 1234');
  await expect(page.locator('#read-link')).toHaveText('Placa nº 04271234');
  await expect(page.locator('#h-read')).toBeFocused();
  await expect(legends(page)).toHaveText([/fila/, /flujo/]);
  await page.locator('#pick-flow label').first().click();
  await expect(page.locator('#values')).toContainText('0,96');
  expect((await store(page)).history[0].picks.flow).toBe(0);
  await page.click('#refine');
  await expect(page.locator('#refine-note')).toContainText('en este navegador');
  await expect(page.locator('#refine-note')).toContainText('en otro equipo');
  expect(errors).toEqual([]);
});

test('portada: 4 cifras de una placa ya impresa; si dos coinciden, se elige', async ({ page }) => {
  const four = plateCode(OLD);
  let i = 0;
  while (plateCode({ ...OLD, material: `gemelo ${i}` }) !== four) i++;
  await comeBack(page, { history: [{ at: 2, last: { ...OLD, material: `gemelo ${i}` } }, { at: 1, last: OLD }] });
  await type(page, four);
  await expect(page.locator('#find-note')).toContainText('Hay 2 placas');
  await expect(page.locator('#read')).toBeHidden();
  await page.locator('#find-list button').filter({ hasText: 'PLA viejo' }).click();
  await expect(page.locator('#read-for')).toContainText('PLA viejo');
  await expect(page.locator('#read-link')).toHaveText(`Placa nº ${four}`);
});

test('historial: cada placa por su número, se abre y se marca; lo marcado no se pierde al ir y volver', async ({ page }) => {
  await openGood(page);
  const first = (await store(page)).last.code as string;
  expect(first).toMatch(/^\d{8}$/);
  await expect(page.locator('#qr-code')).toHaveText(`Placa nº ${first}`);
  await only(page, 'vol');
  const second = (await store(page)).last.code as string;
  expect(second).not.toBe(first);
  await page.click('#plates-box summary');
  await expect(page.locator('#plates button')).toHaveText([new RegExp(second), new RegExp(first)]);
  await page.locator('#plates button').nth(1).click();
  await expect(page.locator('#read-link')).toHaveText(`Placa nº ${first}`);
  await page.locator('#pick-temps label').first().click();
  await page.locator('#plates button').filter({ hasText: second }).click();
  await expect(page.locator('#read-link')).toHaveText(`Placa nº ${second}`);
  await page.locator('#pick-vol label').first().click();
  await page.locator('#plates button').filter({ hasText: first }).click();
  await expect(page.locator('#pick-temps input').first()).toBeChecked();
  // Descargar la placa que se está viendo la devuelve al paso 4.
  await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  await expect(page.locator('#read-link')).toHaveText(`Placa nº ${second}`);
  await expect(page.locator('#pick-vol input').first()).toBeChecked();
});

test('abierta por su número, soltar después su archivo reproduce esa placa, no la de por defecto', async ({ page }) => {
  await openGood(page);
  await page.fill('#temps', '230, 225, 220');
  await page.click('#generate');
  await expect(page.locator('#download')).toBeEnabled();
  const code = (await store(page)).last.code as string;
  // Otro día: el archivo recordado ya ha caducado.
  await page.evaluate(() => new Promise((done) => (indexedDB.deleteDatabase('bfc').onsuccess = done)));
  await page.reload();
  await type(page, code);
  await expect(page.locator('#read-link')).toHaveText(`Placa nº ${code}`);
  await page.setInputFiles('#file', synthetic);
  await expect(page.locator('#download')).toBeEnabled();
  await expect(page.locator('#temps')).toHaveValue('230, 225, 220');
  await expect(page.locator('#qr-code')).toHaveText(`Placa nº ${code}`);
  await expect(page.locator('#read-link')).toHaveText(`Placa nº ${code}`);
});

test('el enlace de una placa del historial: lo marcado desde él queda en su entrada, y al revés', async ({ page }) => {
  await openGood(page);
  const { last } = await store(page);
  const link = encodeLink({ ...last, printer: 'BL-P001', material: 'PLA', k: 0.02 });
  await page.evaluate(() => new Promise((done) => (indexedDB.deleteDatabase('bfc').onsuccess = done)));
  await page.goto('about:blank');
  await page.goto(`/#${link}`);
  await expect(page.locator('#read-link')).toContainText(last.code);
  await page.locator('#pick-temps label').first().click();
  expect((await store(page)).history[0].picks.temps).toBe(0);
  await page.reload();
  await type(page, last.code);
  await expect(page.locator('#pick-temps input').first()).toBeChecked();
});

test('4 cifras repetidas con el mismo filamento y la misma hora: los botones enseñan en qué se distinguen', async ({ page }) => {
  const four = plateCode(OLD);
  let k = 3;
  while (k === 20 || plateCode({ ...OLD, pa: [0.01, k / 1000] }) !== four) k++; // 20 sería la misma placa
  await comeBack(page, { history: [{ at: 2, last: { ...OLD, pa: [0.01, k / 1000] } }, { at: 1, last: OLD }] });
  await type(page, four);
  await expect(page.locator('#find-list button')).toHaveCount(2);
  const [x, y] = await page.locator('#find-list button').allTextContents();
  expect(x).not.toBe(y);
  expect(y).toContain('0,01 / 0,02');
});

test('validación fallida: sin hoja, sin impresión ni QR; el aviso no pide valores marcados y el inglés dice el error', async ({ page }) => {
  await openGood(page);
  await page.fill('#temps', '400');
  await page.click('#generate');
  await expect(page.locator('#errors')).toBeVisible();
  await expect(page.locator('#download')).toBeDisabled();
  await expect(page.locator('#legend')).toBeDisabled();
  await expect(page.locator('#print-sheet')).toBeDisabled();
  await expect(page.locator('#qr-box')).toBeHidden();
  await expect(page.locator('#status')).not.toContainText('marcados');
  await page.click('#lang');
  await expect(page.locator('#errors li li').first()).toHaveAttribute('lang', 'es');
  await expect(page.locator('#errors li li').first()).toContainText('°C');
});

test('en inglés, lo que queda en español va marcado con lang="es", y el botón de idioma con el suyo', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#lang')).toHaveAttribute('lang', 'en');
  await page.goto('/en/');
  await expect(page.locator('#lang')).toHaveAttribute('lang', 'es');
  await page.setInputFiles('#file', { name: 'roto.gcode.3mf', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\u0003\u0004 roto') });
  await expect(page.locator('#template-error')).toBeVisible();
  await expect(page.locator('#template-error span[lang="es"]')).not.toBeEmpty();
  await expect(page.locator('#warnings')).toHaveAttribute('lang', 'es');
});

test('si el proceso de cálculo no arranca, no se olvida el archivo ni se pide laminar de nuevo', async ({ page }) => {
  await openGood(page);
  await page.route(/worker/, (r) => r.abort());
  await page.reload();
  await expect(page.locator('#template-error')).toContainText('Recarga la página.');
  await expect(page.locator('#template-error')).not.toContainText('Lamina');
  await page.unroute(/worker/);
  await page.reload();
  await expect(page.locator('#result')).toBeVisible(); // el archivo sigue recordado
});

test('modo taller: al llegar a la última o la primera prueba el foco pasa al otro botón y la posición se anuncia', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openGood(page);
  await page.locator('#taller-open').click();
  await expect(page.locator('#taller-pos')).toHaveAttribute('role', 'status');
  await page.locator('#taller-next').focus();
  for (let i = 0; i < 6; i++) if (await page.locator('#taller-next').isEnabled()) await page.keyboard.press('Enter');
  await expect(page.locator('#taller-next')).toBeDisabled();
  await expect(page.locator('#taller-prev')).toBeFocused();
  for (let i = 0; i < 6; i++) if (await page.locator('#taller-prev').isEnabled()) await page.keyboard.press('Enter');
  await expect(page.locator('#taller-next')).toBeFocused();
});

test('vista previa sin acercar: las flechas desplazan la página en vez de no hacer nada', async ({ page }) => {
  await openGood(page);
  await page.locator('#pv-stage').focus();
  const y = await page.evaluate(() => scrollY);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y);
});

test('los selectores miden lo mismo que los campos (44 px), también en el motor de Safari', async ({ page }) => {
  await openGood(page);
  for (const id of ['#theme', '#tower-temp', '#refine-only']) expect((await page.locator(id).boundingBox())!.height, id).toBeGreaterThanOrEqual(43.5);
});

test('un toque en la vista previa marca la ficha y resalta lo tocado', async ({ page }) => {
  await openGood(page);
  await page.locator('#pv-stage').scrollIntoViewIfNeeded();
  const b = (await page.locator('#preview rect[data-el="r0-flow0"]').boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(page.locator('#pick-flow input').first()).toBeChecked();
  await expect(page.locator('#preview svg')).toHaveClass(/pv-hl/);
  await expect(page.locator('#preview [data-el="r0-flow0"].on').first()).toBeAttached();
});

test('en el móvil, «Elegir archivo» está en la primera pantalla', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('/');
  await expect(page.locator('label.pick')).toBeInViewport({ ratio: 1 });
});

test('dos pestañas: lo que marca una no borra la placa ni las marcas que guardó la otra', async ({ page, context }) => {
  await openGood(page);
  const first = (await store(page)).last.code as string;
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.locator('#result')).toBeVisible(); // el archivo recordado
  await expect(other.locator('#download')).toBeEnabled();
  await other.fill('#temps', '215, 210');
  await other.click('#generate');
  await expect(other.locator('#download')).toBeEnabled();
  const second = (await store(other)).last.code as string;
  expect(second).not.toBe(first);
  await other.locator('#pick-temps label').first().click();
  await page.locator('#pick-flow label').first().click();
  const h = (await store(page)).history as { last: { code: string }; picks?: { temps: number } }[];
  expect(h.map((e) => e.last.code)).toEqual([second, first]);
  expect(h[0].picks?.temps).toBe(0);
});

test('cambiar de idioma mientras se genera no vuelve a dejar descargar la placa anterior', async ({ page }) => {
  await slowRun(page);
  await openGood(page);
  await page.fill('#temps', '215, 210');
  await expect(page.locator('#download')).toBeDisabled();
  await page.click('#generate');
  await page.click('#lang');
  expect(await page.locator('#download').isDisabled()).toBe(true);
  expect(await page.locator('#legend').isDisabled()).toBe(true);
  await expect(page.locator('#download')).toBeEnabled(); // llega la placa nueva
  expect((await store(page)).last.temps).toEqual([215, 210]);
});

test('«Preparar afinado» mientras llega la primera placa: los campos acaban con los valores de la placa mostrada', async ({ page }) => {
  await slowRun(page);
  await openGood(page);
  await page.locator('#pick-temps label').first().click();
  await page.setInputFiles('#file', { ...synthetic, name: 'otro.gcode.3mf' });
  await expect(page.locator('#settings')).toBeVisible(); // la primera generación, en vuelo
  await page.click('#refine');
  await expect(page.locator('#refine-note')).toHaveText(/./);
  await expect(page.locator('#download')).toBeEnabled();
  const { last } = await store(page);
  await expect(page.locator('#temps')).toHaveValue(last.temps.join(', '));
});

test('abierta por su enlace en un navegador sin historial: al soltar su archivo, lo marcado sigue marcado', async ({ page }) => {
  await openGood(page);
  const { last } = await store(page);
  const link = encodeLink({ ...last, printer: 'BL-P001', material: 'PLA', k: 0.02 });
  await page.evaluate(() => new Promise((done) => (indexedDB.deleteDatabase('bfc').onsuccess = done)));
  await page.evaluate(() => localStorage.clear());
  await page.goto('about:blank');
  await page.goto(`/#${link}`);
  await expect(page.locator('#read-link')).toContainText(last.code);
  await page.locator('#pick-temps label').first().click();
  await page.locator('#pick-flow label').last().click();
  await page.setInputFiles('#file', synthetic);
  await expect(page.locator('#download')).toBeEnabled();
  await expect(page.locator('#read-link')).toHaveText(`Placa nº ${last.code}`); // la misma placa
  await expect(page.locator('#pick-temps input').first()).toBeChecked();
  await expect(page.locator('#pick-flow input').last()).toBeChecked();
  expect((await store(page)).history[0].picks.temps).toBe(0);
  await expect(page.locator('#values small').first()).toHaveText('nozzle_temperature'); // con el archivo, ya con nombres de ajuste
});

// Otro modelo de impresora; y el mismo modelo, tipo y boquilla, que solo el número distingue (otro perfil de filamento).
for (const [what, printer] of [['de otra impresora', 'O1D'], ['de la misma impresora con otro número', 'BL-P001']] as const)
  test(`abierta por su enlace, soltar un archivo ${what}: se avisa y la placa del enlace sigue en el paso 4`, async ({ page }) => {
    await comeBack(page, {});
    await page.goto('about:blank');
    await page.goto(`/#${encodeLink({ ...NEW, tests: ['flow'], printer, material: 'PLA', k: 0.02, nozzle: 0.4 })}`);
    await expect(page.locator('#read-link')).toContainText(NEW.code);
    await page.locator('#pick-flow label').first().click();
    await page.setInputFiles('#file', synthetic);
    await expect(page.locator('#download')).toBeEnabled();
    await expect(page.locator('#notes')).toContainText(`no da la placa nº ${NEW.code}`);
    await expect(page.locator('#read-link')).toContainText(NEW.code);
    await expect(page.locator('#pick-flow input').first()).toBeChecked();
    expect((await store(page)).last.code).toBe(NEW.code);
    // Descargar la del archivo ya es elegirla.
    await Promise.all([page.waitForEvent('download'), page.click('#download')]);
    await expect(page.locator('#read-link')).not.toContainText(NEW.code);
    await expect(page.locator('#notes')).not.toContainText(NEW.code);
  });

test('una placa de otro filamento abierta por su número sigue en el paso 4 al recargar', async ({ page }) => {
  await openGood(page);
  await page.evaluate((e) => {
    const s = JSON.parse(localStorage.getItem('bfc:v1')!);
    localStorage.setItem('bfc:v1', JSON.stringify({ ...s, history: [...s.history, { at: 1, last: e }] }));
  }, NEW);
  await page.reload();
  await expect(page.locator('#result')).toBeVisible();
  await page.click('#plates-box summary');
  await page.locator('#plates button').filter({ hasText: NEW.code }).click();
  await expect(page.locator('#read-link')).toHaveText(`Placa nº ${NEW.code}`);
  await page.locator('#pick-flow label').first().click();
  await page.reload();
  await expect(page.locator('#result')).toBeVisible(); // el archivo recordado, de otro filamento, ya generado
  await expect(page.locator('#read-link')).toHaveText(`Placa nº ${NEW.code}`);
  await expect(page.locator('#pick-flow input').first()).toBeChecked();
});

test('afinado guardado sin archivo: cambiar después la marca lo descarta, no se aplica el viejo', async ({ page }) => {
  await openGood(page);
  const before = await page.locator('#temps').inputValue();
  await page.evaluate(() => new Promise((done) => (indexedDB.deleteDatabase('bfc').onsuccess = done)));
  await page.reload();
  await page.locator('#pick-temps label').first().click();
  await page.click('#refine');
  await expect(page.locator('#refine-note')).toContainText('en este navegador');
  await page.locator('#pick-temps label').last().click();
  await expect(page.locator('#refine-note')).toBeHidden();
  expect((await store(page)).refine).toBeUndefined();
  await page.setInputFiles('#file', synthetic);
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#temps')).toHaveValue(before);
});

test('modo taller con una placa sin K: al cerrarlo, las fichas vuelven a su orden', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openGood(page);
  const order = () => page.locator('#read .picks > fieldset').evaluateAll((fs) => fs.map((f) => f.className));
  const before = await order();
  await box(page, 'pa').uncheck();
  await page.click('#generate');
  await expect(page.locator('#download')).toBeEnabled();
  await page.locator('#taller-open').click();
  await page.locator('#taller-close').click();
  await expect.poll(order).toEqual(before);
});

test('abierta por su enlace: los valores no nombran laminador ni ajustes, que el enlace no dice', async ({ page }) => {
  await comeBack(page, {});
  const link = encodeLink({ ...NEW, tests: ['flow'], printer: 'BL-P001', material: 'PLA', k: 0.02, nozzle: 0.4 });
  await page.goto(`/#${link}`);
  await expect(page.locator('#read-link')).toContainText(NEW.code);
  const where = page.locator('#read [data-i18n="where"]');
  await expect(where).not.toContainText('Bambu');
  await expect(where).not.toContainText('PrusaSlicer');
  await expect(page.locator('#values small')).not.toContainText(['filament_flow_ratio']);
  await expect(page.locator('#values')).not.toContainText('_');
});

test('dos pestañas: «Preparar afinado» en una no mezcla sus marcas con la placa que guardó la otra', async ({ page, context }) => {
  await openGood(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.locator('#result')).toBeVisible();
  await other.fill('#temps', '215, 210');
  await other.click('#generate');
  await expect(other.locator('#download')).toBeEnabled();
  const second = (await store(other)).last.code as string;
  await page.click('#refine');
  await expect(page.locator('#read-link')).toHaveText(`Placa nº ${second}`); // se vuelve a pintar con la guardada
  await expect(page.locator('#refine-note')).toBeHidden();
});

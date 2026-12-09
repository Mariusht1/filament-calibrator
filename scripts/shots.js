// Capturas de la web a escritorio y a 390 px. Uso: PREFIX=antes; sed "s/PREFIX/$PREFIX/" scripts/shots.js > shots/run.js; playwright-cli run-code --filename=shots/run.js
async (page) => {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  for (const [name, width, height] of [['escritorio', 1280, 900], ['movil', 390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:5173/');
    await page.screenshot({ path: `shots/PREFIX-${name}-1-inicio.png`, fullPage: true });
    await page.setInputFiles('#file', 'fixtures/private/usuario-3.gcode.3mf');
    await page.waitForSelector('#result:not([hidden])');
    await page.waitForTimeout(600); // deja terminar la animación de entrada
    await page.screenshot({ path: `shots/PREFIX-${name}-2-resultado.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 0) errors.push(`${name}: desbordamiento horizontal de ${overflow}px`);
  }
  return errors.length ? errors.join(' | ') : 'sin errores de consola ni desbordamiento';
}

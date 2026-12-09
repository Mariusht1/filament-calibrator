import { defineConfig, devices } from '@playwright/test';

// Pruebas end-to-end de la web (`npm run e2e`). Fuera de `npm run build` y de la CI: necesitan navegadores descargados
// (`npx playwright install chromium firefox webkit`).
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 3, // con 6 a la vez, WebKit tardó más de 30 s en abrir un contexto en este portátil
  reporter: 'list',
  // Holgura para máquinas cargadas: con el tope por defecto (5 s) fallaban por lentitud con varios navegadores a la vez.
  expect: { timeout: 15_000 },
  use: { baseURL: 'http://127.0.0.1:5195/' },
  // Sin reutilizar: con varios worktrees a la vez, un servidor ajeno en 5195 haría probar el código de otra rama.
  webServer: { command: 'npx vite --host 127.0.0.1 --port 5195 --strictPort', url: 'http://127.0.0.1:5195/', reuseExistingServer: false },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});

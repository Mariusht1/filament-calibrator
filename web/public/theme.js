// Tema claro u oscuro, puesto antes de pintar para que no parpadee: el elegido en la web y, sin elección, el del sistema.
// Script clásico y externo: la CSP no admite scripts en línea. Solo acepta 'light' o 'dark' (lo mismo que cleanStore en
// web/src/read.ts); cualquier otra cosa se ignora. main.ts aplica la misma regla al cambiar el tema o el del sistema.
var theme;
try {
  theme = JSON.parse(localStorage.getItem('bfc:v1') || '{}').theme;
} catch (e) {
  /* sin almacenamiento o dañado: el del sistema */
}
document.documentElement.dataset.theme =
  theme === 'light' || theme === 'dark' ? theme : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

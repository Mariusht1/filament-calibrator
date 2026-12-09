/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { configDefaults } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { englishPage } from './scripts/en-page.ts';

// Commit corto de lo que se compila (con «-dirty» si hay cambios sin commitear): va en el pie, en un comentario del G-code y en la hoja de lectura. Sin git, «dev».
const VERSION = (() => {
  try {
    return execSync('git describe --always --dirty', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'dev';
  } catch {
    return 'dev';
  }
})();

// Web estática: todo el cálculo ocurre en el navegador. `base: './'` para servirla desde cualquier ruta (GitHub Pages).
export default defineConfig({
  root: 'web',
  base: './',
  build: { outDir: '../dist', emptyOutDir: true },
  server: { port: 5173, strictPort: true },
  define: { __VERSION__: JSON.stringify(VERSION) },
  plugins: [
    { name: 'version', transformIndexHtml: (html) => html.replaceAll('__VERSION__', VERSION) },
    // /en/index.html: la misma página con los textos en inglés ya puestos, para buscadores y para quien no ejecuta JS.
    {
      name: 'en-page',
      apply: 'build',
      writeBundle(opts) {
        const dir = opts.dir!;
        mkdirSync(join(dir, 'en'), { recursive: true });
        writeFileSync(join(dir, 'en', 'index.html'), englishPage(readFileSync(join(dir, 'index.html'), 'utf8')));
      },
    },
  ],
  // Los tests generan placas enteras y los servidores de Cloudflare son 3-5 veces más lentos que un portátil: con el tope
  // por defecto (5 s) un test que aquí tarda 1,7 s tumbó la publicación. Un tope amplio solo evita falsos fallos por
  // lentitud; un test colgado de verdad sigue fallando.
  // Raíz de los tests: la carpeta de este archivo, no `web`, para que `vitest run` sin `--root .` los encuentre todos. El
  // exclude de '.*/**' es relativo a ella: salta las carpetas ocultas de la raíz (y las copias del repositorio que haya
  // dentro); dentro de un worktree, su raíz ya es el propio worktree y sus tests se ven.
  test: { root: fileURLToPath(new URL('.', import.meta.url)), exclude: [...configDefaults.exclude, '.*/**', 'e2e/**'], testTimeout: 120_000, hookTimeout: 120_000 },
});

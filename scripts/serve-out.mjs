// Servidor mínimo para revisar las vistas previas de out/ en el navegador (solo desarrollo).
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const root = join(import.meta.dirname, '..', 'out');
const types = { '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8', '.gcode': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8' };
const port = Number(process.env.PORT ?? 4173);

createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^[\\/]+/, '');
    if (path.includes('..')) throw new Error('ruta no válida');
    if (path === '') {
      const files = (await readdir(root)).filter((f) => f.endsWith('.svg'));
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<h1>Vistas previas</h1><ul>${files.map((f) => `<li><a href="/${f}">${f}</a></li>`).join('')}</ul>`);
      return;
    }
    const data = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('no encontrado');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));

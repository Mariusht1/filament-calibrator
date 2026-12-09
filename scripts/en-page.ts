// /en/index.html a partir de la página compilada en español: mismos archivos, textos en inglés ya puestos (para buscadores y
// sin JavaScript). Lo usa vite.config.ts al compilar. Si falta el inglés de algún texto, falla la compilación.
import { label, t } from '../web/src/i18n.ts';

export const SITE = 'https://filament-calibrator.pages.dev/';
const runtimeText = (key: string): string | undefined => {
  try {
    return t('en', key);
  } catch {
    return undefined; // t() falla con una clave que no existe
  }
};
const esc =(s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Sustituye una vez y falla si no está: un cambio en index.html no puede dejar la página inglesa a medias en silencio. */
function once(html: string, re: RegExp, to: string): string {
  if (!re.test(html)) throw new Error(`página en inglés: no se encuentra ${re}`);
  return html.replace(re, to);
}

export function englishPage(html: string): string {
  const total = html.match(/\bdata-i18n="/g)?.length ?? 0;
  let done = 0;
  // Los elementos con data-i18n solo llevan texto (applyLang los rellena con textContent).
  let out = html.replace(/(<([a-z][a-z0-9]*)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>)[^<]*(<\/\2>)/g, (_, open: string, _tag, key: string, close: string) => {
    // Algún texto del HTML solo tiene su inglés en los textos de ejecución (p. ej. noStorage).
    const text = label('en', 'bambu', key) ?? runtimeText(key);
    if (text === undefined) throw new Error(`página en inglés: falta el texto inglés de «${key}»`);
    done++;
    return open + esc(text) + close;
  });
  if (done !== total) throw new Error(`página en inglés: ${total - done} textos con data-i18n no son texto simple`);
  out = once(out, /<html lang="es">/, '<html lang="en">');
  out = once(out, /<title>[^<]*<\/title>/, `<title>${esc(t('en', 'doc'))}</title>`);
  out = once(out, /(<meta name="description" content=")[^"]*/, `$1${esc(t('en', 'metaDesc'))}`);
  out = once(out, /(<meta property="og:title" content=")[^"]*/, `$1${esc(t('en', 'doc'))}`);
  out = once(out, /(<meta property="og:description" content=")[^"]*/, `$1${esc(t('en', 'metaDesc'))}`);
  out = once(out, /(<meta property="og:url" content=")[^"]*/, `$1${SITE}en/`);
  out = once(out, /(<link rel="canonical" href=")[^"]*/, `$1${SITE}en/`);
  out = once(out, /<meta property="og:locale" content="es_ES" \/>\s*<meta property="og:locale:alternate" content="en_US" \/>/, '<meta property="og:locale" content="en_US" />\n    <meta property="og:locale:alternate" content="es_ES" />');
  // El botón de idioma, como lo deja setLang en inglés.
  out = once(out, /(<button type="button" id="lang" class="quiet" aria-label=")[^"]*(" lang=")[^"]*(">)[^<]*/, `$1${esc(t('en', 'switchLang'))}$2es$3${esc(t('en', 'other'))}`);
  // Una carpeta más abajo: los recursos compilados están en ../assets.
  out = out.replaceAll('="./assets/', '="../assets/');
  // El tema se aplica antes de pintar con un script de web/public, que se copia a la raíz.
  out = once(out, /<script src="\.\/theme\.js"><\/script>/, '<script src="../theme.js"></script>');
  return out;
}

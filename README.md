<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/banner-oscuro.svg">
  <img src="docs/img/banner-claro.svg" alt="Filament Calibrator: un filamento y una placa con las cinco pruebas" width="100%">
</picture>

# Filament Calibrator

**Español** · [English](README.en.md)

**Una impresión. Cinco ajustes de tu filamento.**

Temperatura · flujo · K (pressure advance) · caudal máximo · retracción

<p align="center">
<a href="LICENSE"><img src="https://img.shields.io/badge/licencia-AGPL--3.0--only-blue" alt="Licencia AGPL-3.0-only"></a>
<a href="#impresoras-y-laminadores"><img src="https://img.shields.io/badge/estado-experimental-orange" alt="Estado: experimental"></a>
<a href="https://filament-calibrator.pages.dev"><img src="https://img.shields.io/website?url=https%3A%2F%2Ffilament-calibrator.pages.dev&label=web&up_message=en%20l%C3%ADnea&down_message=ca%C3%ADda" alt="Estado de la web"></a>
</p>

<p align="center">
<a href="https://www.linkedin.com/in/mariomartinvera/"><img src="https://img.shields.io/badge/LinkedIn-0A66C2" alt="LinkedIn"></a>
<a href="mailto:mario.mv133@gmail.com"><img src="https://img.shields.io/badge/Correo-555555" alt="Correo"></a>
</p>

<p align="center">
<a href="https://buymeacoffee.com/mariusht1"><img src="docs/img/buymeacoffee.png" alt="Buy me a coffee" width="200"></a>
</p>

| [Abrir la web](https://filament-calibrator.pages.dev) | [Cómo se usa](#cómo-se-usa) | [Compatibilidad](#impresoras-y-laminadores) |
|:---:|:---:|:---:|

</div>


> [!WARNING]
> **Herramienta experimental y casi sin probar en impresora.** Genera G-code que mueve y calienta una máquina real: un G-code incorrecto puede dañar la impresora. Revisa la vista previa en tu laminador y no te vayas durante el inicio ni las primeras capas. Se ofrece sin garantía de ningún tipo.

---

## Índice

- [Qué es](#qué-es)
- [El recorrido](#el-recorrido)
- [Cómo se usa](#cómo-se-usa)
- [Las cinco pruebas](#las-cinco-pruebas)
- [La torre de retracción](#la-torre-de-retracción)
- [Impresoras y laminadores](#impresoras-y-laminadores)
- [Seguridad](#seguridad)
- [Privacidad](#privacidad)
- [Instalación y desarrollo](#instalación-y-desarrollo)
- [Arquitectura](#arquitectura)
- [Contribuir y reportar fallos](#contribuir-y-reportar-fallos)
- [Licencia y créditos](#licencia-y-créditos)
- [Autor](#autor)

---

## Qué es

Una web estática (y una línea de órdenes) que convierte un archivo laminado tuyo en una **placa de calibración** para tu impresora, tu boquilla y tu filamento. Es para quien quiere ajustar un perfil de filamento sin escribir G-code ni lanzar una calibración distinta para cada valor.

- **No hay nada que rellenar.** La impresora, la boquilla, el filamento y el inicio y el final de tu máquina salen del archivo. No hay perfiles empaquetados ni selector de modelo.
- **Se niega si no entiende el archivo.** Vuelve a expandir tus plantillas de inicio y fin y las compara línea a línea con las del archivo. Si no coinciden, no hay descarga.
- **Valida lo que genera.** Simula el cuerpo del G-code y bloquea la descarga si sale de la cama, choca, supera un límite conocido, descuadra la retracción o usa una orden que no sabe leer.
- **Todo ocurre en tu navegador.**

Especializada en Bambu Lab. Acepta también `.gcode` de texto, con el nivel de comprobación que indica [la tabla](#impresoras-y-laminadores).

---

## El recorrido

```mermaid
flowchart TD
    A["1 · Tu archivo laminado"] --> B{"¿Reproduce tu inicio y tu final?"}
    B -- "No" --> X["Se rechaza: no hay descarga"]
    B -- "Sí" --> C["2 · Placa generada"]
    C --> D{"¿Pasa el validador?"}
    D -- "No" --> Y["Descarga bloqueada"]
    D -- "Sí" --> E["3 · Revisar en el laminador e imprimir"]
    E --> F["4 · Leer: marcar lo mejor de cada prueba"]
    F --> G["5 · Ajustar tu perfil de filamento"]
    G -. "opcional" .-> H["Placa de afinado"]
    H -.-> E
```

---

## Cómo se usa

<p align="center"><img src="docs/img/web-inicio-es.webp" alt="Portada de la web: zona para soltar el archivo laminado y tres pasos para conseguirlo" width="760"></p>

1. **Lamina una pieza pequeña** (un cubo) con tu impresora, tu boquilla, tu placa y el filamento que vas a calibrar. En Bambu Studio: «Export plate sliced file» (`.gcode.3mf`).
2. **Suéltalo** en [filament-calibrator.pages.dev](https://filament-calibrator.pages.dev). La placa se genera sola con valores propuestos a partir de tu perfil.
3. **Ajusta si quieres**: temperaturas (una fila por valor), qué pruebas imprimir y sus rangos.
4. **Revisa la vista previa** y descarga. Ábrelo en tu laminador antes de enviarlo.
5. **Imprime.** En Bambu Lab, con «Calibración de dinámica de flujo» desmarcada y el timelapse desactivado.
6. **Lee el resultado**: marca lo que mejor haya salido y copia los valores a tu perfil de filamento. Si quieres, prepara una segunda placa de afinado.

Las capturas usan una plantilla de prueba inventada, no un archivo de una impresora real, y pueden no coincidir en todo con la web publicada.

<p align="center"><img src="docs/img/web-placa-es.webp" alt="Vista previa de la placa: cinco filas de temperatura con parches de flujo, chevrons de K y barras de caudal, la torre a la derecha y la vista lateral" width="560"></p>

---

## Las cinco pruebas

<p align="center"><img src="docs/img/placa.svg" alt="Animación: se construyen tres filas, cada una a una temperatura, con parches de flujo, chevrons de K y barras de caudal; al lado sube la torre de retracción" width="480"></p>

Cada fila es una temperatura (la fila 1, la más cercana al frente). Flujo, K, caudal y retracción se pueden activar por separado. En los dibujos, ✓ es lo que buscas y ✗ lo que descartas. Son esquemas: una impresión real es menos evidente.

### 1. Temperatura

<p align="center"><img src="docs/img/temperatura.svg" alt="Tres muestras: capas mal unidas (mal), capas uniformes (bien) e hilos (mal)" width="480"></p>

| ✗ Mala unión | ✓ Bien | ✗ Hilos |
|---|---|---|
| Las capas se separan | Buena superficie y unión entre capas | Cuelgan hilos |

Elige **la fila** que mejor haya salido. Su temperatura está rotulada a la izquierda.

### 2. Flujo

<p align="center"><img src="docs/img/flujo.svg" alt="Tres parches: huecos entre líneas (mal), cara lisa (bien) y crestas ásperas (mal)" width="480"></p>

| ✗ Huecos: falta material | ✓ Lisa | ✗ Crestas: sobra |
|---|---|---|

Pasa el dedo por la cara superior. La etiqueta de cada parche es el multiplicador ×100.

### 3. K (pressure advance)

<p align="center"><img src="docs/img/k.svg" alt="Tres esquinas: con bulto (mal), afilada (bien) y con hueco (mal)" width="480"></p>

| ✗ Bulto en la punta | ✓ Afilada | ✗ Hueco o redondeada |
|---|---|---|

Elige el chevron con la esquina más limpia. Las etiquetas son K ×1000. En Bambu Studio el valor se introduce en la impresora, en el perfil de dinámica de flujo de la ranura.

### 4. Caudal máximo

<p align="center"><img src="docs/img/caudal.svg" alt="Barras de izquierda a derecha con caudal creciente: se elige la última uniforme, antes de las que tienen huecos" width="480"></p>

De izquierda a derecha, busca **la última barra uniforme** antes de que aparezcan huecos o zonas mates. La web propone ese valor menos un 15 %. Si todas salen bien, la prueba no ha encontrado el límite: afina con caudales más altos.

### 5. Retracción

<p align="center"><img src="docs/img/retraccion.svg" alt="Torre con ocho bandas: hilos en las de abajo y arriba, y bandas limpias en el centro (ejemplo)" width="480"></p>

Busca la banda con **menos hilos** entre los dos pilares. Las bandas del dibujo son un ejemplo, no un resultado.

Con tus marcas, la web da los valores y el nombre interno de cada ajuste:

<p align="center"><img src="docs/img/web-lectura-es.webp" alt="Paso 4 de la web: fichas para marcar lo mejor de cada prueba y valores para el perfil de filamento" width="760"></p>

---

## La torre de retracción

<p align="center"><img src="docs/img/torre.svg" alt="Animación: la boquilla sube cruzando de un pilar al otro mientras se apilan ocho bandas, cada una con una retracción" width="480"></p>

- **Una sola torre**, a una de las temperaturas de la lista (por defecto, la primera), impresa después de todas las filas.
- Dos pilares de 8 × 8 mm sobre una base de 1 mm; **una banda de 4 mm por retracción**, de abajo arriba, separadas por una ranura.
- Por defecto, ocho bandas: de uno a ocho cuartos de la retracción de tu perfil (0,2 a 1,6 mm con 0,8 mm). Con capa de 0,2 mm mide 33 mm.
- La hoja de lectura da la altura Z de cada banda.

**Sin verificar en impresora:** que los pilares aguanten y que las bandas se distingan. La torre tampoco respeta las capas sin ventilador del perfil; no se sabe si afecta al agarre de la base (por ejemplo, en ABS o ASA). Detalle en [el diseño de la placa](docs/DISEÑO_PLACA.md).

---

## Impresoras y laminadores

Tres niveles que no se mezclan ([docs/VALIDACION.md](docs/VALIDACION.md)): **probado con tests**, **probado en laminador con archivo real** y **verificado en impresora**.

> [!IMPORTANT]
> La placa **actual** (con la torre única) no se ha impreso ni se ha abierto en un laminador. Lo que la tabla dice de laminador e impresora es de una versión anterior. Ningún valor medido con la placa está contrastado con otro método.

| Impresora o archivo | Tests | Reproduce un archivo real | Abierto en Bambu Studio | Impreso |
|---|---|---|---|---|
| Bambu Lab P1S (`.gcode.3mf`) | Sí | Sí | Sí (versión anterior) | Una placa de una versión anterior, sin incidentes; no demuestra que mida bien |
| Bambu Lab H2D (`.gcode.3mf`) | Sí | Sí | Sí (versión anterior) | Una placa de una versión anterior con la boquilla 1, sin problemas; no demuestra que mida bien. Boquilla 2: no |
| Otros modelos Bambu Lab | Solo núcleo y plantillas sintéticas | No | No | No |
| Prusa XL, una herramienta (`.gcode` de PrusaSlicer 2.x) | Sí | Sí (un archivo) | No aplica; sin abrir en PrusaSlicer | No |
| `.gcode` de PrusaSlicer 3.0 (leído en 3.0.0-alpha15) | Solo sintéticos | No | No | No |
| `.gcode` de texto de OrcaSlicer y Bambu Studio | Solo sintéticos | No | No | No |

Formatos admitidos: `.gcode.3mf` de Bambu Studio y OrcaSlicer, y `.gcode` de texto de PrusaSlicer (2.x, y 3.0 leído en 3.0.0-alpha15, solo con archivos sintéticos), OrcaSlicer y Bambu Studio. No se admite `.bgcode`. Se rechazan, entre otros: `.gcode` de texto con varias boquillas o filamentos, extrusión absoluta, camas no rectangulares, firmwares sin soporte e impresoras de cinta o de granza, y perfiles que empujan filamento de más al desretraer (`retract_restart_extra` distinto de 0).

### Cobertura de perfiles Bambu Lab

Generar una placa no dice nada sobre el laminador ni sobre la impresora: ninguna placa generada se ha abierto en Bambu Studio con esta versión ni se ha impreso.

> [!IMPORTANT]
> En una medición por lotes anterior, **258 placas retraían a una velocidad distinta de la que pide el filamento** (239 de TPU: 30 mm/s en vez de 10). Desde entonces la herramienta usa la de retracción y desretracción que pide el filamento, y el validador bloquea los movimientos más rápidos. Está **probado con tests**; la medición por lotes no se ha repetido y no se ha impreso. Con TPU, ve con cuidado: sin verificar en impresora. En OrcaSlicer y PrusaSlicer la regla se leyó solo en parte ([detalle](docs/INVESTIGACION.md), §13 quater: `SIN VERIFICAR`).

---

## Seguridad

- Un G-code incorrecto **puede dañar la impresora**. El validador reduce el riesgo; no lo elimina.
- El validador simula el cuerpo de la placa. El inicio y el final de tu máquina salen de tu plantilla y no se simulan paso a paso.
- Abre siempre el archivo en tu laminador, comprueba filamento y placa de impresión, y quédate delante al empezar, con la pausa a mano.
- Si la herramienta rechaza tu archivo, no genera nada. No edites el archivo para forzarla.

---

## Privacidad

- Tu archivo se procesa **en tu navegador**: no se sube a ningún servidor. Sin cuentas, sin nube de Bambu, sin credenciales.
- Para que puedas recargar la página, el archivo completo **se guarda en tu navegador hasta 30 días** (pasado el plazo, se borra la próxima vez que abras la web). Lo que eliges y marcas, y el historial de las últimas placas (hasta 20), también se guardan ahí y **no caducan solos**, salvo que el navegador los borre: Safari borra los datos de una web tras 7 días de uso sin visitarla ([WebKit](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)). «Olvidar mis datos» lo borra todo salvo el idioma y el tema: púlsalo en un equipo ajeno.
- La línea de órdenes trabaja solo con archivos locales.

---

## Instalación y desarrollo

Hace falta Node.js 22.18 o posterior (la línea de órdenes ejecuta TypeScript directamente); las ramas 23 y 25 no valen para los tests.

```sh
git clone https://github.com/Mariusht1/filament-calibrator.git
cd filament-calibrator
npm install
npm run dev        # http://127.0.0.1:5173
```

<details>
<summary><b>Órdenes de desarrollo</b></summary>

| Orden | Qué hace |
|---|---|
| `npm test` | Tests (Vitest) |
| `npm run typecheck` | Comprobación de tipos |
| `npm run build` | Tipos, tests y web estática en `dist/` |
| `npm run e2e` | Pruebas en navegador; antes, `npx playwright install chromium firefox webkit` |
| `npm run check:private` | Solo mantenimiento: exige archivos reales concretos en `fixtures/private/`, que no se publican |

</details>

### Línea de órdenes

Existe además un modo genérico (`--printer`, `--material`) con datos provisionales, solo para desarrollo. **Su salida no debe imprimirse en una Bambu Lab.**

<details>
<summary><b>Ejemplos de la línea de órdenes</b></summary>

```sh
# Desde un archivo laminado tuyo
node cli/calib.ts --template pieza.gcode.3mf -o placa.gcode.3mf --svg vista.svg --legend hoja.md

# Solo la torre de retracción
node cli/calib.ts --template pieza.gcode.3mf --tests retract --temps 230,220,210 --tower-temp 230 -o torre.gcode.3mf

# Todas las opciones
node cli/calib.ts --help
```

</details>

---

## Arquitectura

<details>
<summary><b>Recorrido interno y carpetas</b></summary>

```
archivo laminado ─> lectura ─> autocomprobación ─> generador ─> validador ─> descarga
                              (si falla, para)                 (si falla, bloquea)
```

| Carpeta | Contenido |
|---|---|
| `core/` | Generador, intérprete de plantillas, validador y empaquetado. TypeScript sin DOM, común a la web y la línea de órdenes |
| `web/` | Interfaz (Vite, sin framework). Decisiones en [DESIGN.md](DESIGN.md) |
| `cli/` | Línea de órdenes |
| `docs/` | [Diseño de la placa](docs/DISEÑO_PLACA.md), [investigación](docs/INVESTIGACION.md), [fuentes](docs/FUENTES.md), [validación](docs/VALIDACION.md), [pendiente](docs/PENDIENTE.md) |

</details>

---

## Contribuir y reportar fallos

Abre una [incidencia](https://github.com/Mariusht1/filament-calibrator/issues) con la impresora, la boquilla, el filamento, el laminador y su versión, y el mensaje exacto.

Un archivo que reproduzca el fallo ayuda mucho, pero **sin datos personales**: un archivo laminado puede llevar nombres de perfiles y de piezas, miniaturas y ajustes tuyos. Lamina un cubo nuevo con perfiles de fábrica y revisa su contenido antes de adjuntarlo (un `.gcode.3mf` es un ZIP). Si dudas, no lo publiques: escribe por correo.

Contar una impresión real (con fotos) es la aportación más útil. Para código: `npm run build` en verde, y ningún dato de impresora o laminador sin su fuente anotada en `docs/`; lo no comprobado se marca `SIN VERIFICAR`.

---

## Licencia y créditos

Copyright (C) 2026 Mario Martin. Software libre bajo [GNU AGPL v3](LICENSE) (AGPL-3.0-only), sin garantía de ningún tipo. El botón y la taza de Buy Me a Coffee (`docs/img/buymeacoffee.png`, `web/src/bmc-cup.svg`) son marca de su titular, quedan fuera de la AGPL y se usan según sus términos.

- Dependencias: fflate, js-md5 y qrcode-generator (MIT).
- Desarrollo: Vite, Vitest, fast-check y @types/node (MIT); TypeScript y Playwright (Apache-2.0).
- Fuentes consultadas ([docs/FUENTES.md](docs/FUENTES.md)): el código de [Bambu Studio](https://github.com/bambulab/BambuStudio), [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) y [PrusaSlicer](https://github.com/prusa3d/PrusaSlicer), y las guías de calibración de OrcaSlicer y de [Ellis](https://ellis3dp.com/Print-Tuning-Guide/).

Proyecto independiente, no afiliado a Bambu Lab ni a Prusa Research. Los nombres de marca solo indican compatibilidad.

---

## Autor

**Mario Martin** · [mario.mv133@gmail.com](mailto:mario.mv133@gmail.com)

---

<div align="center">

<a href="https://buymeacoffee.com/mariusht1"><img src="docs/img/buymeacoffee.png" alt="Buy me a coffee" width="160"></a>

Herramienta experimental, sin garantía. Hecha por Mario Martin.

[Abrir la web](https://filament-calibrator.pages.dev) · [Incidencias](https://github.com/Mariusht1/filament-calibrator/issues) · [Volver arriba](#filament-calibrator)

</div>

# Fuentes

Todas las fuentes se consultaron el **29-11-2026**. Cada dato de `INVESTIGACION.md` remite a una de estas claves.
Los números de línea de GitHub corresponden al commit indicado; en ramas vivas pueden moverse.

## Código (fuente primaria)

| Clave | Fuente | Revisión |
|---|---|---|
| **BS** | Bambu Studio — <https://github.com/bambulab/BambuStudio/tree/23a33758933e712c6041e1f8f135f7d6b50004aa> | master, commit `23a3375` (24-11-2026), `SLIC3R_VERSION "02.09.02.62"` |
| **BS-2273** | Bambu Studio — <https://github.com/bambulab/BambuStudio/tree/2273faba1db5df289d62bb06884547c632bb9768> | master, commit `2273fab`, `SLIC3R_VERSION "02.09.02.62"`; clonado el 8-12-2026 para el reparto de boquillas (`INVESTIGACION.md` §13 ter) y lo que ven las plantillas (§13 quinquies) |
| **BS-65** | Bambu Studio — <https://github.com/bambulab/BambuStudio/tree/7aff212e8ab491fb29065973e65de5e5fe0918b8> | etiqueta `v02.09.02.65` = `7aff212` (7-12-2026, rama `release/20261207`, publicada el 8-12-2026); es la versión de la app instalada desde el 8-12-2026. Frente a `2273fab` cambian 5 archivos; ninguno toca lo leído aquí (auditoría del 9-12-2026) |
| **OR** | OrcaSlicer — <https://github.com/SoftFever/OrcaSlicer/tree/d2f99d04c29a467e8626d9fbbb0d0cc1b42f8f53> | main, commit `d2f99d0` (29-11-2026) |
| **BX** | bambox (terceros) — <https://github.com/estampo/bambox/tree/e15c976d7e52247d0c8ddf7d017bd940fe56456a>, <https://pypi.org/project/bambox/> | 0.6.3 |
| **ELLIS-JS** | Generador de patrón de PA de Ellis — <https://ellis3dp.com/Pressure_Linear_Advance_Tool/javascript/pressure_linear_advance.js> | GPL-3.0-or-later |

Archivos de BS leídos: `src/libslic3r/Format/bbs_3mf.cpp`, `bbs_3mf.hpp`, `src/libslic3r/GCode.cpp`, `src/libslic3r/GCodeWriter.cpp`, `src/libslic3r/GCode/GCodeProcessor.cpp`, `src/libslic3r/GCode/ThumbnailData.hpp`, `src/libslic3r/Config.cpp`, `src/libslic3r/Preset.cpp`, `src/libslic3r/PresetBundle.cpp`, `src/libslic3r/PrintConfig.cpp`, `src/libslic3r/Calib.cpp`, `src/libslic3r/utils.cpp`, `src/BambuStudio.cpp`, `src/slic3r/GUI/Plater.cpp`, `src/slic3r/GUI/PartPlate.cpp`, `src/slic3r/GUI/SelectMachine.cpp`, `src/slic3r/GUI/Jobs/PrintJob.cpp`, `PrintJob.hpp`, `src/slic3r/GUI/CalibrationWizardPresetPage.cpp`, `src/slic3r/GUI/CreatePresetsDialog.cpp`, `src/slic3r/Utils/CalibUtils.cpp`, `src/slic3r/Utils/bambu_networking.hpp`, `LICENSE`, `README.md`.

Archivos de OR leídos: `src/libslic3r/GCodeWriter.cpp`, `src/libslic3r/GCode.cpp`, `src/libslic3r/calib.cpp`, `calib.hpp`, `src/libslic3r/Format/bbs_3mf.cpp`, `src/libslic3r/PresetBundle.cpp`, `src/libslic3r/PrintConfig.cpp`, `src/slic3r/GUI/Plater.cpp`, `src/slic3r/GUI/calib_dlg.cpp`, `src/OrcaSlicer.cpp`, `LICENSE.txt`, `README.md`, `resources/calib/`.

Límites de la X1E (`C13`), de BS-2273 `resources/printers/C13.json` (leído el 9-12-2026): `nozzle_temp_range` [0, 320] en la línea 16; `bed_temperature_limit` 110 y `nozzle_max_temperature` 320 en las líneas 52-53. Es un dato del programa, no una ficha de especificaciones; no se ha leído el código que consume esas claves. Caudal máximo: sin fuente. Uso: `OFFICIAL_LIMITS` en `core/src/bambu/assemble.ts` (`INVESTIGACION.md` §5.4).

Límites de P1S, P1P, X1, P3C, P2S y X2D, de BS-2273 `resources/printers/<id>.json` (leído el 9-12-2026). Son un dato del programa, no una ficha de especificaciones:
- P1S (`C12.json`): `nozzle_temp_range` [0, 300] en la línea 11; `bed_temperature_limit` 100 en la 45.
- P1P (`C11.json`): `nozzle_temp_range` [0, 300] en la 11; `bed_temperature_limit` 100 en la 44.
- X1 (`BL-P002.json`): `nozzle_temp_range` [0, 300] en la 16; ninguna clave de cama, así que la cama queda **SIN VERIFICAR**. `OFFICIAL_LIMITS` usa 110 °C por prudencia (decisión del usuario, 28-12-2026): es la del X1 Carbon a 220 V, no un dato del X1; el texto de su página dice 120 °C (`INVESTIGACION.md` §5.4).
- P3C (`N11.json`): `nozzle_temp_range` [0, 300] en la 18; `bed_temp_range` [0, 110] en la 25.
- P2S (`N7.json`): `nozzle_temp_range` [0, 300] en la 17; `bed_temp_range` [0, 110] en la 22.
- X2D (`N6.json`): `nozzle_temp_range` [0, 300] en la 19; `bed_temp_range` [0, 120] en la 24.

No se ha leído el código que consume esas claves. Caudal máximo de los seis: sin fuente (`null`).

Ficha oficial del X1 Carbon, <https://public-cdn.bambulab.com/store/bambulab-X1-carbon-tech-specs.pdf> (leída el 27-12-2026): boquilla 300 °C; cama 110 °C a 220 V y 120 °C a 110 V; caudal 32 mm³/s (ABS a 280 °C, pared simple). El archivo laminado no dice el voltaje: `OFFICIAL_LIMITS` usa 110 °C, el menor (decisión del usuario).

Ficha oficial del H2D, <https://store.bblcdn.com/4731f4c55a/e8f62a86f5f24c42a764d3d528303526/TDS.pdf> (leída el 28-12-2026): boquilla 350 °C; cama 120 °C; caudal 40 mm³/s con el hotend estándar y 65 mm³/s con el «High Flow» opcional (los dos con ABS a 280 °C, pared simple). No dice con qué diámetro de boquilla. Uso: `OFFICIAL_LIMITS` y `HIGH_FLOW`, este solo si `nozzle_volume_type` de la boquilla que imprime es «High Flow».

Caudales máximos de A1 y A1 mini (28 mm³/s) en `OFFICIAL_LIMITS`: **SIN VERIFICAR**. No consta qué ficha los da, y la tabla de `INVESTIGACION.md` §5.4 no los recoge. Se mantienen porque recortar el caudal es el lado seguro.

Nombre de fábrica (`printer_model`) → `printer_model_id`, para la ruta de `.gcode` de texto (`MODEL_IDS` en `core/src/bambu/assemble.ts`), de BS-2273 `resources/profiles/BBL/machine/<nombre>.json` (leído el 9-12-2026), claves `name` y `model_id`: `Bambu Lab X1 Carbon.json:3,12` (`BL-P001`), `Bambu Lab A1 mini.json:3,14` (`N1`), `Bambu Lab A1.json:3,13` (`N2S`), `Bambu Lab H2D.json:3,14` (`O1D`), `Bambu Lab X1E.json:3,12` (`C13`), `Bambu Lab P1S.json:3,12` (`C12`), `Bambu Lab P1P.json:3,13` (`C11`), `Bambu Lab X1.json:3,12` (`BL-P002`), `Bambu Lab P3C.json:3,14` (`N11`), `Bambu Lab P2S.json:3,14` (`N7`), `Bambu Lab X2D.json:3,15` (`N6`). Los perfiles de boquilla de cada modelo (`<nombre> 0.4 nozzle.json`) llevan ese mismo `printer_model`. Solo las filas de `OFFICIAL_LIMITS`.

Extrusión volumétrica de PrusaSlicer (`use_volumetric_e`), de PrusaSlicer etiqueta `version_2.9.7` de GitHub (copia descargada; su commit no se ha comprobado), leído el 9-12-2026: `src/libslic3r/PrintConfig.cpp:3809-3818` (con la opción activa, la E sale en mm³ y la ayuda propone `M200 D[filament_diameter_0]` en el inicio) y `src/libslic3r/Extruder.cpp:25-31` (sin ella, la E se divide por la sección del filamento). Uso: `loadPrusaTemplate` rechaza el archivo si la clave no es 0 o falta.

### Lectura de OrcaSlicer para la ruta de `.gcode` de texto (2-12-2026)

Descargado de GitHub (`raw.githubusercontent.com`) al commit `d2f99d0` de OR y al `cf1945fdbc` de BS (este solo para `PrintConfig.cpp`): `src/libslic3r/GCode.cpp`, `GCodeWriter.cpp`, `GCode/GCodeProcessor.cpp`, `Config.cpp`, `Config.hpp`, `PrintConfig.cpp`, `PrintConfig.hpp`. Líneas citadas, de ese commit (las del diseño previo iban unas 13 desplazadas):

- Bloque de configuración antes del cuerpo solo con impresora de proveedor Bambu: `GCode.cpp:4343-4353`; después del cuerpo si no: `:4952-4968`; `gcode_skip_config_block` en `:3437`.
- Cabecera `HEADER_BLOCK`, `; filament_density:`, `; max_z_height:`, `; filament:`: `GCode.cpp:4273-4330`. Con miniatura BTT_TFT no se escribe cabecera: `:4266-4272`; `file_start_gcode` va antes: `:4263-4264`. `MAXIMUM_EXTRUDER_NUMBER = 64`: `libslic3r.h:70` de OrcaSlicer `8f7fe7b` (leído en la auditoría del 9-12-2026).
- Marca de capa `;LAYER_CHANGE` y `; Z_HEIGHT:`/`;Z:` según el proveedor: `GCode.cpp:6726-6729`. Los conjuntos de marcas (`; CHANGE_LAYER`, `; FEATURE:`, `; LINE_WIDTH:` con proveedor Bambu; `;LAYER_CHANGE`, `;TYPE:`, `;WIDTH:` sin él): `GCodeProcessor.cpp:100-150`. La disposición A (proveedor Bambu, también en Orca) usa el primer conjunto y la B el compatible; no hay un tercer estilo.
- Orden del inicio: plantilla de inicio de máquina (`GCode.cpp:4439-4448`) y después `preamble()` (`:4527`), que escribe `M82` o `M83` según `use_relative_e_distances` (`GCodeWriter.cpp:281-305`; clave definida en `PrintConfig.cpp:8857`). Por eso el M82 se busca en todo lo copiado y no solo en el inicio.
- `before_layer_change_gcode` con `layer_num = m_layer_index + 1` y `layer_change_gcode` con `m_layer_index` ya incrementado: `GCode.cpp:6741-6792`, sin saltarse la primera capa.
- Fin: ventilador, `;TYPE:Custom`, `filament_end_gcode`, `machine_end_gcode`: `GCode.cpp:4867-4930`.
- Serialización del bloque: vectores numéricos con coma, vectores de cadenas con `;` y comillas solo si hace falta, cadenas sueltas sin comillas con `\n`: `Config.hpp:837-1230`, `Config.cpp:76-190` (`escape_string_cstyle`, `escape_strings_cstyle`); claves excluidas del volcado (secretos de `print_host`): `GCode.cpp:8336-8430`.
- Tablas de tipos de opciones generadas con `scripts/gen-option-types.mjs` a partir de `PrintConfig.cpp` (OR y BS), `core/src/orcaOptions.ts`. Las opciones registradas fuera de `this->add("clave", coTipo` (salvo el bucle por eje `machine_max_*`) quedan como escalares: SIN VERIFICAR cuántas hay.
- Temperatura de cama por placa: `PrintConfig.hpp:764-785` (`get_bed_temp_key`; añade `Textured Cool Plate`).
- Rutina que estima M73: `GCodeProcessor.cpp:1218-1300` (`M73 P R`); `M73 Q S` solo en modo silencioso.

## Perfiles instalados en local (fuente primaria)

| Clave | Ruta | Versión |
|---|---|---|
| **BS-LOCAL** | `C:\Program Files\Bambu Studio\resources\profiles\BBL\` | `BBL.json` `02.09.00.74`; exe `02.09.01.70` |
| **BS-ACTIVO** | `%APPDATA%\BambuStudio\system\BBL\` (copia que usa la aplicación, actualizada el 24-11-2026) | `BBL.json` `02.09.00.83` |
| **ORCA-LOCAL** | `C:\Program Files\OrcaSlicer\resources\profiles\BBL\` | `BBL.json` `02.01.00.10` |
| **BS-CALIB** | `C:\Program Files\Bambu Studio\resources\calib\` | — |
| **USUARIO** | `%APPDATA%\BambuStudio\user\<id>\` y `BambuStudio.conf` (solo claves no sensibles) | — |

> Las tablas de `INVESTIGACION.md` se extrajeron de **BS-LOCAL** (02.09.00.74). La base de datos de la fase 3 se generará desde **BS-ACTIVO** (02.09.00.83) y registrará la versión.

## Documentación oficial de Bambu Lab

| Clave | URL |
|---|---|
| **WIKI-PA** | <https://wiki.bambulab.com/en/software/bambu-studio/calibration_pa> |
| **WIKI-PLATES** | <https://wiki.bambulab.com/en/filament-acc/acc/plates> |
| **WIKI-SUPERTACK** | <https://wiki.bambulab.com/en/filament-acc/acc/bambu-cool-plate-supertack> |
| **WIKI-MAT** | <https://wiki.bambulab.com/en/general/filament-guide-material-table> |
| **WIKI-QUICK** | <https://wiki.bambulab.com/en/software/bambu-studio/studio-quick-start> |
| **WIKI-PRINT** | <https://wiki.bambulab.com/en/x1/manual/print-from-bambu-studio> |
| **WIKI-CONNECT** | <https://wiki.bambulab.com/en/software/bambu-connect>, <https://wiki.bambulab.com/en/software/third-party-integration> |
| **WIKI-CLI** | <https://github.com/bambulab/BambuStudio/wiki/Command-Line-Usage> (editada 31-03-2026) |
| **BLOG-AGPL** | <https://blog.bambulab.com/agpl-compliance-of-bambu-studio> (02-12-2022) |
| **BLOG-CLOUD** | <https://blog.bambulab.com/setting-the-record-straight-on-cloud-access-and-community/> (07-05-2026) |

Fichas técnicas: <https://bambulab.com/en/h2d/tech-specs>, <https://bambulab.com/en/h2d-pro/tech-specs>, <https://bambulab.com/en/h2s/tech-specs>, <https://bambulab.com/en/h2c/specs>, <https://bambulab.com/en/x2d/specs>, <https://bambulab.com/en/h3c/specs>, <https://bambulab.com/en/p3c/specs>, <https://bambulab.com/en/p2s/specs>, <https://bambulab.com/en/a2l/specs>, <https://bambulab.com/en/a1/tech-specs>, <https://bambulab.com/en/a1-mini/tech-specs>, <https://bambulab.com/en/x1>, <https://bambulab.com/en/x1e>, <https://bambulab.com/en/p1>.

## Otras

| Clave | URL |
|---|---|
| **ORCA-WIKI-PA** | <https://www.orcaslicer.com/wiki/calibration/pressure_advance_calib.html> |
| **ORCA-WIKI-FLOW** | <https://www.orcaslicer.com/wiki/calibration/flow_ratio_calib.html> |
| **ORCA-WIKI-VOL** | <https://www.orcaslicer.com/wiki/calibration/volumetric_speed_calib.html> |
| **ORCA-WIKI-RETR** | <https://www.orcaslicer.com/wiki/calibration/retraction_calib.html> |
| **ORCA-WIKI-GUIDE** | <https://www.orcaslicer.com/wiki/guides/calibration_guide.html> |
| **ELLIS-PA** | <https://ellis3dp.com/Print-Tuning-Guide/articles/pressure_linear_advance/pattern_method.html> |
| **ELLIS-EM** | <https://ellis3dp.com/Print-Tuning-Guide/articles/extrusion_multiplier.html> |
| **ELLIS-RETR** | <https://ellis3dp.com/Print-Tuning-Guide/articles/retraction.html> |
| **WEBKIT-ITP** | <https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/> (24-3-2020, leído el 9-12-2026): desde Safari 13.1 e iOS/iPadOS 13.4, IndexedDB, LocalStorage y el resto del almacenamiento escribible por script de un sitio se borran tras siete días de uso de Safari sin interacción con él; una web añadida a la pantalla de inicio lleva su propia cuenta. Respalda el aviso del pie y del README sobre lo guardado en el navegador. Sin probar en un Safari real. |
| **CF-PAGES-404** | <https://developers.cloudflare.com/pages/configuration/serving-pages/> (leído el 9-12-2026): un `404.html` es la página de «no encontrado»; si no hay ni el recurso ni un `404.html`, Pages sirve el `index.html` de la raíz. Respalda `web/public/404.html`. SIN VERIFICAR en la web publicada hasta publicar (comprobar que `/assets/<inexistente>` da 404). |
| **BLAPI** (terceros) | <https://github.com/BambuTools/bambulabs_api/blob/c34af6d7b0e1ee24c4a54003913e3570d8635931/bambulabs_api/mqtt_client.py#L492-L514> |
| **AGPL** | Texto de la licencia del proyecto (hasta el 30-11-2026 y de nuevo desde el 01-12-2026): GNU AGPL v3, 19-11-2007, tal como lo sirve la API de licencias de GitHub (`licenses/agpl-3.0`), leído el 01-12-2026 |

## M109 al enfriar (leído el 02-12-2026)

| Firmware | Fuente | Qué dice | Uso |
|---|---|---|---|
| Marlin | <https://marlinfw.org/docs/gcode/M109.html> | `S` espera «solo al calentar»; `R` espera también a que baje | `M109 R` en marlin y marlin2 |
| Prusa | <https://help.prusa3d.com/article/list-of-supported-g-code-commands_112173> | S y R se tratan igual y esperan al enfriar y al calentar; un comentario de lector dice que el código real sigue a Marlin (S no espera al enfriar). Contradicción sin resolver | `M109 R` en prusa: vale en ambas lecturas |
| Klipper | <https://www.klipper3d.org/G-Codes.html> | M109 «siempre espera a que la temperatura se asiente»; no lista R. Sin mención explícita del enfriar | Se deja `M109 S` (la espera al enfriar queda SIN VERIFICAR). Según la auditoría (Klipper `f7e0207`, `klippy/extras/heaters.py:181-182` y `:232-235`, no leído aquí) solo lee S: `M109 R` dejaría el objetivo en 0 |
| RRF | Duet3D/RepRapFirmware, etiqueta 3.7.1 = `197a393` (leído el 9-12-2026): `src/GCodes/GCodes2.cpp:1922-1931` y `src/Heating/Heat.cpp:641-661` | `R` fija la temperatura y activa la espera al enfriar; `S` la fija y la quita: con la boquilla por encima del objetivo, `M109 S` no espera. Que sea igual en las versiones de 1.18.2 a 3.7.0 lo dice la auditoría (SIN VERIFICAR) | `M109 R` en rrf |
| Bambu | sin fuente | | Se deja `M109 S`, SIN VERIFICAR |

## Rechazos de máquinas no admitidas (leído el 02-12-2026)

Origen de `unsupportedMachine` (`core/src/flavor.ts`) y de su uso en `core/src/bambu/assemble.ts` y `core/src/prusa.ts`.

| Rechazo | Fuente leída | Qué dice | Estado |
|---|---|---|---|
| `belt_printer` | OrcaSlicer, `src/libslic3r/PrintConfig.cpp` en `main` (commit `f11840579d474fb5d91eb7569a08459fbdcb67b5`, líneas 7940-7946): <https://raw.githubusercontent.com/SoftFever/OrcaSlicer/f11840579d474fb5d91eb7569a08459fbdcb67b5/src/libslic3r/PrintConfig.cpp> | Opción `coBool`, «Enable belt printing»: la cama es una cinta inclinada (típicamente 45°) y el laminador transforma las coordenadas | Leído. Que Bambu Studio la escriba en sus 3mf: SIN VERIFICAR |
| `pellet_modded_printer` | La misma, líneas 4910-4914 | `coBool`, «Enable this option if your printer uses pellets instead of filaments» | Leído |
| Valores `true` o `1` | La misma: ambas son `coBool` (en el volcado de config un booleano sale como `1`/`0`; JSON de 3mf como `"1"`, `"true"` o `true`) | Se aceptan `1` y `true` (también como JSON booleano) | Que Orca/Bambu escriba `true` en algún archivo: SIN VERIFICAR; se acepta de más porque un rechazo es seguro |
| Cocoa Press | PrusaSlicer 2.9.3, `resources/profiles/CocoaPress.ini` (tag `version_2.9.3`, objeto de etiqueta `47f1de17d5f1e8096d12b972e051885f08ed6bb6`, commit `f1776c0`): <https://raw.githubusercontent.com/prusa3d/PrusaSlicer/version_2.9.3/resources/profiles/CocoaPress.ini> | `config_version = 2.1.0` (:9); `printer_notes = PRINTER_VENDOR_COCOA_PRESS\nPRINTER_MODEL_MINICHEF\nPRINTER_MATERIAL_PASTE\nNO_TEMPLATES` (:598, también :34); `gcode_flavor = marlin2` (:599) | Leído en 2.9.3; el archivo es idéntico en `version_2.9.7` (`450d70d`, comparación por hash de objeto en la auditoría del 9-12-2026) |
| Dremel | Rama `docs-analisis`, `docs/firmwares/marcas-de-reventa.md` (línea 75 y sección «Dremel 3D20 / 3D40 / 3D45»), que cita el «Dremel GCode Protocol.docx» de <https://github.com/dremel-digilab/dremel-digilab-3d45> | «`M900` es brillo del LED» en Dremel (en Marlin es Linear Advance) | Fuente primaria leída en la auditoría del 9-12-2026: `dremel-digilab/dremel-digilab-3d45`, `main` `1259f05` (16-7-2023), «Dremel GCode Protocol.docx», entradas «M900- Set LED brightness» (parámetro T de 0 a 5) y «M901- Query version number». SIN VERIFICAR en impresora: describe órdenes con prefijo «~» y no dice qué hace la máquina con «M900 K» dentro de un archivo de impresión. Se rechaza por prudencia |

## Código QR (leído el 03-12-2026)

- **qrcode-generator** 2.0.4, de Kazuhiko Arase, MIT (`npm view qrcode-generator@2.0.4`: `license = 'MIT'`; <https://github.com/kazuhikoarase/qrcode-generator>). Leído en `node_modules/qrcode-generator/dist/`: `qrcode.d.ts` (API: `qrcode(tipo, corrección)`, `addData(texto, modo)`, `make`, `getModuleCount`, `isDark`) y `qrcode.mjs` (sin `document` ni `window`: funciona sin DOM; `addData` admite varios segmentos con modos distintos; alfabeto del modo `Alphanumeric`: 0-9, A-Z, espacio y `$ % * + - . / :`).
- El enlace usa solo ese alfabeto, salvo el «#», que va en un segmento de modo byte (`core/src/qr.ts`).
- Zona de silencio de 4 módulos: la que se cita habitualmente para la norma ISO/IEC 18004. La norma no se ha leído: SIN VERIFICAR.
- El QR impreso en la placa no se pudo leer con el móvil (observación del usuario sobre su placa impresa en la H2D, 8-12-2026, `VALIDACION.md`): se quitó de la placa. Queda el de la pantalla y el de la hoja en papel.

## Apagar el ventilador en la ruta de `.gcode` de texto (9-12-2026)

Bambu Studio apaga el ventilador de pieza con «M106 S0» en todos los dialectos salvo MakerWare y Sailfish (BS-2273, `src/libslic3r/GCodeWriter.cpp:982-994`, leído). Lo mismo en OrcaSlicer `8f7fe7b`, `src/libslic3r/GCodeWriter.cpp:1566-1575`, y en la configuración de Klipper de la BLOCKS RF50 (`BlocksTechnology/RF50-Klipper` `9bf8761`, sin `[fan]` ni macro M107: Klipper descarta el M107 sin aviso): **SIN VERIFICAR**, citado por la auditoría y no leído aquí. Uso: el ventilador de la ruta de texto (`core/src/orca.ts`) apaga con «M106 S0»; la de PrusaSlicer sigue con M107, que según la auditoría es lo que escribe ese laminador (SIN VERIFICAR).

## Ventilador auxiliar por capa (leído el 9-12-2026)

| Fuente | Qué se toma |
|---|---|
| BS-2273, `src/libslic3r/GCode/GCodeEditor.cpp:360-375` (`calc_aux_fan_speed`) | Por debajo de `close_additional_fan_first_x_layers` capas (`layer_id` desde 0), la velocidad `first_x_layer_fan_speed`; después, `additional_cooling_fan_speed`. La rampa hasta `additional_fan_full_speed_layer` solo actúa si `layer_id + 1 < capa plena` y capa plena > cerradas (`:369`), es decir, nunca si capa plena <= cerradas + 1 |
| BS-2273, `GCodeEditor.cpp:470-503` | Cada ventilador lee sus claves (`optional_…` para el P10 con control independiente); sin control independiente copia la velocidad del primero (`:495`). Solo se escribe cuando cambia |
| BS-2273, `src/libslic3r/GCodeWriter.cpp:1023-1028` | `M106 P<n> S<int(255 × velocidad / 100)>` |
| BS-2273, `src/libslic3r/PrintConfig.cpp:2728-2795` | Las capas cerradas y la capa plena son enteras (`coInts`); las velocidades de las capas cerradas, `coFloats` |
| BS-2273, `resources/profiles/BBL/**/*.json` (recuento) | Capa plena: `2` en 14 perfiles y `0` en 1; capas cerradas: `1` en 8 y `3` en 1; `first_x_layer_fan_speed`: `40` en 275 y `0` en 228 |

Uso: `auxFanOf` en `core/src/bambu/assemble.ts`. Se emite solo lo exacto: velocidad 0 en las capas cerradas y rampa sin efecto; lo demás (rampa que actúa, velocidad propia en las capas cerradas) no se emite y se avisa con `aux-fan`. Cada fila y la torre empiezan en la cama, así que su capa cuenta desde 0 como `layer_id`. Contrastado con un laminado real de P3C con PETG HF (3 capas cerradas, 10 %): el original y la placa encienden `M106 P2 S25` y `M106 P10 S25` tras el cuarto `; CHANGE_LAYER`. SIN VERIFICAR en impresora.

## Tiempo mínimo de capa de la torre (leído el 08-12-2026)

| Fuente | Qué se toma |
|---|---|
| BS `23a3375`, `src/libslic3r/GCode/GCodeEditor.cpp` | Lee por filamento `slow_down_for_layer_cooling`, `slow_down_layer_time` y `slow_down_min_speed`; el tiempo máximo de una línea al frenar es longitud / `slow_down_min_speed` (sin límite si vale 0) |
| BS `23a3375`, `src/libslic3r/PrintConfig.cpp` | `slow_down_min_speed` está en `filament_options_with_variant`: un valor por variante de extrusor, no por filamento |
| OR `d2f99d0`, `src/libslic3r/GCode/CoolingBuffer.cpp` | Las mismas tres claves y el mismo tope; `calculate_layer_slowdown` frena cuando el tiempo total de la capa no supera `slow_down_layer_time`. En BS ese tramo no se ha leído (SIN VERIFICAR que coincida) |
| PrusaSlicer `version_2.9.4`, `src/libslic3r/GCode/CoolingBuffer.cpp` | `cooling`, `slowdown_below_layer_time`, `min_print_speed` y el mismo tope; el tramo que estira la capa no se ha leído |
| Bambu Studio 02.09.02.62 instalado, `profiles/BBL/machine/Bambu Lab A1 mini 0.4 nozzle template machine_end_gcode.json` (versión 20260513) | El final sube a `max_layer_z + 0.4` antes de moverse en XY y después a `max_layer_z + 100`, o a 180 si se pasa. Expandido con alturas de 1, 32,1, 33 y 60 mm |

La regla usada es una aproximación: se aplica a la capa entera de la torre, contando solo la extrusión. Los laminadores reparten el frenado por tipo de línea.

## Retracción por filamento (8-12-2026)

Para `INVESTIGACION.md` §13 quater, además de **BS-2273**:

| Fuente | Dato |
|---|---|
| <https://raw.githubusercontent.com/SoftFever/OrcaSlicer/d2f99d04c29a467e8626d9fbbb0d0cc1b42f8f53/src/libslic3r/Extruder.cpp> y `PrintApply.cpp` del mismo commit (este, solo los primeros 100 000 caracteres) | Velocidades de retracción y anulación por filamento |
| <https://raw.githubusercontent.com/prusa3d/PrusaSlicer/version_2.9.3/src/libslic3r/Extruder.cpp> y `PrintApply.cpp` de la misma etiqueta | Lo mismo en PrusaSlicer |
| <https://raw.githubusercontent.com/prusa3d/PrusaSlicer/version_2.9.3/src/libslic3r/GCode/Travels.cpp> y `Preset.cpp` de la misma etiqueta | Altura del salto con `travel_ramping_lift` y claves `filament_travel_*` |
| Bambu Studio instalado, `profiles/BBL/` | `retract_restart_extra` y `filament_retract_restart_extra`: solo 0 y `nil` |

## Imagen de marca de Buy Me a Coffee (8-12-2026)

`docs/img/buymeacoffee.png` es una copia sin modificar de `Buttons & Icons/yellow-button.png` (1090 × 306) del paquete de marca de Buy Me a Coffee, aportado por el autor del proyecto. Solo se usa en los README, como enlace de apoyo. Condiciones leídas el 9-12-2026 (buymeacoffee.com/terms, apartado 7, y buymeacoffee.com/brand): los términos conceden sobre logotipos y marcas una licencia «limited, temporary, non-exclusive, non-transferable, non-sublicensable», y la página de marca los ofrece para «promote your page on your website and social channels»; el uso como enlace de apoyo encaja. El logotipo pertenece a su titular y queda fuera de la licencia AGPL del proyecto.

## PrusaSlicer 3.0.0-alpha15

Las reglas de la 3.0 de `core/src/prusa.ts` y `core/test/prusa.test.ts` citan `3.0.0-alpha15` (`GCode.cpp:208-209`, el clon de 3.0-alpha15). Es una versión alfa, y solo se prueba con archivos sintéticos. Etiqueta y commit exactos del clon leído: no anotados, **SIN VERIFICAR**; se anotarán al volver a leerlo.

## Fuentes descartadas

Foros (forum.bambulab.com), all3dp, Tom's Hardware, SFC y PDF de distribuidores aparecieron en las búsquedas y **no se han usado** para ninguna afirmación.

## Marca de Buy Me a Coffee

- `web/src/bmc-cup.svg` es el archivo `SVG Files/bmc-logo.svg` del paquete de marca descargado de la página oficial de Buy Me a Coffee (aportado por el usuario el 2026-12-08), sin cambios. Los colores `#FFDD00` y `#0D0C22` salen del mismo paquete. Es marca de Buy Me a Coffee y queda fuera de la licencia AGPL del proyecto; condiciones de uso como en el apartado anterior (leídas el 9-12-2026).

## K de dos pendientes en RepRapFirmware (9-12-2026)

Duet3D/RepRapFirmware, etiqueta 3.7.1 (`197a393`), `src/Movement/Move2.cpp:261-283`: «M572 D0 S a:b L d» fija dos pendientes (dos valores de S exigen L); con un solo valor, una pendiente. El mismo tramo está en 3.7.0 (`d5749c5`). Leído en la auditoría del 9-12-2026; SIN VERIFICAR aquí (no releído al implementar). Uso: `RRF_TWO_SLOPE_PA` en `core/src/flavor.ts`; las rutas de PrusaSlicer y de texto de OrcaSlicer rechazan el archivo rrf que lo trae antes del cuerpo.

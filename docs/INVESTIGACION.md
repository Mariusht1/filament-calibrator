# Investigación — fase 0

Fecha: 29-11-2026. Las claves entre corchetes (**BS**, **OR**, **BX**, **BS-LOCAL**, **WIKI-PA**…) remiten a [`FUENTES.md`](FUENTES.md).
Las referencias `archivo#Lnn` de BS y OR son relativas al commit indicado allí.

Convenciones:
- **Verificado** = leído en el código o en el perfil que se cita.
- **SIN VERIFICAR** = no hay fuente primaria; no se usa en el producto sin marcarlo.
- **Terceros** = afirmación empírica de un proyecto ajeno a Bambu Lab (no es prueba).

Nada de este documento se ha probado en impresora. Nada se ha ejecutado: es lectura de código, perfiles y documentación.

---

## 1. Estructura de un `.gcode.3mf`

### 1.1 Cómo lo genera Bambu Studio
- «Export plate sliced file» llama a `export_3mf(… SaveStrategy::Silence | SplitModel | WithGcode | SkipModel …)` [BS `src/slic3r/GUI/Plater.cpp#L28013`]. `SkipModel` omite la malla [BS `bbs_3mf.cpp#L6684`, `#L7841`].
- Escritor: `_BBS_3MF_Exporter::_save_model_to_file` [BS `src/libslic3r/Format/bbs_3mf.cpp#L6878-L7330`]. Rutas: `bbs_3mf.cpp#L154-L193`, `bbs_3mf.hpp#L23-L35`.

### 1.2 Entradas del ZIP

| Entrada | Quién la escribe | Contenido | ¿Obligatoria para abrir en BS? |
|---|---|---|---|
| `[Content_Types].xml` | `_add_content_types_file_to_archive` `#L7390-L7410` | Fijo: `rels`, `model`, `png`, `gcode` (`text/x.gcode`) | El importador no la lee |
| `_rels/.rels` | `_add_relationships_file_to_archive` `#L7515-L7586` | `rel-1` → `/3D/3dmodel.model`; `rel-2` miniatura; `rel-4` `cover-thumbnail-middle`; `rel-5` `cover-thumbnail-small` | **Sí** (`#L2146-L2149`, `#L1908-L1911`) |
| `3D/3dmodel.model` | `_add_model_file_to_archive` `#L7605` | Sin objetos con `SkipModel`. Metadata `Application` = `BambuStudio-<versión>` (`#L7721`) y `BambuStudio:3mfVersion` (`#L7723`) | **Sí** (`#L2235-L2239`). `m_is_bbl_3mf` solo si `Application` empieza por `BambuStudio-` (`#L4625-L4631`) |
| `Metadata/plate_N.gcode` | `_add_gcode_file_to_archive` `#L9404-L9466` | Copia byte a byte del G-code | Sí, para mostrar el G-code |
| `Metadata/plate_N.gcode.md5` | `#L7229-L7260` | MD5 de los bytes del G-code, **32 hex en MAYÚSCULAS** (`"%02X"`, `#L7249`), **sin salto de línea** (`#L7252`) | El importador no lo lee |
| `Metadata/model_settings.config` | `_add_model_config_file_to_archive` `#L8682` | XML `<config><plate>` con `plater_id`, `plater_name`, `locked`, `bed_type`, `gcode_file`, `thumbnail_file`, `thumbnail_no_light_file`, `top_file`, `pick_file`, `pattern_bbox_file`… (`#L8826-L8983`) | **Sí**: `gcode_file` es lo que carga la placa (BS `PartPlate.cpp#L7671`). XML inválido → error (`#L1966-L1971`) |
| `Metadata/_rels/model_settings.config.rels` | `#L8987-L8989` | Relación de cada `gcode_file`, tipo `http://schemas.bambulab.com/package/2021/gcode` | No comprobado |
| `Metadata/slice_info.config` | `_add_slice_info_config_file_to_archive` `#L9116-L9403` | Ver 1.3 | No para abrir |
| `Metadata/project_settings.config` | `_add_project_config_file_to_archive` `#L8541-L8549` | JSON de **toda** la configuración (`save_to_json`, BS `Config.cpp#L1585-L1630`): `version`, `name`, `from` y todas las claves; escalares como cadena, vectores como arrays de cadenas | BS lo usa (`#L1961-L1965`); si es inválido avisa «load geometry data only» (BS `Plater.cpp#L12560-L12565`) |
| `Metadata/plate_N.json` | `_add_bbox_file_to_archive` `#L7498-L7513` | Ver 1.4 | No |
| `Metadata/plate_N.png`, `Metadata/plate_N_small.png` | `_add_thumbnail_file_to_archive` `#L6990`, `#L7412-L7476` | PNG; la pequeña 128×128 (`bbs_3mf.hpp#L23-L24`) | **No** (`#L2030-L2033`, BS `PartPlate.cpp#L7762-L7799`) |
| `Metadata/plate_no_light_N.png`, `top_N.png`, `pick_N.png` | `#L6999-L7029` | PNG | No |
| Otros (`cut_information.xml`, `filament_sequence.json`, `custom_gcode_per_layer.xml`…) | — | — | No |

Qué hace fallar la carga en BS: ZIP ilegible; falta `_rels/.rels` o la relación al modelo; modelo inválido; `model_settings.config` con XML inválido; índice de placa inválido (`#L2005-L2009`, `#L2738-L2741`).

Al cargar, si el modelo no tiene objetos y alguna placa tiene resultado válido, BS marca `m_exported_file = true` y abre la vista previa [BS `Plater.cpp#L13809-L13835`].

OrcaSlicer: mismo formato; añade `header_item` `OrcaSlicer-Version` en `slice_info.config` [OR `bbs_3mf.cpp#L8815`] y escribe `Application = BambuStudio-<versión>` más una etiqueta propia [OR `bbs_3mf.cpp#L7335`, `#L7365-L7371`]. Mismo MD5 [OR `bbs_3mf.cpp#L6868`].

### 1.3 `slice_info.config` [BS `bbs_3mf.cpp#L9116-L9403`]
- Cabecera: `<config><header>` con `header_item key="X-BBL-Client-Type" value="slicer"` y `X-BBL-Client-Version` (`#L9130-L9131`).
- Un `<plate>` por placa, con `metadata key/value` **en este orden** (`#L9142-L9240`): `index`, `extruder_type`, `nozzle_volume_type`, `printer_model_id`, `nozzle_diameters`, `timelapse_type`, `prediction`, `weight`, `pause_count`, `first_layer_time`, `outside`, `support_used`, `label_object_enabled`, `support_material_on_wipe_tower`, `enable_filament_dynamic_map`, `has_filament_switcher`, `multi_nozzle_diameter_mode`, `filament_maps` (+ opcionales `limit_filament_maps`, `default_ams_type`).
- Dentro: `<object identify_id name skipped/>`, `<filament id tray_info_idx type color used_m used_g group_id nozzle_diameter volume_type used_for_object used_for_support directly_used total_load_time total_unload_time/>` (`#L9281-L9294`), `<warning msg level error_code/>`, `<nozzle/>`, `<layer_filament_lists>`…
- Números con 2 decimales (`#L9124`).
- `printer_model_id` = `model_id` del modelo de máquina [BS `Plater.cpp#L28716-L28720`, `Preset.cpp#L914-L928`]. Valores en 5.1.

### 1.4 `plate_N.json` [BS `src/libslic3r/GCode/ThumbnailData.hpp#L49-L123`]
Claves: `bbox_all`, `filament_ids`, `filament_colors`, `is_seq_print`, `first_extruder`, `nozzle_diameter`, `version` (=2), `bed_type`, `first_layer_time`, y `bbox_objects[]` con `id`, `bbox`, `area`, `layer_height`, `name`. Solo se escribe si hay objetos con caja.

### 1.5 Qué se comprueba al enviar
- **Bambu Studio** [BS `SelectMachine.cpp#L2386-L2410`, `#L2239`]: si se imprime desde la vista de almacenamiento o la cola, compara `printer_model_id` con la impresora y **bloquea** si no es compatible. En impresión normal solo avisa (`#L2616-L2620`). También comprueba boquilla (`#L6819-L6896`).
- **Red**: el plugin es cerrado. Existen los códigos de error `BAMBU_NETWORK_ERR_PRINT_WR/SP_CHECK_MD5_FAILED` [BS `PrintJob.cpp#L837`], luego hay un control de MD5 en la cadena. **Qué compara: SIN VERIFICAR.**
- **Firmware: SIN VERIFICAR.** No hay documentación oficial de qué valida. El único indicio oficial es un comentario: el bloque de configuración va dentro del G-code porque la impresora lo necesita [BS `GCode.cpp#L2714`].
- **Terceros** [BX README y `docs/gcode-3mf-format.md`]: afirma que se rechazan archivos con claves ausentes en `project_settings.config` o con `printer_model_id` distinto; que `plate_1.png` debe existir (aunque sea de 1×1); que `bed_type` en `plate_1.json` debe ser `textured_plate`; que `extruder_type` y `nozzle_volume_type` deben ir antes de `printer_model_id`; que el firmware necesita `HEADER_BLOCK` con `; total layer number`, `M73 L` y `M991 S0 P` para mostrar capas. Validado por ellos **solo en P1S**.

### 1.6 Qué hace bambox [BX `src/bambox/pack.py#L850-L965`]
Genera todas las entradas de 1.2 con un `3dmodel.model` vacío, MD5 `hexdigest().upper()` y miniaturas de 512 y 128 px. No trae plantillas de inicio/fin (eliminadas en su ADR-003). Licencia: código MIT, perfiles AGPL-3.0.

---

## 2. Marcadores del G-code

### 2.1 Escritos por el código C++ [BS `src/libslic3r/GCode.cpp`]
Cabecera (`#L2595-L2712`), en orden:
1. `; HEADER_BLOCK_START`
2. `; BambuStudio <versión>` [BS `utils.cpp#L1181-L1184`]
3. `; model printing time: …; total estimated time: …`, `; total layer number: N`, `; total filament length [mm] : …`, `; total filament volume [cm^3] : …`, `; total filament weight [g] : …` (los rellena `GCodeProcessor.cpp#L704-L770`)
4. `; filament_density: `, `; filament_diameter: `, `; max_z_height: ` (`#L2658-L2672`)
5. `; filament: 1,…` (`#L2678`)
6. `; HEADER_BLOCK_END` (`#L2712`)

Después: `; CONFIG_BLOCK_START` … `; CONFIG_BLOCK_END` (`#L2718-L2752`), `; EXECUTABLE_BLOCK_START` (`#L2784`), `; FEATURE: Custom` (`#L3229`), G-code de inicio, `; MACHINE_START_GCODE_END` (`#L3234`), cuerpo, `; MACHINE_END_GCODE_START` (`#L3627`), G-code de fin, `; EXECUTABLE_BLOCK_END` (`#L3668-L3669`).

Por capa (`#L5028-L5036`): `; CHANGE_LAYER`, `; Z_HEIGHT: %g`, `; LAYER_HEIGHT: %g`. Por tramo: `; FEATURE: <rol>`, `; LINE_WIDTH: %g` (`#L7802-L7822`), `; WIPE_START` / `; WIPE_END`.

`M73`: el procesador sustituye la primera línea por `M73 P0 R<min>` y la última por `M73 P100 R0` [BS `GCodeProcessor.cpp#L684-L703`, `#L1694-L1697`]. Cadencia de los intermedios: SIN VERIFICAR.

### 2.2 Escritos por los perfiles (no por el código)
- `layer_change_gcode`: `; layer num/total_layer_count: {layer_num+1}/[total_layer_count]`, `; update layer progress`, `M73 L{layer_num+1}`, `M991 S0 P{layer_num} ;notify layer change` [BS-LOCAL `machine/Bambu Lab X1 Carbon 0.4 nozzle template layer_change_gcode.json`].
- `;===== machine: X1-0.4 ====`: primera línea del inicio.
- Filamento: `; filament start gcode`, `; filament end gcode` [BS-LOCAL `filament/fdm_filament_common.json`].

### 2.3 Qué relee el visor
Etiquetas reservadas en [BS `GCodeProcessor.cpp#L50-L74`]: ` FEATURE: `, ` WIPE_START/END`, ` LAYER_HEIGHT: `, ` LINE_WIDTH: `, ` CHANGE_LAYER`, ` MACHINE_START_GCODE_END`… Detecta el productor buscando `BambuStudio` en un comentario (`#L1621-L1625`, `#L4169-L4180`) y entonces carga la configuración desde el propio G-code (`#L2742-L2759`).

### 2.4 Diferencias de OrcaSlicer en impresoras BBL [OR `GCode.cpp`]
Cabecera `; generated by OrcaSlicer <ver> on <fecha>` (`#L4275`); `CONFIG_BLOCK` al principio solo en BBL (`#L4343`); `; Z_HEIGHT:` en BBL frente a `;Z:` en el resto (`#L6729`).

### 2.5 Hipótesis del encargo
`; HEADER_BLOCK_START`, `; CONFIG_BLOCK_START`, `; EXECUTABLE_BLOCK_START`, `; CHANGE_LAYER`, `; filament end gcode`: **confirmadas**. Para el modo C los cortes correctos son `; MACHINE_START_GCODE_END` y `; MACHINE_END_GCODE_START`.

---

## 3. Inicio y fin de G-code sin que el usuario lamine

### 3.1 Dónde están
`resources/profiles/BBL/machine/*.json` (**ruta confirmada**). En Bambu Studio el G-code está en archivos aparte `"<máquina> 0.4 nozzle template <clave>.json"` cargados con la clave `include`; en OrcaSlicer va dentro del propio JSON. Claves: `machine_start_gcode`, `machine_end_gcode`, `layer_change_gcode`, `time_lapse_gcode`, `change_filament_gcode`, `machine_pause_gcode`. `before_layer_change_gcode` y `template_custom_gcode` **no existen** en los perfiles BBL.

Longitud (líneas, variante 0,4, BS-LOCAL):

| Modelo | inicio | fin | cambio de capa |
|---|---|---|---|
| X1C | 632 | 78 | 4 |
| P1S | 270 | 55 | 4 |
| A1 mini | 473 | 147 | 4 |
| H2D | 578 | 119 | 6 |

### 3.2 Lenguaje de plantillas (recuento sobre los 49 inicios/finales de BS-LOCAL)
- Bloques `{if}` 372, `{elsif}` 14, `{else}` 183, `{endif}` 380; anidados; la condición puede ocupar varias líneas (H2D, H2S, H2C, P2S, A2L, X2D).
- Sustituciones `[variable]` (18 distintas) y expresiones `{…}` (54 identificadores).
- Operadores: `+ - * / %`, `== != < > <= >=`, `&& || !`, ternario anidado, indexación `v[expr]`, unarios (`{-0.04}`).
- Funciones: `max(a,b)` (6 usos); `ceil` solo en `change_filament_gcode` de H2D. `min` no aparece.
- Cadenas comparadas: tipos de filamento (`"PLA"`, `"PETG"`, `"PA"`, `"TPU"`…), `"Textured PEI Plate"`, `"by object"`, identificadores `"GFA05"`…

Identificadores en inicios y finales: `bed_temperature`, `bed_temperature_initial_layer`, `bed_temperature_initial_layer_single`, `cooling_filter_enabled`, `curr_bed_type`, `current_extruder`, `current_filament_id`, `default_acceleration`, `enable_prime_tower`, `filament_diameter`, `filament_ids`, `filament_map`, `filament_max_volumetric_speed`, `filament_type`, `fins_extrude_safe_temp`, `first_filaments`, `first_layer_center_no_wipe_tower`, `first_layer_print_min`, `first_layer_print_size`, `first_layer_temperature`, `first_non_support_filaments`, `first_non_support_hotend`, `flush_temperatures`, `flush_volumetric_speeds`, `has_tpu_in_first_layer`, `hold_chamber_temp_for_flat_print`, `initial_extruder`, `initial_filament_id`, `initial_no_support_extruder`, `initial_no_support_filament_id`, `initial_no_support_nozzle_id`, `initial_nozzle_id`, `is_all_bbl_filament`, `long_retraction_when_cut`, `long_retraction_when_ec`, `max_layer_z`, `max_print_z`, `min_vitrification_temperature`, `nozzle_diameter`, `nozzle_diameter_at_nozzle_id`, `nozzle_temperature`, `nozzle_temperature_initial_layer`, `outer_wall_acceleration`, `outer_wall_volumetric_speed`, `overall_chamber_temperature`, `print_sequence`, `retraction_distance_when_cut`, `retraction_distance_when_ec`, `retraction_distances_when_cut`, `retraction_length`, `scan_first_layer`, `spiral_mode`, `temperature_vitrification`, `wipe_tower_center_pos_valid`.

### 3.3 Qué asumen inicio y fin
- Todos los inicios revisados terminan en **`M83`** (extrusión relativa). `M82` no aparece en ningún perfil BBL.
- El fin de X1C/P1S empieza con `M400`, `G92 E0`, `G1 E-0.8 F1800`, `G1 Z{max_layer_z + 0.5} F900`; **no fija `M82`/`M83`**. El de A1 mini hace `G92 E0`, `G90`, `G1 Z{max_layer_z + 0.4}` y usa `first_layer_center_no_wipe_tower`.
- Temperaturas en el inicio de P1S: `M140`/`M190 S[bed_temperature_initial_layer_single]`, `M104`/`M109 S[nozzle_temperature_initial_layer]`. Nivelado `G29 … X{first_layer_print_min[0]} Y{…} I{first_layer_print_size[0]} J{…}` bajo `M1002 judge_flag g29_before_print_flag`.
- Placa: `{if curr_bed_type=="Textured PEI Plate"}` → `G29.1 Z{-0.04}` (X1C/P1S), `Z{-0.02}` (A1 mini).

### 3.4 Evaluación de opciones

| Opción | Valoración |
|---|---|
| **A** — plantillas pre-laminadas | El inicio depende de material, temperaturas, placa, área de la primera capa y altura máxima: la combinatoria no es empaquetable y parchear valores después es frágil. La CLI existe [BS `PrintConfig.cpp#L11380-L11893`, WIKI-CLI] pero su uso sin pantalla en CI está **SIN VERIFICAR**, y lee `printer_model_id` de una carpeta `machine_full` que no existe en el repositorio ni en la instalación local. **Descartada como vía principal.** |
| **B** — intérprete propio | Lenguaje acotado (3.2). Las variables que el laminador deriva del modelo las conoce esta aplicación porque genera la geometría. **Recomendada**, con dos salvaguardas: variable desconocida = error (nunca valor por defecto) y test de oráculo (comparar línea a línea con el inicio/fin de un `.gcode.3mf` real). |
| **C** — plantilla subida por el usuario | Se implementa siempre. Corta por los marcadores de 2.1 y reutiliza `project_settings.config`. Necesaria ya para el P1S del usuario, cuyo preset sobrescribe `layer_change_gcode`. |

La CLI local de Bambu Studio puede servir como oráculo adicional en desarrollo (no en CI). Sin probar.

### 3.5 Abierto
- Orden de precedencia entre `inherits`, `include` y claves propias: ver sección 10.
- Expresión exacta con que el laminador calcula cada variable derivada: ver sección 10.

---

## 4. Licencias

- Bambu Studio: GNU AGPL v3 [BS `LICENSE`, `README.md#L42-L49`]. OrcaSlicer: GNU AGPL v3 [OR `LICENSE.txt`].
- Perfiles (`resources/profiles`): no hay licencia aparte en ninguno de los dos repositorios; quedan bajo la del repositorio.
- bambox: `MIT AND AGPL-3.0-only`, tratando sus perfiles derivados como AGPL [BX `THIRD-PARTY-NOTICES`].
- Generador de Ellis: GPL-3.0-or-later [ELLIS-JS]. No se copia su código.
- Declaraciones oficiales [BLOG-AGPL, BLOG-CLOUD]: el laminador es AGPL y el plugin de red es cerrado; no objetan a forks. No mencionan los perfiles.

**Cambio del 01-12-2026**: por decisión del autor el proyecto vuelve a **AGPL-3.0-only**. Con ello deja de importar si las partes escritas leyendo el código de Bambu Studio u OrcaSlicer son obra derivada: en ese caso la licencia ya es la que corresponde. Consecuencia asumida: cualquiera puede usarlo, también comercialmente, respetando la AGPL. No es asesoramiento legal.

**Cambio del 30-11-2026 (sustituido)**: por decisión del autor el proyecto pasa a **todos los derechos reservados**, de momento y sin publicar. El proyecto ya no empaqueta perfiles ni plantillas de G-code (salen del archivo del usuario); queda por revisar, antes de publicar, si alguna parte escrita leyendo el código de Bambu Studio u OrcaSlicer es obra derivada de AGPL. No es asesoramiento legal.

**Decisión anterior (sustituida)**: el proyecto se publica bajo **AGPL-3.0**, porque empaqueta perfiles y plantillas de G-code procedentes de un repositorio AGPL. No se copia código C++; el formato se reimplementa a partir de su lectura. Esto no es asesoramiento jurídico.

---

## 5. Impresoras

### 5.1 Modelos en los perfiles [BS-LOCAL `machine/<modelo>.json`]

| Modelo | `model_id` | Boquillas | Placas no admitidas |
|---|---|---|---|
| A1 mini | N1 | 0,4 · 0,2 · 0,6 · 0,8 | Cool Plate; Engineering Plate |
| A1 | N2S | ídem | — |
| A2L | N9 | ídem | Cool Plate |
| P1P | C11 | ídem | — |
| P1S | C12 | ídem | — |
| P2S | N7 | ídem | Cool Plate |
| X1 | BL-P002 | ídem | — |
| X1 Carbon | BL-P001 | ídem | — |
| X1E | C13 | ídem | — |
| X2D | N6 | ídem | Cool Plate |
| H2S | O1S | ídem | Cool Plate |
| H2D | O1D | ídem | Cool Plate |
| H2D Pro | O1E | ídem | Cool Plate |
| H2C | O1C2 | ídem | Cool Plate; Smooth PEI / High Temp |
| H3C | N10 | ídem | Cool Plate; Smooth PEI / High Temp |

`default_bed_type` = `Textured PEI Plate` en todos. El **P3C** aparece en la web oficial pero no en BS-LOCAL 02.09.00.74 (por comprobar en BS-ACTIVO).

### 5.2 Geometría y límites (variante 0,4, herencia resuelta) [BS-LOCAL]

| Clave | X1C / X1 / X1E / P1S / P1P | P2S | A1 | A1 mini | A2L |
|---|---|---|---|---|---|
| `printable_area` (mm) | 256×256 | 256×256 | 256×256 | 180×180 | 330×320 |
| `printable_height` | 250 | 256 | 256 | 180 | 325 |
| `bed_exclude_area` | 0x0,18x0,18x28,0x28 | vacío | vacío | vacío | vacío |
| `machine_max_speed_x/y` | 500 | 1000 | 500 | 500 | 500 |
| `machine_max_speed_z` / `_e` | 20 / 30 | 20 / 30 | 30 / 30 | 30 / 30 | 30 / 30 |
| `machine_max_acceleration_x/y` | 20000 | 20000 | 12000 | 20000 | 12000 / 8000 |
| `…_extruding` / `_travel` | 20000 / 9000 | 20000 / 10000 | 12000 / 9000 | 20000 / 9000 | 12000 / 9000 |
| `…_retracting` | 5000 | 5000 | 5000 | 5000 | 5000 |
| `retraction_length` | 0,8 | 0,8 | 0,8 | 0,8 | 0,8 |
| `z_hop` | 0,4 | 0,4 | 0,4 | 0,4 | 0,4 |
| `extruder_clearance_radius` / `max_radius` | 57 / 68 | 72 / 72 | 57 / 73 | 57 / 73 | 57 / 73 |
| `…height_to_lid` / `height_to_rod` | 90 / 34 | 141,5 / 32,5 | 256 / 25 | 180 / 25 | 325 / 25 |
| `printer_structure` | corexy | corexy | i3 | i3 | i3 |
| `support_chamber_temp_control` | 0 (X1E: 1) | 0 | 0 | 0 | 0 |
| `scan_first_layer` | X1/X1C/X1E: 1; P1: 0 | 0 | 0 | 0 | 0 |

| Clave | H2D | H2D Pro | H2C | H2S | H3C | X2D |
|---|---|---|---|---|---|---|
| `printable_area` | 350×320 | 350×320 | 330×320 | 340×320 | 330×320 | 256×256 |
| `printable_height` | 325 | 325 | 325 | 340 | 325 | 261 |
| `extruder_printable_area` | X 0–325 / X 25–350 | ídem | … / X 25–330 | — | — | X 0–256 / X 20,5–256 |
| `extruder_printable_height` | 320, 325 | ídem | ídem | — | — | 261, 256 |
| nº de boquillas | 2 | 2 | 2 | 1 | 1 | 2 |
| `machine_max_speed_x/y` | 1000 | 1000 | 1000 | 1000 | 1400 | 1000 |
| `machine_max_acceleration_x/y` | 20000 | 20000 | 20000 | 20000 | 25000 | 20000 |
| `…_travel` | 9000 | 9000 | 9000 | 9000 | 9000 | 9000 |
| `retraction_length` | 0,8 | 0,8 | 0,8 | 0,8 | 0,8 | 0,8 (DD) / 2 (Bowden) |
| `extruder_clearance_radius` / `max_radius` | 49 / 96 | 49 / 96 | 49 / 96 | 30 / 81 | 30 / 95 | 13 / 60 |
| `…height_to_lid` / `height_to_rod` | 201 / 47,4 | ídem | ídem | 187 / 33 | 172 / 26 | 133 / 32,8 |
| `support_chamber_temp_control` | 1 | 1 | 1 | 1 | 1 | 1 |
| `master_extruder_id` | 2 | 2 | 2 | 1 | 1 | 1 |

Retracción por boquilla (X1/P1/A1 mini): 0,2 → 0,4 mm; 0,6 → 1,4 mm; 0,8 → 3 mm. A1: sin cambio. H2D: 0,4 / 1,4 / 3.

Único modelo con extrusor Bowden en los perfiles: **X2D** (`extruder_type = Direct Drive,Bowden`).

### 5.3 Lo que NO está en los perfiles
Temperatura máxima de boquilla o de cama de la máquina; si es cerrada (solo indicios: `support_chamber_temp_control`, `extruder_clearance_height_to_lid`); material de la boquilla (`nozzle_type` solo existe en ORCA-LOCAL).

### 5.4 Fichas oficiales (bambulab.com, 29-11-2026)

| Modelo | Boquilla máx. | Cama máx. | Velocidad / aceleración | Cámara | Notas |
|---|---|---|---|---|---|
| H2D | 350 °C | 120 °C | 1000 mm/s; 20 000 mm/s² | Calefacción activa 65 °C | Doble boquilla; 40 / 65 mm³/s |
| H2D Pro | 350 °C | 120 °C | 1000; 20 000 | Activa 65 °C | Doble; carburo de tungsteno |
| H2S | 350 °C | 120 °C | 1000; 20 000 | Activa 65 °C | Una boquilla |
| H2C | 350 °C | 120 °C | 1000; 20 000 | Activa 65 °C | Cambio de hotend Vortek |
| X2D | 300 °C | 120 °C | 1000; 20 000 | Activa 65 °C | Doble; extrusor auxiliar |
| H3C | 350 °C | 120 °C | 1400; 25 000 | Activa 65 °C | 9 herramientas |
| P3C | 300 °C | 110 °C | 1400; 25 000 | Cerrada; calefacción no listada | 7 herramientas |
| P2S | 300 °C | 110 °C | 600; 20 000 | Cerrada; calefacción **SIN VERIFICAR** | — |
| A2L | 300 °C | 80 °C | 500; 10 m/s² | Cerramiento **SIN VERIFICAR** | Acero inoxidable |
| A1 | 300 °C | 100 °C | 500; 10 000 | Abierta | Acero inoxidable |
| A1 mini | 300 °C | 80 °C | 500; 10 000 | Abierta | Acero inoxidable |
| X1 Carbon | 300 °C | 110 °C a 220 V; 120 °C a 110 V | 500; 20 m/s² | 60 °C (texto de la página) | Ficha en PDF leída el 27-12-2026 (`FUENTES.md`); 32 mm³/s. El código usa 110 °C: el archivo no dice el voltaje |
| X1 | 300 °C (texto de la página) | 120 °C (texto) | 500; 20 m/s² | 60 °C (texto) | Sin ficha de especificaciones: resto **SIN VERIFICAR**. El código usa 110 °C de cama por prudencia (`FUENTES.md`) |
| X1E | 320 °C | **SIN VERIFICAR** | 500; 20 000 | Activa 60 °C | — |
| P1S / P1P | **SIN VERIFICAR** | **SIN VERIFICAR** | 500; 20 000 | P1S cerrada; P1P abierta | Sin ficha de especificaciones localizada |

P1S (`C12`), P1P (`C11`), X1 (`BL-P002`), P3C (`N11`), P2S (`N7`) y X2D (`N6`) también tienen límites en el código tomados de los datos de Bambu Studio: boquilla 300 °C en los seis; cama 100 °C en P1S y P1P, 110 °C en P3C y P2S, 120 °C en X2D; el X1 no trae valor y se usan 110 °C por prudencia, **SIN VERIFICAR** (`docs/FUENTES.md`). En P1S, P1P y X1 es solo un dato del programa: las celdas de la tabla siguen **SIN VERIFICAR** en la ficha. Los caudales de A1 y A1 mini (28 mm³/s) del código no salen de esta tabla: **SIN VERIFICAR**.

La X1E (`C13`) sí tiene límites en el código, pero de otra fuente: los datos del propio Bambu Studio (BS-2273, `resources/printers/C13.json:16` y `:52-53`; boquilla 320 °C, cama 110 °C). Son un dato del programa, no de la ficha: la celda de cama de la tabla sigue **SIN VERIFICAR** en la ficha. Caudal máximo de la X1E: sin fuente (`null`).

Compatibilidad de AMS por modelo: **SIN VERIFICAR**.

> Consecuencia: para **P1S** (una de las dos impresoras de prueba) no hay ficha oficial leída de la temperatura máxima de boquilla y de cama. El validador usa los datos de Bambu Studio (300 °C y 100 °C, `docs/FUENTES.md`), que no son la ficha.

---

## 6. Pressure advance en firmware Bambu

### 6.1 Forma del comando
- **Bambu Studio** [BS `src/libslic3r/GCodeWriter.cpp#L331-L349`]: emite `M400` y `M900 K<valor>; Override pressure advance value`. Con extrusor Bowden (`set_bbl_bowden_mode`, BS `GCode.cpp#L3369-L3376`): `M400` y `M901 P0.75 K<valor>`. La variante `M900 K… L1000 M10` está dentro de `if (false) { // todo: bbl printer` y **no se ejecuta**.
- **OrcaSlicer** [OR `GCodeWriter.cpp`, `set_pressure_advance`]: en impresoras BBL emite `M900 K<valor> L1000 M10 ; Override pressure advance value` (comentario del código: «set L1000 to use linear model»). Otros firmwares: Klipper `SET_PRESSURE_ADVANCE ADVANCE=`, RepRapFirmware `M572 D… S…`, Marlin `M900 K…`.
- Significado de `L` y `M` en el firmware Bambu: **SIN VERIFICAR**. En los inicios oficiales aparece `M900 L1000.0 M1.0` (X1C) y `M900 K0.0 L1000.0 M1.0` (A1 mini), es decir `M1.0`, no `M10`.
- Bambu Studio **no emite el PA del filamento** en impresoras BBL [BS `GCode.cpp#L1365-L1367`: «never use for Bambu Printer»].

**Decisión**: usar la forma de Bambu Studio, `M400` + `M900 K<valor>`, que es la que usa su propia calibración manual [BS `Calib.cpp#L598`]. La hipótesis del encargo (`L1000 M10`) queda como forma de OrcaSlicer, no usada.

### 6.2 Calibración automática de dinámica de flujo
- Se activa en el inicio con `M1002 judge_flag extrude_cali_flag` y ramas `M622 J…` [BS-LOCAL, plantillas `machine_start_gcode`]:
  - X1C: líneas de prueba con `M900 K0.040/0.020/0.000` leídas por el lidar; si falla, `M900 K0.02 M{…}`.
  - A1 / A1 mini: `M983 F{outer_wall_volumetric_speed/2.4} A0.3 H[nozzle_diameter]` y `M984`.
  - H2D / P2S: `M983.3 F{filament_max_volumetric_speed[…]/2.4} A…`, presente **también en la rama `M622 J0`** (casilla apagada). Qué hace ahí: **SIN VERIFICAR**.
  - **P1S: no contiene `extrude_cali_flag` ni `M900`.** Coincide con la wiki: «P1 supports only manual calibration» [WIKI-PA].
- La casilla del diálogo de envío es «Flow Dynamics Calibration», clave `flow_cali` [BS `SelectMachine.cpp#L789-L792`, `#L3822-L3834`; `PrintJob.hpp#L106-L124`: `task_flow_cali`].
- La calibración manual de PA de Bambu Studio se envía con `flow_cali=false` [BS `CalibUtils.cpp#L2520`].
- Wiki [WIKI-PA]: con la casilla marcada, la impresión usa el K calibrado en vez del manual; en modo Off usa el K manual de la ranura o, si no hay, el valor por defecto. En A1/H2D el K automático puede ser bastante mayor que el manual.
- OrcaSlicer pide no marcar esa opción en sus pruebas [ORCA-WIKI-PA, ORCA-WIKI-FLOW].

### 6.3 Abierto
- ¿El K guardado en la ranura sobrescribe un `M900` posterior del cuerpo del G-code cuando la calibración automática está apagada? **SIN VERIFICAR.** La prueba indirecta de que no: las calibraciones manuales de Bambu Studio y OrcaSlicer dependen de ello.
- Estructura del mensaje MQTT de envío: en el plugin cerrado, **SIN VERIFICAR** (y no se usa: este proyecto no envía nada).

**Consecuencias para el producto**: instrucciones de envío con «Flow Dynamics Calibration» desmarcada; restaurar K antes del fin; verificación real en P1S (sin automática) y en H2D (con `M983.3` en el inicio).

---

## 7. Temperatura de cama y de primera capa

- Inicio: `bed_temperature_initial_layer_single` (cama) y `nozzle_temperature_initial_layer` (boquilla) (3.3).
- Claves por placa en el perfil de filamento [BS-LOCAL `filament/`]: `cool_plate_temp`, `eng_plate_temp`, `hot_plate_temp`, `textured_plate_temp`, `supertack_plate_temp`, cada una con su `_initial_layer`. `textured_cool_plate_temp` **no existe**.
- Etiquetas de placa [BS `PrintConfig.cpp#L2089-L2105`]: «Cool Plate», «Engineering Plate», «Smooth PEI Plate / High Temp Plate», «Textured PEI Plate», «Bambu Cool Plate SuperTack», «3D Effect Plate».
- Correspondencia enum → clave y cadenas exactas: ver sección 10.
- Recomendaciones de la wiki [WIKI-MAT] (°C): PLA 45–65 en PEI; PETG 60–80; TPU 35–45; ABS/ASA 90–100; PC/PA 100–120. Cool Plate no recomendada salvo PLA (35–45).

---

## 8. Rangos por material [BS-LOCAL `filament/`]

### 8.1 Base genérica (`fdm_filament_<material>.json`)

| Clave | PLA | PETG | ABS | ASA | TPU | PA | PC |
|---|---|---|---|---|---|---|---|
| `nozzle_temperature` | 220 | 255 | 270 | 260 | 240 | 290 | 280 |
| `…_initial_layer` | 220 | 255 | 260 | 260 | 240 | 290 | 270 |
| `…_range_low` / `high` | 190 / 240 | 220 / 260 | 240 / 280 | 240 / 280 | 200 / 250 | 260 / 300 | 260 / 290 |
| `filament_max_volumetric_speed` | 12 | 25 | 28,6 | 28,6 | 15 | 8 | 18 |
| `filament_flow_ratio` | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| `filament_retraction_length` | nil | nil | nil | nil | 0,4 | nil | nil |
| `fan_min_speed` / `fan_max_speed` | 100 / 100 | 20 / 100 | 10 / 80 | 10 / 80 | 100 / 100 | 0 / 60 | 10 / 60 |
| `close_fan_the_first_x_layers` | 1 | 3 | 3 | 3 | 1 | 3 | 3 |
| `overhang_fan_speed` | 100 | 100 | 80 | 80 | 100 | 30 | 60 |
| cama: cool / eng / hot / textured | 35 / 0 / 55 / 55 | 60 / 0 / 80 / 80 | 0 / 90 / 90 / 90 | 0 / 90 / 90 / 90 | 30 / 30 / 35 / 35 | 0 / 100 / 100 / 100 | 0 / 110 / 110 / 110 |
| `supertack_plate_temp` | 45 | 70 | 0 | 0 | 0 | 0 | 0 |
| `filament_density` | 1,24 | 1,27 | 1,04 | 1,04 | 1,24 | 1,04 | 1,04 |
| `required_nozzle_HRC` | 3 | 3 | 3 | 3 | 3 | 40 | 3 |
| `temperature_vitrification` | 45 | 60 | 100 | 100 | 30 | 65 | 120 |
| `activate_air_filtration` | 0 | 0 | 1 | 1 | 0 | 1 | 0 |

`filament_diameter` = 1,75 en todos. `nil` en retracción = se usa la de la máquina.

### 8.2 Perfiles «Bambu … @BBL X1C» (0,4; valores «Standard, High Flow»)

| Perfil | Boquilla / 1.ª capa | Rango | Caudal máx. | Flow ratio | Retracción | Ventilador mín/máx | Cama texturizada | HRC |
|---|---|---|---|---|---|---|---|---|
| Bambu PLA Basic | 220 / 220 | 190–240 | 21, 29 | 0,98 | nil, 0,4 | 100 / 100 | 55 | 3 |
| Generic PLA | 220 / 220 | 190–240 | 12 | 0,98 | nil | 100 / 100 | 55 | 3 |
| Generic PETG | 255 / 255 | 220–270 | 12 | 0,95 | nil | 40 / 90 | 70 | 3 |
| Bambu PETG HF | 245 / 230 | 230–270 | 21, 29 | 0,95 | nil, 0,4 | 20 / 40 | 70 | 3 |
| Bambu ABS | 270 / 260 | 240–280 | 16, 25 | 0,95 | 0,4 | 10 / 60 | 90 | 3 |
| Bambu ASA | 270 / 270 | 240–280 | 18, 25 | 0,95 | nil, 0,4 | 25 / 35 | 100 | 3 |
| Bambu TPU 95A | 230 / 230 | 200–250 | 3,6 | 1 | 0,4 | 100 / 100 | 35 | 3 |
| Generic TPU | 240 / 240 | 200–250 | 3,2 | 1 | 0,4 | 100 / 100 | 35 | 3 |
| Bambu PA-CF | 290 / 290 | 260–300 | 8 | 0,96 | nil | 10 / 30 | 100 | 40 |
| Bambu PAHT-CF | 290 / 290 | 260–300 | 8, 12 | 0,96 | nil | 10 / 30 | 100 | 40 |
| Bambu PC | 280 / 270 | 260–290 | 18, 29 | 0,94 | nil | 10 / 40 | 110 | 3 |
| Bambu PLA-CF | 230 / 230 | 210–250 | 15, 25 | 0,98 | nil, 0,8 | 100 / 100 | 55 | 40 |
| Bambu PETG-CF | 255 / 255 | 240–270 | 11,5, 20 | 0,95 | nil, 0,8 | 5 / 40 | 70 | 40 |

Variación con la boquilla (PLA Basic X1C): caudal máx. 2 (0,2) · 21/29 (0,4) · 21/29 (0,6) · 21 (0,8). PAHT-CF fija `chamber_temperatures` = 60.

### 8.3 Lo que no existe en perfiles oficiales
`pressure_advance` / `enable_pressure_advance`: no existen en ningún perfil de Bambu Studio ni en los perfiles oficiales de Bambu dentro de OrcaSlicer. **No hay K típico por material en fuentes oficiales**; el rango de K saldrá de los valores por defecto de las calibraciones (sección 9), no del material.

### 8.4 Perfiles de proceso [BS-LOCAL `process/`]

| Clave | 0,20 X1C | 0,20 A1M | 0,20 H2D | 0,10 (boq. 0,2) | 0,30 (boq. 0,6) | 0,40 (boq. 0,8) |
|---|---|---|---|---|---|---|
| `layer_height` = `initial_layer_print_height` | 0,2 | 0,2 | 0,2 | 0,1 | 0,3 | 0,4 |
| `line_width` | 0,42 | 0,42 | 0,42 | 0,22 | 0,62 | 0,82 |
| `initial_layer_line_width` | 0,5 | 0,5 | 0,5 | 0,25 | 0,62 | 0,82 |
| `initial_layer_speed` | 50 | 50 | 50 | 40 | 35 | 35 |
| `outer_wall_speed` | 200 | 200 | 200 | 120 | 120 | 120 |
| `travel_speed` | 500 | 700 | 1000 | 500 | 500 | 500 |
| `default_acceleration` | 10000 | 6000 | 8000 | 10000 | 10000 | 10000 |
| `initial_layer_acceleration` | 500 | 500 | 500 | 500 | 500 | 500 |
| `outer_wall_acceleration` | 5000 | 5000 | 5000 | 5000 | 5000 | 5000 |
| `bridge_speed` | 50 | 50 | 50 | 50 | 30 | 30 |

---

## 9. Herramientas existentes

### 9.1 OrcaSlicer [OR `src/libslic3r/calib.cpp`, `calib.hpp`, `src/slic3r/GUI/Plater.cpp`, `calib_dlg.cpp`]

| Prueba | Valores por defecto | Geometría / método |
|---|---|---|
| Temperatura | 230 → 190, bloques de 5 °C | Bloques de 10 mm (`Plater.cpp#L18107-L18302`) |
| Pressure advance | DD: línea/torre 0–0,1 paso 0,002; patrón 0–0,08 paso 0,005. Bowden: 0–1,0 paso 0,02 / 0,05 | Patrón: 4 capas, 3 paredes, lado 30 mm, esquina 90°, separación 2 mm, 1.ª capa a 30 mm/s; velocidad = máx(100, pared exterior) limitada por caudal; dígitos de segmento 2 mm |
| Flow ratio | Pase 1: −20…+20 % paso 5; pase 2: −9…0 paso 1; YOLO ±0,05 paso 0,01 | 1 pared, 5 capas superiores, relleno 35 % rectilíneo, ancho 1,2 × boquilla |
| Caudal máximo | 5 → 20 paso 0,5 mm³/s | Espiral, ancho 1,75 × boquilla, capa 0,8 × boquilla; +paso por mm de Z; recomienda margen 10–20 % [ORCA-WIKI-VOL] |
| Retracción | 0 → 2 paso 0,1 mm | Torre, 2 paredes; longitud por mm de Z; Bowden 1–6 paso 0,2 [ORCA-WIKI-RETR] |

Orden recomendado [ORCA-WIKI-GUIDE]: temperatura, caudal máximo, pressure advance, flow ratio, retracción.

### 9.2 Bambu Studio [BS `CalibrationWizardPresetPage.cpp`, `CalibUtils.cpp`]
- Flow Dynamics manual: DD 0–0,05 paso 0,005; Bowden 0–0,5 paso 0,05 (`#L2403-L2411`). Velocidad rápida = mín(pared exterior, caudal/sección); lenta = rápida/4 [BS `GCode.cpp#L3377-L3380`].
- Caudal máximo: `max − 5` … `max + 5`, paso 0,5 (`#L1677-L1684`); misma geometría que OrcaSlicer.
- Flow Rate: `flowrate-test-pass1.3mf` / `pass2.3mf`. Modificadores: **SIN VERIFICAR** (no se abrieron los `.3mf`).

### 9.3 Guía de Ellis
- Patrón de PA [ELLIS-JS]: 4 capas, 3 paredes, lado 30 mm, 90°, separación 2 mm, 100 mm/s, 1.ª capa 30 mm/s, ancho 112,5 %, PA 0–0,08 paso 0,005. Lectura: la esquina más afilada con menos defectos; afinar a intervalos de 0,001–0,002 [ELLIS-PA].
- Multiplicador de extrusión [ELLIS-EM]: cubos de 30×30×3 mm, primero pasos de 2 %, luego 0,5 %; se juzga la cara superior a la vista y al tacto; PA antes.
- Retracción [ELLIS-RETR]: DD empezar en 0,5 mm, pasos de 0,1, mantenerse por debajo de 1 mm; velocidad 30 mm/s; PA antes.

### 9.4 Qué se adopta
- Ancho 1,125 × boquilla (= 112,5 % de Ellis; coincide con la hipótesis del encargo).
- K por defecto 0–0,05 en 10 pasos para extrusor directo; 0–0,5 para Bowden (X2D).
- Chevrons a 90° y 3 paredes como referencia; el encargo pedía 2 paredes: se decide con la geometría delante en la fase 1.
- Retracción: los valores del encargo (0,2 · 0,5 · 0,8 · 1,2) quedan dentro del rango 0–2 de OrcaSlicer y alrededor del 0,8 del perfil; se escalan con la retracción de máquina por boquilla (5.2).
- Margen del caudal máximo: 10–20 %.

---

## 10. Huecos cerrados leyendo código

Todo en BS, commit `23a3375`.

### 10.1 Precedencia `inherits` / `include` / claves propias [`src/libslic3r/PresetBundle.cpp`]
La ruta activa es `load_preset_group` (`#L6788`; `PARALLEL_LOAD_PRESET 1` en `#L45`). `include` acepta cadena o array (`#L6937-L6945`). Orden, de menor a mayor precedencia:

1. **Base**: la configuración ya resuelta del padre (`inherits`, `#L6920`) o el preset por defecto si no hay padre (`#L6926-L6929`).
2. **Includes**, en el orden del array: de cada include solo se aplican las claves que **difieren del preset por defecto** (`#L6977-L6978`, comentario `#L6955`: «only its diff is applied»). Un include posterior pisa al anterior.
3. **Claves propias** del archivo, al final (`#L6985`).

Es decir: **propias > include (solo diferencias; gana el último) > inherits > defecto**.

- Un include puede tener a su vez `inherits`/`include` (se resuelve recursivamente, con detección de ciclos, `#L6911`, `#L6962-L6963`).
- Excepción: si el nombre del preset incluido contiene `gcode`, solo aporta sus claves propias, sin su herencia (`#L6987-L6988`, `#L6992-L6993`; «pure included gcode file», `#L7254`). Es el caso de los `"… template machine_start_gcode"`.
- Un include no encontrado se ignora con un aviso (`#L6958-L6960`); un `inherits` no encontrado hace fallar el preset (`#L6907`).

> Corrige el supuesto usado al extraer las tablas de las secciones 5 y 8 (que aplicaba el include completo). El importador de la fase 3 implementará esta regla exacta y las tablas se regenerarán desde BS-ACTIVO.

### 10.2 Tipo de placa
- Enum `BedType` [`src/libslic3r/PrintConfig.hpp#L303-L312`]: `btDefault=0`, `btPC=1`, `btEP=2`, `btPEI=3`, `btPTE=4`, `btSuperTack=5`, `bt3DEffect=6`.
- Cadena del enum [`PrintConfig.cpp#L1042-L1050`] — es el valor de `curr_bed_type` **dentro del G-code** (`PlaceholderParser.cpp#L954`) y el de `bed_type` en `model_settings.config` (`bbs_3mf.cpp#L8833-L8835`).
- Cadena «tipo G-code» [`PrintConfig.hpp#L471-L500`, `bed_type_to_gcode_string`] — es el valor de `bed_type` en `plate_N.json` (`Plater.cpp#L21125`).
- Clave de temperatura [`PrintConfig.hpp#L502-L546`, `get_bed_temp_key`, `get_bed_temp_1st_layer_key`].

| Enum | `curr_bed_type` / `model_settings.config` | `plate_N.json` | Clave de temperatura (+ `_initial_layer`) |
|---|---|---|---|
| `btPC` (1) | `Cool Plate` | `cool_plate` | `cool_plate_temp` |
| `btEP` (2) | `Engineering Plate` | `eng_plate` | `eng_plate_temp` |
| `btPEI` (3) | `High Temp Plate` | `hot_plate` | `hot_plate_temp` |
| `btPTE` (4) | `Textured PEI Plate` | `textured_plate` | `textured_plate_temp` |
| `btSuperTack` (5) | `Supertack Plate` | `supertack_plate` | `supertack_plate_temp` |
| `bt3DEffect` (6) | `3D Effect Plate` | `3d_effect_plate` | `effect_plate_temp` |

`app.curr_bed_type=4` en la configuración del usuario corresponde a `Textured PEI Plate`.

Sin verificar: la macro que construye los nombres del enum a partir del mapa (deducido de `serialize()`).

### 10.3 Variables derivadas del inicio [`src/libslic3r/GCode.cpp`, `_do_export`, `#L2900-L3213`]

| Variable | Cómo la calcula el laminador |
|---|---|
| `bed_temperature_initial_layer` / `bed_temperature` | Vector por filamento de la clave `_initial_layer` / normal de la placa actual (`#L3086-L3096`) |
| `bed_temperature_initial_layer_single` | Valor del filamento inicial; con `bed_temperature_formula = by_highest_temp` (H2D, H2C, X2D, H3C), el máximo entre los filamentos de la primera capa (`#L3089-L3097`, `#L4202-L4217`) |
| `first_layer_print_min` / `_size` | Caja de la unión de: caja XY de cada instancia de objeto (toda su altura) y envolvente convexa de la primera capa (objetos, soportes, falda, borde, torre de purga). **No incluye la línea de purga ni G-code personalizado** (`#L1982-L2001`, `#L2995-L3025`). Sin el desplazamiento de placa |
| `max_print_z` | `ceil` del `print_z` máximo (`#L3056-L3060`) |
| `first_layer_center_no_wipe_tower` | Centro de la unión de las cajas de primera capa de los objetos (`#L3064-L3070`) |
| `outer_wall_volumetric_speed` | `outer_wall_speed × mm3_per_mm` del flujo de pared exterior (ancho `outer_wall_line_width`, alto `layer_height`), limitado por `filament_max_volumetric_speed` (`#L532-L552`, `#L3147`) |
| `initial_extruder`, `initial_no_support_extruder`, `initial_filament_id`… | Primer filamento usado (`#L2869-L2958`) |
| `overall_chamber_temperature` | Máximo de `chamber_temperatures` **solo entre los filamentos usados en la placa** (`m_writer.extruders()`, `#L3075-L3077`, `#L3100`; releído en `master` `cf1945fdbc`, 2026-11-30). Contrastado con un archivo real de H2D con 5 filamentos cargados y 1 usado |
| `min_vitrification_temperature` | Mínimo de `temperature_vitrification` entre los filamentos usados (`#L3079-L3081`, `#L3102`) |
| `is_all_bbl_filament` | Todos los filamentos usados (`get_slice_used_filaments(false)`) con `filament_vendor == "Bambu Lab"` (`#L3111-L3114`) |
| `has_tpu_in_first_layer` | Según los filamentos de la primera capa (`#L3150-L3152`) |
| `filament_map` | El `filament_map` **ya repartido** por el laminador (`#L8517`), no el del proyecto: §13 ter |
| `total_layer_count` | Número de capas (`#L2975-L2985`) |

Consecuencias para este proyecto:
- El área que pasamos a `G29` debe ser la **caja de toda la matriz** (filas, torre y carriles de purga, que para nosotros son parte de la impresión), igual que el laminador pasa la caja de los objetos.
- `outer_wall_volumetric_speed` no existe en nuestra placa: se calculará con la fórmula del laminador a partir del perfil de proceso estándar del modelo, y se documentará como valor sintético.
- No se leyó el bloque `#L2503-L2900` ni `cal_non_support_filaments`; si el intérprete encuentra una variable no listada aquí, falla.

---

- `current_nozzle_id` del cambio de capa es el `group_id` de la boquilla del filamento: `GCode.cpp:5122` llama a `get_nozzle_id`, que devuelve `group_id` (`MultiNozzleUtils.cpp:630-634`), y `slice_info` escribe ese mismo `group_id` por filamento (`Format/bbs_3mf.cpp:876-883`). Commit `2273fab`, leído el 2026-12-08. Por eso, con `group_id` en el archivo, la boquilla no se adivina. En una H2D real con la segunda boquilla (sin publicar) el cuerpo original no trae `M109` ni `M900`: que esas órdenes de la placa actúen sobre la boquilla activa sigue SIN VERIFICAR en impresora.

## 11. Importar el resultado como preset de filamento

- `PresetBundle::import_presets` [BS `PresetBundle.cpp#L1236-L1321`] acepta JSON sueltos, `.bbscfg`, `.bbsflmt` y `.zip`.
- Requisitos de `import_json_presets` (`#L1323-L1434`): `version` válida; `name`; que la configuración contenga `filament_settings_id`; nombre distinto de un preset de sistema; si hay `inherits`, que exista.
- OrcaSlicer: mismos requisitos, extensiones `.orca_filament` y `.zip` [OR `PresetBundle.cpp#L2381-L2420`, `#L2585-L2625`].
- Formato real observado en los presets del usuario [USUARIO]: `filament_extruder_variant`, `filament_settings_id`, `from: "User"`, `inherits`, `name`, `version`, más solo las claves modificadas.

**Viable**: se exportará un JSON con `inherits` al perfil base elegido y las claves `nozzle_temperature`, `filament_flow_ratio`, `filament_max_volumetric_speed` y `filament_retraction_length`. El K no tiene clave en Bambu Studio (se introduce en la ranura del dispositivo); en OrcaSlicer sí (`pressure_advance`, `enable_pressure_advance`). Sin probar la importación.

---

## 12. Envío a la impresora [WIKI-QUICK, WIKI-PRINT, BS `SelectMachine.cpp#L760-L800`]

- Abrir el `.gcode.3mf` en Bambu Studio y usar «Print plate», o copiarlo a la tarjeta y elegirlo en «Print Files».
- Opciones del diálogo: «Timelapse», «Auto Bed Leveling», «Flow Dynamics Calibration», «Nozzle Offset Calibration» (si la impresora lo admite).
- Imprimir desde USB o desde Bambu Handy con un archivo local: **SIN VERIFICAR**.

---

## 13. Configuración real del usuario [USUARIO]

- Impresoras: P1S (`C12`) y H2D (`O1D`), boquilla 0,4, boquillas H2D `Standard,Standard`, placa `Textured PEI Plate`.
- El preset de máquina del P1S («Bambu Lab P1S 0.4 nozzle - Copy») sobrescribe `layer_change_gcode`.
- Opciones de envío guardadas: `flow_cali: auto` en ambas.
- No hay `.gcode.3mf` laminados en disco.

---

## 13 bis. Hallazgos con un archivo real (fase 2)

Archivo del usuario (una torre de temperatura de su menú de calibración) — H2D 0,4, PEI texturizada, PLA, laminado con **OrcaSlicer 2.3.2**. Copia en la carpeta privada de fixtures, que no se sube.

- **Estructura**: coincide con §1.2 (15 entradas). MD5 guardado = MD5 real, 32 hex en mayúsculas sin salto de línea. `Application` = `BambuStudio-2.3.2`. `slice_info.config` con `printer_model_id` = `O1D`, en el orden de §1.3.
- **OrcaSlicer 2.3.2 no escribe** `; MACHINE_START_GCODE_END` ni `; MACHINE_END_GCODE_START`. El modo plantilla no puede depender de esos marcadores.
- **El inicio y el fin llevan valores calculados de la pieza**: la orden de nivelado `G29` (con la caja de la primera capa más 2 mm por lado) y la subida final de Z (altura máxima de la pieza más 0,5). Reutilizarlos literalmente con otra geometría es peligroso → **el modo plantilla reinterpreta las plantillas**, no copia el texto.
- **`project_settings.config` guarda las plantillas sin expandir** (`machine_start_gcode`, `machine_end_gcode`, `layer_change_gcode`, `time_lapse_gcode`) junto a los 607 ajustes. Es lo que permite reinterpretar.
- **Semántica del intérprete confirmada** contra este archivo (inicio de 483 líneas y final de 74, idénticos):
  - los reales se escriben con 6 cifras significativas;
  - un índice fuera de rango devuelve el primer elemento (`nozzle_temperature_initial_layer[-1]` devuelve el primero);
  - una etiqueta `{if}`/`{endif}` sola en su línea deja la línea vacía;
  - el laminador intercala después líneas `M73 P.. R..` que no son de la plantilla.
- **Variables derivadas deducidas** (y verificadas por coincidir): `flush_temperatures` = `nozzle_temperature_range_high` cuando `filament_flush_temp` es 0; `flush_volumetric_speeds` = `filament_max_volumetric_speed` cuando `filament_flush_volumetric_speed` es 0; `first_filaments` = `-1,0` (la impresión usó el segundo extrusor); `is_all_bbl_filament` falso con `filament_vendor` distinto de «Bambu Lab».
- **Órdenes del cuerpo vistas en G-code real para H2D**: `M106 S<0-255>` (ventilador de pieza), `M106 P2 S…` (auxiliar), `M204 S<mm/s²>` (aceleración), `M104 S<t>` (temperatura sin esperar), `M73 L<n>` y `M991 S0 P<n>` en cada cambio de capa, `M981 S1 P20000` (detector de espagueti, lo activa el laminador tras el inicio).

### Tres archivos más: Bambu Studio 02.09.02.62 (H2D 0,4; P1S 0,4; P1S 0,6)

La misma pieza laminada para las dos impresoras, con varios filamentos cargados. Confirmado al reproducir sus inicios y finales:

- **Filamento en uso**: la pieza se imprime con el filamento que indica `first_extruder` en `plate_1.json`, no con el primero. Las variables `initial_*` valen ese índice, y `[variable]` sin índice sobre un vector da el elemento de ese filamento (`M104 S[nozzle_temperature_initial_layer]` da la temperatura del TPU cuando va en tercera posición).
- **Ajustes por variante de extrusor** (H2D): `nozzle_temperature` y demás ajustes de filamento vienen una vez por variante («Direct Drive Standard», «High Flow»…): 11 elementos para 5 filamentos. `filament_self_index` dice a qué filamento pertenece cada uno; se usa el de la variante de la boquilla (`extruder_type` + `nozzle_volume_type`).
- **`outer_wall_volumetric_speed`**: la fórmula de §10.3 (velocidad de pared exterior × sección de Flow, limitada por el filamento) reproduce el inicio del P1S.
- **Variables de boquilla de la H2D**: `initial_no_support_hotend` = −1 (la orden `M620.11` del inicio lleva ese -1); `nozzle_diameter_at_nozzle_id` = `nozzle_diameter`; `max_print_z` = altura máxima redondeada hacia arriba.
- **El final de la H2D incluye su propio `M73 P100 R0`**: al comparar solo se pueden ignorar las líneas de progreso que sobran, no todas.
- Los dos archivos de P1S usan el preset de sistema «Bambu Lab P1S 0.x nozzle»; el preset «- Copy» del usuario, con `layer_change_gcode` propio, **no** se ha probado.

Sin verificar con archivo real: modelos distintos de H2D y P1S; la temperatura de cámara cuando hay varios filamentos (se toma el máximo de todos, según §10.3; los archivos no lo distinguen); la rama `max_print_z < 145` del inicio de la H2D. Si una plantilla usa una variable que no sabemos calcular, se rechaza.

---

## 13 ter. Dos boquillas: reparto de filamentos y valores por boquilla [BS-2273]

Rutas relativas a `src/libslic3r/` del commit de `FUENTES.md`.

**Reparto** (`filament_map`: boquilla, desde 1, de cada filamento):
- En los modos automáticos lo calcula `GCode/ToolOrdering.cpp:3703-3714` y lo guarda `Print::update_filament_maps_to_config` (`Print.cpp:3233-3312`) en la configuración completa del laminado.
- El `CONFIG_BLOCK` del G-code es esa configuración completa (`GCode.cpp:2715-2750`) y las plantillas leen ese mismo valor (`GCode.cpp:8517`). **Es la fuente que usa la herramienta.**
- `model_settings.config` (`Format/bbs_3mf.cpp:8887-8897`) y `slice_info.config` (`:9222-9229`) llevan `filament_maps` de la placa; en modo automático la interfaz copia a la placa el resultado del laminado (`../slic3r/GUI/BackgroundSlicingProcess.cpp:244-247`). Deben coincidir con el del G-code; si no, se rechaza.
- `project_settings.config` guarda el del proyecto, que en modo automático puede ser otro (visto en un archivo real de H2D). No se usa si el G-code trae el suyo.

**Qué valor corresponde a la boquilla que imprime:**
- Ajustes de proceso y de máquina por variante: el índice es el primero cuya `*_extruder_variant` es «`extruder_type` `nozzle_volume_type`» del extrusor y cuyo `*_extruder_id` es ese extrusor (`PrintConfig.cpp:9438-9470`; listas de claves en `:8804-8955`; `machine_max_*` lleva dos valores por variante, `PrintApply.cpp:1442`). El laminador usa ese índice por filamento (`Print.cpp:1361-1364`, `:3263-3283`; `GCode.cpp:1589`).
- Ajustes de filamento por variante: la de la boquilla de cada filamento, buscada por `filament_self_index` (`Print.cpp:3263-3284`).
- Con una sola boquilla también se elige fila si `extruder_variant_list` trae más de una variante (`PrintApply.cpp:1438-1445`; `PrintConfig.cpp:9415-9436`). La herramienta lo aplica cuando `printer_extruder_variant` tiene más de un elemento, con el extrusor 1. En los laminados de una boquilla de la CLI que la herramienta acepta, velocidades, aceleraciones, retracción y salto coinciden con el `CONFIG_BLOCK`.
- `outer_wall_volumetric_speed` usa `outer_wall_speed` del extrusor (`GCode.cpp:532-551`). Se calcula en float de 32 bits: ancho, altura, velocidad y tope entran como `float`, la sección se redondea a `float` (`Flow.cpp:235-246`) y el producto también (`GCode.cpp:548`); la plantilla opera después en `double` (Bambu Studio 2273fab). La ruta de `.gcode` de texto sigue en `double`: en OrcaSlicer está SIN VERIFICAR y el texto de Bambu Studio no se ha cambiado. X1 0,6 solo está medido con archivos de la línea de órdenes del laminador.
- `filament_volume_map` guarda el número de `NozzleVolumeType` (`PrintConfig.hpp:383-391`; nombres en `PrintConfig.cpp:1106-1113`).
- El `group_id` de cada `<filament>` y cada `<nozzle id extruder_id>` de `slice_info.config` salen del mismo reparto que `initial_nozzle_id` (`Format/bbs_3mf.cpp:874-883`, `:9286-9293`, `:9317-9323`; `MultiNozzleUtils.cpp:1160-1167`). Con ellos se fija la boquilla cuando el inicio no la distingue.
- Cada `<nozzle>` de `slice_info.config` lleva `nozzle_diameter` y `volume_type` (nombre, p. ej. «Standard»): `MultiNozzleUtils.cpp:1160-1167`, `PrintConfig.cpp:1232-1239`. Si no son los de `project_settings.config` para su extrusor, o el `nozzle_diameter` del `CONFIG_BLOCK` difiere (comparado como número), se rechaza.
- El ventilador auxiliar (`M106 P2`/`P10`) depende de la máquina, no de la boquilla (`PrintConfig.cpp:8587-8607`).
- Las calibraciones de Bambu Studio fijan K con `M901 P0.75 K` en Bowden (`Calib.cpp:460`, `GCodeWriter.cpp:343-344`).
- Reparto dinámico: `slice_info` lo declara (`Format/bbs_3mf.cpp:9212-9215`); la clave `enable_filament_dynamic_map` se define en `PrintConfig.cpp:5968-5971`. Que el `CONFIG_BLOCK` la ponga a 1 en un laminado dinámico: SIN VERIFICAR.
- Contraste con archivos reales de H2D: la regla del índice, aplicada a los dos ajustes de máquina que difieren por variante en ellos, da lo mismo que el `CONFIG_BLOCK`. Los ajustes que usa la placa son iguales en las dos boquillas en esos archivos: con valores distintos solo está probado con tests.
- `first_filaments` va por extrusor físico, `physical_extruder_map[extrusor]` (`GCode.cpp:2913-2926`); `initial_nozzle_id` es el `group_id` de la boquilla (`:2953-2956`).
- Con `single_extruder_multi_material` = 1 el laminador no añade `T` a `M104`/`M109` (`GCodeWriter.cpp:166-173`): las órdenes del cuerpo van a la boquilla activa, la que dejó el inicio.

**Decisiones propias:** si no se puede elegir el índice, solo se acepta cuando todos los valores son iguales; se rechazan el reparto dinámico, la boquilla Bowden en máquinas de dos o con varias variantes, las boquillas de distinto diámetro y los tipos de boquilla que no sean Standard, High Flow, TPU High Flow o E3D High Flow. La cama sigue siendo la zona común a los dos extrusores. Con dos boquillas, los ajustes del filamento que imprime tienen que ser los de la variante de su boquilla: sin poder colapsar, se exige que su posición sea la de esa variante; sin `filament_extruder_variant`, solo se acepta la boquilla Standard (cómo escribe Bambu Studio un archivo sin esas listas: SIN VERIFICAR). Con dos boquillas se rechaza el archivo si lo que se copia tal cual alrededor del inicio y del final lleva `T<n>`, `M620`/`M621` o `M104`/`M109` con `T` (que Bambu Studio llegue a escribirlas ahí: SIN VERIFICAR; los archivos reales revisados no las traen).

**SIN VERIFICAR:** que `M900 K` del cuerpo actúe sobre la segunda boquilla de la H2D; que el firmware aplique al cuerpo la boquilla que dejó activa el inicio. Nada de esto está probado en impresora.

---

## 13 quater. Retracción y salto que anula el filamento [BS-2273]

Rutas relativas a `src/libslic3r/` del commit de `FUENTES.md`.

- Las claves anulables son `filament_extruder_override_keys` (`PrintConfig.cpp:77-97`); se definen como anulables en `:7803-7855`.
- `nil` no anula: queda el valor de impresora del extrusor del filamento (`Config.hpp:773-812`, `apply_override`). Con variantes, la fila de máquina es la de su variante (`PrintConfig.cpp`, `filament_override_default_indices`; llamada desde `PrintApply.cpp`).
- Los ajustes de filamento van por variante (`filament_options_with_variant`, `PrintConfig.cpp:8848`) y los de impresora por boquilla (`printer_options_with_variant_1`, `:8909-8934`, que incluye `deretraction_speed` y `retract_restart_extra`).
- Velocidades enteras (`floor(v + 0.5)`); desretracción 0 = la de retracción (`Extruder.cpp:206-215`).
- Al desretraer se empuja lo retraído más `retract_restart_extra` (`GCodeWriter.cpp:880-889`, `:934-947`).
- El salto es `z_hop` del filamento (`GCodeWriter.cpp:495`).

| Clave (anulable con `filament_`) | La placa | Qué hace |
|---|---|---|
| `retraction_length` | la emite | usa la del filamento; la torre pone las suyas. Lo que ven el inicio y el final: §13 quinquies |
| `retraction_speed` | la emite | usa la del filamento |
| `deretraction_speed` | la emite | usa la del filamento |
| `z_hop` | la emite | usa la del filamento |
| `retract_restart_extra` | no | si el valor efectivo no es 0, se rechaza (en los perfiles de fábrica de Bambu Studio instalados solo hay 0 y `nil`) |
| `z_hop_types` | no | la placa sube siempre en vertical |
| `retract_lift_above`, `retract_lift_below` | no | la placa salta a cualquier altura |
| `retraction_minimum_travel` | no | la placa usa su umbral de 2 mm |
| `wipe`, `wipe_distance`, `retract_before_wipe` | no | la placa no limpia al retraer |
| `retract_when_changing_layer` | no | la placa no lo consulta |
| `retract_length_toolchange`, `retract_restart_extra_toolchange` | no | un solo filamento |
| `long_retractions_when_cut`, `retraction_distances_when_cut` | solo en el inicio y el fin de la plantilla | sin cambios; los vigila la autocomprobación |

**OrcaSlicer** (`d2f99d0`; leído con un lector que resume la página, sin releer línea a línea): `Extruder.cpp` redondea igual, usa 0 = velocidad de retracción y empuja lo retraído más el extra; `PrintApply.cpp` (`print_config_diffs`) aplica `filament_<clave>` sobre la clave de impresora. Su lista de claves anulables y su tratamiento de `nil`, leídos en OrcaSlicer `8f7fe7b` (auditoría del 9-12-2026): `PrintConfig.cpp:9341-9362` (la lista), `PrintApply.cpp:289-322` y `Extruder.cpp:225-239`; la lista es la misma en `d2f99d0`. Que coincidan en todo con los de Bambu Studio no se ha comparado clave a clave: **SIN VERIFICAR**.

**PrusaSlicer** (`version_2.9.3`, mismo tipo de lectura): `PrintApply.cpp` (`print_config_diffs`) aplica `filament_<clave>` si no es `nil`; `Extruder.cpp` usa `retract_speed`, `deretract_speed` (0 = la de retracción) y `retract_restart_extra`. El salto sale de `retract_lift`, salvo con `travel_ramping_lift` activado: entonces la altura es `travel_max_lift` (`GCode/Travels.cpp`, `get_elevated_traval_params`), y las tres admiten `filament_<clave>` (`Preset.cpp`). La placa toma esa altura y la sube en vertical, sin la rampa (`travel_slope`). Leído con un lector que cita líneas sueltas. Releído en `version_2.9.7` (`450d70d`, auditoría del 9-12-2026): `Extruder.cpp`, `GCode/Travels.cpp` y `PrintApply.cpp` son iguales a los de 2.9.3 y hay una segunda regla del salto fuera de esa función (`Travels.cpp:369-382` y `:432-437`): no se salta por debajo de `retract_lift_above` ni por encima de `retract_lift_below`. La placa no la aplica.

---

## 13 quinquies. Lo que ven las plantillas de inicio y final [BS-2273]

Bambu Studio, commit `2273fab`; rutas relativas a `src/libslic3r/`. P3C, H3C y X1 0,6 solo se han medido con archivos laminados por la línea de órdenes, no desde la ventana del laminador. Nada está verificado en impresora.

Versión del laminador usada: las comprobaciones con la línea de órdenes de esta sección se hicieron con el binario de Bambu Studio 02.09.02.65 (`7aff212`, instalado el 8-12-2026), no con la .62 que firma `2273fab`. Entre `2273fab` y `7aff212` cambian 5 archivos y ninguno toca lo leído aquí. Los laminados anteriores a esa actualización son de la .62.

**Fila de la variante (una boquilla).**
- Con más de una variante, el laminador reduce las opciones de máquina y de proceso a la fila elegida antes de guardar la configuración completa (`PrintApply.cpp:1438-1445`, `:1668`), y las plantillas resuelven contra ella (`PrintBase.hpp:388`, `PlaceholderParser.cpp:749-757`).
- La herramienta pasa a las plantillas esa fila. Solo reduce las claves de `NOZZLE_VECTORS`; una plantilla que lea otra clave con filas distintas ve el vector entero y, si no cuadra, se rechaza.
- Con dos boquillas las plantillas siguen recibiendo el vector entero: diferencia con el laminador sin medir.

**Retracción (`retraction_length`).**
- El laminador resuelve el valor de cada filamento (el suyo o, con `nil`, el de máquina) y lo pasa a las plantillas solo si el vector resuelto difiere del que ya tenía (`PrintApply.cpp:243-246`, `:1649-1662`; `PrintConfig.cpp:11046-11083`). Si no, la plantilla lee el de máquina. El cuerpo usa siempre el del filamento.
- En un proceso recién arrancado, el valor anterior es el de partida, `{0.8}` (`PrintConfig.cpp:5799`): la plantilla ve el de máquina solo con un único filamento cargado cuyo valor resuelto es 0,8.
- Comprobado con la línea de órdenes del laminador (filamento / máquina → inicio): 0,8 / 1,2 → 1,2; 0,4 / 1,2 → 0,4; `nil` / 1,2 → 1,2; 1,2 / 0,8 → 1,2; 0,8 / 1,2 con dos filamentos cargados → 0,8.
- **SIN VERIFICAR: la ventana del laminador.** Según el fuente, el resultado depende de lo laminado antes en la misma sesión: al relaminar tras un cambio, la anulación ya no es «nueva» y la plantilla vería el valor de máquina. La herramienta prueba primero la regla del proceso recién arrancado y, solo si la autocomprobación falla, el valor sin la anulación del filamento (el de máquina); la placa escribe inicio y final con el que haya cuadrado, y el cuerpo usa siempre el del filamento. Con cualquier otro valor se rechaza. Probado con tests y con archivos editados a mano, no con uno de la ventana.
- **SIN VERIFICAR:** el modo de varios diámetros de boquilla (`apply_multi_nozzle_retraction_length`) y las demás claves anulables dentro de las plantillas.

**Cabezal (`initial_no_support_hotend`, `first_non_support_hotend`, `current_hotend`).**
- Vale -1 salvo reparto dinámico (`GCode.cpp:118`, `:2935-2950`), tenga la máquina uno o dos extrusores. `slice_info.config` declara el resultado en `enable_filament_dynamic_map` (`Format/bbs_3mf.cpp:9213`), que no es la opción del mismo nombre del `CONFIG_BLOCK`.
- Solo puede ser dinámico con más de un `nozzle_diameter` (`Print.cpp:1308-1322`) y algún filamento que vaya a más de una boquilla (`MultiNozzleUtils.cpp:282-341`).
- Con `false` la herramienta usa -1; con cualquier otro valor rechaza; sin la clave se comporta como antes.
- Los laminados guardados de la línea de órdenes declaran `false` y escriben H-1. La rama dinámica, con número, está solo leída: SIN VERIFICAR.
- **SIN VERIFICAR:** tras un cambio de herramienta, `current_hotend` se asigna sin esa regla (`GCode.cpp:8869`). Una plantilla que lo use así y no cuadre se rechaza.
- **SIN VERIFICAR:** qué hace el firmware con H-1 en una máquina con cambiador de boquillas.

---

## 13 sexies. Ventiladores auxiliares del cuerpo [BS-2273]

- Con `auxiliary_fan` = 1 existe siempre `M106 P2`; `M106 P10` se añade con `aux_fan_independent_control` (ajustes `optional_*` propios, H3C) o con `sync_auxiliary_fan_to_second_fan` (copia la velocidad de P2, P3C) (`PrintConfig.cpp:8587-8607`, `GCodeEditor.cpp:470-503`).
- El valor es `255 × % / 100` truncado (`GCodeWriter.cpp:1023-1027`).
- La placa enciende cada ventilador en la capa que pide el perfil (`close_…_first_x_layers`, contada desde 0 en cada fila y en la torre; `calc_aux_fan_speed`, `GCodeEditor.cpp:360-375`), siempre que las capas cerradas vayan a 0 y la rampa no actúe (capa plena <= cerradas + 1, `:369`); en los demás casos no lo enciende y avisa (`aux-fan`). Con `;not reset fan` (P2S, X2D) lo gobierna el cambio de capa de la propia impresora.
- Aceleración de la torre (rotulada «Inner wall»): `inner_wall_acceleration` fuera de la primera capa (`GCode.cpp:7557-7558`), recortada a la máxima de la máquina.
- Efecto en impresora: SIN VERIFICAR.

## 14. Lista completa de SIN VERIFICAR

Los de la retracción, el reparto dinámico y el cabezal en las plantillas están en §13 quinquies y los de los ventiladores en §13 sexies.

1. Qué valida el firmware del `.gcode.3mf` (claves de `project_settings.config`, miniaturas, `printer_model_id`, `bed_type`, orden de metadatos).
2. Qué compara el control de MD5 del envío.
3. Si el firmware usa `HEADER_BLOCK`, `M73 L` y `M991` (solo lo afirma bambox).
4. Cadencia de los `M73 P/R` intermedios.
5. CLI de Bambu Studio sin pantalla / en Docker; `printer_model_id` en la CLI.
6. Significado de `L`, `M`, `S`, `C`, `R` en `M900`; de `M983`, `M983.3`, `M984`, `M901 P0.75`.
7. Si el K de la ranura sobrescribe un `M900` del cuerpo con la calibración automática apagada.
8. Efecto del `M983.3` del inicio de H2D/P2S con la casilla apagada.
9. Temperaturas máximas y cerramiento de X1/X1C, X1E, P1S, P1P; cerramiento de A2L; calefacción de cámara de P2S.
10. Compatibilidad de AMS por modelo.
11. Modificadores de flujo de los `.3mf` de calibración de Bambu Studio.
12. Rangos de PA típicos por material o por tipo de extrusor en fuentes oficiales (no existen en perfiles).
13. Temperatura de SuperTack según la wiki (el perfil base pone 45).
14. Impresión desde USB y Bambu Handy con archivo local.
15. Importación real del preset exportado (formato leído, no probado).

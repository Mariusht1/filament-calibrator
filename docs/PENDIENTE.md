# Pendiente

Lo acordado y aún no hecho. Lo ya construido (lectura de `.gcode` de texto de Orca, Bambu Studio y PrusaSlicer, y su generación) se cuenta en `VALIDACION.md`; aquí queda lo que falta probar o decidir.

## 1. Perfil de filamento completo

**Objetivo**: que con pocas impresiones se ajusten todos los apartados relevantes del perfil de un filamento. Sin un buen perfil, el resto de la herramienta no sirve.

Hoy la placa cubre cinco: temperatura, flow ratio, K, caudal máximo y retracción. **Ninguno está aún contrastado con una impresión real**; hasta que lo esté, no se añaden más.

Candidatos, por orden de coste:

| Ajuste | Cómo | Estado |
|---|---|---|
| Ventilador de pieza | Una columna más por fila, con varios porcentajes | Por decidir |
| Flujo de puente | Variar el flujo en puentes (la torre única ya no hace ninguno) | Por decidir |
| Voladizos | Añadir escalones inclinados a la torre | Por decidir |
| Compensación de contracción | Pieza de medida conocida; hace falta calibre | Por decidir |
| Caudal máximo en altura | Pasar la prueba a la torre, con extrusión continua (ver abajo) | Depende de la primera impresión |
| Temperatura de cama | No cabe en una sola impresión: cambiarla tarda y afecta a lo ya impreso | Descartado en esta placa |
| Resonancias | Es de la máquina, no del filamento | Fuera de alcance |

**Duda abierta sobre el caudal máximo**: las barras son tramos de 16 mm. El fusor tiene una reserva de material fundido que puede aguantar un tramo corto a un caudal que no sostendría en continuo, así que la prueba plana puede dar un valor optimista. Bambu Studio y OrcaSlicer la hacen en altura, con una espiral continua. Se decide con la primera placa impresa.

Además, del paso «Leer el resultado»:

- Exportar el preset de filamento listo para importar. El formato está leído en el código, pero nunca se ha importado, y en la H2D los valores van por variante de boquilla.
- Dibujos de «bien / mal» por prueba, a partir de fotos de placas reales.

## 1b. `.gcode` de texto de OrcaSlicer y Bambu Studio

**Estado (2-12-2026): en `main`, probado con tests sobre archivos sintéticos; SIN PROBAR con un archivo real ni en impresora.** Detalle en `VALIDACION.md` y `FUENTES.md`. En la web no hay selector: se reconoce por la línea `; CONFIG_BLOCK_START`.

SIN VERIFICAR (hace falta un `.gcode` de texto real de Orca y otro de Bambu Studio, sin subirlos ni citarlos):

1. Cualquier archivo real de estos laminadores en texto.
2. Que `use_relative_e_distances` se serialice con ese nombre y valor «1» (se exige; sin él se rechaza).
3. El orden de `before_layer_change_gcode`, `time_lapse_gcode` y `layer_change_gcode` respecto al salto de Z, y el `layer_num` de la primera capa (solo se contrasta la segunda).
4. Los tipos de opción en versiones de Orca distintas de `d2f99d0`, y las opciones vectoriales que no se registran con `this->add("clave", coTipo`.
5. `bed_temperature_initial_layer_single`, `curr_bed_type` y el resto de `derivedStatic` en Orca (la regla viene de Bambu Studio).
6. `M204 S` en Klipper (Orca escribe `SET_VELOCITY_LIMIT`) y `M900 K` sin `T` en marlin2; en la disposición A, la placa escribe `M400` + `M900 K` y Orca `M900 K… L1000 M10`.
7. `nozzle_height` frente a `extruder_clearance_height_to_rod` para el validador `head-clearance`.
8. Efecto de quitar `EXCLUDE_OBJECT_DEFINE` y `M486`; contenido de `file_start_gcode`, que se copia sin comprobar.
9. Que Orca escriba los mismos nombres de rol (`Outer wall`, `Inner wall`, `Bridge`, `Internal solid infill`) que Bambu Studio.
10. Cuántos perfiles reales se rechazan por `first_layer_print_*`, `time_lapse_gcode`, `before_layer_change_gcode`, más de un filamento o `use_relative_e_distances`: no medido. La mayoría de las exportaciones de Bambu Studio con AMS cargada se rechazan por la regla de un solo filamento.

## 2. Impresoras Prusa

**Estado (30-11-2026): se genera desde la línea de órdenes, probado con tests; SIN PROBAR en impresora y sin abrir en el visor de PrusaSlicer.** En la web no hay selector: el archivo se reconoce solo por su contenido (ya en `main`).

```
node cli/calib.ts --template <tu_pieza.gcode> -o <placa.gcode> --svg <vista.svg> --legend <hoja.md>
```

Qué hace `core/src/prusa.ts`:

- Lee un `.gcode` de texto de PrusaSlicer de una sola herramienta y se niega a seguir si no reproduce línea a línea su inicio, su fin y su cambio de capa. Con falda o borde no los reproduce: hay que laminar una pieza sola, sin falda ni borde.
- Impresora y filamento salen de la configuración del archivo. PrusaSlicer no guarda rango de temperaturas por filamento: se admite ±20 °C sobre la del perfil (decisión nuestra, no un dato de Prusa). Máximos de boquilla, cama y caudal del hotend: SIN VERIFICAR.
- El inicio se recalcula con el área de nuestra placa (`M555`, limpieza de boquilla); el fin, con la altura de la torre. Antes del fin se retrae, como hace el laminador.
- Cuerpo: `M572 S` para K, `M204 P` con `first_layer_acceleration` y `default_acceleration`, `M106 S`/`M107`, `;LAYER_CHANGE`, `;Z:`, `;HEIGHT:`, `;TYPE:`, `;WIDTH:`, `M73 P/R` y `M73 Q/S`. Todo con la forma vista en el archivo real.
- Chevrons de K: si el perfil trae `M572 S<k>`, van de 0 a 2·k en 11 pasos, y el resto de la placa se imprime con k.
- Se quitan las miniaturas y las etiquetas de objeto (`M486`) de la pieza original; los metadatos finales (filamento, tiempo) se recalculan y el bloque de configuración se conserva.

Sin verificar, además de lo de abajo: que el firmware acepte capas que vuelven a bajar en Z (cada fila empieza de nuevo en la primera capa); que la holgura `extruder_clearance_height`/`radius` del perfil sirva para nuestro control de choques; el tiempo estimado, que no cuenta aceleraciones ni calentamientos.

Lo que sigue es el análisis previo, del mismo día, contra la documentación oficial de Prusa.

Lo que ya vale tal cual:

- El generador de la placa, la colocación en cama y el validador no dependen de la marca.
- La orden de pressure advance está prevista por firmware: `M900 K` para el firmware de 8 bits (MK3/MK3S+) y `M572 S` para el firmware Buddy (MK4, XL, MINI), según la documentación de órdenes de Prusa. Core One: SIN VERIFICAR.

Lo que habría que construir:

| Pieza | Por qué |
|---|---|
| Lector de `.gcode` de PrusaSlicer | Prusa no usa `.gcode.3mf`. Habría que leer la configuración y las plantillas de inicio y fin del propio `.gcode` |
| Ampliar el intérprete de plantillas | El dialecto de PrusaSlicer tiene más que el de Bambu Studio: expresiones regulares (`=~`), `and`/`or`, conversión a entero, redondeo, relleno con ceros. Verificado en su documentación de macros |
| Salida en `.gcode` de texto | Sin empaquetado 3MF ni MD5 |
| Nombres de ajustes distintos | `bed_shape`, `temperature`, `first_layer_temperature`… en lugar de los de Bambu |

### Leído en un archivo real (30-11-2026)

`.gcode` de texto del usuario: PrusaSlicer 2.9.7, `Original Prusa XL Input Shaper 0.4 nozzle`, PLA, una sola herramienta. Se leyó y se usó para las pruebas del intérprete; no se ha impreso nada.

- **Las plantillas vienen sin expandir**, al final del archivo, entre `; prusaslicer_config = begin` y `end`: `start_gcode`, `end_gcode`, `before_layer_gcode`, `layer_gcode`, `start_filament_gcode`, `end_filament_gcode`, con `\n` escapado. El método de reinterpretar y autocomprobar es aplicable.
- El inicio y el fin expandidos se localizan: empiezan en `;TYPE:Custom`; el inicio acaba en el primer `;LAYER_CHANGE`.
- El inicio depende de nuestra geometría (`first_layer_print_min/max` → `M555`, limpieza de boquilla), igual que en Bambu.
- **Autocomprobación superada (30-11-2026, `core/test/prusa.test.ts`)**: el intérprete, ampliado con `and`/`or`/`not`, `=~`, `!~` e `is_nil()`, reproduce línea a línea el inicio (69 líneas, sin contar las `M73` de progreso), el G-code de inicio del filamento y el fin de este archivo. Es «probado con tests» sobre un solo archivo; la línea de órdenes ya genera desde un `.gcode` de PrusaSlicer, sin probar en impresora.
- Límites de esa prueba: las expresiones regulares solo se aceptan cuando coincidencia completa y parcial dan lo mismo (no se ha leído cuál aplica PrusaSlicer; si difieren, error); `is_nil()` solo se ha ejercitado con valor definido (`idle_temperature`); el área de primera capa se toma del contorno del objeto (`objects_info`), que aquí coincide porque no hay falda ni borde.
- Variables que hay que calcular nosotros: `first_layer_print_max`, `print_bed_min/max`, `initial_tool`, `filament_notes`, `filament_abrasive`, `nozzle_high_flow`, `idle_temperature`, `z_offset`, `layer_z`, `max_print_height`, `filament_extruder_id`.
- Órdenes del cuerpo distintas a Bambu: pressure advance `M572 S` (sale del G-code de filamento); aceleración `M204 P…` (impresión) y `T…` (desplazamiento); progreso `M73 P/R` y `M73 Q/S`; marcas `;TYPE:`, `;WIDTH:`, `;HEIGHT:`, `;Z:`; `G92 E0.0` en cada capa.
- La purga del inicio se hace fuera de la cama: es del inicio de Prusa, no nuestra.
- Cama 360 × 360, altura 360; el fin sube Z con `max_layer_z` y `max_print_height`.

Sin verificar, y decisivo:

- Desde PrusaSlicer 2.7 el G-code se exporta **binario** (`.bgcode`) por defecto. Se puede desactivar en Configuración → Preferencias → Otros («Use binary G-code when the printer supports it»). Leer el binario sería trabajo aparte.
- Las plantillas reales de MK4S y Core One, y qué valida el firmware (`M862.x`: modelo, boquilla, versión).

- XL con varias herramientas (cambio de herramienta, `T<n>`): el archivo leído no tiene ninguno.

**Cómo cerrarlo**: abrir la placa generada en el visor de PrusaSlicer y, si se ve bien, imprimirla en la XL vigilando el inicio y la primera fila. Sin imprimir en la XL no se puede marcar nada como verificado.

## Cuerpo de la placa: diferencias conocidas con Bambu Studio (08-12-2026)

Vistas comparando laminados de la línea de órdenes con la placa. Nada verificado en impresora.

- Salto en Z fijo de la herramienta, en vertical: no usa `z_hop_types` ni siempre `z_hop` del perfil.
- Retracción sin barrido (`WIPE`), desplazamientos sin aceleración propia, sin `M1003 S1` ni G-code de timelapse o detección en el cuerpo.
- Prueba de caudal hasta 1,3 veces el máximo del filamento; sin caudal en `OFFICIAL_LIMITS` (X1E, P1S, P1P, X1, P3C y P2S, entre otras; 28 y 32 mm³/s de A1 mini, A1 y X1 Carbon sin fuente) no se recorta al máximo del hotend. Añadir límites solo con la ficha oficial leída.
- Caudal máximo del H2D (40 mm³/s): es el del hotend estándar y se aplica también con la boquilla «High Flow», que la ficha oficial da en 65 mm³/s (`TDS.pdf` enlazado desde la página del H2D en la tienda de Bambu, leído en la auditoría del 9-12-2026). La prueba de caudal se recorta de más, en la dirección segura. Pendiente de decidir si el límite va por `nozzle_volume_type` (40 estándar, 65 High Flow; «E3D High Flow» y «TPU High Flow» sin cifra oficial: 40).
- Con filtrado de aire, Bambu Studio añade `M106 P3` después de `EXECUTABLE_BLOCK_END` (`GCode.cpp:3685-3692`) y la placa no. Si la impresora lo ejecuta: SIN VERIFICAR.
- Ventilador auxiliar con rampa que actúa (capa plena > cerradas + 1) o con velocidad propia en las capas cerradas: la placa no lo enciende (avisa).
- Con retracción 0, el laminador escribe `E-0` (`PlaceholderParser.cpp`, `ostringstream` de `-0.0`) y la herramienta `E0`: el archivo se rechaza.


## Espera al enfriar en Klipper con macros de fabricante: decisión del usuario (9-12-2026)

- En la configuración de la BLOCKS RF50 (`BlocksTechnology/RF50-Klipper`, `main` `9bf8761`, `config/marlin-klipper-compatibility.cfg:27-48`), `M109` es una macro: fija `M104` y espera con `TEMPERATURE_WAIT` entre S y S+5. Al bajar 5 °C la condición ya se cumple y no espera a enfriar. El `M109` nativo de Klipper con control PID sí espera (`klippy/extras/heaters.py:232-235`, Klipper `f7e0207`).
- La herramienta emite `M109 S` en Klipper y baja de 5 en 5 °C entre filas: en una RF50 cada fila desde la segunda empezaría por encima de su rótulo, al principio de la fila. Deducido del código leído; no medido en impresora.
- Sin cambio de código: añadir `TEMPERATURE_WAIT SENSOR=extruder MAXIMUM=…` es una orden nueva, sin impresora donde probarla, y obliga a tocar el validador. Lo decide el usuario.

## Lista «conviene» de la auditoría (9-12-2026): lo que queda

Sin hacer, por decisión del usuario:

- Tope del caudal tecleado, cama del X1 Carbon (110 o 120), aviso «no afiliado», `SECURITY.md`, confirmación al olvidar datos, valores sin marcar, enlace de otro archivo, `Auxiliaries` y autoría, y abrir archivos de OrcaSlicer (lectores-2).
- Borrar `scripts/serve-out.mjs`, `scripts/explore-template.ts`, el estilo `--sunken` y `docs/PROPUESTA-DISENO.md` (sobras-08 y documentacion-11, la parte de borrar).
- Caudal del H2D con boquilla High Flow (límite por `nozzle_volume_type`): ver «Cuerpo de la placa».

Sin hacer por falta de dato:

- Etiqueta o commit exacto del clon de PrusaSlicer 3.0.0-alpha15 (`docs/FUENTES.md`): SIN VERIFICAR.
- Las capturas de `docs/img` son solo de escritorio y con una plantilla sintética; no hay capturas de 390 px en los README.

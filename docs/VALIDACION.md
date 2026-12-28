# Validación

Tres niveles, que no se mezclan:

| Nivel | Qué significa | Quién lo hace |
|---|---|---|
| **Probado con tests** | La batería automática pasa (`npm test`) | Automático |
| **Probado en laminador con archivo real** | El `.gcode.3mf` generado se abre y se previsualiza en Bambu Studio sin errores | Persona |
| **Verificado en impresora** | Se ha impreso y revisado | Persona |

Ningún modelo se marca en un nivel sin haber pasado por él.

## Estado actual (fase 2)

Archivos reales usados (en `fixtures/private/`, no se suben):

| Archivo | Impresora | Laminador | Boquilla | Filamento usado | Inicio / final reproducidos |
|---|---|---|---|---|---|
| `h2d-pla-torre` | H2D | OrcaSlicer 2.3.2 | 0,4 | PLA (1 de 1) | 483 / 74 líneas |
| `usuario-1` | H2D | Bambu Studio 02.09.02.62 | 0,4 | ASA (3.º de 5) | 506 / 107 líneas |
| `usuario-2` | P1S | Bambu Studio 02.09.02.62 | 0,4 | TPU (3.º de 3) | 261 / 51 líneas |
| `usuario-3` | P1S | Bambu Studio 02.09.02.62 | 0,6 | ASA (1.º de 2) | 260 / 51 líneas |

| Impresora | Tests | Intérprete contra archivo real | Laminador (versión anterior a la torre única) | Impresora |
|---|---|---|---|---|
| H2D | Sí | **Sí** (2 archivos, 2 laminadores) | **Se abre y previsualiza** en Bambu Studio, con una placa anterior a la torre única (captura del usuario, 30-11-2026, `usuario-1-calib`). Falta confirmar deslizador de capas y avisos | **Una placa impresa sin problemas con la boquilla 1** (aviso del usuario, 8-12-2026), generada con una versión anterior a la torre única. No constan el filamento ni las lecturas. Boquilla 2: pendiente |
| P1S | Sí | **Sí** (2 archivos, boquillas 0,4 y 0,6) | **Se abre y previsualiza** en Bambu Studio, con una placa anterior a la torre única (captura del usuario, 30-11-2026, `usuario-3-calib`, boquilla 0,6). Falta confirmar deslizador de capas y avisos | **Una placa impresa sin incidentes** el 30-11-2026 (ver «Primera placa impresa»), también anterior a la torre única |
| X1C, A1 mini | Solo núcleo y plantilla sintética | No | Pendiente | Pendiente |

**La placa actual (con la torre única, desde el 8-12-2026) solo está probada con tests**: no se ha abierto en un laminador ni se ha impreso. Los niveles de la tabla de arriba valen para las versiones anteriores.

Observado en las capturas: Bambu Studio reconoce la impresora, la boquilla y los filamentos de la plantilla; colorea las filas por temperatura (lee los `M109`/`M104` del cuerpo); en la H2D asigna el filamento a la boquilla izquierda y la placa queda dentro de la zona común a las dos boquillas.

Confirmado por el usuario el 30-11-2026, con el P1S:

- **Envío por la nube de Bambu**: aceptado, y la impresión arranca. Un primer intento fue rechazado con HTTP 400 (código −3060) porque la duración iba como `NaN` en los metadatos; corregido, y el validador bloquea ya cualquier `NaN`.
- **Vista previa con capas**: Bambu Studio muestra la torre en altura una vez que cada elemento lleva su `; FEATURE:`. Sin esas marcas lo dibujaba todo plano y lo contaba como preparación.

### Primera placa impresa (P1S, 30-11-2026, 4 fotos del usuario)

Versión anterior a las siglas de bloque y con 0,6 mm de holgura. Filas de 280 a 260 °C.

Lo que las fotos sí muestran:

- La impresión termina entera: 5 filas, 5 parches, 11 chevrons, 5 barras y la torre con sus 5 tramos y puentes.
- Sin choques ni piezas despegadas. La torre (pilares de 8 × 8 mm sin borde) aguanta.
- Las etiquetas de 7 segmentos se leen sobre PEI texturizada.
- Las 5 barras de caudal (7 – 17 mm³/s) salen completas a todas las temperaturas: **la prueba no encuentra el límite**. No se sabe si es porque el material aguanta más o porque la barra plana es demasiado benévola.

Lo que las fotos **no** permiten decidir (hace falta mirar de cerca o tocar):

- Qué parche de flujo es el bueno: a esta distancia solo se distinguen los extremos.
- Si hay hilos entre los pilares en alguna banda de retracción.

Observación del usuario con la placa en la mano (30-11-2026): **los chevrons no son iguales entre sí, algunos tienen poros**. Es decir, el P1S obedece el `M900 K` de cada chevron y el K de la ranura no lo pisa. Falta saber cuál es el mejor y si coincide con un K medido por otro método.

«Verificado en impresora» queda así: **el archivo se imprime sin incidentes en P1S**; que la placa **mida** algo útil sigue sin verificar.

**H2D, 8-12-2026:** el usuario comunica que ha impreso una placa **sin problemas con la boquilla 1**. Fue con una versión anterior a la torre de retracción única: «iba todo perfecto», en palabras del usuario. No constan el filamento ni qué se leyó en cada prueba, así que no dice nada de que la placa mida bien, ni de la torre actual, ni de la boquilla 2. De esa misma placa salen dos lecturas fallidas (confirmado por el usuario el 28-12-2026): las torres de retracción por temperatura eran ilegibles y el QR impreso no se pudo leer con el móvil. Por eso ahora hay una sola torre y el QR no se imprime en la placa.

Intento automático de apertura: `bambu-studio.exe --info <archivo>` devuelve el mismo código (−6) con el archivo generado y con el original del usuario, así que **no sirve como prueba** y no se cuenta.

## .gcode de texto de OrcaSlicer y Bambu Studio (ruta `core/src/orca.ts`)

**Nivel: solo «probado con tests».** Los tests (`core/test/orca.test.ts`) usan archivos SINTÉTICOS, escritos a mano con la forma que se leyó en el código de OrcaSlicer (ver `FUENTES.md`). No se ha leído ningún `.gcode` de texto real de OrcaSlicer ni de Bambu Studio: no hay «probado en laminador con archivo real» ni «verificado en impresora». Cada generación emite el aviso `orca-untested`.

Qué cubren los tests: las dos disposiciones (A: configuración antes del cuerpo, impresora de proveedor Bambu; B: después), la autocomprobación del inicio, del fin y de las dos plantillas de capa, la salida validada, la limpieza de miniaturas, estadísticas y marcas de objeto del original, `disable_m73`, el formato de las cadenas del bloque de configuración (con una propiedad de `fast-check`) y casi cuarenta casos de rechazo. Los cuatro dorados de `core/test/golden/` no han cambiado.

Prueba con archivos reales (2-12-2026, solo aceptar o rechazar, sin citar contenido): el `plate_1.gcode` de los 5 `.gcode.3mf` de `fixtures/private/` es de disposición A; los 5 se leen hasta la regla de boquilla o de filamento y esa los rechaza (3 por varias boquillas, 2 por varios filamentos). Los 5 usan `first_layer_print_` en el inicio: se recupera del `G29` como en la ruta de `.gcode.3mf` (solo disposición A), sin haberlo podido ejercitar con un archivo real de un solo filamento y una sola boquilla.

Decisiones propias, sin fuente que las exija (revisar con el primer archivo real): se rechaza `time_lapse_gcode` no vacío (disposición B), `before_layer_change_gcode` no vacío (disposición A), cualquier plantilla que use `first_layer_print_*`, más de un filamento o boquilla, una placa de cama sin temperatura conocida y un archivo ya generado por esta herramienta. Cuántos perfiles reales se pierden por ello: no medido.

## Qué comprueban los tests

- **Núcleo** (`core/test/core.test.ts`, `validate.test.ts`, `generate.test.ts`): geometría, cálculo de E, retracciones, colocación, validador, dorados y propiedades. Ver `DISEÑO_PLACA.md`.
- **Intérprete de plantillas** (`bambu.test.ts`): sintaxis, formato numérico, ramas no evaluadas, errores ante lo desconocido.
- **Empaquetado**: MD5 (comparado con el de Node), estructura mínima, PNG, archivo reproducible byte a byte.
- **Modo plantilla con archivo sintético**: plantilla inventada y mínima, con el G-code «laminado» escrito a mano. Comprueba la autocomprobación, el recálculo de la zona de nivelado y de la altura final, los marcadores, la numeración de capas y el progreso.
- **Modo plantilla con archivo real**: se ejecuta solo si existe `fixtures/private/h2d-pla-torre.gcode.3mf`. Esa carpeta no se sube al repositorio.

## Autocomprobación en tiempo de uso

Cada vez que se carga una plantilla, antes de generar nada:

1. Se leen las plantillas originales (`machine_start_gcode`, `machine_end_gcode`, `layer_change_gcode`) y la configuración de `Metadata/project_settings.config`.
2. Se reexpanden con los datos de la pieza original: zona de nivelado leída de su `G29`, altura y número de capas de su cabecera.
3. El resultado debe aparecer **línea a línea** en el G-code del archivo (ignorando las líneas `M73 P.. R..` que el laminador intercala después).
4. Si no coincide, el archivo se rechaza con la primera diferencia.

Así, el intérprete queda verificado contra cada archivo concreto, no solo contra los de los tests. Una variable que no conozca es un error, nunca un valor supuesto.

Con varios filamentos en la plantilla se usa el que imprimió la pieza original (`first_extruder` de `plate_1.json`); el material, sus temperaturas y su caudal salen de ese filamento.

Lo que la autocomprobación **no** cubre: las ramas de la plantilla que no se tomaron en la pieza original pero sí se tomarían en la nuestra. Hoy solo cambian la zona de nivelado y la altura máxima. Las ramas que dependen de ellas son la subida final (`max_layer_z + 100 < altura`), que además vigila el validador, y en la H2D con Bambu Studio 02.09 una rama del inicio (`max_print_z >= 145`): los archivos de prueba miden 170 mm y nuestra placa 37, así que **esa rama del inicio de la H2D se toma sin haberla visto en un archivo real**.

## La impresora se lee del archivo

No hay tabla de modelos. El área de cama (en doble boquilla, la zona común a los extrusores), las zonas excluidas, la altura, las velocidades y la aceleración máximas, la retracción y las holguras del cabezal salen de `project_settings.config` de la plantilla, es decir, del perfil real del usuario. Cualquier modelo sirve si su archivo pasa la autocomprobación; si le falta alguno de esos datos, se rechaza diciendo cuál.

Lo único que no trae el archivo son los máximos de temperatura y de caudal de la máquina. Para los modelos con ficha oficial localizada (A1, A1 mini, H2D, X1 Carbon) o con el dato en los archivos de Bambu Studio (X1E, P1S, P1P, X1, P3C, P2S, X2D; `docs/FUENTES.md`) se añaden por `printer_model_id` (en el `.gcode` de texto, que no lo trae, por el nombre de fábrica de `printer_model`); para el resto, el validador avisa de que ese límite no se ha comprobado. Los caudales de A1 y A1 mini (28 mm³/s) no tienen fuente anotada: **SIN VERIFICAR**. La cama del X1 (110 °C) es un tope prudente, no un dato suyo: **SIN VERIFICAR**.

Un proyecto sin laminar no sirve como plantilla: trae los ajustes, pero no el G-code ya expandido contra el que se hace la autocomprobación.

## Procedimiento: obtener una plantilla

1. En Bambu Studio (u OrcaSlicer), con **tu impresora, tu boquilla, tu placa y el filamento que vas a calibrar**, lamina cualquier pieza pequeña (un cubo).
2. «Export plate sliced file» → guarda el `.gcode.3mf`.
3. Para desarrollo, cópialo a `fixtures/private/`.

El material, la temperatura de cama y la de primera capa salen de esa plantilla: si cambias de filamento o de placa, lamina otra.

## Procedimiento: probar en laminador

```
node cli/calib.ts --template fixtures/private/<plantilla>.gcode.3mf -o calib.gcode.3mf --svg calib.svg --legend calib.md
```

1. La CLI debe decir «Autocomprobación del intérprete: … coinciden» y «Validación de seguridad: correcta».
2. Abre `calib.gcode.3mf` en Bambu Studio (Archivo → Abrir, o arrastrarlo).
3. Comprueba y anota:
   - [ ] Se abre sin mensaje de error y pasa directamente a la vista previa.
   - [ ] La vista previa muestra las filas y la torre donde indica `calib.svg`.
   - [ ] El deslizador de capas llega hasta la altura de la torre.
   - [ ] La impresora y el filamento mostrados son los de la plantilla.
   - [ ] El tiempo y el filamento estimados son del orden de los de la CLI.
4. Si algo falla, guarda el mensaje exacto.

Las filas se imprimen una detrás de otra, así que Z vuelve a bajar al empezar cada fila. Es esperable que el deslizador de capas no sea monótono en altura; anota cómo lo muestra Bambu Studio.

## Procedimiento: primera impresión

Herramienta experimental. Un G-code mal generado puede dañar la impresora.

1. Envíalo con **«Flow Dynamics Calibration» desmarcada** y **timelapse desactivado**. Nivelado automático activado.
2. Quédate delante durante el inicio y toda la primera fila, con la mano cerca de la pausa.
3. Vigila en especial:
   - el primer desplazamiento desde la línea de purga del inicio hasta el carril de la fila 1;
   - el paso de la fila 1 a la fila 2 (la boquilla debe pasar por encima de lo impreso);
   - el salto a la torre y el final (la boquilla debe subir, no bajar).
4. Anota lo que la impresora muestre de capas y progreso, y si salta algún aviso (detección de espagueti, primera capa).

## Protocolo de contraste con las calibraciones del laminador

Sirve para saber si la placa **mide** lo mismo que las calibraciones propias de Bambu Studio u OrcaSlicer. Hasta que se rellene con impresiones reales, la tabla de abajo está vacía y no se deduce nada de ella.

Condiciones (iguales para las dos tandas, si no la comparación no vale):

- Misma impresora, misma boquilla, misma placa de impresión y **la misma bobina** (anota marca, tipo, color y lote si lo pone).
- Filamento seco o en el mismo estado en las dos tandas; anota humedad o días desde que se abrió si lo sabes.
- Mismo perfil de filamento en el laminador. La plantilla de la placa se lamina con ese perfil.
- «Flow Dynamics Calibration» **desmarcada** en las dos tandas: la calibración de PA de Bambu Studio se envía así [BS `CalibUtils.cpp#L2520`] y OrcaSlicer pide no marcarla en sus pruebas [ORCA-WIKI-PA, ORCA-WIKI-FLOW] (`docs/INVESTIGACION.md` §6.2).
- En P1 solo hay calibración manual [WIKI-PA].

Pasos:

1. Imprime la placa de esta herramienta (procedimiento de arriba) y léela con el paso 4 de la web: anota la temperatura, el flujo, el K, el caudal máximo y la retracción que elegirías.
2. Con la misma bobina, imprime las calibraciones del laminador. Pruebas y rangos por defecto: `docs/INVESTIGACION.md` §9.1 (OrcaSlicer) y §9.2 (Bambu Studio). Orden que recomienda OrcaSlicer: temperatura, caudal máximo, pressure advance, flow ratio, retracción [ORCA-WIKI-GUIDE]. Los nombres exactos de los menús de cada versión: SIN VERIFICAR; anota los que veas.
3. Lee cada calibración del laminador **antes** de mirar lo que salió en la placa, para no influirte. Si puedes, que lea otra persona.
4. Rellena una fila por prueba. Si una prueba no da un valor claro, escribe «no se distingue»; no pongas un número a ojo.
5. Guarda fotos de las dos tandas con la fecha. Las fotos no se suben al repositorio si llevan datos personales.

| Fecha | Impresora / boquilla | Filamento (marca, tipo, lote) | Prueba | Valor de la placa | Valor del laminador (Bambu Studio / OrcaSlicer, versión) | Diferencia | Notas |
|---|---|---|---|---|---|---|---|
| | | | Temperatura (°C) | | | | |
| | | | Flujo (multiplicador) | | | | |
| | | | Pressure advance (K) | | | | |
| | | | Caudal máximo (mm³/s) | | | | |
| | | | Retracción (mm) | | | | |

Cómo se lee: una diferencia pequeña en varias bobinas apoya que la placa mide lo mismo; una diferencia grande o cambiante dice que la placa no es fiable en esa prueba. Cuánto es «pequeña» lo decide quien imprime y se anota en Notas; no hay umbral con fuente.

## SIN VERIFICAR (solo se cierra en impresora)

1. Que el firmware acepte el archivo: metadatos, miniaturas, numeración de capas no monótona en Z.
2. Que el K fijado con `M900` no lo sustituya el K guardado en la ranura: visto en P1S (los chevrons difieren); en H2D sigue sin verificar.
3. El efecto de `M983.3` del inicio de la H2D con la calibración apagada.
4. La detección de espagueti (`M981`, activada por el inicio) con una pieza tan atípica.
5. Qué boquilla usa la H2D: la del reparto con el que se laminó la plantilla (INVESTIGACION.md §13 ter), con sus valores; la placa se coloca en la zona común a las dos. Que la impresora imprima el cuerpo con ella está sin verificar.
6. Órdenes del cuerpo en firmware Bambu: `M106 S`, `M204 S`, `M104`/`M109 S` están tomadas del G-code real de la plantilla; `M400` + `M900 K`, del código de Bambu Studio.

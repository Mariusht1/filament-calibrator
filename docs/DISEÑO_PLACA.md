# Diseño de la placa de calibración

Estado: ver [`VALIDACION.md`](VALIDACION.md). Resumen: probado con tests, la placa actual (torre única) solo está probada con tests; versiones anteriores se abrieron en Bambu Studio y se imprimieron sin incidentes en un P1S (30-11-2026) y en una H2D con la boquilla 1 (8-12-2026); que la placa **mida** algo útil sigue sin verificar.
Hay dos salidas: G-code genérico (inicio y fin genéricos; no debe imprimirse en Bambu Lab) y `.gcode.3mf` para Bambu Lab a partir de una plantilla laminada por el usuario (ver [`VALIDACION.md`](VALIDACION.md)).

En el modo plantilla, además de lo descrito aquí: cada capa lleva el cambio de capa de la máquina (`; CHANGE_LAYER`, `M73 L`, `M991`), el progreso `M73 P R`, y **sí se fija la aceleración** con `M204 S` (`initial_layer_acceleration` en primera capa; `default_acceleration` en el resto; los chevrons de K con `outer_wall_acceleration` y la torre de retracción con `inner_wall_acceleration`, y después se restaura la del perfil), con lo que el supuesto del cálculo de crucero pasa a ser la aceleración realmente pedida.

Las fuentes de los valores de máquina y material están en [`INVESTIGACION.md`](INVESTIGACION.md).

## Principio

Con una boquilla solo hay una temperatura a la vez. Cada prueba (**flujo**, **K**, **caudal**, **retracción**) se elige por separado; al menos una (`CalibInput.tests`, `--tests`).

1. Si hay flujo, K o caudal: una **fila por temperatura**, completa y detrás de otra, con solo los elementos elegidos y sin huecos por los que faltan. Cada fila es baja (5 capas; 4 sin flujo) y se imprime capa a capa. La fila 1 queda al frente; las siguientes, hacia atrás.
2. Si hay retracción: **una sola torre**, a una de las temperaturas de la lista (`towerTemp`; por defecto la primera), impresa **después de todas las filas**.
3. Solo retracción: no hay filas, solo la torre con su purga, rótulos y número de placa.

## Parámetros base

| Parámetro | Valor | Origen |
|---|---|---|
| Ancho de línea | 1,125 × boquilla (0,45 con 0,4) | Encargo; coincide con el 112,5 % de Ellis |
| Altura de capa y de primera capa | boquilla / 2 (0,1 · 0,2 · 0,3 · 0,4) | Perfiles de proceso estándar |
| Extrusión | relativa (`M83`); `E = flujo × ancho × alto × longitud / (π·(Ø/2)²)` | Encargo |
| Retracción | `retraction_length` del perfil por boquilla; a `retraction_speed` y `deretraction_speed` | Perfil de máquina, o del filamento si lo anula (`INVESTIGACION.md` §13 quater) |
| Salto en Z | `z_hop` del perfil (0,4) | Perfil de máquina, o del filamento si lo anula |
| Velocidades | 1.ª capa 40, resto 80, viajes 250, K 120 mm/s | Encargo |

Las velocidades se recortan al máximo del modelo y al caudal máximo del material (`velocidad ≤ caudal / (ancho × alto)`), con aviso.

## Fila

Altura útil `H` = 16 mm (ver «Prueba de caudal»). Debajo, 5 mm de etiquetas. 9 mm entre filas: entre una temperatura y la siguiente quedan 14 mm (decisión del usuario, elegida viendo una comparación de 10, 12 y 14 mm; eran 10; sin contrastar con una impresión). De izquierda a derecha:

| Bloque | Geometría | Capas | Qué varía | Etiqueta |
|---|---|---|---|---|
| Carril de purga | 16 mm de ancho | 1 | — | Temperatura |
| Flujo | parches 13 × H, separados 3 mm; 1 perímetro + relleno macizo alternando X/Y | 5 | multiplicador (0,92 · 0,96 · 1,00 · 1,04 · 1,08) | ×100 |
| K | chevrons «<» a 45° + 45° (esquina de 90°), 3 paredes, separados 2 mm | 4 | K antes de cada chevron (0 – 0,05 en 11 pasos) | K×1000, cada 2 |
| Caudal | barras 4 × H, separadas 3,5 mm | 4 | velocidad = caudal / (ancho × alto) | mm³/s |

Secuencia de una fila:

1. Viaje al carril, con la boquilla levantada a 3 mm y el filamento retraído.
2. `M109` (espera a la temperatura de la fila) **aparcada sobre el carril**.
3. Baja, desretrae y purga: 4 pasadas en serpentina de línea gruesa (2 × boquilla).
4. Etiquetas de toda la fila (primera capa).
5. Capas 1 a 5: flujo → K → caudal. El ventilador va apagado en la primera capa y al valor del material desde la segunda.
6. Tras los chevrons de cada capa se restaura el K por defecto: el `pressure_advance` de la plantilla si viene activado (`enable_pressure_advance`); si no, su valor por defecto (0,02 en los cuatro archivos reales), con aviso. Parches, barras y torre se imprimen con ese K (sin la prueba de K se fija una vez al empezar el cuerpo): su efecto en la lectura está **SIN VERIFICAR**.

### Decisiones respecto al encargo

- **Chevrons con 3 paredes** (el encargo decía 2): es lo que usan OrcaSlicer y Ellis. Parámetro `paWalls` (1–4).
- **K por defecto 0 – 0,05 en pasos de 0,005** (11 chevrons): rango de la calibración manual de Bambu Studio para extrusor directo. Bowden: 0 – 0,5.
- **Barras separadas 3,5 mm** (el encargo decía 2,5): con 2,5 las etiquetas de dos cifras se tocaban en la vista previa.
- **Torre**: una sola, a una temperatura elegida. Antes hubo una torre alta con las temperaturas apiladas y después una por temperatura; estas, limitadas por la altura del cabezal (3 mm en la H2D), salieron ilegibles al imprimirlas (H2D, 8-12-2026, `VALIDACION.md`) y el usuario pidió una sola, alta.

## Prueba de caudal: ¿se alcanza la velocidad pedida?

Primera capa normal y lenta. Encima, 3 capas de líneas rectas a lo largo de la barra, de ancho ≈ 1,25 × boquilla (el más cercano que llena los 4 mm con un número entero de líneas; con ese ancho real se calcula la velocidad).

Con aceleración `a`, una línea de longitud `L` va a velocidad de crucero `v` una fracción `1 − v² / (a·L)`. Se exige ≥ 50 %:

| Modelo | `a` supuesta | Caudal máx. por defecto (PLA) | Velocidad | Longitud necesaria | Resultado |
|---|---|---|---|---|---|
| P1S / X1C | 10 000 | 27 mm³/s | 270 mm/s | 15,1 mm | H = 16 |
| H2D | 8 000 | 27 | 270 | 18,7 | H = 19 |
| A1 mini | 6 000 | 27 | 270 | 24,8 | H = 25 |

**Decisión**: en lugar de girar las barras, se alarga la fila entera (`H` entre 16 y 30 mm) y se avisa. Si ni con 30 mm se llega, se avisa de que los caudales altos son orientativos.

En el modo plantilla la aceleración se fija con `M204 S` (ver arriba), así que `a` es la pedida. En el G-code genérico no se fija.

**Visto en la primera placa impresa**: las cinco barras (7 – 17 mm³/s) salieron completas a todas las temperaturas; la prueba aún no ha encontrado un límite.

Un caudal de más del doble del máximo del filamento se rechaza (tope contra errores de tecleo, elegido por el usuario; SIN VERIFICAR). Los demás se recortan al máximo del hotend de `OFFICIAL_LIMITS` (solo X1 Carbon, A1, A1 mini y H2D, esta con 65 mm³/s en vez de 40 si imprime la boquilla «High Flow»; las de A1 y A1 mini, **SIN VERIFICAR**: `docs/FUENTES.md`) y a la velocidad máxima del modelo, con aviso.

## Torre de retracción

Dos pilares de 8 × 8 mm separados 16 mm, de abajo arriba:

| Tramo | Alto | Detalle |
|---|---|---|
| Base | 1 mm (`BASE_H`; 5 capas a 0,2) | Placa maciza de 36 × 12 mm que une los pilares y sobresale 2 mm: adherencia. Con la retracción del perfil |
| Una banda por retracción | 4 mm (`BAND_H`; 20 capas a 0,2) | Se imprime un pilar, se cruza el hueco **sin salto en Z** con la retracción de la banda y se imprime el otro; se alterna el pilar de inicio, así hay un cruce por capa. Los primeros 0,6 mm (en capas enteras hacia arriba: 0,8 mm a capa de 0,4) van media línea más estrechos por lado: una ranura que separa las bandas |

Sin puente ni techo: nada tapa el hueco. **La prueba de puente que llevaban las torres anteriores se ha eliminado con ellas.**

**4 mm por banda** (elegido, SIN VERIFICAR en impresora): unos 20 cruces a capa de 0,2 y una franja que se distingue a simple vista; las de antes medían 0,6 mm.

**Retracciones por defecto**: ocho, de uno a ocho cuartos de la retracción del perfil, de modo que la cuarta es la del perfil (0,2 a 1,6 mm con 0,8; en Bowden, la misma regla sobre su retracción). Editables.

**Altura**: base + 4 mm × bandas = 33 mm con las ocho a capa de 0,2 (32,1 mm a capa de 0,3). Tope `TOWER_MAX_H` = 60 mm (elegido, SIN VERIFICAR) o la altura imprimible si es menor; lo que no cabe se quita por los extremos con aviso (`retract-trimmed`), y si no cabe ni una banda se rechaza. La altura del cabezal (`nozzle_height`) no la limita porque es lo último que se imprime y está sola en su sitio; el validador (`head-clearance`) sigue igual y la comprueba.

**Tiempo mínimo de capa**: las capas de la torre (salvo la primera) que a 80 mm/s durarían menos que el del perfil se frenan hasta él, sin bajar de la velocidad mínima: `slow_down_layer_time` y `slow_down_min_speed` con `slow_down_for_layer_cooling` = 1 (Bambu Studio y OrcaSlicer); `slowdown_below_layer_time` y `min_print_speed` con `cooling` = 1 (PrusaSlicer); fuentes en [`FUENTES.md`](FUENTES.md). El tiempo de capa se estima como longitud extruida / velocidad, sin viajes ni aceleraciones (por eso frena de más antes que de menos). Si el perfil frena pero no se sabe leer su velocidad mínima, no se frena y se avisa (`tower-cooling-unread`). El modo genérico no tiene estos datos y no frena. Las filas no se frenan, como hasta ahora. Ventilador como en las filas: apagado en la primera capa y al valor del material desde la segunda, también en la base. **No se respetan las capas sin ventilador del perfil** (`close_fan_the_first_x_layers`, [`INVESTIGACION.md`](INVESTIGACION.md) §8): en la torre, más alta que las filas, si esto afecta al agarre de la base (p. ej. en ASA o ABS) está **SIN VERIFICAR** en impresora.

**Final de máquina**: la altura de la torre es la que reciben `max_layer_z`, `max_z_height` y el número de capas, así que el final de la plantilla sube por encima de ella. El validador rechaza un final que baje por debajo de lo impreso.

La hoja de lectura da el Z de inicio y fin de cada banda.

## Etiquetas

Dígitos de 7 segmentos (0–9, guion y las letras de las siglas: A C E F L P r t) dibujados con líneas simples en la primera capa: 2 × 3,5 mm, 1 mm entre cifras. Los caudales con decimales se rotulan en décimas (×10). Delante de la primera fila van las siglas de cada bloque elegido (t, FL, PA, CA) y el número de placa; delante de la torre, su temperatura y rE.

## Número de placa

**8 cifras** en 7 segmentos (23 mm de ancho; 24,6 con boquilla 0,6 y 26,2 con 0,8, porque las cifras se separan más: `numberDigitGap`, al menos 0,55 mm de aire entre trazos), rotuladas siempre en la primera capa, como elemento propio (`plate-no`). Es lo que se teclea en la web para volver a la placa.

- **Cálculo** (`plateNumber`, `core/src/link.ts`): MD5 de impresora, filamento (los nombres de perfil), boquilla (el diámetro y, en las impresoras de dos, cuál imprime, si el archivo lo declara; no va en el enlace), pruebas marcadas, temperaturas de las filas, las listas **de las pruebas marcadas**, temperatura de la torre y K de impresión, con los valores finales (ya recortados si no cabían); los primeros 48 bits, módulo 10⁸. Lo que no se imprime no cuenta: las listas sin marcar y, solo con la torre, las demás temperaturas. Misma configuración, mismo número. No es un identificador sin colisiones: dos configuraciones distintas coinciden con probabilidad 10⁻⁸, y entre las 20 del historial, alguna pareja con unas 2·10⁻⁶.
- **Sitio**: delante de la primera fila, alineado a la derecha del primer bloque. Si ese bloque es estrecho, su sigla se corre a la izquierda y el número a la derecha, a 3 mm (`NUMBER_GAP`), y la placa se ensancha lo que haga falta (`headerStrip`, `core/src/plan.ts`): nunca se recorta el número ni se omite una sigla. Si con eso la sigla de un bloque siguiente se saldría de él (listas de uno a tres valores), se corre el bloque entero, para que ninguna sigla quede delante de otro. Sin filas, centrado delante de la torre.
- **Placas anteriores**: llevan 4 cifras (`plateCode`, sin cambios): la web las sigue reconociendo en su historial. Con 4 cifras, dos placas pueden coincidir y la web deja elegir.
- **Búsqueda**: solo en lo que guarda ese navegador (las últimas 20 generadas y la del paso 4). Nada vincula dispositivos.
- **SIN VERIFICAR**: que las 8 cifras impresas se lean bien (contraste de una capa, placa texturizada, 1,5 mm entre el número y los rótulos de detrás). El resto de rótulos mantiene 1 mm entre cifras, que con boquilla 0,8 deja 0,1 mm entre trazos: tampoco se ha impreso.

## Enlace y código QR

- **Enlace**: `https://filament-calibrator.pages.dev/#<datos>`, con los datos en el fragmento (el navegador no lo envía). Lleva versión, número de placa, modelo de impresora (`printer.id`), tipo de filamento (`material.id`), boquilla, las cinco listas, el K de impresión, las pruebas y la temperatura de la torre; nunca nombres de perfil, que los escribe el usuario. Versión 4: `4.<número>.<impresora>.<filamento>.<boquilla>.<temperaturas>.<flujos>.<K>.<caudales>.<retracciones>.<K de impresión>.<pruebas>[.<torre>]`, con `<pruebas>` una máscara de 1 a 15 (flujo 1, K 2, caudal 4, retracción 8) y `<torre>` presente si y solo si hay retracción, y una de las temperaturas. La versión 3 es igual con número de 4 cifras; las versiones 1 y 2 (sin pruebas ni torre) se leen igual. Codificación en `core/src/link.ts`: listas como enteros en base 36 con sus decimales, y progresiones como inicio:paso:cantidad. Si algún valor no se puede escribir exacto, no hay enlace ni QR (aviso `qr-no-link`).
- **QR**: solo en la pantalla y en la hoja en papel (corrección M; la dirección en mayúsculas y modo alfanumérico, el «#» en modo byte). **En la placa no se imprime**: se quitó porque, impreso, el usuario no pudo leerlo con el móvil (H2D, 8-12-2026, `VALIDACION.md`).

## Colocación en la cama

La torre ocupa un bloque de 36 × 40 mm (sin filas, con la franja del número) o 36 × 35 mm: de delante atrás, rótulos, carril de purga de 16 × 16 mm, 2 mm de hueco y la base de los pilares.

1. Se coloca la torre a la derecha de las filas (8 mm de hueco), centrada en Y respecto a ellas; si no cabe, detrás.
2. El conjunto se centra dentro de la cama con 5 mm de margen. Si pisa una zona excluida (ampliada 2 mm), se busca por barrido la posición válida más cercana al centro.
3. Si no cabe: si sobra anchura se quitan columnas de las pruebas elegidas (chevrons hasta 6, parches hasta 3, barras hasta 3); si sobra fondo se quitan filas por el final, nunca la de la temperatura de la torre. Todo lo recortado se avisa; si aun así no cabe, se rechaza.

En impresoras de doble boquilla (H2D) se usa, de momento, la intersección de las áreas de ambos extrusores.

## Movimiento y seguridad en la generación

- Desplazamientos de más de 2 mm: retraer, subir Z, mover, bajar, desretraer. La bajada se hace justo antes de extruir.
- Altura del salto: la mayor entre `capa + z_hop` y `lo impreso bajo el trayecto + 1 mm`. Así se pasa por encima de las filas ya terminadas, con margen para esquinas que se levantan. Separar más las piezas no reduce el riesgo de choque: lo que cuenta es esta altura.
- El primer desplazamiento se hace a Z = 3 mm, porque la posición tras el inicio de máquina no se conoce.
- Nunca se extruye con filamento retraído; cada desretracción devuelve exactamente lo retraído.
- Antes del final: K por defecto y ventilador apagado.

## Validador (bloquea la salida si falla)

Simula el **texto** del G-code generado, entre `; CALIB_BODY_START` y `; CALIB_BODY_END`:

| Comprobación | Código de error |
|---|---|
| Destino fuera del área imprimible | `out-of-bed` |
| Entrar o cruzar una zona excluida | `exclude-zone` |
| Z por debajo de la primera capa / por encima de la altura imprimible | `z-too-low`, `z-too-high` |
| Pasar o bajar a menos altura que lo ya impreso (mapa de alturas de 0,5 mm) | `collision` |
| Algo más alto que la punta + `nozzle_height` dentro de `extruder_clearance_radius` | `head-clearance` |
| Temperatura de boquilla o cama por encima del máximo del modelo | `nozzle-temp`, `bed-temp` |
| Un valor que no es un número (`NaN`, `Infinity`) en cualquier orden | `not-a-number` |
| El final de máquina baja por debajo de lo impreso | `end-z-below-print` |
| Extruir por debajo de la mínima del material | `cold-extrusion` |
| Retracciones que no cuadran | `retract-unbalanced`, `extrude-retracted`, `unretract-excess` |
| Velocidad o caudal por encima del modelo | `speed-xy`, `speed-z`, `volumetric` |
| Modos incoherentes, homing en el cuerpo, primer viaje bajo | `relative-xyz`, `absolute-e`, `home-in-body`, `first-travel-low`, `z-unknown` |

Cuando un límite del modelo es `SIN VERIFICAR` (P1S: temperaturas y caudal máximos), el validador **no lo da por bueno**: emite un aviso diciendo que ese límite no se ha comprobado. Para la temperatura de boquilla, además, el plan **rechaza** cualquier valor por encima del máximo del filamento cuando la impresora no tiene máximo conocido.

Lo que rodea al inicio y al final de máquina en la plantilla se copia tal cual y no se simula; por eso de ahí se quitan los movimientos (`G0`–`G3`), que son de la pieza original.

El MD5 del `.gcode.3mf` se recalcula al empaquetar y se comprueba en los tests.

## SIN VERIFICAR

1. Semántica de `nozzle_height` (se usa como «altura libre bajo el cabezal alrededor de la punta»). En la primera impresión no hubo choques, pero la regla no llegó a activarse.
2. Datos de impresora y material del modo genérico: provisionales, a mano (`core/src/data.ts`). El modo plantilla no los usa.
3. Tiempo estimado: suma de longitud/velocidad, sin aceleraciones ni esperas de temperatura.
4. Que cada bloque discrimine: ver «Primera placa impresa» en [`VALIDACION.md`](VALIDACION.md).
5. La torre única: no se ha impreso ni abierto en un laminador. Que los pilares de 33 mm aguanten, que las bandas se lean y que la ranura se vea.

## Uso

```
node cli/calib.ts --printer p1s --material pla --nozzle 0.4 -o calib.gcode --svg calib.svg --legend calib.md
node cli/calib.ts --template pieza.gcode.3mf --tests retract --temps 270,260,250 --tower-temp 270 -o torre.gcode.3mf
npm test
```

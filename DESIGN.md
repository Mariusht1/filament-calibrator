# Diseño de la interfaz

Los valores viven en un solo sitio: las variables CSS de [`web/src/style.css`](web/src/style.css). Este documento explica por qué son esos.

## Dirección

- **Qué es**: una herramienta, no una página de producto. La primera pantalla ya es el paso 1: soltar el archivo.
- **Para quién**: alguien con una Bambu Lab que no sabe de G-code. No elige nada: suelta un archivo y la página dice qué ha leído.
- **Tono**: instrumento de taller. Títulos y cifras en una DIN del sistema, datos de máquina en monoespaciada.
- **Detalle propio**: la placa es la paleta. Cada prueba tiene en toda la interfaz el color con el que sale en la vista previa (flujo azul, K rojo, caudal verde, torre ocre), y la temperatura es una escala térmica.
- **Especializada en Bambu Lab**: textos, pasos y nombres de ajuste son los de Bambu Studio. No se usa su logotipo ni su verde de marca.

## Un archivo, sin preguntas

- No hay selector de fabricante. El formato se reconoce por el contenido: un ZIP (`PK`) es un `.gcode.3mf`; un texto con `PrusaSlicer` es un `.gcode` de Prusa; un texto con la línea `; CONFIG_BLOCK_START` es un `.gcode` de OrcaSlicer o Bambu Studio (`sniff()` lo da por «orca»); lo demás se rechaza con un mensaje que dice qué archivo hace falta.
- Se puede soltar en cualquier punto de la página, o elegirlo con el botón (clic, teclado).
- La ficha «Leído de tu archivo» enseña solo datos que están en el archivo: laminador y versión, impresora, boquilla, filamento, temperatura del perfil y su rango (solo en Bambu: en Prusa el rango lo ponemos nosotros y no se enseña como dato), caudal máximo del perfil y el resultado de la autocomprobación.
- La placa se genera sola con los valores propuestos; el paso 2 es para cambiarlos.
- Si el archivo es un `.gcode` de texto de OrcaSlicer o Bambu Studio, la web lo abre con su propio lector, le da su propia marca de laminador y sus propios textos (el binario no se admite). La salida de ambos textos sigue sin probar en impresora.
- Si el archivo es de PrusaSlicer cambian el aviso, el botón de descarga, los pasos de envío y los nombres de ajuste. Esa salida sigue sin probar en impresora y el aviso lo dice.

## Dos estados de página

| Estado | Qué se ve |
|---|---|
| Portada (`data-state="empty"`) | Titular, zona de archivo grande con el dibujo de la placa, cómo conseguir el archivo (tres pasos en tira de tres columnas desde 60 rem, lista en móvil), las cinco fichas de color de lo que mide la placa (su título queda solo para lectores de pantalla) y el aviso. Fondo con la rejilla de 50 mm de la cama |
| Mesa de trabajo (`data-state="ready"`) | Izquierda: archivo (tira con «Usar otro archivo»), ficha de lo leído, aviso, ajustes. Derecha: validación, vista previa, cifras, descarga, envío |

El paso 4 (leer el resultado) va debajo, a todo el ancho, y aparece también en la portada si hay una placa guardada.

## Volver a una placa impresa

La placa lleva su número; el QR no va impreso en ella (no se leía), solo en pantalla y en la hoja en papel.

- Portada: «Tengo una placa impresa», un campo (`inputmode="numeric"`, 4 u 8 cifras) y su botón, sin panel, entre el titular y los pasos: es el otro motivo de entrar sin archivo. A cambio, en un portátil de 900 px de alto las fichas de color y el aviso quedan ya bajo el pliegue.
- Si el número es de una sola placa, se abre el paso 4 y el foco va a su título; si no está, se dice que solo se busca en este navegador; si varias comparten las 4 cifras, un botón por cada una con fecha, impresora, filamento, pruebas, temperaturas y las listas que difieran: no se adivina.
- Historial: en el panel de valores, un `details` con un botón por placa (la abierta, con borde grueso y `aria-current`). Abrirla permite marcarla; cada una conserva lo suyo. El afinado pide su archivo, como siempre; si se suelta antes de pedirlo, se reproduce la placa abierta, no la de por defecto.

## Color

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `--bg` | `#f1f2ee` | `#0b0d0f` | Fondo |
| `--surface` | `#ffffff` | `#15181b` | Paneles y controles |
| `--ink` | `#111417` | `#f1f2ee` | Texto, ficha elegida |
| `--muted` | `#535a61` | `#a3a9ae` | Texto secundario |
| `--line` / `--line-strong` | `#d5d8d1` / `#7b8289` | `#272c31` / `#6c737a` | Separadores / borde de controles |
| `--accent` | `#c2410c` | `#ff7a2f` | Número de paso, botón de descarga, foco |
| `--ok` / `--err` | `#17683a` / `#a4161a` | `#6fd69a` / `#ff8a8a` | Estados |
| `--c-flow`, `--c-pa`, `--c-vol`, `--c-tower` | como la vista previa | más claros | Marca de color de cada prueba (no es texto) |
| `--thermal` | degradado azul → ámbar → rojo | igual | Filo de la barra y marca de «temperatura» |

Contraste calculado (WCAG 2.2 AA): texto secundario 6,2:1 (claro) y 7,5:1 (oscuro); acento sobre fondo 4,6:1 y 7,5:1; texto del botón principal 5,2:1 y 7,2:1; bordes de control entre 3,5:1 y 4,1:1.

Reglas:
- Un solo degradado, y significa temperatura. Sin violeta.
- El botón principal (descargar) es el único relleno de acento.
- El estado nunca depende solo del color: `✓`, `!`, borde más grueso, y la ficha elegida se rellena y lleva marca.
- La vista previa es siempre «papel» claro, también en oscuro.

## Tipografía

- Títulos y cifras grandes: `Bahnschrift` (Windows), `DIN Alternate` (macOS), condensada del sistema en el resto. Sin fuentes web.
- Texto: `system-ui`. Datos de máquina y listas de valores: monoespaciada con `tabular-nums`.
- Titular `clamp(2,25rem … 4rem)`; paso 1,375 rem; cuerpo 1 rem; ayuda 0,9375 rem; letra pequeña 0,875 rem.

## Forma y espacio

- Escala `--s1`…`--s8`: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 72 px.
- Radios: 10 px en controles, 18 px en paneles. Paneles con borde fino y una sombra suave de dos capas.
- Altura mínima de control 44 px; botones de descarga 52 px.
- Ancho máximo 80 rem; márgenes laterales iguales (16 px, 32 px desde 60 rem).
- QR del paso 3 (`--qr-size`, 160 px): negro sobre blanco también en tema oscuro, porque es lo que leen los escáneres; a ese tamaño un móvil lo lee a un palmo.

## Paso 2: qué imprimir

Un `fieldset` con una casilla por prueba (flujo, K, caudal, retracción), cada una con su icono. Al marcarla se despliegan sus ajustes debajo; sin marcar, se ocultan y no se leen. Sin ninguna, se avisa y no se genera. La torre es una, y su temperatura se elige en un `select` nativo con las de la lista (por defecto, la primera). Las casillas se recuerdan en el navegador para el siguiente archivo; al recargar manda la placa generada.

El paso 4, los valores, «Qué afinar», el historial, la imagen para compartir, la hoja para imprimir y el modo taller enseñan solo lo que la placa lleva. La retracción es una sola elección, y su boceto dibuja la torre por bandas. Al rehacer una placa de una versión anterior (número de 4 cifras) se avisa de que sale con otro número, y el paso 4 sigue con la impresa hasta descargar la nueva.

## Paso 4: fichas, no desplegables

Cada lista de valores es un grupo de botones de opción nativos dibujados como fichas con el mismo rótulo que lleva la placa. Flechas del teclado dentro del grupo; el foco rodea la ficha entera. Los valores para el perfil se actualizan al lado (debajo en móvil), con el nombre interno del ajuste.

Bajo cada pista, un boceto «mal / bien / mal» en SVG simple, con el color de la prueba y el rótulo bueno en verde (`--ok`); nunca más ancho que `--sketch-w`, para no alejar las fichas. Solo dibuja lo que dice la pista: no dice qué K da bulto o hueco ni qué temperatura da hilos, porque las fuentes anotadas no lo documentan.

«Qué afinar» y «Comparar con una placa anterior» son `select` nativos con el aspecto de los campos del paso 2: son elecciones poco frecuentes de una lista corta, y el nativo da teclado y lector de pantalla sin código.

Vista previa: cabe siempre en el ancho (sin `--preview-min`) y se acerca con Ctrl/⌘ + rueda, pellizco, teclado o botones; lo resaltado desde una ficha o un error apaga lo demás (`--pv-dim`) y lo rodea con `--pv-hl`, sin transición (miles de trazos), y la rueda sola no se captura para no atrapar el desplazamiento de la página.

La imagen para compartir (1200 × 630, el tamaño habitual de las vistas previas de enlaces) toma los colores y la letra de las variables de `style.css` en el momento de generarla, así sigue el tema claro u oscuro de quien la crea; la miniatura es un esquema de la placa, no la vista previa real, para poder dibujarla también sin archivo cargado.

Junto a cada valor, «Copiar» (lo que se pega es el número con punto decimal, o la orden de K en PrusaSlicer) y, debajo, «Copiar todo» con una línea `ajuste = valor` por ajuste; el resultado se dice en un mensaje con `role="status"`, también si el navegador no deja copiar. Con el archivo de la misma impresora y filamento cargado, cada valor lleva delante el del perfil («antes 0,98 →») y «sin cambio» si coincide; lo que el laminador no guarda (la K en Bambu Studio) no lleva «antes», y sin archivo tampoco.

Modo taller (pantallas de menos de 44 rem): un `<dialog>` a pantalla completa con las mismas fichas de la página, movidas y no copiadas, una prueba cada vez, fichas de `--taller-chip` (56 px) y texto de `--taller-fs`, para leer la placa en la impresora con el móvil en una mano. Al cerrar vuelven a su sitio y el foco, al botón.

«Cómo enviarlo» es una lista de casillas que se vacía con cada placa nueva; añade la placa de cama (`curr_bed_type`) y el filamento leídos del archivo. Nada del firmware.

Iconos por prueba (`core/src/icons.ts`, trazos propios en 16 × 16): después del cuadro de color, en las leyendas de las fichas y en la leyenda de la vista previa. El color identifica; el icono lo hace sin depender del color.

Barra de los cuatro pasos, arriba: número en un círculo; ✓ si está hecho, borde de acento y `aria-current="step"` si es el actual, y el estado en texto para lectores de pantalla.

## Tema

Claro, oscuro o el del sistema, en un `select` nativo de la barra. `web/public/theme.js` (externo por la CSP) pone `data-theme` en `<html>` antes de pintar, con lo guardado y, sin elección, con `prefers-color-scheme`; `main.ts` sigue los cambios del sistema. Los valores oscuros viven solo en `:root[data-theme='dark']`. Sin JavaScript, claro.

## Movimiento

- Entrada de cada bloque (opacidad y 8 px, `--normal` 220 ms), pulsación y, en la portada, la placa dibujada fila a fila (filas de 500 ms; no se ha comprobado si se repite tras un archivo rechazado).
- Pulsación (`--press`, 0,97): baja en `--press-in` (90 ms) y vuelve en `--fast` (180 ms), así el retorno es suave y la respuesta, inmediata. Vale para botones, fichas, el botón «Elegir archivo» (la zona de archivo entera recibe la pulsación) y la zona al arrastrar. La marca ✓ de la ficha elegida entra con opacidad y escala desde 0,6 (nada aparece desde cero).
- Curva `--ease`: salida fuerte `cubic-bezier(0.23, 1, 0.32, 1)`; sin `ease-in`. Todo entre 90 y 220 ms salvo la animación de «procesando», que es espera y no respuesta, y las filas del dibujo de la portada (500 ms).
- Solo `transform` y `opacity`: las transiciones son únicamente de `transform`; el cambio de color o borde al pasar el ratón y la ficha que se rellena son instantáneos (se usan decenas de veces por sesión, y un fundido las haría lentas). Ninguna propiedad de diseño (tamaño, margen, posición).
- Excepción: el botón «Invítame a un café» lleva el amarillo de marca de Buy Me a Coffee (`--bmc`, tinta `--bmc-ink`), una transición de `transform` y `box-shadow` de 180 ms con `ease`, y, al pasar el ratón o enfocarlo, el vapor y el balanceo de la taza en bucle (`coffee-steam` 2,4 s, `coffee-tilt` 900 ms). No sigue la regla de «solo transform».
- Con «reducir movimiento»: fundido de 150 ms, sin escala ni retardo ni pulsación con escala.

## Cristal

Un único uso: la barra superior. Fondo opaco si no hay `backdrop-filter` o se pide «reducir transparencia».

## Accesibilidad

- Enlace «Saltar al contenido», encabezados en orden (en la portada el del paso 1 queda solo para lectores de pantalla), etiquetas visibles.
- Foco visible de 2 px; la barra fija no lo tapa.
- Estados con `role="status"` y `role="alert"`; los valores del perfil, con `aria-live`.
- Sin desbordamiento a 390 px.

## Hoja para imprimir

- Papel blanco y tinta negra en cualquier tema (`--paper`, `--paper-ink`): se imprime en blanco y negro sin gastar tóner en fondos.
- Todo lo que mide va en mm, no en px ni rem: la placa a 1:1, la regla de 50 mm y la casilla de 3,5 mm (lo justo para marcarla a bolígrafo).
- La placa se parte en hojas de 180 × 215 mm: con 10 mm de margen caben en A4 y en carta y dejan sitio al pie con la regla. El margen va en `@page`, que no lee variables; si cambia, cambian `TILE_W` y `TILE_H` en `sheet.ts`.
- Solo se imprime la hoja cuando se pide con su botón; tras imprimir se quita, y Ctrl+P vuelve a imprimir la página.

## Límites conocidos

- Los avisos del núcleo salen en español también con la interfaz en inglés. Los errores del núcleo, en inglés, llevan la etapa que falló y el mensaje original como detalle.
- No se ha probado con un lector de pantalla real, ni arrastrando un archivo con el ratón (solo con el selector de archivos).
- En Linux o Android sin DIN instalada, los títulos caen a la condensada o a la del sistema.

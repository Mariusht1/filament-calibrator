# Propuesta de diseño (borrador, sin código)

Estado: **propuesta para aprobar**. No se ha tocado `web/`. Base: capturas de la portada a 1440 px y a 390 px (tema oscuro) y lectura de `DESIGN.md`. No se ha mirado el tema claro, ni la mesa de trabajo completa, ni con lector de pantalla.

## Brief

- **Qué es la página**: una herramienta con portada. La portada es de *persuadir* (explicar y llevar a soltar el archivo); la mesa de trabajo es de *operar* (completar la tarea). Cada una se diseña con su criterio: la portada puede tener punto de vista; la mesa, precisión y calma.
- **Para quién**: alguien con una impresora 3D que no sabe de G-code, y marcas de filamento que quieran ofrecérsela a sus clientes.
- **Qué debe sentir**: instrumento de taller, fiable y concreto. Nada de plantilla genérica: sin degradados violeta, sin imágenes de stock, sin tarjetas iguales en fila.
- **La acción**: soltar un archivo laminado. Todo lo demás de la portada la sirve o sobra.
- **Fuera de alcance**: cuentas, servidor, otras marcas en la interfaz, fuentes web, logotipos de terceros.

## Lo que se ve hoy (de las capturas)

Funciona y es coherente: paleta con significado (cada prueba tiene su color), tipografía DIN del sistema, zona de archivo clara, sin desbordes a 390 px.

Lo que mejoraría:
1. **La portada describe en vez de demostrar.** El dibujo de la zona de archivo es un esquema genérico (filas de cuadros). Lo único que solo este producto puede enseñar es una placa real con sus torres de retracción; no se ve hasta después de cargar un archivo.
2. **Demasiado texto antes de la acción** a 1440 px: titular, párrafo, tres pasos, cinco etiquetas y el aviso compiten con la zona de archivo. A 390 px el paso 1 queda justo bajo la zona de archivo.
3. **Jerarquía plana en el bloque izquierdo**: «Cómo conseguir el archivo» y «Qué mide la placa» tienen el mismo peso visual.
4. **Movimiento correcto pero sin carácter**: entrada de bloques y animación de «procesando»; las pulsaciones y transiciones no están afinadas (curvas, duraciones, origen).

## Propuesta (tres movimientos, en este orden)

1. **Portada con una placa de ejemplo real.** Sustituir el esquema por la vista previa de una placa generada por el propio núcleo con una impresora y un material de ejemplo (rotulada «ejemplo»), con la vista lateral de las torres y sus retracciones. Sin imágenes externas. Demuestra el producto antes de pedir nada.
2. **Menos texto sobre el pliegue.** Los tres pasos pasan a una tira compacta (en escritorio, en horizontal bajo el titular); «Qué mide la placa» se reduce a las fichas de color, que ya son el sistema visual. Aviso experimental se mantiene visible pero más corto.
3. **Pulido de interacción**: pulsación 0,97 con retorno suave, curvas de salida fuertes, transiciones de 150–220 ms, solo `transform` y `opacity`, `prefers-reduced-motion` respetado como hasta ahora.

**Lo que NO propongo**: un desplazamiento cinemático. Es para páginas de marketing largas; una herramienta de una pantalla pierde velocidad y claridad con ello. Solo valdría un reparto suave de la placa de ejemplo al hacer scroll, y lo dejaría para una segunda ronda.

## Cómo se comprobará

Capturas en escritorio y 390 px, tema claro y oscuro, con y sin «reducir movimiento»; contraste AA como en `DESIGN.md`; tests y `npm run build`; todo en una rama aparte (`diseno-portada`), sin fusionar hasta tu orden. Las variables nuevas, solo en `web/src/style.css`; el porqué, en `DESIGN.md`.

## Preguntas

1. ¿Te vale el punto 1 (placa de ejemplo en la portada) o prefieres mantener el esquema?
2. ¿Quieres que mire también el tema claro y la mesa de trabajo antes de decidir?
3. ¿Dejamos fuera el desplazamiento cinemático, como propongo?

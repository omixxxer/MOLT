# Validación

[← Volver al README](../README.md)

Qué se ha comprobado del generador de outfits, la maleta, el tiempo y las pantallas, y lo que queda sin revisar. La evaluación de los modelos de IA está en [Modelos de IA](modelos-ia.md).

## Validación del generador, la maleta y el tiempo
Las pruebas ([`outfitGenerator.test.ts`](../src/outfits/outfitGenerator.test.ts), [`packingPlan.test.ts`](../src/trips/packingPlan.test.ts), [`openMeteo.test.ts`](../src/weather/openMeteo.test.ts)) cubren:
- **Generador:** 300 armarios aleatorios y repetibles (0 a 40 prendas, una de cada cuatro sin ningún atributo, algunas en la lavadora) con ocasiones, temperaturas de -25 a 48 °C, lluvia, viento, prendas fijadas y excluidas. En cada propuesta se comprueba que se puede vestir (una prenda por tipo, salvo una camiseta debajo de la parte de arriba; arriba y abajo o una pieza), que respeta lo fijado, lo excluido, la lavadora, «Formal» y las capas, y que las puntuaciones están entre 0 y 100. Cuando no hay propuesta, siempre se explica por qué. Además: armarios de una sola combinación, solo un vestido, prendas sin atributos en todas las ocasiones y temperaturas, todo en la lavadora, -20 y 45 °C, y 2.000 prendas.
- **Maleta:** viajes de 1 a 14 días con los tres estilos de maleta, una sola combinación posible, prendas sin atributos, todo en la lavadora, días alternos de -15 y 42 °C, días más allá de la previsión (medias de años anteriores), un día editado con una prenda ya borrada y 14 días con historial de uso.
- **Open-Meteo**, con respuestas simuladas: lugar inexistente, sin red, búsqueda cancelada, respuesta ilegible, previsión que no llega a todos los días, día sin temperaturas, día sin los datos opcionales, parte del viaje guardado y la red caída, un año pasado que falla, y viajes lejanos que cruzan el 29 de febrero.

**Fallos encontrados y corregidos:**
- **Lentitud con historial.** Cada combinación (unas 1.800 por búsqueda) volvía a recorrer y fechar todas las valoraciones y los días de uso, y a normalizar los mismos textos. Ahora se resumen una vez por búsqueda. Los resultados son idénticos: se comparó con la versión anterior en 400 búsquedas y 25 viajes aleatorios con historial. Mediana en el equipo de desarrollo, en las pruebas (jsdom), con 120 prendas, 300 valoraciones y 200 días de uso; el cálculo es en el hilo principal:

  | | Antes | Después |
  |---|---|---|
  | Un outfit, sin historial | 78–80 ms | 29–31 ms |
  | Un outfit, con historial | 691–785 ms | 34–35 ms |
  | Maleta de 14 días, sin historial | 3,7–4,8 s | 1,0–1,2 s |
  | Maleta de 14 días, con historial | 25–27 s | 1,1–1,3 s |

- **Viajes lejanos que cruzan el 29 de febrero:** las medias de años anteriores pedían un día de menos (o de más) y el viaje no se podía preparar («La previsión no cubre todas las fechas»). Ahora cada año pasado se pide con el mismo número de días.
- **Respuesta ilegible del servicio:** se atribuía a la conexión («Comprueba tu conexión»); ahora dice que la respuesta no se ha podido leer.
- **Camisetas básicas casi nunca propuestas (26-11-2026).** Con un armario real de 17 partes de arriba (3 camisetas), en una semana de propuestas de Diario en otoño salían en 2 de 35 sin previsión y 2 de 35 a 16 °C. Ninguna regla las excluía, pero tres las castigaban: un outfit con una sola prenda con estética (unas zapatillas «Urbano») puntuaba peor (66) que uno sin ninguna (72); las preferencias de color restaban 2 por cada prenda, así que camiseta + chaqueta perdía por llevar una pieza más; y el abrigo de más que da una chaqueta que te puedes quitar se castigaba igual que ir demasiado abrigado. Ahora salen 5 de 35 sin previsión, 4 a 16 °C y 8 a 20 °C (su parte es ~6); a 26 °C son todas camisetas y a 8 °C casi ninguna. «Un solo estampado» ya no se dice de un outfit todo liso.
- **Varios accesorios fijados:** con dos o más fijados, «Otra con lo fijado» no encontraba ninguna combinación (se probaban de uno en uno) y lo explicaba como prendas que no pueden ir juntas. Ahora van todos juntos.

**Límites que quedan:**
- **La maleta se calcula en un worker** ([`planner.worker.ts`](../src/trips/planner.worker.ts), con [`plannerClient.ts`](../src/trips/plannerClient.ts)): preparar, reajustar y «Otra opción» no bloquean la pantalla. Con 120 prendas, 300 valoraciones y 200 días de uso, un viaje de 14 días bloqueaba el hilo principal 869–921 ms en una sola tarea (escritorio, Chromium, modo desarrollo); en el worker, ninguna tarea larga y un temporizador cada 16 ms se retrasa como mucho 2 ms. Tarda lo mismo (0,8–1 s) y da el mismo resultado. Donde no hay workers se calcula como antes. No se ha medido en móvil, donde tardará más, pero ya sin congelar la pantalla.
- Cada búsqueda considera como mucho 7 partes de arriba, 7 de abajo, 7 vestidos o monos, 3 capas, 3 calzados y 2 accesorios, elegidos por cómo encajan; el resto del armario aparece al pedir más propuestas. Las propuestas llevan como mucho un accesorio y una joya; más se añaden a mano en el estudio.
- Por capas solo van dos partes de arriba: una camiseta debajo de un jersey, una sudadera o una camisa. No se proponen tres capas (camiseta, camisa y jersey) ni una camisa debajo de un jersey. Con las capas, una búsqueda prueba más combinaciones: 17 ms de mediana y 34 ms como mucho con 120 prendas sintéticas, y 24 ms y 61 ms con el armario real de 41 prendas y su historial (navegador de escritorio, servidor de desarrollo).
- Cuánto abriga una prenda se deduce de su tipo y su composición; una prenda sin tipo usa un valor medio de su categoría. Con poca ropa de abrigo a -20 °C se propone igualmente lo mejor que hay, con el aviso «Puede darte frío».
- Las puntuaciones son reglas, no un modelo validado con usuarios.
- Sin previsión, las estaciones son las del hemisferio norte.
- Más allá de 16 días se usa la media de dos años, sin probabilidad de lluvia; si una parte del viaje no se puede consultar, no se planifica el viaje con días a medias.

## Pantallas y teclado

Revisión de Armario, Outfits y Maleta (con sus paneles, el selector de prendas, «Mis outfits», la lista de la maleta y el formulario de viaje) a 360, 768 y 1280 px, con un armario de prueba de 26 prendas, nombres largos, un outfit y un viaje. Se midió en el navegador el desbordamiento horizontal, el tamaño de cada zona táctil, lo que queda bajo la barra inferior al final de la página y dónde acaba el foco al recorrer cada pantalla con el teclado, hacia delante y hacia atrás. Problemas, de más a menos grave:

1. **Grave, corregido. El foco del teclado quedaba tapado** por la barra inferior o por la barra fija de acciones de Outfits: a 360 px, 9 controles de Outfits y 7 de Maleta (algunos del todo); a 1280 px, 3 de Maleta (hasta la mitad). Incumplía WCAG 2.2, criterio 2.4.11. Ahora la página reserva ese espacio al desplazarse hacia un elemento (`scroll-padding`), también bajo la barra de búsqueda del armario y en el panel de edición de prenda: ningún control queda tapado en los tres anchos.
2. **Media, corregido. Tabletas táctiles con tamaños de ratón:** a partir de 721 px los controles medían 30–38 px y la barra inferior 36 px, porque los tamaños para el dedo solo se aplicaban en anchos de móvil. Ahora dependen también del tipo de puntero: con el dedo, 40–44 px en cualquier ancho; con ratón, nada cambia.
3. **Media, corregido. Botones de texto de 16–18 px de alto** («Empezar de cero», «Añadir tu ciudad», «A la lavadora»): una zona invisible alrededor los lleva a 30–43 px sin mover nada ni pisar los controles vecinos.
4. **Media, corregido. Lista de la maleta:** la casilla de lo que no es ropa solo respondía sobre el texto (19 px de una fila de 44), y los botones de quitar y de cerrar medían 28 y 34 px. Ahora toda la fila marca y, con el dedo, los botones miden 40 px.
5. **Leve, se deja.** El enlace «Datos de Open-Meteo» mide 15 px de alto, pero va dentro de una frase (excepción del criterio 2.5.8).
6. **Leve, se deja.** Chips e iconos miden 40 px con el dedo: por encima del mínimo de WCAG (24 px) y por debajo de los 44 px que recomienda Apple.
7. **Leve, se deja.** A 768 px la barra de acciones de Outfits no queda fija y el contenido pasa bajo la barra inferior al desplazarse (con un desenfoque que no bloquea los toques). Al final de la página no queda nada tapado.

**Sin problemas:** ninguna pantalla desborda en horizontal en los tres anchos; las barras fijas quedan 10 px por encima de la navegación; el detalle y el selector se abren por encima de la navegación, reciben el foco y se cierran con Escape; el foco se ve al usar Tab. El gesto de deslizar en Outfits (cambiar de idea) tiene su alternativa en los botones de «Otras ideas» y en «Otra combinación», que funcionan con teclado.

**Sin revisar:** dispositivos reales (iOS Safari, Android), lectores de pantalla, horizontal en móvil, el formulario con una foto ya elegida (su barra se comprobó solo por sus medidas en CSS) y la importación de varias prendas con fotos.

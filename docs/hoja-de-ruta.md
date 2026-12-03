# Hoja de ruta

[← Volver al README](../README.md)

Lo que falta y lo que ya está hecho.

## Contenido

- [Propuestas pendientes](#propuestas-pendientes)
- [Próximos pasos](#próximos-pasos)
- [Hecho](#hecho)

## Propuestas pendientes

De más a menos prioritarias:

- **Cancelar el recorte de una foto que ya no está** (quitada o editada): ahora se descarta su resultado pero sigue usando la CPU, y el recorte de la foto nueva puede tardar 30–60 s.
- **Colores favoritos solo de la paleta:** las preferencias aceptan cualquier texto (en el armario de desarrollo había una «O»), que no coincide con ningún color y resta en todas las propuestas.
- **Probar «Desde un look» con una foto real de cuerpo entero** tras los últimos cambios (solo revisado en el código) y las fotos de etiqueta con etiquetas reales.

## Próximos pasos

- Validar «Desde un look» con selfies reales, el aviso de duplicados en «Desde un look», y registrar el look como «me lo pongo hoy».
- Copia en Drive por archivos (solo las fotos que cambian) en lugar de un ZIP completo, para armarios grandes.
- Capa opcional de lenguaje natural para explicar y ordenar outfits, enviando solo texto.
- Tendencias, con una fuente fiable y fechada.
- Probar la usabilidad en móvil y escritorio, y medir la maleta en un móvil (ver [«Validación del generador, la maleta y el tiempo»](validacion.md#validación-del-generador-la-maleta-y-el-tiempo)).
- Medir en un móvil real (Android y iPhone) la memoria y el tiempo del análisis y del recorte, y [`bench/webgpu.html`](../bench/webgpu.html) para ver si allí compensa WebGPU.
- Más fotos de pulseras y anillos (79 y 110 hoy) y de joyas de producto, y medir el modelo con fotos propias de joyas.
- Más capas: camisa debajo de un jersey, o tres capas.
- El mismo aviso en «Varias prendas», en las tarjetas cuyo recorte no salió o es dudoso.
- Collages más limpios: lo que más los afea son los restos de colcha de algunos recortes y las prendas sin recorte, que se ven como un rectángulo con su fondo y tapan lo que tienen debajo (6 de 41 en el armario de desarrollo).

## Hecho

- Exportar e importar el armario completo (JSON + imágenes), como copia de seguridad y para cambiar de dispositivo.
- Quitar el fondo de las fotos y medir el color solo sobre la prenda.
- Prototipo: añadir prendas desde una foto de cuerpo entero y guardar el look.
- «Me lo pongo hoy» con calendario, y estadísticas (coste por uso, prendas olvidadas, colores, marcas).
- Separar metadatos e imágenes en IndexedDB y cargar miniaturas bajo demanda (la lista de 2.000 prendas pasa de 240–361 ms a 25–61 ms en escritorio).
- Copia de seguridad opcional en el Google Drive del propio usuario.
- Guardar los planes de viaje.
- Revisar Armario, Outfits y Maleta en móvil, tableta y escritorio, con teclado (ver [«Pantallas y teclado»](validacion.md#pantallas-y-teclado)).
- Dividir el bloque principal de JavaScript: las pantallas se cargan bajo demanda (433 kB al abrir, antes 582 kB). La inferencia (analizador de 41 kB, cargador de ONNX Runtime de 77 kB y su WebAssembly de 14,8 MB) no entra en el bloque inicial (429 kB): se pide al abrir el formulario, «Varias prendas» o «Desde un look». El service worker no precachea ni los modelos ni el WebAssembly, que se guardan en caché la primera vez que se usan.
- Inferencia fuera del hilo principal, para que analizar fotos no congele la interfaz.
- Validar el generador y la maleta con armarios pequeños, grandes e incompletos, tiempo extremo y fechas fuera de la previsión.
- Recortar con un tercio de la memoria: la atención global de SlimSAM, cabeza a cabeza (pico de 2,7–3,1 GB a ~1 GB, los mismos recortes).
- Lápiz de editar la foto más visible (oscuro y de 32 px, con el icono nuevo) en «Una prenda», su etiqueta y «Varias prendas», y añadido en «Desde un look».
- Joyería como categoría propia (reloj, collar, pulsera, pendientes y anillo), con su migración y sus reglas en los outfits; y los pantalones cortos vaqueros reconocidos por su forma.
- Que el modelo detecte anillos, collares, pulseras y pendientes, con la categoría Joyería (heads-v5, 25-11-2026).
- Formulario: la subcategoría se abre con todas las opciones aunque ya tenga una; lo elegido a mano no se pierde al añadir o editar fotos; varias fotos de etiqueta con el botón de galería más grande.
- Nombres con el color concordando en género y número, con migración de los guardados.
- Camisetas básicas en las propuestas de outfits, en su proporción.
- Accesorios y joyas en un solo sitio «Accesorio», sin límite de piezas, en el estudio y en la Maleta.
- Outfits por capas: una camiseta debajo de un jersey, una sudadera, una camisa o una chaqueta de parte superior, en el motor, el collage, el estudio y la Maleta; también en otoño e invierno sin previsión.
- «Chaqueta» también en Parte superior, que en los outfits es la prenda de arriba y nunca la capa.
- «Analizar de nuevo» actualiza el nombre de la prenda si era el propuesto.
- Paneles lisos para todo el texto sobre el fondo animado, en todas las pantallas.
- Inicio: «Para hoy» sin la lista de prendas, animaciones en los botones principales, y «Te falta» y sus botones en lila.
- Componentes de React Bits: Star Border en el botón principal de cada pantalla, Pulse Heart en «Guardar» del estudio y Flip Card en «Mis outfits».
- «Mis outfits» rediseñado: la Flip Card es la tarjeta (se inclina con el ratón y, girada, enseña sus prendas con «Cambiar» y «Eliminar»), y debajo el nombre con «Me lo pongo hoy» como un botón pequeño.
- Nombres largos de outfit enteros, en varias líneas, en «Mis outfits».
- Invitar a recortar la foto ajustada a la prenda al quitarle el fondo en «Una prenda» (los restos de colcha bajan al recortarla).
- **Traer la foto de una tienda:** pegarla (Ctrl+V o «Pegar imagen»), arrastrarla desde su pestaña o compartirla con Molt desde el móvil, marcada para que no entre en los datos de entrenamiento. Falta probar «Compartir → Molt» en un Android real.

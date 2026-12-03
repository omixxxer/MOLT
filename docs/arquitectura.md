# Arquitectura

[← Volver al README](../README.md)

Tecnologías, carpetas y base de datos.

## Visión general

React 19, TypeScript y Vite (pantallas, formulario, detalle de prenda y fondo animado cargados bajo demanda con `React.lazy`); Dexie sobre IndexedDB; PWA con `vite-plugin-pwa`; inferencia con `onnxruntime-web` (WebAssembly). La interfaz usa componentes de [React Bits](https://reactbits.dev) (MIT + Commons Clause) e iconos de Hugeicons: Pill Nav (navegación inferior), Pattern Waves (fondo, con OGL), Gradual Blur (desenfoque del contenido que pasa bajo la navegación), Lattice Loader (estados de carga, con cronómetro mientras se analizan fotos o se lee la etiqueta) y Counter (número de prendas, con cifras que ruedan). Todos respetan la preferencia de movimiento reducido del sistema. Se usan a través de [`reactBits.ts`](../src/components/reactBits.ts), que les da tipos con todas las propiedades opcionales.

| Carpeta | Contenido |
|---|---|
| `src/app/` | Pantallas, navegación y estado |
| `src/components/` | Formulario y detalle de prenda, galería, generador de outfits, maleta; `garmentForm/` agrupa las piezas del formulario (fotos, etiqueta, análisis, campos, nombre sugerido y registro del análisis) |
| `src/ai/` | Clasificador ONNX, lector de texto (OCR), marcas, talla y composición, reglas de uso, color |
| `src/db/` | Base de datos Dexie, repositorio de prendas (datos, fotos y miniaturas en almacenes separados), códigos, copia de seguridad y reducción de fotos |
| `src/cloud/` | Inicio de sesión con Google, API de Drive y guardado automático |
| `src/outfits/` | Generación y puntuación de outfits |
| `src/weather/` | Cliente de Open-Meteo |
| `src/ml/` | Taxonomía compartida con el entrenamiento y exportación de datos |
| `ml/` | Entrenamiento, evaluación y exportación del modelo propio (Python) |
| `public/models/` | Modelos ONNX del clasificador y del OCR, con sus avisos de licencia |
| `bench/` | Mediciones en el navegador: lectura del armario con armarios sintéticos, clasificador y color con un conjunto etiquetado local, revisión de colores, «Desde un look» y prendas recompuestas; no se publican |

## Base de datos

La base local se llama `molt-wardrobe` y está en la versión 10. Al abrirse trae los datos de `vesta-wardrobe`, el nombre anterior de la app, en una sola transacción, y borra la antigua en un arranque posterior:

| Almacén | Índices | Contenido |
|---|---|---|
| `garments` | `id`, `category`, `name`, `updatedAt`, `&code` | Prendas: atributos, código, análisis, tamaño de la miniatura y si tienen recorte. Ningún `Blob` |
| `garmentPhotos` | `garmentId` | Fotos originales de cada prenda (principal, adicionales, etiquetas y recorte sin fondo) como `Blob` |
| `garmentThumbnails` | `garmentId` | Miniatura de cada prenda como `Blob` |
| `garmentCodeCounters` | `prefix` | Último número dado a cada prefijo de código |
| `outfits` | `id`, `createdAt`, `favorite`, `kind` | Outfits generados y manuales guardados, con historial de uso |
| `preferences` | `id` | Preferencias del generador |
| `outfitFeedback` | `id`, `type`, `createdAt` | Valoraciones que ajustan las puntuaciones |
| `trendPacks` | `id`, `version`, `publishedAt` | Reservado para tendencias (sin pantalla todavía) |
| `trips` | `id`, `startDate` | Planes de viaje guardados |

Las migraciones conservan los datos: v2 añade dimensiones a prendas antiguas; v3, el feedback; v4, el tipo de outfit; v5, los códigos de prenda (asignados por fecha de alta) y sus contadores; v6 convierte la formalidad anterior en niveles de estilo (Casual → Diario, Smart casual → Arreglado, Formal → Formal), también en las preferencias y en los outfits guardados; v7 añade los viajes; v8 saca las fotos, el recorte y la miniatura de cada prenda a `garmentPhotos` y `garmentThumbnails`, prenda a prenda, sin tocar el resto de almacenes (una prenda antigua sin miniatura conserva su foto, que se usa en su lugar). v9 sigue la taxonomía v6 ([`garmentUpgrades.ts`](../src/db/garmentUpgrades.ts)): las joyas guardadas como Accesorio pasan a Joyería (con sus códigos), y los «Vaqueros» y demás pantalones largos con un recorte corto pasan a «Pantalón corto» con sus temporadas, salvo que el tipo (o las temporadas) se eligieran a mano; lo mismo al importar una copia anterior. v10 hace concordar los colores de los nombres propuestos con su prenda («Sudadera blanco» → «Sudadera blanca», «Botas negro y gris» → «Botas negras y grises»): solo cambia la gramática de los nombres que acaban en colores, y un nombre escrito a mano como «Top de entrenamiento» no se toca; también al importar una copia. En el armario de desarrollo (41 prendas) corrigió 11 nombres. Una base en v10 ya no la abre una versión anterior de la app. La migración v7 → v8 tiene su prueba, que parte de datos en v7, en [`src/db/database.migration.test.ts`](../src/db/database.migration.test.ts).

**Qué se lee y cuándo.** Al abrir la app se lee solo `garments` (sin imágenes). Cada pantalla (Armario, Inicio, Outfits, Historial, Maleta) pide las miniaturas de las prendas que muestra, agrupadas en una sola lectura; las fotos originales se leen al abrir el detalle o editar y al exportar una copia o los datos de entrenamiento, nunca en la lista. Las URL de objeto se revocan cuando la imagen cambia o sale de la pantalla. Cambiar solo la disponibilidad de una prenda no reescribe sus fotos.

### Medición de la lectura inicial

Con [`bench/storage.html`](../bench/storage.html) (`npm run dev` y abrir `/bench/storage.html`): crea un armario sintético en una base aparte con el esquema anterior (imágenes dentro de cada prenda), mide, lo migra y vuelve a medir. Cada prenda lleva una foto de 300 kB y una miniatura de 40 kB con bytes aleatorios. Medido el 16-11-2026 en escritorio (Windows 10, Chromium 156, servidor de desarrollo), tres ejecuciones por tamaño (dos con 2.000); se da el intervalo, porque entre ejecuciones varía hasta el doble según la carga del equipo. «Lista» es la mediana de 6 lecturas, cada una con una conexión nueva.

| Prendas | Lista, antes | Lista, después | `Blob` que devuelve la lista, antes | Después | Leer 40 miniaturas, antes | Después | Migración |
|---|---|---|---|---|---|---|---|
| 100 | 11–23 ms | 1,5–4,2 ms | 200 (34,8 MB) | 0 | 4–14 ms | 7–16 ms | 0,2–0,5 s |
| 500 | 54–139 ms | 5–14 ms | 1.000 (174,1 MB) | 0 | 6–19 ms | 7–21 ms | 0,8–1,9 s |
| 2.000 | 240–361 ms | 25–61 ms | 4.000 (696,3 MB) | 0 | 9–15 ms | 6–20 ms | 7–15 s |

- **Tiempo:** en cada ejecución la lista se leyó entre 4 y 16 veces más rápido; la primera lectura con 2.000 prendas pasó de 0,6–1,8 s a 28–59 ms. Leer las miniaturas de la primera tanda cuesta lo mismo que antes.
- **Memoria:** en Chromium, leer un registro no carga los bytes de sus `Blob` (leer después los 4.000 costó 3,9–5,5 s aparte), así que antes la lista ya solo retenía referencias. El crecimiento del *heap* de JavaScript al leer la lista (`performance.memory`, de poca resolución) no pasó de 4 MB ni antes ni después: no hay diferencia medible. No se ha podido medir la memoria que ocupan los `Blob` fuera del *heap*, ni Firefox, Safari o un móvil, donde el coste de la lectura anterior puede ser distinto.
- **Límites:** la migración se hace en una sola transacción al abrir la app tras actualizar (7–15 s con 2.000 prendas en este equipo, sin indicador de progreso propio) y puede necesitar espacio para las fotos por duplicado hasta que termina. Los datos son bytes aleatorios, no JPEG reales: no se mide la decodificación de imágenes.

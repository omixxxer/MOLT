<div align="center">

<img src="public/icons/icon-192.png" alt="Logo de Molt" width="96">

# Molt

Cataloga tu ropa con una foto, crea outfits según el plan y el tiempo, y prepara la maleta de tus viajes.

[![CI](https://github.com/omixxxer/MOLT/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/omixxxer/MOLT/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-149eca)
![TypeScript 5.7](https://img.shields.io/badge/TypeScript-5.7-3178c6)
![PWA](https://img.shields.io/badge/PWA-instalable-5a0fc8)
[![Licencia: propietaria](https://img.shields.io/badge/licencia-propietaria-lightgrey)](LICENSE)

**[Abrir Molt](https://molt.omixer.workers.dev)** · [Documentación](#documentación) · [Hoja de ruta](docs/hoja-de-ruta.md)

<img src="docs/img/portada.webp" alt="Tres pantallas de Molt: el armario, la propuesta de hoy y las ideas de outfit" width="100%">

</div>

Molt es un armario virtual *local-first*. Las prendas, las fotos y los outfits se guardan en tu navegador, y la IA que analiza las fotos se ejecuta en tu propio dispositivo. Sin cuenta, sin servidor y sin analítica.

## Funcionalidades

| | |
|---|---|
| **Catálogo con IA** | Reconoce tipo, colores y estampado, quita el fondo y lee la marca, la talla y la composición de la etiqueta. Tú revisas cada sugerencia. |
| **Muchas prendas a la vez** | Analiza un lote de fotos, agrupa las de cada prenda y avisa si una se parece a otra que ya tienes. |
| **Outfits** | Propone combinaciones según la ocasión, el tiempo, los colores, las capas y lo que llevas últimamente. |
| **Historial y estadísticas** | Calendario de lo que llevaste, coste por puesta, prendas olvidadas y huecos del armario. |
| **Maleta** | Reparte un outfit por día compartiendo prendas y se ajusta cuando cambia la previsión. |
| **Copias** | Exporta e importa el armario en un ZIP. La copia en Google Drive es opcional: cada instalación debe configurarla. |
| **Desde un look** *(prototipo)* | Encuentra y recorta las prendas de una foto de cuerpo entero. |

El detalle de cada una está en [Funcionalidades](docs/funcionalidades.md).

### Quita el fondo de tus fotos

<img src="docs/img/recorte.webp" alt="Tres prendas antes y después de quitarles el fondo: un vestido, un abrigo y un jersey" width="100%">

### Así se ve

| Mis outfits | Maleta | Historial |
|:---:|:---:|:---:|
| <img src="docs/img/outfits.webp" alt="Pantalla de outfits guardados" width="240"> | <img src="docs/img/viaje.webp" alt="Un viaje a Lisboa con el tiempo y la ropa de cada día" width="240"> | <img src="docs/img/historial.webp" alt="Calendario con lo que se llevó cada día" width="240"> |

<sub>Capturas del armario de ejemplo de la app, con un viaje y una previsión de muestra. Las fotos de las prendas son del <a href="https://github.com/alexeygrigorev/clothing-dataset">Clothing Dataset</a> (CC0).</sub>

## Privacidad

- **Tus fotos se analizan en tu dispositivo.** Solo salen de él si activas la copia en tu propio Google Drive o si exportas una copia.
- **Conexiones externas, solo cuando hacen falta:** Open-Meteo (tiempo), Wikipedia y Wikimedia Commons (foto del destino) y Google Drive (copia opcional).
- **Haz copias.** Borrar los datos del sitio borra el armario, y ni la base de datos ni la copia van cifradas.

Más en [Privacidad](docs/privacidad.md) y en la [política de privacidad](https://molt.omixer.workers.dev/privacidad) de la app.

## Puesta en marcha

Requisitos: Node.js 20.19+ o 22.12+, y npm.

```sh
git clone https://github.com/omixxxer/MOLT.git
cd MOLT
npm install
npm run dev
```

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Pruebas (Vitest, jsdom, fake-indexeddb) |
| `npm run build` | Comprueba los tipos, compila y vigila el tamaño de los archivos |
| `npm run preview` | Previsualiza la compilación |

La copia en Google Drive necesita un ID de cliente: ver [Copias de seguridad y datos](docs/copias-y-datos.md#copia-en-google-drive).

## Tecnología

| Parte | Tecnología |
|---|---|
| Interfaz | React 19, TypeScript, Vite, PWA |
| Datos | IndexedDB con Dexie |
| IA en el dispositivo | ONNX Runtime Web y MediaPipe (WebAssembly) |
| Modelos | Clasificador propio sobre DINOv2, SlimSAM (recorte), PaddleOCR (texto), MediaPipe (pose y partes del cuerpo) |
| Entrenamiento | Python, en [`ml/`](ml/README.md), solo con datos cuya licencia permite uso comercial |
| Publicación | Cloudflare Workers, desde `main` |

## Documentación

| Documento | Contenido |
|---|---|
| [Funcionalidades](docs/funcionalidades.md) | Cada pantalla, con sus reglas y mediciones |
| [Arquitectura](docs/arquitectura.md) | Carpetas, base de datos y migraciones |
| [Modelos de IA](docs/modelos-ia.md) | Modelos, calidad, rendimiento, evaluación y límites conocidos |
| [Entrenamiento](ml/README.md) | Datos, entrenamiento y exportación del modelo propio |
| [Validación](docs/validacion.md) | Pruebas del generador, la maleta, el tiempo, las pantallas y el teclado |
| [Copias de seguridad y datos](docs/copias-y-datos.md) | ZIP, Google Drive y exportación de datos |
| [Privacidad](docs/privacidad.md) | Qué se guarda, conexiones externas y pérdida de datos |
| [Despliegue](docs/despliegue.md) | Publicación en Cloudflare Workers |
| [Hoja de ruta](docs/hoja-de-ruta.md) | Lo pendiente y lo hecho |

## Estado

En desarrollo activo. Aún **no se han medido la velocidad ni la memoria de los modelos en un móvil real**, y «Desde un look» es un prototipo. El resto de límites está en [Modelos de IA](docs/modelos-ia.md#límites-conocidos) y [Validación](docs/validacion.md).

## Licencia

Copyright © 2026 Ximo Martínez. **Todos los derechos reservados.** Que el código sea visible no concede ninguna licencia de uso, copia, modificación ni distribución: ver [LICENSE](LICENSE).

Los componentes de terceros (DINOv2, PaddleOCR, bibliotecas y datos de entrenamiento) conservan sus licencias, recogidas en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Los datos del tiempo son de [Open-Meteo](https://open-meteo.com/) (CC BY 4.0); su API gratuita es solo para uso no comercial.

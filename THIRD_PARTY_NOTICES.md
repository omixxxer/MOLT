# Componentes de terceros

Molt es software propietario (ver [LICENSE](LICENSE)). Los componentes de esta lista no son de Molt, no están cubiertos por su licencia y conservan la suya. Este archivo recoge sus avisos y atribuciones.

## Modelos incluidos en la app

| Componente | Archivos | Licencia | Fuente |
|---|---|---|---|
| DINOv2 ViT-S/14 (Meta) | `public/models/vesta/model_quantized.onnx` (backbone, pesos sin modificar, cuantizados a int8) | Apache-2.0 | [facebook/dinov2-small](https://huggingface.co/facebook/dinov2-small) |
| PaddleOCR PP-OCRv5 mobile, detector (PaddlePaddle) | `public/models/ocr/det.onnx` | Apache-2.0 | [PaddlePaddle/PP-OCRv5_mobile_det_onnx](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx) |
| PaddleOCR PP-OCRv5 mobile, reconocedor latino (PaddlePaddle) | `public/models/ocr/rec.onnx` | Apache-2.0 | [PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx](https://huggingface.co/PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx) |
| SlimSAM-77-uniform (poda de Segment Anything, Meta); el codificador, modificado por Molt (atención cabeza a cabeza, ver su `NOTICE.md`) | `public/models/sam/encoder.onnx`, `decoder.onnx` | Apache-2.0 | [Xenova/slimsam-77-uniform](https://huggingface.co/Xenova/slimsam-77-uniform) |

Las cabezas de clasificación y de segmentación que acompañan a DINOv2 en `model_quantized.onnx` son de Molt. Cada carpeta de modelos tiene además su `NOTICE.md`.

## Datos de entrenamiento de las cabezas

Las cabezas se entrenaron solo con datos cuya licencia permite uso comercial. Los datos no se distribuyen con la app; la atribución de cada imagen se conserva en el manifiesto de entrenamiento (fuera del repositorio).

| Fuente | Licencia |
|---|---|
| [Clothing Dataset](https://github.com/alexeygrigorev/clothing-dataset) (Alexey Grigorev) | CC0 1.0 |
| [Fashionpedia](https://fashionpedia.github.io/home/) | Anotaciones CC BY 4.0; solo fotos con licencia que permite uso comercial |
| [Open Images V7](https://storage.googleapis.com/openimages/web/index.html) (Google) | Anotaciones CC BY 4.0; fotos CC BY 2.0 de sus autores en Flickr |
| Fotos de [Unsplash](https://unsplash.com/license) y [Pexels](https://www.pexels.com/license/) | Licencias de Unsplash y Pexels |
| Fotos propias del titular | Del titular |

## Fotos del armario de ejemplo

Las 12 fotos de `public/demo/` (el armario de ejemplo de «Ver cómo funciona») son del [Clothing Dataset](https://github.com/alexeygrigorev/clothing-dataset) de Alexey Grigorev ([versión reducida](https://github.com/alexeygrigorev/clothing-dataset-small), particiones `test` y `train`), con licencia [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Cada `.jpg` es la foto original; cada `.webp`, su recorte hecho con el recortador de Molt.

## Ilustraciones

Las ilustraciones de `public/illustrations/` son de [unDraw](https://undraw.co) (Katerina Limpitsouni), con los colores cambiados y bajo su [licencia](https://undraw.co/license): uso gratuito, también comercial, sin atribución; no permite redistribuir las ilustraciones en colecciones ni usarlas para entrenar modelos. No están cubiertas por la licencia de Molt.

## Bibliotecas incluidas en la app

| Biblioteca | Licencia |
|---|---|
| [React](https://github.com/facebook/react) y React DOM | MIT |
| [Dexie.js](https://github.com/dexie/Dexie.js) | Apache-2.0 |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (Microsoft) | MIT |
| [OGL](https://github.com/oframe/ogl) | Unlicense |
| [Hugeicons](https://hugeicons.com) (`@hugeicons/core-free-icons`, `@hugeicons/react`) | MIT |
| [Workbox](https://github.com/GoogleChrome/workbox) (vía `vite-plugin-pwa`) | MIT |

### Componentes de React Bits

`src/components/` incluye componentes de [React Bits](https://reactbits.dev) (Pill Nav, Pattern Waves, Counter, Lattice Loader, Gradual Blur, Click Spark, Metallic Paint, Star Border, Pulse Heart y Flip Card), copiados desde su registro y, en algún caso, adaptados (textos en español en Lattice Loader). Su licencia es **MIT + Commons Clause**: se pueden usar en una aplicación, también comercial, pero no vender, sublicenciar ni redistribuir los componentes por sí mismos. No están cubiertos por la licencia de Molt.

> MIT + Commons Clause License Condition v1.0 — Copyright (c) 2026 David Haz. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, and distribute the Software as part of an application, website, or product, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. Commons Clause Restriction: You may use this Software, including for any commercial purpose, so long as you do not sell, sublicense, or redistribute the components themselves—whether alone, in a bundle, or as a ported version. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED. Texto completo: https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md

El sombreador de Metallic Paint está adaptado de Liquid Metal, de [Paper Shaders](https://github.com/paper-design/shaders) (Apache License 2.0).

Las herramientas de desarrollo y pruebas (Vite, TypeScript, Vitest, Testing Library…) y las de entrenamiento en `ml/` (PyTorch, Transformers, ONNX, Pillow, NumPy) no se distribuyen con la app; cada una tiene su licencia.

## Servicios externos

- [Open-Meteo](https://open-meteo.com): previsión y geocodificación, solo cuando el usuario consulta el tiempo. Datos bajo CC BY 4.0, atribución a Open-Meteo.com.
- [Google Drive API](https://developers.google.com/drive) e inicio de sesión de Google: solo si el usuario guarda o restaura su copia en su propio Drive. Sujeto a las condiciones de Google; la app no incluye código de Google.

## Licencia Apache-2.0

DINOv2, los modelos de PaddleOCR, SlimSAM y Dexie.js se distribuyen bajo la Licencia Apache, versión 2.0, cuyo texto completo está en [licenses/Apache-2.0.txt](licenses/Apache-2.0.txt).

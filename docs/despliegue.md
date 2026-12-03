# Despliegue en Cloudflare Workers

[← Volver al README](../README.md)

Cómo se publica la app desde `main`.

La app está publicada en <https://molt.omixer.workers.dev> como archivos estáticos de un Worker. Para conectar el repositorio: en el panel de Cloudflare, **Workers & Pages → Create application → GitHub**, elige este repositorio, usa `main` como rama de producción, `npm run build` para compilar y `dist` como carpeta de archivos.

- **Configuración:** [`wrangler.jsonc`](../wrangler.jsonc) dice a Cloudflare que publique `dist` como archivos estáticos (con `npx wrangler deploy` como orden de despliegue). Sin él, Cloudflare intentaba configurar el proyecto en cada compilación y, desde el 19-11-2026, fallaba al no poder modificar `vite.config.ts`: el check que dice si se publicó es «Workers Builds: molt», no `deploy` (que es el de GitHub Pages).
- **Cabeceras:** [`public/_headers`](../public/_headers) da el aislamiento que ONNX Runtime necesita para usar varios hilos. Comprueba en la consola del navegador que `crossOriginIsolated` es `true`.
- **Tamaño:** Cloudflare admite 25 MiB por archivo. `model_quantized.onnx` ocupa 24,55 MiB; `npm run build` falla con un aviso claro si un archivo pasa de ese límite ([`check-asset-size.mjs`](../scripts/check-asset-size.mjs)).
- **Comprobaciones:** [GitHub Actions](../.github/workflows/ci.yml) ejecuta las pruebas y la compilación en cada PR y en `main`.
- **Descarga:** Cloudflare no comprime los `.onnx`. El primer análisis descarga unos 42 MB (modelos y WebAssembly), el primer recorte con SlimSAM, otros 14 MB, y el primer recorte de una foto sin fondo transparente, los ~26 MB de MediaPipe (pose y partes del cuerpo). Después quedan en la caché del navegador.
- **Google Drive:** sin `VITE_GOOGLE_CLIENT_ID` en las variables de compilación del proyecto, la instalación funciona con la copia en ZIP y sin Drive. Para activarlo, añade esa variable, vuelve a desplegar y sigue los pasos de [«Copia en Google Drive»](copias-y-datos.md#copia-en-google-drive) con la dirección pública. Cloudflare redirige `/oauth/google.html` a `/oauth/google`, así que hay que comprobar el inicio de sesión de Google tras activarlo.
- **Open-Meteo:** su API gratuita solo cubre el uso no comercial.

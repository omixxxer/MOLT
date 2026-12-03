# Privacidad

[← Volver al README](../README.md)

Qué se guarda, dónde y qué conexiones hace la app.

- Prendas, fotos, outfits y preferencias se guardan solo en IndexedDB, en tu navegador. No hay backend, inicio de sesión ni analítica.
- Los modelos (clasificador, lector de texto, recorte y, en «Desde un look», la pose y las partes del cuerpo de MediaPipe) se sirven desde el propio origen y se ejecutan en el dispositivo con WebAssembly: **las fotos y las predicciones no salen del navegador**.
- Conexiones externas, solo cuando las usas: **Open-Meteo** al consultar el tiempo (recibe la ciudad y sus coordenadas, nunca el inventario ni las fotos), **Google Drive** si guardas o restauras allí la copia (recibe la copia completa, fotos incluidas, en tu propia cuenta) y **Wikipedia / Wikimedia Commons** al abrir un viaje sin foto (recibe el nombre del lugar).
- La [política de privacidad](../public/privacidad.html) (`/privacidad.html`, enlazada desde la cabecera y el menú **Datos**) lo explica para quien use la app. Es una página estática, fuera de la app, y una prueba ([`privacyPage.test.ts`](../src/privacyPage.test.ts)) comprueba que nombra el permiso de Drive, el archivo de la copia y cada servicio externo que permite la CSP.
- La política CSP solo permite conexiones al propio origen, a Open-Meteo (previsión, búsqueda de lugares e histórico) y a la API de Google (`www.googleapis.com`). La app no carga scripts de Google: el inicio de sesión ocurre en una ventana aparte.
- **Versiones nuevas** ([`appUpdate.ts`](../src/appUpdate.ts)): se buscan al abrir Molt, al volver a primer plano (como mucho una vez por minuto) y al recuperar la conexión. La nueva espera hasta que se pulsa «Actualizar» o se cierran todas las ventanas de Molt. El aviso solo sale en Inicio y Armario, sin una prenda abierta ni un lote de «Varias prendas» a medias, para no perder nada al recargar.
- La PWA precachea la interfaz, pero no los modelos ni los datos personales. Los modelos se guardan en Cache Storage tras la primera descarga, para funcionar sin conexión; cuando llega una versión nueva de un modelo, la anterior se borra de la caché.

Esto describe el diseño del código; no es una auditoría de tráfico.

**Pérdida de datos:** limpiar los datos del sitio, usar otro navegador o perfil, o la purga automática de algunos navegadores (Safari) borra o separa el armario. Con prendas guardadas, Molt pide al navegador almacenamiento persistente (el navegador puede negarlo) y, a partir de 5 prendas, recuerda hacer una copia si no hay ninguna o si la última tiene más de 14 días y el armario ha cambiado. Haz copias periódicas con **Datos → Exportar copia del armario**. IndexedDB no cifra los datos, y la copia tampoco va cifrada.

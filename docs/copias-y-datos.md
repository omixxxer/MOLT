# Copias de seguridad y datos

[← Volver al README](../README.md)

Cómo se guarda, se restaura y se exporta el armario.

Están en **Ajustes** (el engranaje de arriba a la derecha), repartidos en sus páginas: **Copias de seguridad** (exportar e importar), **Google Drive** y **Herramientas** (recortes y datos de entrenamiento). En Armario quedan los avisos (el recordatorio de copia, el estado de Drive) y, con el armario vacío, «Importa tu copia».
- **Exportar copia del armario:** un ZIP con todas las prendas y sus fotos (incluidas las de la etiqueta), los outfits guardados, las preferencias y las valoraciones. Sirve como copia de seguridad y para pasar el armario a otro navegador o dispositivo. Contiene tus fotos: guárdalo en un sitio seguro.
- **Mejorar los recortes** (Ajustes → Herramientas): vuelve a quitar el fondo de las prendas guardadas con recorte, en el dispositivo y con progreso (unos 5 s por prenda). Solo se guardan los que cambian (restos de colcha o suelo quitados, o la persona de una foto de tienda); los demás se quedan como estaban. «Deshacer los recortes» devuelve los anteriores mientras no se cierre la app. Las prendas guardadas «con fondo» no se tocan.
- **Importar copia:** lee el ZIP y, si ya tienes prendas, deja elegir entre **combinar** (añade lo que falta y, si una prenda está en los dos sitios, se queda la versión editada más recientemente) o **reemplazar** (el armario queda exactamente como la copia, con confirmación). Si un código ya lo usa otra prenda, la importada recibe uno nuevo. Una copia de una versión más reciente de la app se rechaza sin tocar nada.
- **Google Drive** (si la instalación tiene ID de cliente, ver [«Copia en Google Drive»](#copia-en-google-drive)): **Guardar en Google Drive**, **Restaurar desde Google Drive** (el mismo panel de combinar o reemplazar) y **Guardar automáticamente**, que sube la copia unos 30 s después del último cambio mientras la sesión de Google siga activa (una hora); cuando caduca, avisa y basta un toque para reconectar.
- **Exportar datos de entrenamiento:** un ZIP con las fotos y sus etiquetas normalizadas, sin nombre, marca, talla, notas ni foto de la etiqueta. Quedan fuera las prendas con fotos de una tienda o de internet.

## Copia en Google Drive
- La copia es el mismo ZIP, guardado como `molt-armario.zip` en la **carpeta oculta de la app** de tu Drive (permiso `drive.appdata`): Molt no puede ver el resto de tu Drive y el archivo no aparece entre tus archivos; lo ves (y puedes borrarlo) en Drive → Configuración → Administrar aplicaciones. Drive conserva versiones anteriores durante un tiempo.
- **Varios dispositivos:** si la copia de Drive se ha guardado desde otro dispositivo después de la última vez que este la vio, Molt no la sobrescribe: ofrece **Restaurar y combinar** o, confirmándolo, **Sobrescribir Drive**.
- **Inicio de sesión sin scripts de Google en la app:** una ventana va a la página de Google y vuelve a `/oauth/google.html`, que entrega el token a la app y se cierra. El token solo vive en memoria, dura una hora y no se guarda; en el navegador solo se recuerda si el guardado automático está activo y cuándo se guardó.

**Activarlo** (una vez, con tu cuenta de Google):
1. En [Google Cloud Console](https://console.cloud.google.com/), crea un proyecto y habilita **Google Drive API**.
2. En **Google Auth Platform → Público** (pantalla de consentimiento), tipo **Externo**, y añade tu cuenta en **Usuarios de prueba**. En **Acceso a datos**, añade el permiso `.../auth/drive.appdata`.
3. En **Clientes → Crear cliente**, tipo **Aplicación web**:
   - **Orígenes de JavaScript autorizados:** `http://localhost:5173` y `http://localhost:4173`.
   - **URI de redireccionamiento autorizados:** `http://localhost:5173/oauth/google.html` y `http://localhost:4173/oauth/google.html`.
   - Para la app publicada, añade también su origen (`https://molt.omixer.workers.dev`) y su `https://molt.omixer.workers.dev/oauth/google.html`, exacto, con `.html`.
4. Copia `.env.example` a `.env.local`, pon el ID de cliente en `VITE_GOOGLE_CLIENT_ID` y reinicia `npm run dev`. El ID de cliente no es secreto; `.env.local` está en `.gitignore`.
5. **Para que cualquiera pueda usarlo** (no solo los usuarios de prueba): en **Google Auth Platform → Público**, **Publicar app**. Hace falta un dominio propio verificado en Google Search Console: Google no acepta un subdominio de `workers.dev` como dominio autorizado. Hasta tenerlo, la app sigue en modo prueba. Como `drive.appdata` es un permiso no sensible, Google no exige verificación; sin verificar la marca, la pantalla de Google muestra el dominio en lugar del nombre y el logo de Molt. En **Marca**, la página de inicio es la dirección de la app y la política de privacidad, [`/privacidad`](../public/privacidad.html). En modo prueba solo pueden entrar hasta 100 cuentas añadidas a mano, y su autorización caduca a los 7 días.

Formato de la copia (`molt-wardrobe-backup`, versión 1; se siguen leyendo las `vesta-wardrobe-backup` anteriores al cambio de nombre): `backup.json` con todos los registros, donde cada foto se sustituye por la ruta de su archivo en `photos/<id de prenda>/`, más esos archivos. Así podrá sincronizarse archivo a archivo más adelante.

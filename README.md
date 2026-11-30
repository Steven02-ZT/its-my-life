# It’s My Life — Alv + Sofía

Archivo personal con estética de rock clásico y grunge: carteles de concierto, vinilos, recortes y amarillo de fanzine sobre negro y rojo. Vite + TypeScript + CSS, sin dependencias de ejecución. Las imágenes e historias incluidas son demostrativas.

## Desarrollo

```bash
npm ci
npm run dev
npm test
npm run build
```

Abre la URL que muestra Vite (por defecto `http://localhost:5173/its-my-life/`). La navegación usa hashes y funciona sin reglas de redirección SPA. Puedes configurar un Client ID en `.env.local` o introducirlo temporalmente en **Backstage → Configurar la conexión con Google**.

## Publicar en Netlify

1. Importa este repositorio en Netlify y selecciona la rama con estos cambios.
2. Netlify leerá `netlify.toml`: Node 22, comando `npm run build -- --base=/` y carpeta `dist`.
3. Añade la variable de entorno pública `VITE_GOOGLE_CLIENT_ID` con tu Client ID web; vuelve a desplegar si la cambias. No añadas un secreto de cliente.
4. En Google Cloud, añade el origen exacto del sitio, por ejemplo `https://tu-sitio.netlify.app`, a los **Orígenes JavaScript autorizados** del cliente OAuth. Añade también tu dominio propio si lo usas.
5. Comprueba `/site.webmanifest`: debe responder JSON con tipo `application/manifest+json`, nunca el HTML de inicio.

Netlify aplica `Cross-Origin-Opener-Policy: same-origin-allow-popups` a las páginas para permitir la comunicación con la ventana de Google. Vite sirve la misma cabecera en desarrollo y preview. No añadas `same-origin` ni `Cross-Origin-Embedder-Policy: require-corp` por encima de esta configuración si necesitas el selector OAuth.

No se ha creado ni publicado una cuenta o sitio de Netlify automáticamente.

## GitHub Pages

`npm run build` mantiene la base `/its-my-life/`. El workflow `.github/workflows/pages.yml` ejecuta pruebas y build en pull requests; despliega solo con push a `main` o `steven02-zt-its-my-life-pages`, o mediante ejecución manual. Configura **Settings → Pages → Source: GitHub Actions** y la variable de repositorio `VITE_GOOGLE_CLIENT_ID`.

GitHub Pages no aplica las cabeceras de `netlify.toml`. En un alojamiento con COOP estricto, configúralo como `same-origin-allow-popups`. Las advertencias internas de Google no sustituyen el resultado de la autorización: la interfaz solo confirma conexión al recibir un token válido con el permiso necesario.

El manifest y las imágenes usan rutas relativas a la base de compilación para funcionar tanto en `/` como en `/its-my-life/`.

## Google Photos: configuración y conexión

Se usa **Google Identity Services (`initTokenClient`)**, el flujo oficial para acceder a APIs desde una app de navegador. No se canjean códigos en `oauth2.googleapis.com/token`, no se necesita un backend y no se acepta ningún secreto de cliente.

En el proyecto de Google Cloud que prefieras:

1. Habilita **Google Photos Picker API**. Photos Library API es una API diferente y no sustituye al Picker.
2. Configura la pantalla de consentimiento y este alcance:
   `https://www.googleapis.com/auth/photospicker.mediaitems.readonly`.
3. Si el proyecto está en modo Testing, añade las cuentas que usarán la app como usuarios de prueba.
4. Usa un cliente OAuth de tipo **Aplicación web**.
5. Autoriza los orígenes exactos que uses. Por ejemplo:
   - `http://localhost:5173`
   - `http://127.0.0.1:5173`
   - `http://127.0.0.1:4173` si pruebas en ese puerto
   - `https://tu-sitio.netlify.app`
   - `https://steven02-zt.github.io` si publicas en Pages
6. Los orígenes llevan esquema, host y puerto, sin ruta ni barra final. Este flujo de token en ventana emergente no requiere una URI de redirección.

Configura tu cliente público:

```env
VITE_GOOGLE_CLIENT_ID=123456789-tu-id.apps.googleusercontent.com
```

Las variables `VITE_` terminan en el JavaScript público. Nunca pongas contraseñas, secretos de cliente, refresh tokens ni tokens de acceso ahí. El campo del Backstage solo conserva el Client ID durante la pestaña; la variable de compilación evita tener que introducirlo cada vez.

### Uso

1. En **Backstage**, prepara la configuración y pulsa **Conectar Google Photos**.
2. Autoriza en Google. Si cancelas o rechazas los permisos, la interfaz permite volver a intentarlo.
3. Pulsa **Crear selección** y después **Abrir selector de Google**. Este enlace se abre con una acción explícita para evitar que el navegador bloquee una ventana creada después de una petición asíncrona.
4. Elige hasta 50 fotos o videos y pulsa **Listo** en Google.
5. Vuelve y pulsa **Recuperar selección**. El sondeo respeta el intervalo y tiempo límite de Google; las páginas de resultados se recuperan completas.
6. Descarga los archivos y los metadatos JSON. Las miniaturas y descargas usan autorización Bearer. Para videos se solicita `=dv`; para imágenes, `=d`.
7. **Desconectar Google** revoca el acceso y vacía los resultados. La caducidad del token también deshabilita acciones y limpia las vistas previas.

Las URLs y sesiones de Google son temporales. Las fotos seleccionadas no se publican en el archivo automáticamente: descarga lo que quieras e incorpóralo como contenido propio. No se recorre toda tu biblioteca ni se escribe sobre el repositorio desde la app.

### Diagnóstico

- **400 en `/token` con el código anterior:** el canje manual del código de un cliente web desde el navegador no era un flujo válido sin su configuración de servidor. El nuevo flujo GIS solicita el token directamente.
- **`origin_mismatch` / `invalid_client`:** comprueba que el Client ID sea web, que el origen mostrado en Backstage esté autorizado exactamente y que estés usando el ID del proyecto correcto.
- **403 del Picker:** revisa que Photos Picker API esté habilitada, el alcance concedido y la cuenta añadida a los usuarios de prueba.
- **Ventana bloqueada o cerrada:** permite ventanas emergentes y vuelve a conectar. La app no sondea `popup.closed` ni cierra ventanas OAuth manualmente.
- **Error de manifest en la línea 1:** revisa la respuesta de red; a menudo se está sirviendo HTML en una URL de manifest equivocada. La compilación para Netlify usa la raíz y el manifest tiene rutas relativas.

La conexión con una cuenta real requiere un Client ID autorizado y consentimiento de su titular. Las pruebas automáticas simulan las respuestas OAuth y del Picker; no implican una autorización real.

## Contenido propio

Edita `src/data/memories.ts`: nombres, títulos, capítulos, fechas ISO y fotos de `public/images`. Las rutas usan `import.meta.env.BASE_URL`. El contador se deriva de la memoria más antigua; los datos actuales son de muestra. Ajusta las URLs sociales de `index.html` y `site.url` al dominio final.

Las memorias tienen enlaces `#memory/<id>`. El botón **Crear carrusel 4:5** genera tres PNG de 1080 × 1350 para descargar. El sonido es una composición sintética original que solo empieza cuando lo activas.

## Privacidad

Sin backend, analytics, Local Storage ni Session Storage. Tokens y sesiones de selección viven en memoria; las vistas previas se generan como URLs Blob y se liberan al desconectar. Google puede utilizar sus propias cookies dentro de sus servicios. No se registran tokens, códigos ni fotos en consola. Recargar requiere reconectar.

## Referencias oficiales

- [Token model de Google Identity Services](https://developers.google.com/identity/oauth2/web/guides/use-token-model)
- [Clientes OAuth, orígenes y COOP](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)
- [Sesiones de Google Photos Picker](https://developers.google.com/photos/picker/guides/sessions)
- [Miniaturas y descargas autorizadas](https://developers.google.com/photos/picker/guides/media-items)

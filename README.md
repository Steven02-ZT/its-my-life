# It’s My Life — Alv + Sofía

Archivo fotográfico público de pareja con formato de revista cinematográfica y estética rock. **Backstage** protege la subida y el borrado de fotos, no su visualización.

Sitio: https://its-my-life-luv.netlify.app/

## Subir fotos desde la web

Abre [Backstage](https://its-my-life-luv.netlify.app/#admin) e inicia sesión con
`ALBUM_UPLOAD_USERNAME` y `ALBUM_UPLOAD_PASSWORD`, dos variables privadas
configuradas únicamente en Netlify. La sesión dura 12 horas y las credenciales
no llegan al código del navegador ni al repositorio.

Puedes elegir hasta 30 archivos, fotos individuales o un ZIP. Cada solicitud
puede pesar hasta 5 MB por el límite de las funciones de Netlify. Para álbumes
grandes, divide las fotos en varios ZIP pequeños. Formatos admitidos: JPG,
JPEG, PNG, WebP, AVIF, HEIC y HEIF. Netlify convierte las imágenes a JPEG
optimizado y las conserva en Netlify Blobs.

La fecha se toma, en este orden, de:

1. EXIF `DateTimeOriginal`, `CreateDate` o `ModifyDate`.
2. Fecha `YYYY-MM-DD` o `YYYY_MM_DD` en el nombre.
3. Carpeta `YYYY/MM/` o `YYYY-MM/` dentro del ZIP.
4. Fecha del día de la carga.

Tras una carga, las fotos aparecen en **Nuestro álbum** y se incorporan a la
portada y al archivo, sin reconstruir el sitio. Solo una sesión autenticada
puede borrar fotos. Sube únicamente fotos que quieras hacer públicas.

La portada usa la foto más reciente por fecha detectada, no por día de carga.
Cada mes genera un capítulo con su propia paleta, tratamiento fotográfico,
titular y composición de mosaico. El mes determina el estilo, así que añadir
fotos a un capítulo existente no lo cambia. El contador parte de la fecha más
antigua del archivo. Cada foto tiene un enlace y permite crear un carrusel 4:5.

Créditos de las fotos de muestra, bajo la [licencia de Unsplash](https://unsplash.com/license):
[Nicolás Flor](https://unsplash.com/photos/gKgL1WlE5KM),
[Elias Vidal](https://unsplash.com/photos/6WDI9wLOzgQ),
[Olga Solodilova](https://unsplash.com/photos/7MfBcfrmYY4) y
[Gavin Allanwood](https://unsplash.com/photos/7g_4k3pTCEc).

## Fotos públicas desde GitHub

La portada, timeline, mosaico, capítulos, contador y carruseles pueden usar fotos
versionadas directamente en este repositorio. Crea carpetas mensuales dentro de
`pictures/`, por ejemplo `pictures/2026/12/` (también se acepta
`pictures/2026-12/`), y sube ahí JPG, JPEG, PNG, WebP, AVIF o GIF.

No hace falta modificar componentes ni módulos TypeScript. El build detecta las
imágenes al volver a desplegar. En Netlify se combinan con las fotos de
Backstage. Las fotos de muestra solo se usan cuando no hay fotos reales.
Opcionalmente, una foto puede tener un JSON del mismo
nombre con título, fecha, caption, ubicación, alt y capítulo. Hay una plantilla y
los detalles completos en [`pictures/README.md`](pictures/README.md).

## Álbum privado anterior (Google Drive)

El sitio publicado ya no muestra ni usa el acceso con Google. El código anterior
de Drive se conserva únicamente como referencia de migración; la experiencia
activa usa carga manual protegida.

## Configuración de Netlify para carga manual

En **Project configuration → Environment variables**, crea:

| Variable | Valor |
| --- | --- |
| `ALBUM_UPLOAD_USERNAME` | Usuario elegido para Backstage |
| `ALBUM_UPLOAD_PASSWORD` | Contraseña fuerte elegida para Backstage |
| `ALBUM_SECRET` | Valor aleatorio de al menos 32 caracteres para cifrado y sesiones |

Marca usuario y contraseña como secretos, limita su scope a **Functions** y
configúralos en **Production**. No uses variables `VITE_`, no las publiques en
GitHub y no compartas sus valores en chat.

## Configurar Google y Netlify (legado, no usado por la UI)

Puedes reutilizar el proyecto **Somos Burros** y su cliente OAuth de tipo **Aplicación web**.

1. Habilita **Google Drive API** en Google Cloud.
2. En el cliente web, añade esta **URI de redirección autorizada**, exactamente:

   ```text
   https://its-my-life-luv.netlify.app/api/album/oauth/callback
   ```

3. Configura la pantalla de consentimiento con `openid`, `email` y `https://www.googleapis.com/auth/drive.readonly`. Si el proyecto está en Testing, añade las cuentas autorizadas como usuarios de prueba.
4. En **Netlify → Project configuration → Environment variables**, configura estas variables para el ámbito **Functions** y el contexto **Production**:

   | Variable | Valor |
   | --- | --- |
   | `GOOGLE_CLIENT_ID` | ID del cliente web, termina en `.apps.googleusercontent.com` |
   | `GOOGLE_CLIENT_SECRET` | Secreto de ese mismo cliente OAuth |
   | `ALBUM_OWNER_EMAIL` | Cuenta de Google que conectará la carpeta |
   | `ALBUM_SECRET` | Valor aleatorio de al menos 32 caracteres, para cifrar el acceso guardado |
   | `ALBUM_VIEWER_EMAILS` | Opcional: correos de Google permitidos para ver el álbum, separados por comas |

   `ALBUM_SECRET` puede generarse con `openssl rand -base64 48`. Guarda su valor en Netlify; cambiarlo exige volver a conectar Drive. No compartas los secretos por chat ni los añadas a GitHub. Ninguno lleva el prefijo `VITE_`.

5. Vuelve a desplegar la rama `main`. **Backstage** muestra las variables pendientes y la URI real de redirección.
6. Abre **Backstage**, entra con tu cuenta y pulsa **Conectar Google Drive**. Autoriza el acceso sin conexión.
7. Crea una carpeta en Drive, añade sus fotos y pega su enlace en **Carpeta de sus recuerdos**. Si la compartes con tu pareja, cualquiera de los dos podrá añadir recuerdos desde Drive.

Google concede lectura de Drive, un permiso amplio: el código limita las consultas a los hijos directos de la carpeta elegida. No busca toda la unidad ni modifica originales. Este permiso permite descubrir fotos nuevas sin seleccionar cada archivo individualmente. El acceso al álbum web se restringe por correo en el servidor.

**Autorización continua:** en proyectos External/Testing, Google caduca el acceso sin conexión a los siete días y hay que volver a autorizar. Para uso continuo revisa las opciones de audiencia/producción que correspondan a tu proyecto. El modo Personal de Google solo permite la cuenta creadora, por lo que no sirve si también necesitas que tu pareja inicie sesión. Una autorización puede revocarse en cualquier momento; la app muestra el fallo y permite reconectar.

El flujo OAuth usa redirección completa y canje de código en el servidor con PKCE. La configuración clave es la URI de redirección; no utiliza la antigua ventana de Google Photos ni canjea secretos desde JavaScript público.

## Qué crea automáticamente

- Mosaico JPG de 1080 × 1350 con hasta seis fotos.
- Póster JPG de 1080 × 1920 con hasta ocho fotos.
- Película MP4 vertical de 720 × 1280, desde dos fotos, hasta diez fotos y 25 segundos. Es un montaje de fotos **sin audio**.
- Galería privada, filtros, ampliación de imágenes y descargas autenticadas.

Una función programada revisa Drive cada 15 minutos en el despliegue de producción. Si cambian las fotos recientes, envía un trabajo de fondo que genera las piezas. La sincronización manual y **Crear de nuevo** usan el mismo servidor; cerrar la pestaña o cerrar sesión no detiene el trabajo. **Automático: pausado** detiene nuevas revisiones programadas.

Se consultan hasta 500 imágenes/videos directos de la carpeta y se preparan como máximo 40 vistas previas nuevas o modificadas por revisión. Las subcarpetas no se recorren. Las creaciones usan las diez fotos más recientes por fecha, y se conservan hasta doce piezas. Una revisión sin cambios no duplica las creaciones. Los videos de Drive aparecen como vistas previas y enlaces al original; el generador MP4 monta fotografías, no edita los videos de origen.

Las miniaturas y las creaciones se guardan en Netlify Blobs. Las fotos eliminadas o movidas fuera de la carpeta desaparecen en la siguiente revisión, junto con las creaciones que las contienen. **Desconectar y limpiar el álbum web** revoca Drive y elimina las vistas previas y creaciones guardadas; conserva los originales de Drive. Functions y Blobs consumen los recursos de tu plan de Netlify.

## Desarrollo y pruebas

Requiere Node 22, npm y las dependencias opcionales de Sharp/FFmpeg para tu plataforma.

```bash
npm ci
cp .env.example .env
# Completa .env con credenciales locales, nunca las subas al repositorio.
npm run dev:full
```

Netlify Dev integra Vite y las funciones. Autoriza también `http://localhost:8888/api/album/oauth/callback` en Google. Para local puedes fijar `ALBUM_URL=http://localhost:8888`. El almacenamiento local de Netlify Dev no sustituye los datos de producción. `npm run dev` sirve únicamente la portada y la interfaz; la conexión necesita las funciones.

```bash
npm test
npm run build -- --base=/
npm run build:functions
```

Las pruebas cubren sesiones y permisos, OAuth/PKCE, CSRF, cifrado, descargas privadas y rangos, sincronización incremental, cancelación, limpieza y generación real de JPG/MP4. Las respuestas de Google y Netlify se simulan; no prueban por sí mismas una cuenta real.

## Despliegue

Netlify lee `netlify.toml`: Node 22, build `npm run build -- --base=/`, publicación `dist`, funciones en `netlify/functions`. Sharp y el binario FFmpeg se incluyen con el generador de fondo. La función programada solo se ejecuta automáticamente en producción. Los previews no permiten conectar cuentas reales.

GitHub Pages muestra el archivo estático y las fotos de `pictures/`, pero no
ejecuta las cargas de Backstage ni tiene acceso a Netlify Blobs. Las rutas de
imágenes y manifest respetan la base de compilación.

## Privacidad y mantenimiento

Para la experiencia activa, las copias optimizadas de las fotos son públicas;
las credenciales y las sesiones de subida permanecen en el servidor. Las
siguientes notas describen únicamente la integración anterior con Drive.

El servidor verifica la identidad de Google y la lista de correos permitidos. La sesión dura hasta treinta días y usa cookie HttpOnly/SameSite; las mutaciones exigen origen y token CSRF. Solo el propietario cambia la conexión. Las rutas de archivos exigen sesión y comprueban que el archivo pertenezca al índice del álbum. No hay enlaces públicos a los blobs privados ni tokens de Google en el navegador.

El refresh token se cifra con AES-256-GCM usando `ALBUM_SECRET`. Las fotos originales permanecen en Drive; Netlify almacena copias reducidas y las piezas generadas. Los errores no incluyen tokens ni respuestas OAuth sin filtrar. Tras revocar acceso o cambiar credenciales, vuelve a autorizar desde Backstage.

La portada pública se edita en `src/data/memories.ts` y `public/images`. Sus memorias de muestra y el carrusel descargable siguen funcionando independientemente del álbum privado.

## Documentación oficial

- [OAuth para aplicaciones de servidor](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Caducidad de autorizaciones y audiencia](https://support.google.com/cloud/answer/15549945)
- [Permisos de Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
- [Funciones de fondo de Netlify](https://docs.netlify.com/build/functions/background-functions/)
- [Funciones programadas](https://docs.netlify.com/build/functions/scheduled-functions/)
- [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/)

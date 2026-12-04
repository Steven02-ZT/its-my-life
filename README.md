# It’s My Life — Alv + Sofía

Archivo fotográfico público de pareja con formato de revista cinematográfica y estética rock. **Backstage** protege la subida y el borrado de fotos, no su visualización.

Sitio: https://its-my-life-luv.netlify.app/

## Canción del sitio

El botón **Sonido** del menú reproduce *It’s My Life* de Bon Jovi con el reproductor oficial de YouTube. Mientras suena aparece una tarjeta de 200 × 200 px abajo a la izquierda: es el tamaño mínimo que exige YouTube, que no permite esconder el reproductor. Al pausar, la tarjeta se va. En `src/data/music.ts` se cambia el video, el segundo donde empieza (`start`, para saltar la intro) y el volumen.

Para usar un archivo de audio propio, sin nada en pantalla:

```bash
npm run song -- ~/Music/its-my-life.m4a --start 0
```

y luego pon `file: 'audio/song.mp3'` en `src/data/music.ts`.

## Intro cinematográfica del inicio

La portada es un video que avanza fotograma a fotograma con el scroll. Los
fotogramas viven en `public/frames/intro/` y los textos de cada escena en
[`src/data/intro.ts`](src/data/intro.ts) (`from`/`to` = tramo del scroll, de 0 a 1).

Para cambiar el video:

```bash
npm run frames -- ruta/al/video.mov --frames 150 --width 1280
```

El script usa el FFmpeg incluido en el proyecto, borra los fotogramas anteriores,
genera WebP repartidos en toda la duración y actualiza `src/data/introFrames.ts`.
Más fotogramas dan un movimiento más fluido a costa de peso (150 ≈ 3 MB a 832 px).
El video original no hace falta en el repositorio.

## Crear una nueva fecha (sección de la revista)

En [Backstage](https://its-my-life-luv.netlify.app/#admin), con la sesión
iniciada, el formulario **Nueva fecha** pide título, fecha, lugar, antetítulo y
un texto corto. Luego eliges una de cinco plantillas:

| Plantilla | Cómo se ve |
| --- | --- |
| **Portada** | Una foto gigante con titular de revista y una tira de contactos con el resto. |
| **Mosaico** | Collage asimétrico en blanco y negro que pasa a color al pasar el cursor. |
| **Gira** | Carrusel horizontal que se arrastra, con flechas y barra de progreso. |
| **Desintegración** | Cada foto se rompe en fragmentos y revela la siguiente (al pasar el cursor, con el botón **Romper** o sola cada pocos segundos). |
| **Muro** | Un mosaico con todas las fotos cubre el fondo (si son pocas, se repiten) y encima van el título, el antetítulo y el texto de la fecha. Al pasar el cursor, cada foto se enciende. La app lo elige con 4 fotos o más. |
| **Sorpréndeme** | La app elige según la cantidad y la orientación de las fotos, con un toque de azar. Puedes volver a tirar los dados antes de publicar. |

Arrastra las fotos y pulsa **Publicar nueva fecha**. El navegador reduce las
fotos grandes y las sube en tandas de menos de 5 MB, así que una fecha admite
hasta 150 fotos. La sección aparece en **Ediciones** y en **La gira**.

En **Setlist** puedes cambiar la plantilla de cada fecha, **Remezclar** (nueva
paleta y, en modo automático, nueva plantilla), añadir más fotos, ver la
sección o borrarla junto con sus fotos. Las fotos sin fecha propia, como las de
`pictures/` o la carga rápida, siguen agrupándose por mes como ediciones
automáticas.

### Videos

En **Nueva fecha** (y con **+ Fotos / videos** del setlist) puedes subir videos **MP4, MOV o WebM de hasta 300 MB**, cada uno con su **pie de nota**. El navegador saca la portada y la duración; el video se sube en partes de 4 MB (el límite de Netlify por envío es ~6 MB) y se reproduce por rangos, como un streaming.

| Plantilla | Qué hace |
| --- | --- |
| **Cine** | Un video grande con su pie de nota; si hay varios, una lista al lado para cambiar entre ellos. Las fotos de la fecha van en una tira debajo. |
| **Reels** | Videos verticales en fila, cada uno con su nota. |

Los videos se reproducen solos y **sin sonido** cuando entran en pantalla y se pausan al salir. Cada uno tiene botón de sonido (solo suena uno a la vez y la canción del sitio se pausa), barra para adelantar y pantalla completa. Con **Sorpréndeme**, una fecha con videos elige Cine o Reels (Reels si son verticales).

Para que se vean en todos los navegadores, sube **MP4 (H.264)**. Los MOV del iPhone en HEVC solo se ven en Safari: en *Ajustes → Cámara → Formatos* elige “Más compatible”. Ten en cuenta que los videos ocupan almacenamiento y ancho de banda de tu plan de Netlify.

### Filtros por fecha

Cada fecha tiene un **filtro de fotos** con una barra de **intensidad** (0–100): Blanco y negro, Noir, Sepia, Vintage, Cálido, Frío, Saturado, Lavado, Contraste, Rojo sangre, Psicodelia, Negativo, Rayos X y Sueño, todos hechos con CSS. Se elige al crear la fecha (con vista previa sobre tu primera foto) y se cambia después desde el setlist. “Revista” mantiene el tratamiento de la paleta y “Sin filtro” muestra las fotos tal cual. Los filtros están en `src/filters.ts`.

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

# It’s My Life — Alv + Sofía

Sitio personal estático, editorial y mobile-first para el archivo vivo de Alv + Sofía. Está construido con Vite, TypeScript puro y CSS, sin framework ni dependencias de ejecución. Todas las imágenes incluidas son ilustraciones originales de demostración y están claramente marcadas.

## Desarrollo y publicación

```bash
npm install
npm run dev
npm test
npm run build
```

GitHub Pages publica `dist` con `.github/workflows/pages.yml`. El workflow se ejecuta al publicar en la rama `steven02-zt-its-my-life-pages` o manualmente. Asegúrate de configurar **Settings → Pages → Source: GitHub Actions**. La base de Vite es `/its-my-life/`; si el repositorio tiene otro nombre, cambia `base` en `vite.config.ts`, los prefijos `/its-my-life/` de `index.html`, `public/site.webmanifest`, `public/404.html`, `src/data/memories.ts` y la URL de producción de `src/data/memories.ts`.

La vista de una memoria usa hashes (`#memory/<id>`), por lo que funciona en Pages sin configuración especial del servidor. `404.html` redirige cualquier ruta desconocida al inicio.

## Reemplazar el contenido demo

Todo el contenido reemplazable está en **`src/data/memories.ts`**:

1. Cambia `site.names`, `site.title`, `site.headline`, `site.intro` y `site.url`.
2. Añade tus fotografías a `public/images`.
3. Sustituye el arreglo `memories`. Usa fechas ISO `YYYY-MM-DD`, IDs estables para las URLs y contenido propio.
4. Ajusta `chapter` al capítulo (`inicio`, `carreteras`, `hogar` o `después`), o modifica `chapters`.
5. Cambia `site.url`, la URL canónica/OpenGraph de `index.html` y `public/social-card.svg`.
6. El contador siempre se deriva de la fecha más temprana del arreglo; no se configura manualmente.
7. Quita/reemplaza los textos de demostración, la clase `demo` y las notas visuales cuando publiques contenido real.

Las imágenes locales no salen del navegador. Los enlaces de memoria son compartibles. El carrusel de Instagram se genera al pulsar **Crear carrusel 4:5** dentro de una memoria; descarga tres PNG de 1080 × 1350 con portada, relato y enlace/branded.

## Configurar Google Photos Picker API

La herramienta no incluye ni inventa credenciales. Sin un cliente público válido muestra un estado claro y permanece deshabilitada.

### 1. Proyecto y consentimiento

1. Abre [Google Cloud Console](https://console.cloud.google.com/) y selecciona o crea un proyecto.
2. En **APIs & Services → Library**, habilita **Google Photos Picker API**.
3. Configura la **OAuth consent screen** como “External”.
4. Completa nombre de app, correo de soporte y datos de contacto; añade el alcance `https://www.googleapis.com/auth/photospicker.mediaitems.readonly`.
5. Mientras la app esté en modo Testing, añade como usuarios de prueba las cuentas que van a usar la herramienta. Para uso público, solicita la verificación que Google requiera antes de pasar a producción.

### 2. Cliente OAuth de navegador

1. En **APIs & Services → Credentials**, pulsa **Create credentials → OAuth client ID**.
2. Selecciona **Web application**.
3. Registra los orígenes JavaScript exactos:
   - desarrollo local: `http://127.0.0.1:5173` (o el puerto que uses; este proyecto puede ejecutarse en `4173`);
   - producción: `https://USUARIO.github.io`.
4. Registra las URI de redirección exactas:
   - desarrollo: `http://127.0.0.1:4173/its-my-life/`;
   - producción: `https://USUARIO.github.io/its-my-life/`.
5. Copia solamente el **Client ID** que termina en `.apps.googleusercontent.com`. Nunca copies el secreto en el proyecto; los clientes web registrados pueden mostrarlo en consola, pero este flujo browser-only no lo necesita ni lo acepta.

### 3. Variable y entorno

Crea `.env.local` (está ignorado por Git):

```env
VITE_GOOGLE_CLIENT_ID=...apps.googleusercontent.com
```

La variable `VITE_` es pública por definición y termina en el bundle. **Nunca configures secretos, refresh tokens o tokens de acceso en variables Vite.** Para Pages, escribe el mismo ID en **Repository Settings → Secrets and variables → Actions → Variables** con el nombre `VITE_GOOGLE_CLIENT_ID`. El workflow lo inyecta exclusivamente durante el build.

## Importar con Google Photos Picker

1. Abre `#admin` / “Herramientas”.
2. Pulsa **Conectar Google Photos**. La autorización usa authorization code + PKCE (`S256`), estado aleatorio, sin secreto de cliente y sin almacenamiento.
3. Autoriza y permite que la ventana devuelva el código.
4. Pulsa **Abrir selector**. En la ventana oficial de Google selecciona hasta 50 elementos y confirma.
5. Vuelve a la página y pulsa **Recuperar selección**. El sitio sondea la sesión hasta que Google confirma la selección.
6. La tabla recupera ID, nombre, MIME, tipo y metadatos disponibles (incluidos fecha de creación, dimensiones y cámara cuando Google los entrega).
7. Usa **Descargar archivo** en cada fotografía o **Descargar metadatos JSON** para un paquete reproducible, estructurado y sin URLs temporales.
8. Copia las fotos deseadas a `public/images` y convierte los datos JSON al formato de `src/data/memories.ts`. La herramienta no escribe sobre el repositorio: una página estática no puede hacerlo.

> Google Photos Picker solo devuelve la elección explícita del usuario, no toda la biblioteca. Las sesiones y URLs de descarga son temporales. Si caducan, vuelve a conectar.

## Privacidad y seguridad

- No hay backend, base de datos, analytics, cookies, Local Storage ni Session Storage.
- El verifier, estado, token y sesión viven únicamente en memoria en JavaScript.
- Los tokens de acceso tienen vida corta y se descartan al cerrar/navegar fuera de la página; se intentan revocar en `beforeunload`.
- Se revoca explícitamente al solicitar desconexión mediante la API interna (si se integra una UI futura).
- No se conserva una foto o metadato en el sitio. Las descargas se envían directamente al navegador.
- El código usa estricta validación de origen/estado para el popup OAuth.
- `site.webmanifest`, favicon, SEO, OpenGraph y la página 404 están incluidos.

## Audio

La pieza musical es original y se sintetiza en tiempo real con Web Audio: osciladores, filtros y una secuencia propia. No contiene muestras, canciones comerciales ni audio con copyright. El usuario debe pulsar Sonido (requisito de autoplay de los navegadores); ocultar la pestaña pausa el audio. La animación y el marquee respetan `prefers-reduced-motion`.

## Estructura

```text
src/data/memories.ts   Contenido demo central y único módulo que cambia para importar
src/googlePhotos.ts    PKCE, Picker, polling, metadatos, descarga
src/carousel.ts        Render Canvas 4:5 para Instagram
src/music.ts           Composición original Web Audio
src/main.ts            Vistas, enrutado por hash y modo herramientas
src/utils.ts           Fechas, contador, paquetes y utilidades de exportación
public/images          Placeholders SVG originales
```

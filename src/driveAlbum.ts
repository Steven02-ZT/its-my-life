import { escapeHtml } from './utils';

interface Status {
  configured: boolean; missing: string[]; origin: string; callback: string;
  authenticated: boolean; owner?: boolean; email?: string; csrf?: string; driveConnected?: boolean; running?: boolean;
}
interface Photo { id: string; name: string; date: string; mimeType: string; url: string; webViewLink?: string }
interface Creation { id: string; title: string; kind: 'mosaic' | 'poster' | 'video'; url: string; createdAt: string; width: number; height: number; duration?: number }
interface Gallery {
  folder?: { id: string; name: string; url: string }; photos: Photo[]; creations: Creation[];
  automatic: boolean; lastSync?: string; lastChange?: string; warnings: string[];
  job?: { phase: string; message: string; updatedAt: string };
}

const labels = { mosaic: 'Mosaico', poster: 'Póster', video: 'Película' };
const date = (value: string) => { const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? '' : new Intl.DateTimeFormat('es-SV', { dateStyle: 'medium', timeStyle: 'short' }).format(parsed); };

export function mountDriveAlbum(root: HTMLElement, mode: 'album' | 'admin'): () => void {
  const controller = new AbortController();
  let status: Status | undefined, gallery: Gallery | undefined, pending = false, disposed = false;
  let filter = 'all', folderDraft = '', notice = '', isError = false, lastSnapshot = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const request = async <T>(path: string, data?: unknown): Promise<T> => {
    const response = await fetch(`/api/album${path}`, {
      signal: controller.signal, credentials: 'same-origin', cache: 'no-store',
      ...(data === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf-token': status?.csrf ?? '' }, body: JSON.stringify(data) }),
    });
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('El servidor del álbum todavía no está disponible. En local usa «npm run dev:full»; en Netlify revisa las funciones del despliegue.');
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || 'No se pudo completar la operación.');
    return value as T;
  };

  function setupView(): string {
    return `<div class="drive-setup"><p class="section-kicker">PREPARAR LA CONEXIÓN</p><h2>Una configuración.<br>Muchos recuerdos.</h2>
      <p>El álbum necesita conectar Google con el servidor para trabajar también cuando la web esté cerrada.</p>
      <ol><li>En el proyecto <strong>Somos Burros</strong>, habilita <strong>Google Drive API</strong>.</li>
      <li>En el cliente OAuth de tipo <strong>Aplicación web</strong>, añade esta URI de redirección autorizada:<code>${escapeHtml(status?.callback ?? '')}</code></li>
      <li>En las variables de entorno de Netlify, configura estas claves para <strong>Functions</strong>:<div class="setup-keys"><code>GOOGLE_CLIENT_ID</code><code>GOOGLE_CLIENT_SECRET</code><code>ALBUM_OWNER_EMAIL</code><code>ALBUM_SECRET</code></div>El propietario es tu correo de Google. ALBUM_SECRET debe ser un valor aleatorio de al menos 32 caracteres. Los secretos van únicamente en Netlify.</li>
      <li>En la pantalla de consentimiento de Google, permite lectura de Drive y añade tu cuenta a los usuarios de prueba si el proyecto está en pruebas.</li><li>Vuelve a desplegar. Después podrás iniciar sesión, autorizar Drive y elegir la carpeta.</li></ol>
      <p class="setup-missing">Pendiente: ${escapeHtml(status?.missing.join(', ') ?? '')}</p>
      <p>Puedes autorizar el correo de tu pareja con <code>ALBUM_VIEWER_EMAILS</code>. Sus fotos y creaciones se muestran solo después de iniciar sesión. Google solicita permiso de lectura de Drive; la aplicación procesa únicamente los archivos de la carpeta que elijas. En modo de pruebas de Google, tendrás que volver a autorizar Drive después de siete días.</p>
      <a class="button button--outline" href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">Abrir Google Cloud</a>
      <a class="button button--outline" href="https://app.netlify.com/projects/its-my-life-luv/configuration/env" target="_blank" rel="noreferrer">Abrir variables de Netlify</a></div>`;
  }

  function controls(): string {
    const running = pending || status?.running || ['queued', 'syncing', 'rendering'].includes(gallery?.job?.phase ?? '');
    return `<div class="drive-toolbar"><div><span class="eyebrow">${status?.driveConnected ? 'DRIVE CONECTADO' : 'DRIVE SIN CONECTAR'}</span><p>${escapeHtml(status?.email ?? '')}</p></div><div class="drive-actions">
      ${status?.owner ? `<button class="button ${status.driveConnected ? 'button--outline' : ''}" data-drive="connect" ${pending ? 'disabled' : ''}>${status.driveConnected ? 'Volver a autorizar Drive' : 'Conectar Google Drive'}</button>` : ''}
      <button class="button button--text" data-drive="logout" ${pending ? 'disabled' : ''}>Cerrar sesión</button></div></div>
      ${status?.owner && status.driveConnected ? `<form class="drive-folder-form" data-folder-form><label for="drive-folder">Carpeta de sus recuerdos</label><p>Pega el enlace de una carpeta privada o compartida de Drive. Se leen sus fotos y videos directos, sin modificar los originales.</p><div class="config-input-row"><input id="drive-folder" name="folder" value="${escapeHtml(folderDraft || gallery?.folder?.url || '')}" type="url" placeholder="https://drive.google.com/drive/folders/…" required><button class="button" ${running ? 'disabled' : ''}>Guardar carpeta</button></div></form>` : ''}
      ${gallery?.folder ? `<div class="drive-folder-info"><a href="${escapeHtml(gallery.folder.url)}" target="_blank" rel="noreferrer">${escapeHtml(gallery.folder.name)}</a><span>${gallery.lastSync ? `Última revisión: ${date(gallery.lastSync)}` : 'Primera revisión pendiente'}</span></div>` : ''}
      ${status?.owner && gallery?.folder && status.driveConnected ? `<div class="drive-actions drive-run-actions"><button class="button" data-drive="sync" ${running ? 'disabled' : ''}>${running ? 'Trabajando…' : 'Sincronizar ahora'}</button><button class="button button--outline" data-drive="render" ${running || !gallery.photos.length ? 'disabled' : ''}>Crear de nuevo</button><button class="button button--outline" data-drive="automatic" ${pending ? 'disabled' : ''} aria-pressed="${gallery.automatic}">Automático: ${gallery.automatic ? 'activado' : 'pausado'}</button></div><p class="drive-help">Revisión automática cada 15 minutos. Mosaicos y pósters con las fotos recientes; película MP4 vertical desde dos fotos. Las primeras importaciones se procesan en lotes.</p>` : ''}`;
  }

  function creationsView(): string {
    const items = gallery?.creations.filter(item => filter === 'all' || item.kind === filter) ?? [];
    return `<section class="studio-section"><div class="studio-heading"><div><p class="section-kicker">EL ESTUDIO / HECHO CON USTEDES</p><h2>Su vida,<br>en otra portada.</h2></div><div class="studio-filters" aria-label="Filtrar creaciones">${[['all', 'Todo'], ['mosaic', 'Mosaicos'], ['poster', 'Pósters'], ['video', 'Películas']].map(([value, title]) => `<button class="studio-filter ${filter === value ? 'is-active' : ''}" data-filter="${value}" aria-pressed="${filter === value}">${title}</button>`).join('')}</div></div>
      ${items.length ? `<div class="creation-grid">${items.map(item => `<article class="creation-card creation-card--${item.kind}"><div class="creation-visual">${item.kind === 'video' ? `<video controls playsinline preload="metadata" src="${escapeHtml(item.url)}" aria-label="${escapeHtml(item.title)}"></video>` : `<button data-open="${escapeHtml(item.id)}" aria-label="Ampliar ${escapeHtml(item.title)}"><img loading="lazy" src="${escapeHtml(item.url)}" alt="${escapeHtml(item.title)} con sus fotos" width="${item.width}" height="${item.height}"></button>`}</div><div class="creation-copy"><p class="eyebrow">${labels[item.kind]} · ${item.width} × ${item.height}</p><h3>${escapeHtml(item.title)}</h3><p>${date(item.createdAt)}${item.kind === 'video' ? ` · ${item.duration ?? ''} s · sin audio` : ''}</p><a class="button button--outline" href="${escapeHtml(item.url)}?download=1">Descargar ${item.kind === 'video' ? 'MP4' : 'JPG'}</a></div></article>`).join('')}</div>` : `<div class="studio-empty"><span aria-hidden="true">✳</span><h3>${filter === 'all' ? 'La próxima portada empieza con una foto.' : 'Todavía no hay creaciones de este tipo.'}</h3><p>${gallery?.photos.length ? 'El estudio preparará las piezas durante la sincronización. Para una película hacen falta al menos dos fotos.' : 'Conecta Drive y elige la carpeta. Cuando lleguen sus fotos, el estudio empezará a crear.'}</p></div>`}</section>`;
  }

  function photosView(): string {
    return `<section class="studio-section"><div class="studio-heading"><div><p class="section-kicker">SU ARCHIVO / ${gallery?.photos.length ?? 0} RECUERDOS</p><h2>El material<br>de nuestra vida.</h2></div></div>${gallery?.photos.length ? `<div class="drive-photo-grid">${gallery.photos.map(photo => `<article><button data-photo="${escapeHtml(photo.id)}" aria-label="Ampliar ${escapeHtml(photo.name)}"><img loading="lazy" src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.name)}" width="480" height="480">${photo.mimeType.startsWith('video/') ? '<span class="photo-kind">VIDEO EN DRIVE</span>' : ''}</button><h3>${escapeHtml(photo.name)}</h3></article>`).join('')}</div>` : '<p class="drive-help">Las fotos aparecerán aquí después de la primera sincronización. Los videos de Drive se muestran como vistas previas y pueden abrirse en Drive.</p>'}</section>`;
  }

  function render(): void {
    if (disposed) return;
    root.innerHTML = `<section class="admin section-pad drive-studio"><div class="admin-intro"><p class="section-kicker">${mode === 'admin' ? 'BACKSTAGE / CONECTADOS A DRIVE' : 'SU ÁLBUM PRIVADO / LIVE FOREVER'}</p><h1>${mode === 'admin' ? 'Un lugar.<br><span>Todos sus recuerdos.</span>' : 'Nuestras fotos.<br><span>Nuestro propio show.</span>'}</h1><p>Añadan fotos a su carpeta de Drive. El estudio las convierte en mosaicos, pósters y pequeñas películas, sin bajar el volumen.</p></div>
      ${!status ? '<p class="admin-status" role="status">Comprobando la conexión del álbum…</p>' : !status.configured ? setupView() : !status.authenticated ? `<div class="album-login"><span aria-hidden="true">★</span><h2>Solo para ustedes.</h2><p>Inicia sesión con una cuenta autorizada para abrir sus fotos. La galería y las descargas son privadas.</p><a class="button" href="/api/album/auth/start">Entrar con Google</a></div>` : `${controls()}<div class="drive-stats"><div><strong>${gallery?.photos.length ?? 0}</strong><span>recuerdos</span></div><div><strong>${gallery?.creations.length ?? 0}</strong><span>creaciones listas</span></div><div><strong>${gallery?.automatic ? '15 min' : 'Pausa'}</strong><span>revisión de Drive</span></div></div><p class="admin-status ${gallery?.job?.phase === 'error' ? 'is-error' : ''}" role="status">${escapeHtml(gallery?.job?.message || (status.driveConnected ? 'Elige la carpeta que alimentará su álbum.' : 'Conecta Drive para elegir la carpeta de sus recuerdos.'))}</p>${gallery?.warnings.length ? `<details class="drive-warnings"><summary>${gallery.warnings.length} avisos de la última revisión</summary><ul>${gallery.warnings.map(warning => `<li>${escapeHtml(warning)}</li>`).join('')}</ul></details>` : ''}${creationsView()}${photosView()}${status.owner && status.driveConnected ? '<div class="drive-disconnect"><p>Desconectar revoca el acceso y elimina las vistas previas y creaciones guardadas en la web. Los originales de Drive se conservan.</p><button class="button button--outline" data-drive="disconnect">Desconectar y limpiar el álbum web</button></div>' : ''}`}
      <p class="drive-notice ${isError ? 'is-error' : ''}" role="alert" ${notice ? '' : 'hidden'}>${escapeHtml(notice)}</p></section>`;
  }

  async function refresh(): Promise<void> {
    if (disposed) return;
    try {
      status = await request<Status>('/status');
      gallery = status.authenticated ? await request<Gallery>('/gallery') : undefined;
      const snapshot = JSON.stringify({ status: { ...status, csrf: undefined }, gallery });
      if (snapshot !== lastSnapshot && !root.querySelector('input:focus')) { lastSnapshot = snapshot; render(); }
    } catch (error) {
      if (!disposed) { notice = error instanceof Error ? error.message : 'No se pudo consultar el álbum.'; isError = true; render(); }
    }
    if (!disposed) timer = setTimeout(() => void refresh(), ['queued', 'syncing', 'rendering'].includes(gallery?.job?.phase ?? '') ? 5000 : 30000);
  }

  async function action(name: string, value: unknown = {}): Promise<void> {
    pending = true; notice = ''; isError = false; render();
    try {
      if (name === 'connect') {
        const result = await request<{ url: string }>('/drive/connect', {});
        const url = new URL(result.url);
        if (url.origin !== 'https://accounts.google.com') throw new Error('La autorización de Google no es válida.');
        location.assign(url.href);
        return;
      }
      const path = { logout: '/auth/logout', disconnect: '/drive/disconnect', sync: '/sync', render: '/render', automatic: '/automatic', folder: '/folder' }[name];
      if (!path) return;
      await request(path, value);
      notice = name === 'logout' ? 'Sesión cerrada. La sincronización automática continúa en el servidor.' : name === 'disconnect' ? 'Drive desconectado. Se limpió el álbum web.' : ['sync', 'render', 'folder'].includes(name) ? 'Trabajo enviado. Puedes cerrar esta pestaña; el servidor continuará.' : 'Configuración guardada.';
      clearTimeout(timer);
      lastSnapshot = '';
      await refresh();
    } catch (error) { notice = error instanceof Error ? error.message : 'No se pudo completar la operación.'; isError = true; }
    finally { pending = false; render(); }
  }

  root.addEventListener('click', event => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-drive], [data-filter], [data-open], [data-photo]');
    if (!target) return;
    if (target.dataset.filter) { filter = target.dataset.filter; render(); return; }
    if (target.dataset.drive) {
      const name = target.dataset.drive;
      if (name === 'disconnect' && !window.confirm('¿Desconectar Drive y eliminar las vistas previas y creaciones de la web? Los originales seguirán en Drive.')) return;
      void action(name, name === 'automatic' ? { enabled: !gallery?.automatic } : {});
      return;
    }
    const item = target.dataset.open ? gallery?.creations.find(item => item.id === target.dataset.open) : gallery?.photos.find(item => item.id === target.dataset.photo);
    if (!item) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'album-dialog';
    const name = 'name' in item ? item.name : item.title;
    dialog.innerHTML = `<form method="dialog"><button class="dialog-close" aria-label="Cerrar">×</button></form><img src="${escapeHtml(item.url)}" alt="${escapeHtml(name)}"><div><h2>${escapeHtml(name)}</h2><a class="button" href="${escapeHtml(item.url)}?download=1">Descargar imagen</a>${'webViewLink' in item && item.webViewLink?.startsWith('https://drive.google.com/') ? `<a class="button button--outline" target="_blank" rel="noreferrer" href="${escapeHtml(item.webViewLink)}">Abrir original en Drive</a>` : ''}</div>`;
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog); dialog.showModal();
  }, { signal: controller.signal });
  root.addEventListener('input', event => { if ((event.target as HTMLInputElement).name === 'folder') folderDraft = (event.target as HTMLInputElement).value; }, { signal: controller.signal });
  root.addEventListener('submit', event => {
    if (!(event.target as HTMLFormElement).matches('[data-folder-form]')) return;
    event.preventDefault();
    const value = String(new FormData(event.target as HTMLFormElement).get('folder') ?? '');
    void action('folder', { folder: value });
  }, { signal: controller.signal });
  render();
  void refresh();
  return () => { disposed = true; controller.abort(); clearTimeout(timer); document.querySelectorAll('.album-dialog').forEach(dialog => dialog.remove()); };
}

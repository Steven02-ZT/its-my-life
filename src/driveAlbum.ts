import { escapeHtml } from './utils';

interface UploadStatus {
  configured: boolean;
  missing: string[];
  authenticated: boolean;
  csrf?: string;
  username?: string;
  photoCount: number;
  updatedAt?: string;
}

interface UploadedPhoto {
  id: string;
  title: string;
  name: string;
  mimeType: string;
  date: string;
  url: string;
  width?: number;
  height?: number;
  uploadedAt: string;
  sourceDate: 'exif' | 'filename' | 'month' | 'upload';
}

interface UploadGallery {
  photos: UploadedPhoto[];
  updatedAt?: string;
}

const date = (value: string) => new Intl.DateTimeFormat('es', {
  dateStyle: 'long',
}).format(new Date(`${value}T12:00:00`));

export function mountDriveAlbum(root: HTMLElement, mode: 'album' | 'admin'): () => void {
  const controller = new AbortController();
  let status: UploadStatus | undefined;
  let gallery: UploadGallery = { photos: [] };
  let busy = false;
  let notice = '';
  let error = false;
  let disposed = false;

  const request = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const response = await fetch(`/api/uploads${path}`, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
      ...init,
      headers: {
        ...(init.body ? { 'x-csrf-token': status?.csrf ?? '' } : {}),
        ...init.headers,
      },
    });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || 'No se pudo completar la operación.');
    return value as T;
  };

  function renderLogin(): string {
    if (!status?.configured) {
      return `<div class="album-login"><span aria-hidden="true">★</span><h2>Falta activar Backstage.</h2>
        <p>Configura estas variables de servidor en Netlify. Los valores nunca se publican en el sitio.</p>
        <div class="setup-keys">${status?.missing.map(key => `<code>${escapeHtml(key)}</code>`).join('') ?? ''}</div>
        <p>Variables creadas: <code>ALBUM_UPLOAD_USERNAME</code> y <code>ALBUM_UPLOAD_PASSWORD</code>. Se usan junto con <code>ALBUM_SECRET</code> para proteger la sesión.</p>
        <a class="button button--outline" href="https://app.netlify.com/projects/its-my-life-luv/configuration/env" target="_blank" rel="noreferrer">Abrir variables de Netlify</a></div>`;
    }
    return `<form class="album-login upload-login" data-upload-login>
      <span aria-hidden="true">★</span><h2>Entrar a Backstage.</h2>
      <p>Solo quien conozca el usuario y la contraseña puede subir o borrar recuerdos.</p>
      <label>Usuario<input name="username" autocomplete="username" required></label>
      <label>Contraseña<input name="password" type="password" autocomplete="current-password" required></label>
      <button class="button" ${busy ? 'disabled' : ''}>${busy ? 'Entrando…' : 'Entrar'}</button>
    </form>`;
  }

  function renderUploader(): string {
    return `<div class="drive-toolbar"><div><span class="eyebrow">BACKSTAGE ACTIVO</span><p>${escapeHtml(status?.username ?? '')}</p></div>
      <button class="button button--text" data-upload-action="logout" ${busy ? 'disabled' : ''}>Cerrar sesión</button></div>
      <form class="upload-dropzone" data-upload-form>
        <p class="section-kicker">SUBIR RECUERDOS</p>
        <h2>Fotos sueltas<br>o un ZIP completo.</h2>
        <p>Máximo 30 archivos o 100 fotos dentro de ZIP, hasta 5 MB por carga. JPG, PNG, WebP, AVIF, HEIC/HEIF. Las fotos se comprimen y se datan automáticamente con EXIF; si no existe, usamos fecha del nombre/carpeta.</p>
        <label class="upload-picker"><span>Elegir fotos o ZIP</span><input name="files" type="file" accept="image/*,.zip,.heic,.heif" multiple ${busy ? 'disabled' : ''}></label>
        <button class="button" ${busy ? 'disabled' : ''}>${busy ? 'Procesando recuerdos…' : 'Subir y publicar'}</button>
      </form>
      <div class="upload-tips"><strong>Nombre recomendado:</strong> <code>2026-12-03_noche-en-casa.jpg</code><br>
      Dentro de un ZIP también puedes usar carpetas <code>2026/12/</code> o <code>2026-12/</code>.</div>`;
  }

  function photoGrid(): string {
    if (!gallery.photos.length) {
      return `<div class="studio-empty"><span aria-hidden="true">✳</span><h3>La próxima portada empieza con una foto.</h3><p>${mode === 'admin' ? 'Sube fotos o un ZIP desde Backstage.' : 'Todavía no se han subido recuerdos.'}</p></div>`;
    }
    return `<div class="drive-photo-grid">${gallery.photos.map(photo => `
      <article>
        <button data-upload-photo="${escapeHtml(photo.id)}" aria-label="Ampliar ${escapeHtml(photo.title)}">
          <img loading="lazy" src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.title)}" width="${photo.width ?? 480}" height="${photo.height ?? 480}">
        </button>
        <h3>${escapeHtml(photo.title)}</h3><p>${date(photo.date)}</p>
        ${mode === 'admin' && status?.authenticated ? `<button class="button button--text" data-upload-delete="${escapeHtml(photo.id)}">Borrar</button>` : ''}
      </article>`).join('')}</div>`;
  }

  function render(): void {
    if (disposed) return;
    root.innerHTML = `<section class="admin section-pad drive-studio">
      <div class="admin-intro">
        <p class="section-kicker">${mode === 'admin' ? 'BACKSTAGE / CARGA MANUAL' : 'NUESTRO ÁLBUM / LIVE FOREVER'}</p>
        <h1>${mode === 'admin' ? 'Suban el ruido.<br><span>Nosotros hacemos la portada.</span>' : 'Nuestras fotos.<br><span>Nuestro propio show.</span>'}</h1>
        <p>${mode === 'admin' ? 'Carga fotos sueltas o ZIPs. La fecha se detecta automáticamente y los recuerdos quedan listos en el álbum.' : 'Recuerdos subidos manualmente, ordenados por fecha, sin Google ni cuentas externas.'}</p>
      </div>
      ${mode === 'admin' ? !status ? '<p class="admin-status" role="status">Comprobando Backstage…</p>' : status.authenticated ? renderUploader() : renderLogin() : ''}
      <section class="studio-section">
        <div class="studio-heading"><div><p class="section-kicker">SU ARCHIVO / ${gallery.photos.length} RECUERDOS</p><h2>El material<br>de nuestra vida.</h2></div></div>
        ${photoGrid()}
      </section>
      <p class="drive-notice ${error ? 'is-error' : ''}" role="alert" ${notice ? '' : 'hidden'}>${escapeHtml(notice)}</p>
    </section>`;
  }

  async function refresh(): Promise<void> {
    status = await request<UploadStatus>('/status');
    gallery = await request<UploadGallery>('/gallery');
    if (!disposed) render();
  }

  async function withBusy(action: () => Promise<void>): Promise<void> {
    busy = true;
    notice = '';
    error = false;
    render();
    try {
      await action();
      await refresh();
    } catch (caught) {
      error = true;
      notice = caught instanceof Error ? caught.message : 'No se pudo completar la operación.';
    } finally {
      busy = false;
      render();
    }
  }

  root.addEventListener('submit', event => {
    const form = event.target as HTMLFormElement;
    if (form.matches('[data-upload-login]')) {
      event.preventDefault();
      const data = new FormData(form);
      void withBusy(async () => {
        const result = await request<UploadStatus>('/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: data.get('username'), password: data.get('password') }),
        });
        status = { ...status!, ...result };
        notice = 'Sesión iniciada. Ya puedes subir recuerdos.';
      });
    }
    if (form.matches('[data-upload-form]')) {
      event.preventDefault();
      const formData = new FormData(form);
      if (!formData.getAll('files').length) {
        notice = 'Elige al menos una foto o un ZIP.';
        error = true;
        render();
        return;
      }
      void withBusy(async () => {
        const result = await request<{ added: number; duplicates: number }>('/import', { method: 'POST', body: formData });
        notice = `${result.added} recuerdo${result.added === 1 ? '' : 's'} publicado${result.added === 1 ? '' : 's'}${result.duplicates ? ` · ${result.duplicates} repetido${result.duplicates === 1 ? '' : 's'} omitido${result.duplicates === 1 ? '' : 's'}` : ''}.`;
      });
    }
  }, { signal: controller.signal });

  root.addEventListener('click', event => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-upload-action], [data-upload-photo], [data-upload-delete]');
    if (!target) return;
    if (target.dataset.uploadAction === 'logout') {
      void withBusy(async () => {
        await request('/auth/logout', { method: 'POST' });
        status = { ...status!, authenticated: false, csrf: undefined };
        notice = 'Sesión cerrada.';
      });
      return;
    }
    if (target.dataset.uploadDelete) {
      if (!window.confirm('¿Borrar esta foto del álbum público?')) return;
      void withBusy(async () => {
        await request(`/delete/${encodeURIComponent(target.dataset.uploadDelete!)}`, { method: 'POST' });
        notice = 'Foto borrada del álbum.';
      });
      return;
    }
    const photo = gallery.photos.find(item => item.id === target.dataset.uploadPhoto);
    if (!photo) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'album-dialog';
    dialog.innerHTML = `<form method="dialog"><button class="dialog-close" aria-label="Cerrar">×</button></form>
      <img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.title)}"><div><h2>${escapeHtml(photo.title)}</h2><p>${date(photo.date)}</p></div>`;
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
  }, { signal: controller.signal });

  render();
  void refresh().catch(caught => {
    error = true;
    notice = caught instanceof Error ? caught.message : 'No se pudo consultar el álbum.';
    render();
  });
  return () => {
    disposed = true;
    controller.abort();
    document.querySelectorAll('.album-dialog').forEach(dialog => dialog.remove());
  };
}

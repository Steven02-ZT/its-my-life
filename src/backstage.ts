import type { Memory } from './data/memories';
import { fetchGallery, templateIds, videoPlaceholder, type Gallery, type RequestedTemplate, type Section, type TemplateId } from './manualGallery';
import { resolveTemplate, templateInfo } from './editions';
import { escapeHtml, formatDate } from './utils';
import { clock, mediaCount } from './templates';
import { defaultFilter, defaultFilterAmount, filterAdjustable, filterCss, filterName, isPhotoFilter, photoFilters, type PhotoFilter } from './filters';

interface UploadStatus {
  configured: boolean;
  missing: string[];
  authenticated: boolean;
  csrf?: string;
  username?: string;
}

interface Picked {
  file: File;
  url: string;
  width?: number;
  height?: number;
  /** Videos only: same object URL as `url` (marks it as video), length, poster frame and "pie de nota". */
  video?: string;
  duration?: number;
  poster?: Blob;
  posterUrl?: string;
  caption?: string;
  unplayable?: boolean;
}

const maxVideoBytes = 300 * 1024 * 1024;
const videoMime: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
const acceptMedia = 'image/*,.heic,.heif,video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm';
/** The upload type for a video file, or undefined if it is not a video we take. */
function videoType(file: File): string | undefined {
  if (['video/mp4', 'video/quicktime', 'video/webm'].includes(file.type)) return file.type;
  return videoMime[/\.(\w+)$/.exec(file.name)?.[1].toLowerCase() ?? ''];
}

interface Snapshot { width?: number; height?: number; duration?: number; poster?: Blob; unplayable?: boolean }

/** Opens a video (a local file or one already uploaded) and grabs its size, length and a frame, all in the browser. */
export function snapshotVideo(url: string): Promise<Snapshot> {
  return new Promise(resolve => {
    const result: Snapshot = {};
    const video = document.createElement('video');
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      resolve(result);
    };
    const grab = () => {
      if (finished || video.readyState < 2 || !video.videoWidth) { done(); return; }
      const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight, 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      try {
        canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => { if (blob) result.poster = blob; done(); }, 'image/jpeg', .82);
      } catch {
        done();
      }
    };
    // If seeking never finishes, use whatever frame is already loaded.
    const timer = window.setTimeout(grab, 15_000);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onloadedmetadata = () => {
      result.width = video.videoWidth || undefined;
      result.height = video.videoHeight || undefined;
      result.duration = Number.isFinite(video.duration) ? video.duration : undefined;
      video.currentTime = Math.min(1, (result.duration ?? 3) / 3);
    };
    video.onseeked = grab;
    video.onerror = () => { result.unplayable = true; done(); };
    video.src = url;
  });
}

async function probeVideo(item: Picked): Promise<void> {
  const { poster, ...info } = await snapshotVideo(item.url);
  Object.assign(item, info);
  if (poster) { item.poster = poster; item.posterUrl = URL.createObjectURL(poster); }
}

const forget = (item: Picked) => {
  URL.revokeObjectURL(item.url);
  if (item.posterUrl) URL.revokeObjectURL(item.posterUrl);
};

interface Options {
  onGallery: (gallery: Gallery) => void;
  onSession: (authenticated: boolean) => void;
  memories: () => Memory[];
}

const maxBatchBytes = 4_300_000;
const maxBatchFiles = 30;
const maxEdge = 2200;
const sampleImage = `${import.meta.env.BASE_URL}images/demo-concert.webp`;
/** Inline filter for a preview; "revista" falls back to the palette look from CSS. */
const previewFilter = (filter: PhotoFilter, amount: number) => filterCss(filter, amount) ?? '';
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/** Schematic preview of each layout for the picker. */
const thumbs: Record<TemplateId | 'auto', string> = {
  auto: '<span class="tpl-dice" aria-hidden="true">⚄</span>',
  portada: '<i class="a"></i><i class="b"></i><i class="c"></i><i class="c"></i><i class="c"></i>',
  mosaico: '<i class="a"></i><i class="b"></i><i class="c"></i><i class="d"></i><i class="e"></i>',
  gira: '<i class="a"></i><i class="a"></i><i class="a"></i><i class="b"></i>',
  desintegracion: '<i class="a"></i>'.repeat(12),
  muro: '<i class="a"></i>'.repeat(12) + '<b aria-hidden="true"></b>',
  carretera: '<i class="a"></i><i class="a"></i><i class="b"></i><i class="b"></i><s aria-hidden="true"></s>',
  esfera: '<b aria-hidden="true"></b><s aria-hidden="true"></s>',
  polaroids: '<i class="a"></i><i class="a"></i><i class="a"></i><i class="a"></i>',
  zine: '<i class="a"></i><i class="b"></i><i class="c"></i><u aria-hidden="true">NOW!</u>',
  posters: '<i class="a"></i><i class="b"></i><i class="c"></i><i class="a"></i><i class="b"></i><i class="c"></i>',
  cine: '<i class="a"></i><i class="b"></i><i class="b"></i><i class="b"></i><u aria-hidden="true">▶</u>',
  reels: '<i class="a"></i><i class="a"></i><i class="a"></i><u aria-hidden="true">▶</u>',
};

/** Downscale big photos in the browser so each request fits the function limit. */
async function prepare(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || file.size < 1_200_000 || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .86));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

export function batches(files: File[]): File[][] {
  const groups: File[][] = [];
  let current: File[] = [], bytes = 0;
  for (const file of files) {
    if (current.length && (bytes + file.size > maxBatchBytes || current.length >= maxBatchFiles)) {
      groups.push(current);
      current = []; bytes = 0;
    }
    current.push(file);
    bytes += file.size;
  }
  if (current.length) groups.push(current);
  return groups;
}

export function mountBackstage(root: HTMLElement, options: Options): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  let status: UploadStatus | undefined;
  let gallery: Gallery = { photos: [], sections: [] };
  let picked: Picked[] = [];
  let seed = randomSeed();
  let busy = false;
  let disposed = false;

  const request = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const response = await fetch(`/api/uploads${path}`, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal,
      ...init,
      headers: { ...(init.body ? { 'x-csrf-token': status?.csrf ?? '' } : {}), ...init.headers },
    });
    const type = response.headers.get('content-type') ?? '';
    if (!type.includes('application/json')) throw new Error('Backstage solo funciona en el sitio de Netlify.');
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || 'No se pudo completar la operación.');
    return value as T;
  };
  const postJSON = <T>(path: string, body: unknown) => request<T>(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const region = (name: string) => root.querySelector<HTMLElement>(`[data-region="${name}"]`);

  function notify(message: string, error = false): void {
    const notice = region('notice');
    if (!notice) return;
    notice.textContent = message;
    notice.hidden = !message;
    notice.classList.toggle('is-error', error);
  }

  function shell(): void {
    root.innerHTML = `<section class="backstage">
      <header class="page-hero page-hero--tight">
        <p class="label">Backstage <i aria-hidden="true">/</i> Sala de redacción</p>
        <h1>Sube el ruido.<br><em>Nosotros armamos la portada.</em></h1>
        <p>Crea una nueva fecha, elige una de las cinco plantillas o deja que la app tire los dados. Subes las fotos y la sección aparece en la revista.</p>
      </header>
      <div data-region="body"><p class="label" role="status">Comprobando Backstage…</p></div>
      <p class="notice" data-region="notice" role="alert" hidden></p>
    </section>`;
  }

  function loginForm(): string {
    if (!status?.configured) {
      return `<div class="panel"><p class="label">Configuración pendiente</p><h2>Falta activar Backstage.</h2>
        <p>Configura estas variables de servidor en Netlify. Los valores nunca se publican en el sitio.</p>
        <p class="keys">${status?.missing.map(key => `<code>${escapeHtml(key)}</code>`).join('') ?? ''}</p></div>`;
    }
    return `<form class="panel panel--login" data-form="login">
      <p class="label">Acceso restringido</p><h2>Entrar a Backstage.</h2>
      <label class="field"><span class="label">Usuario</span><input name="username" autocomplete="username" required></label>
      <label class="field"><span class="label">Contraseña</span><input name="password" type="password" autocomplete="current-password" required></label>
      <button class="button button--accent">Entrar</button>
    </form>`;
  }

  function templatePicker(name: string, selected: RequestedTemplate): string {
    return `<fieldset class="tpl-picker"><legend class="label">Plantilla</legend>
      ${(['auto', ...templateIds] as const).map(id => `<label class="tpl-option">
        <input type="radio" name="${name}" value="${id}" ${id === selected ? 'checked' : ''}>
        <span class="tpl-thumb tpl-thumb--${id}" aria-hidden="true">${thumbs[id]}</span>
        <strong>${id === 'auto' ? 'Sorpréndeme' : templateInfo[id].name}</strong>
        <small>${id === 'auto' ? 'La app elige según tus fotos, con un toque de azar.' : templateInfo[id].line}</small>
      </label>`).join('')}
    </fieldset>`;
  }

  function filterPicker(): string {
    return `<fieldset class="fx-picker"><legend class="label">Filtro de las fotos</legend>
      <div class="fx-picker__grid">${photoFilters.map(id => `<label class="fx-option">
        <input type="radio" name="filter" value="${id}" ${id === defaultFilter ? 'checked' : ''}>
        <span class="fx-option__img"><img alt="" data-fx="${id}" src="${sampleImage}"></span>
        <strong>${filterName(id)}</strong>
      </label>`).join('')}</div>
      <label class="fx-range"><span class="label">Intensidad <output data-fx-value>${defaultFilterAmount}</output>%</span>
        <input type="range" name="filterAmount" min="0" max="100" step="1" value="${defaultFilterAmount}"></label>
      <p class="hint">“Revista” usa el tratamiento de cada edición: blanco y negro que pasa a color con el cursor. Los demás filtros se ven siempre.</p>
    </fieldset>`;
  }

  /** Repaints the filter swatches with the first chosen photo and the current intensity. */
  function paintFilters(): void {
    const form = root.querySelector<HTMLFormElement>('[data-form="new-date"]');
    if (!form) return;
    const range = form.querySelector<HTMLInputElement>('input[name="filterAmount"]')!;
    const chosen = form.querySelector<HTMLInputElement>('input[name="filter"]:checked')?.value;
    const amount = Number(range.value);
    const source = picked[0]?.url ?? sampleImage;
    form.querySelectorAll<HTMLImageElement>('img[data-fx]').forEach(img => {
      if (img.getAttribute('src') !== source) img.src = source;
      img.style.filter = previewFilter(img.dataset.fx as PhotoFilter, amount);
    });
    range.disabled = busy || !isPhotoFilter(chosen) || !filterAdjustable(chosen);
    form.querySelector('[data-fx-value]')!.textContent = String(amount);
  }

  function dashboard(): string {
    return `<div class="toolbar"><p class="label">Sesión activa <i aria-hidden="true">/</i> ${escapeHtml(status?.username ?? '')}</p>
        <button class="button button--small" type="button" data-click="logout">Cerrar sesión</button></div>
      <form class="panel new-date" data-form="new-date">
        <div class="new-date__head"><p class="label">01 <i aria-hidden="true">/</i> Nueva fecha</p><h2>Agregar a la gira.</h2></div>
        <div class="new-date__fields">
          <label class="field field--wide"><span class="label">Título *</span><input name="title" maxlength="80" required placeholder="Ej. Noche en el Foro"></label>
          <label class="field"><span class="label">Fecha *</span><input name="date" type="date" required value="${today()}"></label>
          <label class="field"><span class="label">Lugar</span><input name="location" maxlength="60" placeholder="Ciudad, bar, carretera…"></label>
          <label class="field"><span class="label">Antetítulo</span><input name="kicker" maxlength="40" placeholder="Ej. En vivo"></label>
          <label class="field field--wide"><span class="label">Texto</span><textarea name="text" maxlength="600" rows="3" placeholder="Lo que pasó esa noche, en una o dos líneas."></textarea></label>
        </div>
        ${templatePicker('template', 'auto')}
        ${filterPicker()}
        <div class="dropzone" data-dropzone>
          <input id="new-date-files" name="files" type="file" accept="${acceptMedia}" multiple>
          <label for="new-date-files"><span class="dropzone__icon" aria-hidden="true">↥</span>
            <strong>Arrastra las fotos y videos aquí</strong><span>o haz clic para elegirlos. Fotos JPG, PNG, WebP, AVIF, HEIC · Videos MP4, MOV o WebM de hasta 300 MB.</span></label>
          <div class="dropzone__grid" data-region="picked"></div>
        </div>
        <div class="new-date__submit">
          <p class="hint" data-region="hint">Elige fotos o videos para ver qué plantilla escogería la app.</p>
          <button class="button button--accent" data-submit>Publicar nueva fecha</button>
        </div>
        <div class="progress" data-region="progress" hidden><i></i><span class="label"></span></div>
      </form>
      <section class="panel"><div class="new-date__head"><p class="label">02 <i aria-hidden="true">/</i> Fechas publicadas</p><h2>Setlist.</h2></div>
        <div data-region="sections"></div></section>
      <details class="panel quick"><summary><span class="label">03 <i aria-hidden="true">/</i> Carga rápida</span> Fotos sueltas al archivo mensual</summary>
        <form data-form="quick"><p>Fotos o ZIP sin fecha propia: se fechan con EXIF, nombre <code>2026-12-03_titulo.jpg</code> o carpeta <code>2026/12/</code> y se agrupan por mes. Hasta 5 MB por carga.</p>
          <input name="files" type="file" accept="image/*,.zip,.heic,.heif" multiple>
          <button class="button button--small">Subir al archivo</button></form>
        <div data-region="loose"></div></details>`;
  }

  const sectionPhotos = (section: Section) => options.memories().filter(memory => memory.sectionId === section.id);

  function renderSections(): void {
    const target = region('sections');
    if (!target) return;
    if (!gallery.sections.length) {
      target.innerHTML = '<p class="empty">Todavía no hay fechas. La primera portada empieza arriba.</p>';
      return;
    }
    target.innerHTML = `<ol class="setlist">${gallery.sections.map(section => {
      const photos = sectionPhotos(section);
      const resolved = resolveTemplate(section.template, photos, section.seed);
      return `<li data-section="${section.id}">
        <span class="setlist__cover">${photos[0] ? `<img src="${escapeHtml(photos[0].image)}" alt="" loading="lazy" style="filter: ${escapeHtml(previewFilter(section.filter, section.filterAmount))}">` : '<i aria-hidden="true">∅</i>'}</span>
        <div class="setlist__copy"><strong>${escapeHtml(section.title)}</strong>
          <span class="label">${formatDate(section.date, 'short')} · ${mediaCount(photos)} · ${section.template === 'auto' ? `Auto → ${templateInfo[resolved].name}` : templateInfo[resolved].name}</span></div>
        <div class="setlist__actions">
          <label class="sr-only" for="tpl-${section.id}">Plantilla de ${escapeHtml(section.title)}</label>
          <select id="tpl-${section.id}" data-change="template">${(['auto', ...templateIds] as const).map(id =>
            `<option value="${id}" ${id === section.template ? 'selected' : ''}>${id === 'auto' ? 'Auto' : templateInfo[id].name}</option>`).join('')}</select>
          <label class="sr-only" for="fx-${section.id}">Filtro de ${escapeHtml(section.title)}</label>
          <select id="fx-${section.id}" data-change="filter">${photoFilters.map(id =>
            `<option value="${id}" ${id === section.filter ? 'selected' : ''}>${filterName(id)}</option>`).join('')}</select>
          <label class="setlist__range" title="Intensidad del filtro"><span class="sr-only">Intensidad del filtro de ${escapeHtml(section.title)}</span>
            <input type="range" min="0" max="100" step="1" value="${section.filterAmount}" data-change="filterAmount" ${filterAdjustable(section.filter) ? '' : 'disabled'}>
            <output class="label">${section.filterAmount}%</output></label>
          <button class="button button--small" type="button" data-click="remix" title="Nueva tirada de dados: baraja el orden de las fotos, cambia la paleta y, en Auto, la plantilla">⚄ Remezclar</button>
          <label class="button button--small">+ Fotos / videos<input type="file" accept="${acceptMedia}" multiple data-change="add" hidden></label>
          <button class="button button--small" type="button" data-click="edit-section" aria-expanded="${editing.has(section.id)}">✎ Editar</button>
          <a class="button button--small" href="#ed-${section.id}">Ver</a>
          <button class="button button--small button--danger" type="button" data-click="delete-section">Borrar</button>
        </div>
        ${editing.has(section.id) ? editPanel(section) : ''}
      </li>`;
    }).join('')}</ol>`;
  }

  /** Dates whose edit panel is open; kept across re-renders. */
  const editing = new Set<string>();

  function editPanel(section: Section): string {
    const items = gallery.photos.filter(photo => photo.sectionId === section.id)
      .sort((a, b) => Number(b.kind === 'video') - Number(a.kind === 'video'));
    const field = (name: string, label: string, value: string, extra = '') =>
      `<label class="field"><span class="label">${label}</span><input name="${name}" value="${escapeHtml(value)}"${extra}></label>`;
    return `<form class="setlist__edit" data-form="edit-section" data-section="${section.id}">
      <div class="setlist__fields">
        ${field('title', 'Título', section.title, ' maxlength="90" required')}
        ${field('date', 'Fecha', section.date, ' type="date" required')}
        ${field('kicker', 'Antetítulo', section.kicker, ' maxlength="60"')}
        ${field('location', 'Lugar', section.location, ' maxlength="80"')}
        <label class="field setlist__wide"><span class="label">Texto</span><textarea name="text" rows="2" maxlength="400">${escapeHtml(section.text)}</textarea></label>
      </div>
      ${items.length ? `<p class="label">Pies de nota</p>
      <ul class="setlist__media">${items.map(item => `<li>
        <span class="setlist__thumb">${item.kind === 'video'
          ? `<img src="${escapeHtml(item.poster || videoPlaceholder)}" alt="" loading="lazy"><i class="label">▶ ${item.duration ? clock(item.duration) : 'video'}</i>`
          : `<img src="${escapeHtml(item.url)}" alt="" loading="lazy">`}</span>
        <input data-caption-of="${item.id}" maxlength="140" value="${escapeHtml(item.title)}" placeholder="Pie de nota" aria-label="Pie de nota">
        <button class="button button--small button--danger" type="button" data-click="delete-photo" data-photo="${item.id}" aria-label="Borrar ${escapeHtml(item.title)}">×</button>
      </li>`).join('')}</ul>` : ''}
      <div class="setlist__save">
        <button class="button" type="submit">Guardar cambios</button>
        <button class="button button--small" type="button" data-click="edit-section">Cancelar</button>
      </div>
    </form>`;
  }

  function renderLoose(): void {
    const target = region('loose');
    if (!target) return;
    const loose = gallery.photos.filter(photo => !photo.sectionId || !gallery.sections.some(section => section.id === photo.sectionId));
    target.innerHTML = loose.length ? `<div class="loose-grid">${loose.map(photo => `<figure>
      <img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.title)}" loading="lazy">
      <figcaption><span>${escapeHtml(photo.title)}</span><button class="button button--small button--danger" type="button" data-click="delete-photo" data-photo="${photo.id}">Borrar</button></figcaption>
    </figure>`).join('')}</div>` : '<p class="empty">No hay fotos sueltas.</p>';
  }

  function renderPicked(): void {
    const target = region('picked');
    const hint = region('hint');
    if (!target || !hint) return;
    paintFilters();
    target.innerHTML = picked.map((item, index) => item.video ? `<figure class="picked-video${item.unplayable ? ' is-unplayable' : ''}">
        ${item.posterUrl ? `<img src="${item.posterUrl}" alt="">` : '<span class="picked-video__empty" aria-hidden="true">▶</span>'}
        <span class="picked-video__badge label">▶ ${item.duration ? clock(item.duration) : 'video'}</span>
        <button type="button" data-click="unpick" data-index="${index}" aria-label="Quitar ${escapeHtml(item.file.name)}">×</button>
        <input class="picked-video__note" data-caption="${index}" maxlength="140" placeholder="Pie de nota" value="${escapeHtml(item.caption ?? '')}" aria-label="Pie de nota de ${escapeHtml(item.file.name)}">
      </figure>` : `<figure><img src="${item.url}" alt="">
      <button type="button" data-click="unpick" data-index="${index}" aria-label="Quitar ${escapeHtml(item.file.name)}">×</button></figure>`).join('');
    const choice = root.querySelector<HTMLInputElement>('[data-form="new-date"] input[name="template"]:checked')?.value as RequestedTemplate | undefined;
    if (!picked.length) {
      hint.innerHTML = 'Elige fotos o videos para ver qué plantilla escogería la app.';
    } else if (!choice || choice === 'auto') {
      const resolved = resolveTemplate('auto', picked, seed);
      hint.innerHTML = `${mediaCount(picked)} · La app eligió <strong>${templateInfo[resolved].name}</strong>
        <button class="button button--small" type="button" data-click="reroll">⚄ Tirar otra vez</button>`;
    } else {
      hint.innerHTML = `${mediaCount(picked)} · Plantilla <strong>${templateInfo[choice].name}</strong>`;
    }
  }

  function render(): void {
    if (disposed) return;
    const body = region('body');
    if (!body) return;
    body.innerHTML = !status ? '' : status.authenticated ? dashboard() : loginForm();
    if (status?.authenticated) { renderPicked(); renderSections(); renderLoose(); }
  }

  async function refreshGallery(): Promise<void> {
    gallery = await fetchGallery(signal);
    options.onGallery(gallery);
    renderSections();
    renderLoose();
    void fillPosters();
  }

  /** Videos that arrived without a poster get one from their own frames, in the background. */
  const posterTried = new Set<string>();
  async function fillPosters(): Promise<void> {
    if (!status?.authenticated) return;
    const missing = gallery.photos.filter(photo => photo.kind === 'video' && !photo.poster && !posterTried.has(photo.id));
    let added = 0;
    for (const video of missing) {
      posterTried.add(video.id);
      if (signal.aborted) return;
      const { poster } = await snapshotVideo(video.url);
      if (!poster) continue;
      await sendPart(`/videos/${video.id}/poster`, poster, 'image/jpeg').then(() => { added++; }, () => undefined);
    }
    if (added && !signal.aborted) await refreshGallery().catch(() => undefined);
    void fillPreviews();
  }

  /**
   * Videos without a light copy (e.g. uploaded before it existed) ask the server
   * for one. It is built in the background; the site uses it once it is ready.
   */
  const previewAsked = new Set<string>();
  async function fillPreviews(): Promise<void> {
    if (!status?.authenticated) return;
    for (const video of gallery.photos.filter(photo => photo.kind === 'video' && !photo.clip && !previewAsked.has(photo.id))) {
      previewAsked.add(video.id);
      if (signal.aborted) return;
      await request(`/videos/${video.id}/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => undefined);
    }
  }

  function setBusy(value: boolean): void {
    busy = value;
    root.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>('button, input, select, textarea')
      .forEach(element => { element.disabled = value; });
  }

  async function run(action: () => Promise<string | void>): Promise<void> {
    if (busy) return;
    setBusy(true);
    notify('');
    try {
      const message = await action();
      if (message) notify(message);
    } catch (caught) {
      if (!signal.aborted) notify(caught instanceof Error ? caught.message : 'No se pudo completar la operación.', true);
    } finally {
      if (!disposed) { setBusy(false); paintFilters(); renderSections(); }
    }
  }

  function progress(done: number, total: number, label: string): void {
    const bar = region('progress');
    if (!bar) return;
    bar.hidden = total === 0;
    bar.style.setProperty('--progress', String(total ? done / total : 0));
    bar.querySelector('span')!.textContent = label;
  }

  async function upload(files: File[], section?: string): Promise<{ added: number; duplicates: number }> {
    const prepared: File[] = [];
    for (const [index, file] of files.entries()) {
      progress(index, files.length * 2, `Preparando ${index + 1} de ${files.length}…`);
      prepared.push(await prepare(file));
    }
    const tooBig = prepared.find(file => file.size > maxBatchBytes);
    if (tooBig) throw new Error(`${tooBig.name} pesa más de 4 MB incluso comprimida. Expórtala en JPG más pequeño.`);
    let added = 0, duplicates = 0, sent = 0;
    for (const group of batches(prepared)) {
      progress(files.length + sent, files.length * 2, `Subiendo ${sent + 1}–${sent + group.length} de ${files.length}…`);
      const form = new FormData();
      if (section) form.append('section', section);
      group.forEach(file => form.append('files', file));
      const result = await request<{ added: number; duplicates: number; attached?: number }>('/import', { method: 'POST', body: form });
      added += result.added + (result.attached ?? 0);
      duplicates += result.duplicates;
      sent += group.length;
    }
    progress(1, 1, 'Listo.');
    return { added, duplicates };
  }

  /** Turns chosen files into picked items; videos get probed for size, length and a poster. */
  function pick(list: FileList | File[]): Picked[] {
    const items: Picked[] = [];
    let tooBig = 0;
    for (const file of list) {
      const isVideo = Boolean(videoType(file));
      if (!isVideo && !file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) continue;
      if (isVideo && file.size > maxVideoBytes) { tooBig++; continue; }
      if (picked.some(item => item.file.name === file.name && item.file.size === file.size)) continue;
      const url = URL.createObjectURL(file);
      const item: Picked = { file, url, ...(isVideo ? { video: url } : {}) };
      items.push(item);
      if (isVideo) void probeVideo(item).then(renderPicked);
      else {
        const probe = new Image();
        probe.onload = () => { item.width = probe.naturalWidth; item.height = probe.naturalHeight; renderPicked(); };
        probe.src = url;
      }
    }
    if (tooBig) notify(`${tooBig} ${tooBig === 1 ? 'video pesa' : 'videos pesan'} más de 300 MB. Recórtalos o expórtalos en 1080p.`, true);
    return items;
  }

  function addFiles(list: FileList | File[]): void {
    picked.push(...pick(list));
    if (picked.length > 150) {
      picked.splice(150).forEach(forget);
      notify('Una fecha admite hasta 150 fotos y videos por publicación.', true);
    }
    renderPicked();
  }

  function clearPicked(): void {
    picked.forEach(forget);
    picked = [];
  }

  async function sendPart(path: string, body: Blob, type: string): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await request(path, { method: 'POST', headers: { 'Content-Type': type }, body });
        return;
      } catch (error) {
        if (attempt >= 3 || signal.aborted) throw error;
        await new Promise(resolve => setTimeout(resolve, 800 * attempt));
      }
    }
  }

  /** Sends one video in parts (the function limit is ~6 MB per request), then its poster. */
  async function uploadVideo(item: Picked, section: string, onProgress: (share: number) => void): Promise<void> {
    if (!item.poster && !item.unplayable && item.duration === undefined) await probeVideo(item);
    const { id, partSize, parts } = await postJSON<{ id: string; partSize: number; parts: number }>('/videos', {
      section, name: item.file.name, type: videoType(item.file), size: item.file.size, title: item.caption?.trim() || undefined,
    });
    try {
      for (let index = 0; index < parts; index++) {
        await sendPart(`/videos/${id}/part/${index}`, item.file.slice(index * partSize, (index + 1) * partSize), 'application/octet-stream');
        onProgress((index + 1) / parts);
      }
      if (item.poster) await sendPart(`/videos/${id}/poster`, item.poster, 'image/jpeg').catch(() => undefined);
      await postJSON(`/videos/${id}/finish`, {
        duration: item.duration,
        width: item.width && Math.round(item.width),
        height: item.height && Math.round(item.height),
      });
    } catch (error) {
      await postJSON(`/videos/${id}/abort`, {}).catch(() => undefined);
      throw error;
    }
  }

  /** Uploads photos (in batches) and then each video; returns how many were added. */
  async function uploadMedia(items: Picked[], section: string): Promise<{ added: number; duplicates: number }> {
    const photos = items.filter(item => !item.video), videos = items.filter(item => item.video);
    const result = photos.length ? await upload(photos.map(item => item.file), section) : { added: 0, duplicates: 0 };
    for (const [index, item] of videos.entries()) {
      const label = `Video ${index + 1} de ${videos.length}`;
      progress(0, 1, `${label}: preparando…`);
      await uploadVideo(item, section, share => progress(share, 1, `${label}: ${Math.round(share * 100)}%`));
      result.added++;
    }
    progress(1, 1, 'Listo.');
    return result;
  }

  root.addEventListener('submit', event => {
    const form = event.target as HTMLFormElement;
    event.preventDefault();
    const data = new FormData(form);
    if (form.dataset.form === 'login') {
      void run(async () => {
        const result = await postJSON<UploadStatus>('/auth/login', { username: data.get('username'), password: data.get('password') });
        status = { ...status!, ...result };
        options.onSession(true);
        render();
        await refreshGallery();
        return 'Sesión iniciada. Ya puedes crear fechas.';
      });
    } else if (form.dataset.form === 'new-date') {
      if (!picked.length) { notify('Elige al menos una foto o un video para la nueva fecha.', true); return; }
      void run(async () => {
        const template = (data.get('template') as RequestedTemplate | null) ?? 'auto';
        const { section } = await postJSON<{ section: Section }>('/sections', {
          title: data.get('title'), date: data.get('date'), location: data.get('location'),
          kicker: data.get('kicker'), text: data.get('text'), template, seed,
          filter: data.get('filter') ?? defaultFilter, filterAmount: Number(data.get('filterAmount') ?? defaultFilterAmount),
        });
        let result: { added: number; duplicates: number };
        let sentLabel = '';
        try {
          result = await uploadMedia(picked, section.id);
          sentLabel = mediaCount(picked);
        } catch (error) {
          await refreshGallery().catch(() => undefined);
          throw new Error(`La fecha se creó, pero la subida se cortó: ${error instanceof Error ? error.message : 'error desconocido'}. Usa “+ Fotos / videos” en el setlist para completarla.`);
        }
        clearPicked();
        seed = randomSeed();
        form.reset();
        form.querySelector<HTMLInputElement>('input[name="date"]')!.value = today();
        renderPicked();
        progress(0, 0, '');
        await refreshGallery();
        return `“${section.title}” publicada con ${result.duplicates ? `${result.added} archivos` : sentLabel}${result.duplicates ? ` (${result.duplicates} repetidas omitidas)` : ''}. Ábrela desde el setlist.`;
      });
    } else if (form.dataset.form === 'edit-section' && form.dataset.section) {
      const id = form.dataset.section;
      const captions: Record<string, string> = {};
      form.querySelectorAll<HTMLInputElement>('[data-caption-of]').forEach(input => {
        const photo = gallery.photos.find(item => item.id === input.dataset.captionOf);
        if (photo && input.value.trim() !== photo.title) captions[photo.id] = input.value.trim();
      });
      void run(async () => {
        await postJSON(`/sections/${id}`, {
          title: data.get('title'), date: data.get('date'), kicker: data.get('kicker'),
          location: data.get('location'), text: data.get('text'),
          ...(Object.keys(captions).length ? { captions } : {}),
        });
        editing.delete(id);
        await refreshGallery();
        return 'Cambios guardados.';
      });
    } else if (form.dataset.form === 'quick') {
      const files = data.getAll('files').filter((file): file is File => file instanceof File && file.size > 0);
      if (!files.length) { notify('Elige al menos una foto o un ZIP.', true); return; }
      void run(async () => {
        const formData = new FormData();
        files.forEach(file => formData.append('files', file));
        const result = await request<{ added: number; duplicates: number }>('/import', { method: 'POST', body: formData });
        form.reset();
        await refreshGallery();
        return `${result.added} fotos publicadas en el archivo mensual${result.duplicates ? ` · ${result.duplicates} repetidas` : ''}.`;
      });
    }
  }, { signal });

  root.addEventListener('change', event => {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    if (target.matches('#new-date-files') && target instanceof HTMLInputElement && target.files) {
      addFiles(target.files);
      target.value = '';
    } else if (target.matches('input[name="template"]')) {
      renderPicked();
    } else if (target.matches('input[name="filter"]')) {
      paintFilters();
    } else if (target.dataset.change) {
      const id = target.closest<HTMLElement>('[data-section]')?.dataset.section;
      if (!id) return;
      if (target.dataset.change === 'template') {
        void run(async () => {
          await postJSON(`/sections/${id}`, { template: target.value });
          await refreshGallery();
          return 'Plantilla actualizada.';
        });
      } else if (target.dataset.change === 'filter' || target.dataset.change === 'filterAmount') {
        const body = target.dataset.change === 'filter' ? { filter: target.value } : { filterAmount: Number(target.value) };
        void run(async () => {
          await postJSON(`/sections/${id}`, body);
          await refreshGallery();
          return 'Filtro actualizado.';
        });
      } else if (target.dataset.change === 'add' && target instanceof HTMLInputElement && target.files?.length) {
        const items = pick([...target.files]);
        target.value = '';
        if (!items.length) return;
        void run(async () => {
          try {
            const result = await uploadMedia(items, id);
            progress(0, 0, '');
            await refreshGallery();
            return `${result.added} ${result.added === 1 ? 'archivo añadido' : 'archivos añadidos'}.`;
          } finally {
            items.forEach(forget);
          }
        });
      }
    }
  }, { signal });

  // Live preview while dragging an intensity slider; the change event saves it.
  root.addEventListener('input', event => {
    const target = event.target as HTMLInputElement;
    if (target.dataset.caption !== undefined) {
      const item = picked[Number(target.dataset.caption)];
      if (item) item.caption = target.value;
    } else if (target.name === 'filterAmount') {
      paintFilters();
    } else if (target.dataset.change === 'filterAmount') {
      const row = target.closest<HTMLElement>('[data-section]');
      const section = gallery.sections.find(item => item.id === row?.dataset.section);
      if (!row || !section) return;
      row.querySelector('.setlist__range output')!.textContent = `${target.value}%`;
      const cover = row.querySelector<HTMLImageElement>('.setlist__cover img');
      if (cover) cover.style.filter = previewFilter(section.filter, Number(target.value));
    }
  }, { signal });

  root.addEventListener('click', event => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-click]');
    if (!target) return;
    const action = target.dataset.click;
    const id = target.closest<HTMLElement>('[data-section]')?.dataset.section;
    if (action === 'logout') {
      void run(async () => {
        await request('/auth/logout', { method: 'POST' });
        status = { ...status!, authenticated: false, csrf: undefined };
        options.onSession(false);
        clearPicked();
        render();
        return 'Sesión cerrada.';
      });
    } else if (action === 'unpick') {
      const [removed] = picked.splice(Number(target.dataset.index), 1);
      if (removed) forget(removed);
      renderPicked();
    } else if (action === 'reroll') {
      seed = randomSeed();
      renderPicked();
    } else if (action === 'edit-section' && id) {
      if (!editing.delete(id)) editing.add(id);
      renderSections();
      if (editing.has(id)) root.querySelector<HTMLInputElement>(`[data-section="${id}"] .setlist__edit input`)?.focus();
    } else if (action === 'remix' && id) {
      void run(async () => {
        await postJSON(`/sections/${id}`, { remix: true });
        await refreshGallery();
        return 'Remezclada: fotos en otro orden, nueva paleta y, en Auto, nueva plantilla.';
      });
    } else if (action === 'delete-section' && id) {
      const section = gallery.sections.find(item => item.id === id);
      if (!window.confirm(`¿Borrar “${section?.title ?? 'esta fecha'}” y todas sus fotos? No se puede deshacer.`)) return;
      void run(async () => {
        const result = await postJSON<{ removed: number }>(`/sections/${id}/delete`, {});
        await refreshGallery();
        return `Fecha borrada junto con ${result.removed} fotos.`;
      });
    } else if (action === 'delete-photo' && target.dataset.photo) {
      if (!window.confirm('¿Borrar esto del álbum público? No se puede deshacer.')) return;
      void run(async () => {
        await request(`/delete/${encodeURIComponent(target.dataset.photo!)}`, { method: 'POST' });
        await refreshGallery();
        return 'Borrado.';
      });
    }
  }, { signal });

  // Drag and drop onto the dropzone.
  root.addEventListener('dragover', event => {
    const zone = (event.target as HTMLElement).closest('[data-dropzone]');
    if (!zone) return;
    event.preventDefault();
    zone.classList.add('is-over');
  }, { signal });
  root.addEventListener('dragleave', event => {
    (event.target as HTMLElement).closest('[data-dropzone]')?.classList.remove('is-over');
  }, { signal });
  root.addEventListener('drop', event => {
    const zone = (event.target as HTMLElement).closest('[data-dropzone]');
    if (!zone || !event.dataTransfer?.files.length) return;
    event.preventDefault();
    zone.classList.remove('is-over');
    if (!busy) addFiles(event.dataTransfer.files);
  }, { signal });

  shell();
  void (async () => {
    try {
      status = await request<UploadStatus>('/status');
      options.onSession(status.authenticated);
      render();
      if (status.authenticated) await refreshGallery();
    } catch (caught) {
      if (signal.aborted) return;
      const body = region('body');
      if (body) body.innerHTML = `<div class="panel"><p class="label">Sin conexión</p><h2>Backstage no responde.</h2><p>${escapeHtml(caught instanceof Error ? caught.message : 'Inténtalo de nuevo.')}</p></div>`;
    }
  })();

  return () => {
    disposed = true;
    controller.abort();
    clearPicked();
  };
}

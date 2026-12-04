import './styles.css';
import './studio.css';
import { memories as baseMemories, site } from './data/memories';
import type { Memory } from './data/memories';
import { LifeAudio } from './music';
import { daysTogether, escapeHtml, formatDate, memoryUrl } from './utils';
import { mountDriveAlbum } from './driveAlbum';
import { generateCarousel } from './carousel';
import { archiveMemories, fetchManualPhotos, type UploadedPhoto } from './manualGallery';
import { monthlyIssues } from './visualDirector';

const appElement = document.querySelector<HTMLDivElement>('#app');
if (!appElement) throw new Error('No se encontró el contenedor de la aplicación.');
const app: HTMLDivElement = appElement;
{
  const audio = new LifeAudio();
  let disposeAlbum: (() => void) | undefined;
  let route = '';
  let memories = archiveMemories(baseMemories, []);
  let galleryState: 'loading' | 'ready' | 'failed' = 'loading';
  let galleryRequest: AbortController | undefined;
  let revealObserver: IntersectionObserver | undefined;

  function memoryCard(memory: Memory): string {
    return `
      <a class="studio-tile" href="#memory/${memory.id}">
        <img src="${escapeHtml(memory.image)}" alt="${escapeHtml(memory.alt)}" loading="lazy" decoding="async">
        <div class="studio-tile__copy"><time datetime="${memory.date}">${formatDate(memory.date, 'short')}</time>
          <h4>${escapeHtml(memory.title)}</h4></div>
        <span class="studio-tile__arrow" aria-hidden="true">↗</span>
      </a>`;
  }

  function chrome(content: string, current: 'home' | 'memory' | 'admin' | 'album' = 'home'): string {
    return `
      <header class="site-header${current === 'home' ? ' site-header--studio' : ''}">
        <a class="wordmark" href="#top" aria-label="${site.title}, inicio">
          <strong>IT’S MY LIFE<span class="brand-star" aria-hidden="true">★</span></strong><span>${site.names}</span>
        </a>
        <nav aria-label="Navegación principal">
          <a class="nav-story" href="#story">Nuestra historia</a>
          <a href="#timeline" ${current === 'home' ? '' : 'data-home-link'}>Archivo</a>
          <a href="#chapters" ${current === 'home' ? '' : 'data-home-link'}>Capítulos</a>
          <a href="#album">Nuestro álbum</a><a href="#admin" class="nav-admin">Subir recuerdos</a>
        </nav>
        <button class="sound-toggle" data-action="sound" type="button" aria-pressed="${audio.isPlaying}">
          <span class="sound-bars" aria-hidden="true"><i></i><i></i><i></i></span>
          <span data-sound-label>${audio.isPlaying ? 'Pausar' : 'Sonido'}</span>
        </button>
      </header>
      <main id="main">${content}</main>
      <footer class="site-footer">
        <a class="wordmark" href="#top"><strong>IT’S MY LIFE<span class="brand-star" aria-hidden="true">★</span></strong><span>Una historia, todavía escribiéndose.</span></a>
        <p>© ${new Date().getFullYear()} ${site.names}<br><span>Archivo fotográfico personal.</span></p>
        <a href="#admin">Subir recuerdos</a>
      </footer>`;
  }

  function homeView(): void {
    const issues = monthlyIssues(memories);
    const latest = issues[0];
    const cover = latest.items[0];
    const storyPhoto = memories[1] ?? cover;
    const sample = cover.demo;
    app.innerHTML = chrome(`
      <section id="top" class="studio-cover" data-style="${latest.direction.style}">
        <img class="studio-cover__image" src="${escapeHtml(cover.image)}" alt="${escapeHtml(cover.alt)}" fetchpriority="high">
        <div class="studio-cover__frame">
          <div class="studio-cover__content">
            <p class="studio-label">${sample ? 'Edición de muestra' : 'Edición en curso'} / ${latest.label}</p>
            <h1>La vida no<br>pide permiso<span>.</span></h1>
            <p>${site.intro}</p>
            <a class="studio-link studio-link--outline" href="#timeline">Explorar el archivo <span aria-hidden="true">↗</span></a>
          </div>
          <a class="studio-cover__folio" href="#memory/${cover.id}">
            <span class="studio-label">01 / Fotograma de portada</span>
            <strong>${escapeHtml(cover.title)}</strong><span aria-hidden="true">↗</span>
          </a>
        </div>
        <a class="studio-cover__scroll studio-label" href="#story">Desliza <span aria-hidden="true">↓</span></a>
      </section>
      <section id="story" class="studio-story" data-style="${latest.direction.style}">
        <img src="${escapeHtml(storyPhoto.image)}" alt="" loading="lazy" decoding="async">
        <div class="studio-story__copy">
          <p class="studio-label">01 / Manifiesto</p>
          <h2>No queríamos una vida perfecta. Queríamos una que sonara a nosotros.</h2>
          <a class="studio-link" href="#chapters">Ver capítulos <span aria-hidden="true">↗</span></a>
        </div>
        <p class="studio-counter"><strong>${daysTogether(memories).toLocaleString('es')}</strong>
          Días desde ${sample ? 'la primera foto de muestra' : 'la primera foto del archivo'}.</p>
      </section>
      <section id="timeline" class="studio-archive" aria-labelledby="archive-title">
        <div class="studio-intro">
          <div><p class="studio-label">02 / Archivo fotográfico</p><h2 id="archive-title">Grandes éxitos.</h2></div>
          <p>Un negativo a la vez. Cada mes, un capítulo nuevo.</p>
        </div>
        ${issues.map(({ month, label, direction, items }, index) => `
          <section class="studio-issue" id="issue-${month}" data-style="${direction.style}" aria-label="${label}">
            <header><div><p class="studio-label">${String(issues.length - index).padStart(2, '0')} / ${label}</p>
              <h3>${direction.name}</h3></div><p>${direction.line}</p>
              <span class="studio-label">${items.length} ${items.length === 1 ? 'recuerdo' : 'recuerdos'}</span></header>
            <div class="studio-mosaic" data-layout="${direction.layout}" data-count="${Math.min(items.length, 3)}">${items.map(memoryCard).join('')}</div>
          </section>`).join('')}
        <p class="studio-gallery-status" role="status" ${galleryState === 'failed' ? '' : 'hidden'}>Las fotos de Backstage no están disponibles en este momento.</p>
        <div class="studio-index" id="chapters">
          <p class="studio-label">03 / Hemeroteca</p>
          <h2>Índice de capítulos</h2>
          <ul>${issues.map(({ month, label, direction, items }, index) => `<li><a href="#issue-${month}">
            <span>${String(issues.length - index).padStart(2, '0')}</span><strong>${direction.name}</strong>
            <span>${label}</span><span>${items.length}</span><span aria-hidden="true">↗</span></a></li>`).join('')}</ul>
        </div>
      </section>
      <section class="studio-outro">
        <p class="studio-label">04 / Pista oculta</p>
        <h2>La mejor parte<br>todavía no ha pasado.</h2>
        <a class="studio-link studio-link--outline" href="#album">Abrir el álbum <span aria-hidden="true">↗</span></a>
      </section>
    `);
    setPageMeta(`${site.title} — ${site.names}`, site.intro);
  }

  function memoryView(memory: Memory): void {
    const next = memories[(memories.findIndex(item => item.id === memory.id) + 1) % memories.length];
    app.innerHTML = chrome(`
      <article class="memory-page">
        <a class="back-link" href="#timeline">Volver al archivo</a>
        <header class="memory-hero">
          <img src="${escapeHtml(memory.image)}" alt="${escapeHtml(memory.alt)}">
          <div class="memory-hero__shade"></div>
          <div class="memory-hero__title reveal">
            <p class="eyebrow">${formatDate(memory.date)} · ${escapeHtml(memory.location)}</p>
            <h1>${escapeHtml(memory.title)}</h1>
          </div>
        </header>
        <div class="memory-story section-pad">
          <p class="section-kicker">MEMORIA / ${String(memories.indexOf(memory) + 1).padStart(2, '0')}</p>
          <blockquote>${escapeHtml(memory.caption)}</blockquote>
          <div class="memory-actions">
            <button class="button button--outline" type="button" data-action="carousel" data-memory="${memory.id}">Crear carrusel 4:5</button>
            <button class="button button--text" type="button" data-action="share" data-url="${memoryUrl(memory)}">Copiar enlace</button>
          </div>
          <p class="demo-note">✳ ${memory.demo ? 'Esta memoria forma parte del archivo de muestra.' : memory.id.startsWith('upload-') ? 'Foto publicada desde Backstage.' : 'Foto del archivo de GitHub.'}</p>
        </div>
        <a class="next-memory" href="#memory/${next.id}"><span>Siguiente memoria</span><strong>${escapeHtml(next.title)}</strong></a>
      </article>
    `, 'memory');
    setPageMeta(`${memory.title} — ${site.title}`, memory.caption);
  }

  function albumView(mode: 'album' | 'admin'): void {
    app.innerHTML = chrome('<div data-drive-root></div>', mode);
    const root = document.querySelector<HTMLElement>('[data-drive-root]')!;
    disposeAlbum = mountDriveAlbum(root, mode, acceptGallery);
    setPageMeta(`${mode === 'admin' ? 'Backstage' : 'Nuestro álbum'} — ${site.title}`, 'Un álbum público con fotos subidas manualmente, ZIPs y fechas detectadas automáticamente.');
  }

  function setPageMeta(title: string, description: string): void {
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', description);
  }

  function acceptGallery(photos: UploadedPhoto[]): void {
    galleryRequest?.abort();
    galleryState = 'ready';
    memories = archiveMemories(baseMemories, photos);
  }

  async function refreshArchive(): Promise<void> {
    galleryRequest?.abort();
    const request = new AbortController();
    galleryRequest = request;
    const previous = memories;
    const previousState = galleryState;
    try {
      const photos = await fetchManualPhotos(AbortSignal.any([request.signal, AbortSignal.timeout(8_000)]));
      if (request.signal.aborted) return;
      acceptGallery(photos);
    } catch (error) {
      if (request.signal.aborted) return;
      console.warn('No se pudo actualizar el archivo de Backstage.', error);
      galleryState = 'failed';
    } finally {
      if (galleryRequest === request) galleryRequest = undefined;
    }
    if (route === 'memory-pending' || route === 'missing-memory'
      || (route === 'home' && (galleryState === 'failed' || previousState === 'failed' || previous.length !== memories.length
        || previous.some((item, index) => item.id !== memories[index]?.id)))) renderRoute(true);
  }

  function renderRoute(force = false): void {
    const previousRoute = route;
    disposeAlbum?.();
    disposeAlbum = undefined;
    const hash = location.hash.slice(1);
    if (hash.startsWith('memory/')) {
      const memory = memories.find(item => item.id === hash.split('/')[1]);
      if (memory) {
        route = 'memory';
        memoryView(memory);
      } else {
        const pending = hash.startsWith('memory/upload-') && galleryState === 'loading';
        route = pending ? 'memory-pending' : 'missing-memory';
        const message = pending ? 'Buscando el recuerdo…' : galleryState === 'failed'
          ? 'No pudimos consultar el álbum. Recarga para volver a intentar.' : 'Este recuerdo ya no está disponible.';
        app.innerHTML = chrome(`<section class="section-pad"><h1 role="status">${message}</h1><a href="#timeline">Volver al archivo</a></section>`, 'memory');
        setPageMeta(`${site.title} — Recuerdo`, message);
      }
    } else if (hash === 'admin' || hash === 'album') {
      route = hash;
      albumView(hash);
    } else {
      const needsRender = force || route !== 'home';
      route = 'home';
      if (needsRender || !app.firstElementChild) homeView();
      requestAnimationFrame(() => {
        const behavior = needsRender || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
        if (hash) document.getElementById(hash)?.scrollIntoView({ behavior });
        else if (!force) window.scrollTo({ top: 0, behavior });
      });
    }
    if (route !== 'home') window.scrollTo({ top: 0, behavior: 'instant' });
    if ((previousRoute === 'admin' || previousRoute === 'album') && route !== 'admin' && route !== 'album') void refreshArchive();
    setupReveal();
  }

  function setupReveal(): void {
    revealObserver?.disconnect();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.querySelectorAll('.reveal').forEach(element => element.classList.add('is-visible'));
      return;
    }
    const observer = revealObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: .12 });
    document.querySelectorAll('.reveal').forEach(element => observer.observe(element));
  }

  function toast(message: string): void {
    const notification = document.createElement('div');
    notification.className = 'toast';
    notification.setAttribute('role', 'status');
    notification.textContent = message;
    document.body.append(notification);
    setTimeout(() => notification.remove(), 3_200);
  }

  async function showCarousel(memory: Memory, button: HTMLButtonElement): Promise<void> {
    button.disabled = true;
    const original = button.textContent;
    button.textContent = 'Generando 3 imágenes…';
    try {
      const slides = await generateCarousel(memory);
      const dialog = document.createElement('dialog');
      dialog.className = 'carousel-dialog';
      const urls = slides.map(slide => URL.createObjectURL(slide));
      dialog.innerHTML = `
        <form method="dialog"><button class="dialog-close" aria-label="Cerrar">×</button></form>
        <div><p class="section-kicker">LISTO PARA INSTAGRAM / 1080 × 1350</p><h2>Tu carrusel, en tres actos.</h2>
        <p>Descarga las piezas en orden. Cada imagen es PNG 4:5.</p>
        <div class="carousel-preview">${urls.map((url, index) =>
          `<a download="${memory.id}-instagram-${index + 1}.png" href="${url}"><img src="${url}" alt="Vista previa de la diapositiva ${index + 1}"><span>Descargar ${index + 1} ↓</span></a>`).join('')}</div></div>`;
      dialog.addEventListener('close', () => { urls.forEach(url => URL.revokeObjectURL(url)); dialog.remove(); }, { once: true });
      document.body.append(dialog);
      dialog.showModal();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'No se pudo crear el carrusel.');
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }

  app.addEventListener('click', async event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    try {
      if (action === 'sound') {
        audio.toggle();
      } else if (action === 'carousel') {
        const memory = memories.find(item => item.id === button.dataset.memory);
        if (memory) await showCarousel(memory, button);
      } else if (action === 'share') {
        await navigator.clipboard.writeText(button.dataset.url ?? '');
        toast('Enlace copiado.');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Ocurrió un error inesperado.';
      toast(message);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && audio.isPlaying) audio.stop();
  });
  audio.onChange.addEventListener('change', () => {
    document.querySelector<HTMLButtonElement>('[data-action="sound"]')?.setAttribute('aria-pressed', String(audio.isPlaying));
    const label = document.querySelector('[data-sound-label]');
    if (label) label.textContent = audio.isPlaying ? 'Pausar' : 'Sonido';
  });
  window.addEventListener('hashchange', () => renderRoute());
  window.addEventListener('pagehide', () => disposeAlbum?.());
  renderRoute();
  if (route !== 'admin' && route !== 'album') void refreshArchive();
}

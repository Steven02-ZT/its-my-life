import './magazine.css';
import './stages.css';
import { memories as baseMemories, site } from './data/memories';
import type { Memory } from './data/memories';
import { LifeAudio } from './music';
import { daysSince, escapeHtml, formatDate, memoryUrl } from './utils';
import { generateCarousel } from './carousel';
import { archiveMemories, fetchGallery, type Gallery, type Section } from './manualGallery';
import { specialMemories, withSpecialSections } from './data/specials';
import { buildEditions, templateInfo } from './editions';
import { editionSection } from './templates';
import { mountEffects } from './effects';
import { mountBackstage } from './backstage';
import { introSection } from './intro';
import { songEvent, videoSoundEvent } from './players';
import { clock } from './templates';

const appElement = document.querySelector<HTMLDivElement>('#app');
if (!appElement) throw new Error('No se encontró el contenedor de la aplicación.');
const app: HTMLDivElement = appElement;
const pad = (value: number) => String(value).padStart(2, '0');
const shortMonth = new Intl.DateTimeFormat('es', { month: 'short', year: 'numeric' });
const monthOnly = new Intl.DateTimeFormat('es', { month: 'short' });
{
  const audio = new LifeAudio();
  let disposeView: (() => void) | undefined;
  let route = '';
  const localMemories = [...baseMemories, ...specialMemories];
  let sections: Section[] = withSpecialSections([]);
  let memories = archiveMemories(localMemories, [], sections);
  let galleryState: 'loading' | 'ready' | 'failed' = 'loading';
  let galleryRequest: AbortController | undefined;
  let signedIn = false;

  const editions = () => buildEditions(memories, sections);

  function chrome(content: string, current: 'home' | 'page' = 'home'): string {
    return `
      <header class="masthead-bar${current === 'home' ? '' : ' is-solid is-page'}">
        <a class="brand" href="#top" aria-label="${site.title}, inicio">
          <strong>IT’S MY LIFE<span aria-hidden="true">★</span></strong>
        </a>
        <button class="menu-toggle" type="button" data-action="menu" aria-expanded="false" aria-controls="site-nav">
          <span aria-hidden="true"></span><span class="sr-only">Menú</span>
        </button>
        <nav id="site-nav" aria-label="Navegación principal">
          <a href="#ediciones">Ediciones</a>
          <a href="#gira">La gira</a>
          <a href="#album">Álbum</a>
          <a href="#admin" class="nav-cta">${signedIn ? '+ Nueva fecha' : 'Backstage'}</a>
        </nav>
        <button class="sound-toggle" data-action="sound" type="button" aria-pressed="${audio.isPlaying}">
          <span class="sound-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
          <span data-sound-label>${audio.isPlaying ? 'Pausar' : 'Sonido'}</span>
        </button>
      </header>
      <main id="main">${content}</main>
      <footer class="site-footer">
        <p class="site-footer__mark" aria-hidden="true">IT’S MY LIFE</p>
        <div class="site-footer__cols">
          <p><span class="label">Archivo</span>${site.intro}</p>
          <p><span class="label">Secciones</span><a href="#ediciones">Ediciones</a><a href="#gira">La gira</a><a href="#album">Álbum completo</a></p>
          <p><span class="label">Backstage</span><a href="#admin">${signedIn ? 'Crear nueva fecha' : 'Iniciar sesión'}</a></p>
          <p><span class="label">© ${new Date().getFullYear()}</span>It’s My Life<br>Hecho a todo volumen.</p>
        </div>
      </footer>
      ${signedIn && current === 'home' ? '<a class="fab" href="#admin"><span aria-hidden="true">+</span> Nueva fecha</a>' : ''}`;
  }

  function marquee(words: string[]): string {
    const row = [...words, ...words, ...words].map(word => `<span>${escapeHtml(word)}</span><b aria-hidden="true">★</b>`).join('');
    return `<div class="ticker" aria-hidden="true"><div>${row}${row}</div></div>`;
  }

  function homeView(): void {
    const list = editions();
    const photos = list.reduce((sum, edition) => sum + edition.items.length, 0);
    const days = daysSince(site.firstPhoto);
    const editorial = site.editorialPhoto;
    app.innerHTML = chrome(`
      ${introSection(list[0])}
      ${marquee(['Play loud', 'Now or never', 'Archivo vivo', 'Don’t back down', 'Sin permiso', 'Live forever'])}
      <section class="manifesto" id="manifiesto">
        <div class="manifesto__copy reveal">
          <p class="label">Editorial <i aria-hidden="true">/</i> Carta de los editores</p>
          <h2 class="quote">No quiero una vida perfecta. <em>Quiero una que suene a nosotros.</em></h2>
          <a class="button" href="#gira">Ver todas las fechas <span aria-hidden="true">↘</span></a>
        </div>
        <figure class="manifesto__photo reveal">
          <img src="${import.meta.env.BASE_URL}${escapeHtml(editorial.src)}" alt="${escapeHtml(editorial.alt)}" loading="lazy" decoding="async" width="540" height="960">
          <figcaption class="label">${escapeHtml(editorial.caption)}</figcaption>
        </figure>
        <dl class="stats">
          <div><dt>Días desde la primera foto</dt><dd data-count-to="${days}">${days.toLocaleString('es')}</dd></div>
          <div><dt>Fotos en el archivo</dt><dd data-count-to="${photos}">${photos}</dd></div>
        </dl>
      </section>
      <section class="dates-section" id="gira" aria-labelledby="dates-title">
        <header class="section-head reveal">
          <p class="label">La gira <i aria-hidden="true">/</i> Fechas confirmadas</p>
          <h2 id="dates-title">Todas<br>las fechas.</h2>
          ${list.length ? '<p>Cada fila es una sección de la revista. Pasa el cursor para ver la portada.</p>' : ''}
        </header>
        ${list.length ? '' : `<div class="empty-state reveal">
          <p class="label">Aún no hay fechas</p>
          <p class="empty-state__title">La gira empieza con la primera foto.</p>
          <p>Cada fecha que crees en Backstage aparece aquí y se convierte en una edición de la revista.</p>
          <a class="button button--accent" href="#admin">${signedIn ? '+ Crear la primera fecha' : 'Entrar a Backstage'}</a>
        </div>`}
        <ol class="dates" data-dates ${list.length ? '' : 'hidden'}>${list.map(edition => {
          const date = new Date(`${edition.date}T12:00:00`);
          return `<li><a href="#${edition.id}" data-preview="${escapeHtml(edition.items[0].image)}">
            <span class="dates__day">${edition.source === 'section' ? date.getDate() : escapeHtml(monthOnly.format(date).replace('.', ''))}</span>
            <span class="dates__month label">${edition.source === 'section' ? escapeHtml(shortMonth.format(date)) : date.getFullYear()}</span>
            <strong>${escapeHtml(edition.title)}</strong>
            <span class="dates__place">${escapeHtml(edition.location || edition.kicker)}</span>
            <span class="dates__tpl label">${templateInfo[edition.template].name} · ${edition.items.length}</span>
            <span class="dates__arrow" aria-hidden="true">↗</span>
          </a></li>`;
        }).join('')}</ol>
        <img class="dates__preview" alt="" aria-hidden="true">
      </section>
      <div class="editions" id="ediciones">
        ${list.length ? `<header class="section-head section-head--wide reveal">
          <p class="label">Ediciones <i aria-hidden="true">/</i> ${pad(list.length)} números publicados</p>
          <h2>Grandes<br>éxitos.</h2>
          <p>Las fechas de Backstage eligen su plantilla: portada, mosaico, gira, desintegración o muro.</p>
        </header>` : ''}
        ${list.map(editionSection).join(marquee(['Lado B', 'Siguiente pista', 'Play loud']))}
        <p class="gallery-status" role="status" ${galleryState === 'failed' ? '' : 'hidden'}>Las fotos de Backstage no están disponibles en este momento.</p>
      </div>
      <section class="outro">
        <p class="label">Pista oculta</p>
        <h2 class="outro__title glitch" data-text="La mejor parte todavía no ha pasado.">La mejor parte todavía no ha pasado.</h2>
        <div class="outro__actions">
          <a class="button button--accent" href="#admin">${signedIn ? '+ Agregar nueva fecha' : 'Entrar a Backstage'}</a>
          <a class="button" href="#album">Abrir el álbum completo</a>
        </div>
      </section>
    `);
    setPageMeta(site.title, site.intro);
  }

  function memoryView(memory: Memory): void {
    const edition = editions().find(item => item.items.some(entry => entry.id === memory.id));
    const items = edition?.items ?? memories;
    const index = items.findIndex(item => item.id === memory.id);
    const previous = items[(index - 1 + items.length) % items.length];
    const next = items[(index + 1) % items.length];
    app.innerHTML = chrome(`
      <article class="photo-page${edition?.filter ? ` has-fx" style="--filter: ${escapeHtml(edition.filter)}` : ''}" data-palette="${edition?.palette ?? 'sangre'}">
        <figure class="photo-page__media">${memory.video
          ? `<video src="${escapeHtml(memory.video)}" ${memory.image.startsWith('data:') ? '' : ` poster="${escapeHtml(memory.image)}"`} controls playsinline preload="metadata" aria-label="${escapeHtml(memory.alt)}"></video>`
          : `<img src="${escapeHtml(memory.image)}" alt="${escapeHtml(memory.alt)}">`}</figure>
        <div class="photo-page__copy">
          <a class="label back-link" href="#${edition?.id ?? 'ediciones'}">← ${edition ? `Nº${pad(edition.number)} ${escapeHtml(edition.title)}` : 'Volver a las ediciones'}</a>
          <p class="label">${pad(index + 1)} / ${pad(items.length)} <i aria-hidden="true">/</i> ${formatDate(memory.date)}${memory.location ? ` <i aria-hidden="true">/</i> ${escapeHtml(memory.location)}` : ''}</p>
          <h1 class="glitch" data-text="${escapeHtml(memory.title)}">${escapeHtml(memory.title)}</h1>
          <blockquote class="quote">${escapeHtml(memory.caption)}</blockquote>
          <div class="photo-page__actions">
            <button class="button button--accent" type="button" data-action="carousel" data-memory="${memory.id}">Crear carrusel 4:5</button>
            <button class="button" type="button" data-action="share" data-url="${memoryUrl(memory)}">Copiar enlace</button>
          </div>
          <p class="label photo-page__note">✳ ${memory.demo ? 'Foto del archivo de muestra.' : memory.id.startsWith('upload-') ? 'Publicada desde Backstage.' : 'Foto del archivo de GitHub.'}</p>
          ${items.length > 1 ? `<nav class="photo-page__nav" aria-label="Fotos de la edición">
            <a href="#memory/${previous.id}"><span class="label">← Anterior</span><strong>${escapeHtml(previous.title)}</strong></a>
            <a href="#memory/${next.id}"><span class="label">Siguiente →</span><strong>${escapeHtml(next.title)}</strong></a>
          </nav>` : ''}
        </div>
      </article>
    `, 'page');
    setPageMeta(`${memory.title} — ${site.title}`, memory.caption);
  }

  function albumView(): void {
    const list = [...memories].sort((a, b) => b.date.localeCompare(a.date));
    app.innerHTML = chrome(`
      <section class="page-hero">
        <p class="label">Álbum completo <i aria-hidden="true">/</i> ${list.length} fotos</p>
        <h1>Nuestras fotos.<br><em>Nuestro propio show.</em></h1>
      </section>
      ${list.length ? '' : `<div class="empty-state empty-state--page">
        <p class="empty-state__title">El álbum está vacío por ahora.</p>
        <p>Las fotos que subas desde Backstage aparecen aquí, ordenadas por fecha.</p>
        <a class="button button--accent" href="#admin">${signedIn ? '+ Subir fotos' : 'Entrar a Backstage'}</a>
      </div>`}
      <div class="album-wall">${list.map((memory, index) => `
        <a class="tile reveal" href="#memory/${memory.id}" style="--i:${index % 6}">
          <img src="${escapeHtml(memory.image)}" alt="${escapeHtml(memory.alt)}" loading="lazy" decoding="async"${memory.width && memory.height ? ` width="${memory.width}" height="${memory.height}"` : ''}>
          ${memory.video ? `<span class="tile__play label"><b aria-hidden="true">▶</b> ${clock(memory.duration)}<span class="sr-only"> de video</span></span>` : ''}
          <span class="tile__copy"><time class="label" datetime="${memory.date}">${formatDate(memory.date, 'short')}</time><strong>${escapeHtml(memory.title)}</strong></span>
        </a>`).join('')}
      </div>`, 'page');
    setPageMeta(`Álbum — ${site.title}`, 'Todas las fotos del archivo, ordenadas por fecha.');
  }

  function adminView(): void {
    app.innerHTML = chrome('<div data-backstage></div>', 'page');
    const root = document.querySelector<HTMLElement>('[data-backstage]')!;
    disposeView = mountBackstage(root, {
      onGallery: acceptGallery,
      onSession: authenticated => {
        signedIn = authenticated;
        const cta = document.querySelector('.nav-cta');
        if (cta) cta.textContent = authenticated ? '+ Nueva fecha' : 'Backstage';
      },
      memories: () => memories,
    });
    setPageMeta(`Backstage — ${site.title}`, 'Crea nuevas fechas y publica fotos en la revista.');
  }

  function setPageMeta(title: string, description: string): void {
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', description);
  }

  function acceptGallery(gallery: Gallery): void {
    galleryRequest?.abort();
    galleryState = 'ready';
    sections = withSpecialSections(gallery.sections);
    memories = archiveMemories(localMemories, gallery.photos, sections);
  }

  async function refreshArchive(): Promise<void> {
    galleryRequest?.abort();
    const request = new AbortController();
    galleryRequest = request;
    const before = JSON.stringify([memories.map(item => item.id), sections]);
    const previousState = galleryState;
    try {
      acceptGallery(await fetchGallery(AbortSignal.any([request.signal, AbortSignal.timeout(8_000)])));
    } catch (error) {
      if (request.signal.aborted) return;
      console.warn('No se pudo actualizar el archivo de Backstage.', error);
      galleryState = 'failed';
    } finally {
      if (galleryRequest === request) galleryRequest = undefined;
    }
    const changed = before !== JSON.stringify([memories.map(item => item.id), sections]);
    if (route === 'memory-pending' || route === 'missing-memory' || route === 'album'
      || (route === 'home' && (changed || galleryState === 'failed' || previousState === 'failed'))) renderRoute(true);
  }

  async function checkSession(): Promise<void> {
    try {
      const response = await fetch('/api/uploads/status', { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok || !(response.headers.get('content-type') ?? '').includes('application/json')) return;
      const status = await response.json() as { authenticated?: boolean };
      if (Boolean(status.authenticated) !== signedIn && route !== 'admin') {
        signedIn = Boolean(status.authenticated);
        renderRoute(true);
      }
    } catch { /* Static hosting: Backstage is not available. */ }
  }

  function renderRoute(force = false): void {
    const previousRoute = route;
    const hash = decodeURIComponent(location.hash.slice(1));
    const homeAnchor = !hash || document.getElementById(hash) !== null || hash === 'top' || hash.startsWith('ed-')
      || ['ediciones', 'gira', 'manifiesto'].includes(hash);
    if (!force && route === 'home' && homeAnchor && app.firstElementChild && !hash.startsWith('memory/') && hash !== 'album' && hash !== 'admin') {
      scrollToHash(hash, false);
      return;
    }
    disposeView?.();
    disposeView = undefined;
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
        app.innerHTML = chrome(`<section class="page-hero"><p class="label">Error 404 / Pista perdida</p><h1 role="status">${message}</h1><a class="button" href="#ediciones">Volver a las ediciones</a></section>`, 'page');
        setPageMeta(`${site.title} — Recuerdo`, message);
      }
    } else if (hash === 'admin') {
      route = 'admin';
      adminView();
    } else if (hash === 'album') {
      route = 'album';
      albumView();
    } else {
      const fresh = force || route !== 'home';
      route = 'home';
      homeView();
      requestAnimationFrame(() => scrollToHash(hash, fresh));
    }
    if (route !== 'home') window.scrollTo({ top: 0, behavior: 'instant' });
    if (route !== 'admin') {
      const disposeEffects = mountEffects(app);
      const disposeOther = disposeView as (() => void) | undefined; // set by adminView()
      disposeView = () => { disposeEffects(); disposeOther?.(); };
    }
    if (previousRoute === 'admin' && route !== 'admin') void refreshArchive();
  }

  function scrollToHash(hash: string, instant: boolean): void {
    const behavior = instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    if (hash && hash !== 'top') document.getElementById(hash)?.scrollIntoView({ behavior });
    else window.scrollTo({ top: 0, behavior });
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
      dialog.className = 'modal';
      const urls = slides.map(slide => URL.createObjectURL(slide));
      dialog.innerHTML = `
        <form method="dialog"><button class="modal__close" aria-label="Cerrar">×</button></form>
        <p class="label">Listo para Instagram / 1080 × 1350</p><h2>Tu carrusel, en tres actos.</h2>
        <p>Descarga las piezas en orden. Cada imagen es PNG 4:5.</p>
        <div class="modal__slides">${urls.map((url, index) =>
          `<a download="${memory.id}-instagram-${index + 1}.png" href="${url}"><img src="${url}" alt="Vista previa de la diapositiva ${index + 1}"><span class="label">Descargar ${index + 1} ↓</span></a>`).join('')}</div>`;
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
    const target = event.target as HTMLElement;
    const header = document.querySelector('.masthead-bar');
    if (target.closest('#site-nav a')) {
      header?.classList.remove('is-open');
      header?.querySelector('[data-action="menu"]')?.setAttribute('aria-expanded', 'false');
    }
    const button = target.closest<HTMLButtonElement>('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    try {
      if (action === 'sound') {
        audio.toggle();
      } else if (action === 'menu') {
        const open = header?.classList.toggle('is-open') ?? false;
        button.setAttribute('aria-expanded', String(open));
      } else if (action === 'carousel') {
        const memory = memories.find(item => item.id === button.dataset.memory);
        if (memory) await showCarousel(memory, button);
      } else if (action === 'share') {
        await navigator.clipboard.writeText(button.dataset.url ?? '');
        toast('Enlace copiado.');
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Ocurrió un error inesperado.');
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && audio.isPlaying) audio.stop();
  });
  // The song and a video with sound never play over each other.
  addEventListener(videoSoundEvent, () => { if (audio.isPlaying) audio.stop(); });
  audio.onChange.addEventListener('change', () => {
    if (audio.isPlaying) dispatchEvent(new Event(songEvent));
    document.querySelector<HTMLButtonElement>('[data-action="sound"]')?.setAttribute('aria-pressed', String(audio.isPlaying));
    const label = document.querySelector('[data-sound-label]');
    if (label) label.textContent = audio.isPlaying ? 'Pausar' : 'Sonido';
  });
  audio.onChange.addEventListener('error', event => toast((event as CustomEvent<string>).detail));
  window.addEventListener('hashchange', () => renderRoute());
  window.addEventListener('pagehide', () => disposeView?.());
  renderRoute();
  if (route !== 'admin') void refreshArchive();
  void checkSession();
}

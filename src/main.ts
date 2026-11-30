import './styles.css';
import { chapters, memories, site } from './data/memories';
import type { Memory } from './data/memories';
import { LifeAudio } from './music';
import { daysTogether, escapeHtml, formatDate, memoryUrl } from './utils';
import { GooglePhotosPicker, handleOAuthCallback } from './googlePhotos';
import { generateCarousel } from './carousel';

const appElement = document.querySelector<HTMLDivElement>('#app');
if (!appElement) throw new Error('No se encontró el contenedor de la aplicación.');
const app: HTMLDivElement = appElement;
if (handleOAuthCallback()) {
  // The popup posts its one-time code back; it stores no OAuth material.
} else {
  const audio = new LifeAudio();
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? '';
  const photos = clientId ? new GooglePhotosPicker(clientId) : null;
  let route = '';

  function memoryCard(memory: Memory, index: number): string {
    return `
      <a class="memory-card memory-card--${index % 3}" href="#memory/${memory.id}" aria-label="Ver ${escapeHtml(memory.title)}">
        <div class="memory-card__image">
          <img src="${memory.image}" alt="${escapeHtml(memory.alt)}" loading="lazy" width="1200" height="800">
          <span class="memory-card__number">${String(index + 1).padStart(2, '0')}</span>
        </div>
        <div class="memory-card__content">
          <p class="eyebrow">${formatDate(memory.date, 'short')} · ${escapeHtml(memory.location)}</p>
          <h3>${escapeHtml(memory.title)}</h3>
          <span class="memory-card__arrow" aria-hidden="true">↗</span>
        </div>
      </a>`;
  }

  function chrome(content: string, current: 'home' | 'memory' | 'admin' = 'home'): string {
    return `
      <header class="site-header">
        <a class="wordmark" href="#top" aria-label="${site.title}, inicio">
          <strong>IT’S MY LIFE</strong><span>${site.names} <b class="wordmark__edition">/ ED. 001</b></span>
        </a>
        <nav aria-label="Navegación principal">
          <a href="#timeline" ${current === 'home' ? '' : 'data-home-link'}>Archivo</a>
          <a href="#chapters" ${current === 'home' ? '' : 'data-home-link'}>Capítulos</a>
          <a href="#admin" class="nav-admin">Herramientas</a>
        </nav>
        <button class="sound-toggle" data-action="sound" type="button" aria-pressed="${audio.isPlaying}">
          <span class="sound-bars" aria-hidden="true"><i></i><i></i><i></i></span>
          <span data-sound-label>${audio.isPlaying ? 'Pausar' : 'Sonido'}</span>
        </button>
      </header>
      <main id="main">${content}</main>
      <footer class="site-footer">
        <a class="wordmark" href="#top"><strong>IT’S MY LIFE</strong><span>Una historia, todavía escribiéndose.</span></a>
        <p>© ${new Date().getFullYear()} ${site.names}<br><span>Imágenes y textos de muestra. Reemplazables en <code>src/data/memories.ts</code>.</span></p>
        <a href="#admin">Modo herramientas ↗</a>
      </footer>`;
  }

  function homeView(): void {
    app.innerHTML = chrome(`
      <section id="top" class="hero">
        <div class="hero__art" aria-hidden="true"></div>
        <div class="hero__copy reveal">
          <p class="eyebrow">Archivo vivo · ${site.names}</p>
          <h1>IT’S<br><em>MY</em> LIFE<span>.</span></h1>
          <div class="hero__bottom">
            <p>${site.intro}</p>
            <a class="round-link" href="#timeline" aria-label="Explorar el archivo"><span>Explorar</span>↓</a>
          </div>
        </div>
        <p class="hero__side">Play it loud · Keep it real · 2021—Forever</p>
        <div class="demo-stamp">Contenido<br>de muestra</div>
      </section>
      <div class="marquee" aria-hidden="true"><div>ALV + SOFÍA · CARRETERAS · RUIDO · CASA · TODOS LOS DÍAS · &nbsp; ALV + SOFÍA · CARRETERAS · RUIDO · CASA · TODOS LOS DÍAS · &nbsp;</div></div>
      <section class="manifesto section-pad reveal">
        <p class="section-kicker">01 / MANIFIESTO</p>
        <h2>NO NECESITAMOS<br><span>UNA VIDA PERFECTA.</span><br>SÍ UNA QUE SEA NUESTRA.</h2>
        <p>Esto empezó con una foto. Después vino otra, y otra. Sin saberlo, estábamos construyendo un lugar al que volver.</p>
      </section>
      <section class="counter-block reveal" aria-label="Días juntos">
        <p>Desde la primera fotografía importada</p>
        <strong data-counter="${daysTogether(memories)}">${daysTogether(memories).toLocaleString('es')}</strong>
        <span>días eligiéndonos</span>
      </section>
      <section id="timeline" class="archive section-pad">
        <div class="section-heading reveal">
          <p class="section-kicker">02 / TIMELINE</p>
          <h2>INSTALACIONES<br>DE LA MEMORIA<span>.</span></h2>
          <p>Una selección de momentos que no quieren quedarse quietos.</p>
        </div>
        <div class="timeline-list">
          ${memories.map((memory, index) => `
            <article class="timeline-row reveal">
              <div class="timeline-date"><span>${memory.date.slice(0, 4)}</span><time datetime="${memory.date}">${formatDate(memory.date, 'short')}</time></div>
              <a href="#memory/${memory.id}" class="timeline-photo"><img src="${memory.image}" alt="${escapeHtml(memory.alt)}" loading="lazy"></a>
              <div class="timeline-copy"><p class="eyebrow">${chapters.find(chapter => chapter.id === memory.chapter)?.title}</p><h3>${escapeHtml(memory.title)}</h3><p>${escapeHtml(memory.caption)}</p><a href="#memory/${memory.id}">Abrir memoria ↗</a></div>
              <span class="timeline-number">${String(index + 1).padStart(2, '0')}</span>
            </article>`).join('')}
        </div>
      </section>
      <section class="mosaic section-pad">
        <div class="section-heading reveal">
          <p class="section-kicker">03 / FRAGMENTOS</p>
          <h2>LO QUE CAMBIÓ<br>CUANDO NADIE MIRABA<span>.</span></h2>
        </div>
        <div class="mosaic-grid">${memories.map(memoryCard).join('')}</div>
      </section>
      <section id="chapters" class="chapters section-pad">
        <div class="section-heading reveal"><p class="section-kicker">04 / CAPÍTULOS</p><h2>CUATRO ERAS.<br>UNA MISMA CANCIÓN<span>.</span></h2></div>
        <div class="chapter-list">
          ${chapters.map(chapter => {
            const chapterMemories = memories.filter(memory => memory.chapter === chapter.id);
            return `<article class="chapter reveal">
              <span>${chapter.index}</span><h3>${chapter.title}</h3><p>${chapter.note}</p>
              <ul>${chapterMemories.map(memory => `<li><a href="#memory/${memory.id}">${memory.title} ↗</a></li>`).join('')}</ul>
            </article>`;
          }).join('')}
        </div>
      </section>
      <section class="ending section-pad reveal">
        <p class="eyebrow">TO BE CONTINUED…</p>
        <h2>LA MEJOR PARTE<br>TODAVÍA NO<br><em>HA PASADO.</em></h2>
        <a href="#admin">Añadir nuevas fotos ↗</a>
      </section>
    `);
    setPageMeta(`${site.title} — ${site.names}`, site.intro);
  }

  function memoryView(memory: Memory): void {
    const next = memories[(memories.findIndex(item => item.id === memory.id) + 1) % memories.length];
    app.innerHTML = chrome(`
      <article class="memory-page">
        <a class="back-link" href="#timeline">← Volver al archivo</a>
        <header class="memory-hero">
          <img src="${memory.image}" alt="${escapeHtml(memory.alt)}">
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
            <button class="button button--outline" type="button" data-action="carousel" data-memory="${memory.id}">Crear carrusel 4:5 ↗</button>
            <button class="button button--text" type="button" data-action="share" data-url="${memoryUrl(memory)}">Copiar enlace ↗</button>
          </div>
          <p class="demo-note">✳ Esta memoria contiene datos demostrativos y debe reemplazarse en el módulo de datos.</p>
        </div>
        <a class="next-memory" href="#memory/${next.id}"><span>Siguiente memoria</span><strong>${escapeHtml(next.title)} ↗</strong></a>
      </article>
    `, 'memory');
    setPageMeta(`${memory.title} — ${site.title}`, memory.caption);
  }

  function adminView(): void {
    const hasRealConfig = clientId && !clientId.startsWith('your-');
    app.innerHTML = chrome(`
      <section class="admin section-pad">
        <div class="admin-intro">
          <p class="section-kicker">HERRAMIENTAS / MODO LOCAL</p>
          <h1>Google Photos<br><span>sin dejar rastros.</span></h1>
          <p>Selecciona fotos con tu cuenta, descarga originales y un paquete JSON con metadatos. Nada se sube a este sitio. El token solo existe en la memoria de esta pestaña.</p>
        </div>
        ${hasRealConfig ? '' : `<div class="config-warning"><strong>Configuración pendiente</strong><p>Falta un <code>VITE_GOOGLE_CLIENT_ID</code> público válido. La importación permanece deshabilitada; no hay credenciales inventadas.</p><a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Abrir Google Cloud Console ↗</a></div>`}
        <div class="admin-grid">
          <div class="admin-step"><span>01</span><div><h2>Conectar</h2><p>OAuth 2.0 con PKCE. Se abrirá una ventana temporal de Google.</p><button class="button" data-action="photos-connect" ${hasRealConfig ? '' : 'disabled'}>Conectar Google Photos</button></div></div>
          <div class="admin-step"><span>02</span><div><h2>Elegir</h2><p>Abre el selector oficial. Puedes revisar cada archivo antes de descargar.</p><button class="button button--outline" data-action="photos-picker" disabled>Abrir selector</button></div></div>
          <div class="admin-step"><span>03</span><div><h2>Recuperar</h2><p>Cuando termines en Google, consulta la sesión y trae los metadatos.</p><button class="button button--outline" data-action="photos-poll" disabled>Recuperar selección</button></div></div>
        </div>
        <p class="admin-status" role="status" data-photos-status>Esperando configuración.</p>
        <section class="photo-results" aria-live="polite" data-photo-results></section>
        <div class="privacy-card">
          <h2>Privacidad por diseño</h2>
          <ul><li>Sin secreto de cliente ni backend.</li><li>Token de corta vida solo en memoria.</li><li>Sin Local Storage, cookies ni servicios de análisis.</li><li>Las fotos y metadatos se descargan directamente a tu dispositivo.</li></ul>
        </div>
      </section>
    `, 'admin');
    setPageMeta(`Herramientas — ${site.title}`, 'Selector privado de Google Photos con OAuth PKCE.');
  }

  function setPageMeta(title: string, description: string): void {
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', description);
  }

  function renderRoute(): void {
    const hash = location.hash.slice(1);
    if (hash.startsWith('memory/')) {
      const memory = memories.find(item => item.id === hash.split('/')[1]);
      if (memory) {
        route = 'memory';
        memoryView(memory);
      } else {
        route = 'home';
        homeView();
      }
    } else if (hash === 'admin') {
      route = 'admin';
      adminView();
    } else {
      const needsRender = route !== 'home';
      route = 'home';
      if (needsRender || !app.firstElementChild) homeView();
      requestAnimationFrame(() => {
        if (hash) document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' });
        else window.scrollTo({ top: 0, behavior: needsRender ? 'instant' : 'smooth' });
      });
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    setupReveal();
  }

  function setupReveal(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.querySelectorAll('.reveal').forEach(element => element.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: .12 });
    document.querySelectorAll('.reveal').forEach(element => observer.observe(element));
  }

  function photoStatus(message: string, error = false): void {
    const status = document.querySelector<HTMLElement>('[data-photos-status]');
    if (!status) return;
    status.textContent = message;
    status.classList.toggle('is-error', error);
  }

  function enablePhotoButtons(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-action="photos-picker"], [data-action="photos-poll"]')
      .forEach(button => { button.disabled = !photos?.connected; });
  }

  function showPhotoResults(): void {
    const target = document.querySelector<HTMLElement>('[data-photo-results]');
    if (!target || !photos) return;
    if (!photos.items.length) {
      target.innerHTML = '<p>No se recuperaron imágenes. Repite el selector y asegúrate de pulsar “Listo” en Google.</p>';
      return;
    }
    target.innerHTML = `
      <div class="results-heading"><h2>${photos.items.length} ${photos.items.length === 1 ? 'foto lista' : 'fotos listas'}</h2>
        <button type="button" class="button button--outline" data-action="metadata-download">Descargar metadatos JSON</button>
      </div>
      <div class="photo-grid">${photos.items.map(item => `
        <article>
          <img src="${item.baseUrl}=w420-h420-c" alt="${escapeHtml(item.filename)}" loading="lazy">
          <h3>${escapeHtml(item.filename)}</h3>
          <p>${escapeHtml(item.mimeType)}${item.createTime ? ` · ${item.createTime.slice(0, 10)}` : ''}</p>
          <button type="button" data-action="photo-download" data-photo-id="${escapeHtml(item.id)}">Descargar archivo ↓</button>
        </article>`).join('')}</div>`;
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
      dialog.addEventListener('close', () => urls.forEach(url => URL.revokeObjectURL(url)), { once: true });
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
      } else if (action === 'photos-connect' && photos) {
        button.disabled = true;
        photoStatus('Abriendo autorización segura…');
        await photos.connect();
        photoStatus('Conectado. El token temporal solo vive en esta pestaña.');
        enablePhotoButtons();
      } else if (action === 'photos-picker' && photos) {
        await photos.openPicker();
        photoStatus('Selector abierto. Elige tus fotos allí y después pulsa “Recuperar selección”.');
      } else if (action === 'photos-poll' && photos) {
        button.disabled = true;
        photoStatus('Consultando a Google…');
        await photos.pollPicker(attempt => photoStatus(`Comprobando selección… (${attempt}/90)`));
        showPhotoResults();
        photoStatus(`${photos.items.length} elementos recuperados. Las URLs son temporales.`);
      } else if (action === 'metadata-download' && photos) {
        photos.downloadMetadata();
      } else if (action === 'photo-download' && photos) {
        const item = photos.items.find(photo => photo.id === button.dataset.photoId);
        if (item) {
          button.disabled = true;
          await photos.download(item);
          toast(`${item.filename} descargado.`);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Ocurrió un error inesperado.';
      route === 'admin' ? photoStatus(message, true) : toast(message);
    } finally {
      if (action === 'photos-connect' && photos) {
        button.disabled = photos.connected;
        enablePhotoButtons();
      }
      if (action === 'photos-poll' && photos) button.disabled = false;
      if (action === 'photo-download') button.disabled = false;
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
  window.addEventListener('hashchange', renderRoute);
  window.addEventListener('beforeunload', () => { void photos?.disconnect(); });
  renderRoute();
}

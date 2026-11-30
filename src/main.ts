import './styles.css';
import { chapters, memories, site } from './data/memories';
import type { Memory } from './data/memories';
import { LifeAudio } from './music';
import { daysTogether, escapeHtml, formatDate, memoryUrl } from './utils';
import { GooglePhotosPicker, isGoogleClientId } from './googlePhotos';
import { generateCarousel } from './carousel';

const appElement = document.querySelector<HTMLDivElement>('#app');
if (!appElement) throw new Error('No se encontró el contenedor de la aplicación.');
const app: HTMLDivElement = appElement;
{
  const audio = new LifeAudio();
  let clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? '';
  let photos: GooglePhotosPicker | null = null;
  let connecting = false;
  let creatingSession = false;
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
          <span class="memory-card__arrow" aria-hidden="true">✳</span>
        </div>
      </a>`;
  }

  function chrome(content: string, current: 'home' | 'memory' | 'admin' = 'home'): string {
    return `
      <header class="site-header">
        <a class="wordmark" href="#top" aria-label="${site.title}, inicio">
          <strong>IT’S MY LIFE<span class="brand-star" aria-hidden="true">★</span></strong><span>${site.names} <b class="wordmark__edition">/ ED. 001</b></span>
        </a>
        <nav aria-label="Navegación principal">
          <a href="#timeline" ${current === 'home' ? '' : 'data-home-link'}>Archivo</a>
          <a href="#chapters" ${current === 'home' ? '' : 'data-home-link'}>Capítulos</a>
          <a href="#admin" class="nav-admin">Backstage</a>
        </nav>
        <button class="sound-toggle" data-action="sound" type="button" aria-pressed="${audio.isPlaying}">
          <span class="sound-bars" aria-hidden="true"><i></i><i></i><i></i></span>
          <span data-sound-label>${audio.isPlaying ? 'Pausar' : 'Sonido'}</span>
        </button>
      </header>
      <main id="main">${content}</main>
      <footer class="site-footer">
        <a class="wordmark" href="#top"><strong>IT’S MY LIFE<span class="brand-star" aria-hidden="true">★</span></strong><span>Una historia, todavía escribiéndose.</span></a>
        <p>© ${new Date().getFullYear()} ${site.names}<br><span>Archivo de demostración · Fotos e historias de muestra.</span></p>
        <a href="#admin">Entrar al backstage</a>
      </footer>`;
  }

  function homeView(): void {
    app.innerHTML = chrome(`
      <section id="top" class="hero">
        <div class="hero__art" aria-hidden="true"></div>
        <div class="hero-poster" aria-hidden="true">
          <span class="poster-top">ALV + SOFÍA / LIVE FOREVER</span>
          <div class="vinyl"><div class="vinyl-label"><span>IT’S MY LIFE</span><b>A + S</b><small>33⅓ RPM / SIDE A</small></div></div>
          <span class="poster-lightning">ϟ</span>
          <span class="poster-sticker">MUCHO RUIDO.<br>MUCHA VIDA.</span>
          <span class="poster-bottom">NUESTRA HISTORIA<br><strong>SIN BAJAR EL VOLUMEN.</strong></span>
        </div>
        <div class="hero__copy reveal">
          <p class="eyebrow">Amor, carretera & rock n’ roll</p>
          <h1>IT’S <em>MY</em><br><span class="hero-life">LIFE<span class="title-star" aria-hidden="true">★</span></span></h1>
          <div class="hero__bottom">
            <p>${site.intro}</p>
            <div class="hero-actions"><a class="button" href="#timeline">Explorar el archivo</a><a class="hero-backstage" href="#admin">Conectar mis fotos</a></div>
          </div>
        </div>
        <p class="hero__side">Una vida. Nuestro propio soundtrack.</p>
        <p class="hero-footnote">${site.names} <span>★</span> Contenido de muestra</p>
      </section>
      <div class="marquee" aria-hidden="true"><div>LONG LIVE THE MEMORIES ★ AMOR SIN GUION ★ ROCK N’ ROLL PARA DOS ★ &nbsp; LONG LIVE THE MEMORIES ★ AMOR SIN GUION ★ ROCK N’ ROLL PARA DOS ★ &nbsp;</div></div>
      <section class="manifesto section-pad reveal">
        <p class="section-kicker">01 / MANIFIESTO</p>
        <h2>NO NECESITAMOS<br><span>UNA VIDA PERFECTA.</span><br>SÍ UNA QUE SEA NUESTRA.</h2>
        <p>Esto empezó con una foto. Después vino otra, y otra. Sin saberlo, estábamos construyendo un lugar al que volver.</p>
      </section>
      <section class="counter-block reveal" aria-label="Días juntos">
        <p>Desde la primera memoria de muestra</p>
        <strong data-counter="${daysTogether(memories)}">${daysTogether(memories).toLocaleString('es')}</strong>
        <span>días eligiéndonos</span>
      </section>
      <section id="timeline" class="archive section-pad">
        <div class="section-heading reveal">
          <p class="section-kicker">02 / TIMELINE</p>
          <h2>NUESTRO<br>GREATEST HITS<span>.</span></h2>
          <p>Una selección de momentos que no quieren quedarse quietos.</p>
        </div>
        <div class="timeline-list">
          ${memories.map((memory, index) => `
            <article class="timeline-row reveal">
              <div class="timeline-date"><span>${memory.date.slice(0, 4)}</span><time datetime="${memory.date}">${formatDate(memory.date, 'short')}</time></div>
              <a href="#memory/${memory.id}" class="timeline-photo"><img src="${memory.image}" alt="${escapeHtml(memory.alt)}" loading="lazy"></a>
              <div class="timeline-copy"><p class="eyebrow">${chapters.find(chapter => chapter.id === memory.chapter)?.title}</p><h3>${escapeHtml(memory.title)}</h3><p>${escapeHtml(memory.caption)}</p><a href="#memory/${memory.id}">Abrir memoria</a></div>
              <span class="timeline-number">${String(index + 1).padStart(2, '0')}</span>
            </article>`).join('')}
        </div>
      </section>
      <section class="mosaic section-pad">
        <div class="section-heading reveal">
          <p class="section-kicker">03 / FRAGMENTOS</p>
          <h2>EL LADO B.<br>LO QUE NOS HACE<span>.</span></h2>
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
              <ul>${chapterMemories.map(memory => `<li><a href="#memory/${memory.id}">${memory.title}</a></li>`).join('')}</ul>
            </article>`;
          }).join('')}
        </div>
      </section>
      <section class="ending section-pad reveal">
        <p class="eyebrow">TO BE CONTINUED…</p>
        <h2>LA MEJOR PARTE<br>TODAVÍA NO<br><em>HA PASADO.</em></h2>
        <a href="#admin">Añadir nuevas fotos</a>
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
            <button class="button button--outline" type="button" data-action="carousel" data-memory="${memory.id}">Crear carrusel 4:5</button>
            <button class="button button--text" type="button" data-action="share" data-url="${memoryUrl(memory)}">Copiar enlace</button>
          </div>
          <p class="demo-note">✳ Esta memoria contiene datos demostrativos y forma parte del archivo de muestra.</p>
        </div>
        <a class="next-memory" href="#memory/${next.id}"><span>Siguiente memoria</span><strong>${escapeHtml(next.title)}</strong></a>
      </article>
    `, 'memory');
    setPageMeta(`${memory.title} — ${site.title}`, memory.caption);
  }

  function adminView(): void {
    app.innerHTML = chrome(`
      <section class="admin section-pad">
        <div class="admin-intro">
          <p class="section-kicker">BACKSTAGE / TU ARCHIVO PERSONAL</p>
          <h1>Tus fotos.<br><span>Tu lado más real.</span></h1>
          <p>Trae esos momentos que merecen un bis. Conecta Google Photos, elige tus fotos y videos y descarga lo que quieras conservar.</p>
        </div>
        <div class="connection-bar"><span data-connection-state>Sin conectar</span><button class="button button--text" data-action="photos-disconnect" hidden>Desconectar Google</button></div>
        <details class="connection-settings" ${isGoogleClientId(clientId) ? '' : 'open'}>
          <summary>Configurar la conexión con Google</summary>
          <p>Usa un Client ID de tipo «Aplicación web». Autoriza este origen en Google Cloud:</p>
          <code class="origin-value">${escapeHtml(location.origin)}</code>
          <form data-google-config>
            <label for="google-client-id">Client ID público de Google</label>
            <div class="config-input-row"><input id="google-client-id" name="clientId" type="text" value="${escapeHtml(clientId)}" placeholder="123456789-….apps.googleusercontent.com" required autocomplete="off" spellcheck="false"><button class="button" type="submit">Guardar y preparar</button></div>
          </form>
          <p>Esta configuración dura hasta cerrar o recargar la pestaña. Habilita Google Photos Picker API y añade tu cuenta como usuario de prueba si tu proyecto está en pruebas.</p>
          <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">Abrir configuración de Google Cloud</a>
        </details>
        <div class="admin-grid">
          <div class="admin-step"><span>01 / ACCESO</span><div><h2>Conecta tu cuenta</h2><p>Autoriza el acceso desde la ventana oficial de Google. Tú decides qué compartir.</p><button class="button" data-action="photos-connect" disabled>Conectar Google Photos</button></div></div>
          <div class="admin-step"><span>02 / SELECCIÓN</span><div><h2>Elige tus momentos</h2><p>Crea una selección y abre el enlace de Google para elegir hasta 50 fotos o videos.</p><button class="button button--outline" data-action="photos-picker" disabled>Crear selección</button><a class="button picker-link" data-picker-link target="_blank" rel="noopener noreferrer" hidden>Abrir selector de Google</a></div></div>
          <div class="admin-step"><span>03 / RECUERDOS</span><div><h2>Trae el lado B</h2><p>Después de pulsar «Listo» en Google, recupera tus archivos aquí.</p><button class="button button--outline" data-action="photos-poll" disabled>Recuperar selección</button></div></div>
        </div>
        <p class="admin-status" role="status" aria-live="polite" data-photos-status>${isGoogleClientId(clientId) ? 'Preparando conexión con Google…' : 'Introduce tu Client ID público para preparar la conexión.'}</p>
        <section class="photo-results" aria-live="polite" data-photo-results></section>
        <div class="privacy-card"><span aria-hidden="true">✳</span><div><h2>Tus recuerdos se quedan contigo.</h2><p>Solo accedemos a los archivos que selecciones. La autorización es temporal, no guardamos tus fotos en un servidor y puedes desconectar cuando quieras.</p></div></div>
      </section>
    `, 'admin');
    setPageMeta(`Backstage — ${site.title}`, 'Conecta Google Photos y selecciona tus recuerdos.');
    if (photos?.ready) {
      enablePhotoButtons();
      photoStatus(photos.connected ? 'Google conectado. Crea o recupera tu selección.' : 'Todo listo para conectar Google Photos.');
      if (photos.items.length) void showPhotoResults();
    } else if (isGoogleClientId(clientId)) void preparePhotos();
  }

  async function preparePhotos(): Promise<void> {
    const current = photos ?? new GooglePhotosPicker(clientId);
    photos = current;
    try {
      await current.prepare();
      if (photos !== current) return;
      current.onChange.addEventListener('change', () => {
        if (photos !== current) return;
        enablePhotoButtons();
        if (!current.connected) {
          document.querySelector('[data-photo-results]')?.replaceChildren();
          if (!connecting) photoStatus('Sin conexión activa. Conecta Google Photos para continuar.');
        }
      }, { once: false });
      photoStatus('Todo listo. Pulsa «Conectar Google Photos».');
      enablePhotoButtons();
    } catch (error) {
      photoStatus(error instanceof Error ? error.message : 'No se pudo preparar Google.', true);
    }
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
    const connected = Boolean(photos?.connected);
    const setDisabled = (action: string, disabled: boolean) => {
      const button = document.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
      if (button) button.disabled = disabled;
    };
    setDisabled('photos-connect', !photos?.ready || connecting || connected);
    setDisabled('photos-picker', !connected || creatingSession || Boolean(photos?.isPolling));
    setDisabled('photos-poll', !connected || !photos?.hasSession || creatingSession || Boolean(photos?.isPolling));
    const disconnect = document.querySelector<HTMLButtonElement>('[data-action="photos-disconnect"]');
    if (disconnect) disconnect.hidden = !connected && !connecting;
    const state = document.querySelector('[data-connection-state]');
    if (state) state.textContent = connected ? 'Google conectado' : connecting ? 'Conectando…' : 'Sin conectar';
    const link = document.querySelector<HTMLAnchorElement>('[data-picker-link]');
    if (link) {
      link.hidden = !connected || !photos?.pickerUrl;
      if (photos?.pickerUrl) link.href = photos.pickerUrl;
      else link.removeAttribute('href');
    }
  }

  async function showPhotoResults(): Promise<void> {
    const target = document.querySelector<HTMLElement>('[data-photo-results]');
    const current = photos;
    if (!target || !current) return;
    current.releasePreviews();
    if (!current.items.length) {
      target.innerHTML = '<p>No se recuperaron archivos. Repite el selector y asegúrate de pulsar «Listo» en Google.</p>';
      return;
    }
    target.innerHTML = `
      <div class="results-heading"><h2>${current.items.length} recuerdos listos</h2>
        <button type="button" class="button button--outline" data-action="metadata-download">Descargar metadatos JSON</button>
      </div>
      <div class="photo-grid">${current.items.map((item, index) => `
        <article>
          <div class="photo-preview" data-preview="${index}"><span>Cargando vista previa…</span></div>
          <h3>${escapeHtml(item.filename)}</h3>
          <p>${escapeHtml(item.mimeType)}${item.createTime ? ` · ${escapeHtml(item.createTime.slice(0, 10))}` : ''}</p>
          <button type="button" data-action="photo-download" data-photo-id="${escapeHtml(item.id)}">Descargar archivo</button>
        </article>`).join('')}</div>`;
    await Promise.all(current.items.map(async (item, index) => {
      const preview = target.querySelector<HTMLElement>(`[data-preview="${index}"]`);
      if (!preview) return;
      try {
        const url = await current.thumbnail(item);
        if (!target.isConnected || photos !== current || !current.connected) { URL.revokeObjectURL(url); return; }
        const image = document.createElement('img');
        image.src = url;
        image.alt = item.filename;
        preview.replaceChildren(image);
      } catch { preview.textContent = 'Vista previa no disponible. Puedes intentar descargar el archivo.'; }
    }));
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
      } else if (action === 'photos-connect' && photos) {
        connecting = true;
        enablePhotoButtons();
        photoStatus('Abriendo autorización segura…');
        await photos.connect();
        photoStatus('Conectado. El token temporal solo vive en esta pestaña.');
        enablePhotoButtons();
      } else if (action === 'photos-disconnect' && photos) {
        photos.disconnect();
        photoStatus('Google desconectado. Se eliminaron los archivos de esta vista.');
      } else if (action === 'photos-picker' && photos) {
        creatingSession = true;
        enablePhotoButtons();
        await photos.openPicker();
        enablePhotoButtons();
        photoStatus('Selección creada. Pulsa «Abrir selector de Google» y elige tus recuerdos.');
        document.querySelector<HTMLAnchorElement>('[data-picker-link]')?.focus();
      } else if (action === 'photos-poll' && photos) {
        button.disabled = true;
        photoStatus('Consultando a Google…');
        await photos.pollPicker(attempt => photoStatus(`Esperando a que confirmes la selección en Google… consulta ${attempt}`));
        void showPhotoResults();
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
      if (action === 'photos-connect') connecting = false;
      if (action === 'photos-picker') creatingSession = false;
      enablePhotoButtons();
      if (action === 'photo-download') button.disabled = false;
    }
  });

  app.addEventListener('submit', async event => {
    const form = event.target as HTMLFormElement;
    if (!form.matches('[data-google-config]')) return;
    event.preventDefault();
    const value = String(new FormData(form).get('clientId') ?? '').trim();
    if (!isGoogleClientId(value)) { photoStatus('El Client ID debe ser de tipo web y terminar en .apps.googleusercontent.com.', true); return; }
    photos?.disconnect();
    photos = null;
    clientId = value;
    photoStatus('Preparando conexión con Google…');
    enablePhotoButtons();
    await preparePhotos();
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
  window.addEventListener('pagehide', () => photos?.disconnect());
  renderRoute();
}

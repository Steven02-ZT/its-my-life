import type { Memory } from './data/memories';
import type { Edition } from './editions';
import { escapeHtml, formatDate } from './utils';

const pad = (value: number) => String(value).padStart(2, '0');
const img = (memory: Memory, extra = '', eager = false) =>
  `<img src="${escapeHtml(memory.image)}" alt="${escapeHtml(memory.alt)}" ${eager ? '' : 'loading="lazy"'} decoding="async"${
    memory.width && memory.height ? ` width="${memory.width}" height="${memory.height}"` : ''}${extra}>`;
/**
 * Like img(), but a video plays itself in place: muted, looping, only while on
 * screen (see mountClips). It loads nothing until it is about to be seen.
 */
const media = (memory: Memory, extra = '') => memory.video
  ? `<video data-clip src="${escapeHtml(memory.video)}"${memory.image.startsWith('data:') ? '' : ` poster="${escapeHtml(memory.image)}"`
    } muted playsinline loop preload="none" disablepictureinpicture aria-label="${escapeHtml(memory.alt)}"${
    memory.width && memory.height ? ` width="${memory.width}" height="${memory.height}"` : ''}${extra}></video>`
  : img(memory, extra);

/** "3 fotos", "1 video · 4 fotos"… */
export function mediaCount(items: Pick<Memory, 'video'>[]): string {
  const videos = items.filter(item => item.video).length, photos = items.length - videos;
  return [
    videos ? `${videos} ${videos === 1 ? 'video' : 'videos'}` : '',
    photos || !videos ? `${photos} ${photos === 1 ? 'foto' : 'fotos'}` : '',
  ].filter(Boolean).join(' · ');
}

function meta(edition: Edition): string {
  return [edition.label, edition.location, mediaCount(edition.items)]
    .filter(Boolean).map(escapeHtml).join(' <i aria-hidden="true">/</i> ');
}

function head(edition: Edition, variant = ''): string {
  const title = escapeHtml(edition.title);
  return `<header class="ed-head ${variant}">
    <p class="ed-num" aria-hidden="true">Nº${pad(edition.number)}</p>
    <div class="ed-head__copy">
      <p class="label ed-kicker"><span>${escapeHtml(edition.kicker)}</span></p>
      <h2 class="ed-title glitch" data-text="${title}">${title}</h2>
      ${edition.text ? `<p class="ed-dek">${escapeHtml(edition.text)}</p>` : ''}
      <p class="label ed-meta">${meta(edition)}</p>
    </div>
  </header>`;
}

function tile(memory: Memory, index: number): string {
  return `<a class="tile reveal" href="#memory/${memory.id}" style="--i:${index % 6}">
    ${media(memory)}
    <span class="tile__no" aria-hidden="true">${pad(index + 1)}</span>
    ${memory.video ? `<span class="tile__play label"><b aria-hidden="true">▶</b> ${clock(memory.duration)}<span class="sr-only"> de video</span></span>` : ''}
    <span class="tile__copy"><time class="label" datetime="${memory.date}">${formatDate(memory.date, 'short')}</time>
      <strong>${escapeHtml(memory.title)}</strong></span>
  </a>`;
}

function portada(edition: Edition): string {
  const [lead, ...rest] = edition.items;
  const title = escapeHtml(edition.title);
  return `<div class="cover-story">
      <a class="cover-story__photo" href="#memory/${lead.id}" aria-label="Ver ${escapeHtml(lead.title)}">${media(lead)}</a>
      <p class="cover-story__title" aria-hidden="true">${title}</p>
      <div class="cover-story__aside reveal">
        <p class="ed-num">Nº${pad(edition.number)}</p>
        <p class="label ed-kicker"><span>${escapeHtml(edition.kicker)}</span></p>
        <h2 class="ed-title glitch" data-text="${title}">${title}</h2>
        ${edition.text ? `<p class="ed-dek">${escapeHtml(edition.text)}</p>` : ''}
        <p class="label ed-meta">${meta(edition)}</p>
      </div>
    </div>
    ${rest.length ? `<div class="contact-strip" role="list">${rest.slice(0, 11).map((memory, index) => `
      <a role="listitem" class="contact-strip__frame" href="#memory/${memory.id}">${img(memory)}<span class="label">${pad(index + 2)}A</span></a>`).join('')}
      ${rest.length > 11 ? `<a role="listitem" class="contact-strip__more" href="#album"><strong>+${rest.length - 11}</strong><span class="label">Ver álbum</span></a>` : ''}
    </div>` : ''}`;
}

function mosaico(edition: Edition): string {
  return `${head(edition, 'ed-head--split')}
    <div class="mosaic" data-count="${Math.min(edition.items.length, 7)}">${edition.items.map(tile).join('')}</div>`;
}

function gira(edition: Edition): string {
  return `<div class="tour">
    ${head(edition, 'ed-head--stack')}
    <div class="carousel" data-carousel>
      <div class="carousel__track" tabindex="0" aria-label="Fotos de ${escapeHtml(edition.title)}, desliza horizontalmente">
        ${edition.items.map((memory, index) => `<figure class="carousel__slide">
          <a href="#memory/${memory.id}" draggable="false">${media(memory, ' draggable="false"')}</a>
          <figcaption><span class="label">${pad(index + 1)} — ${formatDate(memory.date, 'short')}</span>${escapeHtml(memory.title)}</figcaption>
        </figure>`).join('')}
      </div>
      <div class="carousel__ui">
        <button class="round-btn" type="button" data-carousel-prev aria-label="Foto anterior">←</button>
        <span class="label carousel__count" data-carousel-count>01 / ${pad(edition.items.length)}</span>
        <span class="carousel__bar" aria-hidden="true"><i data-carousel-bar></i></span>
        <button class="round-btn" type="button" data-carousel-next aria-label="Foto siguiente">→</button>
      </div>
    </div>
  </div>`;
}

function desintegracion(edition: Edition): string {
  const [first] = edition.items;
  const frames = edition.items.map(memory => ({ src: memory.image, alt: memory.alt, id: memory.id, title: memory.title }));
  return `${head(edition, 'ed-head--split')}
    <div class="shatter" data-shatter data-frames="${escapeHtml(JSON.stringify(frames))}">
      <a class="shatter__stage" href="#memory/${first.id}" data-shatter-link>
        <img class="shatter__base" src="${escapeHtml(first.image)}" alt="${escapeHtml(first.alt)}" decoding="async" loading="lazy">
        <span class="shatter__layer" aria-hidden="true"></span>
      </a>
      <div class="shatter__ui">
        <p class="label"><span data-shatter-count>01</span> / ${pad(frames.length)} — <span data-shatter-title>${escapeHtml(first.title)}</span></p>
        ${frames.length > 1 ? '<button class="button button--accent" type="button" data-shatter-next>Romper <span aria-hidden="true">↯</span></button>' : ''}
      </div>
      ${frames.length > 1 ? `<div class="shatter__thumbs">${edition.items.map((memory, index) => `
        <button type="button" data-shatter-go="${index}" aria-label="Mostrar ${escapeHtml(memory.title)}"${index === 0 ? ' aria-current="true"' : ''}>${img(memory)}</button>`).join('')}</div>` : ''}
    </div>`;
}

/** Cell sizes for the background wall, repeated in order: [columns, rows]. */
const wallSpans = [[2, 2], [1, 1], [1, 2], [1, 1], [1, 1], [2, 1], [1, 1], [1, 2], [2, 2], [1, 1], [1, 1], [1, 1], [2, 1], [1, 1]] as const;

function muro(edition: Edition): string {
  const items = edition.items;
  // Always more tiles than the wall can show, repeating photos if needed, so it never has holes.
  const count = Math.max(36, Math.min(items.length, 48));
  const tiles = Array.from({ length: count }, (_, index) => items[index % items.length]);
  const title = escapeHtml(edition.title);
  return `<div class="wall">
      <div class="wall__grid" aria-hidden="true">${tiles.map((memory, index) => {
        const [columns, rows] = wallSpans[index % wallSpans.length];
        return `<a class="wall__tile" href="#memory/${memory.id}" tabindex="-1" style="--c:${columns};--r:${rows};--d:${(index % 9) * 60}ms">${img(memory)}</a>`;
      }).join('')}</div>
      <div class="wall__shade" aria-hidden="true"></div>
      <div class="wall__copy reveal">
        <p class="ed-num">Nº${pad(edition.number)}</p>
        <h2 class="wall__title glitch" data-text="${title}">${title}</h2>
        ${edition.text ? `<p class="wall__dek">${escapeHtml(edition.text)}</p>` : ''}
        <a class="button" href="#memory/${items[0].id}">Ver las ${items.length} ${items.length === 1 ? 'foto' : 'fotos'} <span aria-hidden="true">→</span></a>
      </div>
      <div class="wall__side reveal">
        <p class="wall__kicker">${escapeHtml(edition.kicker)}</p>
        <span class="wall__line" aria-hidden="true"><i></i></span>
        <p class="label ed-meta">${meta(edition)}</p>
      </div>
    </div>`;
}

export const clock = (seconds = 0) => `${Math.floor(seconds / 60)}:${pad(Math.floor(seconds % 60))}`;

const icons = {
  play: '<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  muted: '<svg class="i-muted" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  sound: '<svg class="i-sound" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
};

/**
 * A video with its own controls and caption ("pie de nota"). effects.ts plays it
 * muted when it scrolls into view and pauses it when it leaves.
 */
/** Without a real poster the browser shows the video's own first frame. */
const posterAttr = (memory: Memory) => memory.image.startsWith('data:') ? '' : ` poster="${escapeHtml(memory.image)}"`;

function player(memory: Memory, index: number, total: number, variant: 'cine' | 'reel'): string {
  const title = escapeHtml(memory.title);
  return `<figure class="player player--${variant}" data-player>
      <div class="player__screen">
        <video src="${escapeHtml(memory.video!)}"${posterAttr(memory)} muted playsinline loop preload="metadata"${
          memory.width && memory.height ? ` width="${memory.width}" height="${memory.height}"` : ''} aria-label="${title}"></video>
        <button class="player__big" type="button" data-player-toggle tabindex="-1" aria-hidden="true">${icons.play}</button>
      </div>
      <div class="player__bar">
        <button class="player__btn" type="button" data-player-toggle aria-label="Reproducir o pausar">${icons.play}${icons.pause}</button>
        <input class="player__seek" type="range" min="0" max="1000" step="1" value="0" data-player-seek aria-label="Avance de ${title}">
        <span class="player__time label" data-player-time>0:00 / ${clock(memory.duration)}</span>
        <button class="player__btn" type="button" data-player-mute aria-pressed="false" aria-label="Activar sonido">${icons.muted}${icons.sound}</button>
        <button class="player__btn" type="button" data-player-full aria-label="Pantalla completa">${icons.full}</button>
      </div>
      <figcaption class="player__caption">
        <span class="label">${pad(index + 1)} / ${pad(total)} — ${formatDate(memory.date, 'short')}</span>
        <span class="player__note" data-player-note>${title}</span>
      </figcaption>
    </figure>`;
}

/** Photos that travel with videos, as a strip of frames under the players. */
function photoStrip(photos: Memory[]): string {
  return photos.length ? `<div class="contact-strip contact-strip--after" role="list">${photos.slice(0, 12).map((memory, index) => `
      <a role="listitem" class="contact-strip__frame" href="#memory/${memory.id}">${img(memory)}<span class="label">${pad(index + 1)}F</span></a>`).join('')}
      ${photos.length > 12 ? `<a role="listitem" class="contact-strip__more" href="#album"><strong>+${photos.length - 12}</strong><span class="label">Ver álbum</span></a>` : ''}
    </div>` : '';
}

function cine(edition: Edition): string {
  const videos = edition.items.filter(item => item.video), photos = edition.items.filter(item => !item.video);
  if (!videos.length) return mosaico(edition);
  const list = videos.map(memory => ({ src: memory.video, poster: memory.image.startsWith('data:') ? '' : memory.image, title: memory.title, duration: clock(memory.duration), date: formatDate(memory.date, 'short') }));
  return `${head(edition, 'ed-head--split')}
    <div class="cine${videos.length > 1 ? ' cine--list' : ''}" data-cine data-videos="${escapeHtml(JSON.stringify(list))}">
      ${player(videos[0], 0, videos.length, 'cine')}
      ${videos.length > 1 ? `<ol class="cine__list" aria-label="Videos de ${escapeHtml(edition.title)}">${videos.map((memory, index) => `<li>
        <button type="button" data-cine-go="${index}"${index === 0 ? ' aria-current="true"' : ''}>
          <span class="cine__thumb"><img src="${escapeHtml(memory.image)}" alt="" loading="lazy"><i>${clock(memory.duration)}</i></span>
          <span class="label">${pad(index + 1)}</span><strong>${escapeHtml(memory.title)}</strong>
        </button></li>`).join('')}</ol>` : ''}
    </div>
    ${photoStrip(photos)}`;
}

function reels(edition: Edition): string {
  const videos = edition.items.filter(item => item.video), photos = edition.items.filter(item => !item.video);
  if (!videos.length) return gira(edition);
  return `${head(edition, 'ed-head--stack')}
    <div class="reels" tabindex="0" aria-label="Videos de ${escapeHtml(edition.title)}, desliza horizontalmente">
      ${videos.map((memory, index) => player(memory, index, videos.length, 'reel')).join('')}
    </div>
    ${photoStrip(photos)}`;
}

const renderers = { portada, mosaico, gira, desintegracion, muro, cine, reels } as const;

export function editionSection(edition: Edition): string {
  const fx = edition.filter ? ` has-fx" style="--filter: ${escapeHtml(edition.filter)}` : '';
  return `<section class="ed ed--${edition.template}${fx}" id="${edition.id}" data-palette="${edition.palette}" aria-label="${escapeHtml(edition.title)}">
    ${renderers[edition.template](edition)}
  </section>`;
}

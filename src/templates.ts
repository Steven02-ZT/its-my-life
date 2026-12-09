import type { Memory } from './data/memories';
import { seededRandom, type Edition } from './editions';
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
  ? `<video data-clip src="${escapeHtml(memory.clip ?? memory.video)}"${memory.image.startsWith('data:') ? '' : ` poster="${escapeHtml(memory.image)}"`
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

/** "Ver las 5 fotos", "Ver los 3 videos", "Ver todo (2 videos · 3 fotos)". */
function seeAll(items: Memory[]): string {
  const videos = items.filter(item => item.video).length;
  if (!videos) return `Ver las ${items.length} ${items.length === 1 ? 'foto' : 'fotos'}`;
  if (videos === items.length) return `Ver ${videos === 1 ? 'el video' : `los ${videos} videos`}`;
  return `Ver todo (${mediaCount(items)})`;
}

/** Link to the album when a layout only has room for the first `shown` items. */
const more = (items: Memory[], shown: number, className: string) => items.length > shown
  ? `<a class="${className}" href="#album"><strong>+${items.length - shown}</strong><span class="label">Ver álbum</span></a>` : '';

/** Night drive: the page scroll moves the camera down a road lined with the photos. */
function carretera(edition: Edition): string {
  const items = edition.items.slice(0, 16), title = escapeHtml(edition.title);
  return `<div class="road" data-road style="--signs:${items.length}">
    <div class="road__stage">
      <div class="road__sky" aria-hidden="true"><i></i></div>
      <div class="road__world" data-road-world>
        <div class="road__floor" aria-hidden="true"></div>
        ${items.map((memory, index) => `<a class="road__sign" href="#memory/${memory.id}" data-road-sign
          style="--side:${index % 2 ? 1 : -1};--z:${-(index + 1) * 900}px">${media(memory)}
          <span class="road__plate"><strong>${escapeHtml(memory.title)}</strong><span class="label">${
            memory.video ? `▶ ${clock(memory.duration)}` : formatDate(memory.date, 'short')}</span></span></a>`).join('')}
        <div class="road__end" data-road-end style="--z:${-(items.length + 1) * 900}px">
          <p class="label">Nº${pad(edition.number)} · Kilómetro final</p>
          <h2 class="ed-title">${title}</h2>
          ${edition.text ? `<p class="ed-dek">${escapeHtml(edition.text)}</p>` : ''}
          <p class="label ed-meta">${meta(edition)}</p>
        </div>
      </div>
      <div class="road__start" data-road-start>
        <p class="ed-num" aria-hidden="true">Nº${pad(edition.number)}</p>
        <p class="label ed-kicker"><span>${escapeHtml(edition.kicker)}</span></p>
        <p class="road__title" aria-hidden="true">${title}</p>
        <p class="label road__hint">Baja para manejar <span aria-hidden="true">↓</span></p>
      </div>
    </div>
    ${more(edition.items, items.length, 'road__more')}
  </div>`;
}

/** Raised fists and horns against the stage light, drawn from the section seed. */
function crowd(seed: number): string {
  const roll = seededRandom(seed ^ 0x9e3779b9);
  let people = '', arms = '';
  for (let x = -10; x < 1220; x += 30 + roll() * 22) {
    const head = 128 + roll() * 22, size = 17 + roll() * 7;
    people += `<ellipse cx="${x.toFixed(0)}" cy="${(head + size * 2.6).toFixed(0)}" rx="${(size * 2).toFixed(0)}" ry="${(size * 1.7).toFixed(0)}"/><circle cx="${x.toFixed(0)}" cy="${head.toFixed(0)}" r="${size.toFixed(0)}"/>`;
    if (roll() > .62) {
      const side = roll() > .5 ? 1 : -1, hx = x + side * (14 + roll() * 26), hy = 30 + roll() * 50, shoulder = head + size * 1.6;
      arms += `<path d="M${(x + side * size).toFixed(0)} ${shoulder.toFixed(0)}L${hx.toFixed(0)} ${hy.toFixed(0)}"/>`;
      if (roll() > .3) arms += `<path class="h" d="M${(hx - 5).toFixed(0)} ${hy.toFixed(0)}l-4 -22M${(hx + 5).toFixed(0)} ${hy.toFixed(0)}l4 -20"/><circle cx="${hx.toFixed(0)}" cy="${hy.toFixed(0)}" r="9"/>`;
      else arms += `<rect class="phone" x="${(hx - 5).toFixed(0)}" y="${(hy - 20).toFixed(0)}" width="10" height="17" rx="2"/>`;
    }
  }
  return `<svg class="sphere__crowd" viewBox="0 0 1200 210" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g>${people}</g><g class="sphere__arms">${arms}</g></svg>`;
}

/** A ball of photos hanging over the stage, with lights, haze, a crowd and a ring of lyrics. */
function esfera(edition: Edition): string {
  const items = edition.items, title = escapeHtml(edition.title);
  // Always enough tiles to cover the ball, repeating photos if needed.
  const count = Math.max(60, Math.min(items.length, 80));
  const tiles = Array.from({ length: count }, (_, index) => items[index % items.length]);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const ring = `IT’S MY LIFE ★ NOW OR NEVER ★ ${edition.title.toUpperCase()} ★ `;
  return `<div class="sphere" data-sphere>
    <p class="sphere__big" aria-hidden="true">${title}</p>
    <div class="sphere__beams" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <div class="sphere__scene" aria-hidden="true">
      <div class="sphere__ball" data-sphere-ball>${tiles.map((memory, index) => {
        const lat = Math.asin(1 - index / (count - 1) * 2) * 180 / Math.PI, lon = index * golden * 180 / Math.PI % 360;
        return `<a class="sphere__item" href="#memory/${memory.id}" tabindex="-1" draggable="false" style="--lon:${lon.toFixed(1)}deg;--lat:${lat.toFixed(1)}deg">${img(memory, ' draggable="false"')}</a>`;
      }).join('')}</div>
      <svg class="sphere__ring" viewBox="0 0 400 400"><defs><path id="ring-${edition.id}" d="M200 200m-180 0a180 180 0 1 1 360 0a180 180 0 1 1-360 0"/></defs>
        <text><textPath href="#ring-${edition.id}" textLength="1120">${escapeHtml(ring.repeat(Math.max(1, Math.round(60 / ring.length))))}</textPath></text></svg>
    </div>
    <div class="sphere__fog" aria-hidden="true"></div>
    ${crowd(edition.seed)}
    <div class="sphere__copy reveal">
      <p class="ed-num" aria-hidden="true">Nº${pad(edition.number)}</p>
      <p class="label ed-kicker"><span>${escapeHtml(edition.kicker)}</span></p>
      <h2 class="ed-title glitch" data-text="${title}">${title}</h2>
      ${edition.text ? `<p class="ed-dek">${escapeHtml(edition.text)}</p>` : ''}
      <p class="label ed-meta">${meta(edition)}</p>
      <a class="button" href="#memory/${items[0].id}">${seeAll(items)} <span aria-hidden="true">→</span></a>
    </div>
    <p class="label sphere__hint" aria-hidden="true">Arrastra para girarla</p>
  </div>`;
}

/** Spots for the polaroids, as percentages of the table: a loose grid with seeded jitter. */
export function dealPolaroids(count: number, seed: number, columns: number): { x: number; y: number; tilt: number }[] {
  const roll = seededRandom(seed), rows = Math.ceil(count / columns);
  return Array.from({ length: count }, (_, index) => {
    const column = index % columns, row = Math.floor(index / columns);
    return {
      x: (column + .5) / columns * 100 + (roll() * 10 - 5),
      y: (row + .5) / rows * 100 + (roll() * 8 - 4),
      tilt: roll() * 18 - 9,
    };
  });
}

function polaroids(edition: Edition): string {
  const items = edition.items.slice(0, 16), title = escapeHtml(edition.title);
  const spots = dealPolaroids(items.length, edition.seed, items.length > 9 ? 4 : 3);
  return `<div class="table" data-table data-seed="${edition.seed}">
    <div class="table__copy reveal">
      <p class="ed-num" aria-hidden="true">Nº${pad(edition.number)}</p>
      <p class="label ed-kicker"><span>${escapeHtml(edition.kicker)}</span></p>
      <h2 class="ed-title">${title}</h2>
      ${edition.text ? `<p class="ed-dek">${escapeHtml(edition.text)}</p>` : ''}
      <p class="label ed-meta">${meta(edition)}</p>
      <div class="table__actions">
        <button class="button button--small" type="button" data-table-shuffle><span aria-hidden="true">⚄</span> Remezclar</button>
        ${more(edition.items, items.length, 'table__more')}
      </div>
    </div>
    <div class="table__top" data-table-top style="--rows:${Math.ceil(items.length / (items.length > 9 ? 4 : 3))}">
      ${items.map((memory, index) => `<a class="polaroid" href="#memory/${memory.id}" draggable="false" data-polaroid
        style="--x:${spots[index].x.toFixed(1)};--y:${spots[index].y.toFixed(1)};--tilt:${spots[index].tilt.toFixed(1)}deg">
        ${media(memory, ' draggable="false"')}<span class="polaroid__note">${escapeHtml(memory.title)}</span>
        ${memory.video ? `<span class="polaroid__play label" aria-hidden="true">▶ ${clock(memory.duration)}</span>` : ''}</a>`).join('')}
    </div>
  </div>`;
}

/** Torn paper edge for a cut-out, as a clip-path polygon. */
function torn(roll: () => number): string {
  const points = Array.from({ length: 20 }, (_, index) => {
    const t = index / 20, edge = (1.5 + roll() * 3).toFixed(1), at = (value: number) => (value * 400).toFixed(1);
    return t < .25 ? `${at(t)}% ${edge}%` : t < .5 ? `${100 - Number(edge)}% ${at(t - .25)}%`
      : t < .75 ? `${(100 - Number(at(t - .5))).toFixed(1)}% ${100 - Number(edge)}%` : `${edge}% ${(100 - Number(at(t - .75))).toFixed(1)}%`;
  });
  return `polygon(${points.join(',')})`;
}

/** Photocopied fanzine: ransom-note title, torn cut-outs, tape and a typed quote. */
function zine(edition: Edition): string {
  const roll = seededRandom(edition.seed ^ 0x2545f491), items = edition.items.slice(0, 12);
  const words = edition.title.toUpperCase().split(/\s+/).filter(Boolean).map(word => `<span class="zine__word">${[...word].map(letter =>
    `<span style="--r:${(roll() * 14 - 7).toFixed(1)}deg" data-f="${Math.floor(roll() * 4)}">${escapeHtml(letter)}</span>`).join('')}</span>`).join(' ');
  const sizes = ['l', 'm', 's', 'm', 'l', 's'];
  const quote = edition.text || 'No quiero vivir para siempre… solo quiero vivir mientras estoy vivo.';
  const cuts = items.map((memory, index) => `<a class="zine__cut zine__cut--${sizes[(index + Math.floor(roll() * 3)) % sizes.length]}" href="#memory/${memory.id}"
      style="--r:${(roll() * 10 - 5).toFixed(1)}deg;--dy:${(roll() * 3 - 1).toFixed(2)}rem">
      <span class="zine__paper" style="clip-path:${torn(roll)}">${media(memory)}</span><span class="zine__tape" aria-hidden="true" style="--t:${(roll() * 16 - 8).toFixed(0)}deg"></span>
      ${index % 2 ? `<span class="zine__caption">${escapeHtml(memory.title.toUpperCase())}!!</span>` : ''}</a>`);
  // The typed quote goes in among the photos, after the second cut.
  cuts.splice(Math.min(2, cuts.length), 0, `<p class="zine__scrawl">${escapeHtml(quote)}</p>`);
  return `<div class="zine">
    <div class="zine__top">
      <p class="zine__num">Nº${pad(edition.number)} · ${escapeHtml(edition.kicker)}</p>
      <h2 class="zine__title" aria-label="${escapeHtml(edition.title)}"><span aria-hidden="true">${words}</span></h2>
      <p class="zine__meta">${meta(edition)}</p>
    </div>
    <div class="zine__collage">${cuts.join('')}${more(edition.items, items.length, 'zine__more')}</div>
  </div>`;
}

const posterLines = ['Entrada libre', 'Sold out', 'Una noche nada más', 'Ahora o nunca', 'Fecha extra', 'Sin reembolsos', 'Todas las edades'];

/** Gig posters pasted on a brick wall, one per photo. */
function posters(edition: Edition): string {
  const roll = seededRandom(edition.seed ^ 0x68e31da4), items = edition.items.slice(0, 12);
  return `${head(edition, 'ed-head--split')}
    <div class="posters">${items.map((memory, index) => `<a class="poster poster--${index % 3}" href="#memory/${memory.id}" style="--r:${(roll() * 6 - 3).toFixed(1)}deg">
      <span class="poster__photo">${media(memory)}</span>
      <span class="poster__copy">
        <span class="poster__band">${escapeHtml(memory.title)}</span>
        <span class="poster__tour">It’s My Life · ${escapeHtml(edition.title)}</span>
        <span class="poster__dates label">${[formatDate(memory.date, 'short'), edition.location, posterLines[Math.floor(roll() * posterLines.length)]].filter(Boolean).map(escapeHtml).join(' · ')}</span>
      </span>
      ${memory.video ? `<span class="poster__play label" aria-hidden="true">▶ ${clock(memory.duration)}</span>` : ''}
    </a>`).join('')}${more(edition.items, items.length, 'posters__more')}${wallFill(items.length + Number(edition.items.length > items.length))}</div>`;
}

const oldPosters = ['Se busca baterista', 'No hay función', 'Ahora o nunca', 'Clases de guitarra', 'Cancelado'];

/** Old torn posters that fill the last row of the wall: for 3 columns (desktop) and 2 (phone). */
function wallFill(count: number): string {
  const desktop = (3 - count % 3) % 3, phone = count % 2;
  const old = (index: number, only: 'd' | 'm') => `<span class="poster poster--old poster--old-${only}" aria-hidden="true"><b>${oldPosters[(count + index) % oldPosters.length]}</b><i></i></span>`;
  return [...Array.from({ length: desktop }, (_, index) => old(index, 'd')), ...Array.from({ length: phone }, (_, index) => old(index + 2, 'm'))].join('');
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

function player(memory: Memory, index: number, total: number, variant: 'cine' | 'reel', sound = false): string {
  const title = escapeHtml(memory.title);
  return `<figure class="player player--${variant}" data-player${sound ? ' data-player-sound' : ''}>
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
      ${player(videos[0], 0, videos.length, 'cine', edition.sound)}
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

const renderers = { portada, mosaico, gira, desintegracion, muro, carretera, esfera, polaroids, zine, posters, cine, reels } as const;

export function editionSection(edition: Edition): string {
  const fx = edition.filter ? ` has-fx" style="--filter: ${escapeHtml(edition.filter)}` : '';
  return `<section class="ed ed--${edition.template}${fx}" id="${edition.id}" data-palette="${edition.palette}" aria-label="${escapeHtml(edition.title)}">
    ${renderers[edition.template](edition)}
  </section>`;
}

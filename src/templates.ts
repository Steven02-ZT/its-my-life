import type { Memory } from './data/memories';
import type { Edition } from './editions';
import { escapeHtml, formatDate } from './utils';

const pad = (value: number) => String(value).padStart(2, '0');
const img = (memory: Memory, extra = '', eager = false) =>
  `<img src="${escapeHtml(memory.image)}" alt="${escapeHtml(memory.alt)}" ${eager ? '' : 'loading="lazy"'} decoding="async"${
    memory.width && memory.height ? ` width="${memory.width}" height="${memory.height}"` : ''}${extra}>`;

function meta(edition: Edition): string {
  return [edition.label, edition.location, `${edition.items.length} ${edition.items.length === 1 ? 'foto' : 'fotos'}`]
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
    ${img(memory)}
    <span class="tile__no" aria-hidden="true">${pad(index + 1)}</span>
    <span class="tile__copy"><time class="label" datetime="${memory.date}">${formatDate(memory.date, 'short')}</time>
      <strong>${escapeHtml(memory.title)}</strong></span>
  </a>`;
}

function portada(edition: Edition): string {
  const [lead, ...rest] = edition.items;
  const title = escapeHtml(edition.title);
  return `<div class="cover-story">
      <a class="cover-story__photo" href="#memory/${lead.id}" aria-label="Ver ${escapeHtml(lead.title)}">${img(lead)}</a>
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
          <a href="#memory/${memory.id}" draggable="false">${img(memory, ' draggable="false"')}</a>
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

const renderers = { portada, mosaico, gira, desintegracion } as const;

export function editionSection(edition: Edition): string {
  return `<section class="ed ed--${edition.template}" id="${edition.id}" data-palette="${edition.palette}" aria-label="${escapeHtml(edition.title)}">
    ${renderers[edition.template](edition)}
  </section>`;
}

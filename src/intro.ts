import { site } from './data/memories';
import { introFinale, introScenes } from './data/intro';
import { introFrames } from './data/introFrames';
import type { Edition } from './editions';
import { escapeHtml } from './utils';

const pad = (value: number, size = 2) => String(value).padStart(size, '0');
const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Opening of the home page: a video scrubbed by the scroll, frame by frame. */
export function introSection(latest: Edition | undefined): string {
  return `<section id="top" class="intro" data-intro aria-label="${escapeHtml(site.title)}: intro">
    <div class="intro__sticky">
      <div class="intro__frame"><canvas class="intro__canvas" aria-hidden="true"></canvas></div>
      <div class="intro__shade" aria-hidden="true"></div>
      <div class="intro__bars" aria-hidden="true"><i></i><i></i></div>
      <div class="intro__scene intro__mast" data-from="0" data-to=".16">
        <p class="label intro__motto">It’s now or never <i aria-hidden="true">/</i> I ain’t gonna live forever</p>
        <h1><span>It’s My</span><span>Life<em aria-hidden="true">★</em></span></h1>
      </div>
      ${introScenes.map(scene => `<div class="intro__scene intro__scene--${scene.align}" data-from="${scene.from}" data-to="${scene.to}">
        <p class="label">${escapeHtml(scene.kicker)}</p>
        <p class="intro__title">${escapeHtml(scene.title)}</p>
        ${scene.line ? `<p class="intro__line">${escapeHtml(scene.line)}</p>` : ''}
      </div>`).join('')}
      <div class="intro__scene intro__end" data-from=".88" data-to="2">
        <p class="label">${escapeHtml(introFinale.kicker)}</p>
        <p class="intro__title">${escapeHtml(introFinale.title)}</p>
        <p class="intro__line">${escapeHtml(introFinale.line)}</p>
        <div class="intro__actions">
          ${latest ? `<a class="button button--accent" href="#${latest.id}">Ver la última edición</a>` : ''}
          <a class="button" href="#manifiesto">Entrar a la revista <span aria-hidden="true">↓</span></a>
        </div>
      </div>
      <p class="intro__cue label" aria-hidden="true">Desliza para reproducir <span>↓</span></p>
      <div class="intro__hud" aria-hidden="true">
        <span class="label"><b class="intro__rec"></b>REC <span data-intro-time>00:00:00</span></span>
        <span class="intro__progress"><i data-intro-bar></i></span>
        <span class="label">Fotograma <span data-intro-frame>001</span> / ${pad(introFrames.count, 3)}</span>
      </div>
    </div>
  </section>`;
}

/** Loads frames progressively and paints the one that matches the scroll. */
export function mountIntro(section: HTMLElement, signal: AbortSignal): void {
  const canvas = section.querySelector<HTMLCanvasElement>('.intro__canvas');
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return;
  const { count, duration } = introFrames;
  const frames: (HTMLImageElement | undefined)[] = new Array(count);
  const scenes = [...section.querySelectorAll<HTMLElement>('.intro__scene')].map(element => ({
    element, from: Number(element.dataset.from), to: Number(element.dataset.to),
  }));
  const time = section.querySelector('[data-intro-time]');
  const frameLabel = section.querySelector('[data-intro-frame]');
  const bar = section.querySelector<HTMLElement>('[data-intro-bar]');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let current = 0, target = 0, drawn = -1, running = false, visible = true;

  // First frame now, then a coarse pass over the whole clip so scrubbing works early, then the gaps.
  const order: number[] = [];
  const seen = new Set<number>();
  for (const step of [32, 16, 8, 4, 2, 1]) {
    for (let index = 0; index < count; index += step) if (!seen.has(index)) { seen.add(index); order.push(index); }
  }
  let next = 0;
  const loadNext = () => {
    if (signal.aborted || next >= order.length) return;
    const index = order[next++];
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => { frames[index] = image; paint(true); loadNext(); };
    image.onerror = loadNext;
    image.src = introFrames.path(index);
  };
  for (let lane = 0; lane < 6; lane++) loadNext();

  function nearest(index: number): HTMLImageElement | undefined {
    for (let offset = 0; offset < count; offset++) {
      const before = frames[index - offset], after = frames[index + offset];
      if (before) return before;
      if (after) return after;
    }
    return undefined;
  }

  function resize(): void {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas!.width = Math.round(canvas!.clientWidth * ratio);
    canvas!.height = Math.round(canvas!.clientHeight * ratio);
    drawn = -1;
    paint(true);
  }

  function paint(force = false): void {
    const index = Math.round(current);
    const image = nearest(index);
    if (!image || (!force && drawn === index)) return;
    const { width, height } = canvas!;
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    context!.imageSmoothingQuality = 'high';
    context!.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
    drawn = index;
  }

  function progress(): number {
    if (still) return .5;
    const total = section.offsetHeight - innerHeight;
    return total > 0 ? clamp(-section.getBoundingClientRect().top / total) : 0;
  }

  function update(p: number): void {
    section.style.setProperty('--p', p.toFixed(4));
    for (const scene of scenes) {
      const fade = Math.min(.05, (scene.to - scene.from) / 4);
      const fadeIn = scene.from <= 0 ? 1 : clamp((p - scene.from) / fade);
      const fadeOut = scene.to >= 1 ? 1 : clamp((scene.to - p) / fade);
      const opacity = still ? Number(scene.from <= 0 || scene.to >= 1) : Math.min(fadeIn, fadeOut);
      scene.element.style.opacity = opacity.toFixed(3);
      scene.element.style.transform = `translate3d(0, ${((1 - opacity) * (fadeIn < 1 ? 40 : -40)).toFixed(1)}px, 0)`;
      scene.element.style.visibility = opacity > .01 ? 'visible' : 'hidden';
    }
    const seconds = p * duration;
    if (time) time.textContent = `${pad(Math.floor(seconds / 60))}:${pad(Math.floor(seconds % 60))}:${pad(Math.floor((seconds % 1) * 24))}`;
    if (frameLabel) frameLabel.textContent = pad(Math.round(current) + 1, 3);
    if (bar) bar.style.transform = `scaleX(${p})`;
  }

  function frame(): void {
    if (signal.aborted) return;
    const p = progress();
    target = p * (count - 1);
    // Ease toward the target so fast scrolls still look like playback, not jumps.
    current += (target - current) * .22;
    if (Math.abs(target - current) < .02) current = target;
    paint();
    update(p);
    if (visible || current !== target) requestAnimationFrame(frame);
    else running = false;
  }
  const start = () => { if (!running) { running = true; requestAnimationFrame(frame); } };

  if (still) section.classList.add('is-static');
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) start(); });
  observer.observe(section);
  signal.addEventListener('abort', () => { observer.disconnect(); sizes.disconnect(); });
  current = target = progress() * (count - 1);
  start();
}

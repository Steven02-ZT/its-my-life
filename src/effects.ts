import { mountIntro } from './intro';
import { mountPlayers } from './players';
import { mountRoad, mountSphere, mountTable } from './stages';
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const pad = (value: number) => String(value).padStart(2, '0');

interface Frame { src: string; alt: string; id: string; title: string }

/** Wires every interactive component found in `root`. Returns a cleanup function. */
export function mountEffects(root: ParentNode): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  const timers = new Set<number>();
  const observers: IntersectionObserver[] = [];
  const every = (callback: () => void, ms: number) => { const id = window.setInterval(callback, ms); timers.add(id); };
  const observe = (elements: Iterable<Element>, callback: (entry: IntersectionObserverEntry) => void, options: IntersectionObserverInit = {}) => {
    const observer = new IntersectionObserver(entries => entries.forEach(callback), options);
    for (const element of elements) observer.observe(element);
    observers.push(observer);
    return observer;
  };

  // Reveal-on-scroll.
  const revealing = root.querySelectorAll('.reveal');
  if (reducedMotion()) revealing.forEach(element => element.classList.add('is-visible'));
  else {
    const observer = observe(revealing, entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    }, { threshold: .12, rootMargin: '0px 0px -5% 0px' });
  }

  // Header: transparent over the cover, solid once the page scrolls.
  const header = document.querySelector<HTMLElement>('.masthead-bar');
  if (header) {
    // Over the cinematic intro the header stays transparent until the film ends.
    const intro = root.querySelector<HTMLElement>('[data-intro]');
    const update = () => header.classList.toggle('is-solid', header.classList.contains('is-page')
      || scrollY > (intro ? intro.offsetTop + intro.offsetHeight - innerHeight * .6 : 48));
    update();
    addEventListener('scroll', update, { passive: true, signal });
  }

  root.querySelectorAll<HTMLElement>('[data-intro]').forEach(intro => mountIntro(intro, signal));
  root.querySelectorAll<HTMLElement>('[data-carousel]').forEach(carousel => mountCarousel(carousel, signal));
  root.querySelectorAll<HTMLElement>('[data-shatter]').forEach(element => {
    const shatter = mountShatter(element, signal);
    if (!shatter || reducedMotion()) return;
    let visible = false;
    observe([element], entry => { visible = entry.isIntersecting; }, { threshold: .45 });
    every(() => { if (visible && !document.hidden && Date.now() - shatter.lastInteraction > 6_000) shatter.next(); }, 5_200);
  });
  root.querySelectorAll<HTMLElement>('[data-dates]').forEach(list => mountDatePreview(list, signal));
  root.querySelectorAll<HTMLElement>('[data-road]').forEach(road => mountRoad(road, signal));
  root.querySelectorAll<HTMLElement>('[data-sphere]').forEach(sphere => mountSphere(sphere, signal));
  root.querySelectorAll<HTMLElement>('[data-table]').forEach(table => mountTable(table, signal));
  mountPlayers(root, signal);

  // Counters roll up the first time they are seen.
  const counters = root.querySelectorAll<HTMLElement>('[data-count-to]');
  const counterObserver = observe(counters, entry => {
    if (!entry.isIntersecting) return;
    counterObserver.unobserve(entry.target);
    const element = entry.target as HTMLElement;
    const target = Number(element.dataset.countTo);
    if (reducedMotion() || !Number.isFinite(target)) return;
    const start = performance.now();
    const step = (now: number) => {
      if (signal.aborted) return;
      const progress = Math.min(1, (now - start) / 1_400);
      element.textContent = Math.round(target * (1 - (1 - progress) ** 3)).toLocaleString('es');
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, { threshold: .6 });

  return () => {
    controller.abort();
    timers.forEach(id => clearInterval(id));
    observers.forEach(observer => observer.disconnect());
  };
}

function mountCarousel(carousel: HTMLElement, signal: AbortSignal): void {
  const track = carousel.querySelector<HTMLElement>('.carousel__track');
  if (!track) return;
  const slides = [...track.children] as HTMLElement[];
  const count = carousel.querySelector('[data-carousel-count]');
  const bar = carousel.querySelector<HTMLElement>('[data-carousel-bar]');
  const step = () => (slides[1]?.offsetLeft ?? track.clientWidth) - (slides[0]?.offsetLeft ?? 0);
  const update = () => {
    const max = track.scrollWidth - track.clientWidth;
    const progress = max > 0 ? track.scrollLeft / max : 1;
    const index = Math.min(slides.length - 1, Math.round(track.scrollLeft / Math.max(1, step())));
    if (count) count.textContent = `${pad(index + 1)} / ${pad(slides.length)}`;
    if (bar) bar.style.transform = `scaleX(${Math.max(1 / slides.length, progress)})`;
    slides.forEach((slide, i) => slide.classList.toggle('is-current', i === index));
  };
  const go = (direction: number) => track.scrollBy({ left: direction * step(), behavior: reducedMotion() ? 'auto' : 'smooth' });
  carousel.querySelector('[data-carousel-prev]')?.addEventListener('click', () => go(-1), { signal });
  carousel.querySelector('[data-carousel-next]')?.addEventListener('click', () => go(1), { signal });
  track.addEventListener('scroll', update, { passive: true, signal });
  track.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight') { event.preventDefault(); go(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1); }
  }, { signal });

  // Mouse drag; touch already scrolls natively.
  let start = 0, origin = 0, moved = false, dragging = false;
  track.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    dragging = true; moved = false; start = event.clientX; origin = track.scrollLeft;
    track.setPointerCapture(event.pointerId);
    track.classList.add('is-dragging');
  }, { signal });
  track.addEventListener('pointermove', event => {
    if (!dragging) return;
    const delta = event.clientX - start;
    if (Math.abs(delta) > 6) moved = true;
    track.scrollLeft = origin - delta;
  }, { signal });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    track.classList.remove('is-dragging');
    if (moved) {
      const index = Math.round(track.scrollLeft / Math.max(1, step()));
      track.scrollTo({ left: index * step(), behavior: 'smooth' });
    }
  };
  track.addEventListener('pointerup', release, { signal });
  track.addEventListener('pointercancel', release, { signal });
  track.addEventListener('click', event => { if (moved) { event.preventDefault(); moved = false; } }, { capture: true, signal });
  update();
}

/**
 * Splits the visible photo into shards that fly apart and reveal the next one.
 * Shards reproduce `object-fit: cover`, so the break starts seamless.
 */
function mountShatter(element: HTMLElement, signal: AbortSignal) {
  let frames: Frame[];
  try { frames = JSON.parse(element.dataset.frames ?? '[]') as Frame[]; } catch { return null; }
  const stage = element.querySelector<HTMLAnchorElement>('[data-shatter-link]');
  const base = element.querySelector<HTMLImageElement>('.shatter__base');
  const layer = element.querySelector<HTMLElement>('.shatter__layer');
  if (!stage || !base || !layer || frames.length < 2) return null;
  const counter = element.querySelector('[data-shatter-count]');
  const title = element.querySelector('[data-shatter-title]');
  const thumbs = [...element.querySelectorAll<HTMLButtonElement>('[data-shatter-go]')];
  const state = { current: 0, busy: false, lastInteraction: 0 };

  const go = async (target: number, originX = .5, originY = .5) => {
    const next = (target + frames.length) % frames.length;
    if (state.busy || next === state.current || signal.aborted) return;
    state.busy = true;
    const { width, height } = stage.getBoundingClientRect();
    const naturalWidth = base.naturalWidth || width, naturalHeight = base.naturalHeight || height;
    const scale = Math.max(width / naturalWidth, height / naturalHeight);
    const bw = naturalWidth * scale, bh = naturalHeight * scale;
    const ox = (width - bw) / 2, oy = (height - bh) / 2;
    const cols = width < 560 ? 6 : 9, rows = width < 560 ? 7 : 6;
    const animate = !reducedMotion();
    if (animate) {
      const fragment = document.createDocumentFragment();
      const source = `url("${frames[state.current].src.replace(/["\\\n]/g, encodeURIComponent)}")`;
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const x = Math.floor(col * width / cols), y = Math.floor(row * height / rows);
          const w = Math.ceil((col + 1) * width / cols) - x + 1, h = Math.ceil((row + 1) * height / rows) - y + 1;
          const cx = (x + w / 2) / width - originX, cy = (y + h / 2) / height - originY;
          const distance = Math.hypot(cx, cy);
          const shard = document.createElement('span');
          shard.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;background-image:${source};`
            + `background-size:${bw}px ${bh}px;background-position:${ox - x}px ${oy - y}px;`
            + `--dx:${(cx * 340 + (Math.random() - .5) * 140).toFixed(1)}px;--dy:${(cy * 300 + 120 + Math.random() * 220).toFixed(1)}px;`
            + `--rot:${((Math.random() - .5) * 120).toFixed(1)}deg;--delay:${(distance * 520 + Math.random() * 120).toFixed(0)}ms`;
          fragment.append(shard);
        }
      }
      layer.replaceChildren(fragment);
    }
    const incoming = new Image();
    incoming.src = frames[next].src;
    await incoming.decode().catch(() => undefined);
    if (signal.aborted) return;
    base.src = frames[next].src;
    base.alt = frames[next].alt;
    stage.href = `#memory/${frames[next].id}`;
    state.current = next;
    if (counter) counter.textContent = pad(next + 1);
    if (title) title.textContent = frames[next].title;
    thumbs.forEach((thumb, index) => thumb.toggleAttribute('aria-current', index === next));
    if (!animate) { state.busy = false; return; }
    requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('is-breaking')));
    window.setTimeout(() => {
      layer.classList.remove('is-breaking');
      layer.replaceChildren();
      state.busy = false;
    }, 1_650);
  };

  element.querySelector('[data-shatter-next]')?.addEventListener('click', () => {
    state.lastInteraction = Date.now();
    void go(state.current + 1, Math.random(), Math.random() * .6);
  }, { signal });
  element.addEventListener('click', event => {
    const thumb = (event.target as HTMLElement).closest<HTMLElement>('[data-shatter-go]');
    if (!thumb) return;
    state.lastInteraction = Date.now();
    void go(Number(thumb.dataset.shatterGo));
  }, { signal });
  // Entering the photo with a mouse breaks it from the cursor position.
  stage.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse' || !finePointer()) return;
    const rect = stage.getBoundingClientRect();
    state.lastInteraction = Date.now();
    void go(state.current + 1, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
  }, { signal });

  return {
    get lastInteraction() { return state.lastInteraction; },
    next: () => void go(state.current + 1, Math.random(), Math.random() * .5),
  };
}

/** Tour-date list: a photo follows the cursor over each row. */
function mountDatePreview(list: HTMLElement, signal: AbortSignal): void {
  const preview = list.parentElement?.querySelector<HTMLImageElement>('.dates__preview');
  if (!preview || !finePointer()) return;
  let x = 0, y = 0, frame = 0;
  const paint = () => {
    frame = 0;
    preview.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) rotate(${((x / innerWidth) - .5) * 8}deg)`;
  };
  list.addEventListener('pointermove', event => {
    x = event.clientX; y = event.clientY;
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-preview]');
    if (row && preview.dataset.src !== row.dataset.preview) {
      preview.dataset.src = row.dataset.preview!;
      preview.src = row.dataset.preview!;
    }
    preview.classList.toggle('is-visible', Boolean(row));
    if (!frame) frame = requestAnimationFrame(paint);
  }, { signal });
  list.addEventListener('pointerleave', () => preview.classList.remove('is-visible'), { signal });
}

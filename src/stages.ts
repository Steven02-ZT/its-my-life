import { dealPolaroids } from './templates';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

/** Runs `frame` on every animation frame, but only while `element` is on screen. */
function whileVisible(element: HTMLElement, signal: AbortSignal, frame: () => void): void {
  let id = 0;
  const loop = () => { frame(); id = requestAnimationFrame(loop); };
  const observer = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(id);
    if (entry.isIntersecting) id = requestAnimationFrame(loop);
  });
  observer.observe(element);
  signal.addEventListener('abort', () => { observer.disconnect(); cancelAnimationFrame(id); });
}

/**
 * Carretera: the section is tall and its stage sticks to the screen; scrolling
 * through it moves the camera down the road, past the photos, to the title.
 */
export function mountRoad(road: HTMLElement, signal: AbortSignal): void {
  if (reducedMotion()) return; // CSS lays the photos out flat instead.
  const world = road.querySelector<HTMLElement>('[data-road-world]')!;
  const depth = (element: HTMLElement) => -parseFloat(element.style.getPropertyValue('--z'));
  const signs = [...road.querySelectorAll<HTMLElement>('[data-road-sign]')].map(sign => ({ sign, z: depth(sign) }));
  const end = road.querySelector<HTMLElement>('[data-road-end]')!, start = road.querySelector<HTMLElement>('[data-road-start]')!;
  const last = depth(end);
  let previous = -1;
  whileVisible(road, signal, () => {
    const rect = road.getBoundingClientRect();
    const progress = clamp(-rect.top / Math.max(1, rect.height - innerHeight));
    if (progress === previous) return;
    previous = progress;
    const camera = progress * (last - 700);
    world.style.transform = `translateZ(${camera.toFixed(1)}px)`;
    road.style.setProperty('--drive', `${camera.toFixed(0)}px`);
    for (const { sign, z } of signs) {
      const distance = z - camera;
      // Fades in from the dark ahead, and out just after the car passes it.
      const opacity = clamp(distance > 0 ? 1 - (distance - 600) / 3500 : 1 + distance / 110);
      sign.style.opacity = opacity.toFixed(3);
      sign.style.visibility = opacity < .01 ? 'hidden' : '';
    }
    end.style.opacity = clamp(1 - (last - camera - 400) / 2500).toFixed(3);
    start.style.opacity = clamp(1 - progress * 9).toFixed(3);
  });
}

/** Esfera: spins by itself and follows a horizontal drag; a tap on a photo opens it. */
export function mountSphere(sphere: HTMLElement, signal: AbortSignal): void {
  const ball = sphere.querySelector<HTMLElement>('[data-sphere-ball]')!;
  let tiltX = -12, spinY = 0, from: { x: number; y: number; id: number } | undefined, dragged = false;
  const speed = reducedMotion() ? 0 : .12;
  sphere.addEventListener('pointerdown', event => {
    if ((event.target as HTMLElement).closest('a.button, button')) return;
    from = { x: event.clientX, y: event.clientY, id: event.pointerId };
    dragged = false;
  }, { signal });
  sphere.addEventListener('pointermove', event => {
    if (!from) return;
    const dx = event.clientX - from.x, dy = event.clientY - from.y;
    if (!dragged && Math.hypot(dx, dy) < 5) return;
    if (!dragged) { dragged = true; sphere.setPointerCapture(from.id); sphere.classList.add('is-dragging'); }
    spinY += dx * .3;
    tiltX = clamp(tiltX - dy * .3, -60, 60);
    from = { ...from, x: event.clientX, y: event.clientY };
  }, { signal });
  const release = () => { from = undefined; sphere.classList.remove('is-dragging'); };
  sphere.addEventListener('pointerup', release, { signal });
  sphere.addEventListener('pointercancel', release, { signal });
  // A drag that ends over a photo is not a tap on it.
  sphere.addEventListener('click', event => { if (dragged) { event.preventDefault(); dragged = false; } }, { capture: true, signal });
  const render = () => { ball.style.transform = `rotateX(${tiltX.toFixed(2)}deg) rotateY(${spinY.toFixed(2)}deg)`; };
  render();
  whileVisible(sphere, signal, () => {
    if (!from) spinY += speed;
    render();
  });
}

/** Polaroids: drag them around the table; "Remezclar" throws them down again. */
export function mountTable(table: HTMLElement, signal: AbortSignal): void {
  const top = table.querySelector<HTMLElement>('[data-table-top]')!;
  const cards = [...top.querySelectorAll<HTMLElement>('[data-polaroid]')];
  let layer = cards.length;
  const deal = (seed: number) => {
    const columns = innerWidth < 720 ? 3 : cards.length > 9 ? 4 : 3;
    top.style.setProperty('--rows', String(Math.ceil(cards.length / columns)));
    dealPolaroids(cards.length, seed, columns).forEach((spot, index) => {
      const card = cards[index];
      card.style.left = card.style.top = '';
      card.style.setProperty('--x', spot.x.toFixed(1));
      card.style.setProperty('--y', spot.y.toFixed(1));
      card.style.setProperty('--tilt', `${spot.tilt.toFixed(1)}deg`);
    });
  };
  if (innerWidth < 720) deal(Number(table.dataset.seed) || 1);
  table.querySelector('[data-table-shuffle]')?.addEventListener('click', () => {
    cards.forEach(card => { card.style.zIndex = ''; });
    deal(crypto.getRandomValues(new Uint32Array(1))[0]);
  }, { signal });

  let drag: { card: HTMLElement; x: number; y: number; left: number; top: number; moved: boolean; id: number } | undefined;
  let suppressClick = false;
  top.addEventListener('pointerdown', event => {
    const card = (event.target as HTMLElement).closest<HTMLElement>('[data-polaroid]');
    if (!card || event.button > 0) return;
    drag = { card, x: event.clientX, y: event.clientY, left: card.offsetLeft, top: card.offsetTop, moved: false, id: event.pointerId };
    suppressClick = false;
  }, { signal });
  top.addEventListener('pointermove', event => {
    if (!drag) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      drag.card.setPointerCapture(drag.id);
      drag.card.style.zIndex = String(++layer);
      drag.card.classList.add('is-lifted');
    }
    drag.card.style.left = `${clamp(drag.left + dx, 0, top.clientWidth)}px`;
    drag.card.style.top = `${clamp(drag.top + dy, 0, top.clientHeight)}px`;
  }, { signal });
  const release = () => {
    if (drag?.moved) { suppressClick = true; drag.card.classList.remove('is-lifted'); }
    drag = undefined;
  };
  top.addEventListener('pointerup', release, { signal });
  top.addEventListener('pointercancel', release, { signal });
  top.addEventListener('click', event => {
    if (suppressClick) { event.preventDefault(); suppressClick = false; }
  }, { capture: true, signal });
}

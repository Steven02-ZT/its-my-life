/**
 * Template lab: rough previews of new layout ideas with fake photos.
 * Dev only (open /lab.html with `npm run dev`); it is not part of the build.
 */
import '../magazine.css';
import './lab.css';

const base = import.meta.env.BASE_URL;
const frame = (n: number) => `${base}frames/intro/frame-${String(n).padStart(4, '0')}.webp`;
const sources = [
  `${base}images/demo-concert.webp`, frame(8), `${base}images/manifesto.webp`, frame(30), `${base}images/demo-dusk.webp`,
  frame(52), `${base}images/demo-hands.webp`, frame(74), frame(96), `${base}images/demo-remix.webp`, frame(118), frame(140),
];
const titles = [
  'Primera fila', 'Ventanas abajo', 'Nosotros', 'Luces de la ciudad', 'El atardecer', 'Sin mapa', 'Dos manos',
  'Kilómetro cero', 'Ruido bonito', 'El público', 'Última canción', 'Hasta el amanecer',
];
const durations = ['3:42', '4:05', '2:58', '5:11', '3:27', '4:44', '3:03', '6:01', '2:41', '3:55', '4:18', '3:36'];
interface Photo { src: string; title: string; date: string; time: string }
const photos: Photo[] = sources.map((src, index) => ({
  src, title: titles[index], date: `${String(14 + index).padStart(2, '0')} NOV 2026`, time: durations[index],
}));
const pick = (count: number) => Array.from({ length: count }, (_, index) => photos[index % photos.length]);

/** Small seeded PRNG, so "Remezclar" gives a new but stable layout. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const img = (photo: Photo, extra = '') => `<img src="${photo.src}" alt="${photo.title}" loading="lazy" decoding="async" draggable="false"${extra}>`;
/** 0 → 1 while a tall section scrolls past its sticky stage. */
const progressOf = (element: HTMLElement) => {
  const rect = element.getBoundingClientRect();
  return clamp(-rect.top / Math.max(1, rect.height - innerHeight));
};
const frameTasks: (() => void)[] = [];
const onFrame = (task: () => void) => frameTasks.push(task);

interface Idea { id: string; name: string; kind: string; note: string; best: string; palette: string; html: () => string; mount?: (root: HTMLElement) => void }

const ideas: Idea[] = [
  {
    id: 'escenario', name: 'Escenario giratorio', kind: '3D · carrusel', palette: 'sangre',
    note: 'Un anillo de fotos que gira al bajar la página o al arrastrarlo. La del frente se ilumina como bajo un reflector.',
    best: '6 a 16 fotos',
    html: () => `<div class="ring" data-ring><div class="ring__stage"><div class="ring__light"></div>
      <div class="ring__spin">${pick(10).map((photo, index) => `<figure class="ring__item" style="--i:${index}">${img(photo)}
        <figcaption><span class="label">${String(index + 1).padStart(2, '0')}</span> ${photo.title}</figcaption></figure>`).join('')}</div>
      <p class="lab-hint label">Baja o arrastra para girar</p></div></div>`,
    mount: root => {
      const ring = root.querySelector<HTMLElement>('[data-ring]')!, spin = ring.querySelector<HTMLElement>('.ring__spin')!;
      const items = [...ring.querySelectorAll<HTMLElement>('.ring__item')], step = 360 / items.length;
      let drag = 0, from: number | undefined;
      const size = () => {
        const width = items[0].offsetWidth;
        spin.style.setProperty('--r', `${Math.round(width / 2 / Math.tan(Math.PI / items.length) * 1.45)}px`);
        spin.style.setProperty('--step', `${step}deg`);
      };
      size(); addEventListener('resize', size);
      ring.addEventListener('pointerdown', event => { from = event.clientX - drag * 3; ring.setPointerCapture(event.pointerId); });
      ring.addEventListener('pointermove', event => { if (from !== undefined) drag = (event.clientX - from) / 3; });
      ring.addEventListener('pointerup', () => { from = undefined; });
      onFrame(() => {
        const rotation = -progressOf(ring) * 360 + drag;
        spin.style.setProperty('--rot', `${rotation}deg`);
        const front = ((Math.round(-rotation / step) % items.length) + items.length) % items.length;
        items.forEach((item, index) => item.classList.toggle('is-front', index === front));
      });
    },
  },
  {
    id: 'carretera', name: 'Carretera abierta', kind: '3D · scroll', palette: 'whisky',
    note: 'Bajas por la página y avanzas de noche por una carretera; las fotos son espectaculares a los lados. Al final, el título de la fecha.',
    best: '5 a 14 fotos, la más cinematográfica',
    html: () => `<div class="road" data-road><div class="road__stage">
      <div class="road__sky"></div><div class="road__world">
        <div class="road__floor"></div>
        ${pick(10).map((photo, index) => `<figure class="road__sign" style="--i:${index}">${img(photo)}<figcaption>${photo.title}<span class="label">${photo.date}</span></figcaption></figure>`).join('')}
        <div class="road__end"><p class="label">Nº07 · Kilómetro final</p><h3>Mi corazón,<br>una carretera abierta</h3></div>
      </div><p class="lab-hint label">Baja para manejar</p></div></div>`,
    mount: root => {
      const road = root.querySelector<HTMLElement>('[data-road]')!, world = road.querySelector<HTMLElement>('.road__world')!;
      const signs = [...road.querySelectorAll<HTMLElement>('.road__sign')], end = road.querySelector<HTMLElement>('.road__end')!;
      const gap = 900;
      signs.forEach((sign, index) => {
        const side = index % 2 ? 1 : -1;
        sign.dataset.z = String(-(index + 1) * gap);
        sign.style.transform = `translate3d(calc(-50% + ${side} * min(34vw, 30rem)), -50%, ${-(index + 1) * gap}px) rotateY(${-side * 28}deg)`;
      });
      const last = -(signs.length + 1) * gap;
      end.style.transform = `translate3d(-50%, -50%, ${last}px)`;
      onFrame(() => {
        const camera = progressOf(road) * (-last - 500);
        world.style.transform = `translateZ(${camera}px)`;
        road.style.setProperty('--drive', `${camera}px`);
        signs.forEach(sign => {
          const distance = -Number(sign.dataset.z) - camera;
          sign.style.opacity = String(clamp(distance > 0 ? 1 - (distance - 600) / 3500 : 1 + distance / 250));
        });
        end.style.opacity = String(clamp(1 - (-last - camera - 400) / 2500));
      });
    },
  },
  {
    id: 'vinilos', name: 'Cover Flow de vinilos', kind: '3D · carrusel', palette: 'neon',
    note: 'Cada foto es la portada de un disco, como buscando discos en una tienda. La elegida se endereza y saca su vinilo girando.',
    best: '4 a 20 fotos; los videos serían “el disco que suena”',
    html: () => `<div class="flow" data-flow tabindex="0" aria-label="Discos: usa las flechas">
      <div class="flow__row">${pick(9).map((photo, index) => `<button class="flow__item" type="button" data-index="${index}" aria-label="${photo.title}">
        <span class="flow__disc"></span><span class="flow__sleeve">${img(photo)}</span></button>`).join('')}</div>
      <div class="flow__now"><button type="button" data-flow-step="-1" aria-label="Anterior">←</button>
        <p><span class="label" data-flow-side></span><strong data-flow-title></strong></p>
        <button type="button" data-flow-step="1" aria-label="Siguiente">→</button></div></div>`,
    mount: root => {
      const flow = root.querySelector<HTMLElement>('[data-flow]')!, items = [...flow.querySelectorAll<HTMLElement>('.flow__item')];
      const list = pick(9);
      let current = 4;
      const render = () => {
        items.forEach((item, index) => {
          const offset = index - current, side = Math.sign(offset), far = Math.abs(offset);
          item.style.transform = offset === 0 ? 'translate3d(-50%, -50%, 120px)'
            : `translate3d(calc(-50% + ${side * (8 + far * 6.5)}rem), -50%, ${-far * 60 - 120}px) rotateY(${-side * 62}deg)`;
          item.style.zIndex = String(50 - far);
          item.classList.toggle('is-current', offset === 0);
        });
        flow.querySelector('[data-flow-side]')!.textContent = `Lado ${current < 5 ? 'A' : 'B'} · ${String(current + 1).padStart(2, '0')} · ${list[current].time}`;
        flow.querySelector('[data-flow-title]')!.textContent = list[current].title;
      };
      const go = (index: number) => { current = clamp(index, 0, items.length - 1); render(); };
      flow.addEventListener('click', event => {
        const target = (event.target as HTMLElement).closest<HTMLElement>('[data-index], [data-flow-step]');
        if (!target) return;
        go(target.dataset.index !== undefined ? Number(target.dataset.index) : current + Number(target.dataset.flowStep));
      });
      flow.addEventListener('keydown', event => {
        if (event.key === 'ArrowLeft') go(current - 1);
        if (event.key === 'ArrowRight') go(current + 1);
      });
      render();
    },
  },
  {
    id: 'esfera', name: 'Esfera de fotos', kind: '3D', palette: 'sangre',
    note: 'Una bola de recuerdos que gira sola y se puede arrastrar. Impresiona con muchas fotos; es la más pesada para el celular.',
    best: '20 fotos o más',
    html: () => `<div class="sphere" data-sphere><div class="sphere__ball">${pick(56).map(photo => `<figure class="sphere__item">${img(photo)}</figure>`).join('')}</div>
      <div class="sphere__copy"><p class="label">Nº04 · 56 recuerdos</p><h3>Todo<br>gira<br>alrededor</h3></div>
      <p class="lab-hint label">Arrastra para girarla</p></div>`,
    mount: root => {
      const sphere = root.querySelector<HTMLElement>('[data-sphere]')!, ball = sphere.querySelector<HTMLElement>('.sphere__ball')!;
      const items = [...ball.querySelectorAll<HTMLElement>('.sphere__item')], golden = Math.PI * (3 - Math.sqrt(5));
      items.forEach((item, index) => {
        const y = 1 - (index / (items.length - 1)) * 2, lat = Math.asin(y) * 180 / Math.PI, lon = (index * golden * 180 / Math.PI) % 360;
        item.style.transform = `translate(-50%, -50%) rotateY(${lon}deg) rotateX(${lat}deg) translateZ(var(--radius))`;
      });
      let x = -12, y = 0, speed = still ? 0 : .12, from: { x: number; y: number } | undefined;
      sphere.addEventListener('pointerdown', event => { from = { x: event.clientX, y: event.clientY }; sphere.setPointerCapture(event.pointerId); });
      sphere.addEventListener('pointermove', event => {
        if (!from) return;
        y += (event.clientX - from.x) * .3; x = clamp(x - (event.clientY - from.y) * .3, -60, 60);
        from = { x: event.clientX, y: event.clientY };
      });
      sphere.addEventListener('pointerup', () => { from = undefined; });
      onFrame(() => {
        if (!from) y += speed;
        ball.style.transform = `rotateX(${x}deg) rotateY(${y}deg)`;
      });
    },
  },
  {
    id: 'rollo', name: 'Rollo de película', kind: 'Scroll horizontal', palette: 'hueso',
    note: 'Bajas por la página y el rollo avanza de lado, cuadro por cuadro, con sus perforaciones y números de negativo.',
    best: '6 a 30 fotos y videos mezclados',
    html: () => `<div class="reel-scroll" data-reel><div class="reel-scroll__stage">
      <div class="reel-scroll__copy"><p class="label">Nº05 · Rollo 400 ISO</p><h3>Cuadro<br>por cuadro</h3></div>
      <div class="reel-scroll__track">${pick(12).map((photo, index) => `<figure class="reel-scroll__frame">${img(photo)}
        <figcaption class="label"><span>${index + 1}A</span><span>${photo.title}</span></figcaption></figure>`).join('')}</div></div></div>`,
    mount: root => {
      const reel = root.querySelector<HTMLElement>('[data-reel]')!, track = reel.querySelector<HTMLElement>('.reel-scroll__track')!;
      onFrame(() => {
        const distance = track.scrollWidth - innerWidth * .9;
        track.style.transform = `translateX(${-progressOf(reel) * distance}px)`;
      });
    },
  },
  {
    id: 'cartas', name: 'Pila de cartas', kind: 'Scroll', palette: 'whisky',
    note: 'Cada foto se queda en su lugar y la siguiente cae encima, un poco chueca, como fotos aventadas sobre la mesa. Brilla en el celular.',
    best: '3 a 10 fotos con buen pie de nota',
    html: () => {
      const roll = random(7);
      return `<div class="stack">${pick(6).map((photo, index) => `<figure class="stack__card" style="--i:${index};--tilt:${(roll() * 7 - 3.5).toFixed(1)}deg">
        ${img(photo)}<figcaption><span class="label">${String(index + 1).padStart(2, '0')} / 06 — ${photo.date}</span><strong>${photo.title}</strong></figcaption></figure>`).join('')}</div>`;
    },
    mount: root => {
      const cards = [...root.querySelectorAll<HTMLElement>('.stack__card')];
      onFrame(() => cards.forEach((card, index) => {
        const next = cards[index + 1];
        if (!next) return;
        // The card underneath sinks a little as the next one covers it.
        const covered = clamp(1 - (next.getBoundingClientRect().top - card.getBoundingClientRect().top) / innerHeight);
        card.style.setProperty('--sink', covered.toFixed(3));
      }));
    },
  },
  {
    id: 'mazo', name: 'Mazo para deslizar', kind: 'Carrusel táctil', palette: 'neon',
    note: 'Un mazo de fotos: deslizas la de arriba hacia un lado y pasa al fondo. Ideal para celular y para videos verticales.',
    best: '3 a 15 fotos o reels',
    html: () => `<div class="deck" data-deck><div class="deck__pile">${pick(7).map((photo, index) => `<figure class="deck__card" data-card="${index}">${img(photo)}
      <figcaption><strong>${photo.title}</strong><span class="label">${photo.date}</span></figcaption></figure>`).join('')}</div>
      <div class="deck__controls"><button type="button" data-deck-go="-1">← Atrás</button><span class="label" data-deck-count></span><button type="button" data-deck-go="1">Siguiente →</button></div>
      <p class="lab-hint label">Arrastra la foto de arriba a un lado</p></div>`,
    mount: root => {
      const deck = root.querySelector<HTMLElement>('[data-deck]')!;
      let order = [...deck.querySelectorAll<HTMLElement>('.deck__card')];
      let seen = 1;
      const layout = () => {
        order.forEach((card, depth) => {
          card.style.zIndex = String(100 - depth);
          card.style.transform = `translate(-50%, -50%) translateY(${Math.min(depth, 3) * 14}px) scale(${1 - Math.min(depth, 3) * .05}) rotate(${depth ? (depth % 2 ? 2.5 : -2.5) : 0}deg)`;
          card.style.opacity = depth > 3 ? '0' : '1';
        });
        deck.querySelector('[data-deck-count]')!.textContent = `${String(seen).padStart(2, '0')} / ${String(order.length).padStart(2, '0')}`;
      };
      const throwTop = (direction: number) => {
        const card = order[0];
        card.style.transform = `translate(-50%, -50%) translateX(${direction * 130}%) rotate(${direction * 24}deg)`;
        card.style.opacity = '0';
        window.setTimeout(() => { order = [...order.slice(1), card]; seen = seen % order.length + 1; layout(); }, 320);
      };
      const back = () => { order = [order[order.length - 1], ...order.slice(0, -1)]; seen = seen === 1 ? order.length : seen - 1; layout(); };
      let start: number | undefined;
      deck.addEventListener('pointerdown', event => {
        if (!(event.target as HTMLElement).closest('.deck__card')) return;
        start = event.clientX; order[0].style.transition = 'none'; deck.setPointerCapture(event.pointerId);
      });
      deck.addEventListener('pointermove', event => {
        if (start === undefined) return;
        const dx = event.clientX - start;
        order[0].style.transform = `translate(-50%, -50%) translateX(${dx}px) rotate(${dx / 18}deg)`;
      });
      deck.addEventListener('pointerup', event => {
        if (start === undefined) return;
        const dx = event.clientX - start;
        start = undefined; order[0].style.transition = '';
        if (Math.abs(dx) > 90) throwTop(Math.sign(dx)); else layout();
      });
      deck.addEventListener('click', event => {
        const go = (event.target as HTMLElement).closest<HTMLElement>('[data-deck-go]')?.dataset.deckGo;
        if (go === '1') throwTop(1); else if (go === '-1') back();
      });
      layout();
    },
  },
  {
    id: 'polaroids', name: 'Polaroids en la mesa', kind: 'Interactivo', palette: 'hueso',
    note: 'Polaroids regadas con el pie de nota escrito a mano. Se pueden mover; “Remezclar” las vuelve a aventar sobre la mesa.',
    best: '4 a 12 fotos',
    html: () => `<div class="table" data-table><div class="table__copy"><p class="label">Nº08 · Sobre la mesa</p><h3>Lo que<br>no cabe<br>en un álbum</h3>
      <button class="button button--small" type="button" data-table-shuffle>⚄ Remezclar</button></div>
      ${pick(9).map(photo => `<figure class="polaroid">${img(photo)}<figcaption>${photo.title}</figcaption></figure>`).join('')}</div>`,
    mount: root => {
      const table = root.querySelector<HTMLElement>('[data-table]')!, cards = [...table.querySelectorAll<HTMLElement>('.polaroid')];
      let top = 10;
      const deal = (seed: number) => {
        const roll = random(seed);
        cards.forEach((card, index) => {
          const column = index % 3, row = Math.floor(index / 3);
          card.style.left = `${innerWidth < 720 ? 4 + column * 31 : 40 + column * 18}%`;
          card.style.marginLeft = `${(roll() * 6 - 3).toFixed(1)}%`;
          card.style.top = `${(innerWidth < 720 ? 30 : 6) + row * (innerWidth < 720 ? 22 : 28) + roll() * 8 - 4}%`;
          card.style.setProperty('--tilt', `${(roll() * 18 - 9).toFixed(1)}deg`);
        });
      };
      deal(3);
      table.querySelector('[data-table-shuffle]')!.addEventListener('click', () => deal(Math.floor(Math.random() * 1e9)));
      let dragging: { card: HTMLElement; x: number; y: number } | undefined;
      table.addEventListener('pointerdown', event => {
        const card = (event.target as HTMLElement).closest<HTMLElement>('.polaroid');
        if (!card) return;
        card.style.zIndex = String(++top);
        card.classList.add('is-lifted');
        dragging = { card, x: event.clientX - card.offsetLeft, y: event.clientY - card.offsetTop };
        table.setPointerCapture(event.pointerId);
      });
      table.addEventListener('pointermove', event => {
        if (!dragging) return;
        dragging.card.style.left = `${event.clientX - dragging.x}px`;
        dragging.card.style.top = `${event.clientY - dragging.y}px`;
      });
      table.addEventListener('pointerup', () => { dragging?.card.classList.remove('is-lifted'); dragging = undefined; });
    },
  },
  {
    id: 'zine', name: 'Zine / Collage punk', kind: 'Rock', palette: 'sangre',
    note: 'Fanzine fotocopiado: fotos recortadas a mano, cinta adhesiva, alto contraste y el título armado con letras recortadas.',
    best: '3 a 8 fotos',
    html: () => {
      const roll = random(11), title = 'NOW OR NEVER';
      const letters = [...title].map(letter => letter === ' ' ? '<i></i>'
        : `<span style="--r:${(roll() * 14 - 7).toFixed(1)}deg;--f:${Math.floor(roll() * 4)}">${letter}</span>`).join('');
      const torn = () => `polygon(${Array.from({ length: 18 }, (_, index) => {
        const t = index / 18, edge = 2 + roll() * 3;
        return t < .25 ? `${t * 400}% ${edge}%` : t < .5 ? `${100 - edge}% ${(t - .25) * 400}%` : t < .75 ? `${100 - (t - .5) * 400}% ${100 - edge}%` : `${edge}% ${100 - (t - .75) * 400}%`;
      }).join(',')})`;
      return `<div class="zine"><h3 class="zine__title" aria-label="${title}">${letters}</h3>
        ${pick(5).map((photo, index) => `<figure class="zine__cut zine__cut--${index}" style="--r:${(roll() * 10 - 5).toFixed(1)}deg">
          <div style="clip-path:${torn()}">${img(photo)}</div><span class="zine__tape"></span>
          ${index % 2 ? `<figcaption>${photo.title.toUpperCase()}!!</figcaption>` : ''}</figure>`).join('')}
        <p class="zine__scrawl">no quiero vivir<br>para siempre…<br><b>solo quiero vivir<br>mientras estoy vivo</b></p></div>`;
    },
  },
  {
    id: 'setlist', name: 'Setlist', kind: 'Rock', palette: 'whisky',
    note: 'El lado A del día: una lista de canciones escrita a mano y pegada con cinta. Al pasar por cada canción su foto llena el fondo.',
    best: '4 a 12 fotos; los videos llevan su duración real',
    html: () => `<div class="setlist-tpl" data-setlist>
      <div class="setlist-tpl__bg">${pick(8).map((photo, index) => img(photo, ` data-bg="${index}"${index ? '' : ' class="is-on"'}`)).join('')}</div>
      <div class="setlist-tpl__paper"><span class="setlist-tpl__tape"></span>
        <p class="setlist-tpl__head">IT’S MY LIFE — LADO A<br><small>27 · NOV · 2026 — CDMX</small></p>
        <ol>${pick(8).map((photo, index) => `<li><button type="button" data-track="${index}"${index ? '' : ' aria-current="true"'}>
          <span>${String(index + 1).padStart(2, '0')}</span><strong>${photo.title}</strong><em>${photo.time}</em></button></li>`).join('')}</ol>
        <p class="setlist-tpl__encore">ENCORE → It’s My Life ★</p></div></div>`,
    mount: root => {
      const setlist = root.querySelector<HTMLElement>('[data-setlist]')!;
      const tracks = [...setlist.querySelectorAll<HTMLElement>('[data-track]')], images = [...setlist.querySelectorAll<HTMLElement>('[data-bg]')];
      let current = 0, paused = false;
      const show = (index: number) => {
        current = index;
        tracks.forEach((track, at) => at === index ? track.setAttribute('aria-current', 'true') : track.removeAttribute('aria-current'));
        images.forEach((image, at) => image.classList.toggle('is-on', at === index));
      };
      setlist.addEventListener('pointerover', event => {
        const track = (event.target as HTMLElement).closest<HTMLElement>('[data-track]');
        if (track) { paused = true; show(Number(track.dataset.track)); }
      });
      setlist.addEventListener('focusin', event => {
        const track = (event.target as HTMLElement).closest<HTMLElement>('[data-track]');
        if (track) show(Number(track.dataset.track));
      });
      setlist.addEventListener('pointerleave', () => { paused = false; });
      if (!still) window.setInterval(() => { if (!paused) show((current + 1) % tracks.length); }, 3200);
    },
  },
  {
    id: 'posters', name: 'Pared de pósters', kind: 'Rock', palette: 'sangre',
    note: 'Cada foto es un póster de concierto pegado en una pared de ladrillo, encima de pósters viejos, con esquinas rotas y fechas de gira.',
    best: '3 a 9 fotos',
    html: () => {
      const roll = random(5), places = ['CDMX', 'GDL', 'MTY', 'PUE', 'QRO', 'OAX'];
      return `<div class="posters"><div class="posters__wall">${pick(6).map((photo, index) => `<figure class="poster" style="--r:${(roll() * 6 - 3).toFixed(1)}deg">
        <div class="poster__photo">${img(photo)}</div>
        <figcaption><span class="poster__band">It’s My Life</span><span class="poster__tour">${photo.title}</span>
          <span class="poster__dates label">${photo.date} · ${places[index % places.length]} · Entrada libre</span></figcaption></figure>`).join('')}</div></div>`;
    },
  },
];

const app = document.querySelector<HTMLElement>('#lab')!;
app.innerHTML = `<header class="lab-head">
    <p class="label">It’s My Life · Laboratorio</p>
    <h1>Plantillas<br><span>nuevas</span></h1>
    <p class="lab-head__dek">Vistas previas con fotos de prueba. Nada de esto está publicado: elige las que te gusten y se vuelven plantillas de verdad en Backstage, con filtros, Sorpréndeme y versión para celular.</p>
    <label class="lab-toggle"><input type="checkbox" data-fx> Ver con el filtro “Revista”</label>
    <nav class="lab-index">${ideas.map((idea, index) => `<a href="#${idea.id}"><span class="label">${String(index + 1).padStart(2, '0')}</span>${idea.name}</a>`).join('')}</nav>
  </header>
  ${ideas.map((idea, index) => `<section class="lab-sec" id="${idea.id}" data-palette="${idea.palette}">
    <header class="lab-sec__head">
      <p class="lab-sec__num">${String(index + 1).padStart(2, '0')}</p>
      <div><p class="label lab-sec__kind">${idea.kind}</p><h2>${idea.name}</h2><p>${idea.note}</p><p class="label lab-sec__best">Ideal para: ${idea.best}</p></div>
    </header>
    ${idea.html()}
  </section>`).join('')}
  <footer class="lab-foot"><p class="label">Fin del laboratorio · Dime los números que quieres</p></footer>`;

ideas.forEach(idea => idea.mount?.(app.querySelector<HTMLElement>(`#${idea.id}`)!));
app.querySelector<HTMLInputElement>('[data-fx]')!.addEventListener('change', event => {
  document.body.classList.toggle('lab-fx', (event.target as HTMLInputElement).checked);
});
const tick = () => { frameTasks.forEach(task => task()); requestAnimationFrame(tick); };
requestAnimationFrame(tick);

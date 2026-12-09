import type { Memory } from './data/memories';
import type { RequestedTemplate, Section, TemplateId } from './manualGallery';
import { filterCss } from './filters';
import { formatDate } from './utils';

export const palettes = ['sangre', 'hueso', 'whisky', 'neon'] as const;
export type Palette = typeof palettes[number];

export const templateInfo: Record<TemplateId, { name: string; line: string }> = {
  portada: { name: 'Portada', line: 'Una foto gigante, titular de revista y tira de contactos.' },
  mosaico: { name: 'Mosaico', line: 'Collage asimétrico: blanco y negro que estalla a color al pasar.' },
  gira: { name: 'Gira', line: 'Carrusel horizontal que se arrastra, ideal para series largas.' },
  desintegracion: { name: 'Desintegración', line: 'Cada foto se rompe en fragmentos y revela la siguiente.' },
  muro: { name: 'Muro', line: 'Todas las fotos de fondo en mosaico y tus textos encima, a lo grande.' },
  carretera: { name: 'Carretera', line: 'Bajas la página y manejas de noche entre tus fotos, como espectaculares.' },
  esfera: { name: 'Esfera', line: 'Una bola de recuerdos que gira sobre el escenario, entre luces y humo.' },
  polaroids: { name: 'Polaroids', line: 'Polaroids regadas en la mesa, con pie escrito a mano; se pueden mover.' },
  zine: { name: 'Zine', line: 'Fanzine punk fotocopiado: recortes, cinta y el título en letras recortadas.' },
  posters: { name: 'Pósters', line: 'Cada foto es un póster de concierto pegado en una pared de ladrillo.' },
  cine: { name: 'Cine', line: 'Un video en pantalla grande con pie de nota y lista si hay varios.' },
  reels: { name: 'Reels', line: 'Videos verticales en fila, cada uno con su sonido y su nota.' },
};

export interface Edition {
  /** DOM anchor, also used in links (#ed-…). */
  id: string;
  key: string;
  number: number;
  title: string;
  kicker: string;
  text: string;
  date: string;
  label: string;
  location: string;
  requested: RequestedTemplate;
  template: TemplateId;
  palette: Palette;
  /** Drives the layout's dice rolls (tilts, scatter…); a remix changes it. */
  seed: number;
  /** CSS filter for the section's photos; undefined keeps the palette's look. */
  filter?: string;
  /** Its video plays with sound while on screen. */
  sound?: boolean;
  items: Memory[];
  source: 'section' | 'month';
}

/** Small deterministic PRNG so a section keeps its look until it is remixed. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Same photos and seed → same order; a remix (new seed) deals them again. */
export function seededShuffle<T>(items: T[], seed: number): T[] {
  const random = seededRandom(seed ^ 0x5bd1e995), result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function hashSeed(value: string): number {
  let hash = 2_166_136_261;
  for (const char of value) hash = Math.imul(hash ^ char.codePointAt(0)!, 16_777_619);
  return hash >>> 0;
}

/** How likely each layout is for a set of photos. Zero means the layout would look broken. */
export function templateWeights(count: number, portraitShare = 0, videos = 0, videoPortraitShare = 0): Record<TemplateId, number> {
  // Dates with videos get a video layout; the photo layouts only show posters.
  if (videos > 0) {
    return {
      portada: 0, mosaico: 0, gira: 0, desintegracion: 0, muro: 0,
      carretera: 0, esfera: 0, polaroids: 0, zine: 0, posters: 0,
      cine: videos === 1 ? 6 : 3,
      reels: videos < 2 ? 0 : videoPortraitShare > .5 ? 6 : 2,
    };
  }
  return {
    portada: count <= 1 ? 6 : count <= 3 ? 3 : count <= 6 ? 2 : 1,
    mosaico: count <= 1 ? 0 : count <= 2 ? 1 : count <= 8 ? 4 : 3,
    gira: count <= 2 ? 0 : count <= 4 ? 1 : 3 + (portraitShare > .5 ? 2 : 0),
    desintegracion: count <= 1 ? 3 : count <= 4 ? 3 : count <= 8 ? 2 : 1,
    muro: count <= 3 ? 0 : count <= 6 ? 1 : count <= 12 ? 3 : 4,
    carretera: count <= 2 ? 0 : count <= 14 ? 3 : 1,
    esfera: count <= 7 ? 0 : count <= 15 ? 1 : 3,
    polaroids: count <= 2 ? 0 : count <= 12 ? 3 : 1,
    zine: count <= 2 ? 0 : count <= 8 ? 3 : 1,
    posters: count <= 1 ? 0 : count <= 9 ? 3 : 2,
    cine: 0,
    reels: 0,
  };
}

export function portraitShare(items: Pick<Memory, 'width' | 'height'>[]): number {
  if (!items.length) return 0;
  return items.reduce((sum, item) => sum + (item.width && item.height ? Number(item.height > item.width * 1.08) : .5), 0) / items.length;
}

/** "Auto" picks a layout that fits the photos, with a seeded dice roll among the good options. */
export function resolveTemplate(requested: RequestedTemplate, items: Pick<Memory, 'width' | 'height' | 'video'>[], seed: number): TemplateId {
  if (requested !== 'auto') return requested;
  const videos = items.filter(item => item.video);
  const weights = Object.entries(templateWeights(items.length, portraitShare(items), videos.length, portraitShare(videos))) as [TemplateId, number][];
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = seededRandom(seed)() * total;
  for (const [template, weight] of weights) {
    roll -= weight;
    if (roll < 0) return template;
  }
  return 'portada';
}

const monthTitles = [
  ['Fuego lento', 'Lo que arde no se olvida.'],
  ['Grano de plata', 'El silencio también deja huella.'],
  ['Última luz', 'La noche todavía es joven.'],
  ['Ruido nocturno', 'Recuerdos a todo volumen.'],
  ['Lado B', 'Las mejores canciones nunca fueron sencillos.'],
  ['Sin setlist', 'Nada ensayado, todo verdadero.'],
  ['Eco de madrugada', 'Lo que suena después de que se apagan las luces.'],
  ['Volumen once', 'Uno más que el máximo.'],
] as const;

const monthFormat = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function paletteFor(seed: number): Palette {
  const random = seededRandom(seed ^ 0x9e3779b9);
  return palettes[Math.floor(random() * palettes.length)];
}

/**
 * Builds the magazine: each Backstage date becomes its own edition, and every
 * remaining photo is grouped by month into an automatic edition.
 */
export function buildEditions(memories: Memory[], sections: Section[] = []): Edition[] {
  const editions: Omit<Edition, 'number'>[] = [];
  const known = new Set(sections.map(section => section.id));
  for (const section of sections) {
    const items = seededShuffle(memories.filter(memory => memory.sectionId === section.id)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)), section.seed);
    if (!items.length) continue;
    editions.push({
      id: `ed-${section.id}`,
      key: section.id,
      title: section.title,
      kicker: section.kicker || 'Nueva fecha',
      text: section.text,
      date: section.date,
      label: formatDate(section.date),
      location: section.location,
      requested: section.template,
      template: resolveTemplate(section.template, items, section.seed),
      palette: paletteFor(section.seed),
      seed: section.seed,
      filter: filterCss(section.filter, section.filterAmount),
      ...(section.sound ? { sound: true } : {}),
      items,
      source: 'section',
    });
  }
  const months = new Map<string, Memory[]>();
  for (const memory of memories) {
    if (memory.sectionId && known.has(memory.sectionId)) continue;
    const month = memory.date.slice(0, 7);
    months.set(month, [...months.get(month) ?? [], memory]);
  }
  for (const [month, unsorted] of months) {
    const items = [...unsorted].sort((a, b) => b.date.localeCompare(a.date));
    const seed = hashSeed(month);
    const [title, text] = monthTitles[seed % monthTitles.length];
    editions.push({
      id: `ed-${month}`,
      key: month,
      title,
      kicker: 'Archivo del mes',
      text,
      date: `${month}-01`,
      label: monthFormat.format(new Date(`${month}-01T00:00:00Z`)),
      location: items.find(item => item.location)?.location ?? '',
      requested: 'auto',
      template: resolveTemplate('auto', items, seed),
      palette: paletteFor(seed),
      seed,
      items,
      source: 'month',
    });
  }
  const sorted = editions.sort((a, b) => b.date.localeCompare(a.date) || a.source.localeCompare(b.source));
  return sorted.map((edition, index) => ({ ...edition, number: sorted.length - index }));
}

/**
 * Special editions that live in the repository instead of Backstage, for
 * pieces too big or too finished to upload: an edited, full-length video.
 * Their files sit in /public/videos. They mix with the Backstage dates and are
 * numbered with them; Backstage cannot edit or delete them.
 */
import type { Section } from '../manualGallery';
import type { Memory } from './memories';

const base = import.meta.env.BASE_URL;

export const specialSections: Section[] = [{
  id: 'lado-b',
  title: 'Lado B',
  date: '2026-12-05',
  kicker: 'Una noche en Galaxy Bowling',
  text: 'La cinta completa de la noche de bolos: chuzas, abrazos entre pistas y una canción que no se acaba. Rebobinar antes de devolver.',
  location: 'Galaxy Bowling',
  template: 'cine',
  seed: 505,
  // The tape look is already in the video.
  filter: 'ninguno',
  filterAmount: 0,
  // Same day as the Backstage bowling date but created after it, so it lands right after it.
  createdAt: '2026-12-08T22:05:00.000Z',
  sound: true,
}, {
  id: 'electric-love',
  title: 'Electric love',
  date: '2026-12-06',
  kicker: 'Fuegos en el Cuscatlán',
  text: 'El cielo se encendió y nosotros también. La noche completa, de principio a fin y a todo volumen.',
  location: 'Estadio Cuscatlán, San Salvador',
  template: 'cine',
  seed: 606,
  // The video already carries its own rock grade.
  filter: 'ninguno',
  filterAmount: 0,
  // Same day as the Backstage fireworks date but created after it, so it lands right after it.
  createdAt: '2026-12-08T22:00:00.000Z',
  sound: true,
}];

export const specialMemories: Memory[] = [{
  id: 'special-lado-b',
  title: 'Lado B — la cinta completa',
  date: '2026-12-05',
  caption: 'Bolos, Jenga, abrazos entre pistas y fuegos al final, grabado como cinta VHS.',
  chapter: 'después',
  image: `${base}videos/n05-lado-b-galaxy-bowling.webp`,
  video: `${base}videos/n05-lado-b-galaxy-bowling.mp4`,
  duration: 45.4,
  width: 1280,
  height: 720,
  alt: 'Video de Alv y Sofía en Galaxy Bowling, con estética de cinta VHS.',
  location: 'Galaxy Bowling',
  demo: false,
  sectionId: 'lado-b',
}, {
  id: 'special-electric-love',
  title: 'Electric love — la noche completa',
  date: '2026-12-06',
  caption: 'Fuegos artificiales en el Cuscatlán, Electric Love de fondo y pupusas para cerrar.',
  chapter: 'después',
  image: `${base}videos/n07-fuegos-en-el-cuscatlan.webp`,
  video: `${base}videos/n07-fuegos-en-el-cuscatlan.mp4`,
  duration: 40.5,
  width: 1280,
  height: 720,
  alt: 'Video de Alv y Sofía bajo los fuegos artificiales del Estadio Cuscatlán.',
  location: 'Estadio Cuscatlán, San Salvador',
  demo: false,
  sectionId: 'electric-love',
}];

/** Backstage dates plus the special ones, in the server's order (newest date, then newest created). */
export function withSpecialSections(sections: Section[]): Section[] {
  return [...sections, ...specialSections]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

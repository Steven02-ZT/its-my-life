/**
 * DEMO DATA — replace this module with your own memories.
 * Dates use YYYY-MM-DD and images should live in /public/images.
 */
import { pictureMemories } from './pictures';

export type Chapter = 'inicio' | 'carreteras' | 'hogar' | 'después';

export interface Memory {
  id: string;
  title: string;
  date: string;
  caption: string;
  chapter: Chapter;
  image: string;
  alt: string;
  location: string;
  demo: boolean;
}

export const site = {
  names: 'Alv + Sofía',
  title: 'It’s My Life',
  headline: 'La vida no espera permiso.',
  intro: 'Un archivo de nosotros: imperfecto, ruidoso y completamente nuestro.',
  url: 'https://steven02-zt.github.io/its-my-life/',
};

export const chapters: { id: Chapter; index: string; title: string; note: string }[] = [
  { id: 'inicio', index: '01', title: 'El comienzo', note: 'Dos desconocidos. Una señal.' },
  { id: 'carreteras', index: '02', title: 'Carreteras', note: 'Kilómetros, ventanas abajo y ninguna prisa.' },
  { id: 'hogar', index: '03', title: 'Volver a casa', note: 'Nuestro lugar favorito no cabe en un mapa.' },
  { id: 'después', index: '04', title: 'Lo que sigue', note: 'Todo por vivir, sin bajar el volumen.' },
];

export const demoMemories: Memory[] = [
  {
    id: 'luz-de-entrada',
    title: 'La primera luz',
    date: '2021-05-14',
    caption: 'No sabíamos que esa tarde sería el inicio de todo. Solo sabíamos que ya no queríamos irnos.',
    chapter: 'inicio',
    image: `${import.meta.env.BASE_URL}images/luz.svg`,
    alt: 'Siluetas bajo una luz de atardecer',
    location: 'Donde empezó',
    demo: true,
  },
  {
    id: 'sin-mapa',
    title: 'Sin mapa',
    date: '2022-08-03',
    caption: 'Giramos tarde, encontramos una gasolinera, y elegimos seguir. La mejor decisión no venía en el GPS.',
    chapter: 'carreteras',
    image: `${import.meta.env.BASE_URL}images/ruta.svg`,
    alt: 'Carretera roja atravesando un paisaje oscuro',
    location: 'En algún punto de la costa',
    demo: true,
  },
  {
    id: 'ruido-bonito',
    title: 'Ruido bonito',
    date: '2023-02-19',
    caption: 'La canción equivocada, el volumen correcto. Bailamos hasta que la cocina dejó de ser cocina.',
    chapter: 'hogar',
    image: `${import.meta.env.BASE_URL}images/ruido.svg`,
    alt: 'Luces de escenario y sombras en movimiento',
    location: 'Nuestro hogar',
    demo: true,
  },
  {
    id: 'promesa',
    title: 'Una promesa',
    date: '2024-09-28',
    caption: 'Dijimos que sí. No a lo perfecto: a todo lo que todavía íbamos a descubrir.',
    chapter: 'hogar',
    image: `${import.meta.env.BASE_URL}images/promesa.svg`,
    alt: 'Dos manos encontrándose entre sombras y papel',
    location: 'Un lugar secreto',
    demo: true,
  },
  {
    id: 'todo-por-delante',
    title: 'Todo por delante',
    date: '2025-06-07',
    caption: 'Seguimos aquí: con historias mejores que los planes, y la puerta siempre abierta.',
    chapter: 'después',
    image: `${import.meta.env.BASE_URL}images/adelante.svg`,
    alt: 'Horizonte abierto al final de un túnel',
    location: 'La próxima parada',
    demo: true,
  },
];

export const hasRepositoryPictures = pictureMemories.length > 0;
export const memories: Memory[] = hasRepositoryPictures ? pictureMemories : demoMemories;

export const earliestMemory = (items: Memory[] = memories) =>
  [...items].sort((a, b) => a.date.localeCompare(b.date))[0];

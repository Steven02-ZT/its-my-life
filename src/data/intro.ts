/**
 * Copy for the scroll-driven intro. `from` and `to` are scroll progress
 * (0 = top of the page, 1 = end of the intro). Edit freely.
 * Frames come from scripts/extract-frames.mjs.
 */
export interface IntroScene {
  from: number;
  to: number;
  align: 'left' | 'right' | 'center';
  kicker: string;
  title: string;
  line?: string;
}

export const introScenes: IntroScene[] = [
  { from: .19, to: .38, align: 'left', kicker: 'Escena 01 / Open highway', title: 'Mi corazón, una carretera abierta', line: 'y como dijo Frankie: lo hicimos a nuestra manera.' },
  { from: .42, to: .61, align: 'right', kicker: 'Escena 02 / Así tocaste mi corazón', title: 'Dos manos, un sentimiento', line: 'y todo el ruido del mundo de fondo.' },
  { from: .65, to: .84, align: 'center', kicker: 'Track 03 / Don’t back down', title: 'La vida no espera permiso', line: 'Así que nosotros tampoco.' },
];

/** Last frame of the intro: the line for the whole site. */
export const introFinale = {
  kicker: 'Lado A / Nuestra canción',
  title: 'Cualquier plan, si es contigo',
  line: 'Divertido, atrevido y a todo volumen. Así me gusta.',
};

/**
 * The song behind the "Sonido" button.
 *
 * By default it plays through YouTube's official player, shown as a small
 * card while it sounds (YouTube requires a visible player of at least
 * 200 × 200 px). To play your own audio file instead, with nothing on screen,
 * run `npm run song -- <file>` and set `file: 'audio/song.mp3'`.
 */
export const song: {
  youtubeId: string;
  file?: string;
  title: string;
  artist: string;
  start: number;
  volume: number;
} = {
  youtubeId: 'vx2u5uUu3DE',
  title: 'It’s My Life',
  artist: 'Bon Jovi',
  /** Second where the song starts. The official video opens with a ~20 s phone scene. */
  start: 20,
  /** 0–100. */
  volume: 70,
};

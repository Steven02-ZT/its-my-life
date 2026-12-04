import { song } from './data/music';
import { escapeHtml } from './utils';

interface Player {
  play(): void;
  pause(): void;
}

interface YouTubePlayer {
  playVideo(): void;
  pauseVideo(): void;
  setVolume(volume: number): void;
  unloadModule(name: string): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
}
interface YouTubeApi {
  Player: new (element: HTMLElement, options: object) => YouTubePlayer;
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number };
}
declare global {
  interface Window { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void }
}

let api: Promise<YouTubeApi> | undefined;
function loadYouTube(): Promise<YouTubeApi> {
  api ??= new Promise<YouTubeApi>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { previous?.(); resolve(window.YT!); };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => { api = undefined; script.remove(); reject(new Error('No se pudo cargar YouTube.')); };
    document.head.append(script);
  });
  return api;
}

/**
 * The site's soundtrack. Plays `song.file` when there is one; otherwise the
 * YouTube video in a small card that is only on screen while the song plays.
 */
export class LifeAudio {
  private player?: Promise<Player>;
  private card?: HTMLElement;
  private wanted = false;
  readonly onChange = new EventTarget();

  get isPlaying() {
    return this.wanted;
  }

  toggle(): void {
    this.wanted ? this.stop() : this.start();
  }

  start(): void {
    this.set(true);
    this.player ??= song.file ? this.filePlayer(song.file) : this.youTubePlayer();
    this.player.then(player => { if (this.wanted) player.play(); }, error => this.fail(error));
  }

  stop(): void {
    this.set(false);
    void this.player?.then(player => player.pause(), () => undefined);
  }

  private set(wanted: boolean): void {
    this.card?.classList.toggle('is-open', wanted);
    if (wanted === this.wanted) return;
    this.wanted = wanted;
    this.onChange.dispatchEvent(new Event('change'));
  }

  private fail(error: unknown): void {
    this.player = undefined;
    this.set(false);
    this.onChange.dispatchEvent(new CustomEvent('error', {
      detail: error instanceof Error ? error.message : 'No se pudo reproducir la canción.',
    }));
  }

  private filePlayer(file: string): Promise<Player> {
    const audio = new Audio(`${import.meta.env.BASE_URL}${file}`);
    audio.loop = true;
    audio.volume = song.volume / 100;
    audio.currentTime = song.start;
    audio.addEventListener('error', () => this.fail(new Error('No se encontró el archivo de la canción.')));
    return Promise.resolve({
      play: () => { audio.play().catch(error => this.fail(error)); },
      pause: () => audio.pause(),
    });
  }

  private async youTubePlayer(): Promise<Player> {
    const card = document.createElement('aside');
    card.className = 'now-playing is-open';
    card.setAttribute('aria-label', `Sonando: ${song.title}, ${song.artist}`);
    card.innerHTML = `<div class="now-playing__head">
        <span class="sound-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <span class="label">${escapeHtml(song.title)}</span>
        <button class="now-playing__close" type="button" aria-label="Detener la canción">×</button>
      </div>
      <div class="now-playing__video"><div data-player></div></div>`;
    card.querySelector('button')?.addEventListener('click', () => this.stop());
    document.body.append(card);
    this.card = card;

    const YT = await loadYouTube().catch(error => { card.remove(); this.card = undefined; throw error; });
    return new Promise<Player>((resolve, reject) => {
      const player = new YT.Player(card.querySelector<HTMLElement>('[data-player]')!, {
        host: 'https://www.youtube-nocookie.com',
        videoId: song.youtubeId,
        width: 200,
        height: 200,
        playerVars: {
          autoplay: 1, start: song.start,
          playsinline: 1, rel: 0, cc_load_policy: 0, controls: 0, disablekb: 1, iv_load_policy: 3, origin: location.origin,
        },
        events: {
          onReady: () => {
            player.setVolume(song.volume);
            player.unloadModule('captions');
            resolve({ play: () => player.playVideo(), pause: () => player.pauseVideo() });
          },
          onError: () => reject(new Error('YouTube no permitió reproducir la canción aquí.')),
          onStateChange: ({ data }: { data: number }) => {
            // Play/pause from the video itself also updates the header button.
            if (data === YT.PlayerState.ENDED) { player.seekTo(song.start, true); player.playVideo(); }
            else if (data === YT.PlayerState.PLAYING) this.set(true);
            else if (data === YT.PlayerState.PAUSED) this.set(false);
          },
        },
      });
    });
  }
}

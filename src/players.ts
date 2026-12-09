import { clock } from './templates';

/** Fired on window when a video turns its sound on, so the site's song can pause. */
export const videoSoundEvent = 'life:video-sound';
/** Fired on window when the site's song starts, so videos go quiet. */
export const songEvent = 'life:song';

interface CineVideo { src: string; poster: string; title: string; duration: string; date: string }

/**
 * Wires every [data-player]: muted autoplay while at least half on screen
 * ([data-player-sound]: with sound, muted again when it leaves), pause when it leaves, its own sound, seek bar and fullscreen. Only one video
 * has sound at a time. [data-cine] adds a playlist that swaps the main video.
 */
export function mountPlayers(root: ParentNode, signal: AbortSignal): void {
  mountClips(root, signal);
  const figures = [...root.querySelectorAll<HTMLElement>('[data-player]')];
  if (!figures.length) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const players = figures.map(figure => ({
    figure, video: figure.querySelector('video')!, userPaused: false, visible: false,
    /** [data-player-sound]: plays with sound while on screen, unless the person muted it there. */
    autoSound: figure.hasAttribute('data-player-sound'), soundOff: false,
  }));
  const byFigure = new Map(players.map(player => [player.figure, player]));

  const setMuted = (player: typeof players[number], muted: boolean) => {
    player.video.muted = muted;
    player.figure.classList.toggle('is-muted', muted);
    const button = player.figure.querySelector('[data-player-mute]');
    button?.setAttribute('aria-pressed', String(!muted));
    button?.setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar');
  };
  const play = (player: typeof players[number]) => { player.video.play().catch(() => undefined); };
  /** Gives the player the only voice on the page: other videos and the site's song go quiet. */
  const takeSound = (player: typeof players[number]) => {
    for (const other of players) if (other !== player) setMuted(other, true);
    dispatchEvent(new Event(videoSoundEvent));
    setMuted(player, false);
  };
  const wantsSound = (player: typeof players[number]) => player.autoSound && player.visible && !player.soundOff && !player.userPaused;
  // Browsers refuse sound before the person has touched the page: start muted,
  // and turn the sound on at their first tap, click or key while it is on screen.
  let waiting: typeof players = [];
  const onGesture = (event: Event) => {
    // A swipe to scroll ends in touchend without counting as a real interaction.
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    const ready = waiting.filter(player => wantsSound(player) && !player.figure.contains(event.target as Node));
    waiting = waiting.filter(player => !ready.includes(player));
    ready.forEach(playWithSound);
  };
  for (const type of ['pointerup', 'keydown', 'touchend']) document.addEventListener(type, onGesture, { capture: true, signal });
  const playWithSound = (player: typeof players[number]) => {
    takeSound(player);
    player.video.play().catch(() => {
      if (!wantsSound(player)) return;
      setMuted(player, true);
      play(player);
      if (!waiting.includes(player)) waiting.push(player);
    });
  };

  for (const player of players) {
    const { figure, video } = player;
    const seek = figure.querySelector<HTMLInputElement>('[data-player-seek]');
    const time = figure.querySelector('[data-player-time]');
    setMuted(player, true);
    const sync = () => {
      figure.classList.toggle('is-playing', !video.paused);
      if (seek && video.duration) seek.value = String(Math.round(video.currentTime / video.duration * 1000));
      if (time) time.textContent = `${clock(video.currentTime)} / ${clock(video.duration || 0)}`;
      seek?.style.setProperty('--seek', `${video.duration ? video.currentTime / video.duration * 100 : 0}%`);
    };
    for (const type of ['play', 'pause', 'timeupdate', 'loadedmetadata', 'emptied']) video.addEventListener(type, sync, { signal });
    video.addEventListener('waiting', () => figure.classList.add('is-loading'), { signal });
    video.addEventListener('playing', () => figure.classList.remove('is-loading'), { signal });
    video.addEventListener('error', () => figure.classList.add('is-broken'), { signal });

    figure.addEventListener('click', event => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('button, video');
      if (!target) return;
      if (target.matches('[data-player-toggle], video')) {
        if (video.paused) { player.userPaused = false; play(player); } else { player.userPaused = true; video.pause(); }
      } else if (target.matches('[data-player-mute]')) {
        const muted = !video.muted;
        player.soundOff = muted;
        waiting = waiting.filter(other => other !== player);
        if (!muted) {
          // One voice at a time: quiet the other videos and the site's song.
          for (const other of players) if (other !== player) setMuted(other, true);
          dispatchEvent(new Event(videoSoundEvent));
          if (video.paused) { player.userPaused = false; play(player); }
        }
        setMuted(player, muted);
      } else if (target.matches('[data-player-full]')) {
        const ios = video as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
        if (document.fullscreenElement) void document.exitFullscreen();
        else if (figure.requestFullscreen) void figure.requestFullscreen().catch(() => ios.webkitEnterFullscreen?.());
        else ios.webkitEnterFullscreen?.();
      }
    }, { signal });
    seek?.addEventListener('input', () => {
      if (video.duration) video.currentTime = Number(seek.value) / 1000 * video.duration;
    }, { signal });
  }

  addEventListener(songEvent, () => players.forEach(player => { setMuted(player, true); player.soundOff = true; }), { signal });

  // Autoplay (muted) while visible; never fight a pause the person chose.
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const player = byFigure.get(entry.target as HTMLElement);
      if (!player) continue;
      player.visible = entry.isIntersecting;
      if (!player.visible) {
        player.video.pause();
        // Off screen it goes quiet; the next time it comes back, it sounds again.
        if (player.autoSound) { setMuted(player, true); player.soundOff = false; }
      } else if (!still && !player.userPaused) {
        if (wantsSound(player)) playWithSound(player); else play(player);
      }
    }
  }, { threshold: .5 });
  players.forEach(player => observer.observe(player.figure));
  signal.addEventListener('abort', () => { observer.disconnect(); players.forEach(player => player.video.pause()); });

  // Cine playlist: swap the main video in place, and move on by itself when one ends.
  root.querySelectorAll<HTMLElement>('[data-cine]').forEach(cine => {
    const list = JSON.parse(cine.dataset.videos ?? '[]') as CineVideo[];
    const player = byFigure.get(cine.querySelector<HTMLElement>('[data-player]')!);
    if (!player || list.length < 2) return;
    const buttons = [...cine.querySelectorAll<HTMLElement>('[data-cine-go]')];
    let current = 0;
    player.video.loop = false;
    const go = (index: number, scroll: boolean) => {
      const item = list[index];
      if (!item) return;
      current = index;
      buttons.forEach(other => {
        if (Number(other.dataset.cineGo) === index) other.setAttribute('aria-current', 'true'); else other.removeAttribute('aria-current');
      });
      if (item.poster) player.video.poster = item.poster; else player.video.removeAttribute('poster');
      player.video.src = item.src;
      player.figure.classList.remove('is-broken');
      player.figure.querySelector('[data-player-note]')!.textContent = item.title;
      player.figure.querySelector('.player__caption .label')!.textContent = `${String(index + 1).padStart(2, '0')} / ${String(list.length).padStart(2, '0')} — ${item.date}`;
      player.figure.querySelector<HTMLInputElement>('[data-player-seek]')!.setAttribute('aria-label', `Avance de ${item.title}`);
      if (player.visible && !still && !player.userPaused) play(player);
      if (scroll) player.figure.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
    };
    cine.addEventListener('click', event => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-cine-go]');
      if (!button) return;
      player.userPaused = false;
      player.visible = true;
      go(Number(button.dataset.cineGo), true);
    }, { signal });
    // At the end of a video, the next one starts (and after the last, the first again).
    player.video.addEventListener('ended', () => go((current + 1) % list.length, false), { signal });
    // A broken video (e.g. HEVC outside Safari) should not stall the playlist.
    let failures = 0;
    player.video.addEventListener('playing', () => { failures = 0; }, { signal });
    player.video.addEventListener('error', () => {
      if (++failures >= list.length || !player.visible || player.userPaused) return;
      window.setTimeout(() => { if (player.figure.classList.contains('is-broken')) go((current + 1) % list.length, false); }, 2500);
    }, { signal });
  });
}

/**
 * Videos shown inside photo layouts (mosaico, portada, carrusel…): always muted,
 * playing on their own while on screen and paused when they leave it.
 */
export function mountClips(root: ParentNode, signal: AbortSignal): void {
  const clips = [...root.querySelectorAll<HTMLVideoElement>('video[data-clip]')];
  if (!clips.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      const clip = target as HTMLVideoElement;
      if (isIntersecting) { clip.muted = true; clip.play().catch(() => undefined); } else clip.pause();
    }
  }, { threshold: .25 });
  clips.forEach(clip => observer.observe(clip));
  signal.addEventListener('abort', () => { observer.disconnect(); clips.forEach(clip => clip.pause()); });
}

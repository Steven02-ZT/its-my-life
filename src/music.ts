export class LifeAudio {
  private context?: AudioContext;
  private timer?: number;
  private playing = false;
  private step = 0;
  readonly onChange = new EventTarget();

  get isPlaying() {
    return this.playing;
  }

  toggle(): void {
    this.playing ? this.stop() : this.start();
  }

  private start(): void {
    this.context ??= new AudioContext();
    void this.context.resume();
    this.playing = true;
    this.step = 0;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), 7_680);
    this.onChange.dispatchEvent(new Event('change'));
  }

  stop(): void {
    this.playing = false;
    if (this.timer) window.clearInterval(this.timer);
    this.timer = undefined;
    this.onChange.dispatchEvent(new Event('change'));
  }

  private note(frequency: number, when: number, duration: number, volume: number): void {
    const ctx = this.context;
    if (!ctx) return;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    oscillator.type = 'sawtooth';
    oscillator.frequency.setValueAtTime(frequency, when);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700, when);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(volume, when + .08);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    oscillator.connect(filter).connect(gain).connect(ctx.destination);
    oscillator.start(when);
    oscillator.stop(when + duration + .1);
  }

  private schedule(): void {
    if (!this.context || !this.playing) return;
    const start = this.context.currentTime + .08;
    const riffs = [
      [110, 130.81, 164.81, 146.83],
      [98, 123.47, 146.83, 130.81],
      [130.81, 164.81, 196, 174.61],
      [98, 146.83, 196, 130.81],
    ];
    riffs[this.step % riffs.length].forEach((pitch, index) => {
      this.note(pitch, start + index * .48, 1.25, .035);
      this.note(pitch / 2, start + index * .48, 1.1, .045);
    });
    this.step++;
  }
}

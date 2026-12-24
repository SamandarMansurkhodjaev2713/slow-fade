import { read, write } from '../state/store';
import { type Air, type Voice, Voices } from './voices';

export type { Air, Voice } from './voices';

/**
 * Silent until asked. The wish is kept, but a browser only lets sound start from a press, so a stored
 * one waits for the first. In a tab nobody looks at, the street goes quiet.
 */
export class Sound {
  on = read('sound') === '1';
  private audio: AudioContext | null = null;
  private voices: Voices | null = null;
  private air: Air | null = null;
  private rest = 0;

  constructor() {
    const first = (): void => {
      if (this.on) this.start();
    };
    if (this.on)
      for (const type of ['pointerdown', 'keydown'] as const)
        addEventListener(type, first, { once: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.audio || !this.on) return;
      if (document.hidden) this.fade();
      else this.start();
    });
  }
  set(on: boolean): void {
    this.on = on;
    write('sound', on ? '1' : null);
    if (!on) return this.fade();
    // the machine may need half a second to find its loudspeaker: the thread is seen to tighten first
    setTimeout(
      () => {
        if (!this.on) return;
        this.start();
        this.play('sew', 1.2);
      },
      this.audio ? 0 : 40,
    );
  }
  private start(): void {
    clearTimeout(this.rest);
    if (!this.audio) {
      this.audio = new AudioContext({ latencyHint: 'interactive' });
      this.voices = new Voices(this.audio);
      if (this.air) this.voices.breathe(this.air);
    }
    void this.audio.resume();
    this.voices?.open(true);
  }
  private fade(): void {
    this.voices?.open(false);
    clearTimeout(this.rest);
    this.rest = window.setTimeout(() => void this.audio?.suspend(), 260);
  }
  /** What stands in the air at this place of the page. */
  breathe(air: Air): void {
    this.air = air;
    if (this.on) this.voices?.breathe(air);
  }
  play(what: Voice, force = 1): void {
    if (this.on && this.audio?.state === 'running') this.voices?.play(what, force);
    // the very press that wakes the sound up is heard as well
    else if (this.on && this.audio)
      void this.audio.resume().then(() => this.voices?.play(what, force));
  }
}

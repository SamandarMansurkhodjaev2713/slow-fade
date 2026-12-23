import { read, write } from '../state/store';

export type Voice = 'pick' | 'step' | 'rub' | 'pop' | 'sew' | 'rivet' | 'turn';

/**
 * Everything here is noise shaped the way cloth, wood and copper shape it. Silent until asked:
 * the switch is in the menu.
 */
export class Sound {
  private on = false;
  private audio: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private out: GainNode | null = null;
  private last = 0;

  constructor() {
    // a browser only lets sound start from a press, so a stored wish waits for the first one
    if (read('sound') === '1')
      addEventListener('pointerdown', () => read('sound') === '1' && this.set(true), {
        once: true,
      });
  }
  set(on: boolean): void {
    this.on = on;
    write('sound', on ? '1' : null);
    if (!on) return void this.audio?.suspend();
    if (!this.audio) {
      const audio = new AudioContext();
      const noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const out = audio.createGain();
      out.gain.value = 0.5;
      out.connect(audio.destination);
      Object.assign(this, { audio, noise, out });
    }
    void this.audio?.resume();
  }
  private hiss(
    at: number,
    length: number,
    from: number,
    to: number,
    q: number,
    loud: number,
  ): void {
    const { audio, noise, out } = this;
    if (!audio || !noise || !out) return;
    const source = audio.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const band = audio.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = q;
    band.frequency.setValueAtTime(from, at);
    band.frequency.exponentialRampToValueAtTime(to, at + length);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(loud, at + length * 0.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(band).connect(gain).connect(out);
    source.start(at, Math.random());
    source.stop(at + length + 0.02);
  }
  private ring(at: number, pitch: number, length: number, loud: number): void {
    const { audio, out } = this;
    if (!audio || !out) return;
    for (const [ratio, share] of [
      [1, 1],
      [2.76, 0.4],
      [5.4, 0.18],
    ] as const) {
      const wave = audio.createOscillator();
      const gain = audio.createGain();
      wave.frequency.value = pitch * ratio;
      gain.gain.setValueAtTime(loud * share, at);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length / ratio ** 0.5);
      wave.connect(gain).connect(out);
      wave.start(at);
      wave.stop(at + length);
    }
  }
  play(what: Voice, force = 1): void {
    const { audio } = this;
    if (!this.on || !audio) return;
    const now = audio.currentTime;
    // no more than a dozen a second, or cloth turns into rain
    if (what === 'rub' && now - this.last < 0.08) return;
    this.last = now;
    const f = Math.min(1.5, Math.max(0.1, force));
    switch (what) {
      case 'rub':
        return this.hiss(now, 0.13, 1900 + 900 * f, 1300, 0.8, 0.05 * f);
      case 'step':
        this.hiss(now, 0.22, 900, 420, 0.7, 0.05 * f);
        return this.hiss(now + 0.03, 0.3, 3200, 1800, 0.9, 0.018 * f);
      case 'pick':
        this.hiss(now, 0.05, 1100, 500, 2, 0.16);
        return this.ring(now, 180, 0.07, 0.05);
      case 'pop':
        return this.hiss(now, 0.045, 2600 + Math.random() * 900, 900, 3, 0.16);
      case 'sew':
        return this.hiss(now, 0.04, 1200, 2100, 3, 0.09);
      case 'turn':
        return this.hiss(now, 0.42, 700, 2600, 0.7, 0.08);
      case 'rivet':
        this.hiss(now, 0.05, 700, 260, 1.2, 0.3);
        return this.ring(now + 0.004, 1480, 0.28, 0.05);
    }
  }
}

/**
 * Everything here is made while it sounds: noise and a few tones, shaped the way cloth, wood, copper
 * and a street shape them. Nothing is loaded, and no two steps are alike.
 */
export type Voice =
  'pick' | 'step' | 'rub' | 'pop' | 'sew' | 'rivet' | 'turn' | 'pull' | 'sold' | 'wrong';

/** Shares from 0 to 1. */
export interface Air {
  /** Wind between the houses. */
  readonly wind: number;
  /** Dry leaves overhead. */
  readonly leaves: number;
  /** The lamp and the lit workshop at night. */
  readonly lamp: number;
  /** How deep in the cloth the ear is: 1 hears nothing but its own blood. */
  readonly wrapped: number;
}

const QUIET = 0.0001;
/** What the door lets through when it is open: with everything sounding at once, peaks stay under -9 dB. */
const OPEN = 0.58;
const vary = (by: number): number => 1 + (Math.random() * 2 - 1) * by;

export class Voices {
  private readonly bus: GainNode;
  private readonly door: GainNode;
  private readonly noise: AudioBuffer;
  private readonly dull: BiquadFilterNode;
  private readonly wind: GainNode;
  private readonly leaves: GainNode;
  private readonly lamp: GainNode;
  private readonly rustle: GainNode;
  private readonly weave: BiquadFilterNode;
  private foot = 1;

  constructor(private readonly audio: BaseAudioContext) {
    const { sampleRate } = audio;
    const noise = audio.createBuffer(1, sampleRate * 3, sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    // the ends meet: a loop with a step in it would tick every three seconds
    const lap = Math.floor(sampleRate * 0.05);
    for (let i = 0; i < lap; i++) {
      const k = i / lap;
      const at = data.length - lap + i;
      data[at] = (data[at] ?? 0) * (1 - k) + (data[i] ?? 0) * k;
    }
    this.noise = noise;
    // one ceiling for everything: many small sounds at once never add up to a loud one
    const limit = audio.createDynamicsCompressor();
    Object.assign(limit.threshold, { value: -15 });
    limit.knee.value = 4;
    limit.ratio.value = 20;
    limit.attack.value = 0.002;
    limit.release.value = 0.14;
    this.door = audio.createGain();
    this.door.gain.value = QUIET;
    this.bus = audio.createGain();
    this.bus.gain.value = 0.62;
    this.bus.connect(limit).connect(this.door).connect(audio.destination);

    this.dull = this.filter('lowpass', 14000, 0.4);
    this.dull.connect(this.bus);
    this.wind = this.bed('lowpass', 340, 0.6, [0.09, 0.4]);
    this.leaves = this.bed('bandpass', 4300, 0.55, [0.23, 0.55]);
    this.lamp = this.hum();
    this.weave = this.filter('bandpass', 2300, 0.7);
    this.rustle = this.gain(0);
    this.loop().connect(this.weave).connect(this.rustle).connect(this.bus);
  }

  private gain(value: number): GainNode {
    const g = this.audio.createGain();
    g.gain.value = value;
    return g;
  }
  private filter(type: BiquadFilterType, at: number, q: number): BiquadFilterNode {
    const f = this.audio.createBiquadFilter();
    f.type = type;
    f.frequency.value = at;
    f.Q.value = q;
    return f;
  }
  private loop(): AudioBufferSourceNode {
    const source = this.audio.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.start(0, Math.random() * 2);
    return source;
  }
  /** A layer that never stops, only swells: two slow waves that do not fit each other make it uneven. */
  private bed(
    type: BiquadFilterType,
    at: number,
    q: number,
    [pace, depth]: readonly [number, number],
  ): GainNode {
    const swell = this.gain(1 - depth / 2);
    for (const [ratio, share] of [
      [1, 0.6],
      [2.618, 0.4],
    ] as const) {
      const wave = this.audio.createOscillator();
      wave.frequency.value = pace * ratio;
      const by = this.gain((depth / 2) * share);
      wave.connect(by).connect(swell.gain);
      wave.start();
    }
    const level = this.gain(0);
    this.loop()
      .connect(this.filter(type, at, q))
      .connect(swell)
      .connect(level)
      .connect(this.dull);
    return level;
  }
  private hum(): GainNode {
    const level = this.gain(0);
    for (const [pitch, share] of [
      [100, 1],
      [200, 0.35],
      [301, 0.12],
    ] as const) {
      const wave = this.audio.createOscillator();
      wave.frequency.value = pitch;
      wave.connect(this.gain(share)).connect(level);
      wave.start();
    }
    level.connect(this.dull);
    return level;
  }
  open(on: boolean): void {
    const now = this.audio.currentTime;
    this.door.gain.cancelScheduledValues(now);
    this.door.gain.setTargetAtTime(on ? OPEN : QUIET, now, on ? 0.05 : 0.045);
  }
  breathe(air: Air): void {
    const now = this.audio.currentTime;
    const to = (p: AudioParam, v: number): void => void p.setTargetAtTime(v, now, 0.35);
    to(this.wind.gain, 0.085 * air.wind);
    to(this.leaves.gain, 0.03 * air.leaves);
    to(this.lamp.gain, 0.0065 * air.lamp);
    to(this.dull.frequency, 14000 * (1 - air.wrapped) ** 3 + 160);
  }

  /** Noise through a band that slides from one pitch to another. */
  private hiss(
    at: number,
    length: number,
    [from, to]: readonly [number, number],
    q: number,
    loud: number,
    rise = 0.2,
  ): void {
    const band = this.filter('bandpass', from, q);
    band.frequency.setValueAtTime(from * vary(0.08), at);
    band.frequency.exponentialRampToValueAtTime(to * vary(0.08), at + length);
    const g = this.gain(0);
    g.gain.setValueAtTime(QUIET, at);
    g.gain.exponentialRampToValueAtTime(loud * vary(0.14), at + Math.max(0.003, length * rise));
    g.gain.exponentialRampToValueAtTime(QUIET, at + length);
    const source = this.audio.createBufferSource();
    source.buffer = this.noise;
    source.connect(band).connect(g).connect(this.bus);
    source.start(at, Math.random() * 2);
    source.stop(at + length + 0.01);
  }
  /** Something hard is struck: a few tones that belong to its shape, each dying at its own pace. */
  private knock(
    at: number,
    modes: readonly (readonly [pitch: number, loud: number, length: number])[],
    by = 0.05,
  ): void {
    const pitch = vary(by);
    for (const [hertz, loud, length] of modes) {
      const wave = this.audio.createOscillator();
      wave.frequency.value = hertz * pitch;
      const g = this.gain(0);
      g.gain.setValueAtTime(QUIET, at);
      g.gain.exponentialRampToValueAtTime(loud * vary(0.12), at + 0.003);
      g.gain.exponentialRampToValueAtTime(QUIET, at + length);
      wave.connect(g).connect(this.bus);
      wave.start(at);
      wave.stop(at + length + 0.01);
    }
  }
  play(what: Voice, force = 1): void {
    const now = this.audio.currentTime;
    const f = Math.min(1.5, Math.max(0.1, force));
    switch (what) {
      case 'rub': {
        // one long rustle that follows the hand, not a row of short ones
        const { gain } = this.rustle;
        gain.cancelScheduledValues(now);
        gain.setTargetAtTime(0.11 * f, now, 0.025);
        gain.setTargetAtTime(0, now + 0.07, 0.07);
        this.weave.frequency.setTargetAtTime(1500 + 1500 * f, now, 0.05);
        return;
      }
      case 'step': {
        // heel, then the ball of the foot, and one leg brushing past the other. Left and right differ
        this.foot = -this.foot;
        const low = 1 + 0.06 * this.foot;
        this.knock(now, [
          [82 * low, 0.3 * f, 0.09],
          [164 * low, 0.08 * f, 0.05],
        ]);
        this.hiss(now, 0.05, [2100 * low, 900], 0.8, 0.09 * f, 0.08);
        this.hiss(now + 0.075, 0.11, [1500, 3000 * low], 0.7, 0.03 * f);
        return this.hiss(now + 0.16, 0.24, [2600, 1500], 0.8, 0.028 * f, 0.45);
      }
      case 'pick':
        // the shuttle lands in its box, and the reed beats the thread home
        this.knock(now, [
          [236, 0.17, 0.08],
          [612, 0.09, 0.05],
          [1130, 0.05, 0.03],
        ]);
        this.hiss(now + 0.002, 0.05, [1700, 700], 1.4, 0.16, 0.06);
        return this.hiss(now + 0.05, 0.16, [3600, 2400], 0.6, 0.03);
      case 'pop':
        // a stitch gives way
        this.hiss(now, 0.028, [3400, 1500], 2.2, 0.13, 0.1);
        return this.knock(now, [[880, 0.035, 0.035]], 0.2);
      case 'sew':
        // the needle goes through, and the thread is drawn after it
        this.knock(now, [
          [2850, 0.022 * f, 0.05],
          [5200, 0.01 * f, 0.03],
        ]);
        return this.hiss(now + 0.012, 0.085, [1500, 3300], 1.6, 0.055 * f, 0.5);
      case 'turn':
        // labels turn over one after another, and a needle tacks them down
        for (let i = 0; i < 4; i++)
          this.hiss(now + i * 0.07, 0.17, [900 + i * 160, 2500], 0.8, 0.045, 0.35);
        this.knock(now + 0.62, [[2850, 0.02, 0.05]]);
        return this.hiss(now + 0.63, 0.08, [1500, 3200], 1.6, 0.05, 0.5);
      case 'pull':
        // a length of cloth is pulled off
        this.hiss(now, 0.44, [500, 2300], 0.6, 0.12, 0.3);
        return this.hiss(now + 0.05, 0.36, [2400, 4200], 0.8, 0.035, 0.6);
      case 'rivet':
        // copper into copper through two layers of cloth
        this.hiss(now, 0.03, [900, 420], 1.1, 0.2, 0.08);
        return this.knock(now, [
          [196, 0.16, 0.06],
          [1480, 0.035, 0.2],
          [3920, 0.014, 0.12],
        ]);
      case 'sold':
        // the button goes through its hole, and three stitches lock the thread
        this.play('rivet');
        for (let i = 0; i < 3; i++)
          this.hiss(now + 0.2 + i * 0.09, 0.07, [1500, 3300], 1.6, 0.05, 0.5);
        return this.knock(now + 0.5, [
          [988, 0.045, 0.5],
          [1976, 0.014, 0.3],
        ]);
      case 'wrong':
        // the needle meets the seam and does not go through
        this.knock(now, [[150, 0.16, 0.07]]);
        this.hiss(now, 0.05, [700, 380], 1, 0.12, 0.1);
        this.knock(now + 0.13, [[132, 0.13, 0.08]]);
        return this.hiss(now + 0.13, 0.05, [600, 320], 1, 0.09, 0.1);
    }
  }
}

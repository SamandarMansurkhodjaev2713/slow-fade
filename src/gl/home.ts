import { Vector3 } from 'three';
import { onLanguage } from '../content';
import { clamp, follow, mix, smooth, span } from '../motion/ease';
import { Journey } from '../motion/journey';
import type { Cut } from '../state/cuts';
import { marks } from '../state/marks';
import { firstTime } from '../state/store';
import { Bench } from './bench';
import { Director } from './director';
import { Label } from './label';
import { Leg } from './leg';
import { Pair } from './pair';
import { Signs, Words } from './print';
import { type Place, type Shot, TALL, WIDE } from './shots';
import { idle, scaleOf, type Scenery, Stage } from './stage';

const HERO_FOV = 27;
/** The step the pair is caught in while it is still a sheet of cloth: both legs nearly together. */
const STILL = 0.29;
/** The first screen is the middle of the knee: this far down from the waist. */
const KNEE = 0.53;
/** Seconds from one pick to the next, and how much of the picture is woven after each. */
const PICK = 0.37;
const PICKS = [0.06, 0.1, 0.18, 0.31, 0.5, 0.75, 1.02];
/** The reed waits just above the path of the shuttle. */
const REST = 0.0168;

export interface HomeEvents {
  readonly marked: () => void;
  /** One pass of the shuttle, one footfall, or the speed of a hand on the cloth. */
  readonly sound: (what: 'pick' | 'step' | 'rub', force: number) => void;
}
export const startHome = (canvas: HTMLCanvasElement, models: string, events: HomeEvents): Home =>
  new Home(canvas, models, events);

export class Home implements Scenery {
  private readonly stage: Stage;
  private readonly pair: Pair;
  private readonly leg: Leg;
  private readonly bench: Bench;
  private readonly journey = new Journey();
  private readonly director: Director;
  private readonly words = new Words();
  private readonly signs = new Signs();
  private readonly label = new Label();
  private readonly html = document.documentElement;
  private shots: Record<Place, Shot> = WIDE;
  private tall = false;
  private metres = scaleOf(1440);
  private room = 1;
  private place = 0;
  private phase = STILL;
  private strolled = 0;
  private pace = 0;
  private loom = -1;
  private y = scrollY;
  private lastY = scrollY;
  private rush = 0;
  private dirty = 2;
  private age_ = -1;
  private walking = true;
  private shown = 1;
  private readonly under = document.querySelector<HTMLElement>('.under');
  private readonly centre = new Vector3(0.09, 0.5, 0.09);
  private readonly held = new Vector3();
  private readonly aim = new Vector3();
  private baked = false;
  private finished: () => void = () => undefined;
  private readonly done = new Promise<void>((resolve) => (this.finished = resolve));

  constructor(
    canvas: HTMLCanvasElement,
    models: string,
    private readonly events: HomeEvents,
  ) {
    this.stage = new Stage(canvas);
    const { world, calm } = this.stage;
    this.pair = new Pair(world, models);
    // only its shadow is seen: whoever wears it walks on the sunny side of the lens
    this.leg = new Leg(world);
    this.bench = new Bench(world, innerWidth < 700 ? 520 : 900);
    this.bench.setLabel(this.label.texture);
    this.director = new Director(world, this.leg);
    const u = world.uniforms;
    u.uWords.value = this.words.texture;
    u.uSigns.value = u.uSigns2.value = this.signs.get(0);
    if (!calm && scrollY < 20 && firstTime('woven')) this.loom = 0;
    else {
      this.html.classList.add('woven');
      this.finished();
    }
    void this.open();
  }

  /** The cloth is drawn as soon as its own shader is ready; the street is prepared behind it. */
  private async open(): Promise<void> {
    const { world } = this.stage;
    const { renderer, scene, camera } = world;
    for (const part of [...world.street, this.leg.group]) part.visible = false;
    await Promise.all([
      renderer.compileAsync(world.sheet, camera),
      document.fonts.load('800 40px Franklin'),
    ]);
    renderer.initTexture(world.uniforms.uNoise.value);
    world.warm(world.sheet, camera);
    this.leg.point(0, KNEE, 0, this.centre);
    world.uniforms.uKnee.value.set(0, -KNEE);
    world.uniforms.uCentre.value.copy(this.centre);
    this.listen();
    this.stage.play(this);
    this.html.classList.add('live');
    onLanguage(() => this.embroider());
    marks.watch(this.stir);
    addEventListener('scroll', this.stir, { passive: true });
    new ResizeObserver(() => {
      this.journey.measure();
      this.stir();
    }).observe(document.body);
    const compiled = Promise.all([
      renderer.compileAsync(scene, camera),
      renderer.compileAsync(this.bench.scene, this.bench.camera),
    ]);
    await this.done;
    await compiled;
    // one thing at a time, each in a quiet moment: nothing is made while something moves
    const steps: (() => void | Promise<void>)[] = [
      () => this.leg.bake(),
      () => world.warm(this.leg.group, camera),
      ...world.street.map((part) => () => world.warm(part, camera)),
    ];
    for (const step of steps) {
      await idle();
      await step();
    }
    this.baked = true;
    this.html.classList.add('ready');
    this.stir();
    for (const step of [
      () => this.dress('straight'),
      ...[6, 12, 18, 24].map((m) => () => renderer.initTexture(this.signs.get(m))),
      () => world.warm(this.bench.sheet, this.bench.camera),
      () => world.warm(this.bench.yarn, this.bench.camera),
      () => this.embroider(),
      () => this.dress('taper'),
      () => this.dress('wide'),
    ]) {
      await idle();
      await step();
    }
    marks.watch(() => {
      clearTimeout(this.sewing);
      this.sewing = window.setTimeout(() => this.embroider(), 900);
    });
  }
  /** Without its shadow the street is only emptier, so a failed download is not an error. */
  private async dress(cut: Cut): Promise<void> {
    try {
      await this.pair.prepare(cut);
    } catch {
      return;
    }
    await idle();
    this.pair.warm(cut);
    this.stir();
  }
  private sewing = 0;
  /** The label is made as soon as the hand rests, long before anyone turns the cloth over. */
  private embroider(): void {
    this.label.embroider();
    this.stage.world.renderer.initTexture(this.label.texture);
    this.stir();
  }
  private readonly stir = (): void => {
    this.y = scrollY;
    this.dirty = 2;
    this.stage.loop.wake();
  };

  resize(w: number, h: number): void {
    this.tall = w / h < 0.9;
    this.shots = this.tall ? TALL : WIDE;
    this.room = this.tall ? Math.max(1, 0.5 / (w / h)) : Math.max(1, 1.25 / (w / h));
    this.metres = scaleOf(w);
    this.bench.resize(w, h);
    this.journey.measure();
    const title = document.querySelector('.hero h1');
    if (title) this.words.weave(title, this.metres, w, h);
    this.dirty = 2;
  }

  /** Rubbing the first screen: the pointer is a fingertip about six millimetres wide. */
  private listen(): void {
    let last: { x: number; y: number } | null = null;
    let rest = 0;
    addEventListener(
      'pointermove',
      (e) => {
        if (this.place > 0.02 || this.loom >= 0) return void (last = null);
        if (e.target instanceof Element && e.target.closest('header, dialog, a, button')) return;
        const at = {
          x: (e.clientX - this.stage.width / 2) * this.metres,
          y: (this.stage.height / 2 - e.clientY) * this.metres,
        };
        if (last) {
          const way = Math.hypot(at.x - last.x, at.y - last.y);
          const steps = Math.min(24, Math.max(1, Math.ceil(way / 0.0009)));
          for (let i = 1; i <= steps; i++)
            marks.rubClose(
              mix(last.x, at.x, i / steps),
              mix(last.y, at.y, i / steps),
              0.0034,
              0.05,
            );
          marks.rubBody(1, 0.25, 0.53, 0.02, 0.6);
          this.events.sound('rub', way / 0.004);
          clearTimeout(rest);
          rest = window.setTimeout(() => {
            marks.stroke();
            this.events.marked();
          }, 260);
        }
        last = at;
      },
      { passive: true },
    );
    for (const type of ['pointerup', 'pointerleave', 'pointercancel'] as const)
      addEventListener(type, () => (last = null));
    const skip = (): void => this.finish();
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const)
      addEventListener(type, skip, { passive: true });
  }

  tick(dt: number): boolean {
    const { journey, pair, leg, events } = this;
    const { world, calm } = this.stage;
    const u = world.uniforms;
    this.rush = follow(this.rush, Math.abs(this.y - this.lastY) / this.stage.height / dt, 5, dt);
    this.lastY = this.y;
    const target = calm ? Math.round(journey.at(this.y)) : journey.at(this.y);
    this.place = calm ? target : follow(this.place, target, 9, dt);
    if (Math.abs(this.place - target) < 0.0004) this.place = target;
    const t = this.place;
    const weaving = this.weave(dt);
    this.quiet();

    const first = clamp(t);
    const rolled = this.baked ? smooth(span(first, 0.08, 0.6)) : 0;
    const flat = rolled <= 0;
    this.pace = follow(
      this.pace,
      this.walking && !calm && rolled > 0.55 ? 1 + Math.min(1.1, this.rush * 0.5) : 0,
      2.6,
      dt,
    );
    const go = (dt / pair.period) * this.pace;
    if (Math.floor(this.phase * 2) !== Math.floor((this.phase + go) * 2))
      events.sound('step', this.pace);
    this.phase = flat ? STILL : this.phase + go;
    this.strolled += go * pair.stride;
    u.uStroll.value = -this.strolled;
    if (!calm) u.uTime.value += dt;

    const wide = journey.index('wide');
    const covered = this.cover(t - wide, dt);
    if (!covered) {
      this.age(t);
      this.enter(t);
      for (const c of u.uCalm.value) c.set(-9e4, -9e4, -9e4, -9e4);
      journey.speak(t, this.clean);
      if (!flat && pair.cut) pair.pose(this.phase);
      const { uRoll, uPlaced } = leg.uniforms;
      uRoll.value = rolled;
      leg.step(this.phase, this.pace);
      // after two years the leg walks on ahead and leaves the wall to the shadows
      const ahead = clamp(t - journey.index('m24'));
      uPlaced.value.y = ahead * ahead * 1.7;
      const { x, y, z } = leg.point(0, leg.long, 1, this.held);
      u.uFoot.value.set(x, y, z + uPlaced.value.y, flat ? 0 : rolled);
      world.sheet.visible = flat;
      leg.group.visible = !flat && ahead < 1;
      for (const part of world.street) part.visible = !flat;
      // the name was only ever in the cloth of the first screen: it goes back to plain twill as the leg rolls up
      u.uWoven.value = 1 - smooth(span(first, 0.3, 0.55));
      u.uShade.value = smooth(span(first, 0.35, 0.8));
      if (t < 1) this.pullBack(first);
      else {
        const i = Math.min(wide, Math.floor(t));
        this.director.frame(
          this.shot(i),
          this.shot(Math.min(wide, i + 1)),
          i < wide ? t - i : 0,
          this.room,
        );
      }
      if (flat || !pair.cut) u.uHasShadow.value = 0;
      else world.castShadow();
    } else journey.speak(t, () => undefined);
    if (!covered) world.shoot(world.scene, world.camera);
    if (t > wide) {
      const { x, y, z } = u.uSun.value;
      u.uSun.value.set(-0.62, 0.52, 0.62).normalize();
      const shade = u.uShade.value;
      u.uShade.value = u.uHasShadow.value = 0;
      this.bench.draw(!covered);
      u.uSun.value.set(x, y, z);
      u.uShade.value = shade;
    }
    this.dirty--;
    return (
      weaving || this.dirty > 0 || this.place !== target || this.pace > 0.002 || this.rush > 0.01
    );
  }

  /** Tells the wall where the words stand, in pixels counted from the bottom. */
  private readonly clean = (
    slot: 0 | 1,
    share: number,
    box: { left: number; top: number; right: number; bottom: number },
  ): void => {
    const { world, height, ratio } = this.stage;
    // far from its place the patch shrinks to nothing instead of blinking out
    const [mx, my] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
    const [hx, hy] = [(mx - box.left) * share, (my - box.top) * share];
    if (share > 0.02)
      world.uniforms.uCalm.value[slot]?.set(
        (mx - hx) * ratio,
        (height - my - hy) * ratio,
        (mx + hx) * ratio,
        (height - my + hy) * ratio,
      );
  };

  private shot(i: number): Shot {
    const name = this.journey.names[i] as Place | undefined;
    return (name && this.shots[name]) || this.shots.m0;
  }

  /** The two lines under the title leave before the title can run into them. */
  private quiet(): void {
    const show = Math.round(clamp(1.5 - (this.y / this.stage.height) * 14) * 50) / 50;
    if (show === this.shown || !this.under) return;
    this.shown = show;
    this.under.style.opacity = String(show);
    this.under.style.visibility = show ? '' : 'hidden';
  }

  /** From counting threads to a leg on the street in one move along one line. */
  private pullBack(first: number): void {
    const { director } = this;
    const { world, height: h } = this.stage;
    const to = this.shots.m0;
    const near = (h * this.metres) / 2 / Math.tan((HERO_FOV * Math.PI) / 360);
    const swing = smooth(span(first, 0.25, 1));
    const r = Math.exp(
      mix(Math.log(near), Math.log(Math.hypot(to.eye.x, to.eye.z)), smooth(first)),
    );
    const angle = Math.atan2(to.eye.x, to.eye.z) * swing;
    const hold = this.held.copy(this.centre).lerp(director.held(to, this.aim), swing);
    const { camera } = world;
    camera.position.set(
      hold.x + Math.sin(angle) * r,
      hold.y + to.eye.y * swing,
      hold.z + Math.cos(angle) * r,
    );
    camera.lookAt(hold);
    director.lens(mix(HERO_FOV, to.fov, first), to.shift[0] * swing, to.shift[1] * swing, r);
    world.uniforms.uBlur.value = mix(2.4, to.blur, swing);
  }

  /** One cut walks out of the picture and the next one walks in. */
  private enter(t: number): void {
    const { pair } = this;
    const at = this.journey.index('straight');
    const f = t - at;
    const want: Cut = f < 0.5 ? 'straight' : f < 1.5 ? 'taper' : 'wide';
    const ready = pair.has(want);
    if (ready) pair.wear(want);
    const stand = this.stage.world.uniforms.uStand.value;
    if (f <= 0 || !ready) return void stand.set(0, 0, 0);
    const part = f % 1;
    const from = f < 1 ? -3 : -4.6;
    const z =
      f >= 2
        ? smooth(part) * 5
        : part < 0.5
          ? (part * 2) ** 2 * 3.4
          : from * (1 - (part - 0.5) * 2) ** 2;
    stand.set(0, 0, z);
  }

  /**
   * After the last pair the picture is sewn shut from below. What is left is cloth: one thread is
   * drawn out of it, and then the whole sheet is turned over to show the label.
   */
  private cover(f: number, dt: number): boolean {
    if (f <= 0) return false;
    const { bench, tall } = this;
    const b = bench.uniforms;
    const sewn = span(f, 0.05, 0.72);
    const g = clamp(f - 1);
    const out = smooth(span(g, 0, 0.42));
    const turned = smooth(span(g, 0.36, 0.98));
    const near = (this.stage.height * this.metres) / 2;
    const half = Math.exp(
      mix(Math.log(near), Math.log(tall ? 0.125 : 0.1), smooth(span(g, 0.05, 0.6))),
    );
    bench.frame(half);
    b.uView.value.z = mix(-0.75, 1.15, sewn);
    const top = 0.15;
    const fold = mix(top, half * 1.04, turned);
    const lead = tall ? -0.005 : -0.082;
    const pull = (fold - lead + Math.PI * 0.009 - top + fold) * turned;
    b.uFold.value.set(fold, 0.009, Math.max(0, pull), top);
    b.uLabel.value.set(
      tall ? 0 : half * 0.8,
      tall ? 0.066 : 0.093,
      tall ? 0.044 : 0.048,
      tall ? 0.033 : 0.036,
    );
    b.uQuiet.value = mix(1, 0.5, smooth(span(f, 0.6, 1)) * (1 - turned));
    const show = smooth(span(f, 0.62, 1));
    bench.yarn.visible = show > 0 && out < 1;
    this.drift += this.stage.calm ? 0 : dt * 0.25;
    b.uYarn.value.set(0.55 + Math.sin(this.drift) * 0.02, this.drift, 0.35 + 0.25 * show);
    const x = (tall ? 0.05 : 0.46) + (1 - show) * 1.5 + out * 1.6;
    bench.hang(
      x,
      tall ? 0.4 : 0.02,
      tall ? 0.36 : 0.56,
      -0.22,
      tall ? -0.4 : -0.62,
      this.drift * 0.12,
    );
    this.stage.world.uniforms.uDim.value = 1;
    return sewn >= 0.985 && turned <= 0;
  }
  private drift = 0;
  /** The size is on the label, so a new size means a new label. */
  relabel(): void {
    this.embroider();
  }

  /** Months on the cloth and on the wall. */
  private age(t: number): void {
    if (t === this.age_) return;
    this.age_ = t;
    const u = this.stage.world.uniforms;
    const i = Math.max(0, Math.min(this.journey.names.length - 2, Math.floor(t)));
    const [a, b] = [i ? this.shot(i).months : 0, this.shot(i + 1).months];
    const f = t - i;
    u.uYears.value = mix(a, b, f) / 24;
    u.uSigns.value = this.signs.get(b);
    u.uSigns2.value = this.signs.get(a);
    u.uSignMix.value = 1 - smooth(span(f, 0.15, 0.85));
    // half a year turns the street from full leaf to bare twigs and back
    const season = 0.5 + 0.5 * Math.cos((mix(a, b, f) / 12) * 2 * Math.PI);
    u.uSeason.value = season;
    const hero = 1 - smooth(span(t, 0.1, 0.75));
    u.uSun.value
      .set(mix(0.8, 0.86, hero), mix(mix(0.14, 0.18, season), 0.36, hero), 0.42)
      .normalize();
    // close to the cloth the lens is opened up: raw indigo gives back almost nothing
    const open = 1 + hero * 1.25;
    u.uSunColor.value.set(
      mix(1.24, 1.34, season) * open,
      1.2 * open,
      mix(1.16, 1.04, season) * open,
    );
  }

  /**
   * Six picks. The shuttle crosses under the lifted threads, the reed swings down and drives the pick
   * home, and new cloth follows the reed back up: a narrow strip first, then more with every beat.
   */
  private weave(dt: number): boolean {
    const { uLoom, uReed, uDim } = this.stage.world.uniforms;
    if (this.loom < 0) {
      uLoom.value.set(1, 1, 0);
      return false;
    }
    this.loom += dt / PICK;
    const pick = Math.floor(this.loom);
    if (pick >= PICKS.length - 1) {
      this.finish();
      return true;
    }
    const f = this.loom - pick;
    const [width, height] = [this.stage.width * this.metres, this.stage.height * this.metres];
    const row = (n: number): number =>
      Math.round((-height / 2 + (PICKS[n] ?? 1) * height) / 0.00054) * 0.00054;
    const flight = clamp(f / 0.56);
    const down = smooth(span(f, 0.5, 0.68));
    const up = smooth(span(f, 0.7, 1));
    const edge = mix(row(pick), row(pick + 1), up);
    const way = pick % 2 ? -1 : 1;
    const path = width + 0.078;
    const x = way * (flight - 0.5) * path;
    uLoom.value.set(edge, x, way);
    uReed.value.set(mix(REST, 0.0003, down * (1 - up)), (path / (0.56 * PICK)) * 0.011, 0);
    if (f - dt / PICK < 0.68 && f >= 0.68) this.events.sound('pick', pick / PICKS.length);
    uDim.value = 0.5 + 0.5 * smooth(this.loom / 0.8);
    return true;
  }
  /** Any action finishes the cloth at once. */
  private finish(): void {
    if (this.loom < 0) return;
    this.loom = -1;
    this.stage.world.uniforms.uDim.value = 1;
    this.html.classList.add('woven');
    this.finished();
    this.stir();
  }
  setWalking(on: boolean): void {
    this.walking = on;
    this.stir();
  }
}

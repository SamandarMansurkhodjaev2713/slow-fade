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
import { Garment, KNEE, worn } from './garment';
import { Signs, Words } from './print';
import { type Place, type Shot, TALL, WIDE } from './shots';
import { idle, scaleOf, type Scenery, Stage } from './stage';

const HERO_FOV = 27;
const CUT_AT: readonly Cut[] = ['straight', 'taper', 'wide'];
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
/** Rounds of two steps between two numbers: as far as they stand from each other on the wall. */
const ROUNDS = 2;

export const startHome = (canvas: HTMLCanvasElement, models: string, events: HomeEvents): Home =>
  new Home(canvas, models, events);

export class Home implements Scenery {
  private readonly stage: Stage;
  private readonly pair: Garment;
  private readonly bench: Bench;
  private readonly journey = new Journey();
  private readonly director: Director;
  private readonly words = new Words();
  private readonly signs = new Signs();
  private readonly label: Label;
  private readonly html = document.documentElement;
  private shots: Record<Place, Shot> = WIDE;
  private tall = false;
  private metres = scaleOf(1440);
  private room = 1;
  private place = 0;
  /** The pair knows how to walk, and the street under it moves. */
  private strolls = false;
  private round = 0;
  private loom = -1;
  private y = scrollY;
  private lastY = scrollY;
  private rush = 0;
  private dirty = 2;
  private walking = true;
  private away = false;
  private readonly under = document.querySelector<HTMLElement>('.under');
  private readonly centre = new Vector3(0.0715, 0.472, 0.1413);
  private readonly feet = [new Vector3(), new Vector3()] as const;
  /** The pair fades in for whoever scrolled before it had arrived. */
  private known = 0;
  /** Where the mouse is across the screen, -1 to 1: the pair turns a little after it. */
  private lean = 0;
  private leaned = 0;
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
    this.pair = new Garment(world, models, innerWidth >= 700);
    this.label = new Label(world, this.pair);
    this.bench = new Bench(world, innerWidth < 700 ? 520 : 900);
    this.director = new Director(world, this.pair);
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
    for (const part of world.street) part.visible = false;
    const pair = this.pair.load().then(
      () => true,
      () => false,
    );
    await Promise.all([
      world.compile(world.sheet, camera),
      world.compilePage(),
      world.ready,
      document.fonts.load('800 40px Franklin'),
    ]);
    world.warm(world.sheet, camera);
    world.warmPage();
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
    // without the pair the page keeps its cloth, its words and its shop
    if (!(await pair)) return void this.html.classList.add('ready');
    const compiled = Promise.all([
      world.compile(scene, camera),
      world.compile(world.shadowScene, camera, world.shadow),
      world.compile(this.bench.scene, this.bench.camera),
    ]);
    await this.done;
    await compiled;
    // one thing at a time, each in a quiet moment: nothing is made while something moves
    const u = this.pair.uniforms;
    const steps: (() => void)[] = [
      () => u.uRelief.value && renderer.initTexture(u.uRelief.value),
      () => u.uHide.value && renderer.initTexture(u.uHide.value),
      () => u.uLaid.value && renderer.initTexture(u.uLaid.value),
      ...this.pair.sheets('straight').map((sheet) => () => renderer.initTexture(sheet)),
      () => this.embroider(),
      ...[-1, 0, 6, 12, 18, 24].map((m) => () => renderer.initTexture(this.signs.get(m))),
      ...this.pair.meshes.map((part) => () => world.warm(part, camera)),
      () => world.warm(this.label.mesh, camera),
      () => world.warmShadow(),
      ...world.street.map((part) => () => world.warm(part, camera)),
      () => world.warm(this.bench.sheet, this.bench.camera),
      () => world.warm(this.bench.yarn, this.bench.camera),
    ];
    for (const step of steps) {
      await idle();
      step();
      await world.settled();
    }
    this.pair.where(KNEE, this.centre);
    world.uniforms.uCentre.value.copy(this.centre);
    this.baked = true;
    this.known = this.place > 0.05 ? 0 : 1;
    this.html.classList.add('ready');
    this.stir();
    for (const name of ['taper', 'wide'] as const) {
      await idle();
      await this.pair.cut(name).catch(() => undefined);
    }
    await idle();
    await this.pair.learn().catch(() => undefined);
    marks.watch(() => {
      clearTimeout(this.sewing);
      this.sewing = window.setTimeout(() => this.embroider(), 900);
    });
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
        if (e.pointerType === 'mouse') {
          this.lean = (e.clientX / innerWidth) * 2 - 1;
          if (this.place > 0.02) this.stage.loop.wake();
        }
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
    const { journey, pair } = this;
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

    if (this.baked) this.known = calm ? 1 : Math.min(1, this.known + dt * 2.2);
    const first = clamp(t) * smooth(this.known);
    const rolled = smooth(span(first, 0.08, 0.62));
    const flat = rolled <= 0;
    const why = journey.index('why');
    const alive = this.walking && !calm;
    if (alive) u.uTime.value += dt;

    this.leaned = calm || flat ? 0 : follow(this.leaned, this.lean, 3, dt);

    const covered = this.cover(t - why, dt);
    let airy = false;
    if (!covered) {
      const [from, to, k] = this.between(t, why);
      this.age(from, to, k, t);
      for (const c of u.uCalm.value) c.set(-9e4, -9e4, -9e4, -9e4);
      journey.speak(t, this.y, this.clean);
      world.sheet.visible = flat;
      pair.group.visible = !flat;
      this.label.mesh.visible = !flat && t > journey.index('wide');
      for (const part of world.street) part.visible = !flat;
      // the name was only ever in the cloth of the first screen: it goes back to plain twill as the leg rolls up
      u.uWoven.value = 1 - smooth(span(first, 0.3, 0.55));
      u.uRoll.value = rolled;
      const walk = this.step(t, why);
      if (!flat) this.dress(t, 1 - rolled);
      if (t < 1) this.pullBack(first);
      else this.director.frame(this.shots[from], this.shots[to], k, this.room, this.leaned, walk);
      if (flat) u.uHasShadow.value = 0;
      else {
        this.stand();
        world.castShadow(...pair.outline);
      }
      world.shoot(world.scene, world.camera);
      airy = !flat && u.uShade.value > 0.4;
    } else journey.speak(t, this.y, () => undefined);
    const bench = Math.abs(t - why) < 0.97;
    if (bench) {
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
      weaving ||
      this.dirty > 0 ||
      this.place !== target ||
      this.rush > 0.01 ||
      (this.known > 0 && this.known < 1) ||
      Math.abs(this.leaned - (calm || flat ? 0 : this.lean)) > 0.004 ||
      (alive && (airy || bench))
    );
  }

  /**
   * From one number on the wall to the next there are four steps, and the scroll takes them: up the
   * page the pair walks back. Says how much of it is walking now.
   */
  private step(t: number, why: number): number {
    const { pair, stage } = this;
    const { uStroll, uCell, uSigns, uSigns2 } = stage.world.uniforms;
    // the street may only be changed for a longer one while nobody sees it
    if (!this.strolls && pair.walks && !stage.calm && (t < 0.05 || t > why)) this.strolls = true;
    if (!this.strolls) return 0;
    const last = why - 1;
    const f = clamp(t - 1, 0, last - 1);
    const from = Math.min(last - 2, Math.floor(f));
    const k = f - from;
    const gone = smooth(span(k, 0.05, 0.95));
    const share = smooth(span(k, 0.06, 0.28)) * (1 - smooth(span(k, 0.72, 0.94)));
    const round = (from + gone) * ROUNDS;
    if (share > 0.3 && Math.floor(round * 2) !== Math.floor(this.round * 2))
      this.events.sound('step', 0.4 + share * 0.6);
    this.round = round;
    uCell.value = from;
    if (t <= why) {
      uSigns2.value = this.signs.get(from * 6);
      uSigns.value = this.signs.get(from * 6 + 6);
    }
    uStroll.value = -round * Garment.STRIDE;
    const walking = this.walking ? share : 0;
    pair.step(round, walking);
    return walking;
  }
  /** Which two set-ups the page is between, and how far. The thread has no street behind it. */
  private between(t: number, why: number): readonly [Place, Place, number] {
    const names = this.journey.names as readonly Place[];
    const last = names.length - 1;
    const at = (i: number): Place => names[i] ?? 'm0';
    if (t < 1) return ['m0', 'm0', 0];
    if (t < why) return [at(Math.floor(t)), at(Math.min(why - 1, Math.floor(t) + 1)), t % 1];
    if (t < why + 1) return [at(why + 1), at(why + 1), 0];
    return [at(Math.floor(t)), at(Math.min(last, Math.floor(t) + 1)), t % 1];
  }
  /** The legs are taken in or let out in front of you: one pattern, three cuts. */
  private dress(t: number, flat: number): void {
    const f = clamp(t - this.journey.index('straight'), 0, 2);
    const i = Math.min(1, Math.floor(f));
    this.pair.pose(
      CUT_AT[i] ?? 'straight',
      CUT_AT[i + 1] ?? 'wide',
      smooth(span(f - i, 0.15, 0.85)),
      flat,
      this.centre,
    );
  }
  /** Where the hems touch the slabs. */
  private stand(): void {
    const [a, b] = this.feet;
    this.pair.where([1, 0.13, -0.78], a, true);
    this.pair.where([0, 0.13, -0.78], b, true);
    this.stage.world.uniforms.uFeet.value.set(a.x, a.z, b.x, b.z);
  }

  /** Tells the wall where the words stand, in pixels counted from the bottom. */
  private readonly clean = (
    slot: 0 | 1,
    share: number,
    box: { left: number; top: number; right: number; bottom: number },
  ): void => {
    const { world, height, ratio } = this.stage;
    // away from its words the patch wears off along the strokes of the brush
    world.uniforms.uFresh.value.setComponent(slot, share);
    world.uniforms.uCalm.value[slot]?.set(
      box.left * ratio,
      (height - box.bottom) * ratio,
      box.right * ratio,
      (height - box.top) * ratio,
    );
  };

  /** The two lines under the title leave before the title can run into them. */
  private quiet(): void {
    const away = this.y > this.stage.height * 0.05;
    if (away === this.away) return;
    this.away = away;
    this.under?.classList.toggle('off', away);
  }

  /** From counting threads to a pair on the street in one move along one line. */
  private pullBack(first: number): void {
    const { director, pair } = this;
    const { world, height: h } = this.stage;
    const to = this.shots.m0;
    const near = (h * this.metres) / 2 / Math.tan((HERO_FOV * Math.PI) / 360);
    const swing = smooth(span(first, 0.22, 1));
    const far = to.far * this.room;
    const r = Math.exp(mix(Math.log(near), Math.log(far), smooth(first)));
    pair.uniforms.uYaw.value = ((to.yaw + this.leaned * 9) * swing * Math.PI) / 180;
    const hold = pair.place(this.held.copy(this.centre));
    hold.lerp(director.held(to.hold, this.aim), swing);
    director.stand(hold, to.angle * swing, to.rise * swing, r);
    director.lens(mix(HERO_FOV, to.fov, first), to.shift[0] * swing, to.shift[1] * swing, r);
    world.uniforms.uBlur.value = mix(2.4, to.blur, swing);
    world.uniforms.uShade.value = smooth(span(first, 0.35, 0.8));
  }

  /**
   * The picture is sewn shut from below, and what is left is cloth. One thread is drawn out of it.
   * Then the seam is ripped open from the top, and the pair stands there new.
   */
  private cover(f: number, dt: number): boolean {
    if (Math.abs(f) >= 0.97) return false;
    const { bench, tall } = this;
    const b = bench.uniforms;
    const sewn = f < 0 ? span(f, -0.92, -0.3) : 1 - span(f, 0.24, 0.9);
    bench.frame((this.stage.height * this.metres) / 2);
    b.uView.value.z = mix(-0.75, 1.15, sewn);
    const show = f < 0 ? smooth(span(f, -0.36, 0)) : 1 - smooth(span(f, 0.12, 0.42));
    b.uQuiet.value = mix(1, 0.86, show);
    bench.yarn.visible = show > 0;
    this.drift += this.stage.calm ? 0 : dt * 0.25;
    b.uYarn.value.set(0.55 + Math.sin(this.drift) * 0.02, this.drift, 0.35 + 0.25 * show);
    bench.hang(
      (tall ? 0.05 : 0.46) + (1 - show) * 1.5,
      tall ? 0.4 : 0.02,
      tall ? 0.36 : 0.56,
      -0.22,
      tall ? -0.4 : -0.62,
      this.drift * 0.12,
    );
    this.stage.world.uniforms.uDim.value = 1;
    return sewn >= 0.985;
  }
  private drift = 0;
  /** The size is on the label, so a new size means a new label. */
  relabel(): void {
    this.embroider();
  }

  /** Months on the cloth and on the wall. */
  private age(from: Place, to: Place, k: number, t: number): void {
    const u = this.stage.world.uniforms;
    const [a, b] = [this.shots[from].months, this.shots[to].months];
    u.uYears.value = worn(mix(a, b, k));
    const why = this.journey.index('why');
    u.uSigns.value = this.signs.get(t > why ? -1 : b);
    u.uSigns2.value = this.signs.get(t > why ? -1 : a);
    u.uSignMix.value = 1 - smooth(span(k, 0.15, 0.85));
    // half a year turns the street from full leaf to bare twigs and back
    const season = 0.5 + 0.5 * Math.cos((mix(a, b, k) / 12) * 2 * Math.PI);
    u.uSeason.value = season;
    const hero = 1 - smooth(span(t, 0.1, 0.75));
    if (t < 1) {
      this.director.sun(this.shots.m0, this.shots.m0, 0);
      // close to the cloth the light comes over your shoulder and turns to the street with the camera
      u.uSun.value.lerp(this.aim.set(0.82, 0.34, 0.4), hero).normalize();
    }
    // close to the cloth the lens is opened up: raw indigo gives back almost nothing
    const open = mix(1.28, 2.0, hero);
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

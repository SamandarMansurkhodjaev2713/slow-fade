import { Vector2, Vector3 } from 'three';
import { onLanguage } from '../content';
import { clamp, follow, mix, smooth, span } from '../motion/ease';
import { Journey } from '../motion/journey';
import { BY_HEM } from '../state/cuts';
import { marks } from '../state/marks';
import { firstTime } from '../state/store';
import { Bench } from './bench';
import { Director, season } from './director';
import { Label } from './label';
import { Garment, KNEE, worn } from './garment';
import { Signs, things, Words } from './print';
import { LAP, type Place, type Shot, TALL, WIDE } from './shots';
import { breath, idle, scaleOf, type Scenery, Stage } from './stage';
import { painter } from './world';

const HERO_FOV = 27;
/** Seconds from one pick to the next, and how much of the picture is woven after each. */
const PICK = 0.37;
const PICKS = [0.06, 0.1, 0.18, 0.31, 0.5, 0.75, 1.02];
/** The reed waits just above the path of the shuttle. */
const REST = 0.0168;

export interface HomeEvents {
  readonly marked: () => void;
  /** One pass of the shuttle, one footfall, or the speed of a hand on the cloth. */
  readonly sound: (what: 'pick' | 'step' | 'rub', force: number) => void;
  /** The leg has a new width: 0 the narrowest cut, 2 the widest. */
  readonly hem: (at: number) => void;
}
/** Rounds of two steps between two numbers: as far as they stand from each other on the wall. */
const ROUNDS = 3;
/** How much nearer to the wall it stands when there is something to sit on. */
const BACK = 0.42;
const GAP = ROUNDS * Garment.STRIDE;
/** Half a picture at the bottom of the dive, metres: one thread fills it. */
const UPRIGHT = new Vector3(0, 1, 0);
const DEEP = 0.00042;
/** Half a thread. */
const THREAD = 0.00021;
/** From here on the cloth is drawn thread by thread. */
const LENS = [0.0098, 0.0066] as const;

const DAY = new Vector3(0.27, 0.335, 0.46);
const DARK = new Vector3(0.036, 0.062, 0.14);

export const startHome = async (
  canvas: HTMLCanvasElement,
  models: string,
  events: HomeEvents,
): Promise<Home> => {
  const renderer = painter(canvas);
  await breath();
  const stage = new Stage(canvas, renderer);
  await breath();
  return new Home(stage, models, events);
};

export class Home implements Scenery {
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
    private readonly stage: Stage,
    models: string,
    private readonly events: HomeEvents,
  ) {
    const { world, calm } = stage;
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
    // one after the other, with a frame between: together they would hold the page up
    world.warm(world.sheet, camera);
    await breath();
    world.warmPage();
    this.listen();
    await breath();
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
    const u = world.uniforms;
    const p = this.pair.uniforms;
    const steps: (() => void)[] = [
      () => p.uRelief.value && renderer.initTexture(p.uRelief.value),
      () => p.uHide.value && renderer.initTexture(p.uHide.value),
      () => p.uLaid.value && renderer.initTexture(p.uLaid.value),
      ...this.pair.sheets('straight').map((sheet) => () => renderer.initTexture(sheet)),
      () => {
        u.uThings.value = things(innerWidth < 700 ? 240 : 420);
        renderer.initTexture(u.uThings.value);
      },
      () => this.embroider(),
      ...[-1, 0, 6, 12, 18, 24].map((m) => () => renderer.initTexture(this.signs.get(m))),
      ...this.pair.meshes.map((part) => () => world.warm(part, camera)),
      ...this.pair.double.children.map((part) => () => world.warm(part, camera)),
      () => world.warm(this.label.mesh, camera),
      () => world.warmShadow(),
      ...world.street.map((part) => () => world.warm(part, camera)),
      () => world.warm(world.ledge, camera),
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
    // in the order they are met on the way down
    const { pair: denim } = this;
    for (const lesson of [
      () => denim.learn(),
      () => denim.hem(),
      () => denim.rest(),
      () => denim.cut('taper'),
      () => denim.cut('wide'),
    ]) {
      await idle();
      await lesson().catch(() => undefined);
    }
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
    // without waiting for a frame: on a busy machine there may be none for a while
    this.journey.speak(this.y);
    this.stage.loop.wake();
  };

  resize(w: number, h: number): void {
    this.tall = w / h < 0.9;
    this.shots = this.tall ? TALL : WIDE;
    this.room = this.tall ? Math.max(1, 0.5 / (w / h)) : Math.max(1, 1.25 / (w / h));
    this.metres = scaleOf(w);
    this.bench.resize(w, h);
    this.journey.measure();
    this.journey.speak(this.y);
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
    this.grip();
    const skip = (): void => this.finish();
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const)
      addEventListener(type, skip, { passive: true });
  }

  /** The pair can be rubbed wherever it stands: with a pressed mouse, or with a finger going sideways. */
  private grip(): void {
    const walk = document.querySelector<HTMLElement>('.walk');
    const at = new Vector2();
    let down = false;
    let rest = 0;
    const lift = (): void => void (down = false);
    walk?.addEventListener('pointerdown', (e) => {
      if (e.button || (e.target instanceof Element && e.target.closest('a, button'))) return;
      down = true;
      at.set(e.clientX, e.clientY);
    });
    walk?.addEventListener(
      'pointermove',
      (e) => {
        if (!down || !this.pair.ready || this.loom >= 0) return;
        const way = Math.hypot(e.clientX - at.x, e.clientY - at.y);
        if (way < 3) return;
        const { width, height, world } = this.stage;
        const steps = Math.min(6, Math.ceil(way / 14));
        let hit = false;
        for (let i = 1; i <= steps; i++) {
          const [x, y] = [mix(at.x, e.clientX, i / steps), mix(at.y, e.clientY, i / steps)];
          const place = this.pair.touch((x / width) * 2 - 1, 1 - (y / height) * 2, world.camera);
          if (place && marks.rubBody(...place, 0.09, 0.62)) hit = true;
        }
        at.set(e.clientX, e.clientY);
        if (!hit) return;
        this.events.sound('rub', way / 40);
        clearTimeout(rest);
        rest = window.setTimeout(() => marks.stroke(), 260);
      },
      { passive: true },
    );
    for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, lift);
  }

  /** The hand on the leg: where it pulls to, or nothing when it has let go. */
  private hand: number | null = null;
  /** The cut that was picked by hand. Until then the scroll shows all three. */
  private pick: number | null = null;
  private hem = 1;
  private pace = 0;
  pull(to: number | null): void {
    // past the narrowest and the widest the cloth gives less and less
    if (to !== null)
      this.hand =
        to < 0
          ? -0.22 * (1 - Math.exp(to * 2))
          : to > 2
            ? 2 + 0.22 * (1 - Math.exp((2 - to) * 2))
            : to;
    else {
      this.pick = Math.round(clamp(this.hand ?? this.hem, 0, 2));
      this.hand = null;
    }
    this.stir();
  }
  /** Heavy cloth on a hand: it falls behind, swings a little past, and settles. */
  private sew(dt: number): boolean {
    const f = this.journey.through('cuts', this.y);
    const shown = 1 + smooth(span(f, 0.24, 0.42)) - 2 * smooth(span(f, 0.56, 0.8));
    const to = this.hand ?? this.pick ?? shown;
    if (this.stage.calm) this.hem = to;
    else {
      const steps = Math.ceil(dt / 0.008);
      for (let i = 0; i < steps; i++) {
        this.pace +=
          ((to - this.hem) * 130 - this.pace * (this.hand === null ? 13 : 20)) * (dt / steps);
        this.hem += this.pace * (dt / steps);
      }
    }
    if (Math.abs(to - this.hem) < 0.0006 && Math.abs(this.pace) < 0.002)
      [this.hem, this.pace] = [to, 0];
    this.events.hem(this.hem);
    return this.hem !== to || this.pace !== 0;
  }

  tick(dt: number): boolean {
    const { journey, pair } = this;
    const { world, calm } = this.stage;
    const u = world.uniforms;
    this.rush = follow(this.rush, Math.abs(this.y - this.lastY) / this.stage.height / dt, 5, dt);
    this.lastY = this.y;
    const target = calm ? Math.round(journey.at(this.y)) : journey.at(this.y);
    // thrown across several places, the camera does not travel through all of them: it cuts to the
    // last stretch of the way and hurries
    const behind = target - this.place;
    if (Math.abs(behind) > 1.7) this.place = target - Math.sign(behind) * 0.8;
    this.place = calm
      ? target
      : follow(this.place, target, 9 + 9 * Math.max(0, Math.abs(behind) - 0.6), dt);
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

    const sewing = this.sew(dt);
    const f = t - why;
    const half = this.depth(f);
    const cloth = Math.abs(f) < 0.5 && half < LENS[0];
    const street = !cloth || half > LENS[1];
    // never all the way: the last fibres are still there when the shade of the pair comes through
    u.uMilk.value =
      f > 0 ? 0.84 * (f < 0.5 ? smooth(span(f, 0.4, 0.5)) : (1 - span(f, 0.5, 0.55)) ** 2) : 0;
    let [airy, turning, painting] = [false, false, false];
    if (street) {
      const [from, to, k] = this.between(t, why);
      this.age(from, to, k, t, why);
      for (const c of u.uCalm.value) c.set(-9e4, -9e4, -9e4, -9e4);
      // on a phone the words bring their own cloth: the wall keeps its shade
      if (!this.tall) painting = journey.patches(dt, this.clean);
      world.sheet.visible = flat;
      pair.group.visible = !flat;
      this.label.mesh.visible = !flat && t > journey.index('cuts') + 0.02;
      if (this.label.mesh.visible) this.label.hang();
      // this near there is only cloth in the picture
      const deep = f > -1 && f < 0 && half < 0.09;
      for (const part of world.street) part.visible = !flat && !deep;
      // the name was only ever in the cloth of the first screen: it goes back to plain twill as the leg rolls up
      u.uWoven.value = 1 - smooth(span(first, 0.3, 0.55));
      u.uRoll.value = rolled;
      const walk = this.step(t, why);
      turning = this.turn(t, rolled, dt);
      const settling = this.rest(t, why, dt);
      turning ||= settling;
      this.meet(t, why);
      if (!flat) this.dress(f, 1 - rolled);
      if (t < 1) this.pullBack(first);
      else {
        this.director.frame(
          this.shots[from],
          this.shots[to],
          k,
          this.room,
          this.leaned,
          walk,
          to === 'label' ? [this.label.off, true, from === 'label'] : undefined,
        );
        if (f > -1 && f < 0) this.dive(f, half);
      }
      this.evening(this.night);
      if (flat) u.uHasShadow.value = 0;
      else {
        this.stand();
        world.castShadow(...pair.outline);
      }
      world.shoot(world.scene, world.camera);
      airy = !flat && u.uShade.value > 0.4;
    }
    if (cloth) {
      const { x, y, z } = u.uSun.value;
      const [shade, cast, night] = [u.uShade.value, u.uHasShadow.value, u.uNight.value];
      u.uSun.value.set(-0.62, 0.52, 0.62).normalize();
      u.uShade.value = u.uHasShadow.value = u.uNight.value = 0;
      this.thread(f, half, dt);
      this.bench.draw(street);
      u.uSun.value.set(x, y, z);
      [u.uShade.value, u.uHasShadow.value, u.uNight.value] = [shade, cast, night];
    }
    this.dirty--;
    return (
      weaving ||
      sewing ||
      turning ||
      painting ||
      this.dirty > 0 ||
      this.place !== target ||
      this.rush > 0.01 ||
      (this.known > 0 && this.known < 1) ||
      Math.abs(this.leaned - (calm || flat ? 0 : this.lean)) > 0.004 ||
      (alive && (airy || cloth))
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
  /**
   * A year and a half the pair walks with its hem let down. At eighteen months it stops, and while the
   * page goes by the hem is turned up, in two folds.
   */
  private turn(t: number, rolled: number, dt: number): boolean {
    const { pair, journey, stage, director } = this;
    const at = journey.index('m18');
    const unseen = t < 0.05 || t > at + 0.6;
    // it is let down for the first time only while nobody is looking
    const near = [journey.index('m6'), journey.index('m12')].some((i) => Math.abs(t - i) < 0.04);
    if (!this.loose && pair.turns && !stage.calm && (unseen || near)) this.loose = true;
    const to = this.loose && t < at + 0.6 ? span(journey.through('m18', this.y), 0.16, 0.84) : 1;
    this.cuff = unseen || !this.loose ? to : follow(this.cuff, to, 7, dt);
    if (Math.abs(to - this.cuff) < 0.0008) this.cuff = to;
    const lift = pair.turnUp(this.cuff);
    stage.world.uniforms.uStand.value.y = lift * rolled;
    // the lens stands between the two heights, and is down again before the next number
    director.rise = this.loose ? 0.02 * rolled * (1 - smooth(span(t, at, at + 1))) : 0;
    return this.cuff !== to;
  }
  /**
   * At the last number there is a stone to sit on. The pair steps up to it, and while the page goes by
   * it sits down: the cloth folds at the hip and at the knee, always in the same places.
   */
  private rest(t: number, why: number, dt: number): boolean {
    const { pair, journey, stage } = this;
    const { uStand, uLedge, uSat, uTurn, uYaw } = { ...stage.world.uniforms, ...pair.uniforms };
    const at = why - 1;
    const unseen = t < at - (this.strolls ? 1.4 : 0.5) || t > why;
    if (!this.seats && pair.sits && unseen) this.seats = true;
    const there = this.seats && !unseen;
    uLedge.value.set(there ? 1 : 0, this.strolls ? uStand.value.z + this.ahead(why) : 0);
    stage.world.ledge.visible = there;
    uStand.value.x = there ? -BACK * smooth(span(t, at - 0.72, at - 0.08)) : 0;
    const to = there && t > at - 0.04 ? span(journey.through('m24', this.y), 0.12, 0.7) : 0;
    this.sat = unseen || stage.calm ? to : follow(this.sat, to, 6, dt);
    if (Math.abs(to - this.sat) < 0.0008) this.sat = to;
    pair.sit(this.sat);
    // under the thighs, a hand behind the edge of the stone
    pair.place(uSat.value.set(0, 0, -0.35));
    uSat.value.y = smooth(span(this.sat, 0.55, 1));
    uTurn.value = uYaw.value;
    return this.sat !== to;
  }
  private seats = false;
  private sat = 0;
  /** Metres to the last number along the street. */
  private ahead(why: number): number {
    return this.stage.world.uniforms.uStroll.value + (why - 2) * GAP;
  }
  private loose = false;
  private cuff = 1;
  /** Which two set-ups the page is between, and how far. The thread has no street behind it. */
  private between(t: number, why: number): readonly [Place, Place, number] {
    const names = this.journey.names as readonly Place[];
    const last = names.length - 1;
    const at = (i: number): Place => names[i] ?? 'm0';
    if (t < 1) return ['m0', 'm0', 0];
    if (t < why) return [at(Math.floor(t)), at(Math.min(why - 1, Math.floor(t) + 1)), t % 1];
    if (t < why + 1) return ['lime', 'cuts', span(t - why, 0.5, 1)];
    return [at(Math.floor(t)), at(Math.min(last, Math.floor(t) + 1)), t % 1];
  }
  /** The legs are taken in or let out in front of you: one pattern, three cuts. */
  private dress(f: number, flat: number): void {
    if (f < 0) return this.pair.pose('straight', 'straight', 0, flat, this.centre);
    const wide = this.hem >= 1;
    this.pair.pose(
      'straight',
      wide ? BY_HEM[2] : BY_HEM[0],
      Math.abs(this.hem - 1),
      flat,
      this.centre,
    );
  }
  /** At the last number a pair of the first day has been standing all along, and the walk ends beside it. */
  private meet(t: number, why: number): void {
    const { pair, tall, strolls } = this;
    const { world } = this.stage;
    // on this side of the stone, clear of the one that sits down on it
    const [x, stop] = tall ? [-0.4, 0.6] : [-0.4, 0.74];
    const z = strolls ? stop + this.ahead(why) : stop;
    const near =
      t < why - 0.02 &&
      t > 1.5 &&
      (strolls ? z < 3.2 : t > why - 1.4) &&
      this.depth(t - why) > 0.09;
    pair.pairUp(near, x, z);
    world.spread = near ? stop * smooth(span(z, 1.9, 1)) : 0;
    if (!near) return void world.uniforms.uFeet2.value.set(99, 99, 99, 99);
    const [a, b] = this.others;
    const yaw = pair.uniforms.uYaw.value;
    pair.uniforms.uYaw.value = pair.fresh.uYaw.value;
    pair.where([1, 0.13, -0.78], a);
    pair.where([0, 0.13, -0.78], b);
    pair.uniforms.uYaw.value = yaw;
    world.uniforms.uFeet2.value.set(a.x + x, a.z + z, b.x + x, b.z + z);
  }
  private readonly others = [new Vector3(), new Vector3()] as const;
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

  /** Half of what the picture shows, metres: from a pair on the street down to one thread, in one move. */
  private depth(f: number): number {
    if (f <= -1 || f >= 0.5) return 1;
    const top = this.shots.m24;
    const start = top.far * this.room * Math.tan((top.fov * Math.PI) / 360);
    return Math.exp(mix(Math.log(start), Math.log(DEEP), smooth(span(f, -0.96, -0.14))));
  }
  /** The lens goes down along the cloth's own direction until it nearly touches it. */
  private dive(f: number, half: number): void {
    const { director, pair } = this;
    const from = this.shots.m24;
    const tan = Math.tan((from.fov * Math.PI) / 360);
    const turn = smooth(span(f, -0.96, -0.62));
    const hold = director.held(from.hold, this.held);
    hold.lerp(director.held(LAP, this.aim), turn);
    const n = pair.facing(LAP, this.aim);
    const angle = (Math.atan2(n.x, n.z) * 180) / Math.PI;
    const rise = (Math.asin(clamp(n.y, -1, 1)) * 180) / Math.PI;
    // the warp stands upright under the lens, as it does on the workbench that takes over from here
    const up = pair
      .along(LAP, this.aim)
      .lerp(UPRIGHT, 1 - turn)
      .normalize();
    director.stand(hold, mix(from.angle, angle, turn), mix(from.rise, rise, turn), half / tan, up);
    director.lens(from.fov, from.shift[0] * (1 - turn), from.shift[1] * (1 - turn), half / tan);
    this.stage.world.uniforms.uBlur.value = mix(from.blur, 1.5, turn);
  }
  /**
   * One thread has been cut, and its end looks at you: dark round the outside, white in the middle.
   * Going on, the lens enters the white, and there is nothing else.
   */
  private thread(f: number, half: number, dt: number): void {
    const { bench, tall } = this;
    const b = bench.uniforms;
    bench.frame(half);
    // each rub takes a little paint: while it is being read about, the skin of the thread goes white
    const read = this.journey.through('why', this.y, 0.75);
    this.rubbed = this.stage.calm ? read : follow(this.rubbed, read, 5, dt);
    b.uRubbed.value = 0.4 + 0.5 * smooth(span(this.rubbed, 0.45, 1));
    b.uWorn.value = this.pair.wornAt(LAP);
    b.uOver.value =
      f < 0 ? 1 - smooth(span(Math.log(half), Math.log(LENS[1]), Math.log(LENS[0]))) : 1;
    b.uQuiet.value = 1 - 0.98 * smooth(span(f, -0.44, -0.2));
    const into = f > 0 ? span(f, 0.12, 0.5) : 0;
    const aside = smooth(span(f, -0.5, -0.12)) * (1 - smooth(span(f, 0.08, 0.3)));
    // as thick as its neighbours from the start: hair after hair it is pulled up out of the cloth
    const pulled = smooth(span(Math.log(half), Math.log(0.0036), Math.log(0.0016)));
    const size = (THREAD / half) * Math.exp(3.1 * into * into);
    bench.yarn.visible = half < 0.0036;
    this.drift += this.stage.calm ? 0 : dt * 0.25;
    b.uYarn.value.set(0.55 + Math.sin(this.drift) * 0.02, this.drift, 0.35 + 0.25 * aside);
    bench.hang(
      (tall ? 0.05 : 0.46) * aside,
      (tall ? 0.36 : 0.02) * aside,
      size * (tall ? 0.78 : 1.12) * mix(0.94, 1.12, this.rubbed),
      -0.22 * aside,
      (tall ? -0.4 : -0.62) * aside,
      this.drift * 0.12 + this.rubbed * 0.5,
      mix(-0.5 * size, 0.9, pulled),
    );
    this.stage.world.uniforms.uDim.value = 1;
  }
  private drift = 0;
  private rubbed = 0;
  private night = 0;
  /** The size is on the label, so a new size means a new label. */
  relabel(): void {
    this.embroider();
  }

  /** Months on the cloth and on the wall. */
  private age(from: Place, to: Place, k: number, t: number, why: number): void {
    const u = this.stage.world.uniforms;
    const [a, b] = [this.shots[from].months, this.shots[to].months];
    const months = mix(a, b, k);
    // the last half year comes out while it sits: where the cloth folds
    const held = this.seats && b === 24 && t < why ? mix(3 * k, 0, this.sat) : 0;
    u.uYears.value = worn(months - held);
    u.uSigns.value = this.signs.get(t > why ? -1 : b);
    u.uSigns2.value = this.signs.get(t > why ? -1 : a);
    u.uSignMix.value = 1 - smooth(span(k, 0.15, 0.85));
    // half a year turns the street from full leaf to bare twigs and back
    const leaf = season(months, u.uGround.value);
    u.uSeason.value = leaf;
    u.uGround.value.z = t > why ? 1 : 0;
    const hero = 1 - smooth(span(t, 0.1, 0.75));
    if (t < 1) {
      this.director.sun(this.shots.m0, this.shots.m0, 0);
      // close to the cloth the light comes over your shoulder and turns to the street with the camera
      u.uSun.value.lerp(this.aim.set(0.82, 0.34, 0.4), hero).normalize();
    }
    // close to the cloth the lens is opened up: raw indigo gives back almost nothing
    const open = mix(1.28, 2.0, hero) * (t > why ? 1.16 : 1);
    u.uSunColor.value.set(mix(1.24, 1.34, leaf) * open, 1.2 * open, mix(1.16, 1.04, leaf) * open);
    this.night = smooth(span(months, 13, 15.4)) * (1 - smooth(span(months, 20.2, 22.6)));
  }
  /**
   * The second winter is walked through at night. Lamps stand as far apart as the numbers: under each
   * the pair is lit from above, and its shadow swings round it; between them it is only an outline.
   */
  private evening(night: number): void {
    const u = this.stage.world.uniforms;
    u.uNight.value = night;
    u.uSky.value.copy(DAY).lerp(DARK, night);
    u.uBounce.value.set(0.46, 0.45, 0.44).multiplyScalar(1 - 0.93 * night);
    if (!night) return;
    // it hangs a little ahead of the number, so that the leg has a lit side and a dark one
    const off = u.uStroll.value + 0.8;
    const z = off - Math.round(off / GAP) * GAP;
    u.uLamp.value.set(1.35, 2.9, z);
    u.uLampColor.value.set(0.92, 0.7, 0.46);
    u.uWindow.value = u.uStroll.value + 2.5 * GAP;
    const near = 1 - smooth(span(Math.abs(z), 0.75, GAP / 2));
    const way = this.aim.set(1.35, 2.35, z).normalize();
    u.uSun.value.lerp(way, night).normalize();
    const c = u.uSunColor.value;
    c.set(mix(c.x, 1.14 * near, night), mix(c.y, 1.2 * near, night), mix(c.z, 1.32 * near, night));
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

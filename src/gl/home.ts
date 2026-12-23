import { Vector3 } from 'three';
import { clamp, follow, mix, smooth, span } from '../motion/ease';
import { Journey } from '../motion/journey';
import { Loop } from '../motion/loop';
import { marks } from '../state/marks';
import { firstTime } from '../state/store';
import type { Cut } from '../state/cuts';
import { Director } from './director';
import { brand, Signs, Words } from './print';
import { type Place, type Shot, TALL, WIDE } from './shots';
import { World } from './world';

/** Warp threads across the first screen on a wide window: few enough to count, enough for letters. */
const THREAD_PX = 9.2;
const PITCH = 0.00043;
const HERO_FOV = 27;
/** The step the pair is caught in while it is still a sheet of cloth: both legs nearly together. */
const STILL = 0.29;

export interface HomeEvents {
  readonly marked: () => void;
  readonly ready: () => void;
}

export function startHome(canvas: HTMLCanvasElement, models: string, events: HomeEvents): Home {
  return new Home(canvas, models, events);
}

export class Home {
  readonly world: World;
  private readonly journey = new Journey();
  private readonly director: Director;
  private readonly words = new Words();
  private readonly signs = new Signs();
  private readonly loop: Loop;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly html = document.documentElement;
  private shots: Record<Place, Shot> = WIDE;
  private metres = PITCH / THREAD_PX;
  private room = 1;
  private place = 0;
  private phase = STILL;
  private strolled = 0;
  private pace = 0;
  private loom = -1;
  private lastY = scrollY;
  private rush = 0;
  private drawn = false;
  private dirty = 2;
  private cost = 0;
  private ratio = 1;
  private readonly centre = new Vector3(0.09, 0.5, 0.09);
  walking = true;

  constructor(
    canvas: HTMLCanvasElement,
    models: string,
    private readonly events: HomeEvents,
  ) {
    this.world = new World(canvas, models);
    this.director = new Director(this.world);
    const u = this.world.uniforms;
    u.uWords.value = this.words.texture;
    u.uSigns.value = this.signs.texture;
    u.uBrand.value = brand();
    this.signs.paint('0', '0');
    this.loop = new Loop((dt) => this.tick(dt));
    if (!this.calm && scrollY < 20 && firstTime('woven')) this.loom = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
    addEventListener('scroll', this.stir, { passive: true });
    marks.watch(this.stir);
    void document.fonts.ready.then(() => this.resize());
    void this.dress('straight');
    this.listen();
  }
  private readonly stir = (): void => {
    this.dirty = 2;
    this.loop.wake();
  };

  async dress(cut: Cut): Promise<void> {
    try {
      const walk = await this.world.fetchWalk(cut);
      this.world.wear(walk);
      this.world.pose({ phase: this.phase, rolled: 1 });
      this.director.learn();
      this.world.point(this.world.vertex(1, 68, 11), this.centre);
      this.html.classList.add('ready');
      this.events.ready();
    } catch {
      // the street and the cloth stay, and the words carry the rest
      this.html.classList.add('ready', 'bare');
    }
    this.stir();
  }

  private resize(): void {
    const [w, h] = [innerWidth, innerHeight];
    const tall = w / h < 0.9;
    this.shots = tall ? TALL : WIDE;
    this.room = tall ? Math.max(1, 0.5 / (w / h)) : Math.max(1, 1.25 / (w / h));
    const px = clamp(w / 62, 5.6, THREAD_PX);
    this.metres = PITCH / px;
    this.ratio = Math.min(devicePixelRatio, tall ? 2 : 1.75);
    this.world.resize(w, h, this.ratio);
    this.journey.measure();
    const title = document.querySelector('.hero h1');
    if (title) this.words.weave(title, this.metres, w, h);
    this.stir();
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
          x: (e.clientX - innerWidth / 2) * this.metres,
          y: (innerHeight / 2 - e.clientY - scrollY) * this.metres,
        };
        if (last) {
          const way = Math.hypot(at.x - last.x, at.y - last.y);
          const steps = Math.min(24, Math.max(1, Math.ceil(way / 0.0009)));
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            marks.rubClose(mix(last.x, at.x, t), mix(last.y, at.y, t), 0.0034, 0.05);
          }
          marks.rubBody(1, 19 / 76, this.kneeShare(), 0.02, 0.6);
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
  }
  private kneeShare(): number {
    return -this.world.uniforms.uKnee.value.y;
  }

  private tick(dt: number): boolean {
    const { world, journey, director, calm } = this;
    const u = world.uniforms;
    const y = scrollY;
    this.rush = follow(this.rush, Math.abs(y - this.lastY) / innerHeight / dt, 5, dt);
    this.lastY = y;
    const target = calm ? Math.round(journey.at(y)) : journey.at(y);
    this.place = follow(this.place, target, 9, dt);
    if (Math.abs(this.place - target) < 0.0004) this.place = target;
    const t = this.place;
    const weaving = this.weave(dt);

    const first = clamp(t);
    const rolled = world.walk ? span(first, 0.1, 0.7) : 0;
    const flat = rolled <= 0;
    this.pace = follow(
      this.pace,
      this.walking && !calm && rolled > 0.55 ? 1 + Math.min(1.1, this.rush * 0.5) : 0,
      2.6,
      dt,
    );
    const { walk } = world;
    if (walk) {
      const go = (dt / walk.period) * this.pace;
      this.phase += go;
      this.strolled += go * walk.stride;
      if (flat) this.phase = STILL;
    }
    u.uStroll.value = -this.strolled;
    u.uTime.value += dt * (calm ? 0 : 1);

    this.age(t);
    if (!flat) world.pose({ phase: this.phase, rolled });
    world.sheet.visible = flat;
    world.jeans.visible = !flat;
    for (const part of world.street) part.visible = !flat;
    u.uCentre.value.copy(this.centre);
    // the name was only ever in the first screen's cloth: it goes back to plain twill as the leg rolls up
    u.uWoven.value = 1 - smooth(span(first, 0.3, 0.55));
    this.quiet(first);
    u.uShade.value = smooth(span(first, 0.35, 0.8));

    if (t < 1) this.pullBack(first);
    else {
      const i = Math.min(journey.names.length - 2, Math.floor(t));
      director.frame(this.shot(i), this.shot(i + 1), t - i, this.room);
    }
    if (flat) u.uHasShadow.value = 0;
    else world.castShadow();
    world.draw();
    if (!this.drawn) {
      this.drawn = true;
      this.html.classList.add('live');
    }
    this.adapt(dt, !flat);
    this.dirty--;
    return (
      weaving || this.dirty > 0 || this.place !== target || this.pace > 0.002 || this.rush > 0.01
    );
  }

  /** The two lines under the title leave before the title can run into them. */
  private quiet(first: number): void {
    const show = Math.round(clamp(1 - first * 14) * 50) / 50;
    if (show === this.shown || !this.under) return;
    this.shown = show;
    this.under.style.opacity = String(show);
  }
  private shown = 1;
  private readonly under = document.querySelector<HTMLElement>('.under');

  private shot(i: number): Shot {
    const name = this.journey.names[i] as Place | undefined;
    return (name && this.shots[name]) || this.shots.m0;
  }

  /** From counting threads to the whole pair in one move along one line. */
  private pullBack(first: number): void {
    const { world, director } = this;
    const to = this.shots.m0;
    const height = innerHeight * this.metres;
    const near = height / 2 / Math.tan((HERO_FOV * Math.PI) / 360);
    const k = first;
    const far = Math.hypot(to.eye.x, to.eye.z) * this.room;
    const swing = smooth(span(k, 0.35, 1));
    const r = Math.exp(mix(Math.log(near), Math.log(far), smooth(k) * 0.55 + k * 0.45));
    const angle = Math.atan2(to.eye.x, to.eye.z) * swing;
    const hold = this.held.copy(this.centre);
    if (world.walk && k > 0.1) world.point(world.vertex(1, 68, 11), hold);
    hold.lerp(this.aim.set(0, 0.54, 0), smooth(span(k, 0.3, 0.95)));
    const { camera } = world;
    camera.position.set(
      hold.x + Math.sin(angle) * r,
      hold.y + to.eye.y * swing,
      hold.z + Math.cos(angle) * r,
    );
    camera.lookAt(hold);
    director.lens(mix(HERO_FOV, to.fov, k), to.shift[0] * swing, to.shift[1] * swing, r);
    world.uniforms.uBlur.value = 1.5 * (1 - swing);
  }
  private readonly held = new Vector3();
  private readonly aim = new Vector3();

  /** Months on the cloth and on the wall. */
  private age(t: number): void {
    const u = this.world.uniforms;
    const i = Math.max(0, Math.min(this.journey.names.length - 2, Math.floor(t)));
    const [a, b] = [i ? this.shot(i).months : 0, this.shot(i + 1).months];
    const f = t - i;
    u.uYears.value = mix(a, b, f) / 24;
    this.signs.paint(String(b), String(a));
    u.uSignMix.value = 1 - smooth(span(f, 0.15, 0.85));
    // half a year turns the street from full leaf to bare twigs and back
    const season = 0.5 + 0.5 * Math.cos((mix(a, b, f) / 12) * 2 * Math.PI);
    u.uSeason.value = season;
    const hero = 1 - smooth(span(t, 0.1, 0.75));
    u.uSun.value
      .set(mix(0.8, 0.86, hero), mix(mix(0.14, 0.18, season), 0.36, hero), mix(0.42, 0.42, hero))
      .normalize();
    // close to the cloth the lens is opened up: raw indigo gives back almost nothing
    const open = 1 + hero * 1.25;
    u.uSunColor.value.set(
      mix(1.24, 1.34, season) * open,
      mix(1.2, 1.2, season) * open,
      mix(1.16, 1.04, season) * open,
    );
  }

  /** Two and a half seconds at the loom: the first picks are slow enough to follow, then it runs. */
  private weave(dt: number): boolean {
    const { uLoom, uDim } = this.world.uniforms;
    if (this.loom < 0) {
      uLoom.value.set(1, 1, 0);
      return false;
    }
    if (!this.html.classList.contains('fonts')) return true;
    this.loom += dt;
    const width = innerWidth * this.metres;
    const height = innerHeight * this.metres;
    const s = this.loom;
    const rows = height / 0.00054;
    const beat = 0.42 * Math.exp(-s * 1.4) + 0.05;
    const done = clamp((s / 2.3) ** 2.6);
    const row = done * rows * 1.05;
    this.shuttle += dt / beat;
    const pass = this.shuttle % 1;
    const way = Math.floor(this.shuttle) % 2 ? -1 : 1;
    uLoom.value.set(
      -height * 0.42 + Math.floor(row) * 0.00054,
      way * (pass - 0.5) * (width + 0.05),
      done < 0.96 ? 1 : 0,
    );
    uDim.value = smooth(s / 0.35);
    if (done >= 1) this.skip();
    return true;
  }
  private shuttle = 0;
  /** Any action finishes the cloth at once. */
  skip(): void {
    if (this.loom < 0) return;
    this.loom = -1;
    this.world.uniforms.uDim.value = 1;
    this.html.classList.add('woven');
    this.stir();
  }

  /** Slow machines get fewer pixels, not fewer frames. */
  private adapt(dt: number, busy: boolean): void {
    if (!busy) return;
    this.cost = follow(this.cost, dt, 1.2, dt);
    if (this.cost > 0.024 && this.ratio > 0.8) {
      this.ratio = Math.max(0.8, this.ratio * 0.85);
      this.cost = 0.014;
      this.world.resize(innerWidth, innerHeight, this.ratio);
    }
  }
  setWalking(on: boolean): void {
    this.walking = on;
    this.stir();
  }
}

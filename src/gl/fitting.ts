import { MathUtils, Vector3 } from 'three';
import { onLanguage } from '../content';
import { follow, smooth } from '../motion/ease';
import type { Cut } from '../state/cuts';
import { Director, season } from './director';
import { Garment, worn } from './garment';
import { Signs } from './print';
import { type Scenery, Stage } from './stage';

/** How far each pair is turned to begin with: every cut from the side where it differs most. */
const FIRST: Readonly<Record<Cut, number>> = { straight: 0.52, taper: 0.2, wide: 0.36 };
const WHOLE = { at: [-0.02, 0.505, 0] } as const;

/** The fitting room is the same street: you turn the pair and choose how long it was worn. */
export class Fitting implements Scenery {
  private readonly stage: Stage;
  private readonly pair: Garment;
  private readonly director: Director;
  private readonly signs = new Signs();
  private angle: number;
  private wanted: number;
  private months = 0;
  private aged = 0;
  private coming = 0;
  private going = 0;
  private turn = 1;
  private seen = true;
  private walking = true;
  private readonly hold = new Vector3();
  private readonly feet = [new Vector3(), new Vector3()] as const;

  constructor(
    canvas: HTMLCanvasElement,
    models: string,
    private readonly cut: Cut,
  ) {
    this.angle = this.wanted = FIRST[cut];
    this.stage = new Stage(canvas);
    const { world } = this.stage;
    this.pair = new Garment(world, models, innerWidth >= 700);
    this.director = new Director(world, this.pair);
    this.pair.group.visible = true;
    world.uniforms.uRoll.value = 1;
    world.sheet.visible = false;
    world.uniforms.uSigns.value = world.uniforms.uSigns2.value = this.signs.get(0);
    world.uniforms.uWoven.value = 0;
    for (const c of world.uniforms.uCalm.value) c.set(-9e4, -9e4, -9e4, -9e4);
    void this.open();
  }
  private async open(): Promise<void> {
    const { world, loop } = this.stage;
    const { renderer, scene, camera } = world;
    try {
      await document.fonts.load('800 40px Franklin');
      await this.pair.load();
      await this.pair.cut(this.cut).catch(() => undefined);
      this.pair.pose('straight', this.cut, 1, 0);
      await Promise.all([
        world.compile(scene, camera),
        world.compile(world.shadowScene, camera, world.shadow),
        world.ready,
      ]);
    } catch {
      // the photograph of the pair stays where it is
      return;
    }
    // it has taken so long that the photograph is being used already
    if (document.documentElement.classList.contains('flat')) return;
    world.warm(scene, camera);
    world.warmShadow();
    this.stage.play(this);
    document.documentElement.classList.add('live', 'ready');
    onLanguage(() => loop.wake());
    new IntersectionObserver(([e]) => {
      this.seen = e?.isIntersecting ?? true;
      if (this.seen) loop.wake();
    }).observe(renderer.domElement);
  }
  resize(): void {
    this.stage.loop.wake();
  }
  setMonths(m: number): void {
    this.months = m;
    this.stage.loop.wake();
  }
  setWalking(on: boolean): void {
    this.walking = on;
    this.stage.loop.wake();
  }
  /** Turns by a share of a full circle and says how many degrees from the front it is now. */
  spin(by: number): number {
    this.wanted += by * Math.PI * 2;
    this.stage.loop.wake();
    return MathUtils.euclideanModulo(
      Math.round(((this.wanted - FIRST[this.cut]) * 180) / Math.PI),
      360,
    );
  }

  tick(dt: number): boolean {
    const { world, calm, width, height } = this.stage;
    const { pair, director, signs } = this;
    const u = world.uniforms;
    const walks = this.walking && !calm;
    this.angle = calm ? this.wanted : follow(this.angle, this.wanted, 7, dt);
    this.aged = calm ? this.months : follow(this.aged, this.months, 5, dt);
    if (walks) {
      u.uTime.value += dt;
    }
    u.uYears.value = worn(this.aged);
    if (this.months !== this.coming && this.turn >= 1) {
      [this.going, this.coming, this.turn] = [this.coming, this.months, 0];
      signs.keep(this.going, this.coming);
      u.uSigns.value = signs.get(this.coming);
      u.uSigns2.value = signs.get(this.going);
    }
    this.turn = Math.min(1, this.turn + dt * (calm ? 99 : 3.2));
    u.uSignMix.value = 1 - smooth(this.turn);
    const leaf = season(this.aged, u.uGround.value);
    u.uSeason.value = leaf;
    // from the side, as on the front page: the folds have to be read
    u.uSun.value.set(0.31, 0.44 + 0.05 * leaf, 0.84).normalize();
    pair.pose('straight', this.cut, 1, 0);
    // a narrow frame steps back, so that the pair never touches its edges
    // on a short phone the labels of the header take more of the picture
    const short = width < 700 ? Math.min(1, Math.max(0, (680 - height) / 160)) : 0;
    const far = 3.15 * Math.max(1, 0.6 / (width / height)) * (1 + 0.09 * short);
    pair.uniforms.uYaw.value = (80 * Math.PI) / 180 - this.angle;
    director.stand(director.held(WHOLE, this.hold), 80, 3, far);
    // above the tape with the months
    director.lens(27, 0, 0.16, far);
    pair.where([1, 0.13, -0.78], this.feet[0]);
    pair.where([0, 0.13, -0.78], this.feet[1]);
    u.uFeet.value.set(this.feet[0].x, this.feet[0].z, this.feet[1].x, this.feet[1].z);
    u.uBlur.value = 0.4;
    world.castShadow(...pair.outline);
    world.shoot(world.scene, world.camera);
    const moving =
      this.turn < 1 ||
      Math.abs(this.angle - this.wanted) > 0.001 ||
      Math.abs(this.aged - this.months) > 0.01;
    return this.seen && (walks || moving);
  }
}

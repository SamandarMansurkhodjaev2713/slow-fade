import { MathUtils, Vector3 } from 'three';
import { onLanguage } from '../content';
import { follow, smooth } from '../motion/ease';
import type { Cut } from '../state/cuts';
import { Leg } from './leg';
import { Pair } from './pair';
import { Signs } from './print';
import { type Scenery, Stage } from './stage';

const FOV = 26;
const FIRST = 0.1;

/** The fitting room is the same street: the pair walks, you go round it and choose how long it was worn. */
export class Fitting implements Scenery {
  private readonly stage: Stage;
  private readonly pair: Pair;
  private readonly leg: Leg;
  private readonly signs = new Signs();
  private angle = FIRST;
  private wanted = FIRST;
  private months = 0;
  private aged = 0;
  private phase = 0.1;
  private strolled = 0;
  private coming = 0;
  private going = 0;
  private turn = 1;
  private seen = true;
  private walking = true;
  private readonly hold = new Vector3();

  constructor(
    canvas: HTMLCanvasElement,
    models: string,
    private readonly cut: Cut,
  ) {
    this.stage = new Stage(canvas);
    const { world } = this.stage;
    this.pair = new Pair(world, models);
    this.leg = new Leg(world);
    this.leg.sew(cut);
    this.leg.uniforms.uRoll.value = 1;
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
      await Promise.all([this.pair.prepare(this.cut), document.fonts.load('800 40px Franklin')]);
      this.pair.wear(this.cut);
      this.pair.pose(this.phase);
      this.leg.bake();
      await Promise.all([
        renderer.compileAsync(scene, camera),
        renderer.compileAsync(world.shadowScene, camera),
      ]);
    } catch {
      // the photograph of the pair stays where it is
      return;
    }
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
    return MathUtils.euclideanModulo(Math.round(((this.wanted - FIRST) * 180) / Math.PI), 360);
  }

  tick(dt: number): boolean {
    const { world, calm, width, height } = this.stage;
    const { pair, leg, signs } = this;
    const u = world.uniforms;
    const walks = this.walking && !calm;
    this.angle = calm ? this.wanted : follow(this.angle, this.wanted, 7, dt);
    this.aged = calm ? this.months : follow(this.aged, this.months, 5, dt);
    if (walks) {
      const go = dt / pair.period;
      this.phase += go;
      this.strolled += go * pair.stride;
      u.uTime.value += dt;
    }
    u.uStroll.value = -this.strolled;
    u.uYears.value = this.aged / 24;
    if (this.months !== this.coming && this.turn >= 1) {
      [this.going, this.coming, this.turn] = [this.coming, this.months, 0];
      signs.keep(this.going, this.coming);
      u.uSigns.value = signs.get(this.coming);
      u.uSigns2.value = signs.get(this.going);
    }
    this.turn = Math.min(1, this.turn + dt * (calm ? 99 : 3.2));
    u.uSignMix.value = 1 - smooth(this.turn);
    const season = 0.5 + 0.5 * Math.cos((this.aged / 12) * 2 * Math.PI);
    u.uSeason.value = season;
    u.uSun.value.set(0.8, 0.14 + 0.04 * season, 0.42).normalize();
    pair.pose(this.phase);
    leg.step(this.phase, walks ? 0.6 : 0);
    leg.uniforms.uPlaced.value.x = -this.angle;

    const aspect = width / height;
    // a narrow frame steps back, so that the leg never fills it from edge to edge
    const far = 1.42 * Math.max(1, 0.8 / aspect);
    const { camera } = world;
    camera.fov = FOV;
    camera.aspect = aspect;
    camera.near = 0.1;
    camera.far = 95;
    leg.point(0, 0.335, 0.5, this.hold);
    camera.position.set(0.09 + far * 0.62, this.hold.y + 0.06, far * 0.78);
    camera.lookAt(0.05, this.hold.y, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    u.uBlur.value = 0.8;
    world.castShadow();
    world.shoot(world.scene, camera);
    const moving =
      this.turn < 1 ||
      Math.abs(this.angle - this.wanted) > 0.001 ||
      Math.abs(this.aged - this.months) > 0.01;
    return this.seen && (walks || moving);
  }
}

import { MathUtils, Vector3 } from 'three';
import { mix, smooth, span } from '../motion/ease';
import type { Garment, Spot } from './garment';
import type { Hold, Shot } from './shots';
import type { World } from './world';

const RAD = Math.PI / 180;
const log = (a: number, b: number, t: number): number => Math.exp(mix(Math.log(a), Math.log(b), t));

const UP = new Vector3(0, 1, 0);
const BODY: Hold = { at: [0, 0.5, 0] };

const isSpot = (hold: Hold): hold is Spot => Array.isArray(hold);

/** What lies on the slabs so many months after a June: snow in winter, dry leaves from autumn on. */
export function season(months: number, ground: Vector3): number {
  const turn = months % 12;
  ground.x = smooth(span(turn, 4.3, 5.6)) * (1 - smooth(span(turn, 7, 8.6)));
  ground.y = smooth(span(turn, 1, 3.2)) * (1 - 0.6 * smooth(span(turn, 8, 11)));
  return 0.5 + 0.5 * Math.cos((months / 12) * 2 * Math.PI);
}

/** Turns the pair, the sun and the camera from one set-up to the next. */
export class Director {
  /** How high the lens takes the pair to stand. */
  rise = 0;
  private readonly a = new Vector3();
  private readonly b = new Vector3();

  constructor(
    private readonly world: World,
    private readonly pair: Garment,
  ) {}

  held(hold: Hold, out: Vector3): Vector3 {
    const at = isSpot(hold) ? this.pair.where(hold, out) : this.pair.place(out.set(...hold.at));
    // a pair with its hem let down stands higher: the lens does not nod when the hem is turned up
    at.y += this.rise - this.world.uniforms.uStand.value.y;
    return at;
  }
  /** Low and from the side: noon would iron the folds flat. */
  sun(from: Shot, to: Shot, t: number): void {
    const [a, h] = [mix(from.sun[0], to.sun[0], t) * RAD, mix(from.sun[1], to.sun[1], t) * RAD];
    this.world.uniforms.uSun.value.set(
      Math.sin(a) * Math.cos(h),
      Math.sin(h),
      Math.cos(a) * Math.cos(h),
    );
  }

  /** `walk`: how much of the pair is walking. Then it turns along the wall, a little towards the lens, and the lens steps back to see it whole. */
  frame(
    from: Shot,
    to: Shot,
    t: number,
    room: number,
    lean = 0,
    walk = 0,
    off?: readonly [by: Vector3, to: boolean, from: boolean],
  ): void {
    // a tall screen has no room for a stride from the side: there it comes towards the lens
    const tall = this.world.camera.aspect < 0.9;
    const { a, b } = this;
    const k = smooth(t);
    // whole, it turns by a hand's breadth; close to the lens, by a finger's
    const free = mix(Math.min(9, from.far * 4), Math.min(9, to.far * 4), k);
    this.pair.uniforms.uYaw.value =
      (mix(mix(from.yaw, to.yaw, k), tall ? 50 : 24, walk) + lean * free) * RAD;
    this.held(from.hold, a);
    this.held(to.hold, b);
    // what it looks at may sit higher or lower on this cut (only ever across the pair's own axis)
    if (off?.[1]) b.y += off[0].y;
    if (off?.[2]) a.y += off[0].y;
    a.lerp(b, k).lerp(this.held(BODY, b), walk);
    this.sun(from, to, k);
    // distance changes in proportion, the way an eye judges it; between two close-ups it steps back
    const near = Math.max(from.far, to.far) < 1.2 ? 0.45 : 0;
    const far = (s: Shot): number => s.far * (s.far > 1.5 ? room : 1);
    const close = log(far(from), far(to), k) + near * Math.sin(Math.PI * k) * (1 - walk);
    const r = mix(close, Math.max(close, tall ? 2.5 : 2.3 * room), walk);
    this.stand(a, mix(from.angle, to.angle, k), mix(from.rise, to.rise, k), r);
    this.lens(
      mix(from.fov, to.fov, k),
      mix(from.shift[0], to.shift[0], k) * (1 - walk * (tall ? 1 : 0)),
      mix(mix(from.shift[1], to.shift[1], k), 0.03, tall ? walk : 0),
      r,
    );
    this.world.uniforms.uBlur.value = mix(mix(from.blur, to.blur, k), 0.3, walk);
    this.world.uniforms.uShade.value = mix(0.3, 1, smooth(span(r, 0.8, 2.2)));
  }
  /** Looks at a point from an angle, a height and a distance. `up` is what stands upright in the picture. */
  stand(at: Vector3, angle: number, rise: number, r: number, up = UP): void {
    const { camera } = this.world;
    camera.up.copy(up);
    const [y, p] = [angle * RAD, rise * RAD];
    camera.position.set(
      // the wall is a metre from the pair, and the lens may not pass through it
      Math.max(-1, at.x + Math.sin(y) * Math.cos(p) * r),
      Math.max(0.05, at.y + Math.sin(p) * r),
      at.z + Math.cos(y) * Math.cos(p) * r,
    );
    camera.lookAt(at);
  }
  lens(fov: number, right: number, up: number, distance: number): void {
    const { camera } = this.world;
    camera.fov = fov;
    camera.near = MathUtils.clamp(distance * 0.12, 0.002, 0.2);
    camera.far = 95;
    camera.updateProjectionMatrix();
    const m = camera.projectionMatrix.elements;
    m[8] = -right;
    m[9] = -up;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }
}

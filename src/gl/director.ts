import { MathUtils, Vector3 } from 'three';
import { mix, smooth } from '../motion/ease';
import type { Leg } from './leg';
import { type Shot, SPOTS } from './shots';
import type { World } from './world';

/** Middle of the shadow the pair throws on the wall. */
const SHADOW = new Vector3(-1.15, 0.5, -1.44);

/** Moves the camera between set-ups round the leg, never through it. */
export class Director {
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly ea = new Vector3();
  private readonly eb = new Vector3();

  constructor(
    private readonly world: World,
    private readonly leg: Leg,
  ) {}

  /** The street stays put: the camera only grips what is close. */
  held(shot: Shot, out: Vector3): Vector3 {
    if (shot.hold === 'wall') return out.copy(SHADOW);
    const [angle, v] = SPOTS[shot.hold];
    return this.leg.point(angle, v, shot.grip, out);
  }

  frame(from: Shot, to: Shot, t: number, room: number): void {
    const { a, b, ea, eb } = this;
    const { camera } = this.world;
    const k = smooth(t);
    this.held(from, a);
    this.held(to, b);
    ea.copy(from.eye);
    eb.copy(to.eye);
    const [r0, r1] = [
      Math.hypot(ea.x, ea.z) * (from.hold === 'wall' ? room : 1),
      Math.hypot(eb.x, eb.z) * (to.hold === 'wall' ? room : 1),
    ];
    const a0 = Math.atan2(ea.x, ea.z);
    let turn = Math.atan2(eb.x, eb.z) - a0;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    const angle = a0 + turn * k;
    // distance changes in proportion, the way an eye judges it; between two close-ups it steps back
    const away = Math.sin(Math.PI * k) * (from.hold !== to.hold && r0 < 1.6 && r1 < 1.6 ? 0.22 : 0);
    const r = Math.exp(mix(Math.log(r0), Math.log(r1), k)) + away;
    a.lerp(b, k);
    b.copy(from.look).lerp(to.look, k).add(a);
    camera.position.set(
      a.x + Math.sin(angle) * r,
      Math.max(0.05, a.y + mix(ea.y, eb.y, k)),
      a.z + Math.cos(angle) * r,
    );
    // the wall is a metre from the leg, and the lens may not pass through it
    camera.position.x = Math.max(-1.0, camera.position.x);
    camera.lookAt(b);
    this.lens(
      mix(from.fov, to.fov, k),
      mix(from.shift[0], to.shift[0], k),
      mix(from.shift[1], to.shift[1], k),
      r,
    );
    this.world.uniforms.uBlur.value =
      mix(from.blur, to.blur, k) * (1 - Math.sin(Math.PI * k) * 0.4);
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

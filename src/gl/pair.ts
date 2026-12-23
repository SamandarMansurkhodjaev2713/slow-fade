import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  FloatType,
  Mesh,
  NearestFilter,
  type RawShaderMaterial,
  RGBAFormat,
  type Texture,
} from 'three';
import type { Cut } from '../state/cuts';
import { PAIR_VERT, SHADOW_FRAG } from './jeans.glsl';
import { loadWalk, poseWalk, type Walk } from './walk';
import type { World } from './world';

const ACROSS = 160;

/**
 * The walking pair: everything the street needs to know about it, and nothing about how it is stored.
 * Whoever wears it stays on the sunny side of the lens, so what we get to see is the shadow.
 */
export class Pair {
  private readonly walks = new Map<Cut, Promise<void>>();
  private readonly ready = new Map<Cut, { walk: Walk; cast: Mesh }>();
  private readonly uniforms = { uPlace: { value: null as Texture | null } };
  private readonly material: RawShaderMaterial;
  private points = new Float32Array(0);
  private now: Walk | null = null;

  constructor(
    private readonly world: World,
    private readonly models: string,
  ) {
    this.material = world.material(PAIR_VERT, [SHADOW_FRAG], this.uniforms);
  }

  get cut(): Cut | null {
    return this.now?.cut ?? null;
  }
  /** Seconds for one step cycle, and metres of street it covers. */
  get period(): number {
    return this.now?.period ?? 1.1;
  }
  get stride(): number {
    return this.now?.stride ?? 1.3;
  }
  has(cut: Cut): boolean {
    return this.ready.has(cut);
  }

  /** Fetches a cut and gets it ready to be shown, so that putting it on costs nothing. */
  prepare(cut: Cut): Promise<void> {
    let job = this.walks.get(cut);
    if (!job) {
      job = loadWalk(`${this.models}${cut}.bin`, cut).then((walk) => {
        const g = new BufferGeometry();
        // points come from the texture, but their number is counted from an attribute
        g.setAttribute('position', new BufferAttribute(new Uint8Array(walk.count * 3), 3));
        g.setIndex(new BufferAttribute(walk.index, 1));
        const cast = new Mesh(g, this.material);
        cast.frustumCulled = false;
        this.ready.set(cut, { walk, cast });
      });
      this.walks.set(cut, job);
      job.catch(() => this.walks.delete(cut));
    }
    return job;
  }
  /** Puts a prepared cut on the street. */
  wear(cut: Cut): boolean {
    const next = this.ready.get(cut);
    if (!next || next.walk === this.now) return Boolean(next);
    this.now = next.walk;
    // the texture is a full rectangle, so the last row is padded
    const rows = Math.ceil(next.walk.count / ACROSS);
    if (this.points.length < rows * ACROSS * 4) {
      this.points = new Float32Array(rows * ACROSS * 4);
      this.uniforms.uPlace.value?.dispose();
      const t = new DataTexture(this.points, ACROSS, rows, RGBAFormat, FloatType);
      t.minFilter = t.magFilter = NearestFilter;
      this.uniforms.uPlace.value = t;
    }
    this.world.shadowScene.clear();
    this.world.shadowScene.add(next.cast);
    return true;
  }

  /** Sends the cloth to the graphics card while nobody is looking. */
  warm(cut: Cut): void {
    const worn = this.now?.cut;
    this.wear(cut);
    this.pose(0);
    this.world.warmShadow();
    if (worn) this.wear(worn);
  }

  pose(phase: number): void {
    if (!this.now) return;
    poseWalk(this.now, phase, this.points);
    if (this.uniforms.uPlace.value) this.uniforms.uPlace.value.needsUpdate = true;
  }
}

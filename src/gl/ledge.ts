import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { COMMON, LIGHT } from './denim.glsl';
import { LEDGE, LEDGE_FRAG, LEDGE_VERT } from './ledge.glsl';
import type { World } from './world';

const noise = (n: number): number => (((Math.sin(n * 91.7) * 43758.5453) % 1) + 1) % 1;
const wave = (n: number): number => {
  const [i, f] = [Math.floor(n), n - Math.floor(n)];
  const k = f * f * (3 - 2 * f);
  return noise(i) * (1 - k) + noise(i + 1) * k;
};

/**
 * Two lengths of limestone at the foot of the wall, low enough to sit on. A century of sitting has
 * rounded the front edge, and carts have knocked pieces out of it.
 */
export function ledge(world: World): Mesh {
  const { wall, front, high, from, to } = LEDGE;
  const [along, round] = [150, 7];
  const at: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= along; i++) {
    const z = from + ((to - from) * i) / along;
    // where the two stones meet and at both ends the edge is rounder
    const end = Math.min(z - from, to - z, Math.abs(z - LEDGE.joint));
    const chip =
      Math.max(0, wave(z * 9 + 4) - 0.72) * 0.11 + Math.max(0, wave(z * 31) - 0.7) * 0.03;
    const r = 0.017 + 0.006 * wave(z * 6) + chip + 0.012 * Math.exp(-end * 60);
    const sag = 0.004 * Math.exp(-(((z - LEDGE.joint) * 1.4) ** 2)) + 0.0015 * wave(z * 5 + 9);
    const [x, y] = [front + 0.002 * wave(z * 7 + 2), high - sag];
    at.push(x, 0, z, x, 0.02, z);
    for (let k = 0; k <= round; k++) {
      const turn = (k / round) * (Math.PI / 2);
      at.push(x - r + Math.cos(turn) * r, y - r + Math.sin(turn) * r, z);
    }
    at.push(x - 0.09, y, z, wall, y, z);
  }
  const row = round + 5;
  for (let i = 0; i < along; i++)
    for (let k = 0; k < row - 1; k++) {
      const [a, b] = [i * row + k, (i + 1) * row + k];
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  // the ends are sawn flat: their corners belong to nobody else
  for (const [i, back] of [
    [0, true],
    [along, false],
  ] as const) {
    const base = at.length / 3;
    const z = from + ((to - from) * i) / along;
    at.push(wall, 0, z);
    for (let k = 0; k < row; k++)
      at.push(at[(i * row + k) * 3] ?? 0, at[(i * row + k) * 3 + 1] ?? 0, z);
    for (let k = 1; k < row; k++)
      index.push(base, base + (back ? k + 1 : k), base + (back ? k : k + 1));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new Mesh(g, world.material(LEDGE_VERT, [COMMON, LIGHT, LEDGE_FRAG]));
  mesh.frustumCulled = false;
  mesh.renderOrder = -0.5;
  mesh.visible = false;
  return mesh;
}

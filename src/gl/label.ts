import type { CanvasTexture } from 'three';
import { words } from '../content';
import { BODY_H, BODY_W, marks } from '../state/marks';
import { getSize } from '../state/size';
import { FACE, texture } from './print';

const W = 1024;
const H = 768;
const INK = '#17254f';
const RED = '#a81611';

/** Half of a pair laid flat, seen from the front: metres from the middle and down from the waist. */
const EDGE = [
  [0.205, 0],
  [0.25, 0.13],
  [0.262, 0.235],
  [0.225, 0.52],
  [0.2, 0.985],
  [0.045, 0.985],
  [0.035, 0.52],
  [0, 0.26],
] as const;

/**
 * The label is embroidered again each time it is seen: the outline of the pair, front and back,
 * and a stitch wherever this visitor has rubbed.
 */
export class Label {
  private readonly canvas = document.createElement('canvas');
  readonly texture: CanvasTexture;
  constructor() {
    this.canvas.width = W;
    this.canvas.height = H;
    this.texture = texture(this.canvas);
  }
  embroider(): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    const t = words();
    g.fillStyle = '#eceef0';
    g.fillRect(0, 0, W, H);
    g.fillStyle = RED;
    g.fillRect(0, 0, 15, H);
    g.fillStyle = INK;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.font = `800 128px ${FACE}`;
    g.fillText('Slow', 68, 170);
    g.fillText('Fade', 68, 282);
    const { waist, leg } = getSize();
    g.font = `800 104px ${FACE}`;
    g.fillText(`${waist} × ${leg}`, 68, 610);
    g.font = `600 37px ${FACE}`;
    if (marks.count) g.fillText(t.label.strokes(marks.count), 68, 440);
    g.fillText(t.label.cloth, 68, 676);
    this.pair(g, 640, 1);
    this.pair(g, 862, -1);
    this.texture.needsUpdate = true;
  }
  private pair(g: CanvasRenderingContext2D, cx: number, front: 1 | -1): void {
    const s = 600 / 0.985;
    const [sx, top] = [s * 0.68, 86];
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.setLineDash([13, 8]);
    for (const side of [1, -1]) {
      g.beginPath();
      g.moveTo(cx, top);
      for (const [x, y] of EDGE) g.lineTo(cx + side * x * sx, top + y * s);
      g.stroke();
    }
    // waistband, and then what tells the front from the back
    const [wx, y] = [0.205 * sx, (v: number): number => top + v * s];
    const line = (...p: readonly (readonly [number, number])[]): void => {
      g.beginPath();
      p.forEach(([a, b]) => g.lineTo(cx + a * sx, y(b)));
      g.stroke();
    };
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(cx - wx, top);
    g.lineTo(cx + wx, top);
    g.stroke();
    line([-0.213, 0.045], [0.213, 0.045]);
    for (const m of [1, -1])
      if (front > 0) line([m * 0.12, 0.045], [m * 0.15, 0.11], [m * 0.236, 0.14]);
      else
        line(
          [m * 0.05, 0.12],
          [m * 0.17, 0.11],
          [m * 0.17, 0.21],
          [m * 0.11, 0.25],
          [m * 0.05, 0.22],
          [m * 0.05, 0.12],
        );
    if (front > 0) line([0.0, 0.045], [0.0, 0.24]);
    else line([-0.215, 0.07], [0, 0.1], [0.215, 0.07]);
    g.setLineDash([]);
    g.lineWidth = 5;
    // the map is unrolled round the leg; the front takes one half of it and the back the other
    for (let y = 1; y < BODY_H; y += 2.6)
      for (let c = 0; c < 26; c++)
        for (const side of [0, 1] as const) {
          const share = (c + 0.5) / 26;
          const column = front > 0 ? 2 + share * 44 : 94 - share * 44;
          const at = Math.floor(y) * BODY_W * 2 + side * BODY_W + Math.floor(column);
          const v = (marks.body[at] ?? 0) / 255;
          if (v < 0.05) continue;
          const [px, py] = [
            cx + (side ? 1 : -1) * front * share * 0.225 * sx,
            top + (y / BODY_H) * s,
          ];
          const l = 3 + v * 9;
          g.strokeStyle = v > 0.45 ? RED : '#4d6ba6';
          g.beginPath();
          g.moveTo(px - l * 0.6, py + l * 0.5);
          g.lineTo(px + l * 0.6, py - l * 0.5);
          g.stroke();
        }
  }
}

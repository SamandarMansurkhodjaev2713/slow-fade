import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from 'three';
import { CLOSE_SIZE } from '../state/marks';

const FACE = 'Franklin, "Franklin C", sans-serif';

function texture(canvas: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(canvas);
  t.colorSpace = NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  return t;
}

/**
 * The heading of the first screen as a pattern for the loom. Letters are copied from where the
 * browser put them, one by one, so the woven title sits exactly on the real, invisible one.
 */
export class Words {
  private readonly canvas = document.createElement('canvas');
  readonly texture: CanvasTexture;
  constructor(private readonly size = 1024) {
    this.canvas.width = this.canvas.height = size;
    this.texture = texture(this.canvas);
  }
  weave(source: Element, metresPerPixel: number, width: number, height: number): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    const { size } = this;
    const scale = (metresPerPixel / CLOSE_SIZE) * size;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000';
    g.fillRect(0, 0, size, size);
    g.fillStyle = '#fff';
    const style = getComputedStyle(source);
    const px = parseFloat(style.fontSize);
    g.font = `${style.fontWeight} ${px}px ${FACE}`;
    g.setTransform(
      scale,
      0,
      0,
      scale,
      size / 2 - (width / 2) * scale,
      size / 2 - (height / 2) * scale,
    );
    const range = document.createRange();
    const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = g.measureText('S');
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue ?? '';
      for (let i = 0; i < text.length; i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        if (!r.width || !text[i]?.trim()) continue;
        g.fillText(text[i] ?? '', r.left, r.top + (r.height + up - down) / 2 + scrollY);
      }
    }
    this.texture.needsUpdate = true;
  }
}

/** Numbers stencilled on the wall: the one in the red channel is coming, the one in green is going. */
export class Signs {
  private readonly canvas = document.createElement('canvas');
  readonly texture: CanvasTexture;
  private shown = '';
  constructor() {
    this.canvas.width = 1000;
    this.canvas.height = 384;
    this.texture = texture(this.canvas);
  }
  paint(coming: string, going: string): void {
    const key = `${coming}|${going}`;
    const g = this.canvas.getContext('2d');
    if (!g || key === this.shown) return;
    this.shown = key;
    const { width, height } = this.canvas;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, width, height);
    g.globalCompositeOperation = 'lighter';
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = `800 470px ${FACE}`;
    for (const [text, colour] of [
      [coming, '#f00'],
      [going, '#0f0'],
    ] as const) {
      g.fillStyle = colour;
      g.fillText(text, width / 2, height * 0.93);
    }
    // stencil bridges: without them the middle of a nought would fall out of the plate
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, height * 0.47, width, 13);
    this.texture.needsUpdate = true;
  }
}

/** The burn mark on the leather patch. */
export function brand(): CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [512, 336];
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 512, 336);
    g.fillStyle = g.strokeStyle = '#fff';
    g.textAlign = 'center';
    g.font = `800 112px ${FACE}`;
    g.fillText('SLOW', 256, 142);
    g.fillText('FADE', 256, 244);
    g.lineWidth = 5;
    g.beginPath();
    for (let x = 60; x <= 452; x += 4) g.lineTo(x, 288 - Math.sin(((x - 60) / 392) * Math.PI) * 16);
    g.stroke();
  }
  return texture(canvas);
}

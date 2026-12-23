import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from 'three';
import { CLOSE_SIZE } from '../state/marks';

export const FACE = 'Franklin, "Franklin C", sans-serif';

export function texture(canvas: HTMLCanvasElement): CanvasTexture {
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

/** What is pressed into the leather patch: depth, white is deep. */
export function hide(): CanvasTexture {
  const canvas = document.createElement('canvas');
  const [w, h] = ([canvas.width, canvas.height] = [512, 346]);
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    // the stamp was not hit quite evenly: its edge is soft
    g.filter = 'blur(1.4px)';
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 3;
    g.strokeRect(43, 43, w - 86, h - 86);
    g.textAlign = 'center';
    g.font = `800 84px ${FACE}`;
    g.fillText('Slow Fade', w / 2, 158);
    g.font = `700 32px ${FACE}`;
    g.fillText('14 oz raw selvedge', w / 2, 214);
    g.font = `700 27px ${FACE}`;
    g.fillText('lot 31', w / 2, 262);
  }
  return texture(canvas);
}

/** Numbers stencilled on the wall. Each is painted once and kept. Below nought the wall is bare. */
export class Signs {
  private readonly plates = new Map<number, CanvasTexture>();
  get(months: number): CanvasTexture {
    const made = this.plates.get(months);
    if (made) return made;
    const canvas = document.createElement('canvas');
    const [width, height] = ([canvas.width, canvas.height] = [1328, 512]);
    const g = canvas.getContext('2d');
    if (g) {
      g.fillStyle = '#000';
      g.fillRect(0, 0, width, height);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.font = `800 626px ${FACE}`;
      if (months >= 0) g.fillText(String(months), width / 2, height * 0.93);
      // stencil bridges: without them the middle of a nought would fall out of the plate
      g.fillStyle = '#000';
      g.fillRect(0, height * 0.47, width, 18);
    }
    const t = texture(canvas);
    this.plates.set(months, t);
    return t;
  }
  /** Lets go of all but these. */
  keep(...months: number[]): void {
    for (const [m, t] of this.plates)
      if (!months.includes(m)) {
        t.dispose();
        this.plates.delete(m);
      }
  }
}

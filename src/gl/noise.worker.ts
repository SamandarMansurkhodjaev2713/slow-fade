/** Four independent layers of soft noise that repeat without a seam. */
function noise(size: number): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(size * size * 4);
  let seed = 7;
  const random = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const fade = (t: number): number => t * t * (3 - 2 * t);
  for (let layer = 0; layer < 4; layer++) {
    const sum = new Float32Array(size * size);
    for (const [cells, weight] of [
      [8, 0.5],
      [16, 0.27],
      [32, 0.15],
      [64, 0.09],
      [128, 0.06],
    ] as const) {
      const grid = Float32Array.from({ length: cells * cells }, random);
      const step = size / cells;
      for (let y = 0; y < size; y++) {
        const [gy, fy] = [Math.floor(y / step), fade((y % step) / step)];
        for (let x = 0; x < size; x++) {
          const [gx, fx] = [Math.floor(x / step), fade((x % step) / step)];
          const [x1, y1] = [(gx + 1) % cells, (gy + 1) % cells];
          const top = (grid[gy * cells + gx] ?? 0) * (1 - fx) + (grid[gy * cells + x1] ?? 0) * fx;
          const low = (grid[y1 * cells + gx] ?? 0) * (1 - fx) + (grid[y1 * cells + x1] ?? 0) * fx;
          sum[y * size + x] = (sum[y * size + x] ?? 0) + (top * (1 - fy) + low * fy) * weight;
        }
      }
    }
    // spread over the whole byte: thresholds in the shaders then mean the same for every layer
    let [min, max] = [Infinity, -Infinity];
    for (const v of sum) [min, max] = [Math.min(min, v), Math.max(max, v)];
    sum.forEach((v, i) => (data[i * 4 + layer] = ((v - min) / (max - min)) * 255));
  }
  return data;
}
onmessage = (e: MessageEvent<number>): void => {
  const data = noise(e.data);
  postMessage(data, { transfer: [data.buffer] });
};
export {};

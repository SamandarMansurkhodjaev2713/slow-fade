import { loadPack, loadShape, loadWalk } from './pack';

export interface Order {
  readonly url: string;
  /** Only the points and the wear of another cut. */
  readonly shape?: boolean;
  /** Moments of a step, and the file of the coarse pair they were worked out on. */
  readonly coarse?: string;
}
/** Every array of an answer, so that it is handed over and not copied. */
function buffers(value: unknown, found = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (ArrayBuffer.isView(value)) {
    if (value.buffer instanceof ArrayBuffer) found.add(value.buffer);
  } else if (value && typeof value === 'object')
    Object.values(value).forEach((v) => buffers(v, found));
  return found;
}
onmessage = async (e: MessageEvent<Order>): Promise<void> => {
  try {
    const { url, shape, coarse } = e.data;
    const answer = await (coarse ? loadWalk(url, coarse) : shape ? loadShape(url) : loadPack(url));
    // the pattern stays here as well: the next files are read by it
    postMessage(answer, { transfer: shape || coarse ? [...buffers(answer)] : [] });
  } catch {
    postMessage(null);
  }
};

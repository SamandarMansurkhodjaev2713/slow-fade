import { loadPack, loadShape, loadTurning, loadWalk } from './pack';

export interface Order {
  readonly url: string;
  /** Only the points and the wear of another cut. */
  readonly shape?: boolean;
  /** The moments of a walk, and how much of the gap under the hems is taken out of them. */
  readonly walk?: number;
  /** The turning up of the hem. */
  readonly turning?: boolean;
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
    const { url, shape, walk, turning } = e.data;
    const answer = await (turning
      ? loadTurning(url)
      : walk
        ? loadWalk(url, walk)
        : shape
          ? loadShape(url)
          : loadPack(url));
    // the pattern stays here as well: the next files are read by it
    postMessage(answer, { transfer: shape || walk || turning ? [...buffers(answer)] : [] });
  } catch {
    postMessage(null);
  }
};

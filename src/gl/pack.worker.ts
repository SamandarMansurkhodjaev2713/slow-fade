import { loadPack, loadShape } from './pack';

export interface Order {
  readonly url: string;
  /** Only the points and the wear of another cut. */
  readonly shape?: boolean;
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
    const { url, shape } = e.data;
    const answer = await (shape ? loadShape(url) : loadPack(url));
    postMessage(answer, { transfer: [...buffers(answer)] });
  } catch {
    postMessage(null);
  }
};

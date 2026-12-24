/** Runs in the page before anything else: a browser on a machine without a graphics card. */
export function noCard(): void {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    type: string,
    ...rest: unknown[]
  ) {
    return type.startsWith('webgl')
      ? null
      : (get as (...a: unknown[]) => unknown).call(this, type, ...rest);
  } as typeof get;
}

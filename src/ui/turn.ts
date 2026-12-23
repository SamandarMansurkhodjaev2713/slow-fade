/** Dragging sideways, or the arrow keys, walks you round the pair. */
export function startTurn(root: HTMLElement, spin: (by: number) => number): void {
  const zone = root.querySelector<HTMLElement>('[data-turn]');
  if (!zone) return;
  let from = 0;
  const turn = (by: number): void => zone.setAttribute('aria-valuenow', String(spin(by)));
  zone.addEventListener('pointerdown', (e) => {
    from = e.clientX;
    zone.setPointerCapture(e.pointerId);
  });
  zone.addEventListener('pointermove', (e) => {
    if (!zone.hasPointerCapture(e.pointerId)) return;
    turn(-(e.clientX - from) / 900);
    from = e.clientX;
  });
  zone.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: 1, ArrowDown: 1, ArrowRight: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    turn(by / 24);
  });
}

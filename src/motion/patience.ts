/**
 * Waits as long as a person would: only while the page is being looked at. A tab opened behind another
 * one gets no frames, so nothing in it may be given up for lost.
 */
export const patience = (ms = 10000): Promise<false> =>
  new Promise((done) => {
    let left = ms;
    const step = (): void => {
      if (!document.hidden) left -= 200;
      if (left < 0) done(false);
      else setTimeout(step, 200);
    };
    step();
  });

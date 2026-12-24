# Slow Fade

Raw denim that fades where you live in it. A shop for one made-up brand: three cuts, two weights of
cloth, sizes counted after the first soak.

[Open the site](https://samandarmansurkhodjaev2713.github.io/slow-fade/) or
[the Russian version](https://samandarmansurkhodjaev2713.github.io/slow-fade/ru/)

![First screen: the name woven into twill](docs/media/cover.jpg)

You start ten centimetres away from the knee. Rub the cloth: the dye comes off, and the mark is
still there on your next visit. Scroll, and the cloth turns out to be a leg on a sunny street. By
the end two years have gone by, the cloth is turned over, and the label inside has your size and a
stitch wherever you rubbed.

## Run it

```sh
npm ci
npm run dev       # work on it
npm run build     # dist/, plain files for any static host
npm run check     # types, lint, format, build, tests
```

Tests need browsers once: `npx playwright install chromium webkit`. On a machine without a graphics
card the site is a printed page, so the tests of the drawn one are skipped there.

## How it is made

- `src/content/` all words in English and Russian. `src/pages/` turns them into plain HTML at build
  time, so every page can be read without scripts.
- `src/gl/` the picture. `denim.glsl.ts` computes the weave thread by thread, `sheet.glsl.ts` is the
  loom, `garment.ts` and `garment.glsl.ts` the pair
  itself: forty thousand points of simulated cloth with every seam, rivet and stitch hung on them,
  opened by `pack.worker.ts`, `street.glsl.ts` the wall and the slabs, `bench.glsl.ts` the
  thread, the label and the hole. No photographs, no bought textures.
- `src/ui/` menu, language, size, order. `src/state/` marks, size and order in browser storage; all
  of it works with storage switched off.
- `src/motion/` the one frame loop and the one law of motion.

Without WebGL 2 or a graphics card the same walk is shown as still pictures. With reduced motion nothing travels.

More: [direction](docs/DIRECTION.md), [motion](docs/MOTION.md), [critique](docs/CRITIQUE.md),
[performance](docs/PERFORMANCE.md), [credits](CREDITS.md).

Slow Fade is not a real brand. Nothing is sold here.

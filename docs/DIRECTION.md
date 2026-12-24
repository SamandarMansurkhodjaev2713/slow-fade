# Direction

**The idea.** Raw denim keeps a record of whoever wears it. The site does the same: you can rub the
first screen, the dye comes off where you rubbed, and the mark is still there next week. Everything
else on the site follows from that one fact.

**Who it is for.** Someone about to pay €240 to €300 for their first pair of raw denim. What stops
them is the size: raw cloth shrinks in the first soak. So every size in the shop is the size after
the soak, and the table on each cut shows both numbers.

**The place.** One street, late sun, a limewashed wall with a red line painted along it. The line is
the red thread in the edge of old shuttle-loom cloth. Months are stencilled on the wall, and the
shade of the trees thins out as the year goes. Between the numbers there is a door, a pair of
shutters, a drainpipe and the workshop window. The second winter is walked at night, under lamps.

**The path.**

1. Ten centimetres of knee, close enough to count threads. The name is woven, not printed.
2. The camera moves away along one line. The cloth rolls up and turns out to be the knee of a whole pair.
3. One pair, two years. Between two numbers on the wall it takes six steps: day one, the knees, the pocket, the hem turned up in the snow by a lit window. At the last number there is a stone ledge and, next to it, a pair of the first day that has been waiting all along. The worn pair sits down, and its cloth folds where it has always folded.
4. The lens goes down into the knee of the worn pair until one thread fills the picture. It is nearly dark there, and only the skin of the thread is blue. Then the lens enters its white middle.
5. The white is a wall that was limed this morning, with a new pair in front of it. Pull the leg: Straight turns into Taper or Wide in your hand, and the tape reads the hem.
6. The camera looks over the waistband. The label inside has your size and a stitch wherever you rubbed.

**Text.** On cloth, words live on a woven tape sewn down at both ends. On the wall they stand on
fresh lime: the shader keeps shade, stains and numbers away from that patch. The test
`tests/contrast.spec.ts` takes frames and measures the worst pixels behind every line.

**What is drawn how.** Threads, folds, seams, wall, slabs and leaves are computed in shaders. There
are no photographs and no bought textures. The red is used for one thing only, the edge thread.

**Dark and light.** Dusk, a night with one lamp and a thread on black come before the brightest picture
of all, so that raw indigo is seen at its darkest against white.

**Left out on purpose.**

- A journal page. There is nothing true to put in it.
- WebGPU. WebGL 2 draws this scene within its frame budget on every browser that was tested.
- Meshopt. The pair is a table of simulated points and lists of what hangs on them. A walk is
  sixteen such tables, sitting down is eight, all simulated on the same cloth. Differences
  between neighbours packed with gzip need no decoder and come to well under a megabyte.

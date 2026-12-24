# Motion

**The law.** Cloth has weight and friction and no spring. It follows late, slows down and stops.
Nothing on the site bounces, with one exception: a leg pulled out by hand swings past its place once,
because heavy cloth does. Everything that chases a value uses `follow()`: the remaining distance
shrinks by the same share in the same time, at any frame rate. Everything that has a beginning and
an end uses one curve, `cubic-bezier(.2, .7, .1, 1)`.

| What moves                              | How long                       | Why                                                                        |
| --------------------------------------- | ------------------------------ | -------------------------------------------------------------------------- |
| First visit: six picks of the shuttle   | 2.2 s                          | shows how the cloth, and the name in it, is made                           |
| One pick: flight, reed down, cloth up   | 0.37 s                         | 56 % flight, then the beat; under three beats a second                     |
| Return in the same tab                  | none                           | the cloth is already woven                                                 |
| Menu: the seam is ripped open           | 0.72 s, shut in 0.46 s         | stitches give way from the button down                                     |
| Language: labels turn over              | 0.26 s each way, top to bottom | the back of the weave is in the other language                             |
| Rivet pressed                           | 0.13 s                         | copper is hit once and stays                                               |
| Camera between places                   | follows the scroll             | lag of about a tenth of a second                                           |
| From month to month                     | six steps, taken by the scroll | time is walked off along one wall; up the page the pair walks back         |
| Sitting down                            | taken by the scroll            | shows where the folds are that wear first                                  |
| Down into a thread and out of the white | taken by the scroll            | from a street to a fifth of a millimetre in one move, evenly in proportion |
| A leg under the hand                    | follows, settles in 0.5 s      | the cut is a width, and the hand decides on it                             |
| Header on a phone                       | 0.28 s                         | tucked in on the way down, out again on the way up                         |
| Pair in the air                         | slow, 2.6 mm at most           | a street is never quite still; waist and hem are                           |
| Pair after the mouse                    | up to 9 degrees either way     | shows that it has a side and a back                                        |
| Rivet under a hand                      | 0.24 s, a turn of 42 degrees   | copper is screwed home, the thread is pulled tight                         |
| Second row under a link                 | 0.42 s, left to right          | it is sewn while you watch                                                 |

**Any key, touch or wheel ends the first weaving at once.**

**Reduced motion.** The cloth is woven from the start, nothing sways or walks, places change without
travel, the menu opens and the language changes at once.

**Sound** is off until it is switched on in the menu. The loom, a stitch giving way, a rivet, a step:
noise and a few sine waves shaped in the browser, no recordings.

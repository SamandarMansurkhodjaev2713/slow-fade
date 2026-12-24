# Performance

Measured in Chromium on an Apple laptop with a 120 Hz screen, from the built files. The page is
loaded, left alone, its menu opened and closed, its language changed, and then scrolled from top to
bottom. Every frame is counted. "Phone" is 390 × 844 at three pixels to one, with the processor
slowed down four times; it is not a real phone.

| Milliseconds a frame       | Before, desktop | Now, desktop | Now, phone |
| -------------------------- | --------------- | ------------ | ---------- |
| Loom at the start, 95%     | 10              | 9.7          | 10         |
| Loom at the start, longest | 217.6           | 109.7        | 83.8       |
| Standing still, 95%        | 9.8             | 9.4          | 9.8        |
| Menu, longest              | 58.5            | 33.2         | 41.2       |
| Scrolling, 95%             | 16.5            | 9.4          | 10         |
| Scrolling, longest         | 56.8            | 10.4         | 10.4       |

"Before" is the first version with a real pair on the street. Phone numbers were not taken then.

## What it weighs

| Compressed                                           | Desktop | Phone  |
| ---------------------------------------------------- | ------- | ------ |
| Page, styles and the script that makes it usable     | 29 KB   | 29 KB  |
| Drawing code, asked for once the words are on screen | 179 KB  | 179 KB |
| The pair, two cuts, a walk, a hem, sitting down      | 4.3 MB  | 1.1 MB |

## What keeps it smooth

- Models are opened on another thread. What the graphics card needs is handed over piece by piece in
  quiet moments, and every shader is built before it is first seen.
- The cloth is a table of points read by the vertex shader. A step, another cut or a turned-up hem
  is a change of two numbers, not of forty thousand points.
- When frames come late, the picture gives way in sharpness over a second, never in what it shows.
  The canvas keeps its size.
- Next to the cloth the street is not drawn at all, and shadows are drawn again only when something
  has moved.
- Words go by the scroll position. They do not wait for the picture.

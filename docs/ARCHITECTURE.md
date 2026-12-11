# How Letterbloom is built

Plain TypeScript on a 2D canvas, bundled by Vite. No runtime dependencies.

## Files

| File | What it does |
| --- | --- |
| `src/main.ts` | Wires the page: palette and flower pickers, mode switch, poster panel, saved choices. |
| `src/typeMode.ts` | The live garden: keyboard and phone input, layout easing, cursor lean, butterflies, planted flowers, PNG and SVG export. |
| `src/poster.ts` | The 1080 × 1080 poster: seven looping motion presets, video and PNG-frame export. |
| `src/render.ts` | Draws letters and their gardens for both modes and the SVG export. |
| `src/garden.ts` | Grows the stems, leaves and tips for one letter from a seed. |
| `src/shapes.ts` | Leaf, seed pod, poppy and butterfly drawers. |
| `src/flowers.ts` | Lavender and jasmine drawers, the Mix choice, perch points and poster bounds. |
| `src/butterfly.ts` | One butterfly: fly in, perch, wander, leave. |
| `src/surface.ts` | One drawing interface with a canvas and an SVG backend. |
| `src/layout.ts` | Measures glyphs and wraps the text to fit the screen. |
| `src/palettes.ts` | The ten palettes, with colours for every flower. |
| `src/rng.ts` | Seeded random numbers, so every garden can be grown again. |
| `src/download.ts` | File downloads and a small ZIP writer for poster frames. |

## Ideas worth knowing

- **Seeds, not state.** A word gets a random seed when you start typing it. Every stem, leaf and flower is grown from that seed, so the same word and seed always give the same garden. Poster mode relies on this to loop.
- **Garden units.** Garden geometry is measured in units of the type size, relative to each letter's baseline. Resizing the window only changes the scale.
- **Weave.** Each stem is split into pieces that sit behind or in front of the letters. Drawing happens in buckets: back stems, leaves, flowers, then the letters, then the front buckets.
- **One garden, three flowers.** The flower choice only changes what is drawn at a stem tip and at a closed bud. Switching flowers keeps the stems and makes the open blooms grow again.
- **Cached shapes.** Leaves, petals, pods and wings never change shape in their own frame. The canvas builds each path once as a `Path2D` and only moves it with a transform. Stems sway every frame, so they are drawn fresh.
- **Boil.** Every 120 ms each stem and bloom gets a tiny seeded nudge, which gives the hand-drawn wobble.

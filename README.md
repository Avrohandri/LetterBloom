# Letterbloom

**Live:** https://letterbloom.vercel.app

A generative type toy. Type a word and poppies grow out of every letter: stems draw on like ink, weave over and under the letters, and end in poppies, seed pods, feathery leaves or curls.

- **Type** to grow, **Space** cuts the stems, **Backspace** withers the last letter, **Enter** clears.
- Click to call a butterfly, double-click to plant a poppy, and the stems lean toward the cursor.
- Ten palettes, PNG and SVG export.
- **Poster** mode renders the garden as a 1080 × 1080 loop with seven motion presets and exports MP4 (or WebM) and PNG frames as a ZIP.

Everything is drawn live on a 2D canvas with plain TypeScript. No images, no runtime libraries. The fonts are Playfair Display and DM Mono from Google Fonts.

## Run

```bash
npm install
npm run dev     # local server
npm run build   # type check + production build
npm run lint    # oxlint
```

Built with Vite and TypeScript.

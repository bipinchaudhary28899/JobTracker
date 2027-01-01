# Achievement badge artwork

The badges are 3D renders: a metal rim, an enamel face, one raised icon and the level's number. The
category sets the shape and enamel colour, the tier sets the metal, and the levels come from `SERIES`
in `src/lib/achievements.ts`. Because the number is part of the picture, **render a badge again
whenever you change its levels**. The website and the app load the new picture at once, because the number is
in its address too (`badgeArt`).

```bash
npm install --prefix scripts/badges     # once: three.js and the path tracer, kept out of the app
npm run badges                          # all of them, about 10 seconds each on an M2
npm run badges -- applications offers-gold   # only these
```

It needs Google Chrome (set `CHROME` if it isn't in the usual place on a Mac) and a real graphics chip.

| Where it saves | Used by |
|---|---|
| `public/badges/256/*.webp` | the website, the Android app and the browser extension |
| `public/badges/512/*.webp` | the large view on the Achievements page |
| `assets/badges/*.png` | the image LinkedIn, X and WhatsApp show for a shared card |

The combinations (`COMBOS`) share one scalloped medal with black enamel and no number.

To add a badge, add it to `SERIES` and draw its icon in `src/emblems.js` (SVG paths in a 100×100 box).
`src/badge.js` has the shapes, colours, metals and lighting.

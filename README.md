# Moon phase viewer

Two linked 3D views: the Sun, Earth and Moon from outside, and the Moon as seen from a chosen place (Barcelona by default).

- `npm install`, then `npm run dev` to work on it, `npm test` for the astronomy checks, `npm run build` for `dist/index.html` (one self-contained file).
- `src/astro.ts` positions, orientation, phases and eclipses (Astronomy Engine). Scene axes: x/z is the ecliptic, y its north.
- `src/orbitView.ts` outside view; `src/skyView.ts` view from the ground; `src/bodies.ts` surface shaders; `src/time.ts` time zones; `src/main.ts` controls.
- Every push to `main` is tested, built and published to https://mariusmorabosch.github.io/moon-phase-viewer/ by `.github/workflows/pages.yml`. `public/` holds the tab icon and the picture for shared links.
- Font: Hanken Grotesk, SIL Open Font License, bundled in `src/assets/`.
- Earth maps: Solar System Scope, CC BY 4.0, resized, via the three.js examples. Moon map: NASA SVS CGI Moon Kit (https://svs.gsfc.nasa.gov/4720), `lroc_color_poles_4k.tif` as a 4096x2048 JPEG, longitude 0 in the centre.
- `src/assets/moon-relief.jpg` holds crater slopes (red east, green north) baked by `tools/relief.py` from the same kit's `ldem_16_uint.tif` at 4096 px. The shader exaggerates them 1.8 times.
- The Moon close-up keeps lunar north up (south up for southern places), with libration, daily sway and size change removed. The sky path shows the real tilt and sky colour.
- `src/pathView.ts` draws the sky from one spot (stereographic, facing the Moon's highest point) for one pass from `pass()` in `src/astro.ts`. It reuses the close-up canvas for the Moon, so it must draw right after `SkyView.render()`.
- At a day per second or faster (`fast()` in `src/main.ts`) the clock time is held: the date moves, the Earth does not spin, and the sky view and horizon graph wait, dimmed.
- Visibility: the orbit view's line of sight shows only while the Moon is above the place's true horizon (it is deliberately straight, so it clips the Earth's edge when the Moon is low, because the squeezed Moon is too close). `night()` in `src/astro.ts` gives the hours the Moon is up between sunset and sunrise, used by the "Tonight" line above the day curve. "Lost in the Sun's glare" uses rough limits (25 degrees from the Sun by day, 7 by night).
- The cycle slider (`drawCycle` in `src/main.ts`) moves the Moon smoothly while the clock time is held, so the Earth does not spin; the daily views step from day to day, and letting go lands on the same clock time within that cycle.
- The calendar at the end shows one to three whole months, depending on width. It follows the shown date; its arrows only browse. Main phases sit on the local date of their exact moment, other days show the phase at noon.

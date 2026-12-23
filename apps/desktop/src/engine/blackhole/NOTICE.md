# Black Hole renderer — origin and changes

Source: `second-brain-black-hole` 0.1.3 by williamwasen (https://github.com/williamwasen/second-brain-black-hole),
MIT License, full text in [`LICENSE`](./LICENSE). The pristine copy is in
`vendor/second-brain-black-hole-0.1.3/` and in the first commit of this folder, so every change is reviewable with
`git log -p -- apps/desktop/src/engine/blackhole`.

Kept as-is: gravitational lensing (`lensing.js`), procedural accretion disk with curved null rays (`accretion.js`),
WebGL star sky and meteors (`sky.js`), page/idea orbits, light beads on links, comets, region hubs, camera
fly-to, pointer/zoom handling, reduced-motion handling and resource disposal (`blackhole.js`), grouping helpers
(`graph.js`) and scoped styles (`blackhole.css`). The Obsidian plugin and the standalone importer are not used.

LuauBrain changes:
- `blackhole.js`: optional `node.color` (`#rrggbb`) tints each star and its glow (cached sprite per colour); the
  hovered/selected star stays white.
- `blackhole.js`: `options.quality` (`high` original, `medium` without the WebGL sky and with the lens surface at
  1x DPR, `low` like medium with the lens at 0.7x DPR and fewer light beads) and `options.maxFps` (frame cap).
- LuauBrain: `options.reducedMotion` (boolean) overrides the OS prefers-reduced-motion query.
- LuauBrain: idle spin raised from 0.035 to 0.06 rad/s and node drift from 0.003 to 0.009 for a livelier map.
- LuauBrain: the frame loop reschedules before drawing and survives a failing frame, so the animation never stops after an error.
- `lensing.js`: reads `scene.lensDprCap` instead of the fixed 1.5 DPR cap.
- `blackhole.js`: region hub counts say "nodos" (Spanish UI) instead of "pages".
- Attribution headers added to each file.
- LuauBrain: dynamic resolution (`scene.renderScale`, 0.25–1, also scaling ray-march steps) for the lens/disk pass keeps ~60 fps when zoomed in; the map keeps moving under sheets at up to 30 fps; spin never pauses (except while dragging or during a camera flight); inside a region the camera follows the turning region.
- LuauBrain: the star sky renders at CSS resolution scaled by `renderScale`, and redraws its slow drift at most 30 times per second.
- LuauBrain: region centres follow the middle of their sector instead of the plain node average, so a wide region never sits on the black hole (blackhole.js).
- LuauBrain: groups are separate spiral arms with gaps instead of overlapping wedges (blackhole.js setGraph).
- LuauBrain: compact arms (capped span, tighter radius), brighter page links, travelling lights on every link first (blackhole.js).
- LuauBrain: onHover(index, {x, y}) option for the host's hover preview (blackhole.js).
- LuauBrain: the travelling-lights layer renders at 1x device pixels (blackhole.js draw).
- LuauBrain: sky redraws at 20 Hz (sky.js).
- LuauBrain: adaptive render scale uses 4 fixed levels with long settle times (fewer canvas reallocations, no stutter).
- LuauBrain: fewer lens ray-march steps when zoomed in; sky at 15 Hz; 5 render-scale levels.
- LuauBrain: the nebula is computed in a worker and uploaded at 1024x512 (`skyPixels.js`, `skyWorker.js`); shaders are pre-compiled without blocking (`warmup.js`).
- LuauBrain: `options.intro` plays one opening camera flight (blackhole.js).
- LuauBrain: shorter camera flights; `node.pin` labels a node while its region is open (blackhole.js); the map starts before the nebula is ready (sky.js).
- LuauBrain: a click picks the highlighted star even if it drifted; larger hit area (blackhole.js).
- LuauBrain: zooming out of a group flies back to the black hole (blackhole.js).

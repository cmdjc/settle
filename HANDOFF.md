# Settle: handoff

Eight satisfying 3D physics toys in one page, each with sliders and buttons.
Clean, minimal, light/dark aware. Built by iterating with the user tab by tab.
Currently ships as **one self-contained `settle.html`** (vanilla JS in one IIFE,
three.js r128 and cannon.js 0.6.2 from cdnjs). The goal now is to turn it into a
proper JS/HTML project.

## What is in this zip

```
settle-project/
  HANDOFF.md            this file
  package.json          npm run build | check | serve
  scripts/build.js      concatenates src/* -> dist/settle.html
  src/head.html         HTML + CSS + CDN <script> tags, ends with an open <script>
  src/core.js           helpers, theme, sound, renderer/camera/scene helpers, sphere physics
  src/sims/1..8-*.js    one file per simulation (sheet, faces, sand, dominoes, balls, blocks, ripples, wrecker)
  src/shell.js          tabs, slider/button builder, pointer handling, quality governor, main loop
  src/tail.html         </script></body></html>
  dist/settle.html      built output (byte-identical to the file the user approved)
settle.html             same file at top level, for convenience
```

The src files are *fragments of one IIFE*, not modules: they share closure scope
(`THREE`, `CANNON`, `T`, `scene`, `clamp`, `rand`, `makeScene`, ...). `build.js` just
concatenates them, which is why the output is identical to the original. **Step one of
the migration is making them real ES modules** (see below).

## Honest status notes

- The earlier headless test harness and perf scripts lived in a scratch dir that was
  lost; they are **not** in this zip. How to recreate them is under "Testing".
- Everything was verified at the time with those tools plus real WebGL screenshots of
  all 8 tabs, and a phone-performance pass. The user said they were happy ("wrap up").
- No known open bugs. Known limits are listed at the bottom.

## Architecture

### Sim interface
Every sim is an object registered in `sims = {}`:

```
{ label, title, desc,
  params: {...defaults},
  controls: [{k, label, min, max, step, fmt}],   // shell builds sliders from this
  primary, secondary?, tertiary?,                // button definitions
  onParam?(k),                                   // slider changed
  init(), step(dt), update?(), tap?(e),          // lifecycle; tap = canvas tap/click
  hud }
```
Tab order is `['sheet','faces','sand','dominoes','balls','blocks','wrecker','ripples']`.
`select(id)` disposes the old scene (`disposeScene`), builds the new one with
`makeScene(ext, floorY, mapSize)`, and calls `init`.

### Shared core
- **Theme:** CSS vars `--stage --ink --muted --line --soft --accent`, read by `readTheme()`
  into THREE.Colors `T`. Both light and dark are supported; sims must use `T`, not hardcoded colours.
- **Camera:** orbit camera (yaw/pitch/dist/target + `cam.shake` for impact shake). Drag = orbit,
  pinch/wheel = zoom, tap = `sim.tap(e)`. `rayPlane(e, y)` unprojects a tap onto a horizontal plane.
- **Adaptive quality governor:** EMA of frame time lowers pixel ratio first, then turns shadows off.
- **Phones:** `coarse` pointer detection lowers defaults at the end of the file:
  `faces.max=250, wrecker.n=5, sheet.panels=6, balls.flow=10`.
- **Sound:** tiny WebAudio `blip`, behind a checkbox.

## Simulations

Default params in each block are the user-tuned values. Keep them.

1. **Sheet** `{panels:8,size:1.3,layers:2,stiff:0,air:0.6,grav:1,pillow:1,wind:0.35,slam:0.4,thud:0.6}`
   Blankets falling on a bed. `panels` max 32 (user wanted up to ~1000 cells for liquid silk),
   `layers` max 12. Verlet cloth with distance constraints, built from *hinged rigid panels*
   (fully rigid squares, only seams bend). Collision probes in big panels, a height-map for layering
   multiple blankets, a loose pillow pushed by contact gradients. Wind/slam/flap/impact shake.
   Perf trick history: flush tiny velocities to 0 (denormal slowdown), compute normals once per frame,
   scale solver iterations by columns, bound stretchiness.
2. **Faces** `{speed:1.5,max:400,size:16,grav:0.5,pop:220,jump:0.5,shake:0.5}`
   Faces multiply, up to 3000. Instanced meshes per (eye, mouth, tint). 3D sphere collisions via a
   grid hash (`collide3`, `stepSpheres`, shared with Balls). Textures are canvas-drawn; in dark theme the
   features use the stage colour.
3. **Sand** `{flow:14,width:12,slide:0.35,collapse:0.65,rumble:0.5,sweep:0,streams:1}`, `SPOUT_Y=300`
   Heightfield cellular relaxation, N=100 (72 on phones). Outflow is capped (`limF`). Avalanches use an
   explicit slump state machine (`sliding`, `baseH`, `peakH`), steep angle about 64 degrees. Up to 5 streams.
4. **Dominoes** `{n:36,gap:0.45,speed:0.35,curve:0.5}`
   Analytic toppling along a curved 3D path; angle solved by bisection each step.
   `Gs = 4*speed*speed*(70/h)`, rest angle `CAP=1.2`, momentum carry `om[i]=max(om[i],om[i-1]*0.5)`.
   Users complained about falling too fast twice, hence speed squared scaling and the 0.35 default.
5. **Balls** `{grav:1,bounce:0.8,size:7,flow:14,pegs:3}`
   Custom sphere physics against pillars. **One InstancedMesh per colour** (6 total) because
   per-instance colour rendered grey. PMREM environment map for reflections.
6. **Blocks** `{size:1,fric:0.6,bounce:0.1,grav:1,rain:1.2,tower:14,boom:0.6,shake:0.6}`
   cannon.js rigid bodies: tap to drop, tower builder, Boom impulse, Cannonball. `MAXB=320`,
   velocity clamp, off-world removal.
7. **Ripples** `{speed:0.34,damp:0.08,size:12,rain:5,edge:0.4,punch:4,depth:40,floaters:8,fsize:9,spray:0.6}`
   2D wave-equation heightfield. tanh soft limit scaled by water depth (drops can be 10x bigger).
   Vertex-colour foam, spray `Points`, floating toys that follow the surface gradient.
8. **Wrecker** `{n:6,balls:3,angle:60,mass:1.5,bounce:0.2,shake:0.7}`, `S=8, L=20, RB=2, RESTI=0.985`
   A Newton's-cradle of `balls` balls plus a swinging wrecking ball hitting a cube of N^3 small metal cubes
   (N^3 is 1, 8, 27, ... up to 1000). Cradle balls use **exact pendulum maths** with angular-velocity exchange on
   collision (restitution 0.985). Do not replace with cannon ball-ball contacts: they gave wrong momentum
   transfer (first ball moved backwards, 8 s delay). Only the last ball is a cannon body on a
   DistanceConstraint. The cube is an InstancedMesh over cannon boxes that sleep until hit.

## Performance (CPU ms per frame, measured headless)

| Case | ms |
|---|---|
| default tabs | 0.2 to 4 |
| sheet 16 panels x 5 layers | ~12 |
| sand, 5 streams | ~12.6 |
| wrecker, 1000 cubes | ~20 avg, peak ~97 |
| faces 3000 | ~5.7 |

The 1000-cube wrecker spike on impact is the worst case.

## Gotchas learned the hard way

- Floor z-fighting: pass a lowered `floorY` (-4.5 / -0.8) to `makeScene`.
- three r128 needs `gl.canvas` when run headless.
- Textures render black in headless GL unless `texImage2D` is patched to accept node-canvas.
- `CELL` const is needed by the ripples floaters.
- Keep `theme` colours flowing through `T`, or dark mode breaks.

## Suggested project structure (next steps)

Vite + ES modules, npm deps `three` and `cannon-es` (cannon.js 0.6.2 API is nearly the same,
check `Body`/`DistanceConstraint`/`SAPBroadphase` usage in blocks and wrecker). Pin three
to a modern version carefully: this code targets **r128** (e.g. `Geometry` is already gone, but
check `PMREMGenerator`, `outputEncoding`, instancing and colour management changes).

```
src/
  main.js            bootstrap
  core/{theme,sound,renderer,camera,scene,spherePhysics,quality}.js
  shell/{tabs,controls,pointer,loop}.js
  sims/{sheet,faces,sand,dominoes,balls,blocks,ripples,wrecker}.js  // export default sim factory
  style.css
index.html
tests/ (see below)
```
Migration order: (1) extract `core.js` into modules and export `T`, `clamp`, `rand`, `makeScene`, etc.;
(2) turn each sim file into `export function createSheet(ctx)` taking a context object instead of closure
globals; (3) swap CDN for npm; (4) add tests; (5) keep a `vite-plugin-singlefile` build so the one-file
deliverable still exists.

## Testing (to recreate)

- **Logic harness (node):** stub DOM (`document.querySelector`, canvas, `requestAnimationFrame`),
  load real `three` and `cannon`, build the sims and call `sim.step(1/60)` N times, asserting no NaN,
  bounded energy, and timing. Good checks: dominoes fall time per domino is not ~0; wrecker first cradle
  ball does not move backwards; sand avalanches trigger; sheet settles on the bed.
- **Screenshots:** `gl` (headless-gl) + `xvfb-run` + `pngjs` + `canvas`. Patch `texImage2D` for canvas
  textures and provide a `gl.canvas` stub.
- **Perf:** time `step()` per tab at default and at heavy settings (numbers above).

## Known limits

- Wrecker at 1000 cubes can hitch on impact on weak devices (governor only reduces pixel ratio/shadows).
- Sheet at maximum panels x layers is heavy on phones.
- Needs network for the CDN scripts (shows a message if THREE fails to load).
- No automated tests are included yet.

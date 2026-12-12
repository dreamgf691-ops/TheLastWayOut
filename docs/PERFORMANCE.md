# Performance & correctness notes (Milestone 0-1)

Measured on: Intel HD Graphics 620 (KBL GT2), i5-7200U, Mesa, Electron 45 / Chrome 156,
ANGLE (desktop GL), X11, 1280x720 window, `fastSim` off, 12 s warm-up + 30 s sample.
Harness presented at ~20-25 fps (XWayland), so use these as RELATIVE numbers only.
Single run per configuration. Tune final Low/Medium thresholds on a real windowed run.

## Baseline (before Milestone 1 changes)
| Scene / preset | fps | median ms | draw calls | tris | GPU ms |
|---|---|---|---|---|---|
| Road, Medium | 22.9 | 50.1 | 175 | 108k | 18.7 |
| Road, Low | 26.3 | 33.5 | 164 | 37k | 13.1 |
| Road, High | 9.7 | 66.9 | 171 | 80k | 35.1 |
| Forest (camp), Medium | 25.0 | 33.5 | 283 | 564k | 18.5 |
| Forest (camp), Low | 27.5 | 33.5 | 280 | 431k | 14.5 |

## Findings that shaped decisions
- GPU time tracks pixel count (High 1280x720 ~2x Medium 896x503), not triangles or lights:
  light budget 0/4/12 gave the same GPU time (18.3 ms) on road and forest.
- 50 m vegetation cells cut triangles 13-58% but raised draw calls (283->477) and CPU submit
  time with no GPU gain -> reverted to 200 m. Render scale is the lever on this GPU.

## Settings classification (`SETTING_CLASS` in `src/core/quality.js`)
- live: gfx/preset/auto, renderScale, shadows, shadowSize, viewDistance, lightBudget, rain, foliage
- rebuild (next level build): density
- restart: antialias, powerPreference, rain buffer size (900, fixed)
- not-implemented (stored, nothing consumes them): effects, anisotropy, textureQuality

## Fixed in Milestone 1
- Scooter disposal leak after streamed handoff; hard `loadLevel` now disposes retired levels.
- `foliage:false` was ignored on levels built after `setGfx`.
- Adaptive quality dropped manual overrides; now `core/adaptive.js` layers on top of them.
- Physics cost scales with the preset, but wall-clock speed does not: low uses 40 Hz / 2 substeps,
  medium 50 Hz / 3, high 60 Hz / 6. Each preset's `substeps × step` covers a slow frame (50/60/100 ms),
  so the simulation keeps real-time speed even when the frame rate drops. Solver iterations are 7/9/14.
- Foot planting never worked: it sampled a mesh merged out of the rig. Now samples the ankle
  joint (drift 0.111 m vs 0.201 m disabled).
- `fabricNormal()` memoized per repeat key.
- Vegetation distance culling now uses world space (streamed levels are moved/rotated).
- Production CSP; Electron blocks navigation/popups/webviews and denies permissions except
  pointer lock + fullscreen.

## Tests
`bun run test` = tools/unit-check.mjs (36) + tools/anim-check.mjs (21) + `tsc --noEmit`.

## Known gaps / backlog
- Road level textures drift upward across repeated hard reloads (127 -> 146 over 5 loads);
  stream cycles are stable. Not yet root-caused.
- No WebGL context-loss handling; charPreview's second renderer loops while hidden.
- Per-material `envMapIntensity` is inert in three r170 (only scene.environmentIntensity applies).
- anisotropy / textureQuality / effects settings do nothing yet.
- Toggling light visibility changes shader program variants (programs 28->48 seen); GPU cost
  did not change in the light-budget experiment, so deferred.
- Level-build env.set(..., true) snaps the mood instantly even during stream handoff.

## Route continuity + stall audit (latest session)
- Every chapter edge streams (no hard reloads); story coordinates map through `Level.toWorld()`.
- Stall bot (`/tmp`-only harness, not shipped) found: loop attempt-2 marker pointed at the fire,
  Chapter 5 fork had no waypoint, and `E` toggled the engine while skipping a line. All fixed.
- Bot could not finish Chapters 1, 4-7 and 9 within its time limit; those are NOT proven stall-free
  (needs a human playthrough, or a bot that collects pickups). Chapter 8 flagged one waypoint-less ride.
- New: antialiasing setting (`auto|on|off`, restart-time, `?aa=0|1` override). Default unchanged.
- Not measured yet (experiment script written, run did not finish): shadow filter type, anisotropy,
  and MSAA cost on the HD 620. Expected lever per earlier data: GPU time follows pixel count.

## GPU experiments (HD 620, road level, GPU timer query, median ms; single run each)
| Change | High (1280x720, shadows) | Medium (896x503) | Low (640x360) |
|---|---|---|---|
| baseline | 35.0 | 18.4 | 13.2 |
| render scale x0.8 | 22.0 | 14.4 | - |
| render scale x0.64 | 16.5 | 12.2 | - |
| shadows off | 29.0 | - | - |
| shadow filter PCF / Basic | 35.4 / 32.5 | - | - |
| anisotropy 8 -> 1 | 36.1 -> 32.4 | 17.6 -> 17.9 | - |
| MSAA off | - | 18.2 | 12.9 |
Conclusions: render scale is the only large lever; shadows ~6 ms; anisotropy, shadow filter and MSAA
are within ~2-3 ms noise, so defaults were left unchanged. The adaptive steps (1, .85, .7, .6, .5)
match the measured curve.

## Story timeline / chapter numbering
The in-game clock runs 10:15 AM → 9:15 PM on day one, then the village chapter opens at
3:20 AM (the night passes off-screen between chapters). The voiced lines are written for
deep night ("itni raat ko", "raat bhar", "stay until morning"), so the 3:20–4:00 AM times
are kept. A caption at the start of the village chapter now states the time passage, and
the duplicate "CHAPTER 6" card is labelled "LATE NIGHT" instead. The external story
document (not in this repo) still numbers chapters one higher ("Gaon" = Chapter 8 there);
renumbering would also mean re-recording voiced lines, so it is left as-is.

## Start-of-game freeze (measured with long-task observer + CPU profiler, HD 620)
- Cause 1 (largest): `Grid` in `core/nav.js` tested every 1.2 m cell against every collision circle/box.
  One blocking pass of ~7.4 s on the road level, hit the first time a waypoint needed routing.
  Fix: obstacles are stamped into the cells they cover (output verified identical: 0 of 21,800 cells differ).
- Cause 2: shaders compiled lazily as each new material type appeared (programs 2 -> 27 -> 42 -> 56 -> 77,
  stalls of 2-3 s). `G.renderer.compileAsync` now runs behind the loading screen / before a stream handoff.
  Remaining: four short stalls (0.4-1.2 s) in the first ~6 s while the opening scene's characters appear.
- Crash scene: `caption` was undefined in `core/roam.js`; the helpers' arrival threw every frame and hung the
  game. Fixed, and the pit scene now recovers from faults. Measured: crash scene max frame gap 117 ms.

## Remaining bed-scene stalls (this session)
- The four 0.4-1.2 s stalls in the first ~6 s were the character rigs: the companion is created in
  `load() -> spawnCompanion()` and the mother in `ch1`, both AFTER `precompile(L)`, so their shared
  material programs compiled lazily on first render. `precompile()` now warms one cached human rig
  (plus helmet) in parallel with the level compile, behind the loading screen. No timing/gameplay change.
- Models are now tiered (low/med/high GLB per slot) and swapped in place on `G.setGfx()`, so Low really
  draws fewer triangles. See `docs/MODELS.md` for the measured budgets and source inventory.

## Size, physics, save and type tooling (latest pass)
- Download size: public/models 343 -> 90 MB (helmet 19.9 -> 1.5 MB, cigarette 7.0 -> 0.2 MB, cast animation
  clips thinned at 0.25 deg), public/tex 26.9 -> 14.0 MB (q95 normals, q88 others). Voice: re-encoded from
  Vorbis ~96 kbps to Opus 32 kbps mono (56.3 -> 23.0 MB, 59% smaller) with `tools/reencode-voice.sh`, and the
  unreachable orphan clips removed; `public/voice` is now 28 MB. Cast bodies were then simplified with
  `gltf-transform simplify` (0.55 ratio) and their embedded textures capped at 512 px
  (`gltf-transform resize`), 67 -> 45 MB with the rig, clips and joint count unchanged; PBR source JPGs
  recompressed to q82 at 1024 px, 14 -> 9 MB. Built `dist` is now about 108 MB (was 168).
- Bike vs thin walls: `Walk.sweep` tests the path each frame. In-game at 26 m/s into a 0.3 m wall, the old
  resolve-only code crossed 3/10 at 20 fps and 2/10 at 30 fps; sweep crossed 0/10.
- Save: `src/core/savegame.js` writes at chapter boundaries only (key `tlwo_save_v1`); no per-frame cost.
- Types: `bun run test` runs `tsc --noEmit` on the @ts-check files and a ratchet
  (`tools/typecheck-ratchet.js`, baseline `tools/typecheck-baseline.json`): no file may get worse.
- `bun run test:layout` renders the touch HUD in Electron at five sizes (needs a display; not in `test`).

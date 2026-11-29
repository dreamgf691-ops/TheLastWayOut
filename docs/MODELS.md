# 3D model inventory, graphics tiers, rigs and mouse default

## Source folders (`models/`)

Everything was renamed to simple camelCase names. `tools/models/slots.json` maps sources to game
slots; `tools/models/convert.mjs` decimates each into tiny flat-PBR GLBs in `public/models/<tier>/`.
At runtime `src/world/assets.js` loads them and `src/world/build.js` swaps them in for the procedural
model — **if a file is missing or fails, the procedural model is used instead**, so a bad file can
never break the game.

| Slot | Source in `models/` | Source tris | Used for |
|---|---|---:|---|
| `bike` | `motorcycle/motorcycle.blend` → `converted/bike/bike.obj` | 26,588 | parked / prop / traffic bikes (richer moto1 model; old `bike/` source is now `bikeSimple`) |
| `car` | `car/car.obj` (+ `.mtl`, `.fbx`, `.3ds`, `.c4d`, `carUnpainted.*`) | 11,786 | cars |
| `truck` | `truck/truck.obj` (+ `.mtl`, `truckQuad.*`, `preview.png`) | 34,904 | trucks |
| `sofa` | `sofa/sofa.obj` (+ `.blend`, `.3ds`, `sofaAlt.fbx`, previews) | 1,732 | sofas |
| `table` | `table/table.fbx` | 2,918 | tables |
| `helmet` | `helmet/helmet.blend` → `converted/helmet/helmet.obj` | 255,888 | Arai RX7GP: rack, bike, worn on head, in hands |
| `lighter` | `lighter/lighter.blend` → `converted/lighter/lighter.obj` | 179,500 | BIC lighter beside every fire pit |
| `tyre` | `tyre/tyre.blend` → `converted/tyre/tyre.obj` | 27,284 | puncture shop + petrol service bay |
| `mug` | `teaMug/teaMug.blend` → `converted/mug/mug.obj` | 59,328 | tea stop bench |
| `cow` | `cow/cow.blend` → `converted/cow/cow.obj` | 17,554 | village + home street cows |
| `dog` | `dog/dog.blend` → `converted/dog/dog.obj` | 2,836 | street dogs in home / road / village |
| `key` | `key/motorbikeKey.usdz` → `converted/key/key.obj` | 1,048 | scooter key: hand, hook, ignition, pocket |

`.blend` / `.usdz` sources are exported to OBJ once with
`blender --background --python tools/models/export_blend.py` (portable Blender, no system install
needed). The rideable **scooter stays procedural** (`motorbike(..., riding=true)`) because it needs
spinning wheels, a steering fork and a key attachment; only its *key* is the imported model.

Extra slots added from the same sources:

| Slot | Source | Used for |
|---|---|---|
| `tv` | `philipsMonitor/monitor.fbx` | living-room TV in the home (replaces `tvSet()`) |
| `street` | `street/street.obj` | flat bitumen strips on the road near the petrol forecourt |
| `carAlt` | `carAlt/carAlt.blend` | SUV traffic variant (`vehicle({kind:'car',variant:'suv'})`) |
| `carUnpainted` | `car/carUnpainted.obj` | hatch traffic variant (`variant:'hatch'`) |
| `bikeSimple` | `bike/bikeCommuter.obj` | every other parked crew bike at the campsite |
| `bikeSuzuki` | `bike/suzukiGsx750.blend` → `converted/bikeSuzuki/bikeSuzuki.obj` | red GSX-750 sports bike at the camp |
| `sofaAlt` | `sofa/sofaAlt.fbx` | living-room sofa in the home |

Traffic cars/trucks now use the imported GLBs in `src/world/variety.js`; bikes stay procedural while
ridden (spinning wheels + rider seat) but use `bikeSimple` when parked at camp.

The only unused 3D source left is `laptop/laptop.dxf` (a low-poly laptop with texture JPGs) — DXF
needs an extra conversion step because Blender 4.2 here has no DXF importer. All archives were removed after extraction — each source now lives in its own folder under `models/`.

## Graphics tiers — low poly at Low, detail at High

`convert.mjs` writes **`public/models/<tier>/<slot>.glb`** for `low`, `med`, `high`. Budgets come from
`slots.json` → `_lod` (0.35 / 0.75 / 1.0 of each slot's `tris`). Measured totals across the static slots:
**10,656 tris (Low) / 18,612 (Med) / 23,945 (High)**. Per slot:

| Slot | Low | Med | High |
|---|---:|---:|---:|
| bike (moto1) | 2,961 | 4,856 | 7,534 |
| car | 1,081 | 1,271 | 1,694 |
| truck | 530 | 878 | 996 |
| sofa | 165 | 349 | 574 |
| table | 114 | 236 | 432 |
| helmet | 400 | 783 | 1,345 |
| lighter | 104 | 168 | 265 |
| tyre | 166 | 257 | 627 |
| mug | 100 | 213 | 377 |
| cow | 216 | 468 | 810 |
| dog | 120 | 260 | 449 |
| key | 39 | 62 | 176 |
| tv | 216 | 467 | 792 |
| street | 12 | 12 | 12 |
| carAlt | 456 | 859 | 1,469 |
| carUnpainted | 1,081 | 1,264 | 1,700 |
| bikeSimple | 817 | 1,159 | 1,612 |
| sofaAlt | 182 | 336 | 605 |

`public/models/README.md` documents the folder layout; `public/models/low|med|high/<slot>.glb` is the
quality separation.

`G.setGfx()` resolves the preset (`low` / `med` / `high` / `ultra` → `modelTier()` in
`src/core/quality.js`), calls `assets.setTier()` then `assets.refresh(G.scene)`, swapping geometry
**in place** — no shader recompile, no level reload. Ultra reuses High. Missing tiers fall back to
the next best one; `?models=off` or `tlwo_models = "off"` uses procedural models everywhere.

### Quality optimisation

Decimation now welds and clusters by **position + normal direction**. Hard edges and thin panels
cannot be collapsed into a neighbouring face pointing another way, so silhouettes and shading stay
close to the source at a lower triangle count. A second, position-only pass is used only when the
normal-aware pass cannot reach the budget, so a dense mesh never silently blows the tri budget.

Regenerate with `bun tools/models/convert.mjs` (optionally pass slot names). To use your own model,
replace the matching `.glb` or edit `public/models/manifest.json`.

## Rigs

Most exported sources (OBJ / FBX / 3DS) have **no rig**: 0 skinned meshes, 0 bones, 0 animation clips.
Two `.blend` sources **do** have real armatures: `cow/cow.blend` (10 cow variants, 36 bones each) and
`dog/dog.blend` (47 bones, jack russell). Neither has animation actions. `tools/models/export_blend.py`
**bakes the armature modifiers into the rest pose** and exports one static low-poly mesh per slot,
because the converter emits static GLBs, not skinned ones. The converter still detects skinned meshes
/ bones / morph targets and reports `RIG DETECTED (baked static)` plus a `rig: true` manifest flag if
one ever reaches it. No animation is available from these files, so a static baked pose is the honest
result — the animals in this game are static anyway.

### Human quality tiers

Every human is a real skinned GLB (no mannequin). Named cast use their own `cast_Ch*` body;
everyone else draws from the generic `char_*` / `mixamoHuman` models. Each human slot in
`public/models/manifest.json` has three variants:

| Tier | Source | Typical triangles | Textures |
|---|---|---:|---|
| low | `<name>_low.glb` (decimated, extras dropped) | ~4.5–8k | ≤256 px |
| med | `<name>_med.glb` (decimated) | ~14k | ≤512 px |
| high | `<name>.glb` (canonical) | ~40–70k | original |

Slots without `_low` / `_med` files reuse the canonical file for every tier. The optimised
variants have identical bone names but duplicated or missing animation clips, so clips always
come from one clean canonical set (`manifest.clips`) and are bound by name to whichever tier's
skeleton is active. That means **all three tiers animate identically** — lowering quality never
costs a gesture. `assets.setAnimatedTier()` hot-swaps cached variants on a graphics change; every
**already-spawned human rebinds in place** — its root, skeleton, mixer, running animation, LOD
registration and attached props (held items, helmet, torch) all survive, because only mesh
geometry and material are replaced. Meshes the low tier drops (teeth, corneas, lashes) are
hidden, not removed, so they come back instantly at higher tiers.

`src/world/glbHuman.js` resolves bones across the Mixamo (`mixamorig12:*`), Indian
(`Default_CC_Base_*`) and female (`Head_08`) naming schemes and authors a breathing idle for
rigs that ship no idle clip. `bun tools/glb-human-check.mjs` verifies all of this headlessly,
including a live in-place tier swap.

The procedural joint rig in `src/world/humanRig.js` (NEAR / MID / FAR LOD, driven by
`src/world/lod.js`) remains the fallback before preload finishes and when `?models=off` is set.

## Mouse default

`mouselook` defaults to `auto` — **free look: move the mouse, no button held** (pointer lock). A
one-time migration in `src/main.js` pulls old `drag` / `right` / invalid saves back to that default;
afterwards the player's choice is respected. `right` (right-click + hold, cursor visible) and `drag`
(left-click + hold) remain selectable in Settings → Controls.

## Visual polish (bike, furniture, people)

- **Playable scooter** (`motorbikeProcedural` in `build.js`): sculpted tank with filler cap, stepped
  rider + pillion saddle with stitching, spoked wheels with tread blocks and brake discs, raked fork,
  curved mudguard/fairing, a real handlebar (clamp, bent tubes, grips, levers, switch pods, two dials,
  mirrors), a finned engine, exhaust with muffler and chain case. The static wheels are tagged
  `staticWheel` so `Scooter` hides them and substitutes its own spinning physics wheels (also given
  tread, spokes and discs).
- **Sofa**: rounded seat/back cushions, armrests and piping are added on top of the imported GLB.
- **TV**: the flat monitor GLB now has a bezel, a curved rear housing, a neck and a base.
- **Wall key**: moved onto the inner face of the `x=5` partition (`x=4.87`) and scaled up; the
  ignition key on the bike sits on the right switch pod so the start/stop animation reads clearly.
- **Ride camera**: free-look pitch widened to `[-1.15, 0.7]` so you can look down at the road/bike.
- **Bookcases**: open side panels, thin back, real shelf boards, and books resting on every shelf
  with visible cream page edges (previously a solid slab with floating books).
- **Kitchen**: tiled backsplash, loft cabinets with handles, a chimney hood, a fridge, utensils and
  a plate added around the existing counter and chulha.
- **People** (`humanRig.js`, near LOD only): eyebrow lines, eye whites with pupils over the painted
  face, and sleeve cuffs.

## Rigged bike (bikeRigged)

`models/bike/bikeTripo.glb` is the unrigged Tripo bike source (38 MB, 20.9 k tris). Run
`blender --background --python tools/models/rig_bike.py` to produce
`models/bike/bikeRigged.glb`, copied to `public/models/bikeRigged.glb`. The optimisation/decimation
is **bike-only**: ~15 k tris and 1.4 MB (512 px textures), with six bones —
`Body`, `Steer`, `FrontWheel`, `RearWheel`, `Stand`, `Key` — and a named `HeadlightGlow` mesh.
No clips are baked; `Scooter` drives the bones directly (steer, wheel spin, stand deploy, ignition
key turn) and flashes the headlight on ignition. The procedural scooter stays the fallback.

The discarded `models/bike/bikeTripo_badRig.glb` had a humanoid rig (Mixamo-style bone names on a
bike mesh) and no useful animation.

## Mobile controls (landscape only)

`index.html` has a Wuthering-Waves-inspired touch layer: a left analog stick with an **always
visible 4-way pad** (up/down = throttle/brake, left/right = steer on the bike — right = right,
left = left on both mobile and laptop; the push-yaw sign was corrected in `game.js`), a look/drag area on
the right half, and a right-side cluster of round action buttons — each keeps its **text label with
a small icon above it**: USE (E), TALK (T), PHONE (P), LIGHT (F), BIKE (B), PUSH (G), FIRE (R), RUN,
MAP (M), BAG (I), CROUCH (C), HELP (H), PAD (stick ↔ pad toggle) and pause.

`src/core/input.js` `setupTouch()` binds them all to the same keyboard codes, so mobile and keyboard
share one action implementation. RUN sets the full `Shift` state (not just the touch fallback), so
sprint, helmet, put-back and FOV all work and the stamina / no-run threshold in `game.js` is
honoured. PHONE calls `phone.toggle()` directly; BAG calls `window.__openInventory()` (the `I`
key was previously unhandled outside the pause menu). Button icons come from `/icons/` and are
inlined by Vite in `src/core/icons.js`.

The **Controls** screen (`#controls`) is now an icon-wise guide with LAPTOP and MOBILE tabs:
laptop shows keycaps, mobile shows the touch-button layout and the 4-way pad. It is built by
`src/core/controlguide.js` from one shared action table.

Android is locked to landscape in `android/app/src/main/AndroidManifest.xml`; a portrait "rotate
your device" overlay covers the web build. Audio and model quality do not change on mobile — the
tiered GLBs keep Low affordable.

## Startup stall in the morning bed scene

Character rigs are created **after** the level's shader precompile (companion in `load()` →
`spawnCompanion()`, mother in `ch1`), so their material programs compiled lazily on first appearance
— the 0.4–1.2 s freezes in the opening bed scene. `precompile()` in `src/game.js` now also warms one
cached human rig (plus helmet) in parallel with the level compile, behind the loading screen. No
gameplay/timing change. See `docs/PERFORMANCE.md`.


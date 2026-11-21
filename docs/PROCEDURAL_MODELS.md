# The Last Way Out — The Three.js Procedural Model System, In Depth

> An exhaustive, source-grounded reference to every procedural object, body part,
> joint, animation, material, texture cache, LOD tier and update loop in the
> game's Three.js layer. Every figure below is taken from the code; citations use
> `file:line` against the repository at commit `60a5fc7`.
>
> Paths are relative to the repository root. "Forward" for every vehicle is
> **+Z** unless stated otherwise. All metres are game-world metres.

---

## Table of Contents

1. [Architecture overview](#1-architecture-overview)
2. [Shared math, randomness and geometry helpers](#2-shared-math-randomness-and-geometry-helpers)
3. [`Level` and the world-construction pipeline](#3-level-and-the-world-construction-pipeline)
4. [`buildHouse()` — procedural buildings](#4-buildhouse--procedural-buildings)
5. [Furniture, props and vehicle factories in `build.js`](#5-furniture-props-and-vehicle-factories-in-buildjs)
6. [The human rig (`humanRig.js`)](#6-the-human-rig-humanrigjs)
7. [Animation: every pose and the `update()` loop](#7-animation-every-pose-and-the-update-loop)
8. [Actors, player body and character preview](#8-actors-player-body-and-character-preview)
9. [Vehicles: the Scooter and traffic](#9-vehicles-the-scooter-and-traffic)
10. [The first-person viewmodel](#10-the-first-person-viewmodel)
11. [Nature: instanced forest, hero trees, bamboo](#11-nature-instanced-forest-hero-trees-bamboo)
12. [`variety.js`, `props.js`, `terrain.ts`](#12-varietyjs-propsjsterraints)
13. [Procedural textures and the PBR override](#13-procedural-textures-and-the-pbr-override)
14. [Environment: sky shader, fog, rain, lightning](#14-environment-sky-shader-fog-rain-lightning)
15. [Level of detail (LOD)](#15-level-of-detail-lod)
16. [The game loop and animation drivers](#16-the-game-loop-and-animation-drivers)
17. [Performance strategies](#17-performance-strategies)
18. [File index](#18-file-index)

---

## 1. Architecture overview

The visual world is built entirely at runtime from Three.js primitives — there
are no imported 3D model files. Everything (people, bikes, houses, trees, food,
textures) is assembled from boxes, cylinders, spheres, capsules, tori, planes,
and shader/canvas-generated textures.

The layers, bottom to top:

| Layer | Modules | Role |
|---|---|---|
| Math / noise / RNG | `src/core/util.ts` | Deterministic randomness, value/perlin-style noise, `clamp`, `damp`, polyline projection. |
| Textures | `src/world/textures.js`, `src/world/pbr.js` | Canvas-drawn albedo maps with a per-key cache; optional Poly-Haven PBR normal/roughness override. |
| World primitives | `src/world/build.js` (`Level`, `bx`/`cyl`/`sph`, `buildHouse`, furniture/vehicle factories) | Collision registration, ground/ribbon meshes, houses, props, static-mesh merging. |
| Characters | `src/world/humanRig.js`, `people.js`, `actors.js`, `playerbody.js` | Skeletal human rig, outfits, held props, AI actor wrapper, player third-person body. |
| Vehicles | `src/world/scooter.js`, `traffic.js` | Physics-driven player scooter; kinematic ambient traffic with car-following and crashes. |
| Nature | `src/world/nature.js`, `variety.js`, `terrain.ts` | Instanced forests, hero trees, bamboo, generic vehicles/buildings/trees, rolling height fields. |
| Atmosphere | `src/world/env.js` | Sky ShaderMaterial, fog, sun/hemisphere lights, rain, lightning, 13 mood presets. |
| Detail management | `src/world/lod.js` | Distance-based rig tier switching with hysteresis and a "speaker always near" focus. |
| Orchestration | `src/game.js` (`G.init`, `G.loadLevel`, `G.step`, `loop`) | Renderer setup, physics substeps, update order, streaming transforms, lip-sync. |

Two facts shape the whole design:

- **Caching is pervasive.** Geometries (`_geo`), materials (`_mat`), faces
  (`_face`), textures (`once()`), PBR clones (`_pbrClones`, `tintCache`,
  `plainCache`) and instanced foliage all reuse objects so hundreds of characters
  and thousands of trees don't allocate unique GPU resources.
- **Animation is data-driven math, not glTF clips.** Poses are string switches
  that write Euler rotations onto an explicit joint tree; a single `update(dt,
  speed)` blends every frame. LOD can freeze the skeleton entirely at distance.

---

## 2. Shared math, randomness and geometry helpers

### 2.1 `src/core/util.ts`

- `clamp(v, a, b) = Math.max(a, Math.min(b, v))` (`util.ts:5`).
- `lerp(a, b, t) = a + (b - a) * t` (`util.ts:6`).
- `damp(a, b, l, dt) = a + (b - a) * (1 - Math.exp(-l * dt))` (`util.ts:7`)
  — **exponential** damping. Note this differs from the *linear* `damp` local to
  `humanRig.js:145` (`a + (b-a) * Math.min(1, l*dt)`). Both exist; which one is
  used depends on the call site.
- `angDiff(a, b)` — shortest signed angular difference (`util.ts:9-13`), used by
  actor turning and head look.
- `RNG` / `mulberry32` (`util.ts:18-35`): seeded generator. `next()` → float in
  `[0,1)`; `range(a, b) = a + (b-a)*f()`. Global `R = new RNG(Date.now() & 0xffff)`
  (`util.ts:36`) drives dynamic traffic behavior; many world generators use their
  own fixed-seed `RNG` for reproducible layouts.
- `noise2(x, y)` (`util.ts:44-49`) and `fbm(x, y, oct)` (`util.ts:51-55`) — value
  noise / fractal Brownian motion used for tree placement density and hill
  heights.
- Tileable `pnoise(x, y, p)` and `pfbm(...)` (`util.ts:79-94`) — the periodic
  noise behind seamless texture generation.
- `nearestOnPoly(pts, x, z)` (`util.ts:57-71`) → `{d, ...}` distance from a point
  to a polyline; used for trail clearance and traffic projection.
- `polyLen(pts)` — cumulative polyline length helper.

### 2.2 `src/world/common.js`

- `ptAt(pts, d)` (`common.js:24-28`) → point `{x, z, yaw}` at arc-length `d` along
  a polyline.
- `projDist(pts, x, z)` (`common.js:30-38`) → nearest arc-length position of a
  point on a polyline (used by traffic to place vehicles relative to the player).
- `forestLevel(G, o)` (`common.js:41-58`) wires a complete outdoor level: `new
  Level` → `rolling()` height → `ground()` → smoothed trails (`smoothPts`,
  `common.js:11-22`) → `ribbon()` + `walk.corridor()` → `scatterForest()` → a
  `surface()` classifier → `walk.bound`/free-roam config.
- Other helpers: `clearing()`, `farLight()`, `shakyBush()`, `windSway()`,
  `makeSnake()`, `nightTick()` (`common.js:66-110`), all using the same
  `Level`/`tex` conventions.

### 2.3 Mesh helpers in `build.js:10-19`

- `S(o)` (`build.js:10`): `withPBR(new THREE.MeshStandardMaterial({ roughness:
  0.9, metalness: 0, ...o }))`. Every standard surface routes through this so the
  PBR layer can attach normal/roughness maps (`§13`).
- `boxUV(geo, w, h, d, m)` (`build.js:12-16`): rescales a box's UVs to real-world
  metres when the material's map is world-scaled. Face dimension table
  `[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]]`, 4 vertices per face.
- `bx(p, w, h, d, mat, x, y, z, ry=0)` (`build.js:17`): bottom-anchored box —
  position `(x, y + h/2, z)`; applies `worldUV` + `boxUV`; `castShadow` and
  `receiveShadow` on.
- `cyl(p, rt, rb, h, mat, x, y, z, seg=14)` (`build.js:18`): bottom-anchored
  cylinder at `y + h/2`.
- `sph(p, r, mat, x, y, z, sx=1, sy=1, sz=1)` (`build.js:19`): centre-anchored
  `SphereGeometry(r, 14, 10)` with scale; `castShadow` on.

---

## 3. `Level` and the world-construction pipeline

`Level` (`build.js:21-152`) is the per-scene container: visual group, 2D walk
collision, physics bodies, per-frame updaters, lights and named references.

### 3.1 Constructor fields (`build.js:22-25`)

| Field | Initial value | Purpose |
|---|---|---|
| `G` | arg | Global context (`G.groups`, `G.mat`, `G.world`, `G.scene`). |
| `name` | arg | Level name. |
| `group` | `new THREE.Group()` | Visual root added to the scene. |
| `walk` | `new Walk()` | 2D walkable union + obstacles (`walk.js:4-62`). |
| `updaters` | `[]` | Per-frame `(dt, t) => …` callbacks. |
| `bodies` | `[]` | Cannon-es bodies owned by the level. |
| `flick` | `[]` | Light-flicker descriptors consumed by `update()`. |
| `puddles`, `ripples`, `swayers`, `pods`, `doors`, `cams` | `[]` | Bookkeeping lists. |
| `spawn` | `{x:0, z:0, yaw:0}` | Entry point, transformed by `place()`. |
| `lights`, `disposers`, `refs` | `[]`, `[]`, `{}` | Lights, teardown callbacks, named story refs. |
| `t` | `0` | Accumulated time passed to updaters. |

Optional fields attached by other modules and transformed by `place()`:
`heightAt`, `groundY`, `surface`, `isIndoors`, `trails`, `core`, `pts`,
`entryPts`, `rideCorr`, `roam`, `pit`, `noPit`, `pits`, `house`, `doorHouses`.

### 3.2 Methods

**`add(o)`** (`build.js:26`) — `group.add(o); return o`.

**`update(dt)`** (`build.js:27`) — advances `this.t` and runs every updater as
`u(dt, this.t)`. Then processes flicker entries:

```js
k = f.base * (0.78 + 0.22*sin(t*f.sp + f.ph) + 0.1*sin(t*f.sp*2.3 + f.ph*2))
f.light.intensity = k * (f.mul ? f.mul() : 1)
if (f.glow) f.glow.material.opacity = 0.5 * (k/f.base) * (f.mul ? f.mul() : 1)
```
Flicker entries come from `lantern()` (`build.js:78`) and `diya()` (`build.js:381`).

**`solid(x0, z0, x1, z1, h=3)`** (`build.js:28-34`) — registers a walk blocker
(`walk.box`) and a static Cannon body: mass 0, `G.mat.ground`, group `STATIC`,
mask `VEHICLE|PROP|GROUND`, a `CANNON.Box(Vec3(|x1-x0|/2, h/2, |z1-z0|/2))`
centred at `((x0+x1)/2, h/2, (z0+z1)/2)`.

**`dynamic(mesh, shape, mass, x, y, z, mat)`** (`build.js:35-40`) — dynamic
`PROP`-group body (`linearDamping 0.15`, `angularDamping 0.35`), registers an
updater that copies body transform to the mesh every frame; also adds the mesh to
the level group.

**`ground(w, d, texKey, rep=1, cx=0, cz=0, color=0xffffff)`** (`build.js:41-53`)
— clones the named texture with `repeat.set(w/rep, d/rep)`. Segments:
`seg = heightAt ? min(80, max(12, floor(max(w,d)/6))) : 1`, so a height field gets
a subdivided plane. For each vertex, local `(x,y)` maps to world `(cx+x, cz-y)`
and local `z` becomes the height from `heightAt`; normals recomputed.

**`ribbon(pts, w, texKey='mud', rep=4, y=0.012, color=0xffffff, wobble=true)`**
(`build.js:54-67`) — builds a textured strip along a polyline. Per point: tangent
from neighbours, normal `(-dz, dx)`, cumulative arc length `acc`; width wobble
`0.75+0.25*sin(i*1.7)`; `w` may be a function `(i, acc) => width`. Samples
`heightAt` at both edges, UVs `(0, acc/rep)`/`(1, acc/rep)`, indexed quads,
`DoubleSide`. Used for roads, trails and rivers.

**`puddle(x, z, r)`** (`build.js:68-70`) — `CircleGeometry(r, 18)`, near-mirror
standard material (`roughness 0.04`, `metalness 0.85`, opacity 0.8), laid at
`groundY(x,z)+0.02`, squashed on Y and randomly rotated; pushes `{x,z,r}`.

**`lantern(x, y, z, o={})`** (`build.js:71-80`) — glass cylinder + cone cap +
base + additive glow sprite (`tex.glow()`), and (unless `o.light === false`) a
`PointLight` with a flicker descriptor `{base: o.int||7, sp: R.range(6,11),
ph: R.range(0,6), glow, mul: o.mul}`.

**`place(x, z, yaw)`** (`build.js:88-144`) — the **streaming transform**. When a
level is re-entered at a different spot it rotates/translates the entire level in
place rather than rebuilding it:

- `ry = (yaw ?? spawn.yaw) - spawn.yaw`; `rot(lx,lz) = { x: lx*c + lz*s, z:
  -lx*s + lz*c }`; `dx,dz` chosen so the old spawn maps to the new one.
- Visuals: `group.rotation.y += ry`, `group.position += (dx, dz)`.
- `apply(p)` mutates in place: 2-element arrays `[x,z]`, 3-element arrays
  `[x,y,z]` (rotating indices 0/2), and objects with numeric `x`/`z`.
- Applies to all `walk.corr[i].pts[j]`, `walk.discs`, `walk.circles`; rectangles
  (`walk.rects`, `walk.boxes`, `walk.bound`) are re-derived from four rotated
  corners (`build.js:109-116`).
- Physics bodies: rotate/translate `position`, `previousPosition`,
  `interpolatedPosition`, and premultiply a Y-axis `yawQ` into `quaternion`
  (`build.js:117-123`).
- World-coordinate callbacks are wrapped with the inverse transform:
  `groundY`, `heightAt`, `surface`, `isIndoors` (`build.js:126-129`).
- Then applies to `spawn`, `trails`, `core` polygons, `pts`, `entryPts`,
  `rideCorr.pts`, `roam`, `pit`, `noPit`, `pits`, `house`, `doorHouses`, and every
  value in `refs` (`build.js:130-140`).
- Records `this.placed = {x, z, yaw, ry, dx, dz}`.

**`translate(dx, dz)`** (`build.js:145`) — `place(spawn.x+dx, spawn.z+dz)`.

**`dispose()`** (`build.js:146-151`) — runs `disposers`, removes all bodies from
`G.world`, disposes all geometries under `group`, removes `group` from the scene.
(Materials/textures are intentionally left cached.)

### 3.3 `mergeStaticMeshes(root, refs=[])` (`build.js:159-194`)

Draw-call optimizer exported from `build.js`. For every parent, it groups direct
child meshes by **material identity**, skipping `InstancedMesh`, invisible,
geometry-less, material-less, array-material, transparent, referenced, and any
mesh carrying `userData` keys. Groups of ≥2 are cloned, baked with
`applyMatrix4(m.matrix)`, combined with `mergeGeometries(parts, false)`, and
replaced by a single mesh. Used on the scooter's bike body (`scooter.js:29`) and
the human rig's fine detail (`humanRig.js:312`).

---

## 4. `buildHouse()` — procedural buildings

`buildHouse(L, o)` (`build.js:196-257`) constructs a complete oriented house and
returns a `house` helper object.

### 4.1 Options (`build.js:199`)

```js
{ x, z, w, d, h = 2.9, rot = 0, wall = 'plaster', col = '#d8c9a8',
  roof = 'tile', floor = 'earth', windows = [], doorX = 0, doorW = 1.1,
  light = null, interior = true, name = '', closedDoor = true, frame }
```
`rotPt(r, cx, cz, lx, lz)` (`build.js:197`) maps local to rotated world
coordinates. `frame` and `light` are destructured but unused; illumination is
added via `house.addLight()`.

### 4.2 Walls (`build.js:200-210`)

Group at `(x,0,z)` rotated by `rot`, wall thickness `t = 0.22`. Wall material:
`mud → tex.mudwall()`, `brick → tex.brick()`, else `tex.plaster(col)`, all via
`S()`. `seg(lx0,lz0,lx1,lz1,hh=h,y0=0)` builds a wall box and, when `y0===0`,
records the rotated endpoints for collision. Segments: back wall, left, right,
and two front segments split around the door opening (`dl = doorX-doorW/2`,
`dr = doorX+doorW/2`). A lintel `bx(g, doorW, h-2.15, t, wm, doorX, 2.15,
d/2+t/2)` leaves a 2.15 m doorway. Each rect is committed with
`L.solid(..., h)`.

### 4.3 Door (`build.js:211-221`)

Hinge group at `(dl, 0, d/2+t/2)`, `userData.open = 0`; leaf
`bx(hinge, doorW-0.04, 2.1, 0.06, tex.wood('#4a3524'), (doorW-0.04)/2, 0, 0)`
and a shared-material sphere handle at `(doorW-0.16, 1.02, 0.055)`. A separate
walk blocker `doorBox` is added/removed by `house.setDoor(open, instant=false)`,
which also sets the hinge target to `-1.7` rad (open) or `0` (closed). An updater
eases `hinge.rotation.y` toward the target with `min(1, dt*3.5)`. Initial state is
`setDoor(!closedDoor, true)`.

### 4.4 Floor, ceiling, roof (`build.js:222-235`)

- Floor texture: `tile → tex.tileFloor()`, `cement → tex.cement()`, else
  `tex.earthFloor()`; `repeat.set(w/2.2, d/2.2)`; plane at `y=0.015`.
- Ceiling: plane at `y=h` with `side: DoubleSide`.
- Roof material: `tin`, `thatch`, `flat`, or default `tile`. Flat → slab + four
  parapets. Sloped → slope `sl = tin ? 0.22 : 0.5` rad; two panels
  `(w+0.9, 0.08, len)` at `±(d/4+0.25)` rotated `±sl`; ridge cap; two triangular
  gable `ShapeGeometry` meshes using the wall material.

### 4.5 Windows (`build.js:236-247`)

Each `wd` has `side` (`s/n/e/w`), `w`, `h`, `y`, `x`. Per side a position/rotation
tuple is chosen; then a pane (`MeshBasicMaterial`, `wd.color` or lit/dark), a
frame and sill (`bx`), optional pale glass circles (`userData.pale`), and three
vertical bars. Multi-storey houses use the simpler `building()` windows in
`variety.js`.

### 4.6 Returned `house` object (`build.js:248-256`)

- `house.bounds` — AABB of rotated corners; interior walk rect (`'in_'+name`)
  and door approach rect (`'door_'+name`) when `interior`.
- Fields: `{ group, hinge, w, d, x, z, rot, doorX, doorOpen, name, doorWorld,
  light: [], bounds }`.
- **`house.local(lx, ly, lz)`** → rotated world `Vector3`.
- **`house.inside(px, pz)`** → strict AABB test.
- **`house.addLight(lx, ly, lz, color, int, dist)`** → `PointLight(..., 1.4)`
  added to `L.group`, tracked in `house.light` and `L.lights`.
- **`house.place(obj, lx, lz, ly=0, ry=0)`** → position via `rotPt`, set
  `rotation.y = rot + ry`, add to level, return obj.
- **`house.setDoor(open, instant=false)`** → described above.

> Note: `local`, `inside`, `addLight` and this `place` belong to the **house
> object**, not to `Level`. `Level` has its own `place()`/`translate()` (`§3.2`).

---

## 5. Furniture, props and vehicle factories in `build.js`

All share `wood() = S({map: tex.wood('#6b4a30')})` (`build.js:260`). A representative
selection (full table in the source):

| Factory | Lines | Construction summary |
|---|---|---|
| `sofa()` | 261 | Cloth `tex.cloth('#7a2e2a','#a8544c','stripe')`; seat `1.9×0.4×0.85`, back `1.9×0.5×0.2`, two arms `0.2×0.3×0.85`. |
| `table(w,d,h)` | 262 | Top `w×0.06×d` at `h-0.06`, four `0.06` legs; `userData.table = {w,d,h}`. |
| `chair()` / `stool()` | 263-264 | Seat+back+4 legs / round wood seat+4 legs. |
| `charpai()` | 265 | Wood frame `1.0×0.04×1.9`, woven rope top `0.9×0.02×1.8`, 4 legs. |
| `bed()` | 266-287 | Frame `2.0×0.36×2.3`, headboard; wrinkled `PlaneGeometry(1.92,2.2,12,18)` sheet with per-vertex sine displacement; folded blanket + cylinder lip; two scaled sphere pillows. |
| `fan(L,parent,x,y,z)` | 288 | Hub + three `0.62×0.012×0.13` blades in pivots; updater spins `blades.rotation.y += dt*9`. |
| `tubeLight(...)` | 289 | Emissive box only — emits no actual light. |
| `tvSet(on)` | 290 | Body + screen (`userData.screen`). |
| `shelf()` / `rack()` | 291-293 | Backing/uprights, 4 boards, 10–12 coloured book boxes. |
| `cupboard()` | 294-300 | Steel almirah `0.62×2.0×1.25`, two doors, two cylindrical handles. |
| `laptop()` | 301-311 | Base, keyboard, hinged lid (`userData.lid`) with emissive screen facing −z. |
| `matka()` / `brassVessel(s)` | 312-313 | Clay water pot (sphere+neck) / brass cylinder+rim. |
| `chulha()` | 314-331 | Mud stove, ember circle, four self-animating flame cones (`onBeforeRender` sine scale), point light, brass pot. |
| `garlandedPhoto()` | 332 | Wood frame, `tex.photoWoman()`, half-torus marigold garland. |
| `pole()` / `wires()` / `streetLight()` | 333-335 | Cement pole + crossarm; 13-point sagging `THREE.Line`; street lamp with `PointLight`. |
| `cow()` | 337-359 | Zebu: barrel/hindquarters/chest/hump/dewlap spheres, neck, head, muzzle, per-side eye/ear/horn, two hide patches, four legs+hooves, tail+tuft; all meshes `castShadow=true`. |
| `dogModel()` | 360 | Body ellipsoid, head sphere, four cylinder legs. |
| `teaStall()` | 371-379 | Counter, top, two posts, tin roof, kettle, stove, three translucent jars, Devanagari "चाय" sign. |
| `marigoldGarland(len)` | 380 | **Private.** 14 alternating orange/yellow spheres on a sine droop. |
| `diya(L,x,y,z,parent)` | 381 | Clay base + emissive flame sphere; `PointLight` with flicker entry. |
| `samadhi(kind, garland)` | 384-393 | Three memorial variants (plinth + block/dome/pillar), optional garland, moss plane. |
| `cremationShed()` | 394-401 | Brick plinth, ash top, four steel posts, tin roof, three grate bars. |
| `gateway(text)` | 402 | Two pillars + lintel, bilingual sign on both faces. |
| `waterTank()` / `stoneMarker()` / `signboard()` / `bush()` | 403-406 | Cylinder tank on four legs; stone block; two posts + `tex.sign()` board; four random leaf spheres. |
| `ridingHelmet(color)` | 407-458 | See §9.5. |
| `helmetRack()` | 459-470 | Wall plank + two helmets (visors up), `userData.helmets`. |
| `motorbike(color, riding)` | 472-496 | See §9.4. |
| `carModel(color)` | 497-503 | See §9.4. |
| `keyHook()` | 505-517 | Plank + nail + hanging key (`userData.keyMesh`). |

---

## 6. The human rig (`humanRig.js`)

This is the most detailed procedural model: ~70 meshes, an explicit skeleton,
painted face textures, clothing patterns, hair styles, accessory options, full
animation and three LOD tiers. `humanRig.js` (463 lines) builds it; `people.js`
supplies outfits and held props.

### 6.1 Module caches and helpers

- Caches (`humanRig.js:32`): `const _geo = new Map(), _mat = new Map(), _face =
  new Map()` — shared across all rigs, previews and actors.
- Local linear `damp(a,b,l,dt) = a + (b-a)*Math.min(1, l*dt)` (`humanRig.js:145`);
  `pick(a)` random element (`:146`).
- Palettes (`humanRig.js:148-154`): `SKIN` (7 tones), `TOPS` (8 triples
  `[primary, secondary, pattern]` with `check`/`stripe`/`plain`/`print`),
  `BOTTOMS` (5 colours).

**Geometry helpers** (all cached in `_geo` by type prefix + fixed-3-decimal
dimensions):

| Helper | Line | Geometry |
|---|---|---|
| `capGeo(r, len)` | `:33-37` | `CapsuleGeometry(r, max(0.001,len), 3, 8)` |
| `boxGeo(w,h,d)` | `:38-42` | `BoxGeometry(w,h,d)` |
| `sphereGeo(r)` | `:43-47` | `SphereGeometry(r, 12, 9)` |
| `partialSphereGeo(r, theta)` | `:62-66` | `SphereGeometry(r,14,10,0,2π,0,π*theta)` — hair/cap crown |
| `headSphereGeo(r)` | `:78-82` | `SphereGeometry(r,22,16)` — higher segments for the painted face |

Helpers: `mesh(parent, geo, mat, x,y,z)` (`:83-85`, sets `castShadow`),
`joint(parent, x,y,z)` (`:86-88`, creates a `Group`), and
`add(parent, geo, mat, x,y,z, tier='core')` (`:182-186`, wraps `mesh` and records
the mesh in `coreMeshes` or `hiMeshes`).

**Materials:**

- `material(color, opts={})` (`:67-76`) — deterministic cache key from color +
  serialized opts (textures contribute their `.uuid`); on miss creates
  `MeshStandardMaterial({color, roughness:0.88, ...opts})` and stores
  `withPBR(m)`.
- `faceMaterial(o, skin)` (`:50-61`) — cache key from
  `[skin, female, moustache, beard, bindi, browColor, age, flat]`. On miss and in
  a browser, tries `tex.face({...})` (`:245-288` in textures.js). Success → white
  material with the painted face map; failure → flat skin colour.
- Clothing (`humanRig.js:170-171`): `fabricNormal(5,4)` (from `pbr.js:97-100`) →
  `clothOpts = { normalMap: fn, normalScale: (0.85,0.85), roughness: 0.95 }`.
  Consequence: a rig built *before* PBR textures finish loading permanently keeps
  the no-normal-map version because the material cache is immutable.
- `tex.cloth(a,b,kind)` and `tex.saree(a,b)` supply patterned fabric (`§13`).
- The mouth is the one uncached material: raw `MeshBasicMaterial('#2a0c09')`
  (`:212`).

### 6.2 `buildHuman(o)` — derived parameters (`:156-190`)

```js
age    = o.age || 'adult'
h      = o.h || ({child:1.15, teen:1.55, adult:1.72, elder:1.63}[age] || 1.7)
s      = h / 1.72                    // global scale
fat    = o.fat || (age === 'elder' ? 1.05 : 1)
skin   = o.skin || pick(SKIN)
female = !!o.female
top, bottom = o.top || pick(TOPS), o.bottom || pick(BOTTOMS)
hairColor = o.hair || (age==='elder' ? '#c9c4b8' : pick([...]))
style  = o.hairStyle || (female ? 'bun' : age==='elder' ? 'thin' : 'short')
simple = !!o.simple                  // fingers collapse to one box
```
`o.flat` overrides all colours to near-black for ghost/flat characters (`:169`).
Materials built at `:172-179`: `skinM` (roughness 0.72), `shoeM`, `hairM`,
`shirtM` (patterned via `tex.cloth` when `top[2] !== 'plain'`), `pantM`, `trimM`.

Skeleton length constants (`:189`): `legL = 0.88*s`, `torsoL = 0.56*s`,
`neckLen = 0.07*s`. Root and `body = joint(root)` at `:188`; `hips = joint(body,
0, legL)` at `:190`.

### 6.3 Every body part, in creation order

**Pelvis** (`:192-194`, core): `CylinderGeometry(0.148*s, 0.164*s, 0.2*s, 12)`,
`pantM`, at `(0, -0.02*s, 0)`, `scale.z = 0.74` (flattened so trousers don't read
as a bulge).

**Torso** (`:196-200`): `spine = joint(hips)`, `chest = joint(spine)` (both at
origin). `torsoMesh` (core): `CylinderGeometry(0.19*s*fat, 0.148*s*fat, torsoL,
14)`, `shirtM`, at `(0, torsoL/2, 0)`, `scale.z = 0.66`. Shoulder caps (hi):
`sphereGeo(0.062*s)` at `(±0.18*s*fat, torsoL*0.86, 0)`.

**Neck & head** (`:202-213`): `neck = joint(chest, 0, torsoL)`; neck cylinder
(core) `CylinderGeometry(0.045*s, 0.055*s, neckLen+0.05*s, 8)`;
`head = joint(neck, 0, neckLen)`; `headR = 0.112*s`. `headMesh` (core):
`headSphereGeo(headR)` with `faceMaterial`, at `(0, headR*1.05, 0)`, scale
`(0.95, 1.15, 1.0)`. Ears (hi): `sphereGeo(headR*0.2)` at
`(±headR*0.88, headR*1.05, -0.005)`. Nose (hi): `sphereGeo(headR*0.16)` at
`(0, headR*0.98, headR*0.98)`. `mouthMesh` (hi, kept out of merging):
`CircleGeometry(headR*0.14, 14)` at `(0, headR*0.4, headR*0.843)`,
`rotation.x=0.55`, `scale.y=0.001`, `visible=false`; exposed as `rig.mouthM`.

**Hair** (`:215-226`, skipped if `style==='bald'`): `turban` → core
`partialSphereGeo(headR*1.18, 0.62)` in `o.turban||'#c4572a'`. Otherwise a core
hair cap `partialSphereGeo(headR*1.07, 0.52)` (thinner for `thin`), assigned to
`hairCap` with `userData.sway=1`; plus hi details: `bun` (one sphere at the
back), `braids` (10 beads: 5 per side), `short` (a fringe box).

**Accessories** (`:227-231`): optional `o.cap` (partial sphere, hi) and
`o.glasses` (two torus rims, hi).

**Arms** (`:233-253`), `upperLen=0.29*s`, `foreLen=0.27*s`, `armR=0.043*s`;
index **0 = left (−1), 1 = right (+1)**:
- `shoulder = joint(chest, side*(0.19*s*fat+0.018*s), torsoL*0.87)`
- shoulder ball (core) `sphereGeo(0.053*s)`; upper sleeve (core)
  `capGeo(armR, upperLen-2*armR)`.
- `elbow = joint(shoulder, 0, -upperLen)`; elbow ball (hi) `sphereGeo(armR*0.9)`;
  forearm (core) `capGeo(armR*0.84, foreLen-2*armR*0.84)`.
- `wrist = joint(elbow, 0, -foreLen)`; hand (core) `sphereGeo(0.045*s)` scaled
  `(0.9,1.25,0.6)` at `(0,-0.02*s,0)`.
- Fingers (hi): `simple` → one box; else four `capGeo(0.011*s,0.075*s)` plus a
  thumb `capGeo(0.014*s,0.055*s)` rotated `z=0.7`.

**Legs** (`:255-270`), `thighLen = legL*0.5`, `shinLen = legL*0.5-0.06*s`,
`legR = 0.072*s`:
- `thigh = joint(hips, side*0.095*s*fat, -0.04*s)`; thigh mesh (core)
  `capGeo(legR, thighLen-2*legR)`.
- `knee = joint(thigh, 0, -thighLen)`; knee ball (core) `sphereGeo(legR*0.72)`;
  shin (core) `capGeo(legR*0.72, shinLen-2*legR*0.72)`.
- `ankle = joint(knee, 0, -shinLen)`; foot (core) `sphereGeo(0.06*s)` scaled
  `(0.85,0.55,2.1)` at `(0,-0.03*s,0.06*s)`; sole (hi) box; toe cap (hi) sphere.

**Clothing extras** (`:272-290`): optional apron / gamchha boxes; female skirt
(core, built raw with `castShadow=false`); saree with `[sc,bc]` colours — open
cylinder skirt + torus hem (core) and pallu + pallu border (hi), using
`tex.saree(sc,bc)` so declared maroon/gold actually appears.

**Tailoring** (`:292-302`, only when `!o.flat`): collar torus, placket box, three
buttons, belt cylinder, buckle box, two pockets, and a watch torus on the **left**
wrist (`arms[0]`).

**FAR LOD proxy** (`:304-310`): a separate group with three cached-geometry
meshes — `pLegs = capGeo(0.11s,0.7s)`, `pBody = capGeo(0.16s*fat,0.42s)`,
`pHead = sphereGeo(0.12s)` — all `visible=false`, `castShadow=false`.

**Merge** (`:312`): `collapseJointDetail(coreMeshes, hiMeshes, new
Set([mouthMesh]))`. This helper (`:98-143`) groups same-material sibling meshes
per parent, clones their geometry, bakes local matrices, merges via
`mergeGeometries` and removes the originals — keeping the mouth separate for
lip-sync. Result: ~70 meshes collapse to far fewer draw calls while each joint
still animates independently.

### 6.4 `humanFromOutfit(key, over={})` (`:16-30`)

```js
const base = OUTFITS[key] || OUTFITS.nishan
const face = base.face || {}
const age = base.h < 1.4 ? 'child' : base.age === 2 ? 'elder' : 'adult'
return buildHuman({ ...base, moustache: face.stache, beard: face.beard,
  browColor: face.brow, bindi: face.bindi, age, ...over })
```
`OUTFITS` (`people.js:8-29`) has 21 presets (nishan, nishant, uncle, daughter,
mother, chacha, father, man1, man2, stranger, chaiwala, farmer, kid, neighbor,
shadow, arunab, karan, aman, rohan, tall). Fields consumed by the rig: `skin,
hair, hairStyle, top, bottom, shoes, h, age, female, glasses, turban, apron,
gamchha, kurta, saree, flat, face{...}`; legacy `long/lungi/thin/tallFace/bangles`
are ignored. Held props from `people.js:32-55`: `makeGlass`, `makeSteelGlass`,
`makeTiffin`, `makePickaxe`.

### 6.5 The skeleton tree (exact hierarchy)

```
root                                   :188
└── body                               :188   animation root (y-offset, fallen roll)
    └── hips                           :190   at (0, legL)
        ├── pelvis mesh (core)
        ├── spine → chest              :197   chest = breathing + torso rotation
        │   ├── torso, shoulder caps (core/hi)
        │   ├── collar, placket, buttons, apron, gamchha, pallu (hi)
        │   └── neck                   :203   at (0, torsoL)
        │       ├── neck cylinder (core)
        │       └── head               :205   at (0, neckLen)
        │           ├── headMesh + painted face (core), ears, nose (hi)
        │           ├── mouthMesh (hi, kept)
        │           ├── hair cap/core, bun/braids/fringe (hi), turban (core)
        │           ├── optional cap + glasses (hi)
        │           └── [playerbody] helmet group
        ├── shoulder[0] = joint(chest, -shoulderW, torsoL*0.87)   LEFT
        │   └── elbow[0] = joint(shoulder, 0, -upperLen)
        │       └── wrist[0] = joint(elbow, 0, -foreLen)
        │           ├── hand (core), 4 fingers + thumb (hi)
        │           └── watch (hi, left only)
        ├── shoulder[1] ... RIGHT (same minus watch)
        ├── thigh[0] = joint(hips, -0.095*s*fat, -0.04*s)         LEFT
        │   └── knee[0] = joint(thigh, 0, -thighLen)
        │       └── ankle[0] = joint(knee, 0, -shinLen)
        │           ├── foot (core), sole + toe cap (hi)
        ├── thigh[1] ... RIGHT
        ├── skirt / saree skirt + hem (core, conditional)
        └── belt (core), buckle + pockets (hi)
└── proxy                              :305   FAR silhouette (no joints)
    └── pLegs, pBody, pHead
```

### 6.6 The `P` rig object (`:314-462`)

**References** (`:315`): `root, body, hips, spine, chest, neck, head, arms, legs,
o, h, fat, legL`.

**State** (`:316-318`):
| Field | Meaning |
|---|---|
| `mouthM`, `mouth = 0` | Mouth mesh + externally-set voice level (lip-sync). |
| `lookX`, `lookY` | Head pitch/yaw targets (radians). |
| `crouch = 0` | Crouch amount 0..1. |
| `tremble = 0` | Fear/shiver amount. |
| `held = null` | Attached prop Object3D. |
| `pose = 'stand'` | Current pose string. |
| `t = Math.random()*8` | Per-rig phase offset so crowds aren't synchronized. |
| `speed = 0`, `phase = 0`, `look = 0` | Animation state / fallback yaw. |
| `lod = { level:2, core:[], hi:[], proxy:[], min:0, max:2, forced:0 }` | LOD contract. |
| `_bite`, `_holdBase` | Runtime-only for eating/drinking and held props. |

**Methods:**

- `setPose(p)` (`:319`) — sets `this.pose`.
- `hold(obj, side=1, off=[0,-0.3,0.12])` (`:321-329`) — detaches any previous
  held object, attaches the new one to `arms[side>0?1:0].elbow` (**elbow, not
  wrist**) at `off*s`, stores `_holdBase = obj.position.clone()`.
- `setLOD(level)` (`:330-338`) — clamps to `[min,max]`; `proxy.visible =
  level===0`, `core.visible = level!==0`, `hi.visible = level===2`.
- `update(dt, spd=0)` (`:339-460`) — the animation loop, next section.

---

## 7. Animation: every pose and the `update()` loop

### 7.1 The `update(dt, spd)` pipeline (`:339-460`)

1. `this.t += dt` (`:340`).
2. **FAR LOD early return** (`:341-344`): at `lod.level === 0`, the only motion is
   `pBody.position.y = 1.12*s + sin(t*2.2)*0.012*min(1,|spd|)`. The skeleton is
   frozen.
3. `speed = damp(speed, spd, 8, dt)` (`:345`, linear local damp).
4. `w = clamp(|speed|/1.5, 0, 1.3)` (walk weight); `ph = phase += dt*(2 +
   speed*2.2)` (gait phase) (`:346-347`).
5. **Old-frame snapshot** (`:351-356`) of body Y, each leg's
   thigh/knee/ankle X, each arm's shoulder X/Z and elbow X, plus chest/hips/head
   rotations — used for final easing.
6. `sit = pose ∈ {sit, pillion, sit_drink, sit_eat}` (`:357`).
7. **Idle breathing** (`:358-359`): `breath = sin(t*1.9)*0.014`;
   `chest.scale.set(1+breath, 1+breath*0.5, 1+breath)`.
8. **Idle sway** (`:360-362`): `head.rotation.z = sin(t*0.8)*0.015 -
   chest.rotation.y*0.25`; small head bob; `hairCap.rotation.z = sin(t*2.3)*
   (0.008 + w*0.02) - head.rotation.z*0.3`.
9. **Sit branch** (`:364-368`): `body.position.y = -0.3*s`; legs
   `thigh.x=-1.4, knee.x=1.5, ankle.x=0.2`; arms `shoulder.x=-0.55,
   elbow.x=-0.9`; `chest.x=0.04`.
   **Walk branch** (`:369-385`): per leg `k=ph+i*π`,
   `thigh.x=sin(k)*0.62*w`, `knee.x=max(0,-cos(k))*0.8*w`,
   `ankle.x=-sin(k)*0.22*w`, `foot.x=sin(k-0.5)*0.16*w` (heel-toe roll);
   per arm `k=ph+(i?0:π)`, `shoulder.x=sin(k)*0.5*w-0.04`,
   `elbow.x=-0.1-w*0.12`; `chest.y=sin(ph)*0.07*w`,
   `hips.y=-sin(ph)*0.04*w`.
10. **Pose overrides** (`:386-419`) — see §7.2.
11. **Mouth + held object** (`:420-431`): if `_bite>0.4` → `head.x +=
    _bite*0.13`, mouth visible at LOD 2 with `scale.y = 0.4+sin(t*14)*0.3`;
    else mouth visible only if `this.mouth > 0.06` with
    `scale.y = 0.001 + clamp(mouth*2.6,0,1)*1.4`. Held props lift toward the
    mouth while biting, otherwise lerp back to `_holdBase` at `min(1, dt*6)`.
12. **Fallen / recovery** (`:432-433`): `fallen` → `body.rotation.z` damped
    toward `1.5`, `body.y=-0.3*s`; otherwise `body.rotation.z → 0` at rate 6.
13. **Crouch** (`:434-437`, when `crouch>0.01 && !sit`): `body.y -= crouch*0.42*s`;
    thighs `-1.1*crouch`, knees `1.9*crouch`.
14. **Tremble** (`:438-441`): `chest.z = sin(t*38)*0.02*tremble`; shoulders
    `+= sin(t*41)*0.02*tremble`; otherwise `chest.z → 0`.
15. **Head look** (`:442-443`): `head.y = damp(head.y,
    clamp(lookY||look,-1.1,1.1), 7, dt)`; `head.x = damp(head.x,
    clamp(lookX,-0.6,0.6), 7, dt)`.
16. **Final easing** (`:444-459`): `kb = 1-exp(-dt*(w>0.25?16:10))`; `bl(a,b)`
    eases body Y, leg/arm rotations, chest X/Y and hips Y toward their freshly
    computed targets. Not eased: `head.x/y`, `body.rotation.z`, `chest.z`,
    `foot.x`, `chest.scale`, `hairCap.rotation.z`.

### 7.2 Every pose

Poses are string values of `P.pose`. After the sit/walk base, overrides are
applied at `:386-432`:

| Pose | Joint values (exact) | Lines |
|---|---|---|
| `stand` | none (generic idle/walk) | `:317` |
| `sit`, `pillion`, `sit_drink`, `sit_eat` | `body.y=-0.3*s`; thighs `-1.4`, knees `1.5`, ankles `0.2`; shoulders `-0.55`, elbows `-0.9`; `chest.x=0.04` | `:357,364-368` |
| `steer` | shoulders `-1.22`, shoulder.z `±0.14` (L+ / R−), elbows `-0.3`; `chest.x=0.07` | `:386` |
| `hands_up` | shoulders `-2.55`, elbows `-0.3` | `:387` |
| `push` | shoulders `-1.05`, elbows `-0.35`; `chest.x=0.16` | `:388` |
| `point` | right arm: shoulder `-1.55`, elbow `-0.05` | `:389` |
| `hug` | shoulders `-0.8`, shoulder.z `∓0.25` (L− / R+), elbows `-1.4` | `:390` |
| `photo` | shoulders `-1.5`, elbows `-1.05` | `:391` |
| `wave` | right: shoulder `-2.4`, shoulder.z `-0.4+sin(t*9)*0.22`, elbow `-0.2` | `:392` |
| `offer` | right: shoulder `-1.0`, elbow `-0.55` | `:393` |
| `hold_hand` | shoulders `-0.5`, shoulder.z `±0.28`, elbows `-0.7` | `:394` |
| `rub` | shoulders `-0.9+sin(t*7+i)*0.1`, elbows `-1.7`, shoulder.z `∓0.5`; `chest.x=0.12` | `:395` |
| `wrench` | `tw=sin(t*5)*0.12`; right shoulder `-1.0+tw`/z`-0.15`/elbow`-0.35`; left shoulder`-1.35`/z`0.12`/elbow`-0.18`; `chest.x=0.5` | `:398-403` |
| `strike` | `k=(t*1.6)%1`, `up=k<0.55?k/0.55:1-(k-0.55)/0.12`; shoulders `-(0.4+2.1*clamp(up,0,1))`, elbows`-0.3`; `chest.x=0.25-up*0.5` | `:404` |
| `eat` / `bite` / `sit_eat` | `cyc=(t*1.35)%1`, `_bite=cyc<0.45?sin(cyc/0.45*π):0`; right shoulder `(sit?-0.35:-0.62)-_bite*0.85`, elbow `(sit?-0.9:-1.15)-_bite*0.7` | `:407-412` |
| `sip` / `sit_drink` / `drink` | `cyc=(t*0.7)%1`, `lift=cyc<0.5?sin(cyc/0.5*π):0`, `_bite=lift*0.5`; right shoulder `(sit?-0.35:-0.7)-lift*0.55`, elbow `(sit?-0.9:-1.35)-lift*0.5` | `:413-419` |
| `fallen` | `body.rotation.z → 1.5`, `body.y=-0.3*s` | `:432` |

Poses actually used by the story: `stand, push, rub, pillion, point, sit, wrench,
photo, eat, sip, sit_drink, hands_up, steer, strike`. Defined but unused:
`sit_eat, hug, wave, offer, hold_hand, bite, drink, fallen`.

---

## 8. Actors, player body and character preview

### 8.1 `Actor` (`src/world/actors.js`, 53 lines)

- Constructor `(G, outfit, over={})` (`:11-18`): `P = humanFromOutfit(outfit,
  over)`, `root = P.root`, `lod.register(P)`, adds root to `G.scene`. State:
  `pos`, `yaw`, `path`, `speed`, `walkSpeed=1.5`, `mode`, `lookTarget`, `stepT`,
  `sfx`, `attach`, `faceYaw`, `hidden`, `stepVol`, `collide`, `torch`.
- Methods: `place(x,z,yaw,y)` (`:19`), `headPos()` (`:20`),
  `setVisible(v)` (`:21`), `pose(p)` (`:22`),
  `walkTo(x,z,speed)` / `walkPath(pts,speed)` (`:23-24`, return Promises resolved
  at the path end), `stop()` (`:25`), `face(target)` (`:26`), `look(target)`
  (`:27`), `giveTorch(on,power)` (`:28-31`, lazy `SpotLight`).
- **`update(dt)`** (`:32-51`):
  - Attached mode: copies `attach` world position/quaternion, `P.update(dt,0)`.
  - Path following: rotate yaw toward target with `angDiff*min(1,dt*7)`, move at
    `min(walkSpeed, d*4+0.3)`, resolve Promise within 0.18 m; optional
    `G.level.walk.resolve` when `collide`.
  - `faceYaw` turn at rate `min(1,dt*5)`.
  - `speed = damp(speed, moving, 8, dt)` (exponential util damp).
  - Ground snap to `G.level.groundY()` outdoors; `root.rotation.y = yaw`.
  - Head look: `P.lookY = clamp(angDiff(yaw, targetYaw), -1.1, 1.1)`;
    `P.lookX = -atan2((t.y??1.2)-1.55, dist)*0.5`; decays `*0.94` with no target.
  - `P.update(dt, speed)`.
  - Footsteps: when `speed>0.4`, decrements `stepT -= dt*speed`; at ≤0 plays
    `audio.footstep(surface, 0.8*stepVol, {x,y:0.1,z})` and resets `stepT=0.78`.
- `dispose()` (`:52`): unregister LOD, remove from scene, dispose geometries.
- Held props are managed directly on the rig: `actor.P.hold(obj, side, off)` and
  `actor.P.hold(null)` (story/act1.js:147-168, act3.js:117, act4.js:361,496).

### 8.2 `playerbody.js` (38 lines)

Singleton `{ G, P, root, helmet, init, update }`.
- `init(G)` (`:8-16`): `P = humanFromOutfit('nishan')`; `helmet =
  ridingHelmet('#c02020')` at `(0,0.12,0.005)`, scale 0.86, attached to
  **`P.head`** so it follows look/turn; hidden until worn.
- `update(dt)` (`:17-37`): helmet visibility from `G.hasHelmet`; visor eases toward
  `(G.hasHelmet && G.visorDown) ? 0 : -0.95`. Third-person body visible when
  `(G.tpp && !G.camOverride) || G.showBody` and a level exists. Ride mode: copies
  `scooter.sit` world transform, pose `sit`, `P.update(dt,0)`. Otherwise pose =
  `G._helmetPoseT>0 ? 'hands_up' : (G.bodyPose || (p.push ? 'steer' : 'stand'))`,
  `P.crouch = p.crouch`, `P.update(dt, p.push ? |vel| : vel)`. This rig is **not**
  LOD-registered, so it always stays at tier 2.

### 8.3 `charpreview.js` (67 lines)

Singleton `charPreview` for the character-select screen.
- `init(canvas)` (`:9-39`): its own `WebGLRenderer({alpha:true})`,
  `PerspectiveCamera(32,...)` at `(0,1.35,3.05)`, hemisphere + key + rim lights,
  a floor disc, and rigs for `['Nishan','Nishant']` via `humanFromOutfit`.
- `select(name)` (`:41-44`), `_resize()` (`:46-53`), `_loop()` (`:55-66`) — the
  loop runs `rig.update(0.016, 0)` (idle breathing/sway only) and a slow turntable
  `root.rotation.y = sin(t*0.5)*0.42`.

---

## 9. Vehicles: the Scooter and traffic

### 9.1 `Scooter` construction (`src/world/scooter.js`, 234 lines)

Material factory `M(o) = MeshStandardMaterial({roughness:0.55, metalness:0.1,
...o})` (`:9`). Scratch vectors `_q,_up,_v1,_v2,_e,_rayFrom,_rayTo` (`:11-15`).
Forward = +Z. Constructor `(G, color='#a31d1d')` (`:18-20`) initialises
`punctured, parked=true, steer=0, lean=0, wheelSpin=0`, `root`, and `lean_g`
(the group that carries body roll).

**Visual parts** (under `lean_g` unless noted):

| Part | Geometry / material | Position / rotation | Lines |
|---|---|---|---|
| Contact shadow | `CircleGeometry(1.0,18)`, basic black opacity 0.3 | added to `G.scene`, `rotation.x=-π/2` | `:22-23` |
| `mk()` helper | `(geo, mat, x,y,z, p=lean_g)` → mesh, `castShadow`, adds to parent | — | `:25` |
| `dark`, `chrome` materials | `M({color:'#161616',roughness:0.8})`, `M({color:'#b8bcc0',metalness:0.9,roughness:0.25})` | — | `:24` |
| `bike` | `motorbike(color, true)` | added to `lean_g`; static wheel meshes hidden (`:28`); `mergeStaticMeshes(bike,[headMesh])` (`:29`) | `:27-30` |
| `headMesh` | lamp sphere; `emissiveIntensity=0` initially | — | `:31-32` |
| Number plate | plane with `tex.sign('MP 04 NN 5721',...)` | `(0,0.33,-0.705)`, `rotation.y=π` | `:34` |
| Tail light | box, emissive red | `(0,0.5,-0.7)` | `:35` |
| `bikeHelmet` | `ridingHelmet('#c02020')`, scale 0.92, visor up (`-0.95`), hidden | `(0,1.12,-0.42)`, `rot(0.1,0,0.2)` | `:37-41` |
| `stand` group | rod `Cylinder(0.018,0.014,0.62,8)` + tip `Cylinder(0.032,0.032,0.05,8)` | `(-0.18,0.44,-0.48)` | `:44-50` |
| `standT=0`, `standTarget=1` | parked on stand until mounted/pushed | — | `:51` |
| `keyFix` | inner group with `makeKeyMesh()`, hidden; `fx.position(0,1.03,0.34)`, `rotation.y=π` | — | `:53` |
| Bag/tiffin hook | box, chrome | `(0,0.75,0.3)` | `:55` |
| `fork` group | two chrome `Cylinder(0.018,0.018,0.78,8)` fork tubes | `(0,0.95,0.5)` | `:57-58` |
| `wheelF` | `this._wheel(fork, 0, -0.74, 0.06)` | front | `:59` |
| `wheelR` | `this._wheel(lean_g, 0, 0.21, -0.62)` | rear | `:59` |

**`_wheel(parent,x,y,z)`** (`:85-92`): group with tyre `TorusGeometry(0.17,0.052,
10,24)` rotated `y=π/2`, rim `CylinderGeometry(0.15,0.15,0.07,14)` rotated
`z=π/2`, and 5 spokes `BoxGeometry(0.075,0.025,0.12)`. Tyre+rim+spokes are moved
into an `inner` group stored in `g.userData.inner` so spin is independent of
steering/suspension.

**Lighting & rider anchors** (`:78-82`): `headLight = SpotLight('#fff1cf', 0, 55,
0.5, 0.55, 1.4)` at `(0,0.93,0.6)` targeting `headTarget` `(0,0.5,6)`; `sit`
rider hip `(0,0.66,-0.2)`; `pillion` `(0,0.66,-0.52)`; `eye` `(0,1.52,-0.12)`;
`brake=0`, `throttle=0`, all wheels `setBrake(60,i)`, `light(false)`.

**Physics** (`:60-77`): collision groups default `{GROUND:1, STATIC:2,
VEHICLE:4, PROP:8}` (`game.js:81`). Chassis: mass 150, `G.mat.vehicle`,
`linearDamping 0.03`, `angularDamping 0.45`, group `VEHICLE`, mask
`GROUND|STATIC|PROP`; box shape `Vec3(0.2,0.15,0.85)` offset `(0,-0.12,0)`;
`angularFactor.set(0.12,1,0.12)`; position `(0,0.7,0)`. `RaycastVehicle` with
`indexRightAxis:0, indexUpAxis:1, indexForwardAxis:2`. Wheel config: radius 0.21,
`directionLocal (0,-1,0)`, `axleLocal (-1,0,0)`, stiffness 45, rest length 0.22,
frictionSlip 3.4, dampingRelaxation 3.6, dampingCompression 5.2,
maxSuspensionForce 1e5, rollInfluence 0, maxSuspensionTravel 0.22,
customSlidingRotationalSpeed −30. Four placements
`(±0.24, 0.02, ±0.62)` → **indices 0,1 front/steered; 2,3 rear/driven**. A
`'collide'` listener calls `_impact(v, position)`; swept CCD state `_lastPos`,
`_ray`, `_hitT`.

### 9.2 `Scooter` methods, getters and state

- Getters: `yaw` (`:107`, Euler 'YXZ' from chassis quaternion), `speed` (`:108`,
  `vehicle.currentVehicleSpeedKmHour / 3.6` → signed m/s), `fwd()` (`:109`,
  `(sin(yaw), 0, cos(yaw))`).
- `setHelmet(on)` (`:93`), `setStand(on)` (`:94-98`, plays `metalClack`),
  `light(on)` (`:99`, headlight intensity 18/0 + lamp emissive).
- `place(x,z,yaw=0)` (`:100-106`) — teleport: zero velocities, set quaternion,
  reset steer/lean and ray origin.
- `setPunctured(v)` (`:110`) — rear wheel `scale.y = 0.55`, position.y `0.17`.
- `stabilize(dt)` (`:111-118`) — torque `40` about the axis rotating "up" toward
  world-up on X/Z, then angular velocity damped by `1-min(1,6*dt)`.
- `uprightCheck(dt)` (`:119-124`) — after `stabilize`, if `up.y < 0.6` for 0.5 s,
  auto-`place()` at current pos/yaw.
- `_impact(v,pos)` (`:125-131`) — throttle `v<3` and 300 ms; plays `audio.thud`
  at `clamp(v/18,0.25,1)` and `camShake(clamp(v/32,0.15,0.8))`.
- **`sweep(dt)`** (`:132-153`) — swept CCD: if moved >0.07 m and >12 m/s, raycast
  the travelled segment (`world.raycastClosest`, mask `STATIC`, `skipBackfaces`);
  on hit, push chassis 0.4 m along the hit normal, cancel inward velocity
  (`v -= 1.4*vn*n`), halve tangential velocity, `_impact(|vn|, p)`.
- **`drive(dt, throttle, steer, brake, maxSpeed=42)`** (`:154-200`):
  1. `sweep(dt)`.
  2. Surface grip: `surface = L.surface(x,z)`; `slip = mud/water/wet ? 2.3 : 4.2`
     applied to all `frictionSlip`.
  3. Steering: `maxSteer = 0.72 - 0.24*clamp(|sp|/22,0,1)`; `steer =
     damp(steer, steer*maxSteer, 11, dt)`; inverted when reversing; applied to
     wheels 0,1.
  4. Engine: `top = min(maxSpeed, 22)` m/s (≈79 km/h cap); forward force `f =
     throttle*260*(1 - clamp(sp/top,0,1)^2*0.8)`; reverse `throttle*90` below
     3.5 m/s; applied to wheels 2,3 with `f * engineSign` (`engineSign = -1`,
     `game.js:34`), ×0.7 if punctured.
  5. Brakes: `bf = brake ? 8+|sp|*0.9 : (throttle===0 ? 0.6 : …)`.
  6. Lean: `lean = damp(lean, -steer*clamp(|sp|/10,0,1)*0.85, 4, dt)`.
  7. Lateral grip cancels sideways velocity by `min(1,10*dt)*clamp(|sp|/2.5,0.2,1)`.
  8. Drag force `-0.9 * horizontal velocity`; yaw damping when straight or reversing.
- `park()` (`:201`) — `parked`, all brakes 70, zero engine force, lean → 0.
- `push(dt, throttle, steer)` (`:202-210`) — foot-pushing: target speed
  `throttle*1.45`, engine force `clamp((target-sp)*160, -220, 220)` on rear
  wheels, brakes 25 when idle, lean → 0.
- `sync(dt)` (`:211-229`) — copies chassis transform to `root` (adding `groundY`
  vertically — physics stays on the flat y=0 plane, only the visual is lifted);
  `lean_g.position.y=-0.34`, `lean_g.rotation.z = lean`; `standT → standTarget`
  driving `stand.rotation.z = -0.15+standT*1.05`; `fork.rotation.y =
  steer*0.9`; `wheelSpin += (speed/0.21)*dt` applied to both `inner` groups;
  front suspension compression adjusts `wheelF.position.y`.
- `dispose()` (`:230-233`) — removes vehicle from world and shadow from scene.

Call site (`game.js:680-685`): physics at 120 Hz (high/ultra) or 60 Hz with
`world.step(1/hz, dt, 8 or 5)`; throttle eased via
`damp(rideThrottle, want, want>cur?1.6:3.4, dt)`; `maxSpeed =
min(rideMax||42, surfaceCap(pos))`; then `drive`, `uprightCheck`, `rideBound`,
`sync`. Speed display: `round(|sc.speed|*3.6)` km/h (`game.js:685`).

### 9.3 Traffic (`src/world/traffic.js`, 131 lines)

Indian "keep left" traffic with car-following, overtaking, horns and real
crashes. **Note: traffic collision is radial, not raycast** — the only raycast
is `Scooter.sweep()`.

- `SPEC` (`:12-16`): `car {len:4.2, v:[10,15]}`, `truck {7.5,[7,10]}`,
  `bike {2,[9,13]}`, `auto {2.6,[7,11]}`, `van {4.4,[9,13]}`,
  `tractor {3.4,[4,7]}`, `cycle {1.8,[3,5]}`, `cart {3.2,[2,4]}` (m, m/s).
- `VARIANTS` (`:18-23`), `AUTO_COLORS` (`:24`), crash radii `RAD` (`:25`),
  `hornOf(k)` (`:26`).
- `makeTraffic(L, G, pts, o={})` (`:28`): `count = o.count ?? 7`;
  `lanesAt = o.lanesAt || (() => [o.lane ?? 2.1])`. Road level uses two lanes
  `[3.5,10.5]` when half-width >9 m else `[2.0]` (`road.js:316`); home level uses
  `[3.5]` (`home.js:256`).
- `mkMesh(kind, seed)` (`:31-38`) picks a deterministic variant/colour via
  `sin(seed)` hashing and returns `vehicle({kind,variant,color})` (`variety.js:58`).
- `addRider(mesh, kind, seed)` (`:39-57`): `human({age,female})` rig,
  `lod.register`, scaled `0.66–0.9` by kind, seated at kind-specific offsets,
  yaw `π` (vehicle forward +z), pose `pillion` (bike/cycle) or `sit`.
- State per vehicle (`:64`): `{m, rider, kind, len, dir, d, speed, want, pref,
  lat, wait, honkT, lcT, placed, near}`. `respawn(v,p0)` (`:66-71`) randomizes
  desired speed, spawn distance 90–230 m ahead or 150–320 m behind, lane pref.
- `latOf(dir,lane) = dir>0 ? -lane : lane` (`:73`) — keeps vehicles left of
  their own heading.
- Per-frame updater (`:74-129`), pushed to `L.updaters`:
  - Player position projected onto the route (`projDist`), player lateral offset
    and speed computed; when riding, uses the scooter chassis.
  - Wait gate, smooth lane change, lead-vehicle search (same dir, lateral gap
    ≤1.9 m) plus `o.obstacles`; player treated as a moving obstacle.
  - Car-following (`:94-100`): `safe = 5 + speed*0.9`;
    `target = min(want, leadSpeed + (gapNet-safe)*0.7)`; accel capped 3.2 m/s²,
    brake 9 m/s².
  - Overtake (`:101-108`): if stuck below 70% desired speed with >1 lane and the
    target lane is free for ±14 m, switch lane, set 6 s cooldown, maybe honk;
    return to lane 0 when clear.
  - Horn (`:109-111`): if blocked by player, gap <9 m and slow, honk every
    3.5–5.5 s.
  - Move & respawn (`:112-115`): beyond ±280/170 m relative to player → respawn.
  - Rendering (`:116-120`): `ptAt` position, `yaw = q.yaw (+π if opposite dir)`,
    lateral offset, steering `= (lat-tgt)*0.04*dir`; `rider.update(dt, speed)` and
    `rider.root.rotation.z = steer*1.6`.
  - Proximity audio (`:121-122`): within 40 m → `audio.passBy` + 55% chance of a
    delayed horn.
  - Crashes (`:123-127`): within `RAD[kind]`, if riding faster than 3 m/s →
    `startCrash` (`core/roam.js`); gentle bumps nudge the chassis + camShake;
    on foot within 1.4 m at >4 m/s → `startCrash`.

### 9.4 Vehicle factories

**`motorbike(color='#a31d1d', riding=false)`** (`build.js:472-496`, forward +Z):
materials `body = S({color, roughness:0.35, metalness:0.4})`, `dark`,
`chrome`. A `lean` group carries roll. Parts: two wheels `TorusGeometry(0.29,0.07,
8,18)` at `z=±0.62` plus chrome hubs; frame `0.16×0.12×1.1`; tank
`0.22×0.26×0.5` at `(0,0.7,0.2)`; seat `0.2×0.08×0.6` at `(0,0.8,-0.35)`;
engine block; fork rotated `x=-0.25`; handlebar `0.6×0.03×0.03` at
`(0,1.02,0.5)`; emissive headlamp sphere (`userData.headMesh`); exhaust;
mudguard; tail lamp; two mirrors. `userData.lean = lean`. When `!riding`,
`lean.rotation.z = 0.16; lean.position.x = 0.1` (side stand).

**`carModel(color)`** (`build.js:497-503`): body `1.7×0.55×3.9`, glass cabin
`1.5×0.5×2.0`, roof `1.46×0.06×1.9`, four wheels `Cylinder(0.33,0.33,0.24,12)`
at `(±0.8,0.33,±1.25)`, head/tail light boxes.

**`truck()`** (`build.js:361-370`) and the inline truck in `variety.js:66-77`
(cab + deck + cargo/tanker cylinder with torus bands + eight wheels +
HORN OK PLEASE sign + lights). **`autoRickshaw()`** (`build.js:336`) and the
inline auto in `variety.js:78-87` (yellow body, canopy, translucent windscreen,
three wheels). **`keyHook()`** (`build.js:505-517`) — plank, nail, hanging key.

The generic `vehicle(o)` (`variety.js:58-135`) also builds van, tractor, cycle,
cart and bike variants (`sports` fairing, `cruiser` rake, `dirt` lift) with
`wheel()` helper tyre+hub (`variety.js:51-57`).

### 9.5 `ridingHelmet(color='#c02020')` (`build.js:407-458`)

Full-face helmet reused on the bike, the rack and the player's head. Materials:
`shell` (roughness 0.24, metalness 0.16), `darker` (0.7× colour), `trim`
`#14181c`, `vent` `#0b0e12`. Helper `dome(rx,ry,rz,x,y,z,mat,seg=24)` creates a
scaled `SphereGeometry(0.15,seg,16)`.

Parts: crown `dome(0.9,1.04,1.2,0,0.06,-0.01)`; tapered nape `dome(0.76,0.74,
0.92,...darker,18)`; rear spoiler box; two cheek guards `dome(0.55,0.72,0.78,
±0.087,-0.025,0.022,shell,16)`; chin bar `0.19×0.082×0.105` at
`(0,-0.082,0.105)`; chin/top/side intake vents; neck-roll torus and retention
strap torus (both `rotation.x=π/2`). Hinged visor group at `(0,0.104,0.028)`
with a transparent cylinder shield (`CylinderGeometry(0.15,0.15,0.115,26,1,true,
-π*0.46, π*0.92)`, opacity 0.72), a rim and two hinges. Visor convention:
`rotation.x = 0` → down, `-0.95` → up. Exposed as `userData.visor` and
`userData.shield`.

`helmetRack()` (`build.js:459-470`) mounts two helmets (visors up) on a plank.

---

## 10. The first-person viewmodel

`src/world/viewmodel.js` (147 lines) draws the player's hand/phone/key/helmet in
front of the camera. Material factory `mat(c,o)` (`:9`) uses
`MeshStandardMaterial` with `depthTest:false` and emissive 0.3× colour.

- `makeKeyMesh()` (`:11-16`): steel blade `0.006×0.004×0.036` and black bow
  `0.022×0.004×0.016`.
- Keyframe arrays (`:18-37`): `POCKET`, `KEY_START`, `KEY_STOP`, `DISMOUNT`
  (format `[t, px,py,pz, rx,ry,rz, keyInHand]`); `POSES = { pocket, phone,
  torch }`.
- `vm.init(G)` (`:41-62`): root added to `G.camera`, `renderOrder=999` on every
  mesh (drawn over the world). Builds forearm/sleeve cylinders, palm sphere,
  thumb + three capsule fingers, the phone (body box, emissive screen plane, rear
  camera lens), the key (`visible=false`) and a scaled `ridingHelmet` for
  take-off/put-on animations. Starts in `POCKET` pose.
- `vm.reset()` (`:63`) clears animations and hides key/helmet.
- Key sequences: `keyStart(sc,onTwist)` / `keyStop(sc,onTwist)` (`:68-76`) play
  `KEY_START`/`KEY_STOP`, firing `onTwist` at the `'twist'` event; `keyStop`
  reveals `sc.keyFix`. `helmetAnim(putOn,onDone)` (`:77-82`) plays a 1.05 s
  put-on/remove animation. `dismount(sc,onStep)` (`:84-87`) plays `DISMOUNT`,
  firing `onStep` when the foot lands.
- `_sample(fr, t)` (`:88-94`) interpolates keyframes with `smoothstep`, carrying
  the discrete key-in-hand flag (index 7) unchanged.
- `update(dt)` (`:95-147`): hidden in third-person or camera-override modes;
  desired pose = `phone.open ? 'phone' : torchActive() ? 'torch' : 'pocket'`;
  damped position/rotation toward the pose; plays active key/helmet/dismount
  animations by sampling frames and firing events; the helmet sequence drives
  `G.hasHelmet`/visor state.

---

## 11. Nature: instanced forest, hero trees, bamboo

`src/world/nature.js` (245 lines). Foundation: `mat(o) = withPBR(MeshStandardMaterial({
roughness:0.95, metalness:0, ...o}))` (`:7`).

**Shared geometries `geos()`** (`:8-19`, lazy singleton):
- `trunk`: `CylinderGeometry(0.55,1,1,6,1)` translated `(0,0.5,0)`.
- `blob`: perturbed `IcosahedronGeometry(1,1)` (`RNG(3)`, per-vertex
  `k=0.78+r.next()*0.44`, `y*k*0.8`).
- `card`: `PlaneGeometry(1,1)` translated `(0,0.5,0)`.
- `rock`: perturbed icosahedron (`k=0.7+r.next()*0.5`, stretched `x*1.2`).

**`makeInstances(group, geo, material, mats, colors, shadow)`** (`:21-30`):
`InstancedMesh` with `setMatrixAt`/`setColorAt`, `frustumCulled=true` and
`computeBoundingSphere()` so whole forests cull as one. `mtx(...)` (`:31-32`)
composes matrix from position/Euler/scale.

**`scatterForest(G, opts)`** (`:34-129`): the workhorse.
- `N = floor(area * density * G.cfg.density)` (`:36-38`). `natural` mode uses a
  jittered grid with noise-modulated acceptance (`:69-80`) instead of uniform
  sampling.
- House exclusion from `level.doorHouses`/`level.house` (radius `max(w,d)*0.75+3`)
  plus `opts.avoid`; trail exclusion via AABBs + `nearestOnPoly` with a noise
  wobble (`:46-68`).
- Each tree (`:83-97`): `s=r.range(0.8,1.5)`, `h=r.range(7,13)*s`, trunk
  `mtx(...)`, 3 blob crown instances at radius 2.2–3.8 (HSL greens), and 6
  crossed foliage cards. Optional `walk.circle` collision near trails.
- Undergrowth (`:104-116`): `floor(area*0.06*density)` plants — ferns, grass
  blades or bush blobs, each with two crossed card instances.
- Materials (`:117-124`): `tex.bark()`, `tex.leaf()`; `cardMat(t)` uses
  `alphaTest=0.45`, `DoubleSide`; `card2` emits two InstancedMeshes (original +
  `makeRotationY(π/2)`).
- Rocks (`:126-127`): `area*0.0035` instances of the perturbed rock geometry.

**Hero trees** (individual, not instanced):
- `makePeepal(scale=1)` (`:132-151`): 7 buttress cones, 6 branches each with 3
  leaf blobs, central crown, chabutra platform, 3 sindoor stones, two red threads.
- `makeBanyan(scale=1)` (`:153-165`): main trunk, 9 branches × 3 blobs, 6 aerial
  roots per branch (ground-reaching or hanging), crown.
- `makeBambooClump(G,opts)` (`:167-183`, private): 55 culms `Cylinder(0.045,0.075,1,5,3)`
  with lean; 4 leaf cards each; optional ghostly dead culms (`opts.glow`).
- `scatterBamboo(G,opts)` (`:185-215`): ring placement around a centre, clearance
  from trails and other clumps, adds clumps to `L.swayers`.
- `makeSplitTree()` (`:217-226`, private), `makeSiris(scale)` (`:228-235`, 26
  dry pods in `userData.pods`), `makeRock(s,col)` (`:237`),
  `makeLog(len,r)` (`:238`), `makePalm(h=8)` (`:240-245`, 9 fronds with explicit
  `YXZ` rotation).

---

## 12. `variety.js`, `props.js`, `terrain.ts`

### 12.1 `variety.js` (204 lines)

`mat(c,o) = withPBR(MeshStandardMaterial({color:c, roughness:0.85, ...o}))`
(`:10`); shared `SKIN`/`CLOTH` palettes.

- `human(o)` (`:19-21`) — alias to `buildHuman(o)`.
- `ghost(o)` (`:23-45`) — translucent tapered body cylinder, pale head sphere,
  dark void face, two glowing eyes, six tattered planes, two arms;
  `userData.float = {t, base:0}`. `floatGhost(g,dt)` (`:46`) bobs/rotates it.
- `wheel(g,x,y,z,r,w,col)` (`:51-57`) — tyre+hub helper.
- `vehicle(o)` (`:58-135`) — generic car/truck/auto/van/tractor/cycle/cart/bike
  (see §9.4). `userData.variant` records the chosen variant.
- `building(L,o)` (`:137-161`) — wraps `buildHouse` and adds optional sign,
  awning, balcony, and extra storeys with emissive windows; returns the `house`
  object.
- `tree(o)` (`:163-191`) — palm/conifer/banyan/bush/neem variants from cylinders,
  cones, spheres; `userData.kind`.
- `terrainPatch(L,x,z,w,d,o)` (`:193-204`) — flat plane + optional crop rows.

### 12.2 `props.js` (164 lines) — story objects

Materials `M/STEEL/STEEL_D/CERAMIC/WOOD/DARK` (`:6-11`); `add(g,mesh,x,y,z)`
helper (`:12`). All return metre-scale `THREE.Group`s.

| Factory | Lines | Highlights |
|---|---|---|
| `makeBiscuit()` | 17-26 | Round biscuit, rim torus, four chocolate dots. |
| `makeSharbat(fill=0.62)` | 28-41 | Steel tumbler + base/rim, red liquid cylinder (`userData.liquid`), petal. Comment: "never glows — the story insists the drink stays ordinary." |
| `makeThali()` | 43-55 | Steel plate + rim, two parathas, pickle bowl + lid. |
| `makeLassi()` / `makeChai()` | 57-74 | Cup with base/top / kulhad with tea surface + torus handle. |
| `makeMatchbox()` / `makeTwigs(n)` | 78-98 | Box + striking strip + stick / twigs + tie. |
| `makePetrolCan()` | 100-109 | Body, top, half-torus handle, spout, cap. |
| `makeSparkPlug()` | 111-120 | Terminal, ceramic, hex, shell, three rings, electrode. |
| `makeCamera()` | 122-131 | Body, viewfinder, lens cylinder + glass, flash. |
| `makePhone()` | 133-141 | Body, emissive screen plane, front/rear camera circles. |
| `makeTorch()` | 143-164 | Wooden handle + wrap; four self-animating flame cones (`onBeforeRender` sine scale/rotation), `userData.flames`. |

> `makePickaxe()` and the other held props (`makeGlass`, `makeSteelGlass`,
> `makeTiffin`) actually live in `people.js:32-55`, not `props.js`.

### 12.3 `terrain.ts` (25 lines)

- `makeHeight(seed=0, amp=1.5)` (`:11-18`):
  `((fbm(x*0.010+s, z*0.010-s,4)-0.47)*0.82 + (fbm(x*0.033-s, z*0.033+s,3)-0.47)*0.18)*amp`.
- `rolling(L, seed, amp)` (`:21-25`): sets `L.heightAt = makeHeight(...)` and
  `L.groundY = (x,z) => heightAt(x,z)`. Safe to call before `ground()`/`ribbon()`
  which sample `heightAt` at build time. Physics stays on the flat y=0 plane;
  only meshes and actors follow the height field.

---

## 13. Procedural textures and the PBR override

### 13.1 `textures.js` (302 lines)

Infrastructure (`:1-23`): `mk(w,h)` canvas; `toTex(c,rx,ry,srgb)` →
`CanvasTexture` with SRGB colour space, `RepeatWrapping`, `anisotropy=4`;
`pixel(w,h,fn)` per-pixel writer; `mix`, `hex`; and **`once(key,f)`** (`:23`) —
the single cache (`cache = {}` at `:4`). Everything is cached via `once` **except**
`sign()` and `face()`, which allocate fresh textures per call.

Texture factories (`export const tex = {...}`, `:25-300`):

| Key | Lines | Algorithm (condensed) |
|---|---|---|
| `envMap()` | 28-39 | 256×128 equirect gradient + radial sun; used as `scene.environment`. |
| `grass()` / `mud()` / `road()` | 40-51,73-77 | `pfbm` multi-scale noise; green/earth/asphalt palettes. |
| `leaf()` / `bark()` / `barkLight()` / `bamboo()` | 52-72 | Noise + node bands; foliage and wood tones. |
| `plaster(col)` / `mudwall()` / `brick()` / `tile()` / `tin()` / `thatch()` | 78-113 | Wall/roof surfaces; brick has 8 offset rows + mortar; tin has corrugation + rust. |
| `wood(col)` / `stone(col)` / `cement()` | 114-129 | Directional grain / moss / speckle. |
| `tileFloor(a,b)` / `earthFloor()` / `ash()` | 130-147 | 4×4 checker with grout / dirt / ash. |
| `foliage()` / `fern()` / `grassBlades()` / `bambooLeaf()` | 149-194 | Canvas-drawn alpha cutouts seeded with `RNG`, used on crossed cards. |
| `glow()` | 195-200 | Radial gradient sprite for lanterns/lights. |
| `sign(text,bg,fg,w,h,font)` | 201-223 | Uncached; auto-shrinking multi-line text, Devanagari-aware, redraws after `document.fonts.ready`. |
| `cloth(a,b,kind)` | 224-236 | 128² `check`/`stripe`/`print` pattern + per-pixel noise. |
| `saree(a,b)` | 237-244 | Base colour + two gold bands + faint dots. |
| `face(o)` | 245-288 | Uncached 512×256 painted face: gradient skin + noise, eyes/brows/nose/mouth, optional moustache/beard/bindi/wrinkles/hollow. |
| `photoWoman()` | 289-299 | Painted portrait for `garlandedPhoto()`. |
| `worldUV(mat)` | 302 | Reads `mat.map.userData.world` (metre scale set by PBR layer) for `boxUV`. |

### 13.2 `pbr.js` (100 lines) — optional PBR upgrade

- `SETS` (`:10-25`) maps texture keys to Poly Haven CC0 slugs + world-metre
  scales: `plaster→beige_wall_001 (2.4m, tint)`, `mudwall→clay_plaster`,
  `brick→brick_wall_02`, `tile→clay_roof_tiles_02`, `tin→corrugated_iron_03`,
  `wood→wood_planks (1.2m, tint)`, `cement→concrete_wall_008`,
  `tileFloor→floor_tiles_06`, `earthFloor→dirt_floor`, `stone→rock_boulder_dry`,
  `bark→bark_brown_01`, `grass→grass_ground`, `mud→gravel_road`,
  `road→asphalt_02`.
- `preloadPBR()` (`:29-42`): loads `diff/nor/rough` JPGs from `./tex/`, builds
  textures (diffuse SRGB; normal/rough downscaled to 512 with `NoColorSpace`),
  computes average colour, stores `pbrTex[slug]`, then `installPBR()`. A failed
  load resolves `null` and keeps the procedural fallback.
- `tinted(slug,col,m)` (`:45-56`) — recolours a PBR diffuse by channel ratio,
  sets `userData = {slug, world:m}`; `plain(slug,m,rep)` (`:57-63`) — clones with
  optional repeat.
- `installPBR()` (`:64-70`) replaces `tex[k]` with PBR-backed factories where a
  set loaded.
- `cloneUV(t,map)` (`:75-85`) — caches cloned normal/rough textures keyed by
  `uuid|repeat|offset|wrap` so many materials sharing a map don't re-upload.
- **`withPBR(m)`** (`:86-94`): if `m.map.userData.slug` is loaded, attaches
  cloned normal (`normalScale 1.1`) and roughness maps and sets `roughness=1`.
  This is why `S()` in build.js and `mat()` in nature/variety route through it.
- `fabricNormal(rx=4,ry=3)` (`:97-100`) — cloned linen normal map; used by the
  human rig for cloth.

---

## 14. Environment: sky shader, fog, rain, lightning

`src/world/env.js` (136 lines).

### 14.1 Mood presets (`:9-23`)

13 presets `day, evening, dusk, night, storm, rain, drizzle, deep, still,
predawn, dawn, indoor, homeDay`. Each defines `{top, hor, fog, amb, hemiS, hemiG,
sun, sunC, sunDir, rain, wind, exposure}`. Examples: `day` (fog .0035, sun 2.6,
rain 0, exposure 1.0), `storm` (fog .036, sun 0.5, rain .9, wind .75, exposure
2.1), `indoor` (sun 0, rain 0, exposure 1.6), `homeDay` (sun 2.8, exposure 1.0).

### 14.2 Scene objects (`:25-80`)

- Module scratch `Vector3`/`Color` objects (`:7-8`) avoid per-frame allocation.
- `hemi = HemisphereLight(...)`, `sun = DirectionalLight(...)` with shadows
  (map size 512/768/1024 by graphics preset; shadow camera ±22, near 1, far 200,
  bias −0.0008, normalBias 0.04) (`:29-34`).
- `fog = FogExp2(0x000000, 0.02)` on `sc.fog`.
- **Sky dome** (`:37-51`): `SphereGeometry(900,24,14)`, `ShaderMaterial`
  (`BackSide`, `depthWrite:false`, `toneMapped:true`). Vertex shader forces
  `gl_Position.z = gl_Position.w`. Fragment: gradient `mix(hor,top,pow(t,0.65))`,
  horizon darkening/band, sun disc/glow, hashed stars, and additive lightning
  flash. `renderOrder=-10`, `frustumCulled=false`.
- **Horizon silhouette** (`:54-66`): 128-segment ring at radius 430, height from
  `noise2`, black unlit `DoubleSide`, `renderOrder=-9`.
- **Rain** (`:67-72`): 500/900/1400 line segments by quality; seeded positions
  in a 28×14×28 box around the camera, `frustumCulled=false`.
- **Lightning** (`:73-77`): 10-point jagged `Line`, initially hidden.

### 14.3 Methods

- `set(name, instant=false)` (`:81`) — switch mood (`instant` snaps interpolation).
- `get raining()` (`:82`) — `rainAmt > 0.08`.
- `strike(dist=1, camPos)` (`:83-101`) — flash, thunder audio, jagged bolt near
  camera (hidden after 170 ms), secondary flash at 120 ms.
- `update(dt, camPos)` (`:102-135`) — interpolates all mood values at
  `k = 1-exp(-dt*0.55)`; sets exposure (`renderer.toneMappingExposure = 1.05 *
  exposure`), lights, fog (`color = horC*0.9`), sky uniforms; stars hidden in
  bright moods; sky/horizon follow camera; wind gusts; storm lightning every
  14–34 s; `flashV` decay; rain drops recycled in a camera-relative box with
  wind lean, opacity `0.18 + rain*0.25`.

---

## 15. Level of detail (LOD)

`src/world/lod.js` (65 lines) plus rig-side support in `humanRig.js`.

- Tiers: **2 NEAR** = full rig + fine detail + animation; **1 MID** = skeleton
  animates, fine detail hidden; **0 FAR** = 3-mesh static silhouette, no
  skeletal animation (only a cheap body bob, `humanRig.js:341-344`).
- Constants: `NEAR=26`, `MID=72`, `HYST=1.22` (`lod.js:9`).
- `lod.register(rig, o)` (`:19-26`) sets optional `min/max/forced` and adds to
  `items`; `unregister` (`:28-31`), `clear()` (`:33`).
- `update(camPos, playerPos, dt)` (`:35-61`): throttled to ~8 Hz (`_t >= 0.12`),
  skips invisible roots, forces max tier for `focus` rig or `lod.forced`, else
  `d < 26 ? 2 : d < 72 ? 1 : 0` with hysteresis (downgrade only past
  `26*1.22`/`72*1.22`). Calls `rig.setLOD(level)`, counts tiers.
- `stats()` (`:64`) → `lod near/mid/far`.
- Registration: `Actor` (`actors.js:13`), traffic riders (`traffic.js:43`),
  `game.js:293`. `playerbody`/`charpreview` rigs are not registered (always tier 2).
- Driver: `lod.update(camera.position, player.pos, dt)` at `game.js:697`;
  `lod.focus` set to the speaking actor's rig at `game.js:714` so the speaker
  stays fully detailed.

---

## 16. The game loop and animation drivers

`src/game.js` renderer setup (`G.init`, `:44-121`): `WebGLRenderer` with
`ACESFilmicToneMapping`, exposure 1.05, SRGB output; `scene.environment =
tex.envMap()` with intensity 0.55; camera `PerspectiveCamera(70, …, 0.08, 600)`
(the 600 m far plane is chosen because `FogExp2 @ 0.02` hides past ~200 m —
`:52-56`). A separate loading scene renders a rotating model between module loads.

**`loop(now)`** (`:622-664`):
- `dt = min(0.05, raw)`; one-shot FPS watchdog drops graphics quality if a
  pathological >250 ms frame or a 3 s window under 20 fps occurs (`:628-636`).
- Skips rendering entirely with no level (except the loading scene) or while
  paused (draws one frame on dirty).
- `fastSim` headless mode runs many `G.step(0.05)` calls and renders every 8th
  frame (`:655-659`).
- Normal: `G.lastDt = dt; G.step(dt); renderer.render(...)`.

**`G.step(dt)`** (`:665-733`) — the authoritative update order:

1. Walkthrough/countdown timers and `until` predicates (`:668-671`).
2. `playerUpdate(dt)` (`:673`).
3. `roamUpdate(G,dt)` and `fire.update(G,dt)` (`:674`).
4. Physics: `world.step(1/hz, dt, maxSubSteps)` at 120 Hz (high/ultra) or 60 Hz
   (`:678-679`).
5. Scooter: throttle easing → `drive` → `uprightCheck` → `rideBound` → `sync`,
   or `push`/`park`; speedometer update (`:680-685`).
6. Retired-level cleanup after 40 s or 150 m (`:688-694`).
7. `L.update(dt)` (level updaters + flicker) (`:695`).
8. `for (a of G.actors) a.update(dt)` — each rig's animation, pathing and
   footsteps (`:696`).
9. `lod.update(camera.position, player.pos, dt)` (`:697`).
10. **Lip-sync** (`:698-716`): reads `G.speaking.h.level()`; picks the speaker's
    rig (companion for "Nishant", nearest eligible actor otherwise), sets
    `lod.focus` to it, and writes `a.P.mouth = level` for the speaker (others
    decay `*0.7`).
11. `companionUpdate(dt)`, `companionAI.update`, `keyaid.update` (`:717-719`).
12. `G.env.update(dt, camera.position)` and `horror.update` (`:720-721`).
13. Interaction, camera, nav, audio state, clock (`:722-727`).
14. Fear/tired smoothing and `onUpdate` hook (`:729-732`).

**Level loading / streaming** (`G.loadLevel`, `:192-...`): dynamic `import()` of
level modules (`LEVELS` map), optional streamed reuse of an existing level via
`G.streamLevel`, warm preloading during quiet dialogue beats (`G.preload`,
`:181-191`), and `Level.place()` transforms (`§3.2`) so a revisited level is
moved rather than rebuilt. `G.addActor`/`removeActor`/`spawnCompanion`
(`:302-315`) manage actors and their LOD registration.

---

## 17. Performance strategies

The system repeatedly trades memory for draw calls and CPU:

1. **Geometry caches** — `_geo` in `humanRig.js` and `nature.js`, `geos()` in
   nature; identical primitives are shared.
2. **Material/texture caches** — `_mat`, `_face`, `textures.js` `once()`,
   `pbr.js` clone caches. Immutable caches are why cloth normal maps and painted
   faces "stick" after first build.
3. **Mesh merging** — `mergeStaticMeshes` (build.js:159) and
   `collapseJointDetail` (humanRig.js:98) collapse same-material siblings per
   parent, preserving joints.
4. **Instancing** — `makeInstances` renders thousands of trees/rocks/cards with
   a handful of `InstancedMesh` draws, culled as a whole.
5. **LOD** — three tiers with hysteresis; far rigs freeze their skeleton and
   show a 3-mesh proxy; the speaker is pinned to near.
6. **Timestep discipline** — 60/120 Hz physics substeps only where needed;
   `dt` clamped to 0.05; FPS watchdog auto-downgrades graphics.
7. **Camera-relative effects** — sky dome, horizon, rain and sun follow the
   camera; fog hides the far plane; scratch vectors avoid per-frame allocation.
8. **Update throttling** — LOD updates at ~8 Hz; lip-sync speaker selection
   cached until speaker/cast changes; footsteps gated by speed.

---

## 18. File index

| File | Lines | What it defines |
|---|---|---|
| `src/core/util.ts` | ~94 | `clamp`, `lerp`, `damp`, `angDiff`, RNG/noise, polyline helpers. |
| `src/world/common.js` | 110 | `ptAt`, `projDist`, `forestLevel`, world helpers. |
| `src/world/build.js` | 517 | `Level`, `S`/`boxUV`/`bx`/`cyl`/`sph`, `buildHouse`, `mergeStaticMeshes`, furniture/vehicle factories. |
| `src/world/humanRig.js` | 463 | `buildHuman`, `humanFromOutfit`, caches, poses, `P.update`, LOD proxies. |
| `src/world/people.js` | 55 | `OUTFITS`, held prop factories. |
| `src/world/actors.js` | 53 | `Actor` wrapper — pathing, look-at, footsteps. |
| `src/world/playerbody.js` | 38 | Third-person player rig + helmet. |
| `src/core/charpreview.js` | 67 | Character-select turntable preview. |
| `src/world/scooter.js` | 234 | `Scooter` visual + Cannon `RaycastVehicle`, `drive`/`sync`/`sweep`. |
| `src/world/traffic.js` | 131 | Traffic specs, lanes, following, overtaking, crashes. |
| `src/world/viewmodel.js` | 147 | First-person hand/phone/key/helmet sequences. |
| `src/world/nature.js` | 245 | Instanced forest, hero trees, bamboo, rocks. |
| `src/world/variety.js` | 204 | Generic human/ghost/vehicle/building/tree/terrain factories. |
| `src/world/props.js` | 164 | Story food/tool props. |
| `src/world/terrain.ts` | 25 | `makeHeight`, `rolling`. |
| `src/world/textures.js` | 302 | Procedural canvas texture factories + cache. |
| `src/world/pbr.js` | 100 | Poly Haven PBR override layer. |
| `src/world/env.js` | 136 | Mood presets, sky shader, fog, rain, lightning. |
| `src/world/lod.js` | 65 | Distance-based rig LOD manager. |
| `src/game.js` | ~900 | Renderer, main loop, physics, streaming, lip-sync, update order. |

---

*End of document. All line references are to the source at the commit noted at
the top; when code changes, re-verify the cited lines before relying on exact
constants.*

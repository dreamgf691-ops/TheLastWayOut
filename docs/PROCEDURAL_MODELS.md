# The Last Way Out — Procedural Model System

Concise, source-grounded reference to the Three.js procedural models. Citations are `file:line` at commit `60a5fc7`. Forward for all vehicles is **+Z**; units are metres.

## Architecture

Everything is assembled at runtime from Three.js primitives — no imported models. Layers (bottom → top):

| Layer | Modules |
|---|---|
| Math/noise/RNG | `src/core/util.ts` |
| Textures + PBR | `src/world/textures.js`, `pbr.js` |
| World primitives | `src/world/build.js` (`Level`, `bx/cyl/sph`, `buildHouse`, factories) |
| Characters | `humanRig.js`, `people.js`, `actors.js`, `playerbody.js`, `charpreview.js` |
| Vehicles | `scooter.js`, `traffic.js` |
| Nature | `nature.js`, `variety.js`, `terrain.ts` |
| Atmosphere / LOD | `env.js`, `lod.js` |
| Orchestration | `src/game.js` (`G.init`, `G.step`, `loop`) |

Two themes: aggressive caching (geometries, materials, faces, textures, PBR clones, instancing) and data-driven animation (pose strings write Euler rotations onto an explicit joint tree; one `update()` blends them).

## Shared math (`util.ts`, `common.js`)

- `clamp`, `lerp`, `damp(a,b,l,dt)=a+(b-a)(1-e^{-l·dt})` (exponential; `util.ts:5-7`). `humanRig.js:145` has its own **linear** `damp(a,b,l,dt)=a+(b-a)·min(1,l·dt)`.
- `RNG`/mulberry32 (`:18-35`); global `R = new RNG(Date.now()&0xffff)` (`:36`). Fixed seeds for reproducible layouts.
- `noise2`/`fbm` (`:44-55`) for tree density and hills; tileable `pnoise`/`pfbm` (`:79-94`) for seamless textures; `nearestOnPoly` (`:57-71`) for clearance/projection.
- `common.js`: `ptAt(pts,d)` (`:24`), `projDist(pts,x,z)` (`:30`), `forestLevel(G,o)` (`:41-58`) wires ground→trails→forest→surface, plus `clearing/farLight/shakyBush/windSway/makeSnake/nightTick` (`:66-110`).

## `Level` (`build.js:21-152`)

Container: visual `group`, 2D `walk` collision, Cannon `bodies`, `updaters`, `flick`, `lights`, `refs`, `spawn={x,z,yaw}`.

| Method | Lines | Behavior |
|---|---|---|
| `add(o)` | 26 | add to group |
| `update(dt)` | 27 | run updaters `(dt,t)`, then flicker `k=base(0.78+0.22sin(t·sp+ph)+0.1sin(2.3t·sp+2ph))` |
| `solid(x0,z0,x1,z1,h=3)` | 28-34 | walk box + static `CANNON.Box` (group STATIC) |
| `dynamic(mesh,shape,mass,x,y,z,mat)` | 35-40 | dynamic PROP body; updater copies transform to mesh |
| `ground(w,d,texKey,rep,cx,cz,color)` | 41-53 | subdivided plane; samples `heightAt` at each vertex |
| `ribbon(pts,w,texKey,rep,y,color,wobble)` | 54-67 | textured strip along polyline; `w` can be `(i,acc)=>width` |
| `puddle(x,z,r)` | 68-70 | near-mirror circle at `groundY+0.02` |
| `lantern(x,y,z,o)` | 71-80 | glass+cone+base+glow sprite + flickering `PointLight` |
| `place(x,z,yaw)` | 88-144 | **streaming transform**: rotate/translate the whole level in place — visuals, walk geometry, body positions/quaternions, and wrap `groundY/heightAt/surface/isIndoors` with the inverse; mutates `spawn/trails/core/pts/…/refs` |
| `translate(dx,dz)` | 145 | `place(spawn.x+dx, spawn.z+dz)` |
| `dispose()` | 146-151 | run disposers, remove bodies, dispose geometries |

`S(o)` (`build.js:10`) wraps every standard material in `withPBR()`. `bx/cyl/sph` (`:17-19`) are bottom-/bottom-/centre-anchored with shadows. `mergeStaticMeshes(root,refs)` (`:159-194`) merges same-material siblings (skips instanced/transparent/`userData`/refs).

## `buildHouse(L,o)` (`build.js:196-257`)

Options (`:199`): `{x,z,w,d,h=2.9,rot=0,wall='plaster',col,roof='tile',floor='earth',windows=[],doorX=0,doorW=1.1,closedDoor=true,interior=true,name}`. (`frame` and `light` are destructured but unused.)

- Walls: thickness 0.22; `mud/brick/plaster` textures; back/left/right + two front segments split around door; lintel leaves a 2.15 m opening; each rect → `L.solid()` (`:200-210`).
- Door: hinge group, wood leaf + shared-material handle; `house.setDoor(open,instant)` toggles the walk blocker and eases hinge to −1.7 rad at `min(1,dt·3.5)` (`:211-221`).
- Floor (earth/tile/cement) at y=0.015, ceiling at y=h; flat roof + parapets or sloped panels (`sl=0.22` tin / `0.5` else), ridge and gables (`:222-235`).
- Windows (`:236-247`): pane/frame/sill per side, optional pale glass + 3 bars.
- Returns `house` with `bounds`, `doorWorld`, `light[]`, and helpers: `local(lx,ly,lz)`, `inside(px,pz)`, `addLight(lx,ly,lz,color,int,dist)`, `place(obj,lx,lz,ly,ry)`, `setDoor()` (`:248-256`).
- `variety.building()` (`:137-161`) wraps this and adds sign/awning/balcony/extra storeys.

> These helpers belong to the returned **house**, not to `Level` (`Level.place()` is different).

## Human rig (`humanRig.js`, 463 lines)

Caches `_geo/_mat/_face` (`:32`). Geometry helpers: `capGeo`, `boxGeo`, `sphereGeo`, `partialSphereGeo`, `headSphereGeo` (`:33-82`) keyed by type+fixed-3-decimal dims. `material()` (`:67-76`) caches by color+opts (textures use `.uuid`); `faceMaterial()` (`:50-61`) caches painted faces from `tex.face()`. Cloth uses `tex.cloth()` + `fabricNormal(5,4)` — a rig built before PBR loads permanently keeps the plain material (immutable cache).

`buildHuman(o)` (`:156-312`): derived `h` (child 1.15 / teen 1.55 / adult 1.72 / elder 1.63), `s=h/1.72`, `fat`, skin/top/bottom/hair from palettes (`:148-154`); `legL=0.88s`, `torsoL=0.56s`, `neckLen=0.07s`.

**Body parts** (core = silhouette, hi = fine detail; index 0 = left, 1 = right):
- Pelvis cylinder `0.148/0.164×0.2` flattened z=0.74; torso cylinder `0.19s·fat→0.148s·fat` height `torsoL`, z=0.66; shoulder caps (hi) (`:192-200`).
- Neck cylinder; head sphere `headR=0.112s` with painted face; ears/nose (hi); mouth circle (hi, kept out of merging, `rig.mouthM`) (`:202-213`).
- Hair: turban (core) or cap (core, `userData.sway`) + bun / 10 braid beads / fringe (hi) (`:215-226`); optional cap, glasses (hi).
- Arms: shoulder ball + upper sleeve (core) → elbow ball (hi) + forearm (core) → wrist + hand (core) + 4 fingers/thumb (hi); watch on left (`:233-253,301`).
- Legs: thigh → knee ball + shin → ankle + foot (core) + sole/toe (hi) (`:255-270`).
- Clothing: apron/gamchha; female skirt; saree (open cylinder skirt + torus hem core, pallu hi) via `tex.saree(sc,bc)`; collar/placket/buttons/belt/buckle/pockets when `!flat` (`:272-302`).
- FAR proxy: 3 cached meshes — `pLegs`, `pBody`, `pHead` (`:304-310`). `collapseJointDetail(core,hi,{mouth})` (`:98-143`) merges same-material siblings per parent.

**Skeleton tree** (`:188-305`):
```
root → body (y-offset, fallen roll) → hips
  ├ pelvis
  ├ spine → chest (breathing) → neck → head (face, hair, mouth, [helmet])
  ├ shoulder[0/1] → elbow → wrist (hand, fingers, watch)
  ├ thigh[0/1] → knee → ankle (foot, sole, toe)
  ├ skirt/saree, belt, buckle, pockets
  └ proxy (FAR silhouette, no joints)
```

**`humanFromOutfit(key,over)`** (`:16-30`): maps `OUTFITS` (`people.js:8-29`, 21 presets) → `buildHuman`, translates legacy `face.stache/beard/brow/bindi`, derives `age` (`h<1.4→child`, `age===2→elder`, else adult). Held props in `people.js:32-55`.

**Rig object `P`** (`:314-462`): refs (`root, body, hips, spine, chest, neck, head, arms, legs, o, h, fat, legL`); state `mouthM/mouth, lookX/lookY, crouch, tremble, held, pose, t=random·8, speed, phase, look, lod`. Methods: `setPose`, `hold(obj,side,off)` (attaches to **elbow**, `:321-329`), `setLOD(level)`, `update(dt,spd)`.

### Animation

`update(dt,spd)` (`:339-460`): FAR tier → cheap body bob only, skeleton frozen (`:341-344`). Then smooth `speed`, walk weight `w=|speed|/1.5`, gait phase `ph+=dt(2+2.2speed)`; idle breathing `chest.scale=1+sin(t·1.9)·0.014` and head/hair sway; sit or walk cycle (legs `thigh=sin(k)·0.62w`, `knee=max(0,−cos k)·0.8w`, `ankle=−sin(k)·0.22w`, `foot=sin(k−0.5)·0.16w`; arms `shoulder=sin(k)·0.5w−0.04`); pose overrides; mouth/held-object lift; fallen/crouch/tremble; damped head look; final blend `1−e^{−dt(16 or 10)}`.

**Poses** (exact joint values, `:357-432`):

| Pose | Values |
|---|---|
| `stand` | generic idle/walk |
| `sit`, `pillion`, `sit_drink`, `sit_eat` | body.y=−0.3s; thigh −1.4, knee 1.5, ankle 0.2; shoulder −0.55, elbow −0.9; chest.x 0.04 |
| `steer` | shoulder −1.22, shoulder.z ±0.14, elbow −0.3; chest.x 0.07 |
| `hands_up` | shoulder −2.55, elbow −0.3 |
| `push` | shoulder −1.05, elbow −0.35; chest.x 0.16 |
| `point` | right shoulder −1.55, elbow −0.05 |
| `hug` | shoulder −0.8, shoulder.z ∓0.25, elbow −1.4 |
| `photo` | shoulder −1.5, elbow −1.05 |
| `wave` | right shoulder −2.4, shoulder.z −0.4+sin(9t)·0.22, elbow −0.2 |
| `offer` | right shoulder −1.0, elbow −0.55 |
| `hold_hand` | shoulder −0.5, shoulder.z ±0.28, elbow −0.7 |
| `rub` | shoulder −0.9+sin(7t+i)·0.1, elbow −1.7, shoulder.z ∓0.5; chest.x 0.12 |
| `wrench` | right shoulder −1.0+sin(5t)·0.12/z−0.15/elbow−0.35; left −1.35/z0.12/elbow−0.18; chest.x 0.5 |
| `strike` | `up` sawtooth (rise 0.55, fall 0.12); shoulder −(0.4+2.1up), elbow −0.3; chest.x 0.25−0.5up |
| `eat`/`bite`/`sit_eat` | `_bite=sin(π·cyc/0.45)`; right shoulder (sit?−0.35:−0.62)−0.85·bite, elbow (sit?−0.9:−1.15)−0.7·bite |
| `sip`/`sit_drink`/`drink` | `lift=sin(π·cyc/0.5)`, `_bite=0.5lift`; right shoulder (sit?−0.35:−0.7)−0.55lift, elbow (sit?−0.9:−1.35)−0.5lift |
| `fallen` | body.rotation.z→1.5, body.y=−0.3s |

Used in story: `stand, push, rub, pillion, point, sit, wrench, photo, eat, sip, sit_drink, hands_up, steer, strike`. Defined but unused: `sit_eat, hug, wave, offer, hold_hand, bite, drink, fallen`.

## Actors / player body / preview

- **`Actor`** (`actors.js`): `P=humanFromOutfit`, `lod.register(P)`. `place/pose/face/look/walkTo/walkPath/stop/setVisible/giveTorch`. `update(dt)` (`:32-51`): path follow with `angDiff·min(1,7dt)` and speed `min(walkSpeed,d·4+0.3)`, attached mode, faceYaw turn, speed damp, ground snap, head look (`lookY=clamp(rel,−1.1,1.1)`), `P.update`, footsteps every `stepT=0.78/speed`. Props via `actor.P.hold(...)`.
- **`playerbody.js`**: third-person `nishan` rig; `ridingHelmet('#c02020')` attached to `P.head`, visor eases to `0`/`−0.95`; ride pose `sit`, else `hands_up/steer/stand`, `P.crouch=p.crouch`. Not LOD-registered (always tier 2).
- **`charpreview.js`**: separate renderer + turntable for Nishan/Nishant, idle `update(0.016,0)`.

## Vehicles

### Scooter (`scooter.js`, 234 lines)

Visual: `lean_g` group holds `motorbike(color,true)` (static wheels hidden, `mergeStaticMeshes`), number plate (`tex.sign('MP 04 NN 5721')`), tail light, hanging `ridingHelmet`, kickstand, key fixture, fork + two `_wheel()` groups (tyre torus 0.17/0.052 + rim + 5 spokes; `userData.inner` spins independently). Anchors: `sit (0,0.66,−0.2)`, `pillion (0,0.66,−0.52)`, `eye (0,1.52,−0.12)`, `SpotLight` headlamp.

Physics (`:60-77`): chassis mass 150, `RaycastVehicle` (axes R=0,U=1,F=2), wheel config radius 0.21/stiffness 45/friction 3.4; placements `(±0.24,0.02,±0.62)` → **0,1 front steered; 2,3 rear driven**. Contact `setBrake(60)`.

Methods: `drive(dt,throttle,steer,brake,maxSpeed=42)` (`:154-200`) — surface slip (mud/wet 2.3 else 4.2), speed-sensitive steer `0.72−0.24·clamp(|sp|/22)`, force `throttle·260(1−0.8(sp/top)²)` with `top=min(maxSpeed,22)`, `engineSign=−1` on rear wheels, lean/lateral-grip/drag math; `sweep(dt)` swept CCD raycast vs STATIC; `sync(dt)` copies chassis→visual (lifted by `groundY`), lean, stand, fork steer, wheel spin, suspension; `uprightCheck/stabilize`, `push`, `park`, `place`, `light`, `setHelmet`, `setPunctured`. Call site `game.js:680-685` (physics 120 Hz high/ultra else 60; throttle damped; `maxSpeed=min(rideMax,surfaceCap)`).

### Traffic (`traffic.js`, 131 lines)

`SPEC` (`:12-16`): car 4.2 m / 10–15 m/s, truck 7.5 / 7–10, bike 2 / 9–13, auto 2.6 / 7–11, van 4.4 / 9–13, tractor 3.4 / 4–7, cycle 1.8 / 3–5, cart 3.2 / 2–4. `VARIANTS`, `AUTO_COLORS`, `RAD` radii, `hornOf`.

`makeTraffic(L,G,pts,o)` (`:28`): `count=o.count??7`, `lanesAt` (road.js:316 → `[3.5,10.5]` when half-width>9 else `[2.0]`). `mkMesh` seeds variant/color from `sin(seed)`; `addRider` seats a `lod`-registered human at kind-specific offsets. State `{dir,d,speed,want,pref,lat,wait,near,…}`; `latOf(dir,lane)=dir>0?−lane:lane` keeps left. Updater (`:74-129`): projection onto route (`projDist`), lead search + player-as-obstacle, car-following (`safe=5+0.9v`, accel 3.2 / brake 9 m/s²), overtake (free lane ±14 m, 6 s cooldown, maybe horn), horns, respawn, `ptAt` placement + rider lean, `passBy` audio, radial crashes → `startCrash` (`core/roam.js`). **No raycasting** in traffic; collision is radial.

### Vehicle factories

`motorbike(color,riding)` (`build.js:472-496`): `lean` group; two torus wheels at z=±0.62 + hubs; frame, tank `0.22×0.26×0.5`, seat, engine, fork (tilt −0.25), handlebar, emissive headlamp (`userData.headMesh`), exhaust, mudguard, tail lamp, two mirrors. `!riding` → leaned on side stand. `carModel` (`build.js:497-503`): body `1.7×0.55×3.9`, glass cabin, roof, 4 wheels, head/tail boxes. `truck` (`build.js:361-370`), `autoRickshaw` (`:336`), `keyHook` (`:505-517`); generic `vehicle(o)` (`variety.js:58-135`) adds van/tractor/cycle/cart and bike variants.

`ridingHelmet(color)` (`build.js:407-458`): scaled sphere `dome()` helper; crown, nape, spoiler, two cheek guards, chin bar + vents, neck-roll/strap tori; hinged visor group (transparent cylinder shield + rim + hinges) — `rotation.x=0` down, `−0.95` up; exposed `userData.visor/shield`. Reused on bike, rack (`helmetRack`, `:459-470`) and player head.

## Viewmodel (`viewmodel.js`, 147 lines)

First-person hand on the camera, `renderOrder=999`, `depthTest:false`. Builds forearm/sleeve, palm + thumb + 3 fingers, phone (body/screen/lens), key and held helmet (`:41-62`). Keyframe arrays `POCKET/KEY_START/KEY_STOP/DISMOUT` `[t,px,py,pz,rx,ry,rz,keyInHand]` (`:18-37`); `_sample` smoothstep-interpolates (`:88-94`). `keyStart/keyStop` twist events, `helmetAnim(putOn)` (1.05 s), `dismount` step event; `update(dt)` damped pose `phone/torch/pocket` and plays sequences (`:95-147`).

## Nature (`nature.js`, 245 lines)

`geos()` (`:8-19`) shared trunk/blob/card/rock geometries (perturbed icosahedra). `makeInstances()` (`:21-30`) `InstancedMesh` with frustum culling. `scatterForest(G,opts)` (`:34-129`): jittered-grid natural sampling, house/trail exclusion via `nearestOnPoly`, per tree trunk + 3 blob crown + 6 crossed foliage cards, fern/grass/bush undergrowth, instanced rocks. Hero trees: `makePeepal` (`:132-151`, buttresses/branches/chabutra/threads), `makeBanyan` (`:153-165`, aerial roots), `makeBambooClump`/`scatterBamboo` (`:167-215`), `makeSplitTree`, `makeSiris` (pods), `makeRock`, `makeLog`, `makePalm` (9 fronds).

`variety.js`: `ghost`/`floatGhost` (`:23-46`), `tree` palm/conifer/banyan/bush/neem (`:163-191`), `terrainPatch` (`:193-204`). `terrain.ts`: `makeHeight(seed,amp)` from `fbm`, `rolling(L,seed,amp)` sets `heightAt/groundY` — physics stays flat, visuals follow (`:11-25`).

`props.js` (164 lines): `makeBiscuit, makeSharbat, makeThali, makeLassi, makeChai, makeMatchbox, makeTwigs, makePetrolCan, makeSparkPlug, makeCamera, makePhone, makeTorch` (self-animating flames). Note `makePickaxe`/`makeGlass`/`makeSteelGlass`/`makeTiffin` live in `people.js:32-55`.

## Textures & PBR

`textures.js` (302 lines): `once(key,f)` cache (`:23`); `toTex`, `pixel`, `mk` helpers. Factories: `envMap, grass, mud, leaf, bark, barkLight, bamboo, road, plaster(col), mudwall, brick, tile, tin, thatch, wood(col), stone(col), cement, tileFloor, earthFloor, ash, foliage, fern, grassBlades, bambooLeaf, glow, sign, cloth(a,b,kind), saree(a,b), face(o), photoWoman, worldUV`. All cached via `once` **except** `sign()` and `face()`. `boxUV` (`build.js:12-16`) scales box UVs to world metres using `map.userData.world`.

`pbr.js` (100 lines): `SETS` maps texture keys to Poly Haven CC0 slugs + metre scales (`:10-25`); `preloadPBR()` loads diff/nor/rough JPGs (`:29-42`); `installPBR()` swaps `tex[k]` factories, procedural fallback preserved on failure (`:64-70`); `withPBR(m)` attaches cloned normal/rough maps (`:86-94`); `fabricNormal(rx,ry)` for cloth (`:97-100`).

## Environment (`env.js`, 136 lines)

13 mood presets `day…homeDay` (`:9-23`) of `{top,hor,fog,amb,hemi, sun, sunC, sunDir, rain, wind, exposure}`. Sky dome `SphereGeometry(900)` with `ShaderMaterial` (gradient, sun disc, hashed stars, lightning flash; `:37-51`); horizon silhouette ring r=430 from `noise2` (`:54-66`); 500/900/1400 rain line segments + jagged lightning bolt (`:67-77`). `set(name,instant)`, `strike(dist,camPos)`, `update(dt,camPos)` (`:81-135`): exponential mood lerp, exposure/fog/lights, camera-following sky/rain, wind gusts, storm lightning every 14–34 s.

## LOD (`lod.js`, 65 lines)

Tiers: **2 NEAR** full rig + detail + animation; **1 MID** skeleton animates, detail hidden; **0 FAR** 3-mesh static proxy. `NEAR=26, MID=72, HYST=1.22` (`:9`). `register/unregister/clear`; `update(camPos,playerPos,dt)` throttled to ~8 Hz, forces `focus`/`forced` rigs to near, hysteresis on downgrade (`:35-61`). Rig-side `setLOD` toggles `proxy/core/hi` visibility; FAR `update` skips skeleton. Call sites: `actors.js:13`, `traffic.js:43`, `game.js:293`; driven at `game.js:697` with `lod.focus` = speaker (`:714`). `playerbody`/`charpreview` not registered.

## Game loop (`game.js`)

`G.init` (`:44-121`): ACES tone mapping, exposure 1.05, SRGB, `scene.environment=tex.envMap()`, `PerspectiveCamera(70,0.08,600)` (fog hides past ~200 m). `loop(now)` (`:622-664`): `dt=min(0.05,raw)`, one-shot FPS watchdog, skips render with no level/while paused, `fastSim` headless mode, else `G.step(dt); render()`.

`G.step(dt)` order (`:665-733`): timers → `playerUpdate` → roam/fire → physics `world.step(1/hz,dt,8|5)` → scooter drive/sync → retired-level cleanup → `L.update` → `actor.update` (all rigs) → `lod.update` → **lip-sync** (speaker rig pinned via `lod.focus`, `P.mouth=level`) → companion/AI/keyaid → `env.update`/`horror` → interaction/camera/nav/audio/clock → fear/tired smoothing.

## Performance

Caches (`_geo/_mat/_face`, `textures.once`, PBR clones) → mesh merging (`mergeStaticMeshes`, `collapseJointDetail`) → instancing (forests) → LOD with hysteresis → 60/120 Hz physics + `dt` clamp + FPS watchdog → camera-relative sky/rain + scratch vectors → ~8 Hz LOD and cached lip-sync speaker selection.

## File index

| File | Lines | Defines |
|---|---|---|
| `core/util.ts` | ~94 | math, RNG, noise, polyline helpers |
| `world/common.js` | 110 | `ptAt`, `projDist`, `forestLevel` |
| `world/build.js` | 517 | `Level`, primitives, `buildHouse`, factories |
| `world/humanRig.js` | 463 | rig, poses, animation, LOD proxies |
| `world/people.js` | 55 | `OUTFITS`, held props |
| `world/actors.js` / `playerbody.js` | 53 / 38 | actor wrapper / player rig |
| `world/scooter.js` / `traffic.js` | 234 / 131 | scooter physics / traffic |
| `world/viewmodel.js` | 147 | first-person sequences |
| `world/nature.js` / `variety.js` | 245 / 204 | forests / generic factories |
| `world/props.js` / `terrain.ts` | 164 / 25 | story props / height field |
| `world/textures.js` / `pbr.js` | 302 / 100 | textures / PBR override |
| `world/env.js` / `lod.js` | 136 / 65 | atmosphere / LOD |
| `game.js` | ~900 | renderer, loop, physics, streaming, lip-sync |

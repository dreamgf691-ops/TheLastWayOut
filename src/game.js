// Game core: renderer, physics, player, companion, interaction, timing, level switching
import * as THREE from 'three'
import { preloadPBR } from './world/pbr.js'
import { assets } from './world/assets.js'
import * as CANNON from 'cannon-es'
import { audio } from './core/audio.js'
import { input } from './core/input.js'
import { ui } from './core/ui.js'
import { Env } from './world/env.js'
import { Actor } from './world/actors.js'
import { lod } from './world/lod.js'
import { clamp, damp, lerp, angDiff, fmtClock, R, nearestOnPoly, smoothstep } from './core/util.js'
import { Scooter } from './world/scooter.js'
import { motorbike, mergeStaticMeshes, ridingHelmet } from './world/build.js'
import { humanFromOutfit } from './world/humanRig.js'
import { setCustomSkin, clearCustomSkin, getCustomSkin, listCustomSkins } from './world/glbHuman.js'
import { tex, prewarmTextures } from './world/textures.js'
import { nav } from './core/nav.js'
import { phone } from './core/phone.js'
import { vm } from './world/viewmodel.js'
import { body } from './world/playerbody.js'
import { items } from './core/items.js'
import { fire } from './core/fire.js'
import { roamUpdate, placePits } from './core/roam.js'
import { horror } from './core/horror.js'
import { resetSpots } from './core/cine.js'
import { companionAI } from './core/companion-ai.js'
import { townlife } from './core/townlife.js'
import { keyaid } from './core/keyaid.js'
import { chat } from './core/chat.js'
import { el, setOpacity, setText, setClass, setChildWidth } from './core/dom.js'
import { PRESETS, detectCapabilities, wantAntialias, modelTier } from './core/quality.js'
import * as lightRegistry from './core/lights.js'
import * as adaptive from './core/adaptive.js'
import * as perf from './core/perf.js'
import { physics } from './core/physics.js'

// One physics configuration for EVERY graphics preset: quality settings must never
// change gameplay feel (scooter, push, collisions). 60 Hz is what the default
// Medium preset has always run (runtime sanity check recorded in the milestone report).
const PHYSICS = { hz: 60, stepHz: 60, maxSub: 6, iterations: 14 }
const LEVELS = import.meta.glob('./levels/*.js')
// reusable scratch objects for the per-frame hot path (no per-frame allocation)
const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _vc = new THREE.Vector3()
const _vq = new THREE.Quaternion(), _ve = new THREE.Euler(), _up = new THREE.Vector3(0, 1, 0)
let _lipFor = null, _lipWho = null // cached lip-sync target (see G.step)
// Per-frame work queues, drained under a small time budget in G.step so heavy
// one-off work (level disposal, shader recompiles, scooter warmup) never stalls
// a single frame.
/** @type {any[]} */ const _disposeQ = []
/** @type {Array<() => boolean>} */ const _warmQ = []
/** @type {any[]} */ const _recompileQ = []
/** @type {any[]} */ const _levelsScratch = []  // reused by updateVegChunks
// Buffered action keys (hoisted out of the per-frame playerUpdate hot path).
// Only the harmless view/toggle keys are buffered; B (mount/dismount) must never
// fire late after the bike has moved on.
const BUFFERED = ['KeyF', 'KeyV', 'KeyX', 'KeyG']
/** @param {string} code @param {boolean} shift */
function fireAction(code, shift) {
  if (code === 'KeyF') G.toggleLight()
  else if (code === 'KeyH') nav.help()
  else if (code === 'KeyP') phone.toggle()
  else if (code === 'KeyV') G.toggleVisor()
  else if (code === 'KeyX') G.toggleCam()
  else if (code === 'KeyG') G.pushToggle()
  else if (code === 'KeyR') fire.build(G) // T is talk; fire building moved to R
  else if (code === 'KeyB') { if (shift) G.toggleBikeHelmet(); else G.bikeAction() }
}

export const G = {
  cfg: {
    density: 1, rain: 1, shadows: false, ambBoost: 1, reduceShake: false, reduceFlash: false, engineSign: -1,
    gfx: 'med', preset: 'med', presetInAuto: 'med', auto: false,
    renderScale: 1, effects: 1, viewDistance: 380, lightBudget: 6, anisotropy: 2,
    foliage: true, shadowSize: 512, overrides: {}, pendingRebuild: [], adaptiveStatus: 'manual', adaptiveStep: 0
  },
  input, ui, audio, THREE, CANNON, running: false, paused: false, stopped: false, runId: 0, levelId: 0,
  timers: [], untils: [], interacts: [], lastDt: 0.016, time: 19.7, clockFrozen: false, clockShow: false, shake: 0,
  level: null, levels: {}, actors: [], flags: {}, camOverride: null, forceLook: null,
  helmetOnBike: false, visorDown: false, friendHelmetOn: false, engineOn: true, _hornT: 0,
  photos: 0, matches: 0,
  // Stream handoff lock (see G.streamLevel): one area builds at a time, and a
  // duplicate request for the same area awaits the in-flight build.
  _streamP: /** @type {Promise<any> | null} */ (null), _streamName: /** @type {string | null} */ (null)
}
audio.setVec3(THREE.Vector3)
ui.G = G

// ---------------- init ----------------
G.init = function (canvas) {
  nav.init(G); G.nav = nav
  G.canvas = canvas
  // MSAA cannot change after the context exists, so decide it now from the saved setting.
  let aa = true
  // MSAA is fixed at context creation. Default it OFF for the auto/first-run
  // case (big fill-rate cost on MOBILE/LAPTOP); High/Ultra still turn it on
  // through wantAntialias's preset check, and the user can force it in settings.
  try { aa = wantAntialias(JSON.parse(localStorage.getItem('tlwo_settings_v1') || '{}'), new URLSearchParams(location.search).get('aa'), false) } catch (e) {}
  G.cfg.antialias = aa
  const r = (G.renderer = new THREE.WebGLRenderer({ canvas, antialias: aa, powerPreference: 'high-performance' }))
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.outputColorSpace = THREE.SRGBColorSpace
  // Context loss is common on mobile (backgrounding the tab, GPU pressure on
  // low-RAM devices, driver resets). Without handlers the canvas goes black and
  // never recovers. Stop the loop on loss and rebuild render state on restore.
  const GG = /** @type {any} */ (G)
  canvas.addEventListener('webglcontextlost', (/** @type {Event} */ e) => {
    e.preventDefault()           // allow the context to be restored
    GG.contextLost = true
    const u = /** @type {any} */ (ui); if (u && u.reason) { try { u.reason('Graphics context lost — restoring…') } catch (_) {} }
  }, false)
  canvas.addEventListener('webglcontextrestored', () => {
    GG.contextLost = false
    // Three re-uploads geometries/textures lazily on next render. Force material
    // recompiles so shader programs are rebuilt against the fresh context.
    try { GG.scene && GG.scene.traverse((/** @type {any} */ o) => { const ms = o.material; if (ms) (Array.isArray(ms) ? ms : [ms]).forEach((/** @type {any} */ m) => { if (m) m.needsUpdate = true }) }) } catch (_) {}
    const u = /** @type {any} */ (ui); if (u && u.toast) { try { u.toast('Graphics restored', 2) } catch (_) {} }
  }, false)
  G.scene = new THREE.Scene()
  G.scene.environment = tex.envMap()
  G.scene.environmentIntensity = 0.55
  // Fog (FogExp2 @ 0.02) hides everything past ~200 m. A 1200 m far plane only
  // makes the renderer chew through hundreds of thousands of invisible forest
  // triangles. 600 m still clears the horizon silhouette (radius 430) and the
  // camera-relative sky dome (which pins itself to the far plane).
  G.camera = new THREE.PerspectiveCamera(70, 1, 0.08, 600); G.scene.add(G.camera)
  // ---- loading screen: its own tiny scene so the progress screen shows a real
  // rotating model instead of a blank background (and so it can animate while
  // level modules and textures are fetched between frames). ----
  G.loadingScene = new THREE.Scene()
  G.loadingCamera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
  G.loadingCamera.position.set(0, 1.5, 7); G.loadingCamera.lookAt(0, 0.85, 0)
  G.loadingModel = motorbike('#1c1e22', false)
  G.loadingModel.scale.setScalar(1.5); G.loadingModel.position.set(0, 0, 0)
  G.loadingScene.add(G.loadingModel)
  G.refreshLoadingModel = function () {
    if (!G.loadingScene) return
    if (G.loadingModel) G.loadingScene.remove(G.loadingModel)
    G.loadingModel = motorbike('#1c1e22', false) // imported bike once assets are ready
    G.loadingModel.scale.setScalar(1.5); G.loadingModel.position.set(0, 0, 0)
    G.loadingScene.add(G.loadingModel)
  }
  assets.preload().then(() => { if (G.refreshLoadingModel) G.refreshLoadingModel() })
  G.loadingScene.add(new THREE.AmbientLight('#9aa6b4', 1.7))
  const lk = new THREE.DirectionalLight('#ffd7a0', 3.1); lk.position.set(3, 6, 5); G.loadingScene.add(lk)
  const lr = new THREE.PointLight('#d9a441', 26, 12); lr.position.set(-3, 1.5, 3); G.loadingScene.add(lr)
  G.loadingVisible = false
  // ---- physics: split GS solver (stable stacked/vehicle contacts), swept-AABB
  // broadphase, firm contact equations, and a fixed 120 Hz substep clock. ----
  G.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) }); G.world.allowSleep = false
  const gs = new CANNON.GSSolver(); gs.iterations = PHYSICS.iterations; gs.tolerance = 0.0001
  G.world.solver = new CANNON.SplitSolver(gs)
  G.world.defaultContactMaterial.contactEquationStiffness = 1e8
  G.world.defaultContactMaterial.contactEquationRelaxation = 2.8
  G.world.defaultContactMaterial.frictionEquationStiffness = 1e8
  G.world.defaultContactMaterial.frictionEquationRelaxation = 2.8
  G.world.solver.tolerance = 0.0001
  G.world.broadphase = new CANNON.SAPBroadphase(G.world); G.world.broadphase.useBoundingBoxes = true
  const dc = G.world.defaultContactMaterial
  dc.friction = 0.55; dc.restitution = 0.02
  dc.contactEquationStiffness = 1e8; dc.contactEquationRelaxation = 2.8
  dc.frictionEquationStiffness = 1e8; dc.frictionEquationRelaxation = 2.8
  // collision groups: keep the ground, solids, the bike and loose props separate
  G.groups = { GROUND: 1, STATIC: 2, VEHICLE: 4, PROP: 8 }
  G.mat = { ground: new CANNON.Material('ground'), vehicle: new CANNON.Material('vehicle'), prop: new CANNON.Material('prop') }
  // Better contact materials: firmer grip, natural micro-bounce
  G.world.addContactMaterial(new CANNON.ContactMaterial(G.mat.ground, G.mat.vehicle, { friction: 0.52, restitution: 0.02, contactEquationStiffness: 1e8, frictionEquationStiffness: 1e8 }))
  G.world.addContactMaterial(new CANNON.ContactMaterial(G.mat.ground, G.mat.prop, { friction: 0.65, restitution: 0.3 }))
  G.world.addContactMaterial(new CANNON.ContactMaterial(G.mat.prop, G.mat.prop, { friction: 0.4, restitution: 0.22 }))
  G.world.addContactMaterial(new CANNON.ContactMaterial(G.mat.vehicle, G.mat.prop, { friction: 0.38, restitution: 0.18 }))
  const gb = new CANNON.Body({ mass: 0, material: G.mat.ground })
  gb.addShape(new CANNON.Plane()); gb.quaternion.setFromEuler(-Math.PI / 2, 0, 0)
  gb.collisionFilterGroup = G.groups.GROUND; gb.collisionFilterMask = -1
  G.world.addBody(gb)
  physics.init(G) // loose-prop rigid bodies (gravity, resting contact)
  G.env = new Env(G)
  horror.init(G)
  G.horror = horror
  companionAI.attach(G)
  // Horror beats feed the companion's split perception: the seer reacts to
  // shapes, the hearer to sounds. He never speaks for the player.
  horror.onEvent = (kind, pos) => companionAI.onEvent(kind, pos)
  // torch (player's flashlight)
  const tl = (G.torch = new THREE.SpotLight('#fff3d6', 0, 46, 0.4, 0.55, 1.35)); tl.position.set(0.18, -0.14, 0); G.camera.add(tl)
  G.torchTarget = new THREE.Object3D(); G.torchTarget.position.set(0.0, -0.05, -8); G.camera.add(G.torchTarget); tl.target = G.torchTarget
  G.torchFill = new THREE.PointLight('#ffe9c0', 0, 7, 2); G.torchFill.position.set(0, 0, -0.6); G.camera.add(G.torchFill)
  G.torchOn = false; G.torchPow = 1
  // player
  G.player = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, eyeH: 1.52, crouch: 0, stamina: 1, bobT: 0, stepT: 0, mode: 'walk', canMove: true, canLook: true, speedMul: 1, vel: 0, roll: 0, lookX: 0, push: false, tired: 0, headDip: 0 }
  G.fear = 0; G.fearT = 0; G.tiredT = 0
  vm.init(G); body.init(G); fire.init(G)
  addEventListener('resize', G.resize); G.resize()
  G.setGfx(G.cfg.gfx)
}
// Lightweight emergency downgrade used by the FPS watchdog. Unlike setGfx()
// it does not force a shader recompile (which can itself stall for seconds on
// software GL), it just drops resolution and the most expensive overdraw.
G.dropQuality = function () {
  G.cfg.gfx = 'low'; G.cfg.density = 0.4
  try { window.dispatchEvent(new CustomEvent('tlwo-auto-gfx', { detail: { gfx: 'low' } })) } catch (e) {}
  G.renderer.setPixelRatio(0.5)
  if (G.scene) G.scene.traverse(o => {
    if (!o.isMesh || !o.material) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    if (mats.some(x => x.alphaTest > 0)) o.visible = false
  })
}
G.resize = function () { const w = innerWidth, h = innerHeight; G.renderer.setSize(w, h, false); G.camera.aspect = w / h; G.camera.updateProjectionMatrix() }
// Collect per-chunk vegetation groups created by scatterForest so the frame
// loop can cull them by distance without traversing the whole level.
function collectVegChunks(L) {
  L.vegChunks = []
  L.group.traverse(o => { if (o.userData && o.userData.vegChunks) L.vegChunks.push(...o.userData.vegChunks) })
}
// Both a level and its neighbour scatter their own forest independently, and
// neither knows the other's trails. At a chapter handoff the retired level's
// trees then grow straight through the NEW level's track (measured: hundreds of
// road-level foliage/undergrowth instances sitting on the camp entry trail) —
// the "trees in the middle of the road" the player sees. After a handoff, hide
// every forest instance (trunks, crowns, ferns, bushes) in both levels whose
// world position falls on the joined walkable trails. Cheap: runs once per
// handoff, one pass over the instances, a per-trail segment distance test.
/**
 * @param {any} L @param {any[]} keepWorldTrails @param {number} [radius]
 */
function clearSeamVegetation(L, keepWorldTrails, radius = 3.2) {
  if (!L || !L.group || !keepWorldTrails || !keepWorldTrails.length) return
  /** @param {number} x @param {number} z */
  const onTrail = (x, z) => {
    for (const trail of keepWorldTrails) {
      if (!trail || trail.length < 2) continue
      // trail points are already in world space (placed), so a plain segment test
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1], b = trail[i]
        const ax = a.x ?? a[0], az = a.z ?? a[1], bx = b.x ?? b[0], bz = b.z ?? b[1]
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-6
        let t = ((x - ax) * dx + (z - az) * dz) / l2
        t = t < 0 ? 0 : t > 1 ? 1 : t
        const px = ax + dx * t, pz = az + dz * t
        if ((x - px) * (x - px) + (z - pz) * (z - pz) < radius * radius) return true
      }
    }
    return false
  }
  L.group.traverse((/** @type {any} */ o) => {
    if (!o.isInstancedMesh || !o.userData || !o.userData.forestInstance) return
    const m = o.instanceMatrix; let changed = false
    for (let i = 0; i < o.count; i++) {
      const base = i * 16
      // instance matrix column 3 is the translation
      const x = m.array[base + 12], z = m.array[base + 14]
      // Zero scale skips the instance entirely (also skips leaves/ferns/rocks
      // that share this spot, so no floating crown is left behind).
      if (!onTrail(x, z)) continue
      m.array[base + 0] = m.array[base + 5] = m.array[base + 10] = 0
      changed = true
    }
    if (changed) { m.needsUpdate = true; if (m.computeBoundingSphere) m.computeBoundingSphere() }
  })
}
function updateVegChunks(cam) {
  // Retired levels are still rendered during a handoff; their chunks must be
  // culled too, or all of their vegetation stays visible and doubles draw calls.
  // Reuse one scratch array instead of allocating [level, ...map] every frame.
  _levelsScratch.length = 0
  if (G.level) _levelsScratch.push(G.level)
  if (G.retired) for (const r of G.retired) _levelsScratch.push(r.level)
  const levels = _levelsScratch
  const maxD = Math.min(280, Math.max(120, (G.cfg.viewDistance || 380) * 0.55))
  const hideD = maxD + 30
  // Camera horizontal forward vector for behind-camera chunk culling.
  let fx = 0, fz = 1, hasFwd = false
  if (G.camera) {
    G.camera.getWorldDirection(_va)
    const fl = Math.hypot(_va.x, _va.z)
    if (fl > 1e-4) { fx = _va.x / fl; fz = _va.z / fl; hasFwd = true }
  }
  const shOn = !!(G.renderer && G.renderer.shadowMap && G.renderer.shadowMap.enabled)
  for (const L of levels) {
    const list = L && L.vegChunks
    if (!list) continue
    for (const c of list) {
      // Cell centres are level-local; streamed levels are moved/rotated by
      // Level.place(), so compare in world space.
      const par = c.group.parent
      if (par) { _vb.set(c.x, 0, c.z); par.localToWorld(_vb) } else _vb.set(c.x, 0, c.z)
      const dx = _vb.x - cam.x, dz = _vb.z - cam.z
      const d = Math.hypot(dx, dz)
      let vis = c.group.visible ? d < hideD : d < maxD
      // Cull distant chunks that are well behind the camera (keep a 155 m bubble
      // around the player to cover the 200 m cell half-diagonal so nothing pops).
      if (vis && hasFwd && d > 155) {
        const dot = (dx * fx + dz * fz) / (d || 1)
        if (dot < -0.35) vis = false
      }
      c.group.visible = vis
      // Only chunks overlapping the sun shadow frustum cast shadows; distant
      // chunks skip the shadow pass entirely.
      if (vis && shOn) {
        const wantCast = d < 175
        if (c._cast !== wantCast) {
          c._cast = wantCast
          for (const ch of c.group.children) {
            if (ch.isInstancedMesh && ch.userData._canShadow !== false) {
              if (ch.userData._canShadow === undefined) ch.userData._canShadow = ch.castShadow
              if (ch.userData._canShadow) ch.castShadow = wantCast
            }
          }
        }
      }
    }
  }
}

// Foliage visibility for a subtree. Used for live changes (setGfx) and for every
// newly built level, which would otherwise ignore cfg.foliage until the next setGfx.
function applyFoliage(root) {
  if (!root) return
  root.traverse(o => {
    if (!o.isMesh || !o.material) return
    const a = Array.isArray(o.material) ? o.material : [o.material]
    if (a.some(x => x.alphaTest > 0)) o.visible = G.cfg.foliage
  })
}
// The single quality application point. `q` may be 'auto' or a preset key;
// `overrides` carries independent advanced settings (render scale, shadows...).
G.setGfx = function (q = 'med', overrides = {}) {
  const auto = q === 'auto'
  const key = auto ? (PRESETS[G.cfg.presetInAuto] ? G.cfg.presetInAuto : 'med') : (PRESETS[q] ? q : 'med')
  const P = PRESETS[key], o = { ...P, ...(overrides || {}) }
  // Geometry fidelity follows the resolved preset. The three GLB variants are
  // swapped in place, so a graphics change needs no level rebuild.
  if (assets.setTier(modelTier(key))) {
    if (G.scene) assets.refresh(G.scene)
    if (G.loadingScene) assets.refresh(G.loadingScene)
  }
  G.cfg.gfx = q; G.cfg.preset = key; G.cfg.auto = auto
  G.cfg.density = o.density; G.cfg.rain = o.rain; G.cfg.effects = o.effects
  G.cfg.viewDistance = o.viewDistance; G.cfg.lightBudget = o.lightBudget
  G.cfg.anisotropy = o.anisotropy; G.cfg.foliage = !!o.foliage; G.cfg.shadowSize = o.shadowSize
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches
  G.cfg.renderScale = clamp(o.renderScale === undefined ? 1 : o.renderScale, 0.4, touch ? 1 : 2)
  // Pixel ratio = preset base x render-scale. Phone screens with DPR 3 are
  // capped at 1.0 on LOW/MED — that alone cuts fragment work by ~9x and heat.
  const dprCap = touch && (key === 'low' || key === 'med') ? 1 : 3
  G.renderer.setPixelRatio(clamp((o.pixelRatio || 0.7) * G.cfg.renderScale, 0.3, dprCap))
  // Camera far is live; shorter on touch keeps distant vertices out of the pipe.
  if (G.camera) { G.camera.far = Math.max(touch ? 380 : 460, Math.min(touch ? 480 : 1200, o.viewDistance || 600)); G.camera.updateProjectionMatrix() }
  // Physics cost follows the preset — a phone should not pay a 14-iteration
  // solver for a bike that looks identical at 8 iterations. Keep the SUBSTEP
  // COUNT small, but lengthen the step on weak presets so a dropped frame
  // doesn't silently slow the simulation down (maxSub * 1/stepHz must cover a
  // typical frame: low 2/40 = 50 ms, med 3/50 = 60 ms, high 6/60 = 100 ms).
  if (G.world && G.world.solver) {
    G.world.solver.iterations = key === 'low' ? 7 : key === 'med' ? 9 : 14
    PHYSICS.stepHz = key === 'low' ? 40 : key === 'med' ? 50 : 60
    PHYSICS.maxSub = key === 'low' ? 2 : key === 'med' ? 3 : 6
  }
  const sh = !!o.shadows
  const shChanged = G.renderer.shadowMap.enabled !== sh
  G.renderer.shadowMap.enabled = sh; G.renderer.shadowMap.type = THREE.PCFSoftShadowMap
  if (G.env) {
    G.env._shadowKey = null // force a fresh shadow cell after a size/enable change
    G.env.sun.castShadow = sh
    const m = o.shadowSize || 512
    if (G.env.sun.shadow.mapSize.x !== m) { G.env.sun.shadow.mapSize.set(m, m); if (G.env.sun.shadow.map) { G.env.sun.shadow.map.dispose(); G.env.sun.shadow.map = null } }
  }
  applyFoliage(G.scene)
  if (G.scene && shChanged) {
    // Forcing needsUpdate on every material makes the NEXT render compile every
    // shadow-variant shader at once — a multi-hundred-ms freeze precisely when
    // adaptive quality is already struggling. Collect the unique materials and
    // flip them a few per frame so the compiles are spread out.
    /** @type {Set<any>} */
    const mats = new Set()
    G.scene.traverse((/** @type {any} */ obj) => {
      if (obj.isMesh && obj.material) {
        const a = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const x of a) if (x) mats.add(x)
      }
    })
    _recompileQ.length = 0
    for (const m of mats) _recompileQ.push(m)
  }
  G.cfg.pendingRebuild = ['density'].filter(k => overrides && overrides[k] !== undefined)
  G.cfg.adaptiveStatus = auto ? 'auto' : 'manual'
  try { window.dispatchEvent(new CustomEvent('tlwo-gfx-changed', { detail: { preset: key, gfx: q, auto } })) } catch (e) {}
}

// ---------------- timing ----------------
G.wait = (s) => new Promise((res, rej) => { if (G.stopped) return rej('abort'); G.timers.push({ t: s, res, rej }) })
G.until = (fn, timeout = 0) => new Promise((res, rej) => { if (G.stopped) return rej('abort'); G.untils.push({ fn, res, rej, t: timeout, el: 0 }) })
G.waitSkippable = (s) => new Promise((res, rej) => { if (G.stopped) return rej('abort'); G.timers.push({ t: s, res, rej, skippable: true, el: 0 }) })
G.abort = function () {
  G.stopped = true; G.runId++
  G._walkthroughT = 0; G._ambientCam = null
  resetSpots() // a chapter restart must never keep the letterbox on screen
  if (G.retired) { for (const r of G.retired) { try { r.level.dispose() } catch (e) {} } G.retired = [] }
  const rej = [...G.timers, ...G.untils]; G.timers = []; G.untils = []
  rej.forEach(x => x.rej('abort')); if (G._choiceRej) G._choiceRej('abort')
  G.interacts.forEach(i => i.rej && i.rej('abort')); G.interacts = []
}
G.beginRun = function () { G.stopped = false; G.runId++; G._ambientCam = null; vm.reset(); horror.reset(); G._qaDone = false; G._qa = null; G._frameTimes = null; G.lastRaw = 0; G.resetAdaptive() }

// ---------------- clock ----------------
G.setClock = function (h, frozen = false, show = true) { G.time = h; G.clockFrozen = frozen; G.clockShow = show; ui.clock(fmtClock(h), frozen, show) }
G.tickClock = function (dt, rate) { if (G.clockFrozen || !rate) return; G.time += dt * rate / 3600; ui.clock(fmtClock(G.time), false, G.clockShow) }

// ---------------- levels ----------------
// rAF is throttled/stopped in a backgrounded or occluded window. A loading
// screen must not hang forever waiting for a frame that never comes, so race it
// against a short timer.
const nextFrame = () => new Promise(r => { let done = false; const go = () => { if (!done) { done = true; r() } }; requestAnimationFrame(go); setTimeout(go, 120) })
G.setLoadProgress = function (p, label) {
  const bar = document.querySelector('#loading .ld-bar i')
  if (bar) { bar.style.animation = 'none'; bar.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%' }
  const s = document.querySelector('#loading .ld-s'); if (s && label) s.textContent = label
}
// Warm level modules during quiet story beats (dialogue / long shots): ES
// module imports are cached by the browser, so the first real load is instant.
G.preload = function (names) {
  const queue = (Array.isArray(names) ? names : [names]).slice()
  const run = () => {
    const name = queue.shift(); if (!name) return
    const loader = LEVELS['./levels/' + name + '.js']
    const done = () => { if (queue.length) (window.requestIdleCallback ? requestIdleCallback(run, { timeout: 1200 }) : setTimeout(run, 100)) }
    if (!loader || G.levels[name]) return done()
    loader().then(mod => { G.levels[name] = mod; done() }).catch(done)
  }
  run()
}
// Character rigs are created AFTER the level is built (companion in load(),
// mother in ch1) and all rigs share one cached set of materials. Compiling one
// representative rig here, while the loading screen is still up, removes the
// 0.4-1.2 s first-appearance stalls that froze the opening bed scene.
let _rigWarm = null, _rigWarmDone = false
function warmRigRoot() {
  if (_rigWarm) return _rigWarm
  const P = humanFromOutfit('nishan')
  const hm = ridingHelmet('#b02020'); hm.position.set(0, 0.12, 0.005); hm.scale.setScalar(0.86); hm.visible = false
  if (P.head) P.head.add(hm)
  return (_rigWarm = P.root) // detached: compile only, never added to / rendered by the scene
}
// Non-blocking shader compile for a level's materials, lit/fogged by the live scene. Never throws and
// never waits more than 4 s (a driver that cannot report readiness must not hold the game hostage).
async function precompile(L) {
  const jobs = []
  try { jobs.push(G.renderer.compileAsync(L.group, G.camera, G.scene)) }
  catch (e) { console.warn('shader precompile skipped', e) }
  if (!_rigWarmDone) {
    try { jobs.push(G.renderer.compileAsync(warmRigRoot(), G.camera, G.scene).then(() => { _rigWarmDone = true })) }
    catch (e) { console.warn('character shader precompile skipped', e) }
  }
  try { await Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 4000))]) }
  catch (e) { console.warn('shader precompile failed', e) }
}
G.loadLevel = async function (name, opts = {}) {
  if (opts.stream) {
    const L = await G.streamLevel(name, opts)
    if (L) return L
  }
  // A failed stream handoff can still arrive here with keepPosition: remember
  // the rider's world spot so a rebuilt camp does not teleport them to its spawn.
  const keep = opts.keepPosition ? { x: G.player.pos.x, z: G.player.pos.z, yaw: G.player.yaw, mode: G.player.mode, push: G.player.push } : null
  G._loading = true
  G.levelId++
  G._walkthroughT = 0; G._ambientCam = null
  resetSpots() // leaving a level drops any letterbox held by its spot pass
  vm.reset()
  const ld = document.getElementById('loading')
  const closeLoading = () => { ld.classList.add('hidden'); G.loadingVisible = false }
  try {
    ld.classList.remove('hidden'); G.loadingVisible = true
    G.setLoadProgress(0.04, 'raasta tayyar ho raha hai · preparing the road')
    await nextFrame()
    await preloadPBR(G.renderer); await assets.preload()
    if (G.refreshLoadingModel) G.refreshLoadingModel()
    // Hand/key and third-person helmet were built before preload; refresh them now.
    vm.rebuildModels(); body.rebuildHelmet()
    G.setLoadProgress(0.32, 'textures · loading surfaces')
    await nextFrame()
    // Generate the (color-independent) procedural noise textures behind the
    // loading screen, time-sliced so each frame stays responsive. The level build
    // below calls tex.* synchronously; without this prewarm those ~55 ms noise
    // loops run during the build and hitch the first frames on laptop/mobile.
    try {
      const pw = prewarmTextures()
      let n = 0; const total = 21
      for (;;) {
        const t0 = performance.now()
        let next = pw.next()
        // Keep going within a ~6 ms slice per frame.
        while (!next.done && performance.now() - t0 < 6) next = pw.next()
        n++
        if (next.done) break
        G.setLoadProgress(0.32 + 0.1 * (n / total), 'textures · loading surfaces')
        await nextFrame()
      }
    } catch (e) {}
    // Keep the old level reference until the new one is ready; the loop skips
    // work while _loading is set, so there is no "level null" frame.
    if (G.level) G.level.dispose()
    // A hard (non-stream) load must not leave a co-rendered retired world behind.
    if (G.retired) { for (const r of G.retired) { try { r.level.dispose() } catch (e) {} } G.retired = [] }
    physics.clear() // prop bodies belong to the old level
    G.actors.forEach(a => a.dispose()); G.actors = []; G.comp = null; G.scooter = null; lod.clear(); chat.reset(); townlife.reset(); townlife.attach(G)
    G.pit = null; G.showBody = false; G.bodyPose = null; G.fearBoost = 0; G._wantBoost = 0; G.pitCD = 0
    G.setLoadProgress(0.48, 'duniya bana raha hai · building the world')
    await nextFrame()
    const loader = LEVELS['./levels/' + name + '.js']
    if (typeof loader !== 'function') throw new Error('Unknown level: ' + name)
    const mod = G.levels[name] || await loader()
    G.levels[name] = mod
    G.setLoadProgress(0.78, 'aas-paas · placing the details')
    await nextFrame()
    const L = mod.build(G, opts); G.level = L; G.scene.add(L.group)
    if (L.core && L.roam && !L.pits) placePits(L, G); items.scan(G, L); fire.populate(G, L)
    mergeStaticMeshes(L.group, Object.values(L.refs || {}))
    collectVegChunks(L); applyFoliage(L.group)
    // Compile this level's shaders NOW, behind the loading screen. Left lazy, every new batch of
    // materials stalled the first frames for 2-3 s each (measured: programs 2 -> 27 -> 42 -> 56 as the
    // opening scene came into view) which read as the game freezing right after waking up.
    G.setLoadProgress(0.9, 'roshni · compiling the light')
    await nextFrame()
    await precompile(L)
    // Keep interactions the level builder registered (gatekeepers, shopkeepers)
    // Rolling levels provide groundY; flat levels (road, home, tea, hospital)
    // do not — fall back to y=0 instead of throwing.
    const gy = L.groundY || (() => 0)
    const p = G.player
    if (keep) {
      p.pos.set(keep.x, gy(keep.x, keep.z), keep.z); p.yaw = keep.yaw
      p.mode = keep.mode; p.push = keep.push
    } else {
      p.pos.set(L.spawn.x, gy(L.spawn.x, L.spawn.z), L.spawn.z); p.yaw = L.spawn.yaw
    }
    p.pitch = 0
    G.env.indoors = false; G.env.fogMul = 1
    G.setLoadProgress(1, 'taiyyar · ready')
    await nextFrame()
    return L
  } catch (e) {
    console.error('loadLevel failed for', name, e)
    throw e
  } finally {
    // Always clear the overlay, even if a level builder throws — otherwise the
    // loading screen stays stuck on top of the menu / game forever.
    G._loading = false
    closeLoading()
  }
}
// Build the next chapter at the player's current world position so the walk
// continues without a loading screen or a teleport. The old level stays visible
// briefly, then is disposed; the companion and camera heading are preserved.
/**
 * @param {string} name @param {Record<string, any>} [opts]
 * @returns {Promise<any>}
 */
G.streamLevel = async function (name, opts = {}) {
  if (!G.level) return null // nothing to hand off from — caller falls back to a hard load
  // ONE handoff at a time. The proximity streamer (ensureAdjacent) and the story
  // load() can both request the same area in the same frame — the rider crosses
  // the camp turnoff just as the chapter arms. Two concurrent builds each ran
  // Level.place() + the actor toWorld pass, so the camp's NPCs were transformed
  // TWICE (flung ~1190 m off-map, i.e. "no people"), the double build doubled
  // the actor count and fought over G.level. Serialise: a second call for the
  // same area awaits the in-flight one and reuses its result; a different area
  // waits for the current handoff to finish, then runs.
  const inFlight = G._streamP
  if (inFlight) {
    if (G._streamName === name) { try { return await inFlight } catch (e) { /* fall through to retry */ } }
    else { try { await inFlight } catch (e) {} }
    if (G.level && G.level.name === name) return G.level
  }
  const p = G._doStreamLevel(name, opts)
  G._streamP = p; G._streamName = name
  try { return await p } finally { if (G._streamP === p) { G._streamP = null; G._streamName = null } }
}
/**
 * @param {string} name @param {Record<string, any>} [opts]
 * @returns {Promise<any>}
 */
G._doStreamLevel = async function (name, opts = {}) {
  G.levelId++
  const loader = LEVELS['./levels/' + name + '.js']
  if (typeof loader !== 'function') return null
  const mod = G.levels[name] || await loader()
  G.levels[name] = mod
  await preloadPBR(G.renderer); await assets.preload()
  vm.rebuildModels(); body.rebuildHelmet()
  const old = G.level
  const oldActors = G.actors.slice()
  const keep = G.comp
  const L = mod.build(G, opts)
  mergeStaticMeshes(L.group, Object.values(L.refs || {}))
  collectVegChunks(L); applyFoliage(L.group)
  // Compile the incoming level's shaders off-thread before it appears (the rider keeps riding;
  // the player's state is captured only AFTER the wait so the handoff stays aligned).
  await precompile(L)
  const before = { x: G.player.pos.x, y: G.player.pos.y, z: G.player.pos.z, yaw: G.player.yaw }
  if (old) for (const b of old.bodies) b.collisionFilterMask = 0
  // Put the new area a short walk AHEAD, not on top of the player, and give
  // them a real path into it. No camera cut, no blink — just walking forward.
  // Align the incoming level with the ROAD we are leaving, not with whatever
  // direction the camera happens to face at the gate. Otherwise the camp's
  // approach bends away and the player rides into trees instead of the camp.
  let alignYaw = before.yaw
  if (old && old.kaccha && old.kaccha.length > 2) {
    const kp = old.kaccha
    const a = kp[kp.length - 3], b = kp[kp.length - 1]
    if (a && b) alignYaw = Math.atan2(b.x - a.x, b.z - a.z)
  }
  before.yaw = alignYaw
  const fwd = { x: Math.sin(alignYaw), z: Math.cos(alignYaw) }
  // If the new level declares a local stream anchor, place it exactly under
  // the player so the road / dirt track continues with no visible seam or
  // chapter-sized jump. Otherwise keep the old 12 m-ahead fallback.
  let target = { x: before.x + fwd.x * 12, z: before.z + fwd.z * 12 }
  const anchor = L.refs && L.refs.streamAnchor
  if (anchor) {
    const sy = L.spawn.yaw || 0, ry = alignYaw - sy
    const co = Math.cos(ry), si = Math.sin(ry)
    const ax = anchor.x * co + anchor.z * si, az = -anchor.x * si + anchor.z * co
    const sx = L.spawn.x * co + L.spawn.z * si, sz = -L.spawn.x * si + L.spawn.z * co
    target = { x: before.x - ax + sx, z: before.z - az + sz }
  }
  L.place(target.x, target.z, alignYaw)
  // Actors the level created while building (Chacha, Mother, the village uncle) were positioned in the
  // level's own frame; bring them into world space along with everything else Level.place() moved.
  for (const a of G.actors) {
    if (oldActors.includes(a) || a === keep || !a.pos) continue
    const w = L.toWorld(a.pos.x, a.pos.z)
    a.pos.set(w.x, a.pos.y, w.z); a.yaw = L.yawToWorld(a.yaw || 0); if (a.root) a.root.rotation.y = a.yaw
    if (a.path && a.path.length) a.path = a.path.map(q => { const t = L.toWorld(q.x, q.z); return { ...q, x: t.x, z: t.z } })
    if (a.holdPos) { const t = L.toWorld(a.holdPos.x, a.holdPos.z); a.holdPos = { x: t.x, z: t.z } }
  }
  // Streamed levels need the same world systems as hard-loaded ones. Skipping
  // these left the camp with no fire pits, so its first fire beat threw and the
  // chapter stalled with the player stuck in ride mode.
  if (L.core && L.roam && !L.pits) placePits(L, G)
  items.scan(G, L); fire.populate(G, L)
  L.walk.corridor([{ x: before.x, z: before.z }, { x: target.x, z: target.z }], 2.6, 'handoff')
  const nx = -fwd.z, nz = fwd.x, hw = 2.4
  const rp = [
    before.x + nx * hw, 0.014, before.z + nz * hw,
    before.x - nx * hw, 0.014, before.z - nz * hw,
    target.x + nx * hw, 0.014, target.z + nz * hw,
    target.x - nx * hw, 0.014, target.z - nz * hw
  ]
  const rg = new THREE.BufferGeometry()
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setIndex([0, 1, 2, 1, 3, 2]); rg.computeVertexNormals()
  const ribbon = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: tex.mud(), color: 0xf2e6d0, roughness: 1, side: THREE.DoubleSide }))
  G.scene.add(ribbon)
  L.disposers.push(() => { G.scene.remove(ribbon); ribbon.geometry.dispose(); ribbon.material.dispose() })
  G._walkthroughT = 4
  G.scene.add(L.group)
  // Keep the previous world rendered: it is retired only once the player has
  // walked away from it (or spent a while in the new one). Adjacent chapters
  // therefore stay co-rendered instead of vanishing after a fixed 1.2 s.
  if (old) {
    const retired = (G.retired || (G.retired = []))
    // Only the immediately previous world stays co-rendered — more than that
    // would double/triple the draw calls on the target hardware.
    while (retired.length) { const r = retired.shift(); try { r.level.dispose() } catch (e) {} }
    // A retired world is still rendered for the handoff, but its decorative
    // lights must not keep costing per-fragment work in the forward pass.
    old.group.traverse(o => { if (o.isLight) { o.visible = false; lightRegistry.untrack(o) } })
    retired.push({ level: old, t: 0, at: { x: before.x, z: before.z } })
    // Carry the player's scooter into the new level: it is the same bike the
    // player is riding, not a replacement spawned by the next chapter.
    if (G.scooter && old) {
      const sc = G.scooter
      if (sc.root.parent) sc.root.parent.remove(sc.root)
      if (old.disposers) old.disposers = old.disposers.filter(f => f !== sc._dispose)
      // Keep the bike in world space: L.place() below shifts the new level's
      // group, and parenting the scooter to it would teleport the player's ride.
      G.scene.add(sc.root)
      sc._dispose = () => sc.dispose(); L.disposers.push(sc._dispose)
      L.scooter = sc
    }
  }
  // Replace the old crowd but keep the companion walking with the player.
  for (const a of oldActors) if (a !== keep) a.dispose()
  const fresh = G.actors.filter(a => !oldActors.includes(a))
  G.actors = fresh.slice(); chat.reset()
  if (keep && !G.actors.includes(keep)) G.actors.push(keep)
  if (keep) { keep.pos.set(before.x - 1.3, keep.pos.y, before.z - 1.3); keep.path = [] }
  lod.clear()
  for (const a of G.actors) if (a.P) lod.register(a.P)
  G.level = L
  // Clear trees that grew into the neighbour's track at the seam. The new level
  // and the retired one scatter their own forest; passing each one's world-space
  // trails makes both hide instances that sit on the joined path, so no trunk /
  // crown pokes through the road where the two chapters meet (the "trees in the
  // middle of the road" after a handoff). Runs once per handoff, cheaply.
  {
    /** @param {any} lvl */
    const worldTrails = (lvl) => {
      if (!lvl) return []
      const out = []
      for (const t of (lvl.trails || [])) if (t && t.pts) out.push(t.pts)
      for (const c of (lvl.core || [])) if (Array.isArray(c)) out.push(c)
      if (lvl.entryPts) out.push(lvl.entryPts)
      if (lvl.pts) out.push(lvl.pts)
      return out
    }
    const newTrails = worldTrails(L)
    clearSeamVegetation(L, newTrails)
    if (old) clearSeamVegetation(old, newTrails)
    // Also clear the new level where the retreating trail runs, so the player
    // can still walk back without trees sprouting on the old road either.
    if (old) clearSeamVegetation(L, worldTrails(old))
  }
  G.pit = null; G.showBody = false; G.bodyPose = null
  // Apply the incoming area's mood at the exact handoff, otherwise the old
  // area's rain/fog lingers for seconds while the mood lerps.
  if (opts.env) G.env.set(opts.env, true)
  // Flat levels have ground y=0 — never reuse the previous level's rolling
  // height (`before.y`) or the player floats above the road.
  const gy = L.groundY ? L.groundY(before.x, before.z) : 0
  G.player.pos.set(before.x, gy, before.z)
  G.player.yaw = before.yaw
  G._streamed = true; G._streamedChapter = true
  G._areaReady = G._areaReady || new Set(); G._areaReady.add(name)
  return L
}

// One continuous map: areas are built on approach, not swapped by chapter.
// Story scripts still own the dialogue/objectives, but their load() sees the
// pre-built level as the same level and continues in place (no teleport).
const AREA_NEXT = {
  road: 'camp', camp: 'night', night: 'bamboo', bamboo: 'village',
  village: 'escort', escort: 'shamshan', shamshan: 'exit'
}
G.ensureAdjacent = function (dt) {
  const L = G.level, p = G.player
  if (!L || !L.name || !AREA_NEXT[L.name] || G._loading || G._areaBuilding || G._streamP) return
  if (!p.canMove || G.camOverride || G._eventBusy || G.inCut || G.fastSim) return
  if (G._areaReady && G._areaReady.has(L.name + '->' + AREA_NEXT[L.name])) return
  // Only a wandering player with room to explore triggers the handoff; gates
  // and in-place story beats hold the world still.
  // Any main path / spur end counts as an exit (the camp turnoff is a kaccha
  // spur, not the far end of the highway). Only ends well away from the spawn.
  let toExit = Infinity
  for (const trail of (L.core || [])) {
    if (!trail || trail.length < 2) continue
    const b = trail[trail.length - 1]
    if (Math.hypot(b.x - (L.spawn ? L.spawn.x : 0), b.z - (L.spawn ? L.spawn.z : 0)) < 35) continue
    toExit = Math.min(toExit, Math.hypot(p.pos.x - b.x, p.pos.z - b.z))
  }
  if (!Number.isFinite(toExit)) return
  const fromSpawn = Math.hypot(p.pos.x - (L.spawn ? L.spawn.x : 0), p.pos.z - (L.spawn ? L.spawn.z : 0))
  // Near the far end of this area (and well away from its entrance) build the
  // next one. The streamed handoff places it ahead along the current heading,
  // so the dirt track / road continues without a cut.
  if (fromSpawn < 45 || toExit > 55) return
  const next = AREA_NEXT[L.name]
  if (G._areaReady && G._areaReady.has(next)) return // already visited/built
  G._areaBuilding = true
  const tag = L.name + '->' + next
  G.streamLevel(next, { ...(L.envName ? { env: L.envName } : {}) }).then(() => {
    ;(G._areaReady || (G._areaReady = new Set())).add(tag)
    G._streamArmed = next // the story chapter for this area continues in place
  }).catch(e => { console.warn('adjacent area build failed', next, e) })
    .finally(() => { G._areaBuilding = false })
}

G.addActor = function (outfit, over) { const a = new Actor(G, outfit, over); G.actors.push(a); return a }
G.removeActor = function (a) { const i = G.actors.indexOf(a); if (i >= 0) G.actors.splice(i, 1); a.dispose(); if (G.comp === a) G.comp = null }

// ---------------- companion (Nishant) ----------------
G.spawnCompanion = function (x, z, yaw = 0, outfit) {
  // The companion is the friend the player is NOT controlling, and looks like
  // them. Non-friend outfits (if any future scene asks for one) pass through.
  const other = ui.playerChar === 'Nishant' ? 'nishan' : 'nishant'
  const key = (outfit === 'nishan' || outfit === 'nishant' || !outfit) ? other : outfit
  const a = G.addActor(key); a.place(x, z, yaw, G.level && G.level.groundY ? G.level.groundY(x, z) : 0); a.collide = true; G.comp = a
  // The friend has his own helmet, but only wears it while actually on the
  // bike (or when a story beat explicitly asks for it). Wearing it indoors
  // and around the house looked wrong.
  if (a.P && a.P.head && !a.P.friendHelmet) {
    // Imported helmet has its origin at the BOTTOM (0.30 m tall). Sitting it at
    // y=0.12 left it floating above the head; -0.02 wraps it over the skull.
    const hm = ridingHelmet('#b02020'); hm.position.set(0, -0.04, 0.005); hm.scale.setScalar(0.8); hm.visible = false
    a.P.head.add(hm); a.P.friendHelmet = hm
  }
  a.mode = 'follow'; a.alertT = 0; a.idleLookT = 3; a.sideSign = 1; a.holdPos = null; a.catchup = false; a.torchOn = false
  companionAI.onSpawn(a, ui.playerChar)
  return a
}
function companionUpdate(dt) {
  const c = G.comp; if (!c) return
  if (c.P && c.P.friendHelmet) {
    const wear = !!(c.attach || G.friendHelmetOn)
    c.P.friendHelmet.visible = wear
    const v = c.P.friendHelmet.userData && c.P.friendHelmet.userData.visor
    if (v) v.rotation.x += (((G.visorDown && wear) ? 0 : -0.95) - v.rotation.x) * Math.min(1, dt * 8)
  }
  if (c.attach) return
  const p = G.player, pf = { x: Math.sin(p.yaw), z: Math.cos(p.yaw) }, pr = { x: -pf.z, z: pf.x }
  const dxp = p.pos.x - c.pos.x, dzp = p.pos.z - c.pos.z, dp = Math.hypot(dxp, dzp)
  // Autonomous steering: look ahead and pick a clear detour instead of walking
  // straight into a tree. He walks himself to the player rather than snapping.
  const steerTo = (tx, tz, speed) => {
    const walk = G.level && G.level.walk
    let dx = tx - c.pos.x, dz = tz - c.pos.z
    const d = Math.hypot(dx, dz) || 1
    if (walk && walk.query) {
      const ax = dx / d, az = dz / d
      if (walk.query(c.pos.x + ax * 1.7, c.pos.z + az * 1.7, 0.45).d > 0) {
        let best = null
        for (const off of [0.65, -0.65, 1.25, -1.25, 1.9, -1.9]) {
          const a = Math.atan2(ax, az) + off
          const nx = c.pos.x + Math.sin(a) * 1.7, nz = c.pos.z + Math.cos(a) * 1.7
          const q = walk.query(nx, nz, 0.45)
          if (q.d <= 0 && (!best || q.d < best.d)) best = { x: nx, z: nz, d: q.d }
        }
        if (best) { tx = best.x; tz = best.z }
      }
    }
    c.path = [{ x: tx, z: tz }]; c.walkSpeed = speed
  }
  c.alertT = Math.max(0, c.alertT - dt)
  if (G.assistT > 0 && G.scooter && p.push && c.mode === 'follow') {
    const sc = G.scooter, f = sc.fwd(), cp = sc.chassis.position
    const tx = cp.x - f.x * 0.45 - f.z * 0.8, tz = cp.z - f.z * 0.45 + f.x * 0.8, d = Math.hypot(tx - c.pos.x, tz - c.pos.z)
    c.assisting = true; c.pose(d < 0.7 ? 'push' : 'stand'); c.look(null)
    if (d > 0.2) { steerTo(tx, tz, clamp(d * 2.4, 0.6, 2.6)) } else { c.path = []; c.face(sc.yaw) }
    return
  } else if (c.assisting) { c.assisting = false; c.pose('stand') }
  if (c.mode === 'follow') {
    if (c.alertT > 0) { c.path = []; c.look(c.alertPos); c.face(c.alertPos) }
    else {
      // ---- smarter follower: keeps a comfortable distance, matches pace, crouches/hides with you, fidgets when idle,
      // keeps out of your way, hugs you tighter when scared and never gets left behind ----
      const pushing = G.scooter && p.push, moving = Math.abs(p.vel) > 0.3, running = p.vel > 2.6, fearK = G.fear > 0.5 ? 0.7 : 1
      G.stillT = moving ? 0 : (G.stillT || 0) + dt
      const off = pushing ? { f: 0.2, r: 1.2 * c.sideSign } : moving ? { f: -1.3 * fearK, r: -1.0 * c.sideSign * fearK } : { f: -0.5, r: -1.6 * c.sideSign * fearK }
      const tx = p.pos.x + pf.x * off.f + pr.x * off.r, tz = p.pos.z + pf.z * off.f + pr.z * off.r
      const d = Math.hypot(tx - c.pos.x, tz - c.pos.z)
      if (d > 0.8) { const sp = clamp(d * 1.7, 0.6, running || dp > 7 ? 3.6 : 2.5) * (1 - G.player.tired * 0.25); steerTo(tx, tz, sp) } else { c.path = []; c.face(Math.atan2(pf.x, pf.z)) }
      // never stand in the player's way
      // Give way by dropping back behind the player, not by orbiting them.
      c._avoidT = Math.max(0, (c._avoidT || 0) - dt)
      if (dp < 0.7 && moving && !pushing && c._avoidT <= 0) {
        c._avoidT = 2.5
        steerTo(p.pos.x - pf.x * 1.5 - pr.x * 0.7, p.pos.z - pf.z * 1.5 - pr.z * 0.7, 1.8)
      }
      // copies the player's crouch
      c.P.crouch += ((p.crouch > 0.5 ? 1 : 0) - c.P.crouch) * Math.min(1, dt * 6)
      c.P.tremble = G.fear > 0.55 ? (G.fear - 0.5) * 1.2 : 0
      // idle fidgets (only if the story has not put him in some other pose)
      if (G.stillT > 6 && !c.fidT && c.P.pose === 'stand' && !moving && c.alertT <= 0 && R.next() < dt * 0.15) { c.fidT = 2.6; c.pose('rub') }
      if (c.fidT) { c.fidT -= dt; if (c.fidT <= 0 || moving) { c.fidT = 0; if (c.P.pose === 'rub') c.pose('stand') } }
      // lost him? bring him back from behind, out of sight
      c.stuckT = (c.stuckT || 0) + (d > 4 && c.speed < 0.15 ? dt : 0); if (d < 3) c.stuckT = 0
      // He finds his own way back — no rubber-band teleport. Only a truly
      // impossible distance (e.g. a level change) forces a placement.
      if ((dp > 16 || c.stuckT > 4) && !(c.ai && c.ai.recovery > 0)) {
        steerTo(p.pos.x, p.pos.z, dp > 12 ? 3.8 : 2.8); c.stuckT = 0
      }
      if (dp > 45) { const q = { x: p.pos.x - pf.x * 3, z: p.pos.z - pf.z * 3 }; if (G.level) G.level.walk.resolve(q, 0.4); c.place(q.x, q.z, p.yaw); c.stuckT = 0 }
      c.idleLookT -= dt
      if (c.idleLookT <= 0) { c.idleLookT = R.range(2.5, 6); c.glance = R.next() < 0.6 ? { x: c.pos.x + R.range(-6, 6), y: 1.5, z: c.pos.z + R.range(-6, 6) } : null }
      if (dp < 3.5 && G.lookingNow) c.look(G.lookingNow); else if (c.glance && dp < 8 && !running) c.look(c.glance); else c.look({ x: p.pos.x + pf.x * 6, y: 1.4 - p.pitch * 3, z: p.pos.z + pf.z * 6 })
    }
  } else if (c.mode === 'hold' && c.holdPos) {
    const d = Math.hypot(c.holdPos.x - c.pos.x, c.holdPos.z - c.pos.z)
    if (d > 0.5) { c.path = [{ x: c.holdPos.x, z: c.holdPos.z }]; c.walkSpeed = 1.8 } else { c.path = []; c.face(Math.atan2(dxp, dzp)) }
    c.look(c.alertT > 0 ? c.alertPos : { x: p.pos.x, y: 1.5, z: p.pos.z })
  }
}

// ---------------- scooter helpers ----------------
G.addScooter = function (L, x, z, yaw = 0, color = '#1c1e22') {
  const sc = new Scooter(G, color); sc.place(x, z, yaw); L.group.add(sc.root)
  sc._dispose = () => sc.dispose(); L.disposers.push(sc._dispose)
  G.scooter = sc; L.scooter = sc
  // Settle the suspension/wheels onto the ground before the bike is visible.
  // The old code ran all 80 substeps in one frame (~0.66 s of sim → a hitch).
  // Do a short burst now so it seats immediately, then finish the rest across
  // the next few frames via _warmQ so the spawn frame stays cheap.
  for (let i = 0; i < 12; i++) { G.world.step(1 / 120); sc.sync(0.008) }
  let warm = 68
  _warmQ.push(() => {
    const n = Math.min(8, warm); warm -= n
    for (let i = 0; i < n; i++) { G.world.step(1 / 120); sc.sync(0.008) }
    return warm > 0
  })
  sc.park(); return sc
}
// E — the ONLY place the ignition key animation plays: on start and on stop.
G.toggleEngine = function () {
  if (G.player.mode !== 'ride' || G.keyBusy || !G.scooter) return
  const sc = G.scooter, myRun = G.runId, myLevel = G.levelId
  const fresh = () => G.runId === myRun && G.levelId === myLevel
  G.keyBusy = true
  if (!G.engineOn) {
    vm.keyStart(sc, () => {
      if (!fresh()) return
      G.engineOn = true; audio.st.engine = 1; sc.light(true); audio.ignition(true)
      ui.toast('Engine chalu · Engine on', 1.8)
    }).then(() => { if (fresh()) G.keyBusy = false })
  } else {
    vm.keyStop(sc, () => {
      if (!fresh()) return
      G.engineOn = false; audio.st.engine = 0; audio.st.rpm = 0; sc.light(false); audio.ignition(false)
      ui.toast('Engine band · Engine off', 1.8)
    }).then(() => { if (fresh()) G.keyBusy = false })
  }
}
// Camera easing for the walk <-> saddle eye-line change. Without this the view
// teleports between two eye heights and reads as a hitch on mount/dismount.
G.blendCamera = function (dur = 0.35) {
  if (!G.camera) return
  G._camBlend = { t: dur, dur, from: G.camera.position.clone() }
}
G.mount = function (sc) {
  const p = G.player; G.blendCamera(); p.mode = 'ride'; G.scooter = sc; G.engineOn = false; G.legRiding = false; sc.parked = false; G.rideThrottle = 0
  sc.setStand && sc.setStand(false); G.torchOn = false; sc.light(true); audio.st.engine = 0; audio.st.rpm = 0
  G.keyBusy = false
  // The engine is optional: W/S moves the bike on leg power, E starts it.
  ui.toast('Bike par baith gaye — W/S: pair se chalo · E: engine chalu · B: utro', 3)
  if (G.comp) { const c = G.comp; c.attach = sc.pillion; const P = c.P; if (P && P.setPose) P.setPose('pillion', { seatY: P.hipH || 0.95 }); else c.pose('pillion'); c.path = [] }
  ui.show('speedo', true)
}
G.dismount = function (x, z) {
  const p = G.player, sc = G.scooter
  if (!sc || G._dismountBusy) return
  const myRun = G.runId, myLevel = G.levelId
  G._dismountBusy = true; G.keyBusy = true; p.canMove = false
  const finish = () => {
    // A level load or a new run can resolve a pending viewmodel animation. Do
    // not let that stale continuation move the player or tear down a bike that
    // belongs to the old level.
    if (G.runId !== myRun || G.levelId !== myLevel) {
      G._dismountBusy = false; G.keyBusy = false; p.canMove = true; G.legRiding = false
      return
    }
    G.blendCamera(); G.legRiding = false
    p.mode = 'walk'; audio.st.engine = 0; audio.st.rpm = 0; ui.show('speedo', false)
    sc.park(); sc.setStand && sc.setStand(true); G.torchOn = false; sc.light(false)
    const f = sc.fwd(); const px = x ?? sc.chassis.position.x - f.z * 0.9, pz = z ?? sc.chassis.position.z + f.x * 0.9
    const gy = G.level && G.level.groundY ? G.level.groundY(px, pz) : 0
    p.pos.set(px, gy, pz); p.yaw = sc.yaw
    // The chassis keeps the incoming level's ground height after a streamed
    // handoff; align it with the player's ground so bike and feet agree.
    if (sc.chassis) sc.chassis.position.y = (G.level && G.level.groundY ? G.level.groundY(sc.chassis.position.x, sc.chassis.position.z) : 0) + 0.2
    if (G.comp && G.comp.attach) { const c = G.comp; c.attach = null; c.pose('stand'); c.place(sc.chassis.position.x + f.z * 0.9, sc.chassis.position.z - f.x * 0.9, sc.yaw) }
    G._dismountBusy = false; G.keyBusy = false; p.canMove = true
  }
  // Cut the engine immediately (the key-out keyframes added ~2 s of dead time
  // before the player could move again), then play only the leg swing.
  ;(async () => {
    try {
      if (G.engineOn) { sc.light(false); G.engineOn = false; audio.ignition && audio.ignition(false) }
      else sc.light(false)
      await vm.dismount(sc, () => G.camShake(0.12))
    } catch (e) { if (e !== 'abort') console.error(e) }
    finally { finish() }
  })()
}
// B: get on / start the scooter, or switch it off and get off
G.toggleVisor = function () {
  if (!G.hasHelmet) { ui.reason('Helmet nahi hai — visor chalane ke liye pehle helmet uthao (E)'); return }
  G.visorDown = !G.visorDown
  const v = document.getElementById('visor')
  if (v) v.classList.toggle('down', G.visorDown)
  audio.metalClack(); ui.toast(G.visorDown ? 'Visor neeche · Visor down' : 'Visor upar · Visor up', 1.6)
}
// hands lift the helmet on/off; the worn helmet's visor then follows G.visorDown
G.helmetAnim = function (putOn, onDone) {
  if (G._helmetBusy) return Promise.resolve()
  G._helmetBusy = true; G.keyBusy = true; G._helmetPoseT = 1.05
  return vm.helmetAnim(putOn, onDone).then(() => { G._helmetBusy = false; G.keyBusy = false })
}
// Keep the on-screen prompt and the actual B handler in agreement: if boarding
// is blocked (missing key, cutscene, punctured tyre...), do not offer it.
G.canBoard = () => !G.boardBlock()
const nearScooter = (pos) => G.scooter && Math.hypot(pos.x - G.scooter.chassis.position.x, pos.z - G.scooter.chassis.position.z) < 3.6
// Why can't we ride right now? null = allowed. Used by the prompt AND the key handler
// so every blocked action explains itself in red instead of failing silently.
G.boardBlock = function () {
  const sc = G.scooter, p = G.player
  if (!G.level) return 'Abhi bike nahi mil sakti — koi level load nahi hua'
  if (!sc) return 'Bike yahan nahi hai'
  if (G.pit) return 'Pehle gaddhe se bike bahar kheencho — tabhi chal payegi'
  if (G.keyBusy) return 'Chabi abhi lag rahi hai — thoda intezaar karo'
  if (G.camOverride) return 'Abhi scene chal raha hai — baad mein'
  if (!p.canMove) return 'Abhi hille nahi pa rahe — scene chal raha hai'
  if (sc.dead) return 'Bike geeli mitti mein phas gayi hai — chal nahi sakti, G se dhakelo'
  if (sc.punctured) return 'Bike ka tyre puncture ho gaya — chal nahi sakti, G se dhakelo'
  if (G.noBoard) return 'Is jagah bike chalani nahi — yahan sirf dhakelna hoga (G)'
  // Chapter 1: Chacha owns this beat. Riding off before the talk made his E
  // prompt invisible and left the "Talk to Chacha" objective stuck forever.
  if (G.level && G.level.name === 'road' && G.chapter === 0 && !G._chachaStoryDone)
    return 'Pehle chacha se baat karo — woh bike theek kar rahe hain'
  if (G.hasKey === false) return 'Bike ki chabi wall hook par hai — pehle uthao (E)'
  return null
}
// Same for pushing — with its own reasons.
G.pushBlock = function () {
  const sc = G.scooter, p = G.player
  if (!sc) return 'Dhakelne ke liye bike yahan nahi hai'
  if (G.pit) return 'Gaddhe mein khadi bike ko pehle bahar kheencho'
  if (G.keyBusy) return 'Chabi lagne de — abhi nahi'
  if (G.camOverride) return 'Abhi scene chal raha hai'
  if (!p.canMove) return 'Abhi hille nahi pa rahe'
  if (p.mode === 'ride') return 'Pehle bike se utro (B), phir dhakelo'
  return null
}
G.bikeAction = function () {
  const p = G.player, sc = G.scooter
  if (G.eventBusy && G.eventBusy()) return // never board mid-event
  if (!sc || G.keyBusy || G.camOverride) { const r = G.boardBlock(); if (r) ui.reason(r); return }
  if (p.push && p.mode !== 'ride' && !input.down('Shift')) { G.stopPush(); G.noRun = false }   // B while pushing: let go and get on
  if (p.mode === 'ride') {
    if (G._dismountBusy || G.keyBusy) return
    // B always means "get off". Starting/stopping the engine is E.
    // Be forgiving at low speeds and auto-brake for touch players — otherwise
    // a coasting bike would refuse every dismount press and trap the player.
    if (Math.abs(sc.speed) > 4.5) { ui.reason('Pehle bike roko (Space) — tab hi utar sakte ho'); return }
    if (Math.abs(sc.speed) > 1.2) { sc.chassis.velocity.scale(0.15, sc.chassis.velocity) }
    G.dismount(); return
  }
  if (G.cur && nearScooter(G.cur.pos)) return       // a story prompt on the scooter handles B itself
  const blocked = G.boardBlock()
  if (blocked) { ui.reason(blocked); return }
  if (Math.hypot(sc.chassis.position.x - p.pos.x, sc.chassis.position.z - p.pos.z) > 2.8) { ui.reason('Bike se door ho — paas jao pehle'); return }
  G.mount(sc)
}
// G: start / stop pushing the bike by hand (rough ground, mud, or when you do not want to ride)
G.pushToggle = function () {
  const p = G.player, sc = G.scooter
  if (G.eventBusy && G.eventBusy()) return
  const blocked = G.pushBlock()
  if (blocked) { ui.reason(blocked); return }
  if (p.push) { G.stopPush(); G.noRun = false; ui.toast('Bike chhod di · Let go of the bike', 1.6); return }
  if (Math.hypot(sc.chassis.position.x - p.pos.x, sc.chassis.position.z - p.pos.z) > 2.8) { ui.reason('Bike se door ho — dhakelne ke liye paas jao'); return }
  G.startPush(); ui.toast('Bike dhakel rahe ho (Shift+W: dost bhi madad karega) · Pushing', 2.5)
}
// Shift+B — hang the helmet on the bike's rear holder by its chin strap, or take it back.
G.toggleBikeHelmet = function () {
  const p = G.player, sc = G.scooter
  if (!sc || G.pit || G.keyBusy || G.camOverride || !p.canMove || p.mode === 'ride') {
    ui.reason(p.mode === 'ride' ? 'Helmet tabhi latka sakte ho jab bike se utre ho (B)' : 'Abhi helmet nahi chhua ja sakta — scene chal raha hai'); return
  }
  if (Math.hypot(sc.chassis.position.x - p.pos.x, sc.chassis.position.z - p.pos.z) > 3.0) {
    ui.reason('Bike se door ho — helmet uske hook par latkaane ke liye paas jao'); return
  }
  if (G.helmetOnBike) {
    G.helmetAnim(true, () => {
      G.helmetOnBike = false; G.hasHelmet = true
      if (sc.setHelmet) sc.setHelmet(false)
      audio.clang(sc.chassis.position, 0.5)
    }).then(() => ui.toast('Helmet utha liya [ic:helmet] · Helmet back on', 2.4))
  } else if (G.hasHelmet) {
    G.helmetAnim(false, () => {
      G.helmetOnBike = true; G.hasHelmet = false
      if (sc.setHelmet) sc.setHelmet(true)
      audio.click()
    }).then(() => ui.toast('Helmet bike ke pichhle hook par latka diya · Helmet hung on the bike', 2.6))
  } else ui.reason('Paas helmet nahi hai — pehle rack se uthao (E)')
  items.reconcile(G)
}
G.startPush = function () {
  const p = G.player, sc = G.scooter; if (!sc) return
  p.push = true; p.mode = 'walk'; sc.parked = false; sc.setStand && sc.setStand(false)
  if (G.comp) G.comp.sideSign = 1
  G.torchOn = false; sc.light(true) // headlight only while on the bike
  ui.toast('Handlebar pakdo — bike chala rahe ho. Shift+W se Nishant peeche se dhakkega', 3.4)
}
G.stopPush = function () { const p = G.player, sc = G.scooter; p.push = false; if (sc) { sc.park(); sc.setStand && sc.setStand(true); if (p.mode !== 'ride') sc.light(false) } }

// ---------------- interaction ----------------
G.interact = function (pos, label, o = {}) {
  return new Promise((res, rej) => {
    const it = { pos: pos.isVector3 ? pos : new THREE.Vector3(pos.x, pos.y ?? 1, pos.z), label, r: o.r ?? 2.1, res, rej, once: o.once !== false, cone: o.cone ?? 0.5, key: o.key || 'E', enabled: o.enabled, talk: o.talk !== undefined ? o.talk : /baat|talk/i.test(label) }
    G.interacts.push(it)
    if (G.stopped) return rej('abort')
    // Autoplay must never stall on a prompt nobody will press. Helpers may also
    // resolve/teleport; resolving twice is harmless, so direct G.interact() calls
    // are safe in ?auto=1 runs too.
    if (G.auto) queueMicrotask(() => res(true))
  })
}
G.addInteract = function (it) { G.interacts.push(it); return it }
G.clearInteracts = function () {
  // Reject promises that were waiting for an E that can never arrive after a
  // level change — otherwise the old chapter's `await use(...)` hangs forever.
  for (const it of G.interacts) if (it.rej) try { it.rej('abort') } catch (e) {}
  G.interacts = []
}

// ---------------- helpers for story ----------------
// On the bike the HEADLIGHT is the only light: the phone torch is forced off so
// it can never get stuck on. Off the bike, F is the phone flashlight again.
G.onBike = () => !!(G.scooter && (G.player.mode === 'ride' || G.player.push))
G.torchActive = () => G.onBike() ? !!(G.scooter && G.scooter.lightOn) : !!G.torchOn
G.toggleLight = function () {
  const p = G.player, sc = G.scooter
  if (G.onBike() && sc) {
    G.torchOn = false
    const on = !sc.lightOn; sc.light(on); audio.click()
    ui.toast(on ? 'Bike headlight on' : 'Bike headlight off', 1.6); return
  }
  G.setTorch(!G.torchOn)
}
G.setTorch = function (on) {
  const sc = G.scooter
  if (G.onBike() && sc) {
    G.torchOn = false
    if (sc.lightOn !== on) sc.light(on)
    audio.click(); return
  }
  if (on && G.hasPhone === false) { ui.reason('Torch phone ka hai — phone table par hai, pehle uthao (E)'); return }
  G.torchOn = on; audio.click()
}
G.teleportPlayer = function (x, z, yaw) { const p = G.player; p.pos.set(x, G.level && G.level.groundY ? G.level.groundY(x, z) : 0, z); if (yaw !== undefined) p.yaw = yaw }
G.blink = async function (dur = 0.5) { await ui.fade(1, dur * 0.4, true); await G.wait(dur * 0.2) }
G.distToPlayer = (x, z) => Math.hypot(x - G.player.pos.x, z - G.player.pos.z)
G.playerLookingAt3 = function (pos, cos = 0.9) { const d = new THREE.Vector3(pos.x, pos.y ?? 1.5, pos.z).sub(G.camera.position).normalize(); const f = new THREE.Vector3(); G.camera.getWorldDirection(f); return d.dot(f) > cos }
G.turnTo = async function (pos, dur = 0.9) {
  const p = G.player, tgt = Math.atan2(pos.x - p.pos.x, pos.z - p.pos.z), ty = Math.atan2((pos.y ?? 1.4) - 1.6, Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z))
  const y0 = p.yaw, d = angDiff(y0, tgt), pi0 = p.pitch; let el = 0
  await G.until(() => { el += G.lastDt; const k = Math.min(1, el / dur), e = smoothstep(k); p.yaw = y0 + d * e; p.pitch = lerp(pi0, ty, e); return k >= 1 })
}
// A scripted camera move (dolly / crane / pan) for opening shots and key beats. Space / Enter skips it.
// sh: { from, to, lookFrom, lookTo, dur, fov, fov1, arc?, handheld?, ease? }
//   arc:      offset of a bezier control point — the camera curves around the
//             subject instead of sliding in a straight line.
//   handheld: subtle breathing sway in metres (horror beats feel less clinical).
//   ease:     'in' | 'out' | 'linear' (default smoothstep).
G.shot = async function (sh) {
  // At a chapter handoff the camera belongs to the player: no crane move.
  if (G._walkthroughT > 0) return
  const o = { pos: sh.from.clone(), look: sh.lookFrom.clone(), fov: sh.fov || 62, snap: true }
  // `ambient` shots run underneath dialogue. They must NOT use camOverride:
  // that flag blocks every interaction for the whole shot, which reads as the
  // game freezing during a long conversation.
  if (sh.ambient) G._ambientCam = o; else G.camOverride = o
  const fov0 = sh.fov || 62, fov1 = sh.fov1 || fov0; let el = 0
  const from = sh.from.clone(), to = sh.to.clone()
  const ctrl = sh.arc ? from.clone().add(to).multiplyScalar(0.5).add(new THREE.Vector3(sh.arc.x || 0, sh.arc.y || 0, sh.arc.z || 0)) : null
  const ease = (k) => sh.ease === 'linear' ? k : sh.ease === 'in' ? k * k : sh.ease === 'out' ? 1 - (1 - k) * (1 - k) : smoothstep(k)
  try {
    await G.until(() => {
      el += G.lastDt
      if (el > 0.8 && (input.hit('Space') || input.hit('Enter'))) el = sh.dur
      const k = Math.min(1, el / sh.dur), e = ease(k)
      if (ctrl) {
        const u = 1 - e
        o.pos.copy(from).multiplyScalar(u * u).addScaledVector(ctrl, 2 * u * e).addScaledVector(to, e * e)
      } else o.pos.lerpVectors(from, to, e)
      if (sh.handheld && k < 1) { o.pos.x += Math.sin(el * 7.3) * sh.handheld * 0.02; o.pos.y += Math.cos(el * 5.1) * sh.handheld * 0.015 }
      o.look.lerpVectors(sh.lookFrom, sh.lookTo, e)
      o.fov = lerp(fov0, fov1, e)
      return k >= 1
    })
  } finally {
    // Own the cleanup so a shot can never leave the camera locked, even when
    // the caller forgets endShot or the run is aborted.
    if (G.camOverride === o) G.endShot()
    if (G._ambientCam === o) G._ambientCam = null
  }
}
// hand the camera back to the player, facing where the last shot looked
G.endShot = function () {
  const o = G.camOverride || G._ambientCam, p = G.player; if (!o) return
  const d = new THREE.Vector3().subVectors(o.look, o.pos)
  const horiz = Math.hypot(d.x, d.z)
  p.yaw = horiz > 0.05 ? Math.atan2(d.x, d.z) : p.yaw
  // Cinematic shots often look up at props or down at tables. Do not hand that
  // steep tilt back to first-person — level the view when the shot ends.
  p.pitch = clamp(horiz > 0.05 ? Math.atan2(d.y, horiz) : 0, -0.16, 0.16)
  p.lookOff = 0; p.ridePitch = 0 // hand back a neutral saddle view
  G.camOverride = null; G._ambientCam = null; G.cineSet(0)
}
// horror beat: the player's head is pulled round to a sound / shape, held a moment, then released (never during transitions)
G.horrorTurn = async function (pos, hold = 1.2, dur = 0.75, shake = 0.25) {
  const p = G.player; if (p.mode === 'ride' || G.camOverride || G.pit) return
  const was = p.canMove; p.canMove = false
  try { await G.turnTo(pos.isVector3 ? pos : new THREE.Vector3(pos.x, pos.y ?? 1.4, pos.z), dur); if (shake) G.camShake(shake); await G.wait(hold) } finally { p.canMove = was; p.pitch = 0 }
}
G.camShake = (a = 0.5) => { G.shake = Math.max(G.shake, a * (G.cfg.reduceShake ? 0.25 : 1)) }

// ---------------- main loop ----------------
let last = 0, acc = 0

// Sustained adaptive quality controller. Only active in Auto mode; an explicit
// manual preset is never overridden. Thresholds are provisional starting values
// and must be calibrated against the Intel HD 620 baseline.
const ADAPT = adaptive.newState()
function applyAdaptiveStep() {
  const P = PRESETS[G.cfg.presetInAuto] || PRESETS.med
  G.setGfx('auto', adaptive.overridesForStep(ADAPT.step, P, G.cfg.overrides || {}))
}
G.resetAdaptive = function () { Object.assign(ADAPT, adaptive.newState()); G.cfg.adaptiveStep = 0 }
function adaptiveFrame(raw) {
  if (!G.cfg.auto || !G.level || G.paused || G.fastSim || G.level.t < 3 || raw <= 0 || raw > 0.5) return
  const act = adaptive.tick(ADAPT, raw, G._frameTimes || [])
  if (!act) return
  G.cfg.adaptiveStep = ADAPT.step
  applyAdaptiveStep()
  ui.toast(act === 'down' ? 'Adaptive graphics lowered for smoother play' : 'Adaptive graphics restored', 3)
}

G.start = function () { G.running = true; last = performance.now(); requestAnimationFrame(loop) }
function loop(now) {
  requestAnimationFrame(loop)
  const raw = (now - last) / 1000
  let dt = Math.min(0.05, raw); last = now
  // Keep wall-clock frame time separate from the capped simulation dt:
  // diagnostics and adaptive quality must see real frame pacing, not a 20 fps floor.
  G.lastRaw = perf.pushFrame(G._frameTimes || (G._frameTimes = []), raw)
  // Sustained adaptive quality replaces the old one-shot FPS watchdog.
  adaptiveFrame(raw)
  if (G.running && input.pollGamepad) input.pollGamepad(dt)
  if (!G.running) return
  // Splash, loading, character select and the main menu sit over an opaque
  // background and no level exists yet — rendering an empty scene every frame
  // is pure waste. Skip it entirely until a level is loaded.
  if (!G.level || G._loading) {
    if (G.loadingVisible && G.loadingScene) {
      G.loadingModel.rotation.y += dt * 0.55
      G.loadingModel.position.y = Math.sin(now * 0.0015) * 0.04
      G.loadingCamera.aspect = innerWidth / innerHeight; G.loadingCamera.updateProjectionMatrix()
      G.renderer.render(G.loadingScene, G.loadingCamera)
    }
    input.endFrame(); return
  }
  if (G.paused) {
    // Pause / map / inventory freeze the world: draw one frame, then idle.
    if (G._pausedDirty) { G.renderer.render(G.scene, G.camera); G._pausedDirty = false }
    input.endFrame(); return
  }
  if (G.fastSim) { // headless test mode: many simulation steps per frame, render rarely
    for (let i = 0; i < G.fastSim; i++) { G.lastDt = 0.05; G.step(0.05); input.endFrame() }
    G._fr = (G._fr || 0) + 1; if (G._fr % 8 === 0) G.renderer.render(G.scene, G.camera)
    return
  }
  G.lastDt = dt
  G.step(dt)
  G.renderer.render(G.scene, G.camera)
  input.endFrame()
}
G.step = function (dt) {
  const p = G.player, L = G.level
  if (G.onceUpdate) { const f = G.onceUpdate; G.onceUpdate = null; try { f(dt) } catch (e) {} }
  assets.update(dt) // advance rigged-model AnimationMixers (bike stand/key/wheels)
  if (!L) return
  // Safety valve: if a scripted beat leaves movement disabled with no line
  // playing, no camera override and no key animation, hand control back rather
  // than trapping the player in a "stuck at start" state.
  const animLive = !!(vm.anim || vm.hat)
  if (!p.canMove && !G.speaking && !G.keyBusy && !G._dismountBusy && !G._helmetBusy && !G.camOverride && !G._ambientCam && !animLive && !document.getElementById('subs')?.classList.contains('show')) {
    G._noControlT = (G._noControlT || 0) + dt
    if (G._noControlT > 10) {
      p.canMove = true; G.keyBusy = false; G._dismountBusy = false; G._helmetBusy = false; G.legRiding = false
      if (vm.reset) vm.reset()
      G._noControlT = 0; ui.toast('Control wapas mil gaya · Control restored', 2)
    }
  } else G._noControlT = 0
  if (G._walkthroughT > 0) G._walkthroughT -= dt
  // timers
  // One tap skips ONE line, with a short minimum display time and a cooldown so
  // a held/repeated key cannot race through a conversation. No crosshair or hold
  // requirement — it is deliberately simple to control.
  const skipPress = input.hit('Space') || input.hit('Enter') || input.hit('KeyE')
  G._skipCd = Math.max(0, (G._skipCd || 0) - dt)
  for (let i = G.timers.length - 1; i >= 0; i--) {
    const t = G.timers[i]; t.t -= dt * (G.timeScale || 1)
    if (t.skippable) {
      if (skipPress && t.el > 0.55 && G._skipCd <= 0) { t.t = 0; G._skipCd = 0.35 }
      t.el += dt
    }
    if (t.t <= 0) { G.timers.splice(i, 1); t.res() }
  }
  for (let i = G.untils.length - 1; i >= 0; i--) { const u = G.untils[i]; u.el += dt; let ok = false; try { ok = u.fn() } catch (e) { console.error(e) } if (ok || (u.t && u.el >= u.t)) { G.untils.splice(i, 1); u.res(ok) } }
  // player
  playerUpdate(dt)
  roamUpdate(G, dt); fire.update(G, dt); townlife.tick(G, dt)
  // Refresh mobile button labels/icons at 10 Hz, not every frame — DOM
  // class/text writes are cheap individually but add up on a phone at 60 fps.
  G._touchUiT = (G._touchUiT || 0) - dt
  if (G._touchUiT <= 0) { G._touchUiT = 0.1; if (input.updateTouchContext) input.updateTouchContext(G) }
  // physics — stepHz is preset-scaled so low-end devices keep real-time speed
  // even when the frame rate drops (fewer, slightly longer substeps).
  G.world.step(1 / PHYSICS.stepHz, dt, PHYSICS.maxSub)
  physics.update() // sync rigid-body props after the solver
  if (G.scooter) { const sc = G.scooter; if (p.mode === 'ride') {
    const ax = input.axis()
    const braking = input.down('Space')
    // With the engine off you can still shuffle the bike on leg power. This is
    // deliberately slow and clutch/brake-aware — no key start required.
    if (G.engineOn === false && !G.keyBusy) {
      G.legRiding = true
      G.rideThrottle = damp(G.rideThrottle || 0, ax.y, 4, dt)
      sc.push(dt, G.rideThrottle, ax.x, braking)
    } else {
      G.legRiding = false
      const want = G.keyBusy ? 0 : ax.y
      G.rideThrottle = damp(G.rideThrottle || 0, want, want > (G.rideThrottle || 0) ? 1.6 : 3.4, dt)
      sc.drive(dt, G.rideThrottle, ax.x, braking || !!G.keyBusy, Math.min(G.rideMax || 42, G.surfaceCap(sc.chassis.position)))
    }
    rideBound(sc)
  } else if (p.push) { G.legRiding = false; pushScooter(dt) } else { G.legRiding = false; sc.park() }
  // Bike flip recovery runs in every mode (riding, pushing, parked) so the bike
  // never stays upside-down after a collision, whatever the player was doing.
  sc.uprightCheck(dt); sc.sync(dt); audio.st.rpm = clamp(Math.abs(sc.speed) / 42, 0, 1); setClass('speedo', 'hidden', !(p.mode === 'ride')); if (p.mode === 'ride') setText('speedo-v', Math.round(Math.abs(sc.speed) * 3.6)) }
  // Proximity streaming: build the next area on approach for one continuous map.
  G.ensureAdjacent(dt)
  // Retired (already streamed-through) levels stay visible until the player is
  // well away from them, so the handoff reads as one continuous world.
  if (G.retired && G.retired.length) {
    for (let i = G.retired.length - 1; i >= 0; i--) {
      const r = G.retired[i]; r.t += dt
      const origin = r.at || r.level.spawn
      const d = Math.hypot(p.pos.x - origin.x, p.pos.z - origin.z)
      // Open-world handoff: keep the neighbouring level in view while it is
      // within sight (and for a few minutes after arrival), so walking back down
      // the dirt track stays continuous. Retired levels do not run updaters and
      // their decorative lights were disabled at handoff, so the cost is bounded.
      if (r.t > 240 || d > 260) {
        // Disposing a level disposes hundreds of geometries/materials/textures —
        // a multi-ms stall if done inline. Queue it and drain under a time budget
        // in G.step so the frame never blows out.
        _disposeQ.push(r.level)
        G.retired.splice(i, 1)
      }
    }
  }
  // Drain the disposal queue a little each frame. A full level dispose can take
  // several ms; spreading it keeps the visible hitch below one frame's budget.
  if (_disposeQ && _disposeQ.length) {
    const t0 = performance.now()
    while (_disposeQ.length && performance.now() - t0 < 4) {
      try { _disposeQ.shift().dispose() } catch (e) {}
    }
  }
  // Finish any scooter warmup that was split across frames (see addScooter).
  if (_warmQ && _warmQ.length) {
    for (let i = _warmQ.length - 1; i >= 0; i--) {
      let more = false
      try { more = _warmQ[i]() } catch (e) {}
      if (!more) _warmQ.splice(i, 1)
    }
  }
  // Recompile shadow-variant shaders a few materials per frame after a shadow
  // toggle, instead of compiling the whole realm in one blocking frame.
  if (_recompileQ && _recompileQ.length) {
    const t0 = performance.now()
    while (_recompileQ.length && performance.now() - t0 < 4) {
      const m = _recompileQ.shift(); if (m) m.needsUpdate = true
    }
  }
  L.update(dt)
  for (const a of G.actors) a.update(dt)
  lod.update(G.camera.position, p.pos, dt)
  // Light ranking at ~8 Hz is enough; the registry still prunes detached
  // lights immediately when called.
  G._lightT = (G._lightT || 0) - dt
  if (G._lightT <= 0) { G._lightT = 0.125; lightRegistry.update(G.camera.position, G.cfg.lightBudget) }
  updateVegChunks(G.camera.position)
  { // lip-sync: open the mouth of the speaking actor from the clip level
    const sp = G.speaking; let who = null, lv = 0
    if (sp) {
      // Text-only lines still animate the mouth and keep the speaker at full LOD.
      lv = sp.h && sp.h.level ? sp.h.level() : (0.22 + Math.sin(performance.now() * 0.013) * 0.16)
      if (sp.who === 'Nishant') who = G.comp
      else if (sp.who !== 'Nishan') {
        // The nearest eligible actor only changes when the speaker or the cast
        // changes — no need to re-filter and re-sort all actors every frame.
        if (_lipFor !== sp.who || !_lipWho || !G.actors.includes(_lipWho)) {
          _lipFor = sp.who
          _lipWho = G.actors.filter(a => a !== G.comp && !a.hidden && a.P.mouthM)
            .sort((a, b) => Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) - Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z))[0] || null
        }
        who = _lipWho
      }
    }
    lod.focus = (who && who.P) ? who.P : null // the speaker always renders at full detail
    for (const a of G.actors) a.P.mouth = a === who ? lv : a.P.mouth * 0.7
    // If the player rides away from a positioned speaker mid-line, cut the
    // voice and subtitles instead of following them down the whole road.
    const lp = G.speaking && G.speaking.pos
    if (lp) {
      const dx = lp.x - p.pos.x, dz = lp.z - p.pos.z
      if (dx * dx + dz * dz > 35 * 35) {
        if (G.speaking.h && G.speaking.h.stop) G.speaking.h.stop()
        G.speaking = null
        document.getElementById('subs')?.classList.remove('show')
      }
    }
  }
  companionUpdate(dt)
  companionAI.update(dt, G, horror)
  keyaid.update(dt, G)
  G.env.update(dt, G.camera.position)
  horror.update(dt, G)
  updateInteract(dt)
  chat.tick(G, dt)
  updateCamera(dt)
  nav.update(dt)
  if (G._dbg) {
    // Diagnostics use uncapped wall-clock frame time; simulation dt is clamped.
    const rw = G.lastRaw || 0
    G._fps = perf.fpsEma(G._fps, rw) || 60
    const r = G.renderer.info.render, mem = G.renderer.info.memory
    let lights = 0, shadowLights = 0
    G.scene.traverse(o => { if (o.isLight) { lights++; if (o.castShadow) shadowLights++ } })
    document.getElementById('dbg').textContent =
      `fps ${G._fps.toFixed(0)}  raw ${(rw * 1000).toFixed(1)}ms  calls ${r.calls}  tris ${(r.triangles / 1000).toFixed(0)}k  ${lod.stats()}\n` +
      perf.frameSummary(G._frameTimes || []) + '\n' +
      `quality ${G.cfg.preset}${G.cfg.auto ? ' auto step ' + (G.cfg.adaptiveStep || 0) : ' manual'}  renderScale ${G.cfg.renderScale.toFixed(2)}  DPR ${G.renderer.getPixelRatio().toFixed(2)}  rebuild [${(G.cfg.pendingRebuild || []).join(',') || '-'}]\n` +
      `phys ${G.world.bodies.length} bodies / ${G.world.contacts.length} contacts / ${PHYSICS.stepHz}Hz  far ${G.camera.far}\n` +
      `lights ${lights} (shadow ${shadowLights})  budget ${G.cfg.lightBudget}  geo ${mem.geometries}  tex ${mem.textures}  prog ${G.renderer.info.programs ? G.renderer.info.programs.length : 0}\n` +
      `level ${L.name}  t ${G.time.toFixed(2)}\npos ${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)}  yaw ${p.yaw.toFixed(2)}\ngoal ${G.goal ? G.goal.label : '-'}`
  }
  updateAudioState(dt)
  G.tickClock(dt, G.clockRate || 0)
  // fear / tired smoothing
  G.fear = damp(G.fear, Math.min(1, G.fearT * (1 - 0.35 * (G.warm || 0)) + (G.fearBoost || 0)), 1.5, dt); p.tired = damp(p.tired, G.tiredT * (1 - 0.5 * (G.warm || 0)), 0.5, dt)
  ui.fear(Math.max(0, (G.fear - 0.45) * 1.3))
  audio.st.fear = G.fear > 0.35 ? G.fear : 0
  if (G.onUpdate) G.onUpdate(dt)
}

// how fast the ground lets you go: tarmac is quick, mud and forest floor are slow
G.surfaceCap = (pos) => { const L = G.level, sf = L && L.surface ? L.surface(pos.x, pos.z) : 'road'; return ({ road: 42, tile: 16, dirt: 24, grass: 22, ash: 20, mud: 18 })[sf] || 16 }
function rideBound(sc) {
  const L = /** @type {any} */ (G.level) // G.level is declared `null` in the G literal, so TS infers `never`
  // During a seamless area handoff (G._walkthroughT > 0) never push or toast —
  // the new level is still settling into place and the corridor hasn't been
  // fully extended yet.
  const inHandoff = (G._walkthroughT || 0) > 0
  if (L.walk.free) { // free roam: only trees / props are solid
    const c = sc.chassis, q = { x: c.position.x, z: c.position.z }
    // Fast riders cross a thin obstacle inside one frame, and resolve() alone then pushes
    // them out the far side. Sweep last frame's spot -> this frame's first. Moves of 4 m or
    // more are teleports (story snaps, streamed handoffs), which must not be swept.
    const prev = sc._walkPrev
    if (prev && performance.now() - prev.t < 100 && Math.hypot(q.x - prev.x, q.z - prev.z) < 4) { const sw = L.walk.sweep(sc._walkPrev, q, 0.55); if (sw.hit) { q.x = sw.x; q.z = sw.z } }
    L.walk.resolve(q, 0.55)
    if (!inHandoff && G.player.canMove && L.walk.lastClamp && (!G._bndT || performance.now() - G._bndT > 3500)) { G._bndT = performance.now(); ui.toast('Yahan se aage raasta band hai · The way is blocked', 2.4) }
    if (Math.abs(q.x - c.position.x) + Math.abs(q.z - c.position.z) > 1e-4) { c.position.x = q.x; c.position.z = q.z; c.velocity.x *= 0.35; c.velocity.z *= 0.35; if (!inHandoff && (!G._bonkT || performance.now() - G._bonkT > 600)) { G._bonkT = performance.now(); audio.thud(null, 0.5); G.camShake(0.3) } }
    const wp = sc._walkPrev || (sc._walkPrev = { x: 0, z: 0, t: 0 }); wp.x = c.position.x; wp.z = c.position.z; wp.t = performance.now() // next frame sweeps from here
    return
  }
  if (!L.rideCorr) {
    if (L.rideWalk === false) return
    const c = sc.chassis, q = L.walk.query(c.position.x, c.position.z, 0.45)
    if (q.d > 0) { c.position.x = q.x; c.position.z = q.z; c.velocity.x *= 0.85; c.velocity.z *= 0.85; if (!inHandoff && (!G._edgeT || performance.now() - G._edgeT > 1800)) { G._edgeT = performance.now(); ui.toast('Raaste par hi raho.', 2) } }
    return
  }
  const c = sc.chassis, n = nearestOnPoly(L.rideCorr.pts, c.position.x, c.position.z)
  // The visible carriageway narrows from four lanes to a forest track. Keep the
  // riding corridor matched to it instead of the constant 14 m town width.
  const hw = L.hwAt && L.projDist ? L.hwAt(L.projDist(c.position.x, c.position.z)) + 0.5 : L.rideCorr.hw
  if (n.d > hw) { const k = hw / n.d; const nx = n.x + (c.position.x - n.x) * k, nz = n.z + (c.position.z - n.z) * k; c.position.x = nx; c.position.z = nz; { const ox = (c.position.x - n.x) / (L.rideCorr.hw || 1), oz = (c.position.z - n.z) / (L.rideCorr.hw || 1), vn = c.velocity.x * ox + c.velocity.z * oz; if (vn > 0) { c.velocity.x -= ox * vn; c.velocity.z -= oz * vn } } if (!inHandoff && (!G._edgeT || performance.now() - G._edgeT > 1500)) { G._edgeT = performance.now(); ui.toast('Raaste par hi raho.', 2) } }
}
// One arbiter for "a scripted beat owns the game right now". Player actions
// must not fire on top of a line, a camera shot or a registered event.
G.eventBusy = function () {
  return !!(G.speaking || G._eventBusy || G.camOverride || G._ambientCam ||
    (typeof document !== 'undefined' && document.getElementById('subs')?.classList.contains('show')))
}
// Anti-stuck watchdog state: tracks whether deliberate movement is making progress.
const panels_stuck = { active: false, x: 0, z: 0, t: 0 }
function playerUpdate(dt) {
  const p = G.player, L = G.level
  const busy = G.eventBusy()
  // look
  const lk = input.consumeLook(), s = 0.0022 * input.sens * (input.touch ? 1.1 : 1)
  if (p.mode === 'ride') {
    // Dedicated free-look channels. Keeping this out of p.yaw/p.pitch means
    // looking around does not steer the bike or orbit the companion, and the
    // view stays where the player left it instead of recentring every frame.
    p.lookOff = clamp((p.lookOff || 0) - lk.x * s, -1.9, 1.9)
    p.ridePitch = clamp((p.ridePitch || 0) - lk.y * s, -1.15, 0.7)
  }
  else if (p.canLook && !G.paused) { let dx = -lk.x * s; const LL = G.lookLimit; if (LL) { const rel = angDiff(LL.c, p.yaw); if (Math.abs(rel) > LL.w && Math.sign(dx) === Math.sign(rel)) dx *= 0.12 } p.yaw += dx; p.pitch = clamp(p.pitch - lk.y * s, -1.45, 1.45) }
  // left click = horn while riding; E = engine on/off
  if (G._hornT > 0) G._hornT -= dt
  if (p.mode === 'ride' && !busy) {
    if (input.consumeClick() && G._hornT <= 0 && G.audio.ctx) { G._hornT = 0.65; audio.horn(G.scooter ? G.scooter.chassis.position : p.pos, 'car') }
    // E = engine on/off while riding, EXCEPT while a line is on screen: there E means "skip this
    // line" (the on-screen hint says so). Without this, skipping Nishant's chatter on the bike
    // cut the engine mid-road and the key animation then locked the controls.
    const lineOnScreen = !!(G.speaking || document.getElementById('subs')?.classList.contains('show'))
    if (input.hit('KeyE') && !lineOnScreen) G.toggleEngine()
  } else input.consumeClick()
  if (input.hit('F3')) { G._dbg = !G._dbg; document.getElementById('dbg').classList.toggle('hidden', !G._dbg) }
  // Player-action keys pressed while a line/cutscene owns the game are buffered
  // for a short window instead of being dropped by input.endFrame(). Without
  // this, tapping X/V mid-ride (while a subtitle is up) did nothing and the
  // player had to press again — "the keys don't work immediately".
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (!G._keyQueue) G._keyQueue = new Map()
  for (const code of BUFFERED) if (input.hit(code)) G._keyQueue.set(code, now + 600)
  if (!busy) {
    // Drain without allocating a key array: iterate a copy only because
    // fireAction may re-enter set/delete; in practice it does not, so a stable
    // snapshot is not needed — just fire each buffered action in turn.
    for (const code of G._keyQueue.keys()) fireAction(code, input.down('Shift'))
    G._keyQueue.clear()
    // B = mount / dismount. It must NOT go through the buffered list or the
    // proximity gate in updateInteract(): while riding there is no nearby
    // interaction, so B was silently dropped and the player was trapped on the
    // bike. bikeAction() still yields when a story prompt sits on the scooter;
    // updateInteract() consumes that same press later in the frame.
    if (input.hit('KeyB')) /** @type {any} */ (G).bikeAction()
  } else {
    for (const [code, until] of G._keyQueue) if (now > until) G._keyQueue.delete(code)
  }
  if (input.hit('KeyC') && G.noCrouch) ui.reason('Is scene mein jhukna nahi — pehle scene khatam karo')
  const wantCrouch = input.down('KeyC') && !G.noCrouch
  if (p.mode === 'ride' || !p.canMove) { if (p.mode !== 'ride') { p.vel = damp(p.vel, 0, 8, dt); p.crouch = damp(p.crouch, wantCrouch ? 1 : 0, 8, dt) } return }
  const ax = input.axis(), run = input.down('Shift') || (input.touch && input.down('ShiftLeft'))
  // ---- anti-stuck watchdog -------------------------------------------------
  // Even with colliders kept out of the walk tube, a player can wedge against a
  // solid (a wall corner, a log, a bad geometry seam) and hold "forward" while
  // going nowhere. If deliberate movement input produces < 0.4 m of travel in a
  // 1.2 s window, nudge them gently along their intended facing — never through
  // a wall (the walk resolver still runs), just enough to break the wedge.
  {
    const GG3 = /** @type {any} */ (G)
    const LL = /** @type {any} */ (L)
    const moving = Math.hypot(ax.x, ax.y) > 0.25 && !p.crouch
    const st = panels_stuck
    if (moving) {
      if (!st.active) { st.active = true; st.x = p.pos.x; st.z = p.pos.z; st.t = 0 }
      st.t += dt
      if (st.t > 1.2) {
        const moved = Math.hypot(p.pos.x - st.x, p.pos.z - st.z)
        if (moved < 0.4) {
          const nudge = 0.32
          const q = { x: p.pos.x + Math.sin(p.yaw) * nudge, z: p.pos.z + Math.cos(p.yaw) * nudge }
          LL.walk.resolve(q, 0.33)
          // Only accept the nudge if it actually got us somewhere; otherwise try
          // the four cardinal escapes and keep whichever travels furthest.
          if (Math.hypot(q.x - p.pos.x, q.z - p.pos.z) > 0.08) { p.pos.x = q.x; p.pos.z = q.z }
          else for (const [ex, ez] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const r = { x: p.pos.x + ex * nudge, z: p.pos.z + ez * nudge }; LL.walk.resolve(r, 0.33)
            if (Math.hypot(r.x - p.pos.x, r.z - p.pos.z) > Math.hypot(q.x - p.pos.x, q.z - p.pos.z) + 0.02) { p.pos.x = r.x; p.pos.z = r.z }
          }
          if (GG3._bndT === undefined || performance.now() - GG3._bndT > 6000) { GG3._bndT = performance.now(); ui.toast('Raasta thoda tang hai — nikalne ke liye halka khiska · Squeezed through a tight spot', 2.4) }
        }
        st.x = p.pos.x; st.z = p.pos.z; st.t = 0
      }
    } else st.active = false
  }
  // While standing at the bars, A/D steer the bike instead of strafing sideways.
  // Camera forward is (sin yaw, cos yaw) with camera.rotation.y = yaw + PI, so
  // INCREASING yaw turns the view LEFT on screen. Push-steer must therefore
  // subtract ax.x (right = +1) to turn right. Previously this added ax.x,
  // inverting left/right on BOTH laptop (A/D) and mobile (stick / D-pad).
  if (p.push && Math.abs(ax.x) > 0.05) p.yaw -= ax.x * dt * 1.5
  const tiredF = 1 - p.tired * 0.28
  let sp = 1.55 * tiredF
  // stamina with hysteresis: after exhaustion you must regain 30% before sprinting again (no flicker)
  if (p.stamina <= 0.02) p.winded = true; else if (p.stamina > 0.3) p.winded = false
  if (run && ax.y > 0.3 && G.noRun && !p.push && !(G._rt > performance.now() - 6000)) {
    G._rt = performance.now()
    ui.reason(p.push ? 'Bike dhakelte waqt nahi daud sakte — G se chhodo pehle' : 'Is jagah daudna nahi — dhakelna ya chalna hoga')
  }
  const canRun = run && !p.winded && !p.push && ax.y > 0.3 && !G.noRun
  if (canRun) { sp = 3.5 * tiredF; p.stamina = Math.max(0, p.stamina - dt * (0.07 + p.tired * 0.05)) } else p.stamina = Math.min(1, p.stamina + dt * (0.22 - p.tired * 0.08) * (ax.x || ax.y ? 0.6 : 1.5))
  { const sb = el('stam'); if (sb) { setOpacity('stam', (p.stamina < 0.98 || canRun) ? 0.85 : 0); setChildWidth('stam', Math.round(p.stamina * 100)); setClass('stam', 'winded', !!p.winded) } }
  // Shift+W while pushing the scooter: the friend joins in and helps push (faster)
  { const assist = p.push && run && ax.y > 0.3 && !!G.comp && !G.comp.attach; if (assist && !(G.assistT > 0)) ui.toast('Shift+W — Nishant peeche se dhakka laga raha hai, bike tez ho gayi', 2.5); G.assistT = assist ? 0.5 : Math.max(0, (G.assistT || 0) - dt) }
  if (p.push) {
    // brisk walk at the handlebars; sprinting calls the friend to shove from behind
    const two = G.assistT > 0 && !!G.comp, ground = clamp(G.surfaceCap(p.pos) / 6.5, 0.6, 1.25)
    sp = (two ? 2.75 : 1.4) * ground * tiredF * (G.mudSlow || 1)
    if (!two && (ax.x || ax.y)) p.stamina = Math.max(0, p.stamina - dt * 0.012)
    G.pushers = two ? 2 : 1
  } else G.pushers = 0
  p.crouch = damp(p.crouch, (wantCrouch || G.forceCrouch) && !p.push ? 1 : 0, 9, dt); sp *= 1 - p.crouch * 0.55
  sp *= p.speedMul
  const f = { x: Math.sin(p.yaw), z: Math.cos(p.yaw) }, r = { x: -f.z, z: f.x }
  const strafe = p.push ? 0 : ax.x
  let mx = f.x * ax.y + r.x * strafe, mz = f.z * ax.y + r.z * strafe
  const mag = Math.hypot(mx, mz); if (mag > 0.001) { mx /= Math.max(1, mag); mz /= Math.max(1, mag) }
  const tv = Math.hypot(mx, mz) * sp; p.vel = damp(p.vel, tv, 10, dt)
  const nx = p.pos.x + mx * sp * dt, nz = p.pos.z + mz * sp * dt
  const np = { x: nx, z: nz }; L.walk.resolve(np, 0.33)
  // Only warn on a real, player-driven boundary hit — never on the scripted
  // intro, a handoff window, or a stationary clamp.
  const inHandoff = (G._walkthroughT || 0) > 0
  if (!inHandoff && p.canMove && mag > 0.001 && L.walk.lastClamp && (!G._bndT || performance.now() - G._bndT > 3500)) { G._bndT = performance.now(); ui.reason('Aage ghana andhera jungle hai — is raaste se aage koi rasta nahi, wapas chalna padega') }
  if (G.scooter && p.push) { /* scooter is a collider while pushing */ }
  else if (G.scooter && !p.push) { const c = G.scooter.chassis.position; const dx = np.x - c.x, dz = np.z - c.z, d = Math.hypot(dx, dz); const R2 = 0.75; if (d < R2) { const k = R2 / (d || 1e-3); np.x = c.x + dx * k; np.z = c.z + dz * k } }
  // Other PEOPLE are solid too. Walking straight through Mummy/chacha/camp crew
  // was a "phasing through people" report; resolve each nearby body the same way
  // as the scooter, with a soft radius so you cannot intersect them.
  const GG2 = /** @type {any} */ (G)
  if (!GG2.forcedGhost) for (const a of /** @type {any[]} */ (GG2.actors)) {
    if (!a || a === GG2.comp || a.hidden || a._disposed || a.attach || a.mode === 'ride') continue
    const dx = np.x - a.pos.x, dz = np.z - a.pos.z, d = Math.hypot(dx, dz), R2 = 0.42
    if (d < R2) { const k = R2 / (d || 1e-3); np.x = a.pos.x + (d ? dx * k : R2); np.z = a.pos.z + (d ? dz * k : 0) }
  }
  p.pos.x = np.x; p.pos.z = np.z
  if (L.groundY) p.pos.y = L.groundY(p.pos.x, p.pos.z)
  // head bob + footsteps
  const moving = tv > 0.2
  if (moving) { p.bobT += dt * (canRun ? 11.5 : 7.6) * (1 - p.tired * 0.12); p.stepT += dt * (canRun ? 11.5 : 7.6) ; if (p.stepT >= Math.PI) { p.stepT -= Math.PI; if (audio.ctx) audio.footstep(L.surface ? L.surface(p.pos.x, p.pos.z) : 'dirt', canRun ? 1.15 : 0.8 - p.crouch * 0.4) } }
  audio.st.breathRate = canRun ? 0.9 : moving ? 0.38 + p.tired * 0.12 : 0.24 + G.fear * 0.2
  audio.st.breathDepth = canRun ? 1.0 : moving ? 0.35 + p.tired * 0.2 : 0.16 + G.fear * 0.4 + p.tired * 0.2
  if (p.winded && run) audio.st.breathDepth = 1.2
}

function pushScooter(dt) {
  const p = G.player, sc = G.scooter, c = sc.chassis, f = { x: Math.sin(p.yaw), z: Math.cos(p.yaw) }
  // the controlling rider walks beside the front of the bike with both hands on
  // the handlebars — the bike sits just ahead and to their right, not far behind
  const side = { x: -f.z, z: f.x }
  // The handlebar sits ~0.62 m ahead of the chassis. Put it just in front of
  // the player's hands, so the bike's centre ends up slightly BEHIND them and
  // they push from the bars — not from the tail wheel like the old offset did.
  const tgt = { x: p.pos.x - f.x * 0.24 + side.x * 0.12, z: p.pos.z - f.z * 0.24 + side.z * 0.12 }
  G.level.walk.resolve(tgt, 0.28)
  const dx = tgt.x - c.position.x, dz = tgt.z - c.position.z
  c.velocity.x = dx * 9; c.velocity.z = dz * 9
  const dy = angDiff(sc.yaw, p.yaw); c.angularVelocity.y = dy * 6; sc.steer = damp(sc.steer, clamp(dy * 1.5, -0.5, 0.5), 5, dt)
  sc.vehicle.setSteeringValue(-sc.steer, 0); sc.vehicle.setSteeringValue(-sc.steer, 1)
  sc.vehicle.wheelInfos.forEach((w, i) => { sc.vehicle.setBrake(0, i); sc.vehicle.applyEngineForce(0, i) })
  // stay near player
  if (Math.hypot(c.position.x - p.pos.x, c.position.z - p.pos.z) > 1.6) { c.position.x = tgt.x; c.position.z = tgt.z }
  sc.lean = damp(sc.lean, 0, 3, dt); sc.parked = false
  // wheel roll visual from speed
  const sp = Math.hypot(c.velocity.x, c.velocity.z); sc.vehicle.currentVehicleSpeedKmHour = sp * 3.6 * (dx * f.x + dz * f.z >= 0 ? 1 : -1)
  if (G.level.surface && sp > 0.3 && G.level.surface(p.pos.x, p.pos.z) === 'mud' && Math.random() < dt * 1.5) audio.thud({ x: c.position.x, y: 0.2, z: c.position.z }, 0.12)
}

function updateInteract(dt) {
  // self-heal item state drift (world vs pocket) — 4 Hz is plenty
  G._reconT = (G._reconT || 0) - dt
  if (G._reconT <= 0) { items.reconcile(G); G._reconT = 0.25 }
  // While a line is playing, E belongs to the dialogue skip, not to the world.
  // Otherwise a stray E re-triggers the nearest NPC's voice in a loop.
  const talking = !!(G.speaking || G.camOverride || G._ambientCam ||
    (typeof document !== 'undefined' && document.getElementById('subs')?.classList.contains('show')))
  if (talking) { ui.prompt(null, 'Space'); return }
  const p = G.player; let best = null, bd = 1e9, bestTalk = null, btd = 1e9
  if (p.canMove && p.mode !== 'ride') {
    const aim = _va; G.camera.getWorldDirection(aim); aim.y = 0
    if (aim.lengthSq() < 1e-6) aim.set(Math.sin(p.yaw), 0, Math.cos(p.yaw)); else aim.normalize()
    for (const it of G.interacts) {
      if (it.enabled && !it.enabled()) continue
      // An ambient chat station must never steal E from a story interaction
      // at the same NPC (the story beat can be narrower/locked to a moment).
      if (it.ambient && G.interacts.some(o => !o.ambient && !o.aux && Math.hypot(o.pos.x - it.pos.x, o.pos.z - it.pos.z) < 2)) continue
      const dx = it.pos.x - p.pos.x, dz = it.pos.z - p.pos.z, d = Math.hypot(dx, dz)
      if (d > it.r) continue
      // Crosshair-first selection: what you are actually looking at wins over
      // something merely closer to the player's feet.
      const facing = (dx * aim.x + dz * aim.z) / (d || 1)
      if (facing < 0.25 && d > 1.1) continue
      const score = d - facing * 2.5
      if (it.talk) { if (score < btd) { btd = score; bestTalk = it } }
      else if (score < bd) { bd = score; best = it }
    }
  }
  G.cur = best || bestTalk
  let tb = null, fa = null
  if (!best && !bestTalk && p.canMove && p.mode !== 'ride' && !G.pit) { tb = items.near(G); if (tb && !items.label(G, tb)) tb = null }
  if (!best && !bestTalk && !tb && p.canMove && p.mode !== 'ride' && !G.pit) fa = fire.near(G)
  const board = !best && !bestTalk && !tb && !fa && G.scooter && p.canMove && p.mode !== 'ride' && !p.push && !G.pit && G.canBoard() && Math.hypot(G.scooter.chassis.position.x - p.pos.x, G.scooter.chassis.position.z - p.pos.z) < 2.6
  if (best) { ui.prompt(best.label, best.key === 'E' ? 'E' : best.key) }
  else if (bestTalk) ui.prompt(bestTalk.label, 'T')
  else if (tb) ui.prompt(items.label(G, tb), items.isReturn(G, tb) ? '⇧E' : 'E')
  else if (fa) ui.prompt(fire.label(G, fa), 'E')
  else if (board) ui.prompt('B — bike par baitho · G — dhakelo · Shift+B — helmet', 'B')
  else if (G.scooter && p.canMove && p.mode !== 'ride' && !p.push && !G.pit && !G.keyBusy && !G.camOverride && Math.hypot(G.scooter.chassis.position.x - p.pos.x, G.scooter.chassis.position.z - p.pos.z) < 2.8) {
    const why = G.boardBlock()
    if (why && (!G._bikeRoT || performance.now() - G._bikeRoT > 5000)) { G._bikeRoT = performance.now(); ui.reason(why) }
  }
  else if (G.scooter && p.canMove && p.mode !== 'ride' && p.push && !G.pit) ui.prompt('B — bike par baitho · G — handlebar chhodo', 'B')
  else if (p.mode === 'ride') ui.prompt((G.rideHint ? G.rideHint + '  ·  ' : '') + 'E — engine · B — utro', 'B')
  else ui.prompt(null, 'E')
  // Taking an item: plain E. Putting it back: Shift+E (never a stray E).
  if (tb && input.hit('KeyE')) {
    const back = items.isReturn(G, tb)
    if (back && input.down('Shift')) items.use(G, tb)
    else if (!back) items.use(G, tb)
  }
  if (fa && input.hit('KeyE')) fire.use(G, fa)
  const useIt = (it) => { audio.click(); if (it.once) { const i = G.interacts.indexOf(it); if (i >= 0) G.interacts.splice(i, 1) } if (it.onUse) it.onUse(); if (it.res) it.res() }
  if (best && (input.hit('KeyE') || (input.hit('KeyB') && nearScooter(best.pos)))) useIt(best)
  // E is the primary interact/talk key; T stays as an alias for talking.
  if (bestTalk && (input.hit('KeyE') && !best || input.hit('KeyT'))) useIt(bestTalk)
}

function updateCameraBase(dt) {
  // helmet narrows peripheral vision; the dropped visor narrows it further
  setOpacity('helmetvision', G.hasHelmet ? (G.visorDown ? '0.6' : '0.35') : '0')
  setClass('helmetvision', 'visor-down', !!(G.hasHelmet && G.visorDown))
  setOpacity('helmetbrow', G.hasHelmet ? (G.visorDown ? '0.18' : '0.95') : '0') // the shield replaces the shell rim when lowered
  setClass('visor', 'down', !!(G.hasHelmet && G.visorDown))
  if (!G.player || G.player.mode !== 'ride' || G.camOverride) setOpacity('speedfx', '0')
  const p = G.player, cam = G.camera
  const followCam = G.camOverride || G._ambientCam
  if (followCam) { const o = followCam; if (o.snap) cam.position.copy(o.pos); else cam.position.lerp(o.pos, Math.min(1, dt * 4)); cam.lookAt(o.look); cam.fov = lerp(cam.fov, o.fov || 62, 0.1); cam.updateProjectionMatrix(); return }
  // Ease the eye-line across mount/dismount so the camera does not jump between
  // the walking view and the lower saddle view in a single frame.
  const eyeBlend = (tx, ty, tz) => {
    const b = G._camBlend
    if (!b || b.t <= 0) { cam.position.set(tx, ty, tz); return }
    b.t = Math.max(0, b.t - dt)
    const k = 1 - b.t / b.dur
    cam.position.set(lerp(b.from.x, tx, k), lerp(b.from.y, ty, k), lerp(b.from.z, tz, k))
    if (!b.t) G._camBlend = null
  }
  let ex, ey, ez, yaw = p.yaw, pitch = p.pitch, roll = 0
  if (p.mode === 'ride' && G.scooter) {
    const sc = G.scooter, v = _va; sc.eye.getWorldPosition(v)
    const q = _vq; sc.eye.getWorldQuaternion(q); const e = _ve.setFromQuaternion(q, 'YXZ')
    // Wind streaks should only appear at real speed. The old mapping started
    // at walking pace and made the view look blurred from the start.
    const fast = clamp((Math.abs(sc.speed) - 7) / 12, 0, 1)
    const wind = G.visorDown ? 0.35 : 1
    const bump = Math.sin(performance.now() * 0.021) * 0.004 * fast * wind
    setOpacity('speedfx', +(fast * 0.55 * wind).toFixed(3))
    p.rideYaw = e.y; p.yaw = e.y // heading stays the bike's; look is camera-only
    cam.rotation.order = 'YXZ'; eyeBlend(v.x, v.y + bump, v.z)
    cam.rotation.set(clamp(p.ridePitch || 0, -1.15, 0.7), e.y + (p.lookOff || 0) + Math.PI, -sc.lean * 0.5)
    // Shake is felt on the bike too (impacts, horror beats, story cues).
    const sh = G.shake; G.shake = Math.max(0, G.shake - dt * 1.2)
    if (sh > 0.001) { cam.rotation.x += (Math.random() - 0.5) * sh * 0.02; cam.rotation.y += (Math.random() - 0.5) * sh * 0.02; cam.position.y += (Math.random() - 0.5) * sh * 0.05 }
    { const px = sc.chassis.position.x, pz = sc.chassis.position.z; p.pos.set(px, G.level && G.level.groundY ? G.level.groundY(px, pz) : 0, pz) }
    const helmFov = G.hasHelmet ? (G.visorDown ? -9 : -5) : 0
    cam.fov = lerp(cam.fov, ((G.cfg.fov || 70) + helmFov + fast * (G.visorDown ? 5 : 10)) * horror.fovFactor(), 0.05); cam.updateProjectionMatrix(); return
  }
  const eye = p.eyeH - p.crouch * 0.75 - p.headDip - (G._sit ? 0.42 : 0)
  const bob = Math.sin(p.bobT) * 0.035 * (1 - p.crouch * 0.4) * (1 + p.tired * 0.4), sway = Math.cos(p.bobT * 0.5) * 0.02
  ex = p.pos.x; ez = p.pos.z; ey = p.pos.y + eye + bob
  const sh = G.shake; G.shake = Math.max(0, G.shake - dt * 1.2)
  eyeBlend(ex + Math.cos(p.yaw) * sway, ey + (Math.random() - 0.5) * sh * 0.05, ez - Math.sin(p.yaw) * sway)
  cam.rotation.order = 'YXZ'; cam.rotation.set(p.pitch + (Math.random() - 0.5) * sh * 0.02, p.yaw + Math.PI + (Math.random() - 0.5) * sh * 0.02, p.roll + Math.sin(p.bobT * 0.5) * 0.004 * (1 + p.tired))
  const helmFov = G.hasHelmet ? (G.visorDown ? -9 : -5) : 0
  cam.fov = lerp(cam.fov, ((G.cfg.fov || 70) + helmFov - p.crouch * 4 + (input.down('Shift') && p.vel > 2.5 ? 4 : 0)) * horror.fovFactor(), 0.08); cam.updateProjectionMatrix()
}

G.tpp = false
G.toggleCam = function () { G.tpp = !G.tpp; audio.click(); ui.toast(G.tpp ? 'Teesra view (TPP) · X se wapas' : 'Pehla view (FPP)', 1.6) }
// Sitting on a bench/chair lowers the eye line and poses the third-person body.
G.sit = function (on) { G._sit = !!on; G.bodyPose = on ? 'sit' : null }
// cinematic scene transitions: a crane move instead of a fade to black
G.cine = { k: 0, target: 0, rate: 1 }
G.cineSet = (k) => { G.cine.k = k; G.cine.target = k }
G.cineTo = (target, sec = 1.4) => { G.cine.target = target; G.cine.rate = 1 / Math.max(0.2, sec) }
function updateCamera(dt) {
  updateCameraBase(dt)
  const p = G.player, cam = G.camera, c = G.cine
  vm.update(dt); body.update(dt)
  if (G.camOverride || G._ambientCam) return
  if (G.tpp) {
    const dir = _va; cam.getWorldDirection(dir)
    const right = _vb.crossVectors(dir, _up).normalize(), ride = p.mode === 'ride'
    const L = G.level, indoor = L && L.isIndoors ? L.isIndoors(p.pos.x, p.pos.z) > 0.5 : false
    cam.position.addScaledVector(dir, -(ride ? 3.2 : indoor ? 1.5 : 2.5)).addScaledVector(right, 0.45); cam.position.y += 0.2
    if (!ride && L) { const q = { x: cam.position.x, z: cam.position.z }; L.walk.resolve(q, 0.25); cam.position.x = q.x; cam.position.z = q.z }
    if (cam.position.y < 0.15) cam.position.y = 0.15
  }
  if (c.k !== c.target) { const d = c.rate * dt; c.k = c.k < c.target ? Math.min(c.target, c.k + d) : Math.max(c.target, c.k - d) }
  if (c.k > 0.001) {
    const e = c.k * c.k * (3 - 2 * c.k), dir = _vc; cam.getWorldDirection(dir); dir.y = 0; dir.normalize()
    cam.position.addScaledVector(dir, -6.5 * e); cam.position.y += 7 * e
    cam.rotation.x -= 0.5 * e; cam.rotation.z += 0.06 * e
  }
}

function updateAudioState(dt) {
  const p = G.player, S = audio.st, env = G.env, L = G.level
  // Camera torch is the PHONE light. On the bike the headlight is already a
  // real SpotLight attached to the bike; driving both at once blows out the
  // tank and handlebars. Keep the phone torch off while riding so only the
  // bike's headlight lights the road ahead.
  const phoneTorch = !G.onBike() && !!G.torchOn
  const tl = G.torch; tl.intensity = damp(tl.intensity, phoneTorch ? 42 * G.torchPow : 0, 18, dt); G.torchFill.intensity = tl.intensity * 0.025
  G.torchTarget.position.x = damp(G.torchTarget.position.x, 0, 4, dt)
  // env -> audio
  const indoor = L.isIndoors ? L.isIndoors(p.pos.x, p.pos.z) : 0
  G.env.indoors = indoor > 0.9; S.indoors = indoor
  S.rain = env.rainAmt; S.tin = indoor > 0.5 && env.rainAmt > 0.1 && L.tinRoof ? env.rainAmt : 0
  S.wind = env.windV; S.gust = 0
  const now = env.name, night = ['night', 'storm', 'rain', 'drizzle', 'deep', 'still', 'predawn'].includes(now)
  audio.setScene(now) // adaptive score follows the scene mood
  if (document.body.dataset.mood !== now) document.body.dataset.mood = now // UI theme follows the scene
  S.insects = (now === 'dusk' || now === 'night' || now === 'drizzle' || now === 'predawn') && env.rainAmt < 0.5 ? 1 : (now === 'evening' ? 0.4 : 0)
  S.birds = (now === 'day' || now === 'homeDay' || now === 'evening' || now === 'dawn') ? 0.7 : 0
  S.frogs = env.rainAmt > 0.15 || now === 'drizzle' ? 0.5 : 0
  S.bamboo = L.bambooNear ? clamp(1 - L.bambooNear(p.pos.x, p.pos.z) / 25, 0, 1) : 0
  if (L.ambient) L.ambient(S, p)
  if (L.tickAudio) L.tickAudio(dt)
  const f = _va; G.camera.getWorldDirection(f)
  audio.update(dt, G.camera.position, f, _up)
  // clock label visible only when allowed
}

// Debug handle for tests / the opt-in dev harness. Not exposed in normal play,
// and never in a production build: the build-time flag must be on as well, so
// appending ?dev=1 to a shipped game does not grant a canvas/state handle.
const devHooks = (import.meta.env.DEV || import.meta.env.VITE_TLWO_AGENT === '1') &&
  new URLSearchParams(location.search).has('dev')
if (devHooks) {
  window.__G = G
  // Play any level's "spot" cinematic without walking up to the prop. Also the
  // way the headless screenshot harness frames a stop for visual review.
  const dev = /** @type {any} */ (G)
  /** @param {string} key */
  dev.playSpot = (key) => import('./core/cine.js').then(m => m.playSpotKey(G, G.level, key))
  /** @param {boolean} on @param {string} [tag] */
  dev.spotBars = (on, tag) => import('./core/cine.js').then(m => m.cineBars(on, tag))
}
// Live human skin / outfit editor API (also usable from browser console)
G.editSkin = (charKey = 'nishan', patch = {}) => setCustomSkin(charKey, patch)
G.resetSkin = (charKey = null) => clearCustomSkin(charKey)
G.getSkin = (charKey = 'nishan') => getCustomSkin(charKey)
G.listSkins = () => listCustomSkins()

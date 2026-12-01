// Swappable, graphics-tiered model slots. Each slot ("bike", "car", "truck", "sofa", "table") has a
// low / med / high GLB in public/models/ (made by tools/models/convert.js, or your own: forward = +Z,
// metres, origin at the bottom centre). Low graphics loads the cheapest variant; High/Ultra the finest.
// If a slot, tier or file is missing or fails to load, the PROCEDURAL model is used instead, so a bad
// file can never break the game.
//
// Switches: public/models/manifest.json  { slots: { bike: { file, enabled, variants } } }
//           ?models=off  (URL)  |  localStorage tlwo_models = "off"
// Variants: make(slot, { color, tier }) recolours the `paint` part; other parts keep their role material.
//           G.setGfx() calls setTier() + refresh(), so geometry swaps live without a level rebuild.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { markShared, markSharedTree } from '../core/resources.js'
import { MODEL_TIERS, modelTier } from '../core/quality.js'
import { sanitizeClips } from './clipSanitize.js'
import { retargetClips } from './retarget.js'

const state = { loaded: new Map(), animated: new Map(), animatedTiers: new Map(), clipCache: new Map(), pending: new Map(), mixers: [], manifest: null, promise: null, off: false, errors: [], tier: 'med' }

// Cast GLB clips were copied from a Mixamo source skeleton whose rest bones
// differ from the Chxx skeletons — applying them raw twists the limbs into a
// spaghetti pose. Retarget once per clip set against the baked source rest
// table, then every body/tier can play the corrected clips.
const clipKey = (n) => String(n || '')
  .replace(/_Armature_GLTF_created_0(\.\d+)?$/, '')
  .replace(/_Armature(\.\d+)?$/, '')
  .replace(/\.\d+$/, '')
  .replace(/_GLTF_created_0$/, '')

function normalizeClips(clips) {
  if (!clips || !clips.length) return clips
  sanitizeClips(clips)
  for (const c of clips) c.name = clipKey(c.name)
  return clips
}

let restTable = null
async function humanClips(def, gltf, slot = '') {
  let clips = def.clips && def.clips !== (def.file || '') ? state.clipCache.get(def.clips) : null
  if (!clips) {
    clips = (await fetchGLB(loaderSingleton(), def.clips || def.file)).animations || []
    if (def.clips) state.clipCache.set(def.clips, clips)
  }
  if (!clips.length) clips = gltf.animations || []
  return normalizeClips(clips)
}
let _loader = null
const loaderSingleton = () => (_loader || (_loader = new GLTFLoader()))

// Load one GLB from the manifest (shared by static and animated paths).
async function fetchGLB(loader, file) {
  const r = await fetch('./models/' + file)
  if (!r.ok) throw new Error('HTTP ' + r.status)
  const buf = await r.arrayBuffer()
  return new Promise((res, rej) => loader.parse(buf, '', res, rej))
}

// Human slots keep one clean animation set from the canonical `clips` file and
// swap only the skinned scene between tiers. Optimised low/med variants have
// identical bone names but duplicated or missing clips, so clips always come
// from the canonical file and are bound by name to whichever tier is active.
async function loadHumanTier(loader, slot, def, tier) {
  const variants = def.variants || {}
  const file = variants[tier]?.file || def.file
  if (!file) return null
  const gltf = await fetchGLB(loader, file)
  const clips = await humanClips(def, gltf, slot)
  return { scene: gltf.scene, animations: clips, size: def.size || null }
}
const roleMats = new Map(), paintMats = new Map()

// Flat, cheap materials for the classic role-named GLBs. `paint` is the
// colour-variant part (body paint, dress, skin ...). For modern textured assets
// (helmet, guitar, cigarette) the material name is a UUID, so preserve the
// source maps instead of flattening them to a single colour.
function roleMaterial(role, src) {
  // Textured / non-role materials: clone the original so maps survive. Cache by
  // the source material identity so instances still share GPU resources.
  if (src && (src.map || src.normalMap || !/^(dark|paint|cloth|skin|wood|metal|glass|tire|chrome|rubber|light|hide|fur|ceramic|steel)$/i.test(role))) {
    if (!src.userData._sharedClone) {
      const c = markShared(src.clone())
      src.userData._sharedClone = c
    }
    return src.userData._sharedClone
  }
  let m = roleMats.get(role)
  if (!m) { m = markShared(new THREE.MeshStandardMaterial({ color: src.color.clone(), roughness: src.roughness, metalness: src.metalness })); roleMats.set(role, m) }
  return m
}
function paintMaterial(color, src) {
  const key = String(new THREE.Color(color).getHexString())
  let m = paintMats.get(key)
  if (!m) { m = markShared(new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: src ? src.roughness : 0.4, metalness: src ? src.metalness : 0.3 })); paintMats.set(key, m) }
  return m
}

function switchedOff() {
  try { if (new URLSearchParams(location.search).get('models') === 'off') return true } catch (e) {}
  try { if (localStorage.getItem('tlwo_models') === 'off') return true } catch (e) {}
  return false
}

function groupFrom(slot, parts, size, color) {
  const g = new THREE.Group(); g.name = 'model:' + slot
  for (const p of parts) {
    const mat = p.role === 'paint' && color ? paintMaterial(color, p.src) : roleMaterial(p.role, p.src)
    const m = new THREE.Mesh(p.geometry, mat); m.castShadow = true; m.receiveShadow = true; m.userData.role = p.role; g.add(m)
  }
  // Some source GLBs are authored around their centre, so they spawn half below
  // the floor and physics then flips them upward. Seat every static model on y=0.
  const box = new THREE.Box3().setFromObject(g)
  if (Number.isFinite(box.min.y) && box.min.y < -0.02) g.position.y -= box.min.y
  g.userData.modelSlot = slot; g.userData.modelSize = size
  return g
}

export const assets = {
  state,
  // Load the manifest and every enabled slot/tier once. Never throws; failures are recorded in state.errors.
  preload() {
    if (state.promise) return state.promise
    state.off = switchedOff()
    state.promise = (async () => {
      if (state.off) return
      let man
      try { const r = await fetch('./models/manifest.json'); if (!r.ok) return; man = await r.json() } catch (e) { return }
      state.manifest = man
      const loader = new GLTFLoader()
      await Promise.all(Object.entries(man.slots || {}).map(async ([slot, def]) => {
        if (!def || def.enabled === false) return
        // Cast GLBs are large and mutually exclusive. Load only the generic
        // human up front; specific bodies are fetched on demand (ensureAnimated).
        if (slot.startsWith('cast_') || slot.startsWith('char_')) return
        // Old manifests have a single `file`; treat it as every tier. New ones
        // list `variants`. Missing tiers simply fall back to the next best one.
        const allFiles = def.variants && Object.keys(def.variants).length
          ? def.variants
          : Object.fromEntries(MODEL_TIERS.map(t => [t, { file: def.file }]))
        // Only one tier per slot: loading low+med+high triples GPU/RAM usage
        // for byte-identical rigged files. Keep the best available tier.
        const files = {}
        const pick = MODEL_TIERS.slice().reverse().find(t => allFiles[t]) || Object.keys(allFiles)[0]
        if (pick) files[pick] = allFiles[pick]
        const tiers = {}
        await Promise.all(Object.entries(files).map(async ([tier, v]) => {
          if (!MODEL_TIERS.includes(tier) || !v || !v.file) return
          try {
            const r = await fetch('./models/' + v.file); if (!r.ok) throw new Error('HTTP ' + r.status)
            const buf = await r.arrayBuffer()
            const gltf = await new Promise((res, rej) => loader.parse(buf, '', res, rej))
            // A rigged/animated GLB (e.g. a future bikeRigged.glb) must keep its
            // skeleton and clips: the static role-mesh path below would bake it.
            let skinned = false, rigged = false
            gltf.scene.traverse(o => {
              if (o.isSkinnedMesh || o.isBone) skinned = true
              // Articulated vehicle rigs use named Object3D pivots, not bones.
              // Keep their hierarchy intact instead of baking them into flat meshes.
              if (o.name === 'BikeRoot' || o.name === 'FrontFork') rigged = true
            })
            if (skinned || rigged || (gltf.animations && gltf.animations.length)) {
              const clips = normalizeClips(gltf.animations || [])
              // This scene is reused by every skeletonClone(); its geometries,
              // materials, maps and skeleton are shared, so protect them from
              // any one clone's disposeTree().
              markSharedTree(gltf.scene)
              state.animated.set(slot, { scene: gltf.scene, animations: clips, size: v.size || def.size || null })
              return
            }
            const root = gltf.scene.children[0] || gltf.scene
            const parts = []
            // Static GLBs are instanced via groupFrom(); their geometries and
            // source materials (with maps) are shared across every instance.
            markSharedTree(root)
            root.traverse(o => {
              if (!o.isMesh) return
              const role = (Array.isArray(o.material) ? o.material[0] : o.material).name || 'dark'
              parts.push({ geometry: o.geometry, role, src: Array.isArray(o.material) ? o.material[0] : o.material })
            })
            if (parts.length) tiers[tier] = { parts, size: v.size || def.size || null }
          } catch (e) { state.errors.push(`${slot}/${tier}: ${e.message}`); console.warn(`model slot "${slot}" (${tier}) not loaded, using the fallback:`, e.message) }
        }))
        if (Object.keys(tiers).length) state.loaded.set(slot, { tiers, size: def.size || null })
      }))
      // Preload core cast bodies from models/human/characters so protagonists,
      // generic men, and generic women are immediately available; remaining cast
      // bodies lazy-load on demand via ensureAnimated().
      await Promise.all(['cast_Ch42', 'cast_Ch12', 'cast_Ch06', 'cast_Ch02', 'cast_Ch22'].map(s => assets.ensureAnimated(s)))
    })()
    return state.promise
  },
  has(slot) { return !state.off && state.loaded.has(slot) },
  // Rigged GLBs keep their skeleton + animation clips (skinned models must not
  // go through the static role-mesh path). Instances are SkeletonUtils clones.
  hasAnimated(slot) { return !state.off && state.animated.has(slot) },
  // Load a large cast GLB only when a character actually spawns. The active
  // graphics tier selects which variant supplies the skinned scene; animation
  // clips always come from the canonical (`clips`) file so every tier animates.
  async ensureAnimated(slot) {
    if (state.off || state.animated.has(slot)) return state.animated.has(slot)
    const def = state.manifest?.slots?.[slot]
    if (!def || def.enabled === false) return false
    // Dedupe concurrent spawns: a crowd spawning in one frame must fetch/parse
    // each cast GLB once, not once per actor (big RAM/parse cost on mobile).
    if (state.pending.has(slot)) return state.pending.get(slot)
    const p = (async () => {
      try {
        const loader = new GLTFLoader()
        const tiers = state.animatedTiers.get(slot) || {}
        const active = tiers[state.tier] || await loadHumanTier(loader, slot, def, state.tier)
        if (!active) return false
        tiers[state.tier] = active
        state.animatedTiers.set(slot, tiers)
        state.animated.set(slot, active)
        return true
      } catch (e) { state.errors.push(`${slot}: ${e.message}`); return false }
      finally { state.pending.delete(slot) }
    })()
    state.pending.set(slot, p)
    return p
  },
  // Switch every human — including already-spawned rigs — to a new graphics
  // tier. Reuses cached variants; live rigs rebind in place via the hook set by
  // glbHuman.js, so their skeleton, mixer, LOD and attached props survive.
  setAnimatedTier(tier) {
    if (state.off || !MODEL_TIERS.includes(tier) || tier === state.tier) return false
    let changed = false
    for (const [slot, tiers] of state.animatedTiers) {
      const next = tiers[tier]
      if (next && next !== state.animated.get(slot)) { state.animated.set(slot, next); changed = true }
    }
    state.tier = tier
    if (changed && typeof this.onAnimatedTierChange === 'function') this.onAnimatedTierChange()
    return changed
  },
  makeAnimated(slot, o = {}) {
    const def = state.animated.get(slot); if (!def) return null
    // Synthesise a proper standing idle from walk's first frame and fit head
    // height — the same step glbHuman.prepare() does for every live actor.
    // Without this, cast GLB idles baked at mid-stride look like spaghetti in
    // the model viewer and any direct makeAnimated() caller.
    if (typeof this.onPrepareDef === 'function') this.onPrepareDef(def)
    const root = skeletonClone(def.scene)
    const mixer = new THREE.AnimationMixer(root)
    sanitizeClips(def.animations)
    // Start ONE action only. Playing every clip at once twists a skeleton into
    // a mangled pose; callers that need another clip select it on the mixer.
    const picked = o.action ? def.animations.find(c => c.name === o.action)
      : (def.animations.find(c => c.name === 'idle') || def.animations[0])
    if (picked) mixer.clipAction(picked).play()
    const bones = {}, parts = {}
    root.traverse(o => {
      if (o.isBone) bones[o.name] = o
      else if (o.isMesh && o.name) parts[o.name.replace(/_\d+$/, '')] = o
    })
    const handle = { root, mixer, bones, parts, size: def.size }
    state.mixers.push(handle)
    return handle
  },
  // Stop and forget a one-off mixer (humanModel guests, model previews). The
  // global list otherwise grew for the whole session and kept stepping mixers
  // for disposed levels.
  release(handle) {
    if (!handle) return
    const i = state.mixers.indexOf(handle)
    if (i >= 0) state.mixers.splice(i, 1)
    try { handle.mixer.stopAllAction() } catch (e) {}
    // Detach the mixer from the cloned root so cached clip actions/bindings for
    // this instance are collectable; otherwise they linger until the mixer is GC'd.
    try { handle.root && handle.mixer.uncacheRoot(handle.root) } catch (e) {}
    handle._released = true
  },
  update(dt) {
    if (state.off) return
    for (const m of state.mixers) m.mixer.update(dt)
    // Baked animal meshes have no rig; step their cheap whole-body idle sway.
    if (typeof this.onAnimalIdle === 'function') this.onAnimalIdle(performance.now() * 0.001)
  },
  setTier(tier) {
    const t = MODEL_TIERS.includes(tier) ? tier : 'high'
    if (t === state.tier) return false
    // setAnimatedTier swaps the active variants, updates state.tier and calls
    // the live-rig hook (installed by glbHuman.js) in one place.
    this.setAnimatedTier(t)
    return true
  },
  // Eagerly cache every tier variant for a slot so a later graphics change is
  // instant and offline (no network on the frame the user switches quality).
  async preloadHumanTiers(slot) {
    if (state.off) return
    const def = state.manifest?.slots?.[slot]
    if (!def || def.enabled === false) return
    const tiers = state.animatedTiers.get(slot) || {}
    const loader = new GLTFLoader()
    await Promise.all(MODEL_TIERS.map(async tier => {
      if (tiers[tier]) return
      try { tiers[tier] = await loadHumanTier(loader, slot, def, tier) }
      catch (e) { state.errors.push(`${slot}/${tier}: ${e.message}`) }
    }))
    state.animatedTiers.set(slot, tiers)
    if (tiers[state.tier] && !state.animated.has(slot)) state.animated.set(slot, tiers[state.tier])
  },
  tierFor(preset) { return modelTier(preset) },
  // A fresh Group per call (geometry and materials are shared, so many instances are nearly free).
  make(slot, o = {}) {
    const def = state.loaded.get(slot); if (!def) return null
    const want = o.tier || state.tier
    const t = def.tiers[want] ? want : MODEL_TIERS.find(x => def.tiers[x])
    if (!t) return null
    return groupFrom(slot, def.tiers[t].parts, def.tiers[t].size || def.size, o.color)
  },
  // Swap the geometry of every live model instance after a graphics change.
  // Materials/roles are identical across tiers, so only geometry changes (no
  // shader recompile). Groups already merged into a level's static batch have
  // no meshes of their own and keep their tier until the next level build.
  refresh(root) {
    if (!root || state.off) return 0
    let n = 0
    root.traverse(o => {
      const slot = o.userData && o.userData.modelSlot
      if (!slot) return
      const def = state.loaded.get(slot); if (!def) return
      const t = def.tiers[state.tier] ? state.tier : MODEL_TIERS.find(x => def.tiers[x])
      if (!t) return
      const parts = def.tiers[t].parts
      const meshes = o.children.filter(c => c.isMesh)
      if (!meshes.length || meshes.length !== parts.length) return
      for (let i = 0; i < meshes.length; i++) meshes[i].geometry = parts[i].geometry
      o.userData.modelTier = t
      n++
    })
    return n
  }
}

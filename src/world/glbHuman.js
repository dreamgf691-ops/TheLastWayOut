// Animated 3D human for every person in the world.
//
// Wraps a cloned human GLB in the same small API the old procedural rig exposed
// (root / head / setPose / update / hold / lookX / lookY / lod ...), so actors,
// the player body, traffic riders and the character preview all use the real
// skinned model without changing their call sites. Falls back to null before
// the GLB is loaded (callers keep their own procedural fallback).
//
// No mannequin body is ever used: every person draws from the UV-textured male
// Mixamo body (HumanSkin / HumanCloth maps) preloaded by assets.js. All clips
// are authored on that same skeleton, so play back requires no retargeting.
import * as THREE from 'three'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { assets } from './assets.js'
import { OUTFITS } from './people.js'
import { markShared } from '../core/resources.js'
import { clamp, damp } from '../core/util.js'
import { sanitizeClips } from './clipSanitize.js'

// Every pose used by actors/story must resolve to one of the 15 Mixamo clips
// on the cast ChXX models. Nothing here may name a clip that is not in that set, or the
// character silently falls back to idle and loses its gesture.
export const POSE_CLIP = {
  stand: 'idle', idle: 'idle', walk: 'walk', run: 'run',
  talk: 'talk', point: 'angry', rub: 'idle', wrench: 'crouch_walk',
  photo: 'idle', sit: 'sit_laugh', sit_eat: 'sit_laugh', sit_drink: 'sit_laugh',
  // Hand-to-mouth beats reuse the Mixamo drink clip; the goodbye wave uses the
  // stand-up clip (the nearest arm-raise in the shipped set).
  sip: 'drink', eat: 'drink', wave: 'stand_up', pillion: 'sit_laugh',
  fallen: 'fall', fall: 'fall', push: 'wrench', crouch_to_stand: 'crouch_to_stand',
  strike: 'angry', crouch: 'crouch_walk', legpush: 'crouch_walk', steer: 'idle',
  hands_up: 'stand_up', fall: 'fall', trip: 'trip', drink: 'drink',
  dance: 'dance_silly', dance_silly: 'dance_silly', dance_hiphop: 'dance_hiphop',
  // Distinct ambient gesture lines for crowd / companion variety.
  idle1: 'idle', idle2: 'talk', idle3: 'dance_silly', idle4: 'drink', idle5: 'stand_up',
  argue: 'angry'
}
// Five distinct Mixamo talking clips. NPCs cycle through them so a crowd does
// not mime the exact same gestures in lockstep.
const TALK_VARIANTS = ['talk', 'talk1', 'talk2', 'talk3', 'talk4', 'talk5']
// All human bodies come exclusively from models/human/characters (Ch01..Ch42),
// built with their embedded textures and 15 rigged Mixamo animation clips.
const MAN = 'cast_Ch06'
export const CAST_MODEL = {
  nishan: 'cast_Ch42', nishant: 'cast_Ch12',
  manish: 'cast_Ch23', nikhil: 'cast_Ch12', suraj: 'cast_Ch06', abhishek: 'cast_Ch31',
  adarsh: 'cast_Ch08', aditya: 'cast_Ch20', karan: 'cast_Ch31', daksh: 'cast_Ch21', harsh: 'cast_Ch23',
  chaiwala: 'cast_Ch01', chacha: 'cast_Ch01', uncle: 'cast_Ch23', father: 'cast_Ch08',
  police: 'cast_Ch08', shopkeeper: 'cast_Ch31', neighbor: 'cast_Ch20', farmer: 'cast_Ch01',
  arunab: 'cast_Ch21', aman: 'cast_Ch20', rohan: 'cast_Ch21', stranger: 'cast_Ch06', kid: 'cast_Ch21',
  akash: 'cast_Ch12', sagar: 'cast_Ch20', ramesh: 'cast_Ch08', suresh: 'cast_Ch31', rahul: 'cast_Ch21'
}
export const FEMALE_MODEL = {
  mummy: 'cast_Ch07', mother: 'cast_Ch07', aunty: 'cast_Ch26', daughter: 'cast_Ch22', sister: 'cast_Ch02'
}
const GENERIC_MALE = ['cast_Ch06', 'cast_Ch12', 'cast_Ch01', 'cast_Ch08', 'cast_Ch20', 'cast_Ch21', 'cast_Ch23', 'cast_Ch31', 'cast_Ch42']
const GENERIC_FEMALE = ['cast_Ch02', 'cast_Ch22', 'cast_Ch07', 'cast_Ch26']
let spawnCount = 0
const hashStr = (t) => { let h = 7; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return Math.abs(h) }
function template(key, female = false) {
  const k = String(key || '').toLowerCase()
  let slot = FEMALE_MODEL[k] || CAST_MODEL[k]
  if (!slot || !assets.state.animated.has(slot)) {
    const pool = female ? GENERIC_FEMALE : GENERIC_MALE
    slot = pool[(k ? hashStr(k) : spawnCount++) % pool.length]
    if (!assets.state.animated.has(slot)) {
      slot = pool.find(x => assets.state.animated.has(x))
        || [...GENERIC_MALE, ...GENERIC_FEMALE].find(x => assets.state.animated.has(x))
        || null
    }
  }
  const d = slot && assets.state.animated.get(slot)
  if (!d || !d.scene) return null
  prepare(d)
  return { def: d, slot }
}

// Live-rig registry for in-place graphics-tier swaps. Rigs keep their root,
// skeleton, mixer/actions, LOD registration and attached props — only mesh
// geometry + material change, so no references into the actor graph break.
const liveHumans = new Set()
export function refreshHumanTiers() {
  for (const rig of liveHumans) {
    // Detached roots belong to disposed actors / rebuilt previews — drop them
    // so the registry does not grow across level loads.
    if (!rig.root || !rig.root.parent) { liveHumans.delete(rig); continue }
    try { rig._retier() } catch (e) { console.warn('human tier swap failed:', e.message) }
  }
}
// Hooked once from assets.setAnimatedTier() so no reverse import is needed.
assets.onAnimatedTierChange = refreshHumanTiers
// Hooked from assets.makeAnimated() so cast GLB idles are synthesised from
// walk's first frame before any direct viewer or build.js caller plays them.
// Without this, mid-stride idles look like spaghetti in the model viewer.
assets.onPrepareDef = prepare

// Replace a rig's mesh geometry/material from another tier of the same slot.
// Skeletons across tiers are byte-identical (same bone names + order), so the
// existing SkinnedMesh objects, their Skeleton binding and the running mixer
// stay valid. Meshes the low tier drops (teeth, corneas, lashes …) are hidden
// rather than removed, so showing them again is a one-line visibility flip.
function retierMeshes(root, meshes, targetScene, o) {
  const src = new Map()
  targetScene.traverse(n => { if (n.isMesh && n.name && !src.has(n.name)) src.set(n.name, n) })
  for (const m of meshes) {
    const next = src.get(m.name)
    if (!next || !next.geometry) { m.visible = false; continue }
    m.geometry = next.geometry
    markShared(m.geometry)
    const mat = next.material.clone()
    if (!o.named) tint(mat, o, mat.name || '')
    m.material = mat
    m.visible = true
  }
}

// Bone names differ per model:
//   Chxx:       "mixamorig12:Head", "mixamorig12:LeftHand"
//   indian_man: "Default_CC_Base_Head_Default_038", "Default_CC_Base_L_Hand_Default_055"
//   female:     "Head_08", "LeftHand_017"
// Reduce every scheme to one canonical key before aliasing.
const boneKey = (n) => String(n)
  .replace(/^mixamorig\d*:?/, '')
  .replace(/^(Default_)?CC_Base_/, '')
  .replace(/^Avatar/, '')
  .replace(/_Default_?\d*$/, '')
  .replace(/_[A-Za-z]+_\d+$/, (m) => m.replace(/_\d+$/, ''))
  .replace(/_?\d+$/, '')
const ALIAS = {
  Hips: ['Hips', 'Hip', 'Pelvis'],
  Head: ['Head', 'HeadTop'],
  Neck: ['Neck', 'Neck1', 'NeckTwist01'],
  Spine: ['Spine2', 'Spine02', 'Spine1', 'Spine01', 'Spine'],
  RightHand: ['RightHand', 'R_Hand'],
  LeftHand: ['LeftHand', 'L_Hand']
}
function findBones(root) {
  const byKey = {}
  root.traverse(n => {
    if (!n.isBone) return
    const k = boneKey(n.name)
    if (k && !byKey[k]) byKey[k] = n
  })
  const out = {}
  for (const [k, list] of Object.entries(ALIAS)) out[k] = list.map(a => byKey[a]).find(Boolean) || null
  return out
}

// GLTF exporters add suffixes to clip names ("idle_Armature_GLTF_created_0",
// "walk_Armature_GLTF_created_0.001"). Normalise them all to short action names.
const clipKey = (n) => String(n || '')
  .replace(/_Armature_GLTF_created_0(\.\d+)?$/, '')
  .replace(/_Armature(\.\d+)?$/, '')
  .replace(/\.\d+$/, '')
  .replace(/_GLTF_created_0$/, '')

// One-time per template: clean clip names, author a real idle, fit the height.
function prepare(def) {
  if (def.prepared) return
  def.prepared = true
  for (const c of def.animations) c.name = clipKey(c.name)
  sanitizeClips(def.animations)
  // The rebuilt cast clips were retargeted from a source whose first idle frame
  // is a T-pose — playing it left the arms sticking straight out on the
  // character-select screen. Author a calm standing idle from a mid-stride
  // frame of walk (arms down), held gently, and with a small breathing sway.
  const byName = Object.fromEntries(def.animations.map(c => [c.name, c]))
  const walk = byName.walk
  if (walk) {
    const times = [0, 1.7, 3.4]
    const tracks = walk.tracks.filter(t => t.name.endsWith('.quaternion')).map(t => {
      const n = t.getValueSize()
      // Use a mid-clip frame: walk starts from a T-pose but settles into a
      // natural arms-down stride a third of the way through.
      const k = Math.floor(t.values.length / n * 0.35) * n
      const calm = Array.from(t.values.slice(k, k + n))
      const node = boneKey(t.name.split('.')[0])
      const q = new THREE.Quaternion(), d = new THREE.Quaternion()
      let mid = calm
      if (/^(Spine\d*|Spine0\d|Head|Neck\d*)$/.test(node)) {
        const amp = node === 'Head' ? 0.02 : 0.012
        q.fromArray(calm); d.setFromAxisAngle(new THREE.Vector3(1, 0, 0), amp); q.multiply(d); mid = q.toArray()
      }
      return new t.constructor(t.name, times, [...calm, ...mid, ...calm])
    })
    if (tracks.length) {
      def.animations = def.animations.filter(c => c.name !== 'idle').concat(new THREE.AnimationClip('idle', 3.4, tracks))
    }
  } else if (!def.animations.some(c => c.name === 'idle')) {
    def.animations = def.animations.concat(new THREE.AnimationClip('idle', 0, []))
  }
  // The Cast GLBs are already normalised to ~1.72 m tall by the Blender build,
  // so no extra scaling is needed. The old head-bone fit scaled the whole body
  // ~1.43x (a head BONE sits at ~1.3 m, not 1.85 m) — that produced the
  // stretched, spike-limbed mannequin on the character-select screen.
  // Only correct genuinely mis-scaled rigs: use the model's own bounding-box
  // height, and stay near 1 unless the source is far off (e.g. half-scale).
  def.scene.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(def.scene)
  const h = box.max.y - box.min.y
  def.fit = h > 0.5 && (h < 1.2 || h > 2.6) ? 1.72 / h : 1
}

function seatOnGround(root) {
  // Chxx FBX exports carry a large Y offset; drop the visual model so feet rest at 0.
  const box = new THREE.Box3().setFromObject(root)
  if (Number.isFinite(box.min.y)) {
    root.position.y -= box.min.y
    // Some Chxx exports also carry a large Z offset — centre on the origin.
    if (Math.abs(box.min.z) > 0.5) root.position.z -= (box.min.z + box.max.z) / 2
  }
}

// Clothes / skin variation layered over the UV textures. The UV skin map itself
// is never replaced unless explicitly edited via the Skin Editor: a light tint
// nudges tone/cloth so characters read distinctly while sharing the Mixamo UV rig.
const SKIN_MAT = /(^|[_\s])(skin|body|head|arm|leg|joint)([_\s]|$)|skin/i
const CLOTH_MAT = /outfit|shirt|top|cloth|kurta|fabric|pant|jean|bottom|fit_shirt|slim_fit/i
// Roles that present as female: stronger cloth tint (saree colours etc.).
const FEMALE_PRESENTING = /^(daughter|mother|mummy|aunty|sister)$/i

const CUSTOM_SKINS_KEY = 'tlwo_custom_skins_v1'
const _texLoader = new THREE.TextureLoader()
const _skinTexCache = new Map()

function readCustomSkins() {
  try {
    const raw = typeof localStorage !== 'undefined' && localStorage.getItem(CUSTOM_SKINS_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch (e) { return {} }
}
function writeCustomSkins(all) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CUSTOM_SKINS_KEY, JSON.stringify(all))
  } catch (e) {}
}
export function getCustomSkin(key) {
  if (!key) return null
  return readCustomSkins()[String(key).toLowerCase()] || null
}
export function setCustomSkin(key, patch) {
  const k = String(key || 'nishan').toLowerCase()
  const all = readCustomSkins()
  all[k] = { ...(all[k] || {}), ...patch }
  writeCustomSkins(all)
  refreshHumanSkins(k)
  return all[k]
}
export function clearCustomSkin(key) {
  const k = String(key || '').toLowerCase()
  const all = readCustomSkins()
  if (k) delete all[k]
  else for (const x of Object.keys(all)) delete all[x]
  writeCustomSkins(all)
  refreshHumanSkins(k || null)
}
export function listCustomSkins() { return readCustomSkins() }

function loadSkinTex(url, mat) {
  if (!url) return
  if (_skinTexCache.has(url)) {
    mat.map = _skinTexCache.get(url)
    mat.needsUpdate = true
    return
  }
  _texLoader.load(url, (t) => {
    t.colorSpace = THREE.SRGBColorSpace
    t.flipY = false // GLTF UV convention
    markShared(t) // cached + reused by many actors; never free on one actor's dispose
    _skinTexCache.set(url, t)
    mat.map = t
    mat.needsUpdate = true
  })
}

export function applySkinToMeshes(meshes, outfit = {}, custom = null) {
  const key = String(outfit.key || '').toLowerCase()
  const female = FEMALE_PRESENTING.test(key)
  const clothTarget = custom?.clothColor || (Array.isArray(outfit.top) ? outfit.top[0] : (outfit.saree && outfit.saree[0]) || outfit.top)
  const skinTarget = custom?.skinColor || (!outfit.named ? outfit.skin : null)
  const clothStr = custom?.clothStrength ?? (female ? 0.55 : (outfit.named ? 0.28 : 0.32))
  const skinStr = custom?.skinStrength ?? (custom?.skinColor ? 0.45 : 0.22)

  for (const m of meshes) {
    const mat = m.material
    if (!mat) continue
    const name = mat.name || ''
    const isSkin = SKIN_MAT.test(name), isCloth = CLOTH_MAT.test(name)
    if (!isSkin && !isCloth) continue

    if (!mat.userData._origColor && mat.color) mat.userData._origColor = mat.color.clone()
    if (mat.userData._origMap === undefined) mat.userData._origMap = mat.map || null

    if (mat.userData._origColor && mat.color) mat.color.copy(mat.userData._origColor)
    if (isSkin) {
      if (custom?.skinUrl) loadSkinTex(custom.skinUrl, mat)
      else if (mat.map !== mat.userData._origMap) { mat.map = mat.userData._origMap; mat.needsUpdate = true }
      if (skinTarget && mat.color) mat.color.lerp(new THREE.Color(skinTarget), skinStr)
    } else if (isCloth) {
      if (custom?.clothUrl) loadSkinTex(custom.clothUrl, mat)
      else if (mat.map !== mat.userData._origMap) { mat.map = mat.userData._origMap; mat.needsUpdate = true }
      if (clothTarget && mat.color) mat.color.lerp(new THREE.Color(clothTarget), clothStr)
    }
  }
}

export function refreshHumanSkins(key = null) {
  const k = key ? String(key).toLowerCase() : null
  for (const rig of liveHumans) {
    if (!rig.root || !rig.root.parent) { liveHumans.delete(rig); continue }
    if (k && rig._key !== k) continue
    rig.setSkin(getCustomSkin(rig._key) || {})
  }
}

function tint(material, outfit, name, clothOnly = false) {
  const skin = SKIN_MAT.test(name), cloth = CLOTH_MAT.test(name)
  if (!skin && !cloth) return material
  if (clothOnly && skin) return material
  const target = skin ? outfit.skin : (Array.isArray(outfit.top) ? outfit.top[0] : (outfit.saree && outfit.saree[0]) || outfit.top)
  if (!target || !material.color) return material
  material.color.lerp(new THREE.Color(target), skin ? 0.22 : (clothOnly ? 0.55 : 0.3))
  return material
}

export function glbHumanFromOutfit(key, over = {}) {
  const base = OUTFITS[key] || OUTFITS.nishan
  const k = String(key || '').toLowerCase()
  const female = !!(base.female || over.female || FEMALE_PRESENTING.test(k))
  // Kick off a lazy fetch for a specific cast body; until it arrives a preloaded
  // cast body from models/human/characters is used, so no frame ever blocks.
  const body = FEMALE_MODEL[k] || CAST_MODEL[k] || (female ? GENERIC_FEMALE[0] : MAN)
  if (body && !assets.hasAnimated(body)) assets.ensureAnimated(body)
  return makeGlbHuman({
    ...base, ...over, key,
    named: !!OUTFITS[key],
    tintCloth: female,
    female
  })
}
export function glbHumanFromOptions(o = {}) { return makeGlbHuman({ ...o, named: !!o.named }) }

function makeGlbHuman(o = {}) {
  const k = String(o.key || o.name || o.outfit || o.id || '').toLowerCase()
  const female = !!(o.female || FEMALE_PRESENTING.test(k))
  const t = template(k, female)
  if (!t) return null
  let { def } = t
  const { slot } = t
  const root = skeletonClone(def.scene)
  root.name = 'glbHuman'
  seatOnGround(root)

  const bones = findBones(root), meshes = []
  const charKey = String(o.key || o.name || o.outfit || o.id || '').toLowerCase()
  root.traverse(n => {
    if (n.isMesh) {
      meshes.push(n)
      // SkeletonUtils.clone shares geometry with the template — never dispose it.
      if (n.geometry) markShared(n.geometry)
      n.material = n.material.clone()
      n.castShadow = true; n.receiveShadow = true
      // SkinnedMesh frustum culling uses the geometry's bind-pose bounding sphere,
      // which is animated-invariant. As the skeleton moves (or the rig is posed,
      // seated, scaled) that sphere no longer covers the visible body, and the
      // whole person vanishes the moment the camera crosses its edge — the
      // "Mummy disappears when you walk up to her" bug. The mesh is properly
      // culled by the level chunks / LOD instead, so opt out here.
      if (/** @type {any} */ (n).isSkinnedMesh) n.frustumCulled = false
    }
  })
  // Apply outfit differentiation + any saved custom skin edits from the Skin Editor.
  applySkinToMeshes(meshes, o, getCustomSkin(charKey))
  const head = bones.Head || bones.Neck || root
  const neck = bones.Neck || head
  const hips = bones.Hips || root
  const spine = bones.Spine || root
  const rightHand = bones.RightHand || root, leftHand = bones.LeftHand || root

  // Normalise every source to the requested height, using the template's
  // measured fit so half-scale exports stand correctly beside full-scale ones.
  const h = clamp(o.h || 1.72, 0.9, 2.6)
  const scale = (h / 1.72) * (def.fit || 1)
  if (Math.abs(scale - 1) > 1e-3) root.scale.multiplyScalar(scale)
  // Re-seat after scaling: scaling the mesh also scales the pre-scale Y drop.
  root.updateMatrixWorld(true)
  const post = new THREE.Box3().setFromObject(root)
  if (Number.isFinite(post.min.y)) root.position.y -= post.min.y

  // Seated poses need the whole body lowered so the hips rest on the seat. The
  // Hips bone lives inside the source `Armature` (scale ~0.01, rotated 90° about
  // X), so writing hips.position in its local units both uses the wrong axis and
  // ACCUMULATES — the old `hips.position.y -= drop` every frame sank a seated
  // rider by ~0.3 m/s until he was flung metres off the seat. Move the Armature
  // node in ROOT space instead: root only yaws, so its local -Y is world-down,
  // and the drop is applied absolutely each frame (no drift). `hipH` is the
  // world height of the hips above the root in the seated clips (they keep the
  // hips at rest height), so `seatY = hipH` lands the hips exactly on the
  // anchor while the default partial drop seats him on a bench.
  const armature = hips !== root && hips.parent ? hips.parent : null
  const armBaseY = armature ? armature.position.y : 0
  let hipH = 0.95
  {
    root.updateMatrixWorld(true)
    const _w = new THREE.Vector3(), _r = new THREE.Vector3()
    hips.getWorldPosition(_w); root.getWorldPosition(_r)
    const dy = _w.y - _r.y
    if (Number.isFinite(dy) && dy > 0.2) hipH = dy
  }

  const mixer = new THREE.AnimationMixer(root)
  const clips = {}
  for (const c of def.animations) clips[c.name] = c
  let action = null, actionName = ''

  // A tiny hidden mesh keeps the lip-sync hook (a.P.mouthM) truthy without
  // painting a fake mouth over the textured face.
  const mouthM = new THREE.Mesh(new THREE.SphereGeometry(0.001, 4, 4), new THREE.MeshBasicMaterial({ visible: false }))
  mouthM.visible = false; head.add(mouthM)

  const rig = {
    root, body: root, hips, spine, chest: spine,
    neck, head, arms: { 0: leftHand, 1: rightHand }, legs: {}, fingers: {}, mouthM, mouth: 0,
    lookX: 0, lookY: 0, crouch: 0, tremble: 0, held: null,
    pose: 'stand', seatY: 0.3, hipH, _armBaseY: armBaseY, _seatDrop: 0, o: { h }, legL: 0.88, fat: o.build === 'heavy' ? 1.15 : 1,
    t: 0, speed: 0, _baseHeadX: head.rotation.x, _baseHeadY: head.rotation.y, _baseSpineY: spine.rotation.y,
    lod: { level: 2, core: meshes, hi: [], proxy: [], min: 0, max: 2, forced: 0 },
    glb: true, female: false,
    _key: charKey, _slot: slot, _tier: assets.state.tier, _mixer: mixer, _meshes: meshes,

    // Live skin / outfit editor hook: pass { skinColor, clothColor, skinStrength, clothStrength, skinUrl, clothUrl }.
    setSkin(custom = {}) {
      applySkinToMeshes(meshes, o, custom)
    },

    // Live graphics-tier swap: reuse this root/skeleton/mixer and only replace
    // mesh geometry + material. All animation, LOD and attached props survive.
    _retier() {
      const next = assets.state.animated.get(slot)
      if (!next || next === def || this._tier === assets.state.tier) return
      def = next
      // Tier variants can bring their own clip objects; strip root motion and
      // lower shoulders again so a graphics switch cannot reintroduce flying.
      sanitizeClips(def.animations)
      for (const name in clips) delete clips[name]
      for (const c of def.animations) clips[c.name] = c
      if (action) { action.stop(); action = null; actionName = '' }
      retierMeshes(root, meshes, next.scene, o)
      this.setSkin(getCustomSkin(charKey) || {})
      this._tier = assets.state.tier
    },

    setPose(p, opts = {}) { this.pose = p; if (opts.seatY !== undefined) this.seatY = opts.seatY },

    hold(obj, side = 1, off = [0, -0.3, 0.12], anchor = 'elbow') {
      if (this.held && this.held.parent) this.held.parent.remove(this.held)
      this.held = obj
      if (obj) {
        const parent = anchor === 'mouth' ? head : (side > 0 ? rightHand : leftHand)
        parent.add(obj)
        obj.position.set(off[0], off[1], off[2])
      }
    },

    setLOD(level) {
      level = clamp(level | 0, this.lod.min, this.lod.max)
      this.lod.level = level
      const frozen = level === 0
      // Coming back into view: drop a frozen mid-stride action so the person
      // resumes from a neutral pose instead of a snapped half-step.
      if (this._frozen && !frozen && action) {
        action.stop(); action = null; actionName = ''
      }
      // Far rigs keep their silhouette visible but stop spending mixer time.
      this._frozen = frozen
    },

    update(dt, spd = 0) {
      this.t += dt
      this.speed = damp(this.speed, spd || 0, 8, dt)
      if (!this._frozen) {
        // 3.2 m/s separates player sprint (3.5) from a brisk companion walk
        // (2.9); at the old 2.4 threshold ordinary following played "run".
        const fast = Math.abs(this.speed) > 3.2
        const moving = Math.abs(this.speed) > 0.35
        // Locomotion may only replace FREE-STANDING poses. A rider seated on a
        // moving vehicle, a crash victim, a crouching mechanic or a pillion
        // passenger must keep their own clip even though the rig is translating
        // through the world (their speed is the vehicle's, not their walking).
        const HELD_POSE = /^(sit|sit_eat|sit_drink|steer|pillion|legpush|fallen|fall|trip|crouch|wrench|push)$/
        let want = (moving && !HELD_POSE.test(this.pose)) ? (fast ? 'run' : 'walk') : (POSE_CLIP[this.pose] || 'idle')
        // Cycle the distinct talking clips per actor so a group of NPCs does
        // not all gesture in exactly the same way.
        if (want === 'talk') {
          const available = TALK_VARIANTS.filter(c => clips[c])
          if (available.length) {
            this._talkIdx = ((this._talkIdx || 0) + 1) % available.length
            want = available[this._talkIdx]
          }
        }
        if (!clips[want]) want = clips.idle ? 'idle' : ''
        if (want && want !== actionName) {
          const next = clips[want] ? mixer.clipAction(clips[want]) : null
          if (next) {
            next.reset().play()
            // Smoother crossfade: locomotion transitions blend longer (0.35 s)
            // to avoid the "spaghetti snap" when switching walk↔run↔idle.
            // Longer crossfades prevent the "spaghetti snap" when switching clips.
        // idle↔walk: 0.5 s (the biggest visual jump); walk↔run: 0.4 s.
        const fadeDur = (want === 'idle' || actionName === 'idle') ? 0.5
              : (want === 'run' || actionName === 'run') ? 0.4 : 0.42
            if (action) action.crossFadeTo(next, fadeDur, true)
            action = next; actionName = want
          }
        }
        mixer.update(dt)
        // Reset additive look/sway channels before the mixer's next write so a
        // long session cannot accumulate head pitch (matches humanRig tests).
        head.rotation.x = this._baseHeadX
        head.rotation.y = this._baseHeadY
        spine.rotation.y = this._baseSpineY

        // Breathing sway for idle poses — slight chest rise keeps people alive.
        const idlePose = !moving && (!want || want === 'idle')
        if (idlePose) {
          const k = this.t * 1.6
          head.rotation.x += Math.sin(k) * 0.012
          spine.rotation.y += Math.sin(k * 0.5) * 0.01
        }
        // Speaking: the lip-sync level drives a small nod and torso sway.
        const sp = Math.min(1, this.mouth * 2)
        if (sp > 0.05) {
          const k = this.t * 3.1
          head.rotation.x += Math.sin(k) * 0.05 * sp
          head.rotation.z += Math.sin(k * 0.6 + 1) * 0.035 * sp
          spine.rotation.y += Math.sin(k * 0.5) * 0.04 * sp
        }
        this.mouth = Math.max(0, this.mouth * 0.8)
        head.rotation.y += this.lookY * 0.55
        head.rotation.x += this.lookX * 0.4
        neck.rotation.y += this.lookY * 0.2
        if (this.tremble > 0) hips.rotation.z += Math.sin(this.t * 17) * this.tremble * 0.02
        if (this.crouch > 0) hips.position.y -= this.crouch * 0.22
        // Seated poses: lower the whole body onto the seat by moving the
        // armature in root space (see hitNote in makeGlbHuman). Applied as an
        // ABSOLUTE offset each frame — never `-=` on the bone — so it cannot
        // drift. A full-height drop makes the seated hips exactly overlap the
        // seat anchor; stand/fallen/action poses lerp back to 0 and stand.
        const seated = /^(sit|sit_eat|sit_drink|sit_laugh|pillion|legpush|steer)$/.test(this.pose)
        // Clamp to the realistic hip-to-root height (≈1.0 m); 0.95 was cutting
        // ~5 cm off a full seat drop, leaving riders hovering above the saddle.
        const seatWant = seated ? clamp(this.seatY ?? 0.3, 0, 1.15) : 0
        this._seatDrop = damp(this._seatDrop || 0, seatWant, 9, dt)
        if (armature) armature.position.y = armBaseY - this._seatDrop / (root.scale.y || 1)
      }
    }
  }
  liveHumans.add(rig)
  return rig
}

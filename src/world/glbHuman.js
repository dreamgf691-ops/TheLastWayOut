// Animated 3D human for every person in the world.
//
// Wraps a cloned human GLB in the same small API the old procedural rig exposed
// (root / head / setPose / update / hold / lookX / lookY / lod ...), so actors,
// the player body, traffic riders and the character preview all use the real
// skinned model without changing their call sites. Falls back to null before
// the GLB is loaded (callers keep their own procedural fallback).
//
// No mannequin body is ever used: named cast get their own Chxx model and
// everyone else draws from the generic human models preloaded by assets.js.
import * as THREE from 'three'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { assets } from './assets.js'
import { OUTFITS } from './people.js'
import { markShared } from '../core/resources.js'
import { clamp, damp } from '../core/util.js'

const POSE_CLIP = {
  stand: 'idle', idle: 'idle', walk: 'walk', run: 'run',
  talk: 'idle', point: 'angry', rub: 'idle', wrench: 'crouch_walk',
  photo: 'idle', sit: 'sit_laugh', sit_eat: 'sit_laugh', sit_drink: 'sit_laugh',
  strike: 'angry', crouch: 'crouch_walk', legpush: 'idle', steer: 'idle',
  hands_up: 'stand_up', fall: 'fall', trip: 'trip', drink: 'drink',
  dance: 'dance_silly', dance_silly: 'dance_silly', dance_hiphop: 'dance_hiphop',
  // Distinct ambient gesture lines for crowd / companion variety. Models that
  // ship these clips animate; the rest settle on the idle sway (see update()).
  idle1: 'idle', idle2: 'talk', idle3: 'dance_silly', idle4: 'drink', idle5: 'stand_up',
  argue: 'angry', cheer: 'cheer_sit', sit_cheer: 'cheer_sit'
}
// Only these characters are female; every name the user listed is male.
const FEMALE = /^(daughter|mother|mummy|aunty|sister)$/i
const keyOf = (o) => String(o.key || o.name || o.outfit || o.id || '')

// Each named cast member gets their own Chxx model; everyone else reuses a
// generic human body. The mapping keeps recurring characters visually stable.
export const CAST_MODEL = {
  // named camp crew (men), one animated Chxx body each
  manish: 'cast_Ch23', nikhil: 'cast_Ch12', suraj: 'cast_Ch06', abhishek: 'cast_Ch31',
  adarsh: 'cast_Ch08', aditya: 'cast_Ch12', karan: 'cast_Ch31', daksh: 'cast_Ch06',
  harsh: 'cast_Ch23', chaiwala: 'cast_Ch01',
  // family / villagers
  chacha: 'cast_Ch01', uncle: 'cast_Ch23', father: 'cast_Ch08',
  police: 'cast_Ch08', shopkeeper: 'cast_Ch31', neighbor: 'cast_Ch26',
  farmer: 'cast_Ch01', nishan: 'cast_Ch42', nishant: 'cast_Ch12'
}
// Women use the female Chxx bodies.
export const FEMALE_MODEL = { mummy: 'cast_Ch07', mother: 'cast_Ch07', aunty: 'cast_Ch26', daughter: 'cast_Ch22' }
// Generic people (crowd, passers-by, unnamed NPCs): only models with real
// animation clips. assets.js preloads the first of each list.
const GENERIC_MALE = ['cast_Ch12', 'cast_Ch06', 'cast_Ch08', 'cast_Ch23', 'cast_Ch31', 'cast_Ch01']
const GENERIC_FEMALE = ['cast_Ch02', 'cast_Ch22', 'cast_Ch07', 'cast_Ch26']
let spawnCount = 0
const hashStr = (t) => { let h = 7; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return Math.abs(h) }
function template(key, female) {
  const k = String(key || '').toLowerCase()
  let slot = FEMALE_MODEL[k] || CAST_MODEL[k]
  if (!slot || !assets.state.animated.has(slot)) {
    // Not named, or its model has not arrived yet: stand in with a generic human.
    const pool = female ? GENERIC_FEMALE : GENERIC_MALE
    slot = pool[(k ? hashStr(k) : spawnCount++) % pool.length]
    if (!assets.state.animated.has(slot)) slot = pool.find(x => assets.state.animated.has(x)) || [...GENERIC_MALE, ...GENERIC_FEMALE].find(x => assets.state.animated.has(x))
    if (slot && !assets.state.animated.has(slot)) slot = null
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
  .replace(/^Default_CC_Base_/, '')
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
  const byName = Object.fromEntries(def.animations.map(c => [c.name, c]))
  const idle = byName.idle
  const short = (c) => c && c.tracks.every(t => t.times.length <= 3)
  // The shipped "idle" is often a 2-key T-pose. Build a relaxed breathing idle
  // from the last frame of crouch_to_stand, or sway the bones directly when the
  // model has no animations at all (the female GLB ships zero clips).
  const src = byName.crouch_to_stand
  if (src && (!idle || short(idle))) {
    const q = new THREE.Quaternion(), d = new THREE.Quaternion()
    const times = [0, 1.7, 3.4]
    const tracks = src.tracks.map(t => {
      const n = t.getValueSize(), last = Array.from(t.values.slice(t.values.length - n))
      const node = boneKey(t.name.split('.')[0])
      let mid = last
      if (t.name.endsWith('.quaternion') && /^(Spine\d*|Spine0\d|Head|Neck\d*)$/.test(node)) {
        const amp = node === 'Head' ? 0.03 : 0.018
        q.fromArray(last); d.setFromAxisAngle(new THREE.Vector3(1, 0, 0), amp); q.multiply(d); mid = q.toArray()
      }
      return new t.constructor(t.name, times, [...last, ...mid, ...last])
    })
    def.animations = def.animations.filter(c => c.name !== 'idle').concat(new THREE.AnimationClip('idle', 3.4, tracks))
  } else if (!idle) {
    // Clip-less rigs still need a living pose: a zero-length clip marks "idle"
    // so update() can apply the procedural breathing sway (see _breathe).
    def.animations = def.animations.concat(new THREE.AnimationClip('idle', 0, []))
  }
  // Conversation clips share the Mixamo skeleton; only the bone-name prefix differs.
  let hips = null
  def.scene.traverse(n => { if (!hips && n.isBone && /^mixamorig\d*:?Hips$/.test(n.name)) hips = n })
  const prefix = hips ? hips.name.replace(/Hips$/, '') : null
  if (prefix !== null && assets.state.talkClips.length) {
    const have = new Set(def.animations.map(c => c.name))
    for (const src of assets.state.talkClips) {
      if (have.has(src.name)) continue
      const c = src.clone()
      c.tracks = c.tracks.filter(t => !t.name.endsWith('.scale'))
      for (const t of c.tracks) t.name = t.name.replace(/^mixamorig\d*:?/, prefix)
      def.animations.push(c)
    }
  }
  // Source files disagree on scale (some are half height); normalise to 1.72 m.
  def.scene.updateMatrixWorld(true)
  const height = new THREE.Box3().setFromObject(def.scene).getSize(new THREE.Vector3()).y
  def.fit = height > 0.3 ? 1.72 / height : 1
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

// Light skin-tone / clothes variation for generic people only. Faces, eyes,
// hair and teeth keep the artist's textures; named characters are untouched.
// Skin is detected from the material name, never by painting over the face.
const SKIN_MAT = /(^|[_\s])(skin|body|head|arm|leg|joint)([_\s]|$)|skin/i
const CLOTH_MAT = /outfit|shirt|top|cloth|kurta|fabric|pant|jean|bottom|fit_shirt|slim_fit/i
function tint(material, outfit, name) {
  const skin = SKIN_MAT.test(name), cloth = CLOTH_MAT.test(name)
  if (!skin && !cloth) return material
  const target = skin ? outfit.skin : (Array.isArray(outfit.top) ? outfit.top[0] : outfit.top)
  if (!target || !material.color) return material
  material.color.lerp(new THREE.Color(target), skin ? 0.22 : 0.3)
  return material
}

export function glbHumanFromOutfit(key, over = {}) {
  const base = OUTFITS[key] || OUTFITS.nishan
  const k = String(key || '').toLowerCase()
  // Kick off a lazy fetch for a specific cast body; until it arrives a generic
  // human is used, so no frame ever blocks on a large download.
  const body = FEMALE_MODEL[k] || CAST_MODEL[k]
  if (body && !assets.hasAnimated(body)) assets.ensureAnimated(body)
  return makeGlbHuman({
    ...base, ...over, key,
    named: !!OUTFITS[key],
    female: over.female !== undefined ? over.female : !!base.female
  })
}
export function glbHumanFromOptions(o = {}) { return makeGlbHuman({ ...o, named: !!o.named }) }

function makeGlbHuman(o = {}) {
  const t = template(o.key || o.name || o.outfit || o.id, !!o.female)
  if (!t) return null
  let { def } = t
  const { slot } = t
  const root = skeletonClone(def.scene)
  root.name = 'glbHuman'
  seatOnGround(root)

  const bones = findBones(root), meshes = []
  root.traverse(n => {
    if (n.isMesh) {
      meshes.push(n)
      // SkeletonUtils.clone shares geometry with the template — never dispose it.
      if (n.geometry) markShared(n.geometry)
      n.material = n.material.clone()
      // Named cast keep their artist-painted skin; only generic crowd gets tinted.
      if (!o.named) tint(n.material, o, n.material.name || '')
      n.castShadow = true; n.receiveShadow = true
    }
  })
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
    pose: 'stand', seatY: 0.3, o: { h }, legL: 0.88, fat: o.build === 'heavy' ? 1.15 : 1,
    t: 0, speed: 0, _baseHeadX: head.rotation.x, _baseSpineY: spine.rotation.y,
    lod: { level: 2, core: meshes, hi: [], proxy: [], min: 0, max: 2, forced: 0 },
    glb: true, female: FEMALE.test(keyOf(o)) || !!o.female,
    _slot: slot, _tier: assets.state.tier,

    // Live graphics-tier swap: reuse this root/skeleton/mixer and only replace
    // mesh geometry + material. All animation, LOD and attached props survive.
    _retier() {
      const next = assets.state.animated.get(slot)
      if (!next || next === def || this._tier === assets.state.tier) return
      def = next
      retierMeshes(root, meshes, next.scene, o)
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
      // The far proxy is the skinned model itself; freeze motion at distance to
      // save mixer work but keep the silhouette visible.
      this._frozen = level === 0
    },

    update(dt, spd = 0) {
      this.t += dt
      this.speed = damp(this.speed, spd || 0, 8, dt)
      if (!this._frozen) {
        const fast = Math.abs(this.speed) > 2.4
        const moving = Math.abs(this.speed) > 0.35
        let want = moving ? (fast ? 'run' : (this.female && clips['walk_female'] ? 'walk_female' : 'walk'))
          : (POSE_CLIP[this.pose] || 'idle')
        // sitting / eating / drinking poses only make sense while stationary.
        if (moving && /sit_|drink/.test(this.pose)) want = 'walk'
        // Speaking: play a conversation clip while the lip-sync level is up. A short
        // hold stops the clip flickering between syllables; each new utterance
        // starts the next talk clip so people do not repeat one gesture loop.
        if (this.mouth > 0.08) {
          if (!(this._speakHold > 0)) this._talkIdx = ((this._talkIdx ?? hashStr(String(keyOf(o)) || 'x')) + 1) % 5
          this._speakHold = 0.7
        } else if (this._speakHold > 0) this._speakHold -= dt
        if (this._speakHold > 0 && !moving) {
          const sitting = /^sit/.test(this.pose)
          const c = sitting ? 'sit_talk' : 'talk' + (1 + this._talkIdx)
          if (clips[c]) want = c
        }
        if (!clips[want]) want = clips.idle ? 'idle' : ''
        if (want && want !== actionName) {
          const next = clips[want] ? mixer.clipAction(clips[want]) : null
          if (next) {
            next.reset().play()
            if (action) action.crossFadeTo(next, 0.28, false)
            action = next; actionName = want
          }
        }
        mixer.update(dt)
        // Reset additive look/sway channels before the mixer's next write so a
        // long session cannot accumulate head pitch (matches humanRig tests).
        head.rotation.x = this._baseHeadX
        spine.rotation.y = this._baseSpineY

        // Breathing sway for idle poses — also the only motion clip-less models
        // (e.g. the female GLB) have. Slight chest rise keeps people alive.
        const idlePose = !moving && (!want || want === 'idle')
        if (idlePose) {
          const k = this.t * 1.6
          head.rotation.x += Math.sin(k) * 0.012
          spine.rotation.y += Math.sin(k * 0.5) * 0.01
        }
        this.mouth = Math.max(0, this.mouth * 0.8)
        head.rotation.y += this.lookY * 0.55
        head.rotation.x += this.lookX * 0.4
        neck.rotation.y += this.lookY * 0.2
        if (this.tremble > 0) hips.rotation.z += Math.sin(this.t * 17) * this.tremble * 0.02
        if (this.crouch > 0) hips.position.y -= this.crouch * 0.22
      }
    }
  }
  liveHumans.add(rig)
  return rig
}

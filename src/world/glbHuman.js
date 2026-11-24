// Animated 3D human for every person in the world.
//
// Wraps a cloned mixamoHuman GLB in the same small API the old procedural rig
// exposed (root / head / setPose / update / hold / lookX / lookY / lod ...), so
// actors, the player body, traffic riders and the character preview can all use
// the real skinned model without changing their call sites.
// Falls back to null before the GLB is loaded (callers keep their own fallback).
import * as THREE from 'three'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { assets } from './assets.js'
import { OUTFITS } from './people.js'
import { markShared } from '../core/resources.js'
import { clamp, damp } from '../core/util.js'

const POSE_CLIP = {
  stand: 'idle', idle: 'idle', walk: 'walk', run: 'run',
  talk: 'talk', point: 'angry', rub: 'idle', wrench: 'crouch_walk',
  photo: 'idle', sit: 'sit_laugh', sit_eat: 'sit_laugh', sit_drink: 'sit_laugh',
  strike: 'angry', crouch: 'crouch_walk', legpush: 'idle', steer: 'idle',
  hands_up: 'stand_up', fall: 'fall', trip: 'trip', drink: 'drink',
  dance: 'dance_silly', dance_silly: 'dance_silly', dance_hiphop: 'dance_hiphop',
  // 4-5 distinct ambient gesture lines for crowd / companion variety
  idle1: 'idle', idle2: 'talk', idle3: 'dance_silly', idle4: 'drink', idle5: 'stand_up',
  argue: 'angry'
}
// Only these characters are female; every name the user listed is male.
const FEMALE = /^(daughter|mother|mummy|aunty|sister)$/i
const keyOf = (o) => String(o.key || o.name || o.outfit || o.id || '')

// Each named cast member gets their own Chxx model; everyone else reuses the
// generic Mixamo body. The mapping keeps recurring characters visually stable.
export const CAST_MODEL = {
  // named camp crew — distinct Chxx bodies
  manish: 'cast_Ch01', nikhil: 'cast_Ch02', suraj: 'cast_Ch06', abhishek: 'cast_Ch07',
  adarsh: 'cast_Ch08', aditya: 'cast_Ch12', karan: 'cast_Ch20', daksh: 'cast_Ch21',
  harsh: 'cast_Ch22', chaiwala: 'cast_Ch42',
  // family / villagers — the added Indian character models
  chacha: 'char_indian_man', uncle: 'char_indian_man', father: 'char_indian_male',
  police: 'char_alex', shopkeeper: 'char_overweight', neighbor: 'cast_Ch26',
  farmer: 'cast_Ch07', nishan: 'char_teenager', nishant: 'char_teenager_alt'
}
// Female-presenting characters use the dedicated female model.
export const FEMALE_MODEL = { mummy: 'char_female', mother: 'char_female', aunty: 'char_female', daughter: 'char_female' }
function template(key) {
  const k = String(key || '').toLowerCase()
  const slot = FEMALE_MODEL[k] || CAST_MODEL[k] || 'mixamoHuman'
  const d = assets.state.animated.get(slot) || assets.state.animated.get('mixamoHuman')
  return d && d.scene ? d : null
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

// Gentle outfit tint that keeps the model's painted texture readable.
function tint(material, outfit, role) {
  const target = role === 'skin' ? outfit.skin : (Array.isArray(outfit.top) ? outfit.top[0] : outfit.top)
  if (!target) return material
  // Textured materials already carry the artist's colours — tint them only
  // slightly so outfits stay distinct without washing out the painted maps.
  const strength = material.map ? (role === 'skin' ? .12 : .18) : (role === 'skin' ? .32 : .42)
  const base = new THREE.Color(target)
  material.color = material.color ? material.color.lerp(base, strength) : base
  return material
}

export function glbHumanFromOutfit(key, over = {}) {
  const base = OUTFITS[key] || OUTFITS.nishan
  const k = String(key || '').toLowerCase()
  // Kick off a lazy fetch for a specific cast body; until it arrives the
  // generic Mixamo GLB is used, so no frame ever blocks on a 5 MB download.
  const body = FEMALE_MODEL[k] || CAST_MODEL[k]
  if (body && !assets.hasAnimated(body)) assets.ensureAnimated(body)
  return makeGlbHuman({ ...base, ...over, key, female: over.female !== undefined ? over.female : !!base.female })
}
export function glbHumanFromOptions(o = {}) { return makeGlbHuman(o) }

function makeGlbHuman(o = {}) {
  const def = template(o.key || o.name || o.outfit || o.id)
  if (!def) return null
  const root = skeletonClone(def.scene)
  root.name = 'glbHuman'
  seatOnGround(root)

  const bones = {}, meshes = []
  root.traverse(n => {
    if (n.isBone) bones[n.name.replace(/^mixamorig:?/, '')] = n
    if (n.isMesh) {
      meshes.push(n)
      // SkeletonUtils.clone shares geometry with the template — never dispose it.
      if (n.geometry) markShared(n.geometry)
      n.material = n.material.clone()
      const name = (n.material.name || '').toLowerCase()
      tint(n.material, o, name.includes('joint') ? 'skin' : 'cloth')
      n.castShadow = true; n.receiveShadow = true
    }
  })
  const head = bones.Head || bones.Neck || root
  const neck = bones.Neck || head
  const hips = bones.Hips || root
  const rightHand = bones.RightHand || root, leftHand = bones.LeftHand || root

  const mixer = new THREE.AnimationMixer(root)
  const clips = {}
  for (const c of def.animations) clips[c.name] = c
  let action = null, actionName = ''

  const h = clamp(o.h || 1.72, 0.9, 2.6)
  if (h !== 1.72) root.scale.setScalar(h / 1.72)
  if (FEMALE.test(keyOf(o)) || o.female) root.scale.setScalar((h || 1.72) / 1.68)

  // A tiny hidden mesh keeps the lip-sync hook (a.P.mouthM) truthy without
  // painting a fake mouth over the textured face.
  const mouthM = new THREE.Mesh(new THREE.SphereGeometry(0.001, 4, 4), new THREE.MeshBasicMaterial({ visible: false }))
  mouthM.visible = false; head.add(mouthM)

  const rig = {
    root, body: root, hips, spine: bones.Spine2 || bones.Spine || root, chest: bones.Spine2 || root,
    neck, head, arms: { 0: leftHand, 1: rightHand }, legs: {}, fingers: {}, mouthM, mouth: 0,
    lookX: 0, lookY: 0, crouch: 0, tremble: 0, held: null,
    pose: 'stand', seatY: 0.3, o: { h }, legL: 0.88, fat: o.build === 'heavy' ? 1.15 : 1,
    t: 0, speed: 0,
    lod: { level: 2, core: meshes, hi: [], proxy: [], min: 0, max: 2, forced: 0 },
    glb: true, female: FEMALE.test(keyOf(o)) || !!o.female,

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
        // sitting / eating / drinking poses only make sense while stationary
        if (moving && /sit_|drink/.test(this.pose)) want = 'walk'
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
        // Look and tremble are applied AFTER the mixer so a clip cannot erase them.
        head.rotation.y += this.lookY * 0.55
        head.rotation.x += this.lookX * 0.4
        neck.rotation.y += this.lookY * 0.2
        if (this.tremble > 0) hips.rotation.z += Math.sin(this.t * 17) * this.tremble * 0.02
        if (this.crouch > 0) hips.position.y -= this.crouch * 0.22
        this.mouth = Math.max(0, this.mouth * 0.8)
      }
    }
  }
  return rig
}

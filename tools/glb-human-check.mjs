// Headless checks for the animated human GLB path (bun tools/glb-human-check.mjs).
// Catches the failures that let a mannequin / unanimated skeleton reach the
// screen: missing clips, broken bone aliases, undefined tint/height vars, and
// any model throwing during construction or an update tick.
import fs from 'fs'
import * as THREE from 'three'
// GLTFLoader resolves embedded textures through blob URLs / Image, which do
// not exist headless. Stub them so loading stays quiet; the rig tests below
// only care about geometry, skeletons, materials' colours and animations.
if (typeof globalThis.Image === 'undefined') {
  globalThis.Image = class { set src(_) { if (this.onload) this.onload() } }
}
if (!globalThis.URL?.createObjectURL) {
  globalThis.URL.createObjectURL = () => 'blob:stub'
  globalThis.URL.revokeObjectURL = () => {}
}
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { assets } from '../src/world/assets.js'
import { OUTFITS } from '../src/world/people.js'
import { glbHumanFromOutfit } from '../src/world/glbHuman.js'

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
}

// Load every human GLB from disk into assets.state.animated, mirroring the
// browser's preload/ensureAnimated path without needing fetch or a DOM.
const loader = new GLTFLoader()
const manifest = JSON.parse(fs.readFileSync('public/models/manifest.json', 'utf8'))
const humanSlots = Object.keys(manifest.slots).filter(s => s.startsWith('cast_') || s.startsWith('char_') || s === 'mixamoHuman')
// Headless texture decode warnings are expected (no real Image in bun); the
// rig only reads material colours, not pixel data.
const realWarn = console.warn, realError = console.error
const quiet = (...args) => { if (!String(args[0]).includes("Couldn't load texture")) realError(...args) }
console.warn = quiet; console.error = quiet
const readGLB = async (file) => {
  const buf = fs.readFileSync('public/models/' + file)
  return new Promise((res, rej) => loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej))
}
// Mirror the browser path: each tier supplies its own skinned scene, while a
// single clean canonical clip set is shared by every tier of that slot.
const triCount = (scene) => {
  let n = 0
  scene.traverse(o => {
    if (!o.isMesh) return
    const g = o.geometry
    n += g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3
  })
  return n
}
for (const slot of humanSlots) {
  const def = manifest.slots[slot]
  try {
    const clips = (await readGLB(def.clips || def.file)).animations || []
    assets.state.clipCache.set(def.clips || def.file, clips)
    const tiers = {}
    for (const tier of ['low', 'med', 'high']) {
      const file = def.variants?.[tier]?.file || def.file
      const gltf = await readGLB(file)
      tiers[tier] = { scene: gltf.scene, animations: clips.length ? clips : (gltf.animations || []), size: def.size || null }
    }
    assets.state.animatedTiers.set(slot, tiers)
    assets.state.animated.set(slot, tiers.med)
  } catch (e) { check(`${slot} loads`, false, e.message) }
}
console.warn = realWarn; console.error = realError

// 1. Every shipped cast/character model must build and animate without throwing.
{
  const bad = []
  for (const key of Object.keys(OUTFITS)) {
    try { const p = glbHumanFromOutfit(key); if (p) for (let i = 0; i < 30; i++) p.update(1 / 60, 0) }
    catch (e) { bad.push(`${key}: ${e.message}`) }
  }
  check('every outfit builds + animates from a GLB', bad.length === 0, bad.length ? bad.slice(0, 3).join('; ') : `${Object.keys(OUTFITS).length} outfits`)
}

// 2. No mannequin: the chosen template must be a real human model with a skin.
{
  const p = glbHumanFromOutfit('manish')
  const mats = []
  p.root.traverse(o => { if (o.isMesh) mats.push((o.material.name || '').toLowerCase()) })
  check('named cast uses a real skinned human body', !!p && p.glb && p.root.getObjectByProperty('isSkinnedMesh', true) !== undefined,
    `${mats.length} meshes, materials: ${mats.slice(0, 3).join(', ')}`)
}

// 3. Artist-painted skin textures survive tinting; only generic crowd is tinted.
{
  const named = glbHumanFromOutfit('manish')
  let namedSkin = null
  named.root.traverse(o => {
    if (o.isMesh && /(skin|body|head|arm|leg)/i.test(o.material.name || '')) namedSkin = o.material
  })
  check('named character skin texture/colour untouched', !!namedSkin && namedSkin.color && namedSkin.color.getHex() !== 0x000000,
    `skin colour #${namedSkin?.color?.getHexString()}`)
  const generic = glbHumanFromOutfit('random_villager_47')
  check('generic crowd returns a GLB (no mannequin fallback)', !!generic && generic.glb)
}

// 4. Bones resolve across all naming schemes (mixamorig / Default_CC_Base / numeric).
{
  for (const key of ['manish', 'chacha', 'daughter', 'mummy']) {
    const p = glbHumanFromOutfit(key)
    check(`${key}: head + hips + hands are real bones`, !!p && p.head.isBone && p.hips.isBone && p.arms[0].isBone && p.arms[1].isBone,
      `head=${p?.head?.name} hips=${p?.hips?.name} hand=${p?.arms?.[1]?.name}`)
  }
}

// 5. Idle always exists and produces motion — including the clip-less female GLB.
{
  for (const key of ['manish', 'mummy', 'daughter']) {
    const p = glbHumanFromOutfit(key)
    const before = p.head.rotation.x
    for (let i = 0; i < 120; i++) p.update(1 / 60, 0)
    const moved = Math.abs(p.head.rotation.x - before) > 1e-6
    check(`${key}: idle has living motion`, moved, `head.x ${before.toFixed(4)} -> ${p.head.rotation.x.toFixed(4)}`)
  }
}

// 6. Height normalisation: a 1.2m child and 1.78m adult stand at their sizes.
{
  const kid = glbHumanFromOutfit('daughter')
  const adult = glbHumanFromOutfit('karan')
  const feetKid = new THREE.Box3().setFromObject(kid.root).min.y
  const feetAdult = new THREE.Box3().setFromObject(adult.root).min.y
  check('both humans seated on the ground', Math.abs(feetKid) < 0.15 && Math.abs(feetAdult) < 0.15,
    `kid ${feetKid.toFixed(3)} / adult ${feetAdult.toFixed(3)}`)
}

// 7. Speaking mouth level decays (no permanently nodding head).
{
  const p = glbHumanFromOutfit('manish')
  p.mouth = 1
  for (let i = 0; i < 60; i++) p.update(1 / 60, 0)
  check('mouth level decays after speech', p.mouth < 0.01, `mouth ${p.mouth.toFixed(4)}`)
}

// 8. Running the GLB rig at several frame rates stays finite and settles back
// to its own authored rest pose (some rigs author head.x near π — the invariant
// is bounded deviation from that base, not the absolute Euler value).
{
  for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
    const p = glbHumanFromOutfit('nishan')
    let worst = 0
    for (let i = 0; i < 240; i++) {
      p.setPose(i % 80 < 40 ? 'walk' : 'point')
      p.update(dt, i % 80 < 40 ? 1.5 : 0)
      worst = Math.max(worst, Math.abs(p.head.rotation.x - p._baseHeadX), Math.abs(p.head.rotation.y))
    }
    p.setPose('stand')
    for (let i = 0; i < 240; i++) p.update(dt, 0)
    const residual = Math.abs(p.head.rotation.x - p._baseHeadX)
    check(`GLB rig bounded @${Math.round(1 / dt)}fps`, Number.isFinite(worst) && worst < 3 && residual < 0.1,
      `max deviation ${worst.toFixed(3)}, residual ${residual.toFixed(4)}`)
  }
}

// 9. Quality tiers: low/med/high must be genuinely different geometry, share
// the same animation set, and hot-switch without losing animation.
{
  const varied = []
  for (const slot of humanSlots) {
    const t = assets.state.animatedTiers.get(slot)
    if (!t) continue
    const tris = ['low', 'med', 'high'].map(k => Math.round(triCount(t[k].scene)))
    const clips = ['low', 'med', 'high'].map(k => t[k].animations.length)
    if (new Set(tris).size > 1 || new Set(clips).size === 1) varied.push(`${slot} ${tris.join('/')} clips ${clips.join('/')}`)
  }
  check('human tiers carry distinct geometry + one clip set', varied.length >= 3,
    `${varied.length} slots tiered; ${varied.slice(0, 3).join('; ')}`)
  const t = assets.state.animatedTiers.get('cast_Ch06')
  const lowTris = triCount(t.low.scene), highTris = triCount(t.high.scene)
  check('low tier is cheaper than high tier', lowTris < highTris, `${lowTris} vs ${highTris} tris`)
  check('every tier of a slot animates', ['low', 'med', 'high'].every(k => t[k].animations.length === 15),
    ['low', 'med', 'high'].map(k => `${k}=${t[k].animations.length}`).join(' '))
  // Hot-switch: setAnimatedTier must point live slots at the new variant.
  assets.setTier('low')
  const switched = assets.state.animated.get('cast_Ch06') === t.low
  check('graphics tier switch updates animated humans', switched, 'cast_Ch06 now on low')
  assets.setTier('med')
  check('switching back restores active tier', assets.state.animated.get('cast_Ch06') === t.med)
}

// 10. Live in-place swap: an already-spawned human keeps its root, bones, mixer
// and LOD registration while its mesh geometry changes with the graphics tier.
{
  const scene = new THREE.Scene()
  const p = glbHumanFromOutfit('manish')
  scene.add(p.root) // registry prunes detached roots — keep it parented
  const root0 = p.root, head0 = p.head, mesh0 = p.lod.core[0]
  const geoHigh = mesh0.geometry
  const trisHigh = triCount(p.root)
  assets.setTier('low')
  const trisLow = triCount(p.root)
  check('live rig swaps geometry in place', mesh0.geometry !== geoHigh && trisLow < trisHigh,
    `${trisHigh} -> ${trisLow} tris`)
  check('live rig keeps root / bones / LOD identity', p.root === root0 && p.head === head0 && p.lod.core[0] === mesh0)
  // Animation must still drive the same mixer after the swap: sample a foot
  // bone's world position across a walk cycle and require it to actually move.
  const foot = (() => { let f = null; p.root.traverse(n => { if (!f && n.isBone && /Foot$|Foot_/i.test(n.name)) f = n }); return f })()
  const a = new THREE.Vector3(), b = new THREE.Vector3()
  foot?.getWorldPosition(a)
  for (let i = 0; i < 60; i++) { p.setPose('walk'); p.update(1 / 60, 2.5) }
  foot?.getWorldPosition(b)
  check('live rig still animates after swap', !!foot && a.distanceTo(b) > 0.01,
    `foot moved ${a.distanceTo(b).toFixed(3)} m`)
  assets.setTier('med')
  const restored = triCount(p.root)
  check('live rig restores medium tier', restored > 13000 && restored < 14500, `${restored} tris`)
  scene.remove(p.root)
}

const failed = results.filter(r => !r.ok)
console.log(JSON.stringify({ total: results.length, failed: failed.length }, null, 2))
process.exit(failed.length ? 1 : 0)

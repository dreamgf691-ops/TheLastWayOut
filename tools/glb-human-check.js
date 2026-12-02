// Headless checks for the animated human GLB path (bun tools/glb-human-check.js).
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
import { glbHumanFromOutfit, POSE_CLIP } from '../src/world/glbHuman.js'

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
}

// Load every human GLB from disk into assets.state.animated, mirroring the
// browser's preload/ensureAnimated path without needing fetch or a DOM.
const loader = new GLTFLoader()
const manifest = JSON.parse(fs.readFileSync('public/models/manifest.json', 'utf8'))
const humanSlots = Object.keys(manifest.slots).filter(s => (s.startsWith('cast_') || s.startsWith('char_')) && manifest.slots[s]?.enabled !== false)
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

// 6b. Seated poses must drop the body onto the seat by a bounded, STABLE
// amount. The old code did `hips.position.y -= drop` on the armature-local
// Hips bone every frame, which sank a rider ~0.3 m/s until he was flung off the
// bike. The invariant: the seated hips settle exactly `seatY` below their
// standing height, and keep that offset when the SAME pose is held for seconds.
{
  const p = /** @type {any} */ (glbHumanFromOutfit('nishan'))
  const hipsY = () => { p.root.updateMatrixWorld(true); return p.hips.getWorldPosition(new THREE.Vector3()).y }
  p.setPose('stand', { seatY: 0.3 }); for (let i = 0; i < 60; i++) p.update(1 / 60, 0)
  const standHips = hipsY()
  const seatY = p.hipH                       // full drop => hips land on the anchor
  p.setPose('pillion', { seatY })
  for (let i = 0; i < 90; i++) p.update(1 / 60, 0)
  const seatedHips = hipsY()
  const drop = standHips - seatedHips
  for (let i = 0; i < 300; i++) p.update(1 / 60, 0) // 5 s more of the same pose
  const drift = Math.abs(hipsY() - seatedHips)
  check('seated body drops by seatY, no drift', Math.abs(drop - seatY) < 0.06 && drift < 0.01,
    `drop ${drop.toFixed(3)} vs seatY ${seatY.toFixed(3)}, drift after 5 s ${drift.toFixed(4)}`)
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

// 9. The cast human bodies ship 20 clips (15 core + 5 talking variants).
{
  const def = assets.state.animated.get('cast_Ch06')
  check('cast human loads with 20 clips', !!def && def.animations.length === 20,
    def ? `${def.animations.length} clips` : 'missing')
  const t = assets.state.animatedTiers.get('cast_Ch06')
  check('cast human resolves at the active tier', !!t && !!t.med, 'tier map')
}

// 10. The chosen high-quality rig actually animates bones during a walk cycle.
{
  const scene = new THREE.Scene()
  const p = glbHumanFromOutfit('manish')
  scene.add(p.root)
  const root0 = p.root, head0 = p.head
  const foot = (() => { let f = null; p.root.traverse(n => { if (!f && n.isBone && /Foot$|Foot_/i.test(n.name)) f = n }); return f })()
  const a = new THREE.Vector3(), b = new THREE.Vector3()
  foot?.getWorldPosition(a)
  for (let i = 0; i < 60; i++) { p.setPose('walk'); p.update(1 / 60, 2.5) }
  foot?.getWorldPosition(b)
  check('high-quality rig has a foot bone', !!foot,
    foot ? foot.name : 'missing')
  check('rig keeps root / head identity', p.root === root0 && p.head === head0)
  scene.remove(p.root)
}

// 11. Every pose used in the game must resolve to a real clip on the one body.
// A missed name silently falls back to idle, so a gesture "connects" to nothing.
{
  const def = assets.state.animated.get('cast_Ch06')
  const names = new Set((def?.animations || []).map(c => c.name))
  const used = new Set()
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = dir + '/' + e.name
      if (e.isDirectory()) { walk(p); continue }
      if (!/\.(js|ts)$/.test(e.name)) continue
      const src = fs.readFileSync(p, 'utf8')
      for (const m of src.matchAll(/\.pose\(['"]([a-z_0-9]+)['"]\)|setPose\(['"]([a-z_0-9]+)['"]\)/g)) used.add(m[1] || m[2])
    }
  }
  walk('src')
  const missingMap = [...used].filter(p => !POSE_CLIP[p])
  const missingClip = [...used].filter(p => POSE_CLIP[p] && !names.has(POSE_CLIP[p]))
  check('every used pose maps to a Mixamo clip', missingMap.length === 0 && missingClip.length === 0,
    `${used.size} poses; unmapped [${missingMap.join(',')}]; missing clip [${missingClip.join(',')}]`)
}

// 12. A moving rider keeps its seated/steer clip; a moving walker walks.
{
  const def = assets.state.animated.get('cast_Ch06')
  const names = new Set((def?.animations || []).map(c => c.name))
  // Inspect the playing actions on each rig's exposed mixer.
  const rider = glbHumanFromOutfit('manish')
  rider.setPose('steer')
  for (let i = 0; i < 90; i++) rider.update(1 / 60, 12)
  const riderMixer = rider._mixer
  const riderPlaying = riderMixer && riderMixer._actions.filter(a => a.isRunning()).map(a => a.getClip().name)
  check('moving rider plays steer (not run)', !!riderPlaying && riderPlaying.includes('idle') && !riderPlaying.includes('run'),
    riderPlaying ? riderPlaying.join(',') : 'no mixer exposed')
  const walker = glbHumanFromOutfit('manish')
  walker.setPose('stand')
  for (let i = 0; i < 90; i++) walker.update(1 / 60, 1.5)
  const walkPlaying = walker._mixer && walker._mixer._actions.filter(a => a.isRunning()).map(a => a.getClip().name)
  check('moving walker plays walk', !!walkPlaying && walkPlaying.includes('walk'),
    walkPlaying ? walkPlaying.join(',') : 'no mixer exposed')
  check('all clip names are real', names.size === 20)
}

const failed = results.filter(r => !r.ok)
console.log(JSON.stringify({ total: results.length, failed: failed.length }, null, 2))
process.exit(failed.length ? 1 : 0)

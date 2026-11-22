// Animation stability harness (bun tools/anim-check.mjs).
// Read-only simulation of rig state; no renderer or DOM required.
import * as THREE from 'three'
// Minimal canvas shim so texture factories can run without a browser.
if (typeof document === 'undefined') {
  const ctx = () => new Proxy({}, { get: (t, k) => (k === 'getImageData' || k === 'createImageData') ? () => ({ data: new Uint8ClampedArray(1 << 20) }) : (k === 'measureText' ? () => ({ width: 10 }) : () => ctx2) })
  const ctx2 = new Proxy(function () {}, { get: (t, k) => (k === 'addColorStop' ? () => {} : ctx2), apply: () => ctx2 })
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx() }), fonts: { check: () => true, ready: Promise.resolve() } }
}
import { buildHuman, humanFromOutfit } from '../src/world/humanRig.js'
import { OUTFITS } from '../src/world/people.js'

const results = []
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`) }
const run = (P, frames, dt, spd = 0, onFrame) => {
  for (let i = 0; i < frames; i++) {
    if (onFrame) onFrame(i, dt)
    P.update(dt, spd)
  }
}

// 1. Pose drift: action lean must clear on stand; sit foot roll must clear.
{
  const P = buildHuman({ flat: true })
  run(P, 180, 1 / 60); P.setPose('wrench'); run(P, 180, 1 / 60)
  const leaned = P.chest.rotation.x
  P.setPose('stand'); run(P, 240, 1 / 60)
  check('wrench lean clears on stand', leaned > 0.4 && Math.abs(P.chest.rotation.x) < 0.02, `lean ${leaned.toFixed(3)} -> ${P.chest.rotation.x.toFixed(4)}`)
  P.setPose('sit'); run(P, 180, 1 / 60)
  const sitFoot = P.legs[0].foot.rotation.x
  P.setPose('stand'); run(P, 180, 1 / 60)
  check('sit foot roll clears on stand', sitFoot === 0 && P.legs[0].foot.rotation.x === 0, `sit ${sitFoot} -> ${P.legs[0].foot.rotation.x}`)
}

// 2. Long drinking/short frames must not accumulate head pitch.
{
  const P = buildHuman({ flat: true })
  P.lookX = 0.3; P.setPose('eat'); run(P, 3600, 1 / 60)
  check('head pitch bounded over 60s eat', P.head.rotation.x >= -0.8 && P.head.rotation.x <= 0.8, `head.x ${P.head.rotation.x.toFixed(3)}`)
}

// 3. Frame-rate independence of look damping.
{
  const a = buildHuman({ flat: true }), b = buildHuman({ flat: true })
  a.lookX = b.lookX = 0.5
  run(a, 120, 1 / 60); run(b, 240, 1 / 120)
  check('look damping frame-rate independent', Math.abs(a.head.rotation.x - b.head.rotation.x) < 0.05, `60fps ${a.head.rotation.x.toFixed(3)} / 120fps ${b.head.rotation.x.toFixed(3)}`)
}

// 4. Foot planting: the stance ankle must slide measurably LESS with planting on
// than with it disabled (plantGain = 0). World matrices are refreshed each frame
// the way the renderer does; without that, the headless test samples stale
// positions and cannot see sliding at all (the original check always read 0.000).
const walkDrift = (gain) => {
  const P = buildHuman({ flat: true }); P.plantGain = gain
  const w = new THREE.Vector3(); let maxErr = 0, frames = 0
  for (let i = 0; i < 360; i++) {
    P.root.position.z += 1.5 / 60
    P.root.updateMatrixWorld(true); P.update(1 / 60, 1.5); P.root.updateMatrixWorld(true)
    if (P.plant[0]) { frames++; P.legs[0].ankle.getWorldPosition(w); maxErr = Math.max(maxErr, Math.hypot(w.x - P.plant[0].x, w.z - P.plant[0].z)) }
  }
  return { maxErr, frames }
}
{
  const on = walkDrift(2.2), off = walkDrift(0)
  check('foot planting reduces stance slide', on.frames > 60 && off.maxErr > 0.1 && on.maxErr < off.maxErr * 0.75, `planted ${on.frames}f, drift ${on.maxErr.toFixed(3)} m vs ${off.maxErr.toFixed(3)} m with planting off`)
  check('detached-foot regression: ankle chain reaches root', (() => { let q = buildHuman({ flat: true }).legs[0].ankle, r = null; const P = buildHuman({ flat: true }); q = P.legs[0].ankle; while (q) { if (q === P.root) return true; q = q.parent } return false })())
}

// 5. Mouth-anchored prop alignment and finger curl.
{
  const P = buildHuman({ flat: true })
  const cup = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.05))
  P.hold(cup, 1, [0, 0.02, 0.11], 'mouth')
  P.setPose('sip'); run(P, 120, 1 / 60)
  const c = new THREE.Vector3(), m = new THREE.Vector3()
  cup.getWorldPosition(c); P.mouthM.getWorldPosition(m)
  const d = c.distanceTo(m)
  check('held cup aligns with mouth', d < 0.09, `gap ${d.toFixed(3)} m`)
  check('fingers curl while holding', P.fingers.some(f => f.rotation.x < -0.5), `min curl ${Math.min(...P.fingers.map(f => f.rotation.x)).toFixed(3)}`)
}

// 6. Pose sequences: bounded joints and return to neutral (also across frame rates).
const joints = (P) => [...P.legs.flatMap(l => [l.thigh, l.knee, l.ankle]), ...P.arms.flatMap(a => [a.shoulder, a.elbow]), P.chest, P.hips, P.head]
const maxAbs = (P) => Math.max(...joints(P).flatMap(j => [j.rotation.x, j.rotation.y, j.rotation.z].map(Math.abs)))
const neutralErr = (P) => Math.max(Math.abs(P.chest.rotation.x), Math.abs(P.chest.rotation.y), Math.abs(P.hips.rotation.y), ...P.arms.map(a => Math.abs(a.shoulder.rotation.z)), ...P.legs.map(l => Math.abs(l.thigh.rotation.z)))
const seqTest = (name, steps, dtList = [1 / 30, 1 / 60, 1 / 120]) => {
  for (const dt of dtList) {
    const P = buildHuman({ flat: true }); let worst = 0
    for (const [pose, sec, spd] of steps) { P.setPose(pose); run(P, Math.round(sec / dt), dt, spd || 0, () => { worst = Math.max(worst, maxAbs(P)) }) }
    P.setPose('stand'); run(P, Math.round(6 / dt), dt, 0)
    check(`${name} @${Math.round(1 / dt)}fps bounded + neutral`, worst < 3.2 && neutralErr(P) < 0.02, `max joint ${worst.toFixed(2)} rad, residual ${neutralErr(P).toFixed(4)}`)
  }
}
seqTest('walk>stand>sit>stand', [['stand', 2, 1.4], ['stand', 2], ['sit', 3], ['stand', 3]])
seqTest('walk>drink>walk', [['stand', 2, 1.4], ['sip', 4], ['stand', 2, 1.4]])
seqTest('sit>drink>stand', [['sit', 2], ['sit_drink', 5], ['stand', 3]])
seqTest('rapid story poses', ['stand', 'push', 'rub', 'pillion', 'point', 'sit', 'wrench', 'photo', 'eat', 'sip', 'sit_drink', 'hands_up', 'steer', 'strike', 'fallen', 'stand'].map(p => [p, 0.25]))
{
  const P = buildHuman({ flat: true })
  for (let m = 0; m < 3; m++) for (let i = 0; i < 3600; i++) { P.lookX = Math.sin(i * 0.013) * 0.5; P.lookY = Math.cos(i * 0.007) * 0.9; P.update(1 / 60, 0) }
  check('3 min head look stays bounded', Math.abs(P.head.rotation.x) <= 0.8 && Math.abs(P.head.rotation.y) <= 1.11, `head ${P.head.rotation.x.toFixed(3)}, ${P.head.rotation.y.toFixed(3)}`)
}

// 7. Every shipped outfit must build (a bad clothing detail once broke ALL characters at boot).
{
  const bad = []
  for (const k of Object.keys(OUTFITS)) { try { const P = humanFromOutfit(k); P.update(1 / 60, 0) } catch (e) { bad.push(`${k}: ${String(e.message).slice(0, 60)}`) } }
  check('all outfits build and animate', bad.length === 0, bad.length ? bad.slice(0, 3).join('; ') : `${Object.keys(OUTFITS).length} outfits`)
}

const failed = results.filter(r => !r.ok)
console.log(JSON.stringify({ total: results.length, failed: failed.length, results }, null, 2))
process.exit(failed.length ? 1 : 0)

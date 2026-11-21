// Animation stability harness (bun tools/anim-check.mjs).
// Read-only simulation of rig state; no renderer or DOM required.
import * as THREE from 'three'
import { buildHuman } from '../src/world/humanRig.js'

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

// 4. Foot planting: stance foot should stay near its captured world target.
{
  const P = buildHuman({ flat: true })
  let maxErr = 0
  const spd = 1.5
  let plantFrames = 0
  for (let i = 0; i < 360; i++) {
    P.root.position.z += spd / 60
    P.update(1 / 60, spd)
    if (P.plant[0]) {
      plantFrames++
      const w = new THREE.Vector3(); P.legs[0].foot.getWorldPosition(w)
      maxErr = Math.max(maxErr, Math.hypot(w.x - P.plant[0].x, w.z - P.plant[0].z))
    }
  }
  check('stance foot stays near plant target', plantFrames > 60 && maxErr < 0.20, `plant frames ${plantFrames}, max drift ${maxErr.toFixed(3)} m`)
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

const failed = results.filter(r => !r.ok)
console.log(JSON.stringify({ total: results.length, failed: failed.length, results }, null, 2))
process.exit(failed.length ? 1 : 0)

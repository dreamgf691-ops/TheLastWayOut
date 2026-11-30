// Central registry for decorative, level-owned lights. Essential lights
// (sun, player torch, fire, horror cues) are intentionally NOT registered, so
// a low light budget can never remove a gameplay or scares cue.
import * as THREE from 'three'

const items = []
const _v = new THREE.Vector3()

export function track(light, opts = {}) {
  if (!light) return null
  const rec = { light, priority: opts.priority ?? 1, radius: opts.radius ?? 30, owner: opts.owner || null }
  items.push(rec)
  return rec
}
export function untrack(light) {
  for (let i = items.length - 1; i >= 0; i--) if (items[i].light === light) { items.splice(i, 1); return }
}
export function release(owner) {
  for (let i = items.length - 1; i >= 0; i--) if (items[i].owner === owner) items.splice(i, 1)
}
export function clear() { items.length = 0 }
export const count = () => items.length

// Activate the highest-priority in-range lights up to `budget`; disable the
// rest via .visible (cheap, reversible, no shader recompile or intensity loss).
// Ranking at 8 Hz is plenty — lights do not need per-frame re-evaluation, and
// the old sort called getWorldPosition 3x per light on every single frame.
export function update(cameraPos, budget = 8) {
  if (!cameraPos) return
  for (let i = items.length - 1; i >= 0; i--) if (!items[i].light || !items[i].light.parent) items.splice(i, 1)
  // One world-position read per light, reused by the sort and the enable pass.
  for (let i = 0; i < items.length; i++) {
    items[i].light.getWorldPosition(_v)
    items[i].d2 = (_v.x - cameraPos.x) ** 2 + (_v.z - cameraPos.z) ** 2
  }
  const ranked = items.slice().sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority
    return a.d2 - b.d2
  })
  for (let i = 0; i < ranked.length; i++) {
    const r = ranked[i]
    r.light.visible = i < budget && r.d2 < r.radius * r.radius
  }
}

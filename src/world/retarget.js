// Re-express shared Mixamo clips on another body's rest pose.
//
// The clips store absolute local bone rotations for the source skeleton. Other
// bodies share the bone NAMES but not the rest orientation, so applying the raw
// values tears them apart. Both skeletons stand upright facing the same way, so
// the world-space motion of each bone transfers directly:
//     W_t(b,t) = W_s(b,t) * W_s(b)^-1 * W_t(b)
// (W = world rotation; the rest pose maps to the target's own rest pose.)
// The local rotation is then W_t(parent,t)^-1 * W_t(b,t). Only rotations are
// produced; translation tracks are in the source's units and are dropped (the
// game moves characters itself).
import * as THREE from 'three'
export const boneKey = (n) => n.replace(/^mixamorig\d*:?/, '').replace(/^Default_CC_Base_/, '').replace(/_Default_\d+$/, '').replace(/_\d+$/, '')
const Q = (a) => new THREE.Quaternion(a[0], a[1], a[2], a[3])

export function retargetClips(rest, clips, scene) {
  if (!rest || !rest.Hips) return clips
  scene.updateMatrixWorld(true)
  const T = new Map(), names = new Map()
  scene.traverse(n => {
    if (!n.isBone) return
    const k = boneKey(n.name)
    if (T.has(k)) return
    const w = new THREE.Quaternion(); n.getWorldQuaternion(w)
    const pw = new THREE.Quaternion(); if (n.parent) n.parent.getWorldQuaternion(pw)
    T.set(k, { w, pw, parent: n.parent && n.parent.isBone ? boneKey(n.parent.name) : null })
    names.set(k, n.name)
  })
  if (!T.has('Hips')) return clips
  const depth = (k) => { let d = 0; for (let p = rest[k].parent; p; p = rest[p] && rest[p].parent) d++; return d }
  const order = Object.keys(rest).filter(k => T.has(k)).sort((a, b) => depth(a) - depth(b))
  const Ws = (k) => Q(rest[k].w)
  const C = new Map(order.map(k => [k, Ws(k).invert().multiply(T.get(k).w)])) // W_s(b)^-1 * W_t(b)

  return clips.map(clip => {
    const tracks = new Map()
    for (const t of clip.tracks) {
      if (!t.name.endsWith('.quaternion')) continue
      const k = boneKey(t.name.slice(0, t.name.lastIndexOf('.')))
      if (rest[k]) tracks.set(k, t)
    }
    const master = tracks.get('Hips') || [...tracks.values()][0]
    if (!master) return null
    const times = Array.from(master.times)
    const interp = new Map([...tracks].map(([k, t]) => [k, t.createInterpolant()]))
    const out = new Map(order.map(k => [k, new Float32Array(times.length * 4)]))
    const prev = new Map(), WsA = new Map(), WtA = new Map()
    const tmp = new THREE.Quaternion(), loc = new THREE.Quaternion()
    for (let i = 0; i < times.length; i++) {
      for (const k of order) {
        const ip = interp.get(k)
        if (ip) { const v = ip.evaluate(times[i]); tmp.set(v[0], v[1], v[2], v[3]) }
        else tmp.copy(Q(rest[k].pw).invert().multiply(Q(rest[k].w))) // no track: rest local
        const p = rest[k].parent
        WsA.set(k, ((p && WsA.get(p)) || Q(rest[k].pw)).clone().multiply(tmp))
        const wt = WsA.get(k).clone().multiply(C.get(k))
        WtA.set(k, wt)
        const tp = T.get(k).parent
        loc.copy((tp && WtA.get(tp)) || T.get(k).pw).invert().multiply(wt)
        const pv = prev.get(k)
        if (pv && pv.dot(loc) < 0) { loc.x = -loc.x; loc.y = -loc.y; loc.z = -loc.z; loc.w = -loc.w }
        prev.set(k, loc.clone())
        out.get(k).set([loc.x, loc.y, loc.z, loc.w], i * 4)
      }
    }
    return new THREE.AnimationClip(clip.name, clip.duration, order.map(k => new THREE.QuaternionKeyframeTrack(names.get(k) + '.quaternion', times, out.get(k))))
  }).filter(Boolean)
}

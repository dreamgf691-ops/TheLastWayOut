// Model converter: /models (OBJ / FBX / 3DS)  ->  tiny low-poly GLB in public/models/
//   bun tools/models/convert.mjs            convert every slot in tools/models/slots.json
//   bun tools/models/convert.mjs bike car   convert only these slots
// Per slot it: drops ground planes, bakes transforms, assigns each mesh a ROLE (paint / dark / chrome /
// wood / cloth ...) and merges meshes per role (a handful of draw calls instead of dozens), welds and
// decimates to the triangle budget, orients forward = +Z, scales to real-world metres, puts the origin at
// the bottom centre, and writes a minimal GLB (positions, normals, indices, flat PBR materials; no textures).
import { loadSource, THREE } from './load.mjs'
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs'

const SRC = 'models/', OUT = 'public/models/'
// Flat material per role. The game recolours `paint` at runtime (skin/dress/body colour variants).
export const ROLES = {
  paint:  { color: '#a31d1d', metal: 0.4, rough: 0.35 },
  dark:   { color: '#2c3035', metal: 0.1, rough: 0.8 },   // lifted from near-black so parts stay visible
  tire:   { color: '#24272b', metal: 0.05, rough: 0.95 },
  engine: { color: '#5a6066', metal: 0.65, rough: 0.45 },
  chrome: { color: '#b8bcc0', metal: 0.9, rough: 0.25 },
  glass:  { color: '#1c2a33', metal: 0.5, rough: 0.1 },
  seat:   { color: '#4a4038', metal: 0.0, rough: 0.9 },   // leather, not invisible black
  light:  { color: '#fff1c8', metal: 0.0, rough: 0.4 },
  wood:   { color: '#6b4a2c', metal: 0.0, rough: 0.85 },
  cloth:  { color: '#7a2e2a', metal: 0.0, rough: 1.0 },
  red:    { color: '#c62828', metal: 0.1, rough: 0.5 },
  ceramic:{ color: '#d8d2c2', metal: 0.0, rough: 0.5 },
  hide:   { color: '#c9b48c', metal: 0.0, rough: 1.0 },
  fur:    { color: '#8a6a3a', metal: 0.0, rough: 1.0 },
  road:   { color: '#2e3032', metal: 0.0, rough: 1.0 }
}

// ---- geometry helpers -------------------------------------------------------------------------
// Weld by position AND normal direction, then cluster on a grid until under the triangle budget.
// Keeping the normal in the key is the cheap trick that preserves hard edges / thin panels: a
// crease can never be collapsed into a neighbouring face that points another way. The result is a
// much better silhouette and shading at the same (or lower) triangle count.
const nkey = (n, i) => Math.round((n ? n[i] : 0) * 2) + ',' + Math.round((n ? n[i + 1] : 0) * 2) + ',' + Math.round((n ? n[i + 2] : 0) * 2)
function weld(pos, idx, nor) {
  const map = new Map(), out = [], remap = new Uint32Array(pos.length / 3)
  for (let i = 0; i < pos.length / 3; i++) {
    const k = Math.round(pos[i * 3] * 1e4) + ',' + Math.round(pos[i * 3 + 1] * 1e4) + ',' + Math.round(pos[i * 3 + 2] * 1e4) + '|' + nkey(nor, i * 3)
    let j = map.get(k); if (j === undefined) { j = out.length / 3; map.set(k, j); out.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) }
    remap[i] = j
  }
  return { pos: new Float32Array(out), idx: idx.map(i => remap[i]) }
}
function clusterTo(pos, idx, target, nor) {
  const tris = () => idx.length / 3
  if (tris() <= target) return { pos, idx }
  const bb = new THREE.Box3(); for (let i = 0; i < pos.length; i += 3) bb.expandByPoint(new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]))
  const size = bb.getSize(new THREE.Vector3()), maxDim = Math.max(size.x, size.y, size.z) || 1
  // First try to keep hard edges (normal in the cluster key). Dense, high-poly
  // meshes sometimes cannot reach the budget that way, so relax to position-only
  // clustering rather than silently blowing the triangle budget.
  const search = (n) => {
    let lo = maxDim / 400, hi = maxDim / 2, best = null
    for (let it = 0; it < 18; it++) {
      const cell = Math.sqrt(lo * hi), r = collapse(pos, idx, bb.min, cell, n)
      if (r.idx.length / 3 > target) lo = cell; else { best = r; hi = cell }
    }
    return best
  }
  return search(nor) || search(null) || collapse(pos, idx, bb.min, maxDim / 2, null)
}
function collapse(pos, idx, min, cell, nor) {
  const cells = new Map(), remap = new Uint32Array(pos.length / 3), acc = []
  for (let i = 0; i < pos.length / 3; i++) {
    const k = Math.floor((pos[i * 3] - min.x) / cell) + '_' + Math.floor((pos[i * 3 + 1] - min.y) / cell) + '_' + Math.floor((pos[i * 3 + 2] - min.z) / cell) + '|' + nkey(nor, i * 3)
    let c = cells.get(k); if (c === undefined) { c = acc.length; cells.set(k, c); acc.push([0, 0, 0, 0]) }
    const a = acc[c]; a[0] += pos[i * 3]; a[1] += pos[i * 3 + 1]; a[2] += pos[i * 3 + 2]; a[3]++; remap[i] = c
  }
  const np = new Float32Array(acc.length * 3); acc.forEach((a, i) => { np[i * 3] = a[0] / a[3]; np[i * 3 + 1] = a[1] / a[3]; np[i * 3 + 2] = a[2] / a[3] })
  const seen = new Set(), ni = []
  for (let t = 0; t < idx.length; t += 3) {
    const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]]
    if (a === b || b === c || a === c) continue
    const key = [a, b, c].sort((x, y) => x - y).join(',')
    if (seen.has(key)) continue; seen.add(key); ni.push(a, b, c)
  }
  return { pos: np, idx: ni }
}
function normals(pos, idx) {
  const n = new Float32Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    for (const i of [a, b, c]) { n[i] += nx; n[i + 1] += ny; n[i + 2] += nz }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l }
  return n
}

// ---- minimal GLB writer -----------------------------------------------------------------------
export function writeGLB(parts, meta) {
  const bufs = [], views = [], accessors = [], meshes = [], materials = [], nodes = []
  let off = 0
  const push = (typed, target) => { const b = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength); const pad = (4 - (b.length % 4)) % 4; bufs.push(b, Buffer.alloc(pad)); views.push({ buffer: 0, byteOffset: off, byteLength: b.length, target }); off += b.length + pad; return views.length - 1 }
  for (const p of parts) {
    const R = ROLES[p.role], big = p.pos.length / 3 > 65535
    const mi = materials.push({ name: p.role, pbrMetallicRoughness: { baseColorFactor: [...new THREE.Color(R.color).convertSRGBToLinear().toArray(), 1], metallicFactor: R.metal, roughnessFactor: R.rough } }) - 1
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]
    for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p.pos[i + k]); mx[k] = Math.max(mx[k], p.pos[i + k]) }
    const pa = accessors.push({ bufferView: push(p.pos, 34962), componentType: 5126, count: p.pos.length / 3, type: 'VEC3', min: mn, max: mx }) - 1
    const na = accessors.push({ bufferView: push(p.nor, 34962), componentType: 5126, count: p.nor.length / 3, type: 'VEC3' }) - 1
    const ia = accessors.push({ bufferView: push(big ? new Uint32Array(p.idx) : new Uint16Array(p.idx), 34963), componentType: big ? 5125 : 5123, count: p.idx.length, type: 'SCALAR' }) - 1
    const me = meshes.push({ name: p.role, primitives: [{ attributes: { POSITION: pa, NORMAL: na }, indices: ia, material: mi }] }) - 1
    nodes.push({ name: p.role, mesh: me })
  }
  nodes.push({ name: meta.name, children: nodes.map((_, i) => i).slice(0, parts.length), extras: meta })
  const json = { asset: { version: '2.0', generator: 'tlwo convert.mjs' }, scene: 0, scenes: [{ nodes: [nodes.length - 1] }], nodes, meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: off }] }
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)])
  const bin = Buffer.concat(bufs), total = 12 + 8 + js.length + 8 + bin.length
  const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8)
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4)
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4)
  return Buffer.concat([h, jh, js, bh, bin])
}

// ---- one slot ---------------------------------------------------------------------------------
// `root` is parsed once by the caller and reused for every tier: every geometry
// below is cloned, so the source scene is never mutated.
function convert(name, S, root, budget, tier) {
  let rigged = false
  root.traverse(o => { if (o.isSkinnedMesh || o.isBone || (o.morphTargetInfluences && o.morphTargetInfluences.length)) rigged = true })
  const items = []
  root.traverse(o => {
    if (!o.isMesh) return
    if (S.drop && S.drop.some(r => new RegExp(r, 'i').test(o.name))) return
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld), p = g.attributes.position
    const pos = Float32Array.from(p.array), idx = g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i)
    // Source normals go into the clustering key so hard edges survive decimation.
    const na = g.attributes.normal
    let nor = na ? Float32Array.from(na.array) : null
    if (nor) {
      const nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld), v = new THREE.Vector3()
      for (let i = 0; i < nor.length; i += 3) { v.set(nor[i], nor[i + 1], nor[i + 2]).applyMatrix3(nm).normalize(); nor[i] = v.x; nor[i + 1] = v.y; nor[i + 2] = v.z }
    }
    const bb = new THREE.Box3().setFromBufferAttribute(p), c = bb.getCenter(new THREE.Vector3())
    items.push({ name: o.name, pos, idx, nor, c, tris: idx.length / 3, size: bb.getSize(new THREE.Vector3()) })
  })
  if (!items.length) throw new Error('no meshes left after drop rules')
  // orientation: rotate about Y so the (rear -> front) direction points +Z
  let yaw = 0
  if (S.front && S.rear) {
    const f = items.filter(i => new RegExp(S.front, 'i').test(i.name)), r = items.filter(i => new RegExp(S.rear, 'i').test(i.name))
    if (f.length && r.length) {
      const avg = (a) => a.reduce((s, i) => s.add(i.c), new THREE.Vector3()).multiplyScalar(1 / a.length)
      const d = avg(f).sub(avg(r)); yaw = Math.atan2(d.x, d.z) // angle of the forward vector from +Z
    }
  }
  yaw += S.rotY || 0
  const rot = new THREE.Matrix4().makeRotationY(-yaw)
  // role assignment + per-role merge
  const roleOf = (it) => { for (const r of S.roles || []) if (new RegExp(r[0], 'i').test(it.name)) return r[1]; return S.defaultRole || 'dark' }
  const total = items.reduce((s, i) => s + i.tris, 0)
  const byRole = new Map()
  for (const it of items) {
    // per-mesh budget proportional to its share, never below a small floor so small parts survive
    let share = Math.max(S.minPart || 24, Math.round(budget * it.tris / total))
    for (const [re, cap] of S.caps || []) if (new RegExp(re, 'i').test(it.name)) share = Math.min(share, cap)
    // Named parts that would otherwise collapse into an unreadable sliver get a
    // per-part floor (e.g. the tank, seat, headlight and gauges on the bike).
    for (const [re, floor] of S.floors || []) if (new RegExp(re, 'i').test(it.name)) share = Math.max(share, floor)
    const w = weld(it.pos, it.idx, it.nor), c = clusterTo(w.pos, w.idx, Math.min(it.tris, share), it.nor)
    const pos = new Float32Array(c.pos); const v = new THREE.Vector3()
    for (let i = 0; i < pos.length; i += 3) { v.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(rot); pos[i] = v.x; pos[i + 1] = v.y; pos[i + 2] = v.z }
    const role = roleOf(it); const a = byRole.get(role) || { pos: [], idx: [] }
    const base = a.pos.length / 3; for (const x of pos) a.pos.push(x); for (const i of c.idx) a.idx.push(i + base); byRole.set(role, a)
  }
  // scale + origin: bottom centre
  const all = new THREE.Box3(); for (const a of byRole.values()) for (let i = 0; i < a.pos.length; i += 3) all.expandByPoint(new THREE.Vector3(a.pos[i], a.pos[i + 1], a.pos[i + 2]))
  const size = all.getSize(new THREE.Vector3()), ctr = all.getCenter(new THREE.Vector3())
  const k = S.length ? S.length / size.z : S.height ? S.height / size.y : S.width ? S.width / size.x : (S.scale || 1)
  const parts = []; let tris = 0
  for (const [role, a] of byRole) {
    const pos = new Float32Array(a.pos.length)
    for (let i = 0; i < pos.length; i += 3) { pos[i] = (a.pos[i] - ctr.x) * k; pos[i + 1] = (a.pos[i + 1] - all.min.y) * k; pos[i + 2] = (a.pos[i + 2] - ctr.z) * k }
    tris += a.idx.length / 3; parts.push({ role, pos, idx: a.idx, nor: normals(pos, a.idx) })
  }
  const dims = size.clone().multiplyScalar(k)
  const glb = writeGLB(parts, { name, tier, srcFile: S.file, tris, size: [+dims.x.toFixed(3), +dims.y.toFixed(3), +dims.z.toFixed(3)], roles: parts.map(p => p.role), rigged, note: S.note || '' })
  // Quality-tiered layout: public/models/<tier>/<slot>.glb
  mkdirSync(OUT + tier, { recursive: true }); writeFileSync(OUT + tier + '/' + name + '.glb', glb)
  return { tris, srcTris: total, kb: +(glb.length / 1024).toFixed(1), dims, roles: parts.map(p => `${p.role}:${p.idx.length / 3}`).join(' '), yawDeg: +(yaw * 57.3).toFixed(0), rigged }
}

if (import.meta.main) {
  const cfg = JSON.parse(readFileSync('tools/models/slots.json', 'utf8')), want = process.argv.slice(2)
  const names = Object.keys(cfg).filter(n => !n.startsWith('_') && (!want.length || want.includes(n)))
  const fractions = cfg._lod || { low: 0.28, med: 0.6, high: 1 }
  const manifest = {
    _about: 'slot -> graphics tier -> glb. Replace a file with your own .glb of the same slot (forward +Z, metres, origin at the bottom centre); missing tiers fall back to the next best one.',
    tiers: Object.keys(fractions), slots: {}
  }
  for (const n of names) {
    const S = cfg[n]
    try {
      // FBX parsing is the slow part; parse once, then decimate to each budget.
      const root = loadSource(SRC + S.file); root.updateMatrixWorld(true)
      const variants = {}, line = []
      let hi = null
      for (const [tier, frac] of Object.entries(fractions)) {
        const budget = S.tiers && S.tiers[tier] ? S.tiers[tier] : Math.max(24, Math.round((S.tris || 1000) * frac))
        const r = convert(n, S, root, budget, tier)
        variants[tier] = { file: tier + '/' + n + '.glb', tris: r.tris, kb: r.kb }
        if (tier === 'high' || !hi) hi = r
        line.push(`${tier.padEnd(4)} ${String(r.tris).padStart(5)}t/${String(r.kb).padStart(5)}kb`)
      }
      // `file` keeps pointing at the cheapest variant for older single-file readers.
      manifest.slots[n] = { file: variants[manifest.tiers[0]].file, enabled: true, variants, size: hi.dims.toArray().map(v => +v.toFixed(2)), tris: hi.tris, kb: hi.kb }
      if (hi.rigged) manifest.slots[n].rig = true
      console.log(`OK   ${n.padEnd(7)} ${String(hi.srcTris).padStart(6)} -> ${line.join('  ')}  ${hi.dims.x.toFixed(2)}x${hi.dims.y.toFixed(2)}x${hi.dims.z.toFixed(2)} m  yaw ${hi.yawDeg}  [${hi.roles}]${hi.rigged ? '  RIG DETECTED (baked static)' : ''}`)
    } catch (e) { console.log(`FAIL ${n.padEnd(7)} ${e.message}`) }
  }
  // merge into the existing manifest so converting one slot does not erase the others
  let prev = {}; try { prev = JSON.parse(readFileSync(OUT + 'manifest.json', 'utf8')).slots || {} } catch (e) {}
  manifest.slots = { ...prev, ...manifest.slots }
  writeFileSync(OUT + 'manifest.json', JSON.stringify(manifest, null, 1))
}

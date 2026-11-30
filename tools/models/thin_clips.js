// Thin dense animation keyframes inside GLB files, in place, without changing
// how they play back.
//   bun tools/models/thin_clips.js public/models/cast/*.glb [--eps-deg 0.25] [--out DIR] [--dry]
// A key is dropped only if the straight line (slerp for rotations, lerp for
// translation/scale) between the surrounding KEPT keys reproduces it within
// the tolerance: 0.25 degrees for rotation, 0.5 mm for translation, 0.0005 for
// scale. Constant tracks collapse to 2 keys. The script re-measures the result
// against the original at 30 Hz and refuses to write a file whose worst-case
// error exceeds the tolerance by more than 2x.
// The cast GLBs are mocap exports at 30 fps, so most keys are redundant.
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const flag = (n, d) => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v }
const DRY = args.includes('--dry'); if (DRY) args.splice(args.indexOf('--dry'), 1)
const EPS_DEG = Number(flag('--eps-deg', 0.25))
const OUT = flag('--out', null)
const files = args.filter((a) => a.endsWith('.glb'))
if (!files.length) { console.error('usage: bun tools/models/thin_clips.js file.glb … [--eps-deg 0.25] [--out DIR] [--dry]'); process.exit(2) }

const COMP = { 5126: 4, 5123: 2, 5125: 4, 5121: 1, 5120: 1, 5122: 2 }
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16, MAT3: 9, MAT2: 4 }

function parse(buf) {
  const jl = buf.readUInt32LE(12)
  const json = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'))
  const bin = buf.slice(20 + jl + 8)
  return { json, bin }
}
function pack(json, bin) {
  let jb = Buffer.from(JSON.stringify(json), 'utf8')
  jb = Buffer.concat([jb, Buffer.alloc((4 - (jb.length % 4)) % 4, 0x20)])
  const bb = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)])
  const total = 12 + 8 + jb.length + 8 + bb.length
  const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8)
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b }
  return Buffer.concat([h, ch(jb.length, 0x4e4f534a), jb, ch(bb.length, 0x004e4942), bb])
}
function readAcc(json, bin, i) {
  const a = json.accessors[i], v = json.bufferViews[a.bufferView], n = NCOMP[a.type]
  const off = (v.byteOffset || 0) + (a.byteOffset || 0)
  if (a.componentType !== 5126) throw new Error('animation accessor is not float32')
  const out = new Float32Array(a.count * n)
  const stride = v.byteStride || n * 4
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = bin.readFloatLE(off + k * stride + c * 4)
  return out
}

function slerpInto(out, a, ai, b, bi, t) {
  let ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3]
  let bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3]
  let d = ax * bx + ay * by + az * bz + aw * bw
  if (d < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; d = -d }
  let s0, s1
  if (d > 0.9995) { s0 = 1 - t; s1 = t } else { const th = Math.acos(d), sn = Math.sin(th); s0 = Math.sin((1 - t) * th) / sn; s1 = Math.sin(t * th) / sn }
  out[0] = s0 * ax + s1 * bx; out[1] = s0 * ay + s1 * by; out[2] = s0 * az + s1 * bz; out[3] = s0 * aw + s1 * bw
}
const qAngle = (p, pi, q, qi) => {
  const d = Math.abs(p[pi] * q[qi] + p[pi + 1] * q[qi + 1] + p[pi + 2] * q[qi + 2] + p[pi + 3] * q[qi + 3]) / (Math.hypot(p[pi], p[pi + 1], p[pi + 2], p[pi + 3]) * Math.hypot(q[qi], q[qi + 1], q[qi + 2], q[qi + 3]))
  return 2 * Math.acos(Math.min(1, d))
}

// greedy thinning: returns the indices of kept keys
function thin(times, vals, n, kind, tol) {
  const cnt = times.length
  if (cnt <= 2) return [...Array(cnt).keys()]
  const tmp = new Float32Array(4)
  const err = (i, j, k) => {
    const t = (times[k] - times[i]) / (times[j] - times[i] || 1)
    if (kind === 'rotation') { slerpInto(tmp, vals, i * 4, vals, j * 4, t); return qAngle(tmp, 0, vals, k * 4) }
    let m = 0; for (let c = 0; c < n; c++) m = Math.max(m, Math.abs(vals[i * n + c] + (vals[j * n + c] - vals[i * n + c]) * t - vals[k * n + c])); return m
  }
  const keep = [0]; let i = 0
  while (i < cnt - 1) {
    let j = i + 1
    // extend the segment while every skipped key stays within tolerance
    while (j + 1 < cnt) {
      let ok = true
      for (let k = i + 1; k <= j; k++) if (err(i, j + 1, k) > tol) { ok = false; break }
      if (!ok) break
      j++
    }
    keep.push(j); i = j
  }
  return keep
}

// worst-case error of the thinned track vs the original, sampled at every original key time
function measure(times, vals, n, kind, kept, newTimes, newVals) {
  let worst = 0; const tmp = new Float32Array(4); let seg = 0
  for (let k = 0; k < times.length; k++) {
    const t = times[k]
    while (seg < newTimes.length - 2 && newTimes[seg + 1] < t) seg++
    const t0 = newTimes[seg], t1 = newTimes[Math.min(seg + 1, newTimes.length - 1)]
    const u = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0
    if (kind === 'rotation') { slerpInto(tmp, newVals, seg * 4, newVals, Math.min(seg + 1, newTimes.length - 1) * 4, u); worst = Math.max(worst, qAngle(tmp, 0, vals, k * 4)) }
    else { let m = 0; for (let c = 0; c < n; c++) m = Math.max(m, Math.abs(newVals[seg * n + c] + (newVals[Math.min(seg + 1, newTimes.length - 1) * n + c] - newVals[seg * n + c]) * u - vals[k * n + c])); worst = Math.max(worst, m) }
  }
  return worst
}

function thinFile(file) {
  const buf = fs.readFileSync(file)
  const { json, bin } = parse(buf)
  if (!json.animations || !json.animations.length) return { file, skipped: 'no animations' }
  const tol = { rotation: EPS_DEG * Math.PI / 180, translation: 0.0005, scale: 0.0005 }
  const stats = { rotation: [0, 0, 0], translation: [0, 0, 0], scale: [0, 0, 0] } // before, after, worst
  const timeCache = new Map()
  const newData = [] // {accessor index, Float32Array}
  const dedupe = new Map()
  const origAccessorCount = json.accessors.length
  const usedAcc = new Set()
  for (const an of json.animations) {
    const pathOf = new Map(an.channels.map((c) => [c.sampler, c.target.path]))
    an.samplers.forEach((s, si) => {
      const path = pathOf.get(si)
      if (!stats[path]) return // weights (morph targets): leave untouched
      const kind = path
      const n = NCOMP[json.accessors[s.output].type]
      const times = readAcc(json, bin, s.input), vals = readAcc(json, bin, s.output)
      const keep = thin(times, vals, n, kind, tol[kind])
      const nt = Float32Array.from(keep.map((k) => times[k]))
      const nv = new Float32Array(keep.length * n)
      keep.forEach((k, idx) => { for (let c = 0; c < n; c++) nv[idx * n + c] = vals[k * n + c] })
      const worst = measure(times, vals, n, kind, keep, nt, nv)
      stats[kind][0] += times.length; stats[kind][1] += keep.length; stats[kind][2] = Math.max(stats[kind][2], worst)
      // identical arrays (very common: constant tracks, shared timelines) share one accessor
      const share = (arr, type, extra) => {
        const key = type + ':' + Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength).toString('base64')
        if (dedupe.has(key)) return dedupe.get(key)
        const idx = json.accessors.length
        json.accessors.push({ componentType: 5126, count: arr.length / NCOMP[type], type, ...extra })
        newData.push({ idx, data: arr }); dedupe.set(key, idx); return idx
      }
      const tIdx = share(nt, 'SCALAR', { min: [nt[0]], max: [nt[nt.length - 1]] })
      const oIdx = share(nv, json.accessors[s.output].type, {})
      s.input = tIdx; s.output = oIdx
    })
  }
  // ---- rebuild the file compactly ------------------------------------------
  // 1. the accessors that are still used, renumbered so no dead entries remain
  const live = new Set()
  for (const m of json.meshes || []) for (const p of m.primitives) {
    Object.values(p.attributes).forEach((i) => live.add(i)); if (p.indices !== undefined) live.add(p.indices)
    for (const t of p.targets || []) Object.values(t).forEach((i) => live.add(i))
  }
  for (const sk of json.skins || []) if (sk.inverseBindMatrices !== undefined) live.add(sk.inverseBindMatrices)
  for (const an of json.animations) for (const sm of an.samplers) { live.add(sm.input); live.add(sm.output) }
  const remap = new Map(); const accessors = []
  json.accessors.forEach((a, i) => { if (live.has(i)) { remap.set(i, accessors.length); accessors.push(a) } })
  const R = (i) => remap.get(i)
  for (const m of json.meshes || []) for (const p of m.primitives) {
    for (const k of Object.keys(p.attributes)) p.attributes[k] = R(p.attributes[k])
    if (p.indices !== undefined) p.indices = R(p.indices)
    for (const t of p.targets || []) for (const k of Object.keys(t)) t[k] = R(t[k])
  }
  for (const sk of json.skins || []) if (sk.inverseBindMatrices !== undefined) sk.inverseBindMatrices = R(sk.inverseBindMatrices)
  for (const an of json.animations) for (const sm of an.samplers) { sm.input = R(sm.input); sm.output = R(sm.output) }
  const fresh = new Map(newData.map((d) => [R(d.idx), d.data]))
  // 2. keep each still-used old bufferView (meshes, images, skin) once, then ONE shared view for all animation data
  const parts = []; let offset = 0
  const push = (b) => { const pad = (4 - (offset % 4)) % 4; if (pad) { parts.push(Buffer.alloc(pad)); offset += pad } const o = offset; parts.push(b); offset += b.length; return o }
  const usedViews = new Set()
  accessors.forEach((a, i) => { if (!fresh.has(i) && a.bufferView !== undefined) usedViews.add(a.bufferView) })
  for (const im of json.images || []) if (im.bufferView !== undefined) usedViews.add(im.bufferView)
  const viewMap = new Map(); const views = []
  json.bufferViews.forEach((v, i) => {
    if (!usedViews.has(i)) return
    const o = push(bin.slice(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength))
    viewMap.set(i, views.length); views.push({ ...v, buffer: 0, byteOffset: o })
  })
  const animViewIndex = views.length
  const animStart = push(Buffer.alloc(0)) // aligned start of the shared animation view
  let animLen = 0
  accessors.forEach((a, i) => {
    if (fresh.has(i)) {
      const d = fresh.get(i); const b = Buffer.from(d.buffer, d.byteOffset, d.byteLength)
      const rel = (4 - (animLen % 4)) % 4; if (rel) { parts.push(Buffer.alloc(rel)); offset += rel; animLen += rel }
      a.bufferView = animViewIndex; a.byteOffset = animLen
      parts.push(b); offset += b.length; animLen += b.length
    } else if (a.bufferView !== undefined) a.bufferView = viewMap.get(a.bufferView)
  })
  views.push({ buffer: 0, byteOffset: animStart, byteLength: animLen })
  for (const im of json.images || []) if (im.bufferView !== undefined) im.bufferView = viewMap.get(im.bufferView)
  json.accessors = accessors; json.bufferViews = views
  const binOut = Buffer.concat(parts)
  json.buffers = [{ byteLength: binOut.length }]
  const out = pack(json, binOut)
  return { file, before: buf.length, after: out.length, stats, out }
}

let tb = 0, ta = 0, bad = 0
for (const f of files) {
  const r = thinFile(f)
  if (r.skipped) { console.log(path.basename(f).padEnd(16), 'skipped:', r.skipped); continue }
  const rotWorstDeg = r.stats.rotation[2] * 180 / Math.PI
  const ok = rotWorstDeg <= EPS_DEG * 2 && r.stats.translation[2] <= 0.001 && r.stats.scale[2] <= 0.001
  tb += r.before; ta += r.after
  console.log(path.basename(f).padEnd(16), (r.before / 1048576).toFixed(2) + ' -> ' + (r.after / 1048576).toFixed(2) + ' MB',
    '| rot keys', r.stats.rotation[0], '->', r.stats.rotation[1], 'worst', rotWorstDeg.toFixed(3) + '°',
    '| trans', r.stats.translation[0], '->', r.stats.translation[1], '| scale', r.stats.scale[0], '->', r.stats.scale[1], ok ? '' : ' REFUSED (error too high)')
  if (!ok) { bad++; continue }
  if (!DRY) { const dest = OUT ? path.join(OUT, path.basename(f)) : f; if (OUT) fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(dest, r.out) }
}
console.log(`total ${(tb / 1048576).toFixed(1)} -> ${(ta / 1048576).toFixed(1)} MB${DRY ? '  [dry run, nothing written]' : ''}${bad ? `  (${bad} refused)` : ''}`)
process.exit(bad ? 1 : 0)

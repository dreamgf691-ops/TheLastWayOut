// Indian-forest kit: instanced trees, peepal, banyan, bamboo, undergrowth, rocks
import * as THREE from 'three'
import { withPBR } from './pbr.js'
import { tex } from './textures.js'
import { RNG, nearestOnPoly, noise2 } from '../core/util.js'
import { markShared } from '../core/resources.js'

const mat = (o) => withPBR(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, ...o }))
let _geo
function geos() {
  if (_geo) return _geo
  const trunk = new THREE.CylinderGeometry(0.55, 1, 1, 6, 1); trunk.translate(0, 0.5, 0)
  const blob = new THREE.IcosahedronGeometry(1, 1); const p = blob.attributes.position, r = new RNG(3)
  for (let i = 0; i < p.count; i++) { const k = 0.78 + r.next() * 0.44; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k) }
  blob.computeVertexNormals()
  const card = new THREE.PlaneGeometry(1, 1); card.translate(0, 0.5, 0)
  const rock = new THREE.IcosahedronGeometry(1, 1); const rp = rock.attributes.position
  for (let i = 0; i < rp.count; i++) { const k = 0.7 + r.next() * 0.5; rp.setXYZ(i, rp.getX(i) * k * 1.2, rp.getY(i) * k * 0.7, rp.getZ(i) * k) } rock.computeVertexNormals()
  return (_geo = { trunk: markShared(trunk), blob: markShared(blob), card: markShared(card), rock: markShared(rock) })
}

function makeInstances(group, geo, material, mats, colors, shadow = false) {
  const m = new THREE.InstancedMesh(geo, material, mats.length)
  mats.forEach((mm, i) => { m.setMatrixAt(i, mm); if (colors) m.setColorAt(i, colors[i]) })
  m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true
  m.castShadow = shadow; m.receiveShadow = false
  // Static transforms: a real bounding sphere lets the renderer skip whole
  // forests that are behind the camera instead of submitting every instance.
  m.frustumCulled = true; if (m.computeBoundingSphere) m.computeBoundingSphere()
  // Mark every forest instance so the seam-clear pass (game.js) can hide the
  // ones that land on a neighbouring level's trail after a chapter handoff.
  m.userData.forestInstance = true
  group.add(m); return m
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3()
const mtx = (x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => { _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz); return new THREE.Matrix4().compose(_p, _q, _s) }

// scatter dense forest around trails. opts: {bounds:[x0,z0,x1,z1], trails:[{pts,hw}], density, seed, wrapZ:{z0,z1}, avoid:[{x,z,r}], walk, tint}
export function scatterForest(G, opts) {
  const g = geos(), r = new RNG(opts.seed || 1), group = new THREE.Group()
  const [x0, z0, x1, z1] = opts.bounds, dens = (opts.density || 0.05) * G.cfg.density
  const area = (x1 - x0) * (z1 - z0), N = Math.floor(area * dens)
  // Chunk instances into spatial cells. One forest-wide InstancedMesh has a
  // region-sized bounding sphere, so it is effectively never culled. Small
  // per-cell groups let the frame loop hide distant vegetation entirely.
  // Cell size is a tuning knob, not a free win: on the HD 620 baseline, 50 m cells cut
  // triangles 13-58% but raised draw calls (283->477) and CPU submit time with no
  // change in GPU time (frame is fragment-bound). Kept at 200 until fill cost is fixed.
  const CELL = 200, chunks = new Map()
  const bucket = (x, z) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), k = cx + ',' + cz
    let b = chunks.get(k)
    if (!b) { b = { x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL, tr: [], cn: [], cc: [], lf: [], fm: [], gm: [], bushM: [], rocks: [] }; chunks.set(k, b) }
    return b
  }
  // 'natural' mode breaks the straight rank of trees beside a path (a fixed
  // clearance radius makes two tidy walls) by modulating that clearance with
  // noise, and uses a jittered grid so trees never coincide or leave big holes.
  const natural = opts.mode === 'natural'
  // Auto-exclude every building footprint on the level, so no tree ever grows
  // through a house (a hard-won bug: trees were appearing in the bedroom).
  const houseAvoid = []
  if (opts.level) {
    const houses = [...(opts.level.doorHouses || []), opts.level.house].filter(Boolean)
    for (const h of houses) if (typeof h.x === 'number' && typeof h.z === 'number') {
      houseAvoid.push({ x: h.x, z: h.z, r: Math.max(h.w || 6, h.d || 6) * 0.75 + 3 })
    }
  }
  const noGo = [...(opts.avoid || []), ...houseAvoid]
  // Cheap AABB reject before the O(segments) polyline projection. With a
  // 73-point forest trail and ~10k undergrowth samples this was the bulk of
  // level-build time on slower machines.
  const trailBoxes = (opts.trails || []).map(t => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (const p of t.pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z }
    const pad = t.hw + 6
    return { x0: x0 - pad, z0: z0 - pad, x1: x1 + pad, z1: z1 + pad, t }
  })
  // `m` = extra clearance from a trail. `useAvoid` = respect the tree-exclusion
  // bubbles (buildings, camp clearing). Undergrowth passes useAvoid against only
  // the BUILDING footprints: the big 30 m camp bubble is there to keep TREES out
  // of the clearing, but reusing it for grass/fem left a bald brown coin with no
  // ground cover at all. Grass belongs everywhere a tree does not.
  const houseBubbles = houseAvoid
  const farFromTrails = (x, z, m, bubbles = noGo) => {
    // Wider, noise-modulated clearance keeps real breathing space beside paths
    // instead of two tidy walls of trees closing in on the rider.
    const wob = natural ? (noise2(x * 0.03, z * 0.03) + 1) * 3.2 : 0
    for (const b of trailBoxes) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && nearestOnPoly(b.t.pts, x, z).d < b.t.hw + m + wob) return false
    for (const a of bubbles) if (Math.hypot(x - a.x, z - a.z) < a.r) return false
    return true
  }
  // `minKeep` raises the floor of the glade mask. Undergrowth needs a higher
  // floor than trees: trees want open glades, but the GROUND should still have
  // grass and ferns in them — bare dirt with no cover at all is what read as a
  // stamped circle. `noiseScale` changes the patchiness so undergrowth clumps
  // differently from the canopy (ground cover is finer-grained than groves).
  /** @param {number} count @param {number} gap @param {{minKeep?: number, noiseScale?: number}} [opts2] */
  const samplePoints = (count, gap, opts2 = {}) => {
    const minKeep = opts2.minKeep === undefined ? 0 : opts2.minKeep
    const ns = opts2.noiseScale || 1
    if (!natural) { const a = []; for (let i = 0; i < count; i++) a.push([r.range(x0, x1), r.range(z0, z1)]); return a }
    const spacing = Math.max(gap, Math.sqrt(area / Math.max(1, count)) * 0.85)
    const cols = Math.ceil((x1 - x0) / spacing), rows = Math.ceil((z1 - z0) / spacing), out = []
    // Large-scale glades: broad, low-frequency noise carves open meadows and
    // clearings through the forest so it reads as a real wood with breathing
    // room, not a uniform tree wall. Combined with the finer clump noise below,
    // this gives dense groves AND open ground — the "not too clustered, not too
    // symmetric" look of a real forest edge.
    for (let cz = 0; cz < rows; cz++) for (let cx = 0; cx < cols; cx++) {
      const x = x0 + (cx + 0.15 + r.next() * 0.7) * spacing, z = z0 + (cz + 0.15 + r.next() * 0.7) * spacing
      if (x > x1 || z > z1) continue
      // broad glade mask: 0..1, below ~0.35 is open ground
      const glade = noise2(x * 0.008 * ns + 31, z * 0.008 * ns - 17)
      // fine clump mask: small groups of trees, gaps between them
      const clump = noise2(x * 0.02 * ns, z * 0.02 * ns)
      const keep = Math.max(minKeep, (glade * 0.75 + clump * 0.35) - 0.18)
      if (r.next() > keep) continue
      out.push([x, z])
    }
    return out
  }
  const col = new THREE.Color()
  const ground = (x, z) => (opts.level && opts.level.groundY ? opts.level.groundY(x, z) : 0)
  const place = (x, z, dz = 0) => {
    const b = bucket(x, z + dz)
    const s = r.range(0.8, 1.5)
    // Height variety is what stops a wood reading as a lawn ornament: a few
    // emergent trees, a majority of mid-size, and saplings between them.
    const species = r.next()
    const emergent = species > 0.82
    const sapling = species < 0.16
    const h = (emergent ? r.range(12, 17) : sapling ? r.range(4.5, 7) : r.range(8, 12)) * s
    const tw = r.range(0.2, 0.36) * s * (sapling ? 0.6 : 1)
    const gy = ground(x, z + dz)
    const trunkH = h * (emergent ? 0.5 : 0.58)
    b.tr.push(mtx(x, gy, z + dz, tw, trunkH, tw, r.range(0, 6.28), r.range(-0.04, 0.04), r.range(-0.04, 0.04)))
    // Two or three limbs breaking out of the upper trunk. Real trees fork; a
    // bare cylinder topped with balls is the classic "lollipop" that reads
    // wrong from every angle.
    const nb = sapling ? 1 : 2 + (r.next() < 0.4 ? 1 : 0)
    for (let k = 0; k < nb; k++) {
      const a = r.range(0, 6.28), len = trunkH * r.range(0.34, 0.55)
      b.tr.push(mtx(x, gy + trunkH * r.range(0.55, 0.8), z + dz, tw * 0.5, len, tw * 0.5, a, Math.sin(a) * 0.75, -Math.cos(a) * 0.75))
    }
    // Crown: blobs clustered AROUND a centre at varied heights and radii, not
    // three balls stacked straight up. This is what makes the canopy read as
    // a mass of leaves rather than a painted topiary. Kept to 3-4 blobs (the
    // same triangle budget as the old 3, but distributed in 3D instead of
    // stacked) so the weak-laptop frame cost does not rise.
    const cr = (emergent ? r.range(2.2, 3.2) : sapling ? r.range(1.1, 1.7) : r.range(1.7, 2.8)) * s
    const cy = gy + h * r.range(0.72, 0.8)
    const nBlob = sapling ? 2 : 3 + (r.next() < 0.35 ? 1 : 0)
    for (let k = 0; k < nBlob; k++) {
      const a = r.range(0, 6.28), rad = cr * r.range(0, 0.55)
      const dy = r.range(-0.3, 0.4) * cr
      const bs = cr * r.range(0.62, 0.95)
      b.cn.push(mtx(x + Math.cos(a) * rad, cy + dy, z + dz + Math.sin(a) * rad, bs, bs * r.range(0.72, 0.9), bs, r.range(0, 6)))
      col.setHSL(0.25 + r.range(-0.04, 0.05), r.range(0.34, 0.48), r.range(0.16, 0.3)); b.cc.push(col.clone())
    }
    // Leafy silhouette: crossed foliage cards around the crown break up the
    // remaining ball outline, and a few hang low under the canopy edge.
    const nCard = sapling ? 3 : 5
    for (let k = 0; k < nCard; k++) {
      const a = r.range(0, 6.28), rad = cr * r.range(0.35, 1.05)
      // lower cards flare outward so the crown reads as a canopy, not a ball
      const low = k >= nCard - 2 ? 0.16 : 0
      b.lf.push(mtx(x + Math.cos(a) * rad * (1 + low), cy + cr * r.range(-0.55, 0.45) - low * cr, z + dz + Math.sin(a) * rad * (1 + low), cr * r.range(0.7, 1.05), cr * r.range(0.7, 1.0), 1, a, r.range(-0.5, 0.2)))
    }
    if (opts.walk && (opts.allTrees || nearestOnPoly(opts.trails[0].pts, x, z).d < (opts.trails[0].hw + 14))) {
      // Never let a trunk collider reach inside a walking corridor. A tree may
      // stand visually close to the path, but its solid radius is capped so the
      // walkable tube (hw minus the player radius) always stays at least this
      // wide. Without the cap, tree circles on both sides of a narrow trail
      // pinched it shut after the corridor clamp pushed the player back into
      // them — the "stuck in the forest path" bug where you oscillate forever.
      let tr = tw * 1.05 + 0.1
      if (opts.trails) for (const t of opts.trails) {
        const n = nearestOnPoly(t.pts, x, z)
        // Leave ~1.2 m of clear walking width beyond the mover radius (0.33 m).
        const room = n.d - t.hw
        if (room < tr + 0.33 + 1.2) tr = Math.max(0.12, room - 0.33 - 1.2)
      }
      opts.walk.circle(x, z + dz, tr)
      // Near a trail, big trunks also get a real Cannon body so a fast bike
      // cannot clip through them (walk circles are 2D walk blockers only).
      if (opts.level && tw > 0.3 && opts.trails && opts.trails[0] &&
          nearestOnPoly(opts.trails[0].pts, x, z).d < opts.trails[0].hw + 5)
        opts.level.solid(x - tw, z + dz - tw, x + tw, z + dz + tw, 3.2)
    }
  }
  const wrap = opts.wrapZ
  // Minimum-distance spacing so two mature trunks never stand on top of each
  // other (the old sampler could put trees 1 m apart, which reads as a packed
  // painted wall). A coarse hashed grid holds accepted tree centres; a new tree
  // must keep MIN_GAP from every accepted one in its neighbourhood.
  const MIN_GAP = opts.minGap || 5.0
  /** @type {Map<string, [number, number][]>} */
  const gapCells = new Map()
  /** @param {number} gx @param {number} gz */
  const gk = (gx, gz) => gx + ',' + gz
  /** @param {number} x @param {number} z */
  const tooClose = (x, z) => {
    const gx = Math.round(x / MIN_GAP), gz = Math.round(z / MIN_GAP)
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const list = gapCells.get(gk(gx + dx, gz + dz)); if (!list) continue
      for (const [px, pz] of list) if ((x - px) * (x - px) + (z - pz) * (z - pz) < MIN_GAP * MIN_GAP) return true
    }
    return false
  }
  /** @param {number} x @param {number} z */
  const mark = (x, z) => {
    const gx = Math.round(x / MIN_GAP), gz = Math.round(z / MIN_GAP), k = gk(gx, gz)
    let list = gapCells.get(k); if (!list) gapCells.set(k, list = []); list.push([x, z])
  }
  for (const [x, z] of samplePoints(N, 4.2)) {
    if (!farFromTrails(x, z, 1.4)) continue
    if (tooClose(x, z)) continue
    place(x, z); mark(x, z)
    if (wrap && !natural) { const per = wrap.z1 - wrap.z0; place(x, z, per); place(x, z, -per) }
  }
  // undergrowth (ferns, grass cards, bushes) — the ground layer between trees.
  // Ground cover has its OWN density. It used to be area*0.018*TREE density, so
  // a sparse-tree level (the camp, density 0.028) got ~56 tufts across 100 000
  // m² and the ground read as bare dirt. Cover is cheap (flat alpha cards) and
  // must not scale down with how few trees there are.
  const U = Math.floor(area * 0.05 * (G.cfg.density || 1))
  // Trails flagged `treesOnly` exist purely to keep TREES off a wide shoulder
  // (the camp entry). Grass and ferns must still grow there, otherwise the
  // clearing centre is stripped bare by a clearance band that was never meant
  // to hide the ground.
  const coverBoxes = trailBoxes.filter(b => !b.t.treesOnly)
  /** @param {number} x @param {number} z @param {number} m @returns {boolean} */
  const farFromCover = (x, z, m) => {
    const wob = natural ? (noise2(x * 0.03, z * 0.03) + 1) * 3.2 : 0
    for (const b of coverBoxes) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && nearestOnPoly(b.t.pts, x, z).d < b.t.hw * 0.55 + m + wob) return false
    for (const a of houseBubbles) if (Math.hypot(x - a.x, z - a.z) < a.r) return false
    return true
  }
  for (const [x, z] of samplePoints(U, 1.4, { minKeep: 0.34, noiseScale: 2.2 })) {
    // Undergrowth only avoids BUILDINGS and the walking surface itself, not the
    // wide TREE clearance or the big camp bubble — so the clearing keeps grass
    // and ferns at its edge and scattered tufts inside, instead of a bald disc.
    if (!farFromCover(x, z, 0.5)) continue
    const dzs = wrap ? [0, wrap.z1 - wrap.z0, wrap.z0 - wrap.z1] : [0]
    const kind = r.next(), s = r.range(0.7, 1.7), ry = r.range(0, 6.28)
    for (const dz of dzs) {
      const b = bucket(x, z + dz), gy = ground(x, z + dz)
      // Ground cover sits just ABOVE any clearing/ash disc drawn over the
      // terrain (those discs are at ~0.013). Without this, ferns and grass were
      // rendered under the disc and a campsite looked like bare stamped dirt.
      const cy = gy + (opts.coverY === undefined ? 0.022 : opts.coverY)
      if (kind < 0.4) b.fm.push(mtx(x, cy, z + dz, s * 1.3, s * 1.0, s * 1.3, ry))
      else if (kind < 0.85) b.gm.push(mtx(x, cy, z + dz, s * 1.1, s * 0.9, s * 1.1, ry))
      // Flatten the shrub instances: upright icosahedra read as green balls.
      else b.bushM.push(mtx(x, cy + 0.16 * s, z + dz, 1.5 * s, 0.3 * s, 1.2 * s, ry))
    }
  }
  const trunkMat = mat({ map: tex.bark(), color: opts.tint || 0xffffff }), leafMat = mat({ map: tex.leaf(), color: 0xffffff })
  const rockMat = mat({ map: tex.stone('#7d7c72'), roughness: 1 })
  const cardMat = (t) => new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 })
  // One material per card type for the whole forest (not per chunk).
  const fernMat = cardMat(tex.fern()), grassMat = cardMat(tex.grassBlades()), foliageMat = cardMat(tex.foliage())
  const card2 = (cg, arr, material) => {
    if (!arr.length) return
    makeInstances(cg, g.card, material, arr.map(m => m.clone()))
    const q90 = new THREE.Matrix4().makeRotationY(Math.PI / 2)
    makeInstances(cg, g.card, material, arr.map(m => m.clone().multiply(q90)))
  }
  // Rocks are bucketed like everything else so they cull with their cell.
  for (let i = 0; i < area * 0.0035; i++) {
    const x = r.range(x0, x1), z = r.range(z0, z1)
    if (!farFromTrails(x, z, 0.8)) continue
    const s = r.range(0.3, 1.0)
    bucket(x, z).rocks.push(mtx(x, ground(x, z) + s * 0.2, z, s, s, s, r.range(0, 6)))
    if (wrap) {
      const per = wrap.z1 - wrap.z0
      bucket(x, z + per).rocks.push(mtx(x, ground(x, z + per) + s * 0.2, z + per, s, s, s, 1))
      bucket(x, z - per).rocks.push(mtx(x, ground(x, z - per) + s * 0.2, z - per, s, s, s, 2))
    }
  }
  const vegChunks = []
  for (const b of chunks.values()) {
    const cg = new THREE.Group()
    if (b.tr.length) { const im = makeInstances(cg, g.trunk, trunkMat, b.tr, null, true); im.userData.trunk = true }
    if (b.cn.length) makeInstances(cg, g.blob, leafMat, b.cn, b.cc, true)
    card2(cg, b.fm, fernMat); card2(cg, b.gm, grassMat); card2(cg, b.lf, foliageMat)
    if (b.bushM.length) makeInstances(cg, g.blob, leafMat, b.bushM)
    if (b.rocks.length) makeInstances(cg, g.rock, rockMat, b.rocks)
    if (!cg.children.length) continue
    group.add(cg)
    vegChunks.push({ group: cg, x: b.x, z: b.z })
  }
  group.userData.vegChunks = vegChunks
  return group
}

// -------- hero trees --------
export function makePeepal(scale = 1) {
  const g = new THREE.Group(), r = new RNG(21)
  const bark = mat({ map: tex.barkLight(), color: 0xd8d0c4 }), leaf = mat({ map: tex.leaf(), color: 0xb8e08a })
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.15, 5.5, 8, 2), bark); trunk.position.y = 2.75; trunk.castShadow = true; g.add(trunk)
  for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28, b = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.6, 6), bark); b.position.set(Math.cos(a) * 1.0, 0.7, Math.sin(a) * 1.0); b.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4); g.add(b) }
  const brs = []
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * 6.28 + r.range(-0.3, 0.3), len = r.range(4, 6.4), br = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.38, len, 7), bark)
    br.position.set(Math.cos(a) * len * 0.35, 5.2 + len * 0.2, Math.sin(a) * len * 0.35); br.rotation.set(Math.sin(a) * 1.0, 0, -Math.cos(a) * 1.0); br.castShadow = true; g.add(br)
    const tipx = Math.cos(a) * len * 0.78, tipz = Math.sin(a) * len * 0.78
    for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r.range(2.1, 3.0), 1), leaf); b.position.set(tipx * r.range(0.8, 1.1) + r.range(-1, 1), 7.2 + len * 0.25 + r.range(-0.6, 1.0), tipz * r.range(0.8, 1.1) + r.range(-1, 1)); b.scale.y = 0.72; g.add(b) }
  }
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(3.2, 1), leaf); crown.position.y = 9.2; crown.scale.y = 0.7; g.add(crown)
  // chabutra (stone platform) with sindoor-smeared stones, red thread, diya
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.1, 0.45, 14), mat({ map: tex.stone('#9a968a') })); plat.position.y = 0.22; plat.receiveShadow = true; g.add(plat)
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), mat({ color: '#a8321e' })); s.scale.y = 1.3; s.position.set(1.3 + i * 0.28, 0.58, -0.4 + i * 0.35); g.add(s) }
  const thread = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.16, 0.18, 14, 1, true), new THREE.MeshBasicMaterial({ color: '#c0261c', side: THREE.DoubleSide })); thread.position.y = 1.8; g.add(thread)
  const thread2 = thread.clone(); thread2.position.y = 2.0; thread2.scale.set(1.01, 1, 1.01); g.add(thread2)
  g.scale.setScalar(scale); return g
}

export function makeBanyan(scale = 1) {
  const g = new THREE.Group(), r = new RNG(5)
  const bark = mat({ map: tex.bark(), color: 0xc8c0b0 }), leaf = mat({ map: tex.leaf(), color: 0xa8d078 })
  const main = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.9, 6, 8, 2), bark); main.position.y = 3; g.add(main)
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28, len = r.range(6, 9), br = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.55, len, 7), bark); br.position.set(Math.cos(a) * len * 0.38, 6.2 + len * 0.15, Math.sin(a) * len * 0.38); br.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2); g.add(br)
    const tx = Math.cos(a) * len * 0.82, tz = Math.sin(a) * len * 0.82
    for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r.range(2.6, 3.8), 1), leaf); b.position.set(tx + r.range(-1.5, 1.5), 8 + r.range(-0.5, 1.5), tz + r.range(-1.5, 1.5)); b.scale.y = 0.65; g.add(b) }
    // aerial roots (prop roots) hanging from branches, some reaching ground
    for (let k = 0; k < 6; k++) { const rl = k < 3 ? 7.3 : r.range(2.5, 5), rx = tx * r.range(0.4, 0.95) + r.range(-.6, .6), rz = tz * r.range(0.4, 0.95) + r.range(-.6, .6); const root = new THREE.Mesh(new THREE.CylinderGeometry(0.035 + (k < 3 ? 0.07 : 0), 0.05 + (k < 3 ? 0.08 : 0), rl, 5), bark); root.position.set(rx, k < 3 ? rl / 2 : 7.6 - rl / 2, rz); g.add(root) }
  }
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(4.2, 1), leaf); crown.position.y = 9.6; crown.scale.y = 0.6; g.add(crown)
  g.scale.setScalar(scale); return g
}

function makeBambooClump(G, opts = {}) {
  const r = new RNG(opts.seed || 8), n = opts.n || 55, rad = opts.radius || 3.2, h0 = opts.h || 11
  const group = new THREE.Group(), culmM = mat({ map: tex.bamboo(), roughness: 0.55 }), leafM = new THREE.MeshStandardMaterial({ map: tex.bambooLeaf(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 })
  const sway = new THREE.Group(); group.add(sway)
  const cul = new THREE.CylinderGeometry(0.045, 0.075, 1, 5, 3); cul.translate(0, 0.5, 0)
  const culms = [], leaves = [], card = new THREE.PlaneGeometry(2.4, 2.4)
  for (let i = 0; i < n; i++) {
    const a = r.range(0, 6.28), d = Math.sqrt(r.next()) * rad, x = Math.cos(a) * d, z = Math.sin(a) * d, h = h0 * r.range(0.7, 1.15), lean = 0.04 + d / rad * 0.25
    culms.push(mtx(x, 0, z, 1, h, 1, 0, Math.sin(a) * lean, -Math.cos(a) * lean)); const tx = x + Math.cos(a) * Math.sin(lean) * h, tz = z + Math.sin(a) * Math.sin(lean) * h
    for (let k = 0; k < 4; k++) leaves.push(mtx(tx + r.range(-.5, .5), h * r.range(0.72, 1.0) * Math.cos(lean), tz + r.range(-.5, .5), r.range(0.9, 1.5), r.range(0.9, 1.4), 1, r.range(0, 3.1), r.range(-0.7, 0.2)))
  }
  makeInstances(sway, cul, culmM, culms); makeInstances(sway, card, leafM, leaves)
  group.userData.sway = sway; group.userData.radius = rad
  // dead culms w/ faint foxfire (bioluminescent fungus on decaying wood) – very subtle
  if (opts.glow) { for (let i = 0; i < 4; i++) { const a = r.range(0, 6.28), d = r.range(rad * 0.7, rad * 1.4); const dm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 5), new THREE.MeshBasicMaterial({ color: '#6dffb0', transparent: true, opacity: 0.35 })); dm.position.set(Math.cos(a) * d, 0.06, Math.sin(a) * d); dm.rotation.z = 1.4; group.add(dm) } }
  return group
}

// A grove instead of a ring of tight clumps: clump centres are scattered over
// a bounded annulus with minimum separation and trail avoidance, then each
// clump gets its own size, height, density and lean. opts:
// {bounds, count, gap, centre, inner, outer, trails, walk, seed, level, glow}
export function scatterBamboo(G, opts = {}) {
  const r = new RNG(opts.seed || 99), group = new THREE.Group(), swayers = []
  const [x0, z0, x1, z1] = opts.bounds || [-40, -20, 40, 80]
  const count = Math.max(1, Math.floor((opts.count || 16) * (G.cfg ? G.cfg.density : 1)))
  const gap = opts.gap || 5.5
  const centre = opts.centre || { x: (x0 + x1) / 2, z: (z0 + z1) / 2 }
  const inner = opts.inner || 9, outer = opts.outer || 34
  // A clump's VISUAL radius reaches 4.2 m even though its walk collider is only
  // ~0.65 of that. Keeping clumps `hw + gap*0.55` (=~3 m) off a 1.8 m trail left
  // their outer stems hanging over the walkway: the player saw a wall of bamboo
  // and got pinched on the path to the shelter. Clear the full visual radius.
  const CLUMP_MAX_R = 4.2
  const pts = []
  for (let i = 0; i < count * 10 && pts.length < count; i++) {
    const a = r.range(0, 6.28), d = r.range(inner, outer)
    const x = centre.x + Math.cos(a) * d * 1.15, z = centre.z + Math.sin(a) * d
    if (x < x0 || x > x1 || z < z0 || z > z1) continue
    if (opts.trails) { let ok = true; for (const t of opts.trails) if (nearestOnPoly(t.pts, x, z).d < t.hw + CLUMP_MAX_R + 0.8) { ok = false; break } if (!ok) continue }
    if (pts.some(p => Math.hypot(p.x - x, p.z - z) < gap)) continue
    pts.push({ x, z })
  }
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const b = makeBambooClump(G, { seed: (opts.seed || 99) * 10 + i, n: Math.floor(r.range(18, 34)), radius: r.range(2.0, 4.2), h: r.range(8, 13), glow: opts.glow && r.next() < 0.3 })
    const gy = opts.level && opts.level.groundY ? opts.level.groundY(p.x, p.z) : 0
    b.position.set(p.x, gy, p.z)
    group.add(b); swayers.push(b.userData.sway)
    if (opts.walk) opts.walk.circle(p.x, p.z, Math.max(1.3, b.userData.radius * 0.65))
  }
  group.userData.swayers = swayers
  return group
}

function makeSplitTree() {
  const g = new THREE.Group(), bark = mat({ map: tex.bark(), color: 0xd6cdbc }), leaf = mat({ map: tex.leaf(), color: 0xc0e098 })
  const a = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.55, 3.6, 8), bark); a.position.y = 1.8; g.add(a)
  const mk = (s) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 6.5, 7), bark); b.position.set(s * 1.1, 6, 0); b.rotation.z = -s * 0.32; g.add(b); const c = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 1), leaf); c.position.set(s * 2.5, 9, 0); c.scale.y = 0.75; g.add(c); return b }
  mk(-1); mk(1)
  // broken branch hanging by its bark (the unmistakable mark)
  const brk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 2.2, 6), mat({ map: tex.barkLight() })); brk.position.set(-0.75, 3.35, 0.35); brk.rotation.set(0.15, 0, 2.5); g.add(brk)
  const scar = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), mat({ color: '#d7c9a0' })); scar.position.set(-0.45, 3.9, 0.3); scar.scale.set(1, 1.6, 0.6); g.add(scar)
  return g
}

export function makeSiris(scale = 1) { // Albizia lebbeck: dry pods rattle in wind
  const g = new THREE.Group(), r = new RNG(6), bark = mat({ map: tex.bark() }), leaf = mat({ map: tex.leaf(), color: 0x9fcf70 })
  const t = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 5, 8), bark); t.position.y = 2.5; g.add(t)
  for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r.range(1.6, 2.4), 1), leaf); b.position.set(r.range(-2.2, 2.2), 6.3 + r.range(-0.3, 1.2), r.range(-2.2, 2.2)); b.scale.y = 0.6; g.add(b) }
  const podM = new THREE.MeshStandardMaterial({ color: '#c8b078', roughness: 0.9 }), pods = []
  for (let i = 0; i < 26; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 0.1), podM); const a = r.range(0, 6.28), d = r.range(0.8, 2.6); p.position.set(Math.cos(a) * d, 5.3 + r.range(-0.4, 0.5), Math.sin(a) * d); p.rotation.set(r.range(-0.4, 0.4), a, r.range(-0.3, 0.3)); g.add(p); pods.push(p) }
  g.userData.pods = pods; g.scale.setScalar(scale); return g
}

export function makeRock(s = 1, col = '#7d7c72') { const m = new THREE.Mesh(geos().rock, mat({ map: tex.stone(col) })); m.scale.setScalar(s); m.castShadow = true; return m }
export function makeLog(len = 3, r = 0.25) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, len, 8), mat({ map: tex.bark() })); m.rotation.z = Math.PI / 2; m.castShadow = true; return m }

export function makePalm(h = 8) {
  const g = new THREE.Group(), bark = mat({ map: tex.bark(), color: 0xb8a890 }); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, h, 7), bark); t.position.y = h / 2; t.rotation.z = 0.05; g.add(t)
  const lm = new THREE.MeshStandardMaterial({ color: '#3f6a2a', side: THREE.DoubleSide, roughness: 0.9 })
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28, f = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 3.2, 1, 3), lm); f.position.set(Math.cos(a) * 1.3, h + 0.2, Math.sin(a) * 1.3); f.rotation.set(-1.2 * Math.sin(a) - 0.2, -a + Math.PI / 2, 0); f.rotation.order = 'YXZ'; f.rotation.y = -a + Math.PI / 2; f.rotation.x = -0.9; g.add(f) }
  return g
}

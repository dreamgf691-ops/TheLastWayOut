// One continuous world: our house and lane (opts.home) flow straight into the long road to the forest.
// Along the road: town traffic, a stuck truck, a petrol pump, a puncture shop, a roadside temple, the dhaba, the forest-edge board.
import * as THREE from 'three'
import { withPBR } from '../world/pbr.js'
import { Level, pole, wires, teaStall, signboard, buildHouse, truck, table, charpai, stool, fan, bush, bx, cyl, sph, motorbike, cow, dogModel, tyreModel, streetModel, suzukiModel, parkedBike } from '../world/build.js'
import { scatterForest, makePalm } from '../world/nature.js'
import { makeTraffic } from '../world/traffic.js'
import { placePits } from '../core/roam.js'
import { smoothPts, polyLen, projDist, ptAt } from '../world/common.js'
import { tex } from '../world/textures.js'
import { building, tree as varietyTree, terrainPatch } from '../world/variety.js'
import { R, nearestOnPoly } from '../core/util.js'
import { populateHome } from './home.js'
import { addRoadStops } from './roadStops.js'
import { makeChai, makeThali, makeLassi, makeBiscuit } from '../world/props.js'

const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...o })

export function build(G, opts = {}) {
  const L = new Level(G, 'road')
  G.env.set('day', true)
  // the old forward-running road rotated to run along +x, starting at the far end of our lane
  // A longer run of countryside and roadside stops before the forest — the
  // tail beyond the old end pushes the forest-edge board and kaccha spur later.
  const raw = [[-30, 15], [110, 15], [190, 9], [280, 23], [370, 25], [460, 11], [550, -3], [640, 5], [730, 19], [810, 21], [900, 16], [990, 23], [1080, 19]]
  const pts = smoothPts(raw, 8)
  const len = polyLen(pts)
  L.roadLen = len; L.pts = pts
  L.ground(1600, 820, 'grass', 7, 460, 40, 0xe0e8d0)
  // The carriageway: four lanes from the house through town, narrowing to two
  // lanes only on the forest approach.
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z))
  // Four lanes out of the busy home city, narrowing to two, then a single
  // forest lane — the width change is gradual, not a sudden step.
  const HW4 = 14 // half-width of the four-lane carriageway (2 x 14 m = 4 lanes)
  const hwAt = (d) => d < 540 ? HW4 : d < 640 ? HW4 - (d - 540) / 100 * 6 : 8
  L.hwAt = hwAt
  L.ribbon(pts, (i) => hwAt(cum[i]), 'road', 6, 0.012, 0xffffff, false)
  L.ribbon(pts.map(p => ({ x: p.x, z: p.z - 0.02 })), (i) => hwAt(cum[i]) + 1.5, 'mud', 4, 0.006, 0xffffff, false)
  // lane markings: centre (double yellow in the 4-lane stretch, dashed otherwise), lane dashes, solid edge lines
  const mark = (offFn, d0, d1, step, segLen, color, wdt = 0.16) => {
    // Flat painted lines, not raised boxes — a 3D box reads as a speed breaker.
    const n = Math.max(1, Math.floor((d1 - d0) / step)), geo = new THREE.PlaneGeometry(wdt, segLen)
    geo.rotateX(-Math.PI / 2)
    const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), n)
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), p4 = new THREE.Vector3(), s4 = new THREE.Vector3(1, 1, 1); let c = 0
    // 0.014 sat only 2 mm over the tarmac (0.012) — at a distance the depth
    // buffer could not separate them and the paint z-fought to magenta dashes.
    // Lift the paint a clear 2.5 cm and give it a polygon offset as well.
    for (let d = d0; d < d1 && c < n; d += step) { const a2 = ptAt(pts, d), off = offFn(d); e4.set(0, a2.yaw, 0); q4.setFromEuler(e4); p4.set(a2.x - Math.cos(a2.yaw) * off, 0.037, a2.z + Math.sin(a2.yaw) * off); im.setMatrixAt(c++, m4.compose(p4, q4, s4)) }
    im.count = c; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); L.add(im)
  }
  mark(() => 0, 545, len - 3, 8, 2.6, '#e8e2c8')                                                      // dashed centre, forest
  mark(() => 0.14, 4, 540, 3.2, 3.2, '#d8b020'); mark(() => -0.14, 4, 540, 3.2, 3.2, '#d8b020')       // double yellow, four-lane stretch
  mark(() => 7, 4, 540, 9, 3, '#e8e2c8'); mark(() => -7, 4, 540, 9, 3, '#e8e2c8')                   // lane divider, 2 lanes each way
  mark((d) => hwAt(d) - 0.4, 3, len - 3, 3.2, 3.2, '#e8e2c8', 0.14); mark((d) => -(hwAt(d) - 0.4), 3, len - 3, 3.2, 3.2, '#e8e2c8', 0.14)   // edge lines
  const la = pts[pts.length - 1], lb = pts[pts.length - 2], ll = Math.hypot(la.x - lb.x, la.z - lb.z) || 1
  const ext = [...pts, { x: la.x + (la.x - lb.x) / ll * 45, z: la.z + (la.z - lb.z) / ll * 45 }]
  L.rideCorr = { pts: ext, hw: HW4 }
  L.walk.corridor(ext, HW4, 'road')
  L.walk.bound = { x0: -150, z0: -180, x1: 1280, z1: 300 }
  L.walk.free = true; L.core = [ext]; L.roam = { stray: 62, pits: 10, seed: 17 }
  L.noPit = { x: 60, z: 15, r: 170 }                // no pits in the neighbourhood
  L.projDist = (x, z) => projDist(pts, x, z)
  const side = (d, off) => {
    // Clamp to the real road length. Decoration loops run past the last point;
    // without this the fallback origin (0,0) dropped trees, crops and props
    // straight into the bedroom.
    d = Math.max(0, Math.min(d, len))
    let acc = 0
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); if (acc + l >= d) { const k = (d - acc) / l, dx = pts[i].x - pts[i - 1].x, dz = pts[i].z - pts[i - 1].z, ll2 = Math.hypot(dx, dz) || 1; const x = pts[i - 1].x + dx * k, z = pts[i - 1].z + dz * k; return { x: x + (-dz / ll2) * off, z: z + (dx / ll2) * off, yaw: Math.atan2(dx, dz) } } acc += l }
    // d === len (or rounding drift): place at the final point along its heading.
    const a = pts[pts.length - 2], b = pts[pts.length - 1], dx = b.x - a.x, dz = b.z - a.z, ll2 = Math.hypot(dx, dz) || 1
    return { x: b.x + (-dz / ll2) * off, z: b.z + (dx / ll2) * off, yaw: Math.atan2(dx, dz) }
  }
  // set a group beside the road, its front (+z) facing the carriageway
  const put = (obj, d, off) => { const s = side(d, off); obj.position.set(s.x, 0, s.z); obj.rotation.y = s.yaw + (off > 0 ? Math.PI / 2 : -Math.PI / 2); L.add(obj); return s }
  const world = (obj, lx, ly, lz) => { obj.updateMatrixWorld(true); return obj.localToWorld(new THREE.Vector3(lx, ly, lz)) }
  // Register a "spot" cinematic for an optional roadside stop (see core/cine.js).
  // Takes world-space Vector3s so callers keep using their own `world(g, …)`.
  /** @param {any} L2 @param {string} key @param {string} tag @param {Array<any>} list */
  const spots = (L2, key, tag, list) => {
    /** @param {any} v */
    const a = (v) => [v.x, v.y, v.z]
    /** @param {any} s */
    const toShot = (s) => ({ from: a(s.from), to: a(s.to), look: a(s.look), look2: s.look2 ? a(s.look2) : undefined, dur: s.dur, fov: s.fov, fov1: s.fov1, arc: s.arc ? a(s.arc) : undefined, handheld: s.handheld, ease: s.ease })
    L2.refs.spots = L2.refs.spots || {}
    L2.refs.spots[key] = { tag, settle: 0.3, shots: list.map(toShot) }
  }

  // A second kaccha road branches off on the right just past the house lane and
  // curves away into the trees. It is part of this same level — no new map — so
  // both roads are always drivable and the branch simply thins into forest.
  const bStart = side(86, hwAt(86) + 1.6)
  const branch = [
    { x: bStart.x, z: bStart.z },
    { x: bStart.x + 12, z: bStart.z + 20 },
    { x: bStart.x + 20, z: bStart.z + 48 },
    { x: bStart.x + 46, z: bStart.z + 82 },
    { x: bStart.x + 88, z: bStart.z + 116 },
  ]
  const branchPts = branch.map(p => ({ x: p.x, z: p.z }))
  // Field tracks are generated before the forest so their polygons can be part
  // of the tree/undergrowth exclusion — no grass growing across the lanes.
  const fieldLanes = []
  for (let d = 200, n = 0; d < 1010; d += 95, n++) {
    const sgn = n % 2 ? 1 : -1
    fieldLanes.push([side(d, 0), side(d + 8, sgn * 18), side(d + 22, sgn * 44)].map(p => ({ x: p.x, z: p.z })))
  }

  // ---- our house and lane at the start (populateHome also places the scooter, chacha, props and spawn) ----
  const house = populateHome(G, L, false, { inRoad: true })
  // Trees everywhere EXCEPT inside buildings: a tight exclusion around our
  // house and the township. The old r=110 bubble erased the entire horizon.
  const boardSpot = side(Math.max(0, len - 75), hwAt(Math.max(0, len - 75)) + 2)
  const NO_TREES = [{ x: 0, z: 4, r: 26 }, { x: 60, z: 15, r: 34 }, { x: boardSpot.x, z: boardSpot.z, r: 24 }]
  // The roadside plots are cleared before the forest scatters, or a sal tree
  // grows through the petrol-pump apron / the temple wall. Radius covers the
  // whole set-back plot, not just its footprint.
  {
    const pumpAt = side(270, hwAt(270) + 1.5 + 15 + 2), templeAt = side(480, hwAt(480) + 1.5 + 3.3 + 4)
    const tyreAt = side(380, -(hwAt(380) + 3))
    NO_TREES.push({ x: pumpAt.x, z: pumpAt.z, r: 21 }, { x: templeAt.x, z: templeAt.z, r: 12 }, { x: tyreAt.x, z: tyreAt.z, r: 9 })
  }
  // Reserve the plots beside the right-hand branch before any forest is scattered.
  const branchHomes = []
  for (let i = 0; i < 3; i++) {
    const q = branch[1], sg = i % 2 ? 1 : -1
    const hp = { x: q.x + sg * (9 + i * 3), z: q.z + 5 + i * 13 }
    branchHomes.push(hp); NO_TREES.push({ x: hp.x, z: hp.z, r: 10 })
  }
  // forest density grows with distance, but the first stretch already has trees
  // A visible gradient: sparse near town, thickest in the middle stretch, then
  // easing off again at the reserve board so the sign and the road stay legible
  // instead of being swallowed by a solid wall of trunks.
  // The dirt spur into the camp is defined here (before the forest scatter) so
  // trees are excluded along it — the ch1->ch2 handoff must be a clear track,
  // not a wall of trunks blocking the rider.
  const s0 = side(len - 60, hwAt(len - 60) + 0.6)
  const spur = smoothPts([
    [s0.x, s0.z], [s0.x + 9, s0.z + 8], [s0.x + 20, s0.z + 24], [s0.x + 14, s0.z + 48],
    [s0.x + 30, s0.z + 72], [s0.x + 44, s0.z + 96], [s0.x + 36, s0.z + 124],
    [s0.x + 54, s0.z + 152], [s0.x + 62, s0.z + 176], [s0.x + 68, s0.z + 194]
  ], 6)
  const segs = [[45, 180, 0.010], [180, 320, 0.014], [320, 450, 0.018], [450, 600, 0.024], [600, 880, 0.021], [880, 1100, 0.018]]
  for (const [a, b, d] of segs) {
    const A = side(a, 0), B = side(Math.min(len, b), 0)
    const clear = a > 830 ? HW4 + 10 : HW4 + 7 // keep trees well clear of the mud shoulder
    // Only the early segments overlap the right-hand branch — no reason to
    // make the far forest pay for an extra polyline in every distance check.
    const branchTrail = a < 320 ? [{ pts: branchPts, hw: 3.2 }] : []
    const laneTrails = fieldLanes.filter(lp => lp.some(q => q.x > A.x - 60 && q.x < B.x + 60)).map(lp => ({ pts: lp, hw: 2.2 }))
    const spurTrail = b > len - 240 ? [{ pts: spur, hw: 8 }] : []
    L.add(scatterForest(G, { bounds: [Math.min(A.x, B.x) - 95, Math.min(A.z, B.z) - 95, Math.max(A.x, B.x) + 95, Math.max(A.z, B.z) + 95], trails: [{ pts, hw: clear }, ...branchTrail, ...laneTrails, ...spurTrail], density: d * 0.95, seed: Math.floor(a) + 5, walk: L.walk, allTrees: true, avoid: NO_TREES, mode: 'natural', level: L }))
  }
  // ---- vivid countryside: pavements, lanes into the fields, crops, orchards and homes ----
  {
    for (const sgn of [1, -1]) {
      const walk = []
      for (let d = 20; d < 545; d += 10) { const s = side(d, sgn * (hwAt(d) + 1.3)); walk.push({ x: s.x, z: s.z }) }
      if (walk.length > 1) L.ribbon(walk, () => 0.85, 'cement', 2, 0.014, 0xffffff, false)
    }
    for (let n = 0; n < fieldLanes.length; n++) {
      const sgn = n % 2 ? 1 : -1
      const lp = fieldLanes[n], lane = lp
      L.ribbon(lp, () => 1.5, 'mud', 2, 0.011, 0xffffff, false)
      L.walk.corridor(lp, 1.5, 'kaccha')
      // a hut or two at the end of some field tracks
      if (n % 2 === 0) {
        const end = lane[2], prev = lane[1]
        const dx = end.x - prev.x, dz = end.z - prev.z, dl = Math.hypot(dx, dz) || 1
        const px = -dz / dl, pz = dx / dl // sideways off the lane end
        const hx = end.x + px * 4.5, hz = end.z + pz * 4.5
        buildHouse(L, { x: hx, z: hz, w: 5, d: 4.4, h: 2.7, rot: Math.atan2(-px, -pz), interior: false, roof: n % 4 === 0 ? 'tile' : 'tin' })
        NO_TREES.push({ x: hx, z: hz, r: 8 })
      }
    }
    // the right-hand branch: drivable muddy track, a few roadside homes at the
    // near end, then houses give way to trees so it reads as forest on approach.
    L.ribbon(branchPts, () => 2.6, 'mud', 2, 0.011, 0xffffff, false)
    L.walk.corridor(branchPts, 2.6, 'kaccha')
    branchHomes.forEach((hp, i) => buildHouse(L, { x: hp.x, z: hp.z, w: 5.5 + i, d: 4.8, h: 2.8, rot: Math.PI / 2, interior: false, roof: ['tile', 'tin', 'flat'][i], windows: [{ side: 's', x: -1, y: 1.2, w: 0.8, h: 0.8, lit: true }] }))
    L.add(scatterForest(G, { bounds: [bStart.x - 30, bStart.z + 8, bStart.x + 140, bStart.z + 150], trails: [{ pts: branchPts, hw: 3.2 }], density: 0.022, seed: 4242, walk: L.walk, allTrees: true, avoid: NO_TREES, mode: 'natural', level: L }))
    const cropCols = ['#7d9a3a', '#b6a24c', '#5f8f46', '#c2a24e']
    const tree = (x, z, s = 1) => {
      const g = new THREE.Group()
      cyl(g, 0.2 * s, 0.3 * s, 3.6 * s, withPBR(new THREE.MeshStandardMaterial({ map: tex.bark() })), 0, 0, 0, 7)
      for (let i = 0; i < 3; i++) sph(g, (1.4 + R.range(-0.3, 0.4)) * s, new THREE.MeshStandardMaterial({ map: tex.leaf(), color: '#7fae63' }), R.range(-0.9, 0.9), 3.7 * s + i * 0.65, R.range(-0.9, 0.9))
      g.position.set(x, 0, z); L.add(g)
    }
    let k = 0
    // Start past the town stretch: the shops, forecourt and tyre repair already
    // fill d 196-440, and a crop plane under them was the "green floor" bleeding
    // into the bike-repair plot. Open farmland resumes after the city.
    for (let d = 470; d < 1040; d += 62) {
      const sgn = k % 2 ? 1 : -1, col = cropCols[k % cropCols.length]
      const fw = R.range(17, 29), fd = R.range(23, 38)
      // Keep the field CLEAR of the carriageway. The old offset (26-46 m from the
      // centreline) let a 40 m-wide plane overhang the four-lane road; being at
      // y=0.016 (above the tarmac at 0.012) it painted its pale soil colour
      // straight across the road — the "shop-floor colours bleed onto the road".
      // Offset by at least half the patch plus the road's half-width plus a
      // shoulder margin, and put the patch BELOW the tarmac so any remaining
      // contact loses the depth test instead of painting over it.
      const edge = hwAt(d) + fw * 0.5 + 2.5
      const p = side(d, sgn * (edge + R.range(0, 12)))
      // Soil base, not a crop-coloured slab: the old `color: col` painted a flat
      // yellow rectangle, which is the large yellow patch the player saw. Rows
      // sit in the rotated group so they follow the plot's heading.
      terrainPatch(L, p.x, p.z, fw, fd, { color: '#6b5b3a', crop: col, rows: 7 + (k % 3), ry: p.yaw, y: 0.008, organic: true })
      const kinds = ['neem', 'banyan', 'palm', 'conifer', 'bush']
      for (let t = 0; t < 5; t++) {
        const q = side(d + R.range(-18, 18), sgn * R.range(38, 68))
        const g = varietyTree({ kind: kinds[(k + t) % kinds.length], s: 0.8 + R.next() * 0.7 })
        g.position.set(q.x, 0, q.z); L.add(g)
      }
      // Homes thin out as the trees take over: every other plot near town,
      // then one in three, then one in five before the forest proper.
      if (d < 620 && k % (d < 360 ? 2 : d < 500 ? 3 : 5) === 0) {
        const hp = side(d + R.range(-8, 8), sgn * (hwAt(d) + R.range(7, 15)))
        buildHouse(L, { x: hp.x, z: hp.z, w: 6 + R.next() * 2.5, d: 5 + R.next(), h: 2.8 + R.next() * 0.6, rot: hp.yaw, col: ['#e2cfa8', '#cbb9a0', '#d8c2a8'][k % 3], roof: ['tile', 'flat', 'tin'][k % 3], interior: false, windows: [{ side: 's', x: -1.5, y: 1.2, w: 0.9, h: 0.9, lit: true }] })
      }
      k++
    }
  }
  // ---- busy township: shops with people to talk to, a gym, extra dhabas and fuel stops ----
  {
    const shopSigns = ['Kirana General Store', 'Tea & Snacks', 'Bike Repair', 'Medical Store', 'Chai Stall']
    let n = 0
    for (let d = 210; d < 440; d += 46, n++) {
      // Shop awnings project ~3.7 m from the centre: keep the wall off the
      // footpath and the awning off the carriageway.
      const sgn = n % 2 ? 1 : -1, off = sgn * (hwAt(d) + R.range(4.6, 7)), p = side(d, off)
      building(L, {
        x: p.x, z: p.z, w: 5.2, d: 5, h: 2.7,
        rot: p.yaw + (off > 0 ? Math.PI / 2 : -Math.PI / 2),
        col: ['#c9b08a', '#a8bfae', '#d0b4a0'][n % 3], roof: ['tile', 'flat', 'tin'][n % 3],
        interior: false, name: shopSigns[n % shopSigns.length],
        signBg: n % 3 === 2 ? '#2a5a7a' : '#8a3a2a', awning: true
      })
      const q = side(d + 2, sgn * (hwAt(d) + 1.9))
      const npc = G.addActor(n % 2 ? 'chaiwala' : 'farmer')
      npc.place(q.x, q.z, sgn > 0 ? Math.PI : 0); npc.sfx = false; npc.pose('stand'); npc.key = 'shopkeeper'
      // A customer or two waiting at the counter makes the town feel lived in.
      const cq = side(d - 1.5, sgn * (hwAt(d) + 2.5))
      const customer = G.addActor(n % 2 ? 'neighbor' : 'man2')
      customer.place(cq.x, cq.z, sgn > 0 ? 0 : Math.PI); customer.sfx = false; customer.pose('stand')
      G.addInteract({
        pos: new THREE.Vector3(q.x, 1, q.z), label: 'Dukaandar se baat karo · T', talk: true, key: 'T',
        r: 2.6, cone: -1, once: false,
        onUse: () => G.ui.say('Dukaandar', 'Bhaiya, kya chahiye?', 'What do you need, brother?', { pos: new THREE.Vector3(q.x, 1.2, q.z) })
      })
    }
    // open-air gym on the left
    {
      const p = side(330, -(hwAt(330) + 2)), g = new THREE.Group()
      bx(g, 8, 0.12, 6, M('#7a7468'), 0, 0, 0)
      for (const x of [-2.5, 0, 2.5]) { bx(g, 0.08, 1.6, 0.08, M('#4a4a4a'), x, 0.8, -1.5); bx(g, 1.2, 0.1, 0.1, M('#333'), x, 1.6, -1.5) }
      bx(g, 2, 0.3, 0.6, M('#55443a'), 0, 0.45, 1.4)
      g.position.set(p.x, 0, p.z); g.rotation.y = p.yaw; L.add(g)
      const trainer = G.addActor('farmer'); trainer.place(p.x + 2, p.z + 1.5, 0); trainer.sfx = false
      G.addInteract({ pos: new THREE.Vector3(p.x + 2, 1, p.z + 1.5), label: 'Trainer se baat karo · T', talk: true, key: 'T', r: 2.6, cone: -1, once: false,
        onUse: () => G.ui.say('Trainer', 'Bhai, thoda saadhana zaroori hai!', 'A little exercise is necessary, brother!', { pos: new THREE.Vector3(p.x + 2, 1.2, p.z + 1.5) }) })
      L.refs.gym = new THREE.Vector3(p.x, 1, p.z)
    }
    // a second dhaba and a second fuel stop
    for (const [d, off, label] of [[410, hwAt(410) + 3, 'DHABA · MEALS'], [250, -(hwAt(250) + 3), 'FUEL STOP · OPEN']]) {
      const p = side(d, off), g = new THREE.Group()
      bx(g, 6, 2.4, 0.2, M('#c9a882'), 0, 0, -1.5)
      const sg = signboard(label, '#8a3a2a', '#fff', 2.8, 1.0); sg.position.set(0, 0, 2); g.add(sg)
      put(g, d, off)
      const q = side(d + 2, off - 1.5)
      const npc = G.addActor('chaiwala'); npc.place(q.x, q.z, 0); npc.sfx = false
    }
  }
  const sb = signboard('जंगल क्षेत्र · वन विभाग\nTiger / Leopard Zone', '#1f5a34', '#f2f0e0', 3, 1.2); put(sb, 560, hwAt(560) + 2.5)
  const sb2 = signboard('Petrol Pump 1 km →', '#1c3a6a', '#f4f0e0', 2.6, 1.0); put(sb2, 245, hwAt(245) + 3)
  for (let d = 170; d < 950; d += 24) { const s = side(d, -(hwAt(d) + 1.5)); pole(L, s.x, s.z, 8) }
  for (let d = 170; d < 926; d += 24) { const a = side(d, -(hwAt(d) + 1.5)), b = side(d + 24, -(hwAt(d + 24) + 1.5)); wires(L, { x: a.x, y: 7.6, z: a.z }, { x: b.x, y: 7.6, z: b.z }, 0.8) }
  for (let i = 0; i < 9; i++) { const d = R.range(170, 420); const s = side(d, (hwAt(d) + R.range(5, 15)) * (R.next() < 0.5 ? 1 : -1)); const p = makePalm(R.range(7, 10)); p.position.set(s.x, 0, s.z); L.add(p) }


  // ---- the city stretch (d 190-440): multi-storey blocks with shopfronts, awnings, signs and parked bikes ----
  const facades = new Map()
  const facadeTex = (color, floors, cols) => {
    const key = color + floors + cols; if (facades.has(key)) return facades.get(key)
    const cv = document.createElement('canvas'); cv.width = cols * 48; cv.height = floors * 56 + 8; const g2 = cv.getContext('2d')
    g2.fillStyle = color; g2.fillRect(0, 0, cv.width, cv.height)
    for (let f = 0; f < floors; f++) for (let c2 = 0; c2 < cols; c2++) { g2.fillStyle = f === 0 ? '#1c1a18' : (Math.random() < 0.35 ? '#e8c47a' : '#26323a'); g2.fillRect(c2 * 48 + 9, cv.height - (f + 1) * 56 + 8, 30, f === 0 ? 40 : 34); g2.fillStyle = 'rgba(0,0,0,.25)'; g2.fillRect(c2 * 48 + 7, cv.height - (f + 1) * 56 + 6, 34, 3) }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; facades.set(key, t); L.own(t); return t
  }
  const SHOPS = ['MEDICAL STORE', 'KIRANA STORE', 'SWEETS & NAMKEEN', 'MOBILE REPAIR', 'LADIES SALON', 'HARDWARE', 'BOOK DEPOT', 'ROYAL TAILORS', 'ELECTRONICS', 'FRESH BAKERY', 'CYCLE MART', 'CHAI & SNACKS', 'JEWELLERS', 'CLINIC 24x7']
  const cityBlock = (w, floors, color, name, signBg) => {
    const g = new THREE.Group(), h = floors * 3.3 + 0.6, dd = 7
    const sd = new THREE.MeshStandardMaterial({ color, roughness: 0.95 }), fr = new THREE.MeshStandardMaterial({ map: facadeTex(color, floors, Math.max(2, Math.round(w / 2.4))), roughness: 0.9 })
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), [sd, sd, sd, sd, fr, sd]); body.position.y = h / 2; body.castShadow = true; g.add(body)
    // Real depth: a parapet, a ground-floor plinth and recessed shutters so
    // the frontage reads as a building instead of a single fake flat block.
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.28, dd + 0.3), new THREE.MeshStandardMaterial({ color: '#b9ad96', roughness: 0.95 }))
    parapet.position.y = h + 0.14; g.add(parapet)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.22, dd + 0.1), new THREE.MeshStandardMaterial({ color: '#8e8574', roughness: 1 }))
    plinth.position.y = 0.11; g.add(plinth)
    const shutter = new THREE.MeshStandardMaterial({ color: '#3d464a', roughness: 0.8, metalness: 0.25 })
    for (let c2 = 0; c2 < Math.max(2, Math.round(w / 2.4)); c2++) {
      const x = -w / 2 + 1.2 + c2 * (w - 2.4) / Math.max(1, Math.round(w / 2.4) - 1)
      const sh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.1, 0.1), shutter)
      sh.position.set(x, 1.25, dd / 2 + 0.05); g.add(sh)
    }
    const aw = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.08, 1.5), new THREE.MeshStandardMaterial({ color: signBg, roughness: 0.9 })); aw.position.set(0, 2.9, dd / 2 + 0.7); aw.rotation.x = 0.28; g.add(aw)
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w * 0.85, 7), 0.95), new THREE.MeshBasicMaterial({ map: tex.sign(name, signBg, '#f6efd8', 512, 128, '700 54px Inter, sans-serif') })); sg.position.set(0, 3.6, dd / 2 + 0.06); g.add(sg)
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.1, 10), new THREE.MeshStandardMaterial({ color: '#2a3a52', roughness: 0.7 })); tank.position.set(w * 0.25, h + 0.55, 0); g.add(tank)
    return g
  }
  const shopCols = ['#d8c8a8', '#c4b49a', '#b8a890', '#d4bca0', '#bcc4b0', '#c8b0a4', '#e0d2b0'], signCols = ['#a33a1a', '#1d5a3a', '#1c3a6a', '#7a2a5a', '#6a4a1a', '#2a5a7a', '#8a2a2a']
  for (let d = 196, i = 0; d < 440; d += 19 + R.range(0, 6), i++) {
    for (const sgn of [1, -1]) {
      if (sgn > 0 && d > 252 && d < 290) continue          // petrol pump
      if (sgn < 0 && d > 365 && d < 400) continue          // tyre shop
      const w = 7 + R.range(0, 5), fl = 1 + Math.floor(R.range(0, 3.99)), blk = cityBlock(w, fl, shopCols[(i + (sgn > 0 ? 0 : 3)) % shopCols.length], SHOPS[(i * 2 + (sgn > 0 ? 0 : 1)) % SHOPS.length], signCols[(i + (sgn > 0 ? 1 : 4)) % signCols.length])
      // Set blocks back behind the footpath (hw+1.3). The old 3.7 m setback
      // put the 7 m-deep facade — and its projecting awning — on the pavement
      // and even over the carriageway edge.
      put(blk, d, sgn * (hwAt(d) + 1.4 + 6.8))
      const bb = new THREE.Box3().setFromObject(blk); L.walk.box(bb.min.x, bb.min.z, bb.max.x, bb.max.z)
      if (R.next() < 0.55) { const bk = parkedBike(i); const q = side(d + R.range(-2, 2), sgn * (hwAt(d) + 1.0)); bk.position.set(q.x, 0, q.z); bk.rotation.y = q.yaw + sgn * Math.PI / 2; L.add(bk); L.walk.circle(q.x, q.z, 0.6) }
    }
  }

  // ---- POI: the traffic jam (a stuck truck, a constable whistling at nobody, a vegetable cart, school kids) ----
  { const t = truck(); const ls = []; t.traverse(o => { if (o.isLight) ls.push(o) }); ls.forEach(l => l.parent.remove(l)); const s = side(215, 2.2); t.position.set(s.x, 0, s.z); t.rotation.y = s.yaw + Math.PI; L.add(t); L.walk.circle(s.x, s.z, 1.6); L.walk.circle(s.x - Math.sin(s.yaw) * 3, s.z - Math.cos(s.yaw) * 3, 1.6)
    const c = G.addActor('father'); const sc = side(224, -(hwAt(224) + 1.2)); c.place(sc.x, sc.z, s.yaw + Math.PI); c.sfx = false; c.pose('point'); L.refs.jam = new THREE.Vector3(s.x, 1.2, s.z)
    for (let i = 0; i < 2; i++) { const k = G.addActor('kid'); const q = side(205 + i * 2, hwAt(205 + i * 2) + 1.2); k.place(q.x, q.z, q.yaw); k.sfx = false; k.face(q.yaw - Math.PI / 2) }
    const vc = new THREE.Group(); bx(vc, 1.7, 0.1, 0.9, M('#6a4a2a'), 0, 0.7, 0); for (const sg of [-1, 1]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 6, 14), M('#1a1a1a')); w.position.set(0, 0.36, sg * 0.5); w.rotation.y = Math.PI / 2; vc.add(w) } for (let i = 0; i < 7; i++) sph(vc, 0.16, M(['#c83', '#6a4', '#b33'][i % 3]), -0.6 + i * 0.2, 0.9, 0); put(vc, 195, hwAt(195) + 1.2); L.walk.circle(vc.position.x, vc.position.z, 1.1) }

  // ---- POI: petrol pump (d = 270, right side) ----
  // A big forecourt: wide canopy on six columns, four dispensers, a shop, a
  // concrete apron and separate entry/exit drives. It sits WELL BACK off the
  // carriageway on its own plot — the old `hwAt+8` put an 19 m canopy over the
  // road. The forecourt centre is now the apron centre + the canopy depth, so
  // the wheels of a parked truck stay on land, off the bitumen.
  {
    const g = new THREE.Group(), red = M('#b3261e'), white = M('#e8e6dc')
    const cols = [[-8, -4], [0, -4], [8, -4], [-8, 4], [0, 4], [8, 4]]
    // Bigger canopy (24 x 13) with a red fascia band.
    bx(g, 24, 0.4, 13, white, 0, 6.4, 0)
    bx(g, 24.4, 0.16, 13.4, red, 0, 6.1, 0)
    bx(g, 24, 0.5, 0.3, red, 0, 5.9, 6.5)
    for (const [x, z] of cols) cyl(g, 0.18, 0.18, 6.2, M('#9a9890'), x, 0, z, 12)
    // concrete apron (30 x 20) — the "land, not road" the forecourt stands on
    bx(g, 30, 0.22, 20, M('#8a877e'), 0, 0, 0)
    for (const x of [-5.4, -1.8, 1.8, 5.4]) bx(g, 0.11, 0.02, 3.4, M('#e6e2d2'), x, 0.22, 0)
    for (const x of [-5.4, -1.8, 1.8, 5.4]) {
      bx(g, 1.05, 2.0, 0.8, red, x, 0.2, 0); bx(g, 0.8, 0.66, 0.06, M('#111c26'), x, 1.32, 0.42)
      cyl(g, 0.04, 0.04, 1.1, M('#222'), x + 0.6, 0.5, 0.26, 6)
      const hose = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.035, 6, 14, Math.PI * 1.25), M('#1c1c1c', { roughness: 0.85 }))
      hose.position.set(x + 0.42, 1.18, 0.58); hose.rotation.set(0, Math.PI / 2, -0.35); g.add(hose)
    }
    // shop / air & water bay behind the canopy
    bx(g, 9, 3.6, 5, white, 0, 1.8, -8.5)
    bx(g, 9.4, 0.2, 5.4, red, 0, 3.7, -8.5)
    bx(g, 4.4, 2.0, 0.08, M('#8093a4', { metalness: 0.2, roughness: 0.25 }), 0, 2.0, -6.0)
    bx(g, 1.1, 2.4, 0.1, M('#3a5a8a'), 3.2, 1.2, -5.95)
    // real tyres stacked at the service bay
    for (let i = 0; i < 4; i++) { const t = tyreModel(); t.rotation.x = Math.PI / 2; t.position.set(-5.8, 0.24 + i * 0.23, -6.4); g.add(t) }
    // price holster + big roadside board planted on the forecourt
    const board = signboard('PETROL PUMP\nOPEN 24 HOURS', '#b3261e', '#f4f0e0', 6.2, 2.0); board.position.set(0, 0, 7.2); g.add(board)
    const price = signboard('PETROL 96.7\nDIESEL 89.4', '#14161a', '#e8c766', 4.4, 1.8); price.position.set(8.6, 0, 4.2); price.rotation.y = -0.5; g.add(price)
    // Set back so the apron edge (15 m) clears the verge (hw + 1.5 m shoulder).
    const pumpOff = hwAt(270) + 1.5 + 15 + 2
    put(g, 270, pumpOff)
    L.refs.pump = world(g, 0, 0.9, 2.4)
    for (const [x, z] of cols) { const w = world(g, x, 0, z); L.walk.circle(w.x, w.z, 0.22) }
    for (const x of [-5.4, -1.8, 1.8, 5.4]) { const w = world(g, x, 0, 0); L.walk.circle(w.x, w.z, 0.36) }
    // entry and exit drives — one in, one out, both joining the carriageway,
    // long enough to reach the set-back apron
    const driveIn = [side(252, hwAt(252) + 0.5), side(258, hwAt(258) + pumpOff * 0.5), side(266, hwAt(266) + pumpOff - 9)]
    const driveOut = [side(274, hwAt(274) + pumpOff - 9), side(282, hwAt(282) + pumpOff * 0.5), side(288, hwAt(288) + 0.5)]
    for (const drive of [driveIn, driveOut]) {
      const pts = drive.map(p => ({ x: p.x, z: p.z }))
      L.ribbon(pts, () => 3.0, 'cement', 2, 0.012, 0xffffff, false)
      L.walk.corridor(pts, 3.0, 'cement')
    }
    // Bitumen strips from the street kit, laid flat over the approach to the forecourt.
    for (const d of [252, 288]) {
      const s = side(d, 0), strip = streetModel()
      strip.scale.y = 0.02; strip.position.set(s.x, 0.014, s.z); strip.rotation.y = s.yaw
      L.add(strip)
    }
    const at = G.addActor('chaiwala'); const w = world(g, 7.6, 0, 2.0); at.place(w.x, w.z, g.rotation.y + Math.PI); at.sfx = false; L.refs.pumpMan = at
    // A spot pass over the forecourt: established wide, then the dispenser and
    // the attendant. The player can watch the place instead of just reading a prompt.
    spots(L, 'pump', 'FORECOURT', [
      { from: world(g, -11, 9.5, 24), to: world(g, -6, 5.5, 16), look: world(g, 0, 4.2, 0), dur: 3.0, fov: 56, fov1: 62, ease: 'out', handheld: 0.08 },
      { from: world(g, 6.5, 2.1, 7.5), to: world(g, 5.2, 1.7, 4.0), look: world(g, 3.6, 1.2, 0.4), look2: world(g, 5.4, 1.3, 0.2), dur: 2.4, fov: 48, fov1: 40, arc: world(g, 0, 0.5, 0), handheld: 0.06 }
    ])
  }

  // ---- POI: puncture / tyre shop (d = 380, left side) ----
  { const g = new THREE.Group()
    // Concrete work pad on its own plot, below the tarmac and set back behind
    // the footpath. The old group sat only 3 m off the centre, so the sign and
    // the compressor crowded the carriageway and the field behind it showed as
    // a green floor under the "Bike Repair" sign.
    bx(g, 5.2, 2.6, 0.2, M('#8a7a62'), 0, 0, -1.6); bx(g, 0.2, 2.6, 3.2, M('#8a7a62'), -2.6, 0, 0); bx(g, 0.2, 2.6, 3.2, M('#8a7a62'), 2.6, 0, 0)
    { const pad = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 5.8), M('#8b887c', { roughness: 1 })); pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.007, -0.2); g.add(pad) }
    const roof = bx(g, 5.8, 0.1, 3.8, new THREE.MeshStandardMaterial({ map: tex.tin(), roughness: 0.8, metalness: 0.4 }), 0, 2.6, 0); roof.rotation.x = 0.08
    // Real tyres from /models: a flat stack and a few leaning against the wall.
    for (let i = 0; i < 6; i++) { const t = tyreModel(); t.rotation.x = Math.PI / 2; t.position.set(-1.8, 0.12 + i * 0.23, -0.8); g.add(t) }
    for (let i = 0; i < 3; i++) { const t = tyreModel(); t.position.set(1.0 + i * 0.52, 0, 0.5 + i * 0.2); t.rotation.set(0, i * 0.6, 0.12 + i * 0.05); g.add(t) }
    bx(g, 0.9, 0.7, 0.6, M('#3a5a8a'), 1.8, 0, -1.0)    // air compressor
    const board = signboard('PUNCTURE · TYRE REPAIR\nAIR FREE', '#d8b020', '#1a1a1a', 3, 1.0); board.position.set(0, 0, 2.5); g.add(board)
    put(g, 380, -(hwAt(380) + 4.9)); L.refs.tyre = world(g, 0, 0.8, 1.3)
    const seat = stool(); seat.position.set(0.6, 0, -0.6); g.add(seat)
    const o = G.addActor('farmer'); const w = world(g, 0.6, 0, -0.6); o.place(w.x, w.z, g.rotation.y); o.sfx = false; o.pose('sit'); L.refs.tyreMan = o
    // Wide of the stack of tyres, then in on the boy working the compressor.
    spots(L, 'tyre', 'PUNCTURE', [
      { from: world(g, -7, 3.4, 10), to: world(g, -3.6, 2.2, 6.4), look: world(g, 0, 1.4, 0), dur: 2.6, fov: 54, fov1: 46, ease: 'out', handheld: 0.1 },
      { from: world(g, 3.4, 1.7, 4.6), to: world(g, 2.0, 1.4, 3.2), look: world(g, 0.7, 1.0, -0.4), dur: 2.2, fov: 46, fov1: 38, arc: world(g, 0.3, 0.3, 0), handheld: 0.06 }
    ]) }

  // ---- POI: roadside temple with a bell (d = 480, right side) ----
  // Set BACK from the road on its own raised plinth and surrounded by a low
  // wall, so it stands behind the verge instead of crowding the carriageway.
  { const g = new THREE.Group()
    // raised stone plinth, 6 x 6, with a step up at the front
    bx(g, 6, 0.45, 6, M('#a8a294'), 0, 0, -0.6)
    bx(g, 3, 0.22, 0.8, M('#b8b2a2'), 0, 0, 2.4)
    // low boundary wall round the plot (open at the front steps)
    for (const [w, d, x, z] of [[6.6, 0.25, 0, -3.6], [0.25, 6.6, -3.3, -0.6], [0.25, 6.6, 3.3, -0.6]]) bx(g, w, 0.8, d, M('#b0aa9a'), x, 0, z)
    // sanctum
    bx(g, 2.0, 2.1, 1.7, M('#e8dcc0'), 0, 0.45, -1.0)
    bx(g, 2.4, 0.18, 2.1, M('#d8cbb0'), 0, 2.55, -1.0)
    const dome = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.5, 8), M('#d98a2a')); dome.position.set(0, 3.5, -1.0); g.add(dome)
    const spike = cyl(g, 0.05, 0.02, 0.5, M('#b8942a', { metalness: 0.6 }), 0, 4.55, -1.0, 6)
    const flag = cyl(g, 0.03, 0.03, 2.4, M('#4a3a2a'), 1.0, 2.6, -1.0, 6); const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.45), M('#c8321e', { side: THREE.DoubleSide })); fl.position.set(1.4, 4.7, -1.0); g.add(fl)
    // bell tied in red cloth, hung under a small bracket at the entrance
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.34, 10), M('#b8942a', { metalness: 0.7, roughness: 0.4 })); bell.position.set(0, 2.0, 0.6); g.add(bell); bx(g, 0.5, 0.06, 0.06, M('#4a3a2a'), 0, 2.32, 0.6)
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.5), M('#c8321e', { side: THREE.DoubleSide })); cloth.position.set(0, 1.7, 0.6); g.add(cloth)
    for (let i = 0; i < 5; i++) sph(g, 0.12, M(i % 2 ? '#e6a020' : '#d84a2a'), -1.0 + i * 0.5, 0.83, 0.4, 1, 0.6, 1)   // marigolds on the step
    // Placed on its OWN plot: 6 m of land, plus the plinth half-depth, clear of the verge.
    put(g, 480, hwAt(480) + 1.5 + 3.3 + 4)
    L.refs.temple = world(g, 0, 2.0, 0.6) // the bell, not empty air in front of it
    const bellPivot = new THREE.Group(); bellPivot.position.set(0, 2.32, 0.6)
    bell.position.set(0, -0.32, 0); bellPivot.add(bell); cloth.position.set(0, -0.62, 0); bellPivot.add(cloth); g.add(bellPivot)
    let ring = 0
    L.refs.ringTempleBell = () => { ring = 1 }
    L.updaters.push((dt) => { ring = Math.max(0, ring - dt * 0.7); bellPivot.rotation.z = Math.sin(performance.now() * 0.013) * ring * 0.28 })
    L.walk.circle(world(g, 0, 0, -0.6).x, world(g, 0, 0, -0.6).z, 1.4)
    // The mandir pass: from the road edge, past the low wall, up to the sanctum
    // and the red-cloth bell. Slow and reverent — the opposite of the traffic.
    spots(L, 'temple', 'MANDIR', [
      { from: world(g, -6.5, 3.6, 12), to: world(g, -2.4, 2.3, 7.4), look: world(g, 0, 2.2, -0.6), dur: 3.2, fov: 52, fov1: 44, ease: 'out', handheld: 0.08 },
      { from: world(g, 1.9, 2.3, 3.4), to: world(g, 1.0, 2.1, 2.2), look: world(g, 0, 1.8, 0.6), look2: world(g, 0, 2.3, 0.6), dur: 2.6, fov: 44, fov1: 36, arc: world(g, 0.25, 0.25, 0), handheld: 0.05 }
    ]) }

  // ---- POI: the dhaba (d = 580, left side): blue tarpaulin, a fan on a pole, tables, charpais, a transistor radio ----
  { const g = new THREE.Group()
    bx(g, 10, 0.1, 6.6, M('#2a5aa8', { roughness: 0.7 }), 0, 3.0, 0)
    for (const [x, z] of [[-4.7, -3.0], [4.7, -3.0], [-4.7, 3.0], [4.7, 3.0]]) cyl(g, 0.07, 0.07, 3.0, M('#6a5a44'), x, 0, z, 8)
    fan(L, g, 0, 2.9, 0)
    bx(g, 5, 1.0, 0.7, M('#6a4a2a'), 0, 0, -2.6)                // the counter
    bx(g, 0.3, 0.2, 0.15, M('#222'), -1.8, 1.0, -2.6)          // transistor radio
    for (const [x, z] of [[-3, 0.4], [0.2, 0.9], [3.2, 0.2]]) {
      const t = table(1.3, 0.8, 0.75); t.position.set(x, 0, z); g.add(t)
      const c1 = charpai(); c1.scale.setScalar(0.62); c1.rotation.y = Math.PI / 2; c1.position.set(x - 0.95, 0, z); g.add(c1)
      const thali = makeThali(); thali.position.set(x - 0.3, 0.78, z); g.add(thali)
      const thali2 = makeThali(); thali2.position.set(x + 0.28, 0.78, z + 0.2); thali2.rotation.y = 0.4; g.add(thali2) // extra parathas
      const cup = makeChai(); cup.position.set(x + 0.32, 0.78, z - 0.1); cup.scale.setScalar(0.8); g.add(cup)
      const cup2 = makeChai(); cup2.position.set(x - 0.42, 0.78, z + 0.28); cup2.scale.setScalar(0.8); g.add(cup2)
      const l = makeLassi(); l.position.set(x + 0.05, 0.78, z + 0.34); g.add(l)
      const bis = makeBiscuit(); bis.position.set(x - 0.1, 0.78, z - 0.28); g.add(bis)
    }
    for (const x of [-1.8, -1.1, -0.4, 0.4, 1.1, 1.8]) { const cup = makeChai(); cup.position.set(x, 1.02, -2.6); cup.scale.setScalar(0.8); g.add(cup) }
    for (const x of [-2.1, -0.7, 0.7, 2.1]) { const t = makeThali(); t.position.set(x, 1.02, -2.3); g.add(t) }
    const lassi = makeLassi(); lassi.position.set(-2.1, 0.78, 0.6); g.add(lassi)
    const lassi2 = makeLassi(); lassi2.position.set(2.4, 0.78, 0.5); g.add(lassi2)
    const board = signboard('DHABA\nParatha · Lassi · Chai', '#a33a1a', '#f6edd0', 3.4, 1.2); board.position.set(0, 0, 4.2); g.add(board)
    put(g, 580, -(hwAt(580) + 5.5)); L.refs.dhabaTable = world(g, 0.2, 0.8, 0.9); L.refs.dhaba = world(g, 0, 0, 2.6); L.refs.dhabaPark = world(g, 0, 0, 6.5)
    const o = G.addActor('chaiwala'); const w = world(g, 0, 0, -2.0); o.place(w.x, w.z, g.rotation.y); o.sfx = false; L.refs.dhabaMan = o
    // The dhaba pass: from across the road, under the blue tarp, then down onto
    // a table with hot parathas and cold lassi waiting.
    spots(L, 'dhaba', 'DHABA', [
      { from: world(g, 0.5, 4.4, 14), to: world(g, 0.2, 2.6, 8.6), look: world(g, 0, 2.0, -0.6), dur: 3.0, fov: 56, fov1: 50, ease: 'out', handheld: 0.08 },
      { from: world(g, -3.2, 1.9, 4.6), to: world(g, -2.2, 1.5, 2.6), look: world(g, -1.0, 0.95, 0.5), look2: world(g, -0.4, 0.9, 0.7), dur: 2.6, fov: 46, fov1: 40, arc: world(g, -0.2, 0.3, 0), handheld: 0.06 }
    ]) }

  // ---- roadside stops, shops and scenery for the longer run to the forest ----
  addRoadStops(G, L, { side, put, world, hwAt, NO_TREES })

  // ---- the forest edge: the mossy board (d = len - 75) ----
  { const sg = signboard('JUNGLE RESERVE · CAMP SITE →\nENTRY ALLOWED TILL 5:00 PM', '#3a5a34', '#f2f0e0', 3.2, 1.3); const s = put(sg, len - 75, hwAt(len - 75) + 2); sg.rotation.z = 0.04; L.refs.edge = new THREE.Vector3(s.x, 1.2, s.z) }

  // ---- the reserve board and the dirt track that runs deep into the forest ----
  {
    // The spur path (s0/spur) is defined above with the forest scatter so the
    // track stays clear of trees. The junction must READ as a turn onto a
    // rougher road, not a second carriageway:
    //  - the mouth flares out of the tarmac edge, then the track narrows as the forest closes in
    //    (ribbon() takes a HALF-width, so the old constant 7.2 made a 14 m wide orange plain);
    //  - the surface darkens gradually from dry packed dirt to damp, then wet mud (vertex colours,
    //    no material swap), so tarmac -> dirt -> mud is one continuous change;
    //  - two shallow wheel ruts, puddles and leaf litter appear only once the ground is wet.
    const spurLen = polyLen(spur)
    const taper = (i, d) => { const k = Math.min(1, d / spurLen); return 5.6 - 2.6 * Math.min(1, k * 1.6) + (d < 14 ? (1 - d / 14) * 2.6 : 0) }
    const dirtToMud = (i, d) => { const k = Math.min(1, d / (spurLen * 0.75)); return new THREE.Color(0xffe6c8).lerp(new THREE.Color(0x8a6c52), k).getHex() }
    L.ribbon(spur, taper, 'mud', 5, 0.010, dirtToMud, false)
    {
      // wheel ruts: two darker strips offset either side of the centreline, appearing after ~25 m
      for (const sgn of [-1, 1]) {
        const ruts = spur.map((q, i) => { const a = spur[Math.max(0, i - 1)], b2 = spur[Math.min(spur.length - 1, i + 1)]; const dx = b2.x - a.x, dz = b2.z - a.z, ll = Math.hypot(dx, dz) || 1; return { x: q.x - dz / ll * sgn * 0.85, z: q.z + dx / ll * sgn * 0.85 } }).slice(4)
        const rutLen = polyLen(ruts), trackEnd = new THREE.Color(0x8a6c52)
        // Fade in from the dry colour, darken as the ground gets wetter, and dissolve back into the
        // track colour over the last 28 m so the strip has no visible end cap at the level boundary.
        L.ribbon(ruts, (i) => 0.03 + Math.min(1, i / 18) * 0.15, 'mud', 3, 0.016, (i, d) => {
          const wet = new THREE.Color(0xb59a80).lerp(new THREE.Color(0x4d3a2c), Math.min(1, d / 90))
          return wet.lerp(trackEnd, Math.max(0, Math.min(1, (d - (rutLen - 28)) / 28))).getHex()
        }, false)
      }
    }
    L.walk.corridor(spur, 3.6, 'kaccha')
    L.kaccha = spur
    if (L.core) L.core.push(spur) // show the dirt track on the minimap / full map
    L.refs.kacchaStart = new THREE.Vector3(s0.x, 1, s0.z)
    const kEnd = spur[spur.length - 1]
    L.refs.kacchaEnd = new THREE.Vector3(kEnd.x, 1, kEnd.z)
    // Trees close in around the track but keep the riding corridor clear.
    L.add(scatterForest(G, {
      bounds: [Math.min(s0.x, kEnd.x) - 90, Math.min(s0.z, kEnd.z) - 90, Math.max(s0.x, kEnd.x) + 90, Math.max(s0.z, kEnd.z) + 90],
      // The spur forest also overlaps the last stretch of the tarmac. Without
      // the main-road trail here, trunks grew right out of the carriageway and
      // the approach to the reserve board became a wall of trees.
      trails: [{ pts: spur, hw: 7.8 }, { pts, hw: HW4 + 6 }], density: 0.07, seed: 913,
      avoid: [{ x: s0.x, z: s0.z, r: 16 }, { x: boardSpot.x, z: boardSpot.z, r: 22 }], walk: L.walk, allTrees: true, mode: 'natural', level: L
    }))
    // Bare earth patches where the forest floor has been torn up — the orange
    // soil should read as raw ground, not a neatly painted road.
    {
      const soilMat = new THREE.MeshStandardMaterial({ map: tex.mud(), color: 0xf2e6d0, roughness: 1, side: THREE.DoubleSide })
      for (let i = 6; i < spur.length - 3; i += 4) {
        const q = spur[i], a = spur[i - 1], b = spur[i + 1]
        const dx = b.x - a.x, dz = b.z - a.z, ll = Math.hypot(dx, dz) || 1
        const sgn = i % 8 ? 1 : -1, off = R.range(5, 11)
        const patch = new THREE.Mesh(new THREE.CircleGeometry(R.range(3, 7), 14), soilMat)
        patch.rotation.x = -Math.PI / 2; patch.rotation.z = R.range(0, 6.28)
        patch.position.set(q.x - dz / ll * off * sgn, 0.011, q.z + dx / ll * off * sgn)
        patch.receiveShadow = true; L.add(patch)
      }
    }
    for (const [q, label] of [[spur[2], 'KACCHA RASTA →'], [spur[10], 'RESERVED FOREST\nCAMP SITE AHEAD'], [spur[22], 'CAMP SITE →'], [spur[38], 'JUNGLE RESERVE\nNO ENTRY AFTER 5 PM']]) {
      if (!q) continue
      const sg = signboard(label, '#7a5a2a', '#f4eed8', 2.6, 0.9); sg.position.set(q.x + 4.8, 0, q.z); sg.rotation.y = -0.6; L.add(sg)
    }
    // Wet-ground details, only where the track is wet: puddles in the ruts and leaf litter.
    for (const idx of [18, 26, 34, 42, 50]) {
      const q = spur[idx], a2 = spur[idx - 1], b2 = spur[idx + 1]; if (!q || !a2 || !b2) continue
      const dx = b2.x - a2.x, dz = b2.z - a2.z, ll = Math.hypot(dx, dz) || 1, off = (idx % 2 ? 0.85 : -0.85)
      L.puddle(q.x - dz / ll * off, q.z + dx / ll * off, 0.5 + (idx % 3) * 0.18)
    }
    const leafMat = new THREE.MeshStandardMaterial({ color: '#5a4a2a', roughness: 1, side: THREE.DoubleSide })
    for (let i = 0; i < 40; i++) {
      const q = spur[Math.floor(R.range(8, spur.length - 2))]; if (!q) continue
      const lf = new THREE.Mesh(new THREE.CircleGeometry(R.range(0.08, 0.18), 5), leafMat)
      lf.rotation.x = -Math.PI / 2; lf.rotation.z = R.range(0, 6.28); lf.position.set(q.x + R.range(-2.6, 2.6), 0.02, q.z + R.range(-2.6, 2.6)); L.add(lf)
    }
    // No gatekeeper, guards, animals or stalls here: the junction is a quiet forest road with a
    // signboard (the crowd belongs at the campsite, not on the approach).
    // Dry twigs on the track — visible markers for the way back.
    for (let i = 0; i < 24; i++) {
      const q = spur[Math.floor(R.range(1, spur.length - 1))]
      if (!q) continue
      const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.022, R.range(0.3, 0.7), 5), new THREE.MeshStandardMaterial({ color: '#8a6a42', roughness: 1 }))
      tw.rotation.set(Math.PI / 2, R.range(0, 6.28), 0)
      tw.position.set(q.x + R.range(-3.4, 3.4), 0.05, q.z + R.range(-3.4, 3.4)); L.add(tw)
    }
  }

  makeTraffic(L, G, ext, { count: 10, lanesAt: (d) => hwAt(Math.max(0, d)) > 9 ? [3.5, 10.5] : [2.0], obstacles: [{ d: 215, lat: 2.2, len: 7.5 }] })
  placePits(L, G)
  // surfaces + sound
  L.surface = (x, z) => {
    if (house.inside(x, z)) return 'tile'
    if (L.kaccha && nearestOnPoly(L.kaccha, x, z).d < 3.6) return 'dirt' // soil riding track
    const n = nearestOnPoly(pts, x, z); return n.d < hwAt(cum[Math.min(pts.length - 1, Math.floor(n.t))]) + 0.4 ? 'road' : (Math.hypot(x - 20, z - 6) < 30 ? 'dirt' : 'grass')
  }
  L.isIndoors = (x, z) => (house.inside(x, z) ? 1 : 0)
  let passed = false
  L.updaters.push(() => {
    const sc = G.scooter, pl = sc && G.player.mode === 'ride' ? sc.chassis.position : G.player.pos
    // The initial daytime mood is applied once on level entry (see env set above).
    // Do not force it every frame here: story, weather and horror need to own mood.
    const pr = projDist(pts, pl.x, pl.z) / len
    if (!passed && pr > 0.16) { passed = true; const a = side(120, -1.4), b = side(10, -1.4); G.audio.passBy({ x: a.x, y: 1, z: a.z }, { x: b.x, y: 1, z: b.z }, 5, 'truck') }
  })
  L.ambient = (S, p) => { const ins = house.inside(p.pos.x, p.pos.z), pr = projDist(pts, p.pos.x, p.pos.z) / len; S.fan = ins ? 0.8 : 0; S.room = ins ? 0.6 : 0.1; S.traffic = ins ? 0.25 : Math.max(0.15, 0.55 - pr * 0.9); S.birds = pr < 0.7 ? 0.6 : 0.25; S.insects = pr > 0.6 ? 0.7 : 0.1 }
  return L
}

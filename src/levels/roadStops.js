// Roadside stops and scenery for the long stretch between the town and the
// forest. Kept in its own module so road.js stays readable. All positions use
// the road's own side(d, off) helper via the `h` object passed from road.js.
import * as THREE from 'three'
import { signboard, buildHouse, stool, bx, cyl, sph, fan, pole, motorbike } from '../world/build.js'
import { building } from '../world/variety.js'
import { makeChai, makeThali, makeLassi, makeBiscuit } from '../world/props.js'
import { R } from '../core/util.js'
import { spotOnce } from '../core/cine.js'

const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...o })

// Register a "spot" pass for an optional stop (see core/cine.js). World-space
// triples, because each stall builds props in its own local frame.
/** @param {any} L @param {string} key @param {string} tag @param {Array<any>} list */
function spots(L, key, tag, list) {
  /** @param {any} v @returns {number[]} */
  const a = (v) => [v.x, v.y, v.z]
  /** @param {any} s */
  const toShot = (s) => ({ from: a(s.from), to: a(s.to), look: a(s.look), look2: s.look2 ? a(s.look2) : undefined, dur: s.dur, fov: s.fov, fov1: s.fov1, arc: s.arc ? a(s.arc) : undefined, handheld: s.handheld, ease: s.ease })
  L.refs.spots = L.refs.spots || {}
  L.refs.spots[key] = { tag, settle: 0.25, shots: list.map(toShot) }
}

// A one-off spot pass wrapped around an immediate interaction (a stall line).
// The second time you press E the line just plays — see core/cine.js spotOnce.
/** @param {any} G @param {any} L @param {string} key @param {() => void} then @returns {Promise<void>} */
async function spotOrder(G, L, key, then) { await spotOnce(G, L, key, then) }

// A roadside food stall: counter, tin roof, stools and plenty of food props.
function foodStall(G, L, h, d, off, label, kind = 'chai') {
  const g = new THREE.Group()
  bx(g, 4.4, 0.95, 0.9, M('#6a4a2a'), 0, 0, -1.2)             // counter
  bx(g, 4.8, 0.08, 2.6, M('#b99a55', { roughness: 0.8 }), 0, 2.5, 0.1) // tin-ish shade
  for (const x of [-2.1, 2.1]) for (const z of [-1.5, 1.5]) cyl(g, 0.055, 0.055, 2.5, M('#7a6a4a'), x, 0, z, 6)
  // food on the counter: cups, thalis with parathas, lassis, biscuits
  for (const x of [-1.6, -0.8, 0, 0.8, 1.6]) {
    const cup = makeChai(); cup.position.set(x, 0.97, -1.2); cup.scale.setScalar(0.85); g.add(cup)
  }
  for (const x of [-1.2, 0.4, 1.6]) { const t = makeThali(); t.position.set(x, 0.97, -0.85); g.add(t) }
  for (const x of [-0.6, 0.9]) { const l = makeLassi(); l.position.set(x, 0.97, -1.55); g.add(l) }
  for (const x of [-1.8, 1.8]) { const b = makeBiscuit(); b.position.set(x, 0.97, -0.8); g.add(b) }
  for (const x of [-1.3, 0, 1.3]) { const s = stool(); s.position.set(x, 0, 1.0); g.add(s) }
  const board = signboard(label, '#a33a1a', '#f6edd0', 3, 1); board.position.set(0, 0, 1.6); g.add(board)
  if (kind === 'sweets') fan(L, g, 0, 2.35, 0)
  const s = h.put(g, d, off)
  L.walk.circle(s.x, s.z, 1.4)
  // A quick pass along the counter — the cups, thalis and the vendor's hands.
  spots(L, `stall${d}`, kind === 'sweets' ? 'MITHAI' : 'CHAI STALL', [
    { from: h.world(g, -4.2, 2.4, 5.4), to: h.world(g, -2.0, 1.9, 3.4), look: h.world(g, 0, 1.2, 0), dur: 2.4, fov: 54, fov1: 46, ease: 'out', handheld: 0.08 }
  ])
  const vendor = G.addActor(kind === 'sweets' ? 'chaiwala' : 'chaiwala')
  const vp = h.world(g, 0, 0, -2.0)
  vendor.place(vp.x, vp.z, g.rotation.y); vendor.sfx = false; vendor.pose('stand')
  G.addInteract({ pos: new THREE.Vector3(vp.x, 1, vp.z), label: `${label} · E`, r: 3, cone: -1, once: false,
    onUse: () => { void spotOrder(G, L, `stall${d}`, () => {
      const lines = kind === 'sweets'
        ? ['Mithai lo bhaiya, garam gulab jamun!', 'Have some sweets, brother — hot gulab jamun!']
        : ['Aao bhaiya, garam chai aur paratha!', 'Come, brother — hot tea and parathas!']
      G.ui.say('Chaiwala', lines[0], lines[1], { pos: new THREE.Vector3(vp.x, 1.2, vp.z) })
      G.audio.teaGlass && G.audio.teaGlass()
    }) } })
  return s
}

// A fuel stop: wide canopy, three dispensers with hoses and a road-facing sign.
function fuelStop(G, L, h, d, off, label) {
  const g = new THREE.Group(), red = M('#b3261e'), white = M('#e8e6dc')
  bx(g, 9, 0.3, 5, white, 0, 4.0, 0)
  bx(g, 9, 0.08, 5, red, 0, 3.8, 0)
  for (const x of [-4, 4]) for (const z of [-2.1, 2.1]) cyl(g, 0.12, 0.12, 4.0, M('#9a9890'), x, 0, z, 10)
  bx(g, 7.5, 0.18, 2.2, M('#8a877e'), 0, 0, 0)
  for (const x of [-2.4, 0, 2.4]) {
    bx(g, 0.72, 1.65, 0.58, red, x, 0.18, 0)
    bx(g, 0.56, 0.47, 0.05, M('#111c26'), x, 1.05, 0.31)
    const hose = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.025, 6, 14, Math.PI * 1.25), M('#1c1c1c'))
    hose.position.set(x + 0.3, 0.92, 0.44); hose.rotation.set(0, Math.PI / 2, -0.35); g.add(hose)
  }
  const board = signboard(label, '#b3261e', '#f4f0e0', 3.2, 1.1); board.position.set(0, 0, 3.4); g.add(board)
  const s = h.put(g, d, off)
  L.walk.circle(s.x, s.z, 1.2)
  spots(L, `fuel${d}`, 'FUEL STOP', [
    { from: h.world(g, -5.2, 2.8, 7.2), to: h.world(g, -2.6, 2.0, 4.4), look: h.world(g, 0, 1.4, 0), dur: 2.4, fov: 54, fov1: 46, ease: 'out', handheld: 0.08 }
  ])
  const at = G.addActor('chaiwala'); const wp = h.world(g, 0, 0, 1.5)
  at.place(wp.x, wp.z, g.rotation.y); at.sfx = false
  G.addInteract({ pos: new THREE.Vector3(wp.x, 1, wp.z), label: 'Tank full karwao · E', r: 3, cone: -1, once: false,
    onUse: () => { void spotOrder(G, L, `fuel${d}`, () => { G.tankFull = true; G.ui.say('Attendant', 'Full kar diya bhaiya, safar achha ho!', 'Filled it up, brother — safe travels!', { pos: new THREE.Vector3(wp.x, 1.2, wp.z) }); G.ui.toast('Tank full [ic:petrol] · Tank full', 2.4); G.audio.pour && G.audio.pour(wp, 1.2) }) } })
  return s
}

export function addRoadStops(G, L, h) {
  const { side, put, world, hwAt } = h
  const OFF = (d, m = 3) => hwAt(d) + m

  // ---- a friend's / cousin's house in the town stretch -------------------
  // The cousin who told Nishant about the campsite lives here — a warm landmark.
  const fh = side(336, -OFF(336, 9))
  const friendHouse = buildHouse(L, { x: fh.x, z: fh.z, w: 7, d: 6, h: 3, rot: fh.yaw,
    col: '#d8c2a0', roof: 'tile', interior: false, name: "Cousin's Home" })
  L.refs.friendHouse = new THREE.Vector3(fh.x, 1.2, fh.z)
  h.NO_TREES.push({ x: fh.x, z: fh.z, r: 16 })
  // The house pass: from the lane, up the front step, in past the door.
  {
    const g = new THREE.Group(); g.position.set(fh.x, 0, fh.z); g.rotation.y = fh.yaw
    spots(L, 'cousin', "COUSIN'S GHAR", [
      { from: h.world(g, -5.4, 3.2, 9.5), to: h.world(g, -2.4, 2.1, 6.4), look: h.world(g, 0, 1.8, 0), dur: 2.6, fov: 54, fov1: 46, ease: 'out', handheld: 0.08 }
    ])
    L.group.add(g)
  }
  G.addInteract({ pos: new THREE.Vector3(fh.x, 1, fh.z), label: "Cousin's ghar · E", r: 3.4, cone: -1, once: false,
    onUse: () => { void spotOrder(G, L, 'cousin', () => G.ui.say('Biker', 'Mera cousin yahin rehta hai — jharna wala spot isi ne bataya tha.', 'My cousin lives here — he is the one who told us about the waterfall spot.', { pos: new THREE.Vector3(fh.x, 1.2, fh.z) })) } })

  // ---- extra food stops ---------------------------------------------------
  foodStall(G, L, h, 96, -OFF(96, 2.5), 'CHAI · PARATHA')
  foodStall(G, L, h, 318, OFF(318, 2.5), 'SWEETS · NAMKEEN', 'sweets')
  foodStall(G, L, h, 660, -OFF(660, 2.5), 'DHABA · PARATHA')
  foodStall(G, L, h, 812, OFF(812, 2.5), 'CHAI STALL')
  foodStall(G, L, h, 902, -OFF(902, 2.5), 'SWEETS · CHAI', 'sweets')

  // ---- more fuel ----------------------------------------------------------
  fuelStop(G, L, h, 706, OFF(706, 6), 'FUEL · OPEN 24H')
  fuelStop(G, L, h, 872, -OFF(872, 6), 'PETROL PUMP')

  // ---- a couple of small shops in the long stretch ------------------------
  for (const [d, off, name, bg] of [
    [632, OFF(632, 4.8), 'KIRANA STORE', '#8a3a2a'],
    [748, -OFF(748, 4.8), 'BAKERY · BREAD', '#2a5a7a'],
    [842, OFF(842, 4.8), 'GENERAL STORE', '#8a3a2a']
  ]) {
    const p = side(d, off)
    building(L, { x: p.x, z: p.z, w: 5.4, d: 4.6, h: 2.8, rot: p.yaw + (off > 0 ? Math.PI / 2 : -Math.PI / 2),
      col: '#cdb894', roof: 'flat', interior: false, name, signBg: bg, awning: true })
    const npc = G.addActor('farmer'); const q = side(d + 2, off - Math.sign(off) * 2)
    npc.place(q.x, q.z, off > 0 ? Math.PI : 0); npc.sfx = false; npc.pose('stand')
    G.addInteract({ pos: new THREE.Vector3(q.x, 1, q.z), label: 'Dukaandar se baat karo · T', talk: true, key: 'T', r: 2.8, cone: -1, once: false,
      onUse: () => G.ui.say('Dukaandar', 'Kya chahiye bhaiya?', 'What do you need, brother?', { pos: new THREE.Vector3(q.x, 1.2, q.z) }) })
  }

  // ---- small joys along the way: parked bikes, a cow, roadside trees ------
  for (const [d, off] of [[640, -OFF(640, 1)], [690, OFF(690, 1)], [780, -OFF(780, 1)], [860, OFF(860, 1)], [930, -OFF(930, 1)]]) {
    const p = side(d, off); const bk = motorbike(['#a31d1d', '#1d3f7a', '#2a2a2e'][Math.floor(R.next() * 3)])
    bk.position.set(p.x, 0, p.z); bk.rotation.y = p.yaw + Math.PI / 2; L.add(bk); L.walk.circle(p.x, p.z, 0.6)
  }
  const cx = side(760, -OFF(760, 1)); const cow = G.addActor('farmer')
  cow.place(cx.x, cx.z, 0); cow.sfx = false; cow.pose('stand')

  // ---- scenery: fields, palms, a long run of poles to the forest ----------
  for (let d = 640; d < 1020; d += 30) {
    const p = side(d, (R.next() < 0.5 ? -1 : 1) * (hwAt(d) + R.range(20, 40)))
    sph(L.group, R.range(1.4, 2.2), M('#6f9c50'), p.x, R.range(3, 5), p.z, 1.2, 1.4, 1.2)
  }
  for (let d = 650; d < 1000; d += 40) { const p = side(d, -(hwAt(d) + 1.5)); pole(L, p.x, p.z, 8) }
  L.refs.roadStops = true
}

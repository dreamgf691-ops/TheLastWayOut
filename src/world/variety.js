// Parameterized procedural models — variety from arguments, not one-off art.
// Everything is lightweight geometry + shared materials, safe for software WebGL.
import * as THREE from 'three'
import { withPBR } from './pbr.js'
import { bx, cyl, sph, buildHouse, signboard, motorbike, carModel, truck, carAltModel, carUnpaintedModel } from './build.js'
import { tex } from './textures.js'


import { buildHuman } from './humanRig.js'
import { glbHumanFromOptions } from './glbHuman.js'

const mat = (c, o = {}) => withPBR(new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o }))
const SKIN = ['#8d5b3b', '#a46d49', '#9a6544', '#7a4a30', '#b07c55', '#6f462b', '#c08a63']
const CLOTH = [
  ['#27424a', '#8aa0a6', 'check'], ['#b5532a', '#d9a06a', 'stripe'], ['#3a5a3a', '#9aa87a', 'check'],
  ['#6a3a5a', '#b090a0', 'stripe'], ['#4a4a52', '#9a9aa0', 'check'], ['#c9a227', '#8a5a20', 'plain'],
  ['#e8e0cc', '#e8e0cc', 'plain'], ['#8b1d2c', '#e0b13a', 'print']
]
const pick = (a) => a[Math.floor(Math.random() * a.length)]

// A human with age / build / gender / role / clothing driven entirely by options.
// age: 'child' | 'teen' | 'adult' | 'elder'  — changes height, head/body ratio, hair and face.
export const human = (o = {}) => glbHumanFromOptions(o) || buildHuman(o)

// A ghost: translucent, tall, void face, white eyes, tattered cloth, floats.
export function ghost(o = {}) {
  const g = new THREE.Group()
  const h = o.h || 1.9
  const pale = new THREE.MeshStandardMaterial({ color: o.color || '#c9d3d8', transparent: true, opacity: 0.42, roughness: 1, depthWrite: false })
  const dark = new THREE.MeshBasicMaterial({ color: '#05070a' })
  const eyes = new THREE.MeshBasicMaterial({ color: '#eaf6ff' })
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, h * 0.72, 9), pale)
  body.position.y = h * 0.38; g.add(body)
  sph(g, 0.19, pale, 0, h * 0.84, 0, 0.9, 1.15, 0.9)
  sph(g, 0.16, dark, 0, h * 0.85, 0.12, 0.95, 1.1, 0.6) // void face
  for (const side of [-1, 1]) sph(g, 0.03, eyes, side * 0.07, h * 0.87, 0.2, 1, 1.2, 0.5)
  for (let i = 0; i < 6; i++) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.5 + Math.random() * 0.5), pale)
    const a = i / 6 * Math.PI * 2
    strip.position.set(Math.sin(a) * 0.3, h * 0.12, Math.cos(a) * 0.3); strip.rotation.y = a; g.add(strip)
  }
  for (const side of [-1, 1]) {
    cyl(g, 0.035, 0.025, h * 0.5, pale, side * 0.26, h * 0.45, 0, 6)
  }
  g.userData.float = { t: Math.random() * 6, base: 0 }
  return g
}
export function floatGhost(g, dt) { if (g && g.userData.float) { const f = g.userData.float; f.t += dt; g.position.y = Math.sin(f.t * 1.1) * 0.1; g.rotation.y = Math.sin(f.t * 0.4) * 0.15 } }

// Vehicle variants from a small set of parameters; existing base models reused.
// Wheels are a shared helper so the different Indian-road vehicles read clearly
// even at a distance (silhouette matters more than detail here).
// Wheels are tagged so traffic can roll them at the right speed and direction.
// The cylinder's local Y is its axle; after rotation.z = PI/2 the axle lies on
// world X, so spinning local Y (not world X) rolls the wheel forward correctly.
// A round tube spanning two world-space points — lets a frame/shaft/rail run
// from A to B without hand-computing rotation. Cheap (one cylinder per call).
/**
 * @param {import('three').Object3D} g
 * @param {[number,number,number] | import('three').Vector3} a
 * @param {[number,number,number] | import('three').Vector3} b
 * @param {number} r @param {import('three').Material} m @param {number} [seg]
 */
const rod = (g, a, b, r, m, seg = 6) => {
  const A = a instanceof THREE.Vector3 ? a.clone() : new THREE.Vector3(...a)
  const B = b instanceof THREE.Vector3 ? b.clone() : new THREE.Vector3(...b)
  const d = B.clone().sub(A)
  const len = d.length() || 1e-3
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m)
  mesh.position.copy(A).add(B).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())
  mesh.castShadow = true; g.add(mesh); return mesh
}
/**
 * @typedef {Object} WheelOpts
 * @property {string} [rubber] @property {string} [rim] @property {number} [seg]
 * @property {number} [rimScale] @property {number} [spokes]
 * @property {string|boolean|null} [fender] @property {boolean} [drum]
 */
// Wheel helper shared by every procedural vehicle. Builds a tyre + tread ring +
// rim + hub + lug nuts (and an optional fender/brake drum) and tags a spin
// descriptor so traffic can roll it. All rotating parts live in `spinG`, which
// is pre-rotated so its local Y is the axle; traffic spins spinG.rotation.y.
// Kept cheap: one tube-ish tyre, one rim, a handful of spokes/bolts.
/**
 * @param {import('three').Object3D} g
 * @param {number} x @param {number} y @param {number} z
 * @param {number} r @param {number} w @param {string} [col] @param {WheelOpts} [opt]
 */
const wheel = (g, x, y, z, r, w, col = '#161616', opt = {}) => {
  const root = new THREE.Group(); root.position.set(x, y, z); g.add(root)
  const spinG = new THREE.Group(); spinG.rotation.z = Math.PI / 2; root.add(spinG) // local Y = axle
  const rubber = mat(opt.rubber || col, { roughness: 0.95 })
  const rimM = mat(opt.rim || '#a6a29a', { metalness: 0.55, roughness: 0.45 })
  const darkM = mat('#1a1c1e', { roughness: 0.8 })
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, opt.seg || 18, 1), rubber)
  spinG.add(tyre)
  // Tread shoulder rings just proud of the tyre so the wheel reads as rubber.
  for (const s of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(r * 0.93, w * 0.16, 6, opt.seg || 18), rubber)
    band.rotation.x = Math.PI / 2; band.position.y = s * w * 0.42; spinG.add(band)
  }
  // Rim disc + inset + hub cap.
  const rimR = r * (opt.rimScale || 0.62)
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, w * 0.66, opt.seg || 18), rimM)
  spinG.add(disc)
  const inset = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.72, rimR * 0.72, w * 0.7, opt.seg || 18), darkM)
  spinG.add(inset)
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.28, rimR * 0.28, w * 0.74, 10), rimM)
  spinG.add(hub)
  // Spokes / lug nuts: a few cheap boxes arranged around the axle.
  const nS = opt.spokes ?? 5
  for (let i = 0; i < nS; i++) {
    const a = i / nS * Math.PI * 2
    const sp = new THREE.Mesh(new THREE.BoxGeometry(rimR * 0.16, w * 0.62, rimR * 1.2), darkM)
    sp.position.set(Math.cos(a) * rimR * 0.46, 0, Math.sin(a) * rimR * 0.46)
    sp.rotation.y = a; spinG.add(sp)
  }
  // Fender / mudguard hugging the top of the wheel (non-spinning).
  if (opt.fender) {
    const guard = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.18, r * 1.18, Math.max(w * 1.3, 0.14), 20, 1, true, Math.PI * 1.05, Math.PI * 0.9),
      mat(opt.fender === true ? '#202222' : opt.fender, { roughness: 0.6, side: THREE.DoubleSide })
    )
    guard.rotation.z = Math.PI / 2; guard.position.y = w * 0.02; root.add(guard)
  }
  // Brake drum on the inboard face.
  if (opt.drum) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.8, rimR * 0.8, 0.02, 12), mat('#3a3d40', { metalness: 0.5, roughness: 0.6 }))
    drum.rotation.z = Math.PI / 2; drum.position.x = -w * 0.5; root.add(drum)
  }
  // z rotation puts the axle on world X; local +Y points -X, so rolling forward
  // requires a negative local-Y rotation.
  const spin = { mesh: spinG, hub, radius: r, axis: 'y', sign: -1 }
  root.userData.spin = spin
  spinG.userData.spin = spin
  ;(g.userData.wheels || (g.userData.wheels = [])).push(spin)
  return root
}
/**
 * @typedef {Object} VehicleOpts
 * @property {string} [kind] @property {string} [variant] @property {string} [color]
 */
/**
 * @param {VehicleOpts} [o]
 * @returns {import('three').Group}
 */
export function vehicle(o = {}) {
  const kind = o.kind || 'bike', variant = o.variant || pick(['standard', 'sports', 'cruiser', 'dirt'])
  const col = o.color || pick(['#c8c8c8', '#8a1c1c', '#1d3f7a', '#e0d8c0', '#2d5a3a', '#3a3a3e', '#b8892a'])
  let g
  if (kind === 'car') {
    // Imported bodies get dressed with wheels, lamps, mirrors, plates and trim
    // so they read as finished cars rather than bare shells.
    g = variant === 'suv' ? carAltModel(col) : variant === 'hatch' ? carUnpaintedModel(col) : carModel(col)
    const suv = variant === 'suv', hatch = variant === 'hatch'
    if (suv) g.scale.set(1.05, 1.22, 1.0)
    if (hatch) g.scale.set(0.95, 0.95, 0.9)
    dressCar(g, { col, suv, hatch })
  } else if (kind === 'truck') {
    if (variant === 'cargo') { g = truck() }
    else {
      // Tanker: a cab up front and a horizontal cylindrical drum on a chassis,
      // with mudflaps, a walkway, hazard chevrons and a rear ladder.
      g = new THREE.Group()
      const cabM = mat(col), chassis = mat('#2a2c2e', { roughness: 0.9 })
      bx(g, 2.4, 1.7, 2.0, cabM, 0, 0.7, 3.4)                       // cab
      bx(g, 2.24, 0.62, 0.06, mat('#0e151b', { metalness: 0.3, roughness: 0.15 }), 0, 1.62, 4.43) // windscreen
      bx(g, 2.44, 0.16, 0.2, mat('#33363a'), 0, 0.5, 4.42)           // front bumper
      for (const s of [-1, 1]) {
        // headlamps + indicator + mirrors
        bx(g, 0.4, 0.16, 0.05, mat('#fff3c8', { emissive: '#5a5028' }), s * 0.85, 0.72, 4.42)
        bx(g, 0.16, 0.1, 0.05, mat('#e0a020', { emissive: '#3a2808' }), s * 0.55, 0.5, 4.44)
        const stalk = cyl(g, 0.02, 0.02, 0.34, mat('#222'), s * 1.24, 1.6, 4.32, 5); stalk.rotation.z = s * 0.35
        const mir = bx(g, 0.05, 0.24, 0.14, mat('#15181b'), s * 1.34, 1.6, 4.34)
      }
      // chassis rail + fuel tank + drum
      bx(g, 2.4, 0.22, 6.6, chassis, 0, 0.62, -0.9)
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 5.4, 18), mat('#c9c4b4', { roughness: 0.55, metalness: 0.2 }))
      tank.rotation.x = Math.PI / 2; tank.position.set(0, 1.35, -1.3); g.add(tank)
      // dished end caps + reinforcing bands + a top manhole
      for (const z of [1.35, -3.85]) { const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.86, 0.16, 18), mat('#b6b1a1', { metalness: 0.3 })); cap.rotation.x = Math.PI / 2; cap.position.set(0, 1.35, z); g.add(cap) }
      for (const z of [0.9, -0.9, -2.7]) { const band = new THREE.Mesh(new THREE.TorusGeometry(1.01, 0.045, 5, 20), mat('#5a5a54')); band.position.set(0, 1.35, z); band.rotation.y = Math.PI / 2; g.add(band) }
      cyl(g, 0.26, 0.26, 0.14, mat('#8a8c88', { metalness: 0.4 }), 0, 2.4, -1.3, 10) // manhole
      // hazard chevron panel on the tail + ladder
      bx(g, 2.2, 1.4, 0.08, mat('#e0e0d8'), 0, 0.7, -4.02)
      for (let i = 0; i < 5; i++) { const ch = bx(g, 0.34, 1.4, 0.09, mat(i % 2 ? '#c8261a' : '#eef0ea'), -0.88 + i * 0.44, 0.7, -4.03); ch.rotation.z = 0 }
      for (let i = 0; i < 4; i++) bx(g, 0.5, 0.04, 0.02, mat('#5a5c58'), 0.9, 0.4 + i * 0.36, -4.14) // ladder rungs
      // mudguards + rear lamp clusters
      for (const z of [1.0, -2.0, -3.4]) for (const s of [-1, 1]) wheel(g, s * 1.1, 0.5, z, 0.5, 0.34, '#141414', { fender: s * 1 === 1 ? '#202222' : '#202222', spokes: 6 })
      for (const s of [-1, 1]) { bx(g, 0.16, 0.28, 0.06, mat('#b01a12', { emissive: '#500600' }), s * 0.9, 0.7, -4.06); bx(g, 0.12, 0.1, 0.06, mat('#e0a020', { emissive: '#3a2808' }), s * 0.7, 0.55, -4.06) }
      // exhaust stack behind the cab
      const pipe = cyl(g, 0.07, 0.07, 2.2, mat('#8a8c88', { metalness: 0.7, roughness: 0.35 }), -1.24, 0.5, 2.3, 8)
      cyl(g, 0.1, 0.07, 0.16, mat('#2a2c2e'), -1.24, 2.7, 2.3, 8)
    }
  } else if (kind === 'auto') {
    // Three-wheeled auto rickshaw: domed bonnet, curved canopy, rolled side
    // rails with step-through, windscreen, mirrors, headlamp, fare meter, and
    // a canopy roof board. Reads instantly as an Indian auto at any distance.
    g = new THREE.Group()
    const body = mat(col, { roughness: 0.5 }), accent = mat(col === '#d8b02a' ? '#c8781a' : '#d8b02a', { roughness: 0.5 }), dark = mat('#1e2226')
    bx(g, 1.42, 0.66, 2.2, body, 0, 0.62, 0.1)                     // main tub
    // domed front bonnet
    const bonnet = new THREE.Mesh(new THREE.SphereGeometry(0.52, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), body)
    bonnet.scale.set(1.4, 0.82, 1.15); bonnet.position.set(0, 0.86, 1.12); g.add(bonnet)
    // rounded canopy shell (halved cylinder along Z)
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 1.7, 16, 1, false, 0, Math.PI), accent)
    canopy.rotation.set(Math.PI / 2, 0, 0); canopy.position.set(0, 1.42, -0.35); g.add(canopy)
    bx(g, 1.5, 0.1, 1.66, accent, 0, 1.5, -0.35)                   // roof rim
    // roll bars / side rails with an open step-through door on the left
    for (const s of [-1, 1]) {
      if (s < 0) { // open doorway: two uprights + a step
        bx(g, 0.07, 0.72, 0.07, dark, s * 0.78, 0.9, 0.55)
        bx(g, 0.07, 0.72, 0.07, dark, s * 0.78, 0.9, -1.05)
        bx(g, 0.12, 0.1, 0.7, mat('#3a3f44'), s * 0.72, 0.42, -0.2) // running board
      } else {
        bx(g, 0.05, 0.7, 1.55, accent, s * 0.78, 0.95, -0.25)       // closed side panel
      }
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.44), mat('#8fb4c4', { transparent: true, opacity: 0.5, side: THREE.DoubleSide }))
      glass.rotation.y = Math.PI / 2; glass.position.set(s * 0.8, 1.2, -0.35); g.add(glass)
      // mirror on a stalk
      const stalk = cyl(g, 0.015, 0.015, 0.24, dark, s * 0.62, 1.28, 1.02, 5); stalk.rotation.z = s * 0.4
      bx(g, 0.04, 0.16, 0.1, dark, s * 0.7, 1.36, 1.02)
    }
    // raked windscreen
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.56), mat('#4a6774', { transparent: true, opacity: 0.55, side: THREE.DoubleSide }))
    screen.position.set(0, 1.18, 0.72); screen.rotation.x = -0.32; g.add(screen)
    // driver bench, floor and a steering column
    bx(g, 1.1, 0.14, 0.5, mat('#23272a'), 0, 0.86, 0.35)
    bx(g, 1.2, 0.06, 1.4, mat('#15181b'), 0, 0.5, -0.4)
    const col2 = cyl(g, 0.03, 0.03, 0.5, mat('#333'), 0, 0.99, 0.78, 6); col2.rotation.x = 0.4
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 5, 12), mat('#222')); ring.position.set(0, 1.12, 0.62); ring.rotation.x = 0.5; g.add(ring)
    // headlamp + indicators + tail lamps
    const lamp = sph(g, 0.11, mat('#fff6d8', { emissive: '#ffe3a0', emissiveIntensity: 0.4 }), 0, 0.82, 1.52)
    for (const s of [-1, 1]) {
      sph(g, 0.05, mat('#e0a020', { emissive: '#3a2808' }), s * 0.4, 0.8, 1.5)
      sph(g, 0.05, mat('#b02020', { emissive: '#500000' }), s * 0.4, 0.66, -1.24)
    }
    // single front wheel + two rear wheels (with fenders)
    wheel(g, 0, 0.36, 1.28, 0.34, 0.14, '#141414', { fender: col, spokes: 4 })
    for (const s of [-1, 1]) wheel(g, s * 0.72, 0.36, -0.85, 0.34, 0.16, '#141414', { fender: col, spokes: 4 })
    // canopy roof board + fare meter
    const board = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.22), new THREE.MeshBasicMaterial({ map: tex.sign('AUTO', '#d8b020', '#111', 256, 96, '700 58px Inter, sans-serif'), side: THREE.DoubleSide }))
    board.position.set(0, 1.52, 0.48); g.add(board)
    bx(g, 0.16, 0.14, 0.09, mat('#222b33'), 0.42, 0.9, 0.72) // fare meter
  } else if (kind === 'van') {
    // Tempo / small commercial van: real cab with pillar-framed glass, sliding
    // side door line, bumpers, headlamps, mirrors, roof ribbing and mudflaps.
    g = new THREE.Group()
    const bodyM = mat(col, { roughness: 0.55 }), glassM = mat('#2f3d46', { transparent: true, opacity: 0.78, metalness: 0.3, roughness: 0.15 })
    bx(g, 1.9, 1.52, 4.2, bodyM, 0, 0.98, -0.2)                    // main box
    bx(g, 1.86, 0.34, 1.42, bodyM, 0, 1.86, 1.58)                  // cab roof step
    bx(g, 1.86, 1.0, 1.36, bodyM, 0, 1.2, 1.62)                    // cab front
    // windscreen + side glass with dark pillar frames
    const wind = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.72), glassM); wind.position.set(0, 1.5, 2.31); wind.rotation.x = -0.06; g.add(wind)
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.58), glassM); side.rotation.y = Math.PI / 2; side.position.set(s * 0.955, 1.5, 1.62); g.add(side)
      // sliding-door seam + handle on the cargo side
      bx(g, 0.02, 0.9, 0.04, mat('#0f1418'), s * 0.955, 1.0, -0.1)
      bx(g, 0.03, 0.06, 0.12, mat('#9aa0a4', { metalness: 0.6 }), s * 0.96, 0.95, -0.2)
      // mirrors
      const stalk = cyl(g, 0.02, 0.02, 0.3, mat('#222'), s * 1.0, 1.55, 2.24, 5); stalk.rotation.z = s * 0.3
      bx(g, 0.05, 0.2, 0.12, mat('#15181b'), s * 1.08, 1.6, 2.26)
      // headlamp + indicator at the front, tail lamp at the rear
      bx(g, 0.2, 0.14, 0.05, mat('#f2e6b8', { emissive: '#6a5a2a' }), s * 0.68, 0.72, 2.3)
      bx(g, 0.16, 0.3, 0.05, mat('#b01a12', { emissive: '#500600' }), s * 0.86, 0.9, -2.31)
    }
    // bumpers + grille + roof ribs + wipers
    bx(g, 1.94, 0.16, 0.18, mat('#2a2c2e'), 0, 0.42, 2.34)
    bx(g, 1.7, 0.16, 0.06, mat('#15181b'), 0, 0.62, 2.33)
    for (let i = -1; i <= 1; i++) bx(g, 1.8, 0.03, 0.06, mat('#0f1214'), 0, 2.02, 1.0 + i * 0.5)
    for (const s of [-1, 1]) { const wiper = cyl(g, 0.01, 0.01, 0.4, mat('#111'), s * 0.4, 1.18, 2.32, 4); wiper.rotation.set(0.6, 0, s * 0.3) }
    for (const z of [1.35, -1.6]) for (const s of [-1, 1]) wheel(g, s * 0.92, 0.45, z, 0.44, 0.22, '#141414', { fender: '#202222', spokes: 5 })
  } else if (kind === 'tractor') {
    // Farm tractor: engine block, long bonnet, big rear drive wheels with deep
    // lugs, small front wheels, fenders, exhaust stack, steering wheel and a
    // driver's seat pan.
    g = new THREE.Group()
    const bodyM = mat(col, { roughness: 0.6 }), dark = mat('#2a2a28', { roughness: 0.85 }), steel = mat('#6a6c68', { metalness: 0.6, roughness: 0.4 })
    bx(g, 0.9, 0.7, 1.5, bodyM, 0, 0.9, 0.75)                       // bonnet
    bx(g, 0.78, 0.5, 0.5, dark, 0, 1.0, 1.55)                       // radiator/grille
    bx(g, 0.94, 0.12, 1.6, mat('#15181b'), 0, 1.28, 0.75)           // bonnet top trim
    bx(g, 1.0, 0.6, 1.1, bodyM, 0, 1.25, -0.55)                     // cab block
    // fenders over the rear wheels
    for (const s of [-1, 1]) {
      const fend = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.16, 16, 1, true, Math.PI * 0.9, Math.PI * 0.9), bodyM)
      fend.rotation.z = Math.PI / 2; fend.position.set(s * 0.86, 0.72, -0.9); g.add(fend)
    }
    // big rear wheels with drum-like hubs, small front wheels
    for (const s of [-1, 1]) wheel(g, s * 0.9, 0.64, -0.9, 0.64, 0.3, '#141414', { rim: '#b03a20', rimScale: 0.5, spokes: 8, drum: true })
    for (const s of [-1, 1]) wheel(g, s * 0.62, 0.3, 1.45, 0.3, 0.18, '#141414', { rim: '#9a9c98', spokes: 4 })
    // exhaust stack + air intake + steering wheel + seat pan + headlamps
    cyl(g, 0.05, 0.045, 1.1, steel, 0.34, 1.7, 1.15, 8)
    cyl(g, 0.07, 0.06, 0.16, dark, 0.34, 2.28, 1.15, 8)
    const col3 = cyl(g, 0.03, 0.03, 0.5, mat('#222'), 0, 1.55, 0.05, 6); col3.rotation.x = 0.5
    const sw = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 5, 14), mat('#1a1c1e')); sw.position.set(0, 1.74, -0.05); sw.rotation.x = 0.5; g.add(sw)
    bx(g, 0.42, 0.1, 0.42, mat('#222'), 0, 1.22, -0.7)              // seat pan
    bx(g, 0.4, 0.4, 0.08, mat('#1c1e20'), 0, 1.45, -0.92)           // seat back
    for (const s of [-1, 1]) bx(g, 0.14, 0.12, 0.05, mat('#fff3c8', { emissive: '#5a5028' }), s * 0.3, 1.02, 1.82)
    // roof canopy on four posts (common on Indian tractors)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.022, 0.022, 1.1, mat('#3a3c38'), sx * 0.52, 1.9, -0.1 + sz * 0.5, 5)
    bx(g, 1.16, 0.06, 1.16, mat('#c8b060', { roughness: 0.7 }), 0, 2.48, -0.1)
  } else if (kind === 'cycle') {
    // Bicycle: a proper diamond frame (top/down/seat/chain stays + fork) joining
    // two spoked wheels, with a saddle, swept handlebars, a bell, chainring +
    // pedals and a rear carrier. Frame tubes are built point-to-point so the
    // geometry actually closes into a diamond instead of loose sticks.
    g = new THREE.Group()
    const frameM = mat(col, { roughness: 0.4, metalness: 0.3 }), steel = mat('#9aa0a4', { metalness: 0.7, roughness: 0.35 }), dark = mat('#24272a')
    const R = 0.34
    // wheel centres
    const rearC = [0, R, -0.6], frontC = [0, R, 0.6]
    wheel(g, 0, R, -0.6, R, 0.045, '#1a1c1e', { rim: '#9a9c98', spokes: 8, fender: '#2a2c2e' })
    wheel(g, 0, R, 0.6, R, 0.045, '#1a1c1e', { rim: '#9a9c98', spokes: 8 })
    // frame nodes
    const bb = [0, 0.34, -0.05]     // bottom bracket
    const seatTop = [0, 0.92, -0.28] // saddle post top
    const headTop = [0, 0.9, 0.46]   // head tube top
    // top tube, down tube, seat tube, chain stays, seat stays
    rod(g, [0, 0.86, -0.24], [0, 0.84, 0.42], 0.024, frameM)
    rod(g, bb, [0, 0.82, 0.4], 0.024, frameM)
    rod(g, bb, seatTop, 0.022, frameM)
    rod(g, bb, rearC, 0.018, frameM)
    rod(g, seatTop, rearC, 0.016, frameM)
    // fork (head tube down to the front axle)
    rod(g, headTop, frontC, 0.016, steel)
    rod(g, [0, 0.86, 0.44], [0, 1.0, 0.5], 0.02, steel)   // head tube
    // seat post + saddle
    rod(g, seatTop, [0, 0.96, -0.3], 0.016, steel)
    bx(g, 0.11, 0.05, 0.24, dark, 0, 0.99, -0.3)
    // stem + swEPT handlebars + grips + bell
    rod(g, [0, 1.0, 0.5], [0, 1.02, 0.56], 0.016, steel)
    const bar = cyl(g, 0.014, 0.014, 0.54, steel, 0, 1.02, 0.57, 6); bar.rotation.z = Math.PI / 2
    for (const s of [-1, 1]) { const grip = cyl(g, 0.02, 0.02, 0.1, mat('#9a1a1a'), s * 0.24, 1.02, 0.57, 6); grip.rotation.z = Math.PI / 2 }
    sph(g, 0.03, steel, 0.14, 1.05, 0.55)
    // chainring + cranks + pedals
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 4, 14), steel); ring.position.set(0.02, bb[1], bb[2]); ring.rotation.y = Math.PI / 2; g.add(ring)
    for (const s of [-1, 1]) { const crank = cyl(g, 0.012, 0.012, 0.17, steel, s * 0.08, bb[1], bb[2], 5); crank.rotation.z = Math.PI / 2; bx(g, 0.16, 0.02, 0.05, dark, s * 0.15, bb[1], bb[2]) }
    // rear carrier rack
    bx(g, 0.2, 0.02, 0.44, dark, 0, 0.72, -0.6)
    for (const s of [-1, 1]) rod(g, [s * 0.09, 0.72, -0.4], [s * 0.09, 0.58, -0.6], 0.008, dark, 4)
    // a kickstand so it can stand
    rod(g, [0.05, 0.34, -0.2], [0.12, 0.02, -0.45], 0.01, dark, 4)
  } else if (kind === 'cart') {
    // Bullock cart: heavy wooden platform with side rails, two big spoked wheels
    // with iron-shod rims, a yoke beam and long sarangi shafts up front, and a
    // canvas tilt (canopy) over the load.
    g = new THREE.Group()
    const wood = mat('#6b4a2c', { roughness: 0.95 }), woodDark = mat('#4a331c', { roughness: 1 }), cloth = mat('#c0a060', { roughness: 0.95 })
    bx(g, 1.7, 0.16, 2.3, wood, 0, 0.72, -0.1)                      // deck
    for (const s of [-1, 1]) {
      bx(g, 0.1, 0.5, 2.1, woodDark, s * 0.82, 0.95, -0.1)          // side rails
      bx(g, 0.06, 0.06, 2.1, wood, s * 0.82, 1.46, -0.1)           // top rail
      wheel(g, s * 0.95, 0.6, 0.05, 0.58, 0.08, '#5a4128', { rim: '#5a4128', rimScale: 0.9, spokes: 10 })
      // long shaft/sarangi
      rod(g, [s * 0.5, 0.82, 0.8], [s * 0.42, 0.78, 3.1], 0.045, wood, 6)
    }
    bx(g, 1.3, 0.12, 0.14, wood, 0, 0.86, 3.1)                      // yoke beam
    // canvas tilt: a half-cylinder shell arching over the rear deck, springing
    // from the side rails so it reads as a supported cover, not a floating shell.
    const tarp = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 1.5, 16, 1, true, Math.PI, Math.PI), cloth)
    tarp.rotation.z = Math.PI / 2; tarp.position.set(0, 0.78, -0.75); tarp.scale.y = 0.82; g.add(tarp)
    // two end bows capping the tilt
    for (const z of [-0.02, -1.48]) { const bow = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.022, 4, 16, Math.PI), wood); bow.position.set(0, 0.78, z); bow.rotation.y = Math.PI / 2; bow.scale.y = 0.82; g.add(bow) }
  } else {
    // Motorcycle variants from the procedural Splendor rig.
    g = motorbike(o.color || pick(['#1c1e22', '#1d3f7a', '#222', '#c8a020']), true)
    if (variant === 'sports') {
      // full fairing, belly pan and a raised tail
      const fair = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(o.color || '#c02020', { roughness: 0.3, metalness: 0.2 }))
      fair.scale.set(0.7, 0.9, 1.9); fair.position.set(0, 0.72, 0.42); g.add(fair)
      bx(g, 0.34, 0.18, 0.6, mat('#111'), 0, 0.42, 0.5)            // belly pan
      bx(g, 0.3, 0.22, 0.4, mat(o.color || '#c02020'), 0, 0.82, -0.62) // tail cowl
    }
    if (variant === 'cruiser') { g.userData.lean.rotation.x = -0.04; bx(g, 0.5, 0.14, 0.5, mat('#202226'), 0, 0.86, -0.2) }
    if (variant === 'dirt') {
      g.scale.set(1.05, 1.12, 1.0)
      bx(g, 0.2, 0.1, 0.3, mat('#d8a020'), 0, 1.0, 0.5)            // front beak
      for (const s of [-1, 1]) bx(g, 0.06, 0.16, 0.4, mat('#222'), s * 0.42, 0.7, 0.1) // hand guards
      cyl(g, 0.03, 0.03, 0.6, mat('#333'), 0, 1.0, 0.55, 6)
    }
  }
  g.userData.variant = variant
  return g
}

// Dress an imported car shell with the details that make it read as finished:
// wheels on all four corners, head/tail lamps, number plate, grille, mirrors
// and a wing/roof trim. The GLB bodies are boxes with glass; this adds a few
// cheap meshes over the top without touching the underlying shared geometry.
/**
 * @param {import('three').Group} g
 * @param {{ col?: string, suv?: boolean, hatch?: boolean }} [d]
 */
function dressCar(g, { col = '#c8c8c8', suv = false, hatch = false } = {}) {
  const dark = mat('#141618', { roughness: 0.75 })
  const chrome = mat('#b8bcc0', { metalness: 0.85, roughness: 0.3 })
  const glass = mat('#0e1318', { roughness: 0.1, metalness: 0.5 })
  const halfW = suv ? 0.9 : hatch ? 0.82 : 0.86
  const wheelR = suv ? 0.38 : hatch ? 0.3 : 0.33
  const axleZ = suv ? 1.32 : hatch ? 1.16 : 1.3
  const wheelY = wheelR + 0.02
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    wheel(g, sx * (halfW - 0.06), wheelY, sz * axleZ, wheelR, 0.22, '#141414', { rim: '#9ca1a6', spokes: 4, fender: null })
  }
  // number plates front + rear (white / yellow like Indian plates)
  /** @param {number} z @param {number} ry @param {string} bg */
  const plate = (z, ry, bg) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.14), new THREE.MeshStandardMaterial({ map: tex.sign('MH 04 AB 1234', bg, '#111', 384, 128, '700 54px Inter, sans-serif'), roughness: 0.7 }))
    m.position.set(0, 0.45, z); m.rotation.y = ry; g.add(m)
  }
  plate(axleZ * 1.03 + 0.06, 0, '#f2f0e6'); plate(-(axleZ * 1.03 + 0.06), Math.PI, '#e8d24a')
  // lamps + grille + mirrors + roof trim
  for (const s of [-1, 1]) {
    const hl = bx(g, 0.34, 0.14, 0.05, new THREE.MeshBasicMaterial({ color: '#fff6d8' }), s * 0.6, 0.66, axleZ * 1.02 + 0.04)
    const tl = bx(g, 0.3, 0.13, 0.05, new THREE.MeshBasicMaterial({ color: '#b01410' }), s * 0.6, 0.66, -(axleZ * 1.02 + 0.04))
    const stalk = cyl(g, 0.015, 0.015, 0.16, dark, s * (halfW + 0.12), 0.98, axleZ * 0.55, 5); stalk.rotation.z = s * 0.4
    bx(g, 0.03, 0.14, 0.09, dark, s * (halfW + 0.18), 1.04, axleZ * 0.55)
  }
  bx(g, 1.1, 0.16, 0.05, dark, 0, 0.55, axleZ * 1.02 + 0.02) // grille
  bx(g, 1.2, 0.1, 0.14, dark, 0, 0.4, axleZ * 1.02 + 0.04)   // front bumper
  bx(g, 1.2, 0.1, 0.14, dark, 0, 0.4, -(axleZ * 1.02 + 0.04)) // rear bumper
  for (const x of [-0.55, 0.55]) bx(g, 0.04, 0.05, 2.0, chrome, x, (suv ? 1.7 : 1.4) + 0.04, -0.2) // roof rails
}

// Building variety: storeys, roof, wall material, a shop name and awnings/balconies.
export function building(L, o = {}) {
  const house = buildHouse(L, o)
  const g = house.group
  const w = o.w || 8, d = o.d || 6, h = o.h || 3
  if (o.name) {
    const sign = signboard(o.name, o.signBg || '#1c3a6a', '#f4e8c0', Math.min(3.2, w * 0.5), 0.9)
    sign.position.set(0, 0, d / 2 + 0.35); g.add(sign)
  }
  if (o.awning) {
    const aw = bx(g, w * 0.8, 0.08, 1.2, mat(o.awningColor || '#a33a1a'), 0, 2.3, d / 2 + 0.6)
    aw.rotation.x = 0.12
  }
  if (o.balcony) {
    bx(g, w * 0.7, 0.1, 0.8, mat('#8a857a'), 0, h + 0.1, d / 2 + 0.4)
    for (let i = -2; i <= 2; i++) cyl(g, 0.02, 0.02, 0.5, mat('#444'), i * (w * 0.12), h + 0.1, d / 2 + 0.7, 5)
  }
  if (o.storeys > 1) {
    for (let i = 1; i < o.storeys; i++) {
      bx(g, w + 0.3, 2.6, d + 0.3, mat(i % 2 ? '#c9b99a' : '#d8c9b0'), 0, h + i * 2.6, 0)
      for (const x of [-w * 0.25, w * 0.25]) bx(g, 0.8, 1.0, 0.06, mat('#203040', { emissive: '#0a1420' }), x, h + i * 2.6 + 0.4, d / 2 + 0.2)
    }
  }
  return house
}

// Tree variants — reuses existing geometry where possible, adds silhouettes.
export function tree(o = {}) {
  const kind = o.kind || pick(['neem', 'banyan', 'palm', 'bush', 'conifer'])
  const s = o.s || 1, g = new THREE.Group()
  const barkM = mat('#6a4a30')
  if (kind === 'palm') {
    cyl(g, 0.12 * s, 0.22 * s, 5 * s, barkM, 0, 0, 0, 8)
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.28 * s, 2.1 * s, 4), mat('#3f7a3a'))
      const a = i / 7 * Math.PI * 2
      leaf.position.set(Math.sin(a) * 0.9 * s, 5 * s, Math.cos(a) * 0.9 * s)
      leaf.rotation.set(Math.PI / 2.6, a, 0); leaf.rotation.z = Math.cos(a) * 0.5; g.add(leaf)
    }
  } else if (kind === 'conifer') {
    cyl(g, 0.1 * s, 0.16 * s, 1.4 * s, barkM, 0, 0, 0, 7)
    for (let i = 0; i < 4; i++) { const cone = new THREE.Mesh(new THREE.ConeGeometry((1.3 - i * 0.25) * s, 1.6 * s, 8), mat('#2f5a34')); cone.position.y = (1.2 + i * 0.9) * s; g.add(cone) }
  } else if (kind === 'banyan') {
    cyl(g, 0.32 * s, 0.5 * s, 3.2 * s, barkM, 0, 0, 0, 9)
    for (let i = 0; i < 5; i++) { const r = (0.8 + i * 0.35) * s; sph(g, (1.5 - i * 0.12) * s, mat('#4a7a3a'), Math.sin(i * 1.7) * r, (3.2 + i * 0.4) * s, Math.cos(i * 1.7) * r) }
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; cyl(g, 0.03 * s, 0.05 * s, 2.4 * s, barkM, Math.sin(a) * 0.9 * s, 0, Math.cos(a) * 0.9 * s, 5) }
  } else if (kind === 'bush') {
    for (let i = 0; i < 5; i++) sph(g, (0.35 + Math.random() * 0.25) * s, mat('#4a7a3a'), (Math.random() - 0.5) * s, (0.3 + Math.random() * 0.3) * s, (Math.random() - 0.5) * s)
  } else {
    cyl(g, 0.14 * s, 0.24 * s, 3.4 * s, barkM, 0, 0, 0, 8)
    for (let i = 0; i < 4; i++) sph(g, (1.1 - i * 0.1) * s, mat(i % 2 ? '#3f6b34' : '#527f3e'), (Math.random() - 0.5) * 1.4 * s, (3.3 + i * 0.5) * s, (Math.random() - 0.5) * 1.4 * s)
  }
  g.userData.kind = kind
  return g
}

// A terrain patch: flat colour + scattered texture tufts, cheap and instanced-free at small counts.
export function terrainPatch(L, x, z, w, d, o = {}) {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(o.color || '#7d9a3a', { roughness: 1 }))
  p.rotation.x = -Math.PI / 2; p.position.set(x, o.y || 0.016, z); if (o.ry) p.rotation.z = o.ry; L.add(p)
  if (o.rows) {
    for (let i = -o.rows; i <= o.rows; i++) {
      const row = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, d * 0.9), mat(o.crop || '#b6a24c'))
      row.position.set(x + i * (w / (o.rows * 2 + 1)), 0.15, z); row.rotation.y = o.ry || 0; L.add(row)
    }
  }
  return p
}

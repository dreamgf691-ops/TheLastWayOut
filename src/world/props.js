// Detailed, low-cost procedural props for story objects that were previously
// only an inventory icon or a plain box. All factories return a THREE.Group in
// metres, ready to be dropped into a level or a character's hand.
import * as THREE from 'three'
import { tex } from './textures.js'
import { lighter } from './build.js'
import { assets } from './assets.js'

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.06, envMapIntensity: 0.8, ...o })
const STEEL = M('#9aa2a3', { metalness: 0.78, roughness: 0.32, envMapIntensity: 1.4 })
const STEEL_D = M('#545b5c', { metalness: 0.7, roughness: 0.4, envMapIntensity: 1.2 })
const CERAMIC = M('#d8d2c2', { roughness: 0.5 })
const WOOD = M('#6b4a2c')
const DARK = M('#17191a', { roughness: 0.9 })
const add = (g, mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); g.add(mesh); return mesh }

// ---- food & drink --------------------------------------------------------


export function makeBiscuit() {
  const g = new THREE.Group()
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 20), M('#c79a5c', { roughness: 0.95 })))
  const rim = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.003, 5, 20), M('#a87a42')), 0, 0.007, 0)
  rim.rotation.x = Math.PI / 2
  for (const [x, z] of [[-0.017, 0], [0.017, 0], [0, -0.017], [0, 0.017]]) {
    add(g, new THREE.Mesh(new THREE.SphereGeometry(0.0026, 6, 5), M('#6d4622')), x, 0.007, z)
  }
  return g
}

// A steel tumbler of red sharbat with one rose petal. Never glows — the story
// insists the drink stays ordinary.
export function makeSharbat(fill = 0.62) {
  const g = new THREE.Group()
  // This tumbler is open-ended, so it needs DoubleSide. Use a dedicated clone:
  // mutating the shared STEEL would silently flip every other steel prop.
  const glassMat = STEEL.clone(); glassMat.side = THREE.DoubleSide
  const glass = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.043, 0.14, 20, 1, true), glassMat))
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.008, 20), STEEL_D), 0, -0.07, 0)
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.049, 0.007, 20), STEEL), 0, 0.069, 0)
  const liquid = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.041, 0.14 * fill, 20), M('#8e1f28', { roughness: 0.25, metalness: 0.05 })), 0, -0.07 + 0.07 * fill, 0)
  g.userData.liquid = liquid
  const petal = add(g, new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), M('#b5484f', { roughness: 0.6 })), 0.012, -0.07 + 0.14 * fill + 0.003, 0)
  petal.scale.set(1, 0.25, 0.7)
  // A bent steel straw and two ice cubes make the tumbler read as a drink.
  const straw = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.19, 6), STEEL_D), 0.027, 0.03, 0)
  straw.rotation.z = -0.22
  for (const [x, z, r] of [[-0.018, 0.012, 0.011], [0.006, -0.017, 0.009]]) {
    const ice = add(g, new THREE.Mesh(new THREE.BoxGeometry(r, r, r), M('#dcecf0', { roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.65 })), x, -0.07 + 0.14 * fill - 0.006, z)
    ice.rotation.set(0.5, 0.7, 0.3)
  }
  return g
}

// A roadside thali: steel plate, two parathas and a small bowl of pickle.
export function makeThali() {
  const g = new THREE.Group()
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.012, 24), STEEL))
  add(g, new THREE.Mesh(new THREE.TorusGeometry(0.166, 0.004, 5, 24), STEEL_D), 0, 0.006, 0).rotation.x = Math.PI / 2
  for (let i = 0; i < 2; i++) {
    const p = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.016, 20), M('#c79a5c', { roughness: 0.95 })), i ? 0.075 : -0.07, 0.015, i * 0.02)
    p.rotation.y = i * 0.6
  }
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.028, 16), M('#9c5a2c')), -0.115, 0.02, -0.09)
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.003, 16), M('#a83b1e', { roughness: 0.5 })), -0.115, 0.034, -0.09)
  // A small katori of dal and a steel spoon complete the thali.
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.03, 0.035, 16), STEEL), 0.11, 0.024, -0.075)
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.003, 16), M('#c8a24a', { roughness: 0.8 })), 0.11, 0.042, -0.075)
  const spoon = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.13, 6), STEEL_D), -0.02, 0.018, 0.1)
  spoon.rotation.y = 0.6
  add(g, new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), STEEL), -0.055, 0.018, 0.14).scale.set(1, 0.35, 1.4)
  return g
}

export function makeLassi() {
  const g = new THREE.Group()
  const cup = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.042, 0.13, 18, 1, true), M('#e8e2d0', { roughness: 0.45 })))
  cup.material.side = THREE.DoubleSide
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.006, 18), M('#c9c2ad')), 0, -0.065, 0)
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.004, 18), M('#f0eada')), 0, 0.058, 0)
  const swirl = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 5, 16, Math.PI * 1.6), M('#f6f0dc')), 0, 0.061, 0)
  swirl.rotation.x = Math.PI / 2
  const straw = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6), M('#d8c9a0')), 0.02, 0.03, 0)
  straw.rotation.z = -0.18
  return g
}

export function makeChai() {
  const g = new THREE.Group()
  const cup = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.026, 0.075, 16, 1, true), M('#9c6a45', { roughness: 0.95 })))
  cup.material.side = THREE.DoubleSide
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.006, 16), M('#6b4a2c')), 0, -0.037, 0)
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.003, 16), M('#b08b5c', { roughness: 0.4 })), 0, 0.032, 0)
  add(g, new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.004, 5, 16), M('#7d5233')), 0, -0.034, 0).rotation.x = Math.PI / 2
  // A proper handle and a small saucer: a kulhad should not look like a cylinder.
  const handle = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.006, 5, 12, Math.PI * 1.4), M('#9c6a45')), 0.048, 0, 0)
  handle.rotation.y = Math.PI / 2
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.006, 16), M('#c6b59a')), 0, -0.044, 0)
  return g
}

// ---- carried & found items ----------------------------------------------

export function makeMatchbox() {
  const g = new THREE.Group()
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.055), M('#9a3d2c')))
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.004, 0.05), M('#c9b18a')), 0, 0.018, 0)
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.002, 0.012), M('#5a5147')), 0, 0.021, -0.014)
  const stick = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.085, 6), M('#e2d6b2')), 0.03, 0.058, 0.005)
  stick.rotation.z = 0.22
  add(g, new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 6), M('#b3261e', { roughness: 0.4 })), 0.039, 0.099, 0.005)
  return g
}

// The real BIC lighter from /models (flat-PBR GLB, procedural fallback in build.js).
export function makeLighter() { return lighter() }

export function makeTwigs(n = 5) {
  const g = new THREE.Group()
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const t = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.009, 0.42, 5), WOOD), Math.sin(a) * 0.028, 0, Math.cos(a) * 0.028)
    t.rotation.set(0.14 * Math.sin(a), a, 0.12 * Math.cos(a))
  }
  add(g, new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.004, 5, 14), M('#9c8a63')), 0, 0.01, 0).rotation.x = Math.PI / 2
  return g
}

export function makePetrolCan() {
  const g = new THREE.Group()
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.17), M('#6b3d24', { metalness: 0.3, roughness: 0.6 })))
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.14), STEEL_D), 0, 0.16, 0)
  add(g, new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.009, 6, 16, Math.PI), STEEL_D), 0, 0.24, 0)
  const spout = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.16, 10), STEEL_D), 0.13, 0.12, 0)
  spout.rotation.z = -0.9
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 12), STEEL), 0.23, 0.06, 0)
  // Stamped ribs, a warning label and a cap tether.
  for (const y of [-0.09, -0.03, 0.03]) add(g, new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.01, 0.18), STEEL_D), 0, y, 0)
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.08), new THREE.MeshBasicMaterial({ map: tex.sign('PETROL\n2L', '#d8a020', '#221a10', 256, 128, '700 44px Inter, sans-serif') }))
  label.position.set(0, 0.0, 0.088); g.add(label)
  const tether = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 5, 12, Math.PI), STEEL_D), 0.1, 0.19, 0)
  tether.rotation.z = 0.3
  return g
}

export function makeSparkPlug() {
  const g = new THREE.Group()
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8), STEEL_D), 0, 0.1, 0)
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.014, 0.055, 12), CERAMIC), 0, 0.06, 0)
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.022, 6), STEEL), 0, 0.025, 0)
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.07, 12), STEEL_D), 0, -0.022, 0)
  for (let i = 0; i < 3; i++) add(g, new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0016, 4, 12), STEEL), 0, -0.005 - i * 0.016, 0).rotation.x = Math.PI / 2
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.018, 0.004), STEEL), 0.009, -0.066, 0)
  return g
}

export function makeCamera() {
  const g = new THREE.Group()
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.06), DARK))
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.02, 0.02), STEEL_D), 0, 0.052, 0)
  const lens = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.055, 20), STEEL_D), 0, 0, 0.055)
  lens.rotation.x = Math.PI / 2
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.002, 20), M('#16222c', { metalness: 0.5, roughness: 0.15 })), 0, 0, 0.083).rotation.x = Math.PI / 2
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.016, 0.006), M('#d8c9a0')), 0.05, 0.035, 0.032)
  // Lens hood, grip and a wrist strap.
  const hood = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.035, 20, 1, true), DARK), 0, 0, 0.082)
  hood.rotation.x = Math.PI / 2
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.07, 0.05), M('#22282c')), -0.085, 0, 0)
  const strap = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.004, 5, 14, Math.PI), M('#2c2c2a')), 0.09, 0, 0)
  strap.rotation.y = Math.PI / 2
  return g
}

export function makePhone() {
  const g = new THREE.Group() // procedural phone (the imported GLB was removed)
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.01, 0.158), M('#15181c', { metalness: 0.4, roughness: 0.4 })))
  const s = add(g, new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.147), M('#2a3a52', { emissive: '#101d2e', emissiveIntensity: 0.6 })), 0, 0.0056, 0)
  s.rotation.x = -Math.PI / 2
  add(g, new THREE.Mesh(new THREE.CircleGeometry(0.005, 12), M('#0a0c0f')), 0, 0.0058, 0.066).rotation.x = -Math.PI / 2
  add(g, new THREE.Mesh(new THREE.CircleGeometry(0.006, 12), M('#05070a')), 0, 0.0058, -0.061).rotation.x = -Math.PI / 2
  // A raised camera bump and a small earpiece slot.
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.004, 0.024), M('#2b3038')), 0.018, -0.006, -0.056)
  add(g, new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.002, 0.003), M('#0b0d10')), 0, 0.0057, 0.077)
  return g
}

// A burning brand. userData.flames are animated by fire.js / the render loop.
export function makeTorch() {
  const g = new THREE.Group()
  const stick = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.62, 8), WOOD), 0, 0.31, 0)
  stick.rotation.z = 0.08
  add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.11, 10), M('#3b2a18', { roughness: 1 })), 0.025, 0.63, 0)
  const flames = new THREE.Group(); flames.position.set(0.025, 0.7, 0)
  for (let i = 0; i < 4; i++) {
    const f = add(flames, new THREE.Mesh(new THREE.ConeGeometry(0.028 - i * 0.004, 0.12 - i * 0.015, 7),
      M(i < 2 ? '#e2621d' : '#f2c14e', { emissive: i < 2 ? '#8a2c08' : '#8a6410', emissiveIntensity: 1.4, transparent: true, opacity: 0.85 })),
      Math.sin(i * 2) * 0.012, 0.05 + i * 0.012, Math.cos(i * 2) * 0.012)
    f.userData.phase = i * 1.7
    // Self-animating flame: no scene-level bookkeeping needed for held brands.
    f.onBeforeRender = () => {
      const t = performance.now() * 0.004
      f.scale.setScalar(0.86 + 0.14 * Math.sin(t + f.userData.phase))
      f.rotation.z = Math.sin(t * 0.7 + f.userData.phase) * 0.12
    }
  }
  g.add(flames); g.userData.flames = flames
  return g
}

// A small acoustic guitar for the campfire scenes. Low-poly but with a real
// silhouette: waist, sound hole, neck, headstock and six strings.
export function makeGuitar() {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), M('#8a5230', { roughness: 0.65 }))
  body.scale.set(0.82, 1, 0.28); body.position.y = -0.12; g.add(body)
  const upper = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), M('#8a5230', { roughness: 0.65 }))
  upper.scale.set(0.85, 1, 0.28); upper.position.y = 0.08; g.add(upper)
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.055, 14), M('#160d08', { roughness: 1, side: THREE.DoubleSide }))
  hole.position.set(0, -0.05, 0.07); g.add(hole)
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.5, 0.045), M('#4a2e1a'))
  neck.position.y = 0.38; g.add(neck)
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.035), M('#3a2414'))
  head.position.y = 0.68; g.add(head)
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 0.86, 4), M('#d8d2bc', { metalness: 0.6 }))
    s.position.set(-0.027 + i * 0.011, 0.22, 0.052); g.add(s)
  }
  g.rotation.z = -0.5 // resting across the knees when held at the elbow
  return g
}

// A shoulder-slung drone case with a folded quadcopter visible when opened.
export function makeDroneCase() {
  const g = new THREE.Group()
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.34, 0.13), M('#2c3530', { roughness: 0.8 }))
  g.add(bag)
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.02), M('#1c211d'))
  strap.position.set(0.12, 0.18, 0); strap.rotation.z = 0.35; g.add(strap)
  for (const [x, z] of [[-0.09, -0.08], [0.09, -0.08], [-0.09, 0.08], [0.09, 0.08]]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 5), M('#555'))
    arm.rotation.y = Math.PI / 4; arm.position.set(x, 0.19, z); g.add(arm)
  }
  return g
}

export function makeEarphones() {
  const g = new THREE.Group()
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.008, 5, 12, Math.PI), M('#222'))
  band.rotation.z = Math.PI / 2; g.add(band)
  for (const s of [-1, 1]) {
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), M('#111'))
    bud.position.set(s * 0.09, -0.04, 0); g.add(bud)
  }
  return g
}

// A cigarette ("sutta") for camp NPCs. Uses the converted Malboro GLB when
// available; a cheap procedural stick keeps the beat working offline.
export function makeCigarette() {
  const glb = assets.make('cigarette')
  if (glb) {
    glb.scale.setScalar(1)
    return glb
  }
  const g = new THREE.Group()
  const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.084, 8), M('#e8e2d2', { roughness: 0.9 }))
  paper.rotation.x = Math.PI / 2; g.add(paper)
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.012, 8), M('#8a5a30'))
  tip.rotation.x = Math.PI / 2; tip.position.z = -0.036; g.add(tip)
  const ember = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 5), new THREE.MeshBasicMaterial({ color: '#ff7a2a' }))
  ember.position.z = 0.044; g.add(ember)
  return g
}

export function makeFlask() {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.19, 10), M('#8a8474', { metalness: 0.7, roughness: 0.35 }))
  g.add(body)
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.035, 8), M('#3a2a1c'))
  cap.position.y = 0.11; g.add(cap)
  return g
}

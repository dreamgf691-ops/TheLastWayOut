// Reusable place builders with proper walk + physics colliders.
// Kept independent of any one level so home / road / camp can all use them.
import * as THREE from 'three'
import { bx, cyl, sph, signboard, waterTank, pole, streetLight } from './build.js'
import { tex } from './textures.js'
import { RNG } from '../core/util.js'
import { markShared } from '../core/resources.js'

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o })

/* ------------------------------------------------------------------ */
/* Petrol pump — canopy, dispensers, shop, driveway and real colliders  */
/* ------------------------------------------------------------------ */
export function petrolPump(L, G, o = {}) {
  const { x = 0, z = 0, yaw = 0, label = 'PETROL PUMP' } = o
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; L.add(g)
  const red = M('#b3261e'), white = M('#e8e6dc'), grey = M('#8a877e'), dark = M('#2a2c30')

  // canopy + red fascia
  bx(g, 18, 0.35, 10, white, 0, 5.0, 0)
  bx(g, 18.4, 0.12, 10.4, red, 0, 4.85, 0)
  bx(g, 18, 0.5, 0.3, red, 0, 4.5, 5)
  for (const cx of [-7.6, 7.6]) for (const cz of [-4, 4]) {
    cyl(g, 0.16, 0.16, 5, grey, cx, 0, cz, 10).castShadow = true
    // physical columns stop the bike at speed; 2D circles stop walking too.
    const w = new THREE.Vector3(cx, 0, cz).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(new THREE.Vector3(x, 0, z))
    L.walk.circle(w.x, w.z, 0.28)
  }
  // dispensers + hoses
  const disp = []
  for (const dx of [-5.4, -1.8, 1.8, 5.4]) {
    bx(g, 0.55, 1.35, 0.45, white, dx, 0, 0)
    bx(g, 0.4, 0.5, 0.05, dark, dx, 0.9, 0.25)
    const hose = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 6, 14, Math.PI), dark)
    hose.position.set(dx + 0.35, 0.95, 0.2); hose.rotation.y = Math.PI / 2; g.add(hose)
    const w = new THREE.Vector3(dx, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(new THREE.Vector3(x, 0, z))
    L.walk.circle(w.x, w.z, 0.42); disp.push(w)
  }
  // shop + air/water bay + stacked tyres
  bx(g, 7, 3, 4, white, 0, 0, -7.5)
  bx(g, 7.4, 0.25, 4.4, red, 0, 3, -7.5)
  bx(g, 2.6, 1.8, 1.6, grey, 6.2, 0, -6)
  const tyreMat = M('#141517')
  for (let i = 0; i < 5; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.1, 6, 12), tyreMat)
    t.rotation.x = Math.PI / 2; t.position.set(-7.2, 0.1 + i * 0.2, -6.5); g.add(t)
  }
  // driveway surface + walk corridor so the bike can actually ride in
  const toWorld = (lx, lz) => {
    const v = new THREE.Vector3(lx, 0, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    return [v.x + x, v.z + z]
  }
  const board = signboard(label, '#b3261e', '#f4f0e0', 4.4, 1.1)
  board.position.set(0, 0, 5.6); g.add(board)
  // Real forecourt detail: price board, air/water point and canopy strip lights.
  const price = signboard('PETROL 96.7   DIESEL 89.4', '#14161a', '#e8c766', 5.2, 0.9)
  price.position.set(0, 3.6, 4.6); g.add(price)
  bx(g, 1.4, 0.9, 0.5, dark, -6.8, 0, -6)
  for (const cx of [-7.6, 0, 7.6]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.06, 0.12), new THREE.MeshBasicMaterial({ color: '#fff3d0' }))
    strip.position.set(cx, 4.78, 0); g.add(strip)
  }
  // Separate entry and exit drives so traffic can flow through the forecourt.
  const entry = [toWorld(-5, 15), toWorld(-5, 5)]
  const exit = [toWorld(5, 5), toWorld(5, 15)]
  L.ribbon(entry.map(([px, pz]) => [px, pz]), 2.6, 'cement', 2, 0.013, 0xffffff, false)
  L.ribbon(exit.map(([px, pz]) => [px, pz]), 2.6, 'cement', 2, 0.013, 0xffffff, false)

  const drive = [toWorld(0, 14), toWorld(0, 5), toWorld(0, -6)]
  L.ribbon(drive.map(([px, pz]) => [px, pz]), 3.2, 'cement', 2, 0.014, 0xffffff, false)
  L.walk.corridor(drive, 3.2, 'pump_drive')
  // one solid wall behind the shop so the vehicle cannot pass through it
  const backW = toWorld(-3.5, -9.5), backE = toWorld(3.5, -9.5)
  L.solid(Math.min(backW[0], backE[0]), Math.min(backW[1], backE[1]), Math.max(backW[0], backE[0]), Math.max(backW[1], backE[1]), 3.5)

  const point = toWorld(0, 2.5)
  L.refs.pump = new THREE.Vector3(point[0], 0.9, point[1])
  return { group: g, dispensers: disp, point: L.refs.pump }
}

/* ------------------------------------------------------------------ */
/* Camp upgrades — campfire ring, bike rack, lanterns, clothesline,     */
/*   firewood, food crates. Every solid prop gets walk + physics colliders */
/* ------------------------------------------------------------------ */
export function enrichCamp(L, G, o = {}) {
  const { fireX = 0, fireZ = 60 } = o
  const stone = M('#6f6a60'), wood = M('#5a4026'), rope = M('#b8a880'), cloth = M('#c8602a')

  // stone fire ring (visual only — the fire pit itself is story-owned)
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2
    const s = sph(L.group, 0.17 + (i % 3) * 0.03, stone, fireX + Math.cos(a) * 1.05, 0.06, fireZ + Math.sin(a) * 1.05, 1, 0.6, 0.8)
    s.castShadow = true
  }
  L.walk.circle(fireX, fireZ, 0.95)

  // bike rack near the parking bay: a rail on two posts with solid colliders
  const rack = new THREE.Group(); rack.position.set(17.5, 0, 13.5); L.add(rack)
  for (const px of [-1.6, 1.6]) cyl(rack, 0.05, 0.05, 1.1, M('#9a9890'), px, 0, 0, 8)
  bx(rack, 3.4, 0.07, 0.07, M('#9a9890'), 0, 1.05, 0)
  L.solid(15.8, 13.2, 19.2, 13.8, 1.2)

  // lantern posts around the clearing — staggered, not a tidy rectangle. Real
  // campsite lights get stuck wherever someone had a spare stake: uneven
  // setbacks and heights, all around the fire at different angles.
  for (const [px, pz, hh] of [[-6.2, 57.2, 2.5], [7.6, 60.4, 2.2], [-5.4, 68.6, 2.6], [4.2, 68.2, 2.3], [-9.5, 63.2, 2.1]]) {
    cyl(L.group, 0.05, 0.07, hh, wood, px, 0, pz, 8)
    const lantern = sph(L.group, 0.11, new THREE.MeshStandardMaterial({ color: '#ffd08a', emissive: '#ff9a3c', emissiveIntensity: 1.4 }), px, hh - 0.05, pz, 1, 1.3, 1)
    lantern.castShadow = false
    L.walk.circle(px, pz, 0.22)
  }

  // clothesline between two trees with hanging cloth strips
  tubeBetween(L.group, [-8, 2.1, 62], [-2, 1.9, 66], 0.012, rope)
  for (let i = 0; i < 4; i++) {
    const t = i / 3, px = -8 + t * 6, pz = 62 + t * 4
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.7), cloth)
    strip.position.set(px, 1.75 - t * 0.2, pz); strip.rotation.y = 0.4; L.group.add(strip)
  }

  // firewood stack + food crates with colliders
  const woodPile = new THREE.Group(); woodPile.position.set(3.4, 0, 62.5); L.add(woodPile)
  for (let i = 0; i < 9; i++) cyl(woodPile, 0.09, 0.09, 1.1, wood, (i % 3) * 0.2 - 0.2, (i % 2) * 0.16, Math.floor(i / 3) * 0.2, 8).rotation.z = Math.PI / 2
  L.solid(3.0, 62.1, 4.1, 63.4, 0.5)
  for (const [px, pz] of [[7.6, 63.5], [-7.2, 64.5]]) {
    bx(L.group, 0.8, 0.6, 0.7, wood, px, 0, pz)
    L.walk.box(px - 0.4, pz - 0.35, px + 0.4, pz + 0.35)
  }
}
function tubeBetween(parent, a, b, r, mat) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b)
  const geo = new THREE.CylinderGeometry(r, r, va.distanceTo(vb), 6)
  const m = new THREE.Mesh(geo, mat)
  m.position.copy(va).add(vb).multiplyScalar(0.5)
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize())
  parent.add(m); return m
}

/* ------------------------------------------------------------------ */
/* Hero trees — hand-placed near points of interest, with real colliders */
/* ------------------------------------------------------------------ */
export function heroTree(L, G, x, z, scale = 1, kind = 'banyan') {
  const g = new THREE.Group(); g.position.set(x, 0, z); L.add(g)
  const bark = M('#4a3a28'), leaf = M(kind === 'peepal' ? '#3c7a34' : '#2f5d2a')
  cyl(g, 0.32 * scale, 0.5 * scale, 4.5 * scale, bark, 0, 0, 0, 9)
  if (kind === 'banyan') {
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2, r = 1.8 * scale
      const root = cyl(g, 0.07 * scale, 0.1 * scale, 3.2 * scale, bark, Math.cos(a) * r, 0, Math.sin(a) * r, 6)
      root.rotation.z = Math.cos(a) * 0.18; root.rotation.x = -Math.sin(a) * 0.18
    }
  }
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2
    sph(g, 1.9 * scale, leaf, Math.cos(a) * 1.4 * scale, 4.6 * scale, Math.sin(a) * 1.4 * scale, 1.2, 0.7, 1.2)
  }
  sph(g, 2.3 * scale, leaf, 0, 5.6 * scale, 0, 1.3, 0.8, 1.3)
  // a solid trunk stops player + bike; the canopy is overhead
  L.solid(x - 0.45 * scale, z - 0.45 * scale, x + 0.45 * scale, z + 0.45 * scale, 4.5 * scale)
  return g
}

// Home + street. opts.night: Ending A homecoming (family is up, tiffin on the table)
import * as THREE from 'three'
import { withPBR } from '../world/pbr.js'
import { Level, buildHouse, sofa, table, chair, stool, charpai, tvSet, shelf, rack as bookRack, cupboard, laptop, matka, chulha, garlandedPhoto, fan, tubeLight, pole, wires, streetLight, autoRickshaw, cow, dogModel, helmetRack, keyHook, motorbike, bush, bed, bx, cyl, sph, humanModel, suzukiModel, parkedBike } from '../world/build.js'
import { petrolPump, heroTree } from '../world/places.js'
import { makeTiffin, makeSteelGlass } from '../world/people.js'
import { makePhone } from '../world/props.js'
import { tex } from '../world/textures.js'
import { R } from '../core/util.js'
import { makeTraffic } from '../world/traffic.js'
import { teaStall, wires as wiresFn } from '../world/build.js'
import { assets } from '../world/assets.js'

const ROAD_HW = 14 // four-lane carriageway half-width

// everything that makes the house and its lane: reusable inside the long road level (o.inRoad)
export function populateHome(G, L, night, o = {}) {
  L.walk.rect(-9, -11, 9, -0.5, 'yard')
  L.walk.rect(-9, 29.6, 12, 42.4, 'street2')
  L.walk.rect(-9, -21, 12, -0.5, 'street1')
  const woodM = withPBR(new THREE.MeshStandardMaterial({ map: tex.wood('#6b4a30') }))
  const metalM = withPBR(new THREE.MeshStandardMaterial({ color: '#b8bcc0', metalness: 0.7, roughness: 0.3 }))
  // our house
  const house = buildHouse(L, { x: 0, z: -18, w: 20, d: 14, h: 3.2, col: '#e3d3a8', roof: 'flat', floor: 'tile', doorX: 2.4, doorW: 1.3, closedDoor: false, name: 'home',
    windows: [{ side: 's', x: -2.6, y: 1.2, w: 1.1, h: 1.0, lit: true }, { side: 's', x: 5.4, y: 1.2, w: 1.1, h: 1.0, lit: true }, { side: 'n', x: 0, y: 1.2, w: 1.2, h: 1.0, lit: true }] })
  L.house = house
  // Place a prop in house-local space AND give it a walk collision footprint.
  // house.place() takes (lx, lz, ly, ry); hx/hz are the footprint half-extents.
  // 90°-rotated props swap their extents so the blocker matches what you see.
  const furnish = (obj, lx, lz, ly = 0, ry = 0, hx = 0, hz = 0) => {
    house.place(obj, lx, lz, ly, ry)
    if (hx > 0 && hz > 0) {
      const c = house.local(lx, 0, lz), turned = Math.abs(Math.sin(ry)) > 0.7
      const ex = turned ? hz : hx, ez = turned ? hx : hz
      L.walk.box(c.x - ex, c.z - ez, c.x + ex, c.z + ez)
    }
    return obj
  }
  // Collision for furniture built directly into house.group (wardrobes, drawers).
  const solidAt = (lx, lz, hx, hz) => {
    const c = house.local(lx, 0, lz)
    L.walk.box(c.x - hx, c.z - hz, c.x + hx, c.z + hz)
  }
  L.surface = (x, z) => (house.inside(x, z) ? 'tile' : (Math.abs(z - 15) < ROAD_HW ? 'road' : (z < 0.4 ? 'tile' : 'dirt')))
  house.addLight(0, 2.5, 0, night ? '#ffe2b0' : '#ffeccb', night ? 14 : 9, 14)
  house.addLight(-3, 2.5, -1.5, '#ffe2b0', 6, 8)
  tubeLight(L, house.group, 0, 3.05, 0)
  fan(L, house.group, 0, 2.95, 0.5)
  // furniture (house-local x lateral, z depth; +z = door side)
  // Family room: big pieces against the walls, not stranded in the middle.
  furnish(sofa(), 2.4, -6.45, 0, 0, 0.95, 0.45)                    // back wall (imported alternate sofa)
  const tvStand = table(1.2, 0.45, 0.55); furnish(tvStand, 3.8, -0.42, 0, Math.PI, 0.6, 0.25)
  const tv = tvSet(!night); house.place(tv, 3.8, -0.42, 0.55, Math.PI) // cross wall, facing the sofa
  furnish(table(1.1, 0.7, 0.45), 2.2, -4.2, 0, 0, 0.55, 0.35)         // low coffee table
  furnish(shelf(), 4.85, -3.8, 0, -Math.PI / 2, 0.55, 0.2)            // partition x=5
  // Mounted on the solid part of the x=-5 partition (z=-2 is NOT the door gap).
  house.place(garlandedPhoto(), -4.91, -2.0, 1.55, Math.PI / 2)
  // the bed you wake up in (final script: phone face-up on the bed, helmets by the door)
  // Bed flush against the left and back walls; phone face-up beside the pillow.
  const bedObj = bed(); furnish(bedObj, -4.0, -4.5, 0, 0, 1.0, 1.15)
  bedObj.userData.table = { w: 2.0, d: 2.3, h: 0.46 } // the bed is a phone station too
  L.refs.bedPos = house.local(-3.4, 0.7, -4.5)
  // The opening beat, from the script: "sunlight through a thin curtain" and
  // the phone face-up on the bed. Helmets live in ONE place — the rack by the
  // door (below) — not duplicated on a chair.
  // A real window behind the curtain, with a warm pane and a frame.
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.1), new THREE.MeshBasicMaterial({ color: '#ffe6b8' }))
  pane.position.set(-4.0, 1.75, -6.95); pane.rotation.y = Math.PI; house.group.add(pane)
  for (const [fw, fh, fx, fy] of [[1.62, 0.06, 0, 2.32], [1.62, 0.06, 0, 1.18], [0.06, 1.2, -0.78, 1.75], [0.06, 1.2, 0.78, 1.75], [0.04, 1.1, 0, 1.75]]) {
    bx(house.group, fw, fh, 0.08, new THREE.MeshStandardMaterial({ color: '#7a6242' }), -4.0 + fx, fy, -6.96)
  }
  // Corrugated curtain: real folds cut into a subdivided plane.
  const cg = new THREE.PlaneGeometry(1.55, 1.65, 20, 1), cp = cg.attributes.position
  for (let i = 0; i < cp.count; i++) cp.setZ(i, 0.05 * Math.sin((cp.getX(i) + 0.775) * Math.PI * 7))
  cg.computeVertexNormals()
  const curtain = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: '#e8dcc0', roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }))
  curtain.position.set(-4.0, 1.75, -6.84); curtain.rotation.y = Math.PI; house.group.add(curtain)
  // A soft patch of morning sun on the floor, under the window.
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.1), new THREE.MeshBasicMaterial({ color: '#ffe0a0', transparent: true, opacity: 0.16, depthWrite: false }))
  patch.rotation.x = -Math.PI / 2; patch.position.set(-4.0, 0.02, -4.6); house.group.add(patch)
  const bedChair = chair(); bedChair.scale.setScalar(1.15); furnish(bedChair, -2.3, -6.1, 0, 0, 0.26, 0.26)
  const sideTable = table(0.5, 0.4, 0.5); furnish(sideTable, -2.7, -5.6, 0, 0, 0.28, 0.23)
  // a wall socket and charging cable by the bedside table
  bx(house.group, 0.22, 0.16, 0.04, metalM, -5.0, 0.5, -5.6).rotation.y = Math.PI / 2
  const cable = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.008, 5, 14, Math.PI), metalM)
  cable.position.set(-4.85, 0.54, -5.6); cable.rotation.set(Math.PI / 2, 0, 0); house.group.add(cable)
  // kitchen corner
  // Kitchen corner: stove tight to the partition, work table beside it.
  furnish(chulha(), -4.55, 1.2, 0, Math.PI / 2, 0.3, 0.4)
  furnish(table(1.3, 0.7, 0.8), -2.9, 0.5, 0, 0, 0.65, 0.38)
  const tiffin = makeTiffin(); house.place(tiffin, -2.9, 0.5, 0.8, 0.3)     // left on the table. Never mentioned.
  const gl1 = makeSteelGlass(); house.place(gl1, -2.5, 0.6, 0.8)
  furnish(stool(), -3.7, 1.7, 0, 0.5, 0.2, 0.2); furnish(stool(), -2.1, 1.6, 0, 0.2, 0.2, 0.2)
  const mt = matka(); furnish(mt, -4.4, 3.2, 0, 0, 0.24, 0.24)
  const helmetStand = helmetRack()
  furnish(helmetStand, 4.85, 2.6, 0, -Math.PI / 2, 0.3, 0.14) // wall-mounted shelf, no legs
  // x=4.87 is the inner face of the x=5 partition (wall thickness 0.22), so the
  // plank actually touches the wall instead of hanging half a metre in the room.
  const hook = keyHook(); house.place(hook, 4.87, 1.1, 1.5, -Math.PI / 2); L.refs.keyHook = house.local(4.85, 1.5, 1.1)
  L.refs.helmetPos = house.local(4.7, 1.45, 2.6); L.refs.rack = helmetStand
  // phone now starts on the low coffee table by the sofa, not the kitchen table
  L.refs.homeTable = house.local(2.2, 0.75, -4.2)
  L.refs.tiffinPos = house.local(-2.9, 0.9, 0.5)
  L.refs.tiffin = tiffin
  // ---- five rooms with FULL-HEIGHT walls that start at the floor ----
  // Local plan: back-left boys' room (bed), back-middle family room (sofa,
  // TV), back-right parents' room; front-left Chacha, front-middle hall,
  // front-right spare room. Door gaps are left in every partition.
  const iw = withPBR(new THREE.MeshStandardMaterial({ map: tex.plaster('#d8c6a0') }))
  const part = (x0, z0, x1, z1) => {
    bx(house.group, Math.abs(x1 - x0) || 0.16, 3.2, Math.abs(z1 - z0) || 0.16, iw, (x0 + x1) / 2, 0, (z0 + z1) / 2)
  }
  part(-5, -7, -5, -1.2); part(-5, -0.2, -5, 7)     // left partition, bedroom door gap
  part(5, -7, 5, -1.2); part(5, -0.2, 5, 7)         // right partition, parents' door gap
  part(-10, 0, -2.2, 0); part(2.2, 0, 10, 0)         // cross wall, wide central opening into the hall
  // A visible door frame around that opening, so it reads as a doorway rather
  // than a missing piece of wall you can walk through.
  bx(house.group, 0.16, 3.2, 0.22, iw, -2.2, 0, 0)
  bx(house.group, 0.16, 3.2, 0.22, iw, 2.2, 0, 0)
  bx(house.group, 4.6, 0.18, 0.22, iw, 0, 3.02, 0)
  // Frame only — no door leaves here; the hall opening stays passable.
  const roomDoor = (x, z, ry) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.2, 0.06), woodM); leaf.position.set(0.45, 1.1, 0); g.add(leaf)
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), metalM); knob.position.set(0.78, 1.1, 0.06); g.add(knob)
    house.group.add(g)
  }
  roomDoor(-5, -1.15, Math.PI / 2); roomDoor(5, -1.15, -Math.PI / 2)
  // Room furniture — every large piece sits against a wall and blocks movement.
  furnish(bed(), 8.8, -4.5, 0, 0, 1.0, 1.15)                // parents' bed, right wall
  furnish(charpai(), -9.2, 3.4, 0, 0, 0.55, 0.95)           // Chacha's cot, left wall
  furnish(table(1.1, 0.7, 0.6), 9.1, 3.4, 0, -Math.PI / 2, 0.32, 0.55) // spare-room table
  house.place(laptop(), 9.1, 3.4, 0.62, -Math.PI / 2)
  furnish(stool(), 8.6, 4.6, 0, 0, 0.2, 0.2)
  furnish(bed(), 7.2, 1.4, 0, 0, 1.0, 1.15)                 // spare-room bed
  furnish(bookRack(), 9.4, 1.2, 0, -Math.PI / 2, 0.2, 0.55)  // right wall of the spare room
  // ---- boys' room ----
  furnish(table(1.0, 0.6, 0.72), -7.4, -6.2, 0, 0, 0.5, 0.32) // study table, back wall
  house.place(laptop(), -7.4, -6.2, 0.74)
  furnish(chair(), -7.4, -5.05, 0, Math.PI, 0.25, 0.25)
  furnish(bookRack(), -4.85, -1.9, 0, Math.PI / 2, 0.2, 0.55) // solid part of partition x=-5
  // wardrobes sit flush against the walls — no more intersecting shelves
  bx(house.group, 0.55, 2.0, 1.6, woodM, -9.72, 0, -4.8); solidAt(-9.72, -4.8, 0.28, 0.8)
  bx(house.group, 0.55, 2.0, 1.6, woodM, 9.72, 0, -5.0); solidAt(9.72, -5.0, 0.28, 0.8)
  // chest of drawers by the bed
  bx(house.group, 0.85, 0.8, 0.45, woodM, -2.4, 0, -6.5); solidAt(-2.4, -6.5, 0.43, 0.23)
  for (let i = 0; i < 3; i++) bx(house.group, 0.7, 0.2, 0.02, woodM, -2.4, 0.1 + i * 0.24, -6.26)
  // ---- parents' room ----
  furnish(table(0.9, 0.5, 0.7), 6.2, -6.5, 0, 0, 0.48, 0.28) // dressing table
  house.place(laptop(), 6.2, -6.5, 0.72)
  furnish(cupboard(), 8.0, -6.55, 0, 0, 0.32, 0.65)         // steel almirah, back wall
  // ---- hall: dining set pulled up to the front wall, not marooned in the middle ----
  furnish(table(1.8, 1.0, 0.75), -1.0, 5.6, 0, 0, 0.9, 0.5)
  // Each chair faces the table: +X / -X / +Z / -Z for left / right / near / far.
  for (const [x, z, ry] of [[-2.1, 5.6, Math.PI / 2], [0.1, 5.6, -Math.PI / 2], [-1.0, 4.6, 0], [-1.0, 6.6, Math.PI]]) furnish(chair(), x, z, 0, ry, 0.24, 0.24)
  // Register the seats that actually exist in the house. townlife only lets an
  // NPC sit when it can claim one of these surfaces.
  {
    /** @param {number} lx @param {number} lz @param {number} y @param {number} [yaw] @param {string} [kind] */
    const seatAt = (lx, lz, y, yaw = 0, kind = 'chair') => { const p = /** @type {any} */ (house).local(lx, 0, lz); L.seat(p.x, p.z, { y, yaw, kind }) }
    seatAt(-2.3, -6.1, 0.604, 0, 'chair')            // bed-chair (scaled 1.15)
    seatAt(-7.4, -5.05, 0.525, Math.PI, 'chair')     // boys' room chair
    for (const [x, z, ry] of [[-2.1, 5.6, Math.PI / 2], [0.1, 5.6, -Math.PI / 2], [-1.0, 4.6, 0], [-1.0, 6.6, Math.PI]]) seatAt(x, z, 0.525, ry, 'chair')
    for (const x of [-0.58, 0, 0.58]) seatAt(2.4 + x, -6.45, 0.57, 0, 'sofa')
    seatAt(-3.7, 1.7, 0.32, 0.5, 'stool'); seatAt(-2.1, 1.6, 0.32, 0.2, 'stool')
    seatAt(-5.6, -1.7, 0.32, 0, 'stool')
    seatAt(8.6, 4.6, 0.32, 0, 'stool')
  }
  house.place(laptop(), -1.0, 5.6, 0.77)
  furnish(matka(), -9.2, 5.8, 0, 0, 0.24, 0.24)            // water in Chacha's room
  bx(house.group, 0.35, 1.8, 1.2, woodM, 8.6, 0, 5.6); solidAt(8.6, 5.6, 0.19, 0.6) // wall cabinet
  furnish(matka(), 6.6, 5.8, 0, 0, 0.24, 0.24)
  furnish(stool(), -5.6, -1.7, 0, 0, 0.2, 0.2)              // stool beside the boys' door
  // ---- smaller household props, kept against walls and in corners ----
  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), withPBR(new THREE.MeshStandardMaterial({ color: '#f2ead6' })))
  clockFace.position.set(0, 2.4, -6.94); house.group.add(clockFace)
  for (const [x, y] of [[-2, 1.9], [2, 1.9]]) {
    const fr = bx(house.group, 0.3, 0.4, 0.03, woodM, x, y, -6.94)
    bx(house.group, 0.22, 0.3, 0.01, metalM, x, y + 0.04, -6.91)
  }
  house.place(bush(0.4), -4.4, 5.8, 0, 0)                   // plant in the hall corner
  const stand = cyl(house.group, 0.16, 0.2, 0.6, woodM, 4.5, 0, 6.0, 8)
  for (let i = 0; i < 2; i++) cyl(house.group, 0.015, 0.015, 0.9, metalM, 4.4 + i * 0.1, 0.5, 6.0, 6)
  for (let i = 0; i < 3; i++) bx(house.group, 0.3, 0.16, 0.28, woodM, 4.3 + i * 0.34, 0, 5.2)
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.6), withPBR(new THREE.MeshStandardMaterial({ color: '#8a5a3a', roughness: 1 })))
  rug.rotation.x = -Math.PI / 2; rug.position.set(-3.2, 0.02, 3.2); house.group.add(rug)
  house.place(matka(), 8.8, 5.8, 0, 0)
  house.place(makeSteelGlass(), 8.6, 5.6, 1.82) // on the cabinet, not the floor
  tubeLight(L, house.group, -7.5, 3.05, -4.5)
  // ---- kitchen and bathroom are their own small buildings behind the house ----
  // The kitchen is where Mummy walks after the first chapter beat, so it needs a
  // door that is OPEN, a walkable floor, and a path joining it to the yard.
  // (It used to be a closed, solid door with no interior floor: she walked into
  // the wall and stood there.)
  const kitchen = buildHouse(L, { x: 14, z: -10, w: 5, d: 5, h: 2.8, roof: 'flat', interior: true, closedDoor: false, col: '#d0bb92', name: 'kitchen' })
  L.refs.kitchen = kitchen
  L.walk.rect(8.5, -8.2, 17, -4.2, 'kitchen_yard') // yard -> kitchen door approach
  buildHouse(L, { x: -14, z: -10, w: 5, d: 5, h: 2.8, roof: 'flat', interior: false, col: '#bfc8ba', name: 'bathroom' })
  // modern kitchen: counter, sink, tap, cabinets and stove
  bx(L.group, 2.8, 0.9, 0.65, woodM, 14, 0, -11.6)
  bx(L.group, 2.8, 0.06, 0.7, metalM, 14, 0.9, -11.6)
  bx(L.group, 0.7, 0.16, 0.5, metalM, 13.3, 0.83, -11.55)
  cyl(L.group, 0.025, 0.025, 0.32, metalM, 13.3, 0.95, -11.8, 8)
  bx(L.group, 1.1, 0.7, 0.32, woodM, 15.2, 1.6, -11.8)
  // Modern finishing: tiled backsplash, loft cabinets with handles, a chimney
  // over the stove, a fridge, and a few utensils so the kitchen reads as lived in.
  const tileM = withPBR(new THREE.MeshStandardMaterial({ color: '#e9e4d6', roughness: 0.3, metalness: 0.05 }))
  bx(L.group, 2.8, 0.95, 0.02, tileM, 14, 0.9, -11.86)
  for (const x of [13.2, 14.7]) {
    bx(L.group, 1.3, 0.62, 0.34, woodM, x, 1.95, -11.72)
    bx(L.group, 1.2, 0.52, 0.02, tileM, x, 2.0, -11.54)
    bx(L.group, 0.18, 0.02, 0.03, metalM, x + 0.45, 1.98, -11.5)
  }
  // chimney hood above the chulha
  bx(L.group, 1.0, 0.22, 0.8, metalM, 14, 1.75, -8.8)
  bx(L.group, 0.35, 0.4, 0.35, metalM, 14, 1.97, -8.8)
  // fridge, with a handle and a small top shelf
  bx(L.group, 0.7, 1.7, 0.7, tileM, 16.2, 0, -10.2)
  bx(L.group, 0.03, 0.5, 0.03, metalM, 15.83, 1.0, -10.0)
  bx(L.group, 0.7, 0.04, 0.7, metalM, 16.2, 1.7, -10.2)
  // utensils on the counter
  for (const x of [13.5, 14.1, 14.7]) { cyl(L.group, 0.09, 0.07, 0.11, metalM, x, 0.96, -11.55, 12); sph(L.group, 0.085, metalM, x, 1.08, -11.55, 1, 0.5, 1) }
  bx(L.group, 0.32, 0.02, 0.24, tileM, 15.3, 0.96, -11.5) // a plate
  const kc = chulha(); kc.position.set(14, 0, -8.8); L.add(kc)
  // A real chair at the stove. Mummy's scripted walk ends here; without this
  // the ambient "sit" activity crouched her in mid-air beside the chulha.
  const kitchenChair = chair(); kitchenChair.position.set(14, 0, -9.85); kitchenChair.rotation.y = 0; L.add(kitchenChair)
  L.seat(14, -9.85, { y: 0.525, yaw: 0, kind: 'chair' })
  // bathroom: sink, tap, mirror and toilet
  bx(L.group, 0.8, 0.45, 0.6, metalM, -14, 0, -11.5)
  cyl(L.group, 0.03, 0.03, 0.35, metalM, -14, 0.45, -11.7, 8)
  bx(L.group, 0.8, 0.55, 0.04, metalM, -14, 1.5, -12.35)
  bx(L.group, 0.52, 0.42, 0.66, metalM, -15, 0, -9.5)
  cyl(L.group, 0.28, 0.28, 0.06, metalM, -15, 0.42, -9.5, 14)
  const bucket = matka(); bucket.position.set(-13.3, 0, -9.2); L.add(bucket)
  G.addInteract({ pos: new THREE.Vector3(-14, 1, -10.5), label: 'Brush / freshen up · E', r: 2.8, cone: -1, once: false,
    onUse: () => {
      // no camera cut — just the sound and caption, then control returns
      if (G.audio && G.audio.gulp) G.audio.gulp(1)
      G.ui.caption('[cold water, a quick brush, the mirror fogs over]', 3)
      G.ui.toast('Fresh · refreshed', 2.4)
    } })
  // yard
  const ch = charpai(); ch.position.set(-4.5, 0, -7.5); ch.rotation.y = 0.2; L.add(ch)
  const tul = bush(0.6); tul.position.set(4.6, 0, -8.5); L.add(tul)
  // Imported rigged human (idle clip) standing in the yard; procedural NPCs remain.
  const guest = humanModel('idle')
  if (guest) {
    guest.root.position.set(6.2, 0, -6.5); guest.root.rotation.y = 1.1; L.add(guest.root)
    L.disposers.push(() => assets.release(guest)) // stop the global mixer with the level
  }
  cyl(L.group, 0.28, 0.22, 0.4, withPBR(new THREE.MeshStandardMaterial({ map: tex.mudwall() })), 4.6, 0, -8.5, 10)
  const mt2 = matka(); mt2.position.set(-5.5, 0, -8); L.add(mt2)
  // gate wall
  const wall = withPBR(new THREE.MeshStandardMaterial({ map: tex.plaster('#cdbd96') }))
  bx(L.group, 17.1, 1.2, 0.2, wall, -8.95, 0, -2); bx(L.group, 14.7, 1.2, 0.2, wall, 10.15, 0, -2); L.solid(-17.5, -2.1, -0.4, -1.85, 1.2); L.solid(2.8, -2.1, 17.5, -1.85, 1.2)
  bx(L.group, 0.3, 1.5, 0.3, wall, -0.4, 0, -2); bx(L.group, 0.3, 1.5, 0.3, wall, 2.8, 0, -2)
  // compound boundary: low walls round the yard, with a clear gap at the front door
  {
    const bwl = withPBR(new THREE.MeshStandardMaterial({ map: tex.plaster('#cbb994') }))
    bx(L.group, 0.22, 1.05, 23, bwl, -17.5, 0, -13.5)
    bx(L.group, 0.22, 1.05, 23, bwl, 17.5, 0, -13.5)
    L.solid(-17.6, -25, -17.4, -2, 1.05); L.solid(17.4, -25, 17.6, -2, 1.05)
  }
  // the front gate (on the road side): two iron leaves that swing open towards the street when anyone gets near
  { const iron = new THREE.MeshStandardMaterial({ color: '#2f3a34', roughness: 0.6, metalness: 0.6 })
    const leaf = (hx, dir) => { const piv = new THREE.Group(); piv.position.set(hx, 0, -2); const lf = new THREE.Group(); lf.position.x = dir * 0.8; lf.add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.05), iron)); lf.children[0].position.y = 1.15; const b2 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.05), iron); b2.position.y = 0.25; lf.add(b2); for (let i = 0; i < 8; i++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.0, 0.04), iron); bar.position.set(-0.65 + i * 0.185, 0.7, 0); lf.add(bar) } piv.add(lf); L.add(piv); return piv }
    const a = leaf(-0.2, 1), b = leaf(2.6, -1)
    const gb = L.walk.box(-0.4, -2.15, 2.8, -1.85); let open = 0
    L.refs.gatePos = new THREE.Vector3(1.2, 1, -2)
    L.updaters.push((dt) => {
      const sc = G.scooter, pl = G.player, near = (x, z) => Math.hypot(x - 1.2, z + 2) < 5.2
      const want = near(pl.pos.x, pl.pos.z) || (sc && near(sc.chassis.position.x, sc.chassis.position.z)) ? 1 : 0
      const was = open; open += (want - open) * Math.min(1, dt * 2.6)
      a.rotation.y = -1.5 * open; b.rotation.y = 1.5 * open
      if (was < 0.5 && open >= 0.5) { const i = L.walk.boxes.indexOf(gb); if (i >= 0) L.walk.boxes.splice(i, 1); if (G.audio.ctx) G.audio.door(L.refs.gatePos, true) }
      if (was >= 0.5 && open < 0.5) { if (!L.walk.boxes.includes(gb)) L.walk.boxes.push(gb); if (G.audio.ctx) G.audio.door(L.refs.gatePos, false) }
    }) }
  // a covered veranda in front of the door: the scooter is parked here
  { const rf = bx(L.group, 9.6, 0.14, 3.2, wall, 0, 2.7, -8); for (const [x, z] of [[-4.6, -6.5], [4.6, -6.5]]) cyl(L.group, 0.1, 0.1, 2.7, wall, x, 0, z, 8); L.walk.circle(-4.6, -6.5, 0.15); L.walk.circle(4.6, -6.5, 0.15) }
  // neighbours across the street
  buildHouse(L, { x: -14, z: 36, w: 8, d: 6, h: 3.4, rot: Math.PI, col: '#b8d0c2', roof: 'flat', interior: false, windows: [{ side: 's', x: -2, y: 1.3, w: 1, h: 1, lit: true }, { side: 's', x: 2, y: 1.3, w: 1, h: 1 }] })
  buildHouse(L, { x: 5, z: 37, w: 9, d: 6, h: 3.4, rot: Math.PI, col: '#d8b8a0', roof: 'tile', interior: false, windows: [{ side: 's', x: -2.5, y: 1.3, w: 1, h: 1 }] })
  buildHouse(L, { x: 24, z: 36, w: 7, d: 6, h: 3.2, rot: Math.PI, col: '#c8c0e0', roof: 'flat', interior: false, windows: [{ side: 's', x: 0, y: 1.3, w: 1.2, h: 1 }] })
  // These two used to have their front walls on the footpath (z = -2 + d/2
  // landed at 1.5, right on the pavement). Pull them back behind the verge.
  buildHouse(L, { x: -24, z: -8, w: 8, d: 7, h: 3.2, rot: 0, col: '#e8d0a0', roof: 'tile', interior: false })
  buildHouse(L, { x: 17, z: -8, w: 8, d: 7, h: 3.2, rot: 0, col: '#cfd8c0', roof: 'flat', interior: false })
  for (let x = -20; x <= 80; x += 22) { pole(L, x, 31, 8); }
  for (let x = -20; x < 80; x += 22) wires(L, { x, y: 7.6, z: 31 }, { x: x + 22, y: 7.6, z: 31 }, 0.8)
  streetLight(L, 12, 31, false)
  const auto = autoRickshaw(); auto.position.set(-12, 0, 32); auto.rotation.y = Math.PI / 2; L.add(auto); L.walk.circle(-12, 32, 1.1); L.walk.circle(-12.7, 32, 1)
  const cw = cow(); cw.position.set(18, 0, 32); cw.rotation.y = 1.4; L.add(cw); L.walk.circle(18, 32, 0.9)
  const dg = dogModel(); dg.position.set(2, 0, 32); dg.rotation.y = 2; L.add(dg)
  // trees
  const tr = (x, z, s = 1) => { const g = new THREE.Group(); const t = cyl(g, 0.22 * s, 0.32 * s, 4 * s, withPBR(new THREE.MeshStandardMaterial({ map: tex.bark() })), 0, 0, 0, 8); for (let i = 0; i < 3; i++) sph(g, 1.8 * s, new THREE.MeshStandardMaterial({ map: tex.leaf(), color: '#7aa860' }), R.range(-0.8, 0.8), 4.4 * s + i * 0.5, R.range(-0.8, 0.8)); g.position.set(x, 0, z); L.add(g); L.walk.circle(x, z, 0.35 * s) }
  // Keep the view from the gate to the front door and the bed completely clear.
  tr(-22, -2, 1.1); tr(24, -2.5, 1.2); tr(30, 32, 1.3); tr(-30, 32, 1.2); tr(40, -2, 1.1); tr(55, 33, 1.3); tr(65, 32, 1.2)
  if (!night) {
    // Chacha works on his bike on the covered veranda — inside the compound,
    // not out on the tarmac by the gate (the old z=7.6 spot was the road edge).
    const bk = parkedBike(0); bk.position.set(3.4, 0, -7); bk.rotation.y = Math.PI / 2; L.add(bk)
    // Tight circles: the shed pocket is narrow, fat colliders here made the
    // parked bike almost impossible to ride out of.
    L.walk.circle(2.8, -7, 0.34); L.walk.circle(4.0, -7, 0.34)
    const tb = new THREE.Group()
    bx(tb, 0.44, 0.18, 0.26, woodM, 0, 0, 0); bx(tb, 0.46, 0.03, 0.28, metalM, 0, 0.19, 0)
    for (const sx of [-0.12, 0.06]) cyl(tb, 0.012, 0.012, 0.22, metalM, sx, 0.21, -0.04, 6).rotation.z = Math.PI / 2
    const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.07, 8), metalM); plug.position.set(0.14, 0.24, 0.05); tb.add(plug)
    tb.position.set(3.1, 0, -7.8); L.add(tb)
    const ch = G.addActor('chacha'); ch.place(3.7, -6.45, Math.PI); ch.sfx = false
    ch.P.setPose('wrench'); ch.P.crouch = 0.45; ch.P.lookX = 0.3; L.walk.circle(3.7, -6.45, 0.32)
    const spanner = new THREE.Group()
    bx(spanner, 0.03, 0.008, 0.28, metalM, 0, 0, 0)
    for (const sz of [-0.14, 0.14]) { const jaw = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.008, 5, 10, Math.PI * 1.4), metalM); jaw.position.set(0, 0, sz); jaw.rotation.y = Math.PI / 2; spanner.add(jaw) }
    ch.P.hold(spanner, 1, [0, -0.24, 0.1])
    L.refs.chacha = ch; L.refs.chachaPos = new THREE.Vector3(3.7, 1.1, -6.45)
    L.refs.toolboxPos = new THREE.Vector3(3.1, 0.3, -7.8)
    if (!o.inRoad) makeTraffic(L, G, [{ x: -30, z: 15 }, { x: 150, z: 15 }], { count: 4, lane: 3.5 })
  }
  // ---- the neighbourhood is open to roam: you can walk or ride off the road, anywhere that is not a wall ----
  if (!o.inRoad) { L.walk.free = true; L.core = [[{ x: -30, z: 15 }, { x: 150, z: 15 }]]; L.roam = { stray: 600, pits: 0, seed: 3 } }
  L.noTwigs = true
  if (!night) {
    // a run-down, crowded lane: more houses, rough walls and patched roofs
    const wallKinds = ['plaster', 'mud', 'brick'], dull = ['#c9b99a', '#b9a98a', '#a8a090', '#c4aa88', '#9fa89a', '#b8a08a'], roofs = ['tile', 'tin', 'thatch', 'flat']
    const extra = [[-40, -8, 0], [36, -8, 0], [54, -8, 0], [72, -8, 0], [92, -8, 0], [112, -8, 0], [44, 37, Math.PI], [64, 36, Math.PI], [84, 37, Math.PI], [104, 36, Math.PI], [-40, 36, Math.PI], [-58, -8, Math.PI / 2]]
    extra.forEach(([x, z, rot], i) => buildHouse(L, { x, z, w: 5.2 + R.next() * 3.4, d: 4.6 + R.next() * 1.2, h: 2.6 + R.next() * 0.6, rot, col: dull[i % dull.length], roof: roofs[i % 4], wall: wallKinds[i % 3], interior: false, windows: [{ side: 's', x: -1.4, y: 1.2, w: 0.8, h: 0.9, lit: R.next() < 0.35 }, { side: 's', x: 1.6, y: 1.2, w: 0.7, h: 0.8 }] }))
    // street litter, rubbish heaps, broken things
    const heap = (x, z, s = 1) => { const g = new THREE.Group(), cols = ['#2a2620', '#4a3a2a', '#5a5a52', '#6a4a3a', '#1e2a22']; for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + R.next() * 0.2, 0), new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 1 })); m.position.set(R.range(-0.6, 0.6) * s, 0.1 + R.next() * 0.2, R.range(-0.5, 0.5) * s); m.rotation.set(R.next() * 3, R.next() * 3, R.next() * 3); g.add(m) } g.position.set(x, 0, z); L.add(g); L.walk.circle(x, z, 0.75 * s) }
    for (const [x, z] of [[-18, 31], [8, -1.5], [26, 31], [41, -1.5], [58, 31], [78, -1.5], [96, 31], [-26, -1.5], [112, 31]]) heap(x, z, 0.9 + R.next() * 0.5)
    const cart = new THREE.Group(); bx(cart, 1.6, 0.12, 0.9, new THREE.MeshStandardMaterial({ color: '#6a4a2a', roughness: 1 }), 0, 0.6, 0); for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 6, 14), new THREE.MeshStandardMaterial({ color: '#1a1a1a' })); w.position.set(0, 0.34, s * 0.5); w.rotation.y = Math.PI / 2; cart.add(w) } bx(cart, 0.08, 0.5, 0.08, new THREE.MeshStandardMaterial({ color: '#3a2a1a' }), 0.85, 0.6, 0); cart.position.set(31, 0, 31); cart.rotation.y = 0.4; L.add(cart); L.walk.circle(31, 31, 1)
    // roadside petrol pump with a drive-in lane and real colliders
    petrolPump(L, G, { x: 86, z: 31, yaw: 0, label: 'FUEL · OPEN 24H' })
    // a couple of hero trees along the lane with solid trunks
    heroTree(L, G, 74, 39, 0.9, 'peepal')
    heroTree(L, G, -12, 39, 1.0, 'banyan')

    // a tin-sheet shack, a tea stall, a broken bike
    const shack = new THREE.Group(); bx(shack, 3.2, 2.2, 2.6, new THREE.MeshStandardMaterial({ map: tex.tin(), roughness: 0.8, metalness: 0.4 }), 0, 0, 0); const tilt = bx(shack, 3.6, 0.08, 3.0, new THREE.MeshStandardMaterial({ color: '#5a5a58', roughness: 0.8, metalness: 0.5 }), 0, 2.2, 0); tilt.rotation.z = 0.1; shack.position.set(-34, 0, 32); L.add(shack); L.solid(-35.6, 30.7, -32.4, 33.3, 2.3)
    const stall = teaStall(); stall.position.set(48, 0, 32); stall.rotation.y = Math.PI; L.add(stall); L.walk.circle(48, 32, 1.6)
    const wreck = parkedBike(2); wreck.position.set(20.5, 0, 32); wreck.rotation.y = 0.8
    if (wreck.userData.lean) wreck.userData.lean.rotation.z = 0.9 // procedural bike has a lean group; GLBs do not
    L.add(wreck); L.walk.circle(20.5, 32, 0.7)
    // torn banner, laundry line, broken fence
    wiresFn(L, { x: 60, y: 2.3, z: 31 }, { x: 68, y: 2.3, z: 31 }, 0.3)
    for (let i = 0; i < 5; i++) { const cl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), new THREE.MeshStandardMaterial({ color: ['#a33', '#37a', '#ddc', '#7a5', '#c93'][i], side: THREE.DoubleSide, roughness: 1 })); cl.position.set(60.8 + i * 1.5, 1.9, 31); L.add(cl) }
    for (let i = 0; i < 7; i++) { const pk = bx(L.group, 0.1, 1.0 - (i % 3) * 0.25, 0.06, new THREE.MeshStandardMaterial({ color: '#6a5a44', roughness: 1 }), 62 + i * 0.7, 0, 31); pk.rotation.z = (R.next() - 0.5) * 0.7 }
    // a drain, potholes, puddles
    const drain = new THREE.Mesh(new THREE.PlaneGeometry(190, 0.5), new THREE.MeshStandardMaterial({ color: '#12170f', roughness: 0.2, metalness: 0.4 })); drain.rotation.x = -Math.PI / 2; drain.position.set(40, 0.02, 1.2); L.add(drain)
    for (const [x, z, r] of [[10, 4, 0.8], [27, 8, 0.6], [43, 12, 0.9], [60, 20, 0.7], [79, 24, 0.8], [96, 27, 0.6]]) { const ph = new THREE.Mesh(new THREE.CircleGeometry(r, 12), new THREE.MeshStandardMaterial({ color: '#16130f', roughness: 0.3, metalness: 0.3 })); ph.rotation.x = -Math.PI / 2; ph.position.set(x, 0.03, z); ph.scale.y = 0.7; L.add(ph); L.puddle(x + 0.3, z - 0.2, r * 0.6) }
    for (const [x, z] of [[-6, 31], [14, -1.5], [34, 31]]) { const dg2 = dogModel(); dg2.position.set(x, 0, z); dg2.rotation.y = R.next() * 6; L.add(dg2) }
    for (const x of [-32, 22, 66, 96, 126]) tr(x + 4, R.range(-12, -6), 1.1), tr(x, R.range(32, 38), 1.2)
  }
  // scooter parked on the street, facing +x (east: the way out of town)
  L.spawn = night ? { x: 2, z: -5, yaw: Math.PI } : { x: -2.5, z: -14.5, yaw: Math.PI / 2 } // wake up beside the bed, clear of its collider
  if (!night) {
    // A proper bike shed in the yard — never inside the house.
    {
      const sm = withPBR(new THREE.MeshStandardMaterial({ map: tex.tin(), side: THREE.DoubleSide, roughness: 0.8, metalness: 0.3 }))
      const roof = bx(L.group, 4.8, 0.1, 3.4, sm, 6, 2.4, -5); roof.rotation.x = 0.08
      for (const [x, z] of [[3.8, -3.3], [8.2, -3.3], [3.8, -6.7], [8.2, -6.7]]) cyl(L.group, 0.08, 0.08, 2.4, wall, x, 0, z, 6)
      // The old low cross-rail sat at knee height across the shed mouth and
      // sliced through the bike from most angles. The four posts are enough.
    }
    G.addScooter(L, 6, -5, 0)   // parked under the shed, facing the gate
  }
  return house
}

export function build(G, opts = {}) {
  const night = !!opts.night
  const L = new Level(G, 'home')
  G.env.set(night ? 'night' : 'homeDay', true)
  L.ground(300, 300, 'grass', 8, 0, 0, night ? 0xb0b8c0 : 0xffffff)
  // road along x at z=14
  const road = L.ground(260, ROAD_HW * 2, 'road', 6, 20, 15); road.position.y = 0.012
  // footpaths on both sides, then a muddy verge
  const fp1 = L.ground(260, 1.6, 'cement', 2, 20, 1); fp1.position.y = 0.016
  const fp2 = L.ground(260, 1.6, 'cement', 2, 20, 29); fp2.position.y = 0.016
  const verge = L.ground(260, 1.4, 'mud', 3, 20, -0.6); verge.position.y = 0.008
  const verge2 = L.ground(260, 1.4, 'mud', 3, 20, 30.6); verge2.position.y = 0.008
  L.walk.corridor([[-30, 15], [90, 15]], ROAD_HW, 'road')
  L.walk.bound = { x0: -70, z0: -40, x1: 150, z1: 60 }
  const house = populateHome(G, L, night)
  // ambience
  L.isIndoors = (x, z) => (house.inside(x, z) ? 1 : 0)
  L.ambient = (S, p) => { const ins = house.inside(p.pos.x, p.pos.z); S.fan = ins ? 0.8 : 0; S.room = ins ? 0.6 : 0.1; S.traffic = night ? 0.0 : (ins ? 0.25 : 0.55); S.birds = night ? 0 : 0.6; S.insects = night ? 0.7 : 0 }
  L.sceneTick = 0
  return L
}

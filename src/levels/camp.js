// The campsite: a clearing with a stone fireplace, tents, a bench, a stream, a bamboo grove behind it and a big sal tree
// (with the bikes) sixty steps away at the far edge. Day first; the story turns the weather.
import * as THREE from 'three'
import { forestLevel, clearing, nightTick, smoothPts, polyLen } from '../world/common.js'
import { scatterBamboo, makeSiris, makeLog } from '../world/nature.js'
import { signboard, bx, cyl, sph, motorbike, bikeSimpleModel, parkedBike, teaStall, stool, humanModel, fenceModel } from '../world/build.js'
import { tex } from '../world/textures.js'
import { enrichCamp, heroTree } from '../world/places.js'
import { assets } from '../world/assets.js'


export function build(G, opts = {}) {
  G.env.set(opts.env || 'day', true)
  // The entry bends through the trees instead of cutting straight across an
  // open field — the board should feel like a threshold into the forest.
  // The first point reaches back past the handoff so this ribbon overlaps the
  // end of the road level's dirt track — no visible seam when the level streams.
  // The approach reaches far back behind the handoff. The stream anchor sits
  // ~100 m along it, so the rider can look back and still see the dirt road
  // that carried them out of the forest instead of grass at their boots.
  const entry = [[0, -150], [0, -110], [0, -80], [0, -50], [0, -34], [2, -18], [-3, -2], [4, 18], [-2, 38], [0, 60]]
  const toBamboo = [[0, 60], [-22, 80], [-46, 104]]
  // A short spur turns off the approach into a parking bay tucked among the
  // trees — the bike is kept well away from the main track and the camp.
  const parkSpur = smoothPts([[4, 10], [9, 11], [14, 12], [18, 12]], 4)
  const L = forestLevel(G, {
    name: 'camp',
    trails: [
      // noRibbon: the visible track is the custom ribbon below (matched to the road's spur at the handoff)
      { pts: entry, hw: 3.4, tex: 'mud', color: 0xffffff, name: 'entry', noRibbon: true },
      // The visible shoulder is 6.8 m wide, but the walk corridor is only 3.4.
      // Keep trees off the whole shoulder + extra margin so the approach stays clear.
      { pts: entry, hw: 9.5, name: 'entryClear', noRibbon: true, noWalk: true, treesOnly: true },
      { pts: parkSpur, hw: 2.4, tex: 'mud', color: 0xf2e6d0, name: 'park' },
      { pts: toBamboo, hw: 1.8, name: 'toBamboo' }
    ],
    bounds: [-140, -200, 140, 200], density: 0.028, seed: 71, groundSize: [380, 420, 0, 0],
    // The clearing is 16 m across; a 30 m no-tree bubble gives it real breathing
    // room, so tents and the fire are not squeezed between trunks. The other
    // bubbles cover the parking bay, the sal tree and the bamboo grove.
    avoid: [{ x: 0, z: 62, r: 30 }, { x: 18, z: 12, r: 16 }, { x: 36, z: 92, r: 13 }, { x: -30, z: 100, r: 20 }],
    freeRoam: { stray: 120, pits: 8 }
  })
  L.entryPts = L.trails[0].pts
  // Wide packed shoulder under the wheel path, matching the forest-road look
  // of the road level so the two halves read as one continuous mud track.
  // Match the road level's dirt spur EXACTLY where it hands over (half-width 3.0 m, dark wet mud:
  // see road.js taper/dirtToMud), so the rider sees one continuous track. Only after the handoff
  // does it open up and dry out toward the clearing. (It used to start as a 13.6 m wide bright
  // orange plain, a visible seam right under the rider.)
  {
    const dAnchor = polyLen(entry.slice(0, 4).map(p => ({ x: p[0], z: p[1] })))
    const open = (d) => Math.max(0, Math.min(1, (d - dAnchor) / 90))
    L.ribbon(L.entryPts, (i, d) => 3.0 + open(d) * 2.4, 'mud', 3, 0.010,
      (i, d) => new THREE.Color(0x8a6c52).lerp(new THREE.Color(0xe9d2b4), open(d)).getHex(), false)
  }
  clearing(L, 0, 62, 16, 'camp', 'mud', 5)
  // Parking bay, off the road and behind the trees.
  clearing(L, 18, 12, 6, 'park', 'mud', 4)
  // A short run of imported fence panels around the parking bay.
  for (let i = 0; i < 5; i++) {
    const f = fenceModel(); f.position.set(13.5 + i * 0.9, 0, 16.2); f.rotation.y = 0.2; L.add(f)
  }
  {
    const sg = signboard('BIKE PARKING →', '#7a5a2a', '#f4eed8', 2.2, 0.8)
    sg.position.set(6.6, 0, 10.5); sg.rotation.y = -0.9; L.add(sg)
    const sg2 = signboard('CAMP SITE →', '#7a5a2a', '#f4eed8', 2, 0.8)
    sg2.position.set(-3.6, 0, 6); sg2.rotation.y = Math.PI - 0.15; L.add(sg2)
  }
  L.refs.park = { x: 18, z: 12, yaw: Math.PI / 2 }
  // Place the incoming level so this exact point lands under the rider when
  // the road level streams into the camp — one continuous piece of road.
  L.refs.streamAnchor = { x: entry[3][0], z: entry[3][1] }
  // The reserve board is on the approach road outside; here only trail signs.
  const sb3 = signboard('Jungle ke raaste ka dhyan rakhein', '#2a2a2a', '#f4eed8', 2.4, 0.8); sb3.position.set(-4.5, 0, 52); sb3.rotation.y = Math.PI - 0.3; L.add(sb3)
  // A board right at the stream anchor makes the dirt road visibly belong to
  // the campsite instead of looking like a track that ends in the trees.
  const sbEnter = signboard('CAMP SITE AHEAD →\nMUD ROAD · 2 KM', '#3a5a34', '#f2f0e0', 2.8, 1.0)
  sbEnter.position.set(4.5, 0, -44); sbEnter.rotation.y = -0.25; L.add(sbEnter)
  L.refs.firePit = { x: 0, z: 60 }                 // the old blackened stone fireplace (fire.populate builds it)
  // the stone with the scratched drawing
  const dr = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.5), new THREE.MeshStandardMaterial({ color: '#7a776e', roughness: 1 })); dr.position.set(1.6, 0.09, 58.6); dr.rotation.y = 0.4; L.add(dr); L.refs.drawing = new THREE.Vector3(1.6, 0.3, 58.6); L.refs.drawStone = dr
  const dmark = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshBasicMaterial({ map: tex.sign('⌂ ⌂   ⌂', '#7a776e', '#2a2824', 128, 96, '700 38px Inter, sans-serif'), transparent: true })); dmark.rotation.x = -Math.PI / 2; dmark.position.set(1.6, 0.185, 58.6); dmark.rotation.z = 0.4; L.add(dmark); L.refs.drawMark = dmark
  // wood pile, bench, log seats
  const wood = new THREE.Group(); for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.9, 7), new THREE.MeshStandardMaterial({ color: '#6a4a2a', roughness: 1 })); m.rotation.z = Math.PI / 2; m.position.set(0, 0.08 + Math.floor(i / 3) * 0.14, (i % 3) * 0.17); wood.add(m) } wood.position.set(3.4, 0, 62.5); L.add(wood)
  const bench = new THREE.Group(); bx(bench, 1.8, 0.07, 0.4, new THREE.MeshStandardMaterial({ color: '#6b4a2a', roughness: 1 }), 0, 0.42, 0); for (const x of [-0.8, 0.8]) bx(bench, 0.07, 0.42, 0.35, new THREE.MeshStandardMaterial({ color: '#4a331c' }), x, 0, 0); bench.position.set(-4.5, 0, 63.5); bench.rotation.y = 1.2; L.add(bench); L.walk.circle(-4.5, 63.5, 0.8); L.refs.bench = new THREE.Vector3(-4.5, 0.5, 63.5)
  // ADV: the ruined forest-department hut behind the bench. Three leaning walls,
  // a caved-in roof, a swollen door ajar; inside, a wet desk with a logbook.
  // A place to discover in daylight — the horror is only in what the logbook says.
  {
    const hut = new THREE.Group()
    const wallMat = new THREE.MeshStandardMaterial({ color: '#5a5346', roughness: 1 })
    bx(hut, 3.2, 2.0, 0.14, wallMat, 0, 1.0, -1.6)
    bx(hut, 0.14, 2.0, 3.2, wallMat, -1.6, 1.0, 0)
    bx(hut, 2.6, 1.6, 0.12, wallMat, 0.4, 0.8, 1.4) // front wall, partly collapsed
    // a sagging roof beam and a few fallen planks
    const beam = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.16), new THREE.MeshStandardMaterial({ color: '#3f352a', roughness: 1 }))
    beam.position.set(0, 2.0, 0); beam.rotation.z = 0.12; hut.add(beam)
    for (const [px, pz, ry] of [[-0.6, 0.5, 0.3], [0.8, -0.3, -0.5], [-1.0, -0.9, 1.1]]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.22), new THREE.MeshStandardMaterial({ color: '#4a3d2c', roughness: 1 }))
      plank.position.set(px, 1.9, pz); plank.rotation.set(0.4, ry, 0.2); hut.add(plank)
    }
    // the wet desk + an open logbook (a pale marker so the prompt has a target)
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.6), new THREE.MeshStandardMaterial({ color: '#3b3128', roughness: 1 }))
    desk.position.set(-0.9, 0.82, -1.0); desk.rotation.y = 0.2; hut.add(desk)
    const book = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.24), new THREE.MeshStandardMaterial({ color: '#cfc7b2', roughness: 0.9 }))
    book.position.set(-0.9, 0.87, -1.0); book.rotation.y = 0.2; hut.add(book)
    hut.position.set(-7.6, 0, 67.5); hut.rotation.y = 0.6
    L.add(hut)
    // Keep the player from walking through the walls; leave the front open.
    L.walk.circle(-7.6, 67.5, 1.9)
    L.refs.office = new THREE.Vector3(-7.6, 0.9, 67.5)
    L.refs.officeBook = book
  }
  for (const [x, z, a] of [[-2.4, 59, 0.4], [2.6, 64.6, 2.4], [-1, 65.5, 1.6]]) { const lg = makeLog(1.2, 0.18); lg.position.set(x, 0.18, z); lg.rotation.y = a; L.add(lg) }
  // Seat map around the fire. Ambient sitters claim these surfaces; the story's
  // named crew sit on the logs at the same spots, so nobody hovers in mid-air.
  /** @param {number} x @param {number} z @param {number} y @param {number} yaw */
  const fireSeat = (x, z, y, yaw) => L.seat(x, z, { y, yaw, kind: 'log' })
  fireSeat(-2.4, 59, 0.36, Math.atan2(2.4, 1))
  fireSeat(2.6, 64.6, 0.36, Math.atan2(-2.6, -4.6))
  fireSeat(-1, 65.5, 0.36, Math.atan2(1, -5.5))
  // The story crew walk to these spots around the fire and then sit. Put a log
  // (and a matching seat) under each one, so the scripted sit is anchored to
  // real furniture instead of dropping them to a remembered pose.
  for (const [x, z] of [[-2.6, 58.4], [5.2, 62.0], [-2.2, 58.6], [2.5, 63.4], [3.6, 60.6], [-0.6, 63.8]]) {
    const yaw = Math.atan2(-x, 60 - z)
    const lg = makeLog(1.2, 0.18); lg.position.set(x, 0.18, z); lg.rotation.y = yaw; L.add(lg)
    fireSeat(x, z, 0.36, yaw)
  }
  fireSeat(-4.5, 63.5, 0.49, 1.2) // bench beside the fire
  // Ambient camp sitters get a real stool/log under them too.
  for (const [x, z] of [[-8.2, 60.5], [4.2, 62.4], [6.2, 62.8], [10.6, 61.2]]) {
    const yaw = Math.atan2(-x, 60 - z)
    if (x < -6) { const lg = makeLog(1.2, 0.18); lg.position.set(x, 0.18, z); lg.rotation.y = yaw; L.add(lg) }
    else { const st = stool(); st.position.set(x, 0, z); L.add(st) }
    fireSeat(x, z, x < -6 ? 0.36 : 0.32, yaw)
  }
  L.seat(8.4, 66.4, { y: 0.32, yaw: -Math.PI / 2, kind: 'stool' }) // chai-stall stool
  // Tents: A-frame canvas with ridgepole, end panels, door flap, groundsheet
  // and guy ropes — they read as places to sleep, not coloured cones.
  const tent = (x, z, ry, col) => {
    const g = new THREE.Group()
    const canvas = new THREE.MeshStandardMaterial({ color: col, roughness: 0.95, side: THREE.DoubleSide })
    const poleM = new THREE.MeshStandardMaterial({ color: '#70502e', roughness: 1 })
    const ropeM = new THREE.MeshStandardMaterial({ color: '#cfc3a4', roughness: 1 })
    for (const s of [-1, 1]) {
      // Roof panels meet at the ridge (z=0, y=1.85) and slope down to the
      // eaves (z=±1.35, y=0). Rotating about X by ±0.94 rad gives a clean A
      // with no two planes crossing — the old ±0.78/±1.05 made the V overlap.
      const roof = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.35), canvas)
      roof.position.set(0, 0.93, s * 0.66); roof.rotation.x = s * 0.94; g.add(roof)
      const shape = new THREE.Shape(); shape.moveTo(-1.4, 0); shape.lineTo(1.4, 0); shape.lineTo(0, 1.85); shape.closePath()
      const end = new THREE.Mesh(new THREE.ShapeGeometry(shape), canvas)
      end.position.set(s * 1.46, 0, 0); end.rotation.y = Math.PI / 2; g.add(end)
      // guy rope from the ridge end to a peg in the ground
      const rope = cyl(g, 0.006, 0.006, 2.1, ropeM, s * 1.7, 0.02, 0, 5); rope.rotation.z = s * 0.85
    }
    const ridge = cyl(g, 0.035, 0.035, 2.9, poleM, 0, 1.82, 0, 6); ridge.rotation.z = Math.PI / 2
    const flap = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.5), canvas); flap.position.set(0, 0.75, 1.12); g.add(flap)
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.0), new THREE.MeshStandardMaterial({ color: '#8a7352', roughness: 1 })); mat.rotation.x = -Math.PI / 2; mat.position.y = 0.02; g.add(mat)
    g.position.set(x, 0, z); g.rotation.y = ry; L.add(g); L.walk.circle(x, z, 1.8)
  }
  tent(-12, 54, 0.4, '#c8602a'); tent(-14, 68, -0.3, '#3f7a4a'); tent(13, 54, 0.2, '#3a5a9a')
  tent(-10, 76, -0.5, '#b8a24a'); tent(15, 72, 0.35, '#7a4a7a')
  // A little chai stall at the edge of the clearing, with a vendor and a stool.
  const stall = teaStall(); stall.position.set(9.5, 0, 66); stall.rotation.y = -Math.PI / 2; L.add(stall)
  L.walk.circle(9.5, 66, 1.8)
  const st3 = stool(); st3.position.set(8.4, 0, 66.4); L.add(st3)
  const vendor = G.addActor('chaiwala'); vendor.place(10.8, 65.6, -1.2); vendor.sfx = false; vendor.collide = true
  // Imported rigged humans using the merged Mixamo clips, standing around the stall.
  for (const [action, x, z, yaw] of [['idle', 11.6, 67.2, -1.4], ['talk', 9.2, 68.0, 0.6], ['dance_silly', 13.2, 64.5, -2.0]]) {
    const guest = humanModel(action)
    if (guest) {
      guest.root.position.set(x, 0, z); guest.root.rotation.y = yaw; L.add(guest.root)
      L.disposers.push(() => assets.release(guest)) // stop the global mixer with the level
    }
  }
  // The named camp crew — rider gang + chai-sutta regulars, each with their own
  // starting pose/task. townlife rotates them into other activities later.
  // They ring the clearing rather than bunching: riders by the chai stall on the
  // east side, the older regulars on the log seats west of the fire.
  const crew = [
    ['manish', 7.0, 67.6, -1.1, 'phone'], ['nikhil', 12.6, 67.2, -1.6, 'watch'],
    ['suraj', 8.2, 69.4, 0.4, 'drink'], ['abhishek', 14.8, 63.6, -2.1, 'walk'],
    ['adarsh', -8.2, 60.5, 0.9, 'sit'], ['aditya', -10.4, 58.8, 1.6, 'watch'],
    ['karan', 12.2, 60.2, 2.6, 'phone'], ['daksh', -5.8, 64.6, 0.2, 'laugh'],
    ['harsh', -9.6, 66.8, -0.6, 'laugh'], ['kid', -4.2, 62.2, 1.2, 'laugh'],
    ['uncle', 4.2, 62.4, 2.1, 'sit'], ['aunty', 6.2, 62.8, -2.4, 'sit'],
    ['police', 16.2, 63.6, -1.8, 'watch'], ['shopkeeper', 10.6, 61.2, 2.8, 'sit']
  ]
  // Activity id -> the pose key glbHuman understands (POSE_CLIP resolves these).
  const START_POSE = { phone: 'idle2', watch: 'idle', drink: 'idle4', walk: 'idle', sit: 'sit', laugh: 'idle3', argue: 'argue', stretch: 'idle5' }
  for (const [key, x, z, yaw, startAct] of crew) {
    const a = G.addActor(key); a.place(x, z, yaw); a.sfx = false
    // The crew roam the clearing later, so they need walk collision like the
    // vendor — otherwise they push through tents, the fire ring and each other.
    a.collide = true
    // Give them their starting activity right away instead of waiting for
    // townlife's first tick: a camp full of people standing to attention around
    // the fire reads wrong. Set the pose through the pose map, and seed the
    // activity bookkeeping so townlife keeps it rather than overwriting frame 1.
    if (startAct) {
      const pose = /** @type {Record<string,string>} */ (START_POSE)[startAct] || 'idle'
      a.P.setPose(pose)
      if (startAct === 'sit') a.P.crouch = 0.5
      a._activity = { id: startAct, pose, sit: startAct === 'sit' }
    }
  }
  // richer camp dressing + solid props (fire ring, rack, lanterns, crates)
  enrichCamp(L, G, { fireX: 0, fireZ: 60 })
  // a hand-placed banyan near the stream with a real trunk collider
  heroTree(L, G, -18, 76, 1.15, 'banyan')
  // Scenic spot passes for the two places people stop to look at: the stream
  // and the sal tree with the bikes under it. Plain level-local coordinates —
  // camp is never streamed into another world, so local == world here.
  {
    /** @param {number[]} a */
    const v = (a) => [a[0], a[1], a[2]]
    const r = /** @type {any} */ (L.refs)
    r.spots = {
      stream: { tag: 'STREAM', settle: 0.3, shots: [
        { from: v([-14, 2.3, 64]), to: v([-19, 1.3, 70]), look: v([-24, 0.25, 78]), dur: 3.4, fov: 54, fov1: 46, ease: 'out', handheld: 0.1 }
      ] },
      sal: { tag: 'SAL TREE', settle: 0.3, shots: [
        { from: v([28, 3.4, 84]), to: v([33, 1.9, 89]), look: v([38, 2.2, 94]), look2: v([35, 1.0, 91.5]), dur: 3.2, fov: 52, fov1: 42, ease: 'out', handheld: 0.09 }
      ] }
    }
  }

  // the stream, flowing away from the camp downhill to the bamboo
  const st = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 78), new THREE.MeshStandardMaterial({ color: '#5d8394', roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.82 })); st.rotation.x = -Math.PI / 2; st.rotation.z = 0.58; st.position.set(-26, 0.03, 80); L.add(st); L.refs.stream = new THREE.Vector3(-22, 0.1, 70)
  // the bamboo grove behind the clearing
  const grove = scatterBamboo(G, { bounds: [-60, 88, 4, 130], centre: { x: -26, z: 110 }, inner: 4, outer: 24, gap: 5.5, count: 9, seed: 51, trails: L.trails, walk: L.walk, level: L })
  L.add(grove)
  // the sal tree (far edge, ~sixty steps away) with other visitors' bikes, and ours
  const sal = makeSiris(1.9); sal.position.set(38, 0, 94); L.add(sal); L.walk.circle(38, 94, 0.7); L.refs.salTree = new THREE.Vector3(38, 0, 94)
  const cols = ['#2a2a2e', '#a37a1d', '#1d4a7a']
  cols.forEach((c, i) => { const bk = parkedBike(i); bk.position.set(33 + i * 1.5, 0, 90 - i * 0.8); bk.rotation.y = 0.5 + i * 0.1; L.add(bk); L.walk.circle(bk.position.x, bk.position.z, 0.7); bk.userData.crew = true; (L.refs.crewBikes = L.refs.crewBikes || []).push(bk) })
  // (No parked bikes or visitors on the approach: it stays a quiet forest road; the crew's bikes are at the sal tree.)
  // When streamed in from the road the player is still riding; the scooter is
  // carried in world space and the story parks it at this spot. Only a direct
  // chapter-2 start needs a bike created here.
  // The script keeps the bike in plain sight under the sal tree beside the
  // crew's bikes. The old hidden parking bay made the later loop a cheap trick.
  L.refs.bikePos = new THREE.Vector3(36, 0.8, 92)
  if (!G.scooter) G.addScooter(L, 36, 92, 0.5)
  L.spawn = { x: 0, z: -20, yaw: 0 }
  L.surface = (x, z) => (Math.hypot(x, z - 62) < 15 ? 'dirt' : 'grass')
  L.ambient = (S) => { const d = G.env.name === 'day' || G.env.name === 'evening'; S.birds = d ? 0.8 : 0; S.insects = d ? 0.3 : 0.9 }
  nightTick(L, G, { owl: 0, dog: 0, jackal: 0 })
  return L
}

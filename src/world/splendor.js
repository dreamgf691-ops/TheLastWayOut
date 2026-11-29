// Fully procedural modified Hero Splendor (100 cc commuter) — the rideable bike.
// Every mesh and every texture is generated in code from the fixed seed 1337:
// no .glb/.obj/.png, no HDRI, no fonts, no external assets of any kind.
//
// Modelled in the master-prompt frame: +X forward, +Y up, +Z rider's right.
// buildSplendor() wraps the model in a -90 deg Y rotation so it faces the game's
// +Z forward frame. Exposes the rig anchors Scooter consumes: lean (with static
// wheels as direct children), bars, headMesh, wheelF/wheelR, stand, keyIgnition.
import * as THREE from 'three'
import { markShared } from '../core/resources.js'

const SEED = 1337
const DIMS = {
  frontTyreR: 0.31, rearTyreR: 0.32, frontTyreW: 0.09, rearTyreW: 0.10,
  rimR: 0.215, frontAxleX: 0.615, rearAxleX: -0.615,
  forkLength: 0.75, rake: 26 * Math.PI / 180
}
const PALETTE = {
  black: '#0b0c0e', blackSoft: '#171a1e', orange: '#ff6f00', orangeDark: '#c24b00',
  steel: '#9fa3a7', gun: '#1c1e21', blue: '#1d4fd8', red: '#a81c1c', white: '#f2f0e4'
}
// Steering-head pivot (model space). Fork, mask and bars all turn about it.
const STEER = [0.66, 0.85, 0]

/* ---------- deterministic helpers ---------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}
function noise2D(seed) {
  const r = mulberry32(seed), grid = new Map()
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi
    const h = (i, j) => { const k = i + ',' + j; if (!grid.has(k)) grid.set(k, r()); return grid.get(k) }
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(h(xi, yi), h(xi + 1, yi), u), THREE.MathUtils.lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v)
  }
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')] }
const texCache = new Map()
function cached(key, fn) { if (!texCache.has(key)) texCache.set(key, markShared(fn())); return texCache.get(key) }
function canvasTex(c, { srgb = true, repeat = [1, 1] } = {}) {
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); t.anisotropy = 8
  return markShared(t)
}

/* ---------- procedural textures (built once, deterministic) ---------- */
const Tex = {
  black() { return cached('black', () => {
    const [c, x] = makeCanvas(512, 512), r = mulberry32(SEED + 1)
    x.fillStyle = PALETTE.black; x.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 16000; i++) { const v = 10 + r() * 18; x.fillStyle = `rgba(${v},${v},${v},.22)`; x.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1) }
    for (let i = 0; i < 240; i++) { x.strokeStyle = `rgba(90,92,96,${.03 + r() * .06})`; x.lineWidth = .6; const px = r() * 512, py = r() * 512; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 10 + r() * 50, py + (r() - .5) * 3); x.stroke() }
    return canvasTex(c)
  }) },
  orange() { return cached('orange', () => {
    const [c, x] = makeCanvas(256, 256), r = mulberry32(SEED + 2)
    const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#ff7d12'); g.addColorStop(1, PALETTE.orange)
    x.fillStyle = g; x.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 3200; i++) { x.fillStyle = r() > .55 ? 'rgba(255,205,130,.13)' : 'rgba(80,26,0,.16)'; x.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2) }
    return canvasTex(c)
  }) },
  honey(tint) { return cached('honey' + tint, () => {
    const [c, x] = makeCanvas(256, 256), R = 13, h = R * Math.sqrt(3)
    x.clearRect(0, 0, 256, 256)
    x.strokeStyle = tint === 'orange' ? '#ff9a3c' : '#71757a'; x.lineWidth = 2.4
    x.fillStyle = tint === 'orange' ? '#b04a0e' : '#26292d'
    for (let row = -1; row < 12; row++) for (let col = -1; col < 12; col++) {
      const cx = col * h + (row % 2 ? h / 2 : 0), cy = row * R * 1.5
      x.beginPath()
      for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k, px = cx + Math.cos(a) * R * .85, py = cy + Math.sin(a) * R * .85; k ? x.lineTo(px, py) : x.moveTo(px, py) }
      x.closePath(); x.fill(); x.stroke()
    }
    return canvasTex(c)
  }) },
  perf() { return cached('perf', () => {
    const [c, x] = makeCanvas(256, 128), r = mulberry32(SEED + 4)
    x.fillStyle = '#d1580f'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#140b05'
    for (let row = 0; row < 8; row++) for (let col = 0; col < 16; col++) {
      x.beginPath(); x.arc(col * 16 + (row % 2 ? 8 : 0) + 4, row * 16 + 4, 4.6 + r() * .3, 0, 7); x.fill()
    }
    return canvasTex(c)
  }) },
  steel() { return cached('steel', () => {
    const [c, x] = makeCanvas(512, 256), r = mulberry32(SEED + 5)
    x.fillStyle = PALETTE.steel; x.fillRect(0, 0, 512, 256)
    for (let i = 0; i < 4200; i++) { x.strokeStyle = r() > .5 ? 'rgba(255,255,255,.07)' : 'rgba(20,28,34,.09)'; x.lineWidth = .5; const py = r() * 256; x.beginPath(); x.moveTo(r() * 160, py); x.lineTo(512, py + (r() - .5) * 2); x.stroke() }
    x.strokeStyle = 'rgba(30,36,42,.28)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, 208); x.lineTo(512, 200); x.stroke()
    return canvasTex(c)
  }) },
  tyre() { return cached('tyre', () => {
    const [c, x] = makeCanvas(512, 512), r = mulberry32(SEED + 6)
    x.fillStyle = '#16130f'; x.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 30; i++) { const u = i / 30 * 512; x.fillStyle = i % 2 ? '#211c16' : '#1a1712'; x.fillRect(u, 0, 9, 512); x.fillStyle = 'rgba(190,140,90,.30)'; x.fillRect(u + 9, 0, 2, 512) }
    for (let i = 0; i < 5000; i++) { x.fillStyle = `rgba(185,138,90,${r() * .24})`; x.fillRect(r() * 512, r() * 512, 1 + r() * 3, 1 + r() * 3) }
    x.font = 'bold 26px sans-serif'; x.fillStyle = 'rgba(195,175,145,.4)'; x.fillText('2.75-18', 24, 62)
    return canvasTex(c)
  }) },
  engine() { return cached('engine', () => {
    const [c, x] = makeCanvas(256, 256), r = mulberry32(SEED + 7)
    x.fillStyle = PALETTE.gun; x.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.22)'; x.fillRect(0, i * 16, 256, 7) }
    for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(80,66,48,${r() * .18})`; x.fillRect(r() * 256, r() * 256, 2, 2) }
    return canvasTex(c)
  }) },
  badge(text) { return cached('badge' + text, () => {
    const [c, x] = makeCanvas(256, 96)
    x.fillStyle = '#191b1e'; x.fillRect(0, 0, 256, 96)
    x.strokeStyle = '#cdd1d5'; x.lineWidth = 3; x.strokeRect(5, 5, 246, 86)
    x.font = 'bold italic 54px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'
    x.fillStyle = '#08090a'; x.fillText(text, 130, 51); x.fillStyle = '#dfe2e5'; x.fillText(text, 128, 49)
    return canvasTex(c)
  }) },
  plate(text, rear) { return cached('plate' + text + rear, () => {
    const [c, x] = makeCanvas(512, 160), r = mulberry32(SEED + 9)
    x.fillStyle = rear ? '#e6c542' : PALETTE.white; x.fillRect(0, 0, 512, 160)
    x.strokeStyle = '#14161a'; x.lineWidth = 6; x.strokeRect(6, 6, 500, 148)
    x.fillStyle = '#101215'; x.font = 'bold 62px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 84)
    for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(60,50,40,${r() * .16})`; x.fillRect(r() * 512, r() * 160, 2, 2) }
    return canvasTex(c)
  }) },
  grip() { return cached('grip', () => {
    const [c, x] = makeCanvas(128, 128)
    x.fillStyle = PALETTE.blue; x.fillRect(0, 0, 128, 128)
    x.strokeStyle = 'rgba(0,0,0,.4)'; x.lineWidth = 5
    for (let i = -128; i < 256; i += 15) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 128, 128); x.stroke() }
    return canvasTex(c)
  }) },
  glass() { return cached('glass', () => {
    const [c, x] = makeCanvas(128, 128), r = mulberry32(SEED + 14)
    x.fillStyle = '#d8dad0'; x.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 30; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,.5)' : 'rgba(110,122,128,.4)'; x.beginPath(); x.moveTo(r() * 128, 0); x.lineTo(r() * 128, 128); x.lineTo(r() * 128, 128); x.fill() }
    return canvasTex(c)
  }) }
}

/* ---------- shared materials ---------- */
const std = (o) => markShared(new THREE.MeshStandardMaterial(o))
const phys = (o) => markShared(new THREE.MeshPhysicalMaterial(o))
const M = {
  black: std({ map: Tex.black(), roughness: .55, metalness: .2 }),
  blackSoft: std({ color: PALETTE.blackSoft, roughness: .78, metalness: .1 }),
  accent: phys({ map: Tex.orange(), roughness: .26, metalness: .12, clearcoat: .65, clearcoatRoughness: .16 }),
  accentDark: std({ color: PALETTE.orangeDark, roughness: .5, metalness: .2 }),
  gun: std({ map: Tex.engine(), roughness: .62, metalness: .5 }),
  steel: std({ map: Tex.steel(), roughness: .36, metalness: .82 }),
  steelDark: std({ map: Tex.steel(), color: '#6f747a', roughness: .5, metalness: .75 }),
  chrome: std({ color: '#c9ced3', roughness: .18, metalness: .95 }),
  rubber: std({ map: Tex.tyre(), roughness: .96 }),
  leather: std({ color: '#1e2023', roughness: .92 }),
  glass: std({ map: Tex.glass(), roughness: .1, metalness: .35 }),
  grip: std({ map: Tex.grip(), roughness: .88 }),
  honeyBlack: std({ map: Tex.honey('black'), transparent: true, alphaTest: .4, side: THREE.DoubleSide, roughness: .8 }),
  honeyOrange: std({ map: Tex.honey('orange'), transparent: true, alphaTest: .4, side: THREE.DoubleSide, roughness: .72 }),
  perf: std({ map: Tex.perf(), side: THREE.DoubleSide, roughness: .68 }),
  heroBadge: std({ map: Tex.badge('Hero'), roughness: .5, metalness: .45 }),
  splendorBadge: std({ map: Tex.badge('Splendor'), roughness: .5, metalness: .45 }),
  frontPlate: std({ map: Tex.plate('GJ 23 AB 4567', false), roughness: .7 }),
  rearPlate: std({ map: Tex.plate('GJ 23 AB 4567', true), roughness: .7 }),
  red: std({ color: PALETTE.red, emissive: '#3a0000', roughness: .35 })
}

/* ---------- geometry helpers ---------- */
const shadow = (o) => { o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true } }); return o }
function box(p, w, h, d, m, x, y, z, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); p.add(o); return o
}
function cyl(p, rt, rb, h, m, x, y, z, seg = 16, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); p.add(o); return o
}
function sph(p, r, m, x, y, z, sx = 1, sy = 1, sz = 1) {
  const o = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); p.add(o); return o
}
function tube(p, pts, radius, m, seg = 40, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(pts.map(a => new THREE.Vector3(...a)))
  const o = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, radius, radial, false), m); p.add(o); return o
}
function extrude(p, shape, depth, m, x, y, z, bevel = .003) {
  const o = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: !!bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1 }), m)
  o.position.set(x, y, z); p.add(o); return o
}
function polygon(pts) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(q => s.lineTo(q[0], q[1])); s.closePath(); return s
}
// Loft a closed elliptical cross-section along X. stations: [x, centreY, halfW, halfH].
function loft(p, stations, segments, m) {
  const pos = [], uv = [], idx = []
  for (let i = 0; i < stations.length; i++) {
    const [x, cy, rx, ry] = stations[i]
    for (let j = 0; j <= segments; j++) {
      const a = j / segments * Math.PI * 2
      pos.push(x, cy + Math.sin(a) * ry, Math.cos(a) * rx)
      uv.push(i / (stations.length - 1), j / segments)
    }
  }
  for (let i = 0; i < stations.length - 1; i++) for (let j = 0; j < segments; j++) {
    const a = i * (segments + 1) + j, b = a + segments + 1
    idx.push(a, b, a + 1, b, b + 1, a + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  const o = new THREE.Mesh(g, m); p.add(o); return o
}
function pivotUnder(coords, parent, child) { child.position.set(-coords[0], -coords[1], -coords[2]); parent.add(child); return child }

/* ---------- part builders (model frame: +X forward) ---------- */
function buildFrame(p) {
  const g = new THREE.Group(); g.name = 'frame'; p.add(g); const B = M.black
  tube(g, [[-.56,.70,0],[-.30,.77,0],[.06,.79,0],[.40,.84,0],[.64,.86,0]], .025, B)      // backbone
  tube(g, [[.64,.86,0],[.44,.54,0],[.20,.30,0],[-.24,.28,0]], .019, B)                      // down tube
  tube(g, [[.20,.30,0],[-.28,.30,0],[-.58,.36,0]], .016, B)                                  // cradle
  tube(g, [[-.30,.77,0],[-.68,.74,0],[-.92,.66,0]], .016, B)                                 // rear subframe
  cyl(g, .042, .042, .18, B, .66, .85, 0, 14, Math.PI / 2 - DIMS.rake, 0, 0)               // head tube
  for (const s of [-1, 1]) {
    tube(g, [[-.23,.34,s*.10],[-.44,.33,s*.13],[-.615,.32,s*.10]], .014, B, 20)              // swingarm
    box(g, .07, .02, .07, M.blackSoft, -.12, .22, s*.25)
    cyl(g, .019, .019, .10, M.rubber, -.12, .22, s*.29, 10, 0, 0, Math.PI / 2)               // footpeg
    cyl(g, .012, .012, .07, B, -.12, .24, s*.31, 8, 0, 0, Math.PI / 2)
  }
  return shadow(g)
}
function buildEngine(p) {
  const g = new THREE.Group(); g.name = 'engine'; p.add(g)
  sph(g, .19, M.gun, -.04, .34, 0, 1.05, .82, .92)                                            // crankcase
  for (const s of [-1, 1]) {
    cyl(g, .145, .145, .045, M.gun, -.04, .34, s*.175, 22, Math.PI / 2, 0, 0)
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(.115, .045), M.heroBadge)
    badge.position.set(-.04, .34, s*.20); badge.rotation.y = s > 0 ? 0 : Math.PI; g.add(badge)
  }
  // inclined single cylinder with a stack of cooling fins
  const cx = .02, cy = .56
  cyl(g, .082, .082, .22, M.gun, cx, cy, 0, 18, 0, 0, -.18)
  for (let i = 0; i < 9; i++) cyl(g, .108, .108, .008, M.gun, cx + i * .003, cy - .10 + i * .025, 0, 18, 0, 0, -.18)
  cyl(g, .072, .072, .055, M.gun, cx + .05, cy + .14, 0, 16, 0, 0, -.18)
  cyl(g, .014, .014, .07, M.blackSoft, cx + .08, cy + .19, 0, 8)
  tube(g, [[cx + .08, cy + .22, 0],[-.04, .80, .05],[-.30, .48, .06]], .004, M.blackSoft, 16, 5)
  cyl(g, .032, .032, .09, M.gun, -.18, .27, -.14, 12)                                        // carburettor
  cyl(g, .012, .012, .17, M.chrome, -.24, .24, .18, 8, 0, 0, .55)                            // kickstart
  cyl(g, .065, .065, .022, M.steel, -.13, .27, .19, 16, Math.PI / 2, 0, 0)                   // silver side cover
  // black air-box panel closing the gap between tank, engine and seat
  box(g, .37, .15, .30, M.blackSoft, -.20, .53, 0, 0, 0, -.05)
  return shadow(g)
}
function buildShroud(p) {
  const g = new THREE.Group(); g.name = 'shroud'; p.add(g)
  // The photo's folded silver sheet in front of the engine. Two faceted plates
  // with a shadow seam give it a hand-cut, three-dimensional look.
  extrude(g, polygon([[.34,.30],[.28,.52],[.10,.63],[-.12,.55],[-.22,.34],[-.08,.25]]), .006, M.steel, 0, 0, .235, .004)
  extrude(g, polygon([[.10,.25],[-.08,.21],[-.22,.34],[-.12,.30]]), .012, M.steelDark, 0, 0, .245, .003)
  for (let i = 0; i < 7; i++) box(g, .013, .026, .007, M.accent, .30 - i * .007, .34 + i * .026, .245, 0, -.45, .12) // louvres
  for (const [px, py] of [[.26,.50],[.04,.58],[-.14,.42]]) cyl(g, .011, .011, .009, M.chrome, px, py, .245, 6, Math.PI / 2, 0, 0)
  return shadow(g)
}
function buildTank(p, paint) {
  const g = new THREE.Group(); g.name = 'tank'; p.add(g)
  // Lofted tank: tall sculpted shoulders, narrowing at the knees and the nose.
  loft(g, [
    [-.14,.76,.11,.07], [-.08,.79,.16,.115], [.00,.80,.20,.14], [.08,.80,.22,.145],
    [.16,.79,.21,.135], [.24,.77,.18,.11], [.30,.75,.13,.08], [.36,.73,.07,.05]
  ], 22, paint)
  for (const s of [-1, 1]) {
    const honey = new THREE.Mesh(new THREE.PlaneGeometry(.27, .13), M.honeyBlack)
    honey.position.set(.09, .785, s * .214); honey.rotation.y = s * Math.PI / 2; g.add(honey)
    for (let i = 0; i < 3; i++) box(g, .245, .018, .009, M.accent, .09, .835 - i * .049, s * .226, 0, 0, s * .04)
  }
  cyl(g, .046, .048, .016, M.chrome, .06, .945, 0, 18)
  cyl(g, .038, .038, .014, M.blackSoft, .06, .957, 0, 18)
  return shadow(g)
}
function buildSeat(p) {
  const g = new THREE.Group(); g.name = 'seat'; p.add(g)
  loft(g, [
    [-.74,.835,.09,.04], [-.68,.845,.14,.055], [-.60,.83,.16,.05], [-.50,.81,.17,.045],
    [-.40,.795,.175,.04], [-.28,.79,.17,.038], [-.16,.79,.14,.035], [-.10,.79,.10,.028]
  ], 18, M.leather)
  tube(g, [[-.76,.85,-.15],[-.92,.89,-.13],[-.97,.89,0],[-.92,.89,.13],[-.76,.85,.15]], .010, M.chrome) // grab rail
  return shadow(g)
}
function buildRearEnd(p) {
  const g = new THREE.Group(); g.name = 'rearEnd'; p.add(g)
  for (const s of [-1, 1]) {
    // coil-over shock: damper body, helical spring and eyelets
    cyl(g, .024, .024, .17, M.gun, -.68, .50, s*.155, 12, 0, 0, -.12)
    const helix = []
    for (let i = 0; i <= 100; i++) { const u = i/100, a = u*Math.PI*2*9; helix.push([-.68 + Math.sin(u*.3)*.02 + Math.cos(a)*.032, .41 + u*.16, s*.155 + Math.sin(a)*.032]) }
    tube(g, helix, .0055, M.blackSoft, 100, 5)
    cyl(g, .016, .016, .02, M.chrome, -.68, .40, s*.155, 10, Math.PI / 2, 0, 0)
    // side panel with diamond honeycomb insert + badge
    box(g, .29, .17, .009, M.blackSoft, -.38, .59, s*.18, 0, 0, -.07)
    const honey = new THREE.Mesh(new THREE.PlaneGeometry(.11, .11), M.honeyOrange)
    honey.position.set(-.36, .59, s*.188); honey.rotation.set(0, s*Math.PI/2, Math.PI/4); g.add(honey)
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(.10, .035), M.splendorBadge)
    badge.position.set(-.50, .59, s*.19); badge.rotation.y = s*Math.PI/2; g.add(badge)
  }
  sph(g, .16, M.black, -.88, .69, 0, 1.5, .22, 1.0)                                          // tail stub
  tube(g, [[-.96,.62,-.12],[-1.0,.55,-.12],[-1.0,.51,-.12]], .010, M.blackSoft, 12)         // plate bracket (left)
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.20, .075), M.rearPlate)
  plate.position.set(-1.0, .54, -.12); plate.rotation.y = -Math.PI/2; g.add(plate)
  box(g, .05, .035, .075, M.red, -.97, .76, 0)                                                // tail lamp
  return shadow(g)
}
function buildExhaust(p) {
  const g = new THREE.Group(); g.name = 'exhaust'; p.add(g)
  tube(g, [[.06,.52,.10],[-.02,.28,.20],[-.20,.20,.24],[-.42,.20,.25]], .027, M.gun, 26)     // header
  const can = cyl(g, .066, .066, .64, M.black, -.68, .22, .26, 22, 0, 0, Math.PI/2 - .06)
  can.name = 'muffler'
  for (const px of [-.46, -.90]) cyl(g, .070, .070, .012, M.chrome, px, .22, .26, 20, 0, 0, Math.PI/2)
  for (const px of [-.62, -.79]) {
    box(g, .17, .072, .006, M.blackSoft, px, .22, .320)                                       // dark backing
    box(g, .165, .068, .006, M.perf, px, .22, .325)                                            // orange mesh insert
  }
  cyl(g, .052, .044, .02, M.blackSoft, -1.0, .225, .26, 20, 0, 0, Math.PI/2)                  // end cap
  cyl(g, .012, .012, .10, M.chrome, -.40, .26, .26, 8, 0, 0, .3)                              // hanger
  return shadow(g)
}
function buildBars(p) {
  const bars = new THREE.Group(); bars.name = 'bars'; bars.position.set(...STEER); p.add(bars)
  const fe = new THREE.Group(); fe.name = 'frontAssembly'; pivotUnder(STEER, bars, fe)
  const ax = DIMS.frontAxleX, ay = DIMS.frontTyreR, top = ay + DIMS.forkLength

  // raked telescopic fork: chrome stanchions, black sliders and silver gaiters
  for (const s of [-1, 1]) {
    cyl(fe, .019, .019, .46, M.chrome, ax + .085, ay + .27, s*.105, 14, 0, 0, DIMS.rake)
    cyl(fe, .016, .018, .34, M.black, ax, ay + .05, s*.105, 14, 0, 0, DIMS.rake)
    for (let i = 0; i < 8; i++) cyl(fe, .023, .023, .007, M.steelDark, ax + .05 + i*.010, ay + .52 + i*.022, s*.105, 12, 0, 0, DIMS.rake)
    cyl(fe, .024, .024, .02, M.black, ax + .15, top - .02, s*.105, 14, 0, 0, DIMS.rake)
  }
  box(fe, .07, .035, .26, M.black, ax + .16, top, 0)                                          // triple clamp
  // hugging mudguard
  const mud = new THREE.Mesh(new THREE.CylinderGeometry(.355, .355, .13, 28, 1, true, -Math.PI*.74, Math.PI*1.48), M.black)
  mud.rotation.x = Math.PI/2; mud.position.set(ax, ay + .015, 0); fe.add(mud)
  // round auxiliary LED on the right fork leg
  cyl(fe, .033, .033, .042, M.blackSoft, ax + .05, ay + .43, .175, 18, Math.PI/2, 0, 0)
  cyl(fe, .028, .028, .006, M.glass, ax + .05, ay + .43, .199, 18, Math.PI/2, 0, 0)

  // wide flat bar with blue grips, levers, switch cubes and small indicators
  cyl(fe, .014, .014, .70, M.black, ax + .19, top + .025, 0, 12, 0, 0, Math.PI/2)
  for (const s of [-1, 1]) {
    cyl(fe, .020, .020, .11, M.grip, ax + .19, top + .025, s*.31, 12, 0, 0, Math.PI/2)
    if (s > 0) box(fe, .012, .012, .11, M.chrome, ax + .21, top + .005, s*.25)
    box(fe, .042, .030, .036, M.blackSoft, ax + .19, top + .035, s*.20)
    cyl(fe, .017, .017, .010, M.accent, ax + .20, top + .05, s*.27, 12, Math.PI/2, 0, 0)
  }
  // angular headlight mask: an extruded faceted shield with swept-back side wings
  const mx = .82, my = .94
  const face = extrude(fe, polygon([[-.18,.15],[.18,.15],[.26,.03],[.16,-.10],[.06,-.20],[-.06,-.20],[-.16,-.10],[-.26,.03]]), .075, M.black, 0, 0, mx - .04)
  face.rotation.y = Math.PI/2; face.position.set(mx - .04, my, 0)
  box(fe, .10, .028, .17, M.black, mx + .03, my - .19, 0, .14, 0, 0)                       // pointed chin
  for (const s of [-1, 1]) {
    tube(fe, [[mx - .05, my - .09, s*.16],[ax + .12, top - .16, s*.13],[ax + .14, top - .06, s*.105]], .009, M.black, 14, 6) // mask stays
  }
  box(fe, .02, .19, .20, M.blackSoft, mx + .04, my, 0, 0, -.08, 0)                          // lamp housing
  // recessed round projector headlamp + bezel
  const headMesh = new THREE.Mesh(new THREE.CircleGeometry(.078, 28), new THREE.MeshStandardMaterial({ map: Tex.glass(), color: 0xffffff, emissive: new THREE.Color('#fff0c8'), emissiveIntensity: 0, roughness: .14, metalness: .3 }))
  headMesh.name = 'headMesh'; headMesh.rotation.y = Math.PI/2; headMesh.position.set(mx + .052, my + .01, 0); fe.add(headMesh)
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(.082, .010, 8, 28), M.chrome)
  bezel.rotation.y = Math.PI/2; bezel.position.set(mx + .055, my + .01, 0); fe.add(bezel)
  cyl(fe, .018, .018, .009, M.accent, mx + .05, my - .04, .165, 14, 0, 0, Math.PI/2)         // orange indicator
  // number plate on the top edge of the mask
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.23, .085), M.frontPlate)
  plate.rotation.set(-.12, Math.PI/2, 0); plate.position.set(mx + .01, my + .20, 0); fe.add(plate)
  box(fe, .012, .075, .012, M.blackSoft, mx - .03, my + .17, -.09)
  box(fe, .012, .075, .012, M.blackSoft, mx - .03, my + .17, .09)
  cyl(fe, .05, .05, .014, M.blackSoft, mx - .13, my + .13, 0, 16, Math.PI/2, 0, 0)           // speedo
  return { bars, headMesh }
}
function buildWheel(front, parent) {
  const g = new THREE.Group(); g.name = front ? 'wheelFront' : 'wheelRear'
  const R = front ? DIMS.frontTyreR : DIMS.rearTyreR, W = front ? DIMS.frontTyreW : DIMS.rearTyreW
  g.position.set(front ? DIMS.frontAxleX : DIMS.rearAxleX, R, 0)
  // toroidal tyre + chunky tread blocks (three rows around the circumference)
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(R - .052, .052, 14, 48), M.rubber)
  tyre.scale.z = W / .104; g.add(tyre)
  const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(.032, .014, .030), M.rubber, 3 * 44)
  const dummy = new THREE.Object3D(); let k = 0
  for (let row = -1; row <= 1; row++) for (let i = 0; i < 44; i++) {
    const a = i / 44 * Math.PI * 2 + row * .02
    dummy.position.set(Math.sin(a) * (R - .006), Math.cos(a) * (R - .006), row * (W * .27))
    dummy.rotation.set(0, 0, -a); dummy.updateMatrix(); blocks.setMatrixAt(k++, dummy.matrix)
  }
  blocks.castShadow = true; g.add(blocks)
  // deep-dish rim: LatheGeometry revolves around Y; rotate to put its axis on Z
  const rimPts = [[.205,-.044],[.225,-.050],[.237,-.040],[.237,.040],[.225,.050],[.205,.044],[.198,.020],[.198,-.020],[.205,-.044]].map(p => new THREE.Vector2(...p))
  const rim = new THREE.Mesh(new THREE.LatheGeometry(rimPts, 32), front ? M.accent : M.black)
  rim.rotation.x = Math.PI/2; g.add(rim)
  if (front) {
    // five wide tapered alloy spokes, extruded in the wheel plane (XY)
    for (let i = 0; i < 5; i++) {
      const a0 = i / 5 * Math.PI * 2 - Math.PI/2
      const pt = (r, a) => [Math.cos(a) * r, Math.sin(a) * r]
      const shape = polygon([pt(.072, a0-.46), pt(.205, a0-.30), pt(.215, a0), pt(.205, a0+.30), pt(.072, a0+.46)])
      const spoke = extrude(g, shape, .032, M.accent, 0, 0, -.016, .004)
      spoke.name = 'front_spoke_' + i
    }
    cyl(g, .082, .082, .085, M.accent, 0, 0, 0, 22, Math.PI/2, 0, 0)                        // big orange hub
    cyl(g, .034, .034, .095, M.chrome, 0, 0, 0, 14, Math.PI/2, 0, 0)
    cyl(g, .068, .068, .006, M.steelDark, 0, 0, .052, 18, Math.PI/2, 0, 0)                   // small brake disc
  } else {
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2
      const sp = box(g, .010, .010, .034, M.accent, Math.sin(a)*.11, Math.cos(a)*.11, 0)
      sp.rotation.z = -a
    }
    cyl(g, .072, .072, .075, M.gun, 0, 0, 0, 18, Math.PI/2, 0, 0)
    cyl(g, .062, .062, .009, M.steel, 0, 0, -.077, 20, Math.PI/2, 0, 0)                      // sprocket
    for (let i = 0; i < 16; i++) { const a = i/16*Math.PI*2; cyl(g, .004, .004, .012, M.chrome, Math.sin(a)*.060, Math.cos(a)*.060, -.084, 6, Math.PI/2, 0, 0) }
  }
  cyl(g, .012, .012, .14, M.chrome, 0, 0, 0, 10, Math.PI/2, 0, 0)                             // axle
  cyl(g, .019, .019, .02, M.chrome, 0, 0, front ? .078 : -.078, 8, Math.PI/2, 0, 0)
  g.userData.staticWheel = true
  // The rideable root is turned -90° about Y (model +X -> world +Z), so the
  // wheel's local +Z axle points world -X: rolling forward spins local Z back.
  g.userData.spin = { mesh: g, radius: R, axis: 'z', sign: -1 }
  parent.add(g)
  return shadow(g)
}
function buildChain(p) {
  const g = new THREE.Group(); g.name = 'chain'; p.add(g)
  const path = [[-.08,.22,-.09],[-.30,.22,-.09],[-.615,.32,-.09],[-.30,.15,-.09],[-.08,.16,-.09],[-.08,.22,-.09]]
  const curve = new THREE.CatmullRomCurve3(path.map(q => new THREE.Vector3(...q)), true)
  const count = 128, inst = new THREE.InstancedMesh(new THREE.BoxGeometry(.017, .008, .013), M.blackSoft, count)
  const d = new THREE.Object3D()
  for (let i = 0; i < count; i++) { const q = curve.getPointAt(i/count), t = curve.getTangentAt(i/count); d.position.copy(q); d.rotation.set(0, 0, Math.atan2(t.y, t.x)); d.updateMatrix(); inst.setMatrixAt(i, d.matrix) }
  inst.castShadow = true; g.add(inst)
  return g
}
function buildStand(parent) {
  // Built down; pre-rotated -0.85 so Scooter's parked value (+0.85) cancels it.
  const stand = new THREE.Group(); stand.name = 'stand'; stand.position.set(-.20, .24, .15); parent.add(stand)
  const visual = new THREE.Group(); visual.rotation.z = -.85; stand.add(visual)
  tube(visual, [[0,0,0],[-.10,-.23,.10],[-.08,-.235,.10]], .011, M.blackSoft, 12)
  box(visual, .05, .012, .032, M.rubber, -.08, -.235, .10)
  return shadow(stand)
}
function buildKey(bars) {
  const key = new THREE.Group(); key.name = 'keyIgnition'
  key.position.set(.80, 1.10, .18); bars.parent.add(key)
  box(key, .011, .006, .028, M.accent, 0, 0, 0)
  box(key, .006, .004, .016, M.chrome, 0, .002, .020)
  return key
}
function buildDetails(p) {
  const g = new THREE.Group(); g.name = 'details'; p.add(g)
  tube(g, [[.80,1.06,.05],[.72,.78,.08],[.62,.60,.12],[.36,.63,.16]], .0035, M.blackSoft, 26, 5)
  tube(g, [[.80,1.06,-.05],[.62,.78,-.08],[.20,.57,-.12],[-.06,.40,-.14]], .0035, M.blackSoft, 26, 5)
  box(g, .02, .05, .04, M.red, -.98, .50, -.16)
  for (const px of [-.55, -.72]) cyl(g, .012, .012, .016, M.chrome, px, .29, .10, 8, Math.PI/2, 0, 0)
  return shadow(g)
}

/* ---------- assembly ---------- */
export function buildSplendor(color = '#1c1e22', riding = false) {
  // Per-bike paint tint (parked bikes vary) and per-bike headlamp emissive.
  const paint = new THREE.MeshPhysicalMaterial({
    map: Tex.black(), color: new THREE.Color(color), roughness: .34, metalness: .3,
    clearcoat: .6, clearcoatRoughness: .18
  })
  const root = new THREE.Group(); root.name = 'bike'
  const orient = new THREE.Group(); orient.rotation.y = -Math.PI/2; root.add(orient)          // +X -> +Z
  const lean = new THREE.Group(); lean.name = 'lean'; orient.add(lean)

  buildFrame(lean); buildEngine(lean); buildShroud(lean); buildTank(lean, paint)
  buildSeat(lean); buildRearEnd(lean); buildExhaust(lean); buildChain(lean); buildDetails(lean)
  const { bars, headMesh } = buildBars(lean)
  const wheelF = buildWheel(true, lean), wheelR = buildWheel(false, lean)
  const stand = buildStand(lean)
  const keyIgnition = buildKey(bars)
  if (!riding) { lean.rotation.z = .13; lean.position.x = .07 }

  root.userData.lean = lean
  root.userData.bars = bars
  root.userData.headMesh = headMesh
  root.userData.wheelF = wheelF
  root.userData.wheelR = wheelR
  root.userData.stand = stand
  root.userData.keyIgnition = keyIgnition
  return root
}

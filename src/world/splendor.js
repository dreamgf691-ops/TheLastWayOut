// Fully procedural modified Hero Splendor (100 cc commuter) — the rideable bike.
// Every mesh and texture is generated in code from a fixed seed: no .glb/.obj/.png,
// no HDRI, no fonts. Deterministic, cached, real-world scale (1 unit = 1 m).
//
// The modeling frame follows the master prompt: +X forward, +Y up, +Z rider's
// right. buildSplendor() wraps the model in a -90 deg Y rotation so it faces the
// game's +Z forward convention. The returned group exposes the rig anchors used
// by Scooter: lean (with static wheels as direct children), bars, headMesh,
// wheelF/wheelR, stand and keyIgnition.
import * as THREE from 'three'
import { markShared } from '../core/resources.js'

const SEED = 1337
const DIMS = {
  overallLength: 2.00, overallWidth: 0.72, seatHeight: 0.79, wheelbase: 1.23,
  groundClearance: 0.165, frontTyreR: 0.31, rearTyreR: 0.32,
  frontTyreW: 0.085, rearTyreW: 0.095, rimR: 0.228,
  frontAxleX: 0.615, rearAxleX: -0.615, forkLength: 0.75, rake: 26 * Math.PI / 180
}
const PALETTE = {
  black: '#0b0b0d', blackSoft: '#17191c', orange: '#ff6a00',
  steel: '#9a9da0', gun: '#1b1c1e', blue: '#1d4fd8', dust: '#b98a5a',
  red: '#a81c1c', white: '#f2f0e4'
}
// Steering-head pivot in model space. Everything that turns with the bars is
// parented under a group at this point (see buildBars below).
const STEER = [0.66, 0.83, 0]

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
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat[0], repeat[1]); t.anisotropy = 8
  return markShared(t)
}

/* ---------- procedural texture library (created once, cached) ---------- */
const Tex = {
  blackSatin() { return cached('black', () => {
    const [c, x] = makeCanvas(512, 512), r = mulberry32(SEED + 1)
    x.fillStyle = PALETTE.black; x.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 9000; i++) { const v = 8 + r() * 14; x.fillStyle = `rgba(${v},${v},${v},.25)`; x.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1) }
    for (let i = 0; i < 160; i++) { x.strokeStyle = `rgba(60,60,62,${.03 + r() * .05})`; x.lineWidth = .5; x.beginPath(); const px = r() * 512, py = r() * 512; x.moveTo(px, py); x.lineTo(px + 8 + r() * 40, py + r() * 3); x.stroke() }
    return canvasTex(c)
  }) },
  orange() { return cached('orange', () => {
    const [c, x] = makeCanvas(256, 256), r = mulberry32(SEED + 2)
    x.fillStyle = PALETTE.orange; x.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 2600; i++) { x.fillStyle = r() > .5 ? 'rgba(255,200,120,.10)' : 'rgba(90,30,0,.12)'; x.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2) }
    return canvasTex(c)
  }) },
  honeycomb(tint) { return cached('hex' + tint, () => {
    const [c, x] = makeCanvas(256, 256), R = 13, h = R * Math.sqrt(3)
    x.clearRect(0, 0, 256, 256)
    const base = tint === 'orange' ? '#c85a12' : '#2a2d30'
    const edge = tint === 'orange' ? '#ff9a3c' : '#6a6e72'
    x.strokeStyle = edge; x.lineWidth = 2.2; x.fillStyle = base
    for (let row = -1; row < 12; row++) for (let col = -1; col < 12; col++) {
      const cx = col * h + (row % 2 ? h / 2 : 0), cy = row * R * 1.5
      x.beginPath()
      for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k, px = cx + Math.cos(a) * R * .88, py = cy + Math.sin(a) * R * .88; k ? x.lineTo(px, py) : x.moveTo(px, py) }
      x.closePath(); x.fill(); x.stroke()
    }
    return canvasTex(c)
  }) },
  perforated() { return cached('perf', () => {
    const [c, x] = makeCanvas(256, 128), r = mulberry32(SEED + 4)
    x.fillStyle = '#c85a12'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#160d06'
    for (let row = 0; row < 8; row++) for (let col = 0; col < 16; col++) {
      const px = col * 16 + (row % 2 ? 8 : 0) + 4, py = row * 16 + 4
      x.beginPath(); x.arc(px, py, 4.5 + r() * .4, 0, 7); x.fill()
    }
    return canvasTex(c)
  }) },
  brushed() { return cached('brush', () => {
    const [c, x] = makeCanvas(512, 256), r = mulberry32(SEED + 5)
    x.fillStyle = PALETTE.steel; x.fillRect(0, 0, 512, 256)
    for (let i = 0; i < 2600; i++) { x.strokeStyle = r() > .5 ? 'rgba(255,255,255,.10)' : 'rgba(30,36,42,.14)'; x.lineWidth = .6; const py = r() * 256; x.beginPath(); x.moveTo(r() * 120, py); x.lineTo(512, py + (r() - .5) * 2); x.stroke() }
    x.strokeStyle = 'rgba(40,46,50,.5)'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 210); x.lineTo(512, 204); x.stroke()
    return canvasTex(c)
  }) },
  tyre() { return cached('tyre', () => {
    const [c, x] = makeCanvas(512, 512), r = mulberry32(SEED + 6)
    x.fillStyle = '#14120f'; x.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 34; i++) {
      const u = i / 34 * 512
      x.fillStyle = i % 2 ? '#1d1a16' : '#24201a'; x.fillRect(u, 0, 8, 512)
      x.fillStyle = 'rgba(185,138,90,.28)'; x.fillRect(u + 8, 0, 2, 512)
    }
    for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(185,138,90,${r() * .22})`; x.fillRect(r() * 512, r() * 512, 1 + r() * 3, 1 + r() * 3) }
    x.font = 'bold 26px sans-serif'; x.fillStyle = 'rgba(190,170,140,.35)'; x.fillText('2.75-18', 20, 60)
    return canvasTex(c, { repeat: [6, 1] })
  }) },
  engine() { return cached('engine', () => {
    const [c, x] = makeCanvas(256, 256), r = mulberry32(SEED + 7)
    x.fillStyle = PALETTE.gun; x.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 18; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.18)'; x.fillRect(0, i * 14, 256, 6) }
    for (let i = 0; i < 1200; i++) { x.fillStyle = `rgba(70,60,45,${r() * .18})`; x.fillRect(r() * 256, r() * 256, 2, 2) }
    return canvasTex(c)
  }) },
  badge(text) { return cached('badge' + text, () => {
    const [c, x] = makeCanvas(256, 96)
    x.fillStyle = '#1b1d20'; x.fillRect(0, 0, 256, 96)
    x.strokeStyle = '#c8ccd0'; x.lineWidth = 3; x.strokeRect(5, 5, 246, 86)
    x.font = 'bold italic 54px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'
    x.fillStyle = '#0a0a0b'; x.fillText(text, 130, 51)
    x.fillStyle = '#d7dadd'; x.fillText(text, 128, 49)
    return canvasTex(c)
  }) },
  plate(text, rear = false) { return cached('plate' + text + rear, () => {
    const [c, x] = makeCanvas(512, 160), r = mulberry32(SEED + 9)
    x.fillStyle = rear ? '#e6c542' : PALETTE.white; x.fillRect(0, 0, 512, 160)
    x.strokeStyle = '#14161a'; x.lineWidth = 6; x.strokeRect(6, 6, 500, 148)
    x.fillStyle = '#101215'; x.font = 'bold 62px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'
    x.fillText(text, 256, 84)
    for (let i = 0; i < 50; i++) { x.fillStyle = `rgba(60,50,40,${r() * .15})`; x.fillRect(r() * 512, r() * 160, 2, 2) }
    return canvasTex(c)
  }) },
  grip() { return cached('grip', () => {
    const [c, x] = makeCanvas(128, 128)
    x.fillStyle = PALETTE.blue; x.fillRect(0, 0, 128, 128)
    x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 5
    for (let i = -128; i < 256; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 128, 128); x.stroke() }
    return canvasTex(c)
  }) },
  glass() { return cached('glass', () => {
    const [c, x] = makeCanvas(128, 128), r = mulberry32(SEED + 14)
    x.fillStyle = '#d7d9cf'; x.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 26; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,.45)' : 'rgba(120,130,135,.35)'; x.beginPath(); x.moveTo(r() * 128, 0); x.lineTo(r() * 128, 128); x.lineTo(r() * 128, 128); x.fill() }
    return canvasTex(c)
  }) }
}

/* ---------- shared materials (one instance for every bike, never disposed) ---------- */
const S = (o) => markShared(new THREE.MeshStandardMaterial(o))
const M = {
  black: S({ map: Tex.blackSatin(), roughness: .48, metalness: .28 }),
  blackSoft: S({ color: PALETTE.blackSoft, roughness: .7, metalness: .12 }),
  accent: S({ map: Tex.orange(), roughness: .28, metalness: .2 }),
  gun: S({ map: Tex.engine(), roughness: .75, metalness: .35 }),
  steel: S({ map: Tex.brushed(), roughness: .5, metalness: .7 }),
  chrome: S({ color: '#bfc5cb', roughness: .2, metalness: .92 }),
  rubber: S({ map: Tex.tyre(), roughness: .95 }),
  leather: S({ color: '#202226', roughness: .96 }),
  glass: S({ map: Tex.glass(), roughness: .12, metalness: .3 }),
  grip: S({ map: Tex.grip(), roughness: .85 }),
  honeyBlack: S({ map: Tex.honeycomb('black'), transparent: true, alphaTest: .4, side: THREE.DoubleSide, roughness: .8 }),
  honeyOrange: S({ map: Tex.honeycomb('orange'), transparent: true, alphaTest: .4, side: THREE.DoubleSide, roughness: .7 }),
  perf: S({ map: Tex.perforated(), side: THREE.DoubleSide, roughness: .7 }),
  heroBadge: S({ map: Tex.badge('Hero'), roughness: .5, metalness: .4 }),
  splendorBadge: S({ map: Tex.badge('Splendor'), roughness: .5, metalness: .4 }),
  frontPlate: S({ map: Tex.plate('GJ 23 AB 4567'), roughness: .7 }),
  rearPlate: S({ map: Tex.plate('GJ 23 AB 4567', true), roughness: .7 }),
  red: S({ color: PALETTE.red, emissive: '#380000', roughness: .3 })
}

/* ---------- small geometry helpers ---------- */
const shadow = (o) => { o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true } }); return o }
function box(p, w, h, d, m, x, y, z, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); p.add(o); return o
}
function cyl(p, rt, rb, h, m, x, y, z, seg = 16, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); p.add(o); return o
}
function sph(p, r, m, x, y, z, sx = 1, sy = 1, sz = 1) {
  const o = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); p.add(o); return o
}
function tube(p, pts, radius, m, seg = 40, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(pts.map(a => new THREE.Vector3(...a)))
  const o = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, radius, radial, false), m); p.add(o); return o
}
function extrude(p, shape, depth, m, x, y, z, bevel = .003) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: !!bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1 })
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o
}
function polygon(pts) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(q => s.lineTo(q[0], q[1])); s.closePath(); return s
}
// Parent a group built in absolute model coordinates under a pivot, preserving
// its world position while making it rotate about the pivot.
function pivotUnder(coords, parent, child) { child.position.set(-coords[0], -coords[1], -coords[2]); parent.add(child); return child }

/* ---------- part builders (model frame: +X forward) ---------- */
function buildFrame(bike, paint) {
  const f = new THREE.Group(); f.name = 'frame'; bike.add(f); const B = M.black
  tube(f, [[-.55,.62,0],[-.3,.74,0],[.12,.78,0],[.42,.82,0],[.62,.86,0]], .018, B)   // backbone
  tube(f, [[.62,.86,0],[.42,.52,0],[.1,.26,0],[-.3,.26,0]], .016, B)                   // down tube
  tube(f, [[.1,.26,0],[-.55,.35,0],[-.62,.52,0]], .014, B)                              // lower cradle
  tube(f, [[-.3,.74,0],[-.7,.72,0],[-.9,.66,0]], .014, B)                               // rear subframe
  cyl(f, .035, .035, .16, B, .66, .83, 0, 14, Math.PI / 2 - DIMS.rake, 0, 0)           // head tube
  for (const s of [-1, 1]) {
    tube(f, [[-.18,.34,s*.09],[-.45,.34,s*.15],[-.615,.35,s*.1]], .012, B, 20)          // swingarm
    box(f, .06, .018, .06, M.blackSoft, -.1, .22, s*.26)                                  // peg bracket
    cyl(f, .018, .018, .1, M.rubber, -.1, .22, s*.29, 10, 0, 0, Math.PI / 2)             // rubber peg
    cyl(f, .011, .011, .07, B, -.1, .24, s*.31, 8, 0, 0, Math.PI / 2)
  }
  return shadow(f)
}
function buildEngine(bike) {
  const e = new THREE.Group(); e.name = 'engine'; bike.add(e)
  const x = -.05, y = .31
  sph(e, .18, M.gun, x, y, 0, 1.05, .85, .95)                                            // crankcase
  for (const s of [-1, 1]) {
    cyl(e, .13, .13, .04, M.gun, x, y, s*.17, 20, Math.PI / 2, 0, 0)
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(.11, .04), M.heroBadge)
    badge.position.set(x, y, s*.192); badge.rotation.y = s > 0 ? 0 : Math.PI; e.add(badge)
  }
  const cy = y + .22
  cyl(e, .085, .085, .2, M.gun, x + .05, cy, 0, 18, 0, 0, -.12)                         // inclined cylinder
  for (let i = 0; i < 9; i++) cyl(e, .105, .105, .009, M.gun, x + .05 + i * .002, cy - .09 + i * .024, 0, 18, 0, 0, -.12) // cooling fins
  cyl(e, .07, .07, .05, M.gun, x + .1, cy + .13, 0, 16, 0, 0, -.12)                     // head
  cyl(e, .015, .015, .07, M.blackSoft, x + .12, cy + .18, 0, 8)                          // plug cap
  tube(e, [[x + .12, cy + .21, 0], [x + .02, cy + .26, .05], [-.28, .45, .06]], .004, M.blackSoft, 16, 5)
  cyl(e, .03, .03, .09, M.gun, -.16, .22, -.14, 12)                                      // carburettor hint
  cyl(e, .012, .012, .16, M.chrome, -.22, .2, .18, 8, 0, 0, .6)                          // kickstart
  return shadow(e)
}
function buildShroud(bike) {
  const g = new THREE.Group(); g.name = 'shroud'; bike.add(g)
  const shape = polygon([[0,0],[.24,0],[.3,.1],[.26,.26],[.04,.23],[-.02,.1]])
  const plate = extrude(g, shape, .004, M.steel, .06, .28, .22); plate.rotation.set(-.12, -.5, .08)
  for (let i = 0; i < 7; i++) box(g, .012, .028, .006, M.accent, .28 - i * .006, .31 + i * .024, .23, 0, -.5, .1) // orange louvres
  for (const [px, py] of [[.07,.3],[.26,.31],[.15,.49]]) cyl(g, .01, .01, .008, M.chrome, px, py, .23, 6, Math.PI / 2, 0, 0)
  return shadow(g)
}
function buildTank(bike, paint) {
  const t = new THREE.Group(); t.name = 'tank'; bike.add(t)
  const pts = []
  for (let i = 0; i <= 10; i++) { const u = i / 10; pts.push(new THREE.Vector2(Math.sin(u * Math.PI) * .21 + .015, (u - .5) * .48)) }
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 22), paint)
  body.rotation.z = Math.PI / 2; body.position.set(.13, .74, 0); body.scale.set(1, 1, .78); t.add(body)
  sph(t, .11, paint, .33, .7, 0, 1.4, .85, 1.5)                                          // front taper
  for (const s of [-1, 1]) {
    const honey = new THREE.Mesh(new THREE.PlaneGeometry(.26, .13), M.honeyBlack)
    honey.position.set(.13, .755, s * .165); honey.rotation.y = s * Math.PI / 2; t.add(honey)
    for (let i = 0; i < 3; i++) box(t, .22, .018, .008, M.accent, .13, .79 - i * .045, s * .174, 0, 0, s * .05) // 3 orange slats
  }
  cyl(t, .04, .042, .02, M.chrome, .13, .94, 0, 16); cyl(t, .036, .036, .012, M.blackSoft, .13, .95, 0, 16)
  return shadow(t)
}
function buildSeat(bike) {
  const g = new THREE.Group(); g.name = 'seat'; bike.add(g)
  sph(g, .27, M.leather, -.28, .79, 0, 1.25, .16, .85)                                    // rider
  sph(g, .22, M.leather, -.62, .83, 0, 1, .18, .9)                                        // pillion (raised)
  tube(g, [[-.78,.83,-.16],[-.95,.88,-.13],[-1.0,.88,0],[-.95,.88,.13],[-.78,.83,.16]], .01, M.chrome)
  return shadow(g)
}
function buildRearEnd(bike) {
  const g = new THREE.Group(); g.name = 'rearEnd'; bike.add(g)
  for (const s of [-1, 1]) {
    cyl(g, .022, .022, .16, M.gun, -.7, .5, s * .16, 12, 0, 0, -.12)                     // shock body
    const helix = []
    for (let i = 0; i <= 90; i++) { const u = i / 90, a = u * Math.PI * 2 * 8; helix.push([-.7 + Math.sin(u * .3) * .02 + Math.cos(a) * .03, .42 + u * .14, s * .16 + Math.sin(a) * .03]) }
    tube(g, helix, .005, M.blackSoft, 90, 5)                                              // coil spring
    cyl(g, .016, .016, .02, M.chrome, -.7, .4, s * .16, 10, Math.PI / 2, 0, 0)
    box(g, .28, .16, .008, M.blackSoft, -.38, .6, s * .18, 0, 0, -.08)                   // side panel
    const honey = new THREE.Mesh(new THREE.PlaneGeometry(.12, .09), M.honeyOrange)
    honey.position.set(-.38, .6, s * .188); honey.rotation.y = s * Math.PI / 2; g.add(honey)
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(.1, .035), M.splendorBadge)
    badge.position.set(-.5, .6, s * .19); badge.rotation.y = s * Math.PI / 2; g.add(badge)
  }
  // short tail, rear plate bracket (left), tail lamp
  cyl(g, .16, .16, .045, M.black, -.88, .68, 0, 20, 0, 0, Math.PI / 2, 0, 1, Math.PI)
  box(g, .012, .16, .012, M.blackSoft, -.98, .6, -.12)
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.2, .075), M.rearPlate); plate.position.set(-1.0, .56, -.12); plate.rotation.y = Math.PI / 2; g.add(plate)
  box(g, .05, .035, .07, M.red, -.98, .72, 0)
  return shadow(g)
}
function buildExhaust(bike) {
  const e = new THREE.Group(); e.name = 'exhaust'; bike.add(e)
  tube(e, [[.1,.3,.04],[.0,.22,.2],[-.2,.18,.23],[-.4,.19,.24]], .026, M.gun, 24)      // header
  const can = cyl(e, .052, .052, .58, M.black, -.68, .21, .25, 20, 0, 0, Math.PI / 2 - .07)
  can.name = 'muffler'
  for (const px of [-.48, -.86]) cyl(e, .056, .056, .012, M.chrome, px, .21, .25, 18, 0, 0, Math.PI / 2)
  for (const px of [-.62, -.77]) {
    const back = new THREE.Mesh(new THREE.PlaneGeometry(.12, .05), M.blackSoft); back.position.set(px, .21, .30); e.add(back)
    const insert = new THREE.Mesh(new THREE.PlaneGeometry(.12, .05), M.perf); insert.position.set(px, .21, .303); e.add(insert) // 2 orange mesh inserts
  }
  cyl(e, .05, .042, .02, M.blackSoft, -.98, .22, .25, 18, 0, 0, Math.PI / 2)
  return shadow(e)
}
function buildChain(bike) {
  const g = new THREE.Group(); g.name = 'chain'; bike.add(g)
  const path = [[-.08,.19,-.07],[-.3,.2,-.07],[-.615,.32,-.07],[-.3,.14,-.07],[-.08,.13,-.07],[-.08,.19,-.07]]
  const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)), true)
  const count = 120, inst = new THREE.InstancedMesh(new THREE.BoxGeometry(.018, .008, .014), M.blackSoft, count)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < count; i++) { const p = curve.getPointAt(i / count), t = curve.getTangentAt(i / count); dummy.position.copy(p); dummy.rotation.set(0, 0, Math.atan2(t.y, t.x)); dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix) }
  inst.castShadow = true; g.add(inst)
  return g
}
// Front assembly (fork, mudguard, aux LED, bars, head mask) — all built in model
// coordinates then parented under `bars` so a single rotation steers everything.
function buildBars(bike, headMat) {
  const bars = new THREE.Group(); bars.name = 'bars'; bars.position.set(...STEER); bike.add(bars)
  const fe = new THREE.Group(); fe.name = 'frontAssembly'; pivotUnder(STEER, bars, fe)
  const ax = DIMS.frontAxleX, ay = DIMS.frontTyreR, topY = ay + DIMS.forkLength

  // telescopic fork: upper tubes, lower chrome sliders, caps and triple clamp
  for (const s of [-1, 1]) {
    cyl(fe, .018, .018, .46, M.blackSoft, ax + .09, ay + .25, s * .105, 14, 0, 0, DIMS.rake)
    cyl(fe, .014, .014, .3, M.chrome, ax, ay + .04, s * .105, 14, 0, 0, DIMS.rake)
    cyl(fe, .022, .022, .02, M.black, ax + .16, topY - .02, s * .105, 14, 0, 0, DIMS.rake)
  }
  cyl(fe, .028, .028, .05, M.black, ax + .16, topY, 0, 16, Math.PI / 2, 0, 0)
  // mudguard hugging the front tyre
  const mud = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, .12, 24, 1, true, -Math.PI * .72, Math.PI * 1.44), M.black)
  mud.rotation.x = Math.PI / 2; mud.position.set(ax, ay + .02, 0); fe.add(mud)
  // auxiliary round LED clamped to the right fork leg
  cyl(fe, .032, .032, .04, M.blackSoft, ax + .06, ay + .42, .16, 18, Math.PI / 2, 0, 0)
  cyl(fe, .027, .027, .006, M.glass, ax + .06, ay + .42, .185, 18, Math.PI / 2, 0, 0)

  // wide flat handlebar, blue grips, brake lever, switch cubes, indicators
  cyl(fe, .014, .014, .68, M.black, ax + .18, topY + .04, 0, 12, 0, 0, Math.PI / 2)
  for (const s of [-1, 1]) {
    cyl(fe, .019, .019, .1, M.grip, ax + .18, topY + .04, s * .3, 12, 0, 0, Math.PI / 2)
    if (s > 0) box(fe, .012, .012, .1, M.chrome, ax + .2, topY + .015, s * .25)
    cyl(fe, .016, .016, .025, M.blackSoft, ax + .18, topY + .05, s * .21, 12, 0, 0, Math.PI / 2)
    cyl(fe, .016, .016, .01, M.accent, ax + .19, topY + .06, s * .28, 12, Math.PI / 2, 0, 0) // small indicator
  }

  // angular faceted headlight mask with headlamp, orange indicator and front plate
  const x = .9, y = .87
  const mask = extrude(fe, polygon([[-.18,-.17],[.18,-.17],[.22,.03],[.12,.19],[-.12,.19],[-.22,.03]]), .06, M.black, x, y, -.03)
  mask.rotation.y = Math.PI / 2
  box(fe, .012, .19, .2, M.black, x + .05, y, 0, 0, -.1, 0)
  const headMesh = cyl(fe, .072, .072, .01, headMat, x + .075, y + .01, 0, 20, 0, 0, Math.PI / 2)
  headMesh.name = 'headMesh'
  cyl(fe, .019, .019, .01, M.accent, x + .08, y - .04, .17, 14, 0, 0, Math.PI / 2)
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.21, .08), M.frontPlate); plate.position.set(x + .055, y + .22, 0); plate.rotation.y = Math.PI / 2; fe.add(plate)
  box(fe, .015, .09, .012, M.blackSoft, x + .02, y + .18, -.08); box(fe, .015, .09, .012, M.blackSoft, x + .02, y + .18, .08)
  cyl(fe, .045, .045, .012, M.blackSoft, x - .12, y + .13, 0, 16, Math.PI / 2, 0, 0)    // tiny speedo dial
  return { bars, headMesh }
}
function buildWheel(front, lean) {
  const g = new THREE.Group(); g.name = front ? 'wheelFront' : 'wheelRear'
  const R = front ? DIMS.frontTyreR : DIMS.rearTyreR, W = front ? DIMS.frontTyreW : DIMS.rearTyreW
  g.position.set(front ? DIMS.frontAxleX : DIMS.rearAxleX, R, 0)
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(R - .045, .045, 16, 40), M.rubber)
  tyre.scale.set(1, 1, W / .09); g.add(tyre)
  g.add(new THREE.Mesh(new THREE.TorusGeometry(DIMS.rimR, .012, 8, 32), M.blackSoft))
  if (front) {
    for (let i = 0; i < 5; i++) {                                                           // orange 5-spoke alloy
      const a = i / 5 * Math.PI * 2
      const spoke = extrude(g, polygon([[-.035,-.06],[.035,-.06],[.055,.19],[-.055,.19]]), .026, M.accent, 0, 0, -.013)
      spoke.rotation.z = a - Math.PI / 2
    }
    cyl(g, .072, .072, .075, M.accent, 0, 0, 0, 20, Math.PI / 2, 0, 0)
    cyl(g, .03, .03, .09, M.chrome, 0, 0, 0, 12, Math.PI / 2, 0, 0)
    cyl(g, .09, .09, .008, M.chrome, 0, 0, .045, 20, Math.PI / 2, 0, 0)
  } else {
    for (let i = 0; i < 12; i++) {                                                          // thin orange spokes
      const a = i / 12 * Math.PI * 2
      cyl(g, .004, .004, DIMS.rimR * 1.7, M.accent, Math.cos(a) * .05, Math.sin(a) * .05, 0, 6, 0, 0, -a)
    }
    cyl(g, .075, .075, .07, M.gun, 0, 0, 0, 18, Math.PI / 2, 0, 0)
    cyl(g, .06, .06, .008, M.steel, 0, 0, -.075, 18, Math.PI / 2, 0, 0)                   // rear sprocket
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; cyl(g, .004, .004, .012, M.chrome, Math.cos(a) * .058, Math.sin(a) * .058, -.08, 6, Math.PI / 2, 0, 0) }
  }
  cyl(g, .012, .012, .13, M.chrome, 0, 0, 0, 10, Math.PI / 2, 0, 0)
  cyl(g, .018, .018, .02, M.chrome, 0, 0, front ? .075 : -.075, 8, Math.PI / 2, 0, 0)
  g.userData.staticWheel = true                                                            // Scooter hides these; physics wheels spin instead
  lean.add(g)
  return shadow(g)
}
function buildStand(lean) {
  // Built in the down pose; pre-rotated -0.85 so Scooter's parked value (+0.85)
  // cancels it and the stand reads as down, then folds away while riding.
  const stand = new THREE.Group(); stand.name = 'stand'
  const mount = [-.2, .24, .15]; stand.position.set(...mount); lean.add(stand)
  const visual = new THREE.Group(); visual.rotation.z = -0.85; stand.add(visual)
  tube(visual, [[0,0,0],[-.1,-.23,.1],[-.08,-.235,.1]], .011, M.blackSoft, 12)
  box(visual, .05, .012, .03, M.rubber, -.08, -.235, .1)
  return shadow(stand)
}
function buildKey(bars) {
  const key = new THREE.Group(); key.name = 'keyIgnition'
  key.position.set(.79, 1.1, .18); bars.parent.add(key)                                    // sits on the bars in model space, not the steering pivot
  box(key, .011, .006, .028, M.accent, 0, 0, 0)
  box(key, .006, .004, .016, M.chrome, 0, .002, .02)
  return key
}
function buildDetails(bike) {
  const g = new THREE.Group(); g.name = 'details'; bike.add(g)
  tube(g, [[.78,.95,.05],[.7,.7,.08],[.62,.58,.12],[.35,.6,.16]], .0035, M.blackSoft, 26, 5) // throttle cable
  tube(g, [[.78,.94,-.05],[.6,.7,-.08],[.2,.55,-.12],[-.05,.4,-.14]], .0035, M.blackSoft, 26, 5) // brake cable
  box(g, .02, .05, .04, M.red, -.98, .5, -.16)
  for (const px of [-.55, -.72]) cyl(g, .012, .012, .016, M.chrome, px, .29, .1, 8, Math.PI / 2, 0, 0)
  return shadow(g)
}

/* ---------- assembly ---------- */
export function buildSplendor(color = '#1c1e22', riding = false) {
  // Per-bike paint (so parked bikes can be tinted) and per-bike headlamp (its
  // emissive is toggled independently by Scooter). Both are disposed with the bike.
  const paint = new THREE.MeshStandardMaterial({ map: Tex.blackSatin(), color: new THREE.Color(color), roughness: .42, metalness: .3 })
  // emissive colour is warm white; Scooter drives emissiveIntensity 0 <-> 2.
  const headMat = new THREE.MeshStandardMaterial({ map: Tex.glass(), emissive: new THREE.Color('#fff0c8'), emissiveIntensity: 0, roughness: .12, metalness: .3 })

  const root = new THREE.Group(); root.name = 'bike'
  const orient = new THREE.Group(); orient.rotation.y = -Math.PI / 2; root.add(orient)     // model +X -> game +Z
  const lean = new THREE.Group(); lean.name = 'lean'; orient.add(lean)

  buildFrame(lean, paint); buildEngine(lean); buildShroud(lean); buildTank(lean, paint)
  buildSeat(lean); buildRearEnd(lean); buildExhaust(lean); buildChain(lean); buildDetails(lean)
  const { bars, headMesh } = buildBars(lean, headMat)
  const wheelF = buildWheel(true, lean), wheelR = buildWheel(false, lean)
  const stand = buildStand(lean)
  const keyIgnition = buildKey(bars)
  if (!riding) { lean.rotation.z = 0.13; lean.position.x = 0.07 }                          // parked: resting on the stand

  root.userData.lean = lean
  root.userData.bars = bars
  root.userData.headMesh = headMesh
  root.userData.wheelF = wheelF
  root.userData.wheelR = wheelR
  root.userData.stand = stand
  root.userData.keyIgnition = keyIgnition
  return root
}

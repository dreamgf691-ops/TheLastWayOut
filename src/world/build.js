// Level base class + building / prop kit
import * as THREE from 'three'
import { withPBR } from './pbr.js'
import * as CANNON from 'cannon-es'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { tex, worldUV } from './textures.js'
import { Walk } from './walk.js'
import { R } from '../core/util.js'
import { assets } from './assets.js'
import { disposeResource, disposeTree } from '../core/resources.js'
import { track, untrack } from '../core/lights.js'

const S = (o) => withPBR(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o }))
// scale a box's UVs to world metres so photo textures keep their real-world size
function boxUV(geo, w, h, d, m) {
  const uv = geo.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / m, uv.getY(k) * dims[f][1] / m) }
  uv.needsUpdate = true; return geo
}
export const bx = (p, w, h, d, mat, x, y, z, ry = 0) => { const wu = worldUV(mat), geo = new THREE.BoxGeometry(w, h, d); if (wu) boxUV(geo, w, h, d, wu); const m = new THREE.Mesh(geo, mat); m.position.set(x, y + h / 2, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; p.add(m); return m }
export const cyl = (p, rt, rb, h, mat, x, y, z, seg = 14) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y + h / 2, z); m.castShadow = true; m.receiveShadow = true; p.add(m); return m }
export const sph = (p, r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; p.add(m); return m }

export class Level {
  constructor(G, name) {
    this.G = G; this.name = name; this.group = new THREE.Group(); this.walk = new Walk(); this.updaters = []; this.bodies = []; this.flick = []; this.puddles = []
    this.ripples = []; this.spawn = { x: 0, z: 0, yaw: 0 }; this.lights = []; this.swayers = []; this.pods = []; this.t = 0; this.doors = []; this.cams = []; this.disposers = []; this.refs = {}; this.doorHouses = []
    // Resources this level created and owns (cloned textures/materials). Shared
    // cached resources are never registered here.
    this.owned = []
  }
  add(o) { this.group.add(o); return o }
  own(r) { this.owned.push(r); return r }
  update(dt) { this.t += dt; for (const u of this.updaters) u(dt, this.t); for (const f of this.flick) { const k = f.base * (0.78 + 0.22 * Math.sin(this.t * f.sp + f.ph) + 0.1 * Math.sin(this.t * f.sp * 2.3 + f.ph * 2)); f.light.intensity = k * (f.mul ? f.mul() : 1); if (f.glow) f.glow.material.opacity = 0.5 * (k / f.base) * (f.mul ? f.mul() : 1) } }
  solid(x0, z0, x1, z1, h = 3) {
    this.walk.box(x0, z0, x1, z1)
    const g = this.G.groups || { GROUND: 1, STATIC: 2, VEHICLE: 4, PROP: 8 }
    const b = new CANNON.Body({ mass: 0, material: this.G.mat.ground, collisionFilterGroup: g.STATIC, collisionFilterMask: g.VEHICLE | g.PROP | g.GROUND })
    b.addShape(new CANNON.Box(new CANNON.Vec3(Math.abs(x1 - x0) / 2, h / 2, Math.abs(z1 - z0) / 2))); b.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2)
    this.G.world.addBody(b); this.bodies.push(b); return b
  }
  dynamic(mesh, shape, mass, x, y, z, mat) {
    const g = this.G.groups || { GROUND: 1, STATIC: 2, VEHICLE: 4, PROP: 8 }
    const b = new CANNON.Body({ mass, material: mat || this.G.mat.prop, linearDamping: 0.15, angularDamping: 0.35, collisionFilterGroup: g.PROP, collisionFilterMask: g.VEHICLE | g.STATIC | g.GROUND })
    b.addShape(shape); b.position.set(x, y, z); this.G.world.addBody(b); this.bodies.push(b)
    mesh.position.set(x, y, z); this.group.add(mesh); this.updaters.push(() => { mesh.position.copy(b.position); mesh.quaternion.copy(b.quaternion) }); return b
  }
  ground(w, d, texKey, rep = 1, cx = 0, cz = 0, color = 0xffffff) {
    const t = tex[texKey]().clone(); t.needsUpdate = true; t.repeat.set(w / rep, d / rep); this.own(t)
    const seg = this.heightAt ? Math.min(80, Math.max(12, Math.floor(Math.max(w, d) / 6))) : 1
    const geo = new THREE.PlaneGeometry(w, d, seg, seg)
    if (this.heightAt) {
      // the plane is rotated -90° about X: local (x,y) -> world (cx+x, cz-y),
      // and local z becomes world height.
      const p = geo.attributes.position
      for (let i = 0; i < p.count; i++) p.setZ(i, this.heightAt(cx + p.getX(i), cz - p.getY(i)))
      p.needsUpdate = true; geo.computeVertexNormals()
    }
    const m = new THREE.Mesh(geo, S({ map: t, color })); m.rotation.x = -Math.PI / 2; m.position.set(cx, 0, cz); m.receiveShadow = true; this.group.add(m); return m
  }
  ribbon(pts, w, texKey = 'mud', rep = 4, y = 0.012, color = 0xffffff, wobble = true) {
    const P = pts.map(p => (Array.isArray(p) ? { x: p[0], z: p[1] } : p)), pos = [], uv = [], idx = []; let acc = 0
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l
      if (i > 0) acc += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z)
      const nx = -dz, nz = dx, wob = wobble ? 0.75 + 0.25 * Math.sin(i * 1.7) : 1, ww = typeof w === 'function' ? w(i, acc) : w
      const hA = this.heightAt ? this.heightAt(P[i].x + nx * ww * wob, P[i].z + nz * ww * wob) : 0
      const hB = this.heightAt ? this.heightAt(P[i].x - nx * ww * wob, P[i].z - nz * ww * wob) : 0
      pos.push(P[i].x + nx * ww * wob, hA + y, P[i].z + nz * ww * wob, P[i].x - nx * ww * wob, hB + y, P[i].z - nz * ww * wob); uv.push(0, acc / rep, 1, acc / rep)
      if (i < P.length - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
    // `color` may be a function (i, distanceAlong) -> hex: the surface then blends smoothly along
    // the ribbon (dry dirt -> wet mud) through vertex colours instead of a hard material swap.
    const tint = typeof color === 'function'
    if (tint) {
      const col = [], c = new THREE.Color(); let a2 = 0
      for (let i = 0; i < P.length; i++) { if (i > 0) a2 += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); c.set(color(i, a2)); col.push(c.r, c.g, c.b, c.r, c.g, c.b) }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    }
    const t = tex[texKey]().clone(); t.needsUpdate = true; this.own(t); const m = new THREE.Mesh(g, S({ map: t, color: tint ? 0xffffff : color, vertexColors: tint, side: THREE.DoubleSide })); m.receiveShadow = true; this.group.add(m); return m
  }
  puddle(x, z, r) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 18), new THREE.MeshStandardMaterial({ color: '#1b2430', roughness: 0.04, metalness: 0.85, transparent: true, opacity: 0.8 })); m.rotation.x = -Math.PI / 2; m.position.set(x, (this.groundY ? this.groundY(x, z) : 0) + 0.02, z); m.scale.y = 0.7; m.rotation.z = R.range(0, 3); this.group.add(m); this.puddles.push({ x, z, r }); return m
  }
  lantern(x, y, z, o = {}) {
    const g = new THREE.Group(); g.position.set(x, y, z)
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 10), new THREE.MeshBasicMaterial({ color: '#ffd08a' })); g.add(glass)
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.07, 10), S({ color: '#222', metalness: 0.6 })); top.position.y = 0.12; g.add(top)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10), S({ color: '#222', metalness: 0.6 })); base.position.y = -0.1; g.add(base)
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow(), color: o.color || '#ff9a3c', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: true })); glow.scale.setScalar(o.glow || 1.8); g.add(glow)
    this.group.add(g)
    if (o.light !== false) { const L = new THREE.PointLight(o.color || '#ff9a3c', 0, o.dist || 11, 1.6); L.position.set(x, y + 0.05, z); this.group.add(L); track(L, { radius: o.dist || 11, owner: this }); this.flick.push({ light: L, base: o.int || 7, sp: R.range(6, 11), ph: R.range(0, 6), glow, mul: o.mul }); this.lights.push(L) }
    return g
  }
  // Place this level somewhere else in the world (used by streaming: the next
  // chapter's entrance is moved to the current chapter's exit). Visuals live in
  // group, collision in walk/bodies, and coordinate-taking helpers are wrapped
  // so they keep seeing their original local coordinates.
  // Move and TURN the level so its entrance sits at (x,z) facing `yaw`.
  // This is what lets the next chapter's trail continue in the direction the
  // player is already walking instead of snapping to a new heading.
  place(x, z, yaw) {
    const sy = this.spawn.yaw || 0
    const ry = (yaw === undefined ? sy : yaw) - sy
    const c = Math.cos(ry), s = Math.sin(ry)
    const rot = (lx, lz) => ({ x: lx * c + lz * s, z: -lx * s + lz * c })
    const rs = rot(this.spawn.x, this.spawn.z)
    const dx = x - rs.x, dz = z - rs.z
    this.group.rotation.y += ry; this.group.position.x += dx; this.group.position.z += dz
    // Forest levels share the same point OBJECTS between trails, core arrays,
    // entryPts and walk corridors. Track points (not just arrays) so a streamed
    // level's coordinates are not shifted twice.
    const seenArr = new Set(), seenPts = new WeakSet()
    const apply = (p) => {
      if (!p) return
      if (Array.isArray(p)) {
        if (typeof p[0] !== 'number') return
        if (seenArr.has(p)) return
        seenArr.add(p)
        if (p.length === 2) { const r = rot(p[0], p[1]); p[0] = r.x + dx; p[1] = r.z + dz }
        else { const r = rot(p[0], p[2]); p[0] = r.x + dx; p[2] = r.z + dz }
      } else if (typeof p === 'object' && typeof p.x === 'number' && typeof p.z === 'number') {
        if (seenPts.has(p)) return
        seenPts.add(p)
        const r = rot(p.x, p.z); p.x = r.x + dx; p.z = r.z + dz
      }
    }
    const seen = new Set() // shared point arrays must be transformed only once
    for (const co of this.walk.corr) { seen.add(co.pts); for (const p of co.pts) apply(p) }
    for (const d of this.walk.discs) apply(d)
    for (const d of this.walk.circles) apply(d)
    const rect = (r) => {
      const cs = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]].map(([a, b]) => { const q = rot(a, b); return { x: q.x + dx, z: q.z + dz } })
      r.x0 = Math.min(...cs.map(k => k.x)); r.x1 = Math.max(...cs.map(k => k.x))
      r.z0 = Math.min(...cs.map(k => k.z)); r.z1 = Math.max(...cs.map(k => k.z))
    }
    for (const r of this.walk.rects) rect(r)
    for (const r of this.walk.boxes) rect(r)
    if (this.walk.bound) rect(this.walk.bound)
    const yawQ = new CANNON.Quaternion(); yawQ.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), ry)
    for (const b of this.bodies) {
      const q = rot(b.position.x, b.position.z); b.position.x = q.x + dx; b.position.z = q.z + dz
      b.quaternion.copy(yawQ.mult(b.quaternion))
      if (b.previousPosition) { const p = rot(b.previousPosition.x, b.previousPosition.z); b.previousPosition.x = p.x + dx; b.previousPosition.z = p.z + dz }
      if (b.interpolatedPosition) { const p = rot(b.interpolatedPosition.x, b.interpolatedPosition.z); b.interpolatedPosition.x = p.x + dx; b.interpolatedPosition.z = p.z + dz }
    }
    // Helpers receive world coordinates: undo rotation and translation first.
    const inv = (wx, wz) => { const lx = wx - dx, lz = wz - dz; return { x: lx * c - lz * s, z: lx * s + lz * c } }
    for (const k of ['groundY', 'heightAt', 'surface', 'isIndoors']) {
      const f = this[k]
      if (typeof f === 'function') this[k] = (wx, wz, ...rest) => { const p = inv(wx, wz); return f(p.x, p.z, ...rest) }
    }
    apply(this.spawn)
    // Forest levels put the SAME point arrays in trails[].pts and core[].
    // Transform each array only once, or streamed levels shift twice and their
    // surface / minimap / trail coordinates end up far from the actual meshes.
    const points = (v) => {
      if (!v || seen.has(v)) return
      seen.add(v)
      if (Array.isArray(v)) for (const p of v) apply(p)
      else apply(v)
    }
    for (const t of this.trails || []) points(t.pts)
    if (Array.isArray(this.core)) for (const poly of this.core) points(poly)
    points(this.pts); points(this.entryPts)
    if (this.rideCorr) points(this.rideCorr.pts)
    apply(this.roam); apply(this.pit); apply(this.noPit)
    if (Array.isArray(this.pits)) for (const p of this.pits) apply(p)
    apply(this.house)
    if (Array.isArray(this.doorHouses)) for (const h of this.doorHouses) apply(h)
    // House helpers close over the BUILD-time frame: local(), inside() and doorWorld went stale
    // once the level was moved (the mother and chacha spawned ~350 m from the home they live in).
    // Re-express them through this level's placement (identity when never placed).
    const fixHouse = (h) => {
      if (!h || h._framed) return
      h._framed = true
      const local0 = h.local, b0 = h.bounds && { x0: h.bounds.x0, x1: h.bounds.x1, z0: h.bounds.z0, z1: h.bounds.z1 }
      if (local0) h.local = (lx, ly, lz) => { const q = local0(lx, ly, lz), w = this.toWorld(q.x, q.z); return new THREE.Vector3(w.x, ly, w.z) }
      if (b0) h.inside = (px, pz) => { const l = this.toLocal(px, pz); return l.x > b0.x0 && l.x < b0.x1 && l.z > b0.z0 && l.z < b0.z1 }
      if (h.doorWorld) apply(h.doorWorld)
    }
    fixHouse(this.house)
    if (Array.isArray(this.doorHouses)) for (const h of this.doorHouses) fixHouse(h)
    for (const v of Object.values(this.refs || {})) { if (Array.isArray(v)) points(v); else apply(v) }
    if (yaw !== undefined) this.spawn.yaw = yaw
    this.placed = { x, z, yaw: this.spawn.yaw, ry, dx, dz }
    return this
  }
  // Story code authors positions in the level's OWN frame (e.g. "the bamboo at 5.6, 46").
  // A streamed level is moved/rotated by place(), so those literals must be mapped into
  // world space or goals, spawns and interactions land far from the level (measured: the
  // camp's (4,10) gate was 1100 m from the rider after the road -> camp handoff).
  // Identity for levels that were hard-loaded (never placed).
  toWorld(lx, lz) {
    const pl = this.placed; if (!pl) return { x: lx, z: lz }
    const c = Math.cos(pl.ry), s = Math.sin(pl.ry)
    return { x: lx * c + lz * s + pl.dx, z: -lx * s + lz * c + pl.dz }
  }
  // Inverse of toWorld(): world -> this level's own frame.
  toLocal(wx, wz) {
    const pl = this.placed; if (!pl) return { x: wx, z: wz }
    const c = Math.cos(pl.ry), s = Math.sin(pl.ry), lx = wx - pl.dx, lz = wz - pl.dz
    return { x: lx * c - lz * s, z: lx * s + lz * c }
  }
  yawToWorld(yaw) { return yaw + (this.placed ? this.placed.ry : 0) }
  translate(dx, dz) { return this.place(this.spawn.x + dx, this.spawn.z + dz) }
  dispose() {
    if (this._disposed) return
    this._disposed = true
    ;(this.disposers || []).forEach(f => { try { f() } catch (e) {} }); this.disposers = []
    for (const b of this.bodies) this.G.world.removeBody(b); this.bodies = []
    // Originals removed by mergeStaticMeshes are no longer in the group but are
    // still owned by this level; dispose them here, after all other resources.
    const orphans = []
    this.group.traverse(o => { const l = o.userData && o.userData._mergedOriginals; if (l) for (const m of l) orphans.push(m) })
    disposeTree(this.group)
    for (const m of orphans) disposeTree(m)
    for (const r of this.owned) disposeResource(r); this.owned = []
    this.updaters.length = 0; this.flick.length = 0; this.lights.length = 0
    this.swayers.length = 0; this.pods.length = 0; this.doors.length = 0; this.cams.length = 0
    this.refs = {}
    this.group.traverse(o => { if (o.isLight) untrack(o) })
    this.G.scene.remove(this.group)
    this.group.clear()
  }
}

// Static props are built from many tiny sibling meshes (a house is ~20 boxes).
// Collapse siblings that share a material into one geometry — this is the
// single biggest draw-call saving on the road/town levels. Animated parts,
// instanced meshes, transparent surfaces and story-referenced meshes are left
// alone.
export function mergeStaticMeshes(root, refs = []) {
  const skip = new Set()
  for (const v of refs) {
    if (Array.isArray(v)) v.forEach(x => { if (x && x.isMesh) skip.add(x) })
    else if (v && v.isMesh) skip.add(v)
  }
  const parents = []
  root.traverse(o => { if (o.children && o.children.length) parents.push(o) })
  for (const parent of parents) {
    const groups = new Map()
    for (const m of parent.children) {
      if (!m.isMesh || m.isInstancedMesh || !m.visible || !m.geometry || !m.material) continue
      if (Array.isArray(m.material) || m.material.transparent || skip.has(m)) continue
      if (Object.keys(m.userData || {}).length) continue
      let list = groups.get(m.material)
      if (!list) groups.set(m.material, list = [])
      list.push(m)
    }
    for (const list of groups.values()) {
      if (list.length < 2) continue
      const parts = []
      for (const m of list) {
        m.updateMatrix()
        const g = m.geometry.clone(); g.applyMatrix4(m.matrix); parts.push(g)
      }
      const geo = mergeGeometries(parts, false)
      parts.forEach(g => g.dispose())
      if (!geo) continue
      const merged = new THREE.Mesh(geo, list[0].material)
      merged.castShadow = list.some(m => m.castShadow)
      merged.receiveShadow = list.some(m => m.receiveShadow)
      parent.add(merged)
      // Removed originals are still owned by this level, even though they are
      // no longer in the hierarchy. Keep them for Level.dispose() instead of
      // dropping the reference (which leaked their geometries).
      const retired = root.userData._mergedOriginals || (root.userData._mergedOriginals = [])
      for (const m of list) { parent.remove(m); retired.push(m) }
    }
  }
}

// ---------- houses ----------
const rotPt = (r, cx, cz, lx, lz) => [cx + lx * Math.cos(r) + lz * Math.sin(r), cz - lx * Math.sin(r) + lz * Math.cos(r)]
export function buildHouse(L, o) {
  const { x, z, w, d, h = 2.9, rot = 0, wall = 'plaster', col = '#d8c9a8', roof = 'tile', floor = 'earth', windows = [], doorX = 0, doorW = 1.1, light = null, interior = true, name = '', closedDoor = true, frame } = o
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; L.add(g)
  const t = 0.22
  const wm = wall === 'mud' ? S({ map: tex.mudwall() }) : wall === 'brick' ? S({ map: tex.brick() }) : S({ map: tex.plaster(col) })
  const rects = []
  const seg = (lx0, lz0, lx1, lz1, hh = h, y0 = 0) => { const ww = Math.abs(lx1 - lx0), dd = Math.abs(lz1 - lz0); const m = bx(g, ww, hh, dd, wm, (lx0 + lx1) / 2, y0, (lz0 + lz1) / 2); if (y0 === 0) { const a = rotPt(rot, x, z, lx0, lz0), b = rotPt(rot, x, z, lx1, lz1); rects.push([a[0], a[1], b[0], b[1]]) } return m }
  seg(-w / 2 - t, -d / 2 - t, w / 2 + t, -d / 2) // back
  seg(-w / 2 - t, -d / 2, -w / 2, d / 2); seg(w / 2, -d / 2, w / 2 + t, d / 2)
  const dl = doorX - doorW / 2, dr = doorX + doorW / 2
  seg(-w / 2 - t, d / 2, dl, d / 2 + t); seg(dr, d / 2, w / 2 + t, d / 2 + t)
  bx(g, doorW, h - 2.15, t, wm, doorX, 2.15, d / 2 + t / 2)  // lintel
  for (const r of rects) L.solid(r[0], r[1], r[2], r[3], h)
  // door leaf
  const hinge = new THREE.Group(); hinge.position.set(dl, 0, d / 2 + t / 2); g.add(hinge)
  const leafMat = S({ map: tex.wood('#4a3524') })
  const leaf = bx(hinge, doorW - 0.04, 2.1, 0.06, leafMat, (doorW - 0.04) / 2, 0, 0); hinge.userData.open = 0
  sph(hinge, 0.026, leafMat, doorW - 0.16, 1.02, 0.055) // door handle shares the leaf material -> no extra draw call
  const dc = rotPt(rot, x, z, doorX, d / 2 + t / 2); const dh = doorW / 2
  const doorBox = { x0: dc[0] - (Math.abs(Math.cos(rot)) > 0.5 ? dh : 0.12), x1: dc[0] + (Math.abs(Math.cos(rot)) > 0.5 ? dh : 0.12), z0: dc[1] - (Math.abs(Math.cos(rot)) > 0.5 ? 0.12 : dh), z1: dc[1] + (Math.abs(Math.cos(rot)) > 0.5 ? 0.12 : dh) }
  const house = { group: g, hinge, w, d, x, z, rot, doorX, doorOpen: false, name, doorWorld: new THREE.Vector3(...[dc[0], 1.2, dc[1]]), light: [] }
  house.setDoor = (open, instant = false) => { house.doorOpen = open; const i = L.walk.boxes.indexOf(doorBox); if (open && i >= 0) L.walk.boxes.splice(i, 1); if (!open && i < 0) L.walk.boxes.push(doorBox); if (instant) hinge.rotation.y = open ? -1.7 : 0 }
  house.setDoor(!closedDoor, true)
  L.updaters.push((dt) => { const tgt = house.doorOpen ? -1.7 : 0; hinge.rotation.y += (tgt - hinge.rotation.y) * Math.min(1, dt * 3.5) })
  // floor + ceiling
  const ft = floor === 'tile' ? tex.tileFloor() : floor === 'cement' ? tex.cement() : tex.earthFloor(); const f2 = ft.clone(); f2.needsUpdate = true; f2.repeat.set(w / 2.2, d / 2.2); L.own(f2)
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(w, d), S({ map: f2 })); fl.rotation.x = -Math.PI / 2; fl.position.y = 0.015; fl.receiveShadow = true; g.add(fl)
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(w, d), S({ color: '#6a5a48', side: THREE.DoubleSide })); ce.rotation.x = Math.PI / 2; ce.position.y = h; g.add(ce)
  if (interior) {
    // Small interior fittings so the house feels lived in, not an empty box.
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(2.4, w * 0.4), Math.min(1.4, d * 0.3)), S({ map: tex.cloth('#8a3a2e', '#d8b060', 'stripe'), roughness: 1 }))
    rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.018, 0); g.add(rug)
    bx(g, 0.7, 0.06, 0.24, wm, -w / 2 + 0.45, 1.7, 0.2) // a wall shelf
    for (const s of [-1, 1]) bx(g, 0.02, 0.12, 0.02, wm, -w / 2 + 0.18 + s * 0.22, 1.66, 0.2)
    bx(g, w * 0.8, 0.05, 0.05, S({ color: '#4a3826' }), 0, h - 0.35, -d / 2 + 0.4) // curtain rod
  }
  // roof
  const rm = roof === 'tin' ? S({ map: tex.tin(), side: THREE.DoubleSide }) : roof === 'thatch' ? S({ map: tex.thatch(), side: THREE.DoubleSide }) : roof === 'flat' ? S({ map: tex.cement() }) : S({ map: tex.tile(), side: THREE.DoubleSide })
  if (roof === 'flat') { bx(g, w + 0.5, 0.2, d + 0.5, rm, 0, h, 0); bx(g, w + 0.5, 0.5, 0.1, rm, 0, h + 0.2, d / 2 + 0.2); bx(g, w + 0.5, 0.5, 0.1, rm, 0, h + 0.2, -d / 2 - 0.2); bx(g, 0.1, 0.5, d + 0.5, rm, w / 2 + 0.2, h + 0.2, 0); bx(g, 0.1, 0.5, d + 0.5, rm, -w / 2 - 0.2, h + 0.2, 0) }
  else {
    const sl = roof === 'tin' ? 0.22 : 0.5, rise = Math.tan(sl) * (d / 2 + 0.5), len = (d / 2 + 0.6) / Math.cos(sl)
    for (const s of [-1, 1]) { const rg = new THREE.BoxGeometry(w + 0.9, 0.08, len); if (worldUV(rm)) boxUV(rg, w + 0.9, 0.08, len, worldUV(rm)); const m = new THREE.Mesh(rg, rm); m.position.set(0, h + rise / 2 + 0.05, s * (d / 4 + 0.25)); m.rotation.x = s * sl; m.castShadow = true; g.add(m) }
    bx(g, w + 0.95, 0.1, 0.14, rm, 0, h + rise + 0.04, 0) // ridge cap along the apex
    const shp = new THREE.Shape(); shp.moveTo(-d / 2 - 0.1, 0); shp.lineTo(d / 2 + 0.1, 0); shp.lineTo(0, rise); shp.closePath()
    for (const s of [-1, 1]) { const gm = new THREE.Mesh(new THREE.ShapeGeometry(shp), wm); gm.position.set(s * (w / 2 + 0.1), h, 0); gm.rotation.y = s * Math.PI / 2; g.add(gm) }
  }
  // windows
  for (const wd of windows) {
    const side = wd.side || 's', ww = wd.w || 0.8, hh = wd.h || 0.9, y = wd.y || 1.1, px = wd.x || 0
    const pos = side === 's' ? [px, y, d / 2 + t + 0.012, 0] : side === 'n' ? [px, y, -d / 2 - t - 0.012, Math.PI] : side === 'e' ? [w / 2 + t + 0.012, y, px, Math.PI / 2] : [-w / 2 - t - 0.012, y, px, -Math.PI / 2]
    // Lit windows get a soft emissive glow instead of a flat unlit rectangle;
    // dark ones keep a slight glass sheen so they still catch the lighting.
    const lit = !!wd.lit, base = wd.color || (lit ? '#d9a050' : '#080c12')
    const paneMat = new THREE.MeshStandardMaterial({
      color: base, roughness: 0.25, metalness: 0.1, side: THREE.DoubleSide,
      emissive: new THREE.Color(lit ? base : '#000000').multiplyScalar(lit ? 0.55 : 1)
    })
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, hh), paneMat); pane.position.set(pos[0], pos[1], pos[2]); pane.rotation.y = pos[3]; g.add(pane)
    const fr = bx(g, ww + 0.1, 0.05, 0.05, S({ color: '#3a2a1c' }), pos[0], pos[1] + hh / 2, pos[2]); fr.rotation.y = pos[3]
    const sill = bx(g, ww + 0.18, 0.045, 0.12, wm, pos[0], pos[1] - hh / 2 - 0.05, pos[2]); sill.rotation.y = pos[3]
    if (wd.pale) { // two pale eye-like gaps seen through the shutter
      for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CircleGeometry(0.045, 10), new THREE.MeshBasicMaterial({ color: '#e8efe8', transparent: true, opacity: 0.5, fog: true })); e.scale.set(1.5, 0.8, 1); e.position.set(pos[0], pos[1], pos[2] + 0.004); e.rotation.y = pos[3]; e.translateX(s * 0.13); e.translateY(0.05); g.add(e); e.userData.pale = true }
    }
    for (let i = -1; i <= 1; i++) { const bar = bx(g, 0.02, hh, 0.02, S({ color: '#222', metalness: 0.5 }), pos[0], pos[1] - hh / 2, pos[2] + 0.01); bar.rotation.y = pos[3]; bar.translateX(i * ww / 3.2) }
  }
  // interior walkable & door approach
  if (interior) { const a = rotPt(rot, x, z, -w / 2 + 0.05, -d / 2 + 0.05), b = rotPt(rot, x, z, w / 2 - 0.05, d / 2 - 0.05); L.walk.rect(a[0], a[1], b[0], b[1], 'in_' + name); const c = rotPt(rot, x, z, doorX - doorW / 2 - 0.4, d / 2 - 1.1), e = rotPt(rot, x, z, doorX + doorW / 2 + 0.4, d / 2 + 2.2); L.walk.rect(c[0], c[1], e[0], e[1], 'door_' + name) }
  // interior bounds for audio/rain
  const a = rotPt(rot, x, z, -w / 2, -d / 2), b = rotPt(rot, x, z, w / 2, d / 2); house.bounds = { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) }
  house.local = (lx, ly, lz) => { const p = rotPt(rot, x, z, lx, lz); return new THREE.Vector3(p[0], ly, p[1]) }
  house.inside = (px, pz) => px > house.bounds.x0 && px < house.bounds.x1 && pz > house.bounds.z0 && pz < house.bounds.z1
  house.addLight = (lx, ly, lz, color, int, dist) => { const p = rotPt(rot, x, z, lx, lz); const Lt = new THREE.PointLight(color, int, dist, 1.4); Lt.position.set(p[0], ly, p[1]); L.group.add(Lt); track(Lt, { radius: dist || 12, owner: L }); house.light.push(Lt); L.lights.push(Lt); return Lt }
  house.place = (obj, lx, lz, ly = 0, ry = 0) => { const p = rotPt(rot, x, z, lx, lz); obj.position.set(p[0], ly, p[1]); obj.rotation.y = rot + ry; L.add(obj); return obj }
  // Every house registers itself so forest scattering can keep trees out of
  // yards and doorways, not just out of the one "player house".
  if (!Array.isArray(L.doorHouses)) L.doorHouses = []
  L.doorHouses.push(house)
  return house
}

// ---------- furniture & props ----------
const wood = () => S({ map: tex.wood('#6b4a30') })
// Rounded, slightly squashed cushions turn a flat sofa into something you can
// see someone sitting on. Shared with the imported GLB sofa.
function addSofaCushions(g) {
  const seat = S({ color: '#8a4038', roughness: 0.95 })
  const back = S({ color: '#73332c', roughness: 0.95 })
  for (const x of [-0.58, 0, 0.58]) {
    bx(g, 0.55, 0.09, 0.6, seat, x, 0.48, 0.05)      // flat rectangular seat pad
    bx(g, 0.55, 0.32, 0.12, back, x, 0.56, -0.28)   // upright back cushion
  }
  for (const s of [-1, 1]) bx(g, 0.16, 0.32, 0.68, back, s * 0.79, 0.46, 0.02) // arm rests
}
function sofaProcedural() { const g = new THREE.Group(), m = S({ map: tex.cloth('#7a2e2a', '#a8544c', 'stripe') }); bx(g, 1.9, 0.4, 0.85, m, 0, 0.15, 0); bx(g, 1.9, 0.5, 0.2, m, 0, 0.5, -0.33); bx(g, 0.2, 0.3, 0.85, m, -0.95, 0.5, 0); bx(g, 0.2, 0.3, 0.85, m, 0.95, 0.5, 0); addSofaCushions(g); return g }
function tableProcedural(w = 1.4, d = 0.8, h = 0.75) { const g = new THREE.Group(), m = wood(); g.userData.table = { w, d, h }; bx(g, w, 0.06, d, m, 0, h - 0.06, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, 0.06, h - 0.06, 0.06, m, sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06)); return g }
export function chair() {
  const g = new THREE.Group(), m = wood(), pad = S({ color: '#7a4a32', roughness: 0.95 })
  bx(g, 0.44, 0.05, 0.44, m, 0, 0.44, 0)
  bx(g, 0.4, 0.035, 0.4, pad, 0, 0.49, 0) // padded seat
  bx(g, 0.06, 0.62, 0.04, m, -0.19, 0.49, -0.19)
  bx(g, 0.06, 0.62, 0.04, m, 0.19, 0.49, -0.19)
  for (let i = 0; i < 3; i++) bx(g, 0.34, 0.07, 0.025, m, 0, 0.62 + i * 0.13, -0.19) // slatted back
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, 0.045, 0.44, 0.045, m, sx * 0.18, 0, sz * 0.18)
  return g
}
export function stool() { const g = new THREE.Group(); bx(g, 0.32, 0.04, 0.32, wood(), 0, 0.28, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, 0.035, 0.28, 0.035, wood(), sx * 0.12, 0, sz * 0.12); return g }
export function charpai() { const g = new THREE.Group(), m = wood(), rope = S({ map: tex.cloth('#6a5a3a', '#b8a070', 'check') }); bx(g, 1.0, 0.04, 1.9, m, 0, 0.38, 0); bx(g, 0.9, 0.02, 1.8, rope, 0, 0.4, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, 0.07, 0.4, 0.07, m, sx * 0.47, 0, sz * 0.92); return g }
export function bed() {
  const g = new THREE.Group()
  bx(g, 2.0, 0.36, 2.3, wood(), 0, 0, 0)          // king-size frame
  bx(g, 2.1, 0.8, 0.1, wood(), 0, 0.36, -1.18)    // headboard
  // ONE fitted bedsheet over the whole mattress, with gentle wrinkles. Real
  // beds do not have two different patterns spliced down the middle.
  const sh = new THREE.PlaneGeometry(1.92, 2.2, 12, 18)
  const p = sh.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.016 * Math.sin(p.getX(i) * 9 + p.getY(i) * 3) + 0.01 * Math.sin(p.getY(i) * 11))
  sh.computeVertexNormals()
  const sheet = new THREE.Mesh(sh, S({ map: tex.cloth('#dfe4e8', '#b7c9d8', 'check'), side: THREE.DoubleSide }))
  sheet.rotation.x = -Math.PI / 2; sheet.position.y = 0.455; g.add(sheet)
  // A single folded blanket at the FOOT only — same colour family, clearly a
  // folded layer on top of the sheet, not a second bedsheet.
  const fold = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.5, 6, 4), S({ map: tex.cloth('#b7c9d8', '#e8eef2', 'stripe'), side: THREE.DoubleSide }))
  fold.rotation.x = -Math.PI / 2; fold.position.set(0, 0.482, 0.86); g.add(fold)
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 8), S({ color: '#c3d2de' }))
  lip.rotation.z = Math.PI / 2; lip.position.set(0, 0.495, 0.64); g.add(lip)
  // two pillows for the wider bed
  for (const x of [-0.48, 0.48]) sph(g, 0.25, S({ color: '#e8e0d0', roughness: 1 }), x, 0.61, -0.9, 1.3, 0.32, 0.9).castShadow = true
  return g
}
export function fan(L, parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10), S({ color: '#ddd' })); g.add(hub); const blades = new THREE.Group(); for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.012, 0.13), S({ color: '#e8e4d8' })); b.position.x = 0.38; const p = new THREE.Group(); p.rotation.y = i * 2.094; p.add(b); blades.add(p) } g.add(blades); const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.25, 6), S({ color: '#444' })); rod.position.y = 0.15; g.add(rod); parent.add(g); L.updaters.push((dt) => { blades.rotation.y += dt * 9 }); return g }
export function tubeLight(L, parent, x, y, z, ry = 0) { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.03, 0.06), new THREE.MeshBasicMaterial({ color: '#f4f7ff' })); g.add(m); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g); return g }
function tvSetProcedural(on = false) { const g = new THREE.Group(); bx(g, 1.3, 0.55, 0.06, S({ color: '#111' }), 0, 0.0, 0); const scr = bx(g, 1.22, 0.47, 0.01, new THREE.MeshBasicMaterial({ color: on ? '#587a96' : '#080a0c' }), 0, 0.04, 0.035); g.userData.screen = scr; return g }
// Book colours and a cream page edge, shared by the bookcase and the low rack.
const BOOK_COLS = ['#9a3a2a', '#2a5a7a', '#c0a030', '#3a6a3a', '#6a3a5a', '#8a5a2a']
const bookMats = BOOK_COLS.map(c => S({ color: c, roughness: 0.9 }))
const pageM = S({ color: '#e2d6b6', roughness: 0.95 })
// A book standing ON a shelf: `base` is the shelf top, not the shelf bottom.
function standBook(g, x, base, z, h, pick) {
  const bk = bx(g, 0.072, h, 0.19, bookMats[pick % bookMats.length], x, base, z)
  bx(g, 0.052, h - 0.035, 0.003, pageM, x + 0.008, base + 0.018, z + 0.098)
  if (pick % 7 === 0) bk.rotation.z = 0.11
  return bk
}
// Open bookcase: side panels, thin back, real shelf boards, books on every level.
export function shelf() {
  const g = new THREE.Group(), m = wood()
  for (const s of [-1, 1]) bx(g, 0.06, 1.7, 0.34, m, s * 0.52, 0, 0)
  bx(g, 1.1, 1.7, 0.02, S({ color: '#3d2c1c', roughness: 1 }), 0, 0, -0.16)
  bx(g, 1.1, 0.05, 0.34, m, 0, 0, 0); bx(g, 1.1, 0.05, 0.34, m, 0, 1.65, 0)
  for (let i = 0; i < 4; i++) {
    const sy = 0.05 + i * 0.4
    bx(g, 1.0, 0.035, 0.32, m, 0, sy, 0)
    for (let b = 0; b < 6; b++) standBook(g, -0.4 + b * 0.145, sy + 0.035, 0.02, 0.2 + ((i + b) % 3) * 0.045, i * 6 + b)
  }
  return g
}
// Low open rack — books rest on each board instead of hovering mid-shelf.
export function rack() {
  const g = new THREE.Group(), m = wood()
  for (const sx of [-1, 1]) bx(g, 0.05, 1.5, 0.34, m, sx * 0.52, 0, 0)
  bx(g, 1.1, 1.5, 0.02, S({ color: '#3d2c1c', roughness: 1 }), 0, 0, -0.16)
  for (let i = 0; i < 4; i++) {
    const sy = 0.06 + i * 0.42
    bx(g, 1.1, 0.04, 0.34, m, 0, sy, 0)
    for (let b = 0; b < 5; b++) standBook(g, -0.42 + b * 0.21, sy + 0.04, 0.02, 0.22 + ((i + b) % 3) * 0.04, i * 5 + b)
  }
  return g
}
// Steel almirah / cupboard with two doors and handles.
export function cupboard() {
  const g = new THREE.Group(), m = S({ color: '#8d9aa0', metalness: 0.55, roughness: 0.5 })
  bx(g, 0.62, 2.0, 1.25, m, 0, 0, 0)
  for (const sz of [-1, 1]) { bx(g, 0.02, 1.86, 0.6, S({ color: '#77858b', metalness: 0.6, roughness: 0.45 }), 0.32, 0.07, sz * 0.31); cyl(g, 0.018, 0.018, 0.1, S({ color: '#d6dade', metalness: 0.9, roughness: 0.25 }), 0.34, 0.95, sz * 0.09, 8).rotation.x = Math.PI / 2 }
  return g
}
// Small open laptop. Sits on study/dining tables; the screen faces -z.
export function laptop() {
  const g = new THREE.Group(), shell = S({ color: '#3a3f45', metalness: 0.5, roughness: 0.45 })
  bx(g, 0.34, 0.018, 0.24, shell, 0, 0, 0)
  bx(g, 0.29, 0.003, 0.11, S({ color: '#15181b' }), 0, 0.019, 0.025)
  const lid = new THREE.Group(); lid.position.set(0, 0.018, -0.12)
  // bx() takes the BASE y, so the lid starts at the hinge (y 0). It used to be
  // passed the lid's centre height, which floated the whole screen 0.115 m off its hinge.
  bx(lid, 0.34, 0.23, 0.014, shell, 0, 0, 0)
  bx(lid, 0.3, 0.19, 0.003, new THREE.MeshBasicMaterial({ color: '#5b7fa0' }), 0, 0.02, 0.0085)
  lid.rotation.x = -0.3; g.add(lid); g.userData.lid = lid
  return g
}
export function matka() { const g = new THREE.Group(), m = S({ color: '#a8552e', roughness: 1 }); sph(g, 0.22, m, 0, 0.24, 0, 1, 1.05, 1); cyl(g, 0.12, 0.17, 0.12, m, 0, 0.42, 0); return g }
export function brassVessel(s = 1) { const g = new THREE.Group(), m = S({ color: '#c8a038', metalness: 0.85, roughness: 0.3 }); cyl(g, 0.1 * s, 0.14 * s, 0.2 * s, m, 0, 0, 0); cyl(g, 0.12 * s, 0.1 * s, 0.05 * s, m, 0, 0.2 * s, 0); return g }
export function chulha() {
  const g = new THREE.Group(), m = S({ map: tex.mudwall() })
  bx(g, 0.7, 0.28, 0.5, m, 0, 0, 0)
  bx(g, 0.5, 0.06, 0.04, S({ color: '#111' }), 0, 0.28, 0)
  const em = new THREE.Mesh(new THREE.CircleGeometry(0.1, 10), new THREE.MeshBasicMaterial({ color: '#ff6a20' }))
  em.position.set(0, 0.14, 0.255); g.add(em)
  // small live flames instead of a flat orange sticker
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.035 - i * 0.005, 0.14 - i * 0.02, 6),
      new THREE.MeshBasicMaterial({ color: i < 2 ? '#ff7a1c' : '#ffd06a', transparent: true, opacity: 0.9 }))
    f.position.set((i - 1.5) * 0.03, 0.16, 0.26); f.userData.phase = i * 1.7
    f.onBeforeRender = () => { const t = performance.now() * 0.005; f.scale.setScalar(0.85 + 0.15 * Math.sin(t + f.userData.phase)) }
    g.add(f)
  }
  const glow = new THREE.PointLight('#ff9a46', 2.2, 3.2); glow.position.set(0, 0.3, 0.18); g.add(glow); track(glow, { radius: 4, owner: g })
  const pot = brassVessel(1.3); pot.position.set(0, 0.3, 0); g.add(pot)
  return g
}
export function garlandedPhoto() { const g = new THREE.Group(); const fr = bx(g, 0.36, 0.46, 0.03, S({ color: '#2a1a10' }), 0, 0, 0); const ph = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.38), new THREE.MeshStandardMaterial({ map: tex.photoWoman(), roughness: 0.6 })); ph.position.set(0, 0.23, 0.02); g.add(ph); const gar = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.03, 6, 14, Math.PI), S({ color: '#e08a1a' })); gar.position.set(0, 0.34, 0.03); gar.rotation.z = Math.PI; g.add(gar); return g }
export function pole(L, x, z, h = 8) { const g = new THREE.Group(); cyl(g, 0.1, 0.14, h, S({ map: tex.cement() }), 0, 0, 0, 8); bx(g, 1.6, 0.08, 0.08, S({ color: '#333' }), 0, h - 0.4, 0); g.position.set(x, 0, z); L.add(g); return g }
export function wires(L, a, b, sag = 0.5) { const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag, a.z + (b.z - a.z) * t)) } const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#111' })); L.add(l) }
export function streetLight(L, x, z, on = true) { const g = new THREE.Group(); cyl(g, 0.05, 0.08, 6, S({ color: '#444', metalness: 0.5 }), 0, 0, 0, 8); bx(g, 1.2, 0.06, 0.06, S({ color: '#444' }), 0.5, 6, 0); const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.2), new THREE.MeshBasicMaterial({ color: on ? '#fff0c0' : '#555' })); lamp.position.set(1.0, 5.95, 0); g.add(lamp); g.position.set(x, 0, z); L.add(g); if (on) { const p = new THREE.PointLight('#ffe0a0', 14, 22, 1.5); p.position.set(x + 1, 5.6, z); L.add(p); track(p, { radius: 22, owner: L }); L.lights.push(p) } return g }
export function autoRickshaw() {
  const g = new THREE.Group(), y = S({ color: '#d8b020', roughness: 0.5 }), k = S({ color: '#1a1a1a' })
  bx(g, 1.3, 0.7, 2.0, y, 0, 0.35, -0.2); bx(g, 1.3, 0.1, 1.4, k, 0, 1.45, -0.55)
  bx(g, 0.05, 0.8, 0.05, k, -0.6, 0.7, 0.2); bx(g, 0.05, 0.8, 0.05, k, 0.6, 0.7, 0.2)
  bx(g, 0.04, 0.5, 0.8, k, -0.62, 0.9, -0.8); bx(g, 0.04, 0.5, 0.8, k, 0.62, 0.9, -0.8)
  bx(g, 1.2, 0.1, 0.7, S({ color: '#0e2a14' }), 0, 0.6, -0.8); bx(g, 0.5, 0.5, 0.7, y, 0, 0.5, 1.0)
  for (const [x, z] of [[-0.55, -0.9], [0.55, -0.9], [0, 1.2]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 14), k); w.rotation.z = Math.PI / 2; w.position.set(x, 0.22, z); g.add(w) }
  // Real auto details: headlamp, rear lamps, mirrors, roof board and a fare meter.
  sph(g, 0.1, new THREE.MeshStandardMaterial({ color: '#fff6d8', emissive: '#ffe3a0', emissiveIntensity: 0.5 }), 0, 0.78, 1.3)
  for (const s of [-1, 1]) {
    sph(g, 0.05, S({ color: '#b02020', emissive: '#500000' }), s * 0.45, 0.62, -1.28)
    const st = cyl(g, 0.012, 0.012, 0.22, k, s * 0.68, 1.12, 0.1, 5); st.rotation.z = s * 0.4
    sph(g, 0.06, k, s * 0.78, 1.22, 0.1, 0.5, 0.8, 1)
  }
  const board = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.24), new THREE.MeshBasicMaterial({ map: tex.sign('AUTO', '#d8b020', '#111', 256, 96, '700 60px Inter, sans-serif'), side: THREE.DoubleSide }))
  board.position.set(0, 1.58, -0.55); g.add(board)
  bx(g, 0.16, 0.12, 0.08, S({ color: '#222b33' }), -0.42, 0.78, 0.78) // fare meter
  return g
}
function cowProcedural() {
  // Indian zebu-style cow: long face, hump, dewlap, horns, drooping ears, patched hide, thin legs, tail
  const g = new THREE.Group(), m = S({ color: '#d9cdb4', roughness: 1 }), sp = S({ color: '#6e4c30', roughness: 1 }), dk = S({ color: '#2a211a', roughness: 1 }), pink = S({ color: '#b98c80', roughness: 1 })
  sph(g, 0.48, m, 0, 1.05, 0, 0.95, 0.85, 1.75)                       // barrel
  sph(g, 0.4, m, 0, 1.08, -0.62, 0.95, 0.95, 0.95)                    // hindquarters
  sph(g, 0.34, m, 0, 1.12, 0.62, 0.95, 1.0, 1.0)                      // chest
  sph(g, 0.2, m, 0, 1.52, 0.5, 0.85, 1.0, 1.25)                       // hump
  sph(g, 0.16, m, 0, 0.78, 0.78, 0.7, 1.4, 1.0)                       // dewlap
  const neck = cyl(g, 0.17, 0.2, 0.55, m, 0, 1.0, 0.98, 10); neck.rotation.x = -0.9
  const head = sph(g, 0.17, m, 0, 1.18, 1.3, 0.85, 0.95, 1.45)       // head
  sph(g, 0.1, pink, 0, 1.08, 1.5, 1.0, 0.85, 0.9)                     // muzzle
  for (const s of [-1, 1]) {
    sph(g, 0.05, dk, s * 0.1, 1.2, 1.5, 1, 1, 0.6)                    // eyes/nostril marks
    const ear = sph(g, 0.07, m, s * 0.2, 1.3, 1.2, 0.35, 0.8, 1.5); ear.rotation.z = s * 0.5
    const horn = cyl(g, 0.012, 0.035, 0.26, S({ color: '#e6dcc4' }), s * 0.12, 1.36, 1.2, 6); horn.rotation.z = s * 0.9
  }
  sph(g, 0.3, sp, 0.28, 1.15, -0.25, 0.45, 0.95, 1.2)                 // hide patches
  sph(g, 0.26, sp, -0.3, 1.2, 0.3, 0.4, 0.9, 1.0)
  for (const [x, z] of [[-0.24, -0.58], [0.24, -0.58], [-0.22, 0.58], [0.22, 0.58]]) { cyl(g, 0.065, 0.045, 0.8, m, x, 0.06, z, 8); cyl(g, 0.05, 0.05, 0.1, dk, x, 0, z, 8) }
  const tail = cyl(g, 0.018, 0.012, 0.85, m, 0, 0.65, -1.0, 5); tail.rotation.x = 0.12; sph(g, 0.06, dk, 0, 0.22, -1.03, 0.8, 1.4, 0.8)
  g.traverse(o => { if (o.isMesh) { o.castShadow = true } })
  return g
}
function dogProceduralModel() {
  // A street dog with a proper silhouette: muzzle, ears, tail and a patched coat.
  const g = new THREE.Group(), m = S({ color: '#8a6a3a' }), dark = S({ color: '#3b2a1c' }), pink = S({ color: '#a86b62' })
  sph(g, 0.2, m, 0, 0.42, 0, 0.9, 0.8, 1.9)                    // body
  sph(g, 0.13, m, 0, 0.53, 0.38, 1, 1, 1.1)                    // head
  sph(g, 0.07, dark, 0, 0.5, 0.53, 1, 0.75, 1.2)               // muzzle
  sph(g, 0.028, pink, 0, 0.55, 0.61, 1, 0.8, 0.7)              // nose
  for (const s of [-1, 1]) {
    const ear = sph(g, 0.05, dark, s * 0.09, 0.63, 0.35, 0.45, 1.2, 0.7); ear.rotation.z = s * 0.5
    sph(g, 0.018, dark, s * 0.06, 0.56, 0.48)
  }
  for (const [x, z] of [[-0.11, -0.24], [0.11, -0.24], [-0.11, 0.22], [0.11, 0.22]]) {
    cyl(g, 0.035, 0.028, 0.34, m, x, 0.02, z, 6); sph(g, 0.045, dark, x, 0, z + 0.03, 1, 0.5, 1.1)
  }
  const tail = cyl(g, 0.02, 0.014, 0.45, m, 0, 0.58, -0.38, 6); tail.rotation.x = -0.8
  sph(g, 0.07, dark, 0.2, 0.52, -0.05, 0.5, 0.7, 0.8)           // coat patch
  g.traverse(o => { if (o.isMesh) o.castShadow = true })
  return g
}
function truckProcedural() {
  const g = new THREE.Group(), body = S({ color: '#c94a1a', roughness: 0.5 }), blue = S({ color: '#1f5fa8' }), k = S({ color: '#161616' })
  bx(g, 2.4, 1.7, 2.0, body, 0, 0.7, 3.4); bx(g, 2.4, 0.9, 0.1, new THREE.MeshBasicMaterial({ color: '#202830' }), 0, 1.4, 4.42)
  bx(g, 2.5, 0.25, 6.4, blue, 0, 0.7, -1.2); bx(g, 2.5, 1.6, 0.14, S({ map: tex.cloth('#d8a020', '#a02818', 'stripe') }), 0, 0.95, -4.45); bx(g, 0.14, 1.6, 6.4, S({ map: tex.cloth('#d8a020', '#a02818', 'stripe') }), 1.2, 0.95, -1.2); bx(g, 0.14, 1.6, 6.4, S({ map: tex.cloth('#d8a020', '#a02818', 'stripe') }), -1.2, 0.95, -1.2)
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.5), new THREE.MeshBasicMaterial({ map: tex.sign('HORN OK PLEASE', '#f2d640', '#a01010', 512, 128, '800 60px Inter, sans-serif') })); pl.position.set(0, 1.7, -4.53); pl.rotation.y = Math.PI; g.add(pl)
  for (const z of [3.2, -0.5, -2.2, -3.8]) for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 14), k); w.rotation.z = Math.PI / 2; w.position.set(s * 1.1, 0.5, z); g.add(w) }
  const hl = new THREE.PointLight('#fff0c0', 20, 40, 1.4); hl.position.set(0, 1, 4.9); g.add(hl); g.userData.light = hl; track(hl, { priority: 2, radius: 40, owner: g }); for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), new THREE.MeshBasicMaterial({ color: '#fff6d8' })); l.position.set(s * 0.8, 0.75, 4.43); g.add(l) }
  const sp = new THREE.SpotLight('#fff0c0', 120, 70, 0.5, 0.6, 1.2); sp.position.set(0, 1, 4.9); const tg = new THREE.Object3D(); tg.position.set(0, 0.5, 20); g.add(sp, tg); sp.target = tg; sp.castShadow = false; track(sp, { priority: 2, radius: 70, owner: g }); g.userData.spot = sp
  g.traverse(o => o.isMesh && (o.castShadow = false)); return g
}
export function teaStall() {
  const g = new THREE.Group(), w = S({ map: tex.wood('#5a3f28') }), tin = S({ map: tex.tin(), side: THREE.DoubleSide })
  bx(g, 3.2, 0.9, 1.2, w, 0, 0, 0); bx(g, 3.4, 0.06, 1.6, w, 0, 0.9, 0.1)
  for (const x of [-1.6, 1.6]) bx(g, 0.1, 2.4, 0.1, w, x, 0, 0.7); const roof = bx(g, 3.8, 0.06, 2.2, tin, 0, 2.4, 0.2); roof.rotation.x = 0.12
  const kettle = cyl(g, 0.17, 0.22, 0.3, S({ color: '#bfc3c8', metalness: 0.9, roughness: 0.3 }), -0.8, 0.96, 0, 14); const stove = cyl(g, 0.22, 0.25, 0.14, S({ color: '#222' }), -0.8, 0.9, 0, 12)
  const jars = ['#d84a2a', '#e8c040', '#3a8a5a']; for (let i = 0; i < 3; i++) cyl(g, 0.1, 0.1, 0.22, S({ color: jars[i], transparent: true, opacity: 0.85 }), 0.3 + i * 0.35, 0.96, 0.05, 10)
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.4), new THREE.MeshBasicMaterial({ map: tex.sign('चाय', '#d8c07a', '#7a1010', 256, 96, '700 58px "Noto Sans Devanagari", sans-serif') })); sg.position.set(0, 2.1, 1.18); g.add(sg)
  return g
}
function marigoldGarland(len = 1) { const g = new THREE.Group(); for (let i = 0; i < 14; i++) sph(g, 0.045, S({ color: i % 3 ? '#e8921a' : '#f2b82a' }), (i / 13 - 0.5) * len, -Math.sin((i / 13) * Math.PI) * 0.08, 0); return g }
export function diya(L, x, y, z, parent) { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.025, 0.02, 10), S({ color: '#a8552e' })); g.add(b); const f = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), new THREE.MeshBasicMaterial({ color: '#ffb040' })); f.position.y = 0.025; f.scale.y = 1.8; g.add(f); g.position.set(x, y, z); (parent || L.group).add(g); const l = new THREE.PointLight('#ff9a40', 0, 6, 1.8); l.position.set(x, y + 0.1, z); (parent || L.group).add(l); track(l, { radius: 6, owner: parent || L.group }); L.flick.push({ light: l, base: 1.6, sp: 9, ph: R.range(0, 6) }); return g }

// shamshan pieces
export function samadhi(kind = 0, garland = false) {
  const g = new THREE.Group(), st = S({ map: tex.stone('#a8a496') }), wh = S({ map: tex.plaster('#cfc9b8') })
  bx(g, 1.9, 0.18, 1.2, st, 0, 0, 0)
  if (kind === 0) { bx(g, 1.6, 0.45, 0.9, wh, 0, 0.18, 0); bx(g, 1.2, 0.16, 0.6, wh, 0, 0.63, 0) }
  else if (kind === 1) { bx(g, 1.5, 0.3, 0.8, wh, 0, 0.18, 0); const d = sph(g, 0.4, wh, 0, 0.5, 0, 1, 0.8, 0.8) }
  else { bx(g, 0.8, 0.9, 0.8, wh, 0, 0.18, 0); bx(g, 1.0, 0.1, 1.0, st, 0, 1.08, 0); const t = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.45, 4), wh); t.position.y = 1.4; t.rotation.y = Math.PI / 4; g.add(t) }
  if (garland) { const m = marigoldGarland(1.3); m.position.set(0, 0.7, 0.46); g.add(m) }
  const moss = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshBasicMaterial({ color: '#1a3a14', transparent: true, opacity: 0.3 })); moss.position.set(0, 0.35, 0.47); g.add(moss)
  return g
}
export function cremationShed() {
  const g = new THREE.Group(), tin = S({ map: tex.tin(), side: THREE.DoubleSide }), br = S({ map: tex.brick() }), st = S({ color: '#4a4a48', metalness: 0.5 })
  bx(g, 4.2, 0.5, 2.6, br, 0, 0, 0); bx(g, 3.6, 0.04, 2.0, S({ map: tex.ash() }), 0, 0.5, 0)
  for (const x of [-2, 2]) for (const z of [-1.3, 1.3]) bx(g, 0.14, 3.2, 0.14, st, x, 0, z)
  const r = bx(g, 4.8, 0.06, 3.2, tin, 0, 3.2, 0); r.rotation.z = 0.06
  for (let i = -1; i <= 1; i++) bx(g, 0.05, 0.05, 2.0, S({ color: '#222', metalness: 0.7 }), i * 1.0, 0.56, 0)
  return g
}
export function gateway(text = 'मुक्तिधाम') { const g = new THREE.Group(), w = S({ map: tex.plaster('#c8b690') }); bx(g, 0.7, 3.2, 0.7, w, -2.2, 0, 0); bx(g, 0.7, 3.2, 0.7, w, 2.2, 0, 0); bx(g, 5.6, 0.7, 0.6, w, 0, 3.2, 0); const s = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.55), new THREE.MeshBasicMaterial({ map: tex.sign(text, '#1c3a6a', '#f4e8c0', 512, 96, '700 60px "Noto Sans Devanagari", sans-serif') })); s.position.set(0, 3.55, 0.31); g.add(s); const s2 = s.clone(); s2.position.z = -0.31; s2.rotation.y = Math.PI; g.add(s2); return g }
export function waterTank() { const g = new THREE.Group(); cyl(g, 0.6, 0.6, 1.0, S({ color: '#1c3a6a' }), 0, 2.2, 0, 14); for (const x of [-0.45, 0.45]) for (const z of [-0.45, 0.45]) bx(g, 0.08, 2.2, 0.08, S({ color: '#555' }), x, 0, z); return g }
export function stoneMarker() { const g = new THREE.Group(); bx(g, 0.3, 0.7, 0.2, S({ map: tex.stone('#8c8a80') }), 0, 0, 0); return g }
export function signboard(text, bg = '#1f5a34', fg = '#f2f0e0', w = 2.2, h = 1.0) { const g = new THREE.Group(); cyl(g, 0.04, 0.04, 2.2, S({ color: '#555' }), -w / 2 + 0.2, 0, 0, 6); cyl(g, 0.04, 0.04, 2.2, S({ color: '#555' }), w / 2 - 0.2, 0, 0, 6); const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex.sign(text, bg, fg, 512, Math.round(512 * h / w), '700 44px "Noto Sans Devanagari", Inter, sans-serif'), roughness: 0.8 })); s.position.set(0, 1.9, 0.05); g.add(s); return g }
export function bush(s = 1) { const g = new THREE.Group(), m = S({ map: tex.leaf() }); for (let i = 0; i < 4; i++) sph(g, 0.4 * s, m, R.range(-0.4, 0.4) * s, 0.35 * s, R.range(-0.4, 0.4) * s, 1, 0.8, 1); return g }
// A full-face riding helmet with a hinged clear visor — the shape of a real
// men's/unisex road helmet: oval crown, cheek guards, projecting chin bar,
// top/side vents, neck roll and a shield that pivots up at the side hinges.
// Reused on the rack, on the player's head and on the bike.
function ridingHelmetProcedural(color = '#c02020') {
  const g = new THREE.Group()
  const shell = S({ color, roughness: 0.24, metalness: 0.16 })
  const darker = S({ color: new THREE.Color(color).multiplyScalar(0.7), roughness: 0.32, metalness: 0.12 })
  const trim = S({ color: '#14181c', roughness: 0.35, metalness: 0.45 })
  const vent = S({ color: '#0b0e12', roughness: 0.55 })
  const dome = (rx, ry, rz, x, y, z, mat = shell, seg = 24) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.15, seg, 16), mat)
    m.scale.set(rx, ry, rz); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m
  }
  // Crown: a little narrower than before, longer front-to-back, slightly taller.
  dome(0.9, 1.04, 1.2, 0, 0.06, -0.01)
  // Tapered nape and a subtle rear spoiler for a road-helmet silhouette.
  dome(0.76, 0.74, 0.92, 0, 0.005, -0.075, darker, 18)
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.014, 0.05), darker)
  spoiler.position.set(0, 0.125, -0.17); spoiler.rotation.x = -0.32; g.add(spoiler)
  // Cheek guards hug the sides of the face.
  for (const s of [-1, 1]) dome(0.55, 0.72, 0.78, s * 0.087, -0.025, 0.022, shell, 16)
  // Chin bar: a flat-fronted block rather than a sphere, projecting over the jaw.
  const chin = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.082, 0.105), shell)
  chin.position.set(0, -0.082, 0.105); chin.castShadow = true; g.add(chin)
  bx(g, 0.085, 0.018, 0.012, vent, 0, -0.072, 0.161)   // chin intake
  bx(g, 0.05, 0.012, 0.07, vent, 0, 0.205, 0.005)      // top intake
  for (const s of [-1, 1]) bx(g, 0.01, 0.026, 0.05, vent, s * 0.132, 0.05, -0.02) // side vents
  // Neck roll and retention strap.
  const roll = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.017, 6, 18), trim)
  roll.rotation.x = Math.PI / 2; roll.position.y = -0.098; g.add(roll)
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.005, 5, 18), trim)
  strap.rotation.x = Math.PI / 2; strap.position.y = -0.062; g.add(strap)
  // Hinged clear visor. 0 = down, -0.95 = up.
  const visor = new THREE.Group(); visor.position.set(0, 0.104, 0.028); g.add(visor)
  const shield = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.15, 0.115, 26, 1, true, -Math.PI * 0.46, Math.PI * 0.92),
    new THREE.MeshStandardMaterial({ color: '#101821', roughness: 0.1, metalness: 0.35, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false })
  )
  shield.position.set(0, -0.06, 0); visor.add(shield)
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.152, 0.152, 0.008, 26, 1, true, -Math.PI * 0.46, Math.PI * 0.92), trim
  )
  rim.position.set(0, -0.002, 0); visor.add(rim)
  for (const s of [-1, 1]) {
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.01, 10), trim)
    hinge.rotation.z = Math.PI / 2; hinge.position.set(s * 0.138, 0, 0.008); visor.add(hinge)
    // Side vent grilles and visor micro-opener tabs.
    for (let i = 0; i < 3; i++) bx(g, 0.006, 0.01, 0.03, vent, s * (0.128 + i * 0.004), 0.055 - i * 0.012, -0.02)
    bx(visor, 0.018, 0.012, 0.014, trim, s * 0.132, 0.012, 0.01)
    sph(g, 0.012, S({ color: '#8a1414', emissive: '#400000' }), s * 0.14, 0.0, -0.14, 1, 0.6, 0.4) // rear reflectors
  }
  const curtain = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.11, 0.03, 18, 1, true, Math.PI * 0.05, Math.PI * 0.9), trim)
  curtain.position.y = -0.105; g.add(curtain)
  bx(g, 0.06, 0.012, 0.006, S({ color: '#d8d0b8', metalness: 0.5 }), 0, 0.2, 0.14) // small badge
  g.userData.visor = visor
  g.userData.shield = shield
  return g
}
// The imported Arai helmet keeps the same footprint and the same hinged-visor
// interface as the procedural one, so every caller (rack, bike, head, hands)
// works unchanged. The `glass` parts from the GLB are grouped under a pivot.
export function ridingHelmet(color = '#c02020') {
  // Rigged Arai helmet: a real Visor bone replaces the hand-built pivot group.
  if (assets.hasAnimated('helmetRigged')) {
    const a = assets.makeAnimated('helmetRigged')
    if (a) {
      // Outer group carries callers' own scale/position; the inner root keeps the
      // fitting scale. Otherwise helmetRack()/Scooter setScalar() would override it.
      const g = new THREE.Group(), inner = a.root
      const junk = []
      inner.traverse(o => { if (o.isMesh && !o.name.startsWith('msh_')) junk.push(o) })
      for (const o of junk) if (o.parent) o.parent.remove(o)
      const bb = new THREE.Box3().setFromObject(inner)
      const k = 0.30 / (bb.getSize(new THREE.Vector3()).y || 1) // match the static helmet footprint
      inner.scale.setScalar(k)
      inner.position.y = -bb.min.y * k // put the bottom of the mesh at y=0
      g.add(inner)
      g.userData.visor = a.bones.Visor || null // callers only set .rotation.x
      g.userData.shield = null
      return g
    }
  }
  const m = assets.make('helmet', { color })
  if (!m) return ridingHelmetProcedural(color)
  const parts = m.children.filter(c => c.isMesh && c.userData.role === 'glass')
  if (parts.length) {
    const pivot = new THREE.Group(); pivot.position.set(0, 0.21, 0.09)
    for (const p of parts) { p.position.sub(pivot.position); pivot.add(p) }
    m.add(pivot)
    m.userData.visor = pivot; m.userData.shield = parts[0]
  }
  return m
}
export function helmetRack() {
  const g = new THREE.Group()
  bx(g, 0.6, 0.05, 0.2, wood(), 0, 1.4, 0)
  g.userData.helmets = []; g.userData.helmetRack = true
  for (const x of [-0.18, 0.18]) {
    const h = ridingHelmet(x < 0 ? '#c02020' : '#22262a')
    if (h.userData.visor) h.userData.visor.rotation.x = -0.95
    h.position.set(x, 1.56, 0.02); h.scale.setScalar(0.95)
    g.add(h); g.userData.helmets.push(h)
  }
  return g
}

// ---------- vehicles (forward = +z) ----------
// A proper commuter bike, not a stack of boxes: sculpted tank, stepped saddle,
// spoked wheels, a raked fork, a real handlebar with grips/levers/switches and a
// curved fairing. Keeps the three anchors the riding code relies on: `lean`,
// `headMesh`, and static wheels tagged `staticWheel` (the Scooter hides those
// and substitutes its own spinning physics wheels).
function motorbikeProcedural(color = '#121417', riding = false) {
  // Black commuter with orange accents, modelled after the reference photo.
  // A small hierarchy of Groups acts as the rig: lean (body tilt), bars (steer),
  // wheelF/wheelR (spin), stand and keyIgnition (game-controlled parts).
  const g = new THREE.Group()
  const paint = S({ color, roughness: 0.32, metalness: 0.35 })
  const gloss = S({ color: '#0c0e11', roughness: 0.18, metalness: 0.45 })
  const orange = S({ color: '#c85414', roughness: 0.5, metalness: 0.25 })
  const dark = S({ color: '#14171b', roughness: 0.7 })
  const chrome = S({ color: '#c6ccd2', metalness: 0.92, roughness: 0.22 })
  const rubber = S({ color: '#111316', roughness: 0.96 })
  const leather = S({ color: '#222326', roughness: 0.95 })
  const glass = S({ color: '#1a2833', roughness: 0.12, metalness: 0.7 })
  const lamp = S({ color: '#fff4dc', emissive: '#fff0c8', emissiveIntensity: 0.55, roughness: 0.2 })
  const blue = S({ color: '#1d4f74', roughness: 0.75 })

  const lean = new THREE.Group(); g.add(lean)

  // ---- wheels: black tyres, orange five-spoke rims, hub and brake disc ------
  const makeWheel = (z) => {
    const w = new THREE.Group(); w.position.set(0, 0.36, z); lean.add(w)
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.062, 14, 34), rubber)
    tyre.rotation.y = Math.PI / 2; w.add(tyre)
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.034), rubber)
      t.position.set(0, Math.sin(a) * 0.352, Math.cos(a) * 0.352); t.rotation.x = -a; w.add(t)
    }
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.09, 18), orange); rim.rotation.z = Math.PI / 2; w.add(rim)
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.05, 0.34), orange)
      spoke.position.set(0, Math.sin(a) * 0.09, Math.cos(a) * 0.09); spoke.rotation.x = -a; w.add(spoke)
    }
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.012, 16), chrome)
    disc.rotation.z = Math.PI / 2; disc.position.x = 0.055; w.add(disc)
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.13, 12), dark); hub.rotation.z = Math.PI / 2; w.add(hub)
    w.userData.staticWheel = true
    return w
  }
  const wheelF = makeWheel(0.62), wheelR = makeWheel(-0.62)
  // Brake calipers and rear spring (orange, like the photo).
  bx(lean, 0.05, 0.09, 0.06, chrome, 0.09, 0.46, 0.62)
  for (let i = 0; i < 7; i++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.007, 5, 10), orange)
    coil.rotation.y = Math.PI / 2; coil.position.set(0.1, 0.42 + i * 0.035, -0.62); lean.add(coil)
  }

  // ---- frame, engine and tank ---------------------------------------------
  bx(lean, 0.14, 0.1, 0.9, dark, 0, 0.44, 0.02)
  const down = cyl(lean, 0.045, 0.055, 0.62, chrome, 0, 0.44, 0.42); down.rotation.x = 0.5
  for (const s of [-1, 1]) bx(lean, 0.035, 0.05, 0.58, dark, s * 0.11, 0.34, -0.34)
  sph(lean, 0.18, S({ color: '#3b4046', roughness: 0.45, metalness: 0.7 }), 0, 0.36, 0.02, 1, 0.95, 1.15)
  for (let i = 0; i < 8; i++) bx(lean, 0.28, 0.008, 0.19, chrome, 0, 0.28 + i * 0.032, 0.02)
  sph(lean, 0.12, dark, 0, 0.25, 0.02, 1.15, 0.55, 1.2)
  // Fuel tank with orange stripes and a vented panel.
  sph(lean, 0.24, paint, 0, 0.72, 0.24, 0.95, 0.78, 1.55)
  sph(lean, 0.16, paint, 0, 0.68, 0.46, 0.9, 0.6, 1.1)
  for (const s of [-1, 1]) bx(lean, 0.34, 0.012, 0.035, orange, s * 0.19, 0.82, 0.24).rotation.z = s * 0.06
  bx(lean, 0.09, 0.1, 0.02, orange, 0, 0.7, 0.49)
  cyl(lean, 0.05, 0.052, 0.03, chrome, 0, 0.87, 0.2, 12)
  // Stepped saddle with a pillion pad and a grab rail.
  sph(lean, 0.17, leather, 0, 0.85, -0.24, 0.92, 0.26, 1.55)
  sph(lean, 0.15, leather, 0, 0.9, -0.52, 0.9, 0.28, 1.1)
  bx(lean, 0.32, 0.028, 0.04, chrome, 0, 0.99, -0.6)
  sph(lean, 0.18, paint, 0, 0.83, -0.63, 1, 0.6, 1.15)
  bx(lean, 0.1, 0.06, 0.03, S({ color: '#a81c1c', emissive: '#4a0000' }), 0, 0.8, -0.75)

  // ---- front fairing, fork, headlamp and bars ------------------------------
  for (const s of [-1, 1]) {
    const leg = cyl(lean, 0.024, 0.028, 0.72, chrome, s * 0.09, 0.36, 0.58); leg.rotation.x = -0.22
    const gaiter = cyl(lean, 0.032, 0.032, 0.12, rubber, s * 0.09, 0.7, 0.5); gaiter.rotation.x = -0.22
    sph(lean, 0.2, gloss, s * 0.15, 0.91, 0.66, 0.6, 0.85, 0.8) // fairing wing
    bx(lean, 0.035, 0.012, 0.22, orange, s * 0.15, 0.89, 0.73)
  }
  const hl = sph(lean, 0.12, lamp, 0, 0.95, 0.72, 1.0, 0.9, 0.4)
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.012, 8, 20), gloss); bezel.position.set(0, 0.95, 0.75); lean.add(bezel)
  const fender = sph(lean, 0.3, paint, 0, 0.7, 0.62, 1, 0.18, 0.62); fender.rotation.x = -0.15
  const bars = new THREE.Group(); bars.position.set(0, 1.03, 0.5); lean.add(bars)
  cyl(bars, 0.032, 0.034, 0.07, dark, 0, -0.03, 0, 12)
  for (const s of [-1, 1]) {
    const bar = cyl(bars, 0.012, 0.013, 0.34, chrome, s * 0.15, 0, 0); bar.rotation.z = s * 1.35
    const grip = cyl(bars, 0.019, 0.018, 0.1, blue, s * 0.29, 0.025, 0); grip.rotation.z = s * 1.35
    const lever = bx(bars, 0.009, 0.01, 0.08, chrome, s * 0.25, -0.012, 0.045); lever.rotation.y = s * 0.3
    bx(bars, 0.04, 0.028, 0.034, dark, s * 0.18, 0.02, 0)
    const stalk = cyl(bars, 0.008, 0.008, 0.16, chrome, s * 0.3, 0.09, 0); stalk.rotation.z = s * 0.35
    sph(bars, 0.04, glass, s * 0.34, 0.21, 0, 0.5, 0.85, 1)
    sph(lean, 0.035, S({ color: '#d98a1e', emissive: '#5a2c00', emissiveIntensity: 0.4 }), s * 0.31, 0.9, 0.63, 1, 0.7, 0.6)
    bx(lean, 0.06, 0.025, 0.16, dark, s * 0.21, 0.4, -0.12) // footpeg
  }
  bx(bars, 0.24, 0.13, 0.08, dark, 0, -0.03, -0.09)
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.052, 16), glass); dial.position.set(0, 0.02, -0.135); dial.rotation.y = Math.PI; bars.add(dial)
  const fly = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.18), S({ color: '#8ba8b8', roughness: 0.12, transparent: true, opacity: 0.3, side: THREE.DoubleSide }))
  fly.position.set(0, 1.12, 0.64); fly.rotation.x = -0.28; lean.add(fly)

  // ---- exhaust, chain, stand, ignition and plate ---------------------------
  const pipe = cyl(lean, 0.045, 0.05, 0.72, chrome, 0.19, 0.3, -0.16); pipe.rotation.x = Math.PI / 2 - 0.12
  const can = cyl(lean, 0.075, 0.085, 0.3, dark, 0.2, 0.32, -0.52); can.rotation.x = Math.PI / 2
  bx(lean, 0.055, 0.014, 0.28, orange, 0.2, 0.4, -0.5) // heat shield
  bx(lean, 0.018, 0.018, 0.62, dark, 0.16, 0.34, -0.36) // chain
  const stand = new THREE.Group(); stand.position.set(-0.14, 0.12, -0.22); lean.add(stand)
  bx(stand, 0.012, 0.26, 0.012, chrome, 0, -0.13, 0); bx(stand, 0.03, 0.01, 0.02, dark, 0, -0.26, 0)
  const keyIgnition = new THREE.Group(); keyIgnition.position.set(0.18, 1.02, 0.5); bars.add(keyIgnition)
  bx(keyIgnition, 0.012, 0.006, 0.03, orange, 0, 0, 0)
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.1), new THREE.MeshBasicMaterial({ map: tex.sign('MP 04 5721', '#f0eee4', '#111', 384, 128, '700 52px Inter, sans-serif'), side: THREE.DoubleSide }))
  plate.position.set(0, 0.5, -0.76); plate.rotation.y = Math.PI; lean.add(plate)

  g.userData.lean = lean; g.userData.bars = bars; g.userData.headMesh = hl
  g.userData.wheelF = wheelF; g.userData.wheelR = wheelR
  g.userData.stand = stand; g.userData.keyIgnition = keyIgnition
  if (!riding) { lean.rotation.z = 0.14; lean.position.x = 0.08 }
  return g
}

function carModelProcedural(color = '#c8c8c8') {
  const g = new THREE.Group(), body = S({ color, roughness: 0.3, metalness: 0.5 }), glass = new THREE.MeshStandardMaterial({ color: '#0e1318', roughness: 0.1, metalness: 0.6 }), dark = S({ color: '#111' })
  bx(g, 1.7, 0.55, 3.9, body, 0, 0.35, 0); bx(g, 1.5, 0.5, 2.0, glass, 0, 0.9, -0.2); bx(g, 1.46, 0.06, 1.9, body, 0, 1.4, -0.2)
  for (const x of [-0.8, 0.8]) for (const z of [-1.25, 1.25]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 12), dark); w.rotation.z = Math.PI / 2; w.position.set(x, 0.33, z); g.add(w) }
  for (const x of [-0.6, 0.6]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.05), new THREE.MeshBasicMaterial({ color: '#fff3c8' })); h.position.set(x, 0.65, 1.96); g.add(h); const t = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.05), new THREE.MeshBasicMaterial({ color: '#b01010' })); t.position.set(x, 0.65, -1.96); g.add(t)
    // Wing mirrors on stalks, visible from the saddle.
    const stalk = cyl(g, 0.015, 0.015, 0.18, dark, x * 1.25, 1.0, 0.72, 6); stalk.rotation.z = x > 0 ? -0.35 : 0.35
    sph(g, 0.075, dark, x * 1.4, 1.1, 0.75, 1.3, 0.7, 0.8)
  }
  // Number plates, roof rails and wheel hubs make the traffic cars read as
  // real vehicles instead of textured boxes.
  const plate = (z, ry) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), new THREE.MeshBasicMaterial({ map: tex.sign('MH 04 AB 1234', '#f2f0e6', '#111', 384, 128, '700 54px Inter, sans-serif'), side: THREE.DoubleSide })); p.position.set(0, 0.45, z); p.rotation.y = ry; g.add(p) }
  plate(1.965, 0); plate(-1.965, Math.PI)
  for (const x of [-0.62, 0.62]) bx(g, 0.04, 0.05, 2.2, dark, x, 1.44, -0.2)
  for (const x of [-0.8, 0.8]) for (const z of [-1.25, 1.25]) {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.26, 10), S({ color: '#9ca1a6', metalness: 0.7, roughness: 0.35 })); hub.rotation.z = Math.PI / 2; hub.position.set(x * 1.01, 0.33, z); g.add(hub)
  }
  return g
}

// a plank with a nail: the scooter key hangs here (items.js handles taking it / hanging it back)
export function keyHook() {
  const g = new THREE.Group(), wd = new THREE.MeshStandardMaterial({ color: '#5a3d22', roughness: 1 }), iron = new THREE.MeshStandardMaterial({ color: '#8a8d92', metalness: 0.8, roughness: 0.4 })
  const plank = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.02), wd); g.add(plank)
  const nail = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 6), iron); nail.rotation.x = Math.PI / 2; nail.position.set(0, 0, 0.045); g.add(nail)
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 8), iron); head.rotation.x = Math.PI / 2; head.position.set(0, 0, 0.08); g.add(head)
  const key = keyModel() || new THREE.Group()
  if (!key.children.length) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.003, 6, 12), iron); ring.position.y = 0.0; key.add(ring)
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.07, 0.004), iron); blade.position.y = -0.05; key.add(blade)
    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.01), new THREE.MeshStandardMaterial({ color: '#c0161c', roughness: 0.6 })); bow.position.y = -0.095; key.add(bow)
  }
  // The GLB key is only ~4 mm thick: uniform scaling keeps it edge-on and
  // invisible. Thicken Y and add a bright tag so it reads on the wall.
  // Hang the blade downward instead of letting the key float horizontally.
  key.rotation.x = -Math.PI / 2
  key.position.set(0, -0.04, 0.085); key.scale.setScalar(1.5)
  g.add(key); g.userData.hook = true; g.userData.keyMesh = key
  return g
}

// ---- swappable models (see world/assets.js): a GLB in public/models/ replaces the procedural model; the
// procedural one is always the fallback. Wrappers keep every caller's signature and footprint unchanged.
const fitTo = (g, w, h, d) => { const z = g.userData.modelSize; if (!z) return g; g.scale.set(w ? w / z[0] : 1, h ? h / z[1] : 1, d ? d / z[2] : 1); return g }
export function sofa() { const m = assets.make('sofa'); if (!m) return sofaProcedural(); m.userData.modelFit = true; return m }
export function table(w = 1.4, d = 0.8, h = 0.75) {
  const m = assets.make('table'); if (!m) return tableProcedural(w, d, h)
  fitTo(m, w, h, d); m.userData.table = { w, d, h }; return m
}
export function truck() { const m = assets.make('truck'); if (!m) return truckProcedural(); return m }
export function carModel(color = '#c8c8c8') { const m = assets.make('car', { color }); return m || carModelProcedural(color) }
// The rideable scooter (riding = true) must keep its own spinning wheels / fork / key, so it stays procedural.
export function motorbike(color = '#1c1e22', riding = false) {
  // A rigged/animated bike GLB (bikeRigged.glb) takes over the rideable slot
  // when present; the procedural model below stays the fallback in every case.
  if (riding && assets.hasAnimated('bikeRigged')) {
    const a = assets.makeAnimated('bikeRigged')
    if (a) {
      // Source GLB is long on X; the game's bikes face +Z.
      a.root.rotation.y = -Math.PI / 2
      a.root.position.y = 0.55 // source is Y-centred (-0.55..0.55); wheels rest on the ground
      a.root.userData.lean = a.root; a.root.userData.headMesh = null
      a.root.userData.bones = a.bones; a.root.userData.parts = a.parts
      return a.root
    }
  }
  if (!riding) { const m = assets.make('bike', { color }); if (m) { m.userData.lean = m; m.userData.headMesh = null; return m } }
  return motorbikeProcedural(color, riding)
}

// ---- small props from /models (same fallback rule as above) ------------------------------------
function lighterProcedural() {
  const g = new THREE.Group(), body = S({ color: '#1857a8', roughness: 0.45, metalness: 0.2 }), steel = S({ color: '#b9bec2', metalness: 0.85, roughness: 0.3 }), red = S({ color: '#c62828' })
  bx(g, 0.024, 0.07, 0.014, body, 0, 0.035, 0)
  bx(g, 0.022, 0.012, 0.013, steel, 0, 0.076, 0)
  bx(g, 0.009, 0.009, 0.008, red, 0, 0.085, 0.006)
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.005, 10), steel); wheel.rotation.z = Math.PI / 2; wheel.position.set(0, 0.082, -0.005); g.add(wheel)
  return g
}
export function lighter() { return assets.make('lighter', { color: '#1857a8' }) || lighterProcedural() }

function tyreProcedural() {
  const g = new THREE.Group(), rubber = S({ color: '#141414', roughness: 0.95 })
  const m = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.09, 8, 18), rubber); m.rotation.x = Math.PI / 2; g.add(m)
  return g
}
export function tyreModel() { return assets.make('tyre') || tyreProcedural() }

function mugProcedural() {
  const g = new THREE.Group(), c = S({ color: '#d8d2c2', roughness: 0.5 })
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.042, 0.1, 14), c); m.position.y = 0.05; g.add(m)
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 6, 12, Math.PI * 1.4), c); h.position.set(0.055, 0.055, 0); h.rotation.y = Math.PI / 2; g.add(h)
  return g
}
export function mugModel() { return assets.make('mug') || mugProcedural() }
export function tvSet(on = false) {
  const m = assets.make('tv'); if (!m) return tvSetProcedural(on)
  // The GLB already has its own casing; only add a thin lit screen so nothing doubles.
  const scr = bx(m, 1.1, 0.68, 0.006, new THREE.MeshBasicMaterial({ color: on ? '#587a96' : '#0a0d10' }), 0, 0.07, 0.068)
  m.userData.screen = scr
  return m
}
export function streetModel() { return assets.make('street') || new THREE.Group() }
export function fenceModel() { return assets.make('fence') || new THREE.Group() }

// Extra vehicle bodies for traffic variety. All fall back to the primary slot.
export function carAltModel(color = '#c8c8c8') { return assets.make('carAlt', { color }) || assets.make('car', { color }) || carModelProcedural(color) }
export function carUnpaintedModel(color = '#c8c8c8') { return assets.make('carUnpainted', { color }) || assets.make('car', { color }) || carModelProcedural(color) }
export function bikeSimpleModel(color = '#1c1e22') { return assets.make('bikeSimple', { color }) || assets.make('bike', { color }) || motorbikeProcedural(color, false) }
export function suzukiModel() { return assets.make('bikeSuzuki') || assets.make('bike') || null }
// Parked/prop bikes cycle through every available bike body so a row of bikes
// does not look like copies of one model. Falls back to the procedural bike.
export function parkedBike(i = 0) {
  const slots = ['bikeSuzuki', 'bike', 'bikeSimple']
  for (let k = 0; k < slots.length; k++) {
    const m = assets.make(slots[(i + k) % slots.length]); if (m) return m
  }
  return motorbikeProcedural('#1c1e22', false)
}

// Imported animals. Both sources are rigged, but the converter bakes the rest
// pose into a static low-poly GLB (the game's existing animals are static too),
// so the joint hierarchy is not needed at runtime.
export function cow() {
  const m = assets.make('cow'); if (!m) return cowProcedural()
  m.rotation.y = -Math.PI / 2 // source length is on X; every caller expects +Z like the procedural cow
  return m
}
export function dogModel() { return assets.make('dog') || dogProceduralModel() }

// Scooter / pocket key from the USDZ source. makeKeyMesh() in viewmodel.js uses
// the same slot so the hook, ignition, pocket and hand all show one key model.
// Procedural scooter key (the 3D key model was removed). Built from a red bow,
// a metal ring and a toothed blade so it reads clearly in hand and on the wall.
export function keyModel() {
  const g = new THREE.Group()
  const steel = S({ color: '#c4c9ce', metalness: 0.9, roughness: 0.28 })
  const red = S({ color: '#d83232', roughness: 0.45, metalness: 0.1 })
  const dark = S({ color: '#1b1e22', roughness: 0.7 })
  // Bow: a rounded red plastic head with a hole and a small badge.
  const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.01, 16), red)
  bow.rotation.x = Math.PI / 2; bow.position.z = 0.028; g.add(bow)
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 12), dark)
  hole.rotation.x = Math.PI / 2; hole.position.z = 0.028; g.add(hole)
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.011), steel); badge.position.set(0, 0.018, 0.028); g.add(badge)
  // Shoulder, shaft and a blade with a row of teeth.
  bx(g, 0.016, 0.008, 0.016, steel, 0, 0, 0.014)
  bx(g, 0.008, 0.005, 0.038, steel, 0, 0, -0.014)
  for (let i = 0; i < 4; i++) bx(g, 0.006, 0.005, 0.005, steel, 0, -0.005, -0.03 - i * 0.008)
  // Key ring on the bow.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.003, 6, 16), steel)
  ring.position.set(0, 0, 0.05); ring.rotation.y = 0.2; g.add(ring)
  return g
}

// Rigged human from models/human/humanRigged.glb (idle / walk clips).
// Returns the handle { root, mixer, bones } so the caller can re-parent it.
export function humanModel(action = 'idle') {
  // Mixamo clips cover walk/run/talk/dance/crouch/trip/fall; Adam's textured rig
  // is the fallback (and the nicer look for the default idle in character select).
  const useMixamo = action !== 'idle' && assets.hasAnimated('mixamoHuman')
  const slot = useMixamo ? 'mixamoHuman' : 'humanRigged'
  const a = assets.makeAnimated(slot, { action }); if (!a) return null
  const outer = new THREE.Group()
  if (!useMixamo) a.root.rotation.x = -Math.PI / 2 // Adam exports Z-up; Mixamo is already Y-up
  outer.add(a.root)
  return { ...a, root: outer, clip: action, slot }
}

// Walkable areas: union of corridors (trails/roads), discs (clearings), rects (yards/rooms) + obstacle colliders.
import { nearestOnPoly } from '../core/util.js'

// Spatial hash cell size for obstacle circles. A forest level can register
// thousands of tree trunks; checking them all for every mover every frame was
// the single biggest CPU cost in camp (2722 circles x 2 passes x every actor).
const CELL = 8
const cellKey = (cx, cz) => cx + ',' + cz

export class Walk {
  constructor() {
    this.corr = []; this.discs = []; this.rects = []; this.circles = []; this.boxes = []
    this.free = false; this.bound = null; this.lastClamp = false
    this._grid = null; this._gridDirty = false
  }
  corridor(pts, hw, name = '') { pts = pts.map(p => (Array.isArray(p) ? { x: p[0], z: p[1] } : p)); const c = { pts, hw, name, off: false }; this.corr.push(c); return c }
  set(name, on) { for (const c of this.corr) if (c.name === name) c.off = !on; for (const c of this.discs) if (c.name === name) c.off = !on; for (const c of this.rects) if (c.name === name) c.off = !on }
  disc(x, z, r, name = '') { const d = { x, z, r, name, off: false }; this.discs.push(d); return d }
  rect(x0, z0, x1, z1, name = '') { const r = { name, off: false, x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) }; this.rects.push(r); return r }
  circle(x, z, r) { const c = { x, z, r }; this.circles.push(c); this._gridDirty = true; return c }
  box(x0, z0, x1, z1) { const b = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) }; this.boxes.push(b); return b }
  // Move the whole walkable layout so a level can be placed next to another.
  translate(dx, dz) {
    for (const c of this.corr) for (const p of c.pts) { p.x += dx; p.z += dz }
    for (const d of this.discs) { d.x += dx; d.z += dz }
    for (const r of this.rects) { r.x0 += dx; r.x1 += dx; r.z0 += dz; r.z1 += dz }
    for (const c of this.circles) { c.x += dx; c.z += dz }
    for (const b of this.boxes) { b.x0 += dx; b.x1 += dx; b.z0 += dz; b.z1 += dz }
    if (this.bound) { this.bound.x0 += dx; this.bound.x1 += dx; this.bound.z0 += dz; this.bound.z1 += dz }
    this._gridDirty = true
    return this
  }
  // Rebuild the circle hash once after the level finished registering obstacles.
  _regrid() {
    const g = new Map()
    for (const c of this.circles) {
      const r = c.r || 0
      const x0 = Math.floor((c.x - r) / CELL), x1 = Math.floor((c.x + r) / CELL)
      const z0 = Math.floor((c.z - r) / CELL), z1 = Math.floor((c.z + r) / CELL)
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const k = cellKey(cx, cz), list = g.get(k)
        if (list) list.push(c); else g.set(k, [c])
      }
    }
    let maxR = 0
    for (const c of this.circles) if (c.r > maxR) maxR = c.r
    this._grid = g; this._gridMaxR = maxR; this._gridDirty = false
  }
  // Circles that can possibly touch this point. Reasks each resolve pass so a
  // push out of one trunk finds neighbours in the next cell.
  _near(x, z, reach) {
    if (this._gridDirty || !this._grid) this._regrid()
    const r = Math.max(1, Math.ceil(reach / CELL))
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL)
    const seen = new Set(), out = []
    for (let i = cx - r; i <= cx + r; i++) for (let j = cz - r; j <= cz + r; j++) {
      const list = this._grid.get(cellKey(i, j))
      if (list) for (const c of list) if (!seen.has(c)) { seen.add(c); out.push(c) }
    }
    return out
  }
  // signed distance to the walkable union (negative = inside), plus the nearest allowed point
  query(x, z, rad = 0) {
    if (this.free) return { d: -1, x, z }
    let best = 1e9, bx = x, bz = z
    for (const c of this.corr) {
      if (c.off) continue
      const n = nearestOnPoly(c.pts, x, z), a = c.hw - rad, d = n.d - a
      if (d < best) { best = d; if (d > 0) { const k = a / (n.d || 1); bx = n.x + (x - n.x) * k; bz = n.z + (z - n.z) * k } else { bx = x; bz = z } }
    }
    for (const c of this.discs) {
      if (c.off) continue
      const dd = Math.hypot(x - c.x, z - c.z), a = c.r - rad, d = dd - a
      if (d < best) { best = d; if (d > 0) { const k = a / dd; bx = c.x + (x - c.x) * k; bz = c.z + (z - c.z) * k } else { bx = x; bz = z } }
    }
    for (const r of this.rects) {
      if (r.off) continue
      const cx = Math.min(Math.max(x, r.x0 + rad), r.x1 - rad), cz = Math.min(Math.max(z, r.z0 + rad), r.z1 - rad)
      const d = Math.hypot(x - cx, z - cz) - 0
      const dd = (cx === x && cz === z) ? -1 : d
      if (dd < best) { best = dd; bx = cx; bz = cz }
    }
    return { d: best, x: bx, z: bz }
  }
  dist(x, z) { return this.query(x, z, 0).d }
  resolve(p, rad = 0.35) {
    this.lastClamp = false
    // Open world: free-roam levels have no invisible wall. Their `bounds` only
    // describe where scenery was scattered; clamping the player to that box was
    // what made the camp / forest feel like a corridor with an abrupt edge.
    // Only enforce bounds on non-free levels (road corridor, interiors, etc.)
    if (this.bound && !this.free) {
      const b = this.bound
      if (p.x < b.x0 + rad) { p.x = b.x0 + rad; this.lastClamp = true }
      if (p.x > b.x1 - rad) { p.x = b.x1 - rad; this.lastClamp = true }
      if (p.z < b.z0 + rad) { p.z = b.z0 + rad; this.lastClamp = true }
      if (p.z > b.z1 - rad) { p.z = b.z1 - rad; this.lastClamp = true }
    }
    const q = this.query(p.x, p.z, rad)
    if (q.d > 0) { p.x = q.x; p.z = q.z }
    // Reach covers the largest circle plus the actor radius and a nudge into
    // the neighbouring cell (tree trunks here are ~0.5 m across).
    const reach = Math.max(4, this._gridMaxR || 0) + rad + 1
    for (let it = 0; it < 2; it++) {
      for (const c of this._near(p.x, p.z, reach)) {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + rad
        if (d < m) { const k = m / (d || 1e-4); p.x = c.x + (d ? dx * k : m); p.z = c.z + (d ? dz * k : 0) }
      }
      for (const b of this.boxes) {
        if (p.x > b.x0 - rad && p.x < b.x1 + rad && p.z > b.z0 - rad && p.z < b.z1 + rad) {
          const l = p.x - (b.x0 - rad), r = (b.x1 + rad) - p.x, t = p.z - (b.z0 - rad), bt = (b.z1 + rad) - p.z, m = Math.min(l, r, t, bt)
          if (m === l) p.x = b.x0 - rad; else if (m === r) p.x = b.x1 + rad; else if (m === t) p.z = b.z0 - rad; else p.z = b.z1 + rad
        }
      }
    }
    return p
  }
}

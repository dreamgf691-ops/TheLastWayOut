// Lightweight rigid-body layer for loose props (phone, key, lighter, mug...).
// The vehicle already uses cannon-es directly; this gives small objects real
// gravity, resting contact and a little bounce instead of floating in place.
import * as CANNON from 'cannon-es'

export const physics = {
  G: null, props: [],

  init(G) { this.G = G; this.props = [] },

  // Drop a mesh onto a small static platform at `floorY` and sync it each frame.
  addProp(mesh, { size = [0.06, 0.012, 0.09], mass = 0.2, floorY = 0, restitution = 0.12 } = {}) {
    if (!this.G || !mesh) return null
    // Rolling levels raise the visual ground but the physics plane stays at 0;
    // for ground-level props use the level height so they don't float or sink.
    const L = this.G.level
    if (floorY === 0 && L && L.groundY) floorY = L.groundY(mesh.position.x, mesh.position.z)
    const w = this.G.world, groups = this.G.groups || { GROUND: 1, STATIC: 2, VEHICLE: 4, PROP: 8 }
    const body = new CANNON.Body({
      mass, material: this.G.mat.prop, allowSleep: true,
      collisionFilterGroup: groups.PROP,
      collisionFilterMask: groups.GROUND | groups.STATIC | groups.VEHICLE | groups.PROP,
      linearDamping: 0.15, angularDamping: 0.4
    })
    body.addShape(new CANNON.Box(new CANNON.Vec3(size[0], size[1], size[2])))
    body.position.set(mesh.position.x, floorY + size[1] + 0.02, mesh.position.z)
    body.quaternion.setFromEuler(0, mesh.rotation.y || 0, 0)
    w.addBody(body)

    // A small static patch, so props rest on their table/bed instead of the floor.
    const patch = new CANNON.Body({ mass: 0, material: this.G.mat.ground, collisionFilterGroup: groups.GROUND })
    patch.addShape(new CANNON.Box(new CANNON.Vec3(Math.max(0.4, size[0] * 4), 0.02, Math.max(0.4, size[2] * 4))))
    patch.position.set(mesh.position.x, floorY - 0.02, mesh.position.z)
    w.addBody(patch)

    const entry = { mesh, body, patch, offsetY: 0 }
    this.props.push(entry)
    return body
  },

  // Nudge a prop (e.g. when the player drops or picks it up).
  nudge(mesh, impulse) {
    const p = this.props.find(x => x.mesh === mesh)
    if (p) p.body.applyImpulse(new CANNON.Vec3(impulse?.x || 0, impulse?.y || 0.2, impulse?.z || 0))
  },

  removeProp(mesh) {
    const i = this.props.findIndex(x => x.mesh === mesh)
    if (i < 0) return
    const p = this.props[i]
    this.G.world.removeBody(p.body); this.G.world.removeBody(p.patch)
    this.props.splice(i, 1)
  },

  clear() {
    if (!this.G) return
    for (const p of this.props) { this.G.world.removeBody(p.body); this.G.world.removeBody(p.patch) }
    this.props = []
  },

  update() {
    for (const p of this.props) {
      if (!p.mesh.parent) continue
      // Prefer Cannon's interpolated transform for smooth motion on displays
      // running faster than the fixed physics rate.
      const pos = p.body.interpolatedPosition || p.body.position
      const q = p.body.interpolatedQuaternion || p.body.quaternion
      p.mesh.position.set(pos.x, pos.y, pos.z)
      p.mesh.quaternion.set(q.x, q.y, q.z, q.w)
    }
  }
}

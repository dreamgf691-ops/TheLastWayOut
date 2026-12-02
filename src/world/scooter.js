// Scooter: visual model + cannon-es RaycastVehicle (real suspension / friction / mass)
import * as THREE from 'three'
import * as CANNON from 'cannon-es'
import { tex } from './textures.js'
import { clamp, damp } from '../core/util.js'
import { makeKeyMesh } from './viewmodel.js'
import { motorbike, ridingHelmet, mergeStaticMeshes } from './build.js'
import { disposeResource, disposeTree } from '../core/resources.js'

const M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.1, ...o })
// scratch objects reused by the per-frame physics helpers
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0)
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3()
const _e = new THREE.Euler()
// scratch vectors for the swept-collision ray (no per-frame allocations)
const _rayFrom = new CANNON.Vec3(), _rayTo = new CANNON.Vec3()

export class Scooter {
  /** Last ridden position, for Walk.sweep. Cleared by place() so a teleport is never swept across. @type {{x:number,z:number,t:number} | null} */
  _walkPrev = null
  constructor(G, color = '#1c1e22') {
    this.G = G; this.punctured = false; this.parked = true; this.steer = 0; this.steerValue = 0; this.lean = 0; this.wheelSpin = 0
    this.root = new THREE.Group(); this.lean_g = new THREE.Group(); this.root.add(this.lean_g)
    // cheap contact shadow — grounds the bike without a second render pass
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1.0, 18), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }))
    this.shadow.rotation.x = -Math.PI / 2; G.scene.add(this.shadow)
    const dark = M({ color: '#161616', roughness: 0.8 }), chrome = M({ color: '#b8bcc0', metalness: 0.9, roughness: 0.25 })
    const mk = (geo, mat, x, y, z, p = this.lean_g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m }
    // forward = +Z — the player rides the same motorbike model Chacha works on.
    const bike = motorbike(color, true)
    // A rigged bike GLB may not expose a `lean` group; guard so it can still be used.
    if (bike.userData.lean) bike.userData.lean.children.forEach(c => { if (c.userData && c.userData.staticWheel) c.visible = false }) // hide static wheels; spinning physics wheels below
    mergeStaticMeshes(bike, [bike.userData.headMesh]) // collapse the small body details into a few draw calls
    this.lean_g.add(bike)
    this.bars = bike.userData.bars || null // handlebars + mirrors turn with the fork
    this.bikeStand = bike.userData.stand || null
    this.bikeKey = bike.userData.keyIgnition || null
    this.bones = bike.userData.bones || null // rigged bike: Steer / Wheels / Stand / Key
    this.spinAxis = bike.userData.spinAxis || 'y' // GLB bikes spin on Z; the old rig used Y
    this.parts = bike.userData.parts || {}
    this.rigged = !!this.bones
    this.headMesh = bike.userData.headMesh
    if (this.headMesh) this.headMesh.material.emissiveIntensity = 0
    this.headGlow = this.parts.HeadlightGlow || null
    // number plate + tail light
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.09), new THREE.MeshStandardMaterial({ map: tex.sign('MP 04 NN 5721', '#f3f3f0', '#111', 512, 128, '700 62px Inter, sans-serif') })); plate.position.set(0, 0.33, -0.705); plate.rotation.y = Math.PI; this.lean_g.add(plate)
    mk(new THREE.BoxGeometry(0.07, 0.07, 0.03), new THREE.MeshStandardMaterial({ color: '#600', emissive: '#f00', emissiveIntensity: 0.25 }), 0, 0.5, -0.7)
    // helmet hanging from the rear holder / mirror by its chin strap
    const hm = ridingHelmet('#c02020')
    hm.scale.setScalar(0.92)
    if (hm.userData.visor) hm.userData.visor.rotation.x = -0.95 // visor up while hung
    hm.position.set(0, 1.12, -0.42); hm.rotation.set(0.1, 0, 0.2); hm.visible = false
    this.lean_g.add(hm); this.bikeHelmet = hm
    this.setHelmet(!!G.helmetOnBike)
    // kickstand — folds away when riding / pushing, drops when parked
    const st = new THREE.Group()
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.62, 8), M({ color: '#6b6f74', metalness: 0.8, roughness: 0.35 }))
    rod.position.y = -0.28; st.add(rod)
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.05, 8), M({ color: '#3a3d40' }))
    tip.position.y = -0.58; st.add(tip)
    st.position.set(-0.18, 0.44, -0.48)
    this.lean_g.add(st); this.stand = st
    if (this.bikeStand) st.visible = false // the bike's own articulated stand is used
    this.standT = 1; this.standTarget = 1 // parked on its stand until mounted / pushed
    // ignition key (shown while the key is in)
    // Ignition sits on the right switch pod, not floating above the bars.
    { const fx = this.keyFix = new THREE.Group(); fx.position.set(0.19, 1.1, 0.5); fx.rotation.set(0, 0, -0.25); const inner = new THREE.Group(); inner.add(makeKeyMesh()); fx.add(inner); fx.userData.inner = inner; fx.visible = false; this.lean_g.add(fx); if (this.bikeKey) fx.visible = false }
    // hook for tiffin/bag
    mk(new THREE.BoxGeometry(0.02, 0.06, 0.04), chrome, 0, 0.75, 0.3)
    // front fork + wheel
    this.fork = new THREE.Group(); this.fork.position.set(0, 0.95, 0.5); this.lean_g.add(this.fork)
    mk(new THREE.CylinderGeometry(0.018, 0.018, 0.78, 8), chrome, 0.08, -0.4, 0.04, this.fork); mk(new THREE.CylinderGeometry(0.018, 0.018, 0.78, 8), chrome, -0.08, -0.4, 0.04, this.fork)
    this.wheelF = this._wheel(this.fork, 0, -0.74, 0.06); this.wheelR = this._wheel(this.lean_g, 0, 0.21, -0.62)
    // The rigged bike has its own wheels/fork/stand/key — hide the procedural
    // duplicates (they still exist for the physics suspension raycasts).
    if (this.rigged) {
      this.fork.visible = false; this.wheelF.visible = false; this.wheelR.visible = false
      st.visible = false; this.keyFix.visible = false
      if (this.headGlow) this.headGlow.visible = false
      // The rig's generated ignition-key parts sit at the steering head and
      // read as a floating fob in first-person. Hide the pivot (its rotation
      // still animates harmlessly); the readable key lives in the world items.
      if (this.bones && this.bones.Key) this.bones.Key.visible = false
    }
    // physics
    const w = G.world, g = G.groups || { GROUND: 1, STATIC: 2, VEHICLE: 4, PROP: 8 }
    this.chassis = new CANNON.Body({ mass: 160, material: G.mat.vehicle, allowSleep: false, linearDamping: 0.06, angularDamping: 0.55, collisionFilterGroup: g.VEHICLE, collisionFilterMask: g.GROUND | g.STATIC | g.PROP })
    this.chassis.addShape(new CANNON.Box(new CANNON.Vec3(0.2, 0.15, 0.85)), new CANNON.Vec3(0, -0.12, 0)); this.chassis.angularFactor.set(0.12, 1, 0.12)
    this.chassis.position.set(0, 0.40, 0) // settled ride height; see place()
    this.vehicle = new CANNON.RaycastVehicle({ chassisBody: this.chassis, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 })
    // Better suspension: softer spring (28 vs 38) + longer travel absorbs bumpy
    // forest tracks without pogo. Higher damping values (5.5/7.0) kill oscillation.
    // frictionSlip 3.6 gives grip on dirt without making mud uncontrollable.
    const o = { radius: 0.21, directionLocal: new CANNON.Vec3(0, -1, 0), axleLocal: new CANNON.Vec3(-1, 0, 0), suspensionStiffness: 28, suspensionRestLength: 0.3, frictionSlip: 3.6, dampingRelaxation: 5.5, dampingCompression: 7.0, maxSuspensionForce: 1.2e5, rollInfluence: 0.01, maxSuspensionTravel: 0.34, customSlidingRotationalSpeed: -30, useCustomSlidingRotationalSpeed: true }
    ;[[0.24, 0.62], [-0.24, 0.62], [0.24, -0.62], [-0.24, -0.62]].forEach(([x, z]) => this.vehicle.addWheel({ ...o, chassisConnectionPointLocal: new CANNON.Vec3(x, 0.02, z) }))
    this.vehicle.addToWorld(w)
    // swept collision + impact feedback: cannon has no built-in CCD, so at speed
    // we raycast the chassis' last position → current position and stop at solids.
    this._lastPos = this.chassis.position.clone()
    this._ray = new CANNON.RaycastResult()
    this._hitT = 0
    this.chassis.addEventListener('collide', (e) => {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal())
      this._impact(v, this.chassis.position)
    })
    // Aim the headlight straight down the road (+Z). The old target dropped to
    // y=0.5 by z=6, so the cone lit the tank and handlebars in first-person.
    this.headLight = new THREE.SpotLight('#fff1cf', 0, 55, 0.42, 0.6, 1.4); this.headLight.position.set(0, 0.98, 0.72); this.headTarget = new THREE.Object3D(); this.headTarget.position.set(0, 0.98, 8); this.lean_g.add(this.headLight, this.headTarget); this.headLight.target = this.headTarget
    // Rider hip + pillion anchors sit ON the saddle surface. Measured against
    // the model by raycasting the seat top at each z (z=-0.30 → local y 0.80,
    // z=-0.58 → 0.87; the saddle lofts upward toward the tail). lean_g carries a
    // -0.34 m offset, so these land the anchors on the leather, not in the body.
    this.sit = new THREE.Object3D(); this.sit.position.set(0, 0.80, -0.30); this.lean_g.add(this.sit)    // rider hip
    this.pillion = new THREE.Object3D(); this.pillion.position.set(0, 0.87, -0.58); this.lean_g.add(this.pillion)
    // Rider eye line: at face height over the bars — low enough to feel on the
    // bike, high enough that the seat does not fill the bottom of the screen.
    this.eye = new THREE.Object3D(); this.eye.position.set(0, 1.43, -0.06); this.lean_g.add(this.eye)
    this.brake = 0; this.throttle = 0; this.vehicle.wheelInfos.forEach((wi, i) => this.vehicle.setBrake(60, i))
    this.light(false)
  }
  _wheel(parent, x, y, z) {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g)
    const rubber = M({ color: '#14171a', roughness: 0.96 })
    const metal = M({ color: '#aab0b6', metalness: 0.85, roughness: 0.3 })
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.052, 14, 30), rubber); tyre.rotation.y = Math.PI / 2; tyre.castShadow = true; g.add(tyre)
    // tread blocks so the wheel does not read as a smooth doughnut
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.018, 0.024), rubber)
      t.position.set(0, Math.sin(a) * 0.213, Math.cos(a) * 0.213); t.rotation.x = -a; g.add(t)
    }
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.075, 18), metal); rim.rotation.z = Math.PI / 2; g.add(rim)
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.008, 16), metal); disc.rotation.z = Math.PI / 2; disc.position.x = 0.045; g.add(disc)
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.016, 0.19), metal)
      sp.position.set(0, Math.sin(a) * 0.07, Math.cos(a) * 0.07); sp.rotation.x = -a; g.add(sp)
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.1, 12), M({ color: '#31363c', metalness: 0.6 })); hub.rotation.z = Math.PI / 2; g.add(hub)
    // Everything except the rim/hub spins; `inner` is rotated by the speed code.
    const inner = new THREE.Group()
    for (const c of [...g.children]) inner.add(c)
    g.add(inner); g.userData.inner = inner
    return g
  }
  setHelmet(on) { if (this.bikeHelmet) this.bikeHelmet.visible = !!on }
  setStand(on) {
    if (!!this.standTarget === !!on) return
    this.standTarget = on ? 1 : 0
    if (this.G && this.G.audio && this.G.audio.metalClack) this.G.audio.metalClack(this.chassis.position)
  }
  light(on) {
    this.headLight.intensity = on ? 18 : 0
    if (this.headMesh) this.headMesh.material.emissiveIntensity = on ? 2 : 0
    if (on) this.flashHeadlight()
    else if (this.headGlow) this.headGlow.visible = false
    this.lightOn = on
  }
  // A short flicker when the ignition/light comes on, like a real bulb warming.
  flashHeadlight() { this._flashT = 0.42 }
  place(x, z, yaw = 0) {
    // The physics ground is a flat plane at y=0; sync() adds the level's visual
    // groundY when drawing the bike. Place the body at its SUSPENSION-SETTLED
    // height (0.40) — the old 0.62 made it visibly drop ~0.2 m on placement.
    // Adding groundY here would double-count and lift the model off the terrain.
    const c = this.chassis; c.position.set(x, 0.40, z); c.velocity.set(0, 0, 0); c.angularVelocity.set(0, 0, 0); c.quaternion.setFromEuler(0, yaw, 0); this.steer = 0; this.lean = 0
    // Keep interpolation in sync after a teleport, otherwise the render would
    // glide from the old spot to the new one for a frame.
    if (c.interpolatedPosition) c.interpolatedPosition.copy(c.position)
    if (c.interpolatedQuaternion) c.interpolatedQuaternion.copy(c.quaternion)
    if (c.previousPosition) c.previousPosition.copy(c.position)
    if (c.previousQuaternion) c.previousQuaternion.copy(c.quaternion)
    // Reset the swept-collision ray origin too — otherwise the next drive()
    // sees a huge jump from the old position and snaps the bike back there.
    if (this._lastPos) this._lastPos.copy(c.position); else this._lastPos = c.position.clone()
    this._hitT = 0
    this._walkPrev = null // a teleport must not be swept across
  }
  get yaw() { const q = this.chassis.quaternion; _q.set(q.x, q.y, q.z, q.w); return _e.setFromQuaternion(_q, 'YXZ').y }
  get speed() { return this.vehicle.currentVehicleSpeedKmHour / 3.6 }
  fwd() { const y = this.yaw; return new THREE.Vector3(Math.sin(y), 0, Math.cos(y)) }
  setPunctured(v) { this.punctured = v; const s = v ? 0.55 : 1; this.wheelR.scale.set(1, s, 1); this.wheelR.position.y = v ? 0.17 : 0.21 }
  stabilize(dt) {
    const q = this.chassis.quaternion, qq = _q.set(q.x, q.y, q.z, q.w)
    const up = _v1.set(0, 1, 0).applyQuaternion(qq)
    const ax = _v2.crossVectors(up, _up) // axis that rotates up -> world up
    const k = 40, av = this.chassis.angularVelocity
    av.x += ax.x * k * dt; av.z += ax.z * k * dt
    av.x *= 1 - Math.min(1, 6 * dt); av.z *= 1 - Math.min(1, 6 * dt)
  }
  uprightCheck(dt) {
    this.stabilize(dt)
    const q = this.chassis.quaternion
    const up = _v1.set(0, 1, 0).applyQuaternion(_q.set(q.x, q.y, q.z, q.w))
    if (up.y < 0.6) {
      this._tip = (this._tip || 0) + dt
      // Give the player a moment to see the fall, then set the bike back on its
      // wheels with audible/visual feedback so the recovery isn't a silent snap.
      if (this._tip > 0.9) {
        const p = this.chassis.position
        this.place(p.x, p.z, this.yaw)
        this._tip = 0
        const G = this.G
        if (G && G.audio && G.audio.thud) G.audio.thud(p, 0.5)
        if (G && G.camShake) G.camShake(0.35)
      }
    } else this._tip = 0
  }
  _impact(v, pos) {
    if (v < 3 || performance.now() - (this._hitT || 0) < 300) return
    this._hitT = performance.now()
    const G = this.G
    if (G.audio && G.audio.thud) G.audio.thud(pos || this.chassis.position, clamp(v / 18, 0.25, 1))
    if (G.camShake) G.camShake(clamp(v / 32, 0.15, 0.8))
  }
  // Continuous collision detection: the chassis moves up to ~0.35 m per 120 Hz
  // step at top speed. Raycasting the travelled segment catches thin walls that
  // a discrete narrowphase would tunnel through.
  sweep(dt) {
    const c = this.chassis, prev = this._lastPos
    if (!prev) return
    const dx = c.position.x - prev.x, dy = c.position.y - prev.y, dz = c.position.z - prev.z
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (dist < 0.07 || dist / Math.max(dt, 1e-3) < 12) return
    const g = this.G.groups || { GROUND: 1, STATIC: 2, VEHICLE: 4, PROP: 8 }
    _rayFrom.set(prev.x, prev.y + 0.05, prev.z); _rayTo.set(c.position.x, c.position.y + 0.05, c.position.z)
    this._ray.reset()
    // Solid walls get a hard stop. Loose PROP bodies are soft obstacles: they
    // still get nudged by the narrowphase, but at speed we brake instead of
    // tunnelling straight through them.
    this.G.world.raycastClosest(_rayFrom, _rayTo, { collisionFilterMask: g.STATIC | g.PROP, skipBackfaces: true }, this._ray)
    if (!this._ray.hasHit || !this._ray.body || this._ray.body === c) return
    const soft = this._ray.body.collisionFilterGroup === g.PROP
    const n = this._ray.hitNormalWorld, p = this._ray.hitPointWorld
    c.position.set(p.x + n.x * (soft ? 0.55 : 0.4), c.position.y, p.z + n.z * (soft ? 0.55 : 0.4))
    const v = c.velocity, vn = v.x * n.x + v.z * n.z
    if (vn < 0) { v.x -= (soft ? 0.9 : 1.4) * vn * n.x; v.z -= (soft ? 0.9 : 1.4) * vn * n.z }
    v.x *= soft ? 0.25 : 0.5; v.z *= soft ? 0.25 : 0.5
    this._impact(Math.abs(vn), p)
    if (soft && this._ray.body.mass > 0) {
      // shove the loose prop along the hit direction so it visibly tumbles
      const push = new CANNON.Vec3(-n.x * Math.abs(vn) * 1.6, 1.2, -n.z * Math.abs(vn) * 1.6)
      this._ray.body.applyImpulse(push, this._ray.body.position)
    }
  }
  // controls: throttle -1..1, steer -1..1, brake bool, maxSpeed m/s
  drive(dt, throttle, steer, brake, maxSpeed = 42) {
    this.sweep(dt)
    const v = this.vehicle, c = this.chassis, sp = this.speed, asp = Math.abs(sp), av = c.angularVelocity
    this.parked = false
    // grip follows the ground: mud and wet tarmac let the tyres slide more
    const L = this.G.level
    const surf = L && L.surface ? L.surface(c.position.x, c.position.z) : 'dirt'
    const slip = (surf === 'mud' || surf === 'water' || surf === 'wet') ? 2.3 : 4.2
    for (const w of v.wheelInfos) w.frictionSlip = slip
    // A bike's bars should be progressive, not a hair-trigger. Keyboard input is
    // digital, so keep the low-speed lock modest and taper it early; the bars
    // ease in instead of snapping to full lock in a couple of frames.
    const maxSteer = 0.5 - 0.2 * clamp(asp / 18, 0, 1)
    this.steer = damp(this.steer, steer * maxSteer, 7, dt)
    const sv = -this.steer // steering stays consistent in reverse (S+A / S+D)
    this.steerValue = sv // the bars render exactly what the physics uses (including reverse)
    v.setSteeringValue(sv, 0); v.setSteeringValue(sv, 1)
    // A scooter does not jump to 100 km/h: torque falls away as speed builds,
    // and the player's throttle is eased in the game loop. Backing is weak and
    // capped, and the bars invert in reverse so it does not feel broken.
    const top = Math.min(maxSpeed, 28) // respect surface caps instead of a hard 22 m/s wall
    let f = 0
    if (throttle > 0 && sp < top) f = throttle * 260 * (1 - Math.pow(clamp(sp / top, 0, 1), 2) * 0.8)
    else if (throttle < 0) {
      if (sp > 0.5) { v.wheelInfos.forEach((w, i) => v.setBrake(10, i)); f = 0 }
      else if (sp > -2.8) f = throttle * 76 // gentle, capped reverse — no sudden backward lurch
    }
    const sign = this.G.cfg.engineSign
    ;[2, 3].forEach(i => v.applyEngineForce(f * sign * (this.punctured ? 0.7 : 1), i))
    const bf = brake ? 8 + Math.abs(sp) * 0.9 : (throttle === 0 ? 0.6 : (throttle < 0 && sp > 0.5 ? 10 : 0))
    if (!(throttle < 0 && sp > 0.5)) v.wheelInfos.forEach((w, i) => v.setBrake(bf, i))
    this.lean = damp(this.lean, -this.steer * clamp(asp / 10, 0, 1) * 0.85, 4, dt)
    // --- grip: kill sideways velocity so the bike rotates about its own axle
    // instead of sliding diagonally when the bars are turned.
    const q = c.quaternion
    const fwd = _v1.set(0, 0, 1).applyQuaternion(_q.set(q.x, q.y, q.z, q.w)); fwd.y = 0
    if (fwd.lengthSq() > 0.0001) {
      fwd.normalize()
      const right = _v2.crossVectors(fwd, _up)
      const cv = c.velocity, lat = cv.x * right.x + cv.z * right.z
      const grip = Math.min(1, 10 * dt) * clamp(asp / 2.5, 0.2, 1)
      cv.x -= right.x * lat * grip; cv.z -= right.z * lat * grip
    }
    const cv2 = c.velocity
    // applyForce's second argument is a point RELATIVE to the centre of mass.
    // Passing the world position injected a huge spurious torque that grew with
    // distance from the origin, making the bike weave unpredictably.
    c.applyForce(new CANNON.Vec3(-cv2.x * 0.9, 0, -cv2.z * 0.9))
    if (Math.abs(steer) < 0.08 && asp > 1.2) av.y *= 1 - Math.min(1, 2.2 * dt)
    if (sp < -0.25) av.y *= 1 - Math.min(1, 6 * dt)
    this.throttle = throttle
  }
  park() { this.parked = true; this.vehicle.wheelInfos.forEach((w, i) => { this.vehicle.setBrake(70, i); this.vehicle.applyEngineForce(0, i) }); this.lean = damp(this.lean, 0, 3, 0.016) }
  // Low-speed leg power: nudge the bike along with the engine off. `brake` is
  // the clutch/brake input (Space), so you can turn and stop without a key start.
  push(dt, throttle, steer, brake = false) {
    this.sweep(dt)
    const v = this.vehicle, sp = this.speed, target = throttle * 1.9
    this.steer = damp(this.steer, steer * 0.75, 7, dt)
    const sv = -this.steer // same steering direction while pushing backwards
    this.steerValue = sv
    v.setSteeringValue(sv, 0); v.setSteeringValue(sv, 1)
    const sign = this.G.cfg.engineSign
    let f = clamp((target - sp) * 160, -220, 220); if (this.punctured) f *= 0.8
    if (brake) f = 0
    ;[2, 3].forEach(i => v.applyEngineForce(f * sign, i))
    v.wheelInfos.forEach((w, i) => v.setBrake(brake || Math.abs(throttle) < 0.05 ? 25 : 0, i))
    this.lean = damp(this.lean, 0, 3, dt)
  }
  sync(dt) {
    const c = this.chassis, v = this.vehicle
    // Prefer Cannon's interpolated transform so the bike moves smoothly on a
    // display faster than the physics rate instead of stepping at 60 Hz.
    const ip = c.interpolatedPosition || c.position, iq = c.interpolatedQuaternion || c.quaternion
    if (this._lastPos) this._lastPos.copy(c.position); else this._lastPos = c.position.clone()
    v.wheelInfos.forEach((w, i) => v.updateWheelTransform(i))
    // Physics stays on the flat cannon plane; lift only the visible model so
    // the bike sits on the rolling ground without a heightfield rebuild.
    const gy = this.G.level && this.G.level.groundY ? this.G.level.groundY(ip.x, ip.z) : 0
    this.root.position.set(ip.x, ip.y + gy, ip.z)
    if (this.G.level && this.G.level.groundY) {
      // Roll terrain into the visible model: sample the level height around the
      // bike and tilt the root to match the slope (physics plane stays flat).
      const h = this.G.level.groundY, x = ip.x, z = ip.z, d = 1.2
      const hx = h(x + d, z) - h(x - d, z), hz = h(x, z + d) - h(x, z - d)
      // Project the world-slope gradient onto the bike's heading. Positive
      // pitch about local X drops the nose, so negate the uphill component.
      const yaw = this.yaw
      const along = hx * Math.sin(yaw) + hz * Math.cos(yaw)
      const across = hx * Math.cos(yaw) - hz * Math.sin(yaw)
      const pitch = -Math.atan2(along, 2 * d), roll = Math.atan2(across, 2 * d)
      _q.set(iq.x, iq.y, iq.z, iq.w)
      _e.setFromQuaternion(_q, 'YXZ')
      _e.x += pitch; _e.z += roll
      this.root.quaternion.setFromEuler(_e)
    } else this.root.quaternion.set(iq.x, iq.y, iq.z, iq.w)
    if (this.shadow) this.shadow.position.set(ip.x, 0.03 + gy, ip.z)
    // chassis origin sits ~ at wheel hub height region: lower so wheels touch ground visually
    this.lean_g.position.y = -0.34 - 0.0; this.lean_g.rotation.z = this.lean
    if (this.stand) { this.standT = damp(this.standT, this.standTarget || 0, 7, dt); this.stand.rotation.z = -0.15 + this.standT * 1.05 }
    if (this.bikeStand) this.bikeStand.rotation.z = damp(this.bikeStand.rotation.z, this.standTarget ? 0.85 : 0, 9, dt)
    if (this.bikeKey) this.bikeKey.rotation.z = damp(this.bikeKey.rotation.z, this.G.engineOn ? 1.1 : 0, 10, dt)
    this.fork.rotation.y = this.steerValue * 0.9
    if (this.bars) this.bars.rotation.y = this.steerValue * 0.9
    // Headlight flicker on ignition.
    if (this.headGlow) {
      if (this._flashT > 0) { this._flashT -= dt; this.headGlow.visible = Math.floor(this._flashT * 14) % 2 === 0 || !this.lightOn }
      else this.headGlow.visible = !!this.lightOn
    }
    // Rigged bike controls: steering, wheel spin, stand and ignition key.
    // The rig is turned -90° about Y (model +X -> world +Z), so its local wheel
    // axle points world -X: a positive local rotation would roll the tyres
    // BACKWARD while the bike moves forward. Negate it to match road motion.
    if (this.bones) {
      const rigSpin = -this.wheelSpin
      if (this.bones.Steer) this.bones.Steer.rotation.y = this.steerValue * 0.9
      if (this.bones.FrontWheel) this.bones.FrontWheel.rotation[this.spinAxis] = rigSpin
      if (this.bones.RearWheel) this.bones.RearWheel.rotation[this.spinAxis] = rigSpin
      if (this.bones.Stand) this.bones.Stand.rotation.x = damp(this.bones.Stand.rotation.x, this.standTarget ? 0.95 : 0, 9, dt)
      if (this.bones.Key) this.bones.Key.rotation.y = damp(this.bones.Key.rotation.y, this.G.engineOn ? 1.1 : 0, 10, dt)
    }
    this.wheelSpin += (this.speed / 0.21) * dt
    this.wheelF.userData.inner.rotation.x = this.wheelSpin; this.wheelR.userData.inner.rotation.x = this.wheelSpin
    // Suspension compression on BOTH axles, plus a little brake-dive / squat so
    // the chassis reacts to throttle and braking instead of feeling welded up.
    const comp = (v.wheelInfos[0].suspensionLength + v.wheelInfos[1].suspensionLength) / 2
    const compR = (v.wheelInfos[2].suspensionLength + v.wheelInfos[3].suspensionLength) / 2
    this.wheelF.position.y = -0.74 + clamp((0.22 - comp) * 0.5, -0.05, 0.07)
    this.wheelR.position.y = 0.21 + clamp((0.22 - compR) * 0.42, -0.045, 0.06)
    const dive = clamp((this.brake ? 0.045 : 0) - Math.max(0, this.throttle) * 0.035, -0.05, 0.05)
    this.lean_g.rotation.x = damp(this.lean_g.rotation.x || 0, dive, 6, dt)
  }
  dispose() {
    if (this._disposed) return
    this._disposed = true
    this.vehicle.removeFromWorld(this.G.world)
    // After a streamed handoff the root is re-parented to the scene (so the bike
    // keeps its world position), where Level.dispose() never reaches it. Detach
    // and free it here; disposeTree is idempotent if the level group did it too.
    if (this.root) {
      if (this.root.parent) this.root.parent.remove(this.root)
      disposeTree(this.root)
    }
    if (this.shadow) {
      this.G.scene.remove(this.shadow)
      disposeResource(this.shadow.geometry); disposeResource(this.shadow.material)
      this.shadow = null
    }
  }
}

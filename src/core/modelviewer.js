// Dev-only model gallery: renders every model the game actually uses so it can
// be eyeballed from the main menu. No feature flag; remove this screen on request.
import * as THREE from 'three'
import { assets } from '../world/assets.js'
import { motorbike } from '../world/build.js'

const LABELS = {
  bike: 'bike · 3D (parked)', bikeSimple: 'bikeSimple · 3D (parked)',
  bikeSuzuki: 'bikeSuzuki · 3D (parked)', sofa: 'sofa · 3D',
  table: 'table · 3D', tv: 'tv · 3D', helmet: 'helmet · 3D',
  lighter: 'lighter · 3D', tyre: 'tyre · 3D', mug: 'mug · 3D',
  car: 'car · 3D', carAlt: 'carAlt · 3D', carUnpainted: 'carUnpainted · 3D',
  truck: 'truck · 3D', cow: 'cow · 3D (baked rig)', dog: 'dog · 3D (baked rig)',
  street: 'street · 3D', fence: 'fence · 3D',
  humanRigged: 'human · 3D rigged (idle/walk)', mixamoHuman: 'human · 3D rigged (15 clips)',
  bikeRigged: 'bike · 3D rigged (disabled)',
  '_proc_bike': 'rideable bike · PROCEDURAL rig'
}

export const modelViewer = {
  renderer: null, scene: null, camera: null, items: [], index: 0, raf: 0, ready: false,

  init(canvas, listEl, infoEl) {
    if (this.renderer || !canvas) return
    this.canvas = canvas; this.listEl = listEl; this.infoEl = infoEl
    try { this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }) }
    catch (e) { console.warn('Model viewer unavailable:', e); return }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 100)
    this.camera.position.set(0, 1.1, 3.4); this.camera.lookAt(0, 0.7, 0)
    this.scene.add(new THREE.HemisphereLight(0xd8e4f4, 0x3a3228, 1.6))
    const key = new THREE.DirectionalLight(0xffe8c0, 2.4); key.position.set(3, 5, 4); this.scene.add(key)
    const rim = new THREE.DirectionalLight(0x88b4e0, 1.2); rim.position.set(-3, 2, -3); this.scene.add(rim)
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.2, 48), new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 1 }))
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01; this.scene.add(floor)
    this.turntable = new THREE.Group(); this.scene.add(this.turntable)
    this._resize()
    window.addEventListener('resize', () => this._resize())
  },

  build() {
    if (this.ready) return
    this.ready = true
    const entries = []
    for (const [slot, def] of Object.entries(assets.state.manifest?.slots || {})) {
      if (def.enabled === false) continue
      if (assets.hasAnimated(slot)) {
        const a = assets.makeAnimated(slot)
        if (a) entries.push({ id: slot, root: a.root, mixer: a.mixer })
      } else if (assets.has(slot)) {
        const g = assets.make(slot)
        if (g) entries.push({ id: slot, root: g })
      }
    }
    // The rideable bike is procedural in the current build.
    entries.push({ id: '_proc_bike', root: motorbike('#1c1e22', true) })

    for (const e of entries) {
      // Normalise scale AND seat the model on the floor: centre X/Z, bottom at y=0.
      const bb = new THREE.Box3().setFromObject(e.root), size = bb.getSize(new THREE.Vector3())
      const max = Math.max(size.x, size.y, size.z) || 1
      const k = 1.8 / max
      e.root.scale.multiplyScalar(k)
      e.root.position.x -= ((bb.min.x + bb.max.x) / 2) * k
      e.root.position.z -= ((bb.min.z + bb.max.z) / 2) * k
      e.root.position.y -= bb.min.y * k
      const wrap = new THREE.Group(); wrap.add(e.root); e.wrap = wrap
    }
    this.items = entries
    if (this.listEl) {
      this.listEl.innerHTML = ''
      entries.forEach((e, i) => {
        const b = document.createElement('button')
        b.textContent = LABELS[e.id] || e.id
        b.onclick = () => this.select(i)
        this.listEl.appendChild(b)
      })
    }
    this.select(0)
  },

  select(i) {
    if (!this.items.length) return
    while (this.turntable.children.length) this.turntable.remove(this.turntable.children[0])
    this.index = (i + this.items.length) % this.items.length
    this.turntable.add(this.items[this.index].wrap)
    if (this.infoEl) this.infoEl.textContent = (LABELS[this.items[this.index].id] || this.items[this.index].id) + ' · used in game'
    if (this.listEl) [...this.listEl.children].forEach((b, n) => b.classList.toggle('sel', n === this.index))
  },
  next() { this.select(this.index + 1) },
  prev() { this.select(this.index - 1) },

  show() {
    const go = () => { this.build(); if (this.renderer && !this.raf) this._loop() }
    if (!assets.state.manifest) assets.preload().then(go)
    else go()
  },
  hide() { if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0 } },

  _resize() {
    if (!this.renderer) return
    const c = this.canvas, w = c.clientWidth || 800, h = c.clientHeight || 600
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix()
  },
  _loop() {
    this.raf = requestAnimationFrame(() => this._loop())
    const it = this.items[this.index]
    if (it) {
      this.turntable.rotation.y += 0.006
      if (it.mixer) it.mixer.update(0.016)
    }
    this.renderer.render(this.scene, this.camera)
  }
}

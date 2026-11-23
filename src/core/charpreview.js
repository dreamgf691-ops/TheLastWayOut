// Small standalone 3D preview for the character-select screen.
// Uses the same rig the game uses, so what you see is what you play.
import * as THREE from 'three'
import { humanFromOutfit } from '../world/humanRig.js'
import { humanModel } from '../world/build.js'
import { assets } from '../world/assets.js'
import { disposeTree } from './resources.js'

export const charPreview = {
  renderer: null, rigs: {}, current: 'Nishan', t: 0,

  init(canvas) {
    if (!canvas || this.renderer) return
    try { this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }) }
    catch (e) { console.warn('Character preview unavailable:', e.message); return }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50)
    this.camera.position.set(0, 1.35, 3.05)
    this.camera.lookAt(0, 1.0, 0)
    this.scene.add(new THREE.HemisphereLight(0xc8d8ee, 0x2a2015, 1.25))
    const key = new THREE.DirectionalLight(0xffe3b0, 2.3); key.position.set(2.2, 4, 3); this.scene.add(key)
    const rim = new THREE.DirectionalLight(0x86add8, 1.1); rim.position.set(-3, 2.4, -2.5); this.scene.add(rim)
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(1.25, 40),
      new THREE.MeshStandardMaterial({ color: 0x14120e, roughness: 1, metalness: 0 })
    )
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01; this.scene.add(floor)

    this._buildRigs()
    // The preview starts before level loading; swap in the imported rigged human
    // as soon as the model pack is ready, with the procedural rig as fallback.
    assets.preload().then(() => this._buildRigs())
    this.select(this.current)
    this._resize()
    this._onResize = () => this._resize()
    window.addEventListener('resize', this._onResize)
    this._loop()
  },

  _makeRig(name) {
    const a = humanModel('idle') // imported rigged human with an idle clip
    if (a) return { root: a.root, model: true, setPose() {}, update(dt) { a.mixer.update(dt) } }
    const r = humanFromOutfit(name.toLowerCase()) // OUTFITS keys are lowercase
    r.setPose('stand')
    return { ...r, model: false }
  },
  _buildRigs() {
    for (const k in this.rigs) if (this.rigs[k].root) this.scene.remove(this.rigs[k].root)
    this.rigs = {}
    for (const name of ['Nishan', 'Nishant']) {
      const rig = this._makeRig(name)
      rig.root.visible = false
      this.scene.add(rig.root)
      this.rigs[name] = rig
    }
    this.select(this.current)
  },
  select(name) {
    this.current = name
    for (const k in this.rigs) this.rigs[k].root.visible = (k === name)
  },

  _resize() {
    if (!this.renderer) return
    const c = this.renderer.domElement
    const w = c.clientWidth || 340, h = c.clientHeight || 340
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  },

  _loop() {
    this._raf = requestAnimationFrame(() => this._loop())
    const c = this.renderer && this.renderer.domElement
    if (!c || c.closest('.hidden')) return
    const rig = this.rigs[this.current]
    if (rig) {
      this.t += 0.016
      if (rig.model) rig.update(0.016) // AnimationMixer for the imported rig
      else rig.update(0.016, 0)        // procedural joint rig
      rig.root.rotation.y = Math.sin(this.t * 0.5) * 0.42
    }
    this.renderer.render(this.scene, this.camera)
  },

  // No call site yet in normal play (the preview is a singleton for the whole
  // session), but ownership is explicit for teardown / HMR / embedded hosts.
  dispose() {
    if (!this.renderer) return
    if (this._raf) cancelAnimationFrame(this._raf)
    this._raf = null
    window.removeEventListener('resize', this._onResize)
    disposeTree(this.scene)
    this.rigs = {}
    this.renderer.dispose()
    this.renderer = null
  }
}

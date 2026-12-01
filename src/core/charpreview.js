// Small standalone 3D preview for the character-select screen.
// Uses the same rig the game uses, so what you see is what you play.
import * as THREE from 'three'
import { humanFromOutfit } from '../world/humanRig.js'
import { assets } from '../world/assets.js'
import { disposeTree } from './resources.js'

export const charPreview = {
  renderer: null, rigs: {}, current: 'Nishan', t: 0,
  /** @type {any} */ _raf: null, scene: null, camera: null, _asleep: false,

  init(canvas) {
    if (!canvas || this.renderer) return
    try { this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }) }
    catch (e) { console.warn('Character preview unavailable:', e.message); return }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    this.scene = new THREE.Scene()
    // Fit a full ~1.85 m body: at 3.2 m with a 42° FOV the visible height is
    // ~2.45 m, so head and feet are both in frame (the old 30°/2.65 m setup
    // cropped the legs and made the textured model read as a floating doll).
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 50)
    this.camera.position.set(0, 1.12, 3.2)
    this.camera.lookAt(0, 0.92, 0)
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
    const r = humanFromOutfit(name.toLowerCase())
    if (!r) return null
    r.setPose('stand')
    // Settle the rig into its idle pose before the first frame so the preview
    // never flashes a T-pose while the mixer binds its clips.
    for (let i = 0; i < 6; i++) r.update(1 / 60, 0)
    return { ...r, model: !!r.glb }
  },
  _buildRigs() {
    for (const k in this.rigs) if (this.rigs[k].root) this.scene.remove(this.rigs[k].root)
    this.rigs = {}
    for (const name of ['Nishan', 'Nishant']) {
      const rig = this._makeRig(name)
      if (!rig) continue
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
    const c = this.renderer && this.renderer.domElement
    // When the preview panel is hidden, stop the 60 Hz render loop and poll
    // slowly instead — otherwise this second WebGL context burns a frame slot
    // and battery for the whole session while nobody is looking at it.
    if (!c || c.closest('.hidden')) {
      this._raf = setTimeout(() => this._loop(), 500)
      return
    }
    this._raf = requestAnimationFrame(() => this._loop())
    const rig = this.rigs[this.current]
    if (rig) {
      this.t += 0.016
      rig.update(0.016, 0)             // GLB mixer or procedural fallback
      // Humans face +Z in game, and the camera sits at +Z looking back at the
      // origin — so the model already faces the lens. Rotating by PI here was
      // showing its back, which read as an untextured mannequin. Keep a small
      // turntable sway around zero so the face and clothes stay visible.
      rig.root.rotation.y = Math.sin(this.t * 0.5) * 0.28
    }
    this.renderer.render(this.scene, this.camera)
  },

  // No call site yet in normal play (the preview is a singleton for the whole
  // session), but ownership is explicit for teardown / HMR / embedded hosts.
  dispose() {
    if (!this.renderer) return
    if (this._raf) { cancelAnimationFrame(this._raf); clearTimeout(this._raf) }
    this._raf = null
    window.removeEventListener('resize', this._onResize)
    disposeTree(this.scene)
    this.rigs = {}
    this.renderer.dispose()
    this.renderer = null
  },

  // Free the two character rigs (GLB skeletons + skinned meshes — the bulk of
  // this preview's RAM/VRAM) while keeping the tiny WebGL context alive for a
  // fast re-entry. Called when the player leaves the character-select screen;
  // _buildRigs() recreates the rigs from the cached (shared) models on return.
  sleep() {
    if (!this.scene) return
    const scene = /** @type {any} */ (this.scene), rigs = /** @type {any} */ (this.rigs)
    for (const k in rigs) { if (rigs[k] && rigs[k].root) scene.remove(rigs[k].root) }
    this.rigs = {}
    // Stop the render/sleep loop while inactive; init's _loop is single-shot.
    if (this._raf) { cancelAnimationFrame(this._raf); clearTimeout(this._raf) }
    this._raf = null
    this._asleep = true
  },
  // Resume after sleep(): rebuild the rigs and restart the loop.
  wake() {
    if (!this.renderer || !this._asleep) return
    this._asleep = false
    this._buildRigs()
    this._resize()
    this._loop()
  }
}

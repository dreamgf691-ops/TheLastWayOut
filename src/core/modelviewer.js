// Dev-only model gallery: renders every model the game actually uses so it can
// be eyeballed from the main menu. No feature flag; remove this screen on request.
import * as THREE from 'three'
import { assets } from '../world/assets.js'
import { motorbike, humanModel } from '../world/build.js'
import { OUTFITS } from '../world/people.js'
import { applySkinToMeshes, getCustomSkin, setCustomSkin, clearCustomSkin } from '../world/glbHuman.js'

const TIERS = ['low', 'med', 'high']
const LABELS = {
  bike: 'bike · 3D (parked)', bikeSimple: 'bikeSimple · 3D (parked)',
  bikeSuzuki: 'bikeSuzuki · 3D (parked)', sofa: 'sofa · 3D',
  table: 'table · 3D', tv: 'tv · 3D',
  lighter: 'lighter · 3D', tyre: 'tyre · 3D', mug: 'mug · 3D',
  car: 'car · 3D', carAlt: 'carAlt · 3D', carUnpainted: 'carUnpainted · 3D',
  truck: 'truck · 3D', cow: 'cow · 3D (baked rig)', dog: 'dog · 3D (baked rig)',
  street: 'street · 3D', fence: 'fence · 3D',
  bikeRigged: 'bike · 3D rigged (disabled)',
  splendorRideable: 'rideable bike · SPLENDOR RIG (steer/wheels/stand/key)',
  '_proc_bike': 'rideable bike · PROCEDURAL (fallback only)'
}

export const modelViewer = {
  renderer: null, scene: null, camera: null, entries: [], index: 0, raf: 0, ready: false, tier: 2,

  init(canvas, listEl, infoEl, slider, tierLabel, trisEl) {
    if (this.renderer || !canvas) return
    this.canvas = canvas; this.listEl = listEl; this.infoEl = infoEl
    this.slider = slider; this.tierLabel = tierLabel; this.trisEl = trisEl
    this.clipEl = document.getElementById('model-clip')
    this.clipStatus = document.getElementById('model-clip-status')
    const play = document.getElementById('model-play')
    if (play) play.onclick = () => { this.playing = !this.playing; play.textContent = this.playing ? '⏸ Pause' : '▶ Play' }
    if (this.clipEl) this.clipEl.onchange = () => this.playClip(this.clipEl.value)
    this._initSkinBar()
    // Small view controls: rotate the turntable, tilt the camera, zoom, reset.
    const ctl = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = fn }
    this.autoSpin = true
    ctl('mv-left', () => { this.turntable.rotation.y -= 0.3 })
    ctl('mv-right', () => { this.turntable.rotation.y += 0.3 })
    ctl('mv-up', () => { this._tilt(-0.15) })
    ctl('mv-down', () => { this._tilt(0.15) })
    ctl('mv-in', () => { this._zoom(0.85) })
    ctl('mv-out', () => { this._zoom(1.18) })
    ctl('mv-reset', () => { const m = this.turntable.children[0]; if (m) { m.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(m); this._frame(b, b.getSize(new THREE.Vector3())) } this.turntable.rotation.y = 0 })
    ctl('mv-spin', (e) => { this.autoSpin = !this.autoSpin; e.currentTarget.textContent = this.autoSpin ? 'Auto ✓' : 'Auto ✗' })
    // Mouse wheel zoom on the preview canvas.
    if (canvas) canvas.addEventListener('wheel', (e) => { e.preventDefault(); this._zoom(e.deltaY > 0 ? 1.1 : 0.9) }, { passive: false })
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
    if (slider) slider.oninput = () => {
      this.tier = +slider.value - 1
      if (this.tierLabel) this.tierLabel.textContent = TIERS[this.tier]
      this.select(this.index)
    }
  },

  build() {
    if (this.ready) return
    this.ready = true
    const entries = []
    for (const [slot, def] of Object.entries(assets.state.manifest?.slots || {})) {
      if (def.enabled === false) continue
      entries.push({ id: slot, animated: assets.hasAnimated(slot) })
    }
    entries.push({ id: '_proc_bike', animated: false })
    this.entries = entries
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

  async select(i) {
    if (!this.entries.length) return
    while (this.turntable.children.length) this.turntable.remove(this.turntable.children[0])
    // A prior preview's mixer would otherwise be stepped forever by assets.update.
    // Pass the full handle (not just the mixer) so assets.release() can remove it
    // from state.mixers — storing only the mixer caused a silent leak on every select.
    assets.release(this._activeHandle)
    this._activeHandle = null
    this.index = (i + this.entries.length) % this.entries.length
    const e = this.entries[this.index]
    let root = null
    this.activeMixer = null; this.activeClips = []
    if (e.id === '_proc_bike') root = motorbike('#1c1e22', true)
    else {
      // Cast bodies / vehicles may not be loaded yet (lazy). Fetch them so the
      // preview actually renders instead of showing an empty turntable.
      if (!assets.has(e.id) && !assets.hasAnimated(e.id)) await assets.ensureAnimated(e.id)
      if (assets.hasAnimated(e.id)) {
        const def = assets.state.animated.get(e.id)
        const a = assets.makeAnimated(e.id); root = a && a.root
        // Read animations AFTER makeAnimated() so prepare(def) has already
        // replaced any baked mid-stride idle clip with the synthesized idle.
        this.activeClips = def?.animations || []
        this._activeHandle = a || null; this.activeMixer = a?.mixer || null
      } else { this.activeClips = []; this.activeMixer = null; this._activeHandle = null; root = assets.make(e.id, { tier: TIERS[this.tier] }) }
      if (!root && !assets.has(e.id)) root = assets.make(e.id, { tier: TIERS[this.tier] })
    }

    if (root) {
      // Seat on the floor and centre horizontally using WORLD bounds. Some
      // Mixamo GLBs carry a node scale/offset, so bake nothing — just move root.
      root.updateMatrixWorld(true)
      let bb = new THREE.Box3().setFromObject(root)
      root.position.x -= (bb.min.x + bb.max.x) / 2
      root.position.z -= (bb.min.z + bb.max.z) / 2
      root.position.y -= bb.min.y
      this.turntable.add(root)
      root.updateMatrixWorld(true)
      bb = new THREE.Box3().setFromObject(root)
      const size = bb.getSize(new THREE.Vector3())
      this._frame(bb, size)
    }
    // Populate the clip picker from the loaded rig and autoplay its idle/walk.
    if (this.clipEl) {
      this.clipEl.innerHTML = '<option value="">— none —</option>'
      for (const c of this.activeClips || []) {
        const o = document.createElement('option'); o.value = o.textContent = c.name; this.clipEl.appendChild(o)
      }
      const want = (this.activeClips || []).find(c => c.name === 'idle') ? 'idle'
        : (this.activeClips || []).find(c => c.name === 'walk')?.name || ''
      this.clipEl.value = want
      this.playClip(want)
    }
    const def = assets.state.manifest?.slots?.[e.id]
    const tris = def?.variants?.[TIERS[this.tier]]?.tris || this._countTris(root)
    if (this.infoEl) this.infoEl.textContent = e.id === '_proc_bike'
      ? 'procedural fallback · used only if splendorRideable.glb is missing'
      : (LABELS[e.id] || e.id) + ' · used in game'
    if (this.trisEl) this.trisEl.textContent = tris ? `${tris.toLocaleString()} tris (${TIERS[this.tier]})` : ''
    if (this.listEl) [...this.listEl.children].forEach((b, n) => b.classList.toggle('sel', n === this.index))
    this._syncSkinBar(e.id, root)
  },

  _initSkinBar() {
    const bar = document.getElementById('model-skin-bar')
    if (!bar) return
    const charSel = document.getElementById('skin-char')
    const skinCol = document.getElementById('skin-color')
    const clothCol = document.getElementById('skin-cloth')
    const strEl = document.getElementById('skin-str')
    const skinFile = document.getElementById('skin-uv-file')
    const clothFile = document.getElementById('cloth-uv-file')
    const skinBtn = document.getElementById('skin-uv-btn')
    const clothBtn = document.getElementById('cloth-uv-btn')
    const saveBtn = document.getElementById('skin-save')
    const resetBtn = document.getElementById('skin-reset')
    if (charSel && !charSel.options.length) {
      for (const k of Object.keys(OUTFITS)) {
        const o = document.createElement('option'); o.value = o.textContent = k; charSel.appendChild(o)
      }
    }
    this._skinDraft = {}
    const loadDraft = () => {
      const k = charSel?.value || 'nishan'
      const saved = getCustomSkin(k)
      const base = OUTFITS[k] || OUTFITS.nishan
      const cloth = saved?.clothColor || (Array.isArray(base.top) ? base.top[0] : base.top) || '#27424a'
      const skin = saved?.skinColor || base.skin || '#9a6544'
      if (skinCol) skinCol.value = skin.length === 7 ? skin : '#9a6544'
      if (clothCol) clothCol.value = cloth.length === 7 ? cloth : '#27424a'
      if (strEl) strEl.value = String(saved?.clothStrength ?? 0.45)
      this._skinDraft = { ...(saved || {}) }
      this._previewSkin()
    }
    if (charSel) charSel.onchange = loadDraft
    const onInput = () => {
      const s = Number(strEl?.value ?? 0.45)
      this._skinDraft.skinColor = skinCol?.value
      this._skinDraft.clothColor = clothCol?.value
      this._skinDraft.skinStrength = s
      this._skinDraft.clothStrength = s
      this._previewSkin()
    }
    if (skinCol) skinCol.oninput = onInput
    if (clothCol) clothCol.oninput = onInput
    if (strEl) strEl.oninput = onInput
    if (skinBtn && skinFile) skinBtn.onclick = () => skinFile.click()
    if (clothBtn && clothFile) clothBtn.onclick = () => clothFile.click()
    const readImg = (file, field) => {
      if (!file) return
      const r = new FileReader()
      r.onload = () => { this._skinDraft[field] = r.result; this._previewSkin() }
      r.readAsDataURL(file)
    }
    if (skinFile) skinFile.onchange = () => readImg(skinFile.files?.[0], 'skinUrl')
    if (clothFile) clothFile.onchange = () => readImg(clothFile.files?.[0], 'clothUrl')
    if (saveBtn) saveBtn.onclick = () => {
      const k = charSel?.value || 'nishan'
      setCustomSkin(k, this._skinDraft)
      if (this.clipStatus) this.clipStatus.textContent = `saved skin: ${k}`
    }
    if (resetBtn) resetBtn.onclick = () => {
      const k = charSel?.value || 'nishan'
      clearCustomSkin(k)
      loadDraft()
      if (this.clipStatus) this.clipStatus.textContent = `reset skin: ${k}`
    }
  },

  _syncSkinBar(slotId, root) {
    const bar = document.getElementById('model-skin-bar')
    if (!bar) return
    const isHuman = slotId.startsWith('cast_')
    bar.classList.toggle('hidden', !isHuman)
    this._skinMeshes = []
    if (!isHuman || !root) return
    root.traverse(n => {
      if (n.isMesh) {
        n.material = n.material.clone()
        this._skinMeshes.push(n)
      }
    })
    const charSel = document.getElementById('skin-char')
    const k = charSel?.value || 'nishan'
    const saved = getCustomSkin(k)
    const base = OUTFITS[k] || OUTFITS.nishan
    this._skinDraft = { ...(saved || {}) }
    applySkinToMeshes(this._skinMeshes, { ...base, key: k, named: true }, saved)
  },

  _previewSkin() {
    if (!this._skinMeshes || !this._skinMeshes.length) return
    const k = document.getElementById('skin-char')?.value || 'nishan'
    const base = OUTFITS[k] || OUTFITS.nishan
    applySkinToMeshes(this._skinMeshes, { ...base, key: k, named: true }, this._skinDraft)
  },
  // Play one of the model's existing clips in the preview.
  playClip(name) {
    this.currentClip = name || ''
    if (!this.activeMixer || !this.activeClips) return
    this.activeMixer.stopAllAction()
    const clip = this.activeClips.find(c => c.name === name)
    if (clip) this.activeMixer.clipAction(clip).reset().play()
    if (this.clipStatus) this.clipStatus.textContent = clip ? `playing ${clip.name}` : 'idle / no clip'
  },

  // Zoom toward / away from the current look-at point, clamped so the camera
  // never enters the mesh (which reads as a broken, stretched silhouette).
  _zoom(f) {
    // Re-derive the target and fit distance from the live model every time so a
    // stale value can never throw the camera inside the mesh.
    const m = this.turntable?.children[0]
    if (!m) return
    m.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(m)
    if (box.isEmpty()) return
    const c = box.getCenter(new THREE.Vector3())
    const h = Math.max(box.getSize(new THREE.Vector3()).y, 0.3)
    const fit = Math.max(h * 2.2, 3.2)
    const dir = this.camera.position.clone().sub(c)
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1)
    const d = THREE.MathUtils.clamp(dir.length() * f, fit, fit * 4)
    this.camera.position.copy(c).add(dir.normalize().multiplyScalar(d))
    this._target = c
    this._fitDist = fit
    this.camera.lookAt(c)
  },

  // Tilt the camera up/down around the current look-at point.
  _tilt(a) {
    const target = this._target || new THREE.Vector3(0, 0.9, 0)
    const offset = this.camera.position.clone().sub(target)
    const r = Math.hypot(offset.x, offset.z) || 1
    const ny = THREE.MathUtils.clamp((offset.y + a * r) / r, -3, 3)
    offset.y = ny * r
    this.camera.position.copy(target).add(offset)
    this.camera.lookAt(target)
  },

  // Distance that fits the model's bounds in both axes, looking at its centre.
  _frame(box, size) {
    const h = Math.max(size.y, 0.2), w = Math.max(size.x, size.z, 0.2)
    const c = box.getCenter(new THREE.Vector3())
    const vFov = this.camera.fov * Math.PI / 180
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect)
    const dH = (h * 0.62) / Math.tan(vFov / 2)
    const dW = (w * 0.62) / Math.tan(hFov / 2)
    const d = Math.max(dH, dW, h * 2.2, 3.2)
    this._fitDist = d
    this.camera.position.set(c.x, c.y + h * 0.05, c.z + d)
    this._target = c.clone()
    this.camera.lookAt(c.x, c.y, c.z)
    this.camera.updateProjectionMatrix()
  },

  _countTris(root) {
    let n = 0
    root?.traverse(o => {
      if (!o.isMesh || !o.geometry) return
      const g = o.geometry
      n += g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3
    })
    return Math.round(n)
  },

  next() { this.select(this.index + 1) },
  prev() { this.select(this.index - 1) },

  show() {
    const go = () => {
      this.build()
      // The panel was display:none when init() measured it, so the renderer can
      // still be at the 800x600 fallback while CSS stretches the canvas to the
      // panel — every model then renders distorted ("spaghetti"). Re-measure
      // now that the screen is visible, and on any later layout change.
      this._resize()
      if (!this._ro && typeof ResizeObserver !== 'undefined' && this.canvas) {
        this._ro = new ResizeObserver(() => this._resize())
        this._ro.observe(this.canvas)
      }
      if (this.renderer && !this.raf) this._loop()
    }
    if (!assets.state.manifest) assets.preload().then(go)
    else go()
  },
  hide() {
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0 }
    if (this._ro) { this._ro.disconnect(); this._ro = null }
  },

  _resize() {
    if (!this.renderer) return
    const c = this.canvas, w = c.clientWidth, h = c.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix()
    // Re-frame the current model so a narrow/portrait canvas never crops it.
    const m = this.turntable?.children[0]
    if (m) {
      m.updateMatrixWorld(true)
      const bb = new THREE.Box3().setFromObject(m)
      this._frame(bb, bb.getSize(new THREE.Vector3()))
    }
  },
  _loop() {
    this.raf = requestAnimationFrame(() => this._loop())
    if (this.autoSpin) this.turntable.rotation.y += 0.006
    // Advance the preview rig's own mixer so the chosen clip actually animates.
    if (this.activeMixer && this.playing !== false) this.activeMixer.update(1 / 60)
    this.renderer.render(this.scene, this.camera)
  }
}

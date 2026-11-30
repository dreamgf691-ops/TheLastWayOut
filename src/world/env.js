// Sky, fog, lights, rain, lightning, wind - all driven by story "mood" presets
import * as THREE from 'three'
import { damp, lerp, R, noise2 } from '../core/util.js'

const C = (h) => new THREE.Color(h)
// module-scope scratch objects — avoid per-frame allocations in update()
const _sd = new THREE.Vector3(), _sunN = new THREE.Vector3()
const _cTop = new THREE.Color(), _cHor = new THREE.Color(), _cSunC = new THREE.Color(), _cHemiS = new THREE.Color(), _cHemiG = new THREE.Color()
const MOODS = {
  day:      { top: '#5f93c9', hor: '#cfe0e8', fog: 0.0035, amb: 0.9, hemiS: '#c8d8ee', hemiG: '#6b6a50', sun: 2.6, sunC: '#fff2d8', sunDir: [60, 80, 40], rain: 0, wind: 0.08, exposure: 1.0 },
  evening:  { top: '#4c6f9b', hor: '#f0a468', fog: 0.0065, amb: 0.65, hemiS: '#b9a690', hemiG: '#5a4b32', sun: 2.0, sunC: '#ffb067', sunDir: [-80, 22, 40], rain: 0, wind: 0.1, exposure: 1.0 },
  dusk:     { top: '#1d2a48', hor: '#8a5a6a', fog: 0.014, amb: 0.35, hemiS: '#6b6a8a', hemiG: '#2a2a28', sun: 0.35, sunC: '#cc7a6a', sunDir: [-80, 8, 40], rain: 0, wind: 0.15, exposure: 1.3 },
  night:    { top: '#0a1226', hor: '#233450', fog: 0.026, amb: 0.42, hemiS: '#5a70a0', hemiG: '#1c2018', sun: 0.6, sunC: '#7f9bd0', sunDir: [30, 60, -40], rain: 0, wind: 0.2, exposure: 1.7 },
  storm:    { top: '#0c1220', hor: '#2a3648', fog: 0.036, amb: 0.4, hemiS: '#566a8c', hemiG: '#181c16', sun: 0.5, sunC: '#6a84b0', sunDir: [30, 60, -40], rain: 0.9, wind: 0.75, exposure: 2.1 },
  rain:     { top: '#0c1220', hor: '#26323f', fog: 0.034, amb: 0.38, hemiS: '#566a8c', hemiG: '#181c16', sun: 0.45, sunC: '#6a84b0', sunDir: [30, 60, -40], rain: 0.55, wind: 0.45, exposure: 2.0 },
  drizzle:  { top: '#0c1220', hor: '#2a3644', fog: 0.032, amb: 0.38, hemiS: '#566a8c', hemiG: '#181c16', sun: 0.45, sunC: '#6a84b0', sunDir: [30, 60, -40], rain: 0.25, wind: 0.3, exposure: 2.0 },
  deep:     { top: '#080d18', hor: '#18222f', fog: 0.042, amb: 0.3, hemiS: '#42567a', hemiG: '#10140f', sun: 0.35, sunC: '#5a74a0', sunDir: [30, 60, -40], rain: 0.35, wind: 0.3, exposure: 2.3 },
  still:    { top: '#070b14', hor: '#141c28', fog: 0.045, amb: 0.28, hemiS: '#3c4e6e', hemiG: '#0e120e', sun: 0.3, sunC: '#5a74a0', sunDir: [30, 60, -40], rain: 0.0, wind: 0.0, exposure: 2.3 },
  predawn:  { top: '#0c1530', hor: '#4a4a62', fog: 0.03, amb: 0.22, hemiS: '#556690', hemiG: '#1c1c1a', sun: 0.3, sunC: '#aab8e0', sunDir: [80, 14, 20], rain: 0.1, wind: 0.15, exposure: 1.8 },
  dawn:     { top: '#5b7ea8', hor: '#f2b78a', fog: 0.012, amb: 0.7, hemiS: '#c8c0b8', hemiG: '#605a46', sun: 1.7, sunC: '#ffc890', sunDir: [80, 14, 20], rain: 0, wind: 0.1, exposure: 1.0 },
  indoor:   { top: '#0a0e16', hor: '#10161e', fog: 0.012, amb: 0.2, hemiS: '#6a5a44', hemiG: '#2a2218', sun: 0, sunC: '#000', sunDir: [0, 1, 0], rain: 0, wind: 0.0, exposure: 1.6 },
  homeDay:  { top: '#6f9acb', hor: '#e2d8c0', fog: 0.003, amb: 1.0, hemiS: '#d8e0ee', hemiG: '#7a7058', sun: 2.8, sunC: '#ffe2b0', sunDir: [-50, 60, 30], rain: 0, wind: 0.06, exposure: 1.0 }
}

export class Env {
  constructor(G) {
    this.G = G; const sc = G.scene
    this.mood = MOODS.day; this.cur = { ...MOODS.day, topC: C('#000'), horC: C('#000'), sunCc: C('#fff'), hemiSc: C('#fff'), hemiGc: C('#fff'), sunDirV: new THREE.Vector3() }
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x333322, 0.6); sc.add(this.hemi)
    this.sun = new THREE.DirectionalLight(0xffffff, 1); sc.add(this.sun, this.sun.target)
    // Shadows ground every prop and character — the single biggest realism win.
    this.sun.castShadow = true
    // Initial size only: G.setGfx() (end of G.init) sets the real preset size live.
    const sm = 512
    this.sun.shadow.mapSize.set(sm, sm); const s = this.sun.shadow.camera; s.left = -22; s.right = 22; s.top = 22; s.bottom = -22; s.near = 1; s.far = 200; this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.04
    this.fog = new THREE.FogExp2(0x000000, 0.02); sc.fog = this.fog
    // sky dome
    const geo = new THREE.SphereGeometry(900, 24, 14)
    this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: true, uniforms: { top: { value: C('#000') }, hor: { value: C('#000') }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: C('#fff') }, sunI: { value: 0 }, flash: { value: 0 }, stars: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w; }',
      fragmentShader: `varying vec3 vP; uniform vec3 top,hor,sunDir,sunC; uniform float sunI,flash,stars;
        float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
        void main(){ float t = clamp(vP.y*1.6+0.05,0.0,1.0); vec3 c = mix(hor, top, pow(t,0.62));
          float hz = smoothstep(0.0,-0.18,vP.y); c = mix(c, hor*0.55, hz);
          float band = exp(-abs(vP.y)*11.0); c = mix(c, hor*1.08, band*0.42);
          float sd = max(dot(normalize(vP), normalize(sunDir)),0.0);
          // Mie-like atmospheric scattering halo around the sun/moon
          c += sunC * (pow(sd,96.0)*1.1 + pow(sd,12.0)*0.24 + pow(sd,3.5)*0.08) * clamp(sunI,0.0,1.0);
          vec3 q = floor(vP*220.0); float s = step(0.9972, h(q)) * stars * smoothstep(0.1,0.5,vP.y); c += vec3(s)*(0.5+0.5*h(q+3.0));
          c += vec3(0.55,0.62,0.85)*flash*(0.4+0.6*t); gl_FragColor = vec4(c,1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })
    this.sky = new THREE.Mesh(geo, this.skyMat); this.sky.renderOrder = -10; this.sky.frustumCulled = false; sc.add(this.sky)
    // Distant horizon silhouette — low hills / treeline so the world does not
    // end in a hard line against the sky (especially visible on the long road).
    {
      const seg = 128, pos = [], idx = []
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a)
        const h = 5 + noise2(cx * 3 + 11, cz * 3 + 7) * 24 + noise2(cx * 9, cz * 9) * 7
        pos.push(cx * 430, -14, cz * 430, cx * 430, h, cz * 430)
        if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) }
      }
      const hg = new THREE.BufferGeometry()
      hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setIndex(idx)
      this.horizon = new THREE.Mesh(hg, new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, side: THREE.DoubleSide, depthWrite: false }))
      this.horizon.renderOrder = -9; sc.add(this.horizon)
    }
    // rain streaks (camera-relative)
    // Fixed maximum buffer (restart-required). Env is built inside G.init, before the
    // saved preset is applied, so a per-preset size here could never take effect.
    // The live setting is cfg.rain, which scales how many of these drops are drawn.
    this.rainN = 900
    const pos = new Float32Array(this.rainN * 6); this.rainSeed = new Float32Array(this.rainN * 3)
    for (let i = 0; i < this.rainN; i++) { this.rainSeed[i * 3] = R.range(-14, 14); this.rainSeed[i * 3 + 1] = R.range(0, 14); this.rainSeed[i * 3 + 2] = R.range(-14, 14) }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaab8cc, transparent: true, opacity: 0.35, depthWrite: false })); this.rain.frustumCulled = false; sc.add(this.rain)
    // jagged lightning bolt, shown for a fraction of a second on each strike
    const bp = []; for (let i = 0; i < 10; i++) bp.push(new THREE.Vector3())
    this.boltGeo = new THREE.BufferGeometry().setFromPoints(bp)
    this.bolt = new THREE.Line(this.boltGeo, new THREE.LineBasicMaterial({ color: 0xe8f2ff, transparent: true, opacity: 0, depthWrite: false }))
    this.bolt.visible = false; this.bolt.frustumCulled = false; sc.add(this.bolt)
    this.rainT = 0; this.flashV = 0; this.nextBolt = 99; this.lightning = false; this.gust = 0; this.gustT = 3; this.windV = 0; this.rainAmt = 0
    this.set('day', true)
  }
  set(name, instant = false) { this.name = name; this.mood = MOODS[name] || MOODS.day; if (instant) { this._snap = true } }
  get raining() { return this.rainAmt > 0.08 }
  strike(dist = 1, camPos) {
    this.flashV = 1
    this.G.audio.thunder(dist)
    if (camPos && this.bolt) {
      const c = camPos, x = c.x + R.range(-30, 30), z = c.z + R.range(-30, 30)
      const a = this.boltGeo.attributes.position.array
      for (let i = 0; i < 10; i++) {
        const t = i / 9
        a[i * 3] = x + Math.sin(i * 2.7) * (1 - t) * 3.5
        a[i * 3 + 1] = 70 * (1 - t)
        a[i * 3 + 2] = z + Math.cos(i * 2.3) * (1 - t) * 3.5
      }
      this.boltGeo.attributes.position.needsUpdate = true
      this.bolt.material.opacity = 0.9; this.bolt.visible = true
      clearTimeout(this._boltT)
      this._boltT = setTimeout(() => { this.bolt.visible = false }, 170)
    }
    setTimeout(() => { this.flashV = 0.7 }, 120)
  }
  update(dt, camPos) {
    const m = this.mood, c = this.cur, k = this._snap ? 1 : 1 - Math.exp(-dt * 0.55)
    this._snap = false
    c.topC.lerp(_cTop.set(m.top), k); c.horC.lerp(_cHor.set(m.hor), k); c.sunCc.lerp(_cSunC.set(m.sunC), k); c.hemiSc.lerp(_cHemiS.set(m.hemiS), k); c.hemiGc.lerp(_cHemiG.set(m.hemiG), k)
    c.exposure = lerp(c.exposure ?? 1, m.exposure ?? 1, k); this.G.renderer.toneMappingExposure = 1.05 * c.exposure; c.fog = lerp(c.fog, m.fog, k); c.amb = lerp(c.amb, m.amb, k); c.sun = lerp(c.sun, m.sun, k); c.rain = lerp(c.rain, m.rain, k); c.wind = lerp(c.wind, m.wind, k)
    _sd.set(m.sunDir[0], m.sunDir[1], m.sunDir[2]); c.sunDirV.lerp(_sd, k)
    this.hemi.color.copy(c.hemiSc); this.hemi.groundColor.copy(c.hemiGc); this.hemi.intensity = c.amb * (this.G.cfg.ambBoost || 1)
    this.sun.color.copy(c.sunCc); this.sun.intensity = c.sun + this.flashV * 3
    // Snap the shadow camera to a texel grid so the sun (which follows the
    // camera) does not shimmer sub-texel every frame.
    _sunN.copy(c.sunDirV).normalize()
    const size = this.sun.shadow.mapSize.x || 1024
    const q = Math.max(0.25, (44 / size) * 2)
    const tx = Math.round(camPos.x / q) * q, ty = Math.round(camPos.y / q) * q, tz = Math.round(camPos.z / q) * q
    const key = tx + '|' + ty + '|' + tz
    const cellChanged = key !== this._shadowKey
    if (cellChanged) this._shadowKey = key
    this.sun.position.set(tx + _sunN.x * 80, ty + _sunN.y * 80, tz + _sunN.z * 80)
    this.sun.target.position.set(tx, ty, tz)
    this.fog.color.copy(c.horC).multiplyScalar(0.9); this.fog.density = c.fog * (this.fogMul || 1)
    this.skyMat.uniforms.top.value.copy(c.topC); this.skyMat.uniforms.hor.value.copy(c.horC); this.skyMat.uniforms.sunDir.value.copy(c.sunDirV); this.skyMat.uniforms.sunC.value.copy(c.sunCc); this.skyMat.uniforms.sunI.value = c.sun > 0.2 ? 1 : 0
    this.skyMat.uniforms.stars.value = this.name === 'day' || this.name === 'evening' || this.name === 'homeDay' || this.name === 'dawn' ? 0 : (c.rain > 0.3 ? 0.1 : 1)
    this.sky.position.copy(camPos)
    // Match the horizon band to the fog, otherwise at night/storm exposure it
    // reads as a hard dark stripe across the world.
    if (this.horizon) { this.horizon.position.copy(camPos); this.horizon.material.color.copy(c.horC).multiplyScalar(0.9) }
    this.rainAmt = c.rain; this.windV = c.wind + this.gust
    // gusts
    this.gustT -= dt; if (this.gustT <= 0) { this.gustT = R.range(3, 9) / (0.3 + c.wind * 2); this.gustTarget = R.range(0.2, 0.6) * (0.3 + c.wind * 1.5) } if (this.gustTarget !== undefined) { this.gust = damp(this.gust, this.gustTarget, 1.2, dt); this.gustTarget *= Math.exp(-dt * 0.45) }
    // lightning during storm
    if (this.name === 'storm') { this.nextBolt -= dt; if (this.nextBolt <= 0) { this.nextBolt = R.range(14, 34); this.strike(R.range(0.8, 2.2), camPos) } } else this.nextBolt = Math.min(this.nextBolt, 12)
    this.flashV = Math.max(0, this.flashV - dt * 3); this.skyMat.uniforms.flash.value = this.flashV * (this.G.cfg.reduceFlash ? 0.25 : 1)
    // Shadow pass is the most expensive full-scene re-render. When nothing is
    // moving we refresh it every 4th frame; any motion or a moved shadow cell
    // forces an immediate update so moving casters never lag.
    const rr = this.G.renderer
    if (rr && rr.shadowMap.enabled && this.sun.castShadow) {
      rr.shadowMap.autoUpdate = false
      const G = this.G
      const moving = (G.player && Math.abs(G.player.vel || 0) > 0.05) || (G.scooter && Math.abs(G.scooter.speed || 0) > 0.2) || (G.actors || []).some(a => a.speed > 0.1)
      this._shadowTick = (this._shadowTick || 0) + 1
      if (cellChanged || moving || this.flashV > 0 || this._shadowTick >= 4) { rr.shadowMap.needsUpdate = true; this._shadowTick = 0 }
    }
    // rain geometry
    const on = c.rain > 0.04 && !this.indoors; this.rain.visible = on
    if (on) {
      this.rainT += dt; const attr = this.rain.geometry.attributes.position, p = attr.array
      // Cap drops by preset and only draw/upload the active slice. The old code
      // always uploaded all 900 drops (21.6 KB) every frame even on LOW.
      const cap = this.G.cfg.preset === 'low' ? 180 : this.G.cfg.preset === 'med' ? 400 : this.rainN
      const n = Math.min(cap, Math.floor(this.rainN * Math.min(1, c.rain + 0.15) * this.G.cfg.rain))
      const fall = 14, w = c.wind * 3
      for (let i = 0; i < n; i++) {
        const sx = this.rainSeed[i * 3], sy = this.rainSeed[i * 3 + 1], sz = this.rainSeed[i * 3 + 2]
        const y = ((sy - this.rainT * fall) % 14 + 14) % 14, x = camPos.x + ((sx + w * (14 - y) * 0.3 + 28) % 28) - 14, z = camPos.z + ((sz + 28) % 28) - 14, ln = 0.55
        p[i * 6] = x; p[i * 6 + 1] = camPos.y - 4 + y; p[i * 6 + 2] = z; p[i * 6 + 3] = x + w * 0.04; p[i * 6 + 4] = camPos.y - 4 + y + ln; p[i * 6 + 5] = z
      }
      this.rain.geometry.setDrawRange(0, n * 2)
      // Upload only the live portion of the buffer.
      if (attr.clearUpdateRanges) attr.clearUpdateRanges()
      if (attr.addUpdateRange) attr.addUpdateRange(0, n * 6)
      attr.needsUpdate = true
      this.rain.material.opacity = 0.18 + c.rain * 0.25
    }
  }
}

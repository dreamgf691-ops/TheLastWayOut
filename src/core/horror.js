// Horror director: atmospheric dread, peripheral apparitions, ambient beats and
// restrained jump scares. Self-driving from the current level + G.fear, with a
// few explicit hooks (`horror.scare`, `horror.apparition`, `horror.kick`) available
// to story beats. All effects degrade gracefully with no AudioContext / WebGL.
import * as THREE from 'three'
import { audio } from './audio.js'
import { clamp, R } from './util.js'
import { ghost, floatGhost } from '../world/variety.js'

const BASE = {
  home: 0, road: 0, camp: 0.04, forest: 0.16, night: 0.24, bamboo: 0.42,
  village: 0.46, escort: 0.58, shamshan: 0.72, exit: 0.5, tea: 0.04,
  hospital: 0.1, mirage: 0.34
}
// Named zones and the wrongness that lives in each. Horror events are picked
// from this table by zone name so a replay is never exactly the same, and a
// familiar place slowly turns hostile as dread rises.
const ZONES = {
  home:     { label: 'Ghar · Home',          forbidden: [], events: [['creak',.3], ['knock',.2], ['whisper',.15]] },
  road:     { label: 'Mukhya sadak · Main Road', forbidden: [], events: [['horn',.2], ['cough',.18], ['call',.15]] },
  camp:     { label: 'Camp site · Campsite', forbidden: [], events: [['rustle',.25], ['lateFootstep',.22], ['cloth',.15], ['whisper',.2]] },
  night:    { label: 'Andhera jungle · Dark Forest', forbidden: ['sealedTrack'], events: [['echoCall',.3], ['figureMoan',.22], ['branchSnap',.25]] },
  bamboo:   { label: 'Baans ka jhund · Bamboo Grove', forbidden: ['lanternGlow'], events: [['hum',.28], ['payal',.22], ['ashPrint',.15]] },
  village:  { label: 'Gaon · Village', forbidden: ['emptyDoor'], events: [['eyeShimmer',.3], ['knock',.22], ['call',.25]] },
  escort:   { label: 'Raat ka raasta · Night Escort', forbidden: [], events: [['cloth',.3], ['footstepPair',.25], ['dog',.2]] },
  shamshan: { label: 'Shamshan · Cremation Ground', forbidden: ['pyre'], events: [['drone',.3], ['nameWhisper',.3], ['laughEcho',.22]] },
  exit:     { label: 'Antim raasta · Last Road', forbidden: [], events: [['whisper',.25], ['sting',.18]] },
  tea:      { label: 'Chai ki dukaan · Tea Stall', forbidden: [], events: [['cough',.2], ['whisper',.15]] },
  hospital: { label: 'Aspatal · Hospital', forbidden: [], events: [['drip',.25], ['creak',.2]] },
  mirage:   { label: 'Jhutha gaon · Phantom Village', forbidden: [], events: [['call',.3], ['eyeShimmer',.25]] }
}
export const zoneLabel = (name) => (ZONES[name] || {}).label || name
const _dir = new THREE.Vector3(), _fwd = new THREE.Vector3()

class Horror {
  constructor() {
    this.value = 0
    this.target = 0
    this.level = null
    this.t = 0
    this.kickV = 0
    this.rampV = 0
    this.corrupt = {}
    this.forbiddenActive = false
    this.beatT = 8
    this.scareT = 26
    this.walkBeatT = R.range(7, 13)
    this.closeT = R.range(24, 42)
    this.events = []
    this.figures = []
    this.root = null
    this.dreadEl = null
    this.flashEl = null
    this.flashTimer = null
    this.silenceTimer = null
  }

  init(G) {
    if (this.root) return
    this.G = G
    this.root = new THREE.Group()
    G.scene.add(this.root)
    for (let i = 0; i < 4; i++) this.figures.push(this.makeFigure())
    this.dreadEl = document.getElementById('dread')
    this.flashEl = document.getElementById('scare-flash')
  }

  makeFigure() {
    const g = ghost()
    const mats = []
    g.traverse(o => { if (o.material && o.material.transparent) mats.push(o.material) })
    // a digging tool silhouette for the tall figure
    const tool = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.6, 0.05), new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0, depthWrite: false }))
    tool.position.set(0.36, 1.3, 0); tool.rotation.z = 0.22; g.add(tool); mats.push(tool.material)
    g.visible = false
    this.root.add(g)
    return { group: g, mats, life: 0, fade: 0, kind: 'shadow' }
  }

  apparition(kind = 'shadow', opts = {}) {
    // Never put a visible figure on screen while a conversation is playing —
    // the early, ordinary scenes (home / camp) must stay free of "paranormal
    // views" that the story has not earned yet.
    if (this.G.speaking || (typeof document !== 'undefined' && document.getElementById('subs')?.classList.contains('show'))) return
    if (!this.G || !this.figures.length) return null
    const f = this.figures.find(x => x.life <= 0) || this.figures[0]
    const p = this.G.player.pos, yaw = this.G.player.yaw
    const dist = opts.dist ?? R.range(9, 16)
    const side = opts.angle ?? (Math.random() < 0.5 ? -1 : 1) * R.range(0.9, 1.8)
    const a = yaw + side
    f.group.position.set(p.x + Math.sin(a) * dist, 0, p.z + Math.cos(a) * dist)
    f.group.rotation.y = a + Math.PI
    f.group.scale.set(kind === 'tall' ? 1.25 : 1, kind === 'tall' ? 1.55 : kind === 'crawler' ? 0.55 : 1, 1)
    f.life = opts.life ?? (kind === 'tall' ? 8 : R.range(3.5, 7))
    f.fade = 0
    f.kind = kind
    f.group.visible = true
    if (this.onEvent) this.onEvent('apparition-' + kind, f.group.position)
    return f
  }

  kick(v = 0.3) { this.kickV = clamp(this.kickV + v, 0, 1) }
  // A lasting rise in dread across a chapter (unlike kick, which decays).
  ramp(v = 0.06) { this.rampV = clamp(this.rampV + v, 0, 1) }
  // A familiar place has been touched by whatever follows the player.
  corruptZone(zone, level = 1) { this.corrupt[zone] = Math.max(this.corrupt[zone] || 0, level); this.ramp(0.08 * level) }
  // Buildup before a jump scare: hush, then release. The silence is the threat.
  telegraph(kind, pos, lead = 1.3) {
    this.ramp(0.1)
    audio.silence && audio.silence(true)
    audio.drone && audio.drone(lead, 0.12)
    clearTimeout(this._telegraphT)
    this._telegraphT = setTimeout(() => { audio.silence && audio.silence(false); this.scare(kind, 0.9) }, lead * 1000)
  }
  // Entering a forbidden place raises pressure without any combat.
  enterForbidden(zone) {
    if (this.forbiddenActive) return
    this.forbiddenActive = true
    this.ramp(0.2)
    audio.drone && audio.drone(3, 0.2)
    this.apparition('tall', { dist: 12, life: 4 })
    clearTimeout(this._forbiddenT)
    this._forbiddenT = setTimeout(() => { this.forbiddenActive = false }, 12000)
  }
  // The companion quietly disappears — comfort is taken away without a cue.
  isolate(seconds = 4) {
    const G = this.G, comp = G && G.comp
    if (!comp) return
    comp.setVisible(false)
    if (this.G.comp && this.G.comp.P) this.G.comp.P.setVisible && this.G.comp.P.setVisible(false)
    clearTimeout(this._isolateT)
    this._isolateT = setTimeout(() => { try { comp.setVisible(true) } catch (e) {} }, seconds * 1000)
  }

  onLevel(name) {
    this.events = []
    // Chapters 1-2 are ordinary daylight: no whispers, screams or "where are
    // you" voices before the script has earned them. Story-owned beats call
    // these effects explicitly when the time comes.
    this.quietLevel = !!(this.G && this.G.chapter !== undefined && this.G.chapter < 2)
    // Let the UI breathe with the story: each location gets its own light and
    // colour language (firelight at the camp, cold dread in the forest, ash at
    // the shamshan). CSS reads body[data-scene].
    if (typeof document !== 'undefined') document.body.dataset.scene = name || ''
    this.beatT = R.range(6, 11)
    this.scareT = R.range(22, 36)
    const at = (s, fn) => { if (!this.quietLevel) this.events.push({ at: this.t + s, fn }) }
    const P = (dx, dz, y = 1) => { const p = this.G.player.pos; return { x: p.x + dx, y, z: p.z + dz } }
    if (name === 'camp') {
      at(14, () => this.apparition('shadow', { dist: 17 }))
      at(26, () => audio.cough(P(-7, 9, 1.6), 2))
      at(38, () => { audio.rustle(null, 0.6); this.kick(0.12) })
      at(52, () => { audio.dog(P(-18, 24), 3); this.kick(0.1) })
    } else if (name === 'night') {
      at(9, () => this.apparition('shadow', { dist: 13 }))
      at(18, () => audio.snake(P(1.6, -1.2, 0.2)))
      at(24, () => { audio.payal(null, 1); this.kick(0.15) })
      at(33, () => { audio.windGust(); this.G.camShake && this.G.camShake(0.25) })
      at(44, () => this.scare('scream', 0.8))
    } else if (name === 'bamboo') {
      at(7, () => audio.closeBreath(0.7))
      at(16, () => this.apparition('crawler', { dist: 11 }))
      at(24, () => audio.cough(P(4, 7, 1.6), 2))
      at(30, () => { this.kick(0.22); audio.drone(3) })
      at(41, () => { audio.rainSwell(); audio.thunder(2.2) })
    } else if (name === 'village') {
      at(6, () => this.apparition('eyes', { dist: 13, life: 5 }))
      at(18, () => { audio.whisper(null, 6); this.kick(0.15) })
      at(26, () => audio.dog(P(-16, 12), 3))
      at(34, () => this.apparition('shadow', { dist: 15 }))
    } else if (name === 'escort') {
      at(10, () => { audio.rustle(null, 0.9); this.kick(0.14) })
      at(20, () => audio.snake(P(-1.4, 1.8, 0.2)))
      at(26, () => this.apparition('shadow', { dist: 12 }))
      at(38, () => this.scare('cough', 0.7))
    } else if (name === 'shamshan') {
      at(5, () => { audio.drone(4, 0.18); this.kick(0.25) })
      at(13, () => this.apparition('tall', { dist: 18, life: 9 }))
      at(22, () => audio.windGust(1.2))
      at(28, () => this.scare('sting', 0.8))
      at(40, () => this.scare('dog', 0.7))
    } else if (name === 'exit') {
      at(12, () => this.apparition('shadow', { dist: 16 }))
      at(27, () => audio.cough(P(5, 8, 1.6), 2))
    } else if (name === 'home') {
      // The house is not empty. Small, close sounds with no visible source.
      at(11, () => { audio.creak(P(-3, 2.4, 2.4)); this.kick(0.08) })
      at(24, () => { audio.whisper(null, 3); this.kick(0.12) })
      at(37, () => audio.thud(P(4, -5, 0.2), 0.5))
      at(52, () => { audio.drip(0.7); this.kick(0.06) })
      // No visible apparition in the house: the opening is an ordinary morning.
    } else if (name === 'road' || name === 'tea' || name === 'hospital') {
      at(20, () => audio.cough(P(-6, 8, 1.6), 1))
    }
  }

  // A true 360-degree soundscape. Every few seconds a sound arrives from a
  // random bearing and distance around the player — sometimes close to the ear,
  // sometimes far off — so the world keeps moving even when nothing is visible.
  // Intensity and frequency rise with dread; the pool changes with the level.
  panorama(G) {
    const p = G.player.pos
    const ang = R.range(0, Math.PI * 2)
    const dist = R.range(10, 34)
    const pos = { x: p.x + Math.cos(ang) * dist, y: R.range(0.6, 2.4), z: p.z + Math.sin(ang) * dist }
    const lvl = this.level || ''
    const fear = this.value
    const pool = ['wind', 'whisper', 'footstep', 'howl', 'scream', 'crack', 'rustle']
    if (lvl === 'home' || lvl === 'hospital' || lvl === 'tea') pool.push('creak', 'drip', 'knock', 'atmos_whisper', 'atmos_name')
    else if (lvl === 'village' || lvl === 'road') pool.push('dog', 'cough', 'horn', 'atmos_call', 'atmos_hum')
    else pool.push('owl', 'snake', 'payal', 'dog', 'echoCall', 'figureMoan', 'atmos_call', 'atmos_dontlook', 'atmos_hum', 'atmos_laugh')
    if (fear > 0.35) pool.push('scream', 'figureMoan', 'atmos_moan', 'atmos_scream')
    const pick = pool[Math.floor(Math.random() * pool.length)]
    const near = dist < 18
    switch (pick) {
      case 'wind': audio.windGust(near ? 1.1 : 0.7); break
      case 'whisper': audio.whisper(pos, R.int(3, 7)); break
      case 'footstep': audio.footstep(lvl === 'home' ? 'tile' : 'dirt', near ? 1 : 0.7, pos); break
      case 'howl': audio.howl(pos); break
      case 'scream': audio.scream(pos); break
      case 'crack': audio.crack(pos, near ? 0.8 : 0.5); break
      case 'rustle': audio.rustle(pos, near ? 0.8 : 0.5); break
      case 'creak': audio.creak(pos); break
      case 'drip': audio.drip(near ? 0.8 : 0.5); break
      case 'knock': audio.knock(pos, R.int(1, 3), near ? 0.8 : 0.5); break
      case 'dog': audio.dog(pos, R.int(2, 4)); break
      case 'cough': audio.cough(pos, R.int(1, 3)); break
      case 'horn': audio.horn(pos, 'truck'); break
      case 'owl': audio.owl(pos); break
      case 'snake': audio.snake(pos); break
      case 'payal': audio.payal(pos); break
      case 'echoCall': audio.echoCall(pos); break
      case 'figureMoan': audio.figureMoan(pos); break
      default: audio.atmos(pick.replace('atmos_', ''), pos, near ? 0.75 : 0.5)
    }
    if (this.onEvent) this.onEvent('panorama', pos)
  }

  ambientBeat(G) {
    const r = Math.random()
    const p = G.player.pos
    const at = (dx, dz) => ({ x: p.x + dx, y: 1, z: p.z + dz })
    if (r < 0.1) audio.whisper(null, R.int(3, 7))
    else if (r < 0.18) audio.rustle(null, 0.7)
    else if (r < 0.26) audio.leaves(at(R.range(-9, 9), R.range(-9, 9)), 0.6)
    else if (r < 0.32) audio.knock(null, R.int(1, 3), 0.5)
    else if (r < 0.38) audio.crack(null, 0.6)
    else if (r < 0.44) audio.payal(null, 1)
    else if (r < 0.5) audio.dog(at(R.range(-22, 22), R.range(-22, 22)), R.int(2, 4))
    else if (r < 0.56) audio.cough(at(R.range(-9, 9), R.range(-9, 9), 1.6), R.int(1, 3))
    else if (r < 0.62) audio.snake(at(R.range(-4, 4), R.range(-4, 4), 0.2))
    else if (r < 0.68) audio.windGust(0.8)
    else if (r < 0.73) { audio.rainSwell(0.8); if (Math.random() < 0.4) audio.thunder(2.5) }
    else if (r < 0.78) audio.howl(at(R.range(-16, 16), R.range(-16, 16)))
    else if (r < 0.83) audio.eyeShimmer(at(R.range(-12, 12), R.range(-12, 12)))
    else if (r < 0.87) audio.shadowWhoosh(at(R.range(-8, 8), R.range(-8, 8)))
    else if (r < 0.9) audio.cloth(at(R.range(-5, 5), R.range(-5, 5)))
    else if (r < 0.93) audio.figureMoan(at(R.range(-16, 16), R.range(-16, 16)))
    else if (r < 0.96) audio.echoCall(at(R.range(-10, 10), R.range(-10, 10)))
    else audio.drone(2, 0.1)
    // Give the hearer a direction to turn toward: an off-axis point in the dark.
    const ang = r * Math.PI * 2
    if (this.onEvent) this.onEvent('ambient', { x: p.x + Math.cos(ang) * 8, y: 1.3, z: p.z + Math.sin(ang) * 8 })
  }

  // Close, movement-triggered beats: the forest answers footsteps.
  walkBeat(G) {
    const p = G.player.pos
    const at = (dx, dz, y = 1) => ({ x: p.x + dx, y, z: p.z + dz })
    const r = Math.random()
    if (r < 0.2) audio.snake(at(R.range(-2, 2), R.range(-2, 2), 0.15))
    else if (r < 0.36) audio.cough(at(R.range(-7, -3), R.range(-7, 7), 1.6), R.int(1, 2))
    else if (r < 0.5) audio.whisper(at(R.range(-3, 3), R.range(-3, 3), 1.5), R.int(4, 8))
    else if (r < 0.62) audio.leaves(at(R.range(-5, 5), R.range(-5, 5)), 0.9)
    else if (r < 0.72) audio.dog(at(R.range(-18, 18), R.range(-18, 18)), R.int(2, 3))
    else if (r < 0.82) { audio.windGust(0.9); if (G.camShake) G.camShake(0.22) }
    else if (r < 0.9) audio.rainSwell(0.9)
    else audio.puff(Math.random() < 0.5 ? -0.8 : 0.8)
    this.kick(0.08 + this.value * 0.06)
    if (this.onEvent) this.onEvent('walk-beat', at(R.range(-6, 6), R.range(-6, 6)))
  }

  flash(white = false, ms = 90) {
    if (!this.flashEl) return
    clearTimeout(this.flashTimer)
    this.flashEl.classList.toggle('white', white)
    this.flashEl.style.opacity = white ? '0.92' : '1'
    this.flashTimer = setTimeout(() => { this.flashEl.style.opacity = '0' }, ms)
  }

  scare(kind = 'sting', intensity = 1) {
    if (!this.G) return
    if (this.onEvent) this.onEvent('scare-' + kind, null)
    const G = this.G
    const P = (dx, dz, y = 1) => ({ x: G.player.pos.x + dx, y, z: G.player.pos.z + dz })
    const fl = (ms = 80) => { if (!(G.cfg && G.cfg.reduceFlash)) this.flash(false, ms) }
    const sh = (v) => { if (G.camShake) G.camShake(G.cfg && G.cfg.reduceShake ? v * 0.25 : v) }
    const hush = (ms) => { audio.silence(true); clearTimeout(this.silenceTimer); this.silenceTimer = setTimeout(() => audio.silence(false), ms) }
    if (kind === 'silence') {
      audio.silence(true); audio.drone(2.4, 0.2)
      clearTimeout(this.silenceTimer)
      this.silenceTimer = setTimeout(() => audio.silence(false), 2200)
      this.kick(0.3)
      return
    }
    if (kind === 'creature') {
      this.apparition('tall', { dist: 7, life: 2.5, angle: 0.25 })
      audio.figureMoan(G.player.pos); audio.themeSting(intensity); fl(70)
      sh(1.6); audio.tinnitus(3000, 1.6, 0.14)
      this.kick(0.5)
      return
    }
    if (kind === 'scream') {
      hush(2400); audio.scream(P(-4, 6)); audio.themeSting(intensity); fl(110); sh(1.5)
      this.apparition('tall', { dist: 5, life: 2.2, angle: 0.35 })
      setTimeout(() => audio.tinnitus(3000, 1.4, 0.13), 160); this.kick(0.55)
      return
    }
    if (kind === 'dog') {
      audio.dog(P(-3, 7), 4); audio.rustle(P(2, 3), 0.9); sh(0.7)
      this.apparition('crawler', { dist: 4.5, life: 2.4, angle: 0.4 }); this.kick(0.4)
      return
    }
    if (kind === 'snake') {
      audio.snake(P(0.8, -0.6, 0.15)); audio.gasp(); fl(60); sh(0.5); this.kick(0.45)
      return
    }
    if (kind === 'cough') {
      audio.cough(P(-2, 5, 1.6), 2); audio.puff(-0.6); sh(0.5)
      this.apparition('shadow', { dist: 5, life: 2, angle: 0.3 }); this.kick(0.4)
      return
    }
    if (kind === 'whisper') {
      audio.whisper(P(-1, 1.5, 1.5), 9); audio.puff(0.7); sh(0.4)
      this.apparition('shadow', { dist: 6, life: 2, angle: 0.5 }); this.kick(0.35)
      return
    }
    // default: hard sting, black flash, camera jolt, a shape almost on top of the player
    audio.themeSting(intensity); audio.shadowWhoosh(G.player.pos); audio.cloth(G.player.pos)
    fl(80); sh(1.2 + intensity)
    this.apparition('shadow', { dist: R.range(5, 8), life: 1.8, angle: R.range(0.2, 0.6) })
    setTimeout(() => audio.tinnitus(R.range(2400, 3600), 1.3, 0.12), 180)
    this.kick(0.45)
  }

  fovFactor() { return 1 - clamp(this.value, 0, 1) * 0.075 }

  updateFigures(dt, G) {
    if (!this.figures.length || !G.camera) return
    const cam = G.camera
    cam.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize()
    for (const f of this.figures) {
      if (f.life <= 0) { f.group.visible = false; continue }
      f.life -= dt
      _dir.subVectors(f.group.position, cam.position); _dir.y = 0
      const dist = _dir.length()
      _dir.normalize()
      const ang = Math.acos(clamp(_fwd.dot(_dir), -1, 1))
      let want = 0
      if (dist < 28 && ang > 0.42 && ang < 2.25) {
        want = clamp((ang - 0.42) / 0.45, 0, 1) * clamp((28 - dist) / 9, 0, 1)
      }
      if (f.kind === 'eyes') want = dist < 20 && ang > 0.3 && ang < 2.6 ? 0.95 * clamp((20 - dist) / 6, 0, 1) : 0
      f.fade += (want - f.fade) * (1 - Math.exp(-dt * (want > f.fade ? 8 : 2.6)))
      for (const m of f.mats) m.opacity = f.fade * (m.color && m.color.getHex() === 0xeaf6ff ? 1 : 0.7)
      floatGhost(f.group, dt)
      f.group.visible = f.fade > 0.02 && f.life > 0
    }
  }

  // Pick a zone-appropriate wrongness. Returns true when an event fired.
  zoneEvent(G, zone, voicesQuiet) {
    const def = ZONES[zone] || ZONES.road
    const list = def.events || []
    const corrupt = this.corrupt[zone] || 0
    for (const [kind, p] of list) {
      if (Math.random() > p * (1 + corrupt * 0.5)) continue
      const L = G.level, ref = L && L.refs
      let pos = null
      if (kind === 'lateFootstep' && ref && ref.bikePos) pos = { x: ref.bikePos.x, z: ref.bikePos.z }
      if (kind === 'branchSnap' && ref && ref.firePit) pos = { x: ref.firePit.x, z: ref.firePit.z }
      // A high-dread familiar place twists a comfort sound into a threat.
      if (corrupt && (kind === 'rustle' || kind === 'creak' || kind === 'drip')) {
        audio.whisper(pos, 4); this.kick(0.14); return true
      }
      const fn = audio[kind]
      if (typeof fn === 'function') { fn(pos, 1); this.kick(0.1); return true }
      if (kind === 'figureMoan' || kind === 'eyeShimmer' || kind === 'ashPrint') {
        this.apparition(kind === 'eyeShimmer' ? 'eyes' : 'tall', { dist: R.range(9, 16), life: 3 })
        this.kick(0.14); return true
      }
      if (kind === 'lateFootstep' || kind === 'footstepPair' || kind === 'branchSnap') {
        audio.footstep('dirt', 1, pos); this.kick(0.12); return true
      }
    }
    return false
  }

  update(dt, G) {
    if (!G || !G.level) return
    this.t += dt
    const name = G.level.name || ''
    if (name !== this.level) { this.level = name; this.onLevel(name) }

    for (let i = this.events.length - 1; i >= 0; i--) {
      if (this.t >= this.events[i].at) { const e = this.events[i]; this.events.splice(i, 1); try { e.fn() } catch (err) {} }
    }

    const base = BASE[name] ?? 0.1
    const corruptBoost = (this.corrupt[name] || 0) * 0.12
    this.target = clamp(base + (G.fear || 0) * 0.5 + (G.fearT || 0) * 0.22 + this.kickV + this.rampV * 0.4 + corruptBoost, 0, 1)
    this.kickV = Math.max(0, this.kickV - dt * 0.32)
    this.value += (this.target - this.value) * (1 - Math.exp(-dt * 1.3))

    if (this.dreadEl) { const o = (this.value * 0.82).toFixed(3); if (this.dreadEl.style.opacity !== o) this.dreadEl.style.opacity = o }
    // Publish the director's tension to CSS at 2-decimal granularity (max ~100
    // writes over a full ramp) so the HUD itself can show the story's dread.
    if (typeof document !== 'undefined') {
      const dv = this.value.toFixed(2)
      if (dv !== this._cssDread) { this._cssDread = dv; document.documentElement.style.setProperty('--dread', dv) }
      const tv = (this.value * (this.rampV > 0.4 ? 1.4 : 1)).toFixed(2)
      if (tv !== this._cssTremor) { this._cssTremor = tv; document.documentElement.style.setProperty('--tremor', tv) }
      const high = this.value > 0.62 ? 'high' : ''
      if (high !== this._fearFlag) { this._fearFlag = high; document.body.dataset.fear = high }
      // A corrupted safe place wears its dread openly.
      const zc = Object.keys(this.corrupt).length ? 'corrupt' : ''
      if (zc !== this._corruptFlag) { this._corruptFlag = zc; document.body.classList.toggle('corrupt', !!zc) }
    }
    if (audio.setTension) audio.setTension(this.value)
    audio.st.breathRate = 0.25 + this.value * 1.05
    audio.st.breathDepth = 0.2 + this.value * 0.85

    const p = G.player
    const moving = p && p.mode === 'walk' && Math.abs(p.vel) > 0.6
    const voicesQuiet = this.quietLevel || G.speaking || G.paused || (G.eventBusy && G.eventBusy())

    this.beatT -= dt
    if (this.beatT <= 0) {
      this.beatT = R.range(10, 22) * (1 - this.value * 0.5)
      if (this.value > 0.16 && !voicesQuiet) {
        // Prefer a zone-specific wrongness; sometimes nothing happens at all.
        if (!this.zoneEvent(G, name, voicesQuiet)) this.ambientBeat(G)
      }
    }

    // Panorama: a continuous ring of distant activity, quickening with fear and movement.
    this.panoT = (this.panoT === undefined ? R.range(3, 6) : this.panoT) - dt * (moving ? 1.5 : 1)
    if (this.panoT <= 0) {
      this.panoT = R.range(4, 9) * (1 - this.value * 0.45)
      if (audio.ctx && !G.paused && !voicesQuiet) this.panorama(G)
    }

    // The forest reacts to footsteps: snakes near the boot, a cough just out
    // of sight, whispering at the ear, gusts and rain swells between trees.
    if (moving) {
      this.walkBeatT -= dt
      if (this.walkBeatT <= 0) {
        this.walkBeatT = R.range(8, 17) * (1 - this.value * 0.45)
        if (this.value > 0.14 && !voicesQuiet && Math.random() < 0.7) this.walkBeat(G)
      }
      this.closeT -= dt * 1.5
    } else this.closeT -= dt * 0.4
    if (this.closeT <= 0 && this.value > 0.42) {
      this.closeT = R.range(32, 60)
      this.apparition('tall', { dist: R.range(4, 7), life: 1.6, angle: R.range(0.35, 0.75) })
      audio.puff(Math.random() < 0.5 ? -0.7 : 0.7)
      this.kick(0.3)
    }

    this.scareT -= dt
    if (this.scareT <= 0 && this.value > 0.4 && !voicesQuiet) {
      this.scareT = R.range(24, 52)
      const kinds = ['sting', 'sting', 'creature', 'scream', 'dog', 'snake', 'cough', 'whisper']
      this.scare(kinds[Math.floor(Math.random() * kinds.length)], 0.7)
    }

    this.updateFigures(dt, G)
  }

  reset() {
    this.value = 0; this.kickV = 0; this.rampV = 0; this.level = null; this.events = []
    this.corrupt = {}; this.forbiddenActive = false
    clearTimeout(this._telegraphT); clearTimeout(this._forbiddenT); clearTimeout(this._isolateT)
    this.beatT = R.range(6, 11); this.scareT = R.range(24, 40)
    this.walkBeatT = R.range(7, 13); this.closeT = R.range(26, 46)
    this.figures.forEach(f => { f.life = 0; f.group.visible = false })
    if (this.dreadEl) this.dreadEl.style.opacity = '0'
    if (typeof document !== 'undefined') { document.body.dataset.scene = ''; document.documentElement.style.setProperty('--dread', '0'); this._cssDread = '0' }
    audio.st.breathRate = 0.25; audio.st.breathDepth = 0.2
    if (audio.setTension) audio.setTension(0)
    audio.silence(false)
  }
}

export const horror = new Horror()

// Companion brain — a small utility system that gives the friend his own life.
//
// He is NOT a rubber band: he has drifting drives (curiosity, energy, attention,
// sociability), weighs several actions by context, commits to one for a while,
// and only the story / horror director can overrule him. Decisions are made a
// couple of times a second, not every frame, which also stops the old "circling
// the player" behaviour caused by re-pathing toward the player each tick.
import { clamp, R } from './util.js'

const ACTIONS = ['follow', 'look', 'investigate', 'lead', 'wait', 'space', 'gesture']

export const companionBrain = {
  G: null, c: null,
  action: 'follow', actionT: 0, decideT: 0,
  drives: { curiosity: .45, energy: .75, attention: .4, sociability: .6 },
  target: null, lookT: 0, lastPos: null, stillT: 0, voiceT: 40,

  attach(G, c) {
    this.G = G; this.c = c
    this.action = 'follow'; this.actionT = 0; this.decideT = R.range(1, 2)
    this.drives = { curiosity: R.range(.35, .6), energy: .8, attention: .3, sociability: R.range(.5, .75) }
    this.target = null; this.lookT = 0; this.lastPos = null; this.stillT = 0; this.voiceT = R.range(25, 45)
    if (c) c.ai = c.ai || { state: 'calm', cooldown: 0 }
  },

  // The horror director can spike his attention without touching his movement.
  notice(pos, weight = .5) {
    this.drives.attention = clamp(this.drives.attention + weight, 0, 1)
    if (pos) this.target = { x: pos.x, y: pos.y ?? 1.4, z: pos.z }
  },

  _util(name, G, c, p, tense) {
    const d = this.drives, dp = Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z)
    const moving = Math.abs(p.vel || 0) > .6
    switch (name) {
      case 'follow': return .42 + clamp((dp - 2.2) / 8, 0, .5) + tense * .3 - d.curiosity * .18
      case 'look': return .24 + d.curiosity * .42 + (!moving ? .16 : 0) - tense * .35
      case 'investigate': return .18 + d.curiosity * .42 + (this.target ? .34 : 0) - tense * .25 - (dp > 11 ? .5 : 0)
      case 'lead': return .2 + (G.goal ? .34 : 0) + (!moving ? .12 : 0) + d.sociability * .1 - tense * .3
      case 'wait': return .16 + (1 - d.energy) * .4 + (moving ? .18 : 0) + tense * .12
      case 'space': return .08 + (dp < 1.35 ? .82 : 0) + d.energy * .08
      case 'gesture': return .12 + d.sociability * .34 + (dp < 5 && !moving ? .18 : 0) - tense * .4
    }
    return 0
  },

  update(dt, G, horror) {
    const c = this.c || G.comp
    if (!c || !c.ai || c.attach || c.hidden || c.mode !== 'follow' || G.auto || G.speaking || G.camOverride || G.onUpdate) return
    const p = G.player
    if (!p) return
    const d = this.drives
    const tense = clamp(Math.max(horror ? horror.value : 0, (G.fear || 0) * .7) - (G.warm || 0) * .25, 0, 1)

    // Drifts: curiosity builds while idle, energy drains on the move, attention fades.
    const moving = (c.speed || 0) > .4
    d.curiosity = clamp(d.curiosity + dt * (moving ? .006 : .014), 0, 1)
    d.energy = clamp(d.energy + dt * (moving ? -.012 : .02), 0, 1)
    d.attention = clamp(d.attention - dt * .035, 0, 1)
    d.sociability = clamp(d.sociability + dt * .004, .25, .9)

    // Stuck detection — if he has not moved for a while, drop the current action.
    if (!this.lastPos) this.lastPos = c.pos.clone()
    const moved = Math.hypot(c.pos.x - this.lastPos.x, c.pos.z - this.lastPos.z)
    this.stillT = moved < .12 ? this.stillT + dt : 0
    this.lastPos.copy(c.pos)
    if (this.stillT > 4) { this.actionT = 0; this.decideT = 0; this.stillT = 0 }

    this.actionT -= dt; this.decideT -= dt; this.lookT -= dt; this.voiceT -= dt
    if (this.actionT <= 0 || this.decideT <= 0) {
      let best = 'follow', score = -1
      for (const a of ACTIONS) {
        let u = this._util(a, G, c, p, tense) + R.range(-.06, .06)
        if (a === this.action) u += .12 // commit to an action; no jitter
        if (u > score) { score = u; best = a }
      }
      if (best !== this.action) {
        this.action = best
        this.actionT = R.range(2.6, 5.5)
        this.target = null
        if (best === 'investigate') {
          const gx = G.goal && Math.hypot(G.goal.x - c.pos.x, G.goal.z - c.pos.z) < 22 ? G.goal : null
          const ang = p.yaw + R.range(-.9, .9), rad = R.range(3.5, 8)
          this.target = gx ? { x: gx.x, y: 1.4, z: gx.z }
            : { x: p.pos.x + Math.sin(ang) * rad, y: 1.4, z: p.pos.z + Math.cos(ang) * rad }
        }
        if (best === 'look') {
          const ang = c.yaw + R.range(-1.3, 1.3)
          this.target = { x: c.pos.x + Math.sin(ang) * 6, y: 1.6 + R.range(-.4, .5), z: c.pos.z + Math.cos(ang) * 6 }
        }
      }
      this.decideT = R.range(1.4, 2.6)
      if (this.action !== 'investigate' && this.action !== 'look') this.target = null
    }

    // ---- execute the committed action ---------------------------------------
    const dp = Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z)
    switch (this.action) {
      case 'follow': {
        // Aim for a point BEHIND and slightly beside the player, not his exact
        // position — that is what produced the old endless circling.
        const back = 4.0, side = (c.role === 'hearer' ? 1.4 : -1.4)
        const f = { x: Math.sin(p.yaw), z: Math.cos(p.yaw) }
        const tx = p.pos.x - f.x * back - f.z * side
        const tz = p.pos.z - f.z * back + f.x * side
        // Give the player space: only close the gap when clearly left behind.
        if (dp > 5.0 || Math.hypot(c.pos.x - tx, c.pos.z - tz) > 5.5) {
          c.path = [{ x: tx, z: tz }]; c.walkSpeed = Math.abs(p.vel || 0) > 4 ? 2.9 : 1.75
        } else c.path = []
        if (this.lookT <= 0) { c.look(null); this.lookT = R.range(2, 5) }
        break
      }
      case 'look': {
        c.path = []
        if (this.target) { c.look(this.target); c.face(this.target) }
        if (this.actionT < .6) c.look(null)
        break
      }
      case 'investigate': {
        if (!this.target) { this.actionT = 0; break }
        const d = Math.hypot(c.pos.x - this.target.x, c.pos.z - this.target.z)
        if (d > 1.2) { c.path = [{ x: this.target.x, z: this.target.z }]; c.walkSpeed = 1.35; c.look(this.target); c.face(this.target) }
        else { c.path = []; c.look(this.target); if (d.curiosity > .6) c.P.setPose('stand') }
        break
      }
      case 'lead': {
        if (!G.goal) { this.actionT = 0; break }
        const g = G.goal, dg = Math.hypot(c.pos.x - g.x, c.pos.z - g.z)
        if (dg > 2 && dp < 16) { c.path = [{ x: g.x, z: g.z }]; c.walkSpeed = 2.25; c.face(g); c.look({ x: g.x, y: 1.5, z: g.z }) }
        else c.path = []
        break
      }
      case 'wait': {
        c.path = []; c.face(p.pos); c.look({ x: p.pos.x, y: 1.5, z: p.pos.z })
        d.energy = clamp(d.energy + dt * .04, 0, 1)
        break
      }
      case 'space': {
        const a = Math.atan2(c.pos.x - p.pos.x, c.pos.z - p.pos.z)
        c.path = [{ x: p.pos.x + Math.sin(a) * 2.6, z: p.pos.z + Math.cos(a) * 2.6 }]
        c.walkSpeed = 1.0; c.look(p.pos)
        break
      }
      case 'gesture': {
        c.path = []
        c.face(p.pos); c.look({ x: p.pos.x, y: 1.55, z: p.pos.z })
        if (c.P.pose === 'stand' && this.actionT > 1.2 && R.next() < dt * .8) {
          const gestures = ['idle2', 'idle3', 'idle4', 'idle5', 'talk'] // 5 different lines
          c.pose(gestures[Math.floor(R.next() * gestures.length)])
        }
        if (c.P.pose === 'talk' && this.actionT < .8) c.pose('stand')
        break
      }
    }
    if (c.P.pose === 'talk' && this.action !== 'gesture') c.pose('stand')

    // A rare, context-aware mutter in daylight — he has an opinion, not a script.
    if (this.voiceT <= 0 && tense < .25 && dp < 7 && !G.eventBusy?.() && this.action === 'look' && G.ui) {
      this.voiceT = R.range(50, 90)
      const lines = [
        ['ये रास्ता पहले से आया है ... शायद मैं भूल गया।', 'This road looks familiar ... maybe I forgot.'],
        ['थोड़ा ठहरते हैं, हवा बदली लग रही है।', 'Let us pause a moment, the air has changed.'],
        ['तुम आगे देखो, मैं पीछे संभाल लेता हूँ।', 'You watch ahead, I will keep the back.']
      ]
      const l = lines[Math.floor(R.next() * lines.length)]
      G.ui.say('Nishant', l[0], l[1], { pos: { x: c.pos.x, y: 1.5, z: c.pos.z }, voice: false, dur: 3.2 })
    }
  }
}

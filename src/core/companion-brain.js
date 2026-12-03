// Companion brain — an autonomous utility/needs system for the friend you are
// NOT playing. He is not a rubber band: he has drifting needs, weighs a handful
// of goals by context, commits to one for a while, and only the story / horror
// director can overrule him.
// @ts-nocheck — this module drives DYNAMIC actor objects (c.pos, c.path, c.P …)
// whose shape is not describable in the untyped game core; type-checking it
// produces only false implicit-any noise. Behaviour is covered by the anim/unit
// gates and playtests.
//
// Design:
//  * NEEDS (0..1) drift over time: energy, curiosity, sociability, alertness.
//    They bias which goal he picks; the goal itself is chosen by a utility score
//    with hysteresis so he never jitters between choices.
//  * GOALS: follow, watch, investigate, lead, rest, give_space, gesture.
//  * NAVIGATION is collision-aware: before committing to a straight line, the
//    planner probes G.level.walk.query and fans out to the clearest heading, so
//    he walks AROUND trees/sofas/walls instead of into them (actor.update also
//    resolves him out of geometry each frame, but sliding alone gets him stuck).
//  * REST: when tired and the player is idle, he finds a nearby seat (a level
//    refs Vector3 whose name reads like a seat), walks to it, sits, then gets up.
//  * GATES: identical to before — the story/horror layers call update() only
//    when he is free; the guards below reproduce the old early-returns exactly.
import { clamp, R } from './util.js'

const GOALS = ['follow', 'watch', 'investigate', 'lead', 'rest', 'give_space', 'gesture']

// Words that mark a level.refs Vector3 as something he can sit on.
const SEAT_RE = /bench|seat|sit|rest|rock|stump|charpai|bed|sofa|cot/i
const SEAT_RANGE = 9      // how far he will walk to a seat when tired
const SEAT_RANGE_SQ = SEAT_RANGE * SEAT_RANGE

// Reusable scratch for per-frame probing (no per-frame allocation in nav).
const _probeOffsets = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.3, -2.3, Math.PI]

export const companionBrain = {
  G: null, c: null,
  goal: 'follow', goalT: 0, decideT: 0,
  needs: { energy: .8, curiosity: .45, sociability: .6, alertness: .2 },
  target: null, lookT: 0, lastPos: null, stillT: 0, voiceT: 40,
  seat: null,           // committed seat { x, z, y } for a 'rest'
  restT: 0,             // remaining rest time
  stuckRepath: 0,       // when >0, force a fresh nav plan

  /** @param {any} G @param {any} c */
  attach(G, c) {
    this.G = G; this.c = c
    this.goal = 'follow'; this.goalT = 0; this.decideT = R.range(1, 2)
    // Personality: the seer is more curious/alert, the hearer more sociable.
    const seer = c && c.role === 'seer'
    this.needs = {
      energy: R.range(.7, .9),
      curiosity: seer ? R.range(.5, .75) : R.range(.3, .55),
      sociability: seer ? R.range(.45, .65) : R.range(.6, .85),
      alertness: seer ? .3 : .18
    }
    this.target = null; this.lookT = 0; this.lastPos = null; this.stillT = 0
    this.voiceT = R.range(30, 60); this.seat = null; this.restT = 0; this.stuckRepath = 0
    if (c) { c.ai = c.ai || {}; c._resting = false }
  },

  // The horror director spikes attention without touching movement.
  notice(pos, weight = .5) {
    this.needs.alertness = clamp(this.needs.alertness + weight, 0, 1)
    if (pos) this.target = { x: pos.x, y: pos.y ?? 1.4, z: pos.z }
  },

  // ---- collision-aware planner -------------------------------------------
  // Sets c.path toward (tx,tz). If the straight approach is blocked, probes a fan
  // of headings and picks the one that is clear AND still points roughly at the
  // target, so he walks around an obstacle rather than into it.
  _plan(c, tx, tz, speed) {
    const walk = this.G && this.G.level && this.G.level.walk
    let gx = tx, gz = tz
    if (walk && walk.query) {
      const dx = tx - c.pos.x, dz = tz - c.pos.z, d = Math.hypot(dx, dz) || 1
      const ax = dx / d, az = dz / d
      // Is the immediate step toward the target clear? d>0 means blocked.
      const aheadBlocked = walk.query(c.pos.x + ax * 1.5, c.pos.z + az * 1.5, 0.4).d > 0
      if (aheadBlocked) {
        let bestA = null, bestScore = Infinity
        for (const off of _probeOffsets) {
          const a = Math.atan2(ax, az) + off
          const px = c.pos.x + Math.sin(a) * 1.7, pz = c.pos.z + Math.cos(a) * 1.7
          const q = walk.query(px, pz, 0.4)
          if (q.d > 0) continue                 // heading into a wall too
          // Prefer headings near the target and near the current facing (smooth).
          const along = Math.sin(a) * ax + Math.cos(a) * az
          const facing = Math.sin(a - c.yaw) // 0 = straight ahead
          const score = (1 - along) * 1.4 + Math.abs(facing) * 0.5
          if (score < bestScore) { bestScore = score; bestA = a }
        }
        if (bestA !== null) { gx = c.pos.x + Math.sin(bestA) * 1.7; gz = c.pos.z + Math.cos(bestA) * 1.7 }
      }
    }
    c.path = [{ x: gx, z: gz }]; c.walkSpeed = speed
  },

  // Distance-aware target point behind/beside the player (never his exact spot —
  // that was what produced the old endless circling).
  _followPoint(c, p, back, side) {
    const f = { x: Math.sin(p.yaw), z: Math.cos(p.yaw) }
    return {
      x: p.pos.x - f.x * back - f.z * side,
      z: p.pos.z - f.z * back + f.x * side
    }
  },

  // Nearest restable seat to the companion (level refs Vector3 whose name reads
  // like seating). Returns { x, z, y } or null.
  _findSeat(c) {
    const L = this.G && this.G.level
    const refs = L && L.refs
    if (!refs) return null
    let best = null, bestD = SEAT_RANGE_SQ
    for (const name in refs) {
      if (!SEAT_RE.test(name)) continue
      const v = refs[name]
      if (!v || typeof v.x !== 'number' || typeof v.z !== 'number') continue
      const d = (v.x - c.pos.x) ** 2 + (v.z - c.pos.z) ** 2
      if (d < bestD) { bestD = d; best = { x: v.x, z: v.z, y: v.y || 0 } }
    }
    return best
  },

  // Seated "rest" pose helper — sit on the seat, low hips, face the player.
  _sitOn(c, seat) {
    c.path = []
    if (!c._resting) {
      c._resting = true
      if (c.P && c.P.setPose) c.P.setPose('sit', { seatY: 0.42 })
      else c.pose && c.pose('sit')
    }
  },
  _standUp(c) {
    if (!c._resting) return
    c._resting = false
    if (c.pose) c.pose('stand')
  },

  // ---- utility scoring ----------------------------------------------------
  _util(name, c, p, dp, moving, tense) {
    const n = this.needs
    switch (name) {
      // Stay with the player — the baseline, stronger when sociable / far away.
      case 'follow': return .40 + clamp((dp - 2.2) / 8, 0, .5) + tense * .3 - n.curiosity * .15
      // Stand and look — curious, idle, calm.
      case 'watch': return .16 + n.curiosity * .4 + (!moving ? .16 : 0) - tense * .35
      // Go look at a point of interest.
      case 'investigate': return .14 + n.curiosity * .45 + (this.target ? .34 : 0) - tense * .25 - (dp > 12 ? .6 : 0)
      // Walk ahead toward the story goal.
      case 'lead': return .18 + (this.G.goal ? .34 : 0) + (!moving ? .12 : 0) - tense * .3
      // Sit and recover — only worthwhile when tired and the player is settled.
      case 'rest': {
        const canRest = n.energy < .45 && !moving && dp < 14 && tense < .45
        return canRest ? (.5 + (1 - n.energy) * .6 + (this._findSeat(c) ? .2 : 0)) : -1
      }
      // Back off when crowded (strong when very close).
      case 'give_space': return .05 + (dp < 1.35 ? .9 : 0) + n.energy * .06
      // Little gestures near the player — sociable, calm, stationary.
      case 'gesture': return .10 + n.sociability * .34 + (dp < 5 && !moving ? .18 : 0) - tense * .4
    }
    return 0
  },

  // The companion's on-screen name is whichever friend the player did NOT pick,
  // so his own recorded clips are keyed to that name (lineId(who, hi)).
  _speaker(G) { return this.c && this.c.key === 'nishan' ? 'Nishan' : 'Nishant' },

  update(dt, G, horror) {
    const c = this.c || G.comp
    // If the story/horror layer has taken control, drop any resting pose so he
    // is not left stuck sitting when the next scripted beat moves him.
    if (c && c._resting && (!c.ai || c.attach || c.mode !== 'follow' || G.auto || G.speaking || G.camOverride || G.onUpdate)) this._standUp(c)
    // Same gates as the original brain: only drive him when the story/horror
    // layers are not controlling him.
    if (!c || !c.ai || c.attach || c.hidden || c.mode !== 'follow' || G.auto || G.speaking || G.camOverride || G.onUpdate) return
    const p = G.player
    if (!p) return
    const n = this.needs
    const tense = clamp(Math.max(horror ? horror.value : 0, (G.fear || 0) * .7) - (G.warm || 0) * .25, 0, 1)

    // ---- needs drift --------------------------------------------------------
    const moving = (c.speed || 0) > .4
    const resting = !!c._resting
    n.curiosity = clamp(n.curiosity + dt * (resting || moving ? .006 : .02), 0, 1)
    // Energy falls while walking, recovers while resting or standing still.
    n.energy = clamp(n.energy + dt * (moving ? -.014 : (resting ? .06 : .018)), 0, 1)
    n.alertness = clamp(n.alertness - dt * .04 + tense * dt * .1, 0, 1)
    n.sociability = clamp(n.sociability + dt * .004, .25, .95)

    // ---- stuck detection ----------------------------------------------------
    if (!this.lastPos) this.lastPos = c.pos.clone()
    const moved = Math.hypot(c.pos.x - this.lastPos.x, c.pos.z - this.lastPos.z)
    this.stillT = moved < .12 ? this.stillT + dt : 0
    this.lastPos.copy(c.pos)
    if (this.stillT > 3.5) { this.goalT = 0; this.decideT = 0; this.stillT = 0; this.stuckRepath = .6 }

    this.goalT -= dt; this.decideT -= dt; this.lookT -= dt; this.voiceT -= dt
    this.stuckRepath = Math.max(0, this.stuckRepath - dt)

    const dp = Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z)

    // ---- decide (a couple of times a second, with hysteresis) --------------
    if (this.goalT <= 0 || this.decideT <= 0) {
      let best = 'follow', score = -Infinity
      for (const g of GOALS) {
        let u = this._util(g, c, p, dp, moving, tense) + R.range(-.06, .06)
        if (g === this.goal) u += .12 // commit; no jitter
        if (u > score) { score = u; best = g }
      }
      if (best !== this.goal) {
        this._standUp(c)            // leaving 'rest' → stand
        this.goal = best
        this.goalT = R.range(2.6, 5.5)
        this.target = null
        this.seat = null; this.restT = 0
        if (best === 'investigate') {
          const gx = G.goal && Math.hypot(G.goal.x - c.pos.x, G.goal.z - c.pos.z) < 22 ? G.goal : null
          const ang = p.yaw + R.range(-.9, .9), rad = R.range(3.5, 8)
          this.target = gx ? { x: gx.x, y: 1.4, z: gx.z }
            : { x: p.pos.x + Math.sin(ang) * rad, y: 1.4, z: p.pos.z + Math.cos(ang) * rad }
        }
        if (best === 'watch') {
          const ang = c.yaw + R.range(-1.3, 1.3)
          this.target = { x: c.pos.x + Math.sin(ang) * 6, y: 1.6 + R.range(-.4, .5), z: c.pos.z + Math.cos(ang) * 6 }
        }
        if (best === 'rest') this.seat = this._findSeat(c)
      }
      this.decideT = R.range(1.3, 2.4)
      if (this.goal !== 'investigate' && this.goal !== 'watch') this.target = null
    }

    // ---- execute the committed goal ----------------------------------------
    switch (this.goal) {
      case 'follow': {
        this._standUp(c)
        const side = (c.role === 'hearer' ? 1.4 : -1.4)
        const t = this._followPoint(c, p, 4.0, side)
        if (dp > 5.0 || Math.hypot(c.pos.x - t.x, c.pos.z - t.z) > 5.5) {
          this._plan(c, t.x, t.z, Math.abs(p.vel || 0) > 4 ? 2.9 : 1.75)
        } else c.path = []
        if (this.lookT <= 0) { c.look(null); this.lookT = R.range(2, 5) }
        break
      }
      case 'watch': {
        this._standUp(c)
        c.path = []
        if (this.target) { c.look(this.target); c.face(this.target) }
        if (this.goalT < .6) c.look(null)
        break
      }
      case 'investigate': {
        this._standUp(c)
        if (!this.target) { this.goalT = 0; break }
        const d = Math.hypot(c.pos.x - this.target.x, c.pos.z - this.target.z)
        if (d > 1.2) {
          if (this.stuckRepath > 0 || !c.path.length) this._plan(c, this.target.x, this.target.z, 1.35)
          c.look(this.target); c.face(this.target)
        } else { c.path = []; c.look(this.target); if (n.curiosity > .6) c.pose('stand') }
        break
      }
      case 'lead': {
        this._standUp(c)
        if (!G.goal) { this.goalT = 0; break }
        const g = G.goal, dg = Math.hypot(c.pos.x - g.x, c.pos.z - g.z)
        if (dg > 2 && dp < 16) { this._plan(c, g.x, g.z, 2.25); c.face(g); c.look({ x: g.x, y: 1.5, z: g.z }) }
        else c.path = []
        break
      }
      case 'rest': {
        const seat = this.seat || this._findSeat(c)
        if (!seat) { this.goalT = 0; this._standUp(c); break }
        const ds = Math.hypot(c.pos.x - seat.x, c.pos.z - seat.z)
        if (ds > 0.6) {
          this._standUp(c)
          if (!c.path.length || this.stuckRepath > 0) this._plan(c, seat.x, seat.z, 1.3)
        } else {
          c.path = []
          this._sitOn(c, seat)
          this.restT += dt
          c.face(p.pos); c.look({ x: p.pos.x, y: 1.4, z: p.pos.z })
          // Stay long enough to actually recover, then get up.
          if (this.restT > R.range(7, 12) || n.energy > .92 || tense > .55) { this._standUp(c); this.restT = 0; this.goalT = 0 }
        }
        break
      }
      case 'give_space': {
        this._standUp(c)
        const a = Math.atan2(c.pos.x - p.pos.x, c.pos.z - p.pos.z)
        const txs = p.pos.x + Math.sin(a) * 2.6, tzs = p.pos.z + Math.cos(a) * 2.6
        if (!c.path.length || this.stuckRepath > 0) this._plan(c, txs, tzs, 1.0)
        c.look(p.pos)
        break
      }
      case 'gesture': {
        this._standUp(c)
        c.path = []
        c.face(p.pos); c.look({ x: p.pos.x, y: 1.55, z: p.pos.z })
        if (c.P.pose === 'stand' && this.goalT > 1.2 && R.next() < dt * .8) {
          const gestures = ['idle2', 'idle3', 'idle4', 'idle5', 'talk']
          c.pose(gestures[Math.floor(R.next() * gestures.length)])
        }
        if (c.P.pose === 'talk' && this.goalT < .8) c.pose('stand')
        break
      }
    }
    if (c.P.pose === 'talk' && this.goal !== 'gesture') c.pose('stand')

    // A rare, context-aware mutter in daylight — he has an opinion, not a script.
    // He speaks it in his OWN voice: the speaker name is mapped to the
    // companion's character (Nishant / Nishan), and the line is looked up in the
    // recorded pack. The lines are also in the devanagari form the voice pack
    // was generated from, so a clip plays instead of falling back to subtitles.
    if (this.voiceT <= 0 && tense < .25 && dp < 7 && !G.eventBusy?.() && G.ui) {
      this.voiceT = R.range(45, 80)
      // Branch by mood so he says something that fits what he is doing.
      const byGoal = {
        watch: [
          ['ये रास्ता पहले से आया है ... शायद मैं भूल गया।', 'This road looks familiar ... maybe I forgot.'],
          ['थोड़ा ठहरते हैं, हवा बदली लग रही है।', 'Let us pause a moment, the air has changed.'],
          ['तुम आगे देखो, मैं पीछे संभाल लेता हूँ।', 'You watch ahead, I will keep the back.'],
          ['कुछ सालों से यही जंगल है, बस आज शांत लग रहा है।', 'It has been this same forest for years — just quiet today.'],
          ['(दूर देखकर) यहाँ कुछ भी देर तक वैसा नहीं रहता।', '(looking off) Nothing here stays the same for long.']
        ],
        lead: [
          ['इस तरफ से आओ, मुझे रास्ता याद है।', 'Come this way, I remember the path.'],
          ['मैं आगे चलता हूँ, तुम पीछे रहो।', 'I will walk ahead, you stay behind.']
        ],
        rest: [
          ['पाँव दुख रहे हैं, दो मिनट रुकते हैं।', 'My feet hurt, let us stop two minutes.'],
          ['यहाँ बैठना ठीक है, चलो थोड़ा सुस्ता लें।', 'Sitting here is fine — let us rest a bit.']
        ],
        gesture: [
          ['देखो, वहाँ कुछ है।', 'Look, there is something over there.'],
          ['सुन रहे हो? आवाज़ आई थी।', 'Do you hear that? There was a sound.']
        ]
      }
      const lines = byGoal[this.goal] || byGoal.watch
      const l = lines[Math.floor(R.next() * lines.length)]
      // Speak with the companion's real voice pack id (his own recorded clips).
      G.ui.say(this._speaker(G), l[0], l[1], { pos: { x: c.pos.x, y: 1.5, z: c.pos.z }, dur: 3.6, mutter: true })
    }
  }
}

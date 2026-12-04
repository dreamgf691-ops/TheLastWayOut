// Town life — ambient NPCs stop being statues. Each one gets a private
// routine (sit, laugh, phone, drink, argue, smoke, stretch, tend a stall,
// wander, or turn to watch someone walk past) that rotates on its own timer, and
// talking to them interrupts it with a short "talking" beat before they go back
// to a DIFFERENT activity. Story actors and the companion are left alone. Uses
// the clip names exposed by glbHuman.
// @ts-nocheck — like companion-brain.js: this module drives DYNAMIC actor
// objects (a.pos, a.P, G.player …) whose shape is not describable in the
// untyped game core; a typed member read would otherwise resolve to 'never'.
// Behaviour is covered by the unit/anim gates.
import { R, clamp } from './util.js'
import { ui } from './ui.js'
import { lineId } from './hash.js'
import { castTopics as CAST_TOPICS, castName as CAST_NAME } from './cast.js'

const ACTIVITIES = [
  { id: 'sit', pose: 'sit', min: 8, max: 18, weight: 1.1, sit: true },
  { id: 'phone', pose: 'idle2', min: 6, max: 14, weight: 1.0, lookDown: true },
  { id: 'laugh', pose: 'idle3', min: 3, max: 7, weight: .9 },
  { id: 'drink', pose: 'idle4', min: 4, max: 9, weight: .8 },
  { id: 'smoke', pose: 'drink', min: 6, max: 12, weight: .55, near: -1.6, lookAround: true },
  { id: 'argue', pose: 'argue', min: 4, max: 8, weight: .55, near: -0.9, leanIn: true },
  { id: 'stretch', pose: 'idle5', min: 4, max: 8, weight: .5 },
  { id: 'watch', pose: 'idle', min: 5, max: 12, weight: 1.4, lookAround: true },
  { id: 'greet', pose: 'idle', min: 3, max: 6, weight: .9, watchPlayer: true },
  { id: 'walk', pose: 'idle', min: 6, max: 14, weight: 1.3, walk: true }
]
const ROLE_BIAS = {
  chaiwala: { phone: .4, sit: .2, walk: .1, greet: 1.4, smoke: .8 },
  shopkeeper: { sit: 1.2, phone: .6, greet: 1.3 },
  farmer: { walk: 1.2, sit: .4, smoke: 1.2, stretch: .8 },
  gatekeeper: { sit: 1.8, watch: 1.2, walk: .1 },
  kid: { laugh: 1.6, walk: 1.2, sit: .3, greet: 1.1 },
  manish: { phone: 2.0, sit: .6, watch: .5, smoke: 1.2 },
  nikhil: { watch: 1.8, walk: 1.2 },
  suraj: { drink: 2.0, sit: 1.0, smoke: 1.3 },
  abhishek: { walk: 2.0, phone: .8 },
  adarsh: { sit: 2.0, phone: .8, smoke: 1.4 },
  aditya: { watch: 2.2, phone: .6, argue: 1.0 },
  karan: { phone: 1.6, laugh: 1.2, sit: .7, smoke: 1.2 },
  daksh: { laugh: 2.4, walk: .8 },
  harsh: { laugh: 2.0, watch: 1.2, argue: .9 },
  aunty: { sit: 1.8, watch: .8, greet: 1.2 },
  police: { watch: 2.4, walk: 1.0, greet: 1.1 },
  mother: { sit: 2.2, phone: .8, watch: 1.6, laugh: .4, walk: 0 },
  mummy: { sit: 2.2, phone: .8, watch: 1.6, laugh: .4, walk: 0 },
  uncle: { sit: 1.6, argue: .8 },
  chacha: { sit: 1.2, walk: 1.0, phone: .6, greet: 1.2 }
}

export const townlife = {
  G: null, actors: new Set(),

  reset() { this.actors.clear() },

  attach(G) { this.G = G },

  _pick(a) {
    const key = String(a.key || '').toLowerCase(), bias = ROLE_BIAS[key] || {}
    let total = 0
    const weights = ACTIVITIES.map(x => {
      const w = Math.max(.05, x.weight * (bias[x.id] ?? 1))
      total += w; return w
    })
    let r = R.next() * total
    for (let i = 0; i < ACTIVITIES.length; i++) {
      r -= weights[i]
      if (r <= 0) return ACTIVITIES[i]
    }
    return ACTIVITIES[ACTIVITIES.length - 1]
  },

  // ---- seating -----------------------------------------------------------
  // Ambient sit activities must own a real chair. Without a claim the NPC
  // crouched wherever it happened to stand — often in mid-air (the kitchen
  // bug). These helpers find a free seat near the actor's home, walk to it,
  // and anchor the pose to the seat surface.
  _seatNear(a, maxDist = 7) {
    const L = this.G && this.G.level
    if (!L || !Array.isArray(L.seats) || !L.seats.length) return null
    let best = null, bd = maxDist
    for (const s of L.seats) {
      if (s.taken && s.taken !== a) continue
      const d = Math.hypot(s.x - a.pos.x, s.z - a.pos.z)
      if (d >= bd) continue
      // Never send someone through a wall to a pretty chair: the seat itself
      // must be ON walkable ground. walk.query returns the distance OUTSIDE the
      // walkable area (negative = inside), and free-roam levels return -1 for
      // everywhere, so reject only a seat that sits outside the union (> 0).
      // (Getting this backwards once rejected every chair in the game.)
      if (L.walk && L.walk.query && !L.walk.free && L.walk.query(s.x, s.z, 0.22).d > 0) continue
      if (a._home && Math.hypot(s.x - a._home.x, s.z - a._home.z) > 8) continue
      bd = d; best = s
    }
    return best
  },

  _claimSeat(a, seat) {
    if (!seat || (seat.taken && seat.taken !== a)) return false
    seat.taken = a; a._seat = seat; a._seated = false
    return true
  },

  _releaseSeat(a) {
    if (a._seat && a._seat.taken === a) a._seat.taken = null
    a._seat = null; a._seated = false
  },

  _seatPose(a) {
    const s = a._seat
    if (!s) return
    a.pos.x = s.x; a.pos.z = s.z
    a.yaw = s.yaw; a.faceYaw = null; a.root.rotation.y = s.yaw
    a.path = []; a.speed = 0; a._walkTarget = null
    if (a.P) { a.P.setPose('sit', { seatY: s.y }); a.P.crouch = 0 }
    a._seated = true
  },

  _begin(a, reason = 'routine') {
    this._releaseSeat(a)
    let act = this._pick(a)
    if (a._lastActivity === act.id) act = this._pick(a) // avoid repeats
    // Sitting without furniture is what made Mummy hover. If no free seat is
    // within reach, pick a standing activity instead of pretending.
    if (act.sit) {
      // Mummy never crosses the room to find a chair; she only sits if one is
      // already at her feet. Everyone else may walk a short way to a free seat.
      const near = /^(mummy|mother)$/i.test(a.key || '') ? 1.6 : 7
      const seat = this._seatNear(a, near)
      if (seat) this._claimSeat(a, seat)
      else {
        for (let i = 0; i < 4 && act.sit; i++) act = this._pick(a)
        if (act.sit) act = ACTIVITIES.find(x => x.id === 'watch')
      }
    }
    a._lastActivity = act.id
    a._activity = act
    a._activityT = R.range(act.min, act.max)
    a._lookT = R.range(1.5, 5)
    if (a.P) {
      const special = { phone: 'idle2', laugh: 'idle3', drink: 'idle4', argue: 'argue', watch: 'idle', stretch: 'idle5', greet: 'idle', smoke: 'drink' }
      // A sitter stays standing until they arrive; _seatPose swaps in 'sit'.
      a.P.setPose(act.sit && a._seat ? 'idle' : (special[act.id] || act.pose))
      if (!a._seat || !act.sit) a.P.crouch = 0
    }
    // Two people who are already close lean into each other for a smoke-talk or
    // an argument instead of doing it to the air.
    if (act.near) {
      const mate = (this.G && this.G.actors || []).find(o => o !== a && o !== this.G?.comp && o.pos &&
        Math.hypot(o.pos.x - a.pos.x, o.pos.z - a.pos.z) < 4.5 && o.mode === 'idle')
      if (mate) { a.face(mate.pos); mate.face(a.pos); if (mate.P && !mate._activity) mate.P.setPose(act.id === 'argue' ? 'argue' : 'idle2') }
      else { const ang = a.yaw + act.near; a.look({ x: a.pos.x + Math.sin(ang) * 3, y: 1.45, z: a.pos.z + Math.cos(ang) * 3 }) }
    }
    // A phone user looks down at the screen; a stretcher looks up at the sky.
    if (act.lookDown) a.look({ x: a.pos.x, y: 0.55, z: a.pos.z })
    if (act.id === 'stretch') a.look({ x: a.pos.x, y: 4.2, z: a.pos.z })
    // Give each NPC a fixed "home" spot the first time it is driven. Walks
    // wander around that anchor rather than around wherever the previous walk
    // left them — otherwise a shopkeeper random-walks away from his stall and
    // ends up standing in the road by the end of the scene.
    if (!a._home) a._home = { x: a.pos.x, z: a.pos.z }
    // Mummy stays where the story placed her: she may sit, stand and turn to
    // face the player, but never drifts in an arc across the room.
    const stationary = /^(mummy|mother)$/i.test(a.key || '') && act.walk
    if (act.walk && !stationary) {
      const walk = this.G && this.G.level && this.G.level.walk
      // Somewhere within a short leash of home, not an ever-shrinking tumble.
      const home = a._home
      let t = null
      for (let tries = 0; tries < 8 && !t; tries++) {
        const ang = R.range(0, Math.PI * 2), rad = R.range(1.2, 3.6)
        const c = { x: home.x + Math.sin(ang) * rad, z: home.z + Math.cos(ang) * rad }
        // Do not send them into a wall / tree / the fire: the target must be ON
        // walkable ground (query.d is distance OUTSIDE the area; > 0 = outside).
        if (!walk || !walk.query || walk.free || walk.query(c.x, c.z, 0.35).d <= 0) t = c
      }
      if (t) { a._walkTarget = t; a.walkTo(t.x, t.z, R.range(0.9, 1.3)) }
      else { a._walkTarget = null; a.path = [] }
    } else if (act.sit && a._seat) {
      // Walk to the claimed chair, then drop into it on arrival.
      const d = Math.hypot(a._seat.x - a.pos.x, a._seat.z - a.pos.z)
      if (d < 0.24) this._seatPose(a)
      else { a._walkTarget = { x: a._seat.x, z: a._seat.z }; a.walkTo(a._seat.x, a._seat.z, 0.9) }
    } else { a._walkTarget = null; a.path = [] }
    a._reactT = reason === 'talk' ? R.range(4, 8) : 0
  },

  // Called when the player talks to an NPC: a short talking beat, then a new task.
  react(a) {
    if (!a || a === this.G?.comp) return
    this._releaseSeat(a)
    a._lastActivity = 'talk' // force a change next time
    a._activity = ACTIVITIES.find(x => x.id === 'watch')
    a._activityT = R.range(3, 6)
    a._reactT = R.range(4, 7)
    if (a.P) { a.P.setPose('idle2'); a.P.crouch = 0 } // talking on the phone / talking beat
    a.path = []
    a.look(this.G && this.G.player ? this.G.player.pos : null)
  },

  tick(G, dt) {
    if (!G.level || G.paused || G.speaking) return
    this.G = G
    for (const a of G.actors || []) {
      if (!a.root || a === G.comp || a.hidden || a.attach || a.mode !== 'idle') continue
      // Story actors are driven by the script (walk to the kitchen, sit on the
      // sofa, leave in a cutscene). Ambient routines must never hijack them or
      // walk the mother out of her blocking mark while the camera is on her.
      if (a._storyOwned) continue
      const key = String(a.key || '').toLowerCase()
      if (key === 'nishan' || key === 'nishant' || key === 'shadow' || key === 'tall') continue
      if ((G.interacts || []).some(i => !i.ambient && !i.aux && Math.hypot(i.pos.x - a.pos.x, i.pos.z - a.pos.z) < 2)) continue
      if (!this.actors.has(a)) {
        this.actors.add(a)
        // Anchor them to where the level placed them, whatever path adopts them.
        if (!a._home) a._home = { x: a.pos.x, z: a.pos.z }
        // Respect a starting pose the level placed (the camp crew spawn phone /
        // sit / drink). Run it as the first activity's time budget without
        // clobbering the pose the level set, so nobody snaps to 'idle' on frame 1.
        if (a._activity && a._activity.id) {
          if (a._activity.sit) {
            // A seeded sitter must already be on a registered seat. If there is
            // no furniture under them, stand them up rather than leave them
            // hovering at seat height.
            const s = this._seatNear(a, 0.9)
            if (s && this._claimSeat(a, s)) this._seatPose(a)
            else {
              a._activity = ACTIVITIES.find(x => x.id === 'watch')
              a._seated = false
              if (a.P) { a.P.setPose('idle'); a.P.crouch = 0 }
            }
          }
          a._activityT = R.range(4, 9); a._lookT = R.range(1.5, 4)
        }
        else this._begin(a)
      }
      a._activityT -= dt
      a._reactT = Math.max(0, (a._reactT || 0) - dt)
      a._lookT -= dt

      // A claimed seat is a physical anchor: walk there, then sit exactly on
      // the cushion/stool/log instead of crouching at a remembered spot.
      if (a._seat && a._activity && a._activity.sit && !a._seated) {
        const d = Math.hypot(a._seat.x - a.pos.x, a._seat.z - a.pos.z)
        if (d < 0.25 || !a.path.length) this._seatPose(a)
      }

      if (a._activity && a._activity.lookAround && a._lookT <= 0) {
        a._lookT = R.range(1.5, 5)
        const ang = R.range(-1.4, 1.4), d = R.range(4, 12)
        a.look({ x: a.pos.x + Math.sin(a.yaw + ang) * d, y: 1.4 + R.range(-.4, .6), z: a.pos.z + Math.cos(a.yaw + ang) * d })
      }
      // When the player comes near, look over. A world where nobody notices you
      // walk past reads as a diorama. Only a quiet head-turn: no pose change, no
      // interruption — the routine resumes when you move on.
      if (!a._lookAtPlayer) { a._lookAtPlayer = 0 }
      a._lookAtPlayer -= dt
      const p = G.player
      if (p && a._lookAtPlayer <= 0) {
        const pd = Math.hypot(p.pos.x - a.pos.x, p.pos.z - a.pos.z)
        if (pd < 9 && a._activity && (a._activity.watchPlayer || a._activity.watch || a._activity.lookAround)) {
          a.look({ x: p.pos.x, y: 1.5, z: p.pos.z }); a._lookAtPlayer = R.range(3, 6)
          // Someone who "greets" the player actually says hello once, in their
          // own voice, instead of only turning their head.
          if (a._activity.id === 'greet' && pd < 5 && !G.speaking && !G.eventBusy?.()) {
            const key = String(a.key || '').toLowerCase()
            const pool = CAST_TOPICS && CAST_TOPICS(key), name = CAST_NAME && CAST_NAME(key)
            if (pool && pool.length && name) {
              const line = pool[Math.floor(R.next() * pool.length)]
              ui.say(name, line[0], line[1], { pos: a.pos, dur: 3, id: lineId(name, line[0]), mutter: true })
              a._greeted = (a._greeted || 0) + 1
            }
          }
        }
      }
      if (a._seated) a.P.crouch = 0
      else if (a.P) a.P.crouch = clamp(a.P.crouch - dt * 2, 0, 1)

      // Now and then one of them says something to himself, the person beside
      // him, or the air — in his own recorded voice. This is what makes a camp
      // sound inhabited instead of silent. Skipped while the player is talking
      // (G.speaking), during a story beat, or if the actor is far away.
      a._mutterT = (a._mutterT === undefined ? R.range(5, 14) : a._mutterT) - dt
      if (a._mutterT <= 0 && p && !G.speaking && !G.eventBusy?.()) {
        a._mutterT = R.range(26, 55)
        const dp = Math.hypot(p.pos.x - a.pos.x, p.pos.z - a.pos.z)
        // Only when the player is near enough that it reads as part of the scene
        // (but not in his face), and this NPC has no scripted line of its own.
        // 22 m covers a whole camp clearing / shop street, so the chatter is
        // actually heard instead of only at arm's length.
        if (dp > 2.2 && dp < 22 && !(G.interacts || []).some(i => !i.ambient && !i.aux && Math.hypot(i.pos.x - a.pos.x, i.pos.z - a.pos.z) < 1.8)) {
          const key = String(a.key || '').toLowerCase()
          const pool = CAST_TOPICS && CAST_TOPICS(key)
          if (pool && pool.length) {
            const line = pool[Math.floor(R.next() * pool.length)]
            const name = CAST_NAME && CAST_NAME(key)
            if (name && line) ui.say(name, line[0], line[1], { pos: a.pos, dur: Math.min(4.5, 1.6 + line[0].length * 0.045), id: lineId(name, line[0]), mutter: true })
          }
        }
      }

      if (a._activityT <= 0 || (a._walkTarget && !a.path.length)) {
        if (a._reactT <= 0) this._begin(a)
        else a._activityT = R.range(2, 5)
      }
    }
  }
}

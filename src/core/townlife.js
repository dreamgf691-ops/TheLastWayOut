// Town life — ambient NPCs stop being statues. Each one gets a private routine
// (sit, laugh, phone, drink, argue, wander, people-watch) that rotates on its own
// timer, and talking to them interrupts it with a short "talking" beat before
// they go back to a DIFFERENT activity. Story actors and the companion are left
// alone. Uses the clip names exposed by glbHuman.
import { R, clamp } from './util.js'

const ACTIVITIES = [
  { id: 'sit', pose: 'sit', min: 8, max: 18, weight: 1.2, sit: true },
  { id: 'phone', pose: 'idle2', min: 6, max: 14, weight: 1.0 },
  { id: 'laugh', pose: 'idle3', min: 3, max: 7, weight: .9 },
  { id: 'drink', pose: 'idle4', min: 4, max: 9, weight: .8 },
  { id: 'argue', pose: 'argue', min: 4, max: 8, weight: .6 },
  { id: 'watch', pose: 'idle', min: 5, max: 12, weight: 1.4, lookAround: true },
  { id: 'walk', pose: 'idle', min: 6, max: 14, weight: 1.3, walk: true }
]
const ROLE_BIAS = {
  chaiwala: { phone: .4, sit: .2, walk: .1 },
  shopkeeper: { sit: 1.2, phone: .6 },
  farmer: { walk: 1.2, sit: .4 },
  gatekeeper: { sit: 1.8, watch: 1.2, walk: .1 },
  kid: { laugh: 1.6, walk: 1.2, sit: .3 },
  manish: { phone: 2.0, sit: .6, watch: .5 },
  nikhil: { watch: 1.8, walk: 1.2 },
  suraj: { drink: 2.0, sit: 1.0 },
  abhishek: { walk: 2.0, phone: .8 },
  adarsh: { sit: 2.0, phone: .8 },
  aditya: { watch: 2.2, phone: .6 },
  karan: { phone: 1.6, laugh: 1.2, sit: .7 },
  daksh: { laugh: 2.4, walk: .8 },
  harsh: { laugh: 2.0, watch: 1.2 },
  aunty: { sit: 1.8, watch: .8 },
  police: { watch: 2.4, walk: 1.0 },
  mother: { sit: 2.2, phone: .8, watch: 1.6, laugh: .4, walk: 0 },
  mummy: { sit: 2.2, phone: .8, watch: 1.6, laugh: .4, walk: 0 },
  uncle: { sit: 1.6, argue: .8 },
  chacha: { sit: 1.2, walk: 1.0, phone: .6 }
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

  _begin(a, reason = 'routine') {
    let act = this._pick(a)
    if (a._lastActivity === act.id) act = this._pick(a) // avoid repeats
    a._lastActivity = act.id
    a._activity = act
    a._activityT = R.range(act.min, act.max)
    a._lookT = R.range(1.5, 5)
    if (a.P) {
      const special = { phone: 'idle2', laugh: 'idle3', drink: 'idle4', argue: 'argue', watch: 'idle' }
      a.P.setPose(special[act.id] || act.pose)
    }
    // Mummy stays where the story placed her: she may sit, stand and turn to
    // face the player, but never drifts in an arc across the room.
    const stationary = /^(mummy|mother)$/i.test(a.key || '') && act.walk
    if (act.walk && !stationary) {
      const ang = R.range(0, Math.PI * 2), rad = R.range(3, 8)
      a._walkTarget = { x: a.pos.x + Math.sin(ang) * rad, z: a.pos.z + Math.cos(ang) * rad }
      a.walkTo(a._walkTarget.x, a._walkTarget.z, 1.15)
    } else { a._walkTarget = null; a.path = [] }
    a._reactT = reason === 'talk' ? R.range(4, 8) : 0
  },

  // Called when the player talks to an NPC: a short talking beat, then a new task.
  react(a) {
    if (!a || a === this.G?.comp) return
    a._lastActivity = 'talk' // force a change next time
    a._activity = ACTIVITIES.find(x => x.id === 'watch')
    a._activityT = R.range(3, 6)
    a._reactT = R.range(4, 7)
    if (a.P) a.P.setPose('idle2') // talking on the phone / talking beat
    a.path = []
    a.look(this.G && this.G.player ? this.G.player.pos : null)
  },

  tick(G, dt) {
    if (!G.level || G.paused || G.speaking) return
    this.G = G
    for (const a of G.actors || []) {
      if (!a.root || a === G.comp || a.hidden || a.attach || a.mode !== 'idle') continue
      const key = String(a.key || '').toLowerCase()
      if (key === 'nishan' || key === 'nishant' || key === 'shadow' || key === 'tall') continue
      if ((G.interacts || []).some(i => !i.ambient && !i.aux && Math.hypot(i.pos.x - a.pos.x, i.pos.z - a.pos.z) < 2)) continue
      if (!this.actors.has(a)) { this.actors.add(a); this._begin(a) }
      a._activityT -= dt
      a._reactT = Math.max(0, (a._reactT || 0) - dt)
      a._lookT -= dt

      if (a._activity && a._activity.lookAround && a._lookT <= 0) {
        a._lookT = R.range(1.5, 5)
        const ang = R.range(-1.4, 1.4), d = R.range(4, 12)
        a.look({ x: a.pos.x + Math.sin(a.yaw + ang) * d, y: 1.4 + R.range(-.4, .6), z: a.pos.z + Math.cos(a.yaw + ang) * d })
      }
      if (a._activity && a._activity.sit) a.P.crouch = clamp(a.P.crouch + dt * 1.6, 0, .55)
      else if (a.P) a.P.crouch = clamp(a.P.crouch - dt * 2, 0, 1)

      if (a._activityT <= 0 || (a._walkTarget && !a.path.length)) {
        if (a._reactT <= 0) this._begin(a)
        else a._activityT = R.range(2, 5)
      }
    }
  }
}

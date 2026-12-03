// In-world "spot" cinematics for the optional, non-canon beats along the road:
// the mandir, the dhaba, the petrol pump, a chai stall, the cousin's house,
// the tyre shop — and the roadside accident.
//
// These are NOT story scenes. Nobody teleports, nothing is locked behind them,
// and a player can always skip (Space / Enter skips a shot, Escape leaves the
// whole pass). What they add is the chance to SEE a place the world already
// built: a letterboxed, hand-held camera pass over the props while the place is
// alive (the bell swings, the parathas land), then straight back to first-person.
//
// Design rules, learned the hard way:
//  * never install a camOverride and then `await` something that can throw —
//    a stuck camOverride freezes every interaction (see G.shot);
//  * chain the shots synchronously (no `wait` between them) so the frame loop
//    never renders one frame from the player's eye mid-transition;
//  * always restore the bars/tag in `finally`;
//  * do not run a spot cinematic while another camera pass owns the view.
import * as THREE from 'three'

/** @typedef {{ from:any, to:any, lookFrom:any, lookTo:any, dur:number, fov?:number, fov1?:number, arc?:any, handheld?:number, ease?:string }} SpotShot */
/** @typedef {{ tag:string, settle?:number, shots:Array<{from:number[],to:number[],look:number[],look2?:number[],dur:number,fov?:number,fov1?:number,arc?:number[],handheld?:number,ease?:string}> }} SpotData */

const barsEl = () => document.getElementById('cinebars')
const tagEl = () => document.getElementById('cinetag')
let barsOn = false

/** Show / hide the letterbox + scene tag. Idempotent; safe during unpause.
 * @param {boolean} on @param {string} [tag] */
export function cineBars(on, tag) {
  const bars = barsEl()
  if (bars) bars.classList.toggle('on', !!on)
  // Body class lifts the subtitle block above the bottom bar (see style.css);
  // speech still plays during a spot pass, so it must stay readable.
  if (document.body) document.body.classList.toggle('cine', !!on)
  const t = tagEl()
  if (t) {
    t.classList.toggle('on', !!on)
    if (on) {
      const k = document.getElementById('cinetag-k'), v = document.getElementById('cinetag-t')
      if (k) k.textContent = 'SCENE'
      if (v) v.textContent = tag || ''
    }
  }
  barsOn = !!on
}

/** True while a spot cinematic holds the letterbox. */
export const inSpot = () => barsOn


/**
 * Play a short cinematic pass over a place.
 * @param {any} G game
 * @param {string} tag short label shown in the bar ("Mandir", "Dhaba")
 * @param {SpotShot[]} shots ordered camera moves, each handed to G.shot
 * @param {{ settle?: number, audio?: (i: number) => void }} [opts]
 * @returns {Promise<boolean>} true if it played to the end, false if skipped
 */
export async function playSpot(G, tag, shots, opts = {}) {
  if (!G || !G.shot || G.stopped) return false
  // Something else already owns the camera (a story beat): never stomp it.
  if (G.inCut || (G.camOverride && !inSpot())) return false
  cineBars(true, tag)
  let completed = true
  try {
    for (let i = 0; i < shots.length; i++) {
      if (G.stopped) { completed = false; break }
      if (i > 0 && opts.settle) await G.wait(opts.settle)
      if (opts.audio) { try { opts.audio(i) } catch (e) {} }
      const s = shots[i]
      // Space / Enter skip ONE shot (G.shot's own skip); Escape is left to the
      // pause screen, which resumes this pass where it stopped.
      await G.shot({
        from: s.from, to: s.to, lookFrom: s.lookFrom, lookTo: s.lookTo,
        dur: s.dur, fov: s.fov, fov1: s.fov1, arc: s.arc,
        handheld: s.handheld, ease: s.ease
      })
    }
  } catch (e) {
    // A thrown shot is not worth breaking play over; the camera is already
    // restored by G.shot's own finally. Just drop the letterbox and carry on.
    completed = false
  } finally {
    // Hand the camera back before the bars leave, so the world is already in
    // first person when the letterbox opens (no one-frame jump behind bars).
    try { if (G.camOverride) G.endShot() } catch (e) {}
    cineBars(false)
  }
  return completed
}

/**
 * Play the spot descriptor stored on a level (`L.refs.spots[key]`), building
 * Vector3s from its compact arrays. Returns false when the level has no spot.
 * @param {any} G @param {any} L @param {string} key
 * @param {{ audio?: (i: number) => void }} [opts]
 */
export function playSpotKey(G, L, key, opts = {}) {
  /** @type {SpotData|null} */
  const d = (L && L.refs && L.refs.spots && L.refs.spots[key]) || null
  if (!d) return Promise.resolve(false)
  // Spot coordinates are authored in the level's OWN frame. A streamed level is
  // moved/rotated by Level.place(), and place() does not descend into these
  // nested shot arrays, so map them through toWorld() at play time (identity for
  // a level that was never placed — the common case).
  /** @param {number[]} a @returns {any} */
  const W = (a) => {
    if (L && typeof L.toWorld === 'function') { const w = L.toWorld(a[0], a[2]); return new THREE.Vector3(w.x, a[1], w.z) }
    return new THREE.Vector3(a[0], a[1], a[2])
  }
  /** @type {SpotShot[]} */
  const shots = d.shots.map(s => ({
    from: W(s.from), to: W(s.to), lookFrom: W(s.look), lookTo: W(s.look2 || s.look),
    dur: s.dur, fov: s.fov, fov1: s.fov1,
    arc: s.arc ? W(s.arc) : undefined, handheld: s.handheld, ease: s.ease
  }))
  return playSpot(G, d.tag, shots, { settle: d.settle, audio: opts.audio })
}

/** Wipe the letterbox state (a chapter restart or a hard load). */
export function resetSpots() {
  try { cineBars(false) } catch (e) {}
  try { if (document.body) document.body.classList.remove('cine') } catch (e) {}
}

/**
 * Play a level's spot pass ONCE per level build (the first time the player
 * interacts with that stop), then run `then`. Later visits just run `then`, so
 * the world does not keep interrupting itself.
 * Owns the busy flag + movement lock for the duration and releases both in
 * `finally`, so a skipped or failed pass can never trap the player.
 * @param {any} G @param {any} L @param {string} key
 * @param {() => void} [then] runs after the pass (one-time), always
 * @returns {Promise<boolean>} true if a pass played this call
 */
export async function spotOnce(G, L, key, then) {
  const spots = L && L.refs && L.refs.spots
  let played = false
  if (spots && spots[key]) {
    const seen = L.refs._spotSeen || (L.refs._spotSeen = new Set())
    if (!seen.has(key)) {
      seen.add(key)
      const p = G.player
      const wasMove = p ? p.canMove : true
      const wasBusy = G._eventBusy
      G._eventBusy = true
      if (p) p.canMove = false
      try { await playSpotKey(G, L, key); played = true } finally {
        // Restore, do not force: a spot pass often runs nested inside a story
        // act that already owns movement/busy, and it must hand both back unchanged.
        G._eventBusy = wasBusy
        if (p) p.canMove = wasMove
      }
    }
  }
  if (then) { try { then() } catch (e) { console.error(e) } }
  return played
}

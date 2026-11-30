// Story helper layer: dialogue shortcuts, level loading, timing utilities
import * as THREE from 'three'
import { G } from '../game.js'
import { ui } from '../core/ui.js'
import { audio } from '../core/audio.js'
import { unlock } from '../reality.js'
import { ptAt, projDist } from '../world/common.js'
import { polyLen } from '../core/util.js'
import { horror } from '../core/horror.js'

export { G, ui, audio, THREE }
// Horror beat hooks for story scripts (the director also runs itself by level).
export const dread = (v = 0.3) => horror.kick(v)
export const rampDread = (v = 0.06) => horror.ramp(v)
export const corruptZone = (zone, level = 1) => horror.corruptZone(zone, level)
export const telegraph = (kind, pos, lead) => horror.telegraph(kind, pos, lead)
export const enterForbidden = (zone) => horror.enterForbidden(zone)
export const isolate = (sec) => horror.isolate(sec)
export const apparition = (kind = 'shadow', opts = {}) => horror.apparition(kind, opts)
export const wait = (s) => G.wait(s)
export const N = (hi, en, o) => ui.say('Nishan', hi, en, o)
export const T = (hi, en, o) => ui.say('Nishant', hi, en, o)       // Nishant (companion)
export const U = (hi, en, o) => ui.say('Uncle', hi, en, o)
export const say = (who, hi, en, o) => ui.say(who, hi, en, o)
// reality unlocks are silent: shown in the report after the story
export const reveal = (...ids) => ids.forEach(id => unlock(id))

// Level-local -> world coordinates for the CURRENT level (identity unless it was streamed in).
export const lw = (x, z) => (G.level && G.level.toWorld ? G.level.toWorld(x, z) : { x, z })
// [x, z] spread form for go()/spawn()/walkTo()/place(): go(...xz(0, 24), 5)
export const xz = (x, z) => { const p = lw(x, z); return [p.x, p.z] }
export const lyaw = (yaw) => (G.level && G.level.yawToWorld ? G.level.yawToWorld(yaw) : yaw)
export const lv = (x, y, z) => { const p = lw(x, z); return new THREE.Vector3(p.x, y, p.z) }
// Reset everything a chapter expects to be fresh when it begins in a world that is already built.
function chapterReset(opts) {
  G.torchOn = false; G.fearT = 0
  G.player.canMove = true; G.player.canLook = true
  G.camOverride = null; G.clearInteracts(); G.lookLimit = null; G.noRun = false; G.goal = null; G.skipFn = null
}
export async function load(name, opts = {}, comp = { x: 0, z: 0, outfit: 'nishant' }) {
  ui.show('hud', true)
  const armed = G._streamArmed === name
  const same = !!G.level && G.level.name === name
  // Same level, next chapter: the player is already standing in it. Continue in place
  // (no loading screen, no reposition) instead of rebuilding and resetting the world.
  if (armed && same) {
    G._streamArmed = null; G._streamed = true
    // Only remove actors the PREVIOUS story chapter spawned. A blanket wipe
    // also deleted the level's own authored NPCs (camp crew/vendor) that the
    // streamed handoff had just built — that is why camp looked empty.
    for (const a of G.actors.slice()) if (a !== G.comp && a._storyOwned) G.removeActor(a)
    // Snap the mood now AND on the next frame: a single _snap flag can be
    // consumed by another env.set, leaving the old rain to lerp for seconds.
    if (opts.env) { G.env.set(opts.env, true); const re = opts.env; G.onceUpdate = () => G.env.set(re, true) }
    chapterReset(opts)
    G.tiredT = opts.tired ?? G.tiredT
    G.sit(false); G.player.crouch = 0; G.pit = null; G.showBody = false; G.bodyPose = null
    const k = G.comp // the friend carries on from wherever the last chapter left him, standing and following
    if (k) { k.attach = null; k.path = []; k.holdPos = null; k.mode = 'follow'; k.setVisible(true); k.pose('stand'); if (k.P) { k.P.crouch = 0; k.P.hold(null) } }
    if (opts.scooter && !G.scooter) { const sp = G.level.spawn; G.addScooter(G.level, sp.x, sp.z, sp.yaw) }
    return G.level
  }
  // Stream whenever there is a DIFFERENT, already-built level to connect to.
  // Requiring the story's `armed` flag made many chapter handoffs hard-load and
  // drop the player at the next area's spawn — a visible teleport. The world
  // itself is continuous, so any adjacent level can be streamed in place; the
  // flag only decides whether a chapter continues in the SAME level.
  const stream = !!G.level && !same
  let L
  try {
    L = await G.loadLevel(name, stream ? { ...opts, stream: true } : opts)
  } catch (e) {
    // A failed handoff must never dump the player at the next chapter's spawn.
    // Retry as a position-preserving load so riding straight into camp stays
    // continuous even if streaming (preload/compile) threw.
    if (!armed) throw e
    L = await G.loadLevel(name, { ...opts, keepPosition: true })
  }
  G._streamArmed = null
  if (!stream && comp !== false) {
    const sp = L.spawn, f = { x: Math.sin(sp.yaw), z: Math.cos(sp.yaw) }
    G.spawnCompanion(sp.x - f.z * -1.1 + (comp.dx || 0), sp.z - f.x * 1.1 + (comp.dz || 0), sp.yaw, comp.outfit || 'nishant')
  }
  G.torchOn = false; G.fearT = 0; G.tiredT = opts.tired ?? G.tiredT
  G.player.canMove = true; G.player.canLook = true
  // A streamed handoff continues the current activity — in particular the
  // player can stay on the bike and ride straight into the next chapter.
  if (!stream && !opts.keepPosition) { G.player.mode = 'walk'; G.player.push = false }
  G.camOverride = null; G.clearInteracts(); G.lookLimit = null; G.noRun = false; G.goal = null; G.skipFn = null
  if (opts.scooter && !G.scooter) {
    const sp = L.spawn, f = { x: Math.sin(sp.yaw), z: Math.cos(sp.yaw) }
    G.addScooter(L, sp.x + f.x * 1.3, sp.z + f.z * 1.3, sp.yaw)
    if (opts.push !== false) { G.startPush(); G.noRun = true }
  }
  return L
}
export async function startScene(fadeSec = 1.6) {
  G.input.enabled = true; G.input.lock()
  if (G._walkthroughT > 0) return // a streamed chapter begins mid-walk: no fade, no crane reset
  G.cineSet(0); await ui.fade(0, fadeSec)
}
export async function endScene(fadeSec = 1.4) { if (G._walkthroughT > 0) return; await ui.fade(1, fadeSec) }

// wait for the player to press E on something at pos
// wait until the player is within r of (x,z)
export const reach = (x, z, r = 2.2) => G.until(() => G.distToPlayer(x, z) < r)
// wait until progress along polyline >= d

// glance helpers

// make companion stand still and look at something
export function compHold(x, z) { const c = G.comp; if (!c) return; c.mode = 'hold'; c.holdPos = { x, z } }
export function compFollow() { const c = G.comp; if (!c) return; c.mode = 'follow'; c.holdPos = null }
export function setTime(h, rate = 0, frozen = false, show = true) { G.setClock(h, frozen, show); G.clockRate = rate }

// fear / tiredness presets
export const fear = (v) => { G.fearT = v }
export const tired = (v) => { G.tiredT = v }

// random point around player at radius r (behind / sides)
export function around(r, ang0 = 0, spread = Math.PI * 2) {
  const p = G.player.pos, a = G.player.yaw + ang0 + (Math.random() - 0.5) * spread
  return { x: p.x + Math.sin(a) * r, y: 1.2, z: p.z + Math.cos(a) * r }
}
// camera shake relaxed by setting
export const caption = (t, d = 2.4) => ui.caption(t, d)

// ---- movement goals (with a debug autopilot used by headless tests: ?auto=1) ----
const auto = () => !!G.auto
export function snapTo(x, z) {
  const p = G.player
  if (p.mode === 'ride' && G.scooter) { const c = G.scooter.chassis; c.position.set(x, 0.6, z); c.velocity.set(0, 0, 0) }
  else { G.teleportPlayer(x, z); if (G.scooter && p.push) { const c = G.scooter.chassis; c.position.set(x, 0.6, z) } }
}
// Ease the player to a staging point instead of cutting there. Used at chapter
// starts so a handoff reads as walking/riding into the next area, not a blink.
export async function walkTo(x, z, sec = 0.9) {
  const p = G.player, sx = p.pos.x, sz = p.pos.z, sy = p.pos.y
  const t0 = performance.now()
  if (p.mode !== 'ride' && p.canMove !== false) p.canMove = false
  for (let k = 0; k < 1;) {
    await wait(1 / 60)
    k = Math.min(1, (performance.now() - t0) / (sec * 1000))
    const e = k * k * (3 - 2 * k)
    p.pos.x = sx + (x - sx) * e; p.pos.z = sz + (z - sz) * e
    p.pos.y = G.level && G.level.groundY ? G.level.groundY(p.pos.x, p.pos.z) : sy
    if (p.mode === 'ride' && G.scooter) { const c = G.scooter.chassis; c.position.set(p.pos.x, 0.6, p.pos.z); c.velocity.set(0, 0, 0) }
  }
  p.canMove = true
}
// ---- waypoint goal (drives the map / compass / on-screen marker) ----
const setGoal = (g) => { g.prev = G.goal || null; G.goal = g; return g }
const endGoal = (g) => { if (G.goal === g) G.goal = g.prev || null }
// persistent base goal for a whole stretch (nested gates temporarily override it)
export const baseGoal = (x, z, label, pts, d) => { G.goal = { x, z, label, pts, d, skip: () => snapTo(x, z) } }
const DEF_LABEL = 'Raaste par aage badho · Follow the path'
const atGoal = (at, skip) => { if (!at) return null; const o = Array.isArray(at) ? { x: at[0], z: at[1], label: at[2] } : at; return { label: DEF_LABEL, ...o, skip } }
// Wait until the player ENTERS AN AREA around (x,z), not a pinpoint. The old
// 2.4 m radius made checkpoints feel like they only fired after a precise
// meet at one coordinate; a 7 m clearing reads as "you are in this place".
export async function go(x, z, r = 7, label) {
  if (auto()) { await wait(0.5); snapTo(x, z); await wait(0.3); return }
  const g = setGoal({ x, z, label: label || DEF_LABEL, skip: () => snapTo(x, z) }); G.skipFn = g.skip
  try { await G.until(() => G.distToPlayer(x, z) < r) } finally { endGoal(g) }
}
// wait until the player has travelled to distance d along a trail polyline
export async function goTrail(pts, d, back = 0, label) {
  if (auto()) { await wait(0.5); const q = ptAt(pts, d); snapTo(q.x, q.z); await wait(0.3); return }
  const q = ptAt(pts, d), g = setGoal({ x: q.x, z: q.z, pts, d, label: label || DEF_LABEL, skip: () => { const e = ptAt(pts, d); snapTo(e.x, e.z) } }); G.skipFn = g.skip
  try { await G.until(() => projDist(pts, G.player.pos.x, G.player.pos.z) >= d) } finally { endGoal(g) }
}
export const trailD = (pts) => projDist(pts, G.player.pos.x, G.player.pos.z)
export const trailLen = polyLen
// Enter a named area (a level ref with a generous radius) and optionally use
// it as the next checkpoint. Unlike a pinpoint gate, arriving anywhere in the
// clearing/compound counts — the UI reads "you are here" instead of demanding
// a conversation at an exact coordinate.
export async function area(ref, r = 10, label) {
  const at = typeof ref === 'string' ? G.level?.refs?.[ref] : ref
  if (!at) return
  const x = at.x, z = at.z
  const g = setGoal({ x, z, label: label || ('Pahunch gaye · Arrived at ' + (typeof ref === 'string' ? ref : 'the area')), radius: r })
  G.skipFn = g.skip
  try { await G.until(() => G.distToPlayer(x, z) < r) } finally { endGoal(g) }
}
// interact with auto-press
export async function use(pos, label, o = {}) {
  // T = talk to a person, E = interact with a thing, B = bike. Infer from the
  // call site unless the story explicitly overrides it.
  const isTalk = o.talk !== undefined ? o.talk : /baat|talk/i.test(label)
  const key = o.key || (isTalk ? 'T' : /\(B\)/i.test(label) ? 'B' : 'E')
  const pr = G.interact(pos, label.replace(/\s*[·(]?\s*[TEB]\s*[)?]?$/, ''), { ...o, talk: isTalk, key })
  if (auto()) { await wait(0.5); G.player.pos.x = pos.x + 0.3; G.player.pos.z = pos.z + 0.3; G.interacts.forEach(i => i.res && i.res()); G.interacts = []; return pr }
  const g = setGoal({ x: pos.x, z: pos.z, label: label.replace(/\s*[·(]?\s*[TEB]\s*[)?]?$/, '') + ` · [${key}]`, skip: () => { G.teleportPlayer(pos.x + 0.9, pos.z + 0.9) } }); G.skipFn = g.skip
  try { return await pr } finally { endGoal(g) }
}
// race two interactions; returns 0 or 1
// freeze movement, turn the camera to a point, run fn, release
export async function focus(pos, fn, dur = 0.9) { const p = G.player; p.canMove = false; await G.turnTo(pos, dur); try { await fn() } finally { p.canMove = true; p.pitch = 0 } }
// wait while the player is looking toward pos (3D cone) for sec seconds
export async function lookFor(pos, sec = 1.2, cos = 0.93) {
  if (auto()) { await wait(0.5); return }
  let t = 0; await G.until(() => { t = G.playerLookingAt3(pos, cos) ? t + G.lastDt : Math.max(0, t - G.lastDt); return t >= sec })
}
export const lookedAway = (pos, cos = 0.35) => auto() || !G.playerLookingAt3(pos, cos)
export function pushOn() { G.startPush(); G.noRun = true }
export function pushOff() { G.stopPush(); G.noRun = false }

// enable/disable a named trail (walkable corridor + its visible ribbon)
export function enableTrail(L, name, on = true) { L.walk.set(name, on); const t = (L.trails || []).find(t => t.name === name); if (t && t.mesh) t.mesh.visible = on }
// a choice that auto-picks in headless test mode
export async function choose(q, opts, autoIdx) {
  if (G.auto) { await wait(0.4); return autoIdx !== undefined ? autoIdx : (G.autoPick ?? 0) }
  return ui.choose(q, opts)
}
// make followers keep pace along a trail: list of {a: actor, off: metres ahead(+)/behind(-)}
export function followAlong(pts, list, speed = 2.1) {
  G.onUpdate = () => {
    const d = projDist(pts, G.player.pos.x, G.player.pos.z)
    for (const f of list) { if (!f.a || f.a.hidden) continue; const q = ptAt(pts, Math.max(0, d + f.off)); const dx = q.x - f.a.pos.x, dz = q.z - f.a.pos.z; if (Math.hypot(dx, dz) > 0.5) { f.a.path = [{ x: q.x, z: q.z }]; f.a.walkSpeed = Math.min(3.6, speed + Math.hypot(dx, dz) * 0.5) } else f.a.path = [] }
  }
}
export const stopFollow = () => { G.onUpdate = null }
// footsteps from a spot (n steps, gap seconds)
export async function stepsAt(pos, n = 4, gap = 0.55, surface = 'mud') { for (let i = 0; i < n; i++) { audio.footstep(surface, 0.9, pos); await wait(gap) } }
// spawn companion-like spare actor
export function spawn(outfit, x, z, yaw = 0) {
  const a = G.addActor(outfit); a.place(x, z, yaw); a.sfx = false
  a._storyOwned = true // so a chapter handoff never wipes level-authored NPCs
  return a
}

// generic wait-for-condition that the autopilot can skip (snap runs the "player did it" effect)
export async function gate(fn, snap, timeout = 0, at) {
  if (auto()) { await wait(0.5); if (snap) snap(); await wait(0.2); return }
  const g = at ? setGoal(atGoal(at, snap)) : null
  if (snap) G.skipFn = snap
  try { return await G.until(fn, timeout) } finally { if (g) endGoal(g) }
}

// @ts-check
// Sustained adaptive-quality controller (pure logic, no DOM / renderer access).
// Thresholds are provisional starting values; calibrate on the HD 620 baseline.
// Adaptive mode only ever REDUCES what the user/preset already allows, and never
// touches physics, AI or story timing.

export const ADAPT_SCALES = [1, 0.85, 0.7, 0.6, 0.5, 0.5]
export const MAX_STEP = ADAPT_SCALES.length - 1
export const TUNING = {
  windowSec: 3, windowFrames: 30, sampleMax: 90,
  lowerP95: 0.040, raiseP95: 0.022,
  lowerCooldown: 8, raiseCooldown: 20, goodWindowsToRaise: 3
}

/** @typedef {{ cool: number, winT: number, winN: number, good: number, step: number }} AdaptState */
/** @returns {AdaptState} */
export const newState = () => ({ cool: 0, winT: 0, winN: 0, good: 0, step: 0 })

/** @param {number[]} times @returns {number} */
export function p95Of(times) {
  if (!times.length) return 0
  const s = times.slice().sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(0.95 * s.length))]
}

// Advance the controller by one frame. `raw` is the wall-clock frame time in
// seconds; `recent` is the rolling frame-time buffer. Returns 'down' | 'up' | null
// and mutates `st` (st.step is the new step when an action is returned).
/**
 * @param {AdaptState} st
 * @param {number} raw
 * @param {number[]} recent
 * @param {typeof TUNING} [T]
 * @returns {'down' | 'up' | null}
 */
export function tick(st, raw, recent, T = TUNING) {
  st.cool = Math.max(0, st.cool - raw)
  st.winT += raw; st.winN++
  if (st.winT < T.windowSec || st.winN < T.windowFrames) return null
  const p95 = p95Of(recent.slice(-Math.min(st.winN, T.sampleMax)))
  st.winT = 0; st.winN = 0
  if (p95 > T.lowerP95 && st.cool <= 0 && st.step < MAX_STEP) {
    st.step++; st.cool = T.lowerCooldown; st.good = 0
    return 'down'
  }
  if (p95 < T.raiseP95 && st.cool <= 0 && st.step > 0) {
    st.good++
    if (st.good >= T.goodWindowsToRaise) { st.step--; st.cool = T.raiseCooldown; st.good = 0; return 'up' }
    return null
  }
  st.good = 0
  return null
}

// Overrides for G.setGfx at a given step. `user` holds the player's manual
// advanced overrides (may be empty); `P` is the base preset. Adaptive reductions
// are applied ON TOP of the user's choices: render scale multiplies, and a
// feature the user (or preset) already disabled is never re-enabled.
/**
 * @param {number} step
 * @param {Record<string, any>} P base preset
 * @param {Record<string, any>} [user] manual overrides
 * @returns {Record<string, any>}
 */
export function overridesForStep(step, P, user = {}) {
  const s = Math.max(0, Math.min(MAX_STEP, step | 0))
  const base = { ...P, ...user }
  const userScale = user.renderScale === undefined ? 1 : +user.renderScale
  return {
    ...user,
    renderScale: userScale * ADAPT_SCALES[s],
    shadows: !!base.shadows && s < 4,
    foliage: !!base.foliage && s < 5,
    effects: s >= 5 ? Math.min(base.effects, 0.3) : base.effects
  }
}

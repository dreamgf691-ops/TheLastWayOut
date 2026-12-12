// @ts-check
// Chapter-boundary save. The story is a chain of chapters that hand state to
// each other through a few `G.*` fields plus the story-local `s` object
// (branch, pref, fire). A save is written when a chapter finishes and records
// the NEXT chapter to run, so Continue never drops the player mid-scene.
// Pure module: no DOM, no renderer. Storage is injected (localStorage in the
// game, a Map-backed stub in tests).
export const SAVE_KEY = 'tlwo_save_v1'
export const SAVE_VERSION = 1

// G fields later chapters read. Booleans/numbers only; validated on load.
const BOOLS = ['sparePlug', 'tankFull', 'hasTiffin', 'petrol', 'brand', 'hasPhone', 'hasKey', 'hasHelmet', 'helmetOnBike', 'friendHelmetOn', 'hasSignal']
const NUMS = ['money', 'photos', 'matches', 'batteryOverride']
const BRANCHES = [null, 'A', 'B', 'C']

/** @param {any} v @param {number} lo @param {number} hi @returns {boolean} */
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi

// What to store after a chapter finishes. `nextIdx` is the chapter that will
// run next; `s` is the story-local state object.
/**
 * @param {Record<string, any>} G live game state
 * @param {Record<string, any> | null | undefined} s story-local state
 * @param {number} nextIdx
 * @param {number} [now]
 */
export function snapshot(G, s, nextIdx, now = Date.now()) {
  /** @type {Record<string, any>} */
  const g = {}
  for (const k of BOOLS) if (typeof G[k] === 'boolean') g[k] = G[k]
  for (const k of NUMS) if (num(G[k], -1e6, 1e6)) g[k] = G[k]
  const it = G.itemTaken || {}
  g.itemTaken = { key: !!it.key, phone: !!it.phone, helmet: !!it.helmet }
  const f = s && s.fire
  return {
    v: SAVE_VERSION, idx: nextIdx, savedAt: now,
    branch: (s && s.branch) || null,
    pref: s && Number.isInteger(s.pref) ? s.pref : null,
    fire: f ? { made: !!f.made, best: !!f.best, ring: !!f.ring } : null,
    rampV: G.horror && num(G.horror.rampV, 0, 1) ? G.horror.rampV : 0,
    g
  }
}

// Returns a clean save object, or null if anything is off. A corrupt or
// hand-edited save must never reach the story code.
/** @param {any} raw @param {number} chapterCount @returns {ReturnType<typeof snapshot> | null} */
export function validate(raw, chapterCount) {
  if (!raw || typeof raw !== 'object' || raw.v !== SAVE_VERSION) return null
  if (!Number.isInteger(raw.idx) || raw.idx < 0 || raw.idx >= chapterCount) return null
  if (!BRANCHES.includes(raw.branch ?? null)) return null
  /** @type {Record<string, any>} */
  const g = {}
  const src = raw.g && typeof raw.g === 'object' ? raw.g : {}
  for (const k of BOOLS) if (typeof src[k] === 'boolean') g[k] = src[k]
  for (const k of NUMS) if (num(src[k], -1e6, 1e6)) g[k] = src[k]
  const it = src.itemTaken && typeof src.itemTaken === 'object' ? src.itemTaken : {}
  g.itemTaken = { key: !!it.key, phone: !!it.phone, helmet: !!it.helmet }
  const f = raw.fire && typeof raw.fire === 'object' ? { made: !!raw.fire.made, best: !!raw.fire.best, ring: !!raw.fire.ring } : null
  return {
    v: SAVE_VERSION, idx: raw.idx, savedAt: num(raw.savedAt, 0, 4e12) ? raw.savedAt : 0,
    branch: raw.branch ?? null,
    pref: Number.isInteger(raw.pref) && raw.pref >= 0 && raw.pref <= 2 ? raw.pref : null,
    fire: f, rampV: num(raw.rampV, 0, 1) ? raw.rampV : 0, g
  }
}

// Apply a validated save onto the live game.
/** @param {Record<string, any>} G @param {{ g: Record<string, any>, rampV: number }} save */
export function restore(G, save) {
  Object.assign(G, save.g)
  if (G.horror && typeof G.horror.rampV === 'number') G.horror.rampV = Math.max(G.horror.rampV, save.rampV)
}

/** @param {Pick<Storage, 'setItem'>} storage @param {any} snap @returns {boolean} */
export function write(storage, snap) {
  try { storage.setItem(SAVE_KEY, JSON.stringify(snap)); return true } catch (e) { console.warn('save: write failed (quota?)', e); return false }
}
/** @param {Pick<Storage, 'getItem'>} storage @param {number} chapterCount */
export function read(storage, chapterCount) {
  try { return validate(JSON.parse(storage.getItem(SAVE_KEY) || 'null'), chapterCount) } catch (e) { return null }
}
/** @param {Pick<Storage, 'removeItem'>} storage */
export function clear(storage) { try { storage.removeItem(SAVE_KEY) } catch (e) { console.warn('save: clear failed', e) } }

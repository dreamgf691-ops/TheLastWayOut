// @ts-check
// Chapter list, per-chapter level, and the branch/next-chapter rule.
//
// This module is pure data + functions (no DOM, no three.js, no game import) so
// unit-check.js can assert story structure and the branch-skip rule without a
// renderer. `story.js` imports CHAPTERS and nextChapterIndex from here, so the
// level that is pre-armed is computed by the same code that decides what runs.

/**
 * Chapters run in order. `branch` chapters only run when the active ending
 * branch matches. Chapter 1 owns the Chacha conversation, money and spare plug.
 */
export const CHAPTERS = [
  { id: 'c1', title: 'Ek aam din — A normal day' },
  { id: 'c2', title: 'Campsite — Warm, ordinary, and the loop' },
  { id: 'c5', title: 'Riding into the lost forest' },
  { id: 'c6', title: 'The fire — and the village that returns' },
  { id: 'c7', title: 'Gaon aur ghar — The village and the house' },
  { id: 'c9', title: 'Uncle ke do dost — The two friends' },
  { id: 'c10', title: 'Parchhai — The shadow' },
  { id: 'c11', title: 'Shamshan — The cremation ground' },
  { id: 'c12a', branch: 'A', title: 'Ending A · Antim raasta — The last stretch' },
  { id: 'c13a', branch: 'A', title: 'Ending A · Ghar — Home' },
  { id: 'c12b', branch: 'B', title: 'Ending B · Shamshan ki raat — Night at the ground' },
  { id: 'c13b', branch: 'B', title: 'Ending B · Ajnabi — The ordinary stranger' },
  { id: 'c14b', branch: 'B', title: 'Ending B · Chai — The tea stop' },
  { id: 'c13c', branch: 'C', title: 'Ending C · Aspatal — The hospital' },
]

/** The level each chapter first loads (streaming arms the next one). */
export const LEVEL_OF = ['road', 'camp', 'night', 'bamboo', 'village', 'escort', 'escort', 'shamshan', 'exit', 'home', 'shamshan', 'shamshan', 'tea', 'hospital']

/**
 * The next chapter that will actually run after `i`, for the given branch.
 * Skips branch chapters of other endings. Returns CHAPTERS.length if none.
 * @param {number} i
 * @param {string|null} branch
 * @param {ReadonlyArray<{branch?: string}>} [chapters]
 * @returns {number}
 */
export function nextChapterIndex(i, branch, chapters = CHAPTERS) {
  let j = i + 1
  while (j < chapters.length && chapters[j].branch && chapters[j].branch !== branch) j++
  return j
}

/**
 * Full chapter sequence for a run starting at `start` with an ending `branch`.
 * Mirrors the loop in play(): includes a chapter when it has no branch or its
 * branch matches. Used by tests to prove every ending is reachable.
 * @param {string|null} branch
 * @param {number} [start]
 * @param {ReadonlyArray<{id: string, branch?: string}>} [chapters]
 * @returns {string[]} chapter ids in order
 */
export function runSequence(branch, start = 0, chapters = CHAPTERS) {
  const out = []
  for (let i = start; i < chapters.length; i++) {
    const c = chapters[i]
    if (c.branch && c.branch !== branch) continue
    out.push(c.id)
  }
  return out
}

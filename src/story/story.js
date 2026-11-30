// Story state machine: chapters run in order; chapter 11 decides branch A or B.
import { G, ui, audio } from './helpers.js'
import * as saves from '../core/savegame.js'
import { ch1, ch1b } from './act1.js'
import { ch2 as campCh, } from './camp.js'
import { ch5 as lostCh, ch6 as fireCh } from './lost.js'
import { ch7 } from './act3.js'
import { ch9, ch10, ch11, ch12a, ch13a, ch12b, ch13b, ch14b, ch13c } from './act4.js'

export const CHAPTERS = [
  // Chapter 1 is mandatory: it owns the Chacha conversation, the money and the
  // spare plug. The old ride=1 shortcut skipped all of it and silently left
  // _chachaStoryDone false for the rest of the run.
  { id: 'c1', title: 'Ek aam din — A normal day', run: async (s) => { await ch1(s); await ch1b(s) } },
  { id: 'c2', title: 'Campsite — Warm, ordinary, and the loop', run: campCh },
  { id: 'c5', title: 'Riding into the lost forest', run: lostCh },
  { id: 'c6', title: 'The fire — and the village that returns', run: fireCh },
  { id: 'c7', title: 'Gaon aur ghar — The village and the house', run: ch7 },
  { id: 'c9', title: 'Uncle ke do dost — The two friends', run: ch9 },
  { id: 'c10', title: 'Parchhai — The shadow', run: ch10 },
  { id: 'c11', title: 'Shamshan — The cremation ground', run: ch11 },
  { id: 'c12a', branch: 'A', title: 'Ending A · Antim raasta — The last stretch', run: ch12a },
  { id: 'c13a', branch: 'A', title: 'Ending A · Ghar — Home', run: ch13a },
  { id: 'c12b', branch: 'B', title: 'Ending B · Shamshan ki raat — Night at the ground', run: ch12b },
  { id: 'c13b', branch: 'B', title: 'Ending B · Ajnabi — The ordinary stranger', run: ch13b },
  { id: 'c14b', branch: 'B', title: 'Ending B · Chai — The tea stop', run: ch14b },
  { id: 'c13c', branch: 'C', title: 'Ending C · Aspatal — The hospital', run: ch13c },
]
let token = 0
export function stopStory() { token++; G.abort() }
// The level each chapter first loads. Streaming arms the next one so its
// entrance can be placed exactly where the player stands at the handoff.
const LEVEL_OF = ['road', 'camp', 'night', 'bamboo', 'village', 'escort', 'escort', 'shamshan', 'exit', 'home', 'shamshan', 'shamshan', 'tea', 'hospital']

export async function play(idx, { onEnd, resume = null }) {
  const my = ++token
  G.abort(); G.beginRun(); G.flags = G.flags || {}
  // A finished story ends the save: Continue must not offer a chapter after the credits.
  const endStory = (...a) => { try { saves.clear(localStorage) } catch (e) {} return onEnd(...a) }
  const s = { onEnd: endStory, branch: (CHAPTERS[idx] && CHAPTERS[idx].branch) || null, idx }
  if (resume) { s.branch = resume.branch; s.pref = resume.pref; if (resume.fire) s.fire = { ...resume.fire } }
  G.chapter = idx; G._chachaStoryDone = false
  G.flags = {}; G._streamed = false; G._streamedChapter = false; G._streamArmed = null
  if (ui.objText) ui.objective(null)
  try {
    for (let i = idx; i < CHAPTERS.length; i++) {
      const c = CHAPTERS[i]
      if (c.branch && c.branch !== s.branch) continue
      if (my !== token) return
      s.idx = i; G.chapter = i // horror/companion gates need the CURRENT chapter
      await c.run(s)
      // Chapter boundary: a brief false calm, then the dread creeps back in.
      // The player is never allowed to feel safe for long.
      if (G.horror && G.chapter >= 2) {
        G.horror.ramp(0.08)
        if (audio.closeBreath) audio.closeBreath()
      }
      // Arm the NEXT chapter only after this one finishes. Arming before the
      // chapter ran meant its own load() cleared the flag, so ch1 -> ch2 fell
      // back to a hard load and teleported the player to the camp spawn.
      // The next chapter that will actually run: branch chapters of other endings are skipped,
      // and s.branch may have just been decided by this chapter. Arming LEVEL_OF[i + 1] pointed at
      // the wrong level for Branch B/C, which forced a hard reload (teleport).
      let j = i + 1
      while (j < CHAPTERS.length && CHAPTERS[j].branch && CHAPTERS[j].branch !== s.branch) j++
      G._streamArmed = LEVEL_OF[j] || null
      // Chapter boundary save: records the NEXT chapter to run (never mid-scene).
      if (j < CHAPTERS.length) { try { saves.write(localStorage, saves.snapshot(G, s, j)) } catch (e) {} }
    }
  } catch (e) { if (e !== 'abort') throw e }
}

# The Last Way Out: story structure (as implemented)

Two documents describe this game's story:

- `the_last_way_out_final.md` — the original, canonical full script (v1).
- `the_last_way_out_v2.md` — a craft revision: same world, characters,
  rules, timeline and three endings, with a stronger adventure/horror arc
  (a cold open, graded horror ladder, new adventure discoveries, more
  specific scares). Treat v2 as the writing guide; both are canon-identical
  on the rules under "CANON RULES".
- This file — what the **code** actually does. Where the docs and the code
  differ, the code wins until someone reconciles them.

## Chapters

`CHAPTERS` in `src/story/story.js` runs in order. Each entry has an `id`, a title and an
optional `branch`. `LEVEL_OF[i]` (in the pure `src/story/chapters.js`) is the level that
is loaded for chapter `i`. `nextChapterIndex()` in the same module applies the branch-skip
rule, and is covered by unit tests.

| # | id | Title | Level | Branch |
|---|----|-------|-------|--------|
| 0 | c1 | Ek aam din (A normal day) | road | all |
| 1 | c2 | Campsite | camp | all |
| 2 | c5 | Riding into the lost forest | night | all |
| 3 | c6 | The fire, and the village that returns | bamboo | all |
| 4 | c7 | Gaon aur ghar | village | all |
| 5 | c9 | Uncle ke do dost | escort | all |
| 6 | c10 | Parchhai | escort | all |
| 7 | c11 | Shamshan | shamshan | all |
| 8 | c12a | Ending A: Antim raasta | exit | A |
| 9 | c13a | Ending A: Ghar | home | A |
| 10 | c12b | Ending B: Shamshan ki raat | shamshan | B |
| 11 | c13b | Ending B: Ajnabi | shamshan | B |
| 12 | c14b | Ending B: Chai | tea | B |
| 13 | c13c | Ending C: Aspatal | hospital | C |

## Branching

- Chapters 0 to 7 are common. The choice made in c11 sets `s.branch` to A or B.
- The loop skips chapters whose `branch` differs from `s.branch`.
- c12b can switch the branch to C, which leads to c13c.
- `nextChapterIndex(i, branch)` (pure, tested) computes the next chapter that
  will actually run, so the pre-armed streaming level always matches it.
  Tests assert all three endings are reachable and that branches never leak.

## Camp discovery beats (v2 content, implemented)

In the campsite free-roam (chapter 3) the player can:

- **Ruined forest office** — a caved-in hut behind the bench. A logbook whose
  only written page is dated *today*, in Nishan's handwriting ("Yahan se
  nikalne ka raasta nahi tha. Wapas mat aana."), and a faded survey map that
  shows a route they did not come in on. (`ch2`, act `office`.)
- **Behind the falls** — seen at the stream: child-sized handprints behind the
  waterfall, all pointing out, none in. (`ch2`, act `stream`.)
- The existing beats (drone group photo, Rohan's voice, the second reflection,
  the scratched drawing, Karan's guitar, antakshari, the last-biscuit game).

## Fire chapter (v2 scares, implemented)

Added to the fire-events sequence in `src/story/lost.js`:

- A log rolls out of the fire by itself; the flame leans after it.
- Nishant, half asleep, answers a question no one asked ("Haan, teen kapde
  hain") and wakes with no memory.

## Clock (in-game time of day)

- 10:15 AM home; 10:30 leave; 1:00 PM dhaba; 2:15 forest edge; 2:45 camp.
- 5:45 THE LOOP; 6:40 bike reachable; 7:40 fire.
- 9:15 PM village; 9:50 quiet village; 10:20 uncle's house; 11:15 walk out;
  midnight cremation ground.
- Ending A: 4:10 and 6:24. Ending B: 4:00, 5:20, 6:00. Ending C: 8:00.

## Save game

- Key `tlwo_save_v1` in localStorage, written by `src/core/savegame.js`.
- A save is written at a chapter boundary, for the next chapter index. No
  mid-chapter save.
- Continue (`#m-continue`, hotkey U) resumes at that chapter; cleared at story end.

## Voice

Every spoken line has an Opus clip (see `docs/AUDIO.md`). Stage directions and
`voice:false` lines are subtitle-only and are excluded from the manifest.

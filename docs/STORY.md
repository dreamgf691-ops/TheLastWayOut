# The Last Way Out: story structure (as implemented)

Reconstructed from the code (`src/story/story.js`). The original story document
(`the_last_way_out_final.md`) is not in this repository, so this file describes
what the game does, not what was intended. Where they differ, the code wins until
someone compares the two.

## Chapters

`CHAPTERS` in `src/story/story.js` runs in order. Each entry has an `id`, a title and an
optional `branch`. `LEVEL_OF[i]` is the level that is loaded for chapter `i`.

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
- After a chapter finishes, the next chapter index is computed with the same rule
  (`j` in `play()`), so the level that is pre-armed always matches the chapter that runs.

## Clock (in-game time of day)

The clock is set by `setTime` calls and title cards inside the chapters. Values seen in code:

- c6: a "LATE NIGHT" beat at 9:15 PM, then the caption "Hours later" jumps to 3:20 AM.
- c7: 3:20. c9: 3:30, then snaps 3:33 to 3:50. c10: 3:51 snaps to 3:58.
- c11: 4:00, frozen.
- Ending A: 4:10 and 6:24. Ending B: 4:00, 5:20, 6:00. Ending C: 8:00.

These numbers were read by hand and are not enforced by a test.

## Save game

- Key `tlwo_save_v1` in localStorage, written by `src/core/savegame.js`.
- A save is written at a chapter boundary, for the next chapter index. There are no
  mid-chapter saves.
- The Continue button (`#m-continue`, hotkey U) resumes at that chapter.
- The save is cleared when the story ends.

## Open items

- Reality log: 21 cards. Eight had no unlock call and were wired up later. Whether every
  card can be reached in a normal playthrough has not been checked.
- Compare this file with the original story document and fix the differences.

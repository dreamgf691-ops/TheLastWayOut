# Voices, music and sound

## Format and size

Every clip is **Opus-monophonic @ 32 kbps inside an `.ogg` container**. The original
Vorbis ~96 kbps set was ~56 MB; the Opus set is ~23 MB for the same lines (about 60%
smaller) with no audible loss for spoken dialogue. `tools/reencode-voice.sh` re-encodes
in place (it keeps a `.voice-vorbis-backup/` and supports `--dry-run` / `--restore`).
`tools/extract_lines.js --prune` removes clip files that no manifest entry references.

The two speech packs are `public/voice/{hi,en}` (the full set) and the default
`public/voice/heygen/{hi,en}` (418 lines per language).

## Voice packs

`vpack` in Settings → Audio selects a pack:

- **`heygen` (default)** — realistic neural clips in `public/voice/heygen/{hi,en}/<id>.ogg`
  (418 lines per language). `tools/make_voice_heygen.py` regenerates them with a consistent
  voice per character and the **correct gender** (Nishan/Nishant/Uncle/Chacha/crew = male;
  Mummy/Awaaz/Beti = female). Regeneration needs `HEYGEN_API_KEY` and `HEYGEN_VOICE_ID` is
  optional. Existing clips were generated before the gender fix, so re-run the tool with a key
  to apply the corrected Nishan voice.
- `original` — the Sarvam Hinglish clips in `public/voice/{hi,en}/`.
- `original-en`, `off`.

`?voice=heygen` overrides the saved pack. Missing clips fall back HeyGen → original → procedural
lip-sync, so no line goes silent.

**Parenthesised activity text is never spoken.** `N('(aankhein malte hue) Haan...', ...)` keeps the
parenthesis in the subtitle (it is an acting beat) but every TTS generator strips `\([^)]*\)` before
sending text to the voice service. Lines that are *only* an activity, e.g.
`T('(gaata hai, besura)', ..., { voice: false })`, are explicitly unvoiced.

## Dialogue ducking

When a spoken line plays, `ui.say()` calls `audio.duck(true)`, which lowers the
music, ambience and SFX buses to 45% so the voice is always intelligible over the
score and rain; it restores them in a `finally` when the line ends (or is skipped).
`audio.duck()` is safe to call before the AudioContext exists, and is unit-tested.

## Adaptive score

`src/core/audio.js` now has a `busMusic` with four soft voices plus a dissonant fear layer.
`G.updateAudioState()` calls `audio.setScene(env.name)`, and the score follows the environment:

| Scene | Chord | Feel |
|---|---|---|
| `day` / `homeDay` / `dawn` | C major | warm, open |
| `evening` | A major | mellow |
| `dusk` / `night` / `drizzle` / `predawn` | G minor | uneasy |
| `rain` / `deep` / `still` / `storm` | low G/Bb | sparse, almost silent |
| `indoor` | A minor | muted |

Fear (`audio.st.fear`) detunes the bed, fades in a sawtooth tritone pair, and the sparse motif
slows down. A quiet bed is always present — the game never drops to true silence. Existing
horror one-shots (`sting`, `drone`, `tinnitus`, `scream`, `footstep`, `atmos_*` clips in
`public/voice/atmos/`) continue to layer on top through `horror.panorama()`.

## Where to add more atmosphere

- `src/core/audio.js` — synthesisers and buses.
- `src/core/horror.js` — 360° soundscape pools and scare beats.
- `public/voice/atmos/` — recorded one-shots (`atm_scream_hi.ogg`, `atm_laugh_hi.ogg`, …).
- `tools/make_voice_heygen.py`, `make_voice_edge.py`, `make_voice.py` — clip generation.

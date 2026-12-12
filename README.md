# The Last Way Out · आख़िरी रास्ता

A grounded psychological-horror story game — a night ride through a lost forest, a
village that should not be there, and three ways out. Built with three.js + cannon-es,
shipped to desktop (Electron), the browser, and Android (Capacitor).

## Run it

Requires **Node.js ≥ 22.12** and **[bun](https://bun.sh)** (the project's package manager —
only `bun.lock` is tracked; please do not create a `package-lock.json`).

```bash
bun install
bun run dev        # Vite dev server → http://localhost:3000
bun run start      # production build, then launch the Electron window
```

| Command | What it does |
|---|---|
| `bun run dev` | Vite dev server with HMR |
| `bun run build` | production bundle into `dist/` |
| `bun run start` | build + `./run.sh` (Electron desktop window) |
| `bun run web` | build + `vite preview` on :3000 |
| `bun run test` | unit checks, animation/rig checks, voice manifest, `tsc`, type ratchet |
| `bun run test:layout` | render the touch HUD at 5 sizes (needs a display) |
| `bun run audit` | dependency audit gated at `--audit-level=high` (see `docs/DEPENDENCIES.md`) |
| `bun run dist` | Electron AppImage + deb |
| `bun run dist:win` | Electron Windows installer |
| `bun run dist:apk` | Android APK via Capacitor + Gradle |

## Controls

| Input | Action |
|---|---|
| WASD / arrows | Move |
| Mouse (pointer lock) ^ or right stick | Look |
| E / gamepad A | Use, talk, interact |
| F / X | Torch |
| B / LB | Bike on/off |
| P / RB | Phone |
| I / Y | Inventory |
| M / Start | Map |
| Shift | Sprint |
| Esc / B-button | Pause / back |

Desktop also has F11 fullscreen. Gamepads use the standard mapping (left stick
moves, right stick looks). Touch builds get an on-screen joystick and buttons.

## Project layout

```
src/            game code (see src/game.js for the loop)
  core/         input, audio, UI, save, nav/A*, adaptive quality, …
  world/        renderer, terrain, props, models, physics (Walk), PBR
  story/        the 14-chapter state machine and its acts
  levels/       per-level builders (road, camp, village, shamshan, …)
public/         runtime assets served as-is: models/, voice/, tex/, icons
electron/       desktop shell (main + preload)
android/        Capacitor Android project (source tracked on purpose)
tools/          build/test/asset scripts (not shipped)
docs/           design and reference notes (see docs/STORY.md, AUDIO.md, …)
```

## Testing

`bun run test` is the gate. It runs, in order: unit checks (pure modules — save,
adaptive, nav-free helpers, CSP transform, asset packs), the animation and GLB-rig
checks, the voice-manifest audit, `tsc --noEmit` on the `@ts-check` files, and the
type-error ratchet (`tools/typecheck-baseline.json` — it only ever tightens).

`tools/layout-check.js` renders the real touch HUD in Electron and measures every
button against the viewport and the other HUD blocks; run it with
`TLWO_PROBE_SOFTWARE=1 bun run test:layout` on a headless box.

## Security & dependencies

The shipped app has **zero vulnerable runtime dependencies**. Audits, the exact pins,
and the known dev-time residuals are documented in [`docs/DEPENDENCIES.md`](docs/DEPENDENCIES.md).
A strict CSP lives in `index.html` (the dev-only agent bridge URL is stripped at build
time by `tools/csp-strip.js` and asserted by a unit test).

## Docs

`docs/STORY.md` (chapters, branching, clock), `docs/AUDIO.md` (voice packs, adaptive score),
`docs/MODELS.md`, `docs/PROCEDURAL_MODELS.md`, `docs/PERFORMANCE.md` (measured GPU data and
known stalls), `docs/AGENT_MOBILE.md`, and `docs/DEPENDENCIES.md`.

## License

Story and assets © the authors. Do not redistribute the voice packs or character models
without permission.

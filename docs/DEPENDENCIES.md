# Dependency audit & supply-chain notes

Last verified: 2026-12-06, on `main` after the audit-remediation change.

## How to check

```
bun run audit                 # == bun audit --audit-level=high (CI gate; exits 0)
bun audit                     # whole tree (includes build/dev tooling)
npm audit                     # NOT usable — npm needs package-lock.json, and this repo ships only bun.lock
```

The **shipped game has zero vulnerable dependencies**. Every remaining advisory
is in build-only tooling that is never packaged: the packaged `app.asar` bundles
only `three`, `cannon-es`, `@capacitor`, `@fontsource`, `tslib`.

## Current pins (why)

| package | pin | reason |
|---|---|---|
| `electron-builder` | `26.18.1` | closes the `glob` advisory; sits on the `v26` tag (not `latest`) |
| `minimatch` | `11.0.10` | advisory covers `11.0.6–11.0.9`; the old `11.0.9` override *was* the vulnerable version |
| `cross-spawn` | `7.1.2` | critical Windows command-injection fixed in `7.1.0+` |
| `tar` | `8.1.3` | 22 high advisories fixed only in `>=8.0.2` |

## Known, accepted residuals

**`glob@7.2.3` under `@electron/asar@3` and `temp@0.9.4 → rimraf@2.6.3`** —
one moderate advisory (GHSA-c6wh-w8c3-cv3g). These call `glob` with the old
callback API, so `glob@14` is **not** a drop-in (I confirmed `promisify(glob.glob)`
against glob 14 hangs forever). No fixed upstream release exists for `temp`.
Windows-Squirrel installer chain only; build-time; not shipped. Do **not** force
`glob: "14.0.7"` flat — it would break asar with a hang, not an error.

**`tar@8` vs `node-gyp`** — `tar@8` removed the Transform-returning `extract()`
that `node-gyp`'s header-download branch pipes into (`pipeline(res.body, …,
tar.extract({...}))`). With `tar@8` that path throws `extract needs input or file`.
This repo has **no native modules**, so `electron-builder` never reaches it
(`--linux dir` packaging is verified). **If you add a native module**, either:

- bump `@electron/rebuild`/`node-gyp` to a tar-8-aware release, or
- scope `node-gyp` back to `tar@7.5.24` via a nested override — but note bun and
  npm disagree on nested-override syntax (`"node-gyp>tar"` vs `{"node-gyp":{"tar"}}`).

Staying on `tar@7` instead leaves 21 high advisories, so `tar@8` is the lesser
evil for a game with no native deps.

## Package manager

bun is the sole package manager (`packageManager: bun@1.4.3`). Only `bun.lock`
is tracked. Keeping a second lockfile made electron-builder's file-based
detection return *null* ("both lockfiles present") and fall back to npm.

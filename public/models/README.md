# Model files — organised by graphics quality

```
public/models/
├── low/    <slot>.glb   ← used at Low graphics (fewest triangles)
├── med/    <slot>.glb   ← used at Medium graphics
├── high/   <slot>.glb   ← used at High and Ultra graphics
└── manifest.json        ← slot → tier → file mapping
```

Slots: `bike`, `car`, `truck`, `sofa`, `table`, `helmet`, `lighter`, `tyre`, `mug`, `cow`, `dog`,
`key`, `tv`, `street`, `carAlt`, `carUnpainted`, `bikeSimple`, `sofaAlt`.

The game picks a folder from the active graphics preset and swaps geometry in place, so a change
is instant — no level reload. Missing files fall back to the next best tier, then to the
procedural model. `?models=off` disables all imported models.

Regenerate everything: `bun tools/models/convert.mjs` (after `blender --background --python
tools/models/export_blend.py` for the `.blend`/`.usdz` sources). See `docs/MODELS.md`.

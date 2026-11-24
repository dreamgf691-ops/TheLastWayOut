// Point every char_*/cast_* manifest slot at its tier files:
//   low -> X_low.glb, med -> X_med.glb, high -> X.glb (the untouched original).
//   node tools/models/tier_manifest.mjs
import fs from 'fs'
const pub = new URL('../../public/models/', import.meta.url).pathname
const mf = pub + 'manifest.json'
const m = JSON.parse(fs.readFileSync(mf, 'utf8'))
for (const [slot, d] of Object.entries(m.slots)) {
  if (!/^(char|cast)_/.test(slot) || !d.file) continue
  const base = d.file.replace(/(_low|_med)?\.glb$/, '')
  const has = (suf) => fs.existsSync(`${pub}${base}${suf}.glb`)
  const pick = (suf) => ({ file: has(suf) ? `${base}${suf}.glb` : `${base}.glb` })
  d.file = `${base}.glb`
  d.variants = { low: pick('_low'), med: pick('_med'), high: { file: `${base}.glb` } }
}
if (m.slots.char_alex) m.slots.char_alex.enabled = false // centimetre-scale, non-Mixamo rig: cannot be animated
fs.writeFileSync(mf, JSON.stringify(m, null, 2) + '\n')
console.log('manifest updated')

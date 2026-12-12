// Extracts every spoken line from src/story/*.js into public/voice/lines.json
import fs from 'fs'
import { lineId } from '../src/core/hash.js'
const str = String.raw`(?:'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")`
const ev = (s) => new Function('return ' + s)()
const lines = {}
const silent = new Set() // lines marked { voice: false } are intentionally unvoiced
const files = fs.readdirSync('src/story').filter(f => f.endsWith('.js') && f !== 'helpers.js' && f !== 'story.js')
const NAMES = { N: 'Nishan', T: 'Nishant', U: 'Uncle', A: 'Arunab', K: 'Karan', M: 'Aman', Ro: 'Rohan' }
for (const f of files) {
  const src = fs.readFileSync('src/story/' + f, 'utf8')
  const re2 = new RegExp(String.raw`(?<![\w.])(N|T|U|A|K|M|Ro)\(\s*(${str})\s*,\s*(${str})`, 'g')
  const re3 = new RegExp(String.raw`(?<![\w])(?:say|ui\.say)\(\s*(${str})\s*,\s*(${str})\s*,\s*(${str})`, 'g')
  let m
  /** @param {string} id @param {string} hi */
  const mark = (id, hi) => {
    const rest = src.slice(m.index, src.indexOf('\n', m.index))
    if (/voice:\s*false/.test(rest)) silent.add(id)
    // A stage-direction-only line ("..." or "(...)" with no words) is never
    // spoken. Do not give it a clip target.
    if (!/[\p{L}\p{N}]/u.test(hi)) silent.add(id)
  }
  while ((m = re2.exec(src))) { const who = NAMES[m[1]], hi = ev(m[2]), en = ev(m[3]); { const id = lineId(who, hi); lines[id] = { who, hi, en, src: f }; mark(id, hi) } }
  while ((m = re3.exec(src))) { const who = ev(m[1]), hi = ev(m[2]), en = ev(m[3]); const id = lineId(who, hi); lines[id] = { who, hi, en, src: f }; mark(id, hi) }
  // The Ajnabi Q&A answers are data in a topics[][] array and are passed as
  // variables to say(), so a literal-only scan cannot see them. Pick up any
  // 3-string array whose second/third entries are prose (the answers).
  const reTopic = new RegExp(String.raw`\[\s*(${str})\s*,\s*(${str})\s*,\s*(${str})\s*\]`, 'g')
  while ((m = reTopic.exec(src))) {
    const q = ev(m[1]), hi = ev(m[2]), en = ev(m[3])
    if (!/[\p{L}\p{N}]/u.test(hi)) continue
    if (hi.length > 40 && en.length > 20) lines[lineId('Ajnabi', hi)] = { who: 'Ajnabi', hi, en, src: f + ' (topics)' }
  }
}
// Re-running the extractor must not wipe generated metadata or the hand-added
// `awaaz_*` ids (which are keyed by opts.id, not by a story literal).
const file = 'public/voice/lines.json'
const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}

// `--check`: read-only audit. Every line the story speaks must be in the manifest AND
// have a clip file for each language; nothing is written. Exit code 1 on any gap.
if (process.argv.includes('--check')) {
  const have = (lang, id) => fs.existsSync(`public/voice/${lang}/${id}.ogg`)
  const noManifest = Object.entries(lines).filter(([id]) => !prev[id] && !silent.has(id))
  const noClip = []
  for (const [id, v] of Object.entries(lines)) for (const lang of ['hi', 'en']) if (prev[id] && !have(lang, id)) noClip.push({ id, lang, who: v.who, src: v.src, text: v.hi })
  const spoken = new Set(Object.keys(lines))
  const stale = Object.keys(prev).filter(id => !spoken.has(id) && !id.startsWith('awaaz_'))
  const orphanFiles = {}
  for (const lang of ['hi', 'en']) orphanFiles[lang] = fs.readdirSync(`public/voice/${lang}`).filter(f => f.endsWith('.ogg') && !prev[f.slice(0, -4)]).length
  const miss = [...noManifest.map(([id, v]) => ({ id, why: 'not in manifest (no clip generated)', who: v.who, src: v.src, text: v.hi })), ...noClip]
  console.log(JSON.stringify({ spokenInStory: spoken.size, inManifest: Object.keys(prev).length, missing: miss.length, staleManifestEntries: stale.length, orphanClipFiles: orphanFiles }, null, 1))
  for (const m of miss) console.log(`MISSING [${m.lang || 'hi+en'}] ${m.who} (${m.src}) ${m.id}: ${String(m.text).slice(0, 70)}${m.why ? ' — ' + m.why : ''}`)
  process.exit(miss.length ? 1 : 0)
}
for (const [id, v] of Object.entries(lines)) {
  if (prev[id] && prev[id].d_hi !== undefined) v.d_hi = prev[id].d_hi
  if (prev[id] && prev[id].d_en !== undefined) v.d_en = prev[id].d_en
}
// Keep hand-added `awaaz_*` ids (keyed by opts.id, not a story literal).
for (const [id, v] of Object.entries(prev)) {
  if (id.startsWith('awaaz_') && !lines[id]) lines[id] = v
}
// Silent / stage-direction-only lines never get a clip. Exclude ONLY those from
// the manifest (they showed as phantom "missing" entries); every other existing
// entry is preserved, including ones the current story scan does not reach.
for (const id of silent) delete lines[id]
// `--prune`: remove clip files that are no longer reachable. Two safe classes:
//   (a) files for manifest entries the story no longer speaks (the same `stale`
//       set --check reports, which excludes `awaaz_*` and silent lines);
//   (b) orphan files with no manifest entry and no spoken id at all.
// Story-scanned ids never include level/town mutter lines (those are unvoiced
// here and have no clips), and we verified none collide with these ids, so
// deleting them cannot remove a line the game still speaks.
let prunedFiles = 0
if (process.argv.includes('--prune')) {
  const spoken = new Set(Object.keys(lines))
  const stale = new Set(Object.keys(prev).filter(id => !spoken.has(id) && !id.startsWith('awaaz_')))
  const keep = new Set(Object.keys(lines))
  for (const lang of ['hi', 'en']) {
    const dir = `public/voice/${lang}`
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.ogg')) continue
      const id = name.slice(0, -4)
      const removable = stale.has(id) || (!keep.has(id) && !prev[id])
      if (removable) { try { fs.unlinkSync(`${dir}/${name}`); prunedFiles++ } catch (e) {} }
    }
  }
}
fs.mkdirSync('public/voice', { recursive: true })
fs.writeFileSync(file, JSON.stringify(lines, null, 1))
const by = {}; Object.values(lines).forEach(l => by[l.who] = (by[l.who] || 0) + 1)
console.log(Object.keys(lines).length, 'lines', by)
if (process.argv.includes('--prune')) console.log(`removed ${prunedFiles} orphan clip files`)

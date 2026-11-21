// Extracts every spoken line from src/story/*.js into public/voice/lines.json
import fs from 'fs'
import { lineId } from '../src/core/hash.ts'
const str = String.raw`(?:'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")`
const ev = (s) => new Function('return ' + s)()
const lines = {}
const files = fs.readdirSync('src/story').filter(f => f.endsWith('.js') && f !== 'helpers.js' && f !== 'story.js')
const NAMES = { N: 'Nishan', T: 'Nishant', U: 'Uncle', A: 'Arunab', K: 'Karan', M: 'Aman', Ro: 'Rohan' }
for (const f of files) {
  const src = fs.readFileSync('src/story/' + f, 'utf8')
  const re2 = new RegExp(String.raw`(?<![\w.])(N|T|U|A|K|M|Ro)\(\s*(${str})\s*,\s*(${str})`, 'g')
  const re3 = new RegExp(String.raw`(?<![\w])(?:say|ui\.say)\(\s*(${str})\s*,\s*(${str})\s*,\s*(${str})`, 'g')
  let m
  while ((m = re2.exec(src))) { const who = NAMES[m[1]], hi = ev(m[2]), en = ev(m[3]); lines[lineId(who, hi)] = { who, hi, en, src: f } }
  while ((m = re3.exec(src))) { const who = ev(m[1]), hi = ev(m[2]), en = ev(m[3]); lines[lineId(who, hi)] = { who, hi, en, src: f } }
  // The Ajnabi Q&A answers are data in a topics[][] array and are passed as
  // variables to say(), so a literal-only scan cannot see them. Pick up any
  // 3-string array whose second/third entries are prose (the answers).
  const reTopic = new RegExp(String.raw`\[\s*(${str})\s*,\s*(${str})\s*,\s*(${str})\s*\]`, 'g')
  while ((m = reTopic.exec(src))) {
    const q = ev(m[1]), hi = ev(m[2]), en = ev(m[3])
    if (hi.length > 40 && en.length > 20) lines[lineId('Ajnabi', hi)] = { who: 'Ajnabi', hi, en, src: f + ' (topics)' }
  }
}
// Re-running the extractor must not wipe generated metadata or the hand-added
// `awaaz_*` ids (which are keyed by opts.id, not by a story literal).
const file = 'public/voice/lines.json'
const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
for (const [id, v] of Object.entries(lines)) {
  if (prev[id] && prev[id].d_hi !== undefined) v.d_hi = prev[id].d_hi
  if (prev[id] && prev[id].d_en !== undefined) v.d_en = prev[id].d_en
}
for (const [id, v] of Object.entries(prev)) {
  if (id.startsWith('awaaz_') && !lines[id]) lines[id] = v
}
fs.mkdirSync('public/voice', { recursive: true })
fs.writeFileSync(file, JSON.stringify(lines, null, 1))
const by = {}; Object.values(lines).forEach(l => by[l.who] = (by[l.who] || 0) + 1)
console.log(Object.keys(lines).length, 'lines', by)

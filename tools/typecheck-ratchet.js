// Type-error ratchet.
//   bun tools/typecheck-ratchet.js            fail if any file has MORE errors than its baseline
//   bun tools/typecheck-ratchet.js --update   rewrite the baseline (only ever lowers it; see below)
// Why: switching on checkJs for the whole project reports thousands of errors in
// files nobody is touching, so it cannot simply be enabled. Instead:
//   * files that start with `// @ts-check` are checked by the normal `tsc --noEmit`
//     and must stay at zero;
//   * every other file is allowed the error count recorded in
//     tools/typecheck-baseline.json and may never exceed it;
//   * a file that is not in the baseline (a brand-new file) must have zero errors.
// Fixing errors then lowers the baseline with --update; it refuses to RAISE a count.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASELINE = path.join(ROOT, 'tools', 'typecheck-baseline.json')
const update = process.argv.includes('--update')

function counts() {
  let out = ''
  try {
    out = execFileSync(path.join(ROOT, 'node_modules', '.bin', 'tsc'), ['--noEmit', '--checkJs', '--pretty', 'false'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 27 })
  } catch (e) { out = String(e.stdout || '') }
  const c = {}
  for (const line of out.split('\n')) {
    const m = line.match(/^([^()\s][^()]*)\((\d+),\d+\): error TS\d+/)
    if (m) c[m[1]] = (c[m[1]] || 0) + 1
  }
  return c
}

const now = counts()
const base = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : null

if (update) {
  const next = {}
  for (const [f, n] of Object.entries(now)) {
    if (base && base[f] !== undefined && n > base[f]) { console.error(`refusing to raise ${f}: ${base[f]} -> ${n}`); process.exit(1) }
    if (base && base[f] === undefined) { console.error(`refusing to add new file with errors: ${f} (${n})`); process.exit(1) }
    next[f] = n
  }
  const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)))
  fs.writeFileSync(BASELINE, JSON.stringify(sorted, null, 1) + '\n')
  const total = Object.values(sorted).reduce((a, b) => a + b, 0)
  console.log(`baseline written: ${Object.keys(sorted).length} files, ${total} errors`)
  process.exit(0)
}

if (!base) { console.error('no baseline: run  bun tools/typecheck-ratchet.js --update  once'); process.exit(2) }
const worse = [], better = []
for (const [f, n] of Object.entries(now)) {
  const allowed = base[f] ?? 0
  if (n > allowed) worse.push(`${f}: ${n} errors (allowed ${allowed})`)
}
for (const [f, allowed] of Object.entries(base)) { const n = now[f] || 0; if (n < allowed) better.push(`${f}: ${allowed} -> ${n}`) }
const total = Object.values(now).reduce((a, b) => a + b, 0)
const allowedTotal = Object.values(base).reduce((a, b) => a + b, 0)
console.log(`typecheck ratchet: ${total} errors in ${Object.keys(now).length} files (baseline ${allowedTotal})`)
if (better.length) console.log(`improved (run --update to lock in): ${better.length} file(s), e.g. ${better.slice(0, 3).join('; ')}`)
if (worse.length) { console.error('REGRESSION:\n  ' + worse.join('\n  ')); process.exit(1) }
console.log('ok: no file got worse')

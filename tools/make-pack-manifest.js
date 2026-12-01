#!/usr/bin/env bun
// @ts-nocheck
// Generate public/packs.json — the manifest the runtime asset-pack loader reads.
//
//   bun tools/make-pack-manifest.js                  # scan public/, default packs
//   bun tools/make-pack-manifest.js voice-en voice-hi
//
// For each requested pack it collects the matching files under public/, computes
// a SHA-256 over the concatenated bytes (the same digest the runtime verifies),
// and writes a manifest. Copy the packed files next to dist (or upload them) and
// the game fetches+verifies them on demand instead of shipping them in the base
// install.
//
// NOTE: this produces the *manifest + checksums*. Actually splitting the files
// into downloadable archives (zip/tar) and hosting them is a release step; this
// tool defines and verifies the contract so it can be done safely.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const ROOT = process.cwd()
const PUB = path.join(ROOT, 'public')

// Default pack → file globs (relative to public/). Tweak when trimming the APK.
const DEFAULT_PACKS = {
  'voice-en': ['voice/en/**'],
  'voice-hi': ['voice/hi/**'],
  'voice-heygen': ['voice/heygen/**'],
  'tex-hd': ['tex/**'],
}

function walk(dir) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name)
    return e.isDirectory() ? walk(p) : [p]
  })
}

// Very small glob: supports "dir/**" and "dir/*.ext" and exact paths.
function match(rel, pat) {
  if (pat.endsWith('/**')) return rel.startsWith(pat.slice(0, -2))
  const re = new RegExp('^' + pat.replace(/[.]/g, '\\.').replace(/\*/g, '[^/]*') + '$')
  return re.test(rel)
}

const requested = process.argv.slice(2).filter(a => !a.startsWith('-'))
const packs = requested.length ? Object.fromEntries(requested.map(n => [n, DEFAULT_PACKS[n] || [`${n}/**`]])) : DEFAULT_PACKS

const out = { version: 1, packs: [], keep: [] }
for (const [name, pats] of Object.entries(packs)) {
  const files = walk(PUB)
    .map(f => path.relative(PUB, f))
    .filter(rel => pats.some(p => match(rel, p)))
    .sort()
  if (!files.length) { console.warn(`skip ${name}: no files match ${pats.join(', ')}`); continue }
  const h = crypto.createHash('sha256')
  let bytes = 0
  for (const rel of files) {
    const buf = fs.readFileSync(path.join(PUB, rel))
    h.update(buf); bytes += buf.length
  }
  out.packs.push({ name, url: `${name}.pack`, sha256: h.digest('hex'), bytes, files })
  console.log(`${name}: ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB`)
}

const dest = path.join(PUB, 'packs.json')
fs.writeFileSync(dest, JSON.stringify(out, null, 1) + '\n')
console.log(`wrote ${path.relative(ROOT, dest)} (${out.packs.length} packs)`)

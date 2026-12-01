// @ts-check
// Downloadable asset-pack manager (thin-client packaging).
//
// The game ships its whole public/ tree (≈165 MB) today. This module is the
// runtime half of moving the heavy, rarely-needed assets (voice packs, high
// GLB tiers, HD textures) OUT of the base install into checksum-verified packs
// that are fetched on demand into app-private storage.
//
// Design constraints:
//  - INERT by default. With no manifest (the current state) every function is a
//    no-op and the game behaves exactly as before. Packs activate only when
//    `./packs.json` exists AND lists entries.
//  - Pure where possible so it unit-tests under bun (no DOM, no Capacitor).
//    The filesystem/download adapters are injected, not imported here.
//  - SHA-256 verified: a downloaded pack whose hash does not match is rejected,
//    so a corrupt/partial/tampered download can never be used.

/** @typedef {{ name: string, url: string, sha256: string, bytes: number, files?: string[] }} Pack */
/** @typedef {{ version: number, packs: Pack[], keep?: string[] }} PackManifest */

/**
 * Parse + validate a raw manifest object. Returns null when there is nothing to
 * do (missing/empty), so callers can stay inert. Drops obviously bad entries.
 * @param {any} raw
 * @returns {PackManifest|null}
 */
export function parseManifest(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.packs)) return null
  const packs = []
  for (const p of raw.packs) {
    if (!p || typeof p !== 'object') continue
    if (typeof p.name !== 'string' || !p.name) continue
    if (typeof p.url !== 'string' || !p.url) continue
    // sha256 must be 64 hex chars; refuse anything else (we verify downloads).
    if (typeof p.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(p.sha256)) continue
    packs.push({
      name: p.name,
      url: p.url,
      sha256: p.sha256.toLowerCase(),
      bytes: Number(p.bytes) || 0,
      files: Array.isArray(p.files) ? p.files.filter(/** @param {any} f */ f => typeof f === 'string') : undefined
    })
  }
  if (!packs.length) return null
  return { version: Number(raw.version) || 1, packs, keep: Array.isArray(raw.keep) ? raw.keep : [] }
}

/**
 * Which packs still need fetching, given the set of pack names already present
 * on disk (installed). Pure — no I/O.
 * @param {PackManifest} manifest
 * @param {Set<string>|string[]} installed
 * @returns {Pack[]}
 */
export function missingPacks(manifest, installed) {
  const have = installed instanceof Set ? installed : new Set(installed || [])
  return manifest.packs.filter(p => !have.has(p.name))
}

/**
 * Lowercase hex SHA-256 of an ArrayBuffer / Uint8Array, using WebCrypto.
 * Works in bun, Node 18+, and the browser. Returns '' if crypto is unavailable.
 * @param {ArrayBuffer|Uint8Array} buf
 * @returns {Promise<string>}
 */
export async function sha256Hex(buf) {
  const subtle = (globalThis.crypto && globalThis.crypto.subtle) || null
  if (!subtle) return ''
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  const digest = await subtle.digest('SHA-256', /** @type {any} */ (bytes))
  const h = new Uint8Array(digest)
  let out = ''
  for (let i = 0; i < h.length; i++) out += h[i].toString(16).padStart(2, '0')
  return out
}

/**
 * Constant-time-ish compare of two hex digests (case-insensitive). Kept simple;
 * this is integrity, not a secret, so a plain compare is fine.
 * @param {string} a @param {string} b
 * @returns {boolean}
 */
export function digestMatches(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  return a.toLowerCase() === b.toLowerCase()
}

/**
 * Verify a downloaded pack's bytes against its manifest sha256. Returns true
 * only on an exact match. Pure (uses sha256Hex).
 * @param {Pack} pack @param {ArrayBuffer|Uint8Array} buf
 * @returns {Promise<boolean>}
 */
export async function verifyPack(pack, buf) {
  if (!pack || !pack.sha256) return false
  const got = await sha256Hex(buf)
  return !!got && digestMatches(got, pack.sha256)
}

/**
 * Runtime orchestration (I/O injected so it stays testable and inert offline).
 * Fetches only what is missing, verifies each download's SHA-256, and writes it
 * via the injected store. Returns a summary. Does nothing if `fetchManifest`
 * yields no manifest (the current shipped state).
 *
 * @param {{ fetchManifest: () => Promise<any|null>, installed: () => Promise<Set<string>>, download: (url: string) => Promise<ArrayBuffer>, store: (name: string, buf: ArrayBuffer) => Promise<void>, onProgress?: (done: number, total: number, name: string) => void }} io
 * @returns {Promise<{ active: boolean, installed: string[], failed: string[] }>}
 */
export async function ensurePacks(io) {
  const raw = await io.fetchManifest()
  const manifest = parseManifest(raw)
  if (!manifest) return { active: false, installed: [], failed: [] }
  const have = await io.installed()
  const todo = missingPacks(manifest, have)
  const installed = [], failed = []
  for (const pack of todo) {
    try {
      const buf = await io.download(pack.url)
      if (!(await verifyPack(pack, buf))) { failed.push(pack.name); continue }
      await io.store(pack.name, buf)
      installed.push(pack.name)
      if (io.onProgress) io.onProgress(installed.length, todo.length, pack.name)
    } catch (e) { failed.push(pack.name) }
  }
  return { active: true, installed, failed }
}

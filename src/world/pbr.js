// Photographic PBR layer. Loads the Poly Haven CC0 sets in public/tex/* and
// swaps the procedural texture factories in `tex` for tiled photographic ones.
// If a set fails to load, the procedural texture stays in use.
import * as THREE from 'three'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { clamp } from '../core/util.js'
import { tex, mk, hex } from './textures.js'
import { markShared } from '../core/resources.js'
import { wantHdPbrMaps } from '../core/quality.js'

// ================= Poly Haven CC0 PBR layer =================
// Real photographic PBR sets (public/tex/*). If they fail to load, the procedural textures above stay in use.
const SETS = {
  plaster:    { slug: 'beige_wall_001',       m: 2.4, tint: true },
  mudwall:    { slug: 'clay_plaster',         m: 2.0 },
  brick:      { slug: 'brick_wall_02',        m: 2.0 },
  tile:       { slug: 'clay_roof_tiles_02',   m: 1.6 },
  tin:        { slug: 'corrugated_iron_03',   m: 2.0 },
  wood:       { slug: 'wood_planks',          m: 1.2, tint: true },
  cement:     { slug: 'concrete_wall_008',    m: 2.2 },
  tileFloor:  { slug: 'floor_tiles_06',       m: 2.2 },
  earthFloor: { slug: 'dirt_floor',           m: 3.0 },
  stone:      { slug: 'rock_boulder_dry',     m: 1.6, tint: true },
  bark:       { slug: 'bark_brown_01',        m: 0, rep: [1, 2] },
  grass:      { slug: 'grass_ground',         m: 2.0 },
  mud:        { slug: 'gravel_road',          m: 2.0 },
  road:       { slug: 'asphalt_02',           m: 2.0 },
}
const pbrTex = {}
// Anisotropic filtering must not exceed the GPU's supported maximum; requesting
// more than capabilities.getMaxAnisotropy() is silently clamped by some drivers
// and errors on others. Learn the cap once from the renderer.
let _maxAniso = 8
/** @param {any} renderer */
function setMaxAniso(renderer) {
  try { const m = renderer && renderer.capabilities && renderer.capabilities.getMaxAnisotropy(); if (m) _maxAniso = Math.max(1, m) } catch (e) {}
}
const aniso = () => _maxAniso
/** @param {string} url @returns {Promise<HTMLImageElement|null>} */
const loadImg = (url) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url })

// Diffuse maps ship at 1024². On touch devices (phones/tablets — the ones with
// the tightest VRAM) downscale to 512² at load, which cuts diffuse VRAM 4×.
// Drawing into a canvas also lets the original decoded HTMLImageElement be
// collected once the CanvasTexture owns the (smaller) pixels, and gives tinting
// a reusable source without retaining the full image.
function diffCap() {
  try { if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return 512 } catch (e) {}
  return 1024
}
/** @param {HTMLImageElement} img @param {number} cap @returns {HTMLCanvasElement|null} */
function toCappedCanvas(img, cap) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height
  if (!w || !h) return null
  const k = Math.min(1, cap / Math.max(w, h))
  const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k))
  const c = document.createElement('canvas'); c.width = cw; c.height = ch
  const ctx = c.getContext('2d'); if (ctx) ctx.drawImage(img, 0, 0, cw, ch)
  return c
}

/** @type {any} */
let _ktx2 = null
let _ktx2Ready = false
/** @param {any} renderer @returns {any} */
function getKtx2Loader(renderer) {
  const r = renderer || (typeof window !== 'undefined' && /** @type {any} */ (window).__game && /** @type {any} */ (window).__game.renderer)
  if (!r) return null
  if (!_ktx2) {
    _ktx2 = new KTX2Loader().setTranscoderPath('./basis/')
  }
  if (!_ktx2Ready) {
    try { _ktx2.detectSupport(r); _ktx2Ready = true } catch (e) { return null }
  }
  return _ktx2
}

/** @param {string} slug @param {string} kind @param {boolean} srgb @param {any} ktx2 @returns {Promise<{tex: any, img: HTMLImageElement|null}|null>} */
async function loadPbrMap(slug, kind, srgb, ktx2) {
  if (ktx2) {
    try {
      const tex = await ktx2.loadAsync(`./tex/${slug}_${kind}.ktx2`)
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.anisotropy = aniso()
      return { tex, img: null }
    } catch (e) { /* Fall back to JPG if .ktx2 is not bundled yet */ }
  }
  const img = await loadImg(`./tex/${slug}_${kind}.jpg`)
  return img ? { tex: null, img } : null
}

// Probe once whether ANY .ktx2 pack is bundled. Today public/tex ships only
// .jpg, so without this every High/Ultra load fired ~45 failing KTX2 requests
// (15 slugs x diff/nor/rough) before falling back. One probe is cached for the
// session; if the pack is later added, reload the page to pick it up.
/** @type {boolean|null} */
let _ktx2Avail = null
/** @param {any} ktx2 @returns {Promise<boolean>} */
async function ktx2Available(ktx2) {
  if (!ktx2) return false
  if (_ktx2Avail !== null) return _ktx2Avail
  try {
    const probe = slugsForProbe[0] + '_diff.ktx2'
    const r = await fetch(`./tex/${probe}`, { method: 'HEAD' })
    _ktx2Avail = r.ok
  } catch (e) { _ktx2Avail = false }
  return _ktx2Avail
}
const slugsForProbe = [...new Set(Object.values(SETS).map(s => s.slug))]

let _pbrP = null
let _pbrNorRough = false
export function resetPBRCache() {
  // Drop references and free the GPU textures the previous set uploaded. The
  // caller rebuilds levels right after, so nothing live still samples them.
  // Canvas clones in tintCache/plainCache/_pbrClones are derived from these
  // sources, so they are dropped in the same pass.
  for (const slug in pbrTex) {
    const P = pbrTex[slug]
    for (const k of ['diff', 'nrm', 'rgh']) { try { P[k] && P[k].dispose && P[k].dispose() } catch (e) {} }
    delete pbrTex[slug]
  }
  for (const c of Object.values(tintCache)) { try { c.dispose && c.dispose() } catch (e) {} }
  for (const c of Object.values(plainCache)) { try { c.dispose && c.dispose() } catch (e) {} }
  for (const c of _pbrClones.values()) { try { c.dispose && c.dispose() } catch (e) {} }
  for (const c of _fabric.values()) { try { c.dispose && c.dispose() } catch (e) {} }
  for (const k in tintCache) delete tintCache[k]
  for (const k in plainCache) delete plainCache[k]
  _pbrClones.clear(); _fabric.clear()
  _pbrP = null; _pbrNorRough = false
}
export async function preloadPBR(renderer) {
  // Phones on LOW/MED skip the 28 MB Poly Haven set and use the cheap
  // procedural canvas textures instead — this is the biggest texture/battery
  // win. HIGH/ULTRA keep the full PBR look.
  const gfx = (typeof window !== 'undefined' && window.__game && window.__game.cfg && window.__game.cfg.preset) ||
    (typeof localStorage !== 'undefined' ? (() => { try { const s = JSON.parse(localStorage.getItem('tlwo_settings_v1') || '{}'); return s.gfx === 'auto' ? s.presetInAuto : s.gfx } catch (e) { return 'high' } })() : 'high')
  if (gfx === 'low' || gfx === 'med') return Promise.resolve()

  const loadNorRough = wantHdPbrMaps(gfx)
  if (_pbrP && (!loadNorRough || _pbrNorRough)) return _pbrP
  _pbrNorRough = loadNorRough

  const ktx2 = await ktx2Available(getKtx2Loader(renderer)) ? getKtx2Loader(renderer) : null
  setMaxAniso(renderer)
  const cap = diffCap()
  const slugs = [...new Set([...Object.values(SETS).map(s => s.slug), 'rough_linen'])]
  // Slugs that need runtime colour tinting. KTX2 has no HTMLImageElement/canvas
  // to resample, so these must load the JPG diffuse even when a .ktx2 pack exists.
  const tintSlugs = new Set(Object.values(SETS).filter((/** @type {any} */ s) => s.tint).map((/** @type {any} */ s) => s.slug))

  _pbrP = Promise.all(slugs.map(async (slug) => {
    const useKtx2 = ktx2 && !tintSlugs.has(slug) ? ktx2 : null
    const dRes = await loadPbrMap(slug, 'diff', true, useKtx2)
    if (!dRes) return
    const [nRes, rRes] = loadNorRough
      ? await Promise.all([loadPbrMap(slug, 'nor', false, ktx2), loadPbrMap(slug, 'rough', false, ktx2)])
      : [null, null]

    const mk = (im, srgb) => { const t = new THREE.Texture(im); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso(); t.needsUpdate = true; return t }
    const shrink = (im) => { if (!im) return null; const c = document.createElement('canvas'); c.width = c.height = 512; c.getContext('2d').drawImage(im, 0, 0, 512, 512); return c }
    const mkc = (c) => { if (!c) return null; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso(); return t }

    // Diffuse: either a KTX2 texture (already compact) or a JPG we downscale into
    // a canvas. The canvas (not the HTMLImageElement) is what we keep, so the
    // full decoded image is not retained and tinting has a small reusable source.
    const diffCanvas = dRes.img ? toCappedCanvas(dRes.img, cap) : null
    const diffTex = dRes.tex || (diffCanvas ? new THREE.CanvasTexture(diffCanvas) : null)
    if (diffTex) { diffTex.colorSpace = THREE.SRGBColorSpace; diffTex.wrapS = diffTex.wrapT = THREE.RepeatWrapping; diffTex.anisotropy = aniso() }
    const nrmTex = nRes ? (nRes.tex || mkc(shrink(nRes.img))) : null
    const rghTex = rRes ? (rRes.tex || mkc(shrink(rRes.img))) : null

    // Average colour for tinting, sampled from the capped canvas (cheap, 8×8).
    const avg = diffCanvas
      ? (() => { const c = mk0(8); const g = c.getContext('2d'); g.drawImage(diffCanvas, 0, 0, 8, 8); const a = g.getImageData(0, 0, 8, 8).data; let R = 0, G = 0, B = 0; for (let i = 0; i < a.length; i += 4) { R += a[i]; G += a[i + 1]; B += a[i + 2] } const k = a.length / 4; return [R / k, G / k, B / k] })()
      : null

    pbrTex[slug] = {
      diff: diffTex ? markShared(diffTex) : null,
      nrm: nrmTex ? markShared(nrmTex) : null,
      rgh: rghTex ? markShared(rghTex) : null,
      canvas: diffCanvas,   // small, reused for tinting; not an HTMLImageElement
      avg
    }
  })).then(() => installPBR())
  return _pbrP
}
const mk0 = (s) => mk(s, s)
const tintCache = {}
function tinted(slug, col, m) {
  const P = pbrTex[slug]; const key = slug + col
  if (tintCache[key]) return tintCache[key]
  // KTX2 tinted slugs fall back to JPG precisely so this canvas exists; if a set
  // somehow has no canvas/avg, use the plain (untinted) map rather than crash.
  if (!P.canvas || !P.avg) return plain(slug, m)
  const S = Math.min(512, P.canvas.width || 512), c = mk(S, S), g = c.getContext('2d'); g.drawImage(P.canvas, 0, 0, S, S)
  const id = g.getImageData(0, 0, S, S), a = id.data, b = hex(col)
  const kr = clamp(b[0] / P.avg[0], 0.25, 1.9), kg = clamp(b[1] / P.avg[1], 0.25, 1.9), kb = clamp(b[2] / P.avg[2], 0.25, 1.9)
  for (let i = 0; i < a.length; i += 4) { a[i] = Math.min(255, a[i] * kr); a[i + 1] = Math.min(255, a[i + 1] * kg); a[i + 2] = Math.min(255, a[i + 2] * kb) }
  g.putImageData(id, 0, 0)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso()
  t.userData = { slug, world: m }
  return (tintCache[key] = markShared(t))
}
const plainCache = {}
function plain(slug, m, rep) {
  const P = pbrTex[slug], key = slug + m + (rep || '')
  if (plainCache[key]) return plainCache[key]
  if (!P || !P.diff) return null   // diffuse failed to load; caller keeps procedural texture
  const t = P.diff.clone(); t.needsUpdate = true; t.userData = { slug, world: m }; if (rep) t.repeat.set(rep[0], rep[1])
  return (plainCache[key] = markShared(t))
}
function installPBR() {
  for (const [k, s] of Object.entries(SETS)) {
    if (!pbrTex[s.slug]) continue
    if (s.tint) tex[k] = (col) => col ? tinted(s.slug, col, s.m) : plain(s.slug, s.m, s.rep)
    else tex[k] = () => plain(s.slug, s.m, s.rep)
  }
}
// give a material the normal + roughness maps matching its colour map (same UV transform)
// Clones are keyed by source texture + UV transform: many materials share the
// same map/tiling, so without this, every material uploads a duplicate 512²
// normal + roughness pair to the GPU.
const _pbrClones = new Map()
function cloneUV(t, map) {
  const key = `${t.uuid}|${map.repeat.x},${map.repeat.y}|${map.offset.x},${map.offset.y}|${map.wrapS},${map.wrapT}`
  let c = _pbrClones.get(key)
  if (!c) {
    c = markShared(t.clone()); c.needsUpdate = true
    c.repeat.copy(map.repeat); c.offset.copy(map.offset); c.wrapS = map.wrapS; c.wrapT = map.wrapT
    _pbrClones.set(key, c)
  }
  return c
}
export function withPBR(m) {
  const map = m && m.map, u = map && map.userData
  if (!u || !u.slug || !pbrTex[u.slug]) return m
  const P = pbrTex[u.slug]
  if (P.nrm) { m.normalMap = cloneUV(P.nrm, map); m.normalScale.set(1.1, 1.1) }
  if (P.rgh) { m.roughnessMap = cloneUV(P.rgh, map); m.roughness = 1 }
  m.needsUpdate = true
  return m
}

// woven-cloth normal map for clothing (null until PBR sets are loaded)
// Memoized per repeat key: the clone's uuid is part of the rig material cache key,
// so a fresh clone per actor made that cache (and the clone count) grow forever.
const _fabric = new Map()
export function fabricNormal(rx = 4, ry = 3) {
  const P = pbrTex.rough_linen; if (!P || !P.nrm) return null
  const key = rx + 'x' + ry
  let t = _fabric.get(key)
  if (!t) { t = P.nrm.clone(); t.needsUpdate = true; t.repeat.set(rx, ry); markShared(t); _fabric.set(key, t) }
  return t
}

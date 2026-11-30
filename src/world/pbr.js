// Photographic PBR layer. Loads the Poly Haven CC0 sets in public/tex/* and
// swaps the procedural texture factories in `tex` for tiled photographic ones.
// If a set fails to load, the procedural texture stays in use.
import * as THREE from 'three'
import { clamp } from '../core/util.js'
import { tex, mk, hex } from './textures.js'
import { markShared } from '../core/resources.js'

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
const loadImg = (url) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url })
let _pbrP = null
export function preloadPBR() {
  if (_pbrP) return _pbrP
  // Phones on LOW/MED skip the 28 MB Poly Haven set and use the cheap
  // procedural canvas textures instead — this is the biggest texture/battery
  // win. HIGH/ULTRA keep the full PBR look.
  const gfx = (typeof window !== 'undefined' && window.__game && window.__game.cfg && window.__game.cfg.preset) ||
    (typeof localStorage !== 'undefined' ? (() => { try { const s = JSON.parse(localStorage.getItem('tlwo_settings_v1') || '{}'); return s.gfx === 'auto' ? s.presetInAuto : s.gfx } catch (e) { return 'high' } })() : 'high')
  if (gfx === 'low' || gfx === 'med') { _pbrP = Promise.resolve(); return _pbrP }
  const slugs = [...new Set([...Object.values(SETS).map(s => s.slug), 'rough_linen'])]
  _pbrP = Promise.all(slugs.map(async (slug) => {
    const [d, n, r] = await Promise.all(['diff', 'nor', 'rough'].map(k => loadImg(`./tex/${slug}_${k}.jpg`)))
    if (!d) return
    const mk = (im, srgb) => { const t = new THREE.Texture(im); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t }
    const avg = (() => { const c = mk0(8); const g = c.getContext('2d'); g.drawImage(d, 0, 0, 8, 8); const a = g.getImageData(0, 0, 8, 8).data; let R = 0, G = 0, B = 0; for (let i = 0; i < a.length; i += 4) { R += a[i]; G += a[i + 1]; B += a[i + 2] } const k = a.length / 4; return [R / k, G / k, B / k] })()
    const shrink = (im) => { if (!im) return null; const c = document.createElement('canvas'); c.width = c.height = 512; c.getContext('2d').drawImage(im, 0, 0, 512, 512); return c }
    const mkc = (c) => { if (!c) return null; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t }
    pbrTex[slug] = { diff: markShared(mk(d, true)), nrm: markShared(mkc(shrink(n))), rgh: markShared(mkc(shrink(r))), img: d, avg }
  })).then(() => installPBR())
  return _pbrP
}
const mk0 = (s) => mk(s, s)
const tintCache = {}
function tinted(slug, col, m) {
  const P = pbrTex[slug]; const key = slug + col
  if (tintCache[key]) return tintCache[key]
  const S = 512, c = mk(S, S), g = c.getContext('2d'); g.drawImage(P.img, 0, 0, S, S)
  const id = g.getImageData(0, 0, S, S), a = id.data, b = hex(col)
  const kr = clamp(b[0] / P.avg[0], 0.25, 1.9), kg = clamp(b[1] / P.avg[1], 0.25, 1.9), kb = clamp(b[2] / P.avg[2], 0.25, 1.9)
  for (let i = 0; i < a.length; i += 4) { a[i] = Math.min(255, a[i] * kr); a[i + 1] = Math.min(255, a[i + 1] * kg); a[i + 2] = Math.min(255, a[i + 2] * kb) }
  g.putImageData(id, 0, 0)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8
  t.userData = { slug, world: m }
  return (tintCache[key] = markShared(t))
}
const plainCache = {}
function plain(slug, m, rep) {
  const P = pbrTex[slug], key = slug + m + (rep || '')
  if (plainCache[key]) return plainCache[key]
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

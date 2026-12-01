// Graphics quality definitions, capability detection and settings validation.
// This is NOT a second settings system: G.setGfx() in game.js remains the single
// application point; this module only supplies data and safe values.

export const PRESET_KEYS = ['low', 'med', 'high', 'ultra']
export const GFX_KEYS = ['auto', ...PRESET_KEYS]
// Voice packs. 'original' = the Sarvam Hindi (Hinglish) clips in public/voice/hi.
export const VOICE_PACKS = ['original', 'original-en', 'heygen', 'off']
export const AA_MODES = ['auto', 'on', 'off']
// auto = free look (pointer lock, no button); right/drag = click-and-hold look.
export const MOUSE_MODES = ['auto', 'right', 'drag']
// Antialiasing is fixed when the WebGL context is created, so it is read ONCE at startup
// (restart required). 'auto' = on for High/Ultra, otherwise follow `autoDefault`.
// `query` is the optional ?aa=0|1 URL override used for measuring.
export function wantAntialias(saved, query, autoDefault = true) {
  if (query === '0' || query === '1') return query === '1'
  const mode = oneOf(saved && saved.antialias, AA_MODES, 'auto')
  if (mode === 'on') return true
  if (mode === 'off') return false
  const g = saved && saved.gfx
  return (g === 'high' || g === 'ultra') ? true : autoDefault
}
// Geometry variants. Low uses the smallest GLB, Medium the middle one, and
// High/Ultra share the highest-detail variant (same silhouette budget).
// Keeping three variants means Low really does draw fewer triangles, while a
// graphics change only swaps geometry in place — no level rebuild needed.
export const MODEL_TIERS = ['low', 'med', 'high']
export function modelTier(preset) {
  return preset === 'low' ? 'low' : preset === 'med' ? 'med' : 'high'
}

// HD texture pack flag (persisted in localStorage). Defaults to true when
// bundled textures are present; set to '0' on thin mobile APKs until downloaded.
const HD_TEX_KEY = 'tlwo_hd_tex_v1'
export function hasHdTexPack() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(HD_TEX_KEY) !== '0'
  } catch (e) {}
  return true
}
export function setHdTexPack(installed) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(HD_TEX_KEY, installed ? '1' : '0')
  } catch (e) {}
}
// Normal & roughness maps are only loaded when the HD pack is installed AND
// the active preset is High or Ultra.
export function wantHdPbrMaps(preset) {
  return (preset === 'high' || preset === 'ultra') && hasHdTexPack()
}

export const GFX_LABELS = ['Auto', 'Low', 'Medium', 'High', 'Ultra']

// Initial policy values. Calibrate against real Intel HD 620 measurements later.
export const PRESETS = {
  low:   { pixelRatio: 0.5, density: 0.4,  rain: 0.25, shadows: false, shadowSize: 512,  foliage: false, effects: 0.3, anisotropy: 2, viewDistance: 500, lightBudget: 2 },
  med:   { pixelRatio: 0.7, density: 0.65, rain: 0.55, shadows: false, shadowSize: 512,  foliage: true,  effects: 0.6, anisotropy: 4, viewDistance: 600, lightBudget: 4 },
  high:  { pixelRatio: 1.0, density: 1,    rain: 1,    shadows: true,  shadowSize: 1024, foliage: true,  effects: 1,   anisotropy: 8, viewDistance: 600, lightBudget: 8 },
  ultra: { pixelRatio: 1.0, density: 1.15, rain: 1,    shadows: true,  shadowSize: 2048, foliage: true,  effects: 1,   anisotropy: 8, viewDistance: 600, lightBudget: 12 }
}

// Settings classification required before any UI promises live changes.
export const SETTING_CLASS = {
  gfx: 'live', preset: 'live', auto: 'live',
  renderScale: 'live', shadows: 'live', shadowSize: 'live', rain: 'live',
  viewDistance: 'live', lightBudget: 'live',
  // foliage hides/shows live and is also applied to every newly built level.
  foliage: 'live',
  // density is read when a level is built, so only the next level picks it up.
  density: 'rebuild',
  // Fixed at renderer / Env construction.
  antialias: 'restart', powerPreference: 'restart', rainBufferSize: 'restart'
}

export function detectCapabilities(renderer) {
  const gl = renderer && renderer.getContext()
  if (!gl) return { webgl2: false, version: null, extensions: 0, maxTextureSize: 0, dpr: 1, rendererName: '', software: true }
  let rendererName = ''
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    if (ext) rendererName = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || ''
  } catch (e) {}
  return {
    webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
    version: gl.getParameter(gl.VERSION) || '',
    extensions: (gl.getSupportedExtensions() || []).length,
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0,
    dpr: (typeof window !== 'undefined' && window.devicePixelRatio) || 1,
    rendererName,
    software: /swiftshader|llvmpipe|softpipe|software/i.test(rendererName)
  }
}

// Capability-first recommendation. Renderer name is a hint, not absolute truth.
export function recommendPreset(caps) {
  if (!caps.webgl2 || caps.software || caps.maxTextureSize < 4096) return 'low'
  const name = caps.rendererName || ''
  // Mobile / tile-based GPUs: never hand these a "high" preset. They report
  // plenty of "cores" but share a tiny power/thermal budget.
  const mobile = /Adreno|Mali|PowerVR|Apple GPU|IMG|Tegra/i.test(name)
  const integrated = /HD Graphics|UHD Graphics|Iris|Radeon Graphics|Vega i?GPU|Apple M/i.test(name)
  const threads = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4
  // deviceMemory is absent on Safari/Firefox; treat unknown as a conservative 4 GB.
  const mem = (typeof navigator !== 'undefined' && navigator.deviceMemory) || 4
  const coarse = (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
  if (mobile || coarse) return (threads <= 4 || mem <= 4) ? 'low' : 'med'
  if (integrated || threads <= 4 || mem <= 4) return 'med'
  return 'high'
}

// A persisted value outside the accepted range is invalid, not "clamp to the
// edge" — use the documented default instead.
const clamp = (v, lo, hi, fallback) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= lo && n <= hi ? n : fallback
}
const oneOf = (v, list, fallback) => list.includes(v) ? v : fallback

// Validate persisted settings; unknown keys are dropped and bad values replaced.
export function validateSettings(raw, defaults) {
  const s = { ...defaults }
  if (!raw || typeof raw !== 'object') return s
  const ranges = {
    master: [0, 1], voice: [0, 1], amb: [0, 1], sfx: [0, 1], sens: [0.3, 2.5],
    fov: [60, 95], subsz: [0.8, 1.6], renderScale: [0.4, 1.5]
  }
  for (const k of Object.keys(defaults)) {
    if (!(k in raw)) continue
    const v = raw[k]
    if (k === 'gfx') s.gfx = oneOf(v, GFX_KEYS, defaults.gfx)
    // Unknown / retired packs (e.g. the removed 'bhojpuri') fall back to the Hindi original.
    else if (k === 'vpack') s.vpack = oneOf(v, VOICE_PACKS, defaults.vpack)
    else if (k === 'antialias') s.antialias = oneOf(v, AA_MODES, defaults.antialias)
    else if (k === 'mouselook') s.mouselook = oneOf(v, MOUSE_MODES, defaults.mouselook)
    else if (k === 'subs' || k === 'vlang' || k === 'nav' || k === 'keyaid' || k === 'playerChar' || k === 'preset') s[k] = typeof v === 'string' ? v : defaults[k]
    else if (ranges[k]) s[k] = clamp(v, ranges[k][0], ranges[k][1], defaults[k])
    else s[k] = typeof v === 'boolean' ? v : defaults[k]
  }
  return s
}

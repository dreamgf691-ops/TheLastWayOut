// Pure-module tests (bun tools/unit-check.mjs). No renderer, DOM or dependencies.
import * as THREE from 'three'
import * as adaptive from '../src/core/adaptive.js'
import { validateSettings, recommendPreset, PRESETS, SETTING_CLASS, VOICE_PACKS, wantAntialias } from '../src/core/quality.js'
import * as lights from '../src/core/lights.js'
import * as perf from '../src/core/perf.js'
import { markShared, disposeResource, disposeTree, isDisposed } from '../src/core/resources.js'

const results = []
const check = (name, ok, detail) => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`) }

// ---- adaptive controller -------------------------------------------------
{
  // feed `sec` seconds of frames at `ft` seconds each; returns the actions fired
  const feed = (st, buf, ft, sec) => {
    const acts = []
    for (let t = 0; t < sec; t += ft) { buf.push(ft); if (buf.length > 120) buf.shift(); const a = adaptive.tick(st, ft, buf); if (a) acts.push(a) }
    return acts
  }
  let st = adaptive.newState(), buf = []
  check('steady 60fps never lowers', feed(st, buf, 1 / 60, 60).length === 0 && st.step === 0)
  st = adaptive.newState(); buf = []
  const down = feed(st, buf, 0.05, 20)
  check('sustained 20fps lowers, one step per cooldown', down.every(a => a === 'down') && down.length >= 2 && down.length <= 3, `${down.length} steps in 20 s`)
  st = adaptive.newState(); buf = []
  feed(st, buf, 0.05, 60)
  check('step never exceeds MAX_STEP', st.step <= adaptive.MAX_STEP, `step ${st.step}`)
  // recovery is slower than lowering (hysteresis): needs 3 good windows after cooldown
  st = adaptive.newState(); st.step = 3; buf = []
  const up = feed(st, buf, 1 / 60, 30)
  check('recovery is conservative (one step, after cooldown)', up.length === 1 && up[0] === 'up' && st.step === 2, `actions ${JSON.stringify(up)}`)
  // oscillation guard: alternating good/bad windows must not flip every window
  st = adaptive.newState(); buf = []; let flips = 0, last = 0
  for (let w = 0; w < 40; w++) { const acts = feed(st, buf, w % 2 ? 1 / 60 : 0.05, 3.2); flips += acts.length; last = st.step }
  check('alternating load does not thrash', flips <= 8, `${flips} changes over 40 windows, ends at step ${last}`)
  check('a single hitch does not trigger', (() => { const s = adaptive.newState(), b = []; const a = feed(s, b, 1 / 60, 10); b.push(0.5); return a.length === 0 && s.step === 0 })())

  const P = PRESETS.high
  const user = { shadowSize: 2048, lightBudget: 6, renderScale: 0.9, viewDistance: 500 }
  const o0 = adaptive.overridesForStep(0, P, user), o4 = adaptive.overridesForStep(4, P, user)
  check('overrides preserve manual settings', o4.shadowSize === 2048 && o4.lightBudget === 6 && o4.viewDistance === 500)
  check('render scale multiplies user scale', Math.abs(o0.renderScale - 0.9) < 1e-9 && Math.abs(o4.renderScale - 0.45) < 1e-9, `${o0.renderScale} -> ${o4.renderScale}`)
  check('adaptive cuts shadows at step 4, not before', adaptive.overridesForStep(3, P, {}).shadows === true && o4.shadows === false)
  check('adaptive never re-enables what the user disabled', adaptive.overridesForStep(0, P, { shadows: false, foliage: false }).shadows === false && adaptive.overridesForStep(0, P, { foliage: false }).foliage === false)
}

// ---- settings validation / presets ----------------------------------------
{
  const defaults = { master: 0.8, gfx: 'med', renderScale: 1, fov: 70, subs: 'both', shake: false }
  check('invalid gfx falls back', validateSettings({ gfx: 'ultra-mega' }, defaults).gfx === 'med')
  check('valid gfx kept', validateSettings({ gfx: 'auto' }, defaults).gfx === 'auto')
  check('out-of-range number uses default (no edge clamp)', validateSettings({ fov: 500, renderScale: -3 }, defaults).fov === 70 && validateSettings({ renderScale: -3 }, defaults).renderScale === 1)
  check('NaN / wrong types rejected', validateSettings({ master: 'loud', shake: 'yes' }, defaults).master === 0.8 && validateSettings({ shake: 'yes' }, defaults).shake === false)
  const vd = { vpack: 'original', vlang: 'hi' }
  check('retired bhojpuri pack migrates to Hindi original', validateSettings({ vpack: 'bhojpuri' }, vd).vpack === 'original' && validateSettings({ vpack: 'bhojpuri-en' }, vd).vpack === 'original')
  check('valid voice packs kept', VOICE_PACKS.every(p => validateSettings({ vpack: p }, vd).vpack === p))
  check('garbage voice pack rejected', validateSettings({ vpack: 42 }, vd).vpack === 'original' && validateSettings({ vpack: '../x' }, vd).vpack === 'original')
  check('antialias: auto follows preset, explicit wins, query overrides', wantAntialias({ gfx: 'high' }, null, false) === true && wantAntialias({ gfx: 'low' }, null, false) === false && wantAntialias({ gfx: 'low', antialias: 'on' }, null, false) === true && wantAntialias({ gfx: 'high', antialias: 'off' }, null) === false && wantAntialias({ antialias: 'off' }, '1') === true && wantAntialias(null, '0') === false)
  check('bad antialias value falls back', validateSettings({ antialias: 'max' }, { antialias: 'auto' }).antialias === 'auto')
  check('unknown keys dropped', !('evil' in validateSettings({ evil: 1, __proto__: { x: 1 } }, defaults)))
  check('null / array input safe', validateSettings(null, defaults).gfx === 'med' && validateSettings([1, 2], defaults).gfx === 'med')
  check('software renderer recommends low', recommendPreset({ webgl2: true, software: true, maxTextureSize: 16384, rendererName: 'llvmpipe' }) === 'low')
  check('no WebGL2 recommends low', recommendPreset({ webgl2: false, maxTextureSize: 16384 }) === 'low')
  check('HD 620 recommends med', recommendPreset({ webgl2: true, software: false, maxTextureSize: 16384, rendererName: 'ANGLE (Intel, Mesa Intel(R) HD Graphics 620 (KBL GT2))' }) === 'med')
  check('every preset key has the same fields', ['low', 'med', 'high', 'ultra'].every(k => Object.keys(PRESETS[k]).join() === Object.keys(PRESETS.low).join()))
  check('every setting classified live/rebuild/restart/not-implemented', Object.values(SETTING_CLASS).every(v => ['live', 'rebuild', 'restart', 'not-implemented'].includes(v)))
}

// ---- light registry ---------------------------------------------------------
{
  lights.clear()
  const scene = new THREE.Group(), mk = (x, pr = 1, r = 30) => { const l = new THREE.PointLight(); l.position.set(x, 0, 0); scene.add(l); lights.track(l, { priority: pr, radius: r, owner: scene }); return l }
  const a = mk(1), b = mk(2), c = mk(3), far = mk(500), vip = mk(20, 5)
  lights.update({ x: 0, y: 0, z: 0 }, 2)
  const on = [a, b, c, far, vip].filter(l => l.visible).length
  check('budget caps active lights', on === 2, `${on} active`)
  check('priority wins over distance', vip.visible && a.visible && !b.visible)
  check('out-of-range light stays off even with budget', (lights.update({ x: 0, y: 0, z: 0 }, 99), !far.visible))
  lights.untrack(a); check('untrack removes', lights.count() === 4)
  scene.remove(b); lights.update({ x: 0, y: 0, z: 0 }, 99); check('detached lights are pruned', lights.count() === 3)
  lights.release(scene); check('release(owner) removes all owned', lights.count() === 0)
}

// ---- resource ownership -----------------------------------------------------
{
  let n = 0
  const mkRes = () => ({ dispose() { n++ } })
  const r = mkRes(); disposeResource(r); disposeResource(r)
  check('dispose is idempotent', n === 1 && isDisposed(r))
  const sh = markShared(mkRes()); disposeResource(sh)
  check('shared resource is never disposed', n === 1 && !isDisposed(sh))
  const geoOwn = new THREE.BoxGeometry(), geoShared = markShared(new THREE.BoxGeometry()), mat = new THREE.MeshBasicMaterial()
  let gOwn = 0, gSh = 0; geoOwn.dispose = () => gOwn++; geoShared.dispose = () => gSh++
  const root = new THREE.Group(); root.add(new THREE.Mesh(geoOwn, mat), new THREE.Mesh(geoShared, mat))
  disposeTree(root); disposeTree(root)
  check('disposeTree frees owned, keeps shared, twice is safe', gOwn === 1 && gSh === 0)
  const mArr = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()]; let md = 0; mArr.forEach(m => { m.dispose = () => md++ })
  const r2 = new THREE.Group(); r2.add(new THREE.Mesh(new THREE.BoxGeometry(), mArr)); disposeTree(r2)
  check('material arrays are disposed', md === 2)
}

// ---- frame-time monitor -------------------------------------------------------
{
  const buf = []
  check('rejects non-frames (0, negative, >5 s, NaN)', perf.pushFrame(buf, 0) === 0 && perf.pushFrame(buf, -1) === 0 && perf.pushFrame(buf, 6) === 0 && perf.pushFrame(buf, NaN) === 0 && buf.length === 0)
  for (let i = 0; i < 300; i++) perf.pushFrame(buf, 0.016)
  check('rolling buffer is bounded', buf.length === perf.MAX_SAMPLES)
  const b2 = []; for (let i = 1; i <= 100; i++) perf.pushFrame(b2, i / 1000)
  check('percentiles use wall-clock ms', Math.abs(perf.percentileMs(b2, 0.5) - 51) < 1.5 && Math.abs(perf.percentileMs(b2, 0.95) - 96) < 1.5, `p50 ${perf.percentileMs(b2, 0.5).toFixed(1)} p95 ${perf.percentileMs(b2, 0.95).toFixed(1)}`)
  check('empty buffer reports 0', perf.percentileMs([], 0.5) === 0)
  let f; for (let i = 0; i < 400; i++) f = perf.fpsEma(f, 1 / 40)
  check('fps EMA tracks real rate, not the 20fps sim cap', Math.abs(f - 40) < 0.5, `${f.toFixed(1)} fps`)
}

const failed = results.filter(r => !r.ok)
console.log(JSON.stringify({ total: results.length, failed: failed.length }))
process.exit(failed.length ? 1 : 0)

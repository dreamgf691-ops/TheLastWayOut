// Pure-module tests (bun tools/unit-check.js). No renderer, DOM or dependencies.
import * as THREE from 'three'
import * as adaptive from '../src/core/adaptive.js'
import { validateSettings, recommendPreset, PRESETS, SETTING_CLASS, VOICE_PACKS, wantAntialias } from '../src/core/quality.js'
import * as lights from '../src/core/lights.js'
import * as perf from '../src/core/perf.js'
import { markShared, disposeResource, disposeTree, isDisposed } from '../src/core/resources.js'
import { Walk } from '../src/world/walk.js'
import * as saves from '../src/core/savegame.js'
import { parseManifest, missingPacks, sha256Hex, digestMatches, verifyPack, ensurePacks } from '../src/core/assetpacks.js'
import { companionBrain } from '../src/core/companion-brain.js'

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

// ---- steering sign convention (push bike) -------------------------------
// Camera looks along (sin yaw, cos yaw) with rotation.y = yaw + PI, so on
// screen increasing yaw turns LEFT. A right input (axis.x = +1) must DECREASE
// yaw while pushing. Assert the convention and the corrected sign together.
{
  const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d }
  const forward = (yaw) => ({ x: Math.sin(yaw), z: Math.cos(yaw) }) // game.js:1174 / scooter.js:155
  const screenRight = (yaw) => ({ x: -Math.cos(yaw), z: Math.sin(yaw) }) // forward × up
  const f = forward(0), r = screenRight(0)
  check('yaw=0 forward is +Z and screen-right is -X', Math.abs(f.z - 1) < 1e-9 && Math.abs(r.x + 1) < 1e-9)
  // increasing yaw by a small step must rotate forward toward screen-LEFT (-r)
  const f2 = forward(0.05)
  const dot = f2.x * r.x + f2.z * r.z
  check('increasing yaw turns view LEFT', dot < 0, `forward·right = ${dot.toFixed(4)}`)
  // corrected push-steer: right input (+1) subtracts from yaw -> dy < 0
  const axRight = 1, dt = 0.016, rate = 1.5
  const yaw = 0 - axRight * dt * rate // game.js (fixed): p.yaw -= ax.x * dt * 1.5
  const dy = angDiff(0, yaw) // pushScooter: angDiff(sc.yaw, p.yaw)
  check('right input steers bike right while pushing', dy < 0, `dy = ${dy.toFixed(4)}`)
}

// ---- walk collider spatial hash (camp has 2700+ tree circles) -------------
{
  const w = new Walk()
  w.free = true
  // 2000 trunks on a regular grid; push a point near one and check it resolves
  // exactly like a brute-force scan, while visiting only a handful of circles.
  for (let i = 0; i < 50; i++) for (let j = 0; j < 40; j++) w.circle(i * 4, j * 4, 0.7)
  const p = { x: 4.1, z: 8.0 }
  w.resolve(p, 0.35)
  const d = Math.hypot(p.x - 4, p.z - 8)
  check('walk spatial hash pushes out of nearby trunk', d >= 1.049 && d < 1.2, `d=${d.toFixed(3)}`)
  check('walk spatial hash indexes all circles', w._grid.size > 0 && w._near(4, 8, 5).length < 60, `cells=${w._grid.size}, candidates=${w._near(4, 8, 5).length}`)
  // translate must invalidate the hash
  const before = w._near(4, 8, 5).length
  w.translate(10, 0)
  check('walk hash invalidated on translate', w._gridDirty && before > 0)
  // free-roam levels must not be clamped by their scenery bounds
  w.bound = { x0: -5, z0: -5, x1: 5, z1: 5 }
  const q = { x: 20, z: 20 }
  w.resolve(q, 0.35)
  check('free roam ignores bounds', q.x === 20 && q.z === 20)
}

// ---- static startup smoke guards ----------------------------------------
// These catch the two config regressions that pure-module tests previously
// missed: a CSP that blocks GLB textures, and missing screen/dialog markup.
{
  const fs = await import('node:fs')
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const csp = (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || ''
  const connect = (csp.match(/connect-src([^;]*)/) || [])[1] || ''
  check('CSP connect-src allows blob: (GLB textures)', /\bblob:/.test(connect), connect.trim())
  check('CSP connect-src allows data:', /\bdata:/.test(connect))
  check('CSP script-src has no unsafe-inline', !/script-src[^;]*'unsafe-inline'/.test(csp))
  check('CSP style-src has no unsafe-inline', !/style-src[^;]*'unsafe-inline'/.test(csp))
  // The production build must drop the loopback agent-bridge ws sources, and
  // must do it no matter how the source list is ordered or spaced. The old
  // exact-string replace silently missed a reordered list; test the real
  // transform against several spellings.
  const { stripLoopbackCsp, stripDevOnly } = await import('./csp-strip.js')
  /** @param {string} s */
  const wsLeft = (s) => /ws:\/\/[^\s;"]+/.test((s.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '')
  check('prod CSP strips both loopback ws sources', !wsLeft(stripLoopbackCsp(html)))
  check('prod CSP strip is order-independent', !wsLeft(stripLoopbackCsp(html.replace('ws://127.0.0.1:49375 ws://localhost:49375', 'ws://localhost:49375 ws://127.0.0.1:49375'))))
  check('prod CSP strip tolerates extra whitespace', !wsLeft(stripLoopbackCsp(html.replace('ws://127.0.0.1:49375 ws://localhost:49375', 'ws://127.0.0.1:49375   ws://localhost:49375'))))
  check('prod CSP strip keeps self/data/blob', /\bself\b/.test(stripDevOnly(html)) && /\bdata:/.test(stripDevOnly(html)) && /\bblob:/.test(stripDevOnly(html)))
  check('prod strip removes DEVONLY blocks', !/<!--DEVONLY-->/i.test(stripDevOnly(html)))
  // The explicit local-agent build (bun run live) keeps the dev UI/ws so the
  // in-game chat works, and stamps itself so the dist gate below can tell an
  // intentional dev build from a leaky release.
  const agentHtml = stripDevOnly(html, { keepDev: true })
  check('agent build keeps DEVONLY markup', /<!--DEVONLY-->/i.test(agentHtml))
  check('agent build keeps loopback ws', /ws:\/\/127\.0\.0\.1:49375/.test(agentHtml))
  check('agent build is stamped', /name="tlwo-agent-build"/.test(agentHtml))
  // Every screen the JS shows via showScreen() must exist in the document.
  const ids = ['charscreen', 'menu', 'models', 'chapters', 'settings', 'controls', 'pause', 'inventory', 'map', 'report', 'endcard', 'choice']
  const missing = ids.filter(id => !new RegExp(`id="${id}"`).test(html))
  check('all screens present in HTML', missing.length === 0, missing.join(',') || `${ids.length} screens`)
  const dialogs = (html.match(/role="dialog"/g) || []).length
  check('screens carry dialog roles', dialogs >= ids.length, `${dialogs} dialog roles`)
  // Touch buttons referenced by input.js must all exist.
  const touchIds = ['joy', 'look', 'dpad', 'b-bike', 'b-use', 'b-talk', 'b-phone', 'b-torch', 'b-map', 'b-bag', 'b-run', 'b-crouch', 'b-push', 'b-fire', 'b-camera', 'b-visor', 'b-skip', 'b-put', 'b-help', 'b-pad', 'b-pause']
  const missingTouch = touchIds.filter(id => !new RegExp(`id="${id}"`).test(html))
  check('all touch buttons present in HTML', missingTouch.length === 0, missingTouch.join(',') || `${touchIds.length} controls`)
  // The context buttons used to collapse to the left edge: a generic
  // `#touch-utils button{left:auto}` outranked the per-button left offsets.
  // Guard that the positioning rules now carry #touch (specificity 0,2,1).
  const css = fs.readFileSync(new URL('../src/ui/ww.css', import.meta.url), 'utf8')
  check('context grid rules outrank #touch-utils button', /#touch #b-camera\{left:calc\(30vw/.test(css))
  check('system row --s:44 outranks generic --s:56', /#touch #b-pause,body\.ww #touch #b-map[\s\S]*?\{--s:44/.test(css))
  check('context buttons no longer stack on the left edge', !/#b-camera\{bottom:calc\(6vh \+ 138/.test(css))
  // On narrow screens the compass must sit left of the top-right system row,
  // not centred underneath phone/help/pad.
  check('narrow-screen compass parked clear of system row', /body\.ww #compass\{left:calc\(140px/.test(css))
  check('compass breakpoint covers 915px phones', /@media \(max-width:1000px\)\{[\s\S]*?#compass\{left:calc\(140px/.test(css))
  // No body/caption text below the 11 px floor (decorative glyph markers in
  // ww.css are exempt; this checks the main stylesheet).
  const smallSizes = [...fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8').matchAll(/font-size:([0-9.]+)px/g)].map(m => +m[1]).filter(n => n < 11)
  check('no text below 11px in style.css', smallSizes.length === 0, smallSizes.length ? smallSizes.join(',') : 'ok')
  // Slope tilt must be projected onto the bike heading, with the uphill sign
  // corrected (positive pitch drops the nose in three.js).
  const scooter = fs.readFileSync(new URL('../src/world/scooter.js', import.meta.url), 'utf8')
  check('slope tilt is heading-projected', /const along = hx \* Math\.sin\(yaw\) \+ hz \* Math\.cos\(yaw\)/.test(scooter))
  check('slope pitch sign corrected', /const pitch = -Math\.atan2\(along/.test(scooter))
  check('place() resets interpolated transform', /interpolatedPosition\.copy\(c\.position\)/.test(scooter))
  // Procedural vehicles: rounded car shell (not a box stack), a cargo truck
  // built from the shared wheel helper, and real per-variant shape differences.
  const variety = fs.readFileSync(new URL('../src/world/variety.js', import.meta.url), 'utf8')
  check('rounded procedural car replaces box shell', /function proceduralCar/.test(variety) && /roundedBox\(g, W, 0\.62, L, 0\.22, body/.test(variety) && /const roundedBox =/.test(variety) && !/carModel\(col\)/.test(variety))
  check('cargo truck uses shared wheel helper', /function cargoTruck/.test(variety) && /wheel\(g, s \* 1\.1, 0\.52, z/.test(variety))
  check('wheel helper has rounded tyre shoulders', /TorusGeometry\(r \* 0\.88, w \* 0\.12/.test(variety))
  check('vehicle variants have distinct bodies', /variant === 'yellow'/.test(variety) && /variant === 'tempo'/.test(variety) && /variant === 'painted'/.test(variety) && /variant === 'road'/.test(variety) && /variant !== 'green'/.test(variety))
  // Escape handling: a single physical press must not navigate twice, and the
  // Android back button from the map must call the real closeMap().
  const mainJs = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')
  check('no dead __closeMap call in handleBack', !mainJs.includes('__closeMap'))
  check('map back-close uses closeMap()', /if \(mapOpen\) \{ closeMap\(\); return true \}/.test(mainJs))
  check('Escape keydown marks its keyup consumed', /if \(k === 'Escape'\) _escConsumed = true/.test(mainJs))
  check('Escape keyup honours _escConsumed guard', /if \(_escConsumed\) \{ _escConsumed = false; return \}/.test(mainJs))
  // Modal dialogs must move focus inside and trap Tab (aria-modal alone does not).
  check('dialogs focus + trap Tab', /function trapTab\(/.test(mainJs) && /setAttribute\('tabindex', '-1'\)/.test(mainJs) && /trapTab\(e, open\)/.test(mainJs))
  // The dev harness must be development-only (never emitted into a release build).
  check('dev harness is DEV-gated', /import\.meta\.env\.DEV && q\.has\('dev'\)/.test(mainJs))
  // Debug hooks and the agent bridge must also require the build-time flag, not
  // just a URL parameter: a release build must ignore ?dev=1/?devtoken=.
  check('debug hooks require a dev build', /const DEV_BUILD = import\.meta\.env\.DEV \|\| import\.meta\.env\.VITE_TLWO_AGENT === '1'/.test(mainJs) && /const DEV = DEV_BUILD &&/.test(mainJs))
  check('agent chat requires a dev build', /const agentEnabled = DEV_BUILD &&/.test(mainJs))
  // Physics must keep real-time speed when frames drop on weak presets.
  const game = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8')
  check('window.__G requires a dev build', /const devHooks = \(import\.meta\.env\.DEV \|\| import\.meta\.env\.VITE_TLWO_AGENT === '1'\)/.test(game) && /if \(devHooks\)/.test(game))
  check('physics stepHz set per preset', /PHYSICS\.stepHz = key === 'low' \? 40 : key === 'med' \? 50 : 60/.test(game))
  check('world.step uses preset stepHz', /world\.step\(1 \/ PHYSICS\.stepHz/.test(game))
  // After a production build, the shipped HTML itself must carry no loopback ws
  // source and no DEVONLY markup. Skipped (not failed) when dist/index.html is
  // absent, so this runs on a clean checkout without a build.
  const distHtml = (() => { try { return fs.readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8') } catch (e) { return null } })()
  if (distHtml === null) console.log('skip dist CSP check (no dist/index.html — run a build first)')
  else if (/name="tlwo-agent-build"/.test(distHtml)) console.log('skip dist CSP check (explicit VITE_TLWO_AGENT=1 dev build)')
  else {
    check('built dist CSP has no loopback ws', !wsLeft(distHtml))
    check('built dist has no DEVONLY markup', !/<!--DEVONLY-->/i.test(distHtml))
  }
}


// ---- story structure (pure module) ------------------------------------------
{
  const { CHAPTERS, LEVEL_OF, runSequence, nextChapterIndex } = await import('../src/story/chapters.js')
  check('story: 14 chapters', CHAPTERS.length === 14)
  check('story: one level per chapter', LEVEL_OF.length === CHAPTERS.length && CHAPTERS.every((c, i) => typeof LEVEL_OF[i] === 'string'))
  check('story: chapter ids unique', new Set(CHAPTERS.map(c => c.id)).size === CHAPTERS.length)
  check('story: branch C is reachable (c13c)', runSequence('C').includes('c13c'))
  check('story: ending A sequence', JSON.stringify(runSequence('A').slice(-2)) === JSON.stringify(['c12a', 'c13a']))
  check('story: ending B sequence', JSON.stringify(runSequence('B').slice(-3)) === JSON.stringify(['c12b', 'c13b', 'c14b']))
  check('story: endings do not leak across branches', !runSequence('A').some(id => id.endsWith('b')) && !runSequence('B').some(id => id.endsWith('a')))
  check('story: every run starts at c1 and covers the 8 common chapters', runSequence('A').slice(0, 8).join() === 'c1,c2,c5,c6,c7,c9,c10,c11')
  // nextChapterIndex must point at the chapter that actually runs next for each
  // branch, which is what pre-arms the streamed level.
  check('story: nextChapterIndex(A) after c12a is c13a', CHAPTERS[nextChapterIndex(8, 'A')].id === 'c13a')
  check('story: nextChapterIndex(B) after c11 skips to c12b', CHAPTERS[nextChapterIndex(7, 'B')].id === 'c12b')
  check('story: nextChapterIndex(C) after c11 goes to c13c', CHAPTERS[nextChapterIndex(7, 'C')].id === 'c13c')
  check('story: nextChapterIndex past the end is the list length', nextChapterIndex(CHAPTERS.length - 1, 'A') === CHAPTERS.length)
}

// ---- audio ducking ----------------------------------------------------------
{
  const { audio } = await import('../src/core/audio.js')
  // Ducking must never throw before the AudioContext exists, and must settle on
  // the right level. Dialogue calls duck(true) on start and duck(false) after.
  let threw = false
  try { audio.duck(false); audio.duck(true) } catch (e) { threw = true }
  check('audio: duck() is safe before init', !threw && audio._duck === 0.45)
  audio.duck(false); check('audio: duck(false) restores full level', audio._duck === 1)
}

// ---- chapter-boundary save ---------------------------------------------------
{
  const fs = await import('node:fs')
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: (k) => { m.delete(k) } } }
  const N = 14
  const G = { sparePlug: true, tankFull: false, hasTiffin: true, petrol: true, brand: true, hasPhone: true, hasKey: true, hasHelmet: true, helmetOnBike: true, hasSignal: false, money: 350, photos: 2, matches: 2, batteryOverride: 40, itemTaken: { key: true, phone: true, helmet: false }, horror: { rampV: 0.4 }, evil: 'x' }
  const snap = saves.snapshot(G, { branch: 'B', pref: 1, fire: { made: true, best: false, ring: true } }, 8, 1700000000000)
  check('save: snapshot keeps only known fields', !('evil' in snap.g) && !('horror' in snap.g) && snap.idx === 8 && snap.branch === 'B' && snap.pref === 1)
  const st = mem()
  check('save: write then read round-trips', saves.write(st, snap) && JSON.stringify(saves.read(st, N)) === JSON.stringify(saves.validate(snap, N)) && saves.read(st, N).g.money === 350)
  const live = { horror: { rampV: 0.1 } }
  saves.restore(live, saves.read(st, N))
  check('save: restore applies state and never lowers dread', live.money === 350 && live.helmetOnBike === true && live.horror.rampV === 0.4 && live.itemTaken.helmet === false)
  const bad = (raw) => saves.validate(raw, N)
  check('save: rejects wrong version / out-of-range chapter', bad({ ...snap, v: 99 }) === null && bad({ ...snap, idx: N }) === null && bad({ ...snap, idx: -1 }) === null && bad({ ...snap, idx: 1.5 }) === null)
  check('save: rejects unknown branch, accepts null', bad({ ...snap, branch: 'Z' }) === null && bad({ ...snap, branch: null }) !== null)
  const hostile = bad({ v: 1, idx: 3, branch: null, pref: 99, rampV: 7, g: { money: 'a lot', hasKey: 'yes', batteryOverride: Infinity, __proto__: { x: 1 }, itemTaken: 5 } })
  check('save: hostile fields are dropped, not trusted', hostile && hostile.pref === null && hostile.rampV === 0 && !('money' in hostile.g) && !('hasKey' in hostile.g) && !('batteryOverride' in hostile.g) && hostile.g.itemTaken.key === false)
  const junk = mem(); junk.setItem(saves.SAVE_KEY, '{not json')
  check('save: corrupt JSON reads as no save', saves.read(junk, N) === null && saves.read(mem(), N) === null)
  saves.clear(st)
  check('save: clear removes it', saves.read(st, N) === null)
  const throwing = { getItem() { throw new Error('denied') }, setItem() { throw new Error('quota') }, removeItem() { throw new Error('denied') } }
  check('save: storage failures never throw', saves.write(throwing, snap) === false && saves.read(throwing, N) === null && (saves.clear(throwing), true))
  // wiring guards (these read source text, so they only catch deletion, not behaviour)
  const story = fs.readFileSync(new URL('../src/story/story.js', import.meta.url), 'utf8')
  check('save: story writes a save after each chapter and clears it at the end', /saves\.write\(localStorage, saves\.snapshot\(G, s, j\)\)/.test(story) && /saves\.clear\(localStorage\)/.test(story) && /resume\.branch/.test(story))
  const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')
  check('save: menu has a Continue path that restores state', /startGame\(sv\.idx, sv\)/.test(mainSrc) && /saves\.restore\(G, save\)/.test(mainSrc) && /id="m-continue"/.test(fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8')))
}

// ---- Walk.sweep: continuous collision for fast movers ------------------------
{
  const fs = await import('node:fs')
  const RAD = 0.55
  const mk = () => { const w = new Walk(); w.free = true; w.box(-0.1, -20, 0.1, 20); return w }
  // the bug this fixes: resolve() alone lets a fast mover jump a thin wall in one frame
  const p0 = { x: -0.9, z: 0 }; const w0 = mk(); const jump = { x: p0.x + 28 / 30, z: 0 }; w0.resolve(jump, RAD)
  check('sweep: (control) resolve() alone is pushed out the FAR side of a thin wall', jump.x > 0.1, 'x=' + jump.x.toFixed(2))
  const w1 = mk(); const r1 = w1.sweep({ x: -2, z: 0 }, { x: 2, z: 0 }, RAD)
  check('sweep: stops on the near side of a thin wall at 28 m/s, 30 fps', r1.hit && r1.x < -0.1, 'x=' + r1.x.toFixed(2))
  check('sweep: stop point is in contact, not far short of the wall', r1.x > -0.1 - RAD - 0.4, 'x=' + r1.x.toFixed(2))
  const r2 = mk().sweep({ x: -8, z: 30 }, { x: 8, z: 30 }, RAD) // wall ends at z=20, so z=30 is clear
  check('sweep: a clear path is returned unchanged', !r2.hit && r2.x === 8 && r2.z === 30)
  const r3 = mk().sweep({ x: -2, z: 0 }, { x: -1.9, z: 0 }, RAD)
  check('sweep: tiny moves are left to resolve()', !r3.hit && r3.x === -1.9)
  const r4 = mk().sweep({ x: 0, z: 0 }, { x: 3, z: 0 }, RAD)
  check('sweep: starting inside an obstacle is not stalled', !r4.hit && r4.x === 3)
  const wc = new Walk(); wc.free = true; for (let z = -10; z <= 10; z += 0.5) wc.circle(0, z, 0.25)
  const r5 = wc.sweep({ x: -3, z: 0 }, { x: 3, z: 0 }, RAD)
  check('sweep: stops at a fence of thin circles too', r5.hit && r5.x < 0, 'x=' + r5.x.toFixed(2))
  // end to end: sweep then resolve (what rideBound does) never lets the bike cross, at any frame rate
  let leaks = 0, trials = 0
  for (const dt of [1 / 60, 1 / 30, 1 / 20]) for (const T of [0.2, 0.5, 1.2]) for (let off = 0; off < 1; off += 0.1) {
    const w = new Walk(); w.free = true; w.box(-T / 2, -20, T / 2, 20)
    const q = { x: -3 + off, z: 0 }; trials++
    for (let k = 0; k < 400 && q.x < 3; k++) {
      const prev = { x: q.x, z: q.z }; q.x += 28 * dt
      const sw = w.sweep(prev, q, RAD); if (sw.hit) { q.x = sw.x; q.z = sw.z }
      w.resolve(q, RAD)
      if (q.x > T / 2 + 0.01) { leaks++; break }
      if (q.x > -T / 2 - RAD + 0.02) break // in contact: stopped
    }
  }
  check('sweep: 0 crossings over ' + trials + ' approaches (3 frame rates x 3 wall thicknesses)', leaks === 0, 'leaks=' + leaks)
  const game = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8')
  check('sweep: rideBound uses it, and only for sub-4 m moves (teleports are not swept)', /walk\.sweep\(sc\._walkPrev/.test(game) && /Math\.hypot\(q\.x - prev\.x, q\.z - prev\.z\) < 4/.test(game) && /performance\.now\(\) - prev\.t < 100/.test(game) && /wp\.t = performance\.now\(\)/.test(game))
}

// Story: setTime(hours) calls annotated "H:MM AM/PM" must agree with the annotation
{
  const fs = await import('node:fs'); const path = await import('node:path')
  const dir = new URL('../src/story/', import.meta.url).pathname
  let bad = [], n = 0
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/setTime\(([\d.]+)[^\n]*?\/\/\s*(\d+):(\d\d)\s*(AM|PM)/g)) {
      n++; let h = +m[2] % 12 + (m[4] === 'PM' ? 12 : 0); const want = h + +m[3] / 60
      if (Math.abs(want - +m[1]) > 0.01) bad.push(f + ' ' + m[1] + ' vs ' + m[2] + ':' + m[3])
    }
  }
  check('story clock comments match setTime values', n >= 3 && bad.length === 0, n + ' annotated, bad: ' + bad.join(', '))
}

// Reality log: every card id has at least one reveal()/unlock() call site (static check only)
{
  const fs = await import('node:fs'); const path = await import('node:path')
  const { REALITY } = await import('../src/reality.js')
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') && e.name !== 'reality.js' ? [path.join(d, e.name)] : [])
  const calls = new Set()
  for (const f of walk(new URL('../src/', import.meta.url).pathname)) for (const m of fs.readFileSync(f, 'utf8').matchAll(/(?:reveal|unlock)\(([^)]*)\)/g)) for (const q of m[1].matchAll(/'(\w+)'/g)) calls.add(q[1])
  const missing = REALITY.filter((r) => !calls.has(r.id)).map((r) => r.id)
  check('every Reality card has an unlock call site', REALITY.length >= 21 && missing.length === 0, 'missing: ' + missing.join(', '))
}
// ---- asset packs (downloadable packaging) --------------------------------
{
  const sha = 'a'.repeat(64)
  const mf = parseManifest({ version: 2, packs: [{ name: 'voice-en', url: 'voice-en.zip', sha256: sha, bytes: 100 }, { name: 'bad', url: 'x', sha256: 'nope' }] })
  check('assetpacks: manifest parses and keeps valid entries', !!mf && mf.packs.length === 1 && mf.packs[0].name === 'voice-en', mf ? String(mf.packs.length) : 'null')
  check('assetpacks: manifest drops invalid sha256', !!mf && !mf.packs.some(p => p.name === 'bad'))
  check('assetpacks: empty / malformed manifest is inert (null)', parseManifest(null) === null && parseManifest({ packs: [] }) === null && parseManifest('x') === null)
  check('assetpacks: missingPacks subtracts installed', mf && missingPacks(mf, ['voice-en']).length === 0 && missingPacks(mf, []).length === 1)
  const d1 = await sha256Hex(new TextEncoder().encode('hello'))
  check('assetpacks: sha256Hex matches known vector', d1 === '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824', d1)
  check('assetpacks: digestMatches is case-insensitive', digestMatches('A'.repeat(64), 'a'.repeat(64)) && !digestMatches('a'.repeat(64), 'b'.repeat(64)))
  const good = { name: 'p', url: 'u', sha256: d1, bytes: 5 }
  check('assetpacks: verifyPack accepts a matching hash', (await verifyPack(good, new TextEncoder().encode('hello'))) === true)
  check('assetpacks: verifyPack rejects a wrong hash', (await verifyPack(good, new TextEncoder().encode('tampered'))) === false)

  // Orchestration: inert with no manifest; installs a verified pack; rejects a
  // corrupt download; skips already-installed packs.
  const inert = await ensurePacks({ fetchManifest: async () => null, installed: async () => new Set(), download: async () => new ArrayBuffer(0), store: async () => {} })
  check('assetpacks: ensurePacks is inert with no manifest', inert.active === false && inert.installed.length === 0)
  const bytes = new TextEncoder().encode('pack-bytes')
  const packSha = await sha256Hex(bytes)
  const man = { packs: [{ name: 'voice-en', url: 'voice-en.bin', sha256: packSha, bytes: bytes.length }] }
  /** @type {string[]} */
  const stored = []
  const okRun = await ensurePacks({ fetchManifest: async () => man, installed: async () => new Set(), download: async () => bytes.buffer.slice(0), store: async (n, b) => { stored.push(n) } })
  check('assetpacks: ensurePacks installs a verified pack', okRun.active && okRun.installed.includes('voice-en') && stored.includes('voice-en') && okRun.failed.length === 0)
  const skipRun = await ensurePacks({ fetchManifest: async () => man, installed: async () => new Set(['voice-en']), download: async () => bytes.buffer.slice(0), store: async () => {} })
  check('assetpacks: ensurePacks skips already-installed packs', skipRun.active && skipRun.installed.length === 0)
  const badRun = await ensurePacks({ fetchManifest: async () => man, installed: async () => new Set(), download: async () => new TextEncoder().encode('corrupt').buffer.slice(0), store: async () => {} })
  check('assetpacks: ensurePacks rejects a corrupt download', badRun.failed.includes('voice-en') && badRun.installed.length === 0)
}

// ---- companion brain (autonomous) ----------------------------------------
{
  /** @param {number} x @param {number} z */
  const mkPos = (x, z) => ({ x, y: 0, z, clone() { return mkPos(this.x, this.z) } })
  /** @type {any} */
  const c = { pos: mkPos(0, 0), yaw: 0, role: 'seer', speed: 0, path: [], _resting: false,
    /** @param {any} q */ pose(q) { c._pose = q }, P: { pose: 'stand', setPose: /** @param {any} q */ (q) => { c.P.pose = q } } }
  companionBrain.attach({ level: null }, c)
  check('brain: attach initializes needs + no resting', !!companionBrain.needs && companionBrain.goal === 'follow' && c._resting === false)

  // Seat finding only considers seat-like refs and respects range.
  companionBrain.G = /** @type {any} */ ({ level: { refs: { bench: { x: 3, y: 0.5, z: 0 }, tree: { x: -40, y: 0, z: 0 }, rock: { x: 100, z: 100 } } } })
  const seat = companionBrain._findSeat(c)
  check('brain: _findSeat picks a near seat, ignores far non-seats', !!seat && seat.x === 3 && seat.y === 0.5, seat ? `${seat.x},${seat.z}` : 'null')
  companionBrain.G = /** @type {any} */ ({ level: { refs: { rock: { x: 100, z: 100 } } } })
  check('brain: _findSeat returns null when nothing in range', companionBrain._findSeat(c) === null)

  // Utility monotonicity: tired + still makes rest attractive; crowding forces space.
  companionBrain.needs = { energy: .3, curiosity: .5, sociability: .6, alertness: .2 }
  const restU = companionBrain._util('rest', c, /** @type {any} */ ({ pos: mkPos(3, 0), vel: 0 }), 3, false, .1)
  const restUTired = companionBrain._util('rest', c, /** @type {any} */ ({ pos: mkPos(20, 0), vel: 0 }), 20, false, .1)
  check('brain: rest is attractive when tired+idle, gated when far', restU > 0 && restUTired < restU, `${restU.toFixed(2)} vs ${restUTired.toFixed(2)}`)
  const spaceU = companionBrain._util('give_space', c, /** @type {any} */ ({ pos: mkPos(.5, 0) }), .5, true, .2)
  check('brain: give_space is strong when crowded', spaceU > .8, spaceU.toFixed(2))

  // _followPoint stands BESIDE/behind the player, never on top of them.
  const pt = companionBrain._followPoint(c, /** @type {any} */ ({ pos: mkPos(10, 0), yaw: 0 }), 4, 1.4)
  check('brain: follow point is offset off the player', Math.hypot(pt.x - 10, pt.z) > 3 && Math.abs(pt.z) >= 1, `${pt.x.toFixed(1)},${pt.z.toFixed(1)}`)

  // Gate isolation: a scripted (non-follow) companion is never driven, and a
  // resting pose is dropped when the story takes over.
  c._resting = true
  /** @type {any} */ const beforeGoal = companionBrain.goal
  companionBrain.update(1 / 60, /** @type {any} */ ({ comp: c, player: { pos: mkPos(0, 0), yaw: 0, vel: 0 }, auto: false, speaking: false }), { value: 0 })
  const dropped = c._resting === false
  check('brain: update no-ops when c.mode !== follow', companionBrain.goal === beforeGoal && dropped)
}

const failed = results.filter(r => !r.ok)
console.log(JSON.stringify({ total: results.length, failed: failed.length }))
process.exit(failed.length ? 1 : 0)

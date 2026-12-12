import '@fontsource/inter/400.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/800.css'
import '@fontsource/noto-sans-devanagari/devanagari-400.css'
import '@fontsource/noto-sans-devanagari/devanagari-700.css'
import './style.css'
import { G } from './game.js'
import { assets } from './world/assets.js'
import * as THREE from 'three'
import { audio } from './core/audio.js'
import { input } from './core/input.js'
import { ui } from './core/ui.js'
import { tips } from './core/tips.js'
import { REALITY, getUnlocked } from './reality.js'
import { CHAPTERS, play, stopStory } from './story/story.js'
import * as saves from './core/savegame.js'
import { ensurePacks } from './core/assetpacks.js'
import { nav } from './core/nav.js'
import { phone } from './core/phone.js'
import { fire } from './core/fire.js'
import { fmtClock, isTyping } from './core/util.js'
import { GFX_KEYS, GFX_LABELS, detectCapabilities, recommendPreset, validateSettings, SETTING_CLASS, hasHdTexPack, setHdTexPack } from './core/quality.js'
import { resetPBRCache } from './world/pbr.js'
import { charPreview } from './core/charpreview.js'
import { icons, iconTag as icon } from './core/icons.js'
import { keyaid } from './core/keyaid.js'
import { controlGuide } from './core/controlguide.js'
import { mouseCtl } from './core/mouse.js'
import { modelViewer } from './core/modelviewer.js'
import { agentChat } from './core/agentchat.js'

const $ = (id) => document.getElementById(id)
const SKEY = 'tlwo_settings_v1'
// Touch devices start on a safe preset — a phone running full MSAA + 1.0 DPR
// + shadows + 900 rain drops cooks the battery and throttles to a crawl.
const TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches
// One class drives every mobile-specific piece of copy/layout. It is set before
// the first frame so a phone never flashes "WASD / press any key" hints.
if (typeof document !== 'undefined') document.documentElement.classList.toggle('touch', TOUCH)
const defaults = {
  master: 0.8, voice: 1, amb: 0.8, sfx: 1, sens: 1, mouselook: 'auto', subs: 'both', caps: true,
  gfx: TOUCH ? 'med' : 'high', antialias: TOUCH ? 'off' : 'auto', presetInAuto: TOUCH ? 'med' : 'high',
  renderScale: 1, shadows: '', shadowSize: '', foliage: '',
  viewDistance: '', lightBudget: '',
  shake: false, flash: false, vpack: 'heygen', vlang: 'hi', nav: TOUCH ? 'compass' : 'full', fov: 70, subsz: 1, playerChar: 'Nishan', keyaid: 'off', _mouseMigrated: false
}
const GFX_LABEL = GFX_LABELS
// Capability-first recommendation; renderer name is only a hint.
function detectGfx() {
  const caps = detectCapabilities(G.renderer)
  const key = recommendPreset(caps)
  const why = caps.software ? 'software renderer detected' : !caps.webgl2 ? 'WebGL2 unavailable'
    : `WebGL2 · ${caps.extensions} extensions · max texture ${caps.maxTextureSize} · DPR ${caps.dpr}`
  return { key, label: caps.rendererName || 'unknown renderer', note: `Recommended ${key.toUpperCase()} — ${why}.`, caps }
}
let S = validateSettings({ ...defaults, ...(() => { try { return JSON.parse(localStorage.getItem(SKEY) || '{}') } catch (e) { return {} } })() }, defaults)
// One-time migration: old saves had 'context' as the default, which kept the
// bottom key hints on screen. Players can still re-enable them in Settings.
if (S.keyaid === 'context' && !S._keyaidMigrated) { S.keyaid = 'off'; S._keyaidMigrated = true }
// Default mouse is free-look (pointer lock, no button). A one-time migration
// pulls old click-and-hold saves back to that default; afterwards the player's
// choice is respected.
if (!S._mouseMigrated) { S.mouselook = 'auto'; S._mouseMigrated = true }
let inGame = false, screenStack = [], pausedNow = false
const QS = new URLSearchParams(location.search)
// Build-time gate: Vite sets import.meta.env.DEV for the dev server, and
// VITE_TLWO_AGENT=1 opts a local `bun run live` build into dev tooling. A
// normal production build has neither, so ?dev/?devtoken cannot re-enable
// debug hooks or a shell-capable WebSocket in a shipped game.
const DEV_BUILD = import.meta.env.DEV || import.meta.env.VITE_TLWO_AGENT === '1'
// A single runtime opt-in for every debug/test hook within a dev build. Same
// condition game.js uses for __G. ?devtoken= is the documented way to connect
// the in-game agent chat to the local bridge, and the bridge's runtime/capture
// commands rely on these hooks — so treat it as dev too. Hooks that ship
// unconditionally are a cheat surface and a canvas grab; they must not exist
// in a normal build.
const DEV = DEV_BUILD && (QS.has('dev') || QS.has('devtoken'))

// ---------- screens ----------
const SCREENS = ['charscreen', 'menu', 'chapters', 'settings', 'controls', 'pause', 'report', 'endcard', 'map', 'inventory', 'models']
function showScreen(id) {
  if (id !== 'models' && modelViewer) modelViewer.hide()
  // The character preview owns a second WebGL context + two rigs. Sleep it
  // (free the rigs) whenever the char-select screen is not visible, and wake it
  // when it is — so the menu/game never carry that RAM/VRAM cost.
  if (charPreview && charPreview.sleep && id !== 'charscreen') charPreview.sleep()
  else if (charPreview && charPreview.wake && id === 'charscreen') charPreview.wake()
  // The phone is a full-screen DOM overlay: leaving it open made its handset
  // sit over the models gallery (and every other menu) in the bottom-right.
  if (phone && phone.open) phone.close()
  SCREENS.forEach(s => { const node = $(s); if (node) node.classList.toggle('hidden', s !== id) })
  // Move keyboard focus into the newly shown dialog so screen readers and Tab
  // start inside it (role="dialog" without focus handling strands the user).
  const shown = $(id)
  if (shown) {
    if (!shown.hasAttribute('tabindex')) shown.setAttribute('tabindex', '-1')
    try { shown.focus({ preventScroll: true }) } catch (e) {}
  }
  if (id === 'menu') refreshContinue()
  ui.show('hud', false) // keep the compass/HUD from bleeding through translucent screens
  screenStack.push(id)
  G._pausedDirty = true // render the frozen scene once, then idle until unpaused
}
function hideScreens() { SCREENS.forEach(s => { const n = $(s); if (n) n.classList.add('hidden') }); ui.show('hud', true); screenStack = []; G._pausedDirty = true; if (charPreview && charPreview.sleep) charPreview.sleep() }
let backTo = 'menu', charFromMenu = false
// Keep Tab focus inside an open dialog (role="dialog" aria-modal). Cycles
// forward/backward through the focusable descendants; if none, keeps focus on
// the container. Only wired when a screen is open (see the keydown handler).
/** @param {KeyboardEvent} e @param {HTMLElement} root */
function trapTab(e, root) {
  const sel = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
  /** @type {HTMLElement[]} */
  const items = /** @type {HTMLElement[]} */ ([...root.querySelectorAll(sel)]).filter((el) => el.offsetParent !== null || el === document.activeElement)
  if (!items.length) { e.preventDefault(); root.focus({ preventScroll: true }); return }
  const first = items[0], last = items[items.length - 1]
  const active = document.activeElement
  if (e.shiftKey && (active === first || active === root || !root.contains(active))) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && (active === last || !root.contains(active))) { e.preventDefault(); first.focus() }
}

// ---------- settings ----------
function updateGfxStatus() {
  const node = $('gfx-status'); if (!node) return
  const c = G.cfg
  const pending = (c.pendingRebuild || []).join(', ') || 'none'
  node.textContent = `active ${c.preset || c.gfx} · ${c.auto ? 'Auto step ' + (c.adaptiveStep || 0) : 'Manual'} · render scale ${(+c.renderScale || 1).toFixed(2)} · DPR ${G.renderer ? G.renderer.getPixelRatio().toFixed(2) : '-'} · pending rebuild ${pending} · antialiasing ${SETTING_CLASS.antialias} (restart)`
}
function applySettings() {
  S = validateSettings(S, defaults)
  audio.vol.master = +S.master; audio.vol.voice = +S.voice; audio.vol.amb = +S.amb; audio.vol.sfx = +S.sfx; audio.applyVolumes()
  input.sens = +S.sens; input.mouseMode = S.mouselook || 'auto'; if (input.mouseMode === 'auto') { if (input.enabled && !G.paused) input.lock() } else input.unlock(); document.body.classList.toggle('right-look', input.mouseMode === 'right'); document.body.classList.toggle('show-actionbar', input.mouseMode !== 'auto'); ui.subMode = S.subs; ui.caps = !!S.caps
  // Voice pack is the single source of truth. Default: the original Hindi (Hinglish)
  // clips. 'original-en' plays the English clips; 'heygen' is an optional Hindi pack.
  const qVoice = new URLSearchParams(location.search).get('voice')
  const pack = qVoice === 'heygen' ? 'heygen' : S.vpack
  const source = pack === 'heygen' ? 'heygen' : ''
  const lang = pack === 'off' ? 'off' : pack === 'original-en' ? 'en' : 'hi'
  ui.setVoicePack(source, lang)
  ui.playerChar = S.playerChar === 'Nishant' ? 'Nishant' : 'Nishan'
  document.querySelectorAll('.cs-card').forEach(c => c.classList.toggle('selected', c.dataset.char === ui.playerChar))
  if (charPreview.select) charPreview.select(ui.playerChar)
  if ($('cs-name')) $('cs-name').textContent = ui.playerChar.toUpperCase()
  if ($('cs-trait')) $('cs-trait').textContent = ui.playerChar === 'Nishant' ? 'observant · sees things first' : 'hears things first · questions the strange'
  if ($('menu-char-name')) $('menu-char-name').textContent = ui.playerChar
  nav.setMode(S.nav); G.cfg.fov = +S.fov; G.cfg.keyaid = S.keyaid; document.documentElement.style.setProperty('--subsz', S.subsz);
  G.cfg.reduceShake = !!S.shake; G.cfg.reduceFlash = !!S.flash; ui.reduceFlash = !!S.flash
  G.cfg.presetInAuto = ['low', 'med', 'high', 'ultra'].includes(S.presetInAuto) ? S.presetInAuto : 'med'
  if (S.gfx === 'auto' && G.resetAdaptive) G.resetAdaptive()
  const overrides = { renderScale: +S.renderScale }
  if (S.shadows !== '') overrides.shadows = S.shadows === 'on'
  if (S.shadowSize !== '') overrides.shadowSize = +S.shadowSize
  if (S.foliage !== '') overrides.foliage = S.foliage === 'on'
  if (S.viewDistance !== '') overrides.viewDistance = +S.viewDistance
  if (S.lightBudget !== '') overrides.lightBudget = +S.lightBudget
  G.cfg.overrides = { ...overrides } // adaptive quality layers its reductions on top of these
  if (G.renderer) G.setGfx(S.gfx, overrides); else G.cfg.gfx = S.gfx
  const gi = Math.max(0, GFX_KEYS.indexOf(S.gfx))
  const gf = $('s-gfx'); if (gf) gf.value = String(gi)
  const glab = $('s-gfx-label'); if (glab) glab.textContent = GFX_LABEL[gi]
  updateGfxStatus()
  localStorage.setItem(SKEY, JSON.stringify(S))
}
function bindSettings() {
  const map = { 's-master': 'master', 's-voice': 'voice', 's-amb': 'amb', 's-sfx': 'sfx', 's-sens': 'sens', 's-mouselook': 'mouselook', 's-subs': 'subs', 's-caps': 'caps', 's-shake': 'shake', 's-flash': 'flash', 's-vpack': 'vpack', 's-nav': 'nav', 's-fov': 'fov', 's-subsz': 'subsz', 's-keyaid': 'keyaid',
    's-preset-auto': 'presetInAuto', 's-render-scale': 'renderScale', 's-shadows': 'shadows', 's-shadow-size': 'shadowSize', 's-foliage': 'foliage', 's-view-distance': 'viewDistance', 's-antialias': 'antialias', 's-light-budget': 'lightBudget' }
  for (const [id, k] of Object.entries(map)) {
    const el = $(id); if (!el) continue
    if (el.type === 'checkbox') el.checked = !!S[k]; else el.value = S[k]
    el.addEventListener('input', () => { S[k] = el.type === 'checkbox' ? el.checked : (el.tagName === 'SELECT' ? el.value : +el.value); applySettings() })
  }
  const gf = $('s-gfx')
  if (gf) gf.addEventListener('input', () => { S.gfx = GFX_KEYS[+gf.value] || 'med'; applySettings() })
  const hdTex = $('s-hd-tex')
  if (hdTex) {
    hdTex.checked = hasHdTexPack()
    hdTex.addEventListener('input', () => { setHdTexPack(hdTex.checked); resetPBRCache() })
  }
  const reco = detectGfx()
  const hint = $('gfx-hint'); if (hint) hint.textContent = reco.note
  if ($('gfx-reco')) $('gfx-reco').onclick = () => {
    S.gfx = reco.key; S.presetInAuto = reco.key; S.renderScale = 1
    for (const k of ['shadows', 'shadowSize', 'foliage', 'viewDistance', 'lightBudget']) S[k] = ''
    applySettings(); ui.toast('Recommended graphics applied', 2)
  }
  addEventListener('tlwo-auto-gfx', (e) => { if (e.detail && e.detail.gfx) { S.gfx = e.detail.gfx; applySettings() } })
  addEventListener('tlwo-gfx-changed', updateGfxStatus)
}

// ---------- reality report ----------
function renderReport(head, onlyUnlocked = false) {
  const un = getUnlocked(), box = $('report-cards'); box.innerHTML = ''
  const typeName = { sci: 'SCIENCE · विज्ञान', myth: 'MYTH vs FACT · मिथक', unk: 'UNANSWERED · अनसुलझा', tip: 'REAL-LIFE TIP · सावधानी' }
  $('report-head').innerHTML = head || `<h2>ASLI SACH · THE REALITY REPORT</h2><p>Raat ki har awaaz, har saaya — jitna ho sake, uska asli kaaran. ${un.length} / ${REALITY.length} unlocked. Jo cheezein abhi bhi bina jawab ki hain, unhe hum jawab banakar nahi dikhate.</p>`
  for (const r of REALITY) {
    const open = un.includes(r.id)
    if (onlyUnlocked && !open) continue
    const c = document.createElement('div')
    // Unanswered cards must never look solved — the report deliberately does
    // not explain the village, the laugh, the samadhi or the drink.
    const unanswered = open && r.type === 'unk'
    c.className = 'card ' + r.type + (open ? '' : ' locked') + (unanswered ? ' unanswered' : '')
    if (unanswered && r.id === 'drink') c.classList.add('keystone')
    c.innerHTML = open
      ? `<div class="tag">${typeName[r.type]}</div><h4>${r.title}</h4><div class="saw">Aapne dekha: ${r.saw}</div><p>${r.hi}</p><p class="en">${r.en}</p>`
      : `<div class="tag">${typeName[r.type]}</div><h4>???</h4><div class="saw">Abhi tak nahi mila.</div>`
    box.appendChild(c)
  }
  const n = $('m-log-n'); if (n) n.textContent = `(${un.length}/${REALITY.length})`
}

// ---------- pause ----------
let _lastPauseAt = 0 // when the pause screen last opened (debounce the same Esc press)
let _escConsumed = false // keydown handled this physical Escape; ignore its keyup
function pauseGame() {
  if (!inGame || pausedNow || mapOpen) return
  pausedNow = true; G.paused = true; input.enabled = false; input.unlock(); if (audio.ctx) audio.ctx.suspend()
  backTo = 'pause'; renderPauseInfo(); showScreen('pause'); _lastPauseAt = performance.now()
}
function resumeGame() {
  if (!pausedNow) return
  pausedNow = false; hideScreens(); G.paused = false; input.enabled = true; if (audio.ctx) audio.ctx.resume(); input.lock()
}
// Leaving the tab / app must never leave the game running in the background:
// audio keeps playing and physics/story keep advancing while the player is away.
document.addEventListener('visibilitychange', () => { if (document.hidden) { _escConsumed = false; pauseGame() } })
addEventListener('blur', () => { _escConsumed = false; pauseGame() })
// Escape on the pause screen is handled together with the other menu letters
// below, so it can check which screen is actually visible (and yield to the
// map / inventory handlers) instead of firing on every paused state.

// ---------- map ----------
let mapOpen = false
function openMap() {
  if (!inGame || pausedNow || mapOpen || !G.level || input.locked === undefined) return
  mapOpen = true; pausedNow = true; G.paused = true; input.enabled = false; input.unlock(); if (audio.ctx) audio.ctx.suspend()
  document.body.classList.add('map-open'); backTo = 'pause'; showScreen('map'); $('map-title').textContent = 'Naksha · ' + nav.title()
  nav.fullK = 1; drawMap()
}
function drawMap() { nav.drawFull($('map-c')); $('map-obj').innerHTML = nav.fullInfo() }
function closeMap() {
  if (!mapOpen) return
  mapOpen = false; document.body.classList.remove('map-open'); pausedNow = false; hideScreens(); G.paused = false; input.enabled = true; if (audio.ctx) audio.ctx.resume(); input.lock()
}
addEventListener('keydown', e => {
  if (e.repeat || isTyping()) return
  // M is the map only while actually playing. On the pause screen the letter M
  // means "Main menu" — so leave that keydown for the menu handler below.
  if (e.code === 'KeyM') {
    if (mapOpen) { e.preventDefault(); e.stopImmediatePropagation(); closeMap() }
    else if (inGame && !pausedNow && !invOpen && G.level) { e.preventDefault(); e.stopImmediatePropagation(); openMap() }
  }
  else if (e.code === 'Escape' && mapOpen) { e.preventDefault(); e.stopImmediatePropagation(); closeMap() }
  else if (mapOpen && (e.code === 'Equal' || e.code === 'NumpadAdd')) { nav.fullK = Math.min(8, nav.fullK * 1.35); drawMap() }
  else if (mapOpen && (e.code === 'Minus' || e.code === 'NumpadSubtract')) { nav.fullK = Math.max(1, nav.fullK / 1.35); drawMap() }
}, true)
// Debug/test handle only — see the DEV gate above. Not a shipped API.
if (DEV) window.__openMap = openMap


// ---------- inventory (I) ----------
let invOpen = false, invFromPause = false
function invItems() {
  const bat = phone.battery(), have = (v) => v !== false && v !== undefined && v !== null
  const items = [
    { ic: icons.phone, n: 'Phone', ok: G.hasPhone !== false, ct: bat + '%', t: G.hasSignal ? 'Network hai · P kholo, F flashlight' : 'Network nahi · P kholo, F flashlight' },
    { ic: icons.key, n: 'Bike ki chabi', ok: G.hasKey !== false, t: 'B — bike par baitho / utro' },
    { ic: icons.helmet, n: 'Helmet', ok: G.hasHelmet !== false, t: 'Dono ke helmet' },
    { ic: icons.money, n: 'Paise', ok: (G.money || 0) > 0, ct: '₹' + (G.money || 0), t: 'Chacha ne diye the' },
    { ic: icons.matchbox, n: 'Matchbox', ok: (G.matches || 0) > 0, ct: G.matches || 0, t: (G.matches || 0) > 0 ? `${G.matches} teeli bachi hain` : 'Teeliyan geeli / khatam' },
    { ic: icons.lighter, n: 'Lighter', ok: false, t: 'Nahi hai. Mummy ne ghar se hata diya tha' },
    { ic: icons.wood, n: 'Sookhi lakdi', ok: fire.count > 0, ct: fire.count, t: 'E — uthao · T — aag banao (3) · pit par E (2)', hot: fire.count >= 3 },
    { ic: icons.sparkPlug, n: 'Spare spark plug', ok: !!G.sparePlug, t: 'Chacha ke toolbox se · chingari ke liye' },
    { ic: icons.petrol, n: 'Petrol (dhakkan)', ok: !!G.petrol, t: 'Aag bhadkane ke liye, thoda sa' },
    { ic: icons.torch, n: 'Jalti lakdi (mashaal)', ok: !!G.brand, t: 'Garam rehti hai, aage ki taraf nahi jhukti' },
    { ic: icons.tiffin, n: 'Biscuit ka tiffin', ok: !!G.hasTiffin, t: 'Mummy ne diya' },
    { ic: icons.camera, n: 'Photos', ok: (G.photos || 0) > 0, ct: G.photos || 0, t: 'Camp ki yaadein' }
  ]
  return items
}
function invTip() {
  const L = G.level, tips = []
  if (fire.count >= 3) tips.push('Tumhare paas 3+ sookhi lakdi hai: <kbd>T</kbd> dabao aur aag banao (khule mein baarish se bujh jaati hai, shelter mein tikti hai).')
  else if (fire.count > 0) tips.push('Aag ke liye 3 sookhi lakdi chahiye. Patte-lakdi jungle mein raaste ke kinare milti hai (<kbd>E</kbd>).')
  if (G.hasPhone === false) tips.push('Phone abhi mez par rah gaya hai.')
  if (G.hasKey === false) tips.push('Bike ki chabi deewar ke hook par rah gayi hai.')
  if (G.hasHelmet === false) tips.push('Helmet abhi rack par hai — B se bike par baithne se pehle utha lo.')
  if (!tips.length) tips.push('Sab kuch saath hai. <kbd>I</kbd> dobara dabao band karne ke liye.')
  return tips.join('<br>')
}
function renderInventory() {
  const box = $('inv-grid'); box.innerHTML = ''
  for (const it of invItems()) {
    const c = document.createElement('div'); c.className = 'inv-card' + (it.ok ? '' : ' off') + (it.hot ? ' hot' : '')
    c.innerHTML = `${icon(it.ic)}${it.ct !== undefined && it.ok ? `<div class="ct">${it.ct}</div>` : ''}<h4>${it.n}</h4><div class="have">${it.ok ? '✓ LE KE HAI · TAKEN' : '— NAHI · NOT TAKEN'}</div><small>${it.t}</small>`
    box.appendChild(c)
  }
  $('inv-tip').innerHTML = invTip()
}
function openInventory(fromPause = false) {
  if (!inGame || invOpen || mapOpen) return
  invFromPause = fromPause
  if (!pausedNow) { pausedNow = true; G.paused = true; input.enabled = false; input.unlock(); if (audio.ctx) audio.ctx.suspend() }
  invOpen = true; renderInventory(); backTo = 'pause'; showScreen('inventory')
}
function closeInventory() {
  if (!invOpen) return
  invOpen = false
  if (invFromPause) { renderPauseInfo(); showScreen('pause'); return }
  pausedNow = false; hideScreens(); G.paused = false; input.enabled = true; if (audio.ctx) audio.ctx.resume(); input.lock()
}
function renderPauseInfo() {
  const el = $('pause-info'); if (!el) return
  const ok = (v) => (v === false ? '✗' : '✓')
  const mini = (src, val) => `<span class="pi-item">${icon(src)}<span>${val}</span></span>`
  el.innerHTML = `<b>${fmtClock(G.time)}</b> · ${G.level ? G.level.name : ''}<br>`
    + mini(icons.phone, ok(G.hasPhone))
    + mini(icons.key, ok(G.hasKey))
    + mini(icons.helmet, ok(G.hasHelmet))
    + mini(icons.wood, fire.count)
    + mini(icons.matchbox, G.matches || 0)
    + mini(icons.camera, G.photos || 0)
}
// ---------- back navigation (Escape / Android hardware back) ----------
// The Android back button never produces a keydown, so it must be routed
// through the same screen stack logic as Escape — otherwise it falls through
// to Capacitor's default, which exits the app from any screen.
function handleBack() {
  const vis = (id2) => { const el = $(id2); return !!el && !el.classList.contains('hidden') }
  if (invOpen) { closeInventory(); return true }
  if (mapOpen) { closeMap(); return true }
  if (vis('pause')) { resumeGame(); return true }
  if (vis('models')) { modelViewer.hide(); backTo = 'menu'; showScreen('menu'); return true }
  if (vis('charscreen')) { if (charFromMenu) { hitBack('cs-back'); return true } return true }
  if (vis('endcard')) { hitBack('e-menu'); return true }
  if (['settings', 'controls', 'chapters', 'report'].some(vis)) {
    const b = document.querySelector('.screen:not(.hidden) .back, #r-close:not(.hidden)')
    if (b) { b.click(); return true }
  }
  if (vis('menu')) return true // already at the root; do not exit on back
  if (inGame) { pauseGame(); return true }
  return true // swallow: never let the OS exit the app via a screen back
}
function hitBack(id) { const el = $(id); if (el && !el.classList.contains('hidden')) el.click() }
// Capacitor fires a backButton event on Android. Registering this listener
// disables the default OS exit behaviour.
//
// Two layers, because a single async import can fail silently in a packaged
// APK (bundler turns the plugin into a chunk that may not load, or the promise
// rejects) — and then Android's hardware back falls through to Capacitor's
// default and CLOSES THE WHOLE GAME, which is the reported bug.
//
//  1. Plugin path: consume the event with a real listener and never let it exit.
//  2. WebView fallback: a dummy history entry per in-game state means the
//     hardware back arrives as a `popstate` we can intercept. When it needs to
//     go "back" a screen we push the entry again so the app never empties the
//     history and exits.
let _backGuardPushed = false
function pushBackGuard() {
  if (_backGuardPushed) return
  try { history.pushState({ tlwo: 1 }, ''); _backGuardPushed = true } catch (e) {}
}
addEventListener('popstate', () => {
  // A hardware/toolbar back arrived. Handle it in-app, then re-arm the guard so
  // the NEXT back press is intercepted too instead of closing the app.
  _backGuardPushed = false
  try { handleBack() } catch (e) {}
  pushBackGuard()
})
try {
  // Keep one spare history entry for the lifetime of the game.
  pushBackGuard()
  import('@capacitor/app').then(({ App }) => {
    if (App && App.addListener) {
      App.addListener('backButton', () => {
        // Always handled in-app. If nothing consumed it, the guard above keeps
        // the app from exiting; re-arm it and swallow the press.
        handleBack(); pushBackGuard()
      })
      // When the app is backgrounded and the WebView is torn down, Android can
      // reset history; re-arm on resume.
      if (App.addListener) App.addListener('resume', () => { _backGuardPushed = false; pushBackGuard() })
    }
  }).catch(() => {})
} catch (e) {}

// ---------- keyboard shortcuts for every menu: the highlighted letter ----------
addEventListener('keydown', e => {
  // Never turn typing into game/menu shortcuts.
  if (isTyping()) return
  // classic Escape quirk: while pointer-locked, the browser consumes the Escape
  // keydown to release the lock, so JS often never sees it. The
  // pointerlockchange handler (input.js) pauses on that release. For RESUME the
  // player is no longer locked, so we also honour Escape on keyup below — that
  // event IS delivered — which makes "Esc — resume" actually work.
  // Ctrl/Cmd+V — screenshot (V on its own is the helmet visor)
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyV') {
    e.preventDefault(); e.stopImmediatePropagation()
    try {
      const data = G.canvas && G.canvas.toDataURL('image/png')
      if (data) {
        const a = document.createElement('a'); a.href = data
        a.download = 'tlwo-' + Date.now() + '.png'
        document.body.appendChild(a); a.click(); a.remove()
        ui.toast('Screenshot saved [ic:camera]', 1.8)
      }
    } catch (err) { ui.toast('Screenshot failed', 2) }
    return
  }
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
  // Focus trap: while any modal screen is open, Tab cycles within it instead of
  // escaping to the page behind the dialog. aria-modal alone does not trap focus.
  if (e.code === 'Tab') {
    const open = SCREENS.map(s => $(s)).find(n => n && !n.classList.contains('hidden'))
    if (open) trapTab(e, open)
    return
  }
  const vis = (id) => { const el = $(id); return !!el && !el.classList.contains('hidden') }
  const k = e.code.startsWith('Key') ? e.code.slice(3) : e.code
  const hit = (id) => { const el = $(id); if (el && !el.classList.contains('hidden')) { e.preventDefault(); e.stopImmediatePropagation(); el.click(); return true } return false }
  // Escape resumes from the pause screen — but only when no modal sits over it.
  // The map owns Escape while open, and the inventory owns it while open.
  if (k === 'Escape' || k === 'Backspace') {
    e.preventDefault(); e.stopImmediatePropagation()
    if (k === 'Escape') _escConsumed = true // this physical press is handled; its keyup must not act again
    handleBack(); return
  }
  if (k === 'I' && inGame) {
    e.preventDefault(); e.stopImmediatePropagation()
    if (invOpen) closeInventory(); else if (vis('pause')) openInventory(true); else if (!pausedNow) openInventory(false)
    return
  }
  if (vis('charscreen')) {
    if (k === 'Enter' || k === 'Space') { hit('cs-next'); return }
    if (k === 'ArrowLeft' || k === 'KeyA') { hit('cs-nishan'); return }
    if (k === 'ArrowRight' || k === 'KeyD') { hit('cs-nishant'); return }
    if (k === 'Escape' && charFromMenu) { hit('cs-back'); return }
    return
  }
  if (vis('menu')) { const m = { U: 'm-continue', N: 'm-start', C: 'm-chapters', R: 'm-log', S: 'm-settings', K: 'm-controls', Q: 'm-quit', V: 'm-char', M: 'm-models' }; if (m[k]) hit(m[k]); return }
  if (vis('models')) { if (k === 'Escape' || k === 'M') { modelViewer.hide(); backTo = 'menu'; showScreen('menu') } else if (k === 'ArrowRight') modelViewer.next(); else if (k === 'ArrowLeft') modelViewer.prev(); return }
  if (vis('pause')) { const m = { R: 'p-resume', S: 'p-settings', C: 'p-controls', M: 'p-menu', Q: 'p-quit' }; if (m[k]) hit(m[k]); return }
  if (vis('endcard')) { const m = { R: 'e-report', M: 'e-menu' }; if (m[k]) hit(m[k]); return }
  if (invOpen && (k === 'Escape' || k === 'B')) { e.preventDefault(); e.stopImmediatePropagation(); closeInventory(); return }
  if (['settings', 'controls', 'chapters', 'report'].some(vis) && (k === 'Escape' || k === 'B' || k === 'Backspace')) { const b = document.querySelector('.screen:not(.hidden) .back, #r-close:not(.hidden)'); if (b) { e.preventDefault(); e.stopImmediatePropagation(); b.click() } }
}, true)
// Escape on keyup: the reliable path to RESUME. While pointer-locked the browser
// swallows the Escape keydown (it releases the lock instead), so a paused player
// pressing Esc again could not resume. keyup is always delivered once unlocked,
// so route it through handleBack() too. A _escConsumed flag (set by the
// keydown handler) prevents double-firing when the keydown WAS delivered.
addEventListener('keyup', (/** @type {KeyboardEvent} */ e) => {
  if (isTyping()) return
  if (e.code !== 'Escape') return
  // A keydown for this physical press already ran handleBack(); acting again
  // here would skip a screen (e.g. Settings -> pause -> straight into gameplay).
  // The keydown is also swallowed while pointer-locked, so this flag is the
  // reliable signal: only handle the keyup when keydown was NOT delivered.
  if (_escConsumed) { _escConsumed = false; return }
  // The SAME physical press that opened the pause screen (via pointer-lock
  // release on keydown) must not instantly resume on its keyup. Ignore Escape
  // within 350 ms of the pause opening; only a later, deliberate press resumes.
  if (performance.now() - _lastPauseAt < 350) return
  /** @param {string} id */
  const vis = (id) => { const el = $(id); return !!el && !el.classList.contains('hidden') }
  // Only act when a modal/pause screen is actually up — during gameplay the
  // paused state comes from pointer-lock release, not from this key.
  if (vis('pause') || vis('settings') || vis('controls') || vis('chapters') || vis('report') || vis('models') || vis('charscreen') || vis('endcard')) {
    e.preventDefault(); e.stopImmediatePropagation(); handleBack()
  }
}, true)

// ---------- game start ----------
// Continue button: shown only when a valid chapter-boundary save exists.
function refreshContinue() {
  const b = $('m-continue'); if (!b) return
  const sv = saves.read(localStorage, CHAPTERS.length)
  b.classList.toggle('hidden', !sv)
  if (sv) b.firstElementChild.textContent = 'Continue · ' + String((CHAPTERS[sv.idx] || {}).title || '').split(' — ')[0]
}
async function startGame(chIdx = 0, save = null) {
  audio.init(); applySettings()
  // Per the definitive script: a NEW GAME starts with nothing — the phone, key
  // and helmets are picked up during Chapter 1. Chapter-select starts equipped.
  const skipHome = new URLSearchParams(location.search).has('ride')
  G.hasPhone = chIdx !== 0 || skipHome; G.hasKey = G.hasPhone; G.hasHelmet = G.hasPhone
  G._itemStaged = chIdx !== 0 || skipHome
  G.itemTaken = { key: G.hasKey, phone: G.hasPhone, helmet: G.hasHelmet }
  // Chapter-select starts after Chapter 1, so carry its setup state too —
  // otherwise later chapters see zero money and no spare plug/tank.
  if (chIdx !== 0 || skipHome) {
    G.sparePlug = true; G.tankFull = true; G.money = 500; G.hasTiffin = true
    G.petrol = true; G.brand = true; G.batteryOverride = 74 // matches Chapter 1's opening caption
  }
  if (save) saves.restore(G, save) // Continue: the saved state replaces the chapter-select defaults
  G.helmetOnBike = !!(save && save.g.helmetOnBike)
  G.torchOn = false
  hideScreens(); inGame = true; pausedNow = false; G.paused = false
  ui.fadeInstant(1)
  input.enabled = false
  if (!G.running) G.start()
  try {
    const res = await play(chIdx, { onEnd: showEnd, resume: save })
  } catch (e) {
    if (e !== 'abort') {
      console.error(e)
      ui.toast('कहानी लोड नहीं हो सकी · Story could not load', 6)
      setTimeout(() => { if (inGame) toMenu() }, 2500)
    }
  }
}
function toMenu() {
  phone.close(); invOpen = false
  $('loading').classList.add('hidden'); G.loadingVisible = false
  mapOpen = false; document.body.classList.remove('map-open'); stopStory(); inGame = false; pausedNow = false; G.paused = true; input.enabled = false; input.unlock()
  ui.show('hud', false); ui.fadeInstant(1); if (audio.ctx) { audio.ctx.resume(); audio.st.engine = 0 }
  renderReport(null); backTo = 'menu'; showScreen('menu'); $('m-quit').classList.toggle('hidden', !window.electronAPI)
}
function showEnd(title, sub) {
  inGame = false; G.paused = true; input.enabled = false; input.unlock()
  $('loading').classList.add('hidden'); G.loadingVisible = false
  $('end-title').textContent = title; $('end-sub').textContent = sub; ui.fadeInstant(1); showScreen('endcard')
}

// ---------- wiring ----------
function wire() {
  // character-select screen
  document.querySelectorAll('.cs-card').forEach(card => {
    card.onclick = () => { S.playerChar = card.dataset.char; applySettings(); audio.click && audio.click() }
  })
  $('cs-next').onclick = () => { audio.init(); audio.click && audio.click(); charFromMenu = false; $('cs-back').classList.add('hidden'); showScreen('menu') }
  const toChars = () => { charFromMenu = true; backTo = 'menu'; $('cs-back').classList.remove('hidden'); showScreen('charscreen') }
  $('m-char').onclick = toChars
  $('m-char-btn').onclick = toChars
  $('cs-back').onclick = () => { audio.click && audio.click(); showScreen('menu') }
  $('m-start').onclick = () => startGame(0)
  $('m-continue').onclick = () => { const sv = saves.read(localStorage, CHAPTERS.length); if (sv) startGame(sv.idx, sv) }
  $('m-chapters').onclick = () => { const L = $('chapter-list'); L.innerHTML = ''; CHAPTERS.forEach((c, i) => { const b = document.createElement('button'); b.textContent = `${i + 1}.  ${c.title}`; b.onclick = () => startGame(i); L.appendChild(b) }); showScreen('chapters') }
  $('m-log').onclick = () => { renderReport(null); backTo = 'menu'; showScreen('report') }
  $('m-settings').onclick = () => { backTo = 'menu'; showScreen('settings') }
  $('m-controls').onclick = () => { backTo = 'menu'; showScreen('controls') }
  const mmBtn = $('m-models')
  if (mmBtn) mmBtn.onclick = () => {
    backTo = 'menu'; showScreen('models')
    const cv = $('models-canvas'); if (!cv) return // gallery stripped from this build
    modelViewer.init(cv, $('model-list'), $('model-info'), $('model-quality'), $('model-tier-label'), $('model-tris'))
    if (DEV) window.__mv = modelViewer
    modelViewer.show()
  }
  // The model gallery is a developer tool; hide its entry in production builds.
  // import.meta.env.DEV is replaced at build time (and the markup is stripped).
  if (!import.meta.env.DEV && mmBtn) mmBtn.classList.add('hidden')
  // The gallery controls only exist when the (dev-only) #models screen is present.
  const mp = $('model-prev'), mn = $('model-next'), mb = $('model-back')
  if (mp) mp.onclick = () => modelViewer.prev()
  if (mn) mn.onclick = () => modelViewer.next()
  if (mb) mb.onclick = () => { modelViewer.hide(); backTo = 'menu'; showScreen('menu') }
  $('m-quit').onclick = () => window.electronAPI && window.electronAPI.quit()
  document.querySelectorAll('.back').forEach(b => b.onclick = () => showScreen(backTo))
  $('p-resume').onclick = resumeGame
  $('map-close').onclick = closeMap
  $('map-zi').onclick = () => { nav.fullK = Math.min(8, nav.fullK * 1.35); drawMap() }
  $('map-zo').onclick = () => { nav.fullK = Math.max(1, nav.fullK / 1.35); drawMap() }
  $('map-c').addEventListener('wheel', e => { e.preventDefault(); nav.fullK = e.deltaY < 0 ? Math.min(8, nav.fullK * 1.2) : Math.max(1, nav.fullK / 1.2); drawMap() }, { passive: false })
  const tb = (id, fn) => { const b = $(id); if (b) b.addEventListener('touchstart', e => { fn(); e.preventDefault() }, { passive: false }) }
  tb('b-map', () => (mapOpen ? closeMap() : openMap())); tb('b-help', () => nav.help())
  $('p-settings').onclick = () => { backTo = 'pause'; showScreen('settings') }
  $('p-controls').onclick = () => { backTo = 'pause'; showScreen('controls') }
  $('p-menu').onclick = toMenu
  $('p-inv').onclick = () => openInventory(true)
  $('inv-close').onclick = closeInventory
  $('p-quit').onclick = () => window.electronAPI && window.electronAPI.quit()
  $('p-quit').classList.toggle('hidden', !window.electronAPI)
  $('r-close').onclick = () => { if (backTo === 'end') showScreen('endcard'); else showScreen('menu') }
  $('e-report').onclick = () => { renderReport(null); backTo = 'end'; showScreen('report') }
  $('e-menu').onclick = toMenu
  // first user gesture unlocks audio
  addEventListener('pointerdown', () => audio.init(), { once: true })
  addEventListener('keydown', () => audio.init(), { once: true })
}

// ---------- boot ----------
try {
  G.init($('c')); ui.init(); input.init($('c'), { onPause: pauseGame, onPhone: () => phone.toggle(), onBag: () => openInventory(false), G }); keyaid.init(); controlGuide.init(); mouseCtl.init(); bindSettings(); applySettings(); wire(); tips.init()
  // The agent bridge exposes shell/file tools. Only initialise the in-game chat
  // when explicitly enabled (?dev=1, a valid ?devtoken=, or a stored opt-in), so
  // a normal build never connects to the local WebSocket. The token is required
  // by the bridge itself; passing it here also enables the chat UI.
  const agentEnabled = DEV_BUILD && (QS.has('dev') || QS.has('devtoken') ||
    (() => { try { return localStorage.getItem('tlwo_agent_enabled') === '1' } catch (e) { return false } })())
  if (agentEnabled) agentChat.init()
  else { const a = $('agent-toggle'); if (a) a.classList.add('hidden') }
  charPreview.init($('char-preview'))
  if (DEV) window.__charPreview = charPreview
  // Downloadable-pack bootstrap. Inert unless public/packs.json exists (it does
  // not ship today), so this is a no-op in the current build. When packs are
  // introduced, missing ones are fetched + SHA-256 verified into app-private
  // storage before the level that needs them loads. Never blocks startup: it
  // runs after init and failures are only logged.
  ensurePacks({
    fetchManifest: async () => { try { const r = await fetch('./packs.json'); return r.ok ? await r.json() : null } catch (e) { return null } },
    installed: async () => new Set(),
    download: async (url) => { const r = await fetch('./' + url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer() },
    store: async (name, buf) => { const w = /** @type {any} */ (window); w.__packStore = w.__packStore || new Map(); w.__packStore.set(name, buf) }
  }).catch(() => {})
  // Live-test hooks: only with ?dev=1. They expose internal state and a canvas
  // grab, which should not be a shipped API surface.
  if (DEV) {
    // Lets the in-game chat verify that typing never feeds input.
    window.__inputState = () => ({ keys: { ...input.keys }, pressed: [...input.pressed], typing: isTyping() })
    // Inspect every live actor's hand/head height — proves whether retargeting
    // kept limbs at the body instead of tearing them apart.
    window.__actorPose = () => (G.actors || []).map(a => {
      const get = (bone) => {
        if (!a.P) return null
        const h = bone === 'head' ? a.P.head : (bone === 'lh' ? a.P.arms?.[0] : a.P.arms?.[1])
        if (!h) return null
        const v = new THREE.Vector3(); h.getWorldPosition(v)
        return v.toArray().map(n => +n.toFixed(2))
      }
      return { key: a.key, head: get('head'), lh: get('lh'), rh: get('rh'), pose: a.P?.pose }
    })
    // Screenshot hook: render a fresh frame first so toDataURL is not blank.
    window.__captureScreen = () => {
      try { if (G.scene && G.camera && G.renderer) G.renderer.render(G.scene, G.camera) } catch {}
      try { return G.canvas.toDataURL('image/jpeg', 0.75) } catch { return null }
    }
    // Live runtime introspection for the agent bridge — real state, not guesses.
    window.__runtimeState = () => ({
      modelsOff: assets.state.off,
      modelErrors: assets.state.errors.slice(-30),
      loaded: [...assets.state.loaded.keys()],
      animated: [...assets.state.animated.keys()],
      clipCache: [...assets.state.clipCache.keys()],
      tier: assets.state.tier,
      level: G.level?.name, chapter: G.chapter, mode: G.player?.mode,
      actors: G.actors?.length, mixers: assets.state.mixers.length,
      ready: !!G.level && !!G.renderer
    })
  }
} catch (err) {
  // Graceful degradation when WebGL2 is unavailable: explain instead of a black page.
  console.error(err)
  const ld = $('loading')
  if (ld) {
    ld.classList.remove('hidden')
    ld.innerHTML = '<div class="ld-t">THE LAST WAY OUT</div><div class="ld-s ld-err">This game needs WebGL2, which your browser or graphics driver did not provide.<br>Try a current browser with hardware acceleration enabled.</div>'
  }
  throw err
}
G.start()
const q = QS
// Opt-in AI-agent dev harness: dynamically imported only with ?dev=1, so it is
// absent from normal play and from the default bundle's startup path.
// Dev harness: only bundled in development, and only loaded with ?dev=1. In a
// production build Vite drops the branch entirely, so the harness chunk is not
// emitted and cannot be fetched from a shipped bundle.
if (import.meta.env.DEV && q.has('dev')) import('./dev/harness.js').catch(e => console.error('dev harness failed to load', e))
renderReport(null)
if (q.has('ch')) { startGame(+q.get('ch') || 0) }
else {
  ui.fadeInstant(1)
  showScreen(q.has('auto') ? 'menu' : 'charscreen') // character select → menu is the normal first-run flow
  $('m-quit').classList.toggle('hidden', !window.electronAPI)
}

// Splash screen: fades out on its own, or instantly on the first click / keypress.
// ?nosplash skips it entirely (used by automated tests).
const splash = $('splash')
if (splash && !q.has('nosplash') && !q.has('ch') && !q.has('auto')) {
  let dismissed = false
  const dismiss = () => {
    if (dismissed) return
    dismissed = true
    splash.classList.add('out')
    setTimeout(() => splash.classList.add('hidden'), 750)
    removeEventListener('keydown', dismiss)
    splash.removeEventListener('click', dismiss)
  }
  addEventListener('keydown', dismiss)
  splash.addEventListener('click', dismiss)
  setTimeout(dismiss, 3400)
} else if (splash) splash.classList.add('hidden')
if (q.has('auto')) { G.auto = true; if (q.get('auto') === 'b') G.autoPick = 1; if (q.has('ts')) G.timeScale = +q.get('ts'); if (q.has('fast')) G.fastSim = +q.get('fast') }
phone.init(G, {
  settings: () => { pauseGame(); backTo = 'pause'; showScreen('settings') },
  menu: () => pauseGame()
})
if (DEV) window.__startGame = startGame

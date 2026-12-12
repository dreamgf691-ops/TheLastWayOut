// Unified keyboard / mouse (pointer lock, drag fallback) / touch input
import { icons } from './icons.js'
import { isTyping } from './util.js'
import { items } from './items.js'

// Touch buttons keep their text labels (legible at a glance) and gain a small
// icon above the label. Phone uses the project's own handset artwork; the rest
// use compact line icons from /icons. Vite inlines them as data URLs.
const TOUCH_ICONS = {
  phone: icons.phone, torch: icons.torch, use: icons.use, talk: icons.talk,
  bike: icons.bike, push: icons.push, fire: icons.fire, run: icons.run,
  map: icons.map, bag: icons.bag, crouch: icons.crouch, help: icons.help,
  pad: icons.pad, pause: icons.pause,
  camera: icons.camera, visor: icons.helmet
}

export const input = {
  /** @type {Record<string, boolean>} */ keys: {}, pressed: new Set(), clicked: false, dx: 0, dy: 0, locked: false, enabled: false, touch: false,
  joy: { x: 0, y: 0 }, sens: 1, canvas: null, drag: false, noLock: false, mouseMode: 'auto', _lx: undefined, _ly: undefined, _lockPending: false, _lockFails: 0,
  _mouseShiftUntil: 0,
  /** @type {'dpad'|'joy'} */
  padMode: 'dpad',
  /** @type {any} */
  hooks: null,
  /** @type {Map<string, {show:boolean|null,text:string|null,icon:string|null}>|null} */
  _btnCache: null,
  down(code) { return !!this.keys[code] },
  hit(code) { return this.pressed.has(code) },
  // Standard-mapping gamepad: left stick -> move, right stick -> look, A -> use,
  // B -> back/crouch, X -> torch, Y -> talk, LB/RB -> bike/phone, triggers -> ride.
  // Polled once per frame from the game loop; merged into the same keys/look
  // state the keyboard and touch paths feed, so every downstream check works.
  /** @type {Record<string, any>} */ _gp: { move: 0, look: 0, connected: false },
  /** @param {number} [dt] */
  pollGamepad(dt = 1 / 60) {
    const navAny = /** @type {any} */ (navigator)
    if (!navAny.getGamepads) return
    let pad = null
    try { for (const g of navAny.getGamepads()) if (g && g.connected) { pad = g; break } } catch (e) { return }
    if (!pad) { if (this._gp.connected) { this._gp.connected = false; this.joy.x = 0; this.joy.y = 0 } return }
    this._gp.connected = true
    /** @param {number} v @returns {number} */
    const dz = (v) => Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82
    const ax = pad.axes || [], btn = pad.buttons || []
    const pressing = (/** @type {number} */ i) => !!(btn[i] && btn[i].pressed)
    // left stick -> movement
    this.joy.x = dz(ax[0] || 0); this.joy.y = -dz(ax[1] || 0)
    // right stick -> look (scaled like mouse pixels; consumed by consumeLook)
    this.dx += dz(ax[2] || 0) * 900 * dt
    this.dy += dz(ax[3] || 0) * 700 * dt
    // face/shoulder buttons -> the same edge-triggered keys the game reads
    const map = /** @type {Record<string, string>} */ ({ 0: 'KeyE', 1: 'Escape', 2: 'KeyF', 3: 'KeyT', 4: 'KeyB', 5: 'KeyP', 6: 'Space', 7: 'ShiftLeft', 9: 'KeyM', 10: 'KeyI' })
    for (const [i, code] of Object.entries(map)) {
      const on = pressing(+i)
      const was = this._gp['b' + i]
      if (on && !was) this.pressed.add(code)
      if (!on && was) this.keys[/** @type {string} */ (code)] = false
      if (on) this.keys[/** @type {string} */ (code)] = true
      this._gp['b' + i] = on
    }
    if (pressing(7)) this._mouseShiftUntil = performance.now() + 200
  },
  axis() {
    let x = 0, y = 0
    if (this.keys.KeyW || this.keys.ArrowUp) y += 1
    if (this.keys.KeyS || this.keys.ArrowDown) y -= 1
    if (this.keys.KeyD || this.keys.ArrowRight) x += 1
    if (this.keys.KeyA || this.keys.ArrowLeft) x -= 1
    x += this.joy.x; y += this.joy.y
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l }
    return { x, y }
  },
  consumeLook() { const r = { x: this.dx, y: this.dy }; this.dx = 0; this.dy = 0; return r },
  consumeClick() { const v = this.clicked; this.clicked = false; return v },
  endFrame() { this.pressed.clear() },
  // A drag can outlive its mouseup (pointer lock exit, blurred window, release
  // outside the window, or a UI button swallowing the event). Clear it so the
  // camera never keeps rotating after the button is released.
  clearDrag() { this.drag = false; this._lx = this._ly = undefined },
  init(canvas, hooks) {
    this.canvas = canvas; this.hooks = hooks
    // Shift state straight from the event (immune to lost keyup / focus changes)
    // A short synthetic window lets on-screen buttons (Shift+E put-back) hold
    // Shift without a real key press; mouse movement must not cancel it.
    const syncShift = e => { if (this._mouseShiftUntil && performance.now() < this._mouseShiftUntil) return; if (e.shiftKey !== undefined) this.keys.Shift = !!e.shiftKey }
    const shiftSafe = (e) => { if (!isTyping()) syncShift(e) }
    addEventListener('keyup', shiftSafe, true); addEventListener('mousemove', shiftSafe, true); addEventListener('mousedown', shiftSafe, true)
    addEventListener('keydown', e => {
      // Chat text field owns the keyboard: don't record game keys and let the
      // browser handle normal typing. Clear held keys so movement stops at once.
      if (isTyping()) { this.keys = {}; this.pressed.clear(); this.clearDrag(); return }
      syncShift(e)
      if (e.repeat) { if (this.enabled) e.preventDefault(); return }
      this.keys[e.code] = true; this.pressed.add(e.code)
      // A keypress is a user gesture → try to (re)acquire pointer lock for
      // free-look without requiring a click. Harmless if already locked.
      if (this.enabled && this.mouseMode === 'auto' && !this.locked && !this.touch) this.lock()
      if (e.code === 'Escape' && this.enabled) hooks.onPause && hooks.onPause()
      if (this.enabled && ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()
    })
    addEventListener('keyup', e => { if (!isTyping()) this.keys[e.code] = false })
    addEventListener('blur', () => { this.keys = {} })
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked
      this.locked = document.pointerLockElement === canvas
      this._lockPending = false
      if (this.locked) { this.noLock = false; this._lockFails = 0 } // recovered → free-look works again
      else this.clearDrag()
      if (was && !this.locked && this.enabled && hooks.onPause) hooks.onPause()
    })
    // Do NOT latch a permanent failure here: the browser rejects pointer-lock
    // requests that come from async code (no user gesture) — e.g. startScene().
    // Those are transient; the next real click/keypress re-acquires the lock.
    document.addEventListener('pointerlockerror', () => {
      this._lockPending = false
      this._lockFails = (this._lockFails || 0) + 1
    })
    addEventListener('mousemove', e => {
      if (!this.enabled) return
      if (this.locked) { this.dx += e.movementX; this.dy += e.movementY; return }
      if (!this.drag) return
      // Only rotate while the LOOK button is still physically held. This is the
      // real guard against "tap/hold then the screen keeps moving": a missed
      // mouseup or a swallowed event must never leave the camera dragging.
      const lookMask = this.mouseMode === 'right' ? 2 : 1
      if ((e.buttons & lookMask) === 0) { this.clearDrag(); return }
      // Pointer lock unavailable / drag mode: movementX is unreliable here, so
      // use real cursor deltas. This makes click-and-hold look work anywhere.
      if (this._lx !== undefined) { this.dx += (e.clientX - this._lx) * 1.5; this.dy += (e.clientY - this._ly) * 1.5 }
      this._lx = e.clientX; this._ly = e.clientY
    })
    // Look button depends on the mode. In 'right' mode the RIGHT button drags
    // the camera and the cursor stays visible; left click remains "interact".
    const lookButton = () => (this.mouseMode === 'right' ? 2 : 0)
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return
      // FREE-LOOK (auto): like every PC game, moving the mouse turns — no holding.
      // The FIRST click when not yet locked just GRABS the pointer (a user gesture
      // is required to request lock) and is NOT treated as an action, so grabbing
      // the mouse never fires a horn/interact. Once locked, clicks are actions.
      if (this.mouseMode === 'auto' && !this.locked && !this.touch) {
        this.lock()
        // Emergency: if the browser repeatedly refuses pointer lock, fall back to
        // hold-to-look so the game stays playable instead of having no look at all.
        if ((this._lockFails || 0) >= 3) { this.drag = true; this._lx = e.clientX; this._ly = e.clientY }
        return
      }
      if (e.button === 0) this.clicked = true
      // Explicit hold-to-look modes (right / drag) keep the drag behaviour.
      if (this.mouseMode !== 'auto' && e.button === lookButton()) {
        this.drag = true; this._lx = e.clientX; this._ly = e.clientY
      }
    })
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    addEventListener('mouseup', () => this.clearDrag())
    addEventListener('pointerup', () => this.clearDrag())
    addEventListener('pointercancel', () => this.clearDrag())
    addEventListener('mouseleave', () => this.clearDrag())
    addEventListener('blur', () => this.clearDrag())
    this.setupTouch()
  },
  lock() {
    // Pointer lock needs a user gesture. Retry on each gesture rather than
    // giving up after the first (async-triggered) rejection.
    if (this.touch || this.mouseMode !== 'auto' || !this.canvas || !this.canvas.requestPointerLock || this.locked || this._lockPending) return
    this._lockPending = true
    try {
      const p = this.canvas.requestPointerLock()
      if (p && p.catch) p.catch(() => { this._lockPending = false; this._lockFails = (this._lockFails || 0) + 1 })
    } catch (e) { this._lockPending = false; this._lockFails = (this._lockFails || 0) + 1 }
  },
  unlock() { if (document.pointerLockElement) document.exitPointerLock() },
  setupTouch() {
    const joy = document.getElementById('joy'), look = document.getElementById('look')
    const dpad = document.getElementById('dpad')
    if (!joy || !look) return
    /** @type {number|null} */ let jid = null
    /** @type {number|null} */ let lid = null
    let lx = 0, ly = 0, ox = 0, oy = 0, pad = true
    // Touch players get the D-pad first: it is precise for walking, steering
    // and reversing, and the stick stays one tap away. A stale toggle from a
    // previous run must not leave the pad hidden.
    this.padMode = 'dpad'
    joy.classList.add('hidden')
    if (dpad) dpad.classList.remove('hidden')
    const padBtn = document.getElementById('b-pad')
    // Never write textContent on the button: it owns an <img> icon and a
    // <span> label. Replacing its children deleted the icon and left a bare
    // square, which is what made the pad toggle look broken.
    const padLabel = () => { const s = padBtn && padBtn.querySelector('span'); if (s) s.textContent = pad ? 'STICK' : 'PAD' }
    padLabel()
    addEventListener('touchstart', () => {
      this.touch = true
      document.documentElement.classList.add('touch')
      if (this.enabled) { const tw = document.getElementById('touch'); if (tw) tw.classList.remove('hidden') }
    }, { passive: true })
    // --- analog joystick ---
    joy.addEventListener('touchstart', e => { const t = e.changedTouches[0]; jid = t.identifier; const r = joy.getBoundingClientRect(); ox = r.left + r.width / 2; oy = r.top + r.height / 2; e.preventDefault() }, { passive: false })
    joy.addEventListener('touchmove', e => { for (const t of e.changedTouches) if (t.identifier === jid) { const x = (t.clientX - ox) / 62, y = (t.clientY - oy) / 62; const l = Math.hypot(x, y) || 1, k = Math.min(1, l) / l; this.joy.x = x * k; this.joy.y = -y * k; joy.firstElementChild.style.transform = `translate(${x * k * 36}px,${y * k * 36}px)` } e.preventDefault() }, { passive: false })
    const jend = () => { jid = null; this.joy.x = this.joy.y = 0; joy.firstElementChild.style.transform = '' }
    joy.addEventListener('touchend', jend); joy.addEventListener('touchcancel', jend)
    // --- D-pad (toggle with PAD button) ---
    // Track which directions are physically held, then compose them. An
    // earlier version wrote joy.x/joy.y straight from the pressed button, so a
    // second thumb (or a diagonal) overwrote the first and releasing either
    // zeroed both — steering and reversing fought each other.
    const dirs = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] }
    /** @type {Set<string>} */
    const padDown = new Set()
    const padSync = () => {
      let x = 0, y = 0
      for (const k of padDown) { const d = dirs[/** @type {keyof typeof dirs} */ (k)]; if (d) { x += d[0]; y += d[1] } }
      const l = Math.hypot(x, y); this.joy.x = l > 1 ? x / l : x; this.joy.y = l > 1 ? y / l : y
    }
    if (dpad) dpad.querySelectorAll('button[data-dir]').forEach((/** @type {any} */ b) => {
      const k = b.dataset.dir
      if (!dirs[/** @type {keyof typeof dirs} */ (k)]) return
      const on = (/** @type {Event} */ e) => { padDown.add(k); padSync(); b.classList.add('down'); e.preventDefault() }
      const off = () => { padDown.delete(k); padSync(); b.classList.remove('down') }
      b.addEventListener('touchstart', on, { passive: false }); b.addEventListener('touchend', off); b.addEventListener('touchcancel', off)
    })
    if (padBtn) padBtn.addEventListener('touchstart', e => {
      pad = !pad; this.padMode = pad ? 'dpad' : 'joy'
      joy.classList.toggle('hidden', pad); if (dpad) dpad.classList.toggle('hidden', !pad)
      padLabel()
      e.preventDefault()
    }, { passive: false })
    // --- camera look (right half of the screen) ---
    look.addEventListener('touchstart', e => { const t = e.changedTouches[0]; lid = t.identifier; lx = t.clientX; ly = t.clientY; e.preventDefault() }, { passive: false })
    look.addEventListener('touchmove', e => { for (const t of e.changedTouches) if (t.identifier === lid) { this.dx += (t.clientX - lx) * 1.6; this.dy += (t.clientY - ly) * 1.6; lx = t.clientX; ly = t.clientY } e.preventDefault() }, { passive: false })
    look.addEventListener('touchend', () => { lid = null })
    // --- icon + label setup (keeps text, adds the glyph above it) ---
    document.querySelectorAll('#touch .bi').forEach(img => {
      const src = TOUCH_ICONS[img.dataset.icon]
      if (src) img.src = src
    })

    // --- action buttons: one map for nearly every keyboard action ---
    // `mods` lets a touch button fire a real key COMBO (PUT is Shift+E). It sets
    // the modifier and the key in the same frame and holds Shift briefly so the
    // game's `input.down('Shift') && input.hit('KeyE')` check sees both. The old
    // PUT button only set Shift and never pressed E, so it did nothing.
    /** @param {string} id @param {string} code @param {(() => void)|null} [onPress] @param {string[]} [mods] */
    const bind = (id, code, onPress, mods) => {
      const b = document.getElementById(id); if (!b) return
      const on = e => {
        if (!onPress) {
          if (mods) for (const m of mods) this.keys[m] = true
          this.keys[code] = true; this.pressed.add(code)
        }
        b.classList.add('down')
        if (code === 'ShiftLeft') { this.keys.Shift = true; this._mouseShiftUntil = performance.now() + 600 }
        if (onPress) onPress()
        e.preventDefault()
      }
      const off = () => {
        if (!onPress) {
          this.keys[code] = false
          if (mods) for (const m of mods) this.keys[m] = false
        }
        b.classList.remove('down')
        if (code === 'ShiftLeft') { this.keys.Shift = false; this._mouseShiftUntil = 0 }
      }
      b.addEventListener('touchstart', on, { passive: false })
      b.addEventListener('touchend', off); b.addEventListener('touchcancel', off)
    }
    bind('b-run', 'ShiftLeft') // sets Shift too — full sprint, stamina threshold honoured in game.js
    bind('b-use', 'KeyE'); bind('b-talk', 'KeyT')
    // Phone: open directly so it works even during a busy beat; KeyP still
    // feeds the normal handler for keyboard players.
    bind('b-phone', 'KeyP', () => { if (this.hooks && this.hooks.onPhone) this.hooks.onPhone() })
    bind('b-torch', 'KeyF'); bind('b-bike', 'KeyB')
    bind('b-push', 'KeyG'); bind('b-fire', 'KeyR'); bind('b-map', 'KeyM')
    // BAG: I was bound but never handled outside the pause screen — open the
    // inventory straight from the HUD on touch. Routed through the host hook so
    // it does not depend on a debug global (window.__openInventory) that only
    // exists in dev builds.
    bind('b-bag', 'KeyI', () => { if (this.hooks && this.hooks.onBag) this.hooks.onBag() })
    bind('b-crouch', 'KeyC'); bind('b-help', 'KeyH')
    // Extra mobile-only actions: camera, visor, dialogue skip and put-back.
    bind('b-camera', 'KeyX')
    bind('b-visor', 'KeyV', () => {
      const G = this.hooks && this.hooks.G
      if (G && G.toggleVisor) G.toggleVisor()
    })
    bind('b-skip', 'Space')
    // PUT = Shift+E: press E with Shift held so the game's return branch runs.
    // Keep Shift latched briefly so the next frame's edge check still sees it.
    bind('b-put', 'KeyE', null, ['Shift'])
    { const b = document.getElementById('b-put'); if (b) b.addEventListener('touchstart', () => { this._mouseShiftUntil = performance.now() + 500 }, { passive: true }) }
    // Escape is not delivered by an on-screen tap, so the pause button must
    // call the host hook itself. Without this the button lit up and did nothing.
    bind('b-pause', 'Escape', () => { if (this.hooks && this.hooks.onPause) this.hooks.onPause() })
  },

  // Dynamic on-screen buttons: a mobile player has no keyboard, so each button
  // says what it will DO right now — and buttons that cannot do anything are
  // hidden instead of sitting there greyed out. A rider sees OFF / ENGINE /
  // LAMP; FIRE / RUN / CROUCH / PUSH only appear when they are actually usable.
  updateTouchContext(G) {
    if (!this.touch || !G || !G.player) return
    const p = G.player
    // Cache each button's last (shown, text, icon) so the 10 Hz refresh only
    // touches the DOM when something actually changed. Every write here is a
    // class/text mutation that forces style recalc; on a phone at 60 fps that
    // adds up. `show` is the only thing that flips every few seconds.
    const cache = this._btnCache || (this._btnCache = new Map())
    /** @param {string} id @param {string} text @param {string} icon @param {boolean} [show] */
    const label = (id, text, icon, show = true) => {
      const b = document.getElementById(id); if (!b) return
      const prev = cache.get(id) || { show: null, text: null, icon: null }
      if (!show) {
        if (prev.show !== false) { b.classList.add('hidden'); cache.set(id, { ...prev, show: false }) }
        return
      }
      if (prev.show !== true) { b.classList.remove('hidden'); prev.show = true }
      if (prev.text !== text) { const s = b.querySelector('span'); if (s) s.textContent = text; prev.text = text }
      if (prev.icon !== icon && icon) { const img = b.querySelector('img'); if (img) { img.src = icon; b.dataset.icon = icon } prev.icon = icon }
      if (b.classList.contains('inactive')) b.classList.remove('inactive')
      cache.set(id, prev)
    }
    const riding = p.mode === 'ride'
    const onFoot = !riding && p.canMove
    const nearBike = !!G.scooter && !riding && Math.hypot(p.pos.x - G.scooter.chassis.position.x, p.pos.z - G.scooter.chassis.position.z) < 3.6
    const talking = !!(G.speaking || document.getElementById('subs')?.classList.contains('show'))
    const nearNPC = (G.actors || []).some((/** @type {any} */ a) => a !== G.comp && a.pos && !a._disposed && !a.hidden &&
      Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) < 2.6)
    const nearItem = items.near(G)
    const held = G.itemTaken && Object.keys(G.itemTaken).length
    const canFire = !riding && !p.push && p.canMove && !G.noBuild && G.fire && G.fire.count >= 3
    // BIKE / OFF: shown while the bike is in reach or already being ridden.
    // PUSH is the emergency escape from a bike you cannot mount (no key), so it
    // is shown whenever the bike is nearby — you are never locked out of
    // getting it moving again.
    label('b-bike', riding ? 'OFF' : 'RIDE', icons.bike, !!G.scooter && (riding || nearBike))
    // USE: engine while riding, otherwise only when E has a target.
    label('b-use', riding ? 'ENGINE' : 'USE', riding ? icons.bike : icons.use, riding || !!nearItem || !!G.cur)
    label('b-talk', 'TALK', icons.talk, nearNPC && !riding)
    label('b-torch', riding ? 'LAMP' : (G.torchOn ? 'OFF' : 'LIGHT'), icons.torch, true)
    label('b-phone', 'PHONE', icons.phone, true)
    label('b-map', 'MAP', icons.map, true)
    label('b-bag', 'BAG', icons.bag, true)
    label('b-camera', G.tpp ? 'FPP' : 'TPP', icons.camera, true)
    label('b-help', 'HELP', icons.help, true)
    label('b-pad', 'PAD', icons.pad, true)
    // On foot only. These made no sense on a moving bike and covered the view.
    label('b-run', 'RUN', icons.run, onFoot && !p.push)
    label('b-crouch', 'CROUCH', icons.crouch, onFoot && !p.push && !G.noCrouch)
    label('b-push', 'PUSH', icons.push, !riding && !!G.scooter && (p.push || nearBike))
    label('b-fire', 'FIRE', icons.fire, canFire)
    // Only when the item / visor / dialogue actually exists.
    label('b-visor', G.visorDown ? 'UP' : 'VISOR', icons.helmet, !!G.hasHelmet)
    label('b-skip', 'SKIP', icons.talk, talking)
    label('b-put', 'PUT', icons.bag, !!held)
  }
}

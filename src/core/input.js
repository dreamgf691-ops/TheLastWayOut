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
  keys: {}, pressed: new Set(), clicked: false, dx: 0, dy: 0, locked: false, enabled: false, touch: false,
  joy: { x: 0, y: 0 }, sens: 1, canvas: null, drag: false, noLock: false, mouseMode: 'auto', _lx: undefined, _ly: undefined, _lockPending: false, _lockFails: 0,
  down(code) { return !!this.keys[code] },
  hit(code) { return this.pressed.has(code) },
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
    let jid = null, lid = null, lx = 0, ly = 0, ox = 0, oy = 0, pad = false
    // Start on the analog stick every session; a stale toggle from a previous
    // run must not leave the D-pad covering the stick.
    this.padMode = 'joy'
    joy.classList.remove('hidden')
    if (dpad) dpad.classList.add('hidden')
    const padBtn = document.getElementById('b-pad')
    if (padBtn) padBtn.textContent = 'PAD'
    addEventListener('touchstart', () => { this.touch = true; if (this.enabled) document.getElementById('touch').classList.remove('hidden') }, { passive: true })
    // --- analog joystick ---
    joy.addEventListener('touchstart', e => { const t = e.changedTouches[0]; jid = t.identifier; const r = joy.getBoundingClientRect(); ox = r.left + r.width / 2; oy = r.top + r.height / 2; e.preventDefault() }, { passive: false })
    joy.addEventListener('touchmove', e => { for (const t of e.changedTouches) if (t.identifier === jid) { const x = (t.clientX - ox) / 62, y = (t.clientY - oy) / 62; const l = Math.hypot(x, y) || 1, k = Math.min(1, l) / l; this.joy.x = x * k; this.joy.y = -y * k; joy.firstElementChild.style.transform = `translate(${x * k * 36}px,${y * k * 36}px)` } e.preventDefault() }, { passive: false })
    const jend = () => { jid = null; this.joy.x = this.joy.y = 0; joy.firstElementChild.style.transform = '' }
    joy.addEventListener('touchend', jend); joy.addEventListener('touchcancel', jend)
    // --- D-pad (toggle with PAD button) ---
    const dirs = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] }
    if (dpad) dpad.querySelectorAll('button[data-dir]').forEach(b => {
      const d = dirs[b.dataset.dir] || [0, 0]
      const on = e => { this.joy.x = d[0]; this.joy.y = d[1]; b.classList.add('down'); e.preventDefault() }
      const off = () => { this.joy.x = this.joy.y = 0; b.classList.remove('down') }
      b.addEventListener('touchstart', on, { passive: false }); b.addEventListener('touchend', off); b.addEventListener('touchcancel', off)
    })
    if (padBtn) padBtn.addEventListener('touchstart', e => {
      pad = !pad; this.padMode = pad ? 'dpad' : 'joy'
      joy.classList.toggle('hidden', pad); dpad.classList.toggle('hidden', !pad)
      padBtn.textContent = pad ? 'STICK' : 'PAD'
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
    const bind = (id, code, onPress) => {
      const b = document.getElementById(id); if (!b) return
      const on = e => {
        // Custom-action buttons (phone, bag) handle their own effect; pushing a
        // key code for them would double-fire the keyboard handler.
        if (!onPress) { this.keys[code] = true; this.pressed.add(code) }
        b.classList.add('down')
        // A touch "Shift" must behave like the real key everywhere (sprint,
        // helmet, put-back, FOV) — not only in the walking sprint fallback.
        if (code === 'ShiftLeft') { this.keys.Shift = true; this._mouseShiftUntil = performance.now() + 600 }
        if (onPress) onPress()
        e.preventDefault()
      }
      const off = () => {
        if (!onPress) this.keys[code] = false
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
    // inventory straight from the HUD on touch.
    bind('b-bag', 'KeyI', () => { if (typeof window !== 'undefined' && window.__openInventory) window.__openInventory(false) })
    bind('b-crouch', 'KeyC'); bind('b-help', 'KeyH')
    // Extra mobile-only actions: camera, visor, dialogue skip and put-back.
    bind('b-camera', 'KeyX')
    bind('b-visor', 'KeyV', () => {
      const G = this.hooks && this.hooks.G
      if (G && G.toggleVisor) G.toggleVisor()
    })
    bind('b-skip', 'Space')
    bind('b-put', 'KeyE', () => {
      // Shift+E puts a held item back; hold Shift briefly while pressing USE.
      this.keys.Shift = true
      this._mouseShiftUntil = performance.now() + 500
    })
    bind('b-pause', 'Escape')
  },

  // Dynamic on-screen button labels/icons: a mobile player has no keyboard
  // hints, so each button must say what it will DO in the current context.
  updateTouchContext(G) {
    if (!this.touch || !G || !G.player) return
    const p = G.player
    const label = (id, text, icon) => {
      const b = document.getElementById(id); if (!b) return
      const s = b.querySelector('span'); if (s && s.textContent !== text) s.textContent = text
      const img = b.querySelector('img'); if (img && icon && b.dataset.icon !== icon) { img.src = icon; b.dataset.icon = icon }
      // Grey out buttons that have no target in the current context.
      b.classList.toggle('inactive', /^(—|OFF)$/.test(text))
    }
    const riding = p.mode === 'ride'
    const nearBike = !riding && G.scooter && Math.hypot(p.pos.x - G.scooter.chassis.position.x, p.pos.z - G.scooter.chassis.position.z) < 3.2
    const talking = G.speaking || document.getElementById('subs')?.classList.contains('show')
    const nearNPC = (G.actors || []).some(a => a !== G.comp && a.pos && !a._disposed &&
      Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) < 2.6)
    const nearItem = items.near(G)
    // BIKE: mount when close, dismount when riding, — when far.
    label('b-bike', riding ? 'OFF' : (nearBike ? 'RIDE' : '—'), icons.bike)
    // USE: engine while riding; pick up / use an item when one is near; else —.
    label('b-use', riding ? 'ENGINE' : (nearItem ? 'PICK' : '—'), riding ? icons.bike : (nearItem ? icons.use : icons.use))
    // TALK only when a person is actually nearby.
    label('b-talk', nearNPC ? 'TALK' : '—', icons.talk)
    label('b-torch', riding ? 'LAMP' : (G.torchOn ? 'OFF' : 'LIGHT'), icons.torch)
    label('b-camera', G.tpp ? 'FPP' : 'TPP', icons.camera)
    label('b-visor', G.hasHelmet ? (G.visorDown ? 'UP' : 'VISOR') : '—', icons.helmet)
    label('b-put', G.itemTaken && Object.keys(G.itemTaken).length ? 'PUT' : '—', icons.bag)
    label('b-skip', talking ? 'SKIP' : '—', icons.talk)
  }
}

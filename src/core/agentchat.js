// In-game agentic chat overlay — a normal-looking chat with the game agent.
//
// Toggle with ` (Backquote) or the AGENT button. Messages appear as bubbles;
// screenshots attach as inline image bubbles so you and the agent see the same
// screen. The agent sees attached images because the bridge saves them to /tmp
// and sends them as file attachments with the prompt.
// Agent bridge URL. On a phone, `adb reverse tcp:49375 tcp:49375` makes the
// phone's own 127.0.0.1:49375 reach the dev machine, so the default works.
// Override via ?agentws=... or localStorage 'tlwo_agent_ws' if needed.
// Dev tooling only. A normal production build never reads or stores the bridge
// token, even if a crafted ?devtoken= URL is opened; only the Vite dev server
// (or an explicit VITE_TLWO_AGENT=1 build) enables the chat.
const AGENT_BUILD = import.meta.env.DEV || import.meta.env.VITE_TLWO_AGENT === '1'
const DEV_TOKEN = (() => {
  if (!AGENT_BUILD) return ''
  try {
    const q = new URLSearchParams(location.search).get('devtoken')
    if (q) { try { localStorage.setItem('tlwo_agent_token', q) } catch (e) {} return q }
    return localStorage.getItem('tlwo_agent_token') || ''
  } catch { return '' }
})()
let WS_URL = (() => {
  try {
    const q = new URLSearchParams(location.search).get('agentws')
    // Only accept an explicit URL override; do not persist it permanently.
    if (q) return q
    const saved = localStorage.getItem('tlwo_agent_ws')
    const base = saved || 'ws://127.0.0.1:49375/ws'
    return DEV_TOKEN ? base + (base.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(DEV_TOKEN) : base
  } catch { return 'ws://127.0.0.1:49375/ws' }
})()

const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const stamp = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export const agentChat = {
  el: null, log: null, input: null, status: null, ws: null, open: false,
  pending: [], shot: null, busy: false, unread: 0,

  init() {
    if (!AGENT_BUILD || this.el) return
    const el = document.createElement('div')
    el.id = 'agent-chat'
    el.className = 'hidden'
    el.innerHTML = `
      <div class="ac-head">
        <span class="ac-avatar">A</span>
        <div class="ac-who"><b>AGENT</b><small id="ac-sess">connecting…</small></div>
        <span class="ac-spacer"></span>
        <input id="ac-server" class="ac-server" value="${esc(WS_URL)}" title="Agent bridge URL (adb reverse or LAN IP)" spellcheck="false" />
        <button class="ac-tool" id="ac-reconnect" title="Reconnect to changed server">↻</button>
        <button class="ac-tool" data-cmd="build" title="Rebuild dist">BUILD</button>
        <button class="ac-tool" data-cmd="tests" title="Run tests">TEST</button>
        <button class="ac-tool" data-cmd="shot" title="Attach current screen">📷</button>
        <button class="ac-close" id="ac-close" title="Close (backtick)">×</button>
      </div>
      <div class="ac-log" id="ac-log">
        <div class="ac-note" id="ac-note">Ask for a fix, or tap 📷 to show me the screen. I can see it, edit the code and rebuild live.</div>
      </div>
      <div class="ac-input">
        <textarea id="ac-text" rows="2" placeholder="Message the agent… (Enter send, Shift+Enter newline)"></textarea>
        <button id="ac-send" title="Send">➤</button>
      </div>
      <div class="ac-foot" id="ac-status">offline — run: bun tools/agent-bridge.js</div>`
    document.body.appendChild(el)
    this.el = el
    this.log = el.querySelector('#ac-log')
    this.input = el.querySelector('#ac-text')
    this.status = el.querySelector('#ac-status')

    const toggle = document.getElementById('agent-toggle')
    if (toggle) {
      // Draggable bubble: position persists across screens/sessions. A drag
      // never triggers the chat — only a tap does.
      let dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0
      try {
        const p = JSON.parse(localStorage.getItem('tlwo_agent_bubble') || 'null')
        if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
          toggle.style.left = p.x + 'px'; toggle.style.top = p.y + 'px'
          toggle.style.right = 'auto'; toggle.style.bottom = 'auto'
        }
      } catch (e) {}
      const start = (e) => {
        const t = e.changedTouches ? e.changedTouches[0] : e
        dragging = true; moved = false; sx = t.clientX; sy = t.clientY
        const r = toggle.getBoundingClientRect(); ox = r.left - sx; oy = r.top - sy
        toggle.classList.add('dragging'); e.preventDefault()
      }
      const move = (e) => {
        if (!dragging) return
        const t = e.changedTouches ? e.changedTouches[0] : e
        if (Math.hypot(t.clientX - sx, t.clientY - sy) > 6) moved = true
        const x = Math.max(0, Math.min(innerWidth - 54, t.clientX + ox))
        const y = Math.max(0, Math.min(innerHeight - 54, t.clientY + oy))
        toggle.style.left = x + 'px'; toggle.style.top = y + 'px'
        toggle.style.right = 'auto'; toggle.style.bottom = 'auto'
        e.preventDefault()
      }
      const end = () => {
        if (!dragging) return
        dragging = false; toggle.classList.remove('dragging')
        try { localStorage.setItem('tlwo_agent_bubble', JSON.stringify({ x: parseFloat(toggle.style.left), y: parseFloat(toggle.style.top) })) } catch (e) {}
      }
      toggle.addEventListener('mousedown', start); toggle.addEventListener('touchstart', start, { passive: false })
      addEventListener('mousemove', move); addEventListener('touchmove', move, { passive: false })
      addEventListener('mouseup', end); addEventListener('touchend', end); addEventListener('touchcancel', end)
      toggle.onclick = () => { if (!moved) this.toggle(); moved = false }
    }
    const serverEl = el.querySelector('#ac-server')
    const reconnect = () => {
      let url = (serverEl.value || '').trim()
      if (!url) return
      // Strip any token the user pasted, then append the current one, so the
      // field never becomes a permanent credential store for arbitrary URLs.
      try { url = new URL(url).origin + new URL(url).pathname } catch (e) {}
      if (DEV_TOKEN) url += (url.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(DEV_TOKEN)
      WS_URL = url
      if (this.ws) { try { this.ws.onclose = null; this.ws.close() } catch (e) {} }
      this.ws = null; this.pending = []
      this.connect()
      this.status && (this.status.textContent = 'connecting…')
    }
    el.querySelector('#ac-reconnect').onclick = reconnect
    serverEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); reconnect(); serverEl.blur() } e.stopPropagation() })
    el.querySelector('#ac-close').onclick = () => this.toggle(false)
    el.querySelector('#ac-send').onclick = () => this.send()
    this.input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.send() }
      e.stopPropagation()
    })
    el.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => {
      if (b.dataset.cmd === 'shot') this.attachShot()
      else this.tool(b.dataset.cmd)
    })
    this.connect()
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Backquote' && !e.repeat) { e.preventDefault(); this.toggle() }
    }, true)
    window.tlwoChat = {
      capture: () => this.capture(),
      send: (t) => { this.toggle(true); this.input.value = t; this.send() },
      shot: (t) => { this.toggle(true); this.attachShot(); this.input.value = t || ''; },
      status: () => ({ open: this.open, connected: !!this.ws && this.ws.readyState === 1 })
    }
  },

  connect() {
    try { this.ws = new WebSocket(WS_URL) } catch { return }
    this.ws.onopen = () => {
      this.status.textContent = 'connected · agent ready'
      this.el.classList.add('online')
      for (const m of this.pending) this.ws.send(JSON.stringify(m))
      this.pending.length = 0
    }
    this.ws.onclose = () => {
      this.status.textContent = 'offline — run: bun tools/agent-bridge.js'
      this.el.classList.remove('online')
      clearTimeout(this._t); this._t = setTimeout(() => this.connect(), 3000)
    }
    this.ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data) } catch { return }
      if (m.type === 'hello') {
        this.el.querySelector('#ac-sess').textContent = (m.session || '').slice(0, 16) + ' · ' + (m.tools || []).length + ' tools'
        return
      }
      if (m.type === 'text') {
        if (m.final) { this.busy = false; this._final(m.text) }
        else this._stream(m.text, !!m.done)
        return
      }
      if (m.type === 'tool') { this.line(`tool · ${m.name} ${m.status || ''}`, 'tool'); return }
      if (m.type === 'result') {
        if (m.for === 'chat') { this.busy = false; return }
        this.line(`${m.ok ? '✓' : '✗'} ${m.id || 'result'} ${m.error || ''}`, m.ok ? 'ok' : 'err')
        if (m.data?.text) this.line(m.data.text, 'agent')
      }
    }
  },

  toggle(force) {
    this.open = force === undefined ? !this.open : !!force
    this.el.classList.toggle('hidden', !this.open)
    if (this.open) { this.unread = 0; this.input.focus(); this.scroll() }
  },

  bubble(text, cls) {
    const note = this.el.querySelector('#ac-note'); if (note) note.remove()
    const row = document.createElement('div')
    row.className = 'ac-row ' + cls
    const av = document.createElement('span'); av.className = 'ac-bav'
    av.textContent = cls === 'you' ? 'Y' : 'A'
    const b = document.createElement('div'); b.className = 'ac-bubble'
    const body = document.createElement('span'); body.className = 'ac-m'
    body.textContent = text
    const t = document.createElement('span'); t.className = 'ac-t'; t.textContent = stamp()
    b.append(body, t); row.append(av, b)
    this.log.appendChild(row); this.scroll()
    return body
  },

  line(text, cls = '') { return this.bubble(text, cls) },

  image(dataURL) {
    const note = this.el.querySelector('#ac-note'); if (note) note.remove()
    const row = document.createElement('div'); row.className = 'ac-row you'
    const av = document.createElement('span'); av.className = 'ac-bav'; av.textContent = 'Y'
    const b = document.createElement('div'); b.className = 'ac-bubble ac-img'
    const im = document.createElement('img'); im.src = dataURL; im.alt = 'game screen'
    const t = document.createElement('span'); t.className = 'ac-t'; t.textContent = 'screen · ' + stamp()
    b.append(im, t); row.append(av, b)
    this.log.appendChild(row); this.scroll()
  },

  _stream(text, done) {
    if (!this._cur || this._cur._done) { this._cur = this.bubble('', 'agent'); this._cur._done = false }
    if (text !== undefined && text !== null) { this._cur.textContent = text; this.scroll() }
    if (done) { this._cur._done = true; this.busy = false }
  },

  _final(text) {
    if (this._cur) this._cur.textContent = text
    else this.bubble(text, 'agent')
    this._cur = null; this.busy = false; this.scroll()
  },

  scroll() { this.log.scrollTop = this.log.scrollHeight },

  async capture() {
    // Electron composited screenshot first — this captures WebGL correctly.
    try {
      const d = await window.electronAPI?.capture?.()
      if (d && d.length > 3000) return d
    } catch {}
    // Fallback for browser: render a fresh frame then read the canvas.
    if (typeof window.__captureScreen === 'function') {
      const d = window.__captureScreen(); if (d && d.length > 3000) return d
    }
    for (const c of document.querySelectorAll('canvas')) {
      try { const d = c.toDataURL('image/jpeg', 0.75); if (d && d.length > 3000) return d } catch {}
    }
    return null
  },

  async attachShot() {
    const d = await this.capture()
    if (!d) { this.line('Screenshot unavailable', 'err'); return }
    this.shot = d
    this.image(d)
    this.status.textContent = `screen ready (${Math.round(d.length / 1024)} KB) · type a note and send`
  },

  send() {
    const text = this.input.value.trim()
    if (!text && !this.shot) return
    this.input.value = ''
    const images = this.shot ? [this.shot] : []
    if (this.shot) this.image(this.shot)
    this.shot = null
    if (text) this.bubble(text, 'you')
    this.busy = true
    const msg = { type: 'chat', text: text || 'Here is the screen. What is wrong and how do I fix it?', images }
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg))
    else this.pending.push(msg)
  },

  tool(name) {
    const id = Math.random().toString(36).slice(2, 8)
    this.line('→ ' + name, 'tool')
    const msg = { type: 'command', name, id, args: {} }
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg))
    else this.pending.push(msg)
  }
}

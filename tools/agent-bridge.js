// Agentic chat bridge for The Last Way Out.
//
// Run:  bun tools/agent-bridge.js            (WS on 127.0.0.1:49375, HTTP /health)
// Then start the game with `npm run live`. Press ` (backtick) in-game for chat.
//
// Protocol on port 49375:
//   WS  /ws      — game overlay ↔ agent chat. Client frames (JSON):
//                   {type:'chat', text, images?:[dataURL]}   → agent prompt
//                   {type:'command', name, args, id}         → MCP-style tool
//                   {type:'subscribe'}                       → (re)send hello
//                 Server frames:
//                   {type:'hello', session, tools}
//                   {type:'text', text, done}                — streamed agent reply
//                   {type:'tool', name, status}              — tool progress
//                   {type:'result', ok, data|error, id}      — tool / chat result
//   HTTP /health — {ok, clients, authed} (unauthenticated; no session id leaked)
//
// The agent side uses the local `opencode api` CLI, which carries the server's
// own auth — no token handling here. It talks to a persistent session in this
// workspace, so the agent has full tool access (edit files, shell, rebuild).
// MCP-style tools are exposed over the same WS for the in-game UI: screenshot,
// build, shell, readFile, listFiles, status, session/new.
export {} // mark as an ES module so top-level await type-checks cleanly
const PORT = Number(process.env.TLWO_AGENT_PORT || 49375)
const ROOT = process.cwd()
const SESSION_ENV = process.env.OPENCODE_SESSION_ID || ''
const sessionCache = '/tmp/opencode/tlwo-agent-session.txt'
// Local-only auth: any webpage can open a WebSocket to 127.0.0.1, and this
// bridge exposes shell/readFile, so require a token on every WS connection.
// Set TLWO_AGENT_TOKEN yourself, or let the bridge generate one and print it.
const TOKEN = process.env.TLWO_AGENT_TOKEN || crypto.randomUUID().replace(/-/g, '')
const tokenCache = '/tmp/opencode/tlwo-agent-token.txt'
try { await Bun.write(tokenCache, TOKEN); await import('node:fs').then(fs => fs.chmodSync(tokenCache, 0o600)) } catch {}
console.log('[agent-bridge] token: ' + TOKEN + '  (open the game with ?devtoken=' + TOKEN + ')')

function api(method, path, body) {
  const args = ['api', method, path]
  if (body !== undefined) args.push('--data', JSON.stringify(body))
  const p = Bun.spawn(['opencode', ...args], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' })
  return new Promise(async (res, rej) => {
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited])
    if (code !== 0) return rej(new Error(`${path}: ${err.slice(0, 300) || out.slice(0, 300)}`))
    try { res(JSON.parse(out)) } catch { res(out) }
  })
}

// Reuse the session this process was launched from when possible; otherwise
// create one and remember it across bridge restarts.
let sessionID = SESSION_ENV
if (!sessionID) { try { sessionID = (await Bun.file(sessionCache).text()).trim() } catch {} }
if (sessionID) {
  try { await api('get', '/api/session/' + encodeURIComponent(sessionID)) }
  catch { sessionID = '' }
}
if (!sessionID) {
  const s = await api('post', '/api/session', { title: 'TLWO live playtest' })
  sessionID = s.id
  await Bun.write(sessionCache, sessionID)
}
console.log('[agent-bridge] session', sessionID)

const tools = {
  'session/prompt': async ({ text, images }) => {
    if (!text) throw new Error('text required')
    const files = []
    if (Array.isArray(images)) for (let i = 0; i < images.length; i++) {
      const d = images[i]
      if (typeof d !== 'string' || !d.startsWith('data:image')) continue
      const m = d.match(/^data:image\/(\w+);base64,(.*)$/)
      if (!m) continue
      const ext = m[1] === 'jpeg' ? 'jpg' : m[1]
      const path = `/tmp/opencode/tlwo-screen-${Date.now()}-${i}.${ext}`
      await Bun.write(path, Buffer.from(m[2], 'base64'))
      files.push({ path, name: `screen-${i}.${ext}`, mime: `image/${m[1]}` })
    }
    const body = { text, ...(files.length ? { files } : {}) }
    const r = await api('post', `/api/session/${encodeURIComponent(sessionID)}/prompt`, body)
    return { ok: true, queued: true, files: files.length, info: typeof r === 'object' ? Object.keys(r) : String(r) }
  },
  shell: async ({ command }) => {
    if (!command) throw new Error('command required')
    const p = Bun.spawn(['bash', '-lc', command], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' })
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited])
    return { ok: code === 0, code, stdout: out.slice(-12000), stderr: err.slice(-12000) }
  },
  build: async () => tools.shell({ command: 'npm run build 2>&1 | tail -20' }),
  tests: async () => tools.shell({ command: "bun tools/unit-check.js && bun tools/glb-human-check.js && bun tools/anim-check.js 2>&1 | grep -E '\"failed\"|FAIL' | tail -10" }),
  screenshot: async ({ dataURL }) => {
    if (!dataURL) return { ok: false, error: 'no dataURL — call window.tlwoChat.capture() first' }
    const m = dataURL.match(/^data:image\/(\w+);base64,(.*)$/)
    if (!m) throw new Error('bad dataURL')
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1]
    const path = `/tmp/opencode/tlwo-screen-${Date.now()}.${ext}`
    await Bun.write(path, Buffer.from(m[2], 'base64'))
    return { ok: true, path, bytes: Math.floor(m[2].length * 0.75) }
  },
  readFile: async ({ path }) => {
    if (!path || path.includes('..')) throw new Error('bad path')
    return { ok: true, text: (await Bun.file(ROOT + '/' + path).text()).slice(0, 40000) }
  },
  listFiles: async ({ dir = 'src' }) => {
    if (dir.includes('..')) throw new Error('bad dir')
    const files = []
    for await (const f of new Bun.Glob(dir + '/**/*').scan(ROOT)) files.push(f)
    return { ok: true, files: files.slice(0, 300) }
  },
  // Read the LIVE game state / evaluate JS in the running Electron page via CDP.
  // This is what makes the chat genuinely agentic: real runtime evidence.
  cdp: async ({ expression }) => {
    if (!expression) throw new Error('expression required')
    const port = process.env.TLWO_CDP_PORT || 9223
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      const page = targets.find(t => t.type === 'page' && t.url.startsWith('app://'))
      if (!page) return { ok: false, error: 'no game page (is Electron running with --remote-debugging-port=9223?)' }
      const r = await fetch(page.webSocketDebuggerUrl.replace(/^ws/, 'http') + '/', { method: 'POST' }).catch(() => null)
      // Use a raw WS evaluation.
      const ws = new WebSocket(page.webSocketDebuggerUrl)
      return await new Promise((res) => {
        let id = 1, done = false
        const finish = (v, ok = true) => { if (done) return; done = true; try { ws.close() } catch {}; res({ ok, value: v }) }
        ws.onopen = () => ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }))
        ws.onmessage = (e) => {
          try {
            const m = JSON.parse(typeof e.data === 'string' ? e.data : e.data.toString())
            if (m.id === id) finish(m.result?.result?.value ?? m.result?.exceptionDetails?.text ?? m.error?.message ?? m.result, !m.result?.exceptionDetails && !m.error)
          } catch (err) { finish('cdp parse: ' + err.message, false) }
        }
        ws.onerror = (err) => finish('cdp ws error', false)
        setTimeout(() => finish('cdp timeout', false), 8000)
      })
    } catch (e) { return { ok: false, error: e.message } }
  },
  runtime: async () => tools.cdp({ expression: 'JSON.stringify(window.__runtimeState ? window.__runtimeState() : {noHook:true})' }),
  status: async () => {
    let messages = []
    try { messages = await api('get', `/api/session/${encodeURIComponent(sessionID)}/message`) } catch {}
    const list = Array.isArray(messages) ? messages : (messages?.data || [])
    return { ok: true, session: sessionID, messages: list.length, clients: clients.size }
  },
  'session/new': async () => {
    const s = await api('post', '/api/session', { title: 'TLWO live playtest' })
    sessionID = s.id; await Bun.write(sessionCache, sessionID)
    return { ok: true, session: sessionID }
  },
  'session/reply': async () => {
    const msgs = await api('get', `/api/session/${encodeURIComponent(sessionID)}/message?limit=5&order=desc&type=assistant`)
    const list = Array.isArray(msgs) ? msgs : (msgs?.data || [])
    const text = list.map(m => {
      const parts = m.content || m.parts || m.info?.parts || []
      return parts.filter(p => p.type === 'text').map(p => p.text).join('')
    }).filter(Boolean).join('\n---\n')
    return { ok: true, text: text.slice(-12000) || '(no assistant text yet)' }
  }
}

const clients = new Set()
let eventStream = null
function broadcast(msg) {
  const s = JSON.stringify(msg)
  for (const c of clients) { try { c.send(s) } catch {} }
}

// Stream OpenCode SSE events so the in-game chat shows live agent replies/tools.
async function startEventStream() {
  if (eventStream) return
  try {
    // Fetch via the CLI to inherit auth, asking for the raw event stream text.
    const p = Bun.spawn(['opencode', 'api', 'get', '/api/event'], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' })
    eventStream = p
    const reader = p.stdout.getReader(), dec = new TextDecoder()
    let buf = '', acc = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      let i
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2)
        const line = chunk.split('\n').find(l => l.startsWith('data:'))
        if (!line) continue
        try {
          const ev = JSON.parse(line.slice(5).trim())
          const pr = ev?.properties || {}
          if (ev.type === 'message.part.updated' && pr.part?.type === 'text') {
            const t = pr.part.text || ''
            // Only forward deltas for our session.
            if (pr.sessionID && pr.sessionID !== sessionID) continue
            if (t !== acc) { broadcast({ type: 'text', delta: t.slice(acc.length), text: t, done: false }); acc = t }
          } else if (ev.type === 'message.part.updated' && pr.part?.type === 'tool') {
            if (pr.sessionID && pr.sessionID !== sessionID) continue
            broadcast({ type: 'tool', name: pr.part.tool || 'tool', status: String(pr.part.state?.status || '').slice(0, 80) })
          } else if (ev.type === 'session.idle' && pr.sessionID === sessionID) {
            broadcast({ type: 'text', text: acc, done: true }); acc = ''
          }
        } catch {}
      }
    }
  } catch (e) { console.warn('[agent-bridge] events:', e.message) }
  finally { eventStream = null }
}
startEventStream()

const HOST = process.env.TLWO_AGENT_HOST || '127.0.0.1'
// This bridge exposes shell/readFile/eval. Loopback-only by default. Binding it
// to a non-loopback address (0.0.0.0, a LAN IP…) exposes RCE to the network, so
// that now requires an explicit opt-in flag as well as the host env var.
const LOOPBACK = HOST === '127.0.0.1' || HOST === 'localhost' || HOST === '::1'
if (!LOOPBACK && process.env.TLWO_AGENT_ALLOW_REMOTE !== '1') {
  console.warn(`[agent-bridge] refusing non-loopback host "${HOST}" — it exposes shell/eval to the network.`)
  console.warn('[agent-bridge] Set TLWO_AGENT_HOST=127.0.0.1 (default) or, only on a trusted network, TLWO_AGENT_ALLOW_REMOTE=1.')
  process.exit(1)
}
// Origins allowed to open the privileged WS. The game runs from the app://
// scheme (Electron), the file:// preview, or localhost (vite dev, :3000). Any
// other Origin is a random web page trying to reach loopback → reject, even with
// the token, so a leaked token URL is not enough on its own.
/** @param {string|null} origin @returns {boolean} */
function originAllowed(origin) {
  if (!origin) return true // same-origin / non-browser clients send no Origin
  try {
    const o = new URL(String(origin))
    if (o.protocol === 'app:' || o.protocol === 'file:') return true
    if ((o.hostname === '127.0.0.1' || o.hostname === 'localhost') && LOOPBACK) return true
    return false
  } catch (e) { return false }
}
const server = Bun.serve({
  port: PORT,
  hostname: HOST,
  fetch(req, srv) {
    const u = new URL(req.url)
    const authed = u.searchParams.get('token') === TOKEN
    if (u.pathname === '/health') return Response.json({ ok: true, clients: clients.size, authed })
    if (u.pathname === '/ws') {
      if (!authed) return new Response('unauthorized', { status: 401 })
      if (!originAllowed(req.headers.get('origin'))) return new Response('forbidden origin', { status: 403 })
      return srv.upgrade(req, { data: {} }) ? undefined : new Response('upgrade failed', { status: 400 })
    }
    return new Response('TLWO agent bridge · /ws?token=… · /health', { status: 200 })
  },
  websocket: {
    open(ws) {
      clients.add(ws)
      ws.send(JSON.stringify({ type: 'hello', session: sessionID, tools: Object.keys(tools) }))
    },
    close(ws) { clients.delete(ws) },
    async message(ws, raw) {
      let msg
      try { msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)) }
      catch { ws.send(JSON.stringify({ type: 'result', ok: false, error: 'bad json' })); return }
      try {
        if (msg.type === 'chat') {
          const r = await tools['session/prompt']({ text: msg.text, images: msg.images })
          ws.send(JSON.stringify({ type: 'result', ok: r.ok, data: r, for: 'chat' }))
          // Fetch the final reply shortly after the agent finishes.
          setTimeout(async () => {
            try {
              const r = await tools['session/reply']()
              ws.send(JSON.stringify({ type: 'text', text: r.text, done: true, final: true }))
            } catch {}
          }, 2500)
        } else if (msg.type === 'command') {
          const t = tools[msg.name]
          if (!t) throw new Error('unknown tool: ' + msg.name)
          const r = await t(msg.args || {})
          ws.send(JSON.stringify({ type: 'result', ok: r.ok !== false, data: r, id: msg.id }))
        } else if (msg.type === 'subscribe') {
          ws.send(JSON.stringify({ type: 'hello', session: sessionID, tools: Object.keys(tools) }))
        }
      } catch (e) {
        ws.send(JSON.stringify({ type: 'result', ok: false, error: e.message, id: msg.id }))
      }
    }
  }
})
console.log(`[agent-bridge] WS ws://127.0.0.1:${server.port}/ws  health http://127.0.0.1:${server.port}/health`)

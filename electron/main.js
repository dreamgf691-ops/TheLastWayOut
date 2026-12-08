// Electron shell for "The Last Way Out" (Ubuntu / Linux desktop).
// Serves the Vite build from a privileged app:// scheme so ES modules, dynamic imports and WebAudio work without file:// restrictions.
import { app, BrowserWindow, protocol, net, ipcMain, Menu, session } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'

const dist = path.join(import.meta.dirname, '..', 'dist')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
app.commandLine.appendSwitch('ignore-gpu-blocklist')
app.commandLine.appendSwitch('enable-gpu-rasterization')
// The local agent bridge speaks plain ws:// from the privileged app:// origin;
// Chromium treats that as mixed content unless explicitly allowed. Only relax
// this in dev (or with an explicit opt-in) — packaged builds stay strict.
if (!app.isPackaged || process.env.TLWO_ALLOW_INSECURE === '1') {
  app.commandLine.appendSwitch('allow-running-insecure-content')
}
// Sandbox policy: explicit TLWO_NO_SANDBOX wins. Otherwise keep the sandbox ON,
// but auto-detect the common Ubuntu/Debian case where Electron's chrome-sandbox
// helper is present yet not owned by root + setuid (Chromium aborts otherwise).
const envSandbox = process.env.TLWO_NO_SANDBOX
let noSandbox = envSandbox === '1'
if (!envSandbox && !app.isPackaged) {
  try {
    const helper = path.join(import.meta.dirname, '..', 'node_modules', 'electron', 'dist', 'chrome-sandbox')
    const st = fs.statSync(helper)
    const configured = st.uid === 0 && (st.mode & 0o4000) !== 0
    if (!configured) {
      noSandbox = true
      console.warn('[TLWO] chrome-sandbox is not setuid-root (uid=' + st.uid + ', mode=' + (st.mode & 0o7777).toString(8) + '); starting with --no-sandbox.')
      console.warn('[TLWO] Proper fix: sudo chown root:root "' + helper + '" && sudo chmod 4755 "' + helper + '"')
    }
  } catch (e) {
    noSandbox = true
    console.warn('[TLWO] Could not verify chrome-sandbox (' + e.message + '); starting with --no-sandbox.')
  }
}
if (noSandbox) app.commandLine.appendSwitch('no-sandbox')

// No corsEnabled on the privileged file-serving scheme: it would allow cross-origin reads.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

function createWindow() {
  // Window / taskbar icon: packaged builds carry icon.png inside resources;
  // dev uses the repo copy. BrowsersWindow's `icon` sets the window/taskbar
  // icon on Linux, app.dock covers the macOS dock. Without this the AppImage
  // showed a generic Electron icon.
  const iconCandidates = [
    path.join(import.meta.dirname, '..', 'build-assets', 'icon.png'),
    path.join(process.resourcesPath || '', 'icon.png')
  ]
  const iconPath = iconCandidates.find(p => { try { return fs.existsSync(p) } catch (e) { return false } })
  const win = new BrowserWindow({
    width: 1280, height: 720, minWidth: 800, minHeight: 500, backgroundColor: '#000000',
    title: 'The Last Way Out', autoHideMenuBar: true, fullscreenable: true,
    ...(iconPath ? { icon: iconPath } : {}),
    // Electron loads preload scripts through CommonJS even when the main
    // process is ESM (package.json type:module). A `.js` preload with `import`
    // throws "Cannot use import statement outside a module" and leaves the
    // game without its screenshot/quit bridge — keep it as .cjs.
    webPreferences: { preload: path.join(import.meta.dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  })
  // macOS dock icon (no-op elsewhere).
  if (process.platform === 'darwin' && app.dock && iconPath) { try { app.dock.setIcon(iconPath) } catch (e) {} }
  Menu.setApplicationMenu(null)
  // CSP is declared in index.html (allows loopback ws to the opt-in agent
  // bridge); do not strip response headers here — that left the game with no
  // CSP at all. `allow-running-insecure-content` below covers the app:// origin.
  // Hardening: the game never opens windows or leaves its own app:// origin.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://game/')) e.preventDefault() })
  win.webContents.on('will-attach-webview', (e) => e.preventDefault())
  win.loadURL('app://game/index.html')
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault() }
    // Live-fix loop: Ctrl/Cmd+R reloads the freshly rebuilt dist without closing
    // the window, so screen → chat → fix → refresh stays fast during playtests.
    // Dev-only: a packaged build must not let the player reload past game state.
    if (!app.isPackaged && input.key.toLowerCase() === 'r' && (input.control || input.meta)) { win.reload(); e.preventDefault() }
    if (!app.isPackaged && input.key === 'F12' && input.control) win.webContents.toggleDevTools()
  })
}

app.whenReady().then(() => {
  // Deny every permission request except what gameplay needs (mouse look, F11).
  const ALLOWED = new Set(['pointerLock', 'fullscreen'])
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(ALLOWED.has(permission)))
  session.defaultSession.setPermissionCheckHandler((wc, permission) => ALLOWED.has(permission))
  protocol.handle('app', (req) => {
    const u = new URL(req.url)
    // decodeURIComponent throws on malformed percent-encoding; an unhandled
    // throw inside a protocol handler is a hard load failure, so reject cleanly.
    let p
    try { p = decodeURIComponent(u.pathname) } catch (e) { return new Response('bad request', { status: 400 }) }
    if (p === '/' || p === '') p = '/index.html'
    // Resolve + relative containment (startsWith on a joined path is bypassable by
    // sibling directories whose name begins with the dist directory name).
    const file = path.resolve(dist, '.' + p)
    const rel = path.relative(dist, file)
    if (rel.startsWith('..') || path.isAbsolute(rel)) return new Response('forbidden', { status: 403 })
    // net.fetch rejects with ERR_FILE_NOT_FOUND for a missing asset, and a
    // rejected protocol handler surfaces as an unhandled load failure. Probe
    // first so optional files (e.g. packs.json) get a clean 404 instead.
    try {
      if (!fs.statSync(file).isFile()) return new Response('not found', { status: 404 })
    } catch (e) {
      return new Response('not found', { status: 404 })
    }
    return net.fetch(pathToFileURL(file).toString())
  })
  ipcMain.on('quit', () => app.quit())
  ipcMain.handle('tlwo-capture', async () => {
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0]
    if (!win) return null
    const img = await win.webContents.capturePage()
    return img.toDataURL()
  })
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', () => app.quit())

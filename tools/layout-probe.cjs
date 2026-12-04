// Electron main used by tools/layout-check.js. Loads one URL in a window of an
// exact content size, runs the in-page probe, prints one JSON line, exits.
//   electron tools/layout-probe.cjs '{"url":"…","w":844,"h":390,"wait":5000}'
const { app, BrowserWindow } = require('electron')
// A headless / CI machine often has no usable EGL/GPU. Software GL (SwiftShader)
// still rasterises the 2D page for these measurements, and --no-sandbox lets it
// start where the SUID helper is not configured. Both are safe here: this is a
// throwaway measurement window, not the shipped app.
const NO_GPU = process.env.TLWO_PROBE_SOFTWARE === '1'
for (const [a, b] of NO_GPU
  ? [['ozone-platform', 'x11'], ['disable-gpu'], ['disable-software-rasterizer', ''], ['no-sandbox', ''], ['enable-unsafe-swiftshader', '']]
  : [['ozone-platform', 'x11'], ['use-gl', 'angle'], ['use-angle', 'gl-egl'], ['disable-gpu-sandbox', ''], ['ignore-gpu-blocklist', '']]) app.commandLine.appendSwitch(a, b || undefined)
if (NO_GPU) app.commandLine.appendSwitch('in-process-gpu')
const job = JSON.parse(process.argv[process.argv.length - 1])

// Runs inside the page. Shows the touch HUD, then measures every touch button
// against the viewport, the other HUD blocks and each other.
const PROBE = `(() => {
  const $ = (i) => document.getElementById(i)
  $('touch').classList.remove('hidden'); $('hud').classList.remove('hidden'); $('hud').style.display = 'block'
  $('objective').classList.add('show'); $('objective').style.opacity = 1; $('objective-t').textContent = 'Find the way back to the highway'
  const W = innerWidth, H = innerHeight
  const R = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom } }
  const boxes = { minimap: R($('minimap-w')), objective: R($('objective')), joy: R($('joy')), compass: R($('compass')) }
  const btn = [...document.querySelectorAll('#touch button')].map((b) => ({ id: b.id.replace('b-', ''), ...R(b) })).filter((b) => b.w > 0)
  const hit = (a, b) => a.x < b.r - 1 && a.r > b.x + 1 && a.y < b.b - 1 && a.b > b.y + 1
  const problems = []
  for (const b of btn) {
    if (b.x < 0 || b.y < 0 || b.r > W || b.b > H) problems.push(b.id + ' off-screen')
    if (b.w < 43.5) problems.push(b.id + ' smaller than 44px (' + Math.round(b.w) + ')')
    for (const [n, bx] of Object.entries(boxes)) if (hit(b, bx)) problems.push(b.id + ' overlaps ' + n)
  }
  for (let i = 0; i < btn.length; i++) for (let j = i + 1; j < btn.length; j++) {
    const a = btn[i], b = btn[j]
    const d = Math.hypot((a.x + a.w / 2) - (b.x + b.w / 2), (a.y + a.w / 2) - (b.y + b.w / 2))
    if (d < (a.w + b.w) / 2 - 2) problems.push(a.id + ' overlaps ' + b.id)
  }
  return { size: W + 'x' + H, buttons: btn.length, problems }
})()`

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: job.w, height: job.h, useContentSize: true, show: true, webPreferences: { backgroundThrottling: false } })
  await w.loadURL(job.url)
  await new Promise((r) => setTimeout(r, job.wait || 5000))
  let out
  try { out = await w.webContents.executeJavaScript(PROBE) } catch (e) { out = { error: String(e && e.message || e) } }
  console.log('LAYOUT ' + JSON.stringify(out))
  app.exit(0)
})

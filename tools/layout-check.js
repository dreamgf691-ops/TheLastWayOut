// Rendered layout check for the touch HUD.
//   bun tools/layout-check.js            build to a temp dir, test every size, clean up
//   bun tools/layout-check.js --dist dist   reuse an existing build
//   bun tools/layout-check.js --sizes 640x360,915x412
// Why this exists: the static CSS checks in unit-check.js cannot see specificity
// fights, so three layout bugs shipped (buttons off-screen, over the joystick,
// over the compass). This renders the real page in Electron and measures it.
// Electron sometimes hangs on startup at a given size, so each size runs in its
// own process with a timeout and one retry. Not part of `bun run test` (needs a
// display); run it with `bun run test:layout`.
import { createRequire } from 'node:module'
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile, stat, rm, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, extname, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const args = process.argv.slice(2)
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback }
const SIZES = (opt('--sizes', '640x360,844x390,915x412,960x400,1180x820')).split(',').map((s) => s.split('x').map(Number))
const TIMEOUT = Number(opt('--timeout', 45000))
const require = createRequire(import.meta.url)
const electronBin = require('electron')

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg' }
function serve(dir) {
  const server = createServer(async (req, res) => {
    try {
      let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
      if (p === '/' || p === '\\') p = '/index.html'
      const file = join(dir, p)
      if (!file.startsWith(dir)) { res.writeHead(403).end(); return }
      if (!(await stat(file)).isFile()) throw new Error('nf')
      res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' })
      res.end(await readFile(file))
    } catch { res.writeHead(404).end('not found') }
  })
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)))
}

function probe(url, w, h) {
  return new Promise((ok) => {
    // TLWO_PROBE_SOFTWARE=1 runs the probe on software GL (headless CI / no EGL).
    const childArgs = [join(ROOT, 'tools', 'layout-probe.cjs'), JSON.stringify({ url, w, h, wait: 5000 })]
    const spawnArgs = process.env.TLWO_PROBE_SOFTWARE === '1' ? ['--no-sandbox', ...childArgs] : childArgs
    const child = spawn(electronBin, spawnArgs, { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    const timer = setTimeout(() => { child.kill('SIGKILL'); ok(null) }, TIMEOUT)
    child.stdout.on('data', (d) => { out += d })
    child.on('exit', () => { clearTimeout(timer); const m = out.match(/LAYOUT (.*)/); ok(m ? JSON.parse(m[1]) : null) })
  })
}

let tmp = null, server = null, failed = false
try {
  let dist = opt('--dist', null)
  if (dist) dist = resolve(ROOT, dist)
  else {
    tmp = await mkdtemp(join(tmpdir(), 'tlwo-layout-'))
    dist = tmp
    console.log('building to', dist)
    execFileSync(join(ROOT, 'node_modules', '.bin', 'vite'), ['build', '--outDir', dist, '--emptyOutDir'], { cwd: ROOT, stdio: 'ignore' })
  }
  server = await serve(dist)
  const url = `http://127.0.0.1:${server.address().port}/index.html?nosplash&auto`
  for (const [w, h] of SIZES) {
    let r = null
    for (let attempt = 1; attempt <= 2 && !r; attempt++) r = await probe(url, w, h)
    if (!r) { console.log(`${w}x${h}  TIMEOUT (electron did not start twice)`); failed = true; continue }
    if (r.error) { console.log(`${w}x${h}  ERROR ${r.error}`); failed = true; continue }
    const ok = r.problems.length === 0
    if (!ok) failed = true
    console.log(`${r.size.padEnd(9)} ${ok ? 'OK' : 'FAIL'}  ${r.buttons} buttons${ok ? '' : '  → ' + r.problems.join('; ')}`)
  }
} finally {
  if (server) server.close()
  if (tmp) await rm(tmp, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)

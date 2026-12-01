import { defineConfig } from 'vite'

// The Content-Security-Policy lives in index.html, which is the single source of
// truth (and what the unit tests validate). There is exactly one CSP, in every
// build mode.

// Strip <!--DEVONLY-->…<!--/DEVONLY--> blocks from the production HTML. These
// are developer-only elements (agent chat bubble, model gallery screen) that
// must not ship in an APK/installer build. Dev keeps them so the tools work.
// Also drops the loopback agent-bridge websocket from the production CSP, since
// the bridge is a dev-only tool and the game never connects to it in a release.
const devOnlyStrip = () => ({
  name: 'tlwo-devonly-strip', apply: 'build',
  transformIndexHtml: (html) =>
    html
      .replace(/<!--DEVONLY-->[\s\S]*?<!--\/DEVONLY-->/g, '')
      .replace(/\s*ws:\/\/127\.0\.0\.1:49375\s*ws:\/\/localhost:49375/g, '')
})

export default defineConfig({
  plugins: [devOnlyStrip()],
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2020',
    // Warn on genuinely oversized app chunks instead of masking the signal.
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Split heavy, rarely-changing libraries into cacheable vendor chunks.
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'vendor-three'
          if (id.includes('node_modules/cannon-es')) return 'vendor-physics'
          if (id.includes('node_modules/@fontsource')) return 'vendor-fonts'
        }
      }
    }
  },
  server: { host: '0.0.0.0', port: 3000 }
})

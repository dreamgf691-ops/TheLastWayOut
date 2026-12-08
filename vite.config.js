import { defineConfig } from 'vite'
import { stripDevOnly } from './tools/csp-strip.js'

// The Content-Security-Policy lives in index.html, which is the single source of
// truth (and what the unit tests validate). There is exactly one CSP, in every
// build mode.
//
// stripDevOnly() removes developer-only markup (agent chat bubble, model
// gallery) and the loopback agent-bridge WebSocket from the production CSP. It
// is a pure function in tools/csp-strip.js so unit-check.js can test it without
// a bundler. Dev keeps both so the tools work.
const devOnlyStrip = () => ({
  name: 'tlwo-devonly-strip', apply: 'build',
  // Keep the agent UI + loopback ws only in an explicit local-agent build.
  // `bun run live` sets VITE_TLWO_AGENT=1; release builds stay stripped.
  transformIndexHtml: (html) => stripDevOnly(html, { keepDev: process.env.VITE_TLWO_AGENT === '1' })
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

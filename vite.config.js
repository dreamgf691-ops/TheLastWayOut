import { defineConfig } from 'vite'

// Strict CSP, injected for production builds only so the dev server (HMR over
// websocket / inline preamble) keeps working. The game ships one module script,
// no inline scripts, and loads everything from its own origin.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'", // no inline style="" attributes anywhere: styling is classes or CSSOM calls
  "img-src 'self' data: blob:",
  "media-src 'self' blob: data:",
  "font-src 'self' data:",
  // Loopback WS to the local agent bridge (bun tools/agent-bridge.js), so the
  // in-game chat can reach it from the privileged app:// origin.
  "connect-src 'self' blob: data: ws://127.0.0.1:49375 ws://localhost:49375",
  "object-src 'none'", "base-uri 'none'", "form-action 'none'"
].join('; ')
const cspPlugin = () => ({
  name: 'tlwo-csp', apply: 'build',
  transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n<meta http-equiv="Content-Security-Policy" content="${CSP}" />`)
})

export default defineConfig({
  plugins: [cspPlugin()],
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

// Build-time HTML transforms for the production bundle.
//
// Two things must never reach a shipped build:
//   1. <!--DEVONLY-->…<!--/DEVONLY--> blocks (agent chat bubble, model gallery),
//   2. the loopback agent-bridge WebSocket in the CSP (the game never connects
//      to it in release; leaving it in widens connect-src for no reason).
//
// Both transforms are pure string functions so unit-check.js can test them
// without a bundler. The CSP rewrite works on the policy text, not on a single
// exact spelling of the source list, so it survives reordering and whitespace
// changes that the old literal match silently missed.

/**
 * Remove every `ws://…` source from the Content-Security-Policy meta tag.
 * Only ws:// sources are touched; https/data/blob/self are left as-is.
 * @param {string} html
 * @returns {string}
 */
export function stripLoopbackCsp(html) {
  return html.replace(
    /(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/,
    (all, open, policy, close) => open + policy.replace(/\s*ws:\/\/[^\s;"]+/g, '') + close
  )
}

/**
 * Full production transform: drop DEVONLY blocks, then loopback ws sources.
 * `keepDev` is the explicit local-agent build (`VITE_TLWO_AGENT=1`, used by
 * `bun run live`): it keeps the dev UI/ws and stamps the document so the unit
 * gate can tell this is an intentional dev build, not a leaky release.
 * @param {string} html
 * @param {{ keepDev?: boolean }} [opts]
 * @returns {string}
 */
export function stripDevOnly(html, { keepDev = false } = {}) {
  if (keepDev) {
    if (/name="tlwo-agent-build"/.test(html)) return html
    return html.replace('</head>', '  <meta name="tlwo-agent-build" content="1">\n</head>')
  }
  return stripLoopbackCsp(
    html.replace(/<!--DEVONLY-->[\s\S]*?<!--\/DEVONLY-->/g, '')
  )
}

# Agent chat from the game on an Android phone

The in-game AGENT bubble talks to a local bridge on your dev machine. It is a
**development tool**: release builds (`bun run build`, `dist`, `dist:apk`) strip
the bubble and the loopback WebSocket from the CSP, and debug hooks (`?dev=1`,
`window.__G`) require a build-time dev flag. A shipped APK therefore never opens
a shell-capable socket.

## Supported path: phone browser + Vite dev server

1. Start the dev server on the PC (it binds `0.0.0.0:3000`):
   ```sh
   bun run dev
   ```
2. Start the bridge:
   ```sh
   bun tools/agent-bridge.js
   ```
   It listens on `ws://127.0.0.1:49375/ws` and checks `http://127.0.0.1:49375/health`.
   On startup it prints a **token** (also saved to `/tmp/opencode/tlwo-agent-token.txt`).
   The bridge exposes shell/readFile, so it rejects any connection without this token.
   Lazily set one yourself with `TLWO_AGENT_TOKEN=… bun tools/agent-bridge.js`.

3. With the phone connected by USB, reverse both ports so the phone's own
   localhost reaches your PC:
   ```sh
   adb reverse tcp:3000 tcp:3000
   adb reverse tcp:49375 tcp:49375
   ```
   Verify the bridge from the phone: open `http://127.0.0.1:49375/health`.

4. On the phone, open the dev server with the token:
   ```
   http://localhost:3000/?devtoken=<token-from-bridge>
   ```
   Use the exact token the bridge printed. The AGENT bubble (draggable) then
   connects to `ws://127.0.0.1:49375/ws?token=<token>` and reaches your PC.

Opening the game without `?devtoken=` keeps the agent chat disabled. In a dev
build the token is remembered in `localStorage` (`tlwo_agent_token`); clear it
with `localStorage.removeItem('tlwo_agent_token')` when you no longer need it.

## Desktop app: `bun run live`

`bun run live` builds with `VITE_TLWO_AGENT=1`, which keeps the agent UI and the
loopback `ws` CSP entry for this local build only (and stamps the HTML with
`<meta name="tlwo-agent-build" content="1">`). It also starts the bridge restart
loop and launches Electron. Pass `?devtoken=` in the window URL exactly as above.
Do not redistribute a `VITE_TLWO_AGENT=1` build: it intentionally contains the
debug hooks. A plain `bun run build` / `bun run start` stays stripped.

## LAN (opt-in, trusted networks only)

The default dev CSP only allows loopback `ws`. To use a PC's LAN IP instead:

1. Add that exact origin to `connect-src` in `index.html` (dev only).
2. Start the bridge with `TLWO_AGENT_HOST=0.0.0.0 TLWO_AGENT_ALLOW_REMOTE=1`.
3. Type the URL (`ws://192.168.1.10:49375/ws`) into the chat's **server** field
   and tap ↻ (or press Enter).

## Not supported

An installed release APK with `?devtoken=`. The production build removes the
bridge markup and `ws` CSP source, and Capacitor's WebView blocks cleartext
`ws://` from the `https` app origin (`allowMixedContent: false`). Use the
dev-server path above when testing on a phone.

## What you can do from the phone

- Chat naturally with the agent (it can read files, edit code, run tools).
- Tap 📷 to attach a screenshot of the phone's game view so the agent sees exactly
  what you see.
- Use BUILD / TEST buttons to rebuild and verify.

Notes: `adb reverse` is undone by `adb reverse --remove-all` or unplugging the
phone. Re-run it after reconnecting. If the bubble says "connecting…" forever,
check `/health` and that the token in the URL matches the bridge.

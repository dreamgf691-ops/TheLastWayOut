# Agent chat from the game on an Android phone

The in-game AGENT bubble talks to a local bridge on your dev machine. On a phone,
`127.0.0.1` points at the phone, so use **ADB reverse** to forward the port.

## One-time setup (dev machine)

1. Start the bridge:
   ```sh
   cd /home/nishu/Techstack/codes/TheLastWayOut
   bun tools/agent-bridge.js
   ```
   It listens on `ws://127.0.0.1:49375/ws` and checks `http://127.0.0.1:49375/health`.

2. With the phone connected by USB, reverse the port so the phone's own
   localhost reaches your PC:
   ```sh
   adb reverse tcp:49375 tcp:49375
   ```
   Verify: `adb shell curl http://127.0.0.1:49375/health` (or just open the game).

3. Launch the installed APK. The AGENT bubble (draggable) connects to
   `ws://127.0.0.1:49375/ws` by default, which now reaches your PC.

## Alternative (no USB / LAN)

If the phone is on the same Wi‑Fi, find your PC's LAN IP (`ip addr | grep inet`)
and open the AGENT panel, then type the bridge URL into the **server** field at
the top, e.g.:

```
ws://192.168.1.10:49375/ws
```

Tap the ↻ button (or press Enter) to reconnect. The URL is remembered in
localStorage, so it survives restarts. Make sure the bridge binds to `0.0.0.0`
if connecting over LAN (set `TLWO_AGENT_HOST=0.0.0.0` when starting it).

## What you can do from the phone

- Chat naturally with the agent (it can read files, edit code, run tools).
- Tap 📷 to attach a screenshot of the phone's game view so the agent sees exactly
  what you see.
- Use BUILD / TEST buttons to rebuild and verify.

Notes: `adb reverse` is undone by `adb reverse --remove-all` or unplugging the
phone. Re-run it after reconnecting. If the bubble says "connecting…" forever,
check `/health` and that the URL in the field is correct.

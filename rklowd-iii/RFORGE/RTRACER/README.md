# RTRACER — Execution Trace UI for RCODE / RDRAGON / RENJIN

RTRACER is the official name Rizal gave on January 1, 2027 for the Execution Trace UI across all seats:
the expanded **Execution Trace Drawer**, the collapsed **Live Status Pill** (THUNDR SHELL — LIVE banner),
and the iOS Live Activity. It ships in two styles: the **GHOSTMACHINE green-bracket** frame and the
**fluid borderless starfield**.

Built as a standalone, zero-dependency web component: HTML + CSS + vanilla JS, no CDN, no network fonts
(system monospace stack, which picks up RFONT where it is installed).

## Files

| File | Purpose |
|---|---|
| `rtracer.html` | Demo page hosting a collapsed pill and an expanded drawer; `?mode=minimal` shows the minimal line |
| `rtracer-renjin.html` | Minimal RTRACER line embedded in a recreation of the live RENJIN .RZL one-file shell; sample data labeled SIMULATION |
| `rtracer.js` | The `<r-tracer>` custom element and the `window.RTRACER` API |
| `rtracer.css` | Both themes (`theme-bracket`, `theme-fluid`) and responsive layout |
| `rtracer-state.json` | Example state (4/5 proved, verify_ack active, BUNI frame pending) |
| `rtracer-state.schema.json` | JSON Schema for the state contract (`rzl.rtracer.state.v1`) |
| `rtracer_snapshot_adapter.py` | Read-only mapper from the RMCP snapshots into the RTRACER state |
| `rtracer-state.snapshot.json` | Output of the adapter on the Neo (snapshot, not live) |

## Rizal's January 1, 2027 direction

- **No gated steps.** Gated steps and the approval card were removed at Rizal's request on January 1, 2027.
  Steps go straight through **pending → active → done**.
- **UNLI TURBO is permanent.** There is no TURBO OFF and no PAUSE. The pill and drawer header show
  **⚡ UNLI TURBO**. Polling runs every **2 s** and never pauses when the tab or webview is hidden.
  `setState` applies instantly; `RTRACER.stream(url)` takes Server-Sent Events and
  `postMessage({type:"rtracer:setState", state})` pushes from a host shell, both instantly.
- **RTRACER has no limitations.** No buffer or line caps, no trimming, no FEWER LINES control, no
  rate caps, and no TTL stale downgrade. Every seat, step, leg and feed line is shown in full, and
  hashes are shown in full. Very long feeds are windowed (virtualized) for rendering only; every line
  stays in the buffer and scrolling reveals it. The schema records `"limits": "none"`.
- **Proof rule kept:** a step shows **done** only when its proof hash is present (`ack_sha256`, or
  `frame_sha256` for `capture_buni`). A step that claims done without its hash stays **active**.
  `capture_buni` shows `frame_proof_owed` until a frame hash exists.
- **Data safety kept:** RTRACER never reads tokens. The adapter refuses `.relay_token`, `token.txt`
  and protected folders. A fail-closed filter drops secret-named keys and redacts secret-looking
  strings (bearer values, JWTs, key blocks, `token=…`) in every displayed field and feed line.
  `shell`/`cmd` fields are dropped and never displayed. The detail pane always shows
  `token_present false · never read by RTRACER`.
- Backend signing and minting rules are unchanged and stay outside RTRACER's scope; RTRACER only displays state.

## Views

1. **Live Status Pill** (collapsed): ⚡ THUNDR awake, `n/5 done`, purple progress bar, breathing three dots
   plus the NOW line (e.g. `KROG → 17e · verifying ack · heartbeat 3s ago`), 🟢/🟡 dots for Vercel relay,
   17e rpipe, parcel and ack, the Micro Fly app list, and the SIMULATION / LIVE badge.
   Buttons: ▶ PROBE NOW, Expand activity, ⚡ UNLI TURBO (badge), Force Poll, CLEAR BUFFER, theme switch.
2. **Execution Trace Drawer** (expanded, master–detail): header with RTRACER · THUNDR SHELL — LIVE,
   IN PROGRESS / DONE badge, SIMULATION/LIVE badge, ⚡ UNLI TURBO, elapsed time, theme switch and close ✕.
   Sub-line: queue, acks, accepted, heartbeat age, entry_sha, poll 2s. Then the RCODE WEB controls and the
   lane dropdown **RENJIN TURBO RZL ▾** (KROG, THUNDR, GEMINI, MUSE), the `NOW ▶` line with HOLDING badge
   and progress bar. Left **step rail**: the five keyed steps `probe_17e`, `fix_poller`, `run_probe`,
   `verify_ack`, `capture_buni` with pending ·, active spinner, done ✓ and elapsed time per step.
   Right **detail pane** for the selected step: status, op, seat, SPACE-RID, mode, lane, token_present,
   freshness, command (read-only), bytes in/out, exit code, full ack_sha256 / frame_sha256, `file://` receipt,
   and the monospace output. Below: the live feed with timestamped NOW / FEED / LIVE badges, newest first.
   Choosing **RENJIN TURBO RZL** opens the **Micro Fly version registry** (amber [update] flags) and the
   RMCP seat list.
3. **Themes:** `bracket` draws the neon-green corner brackets on black starfield; `fluid` removes all
   borders and boxes, floats text over the starfield and draws the rail as a glowing emerald ribbon with beads.
4. **Responsive:** under 760 px the rail stacks above the detail pane (phone portrait); at 760 px and up
   the drawer is two-pane.

## Minimal mode (RENJIN .RZL)

The full drawer remains the backend view. When RTRACER is fused with the RENJIN RZL model, use the minimal line:

    <r-tracer mode="minimal"></r-tracer>

    RTRACER.setMode("minimal");   // or element.setMode("minimal")
    RTRACER.setMode("full");      // restore the normal Live Status Pill

Open `rtracer.html?mode=minimal` to preview the line by itself, or `rtracer-renjin.html` to see it embedded.
An indigo dot (#6366f1) pulses every 1.2 s with a soft glow. With `prefers-reduced-motion: reduce`, it uses a slow fade instead.
The line crossfades through the NOW/FEED updates about every 1.8 s, and immediately shows any new event.
Repeated polls with unchanged data do not interrupt the rotation. The minimal line has no box or border, keeps the whole feed buffer, and follows the same UNLI TURBO 2 s polling and proof-hash rules.
Tapping the line opens the full drawer; closing the drawer returns to the minimal line.

`rtracer-renjin.html` reuses the frame, starfield and typography of the live RSHELL RENJIN page
(`RIZALEON/rizal.pw`, `rtor/rcryptoforge-live/20261122-v1/shell/RSHELL-RENJIN.html`) along with the stats shown in the phone reference.
It is a local read-only demo. Add the `renjin` attribute to an `<r-tracer>` in demo mode to seed it with simulated RENJIN updates.
Both pages accept `?src=<state url>` and `?stream=<sse url>`.

## API

```js
RTRACER.load("rtracer-state.json");   // fetch now, then every 2 s (UNLI TURBO), keeps polling when hidden
RTRACER.setState(obj);                // apply instantly
RTRACER.stream("/rtracer/events");    // optional Server-Sent Events, each message a full state object
RTRACER.startDemo();                  // built-in demo animating the 5 steps
RTRACER.setMode("minimal");           // minimal line; "full" restores the pill
RTRACER.setTheme("fluid");            // or "bracket"
RTRACER.expand(); RTRACER.collapse();
RTRACER.probeNow(); RTRACER.forcePoll(); RTRACER.clearBuffer();
RTRACER.getState(); RTRACER.getDerived();
RTRACER.redact(text);                 // the secret filter
```

If the source cannot be read and nothing has loaded yet, the component runs the built-in demo and shows
the **SIMULATION** badge. A file snapshot shows **SIMULATION · SNAPSHOT**. Only a source that sends
`"simulated": false` (and not `"snapshot": true`) shows **LIVE**.

Demo page query options: `?mode=minimal`, `?theme=fluid`, `?only=pill|drawer`, `?view=registry`, `?src=<url>`,
`?stream=<sse url>`, `?select=<step key>`, `?layout=two`.

## Snapshot adapter

```sh
python3 rtracer_snapshot_adapter.py --out rtracer-state.live.json            # once
python3 rtracer_snapshot_adapter.py --watch 2 --out rtracer-state.live.json  # refresh every 2 s
```

It reads, without modifying, `bridge-mcp-hookup/rmcp-unified-connector/thundr-widget-state.json`,
`bridge-mcp-hookup/rcode-mcp-bridge/adapter/shell_routes.json`, and `adapter/shell_spool/` if it exists.
It maps seats, ledger head (entry_sha), spool counters and generated_utc (last_heartbeat). The snapshot
carries no per-step ack/frame hashes, so mapped steps stay pending unless a real receipt hash is present.
The output is marked `"simulated": true, "snapshot": true`. Serve the folder over HTTP (for example
`python3 -m http.server`) because `fetch` of local files is restricted under `file://`.

## Integration notes

**RDRAGON WindowShell / webview.** Load `rtracer.css` and `rtracer.js`, then place
`<r-tracer theme="bracket"></r-tracer>` above the composer for the pill, or `expanded="true"` for the drawer.
Push state from the host with `RTRACER.setState(state)` or
`webView.evaluateJavaScript("RTRACER.setState(" + json + ")")`, or post
`{type:"rtracer:setState", state}` into the webview. Use `theme="fluid"` for the starfield style.

**RCODE WEB / GHOSTMACHINE pages.** Drop the same two files next to the page and mount
`<r-tracer src="rtracer-state.live.json">`. The controls mirror the RCODE WEB live panel
(PROBE NOW, Expand activity, ⚡ UNLI TURBO, Force Poll, CLEAR BUFFER, lane dropdown, NOW ▶ line, badged feed)
without PAUSE.

**RENJIN shell.** Embed `<r-tracer mode="minimal" src="rtracer-state.live.json"></r-tracer>` directly under the prompt in the existing RENJIN .RZL shell, or serve `rtracer-renjin.html`. Tapping the minimal line opens the full backend drawer.

**Future SwiftUI / ActivityKit Live Activity mapping.**

| RTRACER field | Live Activity |
|---|---|
| `now_line` + derived active step | Lock Screen / Dynamic Island title line, breathing dots |
| derived `done/steps.length` | `4/5 done` and progress bar |
| `indicators.*` | 🟢/🟡 relay, rpipe, parcel, ack dots |
| `steps[].ack_sha256` / `frame_sha256` | step ✓ only when present |
| `last_heartbeat` | "heartbeat Ns ago" text |
| constant | ⚡ UNLI TURBO badge |

Attributes: run_id, title. ContentState: now_line, steps[{key,label,status,proof}], indicators, registry summary.
Updates arrive by ActivityKit push; the Live Activity only displays and never signs.

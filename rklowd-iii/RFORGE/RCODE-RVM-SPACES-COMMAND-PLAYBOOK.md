# RCODE & RVM Spaces & Commands Playbook (Neo + iPhone 17e)

## 1. Built-In Commands Verified in `RCODE-PR10` (`RmcpRelayPoller.swift` & `ContentView.swift`)
**RMCP chat commands (active on iPhone 17e `42.9.80`; staged in `RCODE-PR10` source for Neo rebuild):**
- `rmcp` / `rmcp status` — Carrier status, poll count, token presence (never prints secret).
- `rmcp poll` / `rmcp sync` — Immediate pull from `https://relay.rizal.pw/rtor/inbox` + `GET ?file=` + `POST /rtor/ack`.
- `rmcp rtor` — RTOR relay envelope status.
- `rmcp on` / `rmcp off` — Toggle background relay poller.
- `rmcp token status` / `rmcp clear token` / `rmcp clear url` — Keychain / URL management.
- `rmcp log` — Recent poll & ingest trace.

**RVM chat commands (`RVMChat.reply` in `ContentView.swift`):**
- `rvm status` / `rvm version` / `rvm web` / `rvm win list` / `rvm shot` / `rvm boot` / `/rvm <cmd>`

## 2. All Reachable Online & Offline Spaces
### Non-GitHub (Independent)
1. **Vercel Relay:** `https://relay.rizal.pw/health` (Bearer `GET /rtor/inbox`, `POST /parcel`, `POST /rtor/ack`, `/rtor/acks` `401` fail-closed).
2. **Vercel API:** `https://api.rizal.pw/api/v1/health` (unified RTOR/RMAIL/autotranscript API).
3. **UD / IPFS (`.limo`):** `https://frankensteinrizal.unstoppable.limo/` (`HTTP 200`; bare `.unstoppable` DNS empty on `@1.1.1.1`).
4. **Muse Space (`rcode-web`):** `https://muse.ai/s/rcode-web-xpxv6xxxa1gkzxixz/vazDMVc9XyI7klNM9yY7M7tj4R1wS3q_Hq9XM9VCw-Q` (`HTTP 200`).
5. **Google Drive (`RKLOWD/RFORGE`):** folder `1U3aQnwPnzCtuJsFcfXaQd1N_7tXDLeEg` (`charlesmarcum@gmail.com`).

### GitHub / Pages
6. **`rizal.pw` & `rizal.info`:** scrubbed feed `f335fe5fb9…` (convertible to Vercel when DNS moves).
7. **`RSHELL-RENJIN.html`:** `https://rizaleon.github.io/RENJIN-CRYPTOBOT-AI/renjin-complete-build/rshell/RSHELL-RENJIN.html`.
8. **`RFORGE` Pages Mirror:** `https://rizaleon.github.io/RENJIN-CRYPTOBOT-AI/rklowd-iii/RFORGE/RFORGE.html` (`c4cb399`).

### Offline / Local (Neo, 17e, Pixel 3a)
- **Neo:** `:8760` (`ЯWALET`), `:8765` (`rcode-mcp-bridge`, auth-on), `:8799` (local relay), `:8977` (webseed), `:8978` (WebTorrent), `serve-rforge.sh` (`127.0.0.1:8787`), Kubo `0.36.0`.
- **iPhone 17e (`42.9.80`):** Dropbox `Documents/ЯLAB/RKLOWD/RKLOWD-RBRIDGE-DROPBOX/17e/` + outbound `rpipe` poller.
- **Pixel 3a (`pixel-ubuntu`):** `~/RKLOWD/RFORGE/`, `ssh -L 8787:127.0.0.1:8787 pixel-ubuntu` (`PIXEL-RVM :6330` untouched).

## 3. Honest Editing / Modification Limits
- **Directly via `RCODE` chat today:** RMCP status/poll/sync, RVM commands, local allowlisted `type_text` / `press_enter` (`<= 200` chars) routed via `rmcpMessage` → `ContentView.handleInboundRmcpMessage`.
- **Editing online spaces directly:** Done through Neo's authenticated tools (`rmcp-unified-connector` MCP, `gh` keyring for GitHub, `gdrive` CLI for Drive, Bearer token for Vercel `relay.rizal.pw`). `RCODE` itself does **not** hold arbitrary shell/GitHub/Drive write tokens or raw signing keys (`simulated: false`, `signed: false`, `auto_signed: false`, `promoted: false`).
- **Chrome extension `6648569bd1e048541e37591363fb33912657b12864394c0e0f8d40da96ae1d44`:** Not bound to this session; cannot inspect extension tabs.

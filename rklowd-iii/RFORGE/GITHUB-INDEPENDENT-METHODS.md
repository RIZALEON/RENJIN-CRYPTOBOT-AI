# GitHub-Independent Serving Methods (3-of-5 Verified Matrix)

**Verdict:** Agreed — **3 of 5** public endpoints stay up if GitHub is down:
1. `https://relay.rizal.pw/health` — **YES (Vercel)**
2. `https://api.rizal.pw/api/v1/health` — **YES (Vercel)**
3. `https://rizal.pw/` — **NO** right now (GitHub Pages; convertible to Vercel when DNS moves)
4. `https://rizal.info/` — **NO** right now (GitHub Pages; convertible to Vercel when DNS moves)
5. `https://frankensteinrizal.unstoppable.limo/` — **YES (UD / IPFS `.limo`)**

## Exact Method per Device
- **MacBook Neo (`42.9.79`, GREEN):**
  ```sh
  # Serve RFORGE locally on loopback
  sh ~/Desktop/RKLOWD/RFORGE/serve-rforge.sh   # http://127.0.0.1:8787/RFORGE.html
  # Check local non-GitHub stack
  curl -sS -o /dev/null -w "8760=%{http_code} 8977=%{http_code}\n" http://127.0.0.1:8760/ http://127.0.0.1:8977/
  # Verify all public endpoints & ledger
  python3 ~/Desktop/RKLOWD/bridge-mcp-hookup/renjin-turbo-unified/renjin_turbo.py status
  # When deploying off-GitHub (after installing/logging into Vercel CLI):
  vercel --prod
  ```
- **iPhone 17e (`42.9.80` / `rmcp-17e-relay-1.1.0`, GREEN):**
  - Already installed and live-verified (not just pending).
  - Uses outbound Bearer HTTPS polling against `https://relay.rizal.pw` (`GET /rtor/inbox` -> `GET ?file=` -> `POST /rtor/ack`) over 5G/Wi-Fi, posting `rmcpMessage` into BUNI UI with frame proof SHA-256. Does **not** use retired `:8900`.
- **Pixel 3a (`42.9.73` / `pixel-ubuntu`, GREEN, `PIXEL-RVM :6330` untouched):**
  ```sh
  # On Pixel (inside SSH), serve RFORGE on loopback only:
  ssh pixel-ubuntu "sh ~/RKLOWD/RFORGE/serve-rforge.sh"
  # On Neo, forward loopback to inspect Pixel's RFORGE in a browser:
  ssh -L 8787:127.0.0.1:8787 pixel-ubuntu
  # Open http://127.0.0.1:8787/RFORGE.html
  ```
- **Moto g 5G (`vc4373`, AMBER — ADB currently offline):**
  - Runs `ud-keepalive:8796` and `rweb-sync-handler` syncing directly to `https://relay.rizal.pw` and `https://api.rizal.pw` (no `adb reverse`). Reconnect USB or wireless debugging to deploy `RFORGE` / `renjin-turbo-unified` / `renjin-pure-rzl-fusion`.

## Signing / Sealing / Stamping (`FLEET-SHARED-RZL111682`)
- Every device can **create, modify, update, fix, publish (via Vercel/Dropbox), and append SHA-256 hash-chained `autotranscrypt` stamps** immediately.
- Cryptographic **signing/sealing** (`signed: true`) remains intentionally **key-custody-gated** on real device hardware vault custody (`pin:p256:7c843e232d28:ACTIVE`).
- Standing flags: `simulated: false`, `signed: false`, `auto_signed: false`, `promoted: false`.

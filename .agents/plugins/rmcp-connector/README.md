# `rmcp-connector` — Antigravity Plugin & Connector Port

Unified, dependency-free **RMCP** connector port plugin for:
- **pixel-ubuntu (SSH)** — Read-only `ssh -o BatchMode=yes` probe via `PIXEL_SSH_HOST=pixel-ubuntu`
- **Vercel Web Relay** — Ready-to-deploy `vercel/api/rmcp.js` with CORS `*`, bearer auth (`RMCP_RELAY_TOKEN`), `/health`, `pull`, `send`, and `ack`
- **GitHub (`RKLOWD` / `RFORGE`)** — Serves `rklowd-iii/RFORGE/RFORGE.html` directly from the connector port and computes SHA-256 manifests
- **Google Drive** — Uploads/forwards unsigned parcels to `RWEB-DRIVE-OUTBOX` (`1laLwE31ZGZ_n7aWfi4s8913iforpADLh`) via the `gdrive` CLI when available

## Quick Start (Local Connector Port + RFORGE UI)

```sh
python3 .agents/plugins/rmcp-connector/server/rmcp_connector_http.py
# Listening on http://127.0.0.1:8788
#   UI:     http://127.0.0.1:8788/RFORGE.html
#   Health: http://127.0.0.1:8788/health
#   Send:   POST http://127.0.0.1:8788/api/v1/send
#   Pull:   GET  http://127.0.0.1:8788/api/v1/parcels
#   Ack:    POST http://127.0.0.1:8788/api/v1/ack
```

Set optional environment variables (never commit raw tokens):
- `RMCP_HOST` (default `127.0.0.1`)
- `RMCP_PORT` (default `8788`)
- `PIXEL_SSH_HOST` (default `pixel-ubuntu`)
- `VERCEL_RMCP_URL` (e.g., `https://<your-deployment>.vercel.app`)
- `RMCP_RELAY_TOKEN` (required for Vercel auth and optional bearer auth on local HTTP endpoints)

## Deploy Vercel Relay

```sh
cd .agents/plugins/rmcp-connector/vercel
vercel deploy --prod
# Set RMCP_RELAY_TOKEN in Vercel Project Settings > Environment Variables
```

## Antigravity Plugin Discovery

Because this lives at `.agents/plugins/rmcp-connector/` inside `RIZALEON/RENJIN-CRYPTOBOT-AI`, Antigravity Desktop, Web, and SSH sessions (`pixel-ubuntu`) auto-discover `plugin.json`, `mcp_config.json`, `rules/AGENTS.md`, and `skills/rmcp-connector/SKILL.md` when the repo is opened.

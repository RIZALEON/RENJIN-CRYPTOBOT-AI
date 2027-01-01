---
name: rmcp-connector
description: Send, receive, acknowledge, and serve RMCP parcels and RFORGE across pixel-ubuntu (SSH), Vercel web relay, GitHub RKLOWD/RFORGE, and Google Drive.
---

# RMCP Connector Skill

Use the `rmcp-connector` MCP tools (or run `python3 server/rmcp_connector_http.py` for the local HTTP port on `127.0.0.1:8788`):

- **`rmcp_status`** — Check connector readiness, port bind, spool counts, and env var flags (`VERCEL_RMCP_URL`, `RMCP_RELAY_TOKEN`, `PIXEL_SSH_HOST`).
- **`rmcp_send_parcel`** — Create an unsigned, SHA-256-pinned parcel in `outbox/` and optionally forward to Vercel (`forward_vercel: true`) or Drive `RWEB-DRIVE-OUTBOX` (`forward_drive: true`).
- **`rmcp_receive_parcels`** — Inspect and verify SHA-256 checksums across `inbox/`, `outbox/`, and `acks/`.
- **`rmcp_ack_parcel`** — Write an add-only ack receipt (`simulated: false`, `signature_state: "unsigned"`).
- **`rmcp_ssh_probe`** — Run a read-only `uname -a && uptime` probe against `PIXEL_SSH_HOST` (`pixel-ubuntu`).
- **`rmcp_rforge_manifest`** — Verify SHA-256 checksums of `rklowd-iii/RFORGE/`.

# RMCP Connector Guardrails

- Never embed raw tokens, private LAN IPs, UDIDs, or device serials in committed files, parcels, or Drive drops. Use environment variables (`RMCP_RELAY_TOKEN`, `VERCEL_RMCP_URL`, `PIXEL_SSH_HOST`).
- Keep `simulated: false` on ack payloads (lock `eea71451`).
- Use `signature_state: "unsigned"` for unsigned staging drops rather than `signed: false`.
- Allowlist fixed ops only (`status_probe`, `rforge_sync_notice`, `readback_request`, `device_ping`) — never execute arbitrary shell strings from incoming parcels.
- Enforce atomic add-only writes (`O_CREAT|O_EXCL`) and SHA-256 verification.
- Never overwrite root `index.html` (`SYNC.md` mirror law).

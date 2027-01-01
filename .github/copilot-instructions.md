# Copilot instructions — RWEB / RMCP / RFORGE

## What things are
- **RWEB** is Rizal's device and web network: the MacBook Neo, iPhone 17e, Pixel 3a, Moto G 5G and WUSA seats, linked through the public lanes relay.rizal.pw, api.rizal.pw, rizal.pw, rizal.info, frankensteinrizal.unstoppable.limo and the Neo loopback hub.
- **RMCP** is the MCP layer of RWEB. The canonical RMCP endpoint is `https://relay.rizal.pw/api/mcp` (JSON-RPC over POST, bearer auth). `https://relay.rizal.pw/api/rmcp` is a backward-compatible alias of the same handler.
- **RFORGE** is the shared project hub. It lives on the Neo at `~/Desktop/RKLOWD/RFORGE/`, in this GitHub org at `RIZALEON/RENJIN-CRYPTOBOT-AI/rklowd-iii/RFORGE/` (Pages: https://rizaleon.github.io/RENJIN-CRYPTOBOT-AI/rklowd-iii/RFORGE/RFORGE.html), on Google Drive at `RKLOWD/RFORGE`, and on the Pixel at `~/RKLOWD/RFORGE/`.

## Copilot MCP registration
- VS Code / Copilot: `.vscode/mcp.json` registers `rklowd-rmcp` at the canonical endpoint. The bearer token is asked for through a password prompt input; it is never stored in the repo.

## Rules
- No secrets in code: never commit or print tokens, keys, passwords, LAN IPs, device serials or UDIDs. Read credentials from environment variables only (`RMCP_RPIPE_TOKEN`; `RMCP_RELAY_TOKEN` is a legacy fallback).
- Signing and minting happen only on Rizal's typed command. Never auto-sign, auto-mint, or describe signing as automatic.
- Honest flags stay false until there are real receipts: keep `signed`, `auto_signed`, `promoted` and `simulated` accurate; do not flip them to true without proof.
- Updates never remove functions or abilities. A change must keep everything the previous version did.
- Do not weaken authentication on the relay or RMCP endpoints.

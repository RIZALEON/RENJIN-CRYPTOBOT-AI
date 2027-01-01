#!/usr/bin/env python3
"""Minimal dependency-free MCP stdio server for rmcp-connector."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rmcp_core  # noqa: E402

TOOLS = [
    {
        "name": "rmcp_status",
        "description": "Show RMCP connector status, port config, spool counts, and readiness for pixel-ubuntu SSH, Vercel, GitHub, and Google Drive.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "rmcp_send_parcel",
        "description": "Create an unsigned SHA-256-pinned RMCP parcel in local outbox/ and optionally forward to Vercel relay or Drive RWEB-DRIVE-OUTBOX.",
        "inputSchema": {
            "type": "object",
            "required": ["parcel_id", "target_seat", "op"],
            "properties": {
                "parcel_id": {"type": "string"},
                "target_seat": {"type": "string"},
                "op": {"type": "string", "enum": sorted(rmcp_core.ALLOWLISTED_OPS)},
                "body": {"type": "object"},
                "forward_vercel": {"type": "boolean"},
                "forward_drive": {"type": "boolean"},
            },
        },
    },
    {
        "name": "rmcp_receive_parcels",
        "description": "List and verify parcels in local inbox/, outbox/, and/or acks/ lanes.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "lane": {"type": "string", "enum": ["inbox", "outbox", "acks"]},
            },
        },
    },
    {
        "name": "rmcp_ack_parcel",
        "description": "Write an add-only ack receipt with simulated:false (lock eea71451) and signature_state:unsigned.",
        "inputSchema": {
            "type": "object",
            "required": ["parcel_id", "origin_seat"],
            "properties": {
                "parcel_id": {"type": "string"},
                "origin_seat": {"type": "string"},
                "note": {"type": "string"},
            },
        },
    },
    {
        "name": "rmcp_ssh_probe",
        "description": "Run a read-only allowlisted SSH probe (uname -a && uptime) against PIXEL_SSH_HOST (default: pixel-ubuntu).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "host": {"type": "string"},
            },
        },
    },
    {
        "name": "rmcp_rforge_manifest",
        "description": "Compute SHA-256 manifest of rklowd-iii/RFORGE/ files.",
        "inputSchema": {"type": "object", "properties": {}},
    },
]


def _reply(msg_id: Any, result: Any = None, error: dict[str, Any] | None = None) -> None:
    payload: dict[str, Any] = {"jsonrpc": "2.0", "id": msg_id}
    if error is not None:
        payload["error"] = error
    else:
        payload["result"] = result
    sys.stdout.write(json.dumps(payload) + "\n")
    sys.stdout.flush()


def _handle_tool(name: str, args: dict[str, Any]) -> dict[str, Any]:
    if name == "rmcp_status":
        return rmcp_core.get_status()
    if name == "rmcp_send_parcel":
        return rmcp_core.send_parcel(
            parcel_id=args["parcel_id"],
            target_seat=args["target_seat"],
            op=args["op"],
            body=args.get("body"),
            forward_vercel=bool(args.get("forward_vercel", False)),
            forward_drive=bool(args.get("forward_drive", False)),
        )
    if name == "rmcp_receive_parcels":
        return rmcp_core.list_parcels(lane=args.get("lane"))
    if name == "rmcp_ack_parcel":
        return rmcp_core.ack_parcel(
            parcel_id=args["parcel_id"],
            origin_seat=args["origin_seat"],
            note=str(args.get("note", "")),
        )
    if name == "rmcp_ssh_probe":
        return rmcp_core.ssh_probe(host=args.get("host"))
    if name == "rmcp_rforge_manifest":
        return rmcp_core.rforge_manifest()
    raise ValueError(f"Unknown tool: {name}")


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        msg_id = req.get("id")
        method = req.get("method")
        params = req.get("params") or {}

        if method == "initialize":
            _reply(
                msg_id,
                {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "rmcp-connector", "version": "0.1.0"},
                },
            )
        elif method == "notifications/initialized":
            continue
        elif method == "tools/list":
            _reply(msg_id, {"tools": TOOLS})
        elif method == "tools/call":
            try:
                res = _handle_tool(params.get("name", ""), params.get("arguments") or {})
                _reply(
                    msg_id,
                    {"content": [{"type": "text", "text": json.dumps(res, indent=2)}]},
                )
            except Exception as exc:
                _reply(
                    msg_id,
                    {
                        "isError": True,
                        "content": [{"type": "text", "text": str(exc)}],
                    },
                )
        elif msg_id is not None:
            _reply(msg_id, error={"code": -32601, "message": f"Method not found: {method}"})


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Local HTTP + CORS connector port server for RMCP + RFORGE (default 127.0.0.1:8788)."""

from __future__ import annotations

import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rmcp_core  # noqa: E402


class RmcoHandler(BaseHTTPRequestHandler):
    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

    def _send_json(self, code: int, payload: dict[str, Any]) -> None:
        body = (json.dumps(payload, indent=2) + "\n").encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self._cors()
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _check_auth(self) -> bool:
        expected = rmcp_core.relay_token()  # RMCP_RPIPE_TOKEN first, RMCP_RELAY_TOKEN fallback
        if not expected:
            return True
        auth = self.headers.get("Authorization", "")
        return auth == f"Bearer {expected}"

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path in ("/", "/RFORGE.html"):
            rforge_html = rmcp_core.repo_root() / "rklowd-iii" / "RFORGE" / "RFORGE.html"
            if rforge_html.is_file():
                body = rforge_html.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self._cors()
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            self._send_json(404, {"ok": False, "error": "RFORGE.html not found"})
            return

        if parsed.path in ("/health", "/api/v1/health"):
            self._send_json(200, rmcp_core.get_status())
            return

        if parsed.path == "/api/v1/parcels":
            if not self._check_auth():
                self._send_json(401, {"ok": False, "error": "Unauthorized"})
                return
            lane = (parse_qs(parsed.query).get("lane") or [None])[0]
            self._send_json(200, rmcp_core.list_parcels(lane=lane))
            return

        if parsed.path == "/api/v1/rforge/manifest":
            self._send_json(200, rmcp_core.rforge_manifest())
            return

        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self) -> None:
        if not self._check_auth():
            self._send_json(401, {"ok": False, "error": "Unauthorized"})
            return
        parsed = urlparse(self.path)
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > rmcp_core.MAX_PAYLOAD_BYTES:
            self._send_json(400, {"ok": False, "error": "Invalid payload size"})
            return
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self._send_json(400, {"ok": False, "error": "Invalid JSON"})
            return

        try:
            if parsed.path == "/api/v1/send":
                res = rmcp_core.send_parcel(
                    parcel_id=str(data["parcel_id"]),
                    target_seat=str(data["target_seat"]),
                    op=str(data["op"]),
                    body=data.get("body"),
                    forward_vercel=bool(data.get("forward_vercel", False)),
                    forward_drive=bool(data.get("forward_drive", False)),
                )
                self._send_json(201, res)
                return
            if parsed.path == "/api/v1/ack":
                res = rmcp_core.ack_parcel(
                    parcel_id=str(data["parcel_id"]),
                    origin_seat=str(data["origin_seat"]),
                    note=str(data.get("note", "")),
                )
                self._send_json(201, res)
                return
            if parsed.path == "/api/v1/inbox":
                saved = rmcp_core.save_parcel("inbox", data)
                self._send_json(201, {"ok": True, "local_inbox": saved})
                return
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})
            return

        self._send_json(404, {"ok": False, "error": "Not found"})

    def log_message(self, format: str, *args: Any) -> None:
        sys.stderr.write(f"[rmcp-http] {format % args}\n")


def main() -> None:
    host = os.environ.get("RMCP_HOST", "127.0.0.1")
    port = int(os.environ.get("RMCP_PORT", "8788"))
    srv = ThreadingHTTPServer((host, port), RmcoHandler)
    print(f"RMCP connector port listening on http://{host}:{port} (RFORGE at /RFORGE.html)", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Shared dependency-free RMCP connector core (add-only, unsigned, SHA-256 pinned)."""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

MAX_PAYLOAD_BYTES = 1024 * 1024  # 1 MiB ceiling
SAFE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$")
SECRET_RE = re.compile(
    r"(-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z\-_]{20,})"
)
ALLOWLISTED_OPS = frozenset({
    "status_probe",
    "rforge_sync_notice",
    "readback_request",
    "device_ping",
})


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def repo_root() -> Path:
    env_root = os.environ.get("RMCP_REPO_ROOT")
    if env_root:
        return Path(env_root).expanduser().resolve()
    # Default: walk up from .agents/plugins/rmcp-connector/server/rmcp_core.py
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / ".git").exists():
            return parent
    return here.parents[4]


def spool_root() -> Path:
    base = Path(os.environ.get("RMCP_SPOOL_DIR", str(Path.home() / ".local" / "share" / "rmcp-connector")))
    for sub in ("inbox", "outbox", "acks"):
        (base / sub).mkdir(parents=True, exist_ok=True)
    return base


def reject_secrets(text: str) -> None:
    if SECRET_RE.search(text):
        raise ValueError("Payload rejected: contains secret/private-key pattern.")


def atomic_write_new(path: Path, data: bytes) -> dict[str, Any]:
    """Write strictly add-only using O_CREAT|O_EXCL (never overwrites)."""
    if len(data) > MAX_PAYLOAD_BYTES:
        raise ValueError(f"Payload exceeds {MAX_PAYLOAD_BYTES} byte limit.")
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL
    fd = os.open(str(path), flags, 0o600)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
    except Exception:
        try:
            path.unlink()
        except OSError:
            pass
        raise
    readback = path.read_bytes()
    digest = sha256_bytes(readback)
    return {"path": str(path), "bytes": len(readback), "sha256": digest}


def queue_depth() -> int:
    root = spool_root()
    return sum(1 for p in (root / "inbox").glob("*.json") if p.is_file())


def get_status() -> dict[str, Any]:
    root = spool_root()
    rforge_dir = repo_root() / "rklowd-iii" / "RFORGE"
    return {
        "ok": True,
        "plugin": "rmcp-connector",
        "version": "0.1.0",
        "seat": os.environ.get("RMCP_SEAT", "desktop-or-cloud"),
        "http_bind": f"{os.environ.get('RMCP_HOST', '127.0.0.1')}:{os.environ.get('RMCP_PORT', '8788')}",
        "spool_dir": str(root),
        "queue_depth": queue_depth(),
        "counts": {
            "inbox": len(list((root / "inbox").glob("*.json"))),
            "outbox": len(list((root / "outbox").glob("*.json"))),
            "acks": len(list((root / "acks").glob("*.json"))),
        },
        "connectors": {
            "pixel_ssh_host": os.environ.get("PIXEL_SSH_HOST", "pixel-ubuntu"),
            "ssh_available": shutil.which("ssh") is not None,
            "gdrive_cli_available": shutil.which("gdrive") is not None,
            "gh_cli_available": shutil.which("gh") is not None,
            "drive_outbox_id": os.environ.get("RMCP_DRIVE_OUTBOX_ID", "1laLwE31ZGZ_n7aWfi4s8913iforpADLh"),
            "drive_rforge_id": os.environ.get("RMCP_DRIVE_RFORGE_ID", "1U3aQnwPnzCtuJsFcfXaQd1N_7tXDLeEg"),
            "vercel_url_configured": bool(os.environ.get("VERCEL_RMCP_URL")),
            "relay_token_configured": bool(relay_token()),
            "relay_token_source": relay_token_source(),
            "rmcp_endpoint": RMCP_CANONICAL_PATH,
            "rforge_present": (rforge_dir / "RFORGE.html").is_file(),
        },
        "signature_state": "unsigned",
        "simulated": False,
        "timestamp": utc_now_iso(),
    }



# Canonical RMCP endpoint on the RWEB relay (relay.rizal.pw). /api/rmcp is a
# backward-compatible alias of the same handler on the relay.
RMCP_CANONICAL_PATH = "/api/mcp"
RMCP_ALIAS_PATH = "/api/rmcp"


def relay_token() -> str:
    """Bearer token for the relay RMCP endpoint: RMCP_RPIPE_TOKEN first, RMCP_RELAY_TOKEN fallback."""
    return (os.environ.get("RMCP_RPIPE_TOKEN") or os.environ.get("RMCP_RELAY_TOKEN") or "").strip()


def relay_token_source() -> str:
    """Name (never the value) of the env var that supplies the relay token."""
    if (os.environ.get("RMCP_RPIPE_TOKEN") or "").strip():
        return "RMCP_RPIPE_TOKEN"
    if (os.environ.get("RMCP_RELAY_TOKEN") or "").strip():
        return "RMCP_RELAY_TOKEN"
    return "unset"


def rmcp_forward_envelope(parcel: dict[str, Any]) -> dict[str, Any]:
    """Wrap an unsigned RMCP parcel as a JSON-RPC tools/call for the canonical /api/mcp handler."""
    note = json.dumps(parcel, sort_keys=True, separators=(",", ":"))
    return {
        "jsonrpc": "2.0",
        "id": str(parcel.get("parcel_id", "rmcp-forward")),
        "method": "tools/call",
        "params": {
            "name": "xrcode_envelope_dispatch",
            "arguments": {
                "target": str(parcel.get("target_seat", "")),
                "action": str(parcel.get("op", "")),
                "note": note[:4096],
            },
        },
    }

def make_parcel(
    parcel_id: str,
    target_seat: str,
    op: str,
    body: dict[str, Any] | None = None,
    origin_seat: str | None = None,
) -> dict[str, Any]:
    if not SAFE_ID_RE.match(parcel_id):
        raise ValueError("Invalid parcel_id (must match [A-Za-z0-9][A-Za-z0-9._-]{0,80}).")
    if not SAFE_ID_RE.match(target_seat):
        raise ValueError("Invalid target_seat.")
    if op not in ALLOWLISTED_OPS:
        raise ValueError(f"Operation '{op}' is not allowlisted. Allowed: {sorted(ALLOWLISTED_OPS)}")

    origin = origin_seat or os.environ.get("RMCP_SEAT", "desktop-or-cloud")
    inner = {
        "schema": "custom.rmcp/v0.2.0",
        "parcel_id": parcel_id,
        "origin_seat": origin,
        "target_seat": target_seat,
        "op": op,
        "body": body or {},
        "created": utc_now_iso(),
        "signature_state": "unsigned",
    }
    raw = json.dumps(inner, sort_keys=True, separators=(",", ":"))
    reject_secrets(raw)
    inner["sha256"] = sha256_bytes(raw.encode("utf-8"))
    return inner


def save_parcel(lane: str, parcel: dict[str, Any]) -> dict[str, Any]:
    if lane not in ("inbox", "outbox", "acks"):
        raise ValueError("lane must be inbox, outbox, or acks")
    pid = str(parcel.get("parcel_id", ""))
    if not SAFE_ID_RE.match(pid):
        raise ValueError("Invalid parcel_id in parcel.")
    encoded = (json.dumps(parcel, indent=2, sort_keys=True) + "\n").encode("utf-8")
    reject_secrets(encoded.decode("utf-8"))
    target = spool_root() / lane / f"{pid}.json"
    return atomic_write_new(target, encoded)


def send_parcel(
    parcel_id: str,
    target_seat: str,
    op: str,
    body: dict[str, Any] | None = None,
    forward_vercel: bool = False,
    forward_drive: bool = False,
) -> dict[str, Any]:
    parcel = make_parcel(parcel_id, target_seat, op, body)
    written = save_parcel("outbox", parcel)
    result: dict[str, Any] = {"ok": True, "parcel": parcel, "local_outbox": written, "forwards": {}}

    if forward_vercel:
        base_url = os.environ.get("VERCEL_RMCP_URL", "").rstrip("/")
        token = relay_token()
        if not base_url:
            result["forwards"]["vercel"] = {"ok": False, "error": "VERCEL_RMCP_URL not set"}
        else:
            req = urllib.request.Request(
                f"{base_url}{RMCP_CANONICAL_PATH}",
                data=json.dumps(rmcp_forward_envelope(parcel)).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    **({"Authorization": f"Bearer {token}"} if token else {}),
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=10) as resp:
                    result["forwards"]["vercel"] = {
                        "ok": 200 <= resp.status < 300,
                        "status": resp.status,
                        "response": resp.read().decode("utf-8", errors="replace")[:500],
                    }
            except urllib.error.URLError as exc:
                result["forwards"]["vercel"] = {"ok": False, "error": str(exc)}

    if forward_drive:
        outbox_id = os.environ.get("RMCP_DRIVE_OUTBOX_ID", "1laLwE31ZGZ_n7aWfi4s8913iforpADLh")
        if shutil.which("gdrive") is None:
            result["forwards"]["drive"] = {"ok": False, "error": "gdrive CLI not installed"}
        else:
            proc = subprocess.run(
                [
                    "gdrive", "mutate", "upload", written["path"],
                    "--parent", outbox_id, "--mime-type", "application/json", "--json",
                ],
                capture_output=True, text=True, timeout=20,
            )
            result["forwards"]["drive"] = {
                "ok": proc.returncode == 0,
                "stdout": proc.stdout.strip()[:500],
                "stderr": proc.stderr.strip()[:300],
            }

    return result


def list_parcels(lane: str | None = None) -> dict[str, Any]:
    lanes = [lane] if lane in ("inbox", "outbox", "acks") else ["inbox", "outbox", "acks"]
    root = spool_root()
    out: dict[str, Any] = {}
    for ln in lanes:
        items = []
        for path in sorted((root / ln).glob("*.json")):
            raw = path.read_bytes()
            items.append({
                "file": path.name,
                "bytes": len(raw),
                "sha256": sha256_bytes(raw),
                "data": json.loads(raw.decode("utf-8")),
            })
        out[ln] = items
    return {"ok": True, "queue_depth": queue_depth(), "lanes": out}


def ack_parcel(parcel_id: str, origin_seat: str, note: str = "") -> dict[str, Any]:
    if not SAFE_ID_RE.match(parcel_id):
        raise ValueError("Invalid parcel_id.")
    if not SAFE_ID_RE.match(origin_seat):
        raise ValueError("Invalid origin_seat.")
    target_seat = os.environ.get("RMCP_SEAT", "desktop-or-cloud")
    if origin_seat == target_seat:
        raise ValueError("origin_seat and target_seat must differ.")
    ack = {
        "schema": "custom.rmcp.ack/v1",
        "ack_line": f"RWEB-ACK-OK-{parcel_id}",
        "parcel_id": parcel_id,
        "origin_seat": origin_seat,
        "target_seat": target_seat,
        "simulated": False,  # Lock eea71451: preserved ack proof field
        "execution_mode": "live",
        "signature_state": "unsigned",
        "queue_depth": queue_depth(),
        "note": note[:240],
        "created": utc_now_iso(),
    }
    raw = json.dumps(ack, sort_keys=True, separators=(",", ":"))
    reject_secrets(raw)
    ack["sha256"] = sha256_bytes(raw.encode("utf-8"))
    written = save_parcel("acks", ack)
    return {"ok": True, "ack": ack, "local_ack": written}


def ssh_probe(host: str | None = None) -> dict[str, Any]:
    target = (host or os.environ.get("PIXEL_SSH_HOST", "pixel-ubuntu")).strip()
    if not re.match(r"^[A-Za-z0-9._@:-]{1,120}$", target):
        raise ValueError("Invalid SSH host alias.")
    if shutil.which("ssh") is None:
        return {"ok": False, "host": target, "error": "ssh binary not available"}
    proc = subprocess.run(
        ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=5", target, "uname -a && uptime"],
        capture_output=True, text=True, timeout=10,
    )
    return {
        "ok": proc.returncode == 0,
        "host": target,
        "returncode": proc.returncode,
        "stdout": proc.stdout.strip()[:600],
        "stderr": proc.stderr.strip()[:400],
        "timestamp": utc_now_iso(),
    }


def rforge_manifest() -> dict[str, Any]:
    rforge_dir = repo_root() / "rklowd-iii" / "RFORGE"
    if not rforge_dir.is_dir():
        return {"ok": False, "error": f"RFORGE directory not found: {rforge_dir}"}
    files = []
    for path in sorted(rforge_dir.iterdir()):
        if path.is_file():
            data = path.read_bytes()
            files.append({
                "name": path.name,
                "bytes": len(data),
                "sha256": sha256_bytes(data),
            })
    return {"ok": True, "path": str(rforge_dir), "files": files}

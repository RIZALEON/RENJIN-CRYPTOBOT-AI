#!/usr/bin/env python3
"""RTRACER read-only snapshot adapter.

Maps the existing RMCP snapshots into the RTRACER state contract (rzl.rtracer.state.v1):
  - ~/Desktop/RKLOWD/bridge-mcp-hookup/rmcp-unified-connector/thundr-widget-state.json
  - ~/Desktop/RKLOWD/bridge-mcp-hookup/rcode-mcp-bridge/adapter/shell_routes.json
  - adapter/shell_spool/{outbox,receipts}/*.json  (if present)

Read-only: never writes to, moves, or modifies any source file. Never opens token files
(.relay_token, token.txt) or anything under KEYS / secrets / RKRYPT. Secret-named keys are
dropped and secret-looking strings are redacted (fail closed).

Usage:
  python3 rtracer_snapshot_adapter.py                 # print mapped state to stdout
  python3 rtracer_snapshot_adapter.py --out FILE      # also write FILE (refuses to overwrite a source)
  python3 rtracer_snapshot_adapter.py --watch 2 --out rtracer-state.live.json   # refresh every 2 s
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

HOME = Path.home()
HOOKUP = HOME / "Desktop" / "RKLOWD" / "bridge-mcp-hookup"
WIDGET_STATE = HOOKUP / "rmcp-unified-connector" / "thundr-widget-state.json"
SHELL_ROUTES = HOOKUP / "rcode-mcp-bridge" / "adapter" / "shell_routes.json"
SHELL_SPOOL = HOOKUP / "rcode-mcp-bridge" / "adapter" / "shell_spool"

FORBIDDEN_PATH = re.compile(r"(\.relay_token|token\.txt|/KEYS/|/secrets/|RKRYPT|SIGNING-METHOD|RSIGNIN|private-records)", re.I)
SECRET_KEY = re.compile(r"(token|secret|passw|bearer|api[_-]?key|private[_-]?key|credential|authorization|cookie|ghostkey)", re.I)
SHELL_KEYS = {"shell", "cmd", "exec", "bash"}
SECRET_TEXT = [
    re.compile(r"\bbearer\s+\S+", re.I),
    re.compile(r"\b(token|secret|password|api[_-]?key|private[_-]?key)\b\s*[:=]\s*\S+", re.I),
    re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}"),
]

STEP_DEFS = [
    ("probe_17e", "Probe 17e", "ping", "17e"),
    ("fix_poller", "Fix poller", "rcode_hello", "17e"),
    ("run_probe", "Run poll", "ping", "17e"),
    ("verify_ack", "Verify ack", "ping", "17e"),
    ("capture_buni", "BUNI frame", "frame", "BUNI"),
]

REGISTRY = [
    {"app": "RCODE", "seat": "Neo", "version": "42.9.78", "fly": "status line + allowlisted ops", "update": False},
    {"app": "RCODE", "seat": "17e", "version": "42.9.74", "fly": "status line + allowlisted ops", "update": True, "newest": "42.9.78"},
    {"app": "RCODE", "seat": "Moto", "version": "42.9.73", "fly": "status line + allowlisted ops", "update": True, "newest": "42.9.78"},
    {"app": "RENJIN", "seat": "17e", "version": "0.2.6", "fly": "glance: checkpoint, lessons, loss", "update": False},
    {"app": "RENJIN", "seat": "Moto", "version": "1.0.0-android.5", "fly": "glance: checkpoint, lessons, loss", "update": False},
    {"app": "RENJIN", "seat": "Pixel", "version": "1.0.4", "fly": "glance: checkpoint, lessons, loss", "update": False},
    {"app": "RDRAGON", "seat": "17e", "version": "1.0.6.8", "fly": "dock tile + @seat composer", "update": False},
]


def read_json(path: Path) -> Any:
    if FORBIDDEN_PATH.search(str(path)):
        raise PermissionError("refusing to read protected path")
    return json.loads(path.read_text(encoding="utf-8"))


def scrub(o: Any) -> Any:
    if isinstance(o, dict):
        return {k: scrub(v) for k, v in o.items()
                if not (SECRET_KEY.search(k) and not (k == "token_present" and isinstance(v, bool)))
                and k.lower() not in SHELL_KEYS}
    if isinstance(o, list):
        return [scrub(x) for x in o]
    if isinstance(o, str):
        for p in SECRET_TEXT:
            o = p.sub("[redacted]", o)
        return o
    return o


def spool_summary() -> Dict[str, Any]:
    out: Dict[str, Any] = {"present": SHELL_SPOOL.is_dir(), "queued": 0, "receipts": 0, "receipt_files": []}
    if not out["present"]:
        return out
    for p in SHELL_SPOOL.glob("outbox/*/*.json"):
        out["queued"] += 1
    for p in sorted(SHELL_SPOOL.glob("receipts/*.json")):
        out["receipts"] += 1
        out["receipt_files"].append(p.name)
    return out


def build() -> Dict[str, Any]:
    feed: List[Dict[str, str]] = []
    now = datetime.now(timezone.utc)
    widget: Dict[str, Any] = {}
    routes: Dict[str, Any] = {}
    sources: List[str] = []
    for path, dest in ((WIDGET_STATE, "widget"), (SHELL_ROUTES, "routes")):
        try:
            data = scrub(read_json(path))
            if dest == "widget":
                widget = data
            else:
                routes = data
            sources.append(path.name)
        except Exception as e:  # missing or unreadable -> noted, never fatal
            feed.append({"at": now.isoformat(), "badge": "WARN", "text": f"{path.name} not read: {type(e).__name__}"})

    spool = spool_summary()
    seats = widget.get("seats") or []
    ledger = widget.get("ledger") or {}
    sp = widget.get("spool") or {}
    receipt = (sp.get("local_17e_receipt") or {})
    acks = int(sp.get("acks_mirror_count") or 0)
    generated = widget.get("generated_utc") or ""

    def step(key: str, label: str, op: str, seat: str, status: str, ack: str = "", frame: str = "", output: List[str] | None = None) -> Dict[str, Any]:
        return {"key": key, "label": label, "status": status, "op": op, "seat": seat,
                "space_rid": f"ASSM · SPACE-RID · {seat}", "command": f"{op} {seat}",
                "bytes_in": 0, "bytes_out": 0, "output": output or [], "exit_code": None,
                "ack_sha256": ack, "frame_sha256": frame, "receipt": "",
                "started_at": "", "ended_at": "", "mode": "unli turbo · 2s", "lane": "KROG → RMCP",
                "token_present": False}

    steps = [step(*d, "pending") for d in STEP_DEFS]
    # Proof mapping: only real hashes mark a step done. The widget snapshot carries no per-step
    # ack_sha256 / frame_sha256, so steps stay pending/active and the UI never shows an unproven done.
    if receipt.get("present"):
        steps[0]["status"] = "active"
        steps[0]["output"] = ["local 17e receipt present · awaiting ack_sha256"]
    if receipt.get("sha256"):
        steps[0]["ack_sha256"] = str(receipt["sha256"])
        steps[0]["status"] = "done"

    feed.append({"at": generated or now.isoformat(), "badge": "FEED",
                 "text": f"snapshot {widget.get('connector_version', '?')} · ledger {ledger.get('entries', '?')} entries · {'ok' if ledger.get('ok') else 'check'} · seats {len(seats)}"})
    feed.append({"at": generated or now.isoformat(), "badge": "FEED",
                 "text": f"spool: inbox_pending {sp.get('inbox_pending', 0)} · acks_mirror {acks} · outbox_receipts {sp.get('outbox_receipts', 0)} · shell_spool {'present' if spool['present'] else 'absent'} ({spool['queued']} queued, {spool['receipts']} receipts)"})
    note = (widget.get("thundr_windowshell") or {}).get("neo_sandbox_note")
    if note:
        feed.append({"at": generated or now.isoformat(), "badge": "FEED", "text": f"note: {note}"})
    if routes:
        feed.append({"at": now.isoformat(), "badge": "FEED", "text": f"routes {routes.get('protocol', '?')} {routes.get('version', '')} · shells {len(routes.get('shells') or {})}"})

    done = sum(1 for s in steps if s["status"] == "done")
    return {
        "schema": "rzl.rtracer.state.v1",
        "limits": "none",
        "simulated": True,   # a file snapshot is not a live stream; UI shows SNAPSHOT / SIMULATION
        "source": "snapshot: " + ", ".join(sources) if sources else "no snapshot readable",
        "snapshot": True,
        "run_id": "rmcp-snapshot",
        "title": "RMCP snapshot — KROG → 17e · THUNDR SHELL",
        "lane": "RENJIN TURBO RZL",
        "started_at": generated,
        "now_line": f"RMCP snapshot · {done}/5 proved · acks_mirror {acks}",
        "holding": True,
        "turbo": "unli",
        "poll_s": 2,
        "queue": int(sp.get("inbox_pending") or 0) + spool["queued"],
        "acks": acks,
        "accepted": done,
        "last_heartbeat": generated,
        "ack_sha256": steps[3]["ack_sha256"],
        "frame_sha256": steps[4]["frame_sha256"],
        "entry_sha": str(ledger.get("head") or ""),
        "indicators": {
            "vercel_relay": "unknown",
            "rpipe_17e": "ok" if receipt.get("present") else "warn",
            "parcel": "ok" if spool["queued"] or sp.get("outbox_receipts") else "warn",
            "ack": "ok" if acks else "warn",
        },
        "steps": steps,
        "seats": seats,
        "registry": REGISTRY,
        "feed": feed,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out")
    ap.add_argument("--watch", type=float, default=0, help="seconds between refreshes (0 = once)")
    a = ap.parse_args()
    if a.out:
        outp = Path(a.out).resolve()
        if outp in (WIDGET_STATE.resolve(), SHELL_ROUTES.resolve()) or FORBIDDEN_PATH.search(str(outp)):
            print("refusing to write over a source or protected path", file=sys.stderr)
            return 2
    while True:
        state = build()
        text = json.dumps(state, indent=2, ensure_ascii=False) + "\n"
        if a.out:
            tmp = Path(a.out + ".tmp")
            tmp.write_text(text, encoding="utf-8")
            os.replace(tmp, a.out)
        else:
            sys.stdout.write(text)
        if not a.watch:
            return 0
        time.sleep(max(0.5, a.watch))


if __name__ == "__main__":
    raise SystemExit(main())

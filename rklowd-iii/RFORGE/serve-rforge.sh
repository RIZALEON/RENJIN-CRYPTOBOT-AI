#!/bin/sh
# Serve RFORGE locally on loopback from any Unix/macOS/Linux/Termux device.
set -eu
DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
PORT="${RFORGE_PORT:-8787}"
HOST="${RFORGE_HOST:-127.0.0.1}"

echo "Serving RFORGE from: $DIR"
echo "Open: http://${HOST}:${PORT}/RFORGE.html"
exec python3 -m http.server "$PORT" --bind "$HOST" --directory "$DIR"

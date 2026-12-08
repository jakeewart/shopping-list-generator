#!/bin/bash
set -e

# Ensure the data directory exists and is writable by the app user,
# even when mounted as a Docker volume (which may be owned by root).
DATA_DIR=${DATA_DIR:-/app/data}
mkdir -p "$DATA_DIR"
chown -R app:app "$DATA_DIR"

exec gosu app uvicorn app.main:app --host 0.0.0.0 --port 8000 "$@"
#!/bin/bash
set -e

# Local development: start the FastAPI app with auto-reload.
# Uses a .venv if it exists, otherwise the system Python.

if [ -d ".venv" ]; then
    PYTHON=".venv/bin/python"
else
    PYTHON="python3"
fi

cd "$(dirname "$0")"

export DATA_DIR="data"
export DATABASE_URL="sqlite:///data/shopping_list.db"

mkdir -p data

$PYTHON -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
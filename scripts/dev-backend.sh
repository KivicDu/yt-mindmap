#!/usr/bin/env bash
# Start the backend for local development with its database ready.
#
# It starts the Homebrew PostgreSQL service when it is not accepting
# connections, waits for the server, applies pending migrations and only then
# starts uvicorn. Everything after that is a normal `uvicorn --reload` session.
#
# Usage:
#   ./scripts/dev-backend.sh
#   ./scripts/dev-backend.sh --port 8002
#
# Environment overrides:
#   POSTGRES_FORMULA=postgresql@18
#   POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=5432
#   DB_WAIT_SECONDS=30
set -euo pipefail

cd "$(dirname "$0")/../backend"

POSTGRES_FORMULA="${POSTGRES_FORMULA:-postgresql@18}"
POSTGRES_HOST="${POSTGRES_HOST:-127.0.0.1}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
DB_WAIT_SECONDS="${DB_WAIT_SECONDS:-30}"

if [ ! -x venv/bin/python ] || [ ! -x venv/bin/uvicorn ]; then
  echo "backend/venv is missing or incomplete." >&2
  echo "Run: python3 -m venv venv && venv/bin/pip install -r requirements.txt" >&2
  exit 1
fi

find_pg_isready() {
  if command -v pg_isready >/dev/null 2>&1; then
    command -v pg_isready
    return 0
  fi
  if command -v brew >/dev/null 2>&1; then
    local prefix
    prefix="$(brew --prefix "$POSTGRES_FORMULA" 2>/dev/null || true)"
    if [ -n "$prefix" ] && [ -x "$prefix/bin/pg_isready" ]; then
      echo "$prefix/bin/pg_isready"
      return 0
    fi
  fi
  return 1
}

wait_for_db() {
  local pg_isready="$1"
  local deadline=$((SECONDS + DB_WAIT_SECONDS))
  while ! "$pg_isready" -h "$POSTGRES_HOST" -p "$POSTGRES_PORT" -q; do
    if [ "$SECONDS" -ge "$deadline" ]; then
      echo "Postgres did not accept connections on $POSTGRES_HOST:$POSTGRES_PORT within ${DB_WAIT_SECONDS}s." >&2
      exit 1
    fi
    sleep 1
  done
}

if ! PG_ISREADY="$(find_pg_isready)"; then
  echo "pg_isready was not found." >&2
  echo "Install PostgreSQL or add its bin/ directory to PATH." >&2
  exit 1
fi

if ! "$PG_ISREADY" -h "$POSTGRES_HOST" -p "$POSTGRES_PORT" -q; then
  if [ "$(uname -s)" = "Darwin" ] && command -v brew >/dev/null 2>&1; then
    echo "Postgres is down; starting $POSTGRES_FORMULA ..."
    if ! brew services start "$POSTGRES_FORMULA" >/dev/null; then
      echo "Could not start $POSTGRES_FORMULA. Install it with: brew install $POSTGRES_FORMULA" >&2
      exit 1
    fi
  else
    echo "Postgres is not reachable at $POSTGRES_HOST:$POSTGRES_PORT." >&2
    echo "Start it first, then rerun this script." >&2
    exit 1
  fi
fi

wait_for_db "$PG_ISREADY"

echo "Applying migrations ..."
venv/bin/alembic upgrade head

echo "Starting the API with uvicorn --reload ..."
exec venv/bin/uvicorn main:app --port 8001 --host 127.0.0.1 --reload "$@"

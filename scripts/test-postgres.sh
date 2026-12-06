#!/usr/bin/env bash
# Runs a command with a throwaway PostgreSQL 16 cluster (SUITE.md §3: tests run against a real PostgreSQL 16, never
# SQLite). No Docker: initdb + pg_ctl in a temporary directory, on a free local port, unix socket in the same
# directory, trust authentication on localhost only. The cluster is stopped and deleted on exit.
# Exports BACKSTAGE_TEST_DATABASE_POSTGRES16_CONNECTION_STRING, read by TestDatabases of @backstage/backend-test-utils.
# If the variable is already set (CI service container), the command runs as is.
# Usage: scripts/test-postgres.sh [command...]   (default: yarn test)
# Exit: the command's exit code; 75 when no PostgreSQL 16 binaries are found (local-check: INCOMPLETE).
set -euo pipefail
[ $# -gt 0 ] || set -- yarn test
if [ -n "${BACKSTAGE_TEST_DATABASE_POSTGRES16_CONNECTION_STRING:-}" ]; then
  exec "$@"
fi
PGBIN="${PGBIN:-}"
if [ -z "$PGBIN" ]; then
  for d in /usr/lib/postgresql/16/bin /usr/local/opt/postgresql@16/bin /opt/homebrew/opt/postgresql@16/bin; do
    [ -x "$d/initdb" ] && PGBIN="$d" && break
  done
fi
if [ -z "$PGBIN" ] || [ ! -x "$PGBIN/initdb" ]; then
  echo "test-postgres: no PostgreSQL 16 binaries found (set PGBIN): database tests not run" >&2
  exit 75
fi
DIR="$(mktemp -d)"
PORT="$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')"
# initdb and pg_ctl refuse to run as root: as root, the cluster runs as the 'postgres' user (start and stop alike,
# or the cleanup cannot stop it and the server outlives the run).
RUN=()
if [ "$(id -u)" = 0 ]; then
  id postgres >/dev/null 2>&1 || { echo "test-postgres: running as root needs a 'postgres' user" >&2; rm -rf "$DIR"; exit 75; }
  chown postgres "$DIR"
  RUN=(runuser -u postgres --)
fi
cleanup() { "${RUN[@]}" "$PGBIN/pg_ctl" -D "$DIR/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT
"${RUN[@]}" "$PGBIN/initdb" -D "$DIR/data" -U postgres -A trust >/dev/null
"${RUN[@]}" "$PGBIN/pg_ctl" -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=127.0.0.1" -l "$DIR/log" -w start >/dev/null
export BACKSTAGE_TEST_DATABASE_POSTGRES16_CONNECTION_STRING="postgresql://postgres@127.0.0.1:$PORT"
echo "test-postgres: PostgreSQL 16 on 127.0.0.1:$PORT"
"$@"

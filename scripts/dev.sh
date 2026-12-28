#!/bin/sh
# Runs the Worker on this machine only. The local rate limiter writes visitors' addresses and the domains
# they check to its state folder, so that folder lives in memory and is deleted on the way out.
set -e
export X_LOCAL_OBSERVABILITY=false X_LOCAL_EXPLORER=false WRANGLER_SEND_METRICS=false WRANGLER_WRITE_LOGS=false
base=/dev/shm
if [ ! -d "$base" ]; then
  # Such as on a Mac. Fine for trying your own address, but not for a preview other people will use.
  [ "$STATE_ON_DISK" = yes ] || { echo "No /dev/shm here. Set STATE_ON_DISK=yes to keep state in a temporary folder on disk, for your own use only."; exit 1; }
  base="${TMPDIR:-/tmp}"
fi
state=$(mktemp -d "$base/cyber-check.XXXXXX")
trap 'rm -rf "$state"' EXIT
trap 'kill "$app" 2>/dev/null' INT TERM HUP
# "npm run dev:all" also needs the alerts tables. Emails are saved to a file, and the terminal says where.
if [ "$EVERYTHING" = yes ]; then
  node_modules/.bin/wrangler d1 migrations apply ALERTS_DB --local --env local --persist-to "$state"
  set -- --env local --test-scheduled "$@"
fi
node_modules/.bin/wrangler dev --ip 127.0.0.1 --port "${APP_PORT:-8787}" --persist-to "$state" "$@" &
app=$!
wait "$app" || true
wait "$app" 2>/dev/null || true

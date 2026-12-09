#!/bin/sh
# The data volume outlives the image, and a volume created by an earlier image was
# written by root. Dropping straight to `node` would leave the board unable to save
# its own state (EACCES on /data), so ownership is fixed first, once per start, and
# then the process is handed to the unprivileged user for good: nothing that serves
# a request ever runs as uid 0.
set -e
if [ "$(id -u)" = "0" ]; then
  if [ -d "${DATA_DIR:-/data}" ]; then
    chown -R node:node "${DATA_DIR:-/data}" 2>/dev/null || true
  fi
  exec su-exec node "$@"
fi
exec "$@"

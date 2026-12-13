#!/bin/bash
# Start, stop, restart or check both local services: the Go backend
# (job-board-backend, 127.0.0.1:8080) and this web app (127.0.0.1:3000).
#
#   scripts/services.sh start|stop|restart|status     (or: npm run services:<cmd>)
#
# Servers run detached; their pids and logs are in .run/ (gitignored).
# BACKEND_DIR overrides the backend checkout (default: ../job-board-backend).
# WEB_PORT / BACKEND_PORT only change which ports are checked, so set them to
# match PORT in .env and the backend's address if you changed those.
set -u

WEB_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_DIR="${BACKEND_DIR:-$WEB_DIR/../job-board-backend}"
RUN_DIR="$WEB_DIR/.run"
WEB_PORT="${WEB_PORT:-3000}"
BACKEND_PORT="${BACKEND_PORT:-8080}"

# A remote BACKEND_URL (the private Cloud Run service, from the environment or .env) means no local backend.
BACKEND_URL="${BACKEND_URL:-$(sed -n 's/^BACKEND_URL=//p' "$WEB_DIR/.env" 2>/dev/null | tail -1)}"
case "$BACKEND_URL" in ''|http://127.0.0.1*|http://localhost*|https://127.0.0.1*|https://localhost*) REMOTE_BACKEND= ;; *) REMOTE_BACKEND=1 ;; esac

listener() { lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | head -1; }

# wait_for URL: up to ~15s for URL to answer.
wait_for() {
  for _ in $(seq 1 30); do
    curl -sS -m 1 -o /dev/null "$1" 2>/dev/null && return 0
    sleep 0.5
  done
  return 1
}

start_backend() {
  if [ -n "$REMOTE_BACKEND" ]; then
    echo "backend: remote ($BACKEND_URL), not starting a local one"
    return 0
  fi
  if [ -n "$(listener "$BACKEND_PORT")" ]; then
    echo "backend: already running on :$BACKEND_PORT"
    return 0
  fi
  [ -d "$BACKEND_DIR" ] || { echo "backend: no checkout at $BACKEND_DIR (set BACKEND_DIR)"; return 1; }
  echo "backend: building…"
  (cd "$BACKEND_DIR" && go build -o "$RUN_DIR/jobboard" ./cmd/jobboard) || { echo "backend: build failed"; return 1; }
  # Separate statements: "cd && nohup … &" would background a subshell, and $! would be its pid.
  (cd "$BACKEND_DIR" || exit 1; nohup "$RUN_DIR/jobboard" >"$RUN_DIR/backend.log" 2>&1 </dev/null & echo $! >"$RUN_DIR/backend.pid")
  if wait_for "http://127.0.0.1:$BACKEND_PORT/api/status"; then
    echo "backend: started on http://127.0.0.1:$BACKEND_PORT (log: .run/backend.log)"
  else
    echo "backend: did not come up; see .run/backend.log"; tail -5 "$RUN_DIR/backend.log"; return 1
  fi
}

start_web() {
  if [ -n "$(listener "$WEB_PORT")" ]; then
    echo "web:     already running on :$WEB_PORT"
    return 0
  fi
  if [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    # shellcheck disable=SC1091
    . "$NVM_DIR/nvm.sh" >/dev/null && nvm use "$(cat "$WEB_DIR/.nvmrc")" >/dev/null
  fi
  (cd "$WEB_DIR" || exit 1; nohup node src/server.js >"$RUN_DIR/web.log" 2>&1 </dev/null & echo $! >"$RUN_DIR/web.pid")
  if wait_for "http://127.0.0.1:$WEB_PORT/"; then
    echo "web:     started on http://127.0.0.1:$WEB_PORT (log: .run/web.log)"
  else
    echo "web:     did not come up; see .run/web.log"; tail -5 "$RUN_DIR/web.log"; return 1
  fi
}

# stop_one NAME PORT PATTERN: stop by pid file, else a listener on PORT whose
# command matches PATTERN (e.g. a server started by hand). Anything else on
# the port is left alone and reported.
stop_one() {
  name=$1 port=$2 pattern=$3 pidfile="$RUN_DIR/$1.pid"
  pid=""
  [ -f "$pidfile" ] && pid=$(cat "$pidfile") && rm -f "$pidfile"
  if [ -z "$pid" ] || ! kill -0 "$pid" 2>/dev/null; then
    pid=$(listener "$port")
    if [ -n "$pid" ] && ! ps -o command= -p "$pid" | grep -qE "$pattern"; then
      printf '%-8s :%s is used by another program (pid %s), not stopping it\n' "$name:" "$port" "$pid"
      return 1
    fi
  fi
  if [ -z "$pid" ]; then
    printf '%-8s not running\n' "$name:"
    return 0
  fi
  kill "$pid" 2>/dev/null
  for _ in $(seq 1 20); do
    [ -z "$(listener "$port")" ] && break
    sleep 0.25
  done
  [ -n "$(listener "$port")" ] && kill -9 "$pid" 2>/dev/null && sleep 0.5
  if [ -n "$(listener "$port")" ]; then
    printf '%-8s still running on :%s (pid %s)\n' "$name:" "$port" "$(listener "$port")"
    return 1
  fi
  printf '%-8s stopped\n' "$name:"
}

stop_all() {
  w=0 b=0
  stop_one web "$WEB_PORT" 'node .*src/server\.js' || w=1
  [ -n "$REMOTE_BACKEND" ] || stop_one backend "$BACKEND_PORT" 'jobboard' || b=1
  [ $w -eq 0 ] && [ $b -eq 0 ]
}

status() {
  if [ -n "$REMOTE_BACKEND" ]; then
    echo "backend: remote, $BACKEND_URL"
  elif curl -sS -m 2 -o /dev/null "http://127.0.0.1:$BACKEND_PORT/api/status" 2>/dev/null; then
    echo "backend: running on http://127.0.0.1:$BACKEND_PORT"
  else
    echo "backend: not running"
  fi
  if curl -sS -m 2 -o /dev/null "http://127.0.0.1:$WEB_PORT/" 2>/dev/null; then
    echo "web:     running on http://127.0.0.1:$WEB_PORT"
  else
    echo "web:     not running"
  fi
}

mkdir -p "$RUN_DIR"
case "${1:-}" in
  start) start_backend && start_web ;;
  stop) stop_all ;;
  restart) stop_all && start_backend && start_web ;;
  status) status ;;
  *) echo "usage: $0 start|stop|restart|status" >&2; exit 2 ;;
esac

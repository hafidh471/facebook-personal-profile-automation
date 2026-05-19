#!/usr/bin/env bash
set -euo pipefail

CDP_HOST="${CDP_HOST:-127.0.0.1}"
CDP_PORT="${CDP_PORT:-9222}"
PROFILE_DIR="${CHROME_PROFILE_DIR:-$HOME/facebook-profile-cdp}"
LOG_DIR="${LOG_DIR:-$HOME/logs}"
LOG_FILE="$LOG_DIR/facebook-chromium-headless.log"

mkdir -p "$LOG_DIR" "$PROFILE_DIR"

if curl -fsS "http://$CDP_HOST:$CDP_PORT/json/version" >/dev/null 2>&1; then
  echo "Chromium CDP already running at http://$CDP_HOST:$CDP_PORT"
  exit 0
fi

if command -v chromium >/dev/null 2>&1; then
  CHROME_BIN="$(command -v chromium)"
elif command -v chromium-browser >/dev/null 2>&1; then
  CHROME_BIN="$(command -v chromium-browser)"
elif command -v google-chrome >/dev/null 2>&1; then
  CHROME_BIN="$(command -v google-chrome)"
elif [ -x /snap/bin/chromium ]; then
  CHROME_BIN="/snap/bin/chromium"
else
  echo "No Chromium/Chrome binary found" >&2
  exit 1
fi

nohup "$CHROME_BIN" \
  --headless=new \
  --no-sandbox \
  --disable-dev-shm-usage \
  --disable-gpu \
  --remote-debugging-address="$CDP_HOST" \
  --remote-debugging-port="$CDP_PORT" \
  --user-data-dir="$PROFILE_DIR" \
  > "$LOG_FILE" 2>&1 &

echo "Started Chromium PID=$!"
echo "Log: $LOG_FILE"

for _ in $(seq 1 25); do
  if curl -fsS "http://$CDP_HOST:$CDP_PORT/json/version" >/dev/null 2>&1; then
    echo "CDP ready: http://$CDP_HOST:$CDP_PORT"
    exit 0
  fi
  sleep 1
done

echo "Chromium did not become ready. Last log lines:" >&2
tail -n 80 "$LOG_FILE" >&2 || true
exit 1

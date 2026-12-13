#!/bin/sh
# Phone mic over https: phones only allow the microphone on https pages, so this opens a free
# Cloudflare quick tunnel to the app and tells the app its https address (for the QR code).
# Only the phone-mic page and the customer token page are reachable through the tunnel.
# Usage: npm run phone        (Ctrl+C to stop; the link changes every time)
PORT=${PORT:-4310}
cd "$(dirname "$0")/.." || exit 1
FILE=data/.tunnel-url
command -v cloudflared >/dev/null 2>&1 || { echo "cloudflared is not installed. On a Mac: brew install cloudflared"; exit 1; }
rm -f "$FILE"

SERVER_PID=""
if ! curl -s -o /dev/null "http://localhost:$PORT/api/info"; then
  echo "Starting New Bill on port $PORT…"
  node server.js & SERVER_PID=$!
  sleep 1
fi
cleanup() { rm -f "$FILE"; [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null; exit 0; }
trap cleanup INT TERM EXIT

echo "Opening the https link for the phone mic…"
cloudflared tunnel --no-autoupdate --url "http://localhost:$PORT" 2>&1 | while IFS= read -r line; do
  url=$(printf '%s' "$line" | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | head -n 1)
  if [ -n "$url" ] && [ ! -s "$FILE" ]; then
    printf '%s\n' "$url" > "$FILE"
    echo ""
    echo "  Phone mic ready. On the billing screen tap \"Connect phone\" and scan the QR code."
    echo "  (https link: $url — keep this window open; Ctrl+C to stop)"
    echo ""
  fi
done

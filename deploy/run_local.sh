#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STORAGE_DIR="$ROOT_DIR/dashboard/storage"
mkdir -p "$STORAGE_DIR"

if ! command -v cargo >/dev/null 2>&1; then
  echo "cargo not found. Install Rust toolchain first."
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 not found. Install python3 first."
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "curl not found. Install curl first."
  exit 1
fi

echo "Starting backend on 127.0.0.1:8080"
(
  cd "$ROOT_DIR/saas_server"
  cargo run > "$STORAGE_DIR/backend.log" 2>&1
) &
echo $! > "$STORAGE_DIR/backend.pid"

sleep 2

echo "Starting agent on 127.0.0.1:9090"
(
  cd "$ROOT_DIR"
  cargo run > "$STORAGE_DIR/agent.log" 2>&1
) &
echo $! > "$STORAGE_DIR/agent.pid"

sleep 2

echo "Configuring agent backend URL"
curl -sS -X POST "http://127.0.0.1:9090/config" \
  -H "Content-Type: application/json" \
  -d '{"backend_url":"http://127.0.0.1:8080"}' >/dev/null || true

echo "Starting dashboard static server on 127.0.0.1:5173"
(
  cd "$ROOT_DIR/dashboard"
  python3 -m http.server 5173 > "$STORAGE_DIR/dashboard.log" 2>&1
) &
echo $! > "$STORAGE_DIR/dashboard.pid"

if command -v npm >/dev/null 2>&1; then
  echo "Starting Next.js Frontend Dashboard on 127.0.0.1:3000"
  (
    cd "$ROOT_DIR/frontend"
    if [ ! -d "node_modules" ]; then
      npm install --no-audit --no-fund
    fi
    npm run dev > "$STORAGE_DIR/frontend.log" 2>&1
  ) &
  echo $! > "$STORAGE_DIR/frontend.pid"
fi

cat <<EOF
All services started.
- Backend:   http://127.0.0.1:8080/health
- Agent:     http://127.0.0.1:9090/health
- Next.js:   http://127.0.0.1:3000/dashboard
- Dashboard: http://127.0.0.1:5173/index.html

Logs:
- $STORAGE_DIR/backend.log
- $STORAGE_DIR/agent.log
- $STORAGE_DIR/frontend.log
- $STORAGE_DIR/dashboard.log
EOF


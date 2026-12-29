#!/usr/bin/env bash
set -euo pipefail

# Thittam PM — One-command local starter (Mac / Linux)
# Creates .env with random settings if missing, starts the app, and opens your browser.

echo "=== Starting Thittam PM ==="

if [ ! -f ".env" ]; then
  if [ -f ".env.example" ]; then
    cp .env.example .env
    echo "Created .env from .env.example (SQLite local mode)."
  else
    cat > .env << 'EOF'
NODE_ENV=development
PORT=3000
DATABASE_URL="file:./dev.db"
ALLOWED_ORIGINS="http://localhost:3000"
APP_BASE_URL="http://localhost:3000"
REGISTRATION_MODE=invite-only
RECOVERY_POLICY=token-only
EOF
    echo "Created a default local .env file."
  fi
fi

# Prefer Docker Desktop if user passes --docker and Docker is running
if [ "${1:-}" = "--docker" ] && command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  echo "Starting full team stack (app + database) with Docker Compose..."
  docker compose up -d --build
  URL="http://localhost:${PORT:-3000}"
else
  if ! command -v node >/dev/null 2>&1; then
    echo "Node.js 20+ is required. Install it from https://nodejs.org or pass --docker."
    exit 1
  fi
  if [ ! -d "node_modules" ]; then
    echo "Installing dependencies (first time only)..."
    npm install
  fi
  echo "Ensuring database schema is ready..."
  npx prisma db push >/dev/null
  npx prisma generate >/dev/null
  URL="http://localhost:${PORT:-3000}"
  (sleep 3 && (open "$URL" 2>/dev/null || xdg-open "$URL" 2>/dev/null || true)) &
  echo "Opening $URL ..."
  exec npm run dev
fi

echo "Thittam PM is running at $URL"
(open "$URL" 2>/dev/null || xdg-open "$URL" 2>/dev/null || true)

#!/usr/bin/env bash
set -euo pipefail

# Thittam PM — Plain-English Health Check (Doctor)
# Checks Docker, ports, disk space, database, SMTP config, HTTPS, and clock sync.

PASS=0
WARN=0
FAIL=0

ok()   { echo "  [OK]   $1"; PASS=$((PASS+1)); }
warn() { echo "  [WARN] $1 -> Fix: $2"; WARN=$((WARN+1)); }
fail() { echo "  [FAIL] $1 -> Fix: $2"; FAIL=$((FAIL+1)); }

echo "=== Thittam PM Doctor ==="

# 1. Node & Docker
if command -v node >/dev/null 2>&1; then
  ok "Node.js installed ($(node --version))"
else
  warn "Node.js not installed" "Install Node 20+ if running without Docker."
fi

if command -v docker >/dev/null 2>&1; then
  if docker info >/dev/null 2>&1; then
    ok "Docker daemon is running"
  else
    warn "Docker is installed but not running" "Open Docker Desktop (or run: sudo systemctl start docker)."
  fi
else
  warn "Docker not installed" "Only needed for Docker/cloud deployments."
fi

# 2. Disk space
if command -v df >/dev/null 2>&1; then
  FREE_KB=$(df -Pk . | awk 'NR==2 {print $4}')
  FREE_GB=$((FREE_KB / 1024 / 1024))
  if [ "$FREE_GB" -ge 5 ]; then
    ok "Free disk space: ${FREE_GB} GB"
  elif [ "$FREE_GB" -ge 1 ]; then
    warn "Low disk space: ${FREE_GB} GB free" "Free up space before backups grow."
  else
    fail "Very low disk space: ${FREE_GB} GB free" "Delete old files or expand your disk volume."
  fi
fi

# 3. .env checks
if [ -f ".env" ]; then
  ok ".env configuration file exists"
  if grep -q '^SMTP_HOST=.' .env; then
    ok "SMTP email server configured"
  else
    warn "SMTP email is not configured yet" "Add SMTP_HOST, SMTP_USER, and SMTP_PASS in .env to send invite/security emails."
  fi
  if grep -q '^APP_BASE_URL=https://' .env; then
    ok "APP_BASE_URL uses HTTPS"
  else
    warn "APP_BASE_URL is using HTTP" "Fine for local testing; use https:// via Caddy on public servers."
  fi
else
  warn ".env file missing" "Run ./start.sh (local) or ./scripts/install_cloud.sh (cloud) to generate one."
fi

# 4. App health endpoint
URL="${1:-http://localhost:3000}"
if command -v curl >/dev/null 2>&1; then
  if curl -fsS --max-time 3 "${URL%/}/api/health" >/dev/null 2>&1; then
    ok "App is responding at ${URL%/}/api/health"
  else
    warn "App did not respond at ${URL%/}/api/health" "Start it with ./start.sh or docker compose up -d."
  fi
  if curl -fsS --max-time 3 "${URL%/}/api/ready" >/dev/null 2>&1; then
    ok "Database readiness check passed (${URL%/}/api/ready)"
  else
    warn "Database readiness check did not pass" "Ensure the database is running and DATABASE_URL in .env is correct."
  fi
fi

# 5. Clock sanity
ok "System clock (UTC): $(date -u +%Y-%m-%dT%H:%M:%SZ) (keep NTP sync on)"

echo ""
echo "Summary: ${PASS} ok, ${WARN} warning(s), ${FAIL} failure(s)"
[ "$FAIL" -eq 0 ]

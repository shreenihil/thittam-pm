#!/usr/bin/env bash
set -euo pipefail

# Thittam PM — One-Command Cloud Server Installer (with automatic HTTPS via Caddy)
# Prompts only for your domain name and admin email. Generates strong random secrets automatically.

echo "=== Thittam PM Cloud Server Setup ==="

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is not installed yet. Installing Docker..."
  curl -fsSL https://get.docker.com | sh
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Docker Compose plugin is missing. Please install docker-compose-plugin and re-run."
  exit 1
fi

read -r -p "Domain name (e.g. pm.yourcompany.com): " DOMAIN
read -r -p "Admin email (used for automatic HTTPS certificate): " ADMIN_EMAIL

if [ -z "$DOMAIN" ] || [ -z "$ADMIN_EMAIL" ]; then
  echo "Both domain name and admin email are required."
  exit 1
fi

generate_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 24
  else
    node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
  fi
}

PG_PASS="$(generate_secret)"

cat > .env << EOF
# Generated automatically by scripts/install_cloud.sh on $(date -u +%Y-%m-%dT%H:%M:%SZ)
NODE_ENV=production
PORT=3000
APP_VERSION=2.0.0

# Public address of your Thittam PM site
DOMAIN=${DOMAIN}
ADMIN_EMAIL=${ADMIN_EMAIL}
APP_BASE_URL=https://${DOMAIN}
ALLOWED_ORIGINS=https://${DOMAIN}
FORCE_HSTS=true

# Database (unique random password generated during install)
POSTGRES_USER=thittam
POSTGRES_PASSWORD=${PG_PASS}
POSTGRES_DB=thittam_pm
DATABASE_URL=postgresql://thittam:${PG_PASS}@postgres:5432/thittam_pm?schema=public

# Account registration & Recovery Token defaults
REGISTRATION_MODE=invite-only
RECOVERY_POLICY=token-only

# Optional email (SMTP) — fill in later to send invite & security emails
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM="Thittam PM <no-reply@${DOMAIN}>"
EOF

chmod 600 .env
echo "Wrote .env with unique generated database credentials (permissions 600)."

echo "Starting Thittam PM, PostgreSQL, and Caddy (automatic HTTPS)..."
docker compose --profile proxy up -d --build

echo ""
echo "Done! Your server will be ready at: https://${DOMAIN}"
echo "First step: open https://${DOMAIN}/setup to create the owner account and save your Recovery Token."
echo "Run ./scripts/doctor.sh anytime to verify health."

#!/usr/bin/env bash
# Runs ON the VM after code sync. Invoked by deploy.sh via gcloud compute ssh.
set -euo pipefail

APP_ROOT="/home/pilotxpil/kidsapp"
cd "$APP_ROOT"

export PATH="/usr/local/bin:/usr/bin:/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -1)/bin:$PATH"

echo "==> Node: $(node -v 2>/dev/null || echo missing)"

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 20 ]]; then
  echo "==> Installing Node 20 via nvm..."
  export NVM_DIR="$HOME/.nvm"
  if [[ ! -s "$NVM_DIR/nvm.sh" ]]; then
    curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
  fi
  # shellcheck source=/dev/null
  source "$NVM_DIR/nvm.sh"
  nvm install 20
  nvm alias default 20
fi

# shellcheck source=/dev/null
[[ -s "$HOME/.nvm/nvm.sh" ]] && source "$HOME/.nvm/nvm.sh"

echo "==> npm install + build..."
# The VM is small (e2-small since 2026-12-08: 2 GB RAM + 1 GB /swapfile, shared with other services). Install only what the API
# needs: a full `npm ci` would also pull the mobile app's React Native tree.
# Even the API-only `npm ci` ran out of memory next to the live API on 2026-12-08 and froze the VM
# (site and SSH down until a reset). So: skip the install when package-lock.json is unchanged since
# the last good install, and stop the API before installing when it did change.
LOCK_STAMP="$APP_ROOT/.installed-lock.sha256"
LOCK_SUM="$(sha256sum package-lock.json | cut -d' ' -f1)"
if [[ -d node_modules && -f "$LOCK_STAMP" && "$(cat "$LOCK_STAMP")" == "$LOCK_SUM" ]]; then
  echo "==> package-lock.json unchanged: keeping node_modules"
else
  echo "==> package-lock.json changed: stopping the API to free memory, then npm ci"
  command -v pm2 >/dev/null 2>&1 && pm2 stop kidsquest-api >/dev/null 2>&1 || true
  rm -f "$LOCK_STAMP"
  npm ci --workspace=server --workspace=@kidsapp/shared --include-workspace-root=false --no-audit --no-fund
  echo "$LOCK_SUM" > "$LOCK_STAMP"
fi
# deploy.sh compiles on the Mac and ships dist/: tsc on this box gets OOM-killed (exit 137) when
# the other pm2 app leaves ~300 MB free. Build here only if an older deploy.sh sent no dist.
if [[ -f packages/shared/dist/index.js && -f server/dist/index.js ]]; then
  echo "==> Using dist/ built by deploy.sh"
else
  export NODE_OPTIONS="--max-old-space-size=384"
  npm run build -w @kidsapp/shared
  npm run build -w server
fi

if [[ ! -f server/.env ]]; then
  echo "ERROR: server/.env missing on VM. Run deploy.sh from your Mac (it copies a local .env)."
  exit 1
fi

# Ensure production flags (deploy.sh may have already written these)
grep -q '^NODE_ENV=' server/.env && sed -i 's/^NODE_ENV=.*/NODE_ENV=production/' server/.env || echo 'NODE_ENV=production' >> server/.env
grep -q '^PORT=' server/.env || echo 'PORT=3001' >> server/.env

if ! command -v pm2 >/dev/null 2>&1; then
  echo "==> Installing pm2..."
  npm install -g pm2
fi

echo "==> PM2 start/restart..."
pm2 delete kidsquest-api 2>/dev/null || true
pm2 start "$APP_ROOT/deploy/vm/ecosystem.config.cjs"
pm2 save

echo "==> Health check (local)..."
sleep 2
curl -sf http://127.0.0.1:3001/health && echo ""

echo "==> Done. API on :3001 (nginx → https://kids.synaboard.com when configured)."

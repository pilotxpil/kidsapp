#!/usr/bin/env bash
# Deploy KidsQuest API to the Synaboard GCP VM (same as batumtumim).
# Prerequisite: gcloud auth login (once on this Mac)
set -euo pipefail

INSTANCE="instance-20251228-103624"
ZONE="us-central1-c"
PROJECT="synaboard-482321"
REMOTE_USER="pilotxpil"
REMOTE_DIR="/home/pilotxpil/kidsapp"
SUBDOMAIN="kids.synaboard.com"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../" && pwd)"

export PATH="/opt/homebrew/share/google-cloud-sdk/bin:/opt/homebrew/bin:$PATH"

if ! command -v gcloud >/dev/null 2>&1; then
  echo "Install gcloud: brew install --cask google-cloud-sdk"
  exit 1
fi

if ! gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null | grep -q .; then
  echo "Run first: gcloud auth login"
  exit 1
fi

gcloud config set project "$PROJECT" --quiet

if [[ ! -f "$REPO_ROOT/server/.env" ]]; then
  echo "Missing $REPO_ROOT/server/.env — copy from server/.env.example and set MONGODB_URI."
  exit 1
fi

if grep -q 'kidsapp-dev-secret' "$REPO_ROOT/server/.env"; then
  echo "WARNING: JWT_SECRET in server/.env looks like dev default — change before production."
fi

if [[ "${SKIP_STORE_SYNC:-}" == "1" ]]; then
  # Deploying the API ahead of a store build: keep advertising the current store version so
  # installed apps are not told to update to a version the store does not have yet.
  echo "==> SKIP_STORE_SYNC=1: leaving STORE_VERSION_* in server/.env unchanged"
else
  # STORE_VERSION=x.y.z advertises that version instead of app.json's (app.json ahead of the store).
  echo "==> Syncing STORE_VERSION_* from ${STORE_VERSION:+STORE_VERSION=$STORE_VERSION, not }apps/mobile/app.json..."
  bash "$SCRIPT_DIR/sync-store-version.sh"
fi

echo "==> Building shared + server locally (shipped as-is: the VM has too little free RAM for tsc)..."
cd "$REPO_ROOT"
npm run build -w @kidsapp/shared
npm run build -w server

TMP_TAR="$(mktemp /tmp/kidsapp-deploy.XXXXXX.tgz)"
trap 'rm -f "$TMP_TAR"' EXIT

echo "==> Packaging (server + shared + content packs, no mobile)..."
COPYFILE_DISABLE=1 tar -czf "$TMP_TAR" \
  -C "$REPO_ROOT" \
  --exclude='node_modules' \
  --exclude='.expo' \
  --exclude='.git' \
  --exclude='._*' \
  --exclude='.DS_Store' \
  package.json \
  package-lock.json \
  packages/shared \
  content \
  server \
  deploy/vm

REMOTE_HOST="${REMOTE_USER}@${INSTANCE}"

echo "==> Upload tarball..."
gcloud compute scp "$TMP_TAR" "${REMOTE_HOST}:~/kidsapp-deploy.tgz" --zone="$ZONE" --project="$PROJECT"

echo "==> Upload server/.env (secrets stay off git)..."
gcloud compute scp "$REPO_ROOT/server/.env" "${REMOTE_HOST}:~/kidsapp-server.env" --zone="$ZONE" --project="$PROJECT"

REMOTE_SCRIPT=$(cat <<'REMOTE'
set -euo pipefail
mkdir -p /home/pilotxpil/kidsapp
cd /home/pilotxpil/kidsapp
tar -xzf ~/kidsapp-deploy.tgz
mv -f ~/kidsapp-server.env server/.env
chmod 600 server/.env
bash deploy/vm/remote-setup.sh
REMOTE
)

echo "==> Remote install + pm2..."
gcloud compute ssh "$REMOTE_HOST" --zone="$ZONE" --project="$PROJECT" --command="$REMOTE_SCRIPT"

EXTERNAL_IP="$(gcloud compute instances describe "$INSTANCE" --zone="$ZONE" --project="$PROJECT" --format='get(networkInterfaces[0].accessConfigs[0].natIP)')"
echo ""
echo "=============================================="
echo " API deployed on VM (port 3001, pm2: kidsquest-api)"
echo " External IP: $EXTERNAL_IP"
echo ""
echo " Next (once DNS A record exists for $SUBDOMAIN → $EXTERNAL_IP):"
echo "   gcloud compute ssh $REMOTE_HOST --zone=$ZONE --project=$PROJECT"
echo "   sudo cp $REMOTE_DIR/deploy/vm/nginx-kidsquest.conf /etc/nginx/sites-available/kidsquest"
echo "   sudo ln -sf /etc/nginx/sites-available/kidsquest /etc/nginx/sites-enabled/"
echo "   sudo nginx -t && sudo systemctl reload nginx"
echo "   sudo certbot --nginx -d $SUBDOMAIN"
echo ""
echo " Then set EAS production env:"
echo "   EXPO_PUBLIC_API_URL=https://$SUBDOMAIN"
echo "=============================================="

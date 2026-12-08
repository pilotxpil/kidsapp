#!/usr/bin/env bash
# Copy the newest database backup the API made on the VM (~/kidsquest-backups, see
# server/src/services/backup.ts) to this Mac, so a copy also lives off the VM.
#   ./deploy/vm/pull-backups.sh            → ../kidsapp-backups/vm/<folder>
# Restore it into a LOCAL database:
#   MONGODB_URI=mongodb://localhost:27017/kidsapp-copy npm run backup:restore -w server -- <folder>
set -euo pipefail

INSTANCE="instance-20251228-103624"
ZONE="us-central1-c"
PROJECT="synaboard-482321"
REMOTE_USER="pilotxpil"
REMOTE_DIR="/home/pilotxpil/kidsquest-backups"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../" && pwd)"
LOCAL_DIR="${BACKUP_LOCAL_DIR:-$REPO_ROOT/../kidsapp-backups/vm}"

export PATH="/opt/homebrew/share/google-cloud-sdk/bin:/opt/homebrew/bin:$PATH"

latest="$(gcloud compute ssh "$REMOTE_USER@$INSTANCE" --zone "$ZONE" --project "$PROJECT" --quiet \
  --command "ls -1 $REMOTE_DIR 2>/dev/null | grep -E '^[0-9]{4}-' | sort | tail -1" 2>/dev/null | tr -d '\r')"
if [[ -z "$latest" ]]; then
  echo "No backups found in $REMOTE_DIR on the VM yet."
  exit 1
fi

mkdir -p "$LOCAL_DIR"
if [[ -d "$LOCAL_DIR/$latest" ]]; then
  echo "Already here: $LOCAL_DIR/$latest"
  exit 0
fi
gcloud compute scp --recurse --zone "$ZONE" --project "$PROJECT" --quiet \
  "$REMOTE_USER@$INSTANCE:$REMOTE_DIR/$latest" "$LOCAL_DIR/"
echo "Copied $latest → $LOCAL_DIR/$latest"

#!/usr/bin/env bash
# Copy the newest database backup the API made (server/src/services/backup.ts) to this Mac.
#   ./deploy/vm/pull-backups.sh            → from the VM (~/kidsquest-backups) to ../kidsapp-backups/vm/<folder>
#   ./deploy/vm/pull-backups.sh --gcs      → from the Cloud Storage copy (works without the VM)
#                                            to ../kidsapp-backups/gcs/<folder>
# Restore it into a LOCAL database:
#   MONGODB_URI=mongodb://localhost:27017/kidsapp-copy npm run backup:restore -w server -- <folder>
set -euo pipefail

INSTANCE="instance-20251228-103624"
ZONE="us-central1-c"
PROJECT="synaboard-482321"
REMOTE_USER="pilotxpil"
REMOTE_DIR="/home/pilotxpil/kidsquest-backups"
BUCKET="${BACKUP_GCS_BUCKET:-kidsquest-backups-synaboard}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../" && pwd)"

export PATH="/opt/homebrew/share/google-cloud-sdk/bin:/opt/homebrew/bin:$PATH"

if [[ "${1:-}" == "--gcs" ]]; then
  LOCAL_DIR="${BACKUP_LOCAL_DIR:-$REPO_ROOT/../kidsapp-backups/gcs}"
  latest="$(gcloud storage ls "gs://$BUCKET/" --project "$PROJECT" | sed -E 's#^gs://[^/]+/##; s#/$##' | grep -E '^[0-9]{4}-' | sort | tail -1)"
  if [[ -z "$latest" ]]; then
    echo "No backups found in gs://$BUCKET yet."
    exit 1
  fi
  mkdir -p "$LOCAL_DIR"
  if [[ -d "$LOCAL_DIR/$latest" ]]; then
    echo "Already here: $LOCAL_DIR/$latest"
    exit 0
  fi
  gcloud storage cp -r "gs://$BUCKET/$latest" "$LOCAL_DIR/" --project "$PROJECT"
  echo "Copied gs://$BUCKET/$latest → $LOCAL_DIR/$latest"
  exit 0
fi

LOCAL_DIR="${BACKUP_LOCAL_DIR:-$REPO_ROOT/../kidsapp-backups/vm}"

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

#!/usr/bin/env bash
# Automated daily compressed PostgreSQL backup to private Cloudflare R2 bucket.
# Reads DATABASE_URL, R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY from env (never hardcode secrets).
# Usage (cron at 02:30 IST): 30 2 * * * /path/to/scripts/backup-postgres-to-r2.sh

set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must be set}"
: "${R2_ACCOUNT_ID:?R2_ACCOUNT_ID must be set}"
: "${R2_BUCKET_NAME:?R2_BUCKET_NAME must be set}"
: "${R2_ACCESS_KEY_ID:?R2_ACCESS_KEY_ID must be set}"
: "${R2_SECRET_ACCESS_KEY:?R2_SECRET_ACCESS_KEY must be set}"

BACKUP_DATE="$(TZ=Asia/Kolkata date +%Y-%m-%d)"
TMP_FILE="/tmp/patrakosh-${BACKUP_DATE}.sql.gz"
R2_ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
R2_KEY="backups/patrakosh-${BACKUP_DATE}.sql.gz"

trap 'rm -f "$TMP_FILE"' EXIT

echo "[patrakosh-backup] Dumping PostgreSQL database..."
pg_dump --no-owner --no-acl "$DATABASE_URL" | gzip -9 > "$TMP_FILE"

echo "[patrakosh-backup] Uploading $(du -h "$TMP_FILE" | cut -f1) to s3://${R2_BUCKET_NAME}/${R2_KEY}..."
AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" \
AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
AWS_DEFAULT_REGION="auto" \
aws s3 cp "$TMP_FILE" "s3://${R2_BUCKET_NAME}/${R2_KEY}" --endpoint-url "$R2_ENDPOINT"

echo "[patrakosh-backup] Completed cleanly."

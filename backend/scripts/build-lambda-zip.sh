#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$BACKEND_DIR/bin"

mkdir -p "$OUT_DIR"
rm -f "$OUT_DIR/bootstrap" "$OUT_DIR/patrakosh-lambda-arm64.zip"

cd "$BACKEND_DIR"
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 \
  go build -tags lambda.norpc -trimpath -ldflags="-s -w" \
  -o "$OUT_DIR/bootstrap" ./cmd/server

chmod 755 "$OUT_DIR/bootstrap"
(cd "$OUT_DIR" && zip -q -j patrakosh-lambda-arm64.zip bootstrap)

echo "Built $OUT_DIR/patrakosh-lambda-arm64.zip ($(du -h "$OUT_DIR/patrakosh-lambda-arm64.zip" | awk '{print $1}'))"

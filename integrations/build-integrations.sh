#!/usr/bin/env bash

set -e

INTEGRATIONS_DIR="./"

for dir in "$INTEGRATIONS_DIR"/*/; do
  if [ -f "$dir/package.json" ]; then
    echo "Building $(basename "$dir")..."
    (cd "$dir" && npm run build)
  fi
done

echo "All integrations built."
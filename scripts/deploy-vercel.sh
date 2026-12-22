#!/usr/bin/env bash
# Deploy Central Reserve Bank to Vercel using credentials from backend/.env
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f backend/.env ]; then
  echo "Missing backend/.env" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source backend/.env
set +a

: "${JWT_SECRET:?JWT_SECRET missing}"
: "${FIREBASE_PROJECT_ID:?FIREBASE_PROJECT_ID missing}"
: "${FIREBASE_CLIENT_EMAIL:?FIREBASE_CLIENT_EMAIL missing}"
: "${FIREBASE_PRIVATE_KEY:?FIREBASE_PRIVATE_KEY missing}"
: "${FIREBASE_STORAGE_BUCKET:?FIREBASE_STORAGE_BUCKET missing}"

vercel --prod --yes --name central-reserve-bank \
  --build-env ALLOW_AUTO_SEED=false \
  --build-env JWT_SECRET="$JWT_SECRET" \
  --build-env FIREBASE_PROJECT_ID="$FIREBASE_PROJECT_ID" \
  --build-env FIREBASE_CLIENT_EMAIL="$FIREBASE_CLIENT_EMAIL" \
  --build-env FIREBASE_PRIVATE_KEY="$FIREBASE_PRIVATE_KEY" \
  --build-env FIREBASE_STORAGE_BUCKET="$FIREBASE_STORAGE_BUCKET" \
  --env NODE_ENV=production \
  --env ALLOW_AUTO_SEED=false \
  --env JWT_SECRET="$JWT_SECRET" \
  --env FIREBASE_PROJECT_ID="$FIREBASE_PROJECT_ID" \
  --env FIREBASE_CLIENT_EMAIL="$FIREBASE_CLIENT_EMAIL" \
  --env FIREBASE_PRIVATE_KEY="$FIREBASE_PRIVATE_KEY" \
  --env FIREBASE_STORAGE_BUCKET="$FIREBASE_STORAGE_BUCKET" \
  --env CORS_ORIGIN=""

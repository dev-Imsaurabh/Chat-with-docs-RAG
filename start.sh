#!/usr/bin/env bash
# One-command start for ViralLens.
set -e
cd "$(dirname "$0")"

if [ ! -f server/.env ]; then
  echo "==> server/.env missing. Copy .env.example and set OPENROUTER_API_KEY:"
  echo "    cp .env.example server/.env && \$EDITOR server/.env"
  exit 1
fi

echo "==> Installing server deps…"
(cd server && [ -d node_modules ] || npm install)
echo "==> Installing web deps…"
(cd web && [ -d node_modules ] || npm install)

echo "==> Starting API on :4000 and Web on :3000"
(cd server && npm run dev) &
(cd web && npm run dev) &
wait

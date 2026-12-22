#!/usr/bin/env bash
# Deploy on bagels-prod. deploy.bagels.io runs this in the site folder after
# `git reset --hard origin/<branch>` (bagels-io/infra: sites/<domain>.yml, `deploy: deploy.sh`).
# It builds, tests, migrates on first request, and (re)starts the PM2 process in ecosystem.config.cjs.
set -euo pipefail
cd "$(dirname "$0")"

NAME=worrymonster
PORT="${PORT:-3301}"   # keep in step with ecosystem.config.cjs and the infra site file

npm ci --no-audit --no-fund
npm test
# Keep the last week's built files too: pages opened before a deploy may still ask for them.
OLD="$(mktemp -d)"
trap 'rm -rf "$OLD"' EXIT
if [ -d .next/static ]; then cp -a .next/static/. "$OLD"; fi
npm run build
cp -a --update=none "$OLD"/. .next/static/
find .next/static -type f -mtime +7 -delete
# Turbopack's build cache only speeds up the next build; don't keep it on the server.
rm -rf .next/cache
mkdir -p data   # the SQLite database (gitignored, kept across deploys)

# A reload keeps the script PM2 first started, so a process still on another one (server.js, before
# this was a Next.js app) has to be removed first or it would never come back up.
NEXT="$PWD/node_modules/next/dist/bin/next"
RUNNING="$(pm2 jlist 2>/dev/null | NAME="$NAME" node -e '
  let s = "";
  process.stdin.on("data", (d) => (s += d)).on("end", () => {
    const list = JSON.parse(s.match(/\[\{.*\}\]/s)?.[0] ?? "[]");
    console.log(list.find((p) => p.name === process.env.NAME)?.pm2_env.pm_exec_path ?? "");
  });' || true)"
if [ -n "$RUNNING" ] && [ "$RUNNING" != "$NEXT" ]; then pm2 delete "$NAME"; fi
PORT="$PORT" pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save

# /up checks the app and its database (and applies any new migration).
for _ in $(seq 1 15); do
  if curl -sf -o /dev/null "http://127.0.0.1:$PORT/up"; then
    echo "Deployed: $NAME serving on port $PORT"
    exit 0
  fi
  sleep 1
done
echo "WARNING: $NAME not answering on port $PORT. Check: pm2 logs $NAME" >&2
exit 1

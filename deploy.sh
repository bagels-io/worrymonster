#!/usr/bin/env bash
# Deploy on bagels-prod. deploy.bagels.io runs this in the site folder after
# `git reset --hard origin/<branch>` (bagels-io/infra: sites/<domain>.yml, `deploy: deploy.sh`).
# It builds, tests and (re)starts the PM2 process in ecosystem.config.cjs.
set -euo pipefail
cd "$(dirname "$0")"

NAME=worrymonster
PORT="${PORT:-3301}"   # keep in step with ecosystem.config.cjs and the infra site file

npm ci --no-audit --no-fund
npm test
npm run build
find dist/assets -type f -mtime +7 -delete

PORT="$PORT" pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save

for _ in $(seq 1 15); do
  if curl -sf -o /dev/null "http://127.0.0.1:$PORT/up"; then
    echo "Deployed: $NAME serving on port $PORT"
    exit 0
  fi
  sleep 1
done
echo "WARNING: $NAME not answering on port $PORT. Check: pm2 logs $NAME" >&2
exit 1

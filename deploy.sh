#!/usr/bin/env bash
# Deploy on bagels-prod. deploy.bagels.io runs this in the site folder after
# `git reset --hard origin/main` (bagels-io/infra: sites/worrymonster.bagels.io.yml).
#
# Each deploy is built in its own release folder (~/worrymonster-releases/<time>-<commit>) while
# the running app keeps serving the previous one; then ~/worrymonster-current is pointed at the
# new release and pm2 restarts the app from there. Building in place swapped node_modules and .next
# under the live server, so pages opened during a deploy failed (card #749; same setup as
# amazontoshopify, zilchcrm and botcaller). A failed build leaves the live site untouched.
#
# The site folder (~/worrymonster.bagels.io) stays the git checkout and holds what every release
# shares, linked into each one: data/ (the SQLite database) and .env, if there is one.
# The last 2 releases are kept; to roll back by hand:
#   ln -sfn ~/worrymonster-releases/<older> ~/worrymonster-current && pm2 restart worrymonster
set -euo pipefail
cd "$(dirname "$0")"

# System Node, the same one PM2 runs the app with.
export PATH="/usr/bin:$PATH"

export APP_NAME="${APP_NAME:-worrymonster}"
export PORT="${PORT:-3301}"   # keep in step with ecosystem.config.cjs and the infra site file
NAME=$APP_NAME
SITE=$(pwd -P)
RELEASES="$HOME/$NAME-releases"
CURRENT="$HOME/$NAME-current"
KEEP=2

# The app creates an empty database when it finds none, so never go live without the real one.
[ -s "$SITE/data/app.db" ] || { echo "ERROR: $SITE/data/app.db is missing or empty; not deploying" >&2; exit 1; }

mkdir -p "$RELEASES"
REL="$RELEASES/$(date -u +%Y%m%d-%H%M%S)-$(git rev-parse --short=7 HEAD)"
PREV=$(readlink -e "$CURRENT" || true)   # empty on the first deploy with release folders

# A release that fails (install, tests, build) is removed; the live one is never touched.
# (rm -rf removes the links to the shared folder, not what it points to.)
trap 'rm -rf "$REL"' ERR

# A full clone (local, hard-linked objects), so next.config.ts can count the commits.
git clone -q "$SITE" "$REL"
git -C "$REL" remote set-url origin "$(git remote get-url origin)"
if [ -f "$SITE/.env" ]; then ln -s "$SITE/.env" "$REL/.env"; fi

# One build at a time on this server: RAM is tight.
exec 9>"$HOME/.next-build.lock"
flock 9

cd "$REL"
# Same lock file as the live release: hard-link its node_modules (fast, no extra disk).
if [ -n "$PREV" ] && [ -d "$PREV/node_modules" ] && cmp -s package-lock.json "$PREV/package-lock.json"; then
  cp -al "$PREV/node_modules" node_modules
else
  npm ci --no-audit --no-fund
fi
npm test
npm run build
# Keep the last week's built files too: pages opened before a deploy may still ask for them.
# (Hard links, which keep their dates. The first time, they come from the site folder's own build.)
OLD="${PREV:-$SITE}/.next/static"
if [ -d "$OLD" ]; then cp -al --update=none "$OLD"/. .next/static/; fi
find .next/static -type f -mtime +7 -delete
# Turbopack's build cache only speeds up the next build; don't keep it.
rm -rf .next/cache

# Linked after the build, so tests and build never touch the live database. -T fails if data/ is
# already there, rather than putting the link inside it and starting on an empty database.
ln -sT "$SITE/data" data

exec 9>&-   # closed, not just unlocked, so nothing started below inherits it
trap - ERR

# The folder pm2 runs the app from; empty if it isn't in pm2.
# (jlist's JSON is its last line: a pm2 daemon that has just started prints a banner first.)
pm2_cwd() {
  pm2 jlist 2>/dev/null | tail -n 1 | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{let l=[];try{l=JSON.parse(d)}catch{}const p=l.find(p=>p.name===process.argv[1]);console.log(p?p.pm2_env.pm_cwd:"")})' "$NAME"
}

# (Re)starts the app from a folder. pm2 keeps the folder a process was first started from, so one
# that runs from anywhere else is removed first and starts afresh.
start_from() {
  local cwd
  cwd=$(pm2_cwd)
  if [ -n "$cwd" ] && [ "$cwd" != "$1" ]; then pm2 delete "$NAME"; fi
  APP_CWD="$1" pm2 startOrRestart "$1/ecosystem.config.cjs" --update-env
}

# /up checks the app and its database (and applies any new migration).
healthy() {
  for _ in $(seq 1 20); do
    sleep 1
    curl -sf -m 5 -o /dev/null "http://127.0.0.1:$PORT/up" && return 0
  done
  return 1
}

WAS=$(pm2_cwd)
ln -sfn "$REL" "$CURRENT"

if ! start_from "$CURRENT" || ! healthy; then
  echo "ERROR: $NAME not answering on port $PORT after deploying $REL. Check: pm2 logs $NAME" >&2
  if [ -n "$PREV" ] && [ -d "$PREV" ] && [ "$PREV" != "$REL" ]; then
    echo "Rolling back to $PREV" >&2
    ln -sfn "$PREV" "$CURRENT"
    start_from "$CURRENT"
  elif [ "$WAS" = "$SITE" ]; then
    echo "Going back to the build in $SITE" >&2   # the first deploy with release folders
    start_from "$SITE"
    rm -f "$CURRENT"
  fi
  pm2 save
  # Not kept: it would count as one of the releases to roll back to. (Never the one now live.)
  [ "$(readlink -f "$CURRENT" 2>/dev/null || true)" = "$REL" ] || rm -rf "$REL"
  exit 1
fi
pm2 save

# The site folder's own build from before release folders: nothing runs from it now.
rm -rf "$SITE/node_modules" "$SITE/.next"

# Keep the newest $KEEP releases (never the live one).
ls -1d "$RELEASES"/*/ 2>/dev/null | sort | head -n -"$KEEP" | while read -r old; do
  [ "$(readlink -f "$old")" = "$(readlink -f "$CURRENT")" ] || rm -rf "$old"
done

echo "Deployed: $NAME serving on port $PORT from $REL"

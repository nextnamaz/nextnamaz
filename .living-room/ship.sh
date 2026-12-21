#!/usr/bin/env bash
# Ships only the named files (paths inside nn-local) plus apps/index.json, so
# other files that are still being worked on stay as they are on the Pi.
# deploy.sh copies everything. If games.js, kit.js, icons.js, eggs.js or
# phone-tv.js or any app .js is among them (an open page keeps old app code until it reloads), version.txt changes and the TV reloads itself
# the next time nobody is using it.
# Usage: ./ship.sh apps/lanterns.js apps/lanterns.svg
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
ssh_cfg=/tmp/claude-1000/s/391908014300/scratchpad/pi_ssh_config
cd "$here/nn-local"
for f in "$@"; do [ -f "$f" ] || { echo "missing: $f" >&2; exit 1; }; done
ids=$(grep -v '^#' "$here/ready.txt" | while read -r id; do [ -n "$id" ] && [ -f "apps/$id.js" ] && echo "$id"; done)
printf '%s\n' $ids | python3 -c 'import sys, json; print(json.dumps([l.strip() for l in sys.stdin if l.strip()]))' > apps/index.json
files=("$@" apps/index.json)
for f in "$@"; do
  case "$f" in *.js) date +%s%N | sha1sum | cut -c1-12 > version.txt; files+=(version.txt); break ;; esac
done
tar -cz "${files[@]}" | ssh -F "$ssh_cfg" pi 'set -e; sudo tar -xz --no-same-owner -C /var/www/nextnamaz/nn-local; sudo chmod -R u=rwX,go=rX /var/www/nextnamaz/nn-local'
echo "shipped: ${files[*]}"

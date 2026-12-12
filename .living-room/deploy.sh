#!/usr/bin/env bash
# Copies the living-room catalog to the Pi. Only the apps named in ready.txt
# (one id per line, each checked first) are listed in apps/index.json, so
# half-finished ones stay hidden.
# Usage: ./deploy.sh [reload]   ("reload" restarts the TV's browser afterwards)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
ssh_cfg=/tmp/claude-1000/s/391908014300/scratchpad/pi_ssh_config
cd "$here/nn-local"
ids=$(grep -v '^#' "$here/ready.txt" | while read -r id; do [ -n "$id" ] && [ -f "apps/$id.js" ] && echo "$id"; done)
printf '%s\n' $ids | python3 -c 'import sys, json; print(json.dumps([l.strip() for l in sys.stdin if l.strip()]))' > apps/index.json
echo "apps: $(cat apps/index.json)"
# The TV reloads itself (when nobody is using it) once these files change.
{ cat games.js kit.js icons.js eggs.js phone-tv.js 2>/dev/null || true; } | sha1sum | cut -c1-12 > version.txt
# media/ on the Pi holds the offline copies (media/sync.sh) and index.json:
# --delete must never touch it ("P /media/***" protects it; media/duas/ from
# here is still copied over).
tar --exclude=./dev -cz . | ssh -F "$ssh_cfg" pi 'set -e; t=$(mktemp -d); tar -xz -C "$t"; sudo rsync -a --delete --filter="P /media/***" --chown=root:root --chmod=D755,F644 "$t"/ /var/www/nextnamaz/nn-local/ 2>/dev/null || { sudo cp -r "$t"/. /var/www/nextnamaz/nn-local/; sudo chown -R root:root /var/www/nextnamaz/nn-local; sudo chmod -R u=rwX,go=rX /var/www/nextnamaz/nn-local; }; rm -rf "$t"; ls /var/www/nextnamaz/nn-local /var/www/nextnamaz/nn-local/apps | tr "\n" " "; echo'
if [ "${1:-}" = reload ]; then
  ssh -F "$ssh_cfg" pi 'pkill -f "[c]hromium.*--kiosk" || true'
  echo "TV browser restarting (back in about 10 s)"
fi

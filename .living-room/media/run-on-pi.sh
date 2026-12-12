#!/usr/bin/env bash
# Lists the apps' media again, copies the list and sync.sh to the Pi, and runs
# the sync there in the background (it keeps going if this connection drops).
#   ./run-on-pi.sh          start it; follow with: ./run-on-pi.sh log
#   ./run-on-pi.sh log      the sync's output so far
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
ssh_cfg=/tmp/claude-1000/s/391908014300/scratchpad/pi_ssh_config
if [ "${1:-}" = log ]; then
  exec ssh -F "$ssh_cfg" pi 'cat ~/nn-media/sync.log 2>/dev/null || echo "no sync has run yet"'
fi
node "$here/collect.cjs"
ssh -F "$ssh_cfg" pi 'mkdir -p ~/nn-media'
scp -q -F "$ssh_cfg" "$here/sync.sh" "$here/urls.txt" pi:nn-media/
ssh -F "$ssh_cfg" pi 'chmod +x ~/nn-media/sync.sh; nohup ~/nn-media/sync.sh ~/nn-media/urls.txt > ~/nn-media/sync.log 2>&1 < /dev/null & echo "sync started on the Pi (pid $!); ./run-on-pi.sh log to follow"'

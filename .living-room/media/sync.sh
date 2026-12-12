#!/usr/bin/env bash
# Keeps a copy on the Pi of every file in urls.txt (made by collect.cjs), so
# the living-room TV's apps work without Wi-Fi. games.js plays
# /nn-local/media/<key> instead of the web address whenever <key> is listed in
# media/index.json; anything not listed still goes online.
#
# Runs ON the Pi, as pi (see run-on-pi.sh for copying it over):
#   ./sync.sh [--index-only] [urls.txt] [dest]
#     --index-only  fetch nothing; only write index.json from what is there
#     urls.txt      default: next to this script
#     dest          default: /var/www/nextnamaz/nn-local/media
#
# Polite: one request at a time, 0.3 s apart, a plain User-Agent. A 429, 403
# or 503 is retried after growing pauses (or the server's Retry-After); a host
# that keeps refusing is left alone for the rest of the run and reported.
# Never works around a limit.
# Files already there (non-empty, and what their name says) aren't fetched.
# index.json lists only files that are complete: the size the server announced,
# not an HTML page, and the right kind of file inside (mp3, ogg, wav, webm,
# JSON). Nothing is ever deleted; media/duas/ (duas.js's own clips) is left alone.
set -uo pipefail

here=$(cd "$(dirname "$0")" && pwd)
index_only=
if [ "${1:-}" = --index-only ]; then index_only=1; shift; fi
list=${1:-$here/urls.txt}
dest=${2:-/var/www/nextnamaz/nn-local/media}
UA='nn-local-media-sync/1.0'
GAP=0.3                  # seconds between requests, always
read -r -a PAUSES <<<"${NN_SYNC_PAUSES:-10 30 90 270}" # after a refusal: wait, then ask again
NET_RETRIES=2            # no answer at all: try this many more times
NET_GIVE_UP=5            # this many files in a row with no answer: stop the run

umask 022
die() { echo "sync: $*" >&2; exit 1; }
[ -r "$list" ] || die "no list at $list (make it with: node pi-local/media/collect.cjs)"
command -v curl >/dev/null || die "curl is missing"
command -v python3 >/dev/null || die "python3 is missing"

exec 9>"${TMPDIR:-/tmp}/nn-media-sync.lock"
flock -n 9 || die "another sync is running"

me="$(id -un):$(id -gn)"
if [ ! -d "$dest" ]; then
  mkdir -p -- "$dest" 2>/dev/null || sudo -n install -d -o "${me%%:*}" -g "${me##*:}" -m 755 -- "$dest" || die "can't make $dest"
fi
# deploy.sh may have handed media/ itself to root (when it ships media/duas/).
[ -w "$dest" ] || sudo -n chown -- "$me" "$dest" || die "can't write to $dest"
chmod 755 "$dest" 2>/dev/null || true
# The copies themselves (one folder per host, and index.json) stay ours too.
while IFS= read -r -d '' d; do
  sudo -n chown -R -- "$me" "$d" || die "can't take back $d"
done < <(find "$dest" -mindepth 1 -maxdepth 1 -name '*.*' ! -user "$(id -un)" -print0)

# ------------------------------------------------------------- checks --

kind_of() { # the kind of file a key should be, from its name
  local k=${1,,}
  case $k in
    *.mp3) echo mp3 ;;
    *.ogg | *.oga | *.opus) echo ogg ;;
    *.wav) echo wav ;;
    *.webm) echo webm ;;
    *.json | api.*) echo json ;; # API answers have no extension
    *) echo any ;;
  esac
}

content_ok() { # file kind: is it really that kind of file?
  local f=$1 hex
  [ -s "$f" ] || return 1
  hex=$(od -An -tx1 -N12 -- "$f" | tr -d ' \n')
  case $2 in
    mp3) [[ $hex == 494433* || $hex =~ ^ff[ef][0-9a-f] ]] ;; # ID3 tag or an MPEG frame
    ogg) [[ $hex == 4f676753* ]] ;;                          # OggS
    wav) [[ $hex =~ ^52494646[0-9a-f]{8}57415645 ]] ;;       # RIFF....WAVE
    webm) [[ $hex == 1a45dfa3* ]] ;;                         # EBML
    json)
      python3 -I -c '
import json, sys
d = json.load(open(sys.argv[1], encoding="utf-8"))
sys.exit(1 if isinstance(d, dict) and "code" in d and d["code"] != 200 else 0)' "$f" 2>/dev/null
      ;;
    *) [[ $hex != 3c* ]] ;; # anything but a page of markup
  esac
}

type_ok() { # content-type kind
  local t=${1,,}
  t=${t%%;*}
  case $t in text/html* | application/xhtml*) return 1 ;; esac
  case $2 in
    json) return 0 ;;
    any) return 0 ;;
    *) [[ $t != text/* ]] ;;
  esac
}

# ------------------------------------------------------------ download --

declare -A refused=() got=() got_bytes=()
fetched=0 present=0 skipped=0 net_row=0
failures=()

fetch() { # url file -> code, type, size, content-length, retry-after
  curl -sS -L --max-redirs 3 --proto '=https,http' -A "$UA" \
    --connect-timeout 20 --max-time 600 -o "$2" \
    -w '%{http_code}\t%{content_type}\t%{size_download}\t%header{content-length}\t%header{retry-after}' \
    -- "$1" 2>/dev/null
}

total=$(grep -cv '^#' "$list" || true)
n=0
echo "sync: $total files in $(basename "$list") -> $dest${index_only:+ (index only, nothing fetched)}"

[ -n "$index_only" ] || while IFS=$'\t' read -r key url _ <&3; do
  [ -n "$key" ] || continue
  n=$((n + 1))
  host=${key%%/*}
  case "/$key/" in
    */../* | */./* | *//*) failures+=("$key: unsafe path, skipped"); continue ;;
  esac
  case $url in https://* | http://*) ;; *) failures+=("$key: not a web address"); continue ;; esac
  file=$dest/$key
  kind=$(kind_of "$key")
  if [ -s "$file" ] && content_ok "$file" "$kind"; then
    present=$((present + 1))
    continue
  fi
  if [ -n "${refused[$host]:-}" ]; then
    skipped=$((skipped + 1))
    continue
  fi
  mkdir -p -- "$(dirname -- "$file")" || { failures+=("$key: can't make its folder"); continue; }
  tmp=$file.part
  refusals=0 tries=0
  while :; do
    out=$(fetch "$url" "$tmp")
    sleep "$GAP"
    IFS=$'\t' read -r code ctype size clen retry <<<"$out"
    code=${code:-000}
    case $code in
      200)
        net_row=0
        if ! type_ok "$ctype" "$kind"; then
          failures+=("$key: the server sent ${ctype:-no type}, not $kind data")
        elif [[ $clen =~ ^[0-9]+$ ]] && [ "$clen" != "$size" ]; then
          failures+=("$key: incomplete ($size of $clen bytes)")
        elif ! content_ok "$tmp" "$kind"; then
          failures+=("$key: not $kind data inside (${ctype:-no type})")
        elif mv -f -- "$tmp" "$file" && chmod 644 -- "$file"; then
          fetched=$((fetched + 1))
          printf '[%d/%d] %s (%s KB)\n' "$n" "$total" "$key" "$((size / 1024))"
        else
          failures+=("$key: can't save it")
        fi
        break
        ;;
      429 | 403 | 503)
        net_row=0
        if [ "$refusals" -lt "${#PAUSES[@]}" ]; then
          wait=${PAUSES[$refusals]}
          if [[ $retry =~ ^[0-9]+$ ]] && [ "$retry" -gt "$wait" ]; then wait=$((retry > 900 ? 900 : retry)); fi
          refusals=$((refusals + 1))
          echo "sync: $host answered $code for $key; waiting ${wait}s (try $refusals of ${#PAUSES[@]})"
          sleep "$wait"
          continue
        fi
        refused[$host]=$code
        failures+=("$key: $host kept answering $code; $host left alone for the rest of this run")
        echo "sync: $host keeps answering $code: stopping $host"
        break
        ;;
      000 | 5??)
        if [ "$tries" -lt "$NET_RETRIES" ]; then
          tries=$((tries + 1))
          sleep $((5 * tries))
          continue
        fi
        failures+=("$key: no answer (HTTP $code)")
        [ "$code" = 000 ] && net_row=$((net_row + 1))
        break
        ;;
      *)
        net_row=0
        failures+=("$key: HTTP $code")
        break
        ;;
    esac
  done
  rm -f -- "$tmp"
  if [ "$net_row" -ge "$NET_GIVE_UP" ]; then
    failures+=("stopped early: $NET_GIVE_UP files in a row had no answer (is the internet up?)")
    echo "sync: no internet, it seems; stopping (what's here is still indexed)"
    break
  fi
done 3< <(grep -v '^#' "$list")

# --------------------------------------------------------------- index --

keys=$(mktemp) || die "no temp file"
trap 'rm -f "$keys"' EXIT
missing=0
while IFS=$'\t' read -r key _ <&3; do
  [ -n "$key" ] || continue
  case "/$key/" in */../* | */./* | *//*) continue ;; esac
  file=$dest/$key
  if [ -s "$file" ] && content_ok "$file" "$(kind_of "$key")"; then
    printf '%s\n' "$key" >>"$keys"
    host=${key%%/*}
    got[$host]=$((${got[$host]:-0} + 1))
    got_bytes[$host]=$((${got_bytes[$host]:-0} + $(stat -c %s -- "$file")))
  else
    missing=$((missing + 1))
  fi
done 3< <(grep -v '^#' "$list")

# (A deploy during a long run may have handed media/ back to root.)
[ -w "$dest" ] || sudo -n chown -- "$me" "$dest" || true
python3 -I -c '
import json, sys
keys = [l.rstrip("\n") for l in open(sys.argv[1], encoding="utf-8") if l.strip()]
json.dump(keys, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=0)
' "$keys" "$dest/.index.json.tmp" && chmod 644 "$dest/.index.json.tmp" && mv -f "$dest/.index.json.tmp" "$dest/index.json" ||
  die "couldn't write index.json"

echo
echo "sync: done. $fetched fetched now, $present were already here, $missing not available."
for h in "${!got[@]}"; do
  printf '  %-24s %5d files  %8.1f MB\n' "$h" "${got[$h]}" "$(echo "${got_bytes[$h]}" | awk '{print $1 / 1048576}')"
done | sort
echo "  index.json: $(wc -l <"$keys") keys"
if [ "${#refused[@]}" -gt 0 ]; then
  for h in "${!refused[@]}"; do echo "  REFUSED: $h (HTTP ${refused[$h]}); $skipped files not asked for"; done
fi
if [ "${#failures[@]}" -gt 0 ]; then
  echo "  problems (${#failures[@]}):"
  printf '    %s\n' "${failures[@]}"
  exit 2
fi

#!/usr/bin/env bash
# NextNamaz kiosk for a Raspberry Pi running Raspberry Pi OS with desktop
# (Bookworm or Trixie). Opens the screen's TV page full screen at every boot
# and keeps it there.
#
# Usage, on the Pi as the desktop user:
#   NEXTNAMAZ_URL="https://www.nextnamaz.com/tv/<id>" bash kiosk-setup.sh
# Without a URL it opens /s, which creates a screen and remembers it in the
# browser. Point it at /tv/<id> once the screen exists, so the kiosk never
# depends on the browser remembering anything.
#
# What it sets up:
#   - Chromium in kiosk mode, started with the desktop session and started
#     again whenever it closes or crashes.
#   - No waiting on the internet beyond a short grace for the Wi-Fi: the TV
#     page keeps a copy of itself (public/tv-sw.js), so after a power cut
#     with the internet still down it shows its last times, not an error.
#   - Touchscreens: no pinch zoom, no swipe-back, no pull-to-refresh.
#   - The screen never blanks, and Wi-Fi power saving is off (on a Pi it
#     drops the connection).
#
# Safe to run again: it rewrites its own files and changes nothing else.

set -euo pipefail

NEXTNAMAZ_URL="${NEXTNAMAZ_URL:-https://www.nextnamaz.com/s}"
LAUNCHER="$HOME/.local/bin/nextnamaz-kiosk.sh"
AUTOSTART="$HOME/.config/autostart/nextnamaz-kiosk.desktop"

echo "==> NextNamaz kiosk setup"
echo "    URL: $NEXTNAMAZ_URL"

echo "==> Installing Chromium"
sudo apt-get update -qq
# Trixie calls the package chromium; Bookworm still has chromium-browser.
sudo apt-get install -y -qq chromium 2>/dev/null || sudo apt-get install -y -qq chromium-browser

if command -v raspi-config >/dev/null; then
  echo "==> Turning off screen blanking"
  sudo raspi-config nonint do_blanking 1
fi

if [ -d /etc/NetworkManager/conf.d ]; then
  echo "==> Turning off Wi-Fi power saving"
  printf '[connection]\nwifi.powersave = 2\n' | sudo tee /etc/NetworkManager/conf.d/99-nextnamaz-wifi-powersave.conf >/dev/null
fi

echo "==> Writing $LAUNCHER"
mkdir -p "$(dirname "$LAUNCHER")"
cat > "$LAUNCHER" << 'INNER'
#!/usr/bin/env bash
# NextNamaz kiosk launcher, written by kiosk-setup.sh. Runs for the whole
# desktop session: opens the TV page and opens it again if Chromium closes.

URL="__NEXTNAMAZ_URL__"
BROWSER="$(command -v chromium || command -v chromium-browser)"
PREFS="$HOME/.config/chromium/Default/Preferences"

# Give the Wi-Fi a moment after boot, but never wait on the internet for
# long: the TV page keeps a copy of itself for when it is down.
for _ in $(seq 1 15); do
  curl -sfI --max-time 3 "$URL" >/dev/null && break
  sleep 1
done

while true; do
  # A power cut leaves Chromium marked as crashed, and it would offer to
  # restore the last session over the display. Mark the exit clean.
  sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[^"]*"/"exit_type":"Normal"/' \
    "$PREFS" 2>/dev/null || true
  "$BROWSER" \
    --kiosk \
    --noerrdialogs \
    --disable-infobars \
    --no-first-run \
    --disable-session-crashed-bubble \
    --password-store=basic \
    --check-for-update-interval=31536000 \
    --disable-features=Translate,TranslateUI \
    --disable-pinch \
    --overscroll-history-navigation=0 \
    --pull-to-refresh=0 \
    --autoplay-policy=no-user-gesture-required \
    "$URL"
  sleep 5
done
INNER
sed -i "s|__NEXTNAMAZ_URL__|$NEXTNAMAZ_URL|" "$LAUNCHER"
chmod +x "$LAUNCHER"

echo "==> Writing $AUTOSTART"
mkdir -p "$(dirname "$AUTOSTART")"
cat > "$AUTOSTART" << EOF
[Desktop Entry]
Type=Application
Name=NextNamaz kiosk
Exec=$LAUNCHER
X-GNOME-Autostart-enabled=true
EOF

echo ""
echo "==> Done. Reboot to start the kiosk:  sudo reboot"

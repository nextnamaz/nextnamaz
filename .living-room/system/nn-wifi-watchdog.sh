#!/bin/bash
# Runs every 2 minutes. If the Wi-Fi has no address (router restarted, signal
# gone for a while, NetworkManager gave up), ask for the Huawei network again,
# then the "Yes" fallback, then anything NetworkManager knows.
if ip -4 -o addr show wlan0 2>/dev/null | grep -q ' inet '; then
  exit 0
fi
logger -t nn-wifi-watchdog "wlan0 has no address; reconnecting"
nmcli radio wifi on
nmcli --wait 40 connection up HUAWEI_B535_6D01 >/dev/null 2>&1 \
  || nmcli --wait 40 connection up Yes >/dev/null 2>&1 \
  || nmcli --wait 40 device connect wlan0 >/dev/null 2>&1

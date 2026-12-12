# Phone link: install on the Pi

Phones on the home Wi-Fi send messages, their voice ("Drži i pričaj") and
photos to the TV, start the ezan, a reminder or the Qur'an, change the TV's
Postavke, and use it as a remote. Everything on the phone and the TV is in
Bosnian. The server (`server.py`, Python standard library only) listens on
port 8090 (http) and 8443 (https, for the microphone). The TV reaches it
through its own nginx at `/nn-phone/`.

Why 8443: a phone browser lets a page use the microphone only on https. The
server makes its own certificate on first start (with the `openssl` tool,
into `/var/lib/nn-phone/tls/`, renewed by itself for a new address), and
the TV's QR code now points to `https://<pi address>:8443`. Each phone says
"not private" once; see "The family's one-time step" below. Plain http on
8090 keeps working for everything but recording.

Only one thing ever leaves the house: once someone saves an ElevenLabs key
(phone › Postavke › Glas za poruke), the **text** of each message goes to ElevenLabs
to be spoken. Photos and voice notes never leave the Pi. Without a key,
nothing goes out.

**Already installed (the update of this round, hold to talk):** do steps 1,
2, 4 and 5 (5 opens port 8443). Step 3 is already in place; its `grep`
shows the `include` line if so. Then check https:

```sh
sudo ls /var/lib/nn-phone/tls/            # ca.crt ca.key tls.crt tls.json tls.key
curl -sk -o /dev/null -w '%{http_code}\n' https://127.0.0.1:8443/    # 200
curl -s http://127.0.0.1:8090/api/info; echo   # "url": "https://<address>:8443/?pin=…"
journalctl -u nn-phone -n 5               # "https certificate made for …", "listening on 0.0.0.0:8090 and https 8443"
```

`openssl` is part of Raspberry Pi OS. If the log says `no https`, check
`which openssl`; without it everything works except recording (the phone
then offers to send a recording made in the phone's own recorder app).

Run steps 1 and 4 on this machine (in `pi-local/`) and steps 2, 3 and 5 on
the Pi.

## 1. Copy the folder to the Pi

This uses the same ssh config as `deploy.sh`. It removes the old copy first,
so `scp` never nests a second `phone/` inside it:

```sh
cfg=/tmp/claude-1000/s/391908014300/scratchpad/pi_ssh_config
ssh -F "$cfg" pi 'rm -rf /tmp/nn-phone' && scp -F "$cfg" -r phone pi:/tmp/nn-phone
ssh -F "$cfg" pi 'ls /tmp/nn-phone'
```

The `ls` lists `INSTALL.md nginx-snippet.conf nn-phone.service phone.html server.py`
(a `__pycache__` folder there too is harmless).
Then `ssh -F "$cfg" pi` to run steps 2, 3 and 5 there.

## 2. Install the server and its service (on the Pi)

```sh
sudo install -d -m 0755 /opt/nn-phone
sudo install -m 0644 /tmp/nn-phone/server.py /tmp/nn-phone/phone.html /opt/nn-phone/
sudo install -d -o pi -g pi -m 0750 /var/lib/nn-phone
sudo install -m 0644 /tmp/nn-phone/nn-phone.service /etc/systemd/system/nn-phone.service
sudo systemctl daemon-reload
sudo systemctl enable nn-phone
sudo systemctl restart nn-phone
systemctl is-active nn-phone
curl -s http://127.0.0.1:8090/api/info; echo
```

You should see `active`, then something like
`{"url": "http://192.168.x.y:8090/?pin=1234", "pin": "1234", "phones": 2, "local": "http://raspberrypi.local:8090"}`.
`local` is `null` when the Pi's `.local` name doesn't answer (no avahi). That's
fine: the address with the IP always works, and the QR code is made from the
Pi's current IP every time it's shown.

Paired phones stay paired across the update (their tokens are in
`/var/lib/nn-phone/tokens.json`).

## 3. Let the TV reach it through nginx (on the Pi)

This adds one `include` line just above `location /nn-local/` in the
existing server block. First check whether it's already there:

```sh
grep -n 'listen\|nn-phone\|nn-local' /etc/nginx/conf.d/nextnamaz.conf
```

If that shows `include /etc/nginx/snippets/nn-phone.conf;`, skip to step 4.
Otherwise:

```sh
sudo install -m 0644 /tmp/nn-phone/nginx-snippet.conf /etc/nginx/snippets/nn-phone.conf
sudo cp /etc/nginx/conf.d/nextnamaz.conf /etc/nginx/conf.d/nextnamaz.conf.bak-phone
sudo sed -i '0,/^\([[:space:]]*\)\(location[^{]*\/nn-local\)/s//\1include \/etc\/nginx\/snippets\/nn-phone.conf;\n\1\2/' /etc/nginx/conf.d/nextnamaz.conf
grep -n 'listen\|nn-phone\|nn-local' /etc/nginx/conf.d/nextnamaz.conf
sudo nginx -t && sudo systemctl reload nginx
```

The `grep` must show `include /etc/nginx/snippets/nn-phone.conf;` on the line
above `location /nn-local/`. If it doesn't, add that line yourself inside the
same `server { }` block, then run the last command.

To check it, use the address from that server block's `listen` line, as
`http://127.0.0.1:<port>`, or `https://` if the line says `ssl`. Add `-k`
for a self-signed certificate:

```sh
curl -s http://127.0.0.1:<port>/nn-phone/api/info; echo
```

It prints the same JSON as in step 2. A 403 or 404 page means the include
isn't inside the server block that serves the TV.

If `nginx -t` fails, put the old file back and reload:
`sudo cp /etc/nginx/conf.d/nextnamaz.conf.bak-phone /etc/nginx/conf.d/nextnamaz.conf && sudo systemctl reload nginx`.

## 4. Deploy the TV side (on this machine)

`games.js` already loads `phone-tv.js` and lists both apps. The apps go live
once `ready.txt` names them (already done if they were installed before):

```sh
grep -qx photos ready.txt || echo photos >> ready.txt
grep -qx phone ready.txt || echo phone >> ready.txt
./deploy.sh reload
```

This copies `nn-local/phone-tv.js`, `apps/photos.*` and `apps/phone.*`, and
restarts the TV's browser (back in about 10 s). Without `reload`, the TV
reloads itself within a few minutes, once nobody has touched it for a minute.

## 5. Firewall (on the Pi, only if ufw is on)

```sh
sudo ufw status | grep -q active && for port in 8090 8443; do sudo ufw allow from 10.0.0.0/8 to any port $port proto tcp; done
```

That is for a home network of `10.x.x.x` (this one: `10.x.x.x`); for
`192.168.x.x` use `192.168.0.0/16` instead. ElevenLabs needs
outbound HTTPS from the Pi (allowed by default; only a strict outbound rule
would block it, and then messages are simply shown without a voice).

The phone page uses the URW Gothic font if the Pi has it
(`ls /usr/share/fonts/opentype/urw-base35/URWGothic-Book.otf`). Without it,
the page uses the phone's own font. Both are fine.

## 6. Try it

1. On the TV, open **Poveži telefon**: the code and the address now start
   with `https://…:8443`. Scan it, do the one-time step below, and the
   phone pairs as before.
2. **Namaz** tab: **Drži i pričaj** at the top. Hold it, talk, let go: the TV
   plays your voice at once (no chime) with a small "Glasovna poruka" card
   that goes away a few seconds after. Slide the finger off the button and
   let go to cancel; a quick tap says "Drži duže"; a minute is the most.
   While the ezan, a recited ayah or the Qur'an plays, the voice waits and
   plays right after.
3. **Ezan sad** (tap twice), **Podsjetnik sad**, and **Kur'an na ekranu**:
   **Nasumično**, **Izaberi suru** (all 114, search by name or number),
   **Zaustavi**.
4. **Daljinski** has **Drži i pričaj** too, and a **Kur'an** button.
5. **Postavke** are the TV's own, including **Dužina ezana**; **Glas za
   poruke** there holds the ElevenLabs key (optional: messages are then read
   aloud on the TV after the chime; voice notes are never touched).

### The family's one-time step (per phone)

Scan the code on the TV (or tap **Drži i pričaj** › **Otvori sigurnu vezu**
on a phone that is already paired). Chrome says **Vaša veza nije privatna**
(Your connection is not private). That is only because the TV made its own
certificate; nothing goes to the internet. Tap **Napredno** (Advanced), then
**Nastavi na <pi-ip> (nesigurno)** (Proceed). The first time you hold
**Drži i pričaj**, tap **Dozvoli** (Allow) for the microphone. Done. If Chrome
shows the warning again some days later, the same two taps.

To never see the warning again (optional): open
`https://<pi-ip>:8443/ca.crt` on the phone, then in Android
**Postavke › Sigurnost › Šifriranje i vjerodajnice › Instaliraj certifikat ›
CA certifikat** pick the downloaded `nextnamaz-tv.crt`.

Phones that had the old page open need one manual reload (or close and open
the tab). From this version on, an open page reloads itself within about
15 s whenever a newer one is installed.

## Good to know

- **PIN:** `sudo cat /var/lib/nn-phone/pin`
- **New PIN, and forget all paired phones:**
  `sudo systemctl stop nn-phone && sudo rm -f /var/lib/nn-phone/pin /var/lib/nn-phone/tokens.json && sudo systemctl start nn-phone`
- **ElevenLabs key:** kept in `/var/lib/nn-phone/elevenlabs.json` (mode 0600,
  only the `pi` user can read it). The phones never get it back; they only
  see whether one is saved. Remove it from the phone (Postavke › Glas za poruke › **Ukloni ključ**)
  or with `sudo rm /var/lib/nn-phone/elevenlabs.json && sudo systemctl restart nn-phone`.
  If ElevenLabs is offline, out of credits or the key is wrong, messages
  still show at once with the chime, just without a voice; Glas za poruke says why.
- **Spoken messages:** cached in `/var/lib/nn-phone/tts/` (about 50 MB at
  most, the oldest go first). The five quick messages are made once and then
  always come from there, so they cost credits only once per voice.
- **Voice notes (Drži i pričaj):** `/var/lib/nn-phone/voice/`, the last 20, each deleted after 24 hours. Never sent anywhere.
- **Photos:** stored in `/var/lib/nn-phone/photos/` (the newest 300 are kept). Delete them from the phone's Slike tab.
- **Wi-Fi going on and off:** nothing to do. The phone shows **Povezujem se…**
  and keeps trying; messages sent meanwhile wait on the phone and go once the
  link is back, never twice. The TV tries again every few seconds, and the
  server keeps each message until the TV confirms it.
- **Logs:** `journalctl -u nn-phone -n 50` (startup, errors and ElevenLabs
  trouble only; messages are never logged).
- **Turn it off:** `sudo systemctl disable --now nn-phone`. The TV carries on
  as before; `phone-tv.js` just waits quietly, checking again every 30 s at most.
- **Update later:** repeat step 1, then on the Pi run
  `sudo install -m 0644 /tmp/nn-phone/server.py /tmp/nn-phone/phone.html /opt/nn-phone/ && sudo systemctl restart nn-phone`.
  The TV reconnects by itself within a few seconds, and open phone pages
  reload themselves.
- **https certificate:** `/var/lib/nn-phone/tls/` (made by the server; a new
  one by itself when the Pi's address changes or a month before it runs
  out, signed by the same little CA, so an installed `ca.crt` keeps working).
  To start over: `sudo rm -r /var/lib/nn-phone/tls && sudo systemctl restart nn-phone`.
- **Hold to talk without https** (openssl missing, or an old phone): the
  button offers **Odaberi snimak**, a recording made in the phone's own
  recorder app, sent as it is.

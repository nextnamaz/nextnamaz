# Phone link: install on the Pi

Phones on the home Wi-Fi send messages, voice notes and photos to the TV,
start the tesbihat or a reminder, change the TV's Postavke, and use it as a
remote. Everything on the phone and the TV is in Bosnian. The server
(`server.py`, Python standard library only) listens on port 8090. The TV
reaches it through its own nginx at `/nn-phone/`.

Only one thing ever leaves the house: once someone saves an ElevenLabs key
(phone › gear › Postavke), the **text** of each message goes to ElevenLabs
to be spoken. Photos and voice notes never leave the Pi. Without a key,
nothing goes out.

**Already installed (the update of this round):** do steps 1, 2 and 4.
Step 3 is already in place; its `grep` shows the `include` line if so.
Step 5 is unchanged.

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
sudo ufw status | grep -q active && sudo ufw allow from 192.168.0.0/16 to any port 8090 proto tcp
```

If the home network is `10.x.x.x`, use `10.0.0.0/8` instead. ElevenLabs needs
outbound HTTPS from the Pi (allowed by default; only a strict outbound rule
would block it, and then messages are simply shown without a voice).

The phone page uses the URW Gothic font if the Pi has it
(`ls /usr/share/fonts/opentype/urw-base35/URWGothic-Book.otf`). Without it,
the page uses the phone's own font. Both are fine.

## 6. Try it

1. On a paired phone, reload the page. It's in Bosnian, with four tabs:
   **Poruka**, **Podsjetnici**, **Slike**, **Daljinski**.
2. Tap **Večera je gotova**. A banner with a soft chime appears at the bottom of the TV.
3. **Podsjetnici:** **Tesbihat sad** and **Podsjetnik sad** start them on the
   TV; the switches below are the TV's own Postavke and change it at once.
   (These need the new `games.js` with `NNCatalog.tesbihat()` and
   `reminder()`; until then the phone hides those two buttons.)
4. **Voice:** tap the gear at the top right, paste the ElevenLabs API key,
   tap **Sačuvaj ključ**, then **Probaj glas**: the phone plays a sample.
   From then on each message is read aloud on the TV after the chime.
5. **Glasovna poruka:** records or picks a voice clip on the phone; the TV
   plays it in the banner.

A new phone pairs as before: on the TV, tap four times quickly, then
**Porodica › Poveži telefon**, and scan the code.

## Good to know

- **PIN:** `sudo cat /var/lib/nn-phone/pin`
- **New PIN, and forget all paired phones:**
  `sudo systemctl stop nn-phone && sudo rm -f /var/lib/nn-phone/pin /var/lib/nn-phone/tokens.json && sudo systemctl start nn-phone`
- **ElevenLabs key:** kept in `/var/lib/nn-phone/elevenlabs.json` (mode 0600,
  only the `pi` user can read it). The phones never get it back; they only
  see whether one is saved. Remove it from the phone (gear › **Ukloni ključ**)
  or with `sudo rm /var/lib/nn-phone/elevenlabs.json && sudo systemctl restart nn-phone`.
  If ElevenLabs is offline, out of credits or the key is wrong, messages
  still show at once with the chime, just without a voice; the gear says why.
- **Spoken messages:** cached in `/var/lib/nn-phone/tts/` (about 50 MB at
  most, the oldest go first). The five quick messages are made once and then
  always come from there, so they cost credits only once per voice.
- **Voice notes:** `/var/lib/nn-phone/voice/`, the last 20, each deleted after 24 hours.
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
  The TV reconnects by itself within a few seconds.

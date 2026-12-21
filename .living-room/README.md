# Living-room catalog (Raspberry Pi only)

A touch catalog of games, Calm scenes, Quran learning and creative apps for
the home Pi that runs the NextNamaz display. It is not part of the website:
nothing here is built, linted or deployed by Vercel.

- `nn-local/` is served by nginx on the Pi at `/nn-local/` and injected into
  the TV page with `sub_filter`. `games.js` is the launcher (four taps on the
  prayer screen open it), `kit.js` the shared helpers, `apps/*.js` the apps.
- `ready.txt` lists the apps that go live; `deploy.sh` builds
  `apps/index.json` and `version.txt` and copies `nn-local/` to the Pi.
  The screen reloads itself when it is idle and the version changes.
- `nn-local/dev/check.cjs` mounts and unmounts one app in a browser and
  reports errors and leftover elements.
- `retired/` holds apps taken off the screen (Piano, World Clock). Sudoku and
  the half-built `kitten.js` sit in `apps/` but are not in `ready.txt`.
- `phone/` is an unfinished phone-to-screen link; it is not installed.

The screen id and the kiosk script stay on the Pi and are not in this folder.

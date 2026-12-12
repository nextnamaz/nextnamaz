/*
 * NextNamaz living-room catalog, on this TV only.
 *
 * Lives on the Raspberry Pi (/var/www/nextnamaz/nn-local/). The Pi's own cache
 * (nginx, /etc/nginx/conf.d/nextnamaz.conf) adds this script to the TV page as
 * it passes through. nextnamaz.com and every other screen never see it. To
 * turn it all off, delete the two "sub_filter" lines there and run
 * `sudo systemctl reload nginx`.
 *
 * Four quick taps on the prayer screen open the catalog: games, videos, calm
 * scenes and things to make. Four taps again (or the X) go back to the prayer
 * times. It gives the screen back by itself when nobody touches it for a
 * while, never opens close to a prayer, and closes itself when one comes up.
 *
 * Until someone opens it, this file only listens for taps. kit.js and each
 * app (apps/<id>.js) are fetched the first time they're needed.
 */
(() => {
  'use strict';

  // ---------------------------------------------------------- gestures --

  const TAPS_TO_OPEN = 4;
  const TAP_MAX_MS = 350;
  const TAP_SLOP_PX = 20;
  const TAP_GAP_MS = 500;
  const TAP_RADIUS_PX = 120;

  /** The taps of a possible 4-tap with this one added; TAPS_TO_OPEN means done. */
  function nextTaps(previous, tap) {
    const first = previous[0];
    const last = previous[previous.length - 1];
    if (
      !first ||
      previous.length >= TAPS_TO_OPEN ||
      tap.t - last.t > TAP_GAP_MS ||
      Math.hypot(tap.x - first.x, tap.y - first.y) > TAP_RADIUS_PX
    ) {
      return [tap];
    }
    return [...previous, tap];
  }

  // ------------------------------------------------------ prayer guard --

  const PRAYERS = [
    ['fajr', 'Fajr'],
    ['dhuhr', 'Dhuhr'],
    ['asr', 'Asr'],
    ['maghrib', 'Maghrib'],
    ['isha', 'Isha'],
  ];
  const BEFORE_PRAYER_MIN = 10;
  const AFTER_PRAYER_MIN = 10;

  /** Whole minutes from now until an "HH:MM" time, today or tomorrow. */
  function minutesUntil(time, now) {
    const [h, m] = String(time).split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    return (((h * 60 + m - nowMinutes) % 1440) + 1440) % 1440;
  }

  /** No catalog in the minutes around a prayer. */
  function allowedAt(times, now) {
    if (!times) return true;
    for (const [key] of PRAYERS) {
      const until = minutesUntil(times[key], now);
      if (until === null) continue;
      if (until <= BEFORE_PRAYER_MIN) return false;
      if (1440 - until < AFTER_PRAYER_MIN) return false;
    }
    return true;
  }

  /** The next prayer and how far away it is, for the catalog's header. */
  function nextPrayer(times, now) {
    if (!times) return null;
    let best = null;
    for (const [key, name] of PRAYERS) {
      const until = minutesUntil(times[key], now);
      if (until === null) continue;
      if (!best || until < best.until) best = { name, time: times[key], until };
    }
    return best;
  }

  const rules = { nextTaps, minutesUntil, allowedAt, nextPrayer, TAPS_TO_OPEN };
  if (typeof window === 'undefined') {
    globalThis.NN_CATALOG = rules; // tests
    return;
  }

  // Only on a TV page, and only once per page.
  const page = location.pathname.match(/^\/tv\/([0-9a-f-]{36})\/?$/i);
  if (!page || window.__nnCatalog) return;
  window.__nnCatalog = true;
  const screenId = page[1];
  const base = new URL('.', document.currentScript.src).href;

  // ------------------------------------------------------------ catalog --

  // idle: seconds without a touch before the TV goes back to the prayer
  // times; null keeps it open (something you watch rather than touch).
  const SECTIONS = [
    {
      id: 'games',
      title: 'Games',
      icon: '<path d="M7 9h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L14.5 14h-5l-1.1 1.8A3 3 0 0 1 3 14v-1a4 4 0 0 1 4-4z"/><path d="M8 11v3M6.5 12.5h3"/><circle cx="16" cy="12" r=".6"/><circle cx="17.5" cy="13.5" r=".6"/>',
      apps: [
        { id: 'carsija', name: 'Čaršija Drive', idle: 120 },
        { id: 'road', name: 'Mountain Road', idle: 120 },
        { id: 'karts', name: 'Turbo Karts', idle: 120 },
        { id: 'platform', name: 'Ježko’s Journey', idle: 120 },
        { id: 'micro', name: 'Zip Zap', idle: 120 },
        { id: 'comet', name: 'Comet', idle: 90 },
        { id: 'lanterns', name: 'Lantern Night', idle: 90 },
        { id: 'bounce', name: 'Mosaic', idle: 90 },
        { id: 'fishing', name: 'Quiet Lake', idle: 180 },
      ],
    },
    {
      id: 'family',
      title: 'Family',
      icon: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.1"/><circle cx="15" cy="15" r="1.1"/><circle cx="15" cy="9" r="1.1"/><circle cx="9" cy="15" r="1.1"/><circle cx="12" cy="12" r="1.1"/>',
      apps: [
        { id: 'ludo', name: 'Ludo', idle: 600 },
        { id: 'four', name: 'Four Lights', idle: 180 },
        { id: 'pairs', name: 'Moonlit Pairs', idle: 180 },
        { id: 'mathstars', name: 'Math Stars', idle: 180 },
        { id: 'bowling', name: 'Bowling', idle: 300 },
        { id: 'hockey', name: 'Air Hockey', idle: 180 },
        { id: 'phone', name: 'Connect a phone', idle: 300 },
      ],
    },
    {
      id: 'islam',
      title: 'Islam',
      icon: '<path d="M12 3.5c-3 2-5 4-5 7h10c0-3-2-5-5-7z"/><path d="M5 20.5v-8h14v8"/><path d="M10 20.5v-4a2 2 0 0 1 4 0v4"/><path d="M3 20.5h18"/>',
      apps: [
        { id: 'quran', name: 'Quran for kids', idle: null },
        { id: 'alif', name: 'Alif Ba Ta', idle: 300 },
        { id: 'tasbih', name: 'Tasbih', idle: 300 },
        { id: 'names', name: '99 Names', idle: 300 },
        { id: 'hijri', name: 'Hijri calendar', idle: 180 },
      ],
    },
    {
      id: 'watch',
      title: 'Watch',
      icon: '<rect x="3" y="5" width="18" height="12" rx="2.5"/><path d="M10 8.5v5l4.5-2.5z"/><path d="M8 20h8"/>',
      apps: [
        { id: 'haramain', name: 'Makkah & Madinah', idle: null },
        { id: 'videos', name: 'Bosnia from above', idle: null },
      ],
    },
    {
      id: 'calm',
      title: 'Calm',
      icon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
      apps: [
        { id: 'fireplace', name: 'Fireplace', idle: null },
        { id: 'aquarium', name: 'Aquarium', idle: null },
        { id: 'garden', name: 'Garden', idle: null },
        { id: 'rain', name: 'Rainy window', idle: null },
        { id: 'stars', name: 'Night sky', idle: null },
        { id: 'photos', name: 'Family photos', idle: null },
      ],
    },
    {
      id: 'create',
      title: 'Create',
      icon: '<path d="M4 20c2.5 0 4-1.2 4-3.5a2.5 2.5 0 0 0-5 0c0 1.2-.5 2.2-1 3.5z" transform="translate(1 -1)"/><path d="M10 14 20 4"/><path d="m8.5 12.5 3 3"/>',
      apps: [
        { id: 'draw', name: 'Draw', idle: 300 },
        { id: 'coloring', name: 'Colouring book', idle: 300 },
        { id: 'whiteboard', name: 'Whiteboard', idle: 300 },
      ],
    },
  ];
  // Found, not listed: the easter eggs (eggs.js) unlock this one.
  SECTIONS.push({
    id: 'secret',
    title: 'Secret',
    hidden: true,
    icon: '<path d="M12 3l2.2 5.6L20 9.3l-4.4 3.9 1.3 5.8L12 16l-4.9 3 1.3-5.8L4 9.3l5.8-.7z"/>',
    apps: [
      { id: 'kitten', name: 'Mačka', idle: 300 },
      { id: 'bubbles', name: 'Bubble wrap', idle: 120 },
      { id: 'snowglobe', name: 'Snow globe', idle: null },
    ],
  });
  const CATALOG_IDLE_S = 60;
  // Coming back: the app you left, if it was within this long.
  const RESUME_WITHIN_MS = 3 * 60 * 60 * 1000;
  // A calm scene that prayer time put away comes back this long after.
  const CALM_RETURN_MS = 35 * 60 * 1000;
  const GUARD_EVERY_MS = 15_000;

  // Today's times, through the Pi's cache so they're there offline too, and
  // kept in this browser in case the Pi restarts without the internet.
  const TIMES_KEY = 'nn-catalog-times';
  let times = null;
  try {
    times = JSON.parse(localStorage.getItem(TIMES_KEY) || 'null');
  } catch {
    times = null;
  }
  const loadTimes = async () => {
    try {
      const res = await fetch(`/api/screens/${screenId}/times`, { cache: 'no-store' });
      if (!res.ok) return;
      const fresh = (await res.json()).times;
      if (fresh && typeof fresh === 'object') {
        times = fresh;
        localStorage.setItem(TIMES_KEY, JSON.stringify(fresh));
      }
    } catch {
      /* keep the last ones */
    }
  };
  loadTimes();
  setInterval(loadTimes, 15 * 60_000);

  const allowed = () => !document.querySelector('[data-blackout="on"]') && allowedAt(times, new Date());

  // ------------------------------------------------------------- state --

  let root = null; // the whole catalog layer while open
  let kit = null;
  let section = 'games';
  let current = null; // { app, stop, idle } while an app is on screen
  let busy = false;
  let idleTimer = null;
  let guardTimer = null;
  let clockTimer = null;
  let opening = false;
  // apps/index.json lists the apps installed on this Pi, so the catalog only
  // shows what is really there. Without it, everything is shown.
  let installed = null;

  const remember = (key, value) => {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* private mode or full: not worth breaking anything */
    }
  };
  const recall = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch {
      return null;
    }
  };
  const secretFound = () => recall('nn-catalog-secret') === true;

  const sectionsShown = () =>
    SECTIONS.filter((s) => !s.hidden || secretFound())
      .map((s) => ({ ...s, apps: installed ? s.apps.filter((a) => installed.includes(a.id)) : s.apps }))
      .filter((s) => s.apps.length > 0);
  const findApp = (id) => {
    for (const s of SECTIONS) {
      const app = s.apps.find((a) => a.id === id);
      if (app) return { app, section: s.id };
    }
    return null;
  };
  const isCalm = (id) => {
    const found = findApp(id);
    return !!found && found.section === 'calm';
  };

  const isOpen = () => root !== null;

  const loadScript = (name, ready) =>
    ready()
      ? Promise.resolve()
      : new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = `${base}${name}`;
          s.onload = () => (ready() ? resolve() : reject(new Error(name)));
          s.onerror = () => {
            s.remove();
            reject(new Error(name));
          };
          document.head.appendChild(s);
        });

  async function loadKit() {
    await loadScript('kit.js', () => !!window.NNKit);
    // The icons are a nicety: the catalog still opens without them.
    await loadScript('icons.js', () => !!window.NNIcons).catch(() => {});
    await loadScript('eggs.js', () => !!window.NNEggs).catch(() => {});
    return window.NNKit;
  }

  const SKY = '#050816';

  // -------------------------------------------------------------- look --

  const ICONS = {
    back: '<path d="M15 5l-7 7 7 7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    soundOn: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    soundOff: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  };
  const svg = (paths, size = 26, width = 1.8) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

  // One face for everything: URW Gothic, a geometric sans with some
  // character (installed on the Pi). Book for text, Demi for names.
  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';

  // Flat colours, one per app. No gloss, no glow: the colour is the icon.
  const APP_COLOUR = {
    carsija: '#e8a33d', road: '#3f9c6e', karts: '#e0533d', platform: '#7baa3a', comet: '#5b5bd6',
    lanterns: '#e9823a', bounce: '#2f8fc4', fishing: '#2c6fb7',
    ludo: '#d94c6a', four: '#e5b731', pairs: '#8a63d2', sudoku: '#4257b2', mathstars: '#e39b2d',
    videos: '#d9463b',
    fireplace: '#cf5b2e', aquarium: '#1f9aa0', worldclock: '#3569c9',
    draw: '#c4479e', whiteboard: '#7d8799', coloring: '#e0703c', tasbih: '#2e8f6a',
    micro: '#e2483d', bowling: '#3d7fd9', hockey: '#d1386c',
    garden: '#4f9a3a', rain: '#4a6d8c', stars: '#2b3a8f', photos: '#c2593f', phone: '#3b4256',
    kitten: '#e08a3c', bubbles: '#3aa0c8', snowglobe: '#6a8fd0',
    quran: '#1f7a5a', alif: '#c8742c', names: '#7a5bc4', hijri: '#2c6fa0', haramain: '#3b4256',
  };
  /** Dark ink on the light colours, white on the rest. */
  function inkOn(hex) {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? '#1c1405' : '#ffffff';
  }

  const STYLE = `
html[data-nn-catalog] body > *:not(#nn-catalog) { display: none !important; }
#nn-catalog { position: fixed; inset: 0; z-index: 2147483000; overflow: hidden; color: #f2f4fa;
  font: 400 20px/1.2 ${FONT}; user-select: none; -webkit-user-select: none;
  touch-action: none; -webkit-tap-highlight-color: transparent; background: #070b1c; }
#nn-catalog * { box-sizing: border-box; }
#nn-catalog button { font: inherit; color: inherit; border: 0; padding: 0; margin: 0; background: none; cursor: pointer; }
#nn-catalog .nn-stars { position: absolute; inset: 0; pointer-events: none; }
#nn-catalog .nn-view { position: absolute; inset: 0; transition: opacity .2s ease; }
#nn-catalog .nn-view[hidden] { display: block; opacity: 0; pointer-events: none; visibility: hidden; }
#nn-catalog .nn-head { position: absolute; left: 32px; right: 168px; top: 18px; height: 60px; display: flex; align-items: center; gap: 22px; }
#nn-catalog .nn-clock { font-size: 44px; font-weight: 600; letter-spacing: -.01em; font-variant-numeric: tabular-nums; }
#nn-catalog .nn-next { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 18px; border-radius: 20px;
  background: #121a33; font-size: 19px; color: #b9c0d6; }
#nn-catalog .nn-next[hidden] { display: none; }
#nn-catalog .nn-next b { color: #f2b33d; font-weight: 600; }
#nn-catalog .nn-day { font-size: 19px; color: #8f98b3; white-space: nowrap; }
#nn-catalog .nn-day b { display: inline-block; margin-right: 12px; padding: 7px 14px; border-radius: 16px; background: #1f7a5a; color: #fff; font-weight: 600; }
#nn-catalog .nn-rail { position: absolute; left: 24px; top: 104px; bottom: 24px; width: 196px; display: flex; flex-direction: column; gap: 10px; }
#nn-catalog .nn-cat { flex: 1; display: flex; align-items: center; gap: 14px; padding: 0 20px; border-radius: 20px; text-align: left;
  font-size: 22px; font-weight: 600; color: #8f98b3; background: #0e1530; transition: background .15s, color .15s, transform .1s; }
#nn-catalog .nn-cat svg { flex: none; }
#nn-catalog .nn-cat:active { transform: scale(.97); }
#nn-catalog .nn-cat[aria-selected="true"] { color: #1c1405; background: #f2b33d; }
#nn-catalog .nn-grid { position: absolute; left: 244px; right: 24px; top: 104px; bottom: 24px; display: grid;
  grid-template-columns: repeat(3, 1fr); grid-auto-rows: calc((100% - 20px) / 2); gap: 20px; align-content: start; }
#nn-catalog .nn-grid.nn-few { grid-template-columns: repeat(2, 1fr); }
#nn-catalog .nn-grid.nn-four { grid-template-columns: repeat(4, 1fr); }
#nn-catalog .nn-grid.nn-dense { grid-auto-rows: calc((100% - 40px) / 3); overflow-y: auto; touch-action: pan-y; scrollbar-width: none; }
#nn-catalog .nn-grid.nn-dense .nn-icon { width: 76px; height: 76px; border-radius: 22px; }
#nn-catalog .nn-grid.nn-dense .nn-icon svg { width: 40px; height: 40px; }
#nn-catalog .nn-grid.nn-dense .nn-tile { gap: 10px; }
#nn-catalog .nn-grid.nn-dense .nn-tile span { font-size: 19px; }
#nn-catalog .nn-icon { width: 100px; height: 100px; border-radius: 28px; display: grid; place-items: center; background: var(--app); color: var(--ink); }
#nn-catalog .nn-grid.nn-one .nn-tile .nn-icon { width: 132px; height: 132px; border-radius: 36px; }
#nn-catalog .nn-grid.nn-one .nn-tile .nn-icon svg { width: 70px; height: 70px; }
#nn-catalog .nn-grid.nn-one { grid-template-columns: 1fr; }
#nn-catalog .nn-grid.nn-one .nn-tile { flex-direction: row; gap: 28px; }
#nn-catalog .nn-grid.nn-one .nn-tile .nn-logo { width: 170px; height: 170px; }
#nn-catalog .nn-grid.nn-one .nn-tile .nn-glyph { width: 128px; height: 128px; }
#nn-catalog .nn-grid.nn-one .nn-tile span { font-size: 32px; }
#nn-catalog .nn-tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
  border-radius: 26px; background: var(--tile); transition: transform .1s ease, background .15s; }
#nn-catalog .nn-tile:active { transform: scale(.96); }
#nn-catalog .nn-tile .nn-logo { width: 128px; height: 128px; margin-top: -6px; }
#nn-catalog .nn-grid.nn-four .nn-tile .nn-logo { width: 116px; height: 116px; }
#nn-catalog .nn-grid.nn-dense .nn-tile .nn-logo { width: 84px; height: 84px; margin-top: 0; }
#nn-catalog .nn-tile .nn-glyph { width: 96px; height: 96px; }
#nn-catalog .nn-tile .nn-glyph { display: grid; place-items: center; border-radius: 28px; background: #26304f; font-size: 44px; font-weight: 600; }
#nn-catalog .nn-tile span { font-size: 23px; font-weight: 600; text-align: center; padding: 0 10px; line-height: 1.15; }
#nn-catalog .nn-tile.nn-wait { animation: nn-wait 1s ease-in-out infinite; }
#nn-catalog .nn-stage { position: absolute; inset: 0; touch-action: none; }
#nn-catalog .nn-btn { position: absolute; top: 12px; width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center;
  background: rgba(14,21,48,.82); color: #e6e9f2; z-index: 5; transition: transform .1s, background .15s; }
#nn-catalog .nn-btn:active { transform: scale(.9); background: #26304f; }
#nn-catalog .nn-btn[hidden] { display: none; }
#nn-catalog .nn-back { left: 12px; }
#nn-catalog .nn-prayerbar { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); z-index: 5; height: 48px; padding: 0 22px;
  border-radius: 24px; background: rgba(14,21,48,.82); color: #d6dbea; font-size: 19px; white-space: nowrap; }
#nn-catalog .nn-prayerbar b { color: #f2b33d; font-weight: 600; }
#nn-catalog .nn-prayerbar:active { background: #26304f; }
#nn-catalog .nn-sound { right: 80px; }
#nn-catalog .nn-close { right: 12px; }
#nn-catalog .nn-toast, .nn-toast-solo { position: absolute; left: 50%; bottom: 28px; transform: translateX(-50%); padding: 12px 22px;
  border-radius: 22px; background: #f2f4fa; color: #10152a; font: 600 20px/1.2 ${FONT}; z-index: 6; pointer-events: none; }
.nn-toast-solo { position: fixed; z-index: 2147483001; }
@keyframes nn-wait { 50% { opacity: .55; } }
`;

  const TILE_COLOURS = {
    games: '#111a3c',
    family: '#0f2a2b',
    watch: '#0f2533',
    calm: '#21173a',
    secret: '#2b1530',
    islam: '#0d2a20',
    create: '#2a1d1c',
  };

  /** A few twinkle-free stars behind everything, painted once per opening. */
  function starsCanvas() {
    const c = document.createElement('canvas');
    c.className = 'nn-stars';
    const w = window.innerWidth;
    const h = window.innerHeight;
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    for (let i = 0; i < 46; i++) {
      g.fillStyle = `rgba(255,255,255,${0.08 + Math.random() * 0.22})`;
      g.beginPath();
      g.arc(Math.random() * w, Math.random() * h, 0.5 + Math.random() * 0.8, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  // ------------------------------------------------------------ build --

  function ensureStyle() {
    if (document.getElementById('nn-catalog-style')) return;
    const style = document.createElement('style');
    style.id = 'nn-catalog-style';
    style.textContent = STYLE;
    document.head.appendChild(style);
  }

  function build() {
    ensureStyle();

    const el = document.createElement('div');
    el.id = 'nn-catalog';
    el.innerHTML = `
      <div class="nn-view nn-home">
        <div class="nn-head"><div class="nn-clock"></div><div class="nn-next" hidden></div><div class="nn-day"></div></div>
        <div class="nn-rail" role="tablist"></div>
        <div class="nn-grid"></div>
      </div>
      <div class="nn-view nn-app" hidden><div class="nn-stage"></div></div>
      <button type="button" class="nn-btn nn-back" aria-label="Back to the catalog" hidden>${svg(ICONS.back)}</button>
      <button type="button" class="nn-btn nn-sound" aria-label="Sound"></button>
      <button type="button" class="nn-btn nn-close" aria-label="Back to the prayer times">${svg(ICONS.close)}</button>`;
    el.prepend(starsCanvas());

    paintRail(el);

    el.querySelector('.nn-back').addEventListener('click', goBack);
    el.querySelector('.nn-close').addEventListener('click', () => closeCatalog(true));
    el.querySelector('.nn-sound').addEventListener('click', () => {
      if (!kit) return;
      kit.sound.toggle();
      paintSound();
      if (!kit.sound.muted()) kit.sound.ui.tap();
    });

    // Touches here stay here: the TV page underneath never sees them.
    // (Keys aren't stopped: apps listen for arrow keys on window.)
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'contextmenu', 'wheel']) {
      el.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type === 'contextmenu') e.preventDefault();
      });
    }
    return el;
  }

  function paintRail(el = root) {
    if (!el) return;
    const rail = el.querySelector('.nn-rail');
    rail.replaceChildren();
    for (const s of sectionsShown()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nn-cat';
      b.setAttribute('role', 'tab');
      b.dataset.section = s.id;
      b.innerHTML = `${svg(s.icon, 30)}<span>${s.title}</span>`;
      b.addEventListener('click', () => {
        if (section === s.id) return;
        section = s.id;
        kit && kit.sound.ui.tap();
        renderSection();
      });
      rail.appendChild(b);
    }
  }

  function paintSound() {
    const b = root && root.querySelector('.nn-sound');
    if (!b || !kit) return;
    const muted = kit.sound.muted();
    b.innerHTML = svg(muted ? ICONS.soundOff : ICONS.soundOn);
    b.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
  }

  function renderSection() {
    if (!root) return;
    const shown = sectionsShown();
    const s = shown.find((x) => x.id === section) || shown[0];
    if (!s) return;
    section = s.id;
    root.querySelectorAll('.nn-cat').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.section === s.id)));
    const grid = root.querySelector('.nn-grid');
    const n = s.apps.length;
    grid.classList.toggle('nn-few', n === 2);
    grid.classList.toggle('nn-one', n === 1);
    grid.classList.toggle('nn-four', n >= 7);
    grid.classList.toggle('nn-dense', n >= 9);
    grid.scrollTop = 0;
    grid.innerHTML = '';
    s.apps.forEach((app) => {
      const t = document.createElement('button');
      t.type = 'button';
      t.className = 'nn-tile';
      t.style.setProperty('--tile', TILE_COLOURS[s.id]);
      // Each app's own illustrated logo; the line icon only if that's missing.
      t.innerHTML = `<img class="nn-logo" alt="" src="${base}apps/${app.id}.svg"><span>${app.name}</span>`;
      t.querySelector('img').addEventListener('error', (e) => {
        const icon = window.NNIcons && window.NNIcons[app.id];
        const box = document.createElement('div');
        if (icon) {
          const colour = APP_COLOUR[app.id] || icon.to;
          box.className = 'nn-icon';
          box.style.setProperty('--app', colour);
          box.style.setProperty('--ink', inkOn(colour));
          box.innerHTML = svg(icon.glyph, 54, 2);
        } else {
          box.className = 'nn-glyph';
          box.textContent = app.name[0];
        }
        e.target.replaceWith(box);
      });
      t.addEventListener('click', () => launch(app, t));
      grid.appendChild(t);
    });
  }

  const HIJRI_MONTHS = ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani', 'Jumada al-Ula', 'Jumada al-Akhirah',
    'Rajab', 'Shaban', 'Ramadan', 'Shawwal', 'Dhu al-Qadah', 'Dhu al-Hijjah'];

  /** Today in the Hijri calendar (Umm al-Qura), and a greeting if the day has one. */
  function hijriToday(now) {
    try {
      const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(now);
      const get = (type) => parseInt((parts.find((p) => p.type === type) || {}).value, 10);
      const day = get('day');
      const month = get('month');
      const year = get('year');
      if (!day || !month) return null;
      let greeting = '';
      if (month === 9) greeting = 'Ramadan Mubarak';
      else if (month === 10 && day <= 3) greeting = 'Eid Mubarak';
      else if (month === 12 && day === 9) greeting = 'Day of Arafah';
      else if (month === 12 && day >= 10 && day <= 13) greeting = 'Eid Mubarak';
      else if (month === 1 && day === 1) greeting = 'Happy new Hijri year';
      else if (month === 1 && day === 10) greeting = 'Ashura';
      else if (now.getDay() === 5) greeting = 'Jumu’ah Mubarak';
      return { text: `${day} ${HIJRI_MONTHS[month - 1]} ${year || ''}`.trim(), greeting };
    } catch {
      return null;
    }
  }

  function paintClock() {
    if (!root) return;
    const now = new Date();
    const day = root.querySelector('.nn-day');
    const hijri = hijriToday(now);
    day.innerHTML = hijri ? `${hijri.greeting ? `<b>${hijri.greeting}</b>` : ''}${hijri.text}` : '';
    root.querySelector('.nn-clock').textContent = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const next = nextPrayer(times, now);
    const pill = root.querySelector('.nn-next');
    if (!next) {
      pill.hidden = true;
      return;
    }
    const h = Math.floor(next.until / 60);
    const m = next.until % 60;
    const away = h ? `${h} h ${m} min` : `${m} min`;
    pill.innerHTML = `<b>${next.name}</b> at ${next.time}, in ${away}`;
    pill.hidden = false;
  }

  function toast(text, solo = false) {
    ensureStyle();
    const t = document.createElement('div');
    t.className = solo ? 'nn-toast-solo' : 'nn-toast';
    t.textContent = text;
    (solo ? document.body : root || document.body).appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  // -------------------------------------------------------- navigation --

  function keepOpen() {
    clearTimeout(idleTimer);
    const seconds = current ? current.idle : CATALOG_IDLE_S;
    idleTimer = seconds ? setTimeout(() => closeCatalog(false), seconds * 1000) : null;
  }

  /** Back: the app gets first say (it may close something of its own). */
  function goBack() {
    if (current && typeof current.onBack === 'function') {
      let handled = false;
      try {
        handled = current.onBack() === true;
      } catch {
        handled = false;
      }
      if (handled) return;
    }
    if (kit) kit.sound.ui.back();
    remember('nn-catalog-last', null); // they chose the catalog, not the app
    showHome();
  }

  function setBusy(value) {
    busy = !!value;
  }

  function stopApp() {
    if (!current) return;
    const { stop } = current;
    current = null;
    busy = false;
    try {
      if (typeof stop === 'function') stop();
    } catch {
      /* it's leaving anyway */
    }
    const stage = root && root.querySelector('.nn-stage');
    if (stage) stage.replaceChildren();
  }

  function showHome() {
    stopApp();
    if (!root) return;
    paintPrayerBar();
    root.querySelector('.nn-app').hidden = true;
    root.querySelector('.nn-home').hidden = false;
    root.querySelector('.nn-back').hidden = true;
    paintClock();
    keepOpen();
  }

  async function launch(app, tile = null) {
    if (!kit || current || (tile && tile.classList.contains('nn-wait'))) return;
    kit.sound.ui.tap();
    if (tile) tile.classList.add('nn-wait');
    let def;
    try {
      def = await kit.loadApp(app.id);
    } catch {
      if (tile) tile.classList.remove('nn-wait');
      toast("Couldn't open it right now");
      return;
    }
    if (tile) tile.classList.remove('nn-wait');
    if (!root) return;
    const stage = root.querySelector('.nn-stage');
    root.querySelector('.nn-home').hidden = true;
    root.querySelector('.nn-app').hidden = false;
    root.querySelector('.nn-back').hidden = false;
    current = { app, stop: null, idle: app.idle, onBack: null };
    busy = false;
    try {
      const mine = current;
      const ctx = kit.contextFor(app.id, {
        setBusy,
        back: showHome,
        onBack: (fn) => {
          if (current === mine) mine.onBack = typeof fn === 'function' ? fn : null;
        },
      });
      current.stop = def.mount(stage, ctx);
    } catch {
      showHome();
      toast("Couldn't open it");
      return;
    }
    remember('nn-catalog-last', null);
    paintPrayerBar();
    keepOpen();
  }

  /** Opens an app by id, if it's installed. */
  function launchById(id) {
    const found = findApp(id);
    if (!found || (installed && !installed.includes(id)) || !root) return false;
    launch(found.app);
    return true;
  }

  // Over a calm scene: the next prayer, and one tap back to the times.
  function paintPrayerBar() {
    if (!root) return;
    let bar = root.querySelector('.nn-prayerbar');
    const show = current && isCalm(current.app.id);
    if (!show) {
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('button');
      bar.type = 'button';
      bar.className = 'nn-prayerbar';
      bar.addEventListener('click', () => closeCatalog(true));
      root.appendChild(bar);
    }
    const next = nextPrayer(times, new Date());
    if (!next) {
      bar.textContent = 'Prayer times';
      return;
    }
    const h = Math.floor(next.until / 60);
    const m = next.until % 60;
    bar.innerHTML = `<b>${next.name}</b> at ${next.time}, in ${h ? `${h} h ${m} min` : `${m} min`}`;
  }

  async function openCatalog() {
    if (root || opening) return;
    opening = true;
    try {
      kit = await loadKit();
    } catch {
      opening = false;
      toast("Couldn't open the catalog", true);
      return;
    }
    try {
      const res = await fetch(`${base}apps/index.json`, { cache: 'no-cache' });
      const list = res.ok ? await res.json() : null;
      installed = Array.isArray(list) ? list : null;
    } catch {
      installed = null;
    }
    opening = false;
    if (root || !allowed()) return;
    root = build();
    document.body.appendChild(root);
    document.documentElement.setAttribute('data-nn-catalog', 'open');
    renderSection();
    paintSound();
    showHome();
    kit.sound.unlock();
    kit.sound.ui.open();
    clockTimer = setInterval(() => {
      paintClock();
      paintPrayerBar();
    }, 20_000);
    const last = recall('nn-catalog-last');
    if (last && Date.now() - last.at < RESUME_WITHIN_MS) launchById(last.id);
    if (window.NNEggs && typeof window.NNEggs.open === 'function') {
      try {
        window.NNEggs.open(eggsApi());
      } catch {
        /* an easter egg never gets in the way */
      }
    }
    guardTimer = setInterval(() => {
      if (!allowed()) closeCatalog(false, 'prayer');
    }, GUARD_EVERY_MS);
  }

  function closeCatalog(withSound, why = 'user') {
    clearTimeout(idleTimer);
    clearInterval(guardTimer);
    clearInterval(clockTimer);
    if (current) remember('nn-catalog-last', { id: current.app.id, at: Date.now(), why });
    if (window.NNEggs && typeof window.NNEggs.close === 'function') {
      try {
        window.NNEggs.close();
      } catch {
        /* never in the way */
      }
    }
    stopApp();
    if (kit && withSound) kit.sound.ui.close();
    document.documentElement.removeAttribute('data-nn-catalog');
    if (root) root.remove();
    root = null;
  }

  /** What eggs.js gets to work with. */
  function eggsApi() {
    return {
      root,
      kit,
      home: () => (root && !current ? root.querySelector('.nn-home') : null),
      hijri: () => hijriToday(new Date()),
      nextPrayer: () => nextPrayer(times, new Date()),
      times: () => times,
      secretFound,
      unlockSecret() {
        if (secretFound()) return;
        remember('nn-catalog-secret', true);
        paintRail();
        renderSection();
      },
      showSection(id) {
        section = id;
        renderSection();
      },
      launch: launchById,
      toast,
    };
  }

  // For the other local extras (the phone link): open the catalog or an app.
  window.NNCatalog = {
    isOpen: () => root !== null,
    allowed: () => allowed(),
    async open(appId) {
      if (!allowed()) return false;
      if (!root) await openCatalog();
      if (!root) return false;
      if (appId && (!current || current.app.id !== appId)) {
        if (current) showHome();
        return launchById(appId);
      }
      return true;
    },
    close: () => closeCatalog(false),
  };

  // A calm scene that prayer time put away comes back after the prayer.
  setInterval(() => {
    if (root) return;
    const last = recall('nn-catalog-last');
    if (!last || last.why !== 'prayer' || !isCalm(last.id)) return;
    const away = Date.now() - last.at;
    if (away > RESUME_WITHIN_MS) remember('nn-catalog-last', null);
    else if (away >= CALM_RETURN_MS && allowed()) openCatalog();
  }, 60_000);

  // A new version on the Pi (deploy.sh writes version.txt): reload the TV
  // page, but only when the catalog is shut and nobody has touched the
  // screen for a minute, so nobody's game gets cut off.
  let version = null;
  let lastTouch = Date.now();
  window.addEventListener('pointerdown', () => (lastTouch = Date.now()), true);
  const checkVersion = async () => {
    try {
      const res = await fetch(`${base}version.txt`, { cache: 'no-store' });
      if (!res.ok) return;
      const v = (await res.text()).trim();
      if (!v) return;
      if (version === null) version = v;
      else if (v !== version && !root && !opening && Date.now() - lastTouch > 60_000) location.reload();
    } catch {
      /* offline: try again later */
    }
  };
  checkVersion();
  setInterval(checkVersion, 120_000);

  // The phone link, if this Pi has it: loads after the prayer times are up.
  setTimeout(() => loadScript('phone-tv.js', () => !!window.NNPhoneTV).catch(() => {}), 5000);

  // Any error inside an app sends the TV back to the prayer times rather
  // than leaving a broken screen up.
  window.addEventListener('error', (e) => {
    if (!root || !current) return;
    const src = String((e && e.filename) || '');
    if (src.startsWith(`${base}apps/`)) {
      closeCatalog(false);
      remember('nn-catalog-last', null); // don't come back to a broken app
    }
  });

  // ----------------------------------------------------- listening --

  // Listening before anything else on the page, so taps count everywhere.
  let taps = [];
  let down = null;
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (isOpen()) keepOpen();
      if (e.pointerType !== 'touch' || !e.isPrimary) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    },
    true
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      if (!down || e.pointerId !== down.id) return;
      const start = down;
      down = null;
      // Four taps only open the catalog. Once it's open, fast play can never
      // close it by accident: you leave with the close button (or the prayer
      // bar on calm scenes), or it closes itself when idle or near a prayer.
      if (isOpen()) {
        taps = [];
        return;
      }
      if (e.timeStamp - start.t > TAP_MAX_MS || Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP_PX) {
        taps = [];
        return;
      }
      taps = nextTaps(taps, { x: start.x, y: start.y, t: start.t });
      if (taps.length < TAPS_TO_OPEN) return;
      taps = [];
      if (allowed()) openCatalog();
      else toast('Prayer time is close. Try again a little later.', true);
    },
    true
  );
  window.addEventListener(
    'pointercancel',
    (e) => {
      if (down && e.pointerId === down.id) down = null;
    },
    true
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (!isOpen()) return;
      keepOpen();
      if (e.key === 'Escape') {
        if (current) goBack();
        else closeCatalog(true);
      }
    },
    true
  );
})();

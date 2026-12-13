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
    ['fajr', 'Zora'],
    ['dhuhr', 'Podne'],
    ['asr', 'Ikindija'],
    ['maghrib', 'Akšam'],
    ['isha', 'Jacija'],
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

  /** Hijri day, month (1-12) and year, Umm al-Qura, like the header. */
  function hijriOf(date) {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(date);
    const get = (type) => parseInt((parts.find((p) => p.type === type) || {}).value, 10);
    return { day: get('day'), month: get('month'), year: get('year') };
  }
  // night: true for the nights, which fall on the evening before the date.
  const IMPORTANT_DAYS = [
    { month: 1, day: 1, name: 'Nova hidžretska godina' },
    { month: 1, day: 10, name: 'Ašura', note: 'Sunnet je postiti' },
    { month: 3, day: 12, name: 'Mevlud' },
    { month: 7, day: 27, night: true, name: 'Lejletu-l-mi’radž' },
    { month: 8, day: 15, night: true, name: 'Lejletu-l-berat' },
    { month: 9, day: 1, name: 'Prvi dan ramazana', noteBefore: 'Večeras je prvi teravih', noteOn: 'Ramazan mubarek olsun' },
    { month: 9, day: 27, night: true, name: 'Lejletu-l-kadr' },
    { month: 10, day: 1, name: 'Ramazanski bajram' },
    { month: 12, day: 9, name: 'Dan Arefata', note: 'Sunnet je postiti' },
    { month: 12, day: 10, name: 'Kurban-bajram' },
  ];
  /** What is on a given Gregorian day: a day event, or a night on its evening. */
  function eventOn(date) {
    const h = hijriOf(date);
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 12);
    const hn = hijriOf(next);
    for (const e of IMPORTANT_DAYS) {
      if (!e.night && h.month === e.month && h.day === e.day) return e;
      if (e.night && hn.month === e.month && hn.day === e.day) return e;
    }
    // Lejletu-r-regaib: the night before the first Friday of redžeb.
    if (next.getDay() === 5 && hn.month === 7 && hn.day <= 7) return { night: true, name: 'Lejletu-r-regaib' };
    return null;
  }
  /** Today's note for the prayer screen: today's day or night, else tomorrow's. */
  function importantDay(now) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
    const a = eventOn(today);
    if (a) return { when: a.night ? 'Večeras' : 'Danas', name: a.name, note: a.noteOn || a.note || '' };
    const b = eventOn(tomorrow);
    if (b) return { when: b.night ? 'Sutra navečer' : 'Sutra', name: b.name, note: b.noteBefore || b.note || '' };
    return null;
  }

  const rules = { nextTaps, minutesUntil, allowedAt, nextPrayer, importantDay, TAPS_TO_OPEN };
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

  // ------------------------------------------------------- local media --

  // Recitations, the ezan and sounds are copied onto the Pi (nn-local/media/,
  // by media/sync.sh). Whatever web address an app asks for, if it is in
  // media/index.json the local copy plays instead, so the TV works without
  // Wi-Fi. Anything else goes online as before.
  const MEDIA_BASE = new URL('media/', base).href;
  let mediaKeys = null;
  const localMedia = (u) => {
    if (!mediaKeys || typeof u !== 'string' || !/^https?:/i.test(u)) return u;
    try {
      const x = new URL(u);
      const key = x.host + decodeURIComponent(x.pathname);
      return mediaKeys.has(key) ? MEDIA_BASE + key.split('/').map(encodeURIComponent).join('/') + x.hash : u;
    } catch {
      return u;
    }
  };
  try {
    const srcProp = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
    if (srcProp && srcProp.set) {
      Object.defineProperty(HTMLMediaElement.prototype, 'src', {
        configurable: true,
        enumerable: srcProp.enumerable,
        get() {
          return srcProp.get.call(this);
        },
        set(v) {
          srcProp.set.call(this, localMedia(String(v)));
        },
      });
    }
    const NativeAudio = window.Audio;
    const LocalAudio = function Audio(src) {
      const a = new NativeAudio();
      if (src !== undefined) a.src = src;
      return a;
    };
    LocalAudio.prototype = NativeAudio.prototype;
    window.Audio = LocalAudio;
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (input, init) =>
      nativeFetch(typeof input === 'string' ? localMedia(input) : input instanceof URL ? localMedia(input.href) : input, init);
    nativeFetch(MEDIA_BASE + 'index.json', { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((list) => {
        if (Array.isArray(list)) mediaKeys = new Set(list.filter((k) => typeof k === 'string'));
      })
      .catch(() => {});
  } catch {
    /* without the hook everything still plays online */
  }

  // ------------------------------------------------------------ catalog --

  // idle: seconds without a touch before the TV goes back to the prayer
  // times; null keeps it open (something you watch rather than touch).
  const SECTIONS = [
    {
      // The first thing you see: keep playing, a surprise, and the toys.
      id: 'quick',
      title: 'Brzo',
      quick: true,
      icon: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>',
      apps: [
        { id: 'bubbles', name: 'Balončići', idle: 120 },
        { id: 'popit', name: 'Pop it', idle: 120 },
        { id: 'spinner', name: 'Spiner', idle: 120 },
        { id: 'slime', name: 'Slajm', idle: 120 },
        { id: 'sand', name: 'Pijesak', idle: 120 },
      ],
    },
    {
      id: 'games',
      title: 'Igre',
      icon: '<path d="M7 9h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L14.5 14h-5l-1.1 1.8A3 3 0 0 1 3 14v-1a4 4 0 0 1 4-4z"/><path d="M8 11v3M6.5 12.5h3"/><circle cx="16" cy="12" r=".6"/><circle cx="17.5" cy="13.5" r=".6"/>',
      apps: [
        { id: 'carsija', name: 'Čaršijski kombi', idle: 120 },
        { id: 'road', name: 'Planinski put', idle: 120 },
        { id: 'karts', name: 'Turbo karting', idle: 120 },
        { id: 'platform', name: 'Ježkovo putovanje', idle: 120 },
        { id: 'micro', name: 'Zip Zap', idle: 120 },
        { id: 'comet', name: 'Kometa', idle: 90 },
        { id: 'lanterns', name: 'Noć fenjera', idle: 90 },
        { id: 'bounce', name: 'Mozaik', idle: 90 },
        { id: 'fishing', name: 'Mirno jezero', idle: 180 },
      ],
    },
    {
      id: 'family',
      title: 'Porodica',
      icon: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.1"/><circle cx="15" cy="15" r="1.1"/><circle cx="15" cy="9" r="1.1"/><circle cx="9" cy="15" r="1.1"/><circle cx="12" cy="12" r="1.1"/>',
      apps: [
        { id: 'ludo', name: 'Ne ljuti se', idle: 600 },
        { id: 'four', name: 'Četiri u nizu', idle: 180 },
        { id: 'pairs', name: 'Memorija', idle: 180 },
        { id: 'mathstars', name: 'Računske zvijezde', idle: 180 },
        { id: 'bowling', name: 'Kuglanje', idle: 300 },
        { id: 'hockey', name: 'Zračni hokej', idle: 180 },
        { id: 'phone', name: 'Poveži telefon', idle: 300 },
      ],
    },
    {
      id: 'islam',
      title: 'Islam',
      icon: '<path d="M12 3.5c-3 2-5 4-5 7h10c0-3-2-5-5-7z"/><path d="M5 20.5v-8h14v8"/><path d="M10 20.5v-4a2 2 0 0 1 4 0v4"/><path d="M3 20.5h18"/>',
      apps: [
        { id: 'quran', name: "Kur'an za djecu", idle: null },
        { id: 'alif', name: 'Sufara', idle: 300 },
        { id: 'tasbih', name: 'Tespih', idle: 300 },
        { id: 'names', name: 'Allahova imena', idle: 300 },
        { id: 'duas', name: 'Dove', idle: 300 },
        { id: 'salah', name: 'Abdest i namaz', idle: 300 },
        { id: 'hijri', name: 'Hidžretski kalendar', idle: 180 },
      ],
    },
    {
      id: 'watch',
      title: 'Gledaj',
      icon: '<rect x="3" y="5" width="18" height="12" rx="2.5"/><path d="M10 8.5v5l4.5-2.5z"/><path d="M8 20h8"/>',
      apps: [
        { id: 'islamkids', name: "Kur'an i priče", idle: null },
        { id: 'haramain', name: 'Mekka i Medina', idle: null },
        { id: 'videos', name: 'Bosna iz zraka', idle: null },
      ],
    },
    {
      id: 'calm',
      title: 'Mir',
      icon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
      apps: [
        { id: 'fireplace', name: 'Kamin', idle: null },
        { id: 'aquarium', name: 'Akvarij', idle: null },
        { id: 'garden', name: 'Bašta', idle: null },
        { id: 'rain', name: 'Kišni prozor', idle: null },
        { id: 'stars', name: 'Noćno nebo', idle: null },
        { id: 'photos', name: 'Porodične slike', idle: null },
      ],
    },
    {
      id: 'create',
      title: 'Stvaraj',
      icon: '<path d="M4 20c2.5 0 4-1.2 4-3.5a2.5 2.5 0 0 0-5 0c0 1.2-.5 2.2-1 3.5z" transform="translate(1 -1)"/><path d="M10 14 20 4"/><path d="m8.5 12.5 3 3"/>',
      apps: [
        { id: 'draw', name: 'Crtanje', idle: 300 },
        { id: 'coloring', name: 'Bojanka', idle: 300 },
        { id: 'whiteboard', name: 'Tabla', idle: 300 },
      ],
    },
  ];
  // Found, not listed: the easter eggs (eggs.js) unlock this one.
  SECTIONS.push({
    id: 'secret',
    title: 'Tajna',
    hidden: true,
    icon: '<path d="M12 3l2.2 5.6L20 9.3l-4.4 3.9 1.3 5.8L12 16l-4.9 3 1.3-5.8L4 9.3l5.8-.7z"/>',
    apps: [
      { id: 'kitten', name: 'Mačka', idle: 300 },
      { id: 'snowglobe', name: 'Snježna kugla', idle: null },
    ],
  });
  const CATALOG_IDLE_S = 60;
  // Surprise me picks one of these: games that are fun within a minute.
  const SURPRISE = ['micro', 'comet', 'lanterns', 'bounce', 'pairs', 'four', 'fishing', 'bowling', 'hockey',
    'mathstars', 'coloring', 'road', 'karts', 'carsija', 'platform'];
  const DICE = '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1.3" fill="currentColor"/><circle cx="16" cy="8" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="8" cy="16" r="1.3" fill="currentColor"/><circle cx="16" cy="16" r="1.3" fill="currentColor"/>';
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
  let section = 'quick';
  let current = null; // { app, stop, idle } while an app is on screen
  let busy = false;
  let idleTimer = null;
  let guardTimer = null;
  let clockTimer = null;
  let opening = false;
  // apps/index.json lists the apps installed on this Pi, so the catalog only
  // shows what is really there. Without it, everything is shown.
  let installed = null;
  let covers = [];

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

  // The family's settings (the gear in the catalog). Missing keys mean the default.
  const SETTINGS_KEY = 'nn-settings';
  const SETTING_DEFAULTS = { tapReminder: true, autoReminder: false, autoEvery: 60, reminderSound: true, volume: 'tiho', menuSounds: true, effects: true, adhan: false, adhanFajr: false, adhanLength: 'kratko', surprises: true, gameLimit: 10 };
  const settings = () => {
    const saved = recall(SETTINGS_KEY);
    return Object.assign({}, SETTING_DEFAULTS, saved && typeof saved === 'object' ? saved : {});
  };
  const setSetting = (key, value) => remember(SETTINGS_KEY, Object.assign(settings(), { [key]: value }));

  // ------------------------------------------------- daily game time --
  // The family asked for a daily limit on games: Brzo, Igre and Porodica
  // together (not Poveži telefon). Only time with a touch in the last 30 s counts, a
  // new day starts at midnight, and the limit is changed from the phone, so
  // it can't be switched off on the TV itself.
  const GAME_IDS = new Set(
    SECTIONS.filter((s) => s.id === 'quick' || s.id === 'games' || s.id === 'family')
      .flatMap((s) => s.apps.map((a) => a.id))
      .filter((id) => id !== 'phone')
  );
  const isGame = (id) => GAME_IDS.has(id);
  const GAME_TIME_KEY = 'nn-game-time';
  const GAME_ACTIVE_MS = 30_000;
  const GAME_TICK_MS = 5_000;
  const dayKey = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function gameUsedMs() {
    const t = recall(GAME_TIME_KEY);
    return t && t.day === dayKey() && Number.isFinite(t.ms) ? t.ms : 0;
  }
  function gameLeftMs() {
    const limit = Number(settings().gameLimit) || 0;
    if (!limit) return Infinity;
    return Math.max(0, limit * 60_000 - gameUsedMs());
  }
  /** "1 minuta", "3 minute", "7 minuta", "22 minute". */
  function minutesText(ms) {
    const n = Math.max(1, Math.ceil(ms / 60_000));
    const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
    return `${n} ${few ? 'minute' : 'minuta'}`;
  }
  let lastTouchAt = 0;
  const fingersDown = new Set();
  const touched = () => {
    lastTouchAt = Date.now();
  };
  document.addEventListener('pointerdown', (e) => {
    fingersDown.add(e.pointerId);
    touched();
  }, true);
  document.addEventListener('pointermove', touched, { capture: true, passive: true });
  for (const type of ['pointerup', 'pointercancel']) {
    document.addEventListener(type, (e) => {
      fingersDown.delete(e.pointerId);
      touched();
    }, true);
  }
  // Minutes left, small and quiet beside the back button while a game is on.
  function paintGamePill() {
    if (!root) return;
    let pill = root.querySelector('.nn-gametime');
    const left = gameLeftMs();
    if (left === Infinity || !current || !isGame(current.app.id)) {
      if (pill) pill.remove();
      return;
    }
    if (!pill) {
      ensureLimitStyle();
      pill = document.createElement('div');
      pill.className = 'nn-gametime';
      pill.setAttribute('aria-live', 'polite');
      root.appendChild(pill);
    }
    pill.classList.toggle('nn-last', left <= 60_000);
    pill.textContent = `još ${Math.max(1, Math.ceil(left / 60_000))} min`;
  }
  let gameTick = null;
  let gameWarned = false;
  function stopGameClock() {
    clearInterval(gameTick);
    gameTick = null;
    const pill = root && root.querySelector('.nn-gametime');
    if (pill) pill.remove();
  }
  function startGameClock() {
    stopGameClock();
    lastTouchAt = Date.now();
    gameWarned = gameLeftMs() <= 60_000;
    let last = Date.now();
    gameTick = setInterval(() => {
      const now = Date.now();
      const step = Math.min(GAME_TICK_MS * 2, Math.max(0, now - last));
      last = now;
      if (!current || !isGame(current.app.id)) {
        stopGameClock();
        return;
      }
      if (fingersDown.size && now - lastTouchAt > 120_000) fingersDown.clear(); // a lost "finger up"
      if (document.hidden || (!fingersDown.size && now - lastTouchAt > GAME_ACTIVE_MS)) return;
      remember(GAME_TIME_KEY, { day: dayKey(), ms: gameUsedMs() + step });
      paintGamePill();
      const left = gameLeftMs();
      if (left <= 0) {
        stopGameClock();
        showHome();
        showLimitCard();
        try {
          if (window.NNPhoneTV && typeof window.NNPhoneTV.settingsChanged === 'function') window.NNPhoneTV.settingsChanged();
        } catch {
          /* the phone is optional */
        }
      } else if (left <= 60_000 && !gameWarned) {
        gameWarned = true;
        toast('Još jedna minuta igranja za danas');
      }
    }, GAME_TICK_MS);
  }
  const LIMIT_STYLE = `
#nn-catalog .nn-done { opacity: .42; }
#nn-catalog .nn-gametime { position: absolute; top: 20px; left: 78px; z-index: 5; height: 40px; padding: 0 16px; border-radius: 20px;
  display: flex; align-items: center; background: rgba(14,21,48,.82); color: #e6e9f2; font-size: 19px; font-weight: 600;
  pointer-events: none; white-space: nowrap; }
#nn-catalog .nn-gametime.nn-last { background: #f2b33d; color: #2b2108; }
#nn-catalog .nn-limit { position: absolute; inset: 0; z-index: 30; display: flex; align-items: center; justify-content: center;
  background: rgba(8,12,28,.74); }
#nn-catalog .nn-limit-box { width: min(600px, calc(100% - 80px)); padding: 34px 44px 38px; border-radius: 28px; background: #1b2440;
  color: #f6f1e4; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 14px; }
#nn-catalog .nn-limit-box svg { width: 84px; height: 84px; }
#nn-catalog .nn-limit-box b { font-size: 34px; font-weight: 600; letter-spacing: -.01em; }
#nn-catalog .nn-limit-box p { margin: 0; font-size: 22px; line-height: 1.4; color: rgba(246,241,228,.78); }
#nn-catalog .nn-limit-ok { margin-top: 8px; height: 64px; padding: 0 48px; border-radius: 32px; background: #f2b33d; color: #2b2108;
  font-size: 24px; font-weight: 600; }`;
  function ensureLimitStyle() {
    if (document.getElementById('nn-limit-style')) return;
    const style = document.createElement('style');
    style.id = 'nn-limit-style';
    style.textContent = LIMIT_STYLE;
    document.head.appendChild(style);
  }
  function showLimitCard() {
    if (!root) return;
    ensureLimitStyle();
    const old = root.querySelector('.nn-limit');
    if (old) old.remove();
    const card = document.createElement('div');
    card.className = 'nn-limit';
    card.innerHTML =
      '<div class="nn-limit-box"><svg viewBox="0 0 64 64"><path d="M40 8a26 26 0 1 0 16 44A22 22 0 0 1 40 8z" fill="#f2b33d"/>' +
      '<circle cx="47" cy="17" r="2.4" fill="#f6f1e4"/><circle cx="54" cy="29" r="1.6" fill="#f6f1e4"/></svg>' +
      '<b>Za danas je dosta igranja</b>' +
      '<p>Igre se opet otvaraju sutra. Do tada ima Kur’ana, priča, crtanja i Mira.</p>' +
      '<button type="button" class="nn-limit-ok">U redu</button></div>';
    card.querySelector('.nn-limit-ok').addEventListener('click', () => {
      if (kit) kit.sound.ui.tap();
      card.remove();
      if (section !== 'settings') renderSection();
    });
    root.appendChild(card);
  }

  const sectionsShown = () =>
    SECTIONS.filter((s) => !s.hidden || secretFound())
      .map((s) => ({ ...s, apps: installed ? s.apps.filter((a) => installed.includes(a.id)) : s.apps }))
      .filter((s) => s.quick || s.apps.length > 0);
  const installedApp = (id) => {
    const found = findApp(id);
    return found && (!installed || installed.includes(id)) ? found.app : null;
  };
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
    // The surprises (a shooting star, a visiting cat; nothing with words), behind a switch.
    if (settings().surprises !== false) await loadScript('eggs.js', () => !!window.NNEggs).catch(() => {});
    return window.NNKit;
  }

  const SKY = '#050816';

  // -------------------------------------------------------------- look --

  const ICONS = {
    back: '<path d="M15 5l-7 7 7 7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    soundOn: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    soundOff: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  };
  const svg = (paths, size = 26, width = 1.8) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

  // One face for everything: URW Gothic, a geometric sans with some
  // character (installed on the Pi). Book for text, Demi for names.
  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';

  // Flat colours, one per app. No gloss, no glow: the colour is the icon.
  const APP_COLOUR = {
    duas: '#2e8f6a', salah: '#1f7a5a', islamkids: '#2c8a7a',
    popit: '#e2483d', sand: '#d9a55b', slime: '#4fae4a', spinner: '#3d7fd9',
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
:where(#nn-catalog) * { box-sizing: border-box; }
:where(#nn-catalog) button { font: inherit; color: inherit; border: 0; padding: 0; margin: 0; background: none; cursor: pointer; }
#nn-catalog .nn-stars { position: absolute; inset: 0; pointer-events: none; }
#nn-catalog .nn-view { position: absolute; inset: 0; transition: opacity .2s ease; }
#nn-catalog .nn-view[hidden] { display: block; opacity: 0; pointer-events: none; visibility: hidden; }
#nn-catalog .nn-head { position: absolute; left: 32px; right: 236px; top: 18px; height: 60px; display: flex; align-items: center; gap: 22px; }
#nn-catalog .nn-clock { font-size: 44px; font-weight: 600; letter-spacing: -.01em; font-variant-numeric: tabular-nums; }
#nn-catalog .nn-next { flex: none; white-space: nowrap; display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 18px; border-radius: 20px;
  background: #121a33; font-size: 19px; color: #b9c0d6; }
#nn-catalog .nn-next[hidden] { display: none; }
#nn-catalog .nn-next b { color: #f2b33d; font-weight: 600; }
#nn-catalog .nn-day { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 19px; color: #8f98b3; white-space: nowrap; }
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
#nn-catalog .nn-grid.nn-quickmode { display: flex; flex-direction: column; gap: 20px; }
#nn-catalog .nn-qrow { flex: 1.3; min-height: 0; display: flex; gap: 20px; }
#nn-catalog .nn-qbig { flex: 1; min-width: 0; display: flex; align-items: center; gap: 22px; padding: 0 26px; border-radius: 26px;
  text-align: left; background: #f2b33d; color: #1c1405; transition: transform .1s ease; }
#nn-catalog .nn-qbig:active { transform: scale(.97); }
#nn-catalog .nn-qbig.nn-qsurprise { background: #2f8fc4; color: #fff; }
#nn-catalog .nn-qbig img, #nn-catalog .nn-qbig svg { flex: none; width: 132px; height: 132px; }
#nn-catalog .nn-qbig.nn-qsurprise svg { width: 104px; height: 104px; margin: 0 14px; }
#nn-catalog .nn-qbig small { display: block; font-size: 21px; font-weight: 600; opacity: .72; margin-bottom: 6px; }
#nn-catalog .nn-qbig b { display: block; font-size: 33px; font-weight: 600; line-height: 1.08; }
#nn-catalog .nn-qbig.nn-wait { animation: nn-wait 1s ease-in-out infinite; }
#nn-catalog .nn-qtoys { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(5, 1fr); gap: 14px; }
#nn-catalog .nn-qtoys .nn-tile { gap: 6px; border-radius: 22px; }
#nn-catalog .nn-qtoys .nn-tile .nn-logo { width: 88px; height: 88px; margin-top: 0; }
#nn-catalog .nn-qtoys .nn-tile span { font-size: 19px; }
#nn-catalog .nn-tile.nn-covered { position: relative; overflow: hidden; display: block; background: #0e1530; }
#nn-catalog .nn-tile.nn-covered .nn-cover { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
#nn-catalog .nn-tile.nn-covered span { position: absolute; left: 0; right: 0; bottom: 0; height: 46px; display: flex; align-items: center;
  justify-content: center; padding: 0 10px; background: rgba(8,12,28,.74); color: #fff; font-size: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#nn-catalog .nn-grid.nn-dense .nn-tile.nn-covered span { height: 38px; font-size: 17px; }
#nn-catalog .nn-grid.nn-one .nn-tile.nn-covered span { height: 64px; font-size: 30px; }
#nn-catalog .nn-qbig .nn-qcover { width: 176px; height: 132px; border-radius: 16px; object-fit: cover; }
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
#nn-catalog .nn-gear { right: 148px; }
#nn-catalog .nn-gear[aria-pressed="true"] { background: #f2b33d; color: #1c1405; }
#nn-catalog .nn-grid.nn-settings { display: flex; flex-direction: column; gap: 10px; overflow-y: auto; padding-bottom: 16px; }
#nn-catalog .nn-settings h2 { margin: 0; font-size: 28px; font-weight: 600; }
#nn-catalog .nn-settings .nn-how { flex: none; margin: -4px 0 2px; font-size: 17px; color: #8f98b3; }
#nn-catalog .nn-settings .nn-how i { display: inline-block; width: 30px; height: 18px; margin: 0 4px -3px; border-radius: 9px; background: #1f7a5a; }
#nn-catalog .nn-settings h3 { flex: none; margin: 10px 0 0 4px; font-size: 18px; font-weight: 600; color: #f2b33d; }
#nn-catalog .nn-set { flex: none; display: flex; align-items: center; gap: 18px; padding: 10px 20px 10px 10px; border-radius: 22px; background: #0e1530; text-align: left; }
#nn-catalog .nn-set > span.nn-txt { flex: 1; min-width: 0; }
#nn-catalog .nn-art { flex: none; width: 72px; height: 72px; border-radius: 18px; display: grid; place-items: center; background: #16214a; }
#nn-catalog .nn-art svg { width: 56px; height: 56px; }
#nn-catalog .nn-set b { display: block; font-size: 22px; font-weight: 600; color: #f2f4fa; }
#nn-catalog .nn-set small { display: block; margin-top: 3px; font-size: 16px; line-height: 1.3; color: #8f98b3; }
#nn-catalog .nn-switch { flex: none; width: 78px; height: 44px; border-radius: 22px; background: #26304f; position: relative; }
#nn-catalog .nn-switch::after { content: ''; position: absolute; left: 6px; top: 6px; width: 32px; height: 32px; border-radius: 50%; background: #8f98b3; transition: transform .15s; }
#nn-catalog .nn-set[aria-checked="true"] .nn-switch { background: #1f7a5a; }
#nn-catalog .nn-set[aria-checked="true"] .nn-switch::after { transform: translateX(34px); background: #fff; }
#nn-catalog .nn-set[aria-checked="false"] .nn-art { opacity: .55; }
#nn-catalog .nn-set.nn-row { cursor: default; }
#nn-catalog .nn-choices { flex: none; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
#nn-catalog .nn-sub { flex: none; display: flex; align-items: center; gap: 10px; padding: 0 0 4px 100px; font-size: 18px; color: #8f98b3; }
#nn-catalog .nn-choice { height: 52px; padding: 0 20px; border-radius: 26px; background: #16214a; color: #b9c0d6; font-size: 20px; font-weight: 600; display: inline-flex; align-items: center; gap: 8px; }
#nn-catalog .nn-choice svg { width: 26px; height: 26px; }
#nn-catalog .nn-choice[aria-pressed="true"] { background: #f2b33d; color: #1c1405; }
#nn-catalog .nn-close { right: 12px; }
#nn-catalog .nn-toast, .nn-toast-solo { position: absolute; left: 50%; bottom: 28px; transform: translateX(-50%); padding: 12px 22px;
  border-radius: 22px; background: #f2f4fa; color: #10152a; font: 600 20px/1.2 ${FONT}; z-index: 6; pointer-events: none; }
.nn-toast-solo { position: fixed; z-index: 2147483001; }
@keyframes nn-wait { 50% { opacity: .55; } }
`;

  const TILE_COLOURS = {
    quick: '#1a1f45',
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
      <button type="button" class="nn-btn nn-back" aria-label="Nazad" hidden>${svg(ICONS.back)}</button>
      <button type="button" class="nn-btn nn-sound" aria-label="Zvuk"></button>
      <button type="button" class="nn-btn nn-gear" aria-label="Postavke" aria-pressed="false">${svg(ICONS.gear)}</button>
      <button type="button" class="nn-btn nn-close" aria-label="Nazad na vaktiju">${svg(ICONS.close)}</button>`;
    el.prepend(starsCanvas());

    paintRail(el);

    el.querySelector('.nn-back').addEventListener('click', goBack);
    el.querySelector('.nn-close').addEventListener('click', () => closeCatalog(true));
    el.querySelector('.nn-gear').addEventListener('click', () => {
      kit && kit.sound.ui.tap();
      section = section === 'settings' ? 'quick' : 'settings';
      renderSection();
    });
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
    b.setAttribute('aria-label', muted ? 'Zvuk isključen' : 'Zvuk uključen');
  }

  function renderSection() {
    if (!root) return;
    const gear = root.querySelector('.nn-gear');
    if (gear) gear.setAttribute('aria-pressed', String(section === 'settings'));
    if (section === 'settings') {
      renderSettings();
      return;
    }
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
    grid.classList.toggle('nn-quickmode', !!s.quick);
    grid.classList.remove('nn-settings');
    grid.scrollTop = 0;
    grid.innerHTML = '';
    if (s.quick) {
      renderQuick(grid, s);
      return;
    }
    s.apps.forEach((app) => {
      const t = document.createElement('button');
      t.type = 'button';
      t.className = 'nn-tile';
      if (isGame(app.id) && gameLeftMs() <= 0) {
        ensureLimitStyle();
        t.classList.add('nn-done');
      }
      t.style.setProperty('--tile', TILE_COLOURS[s.id]);
      // Each app's own illustrated logo; the line icon only if that's missing.
      if (covers.includes(app.id)) {
        t.classList.add('nn-covered');
        t.innerHTML = `<img class="nn-cover" alt="" src="${base}apps/covers/${app.id}.jpg"><span>${app.name}</span>`;
        t.addEventListener('click', () => launch(app, t));
        grid.appendChild(t);
        return;
      }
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

  /** The Quick screen: two big buttons, and the toys underneath. */
  function renderQuick(grid, s) {
    grid.classList.remove('nn-few', 'nn-one', 'nn-four', 'nn-dense');
    const recentId = recall('nn-catalog-recent');
    const recent = recentId ? installedApp(recentId) : null;
    const pool = SURPRISE.map(installedApp).filter((a) => a && a.id !== recentId && !(isGame(a.id) && gameLeftMs() <= 0));
    const row = document.createElement('div');
    row.className = 'nn-qrow';
    const big = (cls, label, title, art, onTap) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `nn-qbig ${cls}`;
      b.innerHTML = `${art}<span><small>${label}</small><b>${title}</b></span>`;
      const img = b.querySelector('img');
      if (img) img.addEventListener('error', () => img.remove());
      b.addEventListener('click', () => onTap(b));
      row.appendChild(b);
    };
    if (recent) {
      const art = covers.includes(recent.id)
        ? `<img class="nn-qcover" alt="" src="${base}apps/covers/${recent.id}.jpg">`
        : `<img alt="" src="${base}apps/${recent.id}.svg">`;
      big('nn-qkeep', 'Nastavi', recent.name, art, (b) => launch(recent, b));
    }
    if (pool.length) {
      big('nn-qsurprise', 'Iznenadi me', 'Bilo koja igra', svg(DICE, 104, 1.6), (b) => {
        launch(pool[Math.floor(Math.random() * pool.length)], b);
      });
    }
    grid.appendChild(row);
    if (!s.apps.length) return;
    const toys = document.createElement('div');
    toys.className = 'nn-qtoys';
    s.apps.forEach((app) => {
      const t = document.createElement('button');
      t.type = 'button';
      t.className = 'nn-tile';
      t.style.setProperty('--tile', TILE_COLOURS.quick);
      if (isGame(app.id) && gameLeftMs() <= 0) {
        ensureLimitStyle();
        t.classList.add('nn-done');
      }
      t.innerHTML = `<img class="nn-logo" alt="" src="${base}apps/${app.id}.svg"><span>${app.name}</span>`;
      t.querySelector('img').addEventListener('error', (e) => e.target.remove());
      t.addEventListener('click', () => launch(app, t));
      toys.appendChild(t);
    });
    grid.appendChild(toys);
  }

  /** Postavke: what the family can switch on and off. */
  // Small flat pictures for the Settings page, so each row says what it does.
  const ART = {
    ezan: '<svg viewBox="0 0 56 56"><path d="M28 5c-2.4 2-3 4.4-1.6 6.6C24 11.4 22.6 9 24 6.2 20 8 19.4 12.6 23 15h10c2.4-2.6 2-6.4-.8-8.4 1 2.2.4 4.4-1.8 5.4C32 9.6 31.2 6.8 28 5z" fill="#f2b33d"/><path d="M22 15h12l-1.4 6H23.4z" fill="#f6ecd8"/><path d="M21 21h14v3H21z" fill="#f2b33d"/><path d="M23 24h10v27H23z" fill="#f6ecd8"/><path d="M26 30a2 2 0 0 1 4 0v6h-4z" fill="#1f7a5a"/><path d="M19 51h18v2H19z" fill="#f2b33d"/><path d="M40 22a8 8 0 0 1 0 11M44.5 18.5a14 14 0 0 1 0 18M16 22a8 8 0 0 0 0 11M11.5 18.5a14 14 0 0 0 0 18" stroke="#7fd1a8" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>',
    sabah: '<svg viewBox="0 0 56 56"><path d="M4 40h48v10H4z" fill="#1f3a6a"/><path d="M14 40a14 14 0 0 1 28 0z" fill="#f2b33d"/><path d="M28 14v6M12 22l4 4M44 22l-4 4M6 33h5M45 33h5" stroke="#f2b33d" stroke-width="2.6" stroke-linecap="round"/><path d="M4 40c8-4 14-3 20 0s14 4 28-1v2H4z" fill="#2b4f8a"/><circle cx="44" cy="10" r="1.6" fill="#f6ecd8"/><circle cx="10" cy="12" r="1.2" fill="#f6ecd8"/></svg>',
    tap: '<svg viewBox="0 0 56 56"><rect x="6" y="9" width="44" height="30" rx="4" fill="#1f3a6a"/><rect x="10" y="13" width="36" height="22" rx="2" fill="#f6ecd8"/><path d="M16 19h24M16 24h18M16 29h21" stroke="#1f7a5a" stroke-width="2.4" stroke-linecap="round"/><circle cx="36" cy="34" r="9" fill="none" stroke="#f2b33d" stroke-width="2.2" opacity=".7"/><path d="M33 52V36a3 3 0 0 1 6 0v8l6 1.4c2 .5 3 2.3 2.6 4.3L46.6 52z" fill="#f2c9a0" stroke="#8a5a36" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    quran: '<svg viewBox="0 0 56 56"><path d="M8 18c7-3 13-2 20 2v26c-7-4-13-5-20-2z" fill="#f6ecd8"/><path d="M48 18c-7-3-13-2-20 2v26c7-4 13-5 20-2z" fill="#efe1c4"/><path d="M12 24c4-1 8 0 12 2M12 30c4-1 8 0 12 2M12 36c4-1 8 0 12 2M32 26c4-2 8-3 12-2M32 32c4-2 8-3 12-2M32 38c4-2 8-3 12-2" stroke="#1f7a5a" stroke-width="1.8" stroke-linecap="round"/><path d="M28 20v26" stroke="#c99a3a" stroke-width="1.6"/><path d="M8 44c7-3 13-2 20 2 7-4 13-5 20-2v3c-7-3-13-2-20 2-7-4-13-5-20-2z" fill="#a33b2b"/><path d="M40 8a5 5 0 0 1 0 7M44 5a10 10 0 0 1 0 13" stroke="#7fd1a8" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>',
    auto: '<svg viewBox="0 0 56 56"><circle cx="26" cy="30" r="18" fill="#f6ecd8"/><circle cx="26" cy="30" r="18" fill="none" stroke="#f2b33d" stroke-width="3"/><path d="M26 18v12l8 5" stroke="#1f3a6a" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M44 6l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="#f2b33d"/></svg>',
    volume: '<svg viewBox="0 0 56 56"><path d="M8 22h9l12-10v32L17 34H8z" fill="#f6ecd8"/><path d="M36 21a10 10 0 0 1 0 14M41 16a17 17 0 0 1 0 24" stroke="#f2b33d" stroke-width="3" fill="none" stroke-linecap="round"/></svg>',
    menu: '<svg viewBox="0 0 56 56"><rect x="6" y="8" width="18" height="18" rx="5" fill="#2aa36a"/><rect x="28" y="8" width="18" height="18" rx="5" fill="#f2b33d"/><rect x="6" y="30" width="18" height="18" rx="5" fill="#4f7fd1"/><rect x="28" y="30" width="18" height="18" rx="5" fill="#f6ecd8"/><path d="M42 38v12M42 38l8 3" stroke="#e0533d" stroke-width="2.6" fill="none" stroke-linecap="round"/><circle cx="39" cy="50" r="3.4" fill="#e0533d"/></svg>',
    games: '<svg viewBox="0 0 56 56"><path d="M14 18h28c6 0 10 6 10 14 0 8-3 12-7 12-3 0-5-3-7-6H18c-2 3-4 6-7 6-4 0-7-4-7-12 0-8 4-14 10-14z" fill="#f6ecd8"/><path d="M16 25v10M11 30h10" stroke="#1f3a6a" stroke-width="3.2" stroke-linecap="round"/><circle cx="38" cy="27" r="2.8" fill="#e0533d"/><circle cx="44" cy="33" r="2.8" fill="#2aa36a"/><path d="M45 6l2 6M50 9l-5 3" stroke="#f2b33d" stroke-width="2.4" stroke-linecap="round"/></svg>',
    surprise: '<svg viewBox="0 0 56 56"><path d="M6 44L30 22" stroke="#f2b33d" stroke-width="3" stroke-linecap="round" opacity=".55"/><path d="M12 50L32 30" stroke="#f2b33d" stroke-width="2" stroke-linecap="round" opacity=".35"/><path d="M38 8l3.6 7.4 8.2 1.2-5.9 5.8 1.4 8.1L38 26.6l-7.3 3.9 1.4-8.1-5.9-5.8 8.2-1.2z" fill="#f2b33d"/><path d="M14 46c2-6 8-8 12-6 3 1.4 4 5 2 8h-14z" fill="#e8913a"/><path d="M15 41l1-4 3 3zM23 40l2-4 1 4z" fill="#e8913a"/></svg>',
  };
  const speaker = (waves) =>
    `<svg viewBox="0 0 28 28"><path d="M3 11h4l6-5v16l-6-5H3z" fill="currentColor"/>${
      waves > 0 ? '<path d="M17 11a4 4 0 0 1 0 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>' : ''}${
      waves > 1 ? '<path d="M20 8a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>' : ''}${
      waves > 2 ? '<path d="M23 5a13 13 0 0 1 0 18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>' : ''}</svg>`;

  /** Applies a change from the screen or the phone, then repaints Settings. */
  function applySettings(patch) {
    const next = Object.assign(settings(), patch || {});
    remember(SETTINGS_KEY, next);
    try {
      if (kit) kit.sound.refreshVolume();
    } catch {
      /* sound is a nicety */
    }
    if (root && section === 'settings') renderSettings();
    try {
      if (window.NNPhoneTV && typeof window.NNPhoneTV.settingsChanged === 'function') window.NNPhoneTV.settingsChanged(next);
    } catch {
      /* the phone is optional */
    }
    return next;
  }

  function renderSettings() {
    root.querySelectorAll('.nn-cat').forEach((b) => b.setAttribute('aria-selected', 'false'));
    const grid = root.querySelector('.nn-grid');
    const keepScroll = grid.classList.contains('nn-settings') ? grid.scrollTop : 0;
    grid.className = 'nn-grid nn-settings';
    grid.innerHTML = '<h2>Postavke</h2><div class="nn-how">Dodirni red da ga uključiš ili isključiš. <i></i> znači uključeno.</div>';
    const now = settings();
    const heading = (text) => {
      const h = document.createElement('h3');
      h.textContent = text;
      grid.appendChild(h);
    };
    const tapSound = () => {
      try {
        if (kit) kit.sound.ui.tap();
      } catch {
        /* sound is a nicety */
      }
    };
    const toggle = (key, art, title, note) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nn-set';
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', String(!!now[key]));
      b.innerHTML = `<span class="nn-art">${ART[art]}</span><span class="nn-txt"><b>${title}</b><small>${note}</small></span><span class="nn-switch"></span>`;
      b.addEventListener('click', () => {
        applySettings({ [key]: !settings()[key] });
        tapSound();
      });
      grid.appendChild(b);
      return b;
    };
    const choices = (parent, key, list) => {
      const row = document.createElement('div');
      row.className = 'nn-choices';
      for (const [value, label] of list) {
        const c = document.createElement('button');
        c.type = 'button';
        c.className = 'nn-choice';
        c.innerHTML = label;
        c.setAttribute('aria-pressed', String(now[key] === value));
        c.addEventListener('click', () => {
          applySettings({ [key]: value });
          tapSound();
        });
        row.appendChild(c);
      }
      parent.appendChild(row);
    };

    heading('Namaz');
    toggle('adhan', 'ezan', 'Ezan u vrijeme namaza', 'Kad nastupi namaz, čuje se početak ezana, pa tiho utihne. Jedno veliko dugme ga utiša. Kasno noću samo se pokaže natpis.');
    if (now.adhan) {
      toggle('adhanFajr', 'sabah', 'Ezan i u zoru', 'Kad je isključeno, zora je tiha i niko se ne budi.');
      const len = document.createElement('div');
      len.className = 'nn-sub';
      len.textContent = 'Dužina:';
      choices(len, 'adhanLength', [['kratko', 'Samo početak'], ['cijeli', 'Cijeli ezan']]);
      grid.appendChild(len);
      const sub = document.createElement('div');
      sub.className = 'nn-sub';
      const test = document.createElement('button');
      test.type = 'button';
      test.className = 'nn-choice';
      test.innerHTML = `${speaker(2)} Poslušaj ezan`;
      test.addEventListener('click', () => {
        closeCatalog(false);
        playAdhan('dhuhr');
      });
      sub.appendChild(test);
      grid.appendChild(sub);
    }

    heading('Podsjetnici na vaktiji');
    toggle('tapReminder', 'tap', 'Ajet na jedan dodir', 'Dodirni vaktiju jednom i pojavi se ajet. Četiri dodira otvaraju meni.');
    toggle('reminderSound', 'quran', 'Hafiz uči ajet', 'Uz ajet se čuje učenje hafiza Husarija, u bilo koje doba.');
    toggle('autoReminder', 'auto', 'Ajet ili hadis sam od sebe', 'Povremeno se sam pojavi na vaktiji, bez zvuka, i sam nestane.');
    if (now.autoReminder) {
      const sub = document.createElement('div');
      sub.className = 'nn-sub';
      sub.textContent = 'Koliko često:';
      choices(sub, 'autoEvery', [[30, 'svakih 30 min'], [60, 'svaki sat'], [120, 'svaka 2 sata']]);
      grid.appendChild(sub);
    }

    heading('Zvuk');
    {
      const row = document.createElement('div');
      row.className = 'nn-set nn-row';
      row.innerHTML = `<span class="nn-art">${ART.volume}</span><span class="nn-txt"><b>Jačina zvuka</b><small>Za sve zvukove na ekranu.</small></span>`;
      choices(row, 'volume', [['tiho', `${speaker(1)}Tiho`], ['srednje', `${speaker(2)}Srednje`], ['glasno', `${speaker(3)}Glasno`]]);
      grid.appendChild(row);
    }
    toggle('menuSounds', 'menu', 'Klik u meniju', 'Tihi zvuk kad nešto dodirneš u meniju.');
    toggle('effects', 'games', 'Zvukovi u igrama', 'Igre i igračke. Kur’an, ezan, videi i poruke se čuju i kad je ovo isključeno.');

    heading('Igre');
    {
      const row = document.createElement('div');
      row.className = 'nn-set nn-row';
      const lim = Number(now.gameLimit) || 0;
      const left = gameLeftMs();
      const note = lim
        ? `Sve igre zajedno (Brzo, Igre i Porodica): ${lim} min dnevno. ${left > 0 ? `Danas je ostalo još ${minutesText(left)}.` : 'Za danas je potrošeno, igre se opet otvaraju sutra.'} Mijenja se na telefonu, u Postavkama.`
        : 'Bez ograničenja. Mijenja se na telefonu, u Postavkama.';
      row.innerHTML = `<span class="nn-art">${ART.games}</span><span class="nn-txt"><b>Vrijeme za igre</b><small>${note}</small></span>`;
      grid.appendChild(row);
    }

    heading('Meni');
    toggle('surprises', 'surprise', 'Iznenađenja u meniju', 'Ponekad preleti zvijezda ili dođe mačka u posjetu. Bez natpisa i bez zvuka.');
    grid.scrollTop = keepScroll;
  }

  const HIJRI_MONTHS = ['muharrem', 'safer', 'rebiu-l-evvel', 'rebiu-l-ahir', 'džumade-l-ula', 'džumade-l-uhra',
    'redžeb', 'ša’ban', 'ramazan', 'ševval', 'zu-l-ka’de', 'zu-l-hidždže'];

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
      if (month === 9) greeting = 'Ramazan mubarek olsun';
      else if (month === 10 && day <= 3) greeting = 'Bajram šerif mubarek olsun';
      else if (month === 12 && day === 9) greeting = 'Dan Arefata';
      else if (month === 12 && day >= 10 && day <= 13) greeting = 'Bajram šerif mubarek olsun';
      else if (month === 1 && day === 1) greeting = 'Sretna nova hidžretska godina';
      else if (month === 1 && day === 10) greeting = 'Ašura';
      else if (now.getDay() === 5) greeting = 'Hajirli džuma';
      return { text: `${day}. ${HIJRI_MONTHS[month - 1]}${year ? ` ${year}.` : ''}`, greeting };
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
    pill.innerHTML = `<b>${next.name}</b> u ${next.time}, za ${away}`;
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
    stopGameClock();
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
    root.querySelector('.nn-gear').hidden = false;
    if (section === 'quick') renderSection(); // Keep playing shows what you just left
    paintClock();
    keepOpen();
  }

  async function launch(app, tile = null) {
    if (!kit || current || (tile && tile.classList.contains('nn-wait'))) return;
    kit.sound.ui.tap();
    if (isGame(app.id) && gameLeftMs() <= 0) {
      showLimitCard();
      return;
    }
    if (tile) tile.classList.add('nn-wait');
    let def;
    try {
      def = await kit.loadApp(app.id);
    } catch {
      if (tile) tile.classList.remove('nn-wait');
      toast('Sad se ne može otvoriti');
      return;
    }
    if (tile) tile.classList.remove('nn-wait');
    if (!root) return;
    const stage = root.querySelector('.nn-stage');
    root.querySelector('.nn-home').hidden = true;
    root.querySelector('.nn-app').hidden = false;
    root.querySelector('.nn-back').hidden = false;
    root.querySelector('.nn-gear').hidden = true; // Postavke live on the menu, not over a game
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
      toast('Ne može se otvoriti');
      return;
    }
    remember('nn-catalog-last', null);
    if (findApp(app.id).section !== 'quick') remember('nn-catalog-recent', app.id);
    paintPrayerBar();
    keepOpen();
    if (isGame(app.id)) {
      startGameClock();
      paintGamePill();
      const left = gameLeftMs();
      if (left !== Infinity) toast(`Za igre je danas ostalo još ${minutesText(left)}`);
    }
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
      bar.textContent = 'Vaktija';
      return;
    }
    const h = Math.floor(next.until / 60);
    const m = next.until % 60;
    bar.innerHTML = `<b>${next.name}</b> u ${next.time}, za ${h ? `${h} h ${m} min` : `${m} min`}`;
  }

  /** skipResume: an app was asked for (by the phone), so don't also bring back the last one. */
  async function openCatalog(skipResume = false) {
    if (root || opening) return;
    opening = true;
    try {
      kit = await loadKit();
    } catch {
      opening = false;
      toast('Meni se sad ne može otvoriti', true);
      return;
    }
    try {
      const res = await fetch(`${base}apps/index.json`, { cache: 'no-cache' });
      const list = res.ok ? await res.json() : null;
      installed = Array.isArray(list) ? list : null;
    } catch {
      installed = null;
    }
    try {
      const res = await fetch(`${base}apps/covers/index.json`, { cache: 'no-cache' });
      const list = res.ok ? await res.json() : [];
      covers = Array.isArray(list) ? list : [];
    } catch {
      covers = [];
    }
    opening = false;
    if (root || !allowed()) return;
    root = build();
    document.body.appendChild(root);
    document.documentElement.setAttribute('data-nn-catalog', 'open');
    section = 'quick';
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
    if (!skipResume && last && Date.now() - last.at < RESUME_WITHIN_MS) launchById(last.id);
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
      if (!root) await openCatalog(!!appId);
      if (!root) return false;
      if (appId && (!current || current.app.id !== appId)) {
        if (current) showHome();
        return launchById(appId);
      }
      return true;
    },
    close: () => closeCatalog(false),
    // For the phone: a reminder, the ezan, the Qur'an and the Settings.
    // (The tesbihat was taken out: the family didn't need it.)
    reminder: () => {
      if (isOpen()) closeCatalog(false);
      if (reminderOpen()) window.NNReminder.close();
      showReminder(false);
      return true;
    },
    adhan: (prayer) => {
      if (isOpen()) closeCatalog(false);
      return playAdhan(prayer);
    },
    quran: (surah) => playQuran(surah),
    quranStop: () => {
      try {
        if (window.NNQuranTV) window.NNQuranTV.stop();
      } catch {
        /* already gone */
      }
      return true;
    },
    quranSuras: () => (window.NNQuranTV && Array.isArray(window.NNQuranTV.SURAS) ? window.NNQuranTV.SURAS : null),
    getSettings: () => settings(),
    // For the phone: today's game time, so the parents can see it.
    gameTime: () => ({ usedS: Math.round(gameUsedMs() / 1000), limit: Number(settings().gameLimit) || 0 }),
    setSettings: (patch) => {
      const clean = {};
      const kinds = { autoEvery: [30, 60, 120], volume: ['tiho', 'srednje', 'glasno'], adhanLength: ['kratko', 'cijeli'], gameLimit: [0, 10, 20, 30, 60] };
      for (const [k, v] of Object.entries(patch || {})) {
        if (!(k in SETTING_DEFAULTS)) continue;
        if (kinds[k]) {
          if (kinds[k].includes(v)) clean[k] = v;
        } else if (typeof v === 'boolean') clean[k] = v;
      }
      return applySettings(clean);
    },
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
  // If it isn't there yet (or the load fails), try again every few minutes,
  // so a phone link installed later starts without a reload.
  const loadPhone = () => {
    if (window.NNPhoneTV) return;
    loadScript('phone-tv.js', () => !!window.NNPhoneTV).catch(() => setTimeout(loadPhone, 5 * 60_000));
  };
  setTimeout(loadPhone, 5000);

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
  // One tap on the prayer screen, and no more after it: a reminder (an ayah
  // or a hadith, reminder.js). Waits longer than a 4-tap's gaps, so four
  // quick taps open the catalog and never show it.
  const REMINDER_WAIT_MS = TAP_GAP_MS + 700; // 1.2 s: a slowish 4-tap never shows it
  let reminderTimer = null;
  const OVERLAY_GRACE_MS = 2000;
  let overlayTapAt = -Infinity;
  const reminderOpen = () => {
    try {
      return !!(window.NNReminder && window.NNReminder.isOpen());
    } catch {
      return false;
    }
  };
  function showReminder(auto = false) {
    reminderTimer = null;
    if (isOpen() || reminderOpen()) return;
    // A tap is someone asking for it, so the hafiz recites at any hour (the
    // automatic reminder never has sound).
    loadScript('reminder.js', () => !!window.NNReminder)
      .then(() => {
        if (isOpen() || reminderOpen()) return;
        const ok = allowed();
        window.NNReminder.show({ allowed: ok, sound: !auto && settings().reminderSound !== false, auto });
      })
      .catch(() => {});
  }
  // Podsjetnik sam od sebe: now and then on the prayer screen, never over
  // the catalog, never while someone is touching the screen.
  let lastAuto = Date.now();
  setInterval(() => {
    const s = settings();
    if (!s.autoReminder || isOpen() || reminderOpen()) return;
    if (Date.now() - lastTouch < 2 * 60_000) return;
    if (Date.now() - lastAuto < (Number(s.autoEvery) || 60) * 60_000) return;
    lastAuto = Date.now();
    showReminder(true);
  }, 60_000);

  /** The tesbihat is up: the screen is theirs. */
  function overlayBusy() {
    try {
      return (
        !!(window.NNTesbihat && window.NNTesbihat.isOpen && window.NNTesbihat.isOpen()) ||
        !!(window.NNQuranTV && window.NNQuranTV.isOpen && window.NNQuranTV.isOpen())
      );
    } catch {
      return false;
    }
  }

  // ------------------------------------------------------------ ezan --

  // At each prayer time, when the family has it on. Zora only with its own
  // switch; late at night (summer jacija) the bar shows without sound.
  const EZAN_NAMES = { fajr: 'Sabah', dhuhr: 'Podne', asr: 'Ikindija', maghrib: 'Akšam', isha: 'Jacija' };
  const EZAN_VOLUME = { tiho: 0.45, srednje: 0.6, glasno: 0.8 };
  const lateNight = (d) => {
    const h = d.getHours() + d.getMinutes() / 60;
    return h >= 22.5 || h < 5;
  };
  function playAdhan(prayer) {
    const key = EZAN_NAMES[prayer] ? prayer : 'dhuhr';
    return loadScript('adhan.js', () => !!window.NNAdhan)
      .then(() => {
        if (reminderOpen()) window.NNReminder.close();
        window.NNAdhan.play({
          prayer: key,
          name: EZAN_NAMES[key],
          allowedSound: key === 'fajr' || !lateNight(new Date()),
          volume: EZAN_VOLUME[settings().volume] || EZAN_VOLUME.tiho,
          // Samo početak: the opening tekbirs, then a slow fade (the default).
          maxSeconds: settings().adhanLength === 'cijeli' ? 0 : key === 'fajr' ? 30 : 40,
        });
        return true;
      })
      .catch(() => false);
  }
  let lastAdhan = '';
  setInterval(() => {
    const s = settings();
    if (!s.adhan || !times) return;
    const now = new Date();
    for (const [key] of PRAYERS) {
      if (minutesUntil(times[key], now) !== 0) continue;
      if (key === 'fajr' && !s.adhanFajr) return;
      const tag = `${now.toDateString()} ${key}`;
      if (lastAdhan === tag) return;
      lastAdhan = tag;
      if (isOpen()) closeCatalog(false, 'prayer');
      playAdhan(key);
      return;
    }
  }, 10_000);

  // ------------------------------------------------ Qur'an on screen --

  /** From the phone: a sura (or a random one), Arabic and Bosnian, recited. */
  function stopOverlays() {
    if (isOpen()) closeCatalog(false);
    if (reminderOpen()) window.NNReminder.close();
    for (const o of [window.NNTesbihat, window.NNQuranTV]) {
      try {
        if (o && o.isOpen && o.isOpen()) o.stop();
      } catch {
        /* gone already */
      }
    }
    try {
      if (window.NNAdhan && window.NNAdhan.isPlaying()) window.NNAdhan.stop();
    } catch {
      /* gone already */
    }
  }
  function playQuran(surah = null) {
    return loadScript('quran-tv.js', () => !!window.NNQuranTV)
      .then(() => {
        stopOverlays();
        const n = Number(surah);
        window.NNQuranTV.play({ surah: Number.isInteger(n) && n >= 1 && n <= 114 ? n : null, sound: settings().reminderSound !== false });
        return true;
      })
      .catch(() => false);
  }

  // -------------------------------------------------- important days --

  // The day before and on the day, a quiet note top right of the prayer
  // screen ("Sutra navečer: Lejletu-l-kadr"). Never a pop-up, never a sound.
  let dayNote = null;
  function paintDayNote() {
    let info = null;
    try {
      info = importantDay(new Date());
    } catch {
      info = null;
    }
    if (!info) {
      if (dayNote) dayNote.remove();
      dayNote = null;
      return;
    }
    if (!dayNote) {
      dayNote = document.createElement('div');
      dayNote.setAttribute('data-nn-day', '');
      dayNote.style.cssText =
        'position:fixed;top:14px;right:14px;z-index:2147482000;max-width:240px;display:flex;align-items:center;gap:12px;' +
        'padding:10px 16px 10px 12px;border-radius:18px;background:rgba(255,255,255,.92);color:#1c2840;' +
        'box-shadow:0 2px 10px rgba(20,30,60,.18);font-family:inherit;pointer-events:none;';
      document.body.appendChild(dayNote);
    }
    const key = `${info.when}|${info.name}|${info.note || ''}`;
    if (dayNote.dataset.key === key) return;
    dayNote.dataset.key = key;
    dayNote.innerHTML =
      '<svg viewBox="0 0 40 40" width="40" height="40" style="flex:none"><circle cx="20" cy="20" r="19" fill="#1f7a5a"/><path d="M24 9a12 12 0 1 0 8 19A10 10 0 1 1 24 9z" fill="#f6ecd8"/><path d="M27 13l1.2 2.6 2.8.4-2 2 .5 2.8-2.5-1.3-2.5 1.3.5-2.8-2-2 2.8-.4z" fill="#f2b33d"/></svg>' +
      `<div style="min-width:0"><div style="font-size:15px;font-weight:700;color:#d97a00;line-height:1.2">${info.when}</div>` +
      `<div style="font-size:20px;font-weight:800;line-height:1.15">${info.name}</div>` +
      (info.note ? `<div style="font-size:14px;font-weight:600;color:#4d5a78;line-height:1.2;margin-top:2px">${info.note}</div>` : '') +
      '</div>';
  }
  paintDayNote();
  setInterval(paintDayNote, 5 * 60_000);

  // ------------------------------------------- buttons on the prayer screen --

  // One calm gear top left, so Postavke is easy to find (four taps open
  // the menu as before).
  function openFromCorner(settingsPage) {
    if (!allowed()) {
      toast('Uskoro je namaz. Pokušaj malo kasnije.', true);
      return;
    }
    openCatalog(true).then(() => {
      if (!root) return;
      if (settingsPage) {
        section = 'settings';
        renderSection();
      }
    });
  }
  {
    const nav = document.createElement('div');
    nav.setAttribute('data-nn-nav', '');
    nav.style.cssText = 'position:fixed;left:12px;top:12px;z-index:2147482000;display:flex;gap:10px;';
    const btn = (label, svg, onTap) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', label);
      b.style.cssText =
        'display:flex;align-items:center;gap:8px;height:52px;padding:0 16px;border:0;border-radius:26px;' +
        'background:rgba(28,40,64,.82);color:#f6f1e4;font:600 19px/1 "URW Gothic","Century Gothic","DejaVu Sans",sans-serif;' +
        'cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;';
      b.innerHTML = svg + (label === 'Meni' ? '<span>Meni</span>' : '');
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        onTap();
      });
      nav.appendChild(b);
      return b;
    };
    btn(
      'Postavke',
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#f6f1e4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>',
      () => openFromCorner(true)
    );
    document.body.appendChild(nav);
  }
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (isOpen()) keepOpen();
      if (e.pointerType !== 'touch' || !e.isPrimary) return;
      const t = e.target;
      if (t && t.closest && t.closest('[data-nn-nav]')) {
        down = null;
        taps = [];
        return;
      }
      // Taps on the tesbihat counter or the ezan bar are theirs alone: they
      // never open the menu or a reminder.
      // So do the taps right after them (2 s), so a tap that closes one
      // never becomes the start of four that open the menu.
      if (
        (t && t.closest && t.closest('[data-nn-tesbihat],[data-nn-adhan],[data-nn-quran]')) ||
        overlayBusy() ||
        e.timeStamp - overlayTapAt < OVERLAY_GRACE_MS
      ) {
        overlayTapAt = e.timeStamp;
        down = null;
        taps = [];
        clearTimeout(reminderTimer);
        reminderTimer = null;
        return;
      }
      // A tap that closes the reminder or a phone message is not a new reminder.
      const onCard = !!(t && t.closest && t.closest('[data-nn-phone]'));
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, quiet: onCard || reminderOpen() };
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
      clearTimeout(reminderTimer);
      reminderTimer = null;
      if (isOpen()) {
        taps = [];
        return;
      }
      if (e.timeStamp - start.t > TAP_MAX_MS || Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP_PX) {
        taps = [];
        return;
      }
      taps = nextTaps(taps, { x: start.x, y: start.y, t: start.t });
      if (taps.length < TAPS_TO_OPEN) {
        if (taps.length === 1 && !start.quiet && settings().tapReminder) reminderTimer = setTimeout(showReminder, REMINDER_WAIT_MS);
        return;
      }
      taps = [];
      try {
        if (reminderOpen()) window.NNReminder.close();
      } catch {
        /* the catalog opens anyway */
      }
      if (allowed()) openCatalog();
      else toast('Uskoro je namaz. Pokušaj malo kasnije.', true);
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

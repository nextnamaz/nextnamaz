/*
 * NextNamaz phone link, the TV side. Lives on the Raspberry Pi only
 * (/var/www/nextnamaz/nn-local/); games.js loads it 5 s after the TV page.
 *
 * Listens to the phone server (pi-local/phone/server.py) through the TV's
 * own nginx at /nn-phone/, and:
 *   - shows family messages in a banner at the bottom, over everything,
 *     with a soft two-note chime; a spoken message (ElevenLabs, Bosnian) or
 *     a voice note plays after the chime and the banner stays until it ends;
 *     otherwise a message clears itself after 15 s (7 s when more wait);
 *   - opens and closes catalog apps when a phone asks (NNCatalog does the
 *     checking, so nothing opens close to a prayer);
 *   - opens Family photos at a given photo ("Show on TV now");
 *   - starts (and stops) the tesbihat after a given prayer, shows a
 *     reminder (ayah or hadith) or plays the ezan when a phone asks, all
 *     through NNCatalog, which knows when it's prayer time;
 *   - the dova after the ezan, when the TV has it;
 *   - plays the Qur'an on the screen (a given sura or a random one), and
 *     stops it;
 *   - changes the TV's Postavke ('nn-settings') from a phone, and reports
 *     them back so the phone shows the real values.
 *
 * Voice notes ("Drži i pričaj" on the phone) play at the family's volume
 * in a small banner, and never over the ezan, a recited ayah, the Qur'an or
 * the tesbihat: they wait until those are over.
 *
 * Nearly free on a busy screen: one EventSource, one timer that waits for
 * silence, and no DOM at all until a message arrives. When the server is
 * away it tries again every 3-5 s at first, then up to every 30 s; when the
 * stream goes quiet for 35 s it starts a new one. Every message has an id:
 * the TV confirms it (so the server stops sending it) and never shows it
 * twice. It never sends this page's address (which holds the screen id)
 * anywhere.
 */
(() => {
  'use strict';
  if (window.NNPhoneTV) return;

  const API = '/nn-phone/api/';
  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';
  const SHOW_MS = 15_000; // a message clears itself after this
  const NEXT_MS = 7_000; // shorter while more are waiting
  const STALE_MS = 15 * 60_000; // held while the TV was away: too old to show
  const AFTER_VOICE_MS = 4_000; // a spoken message clears this long after its audio
  const AFTER_VOICE_NEXT_MS = 1_500; // ... sooner when more are waiting
  const SPEAK_WAIT_MS = 12_000; // how long a message waits for its voice to arrive
  const VOICE_MAX_MS = 120_000; // never stuck on a clip that doesn't end
  const HOLD_MAX_MS = 10 * 60_000; // a voice note waits this long for the ezan or the Qur'an to end
  const CHIME_MS = 1_500;
  const MAX_WAITING = 8;
  const RETRY_STEPS_MS = [3_000, 3_000, 3_000, 8_000, 15_000, 25_000]; // plus up to 2-5 s of jitter
  const QUIET_MS = 35_000; // heartbeats come every 15 s
  const STATE_EVERY = 4; // pings: tell the phones what the TV is doing once a minute
  const SEEN_KEY = 'nn-phone-seen';
  const SEEN_MAX = 60;
  const VOICE_TEXT = 'Glasovna poruka';
  const SETTINGS_KEY = 'nn-settings';
  // What a phone may change, and the values each may take (as on the TV's Postavke).
  const SETTING_RULES = {
    tapReminder: 'bool',
    autoReminder: 'bool',
    autoEvery: [30, 60, 120],
    reminderSound: 'bool',
    volume: ['tiho', 'srednje', 'glasno'],
    menuSounds: 'bool',
    effects: 'bool',
    adhan: 'bool',
    adhanFajr: 'bool',
    adhanLength: ['kratko', 'cijeli'],
    surprises: 'bool',
    gameLimit: [0, 10, 20, 30, 60],
  };
  // games.js's defaults, for a games.js without getSettings() (which wins when it's there).
  const SETTING_DEFAULTS = {
    tapReminder: true,
    autoReminder: false,
    autoEvery: 60,
    reminderSound: true,
    volume: 'tiho',
    menuSounds: true,
    adhan: false,
    adhanFajr: false,
    adhanLength: 'kratko',
    gameLimit: 10,
  };
  const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  // How loud the chime is (old full level about 0.55) and the spoken messages.
  // The family asked for a sound they actually hear when a message comes:
  // clearly audible even at Tiho, never harsh.
  const CHIME_LEVEL = { tiho: 0.6, srednje: 0.8, glasno: 1 };
  const VOICE_LEVEL = { tiho: 0.6, srednje: 0.8, glasno: 1 };

  let pendingPhoto = null;
  const recent = []; // the last messages received, for a look from the console
  window.NNPhoneTV = {
    version: 2,
    /** The photo a phone asked for, for the photos app as it starts. */
    takePendingPhoto() {
      const name = pendingPhoto;
      pendingPhoto = null;
      return name;
    },
    connected: () => connected,
    recent: () => recent.map((r) => ({ ...r })),
    /** games.js calls this when its Postavke change, so the phones see them at once. */
    settingsChanged() {
      clearTimeout(settingsTimer);
      settingsTimer = setTimeout(reportState, 300);
    },
  };
  let settingsTimer = null;

  // ------------------------------------------------------------ server --

  let source = null;
  let connected = false;
  let fails = 0;
  let retryTimer = null;
  let quietTimer = null;
  let pings = 0;

  function post(path, body) {
    // Same origin, no credentials, and no Referer: the screen id stays here.
    return fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    }).catch(() => null);
  }

  function catalog() {
    const c = window.NNCatalog;
    return c && typeof c.open === 'function' ? c : null;
  }

  function reportState() {
    if (!connected) return;
    const c = catalog();
    let allowed = null;
    let open = null;
    try {
      allowed = c ? !!c.allowed() : null;
      open = c ? !!c.isOpen() : null;
    } catch {
      /* report what we can */
    }
    const has = (name) => !!(c && typeof c[name] === 'function');
    const can = {
      tesbihat: has('tesbihat'),
      tesbihatStop: has('tesbihatStop'),
      reminder: has('reminder'),
      adhan: has('adhan') || !!window.NNAdhanReady,
      ezanDova: has('ezanDova'),
      quran: has('quran'),
      quranStop: has('quranStop'),
    };
    let games = null;
    try {
      games = has('gameTime') ? c.gameTime() : null;
    } catch {
      games = null;
    }
    post('tv/state', { allowed, open, settings: currentSettings(), can, games });
  }

  // The suras with the TV's Bosnian names, for the phone's list: once per
  // connection, once quran-tv.js has them.
  let surasSent = false;
  function sendSuras() {
    if (surasSent || !connected) return;
    const c = catalog();
    let list = null;
    try {
      list = c && typeof c.quranSuras === 'function' ? c.quranSuras() : null;
    } catch {
      list = null;
    }
    if (!Array.isArray(list) || list.length !== 114) return;
    surasSent = true;
    const suras = list.map((x) => ({ n: x && x.n, name: x && String(x.name || '').slice(0, 40), ayat: x && x.ayat }));
    post('tv/suras', { suras });
  }

  // ------------------------------------------------------- settings --

  function cleanSettings(obj) {
    const out = {};
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
    for (const [key, rule] of Object.entries(SETTING_RULES)) {
      if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
      const v = obj[key];
      if (rule === 'bool' ? typeof v === 'boolean' : rule.includes(v)) out[key] = v;
    }
    return out;
  }

  function savedSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
    } catch {
      return {};
    }
  }

  /** The settings the TV goes by now: the catalog's own view when it has one. */
  function currentSettings() {
    const c = catalog();
    try {
      if (c && typeof c.getSettings === 'function') {
        const s = cleanSettings(c.getSettings());
        if (Object.keys(s).length) return s;
      }
    } catch {
      /* from storage, then */
    }
    return { ...SETTING_DEFAULTS, ...cleanSettings(savedSettings()) };
  }

  async function applySettings(patch) {
    const clean = cleanSettings(patch);
    if (!Object.keys(clean).length) return { ok: false, reason: 'bad' };
    const c = catalog();
    // The catalog saves and applies them itself (the volume too) when it can.
    if (c && typeof c.setSettings === 'function') {
      try {
        await c.setSettings(clean);
        return { ok: true, settings: currentSettings() };
      } catch {
        return { ok: false, reason: 'error' };
      }
    }
    try {
      // Merged into what is saved: other keys (and ones this file doesn't know) stay.
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...savedSettings(), ...clean }));
    } catch {
      return { ok: false, reason: 'storage' };
    }
    try {
      if (c && typeof c.settingsChanged === 'function') c.settingsChanged();
    } catch {
      /* saved; the catalog reads it again next time */
    }
    return { ok: true, settings: currentSettings() };
  }

  /** Tesbihat, a reminder or the ezan, through the catalog (which knows when it's prayer time). */
  async function catalogAction(name, ...args) {
    const c = catalog();
    if (!c) return { ok: false, reason: 'nocatalog' };
    if (typeof c[name] !== 'function') return { ok: false, reason: 'missing' };
    let ok = false;
    try {
      ok = (await c[name](...args)) !== false; // false is a no; nothing back is fine
    } catch {
      ok = false;
    }
    // These aren't held back near prayer time (that's when they're wanted),
    // so a no means it couldn't start (a file that didn't load).
    return ok ? { ok: true } : { ok: false, reason: 'failed' };
  }

  const level = (table) => table[currentSettings().volume] || table.tiho;

  function drop() {
    connected = false;
    clearTimeout(quietTimer);
    quietTimer = null;
    if (source) {
      try {
        source.close();
      } catch {
        /* gone already */
      }
    }
    source = null;
  }

  function retryDelay() {
    const base = RETRY_STEPS_MS[Math.min(fails, RETRY_STEPS_MS.length) - 1] || RETRY_STEPS_MS[0];
    return base + Math.random() * (base < 8_000 ? 2_000 : 5_000); // 3-5 s at first, 30 s at most
  }

  function later() {
    drop();
    fails += 1;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, retryDelay());
  }

  /** Any sign of life; a stream that stays quiet is dead even if it looks open. */
  function heard() {
    clearTimeout(quietTimer);
    quietTimer = setTimeout(later, QUIET_MS);
  }

  function connect() {
    clearTimeout(retryTimer);
    retryTimer = null;
    if (typeof EventSource !== 'function') return;
    drop();
    let es;
    try {
      es = new EventSource(`${API}events`);
    } catch {
      later();
      return;
    }
    source = es;
    heard(); // a connect that hangs counts as quiet too
    // A failed connect (no server: nginx answers 502) closes it for good: try
    // again soon. A dropped one reconnects by itself 3 s later (the server's
    // "retry:"); the quiet timer covers the rest.
    es.onerror = () => {
      if (source !== es) return;
      connected = false;
      if (es.readyState === 2) later();
    };
    const on = (type, fn) =>
      es.addEventListener(type, (e) => {
        if (source !== es) return;
        heard();
        let data = null;
        try {
          data = JSON.parse(e.data);
        } catch {
          return;
        }
        if (!data || typeof data !== 'object') return;
        try {
          fn(data);
        } catch {
          /* one bad event never breaks the TV */
        }
      });
    on('hello', () => {
      connected = true;
      fails = 0;
      pings = 0;
      surasSent = false;
      reportState();
      sendSuras();
    });
    on('ping', () => {
      pings += 1;
      if (pings % STATE_EVERY === 0) reportState();
    });
    on('message', (d) => receive(d));
    on('audio', (d) => audioFor(d));
    on('open', (d) => answer(d.id, openApp(String(d.app || ''))));
    on('close', (d) => {
      const c = catalog();
      try {
        if (c) c.close();
      } catch {
        /* closed enough */
      }
      answer(d.id, Promise.resolve(c ? { ok: true } : { ok: false, reason: 'nocatalog' }));
    });
    on('show', (d) => answer(d.id, showPhoto(String(d.name || ''))));
    on('tesbihat', (d) => answer(d.id, catalogAction('tesbihat', PRAYERS.includes(d.prayer) ? d.prayer : null)));
    on('tesbihat-stop', (d) => answer(d.id, catalogAction('tesbihatStop')));
    on('reminder', (d) => answer(d.id, catalogAction('reminder')));
    on('adhan', (d) => answer(d.id, catalogAction('adhan')));
    on('ezan-dova', (d) => answer(d.id, catalogAction('ezanDova')));
    on('quran', (d) => {
      const n = Number.isInteger(d.surah) && d.surah >= 1 && d.surah <= 114 ? d.surah : null;
      answer(d.id, catalogAction('quran', n).then((r) => (sendSuras(), r)));
    });
    on('quran-stop', (d) => answer(d.id, catalogAction('quranStop')));
    on('settings', (d) => answer(d.id, applySettings(d.patch)));
    on('photos', (d) => window.dispatchEvent(new CustomEvent('nn-photos-changed', { detail: { count: d.count | 0 } })));
  }

  // The Wi-Fi is back: don't wait for the timer.
  window.addEventListener('online', () => {
    if (!connected) {
      fails = 0;
      connect();
    }
  });

  async function answer(id, work) {
    let result;
    try {
      result = await work;
    } catch {
      result = { ok: false, reason: 'error' };
    }
    if (typeof id === 'string' && id) post('tv/ack', { id, ...result });
    setTimeout(reportState, 1500);
  }

  async function openApp(app) {
    const c = catalog();
    if (!c) return { ok: false, reason: 'nocatalog' };
    if (!c.allowed()) return { ok: false, reason: 'prayer' };
    // The phone chose; don't also bring back the app the TV last had open
    // (opening the catalog would otherwise resume it as well).
    if (!c.isOpen()) {
      try {
        localStorage.removeItem('nn-catalog-last');
      } catch {
        /* fine */
      }
    }
    let ok = false;
    try {
      ok = !!(await c.open(app));
    } catch {
      ok = false;
    }
    if (ok) return { ok: true };
    return { ok: false, reason: c.allowed() ? 'missing' : 'prayer' };
  }

  async function showPhoto(name) {
    pendingPhoto = name || null;
    const result = await openApp('photos');
    if (result.ok) {
      window.dispatchEvent(new CustomEvent('nn-photos-show', { detail: { name } }));
    } else {
      pendingPhoto = null;
    }
    return result;
  }

  // ---------------------------------------------------------- messages --

  const seen = new Map(); // message id -> when it came
  try {
    const kept = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
    const since = Date.now() - 86_400_000;
    if (Array.isArray(kept)) for (const [id, at] of kept) if (typeof id === 'string' && at > since) seen.set(id, at);
  } catch {
    /* a fresh start */
  }

  function remember(id) {
    seen.set(id, Date.now());
    while (seen.size > SEEN_MAX) seen.delete(seen.keys().next().value);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
    } catch {
      /* memory is enough */
    }
  }

  function receive(d) {
    const id = typeof d.id === 'string' ? d.id.slice(0, 48) : '';
    // Confirm even a repeat, so the server stops sending it.
    if (id) post('tv/received', { ids: [id] });
    if (id && seen.has(id)) return;
    if (id) remember(id);
    recent.push({ id, kind: d.kind === 'voice' ? 'voice' : 'text', text: String(d.text || '').slice(0, 80) });
    while (recent.length > 50) recent.shift();
    enqueue(d);
  }

  /** Only our own server's audio paths. */
  const audioUrl = (v) => (typeof v === 'string' && /^\/nn-phone\/(tts|voice)\/[\w.-]{1,64}$/.test(v) ? v : null);

  function audioFor(d) {
    const id = String(d.id || '');
    const url = audioUrl(d.audio);
    const m = shown && shown.id === id ? shown : waiting.find((w) => w.id === id);
    if (!m || m.played) return;
    m.speak = false;
    if (url) m.audio = url;
    if (m === shown) playWhenReady();
  }

  // ------------------------------------------------------------ banner --

  const GLYPHS = {
    dinner: '<path d="M4 3v6a2.5 2.5 0 0 0 5 0V3M6.5 3v18"/><path d="M19.5 14.5V3c-2.8 1.2-4 3.9-4 7v4.5zm0 0V21"/>',
    pray: '<path d="M12 3.5c-3 2-5 4-5 7h10c0-3-2-5-5-7z"/><path d="M5 20.5v-8h14v8"/><path d="M10 20.5v-4a2 2 0 0 1 4 0v4"/><path d="M3 20.5h18"/>',
    downstairs: '<path d="M3 20.5h5v-4.5h4.5v-4.5H17V7h4"/><path d="M8.5 3v7M5.8 7.5l2.7 2.7 2.7-2.7"/>',
    goodnight: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/><path d="M17 3.5v3M15.5 5h3"/>',
    tvoff: '<rect x="3" y="4.5" width="18" height="12.5" rx="2.5"/><path d="M8 20.5h8"/><path d="M12 7.8v3.4"/><path d="M9.6 9.1a3.3 3.3 0 1 0 4.8 0"/>',
    text: '<path d="M20.5 11.5a8 8 0 0 1-11.7 7.1L4 20l1.4-4.6A8 8 0 1 1 20.5 11.5z"/>',
    voice: '<rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v4M8.5 21.5h7"/>',
  };

  const STYLE = `
:host { all: initial; }
.card { position: fixed; left: 28px; right: 28px; bottom: 22px; box-sizing: border-box; display: flex; align-items: center; gap: 26px;
  padding: 20px 34px 20px 20px; border-radius: 26px; background: #0e1530; color: #f7f4ec; font-family: ${FONT};
  box-shadow: inset 0 0 0 2px #1f2a4d; cursor: pointer; user-select: none; -webkit-user-select: none;
  animation: nn-in .28s cubic-bezier(.2, .8, .2, 1) both; }
.card.out { animation: nn-out .22s ease both; }
.card::before { content: ''; position: absolute; left: 0; top: 22px; bottom: 22px; width: 6px; border-radius: 0 4px 4px 0; background: #f2b33d; }
.badge { flex: none; width: 88px; height: 88px; border-radius: 24px; background: #f2b33d; color: #1c1405; display: grid; place-items: center; margin-left: 10px; }
.badge svg { width: 52px; height: 52px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.meta { font-size: 19px; line-height: 1.2; color: #b9c0d6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.meta b { color: #f2b33d; font-weight: 600; }
.text { font-weight: 600; line-height: 1.12; letter-spacing: -.005em; overflow-wrap: anywhere; white-space: pre-line; }
.more { flex: none; align-self: flex-start; height: 36px; min-width: 36px; padding: 0 14px; border-radius: 18px; background: #26304f;
  color: #f2f4fa; font-size: 18px; font-weight: 600; display: grid; place-items: center; }
.more[hidden] { display: none; }
.card.voice { left: auto; max-width: min(640px, calc(100% - 56px)); padding: 14px 28px 14px 14px; gap: 18px; border-radius: 22px; }
.card.voice::before { top: 16px; bottom: 16px; }
.card.voice .badge { width: 60px; height: 60px; border-radius: 18px; margin-left: 8px; }
.card.voice .badge svg { width: 36px; height: 36px; }
.card.voice .meta { font-size: 16px; }
.card.playing .badge { animation: nn-talk 1.1s ease-in-out infinite; }
@keyframes nn-talk { 50% { box-shadow: 0 0 0 8px rgba(242, 179, 61, .22); } }
@keyframes nn-in { from { transform: translateY(28px); opacity: 0; } }
@keyframes nn-out { to { transform: translateY(28px); opacity: 0; } }
`;

  const waiting = [];
  let host = null;
  let card = null;
  let hideTimer = null;
  let shown = null; // the message on screen now
  let dueAt = 0; // when it goes, unless its voice is still to come or playing

  const pad = (n) => String(n).padStart(2, '0');
  const clock = (at) => {
    const d = new Date(at);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  function enqueue(msg) {
    const kind = msg.kind === 'voice' ? 'voice' : 'text';
    const audio = audioUrl(msg.audio);
    if (kind === 'voice' && !audio) return;
    const at = Number(msg.at) || Date.now();
    if (Date.now() - at > STALE_MS) return;
    const from = typeof msg.from === 'string' ? msg.from.slice(0, 24) : '';
    const text = kind === 'voice' ? (from ? `${VOICE_TEXT} od ${from}` : VOICE_TEXT) : typeof msg.text === 'string' ? msg.text.slice(0, 220) : '';
    if (!text) return;
    // The same words again (a double tap, or sent while the TV was away): once
    // is enough. Voice notes all read the same, so they never count as repeats.
    const same = (m) => m && kind === 'text' && m.kind === 'text' && m.text === text && m.from === from;
    if (same(shown) || waiting.some(same)) return;
    waiting.push({
      id: typeof msg.id === 'string' ? msg.id : '',
      kind,
      text,
      preset: kind === 'voice' ? 'voice' : typeof msg.preset === 'string' && GLYPHS[msg.preset] ? msg.preset : 'text',
      from,
      at,
      audio,
      speak: !audio && msg.speak === true,
      played: false,
      queuedAt: Date.now(),
    });
    while (waiting.length > MAX_WAITING) waiting.shift();
    if (!card) {
      if (!holdTimer) showNext(true);
      return;
    }
    paintMore();
    // Others are waiting: let this one go sooner.
    dueAt = Math.min(dueAt, Date.now() + NEXT_MS);
    schedule();
  }

  /** The ezan, a recited ayah, the Qur'an or the tesbihat is on: no voice over it. */
  function busyAudio() {
    try {
      const on = (o, fn) => !!(o && typeof o[fn] === 'function' && o[fn]());
      return on(window.NNAdhan, 'isPlaying') || on(window.NNReminder, 'isOpen') || on(window.NNQuranTV, 'isOpen') || on(window.NNTesbihat, 'isOpen');
    } catch {
      return false;
    }
  }

  let holdTimer = null;
  function showNext(fresh = false) {
    clearTimeout(holdTimer);
    holdTimer = null;
    // A voice note waits (out of sight) while the ezan or the Qur'an plays;
    // written messages behind it go first.
    const busy = waiting.length ? busyAudio() : false;
    const held = (m) => busy && m.kind === 'voice' && Date.now() - m.queuedAt < HOLD_MAX_MS;
    const i = waiting.findIndex((m) => !held(m));
    const msg = i >= 0 ? waiting.splice(i, 1)[0] : null;
    shown = msg || null;
    stopVoice();
    if (!msg) {
      if (host) host.remove();
      host = null;
      if (waiting.length) holdTimer = setTimeout(() => !card && showNext(true), 1000);
      return;
    }
    // Waited too long (a long sura): just the note that it came.
    if (busy && msg.audio) msg.played = true;
    if (!host || !host.isConnected) {
      host = document.createElement('div');
      host.setAttribute('data-nn-phone', '');
      host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483646;';
      host.attachShadow({ mode: 'open' }).innerHTML = `<style>${STYLE}</style>`;
      // On <html>, not <body>: the open catalog hides everything else in body.
      document.documentElement.appendChild(host);
    }
    const root = host.shadowRoot;
    card = document.createElement('div');
    card.className = msg.kind === 'voice' ? 'card voice' : 'card';
    card.setAttribute('role', 'status');
    card.setAttribute('aria-live', 'polite');
    const badge = document.createElement('div');
    badge.className = 'badge';
    badge.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${GLYPHS[msg.preset]}</svg>`;
    const body = document.createElement('div');
    body.className = 'body';
    const meta = document.createElement('div');
    meta.className = 'meta';
    if (msg.kind === 'voice') {
      meta.textContent = `S telefona · ${clock(msg.at)}`;
    } else if (msg.from) {
      const b = document.createElement('b');
      b.textContent = msg.from;
      meta.append('Od: ', b, ` · ${clock(msg.at)}`);
    } else {
      meta.textContent = `S telefona · ${clock(msg.at)}`;
    }
    const text = document.createElement('div');
    text.className = 'text';
    text.dir = 'auto';
    text.textContent = msg.text; // text, never HTML
    body.append(meta, text);
    const more = document.createElement('div');
    more.className = 'more';
    card.append(badge, body, more);
    root.appendChild(card);
    paintMore();
    fit(card, text, msg.kind === 'voice' ? 0.6 : 1);
    const mine = card;
    card.addEventListener('pointerup', () => dismiss(mine));
    const now = Date.now();
    dueAt = now + (waiting.length ? NEXT_MS : SHOW_MS);
    // A voice note from the phone plays at once, with no chime before it
    // (the family asked for "just my voice"). A text message gets the
    // chime, then its spoken version; a queued one follows just after.
    const voiceNote = msg.kind === 'voice';
    msg.voiceAt = now + (voiceNote ? 0 : fresh ? CHIME_MS : 350);
    msg.expectUntil = msg.speak ? now + SPEAK_WAIT_MS : 0;
    // One chime for a new text message, not one for every queued one behind
    // it, and none over the ezan or the Qur'an.
    if (fresh && !voiceNote && !busyAudio()) chime();
    playWhenReady();
  }

  /** When the card on screen goes: never while its voice is due or playing. */
  function schedule() {
    clearTimeout(hideTimer);
    hideTimer = null;
    if (!card || !shown) return;
    const m = shown;
    const mine = card;
    if (playing || (m.audio && !m.played)) return; // the end of the audio decides
    const now = Date.now();
    if (m.speak && now < m.expectUntil) {
      hideTimer = setTimeout(() => {
        if (shown === m) m.speak = false; // it didn't come: just the text
        schedule();
      }, m.expectUntil - now);
      return;
    }
    hideTimer = setTimeout(() => dismiss(mine), Math.max(0, dueAt - now));
  }

  function paintMore() {
    if (!card) return;
    const more = card.querySelector('.more');
    more.textContent = waiting.length ? `+${waiting.length}` : '';
    more.hidden = !waiting.length;
  }

  /** Big text, smaller only as far as needed to stay under 30% of the screen. */
  function fit(box, text, scale = 1) {
    const limit = window.innerHeight * 0.3 - 22;
    let size = Math.round(scale * Math.max(30, Math.min(60, Math.round(window.innerHeight * 0.09))));
    text.style.fontSize = `${size}px`;
    while (size > 18 && box.offsetHeight > limit) {
      size -= 2;
      text.style.fontSize = `${size}px`;
    }
    if (box.offsetHeight > limit) {
      box.style.maxHeight = `${Math.floor(limit)}px`;
      box.style.overflow = 'hidden';
    }
  }

  function dismiss(which) {
    if (!which || which !== card) return;
    clearTimeout(hideTimer);
    stopVoice();
    card = null;
    shown = null;
    which.classList.add('out');
    setTimeout(() => {
      which.remove();
      // A message that came in while this one slid out is already up.
      if (!card) showNext();
    }, 240);
  }

  // ------------------------------------------------------------- voice --

  let player = null; // one <audio>, made when first needed, emptied after each clip
  let playing = false;
  let playTimer = null;
  let stopPlaying = null;

  function playWhenReady() {
    clearTimeout(playTimer);
    const m = shown;
    if (m && m.audio && !m.played && !playing) {
      playTimer = setTimeout(() => play(m), Math.max(0, m.voiceAt - Date.now()));
    }
    schedule();
  }

  function play(m) {
    if (m !== shown || !card || m.played) return;
    if (busyAudio()) {
      // The ezan or the Qur'an began after this came up: a voice note waits,
      // a spoken message stays text.
      if (m.kind === 'voice' && Date.now() - m.queuedAt < HOLD_MAX_MS) {
        playTimer = setTimeout(() => play(m), 1000);
        return;
      }
      m.played = true;
      schedule();
      return;
    }
    m.played = true;
    let a;
    try {
      if (!player) {
        player = new Audio();
        player.preload = 'auto';
      }
      a = player;
    } catch {
      schedule();
      return;
    }
    let over = false;
    let guard = null;
    let watch = null;
    const mine = card;
    const end = (heardIt) => {
      if (over) return;
      over = true;
      clearTimeout(guard);
      clearInterval(watch);
      mine.classList.remove('playing');
      a.onended = null;
      a.onerror = null;
      stopPlaying = null;
      playing = false;
      try {
        a.pause();
        a.removeAttribute('src');
        a.load();
      } catch {
        /* emptied enough */
      }
      if (m !== shown) return;
      // Heard: it clears a few seconds later. Not heard: the text keeps its usual time.
      if (heardIt) dueAt = Date.now() + (waiting.length ? AFTER_VOICE_NEXT_MS : AFTER_VOICE_MS);
      schedule();
    };
    guard = setTimeout(() => end(true), VOICE_MAX_MS);
    stopPlaying = () => end(false);
    a.onended = () => end(true);
    a.onerror = () => end(false);
    playing = true;
    mine.classList.add('playing');
    // The ezan (or the Qur'an) starts: it goes first, this stops.
    watch = setInterval(() => busyAudio() && end(false), 1000);
    clearTimeout(hideTimer);
    try {
      a.volume = level(VOICE_LEVEL);
      a.src = m.audio;
      const p = a.play();
      if (p && typeof p.catch === 'function') p.catch(() => end(false));
    } catch {
      end(false);
    }
  }

  function stopVoice() {
    clearTimeout(playTimer);
    if (stopPlaying) stopPlaying();
  }

  // A clear two-note notification (D5 then A5), made here: no sound files.
  // Follows the family's Jačina zvuka, with a quick soft start so it never
  // clicks.
  let audio = null;
  let sleepTimer = null;
  function chime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audio) audio = new AC();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      const t0 = audio.currentTime + 0.05;
      const scale = level(CHIME_LEVEL);
      // A friendly rising ding-ding (D5 then A5), like a message arriving.
      for (const [freq, delay] of [[587.33, 0], [880, 0.22]]) {
        for (const [mult, vol, dur] of [[1, 0.5, 1.3], [2.01, 0.1, 0.6], [3, 0.04, 0.35]]) {
          const osc = audio.createOscillator();
          const gain = audio.createGain();
          const t = t0 + delay;
          osc.type = 'sine';
          osc.frequency.value = freq * mult;
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.exponentialRampToValueAtTime(vol * scale, t + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          osc.connect(gain);
          gain.connect(audio.destination);
          osc.onended = () => gain.disconnect();
          osc.start(t);
          osc.stop(t + dur + 0.05);
        }
      }
      // Let the audio thread sleep again once it has rung.
      clearTimeout(sleepTimer);
      sleepTimer = setTimeout(() => audio && audio.suspend().catch(() => {}), 3000);
    } catch {
      /* no sound, the banner still shows */
    }
  }

  connect();
})();

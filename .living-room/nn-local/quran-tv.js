/*
 * Kur'an na TV-u: a sura (or a well-known passage) recited on the TV, ayah by
 * ayah, the Arabic large and Korkut's Bosnian under it. Started from the phone
 * (or the screen), stopped from either.
 *
 *   window.NNQuranTV.play({ surah: 1-114 | null, from?: ayah, sound })
 *       surah null: a short sura or passage chosen at random.
 *       sound false: no recitation, the ayat move on after a reading time.
 *   window.NNQuranTV.stop()      leaves nothing behind, never throws
 *   window.NNQuranTV.isOpen()
 *   window.NNQuranTV.SURAS       [{ n, name, ayat }] x 114, Bosnian names
 *
 * Each ayah stays up while al-Husary recites it and brightens once his voice
 * starts; the next ayah comes when its recording ends. A sura that doesn't
 * start at ayah 1 of Et-Tevba or El-Fatiha begins with the bismillah. It ends
 * by itself after the last ayah (it never goes on to the next sura) and hides
 * 8 s later. Only "Zaustavi" stops it; "Pauza" pauses it; any other tap does
 * nothing. Paused for 3 minutes, it closes; it never runs past 45 minutes.
 * Opening and closing send "nn-quran" on window ({ detail: { open, reason,
 * surah } }).
 *
 * Text: nn-local/media/quran/NNN.json, one file per sura, read first; if one
 * can't be read, api.alquran.cloud. Those files are api.alquran.cloud's
 * editions quran-simple and quran-uthmani (Tanzil Quran Text, tanzil.net,
 * CC BY 3.0, unchanged) and bs.korkut (Besim Korkut's translation), fetched
 * one sura at a time. What is shown is quran-simple: the Pi's Arabic face,
 * DejaVu Sans, has every letter and haraka of it, while the Uthmani script
 * needs glyphs DejaVu lacks (alef wasla U+0671, the small high and low
 * letters U+06DF-06ED); the Uthmani text is kept in the files for a face that
 * has them. The small pause signs (U+06D6-06DC), the hizb and sajdah signs
 * are not in DejaVu either and are left out of the display, as in
 * apps/quran.js.
 *
 * Sura names: the list of the Islamska zajednica u BiH, islam.ba/kuran,
 * checked against the headings of Korkut's printed translation (they differ
 * only in transcription: El-Bekara / El-Bekare, Ja-Sin / Jā Sīn).
 *
 * Recitation: Mahmud Halil el-Husari, murattal, one file per ayah,
 * everyayah.com/data/Husary_128kbps/SSSAAA.mp3; the bismillah is 001001.
 * games.js plays the Pi's own copy when media/ has one. A file that fails
 * (429, offline, refused autoplay, a stall) is never asked for again in this
 * run or for 10 minutes: the ayat go on silently after a reading time, with a
 * note. Never TTS, never music.
 */
(() => {
  'use strict';

  if (window.NNQuranTV) return;

  const SCRIPT =
    (document.currentScript && document.currentScript.src) ||
    (Array.from(document.scripts).find((s) => /quran-tv\.js(\?|$)/.test(s.src)) || {}).src ||
    location.href;
  const LOCAL = new URL('media/quran/', new URL('.', SCRIPT)).href;
  const API = 'https://api.alquran.cloud/v1/surah/';
  const AUDIO = 'https://everyayah.com/data/Husary_128kbps/';
  const pad3 = (n) => String(n).padStart(3, '0');
  const fileOf = (s, a) => `${AUDIO}${pad3(s)}${pad3(a)}.mp3`;

  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';
  const AR_FONT = '"DejaVu Sans", "FreeSerif", sans-serif';
  const Z = 2147483640; // over the catalog (2147483000), under phone messages (2147483646)

  const MAX_MS = 45 * 60_000; // never longer than this
  const END_MS = 8_000; // after the last ayah, then hide
  const PAUSE_MS = 3 * 60_000; // paused this long: close
  const STALL_MS = 12_000; // a recording that hasn't started by now is given up
  const FETCH_MS = 12_000; // the text from the API
  const REFUSE_MS = 10 * 60_000; // a site that refused is left alone this long
  const VOLUME = { tiho: 0.45, srednje: 0.6, glasno: 0.8 };
  const CREDIT = 'Uči: Mahmud Halil el-Husari · Prijevod: Besim Korkut';

  // [n, name, ayat]: islam.ba/kuran (IZ BiH).
  const SURAS = [
    [1, "El-Fatiha", 7], [2, "El-Bekara", 286], [3, "Ali Imran", 200], [4, "En-Nisa", 176],
    [5, "El-Maida", 120], [6, "El-Anam", 165], [7, "El-Araf", 206], [8, "El-Enfal", 75], [9, "Et-Tevba", 129],
    [10, "Junus", 109], [11, "Hud", 123], [12, "Jusuf", 111], [13, "Er-Rad", 43], [14, "Ibrahim", 52],
    [15, "El-Hidžr", 99], [16, "En-Nahl", 128], [17, "El-Isra", 111], [18, "El-Kehf", 110],
    [19, "Merjem", 98], [20, "Ta-Ha", 135], [21, "El-Enbija", 112], [22, "El-Hadždž", 78],
    [23, "El-Muminun", 118], [24, "En-Nur", 64], [25, "El-Furkan", 77], [26, "Eš-Šuara", 227],
    [27, "En-Neml", 93], [28, "El-Kasas", 88], [29, "El-Ankebut", 69], [30, "Er-Rum", 60], [31, "Lukman", 34],
    [32, "Es-Sedžda", 30], [33, "El-Ahzab", 73], [34, "Saba", 54], [35, "Fatir", 45], [36, "Ja-Sin", 83],
    [37, "Es-Saffat", 182], [38, "Sad", 88], [39, "Ez-Zumar", 75], [40, "El-Mumin", 85], [41, "Fussilat", 54],
    [42, "Eš-Šura", 53], [43, "Ez-Zuhruf", 89], [44, "Ed-Duhan", 59], [45, "El-Džasija", 37],
    [46, "El-Ahkaf", 35], [47, "Muhammed", 38], [48, "El-Feth", 29], [49, "El-Hudžurat", 18], [50, "Kaf", 45],
    [51, "Ed-Darijat", 60], [52, "Et-Tur", 49], [53, "En-Nedžm", 62], [54, "El-Kamer", 55],
    [55, "Er-Rahman", 78], [56, "El-Vakia", 96], [57, "El-Hadid", 29], [58, "El-Mudžadela", 22],
    [59, "El-Hašr", 24], [60, "El-Mumtahina", 13], [61, "Es-Saff", 14], [62, "El-Džumua", 11],
    [63, "El-Munafikun", 11], [64, "Et-Tegabun", 18], [65, "Et-Talak", 12], [66, "Et-Tahrim", 12],
    [67, "El-Mulk", 30], [68, "El-Kalem", 52], [69, "El-Hakka", 52], [70, "El-Mearidž", 44], [71, "Nuh", 28],
    [72, "El-Džinn", 28], [73, "El-Muzemmil", 20], [74, "El-Muddessir", 56], [75, "El-Kijama", 40],
    [76, "El-Insan", 31], [77, "El-Mursalat", 50], [78, "En-Naba", 40], [79, "En-Naziat", 46],
    [80, "Abasa", 42], [81, "Et-Takvir", 29], [82, "El-Infitar", 19], [83, "El-Mutaffifun", 36],
    [84, "El-Inšikak", 25], [85, "El-Burudž", 22], [86, "Et-Tarik", 17], [87, "El-'Ala", 19],
    [88, "El-Gašija", 26], [89, "El-Fedžr", 30], [90, "El-Beled", 20], [91, "Eš-Šems", 15],
    [92, "El-Lejl", 21], [93, "Ed-Duha", 11], [94, "El-Inširah", 8], [95, "Et-Tin", 8], [96, "El-Alek", 19],
    [97, "El-Kadr", 5], [98, "El-Bejjina", 8], [99, "Ez-Zilzal", 8], [100, "El-Adijat", 11],
    [101, "El-Karia", 11], [102, "Et-Tekasur", 8], [103, "El-Asr", 3], [104, "El-Humaza", 9],
    [105, "El-Fil", 5], [106, "Kurejš", 4], [107, "El-Maun", 7], [108, "El-Kevser", 3],
    [109, "El-Kafirun", 6], [110, "En-Nasr", 3], [111, "El-Leheb", 5], [112, "El-Ihlas", 4],
    [113, "El-Felek", 5], [114, "En-Nas", 6],
  ].map(([n, name, ayat]) => Object.freeze({ n, name, ayat }));

  // Picked at random: a short sura or a passage the family knows, a few
  // minutes long. [sura, from, to] in order.
  const PASSAGES = [
    [[1, 1, 7]], // El-Fatiha
    [[2, 255, 255], [2, 285, 286]], // Ajetul-kursi and the end of El-Bekara
    [[36, 1, 12]], // the beginning of Ja-Sin
    [[55, 1, 78]], // Er-Rahman
    [[59, 22, 24]], // the end of El-Hašr
    [[67, 1, 30]], // El-Mulk
    [[78, 1, 40]], // En-Naba
    [[87, 1, 19]], // El-'Ala
    [[88, 1, 26]], // El-Gašija
    [[89, 1, 30]], // El-Fedžr
    [[91, 1, 15], [92, 1, 21]], // Eš-Šems, El-Lejl
    [[93, 1, 11], [94, 1, 8]], // Ed-Duha, El-Inširah
    [[95, 1, 8], [96, 1, 19]], // Et-Tin, El-Alek
    [[97, 1, 5], [98, 1, 8]], // El-Kadr, El-Bejjina
    [[99, 1, 8], [100, 1, 11], [101, 1, 11]], // Ez-Zilzal, El-Adijat, El-Karia
    [[102, 1, 8], [103, 1, 3], [104, 1, 9]], // Et-Tekasur, El-Asr, El-Humaza
    [[105, 1, 5], [106, 1, 4], [107, 1, 7], [108, 1, 3]], // El-Fil .. El-Kevser
    [[109, 1, 6], [110, 1, 3], [111, 1, 5]], // El-Kafirun, En-Nasr, El-Leheb
    [[112, 1, 4], [113, 1, 5], [114, 1, 6]], // El-Ihlas, El-Felek, En-Nas
  ];
  let lastPassage = -1;

  // The bismillah as Tanzil writes it (1:1) and Korkut's 1:1.
  const BISM_AR = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';
  const BISM_BS = 'U ime Allaha, Milostivog, Samilosnog!';
  const BISM_PLAIN = ['بسم', 'الله', 'الرحمن', 'الرحيم'];
  const HARAKAT = /[ً-ْٰ]/g;
  const UNSHOWN = /[ۖ-ۜ۞۩﻿]/g;
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const arNum = (n) => String(n).replace(/\d/g, (d) => AR_DIGITS[d]);
  const clean = (s) => String(s).replace(UNSHOWN, '').replace(/\s+/g, ' ').trim();
  /** Ayah 1 as Tanzil gives it, without the bismillah in front. */
  const withoutBismillah = (s) => {
    const words = clean(s).split(' ');
    const head = words.slice(0, 4).map((w) => w.replace(HARAKAT, ''));
    return head.join(' ') === BISM_PLAIN.join(' ') && words.length > 4 ? words.slice(4).join(' ') : clean(s);
  };
  const words = (s) => (s ? s.split(/\s+/).length : 0);
  /** How long an ayah stays up when nobody recites it. */
  const readMs = (it) => Math.max(4000, Math.min(40_000, 2000 + Math.max(words(it.ar) * 650, words(it.bs) * 330)));

  // Sites that refused lately (host -> until), shared by every run.
  const refusedUntil = new Map();
  const hostOf = (url) => {
    try {
      return new URL(url).host;
    } catch {
      return '';
    }
  };
  const refused = (url) => Date.now() < (refusedUntil.get(hostOf(url)) || 0);
  const refuse = (url) => {
    const h = hostOf(url);
    if (h) refusedUntil.set(h, Date.now() + REFUSE_MS);
  };

  // The last suras read (n -> { ar, bs }), so a sura from the API isn't asked twice.
  const texts = new Map();

  function volume() {
    try {
      const s = JSON.parse(localStorage.getItem('nn-settings') || 'null');
      return VOLUME[s && s.volume] || VOLUME.tiho;
    } catch {
      return VOLUME.tiho;
    }
  }

  // ------------------------------------------------------------- style --

  const ICON_STOP =
    '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>';
  const ICON_PAUSE =
    '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>';
  const ICON_PLAY =
    '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/></svg>';

  const STYLE = `
:host { all: initial; }
.nq { position: fixed; inset: 0; background: #12332e; color: #fbf3e2; font: 400 20px/1.3 ${FONT};
  user-select: none; -webkit-user-select: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
  overflow: hidden; contain: strict; }
.nq * { box-sizing: border-box; }
.stage { position: absolute; left: 50%; top: 50%; width: 1024px; height: 600px; margin: -300px 0 0 -512px; transform-origin: 50% 50%; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; outline: none;
  -webkit-tap-highlight-color: transparent; }
[hidden] { display: none !important; }

.head { position: absolute; left: 40px; right: 40px; top: 20px; height: 40px; line-height: 40px; text-align: center;
  font-size: 22px; color: rgba(251,243,226,.62); white-space: pre; overflow: hidden; }
.head b { font-weight: 600; color: rgba(251,243,226,.92); }

.body { position: absolute; left: 40px; right: 40px; top: 70px; height: 414px; overflow: hidden; }
.col { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.col.tall { justify-content: flex-start; }
.flow { width: 100%; display: flex; flex-direction: column; align-items: center; transform: translateY(0); }
.ar { font-family: ${AR_FONT}; direction: rtl; unicode-bidi: isolate; font-size: 60px; line-height: 1.8; max-width: 100%;
  opacity: .5; transition: opacity .5s ease-out; }
.an { display: inline-block; font-size: .44em; line-height: 1; min-width: 1.9em; padding: .34em .32em .3em; margin: 0 .3em;
  border: 2px solid rgba(251,243,226,.3); border-radius: 999px; vertical-align: .4em; color: rgba(251,243,226,.62);
  transition: border-color .5s ease-out, color .5s ease-out; }
.bs { font-size: 26px; line-height: 1.4; margin-top: 14px; color: rgba(251,243,226,.62); max-width: 900px; transition: color .5s ease-out; }
.live .ar { opacity: 1; }
.live .an { border-color: #f2b33d; color: #f2b33d; }
.live .bs { color: rgba(251,243,226,.84); }
.big { font-size: 60px; font-weight: 600; letter-spacing: -.015em; color: #f2b33d; }
.sub { font-size: 24px; margin-top: 14px; color: rgba(251,243,226,.7); }
.fresh { animation: nq-in .3s ease-out both; }
@keyframes nq-in { from { opacity: 0; } }

.bar { position: absolute; left: 40px; right: 40px; top: 496px; height: 4px; border-radius: 2px; background: rgba(251,243,226,.1); overflow: hidden; }
.bar i { position: absolute; inset: 0; background: rgba(242,179,61,.75); transform-origin: 0 50%; transform: scaleX(0); }

.foot { position: absolute; left: 40px; right: 40px; bottom: 22px; height: 74px; display: flex; align-items: center; justify-content: space-between; gap: 24px; }
.btn { height: 74px; border-radius: 37px; display: inline-flex; align-items: center; justify-content: center; gap: 12px; font-weight: 600; white-space: nowrap; }
.pause { width: 210px; font-size: 26px; border: 2px solid rgba(251,243,226,.34); color: #fbf3e2; }
.pause:active { background: rgba(251,243,226,.08); }
.stop { width: 250px; font-size: 28px; background: #f2b33d; color: #3b2a08; }
.stop:active { background: #dc9f2c; }
.note { flex: 1; min-width: 0; text-align: center; font-size: 15px; line-height: 1.35; color: rgba(251,243,226,.5); }
`;

  // -------------------------------------------------------------- a run --

  let run = null;

  function emit(open, reason, surah) {
    try {
      window.dispatchEvent(new CustomEvent('nn-quran', { detail: { open, reason, surah } }));
    } catch {
      /* nobody listening */
    }
  }

  /** What to recite: [[sura, from, to], ...]. */
  function planOf(opts) {
    const n = Number(opts.surah);
    if (Number.isInteger(n) && n >= 1 && n <= 114) {
      const ayat = SURAS[n - 1].ayat;
      const f = Number(opts.from);
      const from = Number.isInteger(f) ? Math.max(1, Math.min(ayat, f)) : 1;
      return [[n, from, ayat]];
    }
    let k = Math.floor(Math.random() * PASSAGES.length);
    if (k === lastPassage) k = (k + 1 + Math.floor(Math.random() * (PASSAGES.length - 1))) % PASSAGES.length;
    lastPassage = k;
    return PASSAGES[k];
  }

  function play(opts = {}) {
    if (run) stop('replace');
    try {
      begin(opts || {});
      return true;
    } catch {
      stop('error');
      return false;
    }
  }

  function begin(opts) {
    // Test only: _speed runs the clock faster.
    const speed = Math.max(1, Math.min(60, Number(opts._speed) || 1));
    const plan = planOf(opts);
    const ac = new AbortController();
    const sig = { signal: ac.signal };
    const r = {
      ac,
      speed,
      plan,
      surah: plan[0][0],
      timers: new Set(),
      silent: opts.sound !== true,
      items: [],
      i: -1,
      paused: false,
      done: false,
      tick: 0, // the reading timer of a silent ayah
      tickLeft: 0,
      tickAt: 0,
      idle: 0,
      reciter: null,
      host: null,
    };
    run = r;

    // --------------------------------------------------------- timers --
    const later = (fn, ms) => {
      const id = setTimeout(() => {
        r.timers.delete(id);
        if (run !== r) return;
        try {
          fn();
        } catch {
          stop('error');
        }
      }, ms / speed);
      r.timers.add(id);
      return id;
    };
    const cancel = (id) => {
      if (!id) return;
      clearTimeout(id);
      r.timers.delete(id);
    };

    // ------------------------------------------------------------ DOM --
    const host = document.createElement('div');
    host.setAttribute('data-nn-quran', '');
    host.style.cssText = `position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:${Z};`;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${STYLE}</style>
<div class="nq" role="dialog" aria-label="Kur'an">
  <div class="stage">
    <div class="head"></div>
    <div class="body"></div>
    <div class="bar"><i></i></div>
    <div class="foot">
      <button class="btn pause" data-act="pause" hidden></button>
      <div class="note"></div>
      <button class="btn stop" data-act="stop">${ICON_STOP}<span>Zaustavi</span></button>
    </div>
  </div>
</div>`;
    r.host = host;
    const $ = (sel) => shadow.querySelector(sel);
    const root = $('.nq');
    const stage = $('.stage');
    const head = $('.head');
    const body = $('.body');
    const barFill = $('.bar i');
    const note = $('.note');
    const pauseBtn = $('.pause');
    let col = null;
    let flow = null;
    let overflow = 0;

    const fitStage = () => {
      const k = Math.min(window.innerWidth / 1024, window.innerHeight / 600) || 1;
      stage.style.transform = Math.abs(k - 1) < 0.01 ? '' : `scale(${k})`;
    };
    fitStage();
    window.addEventListener('resize', fitStage, sig);

    // Taps stay here, and only the two buttons do anything.
    const swallow = (e) => e.stopPropagation();
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'mousedown', 'mouseup', 'wheel', 'dblclick']) {
      root.addEventListener(type, swallow, sig);
    }
    root.addEventListener('contextmenu', (e) => {
      e.stopPropagation();
      e.preventDefault();
    }, sig);
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      if (run !== r) return;
      const el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      const act = el ? el.getAttribute('data-act') : '';
      if (act === 'stop') stop('stop');
      else if (act === 'pause') togglePause();
    }, sig);

    const setNote = (t) => {
      note.textContent = t;
    };
    const paintPause = () => {
      pauseBtn.innerHTML = r.paused ? `${ICON_PLAY}<span>Nastavi</span>` : `${ICON_PAUSE}<span>Pauza</span>`;
    };
    paintPause();

    function setHead(it) {
      head.textContent = '';
      const s = SURAS[it.s - 1];
      const b = document.createElement('b');
      b.textContent = s.name;
      head.appendChild(b);
      if (it.a > 0) head.appendChild(document.createTextNode(` · ${it.a}/${s.ayat}`));
    }

    // The progress line and, for an ayah too long for the screen, the text
    // itself move from `from` (0-1) to the end over `ms` real milliseconds.
    function sweep(from, ms) {
      const t = `transform ${Math.max(0, Math.round(ms))}ms linear`;
      barFill.style.transition = 'none';
      barFill.style.transform = `scaleX(${from.toFixed(3)})`;
      if (flow && overflow > 0) {
        flow.style.transition = 'none';
        flow.style.transform = `translateY(${(-overflow * from).toFixed(1)}px)`;
      }
      void barFill.offsetWidth;
      barFill.style.transition = t;
      barFill.style.transform = 'scaleX(1)';
      if (flow && overflow > 0) {
        flow.style.transition = t;
        flow.style.transform = `translateY(${-overflow}px)`;
      }
    }
    /** Holds the line (and the text) where they are. */
    function freeze() {
      const hold = (el) => {
        if (!el) return;
        const m = getComputedStyle(el).transform;
        el.style.transition = 'none';
        el.style.transform = m && m !== 'none' ? m : '';
      };
      hold(barFill);
      if (overflow > 0) hold(flow);
    }
    function barAt(v) {
      barFill.style.transition = 'none';
      barFill.style.transform = `scaleX(${v})`;
    }

    function showLoading(name) {
      body.textContent = '';
      col = document.createElement('div');
      col.className = 'col fresh';
      const b = document.createElement('div');
      b.className = 'big';
      b.textContent = name;
      const s = document.createElement('div');
      s.className = 'sub';
      s.textContent = 'Učitavam…';
      col.append(b, s);
      body.appendChild(col);
    }

    function showItem(it) {
      body.textContent = '';
      col = document.createElement('div');
      col.className = 'col fresh';
      flow = document.createElement('div');
      flow.className = 'flow';
      const ar = document.createElement('div');
      ar.className = 'ar';
      ar.lang = 'ar';
      ar.textContent = it.ar;
      if (it.a > 0) {
        const an = document.createElement('span');
        an.className = 'an';
        an.textContent = arNum(it.a);
        ar.appendChild(document.createTextNode(' '));
        ar.appendChild(an);
      }
      const bs = document.createElement('div');
      bs.className = 'bs';
      bs.textContent = it.bs;
      flow.append(ar, bs);
      col.appendChild(flow);
      body.appendChild(col);
      // Smaller until it fits (a few layouts, no more); what still doesn't
      // fit moves up as the ayah goes on.
      const base = [60, 26];
      for (let k = 0.9, n = 0; n < 6 && flow.scrollHeight > col.clientHeight + 1; k *= 0.9, n++) {
        ar.style.fontSize = `${Math.round(base[0] * k)}px`;
        bs.style.fontSize = `${Math.max(18, Math.round(base[1] * k))}px`;
      }
      overflow = Math.max(0, flow.scrollHeight - col.clientHeight);
      if (overflow > 0) col.classList.add('tall');
      setHead(it);
      barAt(0);
    }
    const live = (on) => {
      if (col) col.classList.toggle('live', on);
    };

    // ------------------------------------------------------- the ayat --
    r.reciter = r.silent ? null : makeReciter(r, later, cancel, sig);

    function goSilent() {
      if (r.silent) return;
      r.silent = true;
      setNote('Učenje trenutno nije dostupno.');
    }

    function show(i) {
      cancel(r.tick);
      r.tick = 0;
      r.i = i;
      const it = r.items[i];
      if (!it) return finish();
      showItem(it);
      if (r.silent) return readOn(it, readMs(it));
      const next = r.items[i + 1];
      r.reciter.play(it.url, {
        onPlaying: (t, d) => {
          live(true);
          if (d > 0 && Number.isFinite(d)) sweep(Math.min(1, t / d), (d - t) * 1000);
          // Once this one is heard, the next starts loading (never both at once).
          if (next && run === r) r.reciter.prefetch(next.url);
        },
        onEnd: () => show(i + 1),
        onFail: () => {
          goSilent();
          if (!r.paused) readOn(it, readMs(it));
          else r.tickLeft = readMs(it);
        },
      });
    }
    /** A silent ayah: up for `ms`, then the next. */
    function readOn(it, ms) {
      live(true);
      cancel(r.tick);
      r.tickLeft = ms;
      r.tickAt = performance.now();
      r.tick = later(() => {
        r.tick = 0;
        show(r.i + 1);
      }, ms);
      const total = readMs(it);
      sweep(1 - ms / total, ms / speed);
    }

    function togglePause() {
      if (r.done || r.i < 0) return;
      r.paused = !r.paused;
      paintPause();
      const it = r.items[r.i];
      if (r.paused) {
        freeze();
        if (r.tick) {
          cancel(r.tick);
          r.tick = 0;
          r.tickLeft = Math.max(0, r.tickLeft - (performance.now() - r.tickAt) * speed);
        }
        if (r.reciter && !r.silent) r.reciter.pause();
        r.idle = later(() => stop('idle'), PAUSE_MS);
      } else {
        cancel(r.idle);
        r.idle = 0;
        if (r.silent || !r.reciter || !r.reciter.busy()) readOn(it, r.tickLeft || readMs(it));
        else r.reciter.resume();
      }
    }

    function finish() {
      if (r.done) return;
      r.done = true;
      r.i = r.items.length;
      cancel(r.idle);
      if (col) col.classList.remove('live');
      barAt(1);
      pauseBtn.hidden = true;
      setNote('Završeno.');
      later(() => stop('done'), END_MS);
    }

    // ---------------------------------------------------------- start --
    showLoading(SURAS[r.surah - 1].name);
    if (r.silent && opts.sound === true) setNote('Učenje trenutno nije dostupno.');

    r.debug = () => {
      const it = r.items[r.i];
      return {
        surah: it ? it.s : r.surah,
        ayah: it ? it.a : -1,
        i: r.i,
        n: r.items.length,
        plan: r.plan,
        silent: r.silent,
        paused: r.paused,
        done: r.done,
        live: !!(col && col.classList.contains('live')),
        overflow,
        head: head.textContent,
        note: note.textContent,
        audio: r.reciter ? r.reciter.state() : null,
        timers: r.timers.size,
      };
    };

    document.documentElement.appendChild(host);
    later(() => stop('limit'), MAX_MS);
    emit(true, '', r.surah);

    loadAll(r, later, cancel).then((ok) => {
      if (run !== r) return;
      if (!ok) {
        const s = document.createElement('div');
        s.className = 'sub';
        s.textContent = 'Tekst sure trenutno nije dostupan.';
        if (col) col.lastChild.replaceWith(s);
        later(() => stop('notext'), END_MS);
        return;
      }
      pauseBtn.hidden = false;
      if (!r.silent) {
        setNote(CREDIT);
      } else if (!note.textContent) setNote('Prijevod: Besim Korkut');
      show(0);
    });
  }

  /** The text of every sura in the plan, then the list of ayat. */
  async function loadAll(r, later, cancel) {
    const got = new Map();
    for (const [s] of r.plan) {
      if (got.has(s)) continue;
      const t = await loadText(s, r, later, cancel);
      if (run !== r) return false;
      if (t) got.set(s, t);
    }
    const items = [];
    for (const [s, from, to] of r.plan) {
      const t = got.get(s);
      if (!t) continue;
      if (from === 1 && s !== 1 && s !== 9) items.push({ s, a: 0, ar: BISM_AR, bs: BISM_BS, url: fileOf(1, 1) });
      for (let a = from; a <= to; a++) {
        const ar = a === 1 && s !== 1 ? withoutBismillah(t.ar[a - 1]) : clean(t.ar[a - 1]);
        items.push({ s, a, ar, bs: String(t.bs[a - 1]).trim(), url: fileOf(s, a) });
      }
    }
    r.items = items;
    return items.length > 0;
  }

  /** { ar, bs } for a sura: the Pi's copy, else the API, else null. */
  async function loadText(n, r, later, cancel) {
    const ayat = SURAS[n - 1].ayat;
    const good = (ar, bs) =>
      Array.isArray(ar) && Array.isArray(bs) && ar.length === ayat && bs.length === ayat && ar.every((x) => typeof x === 'string' && x) && bs.every((x) => typeof x === 'string')
        ? { ar, bs }
        : null;
    if (texts.has(n)) return texts.get(n);
    const ask = async (url, read) => {
      const ac = new AbortController();
      const off = () => ac.abort();
      r.ac.signal.addEventListener('abort', off);
      const t = later(off, FETCH_MS * r.speed);
      try {
        const res = await fetch(url, { signal: ac.signal });
        if (!res.ok) return { status: res.status, value: null };
        return { status: res.status, value: read(await res.json()) };
      } catch {
        return { status: 0, value: null };
      } finally {
        cancel(t);
        r.ac.signal.removeEventListener('abort', off);
      }
    };
    let res = await ask(`${LOCAL}${pad3(n)}.json`, (j) => (j && j.n === n ? good(j.ar, j.bs) : null));
    if (run !== r) return null;
    if (!res.value && !refused(API)) {
      res = await ask(`${API}${n}/editions/quran-simple,bs.korkut`, (j) => {
        const d = j && Array.isArray(j.data) ? j.data : [];
        const ed = (id) => d.find((e) => e && e.edition && e.edition.identifier === id);
        const ar = ed('quran-simple');
        const bs = ed('bs.korkut');
        return ar && bs && Array.isArray(ar.ayahs) && Array.isArray(bs.ayahs)
          ? good(ar.ayahs.map((x) => x && x.text), bs.ayahs.map((x) => x && x.text))
          : null;
      });
      if (!res.value && run === r) refuse(API); // a 429 or no network: not again for a while
    }
    if (res.value) {
      texts.set(n, res.value);
      if (texts.size > 4) texts.delete(texts.keys().next().value);
    }
    return res.value;
  }

  // ----------------------------------------------------------- reciter --
  // Two <audio> for the run: one plays an ayah while the other loads the
  // next. play() calls onPlaying(time, duration) each time the voice
  // (re)starts, onEnd when the file ends, onFail(why) if it can't be heard.
  function makeReciter(r, later, cancel, sig) {
    const slots = [0, 1].map(() => {
      const a = new Audio();
      a.preload = 'auto';
      return { a, url: '' };
    });
    let job = null; // { slot, h, started, guard }
    let active = null;

    const fail = (j, why) => {
      if (job !== j) return;
      job = null;
      cancel(j.guard);
      if (why !== 'blocked') refuse(j.slot.url);
      try {
        j.slot.a.pause();
      } catch {
        /* gone */
      }
      j.h.onFail(why);
    };
    /** Playing: the rest of the file and a little more, or it is stuck. */
    const arm = (j) => {
      cancel(j.guard);
      const a = j.slot.a;
      const left = Number.isFinite(a.duration) ? Math.max(0, a.duration - a.currentTime) : 60;
      j.guard = later(() => fail(j, 'stalled'), (left + 8) * 1000 * r.speed);
    };
    const waitStart = (j) => {
      cancel(j.guard);
      j.guard = later(() => {
        if (!j.started) fail(j, 'stalled');
      }, STALL_MS * r.speed);
    };
    const start = (j) => {
      const p = j.slot.a.play();
      if (p && p.catch) {
        p.catch((err) => {
          if (job !== j || r.paused) return;
          const name = err && err.name;
          if (name === 'AbortError') return;
          fail(j, name === 'NotAllowedError' ? 'blocked' : 'error');
        });
      }
    };

    for (const s of slots) {
      s.a.addEventListener('playing', () => {
        const j = job;
        if (!j || j.slot !== s) return;
        if (r.paused) {
          s.a.pause();
          return;
        }
        j.started = true;
        arm(j);
        j.h.onPlaying(s.a.currentTime, s.a.duration);
      }, sig);
      s.a.addEventListener('ended', () => {
        const j = job;
        if (!j || j.slot !== s) return;
        job = null;
        cancel(j.guard);
        j.h.onEnd();
      }, sig);
      s.a.addEventListener('error', () => {
        const j = job;
        if (j && j.slot === s) fail(j, 'error');
        else if (s.url) {
          refuse(s.url); // the next ayah couldn't load: its turn goes silent
          s.url = '';
        }
      }, sig);
    }

    return {
      play(url, h) {
        if (job) cancel(job.guard);
        job = null;
        for (const s of slots) if (!s.a.paused) s.a.pause();
        const j = { slot: null, h, started: false, guard: 0 };
        if (refused(url)) {
          job = j;
          j.slot = { a: slots[0].a, url };
          later(() => fail(j, 'refused'), 0);
          return;
        }
        let s = slots.find((x) => x.url === url && !x.a.error);
        if (s) {
          if (s.a.currentTime > 0) s.a.currentTime = 0;
        } else {
          s = slots.find((x) => x !== active) || slots[0];
          s.url = url;
          s.a.src = url;
        }
        active = s;
        s.a.volume = volume();
        j.slot = s;
        job = j;
        waitStart(j);
        if (!r.paused) start(j);
      },
      /** Starts loading the next ayah in the other <audio>. */
      prefetch(url) {
        if (refused(url)) return;
        const s = slots.find((x) => x !== active);
        if (!s || s.url === url) return;
        s.url = url;
        s.a.src = url;
      },
      pause() {
        const j = job;
        if (!j) return;
        cancel(j.guard);
        j.guard = 0;
        if (!j.slot.a.paused) j.slot.a.pause();
      },
      resume() {
        const j = job;
        if (!j) return;
        j.slot.a.volume = volume();
        if (!j.started) waitStart(j);
        start(j);
      },
      busy: () => !!job,
      state: () => {
        const a = active ? active.a : null;
        return {
          url: active ? active.url : '',
          playing: !!(a && !a.paused),
          time: a ? Math.round(a.currentTime * 10) / 10 : 0,
          volume: a ? a.volume : 0,
          next: (slots.find((x) => x !== active) || {}).url || '',
        };
      },
      dispose() {
        job = null;
        for (const s of slots) {
          s.url = '';
          try {
            s.a.pause();
            s.a.removeAttribute('src');
            s.a.load();
          } catch {
            /* gone */
          }
        }
      },
    };
  }

  // -------------------------------------------------------------- stop --

  function stop(reason = 'stop') {
    const r = run;
    run = null;
    if (!r) return;
    try {
      r.timers.forEach((id) => clearTimeout(id));
      r.timers.clear();
    } catch {
      /* keep going */
    }
    try {
      r.ac.abort(); // every listener first, so letting go of the audio reports nothing
    } catch {
      /* keep going */
    }
    try {
      if (r.reciter) r.reciter.dispose();
    } catch {
      /* keep going */
    }
    try {
      if (r.host) r.host.remove();
    } catch {
      /* keep going */
    }
    emit(false, typeof reason === 'string' ? reason : 'stop', r.surah);
  }

  window.NNQuranTV = {
    version: 1,
    SURAS,
    play,
    stop: () => {
      try {
        stop('stop');
      } catch {
        /* never throws */
      }
    },
    isOpen: () => !!run,
    /** For tests and the console. */
    _state: () => (run && run.debug ? run.debug() : null),
  };
})();

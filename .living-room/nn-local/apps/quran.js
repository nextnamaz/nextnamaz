/*
 * Quran for kids: a calm place for small children to listen to, read and learn
 * by heart Al-Fatiha and the short surahs of Juz 'Amma, with their parents.
 *
 *   Read      one ayah at a time: big Arabic, its transliteration, and the
 *             meaning in Bosnian (or English). Tap the ayah to hear it, or
 *             "Play all". The words darken as the reciter reaches them.
 *   Memorise  the classic way: each ayah 1, 3 or 5 times, then join it to the
 *             ones before (1-2, 1-3, ...). Where the child got to is saved.
 *   Test me   hear the start of an ayah and say the rest, or pick which ayah
 *             comes next.
 *
 * No ayah is written in this file. The Arabic (Tanzil's quran-simple), the
 * transliteration, Korkut's Bosnian and Sahih International come from
 * api.alquran.cloud the first time a surah is opened, and are kept in the
 * app's store, so a surah opened once also opens offline. Recitation streams
 * from everyayah.com (Husary's teaching recitation, or Alafasy) and is never
 * saved.
 *
 * The Pi's Arabic fonts (DejaVu Sans, FreeSerif) have every letter and haraka
 * of quran-simple, but not the small pause signs (U+06D6-06DC), the hizb sign
 * or the sajdah sign: those are left out of the display, and the two places
 * of sajdah in Juz 'Amma are noted in words instead.
 */
(() => {
  'use strict';

  const API = 'https://api.alquran.cloud/v1/surah/';
  const EDITIONS = ['quran-simple', 'en.transliteration', 'bs.korkut', 'en.sahih'];
  const AUDIO = 'https://everyayah.com/data/';
  // speech: where the recitation ends, as a share of the file. Husary's
  // teaching recordings leave a pause after every ayah for the child to repeat
  // (measured: the voice ends at 45-64% of the file); Alafasy's do not, so
  // Memorise waits for the child after each of his.
  const VOICES = {
    husary: { label: 'Husary', dir: 'Husary_Muallim_128kbps', speech: 0.56, pause: true },
    alafasy: { label: 'Alafasy', dir: 'Alafasy_128kbps', speech: 0.93, pause: false },
  };
  const TEXT_V = 1;
  const FETCH_MS = 15000;
  const STALL_MS = 15000;
  const REPS = [1, 3, 5];

  // [number, Latin name, Arabic name, ayat]. The Arabic names are Tanzil's
  // (via the API), in pausal form.
  const SURAHS = [
    [1, 'Al-Fatiha', 'الفَاتِحَة', 7],
    [78, "An-Naba'", 'النَّبَإِ', 40],
    [79, "An-Nazi'at", 'النَّازِعَات', 46],
    [80, "'Abasa", 'عَبَس', 42],
    [81, 'At-Takwir', 'التَّكْوِير', 29],
    [82, 'Al-Infitar', 'الانفِطَار', 19],
    [83, 'Al-Mutaffifin', 'المُطَفِّفِين', 36],
    [84, 'Al-Inshiqaq', 'الانشِقَاق', 25],
    [85, 'Al-Buruj', 'البُرُوج', 22],
    [86, 'At-Tariq', 'الطَّارِق', 17],
    [87, "Al-A'la", 'الأَعْلَى', 19],
    [88, 'Al-Ghashiyah', 'الغَاشِيَة', 26],
    [89, 'Al-Fajr', 'الفَجْر', 30],
    [90, 'Al-Balad', 'البَلَد', 20],
    [91, 'Ash-Shams', 'الشَّمْس', 15],
    [92, 'Al-Layl', 'اللَّيْل', 21],
    [93, 'Ad-Duha', 'الضُّحَى', 11],
    [94, 'Ash-Sharh', 'الشَّرْح', 8],
    [95, 'At-Tin', 'التِّين', 8],
    [96, "Al-'Alaq", 'العَلَق', 19],
    [97, 'Al-Qadr', 'القَدْر', 5],
    [98, 'Al-Bayyinah', 'البَيِّنَة', 8],
    [99, 'Az-Zalzalah', 'الزَّلْزَلَة', 8],
    [100, "Al-'Adiyat", 'العَادِيَات', 11],
    [101, "Al-Qari'ah", 'القَارِعَة', 11],
    [102, 'At-Takathur', 'التَّكَاثُر', 8],
    [103, "Al-'Asr", 'العَصْر', 3],
    [104, 'Al-Humazah', 'الهُمَزَة', 9],
    [105, 'Al-Fil', 'الفِيل', 5],
    [106, 'Quraysh', 'قُرَيْش', 4],
    [107, "Al-Ma'un", 'المَاعُون', 7],
    [108, 'Al-Kawthar', 'الكَوْثَر', 3],
    [109, 'Al-Kafirun', 'الكَافِرُون', 6],
    [110, 'An-Nasr', 'النَّصْر', 3],
    [111, 'Al-Masad', 'المَسَد', 5],
    [112, 'Al-Ikhlas', 'الإِخْلَاص', 4],
    [113, 'Al-Falaq', 'الفَلَق', 5],
    [114, 'An-Nas', 'النَّاس', 6],
  ];
  const INFO = new Map(SURAHS.map(([n, latin, arabic, ayat]) => [n, { n, latin, arabic, ayat }]));
  // The order children learn them in: Al-Fatiha, then up from An-Nas.
  const FIRST = [1, 114, 113, 112, 111, 110, 109, 108, 107, 106, 105, 104, 103, 102, 101, 99];
  const MORE = [100, 98, 97, 96, 95, 94, 93, 92, 91, 90, 89, 88, 87, 86, 85, 84, 83, 82, 81, 80, 79, 78];

  // The bismillah's letters without harakat, only to recognise it at the start
  // of an ayah 1 (never shown: what is shown is the API's own text).
  const BISM_PLAIN = 'بسم الله الرحمن الرحيم';
  const HARAKAT = /[\u064B-\u0652\u0670]/g;
  const UNSHOWN = /[\u06D6-\u06DC\u06DE\u06E9\uFEFF]/g;

  // Colours: a deep green cloth, a cream page, warm flat accents.
  const C = {
    bg: '#1c4741',
    cream: '#fbf3e2',
    paper: '#fcf6e8',
    edge: '#dcc489',
    ink: '#291e13',
    soft: '#bcab8f',
    muted: '#6c5a45',
    teal: '#1e6b60',
    saffron: '#f2b33d',
    saffronDeep: '#b9821f',
    saffronInk: '#3b2a08',
    terra: '#c4603e',
    green: '#3f8f62',
  };
  const CARDS = [
    { bg: '#c4603e', fg: '#fff4e2', line: 'rgba(255,244,226,.5)' },
    { bg: '#2f5f8f', fg: '#fff4e2', line: 'rgba(255,244,226,.45)' },
    { bg: '#e9ab3c', fg: '#33240a', line: 'rgba(51,36,10,.35)' },
    { bg: '#7a4c7c', fg: '#fff4e2', line: 'rgba(255,244,226,.45)' },
    { bg: '#f4e7c9', fg: '#291e13', line: 'rgba(41,30,19,.3)' },
    { bg: '#b8475a', fg: '#fff4e2', line: 'rgba(255,244,226,.45)' },
  ];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad3 = (n) => String(n).padStart(3, '0');
  const plain = (s) => s.replace(HARAKAT, '');

  function starPath(cx, cy, R, r, points) {
    let d = '';
    for (let i = 0; i < points * 2; i++) {
      const rad = i % 2 ? r : R;
      const a = -Math.PI / 2 + (i * Math.PI) / points;
      d += `${i ? 'L' : 'M'}${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
    }
    return `${d}Z`;
  }
  /** The eight-pointed star of two squares. */
  const star8 = (cx, cy, R) => starPath(cx, cy, R, R * 0.7654, 8);
  const star5 = (cx, cy, R) => starPath(cx, cy, R, R * 0.47, 5);

  const ICON = {
    play: '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M7.5 4.8v14.4L19 12z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    pause:
      '<svg viewBox="0 0 24 24" width="24" height="24"><rect x="6" y="4.5" width="4.4" height="15" rx="1.3" fill="currentColor"/><rect x="13.6" y="4.5" width="4.4" height="15" rx="1.3" fill="currentColor"/></svg>',
    stop: '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="5.5" y="5.5" width="13" height="13" rx="2.2" fill="currentColor"/></svg>',
    left: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
    right:
      '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg>',
    hear: '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M3.5 9.2h3.6L12 5v14l-4.9-4.2H3.5z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M15.4 8.8a4.4 4.4 0 0 1 0 6.4M18 6.2a8 8 0 0 1 0 11.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    show: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    again:
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.6h4.6"/></svg>',
    check:
      '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  };
  const starIcon = (filled, size = 22) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><path d="${star5(12, 12.6, 10.6)}" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;

  function css(F, A) {
    return `
.nq { position: relative; width: 100%; height: 100%; overflow: hidden; background: ${C.bg}; color: ${C.cream};
  font: 400 20px/1.3 ${F}; user-select: none; -webkit-user-select: none; touch-action: none; -webkit-tap-highlight-color: transparent; }
.nq * { box-sizing: border-box; }
:where(.nq) button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; outline: none;
  -webkit-tap-highlight-color: transparent; }
.nq .ar { font-family: ${A}; direction: rtl; unicode-bidi: isolate; }
.nq [hidden] { display: none !important; }

.nq-list { position: absolute; inset: 0; overflow-y: auto; overflow-x: hidden; touch-action: pan-y; scrollbar-width: none; padding: 0 40px 36px; }
.nq-list::-webkit-scrollbar { display: none; }
.nq-head { height: 96px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.nq-title { display: flex; align-items: center; gap: 14px; font-weight: 600; font-size: 30px; letter-spacing: -.01em; }
.nq-sub { font-size: 17px; color: rgba(251,243,226,.68); }
.nq-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 24px 22px; }
.nq-sec { grid-column: 1 / -1; display: flex; align-items: center; gap: 14px; margin: 22px 0 -2px; font-weight: 600; font-size: 21px; }
.nq-sec::after { content: ''; flex: 1; height: 2px; background: rgba(251,243,226,.16); }
.nq-card { position: relative; height: 240px; color: var(--fg); transition: transform .12s ease; }
.nq-card:active { transform: translateY(3px); }
.nq-card > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.nq-card .num { position: absolute; left: 50%; top: 24px; width: 44px; height: 44px; margin-left: -22px; }
.nq-card .num span { position: absolute; inset: 0; display: grid; place-items: center; font-weight: 600; font-size: 15px; color: var(--bg); }
.nq-card .car { position: absolute; left: 6px; right: 6px; top: 70px; text-align: center; font-size: 38px; line-height: 64px; white-space: nowrap; }
.nq-card .lat { position: absolute; left: 6px; right: 6px; top: 138px; text-align: center; font-weight: 600; font-size: 21px; white-space: nowrap; }
.nq-card .cnt { position: absolute; left: 6px; right: 6px; top: 166px; text-align: center; font-size: 16px; opacity: .82; }
.nq-card .stars { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); display: flex; gap: 4px; padding: 4px 10px;
  border-radius: 16px; background: var(--pill); color: ${C.saffronDeep}; }
.nq-card .stars .got { color: #e39b1b; }

.nq-read { position: absolute; inset: 0; }
.nq-top { position: absolute; left: 0; right: 0; top: 0; height: 80px; }
.nq-name { position: absolute; left: 50%; top: 12px; height: 56px; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; white-space: nowrap; }
.nq-name .ar { font-size: 30px; line-height: 56px; }
.nq-name .lat { font-weight: 600; font-size: 23px; }
.nq-seg { display: inline-flex; padding: 4px; gap: 4px; border-radius: 30px; background: rgba(0,0,0,.2); }
.nq-seg button { height: 52px; padding: 0 20px; border-radius: 26px; font-weight: 600; font-size: 19px; color: rgba(251,243,226,.78); transition: background .2s, color .2s; }
.nq-seg button.on { background: ${C.cream}; color: ${C.ink}; }
.nq-seg.small button { height: 40px; padding: 0 14px; font-size: 17px; border-radius: 20px; }
.nq-lang { position: absolute; left: 80px; top: 16px; }
.nq-pill { position: absolute; top: 16px; height: 48px; padding: 0 18px; border-radius: 24px; display: inline-flex; align-items: center; gap: 8px;
  font-weight: 600; font-size: 17px; border: 2px solid rgba(251,243,226,.3); color: ${C.cream}; transition: background .2s, color .2s, border-color .2s; }
.nq-pill .k { font-weight: 400; opacity: .7; }
.nq-voice { left: 196px; }
.nq-mem { right: 148px; }
.nq-mem.on { background: ${C.saffron}; border-color: ${C.saffron}; color: ${C.saffronInk}; }
.nq-mem.ask { background: ${C.terra}; border-color: ${C.terra}; color: #fff4e2; }

.nq-page { position: absolute; left: 96px; right: 96px; top: 80px; bottom: 118px; background: ${C.paper}; color: ${C.ink};
  border-radius: 18px; border: 2px solid ${C.edge}; overflow: hidden; }
.nq-frame { position: absolute; inset: 7px; border: 1.5px solid #eadcb7; border-radius: 11px; pointer-events: none; z-index: 2; }
.nq-corner { position: absolute; z-index: 2; pointer-events: none; }
.nq-medal { position: absolute; left: 50%; top: 12px; width: 56px; height: 56px; margin-left: -28px; color: ${C.teal}; }
.nq-medal path { fill: ${C.paper}; stroke: currentColor; stroke-width: 2; transition: fill .3s; }
.nq-medal span { position: absolute; inset: 0; display: grid; place-items: center; font-weight: 600; font-size: 19px; transition: color .3s; }
.nq-medal.on path { fill: ${C.teal}; }
.nq-medal.on span { color: ${C.cream}; }
.nq-scroll { position: absolute; left: 0; right: 0; top: 70px; bottom: 8px; overflow-y: auto; overflow-x: hidden; touch-action: pan-y; scrollbar-width: none;
  display: flex; flex-direction: column; align-items: center; padding: 0 40px 18px; }
.nq-scroll::-webkit-scrollbar { display: none; }
.nq-more { position: absolute; left: 50%; bottom: 12px; width: 40px; height: 40px; margin-left: -20px; border-radius: 50%; background: ${C.teal};
  color: ${C.cream}; display: grid; place-items: center; pointer-events: none; z-index: 3; }
.nq-flow { margin: auto 0; width: 100%; display: flex; flex-direction: column; align-items: center; }
.nq-text { text-align: center; line-height: 1.85; color: ${C.ink}; max-width: 100%; cursor: pointer; }
.nq-text .w { transition: color .45s ease; }
.nq-text.sweep .w { color: ${C.soft}; }
.nq-text.sweep .w.said { color: ${C.ink}; }
.nq-tr { margin-top: 2px; text-align: center; font-weight: 600; font-size: 25px; color: ${C.teal}; }
.nq-mean { margin-top: 10px; max-width: 640px; text-align: center; font-size: 21px; line-height: 1.38; color: ${C.muted}; }
.nq-note { margin-top: 10px; font-size: 16px; font-weight: 600; color: ${C.terra}; }
.nq-chip { position: absolute; left: 42px; top: 20px; height: 40px; padding: 0 16px; border-radius: 20px; background: #efe3c6; color: ${C.ink};
  display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 17px; }
.nq-chip i { width: 11px; height: 11px; border-radius: 50%; border: 2px solid ${C.teal}; display: inline-block; }
.nq-chip i.on { background: ${C.teal}; }
.nq-cue { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); padding: 8px 20px; border-radius: 20px;
  background: ${C.teal}; color: ${C.cream}; font-weight: 600; font-size: 19px; white-space: nowrap; }

.nq-cover, .nq-quiz, .nq-msg { position: absolute; left: 0; right: 0; bottom: 0; top: 70px; background: ${C.paper};
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 0 40px 24px; }
.nq-msg { top: 0; text-align: center; }
.nq-band { width: 100%; max-width: 560px; height: 56px; color: #e5d3a6; }
.nq-cover .say { font-size: 24px; font-weight: 600; color: ${C.ink}; }
.nq-row { display: flex; gap: 16px; align-items: center; justify-content: center; }
.nq-msg .t { font-size: 25px; font-weight: 600; color: ${C.ink}; max-width: 560px; }
.nq-msg .s { font-size: 19px; color: ${C.muted}; max-width: 560px; }
.nq-spin { width: 64px; height: 64px; color: ${C.teal}; animation: nq-turn 2.4s linear infinite; }
@keyframes nq-turn { to { transform: rotate(360deg); } }

.nq-quiz { justify-content: flex-start; gap: 10px; padding-top: 0; top: 18px; }
.nq-q { display: flex; align-items: center; gap: 14px; max-width: 100%; }
.nq-q .ar { font-size: 40px; line-height: 1.7; color: ${C.ink}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 600px; }
.nq-q button { flex: none; width: 52px; height: 52px; border-radius: 50%; background: ${C.teal}; color: ${C.cream}; display: grid; place-items: center; }
.nq-ask { font-size: 20px; font-weight: 600; color: ${C.muted}; margin-bottom: 2px; }
.nq-choice { width: 100%; max-width: 680px; height: 68px; border-radius: 16px; border: 2px solid #e2d0a4; background: #fffaf0; color: ${C.ink};
  font-size: 34px; line-height: 64px; padding: 0 22px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: center;
  transition: background .2s, border-color .2s, color .2s, opacity .2s; }
.nq-choice:active { transform: translateY(2px); }
.nq-choice.right { background: ${C.green}; border-color: ${C.green}; color: #fff8ea; }
.nq-choice.wrong { opacity: .45; border-color: ${C.terra}; }

.nq-arrow { position: absolute; top: 240px; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center;
  border: 2px solid rgba(251,243,226,.35); color: ${C.cream}; transition: opacity .2s; }
.nq-arrow:active { background: rgba(251,243,226,.14); }
.nq-arrow.off { opacity: .22; pointer-events: none; }
.nq-dots { position: absolute; left: 96px; right: 96px; bottom: 86px; height: 24px; display: flex; align-items: center; justify-content: center; gap: 8px;
  font-size: 16px; font-weight: 600; color: rgba(251,243,226,.8); }
.nq-dots i { width: 11px; height: 11px; border-radius: 50%; background: rgba(251,243,226,.25); display: inline-block; flex: none; }
.nq-dots i.b { border-radius: 2px; transform: rotate(45deg); width: 9px; height: 9px; }
.nq-dots i.on { background: ${C.cream}; }
.nq-dots i.got { background: ${C.saffron}; }
.nq-dots i.now { box-shadow: 0 0 0 2px ${C.cream}; }
.nq-dots .gap { width: 10px; }

.nq-bar { position: absolute; left: 16px; right: 16px; bottom: 14px; height: 60px; display: flex; align-items: center; justify-content: space-between; }
.nq-acts { display: flex; align-items: center; gap: 14px; }
.nq-acts .k { font-size: 17px; color: rgba(251,243,226,.75); font-weight: 600; }
.nq-btn { height: 58px; padding: 0 26px; border-radius: 29px; display: inline-flex; align-items: center; justify-content: center; gap: 10px; white-space: nowrap;
  font-weight: 600; font-size: 20px; background: ${C.saffron}; color: ${C.saffronInk}; box-shadow: 0 4px 0 ${C.saffronDeep}; transition: transform .08s, box-shadow .08s; }
.nq-btn:active { transform: translateY(3px); box-shadow: 0 1px 0 ${C.saffronDeep}; }
.nq-btn.teal { background: ${C.teal}; color: ${C.cream}; box-shadow: 0 4px 0 #134840; }
.nq-btn.teal:active { box-shadow: 0 1px 0 #134840; }
.nq-btn.line { background: transparent; color: ${C.teal}; border: 2px solid ${C.teal}; box-shadow: none; }
.nq-off { opacity: .35; pointer-events: none; }

.nq-toast { position: absolute; left: 50%; bottom: 92px; transform: translateX(-50%); padding: 10px 22px; border-radius: 22px; background: ${C.ink};
  color: ${C.cream}; font-weight: 600; font-size: 18px; white-space: nowrap; transition: opacity .25s; pointer-events: none; z-index: 5; }

.nq-cele { position: absolute; inset: 0; z-index: 8; background: rgba(28,71,65,.92); }
.nq-cele .shape { position: absolute; left: 50%; top: 46%; }
.nq-cele .seal { position: absolute; left: 50%; top: 46%; width: 300px; height: 300px; margin: -150px 0 0 -150px; }
.nq-cele .seal span { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;
  color: ${C.saffronInk}; }
.nq-cele .seal b { font-size: 34px; font-weight: 600; }
.nq-cele .seal em { font-style: normal; font-size: 18px; margin-top: 4px; max-width: 190px; }
`;
  }

  NNApps.register({
    id: 'quran',
    mount(el, ctx) {
      const { sound, palette, store } = ctx;
      const ac = new AbortController();
      const on = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: ac.signal });
      let disposed = false;
      const timers = new Set();
      const later = (fn, ms) => {
        const id = setTimeout(() => {
          timers.delete(id);
          if (!disposed) fn();
        }, ms);
        timers.add(id);
        return id;
      };
      const cancel = (id) => {
        if (!id) return;
        clearTimeout(id);
        timers.delete(id);
      };
      const anims = new Set();
      const animate = (node, frames, opts) => {
        const a = node.animate(frames, opts);
        anims.add(a);
        a.finished.then(
          () => anims.delete(a),
          () => anims.delete(a),
        );
        return a;
      };
      const fetches = new Set();

      // ------------------------------------------------------- state --

      const savedPrefs = store.get('prefs', null) || {};
      const prefs = {
        lang: savedPrefs.lang === 'en' ? 'en' : 'bs',
        voice: VOICES[savedPrefs.voice] ? savedPrefs.voice : 'husary',
        reps: REPS.includes(savedPrefs.reps) ? savedPrefs.reps : 3,
        test: savedPrefs.test === 'next' ? 'next' : 'say',
      };
      const savePrefs = () => store.set('prefs', prefs);

      const progress = (() => {
        const p = store.get('progress', null);
        return p && typeof p === 'object' ? p : {};
      })();
      const prog = (n) => {
        const p = progress[n] && typeof progress[n] === 'object' ? progress[n] : {};
        progress[n] = p;
        return p;
      };
      const saveProgress = () => store.set('progress', progress);
      const starsOf = (n) => {
        const p = progress[n] || {};
        return [!!p.heard, !!p.practised, !!p.memorised];
      };

      // ------------------------------------------------------- text --

      const textKey = (n) => `text-${n}`;
      const valid = (n, d) => {
        const info = INFO.get(n);
        return (
          !!d &&
          d.v === TEXT_V &&
          d.n === n &&
          ['ar', 'tr', 'bs', 'en'].every((k) => Array.isArray(d[k]) && d[k].length === info.ayat && d[k].every((s) => typeof s === 'string'))
        );
      };
      const cached = (n) => {
        const d = store.get(textKey(n), null);
        return valid(n, d) ? d : null;
      };

      /** The API's answer, made ready to show (and small enough to keep). */
      function prepare(n, json) {
        const eds = json && Array.isArray(json.data) ? json.data : [];
        const by = {};
        eds.forEach((e) => {
          if (e && e.edition && Array.isArray(e.ayahs)) by[e.edition.identifier] = e.ayahs.map((a) => String((a && a.text) || ''));
        });
        const ayat = INFO.get(n).ayat;
        if (!EDITIONS.every((id) => by[id] && by[id].length === ayat)) throw new Error('incomplete');
        const sajdah = [];
        const ar = by['quran-simple'].map((t, i) => {
          if (t.includes('\u06E9')) sajdah.push(i + 1);
          return t.replace(UNSHOWN, '').replace(/\s+/g, ' ').trim();
        });
        let bism = '';
        if (n !== 1 && n !== 9) {
          const words = ar[0].split(' ');
          if (words.length > 4 && plain(words.slice(0, 4).join(' ')) === BISM_PLAIN) {
            bism = words.slice(0, 4).join(' ');
            ar[0] = words.slice(4).join(' ');
          }
        }
        const tidy = (list) => list.map((t) => t.replace(/\s+/g, ' ').trim());
        if (ar.some((t) => !t)) throw new Error('empty ayah');
        return { v: TEXT_V, n, ar, tr: tidy(by['en.transliteration']), bs: tidy(by['bs.korkut']), en: tidy(by['en.sahih']), bism, sajdah };
      }

      const inflight = new Map();
      function fetchSurah(n) {
        if (inflight.has(n)) return inflight.get(n);
        const ctl = new AbortController();
        fetches.add(ctl);
        const timer = setTimeout(() => ctl.abort(), FETCH_MS);
        const p = fetch(`${API}${n}/editions/${EDITIONS.join(',')}`, { signal: ctl.signal })
          .then((r) => {
            if (!r.ok) throw new Error(`http ${r.status}`);
            return r.json();
          })
          .then((json) => {
            const data = prepare(n, json);
            store.set(textKey(n), data);
            return data;
          })
          .finally(() => {
            clearTimeout(timer);
            fetches.delete(ctl);
            inflight.delete(n);
          });
        inflight.set(n, p);
        return p;
      }

      // Keep the first surahs ready for days without internet, one at a time.
      let prefetchTimer = 0;
      function prefetchSoon(ms = 2500) {
        cancel(prefetchTimer);
        prefetchTimer = later(() => {
          prefetchTimer = 0;
          if (!navigator.onLine) return;
          const n = FIRST.find((k) => !cached(k));
          if (n === undefined) return;
          fetchSurah(n).then(
            () => {
              if (!disposed && !surah) prefetchSoon(1200);
            },
            () => {},
          );
        }, ms);
      }

      // ------------------------------------------------------- dom --

      const make = (tag, cls, parent, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        if (parent) parent.appendChild(n);
        return n;
      };
      const button = (cls, parent, html) => {
        const b = make('button', cls, parent);
        b.type = 'button';
        if (html) b.innerHTML = html;
        return b;
      };
      // One click listener for the whole app: buttons are made often (the
      // bottom bar is redrawn), so they get a handler here, not a listener.
      const handlers = new WeakMap();
      const tap = (node, fn) => handlers.set(node, fn);

      const root = make('div', 'nq', el);
      on(root, 'click', (e) => {
        for (let n = e.target; n && n !== root; n = n.parentNode) {
          const fn = handlers.get(n);
          if (fn) {
            fn(e);
            return;
          }
        }
      });
      const style = make('style', '', root);
      style.textContent = css(palette.font, palette.arabic);
      on(root, 'contextmenu', (e) => e.preventDefault());

      let toastNode = null;
      let toastTimer = 0;
      function toast(text) {
        if (!toastNode) toastNode = make('div', 'nq-toast', root);
        toastNode.textContent = text;
        toastNode.style.opacity = '1';
        cancel(toastTimer);
        toastTimer = later(() => {
          if (toastNode) toastNode.style.opacity = '0';
        }, 2600);
      }

      // ---------------------------------------------------- the list --

      const listView = make('div', 'nq-list', root);

      function archSvg(card) {
        return (
          '<svg viewBox="0 0 200 240" preserveAspectRatio="none" aria-hidden="true">' +
          `<path d="M0,228 L0,76 C0,46 56,28 100,3 C144,28 200,46 200,76 L200,228 Q200,240 188,240 L12,240 Q0,240 0,228 Z" fill="${card.bg}"/>` +
          `<path d="M9,231 L9,78 C9,52 60,36 100,14 C140,36 191,52 191,78 L191,231 Z" fill="none" stroke="${card.line}" stroke-width="1.6" vector-effect="non-scaling-stroke"/>` +
          '</svg>'
        );
      }

      function renderList() {
        const top = listView.scrollTop;
        listView.innerHTML = '';
        const head = make('div', 'nq-head', listView);
        const title = make('div', 'nq-title', head);
        title.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24"><path d="${star8(12, 12, 10.5)}" fill="${C.saffron}"/></svg>`;
        make('span', '', title, 'Quran for kids');
        title.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 24 24" width="24" height="24"><path d="${star8(12, 12, 10.5)}" fill="${C.saffron}"/></svg>`);
        make('div', 'nq-sub', head, 'Listen, read and learn by heart');
        const grid = make('div', 'nq-grid', listView);
        let i = 0;
        const card = (n) => {
          const info = INFO.get(n);
          const look = CARDS[i++ % CARDS.length];
          const b = button('nq-card', grid);
          b.style.setProperty('--fg', look.fg);
          b.style.setProperty('--bg', look.bg);
          b.style.setProperty('--pill', look.bg === '#f4e7c9' ? '#e8d6ae' : '#fbf1dc');
          b.dataset.n = String(n);
          b.innerHTML =
            archSvg(look) +
            `<div class="num"><svg viewBox="0 0 44 44" width="44" height="44"><path d="${star8(22, 22, 21)}" fill="${look.fg}"/></svg><span>${n}</span></div>`;
          make('div', 'car ar', b, info.arabic);
          make('div', 'lat', b, info.latin);
          const p = progress[n] || {};
          const learned = Math.max(0, Math.min(info.ayat, Number(p.learned) || 0));
          make('div', 'cnt', b, learned > 0 && !p.memorised ? `${learned} of ${info.ayat} ayat learned` : `${info.ayat} ayat`);
          const stars = make('div', 'stars', b);
          stars.innerHTML = starsOf(n)
            .map((got) => `<span class="${got ? 'got' : ''}">${starIcon(got, 20)}</span>`)
            .join('');
          tap(b, () => openSurah(n));
        };
        FIRST.forEach(card);
        make('div', 'nq-sec', grid, "More from Juz 'Amma");
        MORE.forEach(card);
        listView.scrollTop = top;
      }

      // -------------------------------------------- the surah screen --

      const read = make('div', 'nq-read', root);
      read.hidden = true;

      const topBar = make('div', 'nq-top', read);
      const langSeg = make('div', 'nq-seg small nq-lang', topBar);
      const langBtns = ['bs', 'en'].map((id) => {
        const b = button('', langSeg);
        b.textContent = id.toUpperCase();
        b.dataset.id = id;
        tap(b, () => setLang(id));
        return b;
      });
      const voiceBtn = button('nq-pill nq-voice', topBar);
      const nameBox = make('div', 'nq-name', topBar);
      const nameAr = make('span', 'ar', nameBox);
      const nameLat = make('span', 'lat', nameBox);
      const memBtn = button('nq-mem nq-pill', topBar);

      const page = make('div', 'nq-page', read);
      make('div', 'nq-frame', page);
      // Small eight-pointed stars in the page's corners.
      [
        ['left:16px;top:16px', C.terra],
        ['right:16px;top:16px', C.terra],
        ['left:16px;bottom:16px', C.teal],
        ['right:16px;bottom:16px', C.teal],
      ].forEach(([pos, colour]) => {
        page.insertAdjacentHTML(
          'beforeend',
          `<svg class="nq-corner" viewBox="0 0 20 20" width="18" height="18" style="${pos}" aria-hidden="true"><path d="${star8(10, 10, 9.5)}" fill="${colour}"/></svg>`,
        );
      });
      const medal = make('div', 'nq-medal', page);
      medal.innerHTML = `<svg viewBox="0 0 56 56" width="56" height="56"><path d="${star8(28, 28, 26)}"/></svg><span></span>`;
      const medalNum = medal.querySelector('span');
      const scroll = make('div', 'nq-scroll', page);
      const flow = make('div', 'nq-flow', scroll);
      const arText = make('div', 'nq-text ar', flow);
      arText.lang = 'ar';
      arText.dir = 'rtl';
      const trText = make('div', 'nq-tr', flow);
      const meanText = make('div', 'nq-mean', flow);
      const noteText = make('div', 'nq-note', flow);
      const more = make('div', 'nq-more', page);
      more.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></svg>';
      on(scroll, 'scroll', () => paintMore(), { passive: true });
      const chip = make('div', 'nq-chip', page);
      const cue = make('div', 'nq-cue', page, 'Now you say it');

      // Test: the hidden ayah.
      const cover = make('div', 'nq-cover', page);
      cover.insertAdjacentHTML('beforeend', bandSvg());
      const coverSay = make('div', 'say', cover, 'Listen to the start, then say the rest');
      const coverRow = make('div', 'nq-row', cover);
      const hearStartBtn = button('nq-btn teal', coverRow, `${ICON.hear}<span>Hear the start</span>`);
      const showBtn = button('nq-btn', coverRow, `${ICON.show}<span>Show</span>`);
      cover.insertAdjacentHTML('beforeend', bandSvg());

      // Test: which ayah comes next.
      const quiz = make('div', 'nq-quiz', page);
      const quizQ = make('div', 'nq-q', quiz);
      const quizHear = button('', quizQ, ICON.hear);
      const quizAr = make('div', 'ar', quizQ);
      const quizAsk = make('div', 'nq-ask', quiz, 'Which ayah comes next?');
      const choiceBox = make('div', '', quiz);
      choiceBox.style.cssText = 'width:100%;display:flex;flex-direction:column;align-items:center;gap:10px;';

      // Loading, offline and done messages.
      const msg = make('div', 'nq-msg', page);

      const prevBtn = button('nq-arrow', read, ICON.left);
      prevBtn.style.left = '18px';
      const nextBtn = button('nq-arrow', read, ICON.right);
      nextBtn.style.right = '18px';
      const dots = make('div', 'nq-dots', read);

      const bar = make('div', 'nq-bar', read);
      const modeSeg = make('div', 'nq-seg', bar);
      const MODES = [
        ['read', 'Read'],
        ['hifz', 'Memorise'],
        ['test', 'Test me'],
      ];
      const modeBtns = MODES.map(([id, label]) => {
        const b = button('', modeSeg);
        b.textContent = label;
        b.dataset.id = id;
        tap(b, () => setMode(id));
        return b;
      });
      const acts = make('div', 'nq-acts', bar);

      function bandSvg() {
        // A row of eight-pointed stars joined by a line: the hidden text.
        let s = '<svg class="nq-band" viewBox="0 0 560 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true">';
        s += '<path d="M10 28H550" stroke="currentColor" stroke-width="2"/>';
        for (let k = 0; k < 7; k++) {
          const x = 40 + k * 80;
          s += `<path d="${star8(x, 28, k % 2 ? 13 : 19)}" fill="${C.paper}" stroke="currentColor" stroke-width="2"/>`;
        }
        return `${s}</svg>`;
      }

      // ---------------------------------------------------- audio --

      const audio = new Audio();
      audio.preload = 'auto';
      audio.muted = sound.muted();
      let clip = null; // the clip that is playing: { onEnd, onFail, sweep, cut, cue, started }
      let raf = 0;

      const audioUrl = (s, a) => `${AUDIO}${VOICES[prefs.voice].dir}/${pad3(s)}${pad3(a)}.mp3`;

      function playClip(s, a, opts = {}) {
        halt();
        const c = { ...opts, started: false, fadeAt: 0, stall: 0 };
        clip = c;
        audio.muted = sound.muted();
        audio.volume = 1;
        audio.src = audioUrl(s, a);
        c.stall = later(() => {
          if (clip === c && !c.started) fail(c);
        }, STALL_MS);
        const p = audio.play();
        if (p && p.catch) {
          p.catch((err) => {
            if (clip === c && !(err && err.name === 'AbortError')) fail(c);
          });
        }
        if (!raf) raf = requestAnimationFrame(tick);
      }

      /** Stops the clip without telling anyone. */
      function halt() {
        if (clip) cancel(clip.stall);
        clip = null;
        if (!audio.paused) audio.pause();
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      }
      function finish(c) {
        if (clip !== c) return;
        halt();
        if (c.onEnd) c.onEnd();
      }
      function fail(c) {
        if (clip !== c) return;
        halt();
        if (c.onFail) c.onFail();
      }
      on(audio, 'playing', () => {
        if (!clip) return;
        clip.started = true;
        cancel(clip.stall);
      });
      on(audio, 'ended', () => {
        if (clip) finish(clip);
      });
      on(audio, 'error', () => {
        if (clip && !disposed) fail(clip);
      });

      function tick(now) {
        raf = 0;
        const c = clip;
        if (!c || disposed) return;
        const d = audio.duration;
        if (Number.isFinite(d) && d > 0) {
          const t = audio.currentTime;
          const end = d * VOICES[prefs.voice].speech;
          const begin = Math.min(0.15, d * 0.03);
          const p = clamp((t - begin) / Math.max(0.3, end - begin), 0, 1);
          if (c.sweep) sweepTo(p);
          if (c.cue && t > end + 0.2) showCue(true);
          if (c.cut !== undefined && !c.fadeAt && p >= c.cut) c.fadeAt = now;
        }
        if (c.fadeAt) {
          const k = (now - c.fadeAt) / 260;
          audio.volume = clamp(1 - k, 0, 1);
          if (k >= 1) {
            finish(c);
            return;
          }
        }
        raf = requestAnimationFrame(tick);
      }

      on(document, 'visibilitychange', () => {
        if (document.hidden) stopAll();
      });
      const offSound = sound.onChange((m) => {
        audio.muted = m;
      });

      // ------------------------------------------- the words darken --

      let words = []; // [{ node, at }] at: share of the recitation where it starts
      let said = 0;

      function setWords(textAr) {
        arText.textContent = '';
        arText.classList.remove('sweep');
        const list = textAr.split(' ').filter(Boolean);
        const weight = list.map((w) => plain(w).length + 1);
        const total = weight.reduce((a, b) => a + b, 0) || 1;
        let acc = 0;
        words = list.map((w, k) => {
          if (k) arText.appendChild(document.createTextNode(' '));
          const node = make('span', 'w', arText, w);
          const at = (acc + weight[k] * 0.3) / total;
          acc += weight[k];
          return { node, at, end: acc / total };
        });
        said = 0;
      }
      function sweepStart() {
        words.forEach((w) => w.node.classList.remove('said'));
        said = 0;
        arText.classList.add('sweep');
      }
      function sweepTo(p) {
        let moved = false;
        while (said < words.length && words[said].at <= p) {
          words[said].node.classList.add('said');
          said++;
          moved = true;
        }
        // A long ayah scrolls along with the reciter.
        if (moved && scroll.scrollHeight > scroll.clientHeight + 1) {
          const w = words[said - 1].node;
          const bottom = w.offsetTop + w.offsetHeight;
          if (bottom > scroll.scrollTop + scroll.clientHeight - 16) scroll.scrollTo({ top: w.offsetTop - 24, behavior: 'smooth' });
        }
      }
      function sweepEnd() {
        arText.classList.remove('sweep');
        words.forEach((w) => w.node.classList.remove('said'));
        said = 0;
      }

      // ------------------------------------------------ the screen --

      let surah = 0; // the open surah's number, 0 on the list
      let text = null; // its prepared text
      let fatiha = null; // Al-Fatiha's text: the bismillah's transliteration and meaning
      let mode = 'read';
      let pos = 1; // the ayah on the page; 0 is the bismillah
      let seq = null; // what is playing: { kind }
      let seqTimer = 0;
      let cueOn = false;

      const firstPos = () => (text && text.bism ? 0 : 1);
      const lastPos = () => (text ? text.ar.length : 1);
      const textAt = (p) => (p === 0 ? text.bism : text.ar[p - 1]);
      const audioOf = (p) => (p === 0 ? [1, 1] : [surah, p]);

      function showCue(v) {
        if (cueOn === v) return;
        cueOn = v;
        cue.hidden = !v;
      }

      /** Stops whatever plays and every sequence. */
      function stopAll() {
        halt();
        cancel(seqTimer);
        seqTimer = 0;
        seq = null;
        sweepEnd();
        medal.classList.remove('on');
        showCue(false);
        if (surah) paintActs();
        if (surah && text && mode === 'hifz') paintChip();
      }
      const seqLater = (fn, ms) => {
        cancel(seqTimer);
        seqTimer = later(() => {
          seqTimer = 0;
          fn();
        }, ms);
      };

      function audioFailed() {
        stopAll();
        toast(navigator.onLine ? "The recitation didn't load. Try again." : 'The recitation needs the internet');
      }

      /** Plays the ayah on the page, darkening its words as it goes. */
      function playPage(opts = {}) {
        const [s, a] = audioOf(pos);
        if (sound.muted()) toast('The sound is off (top right)');
        sweepStart();
        medal.classList.add('on');
        playClip(s, a, {
          sweep: true,
          cue: opts.cue,
          onEnd: () => {
            sweepEnd();
            medal.classList.remove('on');
            if (opts.onEnd) opts.onEnd();
          },
          onFail: audioFailed,
        });
      }

      function setPage(p) {
        pos = clamp(p, firstPos(), lastPos());
        const isBism = pos === 0;
        setWords(textAt(pos));
        const lang = prefs.lang;
        if (isBism) {
          trText.textContent = fatiha ? fatiha.tr[0] : '';
          meanText.textContent = fatiha ? fatiha[lang][0] : '';
        } else {
          trText.textContent = text.tr[pos - 1];
          meanText.textContent = text[lang][pos - 1];
        }
        meanText.style.fontSize = meanText.textContent.length > 170 ? '19px' : '21px';
        noteText.hidden = !text.sajdah.includes(pos);
        noteText.textContent = 'A place of sajdah: we prostrate after this ayah';
        medal.hidden = isBism;
        medalNum.textContent = isBism ? '' : String(pos);
        medal.classList.remove('on');
        fitText();
        paintDots();
        paintArrows();
      }

      /** The biggest Arabic that fits the page: 76px down to 56px, then it scrolls. */
      function fitText() {
        let size = 76;
        arText.style.fontSize = `${size}px`;
        scroll.scrollTop = 0;
        while (size > 56 && scroll.scrollHeight > scroll.clientHeight + 1) {
          size -= 4;
          arText.style.fontSize = `${size}px`;
        }
        paintMore();
      }

      /** A small arrow when a long ayah goes on below the page. */
      function paintMore() {
        more.hidden = scroll.style.visibility === 'hidden' || scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 4;
      }

      function paintDots() {
        dots.innerHTML = '';
        if (!text) return;
        const n = text.ar.length;
        if (mode === 'hifz') {
          const p = prog(surah);
          const learned = clamp(Number(p.learned) || 0, 0, n);
          make('span', '', dots, `${learned} of ${n} learned`);
          if (n <= 24) {
            make('span', 'gap', dots);
            for (let k = 1; k <= n; k++) make('i', `${k <= learned ? 'got' : ''}${k === pos ? ' now' : ''}`, dots);
          }
          return;
        }
        if (mode === 'test' && prefs.test === 'next') {
          make('span', '', dots, `Ayah ${quizAt} of ${n}`);
          return;
        }
        if (n > 24) {
          make('span', '', dots, pos === 0 ? 'Bismillah' : `Ayah ${pos} of ${n}`);
          return;
        }
        if (firstPos() === 0) make('i', `b${pos === 0 ? ' on' : ''}`, dots);
        for (let k = 1; k <= n; k++) make('i', k === pos ? 'on' : '', dots);
      }

      function paintArrows() {
        let canPrev = false;
        let canNext = false;
        if (text) {
          if (mode === 'hifz') {
            canPrev = hifz.k > 0;
            canNext = hifz.k < hifzSteps().length - 1;
          } else if (mode === 'test' && prefs.test === 'next') {
            canPrev = quizAt > 1;
            canNext = quizAt < text.ar.length - 1;
          } else {
            const lo = mode === 'test' ? 1 : firstPos();
            canPrev = pos > lo;
            canNext = pos < lastPos();
          }
        }
        prevBtn.classList.toggle('off', !canPrev);
        nextBtn.classList.toggle('off', !canNext);
      }

      // ------------------------------------------------ top bar --

      function paintTop() {
        const info = INFO.get(surah);
        nameAr.textContent = info ? info.arabic : '';
        nameLat.textContent = info ? info.latin : '';
        langBtns.forEach((b) => b.classList.toggle('on', b.dataset.id === prefs.lang));
        voiceBtn.innerHTML = `${ICON.hear}<span class="k">Voice</span><span>${VOICES[prefs.voice].label}</span>`;
        paintMem();
      }
      let memAsk = 0;
      function paintMem() {
        const got = !!(progress[surah] && progress[surah].memorised);
        memBtn.classList.toggle('on', got && !memAsk);
        memBtn.classList.toggle('ask', !!memAsk);
        memBtn.innerHTML = memAsk ? '<span>Tap again to undo</span>' : `${starIcon(got, 22)}<span>Memorised</span>`;
      }
      tap(memBtn, () => {
        if (!surah) return;
        const p = prog(surah);
        if (p.memorised) {
          if (!memAsk) {
            sound.ui.tap();
            memAsk = later(() => {
              memAsk = 0;
              paintMem();
            }, 3200);
            paintMem();
            return;
          }
          cancel(memAsk);
          memAsk = 0;
          p.memorised = false;
          saveProgress();
          sound.ui.tap();
          paintMem();
          return;
        }
        p.memorised = true;
        saveProgress();
        paintMem();
        celebrate(INFO.get(surah));
      });

      function setLang(id) {
        if (prefs.lang === id) return;
        prefs.lang = id;
        savePrefs();
        sound.ui.tap();
        paintTop();
        if (text) {
          const keep = scroll.scrollTop;
          meanText.textContent = pos === 0 ? (fatiha ? fatiha[id][0] : '') : text[id][pos - 1];
          meanText.style.fontSize = meanText.textContent.length > 170 ? '19px' : '21px';
          fitText();
          scroll.scrollTop = keep;
        }
      }
      tap(voiceBtn, () => {
        prefs.voice = prefs.voice === 'husary' ? 'alafasy' : 'husary';
        savePrefs();
        sound.ui.tap();
        const wasHifz = seq && seq.kind === 'hifz';
        stopAll();
        paintTop();
        toast(prefs.voice === 'husary' ? 'Husary: slow, with a pause to repeat' : 'Alafasy');
        if (wasHifz) hifzPlay();
      });

      // ---------------------------------------------- bottom bar --

      function actButton(cls, html, fn) {
        const b = button(cls, acts, html);
        tap(b, fn);
        return b;
      }

      function paintActs() {
        acts.innerHTML = '';
        modeBtns.forEach((b) => b.classList.toggle('on', b.dataset.id === mode));
        modeSeg.classList.toggle('nq-off', !text);
        if (!text) return;
        const playing = !!seq;
        if (mode === 'read') {
          if (seq && seq.kind === 'all') actButton('nq-btn', `${ICON.stop}<span>Stop</span>`, stopAll);
          else actButton('nq-btn', `${ICON.play}<span>Play all</span>`, playAll);
        } else if (mode === 'hifz') {
          make('span', 'k', acts, 'Repeat');
          const seg = make('div', 'nq-seg small', acts);
          REPS.forEach((r) => {
            const b = button(r === prefs.reps ? 'on' : '', seg);
            b.textContent = `${r}\u00d7`;
            tap(b, () => {
              if (prefs.reps === r) return;
              prefs.reps = r;
              savePrefs();
              sound.ui.tap();
              paintActs();
              paintHifz();
            });
          });
          const done = hifz.k >= hifzSteps().length;
          if (done) actButton('nq-btn', `${ICON.again}<span>Start again</span>`, () => hifzRestart());
          else if (playing) actButton('nq-btn', `${ICON.pause}<span>Pause</span>`, () => stopAll());
          else actButton('nq-btn', `${ICON.play}<span>${hifz.k > 0 || hifz.rep > 0 ? 'Go on' : 'Start'}</span>`, () => hifzPlay());
        } else {
          const seg = make('div', 'nq-seg', acts);
          [
            ['say', 'Say it'],
            ['next', 'What comes next?'],
          ].forEach(([id, label]) => {
            const b = button(prefs.test === id ? 'on' : '', seg);
            b.textContent = label;
            tap(b, () => {
              if (prefs.test === id) return;
              prefs.test = id;
              savePrefs();
              sound.ui.tap();
              setMode('test', true);
            });
          });
        }
      }

      tap(prevBtn, () => step(-1));
      tap(nextBtn, () => step(1));
      function step(dir) {
        if (!text) return;
        sound.ui.tap();
        if (mode === 'hifz') {
          const wasPlaying = !!seq;
          stopAll();
          hifz.k = clamp(hifz.k + dir, 0, hifzSteps().length - 1);
          hifz.rep = 0;
          hifz.at = hifzSteps()[hifz.k].from;
          prog(surah).step = hifz.k;
          saveProgress();
          paintHifz();
          if (wasPlaying) hifzPlay();
          return;
        }
        if (mode === 'test' && prefs.test === 'next') {
          stopAll();
          quizAt = clamp(quizAt + dir, 1, text.ar.length - 1);
          paintQuiz(true);
          return;
        }
        stopAll();
        if (mode === 'test') {
          testSay(clamp(pos + dir, 1, lastPos()));
          return;
        }
        setPage(pos + dir);
      }

      // A sideways swipe on the page turns it too.
      let swipe = null;
      let swiped = false;
      on(page, 'pointerdown', (e) => {
        swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
        swiped = false;
      });
      on(page, 'pointerup', (e) => {
        if (!swipe || swipe.id !== e.pointerId) return;
        const dx = e.clientX - swipe.x;
        const dy = e.clientY - swipe.y;
        swipe = null;
        if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.5 && mode !== 'hifz') {
          swiped = true;
          if (!(dx < 0 ? nextBtn : prevBtn).classList.contains('off')) step(dx < 0 ? 1 : -1);
        }
      });
      on(page, 'pointercancel', () => {
        swipe = null;
      });

      // ------------------------------------------------------ read --

      tap(arText, () => {
        if (swiped || !text) return;
        if (mode === 'hifz') return;
        if (seq && seq.kind === 'one') {
          stopAll();
          return;
        }
        stopAll();
        seq = { kind: 'one' };
        paintActs();
        playPage({
          onEnd: () => {
            seq = null;
            paintActs();
          },
        });
      });

      function playAll() {
        if (!text) return;
        stopAll();
        setPage(firstPos());
        seq = { kind: 'all' };
        paintActs();
        const run = () => {
          playPage({
            onEnd: () => {
              if (pos >= lastPos()) {
                seq = null;
                const p = prog(surah);
                if (!p.heard) {
                  p.heard = true;
                  saveProgress();
                  sound.chime(sound.penta(4, 72), { vol: 0.1, dur: 0.8 });
                }
                paintActs();
                return;
              }
              seqLater(() => {
                setPage(pos + 1);
                run();
              }, 420);
            },
          });
        };
        run();
      }

      // -------------------------------------------------- memorise --

      // Each ayah alone (reps times), then joined to the ones before it.
      let stepsCache = null;
      function hifzSteps() {
        if (stepsCache && stepsCache.n === surah) return stepsCache.list;
        const list = [];
        const n = text ? text.ar.length : 0;
        for (let i = 1; i <= n; i++) {
          list.push({ one: true, from: i, to: i });
          if (i > 1) list.push({ one: false, from: 1, to: i });
        }
        stepsCache = { n: surah, list };
        return list;
      }
      const hifz = { k: 0, rep: 0, at: 1 };

      function hifzLoad() {
        const steps = hifzSteps();
        const p = prog(surah);
        hifz.k = clamp(Math.floor(Number(p.step) || 0), 0, steps.length);
        hifz.rep = 0;
        hifz.at = hifz.k < steps.length ? steps[hifz.k].from : 1;
      }

      function paintHifz() {
        const steps = hifzSteps();
        msg.hidden = true;
        if (hifz.k >= steps.length) {
          chip.hidden = true;
          showMsg('done', 'All ayat learned, mashallah', 'Recite it together. When it is known by heart, tap Memorised at the top.');
          paintActs();
          paintDots();
          paintArrows();
          return;
        }
        if (pos !== hifz.at) setPage(hifz.at);
        paintChip();
        paintActs();
        paintDots();
        paintArrows();
      }

      function paintChip() {
        const st = hifzSteps()[hifz.k];
        chip.hidden = !st;
        if (!st) return;
        if (st.one) {
          const reps = prefs.reps;
          const marks = Array.from({ length: reps }, (_, r) => `<i class="${r < hifz.rep || (seq && r === hifz.rep) ? 'on' : ''}"></i>`);
          chip.innerHTML = `<span>Ayah ${st.from}</span>${reps > 1 ? marks.join('') : ''}`;
        } else {
          chip.innerHTML = `<span>Together: ayat ${st.from}\u2013${st.to}</span>`;
        }
      }

      function hifzPlay() {
        const steps = hifzSteps();
        if (hifz.k >= steps.length) return;
        stopAll();
        seq = { kind: 'hifz' };
        const v = VOICES[prefs.voice];
        const go = () => {
          if (!seq || seq.kind !== 'hifz') return;
          setPage(hifz.at);
          paintHifz();
          playPage({
            cue: v.pause,
            onEnd: () => {
              // Alafasy leaves no pause, so wait as long as he took.
              if (v.pause) seqLater(advance, 500);
              else {
                showCue(true);
                const d = Number.isFinite(audio.duration) ? audio.duration : 3;
                seqLater(advance, clamp(d * 1000 * 0.9, 1500, 9000));
              }
            },
          });
        };
        const advance = () => {
          showCue(false);
          const st = steps[hifz.k];
          if (st.one && hifz.rep + 1 < prefs.reps) {
            hifz.rep++;
            go();
            return;
          }
          if (!st.one && hifz.at < st.to) {
            hifz.at++;
            go();
            return;
          }
          // The step is done.
          const p = prog(surah);
          if (!st.one || st.to === 1) p.learned = Math.max(Number(p.learned) || 0, st.to);
          hifz.k++;
          hifz.rep = 0;
          p.step = hifz.k;
          if (hifz.k >= steps.length) {
            p.practised = true;
            saveProgress();
            seq = null;
            sound.chime(sound.penta(4, 72), { vol: 0.12, dur: 0.9 });
            sound.chime(sound.penta(7, 72), { vol: 0.1, dur: 1, when: 0.16 });
            paintHifz();
            return;
          }
          saveProgress();
          if (!st.one || st.to === 1) sound.chime(sound.penta(2, 72), { vol: 0.07, dur: 0.6 });
          hifz.at = steps[hifz.k].from;
          paintHifz();
          seqLater(go, 700);
        };
        go();
      }

      function hifzRestart() {
        stopAll();
        hifz.k = 0;
        hifz.rep = 0;
        hifz.at = 1;
        prog(surah).step = 0;
        saveProgress();
        sound.ui.tap();
        paintHifz();
      }

      // --------------------------------------------------- test me --

      let shown = false;
      let quizAt = 1; // the ayah shown; the child picks the one after it
      let quizDone = false;

      function testSay(p) {
        stopAll();
        setPage(p);
        shown = false;
        cover.hidden = false;
        scroll.style.visibility = 'hidden';
        paintMore();
        coverSay.textContent = 'Listen to the start, then say the rest';
        paintDots();
        paintArrows();
        seqLater(hearStart, 450);
      }

      function hearStart() {
        if (!text || shown) return;
        stopAll();
        const n = words.length;
        let cut = 0.5;
        if (n > 2) {
          const k = Math.max(1, Math.round(n * 0.34));
          cut = words[k - 1].end;
        }
        if (sound.muted()) toast('The sound is off (top right)');
        medal.classList.add('on');
        const [s, a] = audioOf(pos);
        seq = { kind: 'start' };
        playClip(s, a, {
          cut,
          onEnd: () => {
            seq = null;
            medal.classList.remove('on');
            coverSay.textContent = 'Now say the rest of the ayah';
          },
          onFail: audioFailed,
        });
      }
      tap(hearStartBtn, () => {
        sound.ui.tap();
        hearStart();
      });
      tap(showBtn, () => {
        stopAll();
        shown = true;
        cover.hidden = true;
        scroll.style.visibility = '';
        sound.chime(sound.penta(5, 72), { vol: 0.08, dur: 0.6 });
        fitText();
      });

      function shuffle(list) {
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
      }

      /** Two other ayat to choose from: from this surah, else from others kept here. */
      function others(right, not) {
        const seen = new Set([plain(right), plain(not)]);
        const pool = [];
        text.ar.forEach((t) => {
          if (!seen.has(plain(t))) {
            seen.add(plain(t));
            pool.push(t);
          }
        });
        shuffle(pool);
        if (pool.length < 2) {
          for (const n of shuffle(FIRST.filter((k) => k !== surah))) {
            const d = cached(n);
            if (!d) continue;
            const t = d.ar[Math.floor(Math.random() * d.ar.length)];
            if (!seen.has(plain(t))) {
              seen.add(plain(t));
              pool.push(t);
            }
            if (pool.length >= 2) break;
          }
        }
        return pool.slice(0, 2);
      }

      /** The first words of a long ayah are enough to choose it. */
      const opening = (t, max = 7) => {
        const w = t.split(' ');
        return w.length > max ? `${w.slice(0, max).join(' ')} \u2026` : t;
      };

      function paintQuiz(hear) {
        quizDone = false;
        msg.hidden = true;
        quiz.hidden = false;
        medal.hidden = true;
        scroll.style.visibility = 'hidden';
        paintMore();
        const n = text.ar.length;
        quizAt = clamp(quizAt, 1, n - 1);
        pos = quizAt;
        setWords(text.ar[quizAt - 1]);
        quizAr.textContent = opening(text.ar[quizAt - 1], 9);
        const right = text.ar[quizAt];
        const list = shuffle([right, ...others(right, text.ar[quizAt - 1])]);
        choiceBox.innerHTML = '';
        list.forEach((t) => {
          const b = button('nq-choice ar', choiceBox);
          b.textContent = opening(t);
          b.lang = 'ar';
          tap(b, () => choose(b, t === right));
        });
        paintDots();
        paintArrows();
        if (hear) seqLater(hearPrompt, 450);
      }
      function hearPrompt() {
        stopAll();
        seq = { kind: 'one' };
        playClip(surah, quizAt, {
          onEnd: () => {
            seq = null;
          },
          onFail: audioFailed,
        });
      }
      tap(quizHear, hearPrompt);

      function choose(b, right) {
        if (quizDone || b.classList.contains('wrong')) return;
        if (!right) {
          b.classList.add('wrong');
          sound.tone({ freq: 247, type: 'triangle', dur: 0.22, vol: 0.08, echo: 0 });
          animate(b, [{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], {
            duration: 280,
            easing: 'ease-out',
          });
          return;
        }
        quizDone = true;
        b.classList.add('right');
        b.insertAdjacentHTML('afterbegin', `<span style="display:inline-block;vertical-align:middle;margin-left:12px">${ICON.check}</span>`);
        sound.chime(sound.penta(4, 72), { vol: 0.1, dur: 0.7 });
        stopAll();
        const nextAyah = quizAt + 1;
        const after = () => {
          if (mode !== 'test' || prefs.test !== 'next') return;
          if (nextAyah >= text.ar.length) {
            quiz.hidden = true;
            showMsg('done', 'You know the order, mashallah', `Every ayah of ${INFO.get(surah).latin} in its place.`, 'Start again', () => {
              quizAt = 1;
              paintQuiz(true);
            });
            return;
          }
          quizAt = nextAyah;
          paintQuiz();
        };
        seq = { kind: 'one' };
        playClip(surah, nextAyah, {
          onEnd: () => {
            seq = null;
            seqLater(after, 600);
          },
          onFail: () => {
            seq = null;
            seqLater(after, 1200);
          },
        });
      }

      // --------------------------------------------------- modes --

      function setMode(id, force) {
        if (!text) return;
        if (mode === id && !force) return;
        if (!force) sound.ui.tap();
        stopAll();
        mode = id;
        chip.hidden = true;
        cover.hidden = true;
        quiz.hidden = true;
        msg.hidden = true;
        medal.hidden = false;
        scroll.style.visibility = '';
        showCue(false);
        if (mode === 'read') {
          setPage(pos);
        } else if (mode === 'hifz') {
          hifzLoad();
          setPage(hifz.at);
          paintHifz();
        } else if (prefs.test === 'say') {
          testSay(clamp(pos, 1, lastPos()));
        } else {
          quizAt = clamp(pos, 1, Math.max(1, text.ar.length - 1));
          paintQuiz(true);
        }
        paintActs();
        paintArrows();
      }

      function showMsg(kind, title, sub, action, fn) {
        msg.hidden = false;
        msg.innerHTML = '';
        if (kind === 'wait') {
          msg.insertAdjacentHTML(
            'beforeend',
            `<svg class="nq-spin" viewBox="0 0 64 64" aria-hidden="true"><path d="${star8(32, 32, 28)}" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="32" cy="32" r="7" fill="currentColor"/></svg>`,
          );
        } else {
          msg.insertAdjacentHTML(
            'beforeend',
            `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true"><path d="${star8(32, 32, 28)}" fill="${kind === 'done' ? C.saffron : 'none'}" stroke="${kind === 'done' ? C.saffronDeep : C.teal}" stroke-width="3"/></svg>`,
          );
        }
        make('div', 't', msg, title);
        if (sub) make('div', 's', msg, sub);
        if (action) {
          const b = button('nq-btn teal', msg, `${ICON.again}<span>${action}</span>`);
          tap(b, fn);
        }
      }

      // -------------------------------------------------- open / close --

      function openSurah(n) {
        const info = INFO.get(n);
        if (!info) return;
        sound.ui.tap();
        cancel(prefetchTimer);
        prefetchTimer = 0;
        surah = n;
        text = null;
        stepsCache = null;
        mode = 'read';
        pos = 1;
        listView.hidden = true;
        read.hidden = false;
        ctx.setBusy(true);
        chip.hidden = true;
        cover.hidden = true;
        quiz.hidden = true;
        showCue(false);
        scroll.style.visibility = 'hidden';
        paintMore();
        medal.hidden = true;
        dots.innerHTML = '';
        paintTop();
        paintActs();
        prevBtn.classList.add('off');
        nextBtn.classList.add('off');
        fatiha = cached(1);
        const have = cached(n);
        if (have) {
          ready(have);
          return;
        }
        load(n);
      }

      function load(n) {
        if (!navigator.onLine) {
          offline(n);
          return;
        }
        showMsg('wait', `Opening ${INFO.get(n).latin}`, '');
        fetchSurah(n).then(
          (data) => {
            if (!disposed && surah === n && !text) ready(data);
          },
          () => {
            if (!disposed && surah === n && !text) offline(n);
          },
        );
      }

      function offline(n) {
        showMsg('off', 'Connect to the internet to open this surah the first time', 'After that it opens without internet too.', 'Try again', () => {
          sound.ui.tap();
          load(n);
        });
      }
      on(window, 'online', () => {
        if (surah && !text && !inflight.has(surah)) load(surah);
      });

      function ready(data) {
        text = data;
        msg.hidden = true;
        scroll.style.visibility = '';
        medal.hidden = false;
        pos = firstPos();
        // The bismillah's words come from Al-Fatiha: fetch it once if it isn't here.
        if (text.bism && !fatiha && navigator.onLine) {
          fetchSurah(1).then(
            (d) => {
              fatiha = d;
              if (!disposed && text === data && pos === 0 && mode === 'read') setPage(0);
            },
            () => {},
          );
        }
        setPage(pos);
        paintActs();
      }

      function showList() {
        stopAll();
        cancel(memAsk);
        memAsk = 0;
        surah = 0;
        text = null;
        read.hidden = true;
        listView.hidden = false;
        renderList();
        ctx.setBusy(false);
        prefetchSoon();
      }

      ctx.onBack(() => {
        if (!surah) return false;
        sound.ui.back();
        showList();
        return true;
      });

      // ------------------------------------------------ celebration --

      let cele = null;
      function celebrate(info) {
        if (cele) cele.remove();
        const layer = make('div', 'nq-cele', root);
        cele = layer;
        const colours = [C.saffron, C.terra, '#2f5f8f', C.cream, '#b8475a', '#7a4c7c', C.green];
        for (let k = 0; k < 30; k++) {
          const size = 14 + Math.random() * 22;
          const kind = k % 4;
          const colour = colours[k % colours.length];
          let shape = '';
          if (kind === 0) shape = `<path d="${star8(size / 2, size / 2, size / 2)}" fill="${colour}"/>`;
          else if (kind === 1) shape = `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2.4}" fill="${colour}"/>`;
          else if (kind === 2) shape = `<path d="M${size / 2} 0L${size} ${size / 2}L${size / 2} ${size}L0 ${size / 2}Z" fill="${colour}"/>`;
          else shape = `<path d="${star5(size / 2, size / 2, size / 2)}" fill="${colour}"/>`;
          const node = make('div', 'shape', layer);
          node.innerHTML = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${shape}</svg>`;
          const a = (k / 30) * Math.PI * 2 + Math.random() * 0.3;
          const dist = 190 + Math.random() * 260;
          const dx = Math.cos(a) * dist;
          const dy = Math.sin(a) * dist * 0.75;
          const spin = (Math.random() - 0.5) * 300;
          animate(
            node,
            [
              { transform: 'translate(-50%,-50%) translate(0,0) rotate(0deg) scale(.3)', opacity: 1 },
              { transform: `translate(-50%,-50%) translate(${dx * 0.8}px,${dy * 0.8}px) rotate(${spin * 0.7}deg) scale(1)`, opacity: 1, offset: 0.6 },
              { transform: `translate(-50%,-50%) translate(${dx}px,${dy + 40}px) rotate(${spin}deg) scale(.9)`, opacity: 0 },
            ],
            { duration: 1700 + Math.random() * 700, delay: Math.random() * 160, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' },
          );
        }
        const seal = make('div', 'seal', layer);
        seal.innerHTML =
          `<svg viewBox="0 0 300 300" width="300" height="300"><path d="${star8(150, 150, 146)}" fill="${C.saffron}"/>` +
          `<path d="${star8(150, 150, 128)}" fill="none" stroke="${C.saffronInk}" stroke-opacity=".35" stroke-width="2"/></svg>`;
        const label = make('span', '', seal);
        make('b', '', label, 'Mashallah!');
        make('em', '', label, `${info.latin} is memorised`);
        animate(seal, [{ transform: 'scale(.5) rotate(-22deg)', opacity: 0 }, { transform: 'scale(1) rotate(0deg)', opacity: 1 }], {
          duration: 420,
          easing: 'cubic-bezier(.3,1.4,.5,1)',
          fill: 'forwards',
        });
        sound.chime(sound.penta(5, 72), { vol: 0.13, dur: 1.1 });
        sound.chime(sound.penta(7, 72), { vol: 0.11, dur: 1.2, when: 0.14 });
        sound.chime(sound.penta(10, 72), { vol: 0.09, dur: 1.4, when: 0.28 });
        const close = () => {
          if (cele !== layer) return;
          cele = null;
          const fade = animate(layer, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
          fade.finished.then(
            () => layer.remove(),
            () => layer.remove(),
          );
        };
        tap(layer, close);
        later(close, 2800);
      }

      // ----------------------------------------------------- start --

      cue.hidden = true;
      chip.hidden = true;
      cover.hidden = true;
      quiz.hidden = true;
      msg.hidden = true;
      showList();

      return () => {
        disposed = true;
        ac.abort();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        anims.forEach((a) => a.cancel());
        anims.clear();
        fetches.forEach((c) => c.abort());
        fetches.clear();
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        clip = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        offSound();
        root.remove();
        ctx.setBusy(false);
      };
    },
  });
})();

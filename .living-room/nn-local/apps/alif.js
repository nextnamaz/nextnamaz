/*
 * Alif Ba Ta: the Arabic alphabet for small children, the first step towards
 * reading the Quran.
 *
 *   Letters   the 28 letters, in order from the right, as in an Arabic book.
 *   A letter  the letter big, its name, its four forms (alone, at the start,
 *             in the middle, at the end; joined with tatweel), and a word.
 *   Trace it  the letter as a faint guide to follow with a finger. When most
 *             of it is covered, it fills in and says well done.
 *   Harakat   ba with fatha, kasra, damma and sukun: ba, bi, bu, b.
 *   Listen    hear a letter's name and tap the right one of four.
 *
 * Stars per letter, kept in the store: one for looking at it, two once it has
 * been traced, three after tracing it three times. The listening game keeps
 * its own count ('listen') and never touches 'progress'.
 *
 * The letters' names are real recordings of people saying them, streamed when
 * needed and never saved (no internet: a calm note, everything else works):
 *
 *   Lingua Libre, on Wikimedia Commons (upload.wikimedia.org), files named
 *   "LL-Q13955 (ara)-<speaker>-<letter>.wav":
 *     AlNatiq           23 letters   CC0 1.0 (public domain)
 *     Nehaoua           ب د و        CC BY-SA 4.0
 *     Rashed Aljahdali  ز ظ          CC BY 4.0
 *   https://commons.wikimedia.org/wiki/Category:Lingua_Libre_pronunciation-ara
 *   The speaker of each letter is credited on its page.
 *
 * Wikimedia has no recording for the harakat (ba, bi, bu, b) or the example
 * words, so those stay silent. Sound effects are soft and natural only (a
 * tap, a drop of water); no melody, no bells.
 */
(() => {
  'use strict';

  const TATWEEL = String.fromCharCode(0x0640);
  const FATHA = String.fromCharCode(0x064e);
  const DAMMA = String.fromCharCode(0x064f);
  const KASRA = String.fromCharCode(0x0650);
  const SUKUN = String.fromCharCode(0x0652);

  // [letter, its name as the Bosnian sufara says it, note, example word, how it
  // sounds (in Bosnian letters), English, Bosnian, joins the next letter]
  const LETTERS = [
    ['ا', 'Elif', '', 'أَسَد', 'esed', 'lion', 'lav', false],
    ['ب', 'Be', '', 'بَيْت', 'bejt', 'house', 'kuća', true],
    ['ت', 'Te', '', 'تَمْر', 'temr', 'dates', 'hurme', true],
    ['ث', 'Se', '', 'ثَعْلَب', "sa'leb", 'fox', 'lisica', true],
    ['ج', 'Džim', '', 'جَمَل', 'džemel', 'camel', 'deva', true],
    ['ح', 'Ha', 'duboko h, iz grla', 'حِصَان', 'hisan', 'horse', 'konj', true],
    ['خ', 'Hi', '', 'خُبْز', 'hubz', 'bread', 'hljeb', true],
    ['د', 'Dal', '', 'دُبّ', 'dubb', 'bear', 'medvjed', false],
    ['ذ', 'Zel', '', 'ذَهَب', 'zeheb', 'gold', 'zlato', false],
    ['ر', 'Ra', '', 'رُمَّان', 'rumman', 'pomegranate', 'nar', false],
    ['ز', 'Ze', '', 'زَيْتُون', 'zejtun', 'olives', 'masline', false],
    ['س', 'Sin', '', 'سَمَك', 'semek', 'fish', 'riba', true],
    ['ش', 'Šin', '', 'شَمْس', 'šems', 'sun', 'sunce', true],
    ['ص', 'Sad', '', 'صَلَاة', 'salah', 'prayer', 'namaz', true],
    ['ض', 'Dad', '', 'ضَوْء', "dav'", 'light', 'svjetlo', true],
    ['ط', 'Ta', 'debelo t', 'طَائِرَة', "ta'ire", 'aeroplane', 'avion', true],
    ['ظ', 'Za', 'debelo z', 'ظِلّ', 'zill', 'shade', 'hlad', true],
    ['ع', 'Ajn', '', 'عَيْن', "'ajn", 'eye', 'oko', true],
    ['غ', 'Gajn', '', 'غَيْمَة', 'gajme', 'cloud', 'oblak', true],
    ['ف', 'Fe', '', 'فِيل', 'fil', 'elephant', 'slon', true],
    ['ق', 'Kaf', '', 'قَمَر', 'kamer', 'moon', 'mjesec', true],
    ['ك', 'Kef', '', 'كِتَاب', 'kitab', 'book', 'knjiga', true],
    ['ل', 'Lam', '', 'لَيْمُون', 'lejmun', 'lemon', 'limun', true],
    ['م', 'Mim', '', 'مَسْجِد', 'mesdžid', 'mosque', 'džamija', true],
    ['ن', 'Nun', '', 'نَجْمَة', 'nedžme', 'star', 'zvijezda', true],
    ['ه', 'He', 'tanko h', 'هِلَال', 'hilal', 'crescent', 'polumjesec', true],
    ['و', 'Vav', '', 'وَرْدَة', 'verde', 'rose', 'ruža', false],
    ['ي', 'Je', '', 'يَد', 'jed', 'hand', 'ruka', true],
  ].map(([ch, name, note, word, say, en, bs, joins]) => ({ ch, name, note, word, say, en, bs, joins }));

  // Each letter's recording on Commons: [the hash folder, the speaker], in
  // LETTERS order. upload.wikimedia.org/wikipedia/commons/<h0>/<h>/<file>.
  const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/';
  const VOICE = [
    ['a7', 'AlNatiq'], ['8a', 'Nehaoua'], ['eb', 'AlNatiq'], ['b0', 'AlNatiq'], ['bf', 'AlNatiq'], ['6d', 'AlNatiq'], ['1f', 'AlNatiq'],
    ['99', 'Nehaoua'], ['e6', 'AlNatiq'], ['29', 'AlNatiq'], ['15', 'Rashed_Aljahdali'], ['1e', 'AlNatiq'], ['49', 'AlNatiq'], ['92', 'AlNatiq'],
    ['95', 'AlNatiq'], ['fb', 'AlNatiq'], ['6a', 'Rashed_Aljahdali'], ['4d', 'AlNatiq'], ['62', 'AlNatiq'], ['e2', 'AlNatiq'], ['ab', 'AlNatiq'],
    ['40', 'AlNatiq'], ['58', 'AlNatiq'], ['46', 'AlNatiq'], ['d4', 'AlNatiq'], ['09', 'AlNatiq'], ['d0', 'Nehaoua'], ['84', 'AlNatiq'],
  ];
  const LICENCE = { AlNatiq: 'CC0', Nehaoua: 'CC BY-SA 4.0', Rashed_Aljahdali: 'CC BY 4.0' };
  const voiceUrl = (i) => {
    const [h, who] = VOICE[i];
    return `${COMMONS}${h[0]}/${h}/LL-Q13955_%28ara%29-${who}-${encodeURIComponent(LETTERS[i].ch)}.wav`;
  };
  const voiceCredit = (i) => {
    const who = VOICE[i][1];
    return `Glas: ${who.replace('_', ' ')}, Lingua Libre (${LICENCE[who]})`;
  };
  const STALL_MS = 12000;
  /** Bosnian counting: 1 put, 2-4 puta, 5+ puta (11-14 count as 5+). */
  const plural = (n, one, few, many) => {
    const t = n % 10;
    const h = n % 100;
    return t === 1 && h !== 11 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
  };
  const ROUND = 5; // right answers for a full row of stars

  /** Alone, at the start, in the middle, at the end; tatweel shows the joins. */
  const formsOf = (l) =>
    l.joins
      ? [l.ch, l.ch + TATWEEL, TATWEEL + l.ch + TATWEEL, TATWEEL + l.ch]
      : [l.ch, l.ch, TATWEEL + l.ch, TATWEEL + l.ch];
  const FORM_NAMES = ['samostalno', 'na početku', 'u sredini', 'na kraju'];

  const HARAKAT = [
    { mark: FATHA, sound: 'ba', name: 'Fetha', hint: 'crtica iznad: a', colour: '#c4603e' },
    { mark: KASRA, sound: 'bi', name: 'Kesra', hint: 'crtica ispod: i', colour: '#2f6fa0' },
    { mark: DAMMA, sound: 'bu', name: 'Damma', hint: 'mali vav iznad: u', colour: '#3f8f62' },
    { mark: SUKUN, sound: 'b', name: 'Sukun', hint: 'kružić: bez samoglasnika', colour: '#7a4c7c' },
  ];

  const C = {
    bg: '#203b5c',
    cream: '#fbf3e2',
    paper: '#fcf6e8',
    ink: '#291e13',
    muted: '#6c5a45',
    teal: '#1e6b60',
    saffron: '#f2b33d',
    saffronDeep: '#b9821f',
    saffronInk: '#3b2a08',
    green: '#3f8f62',
    terra: '#c4603e',
  };
  const TILES = [
    { bg: '#c4603e', fg: '#fff4e2', edge: '#8f4229' },
    { bg: '#e9ab3c', fg: '#33240a', edge: '#b07a1d' },
    { bg: '#3f8f62', fg: '#fff4e2', edge: '#2a6544' },
    { bg: '#7a4c7c', fg: '#fff4e2', edge: '#563556' },
    { bg: '#f4e7c9', fg: '#291e13', edge: '#cdb98d' },
    { bg: '#b8475a', fg: '#fff4e2', edge: '#85303f' },
  ];

  const TRACE_DONE = 0.72; // share of the letter to cover
  const CELL = 6; // px per coverage cell

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function starPath(cx, cy, R, r, points) {
    let d = '';
    for (let i = 0; i < points * 2; i++) {
      const rad = i % 2 ? r : R;
      const a = -Math.PI / 2 + (i * Math.PI) / points;
      d += `${i ? 'L' : 'M'}${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
    }
    return `${d}Z`;
  }
  const star8 = (cx, cy, R) => starPath(cx, cy, R, R * 0.7654, 8);
  const star5 = (cx, cy, R) => starPath(cx, cy, R, R * 0.47, 5);
  const starIcon = (filled, size) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><path d="${star5(12, 12.6, 10.6)}" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;

  const ICON = {
    left: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
    right:
      '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg>',
    pen: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l1.2-4.6L16.3 4.3a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z"/><path d="M14.5 6l3.5 3.5"/></svg>',
    clear:
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.6h4.6"/></svg>',
    hear: (s = 26) =>
      `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.3 6.3a8 8 0 0 1 0 11.4"/></svg>`,
    ear: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9a5 5 0 0 1 10 0c0 3-2.6 3.8-3.2 6.2-.4 1.7-1.5 3.3-3.3 3.3A2.6 2.6 0 0 1 8 16"/><path d="M10 9.4a2 2 0 0 1 4 0c0 1.2-1 1.6-1.5 2.4"/></svg>',
  };

  // In the catalog, `#nn-catalog button { background: none; border: 0; ... }` outranks
  // any class rule, so the app's own rules are lifted above it (and match
  // just the same outside the catalog).
  const lift = (text) => text.replace(/^\.na-/gm, ':is(#nn-catalog, .na) .na-');

  function css(F, A) {
    return lift(`
.na { position: relative; width: 100%; height: 100%; overflow: hidden; background: ${C.bg}; color: ${C.cream};
  font: 400 20px/1.3 ${F}; user-select: none; -webkit-user-select: none; touch-action: none; -webkit-tap-highlight-color: transparent; }
.na * { box-sizing: border-box; }
:where(.na) button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; outline: none;
  -webkit-tap-highlight-color: transparent; }
.na .ar { font-family: ${A}; direction: rtl; unicode-bidi: isolate; }
.na [hidden] { display: none !important; }
.na-view { position: absolute; inset: 0; }

.na-head { position: absolute; left: 0; right: 0; top: 0; height: 86px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
.na-title { display: flex; align-items: center; gap: 14px; font-weight: 600; font-size: 30px; letter-spacing: -.01em; }
.na-sub { font-size: 17px; color: rgba(251,243,226,.7); }
.na-pill { position: absolute; top: 16px; height: 50px; padding: 0 18px 0 14px; border-radius: 25px; display: inline-flex; align-items: center; gap: 10px;
  font-weight: 600; font-size: 18px; border: 2px solid rgba(251,243,226,.32); color: ${C.cream}; }
.na-pill .ar { font-size: 26px; line-height: 1; }
.na-pill:active { background: rgba(251,243,226,.12); }

.na-tiles { position: absolute; left: 24px; right: 24px; top: 92px; bottom: 18px; display: grid; grid-template-columns: repeat(7, 1fr);
  grid-template-rows: repeat(4, 1fr); gap: 12px; direction: rtl; }
.na-tile { position: relative; border-radius: 18px; background: var(--bg); color: var(--fg); box-shadow: 0 4px 0 var(--edge);
  display: flex; flex-direction: column; align-items: center; justify-content: center; transition: transform .08s, box-shadow .08s; }
.na-tile:active { transform: translateY(3px); box-shadow: 0 1px 0 var(--edge); }
.na-tile .ch { position: absolute; left: 0; right: 0; top: 0; text-align: center; font-size: 50px; line-height: 80px; }
.na-tile .nm { position: absolute; left: 0; right: 0; bottom: 9px; text-align: center; font-weight: 600; font-size: 16px; direction: ltr; }
.na-tile .st { position: absolute; top: 7px; left: 8px; display: flex; gap: 1px; color: var(--fg); opacity: .9; direction: ltr; }
.na-tile .st .no { opacity: .35; }

.na-arrow { position: absolute; top: 262px; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center;
  border: 2px solid rgba(251,243,226,.35); color: ${C.cream}; }
.na-arrow:active { background: rgba(251,243,226,.14); }
.na-arrow.off { opacity: .22; pointer-events: none; }

.na-big { position: absolute; left: 96px; top: 84px; width: 330px; bottom: 26px; color: ${C.ink}; }
.na-big > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.na-big .ch { position: absolute; left: 0; right: 0; top: 70px; text-align: center; font-size: 210px; line-height: 260px; }
.na-big .nm { position: absolute; left: 0; right: 0; top: 332px; text-align: center; font-weight: 600; font-size: 40px; }
.na-big .note { position: absolute; left: 20px; right: 20px; top: 384px; text-align: center; font-size: 16px; color: ${C.muted}; }
.na-big .st { position: absolute; left: 0; right: 0; bottom: 22px; display: flex; justify-content: center; gap: 6px; color: #e39b1b; }
.na-big .st .no { color: #d8c8a4; }

.na-side { position: absolute; left: 452px; right: 96px; top: 84px; bottom: 26px; display: flex; flex-direction: column; gap: 10px; }
.na-label { font-weight: 600; font-size: 17px; color: rgba(251,243,226,.78); }
.na-forms { display: flex; gap: 12px; direction: rtl; }
.na-form { flex: 1; height: 128px; border-radius: 16px; background: ${C.paper}; color: ${C.ink}; display: flex; flex-direction: column;
  align-items: center; justify-content: center; }
.na-form .g { font-size: 60px; line-height: 84px; }
.na-form .l { font-weight: 600; font-size: 15px; color: ${C.muted}; direction: ltr; }
.na-word { height: 132px; border-radius: 16px; background: ${C.paper}; color: ${C.ink}; display: flex; align-items: center; gap: 26px; padding: 0 28px;
  direction: rtl; }
.na-word .w { font-size: 64px; line-height: 1.5; }
.na-word .t { direction: ltr; display: flex; flex-direction: column; gap: 4px; }
.na-word .say { font-weight: 600; font-size: 26px; color: ${C.teal}; }
.na-word .mean { font-size: 19px; color: ${C.muted}; }
.na-go { margin-top: 8px; align-self: flex-start; }

.na-btn { height: 58px; padding: 0 26px; border-radius: 29px; display: inline-flex; align-items: center; justify-content: center; gap: 10px; white-space: nowrap;
  font-weight: 600; font-size: 20px; background: ${C.saffron}; color: ${C.saffronInk}; box-shadow: 0 4px 0 ${C.saffronDeep}; transition: transform .08s, box-shadow .08s; }
.na-btn:active { transform: translateY(3px); box-shadow: 0 1px 0 ${C.saffronDeep}; }
.na-btn.ghost { background: transparent; color: ${C.cream}; border: 2px solid rgba(251,243,226,.4); box-shadow: none; }

.na-pad { position: absolute; left: 96px; right: 96px; top: 82px; bottom: 96px; border-radius: 20px; background: ${C.paper}; overflow: hidden;
  touch-action: none; }
.na-tbar { position: absolute; left: 16px; right: 16px; bottom: 16px; height: 62px; display: flex; align-items: center; justify-content: space-between; }
.na-say { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); padding: 10px 24px; border-radius: 24px; background: ${C.green};
  color: #fff8ea; font-weight: 600; font-size: 24px; white-space: nowrap; pointer-events: none; z-index: 3; display: flex; align-items: center; gap: 12px; }
.na-hint { position: absolute; left: 50%; bottom: 26px; transform: translateX(-50%); padding: 8px 20px; border-radius: 20px; background: ${C.ink};
  color: ${C.cream}; font-weight: 600; font-size: 18px; white-space: nowrap; pointer-events: none; z-index: 3; transition: opacity .25s; }
.na-burst { position: absolute; left: 0; top: 0; pointer-events: none; z-index: 4; }

.na-hcards { position: absolute; left: 60px; right: 60px; top: 100px; bottom: 34px; display: flex; gap: 20px; }
.na-hcard { flex: 1; position: relative; border-radius: 20px; background: ${C.paper}; color: ${C.ink}; overflow: hidden;
  display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding-bottom: 26px; }
.na-hcard::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 10px; background: var(--c); }
.na-hcard .g { font-size: 140px; line-height: 220px; }
.na-hcard .s { font-weight: 600; font-size: 46px; color: var(--c); line-height: 1.1; }
.na-hcard .n { font-weight: 600; font-size: 21px; margin-top: 8px; }
.na-hcard .h { font-size: 16px; color: ${C.muted}; text-align: center; padding: 4px 16px 0; min-height: 44px; }

.na-big .nm { display: flex; align-items: center; justify-content: center; gap: 10px; }
.na-big .nm svg { color: ${C.teal}; }
.na-big.on .ch { color: ${C.teal}; }
.na-credit { position: absolute; right: 96px; bottom: 6px; font-size: 12px; color: rgba(251,243,226,.5); pointer-events: none; }
.na-toast { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); padding: 10px 22px; border-radius: 22px; background: ${C.ink};
  color: ${C.cream}; font-weight: 600; font-size: 19px; white-space: nowrap; pointer-events: none; z-index: 6; transition: opacity .3s; }

.na-lstars { position: absolute; left: 0; right: 0; top: 96px; display: flex; justify-content: center; gap: 10px; color: ${C.saffron}; }
.na-lstars .no { color: rgba(251,243,226,.22); }
.na-hearbtn { position: absolute; left: 56px; top: 210px; width: 150px; height: 150px; border-radius: 50%; background: ${C.saffron}; color: ${C.saffronInk};
  box-shadow: 0 6px 0 ${C.saffronDeep}; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
  font-weight: 600; font-size: 18px; transition: transform .08s, box-shadow .08s; }
.na-hearbtn:active { transform: translateY(4px); box-shadow: 0 2px 0 ${C.saffronDeep}; }
.na-hearbtn.on { background: #f6c869; }
.na-choices { position: absolute; left: 250px; right: 56px; top: 150px; bottom: 56px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; direction: rtl; }
.na-choice { position: relative; border-radius: 22px; background: ${C.paper}; color: ${C.ink}; box-shadow: 0 5px 0 #cdb98d;
  display: flex; align-items: center; justify-content: center; transition: transform .08s, box-shadow .08s, background .2s, opacity .2s; }
.na-choice:active { transform: translateY(3px); box-shadow: 0 2px 0 #cdb98d; }
.na-choice .ch { font-size: 130px; line-height: 1; padding-bottom: 20px; }
.na-choice.ok { background: ${C.green}; color: #fff8ea; box-shadow: 0 5px 0 #2a6544; }
.na-choice.no { opacity: .35; }
.na-choice .nm { position: absolute; left: 0; right: 0; bottom: 14px; text-align: center; font-weight: 600; font-size: 22px; direction: ltr; }
.na-off { position: absolute; left: 200px; right: 200px; top: 190px; padding: 34px 30px; border-radius: 22px; background: ${C.paper}; color: ${C.ink};
  display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center; z-index: 5; }
.na-off .t { font-weight: 600; font-size: 26px; }
.na-off .s { font-size: 18px; color: ${C.muted}; }
`);
  }

  // A sound must never stop a tap from doing its work: a failing sound is skipped.
  function safeSound(s) {
    const quiet = (fn) =>
      typeof fn === 'function'
        ? (...a) => {
            try {
              return fn(...a);
            } catch {
              return undefined;
            }
          }
        : fn;
    const ui = {};
    Object.keys(s.ui || {}).forEach((k) => {
      ui[k] = quiet(s.ui[k]);
    });
    return { ...s, tone: quiet(s.tone), noise: quiet(s.noise), chime: quiet(s.chime), arp: quiet(s.arp), ui };
  }

  NNApps.register({
    id: 'alif',
    mount(el, ctx) {
      const { palette, store, kit } = ctx;
      const sound = safeSound(ctx.sound);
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

      const make = (tag, cls, parent, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        if (parent) parent.appendChild(n);
        return n;
      };
      const handlers = new WeakMap();
      const button = (cls, parent, html, fn) => {
        const b = make('button', cls, parent);
        b.type = 'button';
        if (html) b.innerHTML = html;
        if (fn) handlers.set(b, fn);
        return b;
      };

      const root = make('div', 'na', el);
      make('style', '', root).textContent = css(palette.font, palette.arabic);
      on(root, 'contextmenu', (e) => e.preventDefault());
      // One click listener: the views are redrawn often.
      on(root, 'click', (e) => {
        for (let n = e.target; n && n !== root; n = n.parentNode) {
          const fn = handlers.get(n);
          if (fn) {
            fn(e);
            return;
          }
        }
      });

      // ------------------------------------------------- the voice --

      // One <audio> per letter, made the first time that letter is heard and
      // kept, so hearing it again costs no download (Wikimedia limits how
      // often one device may ask). Nothing is fetched ahead of time. A letter
      // that failed (offline, or "too many requests") is forgotten, so the
      // next tap tries once more; nothing retries by itself. While a letter
      // plays the screen is busy, so the launcher never closes mid-word.
      const players = new Map(); // url -> HTMLAudioElement
      let clip = null; // { i, audio, onEnd, onFail, stall, started }
      let speaking = false;
      const offSound = sound.onChange((m) => {
        players.forEach((a) => {
          a.muted = m;
        });
      });

      function playerFor(url) {
        let a = players.get(url);
        if (a) return a;
        a = new Audio();
        a.preload = 'auto';
        a.src = url;
        on(a, 'playing', () => {
          if (!clip || clip.audio !== a) return;
          clip.started = true;
          cancel(clip.stall);
        });
        on(a, 'ended', () => {
          const c = clip;
          if (!c || c.audio !== a) return;
          hush();
          if (c.onEnd) c.onEnd();
        });
        on(a, 'error', () => {
          if (players.get(url) === a) players.delete(url);
          if (clip && clip.audio === a && !disposed) failed(clip);
        });
        players.set(url, a);
        return a;
      }

      function setSpeaking(v) {
        if (speaking === v) return;
        speaking = v;
        ctx.setBusy(speaking || view !== 'grid');
        big.classList.toggle('on', speaking && view === 'letter');
        hearBtn.classList.toggle('on', speaking && view === 'listen');
      }

      /** Says letter i's name. onEnd after it, onFail if it can't be heard. */
      function speak(i, opts = {}) {
        hush();
        const url = voiceUrl(i);
        const audio = playerFor(url);
        const c = { i, audio, url, ...opts, started: false, stall: 0 };
        clip = c;
        audio.muted = sound.muted();
        if (audio.readyState > 0) audio.currentTime = 0;
        c.stall = later(() => {
          if (clip === c && !c.started) {
            // Give up on this download; a fresh try only when asked again.
            if (players.get(url) === audio) players.delete(url);
            failed(c);
            audio.removeAttribute('src');
            audio.load();
          }
        }, STALL_MS);
        const p = audio.play();
        if (p && p.catch) {
          p.catch((err) => {
            if (clip === c && !(err && err.name === 'AbortError')) failed(c);
          });
        }
        setSpeaking(true);
        if (sound.muted()) toast('Zvuk je isključen (gore desno)');
      }
      /** Stops the voice without telling anyone. */
      function hush() {
        const c = clip;
        clip = null;
        if (c) {
          cancel(c.stall);
          if (!c.audio.paused) c.audio.pause();
        }
        setSpeaking(false);
      }
      function failed(c) {
        if (clip !== c) return;
        hush();
        if (c.onFail) c.onFail();
        else toast(navigator.onLine ? 'Glas se sad ne može pustiti. Probaj malo kasnije.' : 'Za slušanje harfova treba internet');
      }
      on(document, 'visibilitychange', () => {
        if (document.hidden) hush();
      });

      let toastNode = null;
      let toastTimer = 0;
      function toast(text) {
        if (!toastNode) toastNode = make('div', 'na-toast', root);
        toastNode.textContent = text;
        toastNode.style.opacity = '1';
        cancel(toastTimer);
        toastTimer = later(() => {
          toastNode.style.opacity = '0';
        }, 2600);
      }

      /** A drop of water: the only "well done" sound, soft and short. */
      const drop = () => {
        sound.tone({ freq: 1250, glide: 480, dur: 0.14, vol: 0.12, attack: 0.004, echo: 0.12 });
        sound.tone({ freq: 2100, glide: 1200, dur: 0.06, vol: 0.035, when: 0.035, echo: 0 });
      };

      // ------------------------------------------------------ progress --

      const progress = (() => {
        const p = store.get('progress', null);
        return p && typeof p === 'object' ? p : {};
      })();
      const rec = (i) => {
        const r = progress[i] && typeof progress[i] === 'object' ? progress[i] : {};
        progress[i] = r;
        return r;
      };
      const starsOf = (i) => {
        const r = progress[i] || {};
        const traced = Number(r.traced) || 0;
        return (r.seen ? 1 : 0) + (traced >= 1 ? 1 : 0) + (traced >= 3 ? 1 : 0);
      };
      const save = () => store.set('progress', progress);
      const starRow = (n, size) => [0, 1, 2].map((k) => `<span class="${k < n ? '' : 'no'}">${starIcon(k < n, size)}</span>`).join('');

      // ----------------------------------------------------- the grid --

      const gridView = make('div', 'na-view', root);
      const head = make('div', 'na-head', gridView);
      const title = make('div', 'na-title', head);
      title.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24"><path d="${star8(12, 12, 10.5)}" fill="${C.saffron}"/></svg><span>Sufara</span><svg viewBox="0 0 24 24" width="24" height="24"><path d="${star8(12, 12, 10.5)}" fill="${C.saffron}"/></svg>`;
      make('div', 'na-sub', head, 'Dodirni harf');
      const harakatBtn = button('na-pill', gridView, '', () => openHarakat());
      harakatBtn.style.left = '80px';
      make('span', 'ar', harakatBtn, `ب${FATHA} ب${KASRA} ب${DAMMA}`);
      make('span', '', harakatBtn, 'Hareketi');
      const listenBtn = button('na-pill', gridView, `${ICON.ear}<span>Slušaj i pronađi</span>`, () => openListen());
      listenBtn.style.right = '150px';
      const tiles = make('div', 'na-tiles', gridView);

      function renderGrid() {
        tiles.innerHTML = '';
        LETTERS.forEach((l, i) => {
          const look = TILES[i % TILES.length];
          const t = button('na-tile', tiles, '', () => openLetter(i));
          t.style.setProperty('--bg', look.bg);
          t.style.setProperty('--fg', look.fg);
          t.style.setProperty('--edge', look.edge);
          const ch = make('div', 'ch ar', t, l.ch);
          ch.lang = 'ar';
          make('div', 'nm', t, l.name);
          const n = starsOf(i);
          if (n) make('div', 'st', t).innerHTML = starRow(n, 13);
        });
      }

      // --------------------------------------------------- one letter --

      const letterView = make('div', 'na-view', root);
      const letterHead = make('div', 'na-head', letterView);
      const letterCount = make('div', 'na-sub', letterHead);
      const big = make('div', 'na-big', letterView);
      big.innerHTML =
        '<svg viewBox="0 0 330 490" preserveAspectRatio="none" aria-hidden="true">' +
        `<path d="M0,478 L0,104 C0,62 92,38 165,3 C238,38 330,62 330,104 L330,478 Q330,490 318,490 L12,490 Q0,490 0,478 Z" fill="${C.paper}"/>` +
        '<path d="M11,479 L11,107 C11,70 98,48 165,16 C232,48 319,70 319,107 L319,479 Z" fill="none" stroke="#e6d6ad" stroke-width="1.6" vector-effect="non-scaling-stroke"/>' +
        `<path d="${star8(165, 52, 13)}" fill="${C.terra}"/>` +
        '</svg>';
      const bigCh = make('div', 'ch ar', big);
      bigCh.lang = 'ar';
      const bigName = make('div', 'nm', big);
      const bigNote = make('div', 'note', big);
      const bigStars = make('div', 'st', big);
      handlers.set(big, () => speak(cur));
      const credit = make('div', 'na-credit', letterView);

      const side = make('div', 'na-side', letterView);
      make('div', 'na-label', side, 'Četiri oblika: kako se spaja u riječi');
      const forms = make('div', 'na-forms', side);
      const formNodes = FORM_NAMES.map((name) => {
        const f = make('div', 'na-form', forms);
        const g = make('div', 'g ar', f);
        g.lang = 'ar';
        make('div', 'l', f, name);
        handlers.set(f, () => {
          sound.ui.tap();
          animate(f, [{ transform: 'translateY(0)' }, { transform: 'translateY(-6px)' }, { transform: 'translateY(0)' }], { duration: 240, easing: 'ease-out' });
        });
        return g;
      });
      make('div', 'na-label', side, 'Riječ s ovim harfom');
      const word = make('div', 'na-word', side);
      const wordAr = make('div', 'w ar', word);
      wordAr.lang = 'ar';
      const wordT = make('div', 't', word);
      const wordSay = make('div', 'say', wordT);
      const wordMean = make('div', 'mean', wordT);
      button('na-btn na-go', side, `${ICON.pen}<span>Piši prstom</span>`, () => openTrace());

      const prevBtn = button('na-arrow', root, ICON.left, () => turn(-1));
      prevBtn.style.left = '18px';
      const nextBtn = button('na-arrow', root, ICON.right, () => turn(1));
      nextBtn.style.right = '18px';

      let view = 'grid';
      let cur = 0;

      function paintLetter() {
        const l = LETTERS[cur];
        letterCount.textContent = `Harf ${cur + 1} od ${LETTERS.length}`;
        bigCh.textContent = l.ch;
        bigName.innerHTML = '';
        make('span', '', bigName, l.name);
        bigName.insertAdjacentHTML('beforeend', ICON.hear(30));
        bigNote.textContent = l.note;
        credit.textContent = voiceCredit(cur);
        bigStars.innerHTML = starRow(starsOf(cur), 30);
        formsOf(l).forEach((f, k) => {
          formNodes[k].textContent = f;
        });
        wordAr.textContent = l.word;
        wordSay.textContent = l.say;
        wordMean.textContent = l.bs;
      }

      function paintArrows() {
        const show = view === 'letter' || view === 'trace';
        prevBtn.hidden = !show;
        nextBtn.hidden = !show;
        prevBtn.classList.toggle('off', cur <= 0);
        nextBtn.classList.toggle('off', cur >= LETTERS.length - 1);
      }

      function turn(dir) {
        const to = clamp(cur + dir, 0, LETTERS.length - 1);
        if (to === cur) return;
        sound.ui.tap();
        cur = to;
        hush();
        if (view === 'trace') {
          seeLetter();
          startTrace();
        } else {
          seeLetter();
          paintLetter();
          speak(cur);
        }
        paintArrows();
      }

      function seeLetter() {
        const r = rec(cur);
        if (!r.seen) {
          r.seen = true;
          save();
        }
      }

      // ---------------------------------------------------- tracing --

      const traceView = make('div', 'na-view', root);
      const traceHead = make('div', 'na-head', traceView);
      const traceTitle = make('div', 'na-title', traceHead);
      const traceSub = make('div', 'na-sub', traceHead, 'Prstom prati harf');
      const pad = make('div', 'na-pad', traceView);
      const tbar = make('div', 'na-tbar', traceView);
      button('na-btn ghost', tbar, `${ICON.clear}<span>Ispočetka</span>`, () => {
        sound.ui.tap();
        startTrace();
      });
      const tright = make('div', '', tbar);
      tright.style.cssText = 'display:flex;gap:14px;';
      const againBtn = button('na-btn ghost', tright, `${ICON.pen}<span>Opet</span>`, () => {
        sound.ui.tap();
        startTrace();
      });
      const nextLetterBtn = button('na-btn', tright, `<span>Sljedeći harf</span>${ICON.right}`, () => turn(1));
      const doneSay = make('div', 'na-say', traceView);
      const hint = make('div', 'na-hint', traceView);

      let fc = null; // the tracing canvas, made the first time it is needed
      let PW = 0;
      let PH = 0;
      let glyph = null; // { size, x, y }
      let mask = null; // 1 on the letter, 2 near it, 0 away
      let painted = null;
      let cols = 0;
      let rows = 0;
      let total = 0;
      let covered = 0;
      let outside = 0;
      let brush = 40;
      let traced = false;
      const pointers = new Map();
      const look = () => TILES[cur % TILES.length];

      function ensureCanvas() {
        if (fc) return;
        fc = kit.fitCanvas(pad, (w, h) => {
          PW = w;
          PH = h;
          if (view === 'trace') startTrace(true);
        });
        on(fc.canvas, 'pointerdown', down);
        on(fc.canvas, 'pointermove', move);
        on(fc.canvas, 'pointerup', up);
        on(fc.canvas, 'pointercancel', up);
      }

      const font = (size) => `${size}px ${palette.arabic}`;

      /** Where the letter sits: centred on its ink, as big as the pad allows. */
      function placeGlyph(g) {
        const ch = LETTERS[cur].ch;
        let size = Math.min(PH * 0.82, PW * 0.6);
        g.textAlign = 'left';
        g.textBaseline = 'alphabetic';
        g.direction = 'rtl';
        g.font = font(size);
        let m = g.measureText(ch);
        let inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
        let inkW = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
        const scale = Math.min((PH * 0.74) / Math.max(1, inkH), (PW * 0.62) / Math.max(1, inkW), 1.6);
        size *= scale;
        g.font = font(size);
        m = g.measureText(ch);
        inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
        inkW = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
        const x = PW / 2 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2;
        const y = PH / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
        return { size, x, y, ink: Math.min(inkW, inkH) };
      }

      function drawGuide(fill) {
        const g = fc.ctx;
        const ch = LETTERS[cur].ch;
        g.clearRect(0, 0, PW, PH);
        // A few faint baseline rules, like a writing book.
        g.strokeStyle = 'rgba(41,30,19,.07)';
        g.lineWidth = 2;
        for (let k = 1; k <= 3; k++) {
          const y = Math.round((PH * k) / 4) + 0.5;
          g.beginPath();
          g.moveTo(24, y);
          g.lineTo(PW - 24, y);
          g.stroke();
        }
        g.font = font(glyph.size);
        g.textAlign = 'left';
        g.textBaseline = 'alphabetic';
        g.direction = 'rtl';
        g.fillStyle = fill || 'rgba(41,30,19,.09)';
        g.fillText(ch, glyph.x, glyph.y);
        if (!fill) {
          g.setLineDash([10, 9]);
          g.lineWidth = 2.5;
          g.strokeStyle = 'rgba(41,30,19,.38)';
          g.strokeText(ch, glyph.x, glyph.y);
          g.setLineDash([]);
        }
      }

      function buildMask() {
        cols = Math.ceil(PW / CELL);
        rows = Math.ceil(PH / CELL);
        const c = document.createElement('canvas');
        c.width = cols;
        c.height = rows;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.scale(1 / CELL, 1 / CELL);
        g.font = font(glyph.size);
        g.textAlign = 'left';
        g.textBaseline = 'alphabetic';
        g.direction = 'rtl';
        g.fillStyle = '#000';
        g.fillText(LETTERS[cur].ch, glyph.x, glyph.y);
        const data = g.getImageData(0, 0, cols, rows).data;
        mask = new Uint8Array(cols * rows);
        total = 0;
        for (let i = 0; i < cols * rows; i++) {
          if (data[i * 4 + 3] > 90) {
            mask[i] = 1;
            total++;
          }
        }
        // Near the letter counts as on it, for the "stay on the letter" hint.
        const near = Math.ceil(brush / CELL);
        const ring = new Uint8Array(cols * rows);
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            if (mask[y * cols + x] !== 1) continue;
            for (let dy = -near; dy <= near; dy++) {
              const yy = y + dy;
              if (yy < 0 || yy >= rows) continue;
              for (let dx = -near; dx <= near; dx++) {
                const xx = x + dx;
                if (xx >= 0 && xx < cols) ring[yy * cols + xx] = 1;
              }
            }
          }
        }
        for (let i = 0; i < cols * rows; i++) if (!mask[i] && ring[i]) mask[i] = 2;
        painted = new Uint8Array(cols * rows);
        covered = 0;
        outside = 0;
      }

      function startTrace(quiet) {
        if (!fc || !PW || !PH) return;
        pointers.clear();
        traced = false;
        const l = LETTERS[cur];
        traceTitle.innerHTML = '';
        make('span', '', traceTitle, `Harf ${l.name}`);
        const t = make('span', 'ar', traceTitle, l.ch);
        t.style.fontSize = '34px';
        traceSub.textContent = 'Prstom prati harf';
        glyph = placeGlyph(fc.ctx);
        brush = clamp(glyph.size * 0.13, 30, 54);
        buildMask();
        drawGuide();
        doneSay.hidden = true;
        hint.style.opacity = '0';
        againBtn.hidden = true;
        nextLetterBtn.hidden = true;
        if (!quiet) paintArrows();
      }

      function stamp(x, y) {
        const r = brush / 2;
        const r2 = (r / CELL) ** 2;
        const cx = x / CELL;
        const cy = y / CELL;
        const x0 = Math.max(0, Math.floor(cx - r / CELL));
        const x1 = Math.min(cols - 1, Math.ceil(cx + r / CELL));
        const y0 = Math.max(0, Math.floor(cy - r / CELL));
        const y1 = Math.min(rows - 1, Math.ceil(cy + r / CELL));
        for (let yy = y0; yy <= y1; yy++) {
          for (let xx = x0; xx <= x1; xx++) {
            const dx = xx + 0.5 - cx;
            const dy = yy + 0.5 - cy;
            if (dx * dx + dy * dy > r2) continue;
            const i = yy * cols + xx;
            if (painted[i]) continue;
            painted[i] = 1;
            if (mask[i] === 1) covered++;
            else if (mask[i] === 0) outside++;
          }
        }
      }

      function line(a, b) {
        const g = fc.ctx;
        g.strokeStyle = look().bg === '#f4e7c9' ? C.terra : look().bg;
        g.lineWidth = brush;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        const n = Math.max(1, Math.ceil(d / (CELL * 0.8)));
        for (let k = 1; k <= n; k++) stamp(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n);
      }

      const at = (e) => {
        const r = fc.canvas.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };

      function down(e) {
        if (traced || view !== 'trace') return;
        e.preventDefault();
        try {
          fc.canvas.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        const p = at(e);
        pointers.set(e.pointerId, p);
        if (pointers.size === 1) sound.tone({ freq: 660, dur: 0.06, vol: 0.05, echo: 0 });
        line(p, p);
      }
      function move(e) {
        const last = pointers.get(e.pointerId);
        if (!last || traced) return;
        const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        let prev = last;
        for (const ev of list.length ? list : [e]) {
          const p = at(ev);
          line(prev, p);
          prev = p;
        }
        pointers.set(e.pointerId, prev);
      }
      function up(e) {
        if (!pointers.has(e.pointerId)) return;
        pointers.delete(e.pointerId);
        if (traced || pointers.size) return;
        check();
      }

      let hintTimer = 0;
      function check() {
        const share = total ? covered / total : 0;
        if (share >= TRACE_DONE && outside <= total * 1.2) {
          success();
          return;
        }
        if (outside > total * 1.2) {
          // Mostly off the letter: say so kindly, and give a clean page.
          hint.textContent = 'Pokušaj ostati na harfu';
          hint.style.opacity = '1';
          cancel(hintTimer);
          hintTimer = later(() => {
            hint.style.opacity = '0';
            if (view === 'trace' && !traced && !pointers.size) startTrace(true);
          }, 1800);
        }
      }

      function success() {
        traced = true;
        pointers.clear();
        const r = rec(cur);
        r.seen = true;
        r.traced = (Number(r.traced) || 0) + 1;
        save();
        drawGuide(look().bg === '#f4e7c9' ? C.terra : look().bg);
        const n = starsOf(cur);
        doneSay.hidden = false;
        doneSay.innerHTML = `<span>Bravo!</span><span style="display:flex;gap:4px;color:${C.saffron}">${starRow(n, 26)}</span>`;
        animate(doneSay, [{ transform: 'translateX(-50%) scale(.6)', opacity: 0 }, { transform: 'translateX(-50%) scale(1)', opacity: 1 }], {
          duration: 320,
          easing: 'cubic-bezier(.3,1.4,.5,1)',
        });
        traceSub.textContent = r.traced === 1 ? 'Prvi put napisano!' : `Napisano ${r.traced} ${plural(r.traced, 'put', 'puta', 'puta')}`;
        againBtn.hidden = false;
        nextLetterBtn.hidden = cur >= LETTERS.length - 1;
        burst();
        drop();
        // Then the letter says its name.
        const said = cur;
        later(() => {
          if (view === 'trace' && traced && cur === said) speak(said);
        }, 380);
      }

      /** A handful of flat shapes thrown from the letter. */
      function burst(from = pad) {
        const box = from.getBoundingClientRect();
        const rootBox = root.getBoundingClientRect();
        const ox = box.left - rootBox.left + box.width / 2;
        const oy = box.top - rootBox.top + box.height / 2;
        const colours = [C.saffron, C.terra, C.green, '#2f6fa0', '#b8475a', '#7a4c7c'];
        for (let k = 0; k < 18; k++) {
          const size = 14 + Math.random() * 16;
          const colour = colours[k % colours.length];
          const node = make('div', 'na-burst', root);
          const shape = k % 2 ? `<path d="${star8(size / 2, size / 2, size / 2)}" fill="${colour}"/>` : `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2.3}" fill="${colour}"/>`;
          node.innerHTML = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${shape}</svg>`;
          const a = (k / 18) * Math.PI * 2 + Math.random() * 0.4;
          const dist = 150 + Math.random() * 170;
          const dx = Math.cos(a) * dist;
          const dy = Math.sin(a) * dist * 0.8;
          const anim = animate(
            node,
            [
              { transform: `translate(${ox - size / 2}px,${oy - size / 2}px) scale(.3)`, opacity: 1 },
              { transform: `translate(${ox - size / 2 + dx}px,${oy - size / 2 + dy}px) rotate(${(Math.random() - 0.5) * 240}deg) scale(1)`, opacity: 0 },
            ],
            { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' },
          );
          anim.finished.then(
            () => node.remove(),
            () => node.remove(),
          );
        }
      }

      // ---------------------------------------------------- harakat --

      const harakatView = make('div', 'na-view', root);
      const hHead = make('div', 'na-head', harakatView);
      make('div', 'na-title', hHead, 'Hareketi: male oznake');
      make('div', 'na-sub', hHead, 'Govore nam kako se harf čita');
      const hCards = make('div', 'na-hcards', harakatView);
      HARAKAT.forEach((h) => {
        const card = make('div', 'na-hcard', hCards);
        card.style.setProperty('--c', h.colour);
        const g = make('div', 'g ar', card, `ب${h.mark}`);
        g.lang = 'ar';
        make('div', 's', card, h.sound);
        make('div', 'n', card, h.name);
        make('div', 'h', card, h.hint);
        handlers.set(card, () => {
          sound.ui.tap();
          animate(g, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
        });
      });

      // ------------------------------------------- listen and find --

      const listenView = make('div', 'na-view', root);
      const lHead = make('div', 'na-head', listenView);
      make('div', 'na-title', lHead, 'Slušaj i pronađi');
      const lSub = make('div', 'na-sub', lHead, 'Koji harf čuješ?');
      const lStars = make('div', 'na-lstars', listenView);
      const hearBtn = button('na-hearbtn', listenView, `${ICON.hear(54)}<span>Opet</span>`, () => {
        if (target >= 0) speak(target, { onFail: listenOffline });
      });
      const choiceBox = make('div', 'na-choices', listenView);
      const offBox = make('div', 'na-off', listenView);
      offBox.hidden = true;
      const offTitle = make('div', 't', offBox);
      const offText = make('div', 's', offBox);
      button('na-btn', offBox, `${ICON.clear}<span>Pokušaj opet</span>`, () => {
        sound.ui.tap();
        offBox.hidden = true;
        ask();
      });

      let target = -1;
      let lastTarget = -1;
      let rightInRow = 0;
      let locked = false;
      let askTimer = 0;
      const listenStats = (() => {
        const s = store.get('listen', null);
        return s && typeof s === 'object' ? s : {};
      })();

      const shuffle = (list) => {
        for (let k = list.length - 1; k > 0; k--) {
          const j = Math.floor(Math.random() * (k + 1));
          [list[k], list[j]] = [list[j], list[k]];
        }
        return list;
      };

      function paintLStars() {
        lStars.innerHTML = Array.from({ length: ROUND }, (_, k) => `<span class="${k < rightInRow ? '' : 'no'}">${starIcon(k < rightInRow, 34)}</span>`).join('');
      }

      /** A new question: one letter to hear and four to choose from. */
      function ask() {
        cancel(askTimer);
        locked = false;
        do target = Math.floor(Math.random() * LETTERS.length);
        while (target === lastTarget);
        lastTarget = target;
        const picks = new Set([target]);
        while (picks.size < 4) picks.add(Math.floor(Math.random() * LETTERS.length));
        choiceBox.innerHTML = '';
        shuffle([...picks]).forEach((i) => {
          const b = button('na-choice', choiceBox, '', () => choose(i, b));
          const ch = make('div', 'ch ar', b, LETTERS[i].ch);
          ch.lang = 'ar';
        });
        lSub.textContent = 'Koji harf čuješ?';
        paintLStars();
        askTimer = later(() => speak(target, { onFail: listenOffline }), 350);
      }

      function choose(i, node) {
        if (locked || node.classList.contains('no')) return;
        if (i === target) {
          locked = true;
          node.classList.add('ok');
          make('div', 'nm', node, LETTERS[i].name);
          drop();
          rightInRow++;
          paintLStars();
          listenStats.right = (Number(listenStats.right) || 0) + 1;
          store.set('listen', listenStats);
          if (rightInRow >= ROUND) {
            lSub.textContent = 'Bravo! Cijeli red zvjezdica';
            burst(lStars);
            askTimer = later(() => {
              rightInRow = 0;
              ask();
            }, 2600);
          } else {
            lSub.textContent = `Tačno, to je ${LETTERS[i].name}!`;
            askTimer = later(ask, 1500);
          }
          return;
        }
        // Not this one: it fades, and the letter is said once more.
        sound.tone({ freq: 230, type: 'sine', dur: 0.16, vol: 0.08, echo: 0 });
        node.classList.add('no');
        animate(node, [{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], {
          duration: 260,
          easing: 'ease-out',
        });
        lSub.textContent = 'Poslušaj ponovo';
        cancel(askTimer);
        askTimer = later(() => speak(target, { onFail: listenOffline }), 450);
      }

      /** The voice couldn't be heard: say so calmly, and wait for a tap. */
      function listenOffline() {
        cancel(askTimer);
        if (navigator.onLine) {
          offTitle.textContent = 'Glas se sad ne može pustiti';
          offText.textContent = 'Probaj malo kasnije. Do tada možeš pisati prstom.';
        } else {
          offTitle.textContent = 'Za slušanje treba internet';
          offText.textContent = 'Harfove izgovaraju pravi ljudi, a njihovi glasovi stižu preko interneta. Pisanje prstom radi i bez njega.';
        }
        offBox.hidden = false;
      }

      // ------------------------------------------------- navigation --

      function show(v) {
        hush();
        cancel(askTimer);
        view = v;
        gridView.hidden = v !== 'grid';
        letterView.hidden = v !== 'letter';
        traceView.hidden = v !== 'trace';
        harakatView.hidden = v !== 'harakat';
        listenView.hidden = v !== 'listen';
        ctx.setBusy(v !== 'grid');
        paintArrows();
      }

      function openGrid() {
        renderGrid();
        show('grid');
      }
      function openLetter(i) {
        cur = i;
        seeLetter();
        paintLetter();
        show('letter');
        speak(i);
      }
      function openTrace() {
        sound.ui.tap();
        show('trace');
        ensureCanvas();
        startTrace();
      }
      function openHarakat() {
        sound.ui.tap();
        show('harakat');
      }
      function openListen() {
        sound.ui.tap();
        rightInRow = 0;
        offBox.hidden = true;
        show('listen');
        ask();
      }

      ctx.onBack(() => {
        if (view === 'grid') return false;
        sound.ui.tap();
        if (view === 'trace') {
          paintLetter();
          show('letter');
        } else openGrid();
        return true;
      });

      openGrid();

      return () => {
        disposed = true;
        ac.abort();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        anims.forEach((a) => a.cancel());
        anims.clear();
        clip = null;
        players.forEach((a) => {
          a.pause();
          a.removeAttribute('src');
          a.load();
        });
        players.clear();
        offSound();
        if (fc) fc.dispose();
        fc = null;
        root.remove();
        ctx.setBusy(false);
      };
    },
  });
})();

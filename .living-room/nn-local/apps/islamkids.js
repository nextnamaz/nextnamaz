/*
 * Watch: Quran & stories. Islamic videos for small children: short surahs
 * recited slowly to repeat, stories of the prophets, manners and duas, and
 * a shelf in Bosnian. One shelf shows at a time; a tap plays the video full
 * screen inside the app, with a big Back and a Next.
 *
 * Every video below was chosen by hand and checked on 2026-12-12:
 *   - oEmbed answered 200 (the video exists and may be embedded), and
 *   - played in Chromium through the YouTube iframe API from a local page,
 *     reaching state 1 (playing) with no error 100/101/150.
 * Halal-friendly: no musical instruments. Each item notes why it qualifies:
 * pure recitation, pure speech, or a channel or description that says no
 * music / vocals only. Speech and recitation picks with no written "no
 * music" were also checked as a spectrogram of a stretch of their sound:
 * one voice with true silences between phrases, no music bed under it.
 * When in doubt a video was left out.
 *
 * The YouTube frame takes no touches: the app's own buttons play, pause and
 * move on, so a child cannot tap through to YouTube's suggestions or links,
 * and the end screen is covered before YouTube can suggest anything.
 */
(() => {
  'use strict';

  const OK = 'oEmbed 200; iframe API state 1 (2026-12-12)';
  const SHELVES = [
    {
      key: 'quran',
      tab: "Kur'an",
      note: 'Kratke sure, polahko, da ih djeca ponavljaju',
      colour: '#1f5a4f',
      items: [
        // Al-Mushaf al-Muallim: the sheikh recites each ayah, then children repeat it. Pure recitation.
        { id: 'ZGdPnQtf3Z4', title: 'Sura El-Fatiha', by: 'el-Minšavi · uči, djeca ponavljaju', mins: 4, channel: 'القرآن الكريم | المصحف المعلم للشيخ المنشاوي', check: `Mushaf Muallim recitation, "no ads" per title; ${OK}; spectrogram: voices only` },
        { id: '6OHaXfUzvFE', title: 'Sura En-Nas', by: 'el-Husari · uči, djeca ponavljaju', mins: 5, channel: 'المصحف المعلم "جزء عم"', check: `Mushaf Muallim with children repeating; ${OK}` },
        { id: 'OJJJpVf3WAA', title: 'Sura El-Felek', by: 'el-Minšavi · uči, djeca ponavljaju', mins: 3, channel: 'القرآن الكريم | المصحف المعلم للشيخ المنشاوي', check: `Mushaf Muallim recitation; ${OK}` },
        { id: 'skwZnEfde0c', title: 'Sura El-Ihlas', by: 'el-Minšavi · uči, djeca ponavljaju', mins: 2, channel: 'القرآن الكريم | المصحف المعلم للشيخ المنشاوي', check: `Mushaf Muallim recitation; ${OK}` },
        { id: 'gm05D-PYLM4', title: 'Sura El-Mesed', by: 'el-Minšavi · uči, djeca ponavljaju', mins: 3, channel: 'القرآن الكريم | المصحف المعلم للشيخ المنشاوي', check: `Mushaf Muallim recitation; ${OK}` },
        { id: 'eYpaueWPuqM', title: 'Sura El-Kafirun', by: 'el-Minšavi · uči, djeca ponavljaju', mins: 4, channel: 'القرآن الكريم | المصحف المعلم للشيخ المنشاوي', check: `Mushaf Muallim recitation; ${OK}` },
        { id: 'tirDJxGu_aY', title: 'Sura El-Kevser', by: 'el-Husari · uči, djeca ponavljaju', mins: 3, channel: 'المصحف المعلم "جزء عم"', check: `Mushaf Muallim with children repeating; ${OK}` },
        { id: 'H1RLC8k8dO8', title: "Sura El-Ma'un", by: 'el-Husari · uči, djeca ponavljaju', mins: 6, channel: 'المصحف المعلم "جزء عم"', check: `Mushaf Muallim recitation; ${OK}` },
        { id: 'c932gp43_rw', title: 'Sura Kurejš', by: 'el-Husari · uči, djeca ponavljaju', mins: 5, channel: 'المصحف المعلم "جزء عم"', check: `Mushaf Muallim recitation; ${OK}` },
        { id: '2yN1cLmK46Q', title: 'Sura El-Asr', by: 'el-Minšavi s djecom', mins: 8, channel: 'ناصح أمين', check: `Mushaf Muallim with children repeating, 10 times; ${OK}` },
      ],
    },
    {
      key: 'prophets',
      tab: 'Poslanici',
      note: 'Priče o poslanicima za djecu',
      colour: '#2b4a7c',
      items: [
        { id: '-hKAyAWH6gk', title: 'Poslanik Junus i kit', by: 'The Little Believers', mins: 9, channel: 'The Little Believers', check: `Description: "no musical instruments were used"; told by Imam Omar Suleiman; ${OK}` },
        { id: 'oErJewh4lWE', title: 'Prva objava', by: 'The Little Believers', mins: 5, channel: 'The Little Believers', check: `Description: "no musical instruments were used"; told by Mufti Menk; ${OK}` },
        { id: 'Km8L3zODZyc', title: 'Poslanikova porodica', by: 'IQRA Cartoon', mins: 11, channel: 'IQRA CARTOON - Islamic Prophets & Quran Stories', check: `Title: "Islamic cartoon - No Music"; ${OK}` },
        { id: '6EXrjclUOEQ', title: 'Zaki i 25 poslanika', by: 'One4kids', mins: 4, channel: 'One4kids', check: `Description: "(NO MUSIC)"; ${OK}` },
        { id: '_934EpdEtrI', title: 'Allah i poslanici', by: 'Mufti Menk', mins: 9, channel: 'Mufti Menk', check: `Pure speech (talk to children), official channel; ${OK}; spectrogram of the first minute: speech only` },
        { id: 'A29VeG_ACsk', title: 'Volimo Allaha i Poslanika', by: 'Omar & Hana', mins: 2, channel: 'Omar & Hana - Islamic Cartoons for Kids', check: `Title: "[NO INSTRUMENTS]"; ${OK}` },
      ],
    },
    {
      key: 'manners',
      tab: 'Lijep odgoj i dove',
      note: 'Dove, lijepo ponašanje, abdest i namaz',
      colour: '#7a4527',
      items: [
        { id: 'ch_df5mCeAY', title: 'Dova prije spavanja', by: 'Omar & Hana', mins: 15, channel: 'Omar & Hana English (No Music Edition)', check: `No Music Edition channel; description: "100% human voice"; ${OK}` },
        { id: 'IiA0AfqoKMQ', title: 'Bismillah i Elhamdulillah', by: 'Omar & Hana', mins: 8, channel: 'Omar & Hana English (No Music Edition)', check: `Title: "No Music", acapella edition; ${OK}` },
        { id: '6YHSTrXzVMM', title: 'Esselamu alejkum', by: 'Omar & Hana', mins: 2, channel: 'Omar & Hana - Islamic Cartoons for Kids', check: `Title: "[NO INSTRUMENTS]"; ${OK}` },
        { id: 'F9Q6d54VX0Y', title: 'Idemo u džamiju', by: 'Omar & Hana', mins: 2, channel: 'Omar & Hana - Islamic Cartoons for Kids', check: `Title: "[NO INSTRUMENTS]"; ${OK}` },
        { id: 'nwag7J_8lGo', title: 'Namaz je poklon', by: 'Omar & Hana and Zaky', mins: 2, channel: 'Omar & Hana - Islamic Cartoons for Kids', check: `Title: "[NO INSTRUMENTS]"; ${OK}` },
        { id: 'BvGEhXNJ_DQ', title: 'Abdest u deset koraka', by: 'Muslim Kids TV', mins: 4, channel: 'Kids Noise Studio', check: `Title: "No music"; description: no instrumental music; ${OK}` },
        { id: 'kc44if1R2-M', title: 'Pet islamskih šarta', by: 'The Little Believers', mins: 4, channel: 'The Little Believers', check: `Title: "Vocals Only"; ${OK}` },
        { id: 'q1A4wowvDJY', title: 'Bismillah prije svega', by: 'Mufti Menk', mins: 6, channel: 'Mufti Menk', check: `Children's Series, pure speech, official channel; ${OK}; spectrogram of the opening: speech only` },
        { id: 'pCJ_FrVqscs', title: 'Pet namaza svaki dan', by: 'Mufti Menk', mins: 5, channel: 'Mufti Menk', check: `Children's Series, pure speech, official channel; ${OK}; spectrogram of the opening: speech only` },
        { id: 'sPOtOfba1x8', title: 'Zašto govorimo istinu', by: 'Mufti Menk', mins: 6, channel: 'Mufti Menk', check: `Children's Series, pure speech, official channel; ${OK}; spectrogram of the opening: speech only` },
      ],
    },
    {
      key: 'bosanski',
      tab: 'Bosanski',
      note: 'Kratke sure i ilahije na bosanskom',
      colour: '#7a2d3b',
      items: [
        // Hafiza Amina Imamović teaches each surah: speech, then slow recitation.
        { id: '16dJ0oMxroM', title: 'Euzu i bismilla', by: 'Djeca i ja · hafiza Amina', mins: 2, channel: 'Djeca i ja', check: `Speech and recitation only; ${OK}; spectrogram of a stretch: voice only, silent gaps` },
        { id: 'gL7et2ZVbPA', title: 'Sura El-Fatiha', by: 'Djeca i ja · hafiza Amina', mins: 2, channel: 'Djeca i ja', check: `Speech and recitation only; ${OK}; spectrogram of a stretch: voice only, silent gaps` },
        { id: 'VREpdyDLyHg', title: 'Sura El-Ihlas', by: 'Djeca i ja · hafiza Amina', mins: 2, channel: 'Djeca i ja', check: `Speech and recitation only; ${OK}; spectrogram of a stretch: voice only, silent gaps` },
        { id: 'PzuhfhV7ts0', title: 'Sura El-Felek', by: 'Djeca i ja · hafiza Amina', mins: 2, channel: 'Djeca i ja', check: `Speech and recitation only; ${OK}; spectrogram of a stretch: voice only, silent gaps` },
        { id: 'ixOJgRgjDYQ', title: 'Sura En-Nas', by: 'Djeca i ja · hafiza Amina', mins: 3, channel: 'Djeca i ja', check: `Speech and recitation only; ${OK}; spectrogram of a stretch: voice only, silent gaps` },
        { id: '2nthgk_JcqA', title: 'Sura El-Kevser', by: 'Djeca i ja · hafiza Amina', mins: 2, channel: 'Djeca i ja', check: `Speech and recitation only; ${OK}; spectrogram of a stretch: voice only, silent gaps` },
        { id: 'hnWZVntRkwk', title: 'Ramazanska halka', by: 'Ehli Iman · ilahija', mins: 3, channel: 'Ehli Iman', check: `Title: "bez muzike"; ${OK}` },
        // Mishary Alafasy recites; the Bosnian translation is on screen.
        { id: 'N8IOE0uNhsM', title: 'Sura Ed-Duha', by: "Qur'an TV · prijevod", mins: 1, channel: "Qur'an TV", check: `Mishary Alafasy recitation, translation as on-screen text; ${OK}` },
        { id: 'CAhZJ__sTPA', title: 'Sura El-Asr', by: "Qur'an TV · prijevod", mins: 1, channel: "Qur'an TV", check: `Mishary Alafasy recitation, translation as on-screen text; ${OK}` },
        { id: 'aHZwqzKGLZo', title: 'Sura En-Nasr', by: "Qur'an TV · prijevod", mins: 1, channel: "Qur'an TV", check: `Mishary Alafasy recitation, translation as on-screen text; ${OK}` },
      ],
    },
  ];

  const START_MS = 22000; // a video that has not started by now is given up
  const NUDGE_MS = 5000; // not playing yet: ask the player to play
  const MUTE_MS = 9000; // still not playing: autoplay with sound was refused
  const STALL_MS = 30000; // playing, but the picture has not moved for this long
  const STALL_OFFLINE_MS = 8000; // the same while the TV knows it is offline
  const PROBE_MS = 8000;
  const WATCHED_AT = 0.85; // this much of a video seen counts as watched
  const TAP_SLOP = 12; // px a finger may move and still count as a tap
  const FLING_GUARD = 140; // ms: a touch this soon after scrolling just stops it
  const THUMB_FAILS = 3; // this many failed thumbnails and none loaded: offline
  const YT_ORIGIN = /^https:\/\/www\.youtube(-nocookie)?\.com$/;

  const thumbUrl = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  function embedUrl(id, muted) {
    const origin = location.origin && location.origin !== 'null' ? `&origin=${encodeURIComponent(location.origin)}` : '';
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&mute=${muted ? 1 : 0}&controls=0&disablekb=1&fs=0&rel=0&playsinline=1&modestbranding=1&iv_load_policy=3&enablejsapi=1${origin}`;
  }

  // ------------------------------------------------------------ pictures --
  const ICON = {
    star: `<svg viewBox="0 0 26 26" aria-hidden="true"><path d="M13 1.5l3.4 3.4h4.7v4.7l3.4 3.4-3.4 3.4v4.7h-4.7L13 24.5l-3.4-3.4H4.9v-4.7L1.5 13l3.4-3.4V4.9h4.7z" fill="#fbbf24"/><circle cx="13" cy="13" r="4.6" fill="#0b1430"/></svg>`,
    quran: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M4 14l20 4 20-4v24l-20 4-20-4z" fill="#b7472f"/><path d="M6 11l17 4v23l-17-4z" fill="#fcf6e8"/><path d="M42 11l-17 4v23l17-4z" fill="#fcf6e8"/><path d="M10 19l10 2.4M10 24l10 2.4M10 29l7 1.7M38 19l-10 2.4M38 24l-10 2.4M38 29l-7 1.7" stroke="#2a4f45" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    prophets: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 27h36l-5 9H11z" fill="#c98a4b"/><path d="M11 36h26l-2 3H13z" fill="#8a5a2e"/><rect x="15" y="19" width="18" height="8" rx="1.5" fill="#e8c48a"/><path d="M18 19l6-6 6 6z" fill="#a8402e"/><path d="M2 42q5-3 10 0t10 0 10 0 10 0 4 0" fill="none" stroke="#7dd3fc" stroke-width="3" stroke-linecap="round"/><path d="M36 9a5 5 0 1 0 4 8 4 4 0 1 1-4-8z" fill="#fbbf24"/></svg>`,
    manners: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4l3 4h-6z" fill="#fbbf24"/><rect x="22.6" y="8" width="2.8" height="4" fill="#fbbf24"/><path d="M14 18q10-8 20 0v20H14z" fill="#f0c25a"/><path d="M14 18q10-8 20 0" fill="none" stroke="#a8652a" stroke-width="2.4"/><rect x="12" y="37" width="24" height="5" rx="1.5" fill="#a8652a"/><rect x="12" y="15" width="24" height="3" rx="1.2" fill="#a8652a"/><path d="M24 22q5 6 0 12q-5-6 0-12z" fill="#fff6c8"/></svg>`,
    bosanski: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 40V28q10-12 20 0v12z" fill="#f6f1e6"/><path d="M18 18.5v3" stroke="#fbbf24" stroke-width="2"/><rect x="33" y="12" width="6" height="28" fill="#f6f1e6"/><path d="M33 12l3-8 3 8z" fill="#8fa4b6"/><rect x="31.5" y="18" width="9" height="2.6" rx="1" fill="#c9bfa9"/><rect x="15" y="31" width="6" height="9" rx="3" fill="#7a2d3b"/><rect x="4" y="40" width="40" height="3" rx="1" fill="#c9bfa9"/></svg>`,
    back: `<svg viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 4.5L7 11l6.5 6.5"/></svg>`,
    next: `<svg viewBox="0 0 22 22" aria-hidden="true" fill="currentColor"><path d="M4 4.5L13.5 11 4 17.5z"/><rect x="15" y="4.5" width="3" height="13" rx="1.2"/></svg>`,
    play: `<svg viewBox="0 0 22 22" aria-hidden="true" fill="currentColor"><path d="M6 3.8L18 11 6 18.2z"/></svg>`,
    pause: `<svg viewBox="0 0 22 22" aria-hidden="true" fill="currentColor"><rect x="5" y="4" width="4.2" height="14" rx="1.3"/><rect x="12.8" y="4" width="4.2" height="14" rx="1.3"/></svg>`,
    again: `<svg viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11a7 7 0 1 1-2.05-4.95"/><path d="M18.5 3.5v4.2h-4.2"/></svg>`,
    sound: `<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M3 8h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="M15 7.5a5 5 0 0 1 0 7M17.5 5a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
    tick: `<svg viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 11.5l4 4 8-9"/></svg>`,
    offline: `<svg viewBox="0 0 150 110" aria-hidden="true"><g fill="none" stroke="rgba(240,249,255,.5)" stroke-width="5" stroke-linecap="round"><path d="M66.5 41.5a12 12 0 0 1 17 0"/><path d="M59.4 34.4a22 22 0 0 1 31.2 0"/><path d="M52.4 27.4a32 32 0 0 1 45.2 0"/></g><circle cx="75" cy="50" r="4" fill="rgba(240,249,255,.5)"/><path d="M55 16l40 38" stroke="#fbbf24" stroke-width="5" stroke-linecap="round"/><g transform="translate(43 58) scale(1.35)"><path d="M4 14l20 4 20-4v24l-20 4-20-4z" fill="#b7472f"/><path d="M6 11l17 4v23l-17-4z" fill="#fcf6e8"/><path d="M42 11l-17 4v23l17-4z" fill="#fcf6e8"/></g></svg>`,
  };

  function css(p) {
    return `
.nik { position:absolute; inset:0; overflow:hidden; background:${p.sky2}; color:${p.white}; font-family:${p.font};
  -webkit-font-smoothing:antialiased; user-select:none; -webkit-user-select:none; -webkit-tap-highlight-color:transparent; }
.nik-top { position:absolute; left:0; right:0; top:0; height:72px; display:flex; flex-direction:column; align-items:center;
  justify-content:flex-start; padding-top:12px; box-sizing:border-box; }
.nik-brand { display:flex; align-items:center; gap:10px; font-size:27px; font-weight:700; }
.nik-brand svg { width:26px; height:26px; }
.nik-tag { margin-top:3px; font-size:14px; color:${p.dim}; }

.nik-tabs { position:absolute; left:0; right:0; top:78px; height:60px; display:flex; justify-content:center; gap:12px; }
.nik-tab { display:flex; align-items:center; gap:10px; height:58px; padding:0 24px 0 14px; border-radius:29px; box-sizing:border-box;
  background:#16224a; color:${p.white}; font-size:19px; font-weight:700; cursor:pointer; touch-action:manipulation; }
.nik-tab svg { width:34px; height:34px; }
.nik-tab.is-on { background:${p.gold}; color:#1c1305; }
.nik-tab.is-down { transform:scale(.96); }

.nik-shelf { position:absolute; left:0; right:0; top:146px; bottom:0; overflow-x:hidden; overflow-y:auto;
  touch-action:pan-y; overscroll-behavior:contain; scrollbar-width:none; padding:6px 34px 28px; box-sizing:border-box; }
.nik-shelf::-webkit-scrollbar { display:none; }
.nik-note { font-size:15px; color:${p.dim}; margin:0 2px 12px; }
.nik-grid { display:grid; grid-template-columns:repeat(3, 1fr); gap:22px 20px; }
.nik-card { cursor:pointer; min-width:0; }
.nik-thumb { position:relative; width:100%; aspect-ratio:16/9; border-radius:16px; overflow:hidden; }
.nik-ph { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; }
.nik-ph svg { width:34%; height:auto; }
.nik-thumb img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; display:none; }
.nik-thumb img.is-in { display:block; }
.nik-time { position:absolute; right:9px; bottom:8px; padding:3px 10px; border-radius:999px;
  font-size:14px; font-weight:700; background:rgba(5,8,22,.8); color:${p.white}; }
.nik-seen { position:absolute; left:9px; top:8px; display:flex; align-items:center; gap:5px; padding:3px 11px 3px 7px;
  border-radius:999px; font-size:14px; font-weight:700; background:${p.gold}; color:#1c1305; }
.nik-seen svg { width:17px; height:17px; }
.nik-card.is-down .nik-thumb { outline:4px solid ${p.gold}; outline-offset:-4px; }
.nik-card.is-down { transform:scale(.97); }
.nik-title { margin:10px 2px 0; font-size:19px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.nik-by { margin:3px 2px 0; font-size:14px; color:${p.dim}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }

.nik-btn { display:inline-flex; align-items:center; justify-content:center; gap:10px; height:56px; padding:0 24px; border-radius:28px;
  box-sizing:border-box; font:700 18px ${p.font}; color:${p.white}; background:#1d2a52; cursor:pointer; touch-action:manipulation;
  white-space:nowrap; flex:0 0 auto; }
.nik-btn svg { width:22px; height:22px; flex:0 0 auto; }
.nik-btn span { overflow:hidden; text-overflow:ellipsis; }
.nik-btn.is-down { transform:scale(.96); background:#2a3a6b; }
.nik-btn-main { background:${p.white}; color:#0b1430; }
.nik-btn-main.is-down { background:#dbeafe; }
.nik-btn-gold { background:${p.gold}; color:#1c1305; }
.nik-btn-gold.is-down { background:#f59e0b; }

.nik-off { position:absolute; inset:0; display:none; flex-direction:column; align-items:center; justify-content:center;
  text-align:center; padding:0 120px; box-sizing:border-box; }
.nik-off > svg { width:170px; height:auto; margin-bottom:16px; }
.nik-off h2, .nik-cover h2 { margin:0; font-size:30px; font-weight:700; }
.nik-off p, .nik-cover p { margin:12px 0 0; font-size:18px; line-height:1.5; color:${p.dim}; max-width:600px; }
.nik-off .nik-btn { margin-top:26px; }
.nik-wait { margin-top:26px; height:56px; display:none; align-items:center; font-size:17px; color:${p.dim}; }

.nik-player { position:absolute; inset:0; z-index:4; display:none; background:#000; }
.nik-bar { position:absolute; left:0; right:0; top:0; height:80px; box-sizing:border-box; padding:12px 148px 12px 84px;
  display:flex; align-items:center; gap:14px; background:${p.sky2}; }
.nik-info { flex:1 1 auto; min-width:0; text-align:center; }
.nik-info b { display:block; font-size:20px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.nik-info span { display:block; margin-top:2px; font-size:13px; color:${p.dim}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.nik-screen { position:absolute; left:0; right:0; top:80px; bottom:0; overflow:hidden; background:#000; }
.nik-screen iframe { position:absolute; inset:0; width:100%; height:100%; border:0; display:block; pointer-events:none; }
.nik-shield { position:absolute; inset:0; z-index:1; }
.nik-progress { position:absolute; left:0; right:0; bottom:0; height:6px; z-index:2; background:rgba(255,255,255,.14); display:none; }
.nik-progress i { position:absolute; left:0; top:0; bottom:0; width:100%; background:${p.gold}; transform-origin:0 50%; transform:scaleX(0); }
.nik-sound { position:absolute; left:50%; bottom:30px; z-index:2; transform:translateX(-50%); display:none; height:64px; padding:0 30px; border-radius:32px; font-size:20px; }
.nik-sound.is-down { transform:translateX(-50%) scale(.96); }
.nik-cover { position:absolute; inset:0; z-index:3; display:none; flex-direction:column; align-items:center; justify-content:center;
  text-align:center; padding:0 90px; box-sizing:border-box; background:${p.sky}; }
.nik-cover.is-paused { background:rgba(5,8,22,.88); }
.nik-poster { position:absolute; inset:0; width:100%; height:100%; object-fit:contain; opacity:.3; }
.nik-cover > *:not(.nik-poster) { position:relative; }
.nik-big { width:120px; height:120px; border-radius:60px; display:flex; align-items:center; justify-content:center;
  background:${p.gold}; color:#1c1305; margin-bottom:18px; cursor:pointer; }
.nik-big svg { width:58px; height:58px; }
.nik-big.is-tick { background:#2f9e6f; color:${p.white}; cursor:default; }
.nik-big.is-down { transform:scale(.95); }
.nik-acts { display:flex; gap:14px; margin-top:26px; max-width:100%; }
.nik-acts .nik-btn { max-width:340px; }
.nik-msg { font-size:20px; color:${p.dim}; }
`;
  }

  function h(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  function runtime(mins) {
    return mins < 1 ? '1 min' : `${mins} min`;
  }

  NNApps.register({
    id: 'islamkids',
    mount(el, ctx) {
      const p = ctx.palette;
      const root = h('div', 'nik');
      root.appendChild(h('style', '', css(p)));
      el.appendChild(root);

      const timers = new Set();
      const later = (fn, ms) => {
        const t = setTimeout(() => {
          timers.delete(t);
          fn();
        }, ms);
        timers.add(t);
        return t;
      };
      const cancel = (t) => {
        if (!t) return;
        clearTimeout(t);
        clearInterval(t);
        timers.delete(t);
      };
      let disposed = false;

      // Saved: the open shelf, and which videos have been watched.
      let tab = Number(ctx.store.get('tab', 0));
      if (!(tab >= 0 && tab < SHELVES.length)) tab = 0;
      const known = new Set(SHELVES.flatMap((s) => s.items.map((it) => it.id)));
      const saved = ctx.store.get('watched', []);
      const watched = new Set(Array.isArray(saved) ? saved.filter((id) => known.has(id)) : []);
      function markWatched(id) {
        if (watched.has(id)) return;
        watched.add(id);
        ctx.store.set('watched', [...watched]);
        const card = shelfEl && shelfEl.querySelector(`.nik-card[data-id="${CSS.escape(id)}"]`);
        if (card) addTick(card);
      }

      // ------------------------------------------------ header --
      const top = h('div', 'nik-top', `<div class="nik-brand">${ICON.star}<span>Kur'an i priče</span></div><div class="nik-tag">Za djecu: Kur'an, poslanici, lijep odgoj i dove, i na bosanskom</div>`);
      const tabs = h('div', 'nik-tabs');
      SHELVES.forEach((s, i) => {
        const t = h('div', 'nik-tab', `${ICON[s.key]}<span></span>`);
        t.querySelector('span').textContent = s.tab;
        t.dataset.i = String(i);
        tabs.appendChild(t);
      });
      root.appendChild(top);
      root.appendChild(tabs);

      // ------------------------------------------------- shelf --
      let shelfEl = null;
      let pending = []; // thumbnails waiting for the connection check
      let netOk = false; // the connection check passed
      let thumbsOk = 0;
      let thumbsBad = 0;
      let lastScroll = 0;
      const onScroll = () => {
        lastScroll = performance.now();
      };

      function addTick(card) {
        if (card.querySelector('.nik-seen')) return;
        card.querySelector('.nik-thumb').appendChild(h('div', 'nik-seen', `${ICON.tick}<span>Pogledano</span>`));
      }

      function cardFor(shelf, item, i) {
        const card = h('div', 'nik-card');
        card.dataset.i = String(i);
        card.dataset.id = item.id;
        const thumb = h('div', 'nik-thumb');
        thumb.style.background = shelf.colour;
        thumb.appendChild(h('div', 'nik-ph', ICON[shelf.key]));
        const img = new Image();
        img.alt = '';
        img.decoding = 'async';
        img.draggable = false;
        img.onload = () => {
          // YouTube answers a missing picture with a tiny grey placeholder.
          if (img.naturalWidth < 200) return img.onerror();
          img.onload = img.onerror = null;
          img.classList.add('is-in');
          thumbsOk++;
        };
        img.onerror = () => {
          img.onload = img.onerror = null;
          img.remove();
          thumbsBad++;
          if (thumbsOk === 0 && thumbsBad >= THUMB_FAILS) showOffline();
        };
        pending.push({ img, url: thumbUrl(item.id) });
        thumb.appendChild(img);
        const time = h('div', 'nik-time');
        time.textContent = runtime(item.mins);
        thumb.appendChild(time);
        card.appendChild(thumb);
        if (watched.has(item.id)) addTick(card);
        const title = h('div', 'nik-title');
        title.textContent = item.title;
        const by = h('div', 'nik-by');
        by.textContent = item.by;
        card.appendChild(title);
        card.appendChild(by);
        return card;
      }

      function dropShelf() {
        pending.forEach(({ img }) => {
          img.onload = img.onerror = null;
        });
        pending = [];
        if (!shelfEl) return;
        shelfEl.removeEventListener('scroll', onScroll);
        shelfEl.querySelectorAll('img').forEach((img) => {
          img.onload = img.onerror = null;
          img.removeAttribute('src');
        });
        shelfEl.remove();
        shelfEl = null;
      }

      /** Builds the open shelf. Only its own thumbnails are fetched. */
      function buildShelf() {
        dropShelf();
        thumbsOk = 0;
        thumbsBad = 0;
        const shelf = SHELVES[tab];
        tabs.querySelectorAll('.nik-tab').forEach((t) => t.classList.toggle('is-on', Number(t.dataset.i) === tab));
        shelfEl = h('div', 'nik-shelf');
        const note = h('div', 'nik-note');
        note.textContent = shelf.note;
        const grid = h('div', 'nik-grid');
        shelf.items.forEach((item, i) => grid.appendChild(cardFor(shelf, item, i)));
        shelfEl.appendChild(note);
        shelfEl.appendChild(grid);
        shelfEl.addEventListener('scroll', onScroll, { passive: true });
        bindTaps(shelfEl, '.nik-card', (card) => {
          ctx.sound.ui.tap();
          play(Number(card.dataset.i));
        });
        root.insertBefore(shelfEl, off);
        if (netOk) fillThumbs();
      }

      function fillThumbs() {
        pending.forEach(({ img, url }) => {
          img.src = url;
        });
        pending = [];
      }

      /**
       * Taps on elements matching `selector` inside `host`. A finger that
       * moves more than TAP_SLOP, or that lands while the shelf is still
       * gliding, is a scroll, not a tap.
       */
      function bindTaps(host, selector, onTap) {
        let down = null;
        const clear = () => {
          if (down) down.el.classList.remove('is-down');
          down = null;
        };
        host.addEventListener('pointerdown', (e) => {
          if (down || (e.pointerType === 'mouse' && e.button !== 0)) return;
          const target = e.target.closest(selector);
          if (!target || !host.contains(target)) return;
          if (performance.now() - lastScroll < FLING_GUARD) return;
          down = { el: target, id: e.pointerId, x: e.clientX, y: e.clientY };
          target.classList.add('is-down');
        });
        host.addEventListener('pointermove', (e) => {
          if (!down || e.pointerId !== down.id) return;
          if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_SLOP) clear();
        });
        host.addEventListener('pointerup', (e) => {
          if (!down || e.pointerId !== down.id) return;
          const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_SLOP;
          const target = down.el;
          clear();
          if (!moved) onTap(target, e);
        });
        host.addEventListener('pointercancel', clear);
        host.addEventListener('pointerleave', (e) => {
          if (down && e.pointerId === down.id && e.pointerType === 'mouse') clear();
        });
      }

      bindTaps(tabs, '.nik-tab', (t) => {
        const i = Number(t.dataset.i);
        if (i === tab || offline) return;
        ctx.sound.ui.tap();
        tab = i;
        ctx.store.set('tab', tab);
        buildShelf();
      });

      // ----------------------------------------------- offline --
      const off = h('div', 'nik-off');
      off.innerHTML = `${ICON.offline}<h2>Za videe treba internet</h2>
        <p>The TV is not online right now. The videos will come back here by themselves when the connection returns.</p>`;
      const retry = h('div', 'nik-btn nik-btn-main', `${ICON.again}<span>Pokušaj opet</span>`);
      const wait = h('div', 'nik-wait');
      wait.textContent = 'Provjeravam internet…';
      off.appendChild(retry);
      off.appendChild(wait);
      root.appendChild(off);
      let offline = false;
      let probe = null;

      function showOffline() {
        if (disposed) return;
        offline = true;
        netOk = false;
        dropShelf();
        off.style.display = 'flex';
        retry.style.display = 'inline-flex';
        wait.style.display = 'none';
        tabs.style.display = 'none';
      }

      function showShelves() {
        offline = false;
        off.style.display = 'none';
        tabs.style.display = 'flex';
        buildShelf();
      }

      function stopProbe() {
        if (!probe) return;
        probe.img.onload = probe.img.onerror = null;
        cancel(probe.timer);
        probe = null;
      }

      /**
       * Is YouTube reachable? One small picture, past the cache: without the
       * internet that is one failed request instead of ten.
       */
      function checkNet(done) {
        stopProbe();
        if (!navigator.onLine) return done(false);
        const img = new Image();
        const pr = { img, timer: 0 };
        const finish = (ok) => {
          if (probe !== pr) return;
          stopProbe();
          done(ok);
        };
        img.onload = () => finish(img.naturalWidth > 0);
        img.onerror = () => finish(false);
        pr.timer = later(() => finish(false), PROBE_MS);
        probe = pr;
        img.src = `https://i.ytimg.com/vi/${SHELVES[0].items[0].id}/default.jpg?t=${Date.now()}`;
      }

      /** Shows the shelves once the connection is known to work. */
      function check() {
        if (disposed) return;
        if (!navigator.onLine) return showOffline();
        if (offline) {
          retry.style.display = 'none';
          wait.style.display = 'flex';
        } else if (!shelfEl) showShelves();
        checkNet((ok) => {
          if (disposed) return;
          if (!ok) return showOffline();
          netOk = true;
          if (offline || !shelfEl) showShelves();
          else fillThumbs();
        });
      }
      bindTaps(off, '.nik-btn', () => {
        ctx.sound.ui.tap();
        check();
      });

      // ------------------------------------------------ player --
      const player = h('div', 'nik-player');
      const bar = h('div', 'nik-bar');
      const backBtn = h('div', 'nik-btn nik-btn-main', `${ICON.back}<span>Nazad</span>`);
      const info = h('div', 'nik-info', '<b></b><span></span>');
      const pauseBtn = h('div', 'nik-btn', `${ICON.pause}<span>Pauza</span>`);
      const nextBtn = h('div', 'nik-btn nik-btn-gold', `${ICON.next}<span>Sljedeće</span>`);
      bar.appendChild(backBtn);
      bar.appendChild(info);
      bar.appendChild(pauseBtn);
      bar.appendChild(nextBtn);
      const screen = h('div', 'nik-screen');
      const shield = h('div', 'nik-shield');
      const progress = h('div', 'nik-progress', '<i></i>');
      const soundBtn = h('div', 'nik-btn nik-btn-gold nik-sound', `${ICON.sound}<span>Dodirni za zvuk</span>`);
      const cover = h('div', 'nik-cover');
      screen.appendChild(shield);
      screen.appendChild(progress);
      screen.appendChild(soundBtn);
      screen.appendChild(cover);
      player.appendChild(bar);
      player.appendChild(screen);
      root.appendChild(player);

      let current = null; // { shelf, i, item } while the player is open
      let frame = null;
      let att = null; // the video being played: { item, heard, started, state, ... }
      let tick = 0;
      let busy = false;
      let waitingOnline = false;

      function setBusy(on) {
        if (busy === on) return;
        busy = on;
        ctx.setBusy(on);
      }

      function itemAt(shelf, i) {
        const list = SHELVES[shelf].items;
        return list[((i % list.length) + list.length) % list.length];
      }

      function dropFrame() {
        if (att) cancel(att.timer);
        att = null;
        cancel(tick);
        tick = 0;
        if (frame) {
          // Stop the stream and free the decoder before letting go of it.
          try {
            frame.src = 'about:blank';
          } catch {
            /* already gone */
          }
          frame.remove();
          frame = null;
        }
        soundBtn.style.display = 'none';
        progress.style.display = 'none';
        pauseBtn.style.visibility = 'hidden';
      }

      /** The calm screen over the video: starting, paused, ended or a message. */
      function showCover(kind, title, text, actions) {
        cover.replaceChildren();
        cover.className = `nik-cover${kind === 'paused' ? ' is-paused' : ''}`;
        if (kind === 'starting' && current) {
          const poster = new Image();
          poster.className = 'nik-poster';
          poster.alt = '';
          poster.onerror = () => poster.remove();
          poster.src = thumbUrl(current.item.id);
          cover.appendChild(poster);
          const msg = h('div', 'nik-msg');
          msg.textContent = 'Video se pokreće…';
          cover.appendChild(msg);
        }
        if (kind === 'paused') {
          const big = h('div', 'nik-big', ICON.play);
          big.dataset.act = 'resume';
          cover.appendChild(big);
        }
        if (kind === 'ended') cover.appendChild(h('div', 'nik-big is-tick', ICON.tick));
        if (kind === 'offline') {
          const pic = h('div', '', ICON.offline);
          pic.firstChild.style.width = '150px';
          cover.appendChild(pic);
        }
        if (title) {
          const h2 = h('h2');
          h2.textContent = title;
          cover.appendChild(h2);
        }
        if (text) {
          const pp = h('p');
          pp.textContent = text;
          cover.appendChild(pp);
        }
        if (actions && actions.length) {
          const row = h('div', 'nik-acts');
          actions.forEach(([label, icon, cls, act]) => {
            const b = h('div', `nik-btn ${cls}`, `${icon}<span></span>`);
            b.querySelector('span').textContent = label;
            b.dataset.act = act;
            row.appendChild(b);
          });
          cover.appendChild(row);
        }
        cover.style.display = 'flex';
      }

      function hideCover() {
        cover.style.display = 'none';
        cover.replaceChildren();
      }

      function setInfo(item) {
        info.querySelector('b').textContent = item.title;
        info.querySelector('span').textContent = `${item.by} on YouTube`;
      }

      /** Opens the player on video i of the open shelf. */
      function play(i) {
        if (disposed) return;
        const item = itemAt(tab, i);
        current = { shelf: tab, i: SHELVES[tab].items.indexOf(item), item };
        ctx.store.set('last', item.id);
        setInfo(item);
        player.style.display = 'block';
        top.style.visibility = 'hidden';
        tabs.style.visibility = 'hidden';
        if (shelfEl) shelfEl.style.visibility = 'hidden';
        start();
      }

      function start() {
        if (!current || disposed) return;
        waitingOnline = false;
        dropFrame();
        if (!navigator.onLine) return showOfflineCover();
        setBusy(true);
        showCover('starting');
        const item = current.item;
        const a = { item, heard: false, started: false, state: -9, time: -1, dur: 0, moved: 0, t0: performance.now(), nudged: false, forcedMute: false, muted: false, timer: 0, shown: 0 };
        att = a;
        frame = document.createElement('iframe');
        frame.title = item.title;
        frame.setAttribute('allow', 'autoplay; encrypted-media');
        frame.setAttribute('tabindex', '-1');
        // The page itself sends no Referer; YouTube will not play without one.
        frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.addEventListener('load', () => hello(a));
        frame.src = embedUrl(item.id, false);
        screen.insertBefore(frame, shield);
        tick = setInterval(() => watch(a), 1000);
        timers.add(tick);
      }

      function post(func, args = []) {
        if (!frame || !frame.contentWindow) return;
        try {
          frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args, id: 1, channel: 'widget' }), '*');
        } catch {
          /* frame went away */
        }
      }

      /** The player only talks once it has heard from the page. */
      function hello(a) {
        let n = 0;
        const say = () => {
          if (att !== a || a.heard || !frame || n++ > 40) return;
          try {
            frame.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
          } catch {
            /* frame went away */
          }
          a.timer = later(say, 250);
        };
        say();
      }

      function watch(a) {
        if (att !== a || disposed) return;
        const now = performance.now();
        const age = now - a.t0;
        if (!a.started) {
          if (a.heard && !a.nudged && age > NUDGE_MS) {
            a.nudged = true;
            post('playVideo');
          }
          if (a.heard && !a.forcedMute && age > MUTE_MS) {
            // Autoplay with sound was refused: play without, and offer the sound.
            a.forcedMute = true;
            post('mute');
            post('playVideo');
          }
          if (age > START_MS) failed(a, true);
          return;
        }
        if (a.state !== 2 && a.state !== 0 && now - a.moved > (navigator.onLine ? STALL_MS : STALL_OFFLINE_MS)) return failed(a, true);
        // The thin line under the picture, moved at most once a second.
        if (a.dur > 0 && a.time >= 0 && a.shown !== a.time) {
          a.shown = a.time;
          progress.style.display = 'block';
          progress.firstChild.style.transform = `scaleX(${Math.min(1, a.time / a.dur)})`;
        }
      }

      function onMessage(e) {
        const a = att;
        if (!a || !frame || e.source !== frame.contentWindow || !YT_ORIGIN.test(e.origin)) return;
        let d = e.data;
        if (typeof d === 'string') {
          try {
            d = JSON.parse(d);
          } catch {
            return;
          }
        }
        if (!d || typeof d !== 'object') return;
        a.heard = true;
        const ev = d.event;
        const inf = d.info;
        if (ev === 'onError') return failed(a, false);
        if (ev === 'onStateChange' && typeof inf === 'number') return setState(a, inf);
        if ((ev === 'infoDelivery' || ev === 'initialDelivery') && inf && typeof inf === 'object') {
          if (typeof inf.playerState === 'number') setState(a, inf.playerState);
          if (att !== a) return;
          if (typeof inf.duration === 'number' && inf.duration > 0) a.dur = inf.duration;
          if (typeof inf.muted === 'boolean') {
            a.muted = inf.muted;
            soundBtn.style.display = a.started && a.muted ? 'inline-flex' : 'none';
          }
          if (typeof inf.currentTime === 'number' && inf.currentTime !== a.time) {
            a.time = inf.currentTime;
            a.moved = performance.now();
            if (a.dur > 0 && a.time >= a.dur * WATCHED_AT) markWatched(a.item.id);
          }
        }
      }
      window.addEventListener('message', onMessage);

      function setState(a, s) {
        if (att !== a || a.state === s) return;
        a.state = s;
        if (s === 1) {
          a.moved = performance.now();
          setBusy(true);
          pauseBtn.style.visibility = '';
          setPauseLabel(false);
          if (!a.started) {
            a.started = true;
            soundBtn.style.display = a.muted ? 'inline-flex' : 'none';
          }
          hideCover();
        } else if (s === 2 && a.started) {
          setPauseLabel(true);
          setBusy(false);
          showCover('paused', current.item.title, 'Pauza');
        } else if (s === 0 && a.started) {
          ended(a);
        }
      }

      function setPauseLabel(paused) {
        pauseBtn.innerHTML = paused ? `${ICON.play}<span>Pusti</span>` : `${ICON.pause}<span>Pauza</span>`;
      }

      /** The end: cover YouTube's suggestions at once, and offer the next one. */
      function ended(a) {
        markWatched(a.item.id);
        dropFrame();
        setBusy(false);
        const nxt = itemAt(current.shelf, current.i + 1);
        showCover('ended', `Pogledano: ${a.item.title}`, '', [
          [`Sljedeće: ${nxt.title}`, ICON.next, 'nik-btn-gold', 'next'],
          ['Pogledaj opet', ICON.again, '', 'again'],
        ]);
      }

      /** This video did not play: find out whether the internet is there. */
      function failed(a, silent) {
        if (att !== a) return;
        dropFrame();
        if (!navigator.onLine) return showOfflineCover();
        if (!silent) return showNotPlaying();
        showCover('starting');
        checkNet((ok) => {
          if (!current || disposed) return;
          if (ok) showNotPlaying();
          else showOfflineCover();
        });
      }

      function showNotPlaying() {
        setBusy(false);
        const nxt = itemAt(current.shelf, current.i + 1);
        showCover('error', 'Ovaj video se sad ne može pustiti', 'YouTube is not showing it at the moment. Try the next one, or this one again later.', [
          [`Sljedeće: ${nxt.title}`, ICON.next, 'nik-btn-gold', 'next'],
          ['Pokušaj opet', ICON.again, '', 'again'],
        ]);
      }

      function showOfflineCover() {
        dropFrame();
        setBusy(false);
        waitingOnline = true;
        showCover('offline', 'Za videe treba internet', 'The TV is not online right now. The video will start by itself when the connection returns.', [['Pokušaj opet', ICON.again, 'nik-btn-main', 'again']]);
      }

      function closePlayer() {
        if (!current) return;
        dropFrame();
        stopProbe();
        hideCover();
        waitingOnline = false;
        current = null;
        player.style.display = 'none';
        top.style.visibility = '';
        tabs.style.visibility = '';
        setBusy(false);
        if (!navigator.onLine) return showOffline();
        if (shelfEl) shelfEl.style.visibility = '';
        else if (!offline) check();
      }

      function goNext() {
        if (!current) return;
        current.i = SHELVES[current.shelf].items.indexOf(itemAt(current.shelf, current.i + 1));
        current.item = itemAt(current.shelf, current.i);
        ctx.store.set('last', current.item.id);
        setInfo(current.item);
        start();
      }

      function togglePause() {
        const a = att;
        if (!a || !a.started) return;
        if (a.state === 2) post('playVideo');
        else post('pauseVideo');
      }

      bindTaps(bar, '.nik-btn', (btn) => {
        if (btn === backBtn) {
          ctx.sound.ui.back();
          closePlayer();
        } else if (btn === nextBtn) {
          ctx.sound.ui.tap();
          goNext();
        } else if (btn === pauseBtn) {
          ctx.sound.ui.tap();
          togglePause();
        }
      });
      bindTaps(screen, '.nik-shield, .nik-sound, .nik-btn, .nik-big', (b) => {
        if (b === shield) return togglePause();
        if (b === soundBtn) {
          ctx.sound.ui.tap();
          post('unMute');
          post('setVolume', [100]);
          post('playVideo');
          return;
        }
        const act = b.dataset.act;
        if (!act) return;
        ctx.sound.ui.tap();
        if (act === 'resume') post('playVideo');
        else if (act === 'next') goNext();
        else if (act === 'again') start();
      });

      const onOnline = () => {
        if (current && waitingOnline) start();
        else if (!current && offline) check();
      };
      const onOffline = () => {
        if (current) {
          if (!(att && att.started)) showOfflineCover();
        } else showOffline();
      };
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);

      // The launcher's back button closes a playing video first, then the app.
      if (ctx.onBack) {
        ctx.onBack(() => {
          if (!current) return false;
          ctx.sound.ui.back();
          closePlayer();
          return true;
        });
      }

      // ------------------------------------------------- start --
      check();

      return () => {
        disposed = true;
        window.removeEventListener('message', onMessage);
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        dropFrame();
        stopProbe();
        dropShelf();
        timers.forEach((t) => {
          clearTimeout(t);
          clearInterval(t);
        });
        timers.clear();
        if (busy) ctx.setBusy(false);
        busy = false;
        current = null;
        root.remove();
      };
    },
  });
})();

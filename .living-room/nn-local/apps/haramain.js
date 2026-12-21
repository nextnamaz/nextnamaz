/*
 * Makkah & Madinah: one tap and the TV shows the live broadcast from Masjid
 * al-Haram or Masjid an-Nabawi, full screen, below a strip that keeps the
 * launcher's corner buttons free.
 *
 * Each mosque has a list of live sources, tried in order: the official Saudi
 * channel first (Qur'an TV for Makkah, Sunnah TV for Madinah), then YouTube
 * channels that carry the same feed around the clock. A source that errors,
 * turns out not to be live any more, or does not start in time is skipped
 * behind a calm cover, so the TV never shows YouTube's error screen. When no
 * live source works the app says so and offers a recording, the other mosque
 * or another try. Every video id below was checked on 2026-12-12 (oEmbed 200,
 * embeddable, and played here).
 *
 * The page talks to the YouTube player with its documented postMessage
 * protocol (enablejsapi=1), without loading YouTube's iframe_api script.
 */
(() => {
  'use strict';

  /**
   * v: a YouTube video id, or channel: a channel id for YouTube's
   * "whatever is live now" embed. by: who broadcasts it, shown in the strip.
   */
  const MOSQUES = {
    makkah: {
      name: 'Mekka',
      nameGen: 'Mekke',
      nameAcc: 'Mekku',
      mosque: 'Mesdžid el-Haram',
      mosqueGen: 'Mesdžid el-Harama',
      other: 'madinah',
      live: [
        { v: 'IsJTAdC3-Jw', by: "Saudi Qur'an TV" },
        { channel: 'UCos52azQNBgW63_9uDJoPDA', by: "Saudi Qur'an TV" },
        { v: 'NaaqAM4TlNM', by: "Saudi Qur'an TV, preko kanala Al Quran" },
        { v: 'UfSM4qrwn-k', by: "Saudi Qur'an TV, preko kanala Al Quran" },
      ],
      recorded: [
        { v: 'K70-Zrz9MYM', by: "Saudi Qur'an TV", when: '24. novembra 2025.' },
        { v: '5fAVDqiqzys', by: "Saudi Qur'an TV", when: '21. novembra 2025.' },
      ],
    },
    madinah: {
      name: 'Medina',
      nameGen: 'Medine',
      nameAcc: 'Medinu',
      mosque: 'Poslanikova džamija',
      mosqueGen: 'Poslanikove džamije',
      other: 'makkah',
      live: [
        { channel: 'UCROKYPep-UuODNwyipe6JMw', by: 'Saudi Sunnah TV' },
        { v: 'C2jwEyNm6cg', by: 'Saudi Sunnah TV, preko kanala Ar Rahman' },
        { v: 'N49rpEA5DiQ', by: 'Saudi Sunnah TV, preko kanala Naimat' },
        { v: 'IvsWLohtYoQ', by: 'Saudi Sunnah TV, preko kanala Ar-Raheem' },
      ],
      recorded: [
        { v: 'ATMosZ7Xq1c', by: 'Saudi Sunnah TV', when: '2. juna 2026.' },
        { v: 'YVogBZONkpU', by: 'Saudi Sunnah TV', when: '3. maja 2026.' },
      ],
    },
  };

  const START_MS = 22000; // a source that has not started by now is skipped
  const NUDGE_MS = 5000; // not playing yet: ask the player to play
  const MUTE_MS = 9000; // still not playing: autoplay with sound was refused
  const STALL_MS = 30000; // playing, but the picture has not moved for this long
  const STALL_OFFLINE_MS = 8000; // the same while the TV knows it is offline
  const PROBE_MS = 8000;
  const TAP_SLOP = 12;
  const YT_ORIGIN = /^https:\/\/www\.youtube(-nocookie)?\.com$/;
  const C = {
    bg: '#070b1c',
    panel: '#0e1530',
    panel2: '#121a33',
    line: '#26304f',
    gold: '#f2b33d',
    green: '#1f7a5a',
    red: '#d9463b',
    ink: '#f2f4fa',
    dim: '#8f98b3',
  };

  function embedUrl(src, muted) {
    const origin = location.origin && location.origin !== 'null' ? `&origin=${encodeURIComponent(location.origin)}` : '';
    const q = `autoplay=1&mute=${muted ? 1 : 0}&rel=0&playsinline=1&modestbranding=1&iv_load_policy=3&enablejsapi=1${origin}`;
    return src.channel
      ? `https://www.youtube-nocookie.com/embed/live_stream?channel=${encodeURIComponent(src.channel)}&${q}`
      : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(src.v)}?${q}`;
  }

  // ------------------------------------------------------ pictures --

  /** Masjid al-Haram at night: the Kaaba on the white mataf, arcades and minarets behind. */
  function artMakkah() {
    let arches = '';
    for (let x = 14; x < 466; x += 30) arches += `<path d="M${x} 228 v-22 a9 9 0 0 1 18 0 v22 z"/>`;
    const minaret = (x, top, w) => `
      <rect x="${x - w / 2}" y="${top}" width="${w}" height="${206 - top}" fill="#e3ded2"/>
      <rect x="${x - w / 2 - 4}" y="${top + 34}" width="${w + 8}" height="6" fill="#cfc8b8"/>
      <rect x="${x - w / 2 - 4}" y="${top + 74}" width="${w + 8}" height="6" fill="#cfc8b8"/>
      <path d="M${x - w / 2} ${top} L${x} ${top - 22} L${x + w / 2} ${top} Z" fill="${C.gold}"/>`;
    return `<svg viewBox="0 0 466 330" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="466" height="330" fill="#131c3e"/>
      <circle cx="398" cy="58" r="20" fill="${C.gold}"/><circle cx="407" cy="51" r="17" fill="#131c3e"/>
      <g fill="#3a4677"><circle cx="300" cy="40" r="2"/><circle cx="150" cy="62" r="2"/><circle cx="236" cy="28" r="2"/><circle cx="60" cy="34" r="2"/></g>
      ${minaret(40, 74, 12)}${minaret(104, 104, 10)}${minaret(362, 104, 10)}${minaret(426, 74, 12)}
      <rect x="0" y="178" width="466" height="58" fill="#d8d2c4"/>
      <rect x="0" y="178" width="466" height="8" fill="#c7bfad"/>
      <g fill="#a99f8a">${arches}</g>
      <rect x="0" y="236" width="466" height="94" fill="#f1eee7"/>
      <g fill="none" stroke="#dcd7cb" stroke-width="4">
        <ellipse cx="236" cy="296" rx="214" ry="50"/><ellipse cx="236" cy="296" rx="160" ry="37"/><ellipse cx="236" cy="296" rx="112" ry="25"/>
      </g>
      <path d="M174 282 C118 282 112 248 206 250" fill="none" stroke="#e4dfd3" stroke-width="7" stroke-linecap="round"/>
      <path d="M170 182 L246 198 L300 180 L224 164 Z" fill="#2c2c2e"/>
      <path d="M170 182 L246 198 L246 302 L170 286 Z" fill="#161618"/>
      <path d="M246 198 L300 180 L300 284 L246 302 Z" fill="#0a0a0b"/>
      <path d="M170 200 L246 216 L246 228 L170 212 Z" fill="${C.gold}"/>
      <path d="M246 216 L300 198 L300 210 L246 228 Z" fill="#c4902a"/>
      <path d="M175 207 L241 221 M251 221 L295 206" stroke="#8a6512" stroke-width="2.5" stroke-dasharray="6 5"/>
      <path d="M256 276.7 L274 270.7 L274 232.7 L256 238.7 Z" fill="${C.gold}"/>
      <path d="M260 271.5 L270 268.2 L270 237.5 L260 240.8 Z" fill="#c4902a"/>
      <path d="M318 314 h14 v-12 q-7 -10 -14 0 z" fill="${C.gold}"/>
    </svg>`;
  }

  /** Masjid an-Nabawi at night: the Green Dome, minarets and the courtyard umbrellas. */
  function artMadinah() {
    let arches = '';
    for (let x = 10; x < 466; x += 28) arches += `<path d="M${x} 254 v-22 a8 8 0 0 1 16 0 v22 z"/>`;
    const minaret = (x, top) => `
      <rect x="${x - 7}" y="${top + 26}" width="14" height="${254 - top - 26}" fill="#f0ece3"/>
      <rect x="${x - 5}" y="${top + 6}" width="10" height="22" fill="#f0ece3"/>
      <rect x="${x - 12}" y="${top + 70}" width="24" height="7" fill="#d6cfc1"/>
      <rect x="${x - 11}" y="${top + 126}" width="22" height="7" fill="#d6cfc1"/>
      <rect x="${x - 9}" y="${top + 24}" width="18" height="5" fill="#d6cfc1"/>
      <path d="M${x - 5} ${top + 6} L${x} ${top - 14} L${x + 5} ${top + 6} Z" fill="#2f9e62"/>
      <rect x="${x - 1}" y="${top - 26}" width="2" height="13" fill="${C.gold}"/>`;
    // An open courtyard umbrella, tall as the arcade: a peaked canopy with a scalloped hem.
    const umbrella = (cx, y, w) => {
      const s = w / 3;
      const hem = `a${s / 2} 7 0 0 1 ${-s} 0 `.repeat(3);
      return `
      <rect x="${cx - 2.5}" y="${y}" width="5" height="${314 - y}" fill="#cfc7b6"/>
      <rect x="${cx - 8}" y="307" width="16" height="7" fill="#cfc7b6"/>
      <path d="M${cx - w} ${y} L${cx} ${y - 20} L${cx + w} ${y} ${hem}${hem}Z" fill="#f7f4ee"/>
      <path d="M${cx} ${y - 20} L${cx + w} ${y} ${hem}L${cx} ${y} Z" fill="#dcd6c9"/>`;
    };
    return `<svg viewBox="0 0 466 330" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="466" height="330" fill="#10283a"/>
      <circle cx="402" cy="56" r="20" fill="${C.gold}"/><circle cx="411" cy="49" r="17" fill="#10283a"/>
      <g fill="#2f4c62"><circle cx="330" cy="30" r="2"/><circle cx="252" cy="44" r="2"/><circle cx="40" cy="70" r="2"/><circle cx="140" cy="24" r="2"/></g>
      ${minaret(104, 70)}${minaret(300, 46)}
      <rect x="0" y="206" width="466" height="48" fill="#e3ddd0"/>
      <rect x="0" y="206" width="466" height="7" fill="#d1c9b8"/>
      <g fill="#b5ab97">${arches}</g>
      <rect x="134" y="176" width="118" height="30" fill="#ece7dc"/>
      <rect x="134" y="176" width="118" height="6" fill="#d6cfc1"/>
      <rect x="150" y="150" width="43" height="26" fill="#36ad6c"/>
      <rect x="193" y="150" width="43" height="26" fill="#27915a"/>
      <g fill="#1b6b43"><path d="M160 172 v-10 a4 4 0 0 1 8 0 v10 z"/><path d="M176 172 v-10 a4 4 0 0 1 8 0 v10 z"/><path d="M202 172 v-10 a4 4 0 0 1 8 0 v10 z"/><path d="M218 172 v-10 a4 4 0 0 1 8 0 v10 z"/></g>
      <path d="M150 150 C150 108 178 92 193 62 L193 150 Z" fill="#36ad6c"/>
      <path d="M193 62 C208 92 236 108 236 150 L193 150 Z" fill="#27915a"/>
      <rect x="191.5" y="38" width="3" height="26" fill="${C.gold}"/>
      <circle cx="193" cy="34" r="7" fill="${C.gold}"/><circle cx="196.5" cy="31" r="6" fill="#10283a"/>
      <rect x="0" y="254" width="466" height="76" fill="#ebe6db"/>
      <g stroke="#ddd7ca" stroke-width="3"><path d="M0 284 H466"/><path d="M0 318 H466"/></g>
      ${umbrella(24, 204, 48)}${umbrella(378, 204, 48)}${umbrella(470, 204, 48)}
    </svg>`;
  }

  const ART = { makkah: artMakkah, madinah: artMadinah };

  const ICON_BACK = `<svg viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 4.5 L7 11 L13.5 17.5"/></svg>`;
  const ICON_PLAY = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5 L19 12 L8 18.5 Z" fill="currentColor"/></svg>`;
  const ICON_RETRY = `<svg viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11a7 7 0 1 1-2.05-4.95"/><path d="M18.5 3.5v4.2h-4.2"/></svg>`;
  const ICON_FILM = `<svg viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="2.5" y="4.5" width="17" height="13" rx="2.5"/><path d="M9 8.2 L14 11 L9 13.8 Z" fill="currentColor" stroke="none"/></svg>`;
  const ICON_SOUND = `<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M3 8.5 h3.5 L11 4.5 v13 L6.5 13.5 H3 Z" fill="currentColor"/><path d="M14.5 8 q2 3 0 6 M17 5.5 q4 5.5 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

  function css(font) {
    return `
.nnh { position:absolute; inset:0; overflow:hidden; background:${C.bg}; color:${C.ink}; font-family:${font}; font-weight:400;
  -webkit-font-smoothing:antialiased; user-select:none; -webkit-user-select:none; -webkit-tap-highlight-color:transparent; }
.nnh-top { position:absolute; left:0; right:0; top:0; height:84px; display:flex; flex-direction:column; align-items:center; padding-top:14px; box-sizing:border-box; }
.nnh-title { font-size:28px; font-weight:600; letter-spacing:-.01em; }
.nnh-tag { margin-top:4px; font-size:16px; color:${C.dim}; }
.nnh-pick { position:absolute; left:34px; right:34px; top:90px; bottom:26px; display:flex; gap:24px; }
.nnh-card { position:relative; flex:1 1 0; min-width:0; display:flex; flex-direction:column; border-radius:24px; overflow:hidden;
  background:${C.panel}; cursor:pointer; transition:transform .1s ease; }
.nnh-card.is-down { transform:scale(.97); outline:3px solid ${C.gold}; outline-offset:3px; }
.nnh-art { position:relative; flex:1 1 auto; min-height:0; }
.nnh-art svg { position:absolute; inset:0; width:100%; height:100%; display:block; }
.nnh-live { position:absolute; left:14px; top:14px; padding:5px 12px; border-radius:14px; background:${C.red}; color:#fff;
  font-size:14px; font-weight:600; letter-spacing:.06em; }
.nnh-label { flex:0 0 auto; height:116px; display:flex; align-items:center; gap:16px; padding:0 22px 0 26px; }
.nnh-label > div:first-child { flex:1 1 auto; min-width:0; }
.nnh-label b { display:block; font-size:34px; font-weight:600; letter-spacing:-.01em; }
.nnh-label span { display:block; margin-top:4px; font-size:18px; color:${C.dim}; }
.nnh-go { flex:0 0 auto; width:68px; height:68px; border-radius:50%; display:grid; place-items:center; background:${C.gold}; color:#1c1405; }
.nnh-go svg { width:30px; height:30px; margin-left:3px; }

.nnh-player { position:absolute; inset:0; z-index:2; display:none; background:#000; }
.nnh-bar { position:absolute; left:0; right:0; top:0; height:80px; box-sizing:border-box; padding:12px 148px 12px 84px;
  display:flex; align-items:center; gap:14px; background:${C.panel}; }
.nnh-info { flex:1 1 auto; min-width:0; text-align:center; }
.nnh-info b { display:block; font-size:20px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.nnh-info span { display:flex; align-items:center; justify-content:center; gap:8px; margin-top:3px; font-size:14px; color:${C.dim};
  white-space:nowrap; overflow:hidden; }
.nnh-pill { flex:0 0 auto; font-style:normal; padding:2px 8px; border-radius:8px; font-size:12px; font-weight:600; letter-spacing:.06em; color:#fff; background:${C.red}; }
.nnh-pill.is-rec { background:${C.line}; color:${C.ink}; }
.nnh-btn { flex:0 0 auto; display:inline-flex; align-items:center; gap:10px; height:56px; padding:0 22px; border-radius:28px;
  font:600 18px ${font}; color:${C.ink}; background:${C.line}; cursor:pointer; white-space:nowrap; transition:transform .1s ease, background .15s ease; }
.nnh-btn svg { width:22px; height:22px; flex:0 0 auto; }
.nnh-btn.is-down { transform:scale(.96); background:#34406a; }
.nnh-btn-main { background:${C.ink}; color:#10152a; }
.nnh-btn-main.is-down { background:#d5dbec; }
.nnh-btn-gold { background:${C.gold}; color:#1c1405; }
.nnh-btn-gold.is-down { background:#d99d2b; }
.nnh-screen { position:absolute; left:0; right:0; top:80px; bottom:0; overflow:hidden; background:#000; }
.nnh-screen iframe { position:absolute; inset:0; width:100%; height:100%; border:0; display:block; }
.nnh-cover { position:absolute; left:0; right:0; top:80px; bottom:0; z-index:1; display:none; flex-direction:column; align-items:center;
  justify-content:center; background:${C.bg}; text-align:center; padding:0 90px; box-sizing:border-box; }
.nnh-cover .nnh-pic { width:330px; height:234px; border-radius:20px; overflow:hidden; position:relative; flex:0 0 auto; }
.nnh-cover .nnh-pic svg { position:absolute; inset:0; width:100%; height:100%; }
.nnh-cover h2 { margin:24px 0 0; font-size:28px; font-weight:600; }
.nnh-cover p { margin:10px 0 0; max-width:640px; font-size:18px; line-height:1.45; color:${C.dim}; }
.nnh-acts { display:flex; gap:14px; margin-top:24px; min-height:56px; }
.nnh-dots { display:flex; gap:10px; margin-top:22px; height:12px; }
.nnh-dots i { width:12px; height:12px; border-radius:50%; background:${C.line}; animation:nnh-dot 1.2s step-end infinite; }
.nnh-dots i:nth-child(2) { animation-delay:.4s; } .nnh-dots i:nth-child(3) { animation-delay:.8s; }
@keyframes nnh-dot { 0% { background:${C.gold}; } 33% { background:${C.line}; } }
.nnh-cover.is-short .nnh-pic { width:250px; height:177px; }
`;
  }

  function h(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  NNApps.register({
    id: 'haramain',
    mount(el, ctx) {
      const font = (ctx.palette && ctx.palette.font) || 'sans-serif';
      const root = h('div', 'nnh');
      root.appendChild(h('style', '', css(font)));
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

      /**
       * Taps on elements matching `selector` inside `host`: a finger that
       * moves more than TAP_SLOP before lifting is not a tap.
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
          down = { el: target, id: e.pointerId, x: e.clientX, y: e.clientY };
          target.classList.add('is-down');
        });
        host.addEventListener('pointermove', (e) => {
          if (down && e.pointerId === down.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_SLOP) clear();
        });
        host.addEventListener('pointerup', (e) => {
          if (!down || e.pointerId !== down.id) return;
          const target = down.el;
          const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_SLOP;
          clear();
          if (!moved) onTap(target);
        });
        host.addEventListener('pointercancel', clear);
      }

      // -------------------------------------------------- choice --
      const top = h('div', 'nnh-top', `<div class="nnh-title">Mekka i Medina</div><div class="nnh-tag">Uživo iz dvije časne džamije</div>`);
      const pick = h('div', 'nnh-pick');
      for (const key of ['makkah', 'madinah']) {
        const m = MOSQUES[key];
        const card = h('div', 'nnh-card');
        card.dataset.key = key;
        card.innerHTML = `<div class="nnh-art">${ART[key]()}<div class="nnh-live">UŽIVO</div></div>
          <div class="nnh-label"><div><b>${m.name}</b><span>${m.mosque}</span></div><div class="nnh-go">${ICON_PLAY}</div></div>`;
        pick.appendChild(card);
      }
      root.appendChild(top);
      root.appendChild(pick);
      bindTaps(pick, '.nnh-card', (card) => {
        ctx.sound.ui.tap();
        open(card.dataset.key);
      });

      // -------------------------------------------------- player --
      const player = h('div', 'nnh-player');
      const bar = h('div', 'nnh-bar');
      const toPick = h('div', 'nnh-btn nnh-btn-main', `${ICON_BACK}<span>Obje džamije</span>`);
      const info = h('div', 'nnh-info');
      const soundBtn = h('div', 'nnh-btn nnh-btn-gold', `${ICON_SOUND}<span>Uključi zvuk</span>`);
      const swap = h('div', 'nnh-btn', `${ICON_PLAY}<span></span>`);
      soundBtn.style.display = 'none';
      bar.appendChild(toPick);
      bar.appendChild(info);
      bar.appendChild(soundBtn);
      bar.appendChild(swap);
      const screen = h('div', 'nnh-screen');
      const cover = h('div', 'nnh-cover');
      player.appendChild(bar);
      player.appendChild(screen);
      player.appendChild(cover);
      root.appendChild(player);

      let mosque = null; // key of the open mosque, or null on the choice screen
      let frame = null;
      let att = null; // the source being tried: { list, idx, src, recorded, ... }
      let tick = 0;
      let probe = null;
      let waitingOnline = false;

      function setInfo(src, recorded, pill = true) {
        const m = MOSQUES[mosque];
        info.innerHTML = '';
        const b = h('b');
        b.textContent = `${m.mosque}, ${m.name}`;
        const s = h('span');
        const tag = h('i', `nnh-pill${recorded ? ' is-rec' : ''}`);
        tag.textContent = recorded ? 'SNIMAK' : 'UŽIVO';
        const by = h('em');
        by.style.fontStyle = 'normal';
        by.textContent = src ? (recorded ? `${src.by}, ${src.when}` : src.by) : '';
        if (pill) s.appendChild(tag);
        if (src) s.appendChild(by);
        info.appendChild(b);
        info.appendChild(s);
        swap.querySelector('span').textContent = MOSQUES[m.other].name;
      }

      /** The calm screen over the video: connecting, or a message with choices. */
      function showCover(title, text, actions, busy) {
        cover.innerHTML = '';
        cover.classList.toggle('is-short', actions.length > 0);
        cover.appendChild(h('div', 'nnh-pic', ART[mosque]()));
        const h2 = h('h2');
        h2.textContent = title;
        cover.appendChild(h2);
        if (text) {
          const p = h('p');
          p.textContent = text;
          cover.appendChild(p);
        }
        if (busy) cover.appendChild(h('div', 'nnh-dots', '<i></i><i></i><i></i>'));
        if (actions.length) {
          const row = h('div', 'nnh-acts');
          actions.forEach(([label, icon, kind, fn], i) => {
            const b = h('div', `nnh-btn${i === 0 ? ' nnh-btn-gold' : ''}`, `${icon}<span></span>`);
            b.querySelector('span').textContent = label;
            b.dataset.act = kind;
            b._run = fn;
            row.appendChild(b);
          });
          cover.appendChild(row);
        }
        cover.style.display = 'flex';
      }
      bindTaps(cover, '.nnh-btn', (b) => {
        ctx.sound.ui.tap();
        if (typeof b._run === 'function') b._run();
      });

      function dropFrame() {
        if (att) {
          cancel(att.timer);
          att = null;
        }
        cancel(tick);
        tick = 0;
        if (frame) {
          try {
            frame.src = 'about:blank';
          } catch {
            /* already gone */
          }
          frame.remove();
          frame = null;
        }
        soundBtn.style.display = 'none';
      }

      function stopProbe() {
        if (!probe) return;
        probe.img.onload = probe.img.onerror = null;
        cancel(probe.timer);
        probe = null;
      }

      /** Is YouTube reachable? One small picture, past the cache. */
      function checkNet(done) {
        stopProbe();
        if (!navigator.onLine) return done(false);
        const img = new Image();
        const p = { img, timer: 0 };
        const finish = (ok) => {
          if (probe !== p) return;
          stopProbe();
          done(ok);
        };
        img.onload = () => finish(img.naturalWidth > 0);
        img.onerror = () => finish(false);
        p.timer = later(() => finish(false), PROBE_MS);
        probe = p;
        img.src = `https://i.ytimg.com/vi/${MOSQUES.makkah.recorded[0].v}/default.jpg?t=${Date.now()}`;
      }

      function open(key) {
        if (disposed) return;
        mosque = key;
        ctx.setBusy(true);
        top.style.visibility = 'hidden';
        pick.style.visibility = 'hidden';
        player.style.display = 'block';
        startLive(0);
      }

      function closePlayer() {
        if (!mosque) return;
        dropFrame();
        stopProbe();
        waitingOnline = false;
        mosque = null;
        player.style.display = 'none';
        cover.style.display = 'none';
        top.style.visibility = '';
        pick.style.visibility = '';
        ctx.setBusy(false);
      }

      /** The cover while a source is being opened. */
      function connecting(recorded) {
        const m = MOSQUES[mosque];
        setInfo(null, recorded);
        if (recorded) showCover(`Otvaram snimak: ${m.mosque}`, 'Snimak počinje...', [], true);
        else showCover(`Otvaram: ${m.mosque}`, 'Spajam se na prijenos uživo...', [], true);
      }

      function startLive(idx) {
        waitingOnline = false;
        dropFrame();
        connecting(false);
        checkNet((ok) => {
          if (!mosque || disposed) return;
          if (!ok) return showOffline();
          tryLive(idx);
        });
      }

      function tryLive(idx) {
        const list = MOSQUES[mosque].live;
        if (idx >= list.length) return showDown();
        play(list[idx], false, () => tryLive(idx + 1));
      }

      function tryRecorded(idx) {
        const m = MOSQUES[mosque];
        if (idx >= m.recorded.length) return showDown(true);
        play(m.recorded[idx], true, () => tryRecorded(idx + 1));
      }

      /**
       * Plays one source behind the cover. The cover lifts once the player
       * reports that it is playing; anything else ends in `next()`.
       */
      function play(src, recorded, next) {
        dropFrame();
        if (cover.style.display === 'none' || cover.querySelector('.nnh-acts')) connecting(recorded);
        const a = { src, recorded, next, heard: false, started: false, state: -9, time: -1, moved: 0, t0: performance.now(), nudged: false, forcedMute: false, muted: false, timer: 0 };
        att = a;
        frame = document.createElement('iframe');
        frame.title = MOSQUES[mosque].mosque;
        frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
        // The page itself sends no Referer; YouTube will not play without one.
        frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.addEventListener('load', () => hello(a));
        frame.src = embedUrl(src, false);
        screen.appendChild(frame);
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
        } else if (a.state !== 2 && now - a.moved > (navigator.onLine ? STALL_MS : STALL_OFFLINE_MS)) {
          failed(a, true);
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
          const vd = inf.videoData;
          // A live stream that has ended plays on as a recording: not what was
          // asked for. The player only knows which it is once it plays.
          if (ev === 'infoDelivery' && a.started && !a.recorded && vd && vd.isLive === false) return failed(a, false);
          if (typeof inf.muted === 'boolean') {
            a.muted = inf.muted;
            soundBtn.style.display = a.started && a.muted ? 'inline-flex' : 'none';
          }
          if (typeof inf.currentTime === 'number' && inf.currentTime !== a.time) {
            a.time = inf.currentTime;
            a.moved = performance.now();
          }
        }
      }
      window.addEventListener('message', onMessage);

      function setState(a, s) {
        if (att !== a) return;
        a.state = s;
        if (s === 1 && !a.started) {
          a.started = true;
          a.moved = performance.now();
          cover.style.display = 'none';
          setInfo(a.src, a.recorded);
          soundBtn.style.display = a.muted ? 'inline-flex' : 'none';
        } else if (s === 0) {
          failed(a, false);
        }
      }

      /** This source did not work: try the next, unless the connection is gone. */
      function failed(a, silent) {
        if (att !== a) return;
        const { next } = a;
        dropFrame();
        if (!navigator.onLine) return showOffline();
        if (!silent) return next();
        // It never answered or froze: find out whether the internet is there.
        checkNet((ok) => {
          if (!mosque || disposed) return;
          if (ok) next();
          else showOffline();
        });
      }

      function showDown(noRecording) {
        dropFrame();
        const m = MOSQUES[mosque];
        const o = MOSQUES[m.other];
        setInfo(null, false, false);
        const acts = [];
        if (!noRecording) acts.push(['Gledaj snimak', ICON_FILM, 'rec', () => tryRecorded(0)]);
        acts.push([`${o.name} uživo`, ICON_PLAY, 'other', () => switchTo(m.other)]);
        acts.push(['Pokušaj ponovo', ICON_RETRY, 'retry', () => startLive(0)]);
        showCover(
          `Prijenos uživo iz ${m.nameGen} ne stiže`,
          noRecording
            ? `Prijenos iz ${m.mosqueGen} trenutno nije na YouTubeu. Možda ide prijenos iz ${o.nameGen}, ili pokušaj malo kasnije.`
            : `Ovo se ponekad desi i obično brzo prođe. U međuvremenu možeš gledati snimak iz ${m.mosqueGen} ili ${o.nameAcc} uživo.`,
          acts,
          false,
        );
      }

      function showOffline() {
        dropFrame();
        setInfo(null, false, false);
        waitingOnline = true;
        showCover(
          'Za Mekku i Medinu treba internet',
          'TV trenutno nije spojen na internet. Prijenos će sam krenuti čim veza proradi.',
          [['Pokušaj ponovo', ICON_RETRY, 'retry', () => startLive(0)]],
          false,
        );
      }

      function switchTo(key) {
        mosque = key;
        waitingOnline = false;
        startLive(0);
      }

      bindTaps(bar, '.nnh-btn', (btn) => {
        if (btn === toPick) {
          ctx.sound.ui.back();
          closePlayer();
        } else if (btn === swap && mosque) {
          ctx.sound.ui.tap();
          switchTo(MOSQUES[mosque].other);
        } else if (btn === soundBtn && att) {
          ctx.sound.ui.tap();
          post('unMute');
          post('setVolume', [100]);
          post('playVideo');
        }
      });

      const onOnline = () => {
        if (mosque && waitingOnline) {
          waitingOnline = false;
          startLive(0);
        }
      };
      const onOffline = () => {
        if (mosque && !(att && att.started)) showOffline();
      };
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);

      // The launcher's back button closes the broadcast first, then the app.
      if (ctx.onBack) {
        ctx.onBack(() => {
          if (!mosque) return false;
          ctx.sound.ui.back();
          closePlayer();
          return true;
        });
      }

      return () => {
        disposed = true;
        window.removeEventListener('message', onMessage);
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        dropFrame();
        stopProbe();
        timers.forEach((t) => {
          clearTimeout(t);
          clearInterval(t);
        });
        timers.clear();
        if (mosque) ctx.setBusy(false);
        mosque = null;
        root.remove();
      };
    },
  });
})();

/*
 * Watch: drone films of Bosnia and Herzegovina, great mosques and calm
 * nature, for the living-room TV. Rows of thumbnails that scroll sideways;
 * a tap plays the film full screen in a YouTube embed below a top strip that
 * keeps the launcher's corner buttons free.
 *
 * Every video id below was checked against YouTube's oEmbed endpoint (it
 * exists and allows embedding) on 2026-12-12. Without the internet the app
 * says so instead of showing broken pictures, and comes back by itself.
 */
(() => {
  'use strict';

  /** mins: rounded running time, shown as a badge on the card. */
  const ROWS = [
    {
      title: 'Bosnia from above',
      note: 'Drone films of Bosnia and Herzegovina',
      big: true,
      items: [
        { id: 'b6uT249hwRk', place: 'Mostar', sub: 'Stari Most and the Neretva', mins: 18, by: 'Ken Balkan Life' },
        { id: '0hLBjYAhUzE', place: 'Sarajevo', sub: 'The capital from above', mins: 60, by: 'Polychronis Film' },
        { id: 'DpuMWoRTo_M', place: 'Jajce', sub: 'Pliva waterfall and the old town', mins: 6, by: 'Travel Penguin' },
        { id: 'dyJCrzm6AWM', place: 'Kravice', sub: 'Waterfalls on the Trebižat', mins: 24, by: 'Ken Balkan Life' },
        { id: '-CI3OaH3SrU', place: 'Una', sub: 'The emerald river', mins: 13, by: 'U Prolazu' },
        { id: '99UtU9uPcp8', place: 'Blagaj', sub: 'The tekke at the Buna spring', mins: 17, by: 'Ken Balkan Life' },
        { id: '-zUQ4j-LNwY', place: 'Počitelj', sub: 'Stone town over the Neretva', mins: 15, by: 'Polychronis Film' },
        { id: 'rmf46oHdAhA', place: 'Travnik', sub: 'Town of the viziers', mins: 9, by: 'Merak Video' },
        { id: 'jHoQVTnaRyk', place: 'Konjic', sub: 'Old bridge on the Neretva', mins: 19, by: 'Ken Balkan Life' },
        { id: '1Con0GzX_-k', place: 'Neretva canyon', sub: 'River, cliffs and mountains', mins: 11, by: 'Ken Balkan Life' },
        { id: 'y3JMUskZYCA', place: 'Maglić', sub: 'Sutjeska and Trnovačko lake', mins: 3, by: 'eda-Ra' },
        { id: 'YVQAn0O3xo4', place: 'Prokoško lake', sub: 'High on Vranica', mins: 7, by: 'Alli_x23' },
        { id: 'gpcXItyPzPY', place: 'Bihać', sub: 'Town on the Una', mins: 11, by: 'Anel Redzic' },
        { id: 'Ha6XntnKTZI', place: 'Lukomir', sub: 'The highest village in Bosnia', mins: 32, by: 'Ken Balkan Life' },
        { id: 'ExdmpFFpw6I', place: 'Bosnia and Herzegovina', sub: 'An hour of calm', mins: 61, by: 'Scenic Relaxation' },
      ],
    },
    {
      title: 'Mosques of the world',
      note: 'From the air',
      items: [
        { id: 'c25Ye58FVKs', place: 'Masjid al-Haram', sub: 'Makkah', mins: 10, by: 'Travel Lapse' },
        { id: 'I_5r7YaED60', place: 'Masjid an-Nabawi', sub: 'Madinah', mins: 9, by: 'TourTheWorld' },
        { id: '2MGPVvcC5Ls', place: 'Gazi Husrev-beg', sub: 'Baščaršija, Sarajevo', mins: 4, by: 'Rajvosa' },
        { id: 'rBDtDXDiZ_g', place: 'Süleymaniye', sub: 'Istanbul', mins: 6, by: 'Cloudage 4K' },
        { id: 'Vju4U49Gvik', place: 'Sheikh Zayed', sub: 'Abu Dhabi', mins: 6, by: 'Travel Penguin' },
        { id: 'dq0PDGb94Jw', place: 'Hassan II', sub: 'Casablanca', mins: 6, by: 'Morocco by Air' },
      ],
    },
    {
      title: 'Calm nature',
      note: 'Sweden, the north and quiet forests',
      items: [
        { id: 'uYWzZ3EDuGQ', place: 'Sweden', sub: 'Forests, lakes and coast', mins: 210, by: 'Earth Relaxation' },
        { id: 'f5rZ6VYHAgo', place: 'The Nordics', sub: 'Fjords, lakes and islands', mins: 60, by: 'Scenic Relaxation' },
        { id: 'F3UAgX2HkGQ', place: 'Swedish Lapland', sub: 'Snow and northern forests', mins: 6, by: 'Around The World 4K' },
        { id: '77HsHkOEnUI', place: 'Northern lights', sub: 'Tromsø, in real time', mins: 61, by: 'Night Lights Films' },
        { id: 'Zg46yi9KL6s', place: 'Only nature', sub: 'No music, just its sounds', mins: 60, by: 'Nature Relaxation Films' },
        { id: 'X_O-0fYQT8g', place: 'Forests of Europe', sub: 'Streams, deer and old woods', mins: 191, by: 'Relaxation Film' },
      ],
    },
  ];

  const TAP_SLOP = 12; // px a finger may move and still count as a tap
  const FLING_GUARD = 140; // ms: a touch this soon after scrolling just stops it
  const THUMB_FAILS = 3; // this many failed thumbnails and none loaded: offline

  const thumbUrl = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  const embedUrl = (id) =>
    `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1&modestbranding=1&iv_load_policy=3`;

  function runtime(mins) {
    if (mins < 60) return `${mins} min`;
    const halves = Math.round(mins / 30);
    const h = Math.floor(halves / 2);
    return `${h}${halves % 2 ? '½' : ''} h`;
  }

  function css(p) {
    return `
.nnv { position:absolute; inset:0; overflow:hidden; color:${p.ink}; font-family:${p.font};
  -webkit-font-smoothing:antialiased; user-select:none; -webkit-user-select:none; -webkit-tap-highlight-color:transparent; }
.nnv-bg { position:absolute; inset:0; }
.nnv-top { position:absolute; left:0; right:0; top:0; height:72px; z-index:2;
  display:flex; flex-direction:column; align-items:center; justify-content:flex-start; padding-top:14px; box-sizing:border-box; }
.nnv-brand { display:flex; align-items:center; gap:10px; font-size:26px; font-weight:700; letter-spacing:.01em; }
.nnv-brand svg { width:26px; height:26px; }
.nnv-tag { margin-top:3px; font-size:13px; color:${p.dim}; letter-spacing:.02em; }

.nnv-browse { position:absolute; left:0; right:0; top:72px; bottom:0; overflow-x:hidden; overflow-y:auto;
  touch-action:pan-x pan-y; overscroll-behavior:contain; scroll-snap-type:y proximity; scroll-padding-top:4px;
  scrollbar-width:none; padding:4px 0 24px; box-sizing:border-box; }
.nnv-fade { position:absolute; left:0; right:0; top:72px; height:16px; z-index:1; pointer-events:none;
  background:linear-gradient(rgba(6,10,26,.95), rgba(6,10,26,0)); }
.nnv-browse::-webkit-scrollbar, .nnv-strip::-webkit-scrollbar { display:none; }
.nnv-row { scroll-snap-align:start; margin-bottom:6px; }
.nnv-rowhead { display:flex; align-items:baseline; gap:14px; padding:0 34px 6px; }
.nnv-rowtitle { font-size:22px; font-weight:700; margin:0; }
.nnv-rownote { font-size:14px; color:${p.dim}; }
.nnv-strip { display:flex; gap:18px; overflow-x:auto; overflow-y:hidden; touch-action:pan-x pan-y;
  overscroll-behavior-x:contain; scroll-snap-type:x mandatory; scroll-padding-inline:34px;
  padding:6px 34px 8px; scrollbar-width:none; }
.nnv-strip::after { content:''; flex:0 0 16px; }
.nnv-card { flex:0 0 auto; width:224px; scroll-snap-align:start; cursor:pointer; }
.nnv-big .nnv-card { width:288px; }
.nnv-thumb { position:relative; width:100%; aspect-ratio:16/9; border-radius:16px; overflow:hidden;
  background:linear-gradient(135deg, #16224a, #0b1430 60%, #121a3d);
  box-shadow:0 0 0 1px rgba(255,255,255,.07), 0 8px 22px rgba(0,0,0,.35);
  transition:transform .16s ease, box-shadow .16s ease; }
.nnv-thumb img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; opacity:0; transition:opacity .35s ease; }
.nnv-thumb img.is-in { opacity:1; }
.nnv-thumb::after { content:''; position:absolute; inset:0; border-radius:16px;
  background:linear-gradient(180deg, rgba(5,8,22,0) 55%, rgba(5,8,22,.55) 100%); pointer-events:none; }
.nnv-time { position:absolute; right:9px; bottom:8px; z-index:1; padding:3px 9px; border-radius:999px;
  font-size:13px; font-weight:600; background:rgba(5,8,22,.72); color:${p.white}; }
.nnv-last { position:absolute; left:9px; top:8px; z-index:1; padding:3px 10px; border-radius:999px;
  font-size:12px; font-weight:700; background:${p.gold}; color:#1c1305; }
.nnv-ph { position:absolute; inset:0; display:none; align-items:center; justify-content:center; }
.nnv-ph svg { width:44%; height:auto; opacity:.55; }
.nnv-card.no-thumb .nnv-ph { display:flex; }
.nnv-card.is-down .nnv-thumb { transform:scale(.965);
  box-shadow:0 0 0 3px ${p.gold}, 0 0 26px 6px rgba(251,191,36,.38); }
.nnv-place { margin:9px 2px 0; font-size:18px; font-weight:650; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.nnv-sub { margin:3px 2px 0; font-size:14px; color:${p.dim}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }

.nnv-off { position:absolute; inset:0; z-index:3; display:none; flex-direction:column; align-items:center; justify-content:center;
  text-align:center; padding:0 120px; box-sizing:border-box; }
.nnv-off > svg { width:170px; height:auto; margin-bottom:18px; }
.nnv-off h2 { margin:0; font-size:32px; font-weight:700; }
.nnv-off p { margin:12px 0 0; font-size:18px; line-height:1.5; color:${p.dim}; max-width:560px; }
.nnv-btn { display:inline-flex; align-items:center; gap:10px; height:56px; padding:0 26px; border-radius:28px;
  font:600 18px ${p.font}; color:${p.ink}; background:rgba(255,255,255,.1); border:1px solid rgba(255,255,255,.18);
  cursor:pointer; transition:transform .14s ease, background .14s ease, box-shadow .14s ease; touch-action:manipulation; }
.nnv-btn svg { width:22px; height:22px; }
.nnv-btn.is-down { transform:scale(.96); background:rgba(255,255,255,.18); box-shadow:0 0 22px 4px rgba(125,211,252,.28); }
.nnv-btn-main { background:${p.white}; color:#0b1430; border-color:transparent; }
.nnv-btn-main.is-down { background:#dbeafe; }
.nnv-off .nnv-btn { margin-top:28px; }
.nnv-wait { margin-top:28px; height:56px; display:none; align-items:center; font-size:17px; color:${p.dim}; }

.nnv-player { position:absolute; inset:0; z-index:4; display:none; background:#000; }
.nnv-bar { position:absolute; left:0; right:0; top:0; height:80px; box-sizing:border-box;
  padding:12px 148px 12px 84px; display:flex; align-items:center; gap:16px;
  background:linear-gradient(${p.sky2}, ${p.sky}); border-bottom:1px solid rgba(255,255,255,.08); }
.nnv-info { flex:1 1 auto; min-width:0; text-align:center; }
.nnv-info b { display:block; font-size:20px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.nnv-info span { display:block; margin-top:2px; font-size:13px; color:${p.dim}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.nnv-next { max-width:250px; }
.nnv-next span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.nnv-screen { position:absolute; left:0; right:0; top:80px; bottom:0; overflow:hidden; background:#000; }
.nnv-poster { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; }
.nnv-poster img { position:absolute; inset:0; width:100%; height:100%; object-fit:contain; opacity:.35; }
.nnv-poster span { position:relative; font-size:18px; color:${p.dim}; }
.nnv-screen iframe { position:absolute; inset:0; width:100%; height:100%; border:0; display:block; }
`;
  }

  const ICON_PLAY = `<svg viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="#fbbf24"/><path d="M10.2 8.2 L18.2 13 L10.2 17.8 Z" fill="#050816"/></svg>`;
  const ICON_GRID = `<svg viewBox="0 0 22 22" aria-hidden="true" fill="currentColor"><rect x="2" y="2" width="7.5" height="7.5" rx="2"/><rect x="12.5" y="2" width="7.5" height="7.5" rx="2"/><rect x="2" y="12.5" width="7.5" height="7.5" rx="2"/><rect x="12.5" y="12.5" width="7.5" height="7.5" rx="2"/></svg>`;
  const ICON_NEXT = `<svg viewBox="0 0 22 22" aria-hidden="true" fill="currentColor"><path d="M4 4.5 L13.5 11 L4 17.5 Z"/><rect x="15" y="4.5" width="3" height="13" rx="1.2"/></svg>`;
  const ICON_RETRY = `<svg viewBox="0 0 22 22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11a7 7 0 1 1-2.05-4.95"/><path d="M18.5 3.5v4.2h-4.2"/></svg>`;
  /** A bridge arch over water: stands in for a missing thumbnail. */
  const ICON_ARCH = `<svg viewBox="0 38 96 52" aria-hidden="true"><path d="M6 76 L17 76 C22 59 33 50 48 50 C63 50 74 59 79 76 L90 76 L90 67 C79 51 65 43 48 43 C31 43 17 51 6 67 Z" fill="#f0f9ff"/><path d="M10 85 q6.5 -4.5 13 0 t13 0 t13 0 t13 0 t13 0 t13 0" fill="none" stroke="#7dd3fc" stroke-width="4.5" stroke-linecap="round"/></svg>`;
  /** The offline picture: no signal over the bridge from the app icon. */
  const ICON_OFFLINE = `<svg viewBox="0 0 150 120" aria-hidden="true">
    <g fill="none" stroke="rgba(240,249,255,.5)" stroke-width="5" stroke-linecap="round">
      <path d="M66.5 41.5 A12 12 0 0 1 83.5 41.5"/><path d="M59.4 34.4 A22 22 0 0 1 90.6 34.4"/><path d="M52.4 27.4 A32 32 0 0 1 97.6 27.4"/>
    </g>
    <circle cx="75" cy="50" r="4" fill="rgba(240,249,255,.5)"/>
    <path d="M55 16 L95 54" stroke="#fbbf24" stroke-width="5" stroke-linecap="round"/>
    <g transform="translate(15 6) scale(1.25)">
      <path d="M6 76 L17 76 C22 59 33 50 48 50 C63 50 74 59 79 76 L90 76 L90 67 C79 51 65 43 48 43 C31 43 17 51 6 67 Z" fill="rgba(240,249,255,.88)"/>
      <path d="M10 85 q6.5 -4.5 13 0 t13 0 t13 0 t13 0 t13 0 t13 0" fill="none" stroke="#7dd3fc" stroke-width="3.6" stroke-linecap="round"/>
    </g>
  </svg>`;

  function h(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  NNApps.register({
    id: 'videos',
    mount(el, ctx) {
      const p = ctx.palette;
      const kit = ctx.kit || window.NNKit;
      const root = h('div', 'nnv');
      const style = h('style', '', css(p));
      root.appendChild(style);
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
      let disposed = false;

      // ---------------------------------------------------- sky --
      const bg = h('div', 'nnv-bg');
      root.appendChild(bg);
      const sky = kit.fitCanvas(bg, (w, hgt) => {
        const g = sky.ctx;
        g.clearRect(0, 0, w, hgt);
        g.drawImage(kit.paintSky(w, hgt, { stars: 110, seed: 7 }), 0, 0, w, hgt);
        // A low, soft glow on the horizon, like a city far away at night.
        const glow = g.createRadialGradient(w * 0.5, hgt * 1.15, 0, w * 0.5, hgt * 1.15, hgt * 0.95);
        glow.addColorStop(0, 'rgba(125, 211, 252, 0.16)');
        glow.addColorStop(0.5, 'rgba(167, 139, 250, 0.06)');
        glow.addColorStop(1, 'rgba(167, 139, 250, 0)');
        g.fillStyle = glow;
        g.fillRect(0, 0, w, hgt);
      });

      // ------------------------------------------------ header --
      const top = h('div', 'nnv-top');
      top.innerHTML = `<div class="nnv-brand">${ICON_PLAY}<span>Watch</span></div><div class="nnv-tag">Bosnia from above, mosques and calm nature</div>`;
      top.appendChild(h('div', 'nnv-fade'));
      root.appendChild(top);

      // ------------------------------------------------ browse --
      let browse = null;
      let pending = []; // thumbnails waiting for the connection check
      let thumbsOk = 0;
      let thumbsBad = 0;
      let lastScroll = 0;
      const onScroll = () => {
        lastScroll = performance.now();
      };

      function cardFor(item, rowIndex, itemIndex, lastId) {
        const card = h('div', 'nnv-card');
        card.dataset.id = item.id;
        card.dataset.row = String(rowIndex);
        card.dataset.item = String(itemIndex);
        const thumb = h('div', 'nnv-thumb');
        const img = new Image();
        img.alt = '';
        img.decoding = 'async';
        img.loading = rowIndex === 0 ? 'eager' : 'lazy';
        img.draggable = false;
        img.onload = () => {
          // YouTube answers a missing picture with a tiny grey placeholder.
          if (img.naturalWidth < 200) return img.onerror();
          img.classList.add('is-in');
          thumbsOk++;
        };
        img.onerror = () => {
          card.classList.add('no-thumb');
          img.remove();
          thumbsBad++;
          if (thumbsOk === 0 && thumbsBad >= THUMB_FAILS) showOffline();
        };
        pending.push({ img, url: thumbUrl(item.id) });
        thumb.appendChild(img);
        thumb.appendChild(h('div', 'nnv-ph', ICON_ARCH));
        const time = h('div', 'nnv-time');
        time.textContent = runtime(item.mins);
        thumb.appendChild(time);
        card.appendChild(thumb);
        if (item.id === lastId) markLast(card);
        const place = h('div', 'nnv-place');
        place.textContent = item.place;
        const sub = h('div', 'nnv-sub');
        sub.textContent = item.sub;
        card.appendChild(place);
        card.appendChild(sub);
        return card;
      }

      function buildBrowse() {
        if (browse) {
          browse.removeEventListener('scroll', onScroll, true);
          browse.remove();
        }
        thumbsOk = 0;
        thumbsBad = 0;
        pending = [];
        const lastId = ctx.store.get('last', null);
        browse = h('div', 'nnv-browse');
        let lastCard = null;
        ROWS.forEach((row, r) => {
          const section = h('section', `nnv-row${row.big ? ' nnv-big' : ''}`);
          const head = h('div', 'nnv-rowhead');
          const title = h('h2', 'nnv-rowtitle');
          title.textContent = row.title;
          const note = h('span', 'nnv-rownote');
          note.textContent = row.note;
          head.appendChild(title);
          head.appendChild(note);
          const strip = h('div', 'nnv-strip');
          row.items.forEach((item, i) => {
            const card = cardFor(item, r, i, lastId);
            if (item.id === lastId) lastCard = { card, strip, r };
            strip.appendChild(card);
          });
          section.appendChild(head);
          section.appendChild(strip);
          browse.appendChild(section);
        });
        browse.addEventListener('scroll', onScroll, true);
        bindTaps(browse, '.nnv-card', (card) => {
          const r = Number(card.dataset.row);
          const i = Number(card.dataset.item);
          ctx.sound.ui.tap();
          play(r, i);
        });
        root.insertBefore(browse, top);
        // Bring the last watched film into view, without animating.
        if (lastCard) {
          lastCard.strip.scrollLeft = Math.max(0, lastCard.card.offsetLeft - 34);
          if (lastCard.r > 0) browse.scrollTop = lastCard.card.closest('.nnv-row').offsetTop - 4;
        }
      }

      /** Starts loading the thumbnails once the connection is known to work. */
      function fillThumbs() {
        pending.forEach(({ img, url }) => {
          img.src = url;
        });
        pending = [];
      }

      /** A small gold "Last watched" tag on one card (and off the others). */
      function markLast(card) {
        const tag = (browse && browse.querySelector('.nnv-last')) || h('div', 'nnv-last');
        tag.textContent = 'Last watched';
        card.querySelector('.nnv-thumb').appendChild(tag);
      }

      /**
       * Taps on elements matching `selector` inside `host`. A finger that
       * moves more than TAP_SLOP, or that lands while a list is still gliding,
       * is a scroll, not a tap. The browser's own pan cancels the pointer too.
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

      // ----------------------------------------------- offline --
      const off = h('div', 'nnv-off');
      off.innerHTML = `${ICON_OFFLINE}<h2>Videos need the internet</h2>
        <p>The TV is not online right now. The films will come back here by themselves when the connection returns.</p>`;
      const retry = h('div', 'nnv-btn', `${ICON_RETRY}<span>Try again</span>`);
      const wait = h('div', 'nnv-wait');
      wait.textContent = 'Checking the connection...';
      off.appendChild(retry);
      off.appendChild(wait);
      root.appendChild(off);
      let offline = false;
      let probeId = 0;
      let probing = false;

      function showOffline() {
        if (disposed) return;
        offline = true;
        if (browse) {
          browse.removeEventListener('scroll', onScroll, true);
          browse.remove();
          browse = null;
        }
        pending = [];
        off.style.display = 'flex';
        retry.style.display = 'inline-flex';
        wait.style.display = 'none';
        top.style.display = 'none';
      }

      function showBrowse() {
        offline = false;
        off.style.display = 'none';
        top.style.display = 'flex';
        buildBrowse();
      }

      /**
       * Fetches one small thumbnail, past the cache, before loading the rest:
       * without the internet that is one failed request instead of thirty,
       * and pictures cached earlier cannot pretend the TV is online.
       */
      function check() {
        if (disposed || probing) return;
        if (!navigator.onLine) return showOffline();
        if (offline) {
          retry.style.display = 'none';
          wait.style.display = 'flex';
        } else if (!browse) showBrowse();
        probing = true;
        const id = ++probeId;
        const probe = new Image();
        let timer = 0;
        const done = (ok) => {
          if (disposed || !probing || id !== probeId) return;
          probing = false;
          clearTimeout(timer);
          timers.delete(timer);
          probe.onload = probe.onerror = null;
          if (!ok || !navigator.onLine) return showOffline();
          if (offline || !browse) showBrowse();
          fillThumbs();
        };
        probe.onload = () => done(probe.naturalWidth > 0);
        probe.onerror = () => done(false);
        timer = later(() => done(false), 10000);
        probe.src = `https://i.ytimg.com/vi/${ROWS[0].items[0].id}/default.jpg?t=${Date.now()}`;
      }
      bindTaps(off, '.nnv-btn', () => check());

      const onOnline = () => {
        if (offline) check();
      };
      const onOffline = () => {
        if (!playing) showOffline();
      };
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);

      // ------------------------------------------------ player --
      const player = h('div', 'nnv-player');
      const bar = h('div', 'nnv-bar');
      const toList = h('div', 'nnv-btn nnv-btn-main', `${ICON_GRID}<span>All videos</span>`);
      const info = h('div', 'nnv-info');
      const next = h('div', 'nnv-btn nnv-next', `${ICON_NEXT}<span></span>`);
      bar.appendChild(toList);
      bar.appendChild(info);
      bar.appendChild(next);
      const screen = h('div', 'nnv-screen');
      player.appendChild(bar);
      player.appendChild(screen);
      root.appendChild(player);
      let playing = null; // { r, i }
      let frame = null;

      function dropFrame() {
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
        screen.replaceChildren();
      }

      function play(r, i) {
        if (disposed) return;
        if (!navigator.onLine) return showOffline();
        const row = ROWS[r];
        const item = row && row.items[i];
        if (!item) return;
        dropFrame();
        playing = { r, i };
        ctx.store.set('last', item.id);
        ctx.setBusy(true);

        info.innerHTML = '';
        const b = h('b');
        b.textContent = item.place;
        const s = h('span');
        s.textContent = `${item.sub}  ·  ${item.by} on YouTube`;
        info.appendChild(b);
        info.appendChild(s);
        const after = row.items[(i + 1) % row.items.length];
        next.querySelector('span').textContent = `Next: ${after.place}`;

        const poster = h('div', 'nnv-poster');
        const pimg = new Image();
        pimg.alt = '';
        pimg.onerror = () => pimg.remove();
        pimg.src = thumbUrl(item.id);
        const label = h('span');
        label.textContent = 'Starting the film...';
        poster.appendChild(pimg);
        poster.appendChild(label);
        screen.appendChild(poster);

        frame = document.createElement('iframe');
        frame.title = item.place;
        frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
        frame.setAttribute('allowfullscreen', '');
        // The page itself sends no Referer; YouTube will not play without one.
        frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.src = embedUrl(item.id);
        screen.appendChild(frame);

        player.style.display = 'block';
        if (browse) browse.style.visibility = 'hidden';
        top.style.visibility = 'hidden';
      }

      function closePlayer() {
        if (!playing) return;
        dropFrame();
        playing = null;
        player.style.display = 'none';
        top.style.visibility = '';
        ctx.setBusy(false);
        if (!navigator.onLine) return showOffline();
        if (!browse) return;
        browse.style.visibility = '';
        const id = ctx.store.get('last', null);
        const card = [...browse.querySelectorAll('.nnv-card')].find((c) => c.dataset.id === id);
        if (card) markLast(card);
      }

      bindTaps(bar, '.nnv-btn', (btn) => {
        if (btn === toList) closePlayer();
        else if (btn === next && playing) {
          const row = ROWS[playing.r];
          play(playing.r, (playing.i + 1) % row.items.length);
        }
      });

      // The launcher's back button closes a playing video first, then the app.
      if (ctx.onBack) {
        ctx.onBack(() => {
          if (!playing) return false;
          ctx.sound.ui.back();
          closePlayer();
          return true;
        });
      }

      // ------------------------------------------------- start --
      check();

      return () => {
        disposed = true;
        timers.forEach((t) => clearTimeout(t));
        timers.clear();
        probing = false;
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        dropFrame();
        if (playing) ctx.setBusy(false);
        playing = null;
        if (browse) browse.removeEventListener('scroll', onScroll, true);
        sky.dispose();
        root.remove();
      };
    },
  });
})();

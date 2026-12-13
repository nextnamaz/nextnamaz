/*
 * Family photos: a slideshow of the photos sent from the family's phones
 * (pi-local/phone keeps them on the Pi, newest 300).
 *
 * A slow drift and zoom on each photo, a cross-fade every 12 s, and behind
 * it the same photo shrunk to a few pixels and stretched back up, dimmed:
 * a soft backdrop without any blur filter. Tap to pause and see when it was
 * sent; swipe for the next or the one before. Photos from the last three
 * days come first, then the rest in a shuffled round, again and again.
 *
 * Steady on the Pi: two slides that take turns, one photo preloaded, and
 * the photo that faded out is let go.
 */
(() => {
  'use strict';

  const LIST = '/nn-phone/api/photos';
  const INFO = '/nn-phone/api/info';
  const FILE = '/nn-phone/photos/';
  const NAME = /^\d{8}-\d{6}-[0-9a-f]{6}\.jpg$/;
  const EVERY_MS = 12_000;
  const FADE_MS = 1600;
  const RECENT_MS = 3 * 86_400_000;
  const REFRESH_MS = 10 * 60_000;
  const EMPTY_REFRESH_MS = 60_000;
  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';
  const FETCH = { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' };
  const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5v14M15.5 5v14"/></svg>';
  const WIFI = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 8.8a14 14 0 0 1 19 0M5.5 12.3a9.5 9.5 0 0 1 13 0M8.6 15.7a5 5 0 0 1 6.8 0"/><path d="M12 19.5h.01"/></svg>';

  const STYLE = `
.nnpf { position: absolute; inset: 0; overflow: hidden; background: #070b1c; color: #f2f4fa; font: 400 20px/1.3 ${FONT};
  touch-action: none; user-select: none; -webkit-user-select: none; }
.nnpf * { box-sizing: border-box; }
.nnpf-slide { position: absolute; inset: 0; opacity: 0; }
.nnpf-bd { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.nnpf-ph { position: absolute; left: 3%; top: 3%; width: 94%; height: 94%; object-fit: contain; transform-origin: 50% 50%; }
.nnpf-info { position: absolute; left: 20px; bottom: 20px; z-index: 3; display: flex; align-items: center; gap: 14px; height: 54px;
  padding: 0 24px 0 18px; border-radius: 27px; background: rgba(14, 21, 48, .88); font-size: 20px; white-space: nowrap; }
.nnpf-info[hidden] { display: none; }
.nnpf-info svg { width: 24px; height: 24px; fill: none; stroke: #f2b33d; stroke-width: 2.6; stroke-linecap: round; }
.nnpf-info .nnpf-n { color: #8f98b3; }
.nnpf-info.playing svg { display: none; }
.nnpf-empty { position: absolute; inset: 0; z-index: 4; display: flex; align-items: center; justify-content: center; gap: 6vw;
  padding: 76px 5vw 28px; background: #070b1c; }
.nnpf-empty[hidden] { display: none; }
.nnpf-code { flex: none; display: flex; flex-direction: column; align-items: center; gap: 16px; }
.nnpf-code[hidden] { display: none; }
.nnpf-qr { width: min(360px, 62vh); height: min(360px, 62vh); padding: 6px; border-radius: 26px; background: #fff; }
.nnpf-qr svg { display: block; width: 100%; height: 100%; }
.nnpf-wifi { display: flex; align-items: center; gap: 10px; margin: 0; color: #b9c0d6; font-size: 18px; white-space: nowrap; }
.nnpf-wifi svg { width: 24px; height: 24px; fill: none; stroke: #f2b33d; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.nnpf-copy { max-width: 480px; }
.nnpf-copy h1 { margin: 0 0 14px; font-size: 40px; font-weight: 600; letter-spacing: -.01em; line-height: 1.12; }
.nnpf-copy p { margin: 0 0 18px; color: #d6dbea; font-size: 21px; }
.nnpf-pin { display: inline-flex; align-items: center; gap: 16px; height: 70px; padding: 0 24px; border-radius: 20px; background: #0e1530; }
.nnpf-pin[hidden] { display: none; }
.nnpf-pin span { color: #8f98b3; font-size: 19px; font-weight: 600; letter-spacing: .08em; }
.nnpf-pin b { font-size: 44px; font-weight: 600; letter-spacing: .2em; margin-right: -.2em; font-variant-numeric: tabular-nums; }
`;

  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // Written out by hand: the Pi's Chromium may not carry Bosnian dates.
  const MONTHS = ['januara', 'februara', 'marta', 'aprila', 'maja', 'juna', 'jula', 'augusta', 'septembra', 'oktobra', 'novembra', 'decembra'];
  const ON_DAY = ['u nedjelju', 'u ponedjeljak', 'u utorak', 'u srijedu', 'u četvrtak', 'u petak', 'u subotu'];

  function sentText(at) {
    const d = new Date(at);
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (at >= today) return `Poslano danas u ${time}`;
    if (at >= today - 86_400_000) return `Poslano jučer u ${time}`;
    if (at >= today - 6 * 86_400_000) return `Poslano ${ON_DAY[d.getDay()]} u ${time}`;
    const year = d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}.` : '';
    return `Poslano ${d.getDate()}. ${MONTHS[d.getMonth()]}${year}`;
  }

  NNApps.register({
    id: 'photos',
    mount(el, ctx) {
      const root = document.createElement('div');
      root.className = 'nnpf';
      root.innerHTML = `<style>${STYLE}</style>
        <div class="nnpf-slide"><canvas class="nnpf-bd" width="40" height="24"></canvas><img class="nnpf-ph" alt=""></div>
        <div class="nnpf-slide"><canvas class="nnpf-bd" width="40" height="24"></canvas><img class="nnpf-ph" alt=""></div>
        <div class="nnpf-info" hidden>${PAUSE}<span class="nnpf-when"></span><span class="nnpf-n"></span></div>
        <div class="nnpf-empty" hidden>
          <div class="nnpf-code" hidden><div class="nnpf-qr"></div><p class="nnpf-wifi">${WIFI}<span>Telefon mora biti na kućnom Wi-Fi-ju</span></p></div>
          <div class="nnpf-copy"><h1></h1><p></p><div class="nnpf-pin" hidden><span>PIN</span><b></b></div></div>
        </div>`;
      el.appendChild(root);
      const slides = Array.from(root.querySelectorAll('.nnpf-slide'));
      const info = root.querySelector('.nnpf-info');
      const empty = root.querySelector('.nnpf-empty');

      let alive = true;
      let list = []; // [{ name, at }], newest first, as the server has them
      let order = []; // names, in the order they play
      let pos = -1; // index in order of the photo on screen
      let front = -1; // which slide is on top
      let paused = false;
      let seq = 0;
      let preload = null; // { name, img }: only ever the next one
      let timer = null;
      let infoTimer = null;
      let emptyTimer = null;
      const anims = [null, null];
      const cleanTimers = [null, null];

      // ----------------------------------------------------- photos list --

      async function fetchList() {
        try {
          const res = await fetch(LIST, FETCH);
          if (!res.ok) return null;
          const data = await res.json();
          if (!data || !Array.isArray(data.photos)) return null;
          return data.photos
            .filter((p) => p && typeof p.name === 'string' && NAME.test(p.name))
            .map((p) => ({ name: p.name, at: Number(p.at) || 0 }));
        } catch {
          return null;
        }
      }

      function freshOrder(first) {
        const now = Date.now();
        const recent = list.filter((p) => now - p.at < RECENT_MS).map((p) => p.name);
        const rest = shuffle(list.filter((p) => now - p.at >= RECENT_MS).map((p) => p.name));
        const next = recent.concat(rest);
        const i = first ? next.indexOf(first) : -1;
        if (i > 0) {
          next.splice(i, 1);
          next.unshift(first);
        }
        return next;
      }

      async function refresh(jumpTo) {
        const got = await fetchList();
        if (!alive) return;
        if (got === null) {
          if (!list.length) showEmpty();
          return;
        }
        const known = new Set(list.map((p) => p.name));
        const added = got.filter((p) => !known.has(p.name)).map((p) => p.name);
        const still = new Set(got.map((p) => p.name));
        list = got;
        if (!list.length) {
          order = [];
          pos = -1;
          showEmpty();
          return;
        }
        if (!empty.hidden || pos < 0 || !order.length) {
          hideEmpty();
          order = freshOrder(jumpTo);
          pos = -1;
          go(0);
          return;
        }
        const current = order[pos];
        order = order.filter((n) => still.has(n));
        pos = order.indexOf(current);
        // New photos play next, newest first.
        order.splice(pos + 1, 0, ...added.filter((n) => !order.includes(n)));
        for (const p of list) if (!order.includes(p.name)) order.push(p.name);
        if (jumpTo) jump(jumpTo);
        else preloadNext();
      }

      // ------------------------------------------------------- showing --

      function makeImage(name) {
        const img = new Image();
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.alt = '';
        img.src = FILE + name;
        return img;
      }

      function load(name) {
        let img;
        if (preload && preload.name === name) {
          img = preload.img;
          preload = null;
        } else {
          img = makeImage(name);
        }
        return new Promise((resolve, reject) => {
          const give = setTimeout(() => reject(new Error('slow')), 20_000);
          img.decode().then(
            () => {
              clearTimeout(give);
              resolve(img);
            },
            () => {
              clearTimeout(give);
              if (img.complete && img.naturalWidth) resolve(img);
              else reject(new Error('broken'));
            }
          );
        });
      }

      function preloadNext() {
        if (order.length < 2) return;
        const name = order[pos + 1 < order.length ? pos + 1 : 0];
        if (preload && preload.name === name) return;
        if (preload) preload.img.removeAttribute('src');
        const img = makeImage(name);
        img.decode().catch(() => {});
        preload = { name, img };
      }

      async function go(index) {
        if (!alive || !order.length) return;
        if (index >= order.length) {
          order = freshOrder(); // a new round, freshly shuffled
          index = 0;
        }
        if (index < 0) index = order.length - 1;
        const name = order[index];
        const mine = ++seq;
        clearTimeout(timer);
        let img;
        try {
          img = await load(name);
        } catch {
          if (!alive || mine !== seq) return;
          // Gone or broken: leave it out and carry on with the next one.
          order.splice(index, 1);
          list = list.filter((p) => p.name !== name);
          if (index < pos) pos--;
          if (!list.length) {
            showEmpty();
            return;
          }
          timer = setTimeout(() => go(index), 400);
          return;
        }
        if (!alive || mine !== seq) return;
        pos = index;
        present(img);
        preloadNext();
        schedule();
      }

      /** The photo shrunk to a few pixels: stretched back up, it's a soft wash. */
      function backdrop(canvas, img) {
        const g = canvas.getContext('2d');
        const cw = canvas.width;
        const ch = canvas.height;
        const s = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
        const w = img.naturalWidth * s;
        const h = img.naturalHeight * s;
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.clearRect(0, 0, cw, ch);
        g.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
        g.fillStyle = 'rgba(5, 8, 22, 0.58)';
        g.fillRect(0, 0, cw, ch);
      }

      function drift(img) {
        if (typeof img.animate !== 'function') return null;
        const zoomIn = Math.random() < 0.6;
        const a = Math.random() * Math.PI * 2;
        // Small enough that the whole photo stays on screen.
        const dx = Math.cos(a) * 0.9;
        const dy = Math.sin(a) * 0.9;
        const from = `translate(${-dx}%, ${-dy}%) scale(${zoomIn ? 1 : 1.06})`;
        const to = `translate(${dx}%, ${dy}%) scale(${zoomIn ? 1.06 : 1})`;
        return img.animate([{ transform: from }, { transform: to }], {
          duration: EVERY_MS + FADE_MS * 2,
          easing: 'linear',
          fill: 'both',
        });
      }

      function present(img) {
        const next = front < 0 ? 0 : 1 - front;
        const slide = slides[next];
        clearTimeout(cleanTimers[next]);
        if (anims[next]) anims[next].cancel();
        img.className = 'nnpf-ph';
        slide.querySelector('.nnpf-ph').replaceWith(img);
        backdrop(slide.querySelector('.nnpf-bd'), img);
        anims[next] = drift(img);
        if (paused && anims[next]) anims[next].pause();
        slide.style.transition = 'none';
        slide.style.opacity = '0';
        slide.style.zIndex = '2';
        void slide.offsetWidth;
        slide.style.transition = front < 0 ? 'opacity .5s ease' : `opacity ${FADE_MS}ms ease`;
        slide.style.opacity = '1';
        if (front >= 0) {
          const old = front;
          slides[old].style.zIndex = '1';
          // The old photo stays under the new one until it has faded in.
          cleanTimers[old] = setTimeout(() => {
            if (!alive || front === old) return;
            slides[old].style.transition = 'none';
            slides[old].style.opacity = '0';
            if (anims[old]) anims[old].cancel();
            anims[old] = null;
            slides[old].querySelector('.nnpf-ph').removeAttribute('src');
          }, FADE_MS + 150);
        }
        front = next;
        paintInfo();
      }

      function schedule() {
        clearTimeout(timer);
        if (!paused && order.length > 1) timer = setTimeout(() => go(pos + 1), EVERY_MS);
      }

      function jump(name) {
        const i = order.indexOf(name);
        if (i < 0) {
          refresh(name);
          return;
        }
        if (paused) setPaused(false);
        if (i === pos) return;
        go(i);
      }

      // ------------------------------------------------- pause and info --

      function paintInfo() {
        const p = list.find((x) => x.name === order[pos]);
        info.querySelector('.nnpf-when').textContent = p ? sentText(p.at) : '';
        info.querySelector('.nnpf-n').textContent = pos >= 0 && order.length > 1 ? `${pos + 1} / ${order.length}` : '';
        info.classList.toggle('playing', !paused);
      }

      function setPaused(value) {
        paused = value;
        const a = anims[front];
        if (a) {
          if (paused) a.pause();
          else a.play();
        }
        clearTimeout(infoTimer);
        info.hidden = !paused;
        paintInfo();
        schedule();
      }

      function peek() {
        if (paused) return;
        info.hidden = false;
        clearTimeout(infoTimer);
        infoTimer = setTimeout(() => {
          if (!paused) info.hidden = true;
        }, 3500);
      }

      // ---------------------------------------------------------- empty --

      async function showEmpty() {
        clearTimeout(timer);
        seq++;
        info.hidden = true;
        empty.hidden = false;
        clearTimeout(emptyTimer);
        emptyTimer = setTimeout(() => refresh(), EMPTY_REFRESH_MS);
        let link = null;
        try {
          const res = await fetch(INFO, FETCH);
          const data = res.ok ? await res.json() : null;
          if (data && typeof data.url === 'string' && /^\d{4}$/.test(String(data.pin))) link = data;
        } catch {
          link = null;
        }
        let code = '';
        if (link) {
          try {
            const phone = await ctx.kit.loadApp('phone');
            code = phone && phone.qr ? phone.qr.svg(link.url) : '';
          } catch {
            code = '';
          }
        }
        if (!alive || empty.hidden) return;
        const h1 = empty.querySelector('h1');
        const p = empty.querySelector('.nnpf-copy p');
        const box = empty.querySelector('.nnpf-code');
        const pin = empty.querySelector('.nnpf-pin');
        if (link && code) {
          h1.textContent = 'Pošalji slike s telefona';
          p.textContent = 'Skeniraj kod kamerom na telefonu, pa pod Slike odaberi slike. Vrtit će se ovdje.';
          box.querySelector('.nnpf-qr').innerHTML = code;
          box.hidden = false;
          pin.querySelector('b').textContent = link.pin;
          pin.hidden = false;
        } else {
          h1.textContent = 'Porodične slike';
          p.textContent = 'Ovdje će se vrtiti slike poslane s porodičnih telefona.';
          box.hidden = true;
          pin.hidden = true;
        }
      }

      function hideEmpty() {
        clearTimeout(emptyTimer);
        empty.hidden = true;
      }

      // -------------------------------------------------------- touches --

      let down = null;
      const onDown = (e) => {
        down = { id: e.pointerId, x: e.clientX, y: e.clientY };
      };
      const onUp = (e) => {
        if (!down || e.pointerId !== down.id) return;
        const dx = e.clientX - down.x;
        const dy = e.clientY - down.y;
        down = null;
        if (!empty.hidden || !order.length) return;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          go(dx < 0 ? pos + 1 : pos - 1);
          peek();
        } else if (Math.hypot(dx, dy) < 24) {
          setPaused(!paused);
        }
      };
      const onKey = (e) => {
        if (!empty.hidden || !order.length) return;
        if (e.key === 'ArrowRight') go(pos + 1);
        else if (e.key === 'ArrowLeft') go(pos - 1);
        else if (e.key === ' ') setPaused(!paused);
        else return;
        peek();
      };
      const onShow = (e) => {
        const name = e && e.detail && typeof e.detail.name === 'string' ? e.detail.name : '';
        if (window.NNPhoneTV && typeof window.NNPhoneTV.takePendingPhoto === 'function') window.NNPhoneTV.takePendingPhoto();
        if (NAME.test(name)) jump(name);
      };
      const onChanged = () => refresh();
      root.addEventListener('pointerdown', onDown);
      root.addEventListener('pointerup', onUp);
      window.addEventListener('keydown', onKey);
      window.addEventListener('nn-photos-show', onShow);
      window.addEventListener('nn-photos-changed', onChanged);
      const refreshTimer = setInterval(() => refresh(), REFRESH_MS);

      // A phone's "Show on TV now" may have opened this app.
      let first = null;
      try {
        if (window.NNPhoneTV && typeof window.NNPhoneTV.takePendingPhoto === 'function') first = window.NNPhoneTV.takePendingPhoto();
      } catch {
        first = null;
      }
      refresh(NAME.test(first || '') ? first : undefined);

      return () => {
        alive = false;
        seq++;
        clearTimeout(timer);
        clearTimeout(infoTimer);
        clearTimeout(emptyTimer);
        clearInterval(refreshTimer);
        cleanTimers.forEach((t) => clearTimeout(t));
        anims.forEach((a) => a && a.cancel());
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('nn-photos-show', onShow);
        window.removeEventListener('nn-photos-changed', onChanged);
        if (preload) preload.img.removeAttribute('src');
        preload = null;
        root.querySelectorAll('img').forEach((img) => img.removeAttribute('src'));
        root.remove();
      };
    },
  });
})();

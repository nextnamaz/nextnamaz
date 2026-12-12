/*
 * World Clock, for the living-room catalog (Raspberry Pi touchscreen, 1024x600).
 *
 * A large analogue clock for here, and four smaller ones for Sarajevo,
 * Makkah, Istanbul and New York, each with its digital time and how far
 * ahead or behind it is. Every face takes a quiet tint from the hour there:
 * deep blue at night, plum at dawn and dusk, a lighter blue by day.
 *
 * Flat colours and crisp edges throughout, no glows.
 *
 * Built to sit on screen for hours: the canvas is redrawn once a second at
 * most (faces are painted once per tint and copied), and the big clock's
 * smooth seconds hand is a small separate canvas turned by a compositor
 * animation, so it costs no script at all between ticks. Sound only if the
 * soft tick is switched on (off by default).
 */
(() => {
  'use strict';

  const CITIES = [
    { name: 'Sarajevo', tz: 'Europe/Sarajevo' },
    { name: 'Makkah', tz: 'Asia/Riyadh' },
    { name: 'Istanbul', tz: 'Europe/Istanbul' },
    { name: 'New York', tz: 'America/New_York' },
  ];
  const TAU = Math.PI * 2;
  const MINUS = '−';

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = (a, b, v) => {
    const t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const mixRGB = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
  const rgb = (c, alpha = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;

  /** The wall time in a zone, from a formatter made once. */
  function partsOf(fmt, date) {
    const out = { y: 0, mo: 0, d: 0, h: 0, mi: 0, s: 0, wd: '' };
    for (const p of fmt.formatToParts(date)) {
      if (p.type === 'year') out.y = +p.value;
      else if (p.type === 'month') out.mo = +p.value;
      else if (p.type === 'day') out.d = +p.value;
      else if (p.type === 'hour') out.h = +p.value % 24;
      else if (p.type === 'minute') out.mi = +p.value;
      else if (p.type === 'second') out.s = +p.value;
      else if (p.type === 'weekday') out.wd = p.value;
    }
    return out;
  }

  const wallMinutes = (p) => Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) / 60000;
  const dayNumber = (p) => Date.UTC(p.y, p.mo - 1, p.d) / 86400000;
  const pad2 = (n) => String(n).padStart(2, '0');

  /** "+2 h", "−6 h", "+5:30 h", or "Same time". */
  function offsetLabel(min) {
    if (min === 0) return 'Same time';
    const a = Math.abs(min);
    const h = Math.floor(a / 60);
    const m = a % 60;
    return `${min > 0 ? '+' : MINUS}${h}${m ? `:${pad2(m)}` : ''} h`;
  }

  /** A flat face colour for an hour of the day there (0..24): night, dawn/dusk, day. */
  const NIGHT = [26, 36, 82];
  const DUSK = [96, 60, 118];
  const DAY = [44, 102, 156];
  function tintFor(hour) {
    const day = smooth(5.6, 7.6, hour) * (1 - smooth(17.4, 19.6, hour));
    const twilight = Math.max(0, 1 - Math.abs(hour - 6.6) / 1.4) + Math.max(0, 1 - Math.abs(hour - 18.5) / 1.4);
    const step = (v) => Math.round(v * 8) / 8; // a few distinct shades, so faces are cached
    const base = mixRGB(mixRGB(NIGHT, DAY, step(day)), DUSK, step(clamp01(twilight) * 0.8));
    return { base, track: mixRGB(base, [8, 12, 32], 0.35), day: day > 0.5 };
  }

  NNApps.register({
    id: 'worldclock',
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const P = ctx.palette;

      let tickOn = store.get('tick', false) === true;

      const localZone = (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
        } catch {
          return '';
        }
      })();
      const localName = (() => {
        const last = localZone.split('/').pop() || '';
        if (!last || /^(UTC|GMT|Etc)/i.test(localZone)) return 'Here';
        return last.replace(/_/g, ' ');
      })();

      const OPTS = { hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' };
      const localFmt = new Intl.DateTimeFormat('en-GB', OPTS);
      const zoneFmts = CITIES.map((c) => new Intl.DateTimeFormat('en-GB', { ...OPTS, timeZone: c.tz }));
      const dateFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

      // ------------------------------------------------------- DOM --

      const root = document.createElement('div');
      root.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;';
      el.appendChild(root);

      // The smooth seconds hand: its own small canvas, turned by the compositor.
      const handEl = document.createElement('canvas');
      handEl.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;will-change:transform;';
      root.appendChild(handEl);
      let handAnim = null;

      // ----------------------------------------------------- state --

      let W = 0;
      let H = 0;
      let dpr = 1;
      let g = null;
      let backdrop = null;
      let big = { cx: 0, cy: 0, r: 0 };
      let rows = [];
      let toggle = { x: 0, y: 0, w: 0, h: 0 };
      let toggleDown = false;
      const faceCache = new Map();
      let timer = 0;
      let lastLabel = '';
      let tickFlip = false;

      function makeCanvas(wc, hc) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(wc * dpr));
        c.height = Math.max(1, Math.ceil(hc * dpr));
        const q = c.getContext('2d');
        q.scale(dpr, dpr);
        return { c, q };
      }

      // ------------------------------------------------------- art --

      function sunGlyph(q, x, y, r) {
        q.fillStyle = '#fbbf24';
        q.beginPath();
        q.arc(x, y, r, 0, TAU);
        q.fill();
        q.strokeStyle = '#fbbf24';
        q.lineWidth = Math.max(1.5, r * 0.26);
        q.lineCap = 'round';
        for (let i = 0; i < 8; i++) {
          const a = (i * TAU) / 8;
          q.beginPath();
          q.moveTo(x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 1.5);
          q.lineTo(x + Math.cos(a) * r * 2.0, y + Math.sin(a) * r * 2.0);
          q.stroke();
        }
      }

      function moonGlyph(q, x, y, r, faceColor) {
        q.fillStyle = '#f8fafc';
        q.beginPath();
        q.arc(x, y, r, 0, TAU);
        q.fill();
        q.fillStyle = faceColor;
        q.beginPath();
        q.arc(x + r * 0.45, y - r * 0.28, r * 0.86, 0, TAU);
        q.fill();
      }

      /** A clock face without hands, for one size and one tint, painted once. */
      function face(r, tint, opts) {
        const key = `${r}|${tint.base}|${tint.day}|${opts.label || ''}`;
        const hit = faceCache.get(key);
        if (hit) return hit;
        const half = r + 2;
        const { c, q } = makeCanvas(half * 2, half * 2);
        const cx = half;
        const cy = half;
        const rim = Math.max(3, Math.round(r * 0.035));
        // A solid gold rim, the minute track, then the dial.
        q.fillStyle = '#f2c14e';
        q.beginPath();
        q.arc(cx, cy, r, 0, TAU);
        q.fill();
        const ri = r - rim;
        q.fillStyle = rgb(tint.track);
        q.beginPath();
        q.arc(cx, cy, ri, 0, TAU);
        q.fill();
        q.fillStyle = rgb(tint.base);
        q.beginPath();
        q.arc(cx, cy, ri * (opts.big ? 0.86 : 0.78), 0, TAU);
        q.fill();
        q.lineCap = 'butt';
        if (opts.big) {
          q.strokeStyle = 'rgba(255, 255, 255, 0.45)';
          q.lineWidth = 2;
          q.beginPath();
          for (let i = 0; i < 60; i++) {
            if (i % 5 === 0) continue;
            const a = (i * TAU) / 60;
            q.moveTo(cx + Math.sin(a) * ri * 0.9, cy - Math.cos(a) * ri * 0.9);
            q.lineTo(cx + Math.sin(a) * ri * 0.96, cy - Math.cos(a) * ri * 0.96);
          }
          q.stroke();
        }
        for (let i = 0; i < 12; i++) {
          const a = (i * TAU) / 12;
          const quarter = i % 3 === 0;
          if (i === 0) {
            // Twelve o'clock: a gold triangle pointing in.
            const y0 = cy - ri * 0.97;
            const s = opts.big ? 13 : r * 0.12;
            q.fillStyle = '#fbbf24';
            q.beginPath();
            q.moveTo(cx - s * 0.75, y0);
            q.lineTo(cx + s * 0.75, y0);
            q.lineTo(cx, y0 + s * 1.5);
            q.closePath();
            q.fill();
            continue;
          }
          q.strokeStyle = '#ffffff';
          q.lineWidth = opts.big ? (quarter ? 7 : 4) : quarter ? 3.5 : 2.2;
          const inner = opts.big ? (quarter ? 0.74 : 0.8) : quarter ? 0.7 : 0.8;
          q.beginPath();
          q.moveTo(cx + Math.sin(a) * ri * inner, cy - Math.cos(a) * ri * inner);
          q.lineTo(cx + Math.sin(a) * ri * 0.97, cy - Math.cos(a) * ri * 0.97);
          q.stroke();
        }
        // Sun by day, a crescent by night.
        const gy = cy + ri * (opts.big ? 0.42 : 0.42);
        const gr = opts.big ? r * 0.055 : r * 0.08;
        if (tint.day) sunGlyph(q, cx, gy, gr);
        else moonGlyph(q, cx, gy, gr * 1.2, rgb(tint.base));
        if (opts.label) {
          q.fillStyle = 'rgba(255, 255, 255, 0.72)';
          q.font = `600 20px ${P.font}`;
          q.textAlign = 'center';
          q.textBaseline = 'middle';
          if ('letterSpacing' in q) q.letterSpacing = '4px';
          q.fillText(opts.label.toUpperCase(), cx + 2, cy - ri * 0.4);
          if ('letterSpacing' in q) q.letterSpacing = '0px';
        }
        const out = { c, half };
        if (faceCache.size > 40) faceCache.clear();
        faceCache.set(key, out);
        return out;
      }

      function hand(cx, cy, angle, len, tail, width, color) {
        g.save();
        g.translate(cx, cy);
        g.rotate(angle);
        g.beginPath();
        g.moveTo(-width / 2, tail);
        g.lineTo(-width * 0.38, -len);
        g.lineTo(0, -len - width * 0.55);
        g.lineTo(width * 0.38, -len);
        g.lineTo(width / 2, tail);
        g.closePath();
        g.fillStyle = color;
        g.fill();
        g.restore();
      }

      function hands(cx, cy, r, p, bigOne) {
        const hourA = (((p.h % 12) + p.mi / 60 + p.s / 3600) / 12) * TAU;
        const minA = ((p.mi + p.s / 60) / 60) * TAU;
        const hw = bigOne ? 13 : Math.max(4.5, r * 0.09);
        const mw = bigOne ? 8 : Math.max(3, r * 0.06);
        hand(cx, cy, hourA, r * 0.5, r * 0.1, hw, '#ffffff');
        hand(cx, cy, minA, r * 0.8, r * 0.12, mw, '#ffffff');
        if (!bigOne) {
          g.fillStyle = '#fbbf24';
          g.beginPath();
          g.arc(cx, cy, Math.max(3.5, r * 0.08), 0, TAU);
          g.fill();
        }
      }

      /** The seconds hand, drawn once pointing up; the compositor turns it. */
      function paintSecondsHand() {
        const r = big.r;
        const len = r * 0.86;
        const tail = r * 0.2;
        const wCss = 24;
        const hCss = len + tail;
        handEl.width = Math.round(wCss * dpr);
        handEl.height = Math.round(hCss * dpr);
        handEl.style.width = `${wCss}px`;
        handEl.style.height = `${hCss}px`;
        handEl.style.left = `${big.cx - wCss / 2}px`;
        handEl.style.top = `${big.cy - len}px`;
        handEl.style.transformOrigin = `${wCss / 2}px ${len}px`;
        const q = handEl.getContext('2d');
        q.setTransform(dpr, 0, 0, dpr, 0, 0);
        q.clearRect(0, 0, wCss, hCss);
        const x = wCss / 2;
        q.fillStyle = '#fb7185';
        q.beginPath();
        q.moveTo(x - 1.2, len + tail * 0.55);
        q.lineTo(x - 0.9, 2);
        q.quadraticCurveTo(x, 0, x + 0.9, 2);
        q.lineTo(x + 1.2, len + tail * 0.55);
        q.closePath();
        q.fill();
        // The counterweight and the cap that covers the other hands' pivot.
        q.beginPath();
        q.roundRect(x - 3.5, len + tail * 0.4, 7, tail * 0.58, 3.5);
        q.fill();
        q.beginPath();
        q.arc(x, len, 9, 0, TAU);
        q.fillStyle = '#fbbf24';
        q.fill();
        q.beginPath();
        q.arc(x, len, 3.4, 0, TAU);
        q.fillStyle = '#0b1430';
        q.fill();
      }

      function syncSecondsHand(force) {
        const want = Date.now() % 60000;
        if (!handAnim) {
          handAnim = handEl.animate([{ transform: 'rotate(0turn)' }, { transform: 'rotate(1turn)' }], { duration: 60000, iterations: Infinity, easing: 'linear' });
          force = true;
        }
        const have = Number(handAnim.currentTime) % 60000;
        let drift = Math.abs(have - want);
        drift = Math.min(drift, 60000 - drift);
        if (force || drift > 40) handAnim.currentTime = want;
      }

      function buildBackdrop() {
        const { c, q } = makeCanvas(W, H);
        q.drawImage(kit.paintSky(W, H, { stars: 110, seed: 11 }), 0, 0, W, H);
        for (const row of rows) {
          q.beginPath();
          q.roundRect(row.x, row.y, row.w, row.h, 24);
          q.fillStyle = '#111a3a';
          q.fill();
          q.fillStyle = P.ink;
          q.font = `600 26px ${P.font}`;
          q.textAlign = 'left';
          q.textBaseline = 'alphabetic';
          q.fillText(row.city.name, row.textX, row.cy - 4);
        }
        return c;
      }

      // ---------------------------------------------------- layout --

      function layout(w, h) {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const top = 80;
        const leftW = Math.round(w * 0.5);
        const r = Math.max(60, Math.min(leftW * 0.38, (h - top - 128) / 2));
        big = { cx: Math.round(leftW / 2 + 8), cy: Math.round(top + r + 4), r: Math.round(r) };
        const rx = leftW + 4;
        const rw = w - 24 - rx;
        const rTop = top + 4;
        const gap = 10;
        const rh = Math.floor((h - 16 - rTop - gap * 3) / 4);
        const cr = Math.max(26, Math.min(50, rh * 0.4));
        rows = CITIES.map((city, i) => {
          const y = rTop + i * (rh + gap);
          return { city, i, x: rx, y, w: rw, h: rh, cx: rx + 18 + cr, cy: y + rh / 2, r: cr, textX: rx + 18 + cr * 2 + 22, right: rx + rw - 22 };
        });
        toggle = { x: 22, y: h - 22 - 68, w: 68, h: 68 };
        faceCache.clear();
        backdrop = buildBackdrop();
        paintSecondsHand();
        syncSecondsHand(true);
        draw();
      }

      // ------------------------------------------------------ draw --

      function drawToggle() {
        const t = toggle;
        const cx = t.x + t.w / 2;
        const cy = t.y + t.h / 2;
        g.beginPath();
        g.arc(cx, cy, t.w / 2, 0, TAU);
        g.fillStyle = tickOn ? (toggleDown ? '#d99a12' : '#fbbf24') : toggleDown ? '#24305e' : '#111a3a';
        g.fill();
        // A little metronome; its arm swings with the tick while it is on.
        const col = tickOn ? '#0b1430' : 'rgba(255, 255, 255, 0.7)';
        g.beginPath();
        g.moveTo(cx - 11, cy + 13);
        g.lineTo(cx - 5, cy - 14);
        g.lineTo(cx + 5, cy - 14);
        g.lineTo(cx + 11, cy + 13);
        g.closePath();
        g.strokeStyle = col;
        g.lineWidth = 2.2;
        g.lineJoin = 'round';
        g.stroke();
        g.beginPath();
        g.moveTo(cx - 13, cy + 13);
        g.lineTo(cx + 13, cy + 13);
        g.stroke();
        const swing = tickOn ? (tickFlip ? 8 : -8) : 0;
        g.beginPath();
        g.moveTo(cx, cy + 8);
        g.lineTo(cx + swing, cy - 11);
        g.lineCap = 'round';
        g.stroke();
        g.beginPath();
        g.arc(cx + swing * 0.55, cy - 2, 2.6, 0, TAU);
        g.fillStyle = col;
        g.fill();
      }

      function draw() {
        if (!W || !g) return;
        const now = new Date();
        const here = partsOf(localFmt, now);
        g.drawImage(backdrop, 0, 0, W, H);

        // Here.
        const hereTint = tintFor(here.h + here.mi / 60);
        const f = face(big.r, hereTint, { big: true, label: localName });
        g.drawImage(f.c, big.cx - f.half, big.cy - f.half, f.half * 2, f.half * 2);
        hands(big.cx, big.cy, big.r, here, true);
        g.textAlign = 'center';
        g.textBaseline = 'alphabetic';
        g.fillStyle = P.white;
        g.font = `400 60px ${P.font}`;
        const timeY = big.cy + big.r + 62;
        g.fillText(`${pad2(here.h)}:${pad2(here.mi)}`, big.cx, timeY);
        g.fillStyle = P.dim;
        g.font = `400 22px ${P.font}`;
        const dateText = dateFmt.format(now);
        g.fillText(dateText, big.cx, timeY + 34);

        // The four cities.
        const hereMin = wallMinutes(here);
        const hereDay = dayNumber(here);
        const spoken = [`Here, ${localName}, ${pad2(here.h)}:${pad2(here.mi)}, ${dateText}.`];
        for (const row of rows) {
          const p = partsOf(zoneFmts[row.i], now);
          const tint = tintFor(p.h + p.mi / 60);
          const sf = face(row.r, tint, { big: false });
          g.drawImage(sf.c, row.cx - sf.half, row.cy - sf.half, sf.half * 2, sf.half * 2);
          hands(row.cx, row.cy, row.r - 2, p, false);
          const off = offsetLabel(wallMinutes(p) - hereMin);
          const dd = dayNumber(p) - hereDay;
          const day = dd > 0 ? 'tomorrow' : dd < 0 ? 'yesterday' : '';
          g.textAlign = 'left';
          g.fillStyle = P.dim;
          g.font = `400 20px ${P.font}`;
          g.fillText(day ? `${off}, ${day}` : off, row.textX, row.cy + 26);
          const time = `${pad2(p.h)}:${pad2(p.mi)}`;
          g.textAlign = 'right';
          g.fillStyle = P.white;
          g.font = `400 46px ${P.font}`;
          g.fillText(time, row.right, row.cy + 16);
          spoken.push(`${row.city.name} ${time}, ${off === 'Same time' ? 'same time' : off}${day ? `, ${day}` : ''}.`);
        }
        drawToggle();

        const label = spoken.join(' ');
        if (label !== lastLabel) {
          lastLabel = label;
          fit.canvas.setAttribute('aria-label', label);
        }
      }

      // ------------------------------------------------------ clock --

      function schedule() {
        clearTimeout(timer);
        const ms = 1000 - (Date.now() % 1000) + 8;
        timer = setTimeout(tick, ms);
      }

      function tick() {
        timer = 0;
        if (!W) return;
        const ticking = tickOn && !document.hidden;
        if (ticking) tickFlip = !tickFlip;
        draw();
        syncSecondsHand(false);
        if (ticking) sound.tone({ freq: tickFlip ? 1480 : 1240, type: 'sine', dur: 0.035, vol: 0.05, attack: 0.002, echo: 0 });
        schedule();
      }

      // ------------------------------------------------------ input --

      function local(e) {
        const r = fit.canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      }
      const onToggle = (x, y) => x >= toggle.x - 8 && x <= toggle.x + toggle.w + 8 && y >= toggle.y - 8 && y <= toggle.y + toggle.h + 8;

      function onDown(e) {
        const [x, y] = local(e);
        if (onToggle(x, y)) {
          toggleDown = true;
          draw();
        }
      }
      function onUp(e) {
        if (!toggleDown) return;
        toggleDown = false;
        const [x, y] = local(e);
        if (onToggle(x, y)) {
          tickOn = !tickOn;
          store.set('tick', tickOn);
          if (tickOn) sound.tone({ freq: 1480, type: 'sine', dur: 0.05, vol: 0.06, attack: 0.002, echo: 0 });
          else sound.ui.tap();
        }
        draw();
      }
      function onCancel() {
        if (!toggleDown) return;
        toggleDown = false;
        draw();
      }
      function onVisibility() {
        if (!document.hidden) {
          draw();
          syncSecondsHand(true);
          schedule();
        }
      }
      function preventMenu(e) {
        e.preventDefault();
      }

      // ----------------------------------------------------- mount --

      const fit = kit.fitCanvas(root, (w, h) => layout(w, h));
      g = fit.ctx;
      fit.canvas.setAttribute('role', 'img');
      fit.canvas.style.position = 'absolute';
      fit.canvas.style.inset = '0';
      root.insertBefore(fit.canvas, handEl);
      fit.canvas.addEventListener('pointerdown', onDown);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      fit.canvas.addEventListener('contextmenu', preventMenu);
      document.addEventListener('visibilitychange', onVisibility);
      ctx.setBusy(false);
      schedule();

      return () => {
        clearTimeout(timer);
        timer = 0;
        if (handAnim) handAnim.cancel();
        handAnim = null;
        fit.canvas.removeEventListener('pointerdown', onDown);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        fit.canvas.removeEventListener('contextmenu', preventMenu);
        document.removeEventListener('visibilitychange', onVisibility);
        fit.dispose();
        faceCache.clear();
        root.remove();
        W = 0;
      };
    },
  });
})();

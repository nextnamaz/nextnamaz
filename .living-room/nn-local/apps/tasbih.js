/*
 * Tasbih: a digital string of prayer beads. Every tap anywhere counts one:
 * a bead slides along the string with a soft wooden click. It follows the
 * after-prayer set, 33 SubhanAllah, 33 Alhamdulillah, 34 Allahu Akbar, or
 * counts freely without a limit. The lifetime total is kept.
 *
 * The Arabic is written with a plain alef (no alef wasla): the Pi's fonts
 * (DejaVu Sans, FreeSerif) have no wasla, and a fallback glyph looks wrong.
 */
(() => {
  'use strict';

  const MINT = [110, 231, 183];
  const GOLD = [251, 191, 36];
  const SKY = [125, 211, 252];
  const VIOLET = [167, 139, 250];
  const CORAL = [251, 113, 133];

  const SETS = [
    { ar: 'سُبْحَانَ اللَّهِ', tr: 'Subhanallah', bs: 'Slavljen neka je Allah', n: 33, rgb: MINT },
    { ar: 'الْحَمْدُ لِلَّهِ', tr: 'Elhamdulillah', bs: 'Sva hvala pripada Allahu', n: 33, rgb: GOLD },
    { ar: 'اللَّهُ أَكْبَرُ', tr: 'Allahu ekber', bs: 'Allah je najveći', n: 34, rgb: SKY },
  ];
  const FREE = [
    ...SETS,
    { ar: 'لَا إِلَٰهَ إِلَّا اللَّهُ', tr: 'La ilahe illallah', bs: 'Nema boga osim Allaha', rgb: VIOLET },
    { ar: 'أَسْتَغْفِرُ اللَّهَ', tr: 'Estagfirullah', bs: 'Tražim oprost od Allaha', rgb: CORAL },
  ];
  const FREE_BEADS = 33;
  const MAX_BEADS = 34;
  const IDLE_BUSY_MS = 15000;
  const STALE_MS = 30 * 60 * 1000; // an unfinished set older than this starts over
  const CONFIRM_MS = 3200;

  const rgba = (c, a = 1, k = 1) => `rgba(${Math.round(c[0] * k)}, ${Math.round(c[1] * k)}, ${Math.round(c[2] * k)}, ${a})`;
  const toWhite = (c, t) => c.map((v) => v + (255 - v) * t);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Thousands with a dot, as in Bosnian (12.345). Chromium's ICU has no 'bs'
  // number data and would print 12,345; 'hr' writes numbers the same way.
  const NUM_LOCALE = 'hr-HR';

  const ICON_RESET =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>';
  const ICON_LEFT =
    '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>';
  const ICON_RIGHT =
    '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg>';

  function sprite(size, dpr, paint) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(size * dpr));
    c.height = c.width;
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    paint(g);
    return c;
  }

  NNApps.register({
    id: 'tasbih',
    mount(el, ctx) {
      const { sound, palette, kit, store } = ctx;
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

      // ------------------------------------------------------- state --

      let total = Math.max(0, Math.floor(Number(store.get('total', 0)) || 0));
      const saved = store.get('state', null) || {};
      const state = {
        free: saved.free === true,
        set: clamp(Math.floor(Number(saved.set) || 0), 0, SETS.length - 1),
        count: Math.max(0, Math.floor(Number(saved.count) || 0)),
        freeCount: Math.max(0, Math.floor(Number(saved.freeCount) || 0)),
        phrase: clamp(Math.floor(Number(saved.phrase) || 0), 0, FREE.length - 1),
        done: saved.done === true,
      };
      if (state.count >= SETS[state.set].n) state.count = 0;
      if (!state.free && (Date.now() - (Number(saved.t) || 0) > STALE_MS)) {
        state.set = 0;
        state.count = 0;
        state.done = false;
      }
      const persist = () => {
        store.set('state', { ...state, t: Date.now() });
        store.set('total', total);
      };

      /** What the string shows now: phrase, colour, beads, beads counted. */
      const view = () => {
        if (state.free) {
          const p = FREE[state.phrase];
          return { p, rgb: p.rgb, beads: FREE_BEADS, lit: state.freeCount % FREE_BEADS };
        }
        const p = SETS[state.set];
        return { p, rgb: p.rgb, beads: p.n, lit: state.done ? p.n : state.count };
      };

      // --------------------------------------------------------- dom --

      const root = document.createElement('div');
      root.style.cssText = `position:relative;width:100%;height:100%;overflow:hidden;background:${palette.sky};font-family:${palette.font};color:${palette.ink};user-select:none;-webkit-user-select:none;touch-action:none;`;
      el.appendChild(root);
      on(root, 'contextmenu', (e) => e.preventDefault());

      const fc = kit.fitCanvas(root, (w, h) => {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        layout();
        prerender();
        placeBeads(true);
        draw();
      });
      fc.canvas.style.position = 'absolute';
      fc.canvas.style.inset = '0';
      const g = fc.ctx;

      const layer = document.createElement('div');
      layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2;';
      root.appendChild(layer);
      const make = (tag, css, parent = layer) => {
        const n = document.createElement(tag);
        n.style.cssText = css;
        parent.appendChild(n);
        return n;
      };

      // The three sets, as small bars at the top.
      const progress = make('div', 'position:absolute;top:30px;left:50%;transform:translateX(-50%);display:flex;gap:10px;transition:opacity .3s ease;');
      const bars = SETS.map((s) => {
        const track = make('div', 'width:72px;height:6px;border-radius:3px;background:rgba(255,255,255,.12);overflow:hidden;', progress);
        const fill = make('div', `height:100%;width:0%;border-radius:3px;background:${rgba(s.rgb)};transition:width .25s ease;`, track);
        return fill;
      });

      const phraseBox = make('div', 'position:absolute;left:0;right:0;top:66px;text-align:center;');
      const arabic = make(
        'div',
        `font-family:${palette.arabic};font-size:62px;line-height:1.55;color:#fdf8ec;direction:rtl;white-space:nowrap;`,
        phraseBox,
      );
      arabic.lang = 'ar';
      arabic.dir = 'rtl';
      const translit = make('div', `font:600 25px ${palette.font};letter-spacing:.02em;margin-top:-4px;`, phraseBox);
      const meaning = make('div', `font:400 17px ${palette.font};color:${palette.dim};margin-top:4px;letter-spacing:.01em;`, phraseBox);

      const countBox = make('div', 'position:absolute;left:0;right:0;text-align:center;');
      const countLine = make('div', 'display:flex;align-items:baseline;justify-content:center;gap:10px;', countBox);
      const countNum = make('span', `font:600 92px/1 ${palette.font};font-variant-numeric:tabular-nums;color:${palette.white};display:inline-block;`, countLine);
      const countOf = make('span', `font:500 32px/1 ${palette.font};color:${palette.dim};font-variant-numeric:tabular-nums;`, countLine);
      const totalLine = make('div', `font:500 17px ${palette.font};color:${palette.dim};margin-top:18px;letter-spacing:.02em;transition:opacity .3s ease;`, countBox);

      const pill = (css) => {
        const b = make(
          'button',
          'position:absolute;height:64px;border-radius:32px;display:flex;align-items:center;justify-content:center;gap:10px;padding:0 22px;' +
            `font:600 19px ${palette.font};color:${palette.dim};background:rgba(255,255,255,.05);border:1.5px solid rgba(255,255,255,.14);` +
            'pointer-events:auto;cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent;' +
            'transition:background .25s ease, border-color .25s ease, color .25s ease, opacity .3s ease;' +
            css,
        );
        b.type = 'button';
        return b;
      };

      // Free mode switch, bottom left.
      const freeBtn = pill('left:14px;bottom:14px;');
      const freeTrack = make('span', 'position:relative;width:44px;height:26px;border-radius:13px;background:rgba(255,255,255,.16);transition:background .25s ease;flex:none;', freeBtn);
      const freeKnob = make('span', 'position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:transform .25s ease;', freeTrack);
      make('span', '', freeBtn).textContent = 'Slobodno brojanje';

      // Reset, bottom right, asks twice.
      const resetBtn = pill('right:14px;bottom:14px;');
      resetBtn.innerHTML = `${ICON_RESET}<span>Ispočetka</span>`;
      const bubble = make(
        'div',
        'position:absolute;right:14px;bottom:92px;padding:12px 20px;border-radius:24px;white-space:nowrap;' +
          `background:rgba(64, 18, 38, .92);border:1.5px solid rgba(251, 113, 133, .75);color:${palette.white};font:600 19px ${palette.font};` +
          'opacity:0;transform:translateY(8px);transition:opacity .2s ease, transform .2s ease;',
      );
      bubble.textContent = 'Dodirni opet da vratiš na 0';

      // Start again, after all 100.
      const againBtn = pill(
        `left:50%;transform:translateX(-50%);color:${palette.white};padding:0 36px;font-size:21px;` +
          `background:${rgba(SKY, 0.16)};border-color:${rgba(SKY, 0.7)};box-shadow:0 0 24px ${rgba(SKY, 0.25)};`,
      );
      againBtn.textContent = 'Počni ispočetka';

      // Phrase arrows, free mode only.
      const arrow = (side, icon) => {
        const b = pill(`top:${66 + 30}px;${side}:calc(50% - 330px);width:64px;padding:0;border-radius:32px;`);
        b.innerHTML = icon;
        return b;
      };
      const prevBtn = arrow('left', ICON_LEFT);
      const nextBtn = arrow('right', ICON_RIGHT);

      // ------------------------------------------------------ canvas --

      let W = 0;
      let H = 0;
      let dpr = 1;
      let cx = 0;
      let cy = 0;
      let rx = 0;
      let ry = 0;
      let R = 13.5;
      let track = []; // [x, y, s]
      let L = 0;
      let base = null;
      let countGlow = null;
      let sprites = new Map(); // colour key -> { lit, dim }
      const beads = Array.from({ length: MAX_BEADS }, () => ({ s: 0, to: 0, delay: 0, lit: 0, litTo: 0 }));
      const ripples = [];
      let pulse = 0;
      let wave = 0; // seconds left of the completion wave
      let shownRgb = view().rgb;
      let shownBeads = view().beads;

      function layout() {
        cx = W / 2;
        cy = H * 0.43;
        rx = Math.min(W * 0.39, 420);
        ry = H * 0.47;
        R = clamp(Math.min(W, H * 1.7) / 66, 10, 17);
        const ext = 0.1;
        track = [];
        L = 0;
        const steps = 700;
        let px = 0;
        let py = 0;
        for (let k = 0; k <= steps; k++) {
          const a = Math.PI + ext - (k / steps) * (Math.PI + 2 * ext);
          const x = cx + rx * Math.cos(a);
          const y = cy + ry * Math.sin(a);
          if (k) L += Math.hypot(x - px, y - py);
          track.push([x, y, L]);
          px = x;
          py = y;
        }
        const countTop = cy + ry * 0.3 - 46;
        countBox.style.top = `${countTop}px`;
        againBtn.style.top = `${countTop + 152}px`;
      }

      function pointAt(s) {
        s = clamp(s, 0, L);
        let lo = 0;
        let hi = track.length - 1;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (track[mid][2] < s) lo = mid;
          else hi = mid;
        }
        const a = track[lo];
        const b = track[hi];
        const t = b[2] > a[2] ? (s - a[2]) / (b[2] - a[2]) : 0;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }

      /** Where bead i rests: counted beads gather at the start of the string. */
      function restAt(i, lit, n) {
        const d = R * 2 + 1;
        const end = R + 4;
        return i < lit ? end + i * d : L - end - (n - 1 - i) * d;
      }

      function placeBeads(jump, stagger = false) {
        const v = view();
        const n = v.beads;
        for (let i = 0; i < MAX_BEADS; i++) {
          const b = beads[i];
          if (i >= n) continue;
          b.to = restAt(i, v.lit, n);
          b.litTo = i < v.lit ? 1 : 0;
          if (jump) {
            b.s = b.to;
            b.lit = b.litTo;
            b.delay = 0;
          } else if (stagger) {
            b.delay = (n - 1 - i) * 0.012;
          }
        }
      }

      function beadSprites(rgb) {
        const key = rgb.join(',');
        if (sprites.has(key)) return sprites.get(key);
        const pad = R * 1.7;
        const size = (R + pad) * 2;
        const c = size / 2;
        const body = (g2, lit) => {
          const grad = g2.createRadialGradient(c - R * 0.35, c - R * 0.4, R * 0.08, c, c, R * 1.05);
          if (lit) {
            grad.addColorStop(0, rgba(toWhite(rgb, 0.8)));
            grad.addColorStop(0.35, rgba(toWhite(rgb, 0.15)));
            grad.addColorStop(1, rgba(rgb, 1, 0.42));
          } else {
            grad.addColorStop(0, rgba(rgb, 1, 0.5));
            grad.addColorStop(0.45, rgba(rgb, 1, 0.22));
            grad.addColorStop(1, rgba(rgb, 1, 0.09));
          }
          g2.fillStyle = grad;
          g2.beginPath();
          g2.arc(c, c, R, 0, Math.PI * 2);
          g2.fill();
          // Rim light along the lower edge, and a small sharp highlight.
          g2.strokeStyle = lit ? 'rgba(255,255,255,.28)' : rgba(rgb, 0.28);
          g2.lineWidth = 1.2;
          g2.beginPath();
          g2.arc(c, c, R - 0.8, 0.15 * Math.PI, 0.85 * Math.PI);
          g2.stroke();
          g2.fillStyle = lit ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.32)';
          g2.beginPath();
          g2.ellipse(c - R * 0.36, c - R * 0.42, R * 0.3, R * 0.18, -0.6, 0, Math.PI * 2);
          g2.fill();
        };
        const pair = {
          size,
          lit: sprite(size, dpr, (g2) => {
            g2.drawImage(kit.glow(size / 2, rgb.map(Math.round).join(', '), 0.75), 0, 0, size, size);
            body(g2, true);
          }),
          dim: sprite(size, dpr, (g2) => body(g2, false)),
          halo: sprite(size, dpr, (g2) => g2.drawImage(kit.glow(size / 2, toWhite(rgb, 0.4).map(Math.round).join(', '), 1), 0, 0, size, size)),
        };
        sprites.set(key, pair);
        return pair;
      }

      function prerender() {
        sprites = new Map();
        base = document.createElement('canvas');
        base.width = Math.round(W * dpr);
        base.height = Math.round(H * dpr);
        const b = base.getContext('2d');
        b.drawImage(kit.paintSky(base.width, base.height, { stars: 100, seed: 3 }), 0, 0);
        b.scale(dpr, dpr);
        // The whole loop of thread, fading out towards the top behind the words.
        const fade = b.createLinearGradient(0, cy - 60, 0, cy + 40);
        fade.addColorStop(0, 'rgba(251, 191, 36, 0)');
        fade.addColorStop(1, 'rgba(251, 191, 36, .42)');
        b.strokeStyle = fade;
        b.lineWidth = 1.6;
        b.beginPath();
        b.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        b.stroke();
        countGlow = kit.glow(170, '255, 255, 255', 0.35);
        for (const s of FREE) beadSprites(s.rgb);
      }

      function draw() {
        if (!base) return;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        g.drawImage(base, 0, 0, W, H);
        // A soft light behind the count that swells with each tap.
        const cyc = cy + ry * 0.3;
        g.globalAlpha = 0.35 + pulse * 0.65;
        g.drawImage(countGlow, cx - 170, cyc - 170, 340, 340);
        const sp = beadSprites(shownRgb);
        const half = sp.size / 2;
        for (let i = 0; i < shownBeads; i++) {
          const b = beads[i];
          const [x, y] = pointAt(b.s);
          if (b.lit < 1) {
            g.globalAlpha = 1;
            g.drawImage(sp.dim, x - half, y - half, sp.size, sp.size);
          }
          if (b.lit > 0) {
            g.globalAlpha = b.lit;
            g.drawImage(sp.lit, x - half, y - half, sp.size, sp.size);
          }
          if (wave > 0) {
            const k = Math.sin((2.6 - wave) * 9 - i * 0.45);
            if (k > 0) {
              g.globalAlpha = k * k * Math.min(1, wave);
              g.drawImage(sp.halo, x - half, y - half, sp.size, sp.size);
            }
          }
        }
        g.lineWidth = 2;
        for (const r of ripples) {
          const t = r.age / r.life;
          g.globalAlpha = (1 - t) * 0.7;
          g.strokeStyle = rgba(toWhite(shownRgb, 0.3));
          g.beginPath();
          g.arc(r.x, r.y, R * (1.1 + t * 2.4), 0, Math.PI * 2);
          g.stroke();
        }
        g.globalAlpha = 1;
      }

      let raf = 0;
      let last = 0;
      function frame(now) {
        raf = 0;
        const dt = Math.min(0.05, (now - last) / 1000 || 0);
        last = now;
        let moving = false;
        const k = 1 - Math.exp(-dt * 16);
        for (let i = 0; i < shownBeads; i++) {
          const b = beads[i];
          if (b.delay > 0) {
            b.delay -= dt;
            moving = true;
            continue;
          }
          if (Math.abs(b.to - b.s) > 0.25) {
            b.s += (b.to - b.s) * k;
            moving = true;
          } else b.s = b.to;
          if (b.lit !== b.litTo) {
            b.lit = b.litTo > b.lit ? Math.min(1, b.lit + dt * 7) : Math.max(0, b.lit - dt * 3);
            moving = true;
          }
        }
        for (let n = ripples.length - 1; n >= 0; n--) {
          ripples[n].age += dt;
          if (ripples[n].age >= ripples[n].life) ripples.splice(n, 1);
        }
        if (ripples.length) moving = true;
        if (pulse > 0) {
          pulse = Math.max(0, pulse - dt * 2.2);
          moving = true;
        }
        if (wave > 0) {
          wave = Math.max(0, wave - dt);
          moving = true;
        }
        draw();
        if (moving) raf = requestAnimationFrame(frame);
      }
      function wake() {
        if (raf || !base) return;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }

      // ---------------------------------------------------------- text --

      function paintText() {
        const v = view();
        arabic.textContent = v.p.ar;
        translit.textContent = v.p.tr;
        translit.style.color = rgba(toWhite(v.rgb, 0.25));
        meaning.textContent = v.p.bs;
        arabic.style.textShadow = `0 0 26px ${rgba(v.rgb, 0.45)}`;
      }

      function paintCount() {
        const v = view();
        if (hold) {
          countNum.textContent = String(hold.n);
          countOf.style.display = '';
          countOf.textContent = `/ ${hold.n}`;
        } else if (state.free) {
          countNum.textContent = String(state.freeCount);
          countOf.textContent = '';
          countOf.style.display = 'none';
        } else {
          countNum.textContent = String(state.done ? 100 : state.count);
          countOf.style.display = '';
          countOf.textContent = state.done ? '' : `/ ${v.p.n}`;
          if (state.done) countOf.style.display = 'none';
        }
        totalLine.textContent = state.done ? 'Tespih je proučen' : `Ukupno  ${total.toLocaleString(NUM_LOCALE)}`;
        totalLine.style.color = state.done ? rgba(toWhite(SKY, 0.3)) : palette.dim;
        SETS.forEach((s, n) => {
          let f = 0;
          if (state.done || n < state.set) f = 1;
          else if (n === state.set) f = state.count / s.n;
          if (hold && n === state.set - 1) f = 1;
          bars[n].style.width = `${Math.round(f * 100)}%`;
        });
        progress.style.opacity = state.free ? '0' : '1';
        againBtn.style.opacity = state.done ? '1' : '0';
        againBtn.style.pointerEvents = state.done ? 'auto' : 'none';
        prevBtn.style.opacity = nextBtn.style.opacity = state.free ? '1' : '0';
        prevBtn.style.pointerEvents = nextBtn.style.pointerEvents = state.free ? 'auto' : 'none';
        freeTrack.style.background = state.free ? rgba(VIOLET, 0.85) : 'rgba(255,255,255,.16)';
        freeKnob.style.transform = state.free ? 'translateX(18px)' : 'translateX(0)';
        freeBtn.style.color = state.free ? palette.white : palette.dim;
        freeBtn.style.borderColor = state.free ? rgba(VIOLET, 0.6) : 'rgba(255,255,255,.14)';
      }

      /** Fades the words out and back in with the new phrase and colour. */
      let swapTimer = 0;
      function changePhrase(after) {
        if (swapTimer) cancel(swapTimer);
        animate(phraseBox, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-8px)' }], {
          duration: 220,
          easing: 'ease-in',
          fill: 'forwards',
        });
        swapTimer = later(() => {
          swapTimer = 0;
          if (after) after();
          paintText();
          animate(phraseBox, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }], {
            duration: 420,
            easing: 'cubic-bezier(.2,.7,.2,1)',
            fill: 'forwards',
          });
        }, 230);
      }

      /** Beads slide home along the string in the new colour. */
      function regather(rgbChangeDelay = 0.23) {
        const v = view();
        const n = v.beads;
        // New beads appear at the far end if this string is longer.
        for (let i = shownBeads; i < n; i++) {
          beads[i].s = restAt(i, 0, n);
          beads[i].lit = 0;
        }
        placeBeads(false, true);
        later(() => {
          shownRgb = view().rgb;
          shownBeads = view().beads;
          wake();
        }, rgbChangeDelay * 1000);
        shownBeads = Math.max(shownBeads, n);
        wake();
      }

      // ------------------------------------------------------- sounds --

      function click() {
        // Two beads knocking: a short woody tock, then the softer arrival.
        const lift = Math.random() * 160;
        sound.noise({ dur: 0.035, vol: 0.2, type: 'bandpass', freq: 1700 + lift, q: 3.2, attack: 0.001 });
        sound.tone({ freq: 1050 + lift * 0.5, type: 'sine', dur: 0.06, vol: 0.06, attack: 0.001, echo: 0.04 });
        sound.noise({ dur: 0.028, vol: 0.1, type: 'bandpass', freq: 2500 + lift, q: 3, attack: 0.001, when: 0.1 });
      }
      // No bells and no notes here: only beads and wood.

      /** Beads sliding together along the string: clicks that come quicker and softer. Returns when it ends. */
      function gather(n, { when = 0, vol = 0.4 } = {}) {
        let t = when;
        let gap = 0.085;
        for (let i = 0; i < n; i++) {
          const lift = Math.random() * 160 - i * 60;
          const v = vol * (1 - i * 0.1);
          sound.noise({ dur: 0.03, vol: v, type: 'bandpass', freq: 1600 + lift, q: 3.2, attack: 0.001, when: t });
          sound.tone({ freq: 980 + lift * 0.5, type: 'sine', dur: 0.05, vol: v * 0.3, attack: 0.001, echo: 0.04, when: t });
          t += gap;
          gap *= 0.82;
        }
        return t;
      }
      /** The big bead where the string ends: a soft, low wooden knock. */
      function knock(when = 0, vol = 0.3) {
        sound.noise({ dur: 0.04, vol, type: 'bandpass', freq: 700, q: 4, attack: 0.001, when });
        sound.tone({ freq: 330, type: 'sine', dur: 0.09, vol: vol * 0.5, attack: 0.002, echo: 0.06, when });
      }
      const setSound = () => knock(gather(5) + 0.04);
      const roundSound = () => gather(3, { vol: 0.32 });
      function celebrate() {
        const t = gather(6, { vol: 0.42 });
        knock(t + 0.05, 0.32);
        gather(4, { when: t + 0.55, vol: 0.25 });
      }

      // ------------------------------------------------------ counting --

      let idleBusy = 0;
      function markBusy(busy) {
        if (idleBusy) cancel(idleBusy);
        idleBusy = 0;
        ctx.setBusy(busy);
        if (busy) idleBusy = later(() => markBusy(false), IDLE_BUSY_MS);
      }

      /** A finished set stays on screen a moment before the next phrase comes. */
      let hold = null;
      let nextTimer = 0;
      function nextPhrase() {
        if (nextTimer) cancel(nextTimer);
        nextTimer = 0;
        hold = null;
        changePhrase();
        regather();
        paintCount();
      }

      function count() {
        if (state.done) return;
        if (nextTimer) nextPhrase();
        total++;
        click();
        pulse = 1;
        animate(countNum, [{ transform: 'scale(1.1)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
        let bead;
        if (state.free) {
          state.freeCount++;
          const lit = state.freeCount % FREE_BEADS;
          if (lit === 0) {
            bead = FREE_BEADS - 1;
            moveBead(bead, FREE_BEADS, FREE_BEADS);
            roundSound();
            later(() => regather(0), 380);
          } else {
            bead = lit - 1;
            moveBead(bead, lit, FREE_BEADS);
          }
          markBusy(true);
        } else {
          const set = SETS[state.set];
          state.count++;
          bead = state.count - 1;
          moveBead(bead, state.count, set.n);
          if (state.count >= set.n) {
            if (state.set === SETS.length - 1) {
              state.done = true;
              state.count = 0;
              finish();
            } else {
              setSound();
              hold = { n: set.n };
              state.set++;
              state.count = 0;
              nextTimer = later(nextPhrase, 650);
              markBusy(true);
            }
          } else markBusy(true);
        }
        persist();
        paintCount();
      }

      function moveBead(i, lit, n) {
        const b = beads[i];
        b.to = restAt(i, lit, n);
        b.litTo = 1;
        b.delay = 0;
        const [x, y] = pointAt(b.to);
        ripples.push({ x, y, age: 0, life: 0.55 });
        if (ripples.length > 6) ripples.shift();
        wake();
      }

      function finish() {
        markBusy(false);
        celebrate();
        later(() => {
          wave = 2.6;
          wake();
        }, 200);
      }

      function restart() {
        if (nextTimer) cancel(nextTimer);
        nextTimer = 0;
        hold = null;
        state.done = false;
        state.set = 0;
        state.count = 0;
        persist();
        sound.ui.tap();
        changePhrase();
        regather();
        paintCount();
      }

      on(root, 'pointerdown', (e) => {
        if (e.target.closest && e.target.closest('button')) return;
        e.preventDefault();
        if (armed) disarm();
        count();
      });

      on(againBtn, 'pointerdown', (e) => {
        e.preventDefault();
        if (state.done) restart();
      });

      on(freeBtn, 'pointerdown', (e) => {
        e.preventDefault();
        if (armed) disarm();
        if (nextTimer) cancel(nextTimer);
        nextTimer = 0;
        hold = null;
        state.free = !state.free;
        if (state.free) state.done = false;
        sound.ui.tap();
        markBusy(false);
        persist();
        paintCount();
        changePhrase();
        regather();
      });

      const turnPhrase = (step) => (e) => {
        e.preventDefault();
        if (!state.free) return;
        state.phrase = (state.phrase + step + FREE.length) % FREE.length;
        sound.noise({ dur: 0.16, vol: 0.12, type: 'bandpass', freq: step > 0 ? 900 : 2200, sweep: step > 0 ? 2200 : 900, q: 0.8, attack: 0.05 });
        gather(1, { when: 0.12, vol: 0.22 });
        persist();
        changePhrase();
        regather(0.23);
      };
      on(prevBtn, 'pointerdown', turnPhrase(-1));
      on(nextBtn, 'pointerdown', turnPhrase(1));

      let armed = 0;
      let armPulse = null;
      function disarm() {
        if (armed) cancel(armed);
        armed = 0;
        if (armPulse) armPulse.cancel();
        armPulse = null;
        bubble.style.opacity = '0';
        bubble.style.transform = 'translateY(8px)';
        resetBtn.style.background = 'rgba(255,255,255,.05)';
        resetBtn.style.borderColor = 'rgba(255,255,255,.14)';
        resetBtn.style.color = palette.dim;
      }
      on(resetBtn, 'pointerdown', (e) => {
        e.preventDefault();
        if (!armed) {
          knock(0, 0.25);
          bubble.style.opacity = '1';
          bubble.style.transform = 'translateY(0)';
          resetBtn.style.background = 'rgba(251, 113, 133, .18)';
          resetBtn.style.borderColor = 'rgba(251, 113, 133, .8)';
          resetBtn.style.color = palette.white;
          armPulse = animate(resetBtn, [{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], {
            duration: 800,
            iterations: Infinity,
            easing: 'ease-in-out',
          });
          armed = later(disarm, CONFIRM_MS);
          return;
        }
        disarm();
        if (nextTimer) cancel(nextTimer);
        nextTimer = 0;
        hold = null;
        total = 0;
        state.count = 0;
        state.freeCount = 0;
        state.set = 0;
        state.done = false;
        markBusy(false);
        persist();
        sound.noise({ dur: 0.5, vol: 0.1, type: 'bandpass', freq: 2200, sweep: 400, q: 0.8, attack: 0.08 });
        paintCount();
        changePhrase();
        regather();
      });

      paintText();
      paintCount();

      return () => {
        disposed = true;
        ac.abort();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        anims.forEach((a) => a.cancel());
        anims.clear();
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        fc.dispose();
        root.remove();
        ctx.setBusy(false);
      };
    },
  });
})();

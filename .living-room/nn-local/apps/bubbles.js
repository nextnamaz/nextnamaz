/*
 * Bubble wrap: a sheet of plastic bubbles. Press one and it pops with a crisp
 * snap and lies flat; drag a finger along a row and the whole row goes. When
 * every bubble is popped, the sheet slides away and a fresh one, in another
 * colour, slides in.
 *
 * Built for the Pi's slow screen: the table and the empty sheet are painted
 * once, every bubble is a ready-made sprite, and a frame repaints only the
 * small squares around bubbles that are popping right now. With nothing
 * popping, no frames run at all.
 *
 * Sound: real bubble wrap. "Growing plants (sound effect).ogg" by Pixelmaniac
 * pictures, public domain (a sheet of bubble wrap squeezed by hand):
 * https://commons.wikimedia.org/wiki/File:Growing_plants_(sound_effect).ogg
 * Only its first 190 KB is streamed from Wikimedia (the pops are 9 to 10.4 s
 * in, the plastic rustle before them), once per page, when the toy first
 * opens with sound on; nothing is saved on the Pi. Each pop is cut out once
 * and played with a little random pitch and loudness. Until it has loaded,
 * or if it can't (offline, 404, 429), pops are synthesised instead.
 */
(() => {
  'use strict';

  const TABLE = '#1b2a44';
  const HUES = [196, 332, 152, 262, 38]; // one per sheet: blue, pink, mint, lilac, honey
  const TOP = 80; // the launcher's buttons sit above this
  const SIDE = 18;
  const POP_MS = 210;
  const SLIDE_MS = 760;
  const NEXT_MS = 520; // after the last pop, before the sheet moves
  const GAP = 56; // table between the old sheet and the new one
  const SPARKS = 7;
  const VARIANTS = 4;
  const SPLAT = 1.16; // a popped bubble starts this much bigger and settles

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);

  function coloursFor(h) {
    return {
      sheet: `hsl(${h}, 50%, 83%)`,
      edge: `hsl(${h}, 40%, 71%)`,
      bubble: `hsl(${h}, 75%, 95%)`,
      shade: `hsl(${h}, 52%, 87%)`,
      rim: `hsl(${h}, 40%, 68%)`,
      shadow: `hsl(${h}, 36%, 73%)`,
      flat: `hsl(${h}, 48%, 88%)`,
      crease: `hsl(${h}, 34%, 70%)`,
      spark: `hsl(${h}, 60%, 40%)`,
    };
  }

  // ----------------------------------------------------- recording --

  const CLIP_URL = 'https://upload.wikimedia.org/wikipedia/commons/a/a1/Growing_plants_%28sound_effect%29.ogg';
  const CLIP_BYTES = 190000;
  const CLIP_POPS = [9.145, 9.35, 9.53, 9.965, 10.14, 10.315];
  const CLIP_RUSTLE = [3.3, 0.7]; // start and length, seconds
  const RETRY_MS = 15 * 60 * 1000; // after a failure, ask Wikimedia again no sooner than this
  /** Kept while the page lives, so opening the toy again asks Wikimedia for nothing. */
  const recorded = { pops: null, rustle: null, loading: false, failedAt: -Infinity };

  /** The mean of every channel at sample i. */
  const mono = (chans, i) => {
    let v = 0;
    for (let c = 0; c < chans.length; c++) v += chans[c][i];
    return v / chans.length;
  };

  /**
   * Cuts single sounds out of a recording. Each starts just before the
   * loudest moment near its listed time, is made mono, rid of rumble, faded
   * out and brought to one loudness. A time with no clear sound is skipped.
   */
  function cutPops(a, buf, times, { len = 0.085, pre = 0.003, fade = 0.04, search = 0.035 } = {}) {
    const sr = buf.sampleRate;
    const chans = [];
    for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
    const n = Math.floor(len * sr);
    const nPre = Math.max(1, Math.floor(pre * sr));
    const nFade = Math.floor(fade * sr);
    const hp = 1 / (1 + (TAU * 180) / sr);
    const out = [];
    for (const t of times) {
      const from = Math.max(0, Math.floor((t - search / 2) * sr));
      const to = Math.min(buf.length, Math.floor((t + search) * sr));
      let at = -1;
      let peak = 0;
      for (let i = from; i < to; i++) {
        const v = Math.abs(mono(chans, i));
        if (v > peak) {
          peak = v;
          at = i;
        }
      }
      const start = at - nPre;
      if (at < 0 || start < n || start + n > buf.length) continue;
      let before = 0;
      for (let i = start - n; i < start; i++) before += mono(chans, i) ** 2;
      if (peak < 4 * Math.sqrt(before / n)) continue;
      const b = a.createBuffer(1, n, sr);
      const d = b.getChannelData(0);
      const k = 0.8 / peak;
      let x0 = 0;
      let y = 0;
      for (let i = 0; i < n; i++) {
        const x = mono(chans, start + i);
        y = hp * (y + x - x0);
        x0 = x;
        const env = i < nPre ? i / nPre : i > n - nFade ? (n - i) / nFade : 1;
        d[i] = y * k * env;
      }
      out.push(b);
    }
    return out;
  }

  /** A stretch of the recording, mono, faded in and out, at a set loudness. */
  function cutStretch(a, buf, at, len, rms = 0.12) {
    const sr = buf.sampleRate;
    const start = Math.floor(at * sr);
    const n = Math.floor(len * sr);
    if (start + n > buf.length) return null;
    const chans = [];
    for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
    let sum = 0;
    for (let i = 0; i < n; i++) sum += mono(chans, start + i) ** 2;
    const k = rms / Math.max(1e-4, Math.sqrt(sum / n));
    const b = a.createBuffer(1, n, sr);
    const d = b.getChannelData(0);
    const nIn = Math.floor(n * 0.25);
    const nOut = Math.floor(n * 0.45);
    for (let i = 0; i < n; i++) {
      const env = i < nIn ? i / nIn : i > n - nOut ? (n - i) / nOut : 1;
      d[i] = mono(chans, start + i) * k * env;
    }
    return b;
  }

  /** One request for just the part with the pops; never retried in a loop. */
  async function loadRecording(a, signal) {
    if (recorded.pops || recorded.loading || performance.now() - recorded.failedAt < RETRY_MS) return;
    recorded.loading = true;
    try {
      const res = await fetch(CLIP_URL, { headers: { Range: `bytes=0-${CLIP_BYTES - 1}` }, credentials: 'omit', signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await a.decodeAudioData(await res.arrayBuffer());
      const pops = cutPops(a, buf, CLIP_POPS);
      if (pops.length < 3) throw new Error('no pops found');
      recorded.rustle = cutStretch(a, buf, CLIP_RUSTLE[0], CLIP_RUSTLE[1]);
      recorded.pops = pops;
    } catch {
      if (!signal || !signal.aborted) recorded.failedAt = performance.now();
    } finally {
      recorded.loading = false;
    }
  }

  function roundRect(x, l, t, w, h, r) {
    x.beginPath();
    x.moveTo(l + r, t);
    x.arcTo(l + w, t, l + w, t + h, r);
    x.arcTo(l + w, t + h, l, t + h, r);
    x.arcTo(l, t + h, l, t, r);
    x.arcTo(l, t, l + w, t, r);
    x.closePath();
  }

  NNApps.register({
    id: 'bubbles',
    mount(el, ctx) {
      const { sound, kit } = ctx;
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

      // ------------------------------------------------------- canvas --

      let W = 0;
      let H = 0;
      let dpr = 1;
      const fc = kit.fitCanvas(el, (w, h) => {
        W = w;
        H = h;
        dpr = fc.canvas.width / w;
        layout();
      });
      const canvas = fc.canvas;
      canvas.style.touchAction = 'none';
      const g = fc.ctx;
      on(canvas, 'contextmenu', (e) => e.preventDefault());

      const offscreen = () => {
        const c = document.createElement('canvas');
        return { c, x: c.getContext('2d') };
      };
      const base = offscreen(); // the table and the empty sheet
      const prev = offscreen(); // the old sheet while it slides out
      const next = offscreen(); // the new sheet while it slides in
      let intact = null; // sprite: a whole bubble with its little shadow
      const flats = []; // sprites: popped bubbles, a few crumples

      // -------------------------------------------------------- sheet --

      let hue = 0;
      let col = coloursFor(HUES[0]);
      let R = 30;
      let S = 70;
      let rowH = 60;
      let cols = 0;
      let rows = 0;
      let count = 0;
      let gx = 0;
      let gy = 0;
      let half = 0; // half a sprite
      let sx = 0;
      let sy = 0;
      let sw = 0;
      let sh = 0;
      let bandY = 0;
      let bandH = 0;
      let bx = new Float32Array(0);
      let by = new Float32Array(0);
      let st = new Uint8Array(0); // 0 whole, 1 popping, 2 flat
      let t0 = new Float64Array(0);
      let va = new Uint8Array(0);
      let popping = new Int32Array(0);
      let popN = 0;
      let left = 0;
      let slideAt = 0;
      let nextTimer = 0;
      const sparkCos = new Float32Array(VARIANTS * SPARKS);
      const sparkSin = new Float32Array(VARIANTS * SPARKS);
      for (let v = 0; v < VARIANTS; v++) {
        for (let k = 0; k < SPARKS; k++) {
          const a = v * 0.83 + (k / SPARKS) * TAU + (k % 2 ? 0.18 : 0);
          sparkCos[v * SPARKS + k] = Math.cos(a);
          sparkSin[v * SPARKS + k] = Math.sin(a);
        }
      }

      function layout() {
        sx = SIDE;
        sy = TOP;
        sw = W - SIDE * 2;
        sh = H - TOP - SIDE;
        R = Math.round(clamp(Math.min(sw / 33, sh / 17), 20, 38));
        S = Math.round(R * 2.34);
        rowH = S * 0.866;
        const pad = R * 0.5;
        cols = Math.max(1, Math.floor((sw - pad * 2 - R * 2 - S / 2) / S) + 1);
        rows = Math.max(1, Math.floor((sh - pad * 2 - R * 2) / rowH) + 1);
        count = cols * rows;
        const gridW = (cols - 1) * S + S / 2;
        const gridH = (rows - 1) * rowH;
        gx = Math.round(sx + (sw - gridW) / 2);
        gy = Math.round(sy + (sh - gridH) / 2);
        half = R + 7;
        bandY = Math.max(0, sy - 8);
        bandH = Math.min(H, sy + sh + 8) - bandY;
        bx = new Float32Array(count);
        by = new Float32Array(count);
        st = new Uint8Array(count);
        t0 = new Float64Array(count);
        va = new Uint8Array(count);
        popping = new Int32Array(count);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const i = r * cols + c;
            bx[i] = Math.round(gx + c * S + (r % 2 ? S / 2 : 0));
            by[i] = Math.round(gy + r * rowH);
          }
        }
        for (const o of [base, prev, next]) {
          o.c.width = Math.max(1, Math.round(W * dpr));
          o.c.height = Math.max(1, Math.round((o === base ? H : bandH) * dpr));
        }
        slideAt = 0;
        freshSheet();
        paintBase();
        paintAll(g);
      }

      function freshSheet() {
        st.fill(0);
        popN = 0;
        left = count;
        for (let i = 0; i < count; i++) va[i] = (i * 7 + hue * 3 + ((i / cols) | 0)) % VARIANTS;
        sprites();
      }

      // ------------------------------------------------------ painting --

      function sprite(draw) {
        const size = half * 2;
        const c = document.createElement('canvas');
        c.width = c.height = Math.ceil(size * dpr);
        const x = c.getContext('2d');
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        draw(x, half);
        return c;
      }

      function sprites() {
        col = coloursFor(HUES[hue]);
        intact = sprite((x, m) => {
          x.fillStyle = col.shadow;
          x.beginPath();
          x.arc(m + 2.5, m + 3.5, R, 0, TAU);
          x.fill();
          x.fillStyle = col.shade;
          x.beginPath();
          x.arc(m, m, R, 0, TAU);
          x.fill();
          x.fillStyle = col.bubble;
          x.beginPath();
          x.arc(m - R * 0.1, m - R * 0.12, R * 0.86, 0, TAU);
          x.fill();
          x.strokeStyle = col.rim;
          x.lineWidth = 2;
          x.beginPath();
          x.arc(m, m, R - 1, 0, TAU);
          x.stroke();
          x.fillStyle = '#ffffff';
          x.beginPath();
          x.ellipse(m - R * 0.36, m - R * 0.38, R * 0.3, R * 0.13, -0.78, 0, TAU);
          x.fill();
          x.beginPath();
          x.arc(m + R * 0.02, m - R * 0.6, R * 0.075, 0, TAU);
          x.fill();
        });
        let seed = 7 + hue * 31;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
        flats.length = 0;
        for (let v = 0; v < VARIANTS; v++) {
          flats.push(
            sprite((x, m) => {
              const n = 13;
              x.beginPath();
              for (let k = 0; k < n; k++) {
                const a = (k / n) * TAU + rnd() * 0.25;
                const r = R * (0.8 + rnd() * 0.13);
                if (k === 0) x.moveTo(m + Math.cos(a) * r, m + Math.sin(a) * r);
                else x.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r);
              }
              x.closePath();
              x.fillStyle = col.flat;
              x.fill();
              x.strokeStyle = col.crease;
              x.lineWidth = 1.6;
              x.lineJoin = 'round';
              x.stroke();
              x.lineCap = 'round';
              x.beginPath();
              for (let k = 0; k < 3; k++) {
                const a = rnd() * TAU;
                const r0 = R * (0.08 + rnd() * 0.2);
                const r1 = R * (0.45 + rnd() * 0.25);
                x.moveTo(m + Math.cos(a) * r0, m + Math.sin(a) * r0);
                x.lineTo(m + Math.cos(a + 0.3) * r1, m + Math.sin(a + 0.3) * r1);
              }
              x.stroke();
            }),
          );
        }
      }

      function paintBase() {
        const x = base.x;
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        x.fillStyle = TABLE;
        x.fillRect(0, 0, W, H);
        roundRect(x, sx, sy, sw, sh, 16);
        x.fillStyle = col.edge;
        x.fill();
        roundRect(x, sx + 3, sy + 3, sw - 6, sh - 6, 13);
        x.fillStyle = col.sheet;
        x.fill();
      }

      /** Everything, from scratch: only on layout and at the end of a slide. */
      function paintAll(x) {
        x.drawImage(base.c, 0, 0, W, H);
        const now = performance.now();
        for (let i = 0; i < count; i++) drawBubble(x, i, now);
      }

      function drawBubble(x, i, now) {
        const s = st[i];
        if (s === 0) {
          x.drawImage(intact, bx[i] - half, by[i] - half, half * 2, half * 2);
          return;
        }
        const img = flats[va[i]];
        if (s === 1) {
          const p = (now - t0[i]) / POP_MS;
          if (p < 1) {
            const q = p < 0 ? 1 : 1 - p;
            const z = half * (1 + (SPLAT - 1) * q * q);
            x.drawImage(img, bx[i] - z, by[i] - z, z * 2, z * 2);
            return;
          }
        }
        x.drawImage(img, bx[i] - half, by[i] - half, half * 2, half * 2);
      }

      function drawSparks(i, now) {
        let p = (now - t0[i]) / POP_MS;
        if (p >= 1) return;
        if (p < 0) p = 0;
        const v = va[i] * SPARKS;
        const r0 = R * (1.0 + 0.6 * p);
        const r1 = R * (1.32 + 0.42 * p);
        const cx = bx[i];
        const cy = by[i];
        g.globalAlpha = 1 - p * p;
        g.lineWidth = 1 + 3 * (1 - p);
        g.beginPath();
        for (let k = 0; k < SPARKS; k++) {
          const c = sparkCos[v + k];
          const s = sparkSin[v + k];
          g.moveTo(cx + c * r0, cy + s * r0);
          g.lineTo(cx + c * r1, cy + s * r1);
        }
        g.stroke();
        g.globalAlpha = 1;
      }

      const REACH = 1.9; // how far a pop's sparks reach, in radii

      /** Repaints one small square: the sheet under it, the bubbles in it, the sparks over it. */
      function repaint(cx, cy, now) {
        const e = Math.ceil(R * REACH + 3);
        const x0 = Math.max(0, Math.floor(cx - e));
        const y0 = Math.max(0, Math.floor(cy - e));
        const x1 = Math.min(W, Math.ceil(cx + e));
        const y1 = Math.min(H, Math.ceil(cy + e));
        if (x1 <= x0 || y1 <= y0) return;
        g.save();
        g.beginPath();
        g.rect(x0, y0, x1 - x0, y1 - y0);
        g.clip();
        g.drawImage(base.c, x0 * dpr, y0 * dpr, (x1 - x0) * dpr, (y1 - y0) * dpr, x0, y0, x1 - x0, y1 - y0);
        const reach = half * SPLAT;
        const r0 = Math.max(0, Math.floor((y0 - reach - gy) / rowH));
        const r1 = Math.min(rows - 1, Math.ceil((y1 + reach - gy) / rowH));
        const c0 = Math.max(0, Math.floor((x0 - reach - gx - S / 2) / S));
        const c1 = Math.min(cols - 1, Math.ceil((x1 + reach - gx) / S));
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const i = r * cols + c;
            if (bx[i] + reach < x0 || bx[i] - reach > x1 || by[i] + reach < y0 || by[i] - reach > y1) continue;
            drawBubble(g, i, now);
          }
        }
        g.strokeStyle = col.spark;
        g.lineCap = 'round';
        for (let k = 0; k < popN; k++) {
          const j = popping[k];
          if (Math.abs(bx[j] - cx) < e * 2 && Math.abs(by[j] - cy) < e * 2) drawSparks(j, now);
        }
        g.restore();
      }

      // --------------------------------------------------------- loop --

      let raf = 0;
      function frame(now) {
        raf = 0;
        if (disposed || !W) return;
        if (slideAt) {
          slideFrame(now);
          return;
        }
        for (let k = 0; k < popN; k++) {
          const i = popping[k];
          repaint(bx[i], by[i], now);
        }
        let alive = 0;
        for (let k = 0; k < popN; k++) {
          const i = popping[k];
          if (now - t0[i] >= POP_MS) st[i] = 2;
          else popping[alive++] = i;
        }
        popN = alive;
        if (popN) raf = requestAnimationFrame(frame);
      }
      function wake() {
        if (!raf && !disposed) raf = requestAnimationFrame(frame);
      }

      function slideFrame(now) {
        let p = (now - slideAt) / SLIDE_MS;
        if (p < 0) p = 0;
        const done = p >= 1;
        const travel = W + GAP;
        const off = Math.round((done ? 1 : ease(p)) * travel);
        g.fillStyle = TABLE;
        g.fillRect(0, bandY, W, bandH);
        if (off < W) g.drawImage(prev.c, -off, bandY, W, bandH);
        g.drawImage(next.c, travel - off, bandY, W, bandH);
        if (done) slideAt = 0;
        else raf = requestAnimationFrame(frame);
      }

      function startSlide() {
        nextTimer = 0;
        if (disposed || !W) return;
        prev.x.setTransform(1, 0, 0, 1, 0, 0);
        prev.x.drawImage(canvas, 0, Math.round(bandY * dpr), prev.c.width, prev.c.height, 0, 0, prev.c.width, prev.c.height);
        hue = (hue + 1) % HUES.length;
        freshSheet();
        paintBase();
        next.x.setTransform(dpr, 0, 0, dpr, 0, -bandY * dpr);
        paintAll(next.x);
        slideAt = performance.now();
        swish();
        wake();
      }

      // -------------------------------------------------------- popping --

      function pop(i, now) {
        st[i] = 1;
        t0[i] = now;
        popping[popN++] = i;
        left--;
        popSound((bx[i] / W) * 2 - 1);
        if (left === 0 && !nextTimer) nextTimer = later(startSlide, POP_MS + NEXT_MS);
        wake();
      }

      /** Pops the whole bubble nearest (x, y) within reach, if there is one. */
      function popNear(x, y, reach, now) {
        const rr = Math.round((y - gy) / rowH);
        let best = -1;
        let bestD = reach * reach;
        for (let r = rr - 1; r <= rr + 1; r++) {
          if (r < 0 || r >= rows) continue;
          const cc = Math.round((x - gx - (r % 2 ? S / 2 : 0)) / S);
          for (let c = cc - 1; c <= cc + 1; c++) {
            if (c < 0 || c >= cols) continue;
            const i = r * cols + c;
            if (st[i]) continue;
            const dx = bx[i] - x;
            const dy = by[i] - y;
            const d = dx * dx + dy * dy;
            if (d < bestD) {
              bestD = d;
              best = i;
            }
          }
        }
        if (best >= 0) pop(best, now);
      }

      function popAlong(x0, y0, x1, y1, now) {
        const len = Math.hypot(x1 - x0, y1 - y0);
        const n = Math.max(1, Math.ceil(len / (R * 0.4)));
        for (let k = 1; k <= n; k++) popNear(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, R * 0.95, now);
      }

      // -------------------------------------------------------- touch --

      const fingers = new Map(); // pointerId -> { x, y }
      let rect = canvas.getBoundingClientRect();

      on(canvas, 'pointerdown', (e) => {
        if (!W) return;
        rect = canvas.getBoundingClientRect();
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        fingers.set(e.pointerId, { x, y });
        ctx.setBusy(true);
        if (!slideAt && left) popNear(x, y, R * 1.25, performance.now());
      });
      on(canvas, 'pointermove', (e) => {
        const f = fingers.get(e.pointerId);
        if (!f) return;
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        if (!slideAt && left) popAlong(f.x, f.y, x, y, performance.now());
        f.x = x;
        f.y = y;
      });
      const lift = (e) => {
        if (!fingers.delete(e.pointerId)) return;
        if (!fingers.size) ctx.setBusy(false);
      };
      on(canvas, 'pointerup', lift);
      on(canvas, 'pointercancel', lift);
      on(canvas, 'lostpointercapture', lift);

      // -------------------------------------------------------- sound --

      let pops = null;
      const voices = new Set();
      let lastPop = 0;
      let lastReal = -1;

      /** Four pops, baked once: a bright snap, a puff of air, a little thud. */
      function bakePops(a) {
        const sr = a.sampleRate;
        const len = Math.floor(sr * 0.08);
        const out = [];
        for (let v = 0; v < 4; v++) {
          const b = a.createBuffer(1, len, sr);
          const d = b.getChannelData(0);
          // Envelopes as per-sample factors: no Math.exp in the loop.
          const kSnap = Math.exp(-1 / (sr * (0.0035 + v * 0.0006)));
          const kPuff = Math.exp(-1 / (sr * 0.016));
          const kThud = Math.exp(-1 / (sr * 0.02));
          const kBend = Math.exp(-1 / (sr * 0.01));
          const w0 = (TAU * (190 + v * 40)) / sr;
          const ramp = Math.max(1, Math.floor(sr * 0.0005));
          let eSnap = 1.1;
          let ePuff = 0.7;
          let eThud = 0.4;
          let bend = 0.5;
          let ph = 0;
          let lp = 0;
          for (let i = 0; i < len; i++) {
            const n = Math.random() * 2 - 1;
            lp += (n - lp) * 0.22;
            ph += w0 * (0.5 + bend);
            const s = (n - lp) * eSnap + lp * ePuff + Math.sin(ph) * eThud;
            d[i] = i < ramp ? (s * i) / ramp : s;
            eSnap *= kSnap;
            ePuff *= kPuff;
            eThud *= kThud;
            bend *= kBend;
          }
          out.push(b);
        }
        return out;
      }
      // Ready before the first touch, so the first pop is as quick as the rest.
      later(() => {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        if (!pops) pops = bakePops(a);
        loadRecording(a, ac.signal);
      }, 80);

      function play(buffer, { vol = 0.5, rate = 1, pan = 0 } = {}) {
        const a = sound.context();
        if (!a) return;
        const src = a.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = rate;
        const gain = a.createGain();
        gain.gain.value = vol;
        src.connect(gain);
        let tail = gain;
        if (pan && a.createStereoPanner) {
          const p = a.createStereoPanner();
          p.pan.value = clamp(pan, -1, 1);
          gain.connect(p);
          tail = p;
        }
        tail.connect(sound.output());
        voices.add(src);
        src.onended = () => {
          voices.delete(src);
          src.disconnect();
          gain.disconnect();
          if (tail !== gain) tail.disconnect();
        };
        src.start();
      }

      function popSound(pan) {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        const now = a.currentTime;
        if (now - lastPop < 0.012) return; // a fast drag: a crackle, not a pile-up
        lastPop = now;
        const real = recorded.pops;
        if (real) {
          // never the same recorded pop twice in a row
          let k = (Math.random() * (real.length - 1)) | 0;
          if (k >= lastReal) k++;
          lastReal = k;
          play(real[k], { vol: 0.5 + Math.random() * 0.3, rate: 0.88 + Math.random() * 0.3, pan: pan * 0.6 });
          return;
        }
        loadRecording(a, ac.signal);
        if (!pops) pops = bakePops(a);
        play(pops[(Math.random() * pops.length) | 0], { vol: 0.42 + Math.random() * 0.14, rate: 0.86 + Math.random() * 0.34, pan: pan * 0.6 });
      }

      let swishBuf = null;
      function swish() {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        if (recorded.rustle) {
          play(recorded.rustle, { vol: 0.5, rate: 0.95 + Math.random() * 0.1 });
          return;
        }
        if (!swishBuf) {
          const sr = a.sampleRate;
          const len = Math.floor(sr * 0.7);
          swishBuf = a.createBuffer(1, len, sr);
          const d = swishBuf.getChannelData(0);
          let lp = 0;
          let bp = 0;
          for (let i = 0; i < len; i++) {
            const t = i / len;
            const n = Math.random() * 2 - 1;
            const k = 0.05 + 0.25 * t; // brighter as it comes
            lp += (n - lp) * k;
            bp += (lp - bp) * 0.5;
            d[i] = (lp - bp) * Math.sin(Math.PI * t) ** 1.5 * 1.6;
          }
        }
        play(swishBuf, { vol: 0.28 });
      }

      // ------------------------------------------------------ cleanup --

      return () => {
        disposed = true;
        ac.abort();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        voices.forEach((src) => {
          try {
            src.stop();
          } catch {
            /* already done */
          }
        });
        voices.clear();
        fingers.clear();
        fc.dispose();
        ctx.setBusy(false);
      };
    },
  });
})();

/*
 * Pop it: a green silicone fidget in a fun shape (a star, a crescent moon,
 * a fish; the next one each time it opens). Press a bubble and it pushes in
 * with a soft plop; drag a finger and a whole row goes. When every bubble is
 * in, the toy flips over and they all stand up again on the other side.
 *
 * Built for the Pi's slow screen: the body is painted once per side, every
 * bubble is a ready-made sprite (up, halfway, in) per colour, and a frame
 * repaints only the bubbles being pressed. The flip draws two ready images.
 * With nothing moving, no frames run at all.
 *
 * Sound: real pops. "Mouth pop.ogg" by cori, public domain (eight clean
 * popping sounds, 170 KB): https://commons.wikimedia.org/wiki/File:Mouth_pop.ogg
 * Streamed from Wikimedia once per page, when the toy first opens with sound
 * on; nothing is saved on the Pi. Each pop is cut out once and played with a
 * little random pitch and loudness; the flip lands on one played low. Until
 * it has loaded, or if it can't (offline, 404, 429), the plops are
 * synthesised instead. The flip's swish of air is synthesised either way.
 */
(() => {
  'use strict';

  const BG = '#1f2547';
  // Islamic green, deep emerald to soft mint, one band per row.
  const GREENS = ['#0e6b45', '#13794d', '#188756', '#1f955f', '#2aa36a', '#3db179', '#55bf8b', '#72cc9f'];
  const SIX = [0, 1, 2, 3, 5, 6]; // six of the greens, for a toy with few rows
  const TOP = 84; // the launcher's buttons sit above this
  const PRESS_MS = 110;
  const FLIP_MS = 820;
  const FLIP_AFTER_MS = 420;
  const DEPTH = 0.045; // the silicone's thickness, in shape sizes
  const SHAPE_KEY = 'shape';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  /** t > 0 towards white, t < 0 towards black. */
  const tone = (rgb, t) => {
    const to = t > 0 ? 255 : 0;
    const k = Math.abs(t);
    return `rgb(${rgb.map((v) => Math.round(v + (to - v) * k)).join(', ')})`;
  };

  // ----------------------------------------------------- recording --

  const CLIP_URL = 'https://upload.wikimedia.org/wikipedia/commons/c/c1/Mouth_pop.ogg';
  const CLIP_POPS = [1.075, 2.5, 3.565, 4.67, 5.785, 7.115, 8.435, 10.11];
  const RETRY_MS = 15 * 60 * 1000; // after a failure, ask Wikimedia again no sooner than this
  /** Kept while the page lives, so opening the toy again asks Wikimedia for nothing. */
  const recorded = { pops: null, loading: false, failedAt: -Infinity };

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
  function cutPops(a, buf, times, { len = 0.13, pre = 0.004, fade = 0.07, search = 0.04 } = {}) {
    const sr = buf.sampleRate;
    const chans = [];
    for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
    const n = Math.floor(len * sr);
    const nPre = Math.max(1, Math.floor(pre * sr));
    const nFade = Math.floor(fade * sr);
    const hp = 1 / (1 + (TAU * 120) / sr);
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
      const k = 0.75 / peak;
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

  /** One request for the whole (small) clip; never retried in a loop. */
  async function loadRecording(a, signal) {
    if (recorded.pops || recorded.loading || performance.now() - recorded.failedAt < RETRY_MS) return;
    recorded.loading = true;
    try {
      const res = await fetch(CLIP_URL, { credentials: 'omit', signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const pops = cutPops(a, await a.decodeAudioData(await res.arrayBuffer()), CLIP_POPS);
      if (pops.length < 3) throw new Error('no pops found');
      recorded.pops = pops;
    } catch {
      if (!signal || !signal.aborted) recorded.failedAt = performance.now();
    } finally {
      recorded.loading = false;
    }
  }

  /** Rounded polygon through normalised points, mapped by X/Y, corners of radius r (px). */
  function roundedPoly(p, pts, r, X, Y) {
    const n = pts.length;
    const mx = (X(pts[n - 1][0]) + X(pts[0][0])) / 2;
    const my = (Y(pts[n - 1][1]) + Y(pts[0][1])) / 2;
    p.moveTo(mx, my);
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      p.arcTo(X(a[0]), Y(a[1]), X(b[0]), Y(b[1]), typeof r === 'function' ? r(i) : r);
    }
    p.closePath();
  }
  function poly(p, pts, X, Y) {
    pts.forEach((q, i) => (i ? p.lineTo(X(q[0]), Y(q[1])) : p.moveTo(X(q[0]), Y(q[1]))));
    p.closePath();
  }
  /** Points along a circle from a0 to a1, going round whichever way passes angle via. */
  function arcVia(cx, cy, r, a0, a1, via, n) {
    const norm = (a) => ((a % TAU) + TAU) % TAU;
    const span = norm(a1 - a0);
    return arcPts(cx, cy, r, a0, norm(via - a0) <= span ? a0 + span : a0 - (TAU - span), n);
  }
  /** The same points, wound clockwise, so overlapping parts of a shape add up instead of cancelling. */
  function clockwise(pts) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    return area < 0 ? pts.slice().reverse() : pts;
  }
  /** Points along a circle from angle a0 to a1 (radians, either direction). */
  function arcPts(cx, cy, r, a0, a1, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return out;
  }

  // The shapes, in a box of about -1..1, centred on their middle.
  const STAR = (() => {
    const pts = [];
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const r = k % 2 ? 0.53 : 1.04;
      pts.push([Math.cos(a) * r, Math.sin(a) * r + 0.1]);
    }
    return pts;
  })();
  const MOON = (() => {
    // A big circle with a smaller one cut out of its upper right.
    const r1 = 1;
    const c2 = [0.5, -0.26];
    const r2 = 0.8;
    const d = Math.hypot(c2[0], c2[1]);
    const ux = c2[0] / d;
    const uy = c2[1] / d;
    const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
    const h = Math.sqrt(r1 * r1 - a * a);
    const A = [a * ux - h * uy, a * uy + h * ux];
    const B = [a * ux + h * uy, a * uy - h * ux];
    // The outer edge runs round the far side of the big circle, the inner
    // edge back along the cut circle's side that faces the big one's centre.
    const outer = arcVia(0, 0, r1, Math.atan2(A[1], A[0]), Math.atan2(B[1], B[0]), Math.atan2(-uy, -ux), 90);
    const inner = arcVia(c2[0], c2[1], r2, Math.atan2(B[1] - c2[1], B[0] - c2[0]), Math.atan2(A[1] - c2[1], A[0] - c2[0]), Math.atan2(-uy, -ux), 60);
    const pts = outer.concat(inner.slice(1, -1));
    return clockwise(pts.map(([x, y]) => [x + 0.16, y + 0.04]));
  })();
  const FISH_BODY = arcPts(0.12, 0, 1, 0, TAU, 72)
    .slice(0, 72)
    .map(([x, y]) => [0.12 + (x - 0.12) * 0.8, y * 0.57]);
  const FISH_TAIL = clockwise([[-0.52, 0], [-1.06, -0.52], [-0.9, 0], [-1.06, 0.52]]);
  const FISH_FIN = clockwise([[-0.3, -0.4], [0.06, -0.78], [0.38, -0.45]]);

  const SHAPES = [
    {
      name: 'star',
      scale: 1.12,
      build(p, X, Y, s) {
        roundedPoly(p, STAR, (i) => (i % 2 ? s * 0.07 : s * 0.15), X, Y);
      },
    },
    {
      name: 'moon',
      scale: 1.02,
      build(p, X, Y) {
        poly(p, MOON, X, Y);
      },
    },
    {
      name: 'fish',
      scale: 1.08,
      eye: [0.62, -0.1, 0.085],
      build(p, X, Y, s) {
        poly(p, FISH_BODY, X, Y);
        roundedPoly(p, FISH_TAIL, s * 0.08, X, Y);
        roundedPoly(p, FISH_FIN, s * 0.07, X, Y);
      },
    },
  ];

  NNApps.register({
    id: 'popit',
    mount(el, ctx) {
      const { sound, kit, store } = ctx;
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

      const shapeIdx = (Math.floor(Number(store.get(SHAPE_KEY, -1))) + 1 + SHAPES.length) % SHAPES.length || 0;
      store.set(SHAPE_KEY, shapeIdx);
      const shape = SHAPES[shapeIdx];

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
      const body = offscreen(); // background and the toy without its bubbles
      const sideA = offscreen(); // the side going away, while flipping
      const sideB = offscreen(); // the side coming up

      // --------------------------------------------------------- toy --

      let mirror = 1;
      let s = 200; // shape size in px
      let cx = 0;
      let cy = 0;
      let Sd = 48; // bubble spacing
      let rd = 20; // bubble radius
      let half = 0; // half a sprite
      let path = null;
      let n = 0;
      let dx = new Float32Array(0);
      let dy = new Float32Array(0);
      let dc = new Uint8Array(0); // colour index per bubble
      let st = new Uint8Array(0); // 0 up, 1 going in, 2 in
      let t0 = new Float64Array(0);
      let moving = new Int32Array(0);
      let movN = 0;
      let down = 0;
      let gridY0 = 0;
      let rowH = 0;
      let rowColour = [];
      let region = { x: 0, y: 0, w: 1, h: 1 }; // the toy's box, slab included
      let flipAt = 0;
      let flipTimer = 0;
      let landed = false;
      const sprites = []; // per colour: [up, halfway, in]

      const X = (x) => cx + mirror * s * x;
      const Y = (y) => cy + s * y;

      function layout() {
        const availH = H - TOP - 22;
        s = (Math.min(availH, (W - 120) / 1.05) / 2.2) * shape.scale;
        cx = Math.round(W / 2);
        cy = Math.round(TOP + availH / 2 - s * DEPTH * 0.5);
        Sd = Math.round(s * 0.205);
        rd = Math.round(Sd * 0.41);
        half = rd + 3;
        rowH = Sd * 0.866;
        flipAt = 0;
        body.c.width = Math.max(1, Math.round(W * dpr));
        body.c.height = Math.max(1, Math.round(H * dpr));
        buildSide();
        bakeSprites();
        const pad = Math.ceil(s * 0.04);
        region = {
          x: Math.floor(cx - s * 1.14 - pad),
          y: Math.floor(cy - s * 1.15 - pad),
          w: Math.ceil(s * 2.28 + pad * 2),
          h: Math.ceil(s * (2.3 + DEPTH) + pad * 2),
        };
        for (const o of [sideA, sideB]) {
          o.c.width = Math.max(1, Math.round(region.w * dpr));
          o.c.height = Math.max(1, Math.round(region.h * dpr));
        }
        paintBody();
        paintAll(g, 0, 0);
      }

      /** The outline and the bubbles for the side facing up now. */
      function buildSide() {
        path = new Path2D();
        shape.build(path, X, Y, s);
        const probe = body.x;
        probe.setTransform(1, 0, 0, 1, 0, 0);
        const eye = shape.eye;
        const fits = (x, y) => {
          const m = rd + Sd * 0.1;
          if (!probe.isPointInPath(path, x, y)) return false;
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * TAU;
            if (!probe.isPointInPath(path, x + Math.cos(a) * m, y + Math.sin(a) * m)) return false;
          }
          if (eye) {
            const ex = X(eye[0]);
            const ey = Y(eye[1]);
            if (Math.hypot(x - ex, y - ey) < s * eye[2] + rd + Sd * 0.12) return false;
          }
          return true;
        };
        // Try the grid a few ways, keep the one that fits the most bubbles.
        const gridCols = Math.ceil((s * 2.4) / Sd) + 2;
        const gridRows = Math.ceil((s * 2.2) / rowH) + 2;
        let best = null;
        for (const oy of [0, 0.5]) {
          for (const ox of [0, 0.5]) {
            const x0 = cx - Math.floor(gridCols / 2) * Sd + ox * Sd;
            const y0 = cy - Math.floor(gridRows / 2) * rowH + oy * rowH;
            const found = [];
            for (let r = 0; r < gridRows; r++) {
              for (let c = 0; c < gridCols; c++) {
                const x = x0 + c * Sd + (r % 2 ? Sd / 2 : 0);
                const y = y0 + r * rowH;
                if (fits(x, y)) found.push([r, c, Math.round(x), Math.round(y)]);
              }
            }
            if (!best || found.length > best.found.length) best = { found, x0, y0 };
          }
        }
        gridY0 = best.y0;
        n = best.found.length;
        dx = new Float32Array(n);
        dy = new Float32Array(n);
        dc = new Uint8Array(n);
        st = new Uint8Array(n);
        t0 = new Float64Array(n);
        moving = new Int32Array(n);
        movN = 0;
        down = 0;
        // One green per row of bubbles, spread over all the greens.
        const rows = [...new Set(best.found.map((f) => f[0]))].sort((a, b) => a - b);
        const nr = rows.length;
        rowColour = rows.map((r, i) => [r, nr <= 6 ? SIX[Math.floor((i * 6) / nr)] : nr <= GREENS.length ? i : Math.floor((i * GREENS.length) / nr)]);
        const colourOfRow = new Map(rowColour);
        best.found.forEach(([r, c, x, y], i) => {
          dx[i] = x;
          dy[i] = y;
          dc[i] = colourOfRow.get(r);
        });
      }

      function bakeSprites() {
        sprites.length = 0;
        const size = Math.ceil(half * 2 * dpr);
        const make = (draw) => {
          const c = document.createElement('canvas');
          c.width = c.height = size;
          const x = c.getContext('2d');
          x.setTransform(dpr, 0, 0, dpr, 0, 0);
          draw(x);
          return c;
        };
        const disc = (x, ox, oy, r, fill) => {
          x.fillStyle = fill;
          x.beginPath();
          x.arc(half + ox * rd, half + oy * rd, r * rd, 0, TAU);
          x.fill();
        };
        for (const hex of GREENS) {
          const c = hexRgb(hex);
          const up = make((x) => {
            disc(x, 0.03, 0.05, 1.0, tone(c, -0.26));
            disc(x, -0.03, -0.04, 0.92, tone(c, 0.5));
            disc(x, 0.04, 0.04, 0.86, tone(c, 0.14));
            x.fillStyle = tone(c, 0.72);
            x.beginPath();
            x.ellipse(half - rd * 0.36, half - rd * 0.38, rd * 0.2, rd * 0.11, -0.8, 0, TAU);
            x.fill();
          });
          const mid = make((x) => {
            disc(x, 0, 0, 1.0, tone(c, -0.22));
            disc(x, 0.02, 0.02, 0.88, tone(c, 0.02));
          });
          const inn = make((x) => {
            disc(x, 0, 0, 1.0, tone(c, -0.42));
            disc(x, 0.07, 0.08, 0.9, tone(c, 0.12));
            disc(x, 0.02, 0.03, 0.8, tone(c, -0.16));
          });
          sprites.push([up, mid, inn]);
        }
      }

      /** Background and the toy's body: the slab, the greens, the eye. */
      function paintBody() {
        const x = body.x;
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        x.fillStyle = BG;
        x.fillRect(0, 0, W, H);
        const depth = s * DEPTH;
        const bands = (k, oy) => {
          x.save();
          x.translate(0, oy);
          x.clip(path);
          let prevY = cy - s * 1.3;
          rowColour.forEach(([r, ci], i) => {
            const yEnd = i === rowColour.length - 1 ? cy + s * 1.3 : gridY0 + (r + 0.5) * rowH;
            x.fillStyle = tone(hexRgb(GREENS[ci]), k);
            x.fillRect(cx - s * 1.3, prevY, s * 2.6, yEnd - prevY + 1);
            prevY = yEnd;
          });
          x.restore();
        };
        bands(-0.42, depth); // the silicone's edge, below
        bands(0, 0);
        if (shape.eye) {
          const [ex, ey, er] = shape.eye;
          x.fillStyle = '#ffffff';
          x.beginPath();
          x.arc(X(ex), Y(ey), s * er, 0, TAU);
          x.fill();
          x.fillStyle = '#1d1b2e';
          x.beginPath();
          x.arc(X(ex) + mirror * s * er * 0.22, Y(ey) + s * er * 0.05, s * er * 0.55, 0, TAU);
          x.fill();
        }
      }

      /** The whole picture, into x, shifted by (ox, oy): only on layout and for the flip. */
      function paintAll(x, ox, oy) {
        x.drawImage(body.c, ox, oy, W, H);
        for (let i = 0; i < n; i++) drawBubble(x, i, 0, ox, oy);
      }

      function drawBubble(x, i, now, ox, oy) {
        const set = sprites[dc[i]];
        let img = set[st[i] === 0 ? 0 : 2];
        let z = half;
        if (st[i] === 1) {
          const p = (now - t0[i]) / PRESS_MS;
          if (p < 0.55) {
            img = set[1];
            z = half * 0.96;
          }
        }
        x.drawImage(img, dx[i] - z + ox, dy[i] - z + oy, z * 2, z * 2);
      }

      /** Repaints one bubble's square, and the edges of any neighbour that reach into it. */
      function repaint(i, now) {
        const x0 = Math.floor(dx[i] - half);
        const y0 = Math.floor(dy[i] - half);
        const w = Math.ceil(half * 2) + 1;
        g.save();
        g.beginPath();
        g.rect(x0, y0, w, w);
        g.clip();
        g.drawImage(body.c, x0 * dpr, y0 * dpr, w * dpr, w * dpr, x0, y0, w, w);
        const reach = half * 2 + 1;
        for (let j = 0; j < n; j++) {
          if (Math.abs(dx[j] - dx[i]) < reach && Math.abs(dy[j] - dy[i]) < reach) drawBubble(g, j, now, 0, 0);
        }
        g.restore();
      }

      // --------------------------------------------------------- loop --

      let raf = 0;
      function frame(now) {
        raf = 0;
        if (disposed || !W) return;
        if (flipAt) {
          flipFrame(now);
          return;
        }
        let alive = 0;
        for (let k = 0; k < movN; k++) {
          const i = moving[k];
          if (now - t0[i] >= PRESS_MS) st[i] = 2;
          repaint(i, now);
          if (st[i] === 1) moving[alive++] = i;
        }
        movN = alive;
        if (movN) raf = requestAnimationFrame(frame);
      }
      function wake() {
        if (!raf && !disposed) raf = requestAnimationFrame(frame);
      }

      function startFlip() {
        flipTimer = 0;
        if (disposed || !W) return;
        // The side going away, as it is now.
        sideA.x.setTransform(1, 0, 0, 1, 0, 0);
        sideA.x.drawImage(canvas, region.x * dpr, region.y * dpr, sideA.c.width, sideA.c.height, 0, 0, sideA.c.width, sideA.c.height);
        // The other side: the same toy mirrored, every bubble up again.
        mirror = -mirror;
        path = new Path2D();
        shape.build(path, X, Y, s);
        for (let i = 0; i < n; i++) dx[i] = 2 * cx - dx[i];
        st.fill(0);
        movN = 0;
        down = 0;
        paintBody();
        sideB.x.setTransform(dpr, 0, 0, dpr, 0, 0);
        paintAll(sideB.x, -region.x, -region.y);
        flipAt = performance.now();
        landed = false;
        whoosh();
        wake();
      }

      function flipFrame(now) {
        let p = (now - flipAt) / FLIP_MS;
        if (p < 0) p = 0;
        const done = p >= 1;
        if (done) p = 1;
        const lift = Math.sin(Math.PI * p);
        const sx = Math.abs(Math.cos(Math.PI * p));
        const sc = 1 + 0.07 * lift;
        const up = s * 0.1 * lift;
        const mx = Math.ceil(region.w * 0.05);
        const my = Math.ceil(region.h * 0.05 + s * 0.1);
        g.fillStyle = BG;
        g.fillRect(region.x - mx, region.y - my, region.w + mx * 2, region.h + my * 2);
        const img = p < 0.5 ? sideA.c : sideB.c;
        const w = region.w * sx * sc;
        const h = region.h * sc;
        if (w > 0.5) g.drawImage(img, cx - w / 2 + (region.x + region.w / 2 - cx) * sx * sc, region.y + region.h / 2 - h / 2 - up, w, h);
        if (!landed && p > 0.9) {
          landed = true;
          thump();
        }
        if (done) {
          flipAt = 0;
          paintAll(g, 0, 0);
        } else raf = requestAnimationFrame(frame);
      }

      // ------------------------------------------------------ pressing --

      function press(i, now) {
        if (st[i]) return;
        st[i] = 1;
        t0[i] = now;
        moving[movN++] = i;
        down++;
        plop(dc[i], (dx[i] / W) * 2 - 1);
        if (down === n && !flipTimer) flipTimer = later(startFlip, PRESS_MS + FLIP_AFTER_MS);
        wake();
      }

      /** The bubble nearest (x, y) within reach, or -1. There are only a few dozen. */
      function near(x, y, reach) {
        let best = -1;
        let bestD = reach * reach;
        for (let i = 0; i < n; i++) {
          const ddx = dx[i] - x;
          const ddy = dy[i] - y;
          const d = ddx * ddx + ddy * ddy;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        return best;
      }

      function pressAlong(x0, y0, x1, y1, now) {
        const len = Math.hypot(x1 - x0, y1 - y0);
        const steps = Math.max(1, Math.ceil(len / (rd * 0.5)));
        for (let k = 1; k <= steps; k++) {
          const i = near(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, rd * 0.95);
          if (i >= 0 && !st[i]) press(i, now);
        }
      }

      // -------------------------------------------------------- touch --

      const fingers = new Map(); // pointerId -> { x, y }
      let rect = canvas.getBoundingClientRect();
      let lastTap = 0;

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
        if (flipAt || down === n) return;
        const now = performance.now();
        const i = near(x, y, rd * 1.25);
        if (i < 0) return;
        if (!st[i]) press(i, now);
        else if (now - lastTap > 90) {
          lastTap = now;
          tick();
        }
      });
      on(canvas, 'pointermove', (e) => {
        const f = fingers.get(e.pointerId);
        if (!f) return;
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        if (!flipAt && down < n) pressAlong(f.x, f.y, x, y, performance.now());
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

      const voices = new Set();
      let plops = null;
      let thud = null;
      let air = null;
      let lastPlop = 0;

      /** Soft rubbery plops: a quick falling tone and a muffled click. */
      function bake(a) {
        const sr = a.sampleRate;
        const buffer = (sec, fill) => {
          const b = a.createBuffer(1, Math.floor(sr * sec), sr);
          fill(b.getChannelData(0), sr);
          return b;
        };
        plops = [0, 1, 2].map((v) =>
          buffer(0.15, (d) => {
            const w0 = (TAU * (250 + v * 45)) / sr;
            const kBend = Math.exp(-1 / (sr * 0.014));
            const kBody = Math.exp(-1 / (sr * 0.032));
            const kClick = Math.exp(-1 / (sr * 0.003));
            const ramp = Math.floor(sr * 0.0015);
            let bend = 0.6;
            let eBody = 0.75;
            let eClick = 0.5;
            let ph = 0;
            let lp = 0;
            for (let i = 0; i < d.length; i++) {
              lp += (Math.random() * 2 - 1 - lp) * 0.09;
              ph += w0 * (0.55 + bend);
              const v2 = Math.sin(ph) * eBody + lp * eClick;
              d[i] = i < ramp ? (v2 * i) / ramp : v2;
              bend *= kBend;
              eBody *= kBody;
              eClick *= kClick;
            }
          }),
        );
        thud = buffer(0.2, (d) => {
          const w0 = (TAU * 110) / sr;
          const kBend = Math.exp(-1 / (sr * 0.03));
          const kBody = Math.exp(-1 / (sr * 0.05));
          const kNoise = Math.exp(-1 / (sr * 0.012));
          let bend = 0.5;
          let e1 = 0.9;
          let e2 = 0.35;
          let ph = 0;
          let lp = 0;
          for (let i = 0; i < d.length; i++) {
            lp += (Math.random() * 2 - 1 - lp) * 0.05;
            ph += w0 * (0.6 + bend);
            d[i] = (Math.sin(ph) * e1 + lp * e2) * (i < 60 ? i / 60 : 1);
            bend *= kBend;
            e1 *= kBody;
            e2 *= kNoise;
          }
        });
        air = buffer(0.5, (d) => {
          let lp = 0;
          let lp2 = 0;
          for (let i = 0; i < d.length; i++) {
            const t = i / d.length;
            lp += (Math.random() * 2 - 1 - lp) * (0.04 + 0.2 * Math.sin(Math.PI * t));
            lp2 += (lp - lp2) * 0.3;
            d[i] = (lp - lp2) * Math.sin(Math.PI * t) * 2.2;
          }
        });
      }
      later(() => {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        if (!plops) bake(a);
        loadRecording(a, ac.signal);
      }, 80);

      function play(buffer, vol, rate = 1, pan = 0) {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        if (!plops) bake(a);
        const b = buffer();
        const src = a.createBufferSource();
        src.buffer = b;
        src.playbackRate.value = rate;
        const gain = a.createGain();
        gain.gain.value = vol;
        src.connect(gain);
        let tail = gain;
        if (pan && a.createStereoPanner) {
          const sp = a.createStereoPanner();
          sp.pan.value = clamp(pan, -1, 1);
          gain.connect(sp);
          tail = sp;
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
      let lastReal = -1;
      /** A recorded pop, never the same one twice in a row. */
      const realPop = () => {
        const real = recorded.pops;
        let k = (Math.random() * (real.length - 1)) | 0;
        if (k >= lastReal) k++;
        lastReal = k;
        return real[k];
      };
      const plop = (colour, pan) => {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a || a.currentTime - lastPlop < 0.02) return;
        lastPlop = a.currentTime;
        if (recorded.pops) {
          const b = realPop();
          play(() => b, 0.45 + Math.random() * 0.25, 0.88 + Math.random() * 0.28, pan * 0.5);
          return;
        }
        loadRecording(a, ac.signal);
        play(() => plops[colour % plops.length], 0.5, 0.9 + Math.random() * 0.2, pan * 0.5);
      };
      const tick = () => {
        if (recorded.pops) {
          const b = realPop();
          play(() => b, 0.1, 1.7);
        } else play(() => plops[0], 0.12, 1.8);
      };
      const whoosh = () => play(() => air, 0.32, 1);
      const thump = () => {
        if (recorded.pops) {
          const b = realPop();
          play(() => b, 0.6, 0.5);
        } else play(() => thud, 0.55, 1);
      };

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

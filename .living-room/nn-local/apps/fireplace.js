/*
 * Fireplace: a stone hearth with a living fire, for long quiet evenings.
 *
 * A flat illustration: solid colours and crisp edges. The fire's light is
 * painted as colour, each stone warmer and brighter the nearer it sits to the
 * flames, never as a glow. Everything that does not move (stones, mantel,
 * firebox, logs, embers) is painted once, in a dim and a bright version; each
 * frame blends the two by how high the fire burns, then draws the flame
 * shapes and a few sparks on top.
 *
 * A hearth to look after. The logs burn down over about ten minutes (and
 * while nobody is watching); drag a new one from the basket, or tap the
 * basket. Tap or stir the fire to stoke it. Roast kesten in the pan until
 * they pop and brown, and take them off before they burn. Put the copper
 * džezva on the embers and take it off when the foam rises, before it boils
 * over; the coffee goes into the fildžan. The cat comes close and sprawls out
 * when the fire is big, curls up further off when it is low, and purrs when
 * tapped. The window shows the real time of day and the weather.
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const FRAME_MS = 1000 / 60 - 4; // draw at up to 60 fps
  const MAX_SPARKS = 140;
  const MAX_WISPS = 14;
  const ROAR_GAIN = 0.11;
  const SPARK_COLORS = ['#ffe7a3', '#ffc04a', '#f7861e', '#d2431c'];
  const FLAME = {
    outer: '#d8381c',
    mid: '#f06a1a',
    inner: '#f9a23c',
    core: '#ffdc80',
  };

  /** Small seeded random, so the stones look the same every time. */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 1D gradient noise, smooth, roughly -1..1. */
  const GRAD = new Float32Array(256);
  {
    const r = rng(11);
    for (let i = 0; i < 256; i++) GRAD[i] = r() * 2 - 1;
  }
  function noise(x) {
    const i = Math.floor(x);
    const f = x - i;
    const a = GRAD[i & 255] * f;
    const b = GRAD[(i + 1) & 255] * (f - 1);
    const u = f * f * (3 - 2 * f);
    return (a + (b - a) * u) * 2;
  }

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const smooth = (a, b, v) => {
    const k = clamp((v - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  };
  const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));

  /** Mixes two '#rrggbb' colours. */
  function mixHex(a, b, k) {
    const pa = parseInt(a.slice(1), 16);
    const pb = parseInt(b.slice(1), 16);
    const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - k) + ((pb >> sh) & 255) * k);
    return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
  }

  /** A rounded rectangle path. */
  function roundRect(q, x, y, w, h, r) {
    q.beginPath();
    q.moveTo(x + r, y);
    q.arcTo(x + w, y, x + w, y + h, r);
    q.arcTo(x + w, y + h, x, y + h, r);
    q.arcTo(x, y + h, x, y, r);
    q.arcTo(x, y, x + w, y, r);
    q.closePath();
  }

  /** The hour now, 0..24 (a test can set window.__nnDebug.hour). */
  function hourNow() {
    const dbg = window.__nnDebug;
    if (dbg && typeof dbg.hour === 'number') return dbg.hour;
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60;
  }

  /** Daylight outside, 0 (night) to 1 (day), from rough sunrise and sunset in Bosnia. */
  function daylight(hour) {
    const d = new Date();
    const doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
    const len = 12 + 3.3 * Math.cos((TAU * (doy - 172)) / 365);
    const jan = new Date(d.getFullYear(), 0, 1).getTimezoneOffset();
    const jul = new Date(d.getFullYear(), 6, 1).getTimezoneOffset();
    const noon = 11.9 + (d.getTimezoneOffset() < Math.max(jan, jul) ? 1 : 0);
    return clamp(Math.min((hour - (noon - len / 2) + 0.6) / 1.2, (noon + len / 2 + 0.6 - hour) / 1.2), 0, 1);
  }

  /** The weather outside the window: the same for three hours at a time. */
  function weatherNow() {
    const dbg = window.__nnDebug;
    if (dbg && dbg.weather) return dbg.weather;
    const d = new Date();
    const m = d.getMonth();
    const v = rng(d.getFullYear() * 4000 + m * 300 + d.getDate() * 8 + Math.floor(d.getHours() / 3))();
    if (m === 11 || m <= 1) return v < 0.4 ? 'snow' : v < 0.5 ? 'rain' : 'clear';
    if (m === 2 || m === 3 || m === 9 || m === 10) return v < 0.3 ? 'rain' : v < 0.34 ? 'snow' : 'clear';
    return v < 0.15 ? 'rain' : 'clear';
  }

  // The cat's poses, in design pixels; it faces +x. Tail angles stay in
  // 2..4.5 so blending never swings the tail through the body.
  const POSES = {
    curl: { len: 76, ht: 36, lift: 0, tilt: 0, hx: -2, hy: 9, t0: 2.4, tc: -2.8, tl: 76, paws: 0 },
    sprawl: { len: 118, ht: 28, lift: 0, tilt: 0, hx: 4, hy: -1, t0: 3.14, tc: 0.9, tl: 70, paws: 1 },
    stand: { len: 92, ht: 30, lift: 1, tilt: 0, hx: 10, hy: -16, t0: 3.98, tc: 1.1, tl: 64, paws: 0 },
    stretch: { len: 126, ht: 26, lift: 0.55, tilt: 0.2, hx: 14, hy: 10, t0: 4.2, tc: 0.7, tl: 66, paws: 1.8 },
  };
  const POSE_KEYS = Object.keys(POSES.curl);
  const LOG_LIFE = 600; // seconds a log burns
  const MAX_PUFFS = 40;
  const FUR = '#d98a3d';
  const FUR_DARK = '#b4672a';
  const FUR_LIGHT = '#f2d6a9';

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  /** Brown noise that loops without a click: the low roar of the fire. */
  function brownBuffer(ac, seconds) {
    const len = Math.floor(ac.sampleRate * seconds);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    const drift = d[len - 1] - d[0];
    for (let i = 0; i < len; i++) d[i] -= (drift * i) / (len - 1);
    return buf;
  }

  function hsl(h, s, l) {
    s /= 100;
    l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0) * 255, f(8) * 255, f(4) * 255];
  }

  /** Smooth value noise on a coarse random grid, sampled bilinearly. */
  function valueGrid(r, w, h, cell) {
    const gc = Math.ceil(w / cell) + 3;
    const gr = Math.ceil(h / cell) + 3;
    const v = new Float32Array(gc * gr);
    for (let i = 0; i < v.length; i++) v[i] = r() * 2 - 1;
    return { cell, inv: 1 / cell, gc, gr, v, row: 0, ty: 0 };
  }
  function sampleGrid(G, x, y) {
    gridRow(G, y);
    return gridX(G, x);
  }
  /** Set the row once, then sample along x. */
  function gridRow(G, y) {
    let fy = y * G.inv + 1;
    if (fy < 0) fy = 0;
    let iy = fy | 0;
    if (iy > G.gr - 2) iy = G.gr - 2;
    const ty = fy - iy;
    G.row = iy * G.gc;
    G.ty = ty * ty * (3 - 2 * ty);
  }
  function gridX(G, x) {
    let fx = x * G.inv + 1;
    if (fx < 0) fx = 0;
    let ix = fx | 0;
    if (ix > G.gc - 2) ix = G.gc - 2;
    let tx = fx - ix;
    tx = tx * tx * (3 - 2 * tx);
    const i = G.row + ix;
    const v = G.v;
    const top = v[i] + (v[i + 1] - v[i]) * tx;
    const j = i + G.gc;
    return top + (v[j] + (v[j + 1] - v[j]) * tx - top) * G.ty;
  }

  /** Inside distance of a rounded box given its four edge distances. */
  function boxDist(dl, dr, dt, db, rc) {
    const ex = dl < dr ? dl : dr;
    const ey = dt < db ? dt : db;
    if (ex < rc && ey < rc) {
      const qx = rc - ex;
      const qy = rc - ey;
      return rc - Math.sqrt(qx * qx + qy * qy);
    }
    return ex < ey ? ex : ey;
  }

  /**
   * Cracked cells over a pw x ph pixel grid (jittered Voronoi): for each pixel
   * the distance to the nearest crack and which cell it is in.
   */
  function crackField(pw, ph, cw, ch, r) {
    const gx = Math.ceil(pw / cw) + 2;
    const gy = Math.ceil(ph / ch) + 2;
    const sx = new Float32Array(gx * gy);
    const sy = new Float32Array(gx * gy);
    const heat = new Float32Array(gx * gy);
    for (let j = 0; j < gy; j++) {
      for (let i = 0; i < gx; i++) {
        const k = j * gx + i;
        sx[k] = (i - 1 + 0.12 + r() * 0.76) * cw;
        sy[k] = (j - 1 + 0.12 + r() * 0.76) * ch;
        heat[k] = r();
      }
    }
    const E = new Float32Array(pw * ph);
    const ID = new Int32Array(pw * ph);
    const ry = Math.ceil(cw / ch) + 1;
    const rx = Math.ceil(ch / cw) + 1;
    for (let py = 0; py < ph; py++) {
      const cj = Math.floor(py / ch) + 1;
      for (let px = 0; px < pw; px++) {
        const ci = Math.floor(px / cw) + 1;
        let f1 = 1e12;
        let f2 = 1e12;
        let a = 0;
        let b = 0;
        for (let j = Math.max(0, cj - ry); j <= Math.min(gy - 1, cj + ry); j++) {
          for (let i = Math.max(0, ci - rx); i <= Math.min(gx - 1, ci + rx); i++) {
            const k = j * gx + i;
            const dx = px - sx[k];
            const dy = py - sy[k];
            const d2 = dx * dx + dy * dy;
            if (d2 < f1) {
              f2 = f1;
              b = a;
              f1 = d2;
              a = k;
            } else if (d2 < f2) {
              f2 = d2;
              b = k;
            }
          }
        }
        const lx = sx[b] - sx[a];
        const ly = sy[b] - sy[a];
        const o = py * pw + px;
        E[o] = (f2 - f1) / (2 * (Math.sqrt(lx * lx + ly * ly) || 1));
        ID[o] = a;
      }
    }
    return { E, ID, heat, sx, sy };
  }

  /**
   * How the fire lights a spot, as an RGB multiplier: warm and bright close
   * by, dim further off. `bright` is the fire at its highest.
   */
  function lightAt(lay, x, y, bright, out) {
    const d = Math.hypot(x - lay.fireX, (y - lay.lightY) * 1.1) / lay.s;
    if (bright) {
      const b = clamp(1.14 - d / 580, 0.22, 1.06);
      out[0] = b;
      out[1] = b * 0.8;
      out[2] = b * 0.62;
    } else {
      const b = clamp(0.8 - d / 500, 0.13, 0.72);
      out[0] = b * 0.94;
      out[1] = b * 0.68;
      out[2] = b * 0.52;
    }
    return out;
  }

  // The stonework takes a moment to paint, so it is kept for the next visit.
  let roomCache = null;

  NNApps.register({
    id: 'fireplace',
    mount(el, ctx) {
      const sound = ctx.sound;
      let W = 0;
      let H = 0;
      let dpr = 1;
      let L = null; // layout and prerendered layers, rebuilt on resize

      const fit = ctx.kit.fitCanvas(el, (w, h) => {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        L = build(w, h);
        onLayout();
        if (!raf && !document.hidden) start();
      });
      const g = fit.ctx;

      // ---------------------------------------------------------- build --

      function build(w, h) {
        const s = Math.min(w / 1024, h / 600);
        const cx = w / 2;
        const X = (v) => cx + (v - 512) * s;
        const Y = (v) => h / 2 + (v - 300) * s;

        const lay = {
          s,
          cx,
          beamTop: Y(70),
          beamBot: Y(110),
          left: X(236),
          right: X(788),
          bottom: Y(508),
          spring: Y(268),
          rise: 64 * s,
          backL: X(318),
          backR: X(706),
          backY: Y(466),
          hearthFront: Y(538),
          fireX: cx,
          fireY: Y(452),
          lightY: Y(412),
        };
        const chord = lay.right - lay.left;
        lay.archR = (chord * chord) / 4 / (2 * lay.rise) + lay.rise / 2;
        lay.archCY = lay.spring - lay.rise + lay.archR;
        lay.archTop = lay.spring - lay.rise;
        lay.ring = 40 * s;
        lay.aL = Math.atan2(lay.spring - lay.archCY, lay.left - cx);
        lay.aR = Math.atan2(lay.spring - lay.archCY, lay.right - cx);

        const opening = new Path2D();
        opening.moveTo(lay.left, lay.bottom);
        opening.lineTo(lay.left, lay.spring);
        opening.arc(cx, lay.archCY, lay.archR, lay.aL, lay.aR, false);
        opening.lineTo(lay.right, lay.bottom);
        opening.closePath();
        lay.opening = opening;

        const key = `${w}x${h}@${dpr}`;
        if (!roomCache || roomCache.key !== key) roomCache = { key, ...paintRooms(w, h, lay) };
        lay.dark = roomCache.dark;
        lay.lit = roomCache.lit;

        lay.logs = [
          { ...paintLog(Math.round(220 * s), Math.round(15 * s), rng(9), 1), x: X(590), y: Y(410), a: -0.24 },
          { ...paintLog(Math.round(380 * s), Math.round(21 * s), rng(5), 1), x: X(522), y: Y(436), a: -0.03 },
          { ...paintLog(Math.round(356 * s), Math.round(23 * s), rng(3), -1), x: X(498), y: Y(474), a: 0.035 },
        ];
        lay.coals = paintCoals(lay, s);
        lay.irons = paintIrons(lay, s);
        lay.tongues = makeTongues(lay, s);
        lay.clockFont = `400 ${Math.round(18 * s)}px ${ctx.palette.font}`;
        lay.clockY = (lay.hearthFront + h) / 2 + 2 * s;

        // the things around the fire
        lay.floorY = Y(530);
        lay.win = { x0: X(50), x1: X(186), top: Y(150), y1: Y(336) };
        lay.glass = windowGlass(lay, s);
        lay.winFrame = paintWindow(lay, s);
        lay.sky = null;
        lay.skyKey = '';
        lay.weather = 'clear';
        lay.skyLight = 1;
        lay.basket = paintBasket(s);
        lay.basketAt = { x: X(910), y: lay.floorY + 2 * s };
        lay.pan = paintPan(s);
        lay.pan.backShade = shadeOf(lay.pan.back);
        lay.pan.frontShade = shadeOf(lay.pan.front);
        lay.panRest = { x: X(382), y: lay.floorY - 4 * s, a: 0 };
        lay.panFire = { x: X(420), y: Y(474), a: 0 };
        lay.dzezva = paintDzezva(s);
        lay.dzezva.shade = shadeOf(lay.dzezva.c);
        lay.dzRest = { x: X(668), y: lay.floorY };
        lay.dzFire = { x: X(606), y: Y(482) };
        lay.tray = paintTray(s);
        lay.tray.shade = shadeOf(lay.tray.c);
        lay.trayAt = { x: X(782), y: lay.floorY + 3 * s };
        lay.catNear = X(160);
        lay.catFar = X(92);
        lay.chars = lay.logs.map((lg) => charred(lg));
        lay.smallFont = `400 ${Math.round(15 * s)}px ${ctx.palette.font}`;
        lay.titleFont = `600 ${Math.round(21 * s)}px ${ctx.palette.font}`;
        lay.subFont = `400 ${Math.round(15 * s)}px ${ctx.palette.font}`;
        return lay;
      }

      function makeTongues(lay, s) {
        const r = rng(33);
        const list = [];
        const add = (layerName, n, spread, hMin, hMax, wMin, wMax, amp, baseY) => {
          for (let i = 0; i < n; i++) {
            const u = n === 1 ? 0.5 : i / (n - 1);
            const edge = Math.abs(u * 2 - 1);
            list.push({
              layer: layerName,
              bx: lay.fireX + (u * 2 - 1) * spread * s + (r() - 0.5) * 22 * s,
              by: baseY + (r() - 0.5) * 8 * s,
              // tongues in the middle stand taller
              h: (hMin + (hMax - hMin) * (0.3 + 0.7 * r()) * (1 - 0.4 * edge * edge)) * s,
              hw: (wMin + r() * (wMax - wMin)) * s,
              amp: amp * s * (0.7 + r() * 0.7),
              seed: r() * 200,
              seed2: r() * 200,
              speed: 0.75 + r() * 0.55,
              reach: 1 - edge * 0.8,
              edge,
            });
          }
        };
        add('outer', 8, 176, 160, 270, 30, 46, 30, lay.fireY);
        add('mid', 7, 156, 110, 195, 25, 35, 20, lay.fireY + 2 * s);
        add('inner', 6, 130, 64, 124, 22, 32, 13, lay.fireY - 4 * s);
        add('core', 5, 104, 34, 66, 16, 24, 7, lay.fireY - 2 * s);
        return list;
      }

      /**
       * The stonework, worked out per pixel once and written twice (dim and
       * bright): rounded fieldstones in rough courses, a ring of arch stones,
       * jamb stones and the hearth slabs. Each stone is one flat colour with
       * a crisp lit edge facing the fire and a crisp shaded edge away from it.
       */
      function paintRooms(w, h, lay) {
        const PW = Math.max(1, Math.round(w * dpr));
        const PH = Math.max(1, Math.round(h * dpr));
        const dark = canvas(PW, PH);
        const lit = canvas(PW, PH);
        const dg = dark.getContext('2d');
        const lg = lit.getContext('2d');
        const dImg = dg.createImageData(PW, PH);
        const lImg = lg.createImageData(PW, PH);
        const dd = dImg.data;
        const ld = lImg.data;
        const s = lay.s;
        const r = rng(1);
        const cx = lay.cx;
        const L3 = [0, 0, 0];

        const warp1 = valueGrid(r, w, h, 16 * s);
        const warp2 = valueGrid(r, w, h, 16 * s);
        const WARP = 3.4 * s;

        // stone records: box, corner, flat colours dim and bright, and the
        // direction towards the fire for the crisp lit edge
        const S = [];
        const addStone = (x0, y0, x1, y1, rc, rgb, mx, my, hx, hy) => {
          const scx = mx === undefined ? (x0 + x1) / 2 : mx;
          const scy = my === undefined ? (y0 + y1) / 2 : my;
          let lx = lay.fireX - scx;
          let ly = lay.lightY - scy;
          const ll = Math.hypot(lx, ly) || 1;
          lightAt(lay, scx, scy, false, L3);
          const dr = rgb[0] * L3[0];
          const dgc = rgb[1] * L3[1];
          const db = rgb[2] * L3[2];
          lightAt(lay, scx, scy, true, L3);
          S.push({
            x0, y0, x1, y1, rc,
            dr, dg: dgc, db,
            lr: rgb[0] * L3[0], lg: rgb[1] * L3[1], lb: rgb[2] * L3[2],
            lx: lx / ll, ly: ly / ll,
            cx: scx, cy: scy,
            hx: hx === undefined ? (x1 - x0) / 2 : hx,
            hy: hy === undefined ? (y1 - y0) / 2 : hy,
          });
          return S.length - 1;
        };

        // the wall: rows of random heights, stones of random widths
        const rowY = [];
        let y = -r() * 30 * s;
        while (y < lay.bottom + 60 * s) {
          rowY.push(y);
          y += (32 + r() * 22) * s;
        }
        rowY.push(y);
        const rowOf = new Int16Array(Math.ceil(h) + 2);
        for (let row = 0, yy = 0; yy < rowOf.length; yy++) {
          while (row < rowY.length - 2 && yy >= rowY[row + 1]) row++;
          rowOf[yy] = row;
        }
        const stoneAt = [];
        const IW = Math.ceil(w) + 2;
        for (let row = 0; row < rowY.length - 1; row++) {
          const map = new Int16Array(IW);
          let x = -r() * 60 * s;
          let px = 0;
          while (px < IW) {
            const sw = (50 + r() * 80) * s;
            const gapL = (1.6 + r() * 2.6) * s;
            const gapR = (1.6 + r() * 2.6) * s;
            const gapT = (1.6 + r() * 3) * s;
            const gapB = (1.6 + r() * 3) * s;
            const y0 = rowY[row];
            const y1 = rowY[row + 1];
            const hh = y1 - y0;
            const id = addStone(x + gapL, y0 + gapT, x + sw - gapR, y1 - gapB, hh * (0.22 + r() * 0.3), hsl(20 + r() * 18, 8 + r() * 12, 40 + r() * 16));
            const end = Math.min(IW, Math.ceil(x + sw));
            for (; px < end; px++) map[px] = id;
            x += sw;
          }
          stoneAt.push(map);
        }

        // arch voussoirs with a keystone
        const N = 15;
        const span = lay.aR - lay.aL;
        const R0 = lay.archR;
        const vous = [];
        for (let i = 0; i < N; i++) {
          const key = i === (N - 1) / 2;
          const outer = R0 + lay.ring + (key ? 12 * s : 0) - (i % 2 ? 4 * s : 0);
          const a0 = lay.aL + (span * i) / N;
          const a1 = lay.aL + (span * (i + 1)) / N;
          const am = (a0 + a1) / 2;
          const rm = (R0 + outer) / 2;
          const id = addStone(0, 0, 0, 0, 4 * s, hsl(28 + r() * 8, 14 + r() * 8, (key ? 56 : 48) + r() * 8), cx + Math.cos(am) * rm, lay.archCY + Math.sin(am) * rm, ((a1 - a0) * rm) / 2, (outer - R0) / 2);
          vous.push({ a0, a1, outer, id });
        }
        const ringMax = R0 + lay.ring + 12 * s;
        const GAP = 2.4 * s;

        // jamb quoins, alternating long and short
        const quoins = [];
        for (const side of [-1, 1]) {
          let yy = lay.spring;
          let k = side < 0 ? 0 : 1;
          while (yy < lay.bottom - 4 * s) {
            const qh = Math.min((48 + r() * 10) * s, lay.bottom - yy);
            const qw = (k % 2 ? 46 : 64) * s;
            const x0 = side < 0 ? lay.left - qw : lay.right;
            const x1 = side < 0 ? lay.left : lay.right + qw;
            quoins.push({ side, y0: yy, y1: yy + qh, x0, x1, id: addStone(x0 + GAP, yy + GAP, x1 - GAP, yy + qh - GAP, 5 * s, hsl(28 + r() * 8, 14 + r() * 8, 48 + r() * 8)) });
            yy += qh;
            k++;
          }
        }

        // hearth slabs: top face and front face share the joints
        const cuts = [0, 0.2, 0.47, 0.76, 1].map((u) => u * w);
        const slabTop = [];
        const slabFront = [];
        for (let i = 0; i < cuts.length - 1; i++) {
          const rgb = hsl(30 + r() * 6, 12 + r() * 6, 54 + r() * 6);
          slabTop.push(addStone(cuts[i] + GAP, lay.bottom + GAP, cuts[i + 1] - GAP, lay.hearthFront + 4 * s, 3 * s, rgb));
          const front = hsl(30, 12, 34 + r() * 4);
          slabFront.push(addStone(cuts[i] + GAP, lay.hearthFront - 4 * s, cuts[i + 1] - GAP, h + 10 * s, 3 * s, front, (cuts[i] + cuts[i + 1]) / 2, lay.bottom));
        }

        const ox = lay.left;
        const oxr = lay.right;
        const R02 = R0 * R0;
        const bev = 3.6 * s;
        for (let py = 0; py < PH; py++) {
          const yc = (py + 0.5) / dpr;
          const inBeam = yc >= lay.beamTop - 1 && yc < lay.beamBot + 1;
          gridRow(warp1, yc);
          gridRow(warp2, yc);
          for (let px = 0; px < PW; px++) {
            const o = (py * PW + px) * 4;
            const xc = (px + 0.5) / dpr;
            dd[o + 3] = 255;
            ld[o + 3] = 255;
            // covered later by the beam or the firebox
            if (inBeam) continue;
            if (xc > ox && xc < oxr && yc < lay.bottom) {
              const dx = xc - cx;
              const dy = yc - lay.archCY;
              if (yc >= lay.spring || dx * dx + dy * dy < R02) continue;
            }
            const wx = xc + gridX(warp1, xc) * WARP;
            const wy = yc + gridX(warp2, xc) * WARP;
            let id = -1;
            let e = 0;
            let face = 1;
            if (yc >= lay.bottom) {
              // hearth: crisp dressed slabs, no warp
              let k = 0;
              while (k < cuts.length - 2 && xc >= cuts[k + 1]) k++;
              const top = yc < lay.hearthFront;
              id = top ? slabTop[k] : slabFront[k];
              const st = S[id];
              e = boxDist(xc - st.x0, st.x1 - xc, top ? yc - st.y0 : yc - lay.hearthFront, top ? lay.hearthFront - yc : st.y1 - yc, st.rc);
              if (!top && yc - lay.hearthFront < 2 * s && e > 0) face = 1.6;
              else if (e > 0) face = bev + 1;
            } else {
              let cut = 1e9;
              // arch ring
              const dx = wx - cx;
              const dy = wy - lay.archCY;
              if (wy < lay.spring + 2 * s && wy > lay.archTop - lay.ring - 30 * s && wx > ox - 80 * s && wx < oxr + 80 * s) {
                const rr = Math.sqrt(dx * dx + dy * dy);
                const th = Math.atan2(dy, dx);
                if (th >= lay.aL && th <= lay.aR && rr >= R0 - 2 * s && rr <= ringMax + 30 * s) {
                  let i = Math.floor(((th - lay.aL) / span) * N);
                  if (i >= N) i = N - 1;
                  const v = vous[i];
                  if (rr <= v.outer + GAP) {
                    id = v.id;
                    e = boxDist((th - v.a0) * rr - GAP, (v.a1 - th) * rr - GAP, rr - R0 - GAP * 0.5, v.outer - rr, 4 * s);
                  } else {
                    cut = rr - v.outer - GAP * 2;
                  }
                }
              }
              // jamb stones
              if (id < 0 && wy >= lay.spring - 2 * s && ((wx > ox - 90 * s && wx < ox + 2 * s) || (wx > oxr - 2 * s && wx < oxr + 90 * s))) {
                const side = wx < cx ? -1 : 1;
                for (let q = 0; q < quoins.length; q++) {
                  const Q = quoins[q];
                  if (Q.side !== side || wy < Q.y0 || wy >= Q.y1) continue;
                  if (Q.side < 0 ? wx >= Q.x0 - GAP && wx < ox + 2 * s : wx <= Q.x1 + GAP && wx > oxr - 2 * s) {
                    id = Q.id;
                    const st = S[id];
                    e = boxDist(wx - st.x0, st.x1 - wx, wy - st.y0, st.y1 - wy, st.rc);
                  } else {
                    const dq = Q.side < 0 ? Q.x0 - GAP * 2 - wx : wx - Q.x1 - GAP * 2;
                    if (dq < cut) cut = dq;
                  }
                  break;
                }
              }
              if (id < 0) {
                const yi = wy < 0 ? 0 : wy >= rowOf.length ? rowOf.length - 1 : wy | 0;
                const row = rowOf[yi];
                const xi = wx < 0 ? 0 : wx >= IW ? IW - 1 : wx | 0;
                id = stoneAt[row][xi];
                const st = S[id];
                e = boxDist(wx - st.x0, st.x1 - wx, wy - st.y0, st.y1 - wy, st.rc);
                if (cut < e) e = cut;
              }
            }
            const st = S[id];
            let k = 1;
            if (e <= 0) {
              // mortar: one flat dark tone, lit like its stone
              k = 0.5;
            } else if (face !== 1) {
              k = face > bev ? 1 : face;
            } else if (e < bev) {
              const nx = st.hx ? (wx - st.cx) / st.hx : 0;
              const ny = st.hy ? (wy - st.cy) / st.hy : 0;
              const facing = nx * st.lx + ny * st.ly;
              if (facing > 0.22) k = 1.22;
              else if (facing < -0.22) k = 0.7;
            }
            dd[o] = st.dr * k;
            dd[o + 1] = st.dg * k;
            dd[o + 2] = st.db * k;
            ld[o] = st.lr * k;
            ld[o + 1] = st.lg * k;
            ld[o + 2] = st.lb * k;
          }
        }
        dg.putImageData(dImg, 0, 0);
        lg.putImageData(lImg, 0, 0);
        dg.setTransform(dpr, 0, 0, dpr, 0, 0);
        lg.setTransform(dpr, 0, 0, dpr, 0, 0);
        paintFittings(dg, w, h, lay, false);
        paintFittings(lg, w, h, lay, true);
        return { dark, lit };
      }

      /** The firebox, the mantel beam and its shadow, in flat colours lit by the fire. */
      function paintFittings(g2, w, h, lay, bright) {
        const s = lay.s;
        const cx = lay.cx;
        const L3 = [0, 0, 0];
        const col = (r0, g0, b0, x, y, k = 1) => {
          lightAt(lay, x, y, bright, L3);
          return `rgb(${Math.min(255, r0 * L3[0] * k) | 0}, ${Math.min(255, g0 * L3[1] * k) | 0}, ${Math.min(255, b0 * L3[2] * k) | 0})`;
        };
        const br = rng(8);

        // the firebox
        g2.save();
        g2.clip(lay.opening);
        g2.fillStyle = bright ? '#1c0f0a' : '#120a07';
        g2.fillRect(lay.left, lay.archTop - 10, lay.right - lay.left, lay.bottom - lay.archTop + 20);
        const bw = 46 * s;
        const bh = 16 * s;
        // back wall of firebrick, each brick lit by how close it is to the flames
        for (let row = 0, yy = lay.backY - bh; yy > lay.archTop - bh; row++, yy -= bh) {
          for (let xx = lay.backL - (row % 2 ? bw / 2 : 0); xx < lay.backR; xx += bw) {
            const x0 = Math.max(lay.backL, xx + 1.5 * s);
            const x1 = Math.min(lay.backR, xx + bw - 1.5 * s);
            if (x1 <= x0) continue;
            const v = br();
            g2.fillStyle = col(150 + v * 30, 74 + v * 16, 54 + v * 10, (x0 + x1) / 2, yy + bh / 2, 1.15);
            g2.fillRect(x0, yy + 1.5 * s, x1 - x0, bh - 3 * s);
          }
        }
        // side walls, sheared to follow the floor's perspective, a little darker
        for (const side of [-1, 1]) {
          const x0 = side < 0 ? lay.left : lay.backR;
          const x1 = side < 0 ? lay.backL : lay.right;
          const backX = side < 0 ? lay.backL : lay.backR;
          const edgeX = side < 0 ? lay.left : lay.right;
          const slope = ((lay.backY - lay.bottom) / (lay.backL - lay.left)) * -side;
          g2.save();
          g2.beginPath();
          g2.moveTo(edgeX, lay.bottom);
          g2.lineTo(backX, lay.backY);
          g2.lineTo(backX, lay.archTop - 20);
          g2.lineTo(edgeX, lay.archTop - 20);
          g2.closePath();
          g2.clip();
          for (let row = 0; row < 22; row++) {
            const yb = lay.backY - row * bh;
            for (let k = 0; k < 4; k++) {
              const xa = x0 + ((x1 - x0) * k) / 4 + (row % 2 ? (x1 - x0) / 8 : 0);
              const xb = xa + (x1 - x0) / 4 - 3 * s;
              const ya = yb + (xa - backX) * slope;
              const yb2 = yb + (xb - backX) * slope;
              const v = br();
              g2.fillStyle = col(140 + v * 30, 68 + v * 14, 50 + v * 10, (xa + xb) / 2, (ya + yb2) / 2 - bh / 2, 0.8);
              g2.beginPath();
              g2.moveTo(xa, ya - bh + 1.5 * s);
              g2.lineTo(xb, yb2 - bh + 1.5 * s);
              g2.lineTo(xb, yb2 - 1.5 * s);
              g2.lineTo(xa, ya - 1.5 * s);
              g2.closePath();
              g2.fill();
            }
          }
          g2.restore();
        }
        // soot: two crisp dark shapes towards the throat
        const sr = rng(19);
        const sootY = lay.archTop + (lay.backY - lay.archTop) * 0.36;
        for (const [extra, fill] of [[34 * s, bright ? 'rgba(14, 8, 6, 0.55)' : 'rgba(10, 6, 4, 0.55)'], [0, bright ? '#120a07' : '#0c0705']]) {
          g2.fillStyle = fill;
          g2.beginPath();
          g2.moveTo(lay.left, lay.archTop - 20);
          g2.lineTo(lay.right, lay.archTop - 20);
          const p1 = sr() * 10;
          const p2 = sr() * 10;
          for (let x = lay.right; x >= lay.left; x -= 6 * s) {
            const yy = sootY + extra + 12 * s * Math.sin(x * 0.021 / s + p1) + 7 * s * Math.sin(x * 0.057 / s + p2);
            g2.lineTo(x, yy);
          }
          g2.closePath();
          g2.fill();
        }
        // floor of ash
        g2.beginPath();
        g2.moveTo(lay.left, lay.bottom);
        g2.lineTo(lay.backL, lay.backY);
        g2.lineTo(lay.backR, lay.backY);
        g2.lineTo(lay.right, lay.bottom);
        g2.closePath();
        g2.fillStyle = col(96, 84, 76, cx, lay.bottom - 10 * s, 0.9);
        g2.fill();
        for (let i = 0; i < 260; i++) {
          const t = br();
          const yy = lay.backY + t * (lay.bottom - lay.backY);
          const half = (lay.backR - lay.backL) / 2 + t * ((lay.right - lay.left - (lay.backR - lay.backL)) / 2);
          const xx = cx + (br() * 2 - 1) * half;
          g2.fillStyle = br() < 0.5 ? col(150, 140, 130, xx, yy) : col(40, 32, 28, xx, yy);
          g2.fillRect(xx, yy, (1 + br() * 2) * s, (1 + br()) * s);
        }
        // a crisp band of shadow just inside the opening
        g2.lineWidth = 9 * s;
        g2.strokeStyle = bright ? '#1a0e09' : '#0f0806';
        g2.stroke(lay.opening);
        g2.restore();

        // oak mantel beam, its underside lit by the fire, a hard shadow below
        g2.fillStyle = 'rgba(0, 0, 0, 0.42)';
        g2.fillRect(0, lay.beamBot, w, 10 * s);
        const bt = lay.beamTop;
        const bb = lay.beamBot;
        const under = bb - 7 * s;
        const beamY = (bt + under) / 2;
        g2.fillStyle = col(150, 104, 70, cx, beamY + 120 * s);
        g2.fillRect(0, bt, w, under - bt);
        const wr = rng(12);
        for (let i = 0; i < 46; i++) {
          const yy = bt + 3 * s + wr() * (under - bt - 6 * s);
          g2.strokeStyle = wr() < 0.7 ? col(84, 56, 36, cx, beamY + 120 * s) : col(176, 128, 88, cx, beamY + 120 * s);
          g2.lineWidth = (1 + wr()) * s;
          g2.beginPath();
          const x0 = wr() * w - 80;
          const len = 120 + wr() * 420;
          g2.moveTo(x0, yy);
          g2.bezierCurveTo(x0 + len * 0.3, yy + (wr() - 0.5) * 5 * s, x0 + len * 0.7, yy + (wr() - 0.5) * 5 * s, x0 + len, yy + (wr() - 0.5) * 3 * s);
          g2.stroke();
        }
        for (let i = 0; i < 4; i++) {
          const kx = (0.12 + i * 0.25 + wr() * 0.08) * w;
          const ky = bt + (0.35 + wr() * 0.3) * (under - bt);
          g2.strokeStyle = col(70, 46, 30, cx, beamY + 120 * s);
          g2.lineWidth = 1.2 * s;
          for (let k = 3; k > 0; k--) {
            g2.beginPath();
            g2.ellipse(kx, ky, (4 + k * 4) * s, (1.2 + k * 1.5) * s, 0, 0, TAU);
            g2.stroke();
          }
        }
        g2.fillStyle = col(214, 158, 110, cx, beamY + 120 * s);
        g2.fillRect(0, bt, w, 2 * s);
        // the underside, facing the flames
        for (let x = 0; x < w; x += 64 * s) {
          g2.fillStyle = col(230, 150, 96, x + 32 * s, bb - 30 * s, 1.1);
          g2.fillRect(x, under, 64 * s + 1, bb - under);
        }
      }

      /** A charred log seen from the side, and a second canvas of its hot cracks in flat colour. */
      function paintLog(len, rad, r, endSide) {
        const pad = Math.ceil(rad * 0.6);
        const cw = len + pad * 2;
        const ch = rad * 2 + pad * 2;
        const body = canvas(cw * dpr, ch * dpr);
        const cracks = canvas(cw * dpr, ch * dpr);
        const g2 = body.getContext('2d');
        const gl = cracks.getContext('2d');
        g2.scale(dpr, dpr);
        gl.scale(dpr, dpr);
        const x0 = pad;
        const y0 = pad;
        const ew = rad * 0.42;
        const outline = new Path2D();
        outline.moveTo(x0 + ew, y0 + r() * 2);
        const steps = 10;
        for (let i = 1; i <= steps; i++) outline.lineTo(x0 + ew + ((len - 2 * ew) * i) / steps, y0 + (r() - 0.3) * rad * 0.1);
        outline.ellipse(x0 + len - ew, y0 + rad, ew, rad, 0, -Math.PI / 2, Math.PI / 2);
        for (let i = steps - 1; i >= 0; i--) outline.lineTo(x0 + ew + ((len - 2 * ew) * i) / steps, y0 + 2 * rad - (r() - 0.3) * rad * 0.08);
        outline.ellipse(x0 + ew, y0 + rad, ew, rad, 0, Math.PI / 2, Math.PI * 1.5);
        outline.closePath();

        // worked out on a CPU canvas, so reading it back does not stall the GPU
        const scratch = canvas(cw * dpr, ch * dpr);
        const sg = scratch.getContext('2d', { willReadFrequently: true });
        sg.scale(dpr, dpr);
        sg.fillStyle = '#000';
        sg.fill(outline);
        const PW = body.width;
        const PH = body.height;
        const bimg = sg.getImageData(0, 0, PW, PH);
        const gimg = gl.createImageData(PW, PH);
        const bd = bimg.data;
        const gd = gimg.data;
        const crack = crackField(PW, PH, rad * 0.95 * dpr, rad * 0.36 * dpr, r);
        const fis = valueGrid(r, PW * 0.2 + 8, PH * 3 + 8, 2.2);
        const mot = valueGrid(r, PW + 8, PH + 8, 9 * dpr);
        for (let py = 0; py < PH; py++) {
          // across the log: 0 at the top, 1 at the underside
          const v = clamp((py / dpr - y0) / (rad * 2), 0, 1);
          for (let px = 0; px < PW; px++) {
            const o = py * PW + px;
            const a = bd[o * 4 + 3];
            if (!a) continue;
            const e = crack.E[o] / dpr;
            const cell = crack.ID[o];
            const n = sampleGrid(fis, (px * 0.2) / dpr, (py * 3) / dpr);
            const m = sampleGrid(mot, px, py);
            const charred = v - 0.4 + m * 0.22 > 0.08;
            let R;
            let G;
            let B;
            if (!charred) {
              // bark in two browns, with dark fissures along the grain
              if (Math.abs(n) < 0.1) {
                R = 38;
                G = 25;
                B = 17;
              } else if (n > 0.3) {
                R = 104;
                G = 72;
                B = 48;
              } else {
                R = 82;
                G = 56;
                B = 37;
              }
            } else if (e < 1) {
              R = 16;
              G = 11;
              B = 9;
            } else {
              // charcoal blocks, the upper part of each catching a little light
              const upper = py < crack.sy[cell] - 0.5 * dpr;
              R = upper ? 58 : 42;
              G = upper ? 48 : 34;
              B = upper ? 44 : 31;
            }
            // the shaded underside
            if (v > 0.78) {
              R *= 0.7;
              G *= 0.7;
              B *= 0.7;
            }
            bd[o * 4] = R;
            bd[o * 4 + 1] = G;
            bd[o * 4 + 2] = B;
            // hot cracks in the lower half
            if (charred && v > 0.6 && e < 0.85) {
              const hot = crack.heat[cell] * (v - 0.4) > 0.22;
              gd[o * 4] = hot ? 255 : 236;
              gd[o * 4 + 1] = hot ? 176 : 98;
              gd[o * 4 + 2] = hot ? 72 : 34;
              gd[o * 4 + 3] = a;
            }
          }
        }
        sg.putImageData(bimg, 0, 0);
        g2.drawImage(scratch, 0, 0, cw, ch);
        gl.putImageData(gimg, 0, 0);
        // a crisp line of firelight along the top
        gl.save();
        gl.clip(outline);
        gl.fillStyle = '#e8792e';
        gl.beginPath();
        gl.moveTo(x0, y0 - 3);
        for (let i = 0; i <= 12; i++) gl.lineTo(x0 + (len * i) / 12, y0 + rad * (0.1 + r() * 0.08));
        gl.lineTo(x0 + len, y0 - 3);
        gl.closePath();
        gl.fill();
        gl.restore();

        // one sawn end with rings, charred at the rim
        const ex = endSide > 0 ? x0 + len - ew : x0 + ew;
        g2.save();
        g2.beginPath();
        g2.ellipse(ex, y0 + rad, ew * 0.92, rad * 0.94, 0, 0, TAU);
        g2.fillStyle = '#8c6846';
        g2.fill();
        g2.lineWidth = 2;
        g2.strokeStyle = '#24160d';
        g2.stroke();
        g2.strokeStyle = '#6a4a2e';
        g2.lineWidth = 0.9;
        for (let k = 1; k < 4; k++) {
          g2.beginPath();
          g2.ellipse(ex + (r() - 0.5), y0 + rad + (r() - 0.5), ew * 0.92 * (k / 4.2), rad * 0.94 * (k / 4.2), 0, 0, TAU);
          g2.stroke();
        }
        g2.beginPath();
        g2.moveTo(ex, y0 + rad);
        g2.lineTo(ex - ew * 0.5, y0 + rad * 0.3);
        g2.stroke();
        g2.restore();
        gl.beginPath();
        gl.ellipse(ex, y0 + rad, ew * 0.95, rad * 0.97, 0, 0.2, Math.PI - 0.2);
        gl.lineWidth = 1.6;
        gl.strokeStyle = '#e8622a';
        gl.stroke();
        return { body, cracks, cw, ch };
      }

      /**
       * The bed of embers under the logs: crusted pieces between bright
       * cracks, painted twice, dim and hot, so the frame can let it breathe.
       */
      function paintCoals(lay, s) {
        const w = 440 * s;
        const h = 46 * s;
        const dim = canvas(w * dpr, h * dpr);
        const hot = canvas(w * dpr, h * dpr);
        const PW = dim.width;
        const PH = dim.height;
        const r = rng(14);
        const dg = dim.getContext('2d');
        const hg = hot.getContext('2d');
        const dImg = dg.createImageData(PW, PH);
        const hImg = hg.createImageData(PW, PH);
        const dd = dImg.data;
        const hd = hImg.data;
        const crack = crackField(PW, PH, 22 * s * dpr, 10 * s * dpr, r);
        const edge = valueGrid(r, PW, PH, 18 * dpr);
        const ecx = PW / 2;
        const ecy = PH * 0.6;
        const erx = PW * 0.49;
        const ery = PH * 0.36;
        const put = (d, o, rgb, a) => {
          d[o] = rgb[0];
          d[o + 1] = rgb[1];
          d[o + 2] = rgb[2];
          d[o + 3] = a;
        };
        const C = {
          crackDim: [176, 58, 22],
          crackHot: [255, 176, 70],
          crackHotEdge: [244, 108, 34],
          cellDim: [150, 46, 20],
          cellHot: [246, 132, 42],
          cellWhite: [255, 204, 104],
          crust: [40, 29, 24],
          crustTop: [60, 45, 37],
          ash: [138, 126, 116],
        };
        for (let py = 0; py < PH; py++) {
          for (let px = 0; px < PW; px++) {
            const o = py * PW + px;
            const ux = (px - ecx) / erx;
            const uy = (py - ecy) / ery;
            const rr = Math.sqrt(ux * ux + uy * uy) + sampleGrid(edge, px, py) * 0.18;
            if (rr >= 1) continue;
            const a = rr > 1 - 0.6 / erx ? 160 : 255;
            const cell = crack.ID[o];
            const e = crack.E[o] / dpr;
            const centre = 1 - Math.min(1, Math.abs(ux) * 0.9 + Math.max(0, uy) * 0.2);
            const heat = clamp(crack.heat[cell] * 0.8 + centre * 0.5 - 0.15, 0, 1);
            const o4 = o * 4;
            if (e < 1.1 * s && centre > 0.2) {
              put(dd, o4, C.crackDim, a);
              put(hd, o4, centre > 0.55 ? C.crackHot : C.crackHotEdge, a);
            } else if (e < 1.1 * s) {
              put(dd, o4, C.crust, a);
              put(hd, o4, C.crackDim, a);
            } else if (heat > 0.84) {
              put(dd, o4, C.cellDim, a);
              put(hd, o4, heat > 0.93 ? C.cellWhite : C.cellHot, a);
            } else {
              const top = py < crack.sy[cell] - 1;
              const rgb = top ? (heat < 0.3 ? C.ash : C.crustTop) : C.crust;
              put(dd, o4, rgb, a);
              put(hd, o4, rgb, a);
            }
          }
        }
        dg.putImageData(dImg, 0, 0);
        hg.putImageData(hImg, 0, 0);
        return { dim, hot, w, h, x: lay.fireX - w / 2, y: lay.fireY + 8 * s };
      }

      /** A low iron grate bar and two andirons, their edges lit by the fire. */
      function paintIrons(lay, s) {
        const cw = 470 * s;
        const chh = 80 * s;
        const c = canvas(cw * dpr, chh * dpr);
        const g2 = c.getContext('2d');
        g2.scale(dpr, dpr);
        const ox = lay.fireX - cw / 2;
        const oy = lay.bottom - chh + 2 * s;
        const X = (v) => v - ox;
        const Y = (v) => v - oy;
        const iron = '#16100d';
        const rim = '#b5562a';
        g2.fillStyle = iron;
        g2.fillRect(X(lay.fireX - 196 * s), Y(lay.bottom - 24 * s), 392 * s, 5 * s);
        g2.fillStyle = rim;
        g2.fillRect(X(lay.fireX - 196 * s), Y(lay.bottom - 24 * s), 392 * s, 1.4 * s);
        for (const side of [-1, 1]) {
          const px = lay.fireX + side * 178 * s;
          g2.fillStyle = iron;
          g2.beginPath();
          g2.moveTo(X(px - 20 * s), Y(lay.bottom));
          g2.quadraticCurveTo(X(px - 6 * s), Y(lay.bottom - 10 * s), X(px - 4 * s), Y(lay.bottom - 22 * s));
          g2.lineTo(X(px + 4 * s), Y(lay.bottom - 22 * s));
          g2.quadraticCurveTo(X(px + 6 * s), Y(lay.bottom - 10 * s), X(px + 20 * s), Y(lay.bottom));
          g2.lineTo(X(px + 14 * s), Y(lay.bottom));
          g2.quadraticCurveTo(X(px), Y(lay.bottom - 9 * s), X(px - 14 * s), Y(lay.bottom));
          g2.closePath();
          g2.fill();
          g2.fillRect(X(px - 4.5 * s), Y(lay.bottom - 58 * s), 9 * s, 38 * s);
          g2.beginPath();
          g2.ellipse(X(px), Y(lay.bottom - 58 * s), 7 * s, 3 * s, 0, 0, TAU);
          g2.fill();
          g2.beginPath();
          g2.arc(X(px), Y(lay.bottom - 66 * s), 8 * s, 0, TAU);
          g2.fill();
          // crisp highlights on the side facing the flames
          g2.strokeStyle = rim;
          g2.lineWidth = 1.6 * s;
          g2.beginPath();
          const a0 = side < 0 ? -1.1 : Math.PI + 0.2;
          g2.arc(X(px), Y(lay.bottom - 66 * s), 6.6 * s, a0, a0 + 0.9);
          g2.stroke();
          g2.fillStyle = rim;
          g2.fillRect(X(px - side * 4.5 * s - (side > 0 ? 0 : 1.4 * s)), Y(lay.bottom - 57 * s), 1.4 * s, 36 * s);
        }
        return { c, w: cw, h: chh, x: ox, y: oy };
      }

      // ------------------------------------------- around the fireplace --

      /** A prerendered picture; paint() draws in CSS pixels from its top left. */
      function art(w, h, paint) {
        const c = canvas(w * dpr, h * dpr);
        const q = c.getContext('2d');
        q.scale(dpr, dpr);
        paint(q);
        return c;
      }

      /** The glass of the deep window in the left wall: an arch. */
      function windowGlass(lay, s) {
        const { x0, x1, top, y1 } = lay.win;
        const inset = 13 * s;
        const gx0 = x0 + inset;
        const gx1 = x1 - inset;
        const r = (gx1 - gx0) / 2;
        const cy = top + inset + r;
        const gy1 = y1 - 6 * s;
        const path = new Path2D();
        path.moveTo(gx0, gy1);
        path.lineTo(gx0, cy);
        path.arc((gx0 + gx1) / 2, cy, r, Math.PI, 0);
        path.lineTo(gx1, gy1);
        path.closePath();
        return { path, x0: gx0, x1: gx1, top: top + inset, y1: gy1, cx: (gx0 + gx1) / 2, cy, r };
      }

      /** The window's deep stone reveal, its wooden frame, the sill and a geranium. */
      function paintWindow(lay, s) {
        const { x0, x1, top, y1 } = lay.win;
        const G2 = lay.glass;
        const ox = Math.floor(x0 - 16 * s);
        const oy = Math.floor(top - 4 * s);
        const w = Math.ceil(x1 - x0 + 32 * s);
        const h = Math.ceil(y1 - top + 22 * s);
        const c = art(w, h, (q) => {
          q.translate(-ox, -oy);
          const R = (x1 - x0) / 2;
          const cx = (x0 + x1) / 2;
          const opening = new Path2D();
          opening.moveTo(x0, y1);
          opening.lineTo(x0, top + R);
          opening.arc(cx, top + R, R, Math.PI, 0);
          opening.lineTo(x1, y1);
          opening.closePath();
          q.fillStyle = '#2a1f19';
          q.fill(opening);
          q.save();
          q.clip(opening);
          // the reveal's face toward the fire catches its light
          q.fillStyle = '#3f2e24';
          q.fillRect(x0, top, 8 * s, y1 - top);
          q.fillStyle = '#46352a';
          q.fillRect(x0, y1 - 9 * s, x1 - x0, 9 * s);
          q.restore();
          // the glass is left clear: the sky is drawn under this picture
          q.globalCompositeOperation = 'destination-out';
          q.fill(G2.path);
          q.globalCompositeOperation = 'source-over';
          // the frame and its bars
          q.lineWidth = 9 * s;
          q.lineJoin = 'round';
          q.strokeStyle = '#5b3b23';
          q.stroke(G2.path);
          const hy = G2.cy + (G2.y1 - G2.cy) * 0.36;
          q.fillStyle = '#5b3b23';
          q.fillRect(G2.cx - 2.5 * s, G2.top, 5 * s, G2.y1 - G2.top);
          q.fillRect(G2.x0, hy - 2.5 * s, G2.x1 - G2.x0, 5 * s);
          q.fillStyle = '#7d5634';
          q.fillRect(G2.cx - 2.5 * s, G2.top + 2 * s, 1.6 * s, G2.y1 - G2.top - 2 * s);
          q.fillRect(G2.x0 + 2 * s, hy - 2.5 * s, G2.x1 - G2.x0 - 4 * s, 1.6 * s);
          // the stone sill
          q.fillStyle = '#8c7a68';
          q.fillRect(x0 - 12 * s, y1, x1 - x0 + 24 * s, 6 * s);
          q.fillStyle = '#685849';
          q.fillRect(x0 - 12 * s, y1 + 6 * s, x1 - x0 + 24 * s, 9 * s);
          q.fillStyle = '#4a3e35';
          q.fillRect(x0 - 12 * s, y1 + 15 * s, x1 - x0 + 24 * s, 2 * s);
          // a geranium (muškatla) in a clay pot
          const px = x1 - 30 * s;
          const py = y1 + 3 * s;
          q.fillStyle = '#4e7a3c';
          for (const [dx, dy, r] of [[-10, -22, 7], [9, -24, 7], [0, -29, 7.5], [-3, -19, 6], [14, -17, 5]]) {
            q.beginPath();
            q.arc(px + dx * s, py + dy * s, r * s, 0, TAU);
            q.fill();
          }
          q.fillStyle = '#3c6430';
          for (const [dx, dy, r] of [[-6, -18, 4], [8, -20, 4.5]]) {
            q.beginPath();
            q.arc(px + dx * s, py + dy * s, r * s, 0, TAU);
            q.fill();
          }
          for (const [dx, dy, col] of [[-7, -34, '#d8443a'], [10, -33, '#e85a4a'], [1, -41, '#d8443a'], [-12, -27, '#e85a4a']]) {
            q.fillStyle = col;
            for (let k = 0; k < 5; k++) {
              const a = (k / 5) * TAU;
              q.beginPath();
              q.arc(px + dx * s + Math.cos(a) * 3 * s, py + dy * s + Math.sin(a) * 3 * s, 2.6 * s, 0, TAU);
              q.fill();
            }
          }
          q.beginPath();
          q.moveTo(px - 13 * s, py - 14 * s);
          q.lineTo(px + 13 * s, py - 14 * s);
          q.lineTo(px + 9.5 * s, py);
          q.lineTo(px - 9.5 * s, py);
          q.closePath();
          q.fillStyle = '#b4603a';
          q.fill();
          q.fillStyle = '#c97848';
          q.fillRect(px - 14 * s, py - 16 * s, 28 * s, 4 * s);
        });
        return { c, x: ox, y: oy, w, h };
      }

      /** A wicker basket of split logs. */
      function paintBasket(s) {
        const w = Math.ceil(180 * s);
        const h = Math.ceil(132 * s);
        const cx = w / 2;
        const base = h - 4 * s;
        const rim = base - 64 * s;
        const c = art(w, h, (q) => {
          const log = (xa, ya, xb, yb, r) => {
            const len = Math.hypot(xb - xa, yb - ya);
            q.save();
            q.translate(xa, ya);
            q.rotate(Math.atan2(yb - ya, xb - xa));
            q.fillStyle = '#5e3e26';
            q.fillRect(0, -r, len, 2 * r);
            q.fillStyle = '#4a301d';
            for (let k = 0; k < 4; k++) q.fillRect(len * (0.08 + k * 0.2), -r + (3 + (k % 2) * 6) * s, len * 0.13, 2 * s);
            q.fillStyle = '#74503a';
            q.fillRect(0, r - 3 * s, len, 3 * s);
            q.beginPath();
            q.ellipse(len, 0, r * 0.45, r, 0, 0, TAU);
            q.fillStyle = '#4a301d';
            q.fill();
            q.beginPath();
            q.ellipse(len, 0, r * 0.36, r * 0.84, 0, 0, TAU);
            q.fillStyle = '#d2a873';
            q.fill();
            q.strokeStyle = '#ad7f4c';
            q.lineWidth = s;
            q.beginPath();
            q.ellipse(len, 0, r * 0.2, r * 0.48, 0, 0, TAU);
            q.stroke();
            q.restore();
          };
          log(cx - 52 * s, rim + 24 * s, cx - 30 * s, rim - 34 * s, 11 * s);
          log(cx + 50 * s, rim + 24 * s, cx + 34 * s, rim - 28 * s, 10 * s);
          log(cx - 8 * s, rim + 24 * s, cx + 2 * s, rim - 46 * s, 12 * s);
          log(cx + 18 * s, rim + 24 * s, cx + 18 * s, rim - 16 * s, 9 * s);
          // the basket
          const top = 76 * s;
          const bot = 64 * s;
          q.beginPath();
          q.moveTo(cx - top, rim);
          q.lineTo(cx + top, rim);
          q.lineTo(cx + bot, base - 8 * s);
          q.quadraticCurveTo(cx + bot, base, cx + bot - 8 * s, base);
          q.lineTo(cx - bot + 8 * s, base);
          q.quadraticCurveTo(cx - bot, base, cx - bot, base - 8 * s);
          q.closePath();
          q.fillStyle = '#a06d3a';
          q.fill();
          q.save();
          q.clip();
          for (let row = 0, y = rim + 7 * s; y < base; row++, y += 9 * s) {
            q.fillStyle = '#7f532a';
            q.fillRect(0, y, w, 2 * s);
            q.fillStyle = '#bf8a51';
            for (let x = row % 2 ? 0 : 7 * s; x < w; x += 14 * s) q.fillRect(x, y + 2.6 * s, 7 * s, 2.6 * s);
          }
          // the side away from the fire is in shade
          q.fillStyle = 'rgba(40, 20, 8, 0.3)';
          q.fillRect(cx + 34 * s, rim, w, base - rim);
          q.restore();
          roundRect(q, cx - 80 * s, rim - 6 * s, 160 * s, 12 * s, 6 * s);
          q.fillStyle = '#b8854c';
          q.fill();
          q.fillStyle = '#8a5c30';
          q.fillRect(cx - 76 * s, rim + 4 * s, 152 * s, 2 * s);
        });
        return { c, w, h, ax: cx, ay: base };
      }

      /** The chestnut pan: a dark inside and a front, with the nuts drawn between. */
      function paintPan(s) {
        const w = Math.ceil(120 * s);
        const h = Math.ceil(44 * s);
        const ax = w / 2;
        const ay = 14 * s;
        const rx = 50 * s;
        const ry = 12 * s;
        const depth = 16 * s;
        const bx = 41 * s;
        const back = art(w, h, (q) => {
          q.beginPath();
          q.ellipse(ax, ay, rx, ry, 0, 0, TAU);
          q.fillStyle = '#3a332f';
          q.fill();
          q.beginPath();
          q.ellipse(ax, ay + 3 * s, rx - 6 * s, ry - 4 * s, 0, 0, TAU);
          q.fillStyle = '#1c1816';
          q.fill();
          q.fillStyle = '#141110';
          for (let i = -4; i <= 4; i++) {
            q.beginPath();
            q.arc(ax + i * 10 * s, ay - ry * 0.55 + Math.abs(i) * 0.6 * s, 1.5 * s, 0, TAU);
            q.fill();
          }
        });
        const front = art(w, h, (q) => {
          q.beginPath();
          q.moveTo(ax - rx, ay);
          q.lineTo(ax - bx, ay + depth);
          q.ellipse(ax, ay + depth, bx, ry * 0.7, 0, Math.PI, 0, true);
          q.lineTo(ax + rx, ay);
          q.ellipse(ax, ay, rx, ry, 0, 0, Math.PI, false);
          q.closePath();
          q.fillStyle = '#2e2825';
          q.fill();
          q.fillStyle = '#151211';
          for (let row = 0; row < 2; row++) {
            for (let i = -4; i <= 4; i++) {
              q.beginPath();
              q.arc(ax + (i + (row ? 0.5 : 0)) * 9 * s, ay + ry + (3 + row * 6) * s - Math.abs(i) * 0.5 * s, 1.6 * s, 0, TAU);
              q.fill();
            }
          }
          q.beginPath();
          q.ellipse(ax, ay, rx, ry, 0, 0.15, Math.PI - 0.15, false);
          q.lineWidth = 2.6 * s;
          q.strokeStyle = '#5a524b';
          q.stroke();
        });
        return { back, front, w, h, ax, ay };
      }

      /** A copper džezva with a long brass handle; it stands on its base. */
      function paintDzezva(s) {
        const w = Math.ceil(124 * s);
        const h = Math.ceil(78 * s);
        const ax = 40 * s;
        const ay = h - 6 * s;
        const c = art(w, h, (q) => {
          q.lineCap = 'round';
          q.strokeStyle = '#9c7a3a';
          q.lineWidth = 6 * s;
          q.beginPath();
          q.moveTo(ax + 10 * s, ay - 34 * s);
          q.lineTo(ax + 74 * s, ay - 52 * s);
          q.stroke();
          q.strokeStyle = '#d6b060';
          q.lineWidth = 2 * s;
          q.beginPath();
          q.moveTo(ax + 12 * s, ay - 36.5 * s);
          q.lineTo(ax + 74 * s, ay - 54 * s);
          q.stroke();
          const body = new Path2D();
          body.moveTo(ax - 24 * s, ay);
          body.lineTo(ax + 24 * s, ay);
          body.quadraticCurveTo(ax + 27 * s, ay - 22 * s, ax + 13 * s, ay - 38 * s);
          body.quadraticCurveTo(ax + 15 * s, ay - 46 * s, ax + 17 * s, ay - 50 * s);
          body.lineTo(ax - 16 * s, ay - 50 * s);
          body.lineTo(ax - 24 * s, ay - 55 * s);
          body.quadraticCurveTo(ax - 17 * s, ay - 44 * s, ax - 13 * s, ay - 38 * s);
          body.quadraticCurveTo(ax - 27 * s, ay - 22 * s, ax - 24 * s, ay);
          body.closePath();
          q.fillStyle = '#b6602e';
          q.fill(body);
          q.save();
          q.clip(body);
          q.fillStyle = '#d8844a';
          q.fillRect(ax - 30 * s, ay - 60 * s, 15 * s, 60 * s);
          q.fillStyle = '#8f4720';
          q.fillRect(ax + 12 * s, ay - 60 * s, 20 * s, 60 * s);
          q.fillStyle = 'rgba(255, 214, 160, 0.35)';
          const r = rng(4);
          for (let i = 0; i < 26; i++) q.fillRect(ax + (r() - 0.5) * 44 * s, ay - r() * 36 * s, 2 * s, 2 * s);
          q.fillStyle = '#e3a060';
          q.fillRect(ax - 30 * s, ay - 40 * s, 60 * s, 2.5 * s);
          q.restore();
          q.beginPath();
          q.ellipse(ax, ay - 50 * s, 16.5 * s, 3.6 * s, 0, 0, TAU);
          q.fillStyle = '#2a1a12';
          q.fill();
          q.lineWidth = 1.6 * s;
          q.strokeStyle = '#e8a466';
          q.stroke();
        });
        return { c, w, h, ax, ay, mx: 0, my: -50 * s };
      }

      /** A copper tray with a fildžan in its zarf and a cube of rahat lokum. */
      function paintTray(s) {
        const w = Math.ceil(100 * s);
        const h = Math.ceil(64 * s);
        const ax = w / 2;
        const ay = h - 6 * s;
        const cx = ax - 10 * s;
        const cb = ay - 6 * s;
        const c = art(w, h, (q) => {
          q.beginPath();
          q.ellipse(ax, ay - 2 * s, 44 * s, 9 * s, 0, 0, TAU);
          q.fillStyle = '#9a5a2c';
          q.fill();
          q.beginPath();
          q.ellipse(ax, ay - 4 * s, 41 * s, 7.5 * s, 0, 0, TAU);
          q.fillStyle = '#c4824a';
          q.fill();
          q.beginPath();
          q.ellipse(ax, ay - 4 * s, 32 * s, 5.5 * s, 0, 0, TAU);
          q.strokeStyle = '#a8683a';
          q.lineWidth = s;
          q.stroke();
          // rahat lokum, dusted with sugar
          const lx = ax + 22 * s;
          const ly = ay - 5 * s;
          q.fillStyle = '#e39aa6';
          q.fillRect(lx - 6 * s, ly - 10 * s, 12 * s, 10 * s);
          q.fillStyle = '#f2bcc4';
          q.fillRect(lx - 6 * s, ly - 10 * s, 12 * s, 3 * s);
          q.fillStyle = '#fff6f0';
          const r = rng(12);
          for (let i = 0; i < 9; i++) q.fillRect(lx + (r() - 0.5) * 11 * s, ly - r() * 10 * s, s, s);
          // the zarf, a pierced copper holder
          q.beginPath();
          q.moveTo(cx - 6 * s, cb);
          q.lineTo(cx + 6 * s, cb);
          q.lineTo(cx + 4 * s, cb - 4 * s);
          q.lineTo(cx + 13 * s, cb - 20 * s);
          q.lineTo(cx - 13 * s, cb - 20 * s);
          q.lineTo(cx - 4 * s, cb - 4 * s);
          q.closePath();
          q.fillStyle = '#b8743c';
          q.fill();
          q.fillStyle = '#7a4520';
          for (let i = -2; i <= 2; i++) q.fillRect(cx + i * 4.5 * s - 0.8 * s, cb - 15 * s, 1.6 * s, 3 * s);
          // the fildžan
          q.beginPath();
          q.moveTo(cx - 12 * s, cb - 30 * s);
          q.lineTo(cx + 12 * s, cb - 30 * s);
          q.lineTo(cx + 10 * s, cb - 18 * s);
          q.lineTo(cx - 10 * s, cb - 18 * s);
          q.closePath();
          q.fillStyle = '#f2ede3';
          q.fill();
          q.fillStyle = '#3a6ea5';
          q.fillRect(cx - 11.5 * s, cb - 26.5 * s, 23 * s, 2.6 * s);
          q.fillStyle = '#d9cfc0';
          q.fillRect(cx + 4 * s, cb - 30 * s, 7 * s, 12 * s);
          q.beginPath();
          q.ellipse(cx, cb - 30 * s, 12 * s, 3 * s, 0, 0, TAU);
          q.fillStyle = '#e4dccd';
          q.fill();
          q.lineWidth = 1.2 * s;
          q.strokeStyle = '#faf7f0';
          q.stroke();
        });
        return { c, w, h, ax, ay, cx: -10 * s, cy: -36 * s };
      }

      /** The picture's shape in the room's shadow colour: laid over it, it dims it with the room. */
      function shadeOf(src) {
        const c = canvas(src.width, src.height);
        const q = c.getContext('2d');
        q.drawImage(src, 0, 0);
        q.globalCompositeOperation = 'source-in';
        q.fillStyle = '#0c0705';
        q.fillRect(0, 0, c.width, c.height);
        return c;
      }

      /** A burnt-black copy of a log, faded in as it burns. */
      function charred(lg) {
        const c = canvas(lg.body.width, lg.body.height);
        const q = c.getContext('2d');
        q.drawImage(lg.body, 0, 0);
        q.globalCompositeOperation = 'source-atop';
        q.fillStyle = 'rgba(28, 19, 15, 0.86)';
        q.fillRect(0, 0, c.width, c.height);
        const r = rng(c.width);
        q.fillStyle = 'rgba(126, 118, 110, 0.55)';
        for (let i = 0; i < c.width / 5; i++) q.fillRect(r() * c.width, r() * c.height, (2 + r() * 6) * dpr, (1 + r()) * dpr);
        return c;
      }

      // ---------------------------------------------------------- state --

      const sparks = [];
      for (let i = 0; i < MAX_SPARKS; i++) sparks.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, size: 1, seed: 0 });
      const wisps = [];
      for (let i = 0; i < MAX_WISPS; i++) wisps.push({ on: false, x: 0, y: 0, vy: 0, age: 0, life: 1, size: 1, seed: 0 });
      let t = 0;
      let flare = 0;
      let pop = 0; // a small local flare from a popping log
      let nextSpark = 0.5;
      let raf = 0;
      let lastDraw = 0;
      let lastNow = 0;
      let clockText = '';
      let clockAt = -1;

      function spawnSpark(x, y, speed, spread) {
        for (let i = 0; i < MAX_SPARKS; i++) {
          const p = sparks[i];
          if (p.on) continue;
          p.on = true;
          p.x = x;
          p.y = y;
          const a = -Math.PI / 2 + (Math.random() - 0.5) * spread;
          const v = speed * (0.5 + Math.random() * 0.7);
          p.vx = Math.cos(a) * v;
          p.vy = Math.sin(a) * v;
          p.age = 0;
          p.life = 0.9 + Math.random() * 1.6;
          p.size = Math.random() < 0.35 ? 3 : 2;
          p.seed = Math.random() * 100;
          return;
        }
      }

      function spawnWisp(x, y, size) {
        for (let i = 0; i < MAX_WISPS; i++) {
          const p = wisps[i];
          if (p.on) continue;
          p.on = true;
          p.x = x;
          p.y = y;
          p.vy = -(70 + Math.random() * 60) * L.s;
          p.age = 0;
          p.life = 0.35 + Math.random() * 0.3;
          p.size = size;
          p.seed = Math.random() * 100;
          return;
        }
      }

      function burst(x, n, power) {
        const s = L.s;
        for (let i = 0; i < n; i++) {
          spawnSpark(x + (Math.random() - 0.5) * 70 * s, L.fireY - Math.random() * 30 * s, (120 + Math.random() * 140) * s * power, 1.3);
        }
      }

      // Long sounds (the roar, a stoke's whoosh) run through this app's own
      // bus, so leaving fades and stops them at once.
      let roar = null;
      let bus = null;
      let brown = null;
      let white = null;
      let disposed = false;
      const live = new Set();

      function ensureBus() {
        const ac = sound.context();
        if (!ac) return null;
        if (!bus || bus.context !== ac) {
          bus = ac.createGain();
          bus.connect(sound.output());
        }
        if (!brown || brown.sampleRate !== ac.sampleRate) {
          brown = brownBuffer(ac, 4);
          white = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
          const d = white.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        return ac;
      }

      /** Keeps track of a playing source; the bus goes once the last one ends after leaving. */
      function track(src, nodes) {
        live.add(src);
        src.onended = () => {
          live.delete(src);
          for (const n of nodes) n.disconnect();
          if (disposed && !live.size && bus) {
            bus.disconnect();
            bus = null;
          }
        };
      }

      function startRoar() {
        if (roar || disposed || sound.muted() || document.hidden) return;
        const ac = ensureBus();
        if (!ac) return;
        const now = ac.currentTime;
        const src = ac.createBufferSource();
        src.buffer = brown;
        src.loop = true;
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 300;
        lp.Q.value = 0.5;
        const lfo = ac.createOscillator();
        lfo.frequency.value = 0.11;
        const lfoDepth = ac.createGain();
        lfoDepth.gain.value = 70;
        lfo.connect(lfoDepth);
        lfoDepth.connect(lp.frequency);
        const boost = ac.createGain();
        boost.gain.value = 1;
        const level = ac.createGain();
        level.gain.value = 0.25 + 0.75 * lvl;
        const fade = ac.createGain();
        fade.gain.setValueAtTime(0, now);
        fade.gain.linearRampToValueAtTime(ROAR_GAIN, now + 1.6);
        src.connect(lp);
        lp.connect(boost);
        boost.connect(level);
        level.connect(fade);
        fade.connect(bus);
        src.start(now, Math.random() * 3);
        lfo.start(now);
        track(src, [src, lp, lfo, lfoDepth, boost, level, fade]);
        roar = { ac, src, lfo, boost, level, fade };
      }

      function stopRoar(fast) {
        if (!roar) return;
        const { ac, src, lfo, fade } = roar;
        roar = null;
        const now = ac.currentTime;
        const len = fast ? 0.15 : 0.4;
        fade.gain.cancelScheduledValues(now);
        fade.gain.setValueAtTime(fade.gain.value, now);
        fade.gain.linearRampToValueAtTime(0, now + len);
        src.stop(now + len + 0.05);
        lfo.stop(now + len + 0.05);
      }

      const rnd = (a, b) => a + Math.random() * (b - a);

      /** One crackle: a tiny bright click, sometimes a quick cluster of them. */
      function crackle(cluster) {
        if (sound.muted()) return;
        const n = cluster ? 3 + Math.floor(Math.random() * 5) : 1;
        let when = 0;
        const pan = rnd(-0.5, 0.5);
        for (let i = 0; i < n; i++) {
          sound.noise({ dur: rnd(0.006, 0.02), vol: rnd(0.025, 0.07), type: 'bandpass', freq: rnd(2200, 6000), q: rnd(0.7, 1.6), attack: 0.001, when, pan: pan + rnd(-0.1, 0.1) });
          when += rnd(0.012, 0.05);
        }
      }

      /** A louder pop from a log, with a soft low thump under it. */
      function popSound() {
        if (sound.muted()) return;
        const pan = rnd(-0.4, 0.4);
        sound.noise({ dur: rnd(0.04, 0.07), vol: rnd(0.08, 0.12), type: 'bandpass', freq: rnd(900, 1700), q: 1.3, attack: 0.001, pan });
        sound.noise({ dur: 0.08, vol: 0.06, type: 'lowpass', freq: 260, q: 0.7, attack: 0.002, pan });
        sound.noise({ dur: rnd(0.01, 0.02), vol: 0.05, type: 'highpass', freq: 5000, q: 0.7, attack: 0.001, when: rnd(0.03, 0.08), pan });
      }

      /** The rush of air when the fire is stoked. */
      function whoosh() {
        if (sound.muted() || disposed) return;
        const ac = ensureBus();
        if (!ac) return;
        const now = ac.currentTime;
        const src = ac.createBufferSource();
        src.buffer = white;
        src.loop = true;
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 0.7;
        bp.frequency.setValueAtTime(220, now);
        bp.frequency.exponentialRampToValueAtTime(820, now + 0.45);
        bp.frequency.exponentialRampToValueAtTime(320, now + 1.2);
        const g2 = ac.createGain();
        g2.gain.setValueAtTime(0.0001, now);
        g2.gain.exponentialRampToValueAtTime(0.16, now + 0.28);
        g2.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
        src.connect(bp);
        bp.connect(g2);
        g2.connect(bus);
        src.start(now, Math.random() * 0.5);
        src.stop(now + 1.3);
        track(src, [src, bp, g2]);
        if (roar) {
          roar.boost.gain.cancelScheduledValues(now);
          roar.boost.gain.setTargetAtTime(1.9, now, 0.12);
          roar.boost.gain.setTargetAtTime(1, now + 0.5, 0.7);
        }
        crackle(true);
        popSound();
      }

      /** Leaving: fade the bus out quickly and stop everything on it. */
      function silence() {
        disposed = true;
        stopRoar(true);
        if (!bus) return;
        const now = bus.context.currentTime;
        bus.gain.setTargetAtTime(0, now, 0.03);
        live.forEach((src) => {
          try {
            src.stop(now + 0.2);
          } catch {
            /* already stopping */
          }
        });
        if (!live.size) {
          bus.disconnect();
          bus = null;
        }
      }

      // ------------------------------------------------------- the hearth --
      // Saved: the logs on the fire and how far each has burned, the embers,
      // and a few tallies. Time away burns the logs down; the embers never
      // quite go out.

      function loadHearth() {
        let v = null;
        try {
          v = store.get('hearth');
        } catch {
          v = null;
        }
        const fresh = { v: 1, logs: [{ k: 0, burn: 0.3 }, { k: 1, burn: 0.16 }, { k: 2, burn: 0.04 }], embers: 1, at: Date.now(), visits: 0, batches: 0, cups: 0 };
        const h = v && v.v === 1 && Array.isArray(v.logs) && v.logs.length === 3 ? v : fresh;
        h.logs = h.logs.map((lg) => (lg && Number.isFinite(lg.burn) && lg.burn >= 0 && lg.burn < 1 ? { k: clamp(lg.k | 0, 0, 2), burn: lg.burn } : null));
        for (const key of ['visits', 'batches', 'cups']) if (!Number.isFinite(h[key]) || h[key] < 0) h[key] = 0;
        if (!Number.isFinite(h.embers)) h.embers = 1;
        const away = clamp((Date.now() - (Number.isFinite(h.at) ? h.at : Date.now())) / 1000, 0, 6 * 3600);
        let any = false;
        for (let i = 0; i < 3; i++) {
          const lg = h.logs[i];
          if (!lg) continue;
          lg.burn += away / LOG_LIFE;
          if (lg.burn >= 1) h.logs[i] = null;
          else any = true;
        }
        if (!any) h.embers = clamp(h.embers - Math.max(0, away - LOG_LIFE * 0.3) / 1800, 0.15, 1);
        h.visits++;
        return { h, away };
      }

      const store = ctx.store;
      const loaded = loadHearth();
      const hearth = loaded.h;
      let dirty = true;
      let saveAt = 0;

      function save() {
        hearth.logs = logs.map((lg) => (lg ? { k: lg.k, burn: Math.min(0.999, lg.burn) } : null));
        hearth.at = Date.now();
        try {
          store.set('hearth', hearth);
        } catch {
          /* storage full or blocked: the fire simply starts fresh next time */
        }
        dirty = false;
      }

      // the logs on the fire, by slot: 0 on top, 1 in the middle, 2 at the bottom
      const logs = hearth.logs.map((lg) => (lg ? { k: lg.k, burn: lg.burn, lit: 1, from: null, mv: 1, dur: 0.5, arc: 0, fresh: false } : null));
      let lvl = 0; // how big the fire is, 0..1, smoothed
      let edgeCut = 0; // how much the outer flames shrink when the fire is small

      const slotOf = (i) => L.logs[i];

      /** Logs fall into a space below them. */
      function settle(animate) {
        for (let pass = 0; pass < 2; pass++) {
          for (const i of [2, 1]) {
            if (logs[i] || !logs[i - 1]) continue;
            const lg = logs[i - 1];
            logs[i - 1] = null;
            logs[i] = lg;
            if (animate) {
              const S = slotOf(i - 1);
              lg.from = { x: S.x, y: S.y, a: S.a };
              lg.mv = 0;
              lg.dur = 0.45;
              lg.arc = 0;
              lg.fresh = false;
            }
          }
        }
      }
      settle(false);

      function fireTarget() {
        let F = 0;
        for (let i = 0; i < 3; i++) {
          const lg = logs[i];
          if (lg && lg.mv >= 1) F += 0.4 * lg.lit * (1 - smooth(0.72, 1, lg.burn));
        }
        // one good log already makes half a fire; three make it roar
        return 1 - Math.pow(1 - clamp(F / 1.2, 0, 1), 1.6);
      }

      /** A new log for the fire, thrown from (x, y); false if there is no room. */
      function addLog(x, y) {
        let slot = -1;
        for (const i of [2, 1, 0]) {
          if (!logs[i]) {
            slot = i;
            break;
          }
        }
        if (slot < 0) return false;
        logs[slot] = { k: Math.floor(Math.random() * 3), burn: 0, lit: 0, from: { x, y, a: -0.45 }, mv: 0, dur: 0.6, arc: 70 * L.s, fresh: true };
        dirty = true;
        return true;
      }

      function landed(i, lg) {
        const S = slotOf(i);
        const n = lg.fresh ? 18 : 8;
        for (let k = 0; k < n; k++) spawnSpark(S.x + (Math.random() - 0.5) * 120 * L.s, S.y, (110 + Math.random() * 130) * L.s, 1.2);
        if (lg.fresh) {
          flare = Math.min(1.6, flare + 0.45);
          thump();
        } else crackle(true);
        lg.fresh = false;
      }

      function collapse(i) {
        const S = slotOf(i);
        for (let k = 0; k < 14; k++) spawnSpark(S.x + (Math.random() - 0.5) * 140 * L.s, S.y, (90 + Math.random() * 120) * L.s, 1.3);
        pop = 1;
        popSound();
        hearth.embers = Math.min(1, hearth.embers + 0.1);
        settle(true);
        dirty = true;
      }

      function updateHearth(dt) {
        for (let i = 0; i < 3; i++) {
          const lg = logs[i];
          if (!lg) continue;
          if (lg.mv < 1) {
            lg.mv = Math.min(1, lg.mv + dt / lg.dur);
            if (lg.mv >= 1) landed(i, lg);
            continue;
          }
          lg.lit = Math.min(1, lg.lit + dt * (0.1 + 0.5 * Math.max(lvl, hearth.embers * 0.5)));
          lg.burn += (dt / LOG_LIFE) * (1 + 0.5 * flare);
          if (lg.burn >= 1) {
            logs[i] = null;
            collapse(i);
          }
        }
        lvl += (fireTarget() - lvl) * (1 - Math.exp(-dt / 2.5));
        hearth.embers = lvl > 0.2 ? Math.min(1, hearth.embers + dt / 40) : Math.max(0.15, hearth.embers - dt / 900);
      }

      /** A log on the fire: bark, then char creeping over it, with its glowing cracks. */
      function drawLogAt(i, lg, hotA) {
        const S = slotOf(i);
        const A = L.logs[lg.k];
        let x = S.x;
        let y = S.y;
        let a = S.a;
        if (lg.mv < 1) {
          const k = ease(lg.mv);
          x = lg.from.x + (S.x - lg.from.x) * k;
          y = lg.from.y + (S.y - lg.from.y) * k - Math.sin(Math.PI * k) * lg.arc;
          a = lg.from.a + (S.a - lg.from.a) * k;
        }
        const c = Math.cos(a);
        const sn = Math.sin(a);
        const fade = 1 - smooth(0.9, 1, lg.burn);
        const ch = smooth(0.25, 0.9, lg.burn);
        g.setTransform(dpr * c, dpr * sn, -dpr * sn, dpr * c, dpr * x, dpr * y);
        g.globalAlpha = fade;
        g.drawImage(A.body, -A.cw / 2, -A.ch / 2, A.cw, A.ch);
        if (ch > 0.01) {
          g.globalAlpha = fade * ch;
          g.drawImage(L.chars[lg.k], -A.cw / 2, -A.ch / 2, A.cw, A.ch);
        }
        g.globalAlpha = fade * hotA * (0.2 + 0.8 * lg.lit) * (0.55 + 0.45 * ch);
        g.drawImage(A.cracks, -A.cw / 2, -A.ch / 2, A.cw, A.ch);
        g.globalAlpha = 1;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      /** A log in the hand, or flying back to the basket. */
      let drag = null;
      const toss = { on: false, x: 0, y: 0, k: 0 };
      function drawHeldLog(x, y) {
        const A = L.logs[0];
        const k = 0.7;
        g.setTransform(dpr * k * Math.cos(-0.35), dpr * k * Math.sin(-0.35), -dpr * k * Math.sin(-0.35), dpr * k * Math.cos(-0.35), dpr * x, dpr * y);
        g.drawImage(A.body, -A.cw / 2, -A.ch / 2, A.cw, A.ch);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      // ----------------------------------------------------- the kesten --

      const pan = { at: 'rest', mv: 1, from: null, nuts: [], done: false, steam: 0, eating: -1 };
      function freshNuts() {
        const P = [[-30, -3], [-14, -5], [2, -6], [18, -5], [32, -3], [-22, 2], [-4, 3], [14, 2]];
        pan.nuts = P.map(([x, y]) => ({ x, y, r: 0, pop: 0.55 + Math.random() * 0.3, open: false, jump: 0, speed: 0.85 + Math.random() * 0.3, a: (Math.random() - 0.5) * 0.9, gone: false }));
        pan.done = false;
        pan.eating = -1;
      }
      freshNuts();

      function placeOf(obj, rest, fire, arc) {
        const A = obj.at === 'fire' ? fire : rest;
        if (obj.mv >= 1) return A;
        const B = obj.from;
        const k = ease(obj.mv);
        return { x: B.x + (A.x - B.x) * k, y: B.y + (A.y - B.y) * k - Math.sin(Math.PI * k) * arc * L.s, a: (B.a || 0) + ((A.a || 0) - (B.a || 0)) * k, k: obj.at === 'fire' ? k : 1 - k };
      }
      const panPos = () => placeOf(pan, L.panRest, L.panFire, 40);

      function movePan(to) {
        pan.from = panPos();
        pan.at = to;
        pan.mv = 0;
      }

      function tapPan() {
        if (pan.mv < 1 || pan.eating >= 0) return;
        if (pan.at === 'fire') movePan('rest');
        else if (pan.done) {
          pan.eating = 0;
          pan.steam = 0;
        } else movePan('fire');
      }

      function panArrived() {
        if (pan.at !== 'rest') return;
        const nuts = pan.nuts.filter((n) => !n.gone);
        const burnt = nuts.filter((n) => n.r >= 1.45).length;
        const open = nuts.filter((n) => n.open && n.r < 1.45).length;
        if (burnt >= 3) {
          banner('A bit too long', 'Burnt kesten go to the birds. Fresh ones are in the pan.');
          freshNuts();
        } else if (open >= 6) {
          pan.done = true;
          pan.steam = 25;
          hearth.batches++;
          dirty = true;
          banner('Kesten, roasted just right', `Batch ${hearth.batches}. Tap the pan to eat them.`);
          readyChime();
        }
      }

      function updatePan(dt) {
        if (pan.mv < 1) {
          pan.mv = Math.min(1, pan.mv + dt / 0.6);
          if (pan.mv >= 1) panArrived();
        }
        const heat = 0.15 + 0.85 * lvl;
        const onFire = pan.at === 'fire' && pan.mv >= 1;
        const P = panPos();
        let maxR = 0;
        for (const n of pan.nuts) {
          n.jump = Math.max(0, n.jump - dt * 2.6);
          if (n.gone) continue;
          if (onFire) n.r += (dt * heat * n.speed) / 40;
          if (!n.open && n.r >= n.pop) {
            n.open = true;
            n.jump = 1;
            nutPop();
          }
          if (n.r > maxR) maxR = n.r;
        }
        if (onFire && maxR > 1.2 && Math.random() < dt * 5 * (maxR - 1.1)) puff(P.x + rnd(-30, 30) * L.s, P.y - 6 * L.s, 1);
        if (pan.done && pan.at === 'rest' && pan.mv >= 1 && pan.steam > 0) {
          pan.steam -= dt;
          if (Math.random() < dt * 1.4) puff(P.x + rnd(-25, 25) * L.s, P.y - 6 * L.s, 0);
        }
        if (pan.eating >= 0) {
          pan.eating += dt;
          pan.nuts.forEach((n, i) => {
            if (!n.gone && pan.eating > 0.2 + i * 0.22) {
              n.gone = true;
              crunch();
            }
          });
          if (pan.eating > 0.6 + pan.nuts.length * 0.22) freshNuts();
        }
      }

      const NUT_RAW = '#7b3a22';
      const NUT_DONE = '#55291a';
      const NUT_BURNT = '#221714';

      function drawPan(P, dim) {
        const s = L.s;
        const A = L.pan;
        // the handle swings from lying flat to reaching out of the fire
        const ha = Math.PI - 0.45 * P.k;
        const hx = P.x - 48 * s;
        const hy = P.y + 2 * s;
        const ex = hx + Math.cos(ha) * 64 * s;
        const ey = hy + Math.sin(ha) * 64 * s;
        g.lineCap = 'round';
        g.strokeStyle = '#2e2825';
        g.lineWidth = 4 * s;
        g.beginPath();
        g.moveTo(hx, hy);
        g.lineTo(ex, ey);
        g.stroke();
        g.strokeStyle = '#7b4a28';
        g.lineWidth = 9 * s;
        g.beginPath();
        g.moveTo(ex, ey);
        g.lineTo(ex + Math.cos(ha) * 34 * s, ey + Math.sin(ha) * 34 * s);
        g.stroke();
        g.strokeStyle = '#9a643c';
        g.lineWidth = 2.5 * s;
        g.beginPath();
        g.moveTo(ex + 3 * s * Math.cos(ha), ey - 2.5 * s + 3 * s * Math.sin(ha));
        g.lineTo(ex + Math.cos(ha) * 31 * s, ey - 2.5 * s + Math.sin(ha) * 31 * s);
        g.stroke();
        g.drawImage(A.back, P.x - A.ax, P.y - A.ay, A.w, A.h);
        if (dim > 0.01) {
          g.globalAlpha = dim;
          g.drawImage(A.backShade, P.x - A.ax, P.y - A.ay, A.w, A.h);
          g.globalAlpha = 1;
        }
        for (const n of pan.nuts) {
          if (n.gone) continue;
          const x = P.x + n.x * s;
          const y = P.y + n.y * s - Math.sin(Math.PI * (1 - n.jump)) * (n.jump > 0 ? 10 * s : 0);
          const shell = n.r < 1 ? mixHex(NUT_RAW, NUT_DONE, n.r) : mixHex(NUT_DONE, NUT_BURNT, smooth(1.05, 1.5, n.r));
          g.fillStyle = shell;
          g.beginPath();
          g.ellipse(x, y, 8.5 * s, 6.6 * s, n.a, 0, TAU);
          g.fill();
          g.fillStyle = 'rgba(255, 236, 214, 0.2)';
          g.beginPath();
          g.ellipse(x - 2.5 * s, y - 2.4 * s, 3.4 * s, 1.8 * s, n.a - 0.4, 0, TAU);
          g.fill();
          const ca = n.a + 0.8;
          const cl = (n.open ? 4 : 2.6) * s;
          g.strokeStyle = n.open ? (n.r < 1.45 ? mixHex('#ecd6a0', '#dca752', clamp(n.r, 0, 1)) : '#5c3b22') : '#d9c08a';
          g.lineWidth = (n.open ? 3 : 1) * s;
          g.beginPath();
          g.moveTo(x - Math.cos(ca) * cl, y - 1.5 * s - Math.sin(ca) * cl);
          g.lineTo(x + Math.cos(ca) * cl, y - 1.5 * s + Math.sin(ca) * cl);
          g.moveTo(x - Math.cos(ca + 1.57) * cl, y - 1.5 * s - Math.sin(ca + 1.57) * cl);
          g.lineTo(x + Math.cos(ca + 1.57) * cl, y - 1.5 * s + Math.sin(ca + 1.57) * cl);
          g.stroke();
        }
        if (dim > 0.01) {
          g.globalAlpha = dim;
          g.fillStyle = '#0c0705';
          g.beginPath();
          for (const n of pan.nuts) {
            if (n.gone) continue;
            g.moveTo(P.x + n.x * s + 9 * s, P.y + n.y * s);
            g.ellipse(P.x + n.x * s, P.y + n.y * s, 9 * s, 7 * s, n.a, 0, TAU);
          }
          g.fill();
          g.globalAlpha = 1;
        }
        g.drawImage(A.front, P.x - A.ax, P.y - A.ay, A.w, A.h);
        if (dim > 0.01) {
          g.globalAlpha = dim;
          g.drawImage(A.frontShade, P.x - A.ax, P.y - A.ay, A.w, A.h);
          g.globalAlpha = 1;
        }
      }

      // ----------------------------------------------- the džezva, a cup --

      const dz = { at: 'rest', mv: 1, from: null, h: 0, over: false, rang: false, bub: 0 };
      const cup = { full: 0, steam: 0 };
      const dzPos = () => placeOf(dz, L.dzRest, L.dzFire, 36);

      function tapDz() {
        if (dz.mv < 1) return;
        dz.from = dzPos();
        dz.at = dz.at === 'fire' ? 'rest' : 'fire';
        dz.mv = 0;
      }

      function dzArrived() {
        if (dz.at !== 'rest') return;
        if (dz.over) {
          banner('It boiled over', 'Fresh water and coffee are in. Take it off when the foam rises.');
          dz.over = false;
          dz.h = 0;
          dz.rang = false;
        } else if (dz.h >= 0.95) {
          cup.full = 1;
          cup.steam = 40;
          hearth.cups++;
          dirty = true;
          dz.h = 0;
          dz.rang = false;
          banner('Coffee is poured', `Fildžan number ${hearth.cups}. Prijatno!`);
          clink();
        }
      }

      function updateDz(dt) {
        if (dz.mv < 1) {
          dz.mv = Math.min(1, dz.mv + dt / 0.55);
          if (dz.mv >= 1) dzArrived();
        }
        const onFire = dz.at === 'fire' && dz.mv >= 1;
        const P = dzPos();
        const D = L.dzezva;
        if (onFire && !dz.over) {
          dz.h += (dt * (0.15 + 0.85 * lvl)) / 28;
          if (dz.h >= 1 && !dz.rang) {
            dz.rang = true;
            readyChime();
          }
          if (dz.h >= 1.4) {
            dz.over = true;
            hiss();
            for (let k = 0; k < 5; k++) puff(P.x + rnd(-14, 14) * L.s, P.y + D.my, 0);
          }
          if (dz.h > 0.55) {
            dz.bub -= dt;
            if (dz.bub <= 0) {
              dz.bub = rnd(0.12, 0.45) / dz.h;
              bubble();
            }
          }
        } else if (!onFire) dz.h = Math.max(0, dz.h - dt / 150);
        if (onFire && dz.h > 0.6 && Math.random() < dt * 2 * dz.h) puff(P.x - 8 * L.s, P.y + D.my - 4 * L.s, 0);
        if (cup.steam > 0) {
          cup.steam -= dt;
          if (cup.full && Math.random() < dt * 1.2) puff(L.trayAt.x + L.tray.cx + rnd(-4, 4) * L.s, L.trayAt.y + L.tray.cy - 3 * L.s, 0);
        }
      }

      function drawDz(P, dim) {
        const s = L.s;
        const D = L.dzezva;
        g.drawImage(D.c, P.x - D.ax, P.y - D.ay, D.w, D.h);
        if (dim > 0.01) {
          g.globalAlpha = dim;
          g.drawImage(D.shade, P.x - D.ax, P.y - D.ay, D.w, D.h);
          g.globalAlpha = 1;
        }
        const mx = P.x + D.mx;
        const my = P.y + D.my;
        if (dz.over) {
          // foam ran down the side
          g.fillStyle = '#b8906a';
          g.beginPath();
          g.moveTo(mx - 16 * s, my);
          g.quadraticCurveTo(mx - 26 * s, my + 14 * s, mx - 22 * s, my + 30 * s);
          g.quadraticCurveTo(mx - 19 * s, my + 36 * s, mx - 16 * s, my + 30 * s);
          g.quadraticCurveTo(mx - 14 * s, my + 12 * s, mx - 6 * s, my);
          g.closePath();
          g.fill();
        }
        const f = dz.over ? 1 : smooth(0.45, 1.05, dz.h);
        if (f <= 0) return;
        const rise = Math.max(0, (f - 0.55) / 0.45) * 8 * s;
        g.fillStyle = '#c69c6d';
        g.beginPath();
        g.ellipse(mx, my, 14.5 * s, 3 * s, 0, 0, TAU);
        g.fill();
        if (rise > 0.3) {
          g.beginPath();
          g.ellipse(mx, my, 14.5 * s, rise + 3 * s, 0, Math.PI, TAU);
          g.fill();
        }
        g.fillStyle = '#a67a4e';
        for (let k = 0; k < 5; k++) {
          g.beginPath();
          g.arc(mx + (k - 2) * 5 * s, my - rise * 0.5 - (k % 2) * 2 * s, 1.3 * s, 0, TAU);
          g.fill();
        }
      }

      function tapCup() {
        if (!cup.full) return false;
        cup.full = 0;
        cup.steam = 0;
        clink();
        return true;
      }

      function drawTray(dim) {
        const T = L.tray;
        g.drawImage(T.c, L.trayAt.x - T.ax, L.trayAt.y - T.ay, T.w, T.h);
        if (dim > 0.01) {
          g.globalAlpha = dim;
          g.drawImage(T.shade, L.trayAt.x - T.ax, L.trayAt.y - T.ay, T.w, T.h);
          g.globalAlpha = 1;
        }
        if (!cup.full) return;
        const s = L.s;
        const x = L.trayAt.x + T.cx;
        const y = L.trayAt.y + T.cy + 6 * s;
        g.fillStyle = '#3a2416';
        g.beginPath();
        g.ellipse(x, y, 10.5 * s, 2.4 * s, 0, 0, TAU);
        g.fill();
        g.fillStyle = '#a87c52';
        g.beginPath();
        g.ellipse(x - 1 * s, y, 6 * s, 1.3 * s, 0, 0, TAU);
        g.fill();
      }

      // ----------------------------------------------- steam and smoke --

      const puffs = [];
      for (let i = 0; i < MAX_PUFFS; i++) puffs.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, r: 0, age: 0, life: 1, kind: 0 });
      function puff(x, y, kind) {
        for (const p of puffs) {
          if (p.on) continue;
          p.on = true;
          p.x = x;
          p.y = y;
          p.vx = rnd(-6, 6) * L.s;
          p.vy = -rnd(16, 30) * L.s;
          p.r = rnd(3, 5) * L.s;
          p.age = 0;
          p.life = rnd(1.2, 2.2);
          p.kind = kind;
          return;
        }
      }
      function drawPuffs(dt) {
        for (const p of puffs) {
          if (!p.on) continue;
          p.age += dt;
          if (p.age >= p.life) {
            p.on = false;
            continue;
          }
          p.x += p.vx * dt + Math.sin(t * 2 + p.y * 0.05) * 6 * L.s * dt;
          p.y += p.vy * dt;
          p.r += 4 * L.s * dt;
          const k = p.age / p.life;
          g.globalAlpha = (p.kind ? 0.5 : 0.34) * (1 - k);
          g.fillStyle = p.kind ? '#5e5752' : '#efe7dc';
          g.beginPath();
          g.arc(p.x, p.y, p.r, 0, TAU);
          g.fill();
        }
        g.globalAlpha = 1;
      }

      // ---------------------------------------------------------- the cat --
      // A ginger tabby on the hearth. A big fire draws it close, where it
      // sprawls out; when the fire dies down it curls up further off. Tap it
      // and it purrs. Now and then it gets up for a long stretch.

      const cat = { x: 0, dir: 1, mode: 'lie', spot: 'far', k: 1, dur: 1, from: {}, to: 'curl', p: {}, phase: 0, purr: 0, wake: 0, yawn: 0, yawned: false, calm: 12, nextStretch: 40 + Math.random() * 50, hold: 0 };

      const lyingPose = () => (cat.spot === 'near' ? 'sprawl' : 'curl');
      function setPose(name, dur) {
        for (const key of POSE_KEYS) cat.from[key] = cat.p[key];
        cat.to = name;
        cat.k = 0;
        cat.dur = dur;
      }
      function placeCat() {
        cat.spot = lvl > 0.45 ? 'near' : 'far';
        cat.x = cat.spot === 'near' ? L.catNear : L.catFar;
        cat.mode = 'lie';
        cat.dir = 1;
        const P = POSES[lyingPose()];
        for (const key of POSE_KEYS) cat.p[key] = P[key];
        cat.to = lyingPose();
        cat.k = 1;
      }

      function updateCat(dt) {
        if (cat.k < 1) {
          cat.k = Math.min(1, cat.k + dt / cat.dur);
          const e = ease(cat.k);
          const P = POSES[cat.to];
          for (const key of POSE_KEYS) cat.p[key] = cat.from[key] + (P[key] - cat.from[key]) * e;
        }
        cat.purr = Math.max(0, cat.purr - dt);
        cat.wake = Math.max(0, cat.wake - dt);
        cat.yawn = Math.max(0, cat.yawn - dt);
        if (cat.mode === 'lie') {
          const want = lvl > 0.55 ? 'near' : lvl < 0.3 ? 'far' : cat.spot;
          cat.calm -= dt;
          if (cat.k < 1 || cat.purr > 0) return;
          if (want !== cat.spot && cat.calm <= 0) {
            cat.spot = want;
            cat.mode = 'rise';
            setPose('stand', 0.7);
          } else if ((cat.nextStretch -= dt) <= 0) {
            cat.nextStretch = 80 + Math.random() * 90;
            cat.mode = 'stretch';
            cat.hold = 2.4;
            setPose('stretch', 0.9);
          }
        } else if (cat.mode === 'rise') {
          if (cat.k >= 1) cat.mode = 'walk';
        } else if (cat.mode === 'walk') {
          const dx = (cat.spot === 'near' ? L.catNear : L.catFar) - cat.x;
          const v = 46 * L.s;
          cat.dir = dx >= 0 ? 1 : -1;
          cat.phase += dt * 8;
          if (Math.abs(dx) <= v * dt) {
            cat.x += dx;
            cat.mode = 'settle';
            setPose(lyingPose(), 1);
            cat.calm = 30;
          } else cat.x += cat.dir * v * dt;
        } else if (cat.mode === 'settle') {
          if (cat.k >= 1) cat.mode = 'lie';
        } else if (cat.mode === 'stretch' && cat.k >= 1) {
          cat.hold -= dt;
          if (!cat.yawned && cat.hold < 1.9) {
            cat.yawn = 1.2;
            cat.yawned = true;
          }
          if (cat.hold <= 0) {
            cat.yawned = false;
            cat.mode = 'settle';
            setPose(lyingPose(), 0.9);
          }
        }
      }

      function tapCat() {
        cat.purr = 3.6;
        cat.wake = 0.9;
        purr(3.6);
      }

      function catBox() {
        const s = L.s;
        const half = (cat.p.len / 2 + 26) * s;
        return { x0: cat.x - half, x1: cat.x + half, y0: L.floorY - 74 * s, y1: L.floorY + 6 * s };
      }

      const xsT = new Float32Array(10);
      const ysT = new Float32Array(10);

      function drawCat() {
        const s = L.s;
        const p = cat.p;
        const len = p.len * s;
        const ht = p.ht * s * (1 + 0.035 * Math.sin(t * 1.7) * (1 - p.lift));
        const legH = 22 * s * p.lift;
        const by = -legH - ht / 2;
        const walking = cat.mode === 'walk' ? 1 : 0;
        g.setTransform(dpr * cat.dir, 0, 0, dpr, dpr * cat.x, dpr * L.floorY);
        g.lineCap = 'round';
        g.lineJoin = 'round';
        // the tail: a curve from the back of the body
        let tx = -len * 0.44;
        let ty = by + ht * 0.15;
        const step = (p.tl * s) / 8;
        xsT[0] = tx;
        ysT[0] = ty;
        const wag = 0.18 * Math.sin(t * (cat.mode === 'walk' ? 3 : 0.9)) + (cat.purr > 0 ? 0.25 * Math.sin(t * 5) : 0);
        for (let k = 1; k <= 8; k++) {
          const a = p.t0 + (p.tc + wag) * (k / 8);
          tx += Math.cos(a) * step;
          ty = Math.min(-3 * s, ty + Math.sin(a) * step);
          xsT[k] = tx;
          ysT[k] = ty;
        }
        const tailFront = p.tc < -1.5;
        const drawTail = () => {
          g.strokeStyle = FUR;
          g.lineWidth = 8 * s;
          g.beginPath();
          g.moveTo(xsT[0], ysT[0]);
          for (let k = 1; k <= 8; k++) g.lineTo(xsT[k], ysT[k]);
          g.stroke();
          g.strokeStyle = FUR_DARK;
          g.beginPath();
          g.moveTo(xsT[6], ysT[6]);
          g.lineTo(xsT[7], ysT[7]);
          g.lineTo(xsT[8], ysT[8]);
          g.stroke();
        };
        if (!tailFront) drawTail();
        // legs
        const fx = len * 0.28;
        const bx = -len * 0.3;
        const legTop = by + ht * 0.2;
        const leg = (x, ph, col) => {
          const sw = Math.sin(cat.phase + ph) * 7 * s * walking;
          const up = Math.max(0, Math.cos(cat.phase + ph)) * 4 * s * walking;
          g.strokeStyle = col;
          g.lineWidth = 7 * s;
          g.beginPath();
          g.moveTo(x, legTop);
          g.lineTo(x + sw, -3.5 * s - up);
          g.stroke();
        };
        if (p.lift > 0.05) {
          leg(fx + 5 * s, Math.PI, FUR_DARK);
          leg(bx + 5 * s, 0, FUR_DARK);
        }
        // the body
        g.fillStyle = FUR;
        g.beginPath();
        g.ellipse(0, by, len / 2, ht / 2, p.tilt, 0, TAU);
        g.fill();
        g.save();
        g.clip();
        g.fillStyle = FUR_LIGHT;
        g.beginPath();
        g.ellipse(len * 0.24, by + ht * 0.3, len * 0.22, ht * 0.32, p.tilt, 0, TAU);
        g.fill();
        g.strokeStyle = FUR_DARK;
        g.lineWidth = 4.5 * s;
        g.beginPath();
        for (let i = 0; i < 4; i++) {
          const x = -len * 0.34 + i * len * 0.15;
          g.moveTo(x, by - ht * 0.55);
          g.lineTo(x + 4 * s, by - ht * 0.1);
        }
        g.stroke();
        g.restore();
        if (p.lift > 0.05) {
          leg(fx, 0, FUR);
          leg(bx, Math.PI, FUR);
        }
        if (tailFront) drawTail();
        // front paws, stretched out on the stone
        if (p.paws > 0.05) {
          g.fillStyle = FUR;
          g.beginPath();
          g.ellipse(len * 0.42 + p.paws * 9 * s, -4 * s, 9 * s, 4.5 * s, 0, 0, TAU);
          g.fill();
          g.fillStyle = FUR_LIGHT;
          g.beginPath();
          g.ellipse(len * 0.42 + p.paws * 9 * s + 5 * s, -3.5 * s, 4 * s, 3 * s, 0, 0, TAU);
          g.fill();
        }
        // the head
        const lift = Math.min(1, cat.purr) * 5 * s;
        const hx = len / 2 - 4 * s + p.hx * s;
        const hy = by - ht * 0.3 + p.hy * s - lift;
        g.fillStyle = FUR;
        g.beginPath();
        g.moveTo(hx - 13 * s, hy - 6 * s);
        g.lineTo(hx - 9 * s, hy - 25 * s);
        g.lineTo(hx - 1 * s, hy - 13 * s);
        g.moveTo(hx + 1 * s, hy - 14 * s);
        g.lineTo(hx + 11 * s, hy - 24 * s);
        g.lineTo(hx + 14 * s, hy - 6 * s);
        g.fill();
        g.beginPath();
        g.arc(hx, hy, 16 * s, 0, TAU);
        g.fill();
        g.fillStyle = '#e9a58a';
        g.beginPath();
        g.moveTo(hx - 9 * s, hy - 11 * s);
        g.lineTo(hx - 8.5 * s, hy - 20 * s);
        g.lineTo(hx - 4 * s, hy - 13 * s);
        g.moveTo(hx + 4 * s, hy - 14 * s);
        g.lineTo(hx + 10 * s, hy - 19.5 * s);
        g.lineTo(hx + 11 * s, hy - 10 * s);
        g.fill();
        g.fillStyle = FUR_DARK;
        g.fillRect(hx - 4 * s, hy - 15 * s, 2.5 * s, 6 * s);
        g.fillRect(hx + 1 * s, hy - 15.5 * s, 2.5 * s, 6 * s);
        g.fillStyle = FUR_LIGHT;
        g.beginPath();
        g.ellipse(hx + 8 * s, hy + 5 * s, 8.5 * s, 6 * s, 0, 0, TAU);
        g.fill();
        if (cat.yawn > 0) {
          g.fillStyle = '#9a3d42';
          g.beginPath();
          g.ellipse(hx + 11 * s, hy + 8 * s, 4 * s, 4 * s * Math.sin(Math.PI * Math.min(1, cat.yawn / 1.2)), 0, 0, TAU);
          g.fill();
        }
        g.fillStyle = '#d77f7f';
        g.beginPath();
        g.moveTo(hx + 13 * s, hy - 0.5 * s);
        g.lineTo(hx + 17.5 * s, hy - 0.5 * s);
        g.lineTo(hx + 15.5 * s, hy + 2.5 * s);
        g.fill();
        // the eye: open when it is up and about, a happy arc when it purrs
        const awake = cat.wake > 0 || cat.mode === 'walk' || cat.mode === 'rise';
        const ex = hx + 6 * s;
        const ey = hy - 3 * s;
        if (awake && cat.purr <= 0.5) {
          g.fillStyle = '#a3c65a';
          g.beginPath();
          g.ellipse(ex, ey, 3.3 * s, 3.9 * s, 0, 0, TAU);
          g.fill();
          g.fillStyle = '#2a2418';
          g.fillRect(ex - 0.7 * s, ey - 3.2 * s, 1.4 * s, 6.4 * s);
        } else {
          g.strokeStyle = '#3a2a20';
          g.lineWidth = 1.6 * s;
          g.beginPath();
          if (cat.purr > 0) g.arc(ex, ey + 2.5 * s, 3.6 * s, Math.PI + 0.35, TAU - 0.35);
          else g.arc(ex, ey - 1.5 * s, 3.6 * s, 0.35, Math.PI - 0.35);
          g.stroke();
        }
        g.strokeStyle = '#f6ead6';
        g.lineWidth = s;
        g.beginPath();
        g.moveTo(hx + 13 * s, hy + 5 * s);
        g.lineTo(hx + 28 * s, hy + 2 * s);
        g.moveTo(hx + 13 * s, hy + 7 * s);
        g.lineTo(hx + 28 * s, hy + 9 * s);
        g.stroke();
        if (cat.purr > 0) {
          // a purr, drawn as two small ripples by its throat
          g.globalAlpha = Math.min(1, cat.purr) * (0.55 + 0.35 * Math.sin(t * 14));
          g.strokeStyle = '#f6ead6';
          g.lineWidth = 1.6 * s;
          g.beginPath();
          g.arc(hx + 18 * s, hy + 14 * s, 5 * s, -0.7, 0.7);
          g.moveTo(hx + 18 * s + Math.cos(-0.7) * 9 * s, hy + 14 * s + Math.sin(-0.7) * 9 * s);
          g.arc(hx + 18 * s, hy + 14 * s, 9 * s, -0.7, 0.7);
          g.stroke();
          g.globalAlpha = 1;
        }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      // ------------------------------------------------------ the window --

      const SNOW = 28;
      const RAIN = 34;
      const wx = new Float32Array(Math.max(SNOW, RAIN));
      const wy = new Float32Array(Math.max(SNOW, RAIN));
      for (let i = 0; i < wx.length; i++) {
        wx[i] = Math.random();
        wy[i] = Math.random();
      }
      let skyAt = -99;

      /** The view out of the window: sky by the real time of day, hills, a village and its mosque. */
      function paintSky() {
        const light = daylight(hourNow());
        const weather = weatherNow();
        const month = new Date().getMonth();
        const winter = month === 11 || month <= 1 || weather === 'snow';
        L.weather = weather;
        L.skyLight = light;
        const key = `${Math.round(light * 16)}|${weather}|${winter}`;
        if (key === L.skyKey) return;
        L.skyKey = key;
        const s = L.s;
        const G2 = L.glass;
        const w = G2.x1 - G2.x0;
        const h = G2.y1 - G2.top;
        if (!L.sky) L.sky = canvas(w * dpr, h * dpr);
        const q = L.sky.getContext('2d');
        q.setTransform(1, 0, 0, 1, 0, 0);
        q.clearRect(0, 0, L.sky.width, L.sky.height);
        q.save();
        // only the arch of the glass
        q.setTransform(dpr, 0, 0, dpr, -dpr * G2.x0, -dpr * G2.top);
        q.clip(G2.path);
        q.setTransform(dpr, 0, 0, dpr, 0, 0);
        const over = weather !== 'clear';
        const NIGHT = over ? ['#141a26', '#192030', '#1e2638', '#232c40'] : ['#0d1530', '#121c3c', '#182446', '#1e2c52'];
        const TWI = over ? ['#3a4152', '#585a68', '#76707a', '#8d8188'] : ['#27325e', '#5a4c7a', '#b0607a', '#e8925c'];
        const DAY = over ? ['#9aa6b2', '#a8b3be', '#b6c0c9', '#c4ccd3'] : ['#6fa9d8', '#86b8e0', '#9ec8e8', '#b8d8ef'];
        const band = (i) => (light < 0.5 ? mixHex(NIGHT[i], TWI[i], light * 2) : mixHex(TWI[i], DAY[i], (light - 0.5) * 2));
        const horizon = h * 0.68;
        for (let i = 0; i < 4; i++) {
          q.fillStyle = band(i);
          q.fillRect(0, (horizon * i) / 4, w, horizon / 4 + 1);
        }
        q.fillRect(0, horizon, w, h - horizon);
        const r = rng(77);
        if (!over && light < 0.3) {
          q.fillStyle = '#e8ecf6';
          for (let i = 0; i < 16; i++) {
            const sz = (r() < 0.3 ? 2 : 1.3) * s;
            q.fillRect(r() * w, r() * horizon * 0.85, sz, sz);
          }
          const mx = w * 0.3;
          const my = h * 0.2;
          const mr = 10 * s;
          q.fillStyle = '#f1ead2';
          q.beginPath();
          q.arc(mx, my, mr, 0, TAU);
          q.fill();
          q.fillStyle = band(0);
          q.beginPath();
          q.arc(mx + mr * 0.45, my - mr * 0.2, mr * 0.86, 0, TAU);
          q.fill();
        } else if (!over && light > 0.55) {
          const cloud = (x, y, k) => {
            q.fillStyle = '#f5f8fb';
            for (const [dx, dy, rr] of [[-10, 2, 7], [0, -2, 9], [11, 1, 7], [4, 4, 7]]) {
              q.beginPath();
              q.arc(x + dx * k * s, y + dy * k * s, rr * k * s, 0, TAU);
              q.fill();
            }
            q.fillStyle = '#dce6ee';
            q.fillRect(x - 17 * k * s, y + 4 * k * s, 34 * k * s, 4 * k * s);
          };
          cloud(w * 0.28, h * 0.2, 1);
          cloud(w * 0.74, h * 0.36, 0.75);
        } else if (over) {
          q.fillStyle = light < 0.5 ? mixHex('#10151f', '#4a4f5c', light * 2) : mixHex('#4a4f5c', '#8b96a2', (light - 0.5) * 2);
          for (const [x, y, rr] of [[0.1, 0.12, 16], [0.35, 0.08, 18], [0.62, 0.13, 15], [0.9, 0.09, 17]]) {
            q.beginPath();
            q.arc(w * x, h * y, rr * s, 0, TAU);
            q.fill();
          }
          q.fillRect(0, 0, w, h * 0.1);
        }
        // hills, white in winter
        const far = winter ? mixHex('#4a5670', '#dfe7ee', light) : mixHex('#1a2236', '#6d8fa0', light);
        const near = winter ? mixHex('#3c465c', '#f2f5f8', light) : mixHex('#141b2b', '#4f7a5a', light);
        q.fillStyle = far;
        q.beginPath();
        q.moveTo(0, h);
        for (let x = 0; x <= w; x += 4 * s) q.lineTo(x, horizon - 6 * s - 8 * s * Math.sin(x / (w * 0.3) + 1) - 4 * s * Math.sin(x / (w * 0.11)));
        q.lineTo(w, h);
        q.fill();
        const hill = (x) => horizon + 14 * s - 9 * s * Math.sin(x / (w * 0.42) + 0.4);
        q.fillStyle = near;
        q.beginPath();
        q.moveTo(0, h);
        for (let x = 0; x <= w; x += 4 * s) q.lineTo(x, hill(x));
        q.lineTo(w, h);
        q.fill();
        // the village: little houses, a mosque and its minaret
        const wall = mixHex('#2a3142', '#e4dccd', light);
        const roof = mixHex('#2b2630', '#8f3f2c', light);
        const lead = mixHex('#2e3542', '#8fa3b5', light);
        const lit = light < 0.35;
        const snowCap = mixHex('#8a93a8', '#f6f8fa', light);
        const house = (x, k) => {
          const y = hill(x) + 2 * s;
          const hw = 9 * k * s;
          const hh = 9 * k * s;
          q.fillStyle = wall;
          q.fillRect(x - hw, y - hh, hw * 2, hh + 3 * s);
          q.fillStyle = winter ? snowCap : roof;
          q.beginPath();
          q.moveTo(x - hw - 2 * s, y - hh);
          q.lineTo(x, y - hh - 7 * k * s);
          q.lineTo(x + hw + 2 * s, y - hh);
          q.closePath();
          q.fill();
          q.fillStyle = lit ? '#f0c062' : mixHex('#20242e', '#5d6b78', light);
          q.fillRect(x - 4 * s, y - hh + 3 * s, 3 * s, 3 * s);
          q.fillRect(x + 2 * s, y - hh + 3 * s, 3 * s, 3 * s);
        };
        house(w * 0.12, 1);
        house(w * 0.68, 0.9);
        house(w * 0.88, 1.1);
        const mx = w * 0.4;
        const my = hill(mx) + 2 * s;
        q.fillStyle = wall;
        q.fillRect(mx - 13 * s, my - 11 * s, 26 * s, 14 * s);
        q.fillStyle = winter ? snowCap : lead;
        q.beginPath();
        q.arc(mx, my - 11 * s, 9 * s, Math.PI, TAU);
        q.fill();
        const nx = mx + 19 * s;
        q.fillStyle = wall;
        q.fillRect(nx - 2.5 * s, my - 46 * s, 5 * s, 49 * s);
        q.fillRect(nx - 4.5 * s, my - 34 * s, 9 * s, 2.5 * s);
        q.fillStyle = winter ? snowCap : lead;
        q.beginPath();
        q.moveTo(nx - 3.5 * s, my - 46 * s);
        q.lineTo(nx, my - 60 * s);
        q.lineTo(nx + 3.5 * s, my - 46 * s);
        q.closePath();
        q.fill();
        q.fillStyle = lit ? '#f0c062' : wall;
        q.fillRect(mx - 9 * s, my - 6 * s, 3 * s, 4 * s);
        q.fillRect(mx + 6 * s, my - 6 * s, 3 * s, 4 * s);
        q.restore();
      }

      function drawWindow(dt) {
        if (t - skyAt > 10) {
          skyAt = t;
          paintSky();
        }
        const s = L.s;
        const G2 = L.glass;
        const w = G2.x1 - G2.x0;
        const h = G2.y1 - G2.top;
        g.drawImage(L.sky, G2.x0, G2.top, w, h);
        if (L.weather !== 'clear') {
          g.save();
          g.clip(G2.path);
          if (L.weather === 'snow') {
            g.fillStyle = L.skyLight < 0.4 ? '#c9d3e6' : '#f6f8fb';
            for (let i = 0; i < SNOW; i++) {
              wy[i] += (dt * (0.08 + (i % 3) * 0.03)) / (h / (100 * s));
              wx[i] += Math.sin(t * 0.8 + i) * 0.04 * dt;
              if (wy[i] > 1) {
                wy[i] -= 1;
                wx[i] = Math.random();
              }
              const sz = (i % 3 === 0 ? 3 : 2) * s;
              g.fillRect(G2.x0 + (((wx[i] % 1) + 1) % 1) * w, G2.top + wy[i] * h, sz, sz);
            }
          } else {
            g.strokeStyle = 'rgba(196, 210, 228, 0.7)';
            g.lineWidth = 1.2 * s;
            g.beginPath();
            for (let i = 0; i < RAIN; i++) {
              wy[i] += (dt * 2.6) / (h / (100 * s));
              if (wy[i] > 1) {
                wy[i] -= 1;
                wx[i] = Math.random();
              }
              const x = G2.x0 + wx[i] * w;
              const y = G2.top + wy[i] * h;
              g.moveTo(x, y);
              g.lineTo(x - 2 * s, y + 9 * s);
            }
            g.stroke();
          }
          g.restore();
        }
        const F = L.winFrame;
        g.drawImage(F.c, F.x, F.y, F.w, F.h);
      }

      // -------------------------------------------- words on the screen --

      let bannerT = 0;
      let bannerA = '';
      let bannerB = '';
      const bannerQ = [];
      function banner(a, b) {
        if (bannerT > 0.6) bannerQ.push([a, b]);
        else {
          bannerA = a;
          bannerB = b;
          bannerT = 5;
        }
      }
      function drawBanner(dt) {
        if (bannerT <= 0 && bannerQ.length) {
          [bannerA, bannerB] = bannerQ.shift();
          bannerT = 5;
        }
        if (bannerT <= 0) return;
        bannerT -= dt;
        const s = L.s;
        g.font = L.titleFont;
        const w1 = g.measureText(bannerA).width;
        g.font = L.subFont;
        const w2 = g.measureText(bannerB).width;
        const w = Math.max(w1, w2) + 56 * s;
        const h = 76 * s;
        const x = (W - w) / 2;
        const y = 92 * s;
        g.globalAlpha = clamp(Math.min(bannerT / 0.5, (5 - bannerT) / 0.3), 0, 1);
        roundRect(g, x, y, w, h, 16 * s);
        g.fillStyle = '#f4ead9';
        g.fill();
        g.textAlign = 'center';
        g.textBaseline = 'alphabetic';
        g.fillStyle = '#3a2a20';
        g.font = L.titleFont;
        g.fillText(bannerA, W / 2, y + 32 * s);
        g.fillStyle = '#6b5444';
        g.font = L.subFont;
        g.fillText(bannerB, W / 2, y + 58 * s);
        g.globalAlpha = 1;
      }

      let noteT = 0;
      let noteText = '';
      function note(text) {
        noteText = text;
        noteT = 2.2;
      }

      /** First visits: how to play, where the clock usually is. The clock otherwise. */
      let hintLife = hearth.visits <= 3 ? 11 : 0;
      function drawWords(dt) {
        const s = L.s;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        if (hintLife > 0) {
          hintLife -= dt;
          g.globalAlpha = clamp(Math.min((11 - hintLife) / 0.6, hintLife / 0.8), 0, 1);
          g.font = L.smallFont;
          g.fillStyle = '#e0bd94';
          g.fillText('Drag a log onto the fire  ·  tap the pan or the džezva  ·  pet the cat', L.cx, L.clockY);
          g.globalAlpha = 1;
        } else {
          const sec = Math.floor(Date.now() / 1000);
          if (sec !== clockAt) {
            clockAt = sec;
            const d = new Date();
            clockText = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          }
          g.font = L.clockFont;
          g.fillStyle = '#b8916c';
          g.fillText(clockText, L.cx, L.clockY);
        }
        // above the basket: a nudge when the fire is low, or a short note
        const bx = L.basketAt.x;
        const by = L.basketAt.y - 136 * s;
        g.font = L.smallFont;
        g.fillStyle = '#f0d6b0';
        if (noteT > 0) {
          noteT -= dt;
          g.globalAlpha = clamp(noteT / 0.4, 0, 1);
          g.fillText(noteText, bx, by);
        } else if (lvl < 0.34 && !drag && !toss.on) {
          g.globalAlpha = 0.6 + 0.3 * Math.sin(t * 2.2);
          g.fillText('Add a log', bx, by);
        }
        g.globalAlpha = 1;
      }

      // -------------------------------------------------- sounds of home --

      /** A log landing on the fire. */
      function thump() {
        if (sound.muted()) return;
        sound.noise({ dur: 0.22, vol: 0.22, type: 'lowpass', freq: 140, q: 0.8, attack: 0.003 });
        sound.noise({ dur: 0.06, vol: 0.07, type: 'bandpass', freq: 700, q: 1, attack: 0.002 });
        crackle(true);
      }
      function nutPop() {
        if (sound.muted()) return;
        sound.noise({ dur: 0.035, vol: 0.13, type: 'bandpass', freq: rnd(1400, 2400), q: 2, attack: 0.001, pan: -0.25 });
        sound.noise({ dur: 0.05, vol: 0.05, type: 'lowpass', freq: 420, q: 0.7, attack: 0.002, pan: -0.25 });
      }
      function crunch() {
        if (sound.muted()) return;
        sound.noise({ dur: 0.05, vol: 0.07, type: 'highpass', freq: 2400, q: 0.7, attack: 0.002, pan: -0.2 });
        sound.noise({ dur: 0.04, vol: 0.05, type: 'bandpass', freq: 900, q: 1.2, attack: 0.002, when: 0.05, pan: -0.2 });
      }
      function bubble() {
        if (sound.muted()) return;
        sound.noise({ dur: rnd(0.03, 0.06), vol: rnd(0.02, 0.04), type: 'bandpass', freq: rnd(300, 700), q: 3, attack: 0.004, pan: 0.15 });
      }
      function readyChime() {
        if (sound.muted()) return;
        sound.chime(784, { vol: 0.07, dur: 1.2 });
        sound.chime(1175, { vol: 0.045, dur: 1, when: 0.13 });
      }
      function hiss() {
        if (sound.muted()) return;
        sound.noise({ dur: 1.4, vol: 0.07, type: 'highpass', freq: 3200, q: 0.6, attack: 0.05, pan: 0.15 });
      }
      function clink() {
        if (sound.muted()) return;
        sound.tone({ freq: 1760, dur: 0.18, vol: 0.04, echo: 0.1 });
        sound.tone({ freq: 2637, dur: 0.12, vol: 0.02, echo: 0.1, when: 0.01 });
      }

      /** A purr: low rumble pulsing about 24 times a second, on this app's bus. */
      function purr(sec) {
        if (sound.muted() || disposed) return;
        const ac = ensureBus();
        if (!ac) return;
        const now = ac.currentTime;
        const src = ac.createBufferSource();
        src.buffer = brown;
        src.loop = true;
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 230;
        const am = ac.createGain();
        am.gain.value = 0.5;
        const lfo = ac.createOscillator();
        lfo.frequency.value = 24;
        const depth = ac.createGain();
        depth.gain.value = 0.5;
        lfo.connect(depth);
        depth.connect(am.gain);
        const env = ac.createGain();
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(0.32, now + 0.4);
        env.gain.setValueAtTime(0.32, now + sec - 0.7);
        env.gain.exponentialRampToValueAtTime(0.0001, now + sec);
        src.connect(lp);
        lp.connect(am);
        am.connect(env);
        env.connect(bus);
        src.start(now, Math.random() * 2);
        lfo.start(now);
        src.stop(now + sec + 0.05);
        lfo.stop(now + sec + 0.05);
        track(src, [src, lp, am, lfo, depth, env]);
      }

      let laidOut = false;
      function onLayout() {
        skyAt = -99;
        if (!laidOut) {
          laidOut = true;
          lvl = fireTarget();
          if (loaded.away > 600 && lvl < 0.05) banner('The fire burned down', 'Drag a log from the basket to bring it back.');
        }
        placeCat();
      }

      // ---------------------------------------------------------- frame --

      const xs = new Float32Array(12);
      const ys = new Float32Array(12);
      const wl = new Float32Array(12);
      const wr = new Float32Array(12);

      /** Adds one flame tongue to the current path: a round base, a swaying tip. */
      function tongue(T, hMul, wMul, lean) {
        const N = 7;
        const flick = 0.72 + 0.3 * noise(t * 1.8 * T.speed + T.seed) + 0.12 * noise(t * 4.6 + T.seed2);
        const lick = Math.max(0, noise(t * 0.55 * T.speed + T.seed2));
        const h = T.h * hMul * (flick + lick * lick * 0.9 * T.reach) * (1 - T.edge * edgeCut);
        const hw = T.hw * wMul * (0.88 + 0.14 * noise(t * 1.6 + T.seed));
        const bx = T.bx + 8 * L.s * noise(t * 0.23 + T.seed);
        const skew = 0.35 * noise(t * 0.9 + T.seed2 + 50);
        for (let k = 0; k <= N; k++) {
          const u = k / N;
          const sway = T.amp * Math.pow(u, 1.35) * (noise(t * 1.5 * T.speed - u * 1.8 + T.seed) + 0.5 * noise(t * 3.3 - u * 3.6 + T.seed2));
          xs[k] = bx + sway + lean * u * h;
          ys[k] = T.by - h * u;
          // fat round base, long thin tip, a little lopsided
          const wv = hw * Math.pow(1 - u, 0.9) * (0.75 + 0.55 * Math.sin(Math.PI * Math.min(1, u * 1.7 + 0.12)));
          wl[k] = wv * (1 + skew * u);
          wr[k] = wv * (1 - skew * u);
        }
        g.moveTo(xs[N], ys[N]);
        for (let k = N - 1; k >= 1; k--) {
          g.quadraticCurveTo(xs[k] - wl[k], ys[k], (xs[k] - wl[k] + xs[k - 1] - wl[k - 1]) / 2, (ys[k] + ys[k - 1]) / 2);
        }
        g.quadraticCurveTo(xs[0] - wl[0] * 1.05, ys[0] + hw * 0.55, xs[0], ys[0] + hw * 0.6);
        g.quadraticCurveTo(xs[0] + wr[0] * 1.05, ys[0] + hw * 0.55, (xs[0] + wr[0] + xs[1] + wr[1]) / 2, (ys[0] + ys[1]) / 2);
        for (let k = 1; k <= N - 2; k++) {
          g.quadraticCurveTo(xs[k] + wr[k], ys[k], (xs[k] + wr[k] + xs[k + 1] + wr[k + 1]) / 2, (ys[k] + ys[k + 1]) / 2);
        }
        g.quadraticCurveTo(xs[N - 1] + wr[N - 1], ys[N - 1], xs[N], ys[N]);
        g.closePath();
        return h;
      }

      let tallest = 0;
      let tallestX = 0;

      /** One flat layer of the fire: all its tongues in one path, one colour. */
      function drawLayer(name, hMul, wMul, lean, withWisps) {
        g.beginPath();
        const list = L.tongues;
        for (let i = 0; i < list.length; i++) {
          const T = list[i];
          if (T.layer !== name) continue;
          const h = tongue(T, hMul, wMul, lean);
          if (h > tallest) {
            tallest = h;
            tallestX = xs[7];
          }
        }
        if (withWisps) {
          for (let i = 0; i < MAX_WISPS; i++) {
            const p = wisps[i];
            if (!p.on) continue;
            const k = p.age / p.life;
            const hh = p.size * (1 - k * 0.7);
            const ww = hh * 0.3;
            const x = p.x + 6 * L.s * noise(t * 3 + p.seed);
            g.moveTo(x, p.y - hh);
            g.quadraticCurveTo(x + ww, p.y - hh * 0.15, x, p.y + hh * 0.35);
            g.quadraticCurveTo(x - ww, p.y - hh * 0.15, x, p.y - hh);
            g.closePath();
          }
        }
        g.fillStyle = FLAME[name];
        g.fill();
      }

      let roarAt = 0;

      function frame(dt) {
        t += dt;
        flare *= Math.exp(-dt / 1.1);
        pop *= Math.exp(-dt / 0.25);
        const s = L.s;
        updateHearth(dt);
        const glow = Math.max(lvl, hearth.embers * 0.3);
        edgeCut = (1 - lvl) * 0.8;

        // how alive the fire is right now, and how big
        const slow = noise(t * 0.19 + 3);
        const size = 0.22 + 0.78 * Math.pow(lvl, 0.8);
        const intensity = clamp((0.6 + 0.2 * slow + 0.08 * noise(t * 1.3 + 5) + 0.05 * noise(t * 4.7 + 9)) * (0.3 + 0.7 * glow) + 0.4 * flare + 0.1 * pop, 0.1, 1);
        const hMul = (0.94 + 0.12 * slow) * size + 0.6 * flare * (0.4 + 0.6 * glow) + 0.08 * pop;
        const wMul = 0.4 + 0.6 * size + 0.2 * flare;
        const lean = 0.07 * noise(t * 0.15 + 40);

        // ambient crackles and pops (and their sparks), fewer as the fire burns low
        if (Math.random() < dt * 2.4 * (0.2 + 0.8 * lvl)) crackle(Math.random() < 0.15);
        if (Math.random() < dt * 0.22 * lvl) {
          popSound();
          const px = L.fireX + (Math.random() * 2 - 1) * 150 * s;
          pop = 1;
          const n = 3 + Math.floor(Math.random() * 6);
          for (let i = 0; i < n; i++) spawnSpark(px + (Math.random() - 0.5) * 20 * s, L.fireY - 10 * s, (150 + Math.random() * 120) * s, 1.0);
        }
        nextSpark -= dt * (0.2 + 0.8 * lvl);
        if (nextSpark <= 0) {
          nextSpark = 0.25 + Math.random() * 1.2;
          spawnSpark(L.fireX + (Math.random() * 2 - 1) * 150 * s, L.fireY - 20 * s - Math.random() * 40 * s, (60 + Math.random() * 70) * s, 0.7);
        }
        // a flame tip now and then tears off and rises on its own
        if (tallest > 0 && Math.random() < dt * (2.2 + 4 * flare) * size) spawnWisp(tallestX, L.fireY - tallest * 0.92, (16 + Math.random() * 16) * s * size);
        for (let i = 0; i < MAX_WISPS; i++) {
          const p = wisps[i];
          if (!p.on) continue;
          p.age += dt;
          if (p.age >= p.life) p.on = false;
          else p.y += p.vy * dt;
        }
        if (roar && (roarAt -= dt) <= 0) {
          roarAt = 0.5;
          roar.level.gain.setTargetAtTime(0.25 + 0.75 * lvl, roar.ac.currentTime, 0.8);
        }

        // the room, lit between low and high
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
        g.drawImage(L.dark, 0, 0, W, H);
        g.globalAlpha = intensity;
        g.drawImage(L.lit, 0, 0, W, H);
        g.globalAlpha = 1;

        // the window, the log basket and the cat
        drawWindow(dt);
        const B = L.basket;
        g.drawImage(B.c, L.basketAt.x - B.ax, L.basketAt.y - B.ay, B.w, B.h);
        updateCat(dt);
        drawCat();

        // as the fire dies down, the room around it darkens
        const dim = 0.5 * Math.pow(1 - glow, 1.3);
        if (dim > 0.01) {
          g.globalAlpha = dim;
          g.fillStyle = '#0c0705';
          g.fillRect(0, 0, W, H);
          g.globalAlpha = 1;
        }

        // the flames, in flat layers, behind the logs
        tallest = 0;
        g.save();
        g.clip(L.opening);
        drawLayer('outer', hMul, wMul, lean, true);
        drawLayer('mid', hMul, wMul, lean, false);
        drawLayer('inner', hMul, wMul, lean, false);
        drawLayer('core', hMul, wMul, lean, false);
        g.restore();

        const hotA = clamp(0.7 + 0.3 * noise(t * 0.8 + 1) + 0.3 * flare + 0.2 * pop, 0.35, 1);
        for (let i = 0; i < 3; i++) if (logs[i]) drawLogAt(i, logs[i], i === 0 ? hotA * 0.85 : hotA);

        // the embers breathe between dim and hot
        const C = L.coals;
        g.drawImage(C.dim, C.x, C.y, C.w, C.h);
        g.globalAlpha = clamp((0.45 + 0.35 * noise(t * 0.4 + 7) + 0.25 * noise(t * 1.7 + 2) + 0.4 * flare) * (0.3 + 0.7 * Math.max(lvl, hearth.embers * 0.75)), 0.1, 1);
        g.drawImage(C.hot, C.x, C.y, C.w, C.h);
        g.globalAlpha = 1;

        const I = L.irons;
        g.drawImage(I.c, I.x, I.y, I.w, I.h);

        // the tray, the pan and the džezva: on the hearth (dimmed with the room) or on the fire
        updatePan(dt);
        updateDz(dt);
        drawTray(dim);
        const PP = panPos();
        drawPan(PP, pan.at === 'rest' && pan.mv >= 1 ? dim : 0);
        const DP = dzPos();
        drawDz(DP, dz.at === 'rest' && dz.mv >= 1 ? dim : 0);
        drawPuffs(dt);

        // sparks: small crisp squares, yellow cooling to red
        for (let i = 0; i < MAX_SPARKS; i++) {
          const p = sparks[i];
          if (!p.on) continue;
          p.age += dt;
          const dx = p.x - L.cx;
          const ceil = L.archCY - Math.sqrt(Math.max(0, L.archR * L.archR - dx * dx));
          if (p.age >= p.life || p.y < ceil + 6 * s || p.x < L.left + 4 * s || p.x > L.right - 4 * s) {
            p.on = false;
            continue;
          }
          p.vy -= 26 * s * dt;
          p.vx += noise(p.y * 0.02 / s + p.seed + t * 0.7) * 160 * s * dt;
          const drag2 = Math.exp(-dt * 0.9);
          p.vx *= drag2;
          p.vy *= drag2;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          const k = p.age / p.life;
          g.fillStyle = SPARK_COLORS[k < 0.25 ? 0 : k < 0.5 ? 1 : k < 0.78 ? 2 : 3];
          const sz = p.size * s * (k > 0.85 ? 0.7 : 1);
          g.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
        }

        // a log in the hand, or on its way back to the basket
        if (drag) drawHeldLog(drag.x, drag.y);
        if (toss.on) {
          toss.k += dt / 0.45;
          if (toss.k >= 1) toss.on = false;
          else {
            const k = ease(toss.k);
            drawHeldLog(toss.x + (L.basketAt.x - toss.x) * k, toss.y + (L.basketAt.y - 90 * s - toss.y) * k - Math.sin(Math.PI * k) * 30 * s);
          }
        }

        drawWords(dt);
        drawBanner(dt);
        saveAt += dt;
        if (saveAt > 15) {
          saveAt = 0;
          save();
        }
      }

      function loop(now) {
        raf = requestAnimationFrame(loop);
        if (now - lastDraw < FRAME_MS) return;
        const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 60;
        lastDraw = now;
        lastNow = now;
        if (L) frame(dt);
      }

      function start() {
        if (raf || !L) return;
        lastNow = 0;
        lastDraw = 0;
        raf = requestAnimationFrame(loop);
        startRoar();
      }

      function stop() {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        stopRoar();
      }

      // ---------------------------------------------------------- input --

      let down = null;

      function local(e) {
        const r = el.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      }
      const inBox = (x, y, x0, x1, y0, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
      function inBasket(x, y) {
        const s = L.s;
        return inBox(x, y, L.basketAt.x - 84 * s, L.basketAt.x + 84 * s, L.basketAt.y - 120 * s, L.basketAt.y + 8 * s);
      }
      function inFire(x, y) {
        const s = L.s;
        return inBox(x, y, L.left + 10 * s, L.right - 10 * s, L.archTop, L.bottom + 14 * s);
      }
      function onPan(x, y) {
        const P = panPos();
        const s = L.s;
        return inBox(x, y, P.x - 62 * s, P.x + 58 * s, P.y - 26 * s, P.y + 24 * s);
      }
      function onDz(x, y) {
        const P = dzPos();
        const s = L.s;
        return inBox(x, y, P.x - 30 * s, P.x + 30 * s, P.y - 64 * s, P.y + 6 * s);
      }
      function onCup(x, y) {
        const s = L.s;
        return inBox(x, y, L.trayAt.x - 44 * s, L.trayAt.x + 44 * s, L.trayAt.y - 50 * s, L.trayAt.y + 8 * s);
      }
      function onCat(x, y) {
        const b = catBox();
        return inBox(x, y, b.x0, b.x1, b.y0, b.y1);
      }

      /** Stoking: a flare, a burst of sparks and a whoosh; the logs burn a touch faster for it. */
      function poke(x) {
        const glow = Math.max(lvl, hearth.embers * 0.3);
        flare = Math.min(1.6, flare + 0.4 + 0.6 * glow);
        const fx = clamp(x, L.fireX - 170 * L.s, L.fireX + 170 * L.s);
        burst(fx, Math.round(8 + 22 * glow), 1.35);
        burst(L.fireX, Math.round(4 + 10 * glow), 1.1);
        whoosh();
        for (const lg of logs) if (lg) lg.burn = Math.min(0.999, lg.burn + 0.004);
      }

      function tap(x, y) {
        if (onCup(x, y) && tapCup()) return;
        if (onPan(x, y)) return tapPan();
        if (onDz(x, y)) return tapDz();
        if (onCat(x, y)) return tapCat();
        if (inBasket(x, y)) {
          if (!addLog(L.basketAt.x - 10 * L.s, L.basketAt.y - 100 * L.s)) note('The fire is full');
          return;
        }
        poke(x);
      }

      function onDown(e) {
        if (!L || down) return;
        const [x, y] = local(e);
        down = { id: e.pointerId, x, y, basket: inBasket(x, y), moved: false };
        try {
          sound.unlock();
          startRoar();
        } catch {
          /* no sound this time; the touch still counts */
        }
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* not capturable: moves still arrive while over the scene */
        }
      }

      function onMove(e) {
        if (!down || e.pointerId !== down.id || !L) return;
        const [x, y] = local(e);
        if (!down.moved && Math.hypot(x - down.x, y - down.y) > 10 * L.s) down.moved = true;
        if (down.moved && down.basket) {
          if (!drag) drag = { x, y };
          drag.x = x;
          drag.y = y;
        }
      }

      function sendBack(x, y) {
        toss.on = true;
        toss.x = x;
        toss.y = y;
        toss.k = 0;
      }

      function onUp(e) {
        if (!down || e.pointerId !== down.id || !L) return;
        const [x, y] = local(e);
        const d = down;
        down = null;
        if (drag) {
          const held = drag;
          drag = null;
          if (inFire(x, y) && addLog(x, y)) return;
          if (inFire(x, y)) note('The fire is full');
          sendBack(held.x, held.y);
          return;
        }
        if (!d.moved) tap(x, y);
        else if (inFire(d.x, d.y)) poke(x); // stirring the fire
      }

      function onCancel(e) {
        if (!down || e.pointerId !== down.id) return;
        down = null;
        if (drag) {
          sendBack(drag.x, drag.y);
          drag = null;
        }
      }

      function onVisibility() {
        if (document.hidden) {
          stop();
          save();
        } else start();
      }

      const offSound = sound.onChange((muted) => {
        if (muted) stopRoar();
        else if (raf) startRoar();
      });

      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onCancel);
      document.addEventListener('visibilitychange', onVisibility);
      // many quick taps are play here, not the launcher's way out
      ctx.setBusy(true);
      if (window.__nnDebug) {
        window.__nnDebug.fireplace = { hearth, logs, pan, dz, cup, cat, level: () => lvl, addLog: (x, y) => addLog(x, y), banner: () => (bannerT > 0 ? bannerA : '') };
      }

      return () => {
        stop();
        save();
        silence();
        offSound();
        ctx.setBusy(false);
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onCancel);
        document.removeEventListener('visibilitychange', onVisibility);
        fit.dispose();
        if (window.__nnDebug) delete window.__nnDebug.fireplace;
        L = null;
      };
    },
  });
})();

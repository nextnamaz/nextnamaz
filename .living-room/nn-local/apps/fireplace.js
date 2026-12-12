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
 * Tap the fire to stoke it: a flare, a burst of sparks and a whoosh.
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const FRAME_MS = 1000 / 30 - 5; // draw at about 30 fps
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
        const fade = ac.createGain();
        fade.gain.setValueAtTime(0, now);
        fade.gain.linearRampToValueAtTime(ROAR_GAIN, now + 1.6);
        src.connect(lp);
        lp.connect(boost);
        boost.connect(fade);
        fade.connect(bus);
        src.start(now, Math.random() * 3);
        lfo.start(now);
        track(src, [src, lp, lfo, lfoDepth, boost, fade]);
        roar = { ac, src, lfo, boost, fade };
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
        const h = T.h * hMul * (flick + lick * lick * 0.9 * T.reach);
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

      function drawLog(lg, hotA) {
        const c = Math.cos(lg.a);
        const sn = Math.sin(lg.a);
        g.setTransform(dpr * c, dpr * sn, -dpr * sn, dpr * c, dpr * lg.x, dpr * lg.y);
        g.drawImage(lg.body, -lg.cw / 2, -lg.ch / 2, lg.cw, lg.ch);
        g.globalAlpha = hotA;
        g.drawImage(lg.cracks, -lg.cw / 2, -lg.ch / 2, lg.cw, lg.ch);
        g.globalAlpha = 1;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      function frame(dt) {
        t += dt;
        flare *= Math.exp(-dt / 1.1);
        pop *= Math.exp(-dt / 0.25);
        const s = L.s;

        // how alive the fire is right now
        const slow = noise(t * 0.19 + 3);
        const intensity = clamp(0.6 + 0.2 * slow + 0.08 * noise(t * 1.3 + 5) + 0.05 * noise(t * 4.7 + 9) + 0.4 * flare + 0.1 * pop, 0.25, 1);
        const hMul = 0.94 + 0.12 * slow + 0.6 * flare + 0.08 * pop;
        const wMul = 1 + 0.2 * flare;
        const lean = 0.07 * noise(t * 0.15 + 40);

        // ambient crackles and pops (and their sparks)
        if (Math.random() < dt * 2.4) crackle(Math.random() < 0.15);
        if (Math.random() < dt * 0.22) {
          popSound();
          const px = L.fireX + (Math.random() * 2 - 1) * 150 * s;
          pop = 1;
          const n = 3 + Math.floor(Math.random() * 6);
          for (let i = 0; i < n; i++) spawnSpark(px + (Math.random() - 0.5) * 20 * s, L.fireY - 10 * s, (150 + Math.random() * 120) * s, 1.0);
        }
        nextSpark -= dt;
        if (nextSpark <= 0) {
          nextSpark = 0.25 + Math.random() * 1.2;
          spawnSpark(L.fireX + (Math.random() * 2 - 1) * 150 * s, L.fireY - 20 * s - Math.random() * 40 * s, (60 + Math.random() * 70) * s, 0.7);
        }
        // a flame tip now and then tears off and rises on its own
        if (tallest > 0 && Math.random() < dt * (2.2 + 4 * flare)) spawnWisp(tallestX, L.fireY - tallest * 0.92, (16 + Math.random() * 16) * s);
        for (let i = 0; i < MAX_WISPS; i++) {
          const p = wisps[i];
          if (!p.on) continue;
          p.age += dt;
          if (p.age >= p.life) p.on = false;
          else p.y += p.vy * dt;
        }

        // the room, lit between low and high
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
        g.drawImage(L.dark, 0, 0, W, H);
        g.globalAlpha = intensity;
        g.drawImage(L.lit, 0, 0, W, H);
        g.globalAlpha = 1;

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
        drawLog(L.logs[0], hotA * 0.85);
        drawLog(L.logs[1], hotA);
        drawLog(L.logs[2], hotA);

        // the embers breathe between dim and hot
        const C = L.coals;
        g.drawImage(C.dim, C.x, C.y, C.w, C.h);
        g.globalAlpha = clamp(0.45 + 0.35 * noise(t * 0.4 + 7) + 0.25 * noise(t * 1.7 + 2) + 0.4 * flare, 0.15, 1);
        g.drawImage(C.hot, C.x, C.y, C.w, C.h);
        g.globalAlpha = 1;

        const I = L.irons;
        g.drawImage(I.c, I.x, I.y, I.w, I.h);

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
          const drag = Math.exp(-dt * 0.9);
          p.vx *= drag;
          p.vy *= drag;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          const k = p.age / p.life;
          g.fillStyle = SPARK_COLORS[k < 0.25 ? 0 : k < 0.5 ? 1 : k < 0.78 ? 2 : 3];
          const sz = p.size * s * (k > 0.85 ? 0.7 : 1);
          g.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
        }

        // a calm clock on the hearth
        const sec = Math.floor(Date.now() / 1000);
        if (sec !== clockAt) {
          clockAt = sec;
          const d = new Date();
          clockText = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        }
        g.font = L.clockFont;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#b8916c';
        g.fillText(clockText, L.cx, L.clockY);
      }

      function loop(now) {
        raf = requestAnimationFrame(loop);
        if (now - lastDraw < FRAME_MS) return;
        const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 30;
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

      function onDown(e) {
        if (!L) return;
        const rect = el.getBoundingClientRect();
        const x = e.clientX - rect.left;
        sound.unlock();
        startRoar();
        flare = Math.min(1.6, flare + 1);
        const fx = clamp(x, L.fireX - 170 * L.s, L.fireX + 170 * L.s);
        burst(fx, 30, 1.35);
        burst(L.fireX, 14, 1.1);
        whoosh();
      }

      function onVisibility() {
        if (document.hidden) stop();
        else start();
      }

      const offSound = sound.onChange((muted) => {
        if (muted) stopRoar();
        else if (raf) startRoar();
      });

      el.addEventListener('pointerdown', onDown);
      document.addEventListener('visibilitychange', onVisibility);

      return () => {
        stop();
        silence();
        offSound();
        el.removeEventListener('pointerdown', onDown);
        document.removeEventListener('visibilitychange', onVisibility);
        fit.dispose();
        L = null;
      };
    },
  });
})();

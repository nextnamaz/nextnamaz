/*
 * Snow globe: a little winter Sarajevo under glass, in the secret tab.
 *
 * Drag the globe (or tap it) and the snow swirls up off the ground, then
 * drifts slowly down and settles again. Inside: a mosque with its minaret, a
 * Bosnian house with a steep roof, pines, and Trebević behind. Day or night
 * inside follows the clock (lit windows and a crescent moon at night).
 *
 * The town and the glass are painted once per size; each frame only draws
 * the snow. Once every flake has landed the loop stops and the picture just
 * stays, so leaving it open costs nothing.
 */
(() => {
  'use strict';

  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);

  const C = {
    wall: '#12203d',
    table: '#5e3a22',
    tableEdge: '#7a4c2c',
    skyDay: '#9ccbe8',
    skyNight: '#1b3160',
    hillDay: '#c3d9ec',
    hillNight: '#2c4677',
    fieldDay: '#e3edf7',
    fieldNight: '#93a8c8',
    bankDay: '#eef4fa',
    bankNight: '#c4d2e6',
    snow: '#f9fcff',
    walls: '#f3ead8',
    wallsNight: '#d8cab0',
    roof: '#5b3826',
    lead: '#7b8ca6',
    leadNight: '#5d6d89',
    pane: '#3b5675',
    lit: '#f2b33d',
    pine: '#2f6b4f',
    pineNight: '#24524a',
    moon: '#f6e7cf',
    wood: '#6b3f22',
    woodLip: '#84502d',
    woodFoot: '#4f2e18',
    brass: '#f2b33d',
    brassInk: '#3a220f',
  };

  /** A rough Swedish day: night inside the globe when it's dark outside. */
  function isNight(d = new Date()) {
    const start = new Date(d.getFullYear(), 0, 0);
    const doy = (d - start) / 864e5;
    const half = 6.1 + 3.1 * Math.cos(((doy - 172) / 365.25) * TAU);
    const h = d.getHours() + d.getMinutes() / 60;
    return h < 12.9 - half || h > 12.9 + half;
  }

  /** A canvas drawn once in CSS pixels at the screen's density. */
  function offscreen(w, h, dpr, paint) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * dpr));
    c.height = Math.max(1, Math.ceil(h * dpr));
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    paint(g);
    return c;
  }

  // ------------------------------------------------------------ scene --

  /** Where the front snowbank is, in globe units (y down, centre 0). */
  const bankY = (x) => 0.46 + 0.035 * Math.sin(x * 2.4 + 0.9) + 0.015 * Math.sin(x * 6.3 + 2);

  function crescent(g, x, y, r, fill, cut) {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.fillStyle = cut;
    g.beginPath();
    g.arc(x + r * 0.42, y - r * 0.2, r * 0.86, 0, TAU);
    g.fill();
  }

  function pine(g, x, base, h, u, night) {
    g.fillStyle = C.roof;
    g.fillRect(x - 0.012 * u, base - 0.05 * u, 0.024 * u, 0.06 * u);
    const w = h * 0.62;
    for (let i = 0; i < 3; i++) {
      const bottom = base - 0.04 * u - i * h * 0.26;
      const top = bottom - h * 0.46;
      const half = (w / 2) * (1 - i * 0.24);
      g.fillStyle = night ? C.pineNight : C.pine;
      g.beginPath();
      g.moveTo(x - half, bottom);
      g.lineTo(x + half, bottom);
      g.lineTo(x, top);
      g.closePath();
      g.fill();
      // Snow along the top of each tier.
      g.fillStyle = C.snow;
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x + half * 0.5, lerp(top, bottom, 0.5));
      g.quadraticCurveTo(x + half * 0.2, lerp(top, bottom, 0.4), x, lerp(top, bottom, 0.52));
      g.quadraticCurveTo(x - half * 0.2, lerp(top, bottom, 0.4), x - half * 0.5, lerp(top, bottom, 0.5));
      g.closePath();
      g.fill();
    }
  }

  function archWindow(g, x, top, w, h, fill) {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(x - w / 2, top + h);
    g.lineTo(x - w / 2, top + w / 2);
    g.arc(x, top + w / 2, w / 2, Math.PI, TAU);
    g.lineTo(x + w / 2, top + h);
    g.closePath();
    g.fill();
  }

  /** Sky, mountain, town and snow, clipped to the glass. Origin at the centre. */
  function paintBack(g, u, night) {
    g.save();
    g.beginPath();
    g.arc(0, 0, u, 0, TAU);
    g.clip();
    g.fillStyle = night ? C.skyNight : C.skyDay;
    g.fillRect(-u, -u, 2 * u, 2 * u);

    if (night) {
      const stars = [
        [-0.62, -0.28], [-0.2, -0.7], [0.05, -0.48], [0.52, -0.6], [0.72, -0.32],
        [-0.38, -0.12], [0.3, -0.78], [-0.72, -0.5], [0.62, -0.1], [-0.05, -0.86],
      ];
      g.fillStyle = C.moon;
      for (const [sx, sy] of stars) {
        const r = 0.011 * u;
        g.beginPath();
        g.moveTo(sx * u, sy * u - r * 2.2);
        g.lineTo(sx * u + r * 0.6, sy * u - r * 0.6);
        g.lineTo(sx * u + r * 2.2, sy * u);
        g.lineTo(sx * u + r * 0.6, sy * u + r * 0.6);
        g.lineTo(sx * u, sy * u + r * 2.2);
        g.lineTo(sx * u - r * 0.6, sy * u + r * 0.6);
        g.lineTo(sx * u - r * 2.2, sy * u);
        g.lineTo(sx * u - r * 0.6, sy * u - r * 0.6);
        g.closePath();
        g.fill();
      }
      crescent(g, -0.42 * u, -0.5 * u, 0.1 * u, C.moon, C.skyNight);
    } else {
      g.fillStyle = '#e9f4fc';
      for (const [cx, cy, s] of [[-0.45, -0.55, 1], [0.38, -0.66, 0.8]]) {
        g.beginPath();
        g.arc((cx - 0.08 * s) * u, cy * u, 0.07 * s * u, 0, TAU);
        g.arc((cx + 0.02 * s) * u, (cy - 0.04 * s) * u, 0.09 * s * u, 0, TAU);
        g.arc((cx + 0.12 * s) * u, cy * u, 0.065 * s * u, 0, TAU);
        g.fill();
        g.fillRect((cx - 0.08 * s) * u, cy * u, 0.2 * s * u, 0.07 * s * u);
      }
    }

    // Trebević and its neighbours, snow on the peaks.
    const ridge = [[-1.05, 0.06], [-0.72, -0.12], [-0.46, -0.01], [-0.18, -0.21], [0.1, -0.05], [0.36, -0.17], [0.62, -0.03], [0.86, -0.13], [1.05, 0.02]];
    g.fillStyle = night ? C.hillNight : C.hillDay;
    g.beginPath();
    g.moveTo(-u, 0.5 * u);
    for (const [x, y] of ridge) g.lineTo(x * u, y * u);
    g.lineTo(u, 0.5 * u);
    g.closePath();
    g.fill();
    g.fillStyle = night ? '#b9c8df' : C.bankDay;
    for (let i = 1; i < ridge.length - 1; i++) {
      const [px, py] = ridge[i];
      if (py > ridge[i - 1][1] || py > ridge[i + 1][1]) continue;
      const a = ridge[i - 1];
      const b = ridge[i + 1];
      const l = [lerp(px, a[0], 0.34), lerp(py, a[1], 0.34)];
      const r = [lerp(px, b[0], 0.34), lerp(py, b[1], 0.34)];
      g.beginPath();
      g.moveTo(l[0] * u, l[1] * u);
      g.lineTo(px * u, py * u);
      g.lineTo(r[0] * u, r[1] * u);
      g.lineTo(lerp(px, r[0], 0.5) * u, (lerp(py, r[1], 0.5) + 0.03) * u);
      g.lineTo(px * u, (py + 0.045) * u);
      g.lineTo(lerp(px, l[0], 0.5) * u, (lerp(py, l[1], 0.5) + 0.03) * u);
      g.closePath();
      g.fill();
    }

    // The snowfield the town stands on.
    g.fillStyle = night ? C.fieldNight : C.fieldDay;
    g.beginPath();
    g.moveTo(-u, u);
    for (let x = -1; x <= 1.001; x += 0.05) g.lineTo(x * u, (0.3 + 0.025 * Math.sin(x * 3.1 + 1.2)) * u);
    g.lineTo(u, u);
    g.closePath();
    g.fill();

    const base = 0.42 * u;
    const wall = night ? C.wallsNight : C.walls;
    const lead = night ? C.leadNight : C.lead;
    const glass = night ? C.lit : C.pane;

    pine(g, -0.79 * u, base + 0.01 * u, 0.26 * u, u, night);

    // A Bosnian house: white walls, a tall dark roof, a chimney.
    {
      const hx = -0.5 * u;
      const hw = 0.3 * u;
      const hh = 0.16 * u;
      const eave = base - hh;
      const ridgeY = eave - 0.2 * u;
      g.fillStyle = wall;
      g.fillRect(hx - hw / 2, eave, hw, hh);
      g.fillStyle = wall;
      g.fillRect(hx + 0.05 * u, ridgeY + 0.02 * u, 0.035 * u, 0.12 * u);
      const eL = [hx - hw / 2 - 0.04 * u, eave];
      const eR = [hx + hw / 2 + 0.04 * u, eave];
      const rL = [hx - 0.045 * u, ridgeY];
      const rR = [hx + 0.045 * u, ridgeY];
      g.fillStyle = C.roof;
      g.beginPath();
      g.moveTo(...eL);
      g.lineTo(...rL);
      g.lineTo(...rR);
      g.lineTo(...eR);
      g.closePath();
      g.fill();
      const sL = [lerp(rL[0], eL[0], 0.6), lerp(rL[1], eL[1], 0.6)];
      const sR = [lerp(rR[0], eR[0], 0.6), lerp(rR[1], eR[1], 0.6)];
      g.fillStyle = C.snow;
      g.beginPath();
      g.moveTo(rL[0], rL[1] - 0.012 * u);
      g.lineTo(rR[0], rR[1] - 0.012 * u);
      g.lineTo(...sR);
      const n = 4;
      for (let i = 1; i <= n; i++) {
        const t0 = (i - 0.5) / n;
        const t1 = i / n;
        g.quadraticCurveTo(lerp(sR[0], sL[0], t0), lerp(sR[1], sL[1], t0) + 0.03 * u, lerp(sR[0], sL[0], t1), lerp(sR[1], sL[1], t1));
      }
      g.closePath();
      g.fill();
      g.fillRect(hx + 0.045 * u, ridgeY + 0.005 * u, 0.045 * u, 0.018 * u);
      for (const wx of [hx - 0.075 * u, hx + 0.035 * u]) {
        g.fillStyle = glass;
        g.fillRect(wx, eave + 0.04 * u, 0.045 * u, 0.055 * u);
        g.fillStyle = C.roof;
        g.fillRect(wx + 0.0205 * u, eave + 0.04 * u, 0.004 * u, 0.055 * u);
        g.fillRect(wx - 0.012 * u, eave + 0.04 * u, 0.01 * u, 0.055 * u);
        g.fillRect(wx + 0.047 * u, eave + 0.04 * u, 0.01 * u, 0.055 * u);
      }
    }

    // The mosque: walls, drum and a lead dome, and the minaret beside it.
    {
      const mx = 0.06 * u;
      const bw = 0.4 * u;
      const bh = 0.18 * u;
      const top = base - bh;
      g.fillStyle = wall;
      g.fillRect(mx - bw / 2, top, bw, bh);
      g.fillStyle = lead;
      g.fillRect(mx - bw / 2 - 0.012 * u, top - 0.022 * u, bw + 0.024 * u, 0.026 * u);
      g.fillStyle = C.snow;
      g.fillRect(mx - bw / 2 - 0.012 * u, top - 0.032 * u, bw + 0.024 * u, 0.012 * u);
      g.fillStyle = wall;
      g.fillRect(mx - 0.115 * u, top - 0.075 * u, 0.23 * u, 0.045 * u);
      const dy = top - 0.075 * u;
      const dr = 0.13 * u;
      g.fillStyle = lead;
      g.beginPath();
      g.arc(mx, dy, dr, Math.PI, TAU);
      g.closePath();
      g.fill();
      g.fillStyle = C.snow;
      g.beginPath();
      g.arc(mx, dy, dr + 0.004 * u, Math.PI + 0.62, TAU - 0.62);
      g.closePath();
      g.fill();
      g.fillStyle = C.lit;
      g.fillRect(mx - 0.004 * u, dy - dr - 0.05 * u, 0.008 * u, 0.05 * u);
      crescent(g, mx, dy - dr - 0.068 * u, 0.02 * u, C.lit, night ? C.skyNight : C.skyDay);
      archWindow(g, mx, base - 0.11 * u, 0.07 * u, 0.11 * u, glass);
      for (const s of [-1, 1]) {
        archWindow(g, mx + s * 0.125 * u, top + 0.045 * u, 0.042 * u, 0.07 * u, glass);
      }

      const nx = mx + 0.29 * u;
      const nw = 0.056 * u;
      g.fillStyle = wall;
      g.fillRect(nx - nw / 2, -0.25 * u, nw, base + 0.25 * u);
      g.fillRect(nx - nw * 0.42, -0.42 * u, nw * 0.84, 0.18 * u);
      g.fillStyle = night ? '#c4b598' : '#ddd0b8';
      g.fillRect(nx - nw / 2, 0.06 * u, nw, 0.012 * u);
      g.fillRect(nx - nw / 2, -0.12 * u, nw, 0.012 * u);
      g.fillStyle = lead;
      g.fillRect(nx - nw, -0.27 * u, nw * 2, 0.026 * u);
      g.fillStyle = C.snow;
      g.fillRect(nx - nw, -0.282 * u, nw * 2, 0.012 * u);
      g.fillStyle = lead;
      g.beginPath();
      g.moveTo(nx - nw * 0.56, -0.42 * u);
      g.lineTo(nx + nw * 0.56, -0.42 * u);
      g.lineTo(nx, -0.62 * u);
      g.closePath();
      g.fill();
      g.fillStyle = C.lit;
      g.fillRect(nx - 0.003 * u, -0.66 * u, 0.006 * u, 0.04 * u);
      crescent(g, nx, -0.675 * u, 0.017 * u, C.lit, night ? C.skyNight : C.skyDay);
    }

    pine(g, 0.6 * u, base + 0.02 * u, 0.32 * u, u, night);
    pine(g, 0.76 * u, base + 0.03 * u, 0.24 * u, u, night);

    // The front snowbank, where the flakes come to rest.
    g.fillStyle = night ? C.bankNight : C.bankDay;
    g.beginPath();
    g.moveTo(-u, u);
    for (let x = -1; x <= 1.001; x += 0.025) g.lineTo(x * u, bankY(x) * u);
    g.lineTo(u, u);
    g.closePath();
    g.fill();
    g.restore();
  }

  /** The glass's reflection and rim, and the wooden base with its plaque. */
  function paintFront(g, u) {
    g.fillStyle = 'rgba(255,255,255,0.2)';
    g.beginPath();
    g.arc(0, 0, 0.9 * u, Math.PI * 1.07, Math.PI * 1.4);
    g.arc(0.07 * u, 0.07 * u, 0.9 * u, Math.PI * 1.4, Math.PI * 1.07, true);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(Math.cos(Math.PI * 1.47) * 0.86 * u, Math.sin(Math.PI * 1.47) * 0.86 * u, 0.026 * u, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(226,240,250,0.55)';
    g.lineWidth = Math.max(2, u * 0.012);
    g.beginPath();
    g.arc(0, 0, u - g.lineWidth / 2, 0, TAU);
    g.stroke();

    const top = 0.76 * u;
    const bottom = 1.18 * u;
    g.fillStyle = C.wood;
    g.beginPath();
    g.moveTo(-0.68 * u, top);
    g.lineTo(0.68 * u, top);
    g.lineTo(0.78 * u, bottom);
    g.lineTo(-0.78 * u, bottom);
    g.closePath();
    g.fill();
    g.fillStyle = C.woodLip;
    g.beginPath();
    g.roundRect(-0.7 * u, top - 0.02 * u, 1.4 * u, 0.07 * u, 0.03 * u);
    g.fill();
    g.fillStyle = C.woodFoot;
    g.beginPath();
    g.roundRect(-0.82 * u, bottom - 0.06 * u, 1.64 * u, 0.06 * u, 0.02 * u);
    g.fill();
    const pw = 0.5 * u;
    const ph = 0.13 * u;
    const py = lerp(top, bottom, 0.53) - ph / 2;
    g.fillStyle = C.brass;
    g.beginPath();
    g.roundRect(-pw / 2, py, pw, ph, ph * 0.3);
    g.fill();
    g.fillStyle = C.brassInk;
    g.font = `600 ${Math.round(0.072 * u)}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('Sarajevo', 0, py + ph / 2 + 0.004 * u);
  }

  // --------------------------------------------------------------- app --

  NNApps.register({
    id: 'snowglobe',
    mount(el, ctx) {
      const { sound, store } = ctx;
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

      const root = document.createElement('div');
      root.style.cssText = `position:relative;width:100%;height:100%;overflow:hidden;background:${C.wall};font-family:${FONT};user-select:none;-webkit-user-select:none;touch-action:none;`;
      el.appendChild(root);
      on(root, 'contextmenu', (e) => e.preventDefault());

      const table = document.createElement('div');
      table.style.cssText = `position:absolute;left:0;right:0;bottom:0;background:${C.table};border-top:6px solid ${C.tableEdge};`;
      root.appendChild(table);
      const hint = document.createElement('div');
      hint.style.cssText = `position:absolute;left:50%;bottom:14px;transform:translateX(-50%);padding:7px 18px;border-radius:999px;background:#3e2415;color:#f6e7cf;font:600 18px ${FONT};pointer-events:none;transition:opacity .6s;white-space:nowrap;`;
      hint.textContent = 'Shake the globe';
      if (store.get('shaken', false) === true) hint.style.opacity = '0';
      root.appendChild(hint);

      let W = 0;
      let H = 0;
      let R = 0;
      let restX = 0;
      let restY = 0;
      let back = null;
      let front = null;
      let night = isNight();
      let flakes = [];

      // The globe's offset from its rest place, and its motion.
      const globe = { x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0 };
      let stir = 0; // how stirred up the water is
      let quietFor = 0; // seconds since anything stirred it
      let grab = null;
      let lastSwish = 0;

      const fc = ctx.kit.fitCanvas(root, (w, h) => {
        W = w;
        H = h;
        layout();
        draw(0);
        wake();
      });
      fc.canvas.style.position = 'absolute';
      fc.canvas.style.inset = '0';
      const g = fc.ctx;

      function paintImages() {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const s = 2 * R + 4;
        back = offscreen(s, s, dpr, (c) => {
          c.translate(R + 2, R + 2);
          paintBack(c, R, night);
        });
        front = offscreen(2 * R + 8, 2.2 * R + 12, dpr, (c) => {
          c.translate(R + 4, R + 4);
          paintFront(c, R);
        });
      }

      function seedFlakes() {
        const n = Math.round(clamp(260 * (R / 228) ** 2, 120, 320));
        const old = flakes;
        flakes = [];
        for (let i = 0; i < n; i++) {
          const r = rand(1.4, 3.4) * (R / 228);
          let x;
          let y;
          do {
            x = rand(-0.92, 0.92) * R;
            y = rand(-0.92, 0.3) * R;
          } while (Math.hypot(x, y) > R - 8);
          // On first open the snow is already falling.
          flakes.push({ x, y, vx: rand(-6, 6), vy: rand(10, 30), r, ph: rand(0, TAU), rest: false });
        }
        if (old.length) quietFor = 0;
      }

      function layout() {
        R = Math.round(clamp(Math.min(H * 0.38, W * 0.3), 90, 300));
        const tableH = Math.max(48, Math.round(H * 0.107));
        restX = W / 2;
        restY = H - tableH - 1.18 * R;
        table.style.height = `${tableH}px`;
        paintImages();
        seedFlakes();
      }

      // ---------------------------------------------------- drawing --

      function draw() {
        if (!W || !back) return;
        g.clearRect(0, 0, W, H);
        const gx = restX + globe.x;
        const gy = restY + globe.y;
        const ang = clamp(globe.x * 0.0016 + globe.vx * 0.00006, -0.2, 0.2);
        g.save();
        g.translate(gx, gy);
        g.rotate(ang);
        g.drawImage(back, -R - 2, -R - 2, 2 * R + 4, 2 * R + 4);
        g.save();
        g.beginPath();
        g.arc(0, 0, R - 1, 0, TAU);
        g.clip();
        g.fillStyle = C.snow;
        g.beginPath();
        for (const f of flakes) {
          g.moveTo(f.x + f.r, f.y);
          g.arc(f.x, f.y, f.r, 0, TAU);
        }
        g.fill();
        g.restore();
        g.drawImage(front, -R - 4, -R - 4, 2 * R + 8, 2.2 * R + 12);
        g.restore();
      }

      // ---------------------------------------------------- physics --

      let swirlT = 0;
      function step(dt) {
        // The globe: follows the finger, or springs back to its place.
        const pvx = globe.vx;
        const pvy = globe.vy;
        if (grab) {
          const nx = grab.tx;
          const ny = grab.ty;
          globe.vx = lerp(globe.vx, (nx - globe.x) / dt, 0.5);
          globe.vy = lerp(globe.vy, (ny - globe.y) / dt, 0.5);
          globe.x = nx;
          globe.y = ny;
        } else {
          globe.vx += (-170 * globe.x - 9 * globe.vx) * dt;
          globe.vy += (-170 * globe.y - 9 * globe.vy) * dt;
          globe.x += globe.vx * dt;
          globe.y += globe.vy * dt;
        }
        globe.ax = clamp((globe.vx - pvx) / dt, -30000, 30000);
        globe.ay = clamp((globe.vy - pvy) / dt, -30000, 30000);
        const accel = Math.hypot(globe.ax, globe.ay);
        const speed = Math.hypot(globe.vx, globe.vy);
        stir = Math.min(2.5, stir + (accel * 0.00006 + speed * 0.0004) * dt);
        stir *= Math.exp(-0.6 * dt);
        if (accel > 7000 && performance.now() - lastSwish > 260) {
          lastSwish = performance.now();
          sound.noise({ type: 'bandpass', freq: rand(450, 750), sweep: rand(1300, 1900), q: 0.8, dur: 0.24, vol: 0.05 });
        }
        if (stir > 0.5 && hint.style.opacity !== '0') {
          hint.style.opacity = '0';
          store.set('shaken', true);
        }

        swirlT += dt;
        const flow = stir * 260;
        const kx = 3.2 / R;
        let resting = 0;
        for (const f of flakes) {
          if (f.rest) {
            if (stir > 0.1 && Math.random() < stir * dt * 2.5) {
              f.rest = false;
              f.vy = -rand(60, 220) * Math.min(stir, 1.5) * (R / 228);
              f.vx = rand(-80, 80) * stir * (R / 228);
            } else {
              resting++;
              continue;
            }
          }
          const fall = ((55 + f.r * 14) * (R / 228)) / (1 + stir * 1.5);
          let ax = Math.sin(f.y * kx + swirlT * 1.3 + f.ph) * flow - globe.ax * 0.04;
          let ay = Math.cos(f.x * kx - swirlT * 1.1 + f.ph * 0.5) * flow + fall - globe.ay * 0.04;
          ax += Math.sin(swirlT * 0.9 + f.ph) * 6; // a gentle sway
          f.vx += ax * dt;
          f.vy += ay * dt;
          const drag = Math.exp(-2.4 * dt);
          f.vx *= drag;
          f.vy *= drag;
          f.x += f.vx * dt;
          f.y += f.vy * dt;
          const lim = R - 5 - f.r;
          const d = Math.hypot(f.x, f.y);
          if (d > lim) {
            const nx = f.x / d;
            const ny = f.y / d;
            f.x = nx * lim;
            f.y = ny * lim;
            const vn = f.vx * nx + f.vy * ny;
            if (vn > 0) {
              f.vx -= 1.3 * vn * nx;
              f.vy -= 1.3 * vn * ny;
            }
          }
          const floor = bankY(f.x / R) * R - f.r * 0.4;
          if (f.y > floor) {
            if (stir < 0.6 || f.vy < 40) {
              f.y = floor;
              f.vx = 0;
              f.vy = 0;
              f.rest = true;
              resting++;
            } else {
              f.y = floor;
              f.vy = -Math.abs(f.vy) * 0.3;
            }
          }
        }
        const moving = grab || speed > 2 || Math.hypot(globe.x, globe.y) > 0.4;
        if (moving || stir > 0.05) quietFor = 0;
        else quietFor += dt;
        // A flake stuck on the glass for long simply lands.
        if (quietFor > 30 && resting < flakes.length) {
          for (const f of flakes) {
            if (f.rest) continue;
            f.x = clamp(f.x, -0.85 * R, 0.85 * R);
            f.y = bankY(f.x / R) * R - f.r * 0.4;
            f.rest = true;
          }
          resting = flakes.length;
        }
        if (!moving && resting === flakes.length && stir < 0.02) {
          globe.x = 0;
          globe.y = 0;
          globe.vx = 0;
          globe.vy = 0;
          return false;
        }
        return true;
      }

      let raf = 0;
      let last = 0;
      function frame(t) {
        raf = 0;
        if (disposed || document.hidden) return;
        const dt = last ? clamp((t - last) / 1000, 0.001, 1 / 30) : 1 / 60;
        last = t;
        const going = step(dt);
        draw();
        if (going) raf = requestAnimationFrame(frame);
        else last = 0;
      }
      function wake() {
        if (raf || disposed || document.hidden || !W) return;
        last = 0;
        raf = requestAnimationFrame(frame);
      }

      // ---------------------------------------------------- touch --

      const local = (e) => {
        const r = root.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };
      on(root, 'pointerdown', (e) => {
        if (grab || !W) return;
        const p = local(e);
        grab = { id: e.pointerId, sx: p.x, sy: p.y, ox: globe.x, oy: globe.y, tx: globe.x, ty: globe.y, t: performance.now(), moved: 0 };
        try {
          root.setPointerCapture(e.pointerId);
        } catch {
          /* fine */
        }
        ctx.setBusy(true);
        wake();
      });
      on(root, 'pointermove', (e) => {
        if (!grab || e.pointerId !== grab.id) return;
        const p = local(e);
        const dx = p.x - grab.sx;
        const dy = p.y - grab.sy;
        grab.moved = Math.max(grab.moved, Math.hypot(dx, dy));
        // Heavy glass: it follows the finger, but less and less far.
        const soft = (v, m) => m * Math.tanh(v / m);
        grab.tx = soft(grab.ox + dx * 0.85, R * 0.42);
        grab.ty = clamp(soft(grab.oy + dy * 0.85, R * 0.3), -R * 0.3, 6);
      });
      const release = (e) => {
        if (!grab || e.pointerId !== grab.id) return;
        const tap = grab.moved < 12 && performance.now() - grab.t < 350;
        grab = null;
        ctx.setBusy(false);
        if (tap) {
          // A tap gives it a little shake and the glass rings.
          const dir = Math.random() < 0.5 ? -1 : 1;
          globe.vx += dir * rand(420, 560);
          globe.vy -= rand(120, 220);
          stir = Math.min(2.5, stir + 0.7);
          sound.chime(2349, { vol: 0.05, dur: 0.45, echo: 0.1 });
          sound.chime(3136, { vol: 0.025, dur: 0.35, when: 0.02, echo: 0.1 });
        }
        wake();
      };
      on(root, 'pointerup', release);
      on(root, 'pointercancel', release);
      on(root, 'lostpointercapture', release);

      // Day turns to night inside the globe too.
      const checkSky = () => {
        const n = isNight();
        if (n !== night && R) {
          night = n;
          paintImages();
          draw();
        }
        later(checkSky, 60000);
      };
      later(checkSky, 60000);

      on(document, 'visibilitychange', () => {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
        } else wake();
      });

      return () => {
        disposed = true;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        ac.abort();
        for (const id of timers) clearTimeout(id);
        timers.clear();
        ctx.setBusy(false);
        fc.dispose();
        root.remove();
      };
    },
  });
})();

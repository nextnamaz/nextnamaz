/*
 * Zip Zap, for the living-room catalog (Raspberry Pi touchscreen, 1024x600).
 *
 * A party made of tiny games. Each opens with one word in huge type ("Pop!",
 * "Catch!", "Hold!") and has to be done before the fuse along the top burns
 * down: about four seconds. Four hearts. Every five games it gets faster,
 * and every fifteenth game is a longer big one. Solo keeps a best score;
 * pass and play lets two to four people take turns, each playing until they
 * drop a heart, and ends with a ranking.
 *
 * The look is a flat, outlined, hand-inked comic: outlines wobble a little
 * and "boil" between two drawings, like a cartoon. Sprites are painted once
 * and copied, nothing uses shadowBlur or filters, and the animation loop runs
 * only while something moves.
 *
 * Every game below is one object: init, update, draw, the pointer handlers
 * and a bot that plays it through the same handlers (for testing only).
 */
(() => {
  'use strict';

  // ------------------------------------------------------------ basics --

  const VW = 1024;
  const VH = 600;
  const TAU = Math.PI * 2;
  const INK = '#2a2140';
  const PAPER = '#fff7e8';
  const LW = 5;
  const LIVES = 4;
  let FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rint = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const easeOut = (t) => 1 - (1 - clamp(t, 0, 1)) ** 3;
  const easeIn = (t) => clamp(t, 0, 1) ** 3;
  const easeBack = (t) => {
    const u = clamp(t, 0, 1) - 1;
    return 1 + 2.9 * u * u * u + 1.9 * u * u;
  };
  /** A damped wobble after an impact, for squash and stretch: 0 at rest. */
  const wob = (ms, f = 0.024, decay = 0.0065) => (ms < 0 ? 0 : Math.exp(-ms * decay) * Math.sin(ms * f));
  /** Bosnian counting: 1 pobjeda, 2-4 pobjede, 5+ pobjeda (11-14 count as 5+). */
  const plural = (n, one, few, many) => {
    const t = n % 10;
    const h = n % 100;
    return t === 1 && h !== 11 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
  };

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function angDiff(a, b) {
    let d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  /** n random points in a box, kept apart from each other where possible. */
  function place(n, x0, x1, y0, y1, minD) {
    const out = [];
    for (let tries = 0; out.length < n && tries < 5000; tries++) {
      const x = rnd(x0, x1);
      const y = rnd(y0, y1);
      const d = tries > 3000 ? minD * 0.75 : minD;
      if (out.every((p) => dist(p.x, p.y, x, y) >= d)) out.push({ x, y });
    }
    while (out.length < n) out.push({ x: rnd(x0, x1), y: rnd(y0, y1) });
    return out;
  }

  // ----------------------------------------------------------- colour --

  function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mix(a, b, t) {
    const x = rgb(a);
    const y = rgb(b);
    const c = (i) => Math.round(x[i] + (y[i] - x[i]) * t).toString(16).padStart(2, '0');
    return `#${c(0)}${c(1)}${c(2)}`;
  }
  const lum = (hex) => {
    const [r, g, b] = rgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  };

  // ---------------------------------------------------- inked drawing --
  // Shapes are lists of points, nudged a little and joined with smooth
  // curves, so every outline looks drawn by hand. wobSeed picks the nudge:
  // sprites get one per drawing, the rest change it a few times a second.

  let wobSeed = 0;
  const wobAmp = 1.15;
  const PT = new Float32Array(8192);
  const QT = new Float32Array(8192);
  let pn = 0;

  function pt(x, y) {
    if (pn >= 4096) return;
    PT[pn * 2] = x;
    PT[pn * 2 + 1] = y;
    pn++;
  }

  function addEllipse(cx, cy, rx, ry, rot = 0) {
    const n = clamp(Math.round((rx + ry) * 0.3), 10, 72);
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry;
      pt(cx + x * c - y * s, cy + x * s + y * c);
    }
  }

  /** Points from (x0, y0) towards (x1, y1), the end left out. */
  function addSeg(x0, y0, x1, y1, step = 14) {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 0; i < n; i++) pt(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
  }

  /** A closed polygon; sharp corners stay sharp (the corner point is doubled). */
  function addPoly(arr, sharp = true) {
    for (let i = 0; i < arr.length; i += 2) {
      const j = (i + 2) % arr.length;
      if (sharp) pt(arr[i], arr[i + 1]);
      addSeg(arr[i], arr[i + 1], arr[j], arr[j + 1]);
    }
  }

  function addRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    if (r < 2) {
      addPoly([x, y, x + w, y, x + w, y + h, x, y + h]);
      return;
    }
    const corners = [
      [x + w - r, y + r, -Math.PI / 2],
      [x + w - r, y + h - r, 0],
      [x + r, y + h - r, Math.PI / 2],
      [x + r, y + r, Math.PI],
    ];
    for (let k = 0; k < 4; k++) {
      const [cx, cy, a0] = corners[k];
      for (let i = 0; i <= 3; i++) {
        const a = a0 + (i / 3) * (Math.PI / 2);
        pt(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      const [nx, ny, na] = corners[(k + 1) % 4];
      const ex = cx + Math.cos(a0 + Math.PI / 2) * r;
      const ey = cy + Math.sin(a0 + Math.PI / 2) * r;
      const sx = nx + Math.cos(na) * r;
      const sy = ny + Math.sin(na) * r;
      const n = Math.floor(Math.hypot(sx - ex, sy - ey) / 16);
      for (let i = 1; i < n; i++) pt(ex + ((sx - ex) * i) / n, ey + ((sy - ey) * i) / n);
    }
  }

  function trace(g, closed) {
    const n = pn;
    if (n < 2) return;
    const s = wobSeed;
    for (let i = 0; i < n; i++) {
      QT[i * 2] = PT[i * 2] + wobAmp * Math.sin(i * 2.41 + s);
      QT[i * 2 + 1] = PT[i * 2 + 1] + wobAmp * Math.sin(i * 1.83 + s * 1.7 + 2);
    }
    const q = QT;
    if (closed) {
      g.moveTo((q[(n - 1) * 2] + q[0]) / 2, (q[(n - 1) * 2 + 1] + q[1]) / 2);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        g.quadraticCurveTo(q[i * 2], q[i * 2 + 1], (q[i * 2] + q[j * 2]) / 2, (q[i * 2 + 1] + q[j * 2 + 1]) / 2);
      }
      g.closePath();
    } else {
      g.moveTo(q[0], q[1]);
      for (let i = 1; i < n - 1; i++) {
        g.quadraticCurveTo(q[i * 2], q[i * 2 + 1], (q[i * 2] + q[i * 2 + 2]) / 2, (q[i * 2 + 1] + q[i * 2 + 3]) / 2);
      }
      g.lineTo(q[(n - 1) * 2], q[(n - 1) * 2 + 1]);
    }
  }

  function paint(g, fill, lw = LW, stroke = INK) {
    g.beginPath();
    trace(g, true);
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (lw) {
      g.lineWidth = lw;
      g.strokeStyle = stroke;
      g.lineJoin = 'round';
      g.stroke();
    }
  }

  /** Ellipse, circle, rounded rectangle and polygon, filled and inked. */
  function E(g, cx, cy, rx, ry, fill, lw = LW, rot = 0, stroke = INK) {
    pn = 0;
    addEllipse(cx, cy, rx, ry, rot);
    paint(g, fill, lw, stroke);
  }
  const C = (g, cx, cy, r, fill, lw = LW, stroke = INK) => E(g, cx, cy, r, r, fill, lw, 0, stroke);
  function R(g, x, y, w, h, r, fill, lw = LW, stroke = INK) {
    pn = 0;
    addRect(x, y, w, h, r);
    paint(g, fill, lw, stroke);
  }
  function P(g, arr, fill, lw = LW, sharp = true) {
    pn = 0;
    addPoly(arr, sharp);
    paint(g, fill, lw);
  }
  /** An open, smoothed line through the points. */
  function Ln(g, arr, lw = LW, col = INK) {
    pn = 0;
    for (let i = 0; i < arr.length; i += 2) pt(arr[i], arr[i + 1]);
    g.beginPath();
    trace(g, false);
    g.lineWidth = lw;
    g.strokeStyle = col;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.stroke();
  }
  /** A limb or rope: a thick ink line with a coloured one inside. */
  function limb(g, arr, w, col) {
    Ln(g, arr, w + LW * 2, INK);
    Ln(g, arr, w, col);
  }
  /** Overlapping circles inked as one shape (clouds, tree tops, bushes). */
  function blobs(g, list, fill, lw = LW) {
    for (const [x, y, r] of list) C(g, x, y, r + lw / 2, INK, 0);
    for (const [x, y, r] of list) C(g, x, y, r - lw / 2, fill, 0);
  }
  const shine = (g, x, y, rx, ry, rot = 0) => E(g, x, y, rx, ry, 'rgba(255,255,255,0.7)', 0, rot);
  const contact = (g, x, y, rx, ry) => E(g, x, y, rx, ry, 'rgba(42,33,64,0.2)', 0);

  function starPts(cx, cy, r1, r2, n = 5, rot = -Math.PI / 2) {
    const out = [];
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 ? r2 : r1;
      const a = rot + (i * Math.PI) / n;
      out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    return out;
  }
  function heartPts(cx, cy, s) {
    const out = [];
    for (let i = 0; i < 40; i++) {
      const t = (i / 40) * TAU;
      out.push(cx + 16 * Math.sin(t) ** 3 * s, cy - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * s);
    }
    return out;
  }

  // ---------------------------------------------------------- sprites --

  let RES = 1; // device pixels per design pixel
  let boil = 0; // which of the two drawings sprites show right now
  const cache = new Map();

  /**
   * A drawing painted once into canvases (two wobble variants that the
   * animation flips between), centred on (0, 0). key null: not kept.
   */
  function spr(key, w, h, draw, variants = 2) {
    if (key !== null) {
      const hit = cache.get(key);
      if (hit) return hit;
    }
    const pad = 10;
    const W2 = w + pad * 2;
    const H2 = h + pad * 2;
    const keep = wobSeed;
    let hash = 7;
    const k = key || 'x';
    for (let i = 0; i < k.length; i++) hash = (hash * 31 + k.charCodeAt(i)) % 997;
    const cs = [];
    for (let v = 0; v < variants; v++) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil(W2 * RES));
      c.height = Math.max(1, Math.ceil(H2 * RES));
      const g = c.getContext('2d');
      g.setTransform(RES, 0, 0, RES, (W2 / 2) * RES, (H2 / 2) * RES);
      wobSeed = hash + v * 3.7;
      draw(g);
      cs.push(c);
    }
    wobSeed = keep;
    const s = { c: cs, w: W2, h: H2 };
    if (key !== null) cache.set(key, s);
    return s;
  }

  function put(g, s, x, y, rot = 0, sx = 1, sy = 1) {
    const c = s.c[boil % s.c.length];
    if (!rot && sx === 1 && sy === 1) {
      g.drawImage(c, x - s.w / 2, y - s.h / 2, s.w, s.h);
      return;
    }
    g.save();
    g.translate(x, y);
    if (rot) g.rotate(rot);
    if (sx !== 1 || sy !== 1) g.scale(sx, sy);
    g.drawImage(c, -s.w / 2, -s.h / 2, s.w, s.h);
    g.restore();
  }

  let measureCtx = null;
  function measure(font, str) {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = font;
    return measureCtx.measureText(str).width;
  }

  /** Comic lettering: thick ink outline and a hard drop under it. */
  function txt(str, size, fill = '#ffffff', o = {}) {
    const lw = o.lw !== undefined ? o.lw : Math.max(4, Math.round(size * 0.15));
    const sh = o.sh !== undefined ? o.sh : Math.round(size * 0.07);
    const stroke = o.stroke || INK;
    const weight = o.weight || 600;
    const key = `T${str}|${size}|${fill}|${lw}|${sh}|${weight}|${stroke}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const font = `${weight} ${size}px ${FONT}`;
    const w = measure(font, str);
    return spr(
      key,
      w + lw + 4,
      size * 1.2 + lw + sh,
      (g) => {
        g.font = font;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        const y = size * 0.05 - sh / 2;
        if (sh) {
          g.fillStyle = stroke;
          if (lw) {
            g.strokeStyle = stroke;
            g.lineWidth = lw;
            g.strokeText(str, 0, y + sh);
          }
          g.fillText(str, 0, y + sh);
        }
        if (lw) {
          g.strokeStyle = stroke;
          g.lineWidth = lw;
          g.strokeText(str, 0, y);
        }
        g.fillStyle = fill;
        g.fillText(str, 0, y);
      },
      1,
    );
  }

  /** The largest lettering size up to max that fits in width. */
  function fitSize(str, max, width) {
    const w = measure(`600 100px ${FONT}`, str) / 100;
    return Math.max(24, Math.min(max, Math.floor(width / Math.max(0.1, w * 1.16))));
  }

  // ----------------------------------------------------- backgrounds --

  function seeded(seed) {
    let s = seed % 2147483647 || 1;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  }

  /** The game's colour and a flat print pattern over it, in one tint. */
  function paintPattern(g, pat, base) {
    g.fillStyle = base;
    g.fillRect(0, 0, VW, VH);
    const c = lum(base) > 0.62 ? mix(base, '#000000', 0.07) : mix(base, '#ffffff', 0.1);
    g.fillStyle = c;
    g.strokeStyle = c;
    g.lineCap = 'round';
    const r = seeded(base.length * 977 + pat.length * 131);
    g.beginPath();
    if (pat === 'dots') {
      for (let y = 18, row = 0; y < VH + 20; y += 34, row++) {
        for (let x = row % 2 ? 17 : 0; x < VW + 20; x += 34) {
          g.moveTo(x + 5, y);
          g.arc(x, y, 5, 0, TAU);
        }
      }
      g.fill();
    } else if (pat === 'stripes') {
      g.lineWidth = 20;
      for (let x = -VH; x < VW + 40; x += 56) {
        g.moveTo(x, VH + 20);
        g.lineTo(x + VH + 40, -20);
      }
      g.stroke();
    } else if (pat === 'checks') {
      for (let y = 0, row = 0; y < VH; y += 50, row++) {
        for (let x = row % 2 ? 50 : 0; x < VW; x += 100) g.rect(x, y, 50, 50);
      }
      g.fill();
    } else if (pat === 'zigzag') {
      g.lineWidth = 9;
      g.lineJoin = 'round';
      for (let y = 30; y < VH + 30; y += 58) {
        g.moveTo(-20, y);
        for (let x = -20; x < VW + 40; x += 40) g.lineTo(x + 20, y + ((x / 40) % 2 ? -12 : 12));
      }
      g.stroke();
    } else if (pat === 'rays') {
      for (let i = 0; i < 28; i += 2) {
        const a0 = (i / 28) * TAU;
        const a1 = ((i + 1) / 28) * TAU;
        g.moveTo(512, 320);
        g.lineTo(512 + Math.cos(a0) * 1300, 320 + Math.sin(a0) * 1300);
        g.lineTo(512 + Math.cos(a1) * 1300, 320 + Math.sin(a1) * 1300);
        g.closePath();
      }
      g.fill();
    } else if (pat === 'waves') {
      g.lineWidth = 7;
      for (let y = 20; y < VH + 30; y += 44) {
        g.moveTo(-10, y);
        for (let x = -10; x < VW + 30; x += 10) g.lineTo(x, y + Math.sin(x * 0.03 + y) * 8);
      }
      g.stroke();
    } else if (pat === 'stars') {
      for (let i = 0; i < 70; i++) {
        const x = r() * VW;
        const y = r() * VH;
        const s = 2 + r() * 5;
        g.moveTo(x, y - s * 2);
        g.lineTo(x + s * 0.5, y - s * 0.5);
        g.lineTo(x + s * 2, y);
        g.lineTo(x + s * 0.5, y + s * 0.5);
        g.lineTo(x, y + s * 2);
        g.lineTo(x - s * 0.5, y + s * 0.5);
        g.lineTo(x - s * 2, y);
        g.lineTo(x - s * 0.5, y - s * 0.5);
        g.closePath();
      }
      g.fill();
    } else if (pat === 'tiles') {
      g.lineWidth = 5;
      for (let x = 0; x < VW; x += 64) {
        g.moveTo(x, 0);
        g.lineTo(x, VH);
      }
      for (let y = 0; y < VH; y += 64) {
        g.moveTo(0, y);
        g.lineTo(VW, y);
      }
      g.stroke();
    } else if (pat === 'bricks') {
      g.lineWidth = 5;
      for (let y = 0, row = 0; y < VH; y += 40, row++) {
        g.moveTo(0, y);
        g.lineTo(VW, y);
        for (let x = row % 2 ? 40 : 0; x < VW; x += 80) {
          g.moveTo(x, y);
          g.lineTo(x, y + 40);
        }
      }
      g.stroke();
    } else if (pat === 'snow') {
      g.fillStyle = 'rgba(255,255,255,0.55)';
      for (let i = 0; i < 110; i++) {
        const x = r() * VW;
        const y = r() * VH;
        const s = 2 + r() * 5;
        g.moveTo(x + s, y);
        g.arc(x, y, s, 0, TAU);
      }
      g.fill();
    }
  }

  function ground(g, y, col) {
    pn = 0;
    addSeg(-20, y, VW + 20, y, 30);
    pt(VW + 20, y);
    pt(VW + 20, VH + 30);
    pt(-20, VH + 30);
    pt(-20, y);
    paint(g, col, LW);
  }

  function cloud(g, x, y, s, col = '#ffffff') {
    blobs(
      g,
      [
        [x - 62 * s, y + 8 * s, 38 * s],
        [x - 20 * s, y - 20 * s, 50 * s],
        [x + 34 * s, y - 12 * s, 44 * s],
        [x + 72 * s, y + 10 * s, 32 * s],
        [x + 4 * s, y + 18 * s, 44 * s],
      ],
      col,
    );
  }

  // -------------------------------------------------------------- art --

  const KIDS = [
    { skin: '#f7d3b1', shirt: '#ff5a5f', pants: '#3a4a8c', head: 'kufi', hat: '#ffffff' },
    { skin: '#c68a5e', shirt: '#ffd23f', pants: '#5b3a8c', head: 'hijab', hat: '#7b61ff' },
    { skin: '#e9b48c', shirt: '#3ddbb5', pants: '#2a4a6c', head: 'hair', hat: '#3b2a20' },
    { skin: '#8a5a3a', shirt: '#ff9f43', pants: '#33415c', head: 'hijab', hat: '#ff5a8a' },
    { skin: '#f0c8a0', shirt: '#4c8dff', pants: '#4a3a2c', head: 'hair', hat: '#5a3a1c' },
    { skin: '#b07850', shirt: '#7bd389', pants: '#3a3a6c', head: 'kufi', hat: '#2a2140' },
  ];

  function face(g, x, y, s, mood) {
    if (mood === 'joy') {
      Ln(g, [x - 15 * s, y - 1 * s, x - 10 * s, y - 7 * s, x - 5 * s, y - 1 * s], 3.5 * s);
      Ln(g, [x + 5 * s, y - 1 * s, x + 10 * s, y - 7 * s, x + 15 * s, y - 1 * s], 3.5 * s);
    } else {
      C(g, x - 10 * s, y - 4 * s, 4.2 * s, INK, 0);
      C(g, x + 10 * s, y - 4 * s, 4.2 * s, INK, 0);
      C(g, x - 11.5 * s, y - 5.5 * s, 1.4 * s, '#ffffff', 0);
      C(g, x + 8.5 * s, y - 5.5 * s, 1.4 * s, '#ffffff', 0);
    }
    if (mood === 'wow') E(g, x, y + 10 * s, 5 * s, 6.5 * s, '#9c3046', 3 * s);
    else if (mood === 'brr') Ln(g, [x - 9 * s, y + 10 * s, x - 4 * s, y + 7 * s, x, y + 10 * s, x + 4 * s, y + 7 * s, x + 9 * s, y + 10 * s], 3 * s);
    else if (mood === 'meh') Ln(g, [x - 7 * s, y + 10 * s, x + 7 * s, y + 9 * s], 3.5 * s);
    else Ln(g, [x - 9 * s, y + 6 * s, x, y + 12 * s, x + 9 * s, y + 6 * s], 3.5 * s);
    C(g, x - 19 * s, y + 5 * s, 5 * s, 'rgba(255,100,130,0.45)', 0);
    C(g, x + 19 * s, y + 5 * s, 5 * s, 'rgba(255,100,130,0.45)', 0);
  }

  /** A child, standing on (0, 0). */
  function artKid(g, k, arms = 'down', legs = 0, mood = 'happy') {
    const lx = legs ? 5 : 0;
    R(g, -20 - lx, -32, 16, 34, 6, k.pants, 4);
    R(g, 4 + lx, -32, 16, 34, 6, k.pants, 4);
    E(g, -13 - lx, 2, 13, 7, INK, 0);
    E(g, 13 + lx, 2, 13, 7, INK, 0);
    const hands = {
      down: [-40, -36, 40, -36],
      up: [-40, -36, 46, -150],
      out: [-76, -84, 76, -84],
      cheer: [-50, -150, 50, -150],
    }[arms] || [-40, -36, 40, -36];
    limb(g, [-24, -76, (hands[0] - 24) / 2, (hands[1] - 76) / 2 + 4, hands[0], hands[1]], 10, k.shirt);
    limb(g, [24, -76, (hands[2] + 24) / 2, (hands[3] - 76) / 2 + 4, hands[2], hands[3]], 10, k.shirt);
    C(g, hands[0], hands[1], 8, k.skin, 3.5);
    C(g, hands[2], hands[3], 8, k.skin, 3.5);
    R(g, -30, -90, 60, 64, 18, k.shirt);
    const hy = -124;
    if (k.head === 'hijab') {
      P(g, [-30, hy + 14, 30, hy + 14, 36, -80, -36, -80], k.hat, LW, false);
      E(g, 0, hy, 41, 43, k.hat);
      E(g, 0, hy + 3, 27, 30, k.skin, 4);
      face(g, 0, hy + 5, 0.85, mood);
    } else {
      C(g, 0, hy, 34, k.skin);
      if (k.head === 'kufi') {
        pn = 0;
        for (let i = 0; i <= 12; i++) {
          const a = Math.PI + (i / 12) * Math.PI;
          pt(Math.cos(a) * 27, hy - 20 + Math.sin(a) * 17);
        }
        paint(g, k.hat, 4);
      } else {
        pn = 0;
        for (let i = 0; i <= 14; i++) {
          const a = Math.PI * 1.02 + (i / 14) * Math.PI * 0.96;
          pt(Math.cos(a) * 37, hy + 2 + Math.sin(a) * 38);
        }
        pt(26, hy - 12);
        pt(12, hy - 18);
        pt(0, hy - 12);
        pt(-14, hy - 18);
        pt(-28, hy - 10);
        paint(g, k.hat, 4);
      }
      face(g, 0, hy + 6, 1, mood);
    }
  }
  const sKid = (ki, arms = 'down', legs = 0, mood = 'happy') =>
    spr(`kid${ki}${arms}${legs}${mood}`, 176, 236, (g) => {
      g.translate(0, 104);
      artKid(g, KIDS[ki], arms, legs, mood);
    });
  const putKid = (g, ki, x, feetY, arms, legs, mood, sc = 1, rot = 0) => put(g, sKid(ki, arms, legs, mood), x, feetY - 104 * sc, rot, sc, sc);

  function artCat(g, mood) {
    const c = '#ff9f43';
    const d = '#d9741c';
    limb(g, [44, -14, 84, -30, 86, -72, 66, -86], 12, c);
    E(g, 0, -48, 52, 50, c);
    Ln(g, [-30, -70, -20, -62], 4, d);
    Ln(g, [30, -70, 20, -62], 4, d);
    E(g, -22, -4, 17, 10, c, 4);
    E(g, 22, -4, 17, 10, c, 4);
    const hy = -118;
    P(g, [-46, hy - 6, -38, hy - 62, -8, hy - 38], c, LW);
    P(g, [46, hy - 6, 38, hy - 62, 8, hy - 38], c, LW);
    P(g, [-38, hy - 18, -34, hy - 48, -18, hy - 34], '#ffb3c7', 0);
    P(g, [38, hy - 18, 34, hy - 48, 18, hy - 34], '#ffb3c7', 0);
    E(g, 0, hy, 54, 44, c);
    Ln(g, [-8, hy - 42, -6, hy - 30], 4, d);
    Ln(g, [8, hy - 42, 6, hy - 30], 4, d);
    if (mood === 'joy') {
      Ln(g, [-26, hy - 4, -19, hy - 12, -12, hy - 4], 4);
      Ln(g, [12, hy - 4, 19, hy - 12, 26, hy - 4], 4);
    } else {
      E(g, -19, hy - 6, 10, 12, '#ffffff', 4);
      E(g, 19, hy - 6, 10, 12, '#ffffff', 4);
      C(g, -17, hy - 4, 5, INK, 0);
      C(g, 17, hy - 4, 5, INK, 0);
    }
    P(g, [-6, hy + 8, 6, hy + 8, 0, hy + 14], '#ff7096', 3);
    if (mood === 'meow') E(g, 0, hy + 24, 9, 8, '#9c3046', 3.5);
    else Ln(g, [-10, hy + 18, -5, hy + 22, 0, hy + 17, 5, hy + 22, 10, hy + 18], 3.5);
    Ln(g, [-26, hy + 12, -56, hy + 6], 2.5);
    Ln(g, [-26, hy + 18, -54, hy + 22], 2.5);
    Ln(g, [26, hy + 12, 56, hy + 6], 2.5);
    Ln(g, [26, hy + 18, 54, hy + 22], 2.5);
  }

  const BRIGHT = ['#ff5a5f', '#ffd23f', '#3ddbb5', '#4c8dff', '#ff9f43', '#7bd389', '#c58cff', '#ff7eb6'];

  const sBalloon = (col) =>
    spr(`balloon${col}`, 96, 126, (g) => {
      P(g, [-9, 63, 9, 63, 0, 51], col, 4);
      E(g, 0, 0, 44, 54, col);
      shine(g, -18, -22, 8, 15, 0.45);
    });
  const sHeart = (full) =>
    spr(`heart${full}`, 64, 58, (g) => {
      pn = 0;
      const h = heartPts(0, 2, 1.85);
      for (let i = 0; i < h.length; i += 2) pt(h[i], h[i + 1]);
      paint(g, full ? '#ff4d6d' : 'rgba(42,33,64,0.12)', full ? LW : 4);
      if (full) shine(g, -13, -8, 5, 8, 0.6);
    });
  const sStar = (col = '#ffd23f', r = 40) =>
    spr(`star${col}${r}`, r * 2 + 6, r * 2 + 6, (g) => {
      P(g, starPts(0, 2, r, r * 0.48), col, LW, false);
      shine(g, -r * 0.2, -r * 0.25, r * 0.12, r * 0.2, 0.5);
    });

  /** The flat starburst behind big words. */
  function burstPts(cx, cy, r1, r2, n) {
    const out = [];
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 ? r2 : r1;
      const a = (i * Math.PI) / n + (i % 4 === 1 ? 0.05 : 0);
      out.push(cx + Math.cos(a) * r * (i % 4 === 0 ? 1.08 : 1), cy + Math.sin(a) * r);
    }
    return out;
  }

  /** Shards and lines flying out of a pop. t: 0..1 */
  function burst(g, x, y, t, col) {
    g.save();
    g.globalAlpha = 1 - t;
    g.lineCap = 'round';
    g.lineWidth = 5;
    g.strokeStyle = INK;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2;
      const r1 = 34 + 50 * t;
      const r2 = 54 + 70 * t;
      g.moveTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
      g.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2);
    }
    g.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.6;
      const r = 20 + 90 * t;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r + 40 * t * t;
      P(g, [px - 9, py - 6, px + 9, py - 3, px - 2, py + 9], col, 3);
    }
    g.restore();
  }

  // ------------------------------------------------------------ sound --

  function makeSfx(snd) {
    const t = (o) => snd.tone(o);
    const n = (o) => snd.noise(o);
    return {
      pop: () => {
        n({ dur: 0.07, vol: 0.22, type: 'highpass', freq: 1800 });
        t({ freq: 620, glide: 1500, dur: 0.07, vol: 0.1, type: 'triangle', echo: 0.05 });
      },
      right: () => snd.chime(snd.penta(rint(5, 8), 67), { vol: 0.15, dur: 0.5 }),
      wrong: () => t({ freq: 196, type: 'triangle', dur: 0.25, vol: 0.14, echo: 0 }),
      whoosh: () => n({ dur: 0.28, vol: 0.12, type: 'bandpass', freq: 400, sweep: 2600, q: 0.8 }),
      thud: () => {
        t({ freq: 150, glide: 70, dur: 0.16, vol: 0.2, type: 'sine', echo: 0 });
        n({ dur: 0.08, vol: 0.1, type: 'lowpass', freq: 500 });
      },
      catch: () => {
        t({ freq: 180, glide: 110, dur: 0.12, vol: 0.16, type: 'sine', echo: 0 });
        snd.chime(snd.penta(7, 72), { vol: 0.12, dur: 0.4, when: 0.04 });
      },
      boing: () => t({ freq: 220, glide: 640, dur: 0.18, vol: 0.13, type: 'triangle', echo: 0.08 }),
      click: () => {
        n({ dur: 0.03, vol: 0.16, type: 'highpass', freq: 3000 });
        t({ freq: 1700, dur: 0.03, vol: 0.05, type: 'square', echo: 0 });
      },
      splash: () => n({ dur: 0.3, vol: 0.12, type: 'bandpass', freq: 1500, sweep: 500, q: 0.7 }),
      drip: () => t({ freq: 900, glide: 1700, dur: 0.06, vol: 0.05, type: 'sine', echo: 0.1 }),
      pour: () => n({ dur: 0.16, vol: 0.05, type: 'lowpass', freq: 1400 }),
      rustle: () => n({ dur: 0.18, vol: 0.11, type: 'bandpass', freq: 2600, q: 0.6 }),
      plop: () => t({ freq: 520, glide: 210, dur: 0.1, vol: 0.12, type: 'sine', echo: 0.05 }),
      buzz: () => t({ freq: 160, glide: 460, dur: 0.35, vol: 0.05, type: 'sawtooth', echo: 0 }),
      meow: () => {
        t({ freq: 650, glide: 950, dur: 0.14, vol: 0.07, type: 'triangle', echo: 0.05 });
        t({ freq: 950, glide: 560, dur: 0.2, vol: 0.07, type: 'triangle', when: 0.13, echo: 0.05 });
      },
      yum: () => snd.arp([2, 4, 7], { root: 67, gap: 0.08, vol: 0.12, dur: 0.4 }),
      squeak: () => t({ freq: rnd(1500, 1900), glide: 2400, dur: 0.05, vol: 0.025, type: 'sine', echo: 0 }),
      tink: () => snd.chime(1568, { vol: 0.1, dur: 0.4 }),
      whistle: (sec) => {
        t({ freq: 1250, glide: 1550, dur: sec, vol: 0.06, type: 'sine', attack: 0.05, echo: 0.1 });
        t({ freq: 1263, glide: 1566, dur: sec, vol: 0.035, type: 'sine', attack: 0.05, echo: 0 });
        n({ dur: sec, vol: 0.025, type: 'highpass', freq: 4000, attack: 0.05 });
      },
      door: () => {
        t({ freq: 110, glide: 60, dur: 0.2, vol: 0.22, type: 'sine', echo: 0 });
        n({ dur: 0.05, vol: 0.14, type: 'highpass', freq: 2500, when: 0.02 });
      },
      zip: () => n({ dur: 0.05, vol: 0.08, type: 'bandpass', freq: rnd(2600, 3400), q: 2 }),
      pump: (p) => {
        n({ dur: 0.12, vol: 0.1, type: 'lowpass', freq: 700 });
        t({ freq: 300 + 500 * p, dur: 0.08, vol: 0.06, type: 'triangle', echo: 0 });
      },
      blow: () => n({ dur: 0.35, vol: 0.09, type: 'bandpass', freq: 900, sweep: 2400, q: 0.6 }),
      puff: () => n({ dur: 0.22, vol: 0.09, type: 'lowpass', freq: 900, sweep: 300 }),
      plonk: () => {
        t({ freq: 320, glide: 160, dur: 0.12, vol: 0.14, type: 'triangle', echo: 0.05 });
        n({ dur: 0.06, vol: 0.06, type: 'lowpass', freq: 800 });
      },
      hum: (r) => t({ freq: 260 + r * 2.4, dur: 0.09, vol: 0.035, type: 'sine', echo: 0 }),
      whip: () => n({ dur: 0.1, vol: 0.08, type: 'bandpass', freq: 1800, sweep: 900, q: 1 }),
      // the run's own beats and stings
      beat: (i, lvl) => {
        const f = snd.penta(i ? 4 : 0, 60 + Math.min(12, lvl * 2));
        t({ freq: f, type: 'triangle', dur: 0.16, vol: 0.2, echo: 0.08 });
        n({ dur: 0.05, vol: 0.07, type: 'highpass', freq: 3500 });
      },
      go: () => {
        t({ freq: 300, glide: 950, type: 'triangle', dur: 0.2, vol: 0.13, echo: 0.1 });
        n({ dur: 0.14, vol: 0.08, type: 'bandpass', freq: 1800, q: 0.8 });
      },
      win: () => {
        snd.arp([0, 2, 4, 7], { root: 72, gap: 0.055, vol: 0.17, dur: 0.5 });
        t({ freq: 1046, type: 'sine', dur: 0.4, vol: 0.08, when: 0.22 });
      },
      fail: () => {
        t({ freq: 330, type: 'triangle', dur: 0.22, vol: 0.15, glide: 250, echo: 0 });
        t({ freq: 262, type: 'triangle', dur: 0.42, vol: 0.13, glide: 175, when: 0.18, echo: 0 });
        n({ dur: 0.15, vol: 0.07, type: 'lowpass', freq: 400 });
      },
      faster: () => {
        n({ dur: 0.5, vol: 0.09, type: 'bandpass', freq: 500, sweep: 4200, q: 0.7 });
        t({ freq: 220, glide: 1100, type: 'triangle', dur: 0.45, vol: 0.08, echo: 0 });
        snd.arp([0, 1, 2, 3, 4, 5, 7], { root: 72, gap: 0.04, vol: 0.11, dur: 0.4, when: 0.28 });
      },
      big: () => {
        for (let i = 0; i < 11; i++) n({ dur: 0.05, vol: 0.05 + i * 0.006, type: 'bandpass', freq: 700, q: 0.9, when: i * 0.05 });
        snd.arp([0, 4, 7], { root: 60, gap: 0.02, vol: 0.14, dur: 0.9, when: 0.58 });
      },
      tick: (hi) => t({ freq: hi ? 1480 : 1100, dur: 0.04, vol: 0.05, type: 'triangle', echo: 0 }),
      fizz: () => n({ dur: 0.25, vol: 0.08, type: 'highpass', freq: 3000, sweep: 800 }),
      cheer: () => snd.arp([0, 2, 4, 5, 7, 9, 11], { root: 67, gap: 0.07, vol: 0.16, dur: 0.8 }),
    };
  }

  // ------------------------------------------------------------- bots --
  // Test-only autoplay: a queue of pointer actions fed to the game's own
  // handlers, one per frame, so a bot win goes through the real input code.

  const BOT_ID = 99;
  function botBusy(G, dt) {
    const b = G.s.bot || (G.s.bot = { q: [], wait: 0 });
    if (b.wait > 0) {
      b.wait -= dt;
      return true;
    }
    const a = b.q.shift();
    if (!a) return false;
    const d = G.def;
    if (a[0] === 'd' && d.down) d.down(G, BOT_ID, a[1], a[2]);
    else if (a[0] === 'm' && d.move) d.move(G, BOT_ID, a[1], a[2]);
    else if (a[0] === 'u' && d.up) d.up(G, BOT_ID, a[1], a[2]);
    else if (a[0] === 'w') b.wait = a[1];
    return true;
  }
  function botTap(G, x, y, wait = 0) {
    G.s.bot.q.push(['d', x, y], ['u', x, y]);
    if (wait) G.s.bot.q.push(['w', wait]);
  }
  function botDrag(G, x0, y0, x1, y1, steps = 6, wait = 0) {
    const q = G.s.bot.q;
    q.push(['d', x0, y0]);
    for (let i = 1; i <= steps; i++) q.push(['m', lerp(x0, x1, i / steps), lerp(y0, y1, i / steps)]);
    q.push(['u', x1, y1]);
    if (wait) q.push(['w', wait]);
  }

  // ------------------------------------------------------------ games --
  // G: { lvl, spd, big, T (fuse ms), t (ms played), s (state), fx (sounds),
  //      live, done, win(), fail() }. kind 'do' fails when the fuse ends;
  // 'survive' wins when it ends.

  const GAMES = [];
  const game = (def) => GAMES.push(def);

  // Pop! -----------------------------------------------------------------
  game({
    id: 'pop',
    cmd: 'Pucaj!',
    bg: '#4cc3f0',
    pat: 'dots',
    dur: 4.6,
    kind: 'do',
    big: true,
    scenery(g) {
      cloud(g, 190, 160, 0.9);
      cloud(g, 840, 520, 0.8);
    },
    init(G) {
      const n = G.big ? 10 : 4 + Math.min(3, Math.floor(G.lvl / 2));
      const pts = place(n, 130, 894, 210, 490, G.big ? 118 : 150);
      const cols = shuffle(BRIGHT);
      G.s.b = pts.map((p, i) => ({ x: p.x, y: p.y, vx: rnd(25, 55) * G.spd * (Math.random() < 0.5 ? -1 : 1), ph: rnd(0, TAU), col: cols[i % cols.length], gone: 0, by: 0 }));
      G.s.left = n;
    },
    update(G, dt) {
      const k = dt / 1000;
      for (const b of G.s.b) {
        if (b.gone) {
          b.gone += dt;
          continue;
        }
        b.x += b.vx * k;
        if (b.x < 110) b.vx = Math.abs(b.vx);
        if (b.x > 914) b.vx = -Math.abs(b.vx);
        b.ph += k * 2 * G.spd;
      }
    },
    draw(g, G) {
      for (const b of G.s.b) {
        const y = b.y + Math.sin(b.ph) * 18;
        if (!b.gone) {
          const sw = Math.sin(b.ph * 1.3) * 10;
          Ln(g, [b.x, y + 62, b.x + sw * 0.5, y + 94, b.x - sw, y + 128], 3);
          put(g, sBalloon(b.col), b.x, y, Math.sin(b.ph) * 0.06);
        } else if (b.gone < 340) burst(g, b.x, b.by, b.gone / 340, b.col);
      }
    },
    down(G, id, x, y) {
      let hit = null;
      let bd = 80;
      for (const b of G.s.b) {
        if (b.gone) continue;
        const d = dist(x, y, b.x, b.y + Math.sin(b.ph) * 18);
        if (d < bd) {
          bd = d;
          hit = b;
        }
      }
      if (!hit) return;
      hit.by = hit.y + Math.sin(hit.ph) * 18;
      hit.gone = 1;
      G.s.left--;
      G.fx.pop();
      if (!G.s.left) G.win();
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const b = G.s.b.find((o) => !o.gone);
      if (b) botTap(G, b.x, b.y + Math.sin(b.ph) * 18, 140);
    },
  });

  // Catch! ---------------------------------------------------------------
  const sApple = () =>
    spr('apple', 66, 72, (g) => {
      Ln(g, [2, -26, 5, -36], 5, '#6b4226');
      E(g, 16, -32, 13, 7, '#4cbf56', 4, -0.4);
      pn = 0;
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * TAU;
        const r = 30 - 5 * Math.max(0, -Math.sin(a)) * Math.max(0, Math.cos(a * 2) * 1.2);
        pt(Math.cos(a) * r * 1.02, 4 + Math.sin(a) * r);
      }
      paint(g, '#ff4b4b');
      shine(g, -12, -6, 6, 10, 0.4);
    });
  const sBasket = () =>
    spr('basket', 190, 90, (g) => {
      P(g, [-88, -30, 88, -30, 66, 42, -66, 42], '#d58a43');
      for (let i = -3; i <= 3; i++) Ln(g, [i * 24, -26, i * 18, 38], 3.5, '#9c5a22');
      Ln(g, [-80, -4, 80, -4], 3.5, '#9c5a22');
      Ln(g, [-74, 18, 74, 18], 3.5, '#9c5a22');
      R(g, -96, -40, 192, 20, 10, '#b86f2c');
    });
  function catchSpawn(G) {
    const s = G.s;
    let x = rnd(140, 884);
    for (let i = 0; i < 20 && Math.abs(x - s.bx) < 230; i++) x = rnd(140, 884);
    s.apple = { x, y: 150, vy: 0, vx: G.lvl >= 3 ? rnd(-70, 70) : 0, hang: rnd(380, 820) / G.spd, st: 'hang', rot: 0, t: 0 };
  }
  game({
    id: 'catch',
    cmd: 'Uhvati!',
    bg: '#86cf5a',
    pat: 'stripes',
    dur: 4.8,
    kind: 'do',
    big: true,
    scenery(g) {
      ground(g, 562, '#5aa83d');
      limb(g, [40, 120, 300, 104, 560, 118, 800, 102, 1000, 114], 14, '#8a5a3a');
      for (let i = 0; i < 15; i++) E(g, 70 + i * 64, 106 + (i % 2 ? -20 : 20), 26, 13, i % 3 ? '#3fa34d' : '#56c15e', 4, i % 2 ? -0.5 : 0.5);
    },
    init(G) {
      const s = G.s;
      s.bx = 512;
      s.tx = 512;
      s.need = G.big ? 3 : 1;
      s.got = 0;
      s.inB = [];
      s.next = 0;
      catchSpawn(G);
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.bx += (s.tx - s.bx) * Math.min(1, k * 16);
      const a = s.apple;
      if (!a) {
        s.next -= dt;
        if (s.next <= 0 && !G.done) catchSpawn(G);
        return;
      }
      a.t += dt;
      if (a.st === 'hang') {
        a.rot = Math.sin(a.t * 0.03) * 0.25 * Math.min(1, a.t / 300);
        if (a.t > a.hang && !G.done) a.st = 'fall';
      } else if (a.st === 'fall') {
        const prev = a.y;
        a.vy += 560 * G.spd * k;
        a.y += a.vy * k;
        a.x = clamp(a.x + a.vx * k, 60, 964);
        a.rot += k * 3;
        if (prev < 500 && a.y >= 500 && Math.abs(a.x - s.bx) < 84) {
          s.inB.push(clamp(a.x - s.bx, -50, 50));
          s.apple = null;
          s.got++;
          G.fx.catch();
          if (s.got >= s.need) G.win();
          else s.next = 260;
        } else if (a.y >= 540) {
          a.y = 540;
          a.st = 'ground';
          G.fx.thud();
          G.fail();
        }
      }
    },
    draw(g, G) {
      const s = G.s;
      const a = s.apple;
      if (a && a.st === 'hang') Ln(g, [a.x, 112, a.x, a.y - 30], 4, '#6b4226');
      contact(g, s.bx, 566, 86, 10);
      for (const off of s.inB) put(g, sApple(), s.bx + off, 498, 0, 0.85, 0.85);
      put(g, sBasket(), s.bx, 530);
      if (a) put(g, sApple(), a.x, a.y, a.rot);
    },
    down(G, id, x) {
      G.s.tx = clamp(x, 95, 929);
    },
    move(G, id, x) {
      G.s.tx = clamp(x, 95, 929);
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      if (G.s.apple) G.def.move(G, BOT_ID, G.s.apple.x, 500);
    },
  });

  // Swipe! (shoo the fly off the cake) -----------------------------------
  const sFly = (f) =>
    spr(`fly${f}`, 96, 80, (g) => {
      const a = f ? 0.9 : 0.35;
      E(g, -22, -16, 22, 12, 'rgba(255,255,255,0.85)', 3.5, -a);
      E(g, 22, -16, 22, 12, 'rgba(255,255,255,0.85)', 3.5, a);
      E(g, 0, 8, 24, 22, '#3d3a5c');
      Ln(g, [-14, 16, 14, 16], 3, '#6a6690');
      C(g, -10, -2, 10, '#ffffff', 3.5);
      C(g, 10, -2, 10, '#ffffff', 3.5);
      C(g, -8, 0, 4.5, INK, 0);
      C(g, 12, 0, 4.5, INK, 0);
      Ln(g, [-6, 16, 0, 19, 6, 16], 3, '#ffffff');
    });
  game({
    id: 'shoo',
    cmd: 'Otjeraj!',
    bg: '#ff8fb1',
    pat: 'checks',
    dur: 4.6,
    kind: 'do',
    scenery(g) {
      R(g, 120, 478, 784, 34, 10, '#c97b4a');
      R(g, 170, 510, 26, 100, 6, '#a8613a');
      R(g, 828, 510, 26, 100, 6, '#a8613a');
      E(g, 512, 474, 180, 22, '#ffffff');
      R(g, 382, 340, 260, 132, 22, '#ffe0a8');
      Ln(g, [390, 410, 634, 410], 5, '#ff8fb1');
      pn = 0;
      addRect(376, 318, 272, 52, 24);
      paint(g, '#ff5e9c');
      for (let i = 0; i < 6; i++) E(g, 400 + i * 45, 370 + (i % 2) * 8, 13, 18 + (i % 3) * 5, '#ff5e9c', 0);
      Ln(g, [376, 344, 386, 384, 400, 368, 420, 392, 442, 372, 466, 386, 490, 370, 514, 392, 540, 372, 564, 388, 586, 370, 610, 390, 632, 370, 646, 350], LW);
      const sp = ['#ffd23f', '#4cc3f0', '#ffffff', '#7bd389'];
      for (let i = 0; i < 12; i++) R(g, 396 + i * 20, 328 + (i % 3) * 9, 10, 5, 2, sp[i % 4], 0);
      E(g, 512, 300, 24, 22, '#ff3b4f');
      P(g, [500, 284, 512, 270, 524, 284, 512, 290], '#4cbf56', 3.5);
    },
    init(G) {
      const s = G.s;
      s.fx = 512;
      s.fy = 230;
      s.a = rnd(0, TAU);
      s.gone = false;
      s.vx = 0;
      s.vy = 0;
      s.time = 0;
      s.last = new Map();
      s.trails = new Map();
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += k;
      if (!s.gone) {
        const t = s.time * G.spd;
        const tx = 512 + Math.sin(t * 1.6 + s.a) * 210 + Math.sin(t * 4.3) * 40;
        const ty = 240 + Math.sin(t * 2.2 + s.a * 2) * 70 + Math.cos(t * 5.1) * 22;
        s.fx += (tx - s.fx) * Math.min(1, k * 6);
        s.fy += (ty - s.fy) * Math.min(1, k * 6);
      } else {
        s.fx += s.vx * k;
        s.fy += s.vy * k;
      }
    },
    draw(g, G) {
      const s = G.s;
      const now = performance.now();
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (const tr of s.trails.values()) {
        while (tr.length && now - tr[0].t > 180) tr.shift();
        if (tr.length < 2) continue;
        g.strokeStyle = 'rgba(255,255,255,0.8)';
        g.lineWidth = 14;
        g.beginPath();
        g.moveTo(tr[0].x, tr[0].y);
        for (const p of tr) g.lineTo(p.x, p.y);
        g.stroke();
      }
      const f = Math.floor(now / 40) % 2;
      put(g, sFly(f), s.fx, s.fy, s.gone ? Math.atan2(s.vy, s.vx) * 0.3 : Math.sin(s.time * 9) * 0.12);
      if (s.gone) {
        Ln(g, [s.fx - s.vx * 0.06, s.fy - s.vy * 0.06, s.fx - s.vx * 0.12, s.fy - s.vy * 0.12], 4, '#ffffff');
      }
    },
    down(G, id, x, y) {
      const t = performance.now();
      G.s.last.set(id, { x, y, t });
      G.s.trails.set(id, [{ x, y, t }]);
    },
    move(G, id, x, y) {
      const s = G.s;
      const p = s.last.get(id);
      if (!p) return;
      const now = performance.now();
      const len = dist(p.x, p.y, x, y);
      const speed = len / Math.max(1, now - p.t);
      const tr = s.trails.get(id);
      if (tr) tr.push({ x, y, t: now });
      if (!s.gone && len > 6 && speed > 0.3 && segDist(s.fx, s.fy, p.x, p.y, x, y) < 95) {
        s.gone = true;
        s.vx = ((x - p.x) / len) * 1200;
        s.vy = ((y - p.y) / len) * 1200 - 260;
        G.fx.whoosh();
        G.fx.buzz();
        G.win();
      }
      s.last.set(id, { x, y, t: now });
    },
    up(G, id) {
      G.s.last.delete(id);
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const s = G.s;
      if (!s.gone) botDrag(G, s.fx - 150, s.fy + 20, s.fx + 150, s.fy - 20, 3, 60);
    },
  });

  // Water! ---------------------------------------------------------------
  const CANX = 330;
  const CANY = 250;
  const sCan = () =>
    spr('can', 280, 170, (g) => {
      limb(g, [-56, -30, -70, -70, -20, -84, 10, -48], 8, '#2f7fd0');
      P(g, [40, -6, 116, -54, 124, -42, 52, 22], '#3d9be9', LW);
      E(g, 120, -48, 9, 16, '#2f7fd0', 4, -0.6);
      R(g, -64, -48, 124, 96, 20, '#3d9be9');
      Ln(g, [-50, -30, 46, -30], 4, '#2f7fd0');
      shine(g, -40, -10, 8, 22, 0);
    });
  game({
    id: 'water',
    cmd: 'Zalij!',
    bg: '#ffd23f',
    pat: 'rays',
    dur: 4.3,
    kind: 'do',
    hold: true,
    scenery(g) {
      R(g, -20, 548, 1064, 80, 0, '#e0a35a');
      C(g, 900, 170, 46, '#ff9f43');
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        Ln(g, [900 + Math.cos(a) * 62, 170 + Math.sin(a) * 62, 900 + Math.cos(a) * 82, 170 + Math.sin(a) * 82], 6);
      }
    },
    init(G) {
      const s = G.s;
      s.g = 0;
      s.tilt = 0;
      s.hold = new Set();
      s.drops = [];
      s.acc = 0;
      s.need = 1350;
      s.bloom = 0;
      s.snd = 0;
      s.time = 0;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += dt;
      const want = s.hold.size && !G.done ? 1 : 0;
      s.tilt += (want - s.tilt) * Math.min(1, k * 9);
      if (s.tilt > 0.55 && !G.done) {
        s.acc += dt;
        while (s.acc > 40) {
          s.acc -= 40;
          const a = s.tilt * 0.75;
          const lx = 124;
          const ly = -50;
          s.drops.push({ x: CANX + lx * Math.cos(a) - ly * Math.sin(a), y: CANY + lx * Math.sin(a) + ly * Math.cos(a), vx: rnd(110, 170), vy: rnd(-20, 50) });
        }
        s.g += dt / s.need;
        s.snd -= dt;
        if (s.snd <= 0) {
          s.snd = 150;
          G.fx.pour();
        }
        if (s.g >= 1) {
          s.g = 1;
          G.fx.yum();
          G.win();
        }
      }
      if (G.done === 'win') s.bloom = Math.min(1, s.bloom + k * 3.5);
      for (let i = s.drops.length - 1; i >= 0; i--) {
        const d = s.drops[i];
        d.vy += 1400 * k;
        d.x += d.vx * k;
        d.y += d.vy * k;
        if (d.y > 452) s.drops.splice(i, 1);
      }
    },
    draw(g, G) {
      const s = G.s;
      const gx = 600;
      const soil = 456;
      P(g, [gx - 80, 466, gx + 80, 466, gx + 62, 560, gx - 62, 560], '#d9663b');
      R(g, gx - 92, 446, 184, 30, 9, '#e87a4c');
      E(g, gx, 456, 76, 10, '#6b3f2a', 4);
      const gr = easeOut(Math.min(1, s.g * 1.1));
      const h = 26 + 180 * gr;
      if (s.g > 0.02) {
        limb(g, [gx, soil, gx - 10, soil - h * 0.5, gx + 4, soil - h], 7, '#4cbf56');
        if (s.g > 0.25) E(g, gx - 34, soil - h * 0.32, 30 * Math.min(1, (s.g - 0.25) * 5), 13, '#56c15e', 4, -0.5);
        if (s.g > 0.45) E(g, gx + 32, soil - h * 0.56, 30 * Math.min(1, (s.g - 0.45) * 5), 13, '#56c15e', 4, 0.5);
        const fy = soil - h - 10;
        if (s.bloom > 0) {
          const r = 24 * easeBack(s.bloom);
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU + 0.3;
            C(g, gx + 4 + Math.cos(a) * r * 1.1, fy + Math.sin(a) * r * 1.1, r * 0.8, '#ff5e8a');
          }
          C(g, gx + 4, fy, 16 * easeBack(s.bloom), '#ffd23f');
        } else if (s.g > 0.7) E(g, gx + 4, fy, 13, 18, '#ff5e8a', 4);
      } else {
        E(g, gx - 8, soil - 10, 10, 6, '#4cbf56', 3.5, -0.5);
        E(g, gx + 8, soil - 10, 10, 6, '#4cbf56', 3.5, 0.5);
      }
      g.fillStyle = '#3d9be9';
      g.strokeStyle = INK;
      g.lineWidth = 3;
      g.beginPath();
      for (const d of s.drops) {
        g.moveTo(d.x + 6, d.y);
        g.arc(d.x, d.y, 6, 0, TAU);
      }
      g.fill();
      g.stroke();
      put(g, sCan(), CANX, CANY, s.tilt * 0.75);
      if (!s.hold.size && !G.done) {
        const p = (s.time % 900) / 900;
        g.globalAlpha = 1 - p;
        C(g, CANX, CANY, 70 + p * 40, null, 5);
        g.globalAlpha = 1;
      }
    },
    down(G, id) {
      G.s.hold.add(id);
    },
    up(G, id) {
      G.s.hold.delete(id);
    },
    bot(G) {
      G.def.down(G, BOT_ID, 400, 300);
    },
  });

  // Tap the odd one! -----------------------------------------------------
  function shapePts(shape, r) {
    switch (shape) {
      case 'square':
        return [-r * 0.82, -r * 0.82, r * 0.82, -r * 0.82, r * 0.82, r * 0.82, -r * 0.82, r * 0.82];
      case 'triangle':
        return [0, -r, r * 0.98, r * 0.78, -r * 0.98, r * 0.78];
      case 'star':
        return starPts(0, 4, r * 1.05, r * 0.5);
      case 'heart':
        return heartPts(0, 2, r / 16);
      case 'diamond':
        return [0, -r * 1.05, r * 0.78, 0, 0, r * 1.05, -r * 0.78, 0];
      case 'arrow':
        return [-r, -r * 0.3, r * 0.1, -r * 0.3, r * 0.1, -r * 0.8, r, 0, r * 0.1, r * 0.8, r * 0.1, r * 0.3, -r, r * 0.3];
      default:
        return null;
    }
  }
  const sShape = (shape, col, r = 40) =>
    spr(`shape${shape}${col}${r}`, r * 2.3, r * 2.3, (g) => {
      const pts = shapePts(shape, r);
      if (pts) P(g, pts, col, LW, shape !== 'heart');
      else C(g, 0, 0, r, col);
      if (shape === 'triangle') shine(g, -r * 0.12, r * 0.05, r * 0.09, r * 0.16, 0.5);
      else if (shape !== 'arrow') shine(g, -r * 0.35, -r * 0.3, r * 0.12, r * 0.2, 0.6);
    });
  const sTile = (col = PAPER) => spr(`tile${col}`, 124, 124, (g) => R(g, -60, -60, 120, 120, 22, col));
  game({
    id: 'odd',
    cmd: 'Nađi uljeza!',
    bg: '#b58cff',
    pat: 'zigzag',
    dur: 4.3,
    kind: 'do',
    init(G) {
      const s = G.s;
      const shapes = ['circle', 'square', 'triangle', 'star', 'heart', 'diamond'];
      const cols = ['#ff5a5f', '#ffd23f', '#3ddbb5', '#4c8dff', '#ff9f43', '#7bd389'];
      const pairs = [
        ['#ff5a5f', '#4c8dff'],
        ['#ffd23f', '#9b6bff'],
        ['#7bd389', '#ff5a5f'],
        ['#ff9f43', '#4c8dff'],
        ['#3ddbb5', '#ff5aa8'],
        ['#4c8dff', '#ffd23f'],
      ];
      const oi = rint(0, 8);
      s.items = [];
      const mode = G.lvl < 2 ? 'colour' : G.lvl < 4 ? 'shape' : 'arrow';
      const [c1, c2] = mode === 'colour' ? shuffle(pick(pairs)) : shuffle(cols);
      const [s1, s2] = shuffle(shapes);
      const dir = rint(0, 3);
      for (let i = 0; i < 9; i++) {
        const odd = i === oi;
        const it = { x: 512 + ((i % 3) - 1) * 150, y: 335 + (Math.floor(i / 3) - 1) * 138, odd, rot: 0 };
        if (mode === 'colour') Object.assign(it, { shape: s1, col: odd ? c2 : c1 });
        else if (mode === 'shape') Object.assign(it, { shape: odd ? s2 : s1, col: c1 });
        else Object.assign(it, { shape: 'arrow', col: c1, rot: ((odd ? dir + 2 : dir) * Math.PI) / 2 });
        s.items.push(it);
      }
      s.oi = oi;
      s.pick = -1;
      s.pt = 0;
    },
    update(G, dt) {
      G.s.pt += dt;
    },
    draw(g, G) {
      const s = G.s;
      s.items.forEach((it, i) => {
        let x = it.x;
        let y = it.y;
        let sc = 1;
        if (i === s.pick && it.odd) {
          y -= Math.abs(Math.sin(s.pt * 0.012)) * 18;
          sc = 1.1;
        } else if (i === s.pick) x += Math.sin(s.pt * 0.08) * 8 * Math.max(0, 1 - s.pt / 500);
        put(g, sTile(), x, y, 0, sc, sc);
        put(g, sShape(it.shape, it.col), x, y, it.rot, sc, sc);
      });
      if (s.pick >= 0 && !s.items[s.pick].odd) {
        const o = s.items[s.oi];
        g.save();
        g.setLineDash([12, 10]);
        C(g, o.x, o.y, 82, null, 6);
        g.restore();
      }
    },
    down(G, id, x, y) {
      const s = G.s;
      const i = s.items.findIndex((it) => Math.abs(x - it.x) < 68 && Math.abs(y - it.y) < 66);
      if (i < 0) return;
      s.pick = i;
      s.pt = 0;
      if (s.items[i].odd) {
        G.fx.right();
        G.win();
      } else {
        G.fx.wrong();
        G.fail();
      }
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const o = G.s.items[G.s.oi];
      botTap(G, o.x, o.y, 400);
    },
  });

  // Stop on green! -------------------------------------------------------
  const DIALX = 512;
  const DIALY = 340;
  const sArrow = () =>
    spr('dialArrow', 380, 60, (g) => {
      P(g, [-30, -10, 120, -10, 120, -24, 176, 0, 120, 24, 120, 10, -30, 10], '#ff4d4d');
      C(g, 0, 0, 24, '#ffd23f');
      C(g, 0, 0, 8, INK, 0);
    });
  game({
    id: 'dial',
    cmd: 'Zaustavi na zelenom!',
    bg: '#ff8552',
    pat: 'rays',
    dur: 4.6,
    kind: 'do',
    init(G) {
      const s = G.s;
      s.hw = Math.max(0.22, 0.42 - 0.03 * G.lvl);
      s.gc = rnd(0, TAU);
      s.a = s.gc + Math.PI + rnd(-0.8, 0.8);
      s.w = (3.2 + 0.32 * G.lvl) * (Math.random() < 0.5 ? 1 : -1);
      s.stop = false;
      s.ok = false;
      s.st = 0;
      const gc = s.gc;
      const hw = s.hw;
      s.face = spr(null, 420, 420, (g) => {
        C(g, 0, 0, 200, PAPER, 7);
        C(g, 0, 0, 176, '#ffe9c4', 4);
        pn = 0;
        pt(0, 0);
        for (let i = 0; i <= 10; i++) {
          const a = gc - hw + (i / 10) * hw * 2;
          pt(Math.cos(a) * 176, Math.sin(a) * 176);
        }
        paint(g, '#3ccf6e', 5);
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * TAU;
          const r1 = i % 2 ? 182 : 176;
          Ln(g, [Math.cos(a) * r1, Math.sin(a) * r1, Math.cos(a) * 194, Math.sin(a) * 194], i % 2 ? 3 : 5);
        }
        P(g, starPts(Math.cos(gc) * 130, Math.sin(gc) * 130, 22, 10), '#ffffff', 4, false);
      });
    },
    update(G, dt) {
      const s = G.s;
      if (!s.stop) s.a += (s.w * dt) / 1000;
      else s.st += dt;
    },
    draw(g, G) {
      const s = G.s;
      put(g, s.face, DIALX, DIALY);
      let a = s.a;
      if (s.stop && !s.ok) a += wob(s.st, 0.05, 0.008) * 0.12;
      put(g, sArrow(), DIALX, DIALY, a);
      if (s.stop && s.ok) {
        const t = Math.min(1, s.st / 400);
        for (let i = 0; i < 5; i++) {
          const b = s.gc + (i - 2) * 0.35;
          put(g, sStar('#ffd23f', 18), DIALX + Math.cos(b) * (200 + 50 * t), DIALY + Math.sin(b) * (200 + 50 * t), t * 2, 0.6 + t * 0.6, 0.6 + t * 0.6);
        }
      }
    },
    down(G) {
      const s = G.s;
      if (s.stop) return;
      s.stop = true;
      s.st = 0;
      s.ok = Math.abs(angDiff(s.a, s.gc)) <= s.hw + 0.05;
      if (s.ok) {
        G.fx.right();
        G.win();
      } else {
        G.fx.wrong();
        G.fail();
      }
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      if (Math.abs(angDiff(G.s.a, G.s.gc)) < G.s.hw * 0.5) botTap(G, 512, 340);
    },
  });

  // Connect! -------------------------------------------------------------
  game({
    id: 'connect',
    cmd: 'Spoji!',
    bg: '#3ddbb5',
    pat: 'dots',
    dur: 4.6,
    kind: 'do',
    big: true,
    init(G) {
      const s = G.s;
      const n = G.big ? 3 : G.lvl >= 2 ? 2 : 1;
      const cols = shuffle(['#ff5a5f', '#4c8dff', '#ffd23f', '#c58cff']).slice(0, n);
      s.dots = [];
      if (n === 1) {
        s.dots.push({ x: rnd(150, 320), y: rnd(190, 500), p: 0, col: cols[0] });
        s.dots.push({ x: rnd(704, 874), y: rnd(190, 500), p: 0, col: cols[0] });
      } else {
        let pts = null;
        for (let tries = 0; tries < 30; tries++) {
          pts = place(n * 2, 140, 884, 180, 510, 190);
          let ok = true;
          for (let i = 0; i < n; i++) if (dist(pts[i * 2].x, pts[i * 2].y, pts[i * 2 + 1].x, pts[i * 2 + 1].y) < 280) ok = false;
          if (ok) break;
        }
        pts.forEach((p, i) => s.dots.push({ x: p.x, y: p.y, p: i >> 1, col: cols[i >> 1] }));
      }
      s.n = n;
      s.done = new Array(n).fill(false);
      s.lines = [];
      s.drag = null;
      s.snap = null;
      s.time = 0;
    },
    update(G, dt) {
      const s = G.s;
      s.time += dt;
      if (s.snap) {
        s.snap.t += dt;
        if (s.snap.t > 200) s.snap = null;
      }
    },
    draw(g, G) {
      const s = G.s;
      const line = (ax, ay, bx, by, col) => {
        Ln(g, [ax, ay, (ax + bx) / 2, (ay + by) / 2, bx, by], 24, INK);
        Ln(g, [ax, ay, (ax + bx) / 2, (ay + by) / 2, bx, by], 13, col);
      };
      g.save();
      g.setLineDash([4, 18]);
      g.lineCap = 'round';
      g.lineWidth = 8;
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.beginPath();
      for (let i = 0; i < s.n; i++) {
        if (s.done[i]) continue;
        const [a, b] = s.dots.filter((d) => d.p === i);
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
      }
      g.stroke();
      g.restore();
      for (const l of s.lines) line(l.a.x, l.a.y, l.b.x, l.b.y, l.col);
      if (s.drag) line(s.drag.from.x, s.drag.from.y, s.drag.x, s.drag.y, s.drag.from.col);
      if (s.snap) {
        const t = easeOut(s.snap.t / 200);
        line(s.snap.from.x, s.snap.from.y, lerp(s.snap.x, s.snap.from.x, t), lerp(s.snap.y, s.snap.from.y, t), s.snap.from.col);
      }
      for (const d of s.dots) {
        const on = s.done[d.p];
        put(g, sDot(d.col, on), d.x, d.y);
        if (s.drag && s.drag.from.p === d.p && s.drag.from !== d) {
          const p = (s.time % 700) / 700;
          g.save();
          g.globalAlpha = 1 - p;
          g.setLineDash([10, 8]);
          C(g, d.x, d.y, 54 + p * 26, null, 5);
          g.restore();
        }
      }
    },
    down(G, id, x, y) {
      const s = G.s;
      if (s.drag) return;
      const d = s.dots.find((o) => !s.done[o.p] && dist(x, y, o.x, o.y) < 64);
      if (d) s.drag = { id, from: d, x, y };
    },
    move(G, id, x, y) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      s.drag.x = x;
      s.drag.y = y;
      connectTry(G, x, y, 48);
    },
    up(G, id, x, y) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      if (!connectTry(G, x, y, 70)) {
        s.snap = { from: s.drag.from, x: s.drag.x, y: s.drag.y, t: 0 };
        s.drag = null;
      }
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const s = G.s;
      const i = s.done.indexOf(false);
      if (i < 0) return;
      const [a, b] = s.dots.filter((d) => d.p === i);
      botDrag(G, a.x, a.y, b.x, b.y, 6, 80);
    },
  });
  const sDot = (col, on) =>
    spr(`dot${col}${on}`, 100, 100, (g) => {
      C(g, 0, 0, 44, col);
      shine(g, -18, -18, 6, 10, 0.6);
      face(g, 0, 4, 1, on ? 'joy' : 'happy');
    });
  function connectTry(G, x, y, r) {
    const s = G.s;
    const from = s.drag.from;
    const to = s.dots.find((o) => o !== from && o.p === from.p && dist(x, y, o.x, o.y) < r);
    if (!to) return false;
    s.done[from.p] = true;
    s.lines.push({ a: from, b: to, col: from.col });
    s.drag = null;
    G.fx.right();
    if (s.done.every(Boolean)) G.win();
    return true;
  }

  // Keep dry! ------------------------------------------------------------
  const sUmbrella = () =>
    spr('umbrella', 230, 150, (g) => {
      Ln(g, [0, -50, 0, 52, 4, 62, 14, 64, 20, 54], 6);
      pn = 0;
      for (let i = 0; i <= 16; i++) {
        const a = Math.PI + (i / 16) * Math.PI;
        pt(Math.cos(a) * 106, -6 + Math.sin(a) * 66);
      }
      for (let i = 0; i < 3; i++) {
        const x0 = 106 - (i * 212) / 3;
        const x1 = 106 - ((i + 1) * 212) / 3;
        for (let j = 1; j < 6; j++) {
          const x = lerp(x0, x1, j / 6);
          pt(x, -6 + Math.sin((j / 6) * Math.PI) * 12);
        }
      }
      paint(g, '#ff5a5f');
      P(g, [-36, -60, 0, -72, 36, -60, 32, -2, 0, 4, -32, -2], '#ffffff', 4, false);
      C(g, 0, -74, 6, INK, 0);
    });
  game({
    id: 'rain',
    cmd: 'Drži kišobran!',
    bg: '#6c8fd1',
    pat: 'stripes',
    dur: 4.6,
    kind: 'survive',
    scenery(g) {
      ground(g, 548, '#5b9a4a');
      for (let i = 0; i < 6; i++) cloud(g, 150 + i * 150, 136 + (i % 2) * 14, 1.05, '#e4eaf5');
    },
    init(G) {
      const s = G.s;
      s.kx = rnd(380, 640);
      s.dir = Math.random() < 0.5 ? -1 : 1;
      s.ks = 70 + 12 * G.lvl;
      s.turn = rnd(700, 1400);
      s.ux = s.kx;
      s.tx = s.kx;
      s.drops = [];
      s.splash = [];
      s.acc = 0;
      s.walk = 0;
      s.ki = rint(0, KIDS.length - 1);
      s.rate = 8 + 2 * G.lvl;
      for (let i = 0; i < 9; i++) {
        let x = rnd(110, 914);
        if (Math.abs(x - s.kx) < 150) x = s.kx + (x < s.kx ? -150 : 150);
        s.drops.push({ x: clamp(x, 110, 914), y: rnd(190, 470), vy: rnd(380, 460) * Math.sqrt(G.spd) });
      }
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      if (G.done !== 'fail') {
        s.kx += s.dir * s.ks * k;
        s.walk += dt;
        s.turn -= dt;
        if (s.kx < 170) s.dir = 1;
        else if (s.kx > 854) s.dir = -1;
        else if (s.turn <= 0) {
          s.dir *= -1;
          s.turn = rnd(700, 1500);
        }
      }
      s.ux += (s.tx - s.ux) * Math.min(1, k * 18);
      if (!G.done) {
        s.acc += k * s.rate;
        while (s.acc >= 1) {
          s.acc -= 1;
          const near = Math.random() < 0.55;
          s.drops.push({ x: near ? s.kx + rnd(-50, 50) : rnd(110, 914), y: rnd(170, 200), vy: rnd(380, 460) * Math.sqrt(G.spd) });
        }
      }
      for (let i = s.drops.length - 1; i >= 0; i--) {
        const d = s.drops[i];
        const prev = d.y;
        d.y += d.vy * k;
        if (prev < 330 && d.y >= 330 && Math.abs(d.x - s.ux) < 104) {
          s.splash.push({ x: d.x, y: 318 + Math.abs(d.x - s.ux) * 0.25, t: 0 });
          s.drops.splice(i, 1);
        } else if (d.y >= 396 && Math.abs(d.x - s.kx) < 36 && !G.done) {
          s.drops.splice(i, 1);
          s.splash.push({ x: d.x, y: d.y, t: 0 });
          G.fx.splash();
          G.fail();
        } else if (d.y >= 548) {
          s.drops.splice(i, 1);
          s.splash.push({ x: d.x, y: 548, t: 0 });
        }
      }
      for (let i = s.splash.length - 1; i >= 0; i--) {
        s.splash[i].t += dt;
        if (s.splash[i].t > 260) s.splash.splice(i, 1);
      }
    },
    draw(g, G) {
      const s = G.s;
      g.strokeStyle = INK;
      g.fillStyle = '#bfe3ff';
      g.lineWidth = 3;
      g.beginPath();
      for (const d of s.drops) {
        g.moveTo(d.x, d.y - 18);
        g.quadraticCurveTo(d.x + 11, d.y + 2, d.x, d.y + 8);
        g.quadraticCurveTo(d.x - 11, d.y + 2, d.x, d.y - 18);
      }
      g.fill();
      g.stroke();
      g.lineCap = 'round';
      g.beginPath();
      for (const p of s.splash) {
        const r = 6 + p.t * 0.06;
        g.moveTo(p.x - r, p.y - r * 0.4);
        g.lineTo(p.x - r * 1.5, p.y - r);
        g.moveTo(p.x + r, p.y - r * 0.4);
        g.lineTo(p.x + r * 1.5, p.y - r);
      }
      g.stroke();
      const wet = G.done === 'fail';
      putKid(g, s.ki, s.kx, 548, 'down', wet ? 0 : Math.floor(s.walk / 160) % 2, wet ? 'brr' : 'happy', 0.92);
      if (wet) {
        for (let i = 0; i < 3; i++) Ln(g, [s.kx - 30 + i * 30, 380, s.kx - 30 + i * 30, 392], 4, '#4c8dff');
      }
      put(g, sUmbrella(), s.ux, 330);
    },
    down(G, id, x) {
      G.s.tx = clamp(x, 110, 914);
    },
    move(G, id, x) {
      G.s.tx = clamp(x, 110, 914);
    },
    bot(G) {
      G.def.move(G, BOT_ID, G.s.kx + G.s.dir * 10, 330);
    },
  });

  // Count! ---------------------------------------------------------------
  const sBubble = () => spr('numBubble', 136, 136, (g) => C(g, 0, 0, 62, PAPER, 6));
  game({
    id: 'count',
    cmd: 'Prebroj!',
    bg: '#5631a8',
    pat: 'stars',
    dur: 4.8,
    kind: 'do',
    init(G) {
      const s = G.s;
      const max = Math.min(8, 5 + Math.floor(G.lvl / 2));
      const n = rint(3, max);
      s.n = n;
      s.stars = place(n, 150, 874, 140, 360, 118).map((p) => ({ x: p.x, y: p.y, ph: rnd(0, TAU) }));
      const opts = new Set([n]);
      while (opts.size < 3) {
        const v = n + pick([-2, -1, 1, 2]);
        if (v >= 1) opts.add(v);
      }
      s.opts = shuffle([...opts]).map((v, i) => ({ v, x: 512 + (i - 1) * 210, y: 488 }));
      s.pick = null;
      s.pt = 0;
      s.time = 0;
    },
    update(G, dt) {
      G.s.time += dt;
      G.s.pt += dt;
    },
    draw(g, G) {
      const s = G.s;
      for (const st of s.stars) {
        const sc = 1 + Math.sin(s.time * 0.004 + st.ph) * 0.07;
        put(g, sStar('#ffd23f', 42), st.x, st.y, Math.sin(s.time * 0.002 + st.ph) * 0.15, sc, sc);
      }
      for (const o of s.opts) {
        let x = o.x;
        let y = o.y;
        let sc = 1;
        if (o === s.pick) {
          if (o.v === s.n) {
            sc = 1 + 0.18 * Math.max(0, 1 - s.pt / 300);
            y -= 10;
          } else x += Math.sin(s.pt * 0.08) * 9 * Math.max(0, 1 - s.pt / 500);
        }
        const right = s.pick && s.pick.v !== s.n && o.v === s.n;
        put(g, right ? spr('numBubbleOk', 136, 136, (c) => C(c, 0, 0, 62, '#7bd389', 6)) : sBubble(), x, y, 0, sc, sc);
        put(g, txt(String(o.v), 76, INK, { lw: 0, sh: 0 }), x, y, 0, sc, sc);
      }
    },
    down(G, id, x, y) {
      const s = G.s;
      if (s.pick) return;
      const o = s.opts.find((p) => dist(x, y, p.x, p.y) < 70);
      if (!o) return;
      s.pick = o;
      s.pt = 0;
      if (o.v === s.n) {
        G.fx.right();
        G.win();
      } else {
        G.fx.wrong();
        G.fail();
      }
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const o = G.s.opts.find((p) => p.v === G.s.n);
      botTap(G, o.x, o.y, 500);
    },
  });

  // Shake! (figs off the tree) -------------------------------------------
  const FIGS = [
    [-110, -20],
    [-60, -70],
    [10, -96],
    [80, -62],
    [126, -6],
    [-128, 40],
    [-40, 10],
    [44, 20],
    [104, 54],
    [-80, 70],
  ];
  const sCrown = () =>
    spr('treeCrown', 420, 340, (g) =>
      blobs(
        g,
        [
          [-120, 10, 70],
          [-60, -60, 80],
          [30, -80, 80],
          [110, -20, 76],
          [90, 60, 64],
          [-10, 40, 90],
          [-100, 70, 56],
        ],
        '#3fa34d',
      ),
    );
  const sFig = () =>
    spr('fig', 44, 52, (g) => {
      Ln(g, [0, -16, 2, -24], 4, '#5b3a1c');
      pn = 0;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        const r = 16 + 4 * Math.max(0, Math.sin(a));
        pt(Math.cos(a) * r * (0.9 - 0.25 * Math.max(0, -Math.sin(a))), 4 + Math.sin(a) * r);
      }
      paint(g, '#8e44ad', 4);
      shine(g, -6, 0, 3.5, 6, 0.3);
    });
  game({
    id: 'shake',
    cmd: 'Tresi!',
    bg: '#f2b950',
    pat: 'dots',
    dur: 4.6,
    kind: 'do',
    big: true,
    scenery(g) {
      ground(g, 540, '#9ccc65');
      P(g, [300, 548, 740, 548, 790, 590, 250, 590], '#ff5a5f', 4, true);
      for (let i = 0; i < 7; i++) Ln(g, [320 + i * 64, 550, 300 + i * 72, 588], 4, '#ffffff');
    },
    init(G) {
      const s = G.s;
      s.need = G.big ? 6 : 3 + (G.lvl >= 4 ? 1 : 0);
      s.figs = shuffle(FIGS).slice(0, Math.max(s.need + 2, 7)).map(([x, y]) => ({ x, y, on: true }));
      s.tilt = 0;
      s.vel = 0;
      s.fall = [];
      s.landed = [];
      s.got = 0;
      s.p = new Map();
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.vel += (-70 * s.tilt - 7 * s.vel) * k;
      s.tilt += s.vel * k;
      for (let i = s.fall.length - 1; i >= 0; i--) {
        const f = s.fall[i];
        f.vy += 1600 * k;
        f.x += f.vx * k;
        f.y += f.vy * k;
        f.rot += f.vr * k;
        if (f.y >= 556) {
          f.y = 556;
          s.fall.splice(i, 1);
          s.landed.push(f);
          s.got++;
          G.fx.plop();
          if (s.got >= s.need) G.win();
        }
      }
    },
    draw(g, G) {
      const s = G.s;
      for (const f of s.landed) put(g, sFig(), f.x, f.y, f.rot);
      g.save();
      g.translate(512, 548);
      g.rotate(s.tilt * 0.35);
      P(g, [-34, 0, -22, -200, 22, -200, 34, 0], '#8a5a3a');
      Ln(g, [-8, -60, -4, -120], 4, '#6b4226');
      g.rotate(s.tilt * 0.65);
      put(g, sCrown(), 0, -290);
      for (const f of s.figs) if (f.on) put(g, sFig(), f.x, -290 + f.y);
      g.restore();
      for (const f of s.fall) put(g, sFig(), f.x, f.y, f.rot);
    },
    down(G, id, x) {
      G.s.p.set(id, { x, dir: 0, acc: 0 });
    },
    move(G, id, x) {
      const s = G.s;
      const p = s.p.get(id);
      if (!p) return;
      const dx = x - p.x;
      p.x = x;
      if (!dx) return;
      const d = Math.sign(dx);
      if (d !== p.dir) {
        if (p.dir !== 0 && p.acc > 40) shakeTree(G, d);
        p.dir = d;
        p.acc = 0;
      }
      p.acc += Math.abs(dx);
      if (p.acc > 150) {
        shakeTree(G, d);
        p.acc = 0;
      }
    },
    up(G, id) {
      G.s.p.delete(id);
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const q = G.s.bot.q;
      q.push(['d', 420, 300]);
      for (let i = 0; i < 6; i++) q.push(['m', i % 2 ? 420 : 600, 300], ['w', 60]);
      q.push(['u', 420, 300], ['w', 200]);
    },
  });
  function shakeTree(G, d) {
    const s = G.s;
    s.vel += d * 1.6;
    G.fx.rustle();
    const on = s.figs.filter((f) => f.on);
    if (!on.length || s.got + s.fall.length >= s.need + 1) return;
    const f = pick(on);
    f.on = false;
    const a = s.tilt;
    const lx = f.x;
    const ly = -290 + f.y;
    s.fall.push({ x: 512 + lx * Math.cos(a) - ly * Math.sin(a), y: 548 + lx * Math.sin(a) + ly * Math.cos(a), vx: rnd(-60, 60), vy: -80, rot: 0, vr: rnd(-4, 4) });
  }

  // Feed! (the cat) ------------------------------------------------------
  const sCat = (mood) =>
    spr(`cat${mood}`, 200, 200, (g) => {
      g.translate(0, 90);
      artCat(g, mood);
    });
  const sBowl = () =>
    spr('bowl', 150, 70, (g) => {
      for (let i = 0; i < 6; i++) C(g, -40 + i * 16, -14 - (i % 2) * 6, 10, '#a0522d', 3.5);
      pn = 0;
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * Math.PI;
        pt(Math.cos(a) * 66, -12 + Math.sin(a) * 40);
      }
      paint(g, '#4c8dff');
      Ln(g, [-60, 4, 60, 4], 4, '#ffffff');
      R(g, -70, -18, 140, 12, 6, '#6fa6ff', 4);
    });
  const sThink = () =>
    spr('thinkFish', 120, 100, (g) => {
      C(g, -44, 36, 7, PAPER, 4);
      C(g, -30, 22, 10, PAPER, 4);
      E(g, 10, -6, 50, 36, PAPER);
      E(g, 4, -6, 22, 13, '#4cc3f0', 4);
      P(g, [24, -6, 40, -18, 40, 6], '#4cc3f0', 4);
      C(g, -8, -9, 2.5, INK, 0);
    });
  game({
    id: 'feed',
    cmd: 'Nahrani!',
    bg: '#ffb38a',
    pat: 'checks',
    dur: 4.4,
    kind: 'do',
    scenery(g) {
      R(g, -20, 520, 1064, 100, 0, '#d98b5f');
      for (let x = 0; x < VW; x += 90) Ln(g, [x, 524, x - 30, 600], 4, '#c47447');
    },
    init(G) {
      const s = G.s;
      s.cx = 770;
      s.cdir = -1;
      s.walk = G.lvl >= 3;
      s.bx = 230;
      s.by = 490;
      s.drag = null;
      s.fed = 0;
      s.meow = 250;
      s.time = 0;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += dt;
      if (s.walk && !s.fed) {
        s.cx += s.cdir * 45 * G.spd * k;
        if (s.cx < 620) s.cdir = 1;
        if (s.cx > 880) s.cdir = -1;
      }
      if (!s.fed && !G.done) {
        s.meow -= dt;
        if (s.meow <= 0) {
          s.meow = 1600;
          G.fx.meow();
        }
      }
      if (s.fed) s.fed += dt;
    },
    draw(g, G) {
      const s = G.s;
      contact(g, s.cx, 530, 80, 12);
      put(g, sCat(s.fed ? 'joy' : 'meow'), s.cx, 440, Math.sin(s.time * 0.004) * 0.03);
      if (!s.fed) put(g, sThink(), s.cx - 100, 270 + Math.sin(s.time * 0.005) * 6);
      else {
        for (let i = 0; i < 3; i++) {
          const t = ((s.fed + i * 260) % 900) / 900;
          g.globalAlpha = 1 - t;
          put(g, sHeart(true), s.cx - 30 + i * 30, 330 - t * 90, 0, 0.55, 0.55);
          g.globalAlpha = 1;
        }
      }
      contact(g, s.bx, s.by + 30, 64, 8);
      if (!s.drag && !s.fed && G.live) {
        const p = (s.time % 800) / 800;
        g.save();
        g.globalAlpha = 1 - p;
        g.setLineDash([10, 8]);
        E(g, s.bx, s.by - 4, 86 + p * 26, 52 + p * 20, null, 5);
        g.restore();
      }
      put(g, sBowl(), s.bx, s.by, 0, s.drag ? 1.08 : 1, s.drag ? 1.08 : 1);
    },
    down(G, id, x, y) {
      const s = G.s;
      if (s.fed || s.drag) return;
      if (dist(x, y, s.bx, s.by) < 100) s.drag = { id, dx: s.bx - x, dy: s.by - y };
    },
    move(G, id, x, y) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      s.bx = clamp(x + s.drag.dx, 70, 954);
      s.by = clamp(y + s.drag.dy, 180, 540);
      feedTry(G);
    },
    up(G, id) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      feedTry(G);
      s.drag = null;
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      botDrag(G, G.s.bx, G.s.by, G.s.cx, 500, 6, 100);
    },
  });
  function feedTry(G) {
    const s = G.s;
    if (s.fed || dist(s.bx, s.by, s.cx, 505) > 120) return;
    s.fed = 1;
    s.drag = null;
    s.bx = s.cx;
    s.by = 512;
    G.fx.yum();
    G.win();
  }

  // Pair up! (shoes) -----------------------------------------------------
  const sShoe = (col) =>
    spr(`shoe${col}`, 124, 74, (g) => {
      R(g, -56, 10, 112, 18, 9, '#ffffff');
      P(g, [-54, 12, -52, -22, -22, -28, -4, -10, 30, -8, 54, 4, 54, 12], col, LW, false);
      Ln(g, [-30, -18, -10, -16], 3.5, '#ffffff');
      Ln(g, [-26, -8, -4, -6], 3.5, '#ffffff');
      E(g, 38, 2, 12, 6, 'rgba(255,255,255,0.5)', 0);
    });
  game({
    id: 'shoes',
    cmd: 'Nađi par!',
    bg: '#8fe0ff',
    pat: 'checks',
    dur: 5.4,
    kind: 'do',
    big: true,
    scenery(g) {
      R(g, -20, 512, 1064, 110, 0, '#d9a066');
      R(g, 212, 522, 600, 62, 18, '#5c6bc0');
      Ln(g, [232, 540, 792, 540], 3, '#8f9ae0');
    },
    init(G) {
      const s = G.s;
      const n = G.big ? 4 : G.lvl >= 3 ? 3 : 2;
      const cols = shuffle(['#ff5a5f', '#ffd23f', '#4c8dff', '#7bd389']).slice(0, n);
      const pts = place(n * 2, 130, 894, 170, 430, 130);
      s.shoes = pts.map((p, i) => ({ x: p.x, y: p.y, pair: i >> 1, side: i & 1, col: cols[i >> 1], done: false, rot: rnd(-0.35, 0.35), tx: 0, ty: 0 }));
      s.drag = null;
      s.paired = 0;
      s.n = n;
    },
    update(G, dt) {
      const k = Math.min(1, (dt / 1000) * 12);
      for (const sh of G.s.shoes) {
        if (!sh.done) continue;
        sh.x += (sh.tx - sh.x) * k;
        sh.y += (sh.ty - sh.y) * k;
        sh.rot += (0 - sh.rot) * k;
      }
    },
    draw(g, G) {
      const dr = G.s.drag;
      if (dr) {
        const mate = G.s.shoes.find((o) => o !== dr.sh && o.pair === dr.sh.pair);
        const p = (performance.now() % 700) / 700;
        g.save();
        g.globalAlpha = 1 - p;
        g.setLineDash([10, 8]);
        C(g, mate.x, mate.y, 60 + p * 24, null, 5);
        g.restore();
      }
      for (const sh of G.s.shoes) {
        const lift = G.s.drag && G.s.drag.sh === sh ? 1.1 : 1;
        put(g, sShoe(sh.col), sh.x, sh.y, sh.rot, (sh.side ? -1 : 1) * lift, lift);
      }
    },
    down(G, id, x, y) {
      const s = G.s;
      if (s.drag) return;
      for (let i = s.shoes.length - 1; i >= 0; i--) {
        const sh = s.shoes[i];
        if (sh.done || dist(x, y, sh.x, sh.y) > 72) continue;
        s.shoes.splice(i, 1);
        s.shoes.push(sh);
        s.drag = { id, sh, dx: sh.x - x, dy: sh.y - y };
        sh.rot = 0;
        G.fx.click();
        return;
      }
    },
    move(G, id, x, y) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      s.drag.sh.x = clamp(x + s.drag.dx, 50, 974);
      s.drag.sh.y = clamp(y + s.drag.dy, 130, 560);
      shoeTry(G, 72);
    },
    up(G, id) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      if (!shoeTry(G, 100)) s.drag = null;
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const a = G.s.shoes.find((o) => !o.done);
      if (!a) return;
      const b = G.s.shoes.find((o) => o !== a && o.pair === a.pair);
      botDrag(G, a.x, a.y, b.x, b.y, 5, 80);
    },
  });
  function shoeTry(G, r) {
    const s = G.s;
    const sh = s.drag.sh;
    const mate = s.shoes.find((o) => o !== sh && o.pair === sh.pair);
    if (!mate || dist(sh.x, sh.y, mate.x, mate.y) > r) return false;
    const slot = s.paired++;
    const gap = s.n <= 3 ? 170 : 130;
    const cx = 512 + (slot - (s.n - 1) / 2) * gap;
    for (const o of [sh, mate]) {
      o.done = true;
      o.tx = cx + (o.side ? 30 : -30);
      o.ty = 548;
    }
    s.drag = null;
    G.fx.right();
    if (s.paired >= s.n) G.win();
    return true;
  }

  // Lights off! ----------------------------------------------------------
  const sLamp = (on, cheeky) =>
    spr(`lamp${on}${cheeky}`, 120, 120, (g) => {
      C(g, 0, 26, 20, on ? '#ffe45c' : '#8b87a6', 4);
      if (on) {
        for (let i = 0; i < 5; i++) {
          const a = Math.PI * 0.15 + (i / 4) * Math.PI * 0.7;
          Ln(g, [Math.cos(a) * 29, 26 + Math.sin(a) * 29, Math.cos(a) * 39, 26 + Math.sin(a) * 39], 4);
        }
        if (cheeky) {
          C(g, -6, 24, 2.5, INK, 0);
          C(g, 6, 24, 2.5, INK, 0);
          Ln(g, [-5, 32, 0, 35, 5, 32], 2.5);
        }
      }
      P(g, [-20, -30, 20, -30, 46, 14, -46, 14], on ? '#ff9f43' : '#6d5a8c', LW, false);
      R(g, -8, -40, 16, 12, 4, '#c0c7d6', 4);
    });
  game({
    id: 'lamps',
    cmd: 'Ugasi svjetla!',
    bg: '#3c2f5c',
    pat: 'dots',
    dur: 4.4,
    kind: 'do',
    big: true,
    scenery(g) {
      R(g, -20, 540, 1064, 80, 0, '#57407a');
      R(g, 92, 160, 140, 150, 8, '#1d2457');
      g.save();
      g.translate(150, 220);
      P(g, starPts(48, 52, 8, 3.5), '#ffffff', 2.5, false);
      g.restore();
      C(g, 150, 220, 30, '#ffe45c');
      C(g, 165, 210, 26, '#1d2457', 0);
      Ln(g, [162, 160, 162, 310], 6, PAPER);
      Ln(g, [92, 235, 232, 235], 6, PAPER);
      R(g, 92, 160, 140, 150, 8, null, 8);
    },
    init(G) {
      const s = G.s;
      const n = G.big ? 8 : 4 + Math.min(2, Math.floor(G.lvl / 2));
      const x0 = 330;
      const x1 = 860;
      s.l = [];
      for (let i = 0; i < n; i++) s.l.push({ x: n === 1 ? 600 : lerp(x0, x1, i / (n - 1)), y: i % 2 ? 360 : 230, on: true, t: 0, cheeky: false });
      s.relight = G.lvl >= 2 || G.big ? 1 : 0;
      s.wait = 0;
    },
    update(G, dt) {
      const s = G.s;
      for (const l of s.l) l.t += dt;
      if (s.wait > 0) {
        s.wait -= dt;
        if (s.wait <= 0 && !G.done) {
          const l = pick(s.l);
          l.on = true;
          l.cheeky = true;
          l.t = 0;
          G.fx.tink();
        }
      }
    },
    draw(g, G) {
      const s = G.s;
      for (const l of s.l) {
        if (!l.on) continue;
        g.fillStyle = 'rgba(255,228,92,0.22)';
        g.beginPath();
        g.moveTo(l.x - 36, l.y + 16);
        g.lineTo(l.x - 120, 600);
        g.lineTo(l.x + 120, 600);
        g.lineTo(l.x + 36, l.y + 16);
        g.fill();
      }
      for (const l of s.l) {
        Ln(g, [l.x, 70, l.x, l.y - 34], 4);
        const sc = l.t < 300 ? 1 + wob(l.t, 0.05, 0.012) * 0.12 : 1;
        put(g, sLamp(l.on, l.cheeky), l.x, l.y, 0, sc, sc);
      }
    },
    down(G, id, x, y) {
      const s = G.s;
      const l = s.l.find((o) => o.on && dist(x, y, o.x, o.y + 10) < 62);
      if (!l || s.wait > 0) return;
      l.on = false;
      l.cheeky = false;
      l.t = 0;
      G.fx.click();
      if (s.l.every((o) => !o.on)) {
        if (s.relight > 0) {
          s.relight--;
          s.wait = 360;
        } else G.win();
      }
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const l = G.s.l.find((o) => o.on);
      if (l) botTap(G, l.x, l.y + 10, 130);
    },
  });

  // Wipe! (the window) ---------------------------------------------------
  const WX = 232;
  const WY = 132;
  const WW = 560;
  const WH = 380;
  const sFrame = () =>
    spr('winFrame', WW + 40, WH + 40, (g) => {
      const x = -WW / 2;
      const y = -WH / 2;
      g.lineJoin = 'round';
      R(g, x - 16, y - 16, WW + 32, WH + 32, 12, null, 26);
      R(g, x - 16, y - 16, WW + 32, WH + 32, 12, null, 16, PAPER);
      Ln(g, [0, y, 0, y + WH], 22);
      Ln(g, [0, y, 0, y + WH], 12, PAPER);
      Ln(g, [x, 0, x + WW, 0], 22);
      Ln(g, [x, 0, x + WW, 0], 12, PAPER);
      R(g, x - 8, y - 8, WW + 16, WH + 16, 6, null, 5);
      R(g, x - 24, y - 24, WW + 48, WH + 48, 14, null, 5);
    });
  const sSponge = () =>
    spr('sponge', 110, 80, (g) => {
      R(g, -48, -30, 96, 60, 18, '#ffd23f');
      R(g, -48, 10, 96, 20, 10, '#7bd389', 4);
      for (let i = 0; i < 5; i++) C(g, -30 + i * 15, -12 + (i % 2) * 8, 4, '#e6b800', 0);
    });
  game({
    id: 'wipe',
    cmd: 'Obriši!',
    bg: '#e2875a',
    pat: 'bricks',
    dur: 4.8,
    kind: 'do',
    scenery(g) {
      g.save();
      g.beginPath();
      g.rect(WX, WY, WW, WH);
      g.clip();
      g.fillStyle = '#8fd3ff';
      g.fillRect(WX, WY, WW, WH);
      C(g, WX + 130, WY + 100, 46, '#ffd23f');
      E(g, WX + 120, WY + WH + 30, 260, 150, '#6cc551');
      E(g, WX + 430, WY + WH + 50, 260, 170, '#4fae45');
      C(g, WX + 400, WY + 210, 44, '#3f8f3a');
      R(g, WX + 392, WY + 240, 16, 60, 4, '#8a5a3a', 4);
      cloud(g, WX + 300, WY + 80, 0.55);
      g.restore();
      R(g, WX - 50, WY + WH + 18, WW + 100, 28, 8, PAPER);
    },
    init(G) {
      const s = G.s;
      const c = document.createElement('canvas');
      c.width = Math.ceil(WW * RES);
      c.height = Math.ceil(WH * RES);
      const fg = c.getContext('2d');
      fg.setTransform(RES, 0, 0, RES, 0, 0);
      fg.fillStyle = '#cfd6df';
      fg.fillRect(0, 0, WW, WH);
      fg.strokeStyle = '#bcc4cf';
      fg.lineWidth = 18;
      fg.lineCap = 'round';
      const r = seeded(Math.floor(Math.random() * 1e6));
      for (let i = 0; i < 12; i++) {
        fg.beginPath();
        const x = r() * WW;
        const y = r() * WH;
        fg.arc(x, y, 30 + r() * 50, r() * 3, r() * 3 + 2);
        fg.stroke();
      }
      fg.fillStyle = '#e3e8ee';
      for (let i = 0; i < 30; i++) {
        fg.beginPath();
        fg.arc(r() * WW, r() * WH, 3 + r() * 6, 0, TAU);
        fg.fill();
      }
      s.fog = c;
      s.fg = fg;
      s.cols = 12;
      s.rows = 8;
      s.grid = new Uint8Array(s.cols * s.rows);
      s.clean = 0;
      s.p = new Map();
      s.alpha = 1;
      s.sq = 0;
    },
    update(G, dt) {
      const s = G.s;
      s.sq -= dt;
      if (G.done === 'win') s.alpha = Math.max(0, s.alpha - (dt / 1000) * 3);
    },
    draw(g, G) {
      const s = G.s;
      if (s.alpha > 0) {
        g.globalAlpha = s.alpha;
        g.drawImage(s.fog, WX, WY, WW, WH);
        g.globalAlpha = 1;
      }
      put(g, sFrame(), WX + WW / 2, WY + WH / 2);
      for (const p of s.p.values()) put(g, sSponge(), p.x, p.y, -0.15);
      if (!s.clean && !s.p.size) {
        const t = performance.now() * 0.004;
        put(g, sSponge(), 512 + Math.sin(t) * 150, 330 + Math.sin(t * 2) * 30, Math.sin(t) * 0.2);
      }
    },
    down(G, id, x, y) {
      G.s.p.set(id, { x, y });
      wipeSeg(G, x, y, x, y);
    },
    move(G, id, x, y) {
      const s = G.s;
      const p = s.p.get(id);
      if (!p) return;
      wipeSeg(G, p.x, p.y, x, y);
      p.x = x;
      p.y = y;
      if (s.sq <= 0) {
        s.sq = 90;
        G.fx.squeak();
      }
    },
    up(G, id) {
      G.s.p.delete(id);
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const q = G.s.bot.q;
      q.push(['d', WX + 30, WY + 30]);
      for (let row = 0, y = WY + 30; y <= WY + WH; y += 62, row++) {
        const xa = row % 2 ? WX + WW - 30 : WX + 30;
        const xb = row % 2 ? WX + 30 : WX + WW - 30;
        for (let i = 0; i <= 5; i++) q.push(['m', lerp(xa, xb, i / 5), y]);
      }
      q.push(['u', WX + 30, WY + WH - 20], ['w', 400]);
    },
  });
  function wipeSeg(G, x0, y0, x1, y1) {
    const s = G.s;
    const fg = s.fg;
    fg.globalCompositeOperation = 'destination-out';
    fg.lineCap = 'round';
    fg.lineWidth = 104;
    fg.beginPath();
    fg.moveTo(x0 - WX, y0 - WY);
    fg.lineTo(x1 - WX + 0.01, y1 - WY);
    fg.stroke();
    fg.globalCompositeOperation = 'source-over';
    const cw = WW / s.cols;
    const ch = WH / s.rows;
    for (let i = 0; i < s.grid.length; i++) {
      if (s.grid[i]) continue;
      const cx = WX + ((i % s.cols) + 0.5) * cw;
      const cy = WY + (Math.floor(i / s.cols) + 0.5) * ch;
      if (segDist(cx, cy, x0, y0, x1, y1) < 56) {
        s.grid[i] = 1;
        s.clean++;
      }
    }
    if (!G.done && s.clean >= s.grid.length * 0.86) {
      G.fx.tink();
      G.win();
    }
  }

  // Stack! ---------------------------------------------------------------
  const STACK_SWING = 240;
  const sCrate = (col, w, h) =>
    spr(`crate${col}${w}${h}`, w + 6, h + 6, (g) => {
      R(g, -w / 2, -h / 2, w, h, 8, col);
      Ln(g, [-w / 2 + 10, -h / 2 + 10, w / 2 - 10, h / 2 - 10], 4, mix(col, '#000000', 0.25));
      Ln(g, [-w / 2 + 10, h / 2 - 10, w / 2 - 10, -h / 2 + 10], 4, mix(col, '#000000', 0.25));
      R(g, -w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 5, null, 3.5);
    });
  game({
    id: 'stack',
    cmd: 'Složi!',
    bg: '#ff6f91',
    pat: 'stripes',
    dur: 5.8,
    kind: 'do',
    big: true,
    scenery(g) {
      ground(g, 548, '#b08968');
      R(g, 100, 92, 824, 16, 8, '#5d4037');
      R(g, 412, 516, 200, 32, 6, '#8d6e63');
      Ln(g, [430, 532, 594, 532], 4, '#6d4c41');
    },
    init(G) {
      const s = G.s;
      s.need = G.big ? 5 : 3;
      s.bw = 150;
      s.bh = G.big ? 56 : 66;
      s.topY = 516;
      s.topX = 512;
      s.boxes = [];
      s.cols = shuffle(['#ffd23f', '#4cc3f0', '#7bd389', '#ff9f43', '#c58cff']);
      s.mover = { x: 512 - STACK_SWING, dir: 1 };
      s.sp = 240 + 24 * G.lvl;
      s.fall = null;
      s.wait = 0;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      if (s.mover && !G.done) {
        s.mover.x += s.mover.dir * s.sp * k;
        if (s.mover.x > 512 + STACK_SWING) s.mover.dir = -1;
        if (s.mover.x < 512 - STACK_SWING) s.mover.dir = 1;
      }
      if (s.wait > 0) {
        s.wait -= dt;
        if (s.wait <= 0 && !G.done) s.mover = { x: 512 + (Math.random() < 0.5 ? -1 : 1) * STACK_SWING, dir: 0 };
        if (s.mover) s.mover.dir = s.mover.x < 512 ? 1 : -1;
      }
      for (const b of s.boxes) b.sq += dt;
      const f = s.fall;
      if (!f) return;
      f.vy += 2400 * k;
      f.y += f.vy * k;
      if (!f.miss) {
        if (f.y + s.bh / 2 >= s.topY) {
          const off = f.x - s.topX;
          if (Math.abs(off) <= s.bw * 0.58) {
            f.y = s.topY - s.bh / 2;
            s.boxes.push({ x: f.x, y: f.y, col: f.col, sq: 0 });
            s.topY -= s.bh;
            s.topX = f.x;
            s.fall = null;
            G.fx.thud();
            if (s.boxes.length >= s.need) G.win();
            else s.wait = 180;
          } else {
            f.miss = true;
            f.spin = Math.sign(off) * 3.5;
            f.vx = Math.sign(off) * 160;
            f.vy *= 0.3;
            G.fx.wrong();
            G.fail();
          }
        }
      } else {
        f.rot += f.spin * k;
        f.x += f.vx * k;
        if (f.y > 760) s.fall = null;
      }
    },
    draw(g, G) {
      const s = G.s;
      for (const b of s.boxes) {
        const w = wob(b.sq, 0.04, 0.01) * 0.12;
        put(g, sCrate(b.col, s.bw, s.bh), b.x, b.y + (w * s.bh) / 2, 0, 1 + w, 1 - w);
      }
      const my = Math.min(170, s.topY - 150);
      if (s.mover) {
        g.save();
        g.globalAlpha = 0.45;
        g.setLineDash([10, 12]);
        g.lineWidth = 4;
        g.strokeStyle = INK;
        g.beginPath();
        g.moveTo(s.mover.x, my + s.bh / 2 + 8);
        g.lineTo(s.mover.x, s.topY - 4);
        g.stroke();
        g.restore();
        Ln(g, [s.mover.x, 104, s.mover.x, my - s.bh / 2], 4);
        R(g, s.mover.x - 14, 96, 28, 16, 5, '#c0c7d6', 4);
        put(g, sCrate(s.cols[s.boxes.length % 5], s.bw, s.bh), s.mover.x, my, Math.sin(performance.now() * 0.006) * 0.03);
      }
      if (s.fall) put(g, sCrate(s.fall.col, s.bw, s.bh), s.fall.x, s.fall.y, s.fall.rot);
    },
    down(G) {
      const s = G.s;
      if (!s.mover || s.fall) return;
      s.fall = { x: s.mover.x, y: Math.min(170, s.topY - 150), vy: 0, col: s.cols[s.boxes.length % 5], rot: 0, miss: false };
      s.mover = null;
      G.fx.whip();
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const s = G.s;
      if (s.mover && !s.fall && Math.abs(s.mover.x - s.topX) < 9) botTap(G, 512, 300);
    },
  });

  // Dodge! (the boat between rocks) --------------------------------------
  const BOATY = 486;
  const sBoat = (f) =>
    spr(`boat${f}`, 190, 150, (g) => {
      const a = f ? 0.35 : -0.15;
      limb(g, [-24, 4, -24 - Math.cos(a) * 70, 4 + Math.sin(a) * 40], 5, '#c98d63');
      limb(g, [24, 4, 24 + Math.cos(a) * 70, 4 + Math.sin(a) * 40], 5, '#c98d63');
      pn = 0;
      for (let i = 0; i < 30; i++) {
        const t = (i / 30) * TAU;
        const w = 32 * (1 - 0.35 * Math.max(0, -Math.sin(t)));
        pt(Math.cos(t) * w, Math.sin(t) * 62);
      }
      paint(g, '#ff9f43');
      E(g, 0, 6, 20, 44, '#c96f2b', 4);
      C(g, 0, 8, 17, '#f7d3b1', 4);
      E(g, 0, 2, 15, 9, '#ffffff', 3.5);
    });
  const sRock = (k) =>
    spr(`rock${k}`, 110, 110, (g) => {
      const r = seeded(k * 97 + 13);
      pn = 0;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const rr = 45 * (0.85 + r() * 0.22);
        pt(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      paint(g, '#8d99ae');
      E(g, -10, -14, 22, 14, '#b4bdcc', 0, -0.3);
      C(g, 14, 12, 6, '#7bd389', 0);
      C(g, 4, 20, 4, '#7bd389', 0);
    });
  function boatRow(G) {
    const s = G.s;
    let gx = rnd(180, 844);
    for (let i = 0; i < 30 && s.first && Math.abs(gx - s.bx) < 230; i++) gx = rnd(180, 844);
    s.first = false;
    const rocks = [];
    for (let x = 60; x <= 964; x += 100) {
      if (Math.abs(x - gx) < s.gapW / 2 + 40) continue;
      rocks.push({ x: x + rnd(-10, 10), r: rnd(38, 48), k: rint(0, 2) });
    }
    s.rows.push({ y: -40, gx, rocks });
  }
  game({
    id: 'boat',
    cmd: 'Izbjegni!',
    bg: '#2b9fd8',
    pat: 'waves',
    dur: 4.8,
    kind: 'survive',
    big: true,
    init(G) {
      const s = G.s;
      s.bx = 512;
      s.tx = 512;
      s.rows = [];
      s.v = 210 * G.spd;
      s.gapW = Math.max(210, 280 - 10 * G.lvl);
      s.crash = 0;
      s.wave = 0;
      s.first = true;
      s.time = 0;
      boatRow(G);
      s.rows[0].y = 30;
      s.spawn = 1500 / G.spd;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += dt;
      if (G.done === 'fail') {
        s.crash += dt;
        return;
      }
      s.wave += s.v * k;
      s.spawn -= dt;
      if (s.spawn <= 0 && !G.done) {
        boatRow(G);
        s.spawn = 1500 / G.spd;
      }
      for (const r of s.rows) r.y += s.v * k;
      while (s.rows.length && s.rows[0].y > 720) s.rows.shift();
      s.bx += clamp((s.tx - s.bx) * k * 10, -950 * k, 950 * k);
      if (G.done) return;
      for (const r of s.rows) {
        if (Math.abs(r.y - BOATY) > 100) continue;
        for (const rk of r.rocks) {
          if (dist(rk.x, r.y, s.bx, BOATY) < rk.r + 28) {
            G.fx.splash();
            G.fx.thud();
            G.fail();
            return;
          }
        }
      }
    },
    draw(g, G) {
      const s = G.s;
      g.strokeStyle = 'rgba(255,255,255,0.75)';
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const x = 40 + ((i * 197) % 960);
        const y = ((i * 131 + s.wave) % 660) - 30;
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 14, y - 8, x + 28, y);
      }
      g.stroke();
      for (const r of s.rows) for (const rk of r.rocks) put(g, sRock(rk.k), rk.x, r.y, 0, rk.r / 45, rk.r / 45);
      const bob = G.done === 'fail' ? wob(s.crash, 0.05, 0.006) * 0.25 : Math.sin(s.time * 0.004) * 0.04;
      Ln(g, [s.bx - 16, BOATY + 66, s.bx - 26, BOATY + 96], 4, '#ffffff');
      Ln(g, [s.bx + 16, BOATY + 66, s.bx + 26, BOATY + 96], 4, '#ffffff');
      put(g, sBoat(Math.floor(s.time / 220) % 2), s.bx, BOATY, bob + (s.tx - s.bx) * 0.0012);
    },
    down(G, id, x) {
      G.s.tx = clamp(x, 70, 954);
    },
    move(G, id, x) {
      G.s.tx = clamp(x, 70, 954);
    },
    bot(G) {
      const s = G.s;
      let row = null;
      for (const r of s.rows) if (r.y < BOATY + 70 && (!row || r.y > row.y)) row = r;
      if (row) G.def.move(G, BOT_ID, row.gx, BOATY);
    },
  });

  // Match! (the shadow) --------------------------------------------------
  const OBJS = ['house', 'fish', 'teapot', 'kite', 'umbrella', 'butterfly', 'mug', 'car'];
  function artObj(g, t, sil) {
    const c = (col) => (sil ? INK : col);
    const d = !sil;
    if (t === 'house') {
      R(g, -52, -20, 104, 80, 6, c('#ffd23f'));
      P(g, [-66, -16, 0, -74, 66, -16], c('#ff5a5f'));
      if (d) {
        R(g, -14, 18, 28, 42, 6, '#8a5a3a', 4);
        R(g, 22, 0, 22, 20, 4, '#8fd3ff', 4);
      }
    } else if (t === 'fish') {
      P(g, [40, 0, 76, -30, 70, 0, 76, 30], c('#ff9f43'));
      E(g, -10, 0, 58, 36, c('#ff9f43'));
      if (d) {
        C(g, -38, -8, 7, '#ffffff', 3.5);
        C(g, -37, -7, 3, INK, 0);
        Ln(g, [0, -20, 8, 0, 0, 20], 4);
      }
    } else if (t === 'teapot') {
      limb(g, [44, -6, 70, -18, 76, 10, 50, 22], 8, c('#3ddbb5'));
      P(g, [-40, 0, -80, -30, -72, -36, -36, -14], c('#3ddbb5'));
      E(g, 0, 8, 54, 44, c('#3ddbb5'));
      E(g, 0, -34, 30, 10, c('#2bb39a'));
      C(g, 0, -46, 8, c('#2bb39a'));
      if (d) Ln(g, [-36, 14, 36, 14], 4, '#ffffff');
    } else if (t === 'kite') {
      Ln(g, [0, 60, -10, 80, 10, 96, 0, 112], 4, sil ? INK : INK);
      P(g, [0, -70, 44, -10, 0, 60, -44, -10], c('#c58cff'));
      if (d) {
        Ln(g, [0, -70, 0, 60], 3.5);
        Ln(g, [-44, -10, 44, -10], 3.5);
      }
      P(g, [-12, 84, 0, 92, -12, 100], c('#ff5a5f'), 3.5);
    } else if (t === 'umbrella') {
      Ln(g, [0, -40, 0, 50, 6, 60, 16, 56], 7);
      pn = 0;
      for (let i = 0; i <= 14; i++) {
        const a = Math.PI + (i / 14) * Math.PI;
        pt(Math.cos(a) * 76, -10 + Math.sin(a) * 56);
      }
      paint(g, c('#4c8dff'));
    } else if (t === 'butterfly') {
      E(g, -30, -22, 30, 26, c('#ff7eb6'), LW, -0.4);
      E(g, 30, -22, 30, 26, c('#ff7eb6'), LW, 0.4);
      E(g, -24, 22, 20, 18, c('#ffd23f'), LW, 0.4);
      E(g, 24, 22, 20, 18, c('#ffd23f'), LW, -0.4);
      E(g, 0, 0, 9, 38, c('#6d5a8c'));
      Ln(g, [-4, -36, -16, -60], 4);
      Ln(g, [4, -36, 16, -60], 4);
    } else if (t === 'mug') {
      limb(g, [40, -24, 70, -14, 66, 20, 40, 24], 8, c('#ff5a5f'));
      R(g, -48, -46, 92, 100, 14, c('#ff5a5f'));
      if (d) C(g, -2, 4, 14, '#ffffff', 4);
    } else if (t === 'car') {
      P(g, [-40, -16, -20, -50, 34, -50, 52, -16], c('#4cc3f0'), LW, false);
      R(g, -80, -22, 160, 46, 18, c('#4cc3f0'));
      if (d) {
        P(g, [-30, -20, -16, -42, 0, -42, 0, -20], '#e8f7ff', 4);
        P(g, [8, -20, 8, -42, 28, -42, 40, -20], '#e8f7ff', 4);
      }
      C(g, -44, 26, 18, INK, 0);
      C(g, 44, 26, 18, INK, 0);
      if (d) {
        C(g, -44, 26, 7, '#c0c7d6', 0);
        C(g, 44, 26, 7, '#c0c7d6', 0);
      }
    }
  }
  const sObj = (t, sil) => spr(`obj${t}${sil}`, 190, 200, (g) => artObj(g, t, sil));
  game({
    id: 'shadow',
    cmd: 'Nađi sjenu!',
    bg: '#ffe36e',
    pat: 'dots',
    dur: 4.3,
    kind: 'do',
    init(G) {
      const s = G.s;
      const types = shuffle(OBJS);
      s.t = types[0];
      s.opts = shuffle(types.slice(0, 3)).map((t, i) => ({ t, x: 512 + (i - 1) * 250, y: 470 }));
      s.pick = null;
      s.pt = 0;
      s.time = 0;
    },
    update(G, dt) {
      G.s.time += dt;
      G.s.pt += dt;
    },
    draw(g, G) {
      const s = G.s;
      put(g, spr('matchCard', 230, 210, (c) => R(c, -110, -100, 220, 200, 28, PAPER, 6)), 512, 232);
      put(g, sObj(s.t, false), 512, 232 + Math.sin(s.time * 0.005) * 5, Math.sin(s.time * 0.003) * 0.05, 0.92, 0.92);
      for (const o of s.opts) {
        let x = o.x;
        let sc = 0.8;
        if (o === s.pick && o.t !== s.t) x += Math.sin(s.pt * 0.08) * 9 * Math.max(0, 1 - s.pt / 500);
        E(g, o.x, o.y + 64, 90, 16, mix(G.def.bg, '#000000', 0.15), 0);
        if (o === s.pick && o.t === s.t) {
          sc = 0.8 + 0.12 * Math.max(0, 1 - s.pt / 300);
          put(g, sObj(o.t, false), x, o.y, 0, sc, sc);
        } else put(g, sObj(o.t, true), x, o.y, 0, sc, sc);
      }
    },
    down(G, id, x, y) {
      const s = G.s;
      if (s.pick) return;
      const o = s.opts.find((p) => Math.abs(x - p.x) < 105 && Math.abs(y - p.y) < 100);
      if (!o) return;
      s.pick = o;
      s.pt = 0;
      if (o.t === s.t) {
        G.fx.right();
        G.win();
      } else {
        G.fx.wrong();
        G.fail();
      }
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const o = G.s.opts.find((p) => p.t === G.s.t);
      botTap(G, o.x, o.y, 500);
    },
  });

  // Wait for it! (the kettle) --------------------------------------------
  const sKettle = () =>
    spr('kettle', 300, 230, (g) => {
      g.translate(0, 100);
      limb(g, [-62, -140, -40, -196, 40, -196, 62, -140], 9, '#2a8f80');
      P(g, [80, -70, 150, -128, 160, -118, 96, -40], '#3ddbb5');
      R(g, -104, -150, 208, 150, 64, '#3ddbb5');
      E(g, 0, -150, 52, 14, '#2bb39a');
      C(g, 0, -166, 12, '#ffd23f');
      Ln(g, [-80, -60, 80, -60], 5, '#ffffff');
      shine(g, -60, -110, 10, 22, 0.4);
    });
  game({
    id: 'kettle',
    cmd: 'Čekaj zvižduk!',
    bg: '#9ee09e',
    pat: 'tiles',
    dur: 4.8,
    kind: 'do',
    scenery(g) {
      R(g, -20, 470, 1064, 150, 0, '#c98d63');
      R(g, -20, 458, 1064, 26, 6, '#e8b48f');
      E(g, 512, 470, 120, 16, '#3a3a4a', 5);
      E(g, 512, 470, 80, 9, '#ff7a45', 0);
    },
    init(G) {
      const s = G.s;
      s.win = Math.max(700, 1150 / G.spd);
      s.wAt = rnd(0.3, 0.55) * G.T;
      if (s.wAt + s.win > G.T - 150) s.wAt = Math.max(600, G.T - 150 - s.win);
      s.st = 'heat';
      s.wT = 0;
      s.puffs = [];
      s.acc = 0;
      s.time = 0;
      s.lift = 0;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += dt;
      if (s.st === 'heat' && G.t >= s.wAt && !G.done) {
        s.st = 'whistle';
        s.wT = 0;
        G.fx.whistle(s.win / 1000);
      }
      if (s.st === 'whistle') {
        s.wT += dt;
        if (s.wT > s.win && !G.done) {
          s.st = 'late';
          G.fail();
        }
      }
      if (s.st === 'tea') s.lift = Math.min(1, s.lift + k * 4);
      s.acc += dt;
      const every = s.st === 'whistle' ? 70 : s.st === 'heat' ? 520 - 300 * Math.min(1, G.t / s.wAt) : 300;
      if (s.acc > every) {
        s.acc = 0;
        const big = s.st === 'whistle';
        s.puffs.push({ x: 668, y: 342 - s.lift * 60, r: big ? 16 : 10, vx: big ? 150 : 40, vy: big ? -170 : -70, life: 0 });
      }
      for (let i = s.puffs.length - 1; i >= 0; i--) {
        const p = s.puffs[i];
        p.life += dt;
        p.x += p.vx * k;
        p.y += p.vy * k;
        p.r += 22 * k;
        if (p.life > 900) s.puffs.splice(i, 1);
      }
    },
    draw(g, G) {
      const s = G.s;
      for (const p of s.puffs) {
        g.globalAlpha = 1 - p.life / 900;
        C(g, p.x, p.y, p.r, '#ffffff', 4);
      }
      g.globalAlpha = 1;
      const shake = s.st === 'whistle' ? Math.sin(s.time * 0.9) * 5 : s.st === 'heat' && G.t > s.wAt - 600 ? Math.sin(s.time * 0.5) * 1.5 : 0;
      const rot = s.st === 'whistle' ? Math.sin(s.time * 0.7) * 0.04 : s.st === 'early' ? wob(s.time, 0.03, 0.004) * 0.06 : 0;
      put(g, sKettle(), 512 + shake, 362 - s.lift * 60, rot);
      if (s.st === 'whistle') {
        const sc = 1 + Math.sin(s.wT * 0.03) * 0.08;
        put(g, txt('Sad!', 96, '#ffd23f'), 512, 150, -0.08, sc, sc);
        put(g, txt('!', 70, '#ffffff'), 740, 250, 0.2);
      } else if (s.st === 'heat' && G.live) {
        put(g, txt('Čekaj...', 48, '#ffffff'), 512, 150 + Math.sin(s.time * 0.006) * 4);
      }
    },
    down(G) {
      const s = G.s;
      if (s.st === 'heat') {
        s.st = 'early';
        s.time = 0;
        G.fx.wrong();
        G.fail();
      } else if (s.st === 'whistle') {
        s.st = 'tea';
        G.fx.right();
        G.win();
      }
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      if (G.s.st === 'whistle' && G.s.wT > 140) botTap(G, 512, 300);
    },
  });

  // Shut it! (the door before the wind) ----------------------------------
  const DX = 400;
  const DY = 150;
  const DW = 240;
  const DH = 395;
  const sWind = () =>
    spr('wind', 220, 150, (g) => {
      blobs(
        g,
        [
          [-50, 4, 46],
          [0, -20, 56],
          [52, 0, 46],
          [8, 26, 46],
        ],
        '#e4eaf5',
      );
      E(g, -60, 10, 13, 10, '#ffb3c7', 0);
      E(g, 56, 10, 13, 10, '#ffb3c7', 0);
      C(g, -22, -10, 5, INK, 0);
      C(g, 22, -10, 5, INK, 0);
      E(g, 0, 18, 10, 12, '#9c3046', 4);
    });
  const sLeaf = (col) =>
    spr(`leaf${col}`, 40, 26, (g) => {
      E(g, 0, 0, 16, 8, col, 3.5);
      Ln(g, [-14, 0, 14, 0], 2.5);
    });
  game({
    id: 'door',
    cmd: 'Zatvori vrata!',
    bg: '#9ad1d4',
    pat: 'stripes',
    dur: 4.6,
    kind: 'do',
    scenery(g) {
      R(g, -20, 545, 1064, 80, 0, '#b07d56');
      E(g, 200, 570, 140, 22, '#ff9f43');
      R(g, 130, 200, 130, 100, 6, PAPER, 6);
      g.save();
      g.translate(195, 250);
      C(g, 0, 0, 30, '#ffd23f');
      C(g, 14, -8, 26, PAPER, 0);
      g.restore();
      R(g, DX - 22, DY - 22, DW + 44, DH + 22, 8, PAPER);
      g.fillStyle = '#bfe9ff';
      g.fillRect(DX, DY, DW, DH);
      E(g, DX + 120, DY + DH + 40, 200, 90, '#6cc551', 0);
      Ln(g, [DX, DY + DH - 50, DX + DW, DY + DH - 70], 4, '#4fae45');
      R(g, DX, DY, DW, DH, 0, null, 5);
      P(g, [820, 545, 880, 545, 870, 470, 830, 470], '#d9663b');
      blobs(
        g,
        [
          [850, 430, 34],
          [820, 450, 26],
          [880, 452, 26],
        ],
        '#4cbf56',
      );
    },
    init(G) {
      const s = G.s;
      s.o = 1;
      s.drag = null;
      s.shut = false;
      s.arrive = 0.74 * G.T;
      s.fling = 0;
      s.blown = 0;
      s.time = 0;
      s.leaves = [];
      for (let i = 0; i < 6; i++) s.leaves.push({ a: rnd(0, TAU), r: rnd(40, 100), col: pick(['#ff9f43', '#ffd23f', '#7bd389']), x: 0, y: 0, vx: 0, vy: 0 });
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += dt;
      if (s.fling && !s.shut) {
        s.o -= s.fling * k;
        if (s.o <= 0.06) doorShut(G);
      } else if (!s.shut && !s.drag) s.o = Math.min(1, s.o + k * 0.5);
      if (!G.done && G.t >= s.arrive) {
        s.blown = 1;
        G.fx.whoosh();
        G.fail();
        for (const l of s.leaves) {
          l.x = DX + DW / 2 + Math.cos(l.a) * l.r * 0.5;
          l.y = DY + 200 + Math.sin(l.a) * l.r * 0.5;
          l.vx = rnd(-500, 500);
          l.vy = rnd(-200, 260);
        }
      }
      if (s.blown) {
        s.blown += dt;
        for (const l of s.leaves) {
          l.x += l.vx * k;
          l.y += l.vy * k;
          l.a += k * 6;
        }
      }
    },
    draw(g, G) {
      const s = G.s;
      const w = s.shut ? 1 : Math.min(1, G.t / s.arrive);
      if (!s.shut) {
        g.save();
        g.beginPath();
        g.rect(DX, DY, DW, DH);
        g.clip();
        const sc = 0.3 + 0.9 * w;
        put(g, sWind(), DX + DW / 2 + Math.sin(s.time * 0.004) * 10, DY + 190, 0, sc, sc);
        if (!s.blown) {
          for (const l of s.leaves) {
            const a = l.a + s.time * 0.004;
            put(g, sLeaf(l.col), DX + DW / 2 + Math.cos(a) * l.r * sc, DY + 200 + Math.sin(a) * l.r * 0.6 * sc, a);
          }
        }
        g.restore();
      }
      const ang = s.o * 1.3;
      const ex = DX + DW * Math.cos(ang);
      const lift = 34 * Math.sin(ang);
      const q = [DX, DY, ex, DY - lift, ex, DY + DH + lift, DX, DY + DH];
      P(g, q, '#c8743a', LW, true);
      const inset = (u, v) => [lerp(lerp(q[0], q[2], u), lerp(q[6], q[4], u), v), lerp(lerp(q[1], q[3], u), lerp(q[7], q[5], u), v)];
      const panel = (u0, v0, u1, v1) => {
        const a = inset(u0, v0);
        const b = inset(u1, v0);
        const c = inset(u1, v1);
        const d = inset(u0, v1);
        P(g, [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]], '#b0612c', 4);
      };
      if (ex - DX > 40) {
        panel(0.15, 0.08, 0.85, 0.44);
        panel(0.15, 0.54, 0.85, 0.92);
      }
      const kb = inset(0.86, 0.52);
      C(g, kb[0], kb[1], 9, '#ffd23f', 4);
      if (s.blown) for (const l of s.leaves) put(g, sLeaf(l.col), l.x, l.y, l.a);
      if (!s.shut && !s.drag && G.live) {
        const p = (s.time % 1000) / 1000;
        g.globalAlpha = 1 - p * 0.6;
        const ax = ex + 30 + p * 60;
        Ln(g, [ex + 20, DY + 200, ax + 40, DY + 200], 8, '#ffffff');
        P(g, [ax + 40, DY + 184, ax + 64, DY + 200, ax + 40, DY + 216], '#ffffff', 4);
        g.globalAlpha = 1;
      }
    },
    down(G, id, x, y) {
      const s = G.s;
      if (s.shut || s.drag) return;
      if (x > DX - 40 && x < DX + DW + 160 && y > DY - 30 && y < DY + DH + 30) s.drag = { id, x0: x, o0: s.o, lx: x, lt: performance.now(), v: 0 };
    },
    move(G, id, x) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      const now = performance.now();
      s.drag.v = (x - s.drag.lx) / Math.max(1, now - s.drag.lt);
      s.drag.lx = x;
      s.drag.lt = now;
      s.o = clamp(s.drag.o0 - (x - s.drag.x0) / 190, 0, 1);
      if (s.o <= 0.06) doorShut(G);
    },
    up(G, id) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      if (s.drag.v > 0.5) s.fling = 4;
      s.drag = null;
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      if (!G.s.shut) botDrag(G, DX + 60, DY + 200, DX + 300, DY + 200, 5, 100);
    },
  });
  function doorShut(G) {
    const s = G.s;
    if (s.shut) return;
    s.shut = true;
    s.o = 0;
    s.drag = null;
    s.fling = 0;
    G.fx.door();
    G.win();
  }

  // Find the moon! -------------------------------------------------------
  const sMoon = (awake) =>
    spr(`moon${awake}`, 130, 130, (g) => {
      const R0 = 56;
      g.fillStyle = INK;
      g.beginPath();
      g.arc(0, 0, R0 + 2.5, 0, TAU);
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.beginPath();
      g.arc(30, -14, 48 - 2.5, 0, TAU);
      g.fill();
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = '#ffe45c';
      g.beginPath();
      g.arc(0, 0, R0 - 2.5, 0, TAU);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 5;
      g.beginPath();
      g.arc(30, -14, 48, 0, TAU);
      g.stroke();
      g.globalCompositeOperation = 'source-over';
      if (awake) C(g, -30, 4, 4.5, INK, 0);
      else Ln(g, [-37, 4, -31, 8, -25, 4], 3.5);
      Ln(g, [-36, 22, -28, 28, -20, 24], 3.5);
      C(g, -42, 18, 4.5, 'rgba(255,110,140,0.5)', 0);
    });
  const sCloud = () => spr('bigCloud', 270, 160, (g) => cloud(g, 0, 0, 1.3));
  game({
    id: 'moon',
    cmd: 'Nađi mjesec!',
    bg: '#1f2a66',
    pat: 'stars',
    dur: 4.8,
    kind: 'do',
    big: true,
    init(G) {
      const s = G.s;
      const n = G.big ? 9 : 5 + Math.min(2, Math.floor(G.lvl / 2));
      const pts = place(n, 180, 844, 170, 470, G.big ? 120 : 150);
      s.c = pts.map((p) => ({ x: p.x, y: p.y, vx: rnd(-14, 14) * G.spd, sc: rnd(0.85, 1.05), out: 0, dir: 0 }));
      s.mi = rint(0, n - 1);
      s.mox = Math.random() < 0.5 ? -62 : 62;
      s.moy = -34;
      s.found = 0;
      s.mx = 0;
      s.my = 0;
      s.time = 0;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += dt;
      for (const c of s.c) {
        if (c.out) c.x += c.dir * 1500 * k;
        else {
          c.x += c.vx * k;
          if (c.x < 160 || c.x > 864) c.vx = -c.vx;
        }
      }
      if (s.found) s.found += dt;
      else {
        const mc = s.c[s.mi];
        s.mx = mc.x + s.mox * mc.sc;
        s.my = mc.y + s.moy * mc.sc;
      }
    },
    draw(g, G) {
      const s = G.s;
      if (!s.found) put(g, sMoon(false), s.mx, s.my);
      for (const c of s.c) if (c.x > -200 && c.x < 1224) put(g, sCloud(), c.x, c.y, 0, c.sc, c.sc);
      if (s.found) {
        const sc = 1 + wob(s.found, 0.03, 0.006) * 0.25;
        put(g, sMoon(true), s.mx, s.my, 0, sc, sc);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + s.found * 0.002;
          put(g, sStar('#ffffff', 12), s.mx + Math.cos(a) * 90, s.my + Math.sin(a) * 90);
        }
      }
    },
    down(G, id, x, y) {
      const s = G.s;
      if (s.found) return;
      for (let i = s.c.length - 1; i >= 0; i--) {
        const c = s.c[i];
        if (c.out) continue;
        const dx = (x - c.x) / (130 * c.sc);
        const dy = (y - c.y) / (82 * c.sc);
        if (dx * dx + dy * dy > 1) continue;
        c.out = 1;
        c.dir = x < c.x ? 1 : -1;
        G.fx.puff();
        if (i === s.mi) {
          s.found = 1;
          G.fx.right();
          G.win();
        }
        return;
      }
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const c = G.s.c[G.s.mi];
      botTap(G, c.x - 30, c.y + 10, 300);
    },
  });

  // Sort! (socks into baskets) -------------------------------------------
  const SOCKC = ['#ff5a5f', '#4c8dff'];
  const sSock = (c) =>
    spr(`sock${c}`, 110, 140, (g) => {
      P(g, [-26, -60, 18, -60, 18, 14, 48, 30, 48, 58, -10, 58, -26, 34], SOCKC[c], LW, false);
      R(g, -30, -66, 52, 24, 8, '#ffffff');
      if (c === 0) {
        for (const [x, y] of [[-10, -20], [6, 0], [-12, 16], [10, 30], [30, 44]]) C(g, x, y, 5, '#ffffff', 0);
      } else {
        for (let i = 0; i < 3; i++) Ln(g, [-24, -26 + i * 22, 16, -26 + i * 22], 6, '#ffffff');
      }
    });
  const sBasketS = (c) =>
    spr(`sbasket${c}`, 230, 150, (g) => {
      P(g, [-100, -50, 100, -50, 80, 60, -80, 60], '#e0b878');
      for (let i = -3; i <= 3; i++) Ln(g, [i * 26, -46, i * 21, 56], 3.5, '#b88a4a');
      R(g, -108, -62, 216, 26, 12, SOCKC[c]);
      if (c === 0) for (let i = 0; i < 5; i++) C(g, -76 + i * 38, -49, 5, '#ffffff', 0);
      else for (let i = 0; i < 4; i++) Ln(g, [-80 + i * 50, -58, -60 + i * 50, -40], 5, '#ffffff');
    });
  const BASK = [180, 844];
  game({
    id: 'socks',
    cmd: 'Razvrstaj!',
    bg: '#f2a5ff',
    pat: 'checks',
    dur: 5.4,
    kind: 'do',
    big: true,
    scenery(g) {
      R(g, -20, 520, 1064, 100, 0, '#c58c5e');
    },
    init(G) {
      const s = G.s;
      const n = G.big ? 6 : G.lvl >= 3 ? 4 : 3;
      s.seq = [];
      for (let i = 0; i < n; i++) s.seq.push(rint(0, 1));
      if (s.seq.every((v) => v === s.seq[0])) s.seq[rint(0, n - 1)] ^= 1;
      s.i = 0;
      s.sock = { x: 512, y: 180, c: s.seq[0], rot: rnd(-0.2, 0.2) };
      s.drag = null;
      s.fly = [];
      s.bounce = [0, 0];
      s.wrong = -1;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      const sk = s.sock;
      if (sk && !s.drag) {
        sk.x += (512 - sk.x) * Math.min(1, k * 10);
        sk.y += (290 - sk.y) * Math.min(1, k * 10);
      }
      for (let i = s.fly.length - 1; i >= 0; i--) {
        const f = s.fly[i];
        f.t += dt;
        const u = Math.min(1, f.t / 260);
        f.x = lerp(f.x0, f.tx, u);
        f.y = lerp(f.y0, f.ty, u) - Math.sin(u * Math.PI) * 80;
        if (u >= 1) {
          if (f.bad) {
            f.y0 = f.ty;
            f.x0 = f.tx;
            f.tx = f.tx + (f.side ? -60 : 60);
            f.ty = 560;
            f.bad = false;
            f.t = 0;
            f.stay = true;
          } else if (!f.stay) {
            s.fly.splice(i, 1);
            s.bounce[f.side] = 1;
          }
        }
      }
      s.bounce[0] = Math.max(0, s.bounce[0] - k * 4);
      s.bounce[1] = Math.max(0, s.bounce[1] - k * 4);
    },
    draw(g, G) {
      const s = G.s;
      for (let c = 0; c < 2; c++) {
        const b = s.bounce[c];
        const sh = s.wrong === c ? Math.sin(G.t * 0.06) * 4 : 0;
        put(g, sBasketS(c), BASK[c] + sh, 470, 0, 1 + b * 0.08, 1 - b * 0.08);
      }
      for (const f of s.fly) put(g, sSock(f.c), f.x, f.y, f.t * 0.01, 0.8, 0.8);
      if (s.sock) put(g, sSock(s.sock.c), s.sock.x, s.sock.y, s.sock.rot, s.drag ? 1.08 : 1, s.drag ? 1.08 : 1);
    },
    down(G, id, x, y) {
      const s = G.s;
      if (!s.sock || s.drag || dist(x, y, s.sock.x, s.sock.y) > 110) return;
      s.drag = { id, dx: s.sock.x - x, dy: s.sock.y - y, lx: x, lt: performance.now(), v: 0 };
    },
    move(G, id, x, y) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      const now = performance.now();
      s.drag.v = (x - s.drag.lx) / Math.max(1, now - s.drag.lt);
      s.drag.lx = x;
      s.drag.lt = now;
      s.sock.x = x + s.drag.dx;
      s.sock.y = y + s.drag.dy;
      if (s.sock.x < 250 && s.sock.y > 330) sockDrop(G, 0);
      else if (s.sock.x > 774 && s.sock.y > 330) sockDrop(G, 1);
    },
    up(G, id) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      const v = s.drag.v;
      s.drag = null;
      if (s.sock.x < 380 || v < -0.7) sockDrop(G, 0);
      else if (s.sock.x > 644 || v > 0.7) sockDrop(G, 1);
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const sk = G.s.sock;
      if (sk && Math.abs(sk.y - 290) < 20) botDrag(G, sk.x, sk.y, BASK[sk.c], 420, 5, 60);
    },
  });
  function sockDrop(G, side) {
    const s = G.s;
    const sk = s.sock;
    if (!sk) return;
    s.drag = null;
    const ok = side === sk.c;
    s.fly.push({ c: sk.c, side, x0: sk.x, y0: sk.y, x: sk.x, y: sk.y, tx: BASK[side], ty: 440, t: 0, bad: !ok });
    s.sock = null;
    if (!ok) {
      s.wrong = side;
      G.fx.wrong();
      G.fail();
      return;
    }
    G.fx.plonk();
    s.i++;
    if (s.i >= s.seq.length) G.win();
    else s.sock = { x: 512, y: 120, c: s.seq[s.i], rot: rnd(-0.2, 0.2) };
  }

  // Blow! (the dandelion) ------------------------------------------------
  const DCX = 512;
  const DCY = 262;
  function drawSeeds(g, list, attached, time) {
    g.lineCap = 'round';
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.beginPath();
    for (const sd of list) {
      if (sd.on !== attached) continue;
      const a = attached ? sd.a + Math.sin(time * 0.003 + sd.a) * 0.03 : sd.rot;
      const x0 = attached ? DCX + Math.cos(a) * 18 : sd.x - Math.cos(a) * 30;
      const y0 = attached ? DCY + Math.sin(a) * 18 : sd.y - Math.sin(a) * 30;
      const x1 = attached ? DCX + Math.cos(a) * sd.len : sd.x;
      const y1 = attached ? DCY + Math.sin(a) * sd.len : sd.y;
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
    }
    g.stroke();
    g.fillStyle = '#ffffff';
    g.beginPath();
    for (const sd of list) {
      if (sd.on !== attached) continue;
      const a = attached ? sd.a + Math.sin(time * 0.003 + sd.a) * 0.03 : sd.rot;
      const x1 = attached ? DCX + Math.cos(a) * sd.len : sd.x;
      const y1 = attached ? DCY + Math.sin(a) * sd.len : sd.y;
      g.moveTo(x1 + 10, y1);
      g.arc(x1, y1, 10, 0, TAU);
    }
    g.fill();
    g.stroke();
  }
  game({
    id: 'blow',
    cmd: 'Puhni!',
    bg: '#9fe0f5',
    pat: 'dots',
    dur: 4.6,
    kind: 'do',
    scenery(g) {
      ground(g, 552, '#7bc96f');
      limb(g, [DCX, 552, DCX - 10, 420, DCX, DCY + 10], 6, '#6abf4b');
      P(g, [DCX - 10, 552, DCX - 90, 500, DCX - 60, 520, DCX - 110, 470, DCX - 40, 520], '#4cbf56', 4);
      P(g, [DCX + 6, 552, DCX + 86, 506, DCX + 60, 522, DCX + 104, 480, DCX + 36, 526], '#4cbf56', 4);
      for (let i = 0; i < 9; i++) Ln(g, [60 + i * 112, 552, 66 + i * 112, 530], 4);
    },
    init(G) {
      const s = G.s;
      s.seeds = [];
      const n = 30;
      for (let i = 0; i < n; i++) s.seeds.push({ a: (i / n) * TAU + rnd(-0.06, 0.06), len: rnd(74, 96), on: true, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0 });
      s.left = n;
      s.p = new Map();
      s.time = 0;
      s.snd = 0;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += dt;
      s.snd -= dt;
      for (const sd of s.seeds) {
        if (sd.on) continue;
        sd.vx *= 1 - 1.1 * k;
        sd.vy *= 1 - 1.1 * k;
        sd.vy -= 40 * k;
        sd.x += (sd.vx + 40) * k + Math.sin(s.time * 0.004 + sd.a * 5) * 30 * k;
        sd.y += sd.vy * k;
        sd.rot += sd.vr * k;
      }
    },
    draw(g, G) {
      const s = G.s;
      drawSeeds(g, s.seeds, true, s.time);
      C(g, DCX, DCY, 22, '#c9b27a');
      drawSeeds(g, s.seeds, false, s.time);
    },
    down(G, id, x, y) {
      G.s.p.set(id, { x, y, t: performance.now() });
      blowSeeds(G, x, y, x, y, 52, 0.5, 0);
    },
    move(G, id, x, y) {
      const s = G.s;
      const p = s.p.get(id);
      if (!p) return;
      const now = performance.now();
      const len = dist(p.x, p.y, x, y);
      if (len > 5 && len / Math.max(1, now - p.t) > 0.3) blowSeeds(G, p.x, p.y, x, y, 70, (x - p.x) / len, (y - p.y) / len);
      p.x = x;
      p.y = y;
      p.t = now;
    },
    up(G, id) {
      G.s.p.delete(id);
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const k = (G.s.bot.n = (G.s.bot.n || 0) + 1);
      const a = (k * 1.1) % Math.PI;
      const dx = Math.cos(a) * 240;
      const dy = Math.sin(a) * 240;
      botDrag(G, DCX - dx, DCY - dy, DCX + dx, DCY + dy, 4, 60);
    },
  });
  function blowSeeds(G, x0, y0, x1, y1, r, ux, uy) {
    const s = G.s;
    let n = 0;
    for (const sd of s.seeds) {
      if (!sd.on) continue;
      const tx = DCX + Math.cos(sd.a) * sd.len;
      const ty = DCY + Math.sin(sd.a) * sd.len;
      const mx = DCX + Math.cos(sd.a) * sd.len * 0.5;
      const my = DCY + Math.sin(sd.a) * sd.len * 0.5;
      if (Math.min(segDist(tx, ty, x0, y0, x1, y1), segDist(mx, my, x0, y0, x1, y1)) > r) continue;
      sd.on = false;
      sd.x = tx;
      sd.y = ty;
      sd.rot = sd.a;
      const sp = rnd(380, 650);
      sd.vx = ux * sp + Math.cos(sd.a) * 120;
      sd.vy = uy * sp + Math.sin(sd.a) * 120 - rnd(40, 120);
      sd.vr = rnd(-3, 3);
      s.left--;
      n++;
    }
    if (n && s.snd <= 0) {
      s.snd = 200;
      G.fx.blow();
    }
    if (s.left <= 3 && !G.done) {
      for (const sd of s.seeds) {
        if (!sd.on) continue;
        sd.on = false;
        sd.x = DCX + Math.cos(sd.a) * sd.len;
        sd.y = DCY + Math.sin(sd.a) * sd.len;
        sd.rot = sd.a;
        sd.vx = 300;
        sd.vy = -100;
      }
      s.left = 0;
      G.win();
    }
  }

  // Tie it! (the balloon to the child's hand) ----------------------------
  game({
    id: 'tie',
    cmd: 'Zaveži!',
    bg: '#ffd6e8',
    pat: 'dots',
    dur: 4.8,
    kind: 'do',
    scenery(g) {
      ground(g, 545, '#8bd16c');
      blobs(
        g,
        [
          [920, 520, 50],
          [870, 534, 36],
          [970, 536, 36],
        ],
        '#4cbf56',
      );
    },
    init(G) {
      const s = G.s;
      s.ki = rint(0, KIDS.length - 1);
      s.kx = 270;
      s.hx = 270 + 46;
      s.hy = 545 - 150;
      s.ex = rnd(640, 800);
      s.ey = rnd(410, 470);
      s.vy = -(26 + 4 * G.lvl);
      s.drag = null;
      s.tied = 0;
      s.time = 0;
      s.col = pick(['#ff5a5f', '#ffd23f', '#4c8dff', '#c58cff']);
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += dt;
      if (s.tied) {
        s.tied += dt;
        s.ex = s.hx;
        s.ey = s.hy;
      } else if (!s.drag) {
        s.ey = Math.max(260, s.ey + s.vy * k);
        s.ex = clamp(s.ex + Math.sin(s.time * 0.0016) * 26 * k, 520, 920);
      }
    },
    draw(g, G) {
      const s = G.s;
      const bx = s.ex + Math.sin(s.time * 0.002) * 16;
      const by = s.ey - 160;
      const jump = s.tied ? Math.abs(Math.sin(s.tied * 0.012)) * 16 : 0;
      putKid(g, s.ki, s.kx, 545 - jump, s.tied ? 'cheer' : 'up', 0, s.tied ? 'joy' : 'happy');
      if (!s.tied && G.live) {
        const p = (s.time % 800) / 800;
        g.save();
        g.globalAlpha = 1 - p;
        g.setLineDash([9, 7]);
        C(g, s.hx, s.hy, 26 + p * 22, null, 4);
        g.restore();
      }
      const ex = s.tied ? s.kx + 50 : s.ex;
      const ey = s.tied ? 545 - jump - 152 : s.ey;
      const tbx = s.tied ? ex + Math.sin(s.time * 0.002) * 16 : bx;
      const tby = s.tied ? ey - 160 : by;
      Ln(g, [ex, ey, (ex + tbx) / 2 + 14, (ey + tby + 62) / 2, tbx, tby + 62], 3);
      put(g, sBalloon(s.col), tbx, tby, Math.sin(s.time * 0.002) * 0.06);
      if (!s.tied) C(g, ex, ey, 9, '#ffffff', 4);
    },
    down(G, id, x, y) {
      const s = G.s;
      if (s.tied || s.drag) return;
      const bx = s.ex + Math.sin(s.time * 0.002) * 16;
      if (dist(x, y, s.ex, s.ey) < 80 || dist(x, y, bx, s.ey - 160) < 70 || (Math.abs(x - s.ex) < 50 && y < s.ey && y > s.ey - 110)) {
        s.drag = { id, dx: s.ex - x, dy: s.ey - y };
      }
    },
    move(G, id, x, y) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      s.ex = clamp(x + s.drag.dx, 60, 964);
      s.ey = clamp(y + s.drag.dy, 240, 580);
      tieTry(G);
    },
    up(G, id) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      tieTry(G);
      s.drag = null;
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      botDrag(G, G.s.ex, G.s.ey, G.s.hx, G.s.hy, 6, 100);
    },
  });
  function tieTry(G) {
    const s = G.s;
    if (s.tied || dist(s.ex, s.ey, s.hx, s.hy) > 62) return;
    s.tied = 1;
    s.drag = null;
    G.fx.right();
    G.win();
  }

  // Tidy up! (litter into the bin) ---------------------------------------
  function artLitter(g, t) {
    if (t === 'paper') {
      C(g, 0, 0, 24, '#ffffff');
      Ln(g, [-12, -8, 0, 0, -4, 12], 3);
      Ln(g, [6, -14, 10, 2, 16, 6], 3);
    } else if (t === 'can') {
      R(g, -16, -28, 32, 56, 8, '#ff5a5f');
      Ln(g, [-16, -18, 16, -18], 3.5);
      Ln(g, [-10, 0, 10, 0], 6, '#ffffff');
    } else if (t === 'peel') {
      P(g, [0, -10, -28, 20, -8, 6, 0, 26, 8, 6, 28, 20], '#ffd23f', 4, true);
      R(g, -4, -20, 8, 12, 3, '#8a5a3a', 3);
    } else if (t === 'bottle') {
      R(g, -14, -18, 28, 50, 10, '#a8e6ff');
      R(g, -7, -32, 14, 16, 4, '#a8e6ff', 4);
      R(g, -8, -40, 16, 10, 3, '#4c8dff', 4);
    } else {
      R(g, -20, -24, 40, 50, 5, '#ff9f43');
      Ln(g, [8, -24, 14, -44], 4);
      E(g, 0, 4, 10, 12, '#7bd389', 3);
    }
  }
  const sLitter = (t) => spr(`litter${t}`, 70, 100, (g) => artLitter(g, t));
  const BINX = 852;
  const sBin = () =>
    spr('bin', 190, 210, (g) => {
      P(g, [-74, -60, 74, -60, 60, 96, -60, 96], '#3fa34d');
      for (let i = -2; i <= 2; i++) Ln(g, [i * 28, -46, i * 23, 84], 4, '#2f8a3c');
      g.save();
      g.translate(0, 18);
      E(g, -10, 0, 18, 10, '#ffffff', 3.5, -0.6);
      E(g, 10, 0, 18, 10, '#ffffff', 3.5, 0.6);
      g.restore();
    });
  const sLid = () => spr('lid', 190, 40, (g) => {
    R(g, -84, -10, 168, 22, 10, '#56c15e');
    R(g, -20, -22, 40, 14, 6, '#56c15e', 4);
  });
  game({
    id: 'litter',
    cmd: 'Pospremi!',
    bg: '#b2d65a',
    pat: 'dots',
    dur: 5.4,
    kind: 'do',
    big: true,
    scenery(g) {
      P(g, [-20, 420, 300, 400, 700, 460, 1044, 430, 1044, 520, 700, 540, 300, 480, -20, 500], '#f2d9a6', 4, false);
      for (let i = 0; i < 12; i++) {
        const x = 40 + ((i * 263) % 940);
        const y = 160 + ((i * 97) % 380);
        C(g, x, y, 7, pick(['#ffffff', '#ffd23f', '#ff7eb6']), 3);
      }
    },
    init(G) {
      const s = G.s;
      const n = G.big ? 6 : 3 + (G.lvl >= 3 ? 1 : 0);
      const types = shuffle(['paper', 'can', 'peel', 'bottle', 'box']);
      s.items = place(n, 110, 640, 190, 520, 115).map((p, i) => ({ x: p.x, y: p.y, t: types[i % types.length], rot: rnd(-0.6, 0.6), in: 0, x0: 0, y0: 0 }));
      s.drag = null;
      s.left = n;
      s.lid = 0;
    },
    update(G, dt) {
      const s = G.s;
      s.lid = Math.max(0, s.lid - dt / 400);
      for (const it of s.items) {
        if (!it.in) continue;
        it.in += dt;
        const u = Math.min(1, it.in / 320);
        it.x = lerp(it.x0, BINX, u);
        it.y = lerp(it.y0, 380, u) - Math.sin(u * Math.PI) * 60 + (u >= 1 ? 0 : 0);
      }
    },
    draw(g, G) {
      const s = G.s;
      for (const it of s.items) if (it.in && it.in < 320) put(g, sLitter(it.t), it.x, it.y, it.rot + it.in * 0.01, 0.9, 0.9);
      contact(g, BINX, 566, 80, 10);
      put(g, sBin(), BINX, 470);
      put(g, sLid(), BINX - s.lid * 20, 396 - s.lid * 30, -s.lid * 0.6);
      for (const it of s.items) {
        if (it.in) continue;
        const lift = s.drag && s.drag.it === it ? 1.12 : 1;
        put(g, sLitter(it.t), it.x, it.y, it.rot, lift, lift);
      }
    },
    down(G, id, x, y) {
      const s = G.s;
      if (s.drag) return;
      for (let i = s.items.length - 1; i >= 0; i--) {
        const it = s.items[i];
        if (it.in || dist(x, y, it.x, it.y) > 66) continue;
        s.items.splice(i, 1);
        s.items.push(it);
        s.drag = { id, it, dx: it.x - x, dy: it.y - y };
        return;
      }
    },
    move(G, id, x, y) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      const it = s.drag.it;
      it.x = clamp(x + s.drag.dx, 40, 984);
      it.y = clamp(y + s.drag.dy, 120, 580);
      if (inBin(it)) binIt(G, it);
    },
    up(G, id) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      if (inBin(s.drag.it)) binIt(G, s.drag.it);
      s.drag = null;
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const it = G.s.items.find((o) => !o.in);
      if (it) botDrag(G, it.x, it.y, BINX, 420, 5, 60);
    },
  });
  const inBin = (it) => it.x > BINX - 100 && it.x < BINX + 100 && it.y > 320 && it.y < 580;
  function binIt(G, it) {
    const s = G.s;
    if (it.in) return;
    it.in = 1;
    it.x0 = it.x;
    it.y0 = it.y;
    if (s.drag && s.drag.it === it) s.drag = null;
    s.left--;
    s.lid = 1;
    G.fx.plonk();
    if (!s.left) G.win();
  }

  // Hold! (blow a bubble to the right size) ------------------------------
  const BBX = 512;
  const BBY = 300;
  game({
    id: 'bubble',
    cmd: 'Drži!',
    bg: '#56d6c3',
    pat: 'waves',
    dur: 4.8,
    kind: 'do',
    hold: true,
    scenery(g) {
      limb(g, [BBX, 640, BBX, BBY + 40], 10, '#ff9f43');
    },
    init(G) {
      const s = G.s;
      s.lo = 126;
      s.hi = s.lo + Math.max(26, 44 - 3 * G.lvl);
      s.r = 0;
      s.hold = null;
      s.rate = 110 * G.spd;
      s.fly = null;
      s.popT = 0;
      s.popR = 0;
      s.small = [];
      s.time = 0;
      s.hum = 0;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += dt;
      if (s.hold !== null && !G.done) {
        s.r += s.rate * k;
        s.hum -= dt;
        if (s.hum <= 0) {
          s.hum = 110;
          G.fx.hum(s.r);
        }
        if (s.r > s.hi + 24) {
          s.popT = 1;
          s.popR = s.r;
          s.r = 0;
          s.hold = null;
          G.fx.pop();
        }
      }
      if (s.popT) {
        s.popT += dt;
        if (s.popT > 340) s.popT = 0;
      }
      if (s.fly) {
        s.fly.y -= 120 * k;
        s.fly.t += dt;
      }
      for (let i = s.small.length - 1; i >= 0; i--) {
        const b = s.small[i];
        b.y -= 140 * k;
        b.x += Math.sin(s.time * 0.006 + i) * 40 * k;
        if (b.y < -60) s.small.splice(i, 1);
      }
    },
    draw(g, G) {
      const s = G.s;
      const mid = (s.lo + s.hi) / 2;
      const inBand = s.r >= s.lo && s.r <= s.hi;
      if (!s.fly) {
        g.save();
        g.fillStyle = inBand ? 'rgba(123,211,137,0.55)' : 'rgba(255,255,255,0.35)';
        g.beginPath();
        g.arc(BBX, BBY, s.hi, 0, TAU);
        g.arc(BBX, BBY, s.lo, 0, TAU, true);
        g.fill();
        g.setLineDash([14, 10]);
        g.lineWidth = 4;
        g.strokeStyle = INK;
        g.beginPath();
        g.arc(BBX, BBY, s.hi, 0, TAU);
        g.stroke();
        g.beginPath();
        g.arc(BBX, BBY, s.lo, 0, TAU);
        g.stroke();
        g.restore();
      }
      C(g, BBX, BBY, 34, null, 10);
      C(g, BBX, BBY, 34, null, 5, '#ff9f43');
      const bub = (x, y, r, faceOn) => {
        C(g, x, y, r, 'rgba(255,255,255,0.3)', 5);
        g.lineCap = 'round';
        g.lineWidth = Math.max(3, r * 0.06);
        g.strokeStyle = 'rgba(255,126,182,0.75)';
        g.beginPath();
        g.arc(x, y, r * 0.8, 0.2, 1.1);
        g.stroke();
        g.strokeStyle = 'rgba(76,195,240,0.75)';
        g.beginPath();
        g.arc(x, y, r * 0.8, 1.3, 2.0);
        g.stroke();
        E(g, x - r * 0.45, y - r * 0.45, r * 0.12, r * 0.22, 'rgba(255,255,255,0.85)', 0, 0.8);
        if (faceOn) face(g, x, y + r * 0.1, r / 60, 'joy');
      };
      for (const b of s.small) bub(b.x, b.y, b.r, false);
      if (s.r > 0) bub(BBX, BBY, s.r, s.r > mid * 0.75);
      if (s.fly) bub(s.fly.x + Math.sin(s.fly.t * 0.004) * 20, s.fly.y, s.fly.r, true);
      if (s.popT) burst(g, BBX, BBY, s.popT / 340, '#ffffff');
    },
    down(G, id) {
      const s = G.s;
      if (s.hold !== null || s.fly) return;
      s.hold = id;
      s.r = 16;
    },
    up(G, id) {
      const s = G.s;
      if (s.hold !== id) return;
      s.hold = null;
      if (s.r >= s.lo && s.r <= s.hi) {
        s.fly = { x: BBX, y: BBY, r: s.r, t: 0 };
        G.fx.right();
        G.win();
      } else if (s.r > 0) {
        s.small.push({ x: BBX, y: BBY, r: s.r });
        G.fx.plop();
      }
      s.r = 0;
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const s = G.s;
      if (s.hold === null && !s.fly) G.def.down(G, BOT_ID, BBX, BBY);
      else if (s.hold === BOT_ID && s.r >= (s.lo + s.hi) / 2) G.def.up(G, BOT_ID, BBX, BBY);
    },
  });

  // Keep it up! (the beach ball) -----------------------------------------
  const sBall = () =>
    spr('beachball', 124, 124, (g) => {
      const cols = ['#ff5a5f', '#ffffff', '#4c8dff', '#ffffff', '#ffd23f', '#ffffff'];
      C(g, 0, 0, 56, '#ffffff', 0);
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * TAU;
        const a1 = ((i + 1) / 6) * TAU;
        g.fillStyle = cols[i];
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(0, 0, 56, a0, a1);
        g.closePath();
        g.fill();
      }
      for (let i = 0; i < 6; i++) Ln(g, [0, 0, Math.cos((i / 6) * TAU) * 28, Math.sin((i / 6) * TAU) * 28 + 6, Math.cos((i / 6) * TAU) * 56, Math.sin((i / 6) * TAU) * 56], 3);
      C(g, 0, 0, 56, null);
      C(g, 0, 0, 10, '#ffffff', 4);
      shine(g, -26, -26, 8, 13, 0.8);
    });
  game({
    id: 'bounce',
    cmd: 'Ne daj da padne!',
    bg: '#ff6b5b',
    pat: 'stripes',
    dur: 4.6,
    kind: 'survive',
    scenery(g) {
      ground(g, 555, '#f2d27a');
      for (let i = 0; i < 10; i++) C(g, 60 + i * 100, 580, 4, '#d9b55a', 0);
    },
    init(G) {
      const s = G.s;
      s.x = rnd(380, 640);
      s.y = 210;
      s.vx = rnd(-60, 60);
      s.vy = 0;
      s.rot = 0;
      s.vr = 0;
      s.gr = 800 * Math.pow(G.spd, 0.8);
      s.kick = 0;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.kick += dt;
      s.vy += s.gr * k;
      s.x += s.vx * k;
      s.y += s.vy * k;
      s.rot += s.vr * k;
      if (s.x < 70) {
        s.x = 70;
        s.vx = Math.abs(s.vx);
      }
      if (s.x > 954) {
        s.x = 954;
        s.vx = -Math.abs(s.vx);
      }
      if (s.y < 150) {
        s.y = 150;
        s.vy = Math.abs(s.vy) * 0.5;
      }
      if (s.y >= 497) {
        s.y = 497;
        if (!G.done) {
          G.fx.thud();
          G.fail();
        }
        s.vy = -Math.abs(s.vy) * (G.done === 'win' ? 0.8 : 0.35);
        s.vx *= 0.7;
        s.kick = 0;
      }
    },
    draw(g, G) {
      const s = G.s;
      const h = clamp((497 - s.y) / 350, 0, 1);
      contact(g, s.x, 560, 54 * (1 - h * 0.5), 10 * (1 - h * 0.5));
      const w = wob(s.kick, 0.05, 0.012) * 0.16;
      put(g, sBall(), s.x, s.y, s.rot, 1 + w, 1 - w);
    },
    down(G, id, x, y) {
      const s = G.s;
      if (dist(x, y, s.x, s.y) > 56 + 74) return;
      s.vy = -(640 + 30 * G.lvl);
      s.vx = clamp(s.vx + (s.x - x) * 3, -300, 300);
      s.vr = (s.x - x) * 0.06;
      s.kick = 0;
      G.fx.boing();
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const s = G.s;
      if (s.vy > 0 && s.y > 360) botTap(G, s.x, s.y + 20, 120);
    },
  });

  // Jump! (the skipping rope) --------------------------------------------
  game({
    id: 'rope',
    cmd: 'Skoči!',
    bg: '#ffc94a',
    pat: 'rays',
    dur: 4.8,
    kind: 'survive',
    scenery(g) {
      ground(g, 522, '#7bc96f');
    },
    init(G) {
      const s = G.s;
      s.per = 1500 / Math.pow(G.spd, 0.8);
      s.w = TAU / s.per;
      s.th = TAU - s.w * 1300;
      s.jy = 0;
      s.vy = 0;
      s.trip = 0;
      const ks = shuffle([0, 1, 2, 3, 4, 5]);
      s.k1 = ks[0];
      s.k2 = ks[1];
      s.k3 = ks[2];
      s.time = 0;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += dt;
      if (s.trip) {
        s.trip += dt;
        return;
      }
      const before = s.th;
      s.th += s.w * dt;
      if (s.jy > 0 || s.vy < 0) {
        s.vy += 2000 * k;
        s.jy -= s.vy * k;
        if (s.jy <= 0) {
          s.jy = 0;
          s.vy = 0;
        }
      }
      if (Math.floor(before / TAU) !== Math.floor(s.th / TAU)) {
        if (s.jy < 24 && !G.done) {
          s.trip = 1;
          G.fx.wrong();
          G.fail();
        } else G.fx.whip();
      }
    },
    draw(g, G) {
      const s = G.s;
      const cy = 340 + 256 * Math.cos(s.th);
      const front = Math.sin(s.th) >= 0;
      const rope = () => Ln(g, [324, 438, 512, (438 + cy) / 2 + (cy - 438) * 0.25, 700, 438], front ? 8 : 6, front ? '#ff5a5f' : '#c94a4f');
      putKid(g, s.k1, 250, 522, 'out', 0, 'happy');
      putKid(g, s.k2, 774, 522, 'out', 0, 'happy');
      if (!front) rope();
      if (s.trip) putKid(g, s.k3, 512, 540, 'down', 0, 'meh', 1, wob(s.trip, 0.02, 0.004) * 0.25 - 0.15);
      else putKid(g, s.k3, 512, 522 - s.jy, s.jy > 0 ? 'cheer' : 'down', s.jy > 0 ? 1 : 0, s.jy > 0 ? 'wow' : 'happy');
      if (front) rope();
      contact(g, 512, 526, 40 - Math.min(20, s.jy * 0.2), 7);
    },
    down(G) {
      const s = G.s;
      if (s.trip || s.jy > 0 || s.vy !== 0) return;
      s.vy = -600;
      s.jy = 0.01;
      G.fx.boing();
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const s = G.s;
      const tp = (TAU - (((s.th % TAU) + TAU) % TAU)) / s.w;
      if (tp < 320 && tp > 160 && s.jy === 0) botTap(G, 512, 300);
    },
  });

  // Pump! (blow up the swim ring) ----------------------------------------
  function drawRing(g, x, y, r, sy, p) {
    g.save();
    g.translate(x, y);
    g.scale(1, sy);
    const ri = r * 0.42;
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#ffffff' : '#ff5a5f';
      g.beginPath();
      g.arc(0, 0, r, (i / 8) * TAU, ((i + 1) / 8) * TAU);
      g.arc(0, 0, ri, ((i + 1) / 8) * TAU, (i / 8) * TAU, true);
      g.closePath();
      g.fill();
    }
    C(g, 0, 0, r, null, LW / Math.max(0.4, sy));
    C(g, 0, 0, ri, mix('#ff9d5c', '#000000', 0.08), LW / Math.max(0.4, sy));
    if (p > 0.6) E(g, -r * 0.55, -r * 0.55, r * 0.1, r * 0.18, 'rgba(255,255,255,0.8)', 0, 0.8);
    g.restore();
  }
  game({
    id: 'pump',
    cmd: 'Pumpaj!',
    bg: '#ff9d5c',
    pat: 'zigzag',
    dur: 4.4,
    kind: 'do',
    big: true,
    scenery(g) {
      ground(g, 540, '#56c6e0');
      R(g, 240, 520, 120, 24, 8, '#5d4037');
    },
    init(G) {
      const s = G.s;
      s.n = G.big ? 18 : 9 + Math.min(5, G.lvl);
      s.p = 0;
      s.push = 0;
      s.puffs = [];
      s.won = 0;
      s.time = 0;
    },
    update(G, dt) {
      const k = dt / 1000;
      const s = G.s;
      s.time += dt;
      s.push = Math.max(0, s.push - k * 6);
      if (G.done === 'win') s.won += dt;
      for (let i = s.puffs.length - 1; i >= 0; i--) {
        const p = s.puffs[i];
        p.t += dt;
        if (p.t > 300) s.puffs.splice(i, 1);
      }
    },
    draw(g, G) {
      const s = G.s;
      const r = 130 * (0.35 + 0.65 * s.p);
      const sy = 0.3 + 0.7 * s.p;
      const bounce = s.won ? Math.abs(Math.sin(s.won * 0.012)) * 30 * Math.max(0, 1 - s.won / 1000) : 0;
      const ry = 540 - r * sy - bounce;
      limb(g, [330, 516, 420, 560, 560, 540, 680 - r * 0.9, ry + r * sy * 0.6], 6, '#3a3a4a');
      drawRing(g, 680, ry, r, sy, s.p);
      const ph = 60 * s.push;
      limb(g, [300, 396 + ph, 300, 330 + ph], 6, '#c0c7d6');
      R(g, 250, 316 + ph, 100, 22, 10, '#3a3a4a');
      R(g, 272, 396, 56, 130, 12, '#ff5a5f');
      Ln(g, [272, 420, 328, 420], 4, '#c94a4f');
      for (const p of s.puffs) {
        g.globalAlpha = 1 - p.t / 300;
        C(g, 680 - r * 0.9 + p.t * 0.1, ry + r * sy * 0.6 - p.t * 0.12, 8 + p.t * 0.03, '#ffffff', 3);
      }
      g.globalAlpha = 1;
      if (s.p === 0 && G.live) {
        const p = (s.time % 600) / 600;
        g.globalAlpha = 1 - p;
        C(g, 300, 326, 40 + p * 30, null, 5);
        g.globalAlpha = 1;
      }
    },
    down(G) {
      const s = G.s;
      if (s.p >= 1) return;
      s.p = Math.min(1, s.p + 1 / s.n + 1e-9);
      s.push = 1;
      s.puffs.push({ t: 0 });
      G.fx.pump(s.p);
      if (s.p >= 1) {
        G.fx.right();
        G.win();
      }
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      botTap(G, 300, 330, 70);
    },
  });

  // Zip up! --------------------------------------------------------------
  const ZT = 262;
  const ZB = 520;
  game({
    id: 'zip',
    cmd: 'Zakopčaj!',
    bg: '#4aa8ff',
    pat: 'snow',
    dur: 4.3,
    kind: 'do',
    scenery(g) {
      ground(g, 560, '#ffffff');
    },
    init(G) {
      const s = G.s;
      s.z = 0;
      s.drag = null;
      s.ki = rint(0, KIDS.length - 1);
      s.jc = pick(['#ff5a5f', '#ffd23f', '#7bd389', '#c58cff', '#ff9f43']);
      s.done = 0;
      s.lastZ = 0;
      s.time = 0;
    },
    update(G, dt) {
      const s = G.s;
      s.time += dt;
      if (s.done) s.done += dt;
    },
    draw(g, G) {
      const s = G.s;
      const k = KIDS[s.ki];
      const py = ZB - (ZB - ZT) * s.z;
      const gap = 64 * ((py - ZT) / (ZB - ZT));
      limb(g, [380, 280, 330, 400, 326, 480], 40, s.jc);
      limb(g, [644, 280, 694, 400, 698, 480], 40, s.jc);
      C(g, 326, 492, 22, '#4c8dff');
      C(g, 698, 492, 22, '#4c8dff');
      R(g, 448, ZT - 10, 128, ZB - ZT + 20, 10, '#fff7e8');
      for (let i = 0; i < 6; i++) Ln(g, [452, ZT + 20 + i * 40, 572, ZT + 20 + i * 40], 8, '#ff7eb6');
      P(g, [372, 270, 440, 236, 512 - gap, ZT, 512, py, 512, 560, 384, 560], s.jc, LW, true);
      P(g, [652, 270, 584, 236, 512 + gap, ZT, 512, py, 512, 560, 640, 560], s.jc, LW, true);
      pn = 0;
      for (let y = py; y < 556; y += 10) {
        pt(508, y);
        pt(516, y + 5);
      }
      g.beginPath();
      trace(g, false);
      g.lineWidth = 3;
      g.strokeStyle = INK;
      g.stroke();
      R(g, 410, ZT - 18, 204, 30, 14, mix(s.jc, '#000000', 0.15));
      const hy = 170;
      if (k.head === 'hijab') {
        E(g, 512, hy, 62, 66, k.hat);
        E(g, 512, hy + 6, 42, 46, k.skin, 4);
      } else {
        C(g, 512, hy, 54, k.skin);
        pn = 0;
        for (let i = 0; i <= 14; i++) {
          const a = Math.PI + (i / 14) * Math.PI;
          pt(512 + Math.cos(a) * 58, hy - 6 + Math.sin(a) * 50);
        }
        pt(560, hy - 4);
        pt(464, hy - 4);
        paint(g, s.jc);
        C(g, 512, hy - 60, 14, '#ffffff', 4);
      }
      face(g, 512, hy + 14, 1.5, s.z >= 1 ? 'joy' : 'brr');
      R(g, 498, py - 8, 28, 44, 9, '#c0c7d6', 4);
      C(g, 512, py + 26, 6, INK, 0);
      if (!s.drag && s.z < 1 && G.live) {
        const p = (s.time % 900) / 900;
        g.globalAlpha = 1 - p;
        C(g, 512, py + 14, 40 + p * 26, null, 5, '#ffffff');
        g.globalAlpha = 1;
      }
      if (s.z >= 1) {
        for (let i = 0; i < 3; i++) {
          const t = ((s.done + i * 300) % 900) / 900;
          g.globalAlpha = 1 - t;
          put(g, sHeart(true), 430 + i * 80, 120 - t * 60, 0, 0.5, 0.5);
          g.globalAlpha = 1;
        }
      }
    },
    down(G, id, x, y) {
      const s = G.s;
      const py = ZB - (ZB - ZT) * s.z;
      if (s.z >= 1 || s.drag || dist(x, y, 512, py + 14) > 90) return;
      s.drag = { id, dy: py - y };
    },
    move(G, id, x, y) {
      const s = G.s;
      if (!s.drag || s.drag.id !== id) return;
      const py = clamp(y + s.drag.dy, ZT, ZB);
      s.z = (ZB - py) / (ZB - ZT);
      if (Math.abs(s.z - s.lastZ) > 0.07) {
        s.lastZ = s.z;
        G.fx.zip();
      }
      if (s.z >= 0.95) {
        s.z = 1;
        s.drag = null;
        s.done = 1;
        G.fx.yum();
        G.win();
      }
    },
    up(G, id) {
      const s = G.s;
      if (s.drag && s.drag.id === id) s.drag = null;
    },
    bot(G, dt) {
      if (botBusy(G, dt)) return;
      const py = ZB - (ZB - ZT) * G.s.z;
      botDrag(G, 512, py + 10, 512, ZT - 20, 6, 100);
    },
  });

  const BYID = Object.fromEntries(GAMES.map((d) => [d.id, d]));

  // -------------------------------------------------------------- app --

  const PCOL = ['#ff5a5f', '#2f86eb', '#27b36a', '#f59e0b'];
  const PSHAPE = ['circle', 'square', 'triangle', 'star'];
  const SOLO_BG = '#5b3cc4';
  const WIN_WORDS = ['Bravo!', 'Super!', 'Tako je!', 'Odlično!', 'Uspjelo!'];
  const FAIL_WORDS = ['Ups!', 'Joj!', 'Zamalo!'];
  const IRIS = 240;
  const IDLE_ANIM = 14000;

  NNApps.register({
    id: 'micro',
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      if (ctx.palette && ctx.palette.font) FONT = ctx.palette.font;
      const fx = makeSfx(sound);
      cache.clear();

      let best = Number(store.get('best', 0)) || 0;

      // ---------------------------------------------------- state --

      let W = 0;
      let H = 0;
      let S = 1;
      let ox = 0;
      let oy = 0;
      let g = null;
      let raf = 0;
      let lastNow = 0;
      let disposed = false;

      let scene = 'menu'; // menu | pick | next | run | over | rank
      let sceneT = 0;
      let idleT = 0;
      let mode = 'solo';
      let players = [];
      let cur = 0;
      let phase = 'intro'; // intro | cmd | play | result
      let phT = 0;
      let G = null;
      let prevG = null;
      let bag = [];
      let lastId = '';
      let forceId = null;
      let lifeLost = false;
      let banner = null;
      let tempo = 1;
      let lvlNow = 0;
      let beat1 = 0;
      let beat2 = 0;
      let introDur = 0;
      let scroll = 0;
      let resultWin = false;
      let stampSpr = null;
      let shake = 0;
      let tickNext = 0;
      let firstTurn = false;
      let newBest = false;
      let rankList = [];
      const confetti = [];
      const pointers = new Map();
      let buttons = [];
      let pressed = null;
      const backs = new Map();
      const bgCache = new Map();

      // the test hook (dev harness only): autoplay and game choice
      const test = { auto: 'off', speed: 1, log: [] };

      // --------------------------------------------------- layout --

      function layout(w, h) {
        W = w;
        H = h;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        S = Math.min(w / VW, h / VH);
        ox = (w - VW * S) / 2;
        oy = (h - VH * S) / 2;
        const res = S * dpr;
        if (Math.abs(res - RES) > 0.01) {
          RES = res;
          cache.clear();
          backs.clear();
          bgCache.clear();
          if (G) G.back = backdrop(G.def);
          if (prevG) prevG.back = backdrop(prevG.def);
        }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        render(performance.now());
      }

      function backdrop(def) {
        let c = backs.get(def.id);
        if (c) {
          backs.delete(def.id);
          backs.set(def.id, c);
          return c;
        }
        c = document.createElement('canvas');
        c.width = Math.ceil(VW * RES);
        c.height = Math.ceil(VH * RES);
        const bg = c.getContext('2d');
        bg.setTransform(RES, 0, 0, RES, 0, 0);
        const keep = wobSeed;
        wobSeed = def.id.length * 3.3;
        paintPattern(bg, def.pat, def.bg);
        if (def.scenery) def.scenery(bg);
        wobSeed = keep;
        backs.set(def.id, c);
        while (backs.size > 4) backs.delete(backs.keys().next().value);
        return c;
      }

      /** A full-screen backdrop for the menus, painted once per size. */
      function sceneBg(key, paintFn, extra = 0) {
        let c = bgCache.get(key);
        if (c) return c;
        c = document.createElement('canvas');
        c.width = Math.ceil((VW + extra) * RES);
        c.height = Math.ceil(VH * RES);
        const bg = c.getContext('2d');
        bg.setTransform(RES, 0, 0, RES, 0, 0);
        paintFn(bg);
        bgCache.set(key, c);
        while (bgCache.size > 8) bgCache.delete(bgCache.keys().next().value);
        return c;
      }

      /** Diagonal stripes one period wider than the screen, for the scroll. */
      function stripes(col) {
        return sceneBg(`stripes${col}`, (bg) => {
          bg.fillStyle = col;
          bg.fillRect(0, 0, VW + 120, VH);
          bg.fillStyle = mix(col, '#000000', 0.12);
          bg.beginPath();
          for (let x = -VH; x < VW + 240; x += 120) {
            bg.moveTo(x, VH);
            bg.lineTo(x + 60, VH);
            bg.lineTo(x + 60 + VH * 0.6, 0);
            bg.lineTo(x + VH * 0.6, 0);
            bg.closePath();
          }
          bg.fill();
        }, 120);
      }

      // ---------------------------------------------------- flow --

      function setScene(name) {
        scene = name;
        sceneT = 0;
        idleT = 0;
        pressed = null;
        invalidate();
      }

      function toMenu() {
        G = null;
        prevG = null;
        players = [];
        confetti.length = 0;
        ctx.setBusy(false);
        setScene('menu');
      }

      function startRun(m, n) {
        mode = m;
        players = [];
        const count = m === 'solo' ? 1 : n;
        for (let i = 0; i < count; i++) {
          players.push({ i, name: m === 'solo' ? 'Ti' : `Igrač ${i + 1}`, col: m === 'solo' ? SOLO_BG : PCOL[i], lives: LIVES, score: 0, played: 0, lvlShown: 0, lostAt: -1 });
        }
        cur = 0;
        bag = [];
        lastId = '';
        G = null;
        prevG = null;
        lifeLost = false;
        confetti.length = 0;
        ctx.setBusy(true);
        if (m === 'solo') beginIntro();
        else {
          firstTurn = true;
          setScene('next');
        }
      }

      function chooseGame(big) {
        let id;
        if (forceId && BYID[forceId]) {
          id = forceId;
          forceId = null;
        } else if (big) {
          id = pick(GAMES.filter((d) => d.big && d.id !== lastId)).id;
        } else {
          if (!bag.length) {
            bag = shuffle(GAMES.map((d) => d.id));
            if (bag[bag.length - 1] === lastId) bag.unshift(bag.pop());
          }
          id = bag.pop();
          if (id === lastId && bag.length) {
            bag.unshift(id);
            id = bag.pop();
          }
        }
        lastId = id;
        return BYID[id];
      }

      function makeGame(def, lvl, big) {
        const spd = Math.min(2.2, 1 + 0.1 * lvl);
        const T = Math.max(def.dur * 620, (def.dur * 1000) / (1 + 0.07 * lvl)) * (big ? 1.8 : 1);
        const inst = { def, lvl, big, spd, T, t: 0, done: null, s: {}, fx, live: false, back: null };
        inst.win = () => finish(inst, true);
        inst.fail = () => finish(inst, false);
        def.init(inst);
        inst.back = backdrop(def);
        return inst;
      }

      function beginIntro() {
        const p = players[cur];
        lvlNow = Math.floor(p.played / 5);
        tempo = Math.min(2.1, 1 + 0.11 * lvlNow);
        const slot = p.played % 15 === 14;
        const def = chooseGame(slot);
        const big = slot && !!def.big;
        banner = big ? 'big' : lvlNow > p.lvlShown ? 'faster' : null;
        p.lvlShown = lvlNow;
        prevG = scene === 'run' ? G : null;
        G = makeGame(def, lvlNow, big);
        const lead = (lifeLost ? 560 : 320) + (banner ? 900 : 0);
        beat1 = lead;
        beat2 = lead + 380 / tempo;
        introDur = beat2 + 380 / tempo;
        scene = 'run';
        phase = 'intro';
        phT = 0;
        idleT = 0;
        invalidate();
      }

      function finish(inst, win) {
        if (inst !== G || inst.done || phase !== 'play') return;
        inst.done = win ? 'win' : 'fail';
        inst.live = false;
        const p = players[cur];
        p.played++;
        if (win) p.score++;
        else {
          p.lives--;
          p.lostAt = p.lives;
        }
        lifeLost = !win;
        resultWin = win;
        phase = 'result';
        phT = 0;
        stampSpr = stamp(win ? pick(WIN_WORDS) : pick(FAIL_WORDS), win);
        if (win) {
          fx.win();
          spray(512, 300, 34);
        } else {
          fx.fail();
          shake = 1;
        }
        test.log.push({ id: inst.def.id, win, big: inst.big, lvl: inst.lvl, player: cur });
      }

      function afterResult() {
        const p = players[cur];
        if (mode === 'solo') {
          if (p.lives <= 0) return toOver();
          return beginIntro();
        }
        if (resultWin) return beginIntro();
        let nxt = -1;
        for (let k = 1; k <= players.length; k++) {
          const j = (cur + k) % players.length;
          if (players[j].lives > 0) {
            nxt = j;
            break;
          }
        }
        if (nxt < 0) return toRank();
        cur = nxt;
        lifeLost = false;
        firstTurn = false;
        setScene('next');
      }

      function toOver() {
        const p = players[0];
        newBest = p.score > best;
        if (newBest) {
          best = p.score;
          store.set('best', best);
          spray(512, 250, 60);
          fx.cheer();
        }
        ctx.setBusy(false);
        setScene('over');
      }

      function toRank() {
        rankList = players.slice().sort((a, b) => b.score - a.score || a.i - b.i);
        let rank = 0;
        rankList.forEach((p, i) => {
          if (i === 0 || p.score !== rankList[i - 1].score) rank = i + 1;
          p.rank = rank;
        });
        spray(512, 200, 60);
        fx.cheer();
        ctx.setBusy(false);
        setScene('rank');
      }

      // ---------------------------------------------------- update --

      function step(dt) {
        sceneT += dt;
        idleT += dt;
        if (shake > 0) shake = Math.max(0, shake - dt / 360);
        for (let i = confetti.length - 1; i >= 0; i--) {
          const c = confetti[i];
          c.vy += 900 * (dt / 1000);
          c.x += c.vx * (dt / 1000);
          c.y += c.vy * (dt / 1000);
          c.r += c.vr * (dt / 1000);
          c.t += dt;
          if (c.y > VH + 30 || c.t > 2600) confetti.splice(i, 1);
        }
        if (scene !== 'run') return;
        const before = phT;
        phT += dt;
        const crossed = (t) => before < t && phT >= t;
        if (phase === 'intro') {
          scroll += dt * (0.09 + 0.07 * lvlNow);
          if (banner && crossed(140)) banner === 'big' ? fx.big() : fx.faster();
          if (crossed(beat1)) fx.beat(0, lvlNow);
          if (crossed(beat2)) fx.beat(1, lvlNow);
          if (phT >= introDur) {
            phase = 'cmd';
            phT = 0;
            prevG = null;
            fx.go();
          }
        } else if (phase === 'cmd') {
          if (phT >= cmdDur()) {
            phase = 'play';
            phT = 0;
            G.live = true;
            tickNext = G.T - 1000;
            if (G.def.hold && G.def.down) for (const [id, p] of pointers) G.def.down(G, id, p.x, p.y);
          }
        } else if (phase === 'play') {
          G.t += dt;
          if (test.auto === 'win' && G.def.bot) G.def.bot(G, dt);
          else if (test.auto === 'fail' && G.t > 350) G.fail();
          if (phase === 'play') G.def.update(G, dt);
          if (phase === 'play' && G.t >= tickNext && tickNext < G.T) {
            fx.tick(tickNext > G.T - 300);
            tickNext += 250;
          }
          if (phase === 'play' && G.t >= G.T) {
            if (G.def.kind === 'survive') finish(G, true);
            else {
              fx.fizz();
              finish(G, false);
            }
          }
        } else if (phase === 'result') {
          G.def.update(G, dt);
          if (phT >= resultDur()) afterResult();
        }
      }

      const cmdDur = () => Math.max(560, 950 / tempo);
      const resultDur = () => Math.max(760, 1100 / Math.sqrt(tempo));

      function spray(x, y, n) {
        for (let i = 0; i < n; i++) {
          const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05);
          const v = rnd(300, 760);
          confetti.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(0, TAU), vr: rnd(-9, 9), col: pick(BRIGHT), w: rnd(8, 14), h: rnd(12, 22), t: 0 });
        }
      }

      // ---------------------------------------------------- render --

      function invalidate() {
        if (raf || !W || disposed || document.hidden) return;
        lastNow = performance.now();
        raf = requestAnimationFrame(frame);
      }

      function animating() {
        if (scene === 'run') return true;
        if (confetti.length) return true;
        return idleT < IDLE_ANIM;
      }

      function frame(now) {
        raf = 0;
        if (disposed) return;
        let dt = Math.min(50, Math.max(0, now - lastNow)) * test.speed;
        lastNow = now;
        boil = Math.floor(now / 140) % 2;
        while (dt > 0) {
          const d = Math.min(25, dt);
          step(d);
          dt -= d;
        }
        render(now);
        if (!document.hidden && animating()) raf = requestAnimationFrame(frame);
      }

      function render(now) {
        if (!g || !W) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.fillStyle = INK;
        g.fillRect(0, 0, W, H);
        let sx = 0;
        let sy = 0;
        if (shake > 0) {
          sx = Math.sin(now * 0.09) * 12 * shake;
          sy = Math.cos(now * 0.11) * 8 * shake;
        }
        g.setTransform(dpr * S, 0, 0, dpr * S, dpr * (ox + sx * S), dpr * (oy + sy * S));
        wobSeed = boil * 5.3;
        buttons = [];
        if (scene === 'menu') drawMenu(now);
        else if (scene === 'pick') drawPick(now);
        else if (scene === 'next') drawNext(now);
        else if (scene === 'over') drawOver(now);
        else if (scene === 'rank') drawRank(now);
        else drawRun(now);
        drawConfetti();
      }

      function drawConfetti() {
        for (const c of confetti) {
          g.save();
          g.translate(c.x, c.y);
          g.rotate(c.r);
          g.fillStyle = c.col;
          g.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
          g.lineWidth = 2.5;
          g.strokeStyle = INK;
          g.strokeRect(-c.w / 2, -c.h / 2, c.w, c.h);
          g.restore();
        }
      }

      function drawGame(inst) {
        g.drawImage(inst.back, 0, 0, VW, VH);
        inst.def.draw(g, inst);
      }

      function iris(r, inside) {
        g.save();
        g.beginPath();
        g.arc(512, 300, Math.max(0.5, r), 0, TAU);
        g.clip();
        inside();
        g.restore();
        g.lineWidth = 14;
        g.strokeStyle = INK;
        g.beginPath();
        g.arc(512, 300, Math.max(0.5, r), 0, TAU);
        g.stroke();
      }

      function drawRun(now) {
        if (phase === 'intro') {
          drawIntro(now);
          if (prevG && phT < IRIS) iris(620 * (1 - easeIn(phT / IRIS)), () => drawGame(prevG));
          return;
        }
        if (phase === 'cmd' && phT < IRIS) {
          drawIntro(now);
          iris(620 * easeOut(phT / IRIS), () => drawGame(G));
        } else drawGame(G);
        const left = phase === 'cmd' ? 1 : phase === 'play' ? 1 - G.t / G.T : Math.max(0, 1 - G.t / G.T);
        drawFuse(left, now, phase === 'play');
        if (phase === 'cmd') drawCmd(phT, 1);
        else if (phase === 'play' && phT < 260) drawCmd(cmdDur() + phT, 1 - phT / 260);
        if (phase === 'result') drawStamp();
      }

      /** The command word: pops in big, then flies up and away. */
      function drawCmd(t, alpha) {
        const def = G.def;
        const size = fitSize(def.cmd, 128, 880);
        const sp = txt(def.cmd, size, '#ffffff');
        const end = cmdDur();
        let sc = easeBack(t / 260);
        let y = 300;
        const w = wob(t - 120, 0.03, 0.007) * 0.14;
        let sx = sc * (1 + w);
        let sy = sc * (1 - w);
        if (t > end) {
          const u = clamp((t - end) / 260, 0, 1);
          sx *= 1 - u * 0.6;
          sy *= 1 - u * 0.6;
          y = lerp(300, 60, easeIn(u));
          sc *= 1 - u * 0.6;
        }
        g.globalAlpha = clamp(alpha, 0, 1);
        put(g, burstSpr(), 512, y, -0.05 + Math.sin(t * 0.004) * 0.02, Math.max(0.01, sc * Math.max(0.7, sp.w / 760)), Math.max(0.01, sc));
        put(g, sp, 512, y, -0.06, Math.max(0.01, sx), Math.max(0.01, sy));
        g.globalAlpha = 1;
      }

      const burstSpr = () => spr('cmdBurst', 830, 390, (c) => P(c, burstPts(0, 0, 370, 280, 14).map((v, i) => (i % 2 ? v * 0.5 : v)), '#ffd23f', 7, true));

      function stamp(word, win) {
        return spr(`stamp${word}${win}`, 420, 260, (c) => {
          const pts = win ? burstPts(0, 0, 200, 150, 12).map((v, i) => (i % 2 ? v * 0.62 : v * 0.95)) : null;
          if (win) P(c, pts, '#7bd389', 7, true);
          else
            blobs(
              c,
              [
                [-110, 10, 70],
                [-40, -30, 80],
                [50, -26, 76],
                [120, 12, 64],
                [0, 40, 76],
              ],
              '#ff8552',
              7,
            );
          const t = txt(word, fitSize(word, 84, 330), '#ffffff');
          c.drawImage(t.c[0], -t.w / 2, -t.h / 2, t.w, t.h);
        }, 2);
      }

      function drawStamp() {
        const t = phT;
        const sc = easeBack(t / 240);
        const rot = (resultWin ? -0.12 : 0.1) + (1 - Math.min(1, t / 240)) * (resultWin ? -0.5 : 0.5);
        put(g, stampSpr, 512, resultWin ? 300 : 290, rot, Math.max(0.01, sc), Math.max(0.01, sc));
      }

      function rope(red) {
        const key = `rope${red}`;
        return spr(key, 760, 26, (c) => {
          R(c, -380, -13, 760, 26, 13, red ? '#ff8a6b' : PAPER, 4.5);
          c.strokeStyle = red ? '#d9533a' : '#e0c99a';
          c.lineWidth = 5;
          c.beginPath();
          for (let x = -370; x < 380; x += 22) {
            c.moveTo(x, 9);
            c.lineTo(x + 12, -9);
          }
          c.stroke();
        });
      }

      function drawFuse(left, now, live) {
        const x0 = 108;
        const x1 = 858;
        const y = 40;
        const red = live && G.T * left < 1000;
        const sp = rope(red);
        const len = Math.max(0, (x1 - x0) * left);
        const c = sp.c[0];
        const pad = (sp.w - 760) / 2;
        const srcW = ((pad + len) / sp.w) * c.width;
        if (len > 1) g.drawImage(c, 0, 0, srcW, c.height, x0 - pad, y - sp.h / 2, pad + len, sp.h);
        C(g, x0 - 6, y, 12, INK, 0);
        if (left <= 0) return;
        const sx = x0 + len;
        const pulse = red ? 1.25 + Math.sin(now * 0.04) * 0.15 : 1 + Math.sin(now * 0.03) * 0.1;
        put(g, sparkSpr(), sx, y, now * 0.008, pulse, pulse);
        if (live) {
          g.strokeStyle = INK;
          g.lineWidth = 3.5;
          g.lineCap = 'round';
          g.beginPath();
          for (let i = 0; i < 4; i++) {
            const a = now * 0.02 + i * 1.7;
            const r = 22 + ((now * 0.12 + i * 9) % 14);
            g.moveTo(sx + Math.cos(a) * r, y + Math.sin(a) * r);
            g.lineTo(sx + Math.cos(a) * (r + 7), y + Math.sin(a) * (r + 7));
          }
          g.stroke();
        }
      }
      const sparkSpr = () =>
        spr('spark', 60, 60, (c) => {
          P(c, starPts(0, 0, 26, 11, 7), '#ffd23f', 4.5, false);
          P(c, starPts(0, 0, 13, 6, 5), '#ff5a5f', 0, false);
        });

      function heartsRow(x, y, p, anim) {
        put(g, spr('heartCard', 370, 96, (c) => R(c, -180, -44, 360, 88, 44, PAPER, 6)), x, y);
        for (let i = 0; i < LIVES; i++) {
          const hx = x + (i - (LIVES - 1) / 2) * 80;
          if (i < p.lives) {
            const b = anim >= 0 ? Math.max(0, Math.sin((anim - i * 60) * 0.012)) * 0.12 * Math.max(0, 1 - anim / 1500) : 0;
            put(g, sHeart(true), hx, y, 0, 1 + b, 1 + b);
          } else {
            put(g, sHeart(false), hx, y);
            if (i === p.lives && anim >= 0 && lifeLost && anim < 560) {
              const t = anim / 560;
              g.globalAlpha = 1 - t;
              put(g, sHeart(true), hx, y - 50 * easeOut(t), t * 0.8, 1 + t * 0.7, 1 + t * 0.7);
              g.globalAlpha = 1;
            }
          }
        }
      }

      function drawIntro(now) {
        const p = players[cur];
        const col = mode === 'solo' ? SOLO_BG : p.col;
        const sbg = stripes(col);
        g.drawImage(sbg, -(scroll % 120), 0, VW + 120, VH);
        // the score drops in, squashes on the first beat, hops on the second
        const t = phT;
        let y = 280;
        let sx = 1;
        let sy = 1;
        if (t < beat1) {
          const u = clamp((t - (beat1 - 260)) / 260, 0, 1);
          y = lerp(-140, 280, easeIn(u));
          sx = 0.86;
          sy = 1.18;
        } else if (t < beat2) {
          const u = (t - beat1) / (beat2 - beat1);
          y = 280 - Math.sin(u * Math.PI) * 46;
          const w = wob(t - beat1, 0.03, 0.006);
          sx = 1 + 0.28 * w;
          sy = 1 - 0.28 * w;
        } else {
          const w = wob(t - beat2, 0.03, 0.006);
          sx = 1 + 0.22 * w;
          sy = 1 - 0.22 * w;
        }
        if (mode !== 'solo') {
          put(g, nameChip(p), 512, 108);
        } else put(g, txt('Bodovi', 34, '#ffffff'), 512, 112);
        put(g, txt(String(p.score), 150, '#ffd23f'), 512, y, 0, sx, sy);
        heartsRow(512, 450, p, lifeLost ? t : -1);
        // speed: one arrow per level
        const n = Math.min(8, lvlNow + 1);
        put(g, txt('Brzina', 26, '#ffffff', { sh: 3 }), 512 - n * 17 - 52, 548);
        for (let i = 0; i < n; i++) {
          const ax = 512 - n * 17 + 16 + i * 34;
          const hop = t > beat1 ? Math.max(0, Math.sin((t - beat1 - i * 40) * 0.02)) * 4 : 0;
          put(g, chevSpr(), ax, 548 - hop);
        }
        if (banner && t > 140) {
          const u = clamp((t - 140) / 220, 0, 1);
          const out = clamp((t - (beat1 - 300)) / 200, 0, 1);
          if (out < 1) {
            const sc = lerp(2.2, 1, easeOut(u)) + wob(t - 360, 0.04, 0.008) * 0.06;
            put(g, bannerSpr(banner), 512 - easeIn(out) * 900, 286 - out * 60, -0.05 - out * 0.2, sc, sc);
          }
        }
      }
      const chevSpr = () => spr('chev', 34, 34, (c) => P(c, [-12, -14, 4, -14, 16, 0, 4, 14, -12, 14, 0, 0], '#ffd23f', 4, true));
      const bannerSpr = (kind) =>
        spr(`banner${kind}`, 560, 120, (c) => {
          const col = kind === 'big' ? '#ff5a5f' : '#ffd23f';
          P(c, [-270, -44, 270, -50, 252, 0, 274, 46, -266, 50, -250, 2], col, 7, true);
          const t = txt(kind === 'big' ? 'Velika igra!' : 'Brže!', 74, kind === 'big' ? '#ffffff' : '#ff5a5f');
          c.drawImage(t.c[0], -t.w / 2, -t.h / 2, t.w, t.h);
        }, 1);
      const nameChip = (p) =>
        spr(`chip${p.i}${p.name}`, 330, 80, (c) => {
          R(c, -150, -34, 300, 68, 34, PAPER, 6);
          playerBadge(c, -112, 0, p.i, 20);
          const t = txt(p.name, 40, INK, { lw: 0, sh: 0 });
          c.drawImage(t.c[0], -t.w / 2 + 18, -t.h / 2, t.w, t.h);
        }, 1);
      function playerBadge(c, x, y, i, r) {
        const shp = PSHAPE[i];
        if (shp === 'circle') C(c, x, y, r, PCOL[i], 4);
        else if (shp === 'square') R(c, x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7, 4, PCOL[i], 4);
        else if (shp === 'triangle') P(c, [x, y - r, x + r, y + r * 0.8, x - r, y + r * 0.8], PCOL[i], 4);
        else P(c, starPts(x, y + 2, r * 1.15, r * 0.52), PCOL[i], 4, false);
      }

      // buttons: a pill with a hard shadow; pressed ones sink
      function button(id, x, y, w, h, fill, label, size, labelCol = '#ffffff') {
        buttons.push({ id, x: x - w / 2, y: y - h / 2, w, h });
        const down = pressed === id;
        put(g, spr(`pillS${w}${h}`, w, h, (c) => R(c, -w / 2, -h / 2, w, h, h / 2, INK, 0), 1), x, y + 8);
        const dy = down ? 6 : 0;
        put(g, spr(`pill${w}${h}${fill}`, w, h, (c) => R(c, -w / 2, -h / 2, w, h, h / 2, fill, 6)), x, y + dy);
        put(g, txt(label, size, labelCol, labelCol === INK ? { lw: 0, sh: 0 } : {}), x, y + dy + 2);
      }

      function sunburst(key, a, b) {
        return sceneBg(key, (bg) => {
          bg.fillStyle = a;
          bg.fillRect(0, 0, VW, VH);
          bg.fillStyle = b;
          bg.beginPath();
          for (let i = 0; i < 32; i += 2) {
            const a0 = (i / 32) * TAU;
            const a1 = ((i + 1) / 32) * TAU;
            bg.moveTo(512, 300);
            bg.lineTo(512 + Math.cos(a0) * 1300, 300 + Math.sin(a0) * 1300);
            bg.lineTo(512 + Math.cos(a1) * 1300, 300 + Math.sin(a1) * 1300);
            bg.closePath();
          }
          bg.fill();
          const r = seeded(42);
          bg.fillStyle = mix(b, '#ffffff', 0.25);
          bg.beginPath();
          for (let i = 0; i < 40; i++) {
            const x = r() * VW;
            const y = r() * VH;
            bg.moveTo(x + 4, y);
            bg.arc(x, y, 4, 0, TAU);
          }
          bg.fill();
        });
      }

      const LOGO = [
        ['Z', '#ffd23f'],
        ['i', '#3ddbb5'],
        ['p', '#ff7eb6'],
        [' ', ''],
        ['Z', '#4cc3f0'],
        ['a', '#ffd23f'],
        ['p', '#7bd389'],
      ];

      function drawLogo(cx, cy, t) {
        put(g, spr('bolt', 200, 260, (c) => P(c, [10, -120, -60, 10, -6, 10, -30, 120, 70, -24, 14, -24, 44, -120], '#ffffff', 7, true)), cx, cy, 0.12);
        let x = cx - 250;
        LOGO.forEach(([ch, col], i) => {
          if (ch === ' ') {
            x += 62;
            return;
          }
          const sp = txt(ch, 150, col, { lw: 20, sh: 12 });
          const ph = t * 0.006 - i * 0.7;
          const hop = Math.max(0, Math.sin(ph)) * 18;
          const w = Math.max(0, -Math.sin(ph)) * 0.12;
          put(g, sp, x + sp.w / 2 - 14, cy - hop + 10, (i % 2 ? 0.06 : -0.06), 1 + w, 1 - w);
          x += sp.w - 34;
        });
      }

      function drawMenu(now) {
        g.drawImage(sunburst('menuBg', '#ff6b4a', '#ff7f5c'), 0, 0, VW, VH);
        drawLogo(512, 190, idleT < IDLE_ANIM ? now : 0);
        put(g, spr('tagline', 520, 60, (c) => {
          R(c, -240, -26, 480, 52, 26, INK, 0);
          const t = txt('Mini igrice. Super brze!', 32, '#ffffff', { lw: 0, sh: 0 });
          c.drawImage(t.c[0], -t.w / 2, -t.h / 2, t.w, t.h);
        }, 1), 512, 318);
        button('solo', 300, 438, 320, 112, '#ffd23f', 'Jedan igrač', 44);
        button('party', 724, 438, 400, 112, '#3ddbb5', 'Igraj s drugima', 40);
        put(g, txt(best ? `Rekord: ${best}` : 'Postavi rekord!', 28, '#ffffff', { sh: 3 }), 300, 532);
        put(g, txt('2 do 4 igrača', 28, '#ffffff', { sh: 3 }), 724, 532);
      }

      function drawPick(now) {
        g.drawImage(sunburst('pickBg', '#3ddbb5', '#4fe3c0'), 0, 0, VW, VH);
        put(g, txt('Koliko igrača?', 62, '#ffffff'), 512, 130);
        for (let k = 0; k < 3; k++) {
          const n = k + 2;
          const x = 512 + (k - 1) * 240;
          const y = 320;
          buttons.push({ id: `n${n}`, x: x - 100, y: y - 100, w: 200, h: 200 });
          const down = pressed === `n${n}`;
          put(g, spr('pickS', 200, 200, (c) => C(c, 0, 0, 92, INK, 0), 1), x, y + 9);
          const dy = down ? 7 : 0;
          const bob = idleT < IDLE_ANIM ? Math.sin(now * 0.004 + k) * 4 : 0;
          put(g, spr('pickC', 200, 200, (c) => C(c, 0, 0, 92, PAPER, 7)), x, y + dy + bob);
          put(g, txt(String(n), 100, '#ffd23f'), x, y - 14 + dy + bob);
          for (let i = 0; i < n; i++) {
            put(g, spr(`badge${i}`, 40, 40, (c) => playerBadge(c, 0, 0, i, 13), 1), x + (i - (n - 1) / 2) * 34, y + 56 + dy + bob);
          }
        }
        button('back', 512, 520, 220, 76, PAPER, 'Nazad', 38, INK);
      }

      function drawNext(now) {
        const p = players[cur];
        g.drawImage(stripes(p.col), 0, 0, VW + 120, VH);
        const t = sceneT;
        const sc = easeBack(t / 300);
        put(g, txt(firstTurn ? 'Počinje:' : 'Na redu:', 54, '#ffffff'), 512, 90);
        put(g, spr(`nextCard${p.i}`, 560, 130, (c) => {
          R(c, -260, -56, 520, 112, 56, PAPER, 7);
          playerBadge(c, -200, 0, p.i, 32);
          const tt = txt(p.name, 76, INK, { lw: 0, sh: 0 });
          c.drawImage(tt.c[0], -tt.w / 2 + 30, -tt.h / 2, tt.w, tt.h);
        }, 1), 512, 196, -0.03, Math.max(0.01, sc), Math.max(0.01, sc));
        heartsRow(512, 330, p, -1);
        put(g, txt(`Bodovi: ${p.score}`, 34, '#ffffff', { sh: 3 }), 512, 392);
        const pulse = idleT < IDLE_ANIM ? 1 + Math.sin(now * 0.008) * 0.05 : 1;
        buttons.push({ id: 'go', x: 512 - 90, y: 490 - 80, w: 180, h: 160 });
        const dy = pressed === 'go' ? 7 : 0;
        put(g, spr('goS', 180, 180, (c) => C(c, 0, 0, 78, INK, 0), 1), 512, 498);
        put(g, spr('goC', 180, 180, (c) => C(c, 0, 0, 78, '#ffd23f', 7)), 512, 490 + dy, 0, pulse, pulse);
        put(g, txt('Kreni!', 46, '#ffffff'), 512, 490 + dy, -0.05, pulse, pulse);
      }

      function drawOver(now) {
        g.drawImage(sunburst('overBg', '#2bb3a3', '#36c2b1'), 0, 0, VW, VH);
        const p = players[0];
        const t = sceneT;
        put(g, txt('Lijepo odigrano!', 66, '#ffffff'), 512, 100);
        const sc = easeBack(t / 360);
        put(g, txt(String(p.score), 170, '#ffd23f'), 512, 245, 0, Math.max(0.01, sc), Math.max(0.01, sc));
        put(g, txt(plural(p.score, 'pobjeda', 'pobjede', 'pobjeda'), 32, '#ffffff', { sh: 3 }), 512, 345);
        if (newBest) {
          const s2 = easeBack((t - 400) / 300);
          if (t > 400) put(g, stamp('Novi rekord!', true), 790, 230, 0.15, Math.max(0.01, s2 * 0.62), Math.max(0.01, s2 * 0.62));
        } else put(g, txt(`Rekord: ${best}`, 34, '#ffffff', { sh: 3 }), 512, 392);
        button('again', 340, 500, 280, 100, '#ffd23f', 'Igraj opet', 42);
        button('menu', 684, 500, 280, 100, PAPER, 'Meni', 48, INK);
      }

      function drawRank(now) {
        g.drawImage(sunburst('rankBg', '#5b3cc4', '#6847d2'), 0, 0, VW, VH);
        put(g, txt('Bravo svima!', 54, '#ffffff'), 512, 82);
        const n = rankList.length;
        const top = Math.max(1, rankList[0].score);
        const colW = 150;
        const gap = 40;
        const x0 = 512 - ((n - 1) * (colW + gap)) / 2;
        const base = 450;
        rankList.forEach((p, i) => {
          const x = x0 + i * (colW + gap);
          const grow = easeOut((sceneT - i * 120) / 700);
          const h = Math.max(20, (60 + 160 * (p.score / top)) * grow);
          R(g, x - colW / 2, base - h, colW, h + 6, 16, p.col, 6);
          put(g, txt(String(p.rank), 64, '#ffffff'), x, base - h / 2 + 4);
          put(g, txt(String(p.score), 50, '#ffd23f'), x, base - h - 36);
          if (p.rank === 1 && grow > 0.9) put(g, crownSpr(), x, base - h - 96, Math.sin(now * 0.004) * 0.08);
          put(g, spr(`rankName${p.i}`, 170, 50, (c) => {
            R(c, -78, -22, 156, 44, 22, PAPER, 5);
            playerBadge(c, -54, 0, p.i, 11);
            const tt = txt(p.name, 26, INK, { lw: 0, sh: 0 });
            c.drawImage(tt.c[0], -tt.w / 2 + 12, -tt.h / 2, tt.w, tt.h);
          }, 1), x, base + 32);
        });
        button('again', 340, 548, 260, 76, '#ffd23f', 'Igraj opet', 36);
        button('menu', 684, 548, 260, 76, PAPER, 'Meni', 40, INK);
      }
      const crownSpr = () => spr('crown', 110, 80, (c) => {
        P(c, [-46, 28, -50, -22, -24, 4, 0, -32, 24, 4, 50, -22, 46, 28], '#ffd23f', 6, true);
        C(c, 0, 10, 7, '#ff5a5f', 3.5);
      });

      // ---------------------------------------------------- input --

      function local(e) {
        const r = fit.canvas.getBoundingClientRect();
        return [(e.clientX - r.left - ox) / S, (e.clientY - r.top - oy) / S];
      }

      function hit(x, y) {
        for (let i = buttons.length - 1; i >= 0; i--) {
          const b = buttons[i];
          if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
        }
        return null;
      }

      function onDown(e) {
        e.preventDefault();
        const [x, y] = local(e);
        try {
          fit.canvas.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic pointers can't be captured */
        }
        pointers.set(e.pointerId, { x, y });
        sound.unlock();
        idleT = 0;
        if (scene === 'run') {
          if (phase === 'play' && G && !G.done && G.def.down) G.def.down(G, e.pointerId, x, y);
        } else {
          pressed = hit(x, y);
          if (pressed) sound.ui.tap();
        }
        invalidate();
      }

      function onMove(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        const [x, y] = local(e);
        p.x = x;
        p.y = y;
        if (scene === 'run' && phase === 'play' && G && !G.done && G.def.move) G.def.move(G, e.pointerId, x, y);
      }

      function onUp(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        const [x, y] = local(e);
        if (scene === 'run') {
          if (phase === 'play' && G && !G.done && G.def.up) G.def.up(G, e.pointerId, x, y);
          return;
        }
        const id = pressed;
        pressed = null;
        if (id && hit(x, y) === id) activate(id);
        invalidate();
      }

      function onCancel(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (scene === 'run' && phase === 'play' && G && !G.done && G.def.up) G.def.up(G, e.pointerId, p.x, p.y);
        pressed = null;
      }

      function activate(id) {
        if (scene === 'menu') {
          if (id === 'solo') startRun('solo', 1);
          else if (id === 'party') setScene('pick');
        } else if (scene === 'pick') {
          if (id === 'back') setScene('menu');
          else if (id[0] === 'n') startRun('party', Number(id.slice(1)));
        } else if (scene === 'next') {
          if (id === 'go') beginIntro();
        } else if (scene === 'over' || scene === 'rank') {
          if (id === 'again') startRun(mode, players.length);
          else if (id === 'menu') toMenu();
        }
      }

      function onKey(e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (scene === 'menu') startRun('solo', 1);
        else if (scene === 'next') beginIntro();
        else if (scene === 'over' || scene === 'rank') startRun(mode, players.length);
        else return;
        e.preventDefault();
      }

      function onVisibility() {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
        } else invalidate();
      }

      const preventMenu = (e) => e.preventDefault();

      // ---------------------------------------------------- mount --

      const fit = kit.fitCanvas(el, (w, h) => layout(w, h));
      g = fit.ctx;
      fit.canvas.style.touchAction = 'none';
      fit.canvas.addEventListener('pointerdown', onDown);
      fit.canvas.addEventListener('pointermove', onMove);
      fit.canvas.addEventListener('pointerup', onUp);
      fit.canvas.addEventListener('pointercancel', onCancel);
      fit.canvas.addEventListener('contextmenu', preventMenu);
      window.addEventListener('keydown', onKey);
      document.addEventListener('visibilitychange', onVisibility);
      ctx.setBusy(false);
      ctx.onBack(() => {
        if (scene === 'menu') return false;
        if (scene === 'pick') setScene('menu');
        else toMenu();
        sound.ui.back();
        return true;
      });
      if (document.fonts && document.fonts.load) {
        document.fonts
          .load(`600 40px ${FONT}`)
          .then(() => {
            if (disposed) return;
            for (const k of [...cache.keys()]) if (k[0] === 'T' || k.startsWith('stamp') || k.startsWith('banner') || k.startsWith('chip') || k.startsWith('next') || k.startsWith('rank') || k === 'tagline') cache.delete(k);
            invalidate();
          })
          .catch(() => {});
      }

      const devHook = /\/dev\//.test(location.pathname);
      if (devHook) {
        window.__micro = {
          ids: GAMES.map((d) => d.id),
          test,
          force: (id) => {
            forceId = id;
          },
          start: (m = 'solo', n = 2) => startRun(m, n),
          go: () => scene === 'next' && beginIntro(),
          menu: () => toMenu(),
          info: () => ({
            scene,
            phase,
            game: G && G.def.id,
            cmd: G && G.def.cmd,
            big: G && G.big,
            lvl: G && G.lvl,
            done: G && G.done,
            t: G && G.t,
            T: G && G.T,
            cur,
            players: players.map((p) => ({ name: p.name, lives: p.lives, score: p.score, played: p.played })),
            best,
          }),
          state: () => G && G.s,
        };
      }

      return () => {
        disposed = true;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        fit.canvas.removeEventListener('pointerdown', onDown);
        fit.canvas.removeEventListener('pointermove', onMove);
        fit.canvas.removeEventListener('pointerup', onUp);
        fit.canvas.removeEventListener('pointercancel', onCancel);
        fit.canvas.removeEventListener('contextmenu', preventMenu);
        window.removeEventListener('keydown', onKey);
        document.removeEventListener('visibilitychange', onVisibility);
        pointers.clear();
        fit.dispose();
        cache.clear();
        backs.clear();
        bgCache.clear();
        confetti.length = 0;
        G = null;
        prevG = null;
        if (devHook) delete window.__micro;
        ctx.setBusy(false);
        W = 0;
      };
    },
  });
})();

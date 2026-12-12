/*
 * Moonlit Pairs: twelve cards, six pairs, laid out on a kilim on the floor
 * of a room at night. Moonlight falls through the window onto the floor and
 * onto a ginger cat asleep on its cushion. Each round deals six of nine
 * pictures (crescent, star, fenjer, mosque, tulip, džezva, pigeon, cat,
 * Stari Most) and lays a different rug. Turn two at a time; find all six
 * in as few moves as you can.
 *
 * Every card side is painted once into an offscreen canvas; a flip is just
 * that picture squeezed sideways. The floor, rug and everything on it are
 * one painted picture; only the cat, a moth and dust in the moonlight move.
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const COLS = 4;
  const ROWS = 3;
  const PAIRS = 6;
  const FLIP_MS = 340;
  const SHOW_MS = 800; // a miss stays face up this long
  const DEAL_MS = 460;
  const POP_MS = 420;
  const RUG_FADE_MS = 700;
  const ASPECT = 0.78; // card width / height
  const MAX_PARTICLES = 220;
  const MAX_CONF = 90;
  const MOTES = 14;

  const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
  const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
  const easeOutBack = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
  const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
  /** Bosnian counting: 1 potez, 2-4 poteza, 5+ poteza (11-14 count as 5+). */
  const plural = (n, one, few, many) => {
    const t = n % 10;
    const h = n % 100;
    return t === 1 && h !== 11 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
  };

  function makeCanvas(w, h, S) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * S));
    c.height = Math.max(1, Math.ceil(h * S));
    const g = c.getContext('2d');
    g.scale(S, S);
    return [c, g];
  }

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function circle(g, cx, cy, r) {
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
  }

  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
  }

  function tri(g, ax, ay, bx, by, cx, cy) {
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.lineTo(cx, cy);
    g.closePath();
  }

  function diamond(g, cx, cy, rx, ry) {
    g.beginPath();
    g.moveTo(cx, cy - ry);
    g.lineTo(cx + rx, cy);
    g.lineTo(cx, cy + ry);
    g.lineTo(cx - rx, cy);
    g.closePath();
  }

  function star4(g, cx, cy, R, r) {
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 - Math.PI / 2;
      const rad = k % 2 ? r : R;
      g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    g.closePath();
  }

  /** An eight-pointed star: two squares, one turned 45 degrees. */
  const SQUARES = Math.cos(Math.PI / 4) / Math.cos(Math.PI / 8);
  function star8Path(g, cx, cy, R, turn = 0, ratio = SQUARES) {
    const r = R * ratio;
    g.beginPath();
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8 - Math.PI / 2 + turn;
      const rad = k % 2 ? r : R;
      g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    g.closePath();
  }

  function squarePath(g, cx, cy, R, turn) {
    g.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = turn + (k * Math.PI) / 2;
      g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    }
    g.closePath();
  }

  /** A woven kilim band: two colours in a row of triangles. */
  function zigzag(g, x0, x1, y, hgt, ca, cb) {
    g.fillStyle = ca;
    g.fillRect(x0, y, x1 - x0, hgt);
    g.fillStyle = cb;
    const step = hgt * 1.3;
    g.beginPath();
    for (let x = x0; x < x1; x += step) {
      g.moveTo(x, y + hgt - 1.2);
      g.lineTo(x + step / 2, y + 1.2);
      g.lineTo(x + step, y + hgt - 1.2);
    }
    g.fill();
  }

  // ------------------------------------------------------------ motifs --
  // Each draws around (0, 0) inside a box of size u, on its own canvas, so
  // cut-outs only cut the motif.

  function drawMoon(g, u) {
    const R = 0.31 * u;
    g.save();
    g.rotate(-0.4);
    g.fillStyle = '#d99a2b';
    circle(g, 0, 0, R);
    g.fill();
    g.fillStyle = '#f5c04a';
    circle(g, -0.012 * u, -0.012 * u, R * 0.92);
    g.fill();
    g.fillStyle = '#e3a83a';
    circle(g, -0.22 * u, 0.02 * u, 0.035 * u);
    g.fill();
    circle(g, -0.16 * u, -0.17 * u, 0.022 * u);
    g.fill();
    circle(g, -0.12 * u, 0.21 * u, 0.028 * u);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    circle(g, R * 0.38, -R * 0.12, R * 0.86);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.restore();
    g.fillStyle = '#fff3d6';
    star4(g, 0.2 * u, -0.06 * u, 0.1 * u, 0.028 * u);
    g.fill();
    star4(g, 0.31 * u, -0.33 * u, 0.045 * u, 0.013 * u);
    g.fill();
    circle(g, -0.33 * u, -0.34 * u, 0.017 * u);
    g.fill();
    circle(g, 0.34 * u, 0.3 * u, 0.014 * u);
    g.fill();
  }

  function drawStar(g, u) {
    const R = 0.4 * u;
    g.fillStyle = '#a8661a';
    star8Path(g, 0, 0, R);
    g.fill();
    g.fillStyle = '#f2b84b';
    star8Path(g, 0, 0, R * 0.86);
    g.fill();
    g.strokeStyle = '#c98a2a';
    g.lineWidth = Math.max(1.2, u * 0.016);
    g.lineJoin = 'round';
    squarePath(g, 0, 0, R * 0.66, -Math.PI / 2);
    g.stroke();
    squarePath(g, 0, 0, R * 0.66, -Math.PI / 4);
    g.stroke();
    g.fillStyle = '#2c4f8a';
    star8Path(g, 0, 0, R * 0.46, Math.PI / 8);
    g.fill();
    g.fillStyle = '#fff3d6';
    for (let k = 0; k < 6; k++) {
      const a = (k * TAU) / 6;
      circle(g, Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2, R * 0.08);
      g.fill();
    }
    g.fillStyle = '#f2b84b';
    circle(g, 0, 0, R * 0.09);
    g.fill();
  }

  function drawLantern(g, u) {
    const f = (u * 0.84) / 84;
    const BR = '#d9a540';
    const BD = '#8a5a25';
    const cx = 22;
    g.save();
    g.scale(f, f);
    g.translate(-22, -40);
    g.fillStyle = BD;
    g.fillRect(cx - 1, -8, 2, 8);
    circle(g, cx, 3, 3.4);
    g.fill();
    g.fillStyle = BR;
    g.beginPath();
    g.ellipse(cx, 18, 16, 12, 0, Math.PI, TAU);
    g.fill();
    g.fillStyle = '#f0c86a';
    g.beginPath();
    g.ellipse(cx - 5, 14, 4, 5, -0.4, 0, TAU);
    g.fill();
    g.fillStyle = BD;
    g.fillRect(cx - 17, 17, 34, 4);
    const panels = [
      [cx - 15, '#d9473a'],
      [cx - 5, '#ffcf6a'],
      [cx + 5, '#3fa79a'],
    ];
    for (const [x, col] of panels) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(x, 58);
      g.lineTo(x, 28);
      g.quadraticCurveTo(x + 5, 21, x + 10, 28);
      g.lineTo(x + 10, 58);
      g.closePath();
      g.fill();
    }
    // The flame behind the amber pane.
    g.fillStyle = '#fff6d0';
    g.beginPath();
    g.moveTo(cx, 32);
    g.quadraticCurveTo(cx + 4, 42, cx, 48);
    g.quadraticCurveTo(cx - 4, 42, cx, 32);
    g.fill();
    g.fillStyle = BD;
    for (const x of [cx - 16, cx - 6, cx + 4, cx + 14]) g.fillRect(x, 22, 2, 37);
    g.fillStyle = BR;
    g.fillRect(cx - 17, 57, 34, 4);
    g.beginPath();
    g.moveTo(cx - 14, 61);
    g.lineTo(cx + 14, 61);
    g.lineTo(cx, 74);
    g.closePath();
    g.fill();
    g.fillStyle = BD;
    circle(g, cx, 78, 3.2);
    g.fill();
    g.restore();
  }

  function drawMosque(g, u) {
    const C = '#f3e9d8';
    const CS = '#d8c9ad';
    const L = '#9aa6c4';
    const LS = '#7c88a8';
    const GOLD = '#e2b04a';
    const WIN = '#ffcf6a';
    g.fillStyle = '#f7f0d3';
    circle(g, -0.3 * u, -0.32 * u, 0.075 * u);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    circle(g, -0.268 * u, -0.345 * u, 0.066 * u);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#2f5d46';
    g.fillRect(-0.48 * u, 0.34 * u, 0.96 * u, 0.11 * u);
    // Minaret.
    const mx = 0.3 * u;
    const mw = 0.036 * u;
    g.fillStyle = C;
    g.fillRect(mx - mw, -0.3 * u, mw * 2, 0.64 * u);
    g.fillStyle = CS;
    g.fillRect(mx + mw * 0.3, -0.3 * u, mw * 0.7, 0.64 * u);
    g.fillRect(mx - mw * 1.8, -0.15 * u, mw * 3.6, 0.03 * u);
    g.fillStyle = C;
    g.fillRect(mx - mw * 1.8, -0.19 * u, mw * 3.6, 0.04 * u);
    g.fillStyle = L;
    tri(g, mx - mw * 1.3, -0.3 * u, mx, -0.45 * u, mx + mw * 1.3, -0.3 * u);
    g.fill();
    g.fillStyle = LS;
    tri(g, mx, -0.45 * u, mx + mw * 1.3, -0.3 * u, mx + mw * 0.2, -0.3 * u);
    g.fill();
    g.fillStyle = GOLD;
    g.fillRect(mx - 0.005 * u, -0.49 * u, 0.01 * u, 0.045 * u);
    circle(g, mx, -0.47 * u, 0.012 * u);
    g.fill();
    g.fillStyle = WIN;
    g.fillRect(mx - 0.009 * u, -0.1 * u, 0.018 * u, 0.045 * u);
    g.fillRect(mx - 0.009 * u, 0.06 * u, 0.018 * u, 0.045 * u);
    // Hall, drum and dome.
    g.fillStyle = C;
    g.fillRect(-0.4 * u, 0.04 * u, 0.6 * u, 0.3 * u);
    g.fillStyle = CS;
    g.fillRect(0.1 * u, 0.04 * u, 0.1 * u, 0.3 * u);
    g.fillRect(-0.27 * u, -0.025 * u, 0.34 * u, 0.065 * u);
    g.fillStyle = L;
    g.beginPath();
    g.ellipse(-0.1 * u, -0.025 * u, 0.18 * u, 0.19 * u, 0, Math.PI, TAU);
    g.fill();
    g.fillStyle = LS;
    g.beginPath();
    g.ellipse(-0.1 * u, -0.025 * u, 0.18 * u, 0.19 * u, 0, Math.PI * 1.62, TAU);
    g.lineTo(-0.1 * u, -0.025 * u);
    g.closePath();
    g.fill();
    g.fillStyle = GOLD;
    g.fillRect(-0.105 * u, -0.27 * u, 0.01 * u, 0.06 * u);
    circle(g, -0.1 * u, -0.29 * u, 0.022 * u);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    circle(g, -0.09 * u, -0.297 * u, 0.018 * u);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    // Lit windows and the door.
    const arch = (cx, bottom, hw, hgt, col) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(cx - hw, bottom);
      g.lineTo(cx - hw, bottom - hgt + hw);
      g.quadraticCurveTo(cx - hw, bottom - hgt + hw * 0.1, cx, bottom - hgt);
      g.quadraticCurveTo(cx + hw, bottom - hgt + hw * 0.1, cx + hw, bottom - hgt + hw);
      g.lineTo(cx + hw, bottom);
      g.closePath();
      g.fill();
    };
    for (const dx of [-0.32, -0.22, 0.02, 0.12]) arch(dx * u, 0.22 * u, 0.025 * u, 0.1 * u, WIN);
    arch(-0.1 * u, 0.34 * u, 0.05 * u, 0.17 * u, '#3a2a3a');
  }

  function drawTulip(g, u) {
    g.fillStyle = '#7fbf5a';
    g.beginPath();
    g.moveTo(-0.02 * u, 0.44 * u);
    g.quadraticCurveTo(-0.34 * u, 0.3 * u, -0.3 * u, -0.02 * u);
    g.quadraticCurveTo(-0.16 * u, 0.18 * u, 0, 0.36 * u);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(0.02 * u, 0.44 * u);
    g.quadraticCurveTo(0.36 * u, 0.26 * u, 0.28 * u, 0.04 * u);
    g.quadraticCurveTo(0.14 * u, 0.24 * u, 0, 0.38 * u);
    g.closePath();
    g.fill();
    g.fillStyle = '#5c9a44';
    g.beginPath();
    g.moveTo(-0.02 * u, 0.44 * u);
    g.quadraticCurveTo(-0.22 * u, 0.24 * u, -0.3 * u, -0.02 * u);
    g.quadraticCurveTo(-0.16 * u, 0.18 * u, 0, 0.36 * u);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(0.02 * u, 0.44 * u);
    g.quadraticCurveTo(0.22 * u, 0.24 * u, 0.28 * u, 0.04 * u);
    g.quadraticCurveTo(0.14 * u, 0.24 * u, 0, 0.38 * u);
    g.closePath();
    g.fill();
    g.strokeStyle = '#4f8a3a';
    g.lineWidth = 0.035 * u;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, 0.44 * u);
    g.quadraticCurveTo(0.025 * u, 0.15 * u, 0, -0.06 * u);
    g.stroke();
    g.lineCap = 'butt';
    g.fillStyle = '#b5352b';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * -0.02 * u, 0);
      g.quadraticCurveTo(s * 0.22 * u * -1, -0.04 * u, s * -0.21 * u, -0.34 * u);
      g.quadraticCurveTo(s * -0.1 * u, -0.2 * u, s * -0.02 * u, -0.18 * u);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#e0533d';
    g.beginPath();
    g.moveTo(-0.13 * u, -0.08 * u);
    g.quadraticCurveTo(-0.15 * u, -0.3 * u, 0, -0.42 * u);
    g.quadraticCurveTo(0.15 * u, -0.3 * u, 0.13 * u, -0.08 * u);
    g.quadraticCurveTo(0, 0.04 * u, -0.13 * u, -0.08 * u);
    g.fill();
    g.fillStyle = '#f2806a';
    g.beginPath();
    g.moveTo(-0.08 * u, -0.1 * u);
    g.quadraticCurveTo(-0.1 * u, -0.28 * u, -0.01 * u, -0.37 * u);
    g.quadraticCurveTo(-0.06 * u, -0.25 * u, -0.05 * u, -0.1 * u);
    g.closePath();
    g.fill();
    g.fillStyle = '#4f8a3a';
    g.beginPath();
    g.ellipse(0, -0.02 * u, 0.06 * u, 0.025 * u, 0, 0, TAU);
    g.fill();
  }

  function drawDzezva(g, u) {
    const CU = '#b0622a';
    const CL = '#e59a55';
    const CD = '#6e3a18';
    const cx = -0.14 * u;
    g.strokeStyle = CD;
    g.lineWidth = 0.045 * u;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx + 0.1 * u, -0.06 * u);
    g.lineTo(0.2 * u, -0.38 * u);
    g.stroke();
    g.lineCap = 'butt';
    g.fillStyle = CU;
    g.beginPath();
    g.moveTo(cx - 0.2 * u, 0.3 * u);
    g.lineTo(cx + 0.2 * u, 0.3 * u);
    g.lineTo(cx + 0.12 * u, -0.04 * u);
    g.lineTo(cx + 0.11 * u, -0.08 * u);
    g.lineTo(cx + 0.14 * u, -0.13 * u);
    g.lineTo(cx - 0.14 * u, -0.13 * u);
    g.lineTo(cx - 0.24 * u, -0.17 * u);
    g.lineTo(cx - 0.11 * u, -0.08 * u);
    g.lineTo(cx - 0.12 * u, -0.04 * u);
    g.closePath();
    g.fill();
    g.fillStyle = CL;
    g.beginPath();
    g.moveTo(cx - 0.16 * u, 0.28 * u);
    g.lineTo(cx - 0.1 * u, 0.28 * u);
    g.lineTo(cx - 0.06 * u, -0.03 * u);
    g.lineTo(cx - 0.09 * u, -0.03 * u);
    g.closePath();
    g.fill();
    g.fillStyle = CD;
    g.fillRect(cx - 0.155 * u, 0.12 * u, 0.31 * u, 0.03 * u);
    g.fillRect(cx - 0.145 * u, -0.145 * u, 0.29 * u, 0.025 * u);
    g.fillStyle = CL;
    for (let k = -2; k <= 2; k++) {
      circle(g, cx + k * 0.06 * u, 0.22 * u, 0.012 * u);
      g.fill();
    }
    // A fildžan on its saucer, still steaming.
    const fx = 0.25 * u;
    const fy = 0.3 * u;
    g.fillStyle = '#f4ecdc';
    g.beginPath();
    g.ellipse(fx, fy, 0.16 * u, 0.04 * u, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#2c69bd';
    g.fillRect(fx - 0.12 * u, fy + 0.012 * u, 0.24 * u, 0.012 * u);
    g.fillStyle = '#fbf6ec';
    g.beginPath();
    g.moveTo(fx - 0.1 * u, fy - 0.17 * u);
    g.lineTo(fx + 0.1 * u, fy - 0.17 * u);
    g.lineTo(fx + 0.07 * u, fy - 0.01 * u);
    g.lineTo(fx - 0.07 * u, fy - 0.01 * u);
    g.closePath();
    g.fill();
    g.fillStyle = '#2c69bd';
    g.fillRect(fx - 0.094 * u, fy - 0.145 * u, 0.188 * u, 0.03 * u);
    g.fillStyle = '#e0533d';
    circle(g, fx, fy - 0.07 * u, 0.016 * u);
    g.fill();
    g.fillStyle = '#3a2014';
    g.beginPath();
    g.ellipse(fx, fy - 0.17 * u, 0.1 * u, 0.02 * u, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#fff3d6';
    g.lineWidth = 0.02 * u;
    g.lineCap = 'round';
    for (const dx of [-0.035, 0.035]) {
      g.beginPath();
      g.moveTo(fx + dx * u, fy - 0.22 * u);
      g.bezierCurveTo(fx + (dx - 0.05) * u, fy - 0.27 * u, fx + (dx + 0.05) * u, fy - 0.32 * u, fx + dx * u, fy - 0.38 * u);
      g.stroke();
    }
    g.lineCap = 'butt';
  }

  function drawPigeon(g, u) {
    const G1 = '#b3b9c8';
    const G2 = '#9aa1b3';
    const G3 = '#6e7488';
    const BL = '#2e3140';
    // Roof tiles to stand on.
    g.fillStyle = '#a14e2e';
    g.fillRect(-0.5 * u, 0.4 * u, u, 0.1 * u);
    for (let k = -3; k <= 3; k++) {
      g.beginPath();
      g.arc(k * 0.15 * u, 0.4 * u, 0.075 * u, Math.PI, TAU);
      g.fill();
    }
    g.strokeStyle = '#e8949f';
    g.lineWidth = 0.022 * u;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-0.04 * u, 0.22 * u);
    g.lineTo(-0.06 * u, 0.33 * u);
    g.lineTo(-0.11 * u, 0.34 * u);
    g.moveTo(0.06 * u, 0.22 * u);
    g.lineTo(0.07 * u, 0.33 * u);
    g.lineTo(0.02 * u, 0.34 * u);
    g.stroke();
    g.lineCap = 'butt';
    g.fillStyle = G3;
    g.beginPath();
    g.moveTo(0.16 * u, 0);
    g.lineTo(0.44 * u, 0.1 * u);
    g.lineTo(0.42 * u, 0.2 * u);
    g.lineTo(0.14 * u, 0.14 * u);
    g.closePath();
    g.fill();
    g.fillStyle = BL;
    g.beginPath();
    g.moveTo(0.38 * u, 0.08 * u);
    g.lineTo(0.44 * u, 0.1 * u);
    g.lineTo(0.42 * u, 0.2 * u);
    g.lineTo(0.36 * u, 0.185 * u);
    g.closePath();
    g.fill();
    g.fillStyle = G1;
    g.beginPath();
    g.ellipse(0.02 * u, 0.08 * u, 0.25 * u, 0.16 * u, -0.12, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(-0.2 * u, 0.04 * u);
    g.quadraticCurveTo(-0.27 * u, -0.08 * u, -0.21 * u, -0.18 * u);
    g.lineTo(-0.1 * u, -0.14 * u);
    g.quadraticCurveTo(-0.06 * u, 0, -0.02 * u, 0.04 * u);
    g.closePath();
    g.fill();
    g.fillStyle = '#3fa79a';
    g.beginPath();
    g.moveTo(-0.22 * u, -0.12 * u);
    g.quadraticCurveTo(-0.25 * u, -0.04 * u, -0.21 * u, 0);
    g.lineTo(-0.12 * u, -0.03 * u);
    g.quadraticCurveTo(-0.13 * u, -0.09 * u, -0.11 * u, -0.13 * u);
    g.closePath();
    g.fill();
    g.fillStyle = '#8a68d6';
    g.beginPath();
    g.moveTo(-0.21 * u, 0);
    g.quadraticCurveTo(-0.19 * u, 0.05 * u, -0.12 * u, 0.05 * u);
    g.lineTo(-0.12 * u, -0.03 * u);
    g.closePath();
    g.fill();
    g.fillStyle = G2;
    g.beginPath();
    g.moveTo(-0.08 * u, 0);
    g.quadraticCurveTo(0.1 * u, -0.06 * u, 0.3 * u, 0.06 * u);
    g.quadraticCurveTo(0.12 * u, 0.16 * u, -0.06 * u, 0.1 * u);
    g.closePath();
    g.fill();
    g.strokeStyle = BL;
    g.lineWidth = 0.024 * u;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0.03 * u, 0.02 * u);
    g.quadraticCurveTo(0.09 * u, 0.05 * u, 0.11 * u, 0.1 * u);
    g.moveTo(0.12 * u, 0.02 * u);
    g.quadraticCurveTo(0.17 * u, 0.05 * u, 0.19 * u, 0.09 * u);
    g.stroke();
    g.lineCap = 'butt';
    g.fillStyle = G1;
    circle(g, -0.2 * u, -0.2 * u, 0.085 * u);
    g.fill();
    g.fillStyle = '#f08a24';
    circle(g, -0.23 * u, -0.215 * u, 0.025 * u);
    g.fill();
    g.fillStyle = '#10121f';
    circle(g, -0.235 * u, -0.215 * u, 0.012 * u);
    g.fill();
    g.fillStyle = '#3a3d4a';
    tri(g, -0.28 * u, -0.2 * u, -0.36 * u, -0.175 * u, -0.28 * u, -0.165 * u);
    g.fill();
    g.fillStyle = '#f4ecdc';
    circle(g, -0.285 * u, -0.196 * u, 0.013 * u);
    g.fill();
  }

  function drawCatFace(g, u) {
    const F = '#e08a3c';
    const FD = '#b5602a';
    const FL = '#f6d6a8';
    const P = '#f2a7a0';
    g.fillStyle = F;
    tri(g, -0.32 * u, -0.1 * u, -0.27 * u, -0.42 * u, -0.06 * u, -0.26 * u);
    g.fill();
    tri(g, 0.32 * u, -0.1 * u, 0.27 * u, -0.42 * u, 0.06 * u, -0.26 * u);
    g.fill();
    g.fillStyle = P;
    tri(g, -0.27 * u, -0.15 * u, -0.25 * u, -0.34 * u, -0.13 * u, -0.24 * u);
    g.fill();
    tri(g, 0.27 * u, -0.15 * u, 0.25 * u, -0.34 * u, 0.13 * u, -0.24 * u);
    g.fill();
    g.fillStyle = F;
    g.beginPath();
    g.ellipse(0, 0.02 * u, 0.36 * u, 0.3 * u, 0, 0, TAU);
    g.fill();
    g.fillStyle = FD;
    tri(g, -0.025 * u, -0.27 * u, 0.025 * u, -0.27 * u, 0, -0.15 * u);
    g.fill();
    tri(g, -0.12 * u, -0.25 * u, -0.075 * u, -0.265 * u, -0.08 * u, -0.16 * u);
    g.fill();
    tri(g, 0.12 * u, -0.25 * u, 0.075 * u, -0.265 * u, 0.08 * u, -0.16 * u);
    g.fill();
    tri(g, -0.36 * u, -0.01 * u, -0.36 * u, 0.06 * u, -0.26 * u, 0.03 * u);
    g.fill();
    tri(g, 0.36 * u, -0.01 * u, 0.36 * u, 0.06 * u, 0.26 * u, 0.03 * u);
    g.fill();
    g.fillStyle = FL;
    g.beginPath();
    g.ellipse(-0.07 * u, 0.15 * u, 0.1 * u, 0.075 * u, 0, 0, TAU);
    g.ellipse(0.07 * u, 0.15 * u, 0.1 * u, 0.075 * u, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.ellipse(0, 0.22 * u, 0.07 * u, 0.05 * u, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#9ccf3a';
    g.beginPath();
    g.ellipse(-0.14 * u, -0.02 * u, 0.065 * u, 0.075 * u, 0, 0, TAU);
    g.ellipse(0.14 * u, -0.02 * u, 0.065 * u, 0.075 * u, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#10121f';
    g.beginPath();
    g.ellipse(-0.14 * u, -0.02 * u, 0.022 * u, 0.06 * u, 0, 0, TAU);
    g.ellipse(0.14 * u, -0.02 * u, 0.022 * u, 0.06 * u, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#ffffff';
    circle(g, -0.16 * u, -0.05 * u, 0.014 * u);
    g.fill();
    circle(g, 0.12 * u, -0.05 * u, 0.014 * u);
    g.fill();
    g.fillStyle = '#e0707a';
    tri(g, -0.035 * u, 0.08 * u, 0.035 * u, 0.08 * u, 0, 0.12 * u);
    g.fill();
    g.strokeStyle = '#7a3a1a';
    g.lineWidth = 0.013 * u;
    g.beginPath();
    g.moveTo(0, 0.12 * u);
    g.lineTo(0, 0.15 * u);
    g.moveTo(-0.05 * u, 0.17 * u);
    g.quadraticCurveTo(-0.025 * u, 0.19 * u, 0, 0.15 * u);
    g.quadraticCurveTo(0.025 * u, 0.19 * u, 0.05 * u, 0.17 * u);
    g.stroke();
    g.strokeStyle = '#fff3d6';
    g.lineWidth = 0.011 * u;
    g.beginPath();
    for (const s of [-1, 1]) {
      g.moveTo(s * 0.15 * u, 0.15 * u);
      g.lineTo(s * 0.43 * u, 0.1 * u);
      g.moveTo(s * 0.15 * u, 0.165 * u);
      g.lineTo(s * 0.43 * u, 0.18 * u);
      g.moveTo(s * 0.15 * u, 0.18 * u);
      g.lineTo(s * 0.4 * u, 0.25 * u);
    }
    g.stroke();
    g.fillStyle = '#2a7a72';
    g.beginPath();
    g.moveTo(-0.22 * u, 0.27 * u);
    g.quadraticCurveTo(0, 0.37 * u, 0.22 * u, 0.27 * u);
    g.lineTo(0.2 * u, 0.315 * u);
    g.quadraticCurveTo(0, 0.415 * u, -0.2 * u, 0.315 * u);
    g.closePath();
    g.fill();
    g.fillStyle = '#e2b04a';
    circle(g, 0, 0.39 * u, 0.045 * u);
    g.fill();
    g.fillStyle = '#a8661a';
    g.fillRect(-0.025 * u, 0.395 * u, 0.05 * u, 0.012 * u);
  }

  function drawBridge(g, u) {
    const S1 = '#ece2cc';
    const S2 = '#cdbf9f';
    const ROCK = '#7d7266';
    const ROCKD = '#625a50';
    const ROOF = '#5a3a2a';
    const RIP = '#5cc4c4';
    g.fillStyle = '#f3e9d8';
    star4(g, -0.12 * u, -0.38 * u, 0.04 * u, 0.012 * u);
    g.fill();
    star4(g, 0.2 * u, -0.32 * u, 0.03 * u, 0.01 * u);
    g.fill();
    g.fillStyle = '#1f6f78';
    g.fillRect(-0.5 * u, 0.2 * u, u, 0.3 * u);
    g.strokeStyle = RIP;
    g.lineWidth = 0.014 * u;
    g.beginPath();
    for (const [x, y, l] of [
      [-0.16, 0.3, 0.1],
      [0.04, 0.34, 0.12],
      [-0.06, 0.4, 0.1],
      [0.1, 0.27, 0.06],
      [-0.2, 0.44, 0.08],
      [0.16, 0.42, 0.08],
    ]) {
      g.moveTo(x * u, y * u);
      g.lineTo((x + l) * u, y * u);
    }
    g.stroke();
    g.fillStyle = ROCK;
    g.beginPath();
    g.moveTo(-0.5 * u, -0.02 * u);
    g.lineTo(-0.24 * u, 0.02 * u);
    g.lineTo(-0.2 * u, 0.22 * u);
    g.lineTo(-0.27 * u, 0.33 * u);
    g.lineTo(-0.5 * u, 0.37 * u);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(0.5 * u, 0.0);
    g.lineTo(0.24 * u, 0.02 * u);
    g.lineTo(0.21 * u, 0.24 * u);
    g.lineTo(0.3 * u, 0.32 * u);
    g.lineTo(0.5 * u, 0.35 * u);
    g.closePath();
    g.fill();
    g.fillStyle = ROCKD;
    tri(g, -0.24 * u, 0.02 * u, -0.2 * u, 0.22 * u, -0.3 * u, 0.14 * u);
    g.fill();
    tri(g, 0.24 * u, 0.02 * u, 0.21 * u, 0.24 * u, 0.32 * u, 0.12 * u);
    g.fill();
    // Towers: Tara on the left, Halebija on the right.
    g.fillStyle = S1;
    g.fillRect(-0.45 * u, -0.22 * u, 0.17 * u, 0.25 * u);
    g.fillRect(0.29 * u, -0.15 * u, 0.15 * u, 0.18 * u);
    g.fillStyle = S2;
    g.fillRect(-0.33 * u, -0.22 * u, 0.05 * u, 0.25 * u);
    g.fillRect(0.39 * u, -0.15 * u, 0.05 * u, 0.18 * u);
    g.fillStyle = ROOF;
    tri(g, -0.47 * u, -0.22 * u, -0.365 * u, -0.35 * u, -0.26 * u, -0.22 * u);
    g.fill();
    tri(g, 0.27 * u, -0.15 * u, 0.365 * u, -0.27 * u, 0.46 * u, -0.15 * u);
    g.fill();
    g.fillStyle = '#ffcf6a';
    g.fillRect(-0.385 * u, -0.15 * u, 0.03 * u, 0.05 * u);
    g.fillRect(0.35 * u, -0.1 * u, 0.025 * u, 0.045 * u);
    // The arch.
    g.fillStyle = S1;
    g.beginPath();
    g.moveTo(-0.28 * u, 0);
    g.quadraticCurveTo(0, -0.32 * u, 0.28 * u, 0);
    g.lineTo(0.28 * u, 0.2 * u);
    g.lineTo(0.24 * u, 0.2 * u);
    g.quadraticCurveTo(0, -0.4 * u, -0.24 * u, 0.2 * u);
    g.lineTo(-0.28 * u, 0.2 * u);
    g.closePath();
    g.fill();
    g.fillStyle = S2;
    g.beginPath();
    g.moveTo(0.24 * u, 0.2 * u);
    g.quadraticCurveTo(0, -0.4 * u, -0.24 * u, 0.2 * u);
    g.lineTo(-0.215 * u, 0.2 * u);
    g.quadraticCurveTo(0, -0.34 * u, 0.215 * u, 0.2 * u);
    g.closePath();
    g.fill();
    g.strokeStyle = S2;
    g.lineWidth = 0.012 * u;
    g.beginPath();
    g.moveTo(-0.27 * u, 0.025 * u);
    g.quadraticCurveTo(0, -0.27 * u, 0.27 * u, 0.025 * u);
    g.stroke();
    g.strokeStyle = RIP;
    g.lineWidth = 0.012 * u;
    g.setLineDash([0.04 * u, 0.03 * u]);
    g.beginPath();
    g.moveTo(-0.2 * u, 0.24 * u);
    g.quadraticCurveTo(0, 0.38 * u, 0.2 * u, 0.24 * u);
    g.stroke();
    g.setLineDash([]);
    // A diver on the top, arms up.
    g.strokeStyle = '#2a1a1a';
    g.lineWidth = 0.014 * u;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, -0.165 * u);
    g.lineTo(0, -0.22 * u);
    g.moveTo(-0.025 * u, -0.27 * u);
    g.lineTo(0, -0.215 * u);
    g.lineTo(0.025 * u, -0.27 * u);
    g.stroke();
    g.lineCap = 'butt';
    g.fillStyle = '#2a1a1a';
    circle(g, 0, -0.235 * u, 0.013 * u);
    g.fill();
  }

  const MOTIFS = [
    { field: '#1f2a5c', tint: '#34417a', spark: '#f5c04a', draw: drawMoon },
    { field: '#9e2f3a', tint: '#b5474f', spark: '#f2b84b', draw: drawStar },
    { field: '#26404a', tint: '#355661', spark: '#ffcf6a', draw: drawLantern },
    { field: '#4f86c6', tint: '#6a9bd3', spark: '#f3e9d8', draw: drawMosque },
    { field: '#3f7d3a', tint: '#529148', spark: '#e0533d', draw: drawTulip },
    { field: '#e6b85c', tint: '#efc978', spark: '#b0622a', draw: drawDzezva },
    { field: '#c4643f', tint: '#d27a54', spark: '#b3b9c8', draw: drawPigeon },
    { field: '#7a5bb0', tint: '#8c70c0', spark: '#e08a3c', draw: drawCatFace },
    { field: '#34a3a6', tint: '#4ab3b5', spark: '#ece2cc', draw: drawBridge },
  ];
  const CREAM_SPARK = MOTIFS.length;

  /** Rugs, one per round. */
  const RUGS = [
    { field: '#9e2f24', border: '#22305e', cream: '#ecdcb8', a: '#2a7a72', b: '#d9a540', dark: '#6e1f18' },
    { field: '#2f6b5e', border: '#7a2a22', cream: '#ecdcb8', a: '#d9a540', b: '#c4643f', dark: '#22504a' },
    { field: '#b5512c', border: '#2a2a4a', cream: '#ecdcb8', a: '#2a7a72', b: '#f0c24a', dark: '#8a3a1e' },
    { field: '#6e3462', border: '#2a6f6a', cream: '#ecdcb8', a: '#d9a540', b: '#2a7a72', dark: '#4e2446' },
  ];

  // ------------------------------------------------------------- cards --

  function cardBack(cw, ch, S) {
    const [c, g] = makeCanvas(cw, ch, S);
    const r = Math.min(cw, ch) * 0.1;
    const cx = cw / 2;
    const cy = ch / 2;
    g.fillStyle = '#1d2550';
    rr(g, 0, 0, cw, ch, r);
    g.fill();
    g.save();
    rr(g, 0, 0, cw, ch, r);
    g.clip();
    // A lattice of eight-pointed stars.
    const s = cw / 3;
    g.strokeStyle = '#2f3b78';
    g.lineWidth = 1.5;
    g.fillStyle = '#2f3b78';
    for (let j = -3; j <= 3; j++) {
      for (let i = -2; i <= 2; i++) {
        star8Path(g, cx + i * s, cy + j * s, s * 0.32);
        g.stroke();
        diamond(g, cx + i * s + s / 2, cy + j * s + s / 2, s * 0.1, s * 0.1);
        g.fill();
      }
    }
    zigzag(g, 0, cw, 11, 10, '#9e2f24', '#ecdcb8');
    zigzag(g, 0, cw, ch - 21, 10, '#9e2f24', '#ecdcb8');
    g.restore();
    g.strokeStyle = '#d9a540';
    g.lineWidth = 2;
    rr(g, 5, 5, cw - 10, ch - 10, r * 0.7);
    g.stroke();
    // The medallion: a gold crescent and star in a ringed circle.
    const mr = cw * 0.3;
    g.fillStyle = '#d9a540';
    circle(g, cx, cy, mr + 3);
    g.fill();
    g.fillStyle = '#141a3c';
    circle(g, cx, cy, mr);
    g.fill();
    g.strokeStyle = '#8a6a2a';
    g.lineWidth = 1.2;
    star8Path(g, cx, cy, mr * 0.88);
    g.stroke();
    g.fillStyle = '#f2b84b';
    circle(g, cx - mr * 0.1, cy, mr * 0.5);
    g.fill();
    g.fillStyle = '#141a3c';
    circle(g, cx + mr * 0.1, cy - mr * 0.08, mr * 0.42);
    g.fill();
    g.fillStyle = '#fff3d6';
    star4(g, cx + mr * 0.22, cy - mr * 0.04, mr * 0.17, mr * 0.05);
    g.fill();
    g.fillStyle = '#d9a540';
    for (const [x, y] of [
      [16, 30],
      [cw - 16, 30],
      [16, ch - 30],
      [cw - 16, ch - 30],
    ]) {
      star4(g, x, y, 5.5, 1.6);
      g.fill();
    }
    return c;
  }

  function cardFace(cw, ch, mi, matched, S) {
    const M = MOTIFS[mi];
    const [c, g] = makeCanvas(cw, ch, S);
    const r = Math.min(cw, ch) * 0.1;
    g.fillStyle = '#f4e8d0';
    rr(g, 0, 0, cw, ch, r);
    g.fill();
    const inset = 9;
    const fw = cw - inset * 2;
    const fh = ch - inset * 2;
    g.fillStyle = M.field;
    rr(g, inset, inset, fw, fh, r * 0.6);
    g.fill();
    g.fillStyle = M.tint;
    for (const [x, y] of [
      [inset + 11, inset + 11],
      [cw - inset - 11, inset + 11],
      [inset + 11, ch - inset - 11],
      [cw - inset - 11, ch - inset - 11],
    ]) {
      star4(g, x, y, 6, 1.8);
      g.fill();
    }
    g.strokeStyle = matched ? '#d9a540' : '#c8b28a';
    g.lineWidth = matched ? 3.5 : 1.5;
    rr(g, 4, 4, cw - 8, ch - 8, r * 0.8);
    g.stroke();
    const u = Math.min(fw, fh) * 0.98;
    const [mc, mg] = makeCanvas(u, u, S);
    mg.translate(u / 2, u / 2);
    M.draw(mg, u);
    g.drawImage(mc, (cw - u) / 2, (ch - u) / 2, u, u);
    if (matched) {
      // A gold star badge stamped in the corner.
      const bx = cw - 17;
      const by = 17;
      g.fillStyle = '#8a5a1c';
      circle(g, bx, by + 1.5, 11.5);
      g.fill();
      g.fillStyle = '#f2b84b';
      circle(g, bx, by, 11.5);
      g.fill();
      g.strokeStyle = '#c98a2a';
      g.lineWidth = 1.2;
      circle(g, bx, by, 8.5);
      g.stroke();
      g.fillStyle = '#fff3d6';
      star4(g, bx, by, 7, 2.2);
      g.fill();
    }
    return c;
  }

  function cardShade(cw, ch, S) {
    const [c, g] = makeCanvas(cw, ch, S);
    rr(g, 0, 0, cw, ch, Math.min(cw, ch) * 0.1);
    g.fillStyle = '#02040c';
    g.fill();
    return c;
  }

  /** A flat shadow: the card's own shape, drawn dark and offset. */
  function cardShadow(cw, ch, S) {
    const [c, g] = makeCanvas(cw, ch, S);
    rr(g, 0, 0, cw, ch, Math.min(cw, ch) * 0.1);
    g.fillStyle = '#140804';
    g.fill();
    return c;
  }

  function sparkSprite(color, S) {
    const R = 10;
    const [c, g] = makeCanvas(R * 2, R * 2, S);
    g.fillStyle = color;
    star4(g, R, R, R, R * 0.32);
    g.fill();
    g.fillStyle = '#fffaf0';
    circle(g, R, R, R * 0.22);
    g.fill();
    return c;
  }

  const CARD_W = 440;
  const CARD_H = 340;
  const CARD_M = 26;
  /** The result card: cream with a red border, kilim bands, a star medallion. */
  function resultCard(S) {
    const [c, g] = makeCanvas(CARD_W + CARD_M * 2, CARD_H + CARD_M * 2, S);
    const x = CARD_M;
    const y = CARD_M;
    g.fillStyle = 'rgba(10, 6, 16, 0.5)';
    rr(g, x + 6, y + 9, CARD_W, CARD_H, 26);
    g.fill();
    g.fillStyle = '#8e2f26';
    rr(g, x, y, CARD_W, CARD_H, 26);
    g.fill();
    g.fillStyle = '#f3e6cc';
    rr(g, x + 6, y + 6, CARD_W - 12, CARD_H - 12, 21);
    g.fill();
    g.strokeStyle = '#b8862e';
    g.lineWidth = 1.5;
    rr(g, x + 13, y + 13, CARD_W - 26, CARD_H - 26, 15);
    g.stroke();
    zigzag(g, x + 40, x + CARD_W - 40, y + 20, 10, '#9e2f24', '#ecdcb8');
    zigzag(g, x + 40, x + CARD_W - 40, y + CARD_H - 30, 10, '#9e2f24', '#ecdcb8');
    g.fillStyle = '#2a7a72';
    for (let k = 0; k < 2; k++) {
      const yy = k ? y + CARD_H - 25 : y + 25;
      diamond(g, x + 30, yy, 5, 5);
      g.fill();
      diamond(g, x + CARD_W - 30, yy, 5, 5);
      g.fill();
    }
    const mx = x + CARD_W / 2;
    g.fillStyle = '#d9a540';
    circle(g, mx, y, 24);
    g.fill();
    g.fillStyle = '#1d2550';
    circle(g, mx, y, 20);
    g.fill();
    g.fillStyle = '#f2b84b';
    star8Path(g, mx, y, 13);
    g.fill();
    g.fillStyle = '#1d2550';
    circle(g, mx, y, 3.5);
    g.fill();
    return c;
  }

  // ------------------------------------------------------- floor props --

  function paintPlant(g, x, y) {
    g.fillStyle = 'rgba(20, 8, 4, 0.4)';
    circle(g, x + 5, y + 7, 44);
    g.fill();
    g.fillStyle = '#9a4526';
    circle(g, x, y, 44);
    g.fill();
    g.fillStyle = '#c4643f';
    circle(g, x, y, 40);
    g.fill();
    g.fillStyle = '#3e2618';
    circle(g, x, y, 34);
    g.fill();
    for (let k = 0; k < 9; k++) {
      const a = (k * TAU) / 9 + 0.3;
      const lx = x + Math.cos(a) * 27;
      const ly = y + Math.sin(a) * 27;
      g.fillStyle = '#3f7d3a';
      circle(g, lx, ly, 17);
      g.fill();
      g.fillStyle = '#4f9446';
      g.beginPath();
      g.arc(lx, ly, 17, a + Math.PI * 0.5, a + Math.PI * 1.5);
      g.fill();
      g.fillStyle = '#2f5d2f';
      circle(g, lx - Math.cos(a) * 5, ly - Math.sin(a) * 5, 2.4);
      g.fill();
    }
    for (let k = 0; k < 4; k++) {
      const a = (k * TAU) / 4;
      g.fillStyle = '#5aa04e';
      circle(g, x + Math.cos(a) * 9, y + Math.sin(a) * 9, 13);
      g.fill();
    }
    const R = rng(5);
    for (const a of [0.6, 2.7, 4.5]) {
      const fx = x + Math.cos(a) * 22;
      const fy = y + Math.sin(a) * 22;
      for (let k = 0; k < 7; k++) {
        const b = (k * TAU) / 7;
        g.fillStyle = R() < 0.35 ? '#f07a62' : '#d9473a';
        circle(g, fx + Math.cos(b) * 7, fy + Math.sin(b) * 7, 4.6);
        g.fill();
      }
      g.fillStyle = '#ffd36e';
      circle(g, fx, fy, 2.6);
      g.fill();
    }
  }

  function paintCushion(g, x, y) {
    g.fillStyle = 'rgba(20, 8, 4, 0.4)';
    circle(g, x + 5, y + 7, 62);
    g.fill();
    g.fillStyle = '#21605b';
    circle(g, x, y, 62);
    g.fill();
    for (let k = 0; k < 20; k++) {
      const a0 = (k * TAU) / 20;
      const a1 = ((k + 1) * TAU) / 20;
      g.fillStyle = k % 2 ? '#ecdcb8' : '#9e2f24';
      g.beginPath();
      g.arc(x, y, 54, a0, a1);
      g.arc(x, y, 45, a1, a0, true);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#2a7a72';
    circle(g, x, y, 45);
    g.fill();
    g.strokeStyle = '#d9a540';
    g.lineWidth = 2;
    star8Path(g, x, y, 32);
    g.stroke();
    g.fillStyle = '#d9a540';
    circle(g, x, y, 5);
    g.fill();
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      const tx = x + Math.cos(a) * 64;
      const ty = y + Math.sin(a) * 64;
      g.fillStyle = '#b8862e';
      circle(g, tx, ty, 4.5);
      g.fill();
      g.fillStyle = '#d9a540';
      g.beginPath();
      g.moveTo(tx + Math.cos(a - 0.5) * 3, ty + Math.sin(a - 0.5) * 3);
      g.lineTo(tx + Math.cos(a) * 14, ty + Math.sin(a) * 14);
      g.lineTo(tx + Math.cos(a + 0.5) * 3, ty + Math.sin(a + 0.5) * 3);
      g.closePath();
      g.fill();
    }
  }

  function paintTray(g, x, y) {
    g.fillStyle = 'rgba(20, 8, 4, 0.4)';
    circle(g, x + 5, y + 7, 58);
    g.fill();
    g.fillStyle = '#7a4a22';
    circle(g, x, y, 58);
    g.fill();
    g.fillStyle = '#c27a3a';
    circle(g, x, y, 54);
    g.fill();
    g.strokeStyle = '#e5a95b';
    g.lineWidth = 1.5;
    circle(g, x, y, 46);
    g.stroke();
    g.fillStyle = '#8a5428';
    for (let k = 0; k < 28; k++) {
      const a = (k * TAU) / 28;
      circle(g, x + Math.cos(a) * 50, y + Math.sin(a) * 50, 1.3);
      g.fill();
    }
    g.strokeStyle = '#9a5a28';
    g.lineWidth = 1.2;
    star8Path(g, x, y, 30);
    g.stroke();
    // Džezva from above: long handle, copper body, coffee inside.
    const jx = x - 16;
    const jy = y - 14;
    g.strokeStyle = '#6e3a18';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(jx, jy);
    g.lineTo(jx - 34, jy - 34);
    g.stroke();
    g.lineCap = 'butt';
    g.fillStyle = '#b0622a';
    circle(g, jx, jy, 15);
    g.fill();
    tri(g, jx + 12, jy - 6, jx + 22, jy + 2, jx + 12, jy + 6);
    g.fill();
    g.fillStyle = '#e59a55';
    circle(g, jx, jy, 12);
    g.fill();
    g.fillStyle = '#3a2014';
    circle(g, jx, jy, 10);
    g.fill();
    g.fillStyle = '#8a5a3a';
    circle(g, jx - 2, jy - 2, 4);
    g.fill();
    // Two fildžani on saucers.
    for (const [cx, cy] of [
      [x + 24, y - 12],
      [x + 14, y + 26],
    ]) {
      g.fillStyle = '#f4ecdc';
      circle(g, cx, cy, 13);
      g.fill();
      g.strokeStyle = '#2c69bd';
      g.lineWidth = 1.4;
      circle(g, cx, cy, 11.2);
      g.stroke();
      g.fillStyle = '#fbf6ec';
      circle(g, cx, cy, 8.6);
      g.fill();
      g.strokeStyle = '#2c69bd';
      g.lineWidth = 1.6;
      circle(g, cx, cy, 8.6);
      g.stroke();
      g.fillStyle = '#3a2014';
      circle(g, cx, cy, 6.2);
      g.fill();
    }
    // A little plate of lokum.
    const lx = x - 22;
    const ly = y + 24;
    g.fillStyle = '#f4ecdc';
    circle(g, lx, ly, 14);
    g.fill();
    const L = [
      [-5, -5, '#f2a7b8'],
      [3, -6, '#fbf6ec'],
      [-6, 3, '#fbf6ec'],
      [2, 2, '#f2a7b8'],
    ];
    for (const [dx, dy, col] of L) {
      g.fillStyle = col;
      g.fillRect(lx + dx - 1, ly + dy - 1, 7, 7);
    }
  }

  function paintSlipper(g, x, y, rot) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    const shape = (dx, dy) => {
      g.beginPath();
      g.moveTo(dx, dy - 50);
      g.quadraticCurveTo(dx + 15, dy - 30, dx + 15, dy);
      g.lineTo(dx + 14, dy + 30);
      g.quadraticCurveTo(dx + 13, dy + 44, dx, dy + 44);
      g.quadraticCurveTo(dx - 13, dy + 44, dx - 14, dy + 30);
      g.lineTo(dx - 15, dy);
      g.quadraticCurveTo(dx - 15, dy - 30, dx, dy - 50);
      g.closePath();
    };
    g.fillStyle = 'rgba(20, 8, 4, 0.4)';
    shape(4, 6);
    g.fill();
    g.fillStyle = '#6e1f18';
    shape(0, 2);
    g.fill();
    g.fillStyle = '#a8322a';
    shape(0, 0);
    g.fill();
    g.fillStyle = '#e8c9a0';
    g.beginPath();
    g.ellipse(0, 18, 10.5, 21, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#d9a540';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(0, 18, 11.5, 22, 0, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
    g.fillStyle = '#d9a540';
    for (let k = 0; k < 5; k++) {
      const a = (k * TAU) / 5 - Math.PI / 2;
      circle(g, Math.cos(a) * 4.5, -22 + Math.sin(a) * 4.5, 2.2);
      g.fill();
    }
    g.fillStyle = '#e0533d';
    circle(g, 0, -22, 2);
    g.fill();
    g.fillStyle = '#d9a540';
    circle(g, 0, -36, 1.4);
    g.fill();
    circle(g, 0, -10, 1.4);
    g.fill();
    g.restore();
  }

  function paintRug(g, x0, y0, x1, y1, P, R, xs, ys) {
    g.fillStyle = 'rgba(20, 8, 4, 0.4)';
    g.fillRect(x0 + 6, y0 + 7, x1 - x0, y1 - y0);
    g.fillStyle = '#d9c8a2';
    for (let y = y0 + 6; y < y1 - 6; y += 6) {
      const l = 9 + R() * 5;
      g.fillRect(x0 - l, y, l, 2.5);
      const l2 = 9 + R() * 5;
      g.fillRect(x1, y, l2, 2.5);
    }
    g.fillStyle = P.border;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    const b = 24;
    for (let pass = 0; pass < 2; pass++) {
      g.fillStyle = pass ? P.cream : P.a;
      const rx = pass ? 2.5 : 6;
      const ry = pass ? 2.5 : 7;
      for (let x = x0 + 18; x < x1 - 10; x += 24) {
        diamond(g, x, y0 + b / 2, rx, ry);
        g.fill();
        diamond(g, x, y1 - b / 2, rx, ry);
        g.fill();
      }
      for (let y = y0 + 18; y < y1 - 10; y += 24) {
        diamond(g, x0 + b / 2, y, ry, rx);
        g.fill();
        diamond(g, x1 - b / 2, y, ry, rx);
        g.fill();
      }
    }
    g.strokeStyle = P.cream;
    g.lineWidth = 2;
    g.strokeRect(x0 + 3, y0 + 3, x1 - x0 - 6, y1 - y0 - 6);
    g.strokeRect(x0 + b, y0 + b, x1 - x0 - 2 * b, y1 - y0 - 2 * b);
    const fx0 = x0 + b + 3;
    const fy0 = y0 + b + 3;
    const fx1 = x1 - b - 3;
    const fy1 = y1 - b - 3;
    g.fillStyle = P.field;
    g.fillRect(fx0, fy0, fx1 - fx0, fy1 - fy0);
    zigzag(g, fx0, fx1, fy0, 10, P.dark, P.b);
    zigzag(g, fx0, fx1, fy1 - 10, 10, P.dark, P.b);
    // The rug shows between the cards: a woven stripe down each gap and a
    // rosette where two gaps cross.
    g.save();
    g.beginPath();
    g.rect(fx0, fy0 + 10, fx1 - fx0, fy1 - fy0 - 20);
    g.clip();
    for (const x of xs) {
      for (let y = fy0 + 14; y < fy1; y += 22) {
        g.fillStyle = P.cream;
        diamond(g, x, y, 5, 7);
        g.fill();
        g.fillStyle = P.a;
        diamond(g, x, y, 2.2, 3.2);
        g.fill();
      }
    }
    for (const y of ys) {
      for (let x = fx0 + 14; x < fx1; x += 22) {
        g.fillStyle = P.cream;
        diamond(g, x, y, 7, 5);
        g.fill();
        g.fillStyle = P.a;
        diamond(g, x, y, 3.2, 2.2);
        g.fill();
      }
    }
    for (const x of xs) {
      for (const y of ys) {
        g.fillStyle = P.dark;
        star8Path(g, x, y, 13);
        g.fill();
        g.fillStyle = P.b;
        star8Path(g, x, y, 10);
        g.fill();
        g.fillStyle = P.cream;
        circle(g, x, y, 3);
        g.fill();
      }
    }
    g.restore();
  }

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'pairs',
    mount(el, ctx) {
      const { sound, palette: P, kit, store } = ctx;
      let disposed = false;
      let raf = 0;
      let lastNow = 0;
      let busy = true;
      let world = 0;
      let w = 0;
      let h = 0;
      let dpr = 1;
      let rect = null;
      const timers = new Set();
      const later = (ms, fn) => {
        const id = setTimeout(() => {
          timers.delete(id);
          if (!disposed) fn();
        }, ms);
        timers.add(id);
      };

      // ---- layout and pictures ----
      let cw = 0;
      let ch = 0;
      let gx = 0;
      let gy = 0;
      let gridW = 0;
      let gridH = 0;
      let gapPx = 0;
      let panelX = 0; // side panels' middles; 0 means the counters sit on top
      let catX = 0;
      let catY = 0;
      let bg = null;
      let bgOld = null;
      let bgFadeT0 = -1e9;
      let nextBg = null;
      let back = null;
      let faces = [];
      let facesLit = [];
      let shade = null;
      let shadow = null;
      let sparks = [];
      let result = null;
      let catCanvas = null;
      let catCtx = null;
      let catS = 1;
      const CAT_W = 200;
      const CAT_H = 170;
      let rugIdx = (Number(store.get('rug', 0)) || 0) % RUGS.length;
      if (rugIdx < 0) rugIdx += RUGS.length;

      // The moonlight through the window: two columns of three panes and an
      // arched top, sheared across the floor.
      const BEAM = { x0: -60, y0: 150, pw: 56, ph: 118, bar: 10, k: 0.3, cap: 50 };

      // ---- state ----
      const cards = [];
      for (let i = 0; i < COLS * ROWS; i++) {
        cards.push({ i, motif: 0, x: 0, y: 0, up: false, matched: false, from: 0, to: 0, flipT0: -1e9, dealT0: 0, popT0: -1, popped: true, matchT0: -1e9, missT0: -1e9 });
      }
      let phase = 'deal'; // deal | play | won | reset
      let first = null;
      let locked = false;
      let moves = 0;
      let found = 0;
      let started = false;
      let best = Number(store.get('best', 0)) || 0;
      let newBest = false;
      let wonAt = 0;
      let overlayT0 = -1;
      let overlayOutT0 = -1;
      let pressedCard = -1;
      let pressedAgain = false;
      let movesT0 = -1e9;
      let bestT0 = -1e9;
      const downs = new Map(); // pointerId -> card index, or 'again'

      // ---- ambient ----
      const cat = { awake: 0, lift: 0, earIn: 4, ear: 0 };
      const mU = new Float32Array(MOTES);
      const mV = new Float32Array(MOTES);
      const mS = new Float32Array(MOTES);
      const mP = new Float32Array(MOTES);
      for (let i = 0; i < MOTES; i++) {
        mU[i] = Math.random();
        mV[i] = Math.random();
        mS[i] = 0.4 + Math.random() * 0.8;
        mP[i] = Math.random() * TAU;
      }

      const pX = new Float32Array(MAX_PARTICLES);
      const pY = new Float32Array(MAX_PARTICLES);
      const pVX = new Float32Array(MAX_PARTICLES);
      const pVY = new Float32Array(MAX_PARTICLES);
      const pAge = new Float32Array(MAX_PARTICLES);
      const pLife = new Float32Array(MAX_PARTICLES);
      const pSize = new Float32Array(MAX_PARTICLES);
      const pSpr = new Uint8Array(MAX_PARTICLES);
      let pCursor = 0;
      let pActive = 0;

      const cfX = new Float32Array(MAX_CONF);
      const cfY = new Float32Array(MAX_CONF);
      const cfVX = new Float32Array(MAX_CONF);
      const cfVY = new Float32Array(MAX_CONF);
      const cfR = new Float32Array(MAX_CONF);
      const cfVR = new Float32Array(MAX_CONF);
      const cfL = new Float32Array(MAX_CONF);
      const cfP = new Float32Array(MAX_CONF);
      const cfC = new Uint8Array(MAX_CONF);
      let confAlive = 0;
      const CONF_COL = ['#f2b84b', '#e0533d', '#2a7a72', '#f3e9d8', '#4f86c6', '#7a5bb0'];

      const addParticle = (x, y, vx, vy, life, size, spr) => {
        for (let n = 0; n < MAX_PARTICLES; n++) {
          const i = pCursor;
          pCursor = (pCursor + 1) % MAX_PARTICLES;
          if (pLife[i] > 0) continue;
          pX[i] = x;
          pY[i] = y;
          pVX[i] = vx;
          pVY[i] = vy;
          pAge[i] = 0;
          pLife[i] = life;
          pSize[i] = size;
          pSpr[i] = spr;
          pActive++;
          return;
        }
      };

      const sparkle = (card, count, speed) => {
        for (let n = 0; n < count; n++) {
          const a = Math.random() * TAU;
          const v = speed * (0.4 + Math.random() * 0.8);
          const ox = (Math.random() - 0.5) * cw * 0.8;
          const oy = (Math.random() - 0.5) * ch * 0.8;
          addParticle(card.x + ox, card.y + oy, Math.cos(a) * v, Math.sin(a) * v - 30, 0.8 + Math.random() * 0.8, 6 + Math.random() * 7, n % 3 === 0 ? CREAM_SPARK : card.motif);
        }
      };

      const celebrate = () => {
        for (let i = 0; i < MAX_CONF; i++) {
          if (cfL[i] <= 0) confAlive++;
          cfX[i] = Math.random() * w;
          cfY[i] = -10 - Math.random() * 200;
          cfVX[i] = (Math.random() - 0.5) * 60;
          cfVY[i] = 80 + Math.random() * 90;
          cfR[i] = Math.random() * TAU;
          cfVR[i] = (Math.random() - 0.5) * 6;
          cfL[i] = 3.2 + Math.random() * 1.2;
          cfP[i] = Math.random() * TAU;
          cfC[i] = i % CONF_COL.length;
        }
      };

      // Six of the nine pictures each round.
      const pool = MOTIFS.map((_, i) => i);
      const shuffle = () => {
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const t = pool[i];
          pool[i] = pool[j];
          pool[j] = t;
        }
        const deck = [];
        for (let m = 0; m < PAIRS; m++) deck.push(pool[m], pool[m]);
        for (let i = deck.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const t = deck[i];
          deck[i] = deck[j];
          deck[j] = t;
        }
        cards.forEach((c, i) => {
          c.motif = deck[i];
        });
      };

      const layout = () => {
        const side = 150;
        const gap = Math.max(10, Math.min(22, w * 0.018));
        gapPx = gap;
        const margin = 22;
        const roomy = w - 2 * side > 420;
        const top = roomy ? margin : 84;
        const sideW = roomy ? side : 16;
        ch = Math.floor(Math.min((h - top - margin - (ROWS - 1) * gap) / ROWS, (w - 2 * sideW - (COLS - 1) * gap) / COLS / ASPECT));
        cw = Math.floor(ch * ASPECT);
        gridW = COLS * cw + (COLS - 1) * gap;
        gridH = ROWS * ch + (ROWS - 1) * gap;
        gx = (w - gridW) / 2;
        gy = top + (h - top - margin - gridH) / 2;
        cards.forEach((c, i) => {
          c.x = gx + (i % COLS) * (cw + gap) + cw / 2;
          c.y = gy + Math.floor(i / COLS) * (ch + gap) + ch / 2;
        });
        panelX = roomy ? gx / 2 : 0;
        catX = panelX;
        catY = h - 112;
      };

      /** Moonlight panes, sheared; dx, dy move it into a sprite's own frame. */
      const beamFill = (g, dx = 0, dy = 0) => {
        const B = BEAM;
        g.save();
        g.translate(-dx, -dy);
        g.transform(1, 0, B.k, 1, -B.k * B.y0, 0);
        g.fillStyle = 'rgba(198, 214, 255, 0.15)';
        g.beginPath();
        for (let j = 0; j < 3; j++) {
          for (let i = 0; i < 2; i++) g.rect(B.x0 + i * (B.pw + B.bar), B.y0 + j * (B.ph + B.bar), B.pw, B.ph);
        }
        g.fill();
        const W2 = B.pw * 2 + B.bar;
        const top = B.y0 - B.bar;
        g.beginPath();
        g.ellipse(B.x0 + W2 / 2, top, W2 / 2, B.cap, 0, Math.PI, TAU);
        g.closePath();
        g.clip();
        g.beginPath();
        g.rect(B.x0, top - B.cap, B.pw, B.cap);
        g.rect(B.x0 + B.pw + B.bar, top - B.cap, B.pw, B.cap);
        g.fill();
        g.restore();
      };

      const paintTablet = (g, x, label) => {
        const tw = 140;
        const th = 116;
        const left = x - tw / 2;
        const top = h / 2 - 70;
        g.fillStyle = 'rgba(20, 8, 4, 0.4)';
        rr(g, left + 5, top + 7, tw, th, 14);
        g.fill();
        g.fillStyle = '#efe2c6';
        rr(g, left, top, tw, th, 14);
        g.fill();
        g.save();
        rr(g, left, top, tw, th, 14);
        g.clip();
        zigzag(g, left, left + tw, top, 12, '#9e2f24', '#ecdcb8');
        g.restore();
        g.strokeStyle = '#b8862e';
        g.lineWidth = 1.5;
        rr(g, left + 6, top + 18, tw - 12, th - 24, 9);
        g.stroke();
        g.font = `500 22px ${P.font}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#7a5a48';
        g.fillText(label, x, h / 2 - 36);
      };

      const paintScene = (idx) => {
        const S = Math.min(2, dpr);
        const [c, g] = makeCanvas(w, h, S);
        const R = rng(11);
        // Floorboards.
        const PL = ['#57392a', '#5e3f2d', '#523526'];
        let k = 0;
        for (let x = 0; x < w; x += 44, k++) {
          g.fillStyle = PL[k % 3];
          g.fillRect(x, 0, 44, h);
          g.strokeStyle = '#4b2f21';
          g.lineWidth = 1;
          for (let i = 0; i < 2; i++) {
            const lx = x + 10 + R() * 24;
            g.beginPath();
            g.moveTo(lx, 0);
            g.bezierCurveTo(lx + 4, h * 0.3, lx - 4, h * 0.6, lx + 2, h);
            g.stroke();
          }
          g.fillStyle = '#3a2417';
          g.fillRect(x, 0, 2, h);
          let y = -R() * 240;
          while (y < h) {
            y += 180 + R() * 200;
            g.fillStyle = '#3a2417';
            g.fillRect(x, y, 44, 2);
            g.fillStyle = '#8a6a48';
            circle(g, x + 9, y - 5, 1.5);
            g.fill();
            circle(g, x + 35, y + 7, 1.5);
            g.fill();
          }
        }
        const rugX0 = Math.round(gx - 30);
        const rugX1 = Math.round(gx + gridW + 30);
        const rugY0 = panelX ? 8 : Math.round(gy - 20);
        const rugY1 = panelX ? h - 8 : Math.round(gy + gridH + 20);
        const xs = [];
        const ys = [];
        for (let i = 1; i < COLS; i++) xs.push(gx + i * (cw + gapPx) - gapPx / 2);
        for (let j = 1; j < ROWS; j++) ys.push(gy + j * (ch + gapPx) - gapPx / 2);
        paintRug(g, rugX0, rugY0, rugX1, rugY1, RUGS[idx], R, xs, ys);
        if (panelX) {
          paintPlant(g, panelX, 140);
          paintTablet(g, panelX, 'Potezi');
          paintCushion(g, catX, catY);
          paintTray(g, w - panelX, 142);
          paintTablet(g, w - panelX, 'Rekord');
          paintSlipper(g, w - panelX - 19, catY + 4, -0.2);
          paintSlipper(g, w - panelX + 21, catY - 4, 0.12);
        }
        beamFill(g);
        return c;
      };

      const buildCards = () => {
        const S = Math.min(2, dpr);
        back = cardBack(cw, ch, S);
        faces = MOTIFS.map((_, i) => cardFace(cw, ch, i, false, S));
        facesLit = MOTIFS.map((_, i) => cardFace(cw, ch, i, true, S));
        shade = cardShade(cw, ch, S);
        shadow = cardShadow(cw, ch, S);
        sparks = MOTIFS.map((m) => sparkSprite(m.spark, S));
        sparks.push(sparkSprite('#fff3d6', S));
        result = resultCard(S);
        catS = S;
        const made = makeCanvas(CAT_W, CAT_H, S);
        catCanvas = made[0];
        catCtx = made[1];
      };

      // ---- sound ----
      const pan = (x) => (w ? Math.max(-0.6, Math.min(0.6, (x / w - 0.5) * 1.1)) : 0);
      const flipSound = (x, soft = false) => {
        const p = pan(x);
        sound.noise({ dur: 0.05, vol: soft ? 0.035 : 0.06, type: 'bandpass', freq: 2400, q: 0.9, pan: p });
        if (!soft) sound.tone({ freq: 1175, dur: 0.05, vol: 0.03, echo: 0, pan: p });
      };
      const matchSound = (x) => {
        const step = 2 + found;
        sound.chime(sound.penta(step, 72), { vol: 0.17, dur: 0.8, pan: pan(x) });
        sound.chime(sound.penta(step + 2, 72), { vol: 0.17, dur: 1, when: 0.13, pan: pan(x) });
      };
      const missSound = () => {
        sound.tone({ freq: 196, type: 'sine', dur: 0.5, vol: 0.12, glide: 175, echo: 0.12 });
        sound.tone({ freq: 147, type: 'sine', dur: 0.6, vol: 0.05, when: 0.05, echo: 0 });
      };

      // ---- play ----
      const flip = (card, up, delay = 0) => {
        const now = performance.now();
        const showing = now < card.flipT0 + FLIP_MS ? card.to : card.up ? 1 : 0;
        card.from = showing;
        card.to = up ? 1 : 0;
        card.up = up;
        card.flipT0 = now + delay;
        wake();
      };

      const deal = (delay) => {
        const now = performance.now();
        phase = 'deal';
        cards.forEach((c) => {
          const order = (c.i % COLS) + Math.floor(c.i / COLS);
          c.dealT0 = now + delay + order * 70 + (c.i % COLS) * 20;
          c.up = false;
          c.matched = false;
          c.flipT0 = -1e9;
          c.popT0 = -1;
          c.popped = true;
        });
        later(delay + 6 * 70 + 3 * 20 + DEAL_MS, () => {
          phase = 'play';
        });
        wake();
      };

      const resetBoard = () => {
        first = null;
        locked = false;
        moves = 0;
        found = 0;
        started = false;
        newBest = false;
      };

      const tapCard = (card) => {
        if (phase !== 'play' || locked || card.up || card.matched) return;
        if (!started) {
          started = true;
          ctx.setBusy(true);
        }
        flipSound(card.x);
        flip(card, true);
        if (!first) {
          first = card;
          return;
        }
        const a = first;
        const b = card;
        first = null;
        moves++;
        movesT0 = performance.now();
        locked = true;
        wake();
        later(FLIP_MS + 90, () => {
          if (a.motif === b.motif) {
            const now = performance.now();
            for (const c of [a, b]) {
              c.matched = true;
              c.matchT0 = now;
              sparkle(c, 10, 110);
            }
            matchSound((a.x + b.x) / 2);
            found++;
            cat.awake = Math.max(cat.awake, 1.8);
            locked = false;
            wake();
            if (found === PAIRS) later(450, win);
          } else {
            missSound();
            const now = performance.now();
            a.missT0 = now;
            b.missT0 = now + 40;
            wake();
            later(SHOW_MS, () => {
              flipSound(a.x, true);
              flip(a, false);
              flip(b, false, 60);
              later(FLIP_MS * 0.5, () => {
                locked = false;
              });
            });
          }
        });
      };

      const win = () => {
        phase = 'won';
        wonAt = performance.now();
        newBest = best === 0 || moves < best;
        if (newBest) {
          best = moves;
          bestT0 = wonAt;
          store.set('best', best);
        }
        cards.forEach((c) => {
          c.popT0 = wonAt + ((c.i % COLS) + Math.floor(c.i / COLS)) * 80;
          c.popped = false;
        });
        cat.awake = 6;
        celebrate();
        sound.ui.win();
        sound.noise({ dur: 1.4, vol: 0.03, type: 'highpass', freq: 7000, sweep: 12000, attack: 0.05, echo: 0.2 });
        overlayT0 = wonAt + 1000;
        overlayOutT0 = -1;
        later(1000, () => {
          ctx.setBusy(false);
          wake();
        });
        // Lay the next rug while the result card is up.
        later(1700, () => {
          if (!nextBg && w) nextBg = paintScene((rugIdx + 1) % RUGS.length);
        });
        wake();
      };

      const playAgain = () => {
        sound.ui.tap();
        const now = performance.now();
        phase = 'reset';
        overlayOutT0 = now;
        let last = 0;
        cards.forEach((c) => {
          const order = (c.i % COLS) + Math.floor(c.i / COLS);
          const delay = 200 + order * 55;
          last = Math.max(last, delay);
          if (c.up) flip(c, false, delay);
        });
        rugIdx = (rugIdx + 1) % RUGS.length;
        store.set('rug', rugIdx);
        bgOld = bg;
        bg = nextBg || paintScene(rugIdx);
        nextBg = null;
        bgFadeT0 = now;
        later(260, () => sound.noise({ dur: 0.6, vol: 0.04, type: 'bandpass', freq: 500, sweep: 2600, q: 0.7, attack: 0.08 }));
        later(last + FLIP_MS + 40, () => {
          cards.forEach((c) => {
            c.matched = false;
          });
          shuffle();
          resetBoard();
          overlayT0 = -1;
          overlayOutT0 = -1;
          phase = 'play';
          wake();
        });
        wake();
      };

      // ---- drawing ----
      const font = (size, weight) => `${weight} ${size}px ${P.font}`;
      const text = (str, x, y, size, color, weight = 700, align = 'center') => {
        const c = fit.ctx;
        c.font = font(size, weight);
        c.textAlign = align;
        c.textBaseline = 'middle';
        c.fillStyle = color;
        c.fillText(str, x, y);
      };

      const bump = (t0, now) => {
        const t = (now - t0) / 320;
        return t >= 0 && t < 1 ? 1 + 0.32 * (1 - t) * (1 - t) : 1;
      };

      const drawCounters = (now) => {
        const best_ = best > 0 ? String(best) : '–';
        const c = fit.ctx;
        const sm = bump(movesT0, now);
        const sb = bump(bestT0, now);
        if (panelX) {
          c.save();
          c.translate(panelX, h / 2 + 14);
          c.scale(sm, sm);
          text(String(moves), 0, 0, 52, '#2a1a14');
          c.restore();
          c.save();
          c.translate(w - panelX, h / 2 + 14);
          c.scale(sb, sb);
          text(best_, 0, 0, 52, best > 0 ? '#a8661a' : '#a8988a');
          c.restore();
        } else {
          text(`Potezi: ${moves}`, w / 2 - 20, 40, 24, '#f3e9d8', 600, 'right');
          text(`Rekord: ${best_}`, w / 2 + 20, 40, 24, '#f2b84b', 600, 'left');
        }
        return sm > 1 || sb > 1;
      };

      /** The cat asleep on its cushion, seen from above. */
      const paintCat = (g) => {
        const lift = cat.lift;
        const br = 1 + 0.03 * Math.sin(world * 1.8);
        g.save();
        g.rotate(-0.2);
        g.lineCap = 'round';
        g.strokeStyle = '#d98a3e';
        g.lineWidth = 11;
        const flick = cat.awake > 0 ? Math.sin(world * 5) * 6 : 0;
        g.beginPath();
        g.moveTo(34, 6);
        g.quadraticCurveTo(36, 34, 2, 34);
        g.quadraticCurveTo(-26, 34 + flick * 0.5, -40, 22 + flick);
        g.stroke();
        g.strokeStyle = '#b5652a';
        g.beginPath();
        g.moveTo(-31, 30 + flick * 0.6);
        g.quadraticCurveTo(-36, 27 + flick * 0.8, -40, 22 + flick);
        g.stroke();
        g.lineCap = 'butt';
        g.save();
        g.scale(br, br);
        g.fillStyle = '#d98a3e';
        g.beginPath();
        g.ellipse(6, 0, 40, 29, 0, 0, TAU);
        g.fill();
        g.fillStyle = '#e8a25a';
        g.beginPath();
        g.ellipse(6, -8, 30, 14, 0, 0, TAU);
        g.fill();
        g.strokeStyle = '#b5652a';
        g.lineWidth = 4;
        g.lineCap = 'round';
        g.beginPath();
        for (let k = 0; k < 5; k++) {
          const sx = -14 + k * 12;
          g.moveTo(sx, -27 + Math.abs(sx - 6) * 0.15);
          g.quadraticCurveTo(sx + 5, -16, sx + 1, -6);
        }
        g.stroke();
        g.lineCap = 'butt';
        g.restore();
        g.fillStyle = '#f2c58f';
        g.beginPath();
        g.ellipse(-14, 21, 7, 5, 0.3, 0, TAU);
        g.fill();
        g.beginPath();
        g.ellipse(-24, 18, 7, 5, 0.6, 0, TAU);
        g.fill();
        // Head, lifted a little when something happens.
        g.save();
        g.translate(-30, 2 - lift * 7);
        const hs = 1 + lift * 0.08;
        g.scale(hs, hs);
        const tw = cat.ear > 0 ? 0.25 : 0;
        for (let e = 0; e < 2; e++) {
          const a = e ? -1.45 : -2.45 - tw;
          g.fillStyle = '#c9773a';
          tri(g, Math.cos(a - 0.42) * 12, Math.sin(a - 0.42) * 12, Math.cos(a) * 24, Math.sin(a) * 24, Math.cos(a + 0.42) * 12, Math.sin(a + 0.42) * 12);
          g.fill();
          g.fillStyle = '#e8949f';
          tri(g, Math.cos(a - 0.25) * 14, Math.sin(a - 0.25) * 14, Math.cos(a) * 20, Math.sin(a) * 20, Math.cos(a + 0.25) * 14, Math.sin(a + 0.25) * 14);
          g.fill();
        }
        g.fillStyle = '#e08a3c';
        circle(g, 0, 0, 15.5);
        g.fill();
        g.fillStyle = '#b5652a';
        tri(g, -3, -15, 1, -15, -1, -7);
        g.fill();
        tri(g, -10, -11, -6, -13, -5, -6);
        g.fill();
        // The face looks down and to the left.
        g.fillStyle = '#f6d6a8';
        g.beginPath();
        g.ellipse(-4, 7, 7.5, 5.5, 0.5, 0, TAU);
        g.fill();
        g.fillStyle = '#e0707a';
        tri(g, -7.5, 5.5, -3.5, 4.5, -6, 8);
        g.fill();
        if (lift > 0.5) {
          g.fillStyle = '#9ccf3a';
          for (const [ex, ey] of [
            [-10, -1],
            [2, 3],
          ]) {
            g.beginPath();
            g.ellipse(ex, ey, 3, 3.4, 0.5, 0, TAU);
            g.fill();
          }
          g.fillStyle = '#10121f';
          g.fillRect(-10.6, -3.4, 1.4, 4.8);
          g.fillRect(1.4, 0.6, 1.4, 4.8);
        } else {
          g.strokeStyle = '#5a2a10';
          g.lineWidth = 1.5;
          g.beginPath();
          g.arc(-10, -1, 3, 0.2, Math.PI - 0.6);
          g.moveTo(2 + 3 * Math.cos(0.4), 3 + 3 * Math.sin(0.4));
          g.arc(2, 3, 3, 0.4, Math.PI - 0.4);
          g.stroke();
        }
        g.restore();
        g.restore();
      };

      /** Draws the cat into its sprite, moonlight on top of only the cat. */
      const drawCat = (c) => {
        const g = catCtx;
        g.setTransform(catS, 0, 0, catS, 0, 0);
        g.globalCompositeOperation = 'source-over';
        g.clearRect(0, 0, CAT_W, CAT_H);
        g.save();
        g.translate(CAT_W / 2, CAT_H / 2);
        paintCat(g);
        g.restore();
        g.globalCompositeOperation = 'source-atop';
        beamFill(g, catX - CAT_W / 2, catY - CAT_H / 2);
        g.globalCompositeOperation = 'source-over';
        c.drawImage(catCanvas, catX - CAT_W / 2, catY - CAT_H / 2, CAT_W, CAT_H);
        if (cat.lift < 0.2) {
          // Zzz, drifting up from the cat's head.
          for (let k = 0; k < 2; k++) {
            const p = (world * 0.4 + k * 0.5) % 1;
            c.globalAlpha = Math.sin(Math.PI * p) * (1 - cat.lift * 5);
            text('z', catX - 44 - p * 16 - k * 3, catY - 18 - p * 46, Math.round(14 + p * 10), '#f3e9d8', 700);
          }
          c.globalAlpha = 1;
        }
      };

      const drawMotes = (c) => {
        const B = BEAM;
        const W2 = B.pw * 2 + B.bar;
        const H3 = B.ph * 3 + B.bar * 2 + B.cap;
        c.fillStyle = '#e8eeff';
        for (let i = 0; i < MOTES; i++) {
          const v = B.y0 - B.cap + mV[i] * H3;
          const u = B.x0 + mU[i] * W2 + Math.sin(world * 0.5 + mP[i]) * 8;
          const x = u + B.k * (v - B.y0);
          if (x < 2) continue;
          c.globalAlpha = 0.3 + 0.3 * Math.sin(world * 2 + mP[i]);
          c.fillRect(x, v, 2.2, 2.2);
        }
        c.globalAlpha = 1;
      };

      const drawMoth = (c) => {
        const t = world;
        const x = panelX + 52 * Math.sin(t * 0.8) + 16 * Math.sin(t * 2.6);
        const y = h / 2 + 95 + 48 * Math.sin(t * 0.43) + 14 * Math.cos(t * 1.9);
        const vx = 41.6 * Math.cos(t * 0.8) + 41.6 * Math.cos(t * 2.6);
        const vy = 20.6 * Math.cos(t * 0.43) - 26.6 * Math.sin(t * 1.9);
        const flap = 0.35 + 0.65 * Math.abs(Math.sin(t * 24));
        c.save();
        c.translate(x, y);
        c.rotate(Math.atan2(vy, vx) + Math.PI / 2);
        c.fillStyle = '#c4b59c';
        tri(c, 0, 1, -7 * flap, 6, -2, 7);
        c.fill();
        tri(c, 0, 1, 7 * flap, 6, 2, 7);
        c.fill();
        c.fillStyle = '#e2d8c4';
        tri(c, 0, -3, -11 * flap, -4, -6 * flap, 3);
        c.fill();
        tri(c, 0, -3, 11 * flap, -4, 6 * flap, 3);
        c.fill();
        c.fillStyle = '#7a6a58';
        c.beginPath();
        c.ellipse(0, 0, 1.7, 5, 0, 0, TAU);
        c.fill();
        c.restore();
      };

      const drawPanel = (now) => {
        const c = fit.ctx;
        let a = 0;
        if (overlayOutT0 >= 0) a = 1 - clamp01((now - overlayOutT0) / 260);
        else if (overlayT0 >= 0) a = clamp01((now - overlayT0) / 420);
        if (a <= 0) return false;
        const e = easeOut(a);
        c.globalAlpha = 0.5 * e;
        c.fillStyle = '#0c0a18';
        c.fillRect(0, 0, w, h);
        c.globalAlpha = Math.min(1, a * 1.6);
        const px = w / 2 - CARD_W / 2;
        const drop = overlayOutT0 >= 0 ? (1 - e) * 16 : (1 - easeOutBack(a)) * -60;
        const py = h / 2 - CARD_H / 2 + drop;
        c.drawImage(result, px - CARD_M, py - CARD_M, CARD_W + CARD_M * 2, CARD_H + CARD_M * 2);
        text('Svi parovi pronađeni!', w / 2, py + 62, 30, '#3a2418', 700);
        text(String(moves), w / 2, py + 128, 76, '#2a1a14', 700);
        text(plural(moves, 'potez', 'poteza', 'poteza'), w / 2, py + 178, 22, '#8a6a58', 500);
        if (newBest) text('Novi rekord!', w / 2, py + 216, 28, '#c0562f', 700);
        else text(`Rekord: ${best}`, w / 2, py + 216, 24, '#8a6a58', 500);
        const bx = w / 2;
        const by = py + 276;
        const s = pressedAgain ? 0.95 : 1;
        const bw = 250 * s;
        const bh = 64 * s;
        c.fillStyle = '#8a4f1c';
        rr(c, bx - bw / 2, by - bh / 2 + 4, bw, bh, bh / 2);
        c.fill();
        c.fillStyle = pressedAgain ? '#ffcf63' : '#f2b23e';
        rr(c, bx - bw / 2, by - bh / 2, bw, bh, bh / 2);
        c.fill();
        c.fillStyle = '#ffd77e';
        rr(c, bx - bw / 2 + 18, by - bh / 2 + 7, bw - 36, 5, 2.5);
        c.fill();
        text('Igraj opet', bx, by + 1, Math.round(26 * s), '#2a1606', 700);
        c.globalAlpha = 1;
        return a < 1;
      };
      const againButton = () => ({ x: w / 2, y: h / 2 - CARD_H / 2 + 276, w: 250, h: 64 });

      const render = (now, dt) => {
        const c = fit.ctx;
        let moving = false;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.globalAlpha = 1;
        c.drawImage(bg, 0, 0, w, h);
        if (bgOld) {
          const t = (now - bgFadeT0) / RUG_FADE_MS;
          if (t >= 1) bgOld = null;
          else {
            moving = true;
            c.globalAlpha = 1 - t;
            c.drawImage(bgOld, 0, 0, w, h);
            c.globalAlpha = 1;
          }
        }
        if (panelX) {
          drawCat(c);
          drawMotes(c);
          drawMoth(c);
        }
        if (drawCounters(now)) moving = true;
        for (const card of cards) {
          let alpha = 1;
          let sc = 1;
          let dy = 0;
          const pd = (now - card.dealT0) / DEAL_MS;
          if (pd < 1) {
            moving = true;
            if (pd <= 0) continue;
            alpha = clamp01(pd * 1.8);
            sc = 0.86 + 0.14 * easeOutBack(pd);
            dy = (1 - easeOut(pd)) * 22;
          }
          let side = card.up ? 1 : 0;
          let sx = 1;
          let lift = 0;
          if (now < card.flipT0 + FLIP_MS) {
            moving = true;
            const e = easeInOut(clamp01((now - card.flipT0) / FLIP_MS));
            sx = Math.abs(Math.cos(Math.PI * e));
            side = e < 0.5 ? card.from : card.to;
            lift = Math.sin(Math.PI * e) * 10;
          }
          // A match hops: stretched up, then settles.
          let hopX = 1;
          let hopY = 1;
          const pm = (now - card.matchT0) / 360;
          if (pm < 1) {
            moving = true;
            if (pm > 0) {
              const s = Math.sin(Math.PI * pm);
              hopX = 1 - 0.05 * s;
              hopY = 1 + 0.09 * s;
              lift += 12 * s;
            }
          }
          if (card.popT0 >= 0) {
            const pp = (now - card.popT0) / POP_MS;
            if (pp < 1) {
              moving = true;
              if (pp > 0) {
                sc *= 1 + 0.08 * Math.sin(Math.PI * pp);
                if (!card.popped) {
                  card.popped = true;
                  sparkle(card, 14, 170);
                }
              }
            }
          }
          // A miss shakes its head.
          let rot = 0;
          const pmiss = (now - card.missT0) / 380;
          if (pmiss < 1) {
            moving = true;
            if (pmiss > 0) rot = Math.sin(pmiss * Math.PI * 4) * 0.05 * (1 - pmiss);
          }
          if (pressedCard === card.i) sc *= 0.965;
          const x = card.x;
          const y = card.y + dy - lift;
          // The shadow stays on the rug while the card lifts off it.
          c.globalAlpha = alpha * 0.42;
          c.setTransform(dpr * sx * sc, 0, 0, dpr * sc, dpr * (x + 4 + lift * 0.5), dpr * (card.y + dy + 6 + lift * 0.6));
          c.drawImage(shadow, -cw / 2, -ch / 2, cw, ch);
          const cr = Math.cos(rot);
          const sr = Math.sin(rot);
          const a = dpr * sx * sc * hopX;
          const d = dpr * sc * hopY * (1 + 0.04 * (1 - sx));
          c.globalAlpha = alpha;
          c.setTransform(a * cr, a * sr, -d * sr, d * cr, dpr * x, dpr * y);
          const pic = side === 1 ? (card.matched ? facesLit[card.motif] : faces[card.motif]) : back;
          c.drawImage(pic, -cw / 2, -ch / 2, cw, ch);
          if (sx < 0.999) {
            c.globalAlpha = alpha * (1 - sx) * 0.5;
            c.drawImage(shade, -cw / 2, -ch / 2, cw, ch);
          }
          c.setTransform(dpr, 0, 0, dpr, 0, 0);
          c.globalAlpha = 1;
        }
        // A gold ring rippling out from each new match.
        for (const card of cards) {
          const t = (now - card.matchT0) / 520;
          if (t < 0 || t >= 1) continue;
          moving = true;
          const grow = 4 + easeOut(t) * 22;
          c.globalAlpha = 1 - t;
          c.strokeStyle = '#f2c24a';
          c.lineWidth = 5 * (1 - t) + 1;
          rr(c, card.x - cw / 2 - grow, card.y - ch / 2 - grow, cw + grow * 2, ch + grow * 2, cw * 0.1 + grow);
          c.stroke();
        }
        c.globalAlpha = 1;
        if (pActive > 0) {
          moving = true;
          const drag = Math.exp(-2.4 * dt);
          let n = 0;
          for (let i = 0; i < MAX_PARTICLES; i++) {
            if (pLife[i] <= 0) continue;
            pAge[i] += dt;
            if (pAge[i] >= pLife[i]) {
              pLife[i] = 0;
              continue;
            }
            n++;
            pVX[i] *= drag;
            pVY[i] = pVY[i] * drag + 40 * dt;
            pX[i] += pVX[i] * dt;
            pY[i] += pVY[i] * dt;
            const p = pAge[i] / pLife[i];
            const s = pSize[i] * (1 - 0.4 * p);
            c.globalAlpha = (1 - p) * (1 - p) * (0.75 + 0.25 * Math.sin(pAge[i] * 26 + i));
            c.drawImage(sparks[pSpr[i]], pX[i] - s, pY[i] - s, s * 2, s * 2);
          }
          pActive = n;
          c.globalAlpha = 1;
        }
        if (drawPanel(now)) moving = true;
        if (confAlive > 0) {
          moving = true;
          for (let i = 0; i < MAX_CONF; i++) {
            if (cfL[i] <= 0) continue;
            cfL[i] -= dt;
            if (cfL[i] <= 0 || cfY[i] > h + 20) {
              cfL[i] = 0;
              confAlive--;
              continue;
            }
            cfX[i] += (cfVX[i] + Math.sin(world * 3 + cfP[i]) * 40) * dt;
            cfY[i] += cfVY[i] * dt;
            cfR[i] += cfVR[i] * dt;
            c.globalAlpha = Math.min(1, cfL[i] * 2);
            c.fillStyle = CONF_COL[cfC[i]];
            const co = Math.cos(cfR[i]);
            const si = Math.sin(cfR[i]);
            const f = Math.cos(world * 7 + cfP[i]);
            c.setTransform(dpr * co, dpr * si, -dpr * si * f, dpr * co * f, cfX[i] * dpr, cfY[i] * dpr);
            if (i % 3 === 0) {
              tri(c, 0, -5, 5, 4, -5, 4);
              c.fill();
            } else {
              c.fillRect(-5, -3, 10, 6);
            }
          }
          c.setTransform(dpr, 0, 0, dpr, 0, 0);
          c.globalAlpha = 1;
        }
        if (overlayT0 >= 0 && now < overlayT0) moving = true;
        return moving;
      };

      const updateAmbient = (dt) => {
        world += dt;
        if (cat.awake > 0) cat.awake -= dt;
        cat.lift += ((cat.awake > 0 ? 1 : 0) - cat.lift) * Math.min(1, dt * 6);
        cat.earIn -= dt;
        if (cat.earIn <= 0) {
          cat.ear = 0.22;
          cat.earIn = 3 + Math.random() * 6;
        }
        if (cat.ear > 0) cat.ear -= dt;
        for (let i = 0; i < MOTES; i++) {
          mV[i] -= dt * 0.012 * mS[i];
          if (mV[i] < 0) {
            mV[i] = 1;
            mU[i] = Math.random();
          }
        }
      };

      // ---- loop ----
      // Full speed while anything moves; the calm room at half.
      const frame = (now) => {
        raf = 0;
        if (disposed || !w || document.hidden) return;
        raf = requestAnimationFrame(frame);
        if (!busy && lastNow && now - lastNow < 25) return;
        const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 1 / 60;
        lastNow = now;
        updateAmbient(dt);
        busy = render(now, dt) || downs.size > 0;
      };

      function wake() {
        busy = true;
        if (!raf && !disposed && !document.hidden && w) raf = requestAnimationFrame(frame);
      }

      const sleep = () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        lastNow = 0;
      };

      const onVisibility = () => {
        if (document.hidden) sleep();
        else wake();
      };

      // ---- input ----
      const local = (e) => {
        if (!rect) rect = fit.canvas.getBoundingClientRect();
        return [e.clientX - rect.left, e.clientY - rect.top];
      };

      const cardAt = (x, y) => {
        const padX = Math.max(6, (cw * 0.12) / 2);
        const padY = Math.max(6, (ch * 0.12) / 2);
        for (const c of cards) {
          if (Math.abs(x - c.x) <= cw / 2 + padX && Math.abs(y - c.y) <= ch / 2 + padY) return c;
        }
        return null;
      };

      const inAgain = (x, y) => {
        const b = againButton();
        return Math.abs(x - b.x) <= b.w / 2 + 12 && Math.abs(y - b.y) <= b.h / 2 + 12;
      };

      const onDown = (e) => {
        const [x, y] = local(e);
        if (phase === 'won') {
          if (performance.now() > overlayT0 + 420 && inAgain(x, y)) {
            downs.set(e.pointerId, 'again');
            pressedAgain = true;
            wake();
          }
          return;
        }
        if (phase !== 'play') return;
        const card = cardAt(x, y);
        if (!card || card.up || card.matched || locked) return;
        downs.set(e.pointerId, card.i);
        pressedCard = card.i;
        wake();
      };

      const onUp = (e) => {
        if (!downs.has(e.pointerId)) return;
        const target = downs.get(e.pointerId);
        downs.delete(e.pointerId);
        const [x, y] = local(e);
        if (target === 'again') {
          pressedAgain = false;
          if (phase === 'won' && inAgain(x, y)) playAgain();
          else wake();
          return;
        }
        if (pressedCard === target) pressedCard = -1;
        const card = cardAt(x, y);
        if (card && card.i === target) tapCard(card);
        else wake();
      };

      const onCancel = (e) => {
        const target = downs.get(e.pointerId);
        if (target === undefined) return;
        downs.delete(e.pointerId);
        if (target === 'again') pressedAgain = false;
        else if (pressedCard === target) pressedCard = -1;
        wake();
      };

      const onMenu = (e) => e.preventDefault();
      const onResize = () => {
        rect = null;
      };

      // ---- setup ----
      shuffle();
      const fit = kit.fitCanvas(el, (nw, nh) => {
        const firstTime = !w;
        w = nw;
        h = nh;
        dpr = fit.canvas.width / nw;
        rect = null;
        layout();
        buildCards();
        bg = paintScene(rugIdx);
        bgOld = null;
        nextBg = null;
        if (firstTime) {
          deal(120);
          sound.noise({ dur: 0.7, vol: 0.035, type: 'bandpass', freq: 500, sweep: 2400, q: 0.7, attack: 0.1, when: 0.1 });
        }
        lastNow = 0;
        wake();
      });
      const canvas = fit.canvas;
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('contextmenu', onMenu);
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('resize', onResize);
      ctx.setBusy(false);

      return () => {
        disposed = true;
        sleep();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('contextmenu', onMenu);
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('resize', onResize);
        downs.clear();
        bg = null;
        bgOld = null;
        nextBg = null;
        ctx.setBusy(false);
        fit.dispose();
      };
    },
  });
})();

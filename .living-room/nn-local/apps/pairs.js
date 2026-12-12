/*
 * Moonlit Pairs: twelve cards, six pairs of night motifs (crescent, star,
 * lantern, dome, flower, palm). Turn two at a time; a match stays up and
 * glows. Find all six in as few moves as you can.
 *
 * Every card side is painted once into an offscreen canvas; a flip is just
 * that picture squeezed sideways. The animation loop runs only while a card
 * is moving or sparkles are in the air.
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
  const ASPECT = 0.78; // card width / height
  const MAX_PARTICLES = 260;

  const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
  const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
  const easeOutBack = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
  const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

  function makeCanvas(w, h, S) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * S));
    c.height = Math.max(1, Math.ceil(h * S));
    const g = c.getContext('2d');
    g.scale(S, S);
    return [c, g];
  }

  /** An eight-pointed star: two squares, one turned 45 degrees. */
  const SQUARES = Math.cos(Math.PI / 4) / Math.cos(Math.PI / 8); // inner radius of two crossed squares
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

  // ------------------------------------------------------------ motifs --
  // Each draws around (0, 0) inside a box of size u.

  function drawMoon(g, u, m) {
    const R = 0.34 * u;
    g.save();
    g.rotate(-0.38);
    const grad = g.createLinearGradient(-R, -R, R, R);
    grad.addColorStop(0, m.light);
    grad.addColorStop(0.5, m.color);
    grad.addColorStop(1, m.deep);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, R, 0, TAU);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(R * 0.45, -R * 0.1, R * 0.84, 0, TAU);
    g.fill();
    g.restore();
    // A small glint in the hollow.
    const sx = 0.15 * u;
    const sy = -0.06 * u;
    const s = 0.085 * u;
    g.fillStyle = m.light;
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 - Math.PI / 2;
      const rad = k % 2 ? s * 0.28 : s;
      g.lineTo(sx + Math.cos(a) * rad, sy + Math.sin(a) * rad);
    }
    g.closePath();
    g.fill();
  }

  function drawStar(g, u, m) {
    const R = 0.38 * u;
    const grad = g.createRadialGradient(0, 0, R * 0.1, 0, 0, R);
    grad.addColorStop(0, m.light);
    grad.addColorStop(0.55, m.color);
    grad.addColorStop(1, m.deep);
    star8Path(g, 0, 0, R);
    g.fillStyle = grad;
    g.fill();
    // The two squares drawn in, so the star reads as interlaced.
    g.strokeStyle = 'rgba(12, 40, 80, 0.45)';
    g.lineWidth = Math.max(1, u * 0.012);
    g.lineJoin = 'round';
    squarePath(g, 0, 0, R * 0.8, -Math.PI / 2);
    g.stroke();
    squarePath(g, 0, 0, R * 0.8, -Math.PI / 4);
    g.stroke();
    g.beginPath();
    g.arc(0, 0, R * 0.3, 0, TAU);
    g.fillStyle = m.light;
    g.fill();
    g.stroke();
  }

  function drawLantern(g, u, m) {
    const metal = g.createLinearGradient(-0.2 * u, 0, 0.2 * u, 0);
    metal.addColorStop(0, m.light);
    metal.addColorStop(0.45, m.color);
    metal.addColorStop(1, m.deep);
    g.strokeStyle = m.color;
    g.lineWidth = 0.022 * u;
    g.beginPath();
    g.arc(0, -0.425 * u, 0.034 * u, 0, TAU);
    g.stroke();
    g.fillStyle = m.color;
    g.fillRect(-0.009 * u, -0.395 * u, 0.018 * u, 0.06 * u);
    // Cap.
    g.fillStyle = metal;
    g.beginPath();
    g.moveTo(-0.16 * u, -0.235 * u);
    g.quadraticCurveTo(-0.12 * u, -0.335 * u, 0, -0.345 * u);
    g.quadraticCurveTo(0.12 * u, -0.335 * u, 0.16 * u, -0.235 * u);
    g.closePath();
    g.fill();
    g.beginPath();
    g.roundRect(-0.19 * u, -0.258 * u, 0.38 * u, 0.042 * u, 0.012 * u);
    g.fill();
    // Glowing glass.
    const body = () => {
      g.beginPath();
      g.moveTo(-0.155 * u, -0.215 * u);
      g.lineTo(-0.205 * u, -0.02 * u);
      g.lineTo(-0.14 * u, 0.175 * u);
      g.lineTo(0.14 * u, 0.175 * u);
      g.lineTo(0.205 * u, -0.02 * u);
      g.lineTo(0.155 * u, -0.215 * u);
      g.closePath();
    };
    const glass = g.createRadialGradient(0, 0.0, 0.01 * u, 0, -0.01 * u, 0.24 * u);
    glass.addColorStop(0, '#fffbeb');
    glass.addColorStop(0.45, '#fde68a');
    glass.addColorStop(1, '#f59e0b');
    body();
    g.fillStyle = glass;
    g.fill();
    g.strokeStyle = m.color;
    g.lineWidth = 0.026 * u;
    g.lineJoin = 'round';
    g.stroke();
    // Window bars.
    g.lineWidth = 0.016 * u;
    g.beginPath();
    g.moveTo(0, -0.215 * u);
    g.lineTo(0, 0.175 * u);
    g.moveTo(-0.205 * u, -0.02 * u);
    g.lineTo(0.205 * u, -0.02 * u);
    g.stroke();
    // Base and finial.
    g.fillStyle = metal;
    g.beginPath();
    g.roundRect(-0.16 * u, 0.165 * u, 0.32 * u, 0.042 * u, 0.012 * u);
    g.fill();
    g.beginPath();
    g.moveTo(-0.1 * u, 0.205 * u);
    g.quadraticCurveTo(-0.04 * u, 0.26 * u, 0, 0.33 * u);
    g.quadraticCurveTo(0.04 * u, 0.26 * u, 0.1 * u, 0.205 * u);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(0, 0.35 * u, 0.026 * u, 0, TAU);
    g.fillStyle = m.color;
    g.fill();
  }

  function drawDome(g, u, m) {
    const stone = g.createLinearGradient(-0.35 * u, 0, 0.35 * u, 0);
    stone.addColorStop(0, m.light);
    stone.addColorStop(0.55, m.color);
    stone.addColorStop(1, m.deep);
    g.fillStyle = stone;
    // Minarets.
    for (const side of [-1, 1]) {
      const x = side * 0.345 * u;
      g.fillRect(x - 0.026 * u, -0.15 * u, 0.052 * u, 0.46 * u);
      g.fillRect(x - 0.038 * u, -0.06 * u, 0.076 * u, 0.022 * u);
      g.beginPath();
      g.moveTo(x - 0.032 * u, -0.148 * u);
      g.lineTo(x, -0.27 * u);
      g.lineTo(x + 0.032 * u, -0.148 * u);
      g.closePath();
      g.fill();
    }
    // Hall, drum and dome.
    g.fillRect(-0.27 * u, 0.04 * u, 0.54 * u, 0.27 * u);
    g.fillRect(-0.2 * u, -0.005 * u, 0.4 * u, 0.05 * u);
    g.beginPath();
    g.moveTo(-0.215 * u, 0.0);
    g.bezierCurveTo(-0.3 * u, -0.15 * u, -0.09 * u, -0.2 * u, 0, -0.3 * u);
    g.bezierCurveTo(0.09 * u, -0.2 * u, 0.3 * u, -0.15 * u, 0.215 * u, 0.0);
    g.closePath();
    g.fill();
    g.beginPath();
    g.roundRect(-0.42 * u, 0.3 * u, 0.84 * u, 0.055 * u, 0.015 * u);
    g.fill();
    g.fillRect(-0.007 * u, -0.37 * u, 0.014 * u, 0.08 * u);
    // Doors and windows let the card show through.
    g.save();
    g.globalCompositeOperation = 'destination-out';
    const arch = (cx, bottom, hw, hgt) => {
      g.beginPath();
      g.moveTo(cx - hw, bottom);
      g.lineTo(cx - hw, bottom - hgt + hw);
      g.quadraticCurveTo(cx - hw, bottom - hgt + hw * 0.1, cx, bottom - hgt);
      g.quadraticCurveTo(cx + hw, bottom - hgt + hw * 0.1, cx + hw, bottom - hgt + hw);
      g.lineTo(cx + hw, bottom);
      g.closePath();
      g.fill();
    };
    arch(0, 0.3 * u, 0.055 * u, 0.17 * u);
    arch(-0.165 * u, 0.24 * u, 0.034 * u, 0.12 * u);
    arch(0.165 * u, 0.24 * u, 0.034 * u, 0.12 * u);
    g.restore();
    // A crescent on the finial: a disc with a smaller one clipped away.
    g.save();
    g.beginPath();
    g.rect(-0.1 * u, -0.5 * u, 0.2 * u, 0.15 * u);
    g.arc(0.014 * u, -0.41 * u, 0.03 * u, 0, TAU);
    g.clip('evenodd');
    g.fillStyle = m.color;
    g.beginPath();
    g.arc(0, -0.4 * u, 0.036 * u, 0, TAU);
    g.fill();
    g.restore();
  }

  function drawFlower(g, u, m) {
    for (let k = 0; k < 8; k++) {
      g.save();
      g.rotate((k * Math.PI) / 4);
      const grad = g.createLinearGradient(0, -0.03 * u, 0, -0.37 * u);
      grad.addColorStop(0, m.deep);
      grad.addColorStop(0.55, m.color);
      grad.addColorStop(1, m.light);
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(0, -0.2 * u, 0.085 * u, 0.17 * u, 0, 0, TAU);
      g.fill();
      g.restore();
    }
    g.fillStyle = 'rgba(237, 233, 254, 0.85)';
    for (let k = 0; k < 8; k++) {
      g.save();
      g.rotate((k * Math.PI) / 4 + Math.PI / 8);
      g.beginPath();
      g.ellipse(0, -0.115 * u, 0.042 * u, 0.09 * u, 0, 0, TAU);
      g.fill();
      g.restore();
    }
    g.beginPath();
    g.arc(0, 0, 0.07 * u, 0, TAU);
    g.fillStyle = '#fde68a';
    g.fill();
    g.lineWidth = Math.max(1, 0.014 * u);
    g.strokeStyle = m.deep;
    g.stroke();
  }

  function drawPalm(g, u, m) {
    g.fillStyle = m.deep;
    g.globalAlpha = 0.55;
    g.beginPath();
    g.ellipse(0.01 * u, 0.4 * u, 0.25 * u, 0.04 * u, 0, 0, TAU);
    g.fill();
    g.globalAlpha = 1;
    // Trunk, leaning a little.
    const trunk = g.createLinearGradient(-0.06 * u, 0, 0.06 * u, 0);
    trunk.addColorStop(0, m.color);
    trunk.addColorStop(1, m.deep);
    g.fillStyle = trunk;
    g.beginPath();
    g.moveTo(-0.04 * u, 0.4 * u);
    g.quadraticCurveTo(-0.1 * u, 0.14 * u, -0.035 * u, -0.1 * u);
    g.lineTo(0.0, -0.1 * u);
    g.quadraticCurveTo(-0.045 * u, 0.14 * u, 0.04 * u, 0.4 * u);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(6, 60, 45, 0.5)';
    g.lineWidth = Math.max(1, 0.012 * u);
    for (let i = 1; i < 7; i++) {
      const t = i / 7;
      const y = 0.4 * u - t * 0.5 * u;
      const x = -0.06 * u * Math.sin(t * Math.PI * 0.9) - 0.0 * u;
      g.beginPath();
      g.moveTo(x - 0.03 * u, y + 0.01 * u);
      g.quadraticCurveTo(x, y - 0.012 * u, x + 0.03 * u, y + 0.01 * u);
      g.stroke();
    }
    // Fronds.
    const cx = -0.02 * u;
    const cy = -0.1 * u;
    const leaves = [
      [-168, 0.33],
      [-138, 0.37],
      [-105, 0.3],
      [-72, 0.33],
      [-38, 0.37],
      [-8, 0.32],
    ];
    for (const [deg, len] of leaves) {
      const a = (deg * Math.PI) / 180;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const L = len * u;
      const tx = cx + dx * L;
      const ty = cy + dy * L + 0.1 * u * Math.abs(dx);
      const mx = cx + dx * L * 0.55;
      const my = cy + dy * L * 0.55 - 0.05 * u;
      const nx = -dy * 0.07 * u;
      const ny = dx * 0.07 * u;
      const grad = g.createLinearGradient(cx, cy, tx, ty);
      grad.addColorStop(0, m.deep);
      grad.addColorStop(0.5, m.color);
      grad.addColorStop(1, m.light);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(cx, cy);
      g.quadraticCurveTo(mx + nx, my + ny, tx, ty);
      g.quadraticCurveTo(mx - nx * 0.4, my - ny * 0.4, cx, cy);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(cx, cy);
      g.quadraticCurveTo(mx + nx * 0.25, my + ny * 0.25, tx, ty);
      g.stroke();
    }
    g.fillStyle = '#fbbf24';
    for (const [x, y] of [
      [-0.055, -0.07],
      [-0.015, -0.06],
      [0.022, -0.08],
    ]) {
      g.beginPath();
      g.arc(x * u, y * u, 0.022 * u, 0, TAU);
      g.fill();
    }
  }

  const MOTIFS = [
    { color: '#fbbf24', rgb: '251, 191, 36', light: '#fef3c7', deep: '#d97706', draw: drawMoon },
    { color: '#7dd3fc', rgb: '125, 211, 252', light: '#f0f9ff', deep: '#0284c7', draw: drawStar },
    { color: '#fb7185', rgb: '251, 113, 133', light: '#ffe4e6', deep: '#be123c', draw: drawLantern },
    { color: '#f0f9ff', rgb: '240, 249, 255', light: '#ffffff', deep: '#9fb0c8', draw: drawDome },
    { color: '#a78bfa', rgb: '167, 139, 250', light: '#f5f3ff', deep: '#6d28d9', draw: drawFlower },
    { color: '#6ee7b7', rgb: '110, 231, 183', light: '#ecfdf5', deep: '#059669', draw: drawPalm },
  ];

  // ------------------------------------------------------------- cards --

  function cardBack(cw, ch, S) {
    const [c, g] = makeCanvas(cw, ch, S);
    const r = Math.min(cw, ch) * 0.1;
    const cx = cw / 2;
    const cy = ch / 2;
    g.beginPath();
    g.roundRect(0, 0, cw, ch, r);
    g.save();
    g.clip();
    const base = g.createLinearGradient(0, 0, cw * 0.4, ch);
    base.addColorStop(0, '#16378a');
    base.addColorStop(0.55, '#0e2563');
    base.addColorStop(1, '#0a1a4a');
    g.fillStyle = base;
    g.fillRect(0, 0, cw, ch);
    const light = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(cw, ch) * 0.6);
    light.addColorStop(0, 'rgba(125, 211, 252, 0.16)');
    light.addColorStop(1, 'rgba(125, 211, 252, 0)');
    g.fillStyle = light;
    g.fillRect(0, 0, cw, ch);
    // A quiet lattice of stars and diamonds.
    const s = cw / 2.4;
    g.strokeStyle = 'rgba(251, 191, 36, 0.22)';
    g.lineWidth = 1;
    for (let j = -3; j <= 3; j++) {
      for (let i = -3; i <= 3; i++) {
        const x = cx + i * s;
        const y = cy + j * s;
        star8Path(g, x, y, s * 0.3);
        g.stroke();
        squarePath(g, x + s / 2, y + s / 2, s * 0.14, 0);
        g.stroke();
      }
    }
    const gloss = g.createLinearGradient(0, 0, 0, ch * 0.45);
    gloss.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
    gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = gloss;
    g.fillRect(0, 0, cw, ch * 0.45);
    g.restore();
    // Double gold border.
    g.strokeStyle = 'rgba(251, 191, 36, 0.85)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.roundRect(7, 7, cw - 14, ch - 14, r * 0.6);
    g.stroke();
    g.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    g.lineWidth = 1;
    g.beginPath();
    g.roundRect(11, 11, cw - 22, ch - 22, r * 0.45);
    g.stroke();
    // The medallion: an eight-pointed star inside a circle.
    const mr = cw * 0.31;
    g.beginPath();
    g.arc(cx, cy, mr, 0, TAU);
    g.fillStyle = '#0a1a4a';
    g.fill();
    g.strokeStyle = 'rgba(251, 191, 36, 0.75)';
    g.lineWidth = 1.5;
    g.stroke();
    star8Path(g, cx, cy, mr * 0.86);
    const deep = g.createRadialGradient(cx, cy, 0, cx, cy, mr * 0.86);
    deep.addColorStop(0, '#2a52b0');
    deep.addColorStop(1, '#173a8a');
    g.fillStyle = deep;
    g.fill();
    g.strokeStyle = 'rgba(251, 191, 36, 0.95)';
    g.lineWidth = 1.6;
    g.lineJoin = 'round';
    squarePath(g, cx, cy, mr * 0.86, -Math.PI / 2);
    g.stroke();
    squarePath(g, cx, cy, mr * 0.86, -Math.PI / 4);
    g.stroke();
    const gold = g.createRadialGradient(cx, cy - mr * 0.1, 0, cx, cy, mr * 0.4);
    gold.addColorStop(0, '#fef3c7');
    gold.addColorStop(1, '#f59e0b');
    star8Path(g, cx, cy, mr * 0.4, Math.PI / 8, 0.52);
    g.fillStyle = gold;
    g.fill();
    g.beginPath();
    g.arc(cx, cy, mr * 0.08, 0, TAU);
    g.fillStyle = '#0a1a4a';
    g.fill();
    // Small stars in the corners.
    g.fillStyle = 'rgba(251, 191, 36, 0.8)';
    for (const [x, y] of [
      [18, 18],
      [cw - 18, 18],
      [18, ch - 18],
      [cw - 18, ch - 18],
    ]) {
      star8Path(g, x, y, 5, 0, 0.5);
      g.fill();
    }
    return c;
  }

  function cardFace(cw, ch, m, matched, S) {
    const [c, g] = makeCanvas(cw, ch, S);
    const r = Math.min(cw, ch) * 0.1;
    g.beginPath();
    g.roundRect(0, 0, cw, ch, r);
    g.save();
    g.clip();
    const base = g.createLinearGradient(0, 0, 0, ch);
    base.addColorStop(0, '#172152');
    base.addColorStop(1, '#0c1438');
    g.fillStyle = base;
    g.fillRect(0, 0, cw, ch);
    const halo = g.createRadialGradient(cw / 2, ch / 2, 0, cw / 2, ch / 2, cw * 0.62);
    halo.addColorStop(0, `rgba(${m.rgb}, ${matched ? 0.3 : 0.18})`);
    halo.addColorStop(1, `rgba(${m.rgb}, 0)`);
    g.fillStyle = halo;
    g.fillRect(0, 0, cw, ch);
    g.restore();
    g.strokeStyle = `rgba(${m.rgb}, ${matched ? 0.95 : 0.4})`;
    g.lineWidth = matched ? 2.5 : 1.5;
    g.beginPath();
    g.roundRect(1.5, 1.5, cw - 3, ch - 3, r - 1);
    g.stroke();
    g.fillStyle = `rgba(${m.rgb}, 0.45)`;
    for (const [x, y] of [
      [14, 14],
      [cw - 14, 14],
      [14, ch - 14],
      [cw - 14, ch - 14],
    ]) {
      g.beginPath();
      g.arc(x, y, 2.2, 0, TAU);
      g.fill();
    }
    // The motif is drawn on its own canvas first, so its cut-outs stay inside it.
    const u = Math.min(cw, ch) * 0.84;
    const [mc, mg] = makeCanvas(u, u, S);
    mg.translate(u / 2, u / 2);
    m.draw(mg, u, m);
    g.drawImage(mc, (cw - u) / 2, (ch - u) / 2, u, u);
    return c;
  }

  function cardShade(cw, ch, S) {
    const [c, g] = makeCanvas(cw, ch, S);
    g.beginPath();
    g.roundRect(0, 0, cw, ch, Math.min(cw, ch) * 0.1);
    g.fillStyle = '#02040c';
    g.fill();
    return c;
  }

  const SHADOW_PAD = 26;
  /** A soft shadow, blurred once here and then only copied. */
  function cardShadow(cw, ch, S) {
    const [c, g] = makeCanvas(cw + SHADOW_PAD * 2, ch + SHADOW_PAD * 2, S);
    g.shadowColor = 'rgba(0, 0, 0, 0.6)';
    g.shadowBlur = 16 * S;
    g.shadowOffsetX = 4000 * S;
    g.fillStyle = '#000';
    g.beginPath();
    g.roundRect(SHADOW_PAD - 4000, SHADOW_PAD, cw, ch, Math.min(cw, ch) * 0.1);
    g.fill();
    return c;
  }

  function sparkSprite(rgb, S) {
    const R = 10;
    const [c, g] = makeCanvas(R * 2, R * 2, S);
    const grad = g.createRadialGradient(R, R, 0, R, R, R);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.2, `rgba(${rgb}, 0.95)`);
    grad.addColorStop(0.5, `rgba(${rgb}, 0.28)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, R * 2, R * 2);
    return c;
  }

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'pairs',
    mount(el, ctx) {
      const { sound, palette: P, kit, store } = ctx;
      let disposed = false;
      let raf = 0;
      let lastNow = 0;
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
      let panelX = 0; // side panels' middles; 0 means the counters sit on top
      let bg = null;
      let back = null;
      let faces = [];
      let facesLit = [];
      let shade = null;
      let shadow = null;
      let glows = [];
      let sparks = [];

      // ---- state ----
      const cards = [];
      for (let i = 0; i < COLS * ROWS; i++) {
        cards.push({ i, motif: 0, x: 0, y: 0, up: false, matched: false, from: 0, to: 0, flipT0: -1e9, dealT0: 0, glowT0: -1, unglowT0: -1, popT0: -1, popped: true, matchT0: -1e9 });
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
      const downs = new Map(); // pointerId -> card index, or 'again'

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
          addParticle(card.x + ox, card.y + oy, Math.cos(a) * v, Math.sin(a) * v - 30, 0.8 + Math.random() * 0.8, 6 + Math.random() * 8, n % 4 === 0 ? 6 : card.motif);
        }
      };

      const shuffle = () => {
        const deck = [];
        for (let m = 0; m < PAIRS; m++) deck.push(m, m);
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
        const margin = 22;
        const roomy = w - 2 * side > 420;
        const top = roomy ? margin : 84;
        const sideW = roomy ? side : 16;
        ch = Math.floor(Math.min((h - top - margin - (ROWS - 1) * gap) / ROWS, ((w - 2 * sideW - (COLS - 1) * gap) / COLS) / ASPECT));
        cw = Math.floor(ch * ASPECT);
        const gridW = COLS * cw + (COLS - 1) * gap;
        const gridH = ROWS * ch + (ROWS - 1) * gap;
        const gx = (w - gridW) / 2;
        const gy = top + (h - top - margin - gridH) / 2;
        cards.forEach((c, i) => {
          c.x = gx + (i % COLS) * (cw + gap) + cw / 2;
          c.y = gy + Math.floor(i / COLS) * (ch + gap) + ch / 2;
        });
        panelX = roomy ? gx / 2 : 0;
      };

      const paintBackground = () => {
        const S = Math.min(2, dpr);
        const [c, g] = makeCanvas(w, h, S);
        g.drawImage(kit.paintSky(w * S, h * S, { stars: 110, seed: 3 }), 0, 0, w, h);
        // Labels of the side counters.
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const label = (x, y, str) => {
          g.font = `500 22px ${P.font}`;
          g.fillStyle = P.dim;
          g.fillText(str, x, y);
        };
        const ornament = (x, y) => {
          star8Path(g, x, y, 10, 0, 0.55);
          g.strokeStyle = 'rgba(251, 191, 36, 0.7)';
          g.lineWidth = 1.3;
          g.stroke();
          g.beginPath();
          g.arc(x, y, 2.2, 0, TAU);
          g.fillStyle = 'rgba(251, 191, 36, 0.8)';
          g.fill();
          g.strokeStyle = 'rgba(251, 191, 36, 0.25)';
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(x - 46, y);
          g.lineTo(x - 16, y);
          g.moveTo(x + 16, y);
          g.lineTo(x + 46, y);
          g.stroke();
        };
        if (panelX) {
          ornament(panelX, h / 2 - 72);
          label(panelX, h / 2 - 36, 'Moves');
          ornament(w - panelX, h / 2 - 72);
          label(w - panelX, h / 2 - 36, 'Best');
        }
        bg = c;
      };

      const buildCards = () => {
        const S = Math.min(2, dpr);
        back = cardBack(cw, ch, S);
        faces = MOTIFS.map((m) => cardFace(cw, ch, m, false, S));
        facesLit = MOTIFS.map((m) => cardFace(cw, ch, m, true, S));
        shade = cardShade(cw, ch, S);
        shadow = cardShadow(cw, ch, S);
        glows = MOTIFS.map((m) => kit.glow(Math.max(cw, ch) * 0.78, m.rgb, 0.85));
        sparks = MOTIFS.map((m) => sparkSprite(m.rgb, S));
        sparks.push(sparkSprite('240, 249, 255', S));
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
          c.glowT0 = -1;
          c.unglowT0 = -1;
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
        locked = true;
        wake();
        later(FLIP_MS + 90, () => {
          if (a.motif === b.motif) {
            const now = performance.now();
            for (const c of [a, b]) {
              c.matched = true;
              c.glowT0 = now;
              c.matchT0 = now;
              sparkle(c, 10, 90);
            }
            matchSound((a.x + b.x) / 2);
            found++;
            locked = false;
            wake();
            if (found === PAIRS) later(450, win);
          } else {
            missSound();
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
          store.set('best', best);
        }
        cards.forEach((c) => {
          c.popT0 = wonAt + ((c.i % COLS) + Math.floor(c.i / COLS)) * 80;
          c.popped = false;
        });
        sound.ui.win();
        sound.noise({ dur: 1.4, vol: 0.03, type: 'highpass', freq: 7000, sweep: 12000, attack: 0.05, echo: 0.2 });
        overlayT0 = wonAt + 1000;
        overlayOutT0 = -1;
        later(1000, () => {
          ctx.setBusy(false);
          wake();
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
          c.unglowT0 = now + delay;
          c.glowT0 = -1;
          if (c.up) flip(c, false, delay);
        });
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

      const glowLevel = (card, now) => {
        if (card.matched && card.glowT0 >= 0) {
          const t = now - card.glowT0;
          if (t < 0) return [0, true];
          if (t < 220) return [t / 220, true];
          if (t < 1300) return [1 - 0.55 * ((t - 220) / 1080), true];
          return [0.45, false];
        }
        if (card.unglowT0 >= 0) {
          const t = now - card.unglowT0;
          if (t < 0) return [0.45, true];
          if (t < 300) return [0.45 * (1 - t / 300), true];
        }
        return [0, false];
      };

      const drawCounters = () => {
        const best_ = best > 0 ? String(best) : '–';
        if (panelX) {
          text(String(moves), panelX, h / 2 + 14, 52, P.ink);
          text(best_, w - panelX, h / 2 + 14, 52, best > 0 ? P.gold : P.dim);
        } else {
          text(`Moves ${moves}`, w / 2 - 20, 40, 24, P.ink, 600, 'right');
          text(`Best ${best_}`, w / 2 + 20, 40, 24, P.gold, 600, 'left');
        }
      };

      const drawPanel = (now) => {
        const c = fit.ctx;
        let a = 0;
        if (overlayOutT0 >= 0) a = 1 - clamp01((now - overlayOutT0) / 260);
        else if (overlayT0 >= 0) a = clamp01((now - overlayT0) / 420);
        if (a <= 0) return false;
        const e = easeOut(a);
        c.globalAlpha = 0.62 * e;
        c.fillStyle = '#050816';
        c.fillRect(0, 0, w, h);
        c.globalAlpha = e;
        const pw = 440;
        const ph = 340;
        const px = w / 2 - pw / 2;
        const py = h / 2 - ph / 2 + (1 - e) * 16;
        const panel = c.createLinearGradient(0, py, 0, py + ph);
        panel.addColorStop(0, '#13245a');
        panel.addColorStop(1, '#0c1840');
        c.beginPath();
        c.roundRect(px, py, pw, ph, 26);
        c.fillStyle = panel;
        c.fill();
        c.strokeStyle = 'rgba(251, 191, 36, 0.5)';
        c.lineWidth = 1.5;
        c.stroke();
        // A star medallion on the top edge.
        c.beginPath();
        c.arc(w / 2, py, 20, 0, TAU);
        c.fillStyle = '#0e1a42';
        c.fill();
        c.stroke();
        star8Path(c, w / 2, py, 12, 0, 0.5);
        c.fillStyle = P.gold;
        c.fill();
        text('All pairs found', w / 2, py + 58, 30, P.white, 700);
        text(String(moves), w / 2, py + 128, 76, P.white, 700);
        text(moves === 1 ? 'move' : 'moves', w / 2, py + 178, 22, P.dim, 500);
        if (newBest) {
          text('New best', w / 2, py + 218, 28, P.gold, 700);
        } else {
          text(`Best ${best}`, w / 2, py + 218, 24, P.dim, 500);
        }
        const bx = w / 2;
        const by = py + 282;
        const s = pressedAgain ? 0.95 : 1;
        const bw = 250 * s;
        const bh = 70 * s;
        const fill = c.createLinearGradient(0, by - bh / 2, 0, by + bh / 2);
        fill.addColorStop(0, '#fde68a');
        fill.addColorStop(1, '#f2a516');
        c.beginPath();
        c.roundRect(bx - bw / 2, by - bh / 2, bw, bh, bh / 2);
        c.fillStyle = fill;
        c.fill();
        text('Play again', bx, by + 1, Math.round(26 * s), '#0b1430', 700);
        c.globalAlpha = 1;
        return a < 1;
      };
      const againButton = () => ({ x: w / 2, y: h / 2 - 170 + 282, w: 250, h: 70 });

      const render = (now, dt) => {
        const c = fit.ctx;
        let moving = false;
        c.drawImage(bg, 0, 0, w, h);
        drawCounters();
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
          const pm = (now - card.matchT0) / 320;
          if (pm < 1) {
            moving = true;
            if (pm > 0) sc *= 1 + 0.06 * Math.sin(Math.PI * pm);
          }
          if (card.popT0 >= 0) {
            const pp = (now - card.popT0) / POP_MS;
            if (pp < 1) {
              moving = true;
              if (pp > 0) {
                sc *= 1 + 0.08 * Math.sin(Math.PI * pp);
                if (!card.popped) {
                  card.popped = true;
                  sparkle(card, 16, 170);
                }
              }
            }
          }
          if (pressedCard === card.i) sc *= 0.965;
          const [gl, glowing] = glowLevel(card, now);
          if (glowing) moving = true;
          const x = card.x;
          const y = card.y + dy - lift;
          if (gl > 0.01 && side === 1) {
            const G = Math.max(cw, ch) * 0.78 * sc;
            c.globalCompositeOperation = 'lighter';
            c.globalAlpha = gl * alpha;
            c.drawImage(glows[card.motif], x - G, y - G, G * 2, G * 2);
            c.globalCompositeOperation = 'source-over';
          }
          // The shadow stays on the table while the card lifts off it.
          c.globalAlpha = alpha * (1 - lift / 30);
          c.setTransform(dpr * sx * sc, 0, 0, dpr * sc, dpr * x, dpr * (card.y + dy + 7));
          c.drawImage(shadow, -cw / 2 - SHADOW_PAD, -ch / 2 - SHADOW_PAD, cw + SHADOW_PAD * 2, ch + SHADOW_PAD * 2);
          c.globalAlpha = alpha;
          c.setTransform(dpr * sx * sc, 0, 0, dpr * sc * (1 + 0.04 * (1 - sx)), dpr * x, dpr * y);
          const pic = side === 1 ? (card.matched ? facesLit[card.motif] : faces[card.motif]) : back;
          c.drawImage(pic, -cw / 2, -ch / 2, cw, ch);
          if (sx < 0.999) {
            c.globalAlpha = alpha * (1 - sx) * 0.5;
            c.drawImage(shade, -cw / 2, -ch / 2, cw, ch);
          }
          c.setTransform(dpr, 0, 0, dpr, 0, 0);
          c.globalAlpha = 1;
        }
        if (pActive > 0) {
          moving = true;
          const drag = Math.exp(-2.4 * dt);
          let n = 0;
          c.globalCompositeOperation = 'lighter';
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
          c.globalCompositeOperation = 'source-over';
        }
        if (drawPanel(now)) moving = true;
        if (overlayT0 >= 0 && now < overlayT0) moving = true;
        return moving;
      };

      // ---- loop ----
      const frame = (now) => {
        raf = 0;
        if (disposed || !w) return;
        const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 1 / 60;
        lastNow = now;
        if (render(now, dt)) wake();
        else lastNow = 0;
      };

      function wake() {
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
        paintBackground();
        if (firstTime) {
          deal(120);
          sound.noise({ dur: 0.7, vol: 0.035, type: 'bandpass', freq: 500, sweep: 2400, q: 0.7, attack: 0.1, when: 0.1 });
        }
        lastNow = 0;
        if (!raf) frame(performance.now());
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
        ctx.setBusy(false);
        fit.dispose();
      };
    },
  });
})();

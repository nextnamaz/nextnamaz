/*
 * Four Lights: line up four discs on a carved walnut board that stands in an
 * arched window. Through the empty holes you see the old town outside: a
 * summer night, an evening with swallows, snow, Ramadan lights; each round
 * the window shows another. A lamp sways, the džezva steams on the shelf,
 * and a ginger cat on the sill watches every disc fall.
 * 1 player against a friendly computer, or 2 players on one screen.
 * Tap a column to drop a disc.
 */
(() => {
  'use strict';

  const COLS = 7;
  const ROWS = 6;
  const GOLD = 1;
  const BLUE = 2;
  const DRAW = 3;
  const TAU = Math.PI * 2;
  const ORDER = [3, 2, 4, 1, 5, 0, 6];
  const DIRS = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  const at = (r, c) => r * COLS + c;

  // ------------------------------------------------------------ rules --

  /** Lowest free row of a column, or -1 when it is full. */
  function freeRow(b, c) {
    for (let r = ROWS - 1; r >= 0; r--) if (!b[at(r, c)]) return r;
    return -1;
  }

  function run(b, r, c, dr, dc, p) {
    let n = 0;
    r += dr;
    c += dc;
    while (r >= 0 && r < ROWS && c >= 0 && c < COLS && b[at(r, c)] === p) {
      n++;
      r += dr;
      c += dc;
    }
    return n;
  }

  /** Would a disc of p at (r, c) make four? */
  function makesFour(b, r, c, p) {
    for (const [dr, dc] of DIRS) if (1 + run(b, r, c, dr, dc, p) + run(b, r, c, -dr, -dc, p) >= 4) return true;
    return false;
  }

  /** Each line of four or more through (r, c), its cells in order along the line. */
  function winningLines(b, r, c) {
    const p = b[at(r, c)];
    const lines = [];
    if (!p) return lines;
    for (const [dr, dc] of DIRS) {
      let r0 = r;
      let c0 = c;
      while (r0 - dr >= 0 && r0 - dr < ROWS && c0 - dc >= 0 && c0 - dc < COLS && b[at(r0 - dr, c0 - dc)] === p) {
        r0 -= dr;
        c0 -= dc;
      }
      const line = [];
      while (r0 >= 0 && r0 < ROWS && c0 >= 0 && c0 < COLS && b[at(r0, c0)] === p) {
        line.push(at(r0, c0));
        r0 += dr;
        c0 += dc;
      }
      if (line.length >= 4) lines.push(line);
    }
    return lines;
  }

  const WINDOWS = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      for (const [dr, dc] of DIRS) {
        const er = r + dr * 3;
        const ec = c + dc * 3;
        if (er < 0 || er >= ROWS || ec < 0 || ec >= COLS) continue;
        WINDOWS.push([at(r, c), at(r + dr, c + dc), at(r + dr * 2, c + dc * 2), at(er, ec)]);
      }
    }
  }

  /** How good the board looks for p: open lines of two and three, the centre. */
  function evaluate(b, p) {
    const o = 3 - p;
    let s = 0;
    for (let r = 0; r < ROWS; r++) {
      const v = b[at(r, 3)];
      if (v === p) s += 3;
      else if (v === o) s -= 3;
    }
    for (const w of WINDOWS) {
      let mine = 0;
      let theirs = 0;
      for (const i of w) {
        const v = b[i];
        if (v === p) mine++;
        else if (v === o) theirs++;
      }
      if (mine && theirs) continue;
      if (mine === 3) s += 6;
      else if (mine === 2) s += 2;
      else if (theirs === 3) s -= 7;
      else if (theirs === 2) s -= 2;
    }
    return s;
  }

  function negamax(b, depth, p, alpha, beta) {
    if (depth === 0) return evaluate(b, p);
    let best = -Infinity;
    for (const c of ORDER) {
      const r = freeRow(b, c);
      if (r < 0) continue;
      if (makesFour(b, r, c, p)) return 1000 + depth;
      b[at(r, c)] = p;
      const s = -negamax(b, depth - 1, 3 - p, -beta, -alpha);
      b[at(r, c)] = 0;
      if (s > best) best = s;
      if (s > alpha) alpha = s;
      if (alpha >= beta) break;
    }
    return best === -Infinity ? 0 : best;
  }

  /**
   * The computer's column. Always takes a win and always blocks one; otherwise
   * looks three moves ahead, and now and then picks a slightly weaker (but
   * never losing) move, so children can beat it.
   */
  function chooseMove(b, p, random = Math.random) {
    const o = 3 - p;
    const valid = ORDER.filter((c) => freeRow(b, c) >= 0);
    for (const c of valid) if (makesFour(b, freeRow(b, c), c, p)) return c;
    for (const c of valid) if (makesFour(b, freeRow(b, c), c, o)) return c;
    const scored = valid.map((c) => {
      const r = freeRow(b, c);
      b[at(r, c)] = p;
      const s = -negamax(b, 2, o, -Infinity, Infinity);
      b[at(r, c)] = 0;
      return { c, s: s + random() * 4 };
    });
    scored.sort((x, y) => y.s - x.s);
    const safe = scored.filter((m) => m.s > -500);
    const pool = safe.length ? safe : scored;
    if (pool.length > 1 && random() < 0.4) return pool[1 + Math.floor(random() * Math.min(2, pool.length - 1))].c;
    return pool[0].c;
  }

  // -------------------------------------------------------------- art --

  /** Flat discs: a rim, a face, a lit crescent, a pressed ring and a motif. */
  const DISC = {
    [GOLD]: { rim: '#a8661a', base: '#f5b840', light: '#ffd77e', ring: '#d38d2a', motif: '#fff3d6', lit: '#ffeab0' },
    [BLUE]: { rim: '#1f62a3', base: '#4fa6ea', light: '#9fd3fa', ring: '#3586cc', motif: '#f0faff', lit: '#cdeaff' },
  };
  const INK = { [GOLD]: '#ffd36e', [BLUE]: '#8fd0ff' };
  const WOOD = { base: '#6b4226', light: '#8a5a35', dark: '#4a2c18', grain: '#5c381f', deep: '#3a2416' };
  const COPPER = '#c27a3a';
  const COPPER_LIGHT = '#e5a95b';
  const COPPER_DARK = '#7a4a22';
  const CREAM = '#f3e9d8';
  const DIM = '#bba9b6';

  /** What the window shows, one per round. */
  const VIEWS = [
    {
      // A clear summer night, a young crescent.
      sky: ['#0a1130', '#0d1637', '#111c41', '#15234b', '#1a2b57', '#213565', '#283d6e'], star: '#e8eeff', stars: 1,
      moon: { lit: 0.22, color: '#f7f0d3', shade: '#e3d7ad' },
      hillFar: '#1b2a57', hill: '#16224b', house: '#34416e', houseShade: '#2a3660', roof: '#141a3a', win: '#ffc65c', winDark: '#1a2246',
      plaster: '#46537f', plasterShade: '#38446e', lead: '#5a6690', leadShade: '#47517a', tree: '#0e1a33', night: true,
    },
    {
      // Evening (akšam): a rose sky, a half moon, swallows going home.
      sky: ['#2c2a62', '#3d3272', '#57397c', '#7a4585', '#a05683', '#c96c7f', '#e58f7c'], star: '#fff0f4', stars: 0.2,
      moon: { lit: 0.5, color: '#fbefdc', shade: '#ead3bd' },
      hillFar: '#7a4a82', hill: '#633d72', house: '#b78a98', houseShade: '#9a7088', roof: '#5a2f4c', win: '#ffd27a', winDark: '#5d4466',
      plaster: '#cfa29c', plasterShade: '#ad8189', lead: '#8e7fa2', leadShade: '#72668a', tree: '#3a2a4c', life: 'swallows', bird: '#2e2046',
    },
    {
      // Snow on the roofs and on the dome, still falling.
      sky: ['#0d1730', '#111d39', '#152443', '#1a2b4e', '#20335a', '#273c66', '#2f4570'], star: '#eef4ff', stars: 0.9,
      moon: { lit: 0.78, color: '#f2f4f8', shade: '#d5dae6' },
      hillFar: '#6d7ea6', hill: '#5b6b94', house: '#3e4b76', houseShade: '#333f68', roof: '#232a4a', win: '#ffc76a', winDark: '#1e2950',
      plaster: '#4c5a86', plasterShade: '#3d4975', lead: '#dfe7f4', leadShade: '#b9c6dc', tree: '#122038', snow: '#dfe7f4', snowShade: '#b9c6dc',
      life: 'snow', night: true,
    },
    {
      // Ramadan: a full moon and lights strung between the minarets.
      sky: ['#120c2e', '#181238', '#1f1742', '#271d4d', '#302458', '#3a2b62', '#45336b'], star: '#f3eaff', stars: 1,
      moon: { lit: 1, color: '#fbf3da', shade: '#e9dcb4' },
      hillFar: '#2a2456', hill: '#231d4a', house: '#463d78', houseShade: '#3a3268', roof: '#1e1840', win: '#ffcf6a', winDark: '#231d48',
      plaster: '#544a84', plasterShade: '#453c72', lead: '#6a6098', leadShade: '#564d82', tree: '#16142f', life: 'garland', night: true,
    },
  ];

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
  const mod = (a, n) => ((a % n) + n) % n;

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeCanvas(w, h, S) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * S));
    c.height = Math.max(1, Math.ceil(h * S));
    const g = c.getContext('2d');
    g.scale(S, S);
    return [c, g];
  }

  function rr(x, left, top, w, h, r) {
    x.beginPath();
    x.roundRect(left, top, w, h, r);
  }

  function circle(g, cx, cy, r) {
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
  }

  function star8(g, cx, cy, R) {
    const r = (R * Math.cos(Math.PI / 4)) / Math.cos(Math.PI / 8);
    g.beginPath();
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8 - Math.PI / 2;
      const rad = k % 2 ? r : R;
      g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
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

  function diamond(g, cx, cy, rx, ry) {
    g.beginPath();
    g.moveTo(cx, cy - ry);
    g.lineTo(cx + rx, cy);
    g.lineTo(cx, cy + ry);
    g.lineTo(cx - rx, cy);
    g.closePath();
  }

  function kilimBand(g, y, hgt, x0, x1, ca, cb) {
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

  /** A pointed arch: straight sides up to the springline, two curves to the apex. */
  function archPath(g, L, R, spring, apex, bottom) {
    const cx = (L + R) / 2;
    const k = apex + (spring - apex) * 0.3;
    g.beginPath();
    g.moveTo(L, bottom);
    g.lineTo(L, spring);
    g.quadraticCurveTo(L, k, cx, apex);
    g.quadraticCurveTo(R, k, R, spring);
    g.lineTo(R, bottom);
    g.closePath();
  }

  function paintDisc(p, r, lit, S) {
    const C = DISC[p];
    const m = 2;
    const [c, x] = makeCanvas(r * 2 + m * 2, r * 2 + m * 2, S);
    const cx = r + m;
    const cy = r + m;
    x.fillStyle = C.rim;
    circle(x, cx, cy, r);
    x.fill();
    x.fillStyle = lit ? C.light : C.base;
    circle(x, cx, cy - r * 0.03, r * 0.88);
    x.fill();
    x.fillStyle = lit ? C.lit : C.light;
    x.beginPath();
    x.arc(cx, cy - r * 0.03, r * 0.88, Math.PI * 0.85, Math.PI * 1.65);
    x.arc(cx + r * 0.12, cy + r * 0.1, r * 0.8, Math.PI * 1.6, Math.PI * 0.9, true);
    x.closePath();
    x.fill();
    x.strokeStyle = C.ring;
    x.lineWidth = Math.max(1.5, r * 0.06);
    circle(x, cx, cy, r * 0.64);
    x.stroke();
    x.fillStyle = lit ? '#ffffff' : C.motif;
    if (p === GOLD) {
      star8(x, cx, cy, r * 0.42);
      x.fill();
      x.fillStyle = lit ? C.light : C.base;
      circle(x, cx, cy, r * 0.12);
      x.fill();
    } else {
      x.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6 - Math.PI / 2;
        const px = cx + Math.cos(a) * r * 0.27;
        const py = cy + Math.sin(a) * r * 0.27;
        x.moveTo(px + r * 0.14, py);
        x.arc(px, py, r * 0.14, 0, TAU);
      }
      x.fill();
      x.fillStyle = lit ? C.light : C.base;
      circle(x, cx, cy, r * 0.12);
      x.fill();
    }
    x.fillStyle = 'rgba(255, 255, 255, 0.75)';
    x.beginPath();
    x.ellipse(cx - r * 0.5, cy - r * 0.44, r * 0.14, r * 0.08, -0.8, 0, TAU);
    x.fill();
    return c;
  }

  /** The carved walnut board with see-through holes, a flat shadow below. */
  function paintBoard(cols, rows, size, padding, radius, S) {
    const m = 10;
    const w = cols * size + padding * 2;
    const h = rows * size + padding * 2;
    const [c, x] = makeCanvas(w + m * 2, h + m * 2, S);
    x.fillStyle = 'rgba(12, 4, 10, 0.45)';
    rr(x, m + 4, m + 7, w, h, radius);
    x.fill();
    x.fillStyle = WOOD.base;
    rr(x, m, m, w, h, radius);
    x.fill();
    x.save();
    rr(x, m, m, w, h, radius);
    x.clip();
    const b = Math.max(4, size * 0.07);
    x.strokeStyle = WOOD.grain;
    x.lineWidth = 1.2;
    const R = rng(31 + cols);
    for (let i = 0; i < Math.round(h / 16); i++) {
      const y = m + R() * h;
      x.beginPath();
      x.moveTo(m, y);
      x.bezierCurveTo(m + w * 0.3, y + (R() - 0.5) * 14, m + w * 0.7, y + (R() - 0.5) * 14, m + w, y + (R() - 0.5) * 8);
      x.stroke();
    }
    x.fillStyle = WOOD.light;
    x.fillRect(m, m, w, b);
    x.fillRect(m, m, b, h);
    x.fillStyle = WOOD.dark;
    x.fillRect(m, m + h - b, w, b);
    x.fillRect(m + w - b, m, b, h);
    x.restore();
    x.strokeStyle = WOOD.dark;
    x.lineWidth = 1.5;
    rr(x, m + b + 3, m + b + 3, w - b * 2 - 6, h - b * 2 - 6, Math.max(4, radius - b - 3));
    x.stroke();
    const hr = size * 0.4;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const hx = m + padding + k * size + size / 2;
        const hy = m + padding + r * size + size / 2;
        x.fillStyle = WOOD.light;
        circle(x, hx, hy, hr + 4.5);
        x.fill();
        x.fillStyle = WOOD.dark;
        circle(x, hx, hy + 0.5, hr + 2);
        x.fill();
      }
    }
    // Carved stars where four holes meet, each with a brass pin.
    for (let r = 1; r < rows; r++) {
      for (let k = 1; k < cols; k++) {
        const sx = m + padding + k * size;
        const sy = m + padding + r * size;
        star4(x, sx, sy, size * 0.11, size * 0.035);
        x.fillStyle = WOOD.dark;
        x.fill();
        x.fillStyle = '#d9a540';
        circle(x, sx, sy, 1.4);
        x.fill();
      }
    }
    x.globalCompositeOperation = 'destination-out';
    x.fillStyle = '#000';
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        circle(x, m + padding + k * size + size / 2, m + padding + r * size + size / 2, hr);
        x.fill();
      }
    }
    x.globalCompositeOperation = 'source-over';
    // The hole's own shadow at its top edge, over whatever sits in it.
    x.fillStyle = 'rgba(12, 4, 10, 0.42)';
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const hx = m + padding + k * size + size / 2;
        const hy = m + padding + r * size + size / 2;
        x.beginPath();
        x.arc(hx, hy, hr, Math.PI * 1.06, Math.PI * 1.94);
        x.arc(hx, hy + hr * 0.24, hr * 0.97, Math.PI * 1.86, Math.PI * 1.14, true);
        x.closePath();
        x.fill();
      }
    }
    return { c, m, w, h };
  }

  /** The view through the window: sky, moon, hills, houses, mosque, minarets. */
  function paintView(w, h, S, idx, geo) {
    const V = VIEWS[idx];
    const [c, g] = makeCanvas(w, h, S);
    const R = rng(5 + idx * 41);
    const G = rng(2024);
    const meta = { windows: [], twinkles: [], bulbs: null };
    const snow = V.snow;
    const { L, Rr, apex, by, bh, cols, rows } = geo;

    const skyB = Math.round(h * 0.85);
    const nb = V.sky.length;
    for (let i = 0; i < nb; i++) {
      const y0 = Math.round((skyB * i) / nb);
      const y1 = Math.round((skyB * (i + 1)) / nb);
      g.fillStyle = V.sky[i];
      g.fillRect(0, y0, w, y1 - y0 + 1);
    }
    g.fillRect(0, skyB, w, h - skyB);

    g.fillStyle = V.star;
    for (let i = 0; i < Math.round(170 * V.stars); i++) {
      const x = L + R() * (Rr - L);
      const y = apex + R() * h * 0.6;
      g.globalAlpha = (0.3 + R() * 0.6) * (1 - y / (h * 0.75));
      const s = R() < 0.85 ? 1.3 : 2.2;
      g.fillRect(Math.round(x), Math.round(y), s, s);
    }
    g.globalAlpha = 1;
    if (V.stars > 0.5) {
      for (let i = 0; i < 12; i++) {
        const top = i < 5;
        meta.twinkles.push({
          x: top ? L + 70 + R() * (Rr - L - 140) * 0.55 : cols[Math.floor(R() * cols.length)] + (R() - 0.5) * 22,
          y: top ? apex + 46 + R() * (by - apex - 56) : rows[Math.floor(R() * 3)] + (R() - 0.5) * 22,
          ph: R() * TAU,
          sp: 0.6 + R() * 1.1,
          s: 0.55 + R() * 0.5,
        });
      }
    }

    // The moon, up in the arch where it shows above the board.
    const mx = L + (Rr - L) * 0.74;
    const my = apex + 58;
    const mr = 23;
    const M = V.moon;
    g.save();
    g.translate(mx, my);
    g.rotate(-0.35);
    g.beginPath();
    if (M.lit >= 0.999) g.arc(0, 0, mr, 0, TAU);
    else {
      g.arc(0, 0, mr, -Math.PI / 2, Math.PI / 2);
      const k = 1 - 2 * M.lit;
      if (Math.abs(k) > 0.01) g.ellipse(0, 0, Math.abs(k) * mr, mr, 0, Math.PI / 2, -Math.PI / 2, k > 0);
      else g.lineTo(0, -mr);
    }
    g.fillStyle = M.color;
    g.fill();
    g.clip();
    g.fillStyle = M.shade;
    for (const [cx, cy, cr] of [[0.3, -0.35, 0.2], [0.45, 0.3, 0.14], [-0.2, 0.1, 0.24], [0.08, 0.55, 0.1]]) {
      circle(g, cx * mr, cy * mr, cr * mr);
      g.fill();
    }
    g.restore();

    // Far hills with small houses.
    const hillY = by + bh * 0.56;
    const farY = (x) => hillY - 16 * Math.sin((x / w) * 5 + 0.7) - 7 * Math.sin((x / w) * 13 + 1.9);
    g.fillStyle = V.hillFar;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, farY(x));
    g.lineTo(w, h);
    g.closePath();
    g.fill();

    const house = (x, base, wd, ht, near) => {
      g.fillStyle = near ? V.house : V.houseShade;
      g.fillRect(x, base - ht, wd, ht + 30);
      if (near) {
        g.fillStyle = V.houseShade;
        g.fillRect(x + wd * 0.76, base - ht, wd * 0.24, ht + 30);
      }
      const rh = wd * (0.42 + G() * 0.18);
      g.fillStyle = V.roof;
      g.beginPath();
      g.moveTo(x - wd * 0.16, base - ht + 1);
      g.lineTo(x + wd * 0.32, base - ht - rh);
      g.lineTo(x + wd * 0.68, base - ht - rh);
      g.lineTo(x + wd * 1.16, base - ht + 1);
      g.closePath();
      g.fill();
      if (snow) {
        g.fillStyle = V.snow;
        g.beginPath();
        g.moveTo(x - wd * 0.1, base - ht - 1);
        g.lineTo(x + wd * 0.32, base - ht - rh);
        g.lineTo(x + wd * 0.68, base - ht - rh);
        g.lineTo(x + wd * 1.1, base - ht - 1);
        g.lineTo(x + wd * 0.62, base - ht - rh * 0.5);
        g.lineTo(x + wd * 0.36, base - ht - rh * 0.56);
        g.closePath();
        g.fill();
      }
      const ws = Math.max(2, Math.round(wd * (near ? 0.16 : 0.2)));
      const xs = near ? [0.2, 0.56] : [0.38];
      for (const fx of xs) {
        const lit = G() < 0.5;
        const wx = Math.round(x + wd * fx);
        const wy = Math.round(base - ht * 0.66);
        g.fillStyle = lit ? V.win : V.winDark;
        g.fillRect(wx, wy, ws, ws + 2);
        if (near && G() < 0.5) meta.windows.push({ x: wx, y: wy, w: ws, h: ws + 2, base: lit, on: lit, t: 3 + R() * 12 });
      }
    };
    for (let i = 0; i < 24; i++) {
      const x = L + G() * (Rr - L);
      house(x, farY(x) + 14 + G() * 24, 9 + G() * 6, 6 + G() * 3, false);
    }

    // Minarets and the mosque between them.
    const minaret = (x, shaftTop, coneH, base) => {
      const mw = 7;
      g.fillStyle = V.plaster;
      g.fillRect(x - mw, shaftTop, mw * 2, base - shaftTop);
      g.fillStyle = V.plasterShade;
      g.fillRect(x + mw * 0.35, shaftTop, mw * 0.65, base - shaftTop);
      const bal = shaftTop + 36;
      g.fillStyle = V.leadShade;
      g.beginPath();
      g.moveTo(x - mw, bal + 10);
      g.lineTo(x - 15, bal);
      g.lineTo(x + 15, bal);
      g.lineTo(x + mw, bal + 10);
      g.closePath();
      g.fill();
      g.fillStyle = V.plaster;
      g.fillRect(x - 15, bal - 6, 30, 6);
      g.fillStyle = V.plasterShade;
      for (let k = -12; k < 12; k += 5) g.fillRect(x + k, bal - 4.5, 2, 3.5);
      if (snow) {
        g.fillStyle = V.snow;
        g.fillRect(x - 16, bal - 8, 32, 2.5);
      }
      g.fillStyle = V.win;
      g.fillRect(x - 1.5, bal + 30, 3, 8);
      g.fillRect(x - 1.5, bal - 22, 3, 8);
      g.fillStyle = V.lead;
      g.beginPath();
      g.moveTo(x - 8.5, shaftTop + 1);
      g.lineTo(x, shaftTop - coneH);
      g.lineTo(x + 8.5, shaftTop + 1);
      g.closePath();
      g.fill();
      g.fillStyle = V.leadShade;
      g.beginPath();
      g.moveTo(x, shaftTop - coneH);
      g.lineTo(x + 8.5, shaftTop + 1);
      g.lineTo(x + 1.5, shaftTop + 1);
      g.closePath();
      g.fill();
      g.fillStyle = '#e2b04a';
      g.fillRect(x - 0.8, shaftTop - coneH - 12, 1.6, 12);
      circle(g, x, shaftTop - coneH - 4, 2.2);
      g.fill();
      circle(g, x, shaftTop - coneH - 15, 3.2);
      g.fill();
      g.fillStyle = V.sky[1];
      circle(g, x + 1.3, shaftTop - coneH - 15.6, 2.6);
      g.fill();
      return { x, y: bal - 3 };
    };
    const minA = minaret(cols[1], by + 34, 50, h);
    const domeX = (cols[2] + cols[3]) / 2;
    const hallTop = by + bh * 0.66;
    const dr = 46;
    g.fillStyle = V.plaster;
    g.fillRect(domeX - 70, hallTop, 140, h - hallTop);
    g.fillStyle = V.plasterShade;
    g.fillRect(domeX + 40, hallTop, 30, h - hallTop);
    g.fillRect(domeX - dr * 0.86, hallTop - 13, dr * 1.72, 14);
    g.fillStyle = V.win;
    for (const dx of [-0.6, -0.3, 0, 0.3, 0.6]) g.fillRect(domeX + dx * dr - 2, hallTop - 10, 4, 8);
    g.fillStyle = V.lead;
    g.beginPath();
    g.ellipse(domeX, hallTop - 13, dr, dr * 0.9, 0, Math.PI, TAU);
    g.fill();
    g.fillStyle = V.leadShade;
    g.beginPath();
    g.ellipse(domeX, hallTop - 13, dr, dr * 0.9, 0, Math.PI * 1.62, TAU);
    g.lineTo(domeX, hallTop - 13);
    g.closePath();
    g.fill();
    g.fillStyle = '#e2b04a';
    g.fillRect(domeX - 1, hallTop - 13 - dr * 0.9 - 16, 2, 16);
    circle(g, domeX, hallTop - 13 - dr * 0.9 - 20, 3.6);
    g.fill();
    g.fillStyle = V.sky[2];
    circle(g, domeX + 1.5, hallTop - 13 - dr * 0.9 - 20.6, 3);
    g.fill();
    g.fillStyle = V.win;
    for (const dx of [-44, -14, 16, 46]) {
      g.beginPath();
      g.moveTo(domeX + dx - 4, hallTop + 34);
      g.lineTo(domeX + dx - 4, hallTop + 18);
      g.quadraticCurveTo(domeX + dx, hallTop + 10, domeX + dx + 4, hallTop + 18);
      g.lineTo(domeX + dx + 4, hallTop + 34);
      g.closePath();
      g.fill();
    }
    const minB = minaret(cols[5], by + 150, 40, h);

    // The near hill and its houses, with cypresses between them.
    const nearY = (x) => by + bh * 0.76 - 10 * Math.sin((x / w) * 3.3 + 2.2);
    g.fillStyle = V.hill;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, nearY(x));
    g.lineTo(w, h);
    g.closePath();
    g.fill();
    for (let x = L - 10; x < Rr; x += 30 + G() * 22) {
      if (Math.abs(x - domeX) < 80) continue;
      const wd = 18 + G() * 9;
      house(x, nearY(x + wd / 2) + 18 + G() * 18, wd, 13 + G() * 5, true);
    }
    g.fillStyle = V.tree;
    for (const tx of [cols[0] - 20, cols[4] + 6, cols[6] + 14]) {
      const base = h;
      const th = 120 + G() * 40;
      g.beginPath();
      g.moveTo(tx, base - th);
      g.quadraticCurveTo(tx + th * 0.12, base - th * 0.45, tx + th * 0.05, base);
      g.lineTo(tx - th * 0.05, base);
      g.quadraticCurveTo(tx - th * 0.12, base - th * 0.45, tx, base - th);
      g.fill();
    }

    if (V.life === 'garland') {
      const qx = (minA.x + minB.x) / 2;
      const qy = Math.max(minA.y, minB.y) + 60;
      g.strokeStyle = '#2a2244';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(minA.x, minA.y);
      g.quadraticCurveTo(qx, qy, minB.x, minB.y);
      g.stroke();
      const colsG = ['#ffd75e', '#ff8a7a', '#8fe0c8', '#ffd75e', '#b9a6ff'];
      meta.bulbs = [];
      for (let i = 1; i < 26; i++) {
        const t = i / 26;
        const bx = (1 - t) * (1 - t) * minA.x + 2 * (1 - t) * t * qx + t * t * minB.x;
        const by2 = (1 - t) * (1 - t) * minA.y + 2 * (1 - t) * t * qy + t * t * minB.y + 2.5;
        g.fillStyle = colsG[i % colsG.length];
        circle(g, bx, by2, 2.6);
        g.fill();
        meta.bulbs.push(bx, by2);
      }
    }
    return { c, meta };
  }

  /** The room: plum wall, carved window frame with the opening cut out, curtain, sill, shelf. */
  function paintRoom(w, h, S, geo) {
    const [c, g] = makeCanvas(w, h, S);
    const { L, Rr, apex, spring, sillY, px, pw, by, lampX, lampY } = geo;
    g.fillStyle = '#3b2a3a';
    g.fillRect(0, 0, w, h);
    // A painted border under the ceiling.
    kilimBand(g, 0, 9, 0, w, '#4a3446', '#5c4256');
    // A faint stencilled pattern on the plaster: small four-point stars.
    g.fillStyle = '#433042';
    for (let y = 40; y < h; y += 56) {
      for (let x = (y / 56) % 2 ? 28 : 0; x < w; x += 56) {
        star4(g, x, y, 7, 2.2);
        g.fill();
      }
    }
    // Window frame: a wide carved band and a lighter inner edge, studded.
    g.fillStyle = WOOD.deep;
    archPath(g, L - 18, Rr + 18, spring, apex - 16, h);
    g.fill();
    g.fillStyle = WOOD.base;
    archPath(g, L - 14, Rr + 14, spring, apex - 12, h);
    g.fill();
    g.fillStyle = WOOD.light;
    archPath(g, L - 5, Rr + 5, spring, apex - 4, h);
    g.fill();
    g.fillStyle = '#d9a540';
    const k = apex - 8 + (spring - apex) * 0.3;
    const mid = (L + Rr) / 2;
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const ax = (1 - t) * (1 - t) * (L - 9) + 2 * (1 - t) * t * (L - 9) + t * t * mid;
      const ay = (1 - t) * (1 - t) * spring + 2 * (1 - t) * t * k + t * t * (apex - 8);
      circle(g, ax, ay, 1.8);
      g.fill();
      circle(g, 2 * mid - ax, ay, 1.8);
      g.fill();
    }
    for (let y = spring + 30; y < h - 30; y += 34) {
      circle(g, L - 9, y, 1.8);
      g.fill();
      circle(g, Rr + 9, y, 1.8);
      g.fill();
    }
    g.globalCompositeOperation = 'destination-out';
    archPath(g, L, Rr, spring, apex, h);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    // The sill the board stands on.
    g.fillStyle = WOOD.dark;
    g.fillRect(L - 28, sillY, Rr - L + 56, h - sillY);
    g.fillStyle = WOOD.light;
    g.fillRect(L - 28, sillY, Rr - L + 56, 4);

    // A kilim-striped curtain, tied back.
    const cw = L + 16;
    const tieY = h * 0.58;
    g.save();
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(cw + 6, 0);
    g.bezierCurveTo(cw + 2, h * 0.3, cw * 0.55, h * 0.48, cw * 0.58, tieY);
    g.bezierCurveTo(cw * 0.7, h * 0.76, cw + 6, h * 0.92, cw + 10, h);
    g.lineTo(0, h);
    g.closePath();
    g.fillStyle = '#8e3328';
    g.fill();
    g.clip();
    for (let y = 26; y < h; y += 92) {
      kilimBand(g, y, 12, 0, cw + 12, '#e8d2a8', '#2a6f6a');
      g.fillStyle = '#2c2f5e';
      g.fillRect(0, y + 18, cw + 12, 5);
      g.fillStyle = '#d9a540';
      for (let x = 6; x < cw + 10; x += 14) {
        diamond(g, x, y + 36, 4, 5);
        g.fill();
      }
    }
    g.fillStyle = 'rgba(30, 6, 10, 0.22)';
    for (const fx of [8, 24, 40]) g.fillRect(fx, 0, 6, h);
    g.restore();
    // The tie-back: a gold cord around the curtain and a tassel.
    const tx0 = cw * 0.58;
    g.fillStyle = '#b8862e';
    rr(g, -4, tieY - 4, tx0 + 4, 8, 4);
    g.fill();
    g.fillStyle = '#e2b04a';
    rr(g, -4, tieY - 4, tx0 + 4, 4, 2);
    g.fill();
    g.fillStyle = '#b8862e';
    circle(g, tx0, tieY + 2, 5);
    g.fill();
    g.fillRect(tx0 - 1, tieY + 6, 2, 8);
    g.fillStyle = '#e2b04a';
    circle(g, tx0, tieY + 16, 4);
    g.fill();
    g.beginPath();
    g.moveTo(tx0 - 3.5, tieY + 18);
    g.lineTo(tx0 + 3.5, tieY + 18);
    g.lineTo(tx0 + 7, tieY + 38);
    g.lineTo(tx0 - 7, tieY + 38);
    g.closePath();
    g.fill();
    g.fillStyle = '#b8862e';
    for (let k = -5; k <= 5; k += 2.5) g.fillRect(tx0 + k - 0.6, tieY + 26, 1.2, 12);
    g.fillStyle = '#8e3328';
    g.fillRect(tx0 - 5, tieY + 22, 10, 2);

    // The shelf: a džezva, two fildžani on a tray, a vase with a tulip.
    const sx0 = px + 8;
    const sx1 = px + pw - 70;
    const sy = by - 16;
    g.fillStyle = WOOD.base;
    g.fillRect(sx0, sy, sx1 - sx0, 7);
    g.fillStyle = WOOD.light;
    g.fillRect(sx0, sy, sx1 - sx0, 2);
    g.fillStyle = WOOD.deep;
    g.fillRect(sx0, sy + 7, sx1 - sx0, 2);
    for (const bx of [sx0 + 18, sx1 - 18]) {
      g.beginPath();
      g.moveTo(bx - 5, sy + 8);
      g.lineTo(bx + 5, sy + 8);
      g.lineTo(bx, sy + 20);
      g.closePath();
      g.fill();
    }
    const jx = sx0 + 36;
    g.strokeStyle = COPPER_DARK;
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(jx + 8, sy - 22);
    g.lineTo(jx + 34, sy - 34);
    g.stroke();
    g.lineCap = 'butt';
    g.fillStyle = COPPER;
    g.beginPath();
    g.moveTo(jx - 13, sy);
    g.lineTo(jx + 13, sy);
    g.lineTo(jx + 8, sy - 24);
    g.lineTo(jx + 7, sy - 29);
    g.lineTo(jx + 9, sy - 33);
    g.lineTo(jx - 9, sy - 33);
    g.lineTo(jx - 7, sy - 29);
    g.lineTo(jx - 8, sy - 24);
    g.closePath();
    g.fill();
    g.fillStyle = COPPER_LIGHT;
    g.beginPath();
    g.moveTo(jx - 11, sy - 2);
    g.lineTo(jx - 6, sy - 2);
    g.lineTo(jx - 4, sy - 22);
    g.lineTo(jx - 7, sy - 22);
    g.closePath();
    g.fill();
    g.fillStyle = COPPER_DARK;
    g.fillRect(jx - 10, sy - 12, 20, 2.5);
    g.beginPath();
    g.moveTo(jx - 9, sy - 33);
    g.lineTo(jx - 16, sy - 36);
    g.lineTo(jx - 8, sy - 29);
    g.closePath();
    g.fill();
    const tx = sx0 + 74;
    g.fillStyle = COPPER;
    rr(g, tx, sy - 4, 66, 4, 2);
    g.fill();
    for (const cx of [tx + 16, tx + 46]) {
      g.fillStyle = '#f4ecdc';
      g.beginPath();
      g.moveTo(cx - 7, sy - 16);
      g.lineTo(cx + 7, sy - 16);
      g.lineTo(cx + 5, sy - 4);
      g.lineTo(cx - 5, sy - 4);
      g.closePath();
      g.fill();
      g.fillStyle = '#2c69bd';
      g.fillRect(cx - 6.5, sy - 13, 13, 3);
      g.fillStyle = '#e0533d';
      circle(g, cx, sy - 8, 1.4);
      g.fill();
    }
    const vx = sx1 - 30;
    g.strokeStyle = '#3f8a4a';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(vx, sy - 24);
    g.quadraticCurveTo(vx + 2, sy - 38, vx - 1, sy - 50);
    g.stroke();
    g.fillStyle = '#3f8a4a';
    g.beginPath();
    g.moveTo(vx, sy - 32);
    g.quadraticCurveTo(vx + 12, sy - 40, vx + 13, sy - 48);
    g.quadraticCurveTo(vx + 4, sy - 42, vx, sy - 32);
    g.fill();
    g.fillStyle = '#d9473a';
    g.beginPath();
    g.moveTo(vx - 1, sy - 64);
    g.quadraticCurveTo(vx + 6, sy - 58, vx + 5, sy - 50);
    g.lineTo(vx - 7, sy - 50);
    g.quadraticCurveTo(vx - 8, sy - 58, vx - 1, sy - 64);
    g.fill();
    g.fillStyle = '#b5352b';
    g.beginPath();
    g.moveTo(vx - 7, sy - 50);
    g.quadraticCurveTo(vx - 11, sy - 56, vx - 10, sy - 62);
    g.quadraticCurveTo(vx - 5, sy - 56, vx - 2, sy - 50);
    g.fill();
    g.fillStyle = '#2c69bd';
    g.beginPath();
    g.ellipse(vx, sy - 10, 9, 10, 0, 0, TAU);
    g.fill();
    g.fillRect(vx - 3.5, sy - 26, 7, 12);
    g.fillStyle = '#f4ecdc';
    g.fillRect(vx - 8.5, sy - 12, 17, 2.5);
    g.fillStyle = '#6fa4e0';
    g.fillRect(vx - 6, sy - 17, 3, 10);
    // A sećija along the wall: carved base, kilim seat, cushions against the wall.
    const s0 = Rr + 36;
    const seatY = h - 44;
    g.fillStyle = '#2c1a26';
    for (let k = 0; k < 3; k++) {
      const cx = s0 + 40 + k * 112;
      if (cx > w + 40) break;
      g.fillStyle = ['#2a6f6a', '#8e3328', '#2c4f8a'][k];
      rr(g, cx - 40, seatY - 52, 80, 58, 14);
      g.fill();
      g.fillStyle = ['#3f8a84', '#b04434', '#3d66a8'][k];
      rr(g, cx - 40, seatY - 52, 80, 12, 8);
      g.fill();
      g.fillStyle = '#e8d2a8';
      diamond(g, cx, seatY - 22, 15, 14);
      g.fill();
      g.fillStyle = ['#8e3328', '#2a6f6a', '#d9a540'][k];
      diamond(g, cx, seatY - 22, 8, 7.5);
      g.fill();
      g.fillStyle = '#d9a540';
      for (const dx of [-38, 38]) {
        circle(g, cx + dx, seatY - 48, 3);
        g.fill();
      }
    }
    g.fillStyle = '#8e3328';
    g.fillRect(s0, seatY, w - s0, 14);
    kilimBand(g, seatY + 3, 8, s0, w, '#8e3328', '#e8d2a8');
    g.fillStyle = '#6b2620';
    g.fillRect(s0, seatY + 12, w - s0, 3);
    g.fillStyle = WOOD.base;
    g.fillRect(s0, seatY + 15, w - s0, h - seatY - 15);
    g.fillStyle = WOOD.light;
    g.fillRect(s0, seatY + 15, w - s0, 2);
    g.fillStyle = WOOD.dark;
    for (let x = s0 + 22; x < w; x += 40) {
      diamond(g, x, seatY + 29, 8, 6);
      g.fill();
    }
    g.fillRect(s0, seatY + 15, 3, h - seatY - 15);
    // The ceiling rose the lamp hangs from.
    g.fillStyle = '#c8913f';
    g.beginPath();
    g.ellipse(lampX, 0, 14, 7, 0, 0, Math.PI);
    g.fill();
    return { c, steam: { x: jx - 14, y: sy - 37 } };
  }

  /** A brass lamp (fenjer) with coloured glass, anchored at its top. */
  function paintLamp(S) {
    const [c, g] = makeCanvas(44, 84, S);
    const BR = '#c8913f';
    const BD = '#8a5a25';
    const cx = 22;
    g.fillStyle = BD;
    circle(g, cx, 3, 3);
    g.fill();
    g.fillStyle = BR;
    g.beginPath();
    g.ellipse(cx, 18, 16, 12, 0, Math.PI, TAU);
    g.fill();
    g.fillStyle = BD;
    g.fillRect(cx - 17, 17, 34, 4);
    const panels = [
      [cx - 15, '#c94a36'],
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
    return c;
  }

  /** The menu's wooden plaque, with kilim bands top and bottom. */
  function plaqueSprite(W, H, S) {
    const [c, g] = makeCanvas(W, H, S);
    g.fillStyle = '#140a10';
    rr(g, 0, 8, W, H - 8, 28);
    g.fill();
    g.fillStyle = '#2c1a26';
    rr(g, 0, 0, W, H - 8, 28);
    g.fill();
    g.strokeStyle = '#d9a540';
    g.lineWidth = 2;
    rr(g, 10, 10, W - 20, H - 28, 20);
    g.stroke();
    g.save();
    g.beginPath();
    g.rect(28, 0, W - 56, H);
    g.clip();
    for (const y of [22, H - 44]) {
      kilimBand(g, y, 9, 28, W - 28, '#b8361f', '#f3e1bd');
      g.fillStyle = '#2a8a80';
      for (let x = 28 + 7; x < W - 28; x += 46.8) {
        diamond(g, x + 5, y + 4.5, 5, 4.5);
        g.fill();
      }
    }
    g.restore();
    return c;
  }

  /** A player card: plum panel; the active one has a coloured edge and a kilim strip. */
  function cardSprite(w, h, p, active, S) {
    const [c, g] = makeCanvas(w, h + 4, S);
    g.fillStyle = 'rgba(12, 4, 10, 0.45)';
    rr(g, 0, 4, w, h, 22);
    g.fill();
    g.fillStyle = active ? '#3c2538' : '#2a1b2a';
    rr(g, 0, 0, w, h, 22);
    g.fill();
    if (active) {
      g.save();
      rr(g, 0, 0, w, h, 22);
      g.clip();
      kilimBand(g, h - 9, 9, 0, w, p === GOLD ? '#b8361f' : '#1f5a8a', p === GOLD ? '#ffd36e' : '#bfe4ff');
      g.restore();
    }
    g.strokeStyle = active ? INK[p] : '#5a4250';
    g.lineWidth = active ? 2.5 : 1.5;
    rr(g, 1.25, 1.25, w - 2.5, h - 2.5, 21);
    g.stroke();
    return c;
  }

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'four',
    mount(el, ctx) {
      const { sound, palette: P, kit, store } = ctx;
      const FONT = P.font;
      const FADE_MS = 260;
      const PULSE_MS = 4200;
      const BUTTONS_AFTER_MS = 650;
      const THINKING = ['Razmišlja', 'Razmišlja.', 'Razmišlja..', 'Razmišlja...'];

      // ---- state
      let screen = 'menu'; // menu | play | over
      let mode = 1;
      const board = new Int8Array(COLS * ROWS);
      let turn = GOLD;
      let starter = GOLD;
      let moves = 0;
      let ghostCol = 3;
      let drop = null;
      let aiTimer = 0;
      let aiChosen = false;
      let winCells = [];
      let winLine = null;
      let outcome = 0;
      let overAt = 0;
      const tally = { [GOLD]: 0, [BLUE]: 0 };
      const saved = store.get('record', null);
      const record = {
        you: Number(saved && saved.you) || 0,
        computer: Number(saved && saved.computer) || 0,
      };
      let finger = null;
      let pressed = null;
      const buttons = [];
      let raf = 0;
      let last = 0;
      let lastDraw = 0;
      let fadeAt = -1e9;
      let disposed = false;
      let thinkAt = 0;

      // The window's view moves on each round.
      let viewIdx = mod(Number(store.get('view', 0)) || 0, VIEWS.length);
      let played = false;
      let V = VIEWS[viewIdx];

      // ---- juice
      let nudge = 0;
      const MAX_SPARKS = 80;
      const spX = new Float32Array(MAX_SPARKS);
      const spY = new Float32Array(MAX_SPARKS);
      const spVX = new Float32Array(MAX_SPARKS);
      const spVY = new Float32Array(MAX_SPARKS);
      const spL = new Float32Array(MAX_SPARKS);
      const spR = new Float32Array(MAX_SPARKS);
      const spC = new Uint8Array(MAX_SPARKS); // player, or 3 for cream
      let spNext = 0;
      let sparksAlive = 0;
      const MAX_CONF = 80;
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
      const CONF_COL = ['#ffd36e', '#e0533d', '#2fb3a3', '#f3e9d8', '#4fa6ea', '#8a68d6'];
      const SPARK_COL = ['', '#ffd36e', '#8fd0ff', '#fff3d6'];

      // ---- ambient
      let world = 0;
      const SNOW = 60;
      const snX = new Float32Array(SNOW);
      const snY = new Float32Array(SNOW);
      const snV = new Float32Array(SNOW);
      const snS = new Float32Array(SNOW);
      const snP = new Float32Array(SNOW);
      const flock = { on: false, t: 0, y: 0, dir: 1, next: 3 };
      const shoot = { on: false, t: 0, x: 0, y: 0, next: 5 };
      const STEAM = 5;
      const cat = { blinkIn: 3, blink: 0, earIn: 5, ear: 0, look: 0, up: 0 };

      // ---- layout and painted art
      let W = 0;
      let H = 0;
      let dpr = 1;
      let cell = 72;
      let pad = 14;
      let bx = 0;
      let by = 0;
      let bw = 0;
      let bh = 0;
      let holeR = 28;
      let ghostY = 0;
      let px = 0;
      let pw = 300;
      let cardH = 92;
      let geo = null;
      let view = null;
      let room = null;
      let front = null;
      let emblem = null;
      let lamp = null;
      let plaque = null;
      const PLAQUE_W = 740;
      const PLAQUE_H = 404;
      const disc = {};
      const lit = {};
      const small = {};
      const cards = {};
      let twinkle = null;
      let snap = null;

      const fit = kit.fitCanvas(el, (w, h) => {
        layout(w, h);
        request();
      });
      const canvas = fit.canvas;
      const g = fit.ctx;

      function layout(w, h) {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        cell = Math.max(40, Math.floor(Math.min((h - 96) / 7, (w - 420) / 7.4)));
        pad = Math.round(cell * 0.2);
        bw = COLS * cell + pad * 2;
        bh = ROWS * cell + pad * 2;
        pw = Math.max(240, Math.min(300, w - bw - 160));
        const gap = Math.round(cell * 0.55);
        bx = Math.max(76, Math.round((w - (bw + gap + pw)) / 2));
        by = h - Math.round(cell * 0.34) - bh;
        ghostY = by - Math.round(cell * 0.56);
        px = bx + bw + gap;
        cardH = Math.round(Math.min(92, bh * 0.2));
        holeR = cell * 0.4;

        const cols = [];
        for (let c = 0; c < COLS; c++) cols.push(colX(c));
        const rows = [];
        for (let r = 0; r < ROWS; r++) rows.push(rowY(r));
        geo = {
          L: bx - 32,
          Rr: bx + bw + 32,
          apex: Math.max(14, by - 102),
          spring: by + 20,
          sillY: by + bh + 2,
          px,
          pw,
          by,
          bh,
          cols,
          rows,
          lampX: Math.round((px + pw + w) / 2),
          lampY: by + 34,
        };
        paintScene();
        room = paintRoom(w, h, dpr, geo);
        front = paintBoard(COLS, ROWS, cell, pad, Math.round(cell * 0.36), dpr);
        for (const p of [GOLD, BLUE]) {
          disc[p] = paintDisc(p, holeR + 1.2, false, dpr);
          lit[p] = paintDisc(p, holeR + 1.2, true, dpr);
          small[p] = paintDisc(p, 22, false, dpr);
          cards[p] = cardSprite(pw, cardH, p, true, dpr);
        }
        cards[0] = cardSprite(pw, cardH, GOLD, false, dpr);
        lamp = paintLamp(dpr);
        plaque = plaqueSprite(PLAQUE_W, PLAQUE_H, dpr);
        twinkle = (() => {
          const [c, x] = makeCanvas(20, 20, dpr);
          star4(x, 10, 10, 10, 2.8);
          x.fillStyle = '#fff6d8';
          x.fill();
          circle(x, 10, 10, 2.2);
          x.fillStyle = '#ffffff';
          x.fill();
          return c;
        })();

        // The menu's emblem: four lit gold discs in a short carved bar.
        const es = 54;
        const ep = 10;
        const ef = paintBoard(4, 1, es, ep, 24, dpr);
        const ew = ef.w + ef.m * 2;
        const eh = ef.h + ef.m * 2;
        const [ec, ex] = makeCanvas(ew, eh, dpr);
        const er = es * 0.4 + 1.2;
        const ed = paintDisc(GOLD, er, true, dpr);
        for (let k = 0; k < 4; k++) {
          const cx = ef.m + ep + k * es + es / 2;
          const cy = ef.m + ep + es / 2;
          ex.drawImage(ed, cx - er - 2, cy - er - 2, er * 2 + 4, er * 2 + 4);
        }
        ex.drawImage(ef.c, 0, 0, ew, eh);
        emblem = { c: ec, w: ew, h: eh };

        snap = document.createElement('canvas');
        snap.width = canvas.width;
        snap.height = canvas.height;
      }

      function paintScene() {
        V = VIEWS[viewIdx];
        view = paintView(W, H, dpr, viewIdx, geo);
        for (let i = 0; i < SNOW; i++) {
          snX[i] = geo.L + Math.random() * (geo.Rr - geo.L);
          snY[i] = Math.random() * H;
          snV[i] = 20 + Math.random() * 34;
          snS[i] = Math.random() < 0.3 ? 3 : 2;
          snP[i] = Math.random() * TAU;
        }
        flock.on = false;
        flock.next = 2 + Math.random() * 3;
        shoot.on = false;
      }

      // ---- drawing

      function text(str, x, y, size, weight, color, align = 'center') {
        g.font = `${weight} ${size}px ${FONT}`;
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.fillStyle = color;
        g.fillText(str, x, y);
      }

      function shadowText(str, x, y, size, color) {
        text(str, x, y + Math.max(2, size * 0.05), size, 600, '#140a10');
        text(str, x, y, size, 600, color);
      }

      const colX = (c) => bx + pad + c * cell + cell / 2;
      const rowY = (r) => by + pad + r * cell + cell / 2;

      function drawSprite(s, x, y, sx = 1, sy = 1) {
        const size = s.width / dpr;
        g.drawImage(s, x - (size * sx) / 2, y - (size * sy) / 2, size * sx, size * sy);
      }

      function button(id, x, y, w, h, style, alpha = 1, label = '') {
        buttons.push({ id, x, y, w, h });
        const down = pressed === id;
        g.save();
        g.globalAlpha = alpha;
        if (down) {
          g.translate(x + w / 2, y + h / 2);
          g.scale(0.96, 0.96);
          g.translate(-(x + w / 2), -(y + h / 2));
        }
        if (style === 'primary') {
          g.fillStyle = '#8a4f1c';
          rr(g, x, y + 4, w, h, h / 2);
          g.fill();
          g.fillStyle = down ? '#ffcf63' : '#f2b23e';
          rr(g, x, y, w, h, h / 2);
          g.fill();
          g.fillStyle = '#ffd77e';
          rr(g, x + 16, y + 7, w - 32, 5, 2.5);
          g.fill();
        } else {
          g.fillStyle = 'rgba(12, 4, 10, 0.45)';
          rr(g, x, y + 4, w, h, Math.min(h / 2, 26));
          g.fill();
          g.fillStyle = down ? '#4a3046' : '#2a1b2a';
          rr(g, x, y, w, h, Math.min(h / 2, 26));
          g.fill();
          g.lineWidth = 1.5;
          g.strokeStyle = '#7a5a68';
          rr(g, x + 0.75, y + 0.75, w - 1.5, h - 1.5, Math.min(h / 2, 26) - 0.75);
          g.stroke();
        }
        if (label) {
          const dark = style === 'primary';
          text(label, x + w / 2, y + h / 2 + 1, dark ? 26 : 24, 600, dark ? '#2a1606' : CREAM);
        }
        g.restore();
        return down;
      }

      /** Twinkles, a shooting star, snow, swallows and lights out in the town. */
      function drawViewLife() {
        const m = view.meta;
        if (m.twinkles.length) {
          for (let i = 0; i < m.twinkles.length; i++) {
            const t = m.twinkles[i];
            const a = 0.5 + 0.5 * Math.sin(world * t.sp * 2 + t.ph);
            if (a < 0.2) continue;
            g.globalAlpha = a;
            const s = 14 * t.s * (0.7 + 0.3 * a);
            g.drawImage(twinkle, t.x - s / 2, t.y - s / 2, s, s);
          }
          g.globalAlpha = 1;
        }
        if (shoot.on) {
          const p = shoot.t / 0.7;
          const hx = shoot.x - 220 * p;
          const hy = shoot.y + 90 * p;
          g.strokeStyle = '#f4f1ff';
          g.lineWidth = 2;
          g.globalAlpha = 1 - p;
          g.beginPath();
          g.moveTo(hx, hy);
          g.lineTo(hx + 60, hy - 25);
          g.stroke();
          g.globalAlpha = 1;
        }
        for (let i = 0; i < m.windows.length; i++) {
          const wdw = m.windows[i];
          if (wdw.on === wdw.base) continue;
          g.fillStyle = wdw.on ? V.win : V.winDark;
          g.fillRect(wdw.x, wdw.y, wdw.w, wdw.h);
        }
        if (m.bulbs) {
          const step = Math.floor(world * 3);
          g.fillStyle = '#fffbe8';
          for (let i = 0; i < m.bulbs.length; i += 2) {
            if (((i >> 1) + step) % 4) continue;
            circle(g, m.bulbs[i], m.bulbs[i + 1], 1.8);
            g.fill();
          }
        }
        if (flock.on) {
          g.strokeStyle = V.bird;
          g.lineWidth = 2.2;
          g.lineJoin = 'round';
          const p = flock.t / 8;
          const span = geo.Rr - geo.L + 160;
          for (let i = 0; i < 5; i++) {
            const fx = flock.dir > 0 ? geo.L - 80 + span * p - i * 28 : geo.Rr + 80 - span * p + i * 28;
            const fy = flock.y + Math.sin(i * 2.1) * 12 + Math.sin(world * 2 + i) * 4;
            const flap = Math.sin(world * 14 + i * 1.7) * 5;
            g.beginPath();
            g.moveTo(fx - 9, fy - flap);
            g.quadraticCurveTo(fx - 4, fy - 3, fx, fy + 1);
            g.quadraticCurveTo(fx + 4, fy - 3, fx + 9, fy - flap);
            g.stroke();
          }
          g.lineJoin = 'miter';
        }
        if (V.life === 'snow') {
          g.fillStyle = V.snow;
          for (let i = 0; i < SNOW; i++) {
            g.globalAlpha = snS[i] > 2 ? 0.95 : 0.6;
            g.fillRect(snX[i], snY[i], snS[i], snS[i]);
          }
          g.globalAlpha = 1;
        }
      }

      /** The lamp swaying, steam off the džezva, the cat on the sill. */
      function drawRoomLife() {
        // Steam: soft flat puffs rising and fading.
        const st = room.steam;
        g.fillStyle = '#efe4ee';
        for (let i = 0; i < STEAM; i++) {
          const t = (world * 0.35 + i / STEAM) % 1;
          g.globalAlpha = 0.28 * (1 - t);
          circle(g, st.x + Math.sin(t * 6 + i) * 4 - t * 6, st.y - t * 46, 2.5 + t * 6);
          g.fill();
        }
        g.globalAlpha = 1;
        // The lamp on its chain.
        const ax = geo.lampX;
        const len = geo.lampY;
        const sw = Math.sin(world * 0.9) * 0.05;
        const lx = ax + Math.sin(sw) * len;
        const ly = Math.cos(sw) * len;
        g.strokeStyle = '#8a5a25';
        g.lineWidth = 2;
        g.setLineDash(CHAIN);
        g.beginPath();
        g.moveTo(ax, 4);
        g.lineTo(lx, ly);
        g.stroke();
        g.setLineDash(NO_DASH);
        const c = Math.cos(sw);
        const s = Math.sin(sw);
        g.setTransform(dpr * c, dpr * -s, dpr * s, dpr * c, lx * dpr, ly * dpr);
        g.drawImage(lamp, -22, 0, 44, 84);
        // The flame behind the amber glass flickers.
        g.globalAlpha = 0.35 + 0.25 * Math.sin(world * 11) * Math.sin(world * 7.3);
        g.fillStyle = '#fff6d0';
        g.beginPath();
        g.ellipse(0, 46, 3.6, 8, 0, 0, TAU);
        g.fill();
        g.globalAlpha = 1;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawCat();
      }
      const CHAIN = [4, 2];
      const NO_DASH = [];

      /** A ginger cat on the sill: watches the disc, blinks, smiles when you win. */
      function drawCat() {
        const s = 1.15;
        const x = Math.max(30, geo.L - 8);
        const y = geo.sillY + 1;
        const look = cat.look;
        const happy = screen === 'over' && (mode === 2 ? outcome !== DRAW : outcome === GOLD);
        const sw = Math.sin(world * 1.4);
        const fur = '#c9773a';
        const furDark = '#9a5423';
        const furLight = '#f2c58f';
        g.strokeStyle = fur;
        g.lineCap = 'round';
        g.lineWidth = 5 * s;
        g.beginPath();
        g.moveTo(x + 8 * s, y - 4 * s);
        g.bezierCurveTo(x + 24 * s, y - 2 * s, x + 22 * s + sw * 4 * s, y - 20 * s, x + 16 * s + sw * 8 * s, y - 28 * s);
        g.stroke();
        g.lineCap = 'butt';
        g.fillStyle = fur;
        g.beginPath();
        g.ellipse(x, y - 13 * s, 12 * s, 14 * s, 0, 0, TAU);
        g.fill();
        g.beginPath();
        g.ellipse(x + 6 * s, y - 7 * s, 8 * s, 8 * s, 0, 0, TAU);
        g.fill();
        g.fillStyle = furDark;
        for (const dy of [-20, -14, -8]) g.fillRect(x + 4 * s, y + dy * s, 7 * s, 2 * s);
        g.fillStyle = furLight;
        g.beginPath();
        g.ellipse(x - 2 * s + look * 1.5 * s, y - 14 * s, 5 * s, 9 * s, 0, 0, TAU);
        g.fill();
        g.beginPath();
        g.ellipse(x - 6 * s, y - 1.5 * s, 3.4 * s, 2.2 * s, 0, 0, TAU);
        g.ellipse(x + 1 * s, y - 1.5 * s, 3.4 * s, 2.2 * s, 0, 0, TAU);
        g.fill();
        const hx = x - 1 * s + look * 3 * s;
        const hy = y - 31 * s - cat.up * 1.5 * s;
        g.fillStyle = fur;
        circle(g, hx, hy, 9.5 * s);
        g.fill();
        const flick = cat.ear > 0 ? 2.5 * s : 0;
        g.beginPath();
        g.moveTo(hx - 9 * s, hy - 2 * s);
        g.lineTo(hx - 7 * s - flick, hy - 15 * s);
        g.lineTo(hx - 1.5 * s, hy - 8 * s);
        g.closePath();
        g.moveTo(hx + 9 * s, hy - 2 * s);
        g.lineTo(hx + 7 * s, hy - 15 * s);
        g.lineTo(hx + 1.5 * s, hy - 8 * s);
        g.closePath();
        g.fill();
        g.fillStyle = furDark;
        g.fillRect(hx - 1 * s, hy - 9 * s, 2 * s, 4 * s);
        g.fillStyle = '#e8949f';
        g.beginPath();
        g.moveTo(hx - 7 * s, hy - 5 * s);
        g.lineTo(hx - 6.5 * s - flick * 0.6, hy - 11 * s);
        g.lineTo(hx - 3.5 * s, hy - 7.5 * s);
        g.closePath();
        g.moveTo(hx + 7 * s, hy - 5 * s);
        g.lineTo(hx + 6.5 * s, hy - 11 * s);
        g.lineTo(hx + 3.5 * s, hy - 7.5 * s);
        g.closePath();
        g.fill();
        const ex = look * 1.6 * s;
        const ey = -cat.up * 1.2 * s;
        if (happy) {
          // Pleased: eyes closed in two little arcs.
          g.strokeStyle = '#3a1a0a';
          g.lineWidth = 1.6 * s;
          g.beginPath();
          g.arc(hx - 3.7 * s, hy + 0.5 * s, 2.4 * s, Math.PI * 1.15, Math.PI * 1.85);
          g.moveTo(hx + 3.7 * s + 2.4 * s * Math.cos(Math.PI * 1.15), hy + 0.5 * s + 2.4 * s * Math.sin(Math.PI * 1.15));
          g.arc(hx + 3.7 * s, hy + 0.5 * s, 2.4 * s, Math.PI * 1.15, Math.PI * 1.85);
          g.stroke();
        } else if (cat.blink > 0) {
          g.strokeStyle = '#3a1a0a';
          g.lineWidth = 1.4 * s;
          g.beginPath();
          g.moveTo(hx - 6 * s, hy);
          g.lineTo(hx - 1.5 * s, hy);
          g.moveTo(hx + 1.5 * s, hy);
          g.lineTo(hx + 6 * s, hy);
          g.stroke();
        } else {
          g.fillStyle = '#b8d84a';
          g.beginPath();
          g.ellipse(hx - 3.7 * s + ex, hy - 0.5 * s + ey, 2.5 * s, 2.7 * s, 0, 0, TAU);
          g.ellipse(hx + 3.7 * s + ex, hy - 0.5 * s + ey, 2.5 * s, 2.7 * s, 0, 0, TAU);
          g.fill();
          g.fillStyle = '#10121f';
          g.fillRect(hx - 4.2 * s + ex * 1.4, hy - 2.6 * s + ey * 1.4, 1.1 * s, 4.2 * s);
          g.fillRect(hx + 3.2 * s + ex * 1.4, hy - 2.6 * s + ey * 1.4, 1.1 * s, 4.2 * s);
        }
        g.fillStyle = '#e8949f';
        g.beginPath();
        g.moveTo(hx - 1.4 * s + ex, hy + 3 * s);
        g.lineTo(hx + 1.4 * s + ex, hy + 3 * s);
        g.lineTo(hx + ex, hy + 4.6 * s);
        g.closePath();
        g.fill();
      }

      function drawBackdrop() {
        g.drawImage(view.c, 0, 0, W, H);
        drawViewLife();
        g.drawImage(room.c, 0, 0, W, H);
        drawRoomLife();
      }

      function drawMenu() {
        drawBackdrop();
        const cx = W / 2;
        const top = Math.round((H - PLAQUE_H) / 2 + 8);
        g.drawImage(plaque, cx - PLAQUE_W / 2, top, PLAQUE_W, PLAQUE_H);
        g.drawImage(emblem.c, cx - emblem.w / 2, top + 40, emblem.w, emblem.h);
        const ty = top + 40 + emblem.h + 28;
        shadowText('Četiri u nizu', cx, ty, 52, CREAM);
        text('Složi četiri u red i pobijedi', cx, ty + 46, 24, 400, DIM);
        const bht = 112;
        const bwid = Math.min(320, (W - 160) / 2);
        const gap = 28;
        const y = ty + 82;
        modeButton('one', cx - gap / 2 - bwid, y, bwid, bht, 1);
        modeButton('two', cx + gap / 2, y, bwid, bht, 2);
        if (record.you + record.computer > 0) {
          const ry = Math.min(H - 20, top + PLAQUE_H + 26);
          g.font = `600 22px ${FONT}`;
          const rw = g.measureText(`Ti ${record.you} · ${record.computer} Računar`).width + 44;
          g.fillStyle = '#2a1b2a';
          rr(g, cx - rw / 2, ry - 19, rw, 38, 19);
          g.fill();
          text(`Ti ${record.you}`, cx - 16, ry, 22, 600, CREAM, 'right');
          text('·', cx, ry, 22, 600, DIM);
          text(`${record.computer} Računar`, cx + 16, ry, 22, 600, CREAM, 'left');
        }
      }

      function modeButton(id, x, y, w, h, n) {
        const down = button(id, x, y, w, h, 'card');
        g.save();
        if (down) {
          g.translate(x + w / 2, y + h / 2);
          g.scale(0.96, 0.96);
          g.translate(-(x + w / 2), -(y + h / 2));
        }
        const iy = y + h / 2;
        const ix = x + 50;
        if (n === 1) {
          drawSprite(small[GOLD], ix, iy);
        } else {
          drawSprite(small[BLUE], ix + 10, iy + 6);
          drawSprite(small[GOLD], ix - 6, iy - 6);
        }
        text(n === 1 ? '1 igrač' : '2 igrača', x + 94, iy - 15, 28, 600, CREAM, 'left');
        text(n === 1 ? 'Protiv računara' : 'Jedan protiv drugog', x + 94, iy + 19, 20, 400, DIM, 'left');
        g.restore();
      }

      /** Where each winning disc is in its pop: 0 before, 1 lit and done. */
      function winPop(i, t) {
        const k = winCells.indexOf(i);
        if (k < 0) return -1;
        return (t - 120 - k * 90) / 260;
      }

      function drawGame(now) {
        drawBackdrop();
        const oy = nudge > 0 ? Math.sin(nudge * 30) * nudge * 2.5 : 0;
        const t = now - overAt;
        const over = screen === 'over';
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const i = at(r, c);
            const v = board[i];
            if (!v || (drop && drop.row === r && drop.col === c)) continue;
            if (over && winCells.length) {
              const u = winPop(i, t);
              if (u >= 0) {
                const s = u < 1 ? 1 + 0.2 * Math.sin(Math.PI * u) : 1;
                drawSprite(u > 0.4 ? lit[v] : disc[v], colX(c), rowY(r) + oy, s, s);
                continue;
              }
            }
            drawSprite(disc[v], colX(c), rowY(r) + oy);
          }
        }
        if (drop) {
          // Squashed for a moment each time it lands.
          const sq = clamp(1 - (now - drop.hitAt) / 120, 0, 1);
          const sy = 1 - 0.16 * sq;
          const sx = 1 + 0.1 * sq;
          drawSprite(disc[drop.player], colX(drop.col), drop.y + oy + (holeR + 1.2) * (1 - sy), sx, sy);
        }
        g.drawImage(front.c, bx - front.m, by - front.m + oy, front.w + front.m * 2, front.h + front.m * 2);

        if (screen === 'play' && !drop) {
          const ai = mode === 1 && turn === BLUE;
          const on = ai ? aiChosen : !!(finger && finger.col >= 0);
          const x = colX(ghostCol);
          if (on && !ai) {
            // The chosen column, faintly lit.
            g.fillStyle = 'rgba(255, 240, 210, 0.08)';
            rr(g, x - cell / 2 + 3, by + 6, cell - 6, bh - 12, cell / 2);
            g.fill();
          }
          const bob = on ? 0 : Math.sin(world * 3) * 3;
          drawSprite(disc[turn], x, ghostY + bob);
          // A little arrow pointing down into the column.
          g.fillStyle = on ? INK[turn] : 'rgba(243, 233, 216, 0.55)';
          const ay = by - 4 + (on ? 0 : bob * 0.5);
          g.beginPath();
          g.moveTo(x - 8, ay - 8);
          g.lineTo(x + 8, ay - 8);
          g.lineTo(x, ay);
          g.closePath();
          g.fill();
        }

        if (over && winLine) {
          // The four lights joined by a drawn line, then a ring around each.
          const p = clamp((t - 220) / 420, 0, 1);
          if (p > 0) {
            const [a, b] = winLine;
            const x0 = colX(a % COLS);
            const y0 = rowY(Math.floor(a / COLS));
            const x1 = x0 + (colX(b % COLS) - x0) * easeOut(p);
            const y1 = y0 + (rowY(Math.floor(b / COLS)) - y0) * easeOut(p);
            g.lineCap = 'round';
            g.strokeStyle = '#140a10';
            g.lineWidth = 11;
            g.beginPath();
            g.moveTo(x0, y0);
            g.lineTo(x1, y1);
            g.stroke();
            g.strokeStyle = '#fff3d6';
            g.lineWidth = 6;
            g.stroke();
            g.lineCap = 'butt';
          }
          const pulse = t < PULSE_MS ? 0.5 - 0.5 * Math.cos((t / 1000) * TAU * 1.1) : 0.6;
          g.lineWidth = 3;
          g.strokeStyle = '#fff3d6';
          for (let k = 0; k < winCells.length; k++) {
            const i = winCells[k];
            if (winPop(i, t) < 1) continue;
            g.globalAlpha = 0.35 + 0.5 * pulse;
            circle(g, colX(i % COLS), rowY(Math.floor(i / COLS)), holeR + 3 + pulse * 2);
            g.stroke();
          }
          g.globalAlpha = 1;
        }
        drawSparks();
        drawPanel(now);
        drawConfetti();
      }

      function drawSparks() {
        if (!sparksAlive) return;
        for (let i = 0; i < MAX_SPARKS; i++) {
          if (spL[i] <= 0) continue;
          g.globalAlpha = Math.min(1, spL[i] * 2.5);
          const s = spR[i];
          if (spC[i] === 3) {
            g.drawImage(twinkle, spX[i] - s, spY[i] - s, s * 2, s * 2);
          } else {
            g.fillStyle = SPARK_COL[spC[i]];
            g.fillRect(spX[i] - s / 2, spY[i] - s / 2, s, s);
          }
        }
        g.globalAlpha = 1;
      }

      function drawConfetti() {
        if (!confAlive) return;
        for (let i = 0; i < MAX_CONF; i++) {
          if (cfL[i] <= 0) continue;
          g.globalAlpha = Math.min(1, cfL[i] * 2);
          g.fillStyle = CONF_COL[cfC[i]];
          const c = Math.cos(cfR[i]);
          const s = Math.sin(cfR[i]);
          const f = Math.cos(world * 7 + cfP[i]);
          g.setTransform(dpr * c, dpr * s, -dpr * s * f, dpr * c * f, cfX[i] * dpr, cfY[i] * dpr);
          if (i % 3 === 0) {
            g.beginPath();
            g.moveTo(0, -5);
            g.lineTo(5, 4);
            g.lineTo(-5, 4);
            g.closePath();
            g.fill();
          } else {
            g.fillRect(-5, -3, 10, 6);
          }
        }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.globalAlpha = 1;
      }

      function drawPanel(now) {
        const names = mode === 1 ? ['Ti', 'Računar'] : ['Zlatni', 'Plavi'];
        const showTally = tally[GOLD] + tally[BLUE] > 0;
        for (let i = 0; i < 2; i++) {
          const p = i + 1;
          const y = by + i * (cardH + 16);
          const active = screen === 'play' ? turn === p : outcome === p;
          g.drawImage(active ? cards[p] : cards[0], px, y, pw, cardH + 4);
          const ix = px + 46;
          const iy = y + cardH / 2 - (active ? 3 : 0);
          g.globalAlpha = active ? 1 : 0.6;
          const bump = active && screen === 'play' ? 1 + 0.06 * Math.sin(world * 4) : 1;
          drawSprite(small[p], ix, iy, bump, bump);
          g.globalAlpha = 1;
          let status = '';
          if (screen === 'play' && turn === p) status = mode === 1 && p === BLUE ? THINKING[Math.floor((now - thinkAt) / 350) % 4] : 'Na potezu';
          if (screen === 'over' && outcome === p) status = 'Pobjednik';
          if (screen === 'over' && outcome === DRAW) status = 'Neriješeno';
          const nx = px + 86;
          if (status) {
            text(names[i], nx, iy - 14, 26, 600, active ? CREAM : DIM, 'left');
            text(status, nx, iy + 18, 20, 600, outcome === DRAW ? DIM : INK[p], 'left');
          } else {
            text(names[i], nx, iy, 26, 600, active ? CREAM : DIM, 'left');
          }
          if (showTally) text(String(tally[p]), px + pw - 26, iy, 30, 600, active ? CREAM : DIM, 'right');
        }

        const below = by + cardH * 2 + 16;
        const room2 = by + bh - below;
        if (screen === 'play') {
          if (moves < 2 && !(mode === 1 && turn === BLUE)) {
            text('Dodirni kolonu', px + pw / 2, below + room2 * 0.42, 22, 400, DIM);
          }
          return;
        }
        const t = now - overAt;
        const a = Math.max(0, Math.min(1, (t - BUTTONS_AFTER_MS * 0.5) / 300));
        let headline = 'Neriješeno!';
        if (outcome === GOLD) headline = mode === 1 ? 'Pobjeda!' : 'Zlatni je pobijedio!';
        if (outcome === BLUE) headline = mode === 1 ? 'Računar je pobijedio' : 'Plavi je pobijedio!';
        g.globalAlpha = a;
        const hs = a < 1 ? 0.8 + 0.2 * easeOut(a) : 1;
        g.font = `600 32px ${FONT}`;
        const fitW = Math.min(1, (pw - 12) / g.measureText(headline).width);
        shadowText(headline, px + pw / 2, below + room2 * 0.2, Math.round(32 * hs * fitW), outcome === DRAW ? CREAM : INK[outcome]);
        g.globalAlpha = 1;
        const ready = t >= BUTTONS_AFTER_MS;
        const yb = below + room2 * 0.38;
        if (ready || a > 0) {
          const bL = buttons.length;
          button('again', px, yb, pw, 72, 'primary', a, 'Igraj opet');
          button('menu', px, yb + 88, pw, 60, 'card', a, 'Meni');
          if (!ready) buttons.length = bL;
        }
      }

      function draw(now) {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        buttons.length = 0;
        if (screen === 'menu') drawMenu();
        else drawGame(now);
        const f = (now - fadeAt) / FADE_MS;
        if (f < 1 && snap) {
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.globalAlpha = 1 - f * f;
          g.drawImage(snap, 0, 0);
          g.globalAlpha = 1;
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }

      // ---- effects

      function spark(x, y, vx, vy, col, size, life) {
        const i = spNext;
        spNext = (spNext + 1) % MAX_SPARKS;
        if (spL[i] <= 0) sparksAlive++;
        spX[i] = x;
        spY[i] = y;
        spVX[i] = vx;
        spVY[i] = vy;
        spC[i] = col;
        spR[i] = size;
        spL[i] = life;
      }

      function celebrate() {
        for (let i = 0; i < MAX_CONF; i++) {
          if (cfL[i] <= 0) confAlive++;
          cfX[i] = bx + Math.random() * (W - bx - 20);
          cfY[i] = -10 - Math.random() * 180;
          cfVX[i] = (Math.random() - 0.5) * 60;
          cfVY[i] = 80 + Math.random() * 90;
          cfR[i] = Math.random() * TAU;
          cfVR[i] = (Math.random() - 0.5) * 6;
          cfL[i] = 3 + Math.random() * 1.2;
          cfP[i] = Math.random() * TAU;
          cfC[i] = i % CONF_COL.length;
        }
      }

      function update(dt, now) {
        world += dt;
        if (nudge > 0) nudge = Math.max(0, nudge - dt * 7);
        if (sparksAlive) {
          for (let i = 0; i < MAX_SPARKS; i++) {
            if (spL[i] <= 0) continue;
            spL[i] -= dt;
            if (spL[i] <= 0) {
              sparksAlive--;
              continue;
            }
            spVY[i] += 700 * dt;
            spX[i] += spVX[i] * dt;
            spY[i] += spVY[i] * dt;
          }
        }
        if (confAlive) {
          for (let i = 0; i < MAX_CONF; i++) {
            if (cfL[i] <= 0) continue;
            cfL[i] -= dt;
            if (cfL[i] <= 0 || cfY[i] > H + 20) {
              cfL[i] = 0;
              confAlive--;
              continue;
            }
            cfX[i] += (cfVX[i] + Math.sin(world * 3 + cfP[i]) * 40) * dt;
            cfY[i] += cfVY[i] * dt;
            cfR[i] += cfVR[i] * dt;
          }
        }
        // Burst of sparks from each winning disc as it lights.
        if (screen === 'over' && winCells.length) {
          const t = now - overAt;
          for (let k = 0; k < winCells.length; k++) {
            const at0 = 120 + k * 90 + 100;
            if (t - dt * 1000 < at0 && t >= at0) {
              const i = winCells[k];
              const x = colX(i % COLS);
              const y = rowY(Math.floor(i / COLS));
              for (let j = 0; j < 5; j++) {
                const a = (j / 5) * TAU + Math.random() * 0.6;
                spark(x, y, Math.cos(a) * 160, Math.sin(a) * 160 - 120, j % 2 ? 3 : outcome, j % 2 ? 6 : 4, 0.6 + Math.random() * 0.3);
              }
            }
          }
        }
        // The world outside.
        if (V.life === 'snow') {
          for (let i = 0; i < SNOW; i++) {
            snY[i] += snV[i] * dt;
            snX[i] += Math.sin(world * 0.8 + snP[i]) * 12 * dt;
            if (snY[i] > H) {
              snY[i] = -4;
              snX[i] = geo.L + Math.random() * (geo.Rr - geo.L);
            }
          }
        } else if (V.life === 'swallows') {
          if (!flock.on) {
            flock.next -= dt;
            if (flock.next <= 0) {
              flock.on = true;
              flock.t = 0;
              flock.y = geo.apex + 60 + Math.random() * Math.max(10, by - geo.apex - 80);
              flock.dir = Math.random() < 0.5 ? 1 : -1;
            }
          } else {
            flock.t += dt;
            if (flock.t > 8) {
              flock.on = false;
              flock.next = 5 + Math.random() * 6;
            }
          }
        }
        if (V.night) {
          if (!shoot.on) {
            shoot.next -= dt;
            if (shoot.next <= 0) {
              shoot.on = true;
              shoot.t = 0;
              shoot.x = geo.L + (geo.Rr - geo.L) * (0.35 + Math.random() * 0.5);
              shoot.y = geo.apex + 40 + Math.random() * 40;
            }
          } else {
            shoot.t += dt;
            if (shoot.t > 0.7) {
              shoot.on = false;
              shoot.next = 8 + Math.random() * 12;
            }
          }
        }
        const wins = view.meta.windows;
        for (let i = 0; i < wins.length; i++) {
          const wdw = wins[i];
          wdw.t -= dt;
          if (wdw.t <= 0) {
            wdw.on = !wdw.on;
            wdw.t = wdw.on === wdw.base ? 6 + Math.random() * 14 : 2 + Math.random() * 6;
          }
        }
        // The cat watches whichever disc is moving, or the one waiting to drop.
        cat.blinkIn -= dt;
        if (cat.blinkIn <= 0) {
          cat.blink = 0.16;
          cat.blinkIn = 2.5 + Math.random() * 4;
        }
        if (cat.blink > 0) cat.blink -= dt;
        cat.earIn -= dt;
        if (cat.earIn <= 0) {
          cat.ear = 0.25;
          cat.earIn = 4 + Math.random() * 6;
        }
        if (cat.ear > 0) cat.ear -= dt;
        const cx = Math.max(30, geo.L - 8);
        const cy = geo.sillY - 36;
        const tx = screen === 'menu' ? W / 2 : drop ? colX(drop.col) : colX(ghostCol);
        const ty = drop ? drop.y : screen === 'menu' ? H / 2 : ghostY;
        cat.look += (clamp((tx - cx) / 300, -1, 1) - cat.look) * Math.min(1, dt * 6);
        cat.up += (clamp((cy - ty) / 300, -1, 1) - cat.up) * Math.min(1, dt * 6);
      }

      // ---- animation

      function request() {
        if (!raf && !disposed && !document.hidden && W) {
          last = 0;
          raf = requestAnimationFrame(frame);
        }
      }

      function frame(now) {
        raf = 0;
        if (disposed || document.hidden) return;
        raf = requestAnimationFrame(frame);
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        last = now;
        if (drop) advanceDrop(now);
        update(dt, now);
        // Full speed while something moves; the calm board at half.
        const busy =
          drop ||
          now - fadeAt < FADE_MS ||
          pressed ||
          sparksAlive > 0 ||
          confAlive > 0 ||
          nudge > 0 ||
          (screen === 'over' && now - overAt < 1800) ||
          (screen === 'play' && finger);
        if (!busy && now - lastDraw < 25) return;
        lastDraw = now;
        draw(now);
      }

      /** Keeps a picture of the screen we are leaving, to fade from. */
      function fade() {
        if (!snap) return;
        if (snap.width !== canvas.width || snap.height !== canvas.height) {
          snap.width = canvas.width;
          snap.height = canvas.height;
        }
        const s = snap.getContext('2d');
        s.clearRect(0, 0, snap.width, snap.height);
        s.drawImage(canvas, 0, 0);
        fadeAt = performance.now();
      }

      // ---- sounds

      function clack(d, soft) {
        const pan = (d.col / (COLS - 1) - 0.5) * 0.6;
        const step = ROWS - 1 - d.row + (d.player === GOLD ? 0 : 2);
        if (soft) {
          sound.noise({ dur: 0.04, vol: 0.03, type: 'bandpass', freq: 2600, q: 1.4, pan });
          return;
        }
        sound.noise({ dur: 0.05, vol: 0.09, type: 'bandpass', freq: 2000, q: 1.2, pan });
        sound.tone({ freq: sound.penta(step, 57), type: 'triangle', dur: 0.16, vol: 0.13, echo: 0.12, pan });
      }

      // ---- play

      function startDrop(col, player) {
        const row = freeRow(board, col);
        if (row < 0) return;
        board[at(row, col)] = player;
        ghostCol = col;
        drop = {
          col,
          row,
          player,
          y0: ghostY,
          y1: rowY(row),
          y: ghostY,
          t0: performance.now(),
          fall: 170 + 48 * (row + 1),
          b1: 140,
          b2: 90,
          h1: cell * 0.16,
          h2: cell * 0.05,
          hits: 0,
          hitAt: -1e9,
        };
        request();
      }

      /** The landing: a squash, a nudge of the board, a few chips of light. */
      function landing(d, now, hard) {
        d.hitAt = now;
        if (!hard) return;
        nudge = 1;
        const x = colX(d.col);
        const y = rowY(d.row) - holeR * 0.7;
        for (let j = 0; j < 4; j++) spark(x + (j - 1.5) * 8, y, (j - 1.5) * 50, -140 - Math.random() * 80, j % 2 ? 3 : d.player, j % 2 ? 5 : 3.5, 0.45);
      }

      function advanceDrop(now) {
        const d = drop;
        const t = now - d.t0;
        if (t < d.fall) {
          const u = t / d.fall;
          d.y = d.y0 + (d.y1 - d.y0) * u * u;
        } else if (t < d.fall + d.b1) {
          if (d.hits < 1) {
            d.hits = 1;
            clack(d, false);
            landing(d, now, true);
          }
          const u = (t - d.fall) / d.b1;
          d.y = d.y1 - d.h1 * 4 * u * (1 - u);
        } else if (t < d.fall + d.b1 + d.b2) {
          if (d.hits < 2) {
            if (d.hits < 1) clack(d, false);
            d.hits = 2;
            clack(d, true);
            landing(d, now, false);
          }
          const u = (t - d.fall - d.b1) / d.b2;
          d.y = d.y1 - d.h2 * 4 * u * (1 - u);
        } else {
          if (d.hits < 1) clack(d, false);
          drop = null;
          landed(d);
        }
      }

      function landed(d) {
        moves++;
        const lines = winningLines(board, d.row, d.col);
        if (lines.length) {
          const cells = [];
          for (const line of lines) for (const i of line) if (!cells.includes(i)) cells.push(i);
          winLine = [lines[0][0], lines[0][lines[0].length - 1]];
          return finish(d.player, cells);
        }
        if (moves >= COLS * ROWS) return finish(DRAW, []);
        turn = 3 - turn;
        if (mode === 1 && turn === BLUE) computerMove();
      }

      function computerMove() {
        aiChosen = false;
        thinkAt = performance.now();
        clearTimeout(aiTimer);
        aiTimer = setTimeout(() => {
          if (screen !== 'play') return;
          const c = chooseMove(board, BLUE);
          ghostCol = c;
          aiChosen = true;
          request();
          aiTimer = setTimeout(() => {
            aiChosen = false;
            aiTimer = 0;
            if (screen === 'play') startDrop(c, BLUE);
          }, 240);
        }, 330 + Math.random() * 180);
      }

      function finish(result, cells) {
        screen = 'over';
        outcome = result;
        winCells = cells;
        if (!cells.length) winLine = null;
        overAt = performance.now();
        ctx.setBusy(false);
        if (result !== DRAW) tally[result]++;
        if (mode === 1 && result !== DRAW) {
          if (result === GOLD) record.you++;
          else record.computer++;
          store.set('record', record);
        }
        if (result !== DRAW && (mode === 2 || result === GOLD)) celebrate();
        if (result === DRAW) {
          sound.chime(sound.penta(2, 67), { vol: 0.16, dur: 1 });
          sound.chime(sound.penta(4, 67), { vol: 0.14, dur: 1.1, when: 0.22 });
        } else if (mode === 1 && result === BLUE) {
          sound.ui.lose();
        } else {
          sound.ui.win();
        }
        starter = 3 - starter;
        request();
      }

      function startGame() {
        clearTimeout(aiTimer);
        aiTimer = 0;
        board.fill(0);
        moves = 0;
        drop = null;
        winCells = [];
        winLine = null;
        outcome = 0;
        aiChosen = false;
        turn = starter;
        ghostCol = 3;
        fade();
        // Each round the window shows another evening.
        if (played) {
          viewIdx = mod(viewIdx + 1, VIEWS.length);
          store.set('view', viewIdx);
          if (W) paintScene();
        }
        played = true;
        screen = 'play';
        ctx.setBusy(true);
        sound.arp([0, 2, 4], { root: 67, gap: 0.07, vol: 0.12, dur: 0.6 });
        if (mode === 1 && turn === BLUE) computerMove();
        request();
      }

      function chooseMode(m) {
        mode = m;
        tally[GOLD] = 0;
        tally[BLUE] = 0;
        starter = GOLD;
        startGame();
      }

      function toMenu() {
        clearTimeout(aiTimer);
        aiTimer = 0;
        fade();
        screen = 'menu';
        ctx.setBusy(false);
        sound.ui.back();
        request();
      }

      function act(id) {
        if (id === 'one' || id === 'two') {
          sound.ui.tap();
          chooseMode(id === 'one' ? 1 : 2);
        } else if (id === 'again') {
          sound.ui.tap();
          startGame();
        } else if (id === 'menu') {
          toMenu();
        }
      }

      // ---- touch

      const pos = (e) => {
        const r = canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };

      function hitButton(x, y) {
        for (const b of buttons) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
        return null;
      }

      function columnAt(x) {
        if (x < bx || x > bx + bw) return -1;
        return Math.max(0, Math.min(COLS - 1, Math.floor((x - bx - pad) / cell)));
      }

      const humansTurn = () => screen === 'play' && !(mode === 1 && turn === BLUE);

      function aim(c) {
        if (c === ghostCol) return;
        ghostCol = c;
        sound.tone({ freq: sound.penta(c, 72), dur: 0.08, vol: 0.05, echo: 0.05 });
      }

      function onDown(e) {
        if (finger) return;
        const [x, y] = pos(e);
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* still works */
        }
        finger = { id: e.pointerId, col: -1 };
        const b = hitButton(x, y);
        if (b) {
          pressed = b;
          request();
          return;
        }
        if (screen !== 'play') return;
        const c = columnAt(x);
        if (c < 0) return;
        finger.col = c;
        if (humansTurn() && !drop) aim(c);
        request();
      }

      function onMove(e) {
        if (!finger || e.pointerId !== finger.id || pressed || finger.col < 0) return;
        const [x] = pos(e);
        const c = columnAt(x);
        if (c < 0) return;
        finger.col = c;
        if (humansTurn() && !drop && c !== ghostCol) {
          aim(c);
          request();
        }
      }

      function onUp(e) {
        if (!finger || e.pointerId !== finger.id) return;
        const f = finger;
        finger = null;
        const [x, y] = pos(e);
        if (pressed) {
          const id = pressed;
          pressed = null;
          request();
          if (hitButton(x, y) === id) act(id);
          return;
        }
        if (f.col < 0 || !humansTurn() || drop) {
          request();
          return;
        }
        const c = columnAt(x);
        if (c < 0) {
          request();
          return;
        }
        if (freeRow(board, c) < 0) {
          sound.ui.wrong();
          request();
          return;
        }
        startDrop(c, turn);
      }

      function onCancel(e) {
        if (!finger || e.pointerId !== finger.id) return;
        finger = null;
        pressed = null;
        request();
      }

      const onMenu = (e) => e.preventDefault();
      const onVisible = () => {
        if (document.hidden) {
          cancelAnimationFrame(raf);
          raf = 0;
        } else {
          request();
        }
      };

      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('contextmenu', onMenu);
      document.addEventListener('visibilitychange', onVisible);
      ctx.setBusy(false);

      return () => {
        disposed = true;
        cancelAnimationFrame(raf);
        raf = 0;
        clearTimeout(aiTimer);
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('contextmenu', onMenu);
        document.removeEventListener('visibilitychange', onVisible);
        fit.dispose();
        view = null;
        room = null;
        ctx.setBusy(false);
      };
    },
  });
})();

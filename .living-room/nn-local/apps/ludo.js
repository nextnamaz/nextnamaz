/*
 * Ludo, for the living-room catalog (Raspberry Pi touchscreen, 1024x600).
 *
 * The family race game for two to four players, any of them the computer.
 * The board is on the left; whose turn it is, the die and the Roll button on
 * the right. Before a game each corner of the board is its own switch: Off,
 * Human or Computer.
 *
 * Rules, the classic ones: a 6 brings a token out and earns another roll,
 * landing on an opponent sends it home (never on a star, where anyone may
 * share), tokens walk up their own coloured column and need the exact roll
 * to reach the middle. The first with all four home wins; the others may
 * play on for the places after.
 *
 * One canvas. The sky and the board are painted once (again only when the
 * seats change); tokens, the die and the panel are drawn on top. The loop
 * runs only while something moves or a token waits to be chosen.
 */
(() => {
  'use strict';

  // ------------------------------------------------------------ rules --

  const LAST = 50; // a token's last square on the shared track
  const HOME = 56; // in the middle: finished
  const START = [0, 13, 26, 39]; // each seat's start square on the track
  const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
  const SEAT_KINDS = ['off', 'human', 'computer'];

  /** The 52 shared squares as [col, row], clockwise from the top-left seat's start. */
  const TRACK = (() => {
    const t = [];
    const run = (c, r, dc, dr, n) => {
      for (let i = 0; i < n; i++) t.push([c + dc * i, r + dr * i]);
    };
    run(1, 6, 1, 0, 5);
    run(6, 5, 0, -1, 6);
    t.push([7, 0]);
    run(8, 0, 0, 1, 6);
    run(9, 6, 1, 0, 6);
    t.push([14, 7]);
    run(14, 8, -1, 0, 6);
    run(8, 9, 0, 1, 6);
    t.push([7, 14]);
    run(6, 14, 0, -1, 6);
    run(5, 8, -1, 0, 6);
    t.push([0, 7]);
    t.push([0, 6]);
    return t;
  })();

  /** Each seat's own column into the middle (progress 51..55). */
  const HOME_COL = [
    [1, 2, 3, 4, 5].map((c) => [c, 7]),
    [1, 2, 3, 4, 5].map((r) => [7, r]),
    [13, 12, 11, 10, 9].map((c) => [c, 7]),
    [13, 12, 11, 10, 9].map((r) => [7, r]),
  ];
  const YARD = [
    [0, 0],
    [9, 0],
    [9, 9],
    [0, 9],
  ];
  /** From the middle towards each seat's home triangle. */
  const DIR = [
    [-1, 0],
    [0, -1],
    [1, 0],
    [0, 1],
  ];

  const isOn = (game, s) => game.seats[s] !== 'off';
  const allHome = (game, s) => game.pos[s].every((p) => p === HOME);
  const absOf = (s, p) => (p >= 0 && p <= LAST ? (START[s] + p) % 52 : -1);

  /** Where a token at progress p lands with this roll, or null if it can't move. */
  function targetOf(p, roll) {
    if (p === HOME) return null;
    if (p < 0) return roll === 6 ? 0 : null;
    const t = p + roll;
    return t <= HOME ? t : null;
  }

  function movable(game, s, roll) {
    const out = [];
    for (let k = 0; k < 4; k++) if (targetOf(game.pos[s][k], roll) !== null) out.push(k);
    return out;
  }

  /** Moves a token and sends any opponent it lands on home. */
  function applyMove(game, s, k, roll) {
    const from = game.pos[s][k];
    const to = targetOf(from, roll);
    game.pos[s][k] = to;
    const captured = [];
    const a = absOf(s, to);
    if (a >= 0 && !SAFE.has(a)) {
      for (let o = 0; o < 4; o++) {
        if (o === s || !isOn(game, o)) continue;
        for (let j = 0; j < 4; j++) {
          if (absOf(o, game.pos[o][j]) === a) {
            captured.push([o, j, game.pos[o][j]]);
            game.pos[o][j] = -1;
          }
        }
      }
    }
    return { from, to, captured, home: to === HOME, won: allHome(game, s) };
  }

  /** How many opponent tokens could land on track square `a` with their next roll. */
  function threatAt(game, s, a) {
    if (a < 0 || SAFE.has(a)) return 0;
    let n = 0;
    for (let o = 0; o < 4; o++) {
      if (o === s || !isOn(game, o)) continue;
      for (const p of game.pos[o]) {
        if (p < 0 || p > LAST) continue;
        const d = (a - absOf(o, p) + 52) % 52;
        if (d >= 1 && d <= 6 && p + d <= LAST) n++;
      }
    }
    return n;
  }

  /** The computer's choice: captures, getting out, finishing, safety, then progress. */
  function chooseMove(game, s, roll, options, random = Math.random) {
    let best = options[0];
    let bestScore = -Infinity;
    for (const k of options) {
      const from = game.pos[s][k];
      const to = targetOf(from, roll);
      let score = to * 0.3;
      if (from < 0) score += 55;
      if (to === HOME) score += 80;
      else if (to > LAST) score += from <= LAST ? 42 : 6;
      else {
        const a = absOf(s, to);
        if (SAFE.has(a)) score += 22;
        else {
          for (let o = 0; o < 4; o++) {
            if (o === s || !isOn(game, o)) continue;
            for (const p of game.pos[o]) if (absOf(o, p) === a) score += 100 + p * 0.6;
          }
          score -= 30 * threatAt(game, s, a);
        }
      }
      if (from >= 0 && from <= LAST) score += 24 * threatAt(game, s, absOf(s, from));
      score += random() * 3;
      if (score > bestScore) {
        bestScore = score;
        best = k;
      }
    }
    return best;
  }

  function freshGame(seats) {
    return { v: 1, seats: [...seats], pos: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]), turn: firstSeat(seats), roll: 0, last: 6, ranks: [], keep: false, again: false };
  }

  function firstSeat(seats) {
    for (let s = 0; s < 4; s++) if (seats[s] !== 'off') return s;
    return 0;
  }

  /** The next seat still racing after `from`. */
  function nextSeat(game, from) {
    for (let i = 1; i <= 4; i++) {
      const s = (from + i) % 4;
      if (isOn(game, s) && !game.ranks.includes(s)) return s;
    }
    return from;
  }

  const activeCount = (game) => game.seats.filter((k) => k !== 'off').length;

  /** A saved game, if it is whole and sensible; otherwise null. */
  function cleanGame(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    const { seats, pos, turn, ranks } = raw;
    if (!Array.isArray(seats) || seats.length !== 4 || !seats.every((k) => SEAT_KINDS.includes(k))) return null;
    if (seats.filter((k) => k !== 'off').length < 2) return null;
    if (!Array.isArray(pos) || pos.length !== 4) return null;
    for (const row of pos) {
      if (!Array.isArray(row) || row.length !== 4) return null;
      for (const p of row) if (!Number.isInteger(p) || p < -1 || p > HOME) return null;
    }
    if (!Number.isInteger(turn) || turn < 0 || turn > 3 || seats[turn] === 'off') return null;
    if (!Array.isArray(ranks) || ranks.some((s) => !Number.isInteger(s) || s < 0 || s > 3)) return null;
    if (ranks.includes(turn)) return null;
    const roll = Number.isInteger(raw.roll) && raw.roll >= 1 && raw.roll <= 6 ? raw.roll : 0;
    const last = Number.isInteger(raw.last) && raw.last >= 1 && raw.last <= 6 ? raw.last : 6;
    return { v: 1, seats: [...seats], pos: pos.map((r) => [...r]), turn, roll, last, ranks: [...ranks], keep: !!raw.keep, again: !!raw.again };
  }

  // -------------------------------------------------------- the die --

  const mul = (a, b) => [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
  const rx = (t) => [1, 0, 0, 0, Math.cos(t), -Math.sin(t), 0, Math.sin(t), Math.cos(t)];
  const ry = (t) => [Math.cos(t), 0, Math.sin(t), 0, 1, 0, -Math.sin(t), 0, Math.cos(t)];
  const rz = (t) => [Math.cos(t), -Math.sin(t), 0, Math.sin(t), Math.cos(t), 0, 0, 0, 1];
  const apply = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];

  /** A die's faces: the value, its outward normal and its own across and down. Opposites add to 7. */
  const FACES = [
    { val: 1, n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
    { val: 6, n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
    { val: 3, n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
    { val: 4, n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { val: 2, n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
    { val: 5, n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  ];
  /** Turns that bring each value's face to the front. */
  const FACE_TURN = {
    1: rx(0),
    6: ry(Math.PI),
    3: ry(-Math.PI / 2),
    4: ry(Math.PI / 2),
    2: rx(Math.PI / 2),
    5: rx(-Math.PI / 2),
  };
  /** Seen from a little above and to the right, so three faces show. */
  const TILT = mul(ry(-0.5), rx(-0.44));
  const PIPS = {
    1: [[0, 0]],
    2: [[-1, -1], [1, 1]],
    3: [[-1, -1], [0, 0], [1, 1]],
    4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  };
  const CORNERS = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) CORNERS.push([x, y, z]);
  const LIGHT = (() => {
    const l = [-0.3, -0.42, 0.86];
    const n = Math.hypot(...l);
    return l.map((v) => v / n);
  })();

  /** The convex outline of some points (monotone chain). */
  function hull(pts) {
    const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const q of p) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
      lower.push(q);
    }
    const upper = [];
    for (let i = p.length - 1; i >= 0; i--) {
      const q = p[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
      upper.push(q);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper);
  }

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'ludo',
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const P = ctx.palette;
      const penta = kit.penta;
      const TAU = Math.PI * 2;
      const DARK = '#0b1430';
      const NAMES = ['Crveni', 'Zeleni', 'Žuti', 'Plavi'];
      const RGB = [
        [251, 113, 133],
        [110, 231, 183],
        [251, 191, 36],
        [125, 211, 252],
      ];
      const HEX = [P.coral, P.mint, P.gold, P.blue];
      const LIGHTER = ['#fecdd3', '#d1fae5', '#fde68a', '#e0f2fe'];
      const DEEPER = ['#e11d48', '#059669', '#d97706', '#0284c7'];
      const GREY = [148, 163, 184];
      const rgbStr = (c) => `${c[0]}, ${c[1]}, ${c[2]}`;
      const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;

      const THINK_MS = 600; // the computer's pause before it rolls and before it moves
      const ROLL_MS = 950;
      const HOP_MS = 165;
      const OUT_MS = 330;
      const FLY_MS = 620;
      const AUTO_MS = 520;
      const NO_MOVE_MS = 1100;
      const PULSE_MS = 1000;

      // ------------------------------------------------------ state --

      let W = 0;
      let H = 0;
      let dpr = 1;
      let g = null;
      let backdrop = null;
      let boardSeats = '';

      // Layout, in CSS pixels.
      let bx = 0;
      let by = 0;
      let S = 560;
      let cell = 36;
      let ox = 0;
      let oy = 0;
      let px = 0;
      let pw = 0;
      let pcx = 0;
      let dieX = 0;
      let dieY = 0;
      let dieS = 50;
      let buttons = [];

      // Art.
      let tokenArt = [];
      let tokenHalf = 0;
      let tokenScale = 1;
      let confetti = []; // per colour: [star, strip, dot]

      let seats = cleanSeats(store.get('seats', null));
      let saved = cleanGame(store.get('game', null));
      let phase = saved ? 'resume' : 'setup'; // setup | resume | play | over
      let game = saved || freshGame(seats);
      let step = 'idle'; // wait | rolling | choose | auto | moving | none | idle
      let options = [];
      let rollStart = 0;
      let rollValue = 6;
      let spin = [0, 0, 0];
      let finalOver = false;
      let overAt = 0;
      let pressedId = null;
      let pointerId = null;
      let raf = 0;
      let lastNow = 0;
      let celebrateUntil = 0;
      let note = '';
      let noteUntil = 0;
      let pending = null; // the move under way: { s, r, result }
      const anims = new Map(); // `${s}${k}` -> token animation
      const timers = new Set();

      const MAXP = 220;
      const ptx = new Float32Array(MAXP);
      const pty = new Float32Array(MAXP);
      const pvx = new Float32Array(MAXP);
      const pvy = new Float32Array(MAXP);
      const plife = new Float32Array(MAXP);
      const pmax = new Float32Array(MAXP);
      const psize = new Float32Array(MAXP);
      const pkind = new Uint8Array(MAXP); // 0-3 seat colours, 4 gold, 5 white, 6 violet
      const pshape = new Uint8Array(MAXP);
      const prot = new Float32Array(MAXP);
      const pspin = new Float32Array(MAXP);
      let pn = 0;

      const MAXR = 8;
      const rgx = new Float32Array(MAXR);
      const rgy = new Float32Array(MAXR);
      const rage = new Float32Array(MAXR);
      const rkind = new Uint8Array(MAXR);
      let rn = 0;
      const RING_MS = 560;

      function cleanSeats(raw) {
        if (Array.isArray(raw) && raw.length === 4 && raw.every((k) => SEAT_KINDS.includes(k))) return [...raw];
        return ['human', 'computer', 'computer', 'computer'];
      }

      // ---------------------------------------------------- helpers --

      const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
      const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
      const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

      function makeCanvas(wc, hc) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(wc * dpr));
        c.height = Math.max(1, Math.ceil(hc * dpr));
        const q = c.getContext('2d');
        q.scale(dpr, dpr);
        return { c, q };
      }

      function starPath(q, cx, cy, outer, innerRatio, points, rot) {
        q.beginPath();
        for (let i = 0; i < points * 2; i++) {
          const r = i % 2 === 0 ? outer : outer * innerRatio;
          const a = rot + (i * Math.PI) / points;
          q.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
        }
        q.closePath();
      }

      /** Crisp confetti in one flat colour: a four-point star, a strip and a dot. */
      function confettiArt(color) {
        const R = 12;
        const star = makeCanvas(R * 2, R * 2);
        star.q.fillStyle = color;
        starPath(star.q, R, R, R * 0.95, 0.32, 4, -Math.PI / 2);
        star.q.fill();
        const strip = makeCanvas(R * 2, R * 2);
        strip.q.fillStyle = color;
        strip.q.beginPath();
        strip.q.roundRect(R - R * 0.32, R - R * 0.85, R * 0.64, R * 1.7, R * 0.16);
        strip.q.fill();
        const dot = makeCanvas(R * 2, R * 2);
        dot.q.fillStyle = color;
        dot.q.beginPath();
        dot.q.arc(R, R, R * 0.5, 0, TAU);
        dot.q.fill();
        return [star.c, strip.c, dot.c];
      }

      function later(fn, ms) {
        const id = setTimeout(() => {
          timers.delete(id);
          fn();
        }, ms);
        timers.add(id);
      }

      function clearLater() {
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
      }

      const cellCenter = (c, r) => [ox + (c + 0.5) * cell, oy + (r + 0.5) * cell];

      function yardSpot(s, k) {
        const [yc, yr] = YARD[s];
        return [ox + (yc + 1.85 + (k % 2) * 2.3) * cell, oy + (yr + 1.85 + Math.floor(k / 2) * 2.3) * cell];
      }

      /** Where a finished token rests in its seat's triangle in the middle. */
      function homeSpot(s, k) {
        const [dx, dy] = DIR[s];
        const mid = 7.5;
        const off = (k - 1.5) * 0.4;
        return [ox + (mid + dx * 0.95 + -dy * off) * cell, oy + (mid + dy * 0.95 + dx * off) * cell];
      }

      /** The square (as a key) and centre for a token's progress. */
      function placeOf(s, p) {
        if (p >= 0 && p <= LAST) {
          const a = absOf(s, p);
          return [`t${a}`, ...cellCenter(...TRACK[a])];
        }
        if (p > LAST && p < HOME) return [`h${s}${p}`, ...cellCenter(...HOME_COL[s][p - LAST - 1])];
        return null;
      }

      // ------------------------------------------------------- art --

      function buildTokenArt() {
        // Painted at three times the size it is drawn, so it stays crisp scaled up.
        const R = Math.round(cell * 0.38 * 3);
        tokenHalf = Math.ceil(R * 1.3);
        tokenScale = 1 / 3;
        tokenArt = HEX.map((hex, s) => {
          const size = tokenHalf * 2;
          const c = document.createElement('canvas');
          c.width = size;
          c.height = size;
          const q = c.getContext('2d');
          const cx = tokenHalf;
          const cy = tokenHalf - R * 0.1;
          // A hard shadow, straight down: flat, no blur.
          q.fillStyle = 'rgba(3, 6, 18, 0.5)';
          q.beginPath();
          q.arc(cx, cy + R * 0.2, R, 0, TAU);
          q.fill();
          // White rim, the colour, and a raised cap.
          q.fillStyle = '#ffffff';
          q.beginPath();
          q.arc(cx, cy, R, 0, TAU);
          q.fill();
          q.fillStyle = hex;
          q.beginPath();
          q.arc(cx, cy, R * 0.84, 0, TAU);
          q.fill();
          q.fillStyle = DEEPER[s];
          q.beginPath();
          q.arc(cx, cy, R * 0.5, 0, TAU);
          q.fill();
          q.fillStyle = hex;
          q.beginPath();
          q.arc(cx, cy, R * 0.36, 0, TAU);
          q.fill();
          q.fillStyle = LIGHTER[s];
          q.beginPath();
          q.arc(cx - R * 0.08, cy - R * 0.08, R * 0.16, 0, TAU);
          q.fill();
          return c;
        });
      }

      function buildArt() {
        confetti = [...HEX, P.gold, P.white, P.violet].map((c) => confettiArt(c));
        buildTokenArt();
      }

      const boardKey = () => `${W}x${H}:${phase === 'setup' ? 'setup:' + seats.join(',') : game.seats.join(',')}`;

      /** The sky and the board, painted once for these seats. */
      function buildBoard() {
        const setup = phase === 'setup';
        const on = setup ? seats : game.seats;
        boardSeats = boardKey();
        const { c, q } = makeCanvas(W, H);
        q.drawImage(kit.paintSky(W, H, { stars: 110, seed: 11 }), 0, 0, W, H);
        const tint = (s) => (on[s] === 'off' ? GREY : RGB[s]);
        const off = (s) => on[s] === 'off';

        // The board: one flat panel with a fine gold edge.
        q.beginPath();
        q.roundRect(bx, by, S, S, 20);
        q.fillStyle = '#111b3f';
        q.fill();
        q.strokeStyle = 'rgba(251, 191, 36, 0.6)';
        q.lineWidth = 2;
        q.beginPath();
        q.roundRect(bx + 1, by + 1, S - 2, S - 2, 19);
        q.stroke();

        // The four yards.
        for (let s = 0; s < 4; s++) {
          const rgb = tint(s);
          const [yc, yr] = YARD[s];
          const x = ox + yc * cell + 4;
          const y = oy + yr * cell + 4;
          const size = cell * 6 - 8;
          q.beginPath();
          q.roundRect(x, y, size, size, 18);
          q.fillStyle = rgba(rgb, off(s) ? 0.1 : 0.24);
          q.fill();
          q.strokeStyle = rgba(rgb, off(s) ? 0.35 : 1);
          q.lineWidth = 2;
          q.stroke();
          if (setup) continue;
          const inset = cell * 0.62;
          q.beginPath();
          q.roundRect(x + inset, y + inset, size - inset * 2, size - inset * 2, 14);
          q.fillStyle = '#0b1430';
          q.fill();
          for (let k = 0; k < 4; k++) {
            const [sx, sy] = yardSpot(s, k);
            q.beginPath();
            q.arc(sx, sy, cell * 0.5, 0, TAU);
            q.fillStyle = rgba(rgb, off(s) ? 0.06 : 0.16);
            q.fill();
            q.strokeStyle = rgba(rgb, off(s) ? 0.3 : 0.8);
            q.lineWidth = 2;
            q.stroke();
          }
        }

        // The track.
        const tile = (cc, rr, fill) => {
          q.beginPath();
          q.roundRect(ox + cc * cell + 2, oy + rr * cell + 2, cell - 4, cell - 4, 6);
          q.fillStyle = fill;
          q.fill();
        };
        const star = (cx, cy, r, fill) => {
          q.fillStyle = fill;
          q.strokeStyle = fill;
          q.lineJoin = 'round';
          q.lineWidth = 2;
          starPath(q, cx, cy, r, 0.48, 5, -Math.PI / 2);
          q.fill();
          q.stroke();
        };
        TRACK.forEach(([cc, rr], a) => {
          const seat = START.indexOf(a);
          const [cx, cy] = cellCenter(cc, rr);
          if (seat >= 0) {
            tile(cc, rr, off(seat) ? rgba(GREY, 0.35) : HEX[seat]);
            star(cx, cy, cell * 0.25, off(seat) ? 'rgba(255, 255, 255, 0.5)' : DARK);
          } else if (SAFE.has(a)) {
            tile(cc, rr, '#1f2d5c');
            star(cx, cy, cell * 0.27, P.gold);
          } else {
            tile(cc, rr, '#1f2d5c');
          }
        });
        // Each seat's column, stronger towards the middle, and an arrow where it turns in.
        for (let s = 0; s < 4; s++) {
          const rgb = tint(s);
          HOME_COL[s].forEach(([cc, rr]) => tile(cc, rr, off(s) ? rgba(GREY, 0.2) : HEX[s]));
          const [ec, er] = TRACK[(START[s] + LAST) % 52];
          const [cx, cy] = cellCenter(ec, er);
          const [dx, dy] = [-DIR[s][0], -DIR[s][1]];
          q.strokeStyle = rgba(rgb, off(s) ? 0.4 : 1);
          q.lineWidth = 3;
          q.lineCap = 'round';
          q.lineJoin = 'round';
          const k = cell * 0.16;
          q.beginPath();
          q.moveTo(cx - dx * k - dy * k * 1.3, cy - dy * k + dx * k * 1.3);
          q.lineTo(cx + dx * k, cy + dy * k);
          q.lineTo(cx - dx * k + dy * k * 1.3, cy - dy * k - dx * k * 1.3);
          q.stroke();
        }

        // The middle: four triangles meeting under an eight-pointed star.
        const [mx, my] = cellCenter(7, 7);
        const m0 = ox + 6 * cell + 2;
        const m1 = ox + 9 * cell - 2;
        const n0 = oy + 6 * cell + 2;
        const n1 = oy + 9 * cell - 2;
        const tri = [
          [m0, n0, m0, n1],
          [m0, n0, m1, n0],
          [m1, n0, m1, n1],
          [m0, n1, m1, n1],
        ];
        q.save();
        q.beginPath();
        q.roundRect(m0, n0, m1 - m0, n1 - n0, 6);
        q.clip();
        for (let s = 0; s < 4; s++) {
          const [x1, y1, x2, y2] = tri[s];
          q.beginPath();
          q.moveTo(x1, y1);
          q.lineTo(x2, y2);
          q.lineTo(mx, my);
          q.closePath();
          q.fillStyle = off(s) ? rgba(GREY, 0.3) : HEX[s];
          q.fill();
        }
        q.restore();
        q.strokeStyle = '#111b3f';
        q.lineWidth = 3;
        q.beginPath();
        q.moveTo(m0, n0);
        q.lineTo(m1, n1);
        q.moveTo(m1, n0);
        q.lineTo(m0, n1);
        q.stroke();
        const rs = cell * 0.46;
        q.fillStyle = P.gold;
        q.strokeStyle = '#111b3f';
        q.lineWidth = 3;
        q.lineJoin = 'round';
        starPath(q, mx, my, rs, 0.62, 8, -Math.PI / 2);
        q.stroke();
        q.fill();
        q.fillStyle = '#111b3f';
        q.beginPath();
        q.arc(mx, my, rs * 0.24, 0, TAU);
        q.fill();
        backdrop = c;
      }

      function ensureBoard() {
        if (boardSeats !== boardKey()) buildBoard();
      }

      // ---------------------------------------------------- layout --

      function layout(w, h) {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        S = Math.min(h - 40, 560, Math.floor(w * 0.56));
        cell = Math.floor((S - 16) / 15);
        const pad = (S - cell * 15) / 2;
        bx = 76; // clear of the launcher's back button
        by = Math.round((h - S) / 2);
        ox = bx + pad;
        oy = by + pad;
        px = bx + S + 24;
        pw = Math.max(240, w - 20 - px);
        pcx = px + pw / 2;
        dieX = pcx;
        dieY = Math.round(by + S * 0.5) + 12;
        dieS = Math.round(Math.min(54, pw * 0.16));
        buildArt();
        buildBoard();
        buildButtons();
        render(performance.now());
      }

      function buildButtons() {
        buttons = [];
        const add = (id, x, y, w, h, extra = {}) => buttons.push({ id, x, y, w, h, ...extra });
        const bw = Math.min(280, pw - 40);
        const bxl = pcx - bw / 2;
        const bottom = by + S;
        if (phase === 'setup') {
          for (let s = 0; s < 4; s++) {
            const [yc, yr] = YARD[s];
            const x = ox + yc * cell;
            const y = oy + yr * cell;
            const size = cell * 6;
            const ph = Math.min(58, (size - 34) / 3);
            const pwid = size - 40;
            const top = y + (size - (ph * 3 + 16)) / 2;
            SEAT_KINDS.forEach((kind, i) => add(`seat-${s}-${kind}`, x + 20, top + i * (ph + 8), pwid, ph, { seat: s, kind }));
          }
          add('start', bxl, bottom - 96, bw, 84);
        } else if (phase === 'resume') {
          add('continue', bxl, bottom - 196, bw, 84);
          add('new', bxl, bottom - 96, bw, 76);
        } else if (phase === 'play') {
          add('roll', bxl, bottom - 96, bw, 84);
        } else if (phase === 'over') {
          add('primary', bxl, bottom - 186, bw, 84);
          add('new', bxl, bottom - 88, bw, 72);
        }
      }

      // ---------------------------------------------------- the game --

      const human = (s) => game.seats[s] === 'human';

      function save() {
        store.set('game', phase === 'play' ? game : null);
      }

      function startGame(fresh) {
        clearLater();
        anims.clear();
        pn = 0;
        rn = 0;
        if (fresh) {
          store.set('seats', seats);
          game = freshGame(seats);
        }
        phase = 'play';
        ctx.setBusy(true);
        ensureBoard();
        buildButtons();
        sound.ui.open(); // the dice shaken in their cup
        if (game.roll) afterRoll(true);
        else startTurn();
      }

      function startTurn() {
        if (phase !== 'play') return;
        step = 'wait';
        options = [];
        game.roll = 0;
        save();
        if (!human(game.turn)) later(roll, THINK_MS);
        invalidate();
      }

      function roll() {
        if (phase !== 'play' || step !== 'wait') return;
        step = 'rolling';
        rollValue = 1 + Math.floor(Math.random() * 6);
        rollStart = performance.now();
        const dir = () => (Math.random() < 0.5 ? -1 : 1);
        spin = [dir() * TAU * (2 + Math.floor(Math.random() * 2)), dir() * TAU * (1 + Math.floor(Math.random() * 2)), dir() * TAU];
        // A rattle that slows down as the die settles.
        const hits = [0, 0.08, 0.17, 0.27, 0.38, 0.5, 0.63, 0.77];
        hits.forEach((t, i) => {
          sound.noise({ dur: 0.05, vol: 0.07 * (1 - i * 0.07), type: 'bandpass', freq: 1800 + Math.random() * 1400, q: 4, when: t });
          sound.tone({ freq: 420 + Math.random() * 160, type: 'triangle', dur: 0.05, vol: 0.035 * (1 - i * 0.08), when: t, echo: 0 });
        });
        later(afterRoll, ROLL_MS);
        invalidate();
      }

      function afterRoll(resumed) {
        if (phase !== 'play') return;
        if (!resumed) {
          game.roll = rollValue;
          game.last = rollValue;
          // The die settles on the wooden board; a six gets a bright marimba note.
          sound.fx.knock({ freq: 480, vol: 0.12, ring: 0.06 });
          if (rollValue === 6) sound.chime(penta(9, 60), { vol: 0.14, when: 0.06 });
        }
        const r = game.roll;
        options = movable(game, game.turn, r);
        save();
        if (!options.length) {
          step = 'none';
          // Nothing can move: two soft, falling knocks.
          sound.fx.knock({ freq: 380, vol: 0.075, ring: 0.06 });
          sound.fx.knock({ freq: 300, vol: 0.065, ring: 0.07, when: 0.12 });
          later(() => endTurn(r, false), NO_MOVE_MS);
          invalidate();
          return;
        }
        // Tokens on the same square make the same move.
        const distinct = new Set(options.map((k) => game.pos[game.turn][k]));
        if (!human(game.turn)) {
          step = 'auto';
          const k = chooseMove(game, game.turn, r, options);
          later(() => move(k), THINK_MS);
        } else if (distinct.size === 1) {
          step = 'auto';
          later(() => move(options[0]), AUTO_MS);
        } else {
          step = 'choose';
        }
        invalidate();
      }

      function move(k) {
        if (phase !== 'play' || (step !== 'choose' && step !== 'auto')) return;
        const s = game.turn;
        const r = game.roll;
        if (!options.includes(k)) return;
        step = 'moving';
        const start = tokenPoint(s, k);
        const result = applyMove(game, s, k, r);
        pending = { s, r, result };
        game.roll = 0;
        options = [];
        const now = performance.now();
        const pts = [start];
        let per = HOP_MS;
        let arc = cell * 0.55;
        if (result.from < 0) {
          pts.push(placeOf(s, 0).slice(1));
          per = OUT_MS;
          arc = cell * 1.2;
          // Out of the yard: a wooden pop, then the token lands on its start square.
          sound.fx.pop({ freq: 500, vol: 0.12 });
          sound.fx.knock({ freq: 620, vol: 0.1, ring: 0.05, when: 0.09 });
        } else {
          for (let p = result.from + 1; p <= result.to; p++) pts.push(p === HOME ? homeSpot(s, k) : placeOf(s, p).slice(1));
        }
        const hops = pts.length - 1;
        anims.set(`${s}${k}`, {
          s,
          k,
          pts,
          t0: now,
          per,
          arc,
          played: 0,
          tick: (i) => {
            if (result.from < 0) return;
            // A wooden token tapping from square to square.
            sound.fx.knock({ freq: 540 + Math.min(i, 6) * 20 + Math.random() * 40, vol: 0.09, ring: 0.045 });
          },
          done: () => landed(s, k, r, result),
        });
        // Anyone sent home waits for the hop to land, then flies back to the yard.
        const landAt = now + hops * per;
        for (const [o, j, p] of result.captured) {
          const from = placeOf(o, p).slice(1);
          anims.set(`${o}${j}`, { s: o, k: j, pts: [from, yardSpot(o, j)], t0: landAt + 120, per: FLY_MS, arc: cell * 2.4, played: 0, spinning: true, done: null });
        }
        invalidate();
      }

      function landed(s, k, r, result) {
        const [x, y] = tokenPoint(s, k);
        if (result.captured.length) {
          const names = [...new Set(result.captured.map(([o]) => NAMES[o]))];
          say(`Bum! ${names.join(' i ')} ${names.length > 1 ? 'idu' : 'ide'} na početak`, 2200);
          // Boing!
          sound.tone({ freq: 170, type: 'triangle', dur: 0.2, vol: 0.14, glide: 560, echo: 0.1 });
          sound.tone({ freq: 560, type: 'sine', dur: 0.36, vol: 0.12, glide: 210, when: 0.13, echo: 0.15 });
          sound.noise({ dur: 0.5, vol: 0.05, type: 'bandpass', freq: 600, sweep: 2600, q: 0.8, when: 0.12 });
          for (const [o] of result.captured) {
            ring(x, y, o);
            for (let i = 0; i < 18; i++) {
              const a = Math.random() * TAU;
              const v = 80 + Math.random() * 160;
              emit(x, y, Math.cos(a) * v, Math.sin(a) * v, 400 + Math.random() * 400, 6 + Math.random() * 6, i % 3 === 0 ? 5 : o);
            }
          }
        }
        if (result.home && !result.won) say('Figura je stigla kući!', 1800);
        if (result.home) {
          // Home: the token drops in, and the marimba answers.
          sound.fx.knock({ freq: 420, vol: 0.12, ring: 0.07 });
          sound.chime(penta(4, 60), { vol: 0.16, when: 0.06 });
          sound.chime(penta(7, 60), { vol: 0.14, when: 0.15 });
          ring(x, y, 4);
          for (let i = 0; i < 16; i++) {
            const a = Math.random() * TAU;
            const v = 60 + Math.random() * 140;
            emit(x, y, Math.cos(a) * v, Math.sin(a) * v, 500 + Math.random() * 500, 6 + Math.random() * 7, i % 2 ? 4 : s);
          }
        } else if (result.from >= 0 && SAFE.has(absOf(s, result.to))) {
          sound.fx.knock({ freq: 1200, vol: 0.07, ring: 0.03 }); // a light tick on a safe square
        }
        const wait = result.captured.length ? FLY_MS + 220 : result.home ? 450 : 160;
        if (result.won) {
          game.ranks.push(s);
          later(() => seatFinished(s, r), wait);
        } else {
          later(() => endTurn(r, result.captured.length > 0), wait);
        }
        invalidate();
      }

      function seatFinished(s) {
        const active = activeCount(game);
        if (game.ranks.length >= active - 1) {
          // Whoever is left comes last.
          for (let o = 0; o < 4; o++) if (isOn(game, o) && !game.ranks.includes(o)) game.ranks.push(o);
          gameOver(true);
        } else if (game.ranks.length === 1 && !game.keep) {
          gameOver(false);
        } else {
          sound.ui.score(game.ranks.length + 4);
          endTurn(0, false);
        }
      }

      function say(str, ms) {
        note = str;
        noteUntil = performance.now() + ms;
        later(invalidate, ms + 20);
      }

      function endTurn(r) {
        if (phase !== 'play') return;
        pending = null;
        const s = game.turn;
        game.again = r === 6 && !game.ranks.includes(s);
        if (!game.again) game.turn = nextSeat(game, s);
        startTurn();
      }

      function gameOver(final) {
        finalOver = final;
        phase = 'over';
        step = 'idle';
        overAt = performance.now();
        celebrateUntil = overAt + 3200;
        store.set('game', null);
        ctx.setBusy(false);
        buildButtons();
        sound.ui.win();
        sound.fx.rattle({ n: 6, vol: 0.11, when: 0.7, freq: 2200, body: 460, gap: 0.06 }); // the dice shaken for joy
        const w = game.ranks[0];
        const cx = bx + S / 2;
        const cy = by + S * 0.42;
        for (let i = 0; i < 70; i++) {
          const a = Math.random() * TAU;
          const v = 100 + Math.random() * 280;
          emit(cx, cy, Math.cos(a) * v, Math.sin(a) * v - 60, 900 + Math.random() * 1000, 7 + Math.random() * 10, i % 3 === 0 ? 4 : i % 3 === 1 ? w : 5);
        }
        ring(cx, cy, w);
        invalidate();
      }

      function keepPlaying() {
        game.keep = true;
        phase = 'play';
        ctx.setBusy(true);
        buildButtons();
        endTurn(0);
      }

      // ---------------------------------------------- token positions --

      function activeAnim(a, now) {
        const n = a.pts.length - 1;
        const t = (now - a.t0) / a.per;
        if (t <= 0) return [a.pts[0][0], a.pts[0][1], 0, 0];
        if (t >= n) return [a.pts[n][0], a.pts[n][1], 0, 1];
        const i = Math.floor(t);
        let u = t - i;
        if (a.spinning) u = easeInOut(u);
        const [x0, y0] = a.pts[i];
        const [x1, y1] = a.pts[i + 1];
        const lift = Math.sin(u * Math.PI);
        return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - lift * a.arc, lift, t / n];
      }

      /** Tokens at rest, with tokens that share a square nudged apart. */
      function restingTokens() {
        const list = [];
        const groups = new Map();
        for (let s = 0; s < 4; s++) {
          if (!isOn(game, s)) continue;
          for (let k = 0; k < 4; k++) {
            if (anims.has(`${s}${k}`)) continue;
            const p = game.pos[s][k];
            if (p < 0) {
              const [x, y] = yardSpot(s, k);
              list.push({ s, k, x, y, scale: 1 });
            } else if (p === HOME) {
              const [x, y] = homeSpot(s, k);
              list.push({ s, k, x, y, scale: 0.6 });
            } else {
              const [key, x, y] = placeOf(s, p);
              const item = { s, k, x, y, scale: 1 };
              list.push(item);
              if (!groups.has(key)) groups.set(key, []);
              groups.get(key).push(item);
            }
          }
        }
        const d = cell * 0.17;
        const OFF = {
          2: [[-1, -1], [1, 1]],
          3: [[-1, -1], [1, -1], [0, 1]],
          4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
        };
        for (const items of groups.values()) {
          if (items.length < 2) continue;
          const offs = OFF[Math.min(4, items.length)];
          items.forEach((it, i) => {
            const o = offs[i % offs.length];
            it.x += o[0] * d;
            it.y += o[1] * d;
            it.scale = 0.78;
          });
        }
        list.sort((a, b) => a.y - b.y);
        return list;
      }

      function tokenPoint(s, k) {
        for (const t of restingTokens()) if (t.s === s && t.k === k) return [t.x, t.y];
        const p = game.pos[s][k];
        if (p < 0) return yardSpot(s, k);
        if (p === HOME) return homeSpot(s, k);
        return placeOf(s, p).slice(1);
      }

      // -------------------------------------------------- particles --

      function emit(x, y, vx, vy, life, size, kind) {
        if (pn >= MAXP) return;
        const i = pn++;
        ptx[i] = x;
        pty[i] = y;
        pvx[i] = vx;
        pvy[i] = vy;
        plife[i] = life;
        pmax[i] = life;
        psize[i] = size;
        pkind[i] = kind;
        pshape[i] = Math.floor(Math.random() * 3);
        prot[i] = Math.random() * TAU;
        pspin[i] = (Math.random() - 0.5) * 12;
      }

      function ring(x, y, kind) {
        if (rn >= MAXR) return;
        rgx[rn] = x;
        rgy[rn] = y;
        rage[rn] = 0;
        rkind[rn] = kind;
        rn++;
      }

      function updateEffects(dt) {
        const s = dt / 1000;
        const drag = Math.pow(0.1, s);
        for (let i = 0; i < pn; ) {
          plife[i] -= dt;
          if (plife[i] <= 0) {
            pn--;
            ptx[i] = ptx[pn];
            pty[i] = pty[pn];
            pvx[i] = pvx[pn];
            pvy[i] = pvy[pn];
            plife[i] = plife[pn];
            pmax[i] = pmax[pn];
            psize[i] = psize[pn];
            pkind[i] = pkind[pn];
            pshape[i] = pshape[pn];
            prot[i] = prot[pn];
            pspin[i] = pspin[pn];
            continue;
          }
          ptx[i] += pvx[i] * s;
          pty[i] += pvy[i] * s;
          prot[i] += pspin[i] * s;
          pvx[i] *= drag;
          pvy[i] = pvy[i] * drag + 70 * s;
          i++;
        }
        for (let i = 0; i < rn; ) {
          rage[i] += dt;
          if (rage[i] >= RING_MS) {
            rn--;
            rgx[i] = rgx[rn];
            rgy[i] = rgy[rn];
            rage[i] = rage[rn];
            rkind[i] = rkind[rn];
            continue;
          }
          i++;
        }
      }

      function updateAnims(now) {
        for (const [key, a] of anims) {
          const n = a.pts.length - 1;
          const t = (now - a.t0) / a.per;
          const reached = Math.min(n, Math.floor(t));
          while (a.played < reached) {
            a.played++;
            if (a.tick) a.tick(a.played);
          }
          if (a.spinning && t > 0 && !a.whoosh) {
            a.whoosh = true;
            sound.noise({ dur: 0.5, vol: 0.045, type: 'bandpass', freq: 900, sweep: 300, q: 0.9 });
          }
          if (t >= n) {
            anims.delete(key);
            if (a.spinning) {
              const [x, y] = a.pts[n];
              sound.fx.knock({ freq: 440, vol: 0.09, ring: 0.06 }); // back in the yard
              for (let i = 0; i < 8; i++) {
                const ang = Math.random() * TAU;
                emit(x, y, Math.cos(ang) * 60, Math.sin(ang) * 60, 350, 5 + Math.random() * 4, a.s);
              }
            }
            if (a.done) a.done();
          }
        }
      }

      // ------------------------------------------------------- loop --

      function invalidate() {
        if (raf || !W || document.hidden) return;
        lastNow = performance.now();
        raf = requestAnimationFrame(frame);
      }

      function animating(now) {
        if (anims.size || pn || rn) return true;
        if (phase === 'play' && (step === 'rolling' || step === 'choose' || step === 'auto')) return true;
        if (phase === 'over' && now < celebrateUntil) return true;
        return false;
      }

      function frame(now) {
        raf = 0;
        const dt = Math.min(50, Math.max(0, now - lastNow));
        lastNow = now;
        updateAnims(now);
        updateEffects(dt);
        if (phase === 'over' && now < celebrateUntil && Math.random() < 0.35) {
          const w = game.ranks[0];
          emit(bx + 30 + Math.random() * (S - 60), by + 10, (Math.random() - 0.5) * 40, 40 + Math.random() * 60, 1400, 6 + Math.random() * 8, Math.random() < 0.5 ? w : 4);
        }
        render(now);
        if (!document.hidden && animating(now)) raf = requestAnimationFrame(frame);
      }

      // ---------------------------------------------------- drawing --

      function text(str, x, y, size, color, weight = 600, align = 'center') {
        g.font = `${weight} ${size}px ${P.font}`;
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.fillStyle = color;
        g.fillText(str, x, y);
      }

      function drawToken(s, x, y, scale, lift = 0) {
        const k = tokenScale * scale * (1 + lift * 0.18);
        const half = tokenHalf * k;
        g.drawImage(tokenArt[s], x - half, y - half, half * 2, half * 2);
      }

      function drawTokens(now) {
        const choosing = phase === 'play' && (step === 'choose' || step === 'auto') && human(game.turn);
        const resting = restingTokens();
        const pulse = 0.5 + 0.5 * Math.sin((now / PULSE_MS) * TAU);
        // Glows and rings under the tokens that can move.
        if (choosing) {
          // A flat disc and a ring that keeps spreading: "this one can move".
          const ph = ((now / PULSE_MS) % 1 + 1) % 1;
          for (const t of resting) {
            if (t.s !== game.turn || !options.includes(t.k)) continue;
            g.fillStyle = rgba(RGB[t.s], 0.3 + 0.15 * pulse);
            g.beginPath();
            g.arc(t.x, t.y + 2, cell * 0.62, 0, TAU);
            g.fill();
            g.strokeStyle = '#ffffff';
            g.lineWidth = 2.5;
            g.beginPath();
            g.arc(t.x, t.y + 2, cell * 0.62, 0, TAU);
            g.stroke();
            g.strokeStyle = rgba([255, 255, 255], 0.8 * (1 - ph));
            g.lineWidth = 2;
            g.beginPath();
            g.arc(t.x, t.y + 2, cell * (0.62 + 0.4 * easeOut(ph)), 0, TAU);
            g.stroke();
          }
        }
        for (const t of resting) {
          const bob = choosing && t.s === game.turn && options.includes(t.k) ? 1 + 0.07 * pulse : 1;
          drawToken(t.s, t.x, t.y, t.scale * bob);
        }
        // Moving tokens on top.
        for (const a of anims.values()) {
          const [x, y, lift] = activeAnim(a, now);
          drawToken(a.s, x, y, 1, lift);
        }
      }

      function drawRings() {
        for (let i = 0; i < rn; i++) {
          const p = rage[i] / RING_MS;
          const e = easeOut(p);
          g.globalAlpha = (1 - p) * 0.8;
          g.strokeStyle = rkind[i] < 4 ? LIGHTER[rkind[i]] : '#fde68a';
          g.lineWidth = 3 * (1 - p) + 1;
          g.beginPath();
          g.arc(rgx[i], rgy[i], cell * (0.4 + 1.5 * e), 0, TAU);
          g.stroke();
        }
        g.globalAlpha = 1;
      }

      /** Confetti: flat pieces that tumble and shrink away at the end, never fade. */
      function drawParticles() {
        if (!pn) return;
        for (let i = 0; i < pn; i++) {
          const life = plife[i] / pmax[i];
          const size = psize[i] * (life < 0.2 ? life * 5 : 1);
          const cs = Math.cos(prot[i]) * dpr;
          const sn = Math.sin(prot[i]) * dpr;
          g.setTransform(cs, sn, -sn, cs, ptx[i] * dpr, pty[i] * dpr);
          g.drawImage(confetti[pkind[i]][pshape[i]], -size, -size, size * 2, size * 2);
        }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      // The die.
      const dieM = { cur: null };

      function dieMatrix(value, a, b, c) {
        let m = FACE_TURN[value];
        m = mul(rx(a), m);
        m = mul(ry(b), m);
        m = mul(rz(c), m);
        return mul(TILT, m);
      }

      function drawDie(now, seat) {
        let value = game.last || 6;
        let a = 0;
        let b = 0;
        let c = 0;
        let hop = 0;
        let squash = 0;
        if (phase === 'play' && step === 'rolling') {
          const t = clamp01((now - rollStart) / ROLL_MS);
          const e = 1 - (1 - t) ** 3;
          a = spin[0] * (1 - e);
          b = spin[1] * (1 - e);
          c = spin[2] * (1 - e);
          value = rollValue;
          // Two bounces that die away.
          const bounce = Math.abs(Math.sin(t * Math.PI * 2.2));
          hop = bounce * 46 * (1 - t) * (1 - t);
          squash = t > 0.85 ? Math.sin(((t - 0.85) / 0.15) * Math.PI) * 0.06 : 0;
        }
        const m = dieMatrix(value, a, b, c);
        dieM.cur = m;
        const s = dieS;
        const cx = dieX;
        const cy = dieY - hop;
        // A hard, flat shadow that shrinks while the die is in the air.
        const sw = s * 1.55 * (1 - hop / 160);
        g.fillStyle = 'rgba(3, 6, 18, 0.45)';
        g.beginPath();
        g.ellipse(cx, dieY + s * 1.42, sw, sw * 0.24, 0, 0, TAU);
        g.fill();
        const proj = CORNERS.map((v) => {
          const p = apply(m, v);
          return [cx + p[0] * s, cy + p[1] * s * (1 - squash)];
        });
        const outline = hull(proj);
        g.beginPath();
        outline.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.fillStyle = '#a9a294';
        g.strokeStyle = '#a9a294';
        g.lineJoin = 'round';
        g.lineWidth = s * 0.22;
        g.fill();
        g.stroke();
        for (const f of FACES) {
          const n = apply(m, f.n);
          if (n[2] <= 0.015) continue;
          const u = apply(m, f.u);
          const v = apply(m, f.v);
          const lightness = 0.6 + 0.4 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
          const fx = cx + n[0] * s;
          const fy = cy + n[1] * s * (1 - squash);
          g.setTransform(dpr * u[0] * s, dpr * u[1] * s * (1 - squash), dpr * v[0] * s, dpr * v[1] * s * (1 - squash), dpr * fx, dpr * fy);
          const r = Math.round(255 * lightness);
          const gg = Math.round(251 * lightness);
          const bb = Math.round(240 * lightness);
          g.fillStyle = `rgb(${r}, ${gg}, ${bb})`;
          g.beginPath();
          g.roundRect(-0.9, -0.9, 1.8, 1.8, 0.34);
          g.fill();
          const shade = 0.75 + 0.25 * lightness;
          g.fillStyle = f.val === 1 ? `rgb(${Math.round(225 * shade)}, ${Math.round(29 * shade)}, ${Math.round(72 * shade)})` : `rgb(${Math.round(30 * shade)}, ${Math.round(42 * shade)}, ${Math.round(80 * shade)})`;
          g.beginPath();
          for (const [pu, pv] of PIPS[f.val]) {
            const pr = f.val === 1 ? 0.27 : 0.18;
            g.moveTo(pu * 0.5 + pr, pv * 0.5);
            g.arc(pu * 0.5, pv * 0.5, pr, 0, TAU);
          }
          g.fill();
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }

      const find = (id) => buttons.find((b) => b.id === id);

      function button(b, { fill, stroke = null, alpha = 1 }) {
        const down = pressedId === b.id;
        const k = down ? 0.95 : 1;
        const w = b.w * k;
        const h = b.h * k;
        const x = b.x + (b.w - w) / 2;
        const y = b.y + (b.h - h) / 2;
        g.globalAlpha = alpha;
        g.beginPath();
        g.roundRect(x, y, w, h, Math.min(20, h / 2));
        g.fillStyle = fill;
        g.fill();
        if (stroke) {
          g.strokeStyle = stroke;
          g.lineWidth = 2;
          g.stroke();
        }
        g.globalAlpha = 1;
        return { x, y, w, h, k };
      }

      const SURFACE = '#18244b';
      const SURFACE_EDGE = 'rgba(255, 255, 255, 0.16)';
      const MUTED = '#121c3e';

      /** A token and a name, centred together on x. */
      function nameplate(s, x, y, size, label = NAMES[s], color = HEX[s]) {
        g.font = `600 ${size}px ${P.font}`;
        const tw = g.measureText(label).width;
        const r = size * 0.5;
        const total = r * 2 + 12 + tw;
        const left = x - total / 2;
        drawToken(s, left + r, y, (r / (cell * 0.38)) * 1.0);
        text(label, left + r * 2 + 12, y + 1, size, color, 600, 'left');
      }

      function tokenRow(y) {
        const gapX = 46;
        for (let s = 0; s < 4; s++) drawToken(s, pcx + (s - 1.5) * gapX, y, 1.15);
      }

      function hintFor() {
        const s = game.turn;
        const you = human(s);
        if (step === 'wait') {
          if (performance.now() < noteUntil) return note;
          if (game.again) return you ? 'Šestica! Baci opet' : 'Šestica! Baca opet';
          return you ? 'Ti si na potezu: baci kocku' : 'Računar je na potezu';
        }
        if (step === 'rolling') return 'Kocka se kotrlja...';
        if (step === 'none') return 'Ovaj put nema poteza';
        if (step === 'choose') return 'Dodirni označenu figuru';
        if (performance.now() < noteUntil) return note;
        if (step === 'auto') return you ? 'Tvoja figura se pomjera' : 'Računar je na potezu';
        return you ? '' : 'Računar je na potezu';
      }

      function drawPlayPanel(now) {
        const s = game.turn;
        const top = by + 84;
        nameplate(s, pcx, top, 42);
        const hint = hintFor();
        g.font = `400 22px ${P.font}`;
        const hintSize = Math.min(22, Math.floor((22 * (pw - 24)) / Math.max(1, g.measureText(hint).width)));
        text(hint, pcx, top + 52, hintSize, step === 'none' ? 'rgba(240, 249, 255, 0.5)' : P.dim, 400);
        drawDie(now, s);
        const rb = find('roll');
        const can = step === 'wait' && human(s);
        if (can) {
          const r = button(rb, { fill: HEX[s] });
          text('Baci', r.x + r.w / 2, r.y + r.h / 2 + 1, 32 * r.k, DARK, 600);
        } else {
          const r = button(rb, { fill: MUTED, stroke: 'rgba(255, 255, 255, 0.08)' });
          text('Baci', r.x + r.w / 2, r.y + r.h / 2 + 1, 32, 'rgba(240, 249, 255, 0.28)', 600);
        }
      }

      function drawSetup() {
        // Each corner is its seat's switch.
        for (const b of buttons) {
          if (!b.kind) continue;
          const sel = seats[b.seat] === b.kind;
          const r = sel
            ? button(b, { fill: b.kind === 'off' ? '#475569' : HEX[b.seat] })
            : button(b, { fill: '#0d1633', stroke: 'rgba(255, 255, 255, 0.14)' });
          const label = b.kind === 'off' ? 'Ne igra' : b.kind === 'human' ? 'Igrač' : 'Računar';
          const color = sel ? (b.kind === 'off' ? P.white : DARK) : 'rgba(240, 249, 255, 0.6)';
          text(label, r.x + r.w / 2, r.y + r.h / 2 + 1, 22 * r.k, color, 600);
        }
        const top = by + 82;
        tokenRow(top);
        text('Ne ljuti se', pcx, top + 66, 52, P.white, 600);
        text('Odaberi ko igra kojom bojom', pcx, top + 122, 21, P.dim, 400);
        text('Šesticom izvodiš figuru.', pcx, top + 182, 20, 'rgba(240, 249, 255, 0.42)', 400);
        text('Zvjezdice su sigurna polja.', pcx, top + 210, 20, 'rgba(240, 249, 255, 0.42)', 400);
        const n = seats.filter((k) => k !== 'off').length;
        const sb = find('start');
        if (n >= 2) {
          const r = button(sb, { fill: P.gold });
          text('Kreni', r.x + r.w / 2, r.y + r.h / 2 + 1, 32 * r.k, DARK, 600);
        } else {
          const r = button(sb, { fill: MUTED, stroke: 'rgba(255, 255, 255, 0.08)' });
          text('Kreni', r.x + r.w / 2, r.y + r.h / 2 + 1, 32, 'rgba(240, 249, 255, 0.3)', 600);
          text('Odaberi bar dva igrača', pcx, sb.y - 28, 20, P.coral, 600);
        }
      }

      function drawResume() {
        const top = by + 82;
        tokenRow(top);
        text('Ne ljuti se', pcx, top + 66, 52, P.white, 600);
        text('Tvoja igra te čeka', pcx, top + 122, 22, P.dim, 400);
        nameplate(game.turn, pcx, top + 190, 28, `${NAMES[game.turn]} je na potezu`);
        const cb = find('continue');
        let r = button(cb, { fill: P.gold });
        text('Nastavi', r.x + r.w / 2, r.y + r.h / 2 + 1, 30 * r.k, DARK, 600);
        const nb = find('new');
        r = button(nb, { fill: SURFACE, stroke: SURFACE_EDGE });
        text('Nova igra', r.x + r.w / 2, r.y + r.h / 2 + 1, 24 * r.k, P.white, 600);
      }

      const PLACE = ['1.', '2.', '3.', '4.'];

      function drawOver(now) {
        const a = easeOut(clamp01((now - overAt - 250) / 500));
        const w = game.ranks[0];
        // Over the board: a card for the winner.
        g.globalAlpha = a * 0.55;
        g.fillStyle = '#050816';
        g.beginPath();
        g.roundRect(bx, by, S, S, 20);
        g.fill();
        g.globalAlpha = a;
        const cx = bx + S / 2;
        const cy = by + S / 2 + (1 - a) * 18;
        const cw = 380;
        const ch = 260;
        g.beginPath();
        g.roundRect(cx - cw / 2, cy - ch / 2, cw, ch, 24);
        g.fillStyle = '#111b3f';
        g.fill();
        g.strokeStyle = HEX[w];
        g.lineWidth = 3;
        g.stroke();
        const pop = clamp01((now - overAt - 350) / 450);
        const bounce = pop < 1 ? 1 + Math.sin(pop * Math.PI) * 0.18 : 1;
        g.fillStyle = rgba(RGB[w], 0.22);
        g.beginPath();
        g.arc(cx, cy - 52, 50, 0, TAU);
        g.fill();
        drawToken(w, cx, cy - 54, 2.5 * bounce);
        const winLine = `${NAMES[w]} pobjeđuje!`;
        g.font = `600 50px ${P.font}`;
        text(winLine, cx, cy + 38, Math.min(50, Math.floor((50 * (cw - 36)) / g.measureText(winLine).width)), HEX[w], 600);
        text(finalOver ? 'Bravo svima' : 'Lijepo odigrano!', cx, cy + 86, 22, P.dim, 400);
        g.globalAlpha = 1;
        // In the panel: the places, and what next.
        const top = by + 86;
        text(finalOver ? 'Konačni poredak' : 'Prvi u cilju', pcx, top, 24, P.dim, 600);
        game.ranks.forEach((s, i) => {
          const y = top + 50 + i * 54;
          const x0 = px + 18;
          const x1 = px + pw - 18;
          g.globalAlpha = a;
          g.beginPath();
          g.roundRect(x0, y - 23, x1 - x0, 46, 23);
          g.fillStyle = i === 0 ? rgba(RGB[s], 0.2) : '#151f44';
          g.fill();
          text(PLACE[i], x0 + 18, y + 1, 22, i === 0 ? P.gold : P.dim, 600, 'left');
          drawToken(s, x0 + 78, y, 0.85);
          text(NAMES[s], x0 + 98, y + 1, 24, HEX[s], 600, 'left');
          const nameEnd = x0 + 98 + g.measureText(NAMES[s]).width;
          const tag = game.seats[s] === 'computer' ? 'Računar' : 'Igrač';
          g.font = `400 20px ${P.font}`;
          if (x1 - 18 - g.measureText(tag).width > nameEnd + 12) text(tag, x1 - 18, y + 1, 20, 'rgba(240, 249, 255, 0.45)', 400, 'right');
          g.globalAlpha = 1;
        });
        const pb = find('primary');
        let r = button(pb, { fill: P.gold, alpha: a });
        g.globalAlpha = a;
        text(finalOver ? 'Igraj opet' : 'Igraj dalje', r.x + r.w / 2, r.y + r.h / 2 + 1, 30 * r.k, DARK, 600);
        const nb = find('new');
        r = button(nb, { fill: SURFACE, stroke: SURFACE_EDGE, alpha: a });
        g.globalAlpha = a;
        text('Nova igra', r.x + r.w / 2, r.y + r.h / 2 + 1, 24 * r.k, P.white, 600);
        g.globalAlpha = 1;
      }

      function render(now) {
        if (!g || !backdrop) return;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.drawImage(backdrop, 0, 0, W, H);
        if (phase === 'setup') {
          drawSetup();
        } else {
          drawTokens(now);
          drawRings();
          if (phase === 'play') drawPlayPanel(now);
          else if (phase === 'resume') drawResume();
          else drawOver(now);
        }
        drawParticles();
      }

      // ----------------------------------------------------- input --

      function local(e) {
        const r = canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      }

      function buttonAt(x, y) {
        for (const b of buttons) {
          if (x >= b.x - 4 && x <= b.x + b.w + 4 && y >= b.y - 4 && y <= b.y + b.h + 4) return b;
        }
        return null;
      }

      const onDie = (x, y) => Math.hypot(x - dieX, y - dieY) <= dieS * 1.9;

      /** The movable token nearest a tap, within a generous reach. */
      function tokenAt(x, y) {
        if (phase !== 'play' || step !== 'choose' || !human(game.turn)) return -1;
        let best = -1;
        let bestD = cell * 1.3;
        for (const t of restingTokens()) {
          if (t.s !== game.turn || !options.includes(t.k)) continue;
          const d = Math.hypot(t.x - x, t.y - y);
          if (d < bestD) {
            bestD = d;
            best = t.k;
          }
        }
        return best;
      }

      function targetAt(x, y) {
        const b = buttonAt(x, y);
        if (b) return b.id;
        if (phase === 'play' && onDie(x, y)) return 'die';
        const k = tokenAt(x, y);
        if (k >= 0) return `token-${k}`;
        return null;
      }

      function onDown(e) {
        if (pointerId !== null) return;
        const [x, y] = local(e);
        const id = targetAt(x, y);
        if (!id) return;
        pointerId = e.pointerId;
        pressedId = id;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        invalidate();
      }

      function onUp(e) {
        if (e.pointerId !== pointerId) return;
        pointerId = null;
        const id = pressedId;
        pressedId = null;
        const [x, y] = local(e);
        invalidate();
        if (!id) return;
        // Tokens forgive a finger that slid a little; buttons must still be under it.
        const now = id.startsWith('token-') ? `token-${tokenAt(x, y)}` : targetAt(x, y);
        if (now !== id) return;
        act(id);
      }

      function onCancel(e) {
        if (e.pointerId !== pointerId) return;
        pointerId = null;
        pressedId = null;
        invalidate();
      }

      function act(id) {
        if (phase === 'setup') {
          const b = find(id);
          if (b && b.kind) {
            if (seats[b.seat] !== b.kind) {
              seats[b.seat] = b.kind;
              store.set('seats', seats);
              sound.chime(penta(b.seat * 2 + SEAT_KINDS.indexOf(b.kind), 60), { vol: 0.11 });
              ensureBoard();
            }
            invalidate();
            return;
          }
          if (id === 'start') {
            if (seats.filter((k) => k !== 'off').length < 2) {
              sound.ui.wrong();
              return;
            }
            sound.ui.tap();
            startGame(true);
          }
          return;
        }
        if (phase === 'resume') {
          if (id === 'continue') {
            sound.ui.tap();
            startGame(false);
          } else if (id === 'new') {
            sound.ui.tap();
            toSetup();
          }
          return;
        }
        if (phase === 'play') {
          if ((id === 'roll' || id === 'die') && step === 'wait' && human(game.turn)) {
            roll();
          } else if (id.startsWith('token-')) {
            move(Number(id.slice(6)));
          }
          return;
        }
        if (phase === 'over') {
          if (id === 'primary') {
            sound.ui.tap();
            pn = 0;
            if (finalOver) {
              seats = [...game.seats];
              startGame(true);
            } else {
              keepPlaying();
            }
          } else if (id === 'new') {
            sound.ui.tap();
            pn = 0;
            seats = [...game.seats];
            toSetup();
          }
        }
      }

      /**
       * Closed mid-turn: the board already shows where the move ends, so
       * finish the turn's bookkeeping without the show, then keep the game.
       */
      function settleAndSave() {
        if (step === 'rolling') game.roll = 0;
        if (pending && step === 'moving') {
          const { s, r, result } = pending;
          if (result.won && !game.ranks.includes(s)) game.ranks.push(s);
          const active = activeCount(game);
          if (game.ranks.length >= active - 1 || (result.won && game.ranks.length === 1 && !game.keep)) {
            store.set('game', null);
            return;
          }
          game.again = r === 6 && !game.ranks.includes(s);
          if (!game.again) game.turn = nextSeat(game, s);
          game.roll = 0;
        }
        store.set('game', game);
      }

      function toSetup() {
        clearLater();
        anims.clear();
        phase = 'setup';
        step = 'idle';
        store.set('game', null);
        ctx.setBusy(false);
        ensureBoard();
        buildButtons();
        invalidate();
      }

      function onKey(e) {
        if ((e.key === ' ' || e.key === 'Enter') && phase === 'play' && step === 'wait' && human(game.turn)) {
          e.preventDefault();
          roll();
        } else if (phase === 'play' && step === 'choose' && e.key >= '1' && e.key <= '4') {
          const k = Number(e.key) - 1;
          if (options.includes(k)) move(k);
        }
      }

      function onVisibility() {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
        } else {
          invalidate();
        }
      }

      function preventMenu(e) {
        e.preventDefault();
      }

      // ----------------------------------------------------- mount --

      const fit = kit.fitCanvas(el, (w, h) => layout(w, h));
      const canvas = fit.canvas;
      g = fit.ctx;
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('contextmenu', preventMenu);
      window.addEventListener('keydown', onKey);
      document.addEventListener('visibilitychange', onVisibility);
      ctx.setBusy(false);

      return () => {
        if (phase === 'play') settleAndSave();
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        clearLater();
        anims.clear();
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('contextmenu', preventMenu);
        window.removeEventListener('keydown', onKey);
        document.removeEventListener('visibilitychange', onVisibility);
        fit.dispose();
        ctx.setBusy(false);
        W = 0;
      };
    },
  });
})();

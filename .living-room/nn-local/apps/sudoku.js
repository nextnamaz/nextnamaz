/*
 * Sudoku, for the living-room catalog (Raspberry Pi touchscreen, 1024x600).
 *
 * The classic 9x9 number puzzle. The grid is on the left and a big number pad
 * on the right, so a hand never covers the puzzle. Tap a cell, then a number.
 *
 * Puzzles are made on the spot: a random full grid by backtracking, then
 * clues taken away in mirrored pairs while a solver confirms the answer is
 * still the only one. Easy needs only "one number fits here" steps, Medium
 * also "this number fits only here", Hard is the sparsest of a few tries.
 * That takes a few milliseconds, so nothing is precomputed.
 *
 * One canvas. The sky and the grid's tiles are painted once; the loop runs
 * only while something animates, and the clock repaints once a second.
 */
(() => {
  'use strict';

  // ------------------------------------------------------------ rules --

  const ROW_OF = new Uint8Array(81);
  const COL_OF = new Uint8Array(81);
  const BOX_OF = new Uint8Array(81);
  for (let i = 0; i < 81; i++) {
    ROW_OF[i] = (i / 9) | 0;
    COL_OF[i] = i % 9;
    BOX_OF[i] = ((ROW_OF[i] / 3) | 0) * 3 + ((COL_OF[i] / 3) | 0);
  }

  /** The 27 units: rows 0-8, columns 9-17, boxes 18-26. */
  const UNITS = [];
  for (let r = 0; r < 9; r++) UNITS.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
  for (let c = 0; c < 9; c++) UNITS.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
  for (let b = 0; b < 9; b++) {
    UNITS.push(Array.from({ length: 9 }, (_, k) => (((b / 3) | 0) * 3 + ((k / 3) | 0)) * 9 + (b % 3) * 3 + (k % 3)));
  }
  const unitsOf = (i) => [ROW_OF[i], 9 + COL_OF[i], 18 + BOX_OF[i]];
  const PEERS = Array.from({ length: 81 }, (_, i) => {
    const s = new Set();
    for (const u of unitsOf(i)) for (const j of UNITS[u]) if (j !== i) s.add(j);
    return Uint8Array.from(s);
  });

  const ALL = 0x3fe; // bits 1..9
  const POP = new Uint8Array(1024);
  for (let m = 1; m < 1024; m++) POP[m] = POP[m >> 1] + (m & 1);
  const lowDigit = (m) => 31 - Math.clz32(m & -m);

  /**
   * Counts solutions up to `limit`, with bitmasks and the most constrained
   * cell first. With `random` it tries digits in random order (to fill an
   * empty grid); `out` receives the first solution found.
   */
  function countSolutions(grid, limit, random, out) {
    const g = Uint8Array.from(grid);
    const rows = new Uint16Array(9);
    const cols = new Uint16Array(9);
    const boxes = new Uint16Array(9);
    const empties = [];
    for (let i = 0; i < 81; i++) {
      const v = g[i];
      if (!v) {
        empties.push(i);
        continue;
      }
      const bit = 1 << v;
      if ((rows[ROW_OF[i]] | cols[COL_OF[i]] | boxes[BOX_OF[i]]) & bit) return 0;
      rows[ROW_OF[i]] |= bit;
      cols[COL_OF[i]] |= bit;
      boxes[BOX_OF[i]] |= bit;
    }
    const n = empties.length;
    let count = 0;
    const rec = (depth) => {
      if (depth === n) {
        count++;
        if (out && count === 1) out.set(g);
        return count >= limit;
      }
      let bestK = -1;
      let bestMask = 0;
      let bestCount = 10;
      for (let k = depth; k < n; k++) {
        const i = empties[k];
        const m = ALL & ~(rows[ROW_OF[i]] | cols[COL_OF[i]] | boxes[BOX_OF[i]]);
        const c = POP[m];
        if (c < bestCount) {
          bestCount = c;
          bestK = k;
          bestMask = m;
          if (c <= 1) break;
        }
      }
      if (bestCount === 0) return false;
      const cell = empties[bestK];
      empties[bestK] = empties[depth];
      empties[depth] = cell;
      const r = ROW_OF[cell];
      const c = COL_OF[cell];
      const b = BOX_OF[cell];
      const order = [];
      for (let d = 1; d <= 9; d++) if (bestMask & (1 << d)) order.push(d);
      if (random) {
        for (let j = order.length - 1; j > 0; j--) {
          const x = Math.floor(random() * (j + 1));
          const t = order[j];
          order[j] = order[x];
          order[x] = t;
        }
      }
      for (const d of order) {
        const bit = 1 << d;
        g[cell] = d;
        rows[r] |= bit;
        cols[c] |= bit;
        boxes[b] |= bit;
        if (rec(depth + 1)) return true;
        g[cell] = 0;
        rows[r] &= ~bit;
        cols[c] &= ~bit;
        boxes[b] &= ~bit;
      }
      empties[depth] = empties[bestK];
      empties[bestK] = cell;
      return false;
    };
    rec(0);
    return count;
  }

  /**
   * Solves with simple steps only: a cell with one possible digit, and (with
   * `hidden`) a digit with one possible cell in a unit. True when that is
   * enough to finish, so the puzzle never needs guessing at that level.
   */
  function logicSolvable(grid, hidden) {
    const g = Uint8Array.from(grid);
    const rows = new Uint16Array(9);
    const cols = new Uint16Array(9);
    const boxes = new Uint16Array(9);
    let filled = 0;
    const place = (i, d) => {
      g[i] = d;
      const bit = 1 << d;
      rows[ROW_OF[i]] |= bit;
      cols[COL_OF[i]] |= bit;
      boxes[BOX_OF[i]] |= bit;
      filled++;
    };
    for (let i = 0; i < 81; i++) {
      if (g[i]) {
        const d = g[i];
        g[i] = 0;
        place(i, d);
      }
    }
    const free = (i) => ALL & ~(rows[ROW_OF[i]] | cols[COL_OF[i]] | boxes[BOX_OF[i]]);
    let progress = true;
    while (filled < 81 && progress) {
      progress = false;
      for (let i = 0; i < 81; i++) {
        if (g[i]) continue;
        const m = free(i);
        if (!m) return false;
        if (POP[m] === 1) {
          place(i, lowDigit(m));
          progress = true;
        }
      }
      if (progress || !hidden) continue;
      for (const unit of UNITS) {
        for (let d = 1; d <= 9; d++) {
          const bit = 1 << d;
          let where = -1;
          let n = 0;
          for (const i of unit) {
            if (g[i] === d) {
              n = -1;
              break;
            }
            if (!g[i] && free(i) & bit) {
              where = i;
              n++;
            }
          }
          if (n === 1) {
            place(where, d);
            progress = true;
          }
        }
      }
    }
    return filled === 81;
  }

  const LEVELS = {
    easy: { name: 'Easy', target: 38, logic: 'naked', tries: 1 },
    medium: { name: 'Medium', target: 30, logic: 'hidden', tries: 1 },
    hard: { name: 'Hard', target: 22, logic: null, tries: 8 },
  };
  const LEVEL_IDS = ['easy', 'medium', 'hard'];

  /** Takes clues away in mirrored pairs while the answer stays unique (and fair). */
  function carve(solution, cfg, random) {
    const puzzle = Uint8Array.from(solution);
    const order = [];
    for (let i = 0; i <= 40; i++) order.push(i);
    for (let j = order.length - 1; j > 0; j--) {
      const x = Math.floor(random() * (j + 1));
      const t = order[j];
      order[j] = order[x];
      order[x] = t;
    }
    let givens = 81;
    for (const i of order) {
      if (givens <= cfg.target) break;
      const k = 80 - i;
      const a = puzzle[i];
      const b = puzzle[k];
      puzzle[i] = 0;
      puzzle[k] = 0;
      const ok =
        countSolutions(puzzle, 2) === 1 && (!cfg.logic || logicSolvable(puzzle, cfg.logic === 'hidden'));
      if (ok) {
        givens -= i === k ? 1 : 2;
      } else {
        puzzle[i] = a;
        puzzle[k] = b;
      }
    }
    return { puzzle, givens };
  }

  function generate(levelId, random = Math.random) {
    const cfg = LEVELS[levelId] || LEVELS.easy;
    let best = null;
    for (let t = 0; t < cfg.tries; t++) {
      const solution = new Uint8Array(81);
      countSolutions(new Uint8Array(81), 1, random, solution);
      const { puzzle, givens } = carve(solution, cfg, random);
      // For Hard, the fewest clues wins, and one that needs more than the
      // simple steps counts as a little sparser.
      const score = cfg.tries > 1 ? givens - (logicSolvable(puzzle, true) ? 0 : 1.5) : 0;
      if (!best || score < best.score) best = { puzzle, solution, score };
    }
    return { givens: best.puzzle, solution: best.solution };
  }

  const toStr = (a) => Array.from(a).join('');
  const fromStr = (s) => Uint8Array.from(String(s), (ch) => Number(ch) || 0);
  const validGrid = (s) => typeof s === 'string' && /^[0-9]{81}$/.test(s);

  /** m:ss, or h:mm:ss past an hour. */
  function clock(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'sudoku',
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const P = ctx.palette;
      const TAU = Math.PI * 2;
      const DARK = '#0b1430';
      const TILE = '#111b3f';
      const SURFACE = '#18244b';
      const SURFACE_LIT = '#21346a';
      const EDGE = 'rgba(255, 255, 255, 0.14)';
      const GOLD = '251, 191, 36';
      const BLUE = '125, 211, 252';
      const WHITE = '240, 249, 255';
      const VIOLET = '167, 139, 250';
      const MINT = '110, 231, 183';
      const LEVEL_TINT = { easy: P.mint, medium: P.blue, hard: P.violet };
      const POP_MS = 260;
      const WAVE_MS = 700;
      const HINT_MS = 900;
      const UNDO_MAX = 300;

      // ------------------------------------------------------ state --

      let W = 0;
      let H = 0;
      let dpr = 1;
      let g = null;
      let backdrop = null;
      let confetti = []; // per colour: [star, strip, dot]

      // Layout, in CSS pixels.
      let gx = 0;
      let gy = 0;
      let cell = 60;
      let gap = 7;
      let gridSize = 0;
      let px = 0;
      let pw = 0;
      const cellX = new Float32Array(9);
      const cellY = new Float32Array(9);
      let buttons = [];

      let phase = 'menu'; // menu | play | done
      let level = LEVEL_IDS.includes(store.get('level', 'easy')) ? store.get('level', 'easy') : 'easy';
      let solution = new Uint8Array(81);
      let given = new Uint8Array(81);
      let val = new Uint8Array(81);
      let notes = new Uint16Array(81);
      let hinted = new Uint8Array(81);
      let conflict = new Uint8Array(81);
      let counts = new Uint8Array(10);
      let selected = -1;
      let focusDigit = 0; // a pad number tapped with no cell chosen
      let notesMode = false;
      let undo = [];
      let hints = 0;
      let elapsed = 0;
      let runSince = 0;
      let shownSecond = -1;
      let finishedMs = 0;
      let newBest = false;
      let doneAt = 0;
      let best = cleanBest(store.get('best', null));
      let saved = readSaved();
      let preview = null; // the menu's faint puzzle when nothing is saved

      // Effects.
      const popAt = new Float64Array(81);
      const waveAt = new Float64Array(81);
      const hintAt = new Float64Array(81);
      const shakeAt = new Float64Array(81);

      const MAXP = 160;
      const ptx = new Float32Array(MAXP);
      const pty = new Float32Array(MAXP);
      const pvx = new Float32Array(MAXP);
      const pvy = new Float32Array(MAXP);
      const plife = new Float32Array(MAXP);
      const pmax = new Float32Array(MAXP);
      const psize = new Float32Array(MAXP);
      const pkind = new Uint8Array(MAXP);
      const pshape = new Uint8Array(MAXP);
      const prot = new Float32Array(MAXP);
      const pspin = new Float32Array(MAXP);
      let pn = 0;

      let pressed = null; // { kind: 'button', id } | { kind: 'cell', i }
      let pointerId = null;
      let raf = 0;
      let lastNow = 0;
      let animUntil = 0;
      let tickTimer = 0;
      let saveTimer = 0;

      function cleanBest(b) {
        const out = {};
        if (b && typeof b === 'object') {
          for (const id of LEVEL_IDS) if (Number.isFinite(b[id]) && b[id] > 0) out[id] = b[id];
        }
        return out;
      }

      function readSaved() {
        const s = store.get('game', null);
        if (!s || typeof s !== 'object') return null;
        if (!LEVEL_IDS.includes(s.level) || !validGrid(s.givens) || !validGrid(s.solution) || !validGrid(s.values)) return null;
        const sol = fromStr(s.solution);
        const giv = fromStr(s.givens);
        const values = fromStr(s.values);
        for (let i = 0; i < 81; i++) {
          if (!sol[i]) return null;
          if (giv[i] && (giv[i] !== sol[i] || values[i] !== giv[i])) return null;
        }
        return s;
      }

      // ---------------------------------------------------- helpers --

      const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
      const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
      const easeBack = (t) => {
        const c = 1.7;
        return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
      };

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

      function text(str, x, y, size, color, weight = 600, align = 'center') {
        g.font = `${weight} ${size}px ${P.font}`;
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.fillStyle = color;
        g.fillText(str, x, y);
      }

      // ----------------------------------------------------- layout --

      function layout(w, h) {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        // The grid as tall as the screen allows; it starts right of the
        // launcher's back button.
        const left = 82;
        gap = 7;
        const fit = Math.min(h - 40, Math.floor(w * 0.56));
        cell = Math.max(30, Math.floor((fit - 2 * gap) / 9));
        gridSize = cell * 9 + gap * 2;
        gx = left;
        gy = Math.round((h - gridSize) / 2);
        for (let k = 0; k < 9; k++) {
          cellX[k] = gx + k * cell + Math.floor(k / 3) * gap;
          cellY[k] = gy + k * cell + Math.floor(k / 3) * gap;
        }
        px = gx + gridSize + 26;
        pw = Math.max(240, w - 20 - px);
        buildArt();
        buildButtons();
        render(performance.now());
      }

      function buildButtons() {
        buttons = [];
        const add = (id, x, y, w, h, extra = {}) => buttons.push({ id, x, y, w, h, ...extra });
        if (phase === 'play') {
          const padTop = Math.max(84, gy + 60);
          const bg = 10;
          const bw = (pw - 2 * bg) / 3;
          const bh = Math.min(96, (H - padTop - 210) / 3);
          for (let d = 1; d <= 9; d++) {
            const r = Math.floor((d - 1) / 3);
            const c = (d - 1) % 3;
            add(`d${d}`, px + c * (bw + bg), padTop + r * (bh + bg), bw, bh, { digit: d });
          }
          const ay = padTop + 3 * bh + 2 * bg + 14;
          const ag = 8;
          const aw = (pw - 3 * ag) / 4;
          ['undo', 'erase', 'notes', 'hint'].forEach((id, k) => add(id, px + k * (aw + ag), ay, aw, 80));
          const ny = ay + 80 + 14;
          add('new', px, ny, pw, Math.min(70, gy + gridSize - ny));
        } else if (phase === 'menu') {
          const cx = px;
          let y = saved ? 206 : 232;
          if (saved) {
            add('continue', cx, y, pw, 84);
            y += 84 + 18;
          }
          const lh = saved ? 76 : 88;
          const lg = saved ? 10 : 14;
          LEVEL_IDS.forEach((id) => {
            add(`level-${id}`, cx, y, pw, lh, { level: id });
            y += lh + lg;
          });
        } else {
          add('next', px, 392, pw, 84);
          add('levels', px, 392 + 84 + 14, pw, 72);
        }
      }

      function buildArt() {
        confetti = [P.gold, P.white, P.blue, P.coral, P.mint, P.violet].map((c) => confettiArt(c));
        const { c, q } = makeCanvas(W, H);
        q.drawImage(kit.paintSky(W, H, { stars: 110, seed: 9 }), 0, 0, W, H);
        // Nine flat box tiles with crisp edges and fine cell lines.
        const bs = cell * 3;
        for (let br = 0; br < 3; br++) {
          for (let bc = 0; bc < 3; bc++) {
            const x = cellX[bc * 3];
            const y = cellY[br * 3];
            q.beginPath();
            q.roundRect(x, y, bs, bs, 10);
            q.fillStyle = TILE;
            q.fill();
            q.strokeStyle = 'rgba(255, 255, 255, 0.16)';
            q.lineWidth = 1.5;
            q.stroke();
            q.strokeStyle = 'rgba(255, 255, 255, 0.09)';
            q.lineWidth = 1;
            q.beginPath();
            for (let k = 1; k < 3; k++) {
              q.moveTo(x + k * cell + 0.5, y + 6);
              q.lineTo(x + k * cell + 0.5, y + bs - 6);
              q.moveTo(x + 6, y + k * cell + 0.5);
              q.lineTo(x + bs - 6, y + k * cell + 0.5);
            }
            q.stroke();
          }
        }
        backdrop = c;
      }

      // ---------------------------------------------------- the game --

      function recount() {
        conflict.fill(0);
        counts.fill(0);
        for (let i = 0; i < 81; i++) {
          const v = val[i];
          if (!v) continue;
          counts[v]++;
          const peers = PEERS[i];
          for (let k = 0; k < peers.length; k++) {
            if (val[peers[k]] === v) {
              conflict[i] = 1;
              break;
            }
          }
        }
      }

      function loadGame(s) {
        level = s.level;
        solution = fromStr(s.solution);
        given = fromStr(s.givens).map((v) => (v ? 1 : 0));
        val = fromStr(s.values);
        notes = new Uint16Array(81);
        if (Array.isArray(s.notes) && s.notes.length === 81) {
          for (let i = 0; i < 81; i++) notes[i] = (Number(s.notes[i]) || 0) & ALL;
        }
        hinted = new Uint8Array(81);
        if (Array.isArray(s.hinted)) for (const i of s.hinted) if (i >= 0 && i < 81) hinted[i] = 1;
        for (let i = 0; i < 81; i++) if (given[i]) val[i] = solution[i];
        elapsed = Number.isFinite(s.elapsed) ? Math.max(0, s.elapsed) : 0;
        hints = Number.isFinite(s.hints) ? s.hints : 0;
        undo = [];
        selected = -1;
        focusDigit = 0;
        notesMode = false;
        recount();
      }

      function newGame(levelId) {
        const t0 = performance.now();
        const made = generate(levelId);
        const took = performance.now() - t0;
        if (took > 250) console.warn(`sudoku: puzzle took ${Math.round(took)} ms`);
        level = levelId;
        store.set('level', level);
        solution = made.solution;
        given = made.givens.map((v) => (v ? 1 : 0));
        val = Uint8Array.from(made.givens);
        notes = new Uint16Array(81);
        hinted = new Uint8Array(81);
        elapsed = 0;
        hints = 0;
        undo = [];
        selected = -1;
        focusDigit = 0;
        notesMode = false;
        recount();
      }

      function snapshot() {
        return { val: Uint8Array.from(val), notes: Uint16Array.from(notes), hinted: Uint8Array.from(hinted), selected };
      }

      function pushUndo() {
        undo.push(snapshot());
        if (undo.length > UNDO_MAX) undo.shift();
      }

      function save() {
        if (phase !== 'play') return;
        const hintedList = [];
        for (let i = 0; i < 81; i++) if (hinted[i]) hintedList.push(i);
        const givens = val.map((v, i) => (given[i] ? v : 0));
        saved = {
          v: 1,
          level,
          givens: toStr(givens),
          solution: toStr(solution),
          values: toStr(val),
          notes: Array.from(notes),
          hinted: hintedList,
          elapsed: playTime(),
          hints,
        };
        store.set('game', saved);
      }

      function playTime() {
        return elapsed + (runSince ? performance.now() - runSince : 0);
      }

      function run(on) {
        if (on && !runSince && phase === 'play' && !document.hidden) runSince = performance.now();
        if (!on && runSince) {
          elapsed += performance.now() - runSince;
          runSince = 0;
        }
      }

      function enterPlay() {
        phase = 'play';
        ctx.setBusy(true);
        buildButtons();
        run(true);
        shownSecond = -1;
        startTicker();
        save();
        const now = performance.now();
        // The clues arrive with a soft ripple from the top-left corner.
        for (let i = 0; i < 81; i++) if (val[i]) popAt[i] = now + (ROW_OF[i] + COL_OF[i]) * 22;
        kick(now + 18 * 22 + POP_MS);
        sound.ui.open(); // a fresh sheet slides onto the table
      }

      function toMenu() {
        run(false);
        if (phase === 'play') save();
        phase = 'menu';
        stopTicker();
        ctx.setBusy(false);
        saved = readSaved();
        selected = -1;
        buildButtons();
        invalidate();
      }

      function place(d) {
        const i = selected;
        if (i < 0 || given[i]) return;
        if (notesMode) {
          if (val[i]) return;
          pushUndo();
          notes[i] ^= 1 << d;
          sound.tone({ freq: kit.penta(d + 4, 60), dur: 0.08, vol: 0.06, echo: 0.08 });
          save();
          invalidate();
          return;
        }
        pushUndo();
        if (val[i] === d) {
          val[i] = 0;
          hinted[i] = 0;
          recount();
          sound.noise({ dur: 0.12, vol: 0.05, type: 'highpass', freq: 2200, sweep: 5000, q: 0.6 });
          save();
          invalidate();
          return;
        }
        put(i, d, false);
      }

      /** Writes a digit, tidies the notes it rules out, and checks what it finished. */
      function put(i, d, byHint) {
        const now = performance.now();
        val[i] = d;
        notes[i] = 0;
        hinted[i] = byHint ? 1 : 0;
        const bit = 1 << d;
        const peers = PEERS[i];
        for (let k = 0; k < peers.length; k++) notes[peers[k]] &= ~bit;
        recount();
        popAt[i] = now;
        if (conflict[i]) {
          shakeAt[i] = now;
          sound.ui.wrong();
        } else {
          // Written in pencil: the tip taps the paper, then two short strokes.
          sound.fx.pat({ freq: 700, vol: 0.12 });
          sound.fx.scratch({ n: 2, vol: 0.16, freq: 3000 + d * 90, len: 0.035, gap: 0.045, when: 0.01 });
        }
        let solved = true;
        for (let k = 0; k < 81; k++) {
          if (val[k] !== solution[k]) {
            solved = false;
            break;
          }
        }
        if (solved) {
          finish(now, i);
          return;
        }
        // Rows, columns and boxes that just became whole and right.
        let done = 0;
        for (const u of unitsOf(i)) {
          const cells = UNITS[u];
          if (cells.every((j) => val[j] && !conflict[j])) {
            const order = [...cells].sort((a, b) => Math.abs(ROW_OF[a] - ROW_OF[i]) + Math.abs(COL_OF[a] - COL_OF[i]) - (Math.abs(ROW_OF[b] - ROW_OF[i]) + Math.abs(COL_OF[b] - COL_OF[i])));
            order.forEach((j, k) => {
              waveAt[j] = Math.max(waveAt[j], now + 120 + k * 38);
            });
            done++;
          }
        }
        if (done) {
          // A tick mark, then one soft felt note (the voice's chime) for each finished row, column or box.
          sound.fx.scratch({ n: 2, vol: 0.07, freq: 3400, len: 0.04, gap: 0.06, when: 0.1 });
          [4, 7, 9].slice(0, Math.min(done, 3)).forEach((st, k) => sound.chime(kit.penta(st, 72), { vol: 0.15, when: 0.18 + k * 0.09 }));
          kick(now + 120 + 9 * 38 + WAVE_MS);
        }
        save();
        kick(now + POP_MS + 80);
      }

      function erase() {
        const i = selected;
        if (i < 0 || given[i] || (!val[i] && !notes[i])) return;
        pushUndo();
        val[i] = 0;
        notes[i] = 0;
        hinted[i] = 0;
        recount();
        sound.noise({ dur: 0.14, vol: 0.05, type: 'highpass', freq: 2200, sweep: 5200, q: 0.6 });
        save();
        invalidate();
      }

      function undoLast() {
        const s = undo.pop();
        if (!s) {
          sound.ui.wrong();
          return;
        }
        val = s.val;
        notes = s.notes;
        hinted = s.hinted;
        selected = s.selected;
        recount();
        sound.noise({ type: 'bandpass', freq: 3200, sweep: 1400, q: 1, dur: 0.09, vol: 0.17, attack: 0.02 }); // the paper flicks back
        save();
        invalidate();
      }

      /** Fills the chosen cell, or the easiest empty one, with its answer. */
      function hint() {
        let i = selected;
        if (i < 0 || given[i] || val[i] === solution[i]) {
          i = -1;
          // A wrong number first, else the empty cell with the fewest options.
          for (let k = 0; k < 81; k++) {
            if (val[k] && val[k] !== solution[k]) {
              i = k;
              break;
            }
          }
          if (i < 0) {
            let fewest = 10;
            for (let k = 0; k < 81; k++) {
              if (val[k]) continue;
              let used = 0;
              const peers = PEERS[k];
              for (let j = 0; j < peers.length; j++) used |= 1 << val[peers[j]];
              const n = POP[ALL & ~used];
              if (n < fewest) {
                fewest = n;
                i = k;
              }
            }
          }
        }
        if (i < 0) return;
        pushUndo();
        hints++;
        selected = i;
        focusDigit = 0;
        hintAt[i] = performance.now();
        sound.chime(kit.penta(7, 72), { vol: 0.12, dur: 0.7 });
        put(i, solution[i], true);
        kick(performance.now() + HINT_MS);
      }

      function finish(now, last) {
        run(false);
        stopTicker();
        finishedMs = elapsed;
        phase = 'done';
        doneAt = now;
        selected = -1;
        focusDigit = 0;
        ctx.setBusy(false);
        const prev = best[level];
        newBest = !prev || finishedMs < prev;
        if (newBest) {
          best[level] = Math.round(finishedMs);
          store.set('best', best);
        }
        saved = null;
        store.set('game', null);
        buildButtons();
        // A wave of light across the whole grid from the last number.
        const r0 = ROW_OF[last];
        const c0 = COL_OF[last];
        for (let k = 0; k < 81; k++) {
          waveAt[k] = now + 60 + (Math.abs(ROW_OF[k] - r0) + Math.abs(COL_OF[k] - c0)) * 45;
        }
        sound.ui.win();
        const cx = gx + gridSize / 2;
        const cy = gy + gridSize / 2;
        for (let k = 0; k < 60; k++) {
          const a = Math.random() * TAU;
          const v = 90 + Math.random() * 260;
          emit(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30, Math.cos(a) * v, Math.sin(a) * v, 900 + Math.random() * 900, 7 + Math.random() * 6, k % 6);
        }
        later(() => {
          const n = performance.now();
          for (let k = 0; k < 30; k++) {
            const x = px + Math.random() * pw;
            const y = 90 + Math.random() * 180;
            emit(x, y, (Math.random() - 0.5) * 120, -30 - Math.random() * 90, 800 + Math.random() * 700, 6 + Math.random() * 6, k % 6);
          }
          kick(n + 1400);
        }, 650);
        kick(now + 60 + 16 * 45 + WAVE_MS + 1800);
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

      function updateParticles(dt) {
        const s = dt / 1000;
        const drag = Math.pow(0.12, s);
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
          pvy[i] = pvy[i] * drag + 60 * s;
          i++;
        }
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

      // ------------------------------------------------------- loop --

      const timers = new Set();
      function later(fn, ms) {
        const id = setTimeout(() => {
          timers.delete(id);
          fn();
        }, ms);
        timers.add(id);
      }

      /** Keeps the loop going until `until` (a performance.now() time). */
      function kick(until) {
        if (until > animUntil) animUntil = until;
        invalidate();
      }

      function invalidate() {
        if (raf || !W || document.hidden) return;
        lastNow = performance.now();
        raf = requestAnimationFrame(frame);
      }

      function frame(now) {
        raf = 0;
        const dt = Math.min(50, Math.max(0, now - lastNow));
        lastNow = now;
        updateParticles(dt);
        render(now);
        if (!document.hidden && (now < animUntil || pn > 0)) raf = requestAnimationFrame(frame);
      }

      function startTicker() {
        stopTicker();
        tickTimer = setInterval(() => {
          if (phase !== 'play' || document.hidden) return;
          const s = Math.floor(playTime() / 1000);
          if (s !== shownSecond) invalidate();
        }, 250);
        saveTimer = setInterval(() => {
          if (phase === 'play' && !document.hidden) save();
        }, 15000);
      }

      function stopTicker() {
        clearInterval(tickTimer);
        clearInterval(saveTimer);
        tickTimer = 0;
        saveTimer = 0;
      }

      // ---------------------------------------------------- drawing --

      function cellRect(i) {
        return [cellX[COL_OF[i]], cellY[ROW_OF[i]]];
      }

      function fillCell(i, color, inset = 2, radius = 8) {
        const [x, y] = cellRect(i);
        g.fillStyle = color;
        g.beginPath();
        g.roundRect(x + inset, y + inset, cell - inset * 2, cell - inset * 2, radius);
        g.fill();
      }

      function drawGrid(now) {
        const play = phase === 'play';
        const sel = play ? selected : -1;
        const sv = sel >= 0 ? val[sel] : focusDigit;
        const show = phase === 'menu' ? previewGrid() : null;

        // Highlights under the numbers.
        if (play) {
          for (let i = 0; i < 81; i++) {
            if (sel >= 0 && i !== sel && (ROW_OF[i] === ROW_OF[sel] || COL_OF[i] === COL_OF[sel] || BOX_OF[i] === BOX_OF[sel])) {
              fillCell(i, 'rgba(125, 211, 252, 0.075)', 1, 6);
            }
            if (sv && val[i] === sv && i !== sel) fillCell(i, 'rgba(125, 211, 252, 0.2)');
            if (conflict[i]) fillCell(i, 'rgba(251, 113, 133, 0.2)');
          }
          if (sel >= 0) {
            const [x, y] = cellRect(sel);
            fillCell(sel, '#27407c');
            g.strokeStyle = P.gold;
            g.lineWidth = 2.5;
            g.beginPath();
            g.roundRect(x + 2.5, y + 2.5, cell - 5, cell - 5, 8);
            g.stroke();
          }
        }

        // A flat gold wash that sweeps over finished rows, columns and boxes.
        for (let i = 0; i < 81; i++) {
          const t = (now - waveAt[i]) / WAVE_MS;
          if (waveAt[i] && t > 0 && t < 1) {
            const a = Math.sin(t * Math.PI);
            fillCell(i, `rgba(56, 86, 160, ${0.85 * a})`);
            const [x, y] = cellRect(i);
            g.strokeStyle = `rgba(251, 191, 36, ${a})`;
            g.lineWidth = 2;
            g.beginPath();
            g.roundRect(x + 3, y + 3, cell - 6, cell - 6, 7);
            g.stroke();
          }
          const h = (now - hintAt[i]) / HINT_MS;
          if (hintAt[i] && h > 0 && h < 1) {
            const [x, y] = cellRect(i);
            g.strokeStyle = `rgba(251, 191, 36, ${1 - h})`;
            g.lineWidth = 3;
            const grow = 10 * easeOut(h);
            g.beginPath();
            g.roundRect(x + 2 - grow, y + 2 - grow, cell - 4 + grow * 2, cell - 4 + grow * 2, 8 + grow);
            g.stroke();
          }
        }

        // The numbers.
        const big = Math.round(cell * 0.6);
        const small = Math.max(20, Math.round(cell * 0.31));
        for (let i = 0; i < 81; i++) {
          const [x, y] = cellRect(i);
          const v = show ? show[i] : val[i];
          if (v) {
            let color;
            let weight = 600;
            if (show) {
              color = 'rgba(240, 249, 255, 0.3)';
            } else if (conflict[i] && !given[i]) {
              color = P.coral;
            } else if (given[i]) {
              color = conflict[i] ? '#fecdd3' : P.white;
              weight = 600;
            } else if (hinted[i]) {
              color = P.gold;
            } else {
              color = P.blue;
            }
            let s = 1;
            const pt = (now - popAt[i]) / POP_MS;
            if (popAt[i] && pt < 1) s = pt < 0 ? 0 : 0.55 + 0.45 * easeBack(pt);
            let dx = 0;
            const st = (now - shakeAt[i]) / 360;
            if (shakeAt[i] && st >= 0 && st < 1) dx = Math.sin(st * Math.PI * 5) * 5 * (1 - st);
            const wt = (now - waveAt[i]) / WAVE_MS;
            if (waveAt[i] && wt > 0 && wt < 1) s *= 1 + 0.16 * Math.sin(wt * Math.PI);
            if (s <= 0.01) continue;
            if (s !== 1 || dx) {
              g.save();
              g.translate(x + cell / 2 + dx, y + cell / 2 + 2);
              g.scale(s, s);
              text(String(v), 0, 0, big, color, weight);
              g.restore();
            } else {
              text(String(v), x + cell / 2, y + cell / 2 + 2, big, color, weight);
            }
          } else if (!show && notes[i]) {
            const m = notes[i];
            const slot = cell / 3;
            for (let d = 1; d <= 9; d++) {
              if (!(m & (1 << d))) continue;
              const nx = x + slot * ((d - 1) % 3) + slot / 2;
              const ny = y + slot * Math.floor((d - 1) / 3) + slot / 2 + 1;
              const hit = sv === d;
              text(String(d), nx, ny, small, hit ? P.gold : 'rgba(196, 181, 253, 0.85)', hit ? 600 : 400);
            }
          }
        }
      }

      /** The menu's picture: the saved puzzle, else a fresh one, faintly. */
      function previewGrid() {
        if (saved) return fromStr(saved.values);
        if (!preview) preview = generate('easy').givens;
        return preview;
      }

      function button(b, { fill, stroke = null, alpha = 1 }) {
        const down = pressed && pressed.kind === 'button' && pressed.id === b.id;
        const k = down ? 0.96 : 1;
        const w = b.w * k;
        const h = b.h * k;
        const x = b.x + (b.w - w) / 2;
        const y = b.y + (b.h - h) / 2;
        g.globalAlpha = alpha;
        g.beginPath();
        g.roundRect(x, y, w, h, Math.min(18, h / 2));
        g.fillStyle = fill;
        g.fill();
        if (stroke) {
          g.strokeStyle = stroke;
          g.lineWidth = 1.5;
          g.stroke();
        }
        g.globalAlpha = 1;
        return { x, y, w, h, k };
      }

      const find = (id) => buttons.find((b) => b.id === id);

      function drawIcon(id, cx, cy, color) {
        g.strokeStyle = color;
        g.fillStyle = color;
        g.lineWidth = 2.6;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        if (id === 'undo') {
          g.arc(cx + 1, cy + 2, 9, -Math.PI * 0.95, Math.PI * 0.55);
          g.stroke();
          g.beginPath();
          g.moveTo(cx - 13, cy - 6);
          g.lineTo(cx - 8, cy + 2);
          g.lineTo(cx - 1, cy - 4);
          g.stroke();
        } else if (id === 'erase') {
          g.moveTo(cx - 6, cy - 10);
          g.lineTo(cx + 12, cy - 10);
          g.lineTo(cx + 12, cy + 10);
          g.lineTo(cx - 6, cy + 10);
          g.lineTo(cx - 14, cy);
          g.closePath();
          g.stroke();
          g.beginPath();
          g.moveTo(cx - 1, cy - 4);
          g.lineTo(cx + 7, cy + 4);
          g.moveTo(cx + 7, cy - 4);
          g.lineTo(cx - 1, cy + 4);
          g.stroke();
        } else if (id === 'notes') {
          g.save();
          g.translate(cx, cy);
          g.rotate(Math.PI / 4);
          g.beginPath();
          g.roundRect(-4.5, -14, 9, 20, 2);
          g.stroke();
          g.beginPath();
          g.moveTo(-4.5, 6);
          g.lineTo(0, 13);
          g.lineTo(4.5, 6);
          g.stroke();
          g.beginPath();
          g.moveTo(-4.5, -9);
          g.lineTo(4.5, -9);
          g.stroke();
          g.restore();
        } else if (id === 'hint') {
          g.arc(cx, cy - 3, 9, Math.PI * 0.8, Math.PI * 2.2);
          g.lineTo(cx + 4, cy + 9);
          g.lineTo(cx - 4, cy + 9);
          g.closePath();
          g.stroke();
          g.beginPath();
          g.moveTo(cx - 4, cy + 13);
          g.lineTo(cx + 4, cy + 13);
          g.stroke();
        }
      }

      function drawHeader(now) {
        const y = Math.max(40, gy + 18);
        const tint = LEVEL_TINT[level];
        g.fillStyle = tint;
        g.beginPath();
        g.arc(px + 7, y, 6, 0, TAU);
        g.fill();
        text(LEVELS[level].name, px + 22, y + 1, 24, tint, 600, 'left');
        const t = phase === 'done' ? finishedMs : playTime();
        shownSecond = Math.floor(t / 1000);
        text(clock(t), Math.min(px + pw, W - 150), y + 1, 30, P.white, 600, 'right');
      }

      function drawPad(now) {
        const sel = selected;
        const cur = sel >= 0 ? val[sel] : focusDigit;
        const editable = sel >= 0 && !given[sel];
        for (let d = 1; d <= 9; d++) {
          const b = find(`d${d}`);
          const full = counts[d] >= 9;
          const isCur = cur === d;
          const r = button(b, { fill: isCur ? SURFACE_LIT : SURFACE, stroke: isCur ? P.blue : EDGE });
          const color = full ? 'rgba(240, 249, 255, 0.22)' : notesMode ? '#c4b5fd' : editable ? P.white : 'rgba(240, 249, 255, 0.8)';
          text(String(d), r.x + r.w / 2, r.y + r.h / 2 + 2, Math.round(46 * r.k), color, notesMode ? 400 : 600);
          if (notesMode && !full) {
            // A small pencil mark in the corner says these write notes.
            g.fillStyle = 'rgba(196, 181, 253, 0.55)';
            g.beginPath();
            g.arc(r.x + r.w - 14, r.y + 14, 3.5, 0, TAU);
            g.fill();
          }
        }
        const labels = { undo: 'Undo', erase: 'Erase', notes: 'Notes', hint: 'Hint' };
        for (const id of ['undo', 'erase', 'notes', 'hint']) {
          const b = find(id);
          const lit = id === 'notes' && notesMode;
          const r = button(b, { fill: lit ? P.violet : TILE, stroke: lit ? null : EDGE });
          const color = lit ? DARK : id === 'hint' ? P.gold : 'rgba(240, 249, 255, 0.85)';
          drawIcon(id, r.x + r.w / 2, r.y + r.h * 0.36, color);
          text(labels[id], r.x + r.w / 2, r.y + r.h * 0.76, 20, color, 600);
        }
        const nb = find('new');
        if (nb && nb.h >= 48) {
          const r = button(nb, { fill: TILE, stroke: EDGE });
          text('New puzzle', r.x + r.w / 2, r.y + r.h / 2 + 1, 22, P.dim, 600);
        }
      }

      function drawMenu() {
        const cx = px + pw / 2;
        text('Sudoku', cx, saved ? 104 : 122, 52, P.white, 600);
        text('Every row, column and box', cx, saved ? 152 : 172, 21, P.dim, 400);
        text('holds the numbers 1 to 9', cx, saved ? 178 : 198, 21, P.dim, 400);
        const cont = find('continue');
        if (cont) {
          const r = button(cont, { fill: P.gold });
          text('Continue', r.x + 26, r.y + r.h / 2 - 12, 28, DARK, 600, 'left');
          text(`${LEVELS[saved.level].name}  ·  ${clock(saved.elapsed || 0)}`, r.x + 26, r.y + r.h / 2 + 18, 20, 'rgba(11, 20, 48, 0.75)', 600, 'left');
          // A play triangle on the right.
          const tx = r.x + r.w - 44;
          const ty = r.y + r.h / 2;
          g.fillStyle = DARK;
          g.beginPath();
          g.moveTo(tx - 7, ty - 12);
          g.lineTo(tx + 11, ty);
          g.lineTo(tx - 7, ty + 12);
          g.closePath();
          g.fill();
        }
        for (const id of LEVEL_IDS) {
          const b = find(`level-${id}`);
          const tint = LEVEL_TINT[id];
          const r = button(b, { fill: SURFACE, stroke: EDGE });
          // One, two or three small squares: how hard.
          const n = LEVEL_IDS.indexOf(id) + 1;
          for (let k = 0; k < 3; k++) {
            g.fillStyle = k < n ? tint : 'rgba(255, 255, 255, 0.12)';
            g.beginPath();
            g.roundRect(r.x + 22 + k * 14, r.y + r.h / 2 - 5, 10, 10, 2);
            g.fill();
          }
          text(LEVELS[id].name, r.x + 74, r.y + r.h / 2 + 1, 28, P.white, 600, 'left');
          if (best[id]) text(`Best ${clock(best[id])}`, r.x + r.w - 22, r.y + r.h / 2 + 1, 20, tint, 600, 'right');
        }
      }

      function drawDone(now) {
        const cx = px + pw / 2;
        const a = easeOut(clamp01((now - doneAt - 350) / 500));
        const rise = (1 - a) * 16;
        g.globalAlpha = a;
        text('Solved!', cx, 128 + rise, 52, P.gold, 600);
        text(clock(finishedMs), cx, 212 + rise, 72, P.white, 600);
        const tint = LEVEL_TINT[level];
        if (newBest) {
          text(`New best for ${LEVELS[level].name}!`, cx, 284 + rise, 24, tint, 600);
        } else {
          text(`${LEVELS[level].name}  ·  Best ${clock(best[level])}`, cx, 284 + rise, 22, P.dim, 600);
        }
        if (hints) text(hints === 1 ? 'with 1 hint' : `with ${hints} hints`, cx, 322 + rise, 20, P.dim, 400);
        const nb = find('next');
        let r = button(nb, { fill: P.gold, alpha: a });
        g.globalAlpha = a;
        text('Next puzzle', r.x + r.w / 2, r.y + r.h / 2 + 1, 28, DARK, 600);
        const lb = find('levels');
        r = button(lb, { fill: SURFACE, stroke: EDGE, alpha: a });
        g.globalAlpha = a;
        text('Levels', r.x + r.w / 2, r.y + r.h / 2 + 1, 24, P.white, 600);
        g.globalAlpha = 1;
      }

      function render(now) {
        if (!g || !backdrop) return;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.drawImage(backdrop, 0, 0, W, H);
        drawGrid(now);
        if (phase === 'play') {
          drawHeader(now);
          drawPad(now);
        } else if (phase === 'menu') {
          drawMenu();
        } else {
          drawDone(now);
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

      function cellAt(x, y) {
        if (x < gx - 4 || y < gy - 4 || x > gx + gridSize + 4 || y > gy + gridSize + 4) return -1;
        const span = cell * 3 + gap;
        const pick = (v) => {
          const box = Math.max(0, Math.min(2, Math.floor(v / span)));
          const off = v - box * span;
          return box * 3 + Math.max(0, Math.min(2, Math.floor(off / cell)));
        };
        return pick(y - gy) * 9 + pick(x - gx);
      }

      function targetAt(x, y) {
        const b = buttonAt(x, y);
        if (b) return { kind: 'button', id: b.id };
        if (phase === 'play') {
          const i = cellAt(x, y);
          if (i >= 0) return { kind: 'cell', i };
        }
        return null;
      }

      function onDown(e) {
        if (pointerId !== null) return;
        const [x, y] = local(e);
        const t = targetAt(x, y);
        if (!t) return;
        pointerId = e.pointerId;
        pressed = t;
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
        const t = pressed;
        pressed = null;
        const [x, y] = local(e);
        const now = targetAt(x, y);
        invalidate();
        if (!t || !now || now.kind !== t.kind) return;
        if (t.kind === 'cell') {
          if (now.i !== t.i) return;
          select(t.i);
        } else if (now.id === t.id) {
          act(t.id);
        }
      }

      function onCancel(e) {
        if (e.pointerId !== pointerId) return;
        pointerId = null;
        pressed = null;
        invalidate();
      }

      function select(i) {
        if (phase !== 'play') return;
        selected = i;
        focusDigit = 0;
        sound.tone({ freq: 1320, dur: 0.05, vol: 0.035, echo: 0.04 });
        invalidate();
      }

      function act(id) {
        if (phase === 'play') {
          if (id[0] === 'd' && id.length === 2) {
            const d = Number(id[1]);
            if (selected < 0 || given[selected]) {
              // No cell to write in: light up where this number already is.
              focusDigit = focusDigit === d ? 0 : d;
              if (selected >= 0 && given[selected]) selected = -1;
              sound.ui.tap();
              invalidate();
              return;
            }
            place(d);
            return;
          }
          if (id === 'erase') erase();
          else if (id === 'undo') undoLast();
          else if (id === 'hint') hint();
          else if (id === 'notes') {
            notesMode = !notesMode;
            sound.tone({ freq: notesMode ? 784 : 587, dur: 0.1, vol: 0.08, echo: 0.1 });
            invalidate();
          } else if (id === 'new') {
            sound.ui.back();
            toMenu();
          }
          return;
        }
        if (phase === 'menu') {
          if (id === 'continue' && saved) {
            sound.ui.tap();
            loadGame(saved);
            enterPlay();
            return;
          }
          const b = find(id);
          if (b && b.level) {
            sound.ui.tap();
            newGame(b.level);
            enterPlay();
          }
          return;
        }
        if (phase === 'done') {
          if (id === 'next') {
            sound.ui.tap();
            pn = 0;
            newGame(level);
            enterPlay();
          } else if (id === 'levels') {
            sound.ui.back();
            pn = 0;
            toMenu();
          }
        }
      }

      function onKey(e) {
        if (phase !== 'play') return;
        if (e.key >= '1' && e.key <= '9') {
          e.preventDefault();
          act(`d${e.key}`);
          return;
        }
        const moves = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
        if (moves[e.key] !== undefined) {
          e.preventDefault();
          if (selected < 0) selected = 40;
          else {
            const r = ROW_OF[selected];
            const c = COL_OF[selected];
            const nr = (r + (moves[e.key] === 9 ? 1 : moves[e.key] === -9 ? -1 : 0) + 9) % 9;
            const nc = (c + (moves[e.key] === 1 ? 1 : moves[e.key] === -1 ? -1 : 0) + 9) % 9;
            selected = nr * 9 + nc;
          }
          invalidate();
          return;
        }
        if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
          e.preventDefault();
          erase();
        } else if (e.key === 'n') {
          act('notes');
        } else if (e.key === 'z' || e.key === 'u') {
          undoLast();
        }
      }

      function onVisibility() {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          run(false);
          if (phase === 'play') save();
        } else {
          run(true);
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
        if (phase === 'play') {
          run(false);
          save();
        }
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        stopTicker();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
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

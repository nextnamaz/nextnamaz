/*
 * Four Lights: line up four discs on a night-blue board.
 * 1 player against a friendly computer, or 2 players on one screen.
 * Tap a column to drop a disc. Draws only when something changes.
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

  /** Every cell of each line of four or more through (r, c). */
  function winningCells(b, r, c) {
    const p = b[at(r, c)];
    const cells = [];
    if (!p) return cells;
    for (const [dr, dc] of DIRS) {
      const line = [at(r, c)];
      for (const s of [1, -1]) {
        let rr = r + dr * s;
        let cc = c + dc * s;
        while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && b[at(rr, cc)] === p) {
          line.push(at(rr, cc));
          rr += dr * s;
          cc += dc * s;
        }
      }
      if (line.length >= 4) for (const i of line) if (!cells.includes(i)) cells.push(i);
    }
    return cells;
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

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'four',
    mount(el, ctx) {
      const { sound, palette: P, kit, store } = ctx;
      const FONT = P.font;
      const RGB = { [GOLD]: '251, 191, 36', [BLUE]: '125, 211, 252' };
      const INK = { [GOLD]: P.gold, [BLUE]: P.blue };
      const DISC_COLORS = {
        [GOLD]: ['#fff3c4', '#fbbf24', '#c2780a'],
        [BLUE]: ['#eefaff', '#7dd3fc', '#2b8fc4'],
      };
      const FADE_MS = 260;
      const PULSE_MS = 4200;
      const BUTTONS_AFTER_MS = 650;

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
      let fadeAt = -1e9;
      let disposed = false;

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
      let sky = null;
      let back = null;
      let front = null;
      let emblem = null;
      const disc = {};
      const small = {};
      const glow = {};
      let snap = null;

      const fit = kit.fitCanvas(el, (w, h) => {
        layout(w, h);
        request();
      });
      const canvas = fit.canvas;
      const g = fit.ctx;

      function layer(w, h) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(w * dpr));
        c.height = Math.max(1, Math.ceil(h * dpr));
        const x = c.getContext('2d');
        x.scale(dpr, dpr);
        return [c, x];
      }

      function rr(x, left, top, w, h, r) {
        x.beginPath();
        x.roundRect(left, top, w, h, r);
      }

      function paintDisc(p, r) {
        const [light, base, dark] = DISC_COLORS[p];
        const m = 2;
        const [c, x] = layer(r * 2 + m * 2, r * 2 + m * 2);
        const cx = r + m;
        const cy = r + m;
        let grad = x.createRadialGradient(cx - r * 0.3, cy - r * 0.38, r * 0.05, cx, cy, r);
        grad.addColorStop(0, light);
        grad.addColorStop(0.5, base);
        grad.addColorStop(1, dark);
        x.fillStyle = grad;
        x.beginPath();
        x.arc(cx, cy, r, 0, TAU);
        x.fill();
        // A pressed ring, as on a real disc.
        x.lineWidth = Math.max(1.5, r * 0.07);
        x.strokeStyle = 'rgba(60, 30, 0, 0.16)';
        if (p === BLUE) x.strokeStyle = 'rgba(0, 40, 80, 0.2)';
        x.beginPath();
        x.arc(cx, cy + r * 0.03, r * 0.68, 0, TAU);
        x.stroke();
        x.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        x.beginPath();
        x.arc(cx, cy - r * 0.03, r * 0.68, Math.PI * 1.05, Math.PI * 1.95);
        x.stroke();
        // Soft sheen.
        grad = x.createRadialGradient(cx - r * 0.32, cy - r * 0.42, 0, cx - r * 0.32, cy - r * 0.42, r * 0.62);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.6)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        x.fillStyle = grad;
        x.beginPath();
        x.arc(cx, cy, r, 0, TAU);
        x.fill();
        return c;
      }

      /** The board face with see-through holes; its soft glow painted once. */
      function paintFront(cols, rows, size, padding, radius) {
        const m = Math.round(size * 0.5);
        const w = cols * size + padding * 2;
        const h = rows * size + padding * 2;
        const [c, x] = layer(w + m * 2, h + m * 2);
        x.save();
        x.shadowColor = 'rgba(56, 120, 255, 0.34)';
        x.shadowBlur = m * 0.8;
        x.shadowOffsetY = m * 0.1;
        x.fillStyle = '#17286b';
        rr(x, m, m, w, h, radius);
        x.fill();
        x.restore();
        let grad = x.createLinearGradient(0, m, 0, m + h);
        grad.addColorStop(0, '#2a46a6');
        grad.addColorStop(0.45, '#1e3488');
        grad.addColorStop(1, '#14225e');
        x.fillStyle = grad;
        rr(x, m, m, w, h, radius);
        x.fill();
        grad = x.createLinearGradient(0, m, 0, m + Math.min(h, size * 1.5));
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        x.fillStyle = grad;
        rr(x, m, m, w, h, radius);
        x.fill();
        x.lineWidth = 1.5;
        x.strokeStyle = 'rgba(165, 205, 255, 0.32)';
        rr(x, m + 0.75, m + 0.75, w - 1.5, h - 1.5, radius - 0.75);
        x.stroke();
        const hr = size * 0.4;
        for (let r = 0; r < rows; r++) {
          for (let k = 0; k < cols; k++) {
            const hx = m + padding + k * size + size / 2;
            const hy = m + padding + r * size + size / 2;
            const rim = x.createLinearGradient(0, hy - hr, 0, hy + hr);
            rim.addColorStop(0, 'rgba(2, 6, 26, 0.7)');
            rim.addColorStop(1, 'rgba(170, 210, 255, 0.4)');
            x.strokeStyle = rim;
            x.lineWidth = 4;
            x.beginPath();
            x.arc(hx, hy, hr + 1.2, 0, TAU);
            x.stroke();
          }
        }
        x.globalCompositeOperation = 'destination-out';
        x.fillStyle = '#000';
        for (let r = 0; r < rows; r++) {
          for (let k = 0; k < cols; k++) {
            x.beginPath();
            x.arc(m + padding + k * size + size / 2, m + padding + r * size + size / 2, hr, 0, TAU);
            x.fill();
          }
        }
        x.globalCompositeOperation = 'source-over';
        return { c, m, w, h };
      }

      /** Depth inside the holes, behind the discs. */
      function paintHoleShade(x, left, top, cols, rows, size, padding) {
        const hr = size * 0.4;
        for (let r = 0; r < rows; r++) {
          for (let k = 0; k < cols; k++) {
            const hx = left + padding + k * size + size / 2;
            const hy = top + padding + r * size + size / 2;
            const grad = x.createRadialGradient(hx, hy + hr * 0.2, hr * 0.3, hx, hy, hr + 1);
            grad.addColorStop(0, 'rgba(10, 20, 60, 0.25)');
            grad.addColorStop(1, 'rgba(1, 3, 14, 0.75)');
            x.fillStyle = grad;
            x.beginPath();
            x.arc(hx, hy, hr + 1, 0, TAU);
            x.fill();
          }
        }
      }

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

        sky = kit.paintSky(w, h, { stars: 110, seed: 7 });
        const [bc, bx2] = layer(w, h);
        bx2.drawImage(sky, 0, 0, w, h);
        bx2.fillStyle = 'rgba(2, 4, 16, 0.55)';
        rr(bx2, bx + 4, by + 4, bw - 8, bh - 8, 20);
        bx2.fill();
        paintHoleShade(bx2, bx, by, COLS, ROWS, cell, pad);
        back = bc;
        front = paintFront(COLS, ROWS, cell, pad, Math.round(cell * 0.36));

        for (const p of [GOLD, BLUE]) {
          disc[p] = paintDisc(p, holeR + 1.2);
          small[p] = paintDisc(p, 22);
          glow[p] = kit.glow(cell * 0.85, RGB[p], 1);
        }

        // The start screen's emblem: four lit discs in a short bar.
        const es = 58;
        const ep = 10;
        const ef = paintFront(4, 1, es, ep, 26);
        const [ec, ex] = layer(ef.c.width / dpr, ef.c.height / dpr);
        paintHoleShade(ex, ef.m, ef.m, 4, 1, es, ep);
        const er = es * 0.4 + 1.2;
        const ed = paintDisc(GOLD, er);
        for (let k = 0; k < 4; k++) {
          const cx = ef.m + ep + k * es + es / 2;
          const cy = ef.m + ep + es / 2;
          ex.drawImage(ed, cx - er - 2, cy - er - 2, er * 2 + 4, er * 2 + 4);
        }
        ex.drawImage(ef.c, 0, 0, ef.c.width / dpr, ef.c.height / dpr);
        ex.globalCompositeOperation = 'lighter';
        const eg = kit.glow(es * 0.75, RGB[GOLD], 0.38);
        for (let k = 0; k < 4; k++) {
          const cx = ef.m + ep + k * es + es / 2;
          const cy = ef.m + ep + es / 2;
          ex.drawImage(eg, cx - es * 0.75, cy - es * 0.75);
        }
        emblem = { c: ec, w: ef.c.width / dpr, h: ef.c.height / dpr };

        snap = document.createElement('canvas');
        snap.width = canvas.width;
        snap.height = canvas.height;
      }

      // ---- drawing

      function text(str, x, y, size, weight, color, align = 'center') {
        g.font = `${weight} ${size}px ${FONT}`;
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.fillStyle = color;
        g.fillText(str, x, y);
      }

      const colX = (c) => bx + pad + c * cell + cell / 2;
      const rowY = (r) => by + pad + r * cell + cell / 2;

      function drawDisc(p, x, y, sprite = disc) {
        const s = sprite[p];
        const size = s.width / dpr;
        g.drawImage(s, x - size / 2, y - size / 2, size, size);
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
          const gl = glow[GOLD];
          g.globalAlpha = alpha * 0.5;
          g.drawImage(gl, x - 24, y - 22, w + 48, h + 44);
          g.globalAlpha = alpha;
          const grad = g.createLinearGradient(0, y, 0, y + h);
          grad.addColorStop(0, down ? '#fde68a' : '#fcd34d');
          grad.addColorStop(1, '#f59e0b');
          g.fillStyle = grad;
          rr(g, x, y, w, h, h / 2);
          g.fill();
        } else {
          g.fillStyle = down ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.07)';
          rr(g, x, y, w, h, Math.min(h / 2, 28));
          g.fill();
          g.lineWidth = 1.5;
          g.strokeStyle = 'rgba(255, 255, 255, 0.24)';
          g.stroke();
        }
        if (label) {
          const dark = style === 'primary';
          text(label, x + w / 2, y + h / 2 + 1, dark ? 26 : 24, dark ? 700 : 600, dark ? '#0b1430' : P.ink);
        }
        g.restore();
        return down;
      }

      function drawMenu() {
        g.drawImage(sky, 0, 0, W, H);
        const cx = W / 2;
        const bht = 112;
        const showRecord = record.you + record.computer > 0;
        // Emblem, title, subtitle, buttons (and the record), centred as one block.
        const block = emblem.h - 40 + 26 + 50 + 50 + bht + (showRecord ? 62 : 0);
        const top = Math.max(60, (H - block) / 2 - 10);
        g.drawImage(emblem.c, cx - emblem.w / 2, top - 20, emblem.w, emblem.h);
        const ty = top + emblem.h - 40 + 40;
        text('Four Lights', cx, ty, 52, 700, P.ink);
        text('Line up four to win', cx, ty + 50, 24, 400, P.dim);

        const bwid = Math.min(320, (W - 160) / 2);
        const gap = 28;
        const y = ty + 92;
        modeButton('one', cx - gap / 2 - bwid, y, bwid, bht, 1);
        modeButton('two', cx + gap / 2, y, bwid, bht, 2);

        if (showRecord) {
          const ry = y + bht + 44;
          text(`You ${record.you}`, cx - 16, ry, 22, 500, P.dim, 'right');
          text('·', cx, ry, 22, 500, P.dim);
          text(`${record.computer} Computer`, cx + 16, ry, 22, 500, P.dim, 'left');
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
          drawDisc(GOLD, ix, iy, small);
        } else {
          drawDisc(BLUE, ix + 10, iy + 6, small);
          drawDisc(GOLD, ix - 6, iy - 6, small);
        }
        text(n === 1 ? '1 player' : '2 players', x + 94, iy - 15, 28, 600, P.ink, 'left');
        text(n === 1 ? 'Against the computer' : 'Take turns', x + 94, iy + 19, 20, 400, P.dim, 'left');
        g.restore();
      }

      function drawGame(now) {
        g.drawImage(back, 0, 0, W, H);
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const v = board[at(r, c)];
            if (!v || (drop && drop.row === r && drop.col === c)) continue;
            drawDisc(v, colX(c), rowY(r));
          }
        }
        if (drop) drawDisc(drop.player, colX(drop.col), drop.y);
        g.drawImage(front.c, bx - front.m, by - front.m, front.w + front.m * 2, front.h + front.m * 2);

        if (screen === 'play' && !drop) {
          const ai = mode === 1 && turn === BLUE;
          const lit = ai ? aiChosen : !!(finger && finger.col >= 0);
          const x = colX(ghostCol);
          if (lit && !ai) {
            // The chosen column, faintly lit.
            g.fillStyle = 'rgba(255, 255, 255, 0.05)';
            rr(g, x - cell / 2 + 3, by + 6, cell - 6, bh - 12, cell / 2);
            g.fill();
          }
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = lit ? 0.75 : 0.35;
          const gs = glow[turn].width;
          g.drawImage(glow[turn], x - gs / 2, ghostY - gs / 2);
          g.globalCompositeOperation = 'source-over';
          g.globalAlpha = lit ? 1 : 0.55;
          drawDisc(turn, x, ghostY);
          g.globalAlpha = 1;
        }

        if (screen === 'over' && winCells.length) {
          const t = now - overAt;
          const pulse = t < PULSE_MS ? 0.5 - 0.5 * Math.cos((t / 1000) * TAU * 1.1) : 0.6;
          const p = outcome;
          const gs = glow[p].width;
          g.globalCompositeOperation = 'lighter';
          for (const i of winCells) {
            const x = colX(i % COLS);
            const y = rowY(Math.floor(i / COLS));
            const s = gs * (0.95 + 0.25 * pulse);
            g.globalAlpha = 0.45 + 0.55 * pulse;
            g.drawImage(glow[p], x - s / 2, y - s / 2, s, s);
          }
          g.globalCompositeOperation = 'source-over';
          g.lineWidth = 3;
          for (const i of winCells) {
            const x = colX(i % COLS);
            const y = rowY(Math.floor(i / COLS));
            g.globalAlpha = 0.35 + 0.5 * pulse;
            g.strokeStyle = P.white;
            g.beginPath();
            g.arc(x, y, holeR + 2.5, 0, TAU);
            g.stroke();
          }
          g.globalAlpha = 1;
        }

        drawPanel(now);
      }

      function drawPanel(now) {
        const names = mode === 1 ? ['You', 'Computer'] : ['Gold', 'Blue'];
        const showTally = tally[GOLD] + tally[BLUE] > 0;
        for (let i = 0; i < 2; i++) {
          const p = i + 1;
          const y = by + i * (cardH + 16);
          const active = screen === 'play' ? turn === p : outcome === p;
          g.fillStyle = active ? 'rgba(255, 255, 255, 0.09)' : 'rgba(255, 255, 255, 0.035)';
          rr(g, px, y, pw, cardH, 22);
          g.fill();
          g.lineWidth = active ? 2 : 1;
          g.strokeStyle = active ? `rgba(${RGB[p]}, 0.7)` : 'rgba(255, 255, 255, 0.1)';
          g.stroke();
          const ix = px + 46;
          const iy = y + cardH / 2;
          if (active) {
            g.globalCompositeOperation = 'lighter';
            g.globalAlpha = 0.55;
            g.drawImage(glow[p], ix - 50, iy - 50, 100, 100);
            g.globalCompositeOperation = 'source-over';
            g.globalAlpha = 1;
          } else {
            g.globalAlpha = 0.6;
          }
          drawDisc(p, ix, iy, small);
          g.globalAlpha = 1;
          let status = '';
          if (screen === 'play' && turn === p) status = mode === 1 && p === BLUE ? 'Thinking' : 'Your turn';
          if (screen === 'over' && outcome === p) status = 'Winner';
          if (screen === 'over' && outcome === DRAW) status = 'Draw';
          const nx = px + 86;
          if (status) {
            text(names[i], nx, iy - 14, 26, 600, active ? P.ink : P.dim, 'left');
            text(status, nx, iy + 18, 20, 500, outcome === DRAW ? P.dim : INK[p], 'left');
          } else {
            text(names[i], nx, iy, 26, 600, active ? P.ink : P.dim, 'left');
          }
          if (showTally) text(String(tally[p]), px + pw - 26, iy, 30, 600, active ? P.ink : P.dim, 'right');
        }

        const below = by + cardH * 2 + 16;
        const room = by + bh - below;
        if (screen === 'play') {
          if (moves < 2 && !(mode === 1 && turn === BLUE)) {
            text('Tap a column', px + pw / 2, below + room * 0.42, 22, 400, P.dim);
          }
          return;
        }
        const t = now - overAt;
        const a = Math.max(0, Math.min(1, (t - BUTTONS_AFTER_MS * 0.5) / 300));
        let headline = "It's a draw";
        if (outcome === GOLD) headline = mode === 1 ? 'You win!' : 'Gold wins!';
        if (outcome === BLUE) headline = mode === 1 ? 'Computer wins' : 'Blue wins!';
        g.globalAlpha = a;
        text(headline, px + pw / 2, below + room * 0.2, 32, 700, outcome === DRAW ? P.ink : INK[outcome]);
        g.globalAlpha = 1;
        const ready = t >= BUTTONS_AFTER_MS;
        const yb = below + room * 0.38;
        if (ready || a > 0) {
          const bL = buttons.length;
          button('again', px, yb, pw, 72, 'primary', a, 'Play again');
          button('menu', px, yb + 88, pw, 60, 'card', a, 'Menu');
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

      // ---- animation

      function request() {
        if (!raf && !disposed && !document.hidden && W) raf = requestAnimationFrame(frame);
      }

      function frame(now) {
        raf = 0;
        if (drop) advanceDrop(now);
        draw(now);
        const moving =
          drop ||
          now - fadeAt < FADE_MS ||
          (screen === 'over' && now - overAt < Math.max(PULSE_MS, BUTTONS_AFTER_MS) + 100);
        if (moving) request();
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
        };
        request();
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
          }
          const u = (t - d.fall) / d.b1;
          d.y = d.y1 - d.h1 * 4 * u * (1 - u);
        } else if (t < d.fall + d.b1 + d.b2) {
          if (d.hits < 2) {
            if (d.hits < 1) clack(d, false);
            d.hits = 2;
            clack(d, true);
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
        const cells = winningCells(board, d.row, d.col);
        if (cells.length) return finish(d.player, cells);
        if (moves >= COLS * ROWS) return finish(DRAW, []);
        turn = 3 - turn;
        if (mode === 1 && turn === BLUE) computerMove();
      }

      function computerMove() {
        aiChosen = false;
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
        overAt = performance.now();
        ctx.setBusy(false);
        if (result !== DRAW) tally[result]++;
        if (mode === 1 && result !== DRAW) {
          if (result === GOLD) record.you++;
          else record.computer++;
          store.set('record', record);
        }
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
        outcome = 0;
        aiChosen = false;
        turn = starter;
        ghostCol = 3;
        fade();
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
        ctx.setBusy(false);
      };
    },
  });
})();

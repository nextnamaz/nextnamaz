/*
 * Comet, for the living-room catalog (Raspberry Pi touchscreen, 1024x600).
 *
 * Steer a comet across a night sky that wraps at the edges, catch gold stars,
 * grow a longer tail, and never fly into it. The sky is on the left and the
 * steering pad on the right, so a hand never covers the play. Arrow keys and
 * swipes on the sky steer too; Enter starts.
 *
 * The rules are the first Comet's (dev/old-comet-reference.js). Steps run on
 * a game clock and every frame draws the body part-way along its path, so the
 * comet glides instead of jumping. One canvas: the sky, the field and the pad
 * are painted once and copied, glows are sprites, and the animation loop runs
 * only while something moves.
 */
(() => {
  'use strict';

  // ------------------------------------------------------------ rules --

  const MOVE = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
  const START_LENGTH = 3;
  const MAX_QUEUED = 2;

  const same = (a, b) => a.x === b.x && a.y === b.y;

  /** A random free cell, or null when the comet fills the whole sky. */
  function placeStar(cols, rows, body, random) {
    const taken = new Set(body.map((c) => c.y * cols + c.x));
    const free = cols * rows - taken.size;
    if (free <= 0) return null;
    let n = Math.min(free - 1, Math.floor(random() * free));
    for (let i = 0; i < cols * rows; i++) {
      if (taken.has(i)) continue;
      if (n === 0) return { x: i % cols, y: Math.floor(i / cols) };
      n--;
    }
    return null;
  }

  function newGame(cols, rows, random = Math.random) {
    const x = Math.floor(cols / 2);
    const y = Math.floor(rows / 2);
    const body = Array.from({ length: START_LENGTH }, (_, i) => ({ x: x - i, y }));
    return { cols, rows, body, heading: 'right', queued: [], star: placeStar(cols, rows, body, random), score: 0, over: false };
  }

  /** Asks for a turn. Turning straight back or repeating the last turn is ignored. */
  function turn(s, direction) {
    if (s.over || s.queued.length >= MAX_QUEUED) return s;
    const last = s.queued.length ? s.queued[s.queued.length - 1] : s.heading;
    if (direction === last || direction === OPPOSITE[last]) return s;
    return { ...s, queued: [...s.queued, direction] };
  }

  /** Moves the comet one cell. */
  function step(s, random = Math.random) {
    if (s.over) return s;
    const [next, ...queued] = s.queued;
    const heading = next || s.heading;
    const head = s.body[0];
    const [dx, dy] = MOVE[heading];
    const moved = { x: (head.x + dx + s.cols) % s.cols, y: (head.y + dy + s.rows) % s.rows };
    const eats = s.star !== null && same(moved, s.star);
    // The tail moves out of the way this step, unless the comet grows.
    const kept = eats ? s.body : s.body.slice(0, -1);
    if (kept.some((c) => same(c, moved))) return { ...s, heading, queued, over: true };
    const body = [moved, ...kept];
    if (!eats) return { ...s, body, heading, queued };
    const star = placeStar(s.cols, s.rows, body, random);
    return { ...s, body, heading, queued, star, score: s.score + 1, over: star === null };
  }

  /**
   * Milliseconds per cell: a calm start (about 5 cells a second) that gets a
   * little quicker with every star and levels out near 11 a second.
   */
  const stepInterval = (score) => Math.round(80 + 108 * 0.955 ** score);

  function directionFromSwipe(dx, dy, minPx) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < minPx) return null;
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'down' : 'up';
  }

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'comet',
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const P = ctx.palette;
      const penta = kit.penta;
      const TAU = Math.PI * 2;
      const TOP = 80; // the launcher's buttons and the score live above this
      const SWIPE_PX = 30;
      const OVER_DELAY = 950; // from the crash to the result card
      const FADE = 320;
      const SHAKE_MS = 420;
      const DUST_EVERY = 38;
      const GAP = 10; // between the pad's buttons
      const DIRS = ['up', 'right', 'down', 'left'];
      const DIR_INDEX = { up: 0, right: 1, down: 2, left: 3 };
      const ANGLE = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
      const NOTE = [4, 2, 0, 1]; // the pentatonic step each direction's tick plays
      const KEYS = { ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left' };
      const DARK = '#0b1430';
      const BLUE = '125, 211, 252';
      const WHITE = '240, 249, 255';
      const GOLD = '251, 191, 36';
      const CORAL = '251, 113, 133';

      // The first Comet kept its best under its own key: carry it over.
      let best = Number(store.get('best', 0)) || 0;
      if (!best) {
        try {
          best = Number(localStorage.getItem('nn-game-comet-best')) || 0;
        } catch {
          best = 0;
        }
      }

      /** Tail colours from the head back: pale blue, sky blue, violet. */
      const RAMP = (() => {
        const stops = [
          [0, 186, 230, 253],
          [0.28, 125, 211, 252],
          [0.72, 167, 139, 250],
          [1, 112, 94, 196],
        ];
        const out = [];
        for (let i = 0; i < 64; i++) {
          const f = i / 63;
          let k = 0;
          while (k < stops.length - 2 && f > stops[k + 1][0]) k++;
          const a = stops[k];
          const b = stops[k + 1];
          const u = (f - a[0]) / (b[0] - a[0]);
          const mix = (j) => Math.round(a[j] + (b[j] - a[j]) * u);
          out.push(`rgb(${mix(1)}, ${mix(2)}, ${mix(3)})`);
        }
        return out;
      })();

      // ------------------------------------------------------ state --

      let W = 0;
      let H = 0;
      let dpr = 1;
      let cols = 0;
      let rows = 0;
      let cell = 36;
      let fx = 0;
      let fy = 0;
      let fw = 0;
      let fh = 0;
      let fieldR = 16;
      let panelX = 0;
      let padX = 0;
      let padY = 0;
      let padR = 0;
      let padHub = 0;
      let backdrop = null;
      let lit = null;
      let starImg = null;
      let starR = 0;
      let starHalf = 0;
      let glowBlue = null;
      let glowWhite = null;
      let glowGold = null;
      let glowCoral = null;
      let dotBlue = null;
      let dotCoral = null;
      let sparkGold = null;
      let sparkWhite = null;
      let pts = new Float32Array(0);

      let phase = 'ready'; // ready | playing | over
      let game = null;
      let fromTail = null; // the cell the tail is leaving this step
      let clock = 0;
      let interval = stepInterval(0);
      let frac = 1;
      let overAt = 0;
      let overShown = false;
      let newBest = false;
      let full = false;
      let bestAtStart = 0;
      let crashAt = 0;
      let starBorn = 0;
      let scorePop = 0;
      let shakeLeft = 0;
      let dustAcc = 0;
      let headX = 0;
      let headY = 0;
      let pressedBtn = null;
      let scoreText = '';
      let scoreWidth = 0;
      const held = [0, 0, 0, 0];
      const light = [0, 0, 0, 0];
      const pointers = new Map();
      let raf = 0;
      let lastNow = 0;

      // Particles, kept in flat arrays so a frame allocates nothing.
      const MAXP = 180;
      const px = new Float32Array(MAXP);
      const py = new Float32Array(MAXP);
      const pvx = new Float32Array(MAXP);
      const pvy = new Float32Array(MAXP);
      const plife = new Float32Array(MAXP);
      const pmax = new Float32Array(MAXP);
      const psize = new Float32Array(MAXP);
      const pkind = new Uint8Array(MAXP); // 0 dust, 1 gold, 2 white, 3 coral
      let pn = 0;

      // Soft rings that spread from a caught star or a crash.
      const MAXR = 6;
      const rx = new Float32Array(MAXR);
      const ry = new Float32Array(MAXR);
      const rage = new Float32Array(MAXR);
      const rkind = new Uint8Array(MAXR); // 0 coral, 1 gold, 2 blue
      const RING_COLOR = ['#fda4af', '#fde68a', '#bae6fd'];
      let rn = 0;
      const RING_MS = 520;

      // ------------------------------------------------------ helpers --

      const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
      const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
      const easeBack = (t) => {
        const c = 1.9;
        return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
      };
      /** A whole-cell difference the short way round the wrapping sky. */
      const wrapD = (d, n) => d - Math.round(d / n) * n;
      /** A pixel position folded into [0, size). */
      const fold = (v, size) => v - Math.floor(v / size) * size;
      const lastDir = (s) => (s.queued.length ? s.queued[s.queued.length - 1] : s.heading);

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

      function wedgePath(q, cx, cy, a, rIn, rOut, gap) {
        const span = Math.PI / 4;
        const go = gap / 2 / rOut;
        const gi = gap / 2 / rIn;
        q.beginPath();
        q.arc(cx, cy, rOut, a - span + go, a + span - go);
        q.arc(cx, cy, rIn, a + span - gi, a - span + gi, true);
        q.closePath();
      }

      // ------------------------------------------------------- art --

      function sparkle(color, rgb) {
        const R = 16;
        const { c, q } = makeCanvas(R * 2, R * 2);
        q.drawImage(kit.glow(R, rgb, 0.8), 0, 0, R * 2, R * 2);
        q.fillStyle = color;
        starPath(q, R, R, R * 0.85, 0.22, 4, -Math.PI / 2);
        q.fill();
        return c;
      }

      /** The pad's "up" button, rounded, plain or lit; drawn rotated for the others. */
      function wedgeArt(isLit) {
        const half = Math.ceil(padR + 64);
        const { c, q } = makeCanvas(half * 2, half * 2);
        const corner = Math.max(6, Math.round(padR * 0.08));
        q.lineJoin = 'round';
        q.lineWidth = corner * 2;
        q.fillStyle = '#fff';
        q.strokeStyle = '#fff';
        wedgePath(q, half, half, -Math.PI / 2, padHub + corner, padR - corner, GAP + corner * 2);
        q.fill();
        q.stroke();
        q.globalCompositeOperation = 'source-in';
        const grad = q.createRadialGradient(half, half, padHub, half, half, padR);
        if (isLit) {
          grad.addColorStop(0, 'rgba(125, 211, 252, 0.30)');
          grad.addColorStop(1, 'rgba(125, 211, 252, 0.62)');
        } else {
          grad.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
          grad.addColorStop(1, 'rgba(255, 255, 255, 0.095)');
        }
        q.fillStyle = grad;
        q.fillRect(0, 0, half * 2, half * 2);
        // A rim of light along the outer edge.
        q.globalCompositeOperation = 'source-atop';
        q.strokeStyle = isLit ? 'rgba(224, 242, 254, 0.95)' : 'rgba(255, 255, 255, 0.16)';
        q.lineWidth = isLit ? 3 : 2;
        q.beginPath();
        q.arc(half, half, padR - 1, 0, TAU);
        q.stroke();
        if (isLit) {
          q.globalCompositeOperation = 'destination-over';
          const gr = padR * 0.8;
          const gy = half - (padHub + padR) / 2;
          q.drawImage(kit.glow(gr, BLUE, 0.9), half - gr, gy - gr, gr * 2, gr * 2);
        }
        return { c, half };
      }

      function buildBackdrop() {
        const { c, q } = makeCanvas(W, H);
        q.drawImage(kit.paintSky(W, H, { stars: 120, seed: 5 }), 0, 0, W, H);
        // The field: a faint window on the sky with a dot at every cell.
        q.beginPath();
        q.roundRect(fx, fy, fw, fh, fieldR);
        const fg = q.createLinearGradient(0, fy, 0, fy + fh);
        fg.addColorStop(0, 'rgba(125, 211, 252, 0.05)');
        fg.addColorStop(1, 'rgba(167, 139, 250, 0.055)');
        q.fillStyle = fg;
        q.fill();
        q.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        q.lineWidth = 1.5;
        q.stroke();
        q.fillStyle = 'rgba(255, 255, 255, 0.09)';
        q.beginPath();
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const cx = fx + (x + 0.5) * cell;
            const cy = fy + (y + 0.5) * cell;
            q.moveTo(cx + 1.4, cy);
            q.arc(cx, cy, 1.4, 0, TAU);
          }
        }
        q.fill();
        // The pad.
        const halo = padR * 1.5;
        q.drawImage(kit.glow(halo, BLUE, 0.22), padX - halo, padY - halo, halo * 2, halo * 2);
        const base = wedgeArt(false);
        for (let i = 0; i < 4; i++) {
          q.save();
          q.translate(padX, padY);
          q.rotate(ANGLE[i] + Math.PI / 2);
          q.drawImage(base.c, -base.half, -base.half, base.half * 2, base.half * 2);
          q.restore();
        }
        q.beginPath();
        q.arc(padX, padY, padHub - GAP, 0, TAU);
        q.fillStyle = 'rgba(255, 255, 255, 0.045)';
        q.fill();
        q.strokeStyle = 'rgba(255, 255, 255, 0.10)';
        q.lineWidth = 1.5;
        q.stroke();
        q.drawImage(sparkWhite, padX - 9, padY - 9, 18, 18);
        return c;
      }

      function buildArt() {
        glowBlue = kit.glow(48, BLUE);
        glowWhite = kit.glow(64, WHITE);
        glowGold = kit.glow(64, GOLD);
        glowCoral = kit.glow(64, CORAL);
        dotBlue = kit.glow(8, BLUE, 1.5);
        dotCoral = kit.glow(10, CORAL, 1.6);
        sparkGold = sparkle('#fde68a', GOLD);
        sparkWhite = sparkle('#ffffff', WHITE);

        starR = cell * 0.5;
        starHalf = Math.ceil(starR * 2.2);
        const s = makeCanvas(starHalf * 2, starHalf * 2);
        s.q.drawImage(kit.glow(starHalf, GOLD, 0.85), 0, 0, starHalf * 2, starHalf * 2);
        const grad = s.q.createRadialGradient(starHalf - starR * 0.25, starHalf - starR * 0.3, 0, starHalf, starHalf, starR * 1.1);
        grad.addColorStop(0, '#fff7d6');
        grad.addColorStop(0.45, '#fcd34d');
        grad.addColorStop(1, '#f59e0b');
        s.q.fillStyle = grad;
        s.q.strokeStyle = grad;
        s.q.lineJoin = 'round';
        s.q.lineWidth = starR * 0.24;
        starPath(s.q, starHalf, starHalf, starR * 0.88, 0.5, 5, -Math.PI / 2);
        s.q.fill();
        s.q.stroke();
        starImg = s.c;

        lit = wedgeArt(true);
        backdrop = buildBackdrop();
      }

      // ---------------------------------------------------- layout --

      function layout(w, h) {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        const margin = 20;
        const gutter = 30;
        const panelW = Math.round(Math.min(330, Math.max(240, w * 0.29)));
        panelX = w - panelW;
        const availW = panelX - margin - gutter;
        const availH = h - TOP - margin;
        const size = Math.max(18, Math.floor(Math.min(availH / 13, availW / 18)));
        const nc = Math.max(8, Math.floor(availW / size));
        const nr = Math.max(6, Math.floor(availH / size));
        cell = size;
        if (nc !== cols || nr !== rows || !game) {
          cols = nc;
          rows = nr;
          pts = new Float32Array((cols * rows + 4) * 2);
          toReady();
        }
        fw = cols * cell;
        fh = rows * cell;
        fx = Math.round(margin + (availW - fw) / 2);
        fy = Math.round(TOP + (availH - fh) / 2);
        fieldR = Math.round(cell * 0.45);
        padX = Math.round(panelX + panelW / 2 - margin / 2);
        padR = Math.floor(Math.min(panelW / 2 - 16, (h - TOP - 110) / 2));
        padHub = Math.round(padR * 0.3);
        padY = Math.round(TOP + (h - TOP) / 2 - 22);
        buildArt();
        render(performance.now());
      }

      // ----------------------------------------------------- the game --

      function toReady() {
        phase = 'ready';
        game = newGame(cols, rows);
        fromTail = game.body[game.body.length - 1];
        frac = 1;
        pn = 0;
        rn = 0;
        shakeLeft = 0;
        scorePop = 0;
        ctx.setBusy(false);
      }

      function start(dir) {
        game = newGame(cols, rows);
        fromTail = game.body[game.body.length - 1];
        interval = stepInterval(0);
        clock = interval; // the first glide begins on the very next frame
        frac = 0;
        phase = 'playing';
        overShown = false;
        newBest = false;
        full = false;
        bestAtStart = best;
        pn = 0;
        rn = 0;
        shakeLeft = 0;
        scorePop = 0;
        dustAcc = 0;
        starBorn = performance.now();
        ctx.setBusy(true);
        sound.arp([0, 2, 4], { root: 67, gap: 0.07, vol: 0.13, dur: 0.6 });
        sound.noise({ dur: 0.55, vol: 0.04, type: 'bandpass', freq: 500, sweep: 2600, q: 0.7, attack: 0.12 });
        // The comet arrives with a little shimmer.
        const head = game.body[0];
        const hx = (head.x + 0.5) * cell;
        const hy = (head.y + 0.5) * cell;
        headX = hx;
        headY = hy;
        for (let i = 0; i < 16; i++) {
          const a = Math.random() * TAU;
          const v = 50 + Math.random() * 130;
          emit(hx, hy, Math.cos(a) * v, Math.sin(a) * v, 400 + Math.random() * 400, 7 + Math.random() * 7, 2);
        }
        ring(hx, hy, 2);
        if (dir) steer(dir);
        invalidate();
      }

      function steer(dir) {
        if (phase !== 'playing') return;
        const before = game;
        game = turn(game, dir);
        if (game !== before) {
          sound.tone({ freq: penta(NOTE[DIR_INDEX[dir]], 72), dur: 0.07, vol: 0.05, echo: 0.04 });
        }
      }

      function advance(now) {
        const before = game;
        game = step(game);
        if (game.over) {
          finish(now, game.score > before.score);
          return;
        }
        const m = game.body.length;
        const ate = game.score > before.score;
        fromTail = ate ? game.body[m - 1] : before.body[before.body.length - 1];
        if (ate) caught(now, before.star);
        interval = stepInterval(game.score);
      }

      function caught(now, star) {
        const x = (star.x + 0.5) * cell;
        const y = (star.y + 0.5) * cell;
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * TAU + Math.random() * 0.35;
          const v = 120 + Math.random() * 180;
          emit(x, y, Math.cos(a) * v, Math.sin(a) * v, 420 + Math.random() * 420, 7 + Math.random() * 7, i % 3 === 0 ? 2 : 1);
        }
        ring(x, y, 1);
        scorePop = 1;
        starBorn = now;
        const score = game.score;
        const s = (score - 1) % 10;
        sound.chime(penta(s, 67), { vol: 0.16, dur: 0.7 });
        sound.chime(penta(s + 2, 67), { vol: 0.12, dur: 0.85, when: 0.075 });
        if (score % 10 === 0) sound.arp([0, 2, 4, 7, 9], { root: 79, gap: 0.06, vol: 0.09, dur: 0.6, when: 0.18 });
      }

      function finish(now, filledSky) {
        phase = 'over';
        full = filledSky;
        overAt = now;
        crashAt = now;
        overShown = false;
        frac = 1;
        fromTail = game.body[game.body.length - 1];
        ctx.setBusy(false);
        newBest = game.score > best;
        if (newBest) {
          best = game.score;
          store.set('best', best);
        }
        if (full) {
          sound.ui.win();
          return;
        }
        shakeLeft = SHAKE_MS;
        sound.ui.lose();
        sound.noise({ dur: 0.4, vol: 0.08, type: 'lowpass', freq: 700, sweep: 160, q: 0.5 });
        const head = game.body[0];
        const x = (head.x + 0.5) * cell;
        const y = (head.y + 0.5) * cell;
        ring(x, y, 0);
        for (let i = 0; i < 14; i++) {
          const a = Math.random() * TAU;
          const v = 40 + Math.random() * 120;
          emit(x, y, Math.cos(a) * v, Math.sin(a) * v, 500 + Math.random() * 400, 10 + Math.random() * 8, 3);
        }
      }

      function showResult() {
        overShown = true;
        if (!newBest || game.score === 0) return;
        if (!full) sound.ui.win();
        const cx = fw / 2;
        const cy = fh / 2;
        for (let i = 0; i < 26; i++) {
          const a = Math.random() * TAU;
          const v = 60 + Math.random() * 170;
          emit(cx + Math.cos(a) * 70, cy + Math.sin(a) * 16, Math.cos(a) * v, Math.sin(a) * v * 0.7, 600 + Math.random() * 600, 8 + Math.random() * 10, Math.random() < 0.7 ? 1 : 2);
        }
      }

      // ------------------------------------------------- particles --

      function emit(x, y, vx, vy, life, size, kind) {
        if (pn >= MAXP) return;
        const i = pn++;
        px[i] = x;
        py[i] = y;
        pvx[i] = vx;
        pvy[i] = vy;
        plife[i] = life;
        pmax[i] = life;
        psize[i] = size;
        pkind[i] = kind;
      }

      function ring(x, y, kind) {
        if (rn >= MAXR) return;
        rx[rn] = x;
        ry[rn] = y;
        rage[rn] = 0;
        rkind[rn] = kind;
        rn++;
      }

      function updateEffects(dt) {
        const s = dt / 1000;
        const drag = Math.pow(0.06, s);
        for (let i = 0; i < pn; ) {
          plife[i] -= dt;
          if (plife[i] <= 0) {
            pn--;
            px[i] = px[pn];
            py[i] = py[pn];
            pvx[i] = pvx[pn];
            pvy[i] = pvy[pn];
            plife[i] = plife[pn];
            pmax[i] = pmax[pn];
            psize[i] = psize[pn];
            pkind[i] = pkind[pn];
            continue;
          }
          px[i] += pvx[i] * s;
          py[i] += pvy[i] * s;
          pvx[i] *= drag;
          pvy[i] *= drag;
          i++;
        }
        for (let i = 0; i < rn; ) {
          rage[i] += dt;
          if (rage[i] >= RING_MS) {
            rn--;
            rx[i] = rx[rn];
            ry[i] = ry[rn];
            rage[i] = rage[rn];
            rkind[i] = rkind[rn];
            continue;
          }
          i++;
        }
      }

      // ------------------------------------------------------ loop --

      function invalidate() {
        if (raf || !W || document.hidden) return;
        lastNow = performance.now();
        raf = requestAnimationFrame(frame);
      }

      function animating(now) {
        if (phase === 'playing') return true;
        if (pn > 0 || rn > 0 || shakeLeft > 0 || scorePop > 0) return true;
        for (let i = 0; i < 4; i++) if (light[i] > 0 && !held[i]) return true;
        return phase === 'over' && now - overAt < OVER_DELAY + FADE + 40;
      }

      function frame(now) {
        raf = 0;
        const dt = Math.min(50, Math.max(0, now - lastNow));
        lastNow = now;
        update(dt, now);
        render(now);
        if (!document.hidden && animating(now)) raf = requestAnimationFrame(frame);
      }

      function update(dt, now) {
        if (phase === 'playing') {
          clock += dt;
          while (phase === 'playing' && clock >= interval) {
            clock -= interval;
            advance(now);
          }
          if (phase === 'playing') {
            frac = clock / interval;
            dustAcc += dt;
            if (dustAcc > DUST_EVERY * 4) dustAcc = DUST_EVERY;
            const move = MOVE[game.heading];
            const mx = move[0];
            const my = move[1];
            while (dustAcc >= DUST_EVERY) {
              dustAcc -= DUST_EVERY;
              const side = (Math.random() * 2 - 1) * 22;
              const back = 18 + Math.random() * 26;
              emit(headX, headY, -mx * back - my * side, -my * back + mx * side, 450 + Math.random() * 450, 7 + Math.random() * 7, 0);
            }
          }
        }
        for (let i = 0; i < 4; i++) {
          if (held[i]) light[i] = 1;
          else if (light[i] > 0) light[i] = Math.max(0, light[i] - dt / 240);
        }
        updateEffects(dt);
        if (shakeLeft > 0) shakeLeft = Math.max(0, shakeLeft - dt);
        if (scorePop > 0) scorePop = Math.max(0, scorePop - dt / 280);
        if (phase === 'over' && !overShown && now - overAt >= OVER_DELAY) showResult();
      }

      // ---------------------------------------------------- drawing --

      let g = null; // the canvas context, set once the canvas exists
      let nsx = 1;
      let nsy = 1;
      const SX = [0, 0];
      const SY = [0, 0];

      /** Which copies (shifted a whole sky across) a shape near an edge needs. */
      function shifts(minX, maxX, minY, maxY) {
        nsx = 1;
        nsy = 1;
        if (minX < 0) SX[nsx++] = fw;
        else if (maxX > fw) SX[nsx++] = -fw;
        if (minY < 0) SY[nsy++] = fh;
        else if (maxY > fh) SY[nsy++] = -fh;
      }

      function segWrapped(ax, ay, bx, by, r) {
        const ox = ax - fold(ax, fw);
        const oy = ay - fold(ay, fh);
        ax -= ox;
        bx -= ox;
        ay -= oy;
        by -= oy;
        shifts(Math.min(ax, bx) - r, Math.max(ax, bx) + r, Math.min(ay, by) - r, Math.max(ay, by) + r);
        g.beginPath();
        for (let i = 0; i < nsx; i++) {
          for (let j = 0; j < nsy; j++) {
            g.moveTo(ax + SX[i], ay + SY[j]);
            g.lineTo(bx + SX[i], by + SY[j]);
          }
        }
        g.stroke();
      }

      function spriteWrapped(img, x, y, r) {
        x = fold(x, fw);
        y = fold(y, fh);
        shifts(x - r, x + r, y - r, y + r);
        for (let i = 0; i < nsx; i++) {
          for (let j = 0; j < nsy; j++) g.drawImage(img, x + SX[i] - r, y + SY[j] - r, r * 2, r * 2);
        }
      }

      function circleWrapped(x, y, r) {
        x = fold(x, fw);
        y = fold(y, fh);
        shifts(x - r, x + r, y - r, y + r);
        g.beginPath();
        for (let i = 0; i < nsx; i++) {
          for (let j = 0; j < nsy; j++) {
            g.moveTo(x + SX[i] + r, y + SY[j]);
            g.arc(x + SX[i], y + SY[j], r, 0, TAU);
          }
        }
        g.fill();
      }

      /**
       * The comet's path for this frame, in cells, unwrapped so neighbours are
       * always one cell apart: the head part-way into its new cell, the body's
       * cells, then the tail end part-way out of the cell it is leaving.
       */
      function buildPoints(t, now) {
        const body = game.body;
        const m = body.length;
        let x = body[1].x;
        let y = body[1].y;
        let dx = wrapD(body[0].x - x, cols);
        let dy = wrapD(body[0].y - y, rows);
        let hx = x + dx * t;
        let hy = y + dy * t;
        if (phase === 'over' && !full) {
          // A small bump forward into the tail, then back.
          const p = (now - crashAt) / 260;
          if (p < 1) {
            const [mx, my] = MOVE[game.heading];
            const k = Math.sin(p * Math.PI) * 0.22;
            hx += mx * k;
            hy += my * k;
          }
        }
        pts[0] = hx;
        pts[1] = hy;
        pts[2] = x;
        pts[3] = y;
        let k = 2;
        for (let i = 2; i < m; i++) {
          x += wrapD(body[i].x - x, cols);
          y += wrapD(body[i].y - y, rows);
          pts[k * 2] = x;
          pts[k * 2 + 1] = y;
          k++;
        }
        dx = wrapD(fromTail.x - body[m - 1].x, cols);
        dy = wrapD(fromTail.y - body[m - 1].y, rows);
        pts[k * 2] = x + dx * (1 - t);
        pts[k * 2 + 1] = y + dy * (1 - t);
        return k + 1;
      }

      function drawComet(now) {
        const n = buildPoints(phase === 'playing' ? frac : 1, now);
        const crashed = phase === 'over' && !full;
        // Colour and width follow the distance from the head along the body,
        // so they slide smoothly as it moves. A short comet stays mostly blue.
        let total = 0;
        for (let k = 0; k < n - 1; k++) total += Math.abs(pts[k * 2 + 2] - pts[k * 2]) + Math.abs(pts[k * 2 + 3] - pts[k * 2 + 1]);
        const span = Math.max(total, 11);
        // A soft glow along the body.
        g.globalCompositeOperation = 'lighter';
        let d = total;
        for (let k = n - 1; k >= 1; k--) {
          const f = d / span;
          g.globalAlpha = 0.24 * (1 - f) + 0.06;
          spriteWrapped(glowBlue, (pts[k * 2] + 0.5) * cell, (pts[k * 2 + 1] + 0.5) * cell, cell * (1.15 - 0.5 * f));
          d -= Math.abs(pts[k * 2] - pts[k * 2 - 2]) + Math.abs(pts[k * 2 + 1] - pts[k * 2 - 1]);
        }
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        // The body, tapering and cooling from the head back, drawn tail first
        // in short pieces so the colour and width change without steps.
        g.lineCap = 'round';
        d = total;
        for (let k = n - 2; k >= 0; k--) {
          const ax = (pts[k * 2] + 0.5) * cell;
          const ay = (pts[k * 2 + 1] + 0.5) * cell;
          const bx = (pts[k * 2 + 2] + 0.5) * cell;
          const by = (pts[k * 2 + 3] + 0.5) * cell;
          const len = Math.abs(pts[k * 2 + 2] - pts[k * 2]) + Math.abs(pts[k * 2 + 3] - pts[k * 2 + 1]);
          const pieces = len > 0.5 ? 3 : 1;
          for (let j = pieces; j > 0; j--) {
            const u0 = (j - 1) / pieces;
            const u1 = j / pieces;
            const f = (d - len + len * ((u0 + u1) / 2)) / span;
            const width = cell * (0.56 - 0.28 * f);
            g.strokeStyle = RAMP[Math.round(f * 63)];
            g.lineWidth = width;
            segWrapped(ax + (bx - ax) * u1, ay + (by - ay) * u1, ax + (bx - ax) * u0, ay + (by - ay) * u0, width / 2);
          }
          d -= len;
        }
        // The head: a bright nucleus in a glow that breathes.
        const hx = (pts[0] + 0.5) * cell;
        const hy = (pts[1] + 0.5) * cell;
        headX = fold(hx, fw);
        headY = fold(hy, fh);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = crashed ? 0.95 : 0.66 + 0.16 * Math.sin(now * 0.006);
        spriteWrapped(crashed ? glowCoral : glowWhite, hx, hy, cell * 1.6);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = crashed ? '#fecdd3' : P.white;
        circleWrapped(hx, hy, cell * 0.37);
        g.fillStyle = '#ffffff';
        circleWrapped(hx - cell * 0.06, hy - cell * 0.07, cell * 0.17);
      }

      function drawStar(now) {
        const s = game.star;
        if (!s) return;
        const x = (s.x + 0.5) * cell;
        const y = (s.y + 0.5) * cell;
        const born = clamp01((now - starBorn) / 420);
        const scale = (born < 1 ? Math.max(0, easeBack(born)) : 1) * (1 + 0.05 * Math.sin(now * 0.004));
        const twinkle = 0.3 + 0.2 * Math.sin(now * 0.0031);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = twinkle * born;
        const gr = cell * 1.25;
        g.drawImage(glowGold, x - gr, y - gr, gr * 2, gr * 2);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        g.save();
        g.translate(x, y);
        g.rotate(Math.sin(now * 0.0013) * 0.22);
        g.scale(scale, scale);
        g.drawImage(starImg, -starHalf, -starHalf, starHalf * 2, starHalf * 2);
        g.restore();
      }

      function drawRings() {
        g.lineWidth = 2;
        for (let i = 0; i < rn; i++) {
          const p = rage[i] / RING_MS;
          const e = easeOut(p);
          if (rkind[i] === 1) {
            // A soft flash where the star was.
            const fr = cell * (0.9 + 0.9 * e);
            g.globalCompositeOperation = 'lighter';
            g.globalAlpha = (1 - p) * (1 - p) * 0.9;
            g.drawImage(glowGold, rx[i] - fr, ry[i] - fr, fr * 2, fr * 2);
            g.globalCompositeOperation = 'source-over';
          }
          g.globalAlpha = (1 - p) * 0.65;
          g.strokeStyle = RING_COLOR[rkind[i]];
          g.beginPath();
          g.arc(rx[i], ry[i], cell * (0.35 + 1.4 * e), 0, TAU);
          g.stroke();
        }
        g.globalAlpha = 1;
      }

      /** Dust (dust = true) goes under the comet, sparkles over everything. */
      function drawParticles(dust) {
        if (!pn) return;
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < pn; i++) {
          const kind = pkind[i];
          if ((kind === 0) !== dust) continue;
          const life = plife[i] / pmax[i];
          const img = kind === 0 ? dotBlue : kind === 1 ? sparkGold : kind === 2 ? sparkWhite : dotCoral;
          const size = psize[i] * (kind === 0 ? 0.6 + 0.4 * life : 0.45 + 0.55 * life);
          g.globalAlpha = kind === 0 ? life * 0.55 : life * 0.9;
          g.drawImage(img, px[i] - size, py[i] - size, size * 2, size * 2);
        }
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }

      function chevron(i) {
        const a = ANGLE[i];
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        const rm = (padHub + padR) / 2 + 2;
        const cx = padX + ux * rm;
        const cy = padY + uy * rm;
        const s = padR * 0.12;
        g.beginPath();
        g.moveTo(cx - ux * s * 0.5 - uy * s, cy - uy * s * 0.5 + ux * s);
        g.lineTo(cx + ux * s * 0.5, cy + uy * s * 0.5);
        g.lineTo(cx - ux * s * 0.5 + uy * s, cy - uy * s * 0.5 - ux * s);
        g.stroke();
      }

      function drawPad() {
        for (let i = 0; i < 4; i++) {
          if (light[i] <= 0) continue;
          g.globalAlpha = easeOut(light[i]);
          g.save();
          g.translate(padX, padY);
          g.rotate(ANGLE[i] + Math.PI / 2);
          g.drawImage(lit.c, -lit.half, -lit.half, lit.half * 2, lit.half * 2);
          g.restore();
        }
        g.globalAlpha = 1;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.lineWidth = Math.max(4, padR * 0.045);
        const cur = phase === 'playing' ? lastDir(game) : null;
        for (let i = 0; i < 4; i++) {
          const d = DIRS[i];
          if (light[i] > 0.4) g.strokeStyle = '#ffffff';
          else if (phase === 'over') g.strokeStyle = 'rgba(240, 249, 255, 0.3)';
          else if (cur === d) g.strokeStyle = P.blue;
          else if (cur && OPPOSITE[cur] === d) g.strokeStyle = 'rgba(240, 249, 255, 0.25)';
          else g.strokeStyle = 'rgba(240, 249, 255, 0.85)';
          chevron(i);
        }
      }

      const fonts = new Map();
      /** The font string for a weight and size, built once. */
      function font(weight, size) {
        const key = weight * 1000 + size;
        let f = fonts.get(key);
        if (!f) {
          f = `${weight} ${size}px ${P.font}`;
          fonts.set(key, f);
        }
        return f;
      }

      function text(str, x, y, size, color, weight = 600, align = 'center') {
        g.font = font(weight, size);
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.fillStyle = color;
        g.fillText(str, x, y);
      }

      function starIcon(x, y, r) {
        const k = r / starR;
        g.drawImage(starImg, x - starHalf * k, y - starHalf * k, starHalf * 2 * k, starHalf * 2 * k);
      }

      let bestKey = -1;
      let bestLabel = '';
      let bestWidth = 0;

      /** A gold star and "Best N", centred on x. */
      function bestLine(x, y, size, color = P.dim) {
        if (bestKey !== best * 100 + size) {
          bestKey = best * 100 + size;
          bestLabel = `Best ${best}`;
          g.font = font(600, size);
          bestWidth = g.measureText(bestLabel).width;
        }
        const r = size * 0.5;
        const left = x - (r * 2 + 10 + bestWidth) / 2;
        starIcon(left + r, y, r);
        text(bestLabel, left + r * 2 + 10, y + 1, size, color, 600, 'left');
      }

      let scoreShown = -1;

      function drawScore() {
        if (game.score !== scoreShown) {
          scoreShown = game.score;
          scoreText = String(scoreShown);
          g.font = font(700, 40);
          scoreWidth = g.measureText(scoreText).width;
        }
        const passed = bestAtStart > 0 && game.score > bestAtStart;
        const s = 1 + 0.24 * scorePop * scorePop;
        const r = 15;
        const total = r * 2 + 12 + scoreWidth;
        g.save();
        g.translate(fx + fw / 2, 42);
        g.scale(s, s);
        starIcon(-total / 2 + r, 0, r);
        text(scoreText, -total / 2 + r * 2 + 12, 2, 40, passed ? P.gold : P.white, 700, 'left');
        g.restore();
        if (phase === 'playing') {
          if (passed) text('New best', padX, padY + padR + 52, 24, P.gold, 600);
          else if (best > 0) bestLine(padX, padY + padR + 52, 22);
        }
      }

      function dimField(alpha) {
        g.fillStyle = `rgba(5, 8, 22, ${alpha})`;
        g.beginPath();
        g.roundRect(fx, fy, fw, fh, fieldR);
        g.fill();
      }

      // Buttons, in screen pixels.
      const playBtn = { x: 0, y: 0, r: 56 };
      const againBtn = { x: 0, y: 0, w: 250, h: 72 };

      /** The start screen's picture: a comet sweeping up towards a star. */
      function drawHero(cx, cy) {
        const n = 28;
        let lx = 0;
        let ly = 0;
        g.lineCap = 'round';
        for (let i = 0; i <= n; i++) {
          // Along a gentle curve from the tail (i = 0) to the head (i = n).
          const t = i / n;
          const x = cx - 150 + 228 * t;
          const y = cy + 34 - 62 * t - 42 * t * (1 - t);
          if (i > 0) {
            const f = 1 - t;
            g.strokeStyle = RAMP[Math.round(f * 63)];
            g.lineWidth = 6 + 16 * t * t;
            g.beginPath();
            g.moveTo(lx, ly);
            g.lineTo(x, y);
            g.stroke();
          }
          lx = x;
          ly = y;
        }
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 0.85;
        g.drawImage(glowWhite, lx - 46, ly - 46, 92, 92);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = P.white;
        g.beginPath();
        g.arc(lx, ly, 13, 0, TAU);
        g.fill();
        starIcon(lx + 62, ly - 18, 17);
      }

      function drawReady() {
        dimField(0.35);
        const cx = fx + fw / 2;
        const cy = fy + fh / 2;
        drawHero(cx, cy - 148);
        text('Comet', cx, cy - 62, 56, P.white, 700);
        text('Catch the stars. Never touch your tail.', cx, cy - 14, 22, P.dim, 500);
        playBtn.x = cx;
        playBtn.y = cy + 82;
        const r = playBtn.r * (pressedBtn === 'play' ? 0.93 : 1);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 0.55;
        g.drawImage(glowGold, cx - r * 2.2, playBtn.y - r * 2.2, r * 4.4, r * 4.4);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = P.gold;
        g.beginPath();
        g.arc(cx, playBtn.y, r, 0, TAU);
        g.fill();
        g.fillStyle = DARK;
        g.lineJoin = 'round';
        g.lineWidth = r * 0.1;
        g.strokeStyle = DARK;
        g.beginPath();
        g.moveTo(cx - r * 0.24, playBtn.y - r * 0.36);
        g.lineTo(cx + r * 0.4, playBtn.y);
        g.lineTo(cx - r * 0.24, playBtn.y + r * 0.36);
        g.closePath();
        g.fill();
        g.stroke();
        if (best > 0) bestLine(cx, cy + 180, 24);
      }

      function drawOver(now) {
        const a = easeOut(clamp01((now - overAt - OVER_DELAY) / FADE));
        g.globalAlpha = a;
        dimField(0.64);
        const cx = fx + fw / 2;
        const cy = fy + fh / 2;
        const rise = (1 - a) * 14;
        text(full ? 'The sky is full!' : 'Score', cx, cy - 142 + rise, 24, P.dim, 500);
        text(String(game.score), cx, cy - 80 + rise, 88, P.white, 700);
        if (newBest && game.score > 0) {
          text('New best!', cx, cy - 4 + rise, 30, P.gold, 700);
          g.font = font(700, 30);
          const half = g.measureText('New best!').width / 2;
          starIcon(cx - half - 24, cy - 6 + rise, 13);
          starIcon(cx + half + 24, cy - 6 + rise, 13);
        } else {
          bestLine(cx, cy - 4 + rise, 24);
        }
        againBtn.x = cx - againBtn.w / 2;
        againBtn.y = cy + 62 + rise;
        const press = pressedBtn === 'again' ? 0.95 : 1;
        const bw = againBtn.w * press;
        const bh = againBtn.h * press;
        const bx = cx - bw / 2;
        const by = againBtn.y + (againBtn.h - bh) / 2;
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = a * 0.4;
        g.drawImage(glowGold, cx - bw * 0.75, by + bh / 2 - bh * 1.3, bw * 1.5, bh * 2.6);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = a;
        g.fillStyle = P.gold;
        g.beginPath();
        g.roundRect(bx, by, bw, bh, bh / 2);
        g.fill();
        text('Play again', cx, by + bh / 2 + 1, 26 * press, DARK, 700);
        g.globalAlpha = 1;
      }

      function render(now) {
        if (!g || !backdrop) return;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (shakeLeft > 0) {
          const k = shakeLeft / SHAKE_MS;
          const age = SHAKE_MS - shakeLeft;
          const amp = 7 * k * k;
          g.fillStyle = P.sky;
          g.fillRect(0, 0, W, H);
          g.translate(Math.sin(age * 0.11) * amp, Math.cos(age * 0.083) * amp * 0.6);
        }
        g.drawImage(backdrop, 0, 0, W, H);
        drawPad();
        // Everything in the field, clipped to it once.
        g.save();
        g.beginPath();
        g.roundRect(fx, fy, fw, fh, fieldR);
        g.clip();
        g.translate(fx, fy);
        if (phase !== 'ready') {
          drawStar(now);
          drawParticles(true);
          drawComet(now);
          drawRings();
        }
        g.translate(-fx, -fy);
        if (phase === 'ready') drawReady();
        else if (phase === 'over' && overShown) drawOver(now);
        g.translate(fx, fy);
        drawParticles(false);
        g.restore();
        if (phase === 'playing' || (phase === 'over' && !overShown)) drawScore();
      }

      // ----------------------------------------------------- input --

      const inField = (x, y) => x >= fx && x <= fx + fw && y >= fy && y <= fy + fh;
      const inPad = (x, y) => (x >= panelX - 12 && y >= TOP) || Math.hypot(x - padX, y - padY) <= padR + 24;
      const onPlay = (x, y) => Math.hypot(x - playBtn.x, y - playBtn.y) <= playBtn.r + 16;
      const onAgain = (x, y) =>
        x >= againBtn.x - 14 && x <= againBtn.x + againBtn.w + 14 && y >= againBtn.y - 14 && y <= againBtn.y + againBtn.h + 14;

      /** The pad direction under a finger; a finger already on one needs a clear move to change. */
      function padDir(x, y, current) {
        const dx = x - padX;
        const dy = y - padY;
        if (dx * dx + dy * dy < 18 * 18) return current;
        const ax = Math.abs(dx);
        const ay = Math.abs(dy);
        const horizontal = dx > 0 ? 'right' : 'left';
        const vertical = dy > 0 ? 'down' : 'up';
        if (current === 'left' || current === 'right') return ay > ax * 1.4 ? vertical : horizontal;
        if (current === 'up' || current === 'down') return ax > ay * 1.4 ? horizontal : vertical;
        return ax > ay ? horizontal : vertical;
      }

      function press(dir) {
        const i = DIR_INDEX[dir];
        held[i]++;
        light[i] = 1;
        if (phase === 'ready') start(dir);
        else steer(dir);
        invalidate();
      }

      function release(dir) {
        const i = DIR_INDEX[dir];
        held[i] = Math.max(0, held[i] - 1);
        invalidate();
      }

      function local(e) {
        const r = canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      }

      function onDown(e) {
        const [x, y] = local(e);
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* steering still works without it */
        }
        if (inPad(x, y)) {
          const dir = padDir(x, y, null);
          pointers.set(e.pointerId, { kind: 'pad', dir });
          if (dir) press(dir);
          return;
        }
        if (phase === 'ready' && onPlay(x, y)) {
          pointers.set(e.pointerId, { kind: 'button', id: 'play' });
          pressedBtn = 'play';
          invalidate();
          return;
        }
        if (phase === 'over' && overShown && onAgain(x, y)) {
          pointers.set(e.pointerId, { kind: 'button', id: 'again' });
          pressedBtn = 'again';
          invalidate();
          return;
        }
        if (phase === 'playing' && inField(x, y)) pointers.set(e.pointerId, { kind: 'swipe', x, y });
      }

      function onMove(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        const [x, y] = local(e);
        if (p.kind === 'pad') {
          const dir = padDir(x, y, p.dir);
          if (dir && dir !== p.dir) {
            if (p.dir) release(p.dir);
            p.dir = dir;
            press(dir);
          }
        } else if (p.kind === 'swipe') {
          const dir = directionFromSwipe(x - p.x, y - p.y, SWIPE_PX);
          if (dir) {
            steer(dir);
            // The next swipe counts from here, so one finger can draw an L.
            p.x = x;
            p.y = y;
          }
        } else {
          const inside = p.id === 'play' ? onPlay(x, y) : onAgain(x, y);
          const want = inside ? p.id : null;
          if (want !== pressedBtn) {
            pressedBtn = want;
            invalidate();
          }
        }
      }

      function onUp(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (p.kind === 'pad') {
          if (p.dir) release(p.dir);
          return;
        }
        if (p.kind !== 'button') return;
        const [x, y] = local(e);
        pressedBtn = null;
        invalidate();
        if (p.id === 'play' && phase === 'ready' && onPlay(x, y)) {
          sound.ui.tap();
          start(null);
        } else if (p.id === 'again' && phase === 'over' && overShown && onAgain(x, y)) {
          sound.ui.tap();
          start(null);
        }
      }

      function onCancel(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (p.kind === 'pad' && p.dir) release(p.dir);
        if (p.kind === 'button') {
          pressedBtn = null;
          invalidate();
        }
      }

      function onKey(e) {
        const dir = KEYS[e.key];
        if (dir) {
          e.preventDefault();
          light[DIR_INDEX[dir]] = 1;
          if (phase === 'ready') start(dir);
          else steer(dir);
          invalidate();
          return;
        }
        if ((e.key === 'Enter' || e.key === ' ') && (phase === 'ready' || (phase === 'over' && overShown))) {
          e.preventDefault();
          sound.ui.tap();
          start(null);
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

      // ----------------------------------------------------- mount --

      const fit = kit.fitCanvas(el, (w, h) => layout(w, h));
      const canvas = fit.canvas;
      g = fit.ctx;
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('contextmenu', preventMenu);
      window.addEventListener('keydown', onKey);
      document.addEventListener('visibilitychange', onVisibility);
      ctx.setBusy(false);

      function preventMenu(e) {
        e.preventDefault();
      }

      return () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('contextmenu', preventMenu);
        window.removeEventListener('keydown', onKey);
        document.removeEventListener('visibilitychange', onVisibility);
        pointers.clear();
        fit.dispose();
        ctx.setBusy(false);
        W = 0;
      };
    },
  });
})();

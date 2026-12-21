/*
 * NextNamaz games — on this TV only.
 *
 * This file lives on the Raspberry Pi (/var/www/nextnamaz/nn-local/games.js).
 * The Pi's own cache (nginx, /etc/nginx/conf.d/nextnamaz.conf) adds it to the
 * TV page as it passes through. nextnamaz.com and every other screen never
 * see it. To turn it off, delete the two "sub_filter" lines there and run
 * `sudo systemctl reload nginx`.
 *
 * Triple tap the screen: prayer times <-> games. The game gives the screen
 * back to the prayer times by itself after 45 seconds without a touch, never
 * opens in the 10 minutes before a prayer or the 20 after one begins, and
 * closes itself when one comes up.
 *
 * Comet: steer a comet across a night sky that wraps at the edges, collect
 * stars, grow a longer tail, and don't fly into it. Swipe the way to go, or
 * tap on the side of the comet you want it to turn to.
 */
(() => {
  'use strict';

  // ---------------------------------------------------------------- rules --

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

  /** Milliseconds between steps: about 6 a second at first, up to about 13. */
  const stepInterval = (score) => Math.max(75, 160 - score * 4);

  function directionFromSwipe(dx, dy, minPx) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < minPx) return null;
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'down' : 'up';
  }

  function directionFromTap(head, tap, heading) {
    if (heading === 'left' || heading === 'right') return tap.y < head.y ? 'up' : 'down';
    return tap.x < head.x ? 'left' : 'right';
  }

  // ------------------------------------------------------------- gestures --

  const TAP_MAX_MS = 350;
  const TAP_SLOP_PX = 20;
  const TRIPLE_TAP_GAP_MS = 500;
  const TRIPLE_TAP_RADIUS_PX = 120;

  /** The taps of a possible triple tap with this one added; three means done. */
  function nextTaps(previous, tap) {
    const first = previous[0];
    const last = previous[previous.length - 1];
    if (
      !first ||
      previous.length >= 3 ||
      tap.t - last.t > TRIPLE_TAP_GAP_MS ||
      Math.hypot(tap.x - first.x, tap.y - first.y) > TRIPLE_TAP_RADIUS_PX
    ) {
      return [tap];
    }
    return [...previous, tap];
  }

  /** Whole minutes from now until an "HH:MM" time, today or tomorrow. */
  function minutesUntil(time, now) {
    const [h, m] = String(time).split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    return (((h * 60 + m - nowMinutes) % 1440) + 1440) % 1440;
  }

  const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const BEFORE_PRAYER_MIN = 10;
  const AFTER_PRAYER_MIN = 20;

  /** No games close to a prayer, nor while one is being prayed. */
  function gamesAllowedAt(times, now) {
    if (!times) return true;
    for (const name of PRAYERS) {
      const until = minutesUntil(times[name], now);
      if (until === null) continue;
      if (until <= BEFORE_PRAYER_MIN) return false;
      if (1440 - until < AFTER_PRAYER_MIN) return false;
    }
    return true;
  }

  const rules = { newGame, turn, step, placeStar, stepInterval, directionFromSwipe, directionFromTap, nextTaps, minutesUntil, gamesAllowedAt };
  if (typeof window === 'undefined') {
    globalThis.NN_GAMES = rules; // tests
    return;
  }

  // Only on a TV page, and only once per page.
  const page = location.pathname.match(/^\/tv\/([0-9a-f-]{36})\/?$/i);
  if (!page || window.__nnGames) return;
  window.__nnGames = true;
  const screenId = page[1];

  // ----------------------------------------------------------- the game --

  const COLS = 24;
  const SWIPE_PX = 30;
  const RESTART_DELAY_MS = 900;
  const BEST_KEY = 'nn-game-comet-best';
  const SKY = '#050816';
  const STAR = '#fbbf24';
  const TAIL_RGB = '125, 211, 252';
  const HEAD = '#f0f9ff';
  const INK = 'rgba(255, 255, 255, 0.88)';
  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

  const readBest = () => {
    try {
      return Number(localStorage.getItem(BEST_KEY)) || 0;
    } catch {
      return 0;
    }
  };
  const saveBest = (score) => {
    try {
      localStorage.setItem(BEST_KEY, String(score));
    } catch {
      /* not kept */
    }
  };

  function circle(ctx, cx, cy, r) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }

  function starShape(ctx, cx, cy, outer) {
    const inner = outer * 0.45;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
    ctx.closePath();
  }

  /** The night sky, painted once per size and copied each frame. */
  function paintSky(width, height, dpr) {
    const sky = document.createElement('canvas');
    sky.width = Math.round(width * dpr);
    sky.height = Math.round(height * dpr);
    const ctx = sky.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = SKY;
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.08 + Math.random() * 0.3})`;
      circle(ctx, Math.random() * width, Math.random() * height, 0.6 + Math.random() * 1.2);
      ctx.fill();
    }
    return sky;
  }

  /**
   * Runs Comet on a canvas. Draws only when something changes (each step,
   * 6 to 13 times a second), never every frame, so the Pi stays cool.
   * Returns a function that stops it.
   */
  function startComet(canvas) {
    const ctx = canvas.getContext('2d');
    let width = 0;
    let height = 0;
    let cell = 0;
    let rows = 0;
    let left = 0;
    let top = 0;
    let sky = null;
    let game = newGame(COLS, 8);
    let phase = 'ready'; // ready | playing | over
    let overAt = 0;
    let best = readBest();
    let timer = null;
    let finger = null;

    const center = (x, y) => ({ x: left + (x + 0.5) * cell, y: top + (y + 0.5) * cell });

    const text = (value, x, y, size, align) => {
      ctx.font = `600 ${Math.round(size)}px system-ui, sans-serif`;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = INK;
      ctx.fillText(value, x, y);
    };

    const playButton = (cx, cy, r) => {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      circle(ctx, cx, cy, r);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = Math.max(2, r * 0.06);
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.3, cy - r * 0.45);
      ctx.lineTo(cx + r * 0.5, cy);
      ctx.lineTo(cx - r * 0.3, cy + r * 0.45);
      ctx.closePath();
      ctx.fill();
    };

    const bestLine = (cx, cy, size) => {
      ctx.fillStyle = STAR;
      starShape(ctx, cx - size * 0.9, cy, size * 0.5);
      ctx.fill();
      text(String(best), cx - size * 0.2, cy, size, 'left');
    };

    const draw = () => {
      ctx.drawImage(sky, 0, 0, width, height);
      if (game.star) {
        const s = center(game.star.x, game.star.y);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.18)';
        circle(ctx, s.x, s.y, cell * 0.55);
        ctx.fill();
        ctx.fillStyle = STAR;
        starShape(ctx, s.x, s.y, cell * 0.42);
        ctx.fill();
      }
      // Tail first, fading and thinning to its end, then the head on top.
      const n = game.body.length;
      for (let i = n - 1; i >= 1; i--) {
        const c = center(game.body[i].x, game.body[i].y);
        const near = 1 - i / n;
        ctx.fillStyle = `rgba(${TAIL_RGB}, ${0.2 + 0.65 * near})`;
        circle(ctx, c.x, c.y, cell * (0.16 + 0.26 * near));
        ctx.fill();
      }
      const h = center(game.body[0].x, game.body[0].y);
      ctx.fillStyle = `rgba(${TAIL_RGB}, 0.28)`;
      circle(ctx, h.x, h.y, cell * 0.62);
      ctx.fill();
      ctx.fillStyle = game.over ? '#fca5a5' : HEAD;
      circle(ctx, h.x, h.y, cell * 0.42);
      ctx.fill();

      if (phase === 'playing') {
        text(String(game.score), left + cell * 0.5, top + cell * 0.7, cell * 0.9, 'left');
        return;
      }
      ctx.fillStyle = 'rgba(5, 8, 22, 0.6)';
      ctx.fillRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      if (phase === 'ready') {
        playButton(cx, cy - cell * 0.6, cell * 2.2);
        if (best > 0) bestLine(cx, cy + cell * 2.6, cell * 0.9);
        return;
      }
      text(String(game.score), cx, cy - cell * 1.6, cell * 3, 'center');
      bestLine(cx, cy + cell * 0.6, cell * 0.9);
      if (performance.now() - overAt >= RESTART_DELAY_MS) playButton(cx, cy + cell * 3, cell * 1.3);
    };

    const tick = () => {
      game = step(game);
      if (game.over) {
        phase = 'over';
        overAt = performance.now();
        if (game.score > best) {
          best = game.score;
          saveBest(best);
        }
        draw();
        timer = setTimeout(draw, RESTART_DELAY_MS);
        return;
      }
      draw();
      timer = setTimeout(tick, stepInterval(game.score));
    };

    const start = () => {
      clearTimeout(timer);
      game = newGame(COLS, rows);
      phase = 'playing';
      draw();
      timer = setTimeout(tick, stepInterval(0));
    };

    const layout = () => {
      clearTimeout(timer);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cell = Math.max(8, Math.floor(width / COLS));
      rows = Math.max(6, Math.floor(height / cell));
      left = Math.floor((width - cell * COLS) / 2);
      top = Math.floor((height - cell * rows) / 2);
      sky = paintSky(width, height, dpr);
      game = newGame(COLS, rows);
      phase = 'ready';
      draw();
    };

    const steer = (direction) => {
      if (phase === 'playing') game = turn(game, direction);
    };
    const canRestart = () => phase === 'ready' || performance.now() - overAt >= RESTART_DELAY_MS;

    const onDown = (e) => {
      if (!e.isPrimary) return;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* steering still works without it */
      }
      finger = { id: e.pointerId, x: e.offsetX, y: e.offsetY, swiped: false };
    };
    const onMove = (e) => {
      if (!finger || e.pointerId !== finger.id) return;
      const direction = directionFromSwipe(e.offsetX - finger.x, e.offsetY - finger.y, SWIPE_PX);
      if (!direction) return;
      steer(direction);
      // The next swipe counts from here, so one finger can draw an L.
      finger = { id: finger.id, x: e.offsetX, y: e.offsetY, swiped: true };
    };
    const onUp = (e) => {
      if (!finger || e.pointerId !== finger.id) return;
      const swiped = finger.swiped;
      finger = null;
      if (swiped) return;
      if (phase !== 'playing') {
        if (canRestart()) start();
        return;
      }
      const head = game.body[0];
      steer(directionFromTap(center(head.x, head.y), { x: e.offsetX, y: e.offsetY }, game.heading));
    };
    const onCancel = () => {
      finger = null;
    };
    const onKey = (e) => {
      const direction = KEYS[e.key];
      if (direction && phase === 'playing') steer(direction);
      else if ((direction || e.key === ' ' || e.key === 'Enter') && canRestart()) start();
    };

    const resize = new ResizeObserver(layout);
    resize.observe(canvas);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      resize.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
    };
  }

  // ------------------------------------------- switching with the times --

  const IDLE_MS = 45_000;
  const GUARD_EVERY_MS = 15_000;

  // Today's times, read through the Pi's cache so they are there offline too.
  let times = null;
  const loadTimes = async () => {
    try {
      const res = await fetch(`/api/screens/${screenId}/times`, { cache: 'no-store' });
      if (res.ok) times = (await res.json()).times || times;
    } catch {
      /* keep the last ones */
    }
  };
  loadTimes();
  setInterval(loadTimes, 10 * 60_000);

  const allowed = () => !document.querySelector('[data-blackout="on"]') && gamesAllowedAt(times, new Date());

  let layer = null;
  let stopGame = null;
  let idleTimer = null;
  let guardTimer = null;

  // Built on first use, not at page load, so the page is left exactly as the
  // site sent it until someone actually plays.
  function buildLayer() {
    const style = document.createElement('style');
    style.textContent = `
      html[data-nn-game] body > *:not(#nn-games) { display: none !important; }
      #nn-games { position: fixed; inset: 0; z-index: 2147483000; background: ${SKY};
        touch-action: none; user-select: none; -webkit-user-select: none; cursor: none; }
      #nn-games canvas { display: block; width: 100%; height: 100%; }
      #nn-games button { position: absolute; top: 2.5vmin; right: 2.5vmin;
        width: clamp(44px, 9vmin, 120px); height: clamp(44px, 9vmin, 120px); padding: 0;
        border-radius: 50%; border: 1px solid rgba(255,255,255,.25); background: rgba(255,255,255,.1);
        color: rgba(255,255,255,.8); font: 400 clamp(22px, 4.5vmin, 60px)/1 system-ui, sans-serif;
        display: flex; align-items: center; justify-content: center; }
      #nn-games button:active { background: rgba(255,255,255,.25); }`;
    document.head.appendChild(style);
    const root = document.createElement('div');
    root.id = 'nn-games';
    root.innerHTML = '<canvas></canvas><button type="button" aria-label="Back to the prayer times">✕</button>';
    root.querySelector('button').addEventListener('click', closeGames);
    // Touches in the game stay in the game: the TV page doesn't see them.
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'contextmenu']) {
      root.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type === 'contextmenu') e.preventDefault();
      });
    }
    return root;
  }

  const keepOpen = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(closeGames, IDLE_MS);
  };

  function openGames() {
    try {
      if (!layer) layer = buildLayer();
      document.body.appendChild(layer);
      document.documentElement.setAttribute('data-nn-game', 'open');
      stopGame = startComet(layer.querySelector('canvas'));
      keepOpen();
      guardTimer = setInterval(() => {
        if (!allowed()) closeGames();
      }, GUARD_EVERY_MS);
    } catch {
      closeGames();
    }
  }

  function closeGames() {
    clearTimeout(idleTimer);
    clearInterval(guardTimer);
    if (stopGame) stopGame();
    stopGame = null;
    document.documentElement.removeAttribute('data-nn-game');
    if (layer) layer.remove();
  }

  const isOpen = () => document.documentElement.hasAttribute('data-nn-game');

  // Listening before anything else on the page, so taps are seen everywhere.
  let taps = [];
  let down = null;
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (isOpen()) keepOpen();
      if (e.pointerType !== 'touch' || !e.isPrimary) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    },
    true
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      if (!down || e.pointerId !== down.id) return;
      const start = down;
      down = null;
      if (e.timeStamp - start.t > TAP_MAX_MS || Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP_PX) {
        taps = [];
        return;
      }
      taps = nextTaps(taps, { x: start.x, y: start.y, t: start.t });
      if (taps.length < 3) return;
      taps = [];
      if (isOpen()) closeGames();
      else if (allowed()) openGames();
    },
    true
  );
  window.addEventListener(
    'pointercancel',
    (e) => {
      if (down && e.pointerId === down.id) down = null;
    },
    true
  );
  window.addEventListener('keydown', () => isOpen() && keepOpen(), true);
})();

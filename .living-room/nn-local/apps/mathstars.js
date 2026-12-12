/*
 * Math Stars, for the living-room catalog (Raspberry Pi touchscreen, 1024x600).
 *
 * Gentle maths practice for children of about 5 to 10. Pick a level (count
 * objects, + to 10, + and - to 20, times tables), answer ten questions with
 * big buttons, and earn up to three stars a round. Every star lights one more
 * point in a night-sky picture: a crescent, a lantern, a fish, a mosque and a
 * star, one after another. No timer, no harsh sounds: a wrong answer hums
 * softly and the right one is shown before the next question.
 *
 * Flat art with crisp edges, no glows. One canvas: the sky and the sprites
 * are painted once; the animation loop runs only while something moves (a
 * question arriving, a star burst, the results), and is still otherwise.
 */
(() => {
  'use strict';

    const MINUS = '−';
  const TIMES = '×';
  const ROUND = 10;

  const LEVELS = [
    { id: 'count', name: 'Brojanje', glyph: '', fill: '#fbbf24', lip: '#c27c0e' },
    { id: 'add10', name: '+ do 10', glyph: '+', fill: '#6ee7b7', lip: '#2fa57c' },
    { id: 'pm20', name: `+ ${MINUS} do 20`, glyph: `+ ${MINUS}`, fill: '#7dd3fc', lip: '#3a98c9' },
    { id: 'times', name: 'Množenje', glyph: TIMES, fill: '#c4b5fd', lip: '#8b74de' },
  ];

  /** The pictures the stars fill in, in unit coordinates, and their lines. */
  const SKIES = [
    {
      name: 'Polumjesec',
      acc: 'polumjesec',
      done: 'Polumjesec je gotov!',
      pts: [
        [0.74, 0.16], [0.43, 0.09], [0.18, 0.23], [0.08, 0.5], [0.18, 0.77], [0.43, 0.91], [0.74, 0.84],
        [0.45, 0.75], [0.34, 0.6], [0.34, 0.4], [0.45, 0.25], [0.86, 0.5],
      ],
      lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 0]],
    },
    {
      name: 'Fenjer',
      acc: 'fenjer',
      done: 'Fenjer je gotov!',
      pts: [
        [0.5, 0.05], [0.38, 0.2], [0.62, 0.2], [0.27, 0.37], [0.73, 0.37], [0.3, 0.7], [0.7, 0.7],
        [0.4, 0.84], [0.6, 0.84], [0.5, 0.96], [0.5, 0.54],
      ],
      lines: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4], [3, 4], [3, 5], [4, 6], [5, 6], [5, 7], [6, 8], [7, 8], [7, 9], [8, 9]],
    },
    {
      name: 'Riba',
      acc: 'ribu',
      done: 'Riba je gotova!',
      pts: [
        [0.9, 0.5], [0.72, 0.28], [0.52, 0.21], [0.34, 0.3], [0.25, 0.5], [0.34, 0.7], [0.52, 0.79],
        [0.72, 0.72], [0.07, 0.27], [0.07, 0.73], [0.76, 0.44],
      ],
      lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0], [4, 8], [8, 9], [9, 4]],
    },
    {
      name: 'Džamija',
      acc: 'džamiju',
      done: 'Džamija je gotova!',
      pts: [
        [0.12, 0.9], [0.16, 0.6], [0.24, 0.42], [0.4, 0.32], [0.56, 0.42], [0.64, 0.6], [0.66, 0.9],
        [0.4, 0.16], [0.84, 0.9], [0.84, 0.36], [0.84, 0.14],
      ],
      lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0], [1, 5], [3, 7], [6, 8], [8, 9], [9, 10]],
    },
    {
      name: 'Zvijezda',
      acc: 'zvijezdu',
      done: 'Zvijezda je gotova!',
      pts: (() => {
        const out = [];
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const r = i % 2 === 0 ? 0.47 : 0.2;
          out.push([0.5 + Math.cos(a) * r, 0.53 + Math.sin(a) * r]);
        }
        return out;
      })(),
      lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 0]],
    },
  ];
  const SKY_STARS = SKIES.reduce((n, s) => n + s.pts.length, 0);

  /** Where a total of stars has got to: which picture, and how many points of it are lit. */
  function skyProgress(total) {
    const cycle = Math.floor(total / SKY_STARS);
    let left = total - cycle * SKY_STARS;
    let index = 0;
    while (left >= SKIES[index].pts.length) {
      left -= SKIES[index].pts.length;
      index++;
    }
    return { cycle, index, lit: left, finished: cycle * SKIES.length + index };
  }

  // ---------------------------------------------------------- questions --

  const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  /** Bosnian counting: 1 zvijezda, 2-4 zvijezde, 5+ zvijezda (11-14 count as 5+). */
  const plural = (n, one, few, many) => {
    const t = n % 10;
    const h = n % 100;
    return t === 1 && h !== 11 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
  };
  const stars = (n) => plural(n, 'zvijezda', 'zvijezde', 'zvijezda');
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  function choicesFor(answer, count, near, lo, hi) {
    const out = new Set([answer]);
    const pool = shuffle(near.filter((v) => v !== answer && v >= lo && v <= hi && Number.isInteger(v)));
    for (const v of pool) {
      if (out.size >= count) break;
      out.add(v);
    }
    for (let d = 1; out.size < count && d < 40; d++) {
      if (answer + d <= hi) out.add(answer + d);
      if (out.size < count && answer - d >= lo) out.add(answer - d);
    }
    return shuffle([...out]);
  }

  function makeQuestion(level) {
    if (level === 'count') {
      const n = rint(1, 10);
      const kind = Math.random() < 0.5 ? 'star' : 'apple';
      return { key: `c${n}${kind}`, kind, n, answer: n, text: `Koliko ${kind === 'star' ? 'zvijezda' : 'jabuka'}?`, choices: choicesFor(n, 3, [n - 1, n + 1, n - 2, n + 2], 1, 10) };
    }
    if (level === 'add10') {
      const a = rint(1, 9);
      const b = rint(1, 10 - a);
      const ans = a + b;
      return { key: `${a}+${b}`, a, b, op: '+', answer: ans, choices: choicesFor(ans, 4, [ans - 1, ans + 1, ans - 2, ans + 2], 0, 10) };
    }
    if (level === 'pm20') {
      if (Math.random() < 0.5) {
        const a = rint(2, 17);
        const b = rint(1, Math.min(10, 20 - a));
        const ans = a + b;
        return { key: `${a}+${b}`, a, b, op: '+', answer: ans, choices: choicesFor(ans, 4, [ans - 1, ans + 1, ans - 2, ans + 2, ans - 10], 0, 20) };
      }
      const a = rint(6, 20);
      const b = rint(1, Math.min(10, a - 1));
      const ans = a - b;
      return { key: `${a}-${b}`, a, b, op: MINUS, answer: ans, choices: choicesFor(ans, 4, [ans - 1, ans + 1, ans + 2, ans - 2, a + b], 0, 20) };
    }
    const a = Math.random() < 0.08 ? 1 : rint(2, 10);
    const b = rint(1, 10);
    const ans = a * b;
    return { key: `${a}x${b}`, a, b, op: TIMES, answer: ans, choices: choicesFor(ans, 4, [(a + 1) * b, (a - 1) * b, a * (b + 1), a * (b - 1), ans + 1, ans - 1, ans + 10], 0, 100) };
  }

  function makeRound(level) {
    const seen = new Set();
    const out = [];
    for (let tries = 0; out.length < ROUND && tries < 400; tries++) {
      const q = makeQuestion(level);
      if (seen.has(q.key)) continue;
      seen.add(q.key);
      out.push(q);
    }
    while (out.length < ROUND) out.push(makeQuestion(level));
    return out;
  }

  const starsFor = (right) => (right >= 9 ? 3 : right >= 6 ? 2 : 1);

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'mathstars',
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const P = ctx.palette;
      const NAVY = '#0b1430';
      const SURFACE = '#121b3d';
      const GOLD = '#fbbf24';
      const GOLD_DARK = '#d97706';
      const GOLD_LIGHT = '#fde68a';
      const BUTTON = '#eef2ff';
      const BUTTON_LIP = '#a9b4d6';

      let total = Math.max(0, Math.floor(Number(store.get('total', 0)) || 0));
      const best = (() => {
        const b = store.get('best', {});
        return b && typeof b === 'object' ? b : {};
      })();

      // ------------------------------------------------------ state --

      let W = 0;
      let H = 0;
      let dpr = 1;
      let g = null;
      let backdrop = null;
      let starImg = null;
      let starNavy = null;
      let appleImg = null;
      let sparks = [];

      let screen = 'menu'; // menu | round | results
      let screenAt = 0;
      let level = LEVELS[0];
      let questions = [];
      let qi = 0;
      let q = null;
      let qAt = 0;
      let picked = -1; // index of the chosen answer
      let pickedAt = 0;
      let wasRight = false;
      let streak = 0;
      let right = 0;
      let marks = []; // per question: 1 right, 0 wrong
      let earned = 0;
      let totalBefore = 0;
      let buttons = [];
      let pressed = null;
      let raf = 0;
      let lastNow = 0;
      let animUntil = 0;
      let lastLabel = '';
      const pointers = new Map();
      const timers = new Set();

      // Particles in flat arrays: a frame allocates nothing.
      const MAXP = 160;
      const px = new Float32Array(MAXP);
      const py = new Float32Array(MAXP);
      const pvx = new Float32Array(MAXP);
      const pvy = new Float32Array(MAXP);
      const page = new Float32Array(MAXP);
      const plife = new Float32Array(MAXP);
      const psize = new Float32Array(MAXP);
      const pkind = new Uint8Array(MAXP);
      let pn = 0;

      // Crisp rings that spread where a star lands.
      const MAXR = 8;
      const rx = new Float32Array(MAXR);
      const ry = new Float32Array(MAXR);
      const rr = new Float32Array(MAXR);
      const rat = new Float64Array(MAXR);
      let rn = 0;
      const RING_MS = 520;

      // ---------------------------------------------------- helpers --

      const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
      const easeOut = (t) => 1 - (1 - t) ** 3;
      const easeBack = (t) => {
        const c = 1.7;
        return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
      };

      function makeCanvas(wc, hc) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(wc * dpr));
        c.height = Math.max(1, Math.ceil(hc * dpr));
        const qq = c.getContext('2d');
        qq.scale(dpr, dpr);
        return { c, q: qq };
      }

      function starPoints(cx, cy, outer, ratio, points = 5, rot = -Math.PI / 2) {
        const out = [];
        for (let i = 0; i < points * 2; i++) {
          const r = i % 2 === 0 ? outer : outer * ratio;
          const a = rot + (i * Math.PI) / points;
          out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
        return out;
      }

      function polygon(qq, pts) {
        qq.beginPath();
        for (const [x, y] of pts) qq.lineTo(x, y);
        qq.closePath();
      }

      function later(fn, ms) {
        const id = setTimeout(() => {
          timers.delete(id);
          fn();
        }, ms);
        timers.add(id);
        return id;
      }

      // -------------------------------------------------------- art --

      // Sprites are drawn for a star of radius 50 on a canvas 112 across.
      const SPRITE_R = 50;
      const SPRITE_HALF = 56;

      /** A folded-paper star: each arm has a light face and a shaded face. */
      function paintStar(light, dark) {
        const { c, q: s } = makeCanvas(SPRITE_HALF * 2, SPRITE_HALF * 2);
        const cx = SPRITE_HALF;
        const cy = SPRITE_HALF + 2;
        const pts = starPoints(cx, cy, SPRITE_R * 0.96, 0.5);
        s.lineJoin = 'round';
        s.fillStyle = dark;
        s.strokeStyle = dark;
        s.lineWidth = 5;
        polygon(s, pts);
        s.fill();
        s.stroke();
        s.save();
        polygon(s, pts);
        s.clip();
        s.fillStyle = light;
        for (let i = 0; i < 10; i += 2) {
          const tip = pts[i];
          const prev = pts[(i + 9) % 10];
          s.beginPath();
          s.moveTo(cx, cy);
          s.lineTo(prev[0], prev[1]);
          s.lineTo(tip[0], tip[1]);
          s.closePath();
          s.fill();
        }
        s.restore();
        return c;
      }

      function paintApple() {
        const R = SPRITE_R;
        const { c, q: s } = makeCanvas(SPRITE_HALF * 2, SPRITE_HALF * 2);
        const cx = SPRITE_HALF;
        const cy = SPRITE_HALF + 7;
        const body = () => {
          s.beginPath();
          s.moveTo(cx, cy - R * 0.6);
          s.bezierCurveTo(cx + R * 0.45, cy - R * 0.92, cx + R * 1.0, cy - R * 0.6, cx + R * 0.92, cy + R * 0.05);
          s.bezierCurveTo(cx + R * 0.85, cy + R * 0.6, cx + R * 0.45, cy + R * 0.95, cx + R * 0.18, cy + R * 0.86);
          s.quadraticCurveTo(cx, cy + R * 0.78, cx - R * 0.18, cy + R * 0.86);
          s.bezierCurveTo(cx - R * 0.45, cy + R * 0.95, cx - R * 0.85, cy + R * 0.6, cx - R * 0.92, cy + R * 0.05);
          s.bezierCurveTo(cx - R * 1.0, cy - R * 0.6, cx - R * 0.45, cy - R * 0.92, cx, cy - R * 0.6);
          s.closePath();
        };
        body();
        s.fillStyle = '#e11d48';
        s.fill();
        // The lit left side, as one crisp shape.
        s.save();
        body();
        s.clip();
        s.fillStyle = '#fb5a73';
        s.beginPath();
        s.ellipse(cx - R * 0.2, cy - R * 0.05, R * 0.66, R * 0.86, 0.15, 0, Math.PI * 2);
        s.fill();
        s.restore();
        s.fillStyle = '#ffd5dc';
        s.beginPath();
        s.ellipse(cx - R * 0.5, cy - R * 0.22, R * 0.09, R * 0.2, 0.45, 0, Math.PI * 2);
        s.fill();
        s.strokeStyle = '#7c4a1e';
        s.lineWidth = R * 0.11;
        s.lineCap = 'round';
        s.beginPath();
        s.moveTo(cx, cy - R * 0.52);
        s.quadraticCurveTo(cx + R * 0.02, cy - R * 0.82, cx + R * 0.13, cy - R * 0.98);
        s.stroke();
        s.fillStyle = '#22c55e';
        s.beginPath();
        s.moveTo(cx + R * 0.1, cy - R * 0.8);
        s.quadraticCurveTo(cx + R * 0.45, cy - R * 1.12, cx + R * 0.75, cy - R * 0.88);
        s.quadraticCurveTo(cx + R * 0.42, cy - R * 0.6, cx + R * 0.1, cy - R * 0.8);
        s.fill();
        s.strokeStyle = '#15803d';
        s.lineWidth = 2;
        s.beginPath();
        s.moveTo(cx + R * 0.14, cy - R * 0.8);
        s.lineTo(cx + R * 0.62, cy - R * 0.87);
        s.stroke();
        return c;
      }

      function paintSpark(color) {
        const R = 12;
        const { c, q: s } = makeCanvas(R * 2, R * 2);
        s.fillStyle = color;
        polygon(s, starPoints(R, R, R * 0.95, 0.3, 4));
        s.fill();
        return c;
      }

      function buildArt() {
        starImg = paintStar('#fcd34d', '#f59e0b');
        starNavy = paintStar('#1e2a5a', NAVY);
        appleImg = paintApple();
        sparks = [paintSpark(GOLD), paintSpark('#ffffff'), paintSpark('#6ee7b7'), paintSpark('#7dd3fc')];
        const { c, q: s } = makeCanvas(W, H);
        s.drawImage(kit.paintSky(W, H, { stars: 120, seed: 7 }), 0, 0, W, H);
        backdrop = c;
      }

      // ---------------------------------------------------- layout --

      let menuBtns = [];
      let skyBox = { x: 0, y: 0, w: 0, h: 0 };
      let answerY = 0;
      let answerH = 0;

      function layout(w, h) {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        buildArt();
        const top = 92;
        const gap = 20;
        const leftW = Math.round(w * 0.56);
        const bw = Math.floor((leftW - 40 - gap) / 2);
        const bh = Math.floor((h - top - 30 - gap) / 2);
        menuBtns = LEVELS.map((lv, i) => ({
          id: `level:${lv.id}`,
          level: lv,
          x: 40 + (i % 2) * (bw + gap),
          y: top + Math.floor(i / 2) * (bh + gap),
          w: bw,
          h: bh,
        }));
        skyBox = { x: leftW + 24, y: top, w: w - leftW - 24 - 32, h: h - top - 24 };
        answerH = Math.min(118, Math.round(h * 0.2));
        answerY = h - answerH - 44;
        rebuildButtons();
        invalidate(500);
      }

      function rebuildButtons() {
        if (screen === 'menu') {
          buttons = menuBtns;
        } else if (screen === 'round' && q) {
          const n = q.choices.length;
          const gap = n === 3 ? 30 : 22;
          const bw = n === 3 ? 230 : 196;
          const totalW = n * bw + (n - 1) * gap;
          const x0 = (W - totalW) / 2;
          buttons = q.choices.map((v, i) => ({ id: `answer:${i}`, index: i, value: v, x: x0 + i * (bw + gap), y: answerY, w: bw, h: answerH }));
        } else if (screen === 'results') {
          const bw = 230;
          const bh = 76;
          const y = H - bh - 38;
          const cx = resultsCenterX();
          buttons = [
            { id: 'again', x: cx - bw - 12, y, w: bw, h: bh, primary: true, text: 'Igraj opet' },
            { id: 'levels', x: cx + 12, y, w: bw, h: bh, primary: false, text: 'Nivoi' },
          ];
        } else {
          buttons = [];
        }
      }

      const resultsCenterX = () => Math.round(W * 0.31);
      const questionCenterY = () => Math.round((96 + answerY - 20) / 2);

      // ------------------------------------------------------ flow --

      function setLabel(text) {
        if (text === lastLabel) return;
        lastLabel = text;
        fit.canvas.setAttribute('aria-label', text);
      }

      function toMenu() {
        clearTimers();
        screen = 'menu';
        screenAt = performance.now();
        q = null;
        ctx.setBusy(false);
        rebuildButtons();
        setLabel(`Računske zvijezde. Ukupno zvijezda: ${total}. Odaberi nivo: ${LEVELS.map((l) => l.name).join(', ')}.`);
        invalidate(600);
      }

      function startRound(lv) {
        clearTimers();
        level = lv;
        questions = makeRound(lv.id);
        qi = 0;
        right = 0;
        streak = 0;
        marks = [];
        screen = 'round';
        screenAt = performance.now();
        ctx.setBusy(true);
        showQuestion();
      }

      function showQuestion() {
        q = questions[qi];
        qAt = performance.now();
        picked = -1;
        rebuildButtons();
        const what = q.kind ? q.text : `${q.a} ${q.op} ${q.b} = ?`;
        setLabel(`Pitanje ${qi + 1} od ${ROUND}. ${what} Ponuđeni odgovori: ${q.choices.join(', ')}.`);
        invalidate(1000);
      }

      function answer(i) {
        if (screen !== 'round' || picked >= 0) return;
        picked = i;
        pickedAt = performance.now();
        wasRight = q.choices[i] === q.answer;
        const b = buttons[i];
        if (wasRight) {
          right++;
          marks.push(1);
          streak = Math.min(streak + 1, 12);
          const step = 3 + Math.min(streak, 9);
          // An abacus bead clacks over and a woodblock answers, a little higher with each right in a row.
          sound.ui.score(Math.min(step, 9));
          sound.fx.sparkle({ vol: 0.04, dur: 0.35, when: 0.05 });
          burst(b.x + b.w / 2, b.y + b.h / 2, 22, 1);
          ring(b.x + b.w / 2, b.y + b.h / 2, b.w * 0.62);
        } else {
          marks.push(0);
          streak = 0;
          // A soft "hmm": two low, rounded notes that sink a little.
          sound.tone({ freq: 233, type: 'triangle', dur: 0.24, vol: 0.11, glide: 220, echo: 0.1 });
          sound.tone({ freq: 208, type: 'triangle', dur: 0.42, vol: 0.1, glide: 196, when: 0.2, echo: 0.1 });
        }
        setLabel(`${wasRight ? 'Tačno!' : 'Ne baš.'} Odgovor je ${q.answer}.`);
        // Counting questions wait a little longer, so the numbers can count out.
        const extra = q.kind ? q.n * 60 : 0;
        const wait = (wasRight ? 1050 : 1900) + extra;
        invalidate(wait);
        later(next, wait);
      }

      function next() {
        if (screen !== 'round') return;
        qi++;
        if (qi < ROUND) {
          showQuestion();
          return;
        }
        // Round over.
        earned = starsFor(right);
        totalBefore = total;
        total += earned;
        store.set('total', total);
        if ((best[level.id] || 0) < earned) {
          best[level.id] = earned;
          store.set('best', best);
        }
        screen = 'results';
        screenAt = performance.now();
        q = null;
        ctx.setBusy(false);
        rebuildButtons();
        setLabel(`Runda je gotova. Tačnih odgovora: ${right} od ${ROUND}. Osvojeno: ${earned} ${stars(earned)}. Ukupno zvijezda: ${total}. Dugmad: Igraj opet, Nivoi.`);
        for (let i = 0; i < earned; i++) {
          later(() => {
            sound.ui.score(4 + i * 2);
            sound.fx.sparkle({ vol: 0.05, dur: 0.45 });
            const s = resultStarPos(i);
            burst(s.x, s.y, 16, 1.1);
            ring(s.x, s.y, s.r * 1.5);
          }, 450 + i * 420);
        }
        later(() => {
          if (earned === 3) sound.ui.win();
          else sound.ui.close(); // the abacus beads slide back
        }, 450 + earned * 420 + 150);
        // New stars fly into the sky picture, one by one.
        const skyAt = 450 + earned * 420 + 300;
        for (let i = 0; i < earned; i++) {
          later(() => {
            sound.fx.sparkle({ vol: 0.08, dur: 0.35 });
            sound.fx.tick({ freq: 5200, vol: 0.1 });
          }, skyAt + i * 350 + 200);
        }
        invalidate(skyAt + earned * 350 + 1200);
      }

      function clearTimers() {
        for (const id of timers) clearTimeout(id);
        timers.clear();
      }

      // ------------------------------------------------- particles --

      function burst(x, y, n, power) {
        for (let k = 0; k < n; k++) {
          if (pn >= MAXP) break;
          const a = Math.random() * Math.PI * 2;
          const sp = (140 + Math.random() * 260) * power;
          px[pn] = x;
          py[pn] = y;
          pvx[pn] = Math.cos(a) * sp;
          pvy[pn] = Math.sin(a) * sp - 60;
          page[pn] = 0;
          plife[pn] = 0.7 + Math.random() * 0.6;
          psize[pn] = 7 + Math.random() * 10;
          pkind[pn] = k % 4 === 3 ? (level.id === 'add10' ? 2 : 3) : k % 3 === 0 ? 1 : 0;
          pn++;
        }
        invalidate(1400);
      }

      function ring(x, y, r) {
        const i = rn < MAXR ? rn++ : 0;
        rx[i] = x;
        ry[i] = y;
        rr[i] = r;
        rat[i] = performance.now();
        invalidate(RING_MS + 50);
      }

      function stepParticles(dt) {
        const drag = Math.exp(-2.6 * dt);
        for (let i = 0; i < pn; i++) {
          page[i] += dt;
          if (page[i] >= plife[i]) {
            pn--;
            px[i] = px[pn];
            py[i] = py[pn];
            pvx[i] = pvx[pn];
            pvy[i] = pvy[pn];
            page[i] = page[pn];
            plife[i] = plife[pn];
            psize[i] = psize[pn];
            pkind[i] = pkind[pn];
            i--;
            continue;
          }
          pvx[i] *= drag;
          pvy[i] = pvy[i] * drag + 160 * dt;
          px[i] += pvx[i] * dt;
          py[i] += pvy[i] * dt;
        }
      }

      function drawParticles(now) {
        for (let i = 0; i < pn; i++) {
          const t = page[i] / plife[i];
          const s = psize[i] * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) * 0.7);
          g.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
          g.drawImage(sparks[pkind[i]], px[i] - s, py[i] - s, s * 2, s * 2);
        }
        g.globalAlpha = 1;
        for (let i = 0; i < rn; i++) {
          const t = (now - rat[i]) / RING_MS;
          if (t < 0 || t >= 1) continue;
          g.strokeStyle = GOLD_LIGHT;
          g.globalAlpha = 1 - t;
          g.lineWidth = 4 * (1 - t) + 1;
          g.beginPath();
          g.arc(rx[i], ry[i], rr[i] * (0.5 + 0.7 * easeOut(t)), 0, Math.PI * 2);
          g.stroke();
        }
        g.globalAlpha = 1;
      }

      // ---------------------------------------------------- frame --

      function invalidate(ms = 0) {
        const now = performance.now();
        if (ms) animUntil = Math.max(animUntil, now + ms);
        if (raf || !W || document.hidden) return;
        lastNow = now;
        raf = requestAnimationFrame(frame);
      }

      function frame(now) {
        raf = 0;
        const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
        lastNow = now;
        stepParticles(dt);
        draw(now);
        if (!document.hidden && (now < animUntil || pn > 0)) raf = requestAnimationFrame(frame);
      }

      // ----------------------------------------------------- draw --

      function text(str, x, y, size, color, weight = 600, align = 'center') {
        g.font = `${weight} ${size}px ${P.font}`;
        g.fillStyle = color;
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.fillText(str, x, y);
      }

      function roundRect(x, y, w, h, r) {
        g.beginPath();
        g.roundRect(x, y, w, h, r);
      }

      function drawStar(img, x, y, r, alpha = 1) {
        const s = (r * SPRITE_HALF) / SPRITE_R;
        if (alpha !== 1) g.globalAlpha = alpha;
        g.drawImage(img, x - s, y - s, s * 2, s * 2);
        if (alpha !== 1) g.globalAlpha = 1;
      }

      function outlineStar(x, y, r, color, width) {
        g.lineJoin = 'round';
        g.strokeStyle = color;
        g.lineWidth = width;
        polygon(g, starPoints(x, y + r * 0.04, r * 0.96, 0.5));
        g.stroke();
      }

      /** A flat button with a hard lip underneath that it sinks into when pressed. */
      function lipButton(x, y, w, h, r, face, lip, isDown) {
        const depth = 7;
        const sink = isDown ? depth - 2 : 0;
        roundRect(x, y + depth, w, h - depth, r);
        g.fillStyle = lip;
        g.fill();
        roundRect(x, y + sink, w, h - depth, r);
        g.fillStyle = face;
        g.fill();
        return sink - depth / 2;
      }

      function draw(now) {
        if (!W) return;
        g.drawImage(backdrop, 0, 0, W, H);
        if (screen === 'menu') drawMenu(now);
        else if (screen === 'round') drawRound(now);
        else drawResults(now);
        drawParticles(now);
      }

      /** One constellation in a box; `lit` points are on, those from `freshFrom` are just arriving. */
      function drawSky(sky, x, y, w, h, lit, now, freshFrom = lit, freshAt = 0, freshGap = 350) {
        const size = Math.min(w, h);
        const ox = x + (w - size) / 2;
        const oy = y + (h - size) / 2;
        const pos = (p) => [ox + p[0] * size, oy + p[1] * size];
        const litAt = (i) => {
          if (i >= lit) return 0;
          if (i < freshFrom) return 1;
          return clamp01((now - freshAt - (i - freshFrom) * freshGap) / 380);
        };
        g.lineCap = 'round';
        g.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        g.lineWidth = 1.5;
        g.setLineDash([3, 7]);
        g.beginPath();
        for (const [a, b] of sky.lines) {
          const [ax, ay] = pos(sky.pts[a]);
          const [bx, by] = pos(sky.pts[b]);
          g.moveTo(ax, ay);
          g.lineTo(bx, by);
        }
        g.stroke();
        g.setLineDash([]);
        g.strokeStyle = GOLD;
        g.lineWidth = Math.max(2, size * 0.008);
        for (const [a, b] of sky.lines) {
          const on = Math.min(litAt(a), litAt(b));
          if (on <= 0) continue;
          const [ax, ay] = pos(sky.pts[a]);
          const [bx, by] = pos(sky.pts[b]);
          g.beginPath();
          g.moveTo(ax, ay);
          g.lineTo(ax + (bx - ax) * on, ay + (by - ay) * on);
          g.stroke();
        }
        const r = Math.max(6, size * 0.04);
        for (let i = 0; i < sky.pts.length; i++) {
          const [sx, sy] = pos(sky.pts[i]);
          const on = litAt(i);
          if (on <= 0) {
            g.fillStyle = 'rgba(255, 255, 255, 0.28)';
            g.beginPath();
            g.arc(sx, sy, Math.max(2.5, r * 0.3), 0, Math.PI * 2);
            g.fill();
            continue;
          }
          drawStar(starImg, sx, sy, r * (on < 1 ? easeBack(on) : 1));
          if (on < 1) {
            g.globalAlpha = 1 - on;
            g.strokeStyle = GOLD_LIGHT;
            g.lineWidth = 2.5;
            g.beginPath();
            g.arc(sx, sy, r * (1 + 2.2 * on), 0, Math.PI * 2);
            g.stroke();
            g.globalAlpha = 1;
          }
        }
      }

      function drawSkyPanel(box, now, freshFrom, freshAt) {
        roundRect(box.x, box.y, box.w, box.h, 28);
        g.fillStyle = SURFACE;
        g.fill();
        const prog = skyProgress(total);
        let sky = SKIES[prog.index];
        let lit = prog.lit;
        // How many of this picture's points were already lit before the new stars.
        let from = lit;
        let complete = false;
        if (freshFrom !== undefined) {
          const before = skyProgress(freshFrom);
          if (before.finished === prog.finished) {
            from = before.lit;
          } else {
            // These stars finished a picture: show that one being completed.
            sky = SKIES[before.index];
            lit = sky.pts.length;
            from = before.lit;
            complete = true;
          }
        }
        const doneAt = freshAt + (lit - from) * 350 + 200;
        if (complete && now >= doneAt) text(sky.done, box.x + box.w / 2, box.y + 38, 26, GOLD, 600);
        else text(sky.name, box.x + box.w / 2, box.y + 38, 26, P.white, 600);
        text(`${lit} od ${sky.pts.length} ${plural(sky.pts.length, 'zvijezde', 'zvijezde', 'zvijezda')}`, box.x + box.w / 2, box.y + 68, 20, P.dim, 400);
        const pad = 30;
        drawSky(sky, box.x + pad, box.y + 88, box.w - pad * 2, box.h - 88 - 84, lit, now, from, freshAt);
        // The total, and the pictures already finished.
        const ty = box.y + box.h - 42;
        g.fillStyle = 'rgba(255, 255, 255, 0.06)';
        roundRect(box.x + 18, ty - 26, 128, 52, 26);
        g.fill();
        drawStar(starImg, box.x + 46, ty, 15);
        text(`${total}`, box.x + 70, ty + 2, 28, P.white, 600, 'left');
        const done = prog.finished;
        if (done > 0) {
          const show = Math.min(done, 4);
          const mini = 36;
          for (let i = 0; i < show; i++) {
            const k = (done - show + i) % SKIES.length;
            const mx = box.x + box.w - 24 - (show - i) * (mini + 10);
            drawMiniSky(SKIES[k], mx, ty - mini / 2, mini);
          }
        }
      }

      function drawMiniSky(sky, x, y, size) {
        g.strokeStyle = GOLD;
        g.lineWidth = 1.5;
        g.beginPath();
        for (const [a, b] of sky.lines) {
          g.moveTo(x + sky.pts[a][0] * size, y + sky.pts[a][1] * size);
          g.lineTo(x + sky.pts[b][0] * size, y + sky.pts[b][1] * size);
        }
        g.stroke();
        g.fillStyle = GOLD_LIGHT;
        for (const p of sky.pts) {
          g.beginPath();
          g.arc(x + p[0] * size, y + p[1] * size, 1.8, 0, Math.PI * 2);
          g.fill();
        }
      }

      function drawMenu(now) {
        text('Računske zvijezde', 40 + (menuBtns[1].x + menuBtns[1].w - 40) / 2, 46, 36, P.white, 600);
        for (let i = 0; i < menuBtns.length; i++) {
          const b = menuBtns[i];
          const lv = b.level;
          const appear = easeOut(clamp01((now - screenAt - i * 60) / 380));
          g.save();
          g.globalAlpha = appear;
          g.translate(0, (1 - appear) * 16);
          const off = lipButton(b.x, b.y, b.w, b.h, 28, lv.fill, lv.lip, pressed === b.id);
          const cx = b.x + b.w / 2;
          const top = b.y + off + 4;
          if (lv.id === 'count') {
            for (let k = 0; k < 3; k++) drawStar(starNavy, cx + (k - 1) * 50, top + b.h * 0.36, 20);
          } else {
            text(lv.glyph, cx, top + b.h * 0.36, 80, NAVY, 600);
          }
          text(lv.name, cx, top + b.h * 0.66, 30, NAVY, 600);
          const got = best[lv.id] || 0;
          for (let k = 0; k < 3; k++) {
            const sx = cx + (k - 1) * 30;
            const sy = top + b.h * 0.84;
            if (k < got) drawStar(starNavy, sx, sy, 11);
            else outlineStar(sx, sy, 10, 'rgba(11, 20, 48, 0.35)', 2.5);
          }
          g.restore();
        }
        g.globalAlpha = easeOut(clamp01((now - screenAt) / 400));
        drawSkyPanel(skyBox, now);
        g.globalAlpha = 1;
      }

      function drawProgress() {
        const gap = 30;
        const x0 = W / 2 - ((ROUND - 1) * gap) / 2;
        const y = 40;
        for (let i = 0; i < ROUND; i++) {
          const x = x0 + i * gap;
          if (i < marks.length) {
            if (marks[i]) {
              drawStar(starImg, x, y, 11);
            } else {
              g.fillStyle = '#5b6ea8';
              g.beginPath();
              g.arc(x, y, 6, 0, Math.PI * 2);
              g.fill();
            }
          } else if (i === qi) {
            g.strokeStyle = level.fill;
            g.lineWidth = 3;
            g.beginPath();
            g.arc(x, y, 8.5, 0, Math.PI * 2);
            g.stroke();
          } else {
            g.fillStyle = 'rgba(255, 255, 255, 0.22)';
            g.beginPath();
            g.arc(x, y, 5, 0, Math.PI * 2);
            g.fill();
          }
        }
      }

      function drawRound(now) {
        drawProgress();
        if (!q) return;
        const e = easeOut(clamp01((now - qAt) / 420));
        const cy = questionCenterY();
        const reveal = picked >= 0 ? clamp01((now - pickedAt) / 260) : 0;
        g.save();
        g.globalAlpha = e;
        if (q.kind) drawCount(now, cy);
        else drawSum(cy, e, reveal);
        g.restore();
        for (let i = 0; i < buttons.length; i++) drawAnswer(buttons[i], i, now);
      }

      function drawSum(cy, e, reveal) {
        const size = 116;
        g.font = `600 ${size}px ${P.font}`;
        const left = `${q.a} ${q.op} ${q.b} =`;
        const lw = g.measureText(left).width;
        const boxW = Math.max(150, String(q.answer).length * 74 + 60);
        const gap = 32;
        const x0 = W / 2 - (lw + gap + boxW) / 2;
        const y = cy + (1 - e) * 16;
        text(left, x0, y, size, P.white, 600, 'left');
        const bx = x0 + lw + gap;
        const bh = 144;
        const mid = bx + boxW / 2;
        if (reveal > 0) {
          const s = 0.85 + 0.15 * easeBack(reveal);
          g.save();
          g.translate(mid, y);
          g.scale(s, s);
          roundRect(-boxW / 2, -bh / 2, boxW, bh, 28);
          g.fillStyle = wasRight ? GOLD : '#7dd3fc';
          g.fill();
          text(String(q.answer), 0, 4, size, NAVY, 600);
          g.restore();
        } else {
          roundRect(bx, y - bh / 2, boxW, bh, 28);
          g.strokeStyle = level.fill;
          g.lineWidth = 4;
          g.setLineDash([16, 12]);
          g.stroke();
          g.setLineDash([]);
          text('?', mid, y + 4, size * 0.9, level.fill, 600);
        }
      }

      function drawCount(now, cy) {
        const n = q.n;
        const rows = n > 5 ? 2 : 1;
        const size = 76;
        const gap = 26;
        const rowGap = 22;
        const rowW = 5 * size + 4 * gap;
        const top = cy - (rows * size + (rows - 1) * rowGap) / 2 + 24;
        text(q.text, W / 2, 104, 32, P.white, 600);
        for (let i = 0; i < n; i++) {
          const r = Math.floor(i / 5);
          const inRow = rows === 1 ? n : 5;
          const c = i % 5;
          const rowX = W / 2 - rowW / 2 + ((5 - inRow) * (size + gap)) / 2;
          const x = rowX + c * (size + gap) + size / 2;
          const y = top + r * (size + rowGap) + size / 2;
          const appear = easeBack(clamp01((now - qAt - i * 55) / 320));
          if (appear <= 0) continue;
          const s = (size / 2) * appear;
          if (q.kind === 'star') drawStar(starImg, x, y, s);
          else drawStar(appleImg, x, y, s * 1.02);
          // After an answer, count them out: a number appears on each.
          if (picked >= 0) {
            const k = clamp01((now - pickedAt - 150 - i * 110) / 220);
            if (k > 0) {
              g.save();
              g.globalAlpha = k;
              g.translate(x, y + (q.kind === 'star' ? 6 : 8));
              const z = 0.6 + 0.4 * easeBack(k);
              g.scale(z, z);
              text(String(i + 1), 0, 0, 30, q.kind === 'star' ? NAVY : '#ffffff', 600);
              g.restore();
            }
          }
        }
      }

      function drawAnswer(b, i, now) {
        const appear = easeOut(clamp01((now - qAt - 80 - i * 50) / 380));
        if (appear <= 0) return;
        const isPicked = picked === i;
        const isAnswer = b.value === q.answer;
        const done = picked >= 0;
        const since = done ? (now - pickedAt) / 1000 : 0;
        let dx = 0;
        let alpha = appear;
        let face = BUTTON;
        let lip = BUTTON_LIP;
        let ink = NAVY;
        if (done && isAnswer) {
          face = GOLD;
          lip = GOLD_DARK;
        } else if (done && isPicked) {
          dx = Math.sin(since * 34) * 10 * Math.max(0, 1 - since * 2.4);
          face = '#3b4670';
          lip = '#262f52';
          ink = 'rgba(255, 255, 255, 0.6)';
        } else if (done) {
          alpha *= 0.35;
        }
        // Not picked but right: it swells gently a few times to show itself.
        const pulse = done && isAnswer && !wasRight ? 1 + 0.045 * Math.sin(since * 7) * Math.min(1, since * 3) : 1;
        const pop = done && isAnswer && wasRight ? 1 + 0.06 * Math.sin(Math.min(1, since * 3) * Math.PI) : 1;
        const s = pulse * pop;
        g.save();
        g.globalAlpha = alpha;
        g.translate(b.x + b.w / 2 + dx, b.y + b.h / 2 + (1 - appear) * 30);
        g.scale(s, s);
        const off = lipButton(-b.w / 2, -b.h / 2, b.w, b.h, 28, face, lip, pressed === b.id);
        if (done && isAnswer && !wasRight) {
          g.strokeStyle = '#ffffff';
          g.lineWidth = 4;
          roundRect(-b.w / 2 - 7, -b.h / 2 - 7, b.w + 14, b.h + 14 - 7, 34);
          g.stroke();
        }
        text(String(b.value), 0, off + 4, 64, ink, 600);
        g.restore();
      }

      function resultStarPos(i) {
        const cx = resultsCenterX();
        const y = 270;
        return { x: cx + (i - 1) * 150, y: i === 1 ? y - 26 : y, r: i === 1 ? 64 : 54 };
      }

      function drawResults(now) {
        const since = now - screenAt;
        const cx = resultsCenterX();
        const titles = ['Dobar pokušaj!', 'Bravo!', 'Sjajno!'];
        g.globalAlpha = easeOut(clamp01(since / 500));
        text(titles[earned - 1], cx, 110, 48, P.white, 600);
        text(`Tačnih odgovora: ${right} od ${ROUND}`, cx, 162, 26, P.dim, 400);
        g.globalAlpha = 1;
        for (let i = 0; i < 3; i++) {
          const p = resultStarPos(i);
          const k = i < earned ? clamp01((since - 450 - i * 420) / 420) : 0;
          if (k < 1) {
            g.fillStyle = 'rgba(255, 255, 255, 0.06)';
            polygon(g, starPoints(p.x, p.y + p.r * 0.04, p.r * 0.96, 0.5));
            g.fill();
            outlineStar(p.x, p.y, p.r, 'rgba(255, 255, 255, 0.25)', 4);
          }
          if (k > 0) drawStar(starImg, p.x, p.y, p.r * easeBack(k));
        }
        const cap = clamp01((since - 450 - earned * 420) / 500);
        if (cap > 0) {
          const before = skyProgress(totalBefore);
          g.globalAlpha = cap;
          text(`+${earned} ${stars(earned)} za ${SKIES[before.index].acc}`, cx, 396, 26, GOLD_LIGHT, 600);
          g.globalAlpha = 1;
        }
        drawSkyPanel(skyBox, now, totalBefore, screenAt + 450 + earned * 420 + 300);
        for (const b of buttons) drawPill(b, now);
      }

      function drawPill(b, now) {
        const appear = easeOut(clamp01((now - screenAt - 700) / 400));
        if (appear <= 0) return;
        g.save();
        g.globalAlpha = appear;
        g.translate(0, (1 - appear) * 20);
        if (b.primary) {
          const off = lipButton(b.x, b.y, b.w, b.h, b.h / 2, GOLD, GOLD_DARK, pressed === b.id);
          text(b.text, b.x + b.w / 2, b.y + b.h / 2 + off + 2, 28, NAVY, 600);
        } else {
          const down = pressed === b.id;
          roundRect(b.x + 1, b.y + 1 + (down ? 3 : 0), b.w - 2, b.h - 9, (b.h - 8) / 2);
          g.fillStyle = down ? 'rgba(255, 255, 255, 0.1)' : 'rgba(255, 255, 255, 0)';
          g.fill();
          g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          g.lineWidth = 2.5;
          g.stroke();
          text(b.text, b.x + b.w / 2, b.y + b.h / 2 - 3 + (down ? 3 : 0), 28, P.white, 600);
        }
        g.restore();
      }

      // ------------------------------------------------------ input --

      function local(e) {
        const r = fit.canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      }

      function hit(x, y) {
        for (const b of buttons) {
          if (x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 6 && y <= b.y + b.h + 6) return b;
        }
        return null;
      }

      function canPress(b) {
        if (!b) return false;
        if (screen === 'round') return picked < 0 && performance.now() - qAt > 250;
        if (screen === 'results') return performance.now() - screenAt > 800;
        return true;
      }

      function onDown(e) {
        const [x, y] = local(e);
        const b = hit(x, y);
        if (!canPress(b)) return;
        try {
          fit.canvas.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        pointers.set(e.pointerId, b.id);
        pressed = b.id;
        invalidate(120);
      }

      function onMove(e) {
        const id = pointers.get(e.pointerId);
        if (!id) return;
        const [x, y] = local(e);
        const b = hit(x, y);
        const want = b && b.id === id ? id : null;
        if (want !== pressed) {
          pressed = want;
          invalidate(120);
        }
      }

      function onUp(e) {
        const id = pointers.get(e.pointerId);
        if (!id) return;
        pointers.delete(e.pointerId);
        const [x, y] = local(e);
        const b = hit(x, y);
        pressed = null;
        invalidate(120);
        if (!b || b.id !== id || !canPress(b)) return;
        activate(b);
      }

      function onCancel(e) {
        if (!pointers.has(e.pointerId)) return;
        pointers.delete(e.pointerId);
        pressed = null;
        invalidate(120);
      }

      function activate(b) {
        if (b.id.startsWith('level:')) {
          sound.ui.tap();
          startRound(b.level);
        } else if (b.id.startsWith('answer:')) {
          answer(b.index);
        } else if (b.id === 'again') {
          sound.ui.tap();
          startRound(level);
        } else if (b.id === 'levels') {
          sound.ui.back();
          toMenu();
        }
      }

      function onKey(e) {
        if (screen === 'round' && picked < 0) {
          const n = Number(e.key);
          if (n >= 1 && n <= buttons.length) {
            e.preventDefault();
            answer(n - 1);
          }
        } else if (screen === 'results' && e.key === 'Enter') {
          e.preventDefault();
          startRound(level);
        }
      }

      function onVisibility() {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
        } else {
          invalidate(300);
        }
      }

      function preventMenu(e) {
        e.preventDefault();
      }

      // ----------------------------------------------------- mount --

      const fit = kit.fitCanvas(el, (w, h) => layout(w, h));
      g = fit.ctx;
      fit.canvas.setAttribute('role', 'application');
      fit.canvas.addEventListener('pointerdown', onDown);
      fit.canvas.addEventListener('pointermove', onMove);
      fit.canvas.addEventListener('pointerup', onUp);
      fit.canvas.addEventListener('pointercancel', onCancel);
      fit.canvas.addEventListener('contextmenu', preventMenu);
      window.addEventListener('keydown', onKey);
      document.addEventListener('visibilitychange', onVisibility);
      // The launcher's back button leaves a round for the levels first.
      if (ctx.onBack) {
        ctx.onBack(() => {
          if (screen === 'menu') return false;
          sound.ui.back();
          toMenu();
          return true;
        });
      }
      toMenu();

      return () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        clearTimers();
        fit.canvas.removeEventListener('pointerdown', onDown);
        fit.canvas.removeEventListener('pointermove', onMove);
        fit.canvas.removeEventListener('pointerup', onUp);
        fit.canvas.removeEventListener('pointercancel', onCancel);
        fit.canvas.removeEventListener('contextmenu', preventMenu);
        window.removeEventListener('keydown', onKey);
        document.removeEventListener('visibilitychange', onVisibility);
        pointers.clear();
        if (ctx.onBack) ctx.onBack(null);
        fit.dispose();
        ctx.setBusy(false);
        W = 0;
      };
    },
  });
})();

/*
 * Air Hockey, for the living-room catalog (Raspberry Pi touchscreen,
 * 1024x600).
 *
 * Two players stand side by side at the TV, red on the left and blue on the
 * right, and each drags their own mallet with a finger: both at once, it is
 * a multi-touch screen. Or play the computer (easy, normal or hard) on the
 * blue side. First to seven goals wins; after a goal the puck waits on the
 * side of whoever let it in.
 *
 * Physics runs at a fixed 240 Hz: the mallet carries its velocity into the
 * puck, the rails bounce it, the air lets it glide with only a little
 * friction, and its speed is capped. Each frame the mallet slides evenly
 * from where it was to where the finger is, so a hit is as hard as the swing
 * that made it. The table is painted once; the loop runs only during a match.
 */
(() => {
  'use strict';

  const DW = 1024;
  const DH = 600;
  // The table, in design pixels.
  const T = { x: 12, y: 76, w: 1000, h: 516, rail: 16, r: 46 };
  const FL = T.x + T.rail;
  const FR = T.x + T.w - T.rail;
  const FT = T.y + T.rail;
  const FB = T.y + T.h - T.rail;
  const MX = (FL + FR) / 2;
  const MY = (FT + FB) / 2;
  const CORNER = 62; // the playing field's rounded corners
  const GOAL = 176; // the goal mouth
  const PUCK_R = 23;
  const MALLET_R = 38;
  const STEP = 1 / 240;
  const PUCK_MAX = 950; // px/s, slow enough for kids to follow
  const MALLET_MAX = 1800; // how fast a mallet can chase a finger
  const WALL_E = 0.8;
  const HIT_E = 0.72;
  const TO_WIN = 7;

  const TEAMS = [
    { name: 'Crveni', main: '#e63946', dark: '#a91d2b', light: '#ff7a83', tint: '#fbe2e4', ink: '#ffffff' },
    { name: 'Plavi', main: '#2563eb', dark: '#1640a8', light: '#6f9bff', tint: '#dfe8fd', ink: '#ffffff' },
  ];
  const C = {
    bg: '#0a1128',
    ink: '#14203f',
    surface: '#eef2f8',
    hole: '#d3dae6',
    line: '#14203f',
    gold: '#f2b33d',
    panel: '#121c42',
    panel2: '#1b2756',
    white: '#f4f6fb',
    dim: 'rgba(244, 246, 251, 0.62)',
    puck: '#171d33',
    puckRing: '#3d4870',
    shadow: 'rgba(14, 22, 48, 0.22)',
    goal: '#05070f',
  };
  const LEVELS = {
    easy: { maxV: 460, react: 0.24, predict: false, err: 70, home: 120, push: 0.55 },
    normal: { maxV: 760, react: 0.12, predict: true, err: 34, home: 100, push: 0.8 },
    hard: { maxV: 1150, react: 0.05, predict: true, err: 12, home: 86, push: 1 },
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const clamp01 = (v) => clamp(v, 0, 1);
  /** Bosnian counting: 1 gol, 2-4 gola, 5+ golova (11-14 count as 5+). */
  const plural = (n, one, few, many) => {
    const t = n % 10;
    const h = n % 100;
    return t === 1 && h !== 11 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
  };
  const LEVEL_NAMES = { easy: 'Lagano', normal: 'Srednje', hard: 'Teško' };
  const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);

  /** Keeps a circle of radius r inside the field's rounded corners. Returns the normal it was pushed along, or null. */
  function cornerPush(o, r) {
    const cx = o.x < FL + CORNER ? FL + CORNER : o.x > FR - CORNER ? FR - CORNER : null;
    const cy = o.y < FT + CORNER ? FT + CORNER : o.y > FB - CORNER ? FB - CORNER : null;
    if (cx === null || cy === null) return null;
    const dx = o.x - cx;
    const dy = o.y - cy;
    const d = Math.hypot(dx, dy);
    const lim = CORNER - r;
    if (d <= lim || d === 0) return null;
    const nx = dx / d;
    const ny = dy / d;
    o.x = cx + nx * lim;
    o.y = cy + ny * lim;
    return [nx, ny];
  }

  let debugApi = null;

  NNApps.register({
    id: 'hockey',
    debug: () => debugApi,
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const FONT = ctx.palette.font;

      // ---------------------------------------------------- state --

      let phase = 'menu'; // menu | play | goal | over
      let mode = store.get('mode', 'two'); // two | cpu
      let level = store.get('level', 'normal');
      if (!LEVELS[level]) level = 'normal';
      let paused = false;
      const score = [0, 0];
      let scorer = -1;
      let phaseT = 0;
      const puck = { x: MX, y: MY, vx: 0, vy: 0, live: true };
      const mallets = [0, 1].map((i) => ({
        x: i === 0 ? FL + 110 : FR - 110,
        y: MY,
        vx: 0,
        vy: 0,
        tx: i === 0 ? FL + 110 : FR - 110,
        ty: MY,
        fromX: 0,
        fromY: 0,
        pointer: null,
      }));
      const ai = { think: 0, tx: FR - 100, ty: MY, slowFor: 0, err: 0 };
      let acc = 0;
      let wallSoundAt = 0;
      let hitSoundAt = 0;
      let pressed = null;
      let hits = [];
      let horn = null;
      const pointers = new Map();
      let lastHit = { x: 0, y: 0, t: -1 };

      // ---------------------------------------------------- canvas --

      let W = 0;
      let scale = 1;
      let ox = 0;
      let oy = 0;
      let dpr = 1;
      let raf = 0;
      let lastNow = 0;
      let frames = 0;
      let tableLayer = null;
      const fit = kit.fitCanvas(el, (w, h) => {
        W = w;
        scale = Math.min(w / DW, h / DH);
        ox = (w - DW * scale) / 2;
        oy = (h - DH * scale) / 2;
        dpr = fit.canvas.width / w;
        tableLayer = paintTable();
        boardCache = null;
        invalidate();
      });
      const canvas = fit.canvas;
      canvas.style.touchAction = 'none';
      const g = fit.ctx;

      // ------------------------------------------------------ text --

      const fonts = new Map();
      function font(weight, size) {
        const key = weight * 1000 + size;
        let f = fonts.get(key);
        if (!f) {
          f = `${weight} ${size}px ${FONT}`;
          fonts.set(key, f);
        }
        return f;
      }

      function text(q, str, x, y, size, color, weight = 600, align = 'center') {
        q.font = font(weight, size);
        q.textAlign = align;
        q.textBaseline = 'middle';
        q.fillStyle = color;
        q.fillText(str, x, y);
      }

      function rrect(q, x, y, w, h, r) {
        q.beginPath();
        q.roundRect(x, y, w, h, r);
      }

      // ----------------------------------------------------- table --

      /** The whole table, painted once at the screen's pixel density. */
      function paintTable() {
        const px = dpr * scale;
        const c = document.createElement('canvas');
        c.width = Math.ceil(DW * px);
        c.height = Math.ceil(DH * px);
        const q = c.getContext('2d');
        q.setTransform(px, 0, 0, px, 0, 0);
        q.fillStyle = C.bg;
        q.fillRect(0, 0, DW, DH);
        // Rails: red half, blue half, a navy rim.
        q.save();
        rrect(q, T.x, T.y, T.w, T.h, T.r);
        q.clip();
        q.fillStyle = TEAMS[0].main;
        q.fillRect(T.x, T.y, T.w / 2, T.h);
        q.fillStyle = TEAMS[1].main;
        q.fillRect(T.x + T.w / 2, T.y, T.w / 2, T.h);
        q.fillStyle = TEAMS[0].dark;
        q.fillRect(T.x, T.y + T.h - 6, T.w / 2, 6);
        q.fillStyle = TEAMS[1].dark;
        q.fillRect(T.x + T.w / 2, T.y + T.h - 6, T.w / 2, 6);
        q.restore();
        // The surface.
        q.fillStyle = C.surface;
        rrect(q, FL, FT, FR - FL, FB - FT, CORNER);
        q.fill();
        q.save();
        rrect(q, FL, FT, FR - FL, FB - FT, CORNER);
        q.clip();
        // Air holes.
        q.fillStyle = C.hole;
        for (let y = FT + 14; y < FB; y += 24) {
          for (let x = FL + 14 + (((y - FT - 14) / 24) % 2) * 12; x < FR; x += 24) {
            q.beginPath();
            q.arc(x, y, 1.4, 0, Math.PI * 2);
            q.fill();
          }
        }
        // Goal creases.
        TEAMS.forEach((t, i) => {
          const gx = i === 0 ? FL : FR;
          q.fillStyle = t.tint;
          q.beginPath();
          q.arc(gx, MY, 112, i === 0 ? -Math.PI / 2 : Math.PI / 2, i === 0 ? Math.PI / 2 : Math.PI * 1.5);
          q.fill();
          q.strokeStyle = t.main;
          q.lineWidth = 5;
          q.beginPath();
          q.arc(gx, MY, 112, i === 0 ? -Math.PI / 2 : Math.PI / 2, i === 0 ? Math.PI / 2 : Math.PI * 1.5);
          q.stroke();
          // zone line
          const zx = i === 0 ? FL + (FR - FL) * 0.27 : FR - (FR - FL) * 0.27;
          q.fillStyle = t.main;
          q.fillRect(zx - 3, FT, 6, FB - FT);
        });
        // Centre line and circle.
        q.fillStyle = C.line;
        q.fillRect(MX - 3, FT, 6, FB - FT);
        q.strokeStyle = C.line;
        q.lineWidth = 5;
        q.beginPath();
        q.arc(MX, MY, 78, 0, Math.PI * 2);
        q.stroke();
        q.fillStyle = C.surface;
        q.beginPath();
        q.arc(MX, MY, 14, 0, Math.PI * 2);
        q.fill();
        q.fillStyle = C.line;
        q.beginPath();
        q.arc(MX, MY, 8, 0, Math.PI * 2);
        q.fill();
        q.restore();
        // A crisp inner edge where rail meets surface.
        q.strokeStyle = 'rgba(20, 32, 63, 0.35)';
        q.lineWidth = 2;
        rrect(q, FL, FT, FR - FL, FB - FT, CORNER);
        q.stroke();
        // Goals: slots through the end rails.
        TEAMS.forEach((t, i) => {
          const gx = i === 0 ? T.x - 2 : FR;
          q.fillStyle = C.goal;
          q.fillRect(gx, MY - GOAL / 2, T.rail + 2, GOAL);
          q.fillStyle = C.white;
          const px2 = i === 0 ? FL - 6 : FR;
          q.fillRect(px2, MY - GOAL / 2 - 4, 6, 8);
          q.fillRect(px2, MY + GOAL / 2 - 4, 6, 8);
        });
        return c;
      }

      let boardCache = null;
      /** The score at the top, repainted only when it changes. */
      function scoreboard() {
        const names = mode === 'cpu' ? ['Ti', 'Računar'] : ['Crveni', 'Plavi'];
        const key = `${score[0]}|${score[1]}|${names.join()}|${dpr * scale}`;
        if (boardCache && boardCache.key === key) return boardCache.c;
        const px = dpr * scale;
        const c = (boardCache && boardCache.c) || document.createElement('canvas');
        c.width = Math.ceil(440 * px);
        c.height = Math.ceil(58 * px);
        const q = c.getContext('2d');
        q.setTransform(px, 0, 0, px, 0, 0);
        q.clearRect(0, 0, 440, 58);
        TEAMS.forEach((t, i) => {
          const x = i === 0 ? 0 : 226;
          q.fillStyle = t.main;
          rrect(q, x, 0, 214, 58, i === 0 ? [14, 4, 4, 14] : [4, 14, 14, 4]);
          q.fill();
          q.fillStyle = t.dark;
          rrect(q, i === 0 ? x + 140 : x, 0, 74, 58, i === 0 ? [4, 4, 4, 4] : [4, 4, 4, 4]);
          q.fill();
          text(q, names[i], i === 0 ? x + 18 : x + 196, 30, names[i].length > 6 ? 19 : 22, t.ink, 600, i === 0 ? 'left' : 'right');
          text(q, String(score[i]), i === 0 ? x + 177 : x + 37, 31, 36, t.ink, 600);
        });
        q.fillStyle = C.panel;
        q.beginPath();
        q.arc(220, 29, 16, 0, Math.PI * 2);
        q.fill();
        text(q, String(TO_WIN), 220, 30, 15, C.dim, 600);
        boardCache = { key, c };
        return c;
      }

      // ----------------------------------------------------- sound --

      function hitSound(speed) {
        const now = performance.now();
        if (now - hitSoundAt < 45) return;
        hitSoundAt = now;
        const v = clamp01(speed / 1500);
        const pan = clamp((puck.x - MX) / (MX - FL), -1, 1) * 0.7;
        sound.tone({ freq: 1200 + v * 900, type: 'triangle', dur: 0.05, vol: 0.06 + v * 0.22, echo: 0, pan });
        sound.tone({ freq: 320, type: 'sine', dur: 0.07, vol: 0.05 + v * 0.14, echo: 0, glide: 240, pan });
        sound.noise({ dur: 0.03, vol: 0.04 + v * 0.16, type: 'highpass', freq: 2600, q: 0.8, pan });
      }

      function wallSound(speed) {
        const now = performance.now();
        if (now - wallSoundAt < 40 || speed < 90) return;
        wallSoundAt = now;
        const v = clamp01(speed / 1500);
        const pan = clamp((puck.x - MX) / (MX - FL), -1, 1) * 0.7;
        sound.tone({ freq: 2300, type: 'triangle', dur: 0.025, vol: 0.03 + v * 0.08, echo: 0, pan });
        sound.noise({ dur: 0.018, vol: 0.02 + v * 0.06, type: 'highpass', freq: 4200, q: 0.7, pan });
      }

      /** The goal horn: three sawtooth voices through a low-pass, swelling then dying away. */
      function hornSound() {
        stopHorn();
        if (sound.muted()) return;
        const ac = sound.context();
        if (!ac) return;
        const t = ac.currentTime + 0.01;
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(700, t);
        lp.frequency.linearRampToValueAtTime(1600, t + 0.12);
        lp.Q.value = 1.2;
        const gain = ac.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.16, t + 0.06);
        gain.gain.setValueAtTime(0.16, t + 0.62);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
        lp.connect(gain);
        gain.connect(sound.output());
        const oscs = [174.6, 220, 261.6].map((f, i) => {
          const o = ac.createOscillator();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(f * 0.94, t);
          o.frequency.exponentialRampToValueAtTime(f, t + 0.1);
          o.detune.value = (i - 1) * 6;
          o.connect(lp);
          o.start(t);
          o.stop(t + 1.0);
          return o;
        });
        oscs[0].onended = () => {
          gain.disconnect();
          if (horn && horn.gain === gain) horn = null;
        };
        horn = { oscs, gain, ac };
      }

      function stopHorn() {
        if (!horn) return;
        const { oscs, gain, ac } = horn;
        horn = null;
        gain.gain.cancelScheduledValues(ac.currentTime);
        gain.gain.setTargetAtTime(0.0001, ac.currentTime, 0.02);
        for (const o of oscs) {
          try {
            o.stop(ac.currentTime + 0.1);
          } catch {
            /* already stopped */
          }
        }
      }

      // ------------------------------------------------------ game --

      function home(i) {
        const m = mallets[i];
        m.x = m.tx = i === 0 ? FL + 110 : FR - 110;
        m.y = m.ty = MY;
        m.vx = 0;
        m.vy = 0;
      }

      function servePuck(side) {
        puck.x = side === 0 ? FL + (MX - FL) * 0.5 : MX + (FR - MX) * 0.5;
        puck.y = MY;
        puck.vx = 0;
        puck.vy = 0;
        puck.live = true;
      }

      function startMatch(m, lv) {
        mode = m;
        if (lv) level = lv;
        store.set('mode', mode);
        store.set('level', level);
        score[0] = 0;
        score[1] = 0;
        boardCache = null;
        home(0);
        home(1);
        for (const mm of mallets) mm.pointer = null;
        pointers.clear();
        servePuck(mode === 'cpu' ? 0 : Math.random() < 0.5 ? 0 : 1);
        ai.think = 0;
        ai.slowFor = 0;
        paused = false;
        acc = 0;
        setPhase('play');
        ctx.setBusy(true);
        sound.ui.open();
      }

      function setPhase(p) {
        phase = p;
        phaseT = 0;
        invalidate();
      }

      function goal(side) {
        // side: the goal the puck went into (0 = red's, on the left)
        scorer = side === 0 ? 1 : 0;
        score[scorer]++;
        puck.live = false;
        puck.vx = 0;
        puck.vy = 0;
        hornSound();
        setPhase('goal');
      }

      function toMenu() {
        stopHorn();
        paused = false;
        home(0);
        home(1);
        puck.x = MX;
        puck.y = MY;
        puck.vx = 0;
        puck.vy = 0;
        puck.live = true;
        for (const m of mallets) m.pointer = null;
        pointers.clear();
        setPhase('menu');
        ctx.setBusy(false);
      }

      // --------------------------------------------------- physics --

      function clampMallet(m, i) {
        const minX = i === 0 ? FL + MALLET_R : MX + MALLET_R;
        const maxX = i === 0 ? MX - MALLET_R : FR - MALLET_R;
        m.x = clamp(m.x, minX, maxX);
        m.y = clamp(m.y, FT + MALLET_R, FB - MALLET_R);
        cornerPush(m, MALLET_R);
      }

      function aiTarget(dt) {
        const L = LEVELS[level];
        const m = mallets[1];
        ai.think -= dt;
        const slow = Math.hypot(puck.vx, puck.vy) < 120;
        if (puck.x > MX && slow) ai.slowFor += dt;
        else ai.slowFor = 0;
        if (ai.think > 0) return;
        ai.think = L.react;
        ai.err = (Math.random() * 2 - 1) * L.err;
        const homeX = FR - L.home;
        const onMySide = puck.x > MX - PUCK_R;
        if (onMySide && puck.vx < 380) {
          // Attack: get behind the puck on the line to the red goal, then drive through.
          const aimX = FL;
          const aimY = MY + ai.err * 1.2;
          let dx = aimX - puck.x;
          let dy = aimY - puck.y;
          const dl = Math.hypot(dx, dy) || 1;
          dx /= dl;
          dy /= dl;
          const relX = m.x - puck.x;
          const relY = m.y - puck.y;
          const along = relX * dx + relY * dy; // < 0: the mallet is behind the puck
          const across = Math.abs(relX * -dy + relY * dx);
          const reach = MALLET_R + PUCK_R;
          if (along < -reach * 0.4 && across < reach * 0.7) {
            ai.tx = puck.x + dx * 70 * L.push;
            ai.ty = puck.y + dy * 70 * L.push;
          } else if (along > -reach * 0.2) {
            // In front of the puck: go round it, not through it.
            const side = relY >= 0 ? 1 : -1;
            ai.tx = puck.x - dx * (reach + 14) + (-dy) * side * (reach + 6);
            ai.ty = puck.y - dy * (reach + 14) + dx * side * (reach + 6);
          } else {
            ai.tx = puck.x - dx * (reach + 8);
            ai.ty = puck.y - dy * (reach + 8);
          }
          if (ai.slowFor > 2.5) {
            ai.tx = puck.x;
            ai.ty = puck.y;
          }
        } else {
          // Defend: stand between the puck and the blue goal.
          let py = puck.y;
          if (L.predict && puck.vx > 40) {
            const t = (homeX - puck.x) / puck.vx;
            const lo = FT + PUCK_R;
            const span = FB - PUCK_R - lo;
            let y = puck.y + puck.vy * t - lo;
            y = ((y % (2 * span)) + 2 * span) % (2 * span);
            py = lo + (y > span ? 2 * span - y : y);
          }
          ai.tx = homeX;
          ai.ty = clamp(MY + (py - MY) * 0.75 + ai.err * 0.5, MY - GOAL / 2 - 20, MY + GOAL / 2 + 20);
        }
      }

      function step(nSteps, i) {
        // Mallets: humans slide evenly towards the finger this frame; the
        // computer chases its target at its own speed.
        for (let k = 0; k < 2; k++) {
          const m = mallets[k];
          const px0 = m.x;
          const py0 = m.y;
          if (k === 1 && mode === 'cpu') {
            const L = LEVELS[level];
            const dx = ai.tx - m.x;
            const dy = ai.ty - m.y;
            const d = Math.hypot(dx, dy);
            const maxStep = L.maxV * STEP;
            if (d > maxStep) {
              m.x += (dx / d) * maxStep;
              m.y += (dy / d) * maxStep;
            } else {
              m.x = ai.tx;
              m.y = ai.ty;
            }
          } else {
            const u = (i + 1) / nSteps;
            let nx = m.fromX + (m.tx - m.fromX) * u;
            let ny = m.fromY + (m.ty - m.fromY) * u;
            const dx = nx - m.x;
            const dy = ny - m.y;
            const d = Math.hypot(dx, dy);
            const maxStep = MALLET_MAX * STEP;
            if (d > maxStep) {
              nx = m.x + (dx / d) * maxStep;
              ny = m.y + (dy / d) * maxStep;
            }
            m.x = nx;
            m.y = ny;
          }
          clampMallet(m, k);
          m.vx = (m.x - px0) / STEP;
          m.vy = (m.y - py0) / STEP;
        }
        if (!puck.live) return;
        // Puck: glide with a little friction.
        const f = Math.exp(-0.6 * STEP);
        puck.vx *= f;
        puck.vy *= f;
        let sp = Math.hypot(puck.vx, puck.vy);
        if (sp < 3) {
          puck.vx = 0;
          puck.vy = 0;
        }
        puck.x += puck.vx * STEP;
        puck.y += puck.vy * STEP;
        // Mallet hits: the mallet is far heavier, its velocity carries over.
        for (let k = 0; k < 2; k++) {
          const m = mallets[k];
          const dx = puck.x - m.x;
          const dy = puck.y - m.y;
          const rr = MALLET_R + PUCK_R;
          const d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2) || 1;
          const nx = dx / d;
          const ny = dy / d;
          puck.x = m.x + nx * rr;
          puck.y = m.y + ny * rr;
          const rvx = puck.vx - m.vx;
          const rvy = puck.vy - m.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            puck.vx -= (1 + HIT_E) * vn * nx;
            puck.vy -= (1 + HIT_E) * vn * ny;
            hitSound(-vn);
            lastHit = { x: m.x + nx * MALLET_R, y: m.y + ny * MALLET_R, t: performance.now(), k };
          }
        }
        sp = Math.hypot(puck.vx, puck.vy);
        if (sp > PUCK_MAX) {
          puck.vx *= PUCK_MAX / sp;
          puck.vy *= PUCK_MAX / sp;
        }
        // Rails, posts, goals.
        const inMouth = Math.abs(puck.y - MY) < GOAL / 2;
        if (puck.y < FT + PUCK_R) {
          puck.y = FT + PUCK_R;
          if (puck.vy < 0) {
            wallSound(-puck.vy);
            puck.vy = -puck.vy * WALL_E;
          }
        } else if (puck.y > FB - PUCK_R) {
          puck.y = FB - PUCK_R;
          if (puck.vy > 0) {
            wallSound(puck.vy);
            puck.vy = -puck.vy * WALL_E;
          }
        }
        if (!inMouth) {
          if (puck.x < FL + PUCK_R) {
            puck.x = FL + PUCK_R;
            if (puck.vx < 0) {
              wallSound(-puck.vx);
              puck.vx = -puck.vx * WALL_E;
            }
          } else if (puck.x > FR - PUCK_R) {
            puck.x = FR - PUCK_R;
            if (puck.vx > 0) {
              wallSound(puck.vx);
              puck.vx = -puck.vx * WALL_E;
            }
          }
        }
        const n = cornerPush(puck, PUCK_R);
        if (n) {
          const vn = puck.vx * n[0] + puck.vy * n[1];
          if (vn > 0) {
            wallSound(vn);
            puck.vx -= (1 + WALL_E) * vn * n[0];
            puck.vy -= (1 + WALL_E) * vn * n[1];
          }
        }
        for (const px of [FL, FR]) {
          for (const py of [MY - GOAL / 2, MY + GOAL / 2]) {
            const dx = puck.x - px;
            const dy = puck.y - py;
            const d = Math.hypot(dx, dy);
            if (d >= PUCK_R || d === 0) continue;
            const nx = dx / d;
            const ny = dy / d;
            puck.x = px + nx * PUCK_R;
            puck.y = py + ny * PUCK_R;
            const vn = puck.vx * nx + puck.vy * ny;
            if (vn < 0) {
              wallSound(-vn);
              puck.vx -= 1.7 * vn * nx;
              puck.vy -= 1.7 * vn * ny;
            }
          }
        }
        if (inMouth) {
          // Inside the goal channel the puck can only go in.
          if (puck.x < FL || puck.x > FR) puck.y = clamp(puck.y, MY - GOAL / 2 + PUCK_R, MY + GOAL / 2 - PUCK_R);
          if (puck.x < FL - PUCK_R * 0.8) goal(0);
          else if (puck.x > FR + PUCK_R * 0.8) goal(1);
        }
        // A mallet never sits on top of a trapped puck: the puck wins.
        for (let k = 0; k < 2; k++) {
          const m = mallets[k];
          const dx = m.x - puck.x;
          const dy = m.y - puck.y;
          const rr = MALLET_R + PUCK_R;
          const d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr - 1) continue;
          const d = Math.sqrt(d2) || 1;
          m.x = puck.x + (dx / d) * rr;
          m.y = puck.y + (dy / d) * rr;
        }
      }

      function update(dt) {
        phaseT += dt;
        if (paused) return;
        if (phase === 'play' || phase === 'goal') {
          if (mode === 'cpu' && phase === 'play') aiTarget(dt);
          for (const m of mallets) {
            m.fromX = m.x;
            m.fromY = m.y;
          }
          acc += dt;
          const n = Math.min(24, Math.floor(acc / STEP));
          acc -= n * STEP;
          if (n === 24) acc = 0;
          for (let i = 0; i < n; i++) {
            step(n, i);
            if (phase !== 'play' && phase !== 'goal') break;
          }
        }
        if (phase === 'goal' && phaseT > 1.5) {
          if (score[scorer] >= TO_WIN) {
            setPhase('over');
            ctx.setBusy(false);
            sound.ui.win();
          } else {
            servePuck(scorer === 0 ? 1 : 0);
            setPhase('play');
          }
        }
      }

      // ------------------------------------------------------ loop --

      function invalidate() {
        if (raf || !W || document.hidden) return;
        lastNow = performance.now();
        raf = requestAnimationFrame(frame);
      }

      function animating() {
        if (paused) return false;
        if (phase === 'play' || phase === 'goal') return true;
        return phase === 'over' && phaseT < 0.5;
      }

      function frame(now) {
        raf = 0;
        const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
        lastNow = now;
        update(dt);
        draw(now);
        frames++;
        // update() may already have asked for the next frame: never run two loops.
        if (!raf && !document.hidden && animating()) raf = requestAnimationFrame(frame);
      }

      // ------------------------------------------------------ draw --

      function drawMallet(m, t, owned) {
        g.fillStyle = C.shadow;
        g.beginPath();
        g.arc(m.x + 4, m.y + 6, MALLET_R, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = t.dark;
        g.beginPath();
        g.arc(m.x, m.y, MALLET_R, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = t.main;
        g.beginPath();
        g.arc(m.x, m.y - 2, MALLET_R - 3, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = t.dark;
        g.beginPath();
        g.arc(m.x, m.y - 2, 23, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = t.main;
        g.beginPath();
        g.arc(m.x, m.y - 5, 19, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = t.light;
        g.beginPath();
        g.arc(m.x - 5, m.y - 10, 7, 0, Math.PI * 2);
        g.fill();
        if (owned) {
          g.strokeStyle = C.white;
          g.lineWidth = 3;
          g.beginPath();
          g.arc(m.x, m.y, MALLET_R + 5, 0, Math.PI * 2);
          g.stroke();
        }
      }

      function drawPuck(now) {
        if (!puck.live) return;
        g.fillStyle = C.shadow;
        g.beginPath();
        g.arc(puck.x + 3, puck.y + 4, PUCK_R, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = C.puck;
        g.beginPath();
        g.arc(puck.x, puck.y, PUCK_R, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = C.puckRing;
        g.lineWidth = 3;
        g.beginPath();
        g.arc(puck.x, puck.y, PUCK_R - 7, 0, Math.PI * 2);
        g.stroke();
        // a crisp spark ring where it was last struck
        const age = (now - lastHit.t) / 1000;
        if (lastHit.t > 0 && age < 0.18) {
          const t = age / 0.18;
          g.strokeStyle = TEAMS[lastHit.k].main;
          g.globalAlpha = 1 - t;
          g.lineWidth = 4;
          g.beginPath();
          g.arc(lastHit.x, lastHit.y, 10 + t * 26, 0, Math.PI * 2);
          g.stroke();
          g.globalAlpha = 1;
        }
      }

      function button(id, x, y, w, h, label, bg, ink, size = 24) {
        const p = pressed === id;
        const k = p ? 0.96 : 1;
        const bw = w * k;
        const bh = h * k;
        g.fillStyle = bg;
        rrect(g, x + (w - bw) / 2, y + (h - bh) / 2, bw, bh, Math.min(18, bh / 2));
        g.fill();
        text(g, label, x + w / 2, y + h / 2 + 1, size * k, ink, 600);
        hits.push({ id, x, y, w, h });
      }

      function dim(a = 0.62) {
        g.fillStyle = `rgba(6, 10, 26, ${a})`;
        g.fillRect(0, 0, DW, DH);
      }

      function drawMenu() {
        dim(0.55);
        const x = 262;
        const y = 120;
        const w = 500;
        const h = 420;
        g.fillStyle = C.panel;
        rrect(g, x, y, w, h, 22);
        g.fill();
        // a red-blue band across the top of the card
        g.save();
        rrect(g, x, y, w, h, 22);
        g.clip();
        g.fillStyle = TEAMS[0].main;
        g.fillRect(x, y, w / 2, 10);
        g.fillStyle = TEAMS[1].main;
        g.fillRect(x + w / 2, y, w / 2, 10);
        g.restore();
        text(g, 'Zračni hokej', DW / 2, y + 62, 42, C.white, 600);
        text(g, `Pobjeđuje ko prvi postigne ${TO_WIN} ${plural(TO_WIN, 'gol', 'gola', 'golova')}`, DW / 2, y + 104, 19, C.dim, 400);
        button('two', x + 40, y + 136, w - 80, 76, 'Dva igrača', C.gold, C.ink, 28);
        text(g, 'Protiv računara', DW / 2, y + 248, 18, C.dim, 600);
        const bw = (w - 80 - 24) / 3;
        ['easy', 'normal', 'hard'].forEach((lv, i) => {
          const on = mode === 'cpu' && level === lv;
          button(lv, x + 40 + i * (bw + 12), y + 272, bw, 68, LEVEL_NAMES[lv], on ? TEAMS[1].main : C.panel2, C.white, 22);
        });
        text(g, 'Ti si crveni, na lijevoj strani', DW / 2, y + 376, 16, C.dim, 400);
      }

      function drawGoalBanner() {
        if (phase !== 'goal') return;
        const t = phaseT;
        const tIn = easeOut(clamp01(t / 0.2));
        const tOut = clamp01((t - 1.2) / 0.25);
        const team = TEAMS[scorer];
        const dir = scorer === 0 ? 1 : -1;
        const shift = (1 - tIn) * -1100 * dir + tOut * tOut * 1100 * dir;
        const cy = MY;
        const h = 112;
        const sk = 40;
        g.save();
        g.translate(shift, 0);
        g.fillStyle = C.ink;
        g.beginPath();
        g.moveTo(-60 + sk, cy - h / 2 - 12);
        g.lineTo(DW + 60 + sk, cy - h / 2 - 12);
        g.lineTo(DW + 60 - sk, cy + h / 2 + 12);
        g.lineTo(-60 - sk, cy + h / 2 + 12);
        g.closePath();
        g.fill();
        g.fillStyle = team.main;
        g.beginPath();
        g.moveTo(-60 + sk, cy - h / 2);
        g.lineTo(DW + 60 + sk, cy - h / 2);
        g.lineTo(DW + 60 - sk, cy + h / 2);
        g.lineTo(-60 - sk, cy + h / 2);
        g.closePath();
        g.fill();
        g.fillStyle = C.gold;
        g.fillRect(-60, cy + h / 2 + 12, DW + 120, 8);
        g.translate(DW / 2, cy + 4);
        g.transform(1, 0, -0.2, 1, 0, 0);
        text(g, 'GOL!', 0, 0, 92, team.ink, 600);
        g.restore();
      }

      function drawOver() {
        const a = easeOut(clamp01(phaseT / 0.4));
        g.globalAlpha = a;
        dim(0.6);
        const win = score[0] > score[1] ? 0 : 1;
        const team = TEAMS[win];
        const x = 282;
        const y = 150 + (1 - a) * 14;
        const w = 460;
        const h = 330;
        g.fillStyle = C.panel;
        rrect(g, x, y, w, h, 22);
        g.fill();
        g.save();
        rrect(g, x, y, w, h, 22);
        g.clip();
        g.fillStyle = team.main;
        g.fillRect(x, y, w, 120);
        g.restore();
        let title = `${team.name} pobjeđuje!`;
        if (mode === 'cpu') title = win === 0 ? 'Pobjeda!' : 'Računar je pobijedio';
        text(g, title, DW / 2, y + 60, title.length > 12 ? 34 : 42, team.ink, 600);
        text(g, String(score[0]), DW / 2 - 70, y + 172, 60, TEAMS[0].light, 600);
        text(g, '-', DW / 2, y + 170, 40, C.dim, 600);
        text(g, String(score[1]), DW / 2 + 70, y + 172, 60, TEAMS[1].light, 600);
        button('again', x + 30, y + h - 96, 190, 66, 'Igraj opet', C.gold, C.ink, 24);
        button('menu', x + w - 220, y + h - 96, 190, 66, 'Meni', C.panel2, C.white, 24);
        g.globalAlpha = 1;
      }

      function drawPause() {
        dim(0.62);
        const x = 312;
        const y = 190;
        g.fillStyle = C.panel;
        rrect(g, x, y, 400, 220, 22);
        g.fill();
        text(g, 'Pauza', DW / 2, y + 56, 36, C.white, 600);
        text(g, `${score[0]} - ${score[1]}`, DW / 2, y + 98, 22, C.dim, 600);
        button('resume', x + 24, y + 134, 170, 62, 'Nastavi', C.gold, C.ink, 22);
        button('quit', x + 206, y + 134, 170, 62, 'Završi meč', C.panel2, C.white, 22);
      }

      function draw(now) {
        if (!W) return;
        g.setTransform(1, 0, 0, 1, 0, 0);
        if (ox || oy) {
          g.fillStyle = C.bg;
          g.fillRect(0, 0, canvas.width, canvas.height);
        }
        const px = dpr * scale;
        g.setTransform(px, 0, 0, px, dpr * ox, dpr * oy);
        hits = [];
        g.drawImage(tableLayer, 0, 0, DW, DH);
        g.drawImage(scoreboard(), 292, 10, 440, 58);
        const live = phase === 'play' || phase === 'goal';
        drawPuck(now);
        drawMallet(mallets[0], TEAMS[0], live && mallets[0].pointer !== null);
        drawMallet(mallets[1], TEAMS[1], live && mallets[1].pointer !== null);
        drawGoalBanner();
        if (phase === 'menu') drawMenu();
        if (phase === 'over') drawOver();
        if (paused && live) drawPause();
      }

      // ----------------------------------------------------- input --

      function local(e) {
        const r = canvas.getBoundingClientRect();
        return [(e.clientX - r.left - ox) / scale, (e.clientY - r.top - oy) / scale];
      }

      function hitAt(x, y) {
        for (let i = hits.length - 1; i >= 0; i--) {
          const h = hits[i];
          if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
        }
        return null;
      }

      function onDown(e) {
        e.preventDefault();
        sound.unlock();
        const [x, y] = local(e);
        const h = hitAt(x, y);
        if (h) {
          pointers.set(e.pointerId, { kind: 'button', id: h.id });
          pressed = h.id;
          invalidate();
          return;
        }
        if ((phase !== 'play' && phase !== 'goal') || paused) return;
        let k = x < MX ? 0 : 1;
        if (mode === 'cpu') k = 0;
        const m = mallets[k];
        if (m.pointer !== null) pointers.delete(m.pointer);
        m.pointer = e.pointerId;
        pointers.set(e.pointerId, { kind: 'mallet', k });
        m.tx = x;
        m.ty = y;
        clampTarget(m, k);
      }

      function clampTarget(m, k) {
        const t = { x: m.tx, y: m.ty };
        clampMallet(t, k);
        m.tx = t.x;
        m.ty = t.y;
      }

      function onMove(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        const [x, y] = local(e);
        if (p.kind === 'button') {
          const h = hitAt(x, y);
          const want = h && h.id === p.id ? p.id : null;
          if (want !== pressed) {
            pressed = want;
            invalidate();
          }
          return;
        }
        const m = mallets[p.k];
        m.tx = x;
        m.ty = y;
        clampTarget(m, p.k);
      }

      function onUp(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (p.kind === 'button') {
          const [x, y] = local(e);
          const h = hitAt(x, y);
          pressed = null;
          if (h && h.id === p.id) press(p.id);
          invalidate();
          return;
        }
        const m = mallets[p.k];
        if (m.pointer === e.pointerId) {
          m.pointer = null;
          m.tx = m.x;
          m.ty = m.y;
        }
      }

      function press(id) {
        if (id === 'two') startMatch('two');
        else if (LEVELS[id]) startMatch('cpu', id);
        else if (id === 'again') startMatch(mode);
        else if (id === 'menu') {
          sound.ui.tap();
          toMenu();
        } else if (id === 'resume') {
          sound.ui.tap();
          paused = false;
          lastNow = performance.now();
          invalidate();
        } else if (id === 'quit') {
          sound.ui.back();
          toMenu();
        }
      }

      function onVisibility() {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          if (phase === 'play' || phase === 'goal') paused = true;
          stopHorn();
        } else {
          invalidate();
        }
      }

      function preventMenu(e) {
        e.preventDefault();
      }

      ctx.onBack(() => {
        if (phase === 'play' || phase === 'goal') {
          if (paused) {
            toMenu();
          } else {
            paused = true;
            for (const m of mallets) m.pointer = null;
            invalidate();
          }
          return true;
        }
        if (phase === 'over') {
          toMenu();
          return true;
        }
        return false;
      });

      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onUp);
      canvas.addEventListener('contextmenu', preventMenu);
      document.addEventListener('visibilitychange', onVisibility);
      ctx.setBusy(false);

      debugApi = {
        state: () => ({
          phase,
          mode,
          level,
          paused,
          score: score.slice(),
          puck: { ...puck },
          mallets: mallets.map((m) => ({ x: m.x, y: m.y, pointer: m.pointer })),
          frames,
        }),
        start: (m, lv) => startMatch(m, lv),
        geometry: { FL, FR, FT, FB, MX, MY, GOAL, PUCK_R, MALLET_R },
      };

      return () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        stopHorn();
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onUp);
        canvas.removeEventListener('contextmenu', preventMenu);
        document.removeEventListener('visibilitychange', onVisibility);
        ctx.onBack(null);
        ctx.setBusy(false);
        pointers.clear();
        fit.dispose();
        debugApi = null;
        W = 0;
      };
    },
  });
})();

/*
 * Living Room Bowling, for the living-room catalog (Raspberry Pi
 * touchscreen, 1024x600).
 *
 * One to four players take turns down a warm wooden lane. Slide the ball
 * sideways to line it up, then flick it up the screen: how fast you flick is
 * how hard it rolls, the flick's angle aims it, and a curve in the flick
 * gives it a gentle hook. Bumpers keep it out of the gutters for little ones.
 * Proper ten-frame scoring, with the tenth frame's bonus balls.
 *
 * The lane is a real top-down simulation: the ball and the pins are circles
 * with mass and friction, and a falling pin sweeps the deck along its length
 * so it can take its neighbours down. A camera rides behind the ball and
 * projects that flat world into perspective. Physics runs at a fixed 240 Hz;
 * the picture is flat colour with crisp edges, the pin is a sprite painted
 * once, the score sheet is repainted only when it changes, and the animation
 * loop runs only while something moves.
 */
(() => {
  'use strict';

  // ---------------------------------------------------------- scoring --

  const mark = (n) => (n === 0 ? '-' : String(n));

  /**
   * A player's sheet from their pin counts: ten frames of { marks, total }
   * (total is the running score, null until its bonus balls are known), the
   * score known so far, and whether all ten frames are complete.
   */
  function scoreSheet(rolls) {
    const frames = [];
    let i = 0;
    let run = 0;
    let known = true;
    for (let f = 0; f < 9; f++) {
      const fr = { marks: ['', ''], total: null };
      frames.push(fr);
      const a = rolls[i];
      if (a === undefined) {
        known = false;
        continue;
      }
      if (a === 10) {
        fr.marks = ['', 'X'];
        const b = rolls[i + 1];
        const c = rolls[i + 2];
        if (known && b !== undefined && c !== undefined) fr.total = run += 10 + b + c;
        else known = false;
        i += 1;
        continue;
      }
      const b = rolls[i + 1];
      if (b === undefined) {
        fr.marks = [mark(a), ''];
        known = false;
        i += 1;
        continue;
      }
      if (a + b === 10) {
        fr.marks = [mark(a), '/'];
        const c = rolls[i + 2];
        if (known && c !== undefined) fr.total = run += 10 + c;
        else known = false;
      } else {
        fr.marks = [mark(a), mark(b)];
        if (known) fr.total = run += a + b;
      }
      i += 2;
    }
    const fr = { marks: ['', '', ''], total: null };
    frames.push(fr);
    const a = rolls[i];
    const b = rolls[i + 1];
    const c = rolls[i + 2];
    if (a !== undefined) fr.marks[0] = a === 10 ? 'X' : mark(a);
    if (b !== undefined) {
      if (a === 10) fr.marks[1] = b === 10 ? 'X' : mark(b);
      else fr.marks[1] = a + b === 10 ? '/' : mark(b);
    }
    if (c !== undefined) {
      if (a === 10 && b !== 10) fr.marks[2] = b + c === 10 ? '/' : mark(c);
      else fr.marks[2] = c === 10 ? 'X' : mark(c);
    }
    const bonus = a === 10 || (a !== undefined && b !== undefined && a + b === 10);
    const complete = a !== undefined && b !== undefined && (!bonus || c !== undefined);
    if (known && complete) fr.total = run += a + b + (bonus ? c : 0);
    return { frames, total: run, done: complete && known };
  }

  /**
   * Where a player is: the frame (0-9) and ball (0-2) they bowl next, and
   * whether that ball gets a fresh rack of ten. done once frame ten is over.
   */
  function turnState(rolls) {
    let i = 0;
    for (let f = 0; f < 9; f++) {
      if (i >= rolls.length) return { frame: f, ball: 0, fresh: true, done: false };
      if (rolls[i] === 10) {
        i += 1;
        continue;
      }
      if (i + 1 >= rolls.length) return { frame: f, ball: 1, fresh: false, done: false };
      i += 2;
    }
    const t = rolls.slice(i);
    if (t.length === 0) return { frame: 9, ball: 0, fresh: true, done: false };
    if (t.length === 1) return { frame: 9, ball: 1, fresh: t[0] === 10, done: false };
    if (t.length === 2 && (t[0] === 10 || t[0] + t[1] === 10)) {
      return { frame: 9, ball: 2, fresh: t[0] === 10 ? t[1] === 10 : true, done: false };
    }
    return { frame: 9, ball: 3, fresh: false, done: true };
  }

  // ---------------------------------------------------------- physics --
  // Metres and seconds, seen from above: x across the lane (0 is the middle,
  // + is right from the bowler), y down the lane from the foul line.

  const LANE = {
    half: 0.527, // the lane is 41.5 inches wide
    gutterOut: 0.762, // 9.25-inch gutters, then the kickback walls
    headY: 18.29, // foul line to head pin: 60 feet
    deckEnd: 19.16, // the pin deck drops into the pit here
    pitEnd: 19.95, // the cushion at the back of the pit
    ballR: 0.108,
    ballM: 6.0,
    pinM: 1.5,
    pinI: 0.05, // a lying pin's moment of inertia about its base
    pinLen: 0.38,
  };
  const GUTTER_MID = (LANE.half + LANE.gutterOut) / 2;
  /** Pin spots, from the head pin: x across, y back. Numbered 1-10. */
  const SPOTS = [
    [0, 0],
    [-0.1524, 0.264],
    [0.1524, 0.264],
    [-0.3048, 0.528],
    [0, 0.528],
    [0.3048, 0.528],
    [-0.4572, 0.792],
    [-0.1524, 0.792],
    [0.1524, 0.792],
    [0.4572, 0.792],
  ];
  // A tilting pin is three circles along its length: base, belly, head.
  const CIRC_S = [0, 0.13, 0.25];
  const CIRC_R = [0.06, 0.05, 0.036];
  const TOPPLE = 0.3; // a standing pin hit harder than this (m/s) goes down
  const HALF_PI = Math.PI / 2;
  const STEP = 1 / 240;

  function rackPin(n, x, y) {
    return { n, isPin: true, m: LANE.pinM, x, y, vx: 0, vy: 0, st: 'up', tilt: 0, trate: 0, dir: 0, spin: 0, wob: 0, wobT: 0, wobDir: 0, gutter: false, pit: false };
  }

  function freshRack() {
    return SPOTS.map(([x, dy], i) => rackPin(i + 1, x, LANE.headY + dy));
  }

  /** The pins still standing after a ball, set back up where they stand. */
  function keepStanding(pins) {
    return pins.filter(isStanding).map((p) => rackPin(p.n, p.x, p.y));
  }

  const isStanding = (p) => !p.pit && !p.gutter && p.st === 'up';

  function newWorld(pins, bumpers) {
    return {
      t: 0,
      bumpers: !!bumpers,
      pins,
      ball: { isPin: false, m: LANE.ballM, x: 0, y: 0, vx: 0, vy: 0, spin: 0, hook: 0, st: 'held', roll: 0, drop: 0 },
      hitAt: -1,
      pitAt: -1,
    };
  }

  /** Sends the ball from the foul line: speed m/s, angle radians off straight, hook m/s^2 sideways at 7 m/s. */
  function throwBall(w, x, speed, angle, hook) {
    const b = w.ball;
    b.x = Math.max(-(LANE.half - LANE.ballR), Math.min(LANE.half - LANE.ballR, x));
    b.y = 0;
    b.vx = speed * Math.sin(angle);
    b.vy = speed * Math.cos(angle);
    b.hook = hook;
    b.st = 'lane';
  }

  function topple(p, dir, speed) {
    if (p.st !== 'up') return;
    p.st = 'fall';
    p.dir = dir;
    p.trate = Math.min(12, 3.5 + speed * 2.0);
    p.tilt = Math.max(p.tilt, 0.04);
    p.wob = 0;
  }

  const MAXC = 1 + 10 * 3;
  const cOX = new Float64Array(MAXC);
  const cOY = new Float64Array(MAXC);
  const cS = new Float64Array(MAXC);
  const cR = new Float64Array(MAXC);
  const cB = new Array(MAXC).fill(null);
  let PVX = 0;
  let PVY = 0;

  /** The velocity of a point on a body: its slide, plus falling and spinning for pins. */
  function pointVel(p, ox, oy, s) {
    let vx = p.vx;
    let vy = p.vy;
    if (p.isPin) {
      if (p.st === 'fall') {
        const tv = s * Math.cos(p.tilt) * p.trate;
        vx += Math.cos(p.dir) * tv;
        vy += Math.sin(p.dir) * tv;
      }
      if (p.spin) {
        vx -= p.spin * oy;
        vy += p.spin * ox;
      }
    }
    PVX = vx;
    PVY = vy;
  }

  function react(p, nx, ny, hit) {
    if (!p.isPin || p.st !== 'up') return;
    if (hit > TOPPLE) {
      const sp = Math.hypot(p.vx, p.vy);
      topple(p, sp > 0.05 ? Math.atan2(p.vy, p.vx) : Math.atan2(ny, nx), Math.max(sp, hit * 0.5));
    } else if (hit > 0.04) {
      p.wob = Math.min(0.2, Math.max(p.wob, hit * 0.9));
      p.wobT = 0;
      p.wobDir = Math.atan2(ny, nx);
    }
  }

  function resolve(A, ax, ay, as, B, bx, by, bs, nx, ny, pen, ev) {
    const imA = 1 / A.m;
    const imB = 1 / B.m;
    const iIA = A.isPin && A.st !== 'up' ? 1 / LANE.pinI : 0;
    const iIB = B.isPin && B.st !== 'up' ? 1 / LANE.pinI : 0;
    const share = Math.max(0, pen - 0.0004) / (imA + imB);
    A.x -= nx * share * imA;
    A.y -= ny * share * imA;
    B.x += nx * share * imB;
    B.y += ny * share * imB;
    pointVel(A, ax, ay, as);
    const avx = PVX;
    const avy = PVY;
    pointVel(B, bx, by, bs);
    const vn = (PVX - avx) * nx + (PVY - avy) * ny;
    if (vn >= 0) return;
    const rnA = ax * ny - ay * nx;
    const rnB = bx * ny - by * nx;
    const k = imA + imB + rnA * rnA * iIA + rnB * rnB * iIB;
    const e = A.isPin && B.isPin ? 0.45 : 0.55;
    const j = (-(1 + e) * vn) / k;
    A.vx -= nx * j * imA;
    A.vy -= ny * j * imA;
    B.vx += nx * j * imB;
    B.vy += ny * j * imB;
    A.spin -= rnA * j * iIA;
    B.spin += rnB * j * iIB;
    const hit = -vn;
    if (ev) {
      if (ev.hits.length < 24) ev.hits.push(hit, (A.x + B.x) / 2);
      if (!A.isPin || !B.isPin) ev.ballHit = Math.max(ev.ballHit, hit);
    }
    react(A, -nx, -ny, hit);
    react(B, nx, ny, hit);
  }

  function slowBy(b, dv) {
    const sp = Math.hypot(b.vx, b.vy);
    if (sp <= 0) return;
    const k = sp > dv ? (sp - dv) / sp : 0;
    b.vx *= k;
    b.vy *= k;
  }

  /** One fixed step. ev (optional) collects what happened, for sound. */
  function stepWorld(w, dt, ev) {
    const L = LANE;
    const b = w.ball;
    w.t += dt;
    if (b.st === 'lane') {
      // Oil on the front of the lane: the ball skids first, then hooks. The
      // hook scales with speed squared, so a slow ball bends as far as a fast one.
      const hf = b.y < 5 ? 0.1 : Math.min(1, 0.1 + (b.y - 5) / 6);
      const sp2 = (b.vx * b.vx + b.vy * b.vy) / 49;
      b.vx += b.hook * sp2 * hf * dt;
      slowBy(b, 0.08 * dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.roll += (Math.hypot(b.vx, b.vy) * dt) / L.ballR;
      const lim = L.half - L.ballR * 0.5;
      if (w.bumpers && Math.abs(b.x) > lim && b.y < L.deckEnd) {
        const s = Math.sign(b.x);
        b.x = s * lim;
        if (b.vx * s > 0) {
          if (ev) ev.bump = Math.max(ev.bump, Math.abs(b.vx) + 0.2);
          b.vx = -b.vx * 0.4;
          b.hook *= 0.4;
        }
      } else if (!w.bumpers && Math.abs(b.x) > L.half && b.y < L.deckEnd) {
        b.st = 'gutter';
        b.x = Math.sign(b.x) * GUTTER_MID;
        b.vx = 0;
        b.hook = 0;
        if (ev) ev.gutter = true;
      }
      if (b.y > L.deckEnd) {
        b.st = 'pit';
        w.pitAt = w.t;
        if (ev) ev.pit = true;
      }
    } else if (b.st === 'gutter') {
      slowBy(b, 0.2 * dt);
      b.y += b.vy * dt;
      b.roll += (Math.abs(b.vy) * dt) / L.ballR;
      if (b.y > L.deckEnd) {
        b.st = 'pit';
        w.pitAt = w.t;
        if (ev) ev.pit = true;
      } else if (b.vy < 0.05) {
        b.st = 'rest';
      }
    } else if (b.st === 'pit') {
      b.drop = Math.min(1, b.drop + dt * 4);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y > L.pitEnd - L.ballR) {
        b.y = L.pitEnd - L.ballR;
        b.vx = 0;
        b.vy = 0;
        b.st = 'rest';
        if (ev) ev.thud = true;
      }
    }

    for (const p of w.pins) {
      if (p.pit) continue;
      if (p.st === 'fall') {
        p.tilt += p.trate * dt;
        if (p.tilt >= HALF_PI) {
          p.tilt = HALF_PI;
          p.st = 'down';
          if (ev) ev.land = Math.max(ev.land, p.trate);
        }
      }
      if (p.wob) {
        p.wobT += dt;
        p.wob *= Math.exp(-4 * dt);
        if (p.wob < 0.004) p.wob = 0;
      }
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > 0) {
        const dec = (p.st === 'up' ? 3.2 : 1.6 + sp * 0.9) * dt;
        const k = sp > dec ? (sp - dec) / sp : 0;
        p.vx *= k;
        p.vy *= k;
      }
      if (p.spin) {
        p.spin *= Math.exp(-2.2 * dt);
        if (Math.abs(p.spin) < 0.01) p.spin = 0;
        p.dir += p.spin * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.st === 'up' && sp > 1.0) topple(p, Math.atan2(p.vy, p.vx), sp);
      const ax = Math.abs(p.x);
      if (p.gutter) {
        p.x = Math.sign(p.x) * GUTTER_MID;
        p.vx = 0;
      } else if (ax > L.half + 0.02 && p.y < L.deckEnd && (p.st === 'up' || sp < 2.0)) {
        // Too slow to fly over: it drops into the gutter and is out.
        p.gutter = true;
        if (p.st === 'up') topple(p, p.y > L.headY - 0.5 ? HALF_PI : p.x > 0 ? 0 : Math.PI, 1);
        p.spin = 0;
        if (ev) ev.land = Math.max(ev.land, 6);
      } else if (ax > L.gutterOut - 0.05) {
        const s = Math.sign(p.x);
        p.x = s * (L.gutterOut - 0.05);
        if (p.vx * s > 0) {
          if (ev) ev.kick = Math.max(ev.kick, Math.abs(p.vx));
          p.vx = -p.vx * 0.55;
          p.spin *= -0.5;
        }
      }
      if (p.y > L.deckEnd) {
        p.pit = true;
        if (p.st === 'up') p.st = 'down';
      }
    }

    // Gather every circle: the ball (unless it is in the gutter or pit) and
    // each pin on the deck, as one circle standing or three as it falls.
    let nc = 0;
    if (b.st === 'lane') {
      cB[nc] = b;
      cOX[nc] = 0;
      cOY[nc] = 0;
      cS[nc] = 0;
      cR[nc] = L.ballR;
      nc++;
    }
    for (const p of w.pins) {
      if (p.pit || p.gutter) continue;
      const count = p.st === 'up' ? 1 : 3;
      const s = Math.sin(p.tilt);
      const dx = Math.cos(p.dir);
      const dy = Math.sin(p.dir);
      for (let i = 0; i < count; i++) {
        const o = CIRC_S[i] * s;
        cB[nc] = p;
        cOX[nc] = dx * o;
        cOY[nc] = dy * o;
        cS[nc] = CIRC_S[i];
        cR[nc] = CIRC_R[i];
        nc++;
      }
    }
    for (let i = 0; i < nc; i++) {
      const A = cB[i];
      for (let j = i + 1; j < nc; j++) {
        const B = cB[j];
        if (A === B) continue;
        const dx = B.x + cOX[j] - (A.x + cOX[i]);
        const dy = B.y + cOY[j] - (A.y + cOY[i]);
        const rr = cR[i] + cR[j];
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr || d2 < 1e-12) continue;
        const d = Math.sqrt(d2);
        if (ev && w.hitAt < 0 && (!A.isPin || !B.isPin)) ev.first = true;
        if (w.hitAt < 0 && (!A.isPin || !B.isPin)) w.hitAt = w.t;
        resolve(A, cOX[i], cOY[i], cS[i], B, cOX[j], cOY[j], cS[j], dx / d, dy / d, rr - d, ev);
      }
    }
    for (let i = 0; i < nc; i++) cB[i] = null;
  }

  /** True once the ball is gone and every pin has stopped moving. */
  function settled(w) {
    const b = w.ball;
    if (b.st === 'held') return false;
    const ballDone = b.st === 'rest' || (b.st === 'pit' && b.drop >= 1) || (b.st === 'lane' && Math.hypot(b.vx, b.vy) < 0.05);
    if (!ballDone) return false;
    for (const p of w.pins) {
      if (p.pit) continue;
      if (p.st === 'fall') return false;
      if (!p.gutter && p.vx * p.vx + p.vy * p.vy > 0.0009) return false;
      if (p.wob > 0.03) return false;
    }
    return true;
  }

  /** Runs one ball to the end without drawing: for tests and tuning. */
  function simulate(pins, bumpers, x, speed, angle, hook) {
    const w = newWorld(pins, bumpers);
    throwBall(w, x, speed, angle, hook);
    const before = w.pins.filter(isStanding).length;
    while (w.t < 16 && !settled(w) && !(w.pitAt >= 0 && w.t - w.pitAt > 4)) stepWorld(w, STEP, null);
    const left = keepStanding(w.pins);
    return { down: before - left.length, left, world: w };
  }

  // ------------------------------------------------------------- look --

  const C = {
    bg: '#0a1128',
    floor: '#101b3d',
    wall: '#0c1533',
    mask: '#1d3b8f',
    maskEdge: '#152d6e',
    gold: '#f2b33d',
    coral: '#ef5b5b',
    pit: '#05070f',
    curtain: '#0a0e1c',
    cap: '#cdd3e0',
    gutter: '#2b3558',
    gutterIn: '#1c2443',
    wood: ['#e8b877', '#dfab68', '#eec387'],
    approach: ['#f3d6a6', '#edcb92'],
    joint: '#c79253',
    deck: '#f1cd94',
    arrow: '#9a3c20',
    foul: '#1b2346',
    spot: '#c08a4c',
    shadow: 'rgba(84, 46, 12, 0.28)',
    kick: '#1d3b8f',
    bumper: '#f2b33d',
    bumperSide: '#c98d1c',
    ink: '#14203f',
    paper: '#f7f4ee',
    grid: '#c9c2b2',
    panel: '#121c42',
    panel2: '#1b2756',
    white: '#f4f6fb',
    dim: 'rgba(244, 246, 251, 0.62)',
    faint: 'rgba(244, 246, 251, 0.16)',
    pin: '#fbf8f1',
    pinShade: '#e2dccf',
    pinLine: '#8f7a5c',
    pinStripe: '#d7263d',
  };

  const COLORS = [
    { main: '#e5484d', dark: '#a8262b', ink: '#ffffff' },
    { main: '#3b6fe0', dark: '#1f45a3', ink: '#ffffff' },
    { main: '#f2b33d', dark: '#b07a12', ink: '#14203f' },
    { main: '#22a06b', dark: '#146b46', ink: '#ffffff' },
    { main: '#8e5bd6', dark: '#5c3299', ink: '#ffffff' },
    { main: '#f07b2a', dark: '#b2510f', ink: '#ffffff' },
  ];
  const DEFAULT_NAMES = ['Baba', 'Mama', 'Dedo', 'Nena', 'Seka', 'Braco'];
  const NAME_MAX = 8;
  const KEY_ROWS = [
    ['A', 'B', 'C', 'Č', 'Ć', 'D', 'Đ', 'E', 'F', 'G'],
    ['H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q'],
    ['R', 'S', 'Š', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'],
    ['Ž', 'Å', 'Ä', 'Ö'],
  ];

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const clamp01 = (v) => clamp(v, 0, 1);
  const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

  /** A name as people write it: first letter capital, the rest small. */
  const tidyName = (s) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1).toLocaleLowerCase() : s);

  // -------------------------------------------------------------- app --

  let debugApi = null;

  NNApps.register({
    id: 'bowling',
    scoreSheet,
    turnState,
    physics: { LANE, freshRack, keepStanding, newWorld, throwBall, stepWorld, settled, simulate, STEP },
    debug: () => debugApi,
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const FONT = ctx.palette.font;
      const DW = 1024;
      const DH = 600;
      // Camera: a fixed lens looking straight down the lane.
      const F = 1063;
      const HZ = 82;
      const CX = DW / 2;
      const NEAR = 0.35;
      const CAM_BACK = 2.4;
      const CAM_START = -CAM_BACK;
      const CAM_END = LANE.headY - 3.9;
      const CAM_Z0 = 0.9;
      const CAM_Z1 = 1.35;
      const BALL_LIM = LANE.half - LANE.ballR;
      const BALL_PX = F / CAM_BACK; // px per metre at the ball while aiming

      // ---------------------------------------------------- state --

      const saved = store.get('setup', null);
      let players = sanitizePlayers(saved && saved.players);
      let bumpers = !!(saved && saved.bumpers);
      let best = store.get('best', null);
      if (!best || typeof best.score !== 'number') best = null;

      let phase = 'setup'; // setup | names | ready | rolling | result | reset | over
      let game = null;
      let world = null;
      let ballX = 0; // where the held ball sits, in metres
      const cam = { y: CAM_START, z: CAM_Z0 };
      let resetFrom = { y: CAM_START, z: CAM_Z0 };
      let phaseT = 0; // seconds in this phase
      let readyAt = 0;
      let acc = 0;
      let card = null; // { kind, text, sub, color }
      let chip = null; // { text, sub, t }
      let speedShown = 0;
      let confirmOpen = false;
      let overInfo = null;
      let gest = null;
      let editing = -1; // which player's name is being typed
      let draft = '';
      let pressed = null;
      let hits = [];
      const pointers = new Map();

      // ---------------------------------------------------- canvas --

      let W = 0;
      let H = 0;
      let scale = 1;
      let ox = 0;
      let oy = 0;
      let dpr = 1;
      let raf = 0;
      let lastNow = 0;
      const fit = kit.fitCanvas(el, (w, h) => {
        W = w;
        H = h;
        scale = Math.min(w / DW, h / DH);
        ox = (w - DW * scale) / 2;
        oy = (h - DH * scale) / 2;
        dpr = fit.canvas.width / w;
        caches.clear();
        pinSprite = paintPin();
        invalidate();
      });
      const canvas = fit.canvas;
      canvas.style.touchAction = 'none';
      const g = fit.ctx;
      const caches = new Map();
      let pinSprite = null;

      function sanitizePlayers(list) {
        const out = [];
        if (Array.isArray(list)) {
          for (const p of list.slice(0, 4)) {
            if (!p || typeof p.name !== 'string') continue;
            const name = p.name.slice(0, NAME_MAX).trim() || `Igrač ${out.length + 1}`;
            let color = Number.isInteger(p.color) && p.color >= 0 && p.color < COLORS.length ? p.color : 0;
            while (out.some((q) => q.color === color)) color = (color + 1) % COLORS.length;
            out.push({ name, color });
          }
        }
        if (!out.length) return [{ name: 'Baba', color: 0 }, { name: 'Mama', color: 1 }];
        return out;
      }

      function saveSetup() {
        store.set('setup', { players: players.map((p) => ({ name: p.name, color: p.color })), bumpers });
      }

      // ------------------------------------------------------ sound --

      let noiseBuf = null;
      let rumble = null;

      function brownNoise(ac) {
        if (noiseBuf) return noiseBuf;
        const len = ac.sampleRate;
        noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04;
          d[i] = last * 3.2;
        }
        return noiseBuf;
      }

      function startRumble() {
        stopRumble(0.05);
        if (sound.muted()) return;
        const ac = sound.context();
        if (!ac) return;
        const src = ac.createBufferSource();
        src.buffer = brownNoise(ac);
        src.loop = true;
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 220;
        lp.Q.value = 0.9;
        const gain = ac.createGain();
        gain.gain.value = 0.0001;
        src.connect(lp);
        lp.connect(gain);
        gain.connect(sound.output());
        src.start();
        rumble = { ac, src, lp, gain };
      }

      function setRumble(vol, freq) {
        if (!rumble) return;
        const t = rumble.ac.currentTime;
        rumble.gain.gain.setTargetAtTime(Math.max(0.0001, vol), t, 0.04);
        rumble.lp.frequency.setTargetAtTime(freq, t, 0.08);
      }

      function stopRumble(fade = 0.3) {
        if (!rumble) return;
        const { ac, src, gain } = rumble;
        rumble = null;
        const t = ac.currentTime;
        gain.gain.cancelScheduledValues(t);
        gain.gain.setTargetAtTime(0.0001, t, fade / 4);
        try {
          src.stop(t + fade + 0.05);
        } catch {
          /* already stopped */
        }
        src.onended = () => gain.disconnect();
      }

      let soundBudget = 0;
      function clatter(ev) {
        if (ev.first) {
          const v = Math.min(1, ev.ballHit / 7);
          sound.tone({ freq: 170, type: 'triangle', dur: 0.2, vol: 0.22 + v * 0.2, glide: 80, echo: 0.05 });
          sound.noise({ dur: 0.28, vol: 0.18 + v * 0.18, type: 'lowpass', freq: 1400, q: 0.7, echo: 0.1 });
        }
        const hits = ev.hits;
        for (let i = 0; i < hits.length && soundBudget > 0; i += 2) {
          const v = hits[i];
          if (v < 0.25) continue;
          soundBudget--;
          const vol = Math.min(0.24, 0.035 + v * 0.045);
          const pan = clamp(hits[i + 1] / 0.8, -1, 1) * 0.6;
          sound.noise({ dur: 0.04 + Math.random() * 0.07, vol, type: 'bandpass', freq: 1700 + Math.random() * 3300, q: 3 + Math.random() * 5, when: Math.random() * 0.015, pan });
          sound.tone({ freq: 620 + Math.random() * 760, type: 'triangle', dur: 0.045, vol: vol * 0.55, echo: 0, pan });
        }
        if (ev.land && soundBudget > 0) {
          soundBudget--;
          sound.noise({ dur: 0.09, vol: 0.08 + Math.min(0.1, ev.land * 0.008), type: 'bandpass', freq: 900 + Math.random() * 500, q: 2, when: 0.01 });
        }
        if (ev.kick > 0.5 && soundBudget > 0) {
          soundBudget--;
          sound.noise({ dur: 0.1, vol: Math.min(0.18, 0.05 + ev.kick * 0.03), type: 'lowpass', freq: 700, q: 1 });
        }
        if (ev.bump) {
          sound.tone({ freq: 240, type: 'triangle', dur: 0.14, vol: Math.min(0.2, 0.06 + ev.bump * 0.05), glide: 180, echo: 0.05 });
          sound.noise({ dur: 0.06, vol: 0.06, type: 'lowpass', freq: 600, q: 1 });
        }
        if (ev.gutter) sound.tone({ freq: 110, type: 'sine', dur: 0.3, vol: 0.14, glide: 80, echo: 0 });
        if (ev.thud) sound.tone({ freq: 90, type: 'sine', dur: 0.25, vol: 0.16, glide: 55, echo: 0 });
      }

      const ev = { hits: [], first: false, ballHit: 0, land: 0, kick: 0, bump: 0, gutter: false, pit: false, thud: false };
      function clearEv() {
        ev.hits.length = 0;
        ev.first = false;
        ev.ballHit = 0;
        ev.land = 0;
        ev.kick = 0;
        ev.bump = 0;
        ev.gutter = false;
        ev.pit = false;
        ev.thud = false;
      }

      // ------------------------------------------------------- game --

      function startGame() {
        saveSetup();
        game = {
          players: players.map((p) => ({ name: p.name, color: p.color, rolls: [] })),
          cur: 0,
          streak: players.map(() => 0),
        };
        world = newWorld(freshRack(), bumpers);
        ballX = 0;
        cam.y = CAM_START;
        cam.z = CAM_Z0;
        confirmOpen = false;
        overInfo = null;
        card = null;
        chip = null;
        setPhase('ready');
        ctx.setBusy(true);
        sound.ui.open();
      }

      function setPhase(p) {
        phase = p;
        phaseT = 0;
        if (p === 'ready') readyAt = performance.now();
        invalidate();
      }

      function goSetup() {
        stopRumble(0.1);
        game = null;
        world = null;
        confirmOpen = false;
        overInfo = null;
        card = null;
        chip = null;
        gest = null;
        setPhase('setup');
        ctx.setBusy(true);
      }

      /** Rolls the held ball. Shared by the flick and the test hook. */
      function bowl(speed, angle, hook) {
        if (phase !== 'ready' || !world) return false;
        world.bumpers = bumpers;
        throwBall(world, ballX, speed, angle, hook);
        speedShown = speed;
        acc = 0;
        soundBudget = 0;
        startRumble();
        sound.noise({ dur: 0.12, vol: 0.12, type: 'lowpass', freq: 500, q: 0.7 });
        setPhase('rolling');
        return true;
      }

      function finishBall() {
        stopRumble(0.25);
        const p = game.players[game.cur];
        const before = turnState(p.rolls);
        const standingBefore = world.pins.length;
        const left = keepStanding(world.pins);
        const down = standingBefore - left.length;
        p.rolls.push(down);
        const after = turnState(p.rolls);
        const cleared = left.length === 0;
        const color = COLORS[p.color];
        card = null;
        chip = null;
        if (cleared && before.fresh) {
          game.streak[game.cur]++;
          const n = game.streak[game.cur];
          card = { kind: 'strike', text: n >= 3 ? 'Tri zaredom!' : n === 2 ? 'Opet sve!' : 'Sve odjednom!', color };
          // Strike: four quick knocks on hollow maple (the voice's note), and a shimmer.
          [0, 2, 4, 7].forEach((st, i) => sound.chime(sound.penta(st, 67), { vol: 0.2, when: i * 0.07 }));
          sound.fx.sparkle({ vol: 0.05, when: 0.25, dur: 0.6 });
        } else if (cleared) {
          game.streak[game.cur] = 0;
          card = { kind: 'spare', text: 'Sve srušeno!', color };
          [2, 4, 7].forEach((st, i) => sound.chime(sound.penta(st, 67), { vol: 0.18, when: i * 0.08 })); // spare: three knocks
        } else {
          if (before.fresh) game.streak[game.cur] = 0;
          if (down === 0) chip = { text: world.ball.st === 'gutter' || ballWentGutter ? 'U kanal' : 'Promašaj', big: false };
          else chip = { text: String(down), sub: down === 1 ? 'čunj' : down < 5 ? 'čunja' : 'čunjeva', big: true };
          if (down > 0) sound.ui.score(down);
        }
        game.shownTs = before;
        game.nextFresh = after.done || after.frame !== before.frame || after.fresh;
        game.playerDone = after.done || after.frame !== before.frame;
        game.left = left;
        setPhase('result');
      }

      let ballWentGutter = false;

      function nextBall() {
        const n = game.players.length;
        if (game.playerDone) {
          let next = game.cur;
          for (let k = 1; k <= n; k++) {
            const c = (game.cur + k) % n;
            if (!turnState(game.players[c].rolls).done) {
              next = c;
              break;
            }
          }
          if (turnState(game.players[next].rolls).done) {
            gameOver();
            return;
          }
          game.cur = next;
        }
        resetFrom = { y: cam.y, z: cam.z };
        game.pendingRack = game.nextFresh ? freshRack() : game.left;
        setPhase('reset');
      }

      function gameOver() {
        const totals = game.players.map((p) => scoreSheet(p.rolls).total);
        const top = Math.max(...totals);
        let bestIdx = totals.indexOf(top);
        let newBest = false;
        if (!best || top > best.score) {
          best = { score: top, name: game.players[bestIdx].name };
          store.set('best', best);
          newBest = top > 0;
        }
        overInfo = { totals, top, newBest };
        setPhase('over');
        ctx.setBusy(false);
        sound.ui.win();
      }

      // ---------------------------------------------------- update --

      function update(dt) {
        phaseT += dt;
        if (chip) chip.t = (chip.t || 0) + dt;
        if (phase === 'rolling') {
          acc += dt;
          soundBudget = Math.min(8, soundBudget + dt * 90);
          let steps = 0;
          while (acc >= STEP && steps < 24) {
            acc -= STEP;
            steps++;
            clearEv();
            stepWorld(world, STEP, ev);
            if (ev.gutter) ballWentGutter = true;
            clatter(ev);
          }
          if (steps === 24) acc = 0;
          const b = world.ball;
          // The camera rides behind the ball, then waits at the pins.
          const target = clamp(b.y - CAM_BACK, CAM_START, CAM_END);
          cam.y += (target - cam.y) * Math.min(1, dt * 9);
          cam.z = camZFor(cam.y);
          if (rumble) {
            const sp = Math.hypot(b.vx, b.vy);
            const onLane = b.st === 'lane' || b.st === 'gutter';
            const away = clamp01(1 - b.y / 26);
            const wobble = 1 + 0.22 * Math.sin(b.roll * 1.0);
            const vol = onLane ? 0.5 * clamp01(sp / 6) * away * away * wobble : 0;
            setRumble(vol, b.st === 'gutter' ? 140 : 200 + sp * 12);
            if (b.st === 'pit' || b.st === 'rest') stopRumble(0.2);
          }
          const doneEarly = world.pitAt >= 0 && world.t - world.pitAt > 4;
          if (settled(world) || doneEarly || world.t > 16) finishBall();
        } else if (phase === 'result') {
          const hold = card ? (card.kind === 'strike' ? 2.0 : 1.7) : 1.15;
          if (phaseT >= hold) nextBall();
        } else if (phase === 'reset') {
          const t = easeInOut(clamp01(phaseT / 0.8));
          cam.y = resetFrom.y + (CAM_START - resetFrom.y) * t;
          cam.z = camZFor(cam.y);
          if (phaseT >= 0.45 && world.pins !== game.pendingRack) {
            world = newWorld(game.pendingRack, bumpers);
            ballWentGutter = false;
          }
          if (phaseT >= 0.85) {
            ballX = clamp(ballX, -BALL_LIM, BALL_LIM);
            chip = null;
            setPhase('ready');
          }
        }
      }

      function camZFor(y) {
        const t = clamp01((y - 4) / (CAM_END - 4));
        return CAM_Z0 + (CAM_Z1 - CAM_Z0) * (t * t * (3 - 2 * t));
      }

      // ------------------------------------------------------ loop --

      function invalidate() {
        if (raf || !W || document.hidden) return;
        lastNow = performance.now();
        raf = requestAnimationFrame(frame);
      }

      function animating(now) {
        if (phase === 'rolling' || phase === 'result' || phase === 'reset') return true;
        if (phase === 'ready' && now - readyAt < 6000) return true;
        if (phase === 'over' && phaseT < 0.6) return true;
        return false;
      }

      function frame(now) {
        raf = 0;
        const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
        lastNow = now;
        update(dt);
        draw(now);
        // update() may already have asked for the next frame: never run two loops.
        if (!raf && !document.hidden && animating(now)) raf = requestAnimationFrame(frame);
      }

      // ---------------------------------------------- projection --

      let PX = 0;
      let PY = 0;
      let PK = 0;
      function proj(x, y, z) {
        const d = Math.max(0.12, y - cam.y);
        PK = F / d;
        PX = CX + x * PK;
        PY = HZ + (cam.z - z) * PK;
      }

      /** A flat rectangle on the lane at height z, cut at the camera's near plane. */
      function planeRect(x0, x1, y0, y1, z = 0) {
        const yn = cam.y + NEAR;
        if (y1 <= yn) return;
        if (y0 < yn) y0 = yn;
        proj(x0, y0, z);
        g.moveTo(PX, PY);
        proj(x1, y0, z);
        g.lineTo(PX, PY);
        proj(x1, y1, z);
        g.lineTo(PX, PY);
        proj(x0, y1, z);
        g.lineTo(PX, PY);
        g.closePath();
      }

      /** A wall running down the lane at x. */
      function wallX(x, y0, y1, z0, z1) {
        const yn = cam.y + NEAR;
        if (y1 <= yn) return;
        if (y0 < yn) y0 = yn;
        proj(x, y0, z0);
        g.moveTo(PX, PY);
        proj(x, y1, z0);
        g.lineTo(PX, PY);
        proj(x, y1, z1);
        g.lineTo(PX, PY);
        proj(x, y0, z1);
        g.lineTo(PX, PY);
        g.closePath();
      }

      /** A wall across the lane at y, facing the camera. */
      function wallY(y, x0, x1, z0, z1) {
        if (y <= cam.y + NEAR) return;
        proj(x0, y, z0);
        const ax = PX;
        const ay = PY;
        proj(x1, y, z1);
        g.rect(ax, PY, PX - ax, ay - PY);
      }

      function fillPath(color, build) {
        g.fillStyle = color;
        g.beginPath();
        build();
        g.fill();
      }

      // ----------------------------------------------------- lane --

      const BOARDS = 39;
      const BW = (LANE.half * 2) / BOARDS;
      const boardTone = [];
      const joints = [];
      {
        let s = 7;
        const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
        for (let i = 0; i < BOARDS; i++) {
          boardTone.push(Math.floor(rnd() * 3));
          let y = 0.6 + rnd() * 3;
          while (y < LANE.headY - 1.2) {
            joints.push(i, y);
            y += 3.5 + rnd() * 5;
          }
        }
      }
      const boardX = (k) => LANE.half - (k - 0.5) * BW; // board k counted from the right, 1-39

      function drawLane() {
        const L = LANE;
        const yn = cam.y + NEAR;
        g.fillStyle = C.bg;
        g.fillRect(0, 0, DW, DH);
        // Floor either side, the far wall and the masking unit above the pins.
        fillPath(C.floor, () => planeRect(-9, 9, yn, L.pitEnd, 0));
        fillPath(C.wall, () => wallY(L.pitEnd, -9, 9, -0.6, 5));
        fillPath(C.mask, () => wallY(L.pitEnd - 0.01, -1.25, 1.25, 0.62, 1.16));
        fillPath(C.maskEdge, () => wallY(L.pitEnd - 0.01, -1.25, 1.25, 0.62, 0.68));
        fillPath(C.gold, () => wallY(L.pitEnd - 0.01, -1.25, 1.25, 0.88, 0.94));
        fillPath(C.coral, () => wallY(L.pitEnd - 0.01, -1.25, 1.25, 0.82, 0.855));
        // The pit, and anything that fell in it.
        fillPath(C.pit, () => planeRect(-L.gutterOut - 0.04, L.gutterOut + 0.04, L.deckEnd, L.pitEnd, 0));
        fillPath(C.curtain, () => wallY(L.pitEnd - 0.02, -L.gutterOut - 0.04, L.gutterOut + 0.04, 0, 0.62));
        if (world && world.ball.st !== 'held' && world.ball.y > L.deckEnd) drawBall(world.ball);
        // Cappings, gutters, then the boards.
        fillPath(C.cap, () => {
          planeRect(-L.gutterOut - 0.05, -L.gutterOut, yn, L.deckEnd);
          planeRect(L.gutterOut, L.gutterOut + 0.05, yn, L.deckEnd);
        });
        fillPath(C.gutter, () => {
          planeRect(-L.gutterOut, -L.half, yn, L.deckEnd);
          planeRect(L.half, L.gutterOut, yn, L.deckEnd);
        });
        fillPath(C.gutterIn, () => {
          planeRect(-GUTTER_MID - 0.05, -GUTTER_MID + 0.05, yn, L.deckEnd);
          planeRect(GUTTER_MID - 0.05, GUTTER_MID + 0.05, yn, L.deckEnd);
        });
        for (let t = 0; t < 3; t++) {
          fillPath(C.wood[t], () => {
            for (let k = 1; k <= BOARDS; k++) {
              if (boardTone[k - 1] !== t) continue;
              const x = boardX(k);
              planeRect(x - BW / 2, x + BW / 2, 0, L.deckEnd);
            }
          });
        }
        if (yn < 0) {
          for (let t = 0; t < 2; t++) {
            fillPath(C.approach[t], () => {
              for (let k = 1; k <= BOARDS; k++) {
                if (k % 2 !== t) continue;
                const x = boardX(k);
                planeRect(x - BW / 2, x + BW / 2, -4, 0);
              }
            });
          }
          fillPath(C.approach[0], () => {
            planeRect(-L.gutterOut - 0.05, -L.half, -4, 0);
            planeRect(L.half, L.gutterOut + 0.05, -4, 0);
          });
        }
        // The pin deck is lighter maple.
        fillPath(C.deck, () => planeRect(-L.half, L.half, L.headY - 0.32, L.deckEnd));
        // Board joints: short lines across single boards.
        g.strokeStyle = C.joint;
        g.lineWidth = 1;
        g.beginPath();
        for (let i = 0; i < joints.length; i += 2) {
          const y = joints[i + 1];
          if (y < yn || y - cam.y > 15) continue;
          const x = boardX(joints[i] + 1);
          proj(x - BW / 2, y, 0);
          g.moveTo(PX, PY);
          proj(x + BW / 2, y, 0);
          g.lineTo(PX, PY);
        }
        g.stroke();
        // Foul line, range dots and arrows.
        fillPath(C.foul, () => planeRect(-L.gutterOut - 0.05, L.gutterOut + 0.05, -0.012, 0.012));
        fillPath(C.arrow, () => {
          for (const k of [3, 5, 8, 11, 14, 26, 29, 32, 35, 37]) {
            const x = boardX(k);
            planeRect(x - 0.012, x + 0.012, 2.12, 2.16);
          }
          for (const k of [5, 10, 15, 20, 25, 30, 35]) {
            const x = boardX(k);
            const y0 = 4.57 + Math.abs(20 - k) * 0.025;
            if (y0 < yn) continue;
            proj(x - 0.024, y0, 0);
            g.moveTo(PX, PY);
            proj(x + 0.024, y0, 0);
            g.lineTo(PX, PY);
            proj(x, y0 + 0.36, 0);
            g.lineTo(PX, PY);
            g.closePath();
          }
        });
        fillPath(C.spot, () => {
          for (const [x, dy] of SPOTS) planeRect(x - 0.022, x + 0.022, L.headY + dy - 0.022, L.headY + dy + 0.022);
        });
        // Kickback walls beside the deck.
        fillPath(C.kick, () => {
          wallX(-L.gutterOut, L.headY - 0.6, L.pitEnd, 0, 0.5);
          wallX(L.gutterOut, L.headY - 0.6, L.pitEnd, 0, 0.5);
        });
        fillPath(C.gold, () => {
          wallX(-L.gutterOut, L.headY - 0.6, L.pitEnd, 0.3, 0.36);
          wallX(L.gutterOut, L.headY - 0.6, L.pitEnd, 0.3, 0.36);
        });
        if (bumpers) {
          const bx = L.half + 0.02;
          const end = L.headY - 0.95;
          fillPath(C.bumperSide, () => {
            wallX(-bx, -4, end, 0, 0.08);
            wallX(bx, -4, end, 0, 0.08);
          });
          fillPath(C.bumper, () => {
            planeRect(-bx - 0.05, -bx, -4, end, 0.08);
            planeRect(bx, bx + 0.05, -4, end, 0.08);
          });
        }
      }

      // ------------------------------------------------- pins, ball --

      const SPR_PX = 600; // sprite pixels per metre
      const SPR_LEN = Math.round(0.381 * SPR_PX);
      const SPR_H = Math.round(0.13 * SPR_PX);

      /** The pin from the side, lying along x with its base at x=0: painted once. */
      function paintPin() {
        const c = document.createElement('canvas');
        const pad = 3;
        c.width = SPR_LEN + pad * 2;
        c.height = SPR_H + pad * 2;
        const q = c.getContext('2d');
        q.translate(pad, pad + SPR_H / 2);
        // (height m, radius m) along a regulation pin
        const prof = [
          [0, 0.026],
          [0.02, 0.036],
          [0.06, 0.052],
          [0.114, 0.0605],
          [0.17, 0.053],
          [0.215, 0.036],
          [0.25, 0.024],
          [0.28, 0.026],
          [0.315, 0.0315],
          [0.345, 0.029],
          [0.368, 0.019],
          [0.381, 0],
        ];
        const pts = [];
        for (let i = 0; i < prof.length - 1; i++) {
          const p0 = prof[Math.max(0, i - 1)];
          const p1 = prof[i];
          const p2 = prof[i + 1];
          const p3 = prof[Math.min(prof.length - 1, i + 2)];
          for (let s = 0; s < 6; s++) {
            const t = s / 6;
            const t2 = t * t;
            const t3 = t2 * t;
            const cr = (a, b, c2, d) => 0.5 * (2 * b + (-a + c2) * t + (2 * a - 5 * b + 4 * c2 - d) * t2 + (-a + 3 * b - 3 * c2 + d) * t3);
            pts.push([cr(p0[0], p1[0], p2[0], p3[0]) * SPR_PX, Math.max(0, cr(p0[1], p1[1], p2[1], p3[1])) * SPR_PX]);
          }
        }
        pts.push([0.381 * SPR_PX, 0]);
        const outline = () => {
          q.beginPath();
          q.moveTo(0, -pts[0][1]);
          for (const [x, r] of pts) q.lineTo(x, -r);
          for (let i = pts.length - 1; i >= 0; i--) q.lineTo(pts[i][0], pts[i][1]);
          q.closePath();
        };
        outline();
        q.fillStyle = C.pin;
        q.fill();
        q.save();
        outline();
        q.clip();
        q.fillStyle = C.pinShade;
        q.fillRect(0, 0.016 * SPR_PX, SPR_LEN, SPR_H);
        q.fillStyle = C.pinStripe;
        q.fillRect(0.243 * SPR_PX, -SPR_H, 0.012 * SPR_PX, SPR_H * 2);
        q.fillRect(0.266 * SPR_PX, -SPR_H, 0.012 * SPR_PX, SPR_H * 2);
        q.restore();
        outline();
        q.strokeStyle = C.pinLine;
        q.lineWidth = 2.5;
        q.lineJoin = 'round';
        q.stroke();
        return { c, pad };
      }

      /** One pin, standing, falling or lying, projected from its base and its head. */
      function drawPin(p, alpha) {
        if (p.pit) return;
        const z0 = p.gutter ? -0.05 : 0;
        let tilt = p.tilt;
        let dir = p.dir;
        if (p.st === 'up' && p.wob) {
          tilt = p.wob * Math.sin(p.wobT * 22);
          dir = p.wobDir;
        }
        const s = Math.sin(tilt) * LANE.pinLen;
        const hx = p.x + Math.cos(dir) * s;
        const hy = p.y + Math.sin(dir) * s;
        const hz = z0 + Math.cos(tilt) * LANE.pinLen;
        if (Math.min(p.y, hy) < cam.y + NEAR + 0.2) return;
        proj(p.x, p.y, z0);
        const bx = PX;
        const by = PY;
        const bk = PK;
        proj(hx, hy, hz);
        let ux = (PX - bx) / (0.381 * SPR_PX);
        let uy = (PY - by) / (0.381 * SPR_PX);
        const ul = Math.hypot(ux, uy) || 1e-6;
        const wk = ((bk + PK) / 2) / SPR_PX;
        let vx = (-uy / ul) * wk;
        let vy = (ux / ul) * wk;
        if (p.st === 'up' || Math.abs(ux) < 1e-4) {
          // keep the light side on the right
          if (vx < 0) {
            vx = -vx;
            vy = -vy;
          }
        }
        if (p.st === 'up' && !p.gutter) {
          g.fillStyle = C.shadow;
          g.beginPath();
          g.ellipse(bx + 0.02 * bk, by, 0.07 * bk, Math.max(1, 0.07 * bk * (cam.z / (p.y - cam.y))), 0, 0, Math.PI * 2);
          g.fill();
        }
        g.save();
        if (alpha < 1) g.globalAlpha = alpha;
        g.transform(ux, uy, vx, vy, bx, by);
        g.drawImage(pinSprite.c, -pinSprite.pad, -pinSprite.pad - SPR_H / 2);
        g.restore();
      }

      function drawBall(b) {
        const col = game ? COLORS[game.players[game.cur].color] : COLORS[0];
        let z = LANE.ballR;
        let x = b.x;
        if (b.st === 'gutter') z -= 0.05;
        if (b.st === 'pit' || b.st === 'rest') z -= 0.4 * b.drop + (b.st === 'rest' ? 0.4 : 0);
        if (b.st === 'held') x = ballX;
        const y = b.st === 'held' ? 0 : b.y;
        if (y - cam.y < NEAR + 0.1) return;
        proj(x, y, z);
        const cx = PX;
        const cy = PY;
        const r = LANE.ballR * PK;
        if (b.st !== 'pit' && b.st !== 'rest') {
          proj(x, y, b.st === 'gutter' ? -0.05 : 0);
          g.fillStyle = 'rgba(40, 20, 6, 0.3)';
          g.beginPath();
          g.ellipse(cx + r * 0.12, PY, r * 0.95, Math.max(1.5, r * 0.95 * (cam.z / (y - cam.y))), 0, 0, Math.PI * 2);
          g.fill();
        }
        g.save();
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.fillStyle = col.main;
        g.fill();
        g.clip();
        g.fillStyle = col.dark;
        g.beginPath();
        g.arc(cx + r * 0.42, cy + r * 0.42, r * 1.02, 0, Math.PI * 2);
        g.fill();
        // Finger holes roll up and over as the ball travels.
        const a0 = 0.55 + (b.st === 'held' ? 0 : b.roll);
        g.fillStyle = '#10142a';
        for (const [da, dx] of [
          [0, 0],
          [0.62, -0.2],
          [0.62, 0.2],
        ]) {
          const a = a0 + da;
          const c = Math.cos(a);
          if (c < 0.12) continue;
          const hr = r * (da ? 0.13 : 0.16);
          g.beginPath();
          g.ellipse(cx + dx * r * c, cy - Math.sin(a) * r * 0.82, hr, hr * c, 0, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = 'rgba(255, 255, 255, 0.28)';
        g.beginPath();
        g.ellipse(cx - r * 0.42, cy - r * 0.45, r * 0.22, r * 0.14, -0.6, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }

      const drawList = [];
      function drawObjects(fadeDown) {
        drawList.length = 0;
        for (const p of world.pins) if (!p.pit) drawList.push(p);
        const b = world.ball;
        const ballOnDeck = b.st === 'held' || b.y <= LANE.deckEnd;
        if (ballOnDeck) drawList.push(b);
        drawList.sort((p, q) => (q.st === 'held' ? 0 : q.y) - (p.st === 'held' ? 0 : p.y));
        for (const o of drawList) {
          if (o.isPin) drawPin(o, o.st === 'up' && !o.gutter ? 1 : fadeDown);
          else drawBall(o);
        }
      }

      // ------------------------------------------------------- text --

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

      /** A canvas painted once per key, at the screen's real pixel density. */
      function cached(slot, key, w, h, paint) {
        const px = dpr * scale;
        let c = caches.get(slot);
        if (!c || c.key !== key || c.px !== px) {
          const cv = c ? c.cv : document.createElement('canvas');
          cv.width = Math.ceil(w * px);
          cv.height = Math.ceil(h * px);
          const q = cv.getContext('2d');
          q.setTransform(px, 0, 0, px, 0, 0);
          q.clearRect(0, 0, w, h);
          paint(q);
          c = { cv, key, px, w, h };
          caches.set(slot, c);
        }
        return c;
      }

      function blit(c, x, y) {
        g.drawImage(c.cv, x, y, c.w, c.h);
      }

      function hit(id, x, y, w, h, data) {
        hits.push({ id, x, y, w, h, data });
      }

      // ------------------------------------------------ score sheet --

      const STRIP = { x: 80, y: 10, w: 796, h: 66, tag: 112, fw: 57, tenth: 85, tot: 86 };

      function paintStrip(q, pl, highlight) {
        const S = STRIP;
        const col = COLORS[pl.color];
        const sheet = scoreSheet(pl.rolls);
        q.fillStyle = C.paper;
        rrect(q, 0, 0, S.w, S.h, 10);
        q.fill();
        q.save();
        rrect(q, 0, 0, S.w, S.h, 10);
        q.clip();
        q.fillStyle = col.main;
        q.fillRect(0, 0, S.tag, S.h);
        text(q, pl.name, S.tag / 2, S.h / 2 + 1, pl.name.length > 6 ? 20 : 24, col.ink, 600);
        q.fillStyle = C.ink;
        q.fillRect(S.w - S.tot, 0, S.tot, S.h);
        q.restore();
        for (let f = 0; f < 10; f++) {
          const x = S.tag + f * S.fw;
          const w = f === 9 ? S.tenth : S.fw;
          const fr = sheet.frames[f];
          if (f === highlight) {
            q.fillStyle = col.main;
            q.globalAlpha = 0.18;
            q.fillRect(x, 0, w, S.h);
            q.globalAlpha = 1;
            q.fillStyle = col.main;
            q.fillRect(x, S.h - 5, w, 5);
          }
          const boxes = f === 9 ? 3 : 2;
          const bw = f === 9 ? 25 : 23;
          for (let k = 0; k < boxes; k++) {
            const bx = x + w - (boxes - k) * bw;
            const m = fr.marks[k];
            const outlined = f === 9 || k === 1;
            if (outlined) {
              q.strokeStyle = C.grid;
              q.lineWidth = 1.5;
              q.strokeRect(bx + 0.75, 0.75, bw - 1.5, 25);
            }
            if (m === 'X') {
              q.fillStyle = C.ink;
              q.fillRect(bx + 2, 2, bw - 4, 22.5);
              text(q, 'X', bx + bw / 2, 14, 17, C.paper, 600);
            } else if (m === '/') {
              q.fillStyle = C.ink;
              q.beginPath();
              q.moveTo(bx + 2, 24.5);
              q.lineTo(bx + bw - 2, 2);
              q.lineTo(bx + bw - 2, 24.5);
              q.closePath();
              q.fill();
            } else if (m) {
              text(q, m, bx + bw / 2, 14, 17, C.ink, 600);
            }
          }
          if (fr.total !== null) text(q, String(fr.total), x + w / 2, 46, 22, C.ink, 600);
          if (f > 0) {
            q.fillStyle = C.grid;
            q.fillRect(x - 1, 0, 2, S.h);
          }
        }
        text(q, 'UKUPNO', S.w - S.tot / 2, 14, 11, 'rgba(244, 246, 251, 0.6)', 600);
        text(q, String(sheet.total), S.w - S.tot / 2, 42, 28, C.white, 600);
      }

      function drawStrip() {
        const pl = game.players[game.cur];
        const ts = turnState(pl.rolls);
        const hl = ts.done ? -1 : ts.frame;
        const key = `${game.cur}|${pl.name}|${pl.color}|${pl.rolls.join(',')}|${hl}`;
        blit(cached('strip', key, STRIP.w, STRIP.h, (q) => paintStrip(q, pl, hl)), STRIP.x, STRIP.y);
      }

      function drawPlayers() {
        const n = game.players.length;
        const key = `${game.cur}|${game.players.map((p) => `${p.name}:${p.color}:${scoreSheet(p.rolls).total}`).join('|')}`;
        const rowH = 46;
        const c = cached('players', key, 166, n * (rowH + 6), (q) => {
          game.players.forEach((p, i) => {
            const col = COLORS[p.color];
            const y = i * (rowH + 6);
            const on = i === game.cur;
            q.fillStyle = on ? col.main : C.panel;
            rrect(q, 0, y, 166, rowH, 10);
            q.fill();
            if (!on) {
              q.fillStyle = col.main;
              rrect(q, 0, y, 8, rowH, [10, 0, 0, 10]);
              q.fill();
            }
            const ink = on ? col.ink : C.white;
            text(q, p.name, 20, y + rowH / 2 + 1, 19, ink, 600, 'left');
            text(q, String(scoreSheet(p.rolls).total), 152, y + rowH / 2 + 1, 22, ink, 600, 'right');
          });
        });
        blit(c, 12, 92);
      }

      function drawSide() {
        const pl = game.players[game.cur];
        const ts = phase === 'result' && game.shownTs ? game.shownTs : turnState(pl.rolls);
        const standing = new Set(world.pins.filter(isStanding).map((p) => p.n));
        const showStanding = phase === 'rolling' || phase === 'result' || phase === 'ready' || (phase === 'reset' && world.pins === game.pendingRack);
        const key = `${ts.frame}|${ts.ball}|${ts.done}|${[...standing].sort((a, b) => a - b).join('')}|${showStanding}`;
        const c = cached('side', key, 128, 150, (q) => {
          q.fillStyle = C.panel;
          rrect(q, 0, 0, 128, 150, 12);
          q.fill();
          const frameNo = Math.min(10, ts.frame + 1);
          text(q, `RUNDA ${frameNo}`, 64, 22, 15, C.white, 600);
          text(q, ts.done ? 'Gotovo' : `${ts.ball + 1}. bacanje`, 64, 42, 14, C.dim, 400);
          const rows = [
            [7, 8, 9, 10],
            [4, 5, 6],
            [2, 3],
            [1],
          ];
          rows.forEach((row, ri) => {
            row.forEach((n, i) => {
              const x = 64 + (i - (row.length - 1) / 2) * 24;
              const y = 70 + ri * 21;
              q.beginPath();
              q.arc(x, y, 8, 0, Math.PI * 2);
              if (standing.has(n)) {
                q.fillStyle = C.white;
                q.fill();
              } else {
                q.strokeStyle = 'rgba(244, 246, 251, 0.35)';
                q.lineWidth = 2;
                q.stroke();
              }
            });
          });
        });
        blit(c, 884, 92);
        // Bumpers switch
        const on = bumpers;
        const by = 254;
        const press = pressed === 'bumpers';
        g.fillStyle = press ? C.panel2 : C.panel;
        rrect(g, 884, by, 128, 76, 12);
        g.fill();
        text(g, 'Ograde', 948, by + 22, 15, C.white, 600);
        drawSwitch(948 - 26, by + 38, 52, 28, on);
        hit('bumpers', 884, by, 128, 76);
      }

      /** An on/off switch: x, y is its top-left corner. */
      function drawSwitch(x, y, w, h, on) {
        g.fillStyle = on ? C.gold : 'rgba(244, 246, 251, 0.22)';
        rrect(g, x, y, w, h, h / 2);
        g.fill();
        g.fillStyle = on ? C.ink : C.white;
        g.beginPath();
        g.arc(on ? x + w - h / 2 : x + h / 2, y + h / 2, h / 2 - 4, 0, Math.PI * 2);
        g.fill();
      }

      function drawHint(now) {
        if (phase !== 'ready' || gest) return;
        const t = (now - readyAt) / 1000;
        // Chevrons on the lane ahead of the ball.
        const a = t < 6 ? 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 4)) : 0.4;
        g.fillStyle = `rgba(255, 255, 255, ${a.toFixed(3)})`;
        g.beginPath();
        for (let i = 0; i < 3; i++) {
          const y = 0.75 + i * 0.42;
          const s = 0.075;
          proj(ballX - s, y, 0);
          g.moveTo(PX, PY);
          proj(ballX, y + 0.16, 0);
          g.lineTo(PX, PY);
          proj(ballX + s, y, 0);
          g.lineTo(PX, PY);
          proj(ballX + s, y + 0.06, 0);
          g.lineTo(PX, PY);
          proj(ballX, y + 0.22, 0);
          g.lineTo(PX, PY);
          proj(ballX - s, y + 0.06, 0);
          g.lineTo(PX, PY);
          g.closePath();
        }
        g.fill();
        const msg = 'Pomjeri kuglu da naciljaš, pa zamahni prema gore';
        g.font = font(600, 19);
        const w = g.measureText(msg).width + 44;
        g.fillStyle = C.panel;
        rrect(g, CX - w / 2, 548, w, 40, 20);
        g.fill();
        text(g, msg, CX, 569, 19, C.white, 600);
      }

      function drawFlick() {
        if (!gest || gest.mode !== 'flick' || gest.pts.length < 2) return;
        g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        g.lineWidth = 8;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        gest.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.stroke();
      }

      function drawChip() {
        if (phase === 'rolling' && world.ball.st !== 'held') {
          const kmh = Math.round(speedShown * 3.6);
          g.fillStyle = C.panel;
          rrect(g, 884, 340, 128, 46, 12);
          g.fill();
          text(g, `${kmh}`, 930, 364, 24, C.white, 600, 'right');
          text(g, 'km/h', 938, 365, 15, C.dim, 400, 'left');
        }
        if (!chip || phase !== 'result') return;
        const t = clamp01((chip.t || 0) / 0.18);
        const y = 96 - (1 - easeOut(t)) * 20;
        const col = COLORS[game.players[game.cur].color];
        g.globalAlpha = t;
        if (chip.big) {
          g.fillStyle = col.main;
          rrect(g, CX - 82, y, 164, 64, 14);
          g.fill();
          text(g, chip.text, CX - 14, y + 33, 40, col.ink, 600, 'right');
          text(g, chip.sub, CX - 4, y + 35, 20, col.ink, 600, 'left');
        } else {
          g.fillStyle = C.panel;
          rrect(g, CX - 90, y, 180, 54, 14);
          g.fill();
          text(g, chip.text, CX, y + 28, 26, C.white, 600);
        }
        g.globalAlpha = 1;
      }

      /** The big slanted title band for a strike or a spare. */
      function drawCard() {
        if (!card || phase !== 'result') return;
        const hold = card.kind === 'strike' ? 2.0 : 1.7;
        const tIn = easeOut(clamp01(phaseT / 0.22));
        const tOut = clamp01((phaseT - (hold - 0.25)) / 0.25);
        const shift = (1 - tIn) * -1100 + tOut * tOut * 1100;
        const strike = card.kind === 'strike';
        const cy = 300;
        const h = strike ? 120 : 96;
        const sk = 40;
        g.save();
        g.translate(shift, 0);
        g.fillStyle = C.ink;
        g.beginPath();
        g.moveTo(-60 + sk, cy - h / 2 - 14);
        g.lineTo(DW + 60 + sk, cy - h / 2 - 14);
        g.lineTo(DW + 60 - sk, cy + h / 2 + 14);
        g.lineTo(-60 - sk, cy + h / 2 + 14);
        g.closePath();
        g.fill();
        g.fillStyle = card.color.main;
        g.beginPath();
        g.moveTo(-60 + sk, cy - h / 2);
        g.lineTo(DW + 60 + sk, cy - h / 2);
        g.lineTo(DW + 60 - sk, cy + h / 2);
        g.lineTo(-60 - sk, cy + h / 2);
        g.closePath();
        g.fill();
        g.fillStyle = strike ? C.gold : C.white;
        g.fillRect(-60, cy + h / 2 + 14, DW + 120, 8);
        if (card.color.main === C.gold) {
          g.fillStyle = C.white;
          g.fillRect(-60, cy + h / 2 + 14, DW + 120, 8);
        }
        g.translate(CX, cy + 4);
        g.transform(1, 0, -0.2, 1, 0, 0);
        const size = strike ? 96 : 76;
        text(g, card.text.toUpperCase(), 0, 0, size, card.color.ink, 600);
        g.restore();
      }

      function drawConfirm() {
        g.fillStyle = 'rgba(6, 10, 26, 0.72)';
        g.fillRect(0, 0, DW, DH);
        g.fillStyle = C.panel;
        rrect(g, CX - 230, 190, 460, 220, 20);
        g.fill();
        text(g, 'Napustiti igru?', CX, 248, 30, C.white, 600);
        text(g, 'Rezultati se neće sačuvati.', CX, 288, 18, C.dim, 400);
        button('keep', CX - 210, 326, 200, 64, 'Igraj dalje', C.gold, C.ink);
        button('leave', CX + 10, 326, 200, 64, 'Izađi', C.panel2, C.white);
      }

      function button(id, x, y, w, h, label, bg, ink, size = 22) {
        const p = pressed === id;
        const k = p ? 0.96 : 1;
        const bw = w * k;
        const bh = h * k;
        g.fillStyle = bg;
        rrect(g, x + (w - bw) / 2, y + (h - bh) / 2, bw, bh, Math.min(18, bh / 2));
        g.fill();
        text(g, label, x + w / 2, y + h / 2 + 1, size * k, ink, 600);
        hit(id, x, y, w, h);
      }

      function drawOver() {
        const a = easeOut(clamp01(phaseT / 0.4));
        g.globalAlpha = a;
        g.fillStyle = 'rgba(6, 10, 26, 0.6)';
        g.fillRect(0, 0, DW, DH);
        const n = game.players.length;
        const ph = 170 + n * 58 + 90;
        const py = (DH - ph) / 2 + (1 - a) * 16;
        g.fillStyle = C.panel;
        rrect(g, CX - 280, py, 560, ph, 20);
        g.fill();
        text(g, n > 1 ? 'Konačni rezultati' : 'Kraj igre', CX, py + 44, 30, C.white, 600);
        if (overInfo.newBest) text(g, `Novi rekord: ${overInfo.top}`, CX, py + 82, 20, C.gold, 600);
        else if (best) text(g, `Rekord: ${best.score}, ${best.name}`, CX, py + 82, 18, C.dim, 400);
        const order = game.players.map((p, i) => i).sort((i, j) => overInfo.totals[j] - overInfo.totals[i]);
        order.forEach((i, r) => {
          const p = game.players[i];
          const col = COLORS[p.color];
          const y = py + 116 + r * 58;
          const top = overInfo.totals[i] === overInfo.top && n > 1;
          g.fillStyle = top ? col.main : C.panel2;
          rrect(g, CX - 240, y, 480, 48, 12);
          g.fill();
          if (!top) {
            g.fillStyle = col.main;
            rrect(g, CX - 240, y, 10, 48, [12, 0, 0, 12]);
            g.fill();
          }
          const ink = top ? col.ink : C.white;
          text(g, `${r + 1}`, CX - 214, y + 25, 20, ink, 600, 'left');
          text(g, p.name, CX - 180, y + 25, 22, ink, 600, 'left');
          text(g, String(overInfo.totals[i]), CX + 220, y + 25, 26, ink, 600, 'right');
        });
        const by = py + ph - 86;
        button('again', CX - 240, by, 230, 64, 'Igraj opet', C.gold, C.ink);
        button('players', CX + 10, by, 230, 64, 'Igrači', C.panel2, C.white);
        g.globalAlpha = 1;
      }

      // ------------------------------------------------------ setup --

      function setupCamera() {
        cam.y = LANE.headY - 3.4;
        cam.z = 0.55;
      }

      let setupPins = null;
      function drawSetup() {
        setupCamera();
        if (!setupPins) setupPins = newWorld(freshRack(), bumpers);
        const keepWorld = world;
        world = setupPins;
        drawLane();
        drawObjects(1);
        world = keepWorld;
        // The panel with everything to choose.
        g.fillStyle = C.bg;
        g.fillRect(0, 286, DW, DH - 286);
        g.fillStyle = C.gold;
        g.fillRect(0, 286, DW, 6);
        text(g, 'Kuglanje', 40, 330, 34, C.white, 600, 'left');
        const bestText = best ? `Rekord: ${best.score}, ${best.name}` : 'Do četiri igrača';
        text(g, bestText, 984, 332, 18, C.dim, 400, 'right');
        const n = players.length;
        const cw = 180;
        const gap = 12;
        const total = (n + (n < 4 ? 1 : 0)) * (cw + gap) - gap;
        let x = CX - total / 2;
        const y = 362;
        players.forEach((p, i) => {
          const col = COLORS[p.color];
          g.fillStyle = C.panel;
          rrect(g, x, y, cw, 104, 14);
          g.fill();
          // the ball: tap for another colour
          const bx = x + 44;
          const by = y + 52;
          g.save();
          g.beginPath();
          g.arc(bx, by, 28, 0, Math.PI * 2);
          g.fillStyle = col.main;
          g.fill();
          g.clip();
          g.fillStyle = col.dark;
          g.beginPath();
          g.arc(bx + 12, by + 12, 29, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#10142a';
          for (const [dx, dy, r] of [
            [0, -2, 4.5],
            [-6, -13, 3.6],
            [6, -13, 3.6],
          ]) {
            g.beginPath();
            g.arc(bx + dx, by + dy, r, 0, Math.PI * 2);
            g.fill();
          }
          g.restore();
          hit('color', x, y, 86, 104, i);
          // the name: tap to type another
          const nx = x + 84;
          text(g, p.name, nx, y + 44, p.name.length > 6 ? 19 : 22, C.white, 600, 'left');
          g.fillStyle = pressed === `name${i}` ? C.panel2 : 'rgba(244, 246, 251, 0.1)';
          rrect(g, nx - 4, y + 64, 86, 26, 13);
          g.fill();
          text(g, 'Promijeni', nx + 39, y + 78, 13, C.dim, 600);
          hit(`name${i}`, x + 84, y, cw - 84, 104, i);
          if (n > 1) {
            const rx = x + cw - 22;
            const ry = y + 20;
            g.fillStyle = pressed === `remove${i}` ? C.coral : 'rgba(244, 246, 251, 0.12)';
            g.beginPath();
            g.arc(rx, ry, 13, 0, Math.PI * 2);
            g.fill();
            g.strokeStyle = C.white;
            g.lineWidth = 2.5;
            g.lineCap = 'round';
            g.beginPath();
            g.moveTo(rx - 5, ry - 5);
            g.lineTo(rx + 5, ry + 5);
            g.moveTo(rx + 5, ry - 5);
            g.lineTo(rx - 5, ry + 5);
            g.stroke();
            hit(`remove${i}`, rx - 22, ry - 20, 44, 40, i);
          }
          x += cw + gap;
        });
        if (n < 4) {
          g.strokeStyle = 'rgba(244, 246, 251, 0.3)';
          g.lineWidth = 2;
          g.setLineDash([8, 7]);
          rrect(g, x + 1, y + 1, cw - 2, 102, 14);
          g.stroke();
          g.setLineDash([]);
          if (pressed === 'add') {
            g.fillStyle = C.panel;
            rrect(g, x, y, cw, 104, 14);
            g.fill();
          }
          g.strokeStyle = C.white;
          g.lineWidth = 4;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(x + cw / 2 - 12, y + 40);
          g.lineTo(x + cw / 2 + 12, y + 40);
          g.moveTo(x + cw / 2, y + 28);
          g.lineTo(x + cw / 2, y + 52);
          g.stroke();
          text(g, 'Dodaj igrača', x + cw / 2, y + 76, 18, C.dim, 600);
          hit('add', x, y, cw, 104);
        }
        // Bumpers and Bowl!
        const press = pressed === 'bumpersSetup';
        g.fillStyle = press ? C.panel2 : C.panel;
        rrect(g, 40, 490, 380, 88, 16);
        g.fill();
        text(g, 'Ograde', 66, 520, 24, C.white, 600, 'left');
        text(g, 'Bez kanala, za najmlađe', 66, 552, 16, C.dim, 400, 'left');
        drawSwitch(420 - 24 - 70, 534 - 19, 70, 38, bumpers);
        hit('bumpersSetup', 40, 490, 380, 88);
        button('bowl', 724, 486, 260, 96, 'Kreni!', C.gold, C.ink, 40);
      }

      // ----------------------------------------------- name editor --

      function openNames(i) {
        editing = i;
        draft = '';
        setPhase('names');
      }

      function closeNames(keep) {
        if (keep && editing >= 0 && editing < players.length) {
          const name = tidyName(draft.trim()).slice(0, NAME_MAX);
          if (name) players[editing].name = name;
          saveSetup();
        }
        editing = -1;
        setPhase('setup');
      }

      function drawNames() {
        g.fillStyle = C.bg;
        g.fillRect(0, 0, DW, DH);
        const p = players[editing];
        const col = COLORS[p.color];
        text(g, `Ime igrača ${editing + 1}`, CX, 40, 26, C.white, 600);
        // The name so far.
        g.fillStyle = C.paper;
        rrect(g, CX - 230, 72, 460, 66, 14);
        g.fill();
        g.fillStyle = col.main;
        rrect(g, CX - 230, 72, 14, 66, [14, 0, 0, 14]);
        g.fill();
        const shown = tidyName(draft);
        text(g, shown || p.name, CX, 106, 36, shown ? C.ink : 'rgba(20, 32, 63, 0.3)', 600);
        if (shown) {
          g.font = font(600, 36);
          const w = g.measureText(shown).width;
          g.fillStyle = col.main;
          g.fillRect(CX + w / 2 + 6, 88, 4, 36);
        }
        // Quick picks.
        const cw = 128;
        const cg = 10;
        let x = CX - (DEFAULT_NAMES.length * (cw + cg) - cg) / 2;
        for (const name of DEFAULT_NAMES) {
          const id = `pick:${name}`;
          g.fillStyle = pressed === id ? col.main : C.panel2;
          rrect(g, x, 156, cw, 52, 26);
          g.fill();
          text(g, name, x + cw / 2, 183, 21, pressed === id ? col.ink : C.white, 600);
          hit(id, x, 156, cw, 52, name);
          x += cw + cg;
        }
        // Keyboard.
        const kw = 82;
        const kh = 72;
        const kg = 8;
        const left = CX - (10 * kw + 9 * kg) / 2;
        KEY_ROWS.forEach((row, r) => {
          const y = 230 + r * (kh + kg);
          row.forEach((k, i) => {
            const id = `key:${k}`;
            const kx = left + i * (kw + kg);
            g.fillStyle = pressed === id ? C.panel2 : C.panel;
            rrect(g, kx, y, kw, kh, 12);
            g.fill();
            text(g, k, kx + kw / 2, y + kh / 2 + 1, 28, C.white, 600);
            hit(id, kx, y, kw, kh, k);
          });
        });
        const y4 = 230 + 3 * (kh + kg);
        const delX = left + 4 * (kw + kg);
        const delW = 2 * kw + kg;
        g.fillStyle = pressed === 'del' ? C.panel2 : C.panel;
        rrect(g, delX, y4, delW, kh, 12);
        g.fill();
        // a backspace glyph
        const gx = delX + delW / 2;
        const gy = y4 + kh / 2;
        g.strokeStyle = C.white;
        g.lineWidth = 3;
        g.lineJoin = 'round';
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(gx - 28, gy);
        g.lineTo(gx - 14, gy - 15);
        g.lineTo(gx + 26, gy - 15);
        g.lineTo(gx + 26, gy + 15);
        g.lineTo(gx - 14, gy + 15);
        g.closePath();
        g.moveTo(gx - 2, gy - 7);
        g.lineTo(gx + 12, gy + 7);
        g.moveTo(gx + 12, gy - 7);
        g.lineTo(gx - 2, gy + 7);
        g.stroke();
        hit('del', delX, y4, delW, kh);
        const doneX = delX + delW + kg;
        const doneW = left + 10 * kw + 9 * kg - doneX;
        button('done', doneX, y4, doneW, kh, 'Gotovo', C.gold, C.ink, 28);
      }

      // ------------------------------------------------------ draw --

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
        if (phase === 'setup') {
          drawSetup();
          return;
        }
        if (phase === 'names') {
          drawNames();
          return;
        }
        drawLane();
        let fade = 1;
        if (phase === 'reset') fade = world.pins === game.pendingRack ? 1 : 1 - clamp01(phaseT / 0.3);
        if (phase === 'reset' && world.pins === game.pendingRack && game.nextFresh) {
          // the new rack drops into place
          const t = easeOut(clamp01((phaseT - 0.45) / 0.35));
          g.save();
          g.globalAlpha = t;
          drawObjects(1);
          g.restore();
        } else if (phase === 'reset' && game.nextFresh && world.pins !== game.pendingRack) {
          g.save();
          g.globalAlpha = fade;
          drawObjects(1);
          g.restore();
        } else {
          drawObjects(fade);
        }
        drawFlick();
        drawStrip();
        drawPlayers();
        drawSide();
        drawHint(now);
        drawChip();
        drawCard();
        if (phase === 'over') drawOver();
        if (confirmOpen) drawConfirm();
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
          pointers.set(e.pointerId, { kind: 'button', id: h.id, data: h.data });
          pressed = h.id;
          invalidate();
          return;
        }
        if (phase === 'ready' && !confirmOpen && !gest && y > 200) {
          gest = { id: e.pointerId, mode: 'aim', sx: x, bx0: ballX, lowY: y, lowX: x, lowT: e.timeStamp, pts: [] };
          pointers.set(e.pointerId, { kind: 'throw' });
          invalidate();
        }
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
        if (!gest || gest.id !== e.pointerId || phase !== 'ready') return;
        if (gest.mode === 'aim') {
          if (y >= gest.lowY) {
            gest.lowY = y;
            gest.lowX = x;
            gest.lowT = e.timeStamp;
          }
          const rise = gest.lowY - y;
          if (rise < 10) ballX = clamp(gest.bx0 + (x - gest.sx) / BALL_PX, -BALL_LIM, BALL_LIM);
          if (rise > 24) {
            gest.mode = 'flick';
            gest.pts = [
              { x: gest.lowX, y: gest.lowY, t: gest.lowT },
              { x, y, t: e.timeStamp },
            ];
          }
        } else {
          gest.pts.push({ x, y, t: e.timeStamp });
          if (y < 150) {
            release(gest);
            return;
          }
        }
        invalidate();
      }

      function onUp(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (p.kind === 'button') {
          const [x, y] = local(e);
          const h = hitAt(x, y);
          const inside = h && h.id === p.id;
          pressed = null;
          if (inside) press(p.id, p.data);
          invalidate();
          return;
        }
        if (gest && gest.id === e.pointerId) {
          if (gest.mode === 'flick') {
            const [x, y] = local(e);
            const last = gest.pts[gest.pts.length - 1];
            if (last.x !== x || last.y !== y) gest.pts.push({ x, y, t: e.timeStamp });
            release(gest);
          } else {
            gest = null;
            invalidate();
          }
        }
      }

      function onCancel(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (p.kind === 'button') pressed = null;
        if (gest && gest.id === e.pointerId) gest = null;
        invalidate();
      }

      /** Turns a flick into a throw: speed from its end, aim from its line, hook from its bend. */
      function release(gs) {
        gest = null;
        const pts = gs.pts;
        const p0 = pts[0];
        const pn = pts[pts.length - 1];
        const rise = p0.y - pn.y;
        if (rise < 50 || phase !== 'ready') {
          invalidate();
          return;
        }
        let k = pts.length - 1;
        while (k > 0 && pn.t - pts[k - 1].t <= 100) k--;
        if (k === pts.length - 1) k = Math.max(0, k - 1);
        const tail = Math.max(8, pn.t - pts[k].t);
        const vEnd = ((pts[k].y - pn.y) / tail) * 1000;
        const vAll = (rise / Math.max(16, pn.t - p0.t)) * 1000;
        const vpx = Math.max(0, 0.6 * vEnd + 0.4 * vAll);
        const speed = clamp(3.4 + (vpx - 250) * 0.0026, 3.4, 9.6);
        const angle = clamp(((pn.x - p0.x) / rise) * 0.045, -0.04, 0.04);
        let mid = pts[0];
        for (const q of pts) {
          if (p0.y - q.y >= rise / 2) {
            mid = q;
            break;
          }
        }
        let hook = 0;
        if (mid !== p0 && mid !== pn) {
          const a1 = Math.atan2(mid.x - p0.x, p0.y - mid.y);
          const a2 = Math.atan2(pn.x - mid.x, mid.y - pn.y);
          const bend = a2 - a1;
          if (Math.abs(bend) > 0.07) hook = clamp((bend - Math.sign(bend) * 0.07) * 0.5, -0.28, 0.28);
        }
        lastThrow = { speed, angle, hook, vpx };
        bowl(speed, angle, hook);
      }
      let lastThrow = null;

      function press(id, data) {
        if (confirmOpen) {
          if (id === 'keep') {
            sound.ui.tap();
            confirmOpen = false;
          } else if (id === 'leave') {
            sound.ui.back();
            goSetup();
          }
          return;
        }
        if (phase === 'setup') {
          if (id === 'bowl') startGame();
          else if (id === 'add' && players.length < 4) {
            let color = 0;
            while (players.some((p) => p.color === color)) color++;
            const used = new Set(players.map((p) => p.name));
            const name = DEFAULT_NAMES.find((nm) => !used.has(nm)) || `Igrač ${players.length + 1}`;
            players.push({ name, color });
            saveSetup();
            sound.ui.tap();
          } else if (id.startsWith('remove') && players.length > 1) {
            players.splice(data, 1);
            saveSetup();
            sound.ui.back();
          } else if (id === 'color') {
            const p = players[data];
            let c = p.color;
            do c = (c + 1) % COLORS.length;
            while (players.some((q) => q !== p && q.color === c));
            p.color = c;
            saveSetup();
            sound.ui.score(c);
          } else if (id.startsWith('name')) {
            sound.ui.tap();
            openNames(data);
          } else if (id === 'bumpersSetup') {
            bumpers = !bumpers;
            setupPins = null;
            saveSetup();
            sound.ui.tap();
          }
          return;
        }
        if (phase === 'names') {
          if (id.startsWith('key:')) {
            if (draft.length < NAME_MAX) draft += data;
            sound.ui.tap();
          } else if (id.startsWith('pick:')) {
            draft = data;
            sound.ui.tap();
          } else if (id === 'del') {
            draft = draft.slice(0, -1);
            sound.ui.tap();
          } else if (id === 'done') {
            sound.ui.tap();
            closeNames(true);
          }
          return;
        }
        if (id === 'bumpers') {
          bumpers = !bumpers;
          saveSetup();
          sound.ui.tap();
          return;
        }
        if (phase === 'over') {
          if (id === 'again') {
            startGame();
          } else if (id === 'players') {
            sound.ui.tap();
            goSetup();
          }
        }
      }

      function onKey(e) {
        if (phase === 'names') {
          if (e.key === 'Backspace') draft = draft.slice(0, -1);
          else if (e.key === 'Enter') closeNames(true);
          else if (e.key.length === 1 && /\p{L}/u.test(e.key) && draft.length < NAME_MAX) draft += e.key.toLocaleUpperCase();
          else return;
          e.preventDefault();
          invalidate();
        }
      }

      function onVisibility() {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          if (rumble) setRumble(0.0001, 200);
        } else {
          invalidate();
        }
      }

      function preventMenu(e) {
        e.preventDefault();
      }

      ctx.onBack(() => {
        if (phase === 'names') {
          closeNames(false);
          return true;
        }
        if (phase === 'over') {
          goSetup();
          return true;
        }
        if (game) {
          if (confirmOpen) {
            goSetup();
          } else {
            confirmOpen = true;
            invalidate();
          }
          return true;
        }
        return false;
      });

      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('contextmenu', preventMenu);
      window.addEventListener('keydown', onKey);
      document.addEventListener('visibilitychange', onVisibility);
      ctx.setBusy(true);

      debugApi = {
        state: () => ({
          phase,
          cur: game ? game.cur : -1,
          players: game ? game.players.map((p) => ({ name: p.name, rolls: p.rolls.slice(), sheet: scoreSheet(p.rolls) })) : players.map((p) => ({ ...p })),
          standing: world ? world.pins.filter(isStanding).map((p) => p.n) : [],
          ballX,
          lastThrow,
          bumpers,
          confirmOpen,
        }),
        /** Exactly the roll a flick would make, for scripted tests. */
        bowl: (x, speed, angle, hook) => {
          if (phase !== 'ready') return false;
          ballX = clamp(x, -BALL_LIM, BALL_LIM);
          return bowl(speed, angle, hook);
        },
        start: () => startGame(),
      };

      return () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        stopRumble(0.05);
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('contextmenu', preventMenu);
        window.removeEventListener('keydown', onKey);
        document.removeEventListener('visibilitychange', onVisibility);
        ctx.onBack(null);
        ctx.setBusy(false);
        pointers.clear();
        caches.clear();
        fit.dispose();
        debugApi = null;
        W = 0;
      };
    },
  });
})();

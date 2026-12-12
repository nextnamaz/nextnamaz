/*
 * Mountain Road, for the living-room catalog (Raspberry Pi touchscreen, 1024x600).
 *
 * A behind-the-car road racer through Bosnian mountains: green hills, pine
 * forest, a turquoise river, an old stone bridge, villages with a white
 * minaret, and tunnels through the rock. Reach each checkpoint before the
 * clock runs out; score is the distance driven plus the coins picked up.
 * Bumping a car or leaving the road only slows you down.
 *
 * Steer with the two buttons on the left, GAS and BRAKE on the right (or the
 * arrow keys). Auto-gas, on the start screen, keeps the pedal down for small
 * hands.
 *
 * The road is the classic projected-segments technique: a long loop of short
 * flat segments, each with a curve and a height, projected every frame and
 * painted far to near with plain polygon fills. Sky, mountains and every
 * sprite (trees, houses, cars) are painted once into offscreen canvases and
 * copied with drawImage. Flat colours throughout, no glow, no blur.
 */
(() => {
  'use strict';

  // ------------------------------------------------------------ world --

  const SEG = 200; // the length of one road segment, in world units
  const RUMBLE = 3; // segments per rumble stripe
  const ROAD = 1000; // half the road's width
  const CAM_H = 700;
  const DEPTH = 1 / Math.tan((50 * Math.PI) / 180); // a 100 degree field of view
  const DRAW = 170; // segments drawn ahead
  const NEAR = 60;
  const MAX_SPEED = SEG * 60;
  const ACCEL = MAX_SPEED / 4.2;
  const BRAKING = -MAX_SPEED * 1.1;
  const DECEL = -MAX_SPEED / 6;
  const OFF_DECEL = -MAX_SPEED / 1.7;
  const OFF_LIMIT = MAX_SPEED / 4;
  const CENTRIFUGAL = 0.26;
  const KMH_AT_MAX = 150;
  const UNITS_PER_M = MAX_SPEED / (KMH_AT_MAX / 3.6);
  const PLAYER_W = 400;
  const PLAYER_HALF = PLAYER_W / ROAD / 2;
  const TUNNEL_W = 1.42; // the tunnel's half-width, in road half-widths
  const TUNNEL_H = 2300;
  const ARCH_AT = 1450; // where a portal's arch starts
  const PARAPET = 1.1;
  const PARAPET_H = 260;
  const RIVER_IN = 1.55;
  const RIVER_OUT = 3.3;
  const START_TIME = 40;
  const SUNSET_S = 150; // seconds of racing from midday light to sunset
  const CP_EVERY = 900; // segments between checkpoints, roughly
  const TAU = Math.PI * 2;

  /** A small seeded random generator, so the road is the same every time. */
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  // Thousands with a dot, as in Bosnian (12.345). Chromium's ICU has no 'bs'
  // number data and would print 12,345; 'hr' writes numbers the same way.
  const NUM_LOCALE = 'hr-HR';
  const easeIn = (a, b, t) => a + (b - a) * t * t;
  const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);

  // ------------------------------------------------------------ track --

  /**
   * The loop of road, its scenery, coins and checkpoints. Built once; every
   * segment also carries the fields the projection fills in each frame.
   */
  function buildTrack() {
    const segs = [];
    const rnd = rng(20261212);
    let zone = 'meadow';
    let river = 0;
    let bridge = false;
    let tunnel = false;
    const lastY = () => (segs.length ? segs[segs.length - 1].y2 : 0);

    function add(curve, y) {
      segs.push({
        i: segs.length,
        y1: lastY(),
        y2: y,
        curve,
        zone,
        river,
        bridge,
        tunnel,
        portal: false,
        line: false,
        gate: false,
        sprites: [],
        cars: [],
        coin: null,
        // Filled in by the projection every frame.
        z1: 0,
        sx1: 0,
        sy1: 0,
        sw1: 0,
        sc1: 0,
        sx2: 0,
        sy2: 0,
        sw2: 0,
        sc2: 0,
        fog: 0,
        vis: false,
        lap: 0,
      });
    }

    function road(enter, hold, leave, curve, rise) {
      const y0 = lastY();
      const y1 = y0 + rise;
      const total = enter + hold + leave;
      let k = 0;
      for (let n = 0; n < enter; n++) add(easeIn(0, curve, n / enter), easeInOut(y0, y1, ++k / total));
      for (let n = 0; n < hold; n++) add(curve, easeInOut(y0, y1, ++k / total));
      for (let n = 0; n < leave; n++) add(easeInOut(curve, 0, n / leave), easeInOut(y0, y1, ++k / total));
    }

    const at = (z, r = 0, b = false, t = false) => {
      zone = z;
      river = r;
      bridge = b;
      tunnel = t;
    };

    // One lap, about four and a half thousand segments.
    at('meadow');
    road(0, 70, 0, 0, 0);
    road(30, 50, 30, 1.5, 600);
    road(40, 50, 40, -2.5, -300);
    at('forest');
    road(30, 60, 30, 2, 900);
    road(30, 50, 30, -1.5, -500);
    at('river', 1);
    road(40, 70, 40, -2, -700);
    road(40, 60, 40, 3, 0);
    road(30, 50, 30, -1.5, 200);
    road(20, 40, 0, 0, 0);
    at('bridge', 0, true);
    road(25, 10, 25, 0, 450);
    road(25, 10, 25, 0, -450);
    at('river', -1);
    road(40, 60, 40, 2.5, -400);
    road(40, 60, 40, -2, 300);
    at('village');
    road(30, 110, 30, 0.8, 0);
    road(30, 60, 30, -2, 400);
    at('meadow');
    road(40, 50, 40, 2.5, -600);
    at('pass');
    road(50, 50, 50, -3.5, 1600);
    road(40, 40, 40, 4, 1200);
    at('pass', 0, false, true);
    road(20, 110, 20, 1.2, 0);
    at('pass');
    road(40, 50, 40, -3, -1400);
    at('forest');
    road(40, 80, 40, 2.5, -900);
    road(40, 60, 40, -2, 500);
    at('forest', 0, false, true);
    road(20, 150, 20, -1, 0);
    at('river', 1);
    road(40, 70, 40, 3, -1000);
    road(40, 60, 40, -2.5, 300);
    road(30, 40, 0, 0, 0);
    at('bridge', 0, true);
    road(25, 10, 25, 0, 450);
    road(25, 10, 25, 0, -450);
    at('river', -1);
    road(40, 60, 40, -2, -300);
    at('village');
    road(30, 120, 30, 1.2, 200);
    at('meadow');
    road(40, 60, 40, -2.5, 300);
    road(40, 60, 40, 1.5, -lastY());
    road(0, 60, 0, 0, 0);

    const N = segs.length;
    for (let i = 0; i < N; i++) {
      const s = segs[i];
      if (s.tunnel && !segs[(i - 1 + N) % N].tunnel) s.portal = true;
    }

    // Scenery.
    const put = (s, n, o, y = 0) => s.sprites.push({ n, o, y });
    const pine = () => `pine${Math.floor(rnd() * 3)}`;
    const tree = () => (rnd() < 0.5 ? 'beech' : pine());
    const side = () => (rnd() < 0.5 ? -1 : 1);
    let mosqueDone = false;
    for (let i = 0; i < N; i++) {
      const s = segs[i];
      if (s.zone !== 'village') mosqueDone = false;
      if (s.tunnel || s.bridge) continue;
      if (i < 12) continue;
      const near = (i + 3) % N;
      if (segs[near].tunnel || segs[near].bridge) continue;
      const d = side();
      switch (s.zone) {
        case 'meadow':
          if (i % 4 === 0) put(s, tree(), d * (1.9 + rnd() * 2.4));
          if (i % 7 === 0) put(s, tree(), -d * (3.4 + rnd() * 4));
          if (i % 11 === 0) put(s, 'bush', d * (1.45 + rnd() * 0.3));
          if (i % 37 === 0) put(s, 'hay', d * (2.1 + rnd() * 1.4));
          if (i % 61 === 0) put(s, rnd() < 0.5 ? 'house0' : 'house2', -d * (3.6 + rnd() * 1.6));
          break;
        case 'forest':
          if (i % 3 === 0) put(s, pine(), -(1.9 + rnd() * 0.8));
          if (i % 3 === 1) put(s, pine(), 1.9 + rnd() * 0.8);
          if (i % 4 === 2) put(s, pine(), d * (3.1 + rnd() * 3));
          if (i % 13 === 0) put(s, 'rock', d * (1.45 + rnd() * 0.2));
          break;
        case 'river': {
          const r = s.river;
          if (i % 5 === 0) put(s, 'reeds', r * 1.42);
          if (i % 3 === 0) put(s, pine(), r * (RIVER_OUT + 0.8 + rnd() * 2.5));
          if (i % 3 === 1) put(s, tree(), -r * (1.9 + rnd() * 2));
          if (i % 9 === 0) put(s, pine(), -r * (3.4 + rnd() * 3));
          if (i % 17 === 0) put(s, 'rock', -r * 1.5);
          break;
        }
        case 'village':
          if (i % 10 === 0) put(s, `house${Math.floor(rnd() * 3)}`, (i % 20 === 0 ? 1 : -1) * (2.45 + rnd() * 0.9));
          if (i % 10 === 5) put(s, rnd() < 0.5 ? 'hay' : 'fence', (i % 20 === 5 ? -1 : 1) * (1.95 + rnd() * 0.4));
          if (i % 9 === 0) put(s, tree(), d * (4.4 + rnd() * 2));
          if (!mosqueDone && i % 10 === 3) {
            const prev = segs[i - 40];
            if (prev && prev.zone === 'village') {
              put(s, 'mosque', 3.0);
              mosqueDone = true;
            }
          }
          break;
        case 'pass':
          if (i % 3 === 0) put(s, pine(), d * (1.95 + rnd() * 1.8));
          if (i % 8 === 0) put(s, 'rock', -d * (1.45 + rnd() * 0.25));
          if (i % 29 === 0) put(s, 'cliff', d * (3.2 + rnd() * 1.2));
          break;
        default:
          break;
      }
    }
    // Nothing tall in front of a mosque on its side of the road, so the minaret shows.
    for (let i = 0; i < N; i++) {
      if (!segs[i].sprites.some((sp) => sp.n === 'mosque')) continue;
      for (let k = Math.max(0, i - 30); k < i + 4; k++) {
        segs[k].sprites = segs[k].sprites.filter((sp) => sp.n === 'mosque' || sp.o < 0 || sp.o > 4.2);
      }
    }
    // Towers at both ends of each bridge, like the old bridge at Mostar.
    for (let i = 0; i < N; i++) {
      const s = segs[i];
      const prev = segs[(i - 1 + N) % N];
      const next = segs[(i + 1) % N];
      if (s.bridge && !prev.bridge) {
        put(prev, 'tower', -1.75);
        put(prev, 'tower', 1.75);
      }
      if (s.bridge && !next.bridge) {
        put(next, 'tower', -1.75);
        put(next, 'tower', 1.75);
      }
      // Pines on top of each tunnel's mountain.
      if (s.portal) {
        put(s, 'pine0', -4.2, 4300);
        put(s, 'pine2', -2.6, 4650);
        put(s, 'pine1', 3.1, 5300);
        put(s, 'pine0', 5.2, 4700);
      }
    }

    // Coins in rows of six: in a lane, or weaving across.
    for (let i = 140; i < N - 60; i += 150 + Math.floor(rnd() * 60)) {
      const kind = rnd();
      const lane = rnd() < 0.5 ? -0.5 : 0.5;
      for (let k = 0; k < 6; k++) {
        const s = segs[i + k * 4];
        const o = kind < 0.6 ? lane : lerp(lane, -lane, k / 5);
        s.coin = { o, lap: -1 };
      }
    }

    // Checkpoints, never in a tunnel or on a bridge.
    const checkpoints = [];
    for (let target = CP_EVERY; target < N - 300; target += CP_EVERY) {
      let j = target;
      const clear = (k) => {
        for (let m = k - 8; m <= k + 8; m++) if (segs[m].tunnel || segs[m].bridge) return false;
        return true;
      };
      while (j < N - 20 && !clear(j)) j++;
      if (j >= N - 20) break;
      segs[j].gate = true;
      segs[j].line = true;
      checkpoints.push(j);
    }
    segs[7].line = true; // the start line, just ahead of the car

    return { segs, N, length: N * SEG, checkpoints };
  }

  // -------------------------------------------------------------- art --

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return { c, q: c.getContext('2d') };
  }

  function poly(q, pts, color) {
    q.fillStyle = color;
    q.beginPath();
    q.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) q.lineTo(pts[i], pts[i + 1]);
    q.closePath();
    q.fill();
  }

  function rect(q, x, y, w, h, color, r = 0) {
    q.fillStyle = color;
    if (r) {
      q.beginPath();
      q.roundRect(x, y, w, h, r);
      q.fill();
    } else {
      q.fillRect(x, y, w, h);
    }
  }

  function circle(q, x, y, r, color) {
    q.fillStyle = color;
    q.beginPath();
    q.arc(x, y, r, 0, TAU);
    q.fill();
  }

  function groundShadow(q, cx, cy, rx, ry) {
    q.fillStyle = 'rgba(24, 48, 24, 0.22)';
    q.beginPath();
    q.ellipse(cx, cy, rx, ry, 0, 0, TAU);
    q.fill();
  }

  /** A spruce in flat tiers, lit from the right where the sun is. */
  function paintPine(tone) {
    const h = 300;
    const w = 140;
    const { c, q } = makeCanvas(w, h);
    const cx = w / 2;
    const dark = ['#1c4a2e', '#22553a', '#1b4236'][tone];
    const lit = ['#2d6e3f', '#357a45', '#2b6447'][tone];
    groundShadow(q, cx, h - 7, w * 0.38, 6);
    rect(q, cx - 6, h - 46, 12, 40, '#5b3a22');
    const tiers = 5;
    for (let k = 0; k < tiers; k++) {
      const base = h - 30 - k * 46;
      const hw = (w / 2 - 2) * (1 - k * 0.17);
      const apex = Math.max(2, base - 98 + k * 6);
      q.fillStyle = dark;
      q.beginPath();
      q.moveTo(cx, apex);
      q.lineTo(cx + hw, base);
      q.quadraticCurveTo(cx, base - 12, cx - hw, base);
      q.closePath();
      q.fill();
      q.fillStyle = lit;
      q.beginPath();
      q.moveTo(cx, apex);
      q.lineTo(cx + hw, base);
      q.quadraticCurveTo(cx + hw * 0.5, base - 8, cx + hw * 0.08, base - 9);
      q.closePath();
      q.fill();
    }
    return c;
  }

  /** A round beech. */
  function paintBeech() {
    const w = 240;
    const h = 280;
    const { c, q } = makeCanvas(w, h);
    groundShadow(q, w / 2, h - 7, w * 0.34, 7);
    poly(q, [w / 2 - 9, h - 6, w / 2 + 9, h - 6, w / 2 + 6, 120, w / 2 - 6, 120], '#6b4a30');
    const blobs = [
      [w / 2, 110, 84],
      [w / 2 - 58, 140, 56],
      [w / 2 + 60, 138, 58],
      [w / 2 - 20, 62, 58],
      [w / 2 + 32, 70, 52],
    ];
    for (const [x, y, r] of blobs) circle(q, x, y, r, '#3e7d34');
    for (const [x, y, r] of blobs) circle(q, x + r * 0.22, y - r * 0.2, r * 0.68, '#559a40');
    circle(q, w / 2 + 40, 52, 22, '#6aae4c');
    circle(q, w / 2 + 72, 112, 18, '#6aae4c');
    return c;
  }

  function paintBush() {
    const { c, q } = makeCanvas(160, 100);
    groundShadow(q, 80, 93, 64, 6);
    circle(q, 52, 64, 32, '#3f7d35');
    circle(q, 98, 60, 36, '#3f7d35');
    circle(q, 76, 44, 30, '#4b8b3b');
    circle(q, 106, 50, 20, '#62a54a');
    circle(q, 84, 34, 14, '#62a54a');
    rect(q, 22, 64, 120, 30, '#3f7d35', 14);
    return c;
  }

  function paintReeds() {
    const { c, q } = makeCanvas(120, 100);
    q.lineCap = 'round';
    for (let k = 0; k < 9; k++) {
      const x = 14 + k * 11;
      const top = 22 + ((k * 37) % 30);
      q.strokeStyle = k % 2 ? '#5c8f3a' : '#4a7c30';
      q.lineWidth = 4;
      q.beginPath();
      q.moveTo(x, 98);
      q.quadraticCurveTo(x + 4, (98 + top) / 2, x + (k % 3) * 4 - 4, top);
      q.stroke();
      if (k % 3 === 1) rect(q, x - 4, top + 2, 8, 18, '#7a4f2a', 4);
    }
    return c;
  }

  function paintRock(big) {
    const w = big ? 300 : 150;
    const h = big ? 250 : 100;
    const { c, q } = makeCanvas(w, h);
    if (big) {
      poly(q, [0, h, 20, 120, 70, 60, 130, 20, 190, 40, 250, 30, 285, 110, w, h], '#8f8c82');
      poly(q, [130, 20, 190, 40, 250, 30, 285, 110, w, h, 170, h, 160, 90], '#b3afa3');
      poly(q, [70, 60, 130, 20, 160, 90, 110, 140], '#a19d92');
      poly(q, [10, 130, 60, 64, 120, 30, 150, 12, 200, 26, 250, 18, 282, 70, 250, 60, 200, 44, 150, 34, 100, 64, 50, 110], '#5f8f45');
      poly(q, [0, h, 20, 190, 60, 210, 120, 200, 160, h], '#7f7c72');
    } else {
      groundShadow(q, w / 2, h - 5, w * 0.46, 5);
      poly(q, [6, h - 4, 18, 50, 60, 18, 110, 24, 140, 60, w - 4, h - 4], '#9a968b');
      poly(q, [60, 18, 110, 24, 140, 60, w - 4, h - 4, 80, h - 4, 74, 50], '#bdb9ad');
    }
    return c;
  }

  /** A haystack round its pole, the way they stand in Bosnian meadows. */
  function paintHay() {
    const w = 140;
    const h = 200;
    const { c, q } = makeCanvas(w, h);
    groundShadow(q, w / 2, h - 6, w * 0.44, 6);
    rect(q, w / 2 - 3, 4, 6, 60, '#5b3a22');
    q.fillStyle = '#c99d45';
    q.beginPath();
    q.moveTo(10, h - 8);
    q.bezierCurveTo(4, 110, 40, 40, w / 2, 40);
    q.bezierCurveTo(100, 40, 136, 110, w - 10, h - 8);
    q.closePath();
    q.fill();
    q.fillStyle = '#ddb75c';
    q.beginPath();
    q.moveTo(w / 2, 40);
    q.bezierCurveTo(100, 40, 136, 110, w - 10, h - 8);
    q.lineTo(w / 2 + 20, h - 8);
    q.bezierCurveTo(w / 2 + 30, 110, w / 2 + 18, 70, w / 2, 40);
    q.fill();
    q.strokeStyle = '#a97f34';
    q.lineWidth = 3;
    for (let k = 0; k < 3; k++) {
      const y = 90 + k * 34;
      q.beginPath();
      q.moveTo(22 - k * 4, y + 10);
      q.quadraticCurveTo(w / 2, y - 8, w - 22 + k * 4, y + 10);
      q.stroke();
    }
    return c;
  }

  function paintFence() {
    const { c, q } = makeCanvas(280, 80);
    rect(q, 0, 30, 280, 8, '#8a6440');
    rect(q, 0, 52, 280, 8, '#8a6440');
    for (let x = 6; x < 280; x += 26) {
      rect(q, x, 14, 10, 64, '#a57a4f');
      poly(q, [x, 14, x + 5, 6, x + 10, 14], '#a57a4f');
    }
    return c;
  }

  /** A village house: white walls, steep red hipped roof, dark wood. */
  function paintHouse(kind) {
    const w = 300;
    const h = kind === 0 ? 220 : 270;
    const { c, q } = makeCanvas(w, h);
    const base = h - 6;
    const wallTop = kind === 0 ? 118 : 96;
    const x0 = 40;
    const x1 = 260;
    const roof = ['#c2452e', '#b33c2b', '#cc5534'][kind];
    const roofLit = ['#d65a3d', '#c84d36', '#dd6a44'][kind];
    groundShadow(q, w / 2, base, 140, 7);
    rect(q, x0, wallTop, x1 - x0, base - wallTop, '#f3eee4');
    rect(q, x1 - 34, wallTop, 34, base - wallTop, '#e3ddd0');
    rect(q, x0 - 4, base - 18, x1 - x0 + 8, 18, '#9a958a');
    const win = (x, y) => {
      rect(q, x, y, 34, 38, '#6b4528');
      rect(q, x + 4, y + 4, 26, 30, '#36506a');
      rect(q, x + 4, y + 4, 26, 12, '#e9e4d8');
      rect(q, x + 15, y + 4, 4, 30, '#6b4528');
    };
    if (kind === 1) {
      // The upper floor in dark timber, jutting out a little.
      rect(q, x0 - 10, wallTop, x1 - x0 + 20, 70, '#6e4a2e');
      for (let x = x0 - 4; x < x1 + 10; x += 16) rect(q, x, wallTop, 3, 70, '#5d3d25');
      win(x0 + 20, wallTop + 16);
      win(x0 + 92, wallTop + 16);
      win(x0 + 164, wallTop + 16);
      win(x0 + 22, wallTop + 92);
      win(x0 + 160, wallTop + 92);
      rect(q, x0 + 92, wallTop + 96, 36, base - wallTop - 96 - 18, '#6b4426');
    } else if (kind === 2) {
      win(x0 + 22, wallTop + 18);
      win(x0 + 92, wallTop + 18);
      win(x0 + 162, wallTop + 18);
      win(x0 + 22, wallTop + 92);
      win(x0 + 162, wallTop + 92);
      rect(q, x0 + 92, wallTop + 94, 36, base - wallTop - 94 - 18, '#6b4426');
      rect(q, x0 - 6, wallTop + 72, x1 - x0 + 12, 8, '#d9d2c4');
    } else {
      win(x0 + 24, wallTop + 22);
      win(x0 + 160, wallTop + 22);
      rect(q, x0 + 94, wallTop + 22, 34, base - wallTop - 22 - 18, '#6b4426');
    }
    const top = wallTop - (kind === 0 ? 86 : 80);
    poly(q, [x0 - 24, wallTop + 4, x1 + 24, wallTop + 4, x1 - 66, top, x0 + 66, top], roof);
    poly(q, [w / 2, wallTop + 4, x1 + 24, wallTop + 4, x1 - 66, top, w / 2, top], roofLit);
    q.strokeStyle = 'rgba(90, 24, 16, 0.35)';
    q.lineWidth = 2;
    for (let k = 1; k < 4; k++) {
      const y = top + ((wallTop + 4 - top) * k) / 4;
      const f = (y - top) / (wallTop + 4 - top);
      q.beginPath();
      q.moveTo(lerp(x0 + 66, x0 - 24, f), y);
      q.lineTo(lerp(x1 - 66, x1 + 24, f), y);
      q.stroke();
    }
    rect(q, x1 - 92, top - 18, 16, 40, '#ece6da');
    rect(q, x1 - 96, top - 22, 24, 6, '#7d776c');
    return c;
  }

  /** A village mosque with its slim white minaret. */
  function paintMosque() {
    const w = 360;
    const h = 560;
    const { c, q } = makeCanvas(w, h);
    const base = h - 6;
    groundShadow(q, w / 2, base, 170, 8);
    // Prayer hall.
    rect(q, 40, 370, 210, base - 370, '#f4f1ea');
    rect(q, 214, 370, 36, base - 370, '#e4dfd4');
    rect(q, 36, base - 16, 218, 16, '#a39e92');
    // Porch with three arches.
    rect(q, 30, 452, 230, 10, '#d8d2c5');
    for (let k = 0; k < 3; k++) {
      const x = 58 + k * 64;
      q.fillStyle = '#4a5866';
      q.beginPath();
      q.moveTo(x, base - 16);
      q.lineTo(x, 486);
      q.arc(x + 20, 486, 20, Math.PI, 0);
      q.lineTo(x + 40, base - 16);
      q.closePath();
      q.fill();
    }
    // Upper windows, arched.
    for (let k = 0; k < 3; k++) {
      const x = 74 + k * 56;
      q.fillStyle = '#4a5866';
      q.beginPath();
      q.moveTo(x, 436);
      q.lineTo(x, 404);
      q.arc(x + 10, 404, 10, Math.PI, 0);
      q.lineTo(x + 20, 436);
      q.closePath();
      q.fill();
    }
    // Dome, lead grey.
    rect(q, 60, 352, 170, 20, '#e8e3d8');
    q.fillStyle = '#7c8b91';
    q.beginPath();
    q.arc(145, 354, 78, Math.PI, 0);
    q.closePath();
    q.fill();
    q.fillStyle = '#93a2a7';
    q.beginPath();
    q.moveTo(145, 276);
    q.arc(145, 354, 78, -Math.PI / 2, 0);
    q.lineTo(145, 354);
    q.closePath();
    q.fill();
    rect(q, 143, 254, 4, 24, '#c9a227');
    circle(q, 145, 262, 5, '#d6b032');
    // Minaret.
    const mx = 298;
    rect(q, mx - 20, 470, 40, base - 470, '#f4f1ea');
    rect(q, mx + 6, 470, 14, base - 470, '#e2ddd2');
    rect(q, mx - 14, 150, 28, 330, '#f7f5ef');
    rect(q, mx + 4, 150, 10, 330, '#e6e2d8');
    rect(q, mx - 23, 214, 46, 12, '#f7f5ef');
    rect(q, mx - 19, 226, 38, 8, '#cfc9bc');
    rect(q, mx - 10, 112, 20, 40, '#f7f5ef');
    rect(q, mx + 2, 112, 8, 40, '#e6e2d8');
    poly(q, [mx - 13, 114, mx + 13, 114, mx, 34], '#5f7076');
    poly(q, [mx, 114, mx + 13, 114, mx, 34], '#76878d');
    rect(q, mx - 1.5, 14, 3, 22, '#c9a227');
    circle(q, mx, 26, 4.5, '#d6b032');
    q.fillStyle = '#d6b032';
    q.beginPath();
    q.arc(mx, 12, 7, 0.6, TAU - 0.6);
    q.arc(mx + 3, 12, 5.5, TAU - 0.9, 0.9, true);
    q.closePath();
    q.fill();
    return c;
  }

  /** A pale stone tower guarding the end of a bridge. */
  function paintTower() {
    const w = 200;
    const h = 470;
    const { c, q } = makeCanvas(w, h);
    const base = h - 4;
    rect(q, 30, 120, 140, base - 120, '#d8cdb6');
    rect(q, 122, 120, 48, base - 120, '#c6baa1');
    q.fillStyle = 'rgba(120, 104, 80, 0.28)';
    for (let y = 136; y < base; y += 26) {
      q.fillRect(30, y, 140, 2);
      const off = ((y - 136) / 26) % 2 ? 0 : 22;
      for (let x = 30 + off; x < 170; x += 44) q.fillRect(x, y - 24, 2, 24);
    }
    for (const [x, y] of [[62, 190], [114, 190], [88, 300]]) {
      q.fillStyle = '#4d4639';
      q.beginPath();
      q.moveTo(x - 9, y + 30);
      q.lineTo(x - 9, y);
      q.arc(x, y, 9, Math.PI, 0);
      q.lineTo(x + 9, y + 30);
      q.closePath();
      q.fill();
    }
    poly(q, [18, 124, 182, 124, 100, 22], '#8d8a82');
    poly(q, [100, 124, 182, 124, 100, 22], '#a9a59c');
    rect(q, 16, 120, 168, 8, '#bdb19a');
    return c;
  }

  /** The striped pole of a checkpoint gate. */
  function paintPost() {
    const { c, q } = makeCanvas(40, 400);
    for (let y = 0; y < 400; y += 50) rect(q, 6, y, 28, 25, '#f4f4f0');
    for (let y = 25; y < 400; y += 50) rect(q, 6, y, 28, 25, '#d8342c');
    rect(q, 26, 0, 8, 400, 'rgba(0, 0, 0, 0.12)');
    return c;
  }

  function paintBanner(font) {
    const w = 720;
    const h = 120;
    const { c, q } = makeCanvas(w, h);
    rect(q, 0, 0, w, h, '#1f5fbf', 14);
    const sq = 20;
    for (let side = 0; side < 2; side++) {
      const x0 = side ? w - 80 : 0;
      for (let y = 0; y < h; y += sq) {
        for (let x = 0; x < 80; x += sq) {
          if (((x + y) / sq) % 2 === 0) rect(q, x0 + x, y, sq, sq, '#f8f8f4');
          else rect(q, x0 + x, y, sq, sq, '#1b1f27');
        }
      }
    }
    q.fillStyle = '#fbbf24';
    q.font = `600 64px ${font}`;
    q.textAlign = 'center';
    q.textBaseline = 'middle';
    q.fillText('KONTROLA', w / 2, h / 2 + 4);
    return c;
  }

  function paintCoin() {
    const { c, q } = makeCanvas(144, 144);
    q.scale(1.5, 1.5);
    circle(q, 48, 48, 46, '#d97706');
    circle(q, 46, 46, 42, '#fbbf24');
    circle(q, 46, 46, 30, '#f59e0b');
    q.fillStyle = '#fde68a';
    q.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 9 : 22;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      q.lineTo(46 + r * Math.cos(a), 47 + r * Math.sin(a));
    }
    q.closePath();
    q.fill();
    return c;
  }

  /** A boxy hatchback seen from behind (the old Golf every Bosnian uncle had). */
  function paintCar(w, body, shade, brake = false) {
    const u = w / 100;
    const { c, q } = makeCanvas(w, 80 * u);
    q.fillStyle = 'rgba(0, 0, 0, 0.3)';
    q.beginPath();
    q.ellipse(50 * u, 76 * u, 49 * u, 4 * u, 0, 0, TAU);
    q.fill();
    rect(q, 7 * u, 58 * u, 16 * u, 19 * u, '#17191d', 3 * u);
    rect(q, 77 * u, 58 * u, 16 * u, 19 * u, '#17191d', 3 * u);
    // Cabin and glass.
    poly(q, [13 * u, 36 * u, 22 * u, 9 * u, 78 * u, 9 * u, 87 * u, 36 * u], shade);
    poly(q, [18 * u, 34 * u, 26 * u, 13 * u, 74 * u, 13 * u, 82 * u, 34 * u], '#2c3d4e');
    poly(q, [52 * u, 34 * u, 62 * u, 13 * u, 70 * u, 13 * u, 60 * u, 34 * u], '#3b5065');
    rect(q, 3 * u, 31 * u, 5 * u, 6 * u, shade, u);
    rect(q, 92 * u, 31 * u, 5 * u, 6 * u, shade, u);
    // Body.
    rect(q, 4 * u, 33 * u, 92 * u, 29 * u, body, 5 * u);
    rect(q, 4 * u, 33 * u, 92 * u, 3 * u, shade, 2 * u);
    rect(q, 4 * u, 53 * u, 92 * u, 9 * u, shade, 4 * u);
    rect(q, 2 * u, 56 * u, 96 * u, 11 * u, '#24272e', 4 * u);
    // Tail lights and plate.
    const lamp = brake ? '#ff3b30' : '#b91c1c';
    const inner = brake ? '#ffd0c8' : '#ef4444';
    rect(q, 7 * u, 38 * u, 22 * u, 10 * u, lamp, 2 * u);
    rect(q, 71 * u, 38 * u, 22 * u, 10 * u, lamp, 2 * u);
    rect(q, 9 * u, 40 * u, 9 * u, 6 * u, inner, u);
    rect(q, 82 * u, 40 * u, 9 * u, 6 * u, inner, u);
    rect(q, 20 * u, 40 * u, 7 * u, 6 * u, '#f3a531', u);
    rect(q, 73 * u, 40 * u, 7 * u, 6 * u, '#f3a531', u);
    rect(q, 38 * u, 45 * u, 24 * u, 8 * u, '#f4f4f0', u);
    rect(q, 38 * u, 45 * u, 4 * u, 8 * u, '#2546a8', u);
    rect(q, 44 * u, 48 * u, 16 * u, 2 * u, '#3a3f48');
    return c;
  }

  /** A town bus from behind. */
  function paintBus(w) {
    const u = w / 100;
    const { c, q } = makeCanvas(w, 120 * u);
    q.fillStyle = 'rgba(0, 0, 0, 0.3)';
    q.beginPath();
    q.ellipse(50 * u, 116 * u, 49 * u, 4 * u, 0, 0, TAU);
    q.fill();
    rect(q, 6 * u, 100 * u, 18 * u, 16 * u, '#17191d', 3 * u);
    rect(q, 76 * u, 100 * u, 18 * u, 16 * u, '#17191d', 3 * u);
    rect(q, 3 * u, 4 * u, 94 * u, 100 * u, '#f1e7d0', 8 * u);
    rect(q, 80 * u, 4 * u, 17 * u, 100 * u, '#e2d6bb', 8 * u);
    rect(q, 9 * u, 11 * u, 82 * u, 36 * u, '#2c3d4e', 5 * u);
    poly(q, [50 * u, 47 * u, 64 * u, 11 * u, 74 * u, 11 * u, 60 * u, 47 * u], '#3b5065');
    rect(q, 3 * u, 54 * u, 94 * u, 9 * u, '#e46c2b');
    rect(q, 3 * u, 64 * u, 94 * u, 3 * u, '#2a6fdb');
    for (let k = 0; k < 6; k++) rect(q, 22 * u, (72 + k * 4) * u, 56 * u, 2 * u, '#cbbf9f');
    rect(q, 7 * u, 74 * u, 9 * u, 18 * u, '#b91c1c', 2 * u);
    rect(q, 84 * u, 74 * u, 9 * u, 18 * u, '#b91c1c', 2 * u);
    rect(q, 7 * u, 94 * u, 9 * u, 5 * u, '#f3a531', u);
    rect(q, 84 * u, 94 * u, 9 * u, 5 * u, '#f3a531', u);
    rect(q, 1 * u, 100 * u, 98 * u, 9 * u, '#24272e', 3 * u);
    rect(q, 38 * u, 93 * u, 24 * u, 7 * u, '#f4f4f0', u);
    rect(q, 38 * u, 93 * u, 4 * u, 7 * u, '#2546a8', u);
    return c;
  }

  /** A lorry's box trailer from behind. */
  function paintTruck(w, band) {
    const u = w / 100;
    const { c, q } = makeCanvas(w, 118 * u);
    q.fillStyle = 'rgba(0, 0, 0, 0.3)';
    q.beginPath();
    q.ellipse(50 * u, 114 * u, 49 * u, 4 * u, 0, 0, TAU);
    q.fill();
    rect(q, 4 * u, 96 * u, 22 * u, 18 * u, '#17191d', 3 * u);
    rect(q, 74 * u, 96 * u, 22 * u, 18 * u, '#17191d', 3 * u);
    rect(q, 8 * u, 90 * u, 84 * u, 10 * u, '#2b2e35');
    rect(q, 2 * u, 2 * u, 96 * u, 90 * u, '#e9ecef', 3 * u);
    rect(q, 78 * u, 2 * u, 20 * u, 90 * u, '#d4d9de', 3 * u);
    for (let x = 8; x < 96; x += 7) rect(q, x * u, 6 * u, 1.5 * u, 82 * u, 'rgba(70, 80, 92, 0.16)');
    rect(q, 2 * u, 12 * u, 96 * u, 10 * u, band);
    rect(q, 49 * u, 4 * u, 2 * u, 86 * u, '#8a939b');
    rect(q, 40 * u, 30 * u, 3 * u, 50 * u, '#7b858e', u);
    rect(q, 57 * u, 30 * u, 3 * u, 50 * u, '#7b858e', u);
    rect(q, 2 * u, 86 * u, 96 * u, 6 * u, '#a7afb7');
    rect(q, 4 * u, 100 * u, 12 * u, 6 * u, '#b91c1c', u);
    rect(q, 84 * u, 100 * u, 12 * u, 6 * u, '#b91c1c', u);
    for (let k = 0; k < 6; k++) rect(q, (20 + k * 10) * u, 101 * u, 5 * u, 5 * u, k % 2 ? '#f4f4f0' : '#d8342c');
    rect(q, 38 * u, 92 * u, 24 * u, 7 * u, '#f4f4f0', u);
    return c;
  }

  // ------------------------------------------------------- backdrops --

  /** Day and sunset colours for everything painted ahead of time. */
  const SKIES = {
    day: {
      sky: ['#3f8fd8', '#7dbbe8', '#cde6f2'],
      sun: '#fff6d8',
      sunR: 26,
      cloud: '#ffffff',
      cloudShade: '#dbe9f2',
      far: '#a9bccd',
      farLit: '#c3d2df',
      farCap: '#eef3f7',
      far2: '#8ea8bd',
      mid: '#5d8a86',
      midLit: '#6f9b92',
      near: '#5b9446',
      nearLit: '#6ea852',
      field: '#86b85c',
      tree: '#2f6b3a',
      fog: '#a6c8b0',
      roof: '#c2452e',
      wall: '#f4f1ea',
    },
    sunset: {
      sky: ['#43508f', '#d9876a', '#ffcf8a'],
      sun: '#ffd27a',
      sunR: 40,
      cloud: '#ffd2a8',
      cloudShade: '#e39a87',
      far: '#a67e8e',
      farLit: '#c99a95',
      farCap: '#f6d2b6',
      far2: '#8f6c82',
      mid: '#6b5d72',
      midLit: '#84707c',
      near: '#6f7442',
      nearLit: '#8f8a4c',
      field: '#a99a55',
      tree: '#4a4c35',
      fog: '#e2b48c',
      roof: '#c8573a',
      wall: '#fbe3c6',
    },
  };

  /** A wavy line that repeats every `width` pixels: integer-period sines. */
  function ridge(width, parts) {
    return (x) => {
      let y = 0;
      for (const [amp, k, phase, sharp] of parts) {
        const s = Math.sin((Math.PI * k * x) / width + phase);
        y += sharp ? amp * (1 - Math.abs(s)) ** sharp : amp * (0.5 + 0.5 * Math.sin((2 * Math.PI * k * x) / width + phase));
      }
      return y;
    };
  }

  function hexAlpha(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  function fillRidge(q, width, height, f, color, step = 4) {
    q.fillStyle = color;
    q.beginPath();
    q.moveTo(0, height);
    for (let x = 0; x <= width; x += step) q.lineTo(x, height - f(x));
    q.lineTo(width, height);
    q.closePath();
    q.fill();
  }

  function paintSkyCanvas(w, h, dpr, pal) {
    const { c, q } = makeCanvas(w * dpr, h * dpr);
    q.scale(dpr, dpr);
    const grad = q.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, pal.sky[0]);
    grad.addColorStop(0.62, pal.sky[1]);
    grad.addColorStop(1, pal.sky[2]);
    q.fillStyle = grad;
    q.fillRect(0, 0, w, h);
    return c;
  }

  function paintClouds(lw, h, dpr, pal) {
    const { c, q } = makeCanvas(lw * dpr, h * dpr);
    q.scale(dpr, dpr);
    const clouds = [
      [140, 60, 1],
      [620, 34, 0.8],
      [1010, 78, 1.15],
      [1480, 44, 0.9],
      [1820, 86, 0.7],
    ];
    for (const [x, y, s] of clouds) {
      const puff = (dx, dy, r, color) => circle(q, x + dx * s, y + dy * s, r * s, color);
      for (const [dx, dy, r] of [[-60, 10, 24], [-24, -6, 34], [22, -12, 40], [64, 4, 28], [92, 14, 18]]) puff(dx, dy + 4, r, pal.cloudShade);
      for (const [dx, dy, r] of [[-60, 8, 22], [-24, -8, 32], [22, -14, 38], [64, 2, 26], [92, 12, 16]]) puff(dx, dy, r, pal.cloud);
      q.fillStyle = pal.cloudShade;
      q.fillRect(x - 84 * s, y + 22 * s, 194 * s, 8 * s);
      q.fillStyle = pal.cloud;
      q.fillRect(x - 84 * s, y + 14 * s, 194 * s, 10 * s);
    }
    return c;
  }

  /** The far range: pale limestone peaks with light on their tops. */
  function paintFar(lw, h, dpr, pal) {
    const { c, q } = makeCanvas(lw * dpr, h * dpr);
    q.scale(dpr, dpr);
    const back = ridge(lw, [[70, 6, 0.4, 1.6], [46, 14, 1.3, 2], [30, 3, 2.1, 0], [10, 31, 0.2, 0]]);
    const f = (x) => 52 + back(x);
    fillRidge(q, lw, h, f, pal.far, 3);
    // Sunlit faces: the same ridge shifted left, clipped to the range.
    q.save();
    q.beginPath();
    q.moveTo(0, h);
    for (let x = 0; x <= lw; x += 3) q.lineTo(x, h - f(x));
    q.lineTo(lw, h);
    q.closePath();
    q.clip();
    fillRidge(q, lw, h, (x) => f(x + 16) - 14, pal.farLit, 3);
    q.fillStyle = pal.farCap;
    q.beginPath();
    q.moveTo(0, 0);
    for (let x = 0; x <= lw; x += 3) q.lineTo(x, h - 150 + 6 * Math.sin(x * 0.05));
    q.lineTo(lw, 0);
    q.closePath();
    q.fill();
    q.restore();
    const front = ridge(lw, [[40, 5, 2.2, 1.4], [24, 11, 0.7, 0], [8, 27, 1.9, 0]]);
    fillRidge(q, lw, h, (x) => 26 + front(x), pal.far2, 3);
    return c;
  }

  /** The middle range, wooded, with a fringe of treetops along the ridge. */
  function paintMid(lw, h, dpr, pal) {
    const { c, q } = makeCanvas(lw * dpr, h * dpr);
    q.scale(dpr, dpr);
    const r = ridge(lw, [[50, 4, 1.1, 0], [34, 9, 0.3, 1.3], [12, 19, 2.6, 0]]);
    const f = (x) => 30 + r(x);
    fillRidge(q, lw, h, f, pal.mid, 3);
    q.save();
    q.beginPath();
    q.moveTo(0, h);
    for (let x = 0; x <= lw; x += 3) q.lineTo(x, h - f(x));
    q.lineTo(lw, h);
    q.closePath();
    q.clip();
    fillRidge(q, lw, h, (x) => f(x + 22) - 10, pal.midLit, 3);
    q.restore();
    q.fillStyle = pal.mid;
    q.beginPath();
    for (let x = 0; x < lw; x += 6) {
      const y = h - f(x) + 2;
      const th = 6 + ((x * 7) % 5);
      q.moveTo(x - 4, y);
      q.lineTo(x, y - th);
      q.lineTo(x + 4, y);
    }
    q.fill();
    return c;
  }

  /** Green hills: fields, pine woods and small villages, each with a minaret. */
  function paintNear(lw, h, dpr, pal) {
    const { c, q } = makeCanvas(lw * dpr, h * dpr);
    q.scale(dpr, dpr);
    const r = ridge(lw, [[34, 3, 0.9, 0], [22, 7, 2.2, 0], [9, 17, 0.4, 0]]);
    const f = (x) => 20 + r(x);
    fillRidge(q, lw, h, f, pal.near, 3);
    q.save();
    q.beginPath();
    q.moveTo(0, h);
    for (let x = 0; x <= lw; x += 3) q.lineTo(x, h - f(x));
    q.lineTo(lw, h);
    q.closePath();
    q.clip();
    fillRidge(q, lw, h, (x) => f(x + 30) - 12, pal.nearLit, 3);
    // Fields as pale strips on the slopes.
    const rnd = rng(77);
    for (let k = 0; k < 16; k++) {
      const x = rnd() * lw;
      const y = h - f(x) + 14 + rnd() * 20;
      q.fillStyle = k % 3 ? pal.field : pal.nearLit;
      q.beginPath();
      q.ellipse(x, y, 40 + rnd() * 50, 5 + rnd() * 4, -0.08 + rnd() * 0.16, 0, TAU);
      q.fill();
    }
    q.restore();
    // Pine woods along the ridges.
    q.fillStyle = pal.tree;
    q.beginPath();
    for (let k = 0; k < 44; k++) {
      const cx = rnd() * lw;
      const n = 3 + Math.floor(rnd() * 8);
      for (let j = 0; j < n; j++) {
        const x = cx + j * 7 + rnd() * 4;
        const y = h - f(x) + 3 + rnd() * 10;
        const th = 9 + rnd() * 8;
        q.moveTo(x - 4, y);
        q.lineTo(x, y - th);
        q.lineTo(x + 4, y);
      }
    }
    q.fill();
    // Villages: white houses with red roofs, and a minaret.
    for (const vx of [300, 940, 1580]) {
      for (let j = 0; j < 7; j++) {
        const x = vx + (j - 3) * 15 + rnd() * 6;
        const y = h - f(x) + 16 + rnd() * 12;
        q.fillStyle = pal.wall;
        q.fillRect(x - 5, y - 6, 10, 7);
        poly(q, [x - 7, y - 5, x + 7, y - 5, x + 3, y - 10, x - 3, y - 10], pal.roof);
      }
      const mx = vx + 30;
      const my = h - f(mx) + 22;
      q.fillStyle = pal.wall;
      q.fillRect(mx - 1.5, my - 30, 3, 30);
      q.fillRect(mx - 2.5, my - 23, 5, 2);
      poly(q, [mx - 1.8, my - 30, mx + 1.8, my - 30, mx, my - 38], '#6f7f84');
      q.fillStyle = pal.wall;
      q.fillRect(mx - 14, my - 8, 12, 8);
      q.beginPath();
      q.arc(mx - 8, my - 8, 5, Math.PI, 0);
      q.fillStyle = '#8a989c';
      q.fill();
    }
    // The last strip fades into the haze where the road meets the hills.
    const grad = q.createLinearGradient(0, h - 26, 0, h);
    grad.addColorStop(0, hexAlpha(pal.fog, 0));
    grad.addColorStop(1, pal.fog);
    q.fillStyle = grad;
    q.fillRect(0, h - 26, lw, 26);
    return c;
  }

  // ---------------------------------------------------------- colours --

  /** Ground colours: [day, sunset]. Fog blends them into the haze far away. */
  const GROUND = [
    ['grassL', [106, 170, 74], [158, 152, 76]],
    ['grassD', [95, 158, 66], [144, 140, 68]],
    ['roadL', [120, 123, 129], [136, 120, 118]],
    ['roadD', [112, 115, 121], [128, 112, 110]],
    ['rumbleW', [238, 238, 234], [252, 228, 204]],
    ['rumbleR', [206, 56, 50], [210, 74, 56]],
    ['lane', [244, 244, 238], [252, 234, 208]],
    ['waterL', [48, 196, 190], [96, 176, 178]],
    ['waterD', [34, 176, 176], [78, 156, 164]],
    ['bank', [206, 194, 162], [216, 178, 144]],
    ['deckL', [206, 198, 180], [224, 188, 156]],
    ['deckD', [193, 185, 167], [212, 176, 146]],
    ['wallL', [230, 222, 204], [244, 206, 170]],
    ['wallD', [214, 206, 188], [230, 192, 158]],
    ['cap', [246, 240, 226], [252, 222, 186]],
    ['white', [246, 246, 242], [252, 236, 214]],
    ['black', [32, 34, 40], [44, 36, 40]],
    ['rock', [141, 138, 126], [152, 126, 114]],
    ['rockLit', [168, 164, 150], [184, 150, 128]],
    ['rockDark', [120, 117, 106], [130, 106, 98]],
    ['rockGreen', [80, 128, 62], [120, 118, 64]],
    ['rim', [190, 186, 176], [204, 176, 154]],
    ['fog', [166, 200, 176], [226, 180, 140]],
  ];
  /** Tunnel colours: lamp-lit, the same all day, fading to black far in. */
  const TUNNEL = [
    ['tFloor', [78, 76, 72]],
    ['tRoadL', [96, 93, 88]],
    ['tRoadD', [88, 85, 80]],
    ['tWallL', [168, 156, 134]],
    ['tWallD', [150, 139, 118]],
    ['tCeil', [62, 60, 57]],
    ['tLamp', [255, 214, 140]],
    ['tKerbY', [222, 178, 60]],
    ['tKerbG', [150, 148, 142]],
  ];
  const C = {};
  GROUND.forEach(([name], i) => (C[name] = i));
  TUNNEL.forEach(([name], i) => (C[name] = GROUND.length + i));
  const NCOL = GROUND.length + TUNNEL.length;
  const LEVELS = 12;
  const TUNNEL_FOG = [24, 22, 20];

  const rgb = (a) => `rgb(${a[0] | 0}, ${a[1] | 0}, ${a[2] | 0})`;
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'road',
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const P = ctx.palette;
      const FONT = P.font;
      const DARK = '#0b1430';
      const track = buildTrack();
      const { segs, N } = track;
      const L = track.length;
      const cpZ = track.checkpoints.map((i) => i * SEG);
      const LW = 2048;
      const FAR_H = 200;
      const MID_H = 140;
      const NEAR_H = 110;
      const CLOUD_H = 150;

      let best = Number(store.get('best', 0)) || 0;
      let autoGas = !!store.get('autogas', false);

      // ------------------------------------------------------ layout --

      let W = 0;
      let H = 0;
      let dpr = 1;
      let horizon = 300;
      let focal = 430;
      let playerZ = 1000;
      let carBottom = 586;
      let art = null;
      let back = null; // the sky and ranges, day and sunset
      let ctl = null; // the touch controls
      const steerL = { x: 0, y: 0, r: 0 };
      const steerR = { x: 0, y: 0, r: 0 };
      const brakeBtn = { x: 0, y: 0, w: 0, h: 0 };
      const gasBtn = { x: 0, y: 0, w: 0, h: 0 };
      const playBtn = { x: 0, y: 0, w: 0, h: 0 };
      const toggleBtn = { x: 0, y: 0, w: 0, h: 0 };
      const againBtn = { x: 0, y: 0, w: 0, h: 0 };

      // ------------------------------------------------------- state --

      let phase = 'start'; // start | count | race | over
      let position = 0; // the camera's z along the loop
      let lap = 0;
      let speed = MAX_SPEED * 0.3;
      let playerX = 0.5;
      let meters = 0;
      let coins = 0;
      let timeLeft = START_TIME;
      let elapsed = 0;
      let countLeft = 0;
      let lastCount = 0;
      let overAt = 0;
      let newBest = false;
      let cheered = false;
      let finalScore = 0;
      let cpPassed = 0;
      let prevCpAbs = 0;
      let nextCpAbs = 0;
      let lastSegAbs = 0;
      let bumpCool = 0;
      let shakeLeft = 0;
      let shakeAmp = 0;
      let steerVis = 0;
      let offRoad = false;
      let rumbleAcc = 0;
      let lastTick = 0;
      let braking = false;
      let sunShown = 0;
      let time = 0;
      let farOff = 300;
      let midOff = 700;
      let nearOff = 100;
      let cloudOff = 0;
      let scorePop = 0;
      let coinPop = 0;
      let bonusText = '';
      let bonusLeft = 0;
      let attractLane = 0.5;
      let bumps = 0;
      const cars = [];
      const held = { left: 0, right: 0, gas: 0, brake: 0 };
      const keys = { left: false, right: false, gas: false, brake: false };
      const pointers = new Map();
      let pressedBtn = null;
      let raf = 0;
      let lastNow = 0;

      // Sparkles from picked-up coins, in screen space.
      const MAXP = 48;
      const px = new Float32Array(MAXP);
      const py = new Float32Array(MAXP);
      const pvx = new Float32Array(MAXP);
      const pvy = new Float32Array(MAXP);
      const plife = new Float32Array(MAXP);
      let pn = 0;

      // The ground colours for the current light, LEVELS steps of fog each.
      const colors = new Array(NCOL * LEVELS).fill('#000');
      let colorKey = -1;
      const col = (id, level = 0) => colors[id * LEVELS + level];

      function updateColors(t) {
        const key = Math.round(t * 48);
        if (key === colorKey) return;
        colorKey = key;
        const tt = key / 48;
        const fog = mix(GROUND[C.fog][1], GROUND[C.fog][2], tt);
        for (let i = 0; i < GROUND.length; i++) {
          const base = mix(GROUND[i][1], GROUND[i][2], tt);
          for (let l = 0; l < LEVELS; l++) colors[i * LEVELS + l] = rgb(mix(base, fog, (l / (LEVELS - 1)) * 0.94));
        }
        for (let i = 0; i < TUNNEL.length; i++) {
          const id = GROUND.length + i;
          for (let l = 0; l < LEVELS; l++) colors[id * LEVELS + l] = rgb(mix(TUNNEL[i][1], TUNNEL_FOG, (l / (LEVELS - 1)) * 0.85));
        }
      }

      // --------------------------------------------------------- art --

      function buildArt() {
        const A = {};
        const add = (name, img, w, h) => (A[name] = { img, w, h });
        add('pine0', paintPine(0), 1400, 3000);
        add('pine1', paintPine(1), 1630, 3500);
        add('pine2', paintPine(2), 1210, 2600);
        add('beech', paintBeech(), 2060, 2400);
        add('bush', paintBush(), 900, 560);
        add('reeds', paintReeds(), 620, 520);
        add('rock', paintRock(false), 900, 600);
        add('cliff', paintRock(true), 3000, 2500);
        add('hay', paintHay(), 700, 1000);
        add('fence', paintFence(), 1500, 430);
        add('house0', paintHouse(0), 2600, 1900);
        add('house1', paintHouse(1), 2600, 2340);
        add('house2', paintHouse(2), 2600, 2340);
        add('mosque', paintMosque(), 3000, 4670);
        add('tower', paintTower(), 1150, 2700);
        add('post', paintPost(), 110, 1500);
        add('banner', paintBanner(FONT), 2440, 400);
        add('coin', paintCoin(), 260, 260);
        const carPx = 300;
        const bodies = [
          ['#f1f1ee', '#cfd0cc'],
          ['#2f6fd6', '#2457ad'],
          ['#f2c230', '#cfa21c'],
          ['#2e9a5a', '#227846'],
          ['#b9c0c7', '#98a0a9'],
          ['#ee7d2e', '#c7621d'],
          ['#1aa3a3', '#128282'],
        ];
        A.traffic = bodies.map(([b, s]) => ({ img: paintCar(carPx, b, s), w: 400, h: 320, half: 400 / ROAD / 2, big: false }));
        A.bus = { img: paintBus(340), w: 540, h: 648, half: 540 / ROAD / 2, big: true };
        A.trucks = ['#d8342c', '#2a6fdb', '#2e9a5a'].map((band) => ({ img: paintTruck(340, band), w: 540, h: 637, half: 540 / ROAD / 2, big: true }));
        art = A;
      }

      /** Everything sized to the screen: sky, ranges, the player's car, the controls. */
      function buildScreenArt() {
        const skyH = horizon + 40;
        const make = (pal) => ({
          sky: paintSkyCanvas(W, skyH, dpr, pal),
          clouds: paintClouds(LW, CLOUD_H, dpr, pal),
          far: paintFar(LW, FAR_H, dpr, pal),
          mid: paintMid(LW, MID_H, dpr, pal),
          near: paintNear(LW, NEAR_H, dpr, pal),
        });
        back = { day: make(SKIES.day), sunset: make(SKIES.sunset), skyH };
        // What is drawn each frame: day and sunset mixed for the current light,
        // redone a layer at a time as the light changes, never all in one frame.
        const blank = (src) => makeCanvas(src.width, src.height).c;
        back.now = {};
        for (const name of BACK_LAYERS) back.now[name] = blank(back.day[name]);
        back.mixed = -1;
        back.queue = [];
        for (const name of BACK_LAYERS) mixLayer(name, Math.round(sunShown * LIGHT_STEPS) / LIGHT_STEPS);
        back.mixed = Math.round(sunShown * LIGHT_STEPS);
        const pw = (PLAYER_W * focal) / playerZ;
        art.playerW = pw;
        art.player = paintCar(Math.round(pw * dpr), '#d93a32', '#b02b25');
        art.playerBrake = paintCar(Math.round(pw * dpr), '#d93a32', '#b02b25', true);
        ctl = buildControls();
      }

      function buildControls() {
        const r = steerL.r;
        const steer = (dir, lit) => {
          const size = Math.ceil((r + 4) * 2);
          const { c, q } = makeCanvas(size * dpr, size * dpr);
          q.scale(dpr, dpr);
          const m = size / 2;
          circle(q, m, m, r, lit ? '#f0f9ff' : 'rgba(10, 20, 36, 0.55)');
          q.strokeStyle = lit ? '#f0f9ff' : 'rgba(240, 249, 255, 0.75)';
          q.lineWidth = 3;
          q.beginPath();
          q.arc(m, m, r - 1.5, 0, TAU);
          q.stroke();
          const s = r * 0.3;
          q.fillStyle = lit ? DARK : '#f0f9ff';
          q.beginPath();
          q.moveTo(m + dir * s * 1.1, m);
          q.lineTo(m - dir * s * 0.7, m - s * 1.15);
          q.lineTo(m - dir * s * 0.7, m + s * 1.15);
          q.closePath();
          q.fill();
          return c;
        };
        const pedal = (b, label, litColor, lit) => {
          const { c, q } = makeCanvas(b.w * dpr, b.h * dpr);
          q.scale(dpr, dpr);
          rect(q, 0, 0, b.w, b.h, lit ? litColor : 'rgba(10, 20, 36, 0.55)', 22);
          q.strokeStyle = lit ? litColor : 'rgba(240, 249, 255, 0.75)';
          q.lineWidth = 3;
          q.beginPath();
          q.roundRect(1.5, 1.5, b.w - 3, b.h - 3, 21);
          q.stroke();
          const ink = lit ? DARK : 'rgba(240, 249, 255, 0.9)';
          const bars = Math.max(2, Math.floor((b.h - 86) / 26));
          for (let k = 0; k < bars; k++) rect(q, 24, 24 + k * 26, b.w - 48, 10, lit ? 'rgba(11, 20, 48, 0.28)' : 'rgba(240, 249, 255, 0.22)', 5);
          q.fillStyle = ink;
          q.font = `600 ${label.length > 5 ? 18 : label.length > 3 ? 23 : 28}px ${FONT}`;
          q.textAlign = 'center';
          q.textBaseline = 'middle';
          q.fillText(label, b.w / 2, b.h - 34);
          return c;
        };
        return {
          left: steer(-1, false),
          leftLit: steer(-1, true),
          right: steer(1, false),
          rightLit: steer(1, true),
          size: Math.ceil((r + 4) * 2),
          gas: pedal(gasBtn, 'GAS', '#6ee7b7', false),
          gasLit: pedal(gasBtn, 'GAS', '#6ee7b7', true),
          brake: pedal(brakeBtn, 'KOČNICA', '#fb7185', false),
          brakeLit: pedal(brakeBtn, 'KOČNICA', '#fb7185', true),
        };
      }

      function layout(w, h) {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        horizon = Math.round(H * 0.5);
        focal = (W / 2) * DEPTH;
        carBottom = H - 14;
        playerZ = (CAM_H * focal) / (carBottom - horizon);
        const r = Math.round(clamp(H * 0.115, 52, 72));
        steerL.r = r;
        steerR.r = r;
        steerL.x = 28 + r;
        steerL.y = H - 28 - r;
        steerR.x = steerL.x + r * 2 + 20;
        steerR.y = steerL.y;
        gasBtn.w = 120;
        gasBtn.h = Math.round(clamp(H * 0.33, 150, 210));
        gasBtn.x = W - 28 - gasBtn.w;
        gasBtn.y = H - 28 - gasBtn.h;
        brakeBtn.w = 112;
        brakeBtn.h = Math.round(gasBtn.h * 0.78);
        brakeBtn.x = gasBtn.x - 20 - brakeBtn.w;
        brakeBtn.y = H - 28 - brakeBtn.h;
        if (!art) buildArt();
        buildScreenArt();
        render(performance.now());
      }

      // ------------------------------------------------------- sound --

      let engine = null;
      let noiseBuf = null;

      function engineStart() {
        if (engine || sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        const out = sound.output();
        const t = a.currentTime;
        const o1 = a.createOscillator();
        o1.type = 'sawtooth';
        o1.frequency.value = 52;
        const o2 = a.createOscillator();
        o2.type = 'square';
        o2.frequency.value = 26;
        const o2g = a.createGain();
        o2g.gain.value = 0.5;
        const lp = a.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 340;
        lp.Q.value = 1.4;
        const vol = a.createGain();
        vol.gain.setValueAtTime(0, t);
        vol.gain.linearRampToValueAtTime(0.03, t + 0.6);
        o1.connect(lp);
        o2.connect(o2g);
        o2g.connect(lp);
        lp.connect(vol);
        vol.connect(out);
        const echo = a.createGain();
        echo.gain.value = 0;
        vol.connect(echo);
        echo.connect(sound.echo());
        if (!noiseBuf || noiseBuf.sampleRate !== a.sampleRate) {
          noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
          const d = noiseBuf.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        const ns = a.createBufferSource();
        ns.buffer = noiseBuf;
        ns.loop = true;
        const bp = a.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 700;
        bp.Q.value = 0.5;
        const wind = a.createGain();
        wind.gain.value = 0;
        ns.connect(bp);
        bp.connect(wind);
        wind.connect(out);
        o1.start(t);
        o2.start(t);
        ns.start(t);
        engine = { a, o1, o2, o2g, lp, vol, echo, ns, bp, wind, nodes: [o1, o2, o2g, lp, vol, echo, ns, bp, wind] };
      }

      function engineUpdate(pct, inTunnel) {
        if (!engine) return;
        const t = engine.a.currentTime;
        // Four soft gears: the pitch climbs, then drops a little at each change.
        const gear = Math.min(3, Math.floor(pct * 4));
        const within = clamp(pct * 4 - gear, 0, 1);
        const rpm = 0.3 + 0.7 * within * (gear === 3 ? 1 : 0.92) + gear * 0.08;
        const f = 44 + rpm * 62;
        engine.o1.frequency.setTargetAtTime(f, t, 0.05);
        engine.o2.frequency.setTargetAtTime(f / 2 + 0.7, t, 0.05);
        engine.lp.frequency.setTargetAtTime(260 + rpm * 520, t, 0.08);
        engine.vol.gain.setTargetAtTime(0.03 + 0.02 * pct, t, 0.1);
        engine.wind.gain.setTargetAtTime(0.03 * pct * pct, t, 0.2);
        engine.bp.frequency.setTargetAtTime(500 + 900 * pct, t, 0.2);
        engine.echo.gain.setTargetAtTime(inTunnel ? 0.5 : 0, t, 0.15);
      }

      function engineStop(fast) {
        if (!engine) return;
        const e = engine;
        engine = null;
        const t = e.a.currentTime;
        const d = fast ? 0.03 : 0.6;
        for (const gp of [e.vol.gain, e.wind.gain, e.echo.gain]) {
          gp.cancelScheduledValues(t);
          gp.setValueAtTime(gp.value, t);
          gp.linearRampToValueAtTime(0, t + d);
        }
        for (const s of [e.o1, e.o2, e.ns]) {
          try {
            s.stop(t + d + 0.02);
          } catch {
            /* already stopped */
          }
        }
        e.o1.onended = () => e.nodes.forEach((n) => n.disconnect());
      }

      const unMute = sound.onChange((muted) => {
        if (muted) engineStop(true);
        else if (phase === 'count' || phase === 'race') engineStart();
      });

      const sfx = {
        // A coin dropping into the tray: two short metallic clinks, no ringing.
        coin: () => {
          sound.fx.clink(2350, { vol: 0.12 });
          sound.fx.clink(3100, { vol: 0.08, when: 0.06 });
        },
        // Through the checkpoint: a friendly beep-beep of the horn.
        checkpoint: () => {
          sound.fx.horn(392, { dur: 0.09, vol: 0.12, lp: 1600 });
          sound.fx.horn(392, { dur: 0.16, vol: 0.12, lp: 1600, when: 0.16 });
        },
        bump: (k) => {
          sound.noise({ type: 'lowpass', freq: 340, sweep: 90, dur: 0.22, vol: 0.14 * k, attack: 0.005 });
          sound.tone({ freq: 120, type: 'sine', glide: 62, dur: 0.2, vol: 0.13 * k, echo: 0 });
        },
        rumble: () => sound.noise({ type: 'lowpass', freq: 230, dur: 0.09, vol: 0.05, attack: 0.01 }),
        tick: () => sound.tone({ freq: 988, type: 'sine', dur: 0.09, vol: 0.075, echo: 0.05 }),
        count: () => sound.tone({ freq: 660, type: 'triangle', dur: 0.2, vol: 0.12, echo: 0.1 }),
        // The start light: the countdown's beep, higher and held.
        go: () => sound.tone({ freq: 1320, type: 'triangle', dur: 0.55, hold: 0.3, vol: 0.12, echo: 0.1 }),
      };

      // ----------------------------------------------------- the road --

      const segAt = (z) => segs[Math.floor((((z % L) + L) % L) / SEG) % N];
      const wrapZ = (z) => ((z % L) + L) % L;
      /** The shortest signed distance from b to a along the loop. */
      const wrapD = (d) => {
        d = ((d % L) + L) % L;
        return d > L / 2 ? d - L : d;
      };
      const abs = () => lap * L + position;

      function moveBy(dz) {
        position += dz;
        while (position >= L) {
          position -= L;
          lap++;
        }
        while (position < 0) {
          position += L;
          lap--;
        }
      }

      function cpAfter(a) {
        for (let l = Math.floor(a / L); ; l++) {
          for (const z of cpZ) if (l * L + z > a + 1) return l * L + z;
        }
      }

      function placeCar(car) {
        const s = segAt(car.z);
        if (s === car.seg) return;
        if (car.seg) {
          const list = car.seg.cars;
          const at = list.indexOf(car);
          if (at >= 0) list.splice(at, 1);
        }
        s.cars.push(car);
        car.seg = s;
      }

      function resetTraffic() {
        for (const car of cars) {
          const list = car.seg.cars;
          list.splice(list.indexOf(car), 1);
        }
        cars.length = 0;
        const rnd = Math.random;
        const count = 30;
        for (let k = 0; k < count; k++) {
          const r = rnd();
          const type = r < 0.12 ? art.bus : r < 0.26 ? art.trucks[k % art.trucks.length] : art.traffic[k % art.traffic.length];
          const z = wrapZ(position + (40 + ((k + rnd() * 0.7) / count) * (N - 60)) * SEG);
          const base = MAX_SPEED * (type.big ? 0.17 + rnd() * 0.08 : 0.22 + rnd() * 0.16);
          const car = { z, o: k % 2 ? 0.5 : -0.5, base, cur: base, type, seg: null };
          placeCar(car);
          cars.push(car);
        }
      }

      function updateCars(dt) {
        const pz = position + playerZ;
        for (const car of cars) {
          let target = car.base;
          for (const o of cars) {
            if (o === car || o.o !== car.o) continue;
            const d = wrapD(o.z - car.z);
            if (d > 0 && d < 1000 && o.cur < target) target = o.cur;
          }
          // Traffic never drives into the player from behind.
          const d = wrapD(pz - car.z);
          if (d > 0 && d < 800 && Math.abs(car.o - playerX) < car.type.half + PLAYER_HALF && speed < target) target = speed;
          car.cur = target < car.cur ? target : car.cur + (target - car.cur) * Math.min(1, dt * 2);
          car.z = wrapZ(car.z + car.cur * dt);
          placeCar(car);
        }
      }

      function shake(amount, ms) {
        if (amount >= shakeAmp * (shakeLeft / 400)) {
          shakeAmp = amount;
          shakeLeft = ms;
        }
      }

      function bump(k) {
        bumps++;
        bumpCool = 0.5;
        shake(7 * k, 380);
        sfx.bump(k);
      }

      function score() {
        return Math.floor(meters / 5) + coins * 10;
      }

      function collectCoin(x, y) {
        coins++;
        coinPop = 1;
        scorePop = 1;
        sfx.coin();
        for (let i = 0; i < 10 && pn < MAXP; i++) {
          const a = (i / 10) * TAU;
          const v = 120 + Math.random() * 120;
          px[pn] = x;
          py[pn] = y;
          pvx[pn] = Math.cos(a) * v;
          pvy[pn] = Math.sin(a) * v - 60;
          plife[pn] = 0.5 + Math.random() * 0.3;
          pn++;
        }
      }

      // ------------------------------------------------------ phases --

      function startCount() {
        phase = 'count';
        countLeft = 2.4;
        lastCount = 4;
        timeLeft = START_TIME;
        elapsed = 0;
        meters = 0;
        coins = 0;
        cpPassed = 0;
        newBest = false;
        cheered = false;
        bumpCool = 0;
        pn = 0;
        for (const s of segs) if (s.coin) s.coin.lap = -1;
        const pAbs = abs() + playerZ;
        prevCpAbs = pAbs;
        nextCpAbs = cpAfter(pAbs);
        lastSegAbs = Math.floor(pAbs / SEG);
        ctx.setBusy(true);
        engineStart();
        invalidate();
      }

      function finish() {
        phase = 'over';
        timeLeft = 0;
        overAt = time;
        finalScore = score();
        newBest = finalScore > best && finalScore > 0;
        if (newBest) {
          best = finalScore;
          store.set('best', best);
        }
        engineStop(false);
        ctx.setBusy(false);
        sound.ui.lose();
        releaseAll();
      }

      function releaseAll() {
        held.left = held.right = held.gas = held.brake = 0;
        for (const [id, p] of pointers) if (p.kind !== 'button') pointers.delete(id);
      }

      // ------------------------------------------------------ update --

      function update(dt) {
        time += dt;
        const pSeg = segAt(position + playerZ);
        const pct = speed / MAX_SPEED;
        let steer = 0;
        let gas = false;
        let brake = false;
        if (phase === 'race') {
          const right = held.right > 0 || keys.right;
          const left = held.left > 0 || keys.left;
          steer = (right ? 1 : 0) - (left ? 1 : 0);
          brake = held.brake > 0 || keys.brake;
          gas = !brake && (autoGas || held.gas > 0 || keys.gas);
        } else if (phase === 'start') {
          // The start screen drives itself: steady, and round slower cars.
          const pz = position + playerZ;
          let blocked = false;
          for (const car of cars) {
            const d = wrapD(car.z - pz);
            if (d > 0 && d < 5200 && car.o === attractLane) blocked = true;
          }
          if (blocked) {
            const other = -attractLane;
            let clear = true;
            for (const car of cars) {
              const d = wrapD(car.z - pz);
              if (d > -900 && d < 3000 && car.o === other) clear = false;
            }
            if (clear) attractLane = other;
          }
          const want = attractLane + pSeg.curve * pct * CENTRIFUGAL * 0.6;
          steer = clamp((want - playerX) * 4, -1, 1);
          gas = speed < MAX_SPEED * 0.34;
        } else {
          brake = true;
        }

        // Steering works at any speed above a crawl, and curves pull outwards.
        const moving = speed > 30 ? 1 : 0;
        const dx = dt * 2 * Math.min(1, 0.4 + pct) * moving;
        playerX += steer * dx;
        playerX -= dt * 2 * pct * pct * pSeg.curve * CENTRIFUGAL;
        steerVis += (steer - steerVis) * Math.min(1, dt * 10);

        if (phase === 'over') speed += BRAKING * 0.35 * dt;
        else if (phase === 'count') speed += BRAKING * dt;
        else if (gas) speed += ACCEL * (1 - pct * 0.55) * dt;
        else if (brake) speed += BRAKING * dt;
        else speed += DECEL * dt;
        braking = brake && speed > 0;

        const limit = pSeg.tunnel ? TUNNEL_W - PLAYER_HALF - 0.1 : pSeg.bridge ? PARAPET - PLAYER_HALF - 0.06 : 1.6;
        if (Math.abs(playerX) > limit) {
          // Eased back in, so meeting a parapet or a tunnel wall is a nudge, not a jump.
          const over = Math.abs(playerX) - limit;
          playerX = Math.sign(playerX) * (limit + (over < 0.02 ? 0 : over * Math.max(0, 1 - dt * 12)));
          if ((pSeg.tunnel || pSeg.bridge) && phase === 'race' && speed > OFF_LIMIT) {
            speed -= MAX_SPEED * 0.6 * dt;
            if (bumpCool <= 0) bump(0.5);
          }
        }
        offRoad = Math.abs(playerX) > 1.04 && !pSeg.tunnel && !pSeg.bridge;
        if (offRoad && speed > OFF_LIMIT) speed += OFF_DECEL * dt;
        speed = clamp(speed, 0, MAX_SPEED);

        const before = abs();
        moveBy(speed * dt);
        const travelled = abs() - before;
        if (phase === 'race') meters += travelled / UNITS_PER_M;

        // The ranges slide sideways in the curves, the nearest the most.
        const turned = (pSeg.curve * travelled) / SEG;
        farOff += turned * 0.25;
        midOff += turned * 0.5;
        nearOff += turned * 0.9;
        cloudOff += dt * 5 + turned * 0.15;

        updateCars(dt);
        if (bumpCool > 0) bumpCool -= dt;

        if (phase === 'race') {
          // Cars: running into one's back, or rubbing alongside.
          const pz = position + playerZ;
          const ps = segAt(pz);
          if (bumpCool <= 0) {
            for (let k = -2; k <= 2 && bumpCool <= 0; k++) {
              const s = segs[(ps.i + k + N) % N];
              for (const car of s.cars) {
                if (Math.abs(playerX - car.o) >= PLAYER_HALF + car.type.half - 0.05) continue;
                const d = wrapD(car.z - pz);
                if (d >= 0 && d < 420 && speed > car.cur) {
                  speed = car.cur * 0.6;
                  moveBy(d - 420);
                  bump(1);
                  break;
                }
                if (d < 0 && d > -380) {
                  playerX += (playerX >= car.o ? 1 : -1) * 0.14;
                  speed *= 0.85;
                  bump(0.6);
                  break;
                }
              }
            }
          }
          // Coins on the segments passed since the last frame.
          const pAbs = abs() + playerZ;
          const now = Math.floor(pAbs / SEG);
          for (let a = Math.max(lastSegAbs + 1, now - 8); a <= now; a++) {
            const s = segs[((a % N) + N) % N];
            const segLap = Math.floor(a / N);
            if (s.coin && s.coin.lap !== segLap && Math.abs(playerX - s.coin.o) < 0.38) {
              s.coin.lap = segLap;
              collectCoin(W / 2, carBottom - 90);
            }
          }
          lastSegAbs = now;
          // Checkpoints.
          if (pAbs >= nextCpAbs) {
            const bonus = Math.max(15, Math.round(26 - cpPassed * 1.5));
            cpPassed++;
            timeLeft += bonus;
            prevCpAbs = nextCpAbs;
            nextCpAbs = cpAfter(nextCpAbs);
            bonusText = `+${bonus} s`;
            bonusLeft = 1.6;
            sfx.checkpoint();
          }
          // The clock.
          elapsed += dt;
          timeLeft -= dt;
          const whole = Math.ceil(timeLeft);
          if (timeLeft > 0 && whole <= 5 && whole !== lastTick) {
            lastTick = whole;
            sfx.tick();
          }
          if (whole > 5) lastTick = 0;
          if (offRoad && speed > MAX_SPEED * 0.1) {
            rumbleAcc += dt;
            if (rumbleAcc > 0.11) {
              rumbleAcc = 0;
              sfx.rumble();
            }
            if (shakeLeft <= 0) shake(2 + 2 * pct, 90);
          }
          if (timeLeft <= 0) finish();
        } else if (phase === 'count') {
          countLeft -= dt;
          const n = Math.ceil(countLeft / 0.8);
          if (n !== lastCount) {
            lastCount = n;
            if (n > 0) sfx.count();
          }
          if (countLeft <= 0) {
            phase = 'race';
            sfx.go();
            bonusText = 'KRENI!';
            bonusLeft = 0.9;
            lastSegAbs = Math.floor((abs() + playerZ) / SEG);
          }
        }

        engineUpdate(speed / MAX_SPEED, pSeg.tunnel);
        const sunTarget = phase === 'start' ? 0.06 : clamp(elapsed / SUNSET_S, 0, 1);
        sunShown += (sunTarget - sunShown) * Math.min(1, dt * 0.8);
        if (shakeLeft > 0) shakeLeft = Math.max(0, shakeLeft - dt * 1000);
        if (scorePop > 0) scorePop = Math.max(0, scorePop - dt * 3.5);
        if (coinPop > 0) coinPop = Math.max(0, coinPop - dt * 3.5);
        if (bonusLeft > 0) bonusLeft = Math.max(0, bonusLeft - dt);
        for (let i = 0; i < pn; ) {
          plife[i] -= dt;
          if (plife[i] <= 0) {
            pn--;
            px[i] = px[pn];
            py[i] = py[pn];
            pvx[i] = pvx[pn];
            pvy[i] = pvy[pn];
            plife[i] = plife[pn];
            continue;
          }
          px[i] += pvx[i] * dt;
          py[i] += pvy[i] * dt;
          pvy[i] += 500 * dt;
          i++;
        }
      }

      // ----------------------------------------------------- drawing --

      let g = null; // the canvas context
      const order = new Array(DRAW);
      /** A tunnel mountain's outline: [x in road half-widths, height]. */
      const PROFILE = [
        [-17, 0],
        [-15, 2400],
        [-12, 3500],
        [-9, 3900],
        [-6.5, 4300],
        [-4, 4500],
        [-2, 4900],
        [0, 5100],
        [2, 5400],
        [4, 5300],
        [6.5, 4700],
        [9, 4300],
        [12, 3300],
        [15, 2200],
        [17, 0],
      ];

      function quad(x1, y1, x2, y2, x3, y3, x4, y4, color) {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.lineTo(x3, y3);
        g.lineTo(x4, y4);
        g.closePath();
        g.fill();
      }

      const BACK_LAYERS = ['sky', 'clouds', 'far', 'mid', 'near'];
      const LIGHT_STEPS = 60;

      function mixLayer(name, t) {
        const out = back.now[name];
        const q = out.getContext('2d');
        q.globalAlpha = 1;
        q.clearRect(0, 0, out.width, out.height);
        if (t < 0.995) q.drawImage(back.day[name], 0, 0);
        if (t > 0.005) {
          q.globalAlpha = t;
          q.drawImage(back.sunset[name], 0, 0);
          q.globalAlpha = 1;
        }
      }

      /** Keeps the mixed backdrop in step with the light, one layer per frame. */
      function stepLight() {
        if (back.queue.length) {
          mixLayer(back.queue.shift(), back.mixed / LIGHT_STEPS);
          return;
        }
        const step = Math.round(sunShown * LIGHT_STEPS);
        if (step !== back.mixed) {
          back.mixed = step;
          back.queue = BACK_LAYERS.slice();
        }
      }

      function tile(img, off, y, h) {
        let x = -(((off % LW) + LW) % LW);
        if (x > -12) x -= LW;
        for (; x < W + 12; x += LW) g.drawImage(img, x, y, LW, h);
      }

      function layer(name, off, y, h) {
        tile(back.now[name], off, y, h);
      }

      function drawBackground(groundTop) {
        const t = sunShown;
        stepLight();
        g.drawImage(back.now.sky, -12, -12, W + 24, back.skyH + 12);
        // The sun sinks towards the peaks as the race goes on.
        const sx = W * 0.79;
        const sy = lerp(92, horizon - 112, t);
        circle(g, sx, sy, lerp(SKIES.day.sunR, SKIES.sunset.sunR, t), rgb(mix([255, 246, 216], [255, 196, 110], t)));
        layer('clouds', cloudOff, 28, CLOUD_H);
        layer('far', farOff, horizon + 14 - FAR_H, FAR_H);
        layer('mid', midOff, horizon + 14 - MID_H, MID_H);
        layer('near', nearOff, horizon + 14 - NEAR_H, NEAR_H);
        // Haze between the hills and the farthest road, only where the road leaves a gap.
        if (groundTop > horizon + 13) {
          g.fillStyle = col(C.fog);
          g.fillRect(-12, horizon + 13, W + 24, groundTop - horizon - 12);
        }
      }

      /** Projects the road; returns the screen y of the farthest ground drawn. */
      function project() {
        const base = segAt(position);
        const basePct = (position % SEG) / SEG;
        const pz = position + playerZ;
        const pSeg = segAt(pz);
        const pPct = (((pz % SEG) + SEG) % SEG) / SEG;
        const camY = lerp(pSeg.y1, pSeg.y2, pPct) + CAM_H;
        const camX = playerX * ROAD;
        const cx = W / 2;
        let maxy = H;
        let x = 0;
        let dx = -(base.curve * basePct);
        for (let n = 0; n < DRAW; n++) {
          const s = segs[(base.i + n) % N];
          const looped = s.i < base.i;
          s.lap = lap + (looped ? 1 : 0);
          const z1 = s.i * SEG + (looped ? L : 0) - position;
          s.z1 = z1;
          order[n] = s;
          if (z1 <= NEAR) {
            s.vis = false;
            x += dx;
            dx += s.curve;
            continue;
          }
          const sc1 = focal / z1;
          const sc2 = focal / (z1 + SEG);
          s.sc1 = sc1;
          s.sc2 = sc2;
          s.sx1 = cx + (x - camX) * sc1;
          s.sx2 = cx + (x + dx - camX) * sc2;
          s.sy1 = Math.round(horizon - (s.y1 - camY) * sc1);
          s.sy2 = Math.round(horizon - (s.y2 - camY) * sc2);
          s.sw1 = ROAD * sc1;
          s.sw2 = ROAD * sc2;
          const f = n / DRAW;
          s.fog = Math.min(LEVELS - 1, Math.round((1 - Math.exp(-f * f * 3.2)) * (LEVELS - 1) * 1.04));
          x += dx;
          dx += s.curve;
          s.vis = s.sy2 < s.sy1 && s.sy2 < maxy;
          if (s.vis) maxy = s.sy2;
        }
        return maxy;
      }

      function band(s, side, a, b, color) {
        const { sx1, sx2, sw1, sw2, sy1, sy2 } = s;
        quad(sx1 + side * a * sw1, sy1, sx1 + side * b * sw1, sy1, sx2 + side * b * sw2, sy2, sx2 + side * a * sw2, sy2, color);
      }

      function drawSegment(s, wave) {
        const alt = ((s.i / RUMBLE) | 0) & 1;
        const f = s.fog;
        const { sx1, sx2, sw1, sw2, sy1, sy2 } = s;
        const fillBand = (color) => {
          g.fillStyle = color;
          g.fillRect(-12, sy2, W + 24, sy1 - sy2);
        };
        if (s.tunnel) {
          fillBand(col(C.tFloor, f));
          band(s, -1, -1.12, 1.12, col(alt ? C.tKerbY : C.tKerbG, f));
          band(s, -1, -1, 1, col(alt ? C.tRoadL : C.tRoadD, f));
          if (alt) band(s, 1, -1 / 36, 1 / 36, col(C.lane, Math.min(LEVELS - 1, f + 2)));
          return;
        }
        if (s.bridge) {
          fillBand(col(((s.i + wave) >> 1) & 1 ? C.waterL : C.waterD, f));
          band(s, 1, -PARAPET, PARAPET, col((s.i >> 1) & 1 ? C.deckL : C.deckD, f));
          return;
        }
        fillBand(col(alt ? C.grassL : C.grassD, f));
        if (s.river) {
          const r = s.river;
          band(s, r, RIVER_IN - 0.14, RIVER_IN, col(C.bank, f));
          band(s, r, RIVER_IN, RIVER_OUT, col(((s.i + wave) >> 1) & 1 ? C.waterL : C.waterD, f));
          band(s, r, RIVER_OUT, RIVER_OUT + 0.14, col(C.bank, f));
        }
        const r1 = sw1 * (8 / 7);
        const r2 = sw2 * (8 / 7);
        quad(sx1 - r1, sy1, sx1 + r1, sy1, sx2 + r2, sy2, sx2 - r2, sy2, col(alt ? C.rumbleW : C.rumbleR, f));
        quad(sx1 - sw1, sy1, sx1 + sw1, sy1, sx2 + sw2, sy2, sx2 - sw2, sy2, col(alt ? C.roadL : C.roadD, f));
        if (s.line) {
          for (let k = 0; k < 10; k++) {
            const a = -1 + k * 0.2;
            band(s, 1, a, a + 0.2, col((k + s.i) & 1 ? C.white : C.black, f));
          }
        } else if (alt) {
          band(s, 1, -1 / 36, 1 / 36, col(C.lane, f));
        }
      }

      function drawTunnel(s) {
        const f = s.fog;
        const t1 = TUNNEL_W * s.sw1;
        const t2 = TUNNEL_W * s.sw2;
        const c1 = s.sy1 - TUNNEL_H * s.sc1;
        const c2 = s.sy2 - TUNNEL_H * s.sc2;
        const xl1 = s.sx1 - t1;
        const xr1 = s.sx1 + t1;
        const xl2 = s.sx2 - t2;
        const xr2 = s.sx2 + t2;
        // Each piece reaches a pixel into the one behind it, so no seams show.
        const wall = col((s.i >> 2) & 1 ? C.tWallL : C.tWallD, f);
        quad(xl1, s.sy1, xl2 + 1, s.sy2, xl2 + 1, c2, xl1, c1, wall);
        quad(xr1, s.sy1, xr2 - 1, s.sy2, xr2 - 1, c2, xr1, c1, wall);
        quad(xl1, c1, xr1, c1, xr2, c2 + 1, xl2, c2 + 1, col(C.tCeil, f));
        if (s.i % 5 === 0) {
          // Lamps along the ceiling.
          const m2 = lerp(s.sx1, s.sx2, 0.6);
          const cm = lerp(c1, c2, 0.6);
          const w1 = s.sw1 * 0.2;
          const w2 = lerp(s.sw1, s.sw2, 0.6) * 0.2;
          quad(s.sx1 - w1, c1, s.sx1 + w1, c1, m2 + w2, cm, m2 - w2, cm, col(C.tLamp, Math.max(0, f - 5)));
        }
      }

      function drawPortal(s) {
        const sc = s.sc1;
        const x = s.sx1;
        const y = s.sy1;
        const w = s.sw1;
        const f = s.fog;
        const hw = TUNNEL_W * w;
        const ya = y - ARCH_AT * sc;
        const ah = (TUNNEL_H - ARCH_AT) * sc;
        const hole = (k) => {
          g.moveTo(x - hw * k, y);
          g.lineTo(x - hw * k, ya);
          g.ellipse(x, ya, hw * k, ah * k + (k - 1) * hw * 0.3, 0, Math.PI, TAU);
          g.lineTo(x + hw * k, y);
          g.closePath();
        };
        g.beginPath();
        g.moveTo(x + PROFILE[0][0] * w, y);
        for (const [px, ph] of PROFILE) g.lineTo(x + px * w, y - ph * sc);
        g.closePath();
        hole(1.16);
        g.fillStyle = col(C.rock, f);
        g.fill('evenodd');
        // A sunlit face, darker layers in the limestone, moss at the foot.
        g.save();
        g.clip('evenodd');
        quad(x + hw * 1.6, y, x + hw * 1.6, y - 2600 * sc, x + 6 * w, y - 3900 * sc, x + 13 * w, y, col(C.rockLit, f));
        quad(x + 6 * w, y - 3900 * sc, x + 9 * w, y - 3500 * sc, x + 12.5 * w, y - 2200 * sc, x + 13 * w, y, col(C.rockLit, f));
        const strata = (h0, h1, tilt, color) => {
          quad(x - 18 * w, y - (h0 - tilt) * sc, x + 18 * w, y - (h0 + tilt) * sc, x + 18 * w, y - (h1 + tilt) * sc, x - 18 * w, y - (h1 - tilt) * sc, color);
        };
        strata(1050, 1250, 160, col(C.rockDark, f));
        strata(2500, 2620, -120, col(C.rockDark, f));
        strata(3700, 3800, 90, col(C.rockDark, f));
        strata(0, 260, 0, col(C.rockGreen, f));
        g.restore();
        // Grass and pines on the ridge, a sunlit face on the right.
        g.beginPath();
        for (const [px, ph] of PROFILE) g.lineTo(x + px * w, y - ph * sc);
        for (let k = PROFILE.length - 1; k >= 0; k--) {
          const [px, ph] = PROFILE[k];
          g.lineTo(x + px * w, y - Math.max(0, ph - 650) * sc);
        }
        g.closePath();
        g.fillStyle = col(C.rockGreen, f);
        g.fill();
        // The stone ring round the opening.
        g.beginPath();
        hole(1.16);
        hole(1);
        g.fillStyle = col(C.rim, f);
        g.fill('evenodd');
      }

      function drawTunnelFrame() {
        for (let n = 0; n < 4; n++) {
          const s = order[n];
          if (!s.tunnel || s.z1 <= NEAR) continue;
          const t1 = TUNNEL_W * s.sw1;
          const c1 = s.sy1 - TUNNEL_H * s.sc1;
          g.beginPath();
          g.rect(-20, -20, W + 40, H + 40);
          g.moveTo(s.sx1 - t1, s.sy1);
          g.lineTo(s.sx1 - t1, c1);
          g.lineTo(s.sx1 + t1, c1);
          g.lineTo(s.sx1 + t1, s.sy1);
          g.closePath();
          g.fillStyle = col(C.tWallD);
          g.fill('evenodd');
          return;
        }
      }

      function drawParapets(s) {
        const f = s.fog;
        const wall = col((s.i >> 1) & 1 ? C.wallL : C.wallD, f);
        const cap = col(C.cap, f);
        for (let side = -1; side <= 1; side += 2) {
          const xa = s.sx1 + side * PARAPET * s.sw1;
          const xb = s.sx2 + side * PARAPET * s.sw2;
          const ta = s.sy1 - PARAPET_H * s.sc1;
          const tb = s.sy2 - PARAPET_H * s.sc2;
          const xo = xb - side;
          quad(xa, s.sy1, xo, s.sy2, xo, tb, xa, ta, wall);
          quad(xa, ta, xo, tb, xo, tb - 44 * s.sc2, xa, ta - 44 * s.sc1, cap);
        }
      }

      function sprite(a, s, o, yOff) {
        const w = a.w * s.sc1;
        if (w < 2) return;
        const x = s.sx1 + o * s.sw1 - w / 2;
        if (x > W + 12 || x + w < -12) return;
        const h = a.h * s.sc1;
        g.drawImage(a.img, x, s.sy1 - h - yOff * s.sc1, w, h);
      }

      function drawGate(s) {
        sprite(art.post, s, -1.22, 0);
        sprite(art.post, s, 1.22, 0);
        const xl = s.sx1 - 1.2 * s.sw1;
        const xr = s.sx1 + 1.2 * s.sw1;
        g.drawImage(art.banner.img, xl, s.sy1 - 1500 * s.sc1, xr - xl, art.banner.h * s.sc1);
      }

      function drawCoin(s) {
        const size = art.coin.w * s.sc1;
        if (size < 1) return;
        const spin = Math.max(0.16, Math.abs(Math.cos(time * 3 + s.i * 0.7)));
        const w = size * spin;
        const x = s.sx1 + s.coin.o * s.sw1;
        g.drawImage(art.coin.img, x - w / 2, s.sy1 - (150 + art.coin.h) * s.sc1, w, size);
      }

      function drawCars(s) {
        for (const car of s.cars) {
          if (s.z1 < 320) continue; // right under the camera: off the bottom anyway
          const t = (car.z % SEG) / SEG;
          const sc = lerp(s.sc1, s.sc2, t);
          const w = car.type.w * sc;
          const h = car.type.h * sc;
          const x = lerp(s.sx1, s.sx2, t) + car.o * ROAD * sc;
          const y = lerp(s.sy1, s.sy2, t);
          g.drawImage(car.type.img, x - w / 2, y - h + h * 0.035, w, h);
        }
      }

      function drawRoad() {
        const wave = Math.floor(time * 8);
        let portal = false;
        for (let n = DRAW - 1; n >= 0; n--) {
          const s = order[n];
          if (s.z1 <= NEAR) continue;
          if (s.vis) drawSegment(s, wave);
          if (s.tunnel) drawTunnel(s);
          else if (s.bridge) drawParapets(s);
          if (s.portal) {
            drawPortal(s);
            portal = true;
          }
          if (s.gate) drawGate(s);
          for (const sp of s.sprites) sprite(art[sp.n], s, sp.o, sp.y);
          if (s.coin && s.coin.lap !== s.lap) drawCoin(s);
          if (s.cars.length) drawCars(s);
        }
        if (!portal && (order[0].tunnel || order[1].tunnel)) drawTunnelFrame();
      }

      function drawPlayer() {
        const pw = art.playerW;
        const ph = pw * 0.8;
        const pct = speed / MAX_SPEED;
        let bob = Math.sin(time * 31) * 0.7 * pct;
        if (offRoad && speed > 200) bob += (Math.random() - 0.5) * 3;
        g.save();
        g.translate(W / 2 + steerVis * 6, carBottom + bob);
        g.rotate(steerVis * 0.035);
        g.drawImage(braking ? art.playerBrake : art.player, -pw / 2, -ph * 0.9625, pw, ph);
        g.restore();
      }

      // -------------------------------------------------- HUD, screens --

      const PILL = 'rgba(10, 20, 36, 0.66)';

      function text(str, x, y, size, color, weight = 600, align = 'center') {
        g.font = `${weight} ${size}px ${FONT}`;
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.fillStyle = color;
        g.fillText(str, x, y);
      }

      function measure(str, size, weight = 600) {
        g.font = `${weight} ${size}px ${FONT}`;
        return g.measureText(str).width;
      }

      function coinIcon(x, y, r) {
        g.drawImage(art.coin.img, x - r, y - r, r * 2, r * 2);
      }

      function drawHud() {
        const top = 12;
        const h = 56;
        const cy = top + h / 2;
        // Score and coins, left.
        const sc = score().toLocaleString(NUM_LOCALE);
        const cn = String(coins);
        const wl = measure('Bodovi', 20, 400);
        const ws = measure(sc, 30);
        const wc = measure(cn, 26);
        const pw = 22 + wl + 10 + ws + 22 + 28 + 8 + wc + 22;
        rect(g, 84, top, pw, h, PILL, h / 2);
        let x = 84 + 22;
        text('Bodovi', x, cy + 1, 20, P.dim, 400, 'left');
        x += wl + 10;
        const pop = 1 + 0.18 * scorePop;
        g.save();
        g.translate(x, cy + 1);
        g.scale(pop, pop);
        text(sc, 0, 0, 30, P.white, 600, 'left');
        g.restore();
        x += ws + 22;
        coinIcon(x + 14, cy, 14 * (1 + 0.25 * coinPop));
        text(cn, x + 36, cy + 1, 26, P.gold, 600, 'left');
        // Time, centre.
        const t = Math.max(0, Math.ceil(timeLeft));
        const low = phase === 'race' && timeLeft <= 5.5;
        const tw = 176;
        const tx = W / 2 - tw / 2;
        rect(g, tx, top, tw, h, low ? '#e11d48' : PILL, h / 2);
        text('Vrijeme', tx + 22, cy + 1, 20, low ? '#ffe4e6' : P.dim, 400, 'left');
        const ts = 1 + (low ? 0.08 * Math.max(0, Math.sin((timeLeft % 1) * Math.PI)) : 0);
        g.save();
        g.translate(tx + tw - 30, cy + 2);
        g.scale(ts, ts);
        text(String(t), 0, 0, 38, P.white, 600, 'right');
        g.restore();
        // Progress to the next checkpoint, under the time.
        const bw = 200;
        const bx = W / 2 - bw / 2 - 12;
        const by = top + h + 10;
        const prog = phase === 'start' ? 0 : clamp((abs() + playerZ - prevCpAbs) / Math.max(1, nextCpAbs - prevCpAbs), 0, 1);
        rect(g, bx, by, bw, 12, PILL, 6);
        if (prog > 0.02) rect(g, bx, by, bw * prog, 12, P.gold, 6);
        const fx = bx + bw + 10;
        rect(g, fx, by - 6, 3, 24, '#f0f9ff');
        for (let r = 0; r < 2; r++) {
          for (let k = 0; k < 3; k++) rect(g, fx + 3 + k * 6, by - 6 + r * 6, 6, 6, (r + k) & 1 ? '#1b1f27' : '#f8f8f4');
        }
        // Speed, right of centre.
        const kmh = String(Math.round((speed / MAX_SPEED) * KMH_AT_MAX));
        const wk = measure('km/h', 20, 400);
        const wn = measure('000', 30);
        const sw = 22 + wn + 8 + wk + 22;
        const sx = W - 148 - sw;
        rect(g, sx, top, sw, h, PILL, h / 2);
        text(kmh, sx + 22 + wn, cy + 1, 30, P.white, 600, 'right');
        text('km/h', sx + 22 + wn + 8, cy + 1, 20, P.dim, 400, 'left');
        // A checkpoint's bonus, or GO.
        if (bonusLeft > 0) {
          const a = Math.min(1, bonusLeft * 3);
          const rise = (1 - Math.min(1, bonusLeft)) * 16;
          g.globalAlpha = a;
          const bw2 = measure(bonusText, 40) + 56;
          rect(g, W / 2 - bw2 / 2, 120 - rise, bw2, 64, PILL, 32);
          text(bonusText, W / 2, 153 - rise, 40, P.gold);
          g.globalAlpha = 1;
        }
      }

      function drawControls(alpha) {
        g.globalAlpha = alpha;
        const s = ctl.size;
        const on = (k) => held[k] > 0 || keys[k];
        g.drawImage(on('left') ? ctl.leftLit : ctl.left, steerL.x - s / 2, steerL.y - s / 2, s, s);
        g.drawImage(on('right') ? ctl.rightLit : ctl.right, steerR.x - s / 2, steerR.y - s / 2, s, s);
        const brakeOn = on('brake');
        const gasOn = !brakeOn && (on('gas') || (autoGas && phase === 'race'));
        g.drawImage(brakeOn ? ctl.brakeLit : ctl.brake, brakeBtn.x, brakeBtn.y, brakeBtn.w, brakeBtn.h);
        g.drawImage(gasOn ? ctl.gasLit : ctl.gas, gasBtn.x, gasBtn.y, gasBtn.w, gasBtn.h);
        if (autoGas) {
          const ax = gasBtn.x + gasBtn.w / 2;
          rect(g, ax - 40, gasBtn.y - 40, 80, 30, PILL, 15);
          text('AUTO', ax, gasBtn.y - 24, 20, P.mint, 600);
        }
        g.globalAlpha = 1;
      }

      function drawParticles() {
        if (!pn) return;
        g.fillStyle = '#fde68a';
        for (let i = 0; i < pn; i++) {
          const r = 3 + 4 * Math.min(1, plife[i] * 2);
          g.fillRect(px[i] - r / 2, py[i] - r / 2, r, r);
        }
      }

      function drawCount() {
        const n = Math.ceil(countLeft / 0.8);
        if (n < 1 || n > 3) return;
        const k = (countLeft / 0.8) % 1;
        const s = 1 + 0.25 * k * k;
        g.save();
        g.translate(W / 2, H * 0.36);
        g.scale(s, s);
        circle(g, 0, 0, 70, PILL);
        text(String(n), 0, 6, 96, P.white);
        g.restore();
      }

      function card(cx, top, w, h) {
        rect(g, cx - w / 2, top, w, h, 'rgba(10, 20, 36, 0.78)', 28);
      }

      function goldButton(b, label, pressed) {
        const k = pressed ? 0.95 : 1;
        const w = b.w * k;
        const h = b.h * k;
        const x = b.x + (b.w - w) / 2;
        const y = b.y + (b.h - h) / 2;
        rect(g, x, y + 5 * k, w, h, '#b7791f', h / 2);
        rect(g, x, y, w, h, P.gold, h / 2);
        text(label, x + w / 2, y + h / 2 + 2, 30 * k, DARK, 600);
      }

      function drawStart() {
        const cx = W / 2;
        const top = 80;
        card(cx, top, 580, 232);
        text('Planinski put', cx, top + 54, 50, P.white, 600);
        const intro = 'Vozi kroz dolinu i stigni do svake zastavice na vrijeme.';
        text(intro, cx, top + 98, Math.min(22, Math.floor((22 * 540) / measure(intro, 22, 400))), P.dim, 400);
        playBtn.w = 236;
        playBtn.h = 76;
        playBtn.x = cx - 270;
        playBtn.y = top + 128;
        const pressed = pressedBtn === 'play';
        goldButton(playBtn, '', pressed);
        // A play triangle and the word, centred together.
        const k = pressed ? 0.95 : 1;
        const lw = measure('Vozi', 30);
        const gx = playBtn.x + playBtn.w / 2 - (lw + 34) / 2;
        const gy = playBtn.y + playBtn.h / 2 + 1;
        g.fillStyle = DARK;
        g.beginPath();
        g.moveTo(gx, gy - 13 * k);
        g.lineTo(gx + 22 * k, gy);
        g.lineTo(gx, gy + 13 * k);
        g.closePath();
        g.fill();
        text('Vozi', gx + 34, gy + 1, 30 * k, DARK, 600, 'left');
        // Auto-gas switch.
        toggleBtn.w = 284;
        toggleBtn.h = 76;
        toggleBtn.x = cx - 14;
        toggleBtn.y = top + 128;
        rect(g, toggleBtn.x, toggleBtn.y, toggleBtn.w, toggleBtn.h, pressedBtn === 'toggle' ? 'rgba(240, 249, 255, 0.22)' : 'rgba(240, 249, 255, 0.1)', 38);
        text('Auto-gas', toggleBtn.x + 28, toggleBtn.y + 39, 26, P.white, 600, 'left');
        const swx = toggleBtn.x + toggleBtn.w - 26 - 72;
        const swy = toggleBtn.y + 20;
        rect(g, swx, swy, 72, 36, autoGas ? P.mint : 'rgba(240, 249, 255, 0.3)', 18);
        circle(g, autoGas ? swx + 54 : swx + 18, swy + 18, 14, autoGas ? DARK : '#f0f9ff');
        if (best > 0) {
          const label = `Rekord: ${best.toLocaleString(NUM_LOCALE)}`;
          const w = measure(label, 22) + 44;
          rect(g, cx - w / 2, top + 246, w, 42, PILL, 21);
          text(label, cx, top + 268, 22, P.gold, 600);
        }
      }

      function drawOver() {
        const a = clamp((time - overAt - 0.9) / 0.35, 0, 1);
        if (a <= 0) return;
        if (newBest && !cheered) {
          cheered = true;
          sound.ui.win();
        }
        g.globalAlpha = a;
        const cx = W / 2;
        const top = Math.round(H * 0.13) + (1 - a) * 14;
        card(cx, top, 480, 380);
        text('Vrijeme je isteklo!', cx, top + 46, 26, P.dim, 400);
        text(finalScore.toLocaleString(NUM_LOCALE), cx, top + 116, 84, P.white, 600);
        const km = `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
        const cn = `${coins}`;
        const w1 = measure(km, 24, 400);
        const w2 = measure(cn, 24, 600);
        const total = w1 + 40 + 30 + w2;
        let x = cx - total / 2;
        text(km, x, top + 180, 24, P.white, 400, 'left');
        x += w1 + 40;
        coinIcon(x + 12, top + 179, 13);
        text(cn, x + 30, top + 180, 24, P.gold, 600, 'left');
        if (newBest) text('Novi rekord!', cx, top + 228, 30, P.gold, 600);
        else if (best > 0) text(`Rekord: ${best.toLocaleString(NUM_LOCALE)}`, cx, top + 228, 24, P.dim, 400);
        againBtn.w = 280;
        againBtn.h = 76;
        againBtn.x = cx - 140;
        againBtn.y = top + 274;
        goldButton(againBtn, 'Vozi opet', pressedBtn === 'again');
        g.globalAlpha = 1;
      }

      function render() {
        if (!g || !back || !art) return;
        updateColors(sunShown);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (shakeLeft > 0) {
          const k = shakeLeft / 380;
          g.translate(Math.sin(time * 73) * shakeAmp * k, Math.cos(time * 57) * shakeAmp * k * 0.6);
        }
        const groundTop = project();
        drawBackground(groundTop);
        drawRoad();
        drawPlayer();
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (sunShown > 0.02) {
          // Evening light warms the houses and cars too.
          g.fillStyle = `rgba(255, 138, 56, ${(0.11 * sunShown).toFixed(3)})`;
          g.fillRect(0, 0, W, H);
        }
        drawParticles();
        const cardUp = phase === 'over' && time - overAt > 0.9;
        if (phase === 'start') drawControls(0.8);
        else if (!cardUp) drawControls(1);
        if (phase !== 'start' && !cardUp) drawHud();
        if (phase === 'count') drawCount();
        if (phase === 'start') drawStart();
        if (phase === 'over') drawOver();
      }

      // ------------------------------------------------------- input --

      const inRect = (b, x, y, pad = 12) => x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;

      /** Which control a finger is on: generous zones round the drawn buttons. */
      function controlAt(x, y) {
        if (y < H * 0.3) return null;
        if (x < steerR.x + steerR.r + 44) return x < (steerL.x + steerR.x) / 2 ? 'left' : 'right';
        if (x > brakeBtn.x - 44) return x < (brakeBtn.x + brakeBtn.w + gasBtn.x) / 2 ? 'brake' : 'gas';
        return null;
      }

      function buttonAt(x, y) {
        if (phase === 'start') {
          if (inRect(playBtn, x, y)) return 'play';
          if (inRect(toggleBtn, x, y)) return 'toggle';
        }
        if (phase === 'over' && time - overAt > 1.1 && inRect(againBtn, x, y)) return 'again';
        return null;
      }

      function local(e) {
        const r = canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      }

      function press(id) {
        sound.ui.tap();
        if (id === 'toggle') {
          autoGas = !autoGas;
          store.set('autogas', autoGas);
        } else if (id === 'play' || id === 'again') {
          startCount();
        }
      }

      function onDown(e) {
        const [x, y] = local(e);
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* still works without it */
        }
        const b = buttonAt(x, y);
        if (b) {
          pointers.set(e.pointerId, { kind: 'button', id: b });
          pressedBtn = b;
          return;
        }
        if (phase === 'race' || phase === 'count') {
          const k = controlAt(x, y);
          if (k) {
            pointers.set(e.pointerId, { kind: 'control', key: k });
            held[k]++;
          }
        } else if (phase === 'start' && controlAt(x, y) === 'gas') {
          // GAS on the start screen starts too.
          pointers.set(e.pointerId, { kind: 'control', key: 'gas' });
          startCount();
          held.gas++;
        }
      }

      function onMove(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        const [x, y] = local(e);
        if (p.kind === 'button') {
          pressedBtn = buttonAt(x, y) === p.id ? p.id : null;
          return;
        }
        const k = controlAt(x, y);
        // A finger can slide between left and right, or GAS and BRAKE.
        if (k && k !== p.key && ((k === 'left' || k === 'right') === (p.key === 'left' || p.key === 'right'))) {
          held[p.key] = Math.max(0, held[p.key] - 1);
          held[k]++;
          p.key = k;
        }
      }

      function onUp(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (p.kind === 'control') {
          held[p.key] = Math.max(0, held[p.key] - 1);
          return;
        }
        const [x, y] = local(e);
        pressedBtn = null;
        if (buttonAt(x, y) === p.id) press(p.id);
      }

      function onCancel(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (p.kind === 'control') held[p.key] = Math.max(0, held[p.key] - 1);
        else pressedBtn = null;
      }

      const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'gas', ArrowDown: 'brake' };

      function onKey(e) {
        const k = KEYS[e.key];
        if (k) {
          e.preventDefault();
          keys[k] = true;
          if (k === 'gas' && phase === 'start') startCount();
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          if (phase === 'start' || (phase === 'over' && time - overAt > 1.1)) {
            e.preventDefault();
            press('play');
          }
        }
      }

      function onKeyUp(e) {
        const k = KEYS[e.key];
        if (k) keys[k] = false;
      }

      function preventMenu(e) {
        e.preventDefault();
      }

      // ------------------------------------------------------- loop --

      function frame(now) {
        const t0 = performance.now();
        raf = 0;
        const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
        lastNow = now;
        if (art && back) update(dt);
        render();
        frames++;
        cost += performance.now() - t0;
        if (!document.hidden && W) raf = requestAnimationFrame(frame);
      }

      function invalidate() {
        if (raf || !W || document.hidden) return;
        lastNow = performance.now();
        raf = requestAnimationFrame(frame);
      }

      function onVisibility() {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          engineStop(true);
          keys.left = keys.right = keys.gas = keys.brake = false;
        } else {
          if (phase === 'count' || phase === 'race') engineStart();
          invalidate();
        }
      }

      // ------------------------------------------------------ mount --

      let frames = 0;
      let cost = 0; // milliseconds spent updating and drawing, for the test scripts
      const fit = kit.fitCanvas(el, (w, h) => {
        layout(w, h);
        if (!cars.length) resetTraffic();
        invalidate();
      });
      const canvas = fit.canvas;
      g = fit.ctx;
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('contextmenu', preventMenu);
      window.addEventListener('keydown', onKey);
      window.addEventListener('keyup', onKeyUp);
      document.addEventListener('visibilitychange', onVisibility);
      ctx.setBusy(false);
      // Dev only: a peek at the race for the test scripts.
      canvas.nnPeek = () => {
        const pz = position + playerZ;
        let ahead = null;
        for (const car of cars) {
          const d = wrapD(car.z - pz);
          if (d > 0 && (!ahead || d < ahead.d)) ahead = { d, o: car.o, speed: car.cur };
        }
        const ps = segAt(pz);
        return { phase, speed, playerX, timeLeft, cpPassed, coins, meters, frames, score: score(), ahead, offRoad, best, autoGas, bumps, cost, seg: ps.i, zone: ps.zone, tunnel: ps.tunnel, bridge: ps.bridge, N };
      };
      // Dev only: move the camera to a segment, and set the light (0 midday, 1 sunset).
      canvas.nnJump = (seg, light = null) => {
        position = wrapZ(seg * SEG - playerZ);
        lastSegAbs = Math.floor((abs() + playerZ) / SEG);
        if (light !== null) {
          elapsed = light * SUNSET_S;
          sunShown = light;
        }
      };

      return () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        engineStop(true);
        unMute();
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('contextmenu', preventMenu);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('keyup', onKeyUp);
        document.removeEventListener('visibilitychange', onVisibility);
        pointers.clear();
        delete canvas.nnPeek;
        delete canvas.nnJump;
        fit.dispose();
        ctx.setBusy(false);
        W = 0;
      };
    },
  });
})();

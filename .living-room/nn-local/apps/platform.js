/*
 * Ježko's Journey, for the living-room catalog (Raspberry Pi touchscreen, 1024x600).
 *
 * An original side-scrolling jump-and-run. Ježko, a little hedgehog with a
 * backpack, travels across Bosnia: green hills, the old bridge, a waterfall
 * forest and the snowy mountains. There is nothing to fight: bees, rolling
 * hay and thorns only make him curl up and bounce back to the last flag, and
 * there are no lives to lose. Apples give stars; golden figs are hidden.
 *
 * The levels are drawn like a picture book: flat shapes in a small palette,
 * halftone dots and paper grain painted once. Each level's ground is painted
 * into 512px slices and the backgrounds into repeating strips, so a frame is
 * mostly a handful of image copies. Physics runs on a fixed 120 Hz step with
 * coyote time and jump buffering; the loop runs only while something moves.
 *
 * Controls: hold the left/right buttons (left thumb) and the big jump button
 * (right thumb), all at once if you like. Arrow keys and space work too.
 */
(() => {
  'use strict';

  // ----------------------------------------------------------- colours --

  const C = {
    mustard: '#d9a42b',
    turquoise: '#3e9e98',
    avocado: '#7e8f3a',
    tomato: '#c8432f',
    pink: '#e09a8c',
    cobalt: '#2f5d9e',
    walnut: '#3b2417',
    ivory: '#ede3cc',
  };
  const PAPER = '#f7f1e3'; // ivory, one step lighter: whitewashed walls, snow light

  const rgbOf = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

  /** A colour between a and b (both #rrggbb). */
  function mix(a, b, t) {
    const A = rgbOf(a);
    const B = rgbOf(b);
    let s = '#';
    for (let i = 0; i < 3; i++) s += Math.round(A[i] + (B[i] - A[i]) * t).toString(16).padStart(2, '0');
    return s;
  }

  function rgba(hex, a) {
    const A = rgbOf(hex);
    return `rgba(${A[0]}, ${A[1]}, ${A[2]}, ${a})`;
  }

  /** A small seeded random generator, so painted details are the same every time. */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** A fixed random number for a grid cell. */
  function hash2(a, b) {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul((b | 0) + 7, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  /** Bosnian counting: 1 jabuka, 2-4 jabuke, 5+ jabuka (11-14 count as 5+). */
  const plural = (n, one, few, many) => {
    const t = n % 10;
    const h = n % 100;
    return t === 1 && h !== 11 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

  // ------------------------------------------------------------- world --

  const T = 40; // tile size, px
  const ROWS = 18;
  const BASE = 14; // the tile row of ordinary ground
  const WORLD_H = ROWS * T;
  const WATER_Y = Math.round((BASE + 2.2) * T);
  const EMPTY = 0;
  const EARTH = 1;
  const PLANK = 3; // a ledge you can jump up through
  const ICE = 4;
  const BLOCK = 5; // solid, painted by its decoration (houses)
  const SOLID = [false, true, true, false, true, true];
  /** The y of a surface `h` tiles above ordinary ground. */
  const Y = (h) => (BASE - h) * T;
  const topRow = (h) => BASE - h;

  /**
   * Turns a level's build() calls into tiles and things. Heights are in
   * tiles above ordinary ground; an apple "at height h" floats just above a
   * surface of that height, where Ježko runs through it.
   */
  function buildLevel(def, index) {
    const cols = def.width;
    const tiles = new Uint8Array(cols * ROWS);
    const rampCol = new Uint8Array(cols);
    const L = {
      def,
      index,
      cols,
      w: cols * T,
      tiles,
      rampCol,
      ramps: [],
      apples: [],
      figs: [],
      springs: [],
      movers: [],
      fallers: [],
      bees: [],
      rollers: [],
      thorns: [],
      puddles: [],
      deco: [],
      checkpoint: null,
      finish: null,
      start: { x: 2.5 * T, y: Y(0) },
    };
    const set = (c, r, k) => {
      if (c >= 0 && c < cols && r >= 0 && r < ROWS) tiles[r * cols + c] = k;
    };
    let lastArch = null;
    const b = {
      ground(c0, c1, h = 0, kind = EARTH) {
        for (let c = c0; c < c1; c++) for (let r = topRow(h); r < ROWS; r++) set(c, r, kind);
      },
      ice(c0, c1, h = 0) {
        b.ground(c0, c1, h);
        for (let c = c0; c < c1; c++) set(c, topRow(h), ICE);
      },
      ledge(c0, h, w) {
        for (let c = c0; c < c0 + w; c++) set(c, topRow(h), PLANK);
      },
      /** A smooth slope from height h0 at column c0 to h1 at column c1. */
      ramp(c0, c1, h0, h1) {
        const x0 = c0 * T;
        const x1 = c1 * T;
        const y0 = Y(h0);
        const y1 = Y(h1);
        const fn = (x) => {
          const u = clamp((x - x0) / (x1 - x0), 0, 1);
          return y0 + (y1 - y0) * (0.5 - 0.5 * Math.cos(Math.PI * u));
        };
        L.ramps.push({ x0, x1, fn, fill: true });
        const low = Math.min(h0, h1);
        for (let c = c0; c < c1; c++) {
          rampCol[c] = 1;
          for (let r = topRow(low); r < ROWS; r++) set(c, r, EARTH);
        }
      },
      /** The old bridge: a stone hump from bank height hb up to hc, over water. */
      bridge(c0, c1, hb, hc) {
        const x0 = c0 * T;
        const x1 = c1 * T;
        const yb = Y(hb);
        const rise = Y(hb) - Y(hc);
        const fn = (x) => {
          const u = clamp((x - x0) / (x1 - x0), 0, 1);
          return yb - rise * Math.sin(Math.PI * u) ** 0.9;
        };
        const ramp = { x0, x1, fn, fill: false };
        L.ramps.push(ramp);
        L.deco.push({ type: 'bridge', x0, x1, fn, yb, top: Y(hc) });
        lastArch = fn;
      },
      archApple(c) {
        const x = c * T + T / 2;
        L.apples.push({ x, y: lastArch(x) - T / 2 });
      },
      house(c0, c1, h, hg = 0, look = 0) {
        for (let c = c0; c < c1; c++) for (let r = topRow(h); r < topRow(hg); r++) set(c, r, BLOCK);
        L.deco.push({ type: 'house', x0: c0 * T, x1: c1 * T, y: Y(h), yg: Y(hg), look });
      },
      apple(c, h) {
        L.apples.push({ x: c * T + T / 2, y: Y(h) - T / 2 });
      },
      apples(c, h, n, dc = 1, dh = 0) {
        for (let i = 0; i < n; i++) b.apple(c + i * dc, h + i * dh);
      },
      fig(c, h) {
        L.figs.push({ x: c * T + T / 2, y: Y(h) - T / 2 });
      },
      spring(c, h, kind = 'coil', w = 1) {
        L.springs.push({ x: c * T, y: Y(h), w: w * T, kind });
      },
      bee(c0, c1, h) {
        L.bees.push({ x0: c0 * T + T / 2, x1: c1 * T + T / 2, y: Y(h) - 22 });
      },
      roller(c, h, every, speed, kind) {
        L.rollers.push({ x: c * T + T / 2, y: Y(h), every, speed, kind });
      },
      thorn(c, h, w = 1) {
        L.thorns.push({ x: c * T, y: Y(h), w: w * T });
      },
      puddle(c, h, w = 2) {
        L.puddles.push({ x: c * T, y: Y(h), w: w * T });
      },
      mover(c, h, w, dx, dy, period, phase = 0) {
        L.movers.push({ x0: c * T, y0: Y(h), w: w * T, dx: dx * T, dy: dy * T, period, phase });
      },
      faller(c, h, w = 2) {
        L.fallers.push({ x0: c * T, y0: Y(h), w: w * T });
      },
      checkpoint(c, h) {
        L.checkpoint = { x: c * T + T / 2, y: Y(h) };
      },
      finish(c, h) {
        L.finish = { x: c * T + T / 2, y: Y(h) };
      },
      deco(type, c, h, opt = {}) {
        L.deco.push({ type, x: c * T, y: Y(h), ...opt });
      },
      start(c, h) {
        L.start = { x: c * T + T / 2, y: Y(h) };
      },
    };
    def.build(b);
    return L;
  }

  // ------------------------------------------------------------ levels --

  const LEVELS = [
    {
      name: 'Zelena brda',
      width: 180,
      double: false,
      water: true,
      build(b) {
        b.start(2, 0);
        b.ground(0, 24, 0);
        b.deco('haystack', 0.3, 0, { s: 1.1 });
        b.deco('sign', 4, 0);
        b.apples(6, 0, 4);
        b.deco('tree', 10, 0);
        b.thorn(13, 0);
        b.apple(12, 1.4);
        b.apple(13, 2.2);
        b.apple(14, 1.4);
        b.ground(17, 24, 1);
        b.deco('fence', 18, 1, { w: 5 });
        b.apples(18, 1, 4);
        b.apple(24, 2.8);
        b.apple(25, 2.8);
        b.ground(26, 50, 0);
        b.deco('tree', 28, 0, { kind: 'poplar' });
        b.puddle(30, 0, 2);
        b.apple(30.5, 1.8);
        b.ledge(34, 3, 3);
        b.apples(34, 3, 3);
        b.ledge(38, 5, 3);
        b.apple(39, 5);
        b.ledge(42, 8, 2);
        b.fig(42.5, 8);
        b.deco('haystack', 44, 0);
        b.deco('haystack', 46.6, 0, { s: 0.8 });
        b.apples(45, 0, 3);
        b.ramp(50, 56, 0, 2);
        b.apple(52, 0.9);
        b.apple(54, 1.8);
        b.ground(56, 80, 2);
        b.apples(58, 2, 2);
        b.apple(61, 3.8);
        b.apples(63, 2, 2);
        b.apple(66, 3.8);
        b.apple(68, 2);
        b.deco('shed', 71, 2);
        b.roller(72, 2, 3.4, 115, 'hay');
        b.checkpoint(77, 2);
        b.mover(81, 2, 3, 1.5, 0, 3.4);
        b.apple(82, 3.6);
        b.apple(83.5, 4.1);
        b.apple(85, 3.6);
        b.ground(86, 90, 2);
        b.ramp(90, 95, 2, 1);
        b.ground(95, 109, 1);
        b.deco('tree', 97, 1, { s: 0.9 });
        b.bee(96, 102, 1);
        b.apples(96, 1, 4);
        b.thorn(103, 1);
        b.apple(103, 2.6);
        b.spring(106, 1);
        b.ledge(103, 9, 5);
        b.apples(103, 9, 4);
        b.ledge(110, 11, 2);
        b.fig(110.5, 11);
        b.faller(111, 1, 2);
        b.faller(115, 1, 2);
        b.apple(113, 2.6);
        b.apple(117, 2.6);
        b.ground(119, 123, 1);
        b.ramp(123, 127, 1, 0);
        b.ground(127, 146, 0);
        b.deco('cottage', 128, 0);
        b.deco('mosque', 133.5, 0);
        b.deco('cottage', 140, 0, { roof: 1 });
        b.bee(129, 135, 0);
        b.apples(129, 0, 5);
        b.puddle(137, 0, 2);
        b.apple(137.5, 1.8);
        b.thorn(143, 0);
        b.apple(143, 2.2);
        b.ramp(146, 150, 0, 2);
        b.ground(150, 160, 2);
        b.apples(151, 2, 3);
        b.deco('shed', 157, 2);
        b.roller(158, 2, 3.0, 125, 'hay');
        b.ramp(160, 164, 2, 0);
        b.ground(164, 180, 0);
        b.ledge(165, 3, 2);
        b.ledge(168, 6, 2);
        b.fig(168.5, 6);
        b.apples(170, 0, 3);
        b.deco('haystack', 178, 0);
        b.finish(175, 0);
      },
    },
    {
      name: 'Stari most',
      width: 200,
      double: true,
      water: true,
      build(b) {
        b.start(2, 0);
        b.ground(0, 20, 0);
        b.apples(3, 0, 3);
        b.deco('stall', 7, 0, { w: 3, goods: 0 });
        b.spring(7, 2, 'awning', 3);
        b.fig(8, 10);
        b.house(12, 16, 4, 0, 0);
        b.apples(12, 4, 4);
        b.puddle(17, 0, 2);
        b.apple(21, 2.2);
        b.apple(22, 2.8);
        b.apple(23, 2.2);
        b.ground(24, 40, 0);
        b.deco('cypress', 26, 0);
        b.bee(29, 35, 0);
        b.apples(30, 0, 4);
        b.puddle(37, 0, 2);
        b.ground(40, 44, 1);
        b.ground(44, 48, 2);
        b.ground(48, 54, 3);
        b.apple(41, 1);
        b.apple(42, 1);
        b.apple(45, 2);
        b.apple(46, 2);
        b.apple(49, 3);
        b.deco('cart', 49.5, 3);
        b.roller(50, 3, 3.6, 120, 'melon');
        b.deco('tower', 52, 3);
        b.bridge(54, 76, 3, 7);
        for (let c = 55; c < 76; c += 2) b.archApple(c);
        b.fig(65, 12);
        b.ground(76, 84, 3);
        b.deco('tower', 77, 3);
        b.checkpoint(81, 3);
        b.mover(85, 3, 2, 3, 0, 3.4, 0);
        b.mover(92, 3, 2, 0, 3, 3.0, 0.25);
        b.mover(96, 5, 2, 2, 0, 3.2, 0.5);
        b.apple(87, 4.6);
        b.apple(92.5, 7.6);
        b.apple(97.5, 6.6);
        b.ground(101, 122, 1);
        b.deco('stall', 104, 1, { w: 3, goods: 1 });
        b.spring(104, 3, 'awning', 3);
        b.apples(104, 10, 3);
        b.deco('cypress', 107.5, 1, { s: 0.9 });
        b.bee(109, 115, 1);
        b.apples(109, 1, 4);
        b.puddle(117, 1, 2);
        b.ground(122, 140, 1);
        b.house(122, 126, 4, 1, 1);
        b.house(128, 132, 6, 1, 2);
        b.house(134, 138, 4, 1, 0);
        b.apples(123, 4, 3);
        b.apples(129, 6, 3);
        b.apples(135, 4, 3);
        b.faller(142, 1, 2);
        b.faller(146, 1, 2);
        b.faller(150, 1, 2);
        b.apple(144, 2.6);
        b.apple(148, 2.6);
        b.apple(152, 2.6);
        b.ground(154, 200, 1);
        b.bee(158, 163, 1);
        b.apples(157, 1, 3);
        b.apples(162, 1, 3);
        b.deco('cart', 169.5, 1);
        b.roller(170, 1, 3.4, 125, 'melon');
        b.ledge(174, 4, 2);
        b.ledge(177, 7, 2);
        b.fig(177.5, 7);
        b.puddle(181, 1, 2);
        b.apples(184, 1, 3);
        b.deco('cypress', 195, 1);
        b.finish(190, 1);
      },
    },
    {
      name: 'Šuma kod slapa',
      width: 200,
      double: true,
      water: true,
      build(b) {
        b.start(2, 1);
        b.ground(0, 12, 1);
        b.deco('pine', 0.5, 1, { s: 1.15 });
        b.apples(4, 1, 4);
        b.thorn(9, 1);
        b.apple(9, 2.8);
        b.ground(12, 16, 2);
        b.ground(16, 21, 3);
        b.apples(13, 2, 2);
        b.apples(17, 3, 3);
        b.deco('fall', 22.5, 3, { w: 5 });
        b.mover(22, 3, 2.5, 3.5, 0, 3.2, 0);
        b.apple(23, 4.6);
        b.apple(25, 5.2);
        b.apple(27, 5.2);
        b.apple(29, 4.6);
        b.ground(31, 40, 3);
        b.deco('rocks', 31.5, 3);
        b.bee(33, 38, 3);
        b.apples(33, 3, 4);
        b.spring(39, 3);
        b.ledge(36, 11, 5);
        b.apples(36, 11, 4);
        b.fig(42, 12.2);
        b.ground(40, 44, 3);
        b.ramp(44, 48, 3, 1);
        b.ground(48, 58, 1);
        b.apple(46, 2.6);
        b.apples(49, 1, 3);
        b.deco('bigpine', 55.5, 1);
        b.roller(56, 1, 3.6, 110, 'cone');
        b.deco('mill', 61.5, 0);
        b.mover(59, 1, 2, 0, 0.5, 2.4, 0);
        b.mover(63, 1, 2, 1.5, 0, 3.0, 0.3);
        b.mover(67, 1, 2, 0, 0.5, 2.2, 0.6);
        b.apple(60, 2.6);
        b.apple(64, 2.8);
        b.apple(68, 2.6);
        b.ground(70, 82, 1);
        b.deco('pine', 71, 1, { s: 0.9 });
        b.checkpoint(73, 1);
        b.bee(76, 81, 1);
        b.apples(76, 1, 4);
        b.ground(82, 86, 3);
        b.faller(87, 4, 2);
        b.faller(91, 5, 2);
        b.apple(88, 5.6);
        b.apple(92, 6.6);
        b.ground(95, 106, 6);
        b.deco('rocks', 96, 6);
        b.thorn(99, 6);
        b.apple(99, 7.6);
        b.apples(101, 6, 3);
        b.deco('fall', 106.2, 6, { w: 2.2 });
        b.mover(107, 3, 2.5, 3, 0, 3.4, 0);
        b.mover(112, 3, 2.5, 3, 0, 3.4, 0);
        b.ledge(111, 8, 2);
        b.fig(111.5, 8);
        b.apple(108, 4.6);
        b.apple(110, 5);
        b.apple(114, 5);
        b.apple(116, 4.6);
        b.ground(118, 132, 3);
        b.bee(121, 126, 3);
        b.apples(120, 3, 3);
        b.deco('bigpine', 129.5, 3);
        b.roller(130, 3, 3.4, 115, 'cone');
        b.ramp(132, 136, 3, 1);
        b.ground(136, 146, 1);
        b.puddle(139, 1, 2);
        b.apple(139.5, 2.8);
        b.mover(147, 1, 2, 0, 4, 3.2, 0);
        b.mover(152, 5, 2.5, 3, 0, 3.4, 0.5);
        b.apple(147.5, 6.5);
        b.apple(155, 6.6);
        b.ground(160, 200, 2);
        b.deco('pine', 162, 2, { s: 1.1 });
        b.bee(165, 171, 2);
        b.apples(165, 2, 4);
        b.thorn(175, 2);
        b.apple(175, 3.8);
        b.apples(178, 2, 3);
        b.spring(183, 2);
        b.fig(183, 10);
        b.deco('pine', 196, 2, { s: 1.2 });
        b.finish(190, 2);
      },
    },
    {
      name: 'Snježna planina',
      width: 200,
      double: true,
      water: false,
      build(b) {
        b.start(2, 0);
        b.ground(0, 14, 0);
        b.deco('pine', 0.3, 0, { s: 1.2 });
        b.apples(4, 0, 4);
        b.deco('pine', 10, 0, { s: 0.85 });
        b.ice(14, 24, 0);
        b.apples(15, 0, 6);
        b.apple(25, 2.4);
        b.apple(26, 2.4);
        b.ground(27, 34, 1);
        b.thorn(30, 1);
        b.apple(30, 2.8);
        b.ramp(34, 40, 1, 3);
        b.ground(40, 52, 3);
        b.apples(41, 3, 3);
        b.deco('pine', 45, 3, { s: 1.1 });
        b.deco('mound', 49.5, 3);
        b.roller(50, 3, 3.4, 125, 'snow');
        b.mover(53, 3, 2, 6, 2, 5.0, 0);
        b.apple(55, 5);
        b.apple(57, 5.6);
        b.apple(59, 6.2);
        b.ground(62, 70, 5);
        b.apples(63, 5, 3);
        b.ramp(70, 76, 5, 2);
        b.ground(76, 90, 2);
        b.thorn(80, 2);
        b.apple(80, 3.8);
        b.deco('pine', 82, 2);
        b.checkpoint(85, 2);
        b.ice(90, 100, 2);
        b.apples(91, 2, 5);
        b.faller(101, 2, 2);
        b.faller(105, 3, 2);
        b.faller(109, 4, 2);
        b.apple(102, 3.6);
        b.apple(106, 4.6);
        b.apple(110, 5.6);
        b.ground(113, 124, 4);
        b.spring(116, 4);
        b.ledge(114, 12, 4);
        b.apples(114, 12, 3);
        b.fig(117, 12);
        b.deco('mound', 121.5, 4);
        b.roller(122, 4, 3.0, 130, 'snow');
        b.ramp(124, 130, 4, 1);
        b.ground(130, 142, 1);
        b.deco('pine', 132, 1, { s: 1.1 });
        b.apples(134, 1, 3);
        b.ice(142, 150, 1);
        b.apples(143, 1, 6);
        b.ground(150, 156, 1);
        b.mover(157, 1, 2, 0, 4, 3.4, 0);
        b.apple(157.5, 4);
        b.ground(160, 175, 5);
        b.apples(161, 5, 4);
        b.deco('mound', 172.5, 5);
        b.roller(173, 5, 3.2, 130, 'snow');
        b.ramp(175, 181, 5, 0);
        b.ledge(178, 7, 2);
        b.fig(178.5, 7);
        b.ground(181, 200, 0);
        b.thorn(184, 0);
        b.apple(184, 2.2);
        b.finish(188, 0);
        b.deco('cabin', 191, 0);
      },
    },
  ];

  // ----------------------------------------------------------- physics --

  const STEP = 1 / 120;
  const RUN = 255;
  const G_UP = 2050;
  const G_DOWN = 3000;
  const JUMP_V = 780;
  const DOUBLE_V = 680;
  const SPRING_V = 1250;
  const MAX_FALL = 940;
  const COYOTE = 0.1;
  const BUFFER = 0.13;
  const HERO_W = 26;
  const HERO_H = 32;

  /** Stars for a finished level: by the share of apples picked. */
  const starsFor = (got, total) => (total <= 0 || got / total >= 0.9 ? 3 : got / total >= 0.6 ? 2 : 1);

  // --------------------------------------------------------------- app --

  NNApps.register({
    id: 'platform',
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const FONT = (ctx.palette && ctx.palette.font) || '"URW Gothic", sans-serif';
      const TAU = Math.PI * 2;
      const CW = 512; // width of a painted ground slice
      const LW = 2048; // width of a repeating background strip
      const CAM_MIN = -110;
      const debug = /[?&]debug\b/.test(location.search);
      const SS = Math.min(2, window.devicePixelRatio || 1); // sprite resolution
      const INK = C.walnut;

      let W = 0;
      let H = 0;
      let g = null;
      let phase = 'boot'; // boot | menu | play | done
      let raf = 0;
      let lastNow = 0;
      let acc = 0;
      let disposed = false;
      const timers = new Set();
      const stats = { frames: 0, work: 0, worst: 0 };

      function later(fn, ms) {
        const id = setTimeout(() => {
          timers.delete(id);
          if (!disposed) fn();
        }, ms);
        timers.add(id);
        return id;
      }

      // ------------------------------------------------- progress --

      const progress = (() => {
        const p = { unlocked: 1, stars: [0, 0, 0, 0], apples: [0, 0, 0, 0], figs: [0, 0, 0, 0] };
        const s = store.get('progress', null);
        if (s && typeof s === 'object') {
          if (Number.isFinite(s.unlocked)) p.unlocked = clamp(Math.floor(s.unlocked), 1, LEVELS.length);
          for (let i = 0; i < LEVELS.length; i++) {
            if (Array.isArray(s.stars)) p.stars[i] = clamp(Math.floor(Number(s.stars[i]) || 0), 0, 3);
            if (Array.isArray(s.apples)) p.apples[i] = Math.max(0, Math.floor(Number(s.apples[i]) || 0));
            if (Array.isArray(s.figs)) p.figs[i] = (Number(s.figs[i]) || 0) & 7;
          }
        }
        return p;
      })();
      const saveProgress = () => store.set('progress', progress);
      const figCounts = LEVELS.map((d, i) => buildLevel(d, i)).map((L) => [L.figs.length, L.apples.length]);

      // -------------------------------------------------- texture --

      function makeCanvas(w, h) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(w));
        c.height = Math.max(1, Math.ceil(h));
        return c;
      }
      const freeCanvas = (c) => {
        if (c) {
          c.width = 0;
          c.height = 0;
        }
      };

      const dotTiles = new Map();
      /** A tile of halftone dots on a diagonal grid. */
      function dotTile(color, step, r) {
        const key = `${color}|${step}|${r}`;
        let c = dotTiles.get(key);
        if (!c) {
          c = makeCanvas(step, step);
          const x = c.getContext('2d');
          x.fillStyle = color;
          for (const [px, py] of [[0, 0], [step, 0], [0, step], [step, step], [step / 2, step / 2]]) {
            x.beginPath();
            x.arc(px, py, r, 0, TAU);
            x.fill();
          }
          dotTiles.set(key, c);
        }
        return c;
      }
      function dots(x, color, step, r, rx, ry, rw, rh) {
        x.fillStyle = x.createPattern(dotTile(color, step, r), 'repeat');
        x.fillRect(rx, ry, rw, rh);
      }
      /** Halftone shading inside a shape: fine dots, then heavier ones further down. */
      function shade(x, path, color, y0, y1, step = 7) {
        x.save();
        x.clip(path);
        const mid = (y0 + y1) / 2;
        dots(x, color, step, step * 0.13, -50, y0, LW + 100, mid - y0);
        dots(x, color, step, step * 0.22, -50, mid, LW + 100, y1 - mid + 400);
        x.restore();
      }

      /** Paper grain, made once: specks and short fibres. */
      const grain = (() => {
        const size = 256;
        const c = makeCanvas(size, size);
        const x = c.getContext('2d');
        const img = x.createImageData(size, size);
        const d = img.data;
        const R = rng(91);
        const dk = rgbOf(C.walnut);
        for (let i = 0; i < size * size; i++) {
          const v = R();
          const o = i * 4;
          if (v < 0.07) {
            d[o] = dk[0];
            d[o + 1] = dk[1];
            d[o + 2] = dk[2];
            d[o + 3] = 12 + R() * 22;
          } else if (v > 0.945) {
            d[o] = 255;
            d[o + 1] = 250;
            d[o + 2] = 238;
            d[o + 3] = 18 + R() * 34;
          }
        }
        x.putImageData(img, 0, 0);
        x.lineCap = 'round';
        for (let i = 0; i < 46; i++) {
          x.strokeStyle = rgba(C.walnut, 0.05 + R() * 0.05);
          x.lineWidth = 0.7;
          const px = R() * size;
          const py = R() * size;
          const a = R() * TAU;
          const l = 3 + R() * 7;
          x.beginPath();
          x.moveTo(px, py);
          x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
          x.stroke();
        }
        return c;
      })();
      /** Grain over what is already painted (not over empty sky). */
      function addGrain(x, rx, ry, rw, rh, strength = 1) {
        x.save();
        x.globalCompositeOperation = 'source-atop';
        x.globalAlpha = strength;
        x.fillStyle = x.createPattern(grain, 'repeat');
        x.fillRect(rx, ry, rw, rh);
        x.restore();
      }

      // -------------------------------------------------- sprites --

      function sprite(w, h, ox, oy, paint) {
        const c = makeCanvas(w * SS, h * SS);
        const x = c.getContext('2d');
        x.scale(SS, SS);
        x.translate(ox, oy);
        x.lineJoin = 'round';
        x.lineCap = 'round';
        paint(x);
        return { img: c, ox, oy, w, h };
      }
      const blit = (s, x, y) => g.drawImage(s.img, x - s.ox, y - s.oy, s.w, s.h);

      const HOG = {
        fur: mix(C.walnut, C.mustard, 0.3),
        furHi: mix(C.walnut, C.mustard, 0.62),
        skin: mix(C.mustard, C.ivory, 0.62),
        foot: mix(C.walnut, C.tomato, 0.25),
      };

      function ellipsePath(cx, cy, rx, ry, rot = 0) {
        const p = new Path2D();
        p.ellipse(cx, cy, rx, ry, rot, 0, TAU);
        return p;
      }

      /** Ježko facing right, feet at (0, 0). */
      function drawHog(x, o) {
        let bob = 0;
        let fx = 7;
        let fy = 0;
        let bx = -9;
        let by = 0;
        let arm = 0.3;
        if (o.run != null) {
          const s = Math.sin(o.run * TAU);
          const c = Math.cos(o.run * TAU);
          fx = 5 + s * 8;
          fy = -Math.max(0, c) * 5;
          bx = -7 - s * 8;
          by = -Math.max(0, -c) * 5;
          bob = -Math.abs(c) * 2;
          arm = -s * 0.8;
        }
        if (o.air === 'up') {
          fx = 9;
          fy = -6;
          bx = -10;
          by = -2;
          bob = -1;
          arm = -1.2;
        } else if (o.air === 'down') {
          fx = 10;
          fy = 1;
          bx = -12;
          by = 0;
          arm = -0.5;
        }
        if (o.happy) arm = -2.3;
        const yb = -19 + bob;
        const cx = -5;
        const cy = yb - 1;
        const R = 17;
        const a0 = Math.PI * 0.78;
        const a1 = Math.PI * 1.86;
        const N = 10;
        const spines = new Path2D();
        spines.moveTo(cx + Math.cos(a0) * (R - 6), cy + Math.sin(a0) * (R - 6));
        for (let i = 0; i <= N; i++) {
          const a = a0 + (a1 - a0) * (i / N);
          spines.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
          if (i < N) {
            const m = a + (a1 - a0) / N / 2 - 0.17;
            const len = R + 8 + (i % 2) * 2.5;
            spines.lineTo(cx + Math.cos(m) * len, cy + Math.sin(m) * len);
          }
        }
        spines.lineTo(cx + 10, cy + 7);
        spines.closePath();
        const belly = ellipsePath(1, yb + 4, 14, 11);
        const head = ellipsePath(9, yb - 3, 11, 10);
        const snout = new Path2D();
        snout.moveTo(12, yb - 11);
        snout.quadraticCurveTo(22, yb - 8, 26.5, yb - 1.5);
        snout.quadraticCurveTo(22, yb + 5, 12, yb + 5);
        snout.closePath();
        const ear = ellipsePath(3, yb - 13, 4.3, 4.3);
        const pack = new Path2D();
        pack.roundRect(-26, yb - 13, 14, 17, 4);
        const footB = ellipsePath(bx, by - 3.6, 6.2, 3.7);
        const footF = ellipsePath(fx, fy - 3.6, 6.2, 3.7);
        const armP = ellipsePath(5 + Math.cos(arm + 1.3) * 3, yb + 5 + Math.sin(arm + 1.3) * 3, 4, 2.6, arm + 1.3);

        x.strokeStyle = INK;
        x.lineWidth = 4.6;
        for (const p of [footB, spines, belly, head, snout, ear, pack, footF]) x.stroke(p);
        x.fillStyle = HOG.foot;
        x.fill(footB);
        x.fillStyle = HOG.fur;
        x.fill(spines);
        x.save();
        x.clip(spines);
        x.strokeStyle = HOG.furHi;
        x.lineWidth = 1.7;
        for (let i = 0; i < 9; i++) {
          const a = a0 + 0.3 + (a1 - a0 - 0.6) * (i / 8);
          const r0 = R - 8 + (i % 3) * 3;
          x.beginPath();
          x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
          x.lineTo(cx + Math.cos(a - 0.14) * (r0 + 8), cy + Math.sin(a - 0.14) * (r0 + 8));
          x.stroke();
        }
        x.restore();
        x.fillStyle = HOG.skin;
        x.fill(belly);
        x.fill(head);
        x.fill(snout);
        x.save();
        x.clip(spines);
        x.strokeStyle = INK;
        x.lineWidth = 1.9;
        x.stroke(head);
        x.stroke(belly);
        x.restore();
        x.fillStyle = HOG.skin;
        x.fill(ear);
        x.fillStyle = rgba(C.pink, 0.9);
        x.beginPath();
        x.arc(3.4, yb - 12.6, 2, 0, TAU);
        x.fill();
        // backpack: tomato with a mustard flap and a strap
        x.fillStyle = C.tomato;
        x.fill(pack);
        x.save();
        x.clip(pack);
        x.fillStyle = C.mustard;
        x.fillRect(-27, yb - 14, 16, 6.5);
        x.strokeStyle = INK;
        x.lineWidth = 1.5;
        x.beginPath();
        x.moveTo(-27, yb - 7.5);
        x.lineTo(-11, yb - 7.5);
        x.stroke();
        x.restore();
        x.fillStyle = INK;
        x.beginPath();
        x.arc(-19, yb - 5.5, 1.5, 0, TAU);
        x.fill();
        x.strokeStyle = INK;
        x.lineWidth = 2.2;
        x.beginPath();
        x.moveTo(-12.5, yb - 9);
        x.quadraticCurveTo(-7, yb - 2, -8, yb + 7);
        x.stroke();
        x.fillStyle = HOG.foot;
        x.fill(footF);
        x.fillStyle = HOG.skin;
        x.fill(armP);
        x.lineWidth = 1.6;
        x.stroke(armP);
        // face
        x.fillStyle = INK;
        x.beginPath();
        x.arc(25.8, yb - 1.8, 3.4, 0, TAU);
        x.fill();
        x.fillStyle = PAPER;
        x.beginPath();
        x.arc(26.6, yb - 2.9, 0.9, 0, TAU);
        x.fill();
        x.fillStyle = rgba(C.pink, 0.9);
        x.beginPath();
        x.arc(12.5, yb + 1.5, 3.3, 0, TAU);
        x.fill();
        if (o.blink || o.happy) {
          x.strokeStyle = INK;
          x.lineWidth = 1.9;
          x.beginPath();
          if (o.happy) x.arc(13.5, yb - 4.5, 2.8, Math.PI * 1.1, Math.PI * 1.9);
          else x.arc(13.5, yb - 6.5, 2.6, Math.PI * 0.15, Math.PI * 0.85);
          x.stroke();
        } else {
          x.fillStyle = INK;
          x.beginPath();
          x.ellipse(13.8, yb - 5.8, 2.5, 3.6, 0, 0, TAU);
          x.fill();
          x.fillStyle = PAPER;
          x.beginPath();
          x.arc(14.6, yb - 7.1, 1, 0, TAU);
          x.fill();
        }
        x.strokeStyle = INK;
        x.lineWidth = 1.6;
        x.beginPath();
        if (o.happy) x.arc(19, yb + 1.5, 3.2, Math.PI * 0.1, Math.PI * 0.9);
        else x.arc(19.5, yb + 0.5, 2.4, Math.PI * 0.2, Math.PI * 0.8);
        x.stroke();
      }

      /** Ježko curled into a ball, centred on (0, 0). */
      function drawBall(x) {
        const R = 15;
        const N = 12;
        const p = new Path2D();
        for (let i = 0; i < N; i++) {
          const a = (i / N) * TAU;
          const m = a + TAU / N / 2;
          if (i === 0) p.moveTo(Math.cos(a) * R, Math.sin(a) * R);
          else p.lineTo(Math.cos(a) * R, Math.sin(a) * R);
          p.lineTo(Math.cos(m) * (R + 7.5), Math.sin(m) * (R + 7.5));
        }
        p.closePath();
        x.strokeStyle = INK;
        x.lineWidth = 4.6;
        x.stroke(p);
        x.fillStyle = HOG.fur;
        x.fill(p);
        x.save();
        x.clip(p);
        x.strokeStyle = HOG.furHi;
        x.lineWidth = 1.7;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU + 0.3;
          const r0 = 6 + (i % 3) * 3;
          x.beginPath();
          x.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
          x.lineTo(Math.cos(a - 0.15) * (r0 + 7), Math.sin(a - 0.15) * (r0 + 7));
          x.stroke();
        }
        x.restore();
        const face = ellipsePath(5, 5.5, 8, 6.5, -0.4);
        x.fillStyle = HOG.skin;
        x.fill(face);
        x.lineWidth = 1.8;
        x.stroke(face);
        x.fillStyle = INK;
        x.beginPath();
        x.arc(11.5, 8.5, 2.6, 0, TAU);
        x.fill();
        x.beginPath();
        x.lineWidth = 1.7;
        x.arc(4, 3.5, 2.2, Math.PI * 0.1, Math.PI * 0.9);
        x.stroke();
        const pack = new Path2D();
        pack.roundRect(-17, -8, 9, 14, 3);
        x.fillStyle = C.tomato;
        x.fill(pack);
        x.stroke(pack);
      }

      function drawApple(x) {
        x.strokeStyle = INK;
        x.lineWidth = 2.6;
        x.beginPath();
        x.moveTo(0, -6);
        x.lineTo(1.6, -12.5);
        x.stroke();
        const body = new Path2D();
        body.moveTo(0, -6);
        body.bezierCurveTo(6, -11.5, 13.5, -6.5, 12, 2);
        body.bezierCurveTo(11, 9, 5, 12.5, 0, 11);
        body.bezierCurveTo(-5, 12.5, -11, 9, -12, 2);
        body.bezierCurveTo(-13.5, -6.5, -6, -11.5, 0, -6);
        x.fillStyle = C.tomato;
        x.fill(body);
        x.save();
        x.clip(body);
        x.translate(3, 2);
        dots(x, mix(C.tomato, C.walnut, 0.45), 4, 0.95, 0, 0, 12, 12);
        x.restore();
        x.lineWidth = 2.2;
        x.stroke(body);
        const leaf = ellipsePath(6, -10.5, 5.2, 2.5, -0.45);
        x.fillStyle = C.avocado;
        x.fill(leaf);
        x.lineWidth = 1.6;
        x.stroke(leaf);
        x.strokeStyle = PAPER;
        x.lineWidth = 2.3;
        x.beginPath();
        x.arc(-4.5, -0.5, 4.8, Math.PI * 1.05, Math.PI * 1.5);
        x.stroke();
      }

      function drawFig(x) {
        const body = new Path2D();
        body.moveTo(0, -10);
        body.bezierCurveTo(3, -8, 6, -5, 9, 0);
        body.bezierCurveTo(13, 6, 10, 12, 0, 12);
        body.bezierCurveTo(-10, 12, -13, 6, -9, 0);
        body.bezierCurveTo(-6, -5, -3, -8, 0, -10);
        x.fillStyle = C.mustard;
        x.fill(body);
        x.save();
        x.clip(body);
        x.translate(2, 4);
        dots(x, mix(C.mustard, C.tomato, 0.5), 4, 0.9, 0, 0, 12, 10);
        x.restore();
        x.strokeStyle = rgba(C.walnut, 0.4);
        x.lineWidth = 1.3;
        x.beginPath();
        x.moveTo(-1, -7);
        x.quadraticCurveTo(-6, 3, -2, 11);
        x.moveTo(1, -7);
        x.quadraticCurveTo(6, 3, 2, 11);
        x.stroke();
        x.strokeStyle = INK;
        x.lineWidth = 2.2;
        x.stroke(body);
        x.lineCap = 'round';
        x.lineWidth = 2.6;
        x.beginPath();
        x.moveTo(0, -10);
        x.quadraticCurveTo(0, -14, 2, -16);
        x.stroke();
        const leaf = ellipsePath(7, -14, 5.5, 2.8, -0.45);
        x.fillStyle = C.avocado;
        x.fill(leaf);
        x.lineWidth = 1.5;
        x.stroke(leaf);
        x.strokeStyle = PAPER;
        x.lineWidth = 2.2;
        x.beginPath();
        x.arc(-3, 4, 5, Math.PI * 1.02, Math.PI * 1.4);
        x.stroke();
      }

      function drawBee(x, up) {
        const wing = (cx, cy, rot, a) => {
          const p = ellipsePath(cx, cy, 5.5, up ? 9 : 7, rot);
          x.fillStyle = rgba(PAPER, a);
          x.fill(p);
          x.strokeStyle = INK;
          x.lineWidth = 1.6;
          x.stroke(p);
        };
        wing(-5, up ? -12 : -10, up ? -0.5 : -0.9, 0.8);
        x.strokeStyle = INK;
        x.lineWidth = 2;
        x.beginPath();
        x.moveTo(-11, 1);
        x.lineTo(-17, 2);
        x.lineTo(-11, 4);
        x.fillStyle = INK;
        x.fill();
        const body = ellipsePath(0, 0, 12.5, 9);
        x.fillStyle = C.mustard;
        x.fill(body);
        x.save();
        x.clip(body);
        x.fillStyle = INK;
        x.fillRect(-7, -10, 4, 20);
        x.fillRect(0, -10, 4, 20);
        x.restore();
        x.lineWidth = 2.2;
        x.stroke(body);
        wing(0, up ? -12 : -10, up ? 0.35 : 0.8, 0.92);
        x.fillStyle = INK;
        x.beginPath();
        x.arc(8, -2.5, 2.1, 0, TAU);
        x.fill();
        x.fillStyle = PAPER;
        x.beginPath();
        x.arc(8.6, -3.2, 0.7, 0, TAU);
        x.fill();
        x.strokeStyle = INK;
        x.lineWidth = 1.5;
        x.beginPath();
        x.moveTo(9, -7);
        x.quadraticCurveTo(11, -12, 14, -13);
        x.stroke();
        x.beginPath();
        x.arc(14, -13, 1.6, 0, TAU);
        x.fill();
        x.beginPath();
        x.arc(8.5, 2.5, 2.2, Math.PI * 0.15, Math.PI * 0.85);
        x.stroke();
      }

      /** Things that roll: hay, melons, pine cones and snowballs. R = 17. */
      function drawRoller(x, kind) {
        const R = 17;
        const disc = ellipsePath(0, 0, R, R);
        x.strokeStyle = INK;
        if (kind === 'hay') {
          x.fillStyle = C.mustard;
          x.fill(disc);
          x.save();
          x.clip(disc);
          dots(x, mix(C.mustard, C.walnut, 0.35), 5, 0.9, -R, 2, R * 2, R);
          x.strokeStyle = mix(C.mustard, C.walnut, 0.55);
          x.lineWidth = 1.7;
          x.beginPath();
          for (let t = 0; t < 5.5 * Math.PI; t += 0.2) {
            const r = 1.5 + t * 0.85;
            const px = Math.cos(t) * r;
            const py = Math.sin(t) * r;
            if (t === 0) x.moveTo(px, py);
            else x.lineTo(px, py);
          }
          x.stroke();
          x.restore();
        } else if (kind === 'melon') {
          x.fillStyle = mix(C.avocado, C.walnut, 0.22);
          x.fill(disc);
          x.save();
          x.clip(disc);
          x.strokeStyle = mix(C.avocado, C.ivory, 0.45);
          x.lineWidth = 3;
          for (const k of [-10, -3.5, 3.5, 10]) {
            x.beginPath();
            x.ellipse(0, 0, Math.abs(k) + 1, R + 2, 0, 0, TAU);
            x.stroke();
          }
          x.restore();
        } else if (kind === 'cone') {
          x.fillStyle = mix(C.walnut, C.mustard, 0.45);
          x.fill(disc);
          x.save();
          x.clip(disc);
          x.strokeStyle = INK;
          x.lineWidth = 1.5;
          for (let ring = 0; ring < 3; ring++) {
            const r = 5 + ring * 5.5;
            const n = 5 + ring * 4;
            for (let i = 0; i < n; i++) {
              const a = (i / n) * TAU + ring * 0.4;
              x.beginPath();
              x.arc(Math.cos(a) * r, Math.sin(a) * r, 3.2, a - 1.2, a + 1.2);
              x.stroke();
            }
          }
          x.restore();
        } else {
          x.fillStyle = PAPER;
          x.fill(disc);
          x.save();
          x.clip(disc);
          x.fillStyle = mix(C.ivory, C.cobalt, 0.28);
          x.beginPath();
          x.arc(0, 0, R + 1, 0, TAU);
          x.arc(-5, -5, R, 0, TAU, true);
          x.fill();
          x.restore();
        }
        x.lineWidth = 2.4;
        x.strokeStyle = INK;
        x.stroke(disc);
      }

      const spr = {};
      function makeSprites() {
        const mk = (o) => sprite(78, 66, 35, 59, (x) => drawHog(x, o));
        spr.run = [];
        for (let i = 0; i < 8; i++) spr.run.push(mk({ run: i / 8 }));
        spr.idle = mk({});
        spr.blink = mk({ blink: true });
        spr.up = mk({ air: 'up' });
        spr.down = mk({ air: 'down' });
        spr.happy = mk({ happy: true });
        spr.ball = sprite(52, 52, 26, 26, drawBall);
        spr.apple = sprite(34, 34, 17, 18, drawApple);
        spr.fig = sprite(32, 34, 14, 18, drawFig);
        spr.bee = [sprite(44, 40, 22, 22, (x) => drawBee(x, true)), sprite(44, 40, 22, 22, (x) => drawBee(x, false))];
        spr.roll = {};
        for (const k of ['hay', 'melon', 'cone', 'snow']) spr.roll[k] = sprite(42, 42, 21, 21, (x) => drawRoller(x, k));
      }

      // Touch buttons: plain flat discs, no shadow.
      function drawButton(x, r, icon, pressed) {
        x.fillStyle = pressed ? C.mustard : rgba(PAPER, 0.9);
        x.beginPath();
        x.arc(0, 0, r, 0, TAU);
        x.fill();
        x.strokeStyle = INK;
        x.lineWidth = 3;
        x.stroke();
        x.fillStyle = INK;
        x.beginPath();
        if (icon === 'left' || icon === 'right') {
          const d = icon === 'left' ? -1 : 1;
          const s = r * 0.36;
          x.moveTo(d * s * 1.05, 0);
          x.lineTo(-d * s * 0.7, -s);
          x.lineTo(-d * s * 0.7, s);
          x.closePath();
          x.lineJoin = 'round';
          x.lineWidth = 6;
          x.strokeStyle = INK;
          x.stroke();
          x.fill();
        } else {
          const s = r * 0.34;
          x.moveTo(0, -s * 1.1);
          x.lineTo(s * 1.05, s * 0.15);
          x.lineTo(s * 0.4, s * 0.15);
          x.lineTo(s * 0.4, s * 0.95);
          x.lineTo(-s * 0.4, s * 0.95);
          x.lineTo(-s * 0.4, s * 0.15);
          x.lineTo(-s * 1.05, s * 0.15);
          x.closePath();
          x.lineJoin = 'round';
          x.lineWidth = 5;
          x.strokeStyle = INK;
          x.stroke();
          x.fill();
        }
      }
      const BTN_R = 54;
      const JUMP_R = 70;
      function makeButtons() {
        spr.btn = {};
        for (const k of ['left', 'right', 'jump']) {
          const r = k === 'jump' ? JUMP_R : BTN_R;
          const size = r * 2 + 8;
          spr.btn[k] = [false, true].map((p) => sprite(size, size, size / 2, size / 2, (x) => drawButton(x, r, k, p)));
        }
      }

      // ------------------------------------------------------ art --

      /** A periodic skyline across a strip LW wide: y at x. */
      function wave(base, amp, comps) {
        let sum = 0;
        for (const c of comps) sum += Math.abs(c[1]);
        return (px) => {
          let f = 0;
          for (const c of comps) f += c[1] * Math.sin((TAU * c[0] * px) / LW + c[2]);
          return base - amp * (0.5 + (0.5 * f) / sum);
        };
      }
      function fillWave(x, fn, color, bottom) {
        const p = new Path2D();
        p.moveTo(-8, bottom);
        for (let px = -8; px <= LW + 8; px += 8) p.lineTo(px, fn(px));
        p.lineTo(LW + 8, bottom);
        p.closePath();
        x.fillStyle = color;
        x.fill(p);
        return p;
      }
      /** Draws at px, and again a strip-width away when it straddles the seam. */
      function wrapAt(px, half, fn) {
        fn(px);
        if (px - half < 0) fn(px + LW);
        if (px + half > LW) fn(px - LW);
      }

      function lollipop(x, px, py, s, leaf, dark, trunk) {
        x.fillStyle = trunk;
        x.fillRect(px - 2.5 * s, py - 26 * s, 5 * s, 26 * s + 2);
        const crown = ellipsePath(px, py - 37 * s, 17 * s, 17 * s);
        x.fillStyle = leaf;
        x.fill(crown);
        x.save();
        x.clip(crown);
        dots(x, dark, Math.max(3, 6 * s), Math.max(0.55, 1.25 * s), px - 20 * s, py - 38 * s, 40 * s, 24 * s);
        x.restore();
      }
      function poplar(x, px, py, s, leaf, dark, trunk) {
        x.fillStyle = trunk;
        x.fillRect(px - 2 * s, py - 18 * s, 4 * s, 18 * s + 2);
        const crown = ellipsePath(px, py - 46 * s, 9.5 * s, 32 * s);
        x.fillStyle = leaf;
        x.fill(crown);
        x.save();
        x.clip(crown);
        dots(x, dark, Math.max(3, 6 * s), Math.max(0.55, 1.25 * s), px, py - 80 * s, 12 * s, 70 * s);
        x.restore();
      }
      function pine(x, px, py, s, leaf, dark, snow, trunk = C.walnut) {
        x.fillStyle = trunk;
        x.fillRect(px - 3 * s, py - 14 * s, 6 * s, 14 * s + 2);
        for (let i = 0; i < 3; i++) {
          const w = (25 - i * 6) * s;
          const base = py - (9 + i * 17) * s;
          const tip = base - (30 - i * 3) * s;
          const tri = new Path2D();
          tri.moveTo(px - w, base);
          tri.lineTo(px, tip);
          tri.lineTo(px + w, base);
          tri.closePath();
          x.fillStyle = leaf;
          x.fill(tri);
          x.save();
          x.clip(tri);
          dots(x, dark, Math.max(3, 6 * s), Math.max(0.55, 1.3 * s), px, tip, w, base - tip);
          x.restore();
          if (snow) {
            const k = 0.45;
            const cap = new Path2D();
            const yb = tip + (base - tip) * k;
            const wb = w * k;
            cap.moveTo(px - wb, yb);
            cap.lineTo(px, tip);
            cap.lineTo(px + wb, yb);
            for (let j = 1; j < 6; j++) cap.lineTo(px + wb - (wb * 2 * j) / 6, yb + (j % 2 ? 3.5 * s : 0));
            cap.closePath();
            x.fillStyle = snow;
            x.fill(cap);
          }
        }
      }
      function cypress(x, px, py, s, leaf, dark) {
        const p = new Path2D();
        p.moveTo(px, py - 78 * s);
        p.quadraticCurveTo(px + 12 * s, py - 40 * s, px + 7 * s, py);
        p.lineTo(px - 7 * s, py);
        p.quadraticCurveTo(px - 12 * s, py - 40 * s, px, py - 78 * s);
        x.fillStyle = leaf;
        x.fill(p);
        x.save();
        x.clip(p);
        dots(x, dark, Math.max(3, 5 * s), Math.max(0.55, 1.1 * s), px, py - 80 * s, 14 * s, 82 * s);
        x.restore();
      }
      /** A Bosnian haystack: a tall cone round a pole. */
      function haystack(x, px, py, s) {
        x.fillStyle = mix(C.walnut, C.mustard, 0.2);
        x.fillRect(px - 1.6 * s, py - 66 * s, 3.2 * s, 20 * s);
        const p = new Path2D();
        p.moveTo(px - 21 * s, py);
        p.bezierCurveTo(px - 24 * s, py - 28 * s, px - 12 * s, py - 48 * s, px, py - 54 * s);
        p.bezierCurveTo(px + 12 * s, py - 48 * s, px + 24 * s, py - 28 * s, px + 21 * s, py);
        p.closePath();
        x.fillStyle = C.mustard;
        x.fill(p);
        x.save();
        x.clip(p);
        dots(x, mix(C.mustard, C.walnut, 0.4), Math.max(3, 5 * s), Math.max(0.5, 1.1 * s), px + 2 * s, py - 56 * s, 26 * s, 58 * s);
        x.strokeStyle = mix(C.mustard, C.walnut, 0.45);
        x.lineWidth = Math.max(0.6, 1.3 * s);
        for (let k = 0; k < 5; k++) {
          const yy = py - (8 + k * 10) * s;
          x.beginPath();
          x.moveTo(px - 24 * s, yy + 3 * s);
          x.quadraticCurveTo(px, yy - 3 * s, px + 24 * s, yy + 3 * s);
          x.stroke();
        }
        x.restore();
      }
      /** A whitewashed house with a steep hipped roof. */
      function cottage(x, px, py, s, roof, wall = PAPER) {
        const w = 64 * s;
        const h = 36 * s;
        x.fillStyle = wall;
        x.fillRect(px - w / 2, py - h, w, h);
        x.fillStyle = mix(C.walnut, C.mustard, 0.3);
        x.fillRect(px - w / 2, py - h, w, 7 * s);
        const r = new Path2D();
        r.moveTo(px - w / 2 - 7 * s, py - h);
        r.lineTo(px - w * 0.14, py - h - 34 * s);
        r.lineTo(px + w * 0.14, py - h - 34 * s);
        r.lineTo(px + w / 2 + 7 * s, py - h);
        r.closePath();
        x.fillStyle = roof;
        x.fill(r);
        x.save();
        x.clip(r);
        dots(x, mix(roof, C.walnut, 0.45), Math.max(3, 5 * s), Math.max(0.5, 1.1 * s), px + w * 0.05, py - h - 36 * s, w, 40 * s);
        x.restore();
        x.fillStyle = C.walnut;
        const ww = 8 * s;
        x.fillRect(px - w * 0.32, py - h + 13 * s, ww, ww * 1.2);
        x.fillRect(px + w * 0.32 - ww, py - h + 13 * s, ww, ww * 1.2);
        x.fillRect(px - 5 * s, py - 16 * s, 10 * s, 16 * s);
        x.fillStyle = C.turquoise;
        x.fillRect(px - w * 0.32 - 2.5 * s, py - h + 12 * s, 2.5 * s, ww * 1.4);
        x.fillRect(px + w * 0.32, py - h + 12 * s, 2.5 * s, ww * 1.4);
      }
      function minaret(x, mx, py, s, wall, cap) {
        const w = 9 * s;
        x.fillStyle = wall;
        x.fillRect(mx - w / 2 - 2 * s, py - 30 * s, w + 4 * s, 30 * s);
        x.fillRect(mx - w / 2, py - 118 * s, w, 90 * s);
        x.fillStyle = cap;
        x.fillRect(mx - w / 2 - 3.5 * s, py - 92 * s, w + 7 * s, 5 * s);
        x.fillRect(mx - w / 2 - 1 * s, py - 120 * s, w + 2 * s, 3 * s);
        x.beginPath();
        x.moveTo(mx - w / 2 - 1 * s, py - 118 * s);
        x.lineTo(mx, py - 150 * s);
        x.lineTo(mx + w / 2 + 1 * s, py - 118 * s);
        x.closePath();
        x.fill();
        x.strokeStyle = C.mustard;
        x.lineWidth = Math.max(0.8, 1.6 * s);
        x.beginPath();
        x.moveTo(mx, py - 150 * s);
        x.lineTo(mx, py - 158 * s);
        x.stroke();
        x.beginPath();
        x.arc(mx + 1.2 * s, py - 161 * s, 3 * s, Math.PI * 0.6, Math.PI * 1.6);
        x.stroke();
        x.fillStyle = mix(cap, C.walnut, 0.3);
        for (let k = 0; k < 3; k++) x.fillRect(mx - 1.2 * s, py - (60 + k * 16) * s, 2.4 * s, 6 * s);
      }
      /** A small village mosque with its minaret. */
      function mosque(x, px, py, s, roof) {
        const w = 74 * s;
        const h = 40 * s;
        x.fillStyle = PAPER;
        x.fillRect(px - w / 2, py - h, w, h);
        const r = new Path2D();
        r.moveTo(px - w / 2 - 6 * s, py - h);
        r.lineTo(px - w * 0.2, py - h - 22 * s);
        r.lineTo(px + w * 0.2, py - h - 22 * s);
        r.lineTo(px + w / 2 + 6 * s, py - h);
        r.closePath();
        x.fillStyle = roof;
        x.fill(r);
        x.fillStyle = C.walnut;
        for (let k = -1; k <= 1; k++) {
          x.beginPath();
          x.roundRect(px + k * 20 * s - 4 * s, py - h + 11 * s, 8 * s, 14 * s, [4 * s, 4 * s, 0, 0]);
          x.fill();
        }
        x.fillStyle = mix(C.walnut, C.mustard, 0.3);
        x.fillRect(px - w / 2 - 8 * s, py - 14 * s, 14 * s, 14 * s);
        minaret(x, px + w / 2 + 8 * s, py, s, PAPER, roof);
      }
      /** A Mostar stone house: pale walls, a stone-slab roof, turquoise shutters. */
      function stoneHouse(x, px, py, s, wall, roof) {
        const w = 58 * s;
        const h = 44 * s;
        x.fillStyle = wall;
        x.fillRect(px - w / 2, py - h, w, h);
        const r = new Path2D();
        r.moveTo(px - w / 2 - 6 * s, py - h);
        r.lineTo(px, py - h - 24 * s);
        r.lineTo(px + w / 2 + 6 * s, py - h);
        r.closePath();
        x.fillStyle = roof;
        x.fill(r);
        x.save();
        x.clip(r);
        x.strokeStyle = mix(roof, C.walnut, 0.35);
        x.lineWidth = Math.max(0.6, 1.1 * s);
        for (let k = 1; k < 4; k++) {
          x.beginPath();
          x.moveTo(px - w, py - h - k * 6 * s);
          x.lineTo(px + w, py - h - k * 6 * s);
          x.stroke();
        }
        x.restore();
        x.fillStyle = C.walnut;
        x.fillRect(px - w * 0.3, py - h + 10 * s, 7 * s, 10 * s);
        x.fillRect(px + w * 0.3 - 7 * s, py - h + 10 * s, 7 * s, 10 * s);
        x.fillStyle = C.turquoise;
        x.fillRect(px - w * 0.3 - 3 * s, py - h + 9 * s, 3 * s, 12 * s);
        x.fillRect(px + w * 0.3, py - h + 9 * s, 3 * s, 12 * s);
        x.fillStyle = mix(C.walnut, C.mustard, 0.25);
        x.fillRect(px - 5 * s, py - 18 * s, 10 * s, 18 * s);
      }
      function domedMosque(x, px, py, s, wall, roof) {
        const w = 70 * s;
        x.fillStyle = wall;
        x.fillRect(px - w / 2, py - 34 * s, w, 34 * s);
        x.fillStyle = roof;
        x.beginPath();
        x.arc(px, py - 34 * s, 24 * s, Math.PI, 0);
        x.fill();
        x.fillRect(px - 2 * s, py - 64 * s, 4 * s, 8 * s);
        x.fillStyle = C.walnut;
        for (let k = -1; k <= 1; k++) {
          x.beginPath();
          x.roundRect(px + k * 18 * s - 3.5 * s, py - 26 * s, 7 * s, 12 * s, [3.5 * s, 3.5 * s, 0, 0]);
          x.fill();
        }
        minaret(x, px + w / 2 + 6 * s, py, s, wall, roof);
      }

      /** Sharp peaks with snow caps, for the far mountains. */
      function peaks(x, list, base, rock, rockDark, snow) {
        for (const [px, ph, hw] of list) {
          wrapAt(px, hw, (qx) => {
            const top = base - ph;
            const p = new Path2D();
            p.moveTo(qx - hw, base + 200);
            p.lineTo(qx - hw, base);
            p.lineTo(qx - hw * 0.45, base - ph * 0.55);
            p.lineTo(qx, top);
            p.lineTo(qx + hw * 0.5, base - ph * 0.5);
            p.lineTo(qx + hw, base);
            p.lineTo(qx + hw, base + 200);
            p.closePath();
            x.fillStyle = rock;
            x.fill(p);
            x.fillStyle = rockDark;
            x.beginPath();
            x.moveTo(qx, top);
            x.lineTo(qx + hw * 0.5, base - ph * 0.5);
            x.lineTo(qx + hw, base);
            x.lineTo(qx + hw, base + 200);
            x.lineTo(qx + hw * 0.08, base + 200);
            x.closePath();
            x.fill();
            if (snow) {
              const k = 0.38;
              const yb = top + ph * k;
              x.fillStyle = snow;
              x.beginPath();
              x.moveTo(qx - hw * 0.45 * (k / 0.45), yb);
              x.lineTo(qx, top);
              x.lineTo(qx + hw * 0.5 * (k / 0.5), yb);
              const n = 6;
              const left = qx - hw * k;
              const right = qx + hw * k;
              for (let j = 1; j < n; j++) x.lineTo(right - ((right - left) * j) / n, yb + (j % 2 ? 9 : -2));
              x.closePath();
              x.fill();
            }
          });
        }
      }

      /** One cloud shape: a flat base and a few bumps. */
      function cloudSprite(seed, col, shadeCol) {
        const R = rng(seed);
        const w = 120 + R() * 70;
        const bumps = [];
        let px = 14;
        while (px < w - 14) {
          const r = 14 + R() * 16;
          bumps.push([px + r * 0.6, -r * 0.6 - R() * 8, r]);
          px += r * 1.1;
        }
        const left = Math.min(0, ...bumps.map((b) => b[0] - b[2])) - 2;
        const right = Math.max(...bumps.map((b) => b[0] + b[2])) + 2;
        const top = Math.min(...bumps.map((b) => b[1] - b[2])) - 2;
        return sprite(right - left, -top + 1, -left, -top, (x) => {
          x.beginPath();
          x.rect(left, top, right - left, -top);
          x.clip();
          const p = new Path2D();
          for (const [bx, by, r] of bumps) {
            p.moveTo(bx + r, by);
            p.arc(bx, by, r, 0, TAU);
          }
          p.rect(bumps[0][0], -16, bumps[bumps.length - 1][0] - bumps[0][0], 16);
          x.fillStyle = col;
          x.fill(p);
          x.save();
          x.clip(p);
          x.fillStyle = shadeCol;
          x.fillRect(left, -9, right - left, 10);
          x.restore();
        });
      }

      const THEMES = [
        {
          // Green hills: a pale sky, meadows, a red-roofed village and its minaret.
          sky: C.ivory,
          sun: C.mustard,
          sunX: 0.7,
          sunY: 150,
          sunR: 52,
          cloud: PAPER,
          cloudShade: mix(C.ivory, C.turquoise, 0.25),
          soil: mix(C.walnut, C.tomato, 0.22),
          soilDot: mix(C.walnut, C.tomato, 0.04),
          soilSide: rgba(C.walnut, 0.32),
          pebble: mix(C.walnut, C.ivory, 0.3),
          cap: 'grass',
          capC: C.avocado,
          capHi: mix(C.avocado, C.mustard, 0.45),
          plank: mix(C.walnut, C.mustard, 0.48),
          leaf: mix(C.avocado, C.walnut, 0.1),
          leafDark: mix(C.avocado, C.walnut, 0.45),
          trunk: mix(C.walnut, C.mustard, 0.2),
          puddle: mix(C.cobalt, C.turquoise, 0.4),
          water: mix(C.turquoise, C.avocado, 0.2),
          waterDeep: mix(C.turquoise, C.cobalt, 0.4),
          step: 'grass',
          far(x, gy) {
            const m = wave(gy - 150, 80, [[2, 1, 0.4], [5, 0.45, 1.3], [9, 0.18, 2.2]]);
            const p = fillWave(x, m, mix(C.turquoise, C.ivory, 0.62), gy + 200);
            shade(x, p, mix(C.turquoise, C.ivory, 0.47), gy - 90, gy + 60, 8);
            const h = wave(gy - 82, 40, [[3, 1, 2.1], [7, 0.35, 0.2]]);
            const p2 = fillWave(x, h, mix(C.avocado, C.ivory, 0.55), gy + 200);
            shade(x, p2, mix(C.avocado, C.ivory, 0.4), gy - 50, gy + 80, 7);
            const R = rng(3);
            for (const vx of [1110, 1142, 1176, 1300, 1336, 1368, 1400]) cottage(x, vx, h(vx) + 6, 0.38 + R() * 0.12, C.tomato);
            mosque(x, 1238, h(1238) + 6, 0.4, mix(C.walnut, C.cobalt, 0.25));
          },
          mid(x, gy) {
            const h = wave(gy - 44, 46, [[3, 1, 2.0], [6, 0.4, 0.4], [11, 0.12, 1]]);
            const p = fillWave(x, h, mix(C.avocado, C.ivory, 0.32), gy + 200);
            x.save();
            x.clip(p);
            for (const fx of [330, 1450]) {
              const fy = h(fx) + 38;
              const field = ellipsePath(fx, fy, 160, 30, -0.06);
              x.fillStyle = mix(C.mustard, C.ivory, 0.25);
              x.fill(field);
              x.save();
              x.clip(field);
              x.strokeStyle = mix(C.mustard, C.walnut, 0.25);
              x.lineWidth = 1.2;
              for (let k = -5; k <= 5; k++) {
                x.beginPath();
                x.moveTo(fx - 170, fy + k * 6 - 6);
                x.lineTo(fx + 170, fy + k * 6 + 12);
                x.stroke();
              }
              x.restore();
            }
            x.restore();
            shade(x, p, mix(C.avocado, C.ivory, 0.12), gy - 10, gy + 120, 7);
            const R = rng(7);
            for (let i = 0; i < 16; i++) {
              const px = (i + 0.3 + R() * 0.4) * (LW / 16);
              const s = 0.55 + R() * 0.25;
              const kind = R() < 0.6 ? lollipop : poplar;
              const y = h(px) + 4;
              wrapAt(px, 30, (qx) => kind(x, qx, y, s, mix(C.avocado, C.walnut, 0.05), mix(C.avocado, C.walnut, 0.4), mix(C.walnut, C.mustard, 0.25)));
            }
            for (const hx of [700, 760, 1700, 1760, 1810]) haystack(x, hx, h(hx) + 3, 0.5);
          },
          near(x, gy) {
            const h = wave(gy - 6, 30, [[4, 1, 1.3], [9, 0.3, 0.1]]);
            const p = fillWave(x, h, mix(C.avocado, C.walnut, 0.2), gy + 200);
            shade(x, p, mix(C.avocado, C.walnut, 0.42), gy + 10, gy + 140, 7);
            const R = rng(11);
            for (let i = 0; i < 9; i++) {
              const px = (i + R()) * (LW / 9);
              const s = 0.9 + R() * 0.35;
              const y = h(px) + 6;
              wrapAt(px, 40, (qx) => lollipop(x, qx, y, s, mix(C.avocado, C.walnut, 0.3), mix(C.avocado, C.walnut, 0.6), C.walnut));
            }
            for (let i = 0; i < 14; i++) {
              const px = (i + R()) * (LW / 14);
              const y = h(px) + 8;
              const col = mix(C.avocado, C.walnut, 0.32);
              wrapAt(px, 30, (qx) => {
                x.fillStyle = col;
                x.beginPath();
                x.arc(qx - 12, y - 6, 11, 0, TAU);
                x.arc(qx + 2, y - 11, 14, 0, TAU);
                x.arc(qx + 16, y - 5, 10, 0, TAU);
                x.fill();
              });
            }
          },
        },
        {
          // The old bridge: a warm evening over Mostar, stone houses, minarets.
          sky: mix(C.pink, C.ivory, 0.58),
          sun: mix(C.mustard, C.ivory, 0.2),
          sunX: 0.3,
          sunY: 170,
          sunR: 60,
          cloud: mix(C.ivory, PAPER, 0.5),
          cloudShade: mix(C.pink, C.ivory, 0.3),
          soil: mix(C.ivory, C.pink, 0.28),
          soilDot: mix(C.pink, C.walnut, 0.25),
          soilSide: rgba(C.walnut, 0.2),
          pebble: null,
          masonry: true,
          cap: 'cobble',
          capC: mix(C.ivory, C.walnut, 0.35),
          capHi: mix(C.ivory, C.pink, 0.15),
          plank: mix(C.walnut, C.mustard, 0.4),
          leaf: mix(C.avocado, C.walnut, 0.25),
          leafDark: mix(C.avocado, C.walnut, 0.6),
          trunk: C.walnut,
          water: C.turquoise,
          waterDeep: mix(C.turquoise, C.cobalt, 0.45),
          puddle: mix(C.cobalt, C.turquoise, 0.3),
          step: 'stone',
          far(x, gy) {
            const m = wave(gy - 175, 95, [[1, 1, 0.9], [3, 0.45, 2.0], [7, 0.2, 0.3], [16, 0.07, 1.2]]);
            const p = fillWave(x, m, mix(C.cobalt, C.ivory, 0.62), gy + 200);
            x.save();
            x.clip(p);
            // the shaded face of every peak, down to the next valley
            x.fillStyle = mix(C.cobalt, C.ivory, 0.5);
            let peak = null;
            for (let px = -200; px <= LW + 200; px += 4) {
              const y0 = m(px - 4);
              const y1 = m(px);
              const y2 = m(px + 4);
              if (y1 <= y0 && y1 < y2) peak = px;
              else if (peak != null && y1 >= y0 && y1 > y2) {
                x.beginPath();
                x.moveTo(peak, m(peak));
                for (let q = peak; q <= px; q += 4) x.lineTo(q, m(q));
                x.lineTo(px + 10, gy + 200);
                x.lineTo(peak + (px - peak) * 0.25, gy + 200);
                x.closePath();
                x.fill();
                peak = null;
              }
            }
            dots(x, mix(C.cobalt, C.ivory, 0.45), 7, 1.2, -10, gy - 40, LW + 20, 200);
            x.restore();
            const m2 = wave(gy - 92, 44, [[3, 1, 0.3], [8, 0.3, 1.7]]);
            const p2 = fillWave(x, m2, mix(C.avocado, C.ivory, 0.6), gy + 200);
            shade(x, p2, mix(C.avocado, C.ivory, 0.45), gy - 60, gy + 80, 7);
          },
          mid(x, gy) {
            const h = wave(gy - 52, 40, [[2, 1, 1.0], [5, 0.3, 2.2]]);
            const p = fillWave(x, h, mix(C.avocado, C.ivory, 0.45), gy + 200);
            shade(x, p, mix(C.avocado, C.ivory, 0.3), gy - 20, gy + 120, 7);
            const R = rng(21);
            const roof = mix(C.walnut, C.ivory, 0.45);
            for (let i = 0; i < 30; i++) {
              const px = (i + R() * 0.6) * (LW / 30);
              const s = 0.5 + R() * 0.22;
              const y = h(px) + 8 + (i % 2) * 16;
              const wall = R() < 0.5 ? PAPER : mix(C.ivory, C.pink, 0.2);
              if (R() < 0.3) {
                const cy = y - 2;
                wrapAt(px, 20, (qx) => cypress(x, qx + 30 * s, cy, s * 0.9, mix(C.avocado, C.walnut, 0.4), mix(C.avocado, C.walnut, 0.7)));
              }
              wrapAt(px, 40, (qx) => stoneHouse(x, qx, y, s, wall, roof));
            }
            for (const mx of [520, 1490]) domedMosque(x, mx, h(mx) + 30, 0.75, PAPER, mix(C.walnut, C.ivory, 0.4));
          },
          near(x, gy) {
            const h = wave(gy - 2, 16, [[5, 1, 0.5], [11, 0.3, 1.1]]);
            const p = fillWave(x, h, mix(C.avocado, C.walnut, 0.25), gy + 200);
            shade(x, p, mix(C.avocado, C.walnut, 0.5), gy + 10, gy + 140, 7);
            const R = rng(23);
            for (let i = 0; i < 8; i++) {
              const px = (i + 0.2 + R() * 0.5) * (LW / 8);
              const y = h(px) + 6;
              const wall = mix(C.ivory, C.pink, 0.15 + R() * 0.15);
              wrapAt(px, 60, (qx) => stoneHouse(x, qx, y, 1, wall, mix(C.walnut, C.ivory, 0.3)));
              const tx = px + 60 + R() * 50;
              const ty = h(tx) + 6;
              if (R() < 0.5) wrapAt(tx, 20, (qx) => cypress(x, qx, ty, 1, mix(C.avocado, C.walnut, 0.4), mix(C.avocado, C.walnut, 0.7)));
              else wrapAt(tx, 30, (qx) => lollipop(x, qx, ty, 1, mix(C.avocado, C.walnut, 0.25), mix(C.avocado, C.walnut, 0.6), C.walnut));
            }
          },
        },
        {
          // Waterfall forest: misty ridges, the falls, a fortress over the water.
          sky: mix(C.turquoise, C.ivory, 0.72),
          sun: mix(C.mustard, C.ivory, 0.45),
          sunX: 0.62,
          sunY: 120,
          sunR: 44,
          cloud: PAPER,
          cloudShade: mix(C.turquoise, C.ivory, 0.5),
          soil: mix(mix(C.cobalt, C.walnut, 0.45), C.avocado, 0.3),
          soilDot: mix(mix(C.cobalt, C.walnut, 0.6), C.avocado, 0.2),
          soilSide: rgba(C.walnut, 0.32),
          pebble: mix(mix(C.cobalt, C.avocado, 0.5), C.ivory, 0.45),
          cap: 'moss',
          capC: C.avocado,
          capHi: mix(C.avocado, C.mustard, 0.5),
          plank: mix(C.walnut, C.mustard, 0.38),
          leaf: mix(C.avocado, C.turquoise, 0.25),
          leafDark: mix(C.avocado, C.walnut, 0.5),
          trunk: C.walnut,
          water: C.turquoise,
          waterDeep: mix(C.turquoise, C.cobalt, 0.5),
          puddle: mix(C.turquoise, C.cobalt, 0.35),
          step: 'moss',
          far(x, gy) {
            const m = wave(gy - 190, 90, [[2, 1, 2.4], [5, 0.4, 0.6], [11, 0.12, 1.4]]);
            const p = fillWave(x, m, mix(C.cobalt, C.ivory, 0.64), gy + 200);
            shade(x, p, mix(C.cobalt, C.ivory, 0.52), gy - 120, gy + 40, 8);
            const m2 = wave(gy - 118, 54, [[3, 1, 1.0], [7, 0.35, 2.6]]);
            const p2 = fillWave(x, m2, mix(C.turquoise, C.ivory, 0.45), gy + 200);
            shade(x, p2, mix(C.turquoise, C.ivory, 0.3), gy - 60, gy + 80, 7);
            // the wide tiered falls on the far ridge
            const fx = 760;
            for (let tier = 0; tier < 3; tier++) {
              const ty = m2(fx) + 6 + tier * 30;
              const half = 90 + tier * 40;
              x.fillStyle = mix(C.turquoise, C.ivory, 0.5);
              x.fillRect(fx - half, ty, half * 2, 26);
              x.fillStyle = mix(C.turquoise, C.ivory, 0.2);
              x.fillRect(fx - half, ty - 2, half * 2, 4);
              x.fillStyle = PAPER;
              for (let k = -half + 5; k < half - 4; k += 11) x.fillRect(fx + k, ty + 3 + ((k * 5) & 3), 2, 10 + ((k * 7) & 7));
              x.beginPath();
              for (let k = -half; k < half; k += 10) {
                x.moveTo(fx + k + 10, ty + 26);
                x.arc(fx + k + 5, ty + 26, 5, 0, Math.PI, true);
              }
              x.fill();
            }
            const R = rng(31);
            for (let i = 0; i < 60; i++) {
              const px = R() * LW;
              const s = 0.28 + R() * 0.12;
              const y = m2(px) + 10 + R() * 30;
              wrapAt(px, 10, (qx) => pine(x, qx, y, s, mix(C.turquoise, C.cobalt, 0.35), mix(C.turquoise, C.cobalt, 0.6), null, mix(C.turquoise, C.cobalt, 0.5)));
            }
          },
          mid(x, gy) {
            const h = wave(gy - 58, 50, [[2, 1, 0.2], [5, 0.4, 1.9]]);
            // the crag with the fortress over the water
            const cx = 1300;
            const crag = new Path2D();
            crag.moveTo(cx - 170, gy + 40);
            crag.lineTo(cx - 120, h(cx - 120) - 60);
            crag.lineTo(cx - 70, gy - 210);
            crag.lineTo(cx + 80, gy - 215);
            crag.lineTo(cx + 140, h(cx + 140) - 70);
            crag.lineTo(cx + 190, gy + 40);
            crag.closePath();
            x.fillStyle = mix(C.cobalt, C.ivory, 0.45);
            x.fill(crag);
            shade(x, crag, mix(C.cobalt, C.ivory, 0.3), gy - 200, gy, 7);
            const wall = mix(C.ivory, C.walnut, 0.18);
            x.fillStyle = wall;
            x.fillRect(cx - 80, gy - 250, 170, 38);
            for (let k = cx - 80; k < cx + 90; k += 14) x.fillRect(k, gy - 258, 8, 9);
            x.fillRect(cx + 20, gy - 296, 40, 84);
            for (let k = cx + 20; k < cx + 60; k += 12) x.fillRect(k, gy - 304, 7, 9);
            x.fillStyle = C.walnut;
            x.fillRect(cx + 34, gy - 280, 10, 14);
            x.fillRect(cx - 50, gy - 240, 8, 12);
            x.fillRect(cx - 10, gy - 240, 8, 12);
            // the falls at its foot
            x.fillStyle = mix(C.turquoise, C.ivory, 0.45);
            x.fillRect(cx - 60, gy - 150, 120, 170);
            x.fillStyle = mix(C.turquoise, C.ivory, 0.2);
            x.fillRect(cx - 60, gy - 153, 120, 5);
            x.fillStyle = PAPER;
            for (let k = -54; k < 56; k += 12) x.fillRect(cx + k + ((k * 3) & 3), gy - 146 + ((k * 11) & 15), 3, 60 + ((k * 13) & 31));
            const p = fillWave(x, h, mix(C.avocado, C.turquoise, 0.45), gy + 200);
            shade(x, p, mix(C.avocado, C.turquoise, 0.75), gy - 20, gy + 120, 7);
            const R = rng(37);
            for (let i = 0; i < 34; i++) {
              const px = R() * LW;
              if (Math.abs(px - cx) < 90) continue;
              const s = 0.5 + R() * 0.3;
              const y = h(px) + 6;
              wrapAt(px, 20, (qx) => pine(x, qx, y, s, mix(C.turquoise, C.avocado, 0.45), mix(C.turquoise, C.walnut, 0.45), null));
            }
          },
          near(x, gy) {
            const h = wave(gy - 10, 24, [[4, 1, 0.7], [10, 0.3, 2.1]]);
            const p = fillWave(x, h, mix(C.avocado, C.walnut, 0.32), gy + 200);
            shade(x, p, mix(C.avocado, C.walnut, 0.6), gy + 10, gy + 140, 7);
            const R = rng(41);
            for (let i = 0; i < 12; i++) {
              const px = (i + R()) * (LW / 12);
              const s = 0.95 + R() * 0.4;
              const y = h(px) + 8;
              if (R() < 0.55) wrapAt(px, 30, (qx) => pine(x, qx, y, s, mix(C.avocado, C.walnut, 0.35), mix(C.avocado, C.walnut, 0.65), null));
              else wrapAt(px, 30, (qx) => lollipop(x, qx, y, s, mix(C.avocado, C.turquoise, 0.2), mix(C.avocado, C.walnut, 0.5), C.walnut));
            }
          },
        },
        {
          // Mountain snow: blue sky, white peaks, pines.
          sky: mix(C.cobalt, C.ivory, 0.62),
          sun: PAPER,
          sunX: 0.7,
          sunY: 128,
          sunR: 40,
          cloud: null,
          soil: mix(mix(C.cobalt, C.walnut, 0.3), C.ivory, 0.22),
          soilDot: mix(C.cobalt, C.walnut, 0.45),
          soilSide: rgba(C.walnut, 0.32),
          pebble: mix(C.cobalt, C.ivory, 0.55),
          cap: 'snow',
          capC: PAPER,
          capHi: mix(C.ivory, C.cobalt, 0.2),
          plank: mix(C.walnut, C.mustard, 0.4),
          leaf: mix(C.avocado, C.walnut, 0.3),
          leafDark: mix(C.avocado, C.walnut, 0.62),
          trunk: C.walnut,
          ice: mix(C.turquoise, C.ivory, 0.5),
          step: 'snow',
          far(x, gy) {
            const R = rng(51);
            const list = [];
            for (let i = 0; i < 9; i++) list.push([(i + R() * 0.5) * (LW / 9), 160 + R() * 120, 120 + R() * 60]);
            peaks(x, list, gy - 40, mix(C.cobalt, C.ivory, 0.36), mix(C.cobalt, C.ivory, 0.22), PAPER);
          },
          mid(x, gy) {
            const h = wave(gy - 56, 46, [[3, 1, 0.5], [7, 0.3, 2.3]]);
            const p = fillWave(x, h, mix(C.ivory, C.cobalt, 0.16), gy + 200);
            shade(x, p, mix(C.ivory, C.cobalt, 0.3), gy - 20, gy + 120, 7);
            const R = rng(57);
            for (let i = 0; i < 40; i++) {
              const px = R() * LW;
              const s = 0.45 + R() * 0.25;
              const y = h(px) + 6 + R() * 20;
              wrapAt(px, 20, (qx) => pine(x, qx, y, s, mix(C.turquoise, C.cobalt, 0.5), mix(C.cobalt, C.walnut, 0.5), PAPER, mix(C.cobalt, C.walnut, 0.4)));
            }
          },
          near(x, gy) {
            const h = wave(gy - 6, 28, [[4, 1, 1.9], [9, 0.3, 0.4]]);
            const p = fillWave(x, h, mix(C.ivory, C.cobalt, 0.08), gy + 200);
            shade(x, p, mix(C.ivory, C.cobalt, 0.25), gy + 20, gy + 140, 7);
            const R = rng(61);
            for (let i = 0; i < 10; i++) {
              const px = (i + R()) * (LW / 10);
              const s = 1 + R() * 0.4;
              const y = h(px) + 8;
              wrapAt(px, 30, (qx) => pine(x, qx, y, s, mix(C.avocado, C.walnut, 0.32), mix(C.avocado, C.walnut, 0.65), PAPER));
            }
          },
        },
      ];

      // ---------------------------------------------- decorations --

      const WOOD = mix(C.walnut, C.mustard, 0.32);
      const WOOD_LIGHT = mix(C.walnut, C.mustard, 0.5);

      function outlined(x, path, fill, width = 2) {
        x.fillStyle = fill;
        x.fill(path);
        x.strokeStyle = INK;
        x.lineWidth = width;
        x.stroke(path);
      }

      function decoSign(x, d) {
        const px = d.x + T / 2;
        const py = d.y;
        x.fillStyle = WOOD;
        x.fillRect(px - 3, py - 52, 6, 52);
        const b = new Path2D();
        b.moveTo(px - 28, py - 60);
        b.lineTo(px + 16, py - 60);
        b.lineTo(px + 30, py - 48);
        b.lineTo(px + 16, py - 36);
        b.lineTo(px - 28, py - 36);
        b.closePath();
        outlined(x, b, WOOD_LIGHT);
        x.drawImage(spr.apple.img, px - 18, py - 58, 20, 20);
      }
      function decoFence(x, d) {
        const w = (d.w || 4) * T;
        x.fillStyle = WOOD_LIGHT;
        x.fillRect(d.x, d.y - 31, w, 5);
        x.fillRect(d.x, d.y - 17, w, 5);
        x.fillStyle = WOOD;
        for (let px = d.x + 4; px < d.x + w; px += 40) {
          x.beginPath();
          x.moveTo(px, d.y);
          x.lineTo(px, d.y - 38);
          x.lineTo(px + 3.5, d.y - 43);
          x.lineTo(px + 7, d.y - 38);
          x.lineTo(px + 7, d.y);
          x.fill();
        }
      }
      /** The barn the hay bales roll out of. */
      function decoShed(x, d) {
        const px = d.x + T / 2;
        const py = d.y;
        const w = 104;
        const h = 62;
        x.fillStyle = mix(C.walnut, C.tomato, 0.3);
        x.fillRect(px - w / 2, py - h, w, h);
        x.strokeStyle = rgba(C.walnut, 0.5);
        x.lineWidth = 1.5;
        for (let k = px - w / 2 + 10; k < px + w / 2; k += 10) {
          x.beginPath();
          x.moveTo(k, py - h);
          x.lineTo(k, py);
          x.stroke();
        }
        const r = new Path2D();
        r.moveTo(px - w / 2 - 10, py - h + 2);
        r.lineTo(px, py - h - 36);
        r.lineTo(px + w / 2 + 10, py - h + 2);
        r.closePath();
        x.fillStyle = C.tomato;
        x.fill(r);
        x.save();
        x.clip(r);
        dots(x, mix(C.tomato, C.walnut, 0.45), 5, 1.1, px, py - h - 40, w, 44);
        x.restore();
        x.fillStyle = C.walnut;
        x.fillRect(px - 26, py - 46, 46, 46);
        x.fillStyle = C.mustard;
        x.beginPath();
        x.arc(px - 14, py, 14, Math.PI, 0);
        x.arc(px + 4, py, 16, Math.PI, 0);
        x.fill();
        x.fillStyle = WOOD_LIGHT;
        x.beginPath();
        x.moveTo(px - 26, py - 46);
        x.lineTo(px - 46, py - 40);
        x.lineTo(px - 46, py - 2);
        x.lineTo(px - 26, py);
        x.fill();
      }
      /** A market stall; its striped awning is a spring, drawn live. */
      function decoStall(x, d) {
        const w = (d.w || 3) * T;
        const py = d.y;
        x.fillStyle = WOOD;
        x.fillRect(d.x + 6, py - 2 * T + 8, 6, 2 * T - 8);
        x.fillRect(d.x + w - 12, py - 2 * T + 8, 6, 2 * T - 8);
        const counter = new Path2D();
        counter.rect(d.x + 2, py - 30, w - 4, 30);
        outlined(x, counter, WOOD_LIGHT);
        x.strokeStyle = rgba(C.walnut, 0.45);
        x.lineWidth = 1.5;
        x.beginPath();
        x.moveTo(d.x + 2, py - 15);
        x.lineTo(d.x + w - 2, py - 15);
        x.stroke();
        const R = rng(Math.floor(d.x));
        for (let i = 0; i < 9; i++) {
          const gx = d.x + 14 + (i % 5) * ((w - 28) / 4) + (i >= 5 ? 12 : 0);
          const gy = py - 36 - (i >= 5 ? 9 : 0);
          x.fillStyle = d.goods ? (R() < 0.5 ? mix(C.avocado, C.walnut, 0.2) : C.mustard) : R() < 0.6 ? C.tomato : C.mustard;
          x.beginPath();
          x.arc(gx, gy, d.goods ? 8 : 6.5, 0, TAU);
          x.fill();
          x.strokeStyle = INK;
          x.lineWidth = 1.5;
          x.stroke();
        }
      }
      function decoCart(x, d) {
        const px = d.x + T / 2;
        const py = d.y;
        x.fillStyle = mix(C.avocado, C.walnut, 0.2);
        for (const [mx, my] of [[-22, -36], [-4, -38], [14, -35], [-12, -50], [6, -51]]) {
          x.beginPath();
          x.arc(px + mx, py + my, 11, 0, TAU);
          x.fill();
          x.strokeStyle = INK;
          x.lineWidth = 1.5;
          x.stroke();
        }
        const box = new Path2D();
        box.rect(px - 40, py - 32, 76, 18);
        outlined(x, box, WOOD_LIGHT);
        x.strokeStyle = WOOD;
        x.lineWidth = 4;
        x.beginPath();
        x.moveTo(px + 36, py - 22);
        x.lineTo(px + 62, py - 12);
        x.stroke();
        const wheel = ellipsePath(px - 14, py - 13, 13, 13);
        outlined(x, wheel, WOOD);
        x.strokeStyle = INK;
        x.lineWidth = 1.5;
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 4;
          x.beginPath();
          x.moveTo(px - 14 - Math.cos(a) * 11, py - 13 - Math.sin(a) * 11);
          x.lineTo(px - 14 + Math.cos(a) * 11, py - 13 + Math.sin(a) * 11);
          x.stroke();
        }
      }
      /** A stone tower at each end of the old bridge. */
      function decoTower(x, d) {
        const px = d.x + T / 2;
        const py = d.y;
        const w = 86;
        const h = 150;
        const wall = mix(C.ivory, C.pink, 0.3);
        x.fillStyle = wall;
        x.fillRect(px - w / 2, py - h, w, h);
        x.save();
        x.beginPath();
        x.rect(px - w / 2, py - h, w, h);
        x.clip();
        x.strokeStyle = rgba(C.walnut, 0.18);
        x.lineWidth = 1.4;
        for (let k = 0; k < h; k += 15) {
          x.beginPath();
          x.moveTo(px - w / 2, py - k);
          x.lineTo(px + w / 2, py - k);
          x.stroke();
        }
        dots(x, mix(C.pink, C.walnut, 0.25), 7, 1.3, px + 10, py - h, w, h);
        x.restore();
        x.fillStyle = C.walnut;
        x.fillRect(px - 8, py - h + 30, 12, 18);
        x.fillRect(px - 26, py - 70, 9, 14);
        x.fillRect(px + 16, py - 70, 9, 14);
        const r = new Path2D();
        r.moveTo(px - w / 2 - 8, py - h);
        r.lineTo(px - 10, py - h - 46);
        r.lineTo(px + 10, py - h - 46);
        r.lineTo(px + w / 2 + 8, py - h);
        r.closePath();
        x.fillStyle = mix(C.walnut, C.ivory, 0.38);
        x.fill(r);
      }
      function decoRocks(x, d) {
        const px = d.x + T / 2;
        const py = d.y;
        for (const [ox, rw, rh] of [[-18, 26, 22], [14, 20, 16], [34, 12, 9]]) {
          const p = ellipsePath(px + ox, py - rh * 0.6, rw, rh);
          x.fillStyle = mix(C.cobalt, C.ivory, 0.32);
          x.fill(p);
          x.save();
          x.clip(p);
          dots(x, mix(C.cobalt, C.walnut, 0.4), 6, 1.2, px + ox, py - rh * 2, rw, rh * 2);
          x.fillStyle = C.avocado;
          x.beginPath();
          x.ellipse(px + ox - 3, py - rh * 1.45, rw * 0.9, rh * 0.45, 0, 0, TAU);
          x.fill();
          x.restore();
        }
      }
      function decoMound(x, d) {
        const px = d.x + T / 2;
        const py = d.y;
        const p = new Path2D();
        p.moveTo(px - 60, py + 2);
        p.quadraticCurveTo(px - 30, py - 60, px + 10, py - 58);
        p.quadraticCurveTo(px + 50, py - 50, px + 64, py + 2);
        p.closePath();
        x.fillStyle = mix(C.ivory, C.cobalt, 0.1);
        x.fill(p);
        shade(x, p, mix(C.ivory, C.cobalt, 0.35), py - 40, py, 6);
      }
      /** A waterfall from above the screen into the pool. Its foam moves live. */
      function decoFall(x, d, th) {
        const w = d.w * T;
        x.fillStyle = mix(th.water, C.ivory, 0.25);
        x.fillRect(d.x, -200, w, WATER_Y + 200);
        const R = rng(Math.floor(d.x));
        for (let k = 0; k < w; k += 7 + R() * 6) {
          x.fillStyle = R() < 0.5 ? PAPER : mix(th.water, C.ivory, 0.6);
          x.fillRect(d.x + k, -200, 2 + R() * 4, WATER_Y + 200);
        }
        x.fillStyle = PAPER;
        for (let k = -10; k < w + 10; k += 12) {
          x.beginPath();
          x.arc(d.x + k, WATER_Y - 2, 9 + R() * 5, Math.PI, 0);
          x.fill();
        }
      }
      /** A little Pliva watermill on stilts. */
      function decoMill(x, d) {
        const px = d.x + T / 2;
        const top = WATER_Y - 96;
        x.fillStyle = C.walnut;
        for (const sx of [-26, -6, 14, 30]) x.fillRect(px + sx, WATER_Y - 40, 5, 70);
        const body = new Path2D();
        body.rect(px - 34, top + 18, 70, 46);
        outlined(x, body, WOOD);
        x.strokeStyle = rgba(C.walnut, 0.5);
        x.lineWidth = 1.5;
        for (let k = px - 24; k < px + 36; k += 10) {
          x.beginPath();
          x.moveTo(k, top + 18);
          x.lineTo(k, top + 64);
          x.stroke();
        }
        const r = new Path2D();
        r.moveTo(px - 46, top + 20);
        r.lineTo(px - 8, top - 26);
        r.lineTo(px + 12, top - 26);
        r.lineTo(px + 48, top + 20);
        r.closePath();
        outlined(x, r, mix(C.walnut, C.ivory, 0.22));
        x.fillStyle = C.walnut;
        x.fillRect(px - 6, top + 34, 14, 30);
      }
      function decoCabin(x, d) {
        const x0 = d.x;
        const py = d.y;
        const w = 230;
        const h = 128;
        for (let k = 0; k < h; k += 16) {
          x.fillStyle = (k / 16) % 2 ? mix(C.walnut, C.mustard, 0.36) : mix(C.walnut, C.mustard, 0.44);
          x.beginPath();
          x.roundRect(x0 - 6, py - k - 16, w + 12, 16, 8);
          x.fill();
          x.strokeStyle = rgba(C.walnut, 0.6);
          x.lineWidth = 1.5;
          x.stroke();
        }
        const win = new Path2D();
        win.rect(x0 + 30, py - 92, 54, 44);
        outlined(x, win, C.mustard, 3);
        x.strokeStyle = INK;
        x.lineWidth = 3;
        x.beginPath();
        x.moveTo(x0 + 57, py - 92);
        x.lineTo(x0 + 57, py - 48);
        x.moveTo(x0 + 30, py - 70);
        x.lineTo(x0 + 84, py - 70);
        x.stroke();
        const door = new Path2D();
        door.roundRect(x0 + 130, py - 92, 46, 92, [20, 20, 0, 0]);
        outlined(x, door, C.tomato, 3);
        x.fillStyle = INK;
        x.beginPath();
        x.arc(x0 + 166, py - 44, 3.5, 0, TAU);
        x.fill();
        x.fillStyle = mix(C.cobalt, C.walnut, 0.5);
        x.fillRect(x0 + 160, py - h - 70, 26, 60);
        const r = new Path2D();
        r.moveTo(x0 - 26, py - h + 4);
        r.lineTo(x0 + w / 2, py - h - 92);
        r.lineTo(x0 + w + 26, py - h + 4);
        r.closePath();
        outlined(x, r, mix(C.walnut, C.tomato, 0.2), 2.5);
        const snow = new Path2D();
        snow.moveTo(x0 - 30, py - h + 2);
        snow.lineTo(x0 + w / 2, py - h - 98);
        snow.lineTo(x0 + w + 30, py - h + 2);
        for (let k = 0; k <= 12; k++) {
          const t = k / 12;
          const sx = x0 + w + 30 - t * (w + 60);
          const sy = py - h + 2 - (1 - Math.abs(2 * t - 1)) * 100 + 14 + (k % 2) * 7;
          snow.lineTo(sx, sy);
        }
        snow.closePath();
        x.fillStyle = PAPER;
        x.fill(snow);
        x.fillStyle = PAPER;
        x.fillRect(x0 + 156, py - h - 78, 34, 10);
      }
      /** A stone house you can stand on (old bridge level). */
      function decoHouse(x, d) {
        const { x0, x1, y, yg } = d;
        const w = x1 - x0;
        const wall = [mix(C.ivory, C.pink, 0.2), PAPER, mix(C.ivory, C.mustard, 0.22)][d.look % 3];
        x.fillStyle = wall;
        x.fillRect(x0, y + 12, w, yg - y - 8);
        x.save();
        x.beginPath();
        x.rect(x0, y + 12, w, yg - y - 8);
        x.clip();
        x.strokeStyle = rgba(C.walnut, 0.16);
        x.lineWidth = 1.4;
        for (let k = y + 26; k < yg; k += 14) {
          x.beginPath();
          x.moveTo(x0, k);
          x.lineTo(x1, k);
          x.stroke();
        }
        dots(x, mix(C.pink, C.walnut, 0.2), 7, 1.2, x0 + w * 0.6, y, w, yg - y);
        x.restore();
        for (let wx = x0 + 22; wx < x1 - 20; wx += 44) {
          for (let wy = y + 32; wy < yg - 40; wy += 52) {
            x.fillStyle = C.walnut;
            x.fillRect(wx, wy, 14, 20);
            x.fillStyle = C.turquoise;
            x.fillRect(wx - 6, wy - 1, 5, 22);
            x.fillRect(wx + 15, wy - 1, 5, 22);
          }
        }
        x.fillStyle = WOOD;
        x.fillRect(x0 + w / 2 - 12, yg - 40, 24, 40);
        const roof = new Path2D();
        roof.rect(x0 - 6, y - 2, w + 12, 16);
        outlined(x, roof, mix(C.walnut, C.ivory, 0.42), 2);
        x.strokeStyle = rgba(C.walnut, 0.4);
        x.lineWidth = 1.3;
        for (let k = x0 + 6; k < x1 + 6; k += 13) {
          x.beginPath();
          x.moveTo(k, y);
          x.lineTo(k - 3, y + 13);
          x.stroke();
        }
      }
      /** Stari most: the stone hump over the river. */
      function decoBridge(x, d) {
        const { x0, x1, fn, yb } = d;
        const stone = mix(C.ivory, C.pink, 0.24);
        const s0 = x0 + 4;
        const s1 = x1 - 4;
        const archTop = d.top + 42;
        const base = WATER_Y + 24;
        const intr = (px) => {
          const u = clamp((px - s0) / (s1 - s0), 0, 1);
          return base - (base - archTop) * Math.sin(Math.PI * u) ** 0.7;
        };
        const body = new Path2D();
        body.moveTo(x0 - 16, base);
        body.lineTo(x0 - 16, yb);
        for (let px = x0; px <= x1; px += 6) body.lineTo(px, fn(px));
        body.lineTo(x1 + 16, yb);
        body.lineTo(x1 + 16, base);
        body.lineTo(s1, base);
        for (let px = s1; px >= s0; px -= 6) body.lineTo(px, intr(px));
        body.lineTo(s0, base);
        body.closePath();
        x.fillStyle = stone;
        x.fill(body);
        x.save();
        x.clip(body);
        x.strokeStyle = rgba(C.walnut, 0.15);
        x.lineWidth = 1.4;
        for (let k = d.top; k < base; k += 15) {
          x.beginPath();
          x.moveTo(x0 - 20, k);
          x.lineTo(x1 + 20, k);
          x.stroke();
        }
        // the ring of arch stones
        x.strokeStyle = rgba(C.walnut, 0.3);
        x.lineWidth = 2;
        x.beginPath();
        for (let px = s0; px <= s1; px += 4) {
          const yy = intr(px) - 16;
          if (px === s0) x.moveTo(px, yy);
          else x.lineTo(px, yy);
        }
        x.stroke();
        for (let px = s0 + 12; px < s1; px += 22) {
          x.beginPath();
          x.moveTo(px, intr(px));
          x.lineTo(px, intr(px) - 16);
          x.stroke();
        }
        dots(x, mix(C.pink, C.walnut, 0.3), 7, 1.3, x0 - 20, archTop - 20, x1 - x0 + 40, 300);
        x.restore();
        x.strokeStyle = rgba(C.walnut, 0.55);
        x.lineWidth = 2.5;
        x.stroke(body);
        // a low parapet along the top, behind Ježko
        x.fillStyle = mix(C.ivory, C.pink, 0.1);
        x.beginPath();
        x.moveTo(x0 - 16, yb - 12);
        for (let px = x0; px <= x1; px += 6) x.lineTo(px, fn(px) - 12);
        x.lineTo(x1 + 16, yb - 12);
        x.lineTo(x1 + 16, yb);
        for (let px = x1; px >= x0; px -= 6) x.lineTo(px, fn(px));
        x.lineTo(x0 - 16, yb);
        x.closePath();
        x.fill();
        x.strokeStyle = rgba(C.walnut, 0.45);
        x.lineWidth = 2;
        x.stroke();
      }
      /** The finish: a wooden gate with a little shingle roof and bunting. */
      function decoGate(x, f, theme) {
        const px = f.x;
        const py = f.y;
        const leafL = new Path2D();
        leafL.moveTo(px - 62, py - 104);
        leafL.lineTo(px - 104, py - 96);
        leafL.lineTo(px - 104, py - 4);
        leafL.lineTo(px - 62, py);
        leafL.closePath();
        outlined(x, leafL, WOOD_LIGHT);
        const leafR = new Path2D();
        leafR.moveTo(px + 62, py - 104);
        leafR.lineTo(px + 104, py - 96);
        leafR.lineTo(px + 104, py - 4);
        leafR.lineTo(px + 62, py);
        leafR.closePath();
        outlined(x, leafR, WOOD_LIGHT);
        x.strokeStyle = rgba(C.walnut, 0.45);
        x.lineWidth = 1.5;
        for (const s of [-1, 1]) {
          for (let k = 1; k < 4; k++) {
            x.beginPath();
            x.moveTo(px + s * (62 + k * 10.5), py - 104 + k * 2);
            x.lineTo(px + s * (62 + k * 10.5), py - k);
            x.stroke();
          }
        }
        const posts = new Path2D();
        posts.rect(px - 64, py - 126, 14, 126);
        posts.rect(px + 50, py - 126, 14, 126);
        outlined(x, posts, WOOD);
        const beam = new Path2D();
        beam.rect(px - 74, py - 134, 148, 12);
        outlined(x, beam, WOOD);
        const roofCol = theme === 3 ? mix(C.walnut, C.tomato, 0.2) : theme === 1 ? mix(C.walnut, C.ivory, 0.42) : C.tomato;
        const roof = new Path2D();
        roof.moveTo(px - 92, py - 130);
        roof.lineTo(px - 58, py - 166);
        roof.lineTo(px + 58, py - 166);
        roof.lineTo(px + 92, py - 130);
        roof.closePath();
        outlined(x, roof, roofCol, 2.2);
        x.save();
        x.clip(roof);
        x.strokeStyle = rgba(C.walnut, 0.4);
        x.lineWidth = 1.3;
        for (let k = py - 160; k < py - 130; k += 8) {
          x.beginPath();
          x.moveTo(px - 100, k);
          x.lineTo(px + 100, k);
          x.stroke();
        }
        x.restore();
        if (theme === 3) {
          x.fillStyle = PAPER;
          x.beginPath();
          x.moveTo(px - 60, py - 166);
          x.lineTo(px + 60, py - 166);
          x.lineTo(px + 74, py - 152);
          x.lineTo(px - 74, py - 152);
          x.closePath();
          x.fill();
        }
        // bunting
        x.strokeStyle = INK;
        x.lineWidth = 1.5;
        x.beginPath();
        x.moveTo(px - 50, py - 118);
        x.quadraticCurveTo(px, py - 96, px + 50, py - 118);
        x.stroke();
        const cols = [C.mustard, C.tomato, C.turquoise, PAPER];
        for (let k = 0; k < 7; k++) {
          const t = (k + 0.5) / 7;
          const bx = px - 50 + t * 100;
          const by = py - 118 + 22 * 4 * t * (1 - t) * 0.5 + 1;
          const flag = new Path2D();
          flag.moveTo(bx - 6, by);
          flag.lineTo(bx + 6, by);
          flag.lineTo(bx, by + 13);
          flag.closePath();
          outlined(x, flag, cols[k % 4], 1.4);
        }
      }

      const BACK_DECO = new Set(['sign', 'fence', 'shed', 'stall', 'cart', 'tower', 'rocks', 'mound', 'fall', 'mill', 'cabin', 'tree', 'pine', 'bigpine', 'cypress', 'haystack', 'cottage', 'mosque']);
      const decoSpan = (d) => (d.x0 !== undefined ? [d.x0 - 30, d.x1 + 30] : d.type === 'cabin' ? [d.x - 40, d.x + 280] : d.type === 'fall' ? [d.x - 20, d.x + d.w * T + 20] : [d.x - 130, d.x + 170]);

      function paintDeco(x, d, th, Lv) {
        const s = d.s || 1;
        const px = d.x + T / 2;
        switch (d.type) {
          case 'sign':
            return decoSign(x, d);
          case 'fence':
            return decoFence(x, d);
          case 'shed':
            return decoShed(x, d);
          case 'stall':
            return decoStall(x, d);
          case 'cart':
            return decoCart(x, d);
          case 'tower':
            return decoTower(x, d);
          case 'rocks':
            return decoRocks(x, d);
          case 'mound':
            return decoMound(x, d);
          case 'fall':
            return decoFall(x, d, th);
          case 'mill':
            return decoMill(x, d);
          case 'cabin':
            return decoCabin(x, d);
          case 'house':
            return decoHouse(x, d);
          case 'bridge':
            return decoBridge(x, d);
          case 'tree':
            return (d.kind === 'poplar' ? poplar : lollipop)(x, px, d.y + 4, 1.35 * s, th.leaf, th.leafDark, th.trunk);
          case 'pine':
            return pine(x, px, d.y + 4, 1.45 * s, th.leaf, th.leafDark, Lv.index === 3 ? PAPER : null);
          case 'bigpine':
            return pine(x, px, d.y + 4, 2.3 * s, th.leaf, th.leafDark, null);
          case 'cypress':
            return cypress(x, px, d.y + 4, 1.5 * s, mix(C.avocado, C.walnut, 0.4), mix(C.avocado, C.walnut, 0.7));
          case 'haystack':
            return haystack(x, px, d.y + 3, 1.1 * s);
          case 'cottage':
            return cottage(x, px, d.y + 3, 1.3, d.roof ? mix(C.walnut, C.cobalt, 0.2) : C.tomato);
          case 'mosque':
            return mosque(x, px, d.y + 3, 1.15, mix(C.walnut, C.cobalt, 0.25));
          default:
            return undefined;
        }
      }

      // ---------------------------------------------------- ground --

      function tileAt(Lv, c, r) {
        if (c < 0 || c >= Lv.cols) return EARTH;
        if (r < 0 || r >= ROWS) return EMPTY;
        return Lv.tiles[r * Lv.cols + c];
      }
      const earthy = (k) => k === EARTH || k === ICE || k === 2;
      const isRampCol = (Lv, c) => c >= 0 && c < Lv.cols && Lv.rampCol[c] === 1;
      function isSurface(Lv, c, r) {
        if (c < 0 || c >= Lv.cols || isRampCol(Lv, c)) return false;
        return earthy(tileAt(Lv, c, r)) && !SOLID[tileAt(Lv, c, r - 1)];
      }
      /** The y where a column's ground starts (ramps included), or null. */
      function surfaceY(Lv, c) {
        if (isRampCol(Lv, c)) {
          for (const rp of Lv.ramps) if (rp.fill && c * T + T / 2 >= rp.x0 && c * T + T / 2 <= rp.x1) return rp.fn(c * T + T / 2);
        }
        for (let r = 0; r < ROWS; r++) if (earthy(tileAt(Lv, c, r))) return r * T;
        return null;
      }

      function paintEarth(x, Lv, th, cA, cB, x0, x1) {
        x.fillStyle = th.soil;
        for (let c = cA; c <= cB; c++) {
          if (c < 0 || c >= Lv.cols) continue;
          let r = 0;
          while (r < ROWS) {
            if (!earthy(tileAt(Lv, c, r))) {
              r++;
              continue;
            }
            let r1 = r;
            while (r1 < ROWS && earthy(tileAt(Lv, c, r1))) r1++;
            x.fillRect(c * T, r * T, T, (r1 - r) * T);
            r = r1;
          }
        }
        for (const rp of Lv.ramps) {
          if (!rp.fill || rp.x1 < x0 - 20 || rp.x0 > x1 + 20) continue;
          x.beginPath();
          x.moveTo(rp.x0, WORLD_H);
          for (let px = rp.x0; px <= rp.x1; px += 6) x.lineTo(px, rp.fn(px));
          x.lineTo(rp.x1, rp.fn(rp.x1));
          x.lineTo(rp.x1, WORLD_H);
          x.closePath();
          x.fill();
        }
        x.globalCompositeOperation = 'source-atop';
        for (let c = cA; c <= cB; c++) {
          if (c < 0 || c >= Lv.cols) continue;
          const sy = surfaceY(Lv, c);
          if (sy === null) continue;
          dots(x, th.soilDot, 7, 1.0, c * T, sy + 24, T, 44);
          dots(x, th.soilDot, 7, 1.75, c * T, sy + 68, T, WORLD_H);
          x.fillStyle = rgba(C.walnut, 0.22);
          x.fillRect(c * T, sy + 6, T, 9);
        }
        if (th.masonry) {
          x.strokeStyle = rgba(C.walnut, 0.2);
          x.lineWidth = 1.5;
          for (let yy = 0; yy < WORLD_H; yy += 20) {
            x.beginPath();
            x.moveTo(x0 - 10, yy);
            x.lineTo(x1 + 10, yy);
            const off = ((yy / 20) % 2) * 18;
            for (let px = Math.floor((x0 - 40) / 36) * 36 + off; px < x1 + 40; px += 36) {
              x.moveTo(px, yy);
              x.lineTo(px, yy + 20);
            }
            x.stroke();
          }
        } else {
          x.strokeStyle = rgba(C.walnut, 0.22);
          x.lineWidth = 4;
          for (const ys of [Y(-1.35), Y(-2.6)]) {
            x.beginPath();
            for (let px = x0 - 10; px <= x1 + 10; px += 8) {
              const yy = ys + 5 * Math.sin(px / 70) + 3 * Math.sin(px / 23);
              if (px === x0 - 10) x.moveTo(px, yy);
              else x.lineTo(px, yy);
            }
            x.stroke();
          }
          if (th.pebble) {
            for (let c = cA; c <= cB; c++) {
              const sy = surfaceY(Lv, c);
              if (sy === null) continue;
              for (let r = Math.floor(sy / T) + 1; r < ROWS; r++) {
                const hsh = hash2(c * 7 + r, r * 3 + c);
                if (hsh > 0.26) continue;
                const px = c * T + 6 + hash2(c, r * 5) * (T - 12);
                const py = r * T + 6 + hash2(r, c * 5) * (T - 12);
                if (py < sy + 26) continue;
                x.fillStyle = th.pebble;
                x.beginPath();
                x.ellipse(px, py, 3.5 + hsh * 10, 2.5 + hsh * 6, hsh * 3, 0, TAU);
                x.fill();
              }
            }
          }
        }
        x.fillStyle = th.soilSide;
        for (let c = cA; c <= cB; c++) {
          if (c < 0 || c >= Lv.cols) continue;
          for (let r = 0; r < ROWS; r++) {
            if (!earthy(tileAt(Lv, c, r))) continue;
            if (!SOLID[tileAt(Lv, c - 1, r)] && !isRampCol(Lv, c - 1)) x.fillRect(c * T, r * T, 7, T);
            if (!SOLID[tileAt(Lv, c + 1, r)] && !isRampCol(Lv, c + 1)) x.fillRect(c * T + T - 7, r * T, 7, T);
          }
        }
        x.globalCompositeOperation = 'source-over';
      }

      /** The top of the ground: grass, cobbles, moss or snow, along any surface. */
      function paintCap(x, th, xa, xb, yfn, openL, openR) {
        const style = th.cap;
        const ax = openL ? xa - 5 : xa;
        const bx = openR ? xb + 5 : xb;
        const top = style === 'snow' ? -7 : style === 'cobble' ? -3 : -4;
        const bot = style === 'snow' ? 8 : style === 'cobble' ? 10 : style === 'moss' ? 6 : 8;
        const band = new Path2D();
        band.moveTo(ax, yfn(ax) + top);
        for (let px = ax; px < bx; px += 6) band.lineTo(px, yfn(px) + top);
        band.lineTo(bx, yfn(bx) + top);
        band.lineTo(bx, yfn(bx) + bot);
        for (let px = bx; px > ax; px -= 6) band.lineTo(px, yfn(px) + bot);
        band.lineTo(ax, yfn(ax) + bot);
        band.closePath();
        const mid = (top + bot) / 2;
        const rr = (bot - top) / 2;
        if (openL) {
          band.moveTo(ax + rr, yfn(ax) + mid);
          band.arc(ax, yfn(ax) + mid, rr, 0, TAU);
        }
        if (openR) {
          band.moveTo(bx + rr, yfn(bx) + mid);
          band.arc(bx, yfn(bx) + mid, rr, 0, TAU);
        }
        x.fillStyle = th.capC;
        x.fill(band);
        const start = Math.ceil(ax / 6) * 6;
        if (style === 'grass') {
          x.fillStyle = th.capC;
          for (let px = Math.ceil(ax / 11) * 11 + 3; px < bx - 3; px += 11) {
            x.beginPath();
            x.arc(px, yfn(px) + bot - 1, 5.5, 0, TAU);
            x.fill();
          }
          for (let px = start; px < bx - 2; px += 6) {
            const hsh = hash2(px, 17);
            const hgt = 3 + hsh * 6;
            const y = yfn(px) + top + 1;
            x.fillStyle = hsh < 0.5 ? th.capHi : th.capC;
            x.beginPath();
            x.moveTo(px - 2.5, y + 1);
            x.lineTo(px + 0.5 + hsh * 2, y - hgt);
            x.lineTo(px + 3, y + 1);
            x.fill();
          }
          x.fillStyle = th.capHi;
          for (let px = start; px < bx - 4; px += 6) x.fillRect(px, yfn(px) + top + 1, 6, 2.5);
          for (let px = Math.ceil(ax / 23) * 23; px < bx - 6; px += 23) {
            const hsh = hash2(px, 41);
            if (hsh > 0.34) continue;
            const fy = yfn(px) + top - 3;
            x.fillStyle = hsh < 0.17 ? PAPER : C.pink;
            for (let k = 0; k < 4; k++) {
              x.beginPath();
              x.arc(px + Math.cos((k * Math.PI) / 2) * 2.6, fy + Math.sin((k * Math.PI) / 2) * 2.6, 2.3, 0, TAU);
              x.fill();
            }
            x.fillStyle = C.mustard;
            x.beginPath();
            x.arc(px, fy, 1.6, 0, TAU);
            x.fill();
          }
        } else if (style === 'cobble') {
          for (let px = Math.floor(ax / 14) * 14; px < bx; px += 14) {
            const y = yfn(px);
            x.fillStyle = th.capHi;
            x.beginPath();
            x.roundRect(Math.max(ax, px + 1), y + top + 1, Math.min(12, bx - px - 1), 6.5, 3);
            x.fill();
            x.fillStyle = mix(C.ivory, C.walnut, 0.12);
            x.beginPath();
            x.roundRect(Math.max(ax, px + 8), y + top + 8.5, Math.min(11, bx - px - 8), 4.5, 2);
            x.fill();
          }
        } else if (style === 'moss') {
          x.fillStyle = th.capC;
          for (let px = Math.ceil(ax / 7) * 7 + 2; px < bx - 3; px += 7) {
            const len = 3 + hash2(px, 5) ** 2 * 18;
            x.beginPath();
            x.roundRect(px - 2.5, yfn(px) + bot - 4, 5, len, 2.5);
            x.fill();
          }
          x.fillStyle = th.capHi;
          for (let px = start; px < bx - 3; px += 6) {
            const hsh = hash2(px, 9);
            x.beginPath();
            x.arc(px + 3, yfn(px) + top + 2 + hsh * 4, 1.4 + hsh, 0, TAU);
            x.fill();
          }
        } else if (style === 'snow') {
          x.fillStyle = th.capC;
          for (let px = Math.ceil(ax / 9) * 9 + 2; px < bx - 2; px += 9) {
            x.beginPath();
            x.arc(px, yfn(px) + bot - 1, 3.5 + hash2(px, 3) * 3.5, 0, TAU);
            x.fill();
          }
          x.fillStyle = th.capHi;
          for (let px = start; px < bx - 4; px += 6) x.fillRect(px, yfn(px) + bot - 5, 6, 2);
        }
      }

      function paintIce(x, th, xa, xb, y, openL, openR) {
        const ax = openL ? xa - 3 : xa;
        const bx = openR ? xb + 3 : xb;
        const slab = new Path2D();
        slab.roundRect(ax, y - 3, bx - ax, 15, [openL ? 5 : 0, openR ? 5 : 0, 4, 4]);
        x.fillStyle = th.ice;
        x.fill(slab);
        for (let px = Math.ceil(ax / 17) * 17; px < bx - 6; px += 17) {
          x.fillStyle = th.ice;
          x.beginPath();
          x.moveTo(px, y + 10);
          x.lineTo(px + 3, y + 14 + hash2(px, 2) * 10);
          x.lineTo(px + 6, y + 10);
          x.fill();
        }
        x.save();
        x.clip(slab);
        x.strokeStyle = rgba(PAPER, 0.85);
        x.lineWidth = 2;
        for (let px = Math.floor(ax / 30) * 30; px < bx + 10; px += 30) {
          x.beginPath();
          x.moveTo(px, y + 10);
          x.lineTo(px + 10, y - 2);
          x.stroke();
        }
        x.restore();
        x.fillStyle = PAPER;
        x.fillRect(ax + 2, y - 3, bx - ax - 4, 2.5);
        x.strokeStyle = rgba(C.cobalt, 0.5);
        x.lineWidth = 1.5;
        x.stroke(slab);
      }

      function paintCaps(x, Lv, th, cA, cB, x0, x1) {
        for (let r = 0; r < ROWS; r++) {
          let c = cA - 1;
          while (c <= cB + 1) {
            if (!isSurface(Lv, c, r)) {
              c++;
              continue;
            }
            const ice = tileAt(Lv, c, r) === ICE;
            let c1 = c;
            while (c1 <= cB + 1 && isSurface(Lv, c1, r) && (tileAt(Lv, c1, r) === ICE) === ice) c1++;
            const openL = !SOLID[tileAt(Lv, c - 1, r)] && !isRampCol(Lv, c - 1);
            const openR = !SOLID[tileAt(Lv, c1, r)] && !isRampCol(Lv, c1);
            const y = r * T;
            if (ice) paintIce(x, th, c * T, c1 * T, y, openL, openR);
            else paintCap(x, th, c * T, c1 * T, () => y, openL, openR);
            c = c1;
          }
        }
        for (const rp of Lv.ramps) {
          if (!rp.fill || rp.x1 < x0 - 20 || rp.x0 > x1 + 20) continue;
          paintCap(x, th, rp.x0, rp.x1, rp.fn, false, false);
        }
      }

      function paintPlanks(x, Lv, th, cA, cB) {
        for (let r = 0; r < ROWS; r++) {
          let c = cA - 1;
          while (c <= cB + 1) {
            if (tileAt(Lv, c, r) !== PLANK) {
              c++;
              continue;
            }
            let c1 = c;
            while (tileAt(Lv, c1, r) === PLANK) c1++;
            const xa = c * T - 3;
            const xb = c1 * T + 3;
            const y = r * T;
            const board = new Path2D();
            board.roundRect(xa, y - 1, xb - xa, 13, 5);
            outlined(x, board, th.plank, 2);
            x.strokeStyle = rgba(C.walnut, 0.35);
            x.lineWidth = 1.4;
            x.beginPath();
            x.moveTo(xa + 8, y + 4);
            x.lineTo(xb - 20, y + 4);
            x.moveTo(xa + 20, y + 8);
            x.lineTo(xb - 8, y + 8);
            x.stroke();
            x.fillStyle = INK;
            for (const nx of [xa + 6, xb - 6]) {
              x.beginPath();
              x.arc(nx, y + 5.5, 1.6, 0, TAU);
              x.fill();
            }
            if (th.cap === 'snow' || th.cap === 'moss') {
              x.fillStyle = th.capC;
              x.beginPath();
              x.roundRect(xa + 1, y - 5, xb - xa - 2, 7, 3.5);
              x.fill();
              for (let px = xa + 6; px < xb - 4; px += 9) {
                x.beginPath();
                x.arc(px, y + 1, 2.5 + hash2(px, 1) * 2, 0, TAU);
                x.fill();
              }
            }
            c = c1;
          }
        }
      }

      function paintThorn(x, t, th, theme) {
        const px = t.x + t.w / 2;
        const py = t.y;
        x.fillStyle = INK;
        for (let k = 0; k < 13; k++) {
          const a = Math.PI + (k / 12) * Math.PI;
          const cx = px + Math.cos(a) * 19;
          const cy = py - 11 + Math.sin(a) * 15;
          x.beginPath();
          x.moveTo(cx + Math.cos(a + 1.4) * 3.5, cy + Math.sin(a + 1.4) * 3.5);
          x.lineTo(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9);
          x.lineTo(cx + Math.cos(a - 1.4) * 3.5, cy + Math.sin(a - 1.4) * 3.5);
          x.fill();
        }
        const bush = new Path2D();
        for (const [ox, oy, r] of [[-11, -9, 11], [1, -16, 14], [12, -8, 10]]) {
          bush.moveTo(px + ox + r, py + oy);
          bush.arc(px + ox, py + oy, r, 0, TAU);
        }
        bush.rect(px - 20, py - 8, 40, 9);
        x.strokeStyle = INK;
        x.lineWidth = 4;
        x.stroke(bush);
        const col = mix(C.avocado, C.walnut, 0.38);
        x.fillStyle = col;
        x.fill(bush);
        x.save();
        x.clip(bush);
        dots(x, mix(C.avocado, C.walnut, 0.7), 5, 1.1, px - 22, py - 14, 44, 20);
        if (theme === 3) {
          x.fillStyle = PAPER;
          x.beginPath();
          x.ellipse(px, py - 30, 22, 8, 0, 0, TAU);
          x.fill();
        }
        x.restore();
        for (const [bx, by] of [[-8, -14], [6, -22], [12, -9], [-2, -6]]) {
          x.fillStyle = C.tomato;
          x.beginPath();
          x.arc(px + bx, py + by, 3, 0, TAU);
          x.fill();
          x.strokeStyle = INK;
          x.lineWidth = 1.2;
          x.stroke();
        }
      }
      function paintPuddle(x, p, th) {
        const cx = p.x + p.w / 2;
        const e = ellipsePath(cx, p.y + 1, p.w / 2 - 2, 6.5);
        x.fillStyle = th.puddle;
        x.fill(e);
        x.strokeStyle = rgba(C.walnut, 0.55);
        x.lineWidth = 1.6;
        x.stroke(e);
        x.strokeStyle = PAPER;
        x.lineWidth = 2;
        x.beginPath();
        x.moveTo(cx - p.w * 0.28, p.y - 1);
        x.lineTo(cx - p.w * 0.1, p.y - 1);
        x.moveTo(cx + p.w * 0.06, p.y + 3);
        x.lineTo(cx + p.w * 0.18, p.y + 3);
        x.stroke();
      }
      function paintWater(x, Lv, th, cA, cB) {
        let c = cA - 1;
        while (c <= cB + 1) {
          if (c < 0 || c >= Lv.cols || tileAt(Lv, c, ROWS - 1) !== EMPTY) {
            c++;
            continue;
          }
          let c1 = c;
          while (c1 < Lv.cols && tileAt(Lv, c1, ROWS - 1) === EMPTY) c1++;
          const xa = c * T - 16;
          const xb = c1 * T + 16;
          x.fillStyle = th.water;
          x.fillRect(xa, WATER_Y, xb - xa, WORLD_H - WATER_Y);
          x.fillStyle = th.waterDeep;
          x.fillRect(xa, WATER_Y + 34, xb - xa, WORLD_H);
          dots(x, th.waterDeep, 6, 1.2, xa, WATER_Y + 14, xb - xa, 20);
          x.fillStyle = PAPER;
          for (let px = Math.floor(xa / 16) * 16; px < xb; px += 16) {
            x.beginPath();
            x.ellipse(px + 8, WATER_Y, 8, 3, 0, 0, TAU);
            x.fill();
          }
          c = c1;
        }
      }

      let scratch = null;
      function paintChunk(Lv, th, i) {
        const x0 = i * CW;
        const x1 = x0 + CW;
        const c = makeCanvas(CW, WORLD_H);
        const x = c.getContext('2d');
        x.lineJoin = 'round';
        x.lineCap = 'round';
        x.translate(-x0, 0);
        const cA = Math.floor(x0 / T) - 1;
        const cB = Math.floor(x1 / T) + 1;
        const near = ([a, b]) => b > x0 - 40 && a < x1 + 40;
        for (const d of Lv.deco) if (BACK_DECO.has(d.type) && near(decoSpan(d))) paintDeco(x, d, th, Lv);
        if (Lv.finish && near([Lv.finish.x - 120, Lv.finish.x + 120])) decoGate(x, Lv.finish, Lv.index);
        if (Lv.def.water) paintWater(x, Lv, th, cA, cB);
        if (!scratch) scratch = makeCanvas(CW, WORLD_H);
        const sx = scratch.getContext('2d');
        sx.setTransform(1, 0, 0, 1, 0, 0);
        sx.clearRect(0, 0, CW, WORLD_H);
        sx.translate(-x0, 0);
        paintEarth(sx, Lv, th, cA, cB, x0, x1);
        x.drawImage(scratch, x0, 0);
        paintCaps(x, Lv, th, cA, cB, x0, x1);
        paintPlanks(x, Lv, th, cA, cB);
        for (const d of Lv.deco) if (!BACK_DECO.has(d.type) && near(decoSpan(d))) paintDeco(x, d, th, Lv);
        for (const t of Lv.thorns) if (near([t.x, t.x + t.w])) paintThorn(x, t, th, Lv.index);
        for (const p of Lv.puddles) if (near([p.x, p.x + p.w])) paintPuddle(x, p, th);
        x.setTransform(1, 0, 0, 1, 0, 0);
        addGrain(x, 0, 0, CW, WORLD_H, 0.7);
        // where this slice has anything, so empty sky is not copied every frame
        let topY = WORLD_H;
        for (let col = cA; col <= cB; col++) {
          const sy = surfaceY(Lv, col);
          if (sy !== null) topY = Math.min(topY, sy - 20);
          for (let r = 0; r < ROWS; r++) if (tileAt(Lv, col, r) === PLANK || tileAt(Lv, col, r) === BLOCK) topY = Math.min(topY, r * T - 30);
        }
        for (const d of Lv.deco) if (near(decoSpan(d))) topY = Math.min(topY, d.type === 'fall' ? 0 : (d.y !== undefined ? d.y : d.top) - 240);
        if (Lv.finish && near([Lv.finish.x - 120, Lv.finish.x + 120])) topY = Math.min(topY, Lv.finish.y - 190);
        for (const t of Lv.thorns) if (near([t.x, t.x + t.w])) topY = Math.min(topY, t.y - 50);
        return { c, top: clamp(Math.floor(topY), 0, WORLD_H) };
      }

      function paintSky(th, w, h) {
        const c = makeCanvas(w, h);
        const x = c.getContext('2d');
        x.fillStyle = th.sky;
        x.fillRect(0, 0, w, h);
        const sx = w * th.sunX;
        const sun = ellipsePath(sx, th.sunY, th.sunR, th.sunR);
        x.fillStyle = th.sun;
        x.fill(sun);
        x.save();
        x.clip(sun);
        dots(x, mix(th.sun, C.tomato, 0.35), 6, 1.25, sx - th.sunR, th.sunY + th.sunR * 0.2, th.sunR * 2, th.sunR);
        x.restore();
        addGrain(x, 0, 0, w, h, 1);
        return c;
      }

      /** Everything painted once for a level: sky, three strips, ground slices. */
      function buildVisuals(Lv) {
        const th = THEMES[Lv.index];
        const gy = H - 160;
        const vis = { th, chunks: [], layers: [], sky: paintSky(th, W, H), clouds: [] };
        for (const [key, f, top] of [['far', 0.12, gy - 340], ['mid', 0.3, gy - 330], ['near', 0.55, gy - 240]]) {
          const c = makeCanvas(LW, H + 40 - top);
          const x = c.getContext('2d');
          x.lineJoin = 'round';
          x.translate(0, -top);
          th[key](x, gy);
          x.setTransform(1, 0, 0, 1, 0, 0);
          addGrain(x, 0, 0, c.width, c.height, 0.9);
          vis.layers.push({ c, f, top });
        }
        if (th.cloud) {
          for (let i = 0; i < 4; i++) {
            vis.clouds.push({ s: cloudSprite(100 + i * 17 + Lv.index * 5, th.cloud, th.cloudShade), x: i * 430 + 60, y: 78 + ((i * 53) % 110), v: 5 + (i % 3) * 3 });
          }
        }
        const n = Math.ceil(Lv.w / CW);
        for (let i = 0; i < n; i++) vis.chunks.push(paintChunk(Lv, th, i));
        return vis;
      }
      function freeVisuals(vis) {
        if (!vis) return;
        freeCanvas(vis.sky);
        for (const l of vis.layers) freeCanvas(l.c);
        for (const ch of vis.chunks) freeCanvas(ch.c);
        for (const cl of vis.clouds) freeCanvas(cl.s.img);
        vis.chunks = [];
        vis.layers = [];
      }

      // ----------------------------------------------------- sound --

      let outNode = null;
      let echoNode = null;
      /** Our own sounds end in one gain node, so leaving silences them at once. */
      function audio() {
        const ac = sound.context ? sound.context() : null;
        if (!ac) return null;
        if (!outNode) {
          outNode = ac.createGain();
          outNode.connect(sound.output());
          echoNode = ac.createGain();
          echoNode.connect(sound.echo());
        }
        return ac;
      }
      /** One note. path: [[seconds, Hz], ...] bends the pitch along the way. */
      function voice({ freq, type = 'sine', dur = 0.2, vol = 0.1, attack = 0.005, when = 0, glide = 0, path = null, vib = 0, vibRate = 0, echo = 0 }) {
        if (sound.muted()) return;
        const ac = audio();
        if (!ac) return;
        const t = ac.currentTime + when;
        const o = ac.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(freq, t);
        if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur * 0.9);
        if (path) for (const [dt, f] of path) o.frequency.exponentialRampToValueAtTime(f, t + dt);
        let lg = null;
        if (vib) {
          const lfo = ac.createOscillator();
          lfo.frequency.value = vibRate;
          lg = ac.createGain();
          lg.gain.setValueAtTime(vib, t);
          lg.gain.exponentialRampToValueAtTime(Math.max(0.5, vib * 0.05), t + dur);
          lfo.connect(lg);
          lg.connect(o.frequency);
          lfo.start(t);
          lfo.stop(t + dur + 0.05);
        }
        const gn = ac.createGain();
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.exponentialRampToValueAtTime(vol, t + attack);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(gn);
        gn.connect(outNode);
        if (echo) {
          const e = ac.createGain();
          e.gain.value = echo;
          gn.connect(e);
          e.connect(echoNode);
        }
        o.onended = () => {
          gn.disconnect();
          if (lg) lg.disconnect();
        };
        o.start(t);
        o.stop(t + dur + 0.05);
      }
      function chimeV(freq, when = 0, vol = 0.12, dur = 0.6) {
        voice({ freq, dur, vol, when, echo: 0.3 });
        voice({ freq: freq * 2.01, dur: dur * 0.45, vol: vol * 0.28, when });
        voice({ freq: freq * 3.98, dur: dur * 0.2, vol: vol * 0.07, when });
      }
      const sfx = {
        jump() {
          voice({ freq: 290, glide: 640, dur: 0.12, vol: 0.11, echo: 0.08 });
          voice({ freq: 580, glide: 1280, dur: 0.07, vol: 0.025, type: 'triangle' });
        },
        double() {
          voice({ freq: 430, glide: 920, dur: 0.11, vol: 0.1 });
          voice({ freq: 650, glide: 1320, dur: 0.1, vol: 0.05, when: 0.05 });
        },
        apple(n) {
          const f = kit.penta(Math.min(n, 12), 72);
          voice({ freq: f, dur: 0.32, vol: 0.12, echo: 0.25 });
          voice({ freq: f * 2.01, dur: 0.14, vol: 0.03 });
        },
        fig() {
          [5, 7, 9, 10, 12].forEach((s, i) => chimeV(kit.penta(s, 67), i * 0.07, 0.1, 0.7));
        },
        boing() {
          voice({ freq: 140, type: 'triangle', dur: 0.6, vol: 0.2, path: [[0.06, 390], [0.55, 220]], vib: 70, vibRate: 19 });
          voice({ freq: 280, type: 'sine', dur: 0.3, vol: 0.05, path: [[0.06, 780], [0.28, 440]] });
        },
        spring() {
          voice({ freq: 200, type: 'triangle', dur: 0.42, vol: 0.13, path: [[0.05, 520], [0.4, 760]], vib: 40, vibRate: 26 });
        },
        land(v) {
          sound.noise({ dur: 0.07, vol: 0.05 * clamp(v / 700, 0.3, 1), type: 'lowpass', freq: 380, q: 0.7 });
        },
        step(kind) {
          if (kind === 'snow') sound.noise({ dur: 0.06, vol: 0.028, type: 'lowpass', freq: 1100, q: 0.7 });
          else if (kind === 'stone') sound.noise({ dur: 0.025, vol: 0.026, type: 'bandpass', freq: 3200, q: 2 });
          else if (kind === 'ice') sound.noise({ dur: 0.03, vol: 0.02, type: 'bandpass', freq: 4200, q: 3 });
          else sound.noise({ dur: 0.035, vol: 0.02, type: 'bandpass', freq: kind === 'moss' ? 1300 : 2200, q: 0.8 });
        },
        checkpoint() {
          [0, 2, 4, 7].forEach((s, i) => chimeV(kit.penta(s, 67), i * 0.08, 0.11, 0.6));
        },
        splash() {
          sound.noise({ dur: 0.45, vol: 0.12, type: 'bandpass', freq: 2600, sweep: 380, q: 0.8 });
          voice({ freq: 320, glide: 120, dur: 0.18, vol: 0.06 });
        },
        crack() {
          sound.noise({ dur: 0.12, vol: 0.05, type: 'bandpass', freq: 900, q: 3 });
        },
        poof() {
          sound.noise({ dur: 0.18, vol: 0.04, type: 'lowpass', freq: 700, q: 0.6 });
        },
        jingle() {
          const mel = [[2, 0], [3, 0.12], [4, 0.24], [5, 0.36], [4, 0.54], [5, 0.66], [7, 0.82]];
          mel.forEach(([s, t], i) => chimeV(kit.penta(s, 72), t, 0.12, i === mel.length - 1 ? 1.2 : 0.4));
          chimeV(kit.penta(5, 72), 0.82, 0.07, 1.2);
          chimeV(kit.penta(4, 72), 0.82, 0.06, 1.2);
          voice({ freq: kit.penta(0, 48), type: 'triangle', dur: 0.3, vol: 0.09, when: 0 });
          voice({ freq: kit.penta(3, 48), type: 'triangle', dur: 0.3, vol: 0.09, when: 0.36 });
          voice({ freq: kit.penta(0, 48), type: 'triangle', dur: 0.9, vol: 0.1, when: 0.82 });
        },
        star(i) {
          chimeV(kit.penta(5 + i * 2, 72), 0, 0.13, 0.8);
        },
      };

      // ------------------------------------------------------ game --

      let L = null; // the level being played
      let vis = null; // what was painted for it
      let platforms = [];
      let time = 0;
      let applesGot = 0;
      let figsGot = 0;
      let combo = 0;
      let comboT = 0;
      let respawn = { x: 0, y: 0 };
      let bannerT = 0;
      let banner = null;
      let hud = null;
      let hudDirty = true;
      let smokeT = 0;
      const rolling = [];
      const cam = { x: 0, y: 0, px: 0, py: 0, look: 0, floorY: Y(0) };
      const hero = {
        x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, w: HERO_W, h: HERO_H, facing: 1,
        ground: false, groundKind: 0, on: null, ramp: null, coyote: 0, buffer: 0,
        jumping: false, cut: false, doubled: false, spin: 0, state: 'play', t: 0,
        inv: 0, sx: 1, sy: 1, run: 0, idle: 0, rot: 0, from: null, to: null, dur: 1, arc: 0, prevBottom: 0,
      };
      const input = { keyL: false, keyR: false, keyJ: false, pressed: false };
      const touches = new Map();
      const holdDir = (d) => {
        for (const t of touches.values()) if (t.kind === 'move' && t.dir === d) return true;
        return false;
      };
      const holdL = () => input.keyL || holdDir(-1);
      const holdR = () => input.keyR || holdDir(1);
      const holdJ = () => {
        if (input.keyJ) return true;
        for (const t of touches.values()) if (t.kind === 'jump') return true;
        return false;
      };
      const camMaxY = () => Math.max(CAM_MIN, WORLD_H - H);

      function startLevel(i) {
        freeVisuals(vis);
        vis = null;
        L = buildLevel(LEVELS[i], i);
        vis = buildVisuals(L);
        vis.plat = new Map();
        platforms = [...L.movers, ...L.fallers];
        time = 0;
        acc = 0;
        applesGot = 0;
        figsGot = 0;
        combo = 0;
        comboT = 0;
        smokeT = 0;
        rolling.length = 0;
        pn = 0;
        L.figs.forEach((f, k) => {
          f.k = k;
        });
        for (const m of L.movers) {
          m.x = m.px = m.x0;
          m.y = m.py = m.y0;
          m.vx = 0;
          m.vy = 0;
        }
        for (const f of L.fallers) {
          f.x = f.px = f.x0;
          f.y = f.py = f.y0;
          f.vx = 0;
          f.vy = 0;
          f.fv = 0;
          f.state = 'idle';
          f.gone = false;
          f.t = 0;
          f.fade = 1;
        }
        for (const s of L.springs) s.at = 9;
        const R = rng(i + 5);
        for (const b of L.bees) {
          b.t = R() * 4;
          b.cx = b.x0;
          b.cy = b.y;
          b.dir = 1;
        }
        for (const s of L.rollers) s.t = 0.8;
        if (L.checkpoint) {
          L.checkpoint.active = false;
          L.checkpoint.raise = 0;
        }
        L.waterSpans = [];
        if (L.def.water) {
          let c = 0;
          while (c < L.cols) {
            if (tileAt(L, c, ROWS - 1) !== EMPTY) {
              c++;
              continue;
            }
            let c1 = c;
            while (c1 < L.cols && tileAt(L, c1, ROWS - 1) === EMPTY) c1++;
            L.waterSpans.push([c * T, c1 * T]);
            c = c1;
          }
        }
        respawn = { x: L.start.x, y: L.start.y };
        resetHero(respawn.x, respawn.y);
        hero.facing = 1;
        cam.look = 0;
        cam.floorY = respawn.y;
        updateCamera(true);
        bannerT = 0;
        banner = makeBanner(i);
        hudDirty = true;
        input.pressed = false;
        phase = 'play';
        ctx.setBusy(true);
        invalidate();
      }

      function resetHero(x, y) {
        const h = hero;
        h.x = h.px = x - h.w / 2;
        h.y = h.py = y - h.h;
        h.vx = 0;
        h.vy = 0;
        h.ground = false;
        h.on = null;
        h.ramp = null;
        h.coyote = 0;
        h.buffer = 0;
        h.jumping = false;
        h.cut = false;
        h.doubled = false;
        h.spin = 0;
        h.state = 'play';
        h.t = 0;
        h.inv = 0;
        h.sx = 1;
        h.sy = 1;
        h.run = 0;
        h.idle = 0;
      }

      const solidAt = (c, r) => SOLID[tileAt(L, c, r)];

      function heroMoveX(dx) {
        const h = hero;
        if (!dx) return;
        h.x += dx;
        const r0 = Math.floor((h.y + 1) / T);
        const r1 = Math.floor((h.y + h.h - 4) / T);
        if (dx > 0) {
          const c = Math.floor((h.x + h.w) / T);
          for (let r = r0; r <= r1; r++) {
            if (solidAt(c, r)) {
              h.x = c * T - h.w;
              h.vx = 0;
              return;
            }
          }
        } else {
          const c = Math.floor(h.x / T);
          for (let r = r0; r <= r1; r++) {
            if (solidAt(c, r)) {
              h.x = (c + 1) * T;
              h.vx = 0;
              return;
            }
          }
        }
      }

      function heroMoveY(dy) {
        const h = hero;
        const prevBottom = h.y + h.h;
        const wasRamp = h.ramp;
        h.y += dy;
        h.ground = false;
        h.on = null;
        h.ramp = null;
        if (dy >= 0) {
          const bottom = h.y + h.h;
          const r = Math.floor(bottom / T);
          const c0 = Math.floor((h.x + 2) / T);
          const c1 = Math.floor((h.x + h.w - 2) / T);
          const cm = Math.floor((h.x + h.w / 2) / T);
          for (let c = c0; c <= c1; c++) {
            const k = tileAt(L, c, r);
            if (SOLID[k] || (k === PLANK && prevBottom <= r * T + 0.5)) {
              h.y = r * T - h.h;
              h.vy = 0;
              if (!h.ground || c === cm) h.groundKind = k;
              h.ground = true;
            }
          }
          const cx = h.x + h.w / 2;
          for (const rp of L.ramps) {
            if (cx < rp.x0 || cx > rp.x1) continue;
            const sy = rp.fn(cx);
            const b = h.y + h.h;
            if ((b >= sy && prevBottom <= sy + 10) || (wasRamp === rp && h.vy >= 0 && b > sy - 14)) {
              h.y = sy - h.h;
              h.vy = 0;
              h.ground = true;
              h.ramp = rp;
              h.groundKind = rp.fill ? EARTH : 2;
            }
          }
          for (const p of platforms) {
            if (p.gone || h.x + h.w - 3 < p.x || h.x + 3 > p.x + p.w) continue;
            const b = h.y + h.h;
            if (b >= p.y && prevBottom <= p.y + Math.abs(p.vy) + 3) {
              h.y = p.y - h.h;
              h.vy = 0;
              h.ground = true;
              h.on = p;
              h.groundKind = PLANK;
            }
          }
        } else {
          const r = Math.floor(h.y / T);
          const c0 = Math.floor((h.x + 1) / T);
          const c1 = Math.floor((h.x + h.w - 1) / T);
          const hitL = solidAt(c0, r);
          const hitR = solidAt(c1, r);
          if (hitL || hitR) {
            const overL = (c0 + 1) * T - h.x;
            const overR = h.x + h.w - c1 * T;
            if (c0 !== c1 && hitL && !hitR && overL <= 10) h.x = (c0 + 1) * T;
            else if (c0 !== c1 && hitR && !hitL && overR <= 10) h.x = c1 * T - h.w;
            else {
              h.y = (r + 1) * T;
              h.vy = 0;
              h.cut = true;
            }
          }
        }
      }

      function jump(v, dbl) {
        const h = hero;
        h.vy = -v;
        h.jumping = true;
        h.cut = false;
        h.buffer = 0;
        h.coyote = 0;
        h.ground = false;
        h.on = null;
        h.ramp = null;
        h.idle = 0;
        const fx = h.x + h.w / 2;
        const fy = h.y + h.h;
        if (dbl) {
          h.doubled = true;
          h.spin = 1;
          sfx.double();
          for (let k = 0; k < 6; k++) emit(0, fx, fy - 4, (k - 2.5) * 40, 30 + Math.random() * 30, 0.35, 5 + Math.random() * 3, PAPER);
        } else {
          sfx.jump();
          h.sx = 0.86;
          h.sy = 1.16;
          for (let k = 0; k < 4; k++) emit(0, fx + (k - 1.5) * 6, fy - 2, (k - 1.5) * 50, -20, 0.3, 4 + Math.random() * 2, PAPER);
        }
      }

      function land(v) {
        const h = hero;
        h.jumping = false;
        h.cut = false;
        h.doubled = false;
        if (v > 280) {
          h.sx = 1.18;
          h.sy = 0.8;
          sfx.land(v);
          const fx = h.x + h.w / 2;
          const fy = h.y + h.h;
          for (let k = 0; k < 5; k++) emit(0, fx + (k - 2) * 7, fy - 2, (k - 2) * 60, -15 - Math.random() * 20, 0.32, 4 + Math.random() * 3, PAPER);
        }
      }

      const circleBox = (cx, cy, r, x0, y0, x1, y1) => {
        const nx = clamp(cx, x0, x1);
        const ny = clamp(cy, y0, y1);
        return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
      };

      function touchingHazard() {
        const h = hero;
        const x0 = h.x + 3;
        const x1 = h.x + h.w - 3;
        const y0 = h.y + 5;
        const y1 = h.y + h.h - 1;
        for (const b of L.bees) if (circleBox(b.cx, b.cy, 11, x0, y0, x1, y1)) return true;
        for (const r of rolling) if (circleBox(r.x, r.y, 14, x0, y0, x1, y1)) return true;
        for (const t of L.thorns) if (x1 > t.x + 7 && x0 < t.x + t.w - 7 && y1 > t.y - 24 && y0 < t.y) return true;
        for (const p of L.puddles) if (x1 > p.x + 10 && x0 < p.x + p.w - 10 && y1 > p.y - 3 && y0 < p.y + 2) return true;
        return false;
      }

      function step() {
        time += STEP;
        updateWorld();
        const h = hero;
        h.px = h.x;
        h.py = h.y;
        if (h.state === 'play') heroPlay();
        else if (h.state === 'hit') heroHit();
        else if (h.state === 'return') heroReturn();
        else if (h.state === 'finish') heroFinish();
        updateParticles(STEP);
        updateCamera(false);
        if (bannerT < 9) bannerT += STEP;
      }

      function heroPlay() {
        const h = hero;
        if (h.on && !h.on.gone) {
          h.x += h.on.vx;
          h.y += h.on.vy;
        }
        const dir = (holdR() ? 1 : 0) - (holdL() ? 1 : 0);
        const ice = h.ground && h.groundKind === ICE;
        let acc0;
        let dec;
        let turn;
        if (h.ground) {
          if (ice) [acc0, dec, turn] = [620, 170, 900];
          else [acc0, dec, turn] = [2100, 2700, 3600];
        } else [acc0, dec, turn] = [1500, 650, 2300];
        if (dir) {
          h.facing = dir;
          if (h.vx * dir < 0) h.vx += dir * turn * STEP;
          else if (h.vx * dir < RUN) h.vx = dir * Math.min(RUN, h.vx * dir + acc0 * STEP);
          h.idle = 0;
        } else {
          h.vx = approach(h.vx, 0, dec * STEP);
        }
        h.coyote = h.ground ? COYOTE : h.coyote - STEP;
        h.buffer -= STEP;
        if (input.pressed) {
          input.pressed = false;
          h.buffer = BUFFER;
        }
        if (h.buffer > 0) {
          if (h.coyote > 0) jump(JUMP_V, false);
          else if (L.def.double && !h.doubled) jump(DOUBLE_V, true);
        }
        const held = holdJ();
        if (!held && h.jumping && !h.cut && h.vy < 0) {
          h.vy *= 0.45;
          h.cut = true;
        }
        let grav = h.vy < 0 ? G_UP : G_DOWN;
        if (held && h.jumping && Math.abs(h.vy) < 80) grav *= 0.55;
        h.vy = Math.min(MAX_FALL, h.vy + grav * STEP);
        const wasGround = h.ground;
        const fallV = h.vy;
        h.prevBottom = h.y + h.h;
        heroMoveX(h.vx * STEP);
        heroMoveY(h.vy * STEP);
        if (h.ground && !wasGround) land(fallV);
        if (h.on && h.on.state === 'idle') {
          h.on.state = 'shake';
          h.on.t = 0.5;
          sfx.crack();
        }
        // springs
        for (const s of L.springs) {
          const top = s.kind === 'coil' ? s.y - 22 : s.y;
          if (h.vy < 0 || h.x + h.w < s.x + 5 || h.x > s.x + s.w - 5) continue;
          const b = h.y + h.h;
          const from = s.kind === 'coil' ? b >= top - 2 && b <= s.y + 1 : b >= top && h.prevBottom <= top + 3;
          if (!from) continue;
          h.y = top - h.h;
          h.vy = -SPRING_V;
          h.jumping = false;
          h.doubled = false;
          h.ground = false;
          h.on = null;
          h.ramp = null;
          h.sx = 0.78;
          h.sy = 1.28;
          s.at = 0;
          sfx.spring();
          for (let k = 0; k < 5; k++) emit(1, h.x + h.w / 2 + (k - 2) * 8, top, (k - 2) * 40, -60 - Math.random() * 60, 0.4, 4, C.mustard);
          break;
        }
        if (h.inv > 0) h.inv -= STEP;
        if (L.def.water ? h.y + h.h > WATER_Y + 6 : h.y > WORLD_H + 30) {
          hit(L.def.water ? 'water' : 'fall');
          return;
        }
        if (h.inv <= 0 && touchingHazard()) {
          hit('touch');
          return;
        }
        pickups();
        const cp = L.checkpoint;
        const hcx = h.x + h.w / 2;
        if (cp && !cp.active && hcx > cp.x - 8) {
          cp.active = true;
          respawn = { x: cp.x, y: cp.y };
          sfx.checkpoint();
          for (let k = 0; k < 10; k++) emit(1, cp.x + 10, cp.y - 80, Math.cos(k * 0.63) * 120, Math.sin(k * 0.63) * 120 - 40, 0.6, 5, k % 2 ? C.mustard : C.tomato);
        }
        if (L.finish && hcx > L.finish.x - 12) {
          startFinish();
          return;
        }
        animateHero();
      }

      function animateHero() {
        const h = hero;
        if (h.ground && Math.abs(h.vx) > 20) {
          const prev = h.run;
          h.run = (h.run + (Math.abs(h.vx) * STEP) / 66) % 1;
          if (Math.floor(prev * 2) !== Math.floor(h.run * 2) || h.run < prev) {
            const k = h.groundKind === ICE ? 'ice' : h.groundKind === PLANK ? 'stone' : vis.th.step;
            sfx.step(k);
          }
        } else if (h.ground) {
          h.run = 0;
          h.idle += STEP;
        }
        if (h.spin > 0) h.spin = Math.max(0, h.spin - STEP / 0.34);
        h.sx += (1 - h.sx) * Math.min(1, STEP * 11);
        h.sy += (1 - h.sy) * Math.min(1, STEP * 11);
      }

      function pickups() {
        const h = hero;
        const cx = h.x + h.w / 2;
        const cy = h.y + h.h / 2;
        comboT -= STEP;
        for (const a of L.apples) {
          if (a.got || Math.abs(a.x - cx) > 25 || Math.abs(a.y - cy) > 28) continue;
          a.got = true;
          applesGot++;
          combo = comboT > 0 ? combo + 1 : 0;
          comboT = 0.9;
          sfx.apple(combo);
          hudDirty = true;
          for (let k = 0; k < 6; k++) emit(1, a.x, a.y, Math.cos(k * 1.05) * 90, Math.sin(k * 1.05) * 90 - 30, 0.4, 4.5, k % 2 ? C.tomato : C.mustard);
        }
        for (const f of L.figs) {
          if (f.got || Math.abs(f.x - cx) > 25 || Math.abs(f.y - cy) > 28) continue;
          f.got = true;
          figsGot |= 1 << f.k;
          sfx.fig();
          hudDirty = true;
          for (let k = 0; k < 12; k++) emit(1, f.x, f.y, Math.cos(k * 0.52) * 150, Math.sin(k * 0.52) * 150 - 30, 0.7, 6, k % 3 ? C.mustard : PAPER);
        }
      }

      function hit(kind) {
        const h = hero;
        h.state = 'hit';
        h.t = 0;
        h.on = null;
        h.ground = false;
        h.ramp = null;
        combo = 0;
        const fx = h.x + h.w / 2;
        if (kind === 'water') {
          h.y = WATER_Y - h.h;
          h.vy = -820;
          h.vx = 0;
          sfx.splash();
          for (let k = 0; k < 14; k++) emit(2, fx + (k - 7) * 3, WATER_Y, (k - 7) * 22, -250 - Math.random() * 220, 0.8, 3 + Math.random() * 3, k % 3 ? PAPER : C.turquoise);
        } else if (kind === 'fall') {
          h.y = Math.min(h.y, WORLD_H + 20);
          h.vy = -980;
          h.vx = 0;
        } else {
          h.vy = -560;
          h.vx = -h.facing * 170;
          for (let k = 0; k < 7; k++) emit(1, fx, h.y + 10, Math.cos(k * 0.9) * 140, Math.sin(k * 0.9) * 140 - 60, 0.55, 6, k % 2 ? C.mustard : PAPER);
        }
        sfx.boing();
      }

      function heroHit() {
        const h = hero;
        h.t += STEP;
        h.x += h.vx * STEP;
        h.y += h.vy * STEP;
        h.vy += G_DOWN * 0.7 * STEP;
        h.rot += STEP * 13 * (h.vx > 0 ? 1 : -1);
        if (h.t < 0.45) return;
        h.state = 'return';
        h.t = 0;
        h.from = { x: h.x, y: h.y };
        h.to = { x: respawn.x - h.w / 2, y: respawn.y - h.h };
        const dist = Math.hypot(h.to.x - h.from.x, h.to.y - h.from.y);
        h.dur = clamp(dist / 900, 0.55, 1.6);
        h.arc = 70 + Math.min(240, dist * 0.18);
        for (let i = rolling.length - 1; i >= 0; i--) if (Math.abs(rolling[i].x - respawn.x) < 420) rolling.splice(i, 1);
      }

      function heroReturn() {
        const h = hero;
        h.t += STEP;
        const u = Math.min(1, h.t / h.dur);
        const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
        h.x = lerp(h.from.x, h.to.x, e);
        h.y = lerp(h.from.y, h.to.y, e) - h.arc * 4 * e * (1 - e);
        h.rot += STEP * 15 * (h.to.x >= h.from.x ? 1 : -1);
        if (u < 1) return;
        resetHero(respawn.x, respawn.y);
        h.px = h.x;
        h.py = h.y;
        h.inv = 1.3;
        h.sx = 1.25;
        h.sy = 0.78;
        sfx.land(500);
        for (let k = 0; k < 6; k++) emit(0, respawn.x + (k - 2.5) * 7, respawn.y - 2, (k - 2.5) * 50, -20, 0.35, 5, PAPER);
      }

      function startFinish() {
        const h = hero;
        h.state = 'finish';
        h.t = 0;
        sfx.jingle();
        const f = L.finish;
        for (let k = 0; k < 40; k++) {
          const cols = [C.mustard, C.tomato, C.turquoise, PAPER, C.pink];
          emit(3, f.x + (Math.random() - 0.5) * 120, f.y - 150, (Math.random() - 0.5) * 260, -180 - Math.random() * 260, 1.8, 5 + Math.random() * 3, cols[k % 5], Math.random() * 6, (Math.random() - 0.5) * 14);
        }
      }

      function heroFinish() {
        const h = hero;
        h.t += STEP;
        if (h.on && !h.on.gone) {
          h.x += h.on.vx;
          h.y += h.on.vy;
        }
        h.facing = 1;
        h.vx = h.t < 0.9 ? approach(h.vx, 150, 2000 * STEP) : approach(h.vx, 0, 2600 * STEP);
        if (h.t > 1.05 && h.t - STEP <= 1.05) {
          h.vy = -430;
          h.jumping = false;
        }
        h.vy = Math.min(MAX_FALL, h.vy + G_DOWN * STEP);
        const wasGround = h.ground;
        heroMoveX(h.vx * STEP);
        heroMoveY(h.vy * STEP);
        if (h.ground && !wasGround) h.sy = 0.85;
        animateHero();
        if (h.t > 2.3) showComplete();
      }

      function updateWorld() {
        for (const m of L.movers) {
          const u = 0.5 - 0.5 * Math.cos(TAU * (time / m.period + m.phase));
          const nx = m.x0 + m.dx * u;
          const ny = m.y0 - m.dy * u;
          m.px = m.x;
          m.py = m.y;
          m.vx = nx - m.x;
          m.vy = ny - m.y;
          m.x = nx;
          m.y = ny;
        }
        for (const f of L.fallers) {
          f.px = f.x;
          f.py = f.y;
          f.vx = 0;
          f.vy = 0;
          if (f.state === 'shake') {
            f.t -= STEP;
            if (f.t <= 0) f.state = 'fall';
          } else if (f.state === 'fall') {
            f.fv = Math.min(900, f.fv + 1800 * STEP);
            f.vy = f.fv * STEP;
            f.y += f.vy;
            if (f.y > WORLD_H + 80) {
              f.state = 'gone';
              f.gone = true;
              f.t = 2.6;
            }
          } else if (f.state === 'gone') {
            f.t -= STEP;
            const h = hero;
            const clear = h.x + h.w < f.x0 - 4 || h.x > f.x0 + f.w + 4 || h.y > f.y0 + 20 || h.y + h.h < f.y0 - 60;
            if (f.t <= 0 && clear) {
              f.state = 'idle';
              f.gone = false;
              f.y = f.py = f.y0;
              f.fv = 0;
              f.fade = 0;
            }
          } else if (f.fade < 1) f.fade = Math.min(1, f.fade + STEP * 3);
        }
        for (const b of L.bees) {
          b.t += STEP;
          const span = b.x1 - b.x0;
          const period = Math.max(2.6, span / 42);
          const a = (TAU * b.t) / period;
          b.cx = b.x0 + span * (0.5 - 0.5 * Math.cos(a));
          b.cy = b.y + Math.sin(b.t * 3.3) * 9;
          b.dir = Math.sin(a) >= 0 ? 1 : -1;
        }
        for (const s of L.springs) s.at += STEP;
        for (const s of L.rollers) {
          s.t -= STEP;
          if (s.t > 0) continue;
          s.t = s.every;
          const onScreen = s.x > cam.x - 120 && s.x < cam.x + W + 280;
          if (onScreen && Math.abs(hero.x + hero.w / 2 - s.x) > 70 && rolling.length < 12) {
            rolling.push({ x: s.x - 6, y: s.y - 17, px: s.x - 6, py: s.y - 17, vx: -s.speed, vy: 0, kind: s.kind, a: 0, ramp: null });
          }
        }
        for (let i = rolling.length - 1; i >= 0; i--) {
          const r = rolling[i];
          r.px = r.x;
          r.py = r.y;
          r.vy = Math.min(900, r.vy + G_DOWN * STEP);
          r.x += r.vx * STEP;
          let gone = solidAt(Math.floor((r.x - 16) / T), Math.floor(r.y / T));
          const prevB = r.y + 17;
          r.y += r.vy * STEP;
          const b = r.y + 17;
          const row = Math.floor(b / T);
          if (r.vy >= 0 && solidAt(Math.floor(r.x / T), row) && prevB <= row * T + 6) {
            r.y = row * T - 17;
            r.vy = r.vy > 260 ? -r.vy * 0.3 : 0;
          }
          const wasRamp = r.ramp;
          r.ramp = null;
          for (const rp of L.ramps) {
            if (r.x < rp.x0 || r.x > rp.x1) continue;
            const sy = rp.fn(r.x);
            if ((r.y + 17 >= sy && prevB <= sy + 10) || (wasRamp === rp && r.y + 17 > sy - 14)) {
              r.y = sy - 17;
              r.vy = 0;
              r.ramp = rp;
            }
          }
          r.a += (r.vx * STEP) / 17;
          if (L.def.water && r.y + 17 > WATER_Y + 4) {
            for (let k = 0; k < 6; k++) emit(2, r.x, WATER_Y, (k - 2.5) * 30, -200 - Math.random() * 100, 0.6, 3, PAPER);
            gone = true;
          }
          if (gone && r.x > cam.x - 40 && r.x < cam.x + W + 40 && !(L.def.water && r.y + 17 > WATER_Y)) {
            for (let k = 0; k < 6; k++) emit(0, r.x, r.y, (Math.random() - 0.5) * 120, -40 - Math.random() * 60, 0.45, 6, vis.th.capHi);
            sfx.poof();
          }
          if (gone || r.y > WORLD_H + 60 || r.x < cam.x - 320) rolling.splice(i, 1);
        }
        const cp = L.checkpoint;
        if (cp && cp.active && cp.raise < 1) cp.raise = Math.min(1, cp.raise + STEP * 1.8);
        // the cabin chimney smokes
        const cabin = L.index === 3 ? L.deco.find((d) => d.type === 'cabin') : null;
        if (cabin && cabin.x > cam.x - 300 && cabin.x < cam.x + W + 100) {
          smokeT -= STEP;
          if (smokeT <= 0) {
            smokeT = 0.35;
            emit(5, cabin.x + 173, cabin.y - 128 - 80, 8 + Math.random() * 10, -36, 3.2, 7, rgba(PAPER, 0.9));
          }
        }
      }

      function updateCamera(snap) {
        const h = hero;
        cam.px = cam.x;
        cam.py = cam.y;
        const hx = h.x + h.w / 2;
        const hb = h.y + h.h;
        if (h.state === 'play') {
          const want = (Math.abs(h.vx) > 30 ? Math.sign(h.vx) : h.facing) * 90;
          cam.look += (want - cam.look) * (1 - Math.exp(-STEP * 1.8));
        }
        const tx = clamp(hx - W * 0.4 + cam.look, 0, Math.max(0, L.w - W));
        if (h.state === 'return') cam.floorY = h.to.y + h.h;
        else if (h.ground || h.state === 'finish') cam.floorY = hb;
        let ty = cam.floorY - (H - 160);
        // over a river, keep the water in sight
        const refX = h.state === 'return' ? h.to.x : hx;
        for (const [a, b] of L.waterSpans) if (refX > a - 280 && refX < b + 280) ty = Math.max(ty, WATER_Y + 44 - H);
        if (h.state === 'play' || h.state === 'finish') {
          if (hb - ty < 170) ty = hb - 170;
          if (hb - ty > H - 60) ty = hb - (H - 60);
        }
        ty = clamp(ty, CAM_MIN, camMaxY());
        const kx = snap ? 1 : 1 - Math.exp(-STEP * (h.state === 'return' ? 6 : 8));
        const ky = snap ? 1 : 1 - Math.exp(-STEP * 4.5);
        cam.x += (tx - cam.x) * kx;
        cam.y += (ty - cam.y) * ky;
        if (snap) {
          cam.px = cam.x;
          cam.py = cam.y;
        }
      }

      // ------------------------------------------------- particles --

      const PMAX = 240;
      const px_ = new Float32Array(PMAX);
      const py_ = new Float32Array(PMAX);
      const pvx = new Float32Array(PMAX);
      const pvy = new Float32Array(PMAX);
      const plife = new Float32Array(PMAX);
      const pmax = new Float32Array(PMAX);
      const psize = new Float32Array(PMAX);
      const prot = new Float32Array(PMAX);
      const pvr = new Float32Array(PMAX);
      const pkind = new Uint8Array(PMAX);
      const pcol = new Array(PMAX).fill(PAPER);
      let pn = 0;
      /** kind: 0 puff, 1 sparkle, 2 drop, 3 confetti, 5 smoke. */
      function emit(kind, x, y, vx, vy, life, size, col, rot = 0, vr = 0) {
        if (pn >= PMAX) return;
        px_[pn] = x;
        py_[pn] = y;
        pvx[pn] = vx;
        pvy[pn] = vy;
        plife[pn] = life;
        pmax[pn] = life;
        psize[pn] = size;
        prot[pn] = rot;
        pvr[pn] = vr;
        pkind[pn] = kind;
        pcol[pn] = col;
        pn++;
      }
      function updateParticles(dt) {
        let i = 0;
        while (i < pn) {
          plife[i] -= dt;
          if (plife[i] <= 0) {
            pn--;
            px_[i] = px_[pn];
            py_[i] = py_[pn];
            pvx[i] = pvx[pn];
            pvy[i] = pvy[pn];
            plife[i] = plife[pn];
            pmax[i] = pmax[pn];
            psize[i] = psize[pn];
            prot[i] = prot[pn];
            pvr[i] = pvr[pn];
            pkind[i] = pkind[pn];
            pcol[i] = pcol[pn];
            continue;
          }
          const k = pkind[i];
          if (k === 2 || k === 3) pvy[i] += (k === 3 ? 500 : 1400) * dt;
          if (k === 3) {
            pvx[i] *= 1 - dt * 1.5;
            pvy[i] = Math.min(pvy[i], 140);
          }
          if (k === 0 || k === 1) {
            pvx[i] *= 1 - dt * 4;
            pvy[i] *= 1 - dt * 4;
          }
          px_[i] += pvx[i] * dt;
          py_[i] += pvy[i] * dt;
          prot[i] += pvr[i] * dt;
          i++;
        }
      }

      // ---------------------------------------------------- render --

      function platformSprite(w, kind) {
        const key = `${kind}${w}`;
        let s = vis.plat.get(key);
        if (s) return s;
        const th = vis.th;
        const theme = L.index;
        s = sprite(w + 14, 44, 7, 10, (x) => {
          if (kind === 'mover' && theme === 2) {
            const p = new Path2D();
            p.roundRect(-2, 0, w + 4, 17, 8.5);
            outlined(x, p, mix(C.walnut, C.mustard, 0.36), 2.2);
            x.strokeStyle = rgba(C.walnut, 0.45);
            x.lineWidth = 1.5;
            x.beginPath();
            x.moveTo(8, 6);
            x.lineTo(w - 26, 6);
            x.moveTo(18, 11);
            x.lineTo(w - 14, 11);
            x.stroke();
            const end = ellipsePath(w - 4, 8.5, 5.5, 8);
            outlined(x, end, mix(C.mustard, C.ivory, 0.45), 1.6);
            x.beginPath();
            x.ellipse(w - 4, 8.5, 2.5, 4, 0, 0, TAU);
            x.stroke();
            x.fillStyle = C.avocado;
            for (let k = 10; k < w - 14; k += 13) {
              x.beginPath();
              x.ellipse(k, 0.5, 6, 3, 0, Math.PI, 0);
              x.fill();
            }
          } else if (kind === 'mover') {
            const p = new Path2D();
            p.roundRect(-2, 0, w + 4, 13, 5);
            outlined(x, p, theme === 3 ? WOOD_LIGHT : th.plank, 2);
            x.strokeStyle = rgba(C.walnut, 0.35);
            x.lineWidth = 1.4;
            x.beginPath();
            x.moveTo(6, 4.5);
            x.lineTo(w - 16, 4.5);
            x.moveTo(16, 8.5);
            x.lineTo(w - 6, 8.5);
            x.stroke();
            x.fillStyle = INK;
            for (const nx of [4, w - 4]) {
              x.beginPath();
              x.arc(nx, 6.5, 1.6, 0, TAU);
              x.fill();
            }
            if (theme === 3) {
              x.fillStyle = PAPER;
              x.beginPath();
              x.roundRect(0, -5, w, 7, 3.5);
              x.fill();
            }
          } else {
            const slab = new Path2D();
            const fill = theme === 2 ? mix(C.cobalt, C.ivory, 0.35) : theme === 3 ? th.ice : WOOD_LIGHT;
            slab.roundRect(0, 0, w, 16, theme >= 2 ? 6 : 3);
            outlined(x, slab, fill, 2);
            x.save();
            x.clip(slab);
            if (theme === 3) {
              x.strokeStyle = PAPER;
              x.lineWidth = 2;
              for (let k = 6; k < w; k += 22) {
                x.beginPath();
                x.moveTo(k, 14);
                x.lineTo(k + 9, 2);
                x.stroke();
              }
            } else if (theme === 2) {
              dots(x, mix(C.cobalt, C.walnut, 0.5), 5, 1, 0, 6, w, 12);
            } else {
              x.strokeStyle = rgba(C.walnut, 0.4);
              x.lineWidth = 1.4;
              for (let k = 0; k < w; k += 20) {
                x.beginPath();
                x.moveTo(k, 0);
                x.lineTo(k, 16);
                x.stroke();
              }
            }
            x.restore();
            x.strokeStyle = INK;
            x.lineWidth = 1.6;
            x.beginPath();
            x.moveTo(w * 0.42, 0);
            x.lineTo(w * 0.48, 6);
            x.lineTo(w * 0.44, 10);
            x.lineTo(w * 0.52, 16);
            x.stroke();
            if (theme === 2 || theme === 3) {
              x.fillStyle = theme === 2 ? C.avocado : PAPER;
              x.beginPath();
              x.roundRect(1, -4, w - 2, 7, 3.5);
              x.fill();
            }
          }
        });
        vis.plat.set(key, s);
        return s;
      }

      function drawSpring(s, cx, cy) {
        const at = s.at;
        const d = at < 1.2 ? Math.sin(at * 28) * Math.exp(-at * 6) * 9 : 0;
        if (s.kind === 'coil') {
          const bx = s.x + T / 2 - cx;
          const by = s.y - cy;
          const top = by - 22 - d;
          g.fillStyle = INK;
          g.fillRect(bx - 15, by - 4, 30, 4);
          g.strokeStyle = INK;
          g.lineWidth = 3;
          g.lineJoin = 'round';
          g.beginPath();
          g.moveTo(bx, by - 4);
          const n = 5;
          for (let i = 1; i <= n; i++) g.lineTo(bx + (i % 2 ? 11 : -11), by - 4 + ((top + 6 - (by - 4)) * i) / n);
          g.lineTo(bx, top + 6);
          g.stroke();
          g.beginPath();
          g.roundRect(bx - 17, top, 34, 8, 4);
          g.fillStyle = C.tomato;
          g.fill();
          g.lineWidth = 2.2;
          g.stroke();
          return;
        }
        const x0 = s.x - cx;
        const y = s.y - cy + Math.max(0, d) * 0.9;
        const w = s.w;
        const p = new Path2D();
        p.moveTo(x0 - 2, y);
        p.lineTo(x0 + w + 2, y);
        p.lineTo(x0 + w + 9, y + 16);
        const n = Math.round((w + 18) / 12);
        for (let k = 0; k < n; k++) {
          const ax = x0 + w + 9 - ((w + 18) * k) / n;
          const bx = x0 + w + 9 - ((w + 18) * (k + 1)) / n;
          p.quadraticCurveTo((ax + bx) / 2, y + 25, bx, y + 16);
        }
        p.closePath();
        g.fillStyle = PAPER;
        g.fill(p);
        g.save();
        g.clip(p);
        g.fillStyle = C.tomato;
        for (let k = 0; k < w + 24; k += 24) {
          g.beginPath();
          g.moveTo(x0 - 6 + k, y);
          g.lineTo(x0 + 6 + k, y);
          g.lineTo(x0 + 10 + k + (k / w) * 6, y + 26);
          g.lineTo(x0 - 2 + k + (k / w) * 6, y + 26);
          g.fill();
        }
        g.restore();
        g.strokeStyle = INK;
        g.lineWidth = 2.2;
        g.stroke(p);
      }

      function drawFlag(cp, cx, cy) {
        const x = cp.x - cx;
        const y = cp.y - cy;
        g.fillStyle = WOOD;
        g.fillRect(x - 2.5, y - 98, 5, 98);
        g.fillStyle = mix(C.ivory, C.walnut, 0.3);
        g.beginPath();
        g.ellipse(x, y, 12, 5, 0, Math.PI, 0);
        g.fill();
        g.fillStyle = C.mustard;
        g.beginPath();
        g.arc(x, y - 100, 4.5, 0, TAU);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 1.5;
        g.stroke();
        const fy = y - 34 - cp.raise * 58;
        const wv = Math.sin(time * 6) * (cp.active ? 4 : 1.5);
        g.beginPath();
        g.moveTo(x + 2, fy);
        g.quadraticCurveTo(x + 20, fy + 2 + wv, x + 38, fy + 11 + wv * 0.5);
        g.quadraticCurveTo(x + 20, fy + 18 - wv, x + 2, fy + 22);
        g.closePath();
        g.fillStyle = cp.active ? C.tomato : PAPER;
        g.fill();
        g.lineWidth = 1.8;
        g.stroke();
        if (cp.active) {
          g.fillStyle = C.mustard;
          g.beginPath();
          g.arc(x + 15, fy + 11 + wv * 0.3, 4, 0, TAU);
          g.fill();
        }
      }

      function sparkle(x, y, r, col) {
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(x, y - r);
        g.lineTo(x + r * 0.28, y - r * 0.28);
        g.lineTo(x + r, y);
        g.lineTo(x + r * 0.28, y + r * 0.28);
        g.lineTo(x, y + r);
        g.lineTo(x - r * 0.28, y + r * 0.28);
        g.lineTo(x - r, y);
        g.lineTo(x - r * 0.28, y - r * 0.28);
        g.closePath();
        g.fill();
      }

      const flakes = [];
      let ambX = 0;
      function ambient(dt, cx) {
        const theme = L.index;
        if (theme !== 3 && theme !== 2) return;
        const dx = cx - ambX;
        ambX = cx;
        if (!flakes.length) {
          const n = theme === 3 ? 46 : 9;
          for (let i = 0; i < n; i++) flakes.push({ x: Math.random() * W, y: Math.random() * H, r: theme === 3 ? 1.5 + Math.random() * 2.5 : 4 + Math.random() * 2, v: theme === 3 ? 30 + Math.random() * 40 : 40 + Math.random() * 30, p: Math.random() * TAU });
        }
        for (const f of flakes) {
          f.y += f.v * dt;
          f.x += Math.sin(time * 1.3 + f.p) * (theme === 3 ? 14 : 40) * dt - dx * (0.3 + f.r * 0.1);
          if (f.y > H + 10) {
            f.y = -10;
            f.x = Math.random() * W;
          }
          if (f.x < -10) f.x += W + 20;
          if (f.x > W + 10) f.x -= W + 20;
          if (theme === 3) {
            g.fillStyle = PAPER;
            g.beginPath();
            g.arc(f.x, f.y, f.r, 0, TAU);
            g.fill();
          } else {
            g.fillStyle = f.p > Math.PI ? C.mustard : mix(C.avocado, C.mustard, 0.3);
            g.beginPath();
            g.ellipse(f.x, f.y, f.r, f.r * 0.45, Math.sin(time * 2 + f.p) * 1.2, 0, TAU);
            g.fill();
          }
        }
      }

      function renderPlay(alpha, dt) {
        const cx = Math.round(lerp(cam.px, cam.x, alpha));
        const cy = Math.round(lerp(cam.py, cam.y, alpha));
        const camMax = camMaxY();
        g.drawImage(vis.sky, 0, 0, W, H);
        for (const cl of vis.clouds) {
          const span = W + cl.s.w + 200;
          let x = cl.x - cx * 0.04 - time * cl.v;
          x = (((x % span) + span) % span) - cl.s.w - 100;
          blit(cl.s, Math.round(x), Math.round(cl.y + (camMax - cy) * 0.04));
        }
        for (const l of vis.layers) {
          const ox = -Math.round((cx * l.f) % LW);
          const ly = Math.round(l.top + (camMax - cy) * l.f);
          g.drawImage(l.c, ox, ly);
          if (ox + LW < W) g.drawImage(l.c, ox + LW, ly);
        }
        // waterfalls continue above the painted world when the camera climbs
        if (L.index === 2) {
          for (const d of L.deco) {
            if (d.type !== 'fall' || d.x + d.w * T < cx || d.x > cx + W) continue;
            if (cy < 0) {
              g.fillStyle = mix(C.turquoise, C.ivory, 0.25);
              g.fillRect(d.x - cx, 0, d.w * T, -cy);
            }
          }
        }
        const i0 = Math.max(0, Math.floor(cx / CW));
        const i1 = Math.min(vis.chunks.length - 1, Math.floor((cx + W - 1) / CW));
        for (let i = i0; i <= i1; i++) {
          const ch = vis.chunks[i];
          const sy0 = Math.max(ch.top, cy, 0);
          const sy1 = Math.min(WORLD_H, cy + H);
          if (sy1 > sy0) g.drawImage(ch.c, 0, sy0, CW, sy1 - sy0, i * CW - cx, sy0 - cy, CW, sy1 - sy0);
        }
        if (L.index === 2) {
          g.fillStyle = PAPER;
          for (const d of L.deco) {
            if (d.type !== 'fall' || d.x + d.w * T < cx || d.x > cx + W) continue;
            const w = d.w * T;
            const len = WATER_Y + 260;
            for (let k = 0; k < w; k += 9) {
              for (let j = 0; j < 3; j++) {
                const yy = ((time * 260 + k * 37 + j * 230) % len) - 260;
                g.fillRect(d.x + k + 2 - cx, yy - cy, 3, 18);
              }
            }
          }
        }
        if (L.waterSpans.length) {
          g.fillStyle = PAPER;
          for (const [a, b] of L.waterSpans) {
            if (b < cx || a > cx + W) continue;
            for (let px = a + 20; px < b - 20; px += 46) {
              const wx = px + Math.sin(time * 1.4 + px) * 8 - cx;
              g.fillRect(wx, WATER_Y + 10 + (px % 3) * 7 - cy, 12, 2.5);
            }
          }
        }
        for (const s of L.springs) if (s.x + s.w > cx - 20 && s.x < cx + W + 20) drawSpring(s, cx, cy);
        for (const m of L.movers) {
          const mx = lerp(m.px, m.x, alpha) - cx;
          const my = lerp(m.py, m.y, alpha) - cy;
          if (L.index === 3) {
            const ax = m.x0 + m.w / 2 - cx;
            const ay = m.y0 - 74 - cy;
            const ux = m.dx;
            const uy = -m.dy;
            const len = Math.hypot(ux, uy) || 1;
            g.strokeStyle = INK;
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(ax - (ux / len) * 400, ay - (uy / len) * 400);
            g.lineTo(ax + ux + (ux / len) * 400, ay + uy + (uy / len) * 400);
            g.stroke();
            g.lineWidth = 3;
            g.beginPath();
            g.moveTo(mx + m.w / 2, my);
            g.lineTo(mx + m.w / 2, my - 72);
            g.stroke();
            g.fillStyle = C.tomato;
            g.beginPath();
            g.arc(mx + m.w / 2, my - 74, 6, 0, TAU);
            g.fill();
            g.lineWidth = 2;
            g.stroke();
          } else if (m.dx === 0 && L.index !== 2) {
            g.strokeStyle = WOOD;
            g.lineWidth = 2.5;
            g.beginPath();
            g.moveTo(mx + 6, my);
            g.lineTo(mx + 6, -cy - 300);
            g.moveTo(mx + m.w - 6, my);
            g.lineTo(mx + m.w - 6, -cy - 300);
            g.stroke();
          }
          if (mx > -m.w - 20 && mx < W + 20) blit(platformSprite(m.w, 'mover'), Math.round(mx), Math.round(my));
        }
        for (const f of L.fallers) {
          if (f.state === 'gone') continue;
          const fx = f.x - cx + (f.state === 'shake' ? Math.sin(time * 70) * 1.8 : 0);
          const fy = lerp(f.py, f.y, alpha) - cy;
          if (fx < -f.w - 20 || fx > W + 20) continue;
          if (f.fade < 1) g.globalAlpha = f.fade;
          blit(platformSprite(f.w, 'faller'), Math.round(fx), Math.round(fy));
          g.globalAlpha = 1;
        }
        if (L.checkpoint && L.checkpoint.x > cx - 60 && L.checkpoint.x < cx + W + 60) drawFlag(L.checkpoint, cx, cy);
        for (const a of L.apples) {
          if (a.got || a.x < cx - 30 || a.x > cx + W + 30) continue;
          blit(spr.apple, a.x - cx, a.y - cy + Math.sin(time * 3 + a.x * 0.05) * 2.5);
        }
        for (const f of L.figs) {
          if (f.got || f.x < cx - 30 || f.x > cx + W + 30) continue;
          const y = f.y - cy + Math.sin(time * 2.4 + f.x) * 3;
          blit(spr.fig, f.x - cx, y);
          const tw = Math.sin(time * 4 + f.x);
          if (tw > 0) sparkle(f.x - cx + 13, y - 13, 7 * tw, PAPER);
        }
        const beeFrame = spr.bee[Math.floor(time * 20) % 2];
        for (const b of L.bees) {
          if (b.cx < cx - 40 || b.cx > cx + W + 40) continue;
          g.save();
          g.translate(Math.round(b.cx - cx), Math.round(b.cy - cy));
          g.scale(b.dir, 1);
          blit(beeFrame, 0, 0);
          g.restore();
        }
        for (const r of rolling) {
          g.save();
          g.translate(Math.round(lerp(r.px, r.x, alpha) - cx), Math.round(lerp(r.py, r.y, alpha) - cy));
          g.rotate(r.a);
          blit(spr.roll[r.kind], 0, 0);
          g.restore();
        }
        drawHero(alpha, cx, cy);
        for (let i = 0; i < pn; i++) {
          const k = pkind[i];
          const x = px_[i] - cx;
          const y = py_[i] - cy;
          const f = plife[i] / pmax[i];
          const s = psize[i];
          if (k === 1) {
            sparkle(x, y, s * (0.4 + 0.6 * f), pcol[i]);
            continue;
          }
          g.fillStyle = pcol[i];
          if (k === 3) {
            g.save();
            g.translate(x, y);
            g.rotate(prot[i]);
            g.fillRect(-s / 2, -s * 0.3 * Math.abs(Math.cos(prot[i] * 1.7)) - 0.5, s, s * 0.6 * Math.abs(Math.cos(prot[i] * 1.7)) + 1);
            g.restore();
            continue;
          }
          if (k === 5) g.globalAlpha = Math.min(1, f * 1.4) * 0.85;
          g.beginPath();
          g.arc(x, y, k === 0 ? s * (0.35 + f * 0.65) : k === 5 ? s * (2.2 - f * 1.2) : s, 0, TAU);
          g.fill();
          g.globalAlpha = 1;
        }
        ambient(dt, cx);
        drawHud();
        drawButtons();
      }

      function drawHero(alpha, cx, cy) {
        const h = hero;
        const x = Math.round(lerp(h.px, h.x, alpha) + h.w / 2 - cx);
        const b = Math.round(lerp(h.py, h.y, alpha) + h.h - cy);
        if (h.inv > 0 && Math.floor(h.inv * 12) % 2 === 0) g.globalAlpha = 0.45;
        if (h.state === 'hit' || h.state === 'return' || h.spin > 0) {
          g.save();
          g.translate(x, b - 20);
          g.rotate(h.state === 'play' || h.state === 'finish' ? (1 - h.spin) * TAU * h.facing : h.rot);
          blit(spr.ball, 0, 0);
          g.restore();
          g.globalAlpha = 1;
          return;
        }
        let s;
        if (h.state === 'finish' && h.t > 0.95) s = spr.happy;
        else if (!h.ground) s = h.vy < -40 ? spr.up : spr.down;
        else if (Math.abs(h.vx) > 20) s = spr.run[Math.floor(h.run * 8) % 8];
        else s = h.idle % 3.2 > 3.05 ? spr.blink : spr.idle;
        g.save();
        g.translate(x, b);
        g.scale(h.facing * h.sx, h.sy);
        blit(s, 0, 0);
        g.restore();
        g.globalAlpha = 1;
      }

      const BL = { x: 0, y: 0 };
      const BR = { x: 0, y: 0 };
      const BJ = { x: 0, y: 0 };
      function drawButtons() {
        if (hero.state === 'finish') return;
        blit(spr.btn.left[holdL() ? 1 : 0], BL.x, BL.y + (holdL() ? 2 : 0));
        blit(spr.btn.right[holdR() ? 1 : 0], BR.x, BR.y + (holdR() ? 2 : 0));
        blit(spr.btn.jump[holdJ() ? 1 : 0], BJ.x, BJ.y + (holdJ() ? 2 : 0));
      }

      const fontOf = (weight, size) => `${weight} ${size}px ${FONT}`;

      let figShade = null;
      /** A fig not found yet: its outline, flat. */
      function figShadow() {
        if (figShade) return figShade;
        const s = spr.fig;
        figShade = makeCanvas(s.img.width, s.img.height);
        const x = figShade.getContext('2d');
        x.drawImage(s.img, 0, 0);
        x.globalCompositeOperation = 'source-in';
        x.fillStyle = rgba(C.walnut, 0.2);
        x.fillRect(0, 0, figShade.width, figShade.height);
        return figShade;
      }
      function makeHud() {
        if (hud) freeCanvas(hud.img);
        const nf = L.figs.length;
        const w = 172 + nf * 28;
        hud = sprite(w, 54, 0, 0, (x) => {
          const p = new Path2D();
          p.roundRect(1.5, 1.5, w - 3, 51, 25.5);
          x.fillStyle = rgba(PAPER, 0.94);
          x.fill(p);
          x.strokeStyle = INK;
          x.lineWidth = 2.5;
          x.stroke(p);
          x.drawImage(spr.apple.img, 12, 9, 34, 34);
          x.font = fontOf(600, 26);
          x.fillStyle = INK;
          x.textBaseline = 'middle';
          x.textAlign = 'left';
          x.fillText(`${applesGot} / ${L.apples.length}`, 52, 28);
          for (let k = 0; k < nf; k++) {
            const fx = w - 24 - (nf - 1 - k) * 28;
            if ((figsGot >> k) & 1) x.drawImage(spr.fig.img, fx - 12, 11, 24, 28);
            else x.drawImage(figShadow(), fx - 12, 11, 24, 28);
          }
        });
        hudDirty = false;
      }
      function drawHud() {
        if (hudDirty || !hud) makeHud();
        blit(hud, Math.round(W / 2 - hud.w / 2), 12);
        if (!banner) return;
        const fade = (t, a, b) => clamp(Math.min((t - a) / 0.3, (b - t) / 0.4), 0, 1);
        const at = fade(bannerT, 0.15, 3.0);
        if (at > 0) {
          g.globalAlpha = at;
          blit(banner.title, Math.round(W / 2 - banner.title.w / 2), Math.round(78 + (1 - at) * -10));
          g.globalAlpha = 1;
        }
        if (banner.hint) {
          const ah = fade(bannerT, 0.6, 5.2);
          if (ah > 0) {
            g.globalAlpha = ah;
            blit(banner.hint, Math.round(W / 2 - banner.hint.w / 2), 156);
            g.globalAlpha = 1;
          }
        }
      }
      function pill(w, h, paint) {
        return sprite(w, h, 0, 0, (x) => {
          const p = new Path2D();
          p.roundRect(1.5, 1.5, w - 3, h - 3, Math.min(24, h / 2));
          x.fillStyle = PAPER;
          x.fill(p);
          x.strokeStyle = INK;
          x.lineWidth = 2.5;
          x.stroke(p);
          x.fillStyle = INK;
          x.textAlign = 'center';
          x.textBaseline = 'middle';
          paint(x);
        });
      }
      function makeBanner(i) {
        const name = LEVELS[i].name;
        g.font = fontOf(600, 30);
        const w = Math.max(220, g.measureText(name).width + 70);
        const title = pill(w, 70, (x) => {
          x.font = fontOf(400, 20);
          x.fillStyle = rgba(C.walnut, 0.7);
          x.fillText(`Nivo ${i + 1}`, w / 2, 22);
          x.font = fontOf(600, 30);
          x.fillStyle = INK;
          x.fillText(name, w / 2, 48);
        });
        const text = i === 0 ? 'Što duže držiš skok, više skočiš' : i === 1 ? 'U zraku pritisni skok još jednom za dupli skok' : null;
        let hint = null;
        if (text) {
          g.font = fontOf(400, 22);
          const hw = g.measureText(text).width + 48;
          hint = pill(hw, 46, (x) => {
            x.font = fontOf(400, 22);
            x.fillText(text, hw / 2, 24);
          });
        }
        return { title, hint };
      }

      // ------------------------------------------------------ menu --

      let menu = null;
      let pressedCard = -1;
      const vignettes = [];

      function star(x, cx, cy, r, filled) {
        x.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          const rr = k % 2 ? r * 0.46 : r;
          if (k === 0) x.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
          else x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
        x.closePath();
        x.fillStyle = filled ? C.mustard : mix(C.ivory, C.walnut, 0.1);
        x.fill();
        x.strokeStyle = INK;
        x.lineWidth = 2.2;
        x.lineJoin = 'round';
        x.stroke();
      }

      /** A little picture of a level for its card. */
      function paintVignette(i, w, h) {
        return sprite(w, h, 0, 0, (x) => {
          const th = THEMES[i];
          const clip = new Path2D();
          clip.roundRect(0, 0, w, h, 12);
          x.clip(clip);
          x.fillStyle = th.sky;
          x.fillRect(0, 0, w, h);
          const k = h / 520;
          const xOff = [1040, 1270, 1080, 360][i];
          x.scale(k, k);
          x.translate(-xOff, -110);
          x.fillStyle = th.sun;
          x.beginPath();
          x.arc(xOff + (w / k) * 0.78, 190, th.sunR, 0, TAU);
          x.fill();
          th.far(x, 470);
          th.mid(x, 470);
          th.near(x, 470);
          x.translate(0, -60);
          const span = [xOff - 60, xOff + w / k + 60];
          const hog = (hx, hy, s) => x.drawImage(spr.idle.img, hx - spr.idle.ox * s, hy - spr.idle.oy * s, spr.idle.w * s, spr.idle.h * s);
          const ground = (a, b, y) => {
            x.fillStyle = th.soil;
            x.fillRect(a, y, b - a, 300);
            dots(x, th.soilDot, 7, 1.4, a, y + 30, b - a, 300);
            paintCap(x, th, a, b, () => y, true, true);
          };
          if (i === 0) {
            ground(span[0], span[1], Y(0));
            haystack(x, xOff + 470, Y(0) + 3, 1.4);
            hog(xOff + 230, Y(0), 2.6);
          } else if (i === 1) {
            x.fillStyle = th.water;
            x.fillRect(span[0], WATER_Y, span[1] - span[0], 300);
            const x0 = xOff + 150;
            const x1 = xOff + 520;
            const yb = Y(2);
            const fn = (px) => yb - 110 * Math.sin(Math.PI * clamp((px - x0) / (x1 - x0), 0, 1)) ** 0.9;
            decoBridge(x, { x0, x1, fn, yb, top: yb - 110 });
            ground(span[0], x0, yb);
            ground(x1, span[1], yb);
            hog((x0 + x1) / 2, fn((x0 + x1) / 2), 2.6);
          } else if (i === 2) {
            x.fillStyle = th.water;
            x.fillRect(span[0], WATER_Y, span[1] - span[0], 300);
            decoFall(x, { x: xOff + 330, w: 4 }, th);
            ground(span[0], xOff + 300, Y(1));
            ground(xOff + 520, span[1], Y(2));
            hog(xOff + 180, Y(1), 2.6);
          } else {
            pine(x, xOff + 90, Y(0) + 4, 1.9, th.leaf, th.leafDark, PAPER);
            decoCabin(x, { x: xOff + 330, y: Y(0) });
            ground(span[0], span[1], Y(0));
            hog(xOff + 200, Y(0), 2.6);
          }
        });
      }

      function buildMenu() {
        if (menu) {
          freeCanvas(menu.bg.img);
          for (const c of menu.cards) freeCanvas(c.s.img);
        }
        const cw = 212;
        const ch = 304;
        const gap = 22;
        const x0 = Math.round((W - (cw * 4 + gap * 3)) / 2);
        const y0 = Math.round(Math.max(118, H / 2 - ch / 2 + 6));
        const bg = sprite(W, H, 0, 0, (x) => {
          x.fillStyle = mix(C.ivory, PAPER, 0.4);
          x.fillRect(0, 0, W, H);
          x.save();
          x.translate(-300, 0);
          THEMES[0].near(x, H - 30);
          x.restore();
          x.font = fontOf(600, 44);
          x.fillStyle = INK;
          x.textAlign = 'center';
          x.textBaseline = 'middle';
          x.fillText('Ježkovo putovanje', W / 2, 56);
          x.font = fontOf(400, 22);
          x.fillStyle = rgba(C.walnut, 0.72);
          x.fillText('Kuda idemo danas?', W / 2, 96);
        });
        const cards = [];
        for (let i = 0; i < LEVELS.length; i++) {
          if (!vignettes[i]) vignettes[i] = paintVignette(i, cw - 16, 176);
          const open = i < progress.unlocked;
          const s = sprite(cw, ch, 0, 0, (x) => {
            const p = new Path2D();
            p.roundRect(1.5, 1.5, cw - 3, ch - 3, 18);
            x.fillStyle = PAPER;
            x.fill(p);
            x.drawImage(vignettes[i].img, 8, 8, cw - 16, 176);
            if (!open) {
              x.fillStyle = rgba(PAPER, 0.62);
              x.beginPath();
              x.roundRect(8, 8, cw - 16, 176, 12);
              x.fill();
              const lx = cw / 2;
              const ly = 96;
              x.strokeStyle = INK;
              x.lineWidth = 5;
              x.beginPath();
              x.arc(lx, ly - 8, 13, Math.PI, 0);
              x.stroke();
              x.fillStyle = INK;
              x.beginPath();
              x.roundRect(lx - 20, ly - 8, 40, 32, 6);
              x.fill();
              x.fillStyle = PAPER;
              x.beginPath();
              x.arc(lx, ly + 6, 4, 0, TAU);
              x.fill();
            }
            x.strokeStyle = INK;
            x.lineWidth = 2.5;
            x.stroke(p);
            x.textAlign = 'center';
            x.textBaseline = 'middle';
            x.font = fontOf(400, 20);
            x.fillStyle = rgba(C.walnut, open ? 0.7 : 0.45);
            x.fillText(`Nivo ${i + 1}`, cw / 2, 208);
            x.font = fontOf(600, 24);
            const nameW = x.measureText(LEVELS[i].name).width;
            if (nameW > cw - 24) x.font = fontOf(600, Math.floor((24 * (cw - 24)) / nameW));
            x.fillStyle = open ? INK : rgba(C.walnut, 0.5);
            x.fillText(LEVELS[i].name, cw / 2, 238);
            if (open) for (let k = 0; k < 3; k++) star(x, cw / 2 + (k - 1) * 36, 276, 14, k < progress.stars[i]);
          });
          cards.push({ x: x0 + i * (cw + gap), y: y0, w: cw, h: ch, s });
        }
        menu = { bg, cards };
      }
      const cardAt = (x, y) => (menu ? menu.cards.findIndex((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) : -1);

      function renderMenu() {
        blit(menu.bg, 0, 0);
        const hx = 120;
        const hy = H - 34;
        g.save();
        g.translate(hx, hy);
        g.scale(1.6, 1.6);
        blit(spr.idle, 0, 0);
        g.restore();
        menu.cards.forEach((c, i) => blit(c.s, c.x, c.y + (pressedCard === i ? 3 : 0)));
      }

      function showMenu() {
        phase = 'menu';
        ctx.setBusy(false);
        touches.clear();
        input.keyL = input.keyR = input.keyJ = false;
        pressedCard = -1;
        freeVisuals(vis);
        vis = null;
        freeCanvas(frozen);
        frozen = null;
        buildMenu();
        invalidate();
      }

      function chooseLevel(i) {
        if (i >= progress.unlocked) {
          sound.ui.wrong();
          return;
        }
        sound.ui.tap();
        startLevel(i);
      }

      // ------------------------------------------- level complete --

      let frozen = null;
      let result = null;
      let card = null;
      let cardT = 0;
      let starsPlayed = 0;
      let pressedBtn = null;

      function showComplete() {
        const i = L.index;
        const stars = starsFor(applesGot, L.apples.length);
        progress.stars[i] = Math.max(progress.stars[i], stars);
        progress.apples[i] = Math.max(progress.apples[i], applesGot);
        progress.figs[i] |= figsGot;
        if (i + 1 < LEVELS.length) progress.unlocked = Math.max(progress.unlocked, i + 2);
        saveProgress();
        let nFigs = 0;
        for (let k = 0; k < L.figs.length; k++) if ((figsGot >> k) & 1) nFigs++;
        result = { i, got: applesGot, total: L.apples.length, stars, nFigs, figTotal: L.figs.length, last: i === LEVELS.length - 1 };
        const cv = fit.canvas;
        freeCanvas(frozen);
        frozen = makeCanvas(cv.width, cv.height);
        frozen.getContext('2d').drawImage(cv, 0, 0);
        buildCard();
        phase = 'done';
        cardT = 0;
        starsPlayed = 0;
        pressedBtn = null;
        touches.clear();
        ctx.setBusy(false);
        invalidate();
      }

      function buildCard() {
        if (card) freeCanvas(card.s.img);
        const cw = 540;
        const ch = 372;
        const x0 = Math.round(W / 2 - cw / 2);
        const y0 = Math.round(H / 2 - ch / 2 + 12);
        const r = result;
        const btns = r.last
          ? [{ id: 'levels', label: 'Nivoi', x: cw / 2 - 206, w: 170, primary: false }, { id: 'again', label: 'Igraj opet', x: cw / 2 - 20, w: 226, primary: true }]
          : [{ id: 'levels', label: 'Nivoi', x: cw / 2 - 206, w: 170, primary: false }, { id: 'next', label: 'Sljedeći nivo', x: cw / 2 - 20, w: 226, primary: true }];
        for (const b of btns) {
          b.y = 290;
          b.h = 60;
        }
        const s = sprite(cw, ch, 0, 0, (x) => {
          const p = new Path2D();
          p.roundRect(1.5, 1.5, cw - 3, ch - 3, 24);
          x.fillStyle = PAPER;
          x.fill(p);
          x.strokeStyle = INK;
          x.lineWidth = 3;
          x.stroke(p);
          x.textAlign = 'center';
          x.textBaseline = 'middle';
          x.font = fontOf(400, 22);
          x.fillStyle = rgba(C.walnut, 0.7);
          x.fillText(LEVELS[r.i].name, cw / 2, 38);
          x.font = fontOf(600, 40);
          x.fillStyle = INK;
          x.fillText(r.last ? 'Napokon kod kuće!' : 'Stigli smo!', cw / 2, 80);
          x.font = fontOf(400, 24);
          const line1 = `${r.got} od ${r.total} ${plural(r.total, 'jabuke', 'jabuke', 'jabuka')}`;
          const line2 = r.figTotal ? `${r.nFigs} od ${r.figTotal} ${plural(r.figTotal, 'zlatne smokve', 'zlatne smokve', 'zlatnih smokava')}` : '';
          const w1 = x.measureText(line1).width;
          x.drawImage(spr.apple.img, cw / 2 - w1 / 2 - 38, 210, 30, 30);
          x.textAlign = 'left';
          x.fillText(line1, cw / 2 - w1 / 2, 226);
          if (line2) {
            const w2 = x.measureText(line2).width;
            x.drawImage(spr.fig.img, cw / 2 - w2 / 2 - 36, 243, 26, 30);
            x.fillText(line2, cw / 2 - w2 / 2, 260);
          }
          x.textAlign = 'center';
          for (const b of btns) {
            const bp = new Path2D();
            bp.roundRect(b.x, b.y, b.w, b.h, b.h / 2);
            x.fillStyle = b.primary ? C.mustard : PAPER;
            x.fill(bp);
            x.lineWidth = 2.5;
            x.strokeStyle = INK;
            x.stroke(bp);
            x.font = fontOf(600, 26);
            x.fillStyle = INK;
            x.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
          }
        });
        card = { s, x: x0, y: y0, w: cw, h: ch, btns };
      }
      const cardBtnAt = (x, y) => (card ? card.btns.find((b) => x >= card.x + b.x && x <= card.x + b.x + b.w && y >= card.y + b.y - 6 && y <= card.y + b.y + b.h + 6) : null);

      function renderCard() {
        g.drawImage(frozen, 0, 0, W, H);
        const a = Math.min(1, cardT / 0.25);
        g.fillStyle = rgba(C.walnut, 0.42 * a);
        g.fillRect(0, 0, W, H);
        const dy = Math.round((1 - a) * 28);
        g.globalAlpha = a;
        blit(card.s, card.x, card.y + dy);
        for (let k = 0; k < 3; k++) {
          const sx = card.x + card.w / 2 + (k - 1) * 88;
          const sy = card.y + dy + (k === 1 ? 140 : 150);
          const t0 = 0.45 + k * 0.32;
          star(g, sx, sy, 31, false);
          if (k < result.stars && cardT > t0) {
            const u = Math.min(1, (cardT - t0) / 0.28);
            const sc = 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2;
            g.save();
            g.translate(sx, sy);
            g.scale(sc, sc);
            star(g, 0, 0, 31, true);
            g.restore();
          }
        }
        if (pressedBtn) {
          const b = card.btns.find((q) => q.id === pressedBtn);
          if (b) {
            g.fillStyle = rgba(C.walnut, 0.18);
            g.beginPath();
            g.roundRect(card.x + b.x, card.y + b.y, b.w, b.h, b.h / 2);
            g.fill();
          }
        }
        g.globalAlpha = 1;
        while (starsPlayed < result.stars && cardT > 0.45 + starsPlayed * 0.32) {
          sfx.star(starsPlayed);
          starsPlayed++;
        }
      }

      function cardAction(id) {
        sound.ui.tap();
        if (id === 'next' && result.i + 1 < LEVELS.length) startLevel(result.i + 1);
        else if (id === 'again') startLevel(result.i);
        else showMenu();
      }

      // ----------------------------------------------------- input --

      function local(e) {
        const r = fit.canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      }
      const moveZone = () => Math.min(380, W * 0.38);
      const midLR = () => (BL.x + BR.x) / 2;

      function onDown(e) {
        if (!W) return;
        audio();
        const [x, y] = local(e);
        try {
          fit.canvas.setPointerCapture(e.pointerId);
        } catch {
          /* works without capture */
        }
        if (phase === 'play') {
          if (x < moveZone()) touches.set(e.pointerId, { kind: 'move', dir: x < midLR() ? -1 : 1 });
          else {
            touches.set(e.pointerId, { kind: 'jump' });
            input.pressed = true;
          }
          invalidate();
        } else if (phase === 'menu') {
          const i = cardAt(x, y);
          if (i >= 0) {
            touches.set(e.pointerId, { kind: 'card', i });
            pressedCard = i;
            invalidate();
          }
        } else if (phase === 'done' && cardT > 0.3) {
          const b = cardBtnAt(x, y);
          if (b) {
            touches.set(e.pointerId, { kind: 'btn', id: b.id });
            pressedBtn = b.id;
            invalidate();
          }
        }
      }
      function onMove(e) {
        const t = touches.get(e.pointerId);
        if (!t) return;
        const [x, y] = local(e);
        if (t.kind === 'move') {
          const m = midLR();
          if (x < m - 8) t.dir = -1;
          else if (x > m + 8) t.dir = 1;
        } else if (t.kind === 'card') {
          const want = cardAt(x, y) === t.i ? t.i : -1;
          if (want !== pressedCard) {
            pressedCard = want;
            invalidate();
          }
        } else if (t.kind === 'btn') {
          const b = cardBtnAt(x, y);
          const want = b && b.id === t.id ? t.id : null;
          if (want !== pressedBtn) {
            pressedBtn = want;
            invalidate();
          }
        }
      }
      function onUp(e) {
        const t = touches.get(e.pointerId);
        if (!t) return;
        touches.delete(e.pointerId);
        const [x, y] = local(e);
        if (t.kind === 'card') {
          pressedCard = -1;
          if (phase === 'menu' && cardAt(x, y) === t.i) chooseLevel(t.i);
          else invalidate();
        } else if (t.kind === 'btn') {
          pressedBtn = null;
          const b = cardBtnAt(x, y);
          if (phase === 'done' && b && b.id === t.id) cardAction(b.id);
          else invalidate();
        } else invalidate();
      }
      function onCancel(e) {
        touches.delete(e.pointerId);
        pressedCard = -1;
        pressedBtn = null;
        invalidate();
      }
      const JUMP_KEYS = new Set([' ', 'ArrowUp', 'z', 'Z', 'w', 'W']);
      function onKey(e) {
        const down = e.type === 'keydown';
        const k = e.key;
        let used = true;
        if (k === 'ArrowLeft' || k === 'a' || k === 'A') input.keyL = down;
        else if (k === 'ArrowRight' || k === 'd' || k === 'D') input.keyR = down;
        else if (JUMP_KEYS.has(k)) {
          if (down && !e.repeat && phase === 'play') input.pressed = true;
          input.keyJ = down;
        } else used = false;
        if (down && !e.repeat && (k === 'Enter' || k === ' ')) {
          if (phase === 'menu') {
            chooseLevel(progress.unlocked - 1);
            used = true;
          } else if (phase === 'done' && cardT > 0.3) {
            cardAction(card.btns[1].id);
            used = true;
          }
        }
        if (used) e.preventDefault();
        if (down) audio();
        if (phase === 'play' || phase === 'menu') invalidate();
      }
      function onVisibility() {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          touches.clear();
          input.keyL = input.keyR = input.keyJ = false;
        } else invalidate();
      }
      const preventMenu = (e) => e.preventDefault();

      // ------------------------------------------------------ loop --

      function invalidate() {
        if (raf || disposed || !W || document.hidden || phase === 'boot') return;
        lastNow = performance.now();
        raf = requestAnimationFrame(frame);
      }

      function frame(now) {
        raf = 0;
        if (disposed) return;
        const t0 = performance.now();
        let dt = (now - lastNow) / 1000;
        lastNow = now;
        dt = clamp(dt, 0, 0.1);
        let again = false;
        if (phase === 'play') {
          acc += dt;
          let n = 0;
          while (acc >= STEP && n < 14 && phase === 'play') {
            step();
            acc -= STEP;
            n++;
          }
          if (phase === 'play') {
            renderPlay(Math.min(1, acc / STEP), dt);
            again = true;
          }
        }
        if (phase === 'done') {
          cardT += dt;
          renderCard();
          again = cardT < 1.9;
        } else if (phase === 'menu') {
          renderMenu();
        }
        const work = performance.now() - t0;
        if (phase === 'play') {
          stats.frames++;
          stats.work += work;
          stats.worst = Math.max(stats.worst, work);
        }
        if (again && !document.hidden) raf = requestAnimationFrame(frame);
      }

      // ---------------------------------------------------- layout --

      let booted = false;
      function boot() {
        if (booted) return;
        booted = true;
        let done = false;
        const go = () => {
          if (done || disposed) return;
          done = true;
          makeSprites();
          makeButtons();
          showMenu();
        };
        const loads = [400, 600].map((wt) => (document.fonts ? document.fonts.load(fontOf(wt, 24)).catch(() => null) : null));
        Promise.all(loads).then(go, go);
        later(go, 700);
      }

      function layout(w, h) {
        W = w;
        H = h;
        BL.x = 92;
        BL.y = H - 88;
        BR.x = 222;
        BR.y = H - 88;
        BJ.x = W - 108;
        BJ.y = H - 104;
        if (phase === 'boot') {
          boot();
          return;
        }
        if (phase === 'play') {
          const old = vis;
          vis = buildVisuals(L);
          vis.plat = new Map();
          freeVisuals(old);
          flakes.length = 0;
          updateCamera(true);
          invalidate();
        } else showMenu();
      }

      const fit = kit.fitCanvas(el, (w, h) => layout(w, h));
      g = fit.ctx;
      const canvas = fit.canvas;
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('contextmenu', preventMenu);
      window.addEventListener('keydown', onKey);
      window.addEventListener('keyup', onKey);
      document.addEventListener('visibilitychange', onVisibility);
      ctx.setBusy(false);
      if (ctx.onBack) {
        ctx.onBack(() => {
          if (phase !== 'play' && phase !== 'done') return false;
          sound.ui.back();
          showMenu();
          return true;
        });
      }

      if (debug) {
        window.__platform = {
          get phase() {
            return phase;
          },
          get hero() {
            return hero;
          },
          get level() {
            return L;
          },
          get cam() {
            return cam;
          },
          get stats() {
            return stats;
          },
          get applesGot() {
            return applesGot;
          },
          get figsGot() {
            return figsGot;
          },
          get respawn() {
            return respawn;
          },
          get rolling() {
            return rolling;
          },
          get result() {
            return result;
          },
          get card() {
            return card;
          },
          get menu() {
            return menu;
          },
          tile: (c, r) => tileAt(L, c, r),
          startLevel,
          figCounts,
        };
      }

      return () => {
        disposed = true;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('contextmenu', preventMenu);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('keyup', onKey);
        document.removeEventListener('visibilitychange', onVisibility);
        touches.clear();
        if (outNode) {
          try {
            outNode.disconnect();
            echoNode.disconnect();
          } catch {
            /* already gone */
          }
          outNode = null;
          echoNode = null;
        }
        freeVisuals(vis);
        vis = null;
        freeCanvas(frozen);
        freeCanvas(scratch);
        freeCanvas(figShade);
        if (menu) {
          freeCanvas(menu.bg.img);
          for (const c of menu.cards) freeCanvas(c.s.img);
        }
        for (const v of vignettes) if (v) freeCanvas(v.img);
        if (debug) delete window.__platform;
        fit.dispose();
        ctx.setBusy(false);
        W = 0;
      };
    },
  });
})();

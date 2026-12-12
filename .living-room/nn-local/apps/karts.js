/*
 * Turbo Karts, for the living-room catalog (Raspberry Pi touchscreen, 1024x600).
 *
 * An original top-down kart racer: you and five computer rivals, all animal
 * drivers, three laps on one of three tracks with a Bosnian flavour. Gift
 * boxes hold power-ups that never hurt anyone (a turbo, a bubble shield, a
 * honey puddle, a magnet); drifting charges a mini-turbo, ramps jump and boost
 * pads push. The map stays still with north up and your kart turns on it;
 * tall things (trees, houses, the minaret) lean away from the middle of the
 * screen for a little 3D.
 *
 * Built for the Pi: a track is painted once into an offscreen canvas and only
 * its visible part is copied each frame; karts, heads, gifts and trees are
 * sprites painted once; the race runs on a fixed 60 steps a second; the
 * animation loop runs only while racing or while something moves, and stops
 * when the page is hidden. Flat colours and crisp edges, no glows. Everything
 * is drawn and every sound is made here; nothing is loaded.
 */
(() => {
  'use strict';

  // ----------------------------------------------------------- basics --

  const TAU = Math.PI * 2;
  const STEP = 1 / 60;
  const LAPS = 3;
  const DS = 8; // centreline sample spacing, world units
  const KR = 14; // kart radius
  const HC = 1000; // camera height in screen pixels, for the lean of tall things
  const SPR = 2; // sprite pixels per world unit
  const MARGIN = 520; // world space around a track
  const SPIN_TIME = 0.9;
  const CH1 = 0.6; // drift charge for the blue mini-turbo
  const CH2 = 1.35; // and for the orange one
  const PLAYER_SLOT = 3;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  function wrapA(a) {
    a = (a + Math.PI) % TAU;
    if (a < 0) a += TAU;
    return a - Math.PI;
  }
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function rgbOf(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  /** Mixes two #rrggbb colours; returns a hex colour so it can be mixed again. */
  function mixHex(a, b, t) {
    const A = rgbOf(a);
    const B = rgbOf(b);
    let out = '#';
    for (let i = 0; i < 3; i++) out += Math.round(A[i] + (B[i] - A[i]) * t).toString(16).padStart(2, '0');
    return out;
  }
  const shade = (hex, t) => (t >= 0 ? mixHex(hex, '#ffffff', t) : mixHex(hex, '#000000', -t));
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  function fmtTime(t) {
    if (!Number.isFinite(t) || t < 0) return '-:--.-';
    const tenths = Math.floor(t * 10 + 1e-6);
    const m = Math.floor(tenths / 600);
    const s = Math.floor((tenths % 600) / 10);
    return `${m}:${s < 10 ? '0' : ''}${s}.${tenths % 10}`;
  }
  const ordinal = (n) => `${n}.`;
  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
  }
  function poly(g, pts) {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
  }

  // ------------------------------------------------------------- data --

  const DRIVERS = [
    { id: 'fox', name: 'Lisica', kart: '#ef4444' },
    { id: 'bear', name: 'Medo', kart: '#3b82f6' },
    { id: 'owl', name: 'Sova', kart: '#8b5cf6' },
    { id: 'cat', name: 'Maca', kart: '#ec4899' },
    { id: 'rabbit', name: 'Zeko', kart: '#22c55e' },
    { id: 'hedgehog', name: 'Ježić', kart: '#f59e0b' },
  ];
  const ITEMS = ['turbo', 'shield', 'honey', 'magnet'];
  const ITEM_NAME = { turbo: 'Turbo', shield: 'Mjehurić', honey: 'Med', magnet: 'Magnet' };
  const DIFFS = {
    easy: { name: 'Lagano', top: 345, ai: 0.82, ahead: 0.72, behind: 1.0, assist: true, aiItems: 0.5, honey: false },
    normal: { name: 'Srednje', top: 385, ai: 0.94, ahead: 0.86, behind: 1.06, assist: false, aiItems: 1, honey: true },
    fast: { name: 'Brzo', top: 440, ai: 1.0, ahead: 0.93, behind: 1.1, assist: false, aiItems: 1.4, honey: true },
  };
  const DIFF_IDS = ['easy', 'normal', 'fast'];
  const GIFT_COLORS = [
    ['#14b8a6', '#fde047'],
    ['#ec4899', '#ffffff'],
    ['#8b5cf6', '#fde047'],
  ];
  const TIPS = [
    'Drži DRIFT dok skrećeš, pa pusti za ubrzanje',
    'Prođi kroz poklon i dobit ćeš iznenađenje',
    'Plave strelice na stazi te ubrzaju',
    'Med je ljepljiv: zaobiđi ga',
    'Mjehurić te čuva pet sekundi',
  ];

  const THEMES = {
    town: {
      base: '#94b060', patch: '#a4bd70', road: '#b4a996', edge: '#7a7062', off: '#cdb894',
      wall: '#9a8f80', wallDark: '#5e554b', joint: [4, 18], kerb: '#dc2626',
      water: '#2a9d9a', water2: '#46b8b1', bank: '#bdb19c', bank2: '#9d917c', shadow: 'rgba(40, 50, 20, 0.22)',
      dust: '#d9c9a5', mini: '#efe6d4', miniWall: '#5e554b', thumb: '#7f9c50',
    },
    river: {
      base: '#5fa84a', patch: '#6fb655', road: '#62666e', edge: '#e5e7eb', off: '#9bc96d',
      wall: '#9a6638', wallDark: '#4e3019', joint: [5, 24], kerb: '#dc2626', line: '#f5e6b8',
      water: '#14a08a', water2: '#2fbfa2', bank: '#cdbf92', bank2: '#7fb356', shadow: 'rgba(20, 50, 20, 0.24)',
      dust: '#c9bd92', mini: '#e5e7eb', miniWall: '#3f2a17', thumb: '#4f9a3e',
    },
    snow: {
      base: '#e9f0f8', patch: '#f6f9fd', road: '#b3c4d6', edge: '#8ea3ba', off: '#f8fbfe',
      wall: '#dfe9f4', wallDark: '#9fb3c9', joint: null, kerb: '#2563eb', fence: '#f97316',
      water: '#bfe3f5', water2: '#d8eef9', bank: '#ffffff', bank2: '#cfe0ef', shadow: 'rgba(60, 90, 140, 0.2)',
      dust: '#ffffff', mini: '#dbe6f2', miniWall: '#5b6f86', thumb: '#d7e3ef',
    },
  };

  const arc = (cx, cy, r, degs) => degs.map((d) => [cx + r * Math.cos((d * Math.PI) / 180), cy + r * Math.sin((d * Math.PI) / 180)]);

  /**
   * Tracks in design coordinates (y down, clockwise). Features sit at "knot"
   * positions: 3.5 is halfway between control points 3 and 4.
   */
  const TRACKS = [
    {
      id: 'oldtown',
      name: 'Čaršijska staza',
      blurb: 'Kaldrma, kameni most i munara',
      theme: 'town',
      seed: 11,
      half: 92,
      margin: 34,
      pts: [
        [520, 320], [1000, 290], [1500, 320], [1900, 420], [2150, 640], [2200, 900],
        [2080, 1080], [2200, 1250], [2080, 1420], [1800, 1560], [1400, 1600], [1000, 1600],
        [650, 1560], [420, 1420], [330, 1180], [450, 960], [380, 740], [300, 520], [360, 380],
      ],
      boosts: [[1.3, 0.25], [10.4, -0.3], [17.4, 0]],
      gifts: [2.5, 8.7, 14.5],
      ramps: [],
      river: { pts: [[1150, 1200], [1120, 1400], [1065, 1600], [1010, 1800], [980, 2100], [960, 2500]], w: 120 },
      spring: [1150, 1172, 92],
      landmarks: { mosque: [1590, 1225], minaret: [1755, 1135], kiosk: [1640, 650] },
    },
    {
      id: 'una',
      name: 'Uz rijeku Unu',
      blurb: 'Slapovi i drveni most',
      theme: 'river',
      seed: 23,
      half: 96,
      margin: 34,
      pts: [
        [500, 420], [950, 330], [1400, 380], [1850, 330], [2250, 430], [2420, 700], [2250, 950],
        [2380, 1200], [2200, 1420], [1850, 1500], [1400, 1460], [950, 1520], [550, 1480], [300, 1300],
        [250, 1000], [420, 780], [300, 580],
      ],
      boosts: [[3.5, 0], [9.6, 0.3], [15.4, -0.2]],
      gifts: [5.0, 11.3, 14.6],
      ramps: [],
      creek: { pts: [[1520, -300], [1500, 100], [1470, 380], [1440, 700], [1360, 1000], [1320, 1250], [1300, 1470], [1290, 1800]], w: 72 },
      una: { pts: [[-500, 1830], [300, 1800], [1100, 1840], [1900, 1800], [2700, 1840], [3500, 1810]], w: 250 },
    },
    {
      id: 'snow',
      name: 'Snježni vrh',
      blurb: 'Borovi, serpentine i veliki skok',
      theme: 'snow',
      seed: 37,
      half: 96,
      margin: 34,
      pts: [
        [600, 320], [1100, 270], [1600, 330], [2000, 300], [2330, 430], [2450, 720], [2430, 1000],
        [2400, 1280], [2230, 1540], [1850, 1650], [1450, 1580], [1050, 1650], [700, 1630], [470, 1610],
        ...arc(470, 1440, 170, [135, 180, 225]),
        [470, 1270], [700, 1270], [930, 1270],
        ...arc(930, 1100, 170, [45, 0, -45]),
        [930, 930], [700, 930], [480, 930], [350, 850], [300, 650], [360, 450],
      ],
      boosts: [[1.5, 0], [8.4, -0.3], [24.3, 0.2]],
      gifts: [3.2, 10.6, 18.2],
      ramps: [6.4],
      lake: [1680, 1100, 330, 210],
    },
  ];

  // --------------------------------------------------------- geometry --

  function smoothRing(src, r) {
    const n = src.length;
    const out = new Float32Array(n);
    let acc = 0;
    for (let o = -r; o <= r; o++) acc += src[(o + n) % n];
    for (let i = 0; i < n; i++) {
      out[i] = acc / (2 * r + 1);
      acc += src[(i + r + 1) % n] - src[(i - r + n) % n];
    }
    return out;
  }

  /** The closed centreline: a Catmull-Rom spline resampled every DS units. */
  function buildGeo(def) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of def.pts) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const ox = MARGIN - minX;
    const oy = MARGIN - minY;
    const P = def.pts.map(([x, y]) => [x + ox, y + oy]);
    const n = P.length;
    const SUB = 32;
    const dx = [];
    const dy = [];
    const knotIdx = [];
    for (let i = 0; i < n; i++) {
      knotIdx.push(dx.length);
      const p0 = P[(i - 1 + n) % n];
      const p1 = P[i];
      const p2 = P[(i + 1) % n];
      const p3 = P[(i + 2) % n];
      for (let k = 0; k < SUB; k++) {
        const t = k / SUB;
        const t2 = t * t;
        const t3 = t2 * t;
        for (let a = 0; a < 2; a++) {
          const v = 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3);
          (a ? dy : dx).push(v);
        }
      }
    }
    const m = dx.length;
    const cum = new Float64Array(m + 1);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      cum[i + 1] = cum[i] + Math.hypot(dx[j] - dx[i], dy[j] - dy[i]);
    }
    const L = cum[m];
    const N = Math.round(L / DS);
    const ds = L / N;
    const cx = new Float32Array(N);
    const cy = new Float32Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = i * ds;
      while (j < m - 1 && cum[j + 1] < s) j++;
      const f = (s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
      const j2 = (j + 1) % m;
      cx[i] = dx[j] + (dx[j2] - dx[j]) * f;
      cy[i] = dy[j] + (dy[j2] - dy[j]) * f;
    }
    const tx = new Float32Array(N);
    const ty = new Float32Array(N);
    const nx = new Float32Array(N);
    const ny = new Float32Array(N);
    const ang = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N;
      const b = (i + 1) % N;
      let ux = cx[b] - cx[a];
      let uy = cy[b] - cy[a];
      const len = Math.hypot(ux, uy) || 1;
      ux /= len;
      uy /= len;
      tx[i] = ux;
      ty[i] = uy;
      nx[i] = -uy; // the right-hand side of the direction of travel
      ny[i] = ux;
      ang[i] = Math.atan2(uy, ux);
    }
    const k = new Float32Array(N);
    for (let i = 0; i < N; i++) k[i] = wrapA(ang[(i + 1) % N] - ang[(i - 1 + N) % N]) / (2 * ds);
    const ks = smoothRing(k, 5);
    const raw = new Float32Array(N);
    for (let i = 0; i < N; i++) raw[i] = clamp(ks[i] * 170, -1, 1);
    const line = smoothRing(raw, 22); // where the computer karts like to be: inside of a bend
    return {
      N, ds, L, cx, cy, tx, ty, nx, ny, ang, ks, line, ox, oy,
      knotS: knotIdx.map((i) => cum[i]),
      worldW: Math.ceil(maxX - minX + 2 * MARGIN),
      worldH: Math.ceil(maxY - minY + 2 * MARGIN),
    };
  }

  const idxAt = (geo, s) => Math.floor((((s % geo.L) + geo.L) % geo.L) / geo.ds) % geo.N;
  function knotToS(geo, f) {
    const n = geo.knotS.length;
    const i = Math.floor(f) % n;
    const t = f - Math.floor(f);
    const a = geo.knotS[i];
    const b = i + 1 < n ? geo.knotS[i + 1] : geo.L;
    return (a + (b - a) * t) % geo.L;
  }
  function distPoly(pts, x, y) {
    let best = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const vx = bx - ax;
      const vy = by - ay;
      const t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1);
      best = Math.min(best, Math.hypot(ax + vx * t - x, ay + vy * t - y));
    }
    return best;
  }
  /** A smooth polyline through points (for rivers), sampled every ~12 units. */
  function smoothLine(pts) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(n - 1, i + 2)];
      const steps = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 12));
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const t2 = t * t;
        const t3 = t2 * t;
        const v = (a) => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3);
        out.push([v(0), v(1)]);
      }
    }
    out.push(pts[n - 1]);
    return out;
  }

  // ------------------------------------------------------------ track --

  /** Everything about a track that is not paint: features, props, distances. */
  function buildTrack(def) {
    const geo = buildGeo(def);
    const T = {
      def, geo, half: def.half, margin: def.margin, wallT: 12,
      themeId: def.theme, theme: THEMES[def.theme],
      boosts: [], gifts: [], ramps: [], fords: [], bridges: [], waters: [], props: [], plazas: [],
      lake: null, spring: null, slots: [],
    };
    const sh = (p) => [p[0] + geo.ox, p[1] + geo.oy];
    const wallEdge = T.half + T.margin + T.wallT;
    T.wallEdge = wallEdge;

    // A grid of centreline samples for quick distance questions.
    const CELL = 64;
    const gw = Math.ceil(geo.worldW / CELL) + 1;
    const gh = Math.ceil(geo.worldH / CELL) + 1;
    const grid = new Map();
    for (let i = 0; i < geo.N; i++) {
      const key = Math.floor(geo.cx[i] / CELL) + Math.floor(geo.cy[i] / CELL) * gw;
      let a = grid.get(key);
      if (!a) grid.set(key, (a = []));
      a.push(i);
    }
    T.trackDist = (x, y, maxR = 320) => {
      const r = Math.ceil(maxR / CELL);
      const gx = Math.floor(x / CELL);
      const gy = Math.floor(y / CELL);
      let best = maxR * maxR;
      for (let j = Math.max(0, gy - r); j <= Math.min(gh, gy + r); j++) {
        for (let i = Math.max(0, gx - r); i <= Math.min(gw - 1, gx + r); i++) {
          const a = grid.get(i + j * gw);
          if (!a) continue;
          for (const k of a) {
            const ddx = geo.cx[k] - x;
            const ddy = geo.cy[k] - y;
            const d2 = ddx * ddx + ddy * ddy;
            if (d2 < best) best = d2;
          }
        }
      }
      return Math.sqrt(best);
    };

    if (def.river) T.waters.push({ kind: 'river', w: def.river.w, pts: smoothLine(def.river.pts.map(sh)) });
    if (def.una) T.waters.push({ kind: 'una', w: def.una.w, pts: smoothLine(def.una.pts.map(sh)) });
    if (def.creek) T.waters.push({ kind: 'creek', w: def.creek.w, pts: smoothLine(def.creek.pts.map(sh)) });
    if (def.spring) {
      const [x, y] = sh(def.spring);
      T.spring = { x, y, r: def.spring[2] };
    }
    if (def.lake) {
      const [x, y] = sh(def.lake);
      T.lake = { x, y, rx: def.lake[2], ry: def.lake[3] };
    }

    // Where the road crosses water: a stone bridge, a wooden bridge or a ford.
    for (const w of T.waters) {
      if (w.kind === 'una') continue;
      const over = new Uint8Array(geo.N);
      let any = -1;
      for (let i = 0; i < geo.N; i++) {
        over[i] = distPoly(w.pts, geo.cx[i], geo.cy[i]) < w.w / 2 + 26 ? 1 : 0;
        if (!over[i]) any = i;
      }
      if (any < 0) continue;
      const runs = [];
      let start = -1;
      for (let o = 1; o <= geo.N; o++) {
        const i = (any + o) % geo.N;
        if (over[i] && start < 0) start = o;
        if (!over[i] && start >= 0) {
          runs.push([(any + start) % geo.N, o - start]);
          start = -1;
        }
      }
      for (const [i0, len] of runs) {
        const mid = (i0 + Math.floor(len / 2)) % geo.N;
        T.bridges.push({ i0, len, mid, s: mid * geo.ds, water: w, kind: w.kind === 'river' ? 'stone' : 'wood' });
      }
    }
    if (def.creek) {
      // The crossing nearer the top of the map is a ford with a jump before it.
      const creekRuns = T.bridges.filter((b) => b.water.kind === 'creek');
      if (creekRuns.length > 1) {
        creekRuns.sort((a, b) => geo.cy[a.mid] - geo.cy[b.mid]);
        const ford = creekRuns[0];
        T.bridges.splice(T.bridges.indexOf(ford), 1);
        T.fords.push({ s: ford.s, half: (ford.len * geo.ds) / 2 + 6, i0: ford.i0, len: ford.len, mid: ford.mid, water: ford.water });
        T.ramps.push({ s: (ford.s - (ford.len * geo.ds) / 2 - 95 + geo.L) % geo.L, kind: 'wood' });
      }
    }
    for (const b of T.bridges) if (b.kind === 'stone') T.ramps.push({ s: b.s, kind: 'hump' });
    for (const f of def.ramps || []) T.ramps.push({ s: knotToS(geo, f), kind: def.theme === 'snow' ? 'snow' : 'wood' });
    for (const r of T.ramps) r.i = idxAt(geo, r.s);

    for (const [f, lat] of def.boosts) {
      const s = knotToS(geo, f);
      const i = idxAt(geo, s);
      T.boosts.push({ s, i, x: geo.cx[i] + geo.nx[i] * lat * T.half, y: geo.cy[i] + geo.ny[i] * lat * T.half, tx: geo.tx[i], ty: geo.ty[i] });
    }
    let gv = 0;
    for (const f of def.gifts) {
      const s = knotToS(geo, f);
      const i = idxAt(geo, s);
      const boxes = [-0.6, -0.2, 0.2, 0.6].map((l) => ({
        x: geo.cx[i] + geo.nx[i] * l * T.half,
        y: geo.cy[i] + geo.ny[i] * l * T.half,
        alive: true,
        t: 0,
        v: gv++ % GIFT_COLORS.length,
      }));
      T.gifts.push({ s, i, boxes });
    }

    // Starting grid: two columns, behind the line.
    for (let n = 0; n < 6; n++) {
      const row = Math.floor(n / 2);
      const col = n % 2;
      T.slots.push({ s: geo.L - 60 - row * 64 - col * 26, lat: (col ? 1 : -1) * T.half * 0.42 });
    }

    decorate(T, sh);
    return T;
  }

  /** Houses, trees, the minaret and the rest, placed clear of road and water. */
  function decorate(T, sh) {
    const { geo, def } = T;
    const rand = rng(def.seed);
    const wallEdge = T.wallEdge;
    const taken = [];
    const free = (x, y, r, rt = r) => {
      if (x < 30 || y < 30 || x > geo.worldW - 30 || y > geo.worldH - 30) return false;
      if (T.trackDist(x, y, wallEdge + rt + 40) < wallEdge + rt + 6) return false;
      for (const w of T.waters) if (distPoly(w.pts, x, y) < w.w / 2 + 12 + r * 0.8) return false;
      if (T.spring && Math.hypot(x - T.spring.x, y - T.spring.y) < T.spring.r + r + 14) return false;
      if (T.lake && ((x - T.lake.x) / (T.lake.rx + r + 24)) ** 2 + ((y - T.lake.y) / (T.lake.ry + r + 24)) ** 2 < 1) return false;
      for (const t of taken) {
        const ddx = t.x - x;
        const ddy = t.y - y;
        const rr2 = t.r + r;
        if (ddx * ddx + ddy * ddy < rr2 * rr2) return false;
      }
      return true;
    };
    const take = (x, y, r) => taken.push({ x, y, r });
    const P = T.props;
    const scatter = (count, tries, make) => {
      let made = 0;
      for (let n = 0; n < tries && made < count; n++) {
        const x = 40 + rand() * (geo.worldW - 80);
        const y = 40 + rand() * (geo.worldH - 80);
        if (make(x, y)) made++;
      }
    };
    const tree = (x, y, kind) => {
      const r = kind === 'pine' ? 20 + rand() * 10 : 24 + rand() * 12;
      if (!free(x, y, r)) return false;
      take(x, y, r);
      if (kind === 'pine') P.push({ k: 'pine', x, y, r, h: 60 + rand() * 36, v: 0 });
      else P.push({ k: 'tree', x, y, r, h: 46 + rand() * 26, v: Math.floor(rand() * 4) });
      return true;
    };
    const streetHouses = (walls, roofs, chance) => {
      for (let i = 0; i < geo.N; i += 12) {
        for (const side of [-1, 1]) {
          if (rand() > chance) continue;
          const w = 62 + rand() * 34;
          const d = 50 + rand() * 22;
          const h = 30 + rand() * 16;
          const off = wallEdge + 24 + d / 2 + rand() * 26;
          const x = geo.cx[i] + geo.nx[i] * side * off;
          const y = geo.cy[i] + geo.ny[i] * side * off;
          const r = (Math.hypot(w, d) / 2) * 0.8;
          if (!free(x, y, r, d / 2 + 12)) continue;
          take(x, y, r);
          P.push({ k: 'house', x, y, w, d, a: geo.ang[i], h, wall: walls[Math.floor(rand() * walls.length)], roof: Math.floor(rand() * roofs) });
        }
      }
    };
    const looseHouse = (x, y, walls, roofs, w0 = 64, roofKind = 0) => {
      const w = w0 + rand() * 30;
      const d = 50 + rand() * 20;
      const r = (Math.hypot(w, d) / 2) * 0.85;
      if (!free(x, y, r)) return false;
      take(x, y, r);
      P.push({ k: 'house', x, y, w, d, a: rand() * Math.PI, h: 30 + rand() * 14, wall: walls[Math.floor(rand() * walls.length)], roof: roofKind || Math.floor(rand() * roofs) });
      return true;
    };

    if (def.theme === 'town') {
      const L = def.landmarks;
      const [kx, ky] = sh(L.kiosk);
      T.plazas.push({ x: kx, y: ky, r: 112 });
      take(kx, ky, 120);
      P.push({ k: 'kiosk', x: kx, y: ky, r: 30, h: 44 });
      const [mx, my] = sh(L.mosque);
      const [nx, ny] = sh(L.minaret);
      T.plazas.push({ x: (mx + nx) / 2, y: (my + ny) / 2, r: 175 });
      take((mx + nx) / 2, (my + ny) / 2, 185);
      P.push({ k: 'mosque', x: mx, y: my, w: 140, d: 118, a: 0.05, h: 38, dome: 46 });
      P.push({ k: 'minaret', x: nx, y: ny, r: 12, h: 215 });
      const walls = ['#f4efe4', '#efe3c8', '#f7f3ea', '#e9d8b4', '#f2e6d0'];
      streetHouses(walls, 3, 0.72);
      scatter(46, 900, (x, y) => looseHouse(x, y, walls, 3));
      scatter(60, 900, (x, y) => tree(x, y, 'tree'));
    } else if (def.theme === 'river') {
      // Two little watermills on the creek, as on the Una.
      const creek = T.waters.find((w) => w.kind === 'creek');
      if (creek) {
        let mills = 0;
        for (let i = Math.floor(creek.pts.length * 0.3); i < creek.pts.length * 0.75 && mills < 2; i += 6) {
          const [ax, ay] = creek.pts[i];
          const [bx, by] = creek.pts[Math.min(creek.pts.length - 1, i + 1)];
          const len = Math.hypot(bx - ax, by - ay) || 1;
          const side = mills ? 1 : -1;
          const x = ax + (-(by - ay) / len) * side * (creek.w / 2 + 34);
          const y = ay + ((bx - ax) / len) * side * (creek.w / 2 + 34);
          const w = 54;
          const d = 46;
          if (T.trackDist(x, y) < wallEdge + 50) continue;
          P.push({ k: 'house', x, y, w, d, a: Math.atan2(by - ay, bx - ax), h: 30, wall: '#a87444', roof: 0 });
          take(x, y, 38);
          mills++;
          i += 30;
        }
      }
      scatter(5, 400, (x, y) => looseHouse(x, y, ['#b98552', '#a8743f', '#c49563'], 2, 56));
      scatter(150, 2600, (x, y) => tree(x, y, rand() < 0.18 ? 'pine' : 'tree'));
    } else {
      scatter(3, 400, (x, y) => looseHouse(x, y, ['#a8743f', '#b98552'], 1, 56));
      // Snowmen near the road, where they are seen.
      let men = 0;
      for (let i = 40; i < geo.N && men < 5; i += Math.floor(geo.N / 6)) {
        const side = men % 2 ? 1 : -1;
        const off = wallEdge + 34;
        const x = geo.cx[i] + geo.nx[i] * side * off;
        const y = geo.cy[i] + geo.ny[i] * side * off;
        if (!free(x, y, 18)) continue;
        take(x, y, 18);
        P.push({ k: 'snowman', x, y, h: 50 });
        men++;
      }
      scatter(170, 3200, (x, y) => tree(x, y, 'pine'));
    }

    // The start gantry spans the road at the line.
    const e = wallEdge - 6;
    P.push({ k: 'gantry', ax: geo.cx[0] - geo.nx[0] * e, ay: geo.cy[0] - geo.ny[0] * e, bx: geo.cx[0] + geo.nx[0] * e, by: geo.cy[0] + geo.ny[0] * e, x: geo.cx[0], y: geo.cy[0], h: 84 });
    P.sort((a, b) => a.h - b.h);
    T.taken = taken;
  }

  // --------------------------------------------------------- sprites --

  /** A canvas painted in world units with its origin at (ox, oy). */
  function sprite(w, h, ox, oy, draw) {
    const c = makeCanvas(w * SPR, h * SPR);
    const g = c.getContext('2d');
    g.scale(SPR, SPR);
    g.translate(ox, oy);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    draw(g);
    return { c, w, h, ox, oy };
  }

  /** A cute animal head, facing us or seen from behind, with a scarf in the kart's colour. */
  function drawAnimal(g, id, r, back, collar) {
    const ink = '#2d1c14';
    const lw = Math.max(0.8, r * 0.08);
    g.lineWidth = lw;
    const shapeFill = (fill, stroke) => {
      if (fill) {
        g.fillStyle = fill;
        g.fill();
      }
      if (stroke) {
        g.strokeStyle = stroke;
        g.stroke();
      }
    };
    const ell = (x, y, rx, ry, fill, stroke = ink, rot = 0) => {
      g.beginPath();
      g.ellipse(x * r, y * r, rx * r, ry * r, rot, 0, TAU);
      shapeFill(fill, stroke);
    };
    const tri = (a, b, c, fill, stroke = ink) => {
      g.beginPath();
      g.moveTo(a[0] * r, a[1] * r);
      g.lineTo(b[0] * r, b[1] * r);
      g.lineTo(c[0] * r, c[1] * r);
      g.closePath();
      shapeFill(fill, stroke);
    };
    const eyes = (y, dx, size = 1) => {
      for (const s of [-1, 1]) {
        ell(s * dx, y, 0.13 * size, 0.16 * size, '#1b1410', null);
        ell(s * dx - 0.04 * size, y - 0.06 * size, 0.05 * size, 0.05 * size, '#ffffff', null);
      }
    };
    const blush = (y, dx) => {
      for (const s of [-1, 1]) ell(s * dx, y, 0.15, 0.09, '#f9a8b8', null);
    };
    // scarf
    ell(0, 0.92, 0.8, 0.3, collar);
    ell(-0.3, 0.86, 0.2, 0.07, shade(collar, 0.45), null);
    switch (id) {
      case 'fox': {
        const fur = '#f0883a';
        const cream = '#fff3e2';
        for (const s of [-1, 1]) {
          tri([s * 0.95, -0.2], [s * 1.0, -1.38], [s * 0.15, -0.78], fur);
          if (!back) tri([s * 0.8, -0.42], [s * 0.9, -1.08], [s * 0.4, -0.76], cream, null);
          tri([s * 1.0, -1.38], [s * 0.965, -1.02], [s * 0.72, -1.16], '#4a2615', null);
        }
        ell(0, 0, 1.06, 0.92, fur);
        if (!back) {
          g.beginPath();
          g.moveTo(-1.0 * r, 0.08 * r);
          g.quadraticCurveTo(-0.45 * r, 0.05 * r, 0, 0.38 * r);
          g.quadraticCurveTo(0.45 * r, 0.05 * r, 1.0 * r, 0.08 * r);
          g.quadraticCurveTo(0.75 * r, 0.86 * r, 0, 0.9 * r);
          g.quadraticCurveTo(-0.75 * r, 0.86 * r, -1.0 * r, 0.08 * r);
          g.closePath();
          shapeFill(cream, null);
          eyes(-0.12, 0.38);
          ell(0, 0.36, 0.15, 0.1, '#1b1410', null);
        } else {
          ell(0, 0.62, 0.42, 0.18, shade(fur, -0.12), null);
        }
        break;
      }
      case 'bear': {
        const fur = '#a0693f';
        const inner = '#e8c39c';
        for (const s of [-1, 1]) {
          ell(s * 0.74, -0.72, 0.36, 0.36, fur);
          ell(s * 0.74, -0.72, 0.19, 0.19, back ? shade(fur, -0.18) : inner, null);
        }
        ell(0, 0, 1.04, 0.96, fur);
        if (!back) {
          ell(0, 0.38, 0.5, 0.36, inner, null);
          ell(0, 0.24, 0.17, 0.12, '#2a1a12', null);
          g.beginPath();
          g.moveTo(0, 0.34 * r);
          g.lineTo(0, 0.5 * r);
          g.strokeStyle = '#2a1a12';
          g.stroke();
          eyes(-0.14, 0.4);
          blush(0.2, 0.7);
        }
        break;
      }
      case 'owl': {
        const fur = '#8d6e58';
        const face = '#efe0cb';
        for (const s of [-1, 1]) tri([s * 0.5, -0.72], [s * 1.02, -1.2], [s * 0.98, -0.42], fur);
        ell(0, 0, 1.04, 0.98, fur);
        if (!back) {
          for (const s of [-1, 1]) ell(s * 0.42, -0.02, 0.44, 0.46, face, null);
          for (const s of [-1, 1]) {
            ell(s * 0.42, -0.04, 0.25, 0.25, '#fbbf24', null);
            ell(s * 0.42, -0.04, 0.13, 0.13, '#1b1410', null);
            ell(s * 0.42 - 0.05, -0.1, 0.05, 0.05, '#ffffff', null);
          }
          tri([-0.13, 0.32], [0.13, 0.32], [0, 0.6], '#f59e0b');
        } else {
          g.strokeStyle = shade(fur, -0.3);
          for (let i = 0; i < 3; i++) {
            g.beginPath();
            g.moveTo(-0.34 * r, (-0.32 + i * 0.3) * r);
            g.lineTo(0, (-0.16 + i * 0.3) * r);
            g.lineTo(0.34 * r, (-0.32 + i * 0.3) * r);
            g.stroke();
          }
        }
        break;
      }
      case 'cat': {
        const fur = '#a3abb8';
        for (const s of [-1, 1]) {
          tri([s * 0.98, -0.18], [s * 0.84, -1.26], [s * 0.18, -0.8], fur);
          if (!back) tri([s * 0.8, -0.4], [s * 0.75, -1.0], [s * 0.4, -0.74], '#f9a8c4', null);
        }
        ell(0, 0, 1.06, 0.92, fur);
        g.strokeStyle = '#6b7280';
        g.lineWidth = lw * 1.3;
        for (const x of [-0.24, 0, 0.24]) {
          g.beginPath();
          g.moveTo(x * r, -0.86 * r);
          g.lineTo(x * 0.75 * r, (back ? -0.4 : -0.56) * r);
          g.stroke();
        }
        g.lineWidth = lw;
        if (!back) {
          for (const s of [-1, 1]) {
            ell(s * 0.4, -0.1, 0.17, 0.2, '#86efac', null);
            ell(s * 0.4, -0.1, 0.06, 0.17, '#1b1410', null);
            ell(s * 0.4 - 0.06, -0.17, 0.045, 0.045, '#ffffff', null);
          }
          tri([-0.11, 0.2], [0.11, 0.2], [0, 0.32], '#f472b6', null);
          g.strokeStyle = ink;
          g.lineWidth = lw * 0.7;
          for (const s of [-1, 1]) {
            for (const dy of [-0.08, 0.1]) {
              g.beginPath();
              g.moveTo(s * 0.34 * r, 0.36 * r);
              g.lineTo(s * 1.18 * r, (0.36 + dy * 1.4) * r);
              g.stroke();
            }
          }
          g.lineWidth = lw;
          blush(0.3, 0.64);
        }
        break;
      }
      case 'rabbit': {
        const fur = '#f6f3ee';
        for (const s of [-1, 1]) {
          ell(s * 0.36, -1.3, 0.27, 0.72, fur, ink, s * 0.12);
          if (!back) ell(s * 0.36, -1.26, 0.12, 0.52, '#f9a8c4', null, s * 0.12);
        }
        ell(0, 0, 1.0, 0.92, fur);
        if (!back) {
          eyes(-0.08, 0.38);
          ell(0, 0.27, 0.12, 0.08, '#f472b6', null);
          g.beginPath();
          g.rect(-0.1 * r, 0.37 * r, 0.2 * r, 0.17 * r);
          shapeFill('#ffffff', ink);
          g.beginPath();
          g.moveTo(0, 0.37 * r);
          g.lineTo(0, 0.54 * r);
          g.stroke();
          blush(0.3, 0.62);
        }
        break;
      }
      case 'hedgehog': {
        const spike = '#6b4a2f';
        const face = '#ecd2a8';
        g.beginPath();
        const n = back ? 22 : 15;
        const a0 = back ? 0 : Math.PI * 0.86;
        const a1 = back ? TAU : Math.PI * 2.14;
        for (let i = 0; i <= n; i++) {
          const a = a0 + ((a1 - a0) * i) / n;
          const rad = i % 2 ? 1.42 : 0.98;
          const x = Math.cos(a) * rad * r;
          const y = Math.sin(a) * rad * r - 0.08 * r;
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.closePath();
        shapeFill(spike, ink);
        if (!back) {
          for (const s of [-1, 1]) ell(s * 0.7, -0.5, 0.17, 0.17, face);
          ell(0, 0.1, 0.88, 0.8, face);
          eyes(-0.05, 0.34);
          ell(0, 0.4, 0.16, 0.12, '#1b1410', null);
          blush(0.3, 0.58);
        } else {
          ell(0, 0.02, 0.9, 0.82, shade(spike, 0.12), null);
          g.strokeStyle = shade(spike, -0.35);
          for (let i = 0; i < 7; i++) {
            const x = (-0.6 + i * 0.2) * r;
            g.beginPath();
            g.moveTo(x, -0.5 * r);
            g.lineTo(x + 0.08 * r, -0.2 * r);
            g.stroke();
          }
        }
        break;
      }
      default:
        ell(0, 0, 1, 1, '#cccccc');
    }
  }

  function headSprite(d, back, r) {
    return sprite(4.4 * r, 4.9 * r, 2.2 * r, 2.85 * r, (g) => drawAnimal(g, d.id, r, back, d.kart));
  }

  function drawItemIcon(g, kind, r) {
    g.lineJoin = 'round';
    g.lineCap = 'round';
    if (kind === 'turbo') {
      const flame = (s, dy, col) => {
        g.beginPath();
        g.moveTo(0, (-1.0 * s + dy) * r);
        g.bezierCurveTo(0.55 * s * r, (-0.45 * s + dy) * r, 0.78 * s * r, (0.25 * s + dy) * r, 0.46 * s * r, (0.62 * s + dy) * r);
        g.quadraticCurveTo(0, (0.95 * s + dy) * r, -0.46 * s * r, (0.62 * s + dy) * r);
        g.bezierCurveTo(-0.78 * s * r, (0.25 * s + dy) * r, -0.55 * s * r, (-0.45 * s + dy) * r, 0, (-1.0 * s + dy) * r);
        g.fillStyle = col;
        g.fill();
      };
      flame(1, 0, '#dc2626');
      flame(0.72, 0.22, '#f97316');
      flame(0.44, 0.44, '#fde047');
      g.lineWidth = r * 0.08;
      g.strokeStyle = '#7f1d1d';
      flame(1, 0, null);
      g.stroke();
    } else if (kind === 'shield') {
      g.beginPath();
      g.arc(0, 0, r * 0.9, 0, TAU);
      g.fillStyle = '#7dd3fc';
      g.fill();
      g.beginPath();
      g.arc(r * 0.12, r * 0.12, r * 0.7, 0, TAU);
      g.fillStyle = '#38bdf8';
      g.fill();
      g.lineWidth = r * 0.1;
      g.strokeStyle = '#0c4a6e';
      g.beginPath();
      g.arc(0, 0, r * 0.9, 0, TAU);
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.lineWidth = r * 0.14;
      g.beginPath();
      g.arc(0, 0, r * 0.62, Math.PI * 1.1, Math.PI * 1.45);
      g.stroke();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(r * 0.36, -r * 0.42, r * 0.08, 0, TAU);
      g.fill();
    } else if (kind === 'honey') {
      g.beginPath();
      g.moveTo(0, -r);
      g.bezierCurveTo(0.35 * r, -0.5 * r, 0.82 * r, -0.05 * r, 0.82 * r, 0.3 * r);
      g.arc(0, 0.3 * r, 0.82 * r, 0, Math.PI);
      g.bezierCurveTo(-0.82 * r, -0.05 * r, -0.35 * r, -0.5 * r, 0, -r);
      g.closePath();
      g.fillStyle = '#f59e0b';
      g.fill();
      g.lineWidth = r * 0.09;
      g.strokeStyle = '#78350f';
      g.stroke();
      // honeycomb cell
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + Math.PI / 6;
        const x = Math.cos(a) * r * 0.32;
        const y = 0.32 * r + Math.sin(a) * r * 0.32;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fillStyle = '#fcd34d';
      g.fill();
      g.fillStyle = '#fffbeb';
      g.beginPath();
      g.ellipse(-0.36 * r, 0.02 * r, 0.1 * r, 0.2 * r, 0.4, 0, TAU);
      g.fill();
    } else if (kind === 'magnet') {
      const path = () => {
        g.beginPath();
        g.moveTo(-0.55 * r, -0.62 * r);
        g.lineTo(-0.55 * r, 0.05 * r);
        g.arc(0, 0.05 * r, 0.55 * r, Math.PI, 0, true);
        g.lineTo(0.55 * r, -0.62 * r);
      };
      g.lineCap = 'butt';
      path();
      g.lineWidth = r * 0.52;
      g.strokeStyle = '#7f1d1d';
      g.stroke();
      path();
      g.lineWidth = r * 0.36;
      g.strokeStyle = '#ef4444';
      g.stroke();
      for (const s of [-1, 1]) {
        g.fillStyle = '#7f1d1d';
        g.fillRect(s * 0.55 * r - 0.26 * r, -0.98 * r, 0.52 * r, 0.4 * r);
        g.fillStyle = '#e5e7eb';
        g.fillRect(s * 0.55 * r - 0.18 * r, -0.92 * r, 0.36 * r, 0.3 * r);
      }
      g.lineCap = 'round';
    }
  }

  function kartBody(color) {
    return sprite(48, 36, 24, 18, (g) => {
      const dark = shade(color, -0.45);
      const mid = shade(color, -0.2);
      const light = shade(color, 0.3);
      g.fillStyle = mid;
      rr(g, -6, -13, 13, 26, 4);
      g.fill();
      g.beginPath();
      g.moveTo(-16, -9);
      g.quadraticCurveTo(-18, 0, -16, 9);
      g.lineTo(2, 10.5);
      g.quadraticCurveTo(13, 10, 17.5, 5);
      g.quadraticCurveTo(20, 0, 17.5, -5);
      g.quadraticCurveTo(13, -10, 2, -10.5);
      g.closePath();
      g.fillStyle = color;
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = light;
      g.fillRect(-20, -12, 40, 6.5);
      g.restore();
      g.lineWidth = 1.4;
      g.strokeStyle = dark;
      g.stroke();
      g.fillStyle = '#ffffff';
      rr(g, 6, -2.2, 11, 4.4, 2.2);
      g.fill();
      g.strokeStyle = '#e5e7eb';
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(12, 0, 7.5, -0.95, 0.95);
      g.stroke();
      g.fillStyle = '#1f2937';
      rr(g, -12, -6.5, 13, 13, 4);
      g.fill();
      g.strokeStyle = '#0f172a';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(3, -4);
      g.lineTo(3, 4);
      g.stroke();
      g.fillStyle = dark;
      rr(g, -19.5, -11.5, 4.5, 23, 1.5);
      g.fill();
      g.fillStyle = color;
      rr(g, -19, -10, 2, 20, 1);
      g.fill();
      g.fillStyle = '#9ca3af';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(-17, s * 5.5, 2, 0, TAU);
        g.fill();
      }
    });
  }

  function giftSprite(body, ribbon) {
    return sprite(44, 48, 22, 28, (g) => {
      const dark = shade(body, -0.35);
      const light = shade(body, 0.28);
      const rdark = shade(ribbon, -0.3);
      g.lineWidth = 1.3;
      // front face
      g.fillStyle = body;
      rr(g, -13, -4, 26, 19, 2.5);
      g.fill();
      // top face
      poly(g, [[-13, -4], [13, -4], [9, -11], [-9, -11]]);
      g.fillStyle = light;
      g.fill();
      // ribbons
      g.fillStyle = ribbon;
      g.fillRect(-3, -4, 6, 19);
      poly(g, [[-3, -4], [3, -4], [2.3, -11], [-2.3, -11]]);
      g.fill();
      poly(g, [[-11.2, -6.6], [11.2, -6.6], [10.2, -8.6], [-10.2, -8.6]]);
      g.fill();
      // outline
      g.strokeStyle = dark;
      rr(g, -13, -4, 26, 19, 2.5);
      g.stroke();
      poly(g, [[-13, -4], [13, -4], [9, -11], [-9, -11]]);
      g.stroke();
      // bow
      for (const s of [-1, 1]) {
        g.beginPath();
        g.ellipse(s * 5, -13.5, 5.2, 3.2, s * 0.45, 0, TAU);
        g.fillStyle = ribbon;
        g.fill();
        g.strokeStyle = rdark;
        g.stroke();
      }
      g.beginPath();
      g.arc(0, -12, 2.4, 0, TAU);
      g.fillStyle = ribbon;
      g.fill();
      g.stroke();
      g.fillStyle = '#ffffff';
      rr(g, -10.5, -1, 3, 7, 1.5);
      g.fill();
    });
  }

  function roofSprite(base, snow) {
    return sprite(100, 70, 50, 35, (g) => {
      const hw = 50;
      const hd = 35;
      const rl = hw - hd;
      const face = (pts, col) => {
        poly(g, pts);
        g.fillStyle = col;
        g.fill();
      };
      face([[-hw, -hd], [hw, -hd], [rl, 0], [-rl, 0]], snow ? '#ffffff' : shade(base, 0.12));
      face([[-hw, hd], [hw, hd], [rl, 0], [-rl, 0]], snow ? '#cddbeb' : shade(base, -0.22));
      face([[-hw, -hd], [-rl, 0], [-hw, hd]], snow ? '#f3f7fc' : shade(base, 0.2));
      face([[hw, -hd], [rl, 0], [hw, hd]], snow ? '#dbe6f2' : shade(base, -0.1));
      g.strokeStyle = snow ? 'rgba(90, 120, 160, 0.25)' : 'rgba(0, 0, 0, 0.16)';
      g.lineWidth = 1.2;
      if (!snow) {
        for (let k = 1; k < 4; k++) {
          const y = -hd + (k * hd) / 4;
          const xw = hw - (y + hd);
          g.beginPath();
          g.moveTo(-xw, y);
          g.lineTo(xw, y);
          g.moveTo(-xw, -y);
          g.lineTo(xw, -y);
          g.stroke();
        }
      }
      g.strokeStyle = snow ? '#9fb3c9' : shade(base, -0.45);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-rl, 0);
      g.lineTo(rl, 0);
      g.moveTo(-hw, -hd);
      g.lineTo(-rl, 0);
      g.lineTo(-hw, hd);
      g.moveTo(hw, -hd);
      g.lineTo(rl, 0);
      g.lineTo(hw, hd);
      g.stroke();
      g.lineWidth = 2.4;
      g.strokeRect(-hw, -hd, hw * 2, hd * 2);
    });
  }

  function treeSprite(dark, light) {
    return sprite(80, 80, 40, 40, (g) => {
      const blob = (cx, cy, s, col) => {
        g.beginPath();
        g.arc(cx, cy, 24 * s, 0, TAU);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU + 0.3;
          g.moveTo(cx + Math.cos(a) * 19 * s + 13 * s, cy + Math.sin(a) * 19 * s);
          g.arc(cx + Math.cos(a) * 19 * s, cy + Math.sin(a) * 19 * s, 13 * s, 0, TAU);
        }
        g.fillStyle = col;
        g.fill();
      };
      blob(0, 0, 1.06, shade(dark, -0.3));
      blob(0, 0, 1, dark);
      blob(-6, -6, 0.66, light);
      g.fillStyle = shade(light, 0.25);
      for (const [x, y] of [[-12, -14], [-2, -18], [-16, -3]]) {
        g.beginPath();
        g.arc(x, y, 3.5, 0, TAU);
        g.fill();
      }
    });
  }

  function pineSprite(snow) {
    return sprite(72, 72, 36, 36, (g) => {
      const star = (R, col) => {
        g.beginPath();
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * TAU;
          const rad = i % 2 ? R * 0.66 : R;
          if (i === 0) g.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        g.closePath();
        g.fillStyle = col;
        g.fill();
      };
      star(32, '#1f4a33');
      star(30, '#2f6a46');
      g.save();
      g.beginPath();
      g.moveTo(-40, 40);
      g.lineTo(40, -40);
      g.lineTo(-40, -40);
      g.closePath();
      g.clip();
      star(30, '#3f8458');
      g.restore();
      if (snow) {
        g.save();
        g.translate(-3, -3);
        star(22, '#ffffff');
        g.restore();
        g.fillStyle = '#dbe7f3';
        g.beginPath();
        g.arc(4, 4, 6, 0, TAU);
        g.fill();
      }
    });
  }

  function ballSprite(r, extra) {
    return sprite(r * 2 + 8, r * 2 + 8, r + 4, r + 4, (g) => {
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fillStyle = '#ffffff';
      g.fill();
      g.save();
      g.clip();
      g.beginPath();
      g.arc(-r * 0.35, -r * 0.35, r * 1.05, 0, TAU);
      g.rect(-r * 3, -r * 3, r * 6, r * 6);
      g.fillStyle = '#d6e2f0';
      g.fill('evenodd');
      g.restore();
      g.lineWidth = 1.2;
      g.strokeStyle = '#9fb3c9';
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
      if (extra) extra(g, r);
    });
  }

  function domeSprite(r, col, tip) {
    return sprite(r * 2 + 6, r * 2 + 6, r + 3, r + 3, (g) => {
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fillStyle = col;
      g.fill();
      g.save();
      g.clip();
      g.beginPath();
      g.arc(-r * 0.3, -r * 0.3, r * 0.75, 0, TAU);
      g.fillStyle = shade(col, 0.22);
      g.fill();
      g.restore();
      g.lineWidth = 1.5;
      g.strokeStyle = shade(col, -0.45);
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
      // ribs
      g.strokeStyle = shade(col, -0.2);
      g.lineWidth = 1;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        g.beginPath();
        g.moveTo(Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.25);
        g.lineTo(Math.cos(a) * r * 0.96, Math.sin(a) * r * 0.96);
        g.stroke();
      }
      g.fillStyle = tip;
      g.beginPath();
      g.arc(0, 0, r * 0.16, 0, TAU);
      g.fill();
    });
  }

  function bannerSprite(font) {
    return sprite(176, 22, 88, 11, (g) => {
      g.fillStyle = '#111827';
      g.fillRect(-88, -11, 176, 22);
      for (let x = -86; x < 86; x += 8) {
        for (let y = -9; y < 9; y += 9) {
          if (((x + 86) / 8 + (y + 9) / 9) % 2 < 1) continue;
          if (x > -50 && x < 42) continue;
          g.fillStyle = '#f8fafc';
          g.fillRect(x, y, 8, 9);
        }
      }
      g.fillStyle = '#fbbf24';
      g.fillRect(-88, -11, 176, 2);
      g.fillRect(-88, 9, 176, 2);
      g.fillStyle = '#f8fafc';
      g.font = `italic 600 12px ${font}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('TURBO KARTING', -4, 1);
    });
  }

  function circleSprite(r, col, ring) {
    return sprite(r * 2 + 2, r * 2 + 2, r + 1, r + 1, (g) => {
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fillStyle = col;
      g.fill();
      if (ring) {
        g.beginPath();
        g.arc(-r * 0.2, -r * 0.2, r * 0.45, 0, TAU);
        g.fillStyle = ring;
        g.fill();
      }
    });
  }

  function sparkSprite(col, core) {
    return sprite(12, 12, 6, 6, (g) => {
      poly(g, [[0, -6], [2, 0], [0, 6], [-2, 0]]);
      g.fillStyle = col;
      g.fill();
      poly(g, [[-6, 0], [0, -2], [6, 0], [0, 2]]);
      g.fill();
      g.beginPath();
      g.arc(0, 0, 1.6, 0, TAU);
      g.fillStyle = core;
      g.fill();
    });
  }

  /** Every sprite the game draws, painted once per mount. */
  function makeSprites(font) {
    const S = {};
    S.wheels = sprite(48, 36, 24, 18, (g) => {
      for (const s of [-1, 1]) {
        g.fillStyle = '#111827';
        rr(g, -16, s * 12 - 3.4, 10.5, 6.8, 2);
        g.fill();
        g.fillStyle = '#4b5563';
        g.fillRect(-14, s * 12 - 0.6, 6.5, 1.2);
      }
    });
    S.front = sprite(12, 8, 6, 4, (g) => {
      g.fillStyle = '#111827';
      rr(g, -4.5, -2.9, 9, 5.8, 2);
      g.fill();
      g.fillStyle = '#4b5563';
      g.fillRect(-3, -0.5, 6, 1);
    });
    S.karts = DRIVERS.map((d) => kartBody(d.kart));
    S.shadow = sprite(48, 34, 24, 17, (g) => {
      g.fillStyle = 'rgba(0, 0, 0, 0.26)';
      g.beginPath();
      g.ellipse(0, 0, 21, 14, 0, 0, TAU);
      g.fill();
    });
    S.heads = DRIVERS.map((d) => ({ front: headSprite(d, false, 13), back: headSprite(d, true, 13) }));
    S.icons = {};
    for (const it of ITEMS) S.icons[it] = sprite(52, 52, 26, 26, (g) => drawItemIcon(g, it, 22));
    S.gifts = GIFT_COLORS.map(([a, b]) => giftSprite(a, b));
    S.giftOutline = sprite(44, 48, 22, 28, (g) => {
      g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      g.lineWidth = 2;
      g.setLineDash([4, 3]);
      rr(g, -13, -4, 26, 19, 2.5);
      g.stroke();
      poly(g, [[-13, -4], [13, -4], [9, -11], [-9, -11]]);
      g.stroke();
    });
    S.bubble = sprite(66, 66, 33, 33, (g) => {
      g.beginPath();
      g.arc(0, 0, 29, 0, TAU);
      g.fillStyle = 'rgba(125, 211, 252, 0.3)';
      g.fill();
      g.lineWidth = 2.2;
      g.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      g.stroke();
      g.lineWidth = 4;
      g.beginPath();
      g.arc(0, 0, 23, Math.PI * 1.05, Math.PI * 1.4);
      g.stroke();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(14, -17, 2.2, 0, TAU);
      g.fill();
    });
    S.flame = sprite(46, 24, 42, 12, (g) => {
      const tongue = (len, w, col) => {
        g.beginPath();
        g.moveTo(2, -w);
        g.quadraticCurveTo(-len * 0.45, -w * 1.1, -len, 0);
        g.quadraticCurveTo(-len * 0.45, w * 1.1, 2, w);
        g.closePath();
        g.fillStyle = col;
        g.fill();
      };
      tongue(38, 9, '#ef4444');
      tongue(27, 6.5, '#f97316');
      tongue(15, 4, '#fde047');
    });
    S.puddle = sprite(68, 68, 34, 34, (g) => {
      const blob = (r, col) => {
        g.beginPath();
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU;
          const rad = r * (i % 2 ? 0.78 : 1);
          g.moveTo(Math.cos(a) * rad + r * 0.42, Math.sin(a) * rad);
          g.arc(Math.cos(a) * rad, Math.sin(a) * rad, r * 0.42, 0, TAU);
        }
        g.moveTo(r * 0.8, 0);
        g.arc(0, 0, r * 0.8, 0, TAU);
        g.fillStyle = col;
        g.fill();
      };
      blob(24, '#b45309');
      blob(22, '#f59e0b');
      g.fillStyle = '#fcd34d';
      g.beginPath();
      g.ellipse(-6, -6, 9, 5, -0.5, 0, TAU);
      g.fill();
      g.fillStyle = '#fffbeb';
      g.beginPath();
      g.ellipse(-9, -8, 3.5, 2, -0.5, 0, TAU);
      g.arc(10, 8, 2, 0, TAU);
      g.fill();
    });
    // Particles: 0 dust, 1 blue spark, 2 orange spark, 3 red flame, 4 yellow flame,
    // 5 honey, 6 water, 7 gold star, 8 smoke, 9 white puff
    S.parts = [
      circleSprite(8, '#d9c9a5'),
      sparkSprite('#7dd3fc', '#ffffff'),
      sparkSprite('#fb923c', '#fef08a'),
      circleSprite(8, '#ef4444'),
      circleSprite(8, '#fde047'),
      circleSprite(8, '#f59e0b', '#fcd34d'),
      circleSprite(8, '#bfe9f5', '#ffffff'),
      sparkSprite('#fde047', '#ffffff'),
      circleSprite(8, '#9ca3af'),
      circleSprite(8, '#ffffff'),
    ];
    S.trees = [
      treeSprite('#3f7a34', '#5f9c45'),
      treeSprite('#356d3a', '#4f9150'),
      treeSprite('#4c8236', '#6da84a'),
      treeSprite('#2f7347', '#47975e'),
    ];
    S.pine = pineSprite(false);
    S.pineSnow = pineSprite(true);
    S.roofs = {
      town: [roofSprite('#b5532f'), roofSprite('#6e4632'), roofSprite('#8f3d26')],
      river: [roofSprite('#6b4f3a'), roofSprite('#7a5a3c')],
      snow: [roofSprite('#cddbeb', true)],
      flat: sprite(100, 70, 50, 35, (g) => {
        g.fillStyle = '#e2dccf';
        g.fillRect(-50, -35, 100, 70);
        g.strokeStyle = '#b8af9e';
        g.lineWidth = 3;
        g.strokeRect(-48.5, -33.5, 97, 67);
      }),
    };
    S.ballBig = ballSprite(14);
    S.ballMid = ballSprite(10.5, (g, r) => {
      g.fillStyle = '#dc2626';
      g.beginPath();
      g.ellipse(0, -r * 0.55, r * 0.95, r * 0.38, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#1f2937';
      for (const y of [0.1, 0.45]) {
        g.beginPath();
        g.arc(0, y * r, 1.4, 0, TAU);
        g.fill();
      }
    });
    S.ballHead = ballSprite(8, (g, r) => {
      g.fillStyle = '#1f2937';
      g.fillRect(-r * 0.75, -r * 1.05, r * 1.5, r * 0.32);
      g.fillRect(-r * 0.5, -r * 1.9, r, r * 0.9);
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(s * r * 0.33, -r * 0.18, 1.3, 0, TAU);
        g.fill();
      }
      g.fillStyle = '#f97316';
      poly(g, [[0, r * 0.05], [r * 0.95, r * 0.28], [0, r * 0.38]]);
      g.fill();
    });
    S.dome = domeSprite(24, '#7d8a9c', '#fbbf24');
    S.kioskDome = domeSprite(24, '#2f8f83', '#fbbf24');
    S.banner = bannerSprite(font);
    return S;
  }

  // ----------------------------------------------------------- tiles --

  function tile(base, draw) {
    const c = makeCanvas(128, 128);
    const g = c.getContext('2d');
    g.fillStyle = base;
    g.fillRect(0, 0, 128, 128);
    draw(g, rng(base.length * 977 + base.charCodeAt(2) * 31));
    return c;
  }
  const speckle = (cols, n, size) => (g, rand) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = cols[i % cols.length];
      const s = size * (0.6 + rand() * 0.8);
      g.fillRect(Math.floor(rand() * 128), Math.floor(rand() * 128), s, s);
    }
  };
  const blades = (cols, n) => (g, rand) => {
    g.lineWidth = 1.5;
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      g.strokeStyle = cols[i % cols.length];
      const x = rand() * 128;
      const y = rand() * 128;
      const a = -Math.PI / 2 + (rand() - 0.5) * 0.9;
      const l = 3 + rand() * 4;
      for (const ox of [0, -128, 128]) {
        for (const oy of [0, -128, 128]) {
          g.beginPath();
          g.moveTo(x + ox, y + oy);
          g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
          g.stroke();
        }
      }
    }
  };
  function cobbles(g, rand) {
    const rows = 10;
    const h = 128 / rows;
    const cols = ['#bdb2a0', '#b0a592', '#c7bdaa', '#a99d8a', '#b8ab95'];
    for (let r = 0; r < rows; r++) {
      let x = -((r % 2) * 7) - 2;
      while (x < 128) {
        const w = 11 + Math.floor(rand() * 7);
        g.fillStyle = cols[Math.floor(rand() * cols.length)];
        for (const ox of [0, 128]) {
          rr(g, x + 1 - (x + w > 128 ? ox : 0), r * h + 1, w - 2, h - 2, 3);
          g.fill();
        }
        x += w;
      }
    }
  }
  function makeTiles(theme) {
    if (theme === 'town') {
      return {
        ground: tile('#94b060', blades(['#86a153', '#a3be6e', '#7d984d'], 260)),
        road: tile('#7a7064', cobbles),
        off: tile('#cdb894', speckle(['#bfa982', '#dac9a6', '#b39c74'], 520, 2.4)),
      };
    }
    if (theme === 'river') {
      return {
        ground: tile('#5fa84a', blades(['#529a40', '#6fb856', '#4a8f39'], 300)),
        road: tile('#62666e', speckle(['#6d727b', '#575b62', '#767b84'], 700, 2)),
        off: tile('#9bc96d', blades(['#8cbb5f', '#a9d47b'], 240)),
      };
    }
    return {
      ground: tile('#e9f0f8', speckle(['#dce6f1', '#ffffff', '#e2eaf4'], 500, 2.2)),
      road: tile('#b3c4d6', speckle(['#a3b6ca', '#c3d1e0', '#aabdd0'], 700, 2.2)),
      off: tile('#f8fbfe', speckle(['#e8eff7', '#ffffff'], 300, 2.4)),
    };
  }

  // ------------------------------------------------------ world paint --

  function strokeRange(g, geo, i0, len, off, width, color, dash) {
    g.beginPath();
    for (let o = 0; o <= len; o++) {
      const i = (i0 + o) % geo.N;
      const x = geo.cx[i] + geo.nx[i] * off;
      const y = geo.cy[i] + geo.ny[i] * off;
      if (o === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokeStyle = color;
    g.lineWidth = width;
    g.setLineDash(dash || []);
    g.stroke();
    g.setLineDash([]);
  }
  /** Lines straight across the road, every `step` units, over a run of samples. */
  function across(g, geo, i0, len, step, half, colors, width) {
    const n = Math.floor((len * geo.ds) / step);
    g.lineWidth = width;
    g.lineCap = 'butt';
    for (let k = 0; k <= n; k++) {
      const i = (i0 + Math.round((k * step) / geo.ds)) % geo.N;
      g.strokeStyle = colors[k % colors.length];
      g.beginPath();
      g.moveTo(geo.cx[i] - geo.nx[i] * half, geo.cy[i] - geo.ny[i] * half);
      g.lineTo(geo.cx[i] + geo.nx[i] * half, geo.cy[i] + geo.ny[i] * half);
      g.stroke();
    }
  }
  function blobPath(g, rand, x, y, r, n = 11) {
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const rad = r * (0.75 + rand() * 0.35);
      if (i === 0) g.moveTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
      else g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    }
    g.closePath();
  }
  function polyPath(g, pts) {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  }
  function pointAlong(pts, f) {
    const i = clamp(Math.floor(f * (pts.length - 1)), 0, pts.length - 2);
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    return { x: ax, y: ay, tx: (bx - ax) / len, ty: (by - ay) / len };
  }

  function paintWater(g, w, th, rand) {
    g.lineJoin = 'round';
    g.lineCap = 'round';
    polyPath(g, w.pts);
    g.strokeStyle = th.bank2;
    g.lineWidth = w.w + 44;
    g.stroke();
    g.strokeStyle = th.bank;
    g.lineWidth = w.w + 20;
    g.stroke();
    g.strokeStyle = th.water;
    g.lineWidth = w.w;
    g.stroke();
    g.strokeStyle = th.water2;
    g.lineWidth = w.w * 0.42;
    g.stroke();
    // ripples
    g.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    g.lineWidth = 2;
    for (let i = 0; i < w.pts.length * 0.6; i++) {
      const p = pointAlong(w.pts, rand());
      const lat = (rand() - 0.5) * w.w * 0.75;
      const x = p.x - p.ty * lat;
      const y = p.y + p.tx * lat;
      const l = 8 + rand() * 12;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + p.tx * l, y + p.ty * l);
      g.stroke();
    }
    // waterfalls: white steps across the stream
    const falls = w.kind === 'una' ? 7 : w.kind === 'creek' ? 4 : 0;
    for (let k = 0; k < falls; k++) {
      const p = pointAlong(w.pts, (k + 0.6) / (falls + 0.4));
      const nx = -p.ty;
      const ny = p.tx;
      const hw = w.w / 2 + 2;
      const bow = 10 + rand() * 10;
      for (const [off, col, lw] of [[0, '#ffffff', 9], [12, 'rgba(255, 255, 255, 0.55)', 7], [24, 'rgba(255, 255, 255, 0.3)', 5]]) {
        g.beginPath();
        g.moveTo(p.x - nx * hw + p.tx * off, p.y - ny * hw + p.ty * off);
        g.quadraticCurveTo(p.x + p.tx * (off + bow), p.y + p.ty * (off + bow), p.x + nx * hw + p.tx * off, p.y + ny * hw + p.ty * off);
        g.strokeStyle = col;
        g.lineWidth = lw;
        g.stroke();
      }
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 14; i++) {
        const lat = (rand() - 0.5) * w.w;
        const along = 6 + rand() * 30;
        g.beginPath();
        g.arc(p.x + nx * lat + p.tx * along, p.y + ny * lat + p.ty * along, 1.5 + rand() * 2, 0, TAU);
        g.fill();
      }
    }
  }

  function trackPath(geo, off = 0) {
    const path = new Path2D();
    for (let i = 0; i < geo.N; i++) {
      const x = geo.cx[i] + geo.nx[i] * off;
      const y = geo.cy[i] + geo.ny[i] * off;
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
    path.closePath();
    return path;
  }

  /** In a local frame of the road at sample i: u along, v across. */
  function roadFrame(g, geo, i, lat = 0) {
    g.setTransform(geo.tx[i], geo.ty[i], geo.nx[i], geo.ny[i], geo.cx[i] + geo.nx[i] * lat, geo.cy[i] + geo.ny[i] * lat);
  }

  function chevrons(g, x0, n, gap, w, h, col) {
    g.fillStyle = col;
    for (let k = 0; k < n; k++) {
      const x = x0 + k * gap;
      poly(g, [[x, -h], [x + w * 0.55, -h], [x + w * 0.55 + w * 0.6, 0], [x + w * 0.55, h], [x, h], [x + w * 0.6, 0]]);
      g.fill();
    }
  }

  function paintTrack(g, T, tiles) {
    const geo = T.geo;
    const th = T.theme;
    const half = T.half;
    const off = T.half + T.margin;
    const wall = off + T.wallT;
    const path = trackPath(geo);
    g.save();
    g.lineJoin = 'round';
    g.lineCap = 'butt';
    // a crisp cast shadow of the walls
    g.save();
    g.translate(6, 6);
    g.strokeStyle = th.shadow;
    g.lineWidth = 2 * wall;
    g.stroke(path);
    g.restore();
    g.strokeStyle = th.wallDark;
    g.lineWidth = 2 * wall;
    g.stroke(path);
    g.strokeStyle = th.wall;
    g.lineWidth = 2 * wall - 5;
    g.stroke(path);
    if (th.joint) {
      g.setLineDash(th.joint);
      g.strokeStyle = th.wallDark;
      g.lineWidth = 2 * wall - 5;
      g.stroke(path);
      g.setLineDash([]);
    }
    if (th.fence) {
      strokeRange(g, geo, 0, geo.N, off + T.wallT * 0.55, 3, th.fence, [12, 7]);
      strokeRange(g, geo, 0, geo.N, -(off + T.wallT * 0.55), 3, th.fence, [12, 7]);
    }
    g.strokeStyle = th.wallDark;
    g.lineWidth = 2 * off + 5;
    g.stroke(path);
    g.strokeStyle = g.createPattern(tiles.off, 'repeat');
    g.lineWidth = 2 * off;
    g.stroke(path);
    g.strokeStyle = th.edge;
    g.lineWidth = 2 * half + 8;
    g.stroke(path);
    g.strokeStyle = g.createPattern(tiles.road, 'repeat');
    g.lineWidth = 2 * half;
    g.stroke(path);
    if (th.line) strokeRange(g, geo, 0, geo.N, 0, 4, th.line, [26, 30]);
    if (T.themeId === 'snow') {
      for (const lat of [-0.45, 0.45, -0.3, 0.3]) strokeRange(g, geo, 0, geo.N, lat * half, 5, 'rgba(120, 145, 175, 0.18)');
    }

    // kerbs where the road bends
    const KMIN = 1 / 430;
    const bend = new Uint8Array(geo.N);
    for (let i = 0; i < geo.N; i++) if (Math.abs(geo.ks[i]) > KMIN) for (let o = -5; o <= 5; o++) bend[(i + o + geo.N) % geo.N] = 1;
    let quiet = -1;
    for (let i = 0; i < geo.N; i++) if (!bend[i]) quiet = i;
    if (quiet >= 0) {
      let start = -1;
      for (let o = 1; o <= geo.N; o++) {
        const i = (quiet + o) % geo.N;
        if (bend[i] && start < 0) start = i;
        if (!bend[i] && start >= 0) {
          const len = (i - start + geo.N) % geo.N;
          for (const side of [-1, 1]) {
            strokeRange(g, geo, start, len, side * (half + 1), 11, '#ffffff');
            strokeRange(g, geo, start, len, side * (half + 1), 11, th.kerb, [12, 12]);
          }
          start = -1;
        }
      }
    }

    // bridges
    for (const b of T.bridges) {
      const i0 = (b.i0 - 5 + geo.N) % geo.N;
      const len = b.len + 10;
      strokeRange(g, geo, i0, len, 0, 2 * wall + 40, 'rgba(8, 40, 50, 0.32)');
      if (b.kind === 'stone') {
        strokeRange(g, geo, i0, len, 0, 2 * wall + 6, '#8f8573');
        strokeRange(g, geo, i0, len, 0, 2 * wall - 2, '#e6dcc8');
        strokeRange(g, geo, i0, len, 0, 2 * off, '#d2c5ab');
        g.strokeStyle = g.createPattern(tiles.road, 'repeat');
        g.lineWidth = 2 * half;
        g.beginPath();
        for (let o = 0; o <= len; o++) {
          const i = (i0 + o) % geo.N;
          if (o === 0) g.moveTo(geo.cx[i], geo.cy[i]);
          else g.lineTo(geo.cx[i], geo.cy[i]);
        }
        g.stroke();
        strokeRange(g, geo, i0, len, 0, 2 * half, 'rgba(255, 248, 228, 0.3)');
        across(g, geo, i0, len, 18, off, ['rgba(120, 104, 84, 0.35)'], 1.5);
        for (const side of [-1, 1]) strokeRange(g, geo, i0, len, side * (off + T.wallT / 2), 3, '#c8bba1');
      } else {
        strokeRange(g, geo, i0, len, 0, 2 * wall, '#4e3019');
        strokeRange(g, geo, i0, len, 0, 2 * off + 4, '#7c4f27');
        across(g, geo, i0, len, 8, off, ['#a06c3b', '#8a5a2e', '#97643a'], 7);
        g.lineCap = 'butt';
        for (const side of [-1, 1]) {
          strokeRange(g, geo, i0, len, side * (off + T.wallT / 2), 7, '#6b4423');
          strokeRange(g, geo, i0, len, side * (off + T.wallT / 2), 9, '#3b2412', [5, 30]);
        }
      }
    }

    // fords: the creek runs over the road
    for (const f of T.fords) {
      const cxm = geo.cx[f.mid];
      const cym = geo.cy[f.mid];
      const pts = f.water.pts.filter(([x, y]) => Math.hypot(x - cxm, y - cym) < wall + 30);
      if (pts.length > 1) {
        g.lineCap = 'butt';
        polyPath(g, pts);
        g.strokeStyle = '#ffffff';
        g.lineWidth = f.water.w + 10;
        g.stroke();
        g.strokeStyle = th.water;
        g.lineWidth = f.water.w;
        g.stroke();
        g.strokeStyle = th.water2;
        g.lineWidth = f.water.w * 0.4;
        g.stroke();
        g.setLineDash([6, 14]);
        g.strokeStyle = 'rgba(255, 255, 255, 0.6)';
        g.lineWidth = 3;
        g.stroke();
        g.setLineDash([]);
      }
    }

    // start line and grid
    roadFrame(g, geo, 0);
    for (let row = 0; row < 2; row++) {
      for (let v = -half, k = 0; v < half; v += 9.2, k++) {
        g.fillStyle = (k + row) % 2 ? '#111827' : '#f8fafc';
        g.fillRect(-9 + row * 9, v, 9, 9.2);
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const slot of T.slots) {
      const i = idxAt(geo, slot.s);
      roadFrame(g, geo, i, slot.lat);
      g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      g.lineWidth = 3;
      g.lineCap = 'butt';
      g.beginPath();
      g.moveTo(10, -17);
      g.lineTo(24, -17);
      g.lineTo(24, 17);
      g.lineTo(10, 17);
      g.stroke();
    }

    // boost pads
    for (const p of T.boosts) {
      g.setTransform(p.tx, p.ty, -p.ty, p.tx, p.x, p.y);
      g.fillStyle = '#0e3a5c';
      rr(g, -36, -23, 72, 46, 8);
      g.fill();
      g.fillStyle = '#0ea5e9';
      rr(g, -32, -19, 64, 38, 6);
      g.fill();
      chevrons(g, -26, 3, 17, 13, 13, '#fef08a');
    }

    // ramps
    for (const r of T.ramps) {
      const i = r.i;
      roadFrame(g, geo, i);
      const hw = half + 3;
      if (r.kind === 'hump') {
        g.fillStyle = '#efe6d3';
        g.fillRect(-26, -hw, 52, hw * 2);
        g.fillStyle = '#d9cdb3';
        g.fillRect(-26, -hw, 10, hw * 2);
        g.fillStyle = '#ffffff';
        g.fillRect(-2, -hw, 4, hw * 2);
        roadFrame(g, geo, (i - 9 + geo.N) % geo.N);
        for (const v of [-0.5, 0, 0.5]) {
          g.save();
          g.translate(0, v * half);
          chevrons(g, -12, 2, 13, 10, 10, '#facc15');
          g.restore();
        }
      } else if (r.kind === 'snow') {
        g.fillStyle = '#ffffff';
        g.fillRect(-24, -hw, 48, hw * 2);
        g.fillStyle = '#c9d8e8';
        for (let u = -20; u < 20; u += 10) g.fillRect(u, -hw, 4, hw * 2);
        g.fillStyle = '#2563eb';
        g.fillRect(20, -hw, 5, hw * 2);
        for (const s of [-1, 1]) {
          g.fillStyle = '#f97316';
          poly(g, [[-22, s * (hw + 2)], [-22, s * (hw + 18)], [-6, s * (hw + 10)]]);
          g.fill();
        }
        roadFrame(g, geo, (i - 8 + geo.N) % geo.N);
        for (const v of [-0.5, 0.5]) {
          g.save();
          g.translate(0, v * half);
          chevrons(g, -12, 2, 13, 10, 10, '#2563eb');
          g.restore();
        }
      } else {
        for (let k = 0, v = -hw; v < hw; v += 9, k++) {
          g.fillStyle = k % 2 ? '#a16207' : '#854d0e';
          g.fillRect(-24, v, 44, Math.min(9, hw - v));
        }
        for (let k = 0, v = -hw; v < hw; v += 12, k++) {
          g.fillStyle = k % 2 ? '#111827' : '#facc15';
          g.fillRect(18, v, 7, Math.min(12, hw - v));
        }
        for (const v of [-0.45, 0.45]) {
          g.save();
          g.translate(0, v * half);
          chevrons(g, -18, 2, 14, 10, 9, '#ffffff');
          g.restore();
        }
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.restore();
  }

  /** Paints a whole track once: ground, water, decorations, shadows, road. */
  function paintWorld(T) {
    const geo = T.geo;
    const th = T.theme;
    const c = makeCanvas(geo.worldW, geo.worldH);
    const g = c.getContext('2d');
    const rand = rng(T.def.seed * 31 + 7);
    const tiles = makeTiles(T.themeId);
    g.fillStyle = g.createPattern(tiles.ground, 'repeat');
    g.fillRect(0, 0, c.width, c.height);
    g.globalAlpha = 0.55;
    g.fillStyle = th.patch;
    for (let i = 0; i < 34; i++) {
      blobPath(g, rand, rand() * c.width, rand() * c.height, 120 + rand() * 260, 13);
      g.fill();
    }
    g.globalAlpha = 1;

    const okGround = (x, y, r) => {
      if (T.trackDist(x, y, T.wallEdge + r + 20) < T.wallEdge + r + 4) return false;
      for (const w of T.waters) if (distPoly(w.pts, x, y) < w.w / 2 + 24 + r) return false;
      if (T.spring && Math.hypot(x - T.spring.x, y - T.spring.y) < T.spring.r + 20 + r) return false;
      if (T.lake && ((x - T.lake.x) / (T.lake.rx + 30 + r)) ** 2 + ((y - T.lake.y) / (T.lake.ry + 30 + r)) ** 2 < 1) return false;
      for (const p of T.plazas) if (Math.hypot(x - p.x, y - p.y) < p.r + r) return false;
      return true;
    };

    for (const w of T.waters) paintWater(g, w, th, rand);
    if (T.spring) {
      const s = T.spring;
      g.fillStyle = '#9d917c';
      g.beginPath();
      g.arc(s.x, s.y, s.r + 14, 0, TAU);
      g.fill();
      g.fillStyle = th.bank;
      g.beginPath();
      g.arc(s.x, s.y, s.r + 8, 0, TAU);
      g.fill();
      g.fillStyle = th.water;
      g.beginPath();
      g.arc(s.x, s.y, s.r, 0, TAU);
      g.fill();
      g.fillStyle = th.water2;
      g.beginPath();
      g.arc(s.x - 10, s.y - 8, s.r * 0.55, 0, TAU);
      g.fill();
    }
    if (T.lake) {
      const L = T.lake;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(L.x, L.y, L.rx + 18, L.ry + 18, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#a9d6ee';
      g.beginPath();
      g.ellipse(L.x, L.y, L.rx, L.ry, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#c4e4f5';
      g.beginPath();
      g.ellipse(L.x - L.rx * 0.12, L.y - L.ry * 0.1, L.rx * 0.78, L.ry * 0.72, 0, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      g.lineWidth = 2;
      for (let i = 0; i < 9; i++) {
        const a = rand() * TAU;
        g.beginPath();
        g.ellipse(L.x + Math.cos(a) * L.rx * 0.35, L.y + Math.sin(a) * L.ry * 0.35, 30 + rand() * 60, 14 + rand() * 24, rand() * 3, 0, 2 + rand() * 2.5);
        g.stroke();
      }
    }
    for (const p of T.plazas) {
      g.fillStyle = '#b9ad98';
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, TAU);
      g.fill();
      g.fillStyle = '#ddd2bd';
      g.beginPath();
      g.arc(p.x, p.y, p.r - 7, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(150, 135, 110, 0.45)';
      g.lineWidth = 1.5;
      for (let r = 18; r < p.r - 10; r += 16) {
        g.beginPath();
        g.arc(p.x, p.y, r, 0, TAU);
        g.stroke();
      }
    }

    // ground details
    if (T.themeId === 'town') {
      for (let n = 0, made = 0; n < 500 && made < 40; n++) {
        const x = rand() * c.width;
        const y = rand() * c.height;
        if (!okGround(x, y, 16)) continue;
        made++;
        g.fillStyle = '#5d8a3a';
        blobPath(g, rand, x, y, 12 + rand() * 8, 9);
        g.fill();
        g.fillStyle = ['#f472b6', '#fde047', '#ffffff'][made % 3];
        for (let k = 0; k < 5; k++) {
          g.beginPath();
          g.arc(x + (rand() - 0.5) * 18, y + (rand() - 0.5) * 18, 2.2, 0, TAU);
          g.fill();
        }
      }
    } else {
      const flowers = T.themeId === 'river';
      for (let n = 0, made = 0; n < 900 && made < 90; n++) {
        const x = rand() * c.width;
        const y = rand() * c.height;
        if (!okGround(x, y, 14)) continue;
        made++;
        if (flowers && made % 3) {
          g.fillStyle = ['#ffffff', '#fde047', '#f9a8d4', '#c4b5fd'][made % 4];
          for (let k = 0; k < 7; k++) {
            g.beginPath();
            g.arc(x + (rand() - 0.5) * 30, y + (rand() - 0.5) * 30, 2, 0, TAU);
            g.fill();
          }
        } else {
          const r = 8 + rand() * 12;
          g.fillStyle = '#6b7280';
          blobPath(g, rand, x + 2, y + 2, r, 8);
          g.fill();
          g.fillStyle = flowers ? '#9ca3af' : '#8b95a3';
          blobPath(g, rand, x, y, r, 8);
          g.fill();
          if (!flowers) {
            g.fillStyle = '#ffffff';
            blobPath(g, rand, x - r * 0.15, y - r * 0.3, r * 0.65, 7);
            g.fill();
          }
        }
      }
    }

    // crisp shadows of everything tall, cast away from a sun at the top left
    g.fillStyle = th.shadow;
    g.strokeStyle = th.shadow;
    g.lineCap = 'round';
    for (const p of T.props) {
      if (p.k === 'tree' || p.k === 'pine') {
        const k = p.h * 0.32;
        g.beginPath();
        g.ellipse(p.x + k, p.y + k, p.r * (p.k === 'pine' ? 0.95 : 1.05), p.r * 0.85, Math.PI / 4, 0, TAU);
        g.fill();
      } else if (p.k === 'house' || p.k === 'mosque') {
        const ca = Math.cos(p.a);
        const sa = Math.sin(p.a);
        const k = p.h * 0.4;
        const pts = [];
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const x = p.x + ca * u * (p.w / 2) - sa * v * (p.d / 2);
          const y = p.y + sa * u * (p.w / 2) + ca * v * (p.d / 2);
          pts.push([x, y], [x + k, y + k]);
        }
        poly(g, hull(pts));
        g.fill();
        if (p.k === 'mosque') {
          g.beginPath();
          g.arc(p.x + p.h * 0.75, p.y + p.h * 0.75, p.dome, 0, TAU);
          g.fill();
        }
      } else if (p.k === 'minaret' || p.k === 'kiosk' || p.k === 'snowman') {
        const k = p.h * 0.4;
        g.lineWidth = (p.k === 'minaret' ? p.r : p.k === 'kiosk' ? p.r : 12) * 2;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x + k, p.y + k);
        g.stroke();
      } else if (p.k === 'gantry') {
        g.lineWidth = 6;
        for (const [x, y] of [[p.ax, p.ay], [p.bx, p.by]]) {
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + p.h * 0.4, y + p.h * 0.4);
          g.stroke();
        }
      }
    }
    // octagonal stone base of the fountain kiosk
    for (const p of T.props) {
      if (p.k !== 'kiosk') continue;
      for (const [r, col] of [[p.r + 10, '#9d917c'], [p.r + 6, '#cfc4ae'], [p.r - 6, '#2a9d9a']]) {
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + Math.PI / 8;
          if (i === 0) g.moveTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
          else g.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
        }
        g.closePath();
        g.fillStyle = col;
        g.fill();
      }
    }

    paintTrack(g, T, tiles);
    return c;
  }

  function hull(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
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

  /**
   * A small picture of a track's shape: for the menu cards and the race map.
   * Returns the canvas and the mapping from world to its pixels.
   */
  function paintMap(def, w, h, scale, withGround) {
    const geo = buildGeo(def);
    const th = THEMES[def.theme];
    const c = makeCanvas(w * scale, h * scale);
    const g = c.getContext('2d');
    g.scale(scale, scale);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < geo.N; i++) {
      minX = Math.min(minX, geo.cx[i]);
      maxX = Math.max(maxX, geo.cx[i]);
      minY = Math.min(minY, geo.cy[i]);
      maxY = Math.max(maxY, geo.cy[i]);
    }
    const pad = 12;
    const k = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxY - minY));
    const ox = (w - (maxX - minX) * k) / 2 - minX * k;
    const oy = (h - (maxY - minY) * k) / 2 - minY * k;
    const map = (x, y) => [ox + x * k, oy + y * k];
    if (withGround) {
      g.fillStyle = th.thumb;
      rr(g, 0, 0, w, h, 10);
      g.fill();
      g.save();
      rr(g, 0, 0, w, h, 10);
      g.clip();
      const sh = (p) => map(p[0] + geo.ox, p[1] + geo.oy);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (const wdef of [def.river, def.una, def.creek]) {
        if (!wdef) continue;
        polyPath(g, smoothLine(wdef.pts).map(sh));
        g.strokeStyle = th.water;
        g.lineWidth = Math.max(2, wdef.w * k);
        g.stroke();
      }
      if (def.spring) {
        const [x, y] = sh(def.spring);
        g.fillStyle = th.water;
        g.beginPath();
        g.arc(x, y, def.spring[2] * k, 0, TAU);
        g.fill();
      }
      if (def.lake) {
        const [x, y] = sh(def.lake);
        g.fillStyle = '#a9d6ee';
        g.beginPath();
        g.ellipse(x, y, def.lake[2] * k, def.lake[3] * k, 0, 0, TAU);
        g.fill();
      }
      g.restore();
    }
    g.beginPath();
    for (let i = 0; i <= geo.N; i++) {
      const [x, y] = map(geo.cx[i % geo.N], geo.cy[i % geo.N]);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.lineJoin = 'round';
    g.strokeStyle = th.miniWall;
    g.lineWidth = withGround ? 9 : 10;
    g.stroke();
    g.strokeStyle = withGround ? th.road : th.mini;
    g.lineWidth = withGround ? 5 : 6;
    g.stroke();
    // start line
    const [sx, sy] = map(geo.cx[0], geo.cy[0]);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(sx - geo.nx[0] * 7, sy - geo.ny[0] * 7);
    g.lineTo(sx + geo.nx[0] * 7, sy + geo.ny[0] * 7);
    g.stroke();
    return { c, w, h, map, k, ox, oy };
  }

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'karts',
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const FONT = (ctx.palette && ctx.palette.font) || 'sans-serif';
      const fonts = new Map();
      const font = (px, weight = 600, italic = false) => {
        const key = `${px}|${weight}|${italic}`;
        let f = fonts.get(key);
        if (!f) {
          f = `${italic ? 'italic ' : ''}${weight} ${px}px ${FONT}`;
          fonts.set(key, f);
        }
        return f;
      };

      // ------------------------------------------------ saved data --

      const prefs = { driver: 0, track: 0, diff: 'easy', autoGas: true };
      const saved = store.get('prefs', null);
      if (saved && typeof saved === 'object') {
        if (Number.isInteger(saved.driver) && saved.driver >= 0 && saved.driver < DRIVERS.length) prefs.driver = saved.driver;
        if (Number.isInteger(saved.track) && saved.track >= 0 && saved.track < TRACKS.length) prefs.track = saved.track;
        if (DIFF_IDS.includes(saved.diff)) prefs.diff = saved.diff;
        if (typeof saved.autoGas === 'boolean') prefs.autoGas = saved.autoGas;
      }
      const bests = {};
      const savedBest = store.get('best', null);
      if (savedBest && typeof savedBest === 'object') {
        for (const t of TRACKS) if (Number.isFinite(savedBest[t.id]) && savedBest[t.id] > 0) bests[t.id] = savedBest[t.id];
      }
      const savePrefs = () => store.set('prefs', prefs);

      const S = makeSprites(FONT);
      const thumbs = TRACKS.map((def) => paintMap(def, 216, 92, 2, true));
      const bigHeads = new Map();
      const bigHead = (di, r) => {
        const key = di * 1000 + r;
        let s = bigHeads.get(key);
        if (!s) {
          s = headSprite(DRIVERS[di], false, r);
          bigHeads.set(key, s);
        }
        return s;
      };

      // ------------------------------------------------------ state --

      let W = 0;
      let H = 0;
      let dpr = 1;
      let g = null;
      let vs = 1; // menus are laid out on 1024 x 600 and scaled to fit
      let vx0 = 0;
      let vy0 = 0;
      let screen = 'menu'; // menu | loading | race | results
      let hits = [];
      let pressed = null;
      let pulse = { key: '', t0: -1e9 };
      let built = null; // { id, T, world, map }
      let R = null; // the race
      let res = null; // the results
      let raf = 0;
      let lastNow = 0;
      let acc = 0;
      const timers = new Set();
      const later = (fn, ms) => {
        const id = setTimeout(() => {
          timers.delete(id);
          fn();
        }, ms);
        timers.add(id);
      };
      const frameTimes = [];
      let lowQ = false; // set once if racing frames stay slow
      let frameEma = 1 / 60;
      let slowFor = 0;
      const CTL = { k: 1 };
      let btnSprites = null;
      const held = { left: 0, right: 0, gas: 0, brake: 0, drift: 0, item: 0 };
      let itemTap = false;
      const keys = new Set();
      const pointers = new Map();
      const cam = { x: 0, y: 0, a: 0, z: 0.92, c: 1, s: 0, rot: 0, ax: 0, ay: 0, ox: 0, oy: 0, ex: 0, ey: 0, shake: 0, vx: 0, vy: 0, vr: 800, lx: 0, ly: 0 };
      let PX = 0;
      let PY = 0;

      const PMAX = 420;
      const pX = new Float32Array(PMAX);
      const pY = new Float32Array(PMAX);
      const pVX = new Float32Array(PMAX);
      const pVY = new Float32Array(PMAX);
      const pLife = new Float32Array(PMAX);
      const pMax = new Float32Array(PMAX);
      const pSize = new Float32Array(PMAX);
      const pGrow = new Float32Array(PMAX);
      const pKind = new Uint8Array(PMAX);
      let pN = 0;

      const FLAKES = 70;
      const flX = new Float32Array(FLAKES);
      const flY = new Float32Array(FLAKES);
      const flS = new Float32Array(FLAKES);
      const flV = new Float32Array(FLAKES);

      const CONF = 110;
      const cX = new Float32Array(CONF);
      const cY = new Float32Array(CONF);
      const cVX = new Float32Array(CONF);
      const cVY = new Float32Array(CONF);
      const cR = new Float32Array(CONF);
      const cVR = new Float32Array(CONF);
      const cC = new Uint8Array(CONF);
      const CONF_COLS = ['#fbbf24', '#ef4444', '#3b82f6', '#22c55e', '#ec4899', '#ffffff', '#8b5cf6'];
      let cN = 0;

      let engine = null;
      const liveNodes = new Set();

      // ------------------------------------------------------ sound --

      function wobbleSound(v = 1) {
        if (sound.muted()) return;
        const ac = sound.context();
        if (!ac) return;
        const out = sound.output();
        const t = ac.currentTime;
        const o = ac.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(560, t);
        o.frequency.exponentialRampToValueAtTime(230, t + 0.7);
        const lfo = ac.createOscillator();
        lfo.frequency.value = 13;
        const depth = ac.createGain();
        depth.gain.value = 80;
        lfo.connect(depth);
        depth.connect(o.frequency);
        const amp = ac.createGain();
        amp.gain.setValueAtTime(0.0001, t);
        amp.gain.exponentialRampToValueAtTime(0.12 * v, t + 0.03);
        amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
        o.connect(amp);
        amp.connect(out);
        o.start(t);
        lfo.start(t);
        o.stop(t + 0.8);
        lfo.stop(t + 0.8);
        liveNodes.add(o);
        liveNodes.add(lfo);
        o.onended = () => {
          liveNodes.delete(o);
          liveNodes.delete(lfo);
          amp.disconnect();
          depth.disconnect();
        };
      }

      const sfx = {
        beep: (go) => {
          if (go) {
            sound.tone({ freq: 880, type: 'triangle', dur: 0.55, vol: 0.24, echo: 0.2 });
            sound.tone({ freq: 1318.5, type: 'sine', dur: 0.5, vol: 0.12, when: 0.02 });
          } else sound.tone({ freq: 440, type: 'triangle', dur: 0.24, vol: 0.22, echo: 0.1 });
        },
        // A gift box torn open, and what was inside pops up.
        pickup: () => {
          sound.noise({ type: 'bandpass', freq: 1800, sweep: 4200, q: 1, dur: 0.12, vol: 0.25, attack: 0.01 });
          sound.fx.blip(660, { dur: 0.12, bend: 2, vol: 0.1, lp: 2600, when: 0.08 });
        },
        tick: () => sound.tone({ freq: 1300 + Math.random() * 600, type: 'triangle', dur: 0.04, vol: 0.045, echo: 0 }),
        ready: () => {
          sound.fx.blip(1175, { dur: 0.05, vol: 0.09, lp: 3000 });
          sound.fx.blip(1568, { dur: 0.08, vol: 0.09, lp: 3000, when: 0.06 });
        },
        turbo: (v = 1) => {
          sound.noise({ type: 'bandpass', freq: 300, sweep: 2600, q: 0.9, dur: 0.75, vol: 0.3 * v });
          sound.tone({ freq: 160, glide: 640, type: 'sawtooth', dur: 0.55, vol: 0.045 * v, echo: 0 });
        },
        pad: () => sound.noise({ type: 'bandpass', freq: 500, sweep: 2200, q: 1, dur: 0.4, vol: 0.2 }),
        mini: (stage) => {
          sound.noise({ type: 'bandpass', freq: 700, sweep: 2600, dur: 0.3, vol: 0.12 + 0.06 * stage });
          sound.tone({ freq: stage > 1 ? 660 : 520, glide: stage > 1 ? 1100 : 880, type: 'triangle', dur: 0.22, vol: 0.08, echo: 0 });
        },
        spark: (stage) => sound.noise({ type: 'highpass', freq: stage > 1 ? 5200 : 3800, dur: 0.035, vol: 0.03, echo: 0 }),
        charged: (stage) => {
          sound.fx.blip(stage > 1 ? 1320 : 990, { dur: 0.06, vol: 0.07, lp: 3000, echo: 0 });
          sound.fx.tick({ freq: stage > 1 ? 5200 : 4200, vol: 0.08 });
        },
        bump: (v) => {
          sound.tone({ freq: 150, glide: 70, type: 'sine', dur: 0.16, vol: 0.12 + 0.12 * v, echo: 0 });
          sound.noise({ type: 'lowpass', freq: 500, dur: 0.09, vol: 0.05 + 0.08 * v });
        },
        hop: () => sound.tone({ freq: 300, glide: 420, type: 'sine', dur: 0.1, vol: 0.06, echo: 0 }),
        jump: () => {
          sound.tone({ freq: 260, glide: 700, type: 'triangle', dur: 0.32, vol: 0.12, echo: 0.1 });
          sound.noise({ type: 'bandpass', freq: 900, sweep: 1800, dur: 0.3, vol: 0.08 });
        },
        land: () => sound.noise({ type: 'lowpass', freq: 380, dur: 0.14, vol: 0.18 }),
        // A bubble shield blowing up around the kart.
        shield: (v = 1) => {
          sound.tone({ freq: 300, glide: 900, dur: 0.35, vol: 0.16 * v, attack: 0.02, echo: 0.15 });
          sound.fx.sparkle({ vol: 0.06 * v, dur: 0.4, when: 0.1 });
        },
        pop: (v = 1) => sound.tone({ freq: 900, glide: 300, type: 'sine', dur: 0.12, vol: 0.12 * v, echo: 0 }),
        honey: (v = 1) => {
          sound.tone({ freq: 320, glide: 160, type: 'sine', dur: 0.18, vol: 0.16 * v, echo: 0 });
          sound.tone({ freq: 260, glide: 130, type: 'sine', dur: 0.2, vol: 0.12 * v, when: 0.14, echo: 0 });
        },
        magnet: (v = 1) => {
          sound.tone({ freq: 220, glide: 440, type: 'triangle', dur: 0.45, vol: 0.1 * v, echo: 0.1 });
          sound.tone({ freq: 330, glide: 660, type: 'triangle', dur: 0.45, vol: 0.06 * v, when: 0.08 });
        },
        wobble: (v = 1) => wobbleSound(v),
        splash: () => sound.noise({ type: 'bandpass', freq: 1400, dur: 0.25, vol: 0.1 }),
        // A lap: the kart's horn, meep-meep. The last lap: three meeps and a rev.
        lap: () => [0, 0.14].forEach((when) => sound.fx.horn(880, { type: 'square', dur: 0.06, vol: 0.07, lp: 2400, when })),
        finalLap: () => {
          [0, 0.13, 0.26].forEach((when) => sound.fx.horn(880, { type: 'square', dur: 0.06, vol: 0.07, lp: 2400, when }));
          sound.fx.rev({ from: 120, to: 360, dur: 0.4, vol: 0.06, type: 'square', lp: 1100, when: 0.4 });
        },
        finish: (place) => {
          if (place <= 3) sound.ui.win();
          else [0, 0.15].forEach((when) => sound.fx.horn(660, { type: 'square', dur: 0.06, vol: 0.06, lp: 2400, when }));
        },
      };
      /** A sound from a kart: full for the player, softer nearby, silent far away. */
      function sfxFrom(k, name, ...args) {
        if (!R) return;
        if (k.human) {
          sfx[name](...args, 1);
          return;
        }
        const d = Math.hypot(k.x - R.player.x, k.y - R.player.y);
        if (d < 650) sfx[name](...args, 0.5);
      }

      function engineStart() {
        if (engine) return;
        const ac = sound.context();
        if (!ac) return;
        const out = sound.output();
        const t = ac.currentTime;
        const o1 = ac.createOscillator();
        o1.type = 'sawtooth';
        o1.frequency.value = 50;
        const o2 = ac.createOscillator();
        o2.type = 'square';
        o2.frequency.value = 25;
        const sub = ac.createGain();
        sub.gain.value = 0.5;
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 380;
        lp.Q.value = 1.5;
        const trem = ac.createGain();
        trem.gain.value = 0.75;
        const lfo = ac.createOscillator();
        lfo.frequency.value = 14;
        const lfoDepth = ac.createGain();
        lfoDepth.gain.value = 0.25;
        lfo.connect(lfoDepth);
        lfoDepth.connect(trem.gain);
        const amp = ac.createGain();
        amp.gain.setValueAtTime(0, t);
        amp.gain.setTargetAtTime(0.05, t, 0.3);
        o1.connect(lp);
        o2.connect(sub);
        sub.connect(lp);
        lp.connect(trem);
        trem.connect(amp);
        amp.connect(out);
        o1.start(t);
        o2.start(t);
        lfo.start(t);
        engine = { ac, o1, o2, lfo, lp, amp, nodes: [sub, lp, trem, lfoDepth, amp], n: 0 };
      }
      function engineUpdate() {
        if (!engine || !R) return;
        if (engine.n++ % 3) return;
        const p = R.player;
        const f = clamp(Math.abs(p.speed) / DIFFS[R.diff].top, 0, 1.5);
        const t = engine.ac.currentTime;
        const base = 46 + f * 92 + (p.boostT > 0 ? 16 : 0) + (R.phase === 'countdown' && (R.autoGas || held.gas > 0 || keys.has('ArrowUp')) ? 30 : 0);
        engine.o1.frequency.setTargetAtTime(base, t, 0.08);
        engine.o2.frequency.setTargetAtTime(base * 0.5, t, 0.08);
        engine.lfo.frequency.setTargetAtTime(base * 0.3, t, 0.1);
        engine.lp.frequency.setTargetAtTime(320 + f * 700, t, 0.1);
      }
      function engineGain(on) {
        if (!engine) return;
        engine.amp.gain.setTargetAtTime(on ? 0.05 : 0, engine.ac.currentTime, 0.05);
      }
      function engineStop() {
        if (!engine) return;
        const e = engine;
        engine = null;
        const t = e.ac.currentTime;
        try {
          e.amp.gain.cancelScheduledValues(t);
          e.amp.gain.setTargetAtTime(0, t, 0.04);
          for (const o of [e.o1, e.o2, e.lfo]) o.stop(t + 0.25);
        } catch {
          /* already stopped */
        }
        e.o1.onended = () => {
          for (const n of e.nodes) n.disconnect();
          e.o1.disconnect();
          e.o2.disconnect();
          e.lfo.disconnect();
        };
      }

      // ----------------------------------------------------- layout --

      function layout(w, h) {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        vs = Math.min(W / 1024, H / 600);
        vx0 = (W - 1024 * vs) / 2;
        vy0 = (H - 600 * vs) / 2;
        const k = clamp(Math.min(W / 1024, H / 600), 0.75, 1.4);
        CTL.k = k;
        CTL.left = { x: 92 * k, y: H - 94 * k, r: 62 * k };
        CTL.right = { x: 240 * k, y: H - 94 * k, r: 62 * k };
        CTL.gas = { x: W - 96 * k, y: H - 100 * k, r: 66 * k };
        CTL.brake = { x: W - 238 * k, y: H - 56 * k, r: 44 * k };
        CTL.drift = { x: W - 246 * k, y: H - 170 * k, r: 50 * k };
        CTL.item = { x: W - 100 * k, y: H - 256 * k, r: 54 * k };
        btnSprites = {};
        for (const id of ['left', 'right', 'gas', 'gasAuto', 'brake', 'drift', 'item']) {
          const b = CTL[id === 'gasAuto' ? 'gas' : id];
          btnSprites[id] = [paintButton(id, b.r, false), paintButton(id, b.r, true)];
        }
        cam.ax = W / 2;
        cam.ay = H * 0.52;
        cam.ex = W / 2;
        cam.ey = H * 0.5;
        for (let i = 0; i < FLAKES; i++) {
          flX[i] = Math.random() * W;
          flY[i] = Math.random() * H;
          flS[i] = 2 + Math.random() * 3;
          flV[i] = 30 + Math.random() * 50;
        }
        render(performance.now(), 0);
        invalidate();
      }

      function paintButton(id, r, on) {
        const size = r * 2 + 8;
        const c = makeCanvas(size * dpr, size * dpr);
        const b = c.getContext('2d');
        b.scale(dpr, dpr);
        b.translate(size / 2, size / 2);
        const fill = { left: '#0f1a3a', right: '#0f1a3a', gas: '#15803d', gasAuto: '#15803d', brake: '#b91c1c', drift: '#1d4ed8', item: '#0f1a3a' }[id];
        b.globalAlpha = on ? 0.95 : 0.62;
        b.beginPath();
        b.arc(0, 0, r, 0, TAU);
        b.fillStyle = on ? shade(fill, 0.22) : fill;
        b.fill();
        b.globalAlpha = 1;
        b.lineWidth = 3;
        b.strokeStyle = on ? '#ffffff' : 'rgba(255, 255, 255, 0.75)';
        b.beginPath();
        b.arc(0, 0, r - 1.5, 0, TAU);
        b.stroke();
        b.fillStyle = '#ffffff';
        b.strokeStyle = '#ffffff';
        b.textAlign = 'center';
        b.textBaseline = 'middle';
        b.lineJoin = 'round';
        b.lineCap = 'round';
        if (id === 'left' || id === 'right') {
          const s = id === 'left' ? -1 : 1;
          poly(b, [[s * r * 0.48, 0], [-s * r * 0.28, -r * 0.46], [-s * r * 0.28, r * 0.46]]);
          b.lineWidth = r * 0.12;
          b.fill();
          b.stroke();
        } else if (id === 'gas' || id === 'gasAuto') {
          const auto = id === 'gasAuto';
          b.lineWidth = 4;
          b.beginPath();
          b.moveTo(-r * 0.2, -r * (auto ? 0.36 : 0.22));
          b.lineTo(0, -r * (auto ? 0.52 : 0.42));
          b.lineTo(r * 0.2, -r * (auto ? 0.36 : 0.22));
          b.stroke();
          b.font = font(Math.round(r * 0.34));
          b.fillText('GAS', 0, auto ? -r * 0.02 : r * 0.14);
          if (auto) {
            b.font = font(Math.round(r * 0.22), 400);
            b.fillText('AUTO', 0, r * 0.32);
          }
        } else if (id === 'brake') {
          b.font = font(Math.round(r * 0.3));
          b.fillText('KOČNICA', 0, r * 0.04);
        } else if (id === 'drift') {
          b.font = font(Math.round(r * 0.3));
          b.fillText('DRIFT', 0, r * 0.2);
          poly(b, [[0, -r * 0.62], [r * 0.08, -r * 0.3], [0, -r * 0.02], [-r * 0.08, -r * 0.3]]);
          b.fill();
          poly(b, [[-r * 0.2, -r * 0.32], [0, -r * 0.37], [r * 0.2, -r * 0.32], [0, -r * 0.27]]);
          b.fill();
        }
        return { c, size };
      }

      // ---------------------------------------------------- drawing --

      const screenT = () => g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const virtualT = () => g.setTransform(dpr * vs, 0, 0, dpr * vs, dpr * vx0, dpr * vy0);
      function text(str, x, y, px, color, align = 'center', weight = 600, italic = false) {
        g.font = font(px, weight, italic);
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.fillStyle = color;
        g.fillText(str, x, y);
      }
      /** The largest size up to px at which str fits in maxW. */
      function fitPx(str, px, maxW, weight = 600, italic = false) {
        let size = px;
        g.font = font(size, weight, italic);
        while (size > 9 && g.measureText(str).width > maxW) {
          size--;
          g.font = font(size, weight, italic);
        }
        return size;
      }
      /** A whole kart with its driver, in menu (virtual) coordinates. */
      function kartIcon(di, x, y, rot, k, bob = 0) {
        const sx = vx0 + x * vs;
        const sy = vy0 + y * vs;
        const sc = k * vs;
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        spr(S.shadow, sx + 3 * sc, sy + 3 * sc, rot, sc);
        spr(S.wheels, sx, sy, rot, sc);
        for (const side of [-1, 1]) {
          const v = side * 11.5;
          spr(S.front, sx + (11 * c - v * s) * sc, sy + (11 * s + v * c) * sc, rot, sc);
        }
        spr(S.karts[di], sx, sy, rot, sc);
        const hs = bigHead(di, Math.round(13 * k));
        spr(hs, sx - 4 * c * sc, sy - 4 * s * sc - (8 + bob) * sc, 0, vs * 0.95);
        virtualT();
      }
      function outlined(str, x, y, px, color, align = 'center', italic = true, line = 6) {
        g.font = font(px, 600, italic);
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.lineWidth = line;
        g.strokeStyle = '#0b1430';
        g.strokeText(str, x, y);
        g.fillStyle = color;
        g.fillText(str, x, y);
      }
      function spr(s, x, y, rot, sc) {
        const c = Math.cos(rot) * sc * dpr;
        const sn = Math.sin(rot) * sc * dpr;
        g.setTransform(c, sn, -sn, c, x * dpr, y * dpr);
        g.drawImage(s.c, -s.ox, -s.oy, s.w, s.h);
      }
      function sprXY(s, x, y, rot, sx, sy) {
        const c = Math.cos(rot) * dpr;
        const sn = Math.sin(rot) * dpr;
        g.setTransform(c * sx, sn * sx, -sn * sy, c * sy, x * dpr, y * dpr);
        g.drawImage(s.c, -s.ox, -s.oy, s.w, s.h);
      }
      function proj(x, y) {
        const dx = x - cam.x;
        const dy = y - cam.y;
        PX = cam.ox + cam.z * (dx * cam.c - dy * cam.s);
        PY = cam.oy + cam.z * (dx * cam.s + dy * cam.c);
      }
      const leanF = (h) => HC / (HC - h * cam.z);
      const hit = (key, x, y, w, h, action) => hits.push({ key, x, y, w, h, action });

      function menuBackdrop() {
        screenT();
        g.fillStyle = '#0d1838';
        g.fillRect(0, 0, W, H);
        virtualT();
        g.fillStyle = '#122150';
        poly(g, [[-300, 640], [260, -40], [420, -40], [-140, 640]]);
        g.fill();
        poly(g, [[760, 640], [1180, -40], [1290, -40], [870, 640]]);
        g.fill();
        // a checkered strip along the bottom
        for (let x = -200, k = 0; x < 1224; x += 16, k++) {
          for (let row = 0; row < 2; row++) {
            g.fillStyle = (k + row) % 2 ? '#1c2b5c' : '#0d1838';
            g.fillRect(x, 584 + row * 8, 16, 8);
          }
        }
      }

      function card(x, y, w, h, fill, line) {
        rr(g, x, y, w, h, 14);
        g.fillStyle = fill;
        g.fill();
        if (line) {
          g.lineWidth = 3;
          g.strokeStyle = line;
          g.stroke();
        }
      }

      function renderMenu(now) {
        menuBackdrop();
        hits = [];
        const di = prefs.driver;
        // title, with the chosen driver racing in from the left
        outlined('TURBO KARTING', 560, 46, 46, '#fbbf24', 'center', true, 8);
        g.fillStyle = '#fbbf24';
        for (let n = 0; n < 3; n++) {
          rr(g, 200 - n * 12, 36 + n * 9, 46 - n * 10, 5, 2.5);
          g.fill();
        }
        kartIcon(di, 300, 52, 0, 1.6);

        text('Vozač', 128, 94, 16, 'rgba(255, 255, 255, 0.62)', 'left', 400);
        for (let i = 0; i < DRIVERS.length; i++) {
          const d = DRIVERS[i];
          const x = 128 + i * 130;
          const sel = i === di;
          const key = `d${i}`;
          const t = (now - (pulse.key === key ? pulse.t0 : -1e9)) / 380;
          const bounce = t >= 0 && t < 1 ? Math.sin(t * Math.PI) * 8 : 0;
          const y = 106 - (sel ? 4 : 0) - bounce + (pressed === key ? 3 : 0);
          card(x, y, 118, 126, sel ? d.kart : '#1a2a57', sel ? '#ffffff' : null);
          const hs = bigHead(i, 24);
          g.drawImage(hs.c, x + 59 - hs.ox, y + 56 - hs.oy, hs.w, hs.h);
          text(d.name, x + 59, y + 110, 17, '#ffffff');
          hit(key, x, 102, 118, 132, () => {
            prefs.driver = i;
            savePrefs();
            pulse = { key, t0: performance.now() };
            sound.fx.horn(520 + i * 70, { type: 'square', dur: 0.07, vol: 0.07, lp: 2400 }); // every driver has its own horn
          });
        }

        text('Staza', 136, 254, 16, 'rgba(255, 255, 255, 0.62)', 'left', 400);
        for (let i = 0; i < TRACKS.length; i++) {
          const def = TRACKS[i];
          const x = 136 + i * 256;
          const sel = i === prefs.track;
          const key = `t${i}`;
          const y = 266 + (pressed === key ? 3 : 0);
          card(x, y, 240, 158, sel ? '#f8fafc' : '#1a2a57', sel ? '#fbbf24' : null);
          g.drawImage(thumbs[i].c, x + 12, y + 10, 216, 92);
          text(def.name, x + 14, y + 120, fitPx(def.name, 18, 212), sel ? '#0f172a' : '#ffffff', 'left');
          const best = bests[def.id];
          const sub = best ? `Rekord: ${fmtTime(best)}` : def.blurb;
          text(sub, x + 14, y + 143, fitPx(sub, 14, 212, 400), sel ? '#475569' : 'rgba(255, 255, 255, 0.62)', 'left', 400);
          hit(key, x, 262, 240, 164, () => {
            prefs.track = i;
            savePrefs();
            sound.ui.tap();
          });
        }

        text('Brzina', 136, 446, 16, 'rgba(255, 255, 255, 0.62)', 'left', 400);
        rr(g, 136, 460, 330, 74, 14);
        g.fillStyle = '#1a2a57';
        g.fill();
        DIFF_IDS.forEach((id, i) => {
          const x = 140 + i * 108;
          const sel = prefs.diff === id;
          if (sel) {
            rr(g, x, 464, 106, 66, 11);
            g.fillStyle = '#fbbf24';
            g.fill();
          }
          text(DIFFS[id].name, x + 53, 497 + (pressed === `s${id}` ? 2 : 0), 20, sel ? '#1f1300' : '#ffffff');
          hit(`s${id}`, x, 460, 108, 74, () => {
            prefs.diff = id;
            savePrefs();
            sound.ui.tap();
          });
        });

        text('Automatski gas', 482, 446, 16, 'rgba(255, 255, 255, 0.62)', 'left', 400);
        rr(g, 482, 460, 170, 74, 14);
        g.fillStyle = '#1a2a57';
        g.fill();
        const on = prefs.autoGas;
        rr(g, 498, 479, 72, 36, 18);
        g.fillStyle = on ? '#22c55e' : '#475569';
        g.fill();
        g.beginPath();
        g.arc(on ? 552 : 516, 497, 14, 0, TAU);
        g.fillStyle = '#ffffff';
        g.fill();
        text(on ? 'Da' : 'Ne', 612, 497, 20, '#ffffff');
        hit('auto', 482, 460, 170, 74, () => {
          prefs.autoGas = !prefs.autoGas;
          savePrefs();
          sound.ui.tap();
        });

        const down = pressed === 'race' ? 4 : 0;
        rr(g, 668, 452, 220, 92, 18);
        g.fillStyle = '#b45309';
        g.fill();
        rr(g, 668, 446 + down, 220, 92 - down, 18);
        g.fillStyle = '#fbbf24';
        g.fill();
        outlined('KRENI!', 778, 492 + down, 40, '#1f1300', 'center', true, 0);
        hit('race', 668, 446, 220, 98, () => startRace());
      }

      function renderLoading() {
        menuBackdrop();
        outlined('TURBO KARTING', 512, 46, 46, '#fbbf24', 'center', true, 8);
        const def = TRACKS[prefs.track];
        text(def.name, 512, 270, 30, '#ffffff');
        text('Pripremam stazu...', 512, 312, 18, 'rgba(255, 255, 255, 0.62)', 'center', 400);
      }

      // ----------------------------------------------------- results --

      function renderResults(now, dt) {
        menuBackdrop();
        hits = [];
        const t = (now - res.t0) / 1000;
        const p = res.place;
        outlined(p === 1 ? 'Pobjeda!' : `${ordinal(p)} mjesto`, 512, 50, 44, p <= 3 ? '#fbbf24' : '#ffffff', 'center', true, 8);
        text(`${res.track.name}  ·  ${DIFFS[res.diff].name}  ·  ${fmtTime(res.time)}`, 512, 92, 17, 'rgba(255, 255, 255, 0.7)', 'center', 400);

        // podium
        const base = 486;
        const blocks = [
          { place: 2, x: 124, h: 96, col: '#cbd5e1', delay: 0.25 },
          { place: 1, x: 284, h: 136, col: '#fbbf24', delay: 0.5 },
          { place: 3, x: 444, h: 68, col: '#d4884a', delay: 0 },
        ];
        for (const b of blocks) {
          const e = clamp((t - b.delay) / 0.45, 0, 1);
          const h = b.h * (1 - (1 - e) ** 3);
          rr(g, b.x, base - h, 150, h + 10, 10);
          g.fillStyle = b.col;
          g.fill();
          g.fillStyle = 'rgba(0, 0, 0, 0.12)';
          g.fillRect(b.x, base - h + 14, 150, 4);
          if (h > 30) text(String(b.place), b.x + 75, base - h / 2 + 8, 40, '#1f2937', 'center', 600, true);
          const row = res.rows[b.place - 1];
          if (row && e >= 1) {
            const cx = b.x + 75;
            const cy = base - h - 36;
            kartIcon(row.di, cx, cy, -Math.PI / 2, 1.9, Math.max(0, Math.sin(now * 0.008 + b.place * 2)) * 3);
            if (row.human) {
              rr(g, cx - 26, base - h - 108, 52, 22, 11);
              g.fillStyle = '#ffffff';
              g.fill();
              text('TI', cx, base - h - 97, 13, '#0f172a');
            }
          }
        }

        // standings
        res.rows.forEach((row, i) => {
          const y = 118 + i * 52;
          const d = DRIVERS[row.di];
          rr(g, 636, y, 262, 46, 12);
          g.fillStyle = row.human ? d.kart : '#16244c';
          g.fill();
          text(String(i + 1), 660, y + 23, 20, '#ffffff', 'center', 600, true);
          const hs = S.heads[row.di].front;
          g.drawImage(hs.c, 702 - hs.ox * 0.95, y + 26 - hs.oy * 0.95, hs.w * 0.95, hs.h * 0.95);
          text(row.human ? `${d.name} (ti)` : d.name, 728, y + 23, 17, '#ffffff', 'left');
          text(fmtTime(row.time), 884, y + 23, 16, 'rgba(255, 255, 255, 0.85)', 'right', 400);
        });
        const best = bests[res.track.id];
        if (res.newBest) {
          rr(g, 636, 438, 262, 34, 17);
          g.fillStyle = '#fbbf24';
          g.fill();
          text('Novi rekord!', 767, 455, 17, '#1f1300');
        } else if (best) {
          text(`Rekord staze: ${fmtTime(best)}`, 767, 455, 15, 'rgba(255, 255, 255, 0.7)', 'center', 400);
        }

        // buttons
        const down1 = pressed === 'again' ? 4 : 0;
        rr(g, 272, 506, 230, 72, 16);
        g.fillStyle = '#b45309';
        g.fill();
        rr(g, 272, 500 + down1, 230, 72 - down1, 16);
        g.fillStyle = '#fbbf24';
        g.fill();
        text('Vozi opet', 387, 536 + down1, 24, '#1f1300');
        hit('again', 272, 500, 230, 78, () => startRace());
        const down2 = pressed === 'change' ? 4 : 0;
        rr(g, 522, 506, 230, 72, 16);
        g.fillStyle = '#0b1430';
        g.fill();
        rr(g, 522, 500 + down2, 230, 72 - down2, 16);
        g.fillStyle = '#2b4290';
        g.fill();
        text('Druga staza', 637, 536 + down2, 24, '#ffffff');
        hit('change', 522, 500, 230, 78, () => toMenu());

        // confetti
        if (cN > 0) {
          for (let i = 0; i < cN; ) {
            cVY[i] += 60 * dt;
            cX[i] += cVX[i] * dt;
            cY[i] += cVY[i] * dt;
            cR[i] += cVR[i] * dt;
            if (cY[i] > H + 20) {
              cN--;
              cX[i] = cX[cN];
              cY[i] = cY[cN];
              cVX[i] = cVX[cN];
              cVY[i] = cVY[cN];
              cR[i] = cR[cN];
              cVR[i] = cVR[cN];
              cC[i] = cC[cN];
              continue;
            }
            const c = Math.cos(cR[i]) * dpr;
            const s = Math.sin(cR[i]) * dpr;
            g.setTransform(c, s, -s * Math.abs(Math.cos(cR[i] * 1.7)), c * Math.abs(Math.cos(cR[i] * 1.7)), cX[i] * dpr, cY[i] * dpr);
            g.fillStyle = CONF_COLS[cC[i]];
            g.fillRect(-5, -3, 10, 6);
            i++;
          }
          screenT();
        }
      }

      /** Back to the start screen from a race, the loading card or the podium. */
      function toMenu() {
        for (const id of timers) clearTimeout(id);
        timers.clear();
        engineStop();
        sound.ui.back();
        R = null;
        res = null;
        cN = 0;
        pN = 0;
        screen = 'menu';
        pressed = null;
        pointers.clear();
        for (const key in held) held[key] = 0;
        keys.clear();
        ctx.setBusy(false);
        render(performance.now(), 0);
        invalidate();
      }

      function startConfetti() {
        cN = CONF;
        for (let i = 0; i < CONF; i++) {
          cX[i] = Math.random() * W;
          cY[i] = -20 - Math.random() * H * 0.8;
          cVX[i] = (Math.random() - 0.5) * 80;
          cVY[i] = 60 + Math.random() * 110;
          cR[i] = Math.random() * TAU;
          cVR[i] = (Math.random() - 0.5) * 10;
          cC[i] = Math.floor(Math.random() * CONF_COLS.length);
        }
      }

      // -------------------------------------------------------- race --

      function startRace() {
        sound.ui.tap();
        screen = 'loading';
        hits = [];
        pressed = null;
        res = null;
        cN = 0;
        render(performance.now(), 0);
        later(() => {
          if (!W) return;
          const def = TRACKS[prefs.track];
          if (!built || built.id !== def.id) {
            if (built) {
              built.world.width = 0;
              built.world.height = 0;
            }
            const T = buildTrack(def);
            built = { id: def.id, T, world: paintWorld(T), map: paintMap(def, 170, 118, 2, false) };
          }
          newRace();
          screen = 'race';
          acc = 0;
          ctx.setBusy(true);
          engineStart();
          invalidate();
        }, 60);
      }

      function makeKart(T, di, human, slot) {
        const geo = T.geo;
        const i = idxAt(geo, slot.s);
        const x = geo.cx[i] + geo.nx[i] * slot.lat;
        const y = geo.cy[i] + geo.ny[i] * slot.lat;
        const h = geo.ang[i];
        return {
          di, human, auto: !human, x, y, h, px: x, py: y, ph: h, z: 0, pz: 0, vx: 0, vy: 0, vz: 0,
          speed: 0, steer: 0, roll: 0, idx: i, d: slot.lat, s: i * geo.ds, total: i * geo.ds - geo.L, lapMax: 0,
          drift: 0, charge: 0, stage: 0, driftLock: false, boostT: 0, boostPow: 1, flameT: 0, turboT: 0,
          spinT: 0, spinA: 0, spinDir: 1, stickyT: 0, shieldT: 0, magnetT: 0, target: null,
          item: null, pending: null, rollT: 0, rollTick: 0, padCd: 0, bumpCd: 0, air: 0,
          place: 1, finished: false, finishTime: 0, top: 300, inWater: false, wasWater: false,
          stuckT: 0, revT: 0, rocket: false,
          in: { steer: 0, gas: 0, brake: 0, drift: false, use: false },
          ai: { skill: 1, bias: (Math.random() - 0.5) * 0.5, wf: 0.2 + Math.random() * 0.3, ph: Math.random() * TAU, itemAt: 0, drifty: Math.random() < 0.65 },
        };
      }

      function newRace() {
        const T = built.T;
        const D = DIFFS[prefs.diff];
        const rivals = [];
        for (let i = 0; i < DRIVERS.length; i++) if (i !== prefs.driver) rivals.push(i);
        for (let i = rivals.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [rivals[i], rivals[j]] = [rivals[j], rivals[i]];
        }
        const skills = [1.0, 0.985, 0.97, 0.955, 0.94];
        const karts = [];
        let r = 0;
        for (let slot = 0; slot < 6; slot++) {
          const human = slot === PLAYER_SLOT;
          const k = makeKart(T, human ? prefs.driver : rivals[r], human, T.slots[slot]);
          if (human) k.top = D.top;
          else {
            k.ai.skill = skills[r];
            k.top = D.top * D.ai * k.ai.skill;
            r++;
          }
          karts.push(k);
        }
        for (const row of T.gifts) {
          for (const b of row.boxes) {
            b.alive = true;
            b.t = 1;
          }
        }
        pN = 0;
        const player = karts[PLAYER_SLOT];
        R = {
          T, geo: T.geo, D, diff: prefs.diff, karts, player, order: karts.slice(),
          phase: 'countdown', count: 3.9, time: 0, tickN: 0, puddles: [], banner: null, finishT: 0,
          autoGas: prefs.autoGas, tip: TIPS[Math.floor(Math.random() * TIPS.length)], wrongT: 0,
        };
        cam.a = player.h;
        cam.lx = 0;
        cam.ly = 0;
        cam.z = 1.06;
        cam.shake = 0;
        rank();
      }

      function setBanner(textStr, color, dur) {
        R.banner = { text: textStr, color, dur, t: 0 };
      }

      function playerGas() {
        return R.autoGas || held.gas > 0 || held.drift > 0 || keys.has('ArrowUp');
      }

      function playerInput(k) {
        const left = held.left > 0 || keys.has('ArrowLeft');
        const right = held.right > 0 || keys.has('ArrowRight');
        const brake = held.brake > 0 || keys.has('ArrowDown');
        const drift = held.drift > 0 || keys.has('Shift') || keys.has('x') || keys.has('X');
        k.in.steer = (right ? 1 : 0) - (left ? 1 : 0);
        k.in.brake = brake ? 1 : 0;
        k.in.gas = brake ? 0 : playerGas() || drift ? 1 : 0;
        k.in.drift = drift;
        if (itemTap) k.in.use = true;
        itemTap = false;
        // a little help on Easy when far behind
        const lead = R.order[0];
        const gap = lead === k ? 0 : lead.total - k.total;
        k.top = R.D.top * (R.diff === 'easy' && gap > 500 ? 1.07 : 1);
      }

      /** Where a computer driver wants to steer: toward a point ahead on its line. */
      function aimFor(k) {
        const geo = R.geo;
        const T = R.T;
        const spd = Math.max(0, k.speed);
        const look = 60 + spd * 0.36;
        const i = idxAt(geo, k.s + look);
        let lat = k.human ? geo.line[i] * T.half * 0.7 : geo.line[i] * T.half * 0.8 + k.ai.bias * T.half + Math.sin(R.time * k.ai.wf + k.ai.ph) * 0.16 * T.half;
        for (const p of R.puddles) {
          let ds = p.s - k.s;
          if (ds < -geo.L / 2) ds += geo.L;
          else if (ds > geo.L / 2) ds -= geo.L;
          if (ds > 0 && ds < look + 80 && Math.abs(p.lat - lat) < 46) lat += (lat >= p.lat ? 1 : -1) * 56;
        }
        for (const o of R.karts) {
          if (o === k) continue;
          let ds = o.s - k.s;
          if (ds < -geo.L / 2) ds += geo.L;
          else if (ds > geo.L / 2) ds -= geo.L;
          if (ds > 0 && ds < 80 && Math.abs(o.d - lat) < 30) lat = o.d + (lat >= o.d ? 34 : -34);
        }
        lat = clamp(lat, -T.half * 0.78, T.half * 0.78);
        const tx = geo.cx[i] + geo.nx[i] * lat;
        const ty = geo.cy[i] + geo.ny[i] * lat;
        const diff = wrapA(Math.atan2(ty - k.y, tx - k.x) - k.h);
        return { steer: clamp(diff * 2.6, -1, 1), diff, curv: geo.ks[idxAt(geo, k.s + 90)] };
      }

      function aiInput(k) {
        const aim = aimFor(k);
        const spd = Math.max(0, k.speed);
        k.in.steer = aim.steer;
        k.in.gas = 1;
        k.in.brake = 0;
        k.in.drift = false;
        if (spd < 25 && k.spinT <= 0) k.stuckT += STEP;
        else k.stuckT = 0;
        if (k.stuckT > 1.2) {
          k.revT = 0.8;
          k.stuckT = 0;
        }
        if (k.revT > 0) {
          k.revT -= STEP;
          k.in.gas = 0;
          k.in.brake = 1;
          k.in.steer = -k.in.steer;
        }
        if (!k.human && k.ai.drifty && R.diff !== 'easy' && spd > 250) {
          if (Math.abs(aim.curv) > 1 / 300 && Math.sign(aim.curv) === Math.sign(k.in.steer)) k.in.drift = true;
          else if (k.drift) k.in.drift = Math.abs(aim.curv) > 1 / 430;
        }
        if (!k.human) {
          const D = R.D;
          const gap = k.total - R.player.total;
          const band = gap > 0 ? lerp(1, D.ahead, clamp(gap / 900, 0, 1)) : lerp(1, D.behind, clamp(-gap / 900, 0, 1));
          k.top = D.top * D.ai * k.ai.skill * band;
          aiItems(k);
        }
      }

      function aiItems(k) {
        if (!k.item || R.time < k.ai.itemAt) return;
        const geo = R.geo;
        let use = R.time > k.ai.itemAt + 7;
        if (k.item === 'turbo') {
          let mk = 0;
          for (let o = 40; o <= 320; o += 40) mk = Math.max(mk, Math.abs(geo.ks[idxAt(geo, k.s + o)]));
          use = use || mk < 1 / 600;
        } else if (k.item === 'shield') use = true;
        else if (k.item === 'honey') use = use || R.karts.some((o) => o !== k && k.total - o.total > 40 && k.total - o.total < 380);
        else if (k.item === 'magnet') use = use || R.karts.some((o) => o.place === k.place - 1 && o.total - k.total < 700);
        if (use) useItem(k);
      }

      function rollFor(place) {
        const table =
          place === 1 ? [['shield', 0.4], ['honey', 0.45], ['turbo', 0.15]]
            : place <= 3 ? [['turbo', 0.32], ['shield', 0.24], ['honey', 0.24], ['magnet', 0.2]]
              : [['turbo', 0.45], ['magnet', 0.33], ['shield', 0.15], ['honey', 0.07]];
        let r = Math.random();
        for (const [it, p] of table) {
          if ((r -= p) <= 0) return it;
        }
        return table[0][0];
      }

      function pickItem(k) {
        let item = rollFor(k.place);
        if (!k.human && item === 'honey' && !R.D.honey) item = 'shield';
        if (k.human) {
          k.rollT = 1.0;
          k.rollTick = 0;
          k.pending = item;
          sfx.pickup();
        } else {
          k.item = item;
          k.ai.itemAt = R.time + (1.2 + Math.random() * 3) / R.D.aiItems;
        }
      }

      function ahead(k) {
        for (const o of R.karts) if (o.place === k.place - 1) return o;
        return null;
      }

      function giveBoost(k, t, pow) {
        if (k.boostT <= 0 || pow >= k.boostPow) k.boostPow = pow;
        k.boostT = Math.max(k.boostT, t);
        k.flameT = Math.max(k.flameT, t);
        const fx = Math.cos(k.h);
        const fy = Math.sin(k.h);
        k.vx += fx * 50;
        k.vy += fy * 50;
      }

      function useItem(k) {
        const it = k.item;
        if (!it || k.rollT > 0) return;
        k.item = null;
        if (it === 'turbo') {
          k.turboT = 1.5;
          giveBoost(k, 1.5, 1.5);
          sfxFrom(k, 'turbo');
        } else if (it === 'shield') {
          k.shieldT = 5;
          k.stickyT = 0;
          sfxFrom(k, 'shield');
        } else if (it === 'honey') {
          if (R.puddles.length >= 8) R.puddles.shift();
          const fx = Math.cos(k.h);
          const fy = Math.sin(k.h);
          R.puddles.push({ x: k.x - fx * 32, y: k.y - fy * 32, r: 26, age: 0, owner: k, hits: 0, s: (k.s - 32 + R.geo.L) % R.geo.L, lat: k.d });
          for (let n = 0; n < 6; n++) emit(5, k.x - fx * 32, k.y - fy * 32, (Math.random() - 0.5) * 120, (Math.random() - 0.5) * 120, 0.4, 7, -6);
          sfxFrom(k, 'honey');
        } else if (it === 'magnet') {
          k.magnetT = 1.8;
          k.target = ahead(k);
          sfxFrom(k, 'magnet');
        }
      }

      function spin(k) {
        if (k.spinT > 0 || k.shieldT > 0) return;
        k.spinT = SPIN_TIME;
        k.spinDir = Math.random() < 0.5 ? -1 : 1;
        k.drift = 0;
        k.charge = 0;
        sfxFrom(k, 'wobble');
      }

      function endDrift(k, keep = true) {
        if (keep && k.charge >= CH2) {
          giveBoost(k, 1.0, 1.32);
          if (k.human) sfx.mini(2);
        } else if (keep && k.charge >= CH1) {
          giveBoost(k, 0.55, 1.24);
          if (k.human) sfx.mini(1);
        }
        k.drift = 0;
        k.charge = 0;
        k.stage = 0;
        k.driftLock = true;
      }

      function land(k) {
        if (k.air > 0.3) {
          for (let n = 0; n < 8; n++) {
            const a = Math.random() * TAU;
            emit(R.T.themeId === 'snow' ? 9 : 0, k.x, k.y, Math.cos(a) * 90, Math.sin(a) * 90, 0.5, 10, 26);
          }
          if (k.human) {
            sfx.land();
            cam.shake = 4;
          }
        }
        k.air = 0;
      }

      function physics(k) {
        const T = R.T;
        const geo = R.geo;
        const D = R.D;
        const dt = STEP;
        const inp = k.in;
        if (k.boostT > 0) k.boostT -= dt;
        if (k.flameT > 0) k.flameT -= dt;
        if (k.turboT > 0) k.turboT -= dt;
        if (k.stickyT > 0) k.stickyT -= dt;
        if (k.shieldT > 0) k.shieldT -= dt;
        if (k.magnetT > 0) {
          k.magnetT -= dt;
          k.target = ahead(k);
        }
        if (k.padCd > 0) k.padCd -= dt;
        if (k.bumpCd > 0) k.bumpCd -= dt;
        if (k.rollT > 0) {
          k.rollT -= dt;
          k.rollTick -= dt;
          if (k.human && k.rollTick <= 0) {
            k.rollTick = 0.09;
            sfx.tick();
          }
          if (k.rollT <= 0) {
            k.item = k.pending;
            k.pending = null;
            if (k.human) sfx.ready();
          }
        }
        const spinning = k.spinT > 0;
        if (spinning) {
          k.spinT -= dt;
          const f = 1 - Math.max(0, k.spinT) / SPIN_TIME;
          k.spinA = k.spinT > 0 ? k.spinDir * TAU * 2 * (1 - (1 - f) * (1 - f)) : 0;
        }
        if (inp.use) {
          inp.use = false;
          if (!spinning) useItem(k);
        }
        const steerIn = spinning ? 0 : inp.steer;
        k.steer += clamp(steerIn - k.steer, -7 * dt, 7 * dt);
        const fx = Math.cos(k.h);
        const fy = Math.sin(k.h);
        let vF = k.vx * fx + k.vy * fy;
        let vR = -k.vx * fy + k.vy * fx;
        const grounded = k.z <= 0;
        const off = Math.abs(k.d) > T.half + 4;
        let top = k.top;
        if (off && grounded) top *= k.boostT > 0 ? 0.85 : 0.58;
        if (k.stickyT > 0) top *= 0.5;
        if (k.inWater && grounded) top *= 0.62;
        if (k.boostT > 0) top *= k.boostPow;
        if (k.magnetT > 0) top *= 1.22;
        const gas = spinning ? 0 : inp.gas;
        const brake = spinning ? 0 : inp.brake;
        if (grounded) {
          if (gas > 0 && vF < top) vF = Math.min(top, vF + (330 * (1 - (0.6 * Math.max(0, vF)) / top) + (k.boostT > 0 ? 650 : 0)) * dt * gas);
          else if (vF > top) vF = Math.max(top, vF - 320 * dt);
          if (brake) vF = vF > 0 ? Math.max(-100, vF - 640 * dt) : Math.max(-120, vF - 240 * dt);
          if (!gas && !brake) vF *= Math.exp(-0.9 * dt);
          if (spinning) vF *= Math.exp(-2.6 * dt);
        }
        // drift: hold the button and steer; let go for a mini-turbo
        if (k.drift) {
          if (!inp.drift || vF < 110 || spinning) endDrift(k, !spinning);
          else {
            k.charge += dt * (0.8 + 0.7 * Math.max(0, k.steer * k.drift));
            const stage = k.charge >= CH2 ? 2 : k.charge >= CH1 ? 1 : 0;
            if (stage > k.stage) {
              k.stage = stage;
              if (k.human) sfx.charged(stage);
            }
          }
        } else if (inp.drift && !k.driftLock && grounded && !spinning && vF > 160 && Math.abs(inp.steer) > 0.2) {
          k.drift = Math.sign(inp.steer);
          k.charge = 0;
          k.stage = 0;
          k.vz = 70;
          k.z = 0.01;
          if (k.human) sfx.hop();
        }
        if (!inp.drift) k.driftLock = false;
        let st = k.steer;
        if (k.drift) st = k.drift * (0.62 + 0.48 * k.steer * k.drift);
        let turn = st * 2.45 * clamp(Math.abs(vF) / 140, 0, 1) * (1 - 0.14 * clamp(vF / 400, 0, 1.3)) * (k.drift ? 1.32 : 1);
        if (!grounded && !k.drift) turn *= 0.4;
        if (vF < 0) turn = -turn;
        if (k.human && !k.auto && D.assist && grounded && !k.drift && !spinning && vF > 60) {
          const edge = Math.abs(k.d) / T.half;
          if (edge > 0.55) {
            const want = geo.ang[k.idx] - Math.sign(k.d) * 0.3;
            turn += clamp(wrapA(want - k.h), -0.8, 0.8) * (edge - 0.55) * 4;
          }
        }
        const grip = k.drift ? 2.4 : !grounded ? 0.6 : off ? 7 : 11;
        vR *= Math.exp(-grip * dt);
        k.vx = fx * vF - fy * vR;
        k.vy = fy * vF + fx * vR;
        if (k.magnetT > 0 && k.target && !k.target.finished) {
          const dx = k.target.x - k.x;
          const dy = k.target.y - k.y;
          const d = Math.hypot(dx, dy);
          if (d > 34 && d < 1300) {
            k.vx += (dx / d) * 420 * dt;
            k.vy += (dy / d) * 420 * dt;
          }
        }
        k.h = wrapA(k.h + turn * dt);
        k.x += k.vx * dt;
        k.y += k.vy * dt;
        if (k.z > 0 || k.vz > 0) {
          k.vz -= 980 * dt;
          k.z += k.vz * dt;
          k.air += dt;
          if (k.z <= 0) {
            k.z = 0;
            k.vz = 0;
            land(k);
          }
        }
        const roll = k.drift ? k.drift * 1.1 : k.steer * clamp(vF / 300, 0, 1);
        k.roll += (roll - k.roll) * Math.min(1, 10 * dt);
        k.speed = vF;
        locate(k);
        walls(k);
      }

      function locate(k) {
        const geo = R.geo;
        const N = geo.N;
        let best = k.idx;
        let bd = Infinity;
        for (let o = -12; o <= 12; o++) {
          const i = (k.idx + o + N) % N;
          const dx = k.x - geo.cx[i];
          const dy = k.y - geo.cy[i];
          const d2 = dx * dx + dy * dy;
          if (d2 < bd) {
            bd = d2;
            best = i;
          }
        }
        if (bd > 200 * 200) {
          for (let i = 0; i < N; i++) {
            const dx = k.x - geo.cx[i];
            const dy = k.y - geo.cy[i];
            const d2 = dx * dx + dy * dy;
            if (d2 < bd) {
              bd = d2;
              best = i;
            }
          }
        }
        k.idx = best;
        const dx = k.x - geo.cx[best];
        const dy = k.y - geo.cy[best];
        k.d = dx * geo.nx[best] + dy * geo.ny[best];
        let s = best * geo.ds + dx * geo.tx[best] + dy * geo.ty[best];
        if (s < 0) s += geo.L;
        else if (s >= geo.L) s -= geo.L;
        let delta = s - k.s;
        if (delta < -geo.L / 2) delta += geo.L;
        else if (delta > geo.L / 2) delta -= geo.L;
        k.total += delta;
        k.s = s;
      }

      function walls(k) {
        const geo = R.geo;
        const T = R.T;
        const i = k.idx;
        const lim = T.half + T.margin - KR * 0.6;
        const ad = Math.abs(k.d);
        if (ad <= lim) return;
        const sg = Math.sign(k.d);
        const pen = ad - lim;
        const nx = geo.nx[i] * sg;
        const ny = geo.ny[i] * sg;
        k.x -= nx * pen;
        k.y -= ny * pen;
        k.d -= sg * pen;
        const vn = k.vx * nx + k.vy * ny;
        if (vn > 0) {
          k.vx -= nx * vn * 1.45;
          k.vy -= ny * vn * 1.45;
          k.vx *= 0.9;
          k.vy *= 0.9;
          const rel = wrapA(k.h - geo.ang[i]);
          const want = geo.ang[i] + (Math.abs(rel) > Math.PI / 2 ? Math.PI : 0);
          k.h = wrapA(k.h + clamp(wrapA(want - k.h), -0.25, 0.25) * 0.5);
          if (vn > 50) {
            if (k.human && k.bumpCd <= 0) {
              sfx.bump(Math.min(1, vn / 300));
              cam.shake = Math.min(6, vn / 40);
              k.bumpCd = 0.3;
            }
            for (let n = 0; n < 3; n++) emit(R.T.themeId === 'snow' ? 9 : 0, k.x + nx * 14, k.y + ny * 14, -nx * 60 + (Math.random() - 0.5) * 80, -ny * 60 + (Math.random() - 0.5) * 80, 0.45, 9, 20);
          }
        }
      }

      function collide() {
        const ks = R.karts;
        const min = KR * 2;
        for (let a = 0; a < ks.length; a++) {
          for (let b = a + 1; b < ks.length; b++) {
            const A = ks[a];
            const B = ks[b];
            if (Math.abs(A.z - B.z) > 14) continue;
            const dx = B.x - A.x;
            const dy = B.y - A.y;
            const d2 = dx * dx + dy * dy;
            if (d2 >= min * min || d2 < 1e-6) continue;
            const d = Math.sqrt(d2);
            const nx = dx / d;
            const ny = dy / d;
            const ov = (min - d) / 2;
            A.x -= nx * ov;
            A.y -= ny * ov;
            B.x += nx * ov;
            B.y += ny * ov;
            const rel = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
            if (rel < 0) {
              const j = -rel * 0.62;
              A.vx -= nx * j;
              A.vy -= ny * j;
              B.vx += nx * j;
              B.vy += ny * j;
              if (-rel > 60) {
                if (A.turboT > 0) spin(B);
                if (B.turboT > 0) spin(A);
              }
              if ((A.human || B.human) && -rel > 35 && R.player.bumpCd <= 0) {
                sfx.bump(Math.min(1, -rel / 260));
                R.player.bumpCd = 0.25;
              }
            }
          }
        }
      }

      const sdiff = (a, b) => {
        let d = a - b;
        const L = R.geo.L;
        if (d > L / 2) d -= L;
        else if (d < -L / 2) d += L;
        return d;
      };

      function features(k) {
        const T = R.T;
        const grounded = k.z <= 0;
        if (grounded && k.padCd <= 0) {
          for (const p of T.boosts) {
            const dx = k.x - p.x;
            const dy = k.y - p.y;
            const u = dx * p.tx + dy * p.ty;
            const v = -dx * p.ty + dy * p.tx;
            if (Math.abs(u) < 38 && Math.abs(v) < 28) {
              giveBoost(k, 0.95, 1.42);
              k.padCd = 0.5;
              if (k.human) sfx.pad();
              break;
            }
          }
        }
        if (grounded && k.speed > 110 && Math.abs(k.d) < T.half + 10) {
          for (const r of T.ramps) {
            const ds = sdiff(k.s, r.s);
            if (ds > -20 && ds < 22) {
              const hump = r.kind === 'hump';
              k.vz = (hump ? 120 : 165) + k.speed * (hump ? 0.3 : 0.42);
              k.z = 0.5;
              k.air = 0;
              if (k.drift) endDrift(k);
              if (k.human) sfx.jump();
              break;
            }
          }
        }
        k.inWater = false;
        for (const f of T.fords) {
          if (Math.abs(sdiff(k.s, f.s)) < f.half) {
            k.inWater = true;
            if (grounded && Math.abs(k.speed) > 40) {
              emit(6, k.x + (Math.random() - 0.5) * 20, k.y + (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 160, (Math.random() - 0.5) * 160, 0.5, 9, 10);
              if (k.human && !k.wasWater) sfx.splash();
            }
          }
        }
        k.wasWater = k.inWater && grounded;
        if (k.z < 30) {
          for (const row of T.gifts) {
            if (Math.abs(sdiff(k.s, row.s)) > 40) continue;
            for (const b of row.boxes) {
              if (!b.alive) continue;
              const dx = k.x - b.x;
              const dy = k.y - b.y;
              if (dx * dx + dy * dy > (KR + 13) ** 2) continue;
              b.alive = false;
              b.t = 0;
              for (let n = 0; n < 9; n++) {
                const a = (n / 9) * TAU;
                emit(7, b.x, b.y, Math.cos(a) * 140, Math.sin(a) * 140, 0.45, 10, -8);
              }
              if (!k.item && k.rollT <= 0) pickItem(k);
              else if (k.human) sfx.pop(0.6);
            }
          }
        }
        if (grounded) {
          for (let n = R.puddles.length - 1; n >= 0; n--) {
            const p = R.puddles[n];
            if (p.owner === k && p.age < 1.2) continue;
            const dx = k.x - p.x;
            const dy = k.y - p.y;
            if (dx * dx + dy * dy > (p.r + 6) ** 2) continue;
            if (k.shieldT > 0) {
              R.puddles.splice(n, 1);
              for (let m = 0; m < 6; m++) emit(5, p.x, p.y, (Math.random() - 0.5) * 160, (Math.random() - 0.5) * 160, 0.4, 7, -6);
              sfxFrom(k, 'pop');
              continue;
            }
            if (k.stickyT <= 0) {
              k.stickyT = 1.3;
              if (k.drift) endDrift(k, false);
              p.hits++;
              sfxFrom(k, 'wobble');
              if (p.hits >= 3) R.puddles.splice(n, 1);
            }
          }
        }
      }

      function progress(k) {
        if (k.finished) return;
        const L = R.geo.L;
        const lap = Math.floor(k.total / L) + 1;
        if (lap <= k.lapMax) return;
        k.lapMax = lap;
        if (lap > LAPS) {
          finishKart(k);
          return;
        }
        if (k.human && lap >= 2) {
          if (lap === LAPS) {
            setBanner('Zadnji krug!', '#fbbf24', 1.6);
            sfx.finalLap();
          } else {
            setBanner(`Krug ${lap}`, '#ffffff', 1.3);
            sfx.lap();
          }
        }
      }

      function finishKart(k) {
        k.finished = true;
        const over = k.total - LAPS * R.geo.L;
        k.finishTime = Math.max(0, R.time - over / Math.max(60, Math.hypot(k.vx, k.vy)));
        if (k.human) {
          R.phase = 'finish';
          R.finishT = 0;
          k.auto = true;
          if (k.drift) endDrift(k, false);
          rank();
          setBanner(k.place === 1 ? 'Pobjeda!' : `${ordinal(k.place)} mjesto!`, k.place <= 3 ? '#fbbf24' : '#ffffff', 3.6);
          sfx.finish(k.place);
        }
      }

      function rank() {
        const o = R.order;
        o.sort((a, b) => (a.finished && b.finished ? a.finishTime - b.finishTime : a.finished ? -1 : b.finished ? 1 : b.total - a.total));
        for (let i = 0; i < o.length; i++) o[i].place = i + 1;
      }

      function endRace() {
        const L = R.geo.L;
        for (const k of R.karts) {
          if (k.finished) continue;
          const avg = Math.max(150, k.total / Math.max(1, R.time));
          k.finishTime = R.time + (LAPS * L - k.total) / avg;
          k.finished = true;
        }
        rank();
        const p = R.player;
        const id = R.T.def.id;
        const prev = bests[id];
        const newBest = !prev || p.finishTime < prev;
        if (newBest) {
          bests[id] = p.finishTime;
          store.set('best', bests);
        }
        res = {
          place: p.place, time: p.finishTime, newBest, track: R.T.def, diff: R.diff,
          rows: R.order.map((k) => ({ di: k.di, human: k.human, time: k.finishTime })),
          t0: performance.now(),
        };
        engineStop();
        R = null;
        pN = 0;
        screen = 'results';
        pointers.clear();
        for (const key in held) held[key] = 0;
        keys.clear();
        ctx.setBusy(false);
        if (res.place <= 3) startConfetti();
        invalidate();
      }

      function emit(kind, x, y, vx, vy, life, size, grow) {
        if (pN >= PMAX) return;
        const i = pN++;
        pX[i] = x;
        pY[i] = y;
        pVX[i] = vx;
        pVY[i] = vy;
        pLife[i] = life;
        pMax[i] = life;
        pSize[i] = size;
        pGrow[i] = grow;
        pKind[i] = kind;
      }

      function stepParticles() {
        const dt = STEP;
        for (let i = 0; i < pN; ) {
          pLife[i] -= dt;
          if (pLife[i] <= 0) {
            pN--;
            pX[i] = pX[pN];
            pY[i] = pY[pN];
            pVX[i] = pVX[pN];
            pVY[i] = pVY[pN];
            pLife[i] = pLife[pN];
            pMax[i] = pMax[pN];
            pSize[i] = pSize[pN];
            pGrow[i] = pGrow[pN];
            pKind[i] = pKind[pN];
            continue;
          }
          pX[i] += pVX[i] * dt;
          pY[i] += pVY[i] * dt;
          pVX[i] *= 0.95;
          pVY[i] *= 0.95;
          pSize[i] = Math.max(0.5, pSize[i] + pGrow[i] * dt);
          i++;
        }
      }

      function emitFor(k) {
        const dx = k.x - R.player.x;
        const dy = k.y - R.player.y;
        if (dx * dx + dy * dy > 900 * 900) return;
        const fx = Math.cos(k.h);
        const fy = Math.sin(k.h);
        const rx = k.x - fx * 17;
        const ry = k.y - fy * 17;
        const tick = R.tickN;
        const rnd = () => Math.random() - 0.5;
        if (k.drift && k.z <= 1) {
          const stage = k.charge >= CH2 ? 2 : k.charge >= CH1 ? 1 : 0;
          for (const side of [-1, 1]) {
            const wx = rx - fy * side * 12;
            const wy = ry + fx * side * 12;
            if (stage) emit(stage === 2 ? 2 : 1, wx, wy, -fx * 60 + rnd() * 150, -fy * 60 + rnd() * 150, 0.22 + Math.random() * 0.15, 9 + Math.random() * 4, -12);
            else if (tick % 4 === 0) emit(8, wx, wy, -fx * 30, -fy * 30, 0.45, 7, 16);
          }
          if (k.human && stage && tick % 5 === 0) sfx.spark(stage);
        }
        if (k.flameT > 0 && tick % 2 === 0) {
          emit(Math.random() < 0.5 ? 3 : 4, rx - fx * 12 + rnd() * 8, ry - fy * 12 + rnd() * 8, -fx * 140 + k.vx * 0.3, -fy * 140 + k.vy * 0.3, 0.22, k.turboT > 0 ? 12 : 8, -18);
        }
        if (Math.abs(k.d) > R.T.half + 4 && k.z <= 0 && Math.abs(k.speed) > 100 && tick % 3 === 0) {
          emit(R.T.themeId === 'snow' ? 9 : 0, rx + rnd() * 16, ry + rnd() * 16, -fx * 40 + rnd() * 40, -fy * 40 + rnd() * 40, 0.55, 8, 22);
        }
        if (k.stickyT > 0 && tick % 6 === 0) emit(5, k.x + rnd() * 18, k.y + rnd() * 18, rnd() * 40, rnd() * 40, 0.6, 7, -4);
      }

      function stepRace() {
        for (const k of R.karts) {
          k.px = k.x;
          k.py = k.y;
          k.ph = k.h;
          k.pz = k.z;
        }
        R.tickN++;
        if (R.phase === 'countdown') {
          const before = Math.ceil(R.count);
          R.count -= STEP;
          const after = Math.ceil(R.count);
          if (after !== before && after >= 1 && after <= 3) sfx.beep(false);
          if (R.count < 1) R.player.rocket = playerGas() && (R.player.rocket || R.count > 0.9);
          if (R.count <= 0) {
            R.phase = 'race';
            sfx.beep(true);
            setBanner('KRENI!', '#22c55e', 0.9);
            for (const k of R.karts) {
              if (k.human ? k.rocket : Math.random() < 0.45) giveBoost(k, 0.7, 1.3);
            }
          }
          stepParticles();
          return;
        }
        R.time += STEP;
        for (const k of R.karts) {
          if (k.auto) aiInput(k);
          else playerInput(k);
          physics(k);
        }
        collide();
        for (const k of R.karts) {
          features(k);
          progress(k);
          emitFor(k);
        }
        rank();
        for (let n = R.puddles.length - 1; n >= 0; n--) {
          R.puddles[n].age += STEP;
          if (R.puddles[n].age > 16) R.puddles.splice(n, 1);
        }
        for (const row of R.T.gifts) {
          for (const b of row.boxes) {
            b.t += STEP;
            if (!b.alive && b.t > 1.1) {
              b.alive = true;
              b.t = 0;
            }
          }
        }
        stepParticles();
        if (R.banner) {
          R.banner.t += STEP;
          if (R.banner.t > R.banner.dur) R.banner = null;
        }
        const p = R.player;
        if (!p.finished) {
          const back = Math.cos(p.h - R.geo.ang[p.idx]) < -0.35 && Math.hypot(p.vx, p.vy) > 30;
          R.wrongT = back ? R.wrongT + STEP : Math.max(0, R.wrongT - STEP * 3);
        } else R.wrongT = 0;
        if (R.phase === 'finish') {
          R.finishT += STEP;
          if (R.finishT > 3.6) endRace();
        }
      }

      // ---------------------------------------------------- render race --

      function drawKart(k, alpha, now) {
        const ix = lerp(k.px, k.x, alpha);
        const iy = lerp(k.py, k.y, alpha);
        const ih = k.ph + wrapA(k.h - k.ph) * alpha;
        const iz = lerp(k.pz, k.z, alpha);
        proj(ix, iy);
        const sx = PX;
        const sy = PY;
        if (sx < -90 || sx > W + 90 || sy < -90 || sy > H + 90) return;
        const z = cam.z;
        proj(ix + iz * 0.45 + 2, iy + iz * 0.45 + 2);
        spr(S.shadow, PX, PY, ih + cam.rot, z * (1 - Math.min(0.35, iz * 0.006)));
        const f = HC / (HC - iz * z * 2.4);
        const bx = cam.ex + (sx - cam.ex) * f;
        const by = cam.ey + (sy - cam.ey) * f - iz * z * 0.5;
        const sc = z * f;
        const wob = k.stickyT > 0 ? Math.sin(now * 0.022) * 0.28 * Math.min(1, k.stickyT / 0.6) : 0;
        const r = ih + cam.rot + k.spinA + wob;
        const cr = Math.cos(r);
        const sr = Math.sin(r);
        if (k.flameT > 0) {
          const big = k.turboT > 0 ? 1.3 : 0.85;
          const fl = 0.85 + Math.random() * 0.3;
          sprXY(S.flame, bx - cr * 19 * sc, by - sr * 19 * sc, r, sc * big * fl, sc * big);
        }
        spr(S.wheels, bx, by, r, sc);
        const sa = k.steer * 0.45;
        for (const side of [-1, 1]) {
          const u = 11;
          const v = side * 11.5;
          spr(S.front, bx + (u * cr - v * sr) * sc, by + (u * sr + v * cr) * sc, r + sa, sc);
        }
        const rv = -k.roll * 1.8;
        spr(S.karts[k.di], bx - rv * sr * sc, by + rv * cr * sc, r, sc);
        const hu = -4;
        const hv = -k.roll * 2.6;
        const hx = bx + (hu * cr - hv * sr) * sc;
        const hy = by + (hu * sr + hv * cr) * sc - 8 * sc;
        const hs = sr < -0.2 ? S.heads[k.di].back : S.heads[k.di].front;
        const tilt = k.steer * 0.16 + (k.spinT > 0 ? Math.sin(now * 0.03) * 0.3 : 0) + wob * 0.6;
        spr(hs, hx, hy, tilt, sc * 0.95);
        if (k.shieldT > 0 && !(k.shieldT < 1.2 && Math.floor(now / 90) % 2 === 0)) {
          spr(S.bubble, bx, by - 4 * sc, now * 0.002, sc * (1 + Math.sin(now * 0.008) * 0.03));
        }
      }

      const kartOrder = [0, 1, 2, 3, 4, 5];
      const kartY = new Float32Array(6);

      function drawProps(now) {
        const T = R.T;
        const z = cam.z;
        const ex = cam.ex;
        const ey = cam.ey;
        const vr = cam.vr;
        for (const p of T.props) {
          if (Math.abs(p.x - cam.vx) > vr || Math.abs(p.y - cam.vy) > vr) continue;
          if (p.k === 'tree' || p.k === 'pine') {
            proj(p.x, p.y);
            const bx = PX;
            const by = PY;
            const f = leanF(p.h);
            const tx = ex + (bx - ex) * f;
            const ty = ey + (by - ey) * f;
            if (Math.max(bx, tx) < -70 || Math.min(bx, tx) > W + 70 || Math.max(by, ty) < -70 || Math.min(by, ty) > H + 70) continue;
            if (p.k === 'tree') {
              const f2 = leanF(p.h * 0.7);
              screenT();
              g.strokeStyle = '#6b4423';
              g.lineWidth = 6 * z;
              g.lineCap = 'round';
              g.beginPath();
              g.moveTo(bx, by);
              g.lineTo(ex + (bx - ex) * f2, ey + (by - ey) * f2);
              g.stroke();
              spr(S.trees[p.v], tx, ty, cam.rot, (p.r / 34) * z * f);
            } else {
              const sp = T.themeId === 'snow' ? S.pineSnow : S.pine;
              screenT();
              g.strokeStyle = '#5b3a1d';
              g.lineWidth = 5 * z;
              g.lineCap = 'round';
              g.beginPath();
              g.moveTo(bx, by);
              const f0 = leanF(p.h * 0.3);
              g.lineTo(ex + (bx - ex) * f0, ey + (by - ey) * f0);
              g.stroke();
              const tiers = [[0.32, 1], [0.62, 0.74], [0.92, 0.46]];
              for (let n = 0; n < 3; n++) {
                const fh = leanF(p.h * tiers[n][0]);
                spr(sp, ex + (bx - ex) * fh, ey + (by - ey) * fh, cam.rot + n * 0.35 + p.x, (p.r / 32) * tiers[n][1] * z * fh);
              }
            }
          } else if (p.k === 'house') {
            drawBox(p, T.themeId === 'snow' ? S.roofs.snow[0] : S.roofs[T.themeId][p.roof % S.roofs[T.themeId].length], p.wall);
          } else if (p.k === 'mosque') {
            drawBox(p, S.roofs.flat, '#f3eee4');
            proj(p.x, p.y);
            const f = leanF(p.h + p.dome * 0.5);
            const dx = ex + (PX - ex) * f;
            const dy = ey + (PY - ey) * f;
            spr(S.dome, dx, dy, cam.rot, (p.dome / 24) * z * f);
            const ft = leanF(p.h + p.dome + 16);
            const fb = leanF(p.h + p.dome * 0.9);
            screenT();
            g.strokeStyle = '#d4a017';
            g.lineWidth = 2.5 * z;
            g.beginPath();
            g.moveTo(ex + (PX - ex) * fb, ey + (PY - ey) * fb);
            g.lineTo(ex + (PX - ex) * ft, ey + (PY - ey) * ft);
            g.stroke();
          } else if (p.k === 'minaret') {
            drawMinaret(p);
          } else if (p.k === 'kiosk') {
            drawKiosk(p);
          } else if (p.k === 'snowman') {
            proj(p.x, p.y);
            const bx = PX;
            const by = PY;
            if (bx < -60 || bx > W + 60 || by < -60 || by > H + 60) continue;
            for (const [h, s] of [[12, S.ballBig], [31, S.ballMid], [46, S.ballHead]]) {
              const f = leanF(h);
              spr(s, ex + (bx - ex) * f, ey + (by - ey) * f, 0, z * f);
            }
          } else if (p.k === 'gantry') {
            drawGantry(p);
          }
        }
        screenT();
      }

      const HX = new Float32Array(4);
      const HY = new Float32Array(4);
      const TXs = new Float32Array(4);
      const TYs = new Float32Array(4);
      const darker = new Map();
      const darkOf = (col) => {
        let d = darker.get(col);
        if (!d) {
          d = shade(col, -0.24);
          darker.set(col, d);
        }
        return d;
      };

      function drawBox(p, roof, wallCol) {
        const ca = Math.cos(p.a);
        const sa = Math.sin(p.a);
        const hw = p.w / 2;
        const hd = p.d / 2;
        const f = leanF(p.h);
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < 4; i++) {
          const u = i === 0 || i === 3 ? -hw : hw;
          const v = i < 2 ? -hd : hd;
          proj(p.x + ca * u - sa * v, p.y + sa * u + ca * v);
          HX[i] = PX;
          HY[i] = PY;
          TXs[i] = cam.ex + (PX - cam.ex) * f;
          TYs[i] = cam.ey + (PY - cam.ey) * f;
          minX = Math.min(minX, PX, TXs[i]);
          maxX = Math.max(maxX, PX, TXs[i]);
          minY = Math.min(minY, PY, TYs[i]);
          maxY = Math.max(maxY, PY, TYs[i]);
        }
        if (maxX < -10 || minX > W + 10 || maxY < -10 || minY > H + 10) return;
        screenT();
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          const lnx = i === 1 ? 1 : i === 3 ? -1 : 0;
          const lny = i === 0 ? -1 : i === 2 ? 1 : 0;
          const wnx = ca * lnx - sa * lny;
          const wny = sa * lnx + ca * lny;
          const snx = wnx * cam.c - wny * cam.s;
          const sny = wnx * cam.s + wny * cam.c;
          const mx = (HX[i] + HX[j]) / 2;
          const my = (HY[i] + HY[j]) / 2;
          if (snx * (cam.ex - mx) + sny * (cam.ey - my) <= 0) continue;
          const lit = -wnx - wny > 0;
          g.beginPath();
          g.moveTo(HX[i], HY[i]);
          g.lineTo(HX[j], HY[j]);
          g.lineTo(TXs[j], TYs[j]);
          g.lineTo(TXs[i], TYs[i]);
          g.closePath();
          g.fillStyle = lit ? wallCol : darkOf(wallCol);
          g.fill();
          // two windows on the wall
          const len = i % 2 ? p.d : p.w;
          const nWin = len > 70 ? 3 : 2;
          g.beginPath();
          for (let w = 0; w < nWin; w++) {
            const a0 = (w + 0.3) / nWin;
            const a1 = (w + 0.7) / nWin;
            for (const [a, b] of [[a0, 0.4], [a1, 0.4], [a1, 0.72], [a0, 0.72]]) {
              const bx = HX[i] + (HX[j] - HX[i]) * a;
              const by = HY[i] + (HY[j] - HY[i]) * a;
              const tx = TXs[i] + (TXs[j] - TXs[i]) * a;
              const ty = TYs[i] + (TYs[j] - TYs[i]) * a;
              const x = bx + (tx - bx) * b;
              const y = by + (ty - by) * b;
              if (a === a0 && b === 0.4) g.moveTo(x, y);
              else g.lineTo(x, y);
            }
            g.closePath();
          }
          g.fillStyle = '#3b3027';
          g.fill();
        }
        const rcx = (TXs[0] + TXs[2]) / 2;
        const rcy = (TYs[0] + TYs[2]) / 2;
        sprXY(roof, rcx, rcy, p.a + cam.rot, (cam.z * f * p.w * 1.12) / 100, (cam.z * f * p.d * 1.16) / 70);
      }

      function drawMinaret(p) {
        proj(p.x, p.y);
        const bx = PX;
        const by = PY;
        const ex = cam.ex;
        const ey = cam.ey;
        const z = cam.z;
        const at = (h) => {
          const f = leanF(h);
          return [ex + (bx - ex) * f, ey + (by - ey) * f, f];
        };
        const [tx, ty, ft] = at(p.h);
        const [kx, ky] = at(p.h + 50);
        if (Math.max(bx, kx) < -60 || Math.min(bx, kx) > W + 60 || Math.max(by, ky) < -60 || Math.min(by, ky) > H + 60) return;
        const dx = tx - bx;
        const dy = ty - by;
        const len = Math.hypot(dx, dy);
        const nx = len > 0.5 ? -dy / len : 1;
        const ny = len > 0.5 ? dx / len : 0;
        const rb = p.r * z;
        screenT();
        const shaft = (h0, h1) => {
          const [x0, y0, f0] = at(h0);
          const [x1, y1, f1] = at(h1);
          g.beginPath();
          g.moveTo(x0 + nx * rb * f0, y0 + ny * rb * f0);
          g.lineTo(x1 + nx * rb * f1, y1 + ny * rb * f1);
          g.lineTo(x1 - nx * rb * f1, y1 - ny * rb * f1);
          g.lineTo(x0 - nx * rb * f0, y0 - ny * rb * f0);
          g.closePath();
          g.fillStyle = '#f3eee4';
          g.fill();
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x1, y1);
          g.lineTo(x1 - nx * rb * f1, y1 - ny * rb * f1);
          g.lineTo(x0 - nx * rb * f0, y0 - ny * rb * f0);
          g.closePath();
          g.fillStyle = '#d8cfbf';
          g.fill();
        };
        // square base
        g.fillStyle = '#cfc4ae';
        g.fillRect(bx - rb * 1.4, by - rb * 1.4, rb * 2.8, rb * 2.8);
        shaft(0, p.h * 0.76);
        for (const hb of [0.3, 0.55]) {
          const [x, y, f] = at(p.h * hb);
          g.strokeStyle = '#b9ad98';
          g.lineWidth = 2 * z;
          g.beginPath();
          g.moveTo(x + nx * rb * f, y + ny * rb * f);
          g.lineTo(x - nx * rb * f, y - ny * rb * f);
          g.stroke();
        }
        const [cx, cy, fc] = at(p.h * 0.76);
        g.beginPath();
        g.arc(cx, cy, rb * 1.7 * fc, 0, TAU);
        g.fillStyle = '#e9e2d4';
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = '#9c8f7c';
        g.stroke();
        shaft(p.h * 0.76, p.h);
        g.beginPath();
        g.arc(tx, ty, rb * ft, 0, TAU);
        g.fillStyle = '#56606e';
        g.fill();
        g.beginPath();
        g.moveTo(tx + nx * rb * ft, ty + ny * rb * ft);
        g.lineTo(kx, ky);
        g.lineTo(tx - nx * rb * ft, ty - ny * rb * ft);
        g.closePath();
        g.fill();
        g.fillStyle = '#d4a017';
        g.beginPath();
        g.arc(kx, ky, 2.6 * z * ft, 0, TAU);
        g.fill();
      }

      function drawKiosk(p) {
        proj(p.x, p.y);
        const bx = PX;
        const by = PY;
        if (bx < -100 || bx > W + 100 || by < -100 || by > H + 100) return;
        const ex = cam.ex;
        const ey = cam.ey;
        const z = cam.z;
        const f = leanF(p.h);
        screenT();
        g.strokeStyle = '#7c5a3a';
        g.lineWidth = 4 * z;
        g.lineCap = 'round';
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + Math.PI / 8;
          proj(p.x + Math.cos(a) * (p.r - 4), p.y + Math.sin(a) * (p.r - 4));
          g.moveTo(PX, PY);
          g.lineTo(ex + (PX - ex) * f, ey + (PY - ey) * f);
        }
        g.stroke();
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + Math.PI / 8;
          proj(p.x + Math.cos(a) * (p.r + 8), p.y + Math.sin(a) * (p.r + 8));
          const x = ex + (PX - ex) * f;
          const y = ey + (PY - ey) * f;
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.closePath();
        g.fillStyle = '#8a5a34';
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = '#5b3a1d';
        g.stroke();
        const f2 = leanF(p.h + 12);
        spr(S.kioskDome, ex + (bx - ex) * f2, ey + (by - ey) * f2, cam.rot, ((p.r * 0.85) / 24) * z * f2);
      }

      function drawGantry(p) {
        proj(p.ax, p.ay);
        const ax = PX;
        const ay = PY;
        proj(p.bx, p.by);
        const bx = PX;
        const by = PY;
        if (Math.max(ax, bx) < -150 || Math.min(ax, bx) > W + 150 || Math.max(ay, by) < -150 || Math.min(ay, by) > H + 150) return;
        const ex = cam.ex;
        const ey = cam.ey;
        const f = leanF(p.h);
        const geo = R.geo;
        screenT();
        g.strokeStyle = '#334155';
        g.lineWidth = 6 * cam.z;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(ax, ay);
        g.lineTo(ex + (ax - ex) * f, ey + (ay - ey) * f);
        g.moveTo(bx, by);
        g.lineTo(ex + (bx - ex) * f, ey + (by - ey) * f);
        g.stroke();
        // the banner as a flat bar seen from above
        const t0x = geo.tx[0] * 11;
        const t0y = geo.ty[0] * 11;
        proj(p.ax + t0x, p.ay + t0y);
        const tlx = ex + (PX - ex) * f;
        const tly = ey + (PY - ey) * f;
        proj(p.bx + t0x, p.by + t0y);
        const trx = ex + (PX - ex) * f;
        const try_ = ey + (PY - ey) * f;
        proj(p.ax - t0x, p.ay - t0y);
        const blx = ex + (PX - ex) * f;
        const bly = ey + (PY - ey) * f;
        const B = S.banner;
        const ux = (trx - tlx) / B.w;
        const uy = (try_ - tly) / B.w;
        const vx = (blx - tlx) / B.h;
        const vy = (bly - tly) / B.h;
        g.setTransform(dpr * ux, dpr * uy, dpr * vx, dpr * vy, dpr * tlx, dpr * tly);
        g.drawImage(B.c, 0, 0, B.w, B.h);
        screenT();
      }

      function drawParticles(top) {
        screenT();
        const z = cam.z;
        for (let i = 0; i < pN; i++) {
          const k = pKind[i];
          const isTop = k === 1 || k === 2 || k === 3 || k === 4 || k === 7;
          if (isTop !== top) continue;
          proj(pX[i], pY[i]);
          if (PX < -20 || PX > W + 20 || PY < -20 || PY > H + 20) continue;
          const size = pSize[i] * z;
          g.globalAlpha = clamp((pLife[i] / pMax[i]) * 1.5, 0, 1);
          g.drawImage(S.parts[k].c, PX - size / 2, PY - size / 2, size, size);
        }
        g.globalAlpha = 1;
      }

      function renderRace(now, dt) {
        const T = R.T;
        const alpha = clamp(acc / STEP, 0, 1);
        const p = R.player;
        const ix = lerp(p.px, p.x, alpha);
        const iy = lerp(p.py, p.y, alpha);
        const ih = p.ph + wrapA(p.h - p.ph) * alpha;
        const spd = Math.hypot(p.vx, p.vy);
        let target = ih;
        if (spd > 60 && p.spinT <= 0) {
          const dv = wrapA(Math.atan2(p.vy, p.vx) - ih);
          if (Math.abs(dv) < 1.2) target = ih + dv * 0.45;
        }
        cam.a = R.phase === 'countdown' ? target : wrapA(cam.a + wrapA(target - cam.a) * (1 - Math.exp(-4.5 * dt)));
        const zt = 1.06 - 0.13 * clamp(spd / 430, 0, 1.2);
        cam.z += (zt - cam.z) * (1 - Math.exp(-2 * dt));
        // The map stays still, north up, and the kart turns on it. The view
        // slides a little ahead of where the kart is going.
        const lk = 1 - Math.exp(-2.5 * dt);
        cam.lx += (clamp(p.vx * 0.28, -150, 150) - cam.lx) * lk;
        cam.ly += (clamp(p.vy * 0.2, -80, 80) - cam.ly) * lk;
        cam.x = ix + cam.lx;
        cam.y = iy + cam.ly;
        cam.rot = 0;
        cam.c = Math.cos(cam.rot);
        cam.s = Math.sin(cam.rot);
        cam.shake = Math.max(0, cam.shake - dt * 18);
        cam.ox = cam.ax + (Math.random() - 0.5) * cam.shake;
        cam.oy = cam.ay + (Math.random() - 0.5) * cam.shake;
        const z = cam.z;
        const c = cam.c;
        const s = cam.s;

        screenT();
        g.fillStyle = T.theme.base;
        g.fillRect(0, 0, W, H);
        // the visible part of the painted track
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        for (let n = 0; n < 4; n++) {
          const X = (n & 1 ? W : 0) - cam.ox;
          const Y = (n & 2 ? H : 0) - cam.oy;
          const wx = cam.x + (X * c + Y * s) / z;
          const wy = cam.y + (-X * s + Y * c) / z;
          x0 = Math.min(x0, wx);
          x1 = Math.max(x1, wx);
          y0 = Math.min(y0, wy);
          y1 = Math.max(y1, wy);
        }
        {
          const X = W / 2 - cam.ox;
          const Y = H / 2 - cam.oy;
          cam.vx = cam.x + (X * c + Y * s) / z;
          cam.vy = cam.y + (-X * s + Y * c) / z;
          cam.vr = Math.hypot(W, H) / (2 * z) + 160;
        }
        const world = built.world;
        x0 = Math.max(0, Math.floor(x0) - 2);
        y0 = Math.max(0, Math.floor(y0) - 2);
        x1 = Math.min(world.width, Math.ceil(x1) + 2);
        y1 = Math.min(world.height, Math.ceil(y1) + 2);
        g.setTransform(dpr * z * c, dpr * z * s, -dpr * z * s, dpr * z * c, dpr * (cam.ox - z * (c * cam.x - s * cam.y)), dpr * (cam.oy - z * (s * cam.x + c * cam.y)));
        // On a slow device without GPU canvas, this one big rotated copy is most of
        // the frame; sampling it without smoothing makes it about a third cheaper.
        if (lowQ) g.imageSmoothingEnabled = false;
        if (x1 > x0 && y1 > y0) g.drawImage(world, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
        g.imageSmoothingEnabled = true;
        for (const pd of R.puddles) {
          const k = Math.min(1, pd.age * 5);
          g.globalAlpha = clamp((16 - pd.age) / 1.5, 0, 1);
          g.drawImage(S.puddle.c, pd.x - 34 * k, pd.y - 34 * k, 68 * k, 68 * k);
        }
        g.globalAlpha = 1;
        // boost pads: a bright chevron runs along each pad
        const ph = Math.floor(now / 110) % 3;
        for (const bp of T.boosts) {
          if (Math.abs(bp.x - cam.vx) > cam.vr || Math.abs(bp.y - cam.vy) > cam.vr) continue;
          g.save();
          g.transform(bp.tx, bp.ty, -bp.ty, bp.tx, bp.x, bp.y);
          chevrons(g, -26 + ph * 17, 1, 17, 13, 13, '#ffffff');
          g.restore();
        }
        screenT();

        // gift boxes
        for (const row of T.gifts) {
          if (Math.abs(row.boxes[0].x - cam.vx) > cam.vr || Math.abs(row.boxes[0].y - cam.vy) > cam.vr) continue;
          for (const b of row.boxes) {
            const grow = b.alive ? clamp(b.t / 0.35, 0, 1) : 0;
            if (grow <= 0.02) continue;
            proj(b.x, b.y);
            if (PX < -40 || PX > W + 40 || PY < -50 || PY > H + 40) continue;
            const bob = Math.sin(now * 0.004 + b.v * 2.1 + b.x) * 3;
            screenT();
            g.fillStyle = 'rgba(0, 0, 0, 0.2)';
            g.beginPath();
            g.ellipse(PX + 3 * z, PY + 3 * z, 13 * z * grow, 6.5 * z * grow, 0, 0, TAU);
            g.fill();
            spr(S.gifts[b.v], PX, PY - (12 + bob) * z, Math.sin(now * 0.003 + b.x) * 0.14, z * grow);
          }
        }
        drawParticles(false);
        for (let i = 0; i < 6; i++) {
          const k = R.karts[i];
          proj(k.x, k.y);
          kartY[i] = PY;
          kartOrder[i] = i;
        }
        kartOrder.sort((a, b) => kartY[a] - kartY[b]);
        for (let i = 0; i < 6; i++) drawKart(R.karts[kartOrder[i]], alpha, now);
        screenT();
        drawParticles(true);
        // magnet pull lines
        for (const k of R.karts) {
          if (k.magnetT <= 0 || !k.target) continue;
          proj(k.x, k.y);
          const ax = PX;
          const ay = PY;
          proj(k.target.x, k.target.y);
          g.setLineDash([8, 8]);
          g.lineDashOffset = -now * 0.05;
          g.lineWidth = 3;
          g.strokeStyle = '#ef4444';
          g.beginPath();
          g.moveTo(ax, ay);
          g.quadraticCurveTo((ax + PX) / 2 + (ay - PY) * 0.15, (ay + PY) / 2 - (ax - PX) * 0.15, PX, PY);
          g.stroke();
          g.setLineDash([]);
        }
        drawProps(now);

        if (T.themeId === 'snow') {
          for (let i = 0; i < FLAKES; i++) {
            flY[i] += flV[i] * dt;
            flX[i] += Math.sin(now * 0.001 + i) * 12 * dt;
            if (flY[i] > H + 6) {
              flY[i] = -6;
              flX[i] = Math.random() * W;
            }
            const sz = flS[i];
            g.drawImage(S.parts[9].c, flX[i] - sz, flY[i] - sz, sz * 2, sz * 2);
          }
        }
        if (p.flameT > 0) {
          g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          g.lineWidth = 2;
          g.beginPath();
          for (let n = 0; n < 12; n++) {
            const a = Math.random() * TAU;
            const r0 = 330 + Math.random() * 120;
            g.moveTo(cam.ex + Math.cos(a) * r0, cam.ey + Math.sin(a) * r0 * 0.8);
            g.lineTo(cam.ex + Math.cos(a) * (r0 + 70), cam.ey + Math.sin(a) * (r0 + 70) * 0.8);
          }
          g.stroke();
        }
        drawHud(now);
        drawControls(now);
      }

      function pill(x, y, w, h, col = 'rgba(11, 20, 48, 0.82)') {
        rr(g, x, y, w, h, h / 2);
        g.fillStyle = col;
        g.fill();
      }

      function drawHud(now) {
        screenT();
        const p = R.player;
        const k = CTL.k;
        // place
        pill(80 * k, 12 * k, 124 * k, 56 * k);
        const place = ordinal(p.place);
        g.font = font(Math.round(34 * k), 600, true);
        const pw = g.measureText(place).width;
        text(place, 98 * k, 41 * k, Math.round(34 * k), p.place === 1 ? '#fbbf24' : '#ffffff', 'left', 600, true);
        text('/ 6', 104 * k + pw, 45 * k, Math.round(17 * k), 'rgba(255, 255, 255, 0.65)', 'left', 400);
        // lap and time
        const lap = clamp(Math.floor(p.total / R.geo.L) + 1, 1, LAPS);
        pill(W / 2 - 92 * k, 12 * k, 184 * k, 56 * k);
        text(`KRUG ${lap}/${LAPS}`, W / 2, 31 * k, Math.round(21 * k), '#ffffff', 'center', 600);
        text(fmtTime(p.finished ? p.finishTime : R.time), W / 2, 53 * k, Math.round(16 * k), 'rgba(255, 255, 255, 0.72)', 'center', 400);
        // map
        const M = built.map;
        const mx = W - 12 * k - M.w * k;
        const my = 80 * k;
        rr(g, mx - 4, my - 4, M.w * k + 8, M.h * k + 8, 14);
        g.fillStyle = 'rgba(11, 20, 48, 0.72)';
        g.fill();
        g.drawImage(M.c, mx, my, M.w * k, M.h * k);
        for (let n = R.karts.length - 1; n >= 0; n--) {
          const kk = R.order[n];
          const x = mx + (M.ox + kk.x * M.k) * k;
          const y = my + (M.oy + kk.y * M.k) * k;
          g.beginPath();
          g.arc(x, y, (kk.human ? 6.5 : 5) * k, 0, TAU);
          g.fillStyle = DRIVERS[kk.di].kart;
          g.fill();
          g.lineWidth = kk.human ? 3 : 1.5;
          g.strokeStyle = kk.human ? '#ffffff' : '#0b1430';
          g.stroke();
        }

        if (R.phase === 'countdown') {
          const n = Math.ceil(R.count);
          const lit = R.count <= 3 ? clamp(4 - n, 0, 3) : 0;
          rr(g, W / 2 - 88 * k, 82 * k, 176 * k, 56 * k, 14 * k);
          g.fillStyle = '#111827';
          g.fill();
          for (let i = 0; i < 3; i++) {
            g.beginPath();
            g.arc(W / 2 + (i - 1) * 54 * k, 110 * k, 18 * k, 0, TAU);
            g.fillStyle = i < lit ? '#ef4444' : '#374151';
            g.fill();
          }
          if (n <= 3 && n >= 1) {
            const f = n - R.count;
            const sc = 1.35 - 0.35 * Math.min(1, f * 4);
            g.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * (W / 2), dpr * (H * 0.4));
            outlined(String(n), 0, 0, Math.round(110 * k), '#ffffff', 'center', true, 10);
            screenT();
          }
          g.font = font(Math.round(17 * k), 400);
          const tw = g.measureText(R.tip).width;
          pill(W / 2 - tw / 2 - 22, H - 64 * k, tw + 44, 40 * k);
          text(R.tip, W / 2, H - 44 * k, Math.round(17 * k), '#ffffff', 'center', 400);
        }
        if (R.banner) {
          const b = R.banner;
          const e = Math.min(1, b.t / 0.18);
          const sc = 0.6 + 0.4 * (1 - (1 - e) ** 3) + (e < 1 ? 0 : 0);
          const fade = clamp((b.dur - b.t) / 0.3, 0, 1);
          g.globalAlpha = fade;
          g.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * (W / 2), dpr * (H * 0.3));
          outlined(b.text, 0, 0, Math.round(64 * k), b.color, 'center', true, 10);
          g.globalAlpha = 1;
          screenT();
        }
        if (R.wrongT > 1 && R.phase === 'race') {
          const blink = Math.floor(now / 300) % 2 === 0;
          pill(W / 2 - 130 * k, H * 0.18, 260 * k, 54 * k, blink ? '#dc2626' : '#991b1b');
          text('Okreni se!', W / 2, H * 0.18 + 27 * k, Math.round(26 * k), '#ffffff', 'center', 600, true);
        }
      }

      function drawControls(now) {
        const p = R.player;
        const draw = (id, sp, on) => {
          const b = CTL[id];
          const spt = btnSprites[sp][on ? 1 : 0];
          const sc = on ? 0.94 : 1;
          g.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * b.x, dpr * b.y);
          g.drawImage(spt.c, -spt.size / 2, -spt.size / 2, spt.size, spt.size);
        };
        draw('left', 'left', held.left > 0 || keys.has('ArrowLeft'));
        draw('right', 'right', held.right > 0 || keys.has('ArrowRight'));
        draw('gas', R.autoGas ? 'gasAuto' : 'gas', R.autoGas || held.gas > 0 || keys.has('ArrowUp'));
        draw('brake', 'brake', held.brake > 0 || keys.has('ArrowDown'));
        const driftOn = held.drift > 0 || keys.has('Shift') || keys.has('x') || keys.has('X');
        draw('drift', 'drift', driftOn);
        draw('item', 'item', held.item > 0);
        screenT();
        if (p.drift) {
          const b = CTL.drift;
          const f = clamp(p.charge / CH2, 0, 1);
          g.lineWidth = 7 * CTL.k;
          g.lineCap = 'round';
          g.strokeStyle = p.charge >= CH2 ? '#fb923c' : p.charge >= CH1 ? '#7dd3fc' : '#e5e7eb';
          g.beginPath();
          g.arc(b.x, b.y, b.r + 7 * CTL.k, -Math.PI / 2, -Math.PI / 2 + TAU * f);
          g.stroke();
        }
        const b = CTL.item;
        const k = CTL.k;
        if (p.rollT > 0) {
          const it = ITEMS[Math.floor(now / 80) % ITEMS.length];
          spr(S.icons[it], b.x, b.y, 0, b.r / 34);
        } else if (p.item) {
          const pl = 1 + Math.sin(now * 0.012) * 0.06;
          spr(S.icons[p.item], b.x, b.y, 0, (b.r / 30) * pl);
          screenT();
          pill(b.x - 44 * k, b.y + b.r + 4 * k, 88 * k, 24 * k, '#f59e0b');
          text(ITEM_NAME[p.item], b.x, b.y + b.r + 16 * k, Math.round(15 * k), '#1f1300');
        } else {
          spr(S.giftOutline, b.x, b.y + 6 * k, 0, b.r / 34);
        }
        screenT();
      }

      function render(now, dt) {
        if (!g || !W) return;
        if (screen === 'race' && R) renderRace(now, dt);
        else if (screen === 'results' && res) renderResults(now, dt);
        else if (screen === 'loading') renderLoading();
        else renderMenu(now);
        screenT();
      }

      // ------------------------------------------------------- loop --

      function invalidate() {
        if (raf || !W || document.hidden) return;
        lastNow = performance.now();
        raf = requestAnimationFrame(frame);
      }

      function animating(now) {
        if (screen === 'race') return true;
        if (screen === 'results') return !!res && (now - res.t0 < 1800 || cN > 0);
        if (screen === 'menu') return now - pulse.t0 < 420;
        return false;
      }

      function frame(now) {
        raf = 0;
        const dt = clamp((now - lastNow) / 1000, 0, 0.1);
        lastNow = now;
        if (screen === 'race' && R) {
          acc += dt;
          let n = 0;
          while (acc >= STEP && n < 6 && screen === 'race') {
            stepRace();
            acc -= STEP;
            n++;
          }
          if (n >= 6) acc = 0;
          engineUpdate();
          if (!lowQ && R && R.phase === 'race' && R.time > 1.5) {
            frameEma += (dt - frameEma) * 0.05;
            slowFor = frameEma > 1 / 48 ? slowFor + dt : 0;
            if (slowFor > 1.5) lowQ = true;
          }
        }
        render(now, dt);
        frameTimes.push(now);
        if (frameTimes.length > 240) frameTimes.shift();
        if (!document.hidden && animating(now)) raf = requestAnimationFrame(frame);
      }

      function fps() {
        if (frameTimes.length < 10) return 0;
        const n = frameTimes.length;
        return ((n - 1) * 1000) / (frameTimes[n - 1] - frameTimes[0]);
      }

      // ------------------------------------------------------ input --

      function local(e) {
        const r = canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      }

      function ctlAt(x, y, group) {
        const k = CTL.k;
        if (group !== 'pedal' && x < 330 * k && y > H - 250 * k) return x < 166 * k ? 'left' : 'right';
        if (group === 'steer') return null;
        let best = null;
        let bd = Infinity;
        for (const id of group === 'pedal' ? ['gas', 'brake', 'drift'] : ['gas', 'brake', 'drift', 'item']) {
          const b = CTL[id];
          const d = Math.hypot(x - b.x, y - b.y);
          if (d < b.r + 26 * k && d < bd) {
            bd = d;
            best = id;
          }
        }
        return best;
      }

      function recount() {
        for (const key in held) held[key] = 0;
        for (const p of pointers.values()) if (p.kind === 'ctl') held[p.btn]++;
      }

      function hitAt(x, y) {
        const vx = (x - vx0) / vs;
        const vy = (y - vy0) / vs;
        for (let i = hits.length - 1; i >= 0; i--) {
          const h = hits[i];
          if (vx >= h.x && vx <= h.x + h.w && vy >= h.y && vy <= h.y + h.h) return h;
        }
        return null;
      }

      function onDown(e) {
        e.preventDefault();
        sound.unlock();
        const [x, y] = local(e);
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* still works without capture */
        }
        if (screen === 'race') {
          const b = ctlAt(x, y, null);
          if (!b) return;
          pointers.set(e.pointerId, { kind: 'ctl', btn: b });
          if (b === 'item') itemTap = true;
          recount();
          return;
        }
        const h = hitAt(x, y);
        if (h) {
          pointers.set(e.pointerId, { kind: 'hit', key: h.key });
          pressed = h.key;
          render(performance.now(), 0);
        }
      }

      function onMove(e) {
        const p = pointers.get(e.pointerId);
        if (!p || p.kind !== 'ctl' || p.btn === 'item') return;
        const [x, y] = local(e);
        const b = ctlAt(x, y, p.btn === 'left' || p.btn === 'right' ? 'steer' : 'pedal');
        if (b && b !== p.btn) {
          p.btn = b;
          recount();
        }
      }

      function onUp(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (p.kind === 'ctl') {
          recount();
          return;
        }
        const [x, y] = local(e);
        const h = hitAt(x, y);
        pressed = null;
        if (h && h.key === p.key && e.type === 'pointerup') h.action();
        render(performance.now(), 0);
        invalidate();
      }

      const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Shift', 'x', 'X']);
      function onKey(e) {
        if (GAME_KEYS.has(e.key)) e.preventDefault();
        if (screen === 'race') {
          if (e.key === ' ' && !e.repeat) itemTap = true;
          keys.add(e.key);
          return;
        }
        if (e.repeat) return;
        if ((e.key === 'Enter' || e.key === ' ') && (screen === 'menu' || screen === 'results')) {
          e.preventDefault();
          startRace();
        }
      }
      function onKeyUp(e) {
        keys.delete(e.key);
        keys.delete(e.key.toLowerCase());
        keys.delete(e.key.toUpperCase());
      }
      function onBlur() {
        keys.clear();
      }
      function onVisibility() {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          keys.clear();
          engineGain(false);
        } else {
          if (screen === 'race') engineGain(true);
          invalidate();
        }
      }
      function preventMenu(e) {
        e.preventDefault();
      }

      // ------------------------------------------------------ mount --

      const fit = kit.fitCanvas(el, (w, h) => layout(w, h));
      const canvas = fit.canvas;
      g = fit.ctx;
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onUp);
      canvas.addEventListener('contextmenu', preventMenu);
      window.addEventListener('keydown', onKey);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);
      document.addEventListener('visibilitychange', onVisibility);
      // The launcher's back button leaves a race (or the podium) for the start screen first.
      if (ctx.onBack) {
        ctx.onBack(() => {
          if (screen === 'menu') return false;
          toMenu();
          return true;
        });
      }
      ctx.setBusy(false);

      // For the dev harness and tests: a read-only look inside.
      canvas.__karts = {
        info() {
          const p = R && R.player;
          return {
            screen,
            phase: R ? R.phase : null,
            time: R ? R.time : 0,
            fps: fps(),
            lowQuality: lowQ,
            particles: pN,
            player: p
              ? {
                x: p.x, y: p.y, h: p.h, speed: p.speed, lap: Math.floor(p.total / R.geo.L) + 1, total: p.total, L: R.geo.L,
                place: p.place, item: p.item, rolling: p.rollT > 0, drift: p.drift, charge: p.charge, boost: p.boostT,
                d: p.d, half: R.T.half, finished: p.finished, z: p.z, shield: p.shieldT, magnet: p.magnetT, turbo: p.turboT,
                sticky: p.stickyT, spin: p.spinT, puddles: R.puddles.length,
              }
              : null,
            res: res ? { place: res.place, time: res.time, newBest: res.newBest } : null,
            held: { ...held },
          };
        },
        hint() {
          if (!R) return null;
          return aimFor(R.player);
        },
        controls() {
          const out = {};
          for (const id of ['left', 'right', 'gas', 'brake', 'drift', 'item']) out[id] = { x: CTL[id].x, y: CTL[id].y, r: CTL[id].r };
          return out;
        },
        hits() {
          return hits.map((h) => ({ key: h.key, x: vx0 + (h.x + h.w / 2) * vs, y: vy0 + (h.y + h.h / 2) * vs }));
        },
        trackImage(scale = 0.25) {
          if (!built) return null;
          const c = makeCanvas(built.world.width * scale, built.world.height * scale);
          const cg = c.getContext('2d');
          cg.drawImage(built.world, 0, 0, c.width, c.height);
          return c.toDataURL('image/png');
        },
        geo() {
          if (!built) return null;
          const geo = built.T.geo;
          return { N: geo.N, L: geo.L, cx: Array.from(geo.cx), cy: Array.from(geo.cy), half: built.T.half, margin: built.T.margin, props: built.T.props.length };
        },
      };

      return () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        for (const id of timers) clearTimeout(id);
        timers.clear();
        engineStop();
        for (const n of liveNodes) {
          try {
            n.stop();
          } catch {
            /* already stopped */
          }
        }
        liveNodes.clear();
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onUp);
        canvas.removeEventListener('contextmenu', preventMenu);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        document.removeEventListener('visibilitychange', onVisibility);
        if (ctx.onBack) ctx.onBack(null);
        pointers.clear();
        keys.clear();
        if (built) {
          built.world.width = 0;
          built.world.height = 0;
          built = null;
        }
        R = null;
        res = null;
        delete canvas.__karts;
        fit.dispose();
        ctx.setBusy(false);
        W = 0;
      };
    },
  });
})();

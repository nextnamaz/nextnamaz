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
 * comet glides instead of jumping.
 *
 * The art: the sky is a copper-framed window over a little Bosnian town, the
 * comet has a face (it blinks, gulps the stars, gets dizzy when it crashes),
 * the moon in the window grows as the score climbs, and every round brings a
 * different sky. Flat colours and crisp edges, no glow. The sky, the town,
 * the frame and the pad are painted once and copied; only the small living
 * things are drawn each frame. Calm screens are drawn at 30 fps.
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

  // ------------------------------------------------------------ skies --

  /** A different sky every round: same town, other colours and weather. */
  const SKIES = [
    {
      // A clear blue night.
      out: ['#0b1331', '#0e173a', '#111c42', '#15224c', '#1a2956', '#213262'],
      field: ['#070e27', '#08102b', '#0a132f', '#0c1634', '#0f1a3a', '#121f41'],
      star: '#e8eeff', cloud: '#18234d', skyline: '#1b2853', skyline2: '#152048',
      far: '#1a2856', hill: '#121b3e', wall: '#3a4670', wallShade: '#2e3862', roof: '#1b2144', roofShade: '#141a37',
      win: '#ffc65c', winDark: '#1a2246', stone: '#4c5682', stoneShade: '#3a4269', river: ['#14204c', '#101a40'], riverLine: '#26386e', tree: '#0e1a33',
      moon: '#f7f0d3', moonShade: '#e3d7ad',
    },
    {
      // Evening, the sky still warm at the bottom.
      out: ['#272a5c', '#34306b', '#463778', '#5c3f81', '#784884', '#995483'],
      field: ['#18183f', '#1c1b46', '#221e4e', '#2a2255', '#33265b', '#3d2a60'],
      star: '#fff0f4', cloud: '#5a3d7d', skyline: '#4b3372', skyline2: '#432e69',
      far: '#5d3f78', hill: '#3c2b5e', wall: '#7a6893', wallShade: '#665681', roof: '#5a2f4c', roofShade: '#4a2641',
      win: '#ffd27a', winDark: '#46385f', stone: '#86739c', stoneShade: '#6d5d86', river: ['#5a3f78', '#4d366c'], riverLine: '#8a5f8f', tree: '#2c2148',
      moon: '#fbefdc', moonShade: '#ead3bd',
    },
    {
      // Winter: snow on the roofs and the hills.
      out: ['#0d1730', '#111d39', '#152443', '#1a2b4e', '#20335a', '#283d66'],
      field: ['#08112a', '#0a142f', '#0c1834', '#0f1c3a', '#122040', '#152547'],
      star: '#eef4ff', cloud: '#1e2c52', skyline: '#21335d', skyline2: '#1a2a52',
      far: '#2b3d66', hill: '#1a2646', wall: '#44527c', wallShade: '#384570', roof: '#222a4c', roofShade: '#1b2242',
      win: '#ffc76a', winDark: '#1e2950', stone: '#566089', stoneShade: '#434c74', river: ['#172446', '#121e3e'], riverLine: '#2c3f6e', tree: '#122038',
      moon: '#f2f4f8', moonShade: '#d5dae6', snow: '#dfe7f4',
    },
    {
      // A deep plum night, thick with stars.
      out: ['#140f2b', '#1a1334', '#20183d', '#271d46', '#2f2250', '#38285a'],
      field: ['#0c0920', '#0f0b25', '#120d2a', '#150f2f', '#191235', '#1d153b'],
      star: '#fff4e6', cloud: '#2a1f48', skyline: '#2b204f', skyline2: '#241a45',
      far: '#2e2350', hill: '#1e1638', wall: '#4a3f6e', wallShade: '#3d3360', roof: '#3a1f3a', roofShade: '#2e1830',
      win: '#ffbf5a', winDark: '#251c42', stone: '#5c5080', stoneShade: '#483e6a', river: ['#211a40', '#1a1435'], riverLine: '#3a2f62', tree: '#150f2a',
      moon: '#fbf1d8', moonShade: '#e8d8b2', extraStars: true,
    },
  ];
  const COPPER = '#b9773a';
  const COPPER_LIGHT = '#e5a95b';
  const COPPER_DARK = '#7a4a22';
  const MOON_STEPS = [0.14, 0.28, 0.45, 0.62, 0.8, 1];

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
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

      // The first Comet kept its best under its own key: carry it over.
      let best = Number(store.get('best', 0)) || 0;
      if (!best) {
        try {
          best = Number(localStorage.getItem('nn-game-comet-best')) || 0;
        } catch {
          best = 0;
        }
      }
      let skyIndex = (Number(store.get('sky', 0)) || 0) % SKIES.length;
      let SK = SKIES[skyIndex];
      let rounds = 0;

      /** Tail colours from the head back: pale blue, sky blue, violet. */
      const RAMP = (() => {
        const stops = [
          [0, 214, 240, 255],
          [0.22, 125, 211, 252],
          [0.7, 167, 139, 250],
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
      const CORE = '#f4fbff';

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
      let sparkGold = null;
      let sparkWhite = null;
      let sparkCoral = null;
      let dotBlue = null;
      let plusOne = null;
      let card = null;
      let pts = new Float32Array(0);
      let windows = [];
      let twinkles = [];
      let glints = [];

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
      let gulpAt = -1e9;
      let blinkAt = 0;
      let nextBlink = 2500;
      let moonStep = 0;
      let moonPopAt = -1e9;
      let world = 0; // ms, for the living things
      let shootAt = -1e9;
      let shootX = 0;
      let shootY = 0;
      let nextShoot = 6000;
      let showerAt = -1e9;
      const held = [0, 0, 0, 0];
      const light = [0, 0, 0, 0];
      const pointers = new Map();
      let raf = 0;
      let lastNow = 0;
      let lastRender = 0;

      // Particles, kept in flat arrays so a frame allocates nothing.
      const MAXP = 180;
      const px = new Float32Array(MAXP);
      const py = new Float32Array(MAXP);
      const pvx = new Float32Array(MAXP);
      const pvy = new Float32Array(MAXP);
      const plife = new Float32Array(MAXP);
      const pmax = new Float32Array(MAXP);
      const psize = new Float32Array(MAXP);
      const prot = new Float32Array(MAXP);
      const pvr = new Float32Array(MAXP);
      const pkind = new Uint8Array(MAXP); // 0 dust, 1 gold, 2 white, 3 coral, 4 gold shard
      let pn = 0;

      // Crisp rings that spread from a caught star or a crash.
      const MAXR = 6;
      const rx = new Float32Array(MAXR);
      const ry = new Float32Array(MAXR);
      const rage = new Float32Array(MAXR);
      const rkind = new Uint8Array(MAXR); // 0 coral, 1 gold, 2 blue
      const RING_COLOR = ['#fda4af', '#fde68a', '#bae6fd'];
      let rn = 0;
      const RING_MS = 520;

      // "+1" where a star was caught.
      const MAXT = 4;
      const tx = new Float32Array(MAXT);
      const ty = new Float32Array(MAXT);
      const tage = new Float32Array(MAXT);
      let tn = 0;
      const TEXT_MS = 800;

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

      /** The moon's lit part: crescent to full, lit from the right. */
      function moonPath(q, r, lit) {
        q.beginPath();
        if (lit >= 0.999) {
          q.arc(0, 0, r, 0, TAU);
          return;
        }
        q.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
        const k = 1 - 2 * lit;
        if (Math.abs(k) > 0.01) q.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
        q.closePath();
      }

      // ------------------------------------------------------- art --

      /** A flat four-pointed sparkle with a white centre. */
      function sparkle(color) {
        const R = 16;
        const { c, q } = makeCanvas(R * 2, R * 2);
        q.fillStyle = color;
        starPath(q, R, R, R * 0.95, 0.26, 4, -Math.PI / 2);
        q.fill();
        q.fillStyle = '#ffffff';
        q.beginPath();
        q.arc(R, R, R * 0.2, 0, TAU);
        q.fill();
        return c;
      }

      function dot(color) {
        const R = 8;
        const { c, q } = makeCanvas(R * 2, R * 2);
        q.fillStyle = color;
        q.beginPath();
        q.arc(R, R, R - 0.5, 0, TAU);
        q.fill();
        return c;
      }

      function textArt(str, size, color) {
        const pad = 8;
        const { c: c0, q: q0 } = makeCanvas(4, 4);
        q0.font = `600 ${size}px ${P.font}`;
        const w = Math.ceil(q0.measureText(str).width) + pad * 2;
        c0.width = 0;
        const { c, q } = makeCanvas(w, size + pad * 2);
        q.font = `600 ${size}px ${P.font}`;
        q.textAlign = 'center';
        q.textBaseline = 'middle';
        q.lineJoin = 'round';
        q.lineWidth = Math.max(4, size * 0.2);
        q.strokeStyle = '#0a0f26';
        q.strokeText(str, w / 2, size / 2 + pad + 1);
        q.fillStyle = color;
        q.fillText(str, w / 2, size / 2 + pad);
        return { c, w, h: size + pad * 2 };
      }

      /** One enamel tile of the pad, pointing up; drawn rotated for the others. */
      function wedgeArt(isLit) {
        const half = Math.ceil(padR + 12);
        const { c, q } = makeCanvas(half * 2, half * 2);
        const corner = Math.max(6, Math.round(padR * 0.08));
        q.lineJoin = 'round';
        const tile = (rIn, rOut, gap, color, lw) => {
          q.fillStyle = color;
          q.strokeStyle = color;
          q.lineWidth = lw;
          wedgePath(q, half, half, -Math.PI / 2, rIn, rOut, gap);
          q.fill();
          q.stroke();
        };
        // Rim, face, and a lighter band along the outer edge.
        tile(padHub + corner, padR - corner, GAP + corner * 2, isLit ? '#b77a1c' : '#0f3a45', corner * 2);
        tile(padHub + corner + 3, padR - corner - 3, GAP + corner * 2 + 6, isLit ? '#f4bc4c' : '#1e6371', corner * 2 - 4);
        q.save();
        wedgePath(q, half, half, -Math.PI / 2, padHub + corner + 3, padR - corner - 3, GAP + corner * 2 + 6);
        q.lineWidth = corner * 2 - 4;
        q.stroke();
        q.clip();
        q.fillStyle = isLit ? '#ffdb8c' : '#2a7d8b';
        q.beginPath();
        q.arc(half, half, padR + 4, 0, TAU);
        q.arc(half, half, padR - padR * 0.16, 0, TAU, true);
        q.fill();
        // A small tile pattern: three diamonds across the middle.
        q.fillStyle = isLit ? '#e09a2b' : '#174f5b';
        const rm = (padHub + padR) / 2 + 2;
        for (const da of [-0.36, 0.36]) {
          const a = -Math.PI / 2 + da;
          const cx = half + Math.cos(a) * rm;
          const cy = half + Math.sin(a) * rm;
          const s = padR * 0.045;
          q.beginPath();
          q.moveTo(cx, cy - s * 1.4);
          q.lineTo(cx + s, cy);
          q.lineTo(cx, cy + s * 1.4);
          q.lineTo(cx - s, cy);
          q.closePath();
          q.fill();
        }
        q.restore();
        return { c, half };
      }

      /** The navy result card with a copper rule and kilim bands. */
      function cardArt(cw, ch) {
        const { c, q } = makeCanvas(cw, ch);
        q.fillStyle = '#05081a';
        q.beginPath();
        q.roundRect(0, 6, cw, ch - 6, 24);
        q.fill();
        q.fillStyle = '#121a3e';
        q.beginPath();
        q.roundRect(0, 0, cw, ch - 6, 24);
        q.fill();
        q.strokeStyle = COPPER;
        q.lineWidth = 2;
        q.beginPath();
        q.roundRect(9, 9, cw - 18, ch - 24, 17);
        q.stroke();
        for (const y of [20, ch - 40]) {
          q.fillStyle = '#b8361f';
          q.fillRect(26, y, cw - 52, 9);
          q.fillStyle = '#f3e1bd';
          q.beginPath();
          for (let x = 26; x < cw - 26 - 5; x += 11.7) {
            q.moveTo(x, y + 7.8);
            q.lineTo(x + 5.85, y + 1.2);
            q.lineTo(x + 11.7, y + 7.8);
          }
          q.fill();
        }
        return c;
      }

      /** Bosnian houses, a mosque, a cypress: the little town at the bottom right. */
      function paintTown(q, x0, x1, base) {
        const G = rng(77);
        const house = (x, b, wd, ht) => {
          const top = b - ht;
          q.fillStyle = SK.wall;
          q.fillRect(x, top + ht * 0.42, wd, ht * 0.58 + 2);
          const jut = wd * 0.08;
          q.fillRect(x - jut, top, wd + jut * 2, ht * 0.44);
          q.fillStyle = SK.wallShade;
          q.fillRect(x + wd * 0.78, top + ht * 0.44, wd * 0.22, ht * 0.56 + 2);
          q.fillRect(x + wd * 0.8 + jut, top, wd * 0.2, ht * 0.44);
          q.fillStyle = SK.roofShade;
          q.fillRect(x - jut, top + ht * 0.42, wd + jut * 2, 2);
          const eave = wd * 0.16;
          const rh = ht * (0.8 + G() * 0.2);
          q.fillStyle = SK.roof;
          q.beginPath();
          q.moveTo(x - jut - eave, top + 1);
          q.lineTo(x + wd * 0.36, top - rh);
          q.lineTo(x + wd * 0.64, top - rh);
          q.lineTo(x + wd + jut + eave, top + 1);
          q.closePath();
          q.fill();
          q.fillStyle = SK.roofShade;
          q.beginPath();
          q.moveTo(x + wd * 0.64, top - rh);
          q.lineTo(x + wd + jut + eave, top + 1);
          q.lineTo(x + wd * 0.58, top + 1);
          q.closePath();
          q.fill();
          if (SK.snow) {
            q.fillStyle = SK.snow;
            q.beginPath();
            q.moveTo(x - jut - eave + 3, top - 2);
            q.lineTo(x + wd * 0.36, top - rh);
            q.lineTo(x + wd * 0.64, top - rh);
            q.lineTo(x + wd + jut + eave - 3, top - 2);
            q.lineTo(x + wd * 0.6, top - rh * 0.55);
            q.lineTo(x + wd * 0.4, top - rh * 0.62);
            q.closePath();
            q.fill();
          }
          const ww = Math.max(3, wd * 0.16);
          const wh = Math.max(4, ht * 0.18);
          for (const f of [0.2, 0.6]) {
            const on = G() < 0.55;
            q.fillStyle = on ? SK.win : SK.winDark;
            q.fillRect(Math.round(x + wd * f), Math.round(top + ht * 0.12), Math.round(ww), Math.round(wh));
            if (G() < 0.5) windows.push({ x: Math.round(x + wd * f), y: Math.round(top + ht * 0.12), w: Math.round(ww), h: Math.round(wh), base: on, on, t: 2000 + G() * 9000 });
          }
          q.fillStyle = SK.roofShade;
          q.fillRect(x + wd * 0.55, b - ht * 0.32, wd * 0.18, ht * 0.32);
        };
        // A hill behind.
        q.fillStyle = SK.hill;
        q.beginPath();
        q.moveTo(x0, base + 4);
        for (let x = x0; x <= x1; x += 6) q.lineTo(x, base - 34 - 18 * Math.sin((x - x0) * 0.012 + 0.5));
        q.lineTo(x1, base + 4);
        q.closePath();
        q.fill();
        // The mosque: hall, dome and a tall minaret near the right edge.
        const mx = x0 + (x1 - x0) * 0.56;
        q.fillStyle = SK.wall;
        q.fillRect(mx - 34, base - 30, 68, 31);
        q.fillStyle = SK.wallShade;
        q.fillRect(mx + 18, base - 30, 16, 31);
        q.fillStyle = SK.wall;
        q.fillRect(mx - 19, base - 38, 38, 9);
        q.fillStyle = SK.stone;
        q.beginPath();
        q.ellipse(mx, base - 38, 21, 23, 0, Math.PI, TAU);
        q.fill();
        q.fillStyle = SK.stoneShade;
        q.beginPath();
        q.ellipse(mx, base - 38, 21, 23, 0, Math.PI * 1.62, TAU);
        q.lineTo(mx, base - 38);
        q.closePath();
        q.fill();
        if (SK.snow) {
          q.fillStyle = SK.snow;
          q.beginPath();
          q.ellipse(mx, base - 38, 21, 23, 0, Math.PI * 1.15, Math.PI * 1.85);
          q.ellipse(mx, base - 44, 15, 14, 0, Math.PI * 1.85, Math.PI * 1.15, true);
          q.closePath();
          q.fill();
        }
        q.fillStyle = SK.win;
        q.fillRect(mx - 0.8, base - 68, 1.6, 8);
        q.beginPath();
        q.arc(mx, base - 70, 3, 0, TAU);
        q.fill();
        q.fillStyle = SK.out[3];
        q.beginPath();
        q.arc(mx + 1.2, base - 70.6, 2.5, 0, TAU);
        q.fill();
        q.fillStyle = SK.win;
        for (const dx of [-12, -4, 4, 12]) q.fillRect(mx + dx - 1, base - 36, 2.5, 5);
        q.fillStyle = SK.winDark;
        for (let i = 0; i < 4; i++) {
          const ax = mx - 27 + i * 18;
          q.beginPath();
          q.moveTo(ax - 4, base + 1);
          q.lineTo(ax - 4, base - 10);
          q.quadraticCurveTo(ax, base - 16, ax + 4, base - 10);
          q.lineTo(ax + 4, base + 1);
          q.fill();
        }
        const mnx = x1 - 22;
        const tall = 140;
        q.fillStyle = SK.wall;
        q.fillRect(mnx - 8, base - 22, 16, 23);
        q.fillRect(mnx - 5.5, base - tall * 0.78, 11, tall * 0.78 - 18);
        q.fillStyle = SK.wallShade;
        q.fillRect(mnx + 1.5, base - tall * 0.78, 4, tall * 0.78 - 18);
        const bal = base - tall * 0.7;
        q.fillStyle = SK.stoneShade;
        q.beginPath();
        q.moveTo(mnx - 5.5, bal + 7);
        q.lineTo(mnx - 10, bal);
        q.lineTo(mnx + 10, bal);
        q.lineTo(mnx + 5.5, bal + 7);
        q.closePath();
        q.fill();
        q.fillStyle = SK.stone;
        q.fillRect(mnx - 10, bal - 2.5, 20, 2.6);
        q.fillStyle = SK.win;
        q.fillRect(mnx - 1.5, bal - 11, 3, 5);
        q.fillStyle = SK.wall;
        q.fillRect(mnx - 4.5, base - tall * 0.9, 9, tall * 0.2 - 2);
        q.fillStyle = SK.stone;
        q.beginPath();
        q.moveTo(mnx - 6, base - tall * 0.9 + 1);
        q.lineTo(mnx, base - tall * 1.1);
        q.lineTo(mnx + 6, base - tall * 0.9 + 1);
        q.closePath();
        q.fill();
        q.fillStyle = SK.stoneShade;
        q.beginPath();
        q.moveTo(mnx, base - tall * 1.1);
        q.lineTo(mnx + 6, base - tall * 0.9 + 1);
        q.lineTo(mnx + 1, base - tall * 0.9 + 1);
        q.closePath();
        q.fill();
        q.fillStyle = SK.win;
        q.fillRect(mnx - 0.7, base - tall * 1.17, 1.4, 10);
        q.beginPath();
        q.arc(mnx, base - tall * 1.18, 2.6, 0, TAU);
        q.fill();
        q.fillStyle = SK.out[2];
        q.beginPath();
        q.arc(mnx + 1.1, base - tall * 1.185, 2.1, 0, TAU);
        q.fill();
        // Houses either side.
        for (let x = x0 - 6; x < mx - 46; x += 34 + G() * 8) house(x, base + 2, 24 + G() * 8, 24 + G() * 8);
        house(mx + 40, base + 2, 26, 26);
        // A cypress.
        const cx = x0 + (x1 - x0) * 0.3;
        q.fillStyle = SK.tree;
        q.beginPath();
        q.moveTo(cx, base - 70);
        q.quadraticCurveTo(cx + 11, base - 35, cx + 5, base + 2);
        q.lineTo(cx - 5, base + 2);
        q.quadraticCurveTo(cx - 11, base - 35, cx, base - 70);
        q.fill();
        // The river.
        q.fillStyle = SK.river[0];
        q.fillRect(x0, base + 2, x1 - x0, H - base);
        q.fillStyle = SK.river[1];
        q.fillRect(x0, base + 2 + (H - base) * 0.5, x1 - x0, H - base);
        q.fillStyle = SK.stoneShade;
        q.fillRect(x0, base, x1 - x0, 3);
        q.fillStyle = SK.win;
        for (const wd of windows) {
          if (!wd.base) continue;
          q.globalAlpha = 0.35;
          q.fillRect(wd.x - 1, base + 6 + (base - wd.y) * 0.25, wd.w + 2, 1.5);
        }
        q.globalAlpha = 1;
        q.fillStyle = SK.riverLine;
        for (let y = base + 9; y < H; y += 8) {
          for (let x = x0 + ((y * 7) % 40); x < x1; x += 70) q.fillRect(x, y, 26, 1.2);
        }
        for (let i = 0; i < 6; i++) glints.push({ x: x0 + G() * (x1 - x0), y: base + 8 + G() * (H - base - 12), len: 10 + G() * 20, ph: G() * TAU });
      }

      function buildBackdrop() {
        const { c, q } = makeCanvas(W, H);
        const R = rng(5 + skyIndex * 13);
        windows = [];
        glints = [];
        // The outer sky in flat bands, with stars.
        for (let i = 0; i < SK.out.length; i++) {
          const y0 = Math.round((H * i) / SK.out.length);
          q.fillStyle = SK.out[i];
          q.fillRect(0, y0, W, Math.ceil(H / SK.out.length) + 1);
        }
        q.fillStyle = SK.star;
        for (let i = 0; i < 120; i++) {
          q.globalAlpha = 0.25 + R() * 0.55;
          const s = R() < 0.85 ? 1.3 : 2.2;
          q.fillRect(Math.round(R() * W), Math.round(R() * H * 0.8), s, s);
        }
        q.globalAlpha = 1;
        q.fillStyle = SK.cloud;
        for (let i = 0; i < 3; i++) {
          const cw = 100 + R() * 120;
          const cxx = panelX + R() * (W - panelX);
          const cyy = TOP + 10 + R() * 90;
          q.beginPath();
          q.roundRect(cxx - cw / 2, cyy, cw, 9, 4.5);
          q.fill();
          q.beginPath();
          q.roundRect(cxx - cw * 0.2, cyy - 7, cw * 0.45, 9, 4.5);
          q.fill();
        }
        // Far hills along the bottom, then the town at the right.
        q.fillStyle = SK.far;
        q.beginPath();
        q.moveTo(0, H);
        for (let x = 0; x <= W; x += 6) q.lineTo(x, H - 92 - 16 * Math.sin(x * 0.006 + 1) - 8 * Math.sin(x * 0.021));
        q.lineTo(W, H);
        q.closePath();
        q.fill();
        if (SK.snow) {
          q.fillStyle = SK.snow;
          q.globalAlpha = 0.4;
          q.beginPath();
          for (let x = 0; x <= W; x += 6) q.lineTo(x, H - 92 - 16 * Math.sin(x * 0.006 + 1) - 8 * Math.sin(x * 0.021));
          for (let x = W; x >= 0; x -= 6) q.lineTo(x, H - 87 - 16 * Math.sin(x * 0.006 + 1) - 8 * Math.sin(x * 0.021) + 2 * Math.sin(x * 0.09));
          q.closePath();
          q.fill();
          q.globalAlpha = 1;
        }
        paintTown(q, panelX - 10, W, H - 32);

        // The field: a window onto a darker sky, with a faint town along its foot.
        q.save();
        q.beginPath();
        q.roundRect(fx, fy, fw, fh, fieldR);
        q.clip();
        for (let i = 0; i < SK.field.length; i++) {
          const y0 = Math.round(fy + (fh * i) / SK.field.length);
          q.fillStyle = SK.field[i];
          q.fillRect(fx, y0, fw, Math.ceil(fh / SK.field.length) + 1);
        }
        q.fillStyle = SK.star;
        const nStars = SK.extraStars ? 150 : 80;
        for (let i = 0; i < nStars; i++) {
          q.globalAlpha = 0.18 + R() * 0.4;
          const s = R() < 0.9 ? 1.2 : 2;
          q.fillRect(Math.round(fx + R() * fw), Math.round(fy + R() * fh * 0.85), s, s);
        }
        q.globalAlpha = 1;
        // Skyline: hills, roofs, a dome and two minarets, kept dim so the comet reads.
        const foot = fy + fh;
        q.fillStyle = SK.skyline2;
        q.beginPath();
        q.moveTo(fx, foot);
        for (let x = fx; x <= fx + fw; x += 8) q.lineTo(x, foot - 58 - 14 * Math.sin((x - fx) * 0.011 + 2));
        q.lineTo(fx + fw, foot);
        q.closePath();
        q.fill();
        q.fillStyle = SK.skyline;
        const G = rng(31);
        for (let x = fx - 10; x < fx + fw; x += 26 + G() * 18) {
          const wd = 20 + G() * 12;
          const ht = 14 + G() * 14;
          const b = foot - 4 - G() * 10;
          q.fillRect(x, b - ht, wd, ht + 20);
          q.beginPath();
          q.moveTo(x - 4, b - ht + 1);
          q.lineTo(x + wd * 0.35, b - ht - ht * 0.8);
          q.lineTo(x + wd * 0.65, b - ht - ht * 0.8);
          q.lineTo(x + wd + 4, b - ht + 1);
          q.closePath();
          q.fill();
        }
        const domeX = fx + fw * 0.3;
        q.beginPath();
        q.ellipse(domeX, foot - 34, 26, 26, 0, Math.PI, TAU);
        q.fill();
        q.fillRect(domeX - 42, foot - 34, 84, 40);
        for (const [mnx, tall] of [[domeX + 52, 120], [fx + fw * 0.78, 86]]) {
          q.fillRect(mnx - 5, foot - tall, 10, tall);
          q.fillRect(mnx - 8, foot - tall * 0.72, 16, 3);
          q.beginPath();
          q.moveTo(mnx - 6, foot - tall + 1);
          q.lineTo(mnx, foot - tall - 22);
          q.lineTo(mnx + 6, foot - tall + 1);
          q.closePath();
          q.fill();
        }
        // The old bridge, in silhouette.
        const bx = fx + fw * 0.55;
        q.beginPath();
        q.moveTo(bx - 70, foot);
        q.lineTo(bx - 70, foot - 30);
        q.quadraticCurveTo(bx, foot - 66, bx + 70, foot - 30);
        q.lineTo(bx + 70, foot);
        q.lineTo(bx + 56, foot);
        q.quadraticCurveTo(bx + 50, foot - 46, bx, foot - 48);
        q.quadraticCurveTo(bx - 50, foot - 46, bx - 56, foot);
        q.closePath();
        q.fill();
        q.fillRect(bx - 84, foot - 48, 20, 48);
        q.fillRect(bx + 64, foot - 52, 20, 52);
        // Faint dots at every cell, so the grid can be felt.
        q.fillStyle = 'rgba(255, 255, 255, 0.07)';
        q.beginPath();
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const cx = fx + (x + 0.5) * cell;
            const cy = fy + (y + 0.5) * cell;
            q.moveTo(cx + 1.3, cy);
            q.arc(cx, cy, 1.3, 0, TAU);
          }
        }
        q.fill();
        q.restore();
        // The copper frame, with eight-pointed stars at the corners.
        q.lineJoin = 'round';
        q.strokeStyle = COPPER_DARK;
        q.lineWidth = 7;
        q.beginPath();
        q.roundRect(fx - 3, fy - 2, fw + 6, fh + 6, fieldR + 3);
        q.stroke();
        q.strokeStyle = COPPER;
        q.lineWidth = 5;
        q.beginPath();
        q.roundRect(fx - 3, fy - 3, fw + 6, fh + 6, fieldR + 3);
        q.stroke();
        q.strokeStyle = COPPER_LIGHT;
        q.lineWidth = 1.5;
        q.beginPath();
        q.roundRect(fx - 4.5, fy - 4.5, fw + 9, fh + 9, fieldR + 4);
        q.stroke();
        for (const [sx, sy] of [[fx + 10, fy + 10], [fx + fw - 10, fy + 10], [fx + 10, fy + fh - 10], [fx + fw - 10, fy + fh - 10]]) {
          q.fillStyle = COPPER;
          starPath(q, sx, sy, 8, 0.62, 8, 0);
          q.fill();
          q.fillStyle = COPPER_LIGHT;
          q.beginPath();
          q.arc(sx, sy, 2.6, 0, TAU);
          q.fill();
        }
        // The pad: a copper-rimmed medallion with enamel tiles.
        q.fillStyle = '#081b22';
        q.beginPath();
        q.arc(padX, padY + 4, padR + 12, 0, TAU);
        q.fill();
        q.fillStyle = '#0d2a33';
        q.beginPath();
        q.arc(padX, padY, padR + 12, 0, TAU);
        q.fill();
        q.strokeStyle = COPPER;
        q.lineWidth = 4;
        q.beginPath();
        q.arc(padX, padY, padR + 10, 0, TAU);
        q.stroke();
        q.strokeStyle = COPPER_LIGHT;
        q.lineWidth = 1.2;
        q.beginPath();
        q.arc(padX, padY, padR + 7, 0, TAU);
        q.stroke();
        const base = wedgeArt(false);
        for (let i = 0; i < 4; i++) {
          q.save();
          q.translate(padX, padY);
          q.rotate(ANGLE[i] + Math.PI / 2);
          q.drawImage(base.c, -base.half, -base.half, base.half * 2, base.half * 2);
          q.restore();
        }
        // The hub: a copper star.
        q.fillStyle = COPPER_DARK;
        q.beginPath();
        q.arc(padX, padY, padHub - GAP + 2, 0, TAU);
        q.fill();
        q.fillStyle = COPPER;
        starPath(q, padX, padY, padHub - GAP, 0.66, 8, -Math.PI / 2);
        q.fill();
        q.fillStyle = COPPER_LIGHT;
        starPath(q, padX, padY, (padHub - GAP) * 0.55, 0.6, 8, -Math.PI / 2 + Math.PI / 8);
        q.fill();
        q.fillStyle = COPPER_DARK;
        q.beginPath();
        q.arc(padX, padY, 3, 0, TAU);
        q.fill();
        return c;
      }

      function buildArt() {
        sparkGold = sparkle('#fcd34d');
        sparkWhite = sparkle('#e0f2fe');
        sparkCoral = sparkle('#fb7185');
        dotBlue = dot('#a5dcfb');
        plusOne = textArt('+1', 28, '#fde68a');

        // The star: flat gold, a lighter left half, an orange rim.
        starR = cell * 0.5;
        starHalf = Math.ceil(starR * 1.3);
        const s = makeCanvas(starHalf * 2, starHalf * 2);
        const sq = s.q;
        sq.lineJoin = 'round';
        sq.fillStyle = '#e8890c';
        sq.strokeStyle = '#e8890c';
        sq.lineWidth = starR * 0.3;
        starPath(sq, starHalf, starHalf + 1.5, starR * 0.88, 0.5, 5, -Math.PI / 2);
        sq.fill();
        sq.stroke();
        sq.fillStyle = '#fbbf24';
        sq.strokeStyle = '#fbbf24';
        sq.lineWidth = starR * 0.16;
        starPath(sq, starHalf, starHalf, starR * 0.86, 0.5, 5, -Math.PI / 2);
        sq.fill();
        sq.stroke();
        sq.save();
        sq.clip();
        sq.fillStyle = '#fde68a';
        sq.fillRect(0, 0, starHalf, starHalf * 2);
        sq.restore();
        sq.fillStyle = '#fff7d6';
        sq.beginPath();
        sq.ellipse(starHalf - starR * 0.22, starHalf - starR * 0.3, starR * 0.12, starR * 0.2, -0.5, 0, TAU);
        sq.fill();
        starImg = s.c;

        card = cardArt(420, 340);
        lit = wedgeArt(true);
        backdrop = buildBackdrop();
        // Stars in the field that twinkle.
        const R = rng(11 + skyIndex);
        twinkles = [];
        for (let i = 0; i < 9; i++) twinkles.push({ x: R() * fw, y: R() * fh * 0.7, ph: R() * TAU, sp: 0.0012 + R() * 0.0016 });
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
        padR = Math.floor(Math.min(panelW / 2 - 24, (h - TOP - 130) / 2));
        padHub = Math.round(padR * 0.3);
        padY = Math.round(TOP + (h - TOP) / 2 - 36);
        buildArt();
        lastRender = 0;
        render(performance.now());
        invalidate();
      }

      // ----------------------------------------------------- the game --

      function toReady() {
        phase = 'ready';
        game = newGame(cols, rows);
        fromTail = game.body[game.body.length - 1];
        frac = 1;
        pn = 0;
        rn = 0;
        tn = 0;
        shakeLeft = 0;
        scorePop = 0;
        moonStep = 0;
        ctx.setBusy(false);
      }

      function start(dir) {
        // A new sky for every round after the first.
        if (rounds > 0) {
          skyIndex = (skyIndex + 1) % SKIES.length;
          SK = SKIES[skyIndex];
          store.set('sky', skyIndex);
          if (W) buildArt();
        }
        rounds++;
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
        tn = 0;
        shakeLeft = 0;
        scorePop = 0;
        dustAcc = 0;
        moonStep = 0;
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
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * TAU + Math.random() * 0.35;
          const v = 120 + Math.random() * 190;
          emit(x, y, Math.cos(a) * v, Math.sin(a) * v, 420 + Math.random() * 420, 6 + Math.random() * 6, i % 4 === 0 ? 2 : i % 2 ? 4 : 1);
        }
        ring(x, y, 1);
        popText(x, y - cell * 0.4);
        scorePop = 1;
        starBorn = now;
        gulpAt = now;
        const score = game.score;
        const ms = Math.min(MOON_STEPS.length - 1, Math.floor(score / 5));
        if (ms !== moonStep) {
          moonStep = ms;
          moonPopAt = now;
        }
        if (score % 10 === 0) showerAt = now;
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
        for (let i = 0; i < 16; i++) {
          const a = Math.random() * TAU;
          const v = 50 + Math.random() * 140;
          emit(x, y, Math.cos(a) * v, Math.sin(a) * v, 500 + Math.random() * 400, 7 + Math.random() * 6, 3);
        }
      }

      function showResult() {
        overShown = true;
        if (!newBest || game.score === 0) return;
        if (!full) sound.ui.win();
        const cx = fw / 2;
        const cy = fh / 2 - 150;
        for (let i = 0; i < 40; i++) {
          const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
          const v = 120 + Math.random() * 220;
          emit(cx + (Math.random() - 0.5) * 300, cy, Math.cos(a) * v, Math.sin(a) * v, 800 + Math.random() * 700, 8 + Math.random() * 6, i % 3 === 0 ? 2 : i % 3 === 1 ? 4 : 1);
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
        prot[i] = Math.random() * TAU;
        pvr[i] = (Math.random() - 0.5) * 10;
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

      function popText(x, y) {
        if (tn >= MAXT) return;
        tx[tn] = x;
        ty[tn] = y;
        tage[tn] = 0;
        tn++;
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
            prot[i] = prot[pn];
            pvr[i] = pvr[pn];
            pkind[i] = pkind[pn];
            continue;
          }
          px[i] += pvx[i] * s;
          py[i] += pvy[i] * s;
          pvx[i] *= drag;
          pvy[i] *= drag;
          if (pkind[i] === 4) pvy[i] += 220 * s; // shards fall
          prot[i] += pvr[i] * s;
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
        for (let i = 0; i < tn; ) {
          tage[i] += dt;
          if (tage[i] >= TEXT_MS) {
            tn--;
            tx[i] = tx[tn];
            ty[i] = ty[tn];
            tage[i] = tage[tn];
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

      /** True while something needs 60 frames a second; the rest is drawn at 30. */
      function busy(now) {
        if (phase === 'playing') return true;
        if (pn > 0 || rn > 0 || tn > 0 || shakeLeft > 0 || scorePop > 0 || pressedBtn) return true;
        for (let i = 0; i < 4; i++) if (light[i] > 0 && !held[i]) return true;
        return phase === 'over' && now - overAt < OVER_DELAY + FADE + 40;
      }

      function frame(now) {
        raf = 0;
        if (!W) return;
        if (!busy(now) && lastRender && now - lastRender < 30) {
          raf = requestAnimationFrame(frame);
          return;
        }
        lastRender = now;
        const dt = Math.min(50, Math.max(0, now - lastNow));
        lastNow = now;
        update(dt, now);
        render(now);
        if (!document.hidden) raf = requestAnimationFrame(frame);
      }

      function update(dt, now) {
        world += dt;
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
              emit(headX, headY, -mx * back - my * side, -my * back + mx * side, 450 + Math.random() * 450, 3 + Math.random() * 3, 0);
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
        // Blinks, shooting stars, lights in the town.
        if (now - blinkAt > nextBlink) {
          blinkAt = now;
          nextBlink = 2200 + Math.random() * 3500;
        }
        if (world - shootAt > nextShoot) {
          shootAt = world;
          shootX = fw * (0.4 + Math.random() * 0.55);
          shootY = fh * (0.05 + Math.random() * 0.3);
          nextShoot = 7000 + Math.random() * 9000;
        }
        for (const wd of windows) {
          wd.t -= dt;
          if (wd.t <= 0) {
            wd.on = !wd.on;
            wd.t = wd.on ? 6000 + Math.random() * 12000 : 3000 + Math.random() * 6000;
          }
        }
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
            const mv = MOVE[game.heading];
            const k = Math.sin(p * Math.PI) * 0.22;
            hx += mv[0] * k;
            hy += mv[1] * k;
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

      /** The comet's head with its face, drawn at (x, y) and wherever it wraps. */
      function drawHead(x, y, r, dirX, dirY, now, crashed, face = true) {
        x = fold(x, fw);
        y = fold(y, fh);
        const R = r * 1.42;
        shifts(x - R, x + R, y - R, y + R);
        const blink = now - blinkAt < 140;
        for (let i = 0; i < nsx; i++) {
          for (let j = 0; j < nsy; j++) headAt(x + SX[i], y + SY[j], r, dirX, dirY, blink, crashed, face, now);
        }
      }

      function headAt(x, y, r, dirX, dirY, blink, crashed, face, now) {
        // A crisp halo ring, then the head with a highlight.
        g.fillStyle = crashed ? '#fda4af' : '#7dd3fc';
        g.beginPath();
        g.arc(x, y, r * 1.3, 0, TAU);
        g.fill();
        g.fillStyle = crashed ? '#ffe4e6' : '#d6f0ff';
        g.beginPath();
        g.arc(x, y, r * 1.12, 0, TAU);
        g.fill();
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.fill();
        if (!face) return;
        // Eyes look the way it flies.
        const lx = dirX * r * 0.22;
        const ly = dirY * r * 0.16;
        const ex = -dirY * r * 0.34;
        const ey = dirX * r * 0.34;
        const e1x = x + lx + ex;
        const e1y = y + ly + ey - r * 0.08;
        const e2x = x + lx - ex;
        const e2y = y + ly - ey - r * 0.08;
        g.strokeStyle = DARK;
        g.fillStyle = DARK;
        g.lineCap = 'round';
        if (crashed) {
          // Dizzy: little crosses.
          const s = r * 0.17;
          g.lineWidth = r * 0.12;
          g.beginPath();
          g.moveTo(e1x - s, e1y - s);
          g.lineTo(e1x + s, e1y + s);
          g.moveTo(e1x + s, e1y - s);
          g.lineTo(e1x - s, e1y + s);
          g.moveTo(e2x - s, e2y - s);
          g.lineTo(e2x + s, e2y + s);
          g.moveTo(e2x + s, e2y - s);
          g.lineTo(e2x - s, e2y + s);
          g.stroke();
        } else if (blink) {
          g.lineWidth = r * 0.1;
          g.beginPath();
          g.moveTo(e1x - r * 0.14, e1y);
          g.lineTo(e1x + r * 0.14, e1y);
          g.moveTo(e2x - r * 0.14, e2y);
          g.lineTo(e2x + r * 0.14, e2y);
          g.stroke();
        } else {
          g.beginPath();
          g.ellipse(e1x, e1y, r * 0.16, r * 0.22, 0, 0, TAU);
          g.moveTo(e2x + r * 0.16, e2y);
          g.ellipse(e2x, e2y, r * 0.16, r * 0.22, 0, 0, TAU);
          g.fill();
          g.fillStyle = '#ffffff';
          g.beginPath();
          g.arc(e1x + r * 0.05, e1y - r * 0.08, r * 0.065, 0, TAU);
          g.moveTo(e2x + r * 0.115, e2y - r * 0.08);
          g.arc(e2x + r * 0.05, e2y - r * 0.08, r * 0.065, 0, TAU);
          g.fill();
        }
        // Rosy cheeks and a small smile.
        g.fillStyle = '#fbcfe8';
        g.beginPath();
        g.arc(e1x - dirX * r * 0.05 + ex * 0.35, e1y + r * 0.26, r * 0.1, 0, TAU);
        g.moveTo(e2x + r * 0.1, e2y + r * 0.26);
        g.arc(e2x - dirX * r * 0.05 - ex * 0.35, e2y + r * 0.26, r * 0.1, 0, TAU);
        g.fill();
        if (!crashed) {
          const gulp = now - gulpAt < 260;
          g.strokeStyle = DARK;
          g.lineWidth = r * 0.08;
          g.beginPath();
          const mx = x + lx * 1.2;
          const my = y + ly * 1.2 + r * 0.24;
          if (gulp) g.arc(mx, my, r * 0.13, 0, TAU);
          else g.arc(mx, my - r * 0.06, r * 0.14, 0.35, Math.PI - 0.35);
          g.stroke();
        }
        g.lineCap = 'butt';
      }

      function drawComet(now) {
        const n = buildPoints(phase === 'playing' ? frac : 1, now);
        const crashed = phase === 'over' && !full;
        // Colour and width follow the distance from the head along the body,
        // so they slide smoothly as it moves. A short comet stays mostly blue.
        let total = 0;
        for (let k = 0; k < n - 1; k++) total += Math.abs(pts[k * 2 + 2] - pts[k * 2]) + Math.abs(pts[k * 2 + 3] - pts[k * 2 + 1]);
        const span = Math.max(total, 11);
        // The body, tapering and cooling from the head back, drawn tail first
        // in short pieces so the colour and width change without steps.
        g.lineCap = 'round';
        let d = total;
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
            const width = cell * (0.6 - 0.3 * f);
            g.strokeStyle = RAMP[Math.round(f * 63)];
            g.lineWidth = width;
            segWrapped(ax + (bx - ax) * u1, ay + (by - ay) * u1, ax + (bx - ax) * u0, ay + (by - ay) * u0, width / 2);
          }
          d -= len;
        }
        // A bright core along the front of the tail.
        d = 0;
        g.strokeStyle = CORE;
        for (let k = 0; k < n - 1 && d < 5; k++) {
          const ax = (pts[k * 2] + 0.5) * cell;
          const ay = (pts[k * 2 + 1] + 0.5) * cell;
          const bx = (pts[k * 2 + 2] + 0.5) * cell;
          const by = (pts[k * 2 + 3] + 0.5) * cell;
          d += Math.abs(pts[k * 2 + 2] - pts[k * 2]) + Math.abs(pts[k * 2 + 3] - pts[k * 2 + 1]);
          g.globalAlpha = Math.max(0, 1 - d / 5) * 0.9;
          g.lineWidth = cell * 0.18 * (1 - d / 6);
          segWrapped(ax, ay, bx, by, cell * 0.1);
        }
        g.globalAlpha = 1;
        // The head: it swells when it gulps a star.
        const hx = (pts[0] + 0.5) * cell;
        const hy = (pts[1] + 0.5) * cell;
        headX = fold(hx, fw);
        headY = fold(hy, fh);
        const gp = (now - gulpAt) / 300;
        const swell = gp < 1 ? 1 + 0.28 * Math.sin(gp * Math.PI) : 1;
        const mv = MOVE[game.heading];
        drawHead(hx, hy, cell * 0.41 * swell, mv[0], mv[1], now, crashed);
      }

      function drawStar(now) {
        const s = game.star;
        if (!s) return;
        const x = (s.x + 0.5) * cell;
        const y = (s.y + 0.5) * cell;
        const born = clamp01((now - starBorn) / 420);
        const scale = (born < 1 ? Math.max(0, easeBack(born)) : 1) * (1 + 0.06 * Math.sin(now * 0.004));
        g.save();
        g.translate(x, y);
        g.rotate(Math.sin(now * 0.0013) * 0.22);
        g.scale(scale, scale);
        g.drawImage(starImg, -starHalf, -starHalf, starHalf * 2, starHalf * 2);
        g.restore();
        // Two tiny sparkles circle it.
        if (born >= 1) {
          for (let i = 0; i < 2; i++) {
            const a = now * 0.0021 + i * Math.PI;
            const k = 4 + 2.5 * Math.sin(now * 0.008 + i * 2);
            g.drawImage(sparkWhite, x + Math.cos(a) * cell * 0.62 - k, y + Math.sin(a) * cell * 0.5 - k, k * 2, k * 2);
          }
        }
      }

      function drawRings() {
        for (let i = 0; i < rn; i++) {
          const p = rage[i] / RING_MS;
          const e = easeOut(p);
          g.globalAlpha = (1 - p) * 0.85;
          g.strokeStyle = RING_COLOR[rkind[i]];
          g.lineWidth = 4 * (1 - p) + 1;
          g.beginPath();
          g.arc(rx[i], ry[i], cell * (0.35 + 1.4 * e), 0, TAU);
          g.stroke();
        }
        g.globalAlpha = 1;
      }

      function drawTexts() {
        for (let i = 0; i < tn; i++) {
          const p = tage[i] / TEXT_MS;
          const pop = p < 0.15 ? 0.5 + (p / 0.15) * 0.75 : p < 0.3 ? 1.25 - ((p - 0.15) / 0.15) * 0.25 : 1;
          g.globalAlpha = 1 - clamp01((p - 0.6) / 0.4);
          const w = plusOne.w * pop;
          const h = plusOne.h * pop;
          g.drawImage(plusOne.c, tx[i] - w / 2, ty[i] - h / 2 - 34 * easeOut(p), w, h);
        }
        g.globalAlpha = 1;
      }

      /** Dust (dust = true) goes under the comet, sparkles and shards over everything. */
      function drawParticles(dust) {
        if (!pn) return;
        for (let i = 0; i < pn; i++) {
          const kind = pkind[i];
          if ((kind === 0) !== dust) continue;
          const life = plife[i] / pmax[i];
          if (kind === 0) {
            const size = psize[i] * (0.4 + 0.6 * life);
            g.globalAlpha = life * 0.8;
            g.drawImage(dotBlue, px[i] - size, py[i] - size, size * 2, size * 2);
          } else if (kind === 4) {
            // A gold shard, tumbling.
            const s = psize[i] * 0.7;
            const flip = Math.cos(prot[i] * 1.7);
            g.globalAlpha = life < 0.3 ? life / 0.3 : 1;
            g.setTransform(Math.cos(prot[i]) * dpr, Math.sin(prot[i]) * dpr, -Math.sin(prot[i]) * flip * dpr, Math.cos(prot[i]) * flip * dpr, (px[i] + fx + shakeX) * dpr, (py[i] + fy + shakeY) * dpr);
            g.fillStyle = (i & 1) === 0 ? '#fbbf24' : '#fde68a';
            g.beginPath();
            g.moveTo(-s, s * 0.6);
            g.lineTo(0, -s);
            g.lineTo(s, s * 0.6);
            g.fill();
            g.setTransform(dpr, 0, 0, dpr, (fx + shakeX) * dpr, (fy + shakeY) * dpr);
          } else {
            const img = kind === 1 ? sparkGold : kind === 2 ? sparkWhite : sparkCoral;
            const size = psize[i] * (0.45 + 0.55 * life);
            g.globalAlpha = life < 0.4 ? life / 0.4 : 1;
            g.drawImage(img, px[i] - size, py[i] - size, size * 2, size * 2);
          }
        }
        g.globalAlpha = 1;
      }

      /** The moon in the window: it grows a step every five stars. */
      function drawMoon(now) {
        const mx = fw - cell * 1.9;
        const my = cell * 1.6;
        const r = cell * 0.72;
        const lit = phase === 'ready' ? MOON_STEPS[0] : MOON_STEPS[moonStep];
        const pop = (now - moonPopAt) / 500;
        const s = pop < 1 ? 1 + 0.22 * Math.sin(pop * Math.PI) : 1;
        g.save();
        g.translate(mx, my);
        g.scale(s, s);
        g.fillStyle = SK.moon;
        g.globalAlpha = 0.07;
        g.beginPath();
        g.arc(0, 0, r, 0, TAU);
        g.fill();
        g.globalAlpha = 1;
        g.rotate(-0.35);
        moonPath(g, r, lit);
        g.fillStyle = SK.moon;
        g.fill();
        g.clip();
        g.fillStyle = SK.moonShade;
        g.beginPath();
        g.arc(r * 0.3, -r * 0.35, r * 0.2, 0, TAU);
        g.moveTo(r * 0.59, r * 0.3);
        g.arc(r * 0.45, r * 0.3, r * 0.14, 0, TAU);
        g.moveTo(r * 0.04, r * 0.1);
        g.arc(-r * 0.2, r * 0.1, r * 0.24, 0, TAU);
        g.fill();
        g.restore();
      }

      /** A shooting star: a crisp line that runs and shortens. */
      function streak(t0, x0, y0) {
        const p = (world - t0) / 700;
        if (p < 0 || p >= 1) return;
        const hx = x0 - 240 * p;
        const hy = y0 + 100 * p;
        const len = 64 * (1 - p);
        g.globalAlpha = 1 - p * 0.6;
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(hx, hy);
        g.lineTo(hx + len, hy - len * 0.42);
        g.stroke();
      }

      /** Twinkling stars and a shooting star now and then, in the window. */
      function drawSkyLife(now) {
        for (const t of twinkles) {
          const k = Math.sin(world * t.sp + t.ph);
          if (k < 0.2) continue;
          const s = 2 + 5 * k;
          g.drawImage(sparkWhite, t.x - s, t.y - s, s * 2, s * 2);
        }
        g.strokeStyle = SK.star;
        g.lineCap = 'round';
        streak(shootAt, shootX, shootY);
        // Every ten stars, a little shower.
        const sp = now - showerAt;
        if (sp < 1600) {
          const t0 = world - sp;
          streak(t0, fw * 0.5, fh * 0.08);
          streak(t0 + 220, fw * 0.8, fh * 0.16);
          streak(t0 + 450, fw * 0.65, fh * 0.03);
          streak(t0 + 650, fw * 0.95, fh * 0.1);
        }
        g.globalAlpha = 1;
        g.lineCap = 'butt';
      }

      /** Windows in the town that someone switches on or off; the river shimmers. */
      function drawTownLife() {
        for (const wd of windows) {
          if (wd.on === wd.base) continue;
          g.fillStyle = wd.on ? SK.win : SK.winDark;
          g.fillRect(wd.x, wd.y, wd.w, wd.h);
        }
        g.fillStyle = SK.riverLine;
        for (const gl of glints) {
          const a = 0.5 + 0.5 * Math.sin(world * 0.0015 + gl.ph);
          if (a < 0.3) continue;
          g.globalAlpha = a;
          g.fillRect(gl.x + Math.sin(world * 0.0004 + gl.ph) * 5, gl.y, gl.len * a, 1.6);
        }
        g.globalAlpha = 1;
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
          // A pressed tile sinks a little.
          const sink = held[i] ? 0.96 : 1;
          g.scale(sink, sink);
          g.drawImage(lit.c, -lit.half, -lit.half, lit.half * 2, lit.half * 2);
          g.restore();
        }
        g.globalAlpha = 1;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.lineWidth = Math.max(4, padR * 0.05);
        const cur = phase === 'playing' ? lastDir(game) : null;
        for (let i = 0; i < 4; i++) {
          const d = DIRS[i];
          if (light[i] > 0.4) g.strokeStyle = DARK;
          else if (phase === 'over') g.strokeStyle = 'rgba(246, 234, 208, 0.35)';
          else if (cur === d) g.strokeStyle = '#fcd34d';
          else if (cur && OPPOSITE[cur] === d) g.strokeStyle = 'rgba(246, 234, 208, 0.3)';
          else g.strokeStyle = '#f6ead0';
          chevron(i);
        }
        g.lineCap = 'butt';
        g.lineJoin = 'miter';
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

      function text(str, x, y, size, color, weight = 600, align = 'center', shadow = null) {
        g.font = font(weight, size);
        g.textAlign = align;
        g.textBaseline = 'middle';
        if (shadow) {
          g.fillStyle = shadow;
          g.fillText(str, x, y + Math.max(2, size * 0.06));
        }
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
      function bestLine(x, y, size, color = P.dim, pill = false) {
        if (bestKey !== best * 100 + size) {
          bestKey = best * 100 + size;
          bestLabel = `Rekord: ${best}`;
          g.font = font(600, size);
          bestWidth = g.measureText(bestLabel).width;
        }
        const r = size * 0.5;
        const total = r * 2 + 10 + bestWidth;
        const left = x - total / 2;
        if (pill) {
          g.fillStyle = 'rgba(5, 8, 22, 0.7)';
          g.beginPath();
          g.roundRect(left - 16, y - size * 0.85, total + 32, size * 1.7, size * 0.85);
          g.fill();
        }
        starIcon(left + r, y, r);
        text(bestLabel, left + r * 2 + 10, y + 1, size, color, 600, 'left');
      }

      let scoreShown = -1;

      function drawScore() {
        if (game.score !== scoreShown) {
          scoreShown = game.score;
          scoreText = String(scoreShown);
          g.font = font(600, 40);
          scoreWidth = g.measureText(scoreText).width;
        }
        const passed = bestAtStart > 0 && game.score > bestAtStart;
        const s = 1 + 0.24 * scorePop * scorePop;
        const r = 15;
        const total = r * 2 + 12 + scoreWidth;
        g.save();
        g.translate(fx + fw / 2, 42);
        g.scale(s, s);
        g.fillStyle = 'rgba(5, 8, 22, 0.55)';
        g.beginPath();
        g.roundRect(-total / 2 - 18, -24, total + 36, 48, 24);
        g.fill();
        starIcon(-total / 2 + r, 0, r);
        text(scoreText, -total / 2 + r * 2 + 12, 2, 40, passed ? P.gold : P.white, 600, 'left');
        g.restore();
        if (phase === 'playing') {
          if (passed) {
            g.fillStyle = 'rgba(5, 8, 22, 0.7)';
            g.beginPath();
            g.roundRect(padX - 80, padY + padR + 46 - 20, 160, 40, 20);
            g.fill();
            text('Novi rekord', padX, padY + padR + 47, 24, P.gold, 600);
          } else if (best > 0) bestLine(padX, padY + padR + 46, 22, P.ink, true);
        }
      }

      function dimField(alpha) {
        g.globalAlpha *= alpha;
        g.fillStyle = '#050816';
        g.beginPath();
        g.roundRect(fx, fy, fw, fh, fieldR);
        g.fill();
        g.globalAlpha /= alpha;
      }

      // Buttons, in screen pixels.
      const playBtn = { x: 0, y: 0, r: 56 };
      const againBtn = { x: 0, y: 0, w: 250, h: 72 };

      /** The start screen's picture: a comet with a face sweeping up towards a star. */
      function drawHero(cx, cy, now) {
        const n = 28;
        let lx = 0;
        let ly = 0;
        g.lineCap = 'round';
        const bob = Math.sin(now * 0.002) * 4;
        for (let i = 0; i <= n; i++) {
          // Along a gentle curve from the tail (i = 0) to the head (i = n).
          const t = i / n;
          const x = cx - 150 + 228 * t;
          const y = cy + 34 - 62 * t - 42 * t * (1 - t) + bob * t;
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
        g.lineCap = 'butt';
        // The hero is drawn in field coordinates for headAt.
        headAt(lx, ly, 19, 0.97, -0.25, now - blinkAt < 140, false, true, now);
        starIcon(lx + 62, ly - 18 - bob, 17);
      }

      function roundButton(x, y, r, down) {
        const d = down ? 4 : 0;
        g.fillStyle = '#a95f0a';
        g.beginPath();
        g.arc(x, y + 6, r, 0, TAU);
        g.fill();
        g.fillStyle = P.gold;
        g.beginPath();
        g.arc(x, y + d, r, 0, TAU);
        g.fill();
        g.fillStyle = '#fcd770';
        g.beginPath();
        g.arc(x, y + d, r, Math.PI * 1.05, Math.PI * 1.75);
        g.arc(x, y + d, r * 0.84, Math.PI * 1.75, Math.PI * 1.05, true);
        g.closePath();
        g.fill();
        g.fillStyle = DARK;
        g.lineJoin = 'round';
        g.lineWidth = r * 0.1;
        g.strokeStyle = DARK;
        g.beginPath();
        g.moveTo(x - r * 0.24, y + d - r * 0.36);
        g.lineTo(x + r * 0.4, y + d);
        g.lineTo(x - r * 0.24, y + d + r * 0.36);
        g.closePath();
        g.fill();
        g.stroke();
        g.lineJoin = 'miter';
      }

      function drawReady(now) {
        dimField(0.35);
        const cx = fx + fw / 2;
        const cy = fy + fh / 2;
        g.save();
        g.translate(fx, fy);
        drawHero(cx - fx, cy - fy - 148, now);
        g.restore();
        text('Kometa', cx, cy - 62, 56, '#fff6e0', 600, 'center', '#050816');
        text('Hvataj zvijezde. Ne diraj svoj rep.', cx, cy - 14, 22, 'rgba(240, 236, 255, 0.8)', 400, 'center', '#050816');
        playBtn.x = cx;
        playBtn.y = cy + 82;
        roundButton(cx, playBtn.y, playBtn.r, pressedBtn === 'play');
        if (best > 0) bestLine(cx, cy + 180, 24, P.ink, true);
      }

      function drawOver(now) {
        const a = easeOut(clamp01((now - overAt - OVER_DELAY) / FADE));
        g.globalAlpha = a;
        dimField(0.5);
        const cx = fx + fw / 2;
        const cy = fy + fh / 2;
        const rise = (1 - a) * -30;
        const top = cy - 170 + rise;
        g.drawImage(card, cx - 210, top, 420, 340);
        text(full ? 'Nebo je puno!' : 'Uhvaćene zvijezde', cx, top + 64, 24, 'rgba(240, 236, 255, 0.75)', 400);
        const t = (now - overAt - OVER_DELAY) / 1000;
        const pop = t < 0.3 ? 0.6 + 0.5 * easeOut(clamp01(t / 0.3)) : 1.1 - 0.1 * clamp01((t - 0.3) / 0.2);
        g.save();
        g.translate(cx, top + 124);
        g.scale(pop, pop);
        text(String(game.score), 0, 0, 72, '#fff6e0', 600, 'center', '#050816');
        g.restore();
        if (newBest && game.score > 0) {
          text('Novi rekord!', cx, top + 186, 30, P.gold, 600);
          g.font = font(600, 30);
          const half = g.measureText('Novi rekord!').width / 2;
          starIcon(cx - half - 24, top + 184, 13);
          starIcon(cx + half + 24, top + 184, 13);
        } else {
          bestLine(cx, top + 186, 24);
        }
        againBtn.x = cx - againBtn.w / 2;
        againBtn.y = top + 216;
        const down = pressedBtn === 'again' ? 4 : 0;
        const bx = againBtn.x;
        const by = againBtn.y;
        const bw = againBtn.w;
        const bh = againBtn.h;
        g.fillStyle = '#a95f0a';
        g.beginPath();
        g.roundRect(bx, by + 6, bw, bh, bh / 2);
        g.fill();
        g.fillStyle = P.gold;
        g.beginPath();
        g.roundRect(bx, by + down, bw, bh, bh / 2);
        g.fill();
        g.fillStyle = '#fcd770';
        g.beginPath();
        g.roundRect(bx + bh * 0.3, by + down + 6, bw - bh * 0.6, 6, 3);
        g.fill();
        text('Igraj opet', cx, by + bh / 2 + down + 2, 26, DARK, 600);
        g.globalAlpha = 1;
      }

      let shakeX = 0;
      let shakeY = 0;

      function render(now) {
        if (!g || !backdrop) return;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        shakeX = 0;
        shakeY = 0;
        if (shakeLeft > 0) {
          const k = shakeLeft / SHAKE_MS;
          const age = SHAKE_MS - shakeLeft;
          const amp = 7 * k * k;
          g.fillStyle = SK.out[0];
          g.fillRect(0, 0, W, H);
          shakeX = Math.sin(age * 0.11) * amp;
          shakeY = Math.cos(age * 0.083) * amp * 0.6;
          g.translate(shakeX, shakeY);
        }
        g.drawImage(backdrop, 0, 0, W, H);
        drawTownLife();
        drawPad();
        // Everything in the field, clipped to it once.
        g.save();
        g.beginPath();
        g.roundRect(fx, fy, fw, fh, fieldR);
        g.clip();
        g.translate(fx, fy);
        drawMoon(now);
        drawSkyLife(now);
        if (phase !== 'ready') {
          drawStar(now);
          drawParticles(true);
          drawComet(now);
          drawRings();
        }
        g.translate(-fx, -fy);
        if (phase === 'ready') drawReady(now);
        else if (phase === 'over' && overShown) drawOver(now);
        g.translate(fx, fy);
        drawParticles(false);
        drawTexts();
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
          lastRender = 0;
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

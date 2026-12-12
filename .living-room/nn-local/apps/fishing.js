/*
 * Quiet Lake, for the living-room catalog (Raspberry Pi touchscreen, 1024x600).
 *
 * A calm fishing game at golden hour. Press and hold on the water to swing
 * the rod back, let go to cast. Wait while the bobber bobs; when it dips,
 * tap. Then reel: hold to reel in and let go to give line, keeping the
 * marker in the green while the fish pulls. Every fish is measured, written
 * into the fish book and let go again with a happy splash.
 *
 * Eight lake and river fish, from the common roach to the legendary huchen
 * of the Bosnian rivers. Flat colours and crisp shapes throughout, no glows.
 *
 * Performance on the Pi: the sky, hills, water and jetty are painted once;
 * each frame copies them and draws only what moves (glints, the bobber, the
 * rod, the reeds). The scene runs at 30 frames a second while it is calm and
 * 60 while casting or reeling, and stops entirely under the fish book. The
 * water's sound is one looping noise buffer through a filter, stopped on
 * unmount along with every timer.
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  const RARITY = [
    { name: 'Obična', color: '#6ee7b7', ink: '#065f46', zone: 0.18, force: 0.7, rate: 0.21, drift: 0 },
    { name: 'Rjeđa', color: '#7dd3fc', ink: '#075985', zone: 0.16, force: 0.9, rate: 0.18, drift: 0.05 },
    { name: 'Rijetka', color: '#c4b5fd', ink: '#4c1d95', zone: 0.14, force: 1.1, rate: 0.155, drift: 0.08 },
    { name: 'Legendarna', color: '#fbbf24', ink: '#78350f', zone: 0.13, force: 1.3, rate: 0.135, drift: 0.1 },
  ];

  /**
   * The fish. Shapes are in units of a 100-long fish facing right: d is the
   * half-depth, px where it is deepest, pd the tail stalk, head how blunt
   * the snout is, belly how much deeper below than above.
   */
  const FISH = [
    {
      id: 'roach', name: 'Bodorka', rarity: 0, weight: 26, min: 12, max: 32,
      d: 15, px: 50, pd: 5, head: 0.8, belly: 1.05, tailH: 15, fork: 1,
      base: '#c3ccd3', back: '#4f6b7d', belly2: '#eef2f3', fin: '#e0604d', tail: '#b8705f', eye: '#d63b2f',
      dorsal: [{ x0: 44, x1: 56, h: 11 }], anal: { x0: 26, x1: 36, h: 7 }, pattern: 'line',
    },
    {
      id: 'perch', name: 'Grgeč', rarity: 0, weight: 24, min: 14, max: 42,
      d: 16, px: 52, pd: 5.5, head: 0.75, belly: 1.05, tailH: 14, fork: 0.65,
      base: '#a9b54a', back: '#566d2a', belly2: '#f1e6bd', fin: '#ea6a34', tail: '#c9a24a', eye: '#e9b949',
      dorsal: [{ x0: 52, x1: 74, h: 12, spiny: true }, { x0: 34, x1: 49, h: 9 }], anal: { x0: 27, x1: 36, h: 8 }, pattern: 'bars',
    },
    {
      id: 'bream', name: 'Deverika', rarity: 0, weight: 16, min: 25, max: 62,
      d: 19, px: 47, pd: 5.5, head: 0.72, belly: 1.05, tailH: 15, fork: 1,
      base: '#c4a76c', back: '#7a6642', belly2: '#ecdfba', fin: '#8f7f6a', tail: '#7d6e5d', eye: '#e3c66a',
      dorsal: [{ x0: 49, x1: 59, h: 10 }], anal: { x0: 27, x1: 46, h: 6 }, pattern: 'line',
    },
    {
      id: 'trout', name: 'Potočna pastrmka', rarity: 1, weight: 10, min: 25, max: 66,
      d: 13, px: 55, pd: 6, head: 0.7, belly: 1.05, tailH: 13, fork: 0.25,
      base: '#cda25c', back: '#6c5532', belly2: '#f4e5bc', fin: '#b58a52', tail: '#a8804e', eye: '#e2c36e',
      dorsal: [{ x0: 47, x1: 60, h: 10 }], anal: { x0: 26, x1: 35, h: 7 }, adipose: true, pattern: 'trout',
    },
    {
      id: 'grayling', name: 'Lipljen', rarity: 1, weight: 9, min: 25, max: 52,
      d: 13, px: 52, pd: 5, head: 0.65, belly: 1.0, tailH: 14, fork: 1,
      base: '#a3abb5', back: '#4e5767', belly2: '#e6e8eb', fin: '#8b6f8a', tail: '#7d6a86', eye: '#d8c08a',
      dorsal: [{ x0: 36, x1: 70, h: 21, sail: true }], anal: { x0: 26, x1: 35, h: 7 }, adipose: true, pattern: 'specks',
    },
    {
      id: 'carp', name: 'Šaran', rarity: 1, weight: 9, min: 35, max: 86,
      d: 18, px: 48, pd: 6.5, head: 0.75, belly: 1.05, tailH: 16, fork: 0.75,
      base: '#d09d3a', back: '#77561f', belly2: '#f2db8e', fin: '#a7622d', tail: '#a7622d', eye: '#e9c46a',
      dorsal: [{ x0: 30, x1: 62, h: 10 }], anal: { x0: 25, x1: 32, h: 8 }, barbel: true, pattern: 'scales',
    },
    {
      id: 'pike', name: 'Štuka', rarity: 2, weight: 4.5, min: 50, max: 118,
      d: 9, px: 42, pd: 5, head: 0.3, belly: 1.05, tailH: 12, fork: 0.35,
      base: '#6f8b47', back: '#3d5230', belly2: '#eeeccd', fin: '#8f7a35', tail: '#7f6d34', eye: '#e7c35a',
      dorsal: [{ x0: 20, x1: 32, h: 9 }], anal: { x0: 20, x1: 31, h: 8 }, bigMouth: true, pattern: 'pike',
    },
    {
      id: 'huchen', name: 'Mladica', rarity: 3, weight: 1.5, min: 60, max: 130,
      d: 11, px: 50, pd: 5.5, head: 0.55, belly: 1.0, tailH: 12, fork: 0.3,
      base: '#c07558', back: '#5b4550', belly2: '#f2ddd0', fin: '#aa6a57', tail: '#9c6152', eye: '#e8c27a',
      dorsal: [{ x0: 46, x1: 58, h: 9 }], anal: { x0: 25, x1: 34, h: 7 }, adipose: true, pattern: 'xspots',
    },
  ];
  const FISH_BY_ID = new Map(FISH.map((f) => [f.id, f]));

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const clamp01 = (v) => clamp(v, 0, 1);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - (1 - t) ** 3;
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const easeBack = (t) => {
    const c = 1.7;
    return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
  };

  /** A small seeded random, so painted scenery is the same every time. */
  function seeded(seed) {
    let s = seed;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  }

  // ---------------------------------------------------------- fish art --

  /** The top edge of the body at x (units), roughly; fins are rooted inside it. */
  function topY(f, x) {
    if (x <= 18) return -f.pd;
    if (x <= f.px) return -(f.pd + (f.d - f.pd) * Math.sin(((x - 18) / (f.px - 18)) * (Math.PI / 2)));
    return -f.d * Math.cos(((x - f.px) / (98 - f.px)) * (Math.PI / 2)) * 0.96;
  }
  const botY = (f, x) => -topY(f, x) * f.belly;

  function bodyPath(q, f) {
    const { d, px, pd, head, belly } = f;
    q.beginPath();
    q.moveTo(98, 0);
    q.bezierCurveTo(97, -d * head, px + 20, -d, px, -d);
    q.bezierCurveTo(px - 20, -d, 30, -pd * 1.3, 17, -pd);
    q.lineTo(17, pd);
    q.bezierCurveTo(30, pd * 1.3, px - 20, d * belly, px, d * belly);
    q.bezierCurveTo(px + 20, d * belly, 97, d * head * belly, 98, 0);
    q.closePath();
  }

  function tailPath(q, f) {
    const { pd, tailH: th, fork } = f;
    const notch = 3 + 12 * fork;
    q.beginPath();
    q.moveTo(22, -pd * 0.85);
    q.quadraticCurveTo(10, -th * 0.55, 1, -th);
    q.quadraticCurveTo(notch * 0.6, -th * 0.35, notch, 0);
    q.quadraticCurveTo(notch * 0.6, th * 0.35, 1, th);
    q.quadraticCurveTo(10, th * 0.55, 22, pd * 0.85);
    q.closePath();
  }

  function finTop(q, f, fin) {
    const t0 = topY(f, fin.x0);
    const t1 = topY(f, fin.x1);
    const w = fin.x1 - fin.x0;
    q.beginPath();
    q.moveTo(fin.x1 + 1, t1 * 0.5);
    if (fin.sail) {
      q.lineTo(fin.x1 + 2, t1 - fin.h * 0.3);
      q.quadraticCurveTo(fin.x0 + w * 0.55, t0 - fin.h * 1.2, fin.x0 + 4, t0 - fin.h * 0.8);
      q.lineTo(fin.x0 - 1, t0 * 0.4);
    } else {
      q.lineTo(fin.x1 - w * 0.25, t1 - fin.h * 0.25);
      q.quadraticCurveTo(fin.x0 + w * 0.45, t0 - fin.h * 0.7, fin.x0 + w * 0.2, t0 - fin.h);
      q.lineTo(fin.x0 - 1, t0 * 0.5);
    }
    q.closePath();
  }

  function finBottom(q, f, x0, x1, h) {
    const b0 = botY(f, x0);
    const b1 = botY(f, x1);
    const w = x1 - x0;
    q.beginPath();
    q.moveTo(x1 + 1, b1 * 0.5);
    q.lineTo(x0 + w * 0.65, b1 + h);
    q.quadraticCurveTo(x0 + w * 0.2, b0 + h * 0.9, x0 - 1, b0 + h * 0.15);
    q.lineTo(x0, b0 * 0.5);
    q.closePath();
  }

  /** Paints a fish facing right, length L px, into q at (0, 0) = tail tip on the mid line. */
  function paintFish(q, f, L, silhouette, ghost) {
    const s = L / 100;
    q.save();
    q.scale(s, s);
    q.lineJoin = 'round';
    q.lineCap = 'round';
    const finColor = silhouette ? ghost : f.fin;
    // Fins behind the body.
    q.fillStyle = silhouette ? ghost : f.tail;
    tailPath(q, f);
    q.fill();
    for (const fin of f.dorsal) {
      finTop(q, f, fin);
      q.fillStyle = silhouette ? ghost : fin.sail ? '#7a4b7c' : fin.spiny ? '#6d7454' : f.tail;
      q.fill();
      if (!silhouette && fin.sail) {
        // The grayling's sail: a red edge and rows of dark spots.
        q.save();
        finTop(q, f, fin);
        q.clip();
        q.fillStyle = '#d4495c';
        q.beginPath();
        q.moveTo(fin.x1 + 3, topY(f, fin.x1) - fin.h * 0.2);
        q.quadraticCurveTo(fin.x0 + (fin.x1 - fin.x0) * 0.55, topY(f, fin.x0) - fin.h * 1.05, fin.x0 + 2, topY(f, fin.x0) - fin.h * 0.62);
        q.lineTo(fin.x0, topY(f, fin.x0) - fin.h * 1.2);
        q.lineTo(fin.x1 + 4, topY(f, fin.x1) - fin.h * 1.3);
        q.closePath();
        q.fill();
        q.fillStyle = '#3e2a48';
        for (let i = 0; i < 9; i++) {
          const x = fin.x0 + 4 + i * ((fin.x1 - fin.x0 - 6) / 8);
          const top = topY(f, x);
          for (let j = 0; j < 2; j++) {
            q.beginPath();
            q.arc(x + j * 1.5, top - 3.5 - j * 5.5 - (i % 2) * 2, 0.9, 0, TAU);
            q.fill();
          }
        }
        q.restore();
      }
      if (!silhouette && fin.spiny) {
        q.strokeStyle = '#3e4428';
        q.lineWidth = 0.7;
        q.beginPath();
        for (let i = 0; i <= 6; i++) {
          const x = fin.x0 + 2 + i * ((fin.x1 - fin.x0 - 3) / 6);
          const t = topY(f, x);
          q.moveTo(x, t);
          q.lineTo(x + 0.8, t - fin.h * (i < 3 ? 0.95 : 0.75 - (i - 3) * 0.12));
        }
        q.stroke();
        q.fillStyle = '#2e3322';
        q.beginPath();
        q.arc(fin.x0 + 3.5, topY(f, fin.x0) - 4, 2.3, 0, TAU);
        q.fill();
      }
    }
    q.fillStyle = finColor;
    finBottom(q, f, f.anal.x0, f.anal.x1, f.anal.h);
    q.fill();
    finBottom(q, f, f.px + 2, f.px + 10, f.d * 0.55);
    q.fill();
    if (f.adipose) {
      const t = topY(f, 27);
      q.fillStyle = silhouette ? ghost : f.id === 'trout' ? '#d9783f' : f.tail;
      q.beginPath();
      q.moveTo(23, t * 0.5);
      q.quadraticCurveTo(24, t - 4.5, 29, t - 3);
      q.lineTo(31, t * 0.5);
      q.closePath();
      q.fill();
    }

    // The body in three flat tones: back, side and belly.
    bodyPath(q, f);
    q.fillStyle = silhouette ? ghost : f.base;
    q.fill();
    if (silhouette) {
      q.restore();
      return;
    }
    q.save();
    bodyPath(q, f);
    q.clip();
    q.fillStyle = f.back;
    q.beginPath();
    q.moveTo(0, -f.pd * 0.35);
    q.bezierCurveTo(30, -f.pd * 0.6, f.px - 10, -f.d * 0.42, 100, -f.d * 0.32);
    q.lineTo(100, -60);
    q.lineTo(0, -60);
    q.closePath();
    q.fill();
    q.fillStyle = f.belly2;
    q.beginPath();
    q.moveTo(0, f.pd * 0.55);
    q.bezierCurveTo(30, f.pd * 0.6, f.px - 10, f.d * 0.42, 100, f.d * 0.12);
    q.lineTo(100, 60);
    q.lineTo(0, 60);
    q.closePath();
    q.fill();
    paintPattern(q, f);
    q.restore();

    // Gill, pectoral fin, eye, mouth.
    const gx = f.id === 'pike' ? 76 : 79;
    q.strokeStyle = 'rgba(30, 24, 20, 0.35)';
    q.lineWidth = 1.1;
    q.beginPath();
    q.moveTo(gx + 1, topY(f, gx) * 0.75);
    q.quadraticCurveTo(gx - 5, 0, gx + 1, botY(f, gx) * 0.7);
    q.stroke();
    q.fillStyle = f.fin;
    q.beginPath();
    q.moveTo(gx - 1, f.d * 0.18);
    q.quadraticCurveTo(gx - 9, f.d * 0.3, gx - 13, f.d * 0.62);
    q.quadraticCurveTo(gx - 5, f.d * 0.55, gx + 1, f.d * 0.36);
    q.closePath();
    q.fill();
    const ex = f.id === 'pike' ? 87 : 89;
    const ey = -f.d * (f.id === 'pike' ? 0.42 : 0.28);
    const er = Math.max(2.6, f.d * 0.17);
    q.fillStyle = f.eye;
    q.beginPath();
    q.arc(ex, ey, er, 0, TAU);
    q.fill();
    q.fillStyle = '#16120f';
    q.beginPath();
    q.arc(ex + er * 0.12, ey, er * 0.58, 0, TAU);
    q.fill();
    q.fillStyle = '#ffffff';
    q.beginPath();
    q.arc(ex - er * 0.22, ey - er * 0.25, er * 0.2, 0, TAU);
    q.fill();
    q.strokeStyle = 'rgba(30, 24, 20, 0.55)';
    q.lineWidth = 1;
    q.beginPath();
    q.moveTo(98, f.d * 0.06);
    q.lineTo(f.bigMouth ? 85 : 94, f.d * 0.16);
    q.stroke();
    if (f.barbel) {
      q.strokeStyle = '#8a5a22';
      q.lineWidth = 0.9;
      q.beginPath();
      q.moveTo(96, f.d * 0.16);
      q.quadraticCurveTo(95, f.d * 0.5, 92, f.d * 0.58);
      q.stroke();
    }
    q.restore();
  }

  function paintPattern(q, f) {
    const rnd = seeded(f.id.length * 977 + f.id.charCodeAt(0));
    if (f.pattern === 'line' || f.pattern === 'specks') {
      q.strokeStyle = 'rgba(40, 50, 60, 0.28)';
      q.lineWidth = 0.8;
      q.beginPath();
      q.moveTo(18, -f.pd * 0.1);
      q.quadraticCurveTo(f.px, -f.d * 0.12, 80, -f.d * 0.2);
      q.stroke();
    }
    if (f.pattern === 'bars') {
      q.fillStyle = '#3f5321';
      for (let i = 0; i < 6; i++) {
        const x = 30 + i * 8.6;
        const t = topY(f, x);
        q.beginPath();
        q.moveTo(x - 2.6, t - 1);
        q.lineTo(x + 2.6, t - 1);
        q.lineTo(x + 1.2 + (i % 2), f.d * (i % 2 ? 0.28 : 0.4));
        q.lineTo(x - 0.6, f.d * (i % 2 ? 0.28 : 0.4));
        q.closePath();
        q.fill();
      }
    } else if (f.pattern === 'trout') {
      q.fillStyle = '#2f2620';
      for (let i = 0; i < 22; i++) {
        const x = 24 + rnd() * 62;
        const t = topY(f, x);
        const y = lerp(t * 0.8, f.d * 0.05, rnd());
        q.beginPath();
        q.arc(x, y, 0.9 + rnd() * 0.8, 0, TAU);
        q.fill();
      }
      for (let i = 0; i < 7; i++) {
        const x = 28 + i * 8 + rnd() * 3;
        const y = f.d * (0.05 + rnd() * 0.12);
        q.fillStyle = '#f6ead0';
        q.beginPath();
        q.arc(x, y, 2.3, 0, TAU);
        q.fill();
        q.fillStyle = '#d4402f';
        q.beginPath();
        q.arc(x, y, 1.35, 0, TAU);
        q.fill();
      }
    } else if (f.pattern === 'specks') {
      q.fillStyle = '#33394a';
      for (let i = 0; i < 9; i++) {
        const x = 62 + rnd() * 16;
        const y = -f.d * 0.35 + rnd() * f.d * 0.55;
        q.beginPath();
        q.arc(x, y, 0.9, 0, TAU);
        q.fill();
      }
    } else if (f.pattern === 'scales') {
      q.strokeStyle = 'rgba(120, 78, 20, 0.5)';
      q.lineWidth = 0.75;
      q.beginPath();
      for (let row = -3; row <= 3; row++) {
        const y = row * 5;
        for (let x = 24 + (row & 1) * 3; x < 84; x += 6) {
          q.moveTo(x + 3 * Math.cos(-1.1), y + 3 * Math.sin(-1.1));
          q.arc(x, y, 3, -1.1, 1.1);
        }
      }
      q.stroke();
    } else if (f.pattern === 'pike') {
      q.fillStyle = '#d5db92';
      for (let row = 0; row < 4; row++) {
        const y = -f.d * 0.55 + row * f.d * 0.4;
        for (let i = 0; i < 9; i++) {
          const x = 22 + i * 6.8 + (row % 2) * 3.4 + rnd() * 1.5;
          if (x > 78) continue;
          q.beginPath();
          q.ellipse(x, y, 2.3, 1.05, 0, 0, TAU);
          q.fill();
        }
      }
    } else if (f.pattern === 'xspots') {
      q.strokeStyle = '#2e2226';
      q.lineWidth = 0.8;
      q.beginPath();
      for (let i = 0; i < 26; i++) {
        const x = 22 + rnd() * 64;
        const t = topY(f, x);
        const y = lerp(t * 0.85, f.d * 0.2, rnd());
        q.moveTo(x - 0.9, y - 0.9);
        q.lineTo(x + 0.9, y + 0.9);
        q.moveTo(x + 0.9, y - 0.9);
        q.lineTo(x - 0.9, y + 0.9);
      }
      q.stroke();
    }
  }

  /** How far a fish's art reaches above and below its mid line, in units. */
  function fishExtent(f) {
    let up = f.d + 2;
    for (const fin of f.dorsal) up = Math.max(up, -topY(f, fin.x0) + fin.h * (fin.sail ? 1.2 : 1) + 1);
    up = Math.max(up, f.tailH + 1);
    const down = Math.max(f.d * f.belly + f.anal.h * 0.6 + 2, f.tailH + 1, f.d * f.belly + f.d * 0.55 * 0.9);
    return { up, down };
  }

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'fishing',
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const P = ctx.palette;
      const INK = '#1d1b3a';
      const INK_DIM = '#6d6479';
      const PAPER = '#fff7e8';
      const PAPER_2 = '#f3e6cc';
      const PILL = 'rgba(29, 22, 52, 0.86)';

      const book = (() => {
        const b = store.get('book', {});
        return b && typeof b === 'object' && !Array.isArray(b) ? b : {};
      })();
      let caughtTotal = Math.max(0, Math.floor(Number(store.get('total', 0)) || 0));
      const foundCount = () => FISH.filter((f) => book[f.id] && book[f.id].n > 0).length;

      // ------------------------------------------------------ state --

      let W = 0;
      let H = 0;
      let dpr = 1;
      let g = null;
      let back = null;
      let front = null;
      let frontBox = { x: 0, y: 0, w: 0, h: 0 };
      let bobberImg = null;
      let HY = 0; // the horizon
      let sunX = 0;
      let rodBase = { x: 0, y: 0 };
      let rodLen = 0;
      let rodAngle0 = 0;
      let landAt = { x: 0, y: 0 }; // where a hooked fish is brought in
      let glints = [];
      let reeds = [];
      const sprites = new Map();

      let state = 'idle'; // idle charging casting waiting bite reeling retrieving caught releasing
      let stateAt = 0;
      let bookOpen = false;
      let bookAt = 0;
      let sceneT = 0;
      let power = 0;
      let pressX = 0;
      let castFrom = { x: 0, y: 0 };
      let target = { x: 0, y: 0 };
      let castDur = 0.8;
      let bob = { x: 0, y: 0 }; // where the bobber sits on the water
      let biteAt = 0;
      let biteEnd = 0;
      let nibbles = [];
      let hint = '';
      let hintUntil = 0;
      let rodKick = 0; // extra rod angle, springing back
      let rodKickV = 0;
      let reelSpin = 0;

      // The fight.
      let fish = null; // { f, size }
      let fishFrom = { x: 0, y: 0 };
      let needle = 0.2;
      let needleV = 0;
      let progress = 0;
      let holding = 0;
      let zoneC = 0.55;
      let surgeIn = 0;
      let surgeV = 0;
      let lastClick = 0;
      let reachedQuarter = 0;
      let fishPos = { x: 0, y: 0 };
      let caught = null; // { f, size, isNew, record }
      let releaseFrom = { x: 0, y: 0 };
      let releaseTo = { x: 0, y: 0 };

      let buttons = [];
      let pressed = null;
      const pointers = new Map();
      let raf = 0;
      let lastFrame = 0;
      let lastDraw = 0;
      let lastLabel = '';
      const timers = new Set();

      // Ripples and droplets, in flat arrays.
      const MAXR = 12;
      const rpx = new Float32Array(MAXR);
      const rpy = new Float32Array(MAXR);
      const rps = new Float32Array(MAXR);
      const rpage = new Float32Array(MAXR);
      const rplife = new Float32Array(MAXR);
      let rn = 0;
      const MAXD = 90;
      const dx = new Float32Array(MAXD);
      const dy = new Float32Array(MAXD);
      const dvx = new Float32Array(MAXD);
      const dvy = new Float32Array(MAXD);
      const dage = new Float32Array(MAXD);
      const dlife = new Float32Array(MAXD);
      const dr = new Float32Array(MAXD);
      const dfloor = new Float32Array(MAXD);
      let dn = 0;

      // ---------------------------------------------------- helpers --

      function makeCanvas(wc, hc) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(wc * dpr));
        c.height = Math.max(1, Math.ceil(hc * dpr));
        const q = c.getContext('2d');
        q.scale(dpr, dpr);
        return { c, q };
      }

      function later(fn, ms) {
        const id = setTimeout(() => {
          timers.delete(id);
          fn();
        }, ms);
        timers.add(id);
        return id;
      }

      /** How big things look at a height on the water (perspective). */
      const depthScale = (y) => lerp(0.5, 1.1, clamp01((y - HY) / (H - HY)));

      function setState(s) {
        state = s;
        stateAt = performance.now();
        const busy = s === 'charging' || s === 'casting' || s === 'waiting' || s === 'bite' || s === 'reeling';
        ctx.setBusy(busy && !bookOpen);
        rebuildButtons();
        updateLabel();
        invalidate();
      }

      function say(text, ms = 2600) {
        hint = text;
        hintUntil = performance.now() + ms;
      }

      // ------------------------------------------------- the sprites --

      function fishSprite(f, L, silhouette = false) {
        const key = `${f.id}|${Math.round(L)}|${silhouette ? 1 : 0}`;
        let s = sprites.get(key);
        if (s) return s;
        const ext = fishExtent(f);
        const u = L / 100;
        const w = L + 6;
        const h = (ext.up + ext.down) * u + 6;
        const { c, q } = makeCanvas(w, h);
        q.translate(3, ext.up * u + 3);
        paintFish(q, f, L, silhouette, '#d9cbb0');
        s = { c, w, h, cy: ext.up * u + 3 };
        if (sprites.size > 60) sprites.clear();
        sprites.set(key, s);
        return s;
      }

      /** The length a fish is drawn at to fit a box. */
      function fitLength(f, maxW, maxH) {
        const ext = fishExtent(f);
        return Math.floor(Math.min(maxW - 6, ((maxH - 6) * 100) / (ext.up + ext.down)));
      }

      /** Draws a fish sprite fitted into a box, centred. */
      function drawFishIn(f, x, y, maxW, maxH, silhouette) {
        const s = fishSprite(f, fitLength(f, maxW, maxH), silhouette);
        g.drawImage(s.c, Math.round(x - s.w / 2), Math.round(y - s.h / 2), s.w, s.h);
      }

      function paintBobber() {
        const r = 12;
        const { c, q } = makeCanvas(r * 2 + 4, r * 4 + 4);
        const cx = r + 2;
        const cy = r * 2.6;
        q.fillStyle = '#f8fafc';
        q.beginPath();
        q.arc(cx, cy, r, 0, Math.PI);
        q.fill();
        q.fillStyle = '#ef4444';
        q.beginPath();
        q.arc(cx, cy, r, Math.PI, TAU);
        q.fill();
        q.fillStyle = '#1e1b2e';
        q.fillRect(cx - r, cy - 1.2, r * 2, 2.4);
        q.fillRect(cx - 1.2, cy - r * 2.4, 2.4, r * 1.5);
        q.fillStyle = '#fbbf24';
        q.beginPath();
        q.arc(cx, cy - r * 2.3, 3, 0, TAU);
        q.fill();
        return { c, cx, cy, r, w: r * 2 + 4, h: r * 4 + 4 };
      }

      // ------------------------------------------------- the scene --

      function pine(q, x, base, h, color) {
        const w = h * 0.36;
        q.fillStyle = color;
        q.fillRect(x - h * 0.03, base - h * 0.15, h * 0.06, h * 0.16);
        for (let i = 0; i < 3; i++) {
          const tierBase = base - h * (0.12 + i * 0.27);
          const tierW = w * (1 - i * 0.26);
          q.beginPath();
          q.moveTo(x - tierW, tierBase);
          q.lineTo(x, tierBase - h * (i === 2 ? 0.5 : 0.42));
          q.lineTo(x + tierW, tierBase);
          q.closePath();
          q.fill();
        }
      }

      function ridgeShape(q, fn, x0, x1, bottom) {
        q.beginPath();
        q.moveTo(x0, bottom);
        for (let x = x0; x <= x1; x += 6) q.lineTo(x, fn(x));
        q.lineTo(x1, fn(x1));
        q.lineTo(x1, bottom);
        q.closePath();
      }

      function buildBack() {
        const { c, q } = makeCanvas(W, H);
        // The sky in flat bands, deep violet down to amber at the horizon.
        const sky = [
          [0, '#3a3874'],
          [0.3, '#56428a'],
          [0.5, '#82508c'],
          [0.65, '#b45e82'],
          [0.77, '#de7a6c'],
          [0.87, '#f19c62'],
          [0.94, '#f7bb66'],
        ];
        for (let i = 0; i < sky.length; i++) {
          const y0 = Math.round(sky[i][0] * HY);
          const y1 = i + 1 < sky.length ? Math.round(sky[i + 1][0] * HY) : HY;
          q.fillStyle = sky[i][1];
          q.fillRect(0, y0, W, y1 - y0 + 1);
        }
        // Long flat clouds, lit pink from below.
        const clouds = [
          [0.15, 0.36, 210, 13, '#cf6b84'],
          [0.25, 0.44, 120, 9, '#e07f78'],
          [0.79, 0.27, 250, 15, '#9e5487'],
          [0.88, 0.35, 150, 10, '#c4677f'],
          [0.47, 0.18, 170, 10, '#6b4a8c'],
        ];
        for (const [fx, fy, w, h, col] of clouds) {
          q.fillStyle = col;
          q.beginPath();
          q.roundRect(fx * W - w / 2, fy * HY, w, h, h / 2);
          q.fill();
          q.beginPath();
          q.roundRect(fx * W - w * 0.28, fy * HY - h * 0.7, w * 0.42, h, h / 2);
          q.fill();
        }
        // The sun, half behind the far hills.
        sunX = Math.round(W * 0.59);
        const sunR = Math.round(H * 0.052);
        q.fillStyle = '#ffe3a1';
        q.beginPath();
        q.arc(sunX, HY - sunR * 0.75, sunR, 0, TAU);
        q.fill();

        const farRidge = (x) => HY - 30 - 12 * Math.sin(x * 0.006 + 1.2) - 7 * Math.sin(x * 0.019 + 2.1);
        const leftHill = (x) => HY - Math.max(0, 96 * (1 - x / (W * 0.5)) ** 0.75 * (0.9 + 0.1 * Math.sin(x * 0.03)));
        const rightHill = (x) => HY - Math.max(0, 84 * ((x - W * 0.66) / (W * 0.34)) ** 0.6 * (0.92 + 0.08 * Math.sin(x * 0.04)));
        const nearRight = (x) => HY - Math.max(0, 26 * ((x - W * 0.76) / (W * 0.24)) ** 0.5);
        const FAR = '#a65a7c';
        const MID = '#6a4275';
        const NEAR = '#3b2c57';
        q.fillStyle = FAR;
        ridgeShape(q, farRidge, 0, W, HY + 1);
        q.fill();
        const rnd = seeded(42);
        q.fillStyle = MID;
        ridgeShape(q, leftHill, 0, W * 0.5, HY + 1);
        q.fill();
        for (let x = 6; x < W * 0.46; x += 11 + rnd() * 9) pine(q, x, leftHill(x) + 4, 22 + rnd() * 16, MID);
        ridgeShape(q, rightHill, W * 0.66, W, HY + 1);
        q.fill();
        for (let x = W * 0.7; x < W; x += 10 + rnd() * 9) pine(q, x, rightHill(x) + 4, 20 + rnd() * 18, MID);
        q.fillStyle = NEAR;
        ridgeShape(q, nearRight, W * 0.76, W, HY + 1);
        q.fill();
        for (let x = W * 0.79; x < W + 10; x += 13 + rnd() * 10) pine(q, x, nearRight(x) + 3, 46 + rnd() * 40, NEAR);
        for (let x = -4; x < W * 0.2; x += 14 + rnd() * 10) pine(q, x, HY + 2, 40 + rnd() * 36 * (1 - x / (W * 0.22)), NEAR);
        q.fillRect(0, HY - 6, W * 0.2, 7);

        // The water: the sky's bands again, reversed and darker towards us.
        const water = [
          [0, '#f4b766'],
          [0.045, '#e8966a'],
          [0.12, '#c66f78'],
          [0.24, '#975b85'],
          [0.4, '#6c4d83'],
          [0.6, '#4d4179'],
          [0.8, '#3a3569'],
        ];
        const WH = H - HY;
        for (let i = 0; i < water.length; i++) {
          const y0 = HY + Math.round(water[i][0] * WH);
          const y1 = i + 1 < water.length ? HY + Math.round(water[i + 1][0] * WH) : H;
          q.fillStyle = water[i][1];
          q.fillRect(0, y0, W, y1 - y0 + 1);
        }
        // Reflections of the hills, squashed, then cut by thin lines of water.
        const mirror = (fn) => (x) => HY + (HY - fn(x)) * 0.62;
        q.fillStyle = '#87527a';
        ridgeShape(q, mirror(leftHill), 0, W * 0.5, HY);
        q.fill();
        ridgeShape(q, mirror(rightHill), W * 0.66, W, HY);
        q.fill();
        q.fillStyle = '#56406f';
        ridgeShape(q, mirror(nearRight), W * 0.76, W, HY);
        q.fill();
        for (let x = W * 0.79; x < W + 10; x += 16) {
          const h = 30 + ((x * 7) % 24);
          q.beginPath();
          q.moveTo(x - h * 0.3, HY + 14);
          q.lineTo(x, HY + 14 + h * 0.75);
          q.lineTo(x + h * 0.3, HY + 14);
          q.closePath();
          q.fill();
        }
        for (let x = -4; x < W * 0.2; x += 18) {
          const h = 34 + ((x * 5) % 22);
          q.beginPath();
          q.moveTo(x - h * 0.3, HY);
          q.lineTo(x, HY + h * 0.75);
          q.lineTo(x + h * 0.3, HY);
          q.closePath();
          q.fill();
        }
        q.fillStyle = '#e8966a';
        for (let y = HY + 9; y < HY + 64; y += 8 + (y - HY) * 0.3) {
          q.fillRect(0, Math.round(y), W, 1.5);
        }
        // A quiet column of sunlight on the water.
        q.fillStyle = '#f7c37a';
        for (let i = 0; i < 9; i++) {
          const y = HY + 3 + 70 * (i / 9) ** 1.25;
          const w = 22 + i * 6;
          q.fillRect(sunX - w / 2 + (i % 2 ? 4 : -4), Math.round(y), w, 2);
        }
        return c;
      }

      /** The jetty, the bank and the reeds' roots: drawn over the water. */
      function buildFront() {
        const k = H / 600;
        const x1 = Math.round(W * 0.33);
        const top = Math.round(H * 0.755);
        const bottom = Math.round(H * 0.82);
        frontBox = { x: 0, y: top - Math.round(62 * k), w: x1 + 60, h: H - (top - Math.round(62 * k)) };
        const { c, q } = makeCanvas(frontBox.w, frontBox.h);
        q.translate(-frontBox.x, -frontBox.y);
        const slant = Math.round(36 * k);
        // The bank in the corner.
        q.fillStyle = '#2f2742';
        q.beginPath();
        q.moveTo(0, top - 18 * k);
        q.quadraticCurveTo(110 * k, top - 6 * k, 150 * k, bottom + 30 * k);
        q.quadraticCurveTo(170 * k, H - 10, 200 * k, H);
        q.lineTo(0, H);
        q.closePath();
        q.fill();
        // Posts, with their reflections.
        const posts = [Math.round(x1 * 0.22), Math.round(x1 * 0.6), x1 + slant - 16];
        const water = bottom + Math.round(46 * k);
        for (const px of posts) {
          q.fillStyle = '#3b2a3c';
          q.fillRect(px, water, 12, Math.round(26 * k));
          q.fillStyle = '#5a3824';
          q.fillRect(px, bottom, 12, water - bottom);
          q.fillStyle = '#f2b979';
          q.fillRect(px - 5, water - 1, 22, 2);
        }
        // Deck, front face and planks.
        q.fillStyle = '#c98a52';
        q.beginPath();
        q.moveTo(-10, top);
        q.lineTo(x1, top);
        q.lineTo(x1 + slant, bottom);
        q.lineTo(-10, bottom);
        q.closePath();
        q.fill();
        q.strokeStyle = '#a7693b';
        q.lineWidth = 1.6;
        q.beginPath();
        for (let x = 22; x < x1; x += 27) {
          q.moveTo(x, top);
          q.lineTo(x + slant * (0.4 + (0.6 * x) / x1), bottom);
        }
        q.stroke();
        q.fillStyle = '#e1a568';
        q.fillRect(-10, top, x1 + 1, 3);
        q.fillStyle = '#7a4a2c';
        q.fillRect(-10, bottom, x1 + slant + 10, Math.round(12 * k));
        // Mooring posts at the end.
        for (const [mx, mh] of [[x1 - 12, 30], [x1 + slant - 14, 34]]) {
          const yTop = (mx > x1 ? bottom : top) - mh * k;
          q.fillStyle = '#6b4229';
          q.fillRect(mx, yTop, 12, (mx > x1 ? bottom : top) - yTop + 4);
          q.fillStyle = '#8a5835';
          q.fillRect(mx - 1, yTop - 3, 14, 5);
        }
        // A blue bucket and a green tackle box.
        const bx = Math.round(x1 * 0.62);
        const by = top + 10 * k;
        q.fillStyle = '#4f86ad';
        q.beginPath();
        q.moveTo(bx - 17, by - 30);
        q.lineTo(bx + 17, by - 30);
        q.lineTo(bx + 13, by);
        q.lineTo(bx - 13, by);
        q.closePath();
        q.fill();
        q.fillStyle = '#76a9cc';
        q.fillRect(bx - 18, by - 32, 36, 5);
        q.strokeStyle = '#2f4f6a';
        q.lineWidth = 2;
        q.beginPath();
        q.arc(bx, by - 30, 14, Math.PI * 1.1, Math.PI * 1.9);
        q.stroke();
        const tx = Math.round(x1 * 0.3);
        q.fillStyle = '#2f8f6f';
        q.fillRect(tx - 22, by - 18, 44, 20);
        q.fillStyle = '#3db084';
        q.fillRect(tx - 24, by - 23, 48, 7);
        q.fillStyle = '#e2b54a';
        q.fillRect(tx - 4, by - 13, 8, 5);
        // The rod holder.
        q.fillStyle = '#3a2a2a';
        q.fillRect(rodBase.x - 4, rodBase.y - 2, 8, top - rodBase.y + 8);
        return c;
      }

      function buildScene() {
        HY = Math.round(H * 0.45);
        const k = H / 600;
        rodBase = { x: Math.round(W * 0.3), y: Math.round(H * 0.73) };
        rodLen = Math.round(240 * k);
        rodAngle0 = -0.95;
        landAt = { x: Math.round(W * 0.42), y: Math.round(H * 0.86) };
        back = buildBack();
        front = buildFront();
        bobberImg = paintBobber();
        // Glints drift on the water, more of them far away.
        const rnd = seeded(7);
        glints = [];
        for (let i = 0; i < 34; i++) {
          const f = rnd() ** 1.5;
          const y = HY + 8 + (H - HY - 14) * f;
          glints.push({ x: rnd() * W, y, f, len: 8 + 46 * f, spd: (3 + rnd() * 6) * (0.4 + f), ph: rnd() * TAU, w: 0.8 + rnd() * 1.4 });
        }
        // Reeds, bottom right, and a few on the bank.
        reeds = [];
        const add = (x0, x1, n, base, hMin, hMax) => {
          for (let i = 0; i < n; i++) {
            const x = lerp(x0, x1, rnd());
            reeds.push({ x, y: base + rnd() * 16 * k, h: (hMin + rnd() * (hMax - hMin)) * k, lean: (rnd() - 0.6) * 26 * k, ph: rnd() * TAU, cat: rnd() < 0.28, dark: rnd() < 0.5 });
          }
        };
        add(W * 0.86, W + 10, 26, H - 4, 60, 160);
        reeds.sort((a, b) => a.y - b.y);
      }

      // ---------------------------------------------------- layout --

      function layout(w, h) {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        sprites.clear();
        buildScene();
        if (state === 'idle' || state === 'retrieving') bob = hangPoint(0);
        rebuildButtons();
        updateLabel();
        invalidate();
      }

      function rebuildButtons() {
        buttons = [];
        if (!W) return;
        if (bookOpen) {
          const bw = 290;
          buttons.push({ id: 'closeBook', x: W - 56 - bw, y: H - 92, w: bw, h: 66, text: 'Nazad na jezero', dark: true });
          return;
        }
        if (state === 'idle') {
          const bw = 220;
          buttons.push({ id: 'book', x: W - bw - 24, y: H - 90, w: bw, h: 66, text: `Moje ribe  ${foundCount()}/${FISH.length}`, icon: true });
        } else if (state === 'waiting' || state === 'bite') {
          const bw = 180;
          buttons.push({ id: 'reelIn', x: W - bw - 24, y: H - 90, w: bw, h: 66, text: 'Namotaj' });
        } else if (state === 'caught') {
          const c = cardBox();
          const bw = 280;
          buttons.push({ id: 'release', x: c.x + c.w / 2 - bw / 2, y: c.y + c.h - 96, w: bw, h: 72, text: 'Pusti je u vodu', primary: true });
        }
      }

      // ------------------------------------------------- the rod --

      /** The rod's tip, bent by `bend` towards a point. */
      function rodTip(angleExtra = 0) {
        const a = rodAngle0 + angleExtra + rodKick;
        return { x: rodBase.x + Math.cos(a) * rodLen, y: rodBase.y + Math.sin(a) * rodLen };
      }

      function hangPoint(t) {
        const tip = rodTip(rodWindup());
        const sway = Math.sin(t * 1.3) * 5;
        return { x: tip.x + sway, y: tip.y + 54 };
      }

      function currentBend() {
        if (state === 'reeling') return 0.25 + needle * 0.55;
        if (state === 'bite') return 0.25;
        if (state === 'waiting') return 0.06;
        return 0;
      }

      function rodWindup() {
        if (state === 'charging') return -0.38 * easeOut(power);
        return 0;
      }

      // ------------------------------------------------------ sound --

      let amb = null;

      function startAmbience() {
        if (amb) return;
        const ac = sound.context();
        if (!ac) return;
        const out = sound.output();
        const len = Math.floor(ac.sampleRate * 4);
        const buf = ac.createBuffer(1, len, ac.sampleRate);
        const data = buf.getChannelData(0);
        // Brown noise: soft, like water under a jetty.
        let last = 0;
        let peak = 0;
        for (let i = 0; i < len; i++) {
          last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
          data[i] = last;
          peak = Math.max(peak, Math.abs(last));
        }
        const fade = Math.floor(ac.sampleRate * 0.25);
        for (let i = 0; i < len; i++) {
          let v = data[i] / (peak || 1);
          if (i < fade) v = v * (i / fade) + (data[len - fade + i] / (peak || 1)) * (1 - i / fade);
          data[i] = v * 0.9;
        }
        const src = ac.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.loopStart = 0.25;
        src.loopEnd = 4;
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 560;
        lp.Q.value = 0.5;
        const gain = ac.createGain();
        const t = ac.currentTime;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.05, t + 2.5);
        // Two slow wobbles make the lapping uneven.
        const lfo1 = ac.createOscillator();
        lfo1.frequency.value = 0.17;
        const lfoGain1 = ac.createGain();
        lfoGain1.gain.value = 0.022;
        const lfo2 = ac.createOscillator();
        lfo2.frequency.value = 0.43;
        const lfoGain2 = ac.createGain();
        lfoGain2.gain.value = 0.013;
        lfo1.connect(lfoGain1);
        lfoGain1.connect(gain.gain);
        lfo2.connect(lfoGain2);
        lfoGain2.connect(gain.gain);
        src.connect(lp);
        lp.connect(gain);
        gain.connect(out);
        src.start(t);
        lfo1.start(t);
        lfo2.start(t);
        amb = { ac, src, lp, gain, lfo1, lfo2, lfoGain1, lfoGain2 };
      }

      function stopAmbience() {
        if (!amb) return;
        const { ac, src, lp, gain, lfo1, lfo2, lfoGain1, lfoGain2 } = amb;
        amb = null;
        const t = ac.currentTime;
        try {
          gain.gain.cancelScheduledValues(t);
          gain.gain.setValueAtTime(gain.gain.value, t);
          gain.gain.linearRampToValueAtTime(0, t + 0.12);
          src.stop(t + 0.15);
          lfo1.stop(t + 0.15);
          lfo2.stop(t + 0.15);
        } catch {
          /* already stopped */
        }
        src.onended = () => {
          for (const n of [src, lp, gain, lfo1, lfo2, lfoGain1, lfoGain2]) n.disconnect();
        };
      }

      function duckAmbience(down) {
        if (!amb) return;
        const t = amb.ac.currentTime;
        amb.gain.gain.cancelScheduledValues(t);
        amb.gain.gain.setTargetAtTime(down ? 0 : 0.05, t, 0.3);
      }

      /** A lap against the posts now and then. */
      function scheduleLap() {
        later(() => {
          if (!document.hidden) sound.noise({ type: 'lowpass', freq: 650, sweep: 260, q: 0.7, dur: 0.6, vol: 0.03, attack: 0.18, pan: -0.4 });
          scheduleLap();
        }, 2200 + Math.random() * 4200);
      }

      /** Birds across the lake: short soft phrases, some time apart. */
      function scheduleBirds() {
        later(() => {
          if (!document.hidden) birdPhrase();
          scheduleBirds();
        }, 7000 + Math.random() * 10000);
      }

      function birdPhrase() {
        const pan = Math.random() * 1.4 - 0.7;
        const kind = Math.floor(Math.random() * 3);
        if (kind === 0) {
          const n = 2 + Math.floor(Math.random() * 3);
          const f = 2700 + Math.random() * 900;
          for (let i = 0; i < n; i++) {
            later(() => sound.tone({ freq: f * (1 + i * 0.04), glide: f * 1.22, dur: 0.07, vol: 0.03, attack: 0.008, echo: 0.2, pan }), i * 115);
          }
        } else if (kind === 1) {
          sound.tone({ freq: 2500, glide: 1850, dur: 0.24, vol: 0.028, attack: 0.02, echo: 0.25, pan });
          later(() => sound.tone({ freq: 2650, glide: 2000, dur: 0.28, vol: 0.026, attack: 0.02, echo: 0.25, pan }), 330);
        } else {
          const f = 3100 + Math.random() * 500;
          for (let i = 0; i < 5; i++) later(() => sound.tone({ freq: f, glide: f * 0.88, dur: 0.045, vol: 0.022, attack: 0.005, echo: 0.15, pan }), i * 70);
        }
      }

      const sfx = {
        whoosh: () => sound.noise({ type: 'bandpass', freq: 700, sweep: 2600, q: 0.9, dur: 0.38, vol: 0.12, attack: 0.05 }),
        plop: (pan = 0) => {
          sound.tone({ freq: 520, glide: 170, dur: 0.12, vol: 0.13, echo: 0.15, pan });
          sound.noise({ type: 'lowpass', freq: 1400, sweep: 400, dur: 0.22, vol: 0.07, pan });
        },
        nibble: () => sound.tone({ freq: 700, glide: 480, dur: 0.07, vol: 0.05, echo: 0.1 }),
        splash: (vol = 0.18) => {
          sound.noise({ type: 'bandpass', freq: 1100, sweep: 320, q: 0.7, dur: 0.42, vol });
          sound.tone({ freq: 300, glide: 110, dur: 0.16, vol: vol * 0.6, echo: 0.1 });
        },
        // Fish on: the line zings tight and the reel clicks out.
        hook: () => {
          sound.tone({ freq: 480, glide: 960, type: 'triangle', dur: 0.1, vol: 0.16, echo: 0.05 });
          sound.fx.ratchet({ n: 4, vol: 0.14, gap: 0.03, when: 0.06 });
        },
        click: () => sound.noise({ type: 'highpass', freq: 3200, q: 0.7, dur: 0.02, vol: 0.05, attack: 0.001 }),
        // Gone: a splash, and the fish dives with a sinking bloop.
        away: () => {
          sfx.splash(0.1);
          sound.tone({ freq: 380, glide: 200, dur: 0.25, vol: 0.06, echo: 0.1, when: 0.1 });
        },
        // Landed: it flops twice in the net, water dripping off it.
        caught: () => {
          sound.fx.pat({ freq: 500, vol: 0.14, when: 0.18 });
          sound.fx.pat({ freq: 420, vol: 0.11, when: 0.36 });
          sound.fx.drop(1050, { vol: 0.18, when: 0.5 });
          sound.fx.drop(900, { vol: 0.15, when: 0.66 });
        },
        release: () => {
          sfx.splash(0.2);
          sound.fx.drop(1200, { vol: 0.18, when: 0.15 });
          for (let i = 0; i < 4; i++) later(() => sound.tone({ freq: 620 + i * 90, glide: 900 + i * 120, dur: 0.06, vol: 0.04, echo: 0.1 }), 380 + i * 90);
        },
      };

      // ------------------------------------------------------ flow --

      function startCharge(x) {
        pressX = x;
        power = 0;
        setState('charging');
        sound.tone({ freq: 330, glide: 392, dur: 0.18, vol: 0.05, echo: 0 });
      }

      function release() {
        if (state !== 'charging') return;
        const p = clamp01(power);
        castFrom = { x: bob.x, y: bob.y };
        const tx = clamp(pressX, W * 0.46, W * 0.94);
        target = { x: tx, y: lerp(H * 0.9, HY + 26, p) };
        // Keep clear of the reeds in the corner.
        if (target.x > W * 0.84 && target.y > H * 0.8) target.x = W * 0.82;
        castDur = 0.55 + 0.45 * p;
        power = p;
        rodKick = -0.38 * easeOut(p);
        rodKickV = 7;
        sfx.whoosh();
        setState('casting');
      }

      function land() {
        bob = { x: target.x, y: target.y };
        const s = depthScale(bob.y);
        ripple(bob.x, bob.y, s * 1.2, 1.3);
        ripple(bob.x, bob.y, s * 0.7, 0.9);
        droplets(bob.x, bob.y, 8, s * 0.8);
        sfx.plop((bob.x / W) * 1.4 - 0.7);
        planBite();
        setState('waiting');
      }

      function planBite() {
        const now = performance.now();
        const wait = 2200 + Math.random() * 5200;
        biteAt = now + wait;
        nibbles = [];
        const n = Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) nibbles.push({ at: now + 700 + Math.random() * (wait - 900), done: false });
      }

      function startBite() {
        biteEnd = performance.now() + 1450;
        const s = depthScale(bob.y);
        ripple(bob.x, bob.y, s * 1.4, 1.1);
        droplets(bob.x, bob.y, 10, s);
        sfx.splash(0.16);
        setState('bite');
      }

      function missBite() {
        say('Prekasno. Čekaj, opet će zagristi');
        ripple(bob.x, bob.y, depthScale(bob.y), 1);
        planBite();
        setState('waiting');
      }

      function pickFish() {
        // A longer cast reaches the quieter, deeper water where the rare ones are.
        const boost = 1 + power * 0.7;
        const weights = FISH.map((f) => f.weight * (f.rarity > 0 ? boost : 1));
        let r = Math.random() * weights.reduce((a, b) => a + b, 0);
        let f = FISH[0];
        for (let i = 0; i < FISH.length; i++) {
          r -= weights[i];
          if (r <= 0) {
            f = FISH[i];
            break;
          }
        }
        const size = Math.round(f.min + (f.max - f.min) * Math.random() ** 1.6);
        return { f, size };
      }

      function hook() {
        fish = pickFish();
        const R = RARITY[fish.f.rarity];
        fishFrom = { x: bob.x, y: bob.y };
        fishPos = { x: bob.x, y: bob.y };
        needle = 0.35;
        needleV = 0;
        progress = 0.3;
        zoneC = 0.55;
        surgeIn = 0.8;
        surgeV = 0;
        reachedQuarter = 1;
        sfx.hook();
        droplets(bob.x, bob.y, 14, depthScale(bob.y) * 1.2);
        ripple(bob.x, bob.y, depthScale(bob.y) * 1.6, 1);
        say(R === RARITY[0] ? 'Drži da namotavaš, pusti da popustiš' : 'Jaka riba! Drži da namotavaš, pusti da popustiš', 3800);
        setState('reeling');
      }

      function escape() {
        sfx.away();
        say('Pobjegla je. Zabaci opet!', 3000);
        droplets(fishPos.x, fishPos.y, 10, depthScale(fishPos.y));
        ripple(fishPos.x, fishPos.y, depthScale(fishPos.y) * 1.3, 1.1);
        fish = null;
        retrieve();
      }

      function retrieve() {
        castFrom = { x: bob.x, y: bob.y };
        setState('retrieving');
      }

      function landFish() {
        const { f, size } = fish;
        const prev = book[f.id];
        const isNew = !prev || !(prev.n > 0);
        const record = !isNew && size > (prev.best || 0);
        book[f.id] = { n: (prev && prev.n ? prev.n : 0) + 1, best: Math.max(size, (prev && prev.best) || 0) };
        store.set('book', book);
        caughtTotal++;
        store.set('total', caughtTotal);
        caught = { f, size, isNew, record };
        droplets(landAt.x, landAt.y, 22, 1.4);
        ripple(landAt.x, landAt.y, 1.6, 1.2);
        sfx.splash(0.2);
        sfx.caught();
        // A new kind of fish: its page in the fish book.
        if (isNew) later(() => sound.ui.open(), 650);
        fish = null;
        bob = hangPoint(sceneT);
        holding = 0;
        setState('caught');
      }

      function letItSwim() {
        if (state !== 'caught' || !caught) return;
        const c = cardBox();
        releaseFrom = { x: c.x + c.w / 2, y: c.y + c.h * 0.36 };
        releaseTo = { x: W * (0.55 + Math.random() * 0.25), y: HY + (H - HY) * (0.35 + Math.random() * 0.2) };
        sound.ui.tap();
        setState('releasing');
      }

      function finishRelease() {
        const s = depthScale(releaseTo.y);
        droplets(releaseTo.x, releaseTo.y, 26, s * 1.6);
        ripple(releaseTo.x, releaseTo.y, s * 2.2, 1.5);
        ripple(releaseTo.x, releaseTo.y, s * 1.3, 1.1);
        sfx.release();
        say(`${caught.f.name} pliva kući!`, 2200);
        caught = null;
        bob = hangPoint(sceneT);
        setState('idle');
      }

      function openBook() {
        bookOpen = true;
        bookAt = performance.now();
        sound.ui.open();
        ctx.setBusy(false);
        rebuildButtons();
        updateLabel();
        invalidate();
      }

      function closeBook() {
        bookOpen = false;
        sound.ui.close();
        setState(state);
      }

      // ------------------------------------------------- particles --

      function ripple(x, y, s, life) {
        let i = rn;
        if (rn < MAXR) rn++;
        else {
          i = 0;
          for (let k = 1; k < MAXR; k++) if (rpage[k] / rplife[k] > rpage[i] / rplife[i]) i = k;
        }
        rpx[i] = x;
        rpy[i] = y;
        rps[i] = s;
        rpage[i] = 0;
        rplife[i] = life;
      }

      function droplets(x, y, n, s) {
        for (let k = 0; k < n && dn < MAXD; k++) {
          const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
          const sp = (90 + Math.random() * 170) * s;
          dx[dn] = x + (Math.random() - 0.5) * 10 * s;
          dy[dn] = y;
          dvx[dn] = Math.cos(a) * sp;
          dvy[dn] = Math.sin(a) * sp;
          dage[dn] = 0;
          dlife[dn] = 0.5 + Math.random() * 0.5;
          dr[dn] = (1.6 + Math.random() * 2.2) * s;
          dfloor[dn] = y + 4 * s;
          dn++;
        }
      }

      function stepParticles(dt) {
        for (let i = 0; i < rn; i++) {
          rpage[i] += dt;
          if (rpage[i] >= rplife[i]) {
            rn--;
            rpx[i] = rpx[rn];
            rpy[i] = rpy[rn];
            rps[i] = rps[rn];
            rpage[i] = rpage[rn];
            rplife[i] = rplife[rn];
            i--;
          }
        }
        for (let i = 0; i < dn; i++) {
          dage[i] += dt;
          dvy[i] += 620 * dt;
          dx[i] += dvx[i] * dt;
          dy[i] += dvy[i] * dt;
          if (dage[i] >= dlife[i] || (dvy[i] > 0 && dy[i] > dfloor[i])) {
            dn--;
            dx[i] = dx[dn];
            dy[i] = dy[dn];
            dvx[i] = dvx[dn];
            dvy[i] = dvy[dn];
            dage[i] = dage[dn];
            dlife[i] = dlife[dn];
            dr[i] = dr[dn];
            dfloor[i] = dfloor[dn];
            i--;
          }
        }
      }

      // ----------------------------------------------------- update --

      function update(dt, now) {
        sceneT += dt;
        for (const gl of glints) {
          gl.x += gl.spd * dt;
          if (gl.x > W + 60) gl.x = -60;
        }
        // The rod springs back after a cast: a damped spring on its angle.
        rodKickV += (-rodKick * 90 - rodKickV * 9) * dt;
        rodKick += rodKickV * dt;
        switch (state) {
          case 'idle':
            bob = hangPoint(sceneT);
            break;
          case 'charging': {
            const t = (now - stateAt) / 1300;
            const k = t % 2;
            power = k > 1 ? 2 - k : k;
            bob = hangPoint(sceneT);
            break;
          }
          case 'casting': {
            const k = clamp01((now - stateAt) / 1000 / castDur);
            const arc = 90 + Math.hypot(target.x - castFrom.x, target.y - castFrom.y) * 0.3;
            bob = { x: lerp(castFrom.x, target.x, k), y: lerp(castFrom.y, target.y, k) - Math.sin(k * Math.PI) * arc };
            if (k >= 1) land();
            break;
          }
          case 'waiting':
            for (const n of nibbles) {
              if (!n.done && now >= n.at) {
                n.done = true;
                n.until = now + 320;
                sfx.nibble();
                ripple(bob.x, bob.y, depthScale(bob.y) * 0.6, 0.7);
              }
            }
            if (now >= biteAt) startBite();
            break;
          case 'bite':
            if (now >= biteEnd) missBite();
            break;
          case 'reeling':
            stepFight(dt, now);
            break;
          case 'retrieving': {
            const k = clamp01((now - stateAt) / 650);
            const end = hangPoint(sceneT);
            const e = easeInOut(k);
            bob = { x: lerp(castFrom.x, end.x, e), y: lerp(castFrom.y, end.y, e) - Math.sin(k * Math.PI) * 30 };
            if (k >= 1) setState('idle');
            break;
          }
          case 'releasing':
            bob = hangPoint(sceneT);
            if (now - stateAt >= 900) finishRelease();
            break;
          default:
            bob = hangPoint(sceneT);
        }
        stepParticles(dt);
      }

      function stepFight(dt, now) {
        const R = RARITY[fish.f.rarity];
        const t = (now - stateAt) / 1000;
        // The fish pulls in waves, and surges now and then.
        surgeIn -= dt;
        if (surgeIn <= 0) {
          surgeIn = 1.1 + Math.random() * 1.9;
          surgeV = (Math.random() < 0.55 ? -1 : 1) * (0.55 + Math.random() * 0.6) * R.force;
          droplets(fishPos.x, fishPos.y, 6, depthScale(fishPos.y));
          ripple(fishPos.x, fishPos.y, depthScale(fishPos.y), 0.8);
          sound.noise({ type: 'bandpass', freq: 1300, sweep: 500, q: 0.8, dur: 0.2, vol: 0.06 });
        }
        // Tuned by simulation (a child reacting in a quarter to half a second
        // lands a common fish in about 5 to 8 seconds, a legendary in 15 to 30).
        const wave = (Math.sin(t * 1.7) * 0.6 + Math.sin(t * 3.1 + 1) * 0.4) * 0.35 * R.force;
        const push = holding ? 1.2 : -1.0;
        needleV += (push + wave) * dt + surgeV * dt * 1.6;
        surgeV *= Math.exp(-4 * dt);
        needleV *= Math.exp(-2.8 * dt);
        needle += needleV * dt;
        if (needle < 0) {
          needle = 0;
          needleV = Math.max(0, needleV);
        } else if (needle > 1) {
          needle = 1;
          needleV = Math.min(0, needleV);
        }
        zoneC = 0.55 + R.drift * Math.sin(t * 0.55);
        const inZone = Math.abs(needle - zoneC) <= R.zone;
        progress += inZone ? R.rate * dt : -0.04 * dt;
        if (holding) {
          reelSpin += dt * 14;
          if (now - lastClick > 70) {
            lastClick = now;
            sfx.click();
          }
        }
        const quarter = Math.floor(progress * 4);
        if (quarter > reachedQuarter && quarter < 4) {
          reachedQuarter = quarter;
          // The fish comes nearer the surface: a small splash.
          sound.noise({ type: 'bandpass', freq: 1300, sweep: 500, q: 0.8, dur: 0.18, vol: 0.05 });
          sound.fx.drop(700 + quarter * 150, { vol: 0.12 });
        }
        // The fish comes closer as it is reeled in, swimming side to side.
        const e = easeInOut(clamp01(progress));
        const s = depthScale(fishPos.y);
        fishPos = {
          x: lerp(fishFrom.x, landAt.x + 40, e) + Math.sin(t * 1.6) * 26 * s * (1 - e * 0.6),
          y: lerp(fishFrom.y, landAt.y - 8, e) + Math.sin(t * 2.3) * 5 * s,
        };
        bob = fishPos;
        updateLabel();
        if (progress >= 1) landFish();
        else if (progress <= 0) escape();
      }

      // ------------------------------------------------------ frame --

      function animating() {
        return !bookOpen || performance.now() - bookAt < 400;
      }

      function invalidate() {
        if (raf || !W || document.hidden) return;
        raf = requestAnimationFrame(frame);
      }

      function frame(now) {
        raf = 0;
        if (!W || document.hidden) return;
        const fast = state !== 'idle' && state !== 'waiting' && state !== 'caught';
        const gap = fast || dn > 0 || bookOpen ? 0 : 1000 / 30 - 4;
        if (now - lastDraw >= gap) {
          const dt = Math.min(0.05, Math.max(0, (now - (lastFrame || now)) / 1000));
          lastFrame = now;
          if (!bookOpen) update(dt, now);
          draw(now);
          lastDraw = now;
        }
        if (animating()) raf = requestAnimationFrame(frame);
        else lastFrame = 0;
      }

      // ------------------------------------------------------- draw --

      function text(str, x, y, size, color, weight = 600, align = 'center') {
        g.font = `${weight} ${size}px ${P.font}`;
        g.fillStyle = color;
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.fillText(str, x, y);
      }

      function rr(x, y, w, h, r) {
        g.beginPath();
        g.roundRect(x, y, w, h, r);
      }

      function drawWater(now) {
        const t = sceneT;
        g.fillStyle = '#ffe2ad';
        for (const gl of glints) {
          const a = 0.5 + 0.5 * Math.sin(t * (0.9 + gl.f) + gl.ph);
          if (a < 0.25) continue;
          g.globalAlpha = (a - 0.25) * 0.7;
          const len = gl.len * (0.6 + 0.4 * a);
          g.fillRect(gl.x - len / 2, gl.y, len, gl.w * (0.6 + gl.f));
        }
        // The sun's path glitters.
        g.fillStyle = '#fff1c4';
        for (let i = 0; i < 11; i++) {
          const k = i / 11;
          const y = HY + 4 + 150 * k ** 1.3;
          const w = (12 + 52 * k) * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.4 + i * 1.9)));
          g.globalAlpha = 0.75 - k * 0.45;
          g.fillRect(sunX - w / 2 + Math.sin(t * 0.6 + i) * 7, y, w, 1.5 + k * 1.5);
        }
        g.globalAlpha = 1;
        // Ripples: flat rings that spread and fade.
        g.strokeStyle = '#ffe7bf';
        for (let i = 0; i < rn; i++) {
          const k = rpage[i] / rplife[i];
          const r = (10 + 46 * easeOut(k)) * rps[i];
          g.globalAlpha = 0.8 * (1 - k);
          g.lineWidth = 1.6 * rps[i] + 0.4;
          g.beginPath();
          g.ellipse(rpx[i], rpy[i], r, r * 0.3, 0, 0, TAU);
          g.stroke();
        }
        g.globalAlpha = 1;
        if (now && state === 'charging') drawAim();
      }

      function drawAim() {
        const p = clamp01(power);
        const tx = clamp(pressX, W * 0.46, W * 0.94);
        const ty = lerp(H * 0.9, HY + 26, p);
        const s = depthScale(ty);
        // The arc the bobber will fly, as dots, and the ring where it lands.
        const from = bob;
        const arc = 90 + Math.hypot(tx - from.x, ty - from.y) * 0.3;
        g.fillStyle = '#fff6df';
        for (let i = 1; i < 14; i++) {
          const k = i / 14;
          const x = lerp(from.x, tx, k);
          const y = lerp(from.y, ty, k) - Math.sin(k * Math.PI) * arc;
          g.globalAlpha = 0.35 + 0.5 * k;
          g.beginPath();
          g.arc(x, y, 2 + k * 1.5, 0, TAU);
          g.fill();
        }
        g.globalAlpha = 1;
        g.strokeStyle = '#fff6df';
        g.lineWidth = 3;
        g.beginPath();
        g.ellipse(tx, ty, 30 * s, 10 * s, 0, 0, TAU);
        g.stroke();
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(tx, ty, 14 * s, 4.6 * s, 0, 0, TAU);
        g.stroke();
      }

      function drawBobber(x, y, s, inWater, sink) {
        const b = bobberImg;
        const w = b.w * s;
        const h = b.h * s;
        const ox = x - b.cx * s;
        if (!inWater) {
          g.drawImage(b.c, ox, y - b.cy * s, w, h);
          return;
        }
        const drop = sink * b.r * 1.9 * s;
        g.save();
        g.beginPath();
        g.rect(ox - 2, y - h - 4, w + 4, h + 4);
        g.clip();
        g.drawImage(b.c, ox, y - b.cy * s + drop + 1 * s, w, h);
        g.restore();
        g.strokeStyle = '#ffe7bf';
        g.lineWidth = 1.5;
        g.globalAlpha = 0.8;
        g.beginPath();
        g.ellipse(x, y + 1, b.r * 1.5 * s, b.r * 0.42 * s, 0, 0, TAU);
        g.stroke();
        g.globalAlpha = 1;
      }

      function drawHookedFish(now) {
        const s = depthScale(fishPos.y) * 1.2;
        const t = (now - stateAt) / 1000;
        const dir = Math.cos(t * 1.6) >= 0 ? 1 : -1;
        const x = fishPos.x;
        const y = fishPos.y;
        // A dark fish under the surface, its back fin cutting the water, and a wake.
        g.fillStyle = '#241d44';
        g.globalAlpha = 0.78;
        g.beginPath();
        g.ellipse(x, y + 6 * s, 30 * s, 8 * s, 0, 0, TAU);
        g.fill();
        g.beginPath();
        g.moveTo(x - dir * 24 * s, y + 6 * s);
        g.lineTo(x - dir * 42 * s, y - 3 * s);
        g.lineTo(x - dir * 40 * s, y + 6 * s);
        g.lineTo(x - dir * 42 * s, y + 15 * s);
        g.closePath();
        g.fill();
        g.globalAlpha = 1;
        g.fillStyle = '#2a2238';
        g.beginPath();
        g.moveTo(x - dir * 8 * s, y + 1);
        g.lineTo(x + dir * 2 * s, y - 11 * s);
        g.lineTo(x + dir * 9 * s, y + 1);
        g.closePath();
        g.fill();
        g.strokeStyle = '#ffe7bf';
        g.lineWidth = 2;
        g.globalAlpha = 0.85;
        g.beginPath();
        g.moveTo(x + dir * 12 * s, y);
        g.lineTo(x - dir * 48 * s, y - 9 * s);
        g.moveTo(x + dir * 12 * s, y + 2 * s);
        g.lineTo(x - dir * 48 * s, y + 11 * s);
        g.stroke();
        g.lineWidth = 1.5;
        g.beginPath();
        g.ellipse(x + dir * 2 * s, y + 1, 13 * s, 3.5 * s, 0, 0, TAU);
        g.stroke();
        g.globalAlpha = 1;
      }

      function drawRod() {
        const bend = currentBend();
        const a = rodAngle0 + rodWindup() + rodKick;
        const straightTip = { x: rodBase.x + Math.cos(a) * rodLen, y: rodBase.y + Math.sin(a) * rodLen };
        // The tip is pulled towards the bobber or the fish.
        let tip = straightTip;
        if (bend > 0) {
          const vx = bob.x - straightTip.x;
          const vy = bob.y - straightTip.y;
          const d = Math.hypot(vx, vy) || 1;
          tip = { x: straightTip.x + (vx / d) * bend * 60, y: straightTip.y + (vy / d) * bend * 60 };
        }
        const mid = { x: rodBase.x + Math.cos(a) * rodLen * 0.55, y: rodBase.y + Math.sin(a) * rodLen * 0.55 };
        g.lineCap = 'round';
        let px0 = rodBase.x;
        let py0 = rodBase.y;
        const N = 9;
        for (let i = 1; i <= N; i++) {
          const k = i / N;
          const x = (1 - k) * (1 - k) * rodBase.x + 2 * (1 - k) * k * mid.x + k * k * tip.x;
          const y = (1 - k) * (1 - k) * rodBase.y + 2 * (1 - k) * k * mid.y + k * k * tip.y;
          g.strokeStyle = k <= 0.23 ? '#d6a368' : '#2a2238';
          g.lineWidth = k <= 0.23 ? 8 : 5.2 - k * 3.4;
          g.beginPath();
          g.moveTo(px0, py0);
          g.lineTo(x, y);
          g.stroke();
          px0 = x;
          py0 = y;
        }
        // The reel, its handle turning while reeling.
        const rx = rodBase.x + Math.cos(a) * 34 + Math.cos(a + Math.PI / 2) * 13;
        const ry = rodBase.y + Math.sin(a) * 34 + Math.sin(a + Math.PI / 2) * 13;
        g.fillStyle = '#a3acbd';
        g.beginPath();
        g.arc(rx, ry, 11, 0, TAU);
        g.fill();
        g.fillStyle = '#5b6274';
        g.beginPath();
        g.arc(rx, ry, 4.5, 0, TAU);
        g.fill();
        g.strokeStyle = '#2a2238';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(rx, ry);
        g.lineTo(rx + Math.cos(reelSpin) * 15, ry + Math.sin(reelSpin) * 15);
        g.stroke();
        g.fillStyle = '#e8d5b0';
        g.beginPath();
        g.arc(rx + Math.cos(reelSpin) * 15, ry + Math.sin(reelSpin) * 15, 3.5, 0, TAU);
        g.fill();
        return tip;
      }

      const bobScaleInAir = (now) => (state === 'casting' ? lerp(1, depthScale(target.y), clamp01((now - stateAt) / 1000 / castDur)) : 1);

      /** The line from the rod tip to the top of the bobber's stick, or to the fish. */
      function drawLine(tip, s) {
        let sag = 0;
        const d = Math.hypot(bob.x - tip.x, bob.y - tip.y);
        if (state === 'waiting' || state === 'bite') sag = d * 0.12;
        else if (state === 'reeling') sag = d * 0.1 * (1 - needle);
        else if (state === 'casting') sag = d * 0.04;
        g.strokeStyle = state === 'reeling' && needle > zoneC + RARITY[fish ? fish.f.rarity : 0].zone ? '#fda4af' : '#fff6df';
        g.globalAlpha = 0.85;
        g.lineWidth = 1.3;
        g.beginPath();
        g.moveTo(tip.x, tip.y);
        const endY = state === 'reeling' ? bob.y : bob.y - bobberImg.r * 2.3 * s;
        g.quadraticCurveTo((tip.x + bob.x) / 2, (tip.y + endY) / 2 + sag, bob.x, endY);
        g.stroke();
        g.globalAlpha = 1;
      }

      function drawReeds() {
        const t = sceneT;
        g.lineCap = 'round';
        for (const r of reeds) {
          const sway = Math.sin(t * 0.9 + r.ph) * 4 * (r.h / 100) + Math.sin(t * 2.1 + r.ph * 2) * 1.2;
          const tx = r.x + r.lean + sway;
          const ty = r.y - r.h;
          g.strokeStyle = r.dark ? '#221a2e' : '#33283d';
          g.lineWidth = r.cat ? 3.2 : 4;
          g.beginPath();
          g.moveTo(r.x, r.y);
          g.quadraticCurveTo(r.x + r.lean * 0.2, r.y - r.h * 0.55, tx, ty);
          g.stroke();
          if (r.cat) {
            const k = 0.82;
            const cx = r.x + (r.lean * 0.2 - 0) * 2 * k * (1 - k) + (tx - r.x) * k * k;
            const cy = r.y - r.h * 0.55 * 2 * k * (1 - k) - r.h * k * k;
            g.strokeStyle = '#6b3d2a';
            g.lineWidth = 8;
            g.beginPath();
            g.moveTo(cx, cy + 10);
            g.lineTo(cx + (tx - cx) * 0.4, cy - 8);
            g.stroke();
          }
        }
      }

      function drawPill(x, y, w, h, fill, label, color, size = 22) {
        rr(x, y, w, h, h / 2);
        g.fillStyle = fill;
        g.fill();
        text(label, x + w / 2, y + h / 2 + 1, size, color, 600);
      }

      function drawButton(b) {
        const down = pressed === b.id;
        const lip = 6;
        const sink = down ? lip - 2 : 0;
        let face = PAPER;
        let under = '#c9b48c';
        let ink = INK;
        if (b.primary) {
          face = '#34c3a0';
          under = '#1f8a70';
          ink = '#ffffff';
        } else if (b.dark) {
          face = '#2d2b5c';
          under = '#171633';
          ink = '#ffffff';
        }
        rr(b.x, b.y + lip, b.w, b.h - lip, (b.h - lip) / 2);
        g.fillStyle = under;
        g.fill();
        rr(b.x, b.y + sink, b.w, b.h - lip, (b.h - lip) / 2);
        g.fillStyle = face;
        g.fill();
        const cy = b.y + sink + (b.h - lip) / 2 + 1;
        if (b.icon) {
          // A small open book.
          const ix = b.x + 38;
          g.fillStyle = '#e0625a';
          g.beginPath();
          g.moveTo(ix - 16, cy - 10);
          g.lineTo(ix, cy - 6);
          g.lineTo(ix + 16, cy - 10);
          g.lineTo(ix + 16, cy + 11);
          g.lineTo(ix, cy + 14);
          g.lineTo(ix - 16, cy + 11);
          g.closePath();
          g.fill();
          g.fillStyle = PAPER;
          g.fillRect(ix - 1, cy - 6, 2, 19);
          text(b.text, b.x + 62, cy, 22, ink, 600, 'left');
        } else {
          text(b.text, b.x + b.w / 2, cy, 24, ink, 600);
        }
      }

      function drawGauge() {
        const R = RARITY[fish.f.rarity];
        const pw = Math.min(600, W - 2 * 170);
        const px = W / 2 - pw / 2;
        const py = 14;
        const ph = 112;
        rr(px, py, pw, ph, 26);
        g.fillStyle = PILL;
        g.fill();
        const gx = px + 22;
        const gw = pw - 44;
        // How far in: a gold bar.
        text('Namotavanje', gx, py + 24, 20, 'rgba(255, 255, 255, 0.88)', 600, 'left');
        if (fish.f.rarity > 0) text(`${R.name}!`, gx + gw, py + 24, 20, R.color, 600, 'right');
        const by = py + 44;
        rr(gx, by, gw, 12, 6);
        g.fillStyle = 'rgba(255, 255, 255, 0.16)';
        g.fill();
        rr(gx, by, Math.max(12, gw * clamp01(progress)), 12, 6);
        g.fillStyle = '#fbbf24';
        g.fill();
        // The tension bar: slack, the green zone, tight.
        const gy = py + 66;
        const gh = 34;
        rr(gx, gy, gw, gh, gh / 2);
        g.fillStyle = '#5a6fa8';
        g.fill();
        g.save();
        rr(gx, gy, gw, gh, gh / 2);
        g.clip();
        const z0 = gx + gw * (zoneC - R.zone);
        const z1 = gx + gw * (zoneC + R.zone);
        g.fillStyle = '#e8687e';
        g.fillRect(z1, gy, gx + gw - z1, gh);
        g.fillStyle = '#4ade80';
        g.fillRect(z0, gy, z1 - z0, gh);
        g.restore();
        text('slack', gx + 16, gy + gh / 2 + 1, 20, 'rgba(255, 255, 255, 0.92)', 600, 'left');
        text('tight', gx + gw - 16, gy + gh / 2 + 1, 20, 'rgba(255, 255, 255, 0.92)', 600, 'right');
        // The marker.
        const mx = gx + gw * needle;
        const inZone = Math.abs(needle - zoneC) <= R.zone;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.moveTo(mx - 10, gy - 7);
        g.lineTo(mx + 10, gy - 7);
        g.lineTo(mx + 3, gy + 3);
        g.lineTo(mx - 3, gy + 3);
        g.closePath();
        g.fill();
        g.fillRect(mx - 3, gy, 6, gh);
        g.fillStyle = inZone ? '#14532d' : '#1d1b3a';
        g.fillRect(mx - 1.5, gy + 4, 3, gh - 8);
      }

      const cardFishBox = (c) => [c.w - 120, c.h * 0.4];

      function cardBox() {
        const w = Math.min(640, W - 120);
        const h = Math.min(470, H - 110);
        return { x: Math.round(W / 2 - w / 2), y: Math.round(86 + (H - 86 - 16 - h) / 2), w, h };
      }

      function drawCard(now) {
        const c = cardBox();
        const k = easeOut(clamp01((now - stateAt) / 380));
        const leaving = state === 'releasing' ? clamp01((now - stateAt) / 220) : 0;
        g.fillStyle = `rgba(24, 16, 44, ${0.45 * k * (1 - leaving)})`;
        g.fillRect(0, 0, W, H);
        if (leaving >= 1) return;
        const sc = (0.9 + 0.1 * easeBack(k)) * (1 - leaving * 0.08);
        g.save();
        g.globalAlpha = k * (1 - leaving);
        g.translate(c.x + c.w / 2, c.y + c.h / 2);
        g.scale(sc, sc);
        g.translate(-(c.x + c.w / 2), -(c.y + c.h / 2));
        rr(c.x, c.y + 10, c.w, c.h, 30);
        g.fillStyle = '#d9c39b';
        g.fill();
        rr(c.x, c.y, c.w, c.h, 30);
        g.fillStyle = PAPER;
        g.fill();
        const { f, size, isNew, record } = caught;
        const R = RARITY[f.rarity];
        // Rarity, top left; "New!" ribbon, top right.
        g.font = `600 20px ${P.font}`;
        const rw = g.measureText(R.name).width + 36;
        drawPill(c.x + 28, c.y + 26, rw, 40, R.color, R.name, R.ink, 20);
        if (isNew) {
          g.save();
          g.translate(c.x + c.w - 80, c.y + 46);
          g.rotate(0.12);
          const pop = 0.6 + 0.4 * easeBack(clamp01((now - stateAt - 350) / 400));
          g.scale(pop, pop);
          drawPill(-58, -24, 116, 48, '#fb7185', 'Nova!', '#ffffff', 24);
          g.restore();
        }
        if (state !== 'releasing') drawFishIn(f, c.x + c.w / 2, c.y + c.h * 0.37, ...cardFishBox(c));
        text(f.name, c.x + c.w / 2, c.y + c.h * 0.64, 40, INK, 600);
        const sizeLine = record ? `${size} cm  ·  najveća do sada` : `${size} cm`;
        text(sizeLine, c.x + c.w / 2, c.y + c.h * 0.64 + 44, 26, INK_DIM, 400);
        g.restore();
        if (state === 'caught') for (const b of buttons) drawButton(b);
      }

      function drawReleasingFish(now) {
        if (!caught) return;
        const k = clamp01((now - stateAt) / 900);
        const e = easeInOut(k);
        const x = lerp(releaseFrom.x, releaseTo.x, e);
        const y = lerp(releaseFrom.y, releaseTo.y, e) - Math.sin(k * Math.PI) * 110;
        const s = lerp(1, depthScale(releaseTo.y) * 0.22, e);
        const f = caught.f;
        const sp = fishSprite(f, fitLength(f, ...cardFishBox(cardBox())));
        // Nose first along its arc: the angle of the path at this moment.
        const vx = releaseTo.x - releaseFrom.x;
        const vy = releaseTo.y - releaseFrom.y - Math.PI * 110 * Math.cos(k * Math.PI);
        const dir = vx >= 0 ? 1 : -1;
        g.save();
        g.translate(x, y);
        g.scale(dir, 1);
        g.rotate(Math.atan2(vy, Math.abs(vx)) * 0.85);
        g.scale(s, s);
        g.drawImage(sp.c, -sp.w / 2, -sp.cy, sp.w, sp.h);
        g.restore();
      }

      function drawBook(now) {
        const k = easeOut(clamp01((now - bookAt) / 320));
        g.fillStyle = `rgba(20, 14, 40, ${0.72 * k})`;
        g.fillRect(0, 0, W, H);
        g.save();
        g.globalAlpha = k;
        g.translate(0, (1 - k) * 24);
        text('Moje ribe', W / 2, 44, 32, '#ffffff', 600);
        const px = 36;
        const py = 84;
        const pw = W - 72;
        const ph = H - py - 18;
        rr(px, py, pw, ph, 28);
        g.fillStyle = PAPER;
        g.fill();
        const cols = 4;
        const gap = 14;
        const ix = px + 20;
        const iy = py + 20;
        const cw = (pw - 40 - gap * (cols - 1)) / cols;
        const chh = (ph - 40 - 84 - gap) / 2;
        for (let i = 0; i < FISH.length; i++) {
          const f = FISH[i];
          const got = book[f.id] && book[f.id].n > 0;
          const x = ix + (i % cols) * (cw + gap);
          const y = iy + Math.floor(i / cols) * (chh + gap);
          rr(x, y, cw, chh, 20);
          g.fillStyle = PAPER_2;
          g.fill();
          drawFishIn(f, x + cw / 2, y + chh * 0.43, cw - 26, chh * 0.42, !got);
          const R = RARITY[f.rarity];
          g.font = `600 20px ${P.font}`;
          drawPill(x + 10, y + 9, g.measureText(R.name).width + 22, 30, R.color, R.name, R.ink, 20);
          if (got) {
            const n = `\u00d7${book[f.id].n}`;
            g.font = `600 20px ${P.font}`;
            const nw = g.measureText(n).width + 20;
            drawPill(x + cw - nw - 10, y + 9, nw, 30, '#e7d5b2', n, INK, 20);
          }
          text(got ? f.name : '???', x + cw / 2, y + chh * 0.73, 22, got ? INK : INK_DIM, 600);
          text(got ? `Rekord: ${book[f.id].best} cm` : 'Još nije uhvaćena', x + cw / 2, y + chh * 0.73 + 28, 20, INK_DIM, 400);
        }
        const fy = py + ph - 54;
        const found = `Pronađeno ${foundCount()} od ${FISH.length}`;
        text(found, px + 26, fy, 24, INK, 600, 'left');
        g.font = `600 24px ${P.font}`;
        const fw = g.measureText(found).width;
        text(`Ulovljeno i pušteno: ${caughtTotal}`, px + 26 + fw + 22, fy + 1, 20, INK_DIM, 400, 'left');
        g.restore();
        for (const b of buttons) drawButton(b);
      }

      function draw(now) {
        if (!W) return;
        g.drawImage(back, 0, 0, W, H);
        drawWater(now);
        // The bobber on the water (or the hooked fish) goes behind the jetty.
        const onWater = state === 'waiting' || state === 'bite';
        if (state === 'reeling') drawHookedFish(now);
        if (onWater) {
          let sink = 0;
          let lift = Math.sin(sceneT * 2.2) * 1.6;
          if (state === 'bite') {
            const t = (now - stateAt) / 1000;
            sink = clamp01(t * 5) * (0.8 + 0.2 * Math.sin(t * 18));
            lift = 0;
          } else {
            for (const n of nibbles) if (n.done && n.until > now) sink = Math.max(sink, 0.35 * Math.sin(((n.until - now) / 320) * Math.PI));
          }
          drawBobber(bob.x, bob.y + lift, depthScale(bob.y), true, sink);
        }
        g.drawImage(front, frontBox.x, frontBox.y, frontBox.w, frontBox.h);
        const tip = drawRod();
        drawLine(tip, onWater ? depthScale(bob.y) : bobScaleInAir(now));
        if (!onWater && state !== 'reeling') drawBobber(bob.x, bob.y, bobScaleInAir(now), false, 0);
        // Droplets.
        g.fillStyle = '#fff3dc';
        for (let i = 0; i < dn; i++) {
          g.beginPath();
          g.arc(dx[i], dy[i], dr[i], 0, TAU);
          g.fill();
        }
        drawReeds();
        // A "Tap!" bubble over a biting bobber.
        if (state === 'bite') {
          const pop = easeBack(clamp01((now - stateAt) / 220));
          const bx = clamp(bob.x, 90, W - 90);
          const by = bob.y - 64 * depthScale(bob.y) - 30;
          g.save();
          g.translate(bx, by);
          g.scale(pop, pop);
          rr(-56, -28, 112, 56, 28);
          g.fillStyle = '#ffffff';
          g.fill();
          g.beginPath();
          g.moveTo(-10, 26);
          g.lineTo(0, 40);
          g.lineTo(10, 26);
          g.closePath();
          g.fill();
          text('Sad!', 0, 2, 28, '#e11d48', 600);
          g.restore();
        }
        if (state === 'reeling') drawGauge();
        if (state === 'caught' || state === 'releasing') drawCard(now);
        if (state === 'releasing') drawReleasingFish(now);
        // Hints, bottom centre, on a dark pill.
        let hintText = '';
        if (now < hintUntil) hintText = hint;
        else if (state === 'idle') hintText = 'Pritisni i drži na vodi da zabaciš';
        else if (state === 'charging') hintText = 'Pusti da zabaciš';
        else if (state === 'waiting') hintText = 'Čekaj da plovak zaroni';
        if (hintText && state !== 'caught' && state !== 'releasing' && !(state === 'reeling' && now >= hintUntil)) {
          g.font = `600 22px ${P.font}`;
          const w = g.measureText(hintText).width + 56;
          const y = state === 'reeling' ? 138 : H - 88;
          drawPill(W / 2 - w / 2, y, w, 56, PILL, hintText, '#ffffff', 22);
        }
        if (state !== 'caught') for (const b of buttons) drawButton(b);
        if (bookOpen) drawBook(now);
      }

      // ------------------------------------------------------ label --

      function updateLabel() {
        let s = '';
        if (bookOpen) {
          s = `Moje ribe. Pronađeno ${foundCount()} od ${FISH.length}. ${FISH.map((f) => (book[f.id] && book[f.id].n > 0 ? `${f.name}, ulovljeno: ${book[f.id].n}, rekord ${book[f.id].best} cm` : 'još nije uhvaćena')).join('. ')}. Dugme: Nazad na jezero.`;
        } else if (state === 'idle') {
          s = `Mirno jezero. Pritisni i drži na vodi da zabaciš. Moje ribe: pronađeno ${foundCount()} od ${FISH.length}.`;
        } else if (state === 'charging') {
          s = 'Zamahuješ štapom. Pusti da zabaciš.';
        } else if (state === 'casting') {
          s = 'Zabacivanje.';
        } else if (state === 'waiting') {
          s = 'Čekaš da riba zagrize.';
        } else if (state === 'bite') {
          s = 'Zagrizla je! Dodirni sad!';
        } else if (state === 'reeling' && fish) {
          const R = RARITY[fish.f.rarity];
          const where = needle < zoneC - R.zone ? 'previše labava' : needle > zoneC + R.zone ? 'previše zategnuta' : 'taman';
          s = `Namotavanje: struna je ${where}, izvučeno ${Math.round(clamp01(progress) * 10) * 10}%.`;
        } else if (state === 'caught' && caught) {
          s = `Ulov: ${caught.f.name}, ${caught.size} cm.${caught.isNew ? ' Nova!' : ''} Dugme: Pusti je u vodu.`;
        } else if (state === 'releasing') {
          s = 'Riba pliva nazad.';
        } else if (state === 'retrieving') {
          s = 'Namotavaš strunu.';
        }
        if (s !== lastLabel) {
          lastLabel = s;
          fit.canvas.setAttribute('aria-label', s);
        }
      }

      // ------------------------------------------------------ input --

      function local(e) {
        const r = fit.canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      }

      function hit(x, y) {
        for (const b of buttons) if (x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 6 && y <= b.y + b.h + 6) return b;
        return null;
      }

      function onDown(e) {
        const [x, y] = local(e);
        try {
          fit.canvas.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        startAmbienceOnce();
        const b = hit(x, y);
        if (b) {
          pointers.set(e.pointerId, { kind: 'button', id: b.id });
          pressed = b.id;
          invalidate();
          return;
        }
        if (bookOpen) return;
        if (y < 76 && (x < 84 || x > W - 150)) return; // the launcher's corners
        if (state === 'idle') {
          pointers.set(e.pointerId, { kind: 'cast' });
          startCharge(x);
        } else if (state === 'waiting') {
          say('Ne još. Čekaj da plovak zaroni', 2000);
          sound.tone({ freq: 520, dur: 0.08, vol: 0.05, echo: 0 });
          invalidate();
        } else if (state === 'bite') {
          hook();
          pointers.set(e.pointerId, { kind: 'reel' });
          holding++;
        } else if (state === 'reeling') {
          pointers.set(e.pointerId, { kind: 'reel' });
          holding++;
        }
      }

      function onMove(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        const [x, y] = local(e);
        if (p.kind === 'cast' && state === 'charging') pressX = x;
        else if (p.kind === 'button') {
          const b = hit(x, y);
          const want = b && b.id === p.id ? p.id : null;
          if (want !== pressed) {
            pressed = want;
            invalidate();
          }
        }
      }

      function onUp(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (p.kind === 'cast') {
          release();
        } else if (p.kind === 'reel') {
          holding = Math.max(0, holding - 1);
        } else if (p.kind === 'button') {
          const [x, y] = local(e);
          const b = hit(x, y);
          pressed = null;
          invalidate();
          if (b && b.id === p.id) activate(b.id);
        }
      }

      function onCancel(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (p.kind === 'cast' && state === 'charging') {
          bob = hangPoint(sceneT);
          setState('idle');
        } else if (p.kind === 'reel') holding = Math.max(0, holding - 1);
        else if (p.kind === 'button') pressed = null;
      }

      function activate(id) {
        if (id === 'book' && state === 'idle') openBook();
        else if (id === 'closeBook' && bookOpen) closeBook();
        else if (id === 'reelIn' && (state === 'waiting' || state === 'bite')) {
          sound.ui.back();
          retrieve();
        } else if (id === 'release') letItSwim();
      }

      let ambienceStarted = false;
      function startAmbienceOnce() {
        if (ambienceStarted) return;
        ambienceStarted = true;
        startAmbience();
      }

      function onVisibility() {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          lastFrame = 0;
          duckAmbience(true);
        } else {
          duckAmbience(false);
          invalidate();
        }
      }

      function preventMenu(e) {
        e.preventDefault();
      }

      // ------------------------------------------------------ mount --

      const fit = kit.fitCanvas(el, (w, h) => layout(w, h));
      g = fit.ctx;
      fit.canvas.setAttribute('role', 'application');
      fit.canvas.addEventListener('pointerdown', onDown);
      fit.canvas.addEventListener('pointermove', onMove);
      fit.canvas.addEventListener('pointerup', onUp);
      fit.canvas.addEventListener('pointercancel', onCancel);
      fit.canvas.addEventListener('contextmenu', preventMenu);
      document.addEventListener('visibilitychange', onVisibility);
      if (ctx.onBack) {
        ctx.onBack(() => {
          if (bookOpen) {
            closeBook();
            return true;
          }
          if (state === 'caught') {
            letItSwim();
            return true;
          }
          if (state === 'waiting' || state === 'bite' || state === 'casting') {
            sound.ui.back();
            retrieve();
            return true;
          }
          if (state === 'reeling') {
            escape();
            return true;
          }
          return false;
        });
      }
      ctx.setBusy(false);
      // The app was opened by a tap, so sound may start straight away.
      startAmbienceOnce();
      scheduleLap();
      scheduleBirds();
      later(birdPhrase, 1800);

      return () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        for (const id of timers) clearTimeout(id);
        timers.clear();
        stopAmbience();
        fit.canvas.removeEventListener('pointerdown', onDown);
        fit.canvas.removeEventListener('pointermove', onMove);
        fit.canvas.removeEventListener('pointerup', onUp);
        fit.canvas.removeEventListener('pointercancel', onCancel);
        fit.canvas.removeEventListener('contextmenu', preventMenu);
        document.removeEventListener('visibilitychange', onVisibility);
        if (ctx.onBack) ctx.onBack(null);
        pointers.clear();
        sprites.clear();
        fit.dispose();
        ctx.setBusy(false);
        W = 0;
      };
    },
  });
})();

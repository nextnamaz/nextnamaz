/*
 * Aquarium: a planted tank to look after. Fish of five kinds wander, school,
 * turn and hover among swaying plants; each has a name, gets hungry, and
 * grows a little on the days it is fed well. The tank follows the real clock:
 * the light dims in the evening and the fish rest by the plants at night.
 *
 * Things to do: tap to drop food flakes (nearby fish swim over and eat them),
 * tap a fish to see its card and rename it, wipe algae off the glass with a
 * finger (a snail helps), open the treasure chest and pop all its bubbles for
 * a pearl, drag the castle, driftwood or chest along the sand, and feed the
 * fish a few days in a row: a new friend arrives.
 *
 * Everything is flat and painted once where it can be: the water, sand and
 * rocks; each fish is a prerendered sprite drawn in thin vertical slices that
 * follow a wave. The tank (names, hunger, growth, algae, pearls) is kept in
 * ctx.store, so it carries on between visits.
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const FRAME_MS = 1000 / 60 - 4; // draw at up to 60 fps
  const CAUSTIC = 160; // caustic tile size
  const MAX_BUBBLES = 100;
  const MAX_FLAKES = 40;
  const MAX_SNOW = 46;
  const HUM_GAIN = 0.1;
  const MAX_RINGS = 16;
  const HUNGER_HOURS = 10; // from full to hungry
  const CELL = 32; // algae grid on the glass
  const NAMES = ['Zlatko', 'Biser', 'Mrvica', 'Plavko', 'Šarko', 'Zvjezdica', 'Bubi', 'Žućko', 'Lola', 'Medo', 'Pahulja', 'Riđo', 'Srećko', 'Mirko', 'Cvijeta', 'Kapljica', 'Zrno', 'Mjesec', 'Sunčica', 'Dugme', 'Iskra', 'Mak', 'Lane', 'Perica'];

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 1D gradient noise, smooth, roughly -1..1. */
  const GRAD = new Float32Array(256);
  {
    const r = rng(29);
    for (let i = 0; i < 256; i++) GRAD[i] = r() * 2 - 1;
  }
  function noise(x) {
    const i = Math.floor(x);
    const f = x - i;
    const a = GRAD[i & 255] * f;
    const b = GRAD[(i + 1) & 255] * (f - 1);
    const u = f * f * (3 - 2 * f);
    return (a + (b - a) * u) * 2;
  }

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  /** Brown noise that loops without a click. */
  function brownBuffer(ac, seconds) {
    const len = Math.floor(ac.sampleRate * seconds);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    const drift = d[len - 1] - d[0];
    for (let i = 0; i < len; i++) d[i] -= (drift * i) / (len - 1);
    return buf;
  }

  // ------------------------------------------------------------ fish art --
  //
  // Each kind is drawn facing right with its nose at x = len and the base of
  // the tail at x = 0, on a sprite with room around it for fins. The tail is a
  // second sprite that pivots on its right edge.

  function bodyPath(g, len, cy, h, ped, hump = 0.5) {
    g.beginPath();
    g.moveTo(len, cy + h * 0.04);
    g.bezierCurveTo(len - len * 0.06, cy - h * 0.42, len - len * hump * 0.75, cy - h * 0.52, len * 0.42, cy - h * 0.46);
    g.bezierCurveTo(len * 0.2, cy - h * 0.38, len * 0.08, cy - ped * 1.3, 0, cy - ped);
    g.lineTo(0, cy + ped);
    g.bezierCurveTo(len * 0.08, cy + ped * 1.3, len * 0.22, cy + h * 0.4, len * 0.45, cy + h * 0.44);
    g.bezierCurveTo(len - len * hump * 0.7, cy + h * 0.48, len - len * 0.08, cy + h * 0.3, len, cy + h * 0.04);
    g.closePath();
  }

  function eye(g, x, y, r) {
    g.fillStyle = 'rgba(240, 236, 220, 0.95)';
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.fillStyle = '#141414';
    g.beginPath();
    g.arc(x + r * 0.12, y, r * 0.66, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255, 255, 255, 0.9)';
    g.beginPath();
    g.arc(x + r * 0.35, y - r * 0.3, r * 0.22, 0, TAU);
    g.fill();
  }

  function gill(g, x, cy, h) {
    g.strokeStyle = 'rgba(0, 0, 0, 0.16)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, cy - h * 0.3);
    g.quadraticCurveTo(x - h * 0.16, cy, x, cy + h * 0.3);
    g.stroke();
  }

  /** A translucent fin with rays: a polygon path in pts, rays from base to edge. */
  function fin(g, pts, fill, ray) {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 4) g.quadraticCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (ray) {
      g.save();
      g.clip();
      g.strokeStyle = ray;
      g.lineWidth = 0.7;
      const x0 = pts[0];
      const y0 = pts[1];
      for (let i = 2; i < pts.length; i += 2) {
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(pts[i], pts[i + 1]);
        g.stroke();
      }
      g.restore();
    }
  }

  /**
   * Fills the current path (a body) in its main colour, with a darker back
   * and a lighter belly, each with a crisp edge.
   */
  function flatBody(g, L, cy, H, back, main, belly) {
    g.fillStyle = main;
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = back;
    g.beginPath();
    g.moveTo(-L, cy - H * 2);
    g.lineTo(L * 2, cy - H * 2);
    g.lineTo(L * 2, cy - H * 0.2);
    g.bezierCurveTo(L * 0.7, cy - H * 0.1, L * 0.35, cy - H * 0.24, -L, cy - H * 0.06);
    g.closePath();
    g.fill();
    g.fillStyle = belly;
    g.beginPath();
    g.moveTo(-L, cy + H * 2);
    g.lineTo(L * 2, cy + H * 2);
    g.lineTo(L * 2, cy + H * 0.14);
    g.bezierCurveTo(L * 0.7, cy + H * 0.28, L * 0.35, cy + H * 0.22, -L, cy + H * 0.12);
    g.closePath();
    g.fill();
    g.restore();
  }

  const SPECIES = [
    {
      // small, slender, a blue stripe and a red rear: swims in a loose school
      name: 'tetra',
      display: 'Neonka',
      count: 5,
      len: 27,
      h: 9.5,
      padL: 3,
      padR: 2,
      padY: 6,
      tail: { w: 9, h: 11 },
      speed: 62,
      agility: 2.6,
      band: [0.25, 0.68],
      amp: 1.1,
      beat: 3.2,
      tailAmp: 0.42,
      school: 'tetra',
      body(g, L, cy, H) {
        // fins first, behind the body
        fin(g, [L * 0.46, cy - H * 0.44, L * 0.38, cy - H * 0.95, L * 0.3, cy - H * 0.42], 'rgba(200, 225, 235, 0.35)');
        fin(g, [L * 0.42, cy + H * 0.4, L * 0.34, cy + H * 0.85, L * 0.2, cy + H * 0.32], 'rgba(200, 225, 235, 0.3)');
        bodyPath(g, L, cy, H, H * 0.16, 0.45);
        flatBody(g, L, cy, H, '#5d7684', '#b4c8d1', '#e3eaec');
        bodyPath(g, L, cy, H, H * 0.16, 0.45);
        g.save();
        g.clip();
        // red rear belly, ending in a crisp curve
        g.fillStyle = '#d9434c';
        g.beginPath();
        g.moveTo(-1, cy + 0.4);
        g.lineTo(L * 0.58, cy + 0.4);
        g.quadraticCurveTo(L * 0.7, cy + H * 0.25, L * 0.6, cy + H);
        g.lineTo(-1, cy + H);
        g.closePath();
        g.fill();
        // the blue stripe
        g.fillStyle = '#3aa6cf';
        g.beginPath();
        g.moveTo(L * 0.06, cy - 0.6);
        g.quadraticCurveTo(L * 0.5, cy - H * 0.2, L * 0.82, cy - H * 0.16);
        g.lineTo(L * 0.82, cy + H * 0.02);
        g.quadraticCurveTo(L * 0.5, cy + 0.2, L * 0.06, cy + 1);
        g.closePath();
        g.fill();
        g.restore();
        eye(g, L * 0.84, cy - H * 0.08, 2.1);
      },
      tailArt(g, w, h) {
        fin(g, [w, h / 2 - 1.2, w * 0.4, h * 0.3, 0, 0, w * 0.4, h * 0.45, 0, h, w * 0.4, h * 0.7, w, h / 2 + 1.2], 'rgba(205, 225, 235, 0.42)', 'rgba(255, 255, 255, 0.25)');
      },
    },
    {
      // an oval orange gourami with long trailing feelers
      name: 'gourami',
      display: 'Medeni gurami',
      count: 2,
      len: 56,
      h: 27,
      padL: 16,
      padR: 2,
      padY: 22,
      tail: { w: 22, h: 26 },
      speed: 34,
      agility: 1.4,
      band: [0.2, 0.7],
      amp: 2.2,
      beat: 1.6,
      tailAmp: 0.3,
      pectoral: { x: 0.66, y: 0.18, w: 10, h: 7, color: 'rgba(255, 190, 120, 0.45)' },
      body(g, L, cy, H) {
        // long soft dorsal and anal fins
        fin(g, [L * 0.62, cy - H * 0.42, L * 0.3, cy - H * 0.9, -L * 0.04, cy - H * 0.36, L * 0.15, cy - H * 0.25, L * 0.02, cy - H * 0.14], 'rgba(240, 120, 70, 0.7)', 'rgba(255, 210, 160, 0.35)');
        fin(g, [L * 0.62, cy + H * 0.4, L * 0.3, cy + H * 0.95, -L * 0.06, cy + H * 0.42, L * 0.15, cy + H * 0.28, L * 0.02, cy + H * 0.14], 'rgba(236, 100, 64, 0.72)', 'rgba(255, 200, 150, 0.35)');
        // feelers
        g.strokeStyle = 'rgba(255, 200, 150, 0.75)';
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(L * 0.66, cy + H * 0.36);
        g.bezierCurveTo(L * 0.5, cy + H * 0.9, L * 0.2, cy + H * 0.85, -L * 0.18, cy + H * 1.02);
        g.moveTo(L * 0.64, cy + H * 0.38);
        g.bezierCurveTo(L * 0.52, cy + H * 0.8, L * 0.3, cy + H * 0.95, -L * 0.1, cy + H * 1.18);
        g.stroke();
        bodyPath(g, L, cy, H, H * 0.2, 0.55);
        flatBody(g, L, cy, H, '#d4622f', '#f08f45', '#f9bd78');
        bodyPath(g, L, cy, H, H * 0.2, 0.55);
        g.save();
        g.clip();
        g.strokeStyle = '#dc6a37';
        g.lineWidth = 2.4;
        for (let i = 0; i < 9; i++) {
          const x = L * (0.12 + i * 0.085);
          g.beginPath();
          g.moveTo(x + 3, cy - H * 0.6);
          g.lineTo(x - 3, cy + H * 0.6);
          g.stroke();
        }
        g.restore();
        gill(g, L * 0.76, cy, H);
        eye(g, L * 0.86, cy - H * 0.06, 3.3);
      },
      tailArt(g, w, h) {
        fin(g, [w, h / 2 - 3, w * 0.5, h * 0.1, 0, h * 0.2, w * 0.05, h * 0.5, 0, h * 0.8, w * 0.5, h * 0.9, w, h / 2 + 3], 'rgba(240, 120, 66, 0.78)', 'rgba(255, 214, 170, 0.4)');
      },
    },
    {
      // a tall silver disc with sweeping fins and soft dark bands
      name: 'angel',
      display: 'Skalara',
      count: 2,
      len: 42,
      h: 38,
      padL: 26,
      padR: 2,
      padY: 40,
      tail: { w: 24, h: 30 },
      speed: 26,
      agility: 1.1,
      band: [0.22, 0.62],
      amp: 1.4,
      beat: 1.3,
      tailAmp: 0.22,
      pectoral: { x: 0.62, y: 0.1, w: 9, h: 6, color: 'rgba(240, 240, 235, 0.35)' },
      body(g, L, cy, H) {
        fin(g, [L * 0.66, cy - H * 0.42, L * 0.25, cy - H * 1.2, -L * 0.6, cy - H * 1.45, -L * 0.05, cy - H * 0.7, L * 0.04, cy - H * 0.16], 'rgba(226, 230, 228, 0.62)', 'rgba(60, 64, 72, 0.22)');
        fin(g, [L * 0.6, cy + H * 0.42, L * 0.22, cy + H * 1.2, -L * 0.55, cy + H * 1.45, -L * 0.05, cy + H * 0.7, L * 0.04, cy + H * 0.16], 'rgba(226, 230, 228, 0.58)', 'rgba(60, 64, 72, 0.22)');
        // ventral filaments
        g.strokeStyle = 'rgba(235, 235, 228, 0.7)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(L * 0.66, cy + H * 0.4);
        g.bezierCurveTo(L * 0.6, cy + H * 0.9, L * 0.45, cy + H * 1.2, L * 0.28, cy + H * 1.42);
        g.stroke();
        // the disc
        const disc = () => {
          g.beginPath();
          g.moveTo(L, cy + H * 0.06);
          g.bezierCurveTo(L * 0.98, cy - H * 0.36, L * 0.72, cy - H * 0.56, L * 0.45, cy - H * 0.5);
          g.bezierCurveTo(L * 0.22, cy - H * 0.44, L * 0.08, cy - H * 0.2, 0, cy - H * 0.1);
          g.lineTo(0, cy + H * 0.1);
          g.bezierCurveTo(L * 0.08, cy + H * 0.2, L * 0.22, cy + H * 0.44, L * 0.45, cy + H * 0.5);
          g.bezierCurveTo(L * 0.72, cy + H * 0.56, L * 0.96, cy + H * 0.36, L, cy + H * 0.06);
          g.closePath();
        };
        disc();
        flatBody(g, L, cy, H, '#c3c8c8', '#e8e9e3', '#f5f3ea');
        disc();
        g.save();
        g.clip();
        // a gold forehead
        g.fillStyle = '#e8c47e';
        g.beginPath();
        g.ellipse(L * 0.92, cy - H * 0.32, L * 0.2, H * 0.2, -0.5, 0, TAU);
        g.fill();
        g.fillStyle = '#6f737b';
        for (const [x, w] of [[0.82, 0.09], [0.5, 0.12], [0.16, 0.1]]) {
          g.beginPath();
          g.moveTo(L * (x + 0.04), cy - H);
          g.lineTo(L * (x + 0.04 + w), cy - H);
          g.lineTo(L * (x - 0.02 + w), cy + H);
          g.lineTo(L * (x - 0.02), cy + H);
          g.closePath();
          g.fill();
        }
        g.restore();
        eye(g, L * 0.84, cy - H * 0.07, 3);
      },
      tailArt(g, w, h) {
        fin(g, [w, h / 2 - 3, w * 0.5, h * 0.15, -w * 0.05, 0, w * 0.25, h * 0.5, -w * 0.05, h, w * 0.5, h * 0.85, w, h / 2 + 3], 'rgba(228, 230, 226, 0.6)', 'rgba(70, 74, 84, 0.25)');
      },
    },
    {
      // a sandy loach with dark saddles that noses along the bottom
      name: 'loach',
      display: 'Pješčani čikov',
      count: 1,
      len: 70,
      h: 14,
      padL: 3,
      padR: 6,
      padY: 8,
      tail: { w: 16, h: 16 },
      speed: 30,
      agility: 1.5,
      band: [0.9, 0.9],
      amp: 2.6,
      beat: 1.8,
      tailAmp: 0.36,
      bottom: true,
      body(g, L, cy, H) {
        fin(g, [L * 0.56, cy - H * 0.4, L * 0.48, cy - H * 1.05, L * 0.36, cy - H * 0.42], 'rgba(200, 170, 110, 0.7)', 'rgba(60, 40, 20, 0.35)');
        fin(g, [L * 0.3, cy + H * 0.36, L * 0.24, cy + H * 0.9, L * 0.16, cy + H * 0.3], 'rgba(200, 170, 110, 0.6)');
        fin(g, [L * 0.72, cy + H * 0.4, L * 0.64, cy + H * 0.95, L * 0.56, cy + H * 0.42], 'rgba(210, 180, 120, 0.6)');
        // barbels
        g.strokeStyle = 'rgba(220, 190, 140, 0.8)';
        g.lineWidth = 0.9;
        g.beginPath();
        g.moveTo(L * 0.99, cy + H * 0.12);
        g.quadraticCurveTo(L + 4, cy + H * 0.5, L + 5, cy + H * 0.62);
        g.moveTo(L * 0.97, cy + H * 0.16);
        g.quadraticCurveTo(L + 1, cy + H * 0.6, L - 1, cy + H * 0.75);
        g.stroke();
        const shape = () => {
          g.beginPath();
          g.moveTo(L, cy + H * 0.12);
          g.bezierCurveTo(L * 0.98, cy - H * 0.36, L * 0.86, cy - H * 0.5, L * 0.6, cy - H * 0.5);
          g.bezierCurveTo(L * 0.3, cy - H * 0.48, L * 0.1, cy - H * 0.3, 0, cy - H * 0.22);
          g.lineTo(0, cy + H * 0.2);
          g.bezierCurveTo(L * 0.1, cy + H * 0.34, L * 0.3, cy + H * 0.46, L * 0.6, cy + H * 0.46);
          g.bezierCurveTo(L * 0.86, cy + H * 0.46, L * 0.98, cy + H * 0.34, L, cy + H * 0.12);
          g.closePath();
        };
        shape();
        flatBody(g, L, cy, H, '#a77d40', '#d3ab63', '#ebd6a2');
        shape();
        g.save();
        g.clip();
        g.fillStyle = '#4c3424';
        for (let i = 0; i < 5; i++) {
          const x = L * (0.08 + i * 0.18);
          g.beginPath();
          g.ellipse(x, cy - H * 0.36, L * 0.055, H * 0.48, 0.12, 0, TAU);
          g.fill();
        }
        g.fillStyle = '#b38c52';
        for (let i = 0; i < 26; i++) {
          g.beginPath();
          g.arc(L * (0.05 + ((i * 37) % 90) / 100), cy + H * (((i * 53) % 40) / 100 - 0.1), 0.9, 0, TAU);
          g.fill();
        }
        g.restore();
        eye(g, L * 0.88, cy - H * 0.16, 1.9);
      },
      tailArt(g, w, h) {
        fin(g, [w, h / 2 - 2, w * 0.5, h * 0.25, 0, 0, w * 0.45, h * 0.5, 0, h, w * 0.5, h * 0.75, w, h / 2 + 2], 'rgba(205, 170, 105, 0.75)', 'rgba(60, 40, 20, 0.45)');
      },
    },
    {
      // a small jewel-blue fish with slanted coral stripes
      name: 'gem',
      display: 'Draguljasta ciklida',
      count: 1,
      len: 34,
      h: 17,
      padL: 8,
      padR: 2,
      padY: 12,
      tail: { w: 14, h: 15 },
      speed: 40,
      agility: 1.8,
      band: [0.3, 0.75],
      amp: 1.5,
      beat: 2.2,
      tailAmp: 0.34,
      pectoral: { x: 0.64, y: 0.16, w: 7, h: 5, color: 'rgba(150, 200, 255, 0.4)' },
      body(g, L, cy, H) {
        fin(g, [L * 0.66, cy - H * 0.42, L * 0.35, cy - H * 0.95, -L * 0.08, cy - H * 0.3, L * 0.2, cy - H * 0.25, L * 0.04, cy - H * 0.12], 'rgba(70, 130, 230, 0.65)', 'rgba(240, 100, 70, 0.5)');
        fin(g, [L * 0.62, cy + H * 0.42, L * 0.32, cy + H * 0.92, -L * 0.08, cy + H * 0.3, L * 0.2, cy + H * 0.25, L * 0.04, cy + H * 0.12], 'rgba(230, 90, 70, 0.6)', 'rgba(90, 150, 240, 0.4)');
        bodyPath(g, L, cy, H, H * 0.2, 0.55);
        flatBody(g, L, cy, H, '#2b5bb0', '#4884de', '#8cb6ee');
        bodyPath(g, L, cy, H, H * 0.2, 0.55);
        g.save();
        g.clip();
        g.strokeStyle = '#ec6448';
        g.lineWidth = 2.2;
        for (let i = 0; i < 7; i++) {
          const x = L * (0.08 + i * 0.12);
          g.beginPath();
          g.moveTo(x + 4, cy - H * 0.6);
          g.lineTo(x - 3, cy + H * 0.6);
          g.stroke();
        }
        g.restore();
        gill(g, L * 0.76, cy, H);
        eye(g, L * 0.86, cy - H * 0.06, 2.4);
      },
      tailArt(g, w, h) {
        fin(g, [w, h / 2 - 2, w * 0.5, h * 0.1, 0, h * 0.25, w * 0.05, h * 0.5, 0, h * 0.75, w * 0.5, h * 0.9, w, h / 2 + 2], 'rgba(80, 140, 235, 0.7)', 'rgba(244, 110, 80, 0.55)');
      },
    },
    {
      // slim and quick, golden with blue stripes; arrives after 3 days of feeding
      name: 'danio',
      display: 'Zebrica',
      unlock: 3,
      count: 3,
      len: 30,
      h: 8.5,
      padL: 3,
      padR: 2,
      padY: 6,
      tail: { w: 10, h: 11 },
      speed: 70,
      agility: 2.8,
      band: [0.12, 0.5],
      amp: 1,
      beat: 3.4,
      tailAmp: 0.4,
      school: 'danio',
      body(g, L, cy, H) {
        fin(g, [L * 0.5, cy - H * 0.44, L * 0.42, cy - H * 0.95, L * 0.33, cy - H * 0.42], 'rgba(233, 214, 150, 0.6)');
        fin(g, [L * 0.44, cy + H * 0.4, L * 0.34, cy + H * 0.9, L * 0.22, cy + H * 0.34], 'rgba(233, 214, 150, 0.55)');
        bodyPath(g, L, cy, H, H * 0.18, 0.4);
        flatBody(g, L, cy, H, '#a89a5a', '#e9d48a', '#f5edd4');
        bodyPath(g, L, cy, H, H * 0.18, 0.4);
        g.save();
        g.clip();
        g.fillStyle = '#3d5fa8';
        for (const y of [-0.3, -0.06, 0.18]) {
          g.beginPath();
          g.moveTo(0, cy + H * y);
          g.quadraticCurveTo(L * 0.5, cy + H * (y - 0.06), L * 0.84, cy + H * (y + 0.02));
          g.lineTo(L * 0.84, cy + H * (y + 0.13));
          g.quadraticCurveTo(L * 0.5, cy + H * (y + 0.06), 0, cy + H * (y + 0.12));
          g.closePath();
          g.fill();
        }
        g.restore();
        eye(g, L * 0.86, cy - H * 0.1, 2.1);
      },
      tailArt(g, w, h) {
        fin(g, [w, h / 2 - 1.2, w * 0.4, h * 0.3, 0, 0, w * 0.4, h * 0.45, 0, h, w * 0.4, h * 0.7, w, h / 2 + 1.2], 'rgba(233, 214, 150, 0.7)', '#3d5fa8');
      },
    },
    {
      // a round little puffer with big eyes that hovers and turns; arrives after 5 days
      name: 'puffer',
      display: 'Mala napuhača',
      unlock: 5,
      count: 1,
      len: 30,
      h: 22,
      padL: 4,
      padR: 3,
      padY: 10,
      tail: { w: 10, h: 12 },
      speed: 24,
      agility: 2.4,
      band: [0.35, 0.8],
      amp: 0.6,
      beat: 2.8,
      tailAmp: 0.5,
      pectoral: { x: 0.64, y: 0.06, w: 7, h: 6, color: 'rgba(236, 240, 196, 0.75)' },
      body(g, L, cy, H) {
        fin(g, [L * 0.3, cy - H * 0.38, L * 0.2, cy - H * 0.74, L * 0.1, cy - H * 0.28], 'rgba(214, 214, 150, 0.8)');
        fin(g, [L * 0.3, cy + H * 0.36, L * 0.2, cy + H * 0.72, L * 0.1, cy + H * 0.26], 'rgba(214, 214, 150, 0.75)');
        const shape = () => {
          g.beginPath();
          g.moveTo(L, cy + H * 0.06);
          g.bezierCurveTo(L, cy - H * 0.55, L * 0.42, cy - H * 0.62, L * 0.16, cy - H * 0.3);
          g.bezierCurveTo(L * 0.05, cy - H * 0.18, 0, cy - H * 0.08, 0, cy);
          g.bezierCurveTo(0, cy + H * 0.08, L * 0.05, cy + H * 0.2, L * 0.16, cy + H * 0.32);
          g.bezierCurveTo(L * 0.42, cy + H * 0.6, L, cy + H * 0.55, L, cy + H * 0.06);
          g.closePath();
        };
        shape();
        flatBody(g, L, cy, H, '#8e9c3e', '#c6d064', '#f3f1da');
        shape();
        g.save();
        g.clip();
        g.fillStyle = '#56622a';
        for (const [x, y, r] of [[0.3, -0.3, 1.8], [0.45, -0.38, 2], [0.6, -0.34, 1.7], [0.38, -0.16, 1.5], [0.53, -0.2, 1.8], [0.24, -0.12, 1.4], [0.68, -0.22, 1.3]]) {
          g.beginPath();
          g.arc(L * x, cy + H * y, r, 0, TAU);
          g.fill();
        }
        g.restore();
        eye(g, L * 0.78, cy - H * 0.14, 3.7);
        g.strokeStyle = '#6a6a3a';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(L * 0.97, cy + H * 0.12);
        g.lineTo(L * 0.92, cy + H * 0.14);
        g.stroke();
      },
      tailArt(g, w, h) {
        fin(g, [w, h / 2 - 2, w * 0.4, h * 0.1, 0, h * 0.3, w * 0.1, h * 0.5, 0, h * 0.7, w * 0.4, h * 0.9, w, h / 2 + 2], 'rgba(200, 205, 120, 0.8)');
      },
    },
  ];

  // small fish bend in fewer slices: fewer draws, and it doesn't show
  for (const sp of SPECIES) sp.slices = sp.len < 32 ? 3 : sp.len < 50 ? 4 : 5;

  NNApps.register({
    id: 'aquarium',
    mount(el, ctx) {
      const sound = ctx.sound;
      let W = 0;
      let H = 0;
      let dpr = 1;
      let L = null;

      const fit = ctx.kit.fitCanvas(el, (w, h) => {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        L = build(w, h);
        onLayout();
        if (!raf && !document.hidden) start();
      });
      const g = fit.ctx;


      // ---------------------------------------------------------- build --

      function sandY(x, lay) {
        return lay.sand + 10 * lay.s * Math.sin(x * 0.006 / lay.s + 1.2) + 5 * lay.s * Math.sin(x * 0.017 / lay.s + 2.5);
      }

      function build(w, h) {
        const s = Math.min(w / 1024, h / 600);
        const lay = { s, w, h, sand: h - 96 * s, surface: 26 * s };
        lay.bg = paintBackground(w, h, lay);
        lay.caustic = paintCaustic();
        lay.pattern = g.createPattern(lay.caustic, 'repeat');
        // the caustics fall on the sand, short of its shaded far edge
        const clip = new Path2D();
        clip.moveTo(0, h);
        for (let x = 0; x <= w; x += 8) clip.lineTo(x, sandY(x, lay) + 16 * s);
        clip.lineTo(w, h);
        clip.closePath();
        lay.causticClip = clip;
        lay.surfaceBand = paintSurface(s, true);
        lay.surfaceLine = paintSurface(s, false);
        lay.flakes = paintFlakes();
        lay.leaf = paintLeaf(false);
        lay.redLeaf = paintLeaf(true);
        lay.fishArt = SPECIES.map((sp) => paintFish(sp));
        lay.plants = makePlants(lay);
        lay.airX = w * 0.82;
        lay.airY = sandY(w * 0.82, lay) - 4 * s;
        lay.castle = paintCastle(s);
        lay.wood = paintWood(s);
        lay.chest = paintChest(s);
        lay.snail = paintSnail(s * 1.15, false);
        lay.snailTucked = paintSnail(s * 1.15, true);
        return lay;
      }

      /** Water in flat bands, far hills, the sand, pebbles, rocks and tufts: painted once. */
      function paintBackground(w, h, lay) {
        const c = canvas(w * dpr, h * dpr);
        const g2 = c.getContext('2d');
        g2.scale(dpr, dpr);
        const s = lay.s;
        const r = rng(3);
        // the water darkens with depth, in flat bands with gently wavy edges
        const bands = ['#2b8c9d', '#247f94', '#1e7189', '#18637e', '#135572', '#0f4866'];
        g2.fillStyle = bands[0];
        g2.fillRect(0, 0, w, h);
        for (let i = 1; i < bands.length; i++) {
          const y0 = lay.surface + (lay.sand - lay.surface) * Math.pow(i / bands.length, 0.85);
          g2.beginPath();
          g2.moveTo(0, h);
          for (let x = 0; x <= w; x += 8) g2.lineTo(x, y0 + 7 * s * Math.sin((x * 0.004) / s + i * 1.7) + 3 * s * Math.sin((x * 0.013) / s + i * 2.9));
          g2.lineTo(w, h);
          g2.closePath();
          g2.fillStyle = bands[i];
          g2.fill();
        }

        // far away: low hills and a meadow of plants, one muted tone each
        g2.fillStyle = '#17596a';
        g2.beginPath();
        g2.moveTo(0, lay.sand + 20 * s);
        for (let x = 0; x <= w; x += 10) g2.lineTo(x, lay.sand - 40 * s - (30 + 26 * Math.sin((x * 0.007) / s + 0.5) + 18 * Math.sin((x * 0.019) / s)) * s);
        g2.lineTo(w, lay.sand + 20 * s);
        g2.closePath();
        g2.fill();
        g2.strokeStyle = '#1d6670';
        g2.lineCap = 'round';
        for (let i = 0; i < 70; i++) {
          const x = r() * w;
          const len = (40 + r() * 120) * s;
          const y0 = lay.sand - 10 * s;
          g2.lineWidth = (2 + r() * 3) * s;
          g2.beginPath();
          g2.moveTo(x, y0);
          g2.quadraticCurveTo(x + (r() - 0.5) * 30 * s, y0 - len * 0.6, x + (r() - 0.5) * 40 * s, y0 - len);
          g2.stroke();
        }

        // the sand: a shaded far edge, a lit middle and a warm front, all crisp
        const sandPath = (off) => {
          g2.beginPath();
          g2.moveTo(0, h);
          for (let x = 0; x <= w; x += 8) g2.lineTo(x, sandY(x, lay) + off);
          g2.lineTo(w, h);
          g2.closePath();
        };
        sandPath(0);
        g2.fillStyle = '#7f9585';
        g2.fill();
        sandPath(9 * s);
        g2.fillStyle = '#aaa283';
        g2.fill();
        g2.save();
        g2.clip();
        g2.beginPath();
        g2.moveTo(0, h);
        for (let x = 0; x <= w; x += 8) g2.lineTo(x, lay.sand + 36 * s + 8 * s * Math.sin((x * 0.005) / s + 4) + 4 * s * Math.sin((x * 0.014) / s + 1));
        g2.lineTo(w, h);
        g2.closePath();
        g2.fillStyle = '#c1b38a';
        g2.fill();
        // grains
        for (let i = 0; i < 900; i++) {
          const x = r() * w;
          const y = lay.sand + r() * (h - lay.sand);
          g2.fillStyle = r() < 0.55 ? '#d5c89e' : '#8f8668';
          const sz = (1 + r() * 1.2) * s;
          g2.fillRect(x, y, sz, sz);
        }
        // ripples
        g2.strokeStyle = '#cfc199';
        g2.lineWidth = 1.6 * s;
        g2.lineCap = 'round';
        for (let i = 0; i < 22; i++) {
          const y = lay.sand + 14 * s + r() * (h - lay.sand);
          const x = r() * w;
          g2.beginPath();
          g2.moveTo(x - 50 * s, y);
          g2.quadraticCurveTo(x, y - 4 * s, x + 50 * s, y);
          g2.stroke();
        }
        g2.restore();

        // pebbles
        for (let i = 0; i < 46; i++) {
          const x = r() * w;
          const y = sandY(x, lay) + (8 + r() * (h - lay.sand - 10 * s));
          const rr = (2.5 + r() * 6) * s * (0.6 + (y - lay.sand) / (h - lay.sand));
          stone(g2, r, x, y, rr * 1.4, rr, `hsl(${20 + r() * 30}, ${8 + r() * 14}%, ${38 + r() * 26}%)`);
        }
        // rocks: one big on the left, one on the right hiding the air stone
        rock(g2, r, w * 0.13, sandY(w * 0.13, lay) + 14 * s, 118 * s, 74 * s, [86, 100, 104], s);
        rock(g2, r, w * 0.07, sandY(w * 0.07, lay) + 22 * s, 60 * s, 34 * s, [96, 104, 100], s);
        rock(g2, r, w * 0.84, sandY(w * 0.84, lay) + 16 * s, 84 * s, 46 * s, [92, 98, 96], s);
        rock(g2, r, w * 0.53, sandY(w * 0.53, lay) + 26 * s, 34 * s, 16 * s, [110, 106, 96], s);
        // little tufts of carpet plants on the sand
        const tuft = ['#3f7a3c', '#4c8a43', '#5a9a4a', '#356b37'];
        for (let i = 0; i < 26; i++) {
          const x = r() * w;
          const y = sandY(x, lay) + (6 + r() * 30) * s;
          const n = 6 + Math.floor(r() * 8);
          for (let k = 0; k < n; k++) {
            g2.strokeStyle = tuft[Math.floor(r() * tuft.length)];
            g2.lineWidth = (1 + r()) * s;
            g2.beginPath();
            const bx = x + (r() - 0.5) * 16 * s;
            g2.moveTo(bx, y);
            g2.quadraticCurveTo(bx + (r() - 0.5) * 6 * s, y - 6 * s, bx + (r() - 0.5) * 10 * s, y - (6 + r() * 8) * s);
            g2.stroke();
          }
        }
        return c;
      }

      function stone(g2, r, x, y, rx, ry, fill) {
        g2.fillStyle = 'rgba(40, 50, 40, 0.28)';
        g2.beginPath();
        g2.ellipse(x + rx * 0.15, y + ry * 0.6, rx * 1.05, ry * 0.45, 0, 0, TAU);
        g2.fill();
        g2.fillStyle = fill;
        g2.beginPath();
        g2.ellipse(x, y, rx, ry, (r() - 0.5) * 0.5, 0, TAU);
        g2.fill();
        g2.fillStyle = 'rgba(255, 255, 240, 0.2)';
        g2.beginPath();
        g2.ellipse(x - rx * 0.25, y - ry * 0.35, rx * 0.45, ry * 0.3, 0, 0, TAU);
        g2.fill();
      }

      /** A rounded rock in three flat tones: lit top, body, shaded side, with moss. */
      function rock(g2, r, x, y, rx, ry, rgb, s) {
        g2.fillStyle = 'rgba(20, 40, 44, 0.32)';
        g2.beginPath();
        g2.ellipse(x + rx * 0.1, y + ry * 0.12, rx * 1.15, ry * 0.32, 0, 0, TAU);
        g2.fill();
        const pts = [];
        const n = 11;
        for (let i = 0; i < n; i++) {
          const a = Math.PI + (i / (n - 1)) * Math.PI;
          const k = 0.85 + r() * 0.25;
          pts.push(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k * (0.9 + 0.2 * Math.sin(a * 3)));
        }
        g2.beginPath();
        g2.moveTo(x - rx, y + ry * 0.1);
        for (let i = 0; i < pts.length - 2; i += 2) g2.quadraticCurveTo(pts[i], pts[i + 1], (pts[i] + pts[i + 2]) / 2, (pts[i + 1] + pts[i + 3]) / 2);
        g2.lineTo(x + rx, y + ry * 0.1);
        g2.closePath();
        const col = (k) => `rgb(${Math.min(255, rgb[0] * k) | 0}, ${Math.min(255, rgb[1] * k) | 0}, ${Math.min(255, rgb[2] * k) | 0})`;
        g2.fillStyle = col(1);
        g2.fill();
        g2.save();
        g2.clip();
        // the lit top, a crisp facet
        g2.fillStyle = col(1.32);
        g2.beginPath();
        g2.moveTo(x - rx * 1.2, y - ry * 0.18);
        g2.quadraticCurveTo(x - rx * 0.2, y - ry * 0.5, x + rx * 0.5, y - ry * 1.3);
        g2.lineTo(x - rx * 1.2, y - ry * 1.4);
        g2.closePath();
        g2.fill();
        // the far side in shade
        g2.fillStyle = col(0.74);
        g2.beginPath();
        g2.moveTo(x + rx * 0.36, y + ry * 0.3);
        g2.quadraticCurveTo(x + rx * 0.56, y - ry * 0.4, x + rx * 0.42, y - ry * 1.3);
        g2.lineTo(x + rx * 1.2, y - ry * 1.3);
        g2.lineTo(x + rx * 1.2, y + ry * 0.3);
        g2.closePath();
        g2.fill();
        // moss on top
        const moss = ['#4f7a45', '#5e8b4d', '#41693d'];
        for (let i = 0; i < rx * 1.4; i++) {
          const a = Math.PI * (1.15 + r() * 0.7);
          const q = Math.sqrt(r());
          g2.fillStyle = moss[Math.floor(r() * moss.length)];
          g2.beginPath();
          g2.arc(x + Math.cos(a) * rx * 0.85 * q, y + Math.sin(a) * ry * (0.7 + 0.3 * q), (0.8 + r() * 1.4) * s, 0, TAU);
          g2.fill();
        }
        g2.restore();
      }

      /** A tileable net of crisp caustic lines (wrapped Voronoi edges). */
      function paintCaustic() {
        const N = CAUSTIC;
        const c = canvas(N, N);
        const g2 = c.getContext('2d');
        const img = g2.createImageData(N, N);
        const d = img.data;
        const r = rng(17);
        const G = 5;
        const cell = N / G;
        const sx = [];
        const sy = [];
        for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
          sx.push((i + 0.15 + r() * 0.7) * cell);
          sy.push((j + 0.15 + r() * 0.7) * cell);
        }
        for (let y = 0; y < N; y++) {
          for (let x = 0; x < N; x++) {
            let f1 = 1e9;
            let f2 = 1e9;
            for (let k = 0; k < sx.length; k++) {
              let dx = Math.abs(x - sx[k]);
              let dy = Math.abs(y - sy[k]);
              if (dx > N / 2) dx = N - dx;
              if (dy > N / 2) dy = N - dy;
              const dd = Math.sqrt(dx * dx + dy * dy);
              if (dd < f1) {
                f2 = f1;
                f1 = dd;
              } else if (dd < f2) f2 = dd;
            }
            // a line about four pixels wide with a one-pixel edge
            const v = clamp((4.6 - (f2 - f1)) / 1.2, 0, 1);
            const o = (y * N + x) * 4;
            d[o] = 236;
            d[o + 1] = 246;
            d[o + 2] = 216;
            d[o + 3] = v * 255;
          }
        }
        g2.putImageData(img, 0, 0);
        return c;
      }

      /** The underside of the surface, tileable across: a bright band with a wavy edge, or one thin line. */
      function paintSurface(s, band) {
        const w = 512;
        const h = Math.round(30 * s);
        const c = canvas(w * dpr, h * dpr);
        const g2 = c.getContext('2d');
        g2.scale(dpr, dpr);
        const k = TAU / w;
        g2.beginPath();
        if (band) {
          g2.moveTo(0, 0);
          for (let x = 0; x <= w; x += 4) g2.lineTo(x, h * 0.42 + 3.2 * s * Math.sin(x * k * 3) + 1.6 * s * Math.sin(x * k * 7 + 1));
          g2.lineTo(w, 0);
          g2.closePath();
          g2.fillStyle = '#62c2c9';
          g2.fill();
        } else {
          for (let x = 0; x <= w; x += 4) {
            const y = h * 0.68 + 2.6 * s * Math.sin(x * k * 2 + 2) + 1.2 * s * Math.sin(x * k * 5);
            if (x === 0) g2.moveTo(x, y);
            else g2.lineTo(x, y);
          }
          g2.strokeStyle = '#4fb0bd';
          g2.lineWidth = 1.6 * s;
          g2.stroke();
        }
        return { c, w, h };
      }

      function paintFlakes() {
        const r = rng(31);
        const colors = ['#e0773a', '#c99a4a', '#8fae4a', '#d4553a'];
        return colors.map((col) => {
          const c = canvas(12, 12);
          const g2 = c.getContext('2d');
          g2.fillStyle = col;
          g2.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * TAU;
            const q = 3 + r() * 2.5;
            const x = 6 + Math.cos(a) * q;
            const y = 6 + Math.sin(a) * q * 0.75;
            if (k === 0) g2.moveTo(x, y);
            else g2.lineTo(x, y);
          }
          g2.closePath();
          g2.fill();
          g2.fillStyle = 'rgba(255, 255, 255, 0.25)';
          g2.fillRect(4, 4, 2, 1.5);
          return c;
        });
      }

      /** A sword-plant leaf (or a small rounded red leaf), base at the left. */
      function paintLeaf(red) {
        const w = red ? 22 : 100;
        const h = red ? 12 : 28;
        const c = canvas(w * dpr, h * dpr);
        const g2 = c.getContext('2d');
        g2.scale(dpr, dpr);
        const cy = h / 2;
        g2.beginPath();
        g2.moveTo(0, cy);
        if (red) {
          g2.bezierCurveTo(w * 0.3, cy - h * 0.55, w * 0.85, cy - h * 0.5, w, cy);
          g2.bezierCurveTo(w * 0.85, cy + h * 0.5, w * 0.3, cy + h * 0.55, 0, cy);
        } else {
          g2.bezierCurveTo(w * 0.25, cy - h * 0.1, w * 0.4, cy - h * 0.5, w * 0.7, cy - h * 0.42);
          g2.quadraticCurveTo(w * 0.92, cy - h * 0.3, w, cy);
          g2.quadraticCurveTo(w * 0.9, cy + h * 0.32, w * 0.68, cy + h * 0.44);
          g2.bezierCurveTo(w * 0.4, cy + h * 0.5, w * 0.25, cy + h * 0.1, 0, cy);
        }
        g2.closePath();
        g2.fillStyle = red ? '#d27a5e' : '#58a26c';
        g2.fill();
        g2.save();
        g2.clip();
        // the lower half in shade, split crisply at the midrib
        g2.fillStyle = red ? '#a84c40' : '#2f7552';
        g2.beginPath();
        g2.moveTo(0, cy);
        g2.quadraticCurveTo(w * 0.5, cy - h * 0.04, w, cy);
        g2.lineTo(w, h);
        g2.lineTo(0, h);
        g2.closePath();
        g2.fill();
        g2.strokeStyle = red ? '#e8a586' : '#a2d494';
        g2.lineWidth = red ? 0.8 : 1.2;
        g2.beginPath();
        g2.moveTo(0, cy);
        g2.quadraticCurveTo(w * 0.5, cy - h * 0.04, w, cy);
        g2.stroke();
        if (!red) {
          g2.lineWidth = 0.7;
          for (let i = 1; i < 8; i++) {
            const x = w * (0.12 + i * 0.1);
            g2.strokeStyle = '#7dba82';
            g2.beginPath();
            g2.moveTo(x, cy);
            g2.quadraticCurveTo(x + w * 0.05, cy - h * 0.2, x + w * 0.1, cy - h * 0.36);
            g2.stroke();
            g2.strokeStyle = '#3f8660';
            g2.beginPath();
            g2.moveTo(x, cy);
            g2.quadraticCurveTo(x + w * 0.05, cy + h * 0.2, x + w * 0.1, cy + h * 0.36);
            g2.stroke();
          }
        }
        g2.restore();
        return { c, w, h };
      }

      // ------------------------------------------------- decorations art --

      /** Draws into a sprite sized for this screen; draw() works in design units. */
      function sprite(dw, dh, scale, draw) {
        const c = canvas(dw * scale * dpr, dh * scale * dpr);
        const g2 = c.getContext('2d');
        g2.scale(scale * dpr, scale * dpr);
        draw(g2);
        return { c, w: dw * scale, h: dh * scale };
      }

      /** A small sand-coloured castle: a keep and two towers, flat with a shaded side. */
      function paintCastle(s) {
        return sprite(100, 112, s, (g2) => {
          const merlons = (x0, x1, y, n, fill) => {
            g2.fillStyle = fill;
            const w = (x1 - x0) / (n * 2 - 1);
            for (let i = 0; i < n; i++) g2.fillRect(x0 + i * w * 2, y, w, 8);
          };
          // towers
          g2.fillStyle = '#c3b192';
          g2.fillRect(6, 52, 24, 60);
          merlons(6, 30, 45, 3, '#c3b192');
          g2.fillStyle = '#a8977a';
          g2.fillRect(70, 52, 24, 60);
          merlons(70, 94, 45, 3, '#a8977a');
          // the keep, its right side in shade
          g2.fillStyle = '#d3c2a3';
          g2.fillRect(26, 34, 48, 78);
          merlons(26, 74, 26, 4, '#d3c2a3');
          g2.fillStyle = '#b9a787';
          g2.fillRect(60, 34, 14, 78);
          g2.fillRect(66, 26, 8, 8);
          // stone joints
          g2.fillStyle = '#ad9b7c';
          for (const [x, y, w] of [[30, 46, 14], [48, 58, 10], [32, 72, 12], [50, 96, 8], [10, 64, 10], [14, 88, 12], [74, 76, 12], [78, 98, 10], [28, 104, 10]]) g2.fillRect(x, y, w, 2);
          // door and windows
          g2.fillStyle = '#26383a';
          g2.beginPath();
          g2.moveTo(41, 112);
          g2.lineTo(41, 92);
          g2.arc(50, 92, 9, Math.PI, 0);
          g2.lineTo(59, 112);
          g2.closePath();
          g2.fill();
          for (const [x, y] of [[47, 48], [15, 66], [79, 66]]) {
            g2.beginPath();
            g2.moveTo(x, y + 12);
            g2.lineTo(x, y + 3);
            g2.arc(x + 3, y + 3, 3, Math.PI, 0);
            g2.lineTo(x + 6, y + 12);
            g2.closePath();
            g2.fill();
          }
          // a little moss at the foot
          g2.fillStyle = '#5d8a4c';
          for (const [x, y, r] of [[8, 108, 3], [13, 110, 2.4], [34, 109, 2.6], [64, 110, 3], [72, 108, 2.2], [90, 109, 2.8], [86, 111, 2]]) {
            g2.beginPath();
            g2.arc(x, y, r, 0, TAU);
            g2.fill();
          }
        });
      }

      /** A forked piece of driftwood lying on the sand. */
      function paintWood(s) {
        return sprite(160, 64, s, (g2) => {
          const shape = new Path2D('M4 52C30 42 70 46 108 40C122 32 130 16 138 6L147 10C140 24 135 33 130 41C140 41 150 40 157 45L155 55C122 55 82 59 42 61C24 62 10 61 4 57Z');
          g2.fillStyle = '#7a5236';
          g2.fill(shape);
          g2.save();
          g2.clip(shape);
          // the lit top
          g2.fillStyle = '#9c6f4a';
          g2.fill(new Path2D('M0 0H160V44C120 46 80 50 40 54C20 55 8 54 0 52Z M140 0L134 30L124 36L132 0Z'));
          // grain
          g2.strokeStyle = '#5f3e27';
          g2.lineWidth = 1.4;
          g2.beginPath();
          g2.moveTo(10, 55);
          g2.bezierCurveTo(50, 50, 90, 52, 150, 48);
          g2.moveTo(30, 58);
          g2.bezierCurveTo(60, 55, 100, 56, 140, 52);
          g2.moveTo(118, 38);
          g2.bezierCurveTo(126, 30, 132, 20, 140, 10);
          g2.stroke();
          g2.fillStyle = '#5a3a24';
          g2.beginPath();
          g2.ellipse(72, 50, 6, 3, -0.1, 0, TAU);
          g2.fill();
          g2.fillStyle = '#8a6040';
          g2.beginPath();
          g2.ellipse(72, 50, 3, 1.4, -0.1, 0, TAU);
          g2.fill();
          g2.restore();
          // pale sawn end
          g2.fillStyle = '#c29a6e';
          g2.beginPath();
          g2.ellipse(156, 50, 3, 5, 0.1, 0, TAU);
          g2.fill();
        });
      }

      /** A treasure chest: the box, and its lid as a second sprite that swings open. */
      function paintChest(s) {
        const box = sprite(64, 30, s, (g2) => {
          g2.fillStyle = '#8a5a32';
          g2.beginPath();
          g2.roundRect(0, 0, 64, 30, 3);
          g2.fill();
          g2.fillStyle = '#6e4526';
          g2.fillRect(0, 10, 64, 2);
          g2.fillRect(0, 20, 64, 2);
          g2.fillStyle = '#e0b04a';
          g2.fillRect(8, 0, 5, 30);
          g2.fillRect(51, 0, 5, 30);
          g2.fillRect(27, 2, 10, 12);
          g2.fillStyle = '#3a2414';
          g2.beginPath();
          g2.arc(32, 7, 2, 0, TAU);
          g2.fill();
          g2.fillRect(31, 7, 2, 5);
        });
        const lid = sprite(64, 22, s, (g2) => {
          g2.fillStyle = '#95623a';
          g2.beginPath();
          g2.moveTo(0, 22);
          g2.lineTo(0, 10);
          g2.quadraticCurveTo(0, 0, 12, 0);
          g2.lineTo(52, 0);
          g2.quadraticCurveTo(64, 0, 64, 10);
          g2.lineTo(64, 22);
          g2.closePath();
          g2.fill();
          g2.fillStyle = '#b07848';
          g2.fillRect(14, 3, 36, 4);
          g2.fillStyle = '#e0b04a';
          g2.fillRect(8, 0.5, 5, 21.5);
          g2.fillRect(51, 0.5, 5, 21.5);
          g2.fillStyle = '#6e4526';
          g2.fillRect(0, 19, 64, 3);
        });
        return { box, lid };
      }

      /** A snail seen from the side, and the same snail tucked into its shell. */
      function paintSnail(s, tucked) {
        return sprite(42, 28, s, (g2) => {
          if (!tucked) {
            g2.fillStyle = '#d8c39a';
            g2.beginPath();
            g2.moveTo(2, 23);
            g2.quadraticCurveTo(2, 19, 8, 19);
            g2.lineTo(31, 19);
            g2.quadraticCurveTo(38, 17, 41, 23);
            g2.quadraticCurveTo(39, 27, 31, 27);
            g2.lineTo(6, 27);
            g2.quadraticCurveTo(2, 27, 2, 23);
            g2.closePath();
            g2.fill();
            g2.beginPath();
            g2.arc(35, 18, 5, 0, TAU);
            g2.fill();
            g2.strokeStyle = '#c4ab80';
            g2.lineWidth = 1.6;
            g2.lineCap = 'round';
            g2.beginPath();
            g2.moveTo(34, 14);
            g2.lineTo(32, 5);
            g2.moveTo(37, 14);
            g2.lineTo(40, 6);
            g2.stroke();
            g2.fillStyle = '#4a3a2c';
            g2.beginPath();
            g2.arc(32, 5, 1.7, 0, TAU);
            g2.arc(40, 6, 1.7, 0, TAU);
            g2.fill();
          } else {
            g2.fillStyle = '#c9b48a';
            g2.beginPath();
            g2.ellipse(18, 25, 10, 2.5, 0, 0, TAU);
            g2.fill();
          }
          g2.fillStyle = '#b0643a';
          g2.beginPath();
          g2.arc(17, 13, 11, 0, TAU);
          g2.fill();
          g2.fillStyle = '#d4894f';
          g2.beginPath();
          g2.arc(16, 13, 7.5, 0, TAU);
          g2.fill();
          g2.fillStyle = '#b0643a';
          g2.beginPath();
          g2.arc(15, 13.5, 4.2, 0, TAU);
          g2.fill();
          g2.strokeStyle = '#7a3e22';
          g2.lineWidth = 1.2;
          g2.beginPath();
          for (let th = 0; th <= TAU * 2.2; th += 0.2) {
            const r = 1 + th * 0.72;
            const x = 15 + Math.cos(th) * r;
            const y = 13.5 + Math.sin(th) * r;
            if (th === 0) g2.moveTo(x, y);
            else g2.lineTo(x, y);
          }
          g2.stroke();
        });
      }

      function paintFish(sp) {
        const bw = sp.len + sp.padL + sp.padR;
        const bh = sp.h + sp.padY * 2;
        const body = canvas(bw * dpr, bh * dpr);
        const g2 = body.getContext('2d');
        g2.scale(dpr, dpr);
        g2.translate(sp.padL, 0);
        sp.body(g2, sp.len, bh / 2, sp.h);
        const tail = canvas(sp.tail.w * dpr, sp.tail.h * dpr);
        const tg = tail.getContext('2d');
        tg.scale(dpr, dpr);
        sp.tailArt(tg, sp.tail.w, sp.tail.h);
        let pec = null;
        if (sp.pectoral) {
          const P = sp.pectoral;
          pec = canvas(P.w * dpr, P.h * dpr);
          const pg = pec.getContext('2d');
          pg.scale(dpr, dpr);
          pg.fillStyle = P.color;
          pg.beginPath();
          pg.moveTo(P.w, P.h * 0.3);
          pg.quadraticCurveTo(P.w * 0.3, -P.h * 0.1, 0, P.h * 0.5);
          pg.quadraticCurveTo(P.w * 0.3, P.h * 1.1, P.w, P.h * 0.7);
          pg.closePath();
          pg.fill();
        }
        return { body, bw, bh, tail, pec };
      }

      function makePlants(lay) {
        const r = rng(41);
        const s = lay.s;
        const w = lay.w;
        const blades = [];
        const clump = (cx, n, lenMin, lenMax, width, hues, front) => {
          for (let i = 0; i < n; i++) {
            const x = cx + (r() - 0.5) * 46 * s;
            blades.push({
              x,
              y: sandY(x, lay) + (4 + r() * 8) * s,
              len: (lenMin + r() * (lenMax - lenMin)) * s,
              w: width * (0.7 + r() * 0.5) * s,
              lean: (r() - 0.5) * 0.5,
              bend: (r() - 0.5) * 0.12,
              phase: r() * TAU,
              speed: 0.45 + r() * 0.3,
              amp: 0.35 + r() * 0.3,
              color: hues[Math.floor(r() * hues.length)],
              front,
            });
          }
        };
        const back = ['#2f7d5c', '#357f55', '#2a6f58', '#3b8a5a', '#2d6b50'];
        const front = ['#24563f', '#1f4c3a', '#2a5e44'];
        clump(w * 0.06, 6, 160, 280, 7, back, false);
        clump(w * 0.2, 11, 190, 340, 7, back, false);
        clump(w * 0.36, 8, 150, 270, 6, back, false);
        clump(w * 0.64, 10, 200, 350, 7, back, false);
        clump(w * 0.8, 6, 140, 240, 6, back, false);
        clump(w * 0.93, 11, 210, 370, 7, back, false);
        clump(w * 0.02, 5, 300, 420, 9, front, true);
        clump(w * 0.99, 4, 280, 400, 9, front, true);
        clump(w * 0.6, 3, 110, 170, 8, front, true);
        // sword plants: rosettes of broad leaves
        const swords = [];
        for (const [fx, size] of [[0.3, 1], [0.74, 0.85]]) {
          const x = w * fx;
          const y = sandY(x, lay) + 6 * s;
          const leaves = [];
          const n = 11;
          for (let i = 0; i < n; i++) {
            const u = i / (n - 1);
            leaves.push({
              a: -Math.PI / 2 + (u - 0.5) * 2.5 + (r() - 0.5) * 0.2,
              len: (0.7 + r() * 0.5) * (1 - Math.abs(u - 0.5) * 0.7) * size * 1.15,
              phase: r() * TAU,
            });
          }
          swords.push({ x, y, leaves });
        }
        // red stems with pairs of round leaves
        const stems = [];
        for (let i = 0; i < 6; i++) {
          const x = w * 0.47 + (r() - 0.5) * 60 * s;
          stems.push({ x, y: sandY(x, lay) + 6 * s, len: (130 + r() * 110) * s, phase: r() * TAU, lean: (r() - 0.5) * 0.3, nodes: 8 + Math.floor(r() * 4) });
        }
        return { blades, swords, stems };
      }

      // ---------------------------------------------------------- tank --

      const store = ctx.store;
      const FONT = ctx.palette.font;
      const SP = {};
      for (const sp of SPECIES) SP[sp.name] = sp;
      const DECO_HOME = { wood: 0.25, chest: 0.4, castle: 0.62 };
      const num = (v, d) => (Number.isFinite(v) ? v : d);
      let t = 0;

      /** Days since 1970 in local time, so a new day starts at midnight. */
      const dayNumber = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);

      function shuffle(list) {
        const a = list.slice();
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = a[i];
          a[i] = a[j];
          a[j] = tmp;
        }
        return a;
      }

      function freshTank() {
        const names = shuffle(NAMES);
        const day = dayNumber();
        const recs = [];
        for (const sp of SPECIES) {
          if (sp.unlock) continue;
          for (let i = 0; i < sp.count; i++) {
            recs.push({ id: recs.length, sp: sp.name, name: names[recs.length % names.length], born: day, growth: 0.3 + Math.random() * 0.4, hunger: 0.45, mealsDay: 0, meals: 0 });
          }
        }
        return { v: 1, seen: Date.now(), fish: recs, nextId: recs.length, streak: 0, lastFedDay: 0, algae: null, deco: { ...DECO_HOME }, pearls: 0, visits: 0 };
      }

      /** The saved tank, checked field by field: anything odd falls back to a default. */
      function loadTank() {
        const st = store.get('tank', null);
        if (!st || st.v !== 1 || !Array.isArray(st.fish)) return freshTank();
        const day = dayNumber();
        const recs = st.fish
          .filter((r) => r && SP[r.sp] && typeof r.name === 'string' && r.name)
          .map((r, i) => ({
            id: num(r.id, i),
            sp: r.sp,
            name: r.name.slice(0, 20),
            born: num(r.born, day),
            growth: clamp(num(r.growth, 0.5), 0, 1),
            hunger: clamp(num(r.hunger, 0.5), 0, 1),
            mealsDay: num(r.mealsDay, 0),
            meals: num(r.meals, 0),
          }));
        if (!recs.length) return freshTank();
        const deco = {};
        for (const k in DECO_HOME) deco[k] = clamp(num(st.deco && st.deco[k], DECO_HOME[k]), 0.05, 0.95);
        let nextId = num(st.nextId, 0);
        for (const r of recs) nextId = Math.max(nextId, r.id + 1);
        return {
          v: 1,
          seen: num(st.seen, Date.now()),
          fish: recs,
          nextId,
          streak: num(st.streak, 0),
          lastFedDay: num(st.lastFedDay, 0),
          algae: st.algae && typeof st.algae.d === 'string' ? st.algae : null,
          deco,
          pearls: num(st.pearls, 0),
          visits: num(st.visits, 0),
        };
      }

      const tank = loadTank();
      tank.visits++;
      // while nobody was looking, the fish got hungrier (and the algae grew, below)
      const awayHours = clamp((Date.now() - tank.seen) / 3600000, 0, 24 * 60);
      for (const rec of tank.fish) rec.hunger = clamp(rec.hunger + awayHours / HUNGER_HOURS, 0, 1);
      let dirty = true;
      let lastSave = 0;

      function save() {
        tank.seen = Date.now();
        tank.algae = encodeAlgae();
        store.set('tank', tank);
        dirty = false;
        lastSave = t;
      }

      /** Free names for new fish or the rename buttons, never one already in the tank. */
      function freeNames(n, except) {
        const used = new Set(tank.fish.map((r) => r.name));
        if (except) used.add(except);
        const pool = shuffle(NAMES.filter((x) => !used.has(x)));
        while (pool.length < n) pool.push(NAMES[Math.floor(Math.random() * NAMES.length)]);
        return pool.slice(0, n);
      }

      // ------------------------------------------------- day and night --

      let dl = 1; // daylight, 0 at night to 1 by day
      let dlAt = -99;

      function daylight() {
        const dbg = window.__nnDebug;
        const d = new Date();
        const h = dbg && Number.isFinite(dbg.hour) ? dbg.hour : d.getHours() + d.getMinutes() / 60;
        if (h >= 7 && h < 20) return 1;
        if (h >= 22.5 || h < 5.5) return 0;
        return h < 7 ? (h - 5.5) / 1.5 : 1 - (h - 20) / 2.5;
      }

      // --------------------------------------------------------- algae --

      // Algae grows on the front glass, a little each day, faster near the
      // edges and where uneaten food rots. A finger (or the snail) wipes it.
      let AC = 0;
      let AR = 0;
      let algae = null;
      let algaeKey = null;
      let algaeRate = null;
      let algaeCanvas = null;
      let ag = null;
      let algaeTick = 0;
      const ALGAE_DOTS = 7;

      const hash = (i, j) => {
        const v = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
        return v - Math.floor(v);
      };

      function setupAlgae() {
        const cols = Math.ceil(W / CELL);
        const rows = Math.ceil(H / CELL);
        const old = algae;
        const oc = AC;
        const or = AR;
        AC = cols;
        AR = rows;
        algae = new Float32Array(cols * rows);
        algaeKey = new Uint8Array(cols * rows);
        algaeRate = new Float32Array(cols * rows);
        for (let i = 0; i < algae.length; i++) {
          const cx = ((i % cols) + 0.5) * CELL;
          const cy = (Math.floor(i / cols) + 0.5) * CELL;
          const edge = Math.max(0, 1 - Math.min(cx, W - cx, H - cy) / 220);
          algaeRate[i] = (0.05 + 0.08 * hash(i, 9)) * (1 + 1.4 * edge) * (cy < 120 ? 0.5 : 1);
        }
        if (old) {
          // the screen changed size: carry the nearest values over
          for (let i = 0; i < algae.length; i++) {
            const c = Math.min(oc - 1, Math.floor(((i % cols) * oc) / cols));
            const r = Math.min(or - 1, Math.floor((Math.floor(i / cols) * or) / rows));
            algae[i] = old[r * oc + c];
          }
        } else if (tank.algae && tank.algae.c === cols && tank.algae.r === rows && tank.algae.d.length === cols * rows) {
          const days = awayHours / 24;
          for (let i = 0; i < algae.length; i++) algae[i] = Math.min(1, (parseInt(tank.algae.d[i], 36) / 35 || 0) + algaeRate[i] * days);
        } else {
          // a first few patches in the lower corners, so there is something to wipe
          for (let i = 0; i < algae.length; i++) {
            const cx = ((i % cols) + 0.5) * CELL;
            const cy = (Math.floor(i / cols) + 0.5) * CELL;
            const d = Math.min(Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy) * 1.3);
            algae[i] = clamp(0.62 - d / 300, 0, 0.62) * (0.6 + 0.5 * hash(i, 3));
          }
        }
        algaeCanvas = canvas(W * dpr, H * dpr);
        ag = algaeCanvas.getContext('2d');
        ag.scale(dpr, dpr);
        for (let i = 0; i < algae.length; i++) {
          algaeKey[i] = Math.round(algae[i] * 20);
          paintCell(i);
        }
      }

      /** One cell of algae: a few round spots, more and bigger as it thickens. */
      function paintCell(i) {
        const x0 = (i % AC) * CELL;
        const y0 = Math.floor(i / AC) * CELL;
        ag.clearRect(x0, y0, CELL, CELL);
        const a = algaeKey[i] / 20;
        if (a < 0.04) return;
        for (let j = 0; j < ALGAE_DOTS; j++) {
          const thr = j / ALGAE_DOTS;
          if (a <= thr) break;
          const k = Math.min(1, (a - thr) * ALGAE_DOTS * 0.6 + 0.4);
          const r = (3 + 4 * hash(i, j + 20)) * k;
          ag.fillStyle = j % 3 === 0 ? 'rgba(92, 143, 62, 0.5)' : 'rgba(122, 166, 74, 0.42)';
          ag.beginPath();
          ag.arc(x0 + 7 + hash(i, j) * (CELL - 14), y0 + 7 + hash(i, j + 40) * (CELL - 14), r, 0, TAU);
          ag.fill();
        }
      }

      function setAlgae(i, v) {
        v = clamp(v, 0, 1);
        algae[i] = v;
        const key = Math.round(v * 20);
        if (key !== algaeKey[i]) {
          algaeKey[i] = key;
          paintCell(i);
        }
      }

      function algaeCover() {
        let sum = 0;
        for (let i = 0; i < algae.length; i++) sum += algae[i];
        return sum / algae.length;
      }

      function encodeAlgae() {
        if (!algae) return tank.algae;
        let d = '';
        for (let i = 0; i < algae.length; i++) d += Math.round(algae[i] * 35).toString(36);
        return { c: AC, r: AR, d };
      }

      /** Food left to rot on the sand feeds the algae on the glass nearby. */
      function addAlgaeNear(x, amount) {
        const c = Math.floor(x / CELL);
        for (let dc = -1; dc <= 1; dc++) {
          for (let dr = 1; dr <= 3; dr++) {
            const cc = c + dc;
            const rr = AR - dr;
            if (cc < 0 || cc >= AC || rr < 0) continue;
            const i = rr * AC + cc;
            setAlgae(i, algae[i] + amount * (dc ? 0.6 : 1) * (dr === 3 ? 0.5 : 1));
          }
        }
        dirty = true;
      }

      let squeakAt = 0;
      let wipedCover = 0;

      /** Wipes the glass along a finger's path. */
      function wipeLine(x0, y0, x1, y1) {
        const R = 30 * L.s;
        const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (R * 0.5)));
        let removed = 0;
        for (let k = 1; k <= steps; k++) {
          const x = x0 + ((x1 - x0) * k) / steps;
          const y = y0 + ((y1 - y0) * k) / steps;
          const c0 = Math.max(0, Math.floor((x - R) / CELL));
          const c1 = Math.min(AC - 1, Math.floor((x + R) / CELL));
          const r0 = Math.max(0, Math.floor((y - R) / CELL));
          const r1 = Math.min(AR - 1, Math.floor((y + R) / CELL));
          for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
              if (Math.hypot((c + 0.5) * CELL - x, (r + 0.5) * CELL - y) > R + CELL * 0.35) continue;
              const i = r * AC + c;
              if (algae[i] > 0.02) {
                removed += algae[i];
                setAlgae(i, 0);
              }
            }
          }
        }
        if (removed > 0) {
          dirty = true;
          const now = performance.now();
          if (now - squeakAt > 110) {
            squeakAt = now;
            sfx(() => sound.noise({ dur: 0.06, vol: 0.035, type: 'bandpass', freq: 1700 + Math.random() * 900, q: 3, attack: 0.005, pan: clamp((x1 / W) * 2 - 1, -0.8, 0.8) * 0.5 }));
          }
        }
      }

      // --------------------------------------------------------- snail --

      const snail = { x: 0, y: 0, a: Math.PI, tx: 0, ty: 0, retarget: 0, tuck: 0, phase: 0, placed: false };

      function snailTarget() {
        const s = L.s;
        let best = -1;
        let bestV = 0.08;
        for (let k = 0; k < 40; k++) {
          const i = Math.floor(Math.random() * algae.length);
          const cx = ((i % AC) + 0.5) * CELL;
          const cy = (Math.floor(i / AC) + 0.5) * CELL;
          if (cy < 100 * s || cy > H - 24 * s || cx < 40 * s || cx > W - 40 * s) continue;
          const v = algae[i] - Math.hypot(cx - snail.x, cy - snail.y) / (W * 3);
          if (v > bestV) {
            bestV = v;
            best = i;
          }
        }
        if (best >= 0) {
          snail.tx = ((best % AC) + 0.5) * CELL;
          snail.ty = (Math.floor(best / AC) + 0.5) * CELL;
        } else {
          snail.tx = clamp(snail.x + (Math.random() - 0.5) * 300 * s, 60 * s, W - 60 * s);
          snail.ty = clamp(snail.y + (Math.random() - 0.5) * 160 * s, 110 * s, H - 30 * s);
        }
        snail.retarget = 8 + Math.random() * 6;
      }

      function updateSnail(dt) {
        const s = L.s;
        if (snail.tuck > 0) {
          snail.tuck -= dt;
          return;
        }
        snail.retarget -= dt;
        const dx = snail.tx - snail.x;
        const dy = snail.ty - snail.y;
        if (Math.hypot(dx, dy) < 6 * s || snail.retarget <= 0) snailTarget();
        let da = Math.atan2(dy, dx) - snail.a;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        snail.a += clamp(da, -dt * 0.8, dt * 0.8);
        snail.phase += dt * 3;
        // a little busier at night
        const v = (dl < 0.4 ? 9 : 6) * s * (0.8 + 0.2 * Math.sin(snail.phase));
        snail.x = clamp(snail.x + Math.cos(snail.a) * v * dt, 40 * s, W - 40 * s);
        snail.y = clamp(snail.y + Math.sin(snail.a) * v * dt, 96 * s, H - 20 * s);
        // and it grazes the glass as it goes
        const c = Math.floor(snail.x / CELL);
        const r = Math.floor(snail.y / CELL);
        if (c >= 0 && c < AC && r >= 0 && r < AR) {
          const i = r * AC + c;
          if (algae[i] > 0) setAlgae(i, algae[i] - dt * 0.05);
        }
      }

      function drawSnail() {
        const S = snail.tuck > 0 ? L.snailTucked : L.snail;
        const flip = Math.cos(snail.a) < 0 ? -1 : 1;
        // facing right in the sprite: turned along its path, mirrored when heading left
        const ang = flip > 0 ? snail.a : snail.a - Math.PI;
        const c = Math.cos(ang);
        const sn = Math.sin(ang);
        const st = snail.tuck > 0 ? 1 : 1 + 0.05 * Math.sin(snail.phase);
        g.setTransform(dpr * c * flip * st, dpr * sn * flip * st, -dpr * sn, dpr * c, dpr * snail.x, dpr * snail.y);
        g.drawImage(S.c, -S.w / 2, -S.h * 0.75, S.w, S.h);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      // ------------------------------------------- decorations and chest --

      const decos = [
        { kind: 'wood', x: 0, lift: 0, wob: 0 },
        { kind: 'chest', x: 0, lift: 0, wob: 0 },
        { kind: 'castle', x: 0, lift: 0, wob: 0 },
      ];
      const SINK = { wood: 12, chest: 8, castle: 10 };
      const chest = { open: 0, openT: 0, auto: 45 + Math.random() * 45 };
      let round = null; // the bubbles from one opening of the chest
      let roundId = 0;

      const decoArt = (d) => (d.kind === 'chest' ? L.chest.box : L[d.kind]);
      const decoBase = (d) => sandY(d.x, L) + SINK[d.kind] * L.s - d.lift * 14 * L.s;

      function decoAt(x, y) {
        const m = 8 * L.s;
        for (let i = decos.length - 1; i >= 0; i--) {
          const d = decos[i];
          const A = decoArt(d);
          const y1 = decoBase(d);
          const y0 = y1 - A.h - (d.kind === 'chest' ? L.chest.lid.h : 0);
          if (x > d.x - A.w / 2 - m && x < d.x + A.w / 2 + m && y > y0 - m && y < y1 + m) return d;
        }
        return null;
      }

      function openChest(byHand) {
        const d = decos[1];
        d.wob = 0.6;
        if (chest.openT > 0 || round) return;
        chest.openT = 6.5;
        const total = byHand ? 8 : 5;
        round = { id: ++roundId, total, popped: 0, missed: 0, spawn: total, next: 0.4 };
        sfx(() => {
          sound.tone({ freq: 180, glide: 130, dur: 0.32, vol: 0.05, type: 'triangle', echo: 0.1 });
          sound.arp([0, 2, 4], { root: 72, gap: 0.09, vol: 0.07, dur: 0.6, when: 0.15 });
        });
      }

      /** Every bubble from the chest popped before it reached the top: a pearl. */
      function resolveRound() {
        if (!round || round.popped + round.missed < round.total) return;
        if (round.popped === round.total) {
          tank.pearls++;
          dirty = true;
          banner('Biser!', `${tank.pearls} ${tank.pearls % 10 === 1 && tank.pearls % 100 !== 11 ? 'biser' : 'bisera'} u škrinji`);
          sfx(() => sound.arp([2, 4, 5, 7, 9], { root: 72, gap: 0.08, vol: 0.1, dur: 0.9 }));
          chest.openT = Math.max(chest.openT, 3);
        }
        round = null;
      }

      function updateChest(dt) {
        const s = L.s;
        chest.openT = Math.max(0, chest.openT - dt);
        chest.open += ((chest.openT > 0 ? 1 : 0) - chest.open) * Math.min(1, dt * 4);
        chest.auto -= dt;
        if (chest.auto <= 0) {
          chest.auto = 80 + Math.random() * 80;
          if (!round && !press) openChest(false);
        }
        if (round && round.spawn > 0 && chest.open > 0.6) {
          round.next -= dt;
          if (round.next <= 0) {
            const d = decos[1];
            const r = (4 + Math.random() * 3.5) * s;
            spawnBubble(d.x + (Math.random() - 0.5) * 30 * s, decoBase(d) - L.chest.box.h - 6 * s, r, 2);
            round.spawn--;
            round.next = 0.2 + Math.random() * 0.2;
            sfx(() => sound.tone({ freq: 300 + Math.random() * 200, glide: 600, dur: 0.06, vol: 0.025, type: 'sine', echo: 0.1, pan: 0 }));
          }
        }
      }

      function drawChest() {
        const s = L.s;
        const B = L.chest.box;
        const Ld = L.chest.lid;
        const k = chest.open;
        const top = -B.h;
        if (k > 0.02) {
          // inside: dark, with coins and the pearls found so far
          g.fillStyle = '#3a2414';
          g.fillRect(-B.w / 2 + 3 * s, top - 7 * s * k, B.w - 6 * s, 9 * s * k + 2 * s);
          g.fillStyle = '#f0c850';
          for (let i = 0; i < 6; i++) {
            g.beginPath();
            g.ellipse(-B.w / 2 + (10 + i * 8.6) * s, top - 1.5 * s * k, 4.6 * s, 2.3 * s, 0, 0, TAU);
            g.fill();
          }
          g.fillStyle = '#f4f1e6';
          const n = Math.min(tank.pearls, 7);
          for (let i = 0; i < n; i++) {
            g.beginPath();
            g.arc(-B.w / 2 + (13 + i * 6.4) * s, top - 4.5 * s * k, 2.8 * s, 0, TAU);
            g.fill();
          }
        }
        g.drawImage(B.c, -B.w / 2, top, B.w, B.h);
        // the lid swings up on its left hinge
        g.save();
        g.translate(-B.w / 2 + s, top + s);
        g.rotate(-1.15 * k);
        g.drawImage(Ld.c, -s, -Ld.h, Ld.w, Ld.h);
        g.restore();
      }

      function drawDecos(dt) {
        const s = L.s;
        for (let i = 0; i < decos.length; i++) {
          const d = decos[i];
          d.wob *= Math.exp(-dt * 3);
          if (!(press && press.deco === d && press.moved)) d.lift = Math.max(0, d.lift - dt * 5);
          const A = decoArt(d);
          const base = decoBase(d);
          g.fillStyle = 'rgba(40, 52, 44, 0.22)';
          g.beginPath();
          g.ellipse(d.x, sandY(d.x, L) + SINK[d.kind] * s * 0.6, A.w * (0.52 - d.lift * 0.1), 5 * s, 0, 0, TAU);
          g.fill();
          const rot = 0.05 * d.wob * Math.sin(t * 16);
          const c = Math.cos(rot);
          const sn = Math.sin(rot);
          g.setTransform(dpr * c, dpr * sn, -dpr * sn, dpr * c, dpr * d.x, dpr * base);
          if (d.kind === 'chest') drawChest();
          else g.drawImage(A.c, -A.w / 2, -A.h, A.w, A.h);
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }

      function tapDeco(d) {
        const s = L.s;
        d.wob = 0.7;
        const base = decoBase(d);
        if (d.kind === 'castle') {
          // a few bubbles out of the windows
          spawnBubble(d.x - 32 * s, base - 40 * s, 2 * s, 1);
          spawnBubble(d.x + 34 * s, base - 40 * s, 1.6 * s, 1);
          spawnBubble(d.x, base - 58 * s, 2.4 * s, 1);
        } else {
          spawnBubble(d.x + 20 * s, base - 30 * s, 1.8 * s, 1);
          spawnBubble(d.x - 14 * s, base - 20 * s, 1.4 * s, 1);
        }
        sfx(() => sound.noise({ dur: 0.12, vol: 0.05, type: 'lowpass', freq: 400, q: 0.8, attack: 0.004 }));
      }

      function settleDeco(d) {
        tank.deco[d.kind] = d.x / W;
        dirty = true;
        const s = L.s;
        spawnBubble(d.x - 20 * s, decoBase(d) - 6 * s, 1.5 * s, 1);
        spawnBubble(d.x + 24 * s, decoBase(d) - 4 * s, 1.2 * s, 1);
        sfx(() => sound.noise({ dur: 0.16, vol: 0.06, type: 'lowpass', freq: 300, q: 0.7, attack: 0.004 }));
      }

      // ---------------------------------------------------------- fish --

      const fish = [];
      const order = []; // the same fish, far ones first, for drawing
      const schools = {};

      function bandY(sp) {
        const top = L.surface + 50 * L.s;
        const bottom = L.sand - 40 * L.s;
        return top + (bottom - top) * (sp.band[0] + Math.random() * (sp.band[1] - sp.band[0]));
      }

      function newSchoolTarget(S) {
        const m = 120 * L.s;
        S.tx = clamp(S.x + (Math.random() - 0.5) * W, m, W - m);
        S.ty = dl < 0.4 ? L.sand - (60 + Math.random() * 80) * L.s : bandY(S.sp);
        S.dwell = 0;
      }

      function makeSchool(name) {
        const S = { sp: SP[name], x: W * (0.3 + Math.random() * 0.4), y: 0, vx: 20, vy: 0, tx: 0, ty: 0, dwell: 0, seed: Math.random() * 100, resting: false };
        S.y = bandY(S.sp);
        newSchoolTarget(S);
        schools[name] = S;
      }

      function newTarget(f) {
        const sp = f.sp;
        const s = L.s;
        const m = 70 * s;
        const night = dl < 0.4;
        f.dwell = 0;
        f.peck = false;
        if (sp.bottom) {
          f.tx = m + Math.random() * (W - 2 * m);
          f.ty = sandY(f.tx, L) - 8 * s;
          f.tz = 1;
          f.restLen = night ? 6 + Math.random() * 8 : 2 + Math.random() * 5;
          return;
        }
        if (night) {
          // settle by the plants for the night
          const blades = L.plants.blades;
          const B = blades[Math.floor(Math.random() * blades.length)];
          f.tx = clamp(B.x + (Math.random() - 0.5) * 70 * s, m, W - m);
          f.ty = clamp(sandY(f.tx, L) - (60 + Math.random() * 110) * s, L.surface + 60 * s, L.sand - 50 * s);
          f.tz = 0.8 + Math.random() * 0.15;
          f.restLen = 8 + Math.random() * 12;
          return;
        }
        f.tx = clamp(f.x + (Math.random() - 0.5) * W * 0.8, m, W - m);
        const hungry = f.rec.hunger > 0.65;
        if (hungry && Math.random() < 0.35) {
          // hungry: up to the surface to look for food, near the glass
          f.ty = L.surface + (34 + Math.random() * 10) * s;
          f.peck = true;
          f.tz = 1;
        } else {
          f.ty = bandY(sp);
          if (hungry) f.ty -= (f.ty - L.surface) * 0.3;
          f.tz = hungry ? 0.95 + Math.random() * 0.05 : 0.78 + Math.random() * 0.22;
        }
        f.restLen = 1 + Math.random() * 4;
      }

      function spawnFish(rec, entering) {
        const sp = SP[rec.sp];
        const s = L.s;
        const r = Math.random;
        const f = {
          sp,
          rec,
          art: L.fishArt[SPECIES.indexOf(sp)],
          x: entering ? -40 * s : 80 * s + r() * (W - 160 * s),
          y: 0,
          z: sp.bottom ? 1 : 0.8 + r() * 0.2,
          vx: entering ? sp.speed * s : (r() < 0.5 ? -1 : 1) * sp.speed * s * 0.5,
          vy: 0,
          tx: 0,
          ty: 0,
          tz: 1,
          face: 1,
          fx: 1,
          pitch: 0,
          phase: r() * TAU,
          seed: r() * 100,
          dwell: 0,
          restLen: 2,
          food: null,
          chaseT: 0,
          ignore: null,
          ignoreUntil: 0,
          gulp: 0,
          grow: 0.85 + 0.3 * rec.growth,
          ox: (r() - 0.5) * 80 * s,
          oy: (r() - 0.5) * 40 * s,
          ax: 0,
          ay: 0,
          still: 0,
          resting: false,
          peck: false,
          kicks: 0,
        };
        f.y = sp.bottom ? sandY(Math.max(0, f.x), L) - 8 * s : bandY(sp);
        f.face = f.vx > 0 ? 1 : -1;
        f.fx = f.face;
        f.ax = f.x;
        f.ay = f.y;
        if (sp.school && !schools[sp.school]) makeSchool(sp.school);
        newTarget(f);
        fish.push(f);
        order.push(f);
        return f;
      }

      function makeFish() {
        fish.length = 0;
        order.length = 0;
        for (const k in schools) delete schools[k];
        for (const rec of tank.fish) spawnFish(rec, false);
      }

      function steerSchool(S, dt) {
        const s = L.s;
        const dx = S.tx - S.x;
        const dy = S.ty - S.y;
        const d = Math.hypot(dx, dy) || 1;
        S.resting = false;
        if (d < 30 * s) {
          S.dwell += dt;
          S.resting = true;
          if (S.dwell > (dl < 0.4 ? 6 : 1.5)) newSchoolTarget(S);
        }
        const v = 40 * s * (0.75 + 0.35 * noise(t * 0.2 + S.seed)) * (0.45 + 0.55 * dl);
        const k = Math.min(1, d / (80 * s));
        const wob = noise(t * 0.3 + S.seed) * 0.6;
        const c = Math.cos(wob);
        const sn = Math.sin(wob);
        const ux = dx / d;
        const uy = dy / d;
        S.vx += ((ux * c - uy * sn) * v * k - S.vx) * Math.min(1, dt * 1.2);
        S.vy += ((ux * sn + uy * c) * v * k - S.vy) * Math.min(1, dt * 1.2);
        S.x += S.vx * dt;
        S.y += S.vy * dt;
        if (!Number.isFinite(S.x + S.y + S.vx + S.vy)) {
          S.x = W / 2;
          S.y = bandY(S.sp);
          S.vx = 0;
          S.vy = 0;
          newSchoolTarget(S);
        }
      }

      /** Can this fish's mouth get to the flake? Mid-water fish don't reach the sand. */
      function reachable(f, k) {
        const s = L.s;
        const sp = f.sp;
        if (k.x < 34 * s || k.x > W - 34 * s) return false;
        if (sp.bottom) return k.y > L.sand - 60 * s;
        const scale = f.z * f.grow;
        const lowest = sandY(k.x, L) - (sp.h * 0.8 * scale + 14) * s + biteOf(f) * 0.7;
        return k.y < lowest && k.y > L.surface + 10 * s;
      }

      /** How close the mouth must come to a flake to take it. */
      function biteOf(f) {
        const s = L.s;
        return Math.max(f.sp.bottom ? 14 * s : 10 * s, f.sp.h * 0.45 * s * f.z * f.grow);
      }

      function nearestFlake(f) {
        let best = null;
        let bestD = (f.sp.bottom ? 260 : 330) * L.s * (0.6 + 0.8 * f.rec.hunger);
        for (let i = 0; i < MAX_FLAKES; i++) {
          const k = flakes[i];
          if (!k.on || k.age < 0.25) continue;
          if (k === f.ignore && t < f.ignoreUntil) continue;
          if (!reachable(f, k)) continue;
          const d = Math.hypot(k.x - f.x, k.y - f.y);
          if (d < bestD) {
            bestD = d;
            best = k;
          }
        }
        return best;
      }

      function giveUp(f) {
        if (f.food && f.food.on) {
          f.ignore = f.food;
          f.ignoreUntil = t + 8;
        }
        f.food = null;
        f.chaseT = 0;
      }

      function updateFish(f, dt) {
        const sp = f.sp;
        const s = L.s;
        const rec = f.rec;
        const scale = f.z * f.grow;
        const mouthOff = sp.len * 0.5 * s * scale;
        f.resting = false;
        rec.hunger = Math.min(1, rec.hunger + dt / (HUNGER_HOURS * 3600));
        let tx;
        let ty;
        let speed = sp.speed * s * f.z * (0.55 + 0.45 * dl) * (1 + 0.15 * rec.hunger);
        let arrive = 50 * s;
        // let go of a flake that is gone, out of reach, or taking too long
        if (f.food && (!f.food.on || !reachable(f, f.food) || f.chaseT > 6)) giveUp(f);
        if (!f.food) {
          f.food = nearestFlake(f);
          f.chaseT = 0;
        }
        if (f.food) {
          f.chaseT += dt;
          // steer the mouth, not the middle of the fish, onto the flake
          tx = f.food.x - f.face * mouthOff;
          ty = f.food.y;
          speed = sp.speed * s * f.z * (rec.hunger < 0.1 ? 1.3 : 1.9);
          arrive = 8 * s;
        } else if (sp.school) {
          const S = schools[sp.school];
          const hx = S.vx >= 0 ? 1 : -1;
          tx = S.x + f.ox * hx;
          ty = S.y + f.oy;
          speed *= 1.1;
          arrive = 40 * s;
          f.resting = S.resting;
        } else {
          tx = f.tx;
          ty = f.ty;
          if (Math.hypot(tx - f.x, ty - f.y) < 30 * s) {
            // hover a while (a deliberate rest), then move on
            if (f.dwell === 0 && f.peck) ripple(f.x + f.face * mouthOff, L.surface + 6 * s);
            f.dwell += dt;
            f.resting = true;
            if (f.dwell > f.restLen) newTarget(f);
          }
        }
        // swim towards it on a gently curving path
        const dx = tx - f.x;
        const dy = ty - f.y;
        const d = Math.hypot(dx, dy) || 1;
        const wob = f.food ? 0 : noise(t * 0.35 + f.seed) * 0.7;
        const c = Math.cos(wob);
        const sn = Math.sin(wob);
        const ux = dx / d;
        const uy = dy / d;
        const v = speed * Math.min(1, d / arrive) * (0.75 + 0.3 * noise(t * 0.25 + f.seed * 2));
        let desX = (ux * c - uy * sn) * v;
        let desY = (ux * sn + uy * c) * v;
        if (sp.bottom) desY *= 0.5;
        // backing up to line the mouth up with a flake: slowly, without turning round
        if (f.food && desX * f.face < 0) desX *= 0.35;
        // slower while turning round
        const turning = 1 - 0.6 * (1 - Math.abs(f.fx));
        const k = Math.min(1, dt * sp.agility * (f.food ? 1.8 : 1));
        f.vx += (desX * turning - f.vx) * k;
        f.vy += (desY - f.vy) * k;
        // keep a little space from the others
        for (let i = 0; i < fish.length; i++) {
          const o = fish[i];
          if (o === f) continue;
          const ex = f.x - o.x;
          const ey = f.y - o.y;
          const rr = (sp.len + o.sp.len) * 0.45 * s;
          const d2 = ex * ex + ey * ey;
          if (d2 < rr * rr && d2 > 0.01) {
            const dd = Math.sqrt(d2);
            const push = ((rr - dd) / rr) * 40 * s * dt;
            f.vx += (ex / dd) * push;
            f.vy += (ey / dd) * push * 0.6;
          }
        }
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        // soft walls
        const m = 30 * s;
        const top = L.surface + 30 * s;
        const floor = sandY(clamp(f.x, 0, W), L) - (sp.bottom ? (f.food ? 1 : 6) : sp.h * 0.8 * scale + 14) * s;
        if (f.x < m) f.vx += (m - f.x) * 2 * dt;
        if (f.x > W - m) f.vx -= (f.x - (W - m)) * 2 * dt;
        if (f.y < top) f.vy += (top - f.y) * 2 * dt;
        if (f.y > floor) {
          f.y = floor;
          if (f.vy > 0) f.vy = 0;
        }
        f.z += (f.tz - f.z) * Math.min(1, dt * 0.15);
        // facing and pitch
        const vmag = Math.hypot(f.vx, f.vy);
        if (f.food) {
          // chasing: face the flake, and turn only when it is clearly behind
          if ((f.food.x - f.x) * f.face < -6 * s) f.face = -f.face;
        } else if (f.vx > 4 * s && f.face < 0) f.face = 1;
        else if (f.vx < -4 * s && f.face > 0) f.face = -1;
        const step = dt * 2.4;
        f.fx = f.fx < f.face ? Math.min(f.face, f.fx + step) : Math.max(f.face, f.fx - step);
        const wantPitch = clamp(Math.atan2(f.vy, Math.abs(f.vx) + 6 * s), sp.bottom ? -0.15 : -0.5, sp.bottom ? 0.15 : 0.5);
        f.pitch += (wantPitch - f.pitch) * Math.min(1, dt * 3);
        f.phase += dt * TAU * (sp.beat * 0.45 + (vmag / (sp.len * s)) * 0.9 + (1 - Math.abs(f.fx)) * 1.2);
        f.gulp = Math.max(0, f.gulp - dt * 5);
        // a bite, measured at the mouth as it is drawn
        if (f.food) {
          const th = f.pitch * f.fx;
          const reach = Math.sin((f.fx * Math.PI) / 2) * mouthOff;
          const mx = f.x + Math.cos(th) * reach;
          const my = f.y + Math.sin(th) * reach;
          if (Math.hypot(f.food.x - mx, f.food.y - my) < biteOf(f)) eat(f, f.food, mx, my);
        }
        // never frozen: a fish that has hardly moved for 2 s without meaning to rest swims on
        if (f.resting || f.gulp > 0 || Math.hypot(f.x - f.ax, f.y - f.ay) > 8 * s) {
          f.ax = f.x;
          f.ay = f.y;
          f.still = 0;
        } else {
          f.still += dt;
          if (f.still > 2) {
            giveUp(f);
            if (!sp.school) newTarget(f);
            f.vx += (f.x < W / 2 ? 1 : -1) * sp.speed * s * 0.6;
            f.vy += (f.y > L.sand - 120 * s ? -1 : 1) * sp.speed * s * 0.2;
            f.still = 0;
            f.ax = f.x;
            f.ay = f.y;
            f.kicks++;
          }
        }
        // and never broken: a bad number puts the fish back in open water
        if (!Number.isFinite(f.x + f.y + f.vx + f.vy + f.z + f.pitch + f.phase + f.fx)) {
          f.x = W / 2;
          f.y = bandY(sp);
          f.vx = 0;
          f.vy = 0;
          f.z = 0.9;
          f.fx = f.face = 1;
          f.pitch = 0;
          f.phase = 0;
          f.food = null;
          newTarget(f);
        }
      }

      function eat(f, k, mx, my) {
        const s = L.s;
        k.on = false;
        f.food = null;
        f.chaseT = 0;
        f.gulp = 1;
        spawnBubble(mx, my - 3 * s, 1.6 * s, 1);
        if (Math.random() < 0.6) spawnBubble(mx + 2 * s, my - 6 * s, 1.1 * s, 1);
        sfx(() => {
          const pan = clamp((mx / W) * 2 - 1, -0.8, 0.8) * 0.6;
          const f0 = 900 + Math.random() * 300;
          sound.tone({ freq: f0, glide: f0 * 1.45, dur: 0.075, vol: 0.06, type: 'sine', echo: 0.15, pan });
        });
        // fuller, and on a day with three meals, a little bigger
        const rec = f.rec;
        const day = dayNumber();
        rec.hunger = Math.max(0, rec.hunger - 0.14);
        if (rec.mealsDay !== day) {
          rec.mealsDay = day;
          rec.meals = 0;
        }
        rec.meals++;
        if (rec.meals === 3) {
          rec.growth = Math.min(1, rec.growth + 0.035);
          f.grow = 0.85 + 0.3 * rec.growth;
        }
        dirty = true;
        noteFeeding();
        if (!f.sp.school) newTarget(f);
      }

      /** The first meal of a day keeps the streak going; a long streak brings a new friend. */
      function noteFeeding() {
        const day = dayNumber();
        if (tank.lastFedDay === day) return;
        tank.streak = tank.lastFedDay === day - 1 ? tank.streak + 1 : 1;
        tank.lastFedDay = day;
        dirty = true;
        for (const sp of SPECIES) {
          if (!sp.unlock || tank.streak < sp.unlock) continue;
          if (tank.fish.some((r) => r.sp === sp.name)) continue;
          newFriends(sp);
          break;
        }
      }

      function newFriends(sp) {
        const s = L.s;
        const names = freeNames(sp.count);
        const recs = names.map((name) => ({ id: tank.nextId++, sp: sp.name, name, born: dayNumber(), growth: 0.15 + Math.random() * 0.2, hunger: 0.5, mealsDay: 0, meals: 0 }));
        recs.forEach((rec, i) => {
          tank.fish.push(rec);
          const f = spawnFish(rec, true);
          f.x -= i * 34 * s;
          f.y = clamp(f.y + (i - 1) * 16 * s, L.surface + 60 * s, L.sand - 60 * s);
        });
        const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} i ${names[names.length - 1]}` : names[0];
        const what = sp.display.toLowerCase();
        banner(names.length > 1 ? 'Stigle su nove ribice' : 'Stigla je nova ribica', `${what}: ${who}. Pozdravi ih!`);
        sfx(() => sound.arp([0, 2, 4, 7, 9], { root: 67, gap: 0.12, vol: 0.12, dur: 0.9 }));
        save();
      }

      // ------------------------------------------ bubbles, flakes, rings --

      const bubbles = [];
      for (let i = 0; i < MAX_BUBBLES; i++) bubbles.push({ on: false, x: 0, y: 0, r: 1, dr: 1, vy: 0, seed: 0, kind: 0, round: 0 });
      const flakes = [];
      for (let i = 0; i < MAX_FLAKES; i++) flakes.push({ on: false, x: 0, y: 0, vy: 0, rot: 0, vr: 0, spr: 0, age: 0, rest: 0, seed: 0 });
      const snow = [];
      for (let i = 0; i < MAX_SNOW; i++) snow.push({ x: Math.random(), y: Math.random(), a: 0.1 + Math.random() * 0.25, size: Math.random() < 0.2 ? 2 : 1, seed: Math.random() * 100 });
      const rings = [];
      for (let i = 0; i < MAX_RINGS; i++) rings.push({ on: false, x: 0, y: 0, r: 0, age: 0, flat: false });

      function spawnBubble(x, y, r, kind) {
        for (let i = 0; i < MAX_BUBBLES; i++) {
          const b = bubbles[i];
          if (b.on) continue;
          b.on = true;
          b.x = x;
          b.y = y;
          b.r = r;
          b.vy = -(20 + r * 8);
          b.seed = Math.random() * 100;
          b.kind = kind;
          b.round = kind === 2 && round ? round.id : 0;
          return;
        }
      }

      function ring(x, y, r, flat) {
        for (let i = 0; i < MAX_RINGS; i++) {
          const R = rings[i];
          if (R.on) continue;
          R.on = true;
          R.x = x;
          R.y = y;
          R.r = r;
          R.age = 0;
          R.flat = flat;
          return;
        }
      }

      /** A hungry fish nosing at the surface leaves a small ring. */
      function ripple(x, y) {
        ring(x, y, 4 * L.s, true);
      }

      /** Pops the bubbles under a finger; true if there were any. */
      function popAt(x, y) {
        const s = L.s;
        let n = 0;
        for (let i = 0; i < MAX_BUBBLES; i++) {
          const b = bubbles[i];
          if (!b.on) continue;
          const reach = b.kind === 2 ? Math.max(28 * s, b.r + 18 * s) : 18 * s;
          if (Math.hypot(b.x - x, b.y - y) > reach) continue;
          b.on = false;
          n++;
          ring(b.x, b.y, b.r, false);
          if (b.kind === 2 && round && b.round === round.id) {
            round.popped++;
            resolveRound();
          }
        }
        if (n) {
          sfx(() => {
            const f0 = 1300 + Math.random() * 600;
            sound.tone({ freq: f0, glide: f0 * 0.6, dur: 0.05, vol: 0.05, type: 'sine', echo: 0.1, pan: clamp((x / W) * 2 - 1, -0.8, 0.8) * 0.5 });
            sound.noise({ dur: 0.02, vol: 0.025, type: 'highpass', freq: 3500, q: 0.7, attack: 0.001 });
          });
        }
        return n > 0;
      }

      function dropFood(x, y) {
        const s = L.s;
        const n = 4 + Math.floor(Math.random() * 3);
        const top = L.surface + 12 * s;
        const yy = clamp(y, top, L.sand - 30 * s);
        // flakes land where the fish can get to them, away from the side walls
        const xx = clamp(x, 60 * s, W - 60 * s);
        for (let j = 0; j < n; j++) {
          for (let i = 0; i < MAX_FLAKES; i++) {
            const k = flakes[i];
            if (k.on) continue;
            k.on = true;
            k.x = xx + (Math.random() - 0.5) * 34 * s;
            k.y = yy + (Math.random() - 0.5) * 18 * s;
            k.vy = (10 + Math.random() * 10) * s;
            k.rot = Math.random() * TAU;
            k.vr = (Math.random() - 0.5) * 2;
            k.spr = Math.floor(Math.random() * L.flakes.length);
            k.age = 0;
            k.rest = 0;
            k.seed = Math.random() * 100;
            break;
          }
        }
        sfx(() => {
          sound.noise({ dur: 0.07, vol: 0.05, type: 'bandpass', freq: 2200, q: 1.2, attack: 0.004, pan: clamp((x / W) * 2 - 1, -0.8, 0.8) * 0.5 });
          sound.tone({ freq: 520, glide: 760, dur: 0.08, vol: 0.03, type: 'sine', echo: 0.1, when: 0.03 });
        });
      }

      // ---------------------------------------------- card, banner, hint --

      let card = null;
      let bannerMsg = null;
      let hintLife = tank.visits <= 3 ? 9 : 0;

      function openCard(f) {
        card = { f, t: 0, life: 15, names: freeNames(4, f.rec.name), chips: [], box: null, side: f.x < W / 2 ? 1 : -1 };
        sfx(() => sound.tone({ freq: 660, glide: 880, dur: 0.08, vol: 0.05, type: 'sine', echo: 0.1 }));
      }

      function banner(title, sub) {
        bannerMsg = { title, sub, t: 0, life: 5.5 };
      }

      function drawCard(dt) {
        const C = card;
        C.t += dt;
        C.life -= dt;
        if (C.life <= 0 || !fish.includes(C.f)) {
          card = null;
          return;
        }
        const f = C.f;
        const rec = f.rec;
        const sp = f.sp;
        const s = L.s;
        const cw = 384 * s;
        const ch = 176 * s;
        const x0 = C.side > 0 ? W - cw - 20 * s : 20 * s;
        const y0 = H - ch - 14 * s;
        const a = Math.max(0, Math.min(1, C.t / 0.2, C.life / 0.3));
        g.globalAlpha = a;
        g.fillStyle = '#f3eee1';
        g.beginPath();
        g.roundRect(x0, y0, cw, ch, 18 * s);
        g.fill();
        // the fish's picture, top right
        const A = f.art;
        const ps = Math.min(1.5, (56 * s) / A.bh, (96 * s) / (A.bw + sp.tail.w));
        const px = x0 + cw - 22 * s - A.bw * ps;
        const py = y0 + 14 * s;
        g.drawImage(A.tail, px + (sp.padL - sp.tail.w + 1) * ps, py + ((A.bh - sp.tail.h) * ps) / 2, sp.tail.w * ps, sp.tail.h * ps);
        g.drawImage(A.body, px, py, A.bw * ps, A.bh * ps);
        g.textAlign = 'left';
        g.textBaseline = 'alphabetic';
        g.fillStyle = '#173a45';
        g.font = `600 ${Math.round(27 * s)}px ${FONT}`;
        g.fillText(rec.name, x0 + 22 * s, y0 + 42 * s);
        g.fillStyle = '#4e6b70';
        g.font = `400 ${Math.round(15 * s)}px ${FONT}`;
        const days = Math.max(1, dayNumber() - rec.born + 1);
        g.fillText(`${sp.display} · ovdje ${days} ${days % 10 === 1 && days % 100 !== 11 ? 'dan' : 'dana'}`, x0 + 22 * s, y0 + 66 * s);
        const label = rec.hunger < 0.25 ? 'Sita' : rec.hunger < 0.6 ? 'Malo gladna' : 'Gladna';
        g.fillText(label, x0 + 22 * s, y0 + 96 * s);
        const pips = Math.round((1 - rec.hunger) * 5);
        for (let i = 0; i < 5; i++) {
          g.fillStyle = i < pips ? '#e58a3a' : '#d9d1bf';
          g.beginPath();
          g.arc(x0 + (98 + i * 16) * s, y0 + 91 * s, 5.5 * s, 0, TAU);
          g.fill();
        }
        g.fillStyle = '#4e6b70';
        g.fillText(rec.growth >= 0.98 ? 'Odrasla' : 'Raste', x0 + 190 * s, y0 + 96 * s);
        // rename with a few names
        g.fillStyle = '#7a8f90';
        g.font = `400 ${Math.round(13 * s)}px ${FONT}`;
        g.fillText('Novo ime', x0 + 22 * s, y0 + 120 * s);
        g.font = `600 ${Math.round(15 * s)}px ${FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const chips = [];
        let cx = x0 + 22 * s;
        const cy = y0 + ch - 48 * s;
        for (const name of C.names) {
          const w = g.measureText(name).width + 26 * s;
          if (cx + w > x0 + cw - 18 * s) break;
          g.fillStyle = '#dbe6e2';
          g.beginPath();
          g.roundRect(cx, cy, w, 34 * s, 17 * s);
          g.fill();
          g.fillStyle = '#1f4a4f';
          g.fillText(name, cx + w / 2, cy + 17.5 * s);
          chips.push({ name, x: cx, y: cy, w, h: 34 * s });
          cx += w + 8 * s;
        }
        g.textAlign = 'left';
        g.textBaseline = 'alphabetic';
        C.chips = chips;
        C.box = { x: x0, y: y0, w: cw, h: ch };
        g.globalAlpha = 1;
      }

      function drawBanner(dt) {
        const B = bannerMsg;
        B.t += dt;
        B.life -= dt;
        if (B.life <= 0) {
          bannerMsg = null;
          return;
        }
        const s = L.s;
        const a = Math.max(0, Math.min(1, B.t / 0.35, B.life / 0.5));
        g.font = `600 ${Math.round(22 * s)}px ${FONT}`;
        const w1 = g.measureText(B.title).width;
        g.font = `400 ${Math.round(15 * s)}px ${FONT}`;
        const w2 = g.measureText(B.sub).width;
        const w = Math.max(w1, w2) + 56 * s;
        const h = 78 * s;
        const x = W / 2 - w / 2;
        const y = 96 * s - (1 - a) * 10 * s;
        g.globalAlpha = a;
        g.fillStyle = '#f3eee1';
        g.beginPath();
        g.roundRect(x, y, w, h, 20 * s);
        g.fill();
        g.textAlign = 'center';
        g.fillStyle = '#173a45';
        g.font = `600 ${Math.round(22 * s)}px ${FONT}`;
        g.fillText(B.title, W / 2, y + 34 * s);
        g.fillStyle = '#4e6b70';
        g.font = `400 ${Math.round(15 * s)}px ${FONT}`;
        g.fillText(B.sub, W / 2, y + 59 * s);
        g.textAlign = 'left';
        g.globalAlpha = 1;
      }

      function drawHint(dt) {
        hintLife -= dt;
        const s = L.s;
        if (card) return; // the card sits where the hint is
        const a = Math.max(0, Math.min(1, (9 - hintLife) / 0.6, hintLife / 0.8));
        g.globalAlpha = a;
        g.textAlign = 'center';
        g.fillStyle = '#24413a';
        g.font = `400 ${Math.round(15 * s)}px ${FONT}`;
        g.fillText('Dodirni vodu za hranu  ·  dodirni ribicu da je upoznaš  ·  prstom obriši staklo', W / 2, H - 18 * s);
        g.textAlign = 'left';
        g.globalAlpha = 1;
      }

      // ---------------------------------------------------------- sound --

      let hum = null;
      let bus = null;
      let brown = null;
      let disposed = false;
      const live = new Set();

      function startHum() {
        if (hum || disposed || sound.muted() || document.hidden) return;
        const ac = sound.context();
        if (!ac) return;
        if (!bus || bus.context !== ac) {
          bus = ac.createGain();
          bus.connect(sound.output());
        }
        if (!brown || brown.sampleRate !== ac.sampleRate) brown = brownBuffer(ac, 5);
        const now = ac.currentTime;
        const src = ac.createBufferSource();
        src.buffer = brown;
        src.loop = true;
        // the deep, soft body of the water
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 200;
        lp.Q.value = 0.7;
        // and a slow swell of moving water a little higher up
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 480;
        bp.Q.value = 0.9;
        const swell = ac.createGain();
        swell.gain.value = 0.12;
        const lfo = ac.createOscillator();
        lfo.frequency.value = 0.07;
        const lfoDepth = ac.createGain();
        lfoDepth.gain.value = 0.08;
        lfo.connect(lfoDepth);
        lfoDepth.connect(swell.gain);
        const lfo2 = ac.createOscillator();
        lfo2.frequency.value = 0.045;
        const lfo2Depth = ac.createGain();
        lfo2Depth.gain.value = 50;
        lfo2.connect(lfo2Depth);
        lfo2Depth.connect(lp.frequency);
        const fade = ac.createGain();
        fade.gain.setValueAtTime(0, now);
        fade.gain.linearRampToValueAtTime(HUM_GAIN, now + 1.6);
        src.connect(lp);
        lp.connect(fade);
        src.connect(bp);
        bp.connect(swell);
        swell.connect(fade);
        fade.connect(bus);
        src.start(now, Math.random() * 4);
        lfo.start(now);
        lfo2.start(now);
        const nodes = [src, lp, bp, swell, lfo, lfoDepth, lfo2, lfo2Depth, fade];
        live.add(src);
        src.onended = () => {
          live.delete(src);
          for (const n of nodes) n.disconnect();
          if (disposed && !live.size && bus) {
            bus.disconnect();
            bus = null;
          }
        };
        hum = { ac, src, lfo, lfo2, fade };
      }

      function stopHum(fast) {
        if (!hum) return;
        const { ac, src, lfo, lfo2, fade } = hum;
        hum = null;
        const now = ac.currentTime;
        const len = fast ? 0.15 : 0.4;
        fade.gain.cancelScheduledValues(now);
        fade.gain.setValueAtTime(fade.gain.value, now);
        fade.gain.linearRampToValueAtTime(0, now + len);
        src.stop(now + len + 0.05);
        lfo.stop(now + len + 0.05);
        lfo2.stop(now + len + 0.05);
      }

      function silence() {
        disposed = true;
        stopHum(true);
        if (bus && !live.size) {
          bus.disconnect();
          bus = null;
        }
      }

      /** A few soft rising bloops, like bubbles leaving the air stone. */
      function bloops() {
        if (sound.muted()) return;
        const n = 1 + Math.floor(Math.random() * 3);
        const pan = 0.45 + (Math.random() - 0.5) * 0.3;
        let when = 0;
        for (let i = 0; i < n; i++) {
          const f0 = 420 + Math.random() * 520;
          sound.tone({ freq: f0, glide: f0 * (1.5 + Math.random() * 0.5), dur: 0.05 + Math.random() * 0.05, vol: 0.022 + Math.random() * 0.025, type: 'sine', echo: 0.12, pan, when });
          when += 0.05 + Math.random() * 0.12;
        }
      }

      /** One ribbon blade: a tapering strip bending in a slow travelling wave. */
      function blade(B) {
        const n = 9;
        const seg = B.len / n;
        let a = -Math.PI / 2 + B.lean * 0.4;
        let x = B.x;
        let y = B.y;
        px[0] = x;
        py[0] = y;
        for (let k = 1; k <= n; k++) {
          const u = k / n;
          a += B.bend + 0.055 * B.amp * u * Math.sin(t * B.speed + B.phase - k * 0.45) + 0.02 * noise(t * 0.2 + B.phase);
          x += Math.cos(a) * seg;
          y += Math.sin(a) * seg;
          px[k] = x;
          py[k] = y;
        }
        G.beginPath();
        // up the left edge
        for (let k = 0; k < n; k++) {
          const nx = py[k + 1] - py[k];
          const ny = -(px[k + 1] - px[k]);
          const len = Math.hypot(nx, ny) || 1;
          const hw = (B.w * (1 - k / n) * 0.5 + 0.4) / len;
          const lx = px[k] + nx * hw;
          const ly = py[k] + ny * hw;
          if (k === 0) G.moveTo(lx, ly);
          else G.lineTo(lx, ly);
        }
        G.lineTo(px[n], py[n]);
        for (let k = n - 1; k >= 0; k--) {
          const nx = py[k + 1] - py[k];
          const ny = -(px[k + 1] - px[k]);
          const len = Math.hypot(nx, ny) || 1;
          const hw = (B.w * (1 - k / n) * 0.5 + 0.4) / len;
          G.lineTo(px[k] - nx * hw, py[k] - ny * hw);
        }
        G.closePath();
        G.fillStyle = B.color;
        G.fill();
      }

      function drawBlades(front) {
        const list = L.plants.blades;
        for (let i = 0; i < list.length; i++) if (list[i].front === front) blade(list[i]);
      }

      function drawSwords() {
        const lf = L.leaf;
        const swords = L.plants.swords;
        for (let i = 0; i < swords.length; i++) {
          const S = swords[i];
          for (let j = 0; j < S.leaves.length; j++) {
            const lv = S.leaves[j];
            const a = lv.a + 0.06 * Math.sin(t * 0.55 + lv.phase) + 0.03 * noise(t * 0.3 + lv.phase);
            const c = Math.cos(a) * lv.len;
            const sn = Math.sin(a) * lv.len;
            G.setTransform(dpr * c, dpr * sn, -dpr * Math.sin(a), dpr * Math.cos(a), dpr * (S.x - OX), dpr * (S.y - OY));
            G.drawImage(lf.c, 0, -lf.h / 2, lf.w, lf.h);
          }
        }
        G.setTransform(dpr, 0, 0, dpr, -dpr * OX, -dpr * OY);
      }

      function drawStems(from, to) {
        const lf = L.redLeaf;
        const s = L.s;
        const stems = L.plants.stems;
        for (let i = from; i < Math.min(to, stems.length); i++) {
          const St = stems[i];
          const n = St.nodes;
          const seg = St.len / n;
          let a = -Math.PI / 2 + St.lean;
          let x = St.x;
          let y = St.y;
          px[0] = x;
          py[0] = y;
          for (let k = 1; k <= n; k++) {
            a += 0.04 * Math.sin(t * 0.5 + St.phase - k * 0.4) * (k / n);
            x += Math.cos(a) * seg;
            y += Math.sin(a) * seg;
            px[k] = x;
            py[k] = y;
          }
          G.strokeStyle = '#7a4a3a';
          G.lineWidth = 1.6 * s;
          G.beginPath();
          G.moveTo(px[0], py[0]);
          for (let k = 1; k <= n; k++) G.lineTo(px[k], py[k]);
          G.stroke();
          for (let k = 2; k <= n; k++) {
            const da = Math.atan2(py[k] - py[k - 1], px[k] - px[k - 1]);
            const size = (0.55 + 0.45 * (k / n)) * s;
            for (let side = -1; side <= 1; side += 2) {
              const la = da + side * (1.05 - (k / n) * 0.4) + 0.08 * Math.sin(t * 0.8 + St.phase + k);
              const c = Math.cos(la) * size;
              const sn = Math.sin(la) * size;
              G.setTransform(dpr * c, dpr * sn, -dpr * sn, dpr * c, dpr * (px[k] - OX), dpr * (py[k] - OY));
              G.drawImage(lf.c, 0, -lf.h / 2, lf.w, lf.h);
            }
          }
          G.setTransform(dpr, 0, 0, dpr, -dpr * OX, -dpr * OY);
        }
      }

      function drawFish(f) {
        const sp = f.sp;
        const SL = sp.slices;
        const A = f.art;
        const s = L.s;
        const z = f.z * f.grow * s * (1 + f.gulp * 0.05);
        const sx = Math.sin((f.fx * Math.PI) / 2) * z;
        const sy = z;
        const th = f.pitch * f.fx;
        const cs = Math.cos(th);
        const sn = Math.sin(th);
        const a = dpr * cs * sx;
        const b = dpr * sn * sx;
        const c = -dpr * sn * sy;
        const d = dpr * cs * sy;
        const e = dpr * f.x;
        const ff = dpr * f.y;
        // origin at the middle of the body; sprite x runs tail (0) to nose (len)
        const ox = -sp.len / 2 - sp.padL;
        const oy = -A.bh / 2;
        const amp = sp.amp;
        const ph = f.phase;
        // the tail, swinging behind the last slice
        const tailDy = amp * Math.sin(ph - 2.4);
        const tailA = sp.tailAmp * Math.cos(ph - 2.4) * (0.6 + 0.4 * Math.min(1, Math.hypot(f.vx, f.vy) / (sp.speed * s)));
        const tx = -sp.len / 2;
        const tc = Math.cos(tailA);
        const ts = Math.sin(tailA);
        // M * translate(tx, tailDy) * rotate(tailA)
        g.setTransform(a * tc + c * ts, b * tc + d * ts, -a * ts + c * tc, -b * ts + d * tc, a * tx + c * tailDy + e, b * tx + d * tailDy + ff);
        g.drawImage(A.tail, -sp.tail.w + 1, -sp.tail.h / 2, sp.tail.w, sp.tail.h);
        // the body, in slices that follow the wave
        g.setTransform(a, b, c, d, e, ff);
        const sw = A.bw / SL;
        const srcW = A.body.width / SL;
        for (let k = 0; k < SL; k++) {
          const xc = (k + 0.5) * sw - sp.padL;
          const u = clamp(1 - xc / sp.len, 0, 1.25);
          const dy = amp * u * u * Math.sin(ph - u * 2.4);
          g.drawImage(A.body, k * srcW, 0, srcW + (k < SL - 1 ? 1 : 0), A.body.height, ox + k * sw, oy + dy, sw + (k < SL - 1 ? 1 / dpr : 0), A.bh);
        }
        // a pectoral fin, gently sculling
        if (A.pec) {
          const P = sp.pectoral;
          const pa = 0.35 + 0.35 * Math.sin(f.phase * 1.6 + 1);
          const pxx = -sp.len / 2 + sp.len * P.x;
          const pyy = sp.h * P.y;
          const pc = Math.cos(pa);
          const ps = Math.sin(pa);
          g.setTransform(a * pc + c * ps, b * pc + d * ps, -a * ps + c * pc, -b * ps + d * pc, a * pxx + c * pyy + e, b * pxx + d * pyy + ff);
          g.drawImage(A.pec, -P.w, -P.h / 2, P.w, P.h);
        }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.globalAlpha = 1;
      }


      // ---------------------------------------------------------- frame --

      let raf = 0;
      let lastDraw = 0;
      let lastNow = 0;
      let airClock = 0;
      const sfx = (fn) => {
        if (!sound.muted() && !disposed) fn();
      };

      const px = new Float32Array(16);
      const py = new Float32Array(16);

      // Slow things (the light on the sand and the plants) are painted into two
      // layers, one behind the fish and one in front. Each layer has a hidden
      // twin that is built a slice at a time, one slice every few frames, then
      // swapped in, so no frame pays for a whole repaint.
      const PLAN = [0, -1, 1, -1, 2, -1, 3, -1, 4, -1, 5, -1]; // slice per frame; -1 = none
      let LY = null;
      let G = g; // where the plant drawing goes, and its offset on screen
      let OX = 0;
      let OY = 0;
      let step = 0;

      function makeLayer() {
        const s = L.s;
        const y0 = Math.max(0, Math.floor(L.sand - 470 * s));
        const h = H - y0;
        const c = canvas(W * dpr, h * dpr);
        return { c, g: c.getContext('2d'), x0: 0, y0, w: W, h };
      }

      function makeLayers() {
        LY = { back: [makeLayer(), makeLayer()], front: [makeLayer(), makeLayer()], bi: 0, fi: 0 };
        LY.pattern = LY.back[0].g.createPattern(L.caustic, 'repeat');
        for (let k = 0; k < 6; k++) paintSlice(k);
      }

      /** Paints one slice into the hidden layer; the last slice swaps it in. */
      function paintSlice(k) {
        const back = k < 5;
        const Ly = back ? LY.back[1 - LY.bi] : LY.front[1 - LY.fi];
        G = Ly.g;
        OX = Ly.x0;
        OY = Ly.y0;
        if (k === 0 || k === 5) {
          G.setTransform(1, 0, 0, 1, 0, 0);
          G.clearRect(0, 0, Ly.c.width, Ly.c.height);
        }
        G.setTransform(dpr, 0, 0, dpr, -dpr * OX, -dpr * OY);
        if (k === 0) paintCaustics();
        else if (k === 1) drawBlades(false);
        else if (k === 2) drawStems(0, 3);
        else if (k === 3) drawStems(3, 6);
        else if (k === 4) drawSwords();
        else drawBlades(true);
        if (k === 4) LY.bi = 1 - LY.bi;
        else if (k === 5) LY.fi = 1 - LY.fi;
        G = g;
        OX = 0;
        OY = 0;
      }

      /** Light on the sand: two drifting copies of one net of crisp lines. */
      function paintCaustics() {
        const s = L.s;
        const top = L.sand;
        G.save();
        G.clip(L.causticClip);
        G.fillStyle = LY.pattern;
        G.globalAlpha = (0.2 + 0.06 * noise(t * 0.3)) * (0.25 + 0.75 * dl);
        for (let k = 0; k < 2; k++) {
          const kx = k ? 1.6 * s : 1.24 * s;
          const ky = k ? 0.72 * s : 0.6 * s;
          // offsets wrap by whole tiles, so the net never jumps
          const ox = ((k ? -6 : 5) * s * t) % (CAUSTIC * kx);
          const oy = ((k ? 1.5 : 2) * s * t) % (CAUSTIC * ky);
          G.setTransform(dpr * kx, 0, 0, dpr * ky, dpr * (ox - OX), dpr * (top + oy - OY));
          G.fillRect((-ox - CAUSTIC * kx) / kx, (-30 * s - oy - CAUSTIC * ky) / ky, (W + 2 * CAUSTIC * kx) / kx, (H - top + 30 * s + 2 * CAUSTIC * ky) / ky);
        }
        G.restore();
      }

      function drawLayer(Ly) {
        g.drawImage(Ly.c, Ly.x0, Ly.y0, Ly.w, Ly.h);
      }

      function frame(dt) {
        t += dt;
        const s = L.s;
        if (t - dlAt > 5) {
          dl = daylight();
          dlAt = t;
        }

        // the water and the sand
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
        g.drawImage(L.bg, 0, 0, W, H);

        // one slice of the slow layers
        const k = PLAN[step];
        step = (step + 1) % PLAN.length;
        if (k >= 0) paintSlice(k);

        // the underside of the surface: a bright band and a line, drifting apart
        const sb = L.surfaceBand;
        const sl = L.surfaceLine;
        const o1 = (t * 9 * s) % sb.w;
        for (let x = -o1; x < W; x += sb.w) g.drawImage(sb.c, Math.floor(x), 0, sb.w + 1, sb.h);
        const o2 = (t * 6 * s) % sl.w;
        for (let x = o2 - sl.w; x < W; x += sl.w) g.drawImage(sl.c, Math.floor(x), 0, sl.w + 1, sl.h);

        // light on the sand and the plants behind, then the things on the sand
        drawLayer(LY.back[LY.bi]);
        updateChest(dt);
        drawDecos(dt);

        // food: sinks, rests on the sand a while, and if nobody eats it, feeds the algae
        const fm = 38 * s;
        for (let i = 0; i < MAX_FLAKES; i++) {
          const k = flakes[i];
          if (!k.on) continue;
          k.age += dt;
          const floor = sandY(k.x, L) + 2 * s;
          if (k.y < floor) {
            k.y = Math.min(floor, k.y + k.vy * dt);
            k.x = clamp(k.x + Math.sin(t * 1.3 + k.seed) * 6 * s * dt, fm, W - fm);
            k.rot += k.vr * dt;
          } else {
            k.rest += dt;
            if (k.rest > 15) {
              k.on = false;
              addAlgaeNear(k.x, 0.05);
              continue;
            }
          }
          const fade = k.rest > 11 ? (15 - k.rest) / 4 : 1;
          const spr = L.flakes[k.spr];
          const c = Math.cos(k.rot) * s * 1.05;
          const sn = Math.sin(k.rot) * s * 1.05;
          g.globalAlpha = fade;
          g.setTransform(dpr * c, dpr * sn, -dpr * sn * 0.6, dpr * c * 0.6, dpr * k.x, dpr * k.y);
          g.drawImage(spr, -6, -6);
        }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.globalAlpha = 1;

        // fish, far ones first
        for (const name in schools) steerSchool(schools[name], dt);
        for (let i = 0; i < fish.length; i++) updateFish(fish[i], dt);
        for (let i = 1; i < order.length; i++) {
          const f = order[i];
          let j = i - 1;
          while (j >= 0 && order[j].z > f.z) {
            order[j + 1] = order[j];
            j--;
          }
          order[j + 1] = f;
        }
        for (let i = 0; i < order.length; i++) {
          const f = order[i];
          drawFish(f);
          if (card && card.f === f) {
            g.globalAlpha = 0.85 * Math.max(0, Math.min(1, card.t / 0.2, card.life / 0.3));
            g.strokeStyle = '#f3eee1';
            g.lineWidth = 2 * s;
            g.beginPath();
            g.arc(f.x, f.y, (f.sp.len * 0.62 * f.z * f.grow + 10) * s, 0, TAU);
            g.stroke();
            g.globalAlpha = 1;
          }
        }

        // bubbles: the air stone, now and then a plant, and the chest's
        airClock -= dt;
        if (airClock <= 0) {
          airClock = 0.07 + Math.random() * 0.12;
          spawnBubble(L.airX + (Math.random() - 0.5) * 6 * s, L.airY, (1 + Math.random() * 2.6) * s, 0);
        }
        if (Math.random() < dt * 0.45 * (0.4 + 0.6 * dl)) bloops();
        if (Math.random() < dt * 0.12) {
          const B = L.plants.blades[Math.floor(Math.random() * L.plants.blades.length)];
          spawnBubble(B.x + (Math.random() - 0.5) * 20 * s, B.y - B.len * (0.3 + Math.random() * 0.5), (1 + Math.random() * 1.5) * s, 1);
        }
        // all the bubbles in three fills: clear bodies, crisp rims, highlights
        g.beginPath();
        let nb = 0;
        for (let i = 0; i < MAX_BUBBLES; i++) {
          const b = bubbles[i];
          if (!b.on) continue;
          b.vy -= 14 * s * dt;
          const cap = b.kind === 2 ? -(28 * s + b.r * 3) : -(60 + b.r * 16) * s;
          if (b.vy < cap) b.vy = cap;
          b.y += b.vy * dt;
          b.x += Math.sin(t * (b.kind === 2 ? 3 : 5) + b.seed) * (b.kind === 2 ? 20 : 14) * s * dt;
          if (b.y < L.surface * 0.5 + b.r) {
            b.on = false;
            if (b.kind === 2 && round && b.round === round.id) {
              round.missed++;
              resolveRound();
            }
            continue;
          }
          b.dr = b.r * (1 + (1 - b.y / H) * 0.25);
          g.moveTo(b.x + b.dr, b.y);
          g.arc(b.x, b.y, b.dr, 0, TAU);
          nb++;
        }
        if (nb) {
          g.fillStyle = 'rgba(190, 240, 248, 0.22)';
          g.fill();
          g.strokeStyle = 'rgba(214, 248, 252, 0.9)';
          g.lineWidth = 1.3 * s;
          g.stroke();
          g.beginPath();
          for (let i = 0; i < MAX_BUBBLES; i++) {
            const b = bubbles[i];
            if (!b.on || b.dr < 2.2 * s) continue;
            const hx = b.x - b.dr * 0.36;
            const hy = b.y - b.dr * 0.36;
            const hr = b.dr * 0.26;
            g.moveTo(hx + hr, hy);
            g.ellipse(hx, hy, hr, hr * 0.6, -0.7, 0, TAU);
          }
          g.fillStyle = '#ffffff';
          g.fill();
        }

        // rings from popped bubbles, ripples from hungry fish at the surface
        g.strokeStyle = '#e6fbff';
        g.lineWidth = 1.5 * s;
        for (let i = 0; i < MAX_RINGS; i++) {
          const R = rings[i];
          if (!R.on) continue;
          R.age += dt;
          const life = R.flat ? 1.2 : 0.3;
          if (R.age > life) {
            R.on = false;
            continue;
          }
          const k = R.age / life;
          g.globalAlpha = 1 - k;
          g.beginPath();
          if (R.flat) g.ellipse(R.x, R.y, R.r + k * 26 * s, (R.r + k * 26 * s) * 0.28, 0, 0, TAU);
          else g.arc(R.x, R.y, R.r + k * 10 * s, 0, TAU);
          g.stroke();
        }
        g.globalAlpha = 1;

        // plants in front
        drawLayer(LY.front[LY.fi]);

        // tiny drifting specks give the water depth (in three fills)
        g.fillStyle = 'rgb(210, 240, 240)';
        for (let grp = 0; grp < 3; grp++) {
          g.beginPath();
          for (let i = grp; i < MAX_SNOW; i += 3) {
            const p = snow[i];
            p.y += dt * 0.006;
            p.x += dt * 0.004 * noise(t * 0.1 + p.seed);
            if (p.y > 1) p.y -= 1;
            if (p.x < 0) p.x += 1;
            else if (p.x > 1) p.x -= 1;
            g.rect(p.x * W, p.y * L.sand, p.size, p.size);
          }
          g.globalAlpha = (0.12 + 0.08 * grp) * (0.6 + 0.4 * noise(t * 0.5 + grp * 7));
          g.fill();
        }
        g.globalAlpha = 1;

        // the glass: algae (growing slowly) and the snail that grazes it
        algaeTick += dt;
        if (algaeTick > 15) {
          for (let i = 0; i < algae.length; i++) setAlgae(i, algae[i] + (algaeRate[i] * algaeTick) / 86400);
          algaeTick = 0;
          dirty = true;
        }
        g.drawImage(algaeCanvas, 0, 0, W, H);
        updateSnail(dt);
        drawSnail();

        // evening and night: the tank light dims
        if (dl < 1) {
          g.globalAlpha = 0.14 * (1 - dl); // a living-room screen: night is only a little dimmer
          g.fillStyle = '#061a2c';
          g.fillRect(0, 0, W, H);
          g.globalAlpha = 1;
        }

        if (card) drawCard(dt);
        if (bannerMsg) drawBanner(dt);
        if (hintLife > 0) drawHint(dt);

        if (dirty && t - lastSave > 15) save();
      }

      function loop(now) {
        raf = requestAnimationFrame(loop);
        if (now - lastDraw < FRAME_MS) return;
        const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 30;
        lastDraw = now;
        lastNow = now;
        if (L) frame(dt);
      }

      function onLayout() {
        setupAlgae();
        makeLayers();
        for (const d of decos) d.x = clamp(tank.deco[d.kind] * W, 70 * L.s, W - 70 * L.s);
        if (!snail.placed) {
          snail.placed = true;
          snail.x = W * 0.9;
          snail.y = H * 0.72;
          snailTarget();
        }
        for (const f of fish) f.art = L.fishArt[SPECIES.indexOf(f.sp)];
      }

      function start() {
        if (raf || !L) return;
        if (!fish.length) makeFish();
        lastNow = 0;
        lastDraw = 0;
        dlAt = -99;
        raf = requestAnimationFrame(loop);
        startHum();
      }

      function stop() {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        stopHum();
      }

      // ---------------------------------------------------------- input --

      // A tap feeds, pops a bubble, opens the chest, shows a fish's card or
      // pokes the snail. A drag moves a decoration, or anywhere else wipes
      // the glass.
      let press = null;
      let coverAtPress = 0;

      function local(e) {
        const rect = el.getBoundingClientRect();
        return [e.clientX - rect.left, e.clientY - rect.top];
      }

      function onDown(e) {
        if (!L || press || !e.isPrimary) return;
        const [x, y] = local(e);
        sound.unlock();
        startHum();
        const onCard = card && card.box && x > card.box.x && x < card.box.x + card.box.w && y > card.box.y && y < card.box.y + card.box.h;
        const deco = onCard ? null : decoAt(x, y);
        press = { id: e.pointerId, x, y, lx: x, ly: y, moved: false, deco, dx: deco ? x - deco.x : 0 };
        coverAtPress = algaeCover();
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
      }

      function onMove(e) {
        if (!press || e.pointerId !== press.id || !L) return;
        const [x, y] = local(e);
        if (!press.moved && Math.hypot(x - press.x, y - press.y) > 10) press.moved = true;
        if (!press.moved) return;
        if (press.deco) {
          press.deco.x = clamp(x - press.dx, 70 * L.s, W - 70 * L.s);
          press.deco.lift = 1;
        } else {
          wipeLine(press.lx, press.ly, x, y);
        }
        press.lx = x;
        press.ly = y;
      }

      function onUp(e) {
        if (!press || e.pointerId !== press.id) return;
        const p = press;
        press = null;
        if (!L) return;
        if (p.moved) {
          if (p.deco) settleDeco(p.deco);
          else if (coverAtPress > 0.06 && algaeCover() < 0.015) {
            banner('Staklo blista', 'Sad te ribice jasno vide');
            sfx(() => sound.arp([4, 5, 7, 9], { root: 72, gap: 0.07, vol: 0.08, dur: 0.7 }));
          }
          return;
        }
        tap(p.x, p.y);
      }

      function onCancel(e) {
        if (!press || e.pointerId !== press.id) return;
        if (press.deco && press.moved && L) settleDeco(press.deco);
        press = null;
      }

      function tap(x, y) {
        const s = L.s;
        // the card first: its rename buttons, or anywhere on it to keep it open
        if (card && card.box) {
          const B = card.box;
          if (x > B.x && x < B.x + B.w && y > B.y && y < B.y + B.h) {
            for (const c of card.chips) {
              if (x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h) {
                card.f.rec.name = c.name;
                card.names = freeNames(4, c.name);
                card.life = 15;
                dirty = true;
                sfx(() => sound.arp([0, 4], { root: 72, gap: 0.07, vol: 0.08, dur: 0.5 }));
                return;
              }
            }
            card.life = 15;
            return;
          }
        }
        // the snail tucks itself in
        if (Math.hypot(x - snail.x, y - snail.y) < 28 * s) {
          snail.tuck = 4;
          sfx(() => sound.tone({ freq: 320, glide: 210, dur: 0.12, vol: 0.04, type: 'sine', echo: 0.1 }));
          return;
        }
        const d = decoAt(x, y);
        if (d && d.kind === 'chest') {
          openChest(true);
          return;
        }
        if (popAt(x, y)) return;
        // a fish: its card
        let best = null;
        let bestD = 1e9;
        for (const f of fish) {
          const sc = f.z * f.grow * s;
          const dx = Math.abs(x - f.x) - f.sp.len * 0.55 * sc;
          const dy = Math.abs(y - f.y) - f.sp.h * 0.6 * sc;
          if (dx > 22 * s || dy > 22 * s) continue;
          const dd = Math.max(dx, dy);
          if (dd < bestD) {
            bestD = dd;
            best = f;
          }
        }
        if (best) {
          openCard(best);
          return;
        }
        if (card) {
          card.life = Math.min(card.life, 0.3);
          return;
        }
        if (d) {
          tapDeco(d);
          return;
        }
        dropFood(x, y);
      }

      function onVisibility() {
        if (document.hidden) {
          stop();
          save();
        } else start();
      }

      const offSound = sound.onChange((muted) => {
        if (muted) stopHum();
        else if (raf) startHum();
      });

      // taps here are play, so the launcher's four-tap close stays out of the way
      ctx.setBusy(true);
      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onCancel);
      document.addEventListener('visibilitychange', onVisibility);
      // tests only: a read-only look inside, when a test asks for it
      if (window.__nnDebug) {
        window.__nnDebug.aquarium = { fish, flakes, tank, snail, schools, time: () => t, cover: () => (algae ? algaeCover() : 0), card: () => card, round: () => round, chest, decos };
      }

      return () => {
        stop();
        if (L) save();
        silence();
        offSound();
        ctx.setBusy(false);
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onCancel);
        document.removeEventListener('visibilitychange', onVisibility);
        fit.dispose();
        if (window.__nnDebug) delete window.__nnDebug.aquarium;
        L = null;
      };
    },
  });
})();

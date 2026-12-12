/*
 * Lantern Night: paper lanterns drift up over a Bosnian old town at night.
 * Tap one to set it free: it pops into paper confetti and its little flame
 * climbs up to become a star. Quick taps in a row climb the scale; a rare
 * golden lantern is worth five. Three lanterns lost and the night is over.
 *
 * Every round is a different night over the same town: a summer night with
 * fireflies and a young crescent, an evening with swallows flying home, a
 * snowy winter night, and an autumn full moon with lights strung from the
 * minaret. A cat keeps watch from the roof.
 *
 * Flat colours and crisp shapes, no glow. The town is painted once per night
 * into an offscreen canvas; lanterns are prerendered sprites; only the small
 * living things are drawn each frame. Calm screens run at 30 fps, play at 60.
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const LIVES = 3;
  const COMBO_GAP = 1.15; // seconds between releases that keep a run going
  const GOLD_POINTS = 5;
  const MAX_LANTERNS = 24;
  const MAX_PARTICLES = 320;
  const MAX_FX = 14;
  const MAX_STARS = 40;

  // One lantern at scale 1, in CSS pixels, around the middle of its body.
  const TOP_Y = -34;
  const BOT_Y = 28;
  const TOP_HALF = 27;
  const BOT_HALF = 17;
  const BOX_W = 84; // sprite box
  const BOX_H = 110;
  const BOX_OX = 42; // body middle inside the box
  const BOX_OY = 50;
  const HIT_RX = 52; // generous hit ellipse, larger than the lantern
  const HIT_RY = 58;

  // Paper colours, flat tones from shade to the candle-lit middle.
  const KINDS = [
    { body: '#f2a63a', shade: '#d7832a', deep: '#7c3510', lit: '#ffc860', hot: '#ffe6a3', a: '#b8361f', b: '#fff0c8', motif: 'kilim' },
    { body: '#ee6b7c', shade: '#cf4b63', deep: '#6f1830', lit: '#ff9b98', hot: '#ffd6c6', a: '#932040', b: '#ffe6da', motif: 'tulip' },
    { body: '#9b82e6', shade: '#7b62cc', deep: '#36257c', lit: '#c2adf6', hot: '#ece2ff', a: '#47318f', b: '#f6f0ff', motif: 'star' },
    { body: '#3cb4a3', shade: '#289387', deep: '#0f514c', lit: '#7cd8c2', hot: '#d2f4e4', a: '#135f58', b: '#effff7', motif: 'diamond' },
    { body: '#f5c843', shade: '#d99b22', deep: '#7c4f08', lit: '#ffe17c', hot: '#fff6d2', a: '#b4401d', b: '#fff8de', motif: 'gold', golden: true },
  ];
  const NORMAL = 4; // the first four are ordinary paper
  const GOLDEN = 4;

  // Confetti colours: each kind's body, shade and lit tone, then cream and gold.
  const CONF = [];
  for (const k of KINDS) CONF.push(k.body, k.shade, k.lit);
  const CREAM = CONF.length;
  CONF.push('#fff3d6', '#ffd75e');

  const RISE = 1;
  const BURST = 2;
  const BURST_T = 0.24;

  // Nights: same town, different sky, moon, season and living things.
  const NIGHTS = [
    {
      // Summer: deep blue, a young crescent, fireflies by the river.
      sky: ['#0a1130', '#0d1637', '#111c41', '#15234b', '#1a2b57', '#213565', '#283d6e'],
      star: '#e8eeff', moon: '#f7f0d3', moonShade: '#e3d7ad', lit: 0.2, moonX: 0.8, moonY: 0.2,
      cloud: '#18234f', far: '#1b2a57', farLight: '#e9b85c', hill: '#131c3e', hill2: '#0f1733',
      wall: '#3b4772', wallShade: '#2f3a63', wallBack: '#2a345c', roof: '#1b2144', roofShade: '#141a37', beam: '#262446',
      win: '#ffc65c', winDark: '#1a2246', stone: '#4c5682', stoneShade: '#3a4269', stoneLight: '#606b99',
      tree: '#0e1a33', treeLight: '#152648', river: ['#152150', '#121c46', '#0f183c', '#0c1433'], riverLine: '#26386e',
      fore: '#0a0f25', foreTile: '#141b3b', cat: '#262a48', catLight: '#3b4169', life: 'fireflies', smoke: false,
    },
    {
      // Evening (akšam): rose at the horizon, a half moon, swallows flying home.
      sky: ['#262a5c', '#33306b', '#463779', '#5d3f82', '#7a4985', '#9d5684', '#c46a80'],
      star: '#fff0f4', moon: '#fbefdc', moonShade: '#ead3bd', lit: 0.5, moonX: 0.22, moonY: 0.22,
      cloud: '#5a3d7d', far: '#5d3f78', farLight: '#ffd27c', hill: '#3c2b5e', hill2: '#33254f',
      wall: '#7a6893', wallShade: '#665681', wallBack: '#5d4e7c', roof: '#5a2f4c', roofShade: '#4a2641', beam: '#4a3560',
      win: '#ffd27a', winDark: '#46385f', stone: '#86739c', stoneShade: '#6d5d86', stoneLight: '#9d8ab0',
      tree: '#2c2148', treeLight: '#3a2b5a', river: ['#5a3f78', '#4d366c', '#40305f', '#352853'], riverLine: '#8a5f8f',
      fore: '#1f1838', foreTile: '#2b2148', cat: '#3a2f52', catLight: '#56496f', life: 'swallows', smoke: false,
    },
    {
      // Winter: snow on the roofs, a waxing gibbous moon, chimney smoke.
      sky: ['#0d1730', '#111d39', '#152443', '#1a2b4e', '#20335a', '#273c66', '#2f4570'],
      star: '#eef4ff', moon: '#f2f4f8', moonShade: '#d5dae6', lit: 0.78, moonX: 0.74, moonY: 0.17,
      cloud: '#1e2c52', far: '#2b3d66', farLight: '#f1c46a', hill: '#1a2646', hill2: '#141e3b',
      wall: '#44527c', wallShade: '#384570', wallBack: '#33406a', roof: '#222a4c', roofShade: '#1b2242', beam: '#2c2f52',
      win: '#ffc76a', winDark: '#1e2950', stone: '#566089', stoneShade: '#434c74', stoneLight: '#6b76a2',
      tree: '#122038', treeLight: '#1b2c4c', river: ['#172446', '#131f3f', '#101a37', '#0d1530'], riverLine: '#2c3f6e',
      fore: '#0d1429', foreTile: '#17203e', cat: '#4a4a63', catLight: '#d9dce8', life: 'snow', smoke: true, snow: '#dfe7f4', snowShade: '#b9c6dc',
    },
    {
      // Autumn: a full moon, lights strung from the minaret, falling leaves.
      sky: ['#0b1a2a', '#0e2032', '#11263a', '#152c43', '#1a344c', '#1f3c56', '#27465f'],
      star: '#eaf7ff', moon: '#fbf3da', moonShade: '#e9dcb4', lit: 1, moonX: 0.58, moonY: 0.16,
      cloud: '#163049', far: '#1d3a4e', farLight: '#f3bf5c', hill: '#142a3c', hill2: '#102233',
      wall: '#3e5a6c', wallShade: '#334d5f', wallBack: '#2e4658', roof: '#3b2a30', roofShade: '#30222a', beam: '#2b3440',
      win: '#ffc65e', winDark: '#1a2c3d', stone: '#557080', stoneShade: '#435b6a', stoneLight: '#6a8697',
      tree: '#14261f', treeLight: '#4f3a1e', river: ['#163044', '#13293d', '#102336', '#0d1d2f'], riverLine: '#2b4b63',
      fore: '#0b1621', foreTile: '#13222f', cat: '#5a3d2a', catLight: '#9c6b43', life: 'leaves', smoke: true, garland: true,
    },
  ];

  const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
  const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
  const smooth = (t) => t * t * (3 - 2 * t);

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeCanvas(w, h, S) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * S));
    c.height = Math.max(1, Math.ceil(h * S));
    const g = c.getContext('2d');
    g.scale(S, S);
    return [c, g];
  }

  // ------------------------------------------------------------ lanterns --

  /** The paper body: wide at the top, narrowing to the open ring at the bottom. */
  function bodyPath(g) {
    g.beginPath();
    g.moveTo(-BOT_HALF, BOT_Y);
    g.bezierCurveTo(-BOT_HALF - 7, BOT_Y - 20, -TOP_HALF - 4, TOP_Y + 26, -TOP_HALF + 1, TOP_Y + 9);
    g.bezierCurveTo(-TOP_HALF + 3, TOP_Y - 1, -11, TOP_Y - 4, 0, TOP_Y - 4);
    g.bezierCurveTo(11, TOP_Y - 4, TOP_HALF - 3, TOP_Y - 1, TOP_HALF - 1, TOP_Y + 9);
    g.bezierCurveTo(TOP_HALF + 4, TOP_Y + 26, BOT_HALF + 7, BOT_Y - 20, BOT_HALF, BOT_Y);
    g.quadraticCurveTo(0, BOT_Y + 5, -BOT_HALF, BOT_Y);
    g.closePath();
  }

  function star8(g, cx, cy, R) {
    const r = (R * Math.cos(Math.PI / 4)) / Math.cos(Math.PI / 8);
    g.beginPath();
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8 - Math.PI / 2;
      const rad = k % 2 ? r : R;
      g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    g.closePath();
  }

  function star4(g, cx, cy, R, r) {
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 - Math.PI / 2;
      const rad = k % 2 ? r : R;
      g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    g.closePath();
  }

  /** A row of kilim teeth: triangles pointing up and down along a band. */
  function kilimBand(g, y, hgt, x0, x1, ca, cb) {
    g.fillStyle = ca;
    g.fillRect(x0, y, x1 - x0, hgt);
    g.fillStyle = cb;
    const step = hgt * 1.3;
    g.beginPath();
    for (let x = x0; x < x1; x += step) {
      g.moveTo(x, y + hgt - 1.2);
      g.lineTo(x + step / 2, y + 1.2);
      g.lineTo(x + step, y + hgt - 1.2);
    }
    g.fill();
  }

  function motif(g, k) {
    const m = k.motif;
    if (m === 'kilim') {
      kilimBand(g, TOP_Y + 12, 7, -40, 40, k.a, k.b);
      g.fillStyle = k.a;
      for (const x of [-12, 0, 12]) {
        g.beginPath();
        g.moveTo(x, -5);
        g.lineTo(x + 4, 0);
        g.lineTo(x, 5);
        g.lineTo(x - 4, 0);
        g.closePath();
        g.fill();
      }
    } else if (m === 'tulip') {
      // A tulip (lala), the old Ottoman flower.
      g.strokeStyle = k.deep;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(0, 8);
      g.quadraticCurveTo(-1, 0, 0, -6);
      g.stroke();
      g.fillStyle = k.deep;
      g.beginPath();
      g.moveTo(0, 7);
      g.quadraticCurveTo(-9, 4, -10, -3);
      g.quadraticCurveTo(-4, -1, 0, 6);
      g.moveTo(0, 7);
      g.quadraticCurveTo(9, 4, 10, -3);
      g.quadraticCurveTo(4, -1, 0, 6);
      g.fill();
      g.fillStyle = k.a;
      g.beginPath();
      g.moveTo(-7, -18);
      g.quadraticCurveTo(-8, -8, 0, -5);
      g.quadraticCurveTo(8, -8, 7, -18);
      g.lineTo(3.5, -12);
      g.lineTo(0, -20);
      g.lineTo(-3.5, -12);
      g.closePath();
      g.fill();
      g.fillStyle = k.b;
      for (const x of [-18, 18]) {
        g.beginPath();
        g.arc(x, -10, 1.8, 0, TAU);
        g.fill();
      }
    } else if (m === 'star') {
      star8(g, 0, -10, 11);
      g.fillStyle = k.a;
      g.fill();
      star8(g, 0, -10, 6);
      g.fillStyle = k.b;
      g.fill();
      g.fillStyle = k.a;
      g.beginPath();
      g.arc(0, -10, 2.2, 0, TAU);
      g.fill();
      for (const x of [-19, 19]) {
        star4(g, x, -14, 3.5, 1.2);
        g.fillStyle = k.b;
        g.fill();
      }
    } else if (m === 'diamond') {
      // A kilim lozenge with hooks.
      g.fillStyle = k.a;
      g.beginPath();
      g.moveTo(0, -24);
      g.lineTo(12, -10);
      g.lineTo(0, 4);
      g.lineTo(-12, -10);
      g.closePath();
      g.fill();
      g.fillStyle = k.b;
      g.beginPath();
      g.moveTo(0, -17);
      g.lineTo(6, -10);
      g.lineTo(0, -3);
      g.lineTo(-6, -10);
      g.closePath();
      g.fill();
      g.fillStyle = k.a;
      g.fillRect(-1.6, -11.6, 3.2, 3.2);
      g.fillRect(-19, -12, 4, 4);
      g.fillRect(15, -12, 4, 4);
      g.fillRect(-21, -8, 4, 4);
      g.fillRect(17, -8, 4, 4);
    } else if (m === 'gold') {
      kilimBand(g, TOP_Y + 10, 6, -40, 40, k.a, k.b);
      star8(g, 0, -7, 12);
      g.fillStyle = k.a;
      g.fill();
      star8(g, 0, -7, 7.5);
      g.fillStyle = k.b;
      g.fill();
      star8(g, 0, -7, 3.5);
      g.fillStyle = k.a;
      g.fill();
      g.fillStyle = k.a;
      for (const x of [-18, 18]) {
        g.beginPath();
        g.arc(x, -7, 2.4, 0, TAU);
        g.fill();
      }
    }
  }

  function lanternBody(k, S) {
    const [c, g] = makeCanvas(BOX_W, BOX_H, S);
    g.translate(BOX_OX, BOX_OY);
    bodyPath(g);
    g.fillStyle = k.body;
    g.fill();
    g.save();
    bodyPath(g);
    g.clip();
    // Shade on the right, as one flat tone with a curved edge.
    g.fillStyle = k.shade;
    g.beginPath();
    g.moveTo(9, TOP_Y - 6);
    g.bezierCurveTo(21, TOP_Y + 18, 18, BOT_Y - 18, 8, BOT_Y + 6);
    g.lineTo(44, BOT_Y + 6);
    g.lineTo(44, TOP_Y - 6);
    g.closePath();
    g.fill();
    // The top fold, darker.
    g.fillRect(-44, TOP_Y - 8, 88, 9);
    // Candle light through the paper: two flat steps.
    g.fillStyle = k.lit;
    g.beginPath();
    g.ellipse(-2, BOT_Y - 6, 21, 22, 0, 0, TAU);
    g.fill();
    g.fillStyle = k.hot;
    g.beginPath();
    g.ellipse(-1, BOT_Y - 1, 12, 13, 0, 0, TAU);
    g.fill();
    motif(g, k);
    // Paper ribs.
    g.strokeStyle = k.deep;
    g.globalAlpha = 0.28;
    g.lineWidth = 1.1;
    for (const f of [-0.62, -0.2, 0.2, 0.62]) {
      g.beginPath();
      g.moveTo(f * 16, TOP_Y - 3);
      g.bezierCurveTo(f * 36, TOP_Y + 18, f * 28, BOT_Y - 14, f * BOT_HALF, BOT_Y + 3);
      g.stroke();
    }
    g.globalAlpha = 1;
    // A thin light edge on the left, where the moon catches the paper.
    g.strokeStyle = k.hot;
    g.globalAlpha = 0.55;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-TOP_HALF + 3, TOP_Y + 8);
    g.bezierCurveTo(-TOP_HALF - 1, TOP_Y + 24, -BOT_HALF - 5, BOT_Y - 20, -BOT_HALF + 2, BOT_Y - 4);
    g.stroke();
    g.globalAlpha = 1;
    g.restore();
    // Top knot.
    g.fillStyle = k.deep;
    g.fillRect(-3, TOP_Y - 7, 6, 4);
    // The wire ring and the cross wires holding the candle.
    g.strokeStyle = k.deep;
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(-BOT_HALF + 1, BOT_Y + 1);
    g.lineTo(0, BOT_Y + 8);
    g.lineTo(BOT_HALF - 1, BOT_Y + 1);
    g.stroke();
    g.beginPath();
    g.ellipse(0, BOT_Y + 1.5, BOT_HALF + 1, 2.4, 0, 0, TAU);
    g.fillStyle = k.deep;
    g.fill();
    // The candle cup.
    g.fillStyle = '#f4ead0';
    g.fillRect(-3.5, BOT_Y + 6, 7, 5);
    g.fillStyle = k.deep;
    g.fillRect(-3.5, BOT_Y + 10, 7, 1.5);
    if (k.golden) {
      // A tassel, the precious one.
      g.fillStyle = k.a;
      g.fillRect(-1, BOT_Y + 11, 2, 6);
      g.beginPath();
      g.moveTo(-3.5, BOT_Y + 22);
      g.lineTo(0, BOT_Y + 15);
      g.lineTo(3.5, BOT_Y + 22);
      g.closePath();
      g.fill();
    }
    return c;
  }

  /** The brightest patch, drawn again on top with a flickering alpha. */
  function lanternFlicker(k, S) {
    const [c, g] = makeCanvas(BOX_W, BOX_H, S);
    g.translate(BOX_OX, BOX_OY);
    bodyPath(g);
    g.clip();
    g.fillStyle = k.hot;
    g.beginPath();
    g.ellipse(-1, BOT_Y - 3, 16, 18, 0, 0, TAU);
    g.fill();
    return c;
  }

  /** A candle flame: a flat teardrop in two tones. */
  function flameSprite(S) {
    const [c, g] = makeCanvas(14, 22, S);
    g.translate(7, 18);
    g.fillStyle = '#ffb02e';
    g.beginPath();
    g.moveTo(0, -17);
    g.bezierCurveTo(4, -9, 6, -4, 5, -1);
    g.arc(0, -1, 5, 0, Math.PI);
    g.bezierCurveTo(-6, -4, -4, -9, 0, -17);
    g.fill();
    g.fillStyle = '#fff3c4';
    g.beginPath();
    g.moveTo(0, -10);
    g.bezierCurveTo(2.5, -6, 3, -3, 2.6, -1.4);
    g.arc(0, -1.4, 2.6, 0, Math.PI);
    g.bezierCurveTo(-3, -3, -2.5, -6, 0, -10);
    g.fill();
    return c;
  }

  /** A small four-pointed star for the sky and for sparkles. */
  function twinkleSprite(color, S) {
    const R = 10;
    const [c, g] = makeCanvas(R * 2, R * 2, S);
    star4(g, R, R, R, R * 0.28);
    g.fillStyle = color;
    g.fill();
    g.beginPath();
    g.arc(R, R, R * 0.22, 0, TAU);
    g.fillStyle = '#ffffff';
    g.fill();
    return c;
  }

  /** A falling leaf. */
  function leafSprite(color, vein, S) {
    const [c, g] = makeCanvas(16, 10, S);
    g.translate(8, 5);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(-7, 0);
    g.quadraticCurveTo(-1, -6, 7, 0);
    g.quadraticCurveTo(-1, 6, -7, 0);
    g.fill();
    g.strokeStyle = vein;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(-7, 0);
    g.lineTo(6, 0);
    g.stroke();
    return c;
  }

  /** "+1" and "+5": URW Gothic with a dark outline, so it reads on any sky. */
  function textSprite(str, size, color, S, font) {
    const pad = 10;
    const [c0, g0] = makeCanvas(4, 4, 1);
    g0.font = `600 ${size}px ${font}`;
    const w = Math.ceil(g0.measureText(str).width) + pad * 2;
    c0.width = 0;
    const [c, g] = makeCanvas(w, size + pad * 2, S);
    g.font = `600 ${size}px ${font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = Math.max(4, size * 0.2);
    g.strokeStyle = '#0a0f26';
    g.strokeText(str, w / 2, size / 2 + pad + 2);
    g.fillStyle = '#0a0f26';
    g.fillText(str, w / 2, size / 2 + pad + 3);
    g.fillStyle = color;
    g.fillText(str, w / 2, size / 2 + pad);
    return { c, w, h: size + pad * 2 };
  }

  /** A flat cloud: overlapping rounded strips, one tone. */
  function cloudSprite(color, wd, S, seed) {
    const R = rng(seed);
    const hh = wd * 0.26;
    const [c, g] = makeCanvas(wd, hh, S);
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(0, hh * 0.55, wd, hh * 0.45, hh * 0.22);
    g.fill();
    const n = 3;
    for (let i = 0; i < n; i++) {
      const cw = wd * (0.3 + R() * 0.25);
      const cx = wd * (0.12 + (i / n) * 0.6) + R() * wd * 0.08;
      const ch = hh * (0.5 + R() * 0.35);
      g.beginPath();
      g.roundRect(cx, hh - ch, cw, ch, ch / 2);
      g.fill();
    }
    return c;
  }

  /** The result card: a navy panel with a gold rule and kilim bands. */
  function cardSprite(W, H, S) {
    const [c, g] = makeCanvas(W, H, S);
    g.fillStyle = '#0a0f26';
    g.beginPath();
    g.roundRect(0, 6, W, H - 6, 26);
    g.fill();
    g.fillStyle = '#141b40';
    g.beginPath();
    g.roundRect(0, 0, W, H - 6, 26);
    g.fill();
    g.strokeStyle = '#d9a540';
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(10, 10, W - 20, H - 26, 18);
    g.stroke();
    g.save();
    g.beginPath();
    g.rect(24, 0, W - 48, H);
    g.clip();
    for (const y of [22, H - 42]) {
      kilimBand(g, y, 9, 24, W - 24, '#b8361f', '#f3e1bd');
      g.fillStyle = '#2a8a80';
      for (let x = 24 + 7; x < W - 24; x += 46.8) {
        g.beginPath();
        g.moveTo(x, y + 4.5);
        g.lineTo(x + 5, y);
        g.lineTo(x + 10, y + 4.5);
        g.lineTo(x + 5, y + 9);
        g.closePath();
        g.fill();
      }
    }
    g.restore();
    return c;
  }

  // ------------------------------------------------------------- the town --

  /**
   * The old town at night: sky, moon, hills, houses on both slopes, the
   * mosque, the old bridge over the river and a roof in front. Painted once
   * per night and size. Returns the canvas and where the living things go.
   */
  function paintTown(w, h, N, S, nightIndex) {
    const [c, g] = makeCanvas(w, h, S);
    const u = h / 600;
    const R = rng(7 + nightIndex * 31);
    const G = rng(1234); // geometry: the same town every night
    const meta = { windows: [], riverY: 0, cat: null, chimney: null, flies: [], glints: [], bridge: null };

    // Sky in flat bands.
    const skyBottom = h * 0.74;
    for (let i = 0; i < N.sky.length; i++) {
      const y0 = Math.round((skyBottom * i) / N.sky.length);
      const y1 = Math.round((skyBottom * (i + 1)) / N.sky.length);
      g.fillStyle = N.sky[i];
      g.fillRect(0, y0, w, y1 - y0 + 1);
    }
    g.fillStyle = N.sky[N.sky.length - 1];
    g.fillRect(0, skyBottom, w, h - skyBottom);

    // Stars: crisp dots, a few small crosses.
    g.fillStyle = N.star;
    for (let i = 0; i < 150; i++) {
      const x = R() * w;
      const y = R() * h * 0.62;
      const fade = 1 - y / (h * 0.7);
      g.globalAlpha = (0.25 + R() * 0.6) * fade * (nightIndex === 1 ? 0.6 : 1);
      const s = R() < 0.85 ? 1.3 : 2.2;
      g.fillRect(Math.round(x), Math.round(y), s, s);
    }
    g.globalAlpha = 0.85;
    for (let i = 0; i < 9; i++) {
      const x = Math.round(R() * w);
      const y = Math.round(R() * h * 0.45);
      g.fillRect(x - 3, y, 7, 1.2);
      g.fillRect(x, y - 3, 1.2, 7);
    }
    g.globalAlpha = 1;

    // The moon, its halo in two flat rings, a few craters.
    const mx = w * N.moonX;
    const my = h * N.moonY;
    const mr = 30 * u;
    g.fillStyle = N.moon;
    g.globalAlpha = 0.035;
    g.beginPath();
    g.arc(mx, my, mr * 1.75, 0, TAU);
    g.fill();
    g.globalAlpha = 0.06;
    g.beginPath();
    g.arc(mx, my, mr, 0, TAU);
    g.fill();
    g.globalAlpha = 1;
    g.save();
    g.translate(mx, my);
    g.rotate(-0.35);
    g.beginPath();
    g.arc(0, 0, mr, -Math.PI / 2, Math.PI / 2);
    const k = 1 - 2 * N.lit;
    if (Math.abs(k) > 0.01) g.ellipse(0, 0, Math.abs(k) * mr, mr, 0, Math.PI / 2, -Math.PI / 2, k > 0);
    else g.lineTo(0, -mr);
    if (N.lit >= 0.999) {
      g.beginPath();
      g.arc(0, 0, mr, 0, TAU);
    }
    g.fillStyle = N.moon;
    g.fill();
    g.clip();
    g.fillStyle = N.moonShade;
    for (const [cx, cy, cr] of [[0.3, -0.35, 0.2], [0.45, 0.3, 0.14], [-0.2, 0.1, 0.24], [-0.45, -0.4, 0.1], [0.08, 0.55, 0.1], [0.7, -0.05, 0.08]]) {
      g.beginPath();
      g.arc(cx * mr, cy * mr, cr * mr, 0, TAU);
      g.fill();
    }
    g.restore();

    // Long flat clouds that stay.
    g.fillStyle = N.cloud;
    for (let i = 0; i < 4; i++) {
      const cw = (120 + R() * 160) * u;
      const ch = (7 + R() * 6) * u;
      const cx = R() * w;
      const cy = h * (0.3 + R() * 0.22);
      g.beginPath();
      g.roundRect(cx - cw / 2, cy, cw, ch, ch / 2);
      g.fill();
      g.beginPath();
      g.roundRect(cx - cw * 0.25, cy - ch * 0.75, cw * 0.45, ch, ch / 2);
      g.fill();
    }

    // Far mountains with pines on the crest and a few lit farms.
    const farY = (x) => h * 0.64 - h * 0.04 * Math.sin((x / w) * 5.3 + 1) - h * 0.018 * Math.sin((x / w) * 13 + 2);
    g.fillStyle = N.far;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, farY(x));
    g.lineTo(w, h);
    g.closePath();
    g.fill();
    for (let x = 4; x < w; x += (8 + G() * 10) * u) {
      const ph = (6 + G() * 8) * u;
      const by = farY(x) + 2 * u;
      g.beginPath();
      g.moveTo(x - ph * 0.32, by);
      g.lineTo(x, by - ph);
      g.lineTo(x + ph * 0.32, by);
      g.closePath();
      g.fill();
    }
    if (N.snow) {
      g.fillStyle = N.snowShade;
      g.globalAlpha = 0.5;
      g.beginPath();
      g.moveTo(0, farY(0) + 6 * u);
      for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, farY(x) + 1);
      for (let x = w + 6; x >= 0; x -= 6) g.lineTo(x, farY(x) + 5 * u + 3 * u * Math.sin(x * 0.05));
      g.closePath();
      g.fill();
      g.globalAlpha = 1;
    }
    g.fillStyle = N.farLight;
    for (let i = 0; i < 16; i++) {
      const x = G() * w;
      const y = farY(x) + (8 + G() * 30) * u;
      if (y > h * 0.72) continue;
      g.fillRect(Math.round(x), Math.round(y), 2 * u, 2 * u);
    }

    // The two slopes of the town.
    const leftY = (x) => h * 0.645 + h * 0.215 * smooth(clamp01(x / (w * 0.47)));
    const rightY = (x) => h * 0.625 + h * 0.235 * smooth(clamp01((w - x) / (w * 0.3)));
    const slope = (fn, x0, x1, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(x0, h);
      for (let x = x0; x <= x1; x += 6) g.lineTo(x, fn(x));
      g.lineTo(x1, fn(x1));
      g.lineTo(x1, h);
      g.closePath();
      g.fill();
    };

    const winRect = (x, y, ww, wh, lit, toggle) => {
      g.fillStyle = lit ? N.win : N.winDark;
      g.fillRect(Math.round(x), Math.round(y), Math.round(ww), Math.round(wh));
      if (lit) {
        // Window bars.
        g.fillStyle = N.beam;
        g.fillRect(Math.round(x + ww / 2 - 0.6), Math.round(y), 1.2, Math.round(wh));
      }
      if (toggle) meta.windows.push({ x: Math.round(x), y: Math.round(y), w: Math.round(ww), h: Math.round(wh), base: lit, on: lit, t: 2 + R() * 10 });
    };

    /** A Bosnian house: white walls, wooden upper floor jutting out, a steep hipped roof. */
    const house = (x, base, wd, ht, far) => {
      const wall = far ? N.wallBack : N.wall;
      const top = base - ht;
      const upper = top + ht * 0.45;
      g.fillStyle = wall;
      g.fillRect(x, top + ht * 0.4, wd, ht * 0.6 + 2);
      // The upper floor (doksat) juts out a little on wooden beams.
      const jut = wd * 0.07;
      g.fillRect(x - jut, top, wd + jut * 2, ht * 0.45);
      g.fillStyle = N.beam;
      g.fillRect(x - jut, upper - 1.5 * u, wd + jut * 2, 2.2 * u);
      // Flat shade on the right side.
      g.fillStyle = N.wallShade;
      g.globalAlpha = far ? 0.5 : 1;
      g.fillRect(x + wd * 0.78, top + ht * 0.45, wd * 0.22, ht * 0.55 + 2);
      g.fillRect(x + wd * 0.8 + jut, top, wd * 0.2, ht * 0.45);
      g.globalAlpha = 1;
      // Roof: steep and four-sided, eaves wide.
      const eave = wd * 0.16;
      const rh = ht * (0.75 + G() * 0.25);
      g.fillStyle = N.roof;
      g.beginPath();
      g.moveTo(x - jut - eave, top + 1);
      g.lineTo(x + wd * 0.36, top - rh);
      g.lineTo(x + wd * 0.64, top - rh);
      g.lineTo(x + wd + jut + eave, top + 1);
      g.closePath();
      g.fill();
      g.fillStyle = N.roofShade;
      g.beginPath();
      g.moveTo(x + wd * 0.64, top - rh);
      g.lineTo(x + wd + jut + eave, top + 1);
      g.lineTo(x + wd * 0.58, top + 1);
      g.closePath();
      g.fill();
      if (N.snow) {
        g.fillStyle = N.snow;
        g.beginPath();
        g.moveTo(x - jut - eave + 3 * u, top - 2 * u);
        g.lineTo(x + wd * 0.36, top - rh);
        g.lineTo(x + wd * 0.64, top - rh);
        g.lineTo(x + wd + jut + eave - 3 * u, top - 2 * u);
        g.lineTo(x + wd * 0.62, top - rh * 0.55);
        g.lineTo(x + wd * 0.38, top - rh * 0.62);
        g.closePath();
        g.fill();
        g.fillRect(x - jut - eave + 2 * u, top - 1 * u, wd + 2 * (jut + eave) - 4 * u, 2.4 * u);
      }
      // Chimney.
      if (G() < 0.6) {
        const cx = x + wd * (0.55 + G() * 0.15);
        g.fillStyle = N.roofShade;
        g.fillRect(cx, top - rh * 0.85, 4 * u, rh * 0.5);
        g.fillStyle = N.snow || N.beam;
        g.fillRect(cx - 1 * u, top - rh * 0.88, 6 * u, 2 * u);
      }
      // Windows: two up, one or two down. Some are lit.
      const ww = Math.max(3, wd * 0.16);
      const wh = Math.max(4, ht * 0.18);
      const litChance = far ? 0.38 : 0.5;
      for (const fx of [0.2, 0.62]) {
        const lit = G() < litChance;
        winRect(x + wd * fx, top + ht * 0.12, ww, wh, lit, !far && G() < 0.5);
      }
      if (wd > 26 * u) {
        const lit = G() < litChance * 0.7;
        winRect(x + wd * 0.2, top + ht * 0.58, ww, wh, lit, false);
      }
      // Door.
      g.fillStyle = N.beam;
      g.fillRect(x + wd * 0.6, base - ht * 0.32, wd * 0.18, ht * 0.32);
    };

    // Far rows of houses on both slopes.
    slope(leftY, 0, w * 0.5, N.hill2);
    slope(rightY, w * 0.66, w, N.hill2);
    for (let x = -10 * u; x < w * 0.43; x += (30 + G() * 16) * u) {
      if (x > w * 0.17 && x < w * 0.34) continue; // the mosque
      const wd = (22 + G() * 10) * u;
      house(x, leftY(x + wd / 2) + 4 * u, wd, (20 + G() * 8) * u, true);
    }
    for (let x = w * 0.74; x < w + 10 * u; x += (30 + G() * 14) * u) {
      if (x > w * 0.84 && x < w * 0.92) continue; // the small mosque
      const wd = (22 + G() * 10) * u;
      house(x, rightY(x + wd / 2) + 4 * u, wd, (20 + G() * 8) * u, true);
    }

    // The mosque on the left slope: hall, drum, dome, portico, tall minaret.
    const mosque = (cx, base, s, big) => {
      const hw = 46 * s;
      g.fillStyle = N.wall;
      g.fillRect(cx - hw, base - 40 * s, hw * 2, 42 * s);
      g.fillStyle = N.wallShade;
      g.fillRect(cx + hw * 0.55, base - 40 * s, hw * 0.45, 42 * s);
      // Drum and dome (lead grey), with the crescent finial.
      g.fillStyle = N.wall;
      g.fillRect(cx - 26 * s, base - 50 * s, 52 * s, 11 * s);
      g.fillStyle = N.stone;
      g.beginPath();
      g.ellipse(cx, base - 50 * s, 28 * s, 30 * s, 0, Math.PI, TAU);
      g.fill();
      g.fillStyle = N.stoneShade;
      g.beginPath();
      g.ellipse(cx, base - 50 * s, 28 * s, 30 * s, 0, Math.PI * 1.62, TAU);
      g.lineTo(cx, base - 50 * s);
      g.closePath();
      g.fill();
      if (N.snow) {
        g.fillStyle = N.snow;
        g.beginPath();
        g.ellipse(cx, base - 50 * s, 28 * s, 30 * s, 0, Math.PI * 1.15, Math.PI * 1.85);
        g.ellipse(cx, base - 58 * s, 20 * s, 18 * s, 0, Math.PI * 1.85, Math.PI * 1.15, true);
        g.closePath();
        g.fill();
      }
      g.fillStyle = N.win;
      g.fillRect(cx - 1 * s, base - 88 * s, 2 * s, 9 * s);
      g.beginPath();
      g.arc(cx, base - 91 * s, 4 * s, 0, TAU);
      g.fill();
      g.fillStyle = N.sky[N.sky.length - 2];
      g.beginPath();
      g.arc(cx + 1.6 * s, base - 91.8 * s, 3.4 * s, 0, TAU);
      g.fill();
      // Drum windows, lit.
      g.fillStyle = N.win;
      for (const dx of [-16, -6, 4, 14]) g.fillRect(cx + dx * s, base - 48 * s, 3 * s, 6 * s);
      // Portico: arches and three small domes.
      g.fillStyle = N.wall;
      g.fillRect(cx - hw - 4 * s, base - 22 * s, hw * 2 + 8 * s, 24 * s);
      g.fillStyle = N.stone;
      for (let i = 0; i < 3; i++) {
        const dx = cx - hw + (hw * 2 * (i + 0.5)) / 3;
        g.beginPath();
        g.ellipse(dx, base - 22 * s, 13 * s, 8 * s, 0, Math.PI, TAU);
        g.fill();
      }
      g.fillStyle = N.winDark;
      for (let i = 0; i < 5; i++) {
        const dx = cx - hw + 6 * s + ((hw * 2 - 12 * s) * i) / 4;
        g.beginPath();
        g.moveTo(dx - 5 * s, base + 2);
        g.lineTo(dx - 5 * s, base - 12 * s);
        g.quadraticCurveTo(dx, base - 19 * s, dx + 5 * s, base - 12 * s);
        g.lineTo(dx + 5 * s, base + 2);
        g.closePath();
        g.fill();
      }
      g.fillStyle = N.win;
      g.fillRect(cx - 3 * s, base - 10 * s, 6 * s, 10 * s);
      // Minaret: square base, slim shaft, the balcony (šerefe), a cone.
      const mxx = cx + hw + 12 * s;
      const tall = (big ? 168 : 118) * s;
      const mw = 7 * s;
      g.fillStyle = N.wall;
      g.fillRect(mxx - mw * 1.4, base - 26 * s, mw * 2.8, 28 * s);
      g.fillRect(mxx - mw, base - tall * 0.78, mw * 2, tall * 0.78 - 20 * s);
      g.fillStyle = N.wallShade;
      g.fillRect(mxx + mw * 0.3, base - tall * 0.78, mw * 0.7, tall * 0.78 - 20 * s);
      const bal = base - tall * 0.7;
      g.fillStyle = N.stoneShade;
      g.beginPath();
      g.moveTo(mxx - mw, bal + 9 * s);
      g.lineTo(mxx - mw * 1.9, bal);
      g.lineTo(mxx + mw * 1.9, bal);
      g.lineTo(mxx + mw, bal + 9 * s);
      g.closePath();
      g.fill();
      g.fillStyle = N.stoneLight;
      g.fillRect(mxx - mw * 1.9, bal - 3 * s, mw * 3.8, 3.2 * s);
      g.fillStyle = N.win;
      g.fillRect(mxx - mw * 0.35, bal - 13 * s, mw * 0.7, 6 * s);
      // Upper shaft and cone.
      g.fillStyle = N.wall;
      g.fillRect(mxx - mw * 0.8, base - tall * 0.9, mw * 1.6, tall * 0.2 - 3 * s);
      g.fillStyle = N.stone;
      g.beginPath();
      g.moveTo(mxx - mw * 1.05, base - tall * 0.9 + 1);
      g.lineTo(mxx, base - tall * 1.12);
      g.lineTo(mxx + mw * 1.05, base - tall * 0.9 + 1);
      g.closePath();
      g.fill();
      g.fillStyle = N.stoneShade;
      g.beginPath();
      g.moveTo(mxx, base - tall * 1.12);
      g.lineTo(mxx + mw * 1.05, base - tall * 0.9 + 1);
      g.lineTo(mxx + mw * 0.2, base - tall * 0.9 + 1);
      g.closePath();
      g.fill();
      if (N.snow) {
        g.fillStyle = N.snow;
        g.fillRect(mxx - mw * 1.9, bal - 4.5 * s, mw * 3.8, 2 * s);
      }
      g.fillStyle = N.win;
      g.fillRect(mxx - 0.8 * s, base - tall * 1.19, 1.6 * s, tall * 0.08);
      g.beginPath();
      g.arc(mxx, base - tall * 1.2, 3.2 * s, 0, TAU);
      g.fill();
      g.fillStyle = N.sky[2];
      g.beginPath();
      g.arc(mxx + 1.3 * s, base - tall * 1.205, 2.6 * s, 0, TAU);
      g.fill();
      return { x: mxx, y: bal - 2 * s };
    };
    const mosqueX = w * 0.25;
    const minA = mosque(mosqueX, leftY(mosqueX) + 10 * u, u, true);
    mosque(w * 0.86, rightY(w * 0.86) + 8 * u, u * 0.62, false);

    // Near rows of houses, a little bigger and brighter.
    slope((x) => leftY(x) + 26 * u, -10, w * 0.5, N.hill);
    slope((x) => rightY(x) + 24 * u, w * 0.66, w, N.hill);
    for (let x = -6 * u; x < w * 0.45; x += (36 + G() * 18) * u) {
      if (x > w * 0.2 && x < w * 0.31) continue;
      const wd = (28 + G() * 12) * u;
      house(x, leftY(x + wd / 2) + 34 * u, wd, (26 + G() * 10) * u, false);
    }
    for (let x = w * 0.72; x < w + 10 * u; x += (36 + G() * 16) * u) {
      const wd = (28 + G() * 12) * u;
      house(x, rightY(x + wd / 2) + 30 * u, wd, (26 + G() * 10) * u, false);
    }

    // Cypresses and round trees among the houses.
    const cypress = (x, base, ht) => {
      g.fillStyle = N.tree;
      g.beginPath();
      g.moveTo(x, base - ht);
      g.quadraticCurveTo(x + ht * 0.16, base - ht * 0.5, x + ht * 0.08, base);
      g.lineTo(x - ht * 0.08, base);
      g.quadraticCurveTo(x - ht * 0.16, base - ht * 0.5, x, base - ht);
      g.fill();
      if (N.snow) {
        g.fillStyle = N.snowShade;
        g.beginPath();
        g.moveTo(x, base - ht);
        g.quadraticCurveTo(x - ht * 0.1, base - ht * 0.75, x - ht * 0.11, base - ht * 0.55);
        g.lineTo(x - ht * 0.03, base - ht * 0.7);
        g.closePath();
        g.fill();
      }
    };
    const roundTree = (x, base, r) => {
      g.fillStyle = N.tree;
      g.fillRect(x - 1.5 * u, base - r, 3 * u, r);
      g.beginPath();
      g.arc(x - r * 0.45, base - r * 1.1, r * 0.7, 0, TAU);
      g.arc(x + r * 0.45, base - r * 1.05, r * 0.72, 0, TAU);
      g.arc(x, base - r * 1.6, r * 0.78, 0, TAU);
      g.fill();
      g.fillStyle = N.treeLight;
      g.beginPath();
      g.arc(x - r * 0.25, base - r * 1.85, r * 0.42, 0, TAU);
      g.arc(x - r * 0.7, base - r * 1.3, r * 0.3, 0, TAU);
      g.fill();
      if (N.snow) {
        g.fillStyle = N.snow;
        g.beginPath();
        g.ellipse(x - r * 0.1, base - r * 2.25, r * 0.5, r * 0.16, 0, 0, TAU);
        g.ellipse(x - r * 0.75, base - r * 1.7, r * 0.3, r * 0.1, 0, 0, TAU);
        g.fill();
      }
    };
    cypress(w * 0.16, leftY(w * 0.16) + 30 * u, 62 * u);
    cypress(w * 0.335, leftY(w * 0.335) + 30 * u, 54 * u);
    cypress(w * 0.355, leftY(w * 0.355) + 32 * u, 42 * u);
    roundTree(w * 0.41, leftY(w * 0.41) + 34 * u, 15 * u);
    roundTree(w * 0.78, rightY(w * 0.78) + 32 * u, 14 * u);
    cypress(w * 0.95, rightY(w * 0.95) + 30 * u, 50 * u);

    // The river.
    const riverY = h * 0.87;
    meta.riverY = riverY;
    for (let i = 0; i < N.river.length; i++) {
      const y0 = riverY + ((h - riverY) * i) / N.river.length;
      g.fillStyle = N.river[i];
      g.fillRect(0, Math.round(y0), w, Math.ceil((h - riverY) / N.river.length) + 1);
    }
    // Stone banks.
    g.fillStyle = N.stoneShade;
    g.fillRect(0, riverY - 3 * u, w, 4 * u);

    // The old bridge: one high pointed arch between two towers.
    const bx0 = w * 0.48;
    const bx1 = w * 0.705;
    const bmid = (bx0 + bx1) / 2;
    const deck = h * 0.745;
    const span = bx1 - bx0;
    const archTop = deck + 9 * u;
    meta.bridge = { x0: bx0, x1: bx1, deck };
    // Reflection first, squashed, cut by thin lines of water.
    g.fillStyle = N.stoneShade;
    g.globalAlpha = 0.35;
    g.beginPath();
    g.moveTo(bx0 - 16 * u, riverY);
    g.lineTo(bx0 - 16 * u, riverY + 30 * u);
    g.quadraticCurveTo(bmid, riverY + (riverY - deck) * 0.55, bx1 + 16 * u, riverY + 30 * u);
    g.lineTo(bx1 + 16 * u, riverY);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = N.river[1];
    g.beginPath();
    g.moveTo(bx0 + 4 * u, riverY);
    g.quadraticCurveTo(bmid, riverY + (riverY - archTop) * 0.62, bx1 - 4 * u, riverY);
    g.closePath();
    g.fill();
    // Abutments, stepping down to the water.
    g.fillStyle = N.stoneShade;
    g.fillRect(bx0 - 30 * u, deck + 4 * u, 34 * u, riverY - deck);
    g.fillRect(bx1 - 4 * u, deck + 4 * u, 34 * u, riverY - deck);
    // The arch: deck on top, the pointed opening below.
    g.fillStyle = N.stone;
    g.beginPath();
    g.moveTo(bx0 - 4 * u, deck + 12 * u);
    g.quadraticCurveTo(bmid, deck - 30 * u, bx1 + 4 * u, deck + 12 * u);
    g.lineTo(bx1 + 4 * u, riverY);
    g.lineTo(bx1 - 4 * u, riverY);
    g.bezierCurveTo(bx1 - span * 0.1, deck + 30 * u, bmid + span * 0.12, archTop, bmid, archTop);
    g.bezierCurveTo(bmid - span * 0.12, archTop, bx0 + span * 0.1, deck + 30 * u, bx0 + 4 * u, riverY);
    g.lineTo(bx0 - 4 * u, riverY);
    g.closePath();
    g.fill();
    // Arch ring of stones.
    g.strokeStyle = N.stoneLight;
    g.lineWidth = 2.2 * u;
    g.beginPath();
    g.moveTo(bx0 + 4 * u, riverY);
    g.bezierCurveTo(bx0 + span * 0.1, deck + 30 * u, bmid - span * 0.12, archTop, bmid, archTop);
    g.bezierCurveTo(bmid + span * 0.12, archTop, bx1 - span * 0.1, deck + 30 * u, bx1 - 4 * u, riverY);
    g.stroke();
    g.strokeStyle = N.stoneShade;
    g.lineWidth = 1.2 * u;
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      // A point on the arch, and a short stone joint outwards from it.
      const ax = bx0 + 4 * u + (bx1 - bx0 - 8 * u) * t;
      const ay = riverY - (riverY - archTop) * Math.pow(Math.sin(Math.PI * t), 0.55);
      const nx = (t - 0.5) * 0.9;
      g.beginPath();
      g.moveTo(ax, ay - 1 * u);
      g.lineTo(ax + nx * 6 * u, ay - 7 * u);
      g.stroke();
    }
    // Parapet along the hump.
    g.strokeStyle = N.stoneLight;
    g.lineWidth = 3 * u;
    g.beginPath();
    g.moveTo(bx0 - 30 * u, deck + 5 * u);
    g.lineTo(bx0 - 4 * u, deck + 6 * u);
    g.quadraticCurveTo(bmid, deck - 36 * u, bx1 + 4 * u, deck + 6 * u);
    g.lineTo(bx1 + 30 * u, deck + 5 * u);
    g.stroke();
    if (N.snow) {
      g.strokeStyle = N.snow;
      g.lineWidth = 2 * u;
      g.beginPath();
      g.moveTo(bx0 - 4 * u, deck + 4 * u);
      g.quadraticCurveTo(bmid, deck - 38 * u, bx1 + 4 * u, deck + 4 * u);
      g.stroke();
    }
    // Two towers: a square one on the left, a round one on the right.
    const tower = (x, top, tw, round) => {
      g.fillStyle = N.stone;
      g.fillRect(x, top, tw, riverY - top);
      g.fillStyle = N.stoneShade;
      g.fillRect(x + tw * 0.68, top, tw * 0.32, riverY - top);
      if (round) {
        g.fillStyle = N.stone;
        g.beginPath();
        g.ellipse(x + tw / 2, top, tw / 2, tw * 0.18, 0, Math.PI, TAU);
        g.fill();
        g.fillStyle = N.roof;
        g.beginPath();
        g.moveTo(x - 3 * u, top + 1);
        g.lineTo(x + tw / 2, top - tw * 0.5);
        g.lineTo(x + tw + 3 * u, top + 1);
        g.closePath();
        g.fill();
      } else {
        g.fillStyle = N.roof;
        g.beginPath();
        g.moveTo(x - 4 * u, top + 1);
        g.lineTo(x + tw * 0.3, top - tw * 0.42);
        g.lineTo(x + tw * 0.7, top - tw * 0.42);
        g.lineTo(x + tw + 4 * u, top + 1);
        g.closePath();
        g.fill();
      }
      g.fillStyle = N.roofShade;
      g.beginPath();
      g.moveTo(x + tw * 0.55, top + 1);
      g.lineTo(x + tw * (round ? 0.5 : 0.7), top - tw * (round ? 0.5 : 0.42));
      g.lineTo(x + tw + (round ? 3 : 4) * u, top + 1);
      g.closePath();
      g.fill();
      if (N.snow) {
        g.fillStyle = N.snow;
        g.fillRect(x - 3 * u, top - 1 * u, tw + 6 * u, 2.4 * u);
      }
      // Slit windows, one lit.
      g.fillStyle = N.winDark;
      g.fillRect(x + tw * 0.4, top + 12 * u, 3 * u, 8 * u);
      g.fillRect(x + tw * 0.4, top + 30 * u, 3 * u, 8 * u);
      g.fillStyle = N.win;
      g.fillRect(x + tw * 0.4, top + (round ? 12 : 30) * u, 3 * u, 8 * u);
    };
    tower(bx0 - 32 * u, deck - 24 * u, 26 * u, false);
    tower(bx1 + 6 * u, deck - 30 * u, 26 * u, true);

    // Reflections of lit windows: short warm dashes under the slopes.
    g.fillStyle = N.win;
    for (const wdw of meta.windows) {
      if (!wdw.base) continue;
      const ry = riverY + (riverY - wdw.y) * 0.35;
      if (ry > h - 4) continue;
      g.globalAlpha = 0.35;
      g.fillRect(wdw.x - 2, Math.round(ry), wdw.w + 4, 1.5 * u);
      g.globalAlpha = 0.2;
      g.fillRect(wdw.x, Math.round(ry + 4 * u), wdw.w, 1.2 * u);
    }
    g.globalAlpha = 1;
    // Moon path on the water.
    g.fillStyle = N.moon;
    for (let i = 0; i < 6; i++) {
      g.globalAlpha = 0.28 - i * 0.03;
      const lw = (34 - i * 3) * u;
      g.fillRect(mx - lw / 2 + (i % 2 ? 6 : -6) * u, riverY + (6 + i * 10) * u, lw, 1.6 * u);
    }
    g.globalAlpha = 1;
    // Thin lines across the water.
    g.fillStyle = N.riverLine;
    for (let y = riverY + 8 * u; y < h; y += (9 + (y - riverY) * 0.18) * u) {
      for (let x = (G() * 40 - 40) * u; x < w; x += (60 + G() * 90) * u) {
        g.fillRect(Math.round(x), Math.round(y), (20 + G() * 40) * u, 1.2 * u);
      }
    }

    // Lights strung from the minaret down to the bridge tower.
    if (N.garland) {
      const ax = minA.x;
      const ay = minA.y;
      const ex = bx0 - 20 * u;
      const ey = deck - 26 * u;
      g.strokeStyle = N.beam;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(ax, ay);
      g.quadraticCurveTo((ax + ex) / 2, Math.max(ay, ey) + 46 * u, ex, ey);
      g.stroke();
      const cols = ['#ffd75e', '#ff8a7a', '#8fe0c8', '#ffd75e', '#b9a6ff'];
      for (let i = 1; i < 22; i++) {
        const t = i / 22;
        const qx = (1 - t) * (1 - t) * ax + 2 * (1 - t) * t * ((ax + ex) / 2) + t * t * ex;
        const qy = (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * (Math.max(ay, ey) + 46 * u) + t * t * ey;
        g.fillStyle = cols[i % cols.length];
        g.beginPath();
        g.arc(qx, qy + 2.5 * u, 2.4 * u, 0, TAU);
        g.fill();
      }
      meta.garland = { ax, ay, ex, ey, cx: (ax + ex) / 2, cy: Math.max(ay, ey) + 46 * u };
    }

    // The near roof in the bottom-left corner, where the cat sits.
    const rx1 = w * 0.2;
    const ridgeY = h * 0.835;
    g.fillStyle = N.fore;
    g.beginPath();
    g.moveTo(-4, h);
    g.lineTo(-4, ridgeY + 6 * u);
    g.lineTo(rx1, ridgeY);
    g.lineTo(rx1 + w * 0.09, h);
    g.closePath();
    g.fill();
    // Rows of round tiles.
    g.fillStyle = N.foreTile;
    for (let row = 1; row < 6; row++) {
      const y = ridgeY + row * 15 * u;
      const xEnd = rx1 + (w * 0.09 * (y - ridgeY)) / (h - ridgeY);
      for (let x = (row % 2) * 7 * u; x < xEnd - 8 * u; x += 14 * u) {
        g.beginPath();
        g.arc(x + 7 * u, y, 7 * u, 0, Math.PI);
        g.fill();
      }
    }
    // Ridge tiles.
    g.fillStyle = N.foreTile;
    g.beginPath();
    g.moveTo(-4, ridgeY + 3 * u);
    g.lineTo(rx1, ridgeY - 3 * u);
    g.lineTo(rx1 + 4 * u, ridgeY + 3 * u);
    g.lineTo(-4, ridgeY + 9 * u);
    g.closePath();
    g.fill();
    if (N.snow) {
      g.fillStyle = N.snow;
      g.beginPath();
      g.moveTo(-4, ridgeY + 2 * u);
      g.lineTo(rx1, ridgeY - 4 * u);
      g.lineTo(rx1 + 12 * u, ridgeY + 20 * u);
      g.lineTo(rx1 + 4 * u, ridgeY + 6 * u);
      g.lineTo(-4, ridgeY + 10 * u);
      g.closePath();
      g.fill();
    }
    // Chimney with a cap.
    const chx = w * 0.135;
    const chy = ridgeY - 30 * u;
    g.fillStyle = N.wallShade;
    g.fillRect(chx, chy, 18 * u, 34 * u);
    g.fillStyle = N.wallBack;
    g.fillRect(chx + 12 * u, chy, 6 * u, 34 * u);
    g.fillStyle = N.winDark;
    g.fillRect(chx + 3 * u, chy - 6 * u, 3 * u, 6 * u);
    g.fillRect(chx + 12 * u, chy - 6 * u, 3 * u, 6 * u);
    g.fillStyle = N.roof;
    g.beginPath();
    g.moveTo(chx - 5 * u, chy - 5 * u);
    g.lineTo(chx + 9 * u, chy - 15 * u);
    g.lineTo(chx + 23 * u, chy - 5 * u);
    g.closePath();
    g.fill();
    if (N.snow) {
      g.fillStyle = N.snow;
      g.beginPath();
      g.moveTo(chx - 3 * u, chy - 7 * u);
      g.lineTo(chx + 9 * u, chy - 16 * u);
      g.lineTo(chx + 21 * u, chy - 7 * u);
      g.lineTo(chx + 9 * u, chy - 12 * u);
      g.closePath();
      g.fill();
    }
    meta.chimney = { x: chx + 9 * u, y: chy - 16 * u };
    meta.cat = { x: w * 0.065, y: ridgeY + 4.2 * u, s: u };

    // Leaves of a near tree in the bottom-right corner.
    const lumps = [[24, -8, 44], [-22, -18, 30], [-56, 6, 26], [4, -58, 30], [-26, -52, 22], [-76, 24, 20], [36, -86, 24]];
    g.fillStyle = N.fore;
    g.beginPath();
    for (const [lx, ly, lr] of lumps) {
      g.moveTo(w + lx * u + lr * u, h + ly * u);
      g.arc(w + lx * u, h + ly * u, lr * u, 0, TAU);
    }
    g.fill();
    // Moonlight (or snow) along the tops of the leaves.
    g.fillStyle = N.snow ? N.snowShade : N.foreTile;
    g.beginPath();
    for (const [lx, ly, lr] of lumps) {
      const cx = w + lx * u;
      const cy = h + ly * u;
      g.moveTo(cx - lr * 0.85 * u, cy - lr * 0.3 * u);
      g.arc(cx, cy, lr * u, Math.PI * 1.1, Math.PI * 1.6);
      g.quadraticCurveTo(cx - lr * 0.3 * u, cy - lr * 0.55 * u, cx - lr * 0.85 * u, cy - lr * 0.3 * u);
    }
    g.fill();

    // Where fireflies wander: over the river banks and the trees.
    const FR = rng(99);
    for (let i = 0; i < 16; i++) {
      const left = i < 6;
      meta.flies.push({
        x: left ? w * (0.26 + FR() * 0.2) : w * (0.72 + FR() * 0.26),
        y: left ? h * (0.78 + FR() * 0.12) : h * (0.74 + FR() * 0.2),
        ph: FR() * TAU,
        sp: 0.5 + FR() * 0.8,
      });
    }
    for (let i = 0; i < 14; i++) {
      meta.glints.push({ x: FR() * w, y: riverY + (6 + FR() * (h - riverY - 10)), len: (10 + FR() * 26) * u, ph: FR() * TAU, sp: 0.6 + FR() * 1.2 });
    }
    return { c, meta };
  }

  NNApps.register({
    id: 'lanterns',
    mount(el, ctx) {
      const { sound, palette: P, kit, store } = ctx;
      let disposed = false;
      let raf = 0;
      let lastNow = 0;
      let lastDraw = 0;
      let w = 0;
      let h = 0;
      let dpr = 1;
      let rect = null;

      // ---- sprites (rebuilt only when the pixel density changes) ----
      let spriteScale = 0;
      let bodies = [];
      let flickers = [];
      let flame = null;
      let twinkleW = null;
      let twinkleG = null;
      let leaves = [];
      let plus1 = null;
      let plus5 = null;
      let clouds = [];
      let card = null;

      const CARD_W = 440;
      const CARD_H = 340;

      const buildSprites = () => {
        const S = Math.min(2, dpr) * 1.2;
        if (S === spriteScale) return;
        spriteScale = S;
        bodies = KINDS.map((k) => lanternBody(k, S));
        flickers = KINDS.map((k) => lanternFlicker(k, S));
        flame = flameSprite(S);
        twinkleW = twinkleSprite('#f4f1ff', S);
        twinkleG = twinkleSprite('#ffd75e', S);
        leaves = [leafSprite('#d9792b', '#9a4a17', S), leafSprite('#e8b23a', '#a6701a', S), leafSprite('#b8432c', '#7a2618', S)];
        plus1 = textSprite('+1', 26, '#fff6e0', S, P.font);
        plus5 = textSprite('+5', 36, '#ffd75e', S, P.font);
        card = cardSprite(CARD_W, CARD_H, Math.min(2, dpr));
      };

      // ---- nights ----
      let night = (Number(store.get('night', 0)) || 0) % NIGHTS.length;
      let N = NIGHTS[night];
      const towns = new Map(); // night -> { c, meta }, for the current size
      let town = null;

      const useNight = (n) => {
        night = n;
        N = NIGHTS[n];
        if (!towns.has(n)) towns.set(n, paintTown(w, h, N, Math.min(2, dpr), n));
        town = towns.get(n);
        clouds = [cloudSprite(N.cloud, 150, Math.min(2, dpr), 3 + n), cloudSprite(N.cloud, 110, Math.min(2, dpr), 9 + n)];
        resetAmbient();
      };

      // ---- state ----
      let phase = 'start'; // start | play | ending | result
      let phaseT0 = 0; // performance.now() when the phase began
      let best = Number(store.get('best', 0)) || 0;
      let score = 0;
      let scoreText = '0';
      let scoreBump = -10;
      let lives = LIVES;
      let lostIndex = -1;
      let lostAt = -10;
      let clock = 0; // play seconds
      let world = 0; // seconds for the living things, always running
      let spawnIn = 0;
      let lastGoldenAt = 0;
      let lastSpawnX = -1;
      let combo = 0;
      let lastReleaseAt = -10;
      let newBest = false;
      let pressed = null; // the button under a finger
      let shakeT = 0;
      let shakeAmp = 0;
      let lookX = 0; // where the cat looks, -1..1
      let lookTarget = 0;
      let roundsPlayed = 0;
      const downs = new Map(); // pointerId -> button

      const lanterns = [];
      for (let i = 0; i < MAX_LANTERNS; i++) {
        lanterns.push({ on: false, state: 0, kind: 0, x0: 0, x: 0, y: 0, vy: 0, vx: 0, s: 1, ph: 0, sa: 0, sw: 1, age: 0, bt: 0, alpha: 1, twinkleIn: 0 });
      }
      const live = []; // active lanterns, far ones first

      // Paper confetti and sparkles: one flat pool, no allocation while playing.
      const pX = new Float32Array(MAX_PARTICLES);
      const pY = new Float32Array(MAX_PARTICLES);
      const pVX = new Float32Array(MAX_PARTICLES);
      const pVY = new Float32Array(MAX_PARTICLES);
      const pAge = new Float32Array(MAX_PARTICLES);
      const pLife = new Float32Array(MAX_PARTICLES);
      const pSize = new Float32Array(MAX_PARTICLES);
      const pRot = new Float32Array(MAX_PARTICLES);
      const pVR = new Float32Array(MAX_PARTICLES);
      const pCol = new Uint8Array(MAX_PARTICLES);
      const pShape = new Uint8Array(MAX_PARTICLES); // 0 paper, 1 triangle, 2 white star, 3 gold star
      let pCursor = 0;
      let pActive = 0;

      // Freed lights: each released lantern's flame climbs up and stays as a star.
      const stars = [];
      for (let i = 0; i < MAX_STARS; i++) stars.push({ on: false, x0: 0, y0: 0, x: 0, y: 0, tx: 0, ty: 0, t: 0, ph: 0, gold: false });
      let starCursor = 0;

      // Rings, floating points, touch ripples.
      const fx = [];
      for (let i = 0; i < MAX_FX; i++) fx.push({ on: false, type: 0, x: 0, y: 0, t: 0, dur: 1, k: 0, s: 1 });
      const FX_RING = 2;
      const FX_TEXT1 = 3;
      const FX_TEXT5 = 4;
      const FX_RIPPLE = 5;
      const FX_LOST = 6;

      const addFx = (type, x, y, dur, k = 0, s = 1) => {
        let slot = null;
        let oldest = null;
        for (const f of fx) {
          if (!f.on) {
            slot = f;
            break;
          }
          if (!oldest || f.t > oldest.t) oldest = f;
        }
        slot = slot || oldest;
        slot.on = true;
        slot.type = type;
        slot.x = x;
        slot.y = y;
        slot.t = 0;
        slot.dur = dur;
        slot.k = k;
        slot.s = s;
      };

      const addParticle = (x, y, vx, vy, life, size, col, shape) => {
        for (let n = 0; n < MAX_PARTICLES; n++) {
          const i = pCursor;
          pCursor = (pCursor + 1) % MAX_PARTICLES;
          if (pLife[i] > 0) continue;
          pX[i] = x;
          pY[i] = y;
          pVX[i] = vx;
          pVY[i] = vy;
          pAge[i] = 0;
          pLife[i] = life;
          pSize[i] = size;
          pRot[i] = Math.random() * TAU;
          pVR[i] = (Math.random() - 0.5) * 14;
          pCol[i] = col;
          pShape[i] = shape;
          pActive++;
          return;
        }
      };

      /** The lantern pops: paper bits fly out, flutter and fall. */
      const burstParticles = (x, y, k, s, count, speed) => {
        const golden = k === GOLDEN;
        for (let n = 0; n < count; n++) {
          const a = Math.random() * TAU;
          const d = Math.sqrt(Math.random());
          const v = speed * (0.35 + 0.65 * d) * (0.7 + Math.random() * 0.5);
          let shape = n % 5 === 0 ? 1 : 0;
          let col = k * 3 + (n % 3);
          if (n % 7 === 3) col = CREAM;
          if (golden && n % 4 === 0) {
            shape = 3;
            col = CREAM + 1;
          } else if (n % 9 === 0) {
            shape = 2;
          }
          addParticle(x + Math.cos(a) * d * 20 * s, y + Math.sin(a) * d * 26 * s, Math.cos(a) * v, Math.sin(a) * v - 90, 1.1 + Math.random() * 0.8, (shape >= 2 ? 7 : 4) + Math.random() * 4, col, shape);
        }
      };

      const freeLight = (x, y, golden) => {
        const S = stars[starCursor];
        starCursor = (starCursor + 1) % MAX_STARS;
        S.on = true;
        S.x0 = x;
        S.y0 = y;
        S.x = x;
        S.y = y;
        S.tx = 40 + Math.random() * (w - 80);
        S.ty = 70 + Math.random() * h * 0.36;
        S.t = 0;
        S.ph = Math.random() * TAU;
        S.gold = golden;
      };

      const clearPlay = () => {
        for (const L of lanterns) L.on = false;
        live.length = 0;
        pLife.fill(0);
        pActive = 0;
        for (const f of fx) f.on = false;
        for (const s of stars) s.on = false;
        starCursor = 0;
      };

      // ---- the living town ----
      const SNOW = 70;
      const sX = new Float32Array(SNOW);
      const sY = new Float32Array(SNOW);
      const sV = new Float32Array(SNOW);
      const sP = new Float32Array(SNOW);
      const sS = new Float32Array(SNOW);
      const LEAVES = 12;
      const lfX = new Float32Array(LEAVES);
      const lfY = new Float32Array(LEAVES);
      const lfV = new Float32Array(LEAVES);
      const lfR = new Float32Array(LEAVES);
      const lfP = new Float32Array(LEAVES);
      const lfK = new Uint8Array(LEAVES);
      const SMOKE = 6;
      const smT = new Float32Array(SMOKE);
      const birds = { on: false, t: 0, next: 4, y: 0, dir: 1 };
      const shoot = { on: false, t: 0, next: 6, x: 0, y: 0 };
      const cat = { blinkIn: 3, blink: 0, earIn: 5, ear: 0 };
      const cloudX = [0, 0];

      function resetAmbient() {
        for (let i = 0; i < SNOW; i++) {
          sX[i] = Math.random() * w;
          sY[i] = Math.random() * h;
          sV[i] = 18 + Math.random() * 30;
          sP[i] = Math.random() * TAU;
          sS[i] = Math.random() < 0.3 ? 3 : 2;
        }
        for (let i = 0; i < LEAVES; i++) {
          lfX[i] = Math.random() * w;
          lfY[i] = Math.random() * h;
          lfV[i] = 26 + Math.random() * 24;
          lfR[i] = Math.random() * TAU;
          lfP[i] = Math.random() * TAU;
          lfK[i] = i % 3;
        }
        for (let i = 0; i < SMOKE; i++) smT[i] = i / SMOKE;
        cloudX[0] = w * 0.1;
        cloudX[1] = w * 0.62;
        birds.on = false;
        birds.next = 3;
        shoot.on = false;
        shoot.next = 5 + Math.random() * 6;
      }

      const updateAmbient = (dt) => {
        world += dt;
        const life = N.life;
        if (life === 'snow') {
          for (let i = 0; i < SNOW; i++) {
            sY[i] += sV[i] * dt;
            sX[i] += Math.sin(world * 0.8 + sP[i]) * 12 * dt;
            if (sY[i] > h) {
              sY[i] = -4;
              sX[i] = Math.random() * w;
            }
          }
        } else if (life === 'leaves') {
          for (let i = 0; i < LEAVES; i++) {
            lfY[i] += lfV[i] * dt;
            lfX[i] += (Math.sin(world * 1.1 + lfP[i]) * 30 - 12) * dt;
            lfR[i] += Math.sin(world * 1.7 + lfP[i]) * 2.4 * dt;
            if (lfY[i] > h + 10 || lfX[i] < -20) {
              lfY[i] = -10;
              lfX[i] = Math.random() * w * 1.1;
            }
          }
        } else if (life === 'swallows') {
          if (!birds.on) {
            birds.next -= dt;
            if (birds.next <= 0) {
              birds.on = true;
              birds.t = 0;
              birds.y = h * (0.2 + Math.random() * 0.25);
              birds.dir = Math.random() < 0.5 ? 1 : -1;
            }
          } else {
            birds.t += dt;
            if (birds.t > 9) {
              birds.on = false;
              birds.next = 6 + Math.random() * 6;
            }
          }
        }
        if (N.smoke) for (let i = 0; i < SMOKE; i++) smT[i] = (smT[i] + dt * 0.25) % 1;
        if (life !== 'swallows') {
          if (!shoot.on) {
            shoot.next -= dt;
            if (shoot.next <= 0) {
              shoot.on = true;
              shoot.t = 0;
              shoot.x = w * (0.3 + Math.random() * 0.65);
              shoot.y = h * (0.05 + Math.random() * 0.2);
            }
          } else {
            shoot.t += dt;
            if (shoot.t > 0.7) {
              shoot.on = false;
              shoot.next = 9 + Math.random() * 12;
            }
          }
        }
        // Lights in the houses go on and off now and then.
        for (const wdw of town.meta.windows) {
          wdw.t -= dt;
          if (wdw.t <= 0) {
            wdw.on = !wdw.on;
            wdw.t = wdw.on ? 6 + Math.random() * 14 : 3 + Math.random() * 7;
          }
        }
        cloudX[0] += 5 * dt;
        cloudX[1] += 3.2 * dt;
        for (let i = 0; i < 2; i++) if (cloudX[i] > w + 20) cloudX[i] = -170;
        // The cat blinks, flicks an ear, and follows the lanterns.
        cat.blinkIn -= dt;
        if (cat.blinkIn <= 0) {
          cat.blink = 0.16;
          cat.blinkIn = 2.5 + Math.random() * 4;
        }
        if (cat.blink > 0) cat.blink -= dt;
        cat.earIn -= dt;
        if (cat.earIn <= 0) {
          cat.ear = 0.25;
          cat.earIn = 4 + Math.random() * 6;
        }
        if (cat.ear > 0) cat.ear -= dt;
        lookX += (lookTarget - lookX) * Math.min(1, dt * 4);
        if (shakeT > 0) shakeT -= dt;
        if (phase === 'play' || phase === 'ending' || phase === 'result') {
          for (const S of stars) {
            if (!S.on) continue;
            S.t += dt;
            const k = easeOut(clamp01(S.t / 1.3));
            S.x = S.x0 + (S.tx - S.x0) * k;
            S.y = S.y0 + (S.ty - S.y0) * k;
          }
        }
      };

      // ---- sound ----
      const pan = (x) => (w ? Math.max(-0.7, Math.min(0.7, (x / w - 0.5) * 1.2)) : 0);
      const pluck = (step, x) => {
        const p = pan(x);
        sound.chime(sound.penta(step, 67), { vol: 0.19, dur: 0.6, pan: p, echo: 0.3 });
        sound.tone({ freq: sound.penta(step + 5, 67), type: 'triangle', dur: 0.09, vol: 0.05, echo: 0, pan: p });
        sound.noise({ dur: 0.06, vol: 0.05, type: 'bandpass', freq: 3200, q: 1.4, pan: p });
      };
      const goldenSound = (x) => {
        const p = pan(x);
        [7, 9, 11, 12, 14].forEach((s, i) => sound.chime(sound.penta(s, 67), { vol: 0.13, dur: 0.7, when: i * 0.05, pan: p }));
        sound.noise({ dur: 0.7, vol: 0.035, type: 'highpass', freq: 6000, sweep: 11000, attack: 0.02, pan: p, echo: 0.2 });
      };
      const lostSound = (x) => {
        sound.tone({ freq: 220, type: 'sine', dur: 0.55, vol: 0.12, glide: 196, echo: 0.15, pan: pan(x) });
        sound.tone({ freq: 165, type: 'sine', dur: 0.7, vol: 0.06, when: 0.08, echo: 0.1, pan: pan(x) });
      };

      // ---- the round ----
      const difficulty = () => {
        const ramp = 1 - Math.exp(-clock / 70);
        const speed = Math.min(235, 58 + 95 * ramp + clock * 0.35);
        const every = 0.4 + 0.95 * Math.exp(-clock / 50);
        return { speed, every };
      };

      const spawn = () => {
        let L = null;
        for (const c of lanterns) {
          if (!c.on) {
            L = c;
            break;
          }
        }
        if (!L) return;
        const { speed } = difficulty();
        const golden = clock > 8 && clock - lastGoldenAt > 9 && Math.random() < 0.08;
        if (golden) lastGoldenAt = clock;
        const minX = Math.min(w * 0.5, 120);
        const maxX = Math.max(w * 0.5, w - 170);
        let x = minX + Math.random() * (maxX - minX);
        for (let tries = 0; tries < 3 && lastSpawnX >= 0 && Math.abs(x - lastSpawnX) < 110; tries++) {
          x = minX + Math.random() * (maxX - minX);
        }
        lastSpawnX = x;
        L.on = true;
        L.state = RISE;
        L.kind = golden ? GOLDEN : Math.floor(Math.random() * NORMAL);
        L.s = golden ? 1.1 : 0.82 + Math.random() * 0.33;
        L.x0 = x;
        L.x = x;
        L.y = h + (BOX_H - BOX_OY + 30) * L.s;
        L.vy = speed * (0.72 + 0.3 * L.s) * (0.92 + Math.random() * 0.16) * (golden ? 1.12 : 1);
        L.vx = (Math.random() - 0.5) * 10;
        L.ph = Math.random() * TAU;
        L.sa = 9 + Math.random() * 12;
        L.sw = 0.8 + Math.random() * 0.6;
        L.age = 0;
        L.bt = 0;
        L.alpha = 1;
        L.twinkleIn = 0;
        live.push(L);
        live.sort((a, b) => a.s - b.s);
      };

      const release = (L) => {
        L.state = BURST;
        L.bt = 0;
        const golden = L.kind === GOLDEN;
        combo = clock - lastReleaseAt < COMBO_GAP ? combo + 1 : 0;
        lastReleaseAt = clock;
        score += golden ? GOLD_POINTS : 1;
        scoreText = String(score);
        scoreBump = clock;
        const cy = L.y - 4 * L.s;
        burstParticles(L.x, cy, L.kind, L.s, golden ? 44 : 18 + Math.min(combo, 10) * 2, golden ? 330 : 250);
        addFx(FX_RING, L.x, cy, 0.5, L.kind, L.s * (golden ? 1.3 : 1));
        addFx(golden ? FX_TEXT5 : FX_TEXT1, L.x, cy - 40 * L.s, 0.95);
        freeLight(L.x, L.y + (BOT_Y + 6) * L.s, golden);
        lookTarget = Math.max(-1, Math.min(1, (L.x - town.meta.cat.x) / 400));
        if (golden) {
          shakeT = 0.32;
          shakeAmp = 6;
        } else if (combo >= 4) {
          shakeT = 0.14;
          shakeAmp = 2;
        }
        if (golden) goldenSound(L.x);
        pluck(Math.min(combo, 12) + (golden ? 2 : 0), L.x);
      };

      const loseLife = (L) => {
        lives--;
        lostIndex = lives;
        lostAt = clock;
        combo = 0;
        lastReleaseAt = -10;
        addFx(FX_LOST, L.x, 8, 0.7, 1, 1);
        shakeT = 0.25;
        shakeAmp = 4;
        lostSound(L.x);
        if (lives <= 0) endRound();
      };

      const startRound = () => {
        if (roundsPlayed > 0) {
          useNight((night + 1) % NIGHTS.length);
          store.set('night', night);
        }
        roundsPlayed++;
        clearPlay();
        score = 0;
        scoreText = '0';
        scoreBump = -10;
        lives = LIVES;
        lostIndex = -1;
        lostAt = -10;
        clock = 0;
        spawnIn = 0.35;
        lastGoldenAt = 0;
        lastSpawnX = -1;
        combo = 0;
        lastReleaseAt = -10;
        newBest = false;
        phase = 'play';
        phaseT0 = performance.now();
        ctx.setBusy(true);
        sound.arp([0, 2, 4, 7], { root: 67, gap: 0.07, vol: 0.13, dur: 0.6 });
        wake();
      };

      const endRound = () => {
        phase = 'ending';
        phaseT0 = performance.now();
        sound.ui.lose();
      };

      const showResult = () => {
        phase = 'result';
        phaseT0 = performance.now();
        newBest = score > best;
        if (newBest) {
          best = score;
          store.set('best', best);
        }
        // Frantic taps at the end of a round must not reach the launcher's
        // close gesture, so the round stays busy until this moment.
        ctx.setBusy(false);
        if (newBest) {
          sound.ui.win();
          sound.noise({ dur: 1.2, vol: 0.03, type: 'highpass', freq: 7000, sweep: 12000, attack: 0.05, echo: 0.2 });
          celebrate();
        }
        wake();
      };

      const celebrate = () => {
        const cx = w / 2;
        const cy = h * 0.5 - CARD_H / 2 + 10;
        for (let n = 0; n < 90; n++) {
          const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
          const v = 220 + Math.random() * 320;
          const shape = n % 6 === 0 ? 3 : n % 6 === 1 ? 2 : n % 4 === 2 ? 1 : 0;
          const col = shape === 3 ? CREAM + 1 : n % 5 === 0 ? CREAM : Math.floor(Math.random() * 15);
          addParticle(cx + (Math.random() - 0.5) * CARD_W * 0.8, cy, Math.cos(a) * v, Math.sin(a) * v, 1.8 + Math.random() * 1.2, shape >= 2 ? 9 : 5 + Math.random() * 3, col, shape);
        }
      };

      // ---- update ----
      const update = (dt) => {
        if (phase === 'play') {
          clock += dt;
          spawnIn -= dt;
          if (spawnIn <= 0) {
            spawn();
            spawnIn = difficulty().every * (0.75 + Math.random() * 0.5);
          }
        }
        const ending = phase === 'ending' || phase === 'result';
        let removed = false;
        for (const L of live) {
          if (L.state === RISE) {
            L.age += dt;
            L.y -= L.vy * dt * (ending ? 1.8 : 1);
            L.x0 += L.vx * dt;
            const sway = Math.sin(L.age * L.sw + L.ph);
            L.x = L.x0 + sway * L.sa;
            if (ending) L.alpha = Math.max(0, L.alpha - dt * 1.4);
            if (L.kind === GOLDEN && !ending) {
              L.twinkleIn -= dt;
              if (L.twinkleIn <= 0) {
                L.twinkleIn = 0.14 + Math.random() * 0.1;
                addParticle(L.x + (Math.random() - 0.5) * 56 * L.s, L.y + (Math.random() - 0.4) * 60 * L.s, (Math.random() - 0.5) * 16, 30 + Math.random() * 20, 0.6 + Math.random() * 0.4, 6 + Math.random() * 4, CREAM + 1, Math.random() < 0.6 ? 3 : 2);
              }
            }
            const gone = L.y < -(BOT_Y + 16) * L.s;
            if (gone || L.alpha <= 0) {
              L.on = false;
              removed = true;
              if (gone && phase === 'play' && L.kind !== GOLDEN) loseLife(L);
            }
          } else {
            L.bt += dt;
            if (L.bt > BURST_T) {
              L.on = false;
              removed = true;
            }
          }
        }
        if (removed) {
          let j = 0;
          for (let i = 0; i < live.length; i++) if (live[i].on) live[j++] = live[i];
          live.length = j;
        }
        if (pActive > 0) {
          const drag = Math.exp(-2.6 * dt);
          let n = 0;
          for (let i = 0; i < MAX_PARTICLES; i++) {
            if (pLife[i] <= 0) continue;
            pAge[i] += dt;
            if (pAge[i] >= pLife[i]) {
              pLife[i] = 0;
              continue;
            }
            n++;
            const star = pShape[i] >= 2;
            pVX[i] = pVX[i] * drag + (star ? 0 : Math.sin(pAge[i] * 9 + i) * 140 * dt);
            pVY[i] = pVY[i] * drag + (star ? 40 : 260) * dt;
            if (!star && pVY[i] > 70) pVY[i] = 70; // paper flutters down slowly
            pX[i] += pVX[i] * dt;
            pY[i] += pVY[i] * dt;
            pRot[i] += pVR[i] * dt;
          }
          pActive = n;
        }
        for (const f of fx) {
          if (!f.on) continue;
          f.t += dt;
          if (f.t >= f.dur) f.on = false;
        }
      };

      // ---- drawing ----
      let ox = 0; // screen nudge
      let oy = 0;
      const setT = (x, y, rot, sx, sy) => {
        const c = Math.cos(rot) * dpr;
        const sn = Math.sin(rot) * dpr;
        fit.ctx.setTransform(c * sx, sn * sx, -sn * sy, c * sy, (x + ox) * dpr, (y + oy) * dpr);
      };
      const worldT = () => fit.ctx.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);
      const resetT = () => fit.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const flicker = (t, ph) => 0.5 + 0.3 * Math.sin(t * 8.3 + ph * 3) + 0.2 * Math.sin(t * 13.1 + ph * 7);

      const drawLantern = (k, x, y, rot, sx, sy, alpha, fl) => {
        const c = fit.ctx;
        c.globalAlpha = alpha;
        setT(x, y, rot, sx, sy);
        c.drawImage(bodies[k], -BOX_OX, -BOX_OY, BOX_W, BOX_H);
        c.globalAlpha = alpha * (0.25 + 0.75 * fl);
        c.drawImage(flickers[k], -BOX_OX, -BOX_OY, BOX_W, BOX_H);
        c.globalAlpha = alpha;
        const fh = 0.85 + 0.3 * fl;
        c.drawImage(flame, -5, BOT_Y + 8 - 16 * fh, 10, 16 * fh);
        c.globalAlpha = 1;
      };

      const drawLanterns = () => {
        for (const L of live) {
          let sx = L.s;
          let sy = L.s;
          let alpha = L.alpha;
          if (L.state === BURST) {
            // Squash, then puff up and vanish.
            const p = L.bt / BURST_T;
            if (p < 0.35) {
              const q = p / 0.35;
              sx *= 1 + 0.24 * q;
              sy *= 1 - 0.2 * q;
            } else {
              const q = (p - 0.35) / 0.65;
              sx *= 1.24 + 0.2 * q;
              sy *= 0.8 + 0.5 * q;
              alpha *= 1 - q * q;
            }
          }
          const rot = Math.cos(L.age * L.sw + L.ph) * 0.075;
          drawLantern(L.kind, L.x, L.y, rot, sx, sy, alpha, flicker(world, L.ph));
        }
        worldT();
      };

      const drawParticles = () => {
        if (pActive <= 0) return;
        const c = fit.ctx;
        for (let i = 0; i < MAX_PARTICLES; i++) {
          if (pLife[i] <= 0) continue;
          const p = pAge[i] / pLife[i];
          c.globalAlpha = p > 0.7 ? (1 - p) / 0.3 : 1;
          const s = pSize[i];
          const shape = pShape[i];
          if (shape >= 2) {
            const k = s * (1 - 0.4 * p) * (0.8 + 0.2 * Math.sin(pAge[i] * 18 + i));
            setT(pX[i], pY[i], pRot[i] * 0.2, 1, 1);
            c.drawImage(shape === 3 ? twinkleG : twinkleW, -k, -k, k * 2, k * 2);
          } else {
            // Paper turns over as it falls: its width swings through zero.
            const flip = Math.cos(pAge[i] * 7 + i);
            setT(pX[i], pY[i], pRot[i], 1, 1);
            c.fillStyle = CONF[pCol[i]];
            if (shape === 0) c.fillRect(-s, -s * 0.6 * flip, s * 2, s * 1.2 * flip);
            else {
              c.beginPath();
              c.moveTo(-s, s * 0.7 * flip);
              c.lineTo(0, -s * flip);
              c.lineTo(s, s * 0.7 * flip);
              c.fill();
            }
          }
        }
        c.globalAlpha = 1;
        worldT();
      };

      const drawStars = () => {
        const c = fit.ctx;
        for (const S of stars) {
          if (!S.on) continue;
          const fly = S.t < 1.3;
          const k = (fly ? 6 : 5 + 1.6 * Math.sin(world * 3 + S.ph)) * (S.gold ? 1.4 : 1);
          if (fly) {
            // A short crisp trail while it climbs.
            c.globalAlpha = 0.5 * (1 - S.t / 1.3);
            c.fillStyle = S.gold ? '#ffd75e' : '#fff3d6';
            c.fillRect(S.x - 1, S.y, 2, 14);
          }
          c.globalAlpha = 1;
          c.drawImage(S.gold ? twinkleG : twinkleW, S.x - k, S.y - k, k * 2, k * 2);
        }
      };

      const drawFx = () => {
        const c = fit.ctx;
        for (const f of fx) {
          if (!f.on) continue;
          const p = f.t / f.dur;
          if (f.type === FX_RING || f.type === FX_RIPPLE || f.type === FX_LOST) {
            const r = f.type === FX_RING ? (30 + 70 * easeOut(p)) * f.s : f.type === FX_LOST ? 14 + 50 * easeOut(p) : 10 + 28 * easeOut(p);
            c.globalAlpha = (f.type === FX_RIPPLE ? 0.5 : 0.85) * (1 - p);
            c.strokeStyle = f.type === FX_RING ? KINDS[f.k].lit : f.type === FX_LOST ? '#ff8a7a' : '#e8eeff';
            c.lineWidth = f.type === FX_RING ? 4 * (1 - p) + 1 : 2.5;
            c.beginPath();
            c.arc(f.x, f.y, r, 0, TAU);
            c.stroke();
          } else {
            const t = f.type === FX_TEXT5 ? plus5 : plus1;
            // Pops in big, settles, floats up and fades.
            const pop = p < 0.12 ? 0.4 + (p / 0.12) * 0.85 : p < 0.24 ? 1.25 - ((p - 0.12) / 0.12) * 0.25 : 1;
            c.globalAlpha = 1 - clamp01((p - 0.6) / 0.4);
            const tw = t.w * pop;
            const th = t.h * pop;
            c.drawImage(t.c, f.x - tw / 2, f.y - th / 2 - 36 * easeOut(p), tw, th);
          }
        }
        c.globalAlpha = 1;
      };

      /** The cat on the roof: sits, blinks, flicks its tail, watches the lanterns. */
      const drawCat = () => {
        const c = fit.ctx;
        const m = town.meta.cat;
        const s = m.s * 1.3;
        const x = m.x;
        const y = m.y;
        const look = lookX;
        // Tail.
        const sw = Math.sin(world * 1.4);
        c.strokeStyle = N.cat;
        c.lineCap = 'round';
        c.lineWidth = 5 * s;
        c.beginPath();
        c.moveTo(x + 8 * s, y - 4 * s);
        c.bezierCurveTo(x + 24 * s, y - 2 * s, x + 22 * s + sw * 4 * s, y - 20 * s, x + 16 * s + sw * 8 * s, y - 28 * s);
        c.stroke();
        c.lineCap = 'butt';
        // Body and haunch.
        c.fillStyle = N.cat;
        c.beginPath();
        c.ellipse(x, y - 13 * s, 12 * s, 14 * s, 0, 0, TAU);
        c.fill();
        c.beginPath();
        c.ellipse(x + 6 * s, y - 7 * s, 8 * s, 8 * s, 0, 0, TAU);
        c.fill();
        // Chest and paws.
        c.fillStyle = N.catLight;
        c.beginPath();
        c.ellipse(x - 2 * s + look * 1.5 * s, y - 14 * s, 5 * s, 9 * s, 0, 0, TAU);
        c.fill();
        c.beginPath();
        c.ellipse(x - 6 * s, y - 1.5 * s, 3.4 * s, 2.2 * s, 0, 0, TAU);
        c.ellipse(x + 1 * s, y - 1.5 * s, 3.4 * s, 2.2 * s, 0, 0, TAU);
        c.fill();
        // Head, turned a little toward the last lantern.
        const hx = x - 1 * s + look * 3 * s;
        const hy = y - 31 * s;
        c.fillStyle = N.cat;
        c.beginPath();
        c.arc(hx, hy, 9.5 * s, 0, TAU);
        c.fill();
        const flick = cat.ear > 0 ? 2.5 * s : 0;
        c.beginPath();
        c.moveTo(hx - 9 * s, hy - 2 * s);
        c.lineTo(hx - 7 * s - flick, hy - 15 * s);
        c.lineTo(hx - 1.5 * s, hy - 8 * s);
        c.closePath();
        c.moveTo(hx + 9 * s, hy - 2 * s);
        c.lineTo(hx + 7 * s, hy - 15 * s);
        c.lineTo(hx + 1.5 * s, hy - 8 * s);
        c.closePath();
        c.fill();
        c.fillStyle = '#d98a9a';
        c.beginPath();
        c.moveTo(hx - 7 * s, hy - 5 * s);
        c.lineTo(hx - 6.5 * s - flick * 0.6, hy - 11 * s);
        c.lineTo(hx - 3.5 * s, hy - 7.5 * s);
        c.closePath();
        c.moveTo(hx + 7 * s, hy - 5 * s);
        c.lineTo(hx + 6.5 * s, hy - 11 * s);
        c.lineTo(hx + 3.5 * s, hy - 7.5 * s);
        c.closePath();
        c.fill();
        // Eyes: yellow with slit pupils, closed in a blink.
        const ex = look * 1.6 * s;
        if (cat.blink > 0) {
          c.strokeStyle = '#f5d35a';
          c.lineWidth = 1.4 * s;
          c.beginPath();
          c.moveTo(hx - 6 * s, hy);
          c.lineTo(hx - 1.5 * s, hy);
          c.moveTo(hx + 1.5 * s, hy);
          c.lineTo(hx + 6 * s, hy);
          c.stroke();
        } else {
          c.fillStyle = '#f5d35a';
          c.beginPath();
          c.ellipse(hx - 3.7 * s + ex, hy - 0.5 * s, 2.5 * s, 2.7 * s, 0, 0, TAU);
          c.ellipse(hx + 3.7 * s + ex, hy - 0.5 * s, 2.5 * s, 2.7 * s, 0, 0, TAU);
          c.fill();
          c.fillStyle = '#10121f';
          c.fillRect(hx - 4.2 * s + ex * 1.4, hy - 2.6 * s, 1.1 * s, 4.2 * s);
          c.fillRect(hx + 3.2 * s + ex * 1.4, hy - 2.6 * s, 1.1 * s, 4.2 * s);
        }
        c.fillStyle = '#d98a9a';
        c.beginPath();
        c.moveTo(hx - 1.4 * s + ex, hy + 3 * s);
        c.lineTo(hx + 1.4 * s + ex, hy + 3 * s);
        c.lineTo(hx + ex, hy + 4.6 * s);
        c.closePath();
        c.fill();
      };

      /** Everything small that lives in the town, drawn over the painted night. */
      const drawAmbient = () => {
        const c = fit.ctx;
        const m = town.meta;
        // Drifting clouds.
        c.globalAlpha = 0.95;
        c.drawImage(clouds[0], cloudX[0], h * 0.12, 150, 39);
        c.drawImage(clouds[1], cloudX[1], h * 0.3, 110, 28.6);
        c.globalAlpha = 1;
        // Shooting star: a crisp line that runs and shortens.
        if (shoot.on) {
          const p = shoot.t / 0.7;
          const hx = shoot.x - 260 * p;
          const hy = shoot.y + 110 * p;
          const len = 70 * (1 - p);
          c.strokeStyle = N.star;
          c.globalAlpha = 1 - p * 0.6;
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(hx, hy);
          c.lineTo(hx + len, hy - len * 0.42);
          c.stroke();
          c.globalAlpha = 1;
        }
        // Windows that someone switched on or off.
        for (const wdw of m.windows) {
          if (wdw.on === wdw.base) continue;
          c.fillStyle = wdw.on ? N.win : N.winDark;
          c.fillRect(wdw.x, wdw.y, wdw.w, wdw.h);
        }
        // River glints.
        c.fillStyle = N.riverLine;
        for (const gl of m.glints) {
          const a = 0.5 + 0.5 * Math.sin(world * gl.sp + gl.ph);
          if (a < 0.25) continue;
          c.globalAlpha = a;
          c.fillRect(gl.x + Math.sin(world * 0.4 + gl.ph) * 6, gl.y, gl.len * a, 1.6);
        }
        c.globalAlpha = 1;
        // Garland bulbs twinkle one after another.
        if (N.garland && m.garland) {
          const G = m.garland;
          const i = Math.floor(world * 6) % 21 + 1;
          const t = i / 22;
          const qx = (1 - t) * (1 - t) * G.ax + 2 * (1 - t) * t * G.cx + t * t * G.ex;
          const qy = (1 - t) * (1 - t) * G.ay + 2 * (1 - t) * t * G.cy + t * t * G.ey;
          c.fillStyle = '#fff8dc';
          c.beginPath();
          c.arc(qx, qy + 2.5, 2.6, 0, TAU);
          c.fill();
        }
        // Chimney smoke: a few flat puffs.
        if (N.smoke) {
          const ch = m.chimney;
          c.fillStyle = N.life === 'snow' ? '#aeb9d2' : '#7f8fa3';
          for (let i = 0; i < SMOKE; i++) {
            const t = smT[i];
            c.globalAlpha = 0.32 * (1 - t);
            c.beginPath();
            c.arc(ch.x + t * 26 + Math.sin(t * 6 + i) * 3, ch.y - t * 70, 4 + t * 9, 0, TAU);
            c.fill();
          }
          c.globalAlpha = 1;
        }
        drawCat();
        const life = N.life;
        if (life === 'fireflies') {
          c.fillStyle = '#e4f27a';
          for (const f of m.flies) {
            const a = Math.sin(world * f.sp * 2.2 + f.ph);
            if (a < 0.1) continue;
            c.globalAlpha = a;
            const x = f.x + Math.sin(world * f.sp + f.ph) * 22;
            const y = f.y + Math.cos(world * f.sp * 1.3 + f.ph) * 12;
            c.beginPath();
            c.arc(x, y, 2.4, 0, TAU);
            c.fill();
          }
          c.globalAlpha = 1;
        } else if (life === 'swallows' && birds.on) {
          c.strokeStyle = '#2a1f45';
          c.lineWidth = 2.2;
          c.lineJoin = 'round';
          const p = birds.t / 9;
          for (let i = 0; i < 5; i++) {
            const bx = birds.dir > 0 ? -60 + (w + 140) * p - i * 34 : w + 60 - (w + 140) * p + i * 34;
            const by = birds.y + Math.sin(i * 2.1) * 18 + Math.sin(world * 2 + i) * 6;
            const flap = Math.sin(world * 14 + i * 1.7) * 5;
            c.beginPath();
            c.moveTo(bx - 9, by - flap);
            c.quadraticCurveTo(bx - 4, by - 3, bx, by + 1);
            c.quadraticCurveTo(bx + 4, by - 3, bx + 9, by - flap);
            c.stroke();
          }
          c.lineJoin = 'miter';
        }
      };

      /** Weather in front of the lanterns. */
      const drawWeather = () => {
        const c = fit.ctx;
        if (N.life === 'snow') {
          c.fillStyle = N.snow;
          for (let i = 0; i < SNOW; i++) {
            c.globalAlpha = sS[i] > 2 ? 0.95 : 0.6;
            c.fillRect(sX[i], sY[i], sS[i], sS[i]);
          }
          c.globalAlpha = 1;
        } else if (N.life === 'leaves') {
          for (let i = 0; i < LEAVES; i++) {
            setT(lfX[i], lfY[i], lfR[i], 1, Math.cos(world * 2 + lfP[i]));
            fit.ctx.drawImage(leaves[lfK[i]], -8, -5, 16, 10);
          }
          worldT();
        }
      };

      const fontCache = new Map();
      const font = (size, weight = 600) => {
        const key = size * 1000 + weight;
        let f = fontCache.get(key);
        if (!f) {
          f = `${weight} ${size}px ${P.font}`;
          fontCache.set(key, f);
        }
        return f;
      };
      const text = (str, x, y, size, color, weight = 600, align = 'center', shadow = null) => {
        const c = fit.ctx;
        c.font = font(size, weight);
        c.textAlign = align;
        c.textBaseline = 'middle';
        if (shadow) {
          c.fillStyle = shadow;
          c.fillText(str, x, y + Math.max(2, size * 0.06));
        }
        c.fillStyle = color;
        c.fillText(str, x, y);
      };

      const drawHud = () => {
        const c = fit.ctx;
        const sox = ox;
        const soy = oy;
        ox = 0;
        oy = 0;
        const cx = w / 2;
        const y = 40;
        const pw = 150 + scoreText.length * 20;
        const px = cx - 112;
        c.fillStyle = 'rgba(7, 10, 28, 0.72)';
        c.beginPath();
        c.roundRect(px, y - 25, pw, 50, 25);
        c.fill();
        // Three small lanterns left of the middle, the score right of it.
        for (let i = 0; i < LIVES; i++) {
          const x = cx - 80 + i * 30;
          const alive = i < lives;
          if (alive) {
            drawLantern(0, x, y, 0, 0.34, 0.34, 1, 0.8);
          } else {
            const since = clock - lostAt;
            if (i === lostIndex && since < 0.6) {
              const p = since / 0.6;
              drawLantern(1, x, y + 16 * p * p, p * 0.6, 0.34, 0.34, 1 - p, 1);
            }
            c.globalAlpha = 0.2;
            setT(x, y, 0, 0.34, 0.34);
            c.drawImage(bodies[0], -BOX_OX, -BOX_OY, BOX_W, BOX_H);
            c.globalAlpha = 1;
          }
        }
        resetT();
        c.fillStyle = 'rgba(255, 255, 255, 0.22)';
        c.fillRect(cx + 2, y - 13, 2, 26);
        const bump = clock - scoreBump;
        const sc = bump < 0.25 ? 1 + 0.3 * Math.sin((bump / 0.25) * Math.PI) : 1;
        c.save();
        c.translate(cx + 16, y + 1);
        c.scale(sc, sc);
        text(scoreText, 0, 0, 32, P.ink, 600, 'left');
        c.restore();
        ox = sox;
        oy = soy;
      };

      /** A flat round button with a darker rim under it: presses down when touched. */
      const playButton = (cx, cy, r, down) => {
        const c = fit.ctx;
        const d = down ? 4 : 0;
        c.fillStyle = '#a95f0a';
        c.beginPath();
        c.arc(cx, cy + 6, r, 0, TAU);
        c.fill();
        c.fillStyle = '#fbbf24';
        c.beginPath();
        c.arc(cx, cy + d, r, 0, TAU);
        c.fill();
        c.fillStyle = '#fcd770';
        c.beginPath();
        c.arc(cx, cy + d, r, Math.PI * 1.05, Math.PI * 1.75);
        c.arc(cx, cy + d, r * 0.84, Math.PI * 1.75, Math.PI * 1.05, true);
        c.closePath();
        c.fill();
        c.fillStyle = '#0b1430';
        c.beginPath();
        c.moveTo(cx - r * 0.24, cy + d - r * 0.36);
        c.lineTo(cx + r * 0.4, cy + d);
        c.lineTo(cx - r * 0.24, cy + d + r * 0.36);
        c.closePath();
        c.lineJoin = 'round';
        c.lineWidth = r * 0.08;
        c.strokeStyle = '#0b1430';
        c.fill();
        c.stroke();
        c.lineJoin = 'miter';
      };

      const pillButton = (cx, cy, bw, bh, label, down) => {
        const c = fit.ctx;
        const d = down ? 4 : 0;
        c.fillStyle = '#a95f0a';
        c.beginPath();
        c.roundRect(cx - bw / 2, cy - bh / 2 + 6, bw, bh, bh / 2);
        c.fill();
        c.fillStyle = '#fbbf24';
        c.beginPath();
        c.roundRect(cx - bw / 2, cy - bh / 2 + d, bw, bh, bh / 2);
        c.fill();
        c.fillStyle = '#fcd770';
        c.beginPath();
        c.roundRect(cx - bw / 2 + bh * 0.3, cy - bh / 2 + d + 6, bw - bh * 0.6, 6, 3);
        c.fill();
        text(label, cx, cy + d + 2, 26, '#0b1430', 600);
      };

      // Buttons, laid out per screen size.
      const buttons = { play: null, again: null };
      const layoutButtons = () => {
        buttons.play = { x: w / 2, y: h * 0.56, r: 56 };
        buttons.again = { x: w / 2, y: h / 2 + CARD_H / 2 - 92, w: 270, h: 70 };
      };
      const inButton = (b, x, y) => {
        if (!b) return false;
        if (b.r) return Math.hypot(x - b.x, y - b.y) <= b.r + 16;
        return Math.abs(x - b.x) <= b.w / 2 + 12 && Math.abs(y - b.y) <= b.h / 2 + 12;
      };

      const DECOR = [
        { x: 0.17, y: 0.36, s: 1.25, k: 0, ph: 0.3 },
        { x: 0.83, y: 0.42, s: 1.05, k: 2, ph: 1.7 },
        { x: 0.69, y: 0.66, s: 0.78, k: 1, ph: 2.9 },
        { x: 0.32, y: 0.68, s: 0.72, k: 3, ph: 4.1 },
        { x: 0.93, y: 0.18, s: 0.6, k: 0, ph: 5.2 },
        { x: 0.06, y: 0.6, s: 0.55, k: 1, ph: 0.9 },
      ];

      const drawDecor = (e, t) => {
        for (const d of DECOR) {
          const rise = (1 - e) * 50 * d.s + Math.sin(t * 0.9 + d.ph) * 6;
          drawLantern(d.k, d.x * w, d.y * h + rise, Math.sin(t * 0.7 + d.ph) * 0.05, d.s, d.s, e, flicker(t, d.ph));
        }
        worldT();
      };

      const drawWorld = () => {
        const c = fit.ctx;
        if (ox || oy) {
          resetT();
          c.fillStyle = N.sky[0];
          c.fillRect(0, 0, w, h);
        }
        worldT();
        c.drawImage(town.c, 0, 0, w, h);
        drawAmbient();
      };

      const drawStart = (now) => {
        const c = fit.ctx;
        const t = (now - phaseT0) / 1000;
        const e = easeOut(clamp01(t / 1.1));
        drawWorld();
        drawDecor(e, t);
        drawWeather();
        resetT();
        c.globalAlpha = e;
        text('Noć fenjera', w / 2, h * 0.26 + (1 - e) * 12, 56, '#fff6e0', 600, 'center', '#070b1e');
        text('Dodirni fenjere i pusti ih u nebo', w / 2, h * 0.26 + 52, 22, 'rgba(240, 236, 255, 0.82)', 400, 'center', '#070b1e');
        const b = buttons.play;
        playButton(b.x, b.y, b.r, pressed === 'play');
        if (best > 0) {
          const y = b.y + b.r + 46;
          c.fillStyle = 'rgba(7, 10, 28, 0.6)';
          c.beginPath();
          c.roundRect(w / 2 - 90, y - 20, 180, 40, 20);
          c.fill();
          text('Rekord', w / 2 - 8, y + 1, 22, 'rgba(240, 236, 255, 0.75)', 400, 'right');
          text(String(best), w / 2 + 4, y + 1, 24, P.gold, 600, 'left');
        }
        c.globalAlpha = 1;
        return true;
      };

      const drawResult = (now) => {
        const c = fit.ctx;
        const t = (now - phaseT0) / 1000;
        const e = easeOut(clamp01(t / 0.6));
        drawWorld();
        drawStars();
        drawLanterns();
        drawWeather();
        resetT();
        c.fillStyle = 'rgba(5, 8, 22, 0.42)';
        c.fillRect(0, 0, w, h);
        // The card drops in with a little bounce.
        const drop = t < 0.5 ? (1 - easeOut(t / 0.5)) * -40 : Math.sin(clamp01((t - 0.5) / 0.3) * Math.PI) * 4;
        const top = h / 2 - CARD_H / 2 + drop;
        c.globalAlpha = e;
        c.drawImage(card, w / 2 - CARD_W / 2, top, CARD_W, CARD_H);
        text('Fenjera u nebu', w / 2, top + 70, 22, 'rgba(240, 236, 255, 0.75)', 400);
        const pop = t < 0.35 ? 0.6 + 0.5 * easeOut(t / 0.35) : 1.1 - 0.1 * clamp01((t - 0.35) / 0.2);
        c.save();
        c.translate(w / 2, top + 126);
        c.scale(pop, pop);
        text(scoreText, 0, 0, 68, '#fff6e0', 600, 'center', '#070b1e');
        c.restore();
        if (newBest) {
          const shine = 0.85 + 0.15 * Math.sin(t * 5);
          c.globalAlpha = e * shine;
          text('Novi rekord!', w / 2, top + 182, 28, P.gold, 600);
          c.globalAlpha = e;
        } else {
          text('Rekord', w / 2 - 8, top + 182, 22, 'rgba(240, 236, 255, 0.7)', 400, 'right');
          text(String(best), w / 2 + 4, top + 182, 24, P.gold, 600, 'left');
        }
        const ready = t > 0.7;
        c.globalAlpha = e * (ready ? 1 : 0.5);
        const b = buttons.again;
        b.y = top + CARD_H - 92;
        pillButton(b.x, b.y, b.w, b.h, 'Igraj opet', pressed === 'again');
        c.globalAlpha = 1;
        drawParticles();
        resetT();
        return true;
      };

      const drawPlay = () => {
        const c = fit.ctx;
        drawWorld();
        drawStars();
        drawLanterns();
        drawParticles();
        drawWeather();
        drawFx();
        resetT();
        if (phase === 'ending') {
          const p = clamp01((performance.now() - phaseT0) / 1000);
          c.fillStyle = 'rgba(5, 8, 22, 0.42)';
          c.globalAlpha = p;
          c.fillRect(0, 0, w, h);
          c.globalAlpha = 1 - p;
          drawHud();
          c.globalAlpha = 1;
        } else {
          drawHud();
        }
      };

      // ---- loop ----
      const frame = (now) => {
        raf = 0;
        if (disposed || !w) return;
        const playing = phase === 'play' || phase === 'ending';
        // Calm screens (start, result) are drawn at 30 fps; play at 60.
        const busyResult = phase === 'result' && (pActive > 0 || now - phaseT0 < 1200);
        if (!playing && !busyResult && lastDraw && now - lastDraw < 30) {
          wake();
          return;
        }
        lastDraw = now;
        const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 1 / 60;
        lastNow = now;
        updateAmbient(dt);
        if (shakeT > 0) {
          const k = shakeAmp * Math.min(1, shakeT / 0.25);
          ox = Math.sin(now * 0.09) * k;
          oy = Math.cos(now * 0.11) * k * 0.6;
        } else {
          ox = 0;
          oy = 0;
        }
        if (phase === 'start') {
          drawStart(now);
        } else if (playing) {
          update(dt);
          drawPlay();
          if (phase === 'ending' && now - phaseT0 > 1100) showResult();
        } else {
          update(dt);
          drawResult(now);
        }
        wake();
      };

      function wake() {
        if (!raf && !disposed && !document.hidden && w) raf = requestAnimationFrame(frame);
      }

      const sleep = () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        lastNow = 0;
        lastDraw = 0;
      };

      const onVisibility = () => {
        if (document.hidden) sleep();
        else wake();
      };

      // ---- input ----
      const local = (e) => {
        if (!rect) rect = fit.canvas.getBoundingClientRect();
        return [e.clientX - rect.left, e.clientY - rect.top];
      };

      const onDown = (e) => {
        const [x, y] = local(e);
        if (phase === 'play') {
          let hit = null;
          let bestD = 1;
          for (const L of live) {
            if (L.state !== RISE) continue;
            const dx = (x - L.x) / (HIT_RX * L.s);
            const dy = (y - (L.y - 2 * L.s)) / (HIT_RY * L.s);
            const d = dx * dx + dy * dy;
            if (d < bestD) {
              bestD = d;
              hit = L;
            }
          }
          if (hit) release(hit);
          else addFx(FX_RIPPLE, x, y, 0.45);
          return;
        }
        let b = null;
        if (phase === 'start' && inButton(buttons.play, x, y)) b = 'play';
        if (phase === 'result' && performance.now() - phaseT0 > 700 && inButton(buttons.again, x, y)) b = 'again';
        if (!b) return;
        downs.set(e.pointerId, b);
        pressed = b;
        wake();
      };

      const onUp = (e) => {
        const b = downs.get(e.pointerId);
        if (!b) return;
        downs.delete(e.pointerId);
        const [x, y] = local(e);
        pressed = null;
        if (b === 'play' && phase === 'start' && inButton(buttons.play, x, y)) {
          sound.ui.tap();
          startRound();
        } else if (b === 'again' && phase === 'result' && inButton(buttons.again, x, y)) {
          sound.ui.tap();
          startRound();
        } else {
          wake();
        }
      };

      const onCancel = (e) => {
        if (downs.delete(e.pointerId)) {
          pressed = null;
          wake();
        }
      };

      // ---- setup ----
      const fit = kit.fitCanvas(el, (nw, nh) => {
        w = nw;
        h = nh;
        dpr = fit.canvas.width / nw;
        rect = null;
        buildSprites();
        towns.clear();
        useNight(night);
        layoutButtons();
        for (const L of live) L.x0 = Math.min(Math.max(L.x0, 40), w - 40);
        lastNow = 0;
        lastDraw = 0;
        if (!raf) frame(performance.now());
      });

      const canvas = fit.canvas;
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      const onMenu = (e) => e.preventDefault();
      canvas.addEventListener('contextmenu', onMenu);
      document.addEventListener('visibilitychange', onVisibility);
      const onResize = () => {
        rect = null;
      };
      window.addEventListener('resize', onResize);
      ctx.setBusy(false);
      phaseT0 = performance.now();

      return () => {
        disposed = true;
        sleep();
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('contextmenu', onMenu);
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('resize', onResize);
        downs.clear();
        towns.clear();
        ctx.setBusy(false);
        fit.dispose();
      };
    },
  });
})();

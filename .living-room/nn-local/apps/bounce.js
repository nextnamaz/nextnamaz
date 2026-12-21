/*
 * Mosaic: keep a ball of light in play with a copper tray and break a glazed
 * tile mosaic, tile by tile. The game is seen from a wooden porch over a
 * mosque courtyard with its šadrvan, and every level shows the courtyard at
 * another hour and season: a summer night with fireflies, sunset with
 * swallows and pigeons, a snowy night, Ramadan lights, dawn, an autumn
 * evening with falling leaves. Six patterns, each a little faster, and three
 * lives. Drag anywhere to move the tray; tap to launch the ball.
 */
(() => {
  'use strict';

  const COLS = 21;
  const ROWS = 7;
  const STEP = 1 / 120;
  const TAU = Math.PI * 2;
  const LIVES = 3;
  const SPEEDS = [430, 465, 500, 540, 580, 620];
  const MAX_ANGLE = 1.05; // from straight up, at the paddle's ends
  const MAX_SHARDS = 220;
  const MAX_FLASHES = 24;
  const MAX_POPS = 10;
  const MAX_CONF = 90;
  const TRAIL = 10;
  const INTRO_MS = 900;
  const CLEAR_MS = 2000;
  const BUTTONS_AFTER_MS = 700;
  const WALL = 12; // the porch posts on both sides
  const EAVE = 80; // the porch eave along the top: the ball's ceiling
  const FADE_MS = 900; // one courtyard scene fades into the next
  const CARD_W = 440;
  const CARD_H = 330;

  // Tile colours: 1 gold, 2 blue, 3 white, 4 coral, 5 turquoise, 6 violet.
  const GO = 1;
  const BL = 2;
  const WH = 3;
  const CO = 4;
  const MI = 5;
  const VI = 6;
  /** Glazed tiles: face, light and dark bevels, the motif and its accent. */
  const TILE = [
    null,
    { base: '#f2b23e', light: '#ffd47a', dark: '#c47f28', ink: '#93351d', accent: '#fff1d0' },
    { base: '#3d84d6', light: '#7ab3ef', dark: '#285ea6', ink: '#f7f1e2', accent: '#e0533d' },
    { base: '#f3ecdd', light: '#ffffff', dark: '#cdbf9f', ink: '#2c69bd', accent: '#e0533d', corner: '#2fb3a3' },
    { base: '#e5583f', light: '#ff8f70', dark: '#b13a2a', ink: '#fff1dc', accent: '#2c69bd' },
    { base: '#2db3a0', light: '#6edac6', dark: '#1d8275', ink: '#f7f1e2', accent: '#f2b23e' },
    { base: '#8a68d6', light: '#b49cf1', dark: '#6446ab', ink: '#ffd36e', accent: '#f7f1e2' },
  ];
  /** Shard colours: tile faces 1-6, motif inks 7-12, cream 13, gold 14. */
  const SHARD = ['#000000'];
  for (let k = 1; k <= 6; k++) SHARD.push(TILE[k].base);
  for (let k = 1; k <= 6; k++) SHARD.push(TILE[k].ink);
  SHARD.push('#fff1d0', '#ffd36e');
  const INK = 6; // SHARD[INK + k] is tile k's motif colour
  const CREAM = 13;
  const GOLDC = 14;

  const cheb = (x, y) => Math.max(Math.abs(x), Math.abs(y));
  const manh = (x, y) => Math.abs(x) + Math.abs(y);
  const mod = (a, n) => ((a % n) + n) % n;
  const third = (c) => (c < 7 ? 3 : c < 14 ? 10 : 17);
  const ART = { '.': 0, g: GO, b: BL, w: WH, c: CO, m: MI, v: VI };
  const ARCH = ['...c...', '..cbc..', '.cb.bc.', 'cb.w.bc', 'cb.g.bc', 'cb...bc', 'cb...bc'];

  /** Six mosaics on a 21 x 7 grid: each gives a colour (or 0) per cell. */
  const LEVELS = [
    {
      name: 'Zvijezde',
      tile(c, r) {
        const cx = third(c);
        const x = c - cx;
        const y = r - 3;
        const k = cheb(x, y);
        if (k === 0) return GO;
        if (k === 2) return cx === 10 ? VI : BL;
        if (k === 3 && manh(x, y) === 3) return GO;
        return 0;
      },
    },
    {
      name: 'Rombovi',
      tile(c, r) {
        const cx = clamp(Math.round((c - 2) / 4), 0, 4) * 4 + 2;
        const x = c - cx;
        const y = r - 3;
        const d = manh(x, y);
        const odd = ((cx - 2) / 4) % 2 === 1;
        if (d > 2) return 0;
        if (d === 0) return odd ? WH : GO;
        if (d === 1) return odd ? BL : CO;
        return odd ? MI : VI;
      },
    },
    {
      name: 'Rešetka',
      tile(c, r) {
        const u = c - 10;
        const v = r - 3;
        const a = mod(u + v, 4) === 0;
        const b = mod(u - v, 4) === 0;
        if (a && b) return GO;
        if (a) return BL;
        return b ? VI : 0;
      },
    },
    {
      name: 'Lukovi',
      tile(c, r) {
        return ART[ARCH[r][c - third(c) + 3]];
      },
    },
    {
      name: 'Rozeta',
      tile(c, r) {
        const y = r - 3;
        if (c >= 6 && c <= 14) {
          const x = c - 10;
          const k = cheb(x, y);
          if (k === 0) return WH;
          if (k === 1) return CO;
          if (k === 2) return GO;
          return k === 3 && manh(x, y) === 3 ? CO : 0;
        }
        const x = c - (c < 10 ? 3 : 17);
        const d = manh(x, y);
        if (d === 0) return GO;
        if (d === 1) return MI;
        if (d === 2) return BL;
        return d === 3 && (x === 0 || y === 0) ? VI : 0;
      },
    },
    {
      name: 'Velika zvijezda',
      tile(c, r) {
        const cx = third(c);
        const x = c - cx;
        const y = r - 3;
        const k = cheb(x, y);
        const mid = cx === 10;
        if (k > 2 && manh(x, y) > 3) return 0;
        if (k === 0) return mid ? WH : GO;
        if (k === 1) return mid ? GO : VI;
        if (k === 2) return mid ? CO : BL;
        return MI;
      },
    },
  ];

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);

  // The courtyard at six hours of the day and year. Same place, other light.
  const SCENES = [
    {
      // Summer night: deep blue, a young crescent, fireflies under the trees.
      sky: ['#0a1130', '#0d1637', '#111c41', '#15234b', '#1a2b57', '#213565', '#283d6e'],
      stars: 1, star: '#e8eeff',
      body: { kind: 'moon', x: 0.57, y: 0.33, lit: 0.22, color: '#f7f0d3', shade: '#e3d7ad' },
      clouds: 3, cloud: '#18234f',
      hillFar: '#1b2a57', hillNear: '#16224b', house: '#34416e', houseShade: '#2a3660', roof: '#141a3a', hillLight: '#ffc65c', winDark: '#1a2246',
      tree: '#0f1d36', treeLight: '#1f3459', trunk: '#141a30', cypress: '#0c172e', cypressLight: '#142445',
      wall: '#3b4772', wallShade: '#2f3a63', coping: '#1b2144', copingShade: '#141a37',
      plaster: '#46537f', plasterShade: '#38446e', lead: '#5a6690', leadShade: '#47517a', leadLight: '#6e7aa6',
      win: '#ffc65c', wood: '#2b2a4f', woodDark: '#1d1d3a',
      ground: '#232c52', groundDark: '#1b2346', groundLight: '#2e3862',
      life: 'fireflies', critters: 'cat', cat: '#262a48', catLight: '#3b4169', night: true,
    },
    {
      // Sunset (akšam): rose and peach, the sun behind the mosaic, swallows.
      sky: ['#2c2a62', '#3d3272', '#57397c', '#7a4585', '#a05683', '#c96c7f', '#e58f7c'],
      stars: 0.15, star: '#fff0f4',
      body: { kind: 'sun', x: 0.44, y: 0.31, color: '#ffd889', ring: '#ffb47a' },
      clouds: 5, cloud: '#9a5a8a',
      hillFar: '#7a4a82', hillNear: '#633d72', house: '#b78a98', houseShade: '#9a7088', roof: '#5a2f4c', hillLight: '#ffd27a', winDark: '#5d4466',
      tree: '#4a3358', treeLight: '#73527c', trunk: '#3b2840', cypress: '#3a2a4c', cypressLight: '#524066',
      wall: '#c09094', wallShade: '#a07582', coping: '#7a3a46', copingShade: '#5e2c3c',
      plaster: '#cfa29c', plasterShade: '#ad8189', lead: '#8e7fa2', leadShade: '#72668a', leadLight: '#aa9cbb',
      win: '#ffd27a', wood: '#5a3442', woodDark: '#43273a',
      ground: '#7c5c6e', groundDark: '#654b5e', groundLight: '#91707f',
      life: 'swallows', critters: 'pigeons', bird: '#2e2046', night: false,
    },
    {
      // Winter night: snow on every roof and on the dome, chimney smoke.
      sky: ['#0d1730', '#111d39', '#152443', '#1a2b4e', '#20335a', '#273c66', '#2f4570'],
      stars: 0.9, star: '#eef4ff',
      body: { kind: 'moon', x: 0.3, y: 0.3, lit: 0.78, color: '#f2f4f8', shade: '#d5dae6' },
      clouds: 3, cloud: '#1e2c52',
      hillFar: '#6d7ea6', hillNear: '#5b6b94', house: '#3e4b76', houseShade: '#333f68', roof: '#232a4a', hillLight: '#ffc76a', winDark: '#1e2950',
      tree: '#1b2440', treeLight: '#2a3556', trunk: '#252b45', bare: true, cypress: '#122038', cypressLight: '#1b2c4c',
      wall: '#44527c', wallShade: '#384570', coping: '#222a4c', copingShade: '#1b2242',
      plaster: '#4c5a86', plasterShade: '#3d4975', lead: '#dfe7f4', leadShade: '#b9c6dc', leadLight: '#f4f7fc',
      win: '#ffc76a', wood: '#2c2f52', woodDark: '#1f2240',
      ground: '#c3cee3', groundDark: '#a5b3cd', groundLight: '#dde5f2',
      snow: '#dfe7f4', snowShade: '#b9c6dc',
      life: 'snow', critters: 'cat', cat: '#4a4a63', catLight: '#d9dce8', smoke: true, night: true,
    },
    {
      // Ramadan: a full moon, lights strung from the minaret, lamps lit.
      sky: ['#120c2e', '#181238', '#1f1742', '#271d4d', '#302458', '#3a2b62', '#45336b'],
      stars: 1, star: '#f3eaff',
      body: { kind: 'moon', x: 0.66, y: 0.3, lit: 1, color: '#fbf3da', shade: '#e9dcb4' },
      clouds: 2, cloud: '#271d50',
      hillFar: '#2a2456', hillNear: '#231d4a', house: '#463d78', houseShade: '#3a3268', roof: '#1e1840', hillLight: '#ffcf6a', winDark: '#231d48',
      tree: '#1a1838', treeLight: '#2f2a5c', trunk: '#1a1530', cypress: '#16142f', cypressLight: '#221f44',
      wall: '#4a4078', wallShade: '#3c3366', coping: '#221b44', copingShade: '#1a1538',
      plaster: '#544a84', plasterShade: '#453c72', lead: '#6a6098', leadShade: '#564d82', leadLight: '#8075ad',
      win: '#ffcf6a', wood: '#2e2550', woodDark: '#201a3c',
      ground: '#2c2754', groundDark: '#231f47', groundLight: '#38326a',
      life: 'garland', critters: 'cat', cat: '#2c2648', catLight: '#463e6a', night: true, lamps: true,
    },
    {
      // Dawn (sabah): the morning star, an old crescent, birds and pigeons.
      sky: ['#16204a', '#1f2c5a', '#2c3a6a', '#45507c', '#6a6a8c', '#9c8796', '#d8a99a'],
      stars: 0.35, star: '#eef2ff',
      body: { kind: 'moon', x: 0.74, y: 0.27, lit: 0.12, color: '#f4efe0', shade: '#ddd5bf' },
      venus: [0.22, 0.27],
      clouds: 4, cloud: '#5d5f88',
      hillFar: '#4f5480', hillNear: '#41466f', house: '#7f7fa2', houseShade: '#686a8e', roof: '#33385c', hillLight: '#ffd890', winDark: '#4a4c72',
      tree: '#2f3a56', treeLight: '#4b5a7c', trunk: '#2a2a40', cypress: '#263049', cypressLight: '#344263',
      wall: '#8a8aa6', wallShade: '#727493', coping: '#4a3f5c', copingShade: '#3b334c',
      plaster: '#9a98b2', plasterShade: '#7f7e9c', lead: '#7d86a6', leadShade: '#666f91', leadLight: '#98a1bf',
      win: '#ffd890', wood: '#4a3f5c', woodDark: '#383049',
      ground: '#5f6282', groundDark: '#4e5070', groundLight: '#73769a',
      life: 'dawn', critters: 'pigeons', bird: '#2a2c4a', night: false,
    },
    {
      // Autumn evening: a half moon, the big tree gone red, leaves falling.
      sky: ['#0e2233', '#12293d', '#173147', '#1d3a52', '#26445c', '#365067', '#4d5d6e'],
      stars: 0.7, star: '#eaf7ff',
      body: { kind: 'moon', x: 0.42, y: 0.31, lit: 0.5, color: '#fbf3da', shade: '#e9dcb4' },
      clouds: 3, cloud: '#22405a',
      hillFar: '#2a4253', hillNear: '#223747', house: '#46606f', houseShade: '#3a5260', roof: '#5a3028', hillLight: '#f3bf5c', winDark: '#1f3242',
      tree: '#b04a2a', treeLight: '#dc7a3a', trunk: '#2b2220', cypress: '#14261f', cypressLight: '#1e3a2e',
      wall: '#5a7080', wallShade: '#4a5f6e', coping: '#5a2f28', copingShade: '#47251f',
      plaster: '#63798a', plasterShade: '#526777', lead: '#6f8596', leadShade: '#5a6f80', leadLight: '#869cad',
      win: '#ffc65e', wood: '#3b2a24', woodDark: '#2b1e1a',
      ground: '#3f5463', groundDark: '#334654', groundLight: '#4d6372',
      life: 'leaves', critters: 'pigeons', smoke: true, night: true,
    },
  ];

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

  function rr(x, left, top, w, h, r) {
    x.beginPath();
    x.roundRect(left, top, w, h, r);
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

  function diamond(g, cx, cy, rx, ry) {
    g.beginPath();
    g.moveTo(cx, cy - ry);
    g.lineTo(cx + rx, cy);
    g.lineTo(cx, cy + ry);
    g.lineTo(cx - rx, cy);
    g.closePath();
  }

  function circle(g, cx, cy, r) {
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
  }

  /** A row of kilim teeth: triangles along a band. */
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

  // ------------------------------------------------------------- tiles --

  /** The motif in the middle of each glazed tile, Iznik and kilim style. */
  function motif(x, k, m, T) {
    const C = TILE[k];
    const s = T / 36;
    if (k === GO) {
      // An eight-pointed star with a cream star inside.
      star8(x, m, m, 11 * s);
      x.fillStyle = C.ink;
      x.fill();
      star8(x, m, m, 6 * s);
      x.fillStyle = C.accent;
      x.fill();
      circle(x, m, m, 2 * s);
      x.fillStyle = C.ink;
      x.fill();
    } else if (k === BL) {
      // A white tulip with a red heart.
      x.fillStyle = C.ink;
      x.fillRect(m - 0.8 * s, m + 2 * s, 1.6 * s, 10 * s);
      x.beginPath();
      x.moveTo(m, m + 11 * s);
      x.quadraticCurveTo(m - 8 * s, m + 10 * s, m - 9.5 * s, m + 4 * s);
      x.quadraticCurveTo(m - 3 * s, m + 5 * s, m, m + 11 * s);
      x.moveTo(m, m + 11 * s);
      x.quadraticCurveTo(m + 8 * s, m + 10 * s, m + 9.5 * s, m + 4 * s);
      x.quadraticCurveTo(m + 3 * s, m + 5 * s, m, m + 11 * s);
      x.fill();
      x.beginPath();
      x.moveTo(m, m - 12 * s);
      x.quadraticCurveTo(m + 5.5 * s, m - 4 * s, m + 3.2 * s, m + 3 * s);
      x.lineTo(m - 3.2 * s, m + 3 * s);
      x.quadraticCurveTo(m - 5.5 * s, m - 4 * s, m, m - 12 * s);
      x.moveTo(m - 2 * s, m + 3 * s);
      x.quadraticCurveTo(m - 9.5 * s, m + 1 * s, m - 8.5 * s, m - 9 * s);
      x.quadraticCurveTo(m - 4.5 * s, m - 3 * s, m - 1 * s, m - 1 * s);
      x.moveTo(m + 2 * s, m + 3 * s);
      x.quadraticCurveTo(m + 9.5 * s, m + 1 * s, m + 8.5 * s, m - 9 * s);
      x.quadraticCurveTo(m + 4.5 * s, m - 3 * s, m + 1 * s, m - 1 * s);
      x.fill();
      x.fillStyle = C.accent;
      x.beginPath();
      x.ellipse(m, m - 2.5 * s, 1.5 * s, 4 * s, 0, 0, TAU);
      x.fill();
    } else if (k === WH) {
      // A cobalt quatrefoil, red heart, turquoise corners.
      x.fillStyle = C.corner;
      const b = 3.5 * s;
      const cs = 8 * s;
      x.beginPath();
      x.moveTo(b, b);
      x.lineTo(b + cs, b);
      x.lineTo(b, b + cs);
      x.moveTo(T - b, b);
      x.lineTo(T - b - cs, b);
      x.lineTo(T - b, b + cs);
      x.moveTo(b, T - b);
      x.lineTo(b + cs, T - b);
      x.lineTo(b, T - b - cs);
      x.moveTo(T - b, T - b);
      x.lineTo(T - b - cs, T - b);
      x.lineTo(T - b, T - b - cs);
      x.fill();
      x.fillStyle = C.ink;
      x.beginPath();
      for (const [dx, dy] of [[-5.4, 0], [5.4, 0], [0, -5.4], [0, 5.4]]) {
        x.moveTo(m + dx * s + 4.8 * s, m + dy * s);
        x.arc(m + dx * s, m + dy * s, 4.8 * s, 0, TAU);
      }
      x.fill();
      circle(x, m, m, 2.8 * s);
      x.fillStyle = C.accent;
      x.fill();
    } else if (k === CO) {
      // A kilim eye: cream lozenge, coral heart, blue dot, side hooks.
      diamond(x, m, m, 10.5 * s, 12 * s);
      x.fillStyle = C.ink;
      x.fill();
      x.beginPath();
      x.moveTo(3.5 * s, m - 4 * s);
      x.lineTo(8 * s, m);
      x.lineTo(3.5 * s, m + 4 * s);
      x.moveTo(T - 3.5 * s, m - 4 * s);
      x.lineTo(T - 8 * s, m);
      x.lineTo(T - 3.5 * s, m + 4 * s);
      x.fill();
      diamond(x, m, m, 5.5 * s, 6.5 * s);
      x.fillStyle = TILE[CO].base;
      x.fill();
      circle(x, m, m, 2.3 * s);
      x.fillStyle = C.accent;
      x.fill();
    } else if (k === MI) {
      // A six-petal rosette around a gold heart.
      x.fillStyle = C.ink;
      x.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6 - Math.PI / 2;
        const px = m + Math.cos(a) * 6.8 * s;
        const py = m + Math.sin(a) * 6.8 * s;
        x.moveTo(px + 3.8 * s, py);
        x.arc(px, py, 3.8 * s, 0, TAU);
      }
      x.fill();
      circle(x, m, m, 3.8 * s);
      x.fillStyle = C.accent;
      x.fill();
      circle(x, m, m, 1.4 * s);
      x.fillStyle = TILE[MI].dark;
      x.fill();
    } else {
      // A gold four-pointed star with cream dots between its points.
      star4(x, m, m, 12.5 * s, 3.6 * s);
      x.fillStyle = C.ink;
      x.fill();
      x.fillStyle = C.accent;
      x.beginPath();
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        x.moveTo(m + dx * 7.5 * s + 1.9 * s, m + dy * 7.5 * s);
        x.arc(m + dx * 7.5 * s, m + dy * 7.5 * s, 1.9 * s, 0, TAU);
      }
      x.fill();
    }
  }

  /** A glazed tile: bevelled face, motif, glaze glint, a crisp flat shadow. */
  function paintTile(k, T, S) {
    const C = TILE[k];
    const [c, x] = makeCanvas(T + 2, T + 3, S);
    const rad = Math.max(3, T * 0.12);
    x.fillStyle = 'rgba(10, 6, 20, 0.35)';
    rr(x, 1.5, 3, T, T, rad);
    x.fill();
    x.save();
    rr(x, 0, 0, T, T, rad);
    x.clip();
    x.fillStyle = C.base;
    x.fillRect(0, 0, T, T);
    const b = Math.max(2.5, T * 0.085);
    x.fillStyle = C.light;
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(T, 0);
    x.lineTo(T - b, b);
    x.lineTo(b, b);
    x.lineTo(b, T - b);
    x.lineTo(0, T);
    x.closePath();
    x.fill();
    x.fillStyle = C.dark;
    x.beginPath();
    x.moveTo(T, T);
    x.lineTo(0, T);
    x.lineTo(b, T - b);
    x.lineTo(T - b, T - b);
    x.lineTo(T - b, b);
    x.lineTo(T, 0);
    x.closePath();
    x.fill();
    motif(x, k, T / 2, T);
    // A short white glint on the glaze, top left.
    x.fillStyle = 'rgba(255, 255, 255, 0.6)';
    x.beginPath();
    x.moveTo(b + 1.5, b + T * 0.2);
    x.lineTo(b + T * 0.2, b + 1.5);
    x.lineTo(b + T * 0.2 + 3, b + 1.5);
    x.lineTo(b + 1.5, b + T * 0.2 + 3);
    x.closePath();
    x.fill();
    x.restore();
    x.strokeStyle = 'rgba(20, 12, 30, 0.55)';
    x.lineWidth = 1;
    rr(x, 0.5, 0.5, T - 1, T - 1, rad);
    x.stroke();
    return c;
  }

  // ---------------------------------------------------------- sprites --

  /** The copper tray (tepsija) seen edge on: hammered dots and a chased band. */
  function paintTray(pw, ph, M, S) {
    const [c, x] = makeCanvas(pw + M * 2, ph + M * 2, S);
    x.translate(M, M);
    x.save();
    rr(x, 0, 0, pw, ph, ph / 2);
    x.clip();
    x.fillStyle = '#c27a3a';
    x.fillRect(0, 0, pw, ph);
    x.fillStyle = '#ecb46e';
    x.fillRect(0, 0, pw, ph * 0.32);
    x.fillStyle = '#8a4f24';
    x.fillRect(0, ph * 0.74, pw, ph * 0.26);
    // The chased band: little lozenges with dots between.
    x.fillStyle = '#8a4f24';
    for (let px = 16; px < pw - 12; px += 12) {
      diamond(x, px, ph * 0.53, 3.2, 2.4);
      x.fill();
    }
    x.fillStyle = '#f3c98a';
    for (let px = 22; px < pw - 16; px += 12) x.fillRect(px - 0.7, ph * 0.53 - 0.7, 1.4, 1.4);
    x.fillStyle = '#ffe3b0';
    x.fillRect(ph * 0.6, 1.4, pw * 0.36, 1.4);
    x.restore();
    // Rivets at both ends.
    x.fillStyle = '#7a4520';
    circle(x, ph * 0.55, ph / 2, ph * 0.24);
    x.fill();
    circle(x, pw - ph * 0.55, ph / 2, ph * 0.24);
    x.fill();
    x.fillStyle = '#f3c98a';
    circle(x, ph * 0.5, ph * 0.44, ph * 0.1);
    x.fill();
    circle(x, pw - ph * 0.6, ph * 0.44, ph * 0.1);
    x.fill();
    return c;
  }

  /** The ball of light: cream face, gold edge, a dark rim so it reads on pale skies. */
  function paintBall(R, S) {
    const BS = R * 2 + 6;
    const m = BS / 2;
    const [c, x] = makeCanvas(BS, BS, S);
    x.fillStyle = 'rgba(40, 22, 12, 0.6)';
    circle(x, m, m, R + 1.4);
    x.fill();
    x.fillStyle = '#ffc94f';
    circle(x, m, m, R);
    x.fill();
    x.fillStyle = '#fff6dc';
    circle(x, m - 1.2, m - 1.2, R - 1.7);
    x.fill();
    x.fillStyle = '#ffffff';
    x.beginPath();
    x.ellipse(m - 3.4, m - 3.6, 2.4, 1.7, -0.7, 0, TAU);
    x.fill();
    return c;
  }

  function twinkleSprite(color, S) {
    const R = 10;
    const [c, g] = makeCanvas(R * 2, R * 2, S);
    star4(g, R, R, R, R * 0.28);
    g.fillStyle = color;
    g.fill();
    circle(g, R, R, R * 0.22);
    g.fillStyle = '#ffffff';
    g.fill();
    return c;
  }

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

  /** A pigeon facing right, feet at (15, 22): 0 stands, 1 pecks, 2 wings up, 3 wings down. */
  function pigeonSprite(frame, S) {
    const [c, g] = makeCanvas(30, 24, S);
    const BODY = '#9ea8bb';
    const WING = '#808ba1';
    const BAR = '#4e576b';
    const NECK = '#5f978a';
    const NECK2 = '#8a76a6';
    const HEAD = '#8a95ab';
    const TAIL = '#5d667a';
    g.translate(15, 22);
    if (frame < 2) {
      g.fillStyle = TAIL;
      g.beginPath();
      g.moveTo(-6, -9.5);
      g.lineTo(-14, -8.5);
      g.lineTo(-13, -4.5);
      g.lineTo(-5, -5.5);
      g.closePath();
      g.fill();
      g.fillStyle = '#d9787a';
      g.fillRect(-2.4, -4, 1.6, 4);
      g.fillRect(1.4, -4, 1.6, 4);
      g.fillStyle = BODY;
      g.beginPath();
      g.ellipse(-1, -8, 9, 5.6, -0.12, 0, TAU);
      g.fill();
      g.fillStyle = WING;
      g.beginPath();
      g.ellipse(-3, -8.6, 7, 3.8, -0.1, 0, TAU);
      g.fill();
      g.fillStyle = BAR;
      g.fillRect(-6.5, -8.6, 1.4, 3.8);
      g.fillRect(-3.4, -8.8, 1.4, 3.8);
      if (frame === 0) {
        g.fillStyle = NECK;
        g.beginPath();
        g.ellipse(5.5, -11, 3.6, 4.8, 0.3, 0, TAU);
        g.fill();
        g.fillStyle = NECK2;
        circle(g, 6.4, -9.4, 2.3);
        g.fill();
        g.fillStyle = HEAD;
        circle(g, 7, -15.6, 3.4);
        g.fill();
        g.fillStyle = '#eadccb';
        g.beginPath();
        g.moveTo(9.8, -16.4);
        g.lineTo(13.2, -15.3);
        g.lineTo(9.8, -14.4);
        g.closePath();
        g.fill();
        g.fillStyle = '#e8743c';
        circle(g, 7.7, -16.3, 1);
        g.fill();
      } else {
        g.fillStyle = NECK;
        g.beginPath();
        g.ellipse(7, -6.5, 3.4, 4.6, -0.9, 0, TAU);
        g.fill();
        g.fillStyle = HEAD;
        circle(g, 10.2, -3.6, 3.2);
        g.fill();
        g.fillStyle = '#eadccb';
        g.beginPath();
        g.moveTo(12.4, -2.2);
        g.lineTo(14.4, 0.4);
        g.lineTo(11.4, -0.6);
        g.closePath();
        g.fill();
        g.fillStyle = '#e8743c';
        circle(g, 10.8, -4.6, 0.9);
        g.fill();
      }
    } else {
      g.translate(0, -9);
      g.fillStyle = TAIL;
      g.beginPath();
      g.moveTo(-5, 0);
      g.lineTo(-14, -3.5);
      g.lineTo(-14, 3.5);
      g.closePath();
      g.fill();
      g.fillStyle = BODY;
      g.beginPath();
      g.ellipse(0, 0, 9, 4.4, 0, 0, TAU);
      g.fill();
      g.fillStyle = NECK;
      circle(g, 6.6, -1.6, 3.2);
      g.fill();
      g.fillStyle = HEAD;
      circle(g, 9, -3, 3);
      g.fill();
      g.fillStyle = '#eadccb';
      g.beginPath();
      g.moveTo(11.6, -3.6);
      g.lineTo(14.4, -2.6);
      g.lineTo(11.6, -1.8);
      g.closePath();
      g.fill();
      g.fillStyle = WING;
      g.beginPath();
      if (frame === 2) {
        g.moveTo(-5, -1.5);
        g.lineTo(3, -1.5);
        g.lineTo(-1, -12.5);
        g.lineTo(-8, -10);
      } else {
        g.moveTo(-5, 1);
        g.lineTo(3, 1);
        g.lineTo(-2, 10);
        g.lineTo(-9, 8);
      }
      g.closePath();
      g.fill();
      g.fillStyle = BAR;
      g.beginPath();
      if (frame === 2) {
        g.moveTo(-1, -12.5);
        g.lineTo(-8, -10);
        g.lineTo(-6.6, -7.8);
        g.lineTo(-0.6, -10);
      } else {
        g.moveTo(-2, 10);
        g.lineTo(-9, 8);
        g.lineTo(-7.4, 6);
        g.lineTo(-1.6, 7.6);
      }
      g.closePath();
      g.fill();
    }
    return c;
  }

  /** "+10" and so on: URW Gothic with a dark outline, so it reads on any sky. */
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
    g.strokeStyle = '#1a0e08';
    g.strokeText(str, w / 2, size / 2 + pad + 2);
    g.fillStyle = '#1a0e08';
    g.fillText(str, w / 2, size / 2 + pad + 3);
    g.fillStyle = color;
    g.fillText(str, w / 2, size / 2 + pad);
    return { c, w, h: size + pad * 2 };
  }

  /** The result card: a dark panel, a gold rule, kilim bands top and bottom. */
  function cardSprite(W, H, S) {
    const [c, g] = makeCanvas(W, H, S);
    g.fillStyle = '#120a06';
    rr(g, 0, 6, W, H - 6, 26);
    g.fill();
    g.fillStyle = '#2a1810';
    rr(g, 0, 0, W, H - 6, 26);
    g.fill();
    g.strokeStyle = '#d9a540';
    g.lineWidth = 2;
    rr(g, 10, 10, W - 20, H - 26, 18);
    g.stroke();
    g.save();
    g.beginPath();
    g.rect(24, 0, W - 48, H);
    g.clip();
    for (const y of [22, H - 42]) {
      kilimBand(g, y, 9, 24, W - 24, '#b8361f', '#f3e1bd');
      g.fillStyle = '#2a8a80';
      for (let x = 24 + 7; x < W - 24; x += 46.8) {
        diamond(g, x + 5, y + 4.5, 5, 4.5);
        g.fill();
      }
    }
    g.restore();
    return c;
  }

  /** The porch eave along the top: rafters, a carved fascia board. */
  function paintEave(w, S) {
    const [c, g] = makeCanvas(w, EAVE, S);
    g.fillStyle = '#3a2416';
    g.fillRect(0, 0, w, EAVE);
    for (let x = -6; x < w; x += 36) {
      g.fillStyle = '#4a2f1d';
      g.fillRect(x, 0, 24, 58);
      g.fillStyle = '#5c3b25';
      g.fillRect(x, 0, 3, 58);
      g.fillStyle = '#2c1b10';
      g.fillRect(x + 21, 0, 3, 58);
    }
    g.fillStyle = '#6e4529';
    g.fillRect(0, 58, w, EAVE - 58);
    g.fillStyle = '#8b5a35';
    g.fillRect(0, 58, w, 3);
    g.fillStyle = '#4a2c18';
    for (let x = 10; x < w; x += 20) {
      diamond(g, x, 70, 5, 5);
      g.fill();
    }
    g.fillStyle = '#d29b45';
    for (let x = 20; x < w; x += 20) g.fillRect(x - 1, 69, 2, 2);
    g.fillStyle = '#24150c';
    g.fillRect(0, EAVE - 2, w, 2);
    return c;
  }

  /** A porch post down one side: the walls the ball bounces off. */
  function paintPost(h, S) {
    const [c, g] = makeCanvas(WALL, h, S);
    g.fillStyle = '#5c3a24';
    g.fillRect(0, 0, WALL, h);
    g.fillStyle = '#7a5032';
    g.fillRect(0, 0, 3, h);
    g.fillStyle = '#3f2717';
    g.fillRect(WALL - 3, 0, 3, h);
    for (const y of [EAVE + 10, EAVE + 18, h - 70, h - 62]) {
      g.fillStyle = '#2c1b10';
      g.fillRect(0, y, WALL, 2);
      g.fillStyle = '#8b5a35';
      g.fillRect(0, y + 2, WALL, 1);
    }
    return c;
  }

  // ---------------------------------------------------------- the courtyard --

  function paintMoon(g, mx, my, mr, lit, color, shade) {
    g.fillStyle = color;
    g.globalAlpha = 0.035;
    circle(g, mx, my, mr * 1.75);
    g.fill();
    g.globalAlpha = 0.06;
    circle(g, mx, my, mr);
    g.fill();
    g.globalAlpha = 1;
    g.save();
    g.translate(mx, my);
    g.rotate(-0.35);
    g.beginPath();
    if (lit >= 0.999) {
      g.arc(0, 0, mr, 0, TAU);
    } else {
      g.arc(0, 0, mr, -Math.PI / 2, Math.PI / 2);
      const k = 1 - 2 * lit;
      if (Math.abs(k) > 0.01) g.ellipse(0, 0, Math.abs(k) * mr, mr, 0, Math.PI / 2, -Math.PI / 2, k > 0);
      else g.lineTo(0, -mr);
    }
    g.fillStyle = color;
    g.fill();
    g.clip();
    g.fillStyle = shade;
    for (const [cx, cy, cr] of [[0.3, -0.35, 0.2], [0.45, 0.3, 0.14], [-0.2, 0.1, 0.24], [-0.45, -0.4, 0.1], [0.08, 0.55, 0.1], [0.7, -0.05, 0.08]]) {
      circle(g, cx * mr, cy * mr, cr * mr);
      g.fill();
    }
    g.restore();
  }

  /**
   * The courtyard: sky, hills with houses, the big tree, the wall and gate,
   * the mosque and minaret, the šadrvan, the cobbled ground. Painted once per
   * scene and size. Returns the canvas and where the living things go.
   */
  function paintScene(w, h, S, idx) {
    const N = SCENES[idx];
    const [c, g] = makeCanvas(w, h, S);
    const u = h / 600;
    const R = rng(11 + idx * 37);
    const G = rng(4242); // geometry: the same courtyard in every scene
    const groundY = Math.round(h * 0.875);
    const wallTop = Math.round(h * 0.8);
    const snow = N.snow;
    const meta = { windows: [], twinkles: [], flies: [], chimneys: [], spouts: [], groundY, wallTop, cat: null, bulbs: null, tree: null };

    // Sky in flat bands.
    const skyBottom = Math.round(h * 0.8);
    const nb = N.sky.length;
    for (let i = 0; i < nb; i++) {
      const y0 = Math.round((skyBottom * i) / nb);
      const y1 = Math.round((skyBottom * (i + 1)) / nb);
      g.fillStyle = N.sky[i];
      g.fillRect(0, y0, w, y1 - y0 + 1);
    }
    g.fillRect(0, skyBottom, w, h - skyBottom);

    // Stars, and where a few of them twinkle.
    if (N.stars > 0) {
      g.fillStyle = N.star;
      const n = Math.round(170 * N.stars);
      for (let i = 0; i < n; i++) {
        const x = R() * w;
        const y = EAVE + R() * h * 0.55;
        g.globalAlpha = (0.3 + R() * 0.6) * (1 - (y - EAVE) / (h * 0.7));
        const s = R() < 0.85 ? 1.3 : 2.2;
        g.fillRect(Math.round(x), Math.round(y), s, s);
      }
      g.globalAlpha = 0.8;
      for (let i = 0; i < Math.round(9 * N.stars); i++) {
        const x = Math.round(R() * w);
        const y = Math.round(EAVE + 10 + R() * h * 0.4);
        g.fillRect(x - 3, y, 7, 1.2);
        g.fillRect(x, y - 3, 1.2, 7);
      }
      g.globalAlpha = 1;
      for (let i = 0; i < 10; i++) {
        const left = i % 3 === 0;
        meta.twinkles.push({
          x: left ? WALL + 16 + R() * 54 : 110 + R() * (w - 220),
          y: left ? EAVE + 16 + R() * 150 * u : EAVE + 30 + R() * h * 0.42,
          ph: R() * TAU,
          sp: 0.6 + R() * 1.1,
          s: 0.55 + R() * 0.5,
        });
      }
    }

    // Sun or moon: behind the mosaic, so breaking tiles uncovers it.
    const body = N.body;
    const bx = w * body.x;
    const by = h * body.y;
    if (body.kind === 'sun') {
      const sr = 40 * u;
      g.fillStyle = body.ring;
      g.globalAlpha = 0.2;
      circle(g, bx, by, sr * 1.9);
      g.fill();
      g.globalAlpha = 0.32;
      circle(g, bx, by, sr * 1.4);
      g.fill();
      g.globalAlpha = 1;
      g.fillStyle = body.color;
      circle(g, bx, by, sr);
      g.fill();
      g.fillStyle = '#fff1c4';
      circle(g, bx - sr * 0.12, by - sr * 0.12, sr * 0.72);
      g.fill();
    } else {
      paintMoon(g, bx, by, 30 * u, body.lit, body.color, body.shade);
    }
    if (N.venus) {
      const vx = w * N.venus[0];
      const vy = h * N.venus[1];
      g.fillStyle = '#fff6e0';
      star4(g, vx, vy, 10 * u, 2.2 * u);
      g.fill();
      circle(g, vx, vy, 2.8 * u);
      g.fill();
    }

    // Long flat clouds.
    g.fillStyle = N.cloud;
    for (let i = 0; i < N.clouds; i++) {
      const cw = (130 + R() * 170) * u;
      const ch = (7 + R() * 6) * u;
      const cx = R() * w;
      const cy = h * (0.2 + R() * 0.42);
      rr(g, cx - cw / 2, cy, cw, ch, ch / 2);
      g.fill();
      rr(g, cx - cw * 0.25, cy - ch * 0.75, cw * 0.45, ch, ch / 2);
      g.fill();
    }

    // Far hills: pines on the crest, small houses down the slope.
    const farY = (x) => h * 0.645 - h * 0.03 * Math.sin((x / w) * 4.2 + 0.6) - h * 0.014 * Math.sin((x / w) * 11 + 1.3);
    g.fillStyle = N.hillFar;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, farY(x));
    g.lineTo(w, h);
    g.closePath();
    g.fill();
    for (let x = 4; x < w; x += (8 + G() * 12) * u) {
      if (G() < 0.35) continue;
      const ph = (6 + G() * 9) * u;
      const py = farY(x) + 2 * u;
      g.beginPath();
      g.moveTo(x - ph * 0.32, py);
      g.lineTo(x, py - ph);
      g.lineTo(x + ph * 0.32, py);
      g.closePath();
      g.fill();
    }

    /** A Bosnian house on the hill: pale walls, a steep hipped roof, small windows. */
    const house = (x, base, wd, ht, near) => {
      g.fillStyle = near ? N.house : N.houseShade;
      g.fillRect(x, base - ht, wd, ht + 4 * u);
      if (near) {
        g.fillStyle = N.houseShade;
        g.fillRect(x + wd * 0.76, base - ht, wd * 0.24, ht + 4 * u);
      }
      const rh = wd * (0.42 + G() * 0.18);
      g.fillStyle = N.roof;
      g.beginPath();
      g.moveTo(x - wd * 0.16, base - ht + 1);
      g.lineTo(x + wd * 0.32, base - ht - rh);
      g.lineTo(x + wd * 0.68, base - ht - rh);
      g.lineTo(x + wd * 1.16, base - ht + 1);
      g.closePath();
      g.fill();
      if (snow) {
        g.fillStyle = N.snow;
        g.beginPath();
        g.moveTo(x - wd * 0.1, base - ht - 1 * u);
        g.lineTo(x + wd * 0.32, base - ht - rh);
        g.lineTo(x + wd * 0.68, base - ht - rh);
        g.lineTo(x + wd * 1.1, base - ht - 1 * u);
        g.lineTo(x + wd * 0.62, base - ht - rh * 0.5);
        g.lineTo(x + wd * 0.36, base - ht - rh * 0.56);
        g.closePath();
        g.fill();
      }
      const ws = Math.max(2, Math.round(wd * (near ? 0.17 : 0.2)));
      const xs = near ? [0.2, 0.56] : [0.38];
      for (const fx of xs) {
        const lit = G() < 0.5;
        const wx = Math.round(x + wd * fx);
        const wy = Math.round(base - ht * 0.68);
        g.fillStyle = lit ? N.hillLight : N.winDark;
        g.fillRect(wx, wy, ws, ws + 1);
        if (near && G() < 0.55) meta.windows.push({ x: wx, y: wy, w: ws, h: ws + 1, base: lit, on: lit, t: 3 + R() * 12 });
      }
      if (near && G() < 0.45) {
        const cx = x + wd * 0.64;
        g.fillStyle = N.roof;
        g.fillRect(cx, base - ht - rh * 0.95, 3 * u, rh * 0.6);
        if (x > w * 0.2 && x < w * 0.6 && meta.chimneys.length < 2) meta.chimneys.push({ x: cx + 1.5 * u, y: base - ht - rh * 0.95 });
      }
    };
    for (let i = 0; i < 26; i++) {
      const x = G() * w;
      house(x, farY(x) + (12 + G() * 22) * u, (8 + G() * 5) * u, (5 + G() * 3) * u, false);
    }

    // The nearer hill and its houses.
    const nearY = (x) => h * 0.718 - h * 0.022 * Math.sin((x / w) * 3.1 + 2.2) - h * 0.01 * Math.sin((x / w) * 9 + 0.4);
    g.fillStyle = N.hillNear;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, nearY(x));
    g.lineTo(w, h);
    g.closePath();
    g.fill();
    for (let x = -10 * u; x < w; x += (26 + G() * 22) * u) {
      const wd = (16 + G() * 8) * u;
      house(x, nearY(x + wd / 2) + (14 + G() * 16) * u, wd, (11 + G() * 4) * u, true);
    }

    // The big tree behind the wall: leaves, or bare branches in winter.
    const TR = rng(77);
    const tx = w * 0.115;
    const ty = h * 0.655;
    meta.tree = { x: tx, y: ty };
    if (N.bare) {
      g.lineCap = 'round';
      const branch = (x, y, ang, len, wd, depth) => {
        const x2 = x + Math.cos(ang) * len;
        const y2 = y + Math.sin(ang) * len;
        g.strokeStyle = N.trunk;
        g.lineWidth = wd;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x2, y2);
        g.stroke();
        if (snow && wd > 1.5) {
          g.strokeStyle = N.snow;
          g.lineWidth = Math.max(1, wd * 0.38);
          g.beginPath();
          g.moveTo(x, y - wd * 0.42);
          g.lineTo(x2, y2 - wd * 0.42);
          g.stroke();
        }
        if (depth <= 0) return;
        branch(x2, y2, ang - 0.38 - TR() * 0.3, len * (0.64 + TR() * 0.14), wd * 0.64, depth - 1);
        branch(x2, y2, ang + 0.32 + TR() * 0.3, len * (0.6 + TR() * 0.14), wd * 0.64, depth - 1);
      };
      branch(tx, wallTop + 4 * u, -Math.PI / 2, 62 * u, 10 * u, 4);
      g.lineCap = 'butt';
    } else {
      g.fillStyle = N.trunk;
      g.fillRect(tx - 5 * u, ty, 10 * u, wallTop - ty + 4);
      const lumps = [[-48, 14, 36], [44, 12, 38], [0, -22, 46], [-30, -46, 30], [34, -44, 30], [-62, -12, 26], [64, -14, 26], [6, 24, 40]];
      g.fillStyle = N.tree;
      g.beginPath();
      for (const [lx, ly, lr] of lumps) {
        g.moveTo(tx + (lx + lr) * u, ty + ly * u);
        g.arc(tx + lx * u, ty + ly * u, lr * u, 0, TAU);
      }
      g.fill();
      g.fillStyle = N.treeLight;
      g.beginPath();
      for (const [lx, ly, lr] of lumps) {
        const cx = tx + lx * u;
        const cy = ty + ly * u;
        g.moveTo(cx - lr * 0.85 * u, cy - lr * 0.3 * u);
        g.arc(cx, cy, lr * u, Math.PI * 1.1, Math.PI * 1.6);
        g.quadraticCurveTo(cx - lr * 0.3 * u, cy - lr * 0.55 * u, cx - lr * 0.85 * u, cy - lr * 0.3 * u);
      }
      g.fill();
      // Small leaf clusters, so the crown reads as leaves and not a blob.
      for (let i = 0; i < 22; i++) {
        const a = TR() * TAU;
        const d = Math.sqrt(TR()) * 62 * u;
        const lx = tx + Math.cos(a) * d * 1.15;
        const ly = ty - 12 * u + Math.sin(a) * d * 0.8;
        g.fillStyle = TR() < 0.6 ? N.treeLight : N.trunk;
        g.globalAlpha = 0.85;
        g.beginPath();
        g.ellipse(lx, ly, (5 + TR() * 4) * u, (2.6 + TR() * 1.6) * u, -0.5 + TR(), 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;
    }

    // The courtyard wall: plastered stone, a row of roof tiles on top.
    g.fillStyle = N.wall;
    g.fillRect(0, wallTop, w, groundY - wallTop + 2);
    g.fillStyle = N.wallShade;
    g.globalAlpha = 0.55;
    for (let row = 0, y = wallTop + 4 * u; y < groundY - 2; row++, y += 9 * u) {
      g.fillRect(0, Math.round(y + 9 * u), w, 1.2 * u);
      for (let x = (row % 2) * 14 * u; x < w; x += 28 * u) g.fillRect(Math.round(x), Math.round(y), 1.2 * u, 9 * u);
    }
    g.globalAlpha = 1;
    g.fillStyle = N.coping;
    g.fillRect(0, wallTop - 7 * u, w, 9 * u);
    g.fillStyle = N.copingShade;
    for (let x = 0; x < w; x += 8 * u) {
      g.beginPath();
      g.arc(x + 4 * u, wallTop + 2 * u, 4 * u, 0, Math.PI);
      g.fill();
    }
    if (snow) {
      g.fillStyle = N.snow;
      rr(g, -2, wallTop - 11 * u, w + 4, 6 * u, 3 * u);
      g.fill();
    }

    // The gate (kapija): two pillars, studded doors, a little tiled roof.
    const gx = w * 0.245;
    const gTop = wallTop - 22 * u;
    g.fillStyle = N.wall;
    g.fillRect(gx - 37 * u, gTop, 11 * u, groundY - gTop + 2);
    g.fillRect(gx + 26 * u, gTop, 11 * u, groundY - gTop + 2);
    g.fillStyle = N.wallShade;
    g.fillRect(gx - 29 * u, gTop, 3 * u, groundY - gTop + 2);
    g.fillRect(gx + 34 * u, gTop, 3 * u, groundY - gTop + 2);
    g.fillStyle = N.wood;
    g.fillRect(gx - 26 * u, gTop + 5 * u, 52 * u, groundY - gTop - 3 * u);
    g.fillStyle = N.woodDark;
    for (let x = gx - 26 * u + 6.5 * u; x < gx + 25 * u; x += 6.5 * u) g.fillRect(Math.round(x), gTop + 5 * u, 1 * u, groundY - gTop - 3 * u);
    g.fillRect(gx - 1 * u, gTop + 5 * u, 2 * u, groundY - gTop - 3 * u);
    g.fillStyle = '#d9a540';
    for (const yy of [gTop + 12 * u, groundY - 10 * u]) {
      for (let x = gx - 22 * u; x < gx + 23 * u; x += 6.5 * u) g.fillRect(Math.round(x), Math.round(yy), 1.6 * u, 1.6 * u);
    }
    g.strokeStyle = '#d9a540';
    g.lineWidth = 1.2 * u;
    for (const dx of [-5, 5]) {
      g.beginPath();
      g.arc(gx + dx * u, (gTop + groundY) / 2 + 3 * u, 2.4 * u, 0, TAU);
      g.stroke();
    }
    g.fillStyle = N.coping;
    g.beginPath();
    g.moveTo(gx - 52 * u, gTop + 3 * u);
    g.lineTo(gx - 22 * u, gTop - 22 * u);
    g.lineTo(gx + 22 * u, gTop - 22 * u);
    g.lineTo(gx + 52 * u, gTop + 3 * u);
    g.closePath();
    g.fill();
    g.fillStyle = N.copingShade;
    g.beginPath();
    g.moveTo(gx + 22 * u, gTop - 22 * u);
    g.lineTo(gx + 52 * u, gTop + 3 * u);
    g.lineTo(gx + 14 * u, gTop + 3 * u);
    g.closePath();
    g.fill();
    for (let x = gx - 50 * u; x < gx + 50 * u; x += 8 * u) {
      g.beginPath();
      g.arc(x + 4 * u, gTop + 3 * u, 4 * u, 0, Math.PI);
      g.fill();
    }
    if (snow) {
      g.fillStyle = N.snow;
      g.beginPath();
      g.moveTo(gx - 48 * u, gTop);
      g.lineTo(gx - 22 * u, gTop - 23 * u);
      g.lineTo(gx + 22 * u, gTop - 23 * u);
      g.lineTo(gx + 48 * u, gTop);
      g.lineTo(gx + 20 * u, gTop - 14 * u);
      g.lineTo(gx - 20 * u, gTop - 15 * u);
      g.closePath();
      g.fill();
    }
    const gateRoof = { x: gx, y: gTop - 22 * u };

    // The minaret, standing in the right margin: base, shaft, balcony, cone.
    const mnx = w * 0.953;
    const mw = 7.5 * u;
    g.fillStyle = N.plaster;
    g.fillRect(mnx - 12 * u, groundY - 46 * u, 24 * u, 48 * u);
    g.fillStyle = N.plasterShade;
    g.fillRect(mnx + 4 * u, groundY - 46 * u, 8 * u, 48 * u);
    const shaftTop = h * 0.4;
    const bal = h * 0.44;
    g.fillStyle = N.plaster;
    g.fillRect(mnx - mw, shaftTop, mw * 2, groundY - 46 * u - shaftTop);
    g.fillStyle = N.plasterShade;
    g.fillRect(mnx + mw * 0.35, shaftTop, mw * 0.65, groundY - 46 * u - shaftTop);
    g.fillStyle = N.leadShade;
    for (const yy of [h * 0.56, h * 0.68]) g.fillRect(mnx - mw - 1 * u, Math.round(yy), mw * 2 + 2 * u, 3 * u);
    g.fillStyle = N.win;
    g.fillRect(mnx - 1.5 * u, h * 0.6, 3 * u, 8 * u);
    g.fillRect(mnx - 1.5 * u, h * 0.72, 3 * u, 8 * u);
    g.fillStyle = N.leadShade;
    g.beginPath();
    g.moveTo(mnx - mw, bal + 11 * u);
    g.lineTo(mnx - 17 * u, bal);
    g.lineTo(mnx + 17 * u, bal);
    g.lineTo(mnx + mw, bal + 11 * u);
    g.closePath();
    g.fill();
    g.fillStyle = N.plaster;
    g.fillRect(mnx - 17 * u, bal - 7 * u, 34 * u, 7 * u);
    g.fillStyle = N.plasterShade;
    for (let x = mnx - 14 * u; x < mnx + 14 * u; x += 5 * u) g.fillRect(Math.round(x), bal - 5 * u, 2 * u, 4 * u);
    g.fillStyle = N.leadLight;
    g.fillRect(mnx - 18 * u, bal - 8.5 * u, 36 * u, 2 * u);
    if (snow) {
      g.fillStyle = N.snow;
      g.fillRect(mnx - 18 * u, bal - 10.5 * u, 36 * u, 2.5 * u);
    }
    g.fillStyle = N.plaster;
    g.fillRect(mnx - 6 * u, shaftTop - 24 * u, 12 * u, bal - 8 * u - shaftTop + 24 * u);
    g.fillStyle = N.plasterShade;
    g.fillRect(mnx + 2 * u, shaftTop - 24 * u, 4 * u, bal - 8 * u - shaftTop + 24 * u);
    g.fillStyle = N.win;
    g.fillRect(mnx - 2 * u, bal - 20 * u, 4 * u, 8 * u);
    const coneBase = shaftTop - 24 * u;
    const coneTop = coneBase - 62 * u;
    g.fillStyle = N.lead;
    g.beginPath();
    g.moveTo(mnx - 8.5 * u, coneBase + 1);
    g.lineTo(mnx, coneTop);
    g.lineTo(mnx + 8.5 * u, coneBase + 1);
    g.closePath();
    g.fill();
    g.fillStyle = N.leadShade;
    g.beginPath();
    g.moveTo(mnx, coneTop);
    g.lineTo(mnx + 8.5 * u, coneBase + 1);
    g.lineTo(mnx + 1.5 * u, coneBase + 1);
    g.closePath();
    g.fill();
    g.fillStyle = '#e2b04a';
    g.fillRect(mnx - 0.8 * u, coneTop - 14 * u, 1.6 * u, 14 * u);
    circle(g, mnx, coneTop - 6 * u, 2.4 * u);
    g.fill();
    circle(g, mnx, coneTop - 17 * u, 3.4 * u);
    g.fill();
    g.fillStyle = N.sky[1];
    circle(g, mnx + 1.4 * u, coneTop - 17.6 * u, 2.8 * u);
    g.fill();
    const balcony = { x: mnx, y: bal - 3 * u };

    // The mosque: hall, drum and lead dome, a portico with three small domes.
    const mx0 = w * 0.635;
    const mx1 = w * 0.905;
    const mcx = (mx0 + mx1) / 2;
    const hallTop = h * 0.69;
    const pTop = h * 0.785;
    g.fillStyle = N.plaster;
    g.fillRect(mx0 + 16 * u, hallTop, mx1 - mx0 - 32 * u, groundY - hallTop);
    g.fillStyle = N.plasterShade;
    g.fillRect(mx1 - 16 * u - (mx1 - mx0) * 0.22, hallTop, (mx1 - mx0) * 0.22, groundY - hallTop);
    g.fillStyle = N.leadShade;
    g.fillRect(mx0 + 12 * u, hallTop - 3 * u, mx1 - mx0 - 24 * u, 4 * u);
    const dr = 58 * u;
    const drumY = hallTop - 14 * u;
    g.fillStyle = N.plaster;
    g.fillRect(mcx - dr * 0.88, drumY, dr * 1.76, 15 * u);
    g.fillStyle = N.plasterShade;
    g.fillRect(mcx + dr * 0.45, drumY, dr * 0.43, 15 * u);
    g.fillStyle = N.win;
    for (const dx of [-0.62, -0.31, 0, 0.31, 0.62]) {
      const wx = mcx + dx * dr;
      g.beginPath();
      g.moveTo(wx - 2.5 * u, drumY + 12 * u);
      g.lineTo(wx - 2.5 * u, drumY + 6 * u);
      g.quadraticCurveTo(wx, drumY + 1.5 * u, wx + 2.5 * u, drumY + 6 * u);
      g.lineTo(wx + 2.5 * u, drumY + 12 * u);
      g.closePath();
      g.fill();
    }
    g.fillStyle = N.lead;
    g.beginPath();
    g.ellipse(mcx, drumY, dr, dr * 0.92, 0, Math.PI, TAU);
    g.fill();
    g.fillStyle = N.leadShade;
    g.beginPath();
    g.ellipse(mcx, drumY, dr, dr * 0.92, 0, Math.PI * 1.62, TAU);
    g.lineTo(mcx, drumY);
    g.closePath();
    g.fill();
    g.strokeStyle = N.leadLight;
    g.lineWidth = 1.2 * u;
    g.globalAlpha = 0.7;
    for (const k of [-0.72, -0.38, 0.38, 0.72]) {
      g.beginPath();
      g.moveTo(mcx + k * dr, drumY);
      g.quadraticCurveTo(mcx + k * dr * 0.86, drumY - dr * 0.62, mcx, drumY - dr * 0.92);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.fillStyle = N.leadShade;
    g.fillRect(mcx - dr - 2 * u, drumY - 2 * u, dr * 2 + 4 * u, 3 * u);
    g.fillStyle = '#e2b04a';
    const domeTop = drumY - dr * 0.92;
    g.fillRect(mcx - 1 * u, domeTop - 18 * u, 2 * u, 18 * u);
    circle(g, mcx, domeTop - 6 * u, 3 * u);
    g.fill();
    circle(g, mcx, domeTop - 22 * u, 4.4 * u);
    g.fill();
    g.fillStyle = N.sky[2];
    circle(g, mcx + 1.8 * u, domeTop - 22.8 * u, 3.6 * u);
    g.fill();
    // Upper windows of the hall, lit.
    g.fillStyle = N.win;
    for (const dx of [-0.3, 0, 0.3]) {
      const wx = mcx + dx * (mx1 - mx0);
      g.beginPath();
      g.moveTo(wx - 4 * u, hallTop + 30 * u);
      g.lineTo(wx - 4 * u, hallTop + 15 * u);
      g.quadraticCurveTo(wx, hallTop + 7 * u, wx + 4 * u, hallTop + 15 * u);
      g.lineTo(wx + 4 * u, hallTop + 30 * u);
      g.closePath();
      g.fill();
    }
    // The portico: a block, three small domes, five pointed arches.
    g.fillStyle = N.plaster;
    g.fillRect(mx0, pTop, mx1 - mx0, groundY - pTop + 2);
    g.fillStyle = N.plasterShade;
    g.fillRect(mx1 - (mx1 - mx0) * 0.12, pTop, (mx1 - mx0) * 0.12, groundY - pTop + 2);
    for (let i = 0; i < 3; i++) {
      const dx = mx0 + ((mx1 - mx0) * (i + 0.5)) / 3;
      g.fillStyle = N.lead;
      g.beginPath();
      g.ellipse(dx, pTop, 20 * u, 14 * u, 0, Math.PI, TAU);
      g.fill();
      g.fillStyle = N.leadShade;
      g.beginPath();
      g.ellipse(dx, pTop, 20 * u, 14 * u, 0, Math.PI * 1.62, TAU);
      g.lineTo(dx, pTop);
      g.closePath();
      g.fill();
      g.fillStyle = '#e2b04a';
      g.fillRect(dx - 0.7 * u, pTop - 20 * u, 1.4 * u, 7 * u);
    }
    g.fillStyle = N.leadShade;
    g.fillRect(mx0 - 2 * u, pTop - 2 * u, mx1 - mx0 + 4 * u, 3 * u);
    const arches = 5;
    const aw = (mx1 - mx0 - 16 * u) / arches;
    for (let i = 0; i < arches; i++) {
      const ax = mx0 + 8 * u + aw * (i + 0.5);
      const hw = aw * 0.36;
      const top = pTop + 10 * u;
      g.fillStyle = N.winDark;
      g.beginPath();
      g.moveTo(ax - hw, groundY + 1);
      g.lineTo(ax - hw, top + hw * 0.9);
      g.quadraticCurveTo(ax - hw, top, ax, top - hw * 0.15);
      g.quadraticCurveTo(ax + hw, top, ax + hw, top + hw * 0.9);
      g.lineTo(ax + hw, groundY + 1);
      g.closePath();
      g.fill();
      if (i === 2) {
        g.fillStyle = N.win;
        g.fillRect(ax - hw * 0.5, top + hw * 0.7, hw, groundY - top - hw * 0.7);
        g.fillStyle = N.woodDark;
        g.fillRect(ax - 0.6 * u, top + hw * 0.7, 1.2 * u, groundY - top - hw * 0.7);
      } else if (N.lamps) {
        // A hanging lamp (kandilj) in each arch.
        g.strokeStyle = N.leadLight;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(ax, top);
        g.lineTo(ax, top + 12 * u);
        g.stroke();
        g.fillStyle = N.win;
        g.beginPath();
        g.moveTo(ax - 4 * u, top + 12 * u);
        g.lineTo(ax + 4 * u, top + 12 * u);
        g.lineTo(ax, top + 19 * u);
        g.closePath();
        g.fill();
      }
    }
    g.fillStyle = N.leadShade;
    g.fillRect(mx0, groundY - 3 * u, mx1 - mx0, 4 * u);

    // The cobbled ground (kaldrma), or snow.
    g.fillStyle = N.ground;
    g.fillRect(0, groundY, w, h - groundY);
    g.fillStyle = N.groundDark;
    g.fillRect(0, groundY, w, 3 * u);
    if (!snow) {
      let y = groundY + 4 * u;
      let rh = 6 * u;
      let row = 0;
      while (y < h) {
        const sw = rh * 1.9;
        for (let x = (row % 2) * sw * 0.5 - sw; x < w + sw; x += sw) {
          const jw = sw * (0.76 + G() * 0.14);
          g.fillStyle = G() < 0.18 ? N.groundDark : N.groundLight;
          rr(g, x + (sw - jw) / 2, y, jw, rh * 0.78, rh * 0.35);
          g.fill();
        }
        y += rh;
        rh *= 1.13;
        row++;
      }
    } else {
      // Footprints from the gate to the fountain, drifts along the wall.
      g.fillStyle = N.groundLight;
      rr(g, -4, groundY + 2 * u, w + 8, 7 * u, 3.5 * u);
      g.fill();
      g.fillStyle = N.groundDark;
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const fx = gx + (w * 0.4 - gx) * t + (i % 2 ? 4 : -4) * u;
        const fy = groundY + (12 + t * 50) * u;
        g.beginPath();
        g.ellipse(fx, fy, (2.2 + t * 1.2) * u, (1.3 + t * 0.6) * u, 0, 0, TAU);
        g.fill();
      }
    }

    // The šadrvan: an eight-sided basin with taps, slim posts, a wide roof.
    const sx = w * 0.465;
    const sb = groundY + 8 * u;
    const bh = 30 * u;
    g.fillStyle = 'rgba(8, 6, 20, 0.22)';
    g.beginPath();
    g.ellipse(sx, sb + 1 * u, 92 * u, 7 * u, 0, 0, TAU);
    g.fill();
    g.fillStyle = N.plaster;
    g.fillRect(sx - 52 * u, sb - bh, 104 * u, bh);
    g.fillStyle = N.plasterShade;
    g.fillRect(sx - 70 * u, sb - bh, 18 * u, bh - 2 * u);
    g.fillRect(sx + 52 * u, sb - bh, 18 * u, bh - 2 * u);
    g.fillStyle = N.leadShade;
    g.globalAlpha = 0.5;
    g.fillRect(sx + 52 * u, sb - bh, 18 * u, bh - 2 * u);
    g.globalAlpha = 1;
    g.strokeStyle = N.plasterShade;
    g.lineWidth = 1.2 * u;
    for (const dx of [-48, -16, 16]) g.strokeRect(sx + dx * u + 2 * u, sb - bh + 6 * u, 28 * u, bh - 12 * u);
    g.fillStyle = N.leadLight;
    g.fillRect(sx - 72 * u, sb - bh - 4 * u, 144 * u, 5 * u);
    if (snow) {
      g.fillStyle = N.snow;
      rr(g, sx - 72 * u, sb - bh - 7 * u, 144 * u, 4 * u, 2 * u);
      g.fill();
    }
    for (const dx of [-32, 0, 32]) {
      const tx2 = sx + dx * u;
      g.fillStyle = '#b9773a';
      g.fillRect(tx2 - 2.5 * u, sb - bh + 9 * u, 5 * u, 4 * u);
      g.fillRect(tx2 - 1 * u, sb - bh + 12 * u, 2 * u, 3 * u);
      g.fillStyle = '#e5a95b';
      g.fillRect(tx2 - 2.5 * u, sb - bh + 9 * u, 5 * u, 1.2 * u);
      meta.spouts.push({ x: tx2, y0: sb - bh + 15 * u, y1: sb - 1 * u });
    }
    g.fillStyle = N.groundDark;
    g.fillRect(sx - 62 * u, sb - 2 * u, 124 * u, 3 * u);
    const roofY = sb - bh - 52 * u;
    g.fillStyle = N.wood;
    for (const dx of [-60, -20, 20, 60]) g.fillRect(sx + dx * u - 2.5 * u, roofY, 5 * u, sb - bh - 4 * u - roofY);
    g.fillStyle = N.woodDark;
    g.fillRect(sx - 64 * u, roofY, 128 * u, 8 * u);
    g.fillStyle = N.wood;
    for (let x = sx - 58 * u; x < sx + 60 * u; x += 9 * u) {
      diamond(g, x, roofY + 4 * u, 3 * u, 2.6 * u);
      g.fill();
    }
    g.fillStyle = N.lead;
    g.beginPath();
    g.moveTo(sx - 86 * u, roofY + 2 * u);
    g.quadraticCurveTo(sx - 40 * u, roofY - 6 * u, sx - 13 * u, roofY - 36 * u);
    g.lineTo(sx + 13 * u, roofY - 36 * u);
    g.quadraticCurveTo(sx + 40 * u, roofY - 6 * u, sx + 86 * u, roofY + 2 * u);
    g.closePath();
    g.fill();
    g.fillStyle = N.leadShade;
    g.beginPath();
    g.moveTo(sx + 8 * u, roofY + 2 * u);
    g.lineTo(sx + 13 * u, roofY - 36 * u);
    g.quadraticCurveTo(sx + 40 * u, roofY - 6 * u, sx + 86 * u, roofY + 2 * u);
    g.closePath();
    g.fill();
    g.strokeStyle = N.leadLight;
    g.lineWidth = 1.2 * u;
    g.beginPath();
    g.moveTo(sx - 13 * u, roofY - 36 * u);
    g.quadraticCurveTo(sx - 30 * u, roofY - 12 * u, sx - 50 * u, roofY);
    g.moveTo(sx, roofY - 36 * u);
    g.lineTo(sx - 4 * u, roofY + 1 * u);
    g.stroke();
    g.fillStyle = N.woodDark;
    g.fillRect(sx - 86 * u, roofY + 1 * u, 172 * u, 3 * u);
    if (snow) {
      g.fillStyle = N.snow;
      g.beginPath();
      g.moveTo(sx - 82 * u, roofY - 1 * u);
      g.quadraticCurveTo(sx - 40 * u, roofY - 9 * u, sx - 13 * u, roofY - 38 * u);
      g.lineTo(sx + 13 * u, roofY - 38 * u);
      g.quadraticCurveTo(sx + 40 * u, roofY - 9 * u, sx + 82 * u, roofY - 1 * u);
      g.quadraticCurveTo(sx + 36 * u, roofY - 14 * u, sx + 12 * u, roofY - 30 * u);
      g.lineTo(sx - 12 * u, roofY - 30 * u);
      g.quadraticCurveTo(sx - 36 * u, roofY - 14 * u, sx - 82 * u, roofY - 1 * u);
      g.closePath();
      g.fill();
    }
    g.fillStyle = N.lead;
    g.fillRect(sx - 7 * u, roofY - 46 * u, 14 * u, 11 * u);
    g.fillStyle = N.win;
    g.fillRect(sx - 3 * u, roofY - 43 * u, 2 * u, 5 * u);
    g.fillRect(sx + 1 * u, roofY - 43 * u, 2 * u, 5 * u);
    g.fillStyle = N.leadShade;
    g.beginPath();
    g.moveTo(sx - 9 * u, roofY - 45 * u);
    g.lineTo(sx, roofY - 58 * u);
    g.lineTo(sx + 9 * u, roofY - 45 * u);
    g.closePath();
    g.fill();
    g.fillStyle = '#e2b04a';
    g.fillRect(sx - 0.7 * u, roofY - 66 * u, 1.4 * u, 9 * u);
    circle(g, sx, roofY - 68 * u, 2.6 * u);
    g.fill();
    g.fillStyle = N.sky[3];
    circle(g, sx + 1.1 * u, roofY - 68.5 * u, 2.1 * u);
    g.fill();

    // A cypress in the left margin, in front of the wall.
    const cyx = w * 0.05;
    const cyb = groundY + 4 * u;
    const cyh = 252 * u;
    g.fillStyle = 'rgba(8, 6, 20, 0.2)';
    g.beginPath();
    g.ellipse(cyx + 8 * u, cyb, 20 * u, 4 * u, 0, 0, TAU);
    g.fill();
    g.fillStyle = N.cypress;
    g.beginPath();
    g.moveTo(cyx, cyb - cyh);
    g.quadraticCurveTo(cyx + cyh * 0.11, cyb - cyh * 0.45, cyx + cyh * 0.045, cyb);
    g.lineTo(cyx - cyh * 0.045, cyb);
    g.quadraticCurveTo(cyx - cyh * 0.11, cyb - cyh * 0.45, cyx, cyb - cyh);
    g.fill();
    g.fillStyle = snow ? N.snowShade : N.cypressLight;
    g.beginPath();
    g.moveTo(cyx, cyb - cyh);
    g.quadraticCurveTo(cyx - cyh * 0.1, cyb - cyh * 0.5, cyx - cyh * 0.06, cyb - cyh * 0.12);
    g.quadraticCurveTo(cyx - cyh * 0.05, cyb - cyh * 0.55, cyx, cyb - cyh);
    g.fill();

    // Lights strung from the minaret balcony down to the gate (mahya).
    if (N.life === 'garland') {
      const ax = balcony.x - 16 * u;
      const ay = balcony.y;
      const ex = gateRoof.x;
      const ey = gateRoof.y;
      const qx = (ax + ex) / 2;
      const qy = Math.max(ay, ey) + 50 * u;
      g.strokeStyle = N.woodDark;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(ax, ay);
      g.quadraticCurveTo(qx, qy, ex, ey);
      g.stroke();
      const cols = ['#ffd75e', '#ff8a7a', '#8fe0c8', '#ffd75e', '#b9a6ff'];
      meta.bulbs = [];
      for (let i = 1; i < 30; i++) {
        const t = i / 30;
        const bx2 = (1 - t) * (1 - t) * ax + 2 * (1 - t) * t * qx + t * t * ex;
        const by2 = (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * qy + t * t * ey + 2.5 * u;
        g.fillStyle = cols[i % cols.length];
        circle(g, bx2, by2, 2.6 * u);
        g.fill();
        meta.bulbs.push(bx2, by2);
      }
    }

    // Where the fireflies wander, where the cat sits.
    const FR = rng(99);
    for (let i = 0; i < 14; i++) {
      const zone = i % 3;
      meta.flies.push({
        x: zone === 0 ? w * (0.03 + FR() * 0.18) : zone === 1 ? w * (0.38 + FR() * 0.18) : w * (0.28 + FR() * 0.08),
        y: h * (0.69 + FR() * 0.17),
        ph: FR() * TAU,
        sp: 0.5 + FR() * 0.8,
      });
    }
    meta.cat = { x: w * 0.36, y: wallTop - 6 * u, s: u };
    return { c, meta };
  }

  NNApps.register({
    id: 'bounce',
    mount(el, ctx) {
      const { sound, palette: P, kit, store } = ctx;
      const FONT = P.font;

      // ---- state
      let state = 'start'; // start | serve | play | clear | over | won
      const tiles = new Uint8Array(COLS * ROWS);
      let remaining = 0;
      let level = 0;
      let speed = SPEEDS[0];
      let score = 0;
      let lives = LIVES;
      let combo = 0;
      let best = Number(store.get('best', 0)) || 0;
      let newBest = false;
      const ball = { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0 };
      let padX = 0;
      let introAt = -1e9;
      let clearAt = 0;
      let endedAt = 0;
      let tilesDirty = true;
      let acc = 0;
      let last = 0;
      let lastDraw = 0;
      let raf = 0;
      let disposed = false;
      let pressed = null;
      const buttons = [];
      const touching = [];
      let tap = null;

      // The courtyard scene, which moves on with each level and each round.
      let sceneBase = mod(Number(store.get('scene', 0)) || 0, SCENES.length);
      let played = false;
      let sceneIdx = sceneBase;
      let N = SCENES[sceneIdx];
      let bg = null;
      let meta = null;
      let prevBg = null;
      let fadeAt = -1e9;

      // Juice: squash, nudges, score bump.
      let squash = 0;
      let squashAng = 0;
      let padSq = 0;
      let shakeT = 0;
      let shakeMag = 0;
      let shX = 0;
      let shY = 0;
      let bump = 0;

      const trailX = new Float32Array(TRAIL);
      const trailY = new Float32Array(TRAIL);
      let trailHead = 0;
      let trailLen = 0;

      const sx = new Float32Array(MAX_SHARDS);
      const sy = new Float32Array(MAX_SHARDS);
      const svx = new Float32Array(MAX_SHARDS);
      const svy = new Float32Array(MAX_SHARDS);
      const srot = new Float32Array(MAX_SHARDS);
      const svr = new Float32Array(MAX_SHARDS);
      const slife = new Float32Array(MAX_SHARDS);
      const smax = new Float32Array(MAX_SHARDS);
      const ssize = new Float32Array(MAX_SHARDS);
      const skind = new Uint8Array(MAX_SHARDS);
      const sshape = new Uint8Array(MAX_SHARDS); // 0 triangle, 1 chip, 2 star
      let shardNext = 0;
      let shardsAlive = 0;
      const fx = new Float32Array(MAX_FLASHES);
      const fy = new Float32Array(MAX_FLASHES);
      const flife = new Float32Array(MAX_FLASHES);
      const fkind = new Uint8Array(MAX_FLASHES); // 0 ring, 1-6 a tile popping
      let flashNext = 0;
      let flashesAlive = 0;
      const FLASH_T = 0.2;
      const px = new Float32Array(MAX_POPS);
      const py = new Float32Array(MAX_POPS);
      const plife = new Float32Array(MAX_POPS);
      const pval = new Uint8Array(MAX_POPS);
      let popNext = 0;
      let popsAlive = 0;
      const POP_T = 0.8;
      const cfx = new Float32Array(MAX_CONF);
      const cfy = new Float32Array(MAX_CONF);
      const cfvx = new Float32Array(MAX_CONF);
      const cfvy = new Float32Array(MAX_CONF);
      const cfr = new Float32Array(MAX_CONF);
      const cfvr = new Float32Array(MAX_CONF);
      const cflife = new Float32Array(MAX_CONF);
      const cfcol = new Uint8Array(MAX_CONF);
      const cfph = new Float32Array(MAX_CONF);
      let confAlive = 0;

      // ---- ambient life
      let world = 0;
      const SNOW = 70;
      const snX = new Float32Array(SNOW);
      const snY = new Float32Array(SNOW);
      const snV = new Float32Array(SNOW);
      const snS = new Float32Array(SNOW);
      const snP = new Float32Array(SNOW);
      const LEAVES = 12;
      const lfX = new Float32Array(LEAVES);
      const lfY = new Float32Array(LEAVES);
      const lfV = new Float32Array(LEAVES);
      const lfR = new Float32Array(LEAVES);
      const lfP = new Float32Array(LEAVES);
      const lfK = new Uint8Array(LEAVES);
      const flock = { on: false, t: 0, y: 0, dir: 1, next: 3 };
      const shoot = { on: false, t: 0, x: 0, y: 0, next: 6 };
      const SMOKE = 4;
      const smT = new Float32Array(SMOKE * 2);
      const cat = { blinkIn: 3, blink: 0, earIn: 5, ear: 0, look: 0, up: 0 };
      const PIGEONS = 5;
      const pigeons = [];
      for (let i = 0; i < PIGEONS; i++) pigeons.push({ x: 0, y: 0, dir: 1, st: 0, t: 0, hx: 0, hy: 0, vx: 0, vy: 0, flap: 0 });
      const DASH = [3, 4];

      // ---- layout and painted art
      let W = 0;
      let H = 0;
      let dpr = 1;
      let pitch = 40;
      let tileSize = 36;
      let gx = 0;
      let gy = 0;
      let ceilY = EAVE;
      let padW = 132;
      const padH = 14;
      let padTop = 552;
      const R = 9;
      const BS = R * 2 + 6;
      const PM = 3;
      let tileLayer = null;
      let tileCtx = null;
      const TM = 6; // tile layer margin, for the flat shadows
      const tileArt = [];
      let ballArt = null;
      let trayArt = null;
      let eaveArt = null;
      let postArt = null;
      let twinkle = null;
      let leafArt = [];
      let pigeonArt = [];
      let popArt = [];
      let card = null;

      const fit = kit.fitCanvas(el, (w, h) => {
        layout(w, h);
        last = 0;
        request();
      });
      const canvas = fit.canvas;
      const g = fit.ctx;

      function layout(w, h) {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        pitch = Math.max(24, Math.floor(Math.min((w - 180) / COLS, (h * 0.47) / ROWS)));
        tileSize = pitch - 4;
        gx = Math.round((w - COLS * pitch) / 2);
        ceilY = EAVE;
        gy = ceilY + 26;
        padW = Math.round(clamp(w * 0.13, 100, 170));
        padTop = h - 48;
        padX = clamp(padX || w / 2, WALL + padW / 2, w - WALL - padW / 2);

        for (let k = 1; k <= 6; k++) tileArt[k] = paintTile(k, tileSize, dpr);
        const [tc, tx] = makeCanvas(COLS * pitch + TM * 2, ROWS * pitch + TM * 2, dpr);
        tileLayer = tc;
        tileCtx = tx;
        tilesDirty = true;
        ballArt = paintBall(R, dpr);
        trayArt = paintTray(padW, padH, PM, dpr);
        eaveArt = paintEave(w, dpr);
        postArt = paintPost(h, dpr);
        twinkle = twinkleSprite('#fff6d8', dpr);
        leafArt = [leafSprite('#e0823a', '#a24f1f', dpr), leafSprite('#c8452c', '#8a2a18', dpr), leafSprite('#e8b23a', '#a87a1c', dpr)];
        pigeonArt = [0, 1, 2, 3].map((f) => pigeonSprite(f, dpr));
        popArt = [];
        for (let i = 1; i <= 8; i++) {
          const col = i <= 2 ? '#fff1d0' : i <= 5 ? '#ffd36e' : '#ff9a7a';
          popArt[i] = textSprite(`+${i * 10}`, i <= 2 ? 24 : 28, col, dpr, FONT);
        }
        card = cardSprite(CARD_W, CARD_H, dpr);
        paintCurrent();
        prevBg = null;
        resetAmbient();
        if (state === 'serve' || state === 'start') restBall();
      }

      function paintCurrent() {
        const p = paintScene(W, H, dpr, sceneIdx);
        bg = p.c;
        meta = p.meta;
      }

      /** Moves the courtyard on to another scene, fading from the last. */
      function setScene(i, fade) {
        i = mod(i, SCENES.length);
        if (i === sceneIdx && bg) return;
        const old = bg;
        sceneIdx = i;
        N = SCENES[i];
        if (!W) return;
        paintCurrent();
        prevBg = fade ? old : null;
        fadeAt = performance.now();
        resetAmbient();
      }

      function resetAmbient() {
        for (let i = 0; i < SNOW; i++) {
          snX[i] = Math.random() * W;
          snY[i] = Math.random() * H;
          snV[i] = 22 + Math.random() * 38;
          snS[i] = Math.random() < 0.3 ? 3 : 2;
          snP[i] = Math.random() * TAU;
        }
        for (let i = 0; i < LEAVES; i++) {
          lfX[i] = Math.random() * W * 0.7;
          lfY[i] = Math.random() * H;
          lfV[i] = 30 + Math.random() * 30;
          lfR[i] = Math.random() * TAU;
          lfP[i] = Math.random() * TAU;
          lfK[i] = i % 3;
        }
        flock.on = false;
        flock.next = 2 + Math.random() * 4;
        shoot.on = false;
        for (let i = 0; i < SMOKE * 2; i++) smT[i] = (i % SMOKE) / SMOKE;
        for (let i = 0; i < PIGEONS; i++) {
          const p = pigeons[i];
          p.x = W * (0.12 + Math.random() * 0.76);
          p.y = meta ? meta.groundY + 18 + Math.random() * (H - meta.groundY - 26) : H - 30;
          p.hx = p.x;
          p.hy = p.y;
          p.dir = Math.random() < 0.5 ? -1 : 1;
          p.st = 0;
          p.t = Math.random() * 2;
        }
      }

      function renderTiles() {
        const x = tileCtx;
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        x.clearRect(0, 0, COLS * pitch + TM * 2, ROWS * pitch + TM * 2);
        for (let i = 0; i < tiles.length; i++) {
          const k = tiles[i];
          if (!k) continue;
          const left = TM + (i % COLS) * pitch + 2;
          const top = TM + Math.floor(i / COLS) * pitch + 2;
          x.drawImage(tileArt[k], left, top, tileSize + 2, tileSize + 3);
        }
        tilesDirty = false;
      }

      // ---- drawing

      function text(str, x, y, size, weight, color, align = 'center') {
        g.font = `${weight} ${size}px ${FONT}`;
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.fillStyle = color;
        g.fillText(str, x, y);
      }

      /** Text with a flat dark shadow under it. */
      function shadowText(str, x, y, size, color) {
        text(str, x, y + Math.max(2, size * 0.05), size, 600, '#120a06');
        text(str, x, y, size, 600, color);
      }

      const worldT = () => g.setTransform(dpr, 0, 0, dpr, shX * dpr, shY * dpr);
      const setT = (x, y, rot, scx, scy) => {
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        g.setTransform(dpr * c * scx, dpr * s * scx, -dpr * s * scy, dpr * c * scy, (x + shX) * dpr, (y + shY) * dpr);
      };

      function drawTiles(now) {
        const t = now - introAt;
        if (t >= INTRO_MS) {
          if (tilesDirty) renderTiles();
          g.drawImage(tileLayer, gx - TM, gy - TM, COLS * pitch + TM * 2, ROWS * pitch + TM * 2);
          return;
        }
        // A new mosaic lays itself out from the middle, each tile with a little bounce.
        for (let i = 0; i < tiles.length; i++) {
          const k = tiles[i];
          if (!k) continue;
          const c = i % COLS;
          const r = Math.floor(i / COLS);
          const delay = (Math.abs(c - 10) + Math.abs(r - 3) * 1.4) * 26;
          const u = clamp((t - delay) / 380, 0, 1);
          if (u <= 0) continue;
          const e = 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2);
          const s = 0.35 + 0.65 * e;
          const cx = gx + c * pitch + pitch / 2;
          const cy = gy + r * pitch + pitch / 2;
          g.globalAlpha = Math.min(1, u * 1.8);
          g.drawImage(tileArt[k], cx - ((tileSize + 2) * s) / 2, cy - ((tileSize + 3) * s) / 2, (tileSize + 2) * s, (tileSize + 3) * s);
        }
        g.globalAlpha = 1;
      }

      function drawEffects() {
        if (flashesAlive) {
          for (let i = 0; i < MAX_FLASHES; i++) {
            const l = flife[i];
            if (l <= 0) continue;
            const u = l / FLASH_T;
            const k = fkind[i];
            if (k) {
              // The tile puffs up and fades as it breaks.
              const s = 1 + 0.45 * (1 - u);
              g.globalAlpha = u * 0.9;
              g.drawImage(tileArt[k], fx[i] - ((tileSize + 2) * s) / 2, fy[i] - ((tileSize + 3) * s) / 2, (tileSize + 2) * s, (tileSize + 3) * s);
              g.globalAlpha = u * 0.8;
              g.strokeStyle = '#fff6dc';
              g.lineWidth = 2;
              const q = tileSize * (0.6 + 0.6 * (1 - u));
              g.strokeRect(fx[i] - q, fy[i] - q, q * 2, q * 2);
            } else {
              g.globalAlpha = u;
              g.strokeStyle = '#fff6dc';
              g.lineWidth = 3;
              circle(g, fx[i], fy[i], 10 + 44 * (1 - u));
              g.stroke();
            }
          }
          g.globalAlpha = 1;
        }
        if (shardsAlive) {
          for (let i = 0; i < MAX_SHARDS; i++) {
            const l = slife[i];
            if (l <= 0) continue;
            const s = ssize[i];
            g.globalAlpha = Math.min(1, (l / smax[i]) * 2.2);
            g.fillStyle = SHARD[skind[i]];
            const shape = sshape[i];
            if (shape === 2) {
              worldT();
              const ts = s * 2.4;
              g.drawImage(twinkle, sx[i] - ts / 2, sy[i] - ts / 2, ts, ts);
              continue;
            }
            setT(sx[i], sy[i], srot[i], 1, 1);
            if (shape === 1) {
              g.fillRect(-s / 2, -s / 2, s, s);
            } else {
              g.beginPath();
              g.moveTo(s * 1.2, 0);
              g.lineTo(-s * 0.6, s * 0.8);
              g.lineTo(-s * 0.5, -s * 0.7);
              g.closePath();
              g.fill();
            }
          }
          worldT();
          g.globalAlpha = 1;
        }
      }

      function drawPops() {
        if (!popsAlive) return;
        for (let i = 0; i < MAX_POPS; i++) {
          const l = plife[i];
          if (l <= 0) continue;
          const p = 1 - l / POP_T;
          const a = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
          const s = p < 0.15 ? 0.7 + (p / 0.15) * 0.5 : 1.2 - Math.min(1, (p - 0.15) / 0.2) * 0.2;
          const t = popArt[pval[i]];
          g.globalAlpha = a;
          g.drawImage(t.c, px[i] - (t.w * s) / 2, py[i] - (t.h * s) / 2 - 34 * easeOut(p), t.w * s, t.h * s);
        }
        g.globalAlpha = 1;
      }

      function drawConfetti() {
        if (!confAlive) return;
        for (let i = 0; i < MAX_CONF; i++) {
          if (cflife[i] <= 0) continue;
          g.fillStyle = SHARD[cfcol[i]];
          g.globalAlpha = Math.min(1, cflife[i] * 2);
          setT(cfx[i], cfy[i], cfr[i], 1, Math.cos(world * 7 + cfph[i]));
          if (i % 3 === 0) {
            g.beginPath();
            g.moveTo(0, -5);
            g.lineTo(5, 4);
            g.lineTo(-5, 4);
            g.closePath();
            g.fill();
          } else {
            g.fillRect(-5, -3, 10, 6);
          }
        }
        worldT();
        g.globalAlpha = 1;
      }

      function drawPaddle() {
        const s = padSq;
        const pw = padW * (1 + 0.07 * s);
        const ph = padH * (1 - 0.3 * s);
        const top = padTop + (padH - ph) + 1.5 * s;
        // A flat shadow on the ground, then the tray.
        g.fillStyle = 'rgba(10, 6, 20, 0.28)';
        g.beginPath();
        g.ellipse(padX, padTop + padH + 9, pw * 0.42, 4, 0, 0, TAU);
        g.fill();
        const kx = pw / padW;
        const ky = ph / padH;
        g.drawImage(trayArt, padX - pw / 2 - PM * kx, top - PM * ky, (padW + PM * 2) * kx, (padH + PM * 2) * ky);
      }

      function drawBall(x, y, withTrail) {
        if (withTrail && trailLen > 1) {
          g.fillStyle = '#fff1d0';
          for (let i = 1; i < trailLen; i++) {
            const j = (trailHead - 1 - i + TRAIL * 2) % TRAIL;
            const f = 1 - i / TRAIL;
            g.globalAlpha = 0.34 * f;
            circle(g, trailX[j], trailY[j], R * (0.3 + 0.55 * f));
            g.fill();
          }
          g.globalAlpha = 1;
        }
        if (squash > 0) {
          // Squashed flat against what it hit, for a moment.
          const s = squash;
          const c = Math.cos(squashAng);
          const n = Math.sin(squashAng);
          const a = 1 - 0.3 * s;
          const b = 1 + 0.2 * s;
          // R(ang) . diag(a, b) . R(-ang)
          const m11 = a * c * c + b * n * n;
          const m12 = (a - b) * c * n;
          const m22 = a * n * n + b * c * c;
          g.setTransform(dpr * m11, dpr * m12, dpr * m12, dpr * m22, (x + shX) * dpr, (y + shY) * dpr);
          g.drawImage(ballArt, -BS / 2, -BS / 2, BS, BS);
          worldT();
        } else {
          g.drawImage(ballArt, x - BS / 2, y - BS / 2, BS, BS);
        }
      }

      /** Small things that live in the courtyard, drawn behind the mosaic. */
      function drawAmbient() {
        const m = meta;
        const night = N.night;
        if (m.twinkles.length) {
          for (let i = 0; i < m.twinkles.length; i++) {
            const t = m.twinkles[i];
            const a = 0.5 + 0.5 * Math.sin(world * t.sp * 2 + t.ph);
            if (a < 0.2) continue;
            g.globalAlpha = a * (night ? 1 : 0.6);
            const s = 14 * t.s * (0.7 + 0.3 * a);
            g.drawImage(twinkle, t.x - s / 2, t.y - s / 2, s, s);
          }
          g.globalAlpha = 1;
        }
        if (shoot.on) {
          const p = shoot.t / 0.7;
          const hx = shoot.x - 260 * p;
          const hy = shoot.y + 110 * p;
          g.strokeStyle = '#f4f1ff';
          g.lineWidth = 2;
          g.globalAlpha = 1 - p;
          g.beginPath();
          g.moveTo(hx, hy);
          g.lineTo(hx + 70, hy - 30);
          g.stroke();
          g.globalAlpha = 1;
        }
        // Lights in the houses on the hill go on and off.
        for (let i = 0; i < m.windows.length; i++) {
          const wdw = m.windows[i];
          if (wdw.on === wdw.base) continue;
          g.fillStyle = wdw.on ? N.hillLight : N.winDark;
          g.fillRect(wdw.x, wdw.y, wdw.w, wdw.h);
        }
        if (N.smoke) {
          g.fillStyle = N.snow ? '#c9d3e6' : '#9aaabb';
          for (let c = 0; c < m.chimneys.length; c++) {
            const ch = m.chimneys[c];
            for (let i = 0; i < SMOKE; i++) {
              const t = smT[c * SMOKE + i];
              g.globalAlpha = 0.35 * (1 - t);
              circle(g, ch.x + Math.sin(t * 5 + c) * 3 + t * 10, ch.y - 4 - t * 34, 2 + t * 6);
              g.fill();
            }
          }
          g.globalAlpha = 1;
        }
        if (m.bulbs) {
          // The mahya lights twinkle along the string.
          const step = Math.floor(world * 3);
          g.fillStyle = '#fffbe8';
          for (let i = 0; i < m.bulbs.length; i += 2) {
            if (((i >> 1) + step) % 4) continue;
            circle(g, m.bulbs[i], m.bulbs[i + 1], 1.8);
            g.fill();
          }
        }
        if (flock.on) {
          g.strokeStyle = N.bird;
          g.lineWidth = 2.2;
          g.lineJoin = 'round';
          const p = flock.t / 9;
          for (let i = 0; i < 6; i++) {
            const bx = flock.dir > 0 ? -60 + (W + 140) * p - i * 30 : W + 60 - (W + 140) * p + i * 30;
            const by = flock.y + Math.sin(i * 2.1) * 16 + Math.sin(world * 2 + i) * 5;
            const flap = Math.sin(world * 14 + i * 1.7) * 5;
            g.beginPath();
            g.moveTo(bx - 9, by - flap);
            g.quadraticCurveTo(bx - 4, by - 3, bx, by + 1);
            g.quadraticCurveTo(bx + 4, by - 3, bx + 9, by - flap);
            g.stroke();
          }
          g.lineJoin = 'miter';
        }
        // Water running from the šadrvan taps.
        g.strokeStyle = '#d8ecff';
        g.lineWidth = 1.6;
        g.setLineDash(DASH);
        g.lineDashOffset = -world * 40;
        g.beginPath();
        for (let i = 0; i < m.spouts.length; i++) {
          const s = m.spouts[i];
          g.moveTo(s.x, s.y0);
          g.lineTo(s.x, s.y1);
        }
        g.stroke();
        g.setLineDash([]);
        g.lineDashOffset = 0;
        if (N.life === 'fireflies') {
          g.fillStyle = '#e4f27a';
          for (let i = 0; i < m.flies.length; i++) {
            const f = m.flies[i];
            const a = Math.sin(world * f.sp * 2.2 + f.ph);
            if (a < 0.1) continue;
            g.globalAlpha = a;
            circle(g, f.x + Math.sin(world * f.sp + f.ph) * 22, f.y + Math.cos(world * f.sp * 1.3 + f.ph) * 12, 2.4);
            g.fill();
          }
          g.globalAlpha = 1;
        }
        if (N.critters === 'cat') drawCat();
        else drawPigeons();
      }

      /** The cat on the wall: blinks, flicks an ear, follows the ball with its eyes. */
      function drawCat() {
        const m = meta.cat;
        const s = m.s * 1.15;
        const x = m.x;
        const y = m.y;
        const look = cat.look;
        const sw = Math.sin(world * 1.4);
        g.strokeStyle = N.cat;
        g.lineCap = 'round';
        g.lineWidth = 5 * s;
        g.beginPath();
        g.moveTo(x + 8 * s, y - 4 * s);
        g.bezierCurveTo(x + 24 * s, y - 2 * s, x + 22 * s + sw * 4 * s, y + 12 * s, x + 18 * s + sw * 6 * s, y + 22 * s);
        g.stroke();
        g.lineCap = 'butt';
        g.fillStyle = N.cat;
        g.beginPath();
        g.ellipse(x, y - 13 * s, 12 * s, 14 * s, 0, 0, TAU);
        g.fill();
        g.beginPath();
        g.ellipse(x + 6 * s, y - 7 * s, 8 * s, 8 * s, 0, 0, TAU);
        g.fill();
        g.fillStyle = N.catLight;
        g.beginPath();
        g.ellipse(x - 2 * s + look * 1.5 * s, y - 14 * s, 5 * s, 9 * s, 0, 0, TAU);
        g.fill();
        g.beginPath();
        g.ellipse(x - 6 * s, y - 1.5 * s, 3.4 * s, 2.2 * s, 0, 0, TAU);
        g.ellipse(x + 1 * s, y - 1.5 * s, 3.4 * s, 2.2 * s, 0, 0, TAU);
        g.fill();
        const hx = x - 1 * s + look * 3 * s;
        const hy = y - 31 * s - cat.up * 1.5 * s;
        g.fillStyle = N.cat;
        circle(g, hx, hy, 9.5 * s);
        g.fill();
        const flick = cat.ear > 0 ? 2.5 * s : 0;
        g.beginPath();
        g.moveTo(hx - 9 * s, hy - 2 * s);
        g.lineTo(hx - 7 * s - flick, hy - 15 * s);
        g.lineTo(hx - 1.5 * s, hy - 8 * s);
        g.closePath();
        g.moveTo(hx + 9 * s, hy - 2 * s);
        g.lineTo(hx + 7 * s, hy - 15 * s);
        g.lineTo(hx + 1.5 * s, hy - 8 * s);
        g.closePath();
        g.fill();
        g.fillStyle = '#d98a9a';
        g.beginPath();
        g.moveTo(hx - 7 * s, hy - 5 * s);
        g.lineTo(hx - 6.5 * s - flick * 0.6, hy - 11 * s);
        g.lineTo(hx - 3.5 * s, hy - 7.5 * s);
        g.closePath();
        g.moveTo(hx + 7 * s, hy - 5 * s);
        g.lineTo(hx + 6.5 * s, hy - 11 * s);
        g.lineTo(hx + 3.5 * s, hy - 7.5 * s);
        g.closePath();
        g.fill();
        const ex = look * 1.6 * s;
        const ey = -cat.up * 1.2 * s;
        if (cat.blink > 0) {
          g.strokeStyle = '#f5d35a';
          g.lineWidth = 1.4 * s;
          g.beginPath();
          g.moveTo(hx - 6 * s, hy);
          g.lineTo(hx - 1.5 * s, hy);
          g.moveTo(hx + 1.5 * s, hy);
          g.lineTo(hx + 6 * s, hy);
          g.stroke();
        } else {
          g.fillStyle = '#f5d35a';
          g.beginPath();
          g.ellipse(hx - 3.7 * s + ex, hy - 0.5 * s + ey, 2.5 * s, 2.7 * s, 0, 0, TAU);
          g.ellipse(hx + 3.7 * s + ex, hy - 0.5 * s + ey, 2.5 * s, 2.7 * s, 0, 0, TAU);
          g.fill();
          g.fillStyle = '#10121f';
          g.fillRect(hx - 4.2 * s + ex * 1.4, hy - 2.6 * s + ey * 1.4, 1.1 * s, 4.2 * s);
          g.fillRect(hx + 3.2 * s + ex * 1.4, hy - 2.6 * s + ey * 1.4, 1.1 * s, 4.2 * s);
        }
        g.fillStyle = '#d98a9a';
        g.beginPath();
        g.moveTo(hx - 1.4 * s + ex, hy + 3 * s);
        g.lineTo(hx + 1.4 * s + ex, hy + 3 * s);
        g.lineTo(hx + ex, hy + 4.6 * s);
        g.closePath();
        g.fill();
      }

      /** Pigeons on the cobbles: peck, walk, and fly off when a ball comes down. */
      function drawPigeons() {
        for (let i = 0; i < PIGEONS; i++) {
          const p = pigeons[i];
          if (p.st === 4) continue;
          let f = 0;
          let yy = p.y;
          if (p.st === 1) f = p.t % 0.32 < 0.16 ? 1 : 0;
          else if (p.st === 2) yy -= Math.abs(Math.sin(world * 12 + i)) * 1.5;
          else if (p.st === 3 || p.st === 5) f = Math.floor(p.flap * 14) % 2 ? 3 : 2;
          if (p.st === 0 || p.st === 1 || p.st === 2) {
            g.fillStyle = 'rgba(10, 6, 20, 0.22)';
            g.beginPath();
            g.ellipse(p.x, p.y + 1, 9, 2.4, 0, 0, TAU);
            g.fill();
          }
          setT(p.x, yy, 0, p.dir, 1);
          g.drawImage(pigeonArt[f], -15, -22, 30, 24);
        }
        worldT();
      }

      /** Weather in front of everything in the courtyard. */
      function drawWeather() {
        if (N.life === 'snow') {
          g.fillStyle = N.snow;
          for (let i = 0; i < SNOW; i++) {
            g.globalAlpha = snS[i] > 2 ? 0.95 : 0.6;
            g.fillRect(snX[i], snY[i], snS[i], snS[i]);
          }
          g.globalAlpha = 1;
        } else if (N.life === 'leaves') {
          for (let i = 0; i < LEAVES; i++) {
            setT(lfX[i], lfY[i], lfR[i], 1, Math.cos(world * 2 + lfP[i]));
            g.drawImage(leafArt[lfK[i]], -8, -5, 16, 10);
          }
          worldT();
        }
      }

      function hudPill(x, y, w, h) {
        g.fillStyle = '#1e110a';
        rr(g, x, y, w, h, h / 2);
        g.fill();
        g.strokeStyle = '#a8743a';
        g.lineWidth = 1.5;
        rr(g, x + 0.75, y + 0.75, w - 1.5, h - 1.5, (h - 1.5) / 2);
        g.stroke();
      }

      function drawFrame() {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.drawImage(postArt, 0, 0, WALL, H);
        g.drawImage(postArt, W - WALL, 0, WALL, H);
        g.drawImage(eaveArt, 0, 0, W, EAVE);
      }

      function drawHud() {
        const y = 38;
        hudPill(W / 2 - 68, 15, 136, 46);
        text(String(score), W / 2, y + 1, Math.round(30 * (1 + 0.22 * bump)), 600, '#fff3d6');
        hudPill(W / 2 - 212, 19, 124, 38);
        text(`Nivo ${level + 1}`, W / 2 - 150, y + 1, 20, 600, '#ecc98a');
        hudPill(W / 2 + 88, 19, 106, 38);
        for (let i = 0; i < LIVES; i++) {
          const x = W / 2 + 112 + i * 29;
          if (i < lives) {
            g.drawImage(ballArt, x - BS * 0.4, y - BS * 0.4, BS * 0.8, BS * 0.8);
          } else {
            g.strokeStyle = 'rgba(255, 236, 200, 0.3)';
            g.lineWidth = 1.5;
            circle(g, x, y, 6.5);
            g.stroke();
          }
        }
      }

      function playButton(id, cx, cy, r, alpha) {
        buttons.push({ id, x: cx - r * 1.3, y: cy - r * 1.3, w: r * 2.6, h: r * 2.6 });
        const down = pressed && pressed.id === id;
        const s = down ? 0.94 : 1;
        g.globalAlpha = alpha;
        g.fillStyle = '#8a4f1c';
        circle(g, cx, cy + 4 * s, r * s);
        g.fill();
        g.fillStyle = down ? '#ffcf63' : '#f2b23e';
        circle(g, cx, cy, r * s);
        g.fill();
        g.fillStyle = '#ffd77e';
        g.beginPath();
        g.arc(cx, cy, r * s * 0.86, Math.PI * 1.05, Math.PI * 1.95);
        g.arc(cx, cy - r * s * 0.2, r * s * 0.62, Math.PI * 1.9, Math.PI * 1.1, true);
        g.closePath();
        g.fill();
        g.fillStyle = '#2a1606';
        g.beginPath();
        g.moveTo(cx - r * 0.26 * s, cy - r * 0.38 * s);
        g.lineTo(cx + r * 0.42 * s, cy);
        g.lineTo(cx - r * 0.26 * s, cy + r * 0.38 * s);
        g.closePath();
        g.fill();
        g.globalAlpha = 1;
      }

      function pillButton(id, cx, cy, w, h, label, alpha) {
        buttons.push({ id, x: cx - w / 2, y: cy - h / 2, w, h });
        const down = pressed && pressed.id === id;
        const s = down ? 0.96 : 1;
        const bw = w * s;
        const bh = h * s;
        g.globalAlpha = alpha;
        g.fillStyle = '#8a4f1c';
        rr(g, cx - bw / 2, cy - bh / 2 + 4, bw, bh, bh / 2);
        g.fill();
        g.fillStyle = down ? '#ffcf63' : '#f2b23e';
        rr(g, cx - bw / 2, cy - bh / 2, bw, bh, bh / 2);
        g.fill();
        g.fillStyle = '#ffd77e';
        rr(g, cx - bw / 2 + 14, cy - bh / 2 + 6, bw - 28, 5, 2.5);
        g.fill();
        text(label, cx, cy + 1, 26, 600, '#2a1606');
        g.globalAlpha = 1;
      }

      function veil(a) {
        g.fillStyle = `rgba(10, 6, 18, ${a})`;
        g.fillRect(0, 0, W, H);
      }

      function drawStart() {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        veil(0.5);
        const cx = W / 2;
        shadowText('Mozaik', cx, H * 0.3, 64, '#fff3d6');
        text('Razbij pločice svjetlosnom lopticom', cx, H * 0.3 + 52, 24, 400, '#eadfca');
        playButton('play', cx, H * 0.3 + 150, 50, 1);
        if (best > 0) {
          g.font = `600 22px ${FONT}`;
          const bw = g.measureText(`Rekord: ${best}`).width + 40;
          hudPill(cx - bw / 2, H * 0.3 + 222, bw, 38);
          text(`Rekord: ${best}`, cx, H * 0.3 + 242, 22, 600, '#ffd36e');
        }
      }

      function drawResult(now) {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const t = now - endedAt;
        veil(0.5 * clamp(t / 300, 0, 1));
        const cx = W / 2;
        // The card drops in with a small bounce.
        const p = clamp(t / 520, 0, 1);
        const drop = p < 1 ? (1 - easeOut(p)) * -120 + Math.sin(p * Math.PI) * 10 : 0;
        const top = Math.round(H / 2 - CARD_H / 2 + 12 + drop);
        g.globalAlpha = clamp(t / 200, 0, 1);
        g.drawImage(card, cx - CARD_W / 2, top, CARD_W, CARD_H);
        const won = state === 'won';
        shadowText(won ? 'Mozaik je gotov!' : 'Kraj igre', cx, top + 72, 34, won ? '#ffd36e' : '#fff3d6');
        const sp = clamp((t - 250) / 300, 0, 1);
        const ss = sp < 1 ? 0.6 + 0.4 * easeOut(sp) + Math.sin(sp * Math.PI) * 0.15 : 1;
        if (sp > 0) shadowText(String(score), cx, top + 140, Math.round(66 * ss), '#fff3d6');
        if (newBest) text('Novi rekord!', cx, top + 196, 24, 600, '#ffd36e');
        else text(`Rekord: ${best}`, cx, top + 196, 22, 600, '#d9c4a0');
        g.globalAlpha = 1;
        const ready = t >= BUTTONS_AFTER_MS;
        const ba = clamp((t - BUTTONS_AFTER_MS * 0.6) / 300, 0, 1);
        if (ba > 0) {
          const n = buttons.length;
          pillButton('again', cx, top + CARD_H - 82, 250, 68, 'Igraj opet', ba);
          if (!ready) buttons.length = n;
        }
      }

      function draw(now, alpha) {
        buttons.length = 0;
        shX = 0;
        shY = 0;
        if (shakeT > 0) {
          const k = shakeT / 0.35;
          shX = (Math.random() * 2 - 1) * shakeMag * k;
          shY = (Math.random() * 2 - 1) * shakeMag * k;
        }
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        worldT();
        if (shX || shY) {
          g.fillStyle = N.ground;
          g.fillRect(-8, H - 8, W + 16, 16);
        }
        g.drawImage(bg, 0, 0, W, H);
        if (prevBg) {
          const f = 1 - (now - fadeAt) / FADE_MS;
          if (f <= 0) prevBg = null;
          else {
            g.globalAlpha = f;
            g.drawImage(prevBg, 0, 0, W, H);
            g.globalAlpha = 1;
          }
        }
        drawAmbient();
        drawTiles(now);
        drawEffects();
        drawPaddle();
        if (state === 'play') {
          const x = ball.px + (ball.x - ball.px) * alpha;
          const y = ball.py + (ball.y - ball.py) * alpha;
          trailX[trailHead] = x;
          trailY[trailHead] = y;
          trailHead = (trailHead + 1) % TRAIL;
          trailLen = Math.min(TRAIL, trailLen + 1);
          drawBall(x, y, true);
        } else if (state === 'serve' || state === 'start') {
          drawBall(ball.x, ball.y, false);
        }
        drawPops();
        drawConfetti();
        drawWeather();
        drawFrame();
        if (state === 'start') return drawStart();
        if (state === 'over' || state === 'won') return drawResult(now);

        drawHud();
        if (state === 'serve' && now - introAt > INTRO_MS * 0.6) {
          g.font = `600 21px ${FONT}`;
          const tw = g.measureText('Dodirni da loptica krene').width + 40;
          hudPill(W / 2 - tw / 2, padTop - 96, tw, 40);
          text('Dodirni da loptica krene', W / 2, padTop - 76, 21, 600, '#fff3d6');
        }

        if (state === 'clear') {
          const t = (now - clearAt) / CLEAR_MS;
          const a = clamp(Math.min(t * 5, (1 - t) * 4), 0, 1);
          if (a > 0) {
            const p = clamp(t * 4, 0, 1);
            const s = 0.7 + 0.3 * easeOut(p) + Math.sin(p * Math.PI) * 0.08;
            g.globalAlpha = a;
            const bw = 380 * s;
            const bh = 124 * s;
            const by = H * 0.47 + 18;
            g.fillStyle = '#120a06';
            rr(g, W / 2 - bw / 2, by - bh / 2 + 5, bw, bh, 22 * s);
            g.fill();
            g.fillStyle = '#2a1810';
            rr(g, W / 2 - bw / 2, by - bh / 2, bw, bh, 22 * s);
            g.fill();
            g.strokeStyle = '#d9a540';
            g.lineWidth = 2;
            rr(g, W / 2 - bw / 2 + 8, by - bh / 2 + 8, bw - 16, bh - 16, 16 * s);
            g.stroke();
            if (level + 1 < LEVELS.length) {
              shadowText(`Nivo ${level + 2}`, W / 2, by - 18 * s, Math.round(44 * s), '#fff3d6');
              text(LEVELS[level + 1].name, W / 2, by + 30 * s, Math.round(24 * s), 600, '#ffd36e');
            } else {
              shadowText('Sve očišćeno!', W / 2, by, Math.round(46 * s), '#ffd36e');
            }
            g.globalAlpha = 1;
          }
        }
      }

      // ---- effects

      function shake(mag, t) {
        shakeMag = Math.max(shakeMag * (shakeT / 0.35), mag);
        shakeT = Math.max(shakeT, t);
      }

      function spawnShard(x, y, vx, vy, k, shape, size, life) {
        const i = shardNext;
        shardNext = (shardNext + 1) % MAX_SHARDS;
        if (slife[i] <= 0) shardsAlive++;
        sx[i] = x;
        sy[i] = y;
        svx[i] = vx;
        svy[i] = vy;
        srot[i] = Math.random() * TAU;
        svr[i] = (Math.random() - 0.5) * 14;
        smax[i] = life;
        slife[i] = life;
        ssize[i] = size;
        skind[i] = k;
        sshape[i] = shape;
      }

      function spawnShards(cx, cy, k) {
        // Four big pieces of glaze, a few chips of the motif.
        for (let j = 0; j < 4; j++) {
          const ox = (j % 2 ? 1 : -1) * tileSize * 0.22;
          const oy = (j < 2 ? -1 : 1) * tileSize * 0.22;
          spawnShard(cx + ox, cy + oy, ox * 7 + (Math.random() - 0.5) * 90 + ball.vx * 0.12, oy * 5 - 70 - Math.random() * 130 + ball.vy * 0.08, k, 0, tileSize * (0.2 + Math.random() * 0.1), 0.8 + Math.random() * 0.4);
        }
        for (let j = 0; j < 3; j++) {
          spawnShard(cx, cy, (Math.random() - 0.5) * 260, -120 - Math.random() * 160, INK + k, 1, 3 + Math.random() * 2.5, 0.6 + Math.random() * 0.3);
        }
      }

      function spawnFlash(cx, cy, k) {
        const i = flashNext;
        flashNext = (flashNext + 1) % MAX_FLASHES;
        if (flife[i] <= 0) flashesAlive++;
        fx[i] = cx;
        fy[i] = cy;
        flife[i] = FLASH_T;
        fkind[i] = k;
      }

      function spawnPop(x, y, points) {
        const i = popNext;
        popNext = (popNext + 1) % MAX_POPS;
        if (plife[i] <= 0) popsAlive++;
        px[i] = x;
        py[i] = y;
        plife[i] = POP_T;
        pval[i] = clamp(Math.round(points / 10), 1, 8);
      }

      function celebrate() {
        for (let i = 0; i < MAX_CONF; i++) {
          if (cflife[i] <= 0) confAlive++;
          cfx[i] = WALL + Math.random() * (W - WALL * 2);
          cfy[i] = EAVE - 10 - Math.random() * 160;
          cfvx[i] = (Math.random() - 0.5) * 60;
          cfvy[i] = 70 + Math.random() * 90;
          cfr[i] = Math.random() * TAU;
          cfvr[i] = (Math.random() - 0.5) * 6;
          cflife[i] = 2.6 + Math.random() * 1.2;
          cfcol[i] = i % 7 === 6 ? CREAM : 1 + (i % 6);
          cfph[i] = Math.random() * TAU;
        }
      }

      function updateEffects(dt) {
        if (padSq > 0) padSq = Math.max(0, padSq - dt * 6);
        if (squash > 0) squash = Math.max(0, squash - dt * 8);
        if (shakeT > 0) shakeT = Math.max(0, shakeT - dt);
        if (bump > 0) bump = Math.max(0, bump - dt * 5);
        if (flashesAlive) {
          for (let i = 0; i < MAX_FLASHES; i++) {
            if (flife[i] <= 0) continue;
            flife[i] -= dt;
            if (flife[i] <= 0) flashesAlive--;
          }
        }
        if (popsAlive) {
          for (let i = 0; i < MAX_POPS; i++) {
            if (plife[i] <= 0) continue;
            plife[i] -= dt;
            if (plife[i] <= 0) popsAlive--;
          }
        }
        if (confAlive) {
          for (let i = 0; i < MAX_CONF; i++) {
            if (cflife[i] <= 0) continue;
            cflife[i] -= dt;
            if (cflife[i] <= 0 || cfy[i] > H + 20) {
              cflife[i] = 0;
              confAlive--;
              continue;
            }
            cfx[i] += (cfvx[i] + Math.sin(world * 3 + cfph[i]) * 40) * dt;
            cfy[i] += cfvy[i] * dt;
            cfr[i] += cfvr[i] * dt;
          }
        }
        if (!shardsAlive) return;
        const grav = 1100 * dt;
        for (let i = 0; i < MAX_SHARDS; i++) {
          if (slife[i] <= 0) continue;
          slife[i] -= dt;
          if (slife[i] <= 0 || sy[i] > H + 20) {
            slife[i] = 0;
            shardsAlive--;
            continue;
          }
          svy[i] += sshape[i] === 2 ? grav * 0.3 : grav;
          sx[i] += svx[i] * dt;
          sy[i] += svy[i] * dt;
          srot[i] += svr[i] * dt;
        }
      }

      function scarePigeons() {
        if (N.critters !== 'pigeons') return;
        for (let i = 0; i < PIGEONS; i++) {
          const p = pigeons[i];
          if (p.st > 2) continue;
          p.st = 3;
          p.dir = p.x < W / 2 ? -1 : 1;
          p.vx = p.dir * (160 + Math.random() * 80);
          p.vy = -(150 + Math.random() * 90);
          p.t = 0;
          p.flap = Math.random();
        }
      }

      function updateAmbient(dt) {
        world += dt;
        const life = N.life;
        if (life === 'snow') {
          for (let i = 0; i < SNOW; i++) {
            snY[i] += snV[i] * dt;
            snX[i] += Math.sin(world * 0.8 + snP[i]) * 12 * dt;
            if (snY[i] > H) {
              snY[i] = EAVE - 4;
              snX[i] = Math.random() * W;
            }
          }
        } else if (life === 'leaves') {
          for (let i = 0; i < LEAVES; i++) {
            lfY[i] += lfV[i] * dt;
            lfX[i] += (Math.sin(world * 1.1 + lfP[i]) * 30 + 14) * dt;
            lfR[i] += Math.sin(world * 1.7 + lfP[i]) * 2.4 * dt;
            if (lfY[i] > H + 10 || lfX[i] > W + 20) {
              // From the big red tree, drifting right across the courtyard.
              lfY[i] = H * (0.5 + Math.random() * 0.15);
              lfX[i] = W * (0.02 + Math.random() * 0.2);
            }
          }
        } else if (life === 'swallows' || life === 'dawn') {
          if (!flock.on) {
            flock.next -= dt;
            if (flock.next <= 0) {
              flock.on = true;
              flock.t = 0;
              flock.y = H * (0.66 + Math.random() * 0.06);
              flock.dir = Math.random() < 0.5 ? 1 : -1;
            }
          } else {
            flock.t += dt;
            if (flock.t > 9) {
              flock.on = false;
              flock.next = 5 + Math.random() * 6;
            }
          }
        }
        if (N.smoke) for (let i = 0; i < SMOKE * 2; i++) smT[i] = (smT[i] + dt * 0.25) % 1;
        if (N.night) {
          if (!shoot.on) {
            shoot.next -= dt;
            if (shoot.next <= 0) {
              shoot.on = true;
              shoot.t = 0;
              shoot.x = W * (0.3 + Math.random() * 0.6);
              shoot.y = EAVE + 20 + Math.random() * 120;
            }
          } else {
            shoot.t += dt;
            if (shoot.t > 0.7) {
              shoot.on = false;
              shoot.next = 9 + Math.random() * 12;
            }
          }
        }
        const wins = meta.windows;
        for (let i = 0; i < wins.length; i++) {
          const wdw = wins[i];
          wdw.t -= dt;
          if (wdw.t <= 0) {
            wdw.on = !wdw.on;
            wdw.t = wdw.on === wdw.base ? 6 + Math.random() * 14 : 2 + Math.random() * 6;
          }
        }
        if (N.critters === 'cat') {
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
          // Eyes on the ball; when it waits on the tray, on the tray.
          const tx = clamp((ball.x - meta.cat.x) / 320, -1, 1);
          const ty = clamp((meta.cat.y - ball.y) / 300, -1, 1);
          cat.look += (tx - cat.look) * Math.min(1, dt * 6);
          cat.up += (ty - cat.up) * Math.min(1, dt * 6);
        } else {
          updatePigeons(dt);
        }
      }

      function updatePigeons(dt) {
        const gy0 = meta.groundY + 16;
        for (let i = 0; i < PIGEONS; i++) {
          const p = pigeons[i];
          p.t -= dt;
          if (p.st === 0) {
            if (p.t <= 0) {
              const r = Math.random();
              if (r < 0.45) {
                p.st = 1;
                p.t = 0.32 * (1 + Math.floor(Math.random() * 3));
              } else if (r < 0.8) {
                p.st = 2;
                p.t = 0.6 + Math.random() * 0.8;
              } else {
                p.dir = -p.dir;
                p.t = 0.6 + Math.random() * 1.5;
              }
            }
          } else if (p.st === 1) {
            if (p.t <= 0) {
              p.st = 0;
              p.t = 0.5 + Math.random() * 2;
            }
          } else if (p.st === 2) {
            p.x += p.dir * 18 * dt;
            if (p.x < WALL + 30 || p.x > W - WALL - 30) p.dir = -p.dir;
            if (p.t <= 0) {
              p.st = 0;
              p.t = 0.4 + Math.random() * 1.6;
            }
          } else if (p.st === 3) {
            // Flying away, up and out.
            p.flap += dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy -= 60 * dt;
            if (p.y < EAVE - 20 || p.x < -30 || p.x > W + 30) {
              p.st = 4;
              p.t = 4 + Math.random() * 4;
            }
          } else if (p.st === 4) {
            if (p.t <= 0) {
              // Back in, to a new spot on the cobbles.
              p.st = 5;
              p.hx = W * (0.12 + Math.random() * 0.76);
              p.hy = gy0 + Math.random() * (H - gy0 - 10);
              p.dir = Math.random() < 0.5 ? -1 : 1;
              p.x = p.hx - p.dir * 260;
              p.y = EAVE - 10;
              p.flap = 0;
            }
          } else if (p.st === 5) {
            p.flap += dt;
            const dx = p.hx - p.x;
            const dy = p.hy - p.y;
            const d = Math.hypot(dx, dy);
            const v = 190 * dt;
            if (d <= v) {
              p.x = p.hx;
              p.y = p.hy;
              p.st = 0;
              p.t = 0.4 + Math.random();
            } else {
              p.x += (dx / d) * v;
              p.y += (dy / d) * v;
            }
          }
        }
      }

      // ---- sounds

      const panAt = (x) => clamp((x / W - 0.5) * 0.9, -0.9, 0.9);
      const tileNote = (x) =>
        sound.chime(sound.penta(Math.min(combo - 1, 12), 62), { vol: 0.15, dur: 0.75, pan: panAt(x) });
      const paddleSound = (x) => {
        sound.tone({ freq: sound.midi(55), type: 'triangle', dur: 0.14, vol: 0.13, echo: 0.08, pan: panAt(x) });
        sound.tone({ freq: sound.midi(67), type: 'sine', dur: 0.09, vol: 0.05, echo: 0, pan: panAt(x) });
      };
      const wallSound = (x) => sound.tone({ freq: sound.midi(81), dur: 0.05, vol: 0.03, echo: 0, pan: panAt(x) });

      // ---- physics

      function restBall() {
        ball.x = padX;
        ball.y = padTop - R - 0.5;
        ball.px = ball.x;
        ball.py = ball.y;
        trailLen = 0;
      }

      /** Same speed always, and never too flat. */
      function steady() {
        const minVy = speed * 0.3;
        let vx = ball.vx;
        let vy = ball.vy;
        if (Math.abs(vy) < minVy) {
          vy = (vy < 0 ? -1 : 1) * minVy;
          vx = (vx < 0 ? -1 : 1) * Math.sqrt(speed * speed - minVy * minVy);
        }
        const s = Math.hypot(vx, vy) || 1;
        ball.vx = (vx * speed) / s;
        ball.vy = (vy * speed) / s;
      }

      function hit(ang) {
        squash = 1;
        squashAng = ang;
      }

      function breakTile(r, c, k) {
        tiles[r * COLS + c] = 0;
        remaining--;
        tilesDirty = true;
        combo++;
        const points = 10 * Math.min(combo, 8);
        score += points;
        const cx = gx + c * pitch + pitch / 2;
        const cy = gy + r * pitch + pitch / 2;
        spawnShards(cx, cy, k);
        spawnFlash(cx, cy, k);
        spawnPop(cx, cy - 6, points);
        bump = 1;
        if (combo >= 5 && combo % 5 === 0) shake(3, 0.2);
        tileNote(cx);
      }

      /** Circle against the tiles near it; every tile touched breaks. */
      function hitTiles(ox, oy) {
        const c0 = Math.max(0, Math.floor((ball.x - R - gx) / pitch));
        const c1 = Math.min(COLS - 1, Math.floor((ball.x + R - gx) / pitch));
        const r0 = Math.max(0, Math.floor((ball.y - R - gy) / pitch));
        const r1 = Math.min(ROWS - 1, Math.floor((ball.y + R - gy) / pitch));
        if (c0 > c1 || r0 > r1) return false;
        let nx = 0;
        let ny = 0;
        let hits = 0;
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const k = tiles[r * COLS + c];
            if (!k) continue;
            const tx = gx + c * pitch;
            const ty = gy + r * pitch;
            const qx = clamp(ball.x, tx, tx + pitch);
            const qy = clamp(ball.y, ty, ty + pitch);
            let dx = ball.x - qx;
            let dy = ball.y - qy;
            const d2 = dx * dx + dy * dy;
            if (d2 >= R * R) continue;
            if (d2 > 1e-9) {
              const d = Math.sqrt(d2);
              dx /= d;
              dy /= d;
            } else {
              // Centre inside the tile: push back the way it came.
              const ex = ox - (tx + pitch / 2);
              const ey = oy - (ty + pitch / 2);
              if (Math.abs(ex) > Math.abs(ey)) {
                dx = ex < 0 ? -1 : 1;
                dy = 0;
              } else {
                dx = 0;
                dy = ey < 0 ? -1 : 1;
              }
            }
            nx += dx;
            ny += dy;
            hits++;
            breakTile(r, c, k);
          }
        }
        if (!hits) return false;
        const len = Math.hypot(nx, ny);
        if (len < 1e-6) {
          ball.vy = -ball.vy;
          hit(Math.PI / 2);
        } else {
          nx /= len;
          ny /= len;
          const dot = ball.vx * nx + ball.vy * ny;
          if (dot < 0) {
            ball.vx -= 2 * dot * nx;
            ball.vy -= 2 * dot * ny;
          }
          hit(Math.atan2(ny, nx));
        }
        ball.x = ox;
        ball.y = oy;
        steady();
        if (remaining <= 0) {
          levelCleared();
          return true;
        }
        return false;
      }

      function bounceOffPaddle() {
        const reach = padW / 2 + R * 0.7;
        const off = clamp((ball.x - padX) / reach, -1, 1);
        let a = off * MAX_ANGLE;
        if (Math.abs(a) < 0.06) a = a < 0 ? -0.06 : 0.06;
        ball.vx = speed * Math.sin(a);
        ball.vy = -speed * Math.cos(a);
        ball.y = padTop - R;
        combo = 0;
        padSq = 1;
        hit(Math.PI / 2);
        // Two flat sparks off the copper.
        for (let j = 0; j < 2; j++) spawnShard(ball.x, padTop - 2, (j ? 1 : -1) * (60 + Math.random() * 80), -160 - Math.random() * 80, GOLDC, 2, 5, 0.45);
        paddleSound(ball.x);
      }

      function step(dt) {
        ball.px = ball.x;
        ball.py = ball.y;
        const n = Math.max(1, Math.ceil((speed * dt) / (R * 0.45)));
        const h = dt / n;
        for (let i = 0; i < n; i++) {
          const ox = ball.x;
          const oy = ball.y;
          ball.x += ball.vx * h;
          ball.y += ball.vy * h;
          if (ball.x < WALL + R) {
            ball.x = WALL + R;
            if (ball.vx < 0) {
              ball.vx = -ball.vx;
              hit(0);
              wallSound(0);
            }
          } else if (ball.x > W - WALL - R) {
            ball.x = W - WALL - R;
            if (ball.vx > 0) {
              ball.vx = -ball.vx;
              hit(0);
              wallSound(W);
            }
          }
          if (ball.y < ceilY + R) {
            ball.y = ceilY + R;
            if (ball.vy < 0) {
              ball.vy = -ball.vy;
              hit(Math.PI / 2);
              wallSound(ball.x);
            }
          }
          if (hitTiles(ox, oy)) return;
          if (
            ball.vy > 0 &&
            ball.y + R >= padTop &&
            ball.y <= padTop + padH &&
            Math.abs(ball.x - padX) <= padW / 2 + R * 0.7
          ) {
            bounceOffPaddle();
          }
          if (ball.y - R > H) {
            loseBall();
            return;
          }
        }
      }

      // ---- flow

      function loadLevel(i) {
        level = i;
        speed = SPEEDS[Math.min(i, SPEEDS.length - 1)];
        remaining = 0;
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const k = LEVELS[i].tile(c, r) | 0;
            tiles[r * COLS + c] = k;
            if (k) remaining++;
          }
        }
        tilesDirty = true;
        introAt = performance.now();
        combo = 0;
        restBall();
      }

      function startGame() {
        // Each new round starts the courtyard at the next hour of the day.
        if (played) {
          sceneBase = mod(sceneBase + 1, SCENES.length);
          store.set('scene', sceneBase);
        }
        played = true;
        score = 0;
        lives = LIVES;
        newBest = false;
        loadLevel(0);
        setScene(sceneBase, true);
        state = 'serve';
        ctx.setBusy(true);
        sound.arp([0, 2, 4], { root: 67, gap: 0.07, vol: 0.12, dur: 0.6 });
        request();
      }

      function launch() {
        if (state !== 'serve') return;
        state = 'play';
        combo = 0;
        const a = (Math.random() < 0.5 ? -1 : 1) * (0.15 + Math.random() * 0.3);
        ball.vx = speed * Math.sin(a);
        ball.vy = -speed * Math.cos(a);
        ball.px = ball.x;
        ball.py = ball.y;
        trailLen = 0;
        acc = 0;
        padSq = 0.6;
        sound.tone({ freq: sound.penta(0, 67), glide: sound.penta(4, 67), dur: 0.18, vol: 0.09, echo: 0.2 });
        request();
      }

      function loseBall() {
        lives--;
        combo = 0;
        spawnFlash(clamp(ball.x, WALL + 20, W - WALL - 20), H - 12, 0);
        shake(6, 0.35);
        scarePigeons();
        if (lives <= 0) {
          finish(false);
          return;
        }
        state = 'serve';
        restBall();
        sound.ui.lose();
      }

      function levelCleared() {
        state = 'clear';
        clearAt = performance.now();
        celebrate();
        shake(4, 0.3);
        sound.ui.win();
      }

      function finish(won) {
        state = won ? 'won' : 'over';
        endedAt = performance.now();
        ctx.setBusy(false);
        newBest = score > best;
        if (newBest) {
          best = score;
          store.set('best', best);
        }
        if (won || newBest) celebrate();
        if (won || newBest) sound.ui.win();
        else sound.arp([4, 2, 0], { root: 60, gap: 0.16, vol: 0.13, dur: 0.9 });
        request();
      }

      function act(id) {
        if (id === 'play' || id === 'again') {
          sound.ui.tap();
          startGame();
        }
      }

      // ---- loop

      function request() {
        if (!raf && !disposed && !document.hidden && W) {
          last = 0;
          raf = requestAnimationFrame(frame);
        }
      }

      function frame(now) {
        raf = 0;
        if (disposed || document.hidden) return;
        raf = requestAnimationFrame(frame);
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        last = now;
        if (state === 'play') {
          acc += dt;
          while (acc >= STEP) {
            step(STEP);
            acc -= STEP;
            if (state !== 'play') {
              acc = 0;
              break;
            }
          }
        }
        if (state === 'clear' && now - clearAt >= CLEAR_MS) {
          if (level + 1 < LEVELS.length) {
            loadLevel(level + 1);
            setScene(sceneBase + level, true);
            state = 'serve';
          } else {
            finish(true);
          }
        }
        updateEffects(dt);
        updateAmbient(dt);
        // Full speed while anything moves; the calm screens at half.
        const busy =
          state === 'play' ||
          state === 'serve' ||
          state === 'clear' ||
          shardsAlive > 0 ||
          flashesAlive > 0 ||
          popsAlive > 0 ||
          confAlive > 0 ||
          prevBg !== null ||
          pressed !== null ||
          now - introAt < INTRO_MS + 50 ||
          ((state === 'over' || state === 'won') && now - endedAt < BUTTONS_AFTER_MS + 600);
        if (!busy && now - lastDraw < 25) return;
        lastDraw = now;
        draw(now, state === 'play' ? acc / STEP : 1);
      }

      // ---- touch

      const pos = (e) => {
        const r = canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };

      function hitButton(x, y) {
        for (const b of buttons) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
        return null;
      }

      function movePaddle(x) {
        padX = clamp(x, WALL + padW / 2, W - WALL - padW / 2);
        if (state === 'serve') {
          ball.x = padX;
          ball.px = padX;
        }
        request();
      }

      const playing = () => state === 'serve' || state === 'play' || state === 'clear';

      function onDown(e) {
        const [x, y] = pos(e);
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* still works */
        }
        if (!playing()) {
          if (pressed) return;
          const b = hitButton(x, y);
          if (b) {
            pressed = { id: b, pointer: e.pointerId };
            request();
          }
          return;
        }
        touching.push(e.pointerId);
        tap = { id: e.pointerId, x, y, t: e.timeStamp };
        movePaddle(x);
      }

      function onMove(e) {
        if (!playing() || touching[touching.length - 1] !== e.pointerId) return;
        const [x, y] = pos(e);
        movePaddle(x);
        if (tap && tap.id === e.pointerId && Math.hypot(x - tap.x, y - tap.y) > 24) tap = null;
      }

      function release(e) {
        const i = touching.indexOf(e.pointerId);
        if (i >= 0) touching.splice(i, 1);
      }

      function onUp(e) {
        const [x, y] = pos(e);
        if (pressed && pressed.pointer === e.pointerId) {
          const id = pressed.id;
          pressed = null;
          request();
          if (hitButton(x, y) === id) act(id);
          return;
        }
        release(e);
        if (tap && tap.id === e.pointerId) {
          const quick = e.timeStamp - tap.t < 600 && Math.hypot(x - tap.x, y - tap.y) <= 24;
          tap = null;
          if (quick && state === 'serve') launch();
        }
      }

      function onCancel(e) {
        release(e);
        if (tap && tap.id === e.pointerId) tap = null;
        if (pressed && pressed.pointer === e.pointerId) {
          pressed = null;
          request();
        }
      }

      const onMenu = (e) => e.preventDefault();
      const onVisible = () => {
        if (document.hidden) {
          cancelAnimationFrame(raf);
          raf = 0;
          last = 0;
        } else {
          request();
        }
      };

      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('contextmenu', onMenu);
      document.addEventListener('visibilitychange', onVisible);
      loadLevel(0);
      introAt = -1e9;
      ctx.setBusy(false);

      return () => {
        disposed = true;
        cancelAnimationFrame(raf);
        raf = 0;
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('contextmenu', onMenu);
        document.removeEventListener('visibilitychange', onVisible);
        fit.dispose();
        bg = null;
        prevBg = null;
        ctx.setBusy(false);
      };
    },
  });
})();

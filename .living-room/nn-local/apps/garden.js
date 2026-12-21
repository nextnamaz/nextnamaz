/*
 * Garden (bašta): a small Bosnian family garden that lives on real time. A
 * house corner with red roof tiles, a wooden fence (taraba), a plum tree
 * (šljiva), a stone česma that never stops running, a long raised bed with six
 * places, and a small plastenik (polytunnel) in the front corner.
 *
 * Pick a seed packet (or drag it) and tap a place to sow. Hold the watering
 * can: when your finger rests it tips and the water really falls, darkening
 * the soil where it lands. It refills under the česma (inside: the barrel).
 *
 * Everything follows the clock and is worked out from timestamps when the
 * scene opens, so the garden grew while nobody looked: radishes in two or
 * three days, lettuce in four, onions in a week, tomatoes in ten. Plants grow
 * only while their soil is wet; soil dries by the hour, plants droop when dry
 * and pick up again when watered, and only after about three dry days do they
 * wither. Weeds come up every day or two and snails visit now and then; both
 * are taken away with a tap. The bird feeder empties over a day.
 *
 * The real month sets the season outside: lush summer, autumn leaves, snow in
 * winter, when the outdoor beds rest under the snow and the plastenik is
 * where things grow (radish, lettuce, spinach, onions, garlic, parsley). A
 * wooden sign shows today's date in Bosnian and what the garden needs; a note
 * says what happened while you were away. The basket keeps the count, a
 * harvest diary and how many days in a row the family has cared for it.
 *
 * Light work per frame: the sky, the land, the tree, the plastenik, each plant
 * and the tray are painted once into their own canvases and repainted only
 * when they change. Each frame blits those and draws a few small moving
 * things. Night is baked into those canvases as a flat tint, never a glow.
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180;
  const MIN = 60e3;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  const LAT = 59.33; // the family's sky: Stockholm
  const LON = 18.07;
  const FRAME_MS = 1000 / 30 - 3; // never more than 30 fps
  const CALM_MS = 1000 / 20 - 3; // 20 fps when nobody touches and little moves
  const BW = 1024;
  const BH = 600;

  // the bed
  const BED_X0 = 190;
  const BED_X1 = 870;
  const SPOT_W = (BED_X1 - BED_X0) / 6;
  const SOIL_Y = 458;
  const spotX = (i) => BED_X0 + SPOT_W * (i + 0.5);
  // the tree, the česma, the can, the tray and the basket
  const TREE_X = 790;
  const TREE_Y = 436;
  const PIPE_X = 912;
  const PIPE_Y = 360;
  const TROUGH_Y = 448;
  const CAN_HOME_X = PIPE_X - 14;
  const CAN_HOME_Y = TROUGH_Y - 63;
  const TRAY_X = 18;
  const TRAY_Y = 520;
  const PACKET_W = 52;
  const PACKET_GAP = 60;
  const BASKET_X = 476;
  const BASKET_Y = 560;

  const MAX_DROPS = 220;
  const MAX_SPLASH = 60;
  const MAX_RAIN = 170;
  const MAX_SNOW = 120;
  const MAX_LEAVES = 26;
  const MAX_FLY = 10;
  const MAX_PUFF = 10;

  // hours to ripen with wet soil in good weather; what a full plant says
  const KINDS = {
    tomato: { name: 'Paradajz', hours: 216, many: true, paper: '#f5dccb', grew: 'Paradajz je porastao.', ready: 'Paradajz je zreo!' },
    pepper: { name: 'Paprika', hours: 240, many: true, paper: '#f3dcc0', grew: 'Paprika je porasla.', ready: 'Paprike su zrele!' },
    cucumber: { name: 'Krastavac', hours: 168, many: true, paper: '#dcebc8', grew: 'Krastavac je porastao.', ready: 'Krastavci su zreli!' },
    sunflower: { name: 'Suncokret', hours: 200, many: false, paper: '#f5e8b4', grew: 'Suncokret je porastao.', ready: 'Suncokret je pun sjemenki!' },
    strawberry: { name: 'Jagoda', hours: 144, many: true, paper: '#f5d4d2', grew: 'Jagode su porasle.', ready: 'Jagode su zrele!' },
    onion: { name: 'Luk', hours: 168, many: false, paper: '#e9d8e6', grew: 'Luk je porastao.', ready: 'Luk je spreman!' },
    garlic: { name: 'Bijeli luk', hours: 216, many: false, paper: '#efeadf', grew: 'Bijeli luk je porastao.', ready: 'Bijeli luk je spreman!' },
    lettuce: { name: 'Salata', hours: 96, many: false, paper: '#e2efc9', grew: 'Salata je porasla.', ready: 'Salata je spremna!' },
    spinach: { name: 'Špinat', hours: 120, many: false, regrow: 0.62, give: 2, paper: '#d3e6c6', grew: 'Špinat je porastao.', ready: 'Špinat je spreman!' },
    radish: { name: 'Rotkvica', hours: 60, many: false, give: 3, paper: '#f6d6dc', grew: 'Rotkvice rastu.', ready: 'Rotkvice su izrasle!' },
    parsley: { name: 'Peršun', hours: 144, many: false, regrow: 0.58, paper: '#d8ecd0', grew: 'Peršun je porastao.', ready: 'Peršun je spreman!' },
  };
  // the garden's packets, and the plastenik's (it grows all year)
  const ORDER = ['tomato', 'pepper', 'cucumber', 'sunflower', 'strawberry', 'onion'];
  const INSIDE = ['radish', 'lettuce', 'spinach', 'onion', 'garlic', 'parsley'];
  const HARVEST_ORDER = [...ORDER, 'garlic', 'lettuce', 'spinach', 'radish', 'parsley', 'plum'];
  const HARVEST_NAME = { ...Object.fromEntries(Object.keys(KINDS).map((k) => [k, KINDS[k].name])), plum: 'Šljiva' };
  // where the fruit hang on a grown plant, from its base; peppers and
  // cucumbers hang down from these points
  const FRUIT_AT = {
    tomato: [[-19, -62], [17, -84], [-15, -106], [16, -126], [-3, -146]],
    pepper: [[-24, -48], [22, -60], [-9, -78], [10, -38]],
    cucumber: [[-22, -46], [21, -72], [-8, -100]],
    strawberry: [[-34, -1], [-18, 3], [33, 0], [17, 4], [1, 2]],
  };
  // outside: growth by month (0 = none), drying per hour in the sun, rain chance
  const GROW = [0, 0, 0.3, 0.7, 1, 1, 1, 1, 0.75, 0.35, 0, 0];
  const DRY = [0, 0, 0.025, 0.035, 0.05, 0.06, 0.065, 0.06, 0.045, 0.03, 0.02, 0];
  const RAIN_P = [0.34, 0.3, 0.28, 0.28, 0.3, 0.26, 0.22, 0.2, 0.24, 0.3, 0.34, 0.36];
  // months whose nights are too cold for anything outside to grow
  const COLD_NIGHT = [1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1];
  // the plastenik: drying per hour by day, and at night; never too cold inside
  const TDRY = [0.02, 0.021, 0.024, 0.027, 0.031, 0.036, 0.038, 0.036, 0.031, 0.026, 0.021, 0.02];
  const TDRY_NIGHT = 0.014;
  const T_OUT = [-3, -2, 2, 7, 12, 16, 19, 18, 13, 8, 3, -1];
  // the plastenik as the garden sees it, in the front corner
  const TUN_X0 = 560;
  const TUN_TOP = 496;
  // weeds come up at these places beside a plant (one bit each)
  const WEED_AT = [[46, 1], [-14, 8], [24, 9]];
  const weedCount = (w) => (w & 1) + ((w >> 1) & 1) + ((w >> 2) & 1);
  const DAYS = ['nedjelja', 'ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak', 'subota'];
  const MONTHS = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];
  const MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const dateText = (d) => `${DAYS[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`;
  /** Bosnian counts: 1 dan, 2 dana, 5 dana, 21 dan. */
  const danWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'dan' : 'dana');
  const dayKey = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  };

  // ----------------------------------------------------------- helpers --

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
  function hash01(n, k) {
    let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35);
    h ^= h >>> 16;
    h = Math.imul(h, 0x7feb352d);
    h ^= h >>> 15;
    h = Math.imul(h, 0x846ca68b);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  function rgbOf(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mix(a, b, t) {
    const A = rgbOf(a);
    const B = rgbOf(b);
    const k = clamp(t, 0, 1);
    let out = '#';
    for (let i = 0; i < 3; i++) out += Math.round(lerp(A[i], B[i], k)).toString(16).padStart(2, '0');
    return out;
  }
  const mix3 = (a, b, c, t) => (t < 0.5 ? mix(a, b, t * 2) : mix(b, c, t * 2 - 1));
  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  const num = (v, fb, lo, hi) => (Number.isFinite(v) ? clamp(v, lo, hi) : fb);

  /** The time the scene lives in: the real clock, unless a test moves it. */
  function nowMs() {
    const T = window.__nnCalmTest;
    if (T && T.now != null) {
      const v = typeof T.now === 'function' ? T.now() : T.now;
      const n = v instanceof Date ? v.getTime() : Number(v);
      if (Number.isFinite(n)) return n;
    }
    return Date.now();
  }

  // ------------------------------------------------------- sun and moon --

  function horizontal(ra, dec, d) {
    const gmst = (280.46061837 + 360.98564736629 * d) * RAD;
    const ha = gmst + LON * RAD - ra;
    const la = LAT * RAD;
    const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
    const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(la) - Math.tan(dec) * Math.cos(la)) + Math.PI;
    return { alt: alt / RAD, az: az / RAD };
  }
  function sunAt(ms) {
    const d = ms / DAY - 10957.5;
    const g = (357.529 + 0.98560028 * d) * RAD;
    const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
    const e = (23.439 - 0.00000036 * d) * RAD;
    const p = horizontal(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), Math.asin(Math.sin(e) * Math.sin(L)), d);
    p.lon = L;
    return p;
  }
  function moonAt(ms) {
    const d = ms / DAY - 10957.5;
    const L = (218.316 + 13.176396 * d) * RAD;
    const M = (134.963 + 13.064993 * d) * RAD;
    const F = (93.272 + 13.22935 * d) * RAD;
    const lon = L + 6.289 * RAD * Math.sin(M);
    const lat = 5.128 * RAD * Math.sin(F);
    const e = 23.4397 * RAD;
    const ra = Math.atan2(Math.sin(lon) * Math.cos(e) - Math.tan(lat) * Math.sin(e), Math.cos(lon));
    const dec = Math.asin(Math.sin(lat) * Math.cos(e) + Math.cos(lat) * Math.sin(e) * Math.sin(lon));
    const p = horizontal(ra, dec, d);
    const elong = (((lon - sunAt(ms).lon) % TAU) + TAU) % TAU;
    p.lit = (1 - Math.cos(elong)) / 2;
    p.waxing = elong < Math.PI;
    return p;
  }

  // ----------------------------------------------------------- weather --

  const BLOCK = 3 * HOUR;
  /** 0 when dry, else how hard it rains (or snows): the same for everyone. */
  function weatherAt(ms) {
    const T = window.__nnCalmTest;
    if (T && typeof T.weather === 'number') return clamp(T.weather, 0, 1);
    const b = Math.floor(ms / BLOCK);
    const month = new Date(ms).getMonth();
    if (hash01(b, 1) >= RAIN_P[month]) return 0;
    const start = b * BLOCK + hash01(b, 2) * 1.6 * HOUR;
    const dur = 25 * MIN + hash01(b, 3) * 75 * MIN;
    if (ms < start || ms >= start + dur) return 0;
    const edge = Math.min(ms - start, start + dur - ms) / (5 * MIN);
    return (0.35 + 0.65 * hash01(b, 4)) * Math.min(1, edge);
  }
  const isWinter = (m) => m === 11 || m <= 1;
  function seasonOf(m) {
    if (isWinter(m)) return 'winter';
    if (m <= 4) return 'spring';
    if (m <= 7) return 'summer';
    return 'autumn';
  }
  function treeVariant(d) {
    const m = d.getMonth();
    if (isWinter(m)) return 'snow';
    if (m === 2) return 'bare';
    if (m === 3) return d.getDate() < 8 ? 'bare' : 'blossom';
    if (m === 9) return 'autumn';
    if (m === 10) return 'late';
    if (m === 8 && d.getDate() > 15) return 'turning';
    return 'green';
  }
  const feederSeason = (m) => m >= 10 || m <= 2;
  /** The plums of this summer: how big, how purple, and ripe yet? */
  function plumState(d) {
    const y = d.getFullYear();
    const doy = (d - new Date(y, 0, 1)) / DAY;
    if (doy < 158 || doy > 273) return null;
    return { size: clamp((doy - 158) / 56, 0.35, 1), colour: clamp((doy - 208) / 24, 0, 1), ripe: doy >= 228 };
  }

  // ------------------------------------------------------------- state --

  function freshSpot() {
    return { kind: null, g: 0, water: 0.35, dry: 0, picked: 0, crop: 0, frost: false, dead: false, weeds: 0, snail: 0, plan: null };
  }
  function readSpots(arr) {
    const out = [];
    for (let i = 0; i < 6; i++) {
      const r = Array.isArray(arr) ? arr[i] : null;
      const p = freshSpot();
      if (r && typeof r === 'object') {
        if (KINDS[r.kind]) p.kind = r.kind;
        if (KINDS[r.plan]) p.plan = r.plan;
        p.g = num(r.g, 0, 0, 1);
        p.water = num(r.water, 0.35, 0, 1);
        p.dry = num(r.dry, 0, 0, 1e5);
        p.picked = num(r.picked, 0, 0, 255) | 0;
        p.crop = num(r.crop, 0, 0, 999) | 0;
        p.frost = !!r.frost;
        p.dead = !!r.dead;
        p.weeds = num(r.weeds, 0, 0, 7) | 0;
        p.snail = num(r.snail, 0, 0, 1e15);
      }
      out.push(p);
    }
    return out;
  }
  /** What was saved, checked field by field; older saves simply lack the new parts. */
  function loadState(store, now) {
    const raw = store.get('state', null);
    const ok = raw && typeof raw === 'object';
    const next = ok && raw.next && typeof raw.next === 'object' ? raw.next : {};
    const care = ok && raw.care && typeof raw.care === 'object' ? raw.care : {};
    const S = {
      v: 2,
      last: ok && Number.isFinite(raw.last) ? raw.last : now,
      spots: readSpots(ok ? raw.spots : null),
      tunnel: readSpots(ok ? raw.tunnel : null),
      view: ok && raw.view === 'in' ? 'in' : 'out',
      harvest: {},
      diary: [],
      care: { day: typeof care.day === 'string' ? care.day : '', streak: num(care.streak, 0, 0, 1e5) | 0, total: num(care.total, 0, 0, 1e6) | 0 },
      next: { weed: num(next.weed, now + 10 * HOUR, 0, 1e15), snail: num(next.snail, now + 30 * HOUR, 0, 1e15) },
      lastRain: ok ? num(raw.lastRain, 0, 0, 1e15) : 0,
      birds: ok ? num(raw.birds, 0, 0, 1e7) : 0,
      feeder: ok ? num(raw.feeder, 0, 0, 1) : 0,
      plums: { year: 0, picked: [] },
      can: ok ? num(raw.can, 1, 0, 1) : 1,
      pile: [],
      hints: ok ? num(raw.hints, 0, 0, 99) : 0,
      hintIn: ok ? num(raw.hintIn, 0, 0, 99) : 0,
    };
    if (ok && raw.harvest && typeof raw.harvest === 'object') {
      for (const k of HARVEST_ORDER) if (Number.isFinite(raw.harvest[k])) S.harvest[k] = Math.max(0, raw.harvest[k] | 0);
    }
    if (ok && raw.plums && Number.isFinite(raw.plums.year) && Array.isArray(raw.plums.picked)) {
      S.plums.year = raw.plums.year;
      S.plums.picked = raw.plums.picked.filter((n) => Number.isInteger(n) && n >= 0 && n < 64);
    }
    if (ok && Array.isArray(raw.pile)) S.pile = raw.pile.filter((k) => HARVEST_NAME[k]).slice(-14);
    if (ok && Array.isArray(raw.diary)) {
      S.diary = raw.diary.filter((e) => Array.isArray(e) && Number.isFinite(e[0]) && HARVEST_NAME[e[1]] && Number.isFinite(e[2])).slice(-40);
    }
    return S;
  }

  /** Lets the garden live through the time between two looks at it. */
  function advance(S, to) {
    let t = S.last;
    if (!(t > 0) || t > to) {
      S.last = to;
      return;
    }
    if (to - t > 60 * DAY) t = to - 60 * DAY;
    while (t < to) {
      const step = Math.min(10 * MIN, to - t);
      tick(S, t + step / 2, step / HOUR);
      t += step;
    }
    S.last = to;
  }
  function tick(S, at, h) {
    const d = new Date(at);
    const m = d.getMonth();
    const wet = weatherAt(at);
    const sunUp = sunAt(at).alt > 0;
    const winter = isWinter(m);
    const outside = GROW[m] * (COLD_NIGHT[m] && !sunUp ? 0 : 1);
    if (wet > 0) S.lastRain = at;
    for (const p of S.spots) {
      if (winter) {
        // the beds rest under the snow; what grew is gone, plans stay
        if (p.kind || p.weeds || p.snail) Object.assign(p, freshSpot(), { plan: p.plan });
        p.water = 0.6;
        continue;
      }
      if (!p.kind && p.plan && GROW[m] >= 0.3) Object.assign(p, freshSpot(), { kind: p.plan, water: p.water, weeds: p.weeds });
      if (wet > 0) p.water = Math.min(1, p.water + h * 6 * wet);
      else p.water = Math.max(0, p.water - h * DRY[m] * (sunUp ? 1.2 : 0.5));
      if (p.kind && m === 10 && !sunUp) p.frost = true;
      live(p, h, outside, at);
    }
    // the plastenik: no rain gets in, so only the can waters it
    for (const p of S.tunnel) {
      p.water = Math.max(0, p.water - h * (sunUp ? TDRY[m] : TDRY_NIGHT));
      live(p, h, 1, at);
    }
    if (feederSeason(m) && S.feeder > 0) S.feeder = Math.max(0, S.feeder - h * (sunUp ? 0.09 : 0.02));
    if (at >= S.next.weed) {
      sprout(S, winter);
      S.next.weed = at + (16 + Math.random() * 20) * HOUR;
    }
    if (at >= S.next.snail) {
      snailComes(S, m, at);
      S.next.snail = at + (40 + Math.random() * 50) * HOUR;
    }
  }
  /** One place living through a little time: thirst, wilting and growth. */
  function live(p, h, factor, at) {
    p.dry = p.water <= 0.04 ? p.dry + h : 0;
    if (p.snail && at - p.snail > 30 * HOUR) p.snail = 0;
    if (!p.kind || p.frost || p.dead) return;
    if (p.dry >= 72 && p.g >= 0.035) {
      p.dead = true;
      return;
    }
    if (factor > 0 && p.water > 0.04) p.g = Math.min(1, p.g + (h / KINDS[p.kind].hours) * factor * (1 - 0.15 * weedCount(p.weeds)) * (p.snail ? 0.5 : 1));
  }
  function sprout(S, winter) {
    const places = [...S.tunnel, ...(winter ? [] : S.spots)];
    if (places.reduce((n, p) => n + weedCount(p.weeds), 0) >= 5) return;
    const all = places.filter((p) => p.weeds !== 7);
    if (!all.length) return;
    const planted = all.filter((p) => p.kind);
    const pool = planted.length && Math.random() < 0.8 ? planted : all;
    const p = pool[Math.floor(Math.random() * pool.length)];
    const free = [0, 1, 2].filter((b) => !(p.weeds & (1 << b)));
    p.weeds |= 1 << free[Math.floor(Math.random() * free.length)];
  }
  function snailComes(S, m, at) {
    const outOk = m >= 3 && m <= 9;
    const pool = [...S.tunnel, ...(outOk ? S.spots : [])].filter((p) => p.kind && !p.snail && !p.dead && !p.frost);
    if (pool.length) pool[Math.floor(Math.random() * pool.length)].snail = at;
  }

  // ------------------------------------------------------------- sound --

  /** This app's own little synth, on the kit's output (so mute works). */
  function makeAudio(sound) {
    let ac = null;
    let bus = null;
    let buf = null;
    let amb = null;
    let disposed = false;
    const live = new Set();
    const muted = () => (typeof sound.muted === 'function' ? sound.muted() : false);
    function ready() {
      if (disposed || muted()) return null;
      const a = typeof sound.context === 'function' ? sound.context() : null;
      if (!a) return null;
      if (!bus || ac !== a) {
        ac = a;
        bus = a.createGain();
        bus.connect(sound.output());
        buf = null;
      }
      return a;
    }
    function noiseBuf(a) {
      if (!buf) {
        buf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      return buf;
    }
    function end(src, nodes) {
      live.add(src);
      src.onended = () => {
        live.delete(src);
        for (const n of nodes) n.disconnect();
        if (disposed && !live.size && bus) {
          bus.disconnect();
          bus = null;
        }
      };
    }
    function out(a, node, pan) {
      if (pan && a.createStereoPanner) {
        const p = a.createStereoPanner();
        p.pan.value = clamp(pan, -1, 1);
        node.connect(p);
        p.connect(bus);
        return p;
      }
      node.connect(bus);
      return null;
    }
    function tone(freq, { to = 0, dur = 0.15, vol = 0.05, type = 'sine', when = 0, attack = 0.008, pan = 0 } = {}) {
      const a = ready();
      if (!a) return;
      const t = a.currentTime + when;
      const o = a.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      const p = out(a, g, pan);
      end(o, p ? [o, g, p] : [o, g]);
      o.start(t);
      o.stop(t + dur + 0.03);
    }
    function hiss({ freq = 1500, to = 0, q = 1, dur = 0.2, vol = 0.05, type = 'bandpass', when = 0, attack = 0.005, pan = 0 } = {}) {
      const a = ready();
      if (!a) return;
      const t = a.currentTime + when;
      const src = a.createBufferSource();
      src.buffer = noiseBuf(a);
      const f = a.createBiquadFilter();
      f.type = type;
      f.frequency.setValueAtTime(freq, t);
      if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
      f.Q.value = q;
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(g);
      const p = out(a, g, pan);
      end(src, p ? [src, f, g, p] : [src, f, g]);
      src.start(t, Math.random());
      src.stop(t + dur + 0.03);
    }
    /** The long-running bed: rain, wind, pouring water and the česma. */
    function startBed() {
      if (amb) return;
      const a = ready();
      if (!a) return;
      const t = a.currentTime;
      const src = a.createBufferSource();
      src.buffer = noiseBuf(a);
      src.loop = true;
      const mk = (type, freq, q) => {
        const f = a.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = q;
        const g = a.createGain();
        g.gain.value = 0;
        src.connect(f);
        f.connect(g);
        return { f, g };
      };
      const rain = mk('highpass', 900, 0.5);
      const rainLp = a.createBiquadFilter();
      rainLp.type = 'lowpass';
      rainLp.frequency.value = 5200;
      rain.g.disconnect();
      rain.f.disconnect();
      rain.f.connect(rainLp);
      rainLp.connect(rain.g);
      const wind = mk('lowpass', 380, 0.7);
      const pour = mk('bandpass', 1700, 1.3);
      const fill = mk('bandpass', 900, 5);
      const fade = a.createGain();
      fade.gain.setValueAtTime(0, t);
      fade.gain.linearRampToValueAtTime(1, t + 1.5);
      for (const n of [rain, wind, pour, fill]) n.g.connect(fade);
      fade.connect(bus);
      src.start(t, Math.random());
      const nodes = [src, rain.f, rainLp, rain.g, wind.f, wind.g, pour.f, pour.g, fill.f, fill.g, fade];
      end(src, nodes);
      amb = { a, src, rain, wind, pour, fill, fade };
    }
    function setBed(rain, wind, pour, fill, fillPitch) {
      if (!amb) return;
      const t = amb.a.currentTime;
      amb.rain.g.gain.setTargetAtTime(rain * 0.16, t, 0.4);
      amb.wind.g.gain.setTargetAtTime(wind * 0.2, t, 0.6);
      amb.pour.g.gain.setTargetAtTime(pour * 0.07, t, 0.05);
      amb.fill.g.gain.setTargetAtTime(fill, t, 0.08);
      amb.fill.f.frequency.setTargetAtTime(fillPitch, t, 0.1);
    }
    function stopBed(fast) {
      if (!amb) return;
      const { a, src, fade } = amb;
      amb = null;
      const t = a.currentTime;
      fade.gain.cancelScheduledValues(t);
      fade.gain.setValueAtTime(fade.gain.value, t);
      fade.gain.linearRampToValueAtTime(0, t + (fast ? 0.12 : 0.5));
      src.stop(t + (fast ? 0.15 : 0.55));
    }
    return {
      tone,
      hiss,
      startBed,
      stopBed,
      setBed,
      muted,
      hasBed: () => !!amb,
      dispose() {
        disposed = true;
        stopBed(true);
        if (bus && !live.size) {
          bus.disconnect();
          bus = null;
        }
      },
    };
  }

  // --------------------------------------------------------- the art --

  /** A pointed leaf, one half a shade darker, crisp. */
  function leaf2(g, x, y, a, len, wid, c1, c2) {
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const tx = x + ca * len;
    const ty = y + sa * len;
    const mx = x + ca * len * 0.42;
    const my = y + sa * len * 0.42;
    const nx = -sa * wid;
    const ny = ca * wid;
    g.fillStyle = c1;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(mx + nx, my + ny, tx, ty);
    g.quadraticCurveTo(mx - nx, my - ny, x, y);
    g.fill();
    g.fillStyle = c2;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(mx - nx, my - ny, tx, ty);
    g.closePath();
    g.fill();
  }
  function disc(g, x, y, r, c) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  function star5(g, x, y, r, c, inner = 0.45) {
    g.fillStyle = c;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * inner : r;
      if (i) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
  }
  function flower5(g, x, y, r, petal, centre) {
    g.fillStyle = petal;
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * TAU) / 5;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.36, a, 0, TAU);
      g.fill();
    }
    disc(g, x, y, r * 0.3, centre);
  }
  function rrect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  /** Text that shrinks to fit a width, around the current alignment. */
  function fitText(g, text, x, y, maxW) {
    const w = g.measureText(text).width;
    if (w <= maxW) {
      g.fillText(text, x, y);
      return;
    }
    g.save();
    g.translate(x, y);
    g.scale(maxW / w, maxW / w);
    g.fillText(text, 0, 0);
    g.restore();
  }

  /** The little pictures on packets, labels, the basket and the count card. */
  function paintIcon(g, kind, x, y, r) {
    g.save();
    g.translate(x, y);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    if (kind === 'tomato') {
      disc(g, 0, r * 0.12, r * 0.86, '#d8392b');
      g.fillStyle = '#b52a20';
      g.beginPath();
      g.arc(0, r * 0.12, r * 0.86, -0.2, Math.PI * 0.75);
      g.quadraticCurveTo(r * 0.2, r * 0.3, r * 0.82, -0.05 * r);
      g.fill();
      disc(g, -r * 0.34, -r * 0.18, r * 0.16, '#f07a63');
      star5(g, 0, -r * 0.62, r * 0.42, '#3f7d2c', 0.35);
    } else if (kind === 'pepper') {
      g.fillStyle = '#cf3025';
      g.beginPath();
      g.moveTo(-r * 0.45, -r * 0.55);
      g.quadraticCurveTo(r * 0.6, -r * 0.7, r * 0.42, -r * 0.1);
      g.quadraticCurveTo(r * 0.2, r * 0.7, -r * 0.2, r * 0.95);
      g.quadraticCurveTo(-r * 0.1, r * 0.3, -r * 0.62, -r * 0.2);
      g.closePath();
      g.fill();
      g.strokeStyle = '#ef6b5a';
      g.lineWidth = r * 0.13;
      g.beginPath();
      g.moveTo(-r * 0.25, -r * 0.35);
      g.quadraticCurveTo(r * 0.1, -r * 0.3, r * 0.05, r * 0.2);
      g.stroke();
      g.fillStyle = '#3f7d2c';
      g.fillRect(-r * 0.42, -r * 0.82, r * 0.26, r * 0.34);
      g.beginPath();
      g.ellipse(-r * 0.24, -r * 0.5, r * 0.36, r * 0.14, -0.2, 0, TAU);
      g.fill();
    } else if (kind === 'cucumber') {
      g.rotate(-0.6);
      g.fillStyle = '#3d7a2c';
      rrect(g, -r * 0.95, -r * 0.34, r * 1.9, r * 0.68, r * 0.34);
      g.fill();
      g.fillStyle = '#86b85a';
      for (let i = -1; i <= 1; i++) g.fillRect(-r * 0.7, i * r * 0.16 - r * 0.03, r * 1.4, r * 0.06);
      disc(g, r * 0.92, 0, r * 0.12, '#e9c94a');
    } else if (kind === 'sunflower') {
      g.fillStyle = '#e8a91d';
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12;
        g.beginPath();
        g.ellipse(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.34, r * 0.15, a, 0, TAU);
        g.fill();
      }
      g.fillStyle = '#f7c832';
      for (let i = 0; i < 12; i++) {
        const a = ((i + 0.5) * TAU) / 12;
        g.beginPath();
        g.ellipse(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, r * 0.32, r * 0.13, a, 0, TAU);
        g.fill();
      }
      disc(g, 0, 0, r * 0.42, '#6b3f1e');
      disc(g, 0, 0, r * 0.24, '#4a2a14');
    } else if (kind === 'strawberry') {
      g.fillStyle = '#e0393e';
      g.beginPath();
      g.moveTo(0, r * 0.95);
      g.bezierCurveTo(-r * 0.9, r * 0.2, -r * 0.85, -r * 0.62, 0, -r * 0.45);
      g.bezierCurveTo(r * 0.85, -r * 0.62, r * 0.9, r * 0.2, 0, r * 0.95);
      g.fill();
      g.fillStyle = '#f6d65a';
      for (const [px, py] of [[-0.35, -0.1], [0.3, -0.15], [0, 0.15], [-0.22, 0.4], [0.24, 0.38], [0.02, 0.66], [-0.5, 0.15], [0.48, 0.12]]) {
        g.fillRect(px * r - 0.8, py * r - 0.8, 1.6, 1.6);
      }
      star5(g, 0, -r * 0.55, r * 0.48, '#3f7d2c', 0.3);
    } else if (kind === 'onion') {
      g.fillStyle = '#5f9a4a';
      g.beginPath();
      g.moveTo(-r * 0.12, -r * 0.5);
      g.quadraticCurveTo(-r * 0.3, -r * 0.95, -r * 0.45, -r * 1.05);
      g.lineTo(-r * 0.02, -r * 0.5);
      g.moveTo(r * 0.05, -r * 0.5);
      g.quadraticCurveTo(r * 0.2, -r * 1.0, r * 0.38, -r * 1.08);
      g.lineTo(r * 0.16, -r * 0.5);
      g.fill();
      g.fillStyle = '#9a3d5e';
      g.beginPath();
      g.moveTo(0, -r * 0.62);
      g.bezierCurveTo(r * 0.9, -r * 0.2, r * 0.8, r * 0.8, 0, r * 0.82);
      g.bezierCurveTo(-r * 0.8, r * 0.8, -r * 0.9, -r * 0.2, 0, -r * 0.62);
      g.fill();
      g.strokeStyle = '#c46e8b';
      g.lineWidth = r * 0.08;
      g.beginPath();
      g.moveTo(-r * 0.05, -r * 0.5);
      g.quadraticCurveTo(-r * 0.55, r * 0.1, -r * 0.1, r * 0.75);
      g.moveTo(r * 0.05, -r * 0.5);
      g.quadraticCurveTo(r * 0.45, r * 0.1, r * 0.12, r * 0.75);
      g.stroke();
    } else if (kind === 'garlic') {
      g.strokeStyle = '#7da86a';
      g.lineWidth = r * 0.16;
      g.beginPath();
      g.moveTo(0, -r * 0.5);
      g.quadraticCurveTo(r * 0.05, -r * 0.9, -r * 0.15, -r * 1.1);
      g.stroke();
      g.fillStyle = '#f1ece2';
      g.beginPath();
      g.moveTo(0, -r * 0.62);
      g.bezierCurveTo(r * 0.95, -r * 0.2, r * 0.85, r * 0.8, 0, r * 0.8);
      g.bezierCurveTo(-r * 0.85, r * 0.8, -r * 0.95, -r * 0.2, 0, -r * 0.62);
      g.fill();
      g.strokeStyle = '#c9a3c0';
      g.lineWidth = r * 0.08;
      g.beginPath();
      g.moveTo(0, -r * 0.5);
      g.quadraticCurveTo(-r * 0.55, r * 0.1, -r * 0.28, r * 0.76);
      g.moveTo(0, -r * 0.5);
      g.quadraticCurveTo(r * 0.55, r * 0.1, r * 0.28, r * 0.76);
      g.moveTo(0, -r * 0.45);
      g.lineTo(0, r * 0.78);
      g.stroke();
      g.fillStyle = '#d8cdb8';
      g.fillRect(-r * 0.3, r * 0.78, r * 0.6, r * 0.14);
    } else if (kind === 'lettuce') {
      disc(g, 0, r * 0.12, r * 0.9, '#6aa043');
      disc(g, -r * 0.44, r * 0.08, r * 0.5, '#8cc25a');
      disc(g, r * 0.44, r * 0.08, r * 0.5, '#8cc25a');
      disc(g, 0, -r * 0.12, r * 0.56, '#a9d46e');
      disc(g, -r * 0.08, -r * 0.18, r * 0.28, '#cfe69a');
      g.strokeStyle = '#6aa043';
      g.lineWidth = r * 0.07;
      g.beginPath();
      g.moveTo(-r * 0.5, r * 0.34);
      g.lineTo(-r * 0.28, -r * 0.02);
      g.moveTo(r * 0.5, r * 0.34);
      g.lineTo(r * 0.28, -r * 0.02);
      g.stroke();
    } else if (kind === 'spinach') {
      g.strokeStyle = '#6a9a46';
      g.lineWidth = r * 0.1;
      g.beginPath();
      g.moveTo(0, r * 0.95);
      g.lineTo(-r * 0.2, r * 0.3);
      g.moveTo(0, r * 0.95);
      g.lineTo(r * 0.22, r * 0.25);
      g.stroke();
      leaf2(g, -r * 0.2, r * 0.35, -2.05, r * 1.25, r * 0.46, '#3f8a40', '#2f6e34');
      leaf2(g, r * 0.22, r * 0.3, -1.05, r * 1.25, r * 0.46, '#4b9a46', '#3a7b3a');
    } else if (kind === 'radish') {
      leaf2(g, -r * 0.05, -r * 0.35, -2.0, r * 0.95, r * 0.32, '#5f9a45', '#467d34');
      leaf2(g, r * 0.05, -r * 0.35, -1.15, r * 0.95, r * 0.32, '#6aa84a', '#4f8a3a');
      g.fillStyle = '#f4ecec';
      g.beginPath();
      g.moveTo(-r * 0.24, r * 0.55);
      g.lineTo(r * 0.24, r * 0.55);
      g.lineTo(0, r * 1.08);
      g.closePath();
      g.fill();
      disc(g, 0, r * 0.18, r * 0.6, '#d8344e');
      disc(g, -r * 0.2, -r * 0.02, r * 0.16, '#ef7a8c');
    } else if (kind === 'parsley') {
      const tips = [[-0.55, -0.55], [0.05, -0.85], [0.6, -0.45]];
      g.strokeStyle = '#5f9a3c';
      g.lineWidth = r * 0.09;
      g.beginPath();
      for (const [tx, ty] of tips) {
        g.moveTo(0, r * 0.95);
        g.quadraticCurveTo(tx * r * 0.3, 0, tx * r, ty * r);
      }
      g.stroke();
      for (const [tx, ty] of tips) {
        for (let k = -1; k <= 1; k++) {
          const a = Math.atan2(ty, tx) + k * 0.8;
          disc(g, tx * r + Math.cos(a) * r * 0.2, ty * r + Math.sin(a) * r * 0.2, r * 0.21, k ? '#4f9a3a' : '#62b04a');
        }
      }
    } else if (kind === 'plum') {
      g.strokeStyle = '#6a4a2e';
      g.lineWidth = r * 0.12;
      g.beginPath();
      g.moveTo(0, -r * 0.7);
      g.quadraticCurveTo(r * 0.1, -r * 1.0, r * 0.25, -r * 1.1);
      g.stroke();
      leaf2(g, r * 0.12, -r * 0.92, -0.4, r * 0.8, r * 0.26, '#5d9b45', '#467d34');
      g.fillStyle = '#4b2a5c';
      g.beginPath();
      g.ellipse(0, 0, r * 0.7, r * 0.84, 0.15, 0, TAU);
      g.fill();
      g.fillStyle = '#7a6a9e';
      g.beginPath();
      g.ellipse(-r * 0.22, -r * 0.18, r * 0.24, r * 0.42, 0.15, 0, TAU);
      g.fill();
      g.strokeStyle = '#3a1f48';
      g.lineWidth = r * 0.08;
      g.beginPath();
      g.moveTo(r * 0.12, -r * 0.7);
      g.quadraticCurveTo(r * 0.35, 0, r * 0.12, r * 0.8);
      g.stroke();
    }
    g.restore();
  }

  // --------------------------------------------------- plants, painted --

  /** Paints one place in the bed: its label, the plant at its stage, weeds. */
  function paintPlant(g, P, kindIcon) {
    const label = P.kind || P.plan;
    if (label) {
      // a little wooden label at the front of the place
      g.fillStyle = '#8a6440';
      g.fillRect(-45, -2, 3, 18);
      g.fillStyle = '#e9dcc0';
      rrect(g, -56, -16, 25, 17, 2.5);
      g.fill();
      g.fillStyle = '#cdbd9c';
      g.fillRect(-56, -2, 25, 3);
      kindIcon(g, label, -43.5, -8, 6);
    }
    if (P.kind) paintGrowth(g, P.dead && !P.frost ? { ...P, frost: true } : P);
    if (P.weeds) paintWeeds(g, P.weeds);
  }
  function paintGrowth(g, P) {
    const gr = P.g;
    const sz = clamp(gr / 0.62, 0, 1);
    const fz = clamp((gr - 0.8) / 0.2, 0, 1);
    const wilt = P.frost ? 0.75 : clamp((P.dry - 1.5) / 6, 0, 1);
    const c = {
      leaf: P.frost ? '#8c6d43' : mix('#4f8f3a', '#9da14d', wilt),
      leafD: P.frost ? '#6b5233' : mix('#3a6f2e', '#7b7a3a', wilt),
      leafL: P.frost ? '#9e8150' : mix('#6aa84a', '#b0ad5a', wilt),
      stem: P.frost ? '#77593a' : mix('#5b8a38', '#8d8746', wilt),
      droop: wilt,
      stake: '#a07c52',
      stakeD: '#7f6140',
      tone: (col) => (P.frost ? mix(col, '#8a6a42', 0.8) : wilt > 0 ? mix(col, '#a9a253', wilt * 0.75) : col),
    };
    if (gr < 0.035) {
      // just sown: a small dark mound
      g.fillStyle = '#4a2f1d';
      g.beginPath();
      g.ellipse(0, -1, 9, 3.5, 0, Math.PI, TAU);
      g.fill();
      disc(g, 0, -2, 1.4, '#c9b48a');
      return;
    }
    if (gr < 0.12) {
      const h = 4 + ((gr - 0.035) / 0.085) * 14;
      g.strokeStyle = c.stem;
      g.lineWidth = 2;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(1.5, -h * 0.5, 0, -h);
      g.stroke();
      const k = 4 + ((gr - 0.035) / 0.085) * 5;
      leaf2(g, 0, -h, -0.35 + wilt * 0.8, k, k * 0.42, c.leafL, c.leaf);
      leaf2(g, 0, -h, -Math.PI + 0.35 - wilt * 0.8, k, k * 0.42, c.leafL, c.leaf);
      return;
    }
    const fruit = FRUIT_AT[P.kind];
    if (P.kind === 'tomato') paintTomato(g, P, c, sz, fz, fruit);
    else if (P.kind === 'pepper') paintPepper(g, P, c, sz, fz, fruit);
    else if (P.kind === 'cucumber') paintCucumber(g, P, c, sz, fz, fruit);
    else if (P.kind === 'sunflower') paintSunflower(g, P, c, sz);
    else if (P.kind === 'strawberry') paintStrawberry(g, P, c, sz, fz, fruit);
    else if (P.kind === 'onion') paintOnion(g, P, c, sz);
    else if (P.kind === 'lettuce') paintLettuce(g, P, c, sz, fz);
    else if (P.kind === 'spinach') paintSpinach(g, P, c, sz);
    else if (P.kind === 'radish') paintRadish(g, P, c, sz, fz);
    else if (P.kind === 'garlic') paintGarlic(g, P, c, sz, fz);
    else if (P.kind === 'parsley') paintParsley(g, P, c, sz);
  }
  const droopA = (a, w) => a + (Math.cos(a) >= 0 ? 1 : -1) * w * 0.9;
  const showFlower = (P, i) => P.g >= 0.55 && (P.g < 0.8 || P.picked & (1 << i)) && !P.frost && (P.g < 0.8 ? (i + 1) / 6 < (P.g - 0.5) * 4 + 0.3 : true);

  function paintTomato(g, P, c, sz, fz, fruit) {
    const H = 30 + 146 * sz;
    const k = H / 176;
    if (P.g > 0.2) {
      g.fillStyle = c.stake;
      g.fillRect(8, -H - 14, 4, H + 18);
      g.fillStyle = c.stakeD;
      g.fillRect(10.5, -H - 14, 1.5, H + 18);
    }
    const n = 3 + Math.round(sz * 6);
    g.strokeStyle = c.stem;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = 3.2;
    g.beginPath();
    g.moveTo(0, 0);
    for (let i = 1; i <= n; i++) g.lineTo(Math.sin(i * 1.9) * 2.6, (-H * i) / n);
    g.stroke();
    if (P.g > 0.2) {
      g.strokeStyle = '#e8dcae';
      g.lineWidth = 1.4;
      for (let i = 2; i < n; i += 2) {
        const y = (-H * i) / n;
        g.beginPath();
        g.moveTo(Math.sin(i * 1.9) * 2.6, y);
        g.lineTo(10, y - 1);
        g.stroke();
      }
    }
    for (let i = 1; i <= n; i++) {
      const side = i % 2 ? -1 : 1;
      const len = (16 + 24 * sz) * (i === n ? 0.6 : 1) * (1 - (i / n) * 0.25);
      const a = droopA(side > 0 ? -0.4 : -Math.PI + 0.4, c.droop);
      const x = Math.sin(i * 1.9) * 2.6;
      const y = (-H * i) / n + 3;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      g.strokeStyle = c.stem;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + ca * len, y + sa * len);
      g.stroke();
      for (let j = 1; j <= 3; j++) {
        const px = x + ca * len * (j / 3.4);
        const py = y + sa * len * (j / 3.4);
        const k2 = 1.12 - j * 0.1;
        leaf2(g, px, py, a - 0.95, len * 0.42 * k2, len * 0.16 * k2, j % 2 ? c.leaf : c.leafL, c.leafD);
        leaf2(g, px, py, a + 0.95, len * 0.42 * k2, len * 0.16 * k2, c.leaf, c.leafD);
      }
      leaf2(g, x + ca * len * 0.92, y + sa * len * 0.92, a, len * 0.44, len * 0.17, c.leafL, c.leaf);
    }
    for (let i = 0; i < fruit.length; i++) {
      const x = fruit[i][0] * k;
      const y = fruit[i][1] * k;
      if (y < -H) continue;
      if (showFlower(P, i)) {
        star5(g, x, y, 4.2, '#f2cf3a', 0.42);
        disc(g, x, y, 1.2, '#d79b1c');
      }
      if (P.g < 0.8 || P.picked & (1 << i)) continue;
      const r = 2.5 + 7 * fz;
      const ripe = clamp((fz - 0.35) / 0.65, 0, 1);
      g.strokeStyle = c.stem;
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(Math.sin(i * 1.9) * 2, y - 6);
      g.lineTo(x, y - r);
      g.stroke();
      disc(g, x, y, r, P.frost ? '#7d5a3a' : mix3('#86b84a', '#e9a23b', '#d8392b', ripe));
      g.fillStyle = P.frost ? '#694a30' : mix3('#6a9c3a', '#cf7f2a', '#b42a20', ripe);
      g.beginPath();
      g.arc(x, y, r, -0.1, Math.PI * 0.8);
      g.quadraticCurveTo(x + r * 0.2, y + r * 0.25, x + r, y - r * 0.1);
      g.fill();
      if (r > 5) disc(g, x - r * 0.35, y - r * 0.3, r * 0.2, mix('#b7d77d', '#f48b74', ripe));
      star5(g, x, y - r * 0.8, r * 0.45 + 1, '#3f7d2c', 0.35);
    }
  }

  function paintPepper(g, P, c, sz, fz, fruit) {
    const H = 22 + 92 * sz;
    const k = H / 114;
    g.strokeStyle = c.stem;
    g.lineCap = 'round';
    g.lineWidth = 3.4;
    const fork = -H * 0.42;
    const ends = [[-H * 0.32, -H * 0.86], [H * 0.3, -H * 0.92], [0, -H]];
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, fork);
    for (const [x, y] of ends) {
      g.moveTo(0, fork);
      g.quadraticCurveTo(x * 0.3, (fork + y) / 2, x, y);
    }
    g.stroke();
    const lp = [[-5, -0.18], [5, -0.24], [-6, -0.36], [7, -0.42], [-12, -0.55], [12, -0.6], [-16, -0.68], [16, -0.72], [-20, -0.8], [19, -0.84], [-8, -0.9], [8, -0.97], [0, -1.02]];
    for (let i = 0; i < lp.length; i++) {
      const [x, f] = lp[i];
      const side = x < 0 ? -1 : 1;
      const a = droopA(side > 0 ? -0.55 : -Math.PI + 0.55, c.droop);
      const len = (12 + 15 * sz) * (i === lp.length - 1 ? 0.7 : 1);
      leaf2(g, x * sz, H * f, i === lp.length - 1 ? -Math.PI / 2 : a, len, len * 0.34, i % 3 ? c.leaf : c.leafL, c.leafD);
    }
    for (let i = 0; i < fruit.length; i++) {
      const x = fruit[i][0] * k;
      const y = fruit[i][1] * k;
      if (showFlower(P, i)) flower5(g, x, y + 3, 4, '#f6f2e6', '#e3c45a');
      if (P.g < 0.8 || P.picked & (1 << i)) continue;
      const len = 6 + 26 * fz;
      const w = 2.5 + 5.5 * fz;
      const ripe = clamp((fz - 0.55) / 0.45, 0, 1);
      g.fillStyle = P.frost ? '#7a5a3a' : mix('#4f8f2f', '#cf3025', ripe);
      g.beginPath();
      g.moveTo(x - w, y + 2);
      g.quadraticCurveTo(x - w * 1.1, y + len * 0.6, x + w * 0.2, y + len);
      g.quadraticCurveTo(x + w * 1.1, y + len * 0.5, x + w, y + 2);
      g.closePath();
      g.fill();
      g.strokeStyle = P.frost ? '#9a7a55' : mix('#78b257', '#f0705e', ripe);
      g.lineWidth = Math.max(1, w * 0.32);
      g.beginPath();
      g.moveTo(x - w * 0.45, y + 4);
      g.quadraticCurveTo(x - w * 0.5, y + len * 0.5, x, y + len * 0.8);
      g.stroke();
      g.fillStyle = '#3f7d2c';
      g.beginPath();
      g.ellipse(x, y + 2, w * 0.9, 2.2, 0, 0, TAU);
      g.fill();
      g.fillRect(x - 0.8, y - 3, 1.6, 4);
    }
  }

  function lobed(g, x, y, r, a, c1, c2) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = c1;
    g.beginPath();
    for (let i = 0; i <= 10; i++) {
      const t = -Math.PI * 0.95 + (i / 10) * Math.PI * 1.9;
      const rr = i % 2 ? r * 0.66 : r;
      const px = Math.cos(t) * rr;
      const py = Math.sin(t) * rr * 0.9 - r * 0.15;
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.lineTo(0, r * 0.05);
    g.closePath();
    g.fill();
    g.strokeStyle = c2;
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      const t = -Math.PI * 0.95 + (i / 4) * Math.PI * 1.9 * 0.5 + Math.PI * 0.47;
      g.moveTo(0, 0);
      g.lineTo(Math.cos(t - Math.PI * 0.45) * r * 0.75, Math.sin(t - Math.PI * 0.45) * r * 0.7);
    }
    g.stroke();
    g.restore();
  }

  function paintCucumber(g, P, c, sz, fz, fruit) {
    const H = 18 + 132 * sz;
    const k = H / 150;
    if (P.g > 0.15) {
      g.strokeStyle = '#9b7a52';
      g.lineWidth = 3;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-30, 4);
      g.lineTo(5, -158);
      g.moveTo(30, 4);
      g.lineTo(-5, -158);
      g.stroke();
      g.strokeStyle = '#e2d6ae';
      g.lineWidth = 1;
      g.beginPath();
      for (const y of [-40, -80, -120]) {
        const f = (y - 4) / -162;
        g.moveTo(-30 + 35 * f, y);
        g.lineTo(30 - 35 * f, y);
      }
      g.stroke();
    }
    const n = 3 + Math.round(sz * 6);
    g.strokeStyle = c.stem;
    g.lineWidth = 2.4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, 0);
    for (let i = 1; i <= n; i++) g.lineTo((i % 2 ? -1 : 1) * 9 * sz, (-H * i) / n);
    g.stroke();
    // tendrils
    g.strokeStyle = c.leafL;
    g.lineWidth = 1;
    for (let i = 2; i <= n; i += 2) {
      const x = (i % 2 ? -1 : 1) * 9 * sz;
      const y = (-H * i) / n;
      g.beginPath();
      g.arc(x + 7, y - 4, 3, Math.PI, Math.PI * 2.6);
      g.stroke();
    }
    for (let i = 1; i <= n; i++) {
      const x = (i % 2 ? -1 : 1) * 9 * sz;
      const y = (-H * i) / n + 6;
      const side = i % 2 ? -1 : 1;
      const r = (9 + 9 * sz) * (1 - i / n / 3);
      g.strokeStyle = c.stem;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + side * r * 0.9, y - r * 0.3 + c.droop * 8);
      g.stroke();
      lobed(g, x + side * r * 1.2, y - r * 0.45 + c.droop * 10, r, (side > 0 ? 0.25 : -0.25) + side * c.droop * 0.8, i % 3 ? c.leaf : c.leafD, c.leafD);
    }
    for (let i = 0; i < fruit.length; i++) {
      const x = fruit[i][0] * k;
      const y = fruit[i][1] * k;
      if (showFlower(P, i)) star5(g, x, y, 5, '#f2c834', 0.5);
      if (P.g < 0.8 || P.picked & (1 << i)) continue;
      const len = 8 + 30 * fz;
      const w = 2.5 + 4.5 * fz;
      g.save();
      g.translate(x, y);
      g.rotate((i % 2 ? 0.12 : -0.12) * (1 - fz * 0.5));
      g.fillStyle = P.frost ? '#6e5a38' : '#3d7a2c';
      rrect(g, -w, 0, w * 2, len, w);
      g.fill();
      g.fillStyle = P.frost ? '#8c7650' : '#79ad52';
      g.fillRect(-w * 0.5, w * 0.6, w * 0.32, len - w * 1.4);
      g.fillRect(w * 0.2, w * 0.8, w * 0.28, len - w * 1.8);
      g.fillStyle = '#2c5a20';
      for (let j = 1; j < 4; j++) g.fillRect(-w * 0.1, (len * j) / 4.2, 1.2, 1.2);
      if (fz < 0.6) disc(g, 0, len, 2.2, '#f2c834');
      g.restore();
    }
  }

  function heartLeaf(g, x, y, a, sz, c1, c2) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = c1;
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(sz * 0.2, -sz * 0.75, sz * 0.95, -sz * 0.55, sz * 1.25, 0);
    g.bezierCurveTo(sz * 0.95, sz * 0.55, sz * 0.2, sz * 0.75, 0, 0);
    g.fill();
    g.fillStyle = c2;
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(sz * 0.2, sz * 0.75, sz * 0.95, sz * 0.55, sz * 1.25, 0);
    g.closePath();
    g.fill();
    g.restore();
  }

  /** Where the sunflower's head is, for painting and for picking. */
  function sunflowerHead(gr) {
    const sz = clamp(gr / 0.62, 0, 1);
    const H = 24 + 240 * sz;
    const nod = clamp((gr - 0.9) / 0.1, 0, 1);
    return { x: 6 + nod * 10, y: -H + nod * 12, nod, H };
  }

  function paintSunflower(g, P, c, sz) {
    const { x: hx, y: hy, nod, H } = sunflowerHead(P.g);
    g.fillStyle = c.stem;
    g.beginPath();
    g.moveTo(-3.5, 0);
    g.quadraticCurveTo(-3, -H * 0.6, hx - 2, hy + 4);
    g.lineTo(hx + 2, hy + 4);
    g.quadraticCurveTo(3, -H * 0.6, 3.5, 0);
    g.closePath();
    g.fill();
    g.fillStyle = c.leafD;
    g.fillRect(1, -H * 0.6, 2, H * 0.6);
    const n = 3 + Math.round(sz * 5);
    for (let i = 1; i <= n; i++) {
      const y = (-H * i) / (n + 1);
      const side = i % 2 ? -1 : 1;
      const size = (12 + 16 * sz) * (1 - (i / n) * 0.45);
      const a = droopA(side > 0 ? 0.15 : Math.PI - 0.15, c.droop * 0.6);
      heartLeaf(g, side * 1.5, y, a, size, i % 2 ? c.leaf : c.leafL, c.leafD);
    }
    if (P.g < 0.55) {
      leaf2(g, hx, hy, -Math.PI / 2 - 0.4, 8, 3, c.leafL, c.leaf);
      leaf2(g, hx, hy, -Math.PI / 2 + 0.4, 8, 3, c.leafL, c.leaf);
      return;
    }
    if (P.g < 0.66) {
      const r = 6 + ((P.g - 0.55) / 0.11) * 6;
      star5(g, hx, hy, r * 1.3, c.leafD, 0.6);
      disc(g, hx, hy, r, c.leaf);
      if (P.g > 0.62) disc(g, hx, hy - r * 0.3, r * 0.4, '#f2c834');
      return;
    }
    g.save();
    g.translate(hx, hy);
    g.rotate(0.15 + nod * 0.75);
    g.scale(1 - nod * 0.35, 1);
    const R = 21;
    const petals = P.frost ? 0 : Math.round(18 * (1 - nod * 0.7));
    g.fillStyle = '#e0a21c';
    for (let i = 0; i < petals; i++) {
      const a = (i * TAU) / 18 + 0.17;
      g.beginPath();
      g.ellipse(Math.cos(a) * R * 1.05, Math.sin(a) * R * 1.05, 8.5, 3.6, a, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#f6c632';
    for (let i = 0; i < petals; i++) {
      const a = (i * TAU) / 18;
      g.beginPath();
      g.ellipse(Math.cos(a) * R, Math.sin(a) * R, 8.5, 3.4, a, 0, TAU);
      g.fill();
    }
    disc(g, 0, 0, R * 0.7, P.frost ? '#4a3524' : mix('#6b3f1e', '#3a2414', nod));
    disc(g, 0, 0, R * 0.48, P.frost ? '#3c2a1c' : mix('#55301a', '#2c1a0e', nod));
    g.fillStyle = mix('#8a5a2e', '#6e5236', nod);
    for (let i = 0; i < 30; i++) {
      const a = i * 2.39996;
      const rr = Math.sqrt(i / 30) * R * 0.62;
      g.fillRect(Math.cos(a) * rr - 0.9, Math.sin(a) * rr - 0.9, 1.8, 1.8);
    }
    g.restore();
  }

  function paintStrawberry(g, P, c, sz, fz, fruit) {
    const n = 3 + Math.round(sz * 4);
    for (let i = 0; i < n; i++) {
      const a = droopA(-Math.PI + 0.45 + (i / (n - 1)) * (Math.PI - 0.9), c.droop * 0.5);
      const len = (10 + 22 * sz) * (i % 2 ? 0.85 : 1);
      const ex = Math.cos(a) * len;
      const ey = Math.sin(a) * len * 0.8;
      g.strokeStyle = c.stem;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(ex * 0.3, ey * 0.9, ex, ey);
      g.stroke();
      const r = 3.5 + 4 * sz;
      for (let j = -1; j <= 1; j++) {
        const la = a + j * 0.75;
        const px = ex + Math.cos(la) * r;
        const py = ey + Math.sin(la) * r;
        g.fillStyle = j ? c.leaf : c.leafL;
        g.beginPath();
        g.ellipse(px, py, r, r * 0.72, la, 0, TAU);
        g.fill();
        g.strokeStyle = c.leafD;
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(ex, ey);
        g.lineTo(px + Math.cos(la) * r * 0.7, py + Math.sin(la) * r * 0.7);
        g.stroke();
      }
    }
    for (let i = 0; i < fruit.length; i++) {
      const x = fruit[i][0] * (0.6 + 0.4 * sz);
      const y = fruit[i][1];
      if (showFlower(P, i)) flower5(g, x, y - 12, 5, '#fbf8ef', '#ecc43a');
      if (P.g < 0.8 || P.picked & (1 << i)) continue;
      const r = 3 + 6 * fz;
      g.strokeStyle = c.stem;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x * 0.4, -10);
      g.quadraticCurveTo(x * 0.9, -12, x, y - r * 0.5);
      g.stroke();
      g.fillStyle = P.frost ? '#7a5a3a' : mix3('#dfe8b8', '#f4b49a', '#e0393e', fz);
      g.beginPath();
      g.moveTo(x, y + r * 1.1);
      g.bezierCurveTo(x - r * 1.05, y + r * 0.2, x - r * 0.95, y - r * 0.75, x, y - r * 0.55);
      g.bezierCurveTo(x + r * 0.95, y - r * 0.75, x + r * 1.05, y + r * 0.2, x, y + r * 1.1);
      g.fill();
      if (fz > 0.4) {
        g.fillStyle = '#f6d65a';
        for (const [px, py] of [[-0.4, -0.05], [0.35, -0.1], [0, 0.25], [-0.2, 0.55], [0.22, 0.5]]) g.fillRect(x + px * r - 0.6, y + py * r - 0.6, 1.2, 1.2);
      }
      star5(g, x, y - r * 0.6, r * 0.5 + 1, '#3f7d2c', 0.3);
    }
  }

  function paintOnion(g, P, c, sz) {
    const rx = 3 + 10 * sz;
    const ry = 2.5 + 8 * sz;
    const ripe = clamp((P.g - 0.9) / 0.1, 0, 1);
    const leafC = P.frost ? '#8c6d43' : mix(mix('#6c9e55', '#9da14d', c.droop), '#c9b45c', ripe);
    g.strokeStyle = leafC;
    g.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const len = (18 + 62 * sz) * (0.75 + 0.25 * ((i * 7) % 5) / 4);
      const lean = (i - 2) * 0.16;
      const flop = clamp(ripe + c.droop * 0.4, 0, 1) * (i % 2 ? 1 : -1) * 1.2;
      g.lineWidth = 3.2 - i * 0.25;
      g.beginPath();
      g.moveTo((i - 2) * 1.2, -ry);
      const ex = Math.sin(lean + flop) * len;
      const ey = -ry - Math.cos(lean + flop) * len;
      g.quadraticCurveTo(lean * len * 0.3, -ry - len * 0.6, ex, ey);
      g.stroke();
    }
    g.fillStyle = P.frost ? '#6e4a3e' : '#9a3d5e';
    g.beginPath();
    g.ellipse(0, -ry * 0.55, rx, ry, 0, 0, TAU);
    g.fill();
    g.fillStyle = P.frost ? '#5a3a30' : '#7d2c49';
    g.beginPath();
    g.ellipse(0, -ry * 0.55, rx, ry, 0, -0.2, Math.PI * 0.6);
    g.closePath();
    g.fill();
    g.strokeStyle = '#c46e8b';
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(-rx * 0.3, -ry * 1.4);
    g.quadraticCurveTo(-rx * 0.7, -ry * 0.6, -rx * 0.35, ry * 0.3);
    g.stroke();
    g.fillStyle = '#c9b48a';
    g.fillRect(-1.5, -ry * 1.6, 3, 3);
  }

  function paintLettuce(g, P, c, sz, fz) {
    const R = 7 + 27 * sz + 4 * fz;
    const n = 5 + Math.round(sz * 6);
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const a = -Math.PI / 2 + (f - 0.5) * (2.7 - sz * 0.5) * (1 + c.droop * 0.35);
      const x = Math.cos(a) * R * 0.55;
      const y = Math.sin(a) * R * 0.5 - 2;
      g.fillStyle = c.tone(i % 2 ? '#8cc25a' : '#79b24c');
      g.beginPath();
      g.ellipse(x, y, R * 0.5, R * 0.36, a, 0, TAU);
      g.fill();
      // the frilled edge of the leaf
      const rim = c.tone('#a9d46e');
      for (let k = -1; k <= 1; k++) {
        const b = a + k * 0.5;
        disc(g, x + Math.cos(b) * R * 0.4, y + Math.sin(b) * R * 0.28, R * 0.12, rim);
      }
      g.strokeStyle = c.tone('#5f9a3c');
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, -1);
      g.lineTo(x + Math.cos(a) * R * 0.3, y + Math.sin(a) * R * 0.22);
      g.stroke();
    }
    if (sz > 0.45) {
      // the heart closes as it grows
      const hr = R * (0.22 + 0.16 * fz) * (0.6 + 0.4 * sz);
      disc(g, 0, -R * 0.46, hr * 1.15, c.tone('#a9d46e'));
      disc(g, -hr * 0.35, -R * 0.5, hr * 0.7, c.tone('#cfe69a'));
      disc(g, hr * 0.4, -R * 0.44, hr * 0.6, c.tone('#bfe08a'));
    }
  }

  function paintSpinach(g, P, c, sz) {
    const n = 3 + Math.round(sz * 7);
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const a = droopA(-Math.PI / 2 + (f - 0.5) * 2.3, c.droop);
      const L = (10 + 30 * sz) * (0.78 + 0.22 * Math.abs(Math.sin(i * 2.3)));
      const sx = Math.cos(a) * L * 0.4;
      const sy = Math.sin(a) * L * 0.4;
      g.strokeStyle = c.tone('#7aa64e');
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(sx, sy);
      g.stroke();
      leaf2(g, sx, sy, a, L * 0.72, L * 0.27, c.tone(i % 2 ? '#3f8a40' : '#4b9a46'), c.tone('#2f6e34'));
    }
  }

  function paintRadish(g, P, c, sz, fz) {
    const n = 2 + Math.round(sz * 4);
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const a = droopA(-Math.PI / 2 + (f - 0.5) * 1.5, c.droop);
      const L = 8 + 22 * sz;
      const ex = Math.cos(a) * L * 0.5;
      const ey = Math.sin(a) * L * 0.5 - 3;
      g.strokeStyle = c.tone('#9a6a7a');
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(0, -3);
      g.lineTo(ex, ey);
      g.stroke();
      leaf2(g, ex, ey, a, L * 0.7, L * 0.3, c.tone(i % 2 ? '#5f9a45' : '#6aa84a'), c.tone('#467d34'));
    }
    // the red shoulder of the root, showing above the soil
    const rr = 2 + 5 * sz + 4 * fz;
    g.fillStyle = c.tone('#d8344e');
    g.beginPath();
    g.ellipse(0, -rr * 0.45, rr, rr * 0.85, 0, 0, TAU);
    g.fill();
    disc(g, -rr * 0.35, -rr * 0.7, rr * 0.25, c.tone('#ef7a8c'));
  }

  function paintGarlic(g, P, c, sz, fz) {
    const n = 3 + Math.round(sz * 3);
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const lean = (i - (n - 1) / 2) * 0.3;
      const flop = clamp(fz * 0.5 + c.droop * 0.5, 0, 1) * (i % 2 ? 1 : -1) * 0.9;
      const len = (16 + 58 * sz) * (0.8 + (0.2 * ((i * 5) % 3)) / 2);
      const ex = Math.sin(lean + flop) * len;
      const ey = -4 - Math.cos(lean + flop) * len;
      g.strokeStyle = c.tone(i % 2 ? '#7da86a' : '#6b9a5a');
      g.lineWidth = 4 - i * 0.3;
      g.beginPath();
      g.moveTo((i - (n - 1) / 2) * 1.2, -4);
      g.quadraticCurveTo(lean * len * 0.25, -4 - len * 0.6, ex, ey);
      g.stroke();
    }
    const rx = 3 + 7 * sz;
    const ry = 2.5 + 5.5 * sz;
    g.fillStyle = c.tone('#f1ece2');
    g.beginPath();
    g.ellipse(0, -ry * 0.5, rx, ry, 0, 0, TAU);
    g.fill();
    g.strokeStyle = c.tone('#c9a3c0');
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(-rx * 0.4, -ry * 1.2);
    g.quadraticCurveTo(-rx * 0.8, -ry * 0.5, -rx * 0.4, ry * 0.3);
    g.moveTo(rx * 0.4, -ry * 1.2);
    g.quadraticCurveTo(rx * 0.8, -ry * 0.5, rx * 0.4, ry * 0.3);
    g.stroke();
  }

  function paintParsley(g, P, c, sz) {
    const n = 5 + Math.round(sz * 9);
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const a = droopA(-Math.PI / 2 + (f - 0.5) * 2.2, c.droop);
      const L = (10 + 36 * sz) * (0.7 + 0.3 * hash01(i, 31));
      const ex = Math.cos(a) * L;
      const ey = Math.sin(a) * L;
      g.strokeStyle = c.tone('#5f9a3c');
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(ex * 0.2, ey * 0.7, ex, ey);
      g.stroke();
      const lr = 2.6 + 3.4 * sz;
      for (let k = -1; k <= 1; k++) {
        const b = a + k * 0.85;
        const lx = ex + Math.cos(b) * lr * 0.9;
        const ly = ey + Math.sin(b) * lr * 0.9;
        g.fillStyle = c.tone(k ? '#4f9a3a' : '#62b04a');
        g.beginPath();
        // a flat-leaf parsley leaflet: three little lobes
        for (let j = 0; j < 3; j++) {
          const q = b + (j - 1) * 0.6;
          const cx = lx + Math.cos(q) * lr * 0.4;
          const cy = ly + Math.sin(q) * lr * 0.4;
          g.moveTo(cx + lr * 0.45, cy);
          g.arc(cx, cy, lr * 0.45, 0, TAU);
        }
        g.fill();
      }
    }
  }

  /** Weeds beside a plant: dandelion rosettes, one of them in flower. */
  function paintWeeds(g, mask) {
    for (let i = 0; i < WEED_AT.length; i++) {
      if (!(mask & (1 << i))) continue;
      const [x, y] = WEED_AT[i];
      for (let k = 0; k < 6; k++) {
        const a = -Math.PI / 2 + (k - 2.5) * 0.55;
        const len = 8 + (k % 2) * 4;
        leaf2(g, x, y, a, len, 2.8, k % 2 ? '#6c9b3e' : '#7aa947', '#557f30');
        g.fillStyle = '#557f30';
        const m = len * 0.5;
        g.fillRect(x + Math.cos(a) * m + Math.cos(a + 1.57) * 2.6 - 0.8, y + Math.sin(a) * m + Math.sin(a + 1.57) * 2.6 - 0.8, 1.6, 1.6);
      }
      if (i === 1) {
        g.strokeStyle = '#6c9b3e';
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 3, y - 10, x + 2, y - 17);
        g.stroke();
        disc(g, x + 2, y - 18, 3.8, '#f2c230');
        disc(g, x + 2, y - 18, 1.6, '#e3a21a');
      }
    }
  }

  // ------------------------------------------------------------- mount --

  NNApps.register({
    id: 'garden',
    mount(el, ctx) {
      const store = ctx.store;
      const audio = makeAudio(ctx.sound);
      const FONT = ctx.palette.font;
      let W = 0;
      let H = 0;
      let dpr = 1;
      let s = 1;
      let ox = 0;
      let oy = 0;
      let built = false;

      const S = loadState(store, nowMs());
      // which place is in front: the garden, or inside the plastenik
      let view = S.view;
      const SP = () => (view === 'in' ? S.tunnel : S.spots);
      const packs = () => (view === 'in' ? INSIDE : ORDER);
      let dirty = true;
      let today = dayKey(nowMs());

      const fit = ctx.kit.fitCanvas(el, (w, h) => {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        s = Math.min(w / BW, h / BH);
        ox = (w - BW * s) / 2;
        oy = h - BH * s;
        build();
        if (!raf && !document.hidden) start();
      });
      const g = fit.ctx;
      const setBase = (gg) => gg.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
      const X0 = () => -ox / s; // the base-unit x of the canvas' left edge
      const X1 = () => (W - ox) / s;
      const Y0 = () => -oy / s;

      // ------------------------------------------------------ the world now

      let date = new Date(nowMs());
      let month = date.getMonth();
      let season = seasonOf(month);
      let sun = sunAt(date.getTime());
      let wet = weatherAt(date.getTime());
      let dark = 0; // 0 day .. 8 night
      let tintA = 0;
      const NIGHT = '#0c1834';

      function readWorld() {
        date = new Date(nowMs());
        month = date.getMonth();
        season = seasonOf(month);
        sun = sunAt(date.getTime());
        wet = weatherAt(date.getTime());
        const k = clamp((3 - sun.alt) / 13, 0, 1);
        dark = Math.round(k * 8);
        // inside the plastenik a lamp and the plastic keep it lighter
        tintA = ((dark / 8) * 0.58 + (wet > 0 ? 0.08 : 0)) * (view === 'in' ? 0.55 : 1);
      }

      const tintCache = new Map();
      /** A colour as it looks at this hour: mixed toward the night. */
      function tint(c) {
        let v = tintCache.get(c);
        if (!v) {
          v = tintA > 0 ? mix(c, NIGHT, tintA) : c;
          tintCache.set(c, v);
        }
        return v;
      }

      // -------------------------------------------------------- the tree --

      const tree = (() => {
        const r = rng(7);
        const segs = [];
        const tips = [];
        const forks = [];
        const grow = (x, y, a, len, w, depth) => {
          const x2 = x + Math.cos(a) * len;
          const y2 = y + Math.sin(a) * len;
          segs.push([x, y, x2, y2, w, depth]);
          if (depth === 0) {
            tips.push([x2, y2]);
            return;
          }
          if (depth <= 3) forks.push([x2, y2, depth]);
          const n = depth >= 5 ? 2 : r() < 0.5 ? 2 : 3;
          const spread = depth >= 5 ? 0.5 : 0.42;
          for (let i = 0; i < n; i++) {
            const f = i / (n - 1) - 0.5;
            let na = a + f * spread * 2 + (r() - 0.5) * 0.3;
            na = na * 0.86 + (-Math.PI / 2) * 0.14;
            grow(x2, y2, na, len * (0.7 + r() * 0.1), w * 0.66, depth - 1);
          }
        };
        grow(0, 0, -Math.PI / 2 - 0.04, 84, 22, 6);
        // the plums hang under tips in the lower two thirds of the crown
        const ys = tips.map((t) => t[1]);
        const top = Math.min(...ys);
        const bottom = Math.max(...ys);
        const low = tips.filter((t) => t[1] > top + (bottom - top) * 0.2);
        const plums = [];
        for (let i = 0; i < 24 && i < low.length; i++) {
          const [x, y] = low[Math.floor((i * low.length) / Math.min(24, low.length))];
          plums.push([x + (hash01(i, 9) - 0.5) * 10, y + 8 + hash01(i, 8) * 6]);
        }
        // the feeder hangs from the fork nearest a good spot on the left
        let best = forks[0];
        let bd = 1e9;
        for (const f of forks) {
          const d = Math.hypot(f[0] - -92, f[1] - -190);
          if (f[2] >= 2 && d < bd) {
            bd = d;
            best = f;
          }
        }
        return { segs, tips, forks, plums, feeder: [best[0], best[1]], top };
      })();
      const feederAt = () => ({ x: TREE_X + tree.feeder[0], y: TREE_Y + tree.feeder[1] + 34 });

      // ------------------------------------------------------- the layers --

      let skyC = null;
      let midC = null;
      let landKey = '';
      let landBack = null;
      let landFront = null;
      let treeC = null;
      let treeKey = '';
      let uiC = null;
      let uiKey = '';
      let canC = null;
      let canKey = '';
      let skyAt = -1e9;
      let skyKey = '';
      const plantC = [];
      const plantKey = [];
      const cloudArt = [];
      let cloudKey = '';
      const SOIL = Array.from({ length: 21 }, (_, i) => mix('#b39373', '#57381f', i / 20));
      const clouds = [];
      const iconArt = new Map();
      let insideKey = '';
      let signC = null;
      let signKey = '';

      function full() {
        const c = canvas(W * dpr, H * dpr);
        const gg = c.getContext('2d');
        setBase(gg);
        return { c, g: gg };
      }
      function sprite(wb, hb) {
        const c = canvas(wb * s * dpr, hb * s * dpr);
        const gg = c.getContext('2d');
        gg.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
        return { c, g: gg };
      }
      const kindIcon = (gg, kind, x, y, r) => paintIcon(gg, kind, x, y, r);

      function build() {
        built = true;
        readWorld();
        tintCache.clear();
        skyC = full();
        midC = full();
        landKey = '';
        treeKey = '';
        uiKey = '';
        canKey = '';
        skyKey = '';
        for (let i = 0; i < 6; i++) {
          plantC[i] = sprite(240, 330);
          plantKey[i] = '';
        }
        cloudArt.length = 0;
        cloudKey = '';
        uiC = null;
        insideKey = '';
        signC = null;
        signKey = '';
        clouds.length = 0;
        const r = rng(5);
        for (let i = 0; i < 7; i++) {
          clouds.push({ x: X0() + r() * (X1() - X0()), y: 92 + r() * 120, k: 0.6 + r() * 0.6, v: 3 + r() * 5, art: i % 3, always: i < 3 });
        }
        iconArt.clear();
        refresh(true);
      }

      /** Repaints whatever the hour, the weather or the garden has changed. */
      function refresh(force) {
        const prevTint = tintA;
        readWorld();
        today = dayKey(date.getTime());
        if (force || tintA !== prevTint) tintCache.clear();
        if (view === 'in') {
          const ik = `${season}|${dark}|${wet > 0}|${month}|${sun.alt > 0}`;
          if (force || ik !== insideKey) {
            insideKey = ik;
            paintInside();
          }
          refreshSprites();
          return;
        }
        const sk = `${dark}|${wet > 0}|${Math.round(sun.alt)}`;
        if (force || sk !== skyKey || date.getTime() - skyAt > 60e3) {
          skyKey = sk;
          skyAt = date.getTime();
          paintSky();
        }
        const lk = `${season}|${dark}|${wet > 0}|${tunnelKey()}`;
        let mid = false;
        if (force || lk !== landKey) {
          landKey = lk;
          paintLand();
          mid = true;
        }
        const tk = `${treeVariant(date)}|${dark}|${wet > 0}|${feederSeason(month)}`;
        if (force || tk !== treeKey) {
          treeKey = tk;
          paintTree();
          mid = true;
        }
        const pk = plumKey();
        if (mid || pk !== plumsKey) {
          plumsKey = pk;
          composeMid();
        }
        refreshSprites();
      }
      const tunnelKey = () => S.tunnel.map((p) => (p.kind && !p.dead ? p.kind[0] + Math.round(p.g * 4) : '-')).join('');

      function refreshSprites() {
        const spots = SP();
        for (let i = 0; i < 6; i++) {
          const P = spots[i];
          const wilt = Math.round(clamp((P.dry - 1.5) / 6, 0, 1) * 4);
          const key = `${view}|${P.kind}|${P.plan}|${Math.floor(P.g * 80)}|${wilt}|${P.frost}|${P.dead}|${P.weeds}|${P.picked}|${dark}`;
          if (key !== plantKey[i]) {
            plantKey[i] = key;
            const sp = plantC[i];
            sp.g.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
            sp.g.clearRect(0, 0, 240, 330);
            sp.g.save();
            sp.g.translate(120, 300);
            paintPlant(sp.g, P, kindIcon);
            sp.g.restore();
            nightOver(sp.g, 240, 330);
          }
        }
        const ck = `${dark}|${view}`;
        if (ck !== canKey) {
          canKey = ck;
          paintCan();
        }
        const uk = `${view}|${sel}|${S.pile.join(',')}|${total()}|${Math.round(dark / 2)}|${pressed}`;
        if (uk !== uiKey) {
          uiKey = uk;
          paintUI();
        }
        const nk = `${dateText(date)}|${needSig(needs())}|${Math.round(tintA * 20)}`;
        if (nk !== signKey) {
          signKey = nk;
          paintSign();
        }
      }

      /** Bakes the night into a painted canvas: a flat tint over what is there. */
      function nightOver(gg, w, h, k = 1) {
        if (tintA <= 0) return;
        gg.save();
        gg.globalCompositeOperation = 'source-atop';
        gg.globalAlpha = tintA * k;
        gg.fillStyle = NIGHT;
        gg.fillRect(-1e4, -1e4, 2e4, 2e4);
        gg.restore();
        void w;
        void h;
      }

      // ---------------------------------------------------------- the sky --

      function skyColours() {
        const a = sun.alt;
        const keys = [
          [-18, '#0a1230', '#16244a'],
          [-11, '#111d42', '#2c3b6a'],
          [-6, '#2b3a72', '#b0727a'],
          [-1, '#5274b2', '#f0a878'],
          [4, '#77aedb', '#f4dcae'],
          [14, '#6fb2e0', '#cbe7f4'],
        ];
        let lo = keys[0];
        let hi = keys[keys.length - 1];
        for (let i = 0; i < keys.length - 1; i++) {
          if (a >= keys[i][0] && a <= keys[i + 1][0]) {
            lo = keys[i];
            hi = keys[i + 1];
          }
        }
        const t = hi === lo ? 0 : clamp((a - lo[0]) / (hi[0] - lo[0]), 0, 1);
        let top = a <= keys[0][0] ? keys[0][1] : a >= hi[0] && hi === keys[keys.length - 1] ? hi[1] : mix(lo[1], hi[1], t);
        let hor = a <= keys[0][0] ? keys[0][2] : a >= hi[0] && hi === keys[keys.length - 1] ? hi[2] : mix(lo[2], hi[2], t);
        if (wet > 0) {
          const k = 0.55 * Math.min(1, wet * 2);
          top = mix(top, a > -4 ? '#8d98a2' : '#1d2433', k);
          hor = mix(hor, a > -4 ? '#b8bfc3' : '#2b3242', k);
        }
        return [top, hor];
      }

      function paintSky() {
        const { g: gg } = skyC;
        setBase(gg);
        const [top, hor] = skyColours();
        const y0 = Y0();
        // flat bands with gently wavy edges, darker toward the top
        const bands = 7;
        gg.fillStyle = top;
        gg.fillRect(X0() - 2, y0 - 2, X1() - X0() + 4, BH - y0 + 4);
        for (let i = 1; i < bands; i++) {
          const yb = y0 + ((300 - y0) * i) / bands;
          gg.fillStyle = mix(top, hor, i / (bands - 1));
          gg.beginPath();
          gg.moveTo(X0() - 2, BH);
          for (let x = X0() - 2; x <= X1() + 10; x += 16) gg.lineTo(x, yb + 4 * Math.sin(x * 0.006 + i * 1.3));
          gg.lineTo(X1() + 10, BH);
          gg.closePath();
          gg.fill();
        }
        // stars once it is dark enough, and no clouds
        if (sun.alt < -7 && wet === 0) {
          const r = rng(31);
          const k = clamp((-7 - sun.alt) / 6, 0, 1);
          for (let i = 0; i < 80; i++) {
            const x = X0() + r() * (X1() - X0());
            const y = y0 + r() * (250 - y0);
            const b = r();
            gg.globalAlpha = k * (0.35 + 0.65 * b);
            gg.fillStyle = '#f4f1dc';
            const z = b > 0.9 ? 2.2 : 1.4;
            gg.fillRect(x, y, z, z);
          }
          gg.globalAlpha = 1;
        }
        // the moon, with its real phase
        const moon = moonAt(date.getTime());
        if (moon.alt > -2) {
          const mx = 512 + (moon.az - 180) * 5.2;
          const my = 250 - Math.min(moon.alt, 50) * 3.1;
          drawMoon(gg, mx, my, 15, moon.lit, moon.waxing, sun.alt > 2 ? 0.55 : 1, top);
        }
        // the sun: a flat disc with a paler middle
        if (sun.alt > -2 && wet === 0) {
          const sx = 512 + (sun.az - 180) * 5.2;
          const sy = 250 - Math.min(sun.alt, 50) * 3.1;
          disc(gg, sx, sy, 24, sun.alt < 6 ? '#ffc766' : '#ffdc7a');
          disc(gg, sx, sy, 17, sun.alt < 6 ? '#ffd994' : '#fff0b8');
        }
        // clouds: three shapes in today's light
        const light = sun.alt > 4 ? (wet > 0 ? ['#d6dcdf', '#b3bcc2'] : ['#ffffff', '#dce7ee']) : sun.alt > -4 ? ['#f6d4c0', '#cf9f9c'] : ['#2c3858', '#222c48'];
        if (light.join() === cloudKey) return;
        cloudKey = light.join();
        cloudArt.length = 0;
        for (let i = 0; i < 3; i++) {
          const sp = sprite(180, 70);
          const r = rng(40 + i);
          const lumps = [];
          for (let j = 0; j < 6; j++) lumps.push([24 + j * 25 + r() * 8, 46 - Math.sin((j / 5) * Math.PI) * 18 - r() * 8, 14 + Math.sin((j / 5) * Math.PI) * 12 + r() * 6]);
          sp.g.fillStyle = light[1];
          for (const [x, y, rr] of lumps) {
            sp.g.beginPath();
            sp.g.arc(x, y + 4, rr, 0, TAU);
            sp.g.fill();
          }
          sp.g.fillRect(20, 44, 140, 12);
          sp.g.fillStyle = light[0];
          for (const [x, y, rr] of lumps) {
            sp.g.beginPath();
            sp.g.arc(x, y, rr, 0, TAU);
            sp.g.fill();
          }
          sp.g.clearRect(0, 56, 180, 20);
          cloudArt.push(sp.c);
        }
      }

      function drawMoon(gg, x, y, r, lit, waxing, alpha, skyTop) {
        gg.save();
        gg.globalAlpha = alpha;
        disc(gg, x, y, r, mix(skyTop, '#9aa3b8', 0.35));
        const side = waxing ? 1 : -1;
        const rx = r * (1 - 2 * lit) * side;
        gg.fillStyle = '#f2eed6';
        gg.beginPath();
        gg.arc(x, y, r, -Math.PI / 2, Math.PI / 2, side < 0);
        gg.ellipse(x, y, Math.abs(rx), r, 0, Math.PI / 2, -Math.PI / 2, rx > 0);
        gg.fill();
        gg.clip();
        disc(gg, x - r * 0.3, y - r * 0.2, r * 0.28, '#dcd6b8');
        disc(gg, x + r * 0.25, y + r * 0.3, r * 0.2, '#dcd6b8');
        disc(gg, x + r * 0.35, y - r * 0.35, r * 0.12, '#dcd6b8');
        gg.restore();
      }

      // --------------------------------------------------------- the land --

      const LAND = {
        summer: { far: '#93b8a0', mid: '#72a35e', meadow: '#86b65a', grass: '#79ae4c', grassD: '#64983f', forest: '#3f6e3c', forestD: '#2f5a33', flowers: ['#f4f1e6', '#f2cf3a', '#c86ab4'] },
        spring: { far: '#a2c4a8', mid: '#86b56a', meadow: '#9acb68', grass: '#8cc259', grassD: '#73a847', forest: '#5a8f4a', forestD: '#467a3a', flowers: ['#fbf8ef', '#f4d24a', '#f4f1e6'] },
        autumn: { far: '#a6ab96', mid: '#a69a5e', meadow: '#b0a663', grass: '#9ea457', grassD: '#878d47', forest: '#bb7434', forestD: '#7a6a35', flowers: ['#d9a531', '#c9702e'] },
        winter: { far: '#c9d3df', mid: '#dce3ec', meadow: '#eaeff5', grass: '#f2f5f9', grassD: '#d8e0ea', forest: '#56636f', forestD: '#46525d', flowers: [] },
      };

      function ridge(gg, base, amp, f1, f2, ph, colour) {
        gg.fillStyle = colour;
        gg.beginPath();
        gg.moveTo(X0() - 4, BH);
        for (let x = X0() - 4; x <= X1() + 12; x += 12) gg.lineTo(x, base - amp * (Math.sin(x * f1 + ph) * 0.6 + Math.sin(x * f2 + ph * 2.1) * 0.4));
        gg.lineTo(X1() + 12, BH);
        gg.closePath();
        gg.fill();
      }
      const ridgeY = (x, base, amp, f1, f2, ph) => base - amp * (Math.sin(x * f1 + ph) * 0.6 + Math.sin(x * f2 + ph * 2.1) * 0.4);

      function paintLand() {
        const P = LAND[season];
        const snow = season === 'winter';
        const r = rng(17);
        // behind the tree: hills, a village with its mosque, the meadow, the fence
        landBack = landBack && landBack.c.width === Math.ceil(W * dpr) && landBack.c.height === Math.ceil(H * dpr) ? landBack : full();
        let gg = landBack.g;
        setBase(gg);
        gg.clearRect(X0() - 10, Y0() - 10, X1() - X0() + 20, BH - Y0() + 20);
        ridge(gg, 246, 16, 0.006, 0.017, 1.0, P.far);
        // the village and its mosque on the far ridge
        const houses = [[388, 0], [410, 1], [432, 0], [500, 1], [520, 0], [548, 1], [574, 0], [600, 1], [356, 1]];
        for (const [x] of houses) {
          const y = ridgeY(x, 246, 16, 0.006, 0.017, 1.0) + 4;
          gg.fillStyle = snow ? '#e9edf2' : '#efe8dc';
          gg.fillRect(x - 6, y - 8, 12, 9);
          gg.fillStyle = snow ? '#f7f9fb' : '#a5493a';
          gg.beginPath();
          gg.moveTo(x - 8, y - 7);
          gg.lineTo(x, y - 13);
          gg.lineTo(x + 8, y - 7);
          gg.closePath();
          gg.fill();
        }
        const my = ridgeY(468, 246, 16, 0.006, 0.017, 1.0) + 3;
        gg.fillStyle = snow ? '#eef1f5' : '#f3efe6';
        gg.fillRect(454, my - 14, 24, 15);
        gg.fillStyle = snow ? '#f7f9fb' : '#6d6a66';
        gg.beginPath();
        gg.moveTo(450, my - 13);
        gg.lineTo(466, my - 22);
        gg.lineTo(482, my - 13);
        gg.closePath();
        gg.fill();
        gg.fillStyle = '#f6f3ec';
        gg.fillRect(484, my - 46, 5, 47);
        gg.fillRect(482, my - 32, 9, 2.5);
        gg.fillStyle = '#5d6266';
        gg.beginPath();
        gg.moveTo(483.5, my - 46);
        gg.lineTo(486.5, my - 60);
        gg.lineTo(489.5, my - 46);
        gg.closePath();
        gg.fill();
        // middle hills with woods and haystacks
        ridge(gg, 286, 14, 0.008, 0.021, 2.6, P.mid);
        for (let i = 0; i < 60; i++) {
          const x = X0() + r() * (X1() - X0());
          if (x > 300 && x < 640 && r() < 0.7) continue;
          const y = ridgeY(x, 286, 14, 0.008, 0.021, 2.6) + 2 + r() * 6;
          const h = 10 + r() * 12;
          gg.fillStyle = r() < 0.5 ? P.forest : P.forestD;
          if (snow || r() < 0.4) {
            gg.beginPath();
            gg.moveTo(x - h * 0.35, y);
            gg.lineTo(x, y - h);
            gg.lineTo(x + h * 0.35, y);
            gg.closePath();
            gg.fill();
            if (snow) {
              gg.fillStyle = '#f2f5f9';
              gg.beginPath();
              gg.moveTo(x - h * 0.12, y - h * 0.66);
              gg.lineTo(x, y - h);
              gg.lineTo(x + h * 0.12, y - h * 0.66);
              gg.closePath();
              gg.fill();
            }
          } else {
            disc(gg, x, y - h * 0.5, h * 0.42, gg.fillStyle);
          }
        }
        for (const hx of [262, 330, 680]) {
          const hy = ridgeY(hx, 286, 14, 0.008, 0.021, 2.6) + 14;
          gg.fillStyle = '#6b4f33';
          gg.fillRect(hx - 1, hy - 34, 2, 34);
          gg.fillStyle = snow ? '#e6ebf1' : '#c49a4e';
          gg.beginPath();
          gg.moveTo(hx - 13, hy);
          gg.quadraticCurveTo(hx - 12, hy - 22, hx, hy - 28);
          gg.quadraticCurveTo(hx + 12, hy - 22, hx + 13, hy);
          gg.closePath();
          gg.fill();
          gg.fillStyle = snow ? '#ccd5df' : '#a87f3a';
          gg.beginPath();
          gg.moveTo(hx, hy - 28);
          gg.quadraticCurveTo(hx + 12, hy - 22, hx + 13, hy);
          gg.lineTo(hx + 3, hy);
          gg.closePath();
          gg.fill();
        }
        // the near meadow behind the fence
        ridge(gg, 314, 6, 0.01, 0.03, 0.4, P.meadow);
        for (let i = 0; i < 60 && P.flowers.length; i++) {
          gg.fillStyle = P.flowers[i % P.flowers.length];
          gg.fillRect(X0() + r() * (X1() - X0()), 306 + r() * 80, 2, 2);
        }
        // the fence: weathered pickets on two rails
        const wood = '#a88a67';
        const woodD = '#866b4e';
        gg.fillStyle = woodD;
        gg.fillRect(168, 318, X1() - 168 + 10, 7);
        gg.fillRect(168, 368, X1() - 168 + 10, 7);
        for (let x = 172, i = 0; x < X1() + 14; x += 20, i++) {
          const top = 302 + ((i * 37) % 7) - 3;
          gg.fillStyle = i % 3 === 1 ? '#9c7f5e' : wood;
          gg.beginPath();
          gg.moveTo(x, 400);
          gg.lineTo(x, top + 6);
          gg.lineTo(x + 7, top);
          gg.lineTo(x + 14, top + 6);
          gg.lineTo(x + 14, 400);
          gg.closePath();
          gg.fill();
          gg.fillStyle = woodD;
          gg.fillRect(x + 10, top + 5, 4, 400 - top - 5);
          gg.fillStyle = '#6d5640';
          gg.fillRect(x + 6, 320, 2, 2);
          gg.fillRect(x + 6, 370, 2, 2);
          if (snow) {
            gg.fillStyle = '#f6f8fb';
            gg.beginPath();
            gg.moveTo(x - 1, top + 7);
            gg.lineTo(x + 7, top - 2);
            gg.lineTo(x + 15, top + 7);
            gg.quadraticCurveTo(x + 7, top + 4, x - 1, top + 7);
            gg.fill();
          }
        }
        gg.fillStyle = wood;
        gg.fillRect(168, 326, X1() - 168 + 10, 8);
        gg.fillRect(168, 376, X1() - 168 + 10, 8);
        gg.fillStyle = '#bfa27f';
        gg.fillRect(168, 326, X1() - 168 + 10, 2);
        gg.fillRect(168, 376, X1() - 168 + 10, 2);
        if (snow) {
          gg.fillStyle = '#f6f8fb';
          gg.fillRect(168, 323, X1() - 168 + 10, 4);
          gg.fillRect(168, 373, X1() - 168 + 10, 4);
        }
        // the ground of the garden
        gg.fillStyle = P.grass;
        gg.fillRect(X0() - 4, 396, X1() - X0() + 8, BH - 396 + 4);
        gg.fillStyle = P.grassD;
        for (let i = 0; i < 90; i++) {
          const x = X0() + r() * (X1() - X0());
          const y = 402 + r() * 196;
          const h = 3 + r() * 5;
          gg.beginPath();
          gg.moveTo(x - 2, y);
          gg.lineTo(x, y - h);
          gg.lineTo(x + 2, y);
          gg.closePath();
          gg.fill();
        }
        nightOver(gg);
        // the village's windows light up at night
        if (dark >= 4) {
          gg.fillStyle = '#f3c76a';
          for (const [x] of houses) {
            const y = ridgeY(x, 246, 16, 0.006, 0.017, 1.0) + 4;
            if (hash01(x, 3) < 0.7) gg.fillRect(x - 2, y - 6, 3, 3);
          }
          gg.fillRect(462, my - 10, 3, 4);
          gg.fillRect(470, my - 10, 3, 4);
        }

        // in front of the tree: the house, the česma and the bed
        landFront = landFront && landFront.c.width === Math.ceil(W * dpr) && landFront.c.height === Math.ceil(H * dpr) ? landFront : full();
        gg = landFront.g;
        setBase(gg);
        gg.clearRect(X0() - 10, Y0() - 10, X1() - X0() + 20, BH - Y0() + 20);
        paintHouse(gg, snow, r);
        paintCesma(gg, snow);
        paintBed(gg, snow);
        // a few flowers by the plastenik's door
        if (!snow) {
          for (let i = 0; i < 9; i++) {
            const x = 534 + r() * 26;
            const y = 524 + r() * 70;
            gg.strokeStyle = P.grassD;
            gg.lineWidth = 1.2;
            gg.beginPath();
            gg.moveTo(x, y + 6);
            gg.lineTo(x, y);
            gg.stroke();
            if (P.flowers.length) flower5(gg, x, y, 5, P.flowers[i % P.flowers.length], '#e8b830');
          }
        }
        nightOver(gg);
        paintTunnelOut(gg, snow);
        // light from the house window, painted as flat shapes
        if (dark >= 3) {
          gg.fillStyle = '#f3c76a';
          gg.fillRect(46, 226, 86, 92);
          gg.fillStyle = '#e0a94a';
          gg.fillRect(46, 226, 86, 10);
          gg.fillStyle = '#5a3d24';
          gg.fillRect(86, 226, 6, 92);
          gg.fillRect(46, 268, 86, 5);
          gg.globalAlpha = 0.13;
          gg.fillStyle = '#f3c76a';
          gg.beginPath();
          gg.moveTo(40, 520);
          gg.lineTo(150, 520);
          gg.lineTo(260, 600);
          gg.lineTo(40, 600);
          gg.closePath();
          gg.fill();
          gg.globalAlpha = 1;
        }
      }

      function paintHouse(gg, snow, r) {
        // the wall: plaster with a corner, a stone plinth, a patch of brick
        gg.fillStyle = '#efe5d3';
        gg.fillRect(X0() - 4, 130, 176 - X0() + 4, 396);
        gg.fillStyle = '#ddd0b8';
        gg.fillRect(158, 140, 16, 386);
        const patch = new Path2D();
        patch.moveTo(14, 418);
        patch.quadraticCurveTo(10, 396, 26, 392);
        patch.quadraticCurveTo(34, 376, 52, 384);
        patch.quadraticCurveTo(70, 380, 74, 398);
        patch.quadraticCurveTo(84, 412, 72, 424);
        patch.quadraticCurveTo(46, 432, 14, 418);
        gg.fillStyle = '#d9cbb2';
        gg.save();
        gg.translate(2, 2);
        gg.fill(patch);
        gg.restore();
        gg.fillStyle = '#c4c0b6';
        gg.fill(patch);
        gg.save();
        gg.clip(patch);
        for (let row = 0; row < 7; row++) {
          for (let x = (row % 2) * 9 - 9; x < 90; x += 18) {
            gg.fillStyle = (x + row * 7) % 3 ? '#b8674c' : '#a65a41';
            gg.fillRect(x + 1, 377 + row * 8, 16, 6);
          }
        }
        gg.restore();
        gg.fillStyle = '#a9a196';
        gg.fillRect(X0() - 4, 478, 180 - X0(), 48);
        gg.fillStyle = '#958d82';
        for (let i = 0; i < 9; i++) {
          gg.fillRect(-4 + i * 22 + (i % 2) * 6, 484 + (i % 2) * 16, 16, 12);
        }
        // the window, with a box of geraniums (muškatle)
        gg.fillStyle = '#6e4a2c';
        gg.fillRect(38, 218, 102, 108);
        gg.fillStyle = '#2f3d4a';
        gg.fillRect(46, 226, 86, 92);
        gg.fillStyle = '#44586a';
        gg.beginPath();
        gg.moveTo(46, 300);
        gg.lineTo(100, 226);
        gg.lineTo(122, 226);
        gg.lineTo(60, 318);
        gg.lineTo(46, 318);
        gg.closePath();
        gg.fill();
        gg.fillStyle = '#5a3d24';
        gg.fillRect(86, 226, 6, 92);
        gg.fillRect(46, 268, 86, 5);
        gg.fillStyle = '#8b6a48';
        gg.fillRect(32, 324, 114, 8);
        if (!snow && season !== 'autumn') {
          gg.fillStyle = '#9b5a34';
          gg.fillRect(38, 332, 102, 18);
          for (let i = 0; i < 7; i++) {
            const x = 44 + i * 15;
            leaf2(gg, x, 334, -2.4, 11, 4, '#4f8f3a', '#3a6f2e');
            leaf2(gg, x + 4, 334, -0.7, 11, 4, '#4f8f3a', '#3a6f2e');
            if (i % 2 === 0 || season === 'summer') {
              for (let j = 0; j < 4; j++) disc(gg, x + 2 + Math.cos(j * 1.6) * 4, 322 + Math.sin(j * 1.6) * 3, 3, j % 2 ? '#d8344a' : '#e8505e');
            }
          }
        } else {
          gg.fillStyle = '#9b5a34';
          gg.fillRect(38, 332, 102, 18);
          if (snow) {
            gg.fillStyle = '#f6f8fb';
            gg.fillRect(36, 328, 106, 5);
          }
        }
        // the roof: rows of red tiles (crijep) under a wooden eave
        const roof = new Path2D();
        roof.moveTo(X0() - 4, Y0() - 4);
        roof.lineTo(168, Y0() - 4);
        roof.lineTo(206, 150);
        roof.lineTo(X0() - 4, 128);
        roof.closePath();
        gg.fillStyle = '#94351f';
        gg.fill(roof);
        gg.save();
        gg.clip(roof);
        for (let row = 0; row < 8; row++) {
          const yb = 146 - row * 22;
          for (let x = X0() - 4 + (row % 2) * 9 - 18; x < 220; x += 18) {
            const yy = yb + (x / 206) * 6 - 4;
            gg.fillStyle = (x + row) % 3 < 1 ? '#c2503a' : '#b9472f';
            gg.beginPath();
            gg.moveTo(x, yy - 18);
            gg.lineTo(x, yy - 4);
            gg.quadraticCurveTo(x + 9, yy + 4, x + 18, yy - 4);
            gg.lineTo(x + 18, yy - 18);
            gg.closePath();
            gg.fill();
            gg.fillStyle = '#d4664c';
            gg.fillRect(x + 2, yy - 16, 3, 10);
          }
        }
        gg.restore();
        // the verge board up the roof's edge
        gg.strokeStyle = '#6e4a2c';
        gg.lineWidth = 7;
        gg.beginPath();
        gg.moveTo(170, Y0() - 6);
        gg.lineTo(207, 152);
        gg.stroke();
        if (snow) {
          gg.fillStyle = '#f4f7fa';
          gg.beginPath();
          gg.moveTo(X0() - 4, Y0() - 4);
          gg.lineTo(166, Y0() - 4);
          gg.lineTo(200, 138);
          gg.quadraticCurveTo(100, 128, X0() - 4, 112);
          gg.closePath();
          gg.fill();
          gg.fillStyle = '#d9e1ea';
          gg.fillRect(X0() - 4, 118, 204 - X0(), 4);
        }
        gg.fillStyle = '#6e4a2c';
        gg.beginPath();
        gg.moveTo(X0() - 4, 128);
        gg.lineTo(208, 152);
        gg.lineTo(208, 160);
        gg.lineTo(X0() - 4, 137);
        gg.closePath();
        gg.fill();
        gg.fillStyle = '#4f3420';
        for (let x = 12; x < 200; x += 34) gg.fillRect(x, 136 + (x / 206) * 22, 8, 7);
        // the chimney
        gg.fillStyle = '#b8674c';
        gg.fillRect(96, 46, 30, 60);
        gg.fillStyle = '#9e553d';
        gg.fillRect(118, 46, 8, 60);
        gg.fillStyle = '#6d6a66';
        gg.fillRect(92, 40, 38, 8);
        if (snow) {
          gg.fillStyle = '#f4f7fa';
          gg.fillRect(92, 36, 38, 5);
        }
        void r;
      }

      function paintCesma(gg, snow) {
        // a stone česma: an arched block, a pipe and a trough
        gg.fillStyle = '#b3ab9b';
        gg.beginPath();
        gg.moveTo(928, TROUGH_Y);
        gg.lineTo(928, 330);
        gg.arc(970, 330, 42, Math.PI, 0);
        gg.lineTo(1012, TROUGH_Y);
        gg.closePath();
        gg.fill();
        gg.fillStyle = '#cfc8ba';
        gg.beginPath();
        gg.moveTo(928, TROUGH_Y);
        gg.lineTo(928, 330);
        gg.arc(970, 330, 42, Math.PI, Math.PI * 1.62);
        gg.lineTo(990, 290);
        gg.lineTo(1000, TROUGH_Y);
        gg.closePath();
        gg.fill();
        gg.fillStyle = '#a49c8c';
        gg.beginPath();
        gg.moveTo(944, 420);
        gg.lineTo(944, 336);
        gg.arc(966, 336, 22, Math.PI, 0);
        gg.lineTo(988, 420);
        gg.closePath();
        gg.fill();
        gg.strokeStyle = '#8f8879';
        gg.lineWidth = 1.5;
        gg.beginPath();
        gg.moveTo(928, 380);
        gg.lineTo(944, 380);
        gg.moveTo(988, 360);
        gg.lineTo(1012, 360);
        gg.moveTo(930, 300);
        gg.lineTo(946, 316);
        gg.stroke();
        // a little rosette carved above the pipe
        flower5(gg, 966, 330, 9, '#bdb5a5', '#8f8879');
        // the pipe
        gg.fillStyle = '#5d6266';
        gg.fillRect(PIPE_X - 2, PIPE_Y - 6, 946 - PIPE_X, 7);
        gg.fillStyle = '#7b8186';
        gg.fillRect(PIPE_X - 2, PIPE_Y - 6, 946 - PIPE_X, 2);
        gg.fillStyle = '#4a4e52';
        gg.fillRect(PIPE_X - 4, PIPE_Y - 7, 4, 9);
        // the trough
        gg.fillStyle = '#9f9888';
        gg.fillRect(872, TROUGH_Y, 142, 34);
        gg.fillStyle = '#bfb8a9';
        gg.fillRect(868, TROUGH_Y - 6, 150, 8);
        gg.fillStyle = snow ? '#d3dfe8' : '#7fb0c8';
        gg.fillRect(874, TROUGH_Y - 3, 138, 3);
        if (snow) {
          gg.fillStyle = '#f4f7fa';
          gg.beginPath();
          gg.moveTo(928, 330);
          gg.arc(970, 330, 42, Math.PI, 0);
          gg.lineTo(1012, 336);
          gg.quadraticCurveTo(970, 300, 928, 336);
          gg.closePath();
          gg.fill();
          gg.fillRect(866, TROUGH_Y - 9, 154, 5);
        }
      }

      function paintBed(gg, snow) {
        // the back plank, the soil, the front planks with nails
        gg.fillStyle = '#6f4a2c';
        gg.fillRect(BED_X0 - 6, 436, BED_X1 - BED_X0 + 12, 8);
        gg.fillStyle = '#4b301d';
        gg.fillRect(BED_X0, 442, BED_X1 - BED_X0, 26);
        gg.fillStyle = '#8b5e3a';
        gg.fillRect(BED_X0 - 8, 466, BED_X1 - BED_X0 + 16, 42);
        gg.fillStyle = '#a87750';
        gg.fillRect(BED_X0 - 8, 462, BED_X1 - BED_X0 + 16, 7);
        gg.fillStyle = '#74492b';
        gg.fillRect(BED_X0 - 8, 486, BED_X1 - BED_X0 + 16, 2);
        for (let i = 0; i <= 6; i++) {
          const x = BED_X0 + i * SPOT_W;
          gg.fillStyle = '#6f4a2c';
          gg.fillRect(x - 4, 466, 8, 42);
          gg.fillStyle = '#3d3a36';
          gg.fillRect(x - 1, 474, 2, 2);
          gg.fillRect(x - 1, 496, 2, 2);
        }
        if (snow) {
          gg.fillStyle = '#f4f7fa';
          gg.beginPath();
          gg.moveTo(BED_X0 - 8, 468);
          gg.lineTo(BED_X0 - 8, 450);
          for (let x = BED_X0; x <= BED_X1 + 8; x += 20) gg.quadraticCurveTo(x - 10, 438 + Math.sin(x) * 3, x, 448);
          gg.lineTo(BED_X1 + 8, 468);
          gg.closePath();
          gg.fill();
          gg.fillStyle = '#dde5ee';
          gg.fillRect(BED_X0 - 8, 464, BED_X1 - BED_X0 + 16, 4);
        }
      }

      // ---------------------------------------------------- the plastenik --

      /** The plastenik in the front corner, as the garden sees it. */
      function paintTunnelOut(gg, snow) {
        const lit = dark >= 4; // a lamp is on inside: the plastic shines warm
        const T = tint;
        const ax = TUN_X0 + 46;
        const top = TUN_TOP;
        const bot = BH + 8;
        const x1 = X1() + 10;
        const warm = (c) => mix(c, NIGHT, tintA * 0.3);
        const base = snow ? '#d2dde5' : '#e2eae1';
        const pl = lit ? warm('#efd896') : T(base);
        const plD = lit ? warm('#dcc07a') : T(snow ? '#bccbd6' : '#ccd8cc');
        const plL = lit ? warm('#f6e6b4') : T(snow ? '#e4ebf0' : '#eef3ed');
        // the long side and the rounded end, one flat plastic
        gg.fillStyle = pl;
        gg.fillRect(ax, top, x1 - ax, bot - top);
        gg.beginPath();
        gg.ellipse(ax, bot, 46, bot - top, 0, Math.PI, TAU);
        gg.fill();
        gg.fillStyle = plD;
        gg.fillRect(ax, bot - 36, x1 - ax, 36);
        gg.fillStyle = plL;
        gg.fillRect(ax, top + 10, x1 - ax, 7);
        // what grows inside shows through as soft flat shapes
        const leafy = lit ? warm('#a3a65e') : T(mix('#5f9a3c', base, 0.42));
        const leafyD = lit ? warm('#8b8f4c') : T(mix('#3f7d2c', base, 0.42));
        S.tunnel.forEach((P, i) => {
          if (!P.kind || P.dead || P.g < 0.035) return;
          const px = ax + 70 + i * 60;
          if (px > x1 - 24) return;
          const h = 8 + 40 * P.g;
          const w = 8 + 10 * P.g;
          gg.fillStyle = leafyD;
          gg.beginPath();
          gg.ellipse(px - w * 0.4, bot - 26 - h * 0.4, w * 0.7, h * 0.45, -0.3, 0, TAU);
          gg.fill();
          gg.beginPath();
          gg.ellipse(px + w * 0.45, bot - 26 - h * 0.35, w * 0.65, h * 0.4, 0.3, 0, TAU);
          gg.fill();
          gg.fillStyle = leafy;
          gg.beginPath();
          gg.ellipse(px, bot - 28 - h * 0.5, w * 0.6, h * 0.5, 0, 0, TAU);
          gg.fill();
        });
        // the hoops and the ridge
        gg.strokeStyle = T(snow ? '#8193a0' : '#98a3a8');
        gg.lineWidth = 3;
        for (let x = ax + 64; x < x1; x += 64) {
          gg.beginPath();
          gg.moveTo(x, bot);
          gg.quadraticCurveTo(x - 7, top + (bot - top) * 0.4, x - 2, top);
          gg.stroke();
        }
        gg.beginPath();
        gg.moveTo(ax, top + 1.5);
        gg.lineTo(x1, top + 1.5);
        gg.stroke();
        gg.beginPath();
        gg.ellipse(ax, bot, 46, bot - top, 0, Math.PI, TAU);
        gg.stroke();
        // a board along the ground
        gg.fillStyle = T('#8a6440');
        gg.fillRect(ax, bot - 14, x1 - ax, 14);
        gg.fillStyle = T('#a07c52');
        gg.fillRect(ax, bot - 14, x1 - ax, 3);
        // the door in the end, with a little window
        gg.fillStyle = T('#7a5534');
        gg.fillRect(ax - 18, bot - 86, 36, 86);
        gg.fillStyle = T('#a5835d');
        gg.fillRect(ax - 14, bot - 82, 28, 82);
        gg.fillStyle = T('#8e6c48');
        gg.fillRect(ax - 14, bot - 50, 28, 3);
        gg.fillStyle = lit ? '#f6dc8a' : T('#dfe8e4');
        gg.fillRect(ax - 9, bot - 76, 18, 20);
        disc(gg, ax + 9, bot - 40, 2, T('#4a4e52'));
        // its name on a little board
        gg.fillStyle = T('#e9dcc0');
        rrect(gg, ax + 66, top + 22, 86, 20, 3);
        gg.fill();
        gg.fillStyle = T('#4a3626');
        gg.font = `600 11.5px ${FONT}`;
        gg.textAlign = 'center';
        gg.textBaseline = 'middle';
        gg.fillText('Plastenik', ax + 109, top + 32.5);
        if (snow) {
          gg.fillStyle = T('#f6f8fb');
          gg.beginPath();
          gg.moveTo(ax - 32, top + 34);
          gg.quadraticCurveTo(ax - 24, top - 4, ax, top - 5);
          for (let x = ax; x < x1; x += 26) gg.quadraticCurveTo(x + 13, top - 10 - (x % 3), x + 26, top - 5);
          gg.lineTo(x1 + 26, top + 5);
          gg.lineTo(ax, top + 5);
          gg.quadraticCurveTo(ax - 20, top + 8, ax - 32, top + 34);
          gg.closePath();
          gg.fill();
        }
      }

      /** Inside the plastenik: hoops overhead, the far door, a shelf, the barrel. */
      function paintInside() {
        const gg = midC.g;
        gg.setTransform(1, 0, 0, 1, 0, 0);
        gg.clearRect(0, 0, midC.c.width, midC.c.height);
        setBase(gg);
        const snowOut = season === 'winter';
        const VX = 512;
        const VY = 300;
        const pl = snowOut ? '#e4eaef' : '#e1e9df';
        const plD = mix(pl, '#9fb2b3', 0.3);
        gg.fillStyle = pl;
        gg.fillRect(X0() - 4, Y0() - 4, X1() - X0() + 8, BH - Y0() + 8);
        // the plastic between the hoops, every other panel a shade darker
        const F = [1, 1.28, 1.66, 2.18, 2.9, 3.9, 5.4];
        const hoop = (f) => ({ cy: VY + 132 * f, r: 172 * f });
        for (let k = 0; k < F.length - 1; k += 2) {
          const a = hoop(F[k]);
          const b = hoop(F[k + 1]);
          gg.fillStyle = plD;
          gg.beginPath();
          gg.arc(VX, b.cy, b.r, Math.PI, TAU);
          gg.lineTo(VX + a.r, a.cy);
          gg.arc(VX, a.cy, a.r, TAU, Math.PI, true);
          gg.closePath();
          gg.fill();
        }
        // the far end: a lighter wall and an open door onto the garden
        const far = hoop(1);
        gg.fillStyle = mix(pl, '#ffffff', 0.4);
        gg.beginPath();
        gg.arc(VX, far.cy, far.r, Math.PI, TAU);
        gg.closePath();
        gg.fill();
        const out = sun.alt > -4;
        gg.fillStyle = out ? (snowOut ? '#c9d6e4' : '#b9d6ea') : '#1d2a4c';
        gg.fillRect(VX - 30, far.cy - 92, 60, 92);
        gg.fillStyle = snowOut ? '#dfe6ee' : '#a88a67';
        for (let x = VX - 30; x < VX + 30; x += 8) gg.fillRect(x, far.cy - 50, 5, 18);
        gg.fillStyle = snowOut ? '#f1f4f8' : season === 'autumn' ? '#a6a15c' : '#86b65a';
        gg.fillRect(VX - 30, far.cy - 34, 60, 34);
        gg.fillStyle = '#8b6a48';
        gg.fillRect(VX - 36, far.cy - 98, 72, 6);
        gg.fillRect(VX - 36, far.cy - 98, 6, 98);
        gg.fillRect(VX + 30, far.cy - 98, 6, 98);
        gg.fillStyle = '#a5835d';
        gg.beginPath();
        gg.moveTo(VX + 36, far.cy - 98);
        gg.lineTo(VX + 60, far.cy - 92);
        gg.lineTo(VX + 60, far.cy + 4);
        gg.lineTo(VX + 36, far.cy);
        gg.closePath();
        gg.fill();
        // the floor: soil, and a path of boards to the door
        const yb = BH + 12;
        const k = far.r / (far.cy - VY);
        gg.fillStyle = '#6b4a30';
        gg.beginPath();
        gg.moveTo(VX - far.r, far.cy);
        gg.lineTo(VX + far.r, far.cy);
        gg.lineTo(VX + far.r + (yb - far.cy) * k, yb);
        gg.lineTo(VX - far.r - (yb - far.cy) * k, yb);
        gg.closePath();
        gg.fill();
        const pw = (y) => (30 * (y - VY)) / (far.cy - VY);
        gg.fillStyle = '#a07c52';
        gg.beginPath();
        gg.moveTo(VX - 30, far.cy);
        gg.lineTo(VX + 30, far.cy);
        gg.lineTo(VX + pw(yb), yb);
        gg.lineTo(VX - pw(yb), yb);
        gg.closePath();
        gg.fill();
        gg.fillStyle = '#86653f';
        for (const f of [1.1, 1.26, 1.46, 1.72, 2.05, 2.5]) {
          const y = VY + 132 * f;
          gg.fillRect(VX - pw(y), y, pw(y) * 2, 2);
        }
        // the hoops and the ridge pole
        gg.strokeStyle = '#a2adb2';
        for (const f of F) {
          const h = hoop(f);
          gg.lineWidth = 1.4 + f * 1.1;
          gg.beginPath();
          gg.arc(VX, h.cy, h.r, Math.PI, TAU);
          gg.stroke();
        }
        gg.lineWidth = 4;
        gg.beginPath();
        gg.moveTo(VX, VY - 40);
        gg.lineTo(VX, Y0() - 4);
        gg.stroke();
        // a shelf on the left with seedling trays and clay pots
        gg.fillStyle = '#8b6a48';
        gg.fillRect(196, 372, 152, 7);
        gg.fillRect(204, 379, 5, 52);
        gg.fillRect(336, 379, 5, 52);
        gg.fillStyle = '#2f3134';
        gg.fillRect(204, 361, 60, 11);
        gg.fillRect(270, 363, 32, 9);
        for (let x = 208; x < 262; x += 7) {
          leaf2(gg, x, 362, -2.3, 5, 2, '#6aa84a', '#4f8a3a');
          leaf2(gg, x, 362, -0.8, 5, 2, '#6aa84a', '#4f8a3a');
        }
        for (const [x, w] of [[314, 18], [334, 12]]) {
          gg.fillStyle = '#b8643c';
          gg.beginPath();
          gg.moveTo(x - w / 2, 356);
          gg.lineTo(x + w / 2, 356);
          gg.lineTo(x + w * 0.36, 372);
          gg.lineTo(x - w * 0.36, 372);
          gg.closePath();
          gg.fill();
          gg.fillStyle = '#c87650';
          gg.fillRect(x - w / 2 - 1, 354, w + 2, 4);
        }
        // a plait of garlic on the left, a string of dried red peppers on the right
        const hang = hoop(1.66);
        for (const side of [-1, 1]) {
          const ang = side < 0 ? -2.0 : -1.14;
          const hx = VX + hang.r * Math.cos(ang);
          const hy = hang.cy + hang.r * Math.sin(ang);
          gg.strokeStyle = '#8a7a5a';
          gg.lineWidth = 1.5;
          gg.beginPath();
          gg.moveTo(hx, hy);
          gg.lineTo(hx, hy + 78);
          gg.stroke();
          for (let j = 0; j < 7; j++) {
            const y = hy + 10 + j * 10;
            const dx = j % 2 ? 4 : -4;
            if (side < 0) {
              disc(gg, hx + dx, y, 5.5, '#f1ece2');
              gg.fillStyle = '#c9a3c0';
              gg.fillRect(hx + dx - 0.5, y - 5, 1, 9);
            } else {
              gg.fillStyle = j % 3 ? '#b8281e' : '#a02418';
              gg.beginPath();
              gg.ellipse(hx + dx, y + 3, 3, 9, dx * 0.06, 0, TAU);
              gg.fill();
              gg.fillStyle = '#3f6e2c';
              gg.fillRect(hx + dx - 1, y - 7, 2, 4);
            }
          }
        }
        // a coiled hose on a hook
        gg.strokeStyle = '#3f8a40';
        gg.lineWidth = 4;
        for (let j = 0; j < 3; j++) {
          gg.beginPath();
          gg.ellipse(836, 300 + j * 3, 20 - j * 2, 25 - j * 2, 0, 0, TAU);
          gg.stroke();
        }
        gg.fillStyle = '#5d6266';
        gg.fillRect(832, 268, 8, 6);
        // a thermometer: warm inside whatever it is outside
        const inT = Math.round(Math.max(5, T_OUT[month] + (sun.alt > 0 ? 13 : 7)));
        gg.fillStyle = '#f2efe8';
        rrect(gg, 182, 226, 18, 72, 4);
        gg.fill();
        gg.fillStyle = '#d8d8d8';
        gg.fillRect(189, 234, 4, 50);
        gg.fillStyle = '#d0392b';
        const mh = clamp((inT + 10) / 50, 0.05, 1) * 46;
        gg.fillRect(189, 284 - mh, 4, mh);
        disc(gg, 191, 288, 5, '#d0392b');
        gg.fillStyle = '#3b2d1f';
        gg.font = `600 12px ${FONT}`;
        gg.textAlign = 'left';
        gg.textBaseline = 'middle';
        gg.fillText(`+${inT}°`, 206, 242);
        // the lamp hanging from the ridge
        gg.fillStyle = '#3a3a3a';
        gg.fillRect(511, 198, 2, 42);
        gg.fillStyle = '#3f5a4a';
        gg.beginPath();
        gg.moveTo(500, 240);
        gg.lineTo(524, 240);
        gg.lineTo(536, 254);
        gg.lineTo(488, 254);
        gg.closePath();
        gg.fill();
        disc(gg, 512, 256, 5, '#e9e4d6');
        // the water barrel with its tap, and a zinc tub under it
        gg.fillStyle = '#3f6fa8';
        rrect(gg, 928, 292, 84, 156, 10);
        gg.fill();
        gg.fillStyle = '#35609a';
        gg.fillRect(992, 296, 14, 148);
        gg.fillStyle = '#4b7cb6';
        gg.fillRect(928, 330, 84, 5);
        gg.fillRect(928, 404, 84, 5);
        gg.fillStyle = '#2f5689';
        rrect(gg, 924, 286, 92, 12, 4);
        gg.fill();
        gg.fillStyle = '#5d6266';
        gg.fillRect(PIPE_X - 2, PIPE_Y - 6, 930 - PIPE_X, 7);
        gg.fillStyle = '#7b8186';
        gg.fillRect(PIPE_X - 2, PIPE_Y - 6, 930 - PIPE_X, 2);
        gg.fillStyle = '#4a4e52';
        gg.fillRect(PIPE_X - 4, PIPE_Y - 7, 4, 9);
        gg.fillStyle = '#c0392b';
        gg.fillRect(PIPE_X + 4, PIPE_Y - 15, 10, 4);
        gg.fillRect(PIPE_X + 8, PIPE_Y - 15, 2, 9);
        gg.fillStyle = '#93a5ad';
        gg.fillRect(872, TROUGH_Y, 142, 34);
        gg.fillStyle = '#7d9099';
        gg.fillRect(872, TROUGH_Y + 14, 142, 2);
        gg.fillStyle = '#b9c8cf';
        gg.fillRect(868, TROUGH_Y - 6, 150, 8);
        gg.fillStyle = '#7fb0c8';
        gg.fillRect(874, TROUGH_Y - 3, 138, 3);
        // the bed, the same as outside
        paintBed(gg, false);
        // the way back out
        gg.fillStyle = '#6f4a2c';
        gg.fillRect(944, 540, 7, 70);
        gg.fillStyle = '#8a5f38';
        rrect(gg, 886, 522, 124, 38, 6);
        gg.fill();
        gg.fillStyle = '#c99d6d';
        rrect(gg, 889, 525, 118, 32, 4);
        gg.fill();
        gg.fillStyle = '#3b2d1f';
        gg.font = `600 14px ${FONT}`;
        gg.textAlign = 'center';
        gg.fillText('U baštu', 936, 541.5);
        gg.beginPath();
        gg.moveTo(986, 534);
        gg.lineTo(997, 541);
        gg.lineTo(986, 548);
        gg.closePath();
        gg.fill();
        nightOver(gg);
        if (dark >= 4) {
          // the lamp is on: its light, a flat warm shape on the floor and the bed
          disc(gg, 512, 256, 5, '#fff1b8');
          gg.globalAlpha = 0.08;
          gg.fillStyle = '#f6dc8a';
          gg.beginPath();
          gg.moveTo(494, 254);
          gg.lineTo(530, 254);
          gg.lineTo(660, 440);
          gg.lineTo(364, 440);
          gg.closePath();
          gg.fill();
          gg.globalAlpha = 1;
        }
      }

      // --------------------------------------------------------- the tree --

      function paintTree() {
        const v = treeVariant(date);
        treeC = treeC && treeC.c.width === Math.ceil(W * dpr) && treeC.c.height === Math.ceil(H * dpr) ? treeC : full();
        const gg = treeC.g;
        setBase(gg);
        gg.clearRect(X0() - 10, Y0() - 10, X1() - X0() + 20, BH - Y0() + 20);
        gg.save();
        gg.translate(TREE_X, TREE_Y);
        const r = rng(23);
        gg.lineCap = 'round';
        gg.strokeStyle = '#4f3628';
        for (const [x1, y1, x2, y2, w] of tree.segs) {
          gg.lineWidth = w;
          gg.beginPath();
          gg.moveTo(x1, y1);
          gg.lineTo(x2, y2);
          gg.stroke();
        }
        gg.strokeStyle = '#6d4c3b';
        for (const [x1, y1, x2, y2, w] of tree.segs) {
          gg.lineWidth = w * 0.55;
          gg.beginPath();
          gg.moveTo(x1 - w * 0.14, y1);
          gg.lineTo(x2 - w * 0.14, y2);
          gg.stroke();
        }
        // roots flaring into the ground
        gg.fillStyle = '#4f3628';
        gg.beginPath();
        gg.moveTo(-22, 4);
        gg.quadraticCurveTo(-10, -6, -10, -30);
        gg.lineTo(10, -30);
        gg.quadraticCurveTo(10, -6, 24, 4);
        gg.closePath();
        gg.fill();
        gg.strokeStyle = '#86634d';
        gg.lineWidth = 1.4;
        gg.beginPath();
        for (let i = 0; i < 6; i++) {
          const y = -10 - i * 13;
          gg.moveTo(-4, y);
          gg.quadraticCurveTo(-1, y - 4, -5, y - 9);
        }
        gg.stroke();
        if (v === 'snow') {
          gg.strokeStyle = '#f4f7fa';
          for (const [x1, y1, x2, y2, w] of tree.segs) {
            if (Math.abs(x2 - x1) < Math.abs(y2 - y1) * 0.4) continue;
            gg.lineWidth = Math.max(1.6, w * 0.4);
            gg.beginPath();
            gg.moveTo(x1, y1 - w * 0.45);
            gg.lineTo(x2, y2 - w * 0.45);
            gg.stroke();
          }
        }
        const leafy = { green: 13, turning: 13, autumn: 9, late: 2, blossom: 4, bare: 0, snow: 0 }[v];
        // the crown's mass first: flat blobs in the darkest tone of the season
        const mass = { green: '#36652c', turning: '#4a6a2c', autumn: '#9a5a26', blossom: '#e9dfe0' }[v];
        if (mass) {
          gg.fillStyle = mass;
          for (const [tx, ty] of tree.tips) {
            gg.beginPath();
            gg.arc(tx, ty + 2, v === 'autumn' ? 11 : v === 'blossom' ? 9 : 16, 0, TAU);
            gg.fill();
          }
        }
        const palette =
          v === 'green'
            ? [['#4e8a3c', '#3b6e30'], ['#5f9a45', '#467d34'], ['#3f7a35', '#2f6028']]
            : v === 'turning'
              ? [['#4e8a3c', '#3b6e30'], ['#8d9a3a', '#6f7d2e'], ['#d3a234', '#b08425'], ['#5f9a45', '#467d34']]
              : v === 'blossom'
                ? [['#8fc46a', '#6ea64e']]
                : [['#d9a531', '#b8871f'], ['#c9702e', '#a85a22'], ['#a8452a', '#86361f'], ['#b9a23a', '#94812a']];
        const spots = tree.tips.concat(tree.forks.map((f) => [f[0], f[1]]));
        for (const [tx, ty] of spots) {
          for (let i = 0; i < leafy; i++) {
            const x = tx + (r() - 0.5) * 34;
            const y = ty + (r() - 0.5) * 28;
            const pc = palette[Math.floor(r() * palette.length)];
            leaf2(gg, x, y, r() * TAU, 10 + r() * 5, 3.8, pc[0], pc[1]);
          }
        }
        if (v === 'blossom') {
          for (const [tx, ty] of spots) {
            for (let i = 0; i < 6; i++) flower5(gg, tx + (r() - 0.5) * 28, ty + (r() - 0.5) * 22, 6 + r() * 2, r() < 0.3 ? '#f6e1e6' : '#fbf8f4', '#e3b44a');
          }
        }
        if (v === 'bare') {
          for (const [tx, ty] of tree.tips) disc(gg, tx, ty, 2.2, '#8d5f4a');
        }
        if (feederSeason(month)) {
          const [fx, fy] = tree.feeder;
          gg.strokeStyle = '#d8ccae';
          gg.lineWidth = 1.2;
          gg.beginPath();
          gg.moveTo(fx, fy);
          gg.lineTo(fx, fy + 22);
          gg.stroke();
          // a little wooden feeder house
          gg.fillStyle = '#7a5130';
          gg.fillRect(fx - 20, fy + 44, 40, 6);
          gg.fillRect(fx - 17, fy + 30, 3, 15);
          gg.fillRect(fx + 14, fy + 30, 3, 15);
          gg.fillStyle = '#a5482f';
          gg.beginPath();
          gg.moveTo(fx - 26, fy + 32);
          gg.lineTo(fx, fy + 20);
          gg.lineTo(fx + 26, fy + 32);
          gg.lineTo(fx + 26, fy + 35);
          gg.lineTo(fx - 26, fy + 35);
          gg.closePath();
          gg.fill();
          gg.fillStyle = '#8a3925';
          gg.fillRect(fx, fy + 20, 26, 15);
          gg.fillStyle = '#a5482f';
          gg.beginPath();
          gg.moveTo(fx - 26, fy + 32);
          gg.lineTo(fx, fy + 20);
          gg.lineTo(fx + 26, fy + 32);
          gg.closePath();
          gg.fill();
          if (v === 'snow') {
            gg.fillStyle = '#f4f7fa';
            gg.beginPath();
            gg.moveTo(fx - 26, fy + 31);
            gg.lineTo(fx, fy + 18);
            gg.lineTo(fx + 26, fy + 31);
            gg.quadraticCurveTo(fx, fy + 24, fx - 26, fy + 31);
            gg.fill();
          }
        }
        gg.restore();
        nightOver(gg);
      }

      let plumsKey = '';
      function plumKey() {
        const ps = plumState(date);
        if (!ps) return 'none';
        const picked = S.plums.year === date.getFullYear() ? S.plums.picked.join(',') : '';
        return `${Math.round(ps.size * 10)}|${Math.round(ps.colour * 12)}|${picked}|${dark}`;
      }
      function plumPicked(i) {
        return S.plums.year === date.getFullYear() && S.plums.picked.includes(i);
      }
      function paintPlums(gg) {
        const ps = plumState(date);
        if (!ps) return;
        // the plums take the night like the rest of the tree
        const body = tint(mix3('#8db24a', '#8a6a6e', '#4b2a5c', ps.colour));
        const shade = tint(mix3('#6f9638', '#6a4a5a', '#3a1f48', ps.colour));
        const bloom = tint(mix('#a9c96a', '#7a6a9e', ps.colour));
        for (let i = 0; i < tree.plums.length; i++) {
          if (plumPicked(i)) continue;
          const [px, py] = tree.plums[i];
          const x = TREE_X + px;
          const y = TREE_Y + py;
          const rx = 6.2 * ps.size;
          const ry = 7.6 * ps.size;
          gg.strokeStyle = tint('#5a3d2a');
          gg.lineWidth = 1.2;
          gg.beginPath();
          gg.moveTo(x, y - ry - 4);
          gg.lineTo(x, y - ry + 1);
          gg.stroke();
          gg.fillStyle = body;
          gg.beginPath();
          gg.ellipse(x, y, rx, ry, 0.12, 0, TAU);
          gg.fill();
          gg.fillStyle = shade;
          gg.beginPath();
          gg.ellipse(x, y, rx, ry, 0.12, -0.3, Math.PI * 0.7);
          gg.closePath();
          gg.fill();
          gg.fillStyle = bloom;
          gg.beginPath();
          gg.ellipse(x - rx * 0.35, y - ry * 0.25, rx * 0.25, ry * 0.4, 0.12, 0, TAU);
          gg.fill();
        }
      }

      function composeMid() {
        if (view === 'in') return; // inside, paintInside fills midC itself
        const gg = midC.g;
        gg.setTransform(1, 0, 0, 1, 0, 0);
        gg.clearRect(0, 0, midC.c.width, midC.c.height);
        gg.drawImage(landBack.c, 0, 0);
        gg.drawImage(treeC.c, 0, 0);
        setBase(gg);
        if (plumState(date)) {
          gg.save();
          paintPlums(gg);
          gg.restore();
        }
        gg.setTransform(1, 0, 0, 1, 0, 0);
        gg.drawImage(landFront.c, 0, 0);
      }

      // ------------------------------------------------------ the can art --

      function paintCan() {
        canC = sprite(150, 90);
        const gg = canC.g;
        gg.translate(92, 16);
        const zinc = '#9fb1b9';
        const zincD = '#7d9099';
        const zincL = '#c6d4da';
        const rim = '#5f727b';
        // spout, behind the body
        gg.fillStyle = zincD;
        gg.beginPath();
        gg.moveTo(-24, 56);
        gg.lineTo(-72, 14);
        gg.lineTo(-67, 9);
        gg.lineTo(-24, 42);
        gg.closePath();
        gg.fill();
        gg.fillStyle = zinc;
        gg.beginPath();
        gg.moveTo(-24, 50);
        gg.lineTo(-70, 12);
        gg.lineTo(-67, 9);
        gg.lineTo(-24, 42);
        gg.closePath();
        gg.fill();
        // the rose
        gg.save();
        gg.translate(-72, 10);
        gg.rotate(-2.47 + Math.PI / 2);
        gg.fillStyle = rim;
        gg.beginPath();
        gg.moveTo(-3.5, 6);
        gg.lineTo(-8, -6);
        gg.lineTo(8, -6);
        gg.lineTo(3.5, 6);
        gg.closePath();
        gg.fill();
        gg.fillStyle = '#c9a24a';
        gg.fillRect(-8.5, -8, 17, 3);
        gg.restore();
        // the body
        gg.fillStyle = zinc;
        gg.beginPath();
        gg.moveTo(-30, 14);
        gg.lineTo(30, 14);
        gg.lineTo(28, 62);
        gg.quadraticCurveTo(0, 66, -28, 62);
        gg.closePath();
        gg.fill();
        gg.fillStyle = zincL;
        gg.fillRect(-22, 16, 9, 44);
        gg.fillStyle = zincD;
        gg.fillRect(16, 15, 12, 46);
        gg.fillStyle = rim;
        gg.fillRect(-31, 12, 62, 4);
        gg.fillRect(-30, 34, 60, 3);
        gg.fillRect(-29, 58, 58, 4);
        gg.fillStyle = '#3d4b52';
        gg.beginPath();
        gg.ellipse(14, 13, 11, 2.6, 0, 0, TAU);
        gg.fill();
        // the handles
        gg.strokeStyle = rim;
        gg.lineWidth = 5;
        gg.lineCap = 'round';
        gg.beginPath();
        gg.moveTo(-20, 14);
        gg.quadraticCurveTo(-4, -14, 18, 12);
        gg.stroke();
        gg.beginPath();
        gg.moveTo(29, 20);
        gg.quadraticCurveTo(48, 30, 29, 52);
        gg.stroke();
        nightOver(gg, 150, 90);
      }

      // ------------------------------------------------- the tray and basket --

      let sel = null;
      let pressed = -1;
      const total = () => HARVEST_ORDER.reduce((n, k) => n + (S.harvest[k] || 0), 0);
      const packetX = (i) => TRAY_X + 10 + i * PACKET_GAP;
      const PILE = [[-30, -6], [-12, -10], [8, -10], [27, -5], [-21, -16], [0, -19], [19, -15], [-8, -25], [11, -24], [-30, -14], [31, -12], [1, -31], [-18, -28], [20, -27]];

      function paintUI() {
        if (!uiC) uiC = sprite(BW, 120);
        const gg = uiC.g;
        gg.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
        gg.clearRect(0, 0, BW, 120);
        gg.save();
        gg.translate(0, -480);
        // the tray, packets standing in it
        gg.fillStyle = '#7a5232';
        gg.fillRect(TRAY_X, TRAY_Y + 28, 6 * PACKET_GAP + 12, 46);
        for (let i = 0; i < 6; i++) {
          const k = packs()[i];
          const x = packetX(i);
          const lift = sel === k ? 26 : pressed === i ? 6 : 0;
          const y = TRAY_Y - 6 - lift;
          gg.fillStyle = sel === k ? '#3b2d1f' : '#c9b48f';
          rrect(gg, x - 2, y - 2, PACKET_W + 4, 70, 4);
          gg.fill();
          gg.fillStyle = KINDS[k].paper;
          rrect(gg, x, y, PACKET_W, 66, 3);
          gg.fill();
          gg.fillStyle = 'rgba(0,0,0,0.08)';
          gg.beginPath();
          for (let j = 0; j < 9; j++) {
            gg.moveTo(x + j * 6, y);
            gg.lineTo(x + j * 6 + 3, y + 4);
            gg.lineTo(x + j * 6 + 6, y);
          }
          gg.fill();
          paintIcon(gg, k, x + PACKET_W / 2, y + 22, 13);
          gg.fillStyle = '#4a3626';
          gg.font = `600 9.5px ${FONT}`;
          gg.textAlign = 'center';
          gg.textBaseline = 'middle';
          fitText(gg, KINDS[k].name, x + PACKET_W / 2, y + 47, PACKET_W - 5);
        }
        gg.fillStyle = '#946740';
        gg.fillRect(TRAY_X - 4, TRAY_Y + 34, 6 * PACKET_GAP + 20, 40);
        gg.fillStyle = '#a97a4f';
        gg.fillRect(TRAY_X - 4, TRAY_Y + 34, 6 * PACKET_GAP + 20, 5);
        gg.fillStyle = '#7a5232';
        gg.fillRect(TRAY_X - 4, TRAY_Y + 54, 6 * PACKET_GAP + 20, 2);
        // the basket: back rim, the pile, the woven front
        const bx = BASKET_X;
        const by = BASKET_Y;
        gg.strokeStyle = '#8a5f34';
        gg.lineWidth = 6;
        gg.lineCap = 'round';
        gg.beginPath();
        gg.moveTo(bx - 44, by - 6);
        gg.bezierCurveTo(bx - 40, by - 70, bx + 40, by - 70, bx + 44, by - 6);
        gg.stroke();
        gg.strokeStyle = '#b5834e';
        gg.lineWidth = 2.5;
        gg.stroke();
        gg.fillStyle = '#6e4a28';
        gg.beginPath();
        gg.ellipse(bx, by - 4, 48, 10, 0, 0, TAU);
        gg.fill();
        for (let i = 0; i < S.pile.length && i < PILE.length; i++) paintIcon(gg, S.pile[S.pile.length - 1 - i], bx + PILE[i][0], by + PILE[i][1], 9);
        gg.fillStyle = '#b5834e';
        gg.beginPath();
        gg.moveTo(bx - 50, by - 4);
        gg.lineTo(bx + 50, by - 4);
        gg.lineTo(bx + 40, by + 36);
        gg.quadraticCurveTo(bx, by + 42, bx - 40, by + 36);
        gg.closePath();
        gg.fill();
        gg.strokeStyle = '#94683b';
        gg.lineWidth = 2;
        gg.beginPath();
        for (let y = by + 6; y < by + 36; y += 8) {
          gg.moveTo(bx - 48 + (y - by) * 0.24, y);
          gg.lineTo(bx + 48 - (y - by) * 0.24, y);
        }
        for (let x = -40; x <= 40; x += 10) {
          gg.moveTo(bx + x, by - 2);
          gg.lineTo(bx + x * 0.82, by + 38);
        }
        gg.stroke();
        gg.fillStyle = '#9c6c3e';
        gg.fillRect(bx - 51, by - 7, 102, 6);
        // the count on a little tag
        const n = total();
        gg.font = `600 13px ${FONT}`;
        const tw = Math.max(26, gg.measureText(String(n)).width + 14);
        gg.fillStyle = '#f4ead2';
        rrect(gg, bx + 34, by + 8, tw, 20, 4);
        gg.fill();
        gg.fillStyle = '#3b2d1f';
        gg.textAlign = 'center';
        gg.textBaseline = 'middle';
        gg.fillText(String(n), bx + 34 + tw / 2, by + 18.5);
        gg.restore();
        nightOver(gg, BW, 120, 0.5);
      }

      // ---------------------------------------- the sign, needs and cards --

      const SIGN_X = 8;
      const SIGN_Y = 156;
      const SIGN_W = 164;
      const SIGN_H = 60;
      const FRUITS = new Set(['tomato', 'pepper', 'cucumber', 'strawberry', 'sunflower']);
      const plain = (c) => c;

      /** What the garden needs now: for the sign, its card and tests. */
      function needs() {
        const n = { waterIn: [], waterOut: [], weeds: 0, snails: 0, feeder: false, dead: 0, sowIn: false, sowOut: false };
        const look = (p, list) => {
          n.weeds += weedCount(p.weeds);
          if (p.snail) n.snails++;
          if (!p.kind) return;
          if (p.dead || p.frost) n.dead++;
          else if (p.water < 0.15 && !list.includes(p.kind)) list.push(p.kind);
        };
        for (const p of S.tunnel) look(p, n.waterIn);
        n.sowIn = GROW[month] < 0.5 && S.tunnel.every((p) => !p.kind);
        if (!isWinter(month)) {
          for (const p of S.spots) look(p, n.waterOut);
          n.sowOut = GROW[month] >= 0.3 && S.spots.every((p) => !p.kind);
        }
        n.feeder = feederSeason(month) && S.feeder < 0.08;
        return n;
      }
      const needSig = (n) => [n.waterIn.length, n.waterOut.length, n.weeds, n.snails, +n.feeder, n.dead, +n.sowIn, +n.sowOut].join('');

      function drawSnail(gg, x, y, k, col) {
        gg.fillStyle = col('#c9b48a');
        gg.beginPath();
        gg.moveTo(x - 12 * k, y + 3 * k);
        gg.quadraticCurveTo(x - 4 * k, y - 1 * k, x + 10 * k, y);
        gg.lineTo(x + 12 * k, y - 6 * k);
        gg.quadraticCurveTo(x + 16 * k, y - 7 * k, x + 15 * k, y + 3 * k);
        gg.closePath();
        gg.fill();
        gg.strokeStyle = col('#a8946c');
        gg.lineWidth = 1.2 * k;
        gg.beginPath();
        gg.moveTo(x + 12.5 * k, y - 5 * k);
        gg.lineTo(x + 14 * k, y - 11 * k);
        gg.moveTo(x + 13.5 * k, y - 5 * k);
        gg.lineTo(x + 17.5 * k, y - 10 * k);
        gg.stroke();
        disc(gg, x - 2 * k, y - 5 * k, 7.5 * k, col('#9a5e36'));
        disc(gg, x - 1.2 * k, y - 5.6 * k, 5 * k, col('#c07a44'));
        disc(gg, x - 0.6 * k, y - 6.2 * k, 2.3 * k, col('#9a5e36'));
      }

      /** Small flat pictures for what the garden needs. */
      function needIcon(gg, type, x, y, r) {
        if (type === 'water') {
          gg.fillStyle = '#4f9ad6';
          gg.beginPath();
          gg.moveTo(x, y - r * 1.1);
          gg.quadraticCurveTo(x + r * 0.95, y + r * 0.1, x + r * 0.62, y + r * 0.55);
          gg.arc(x, y + r * 0.3, r * 0.68, 0.4, Math.PI - 0.4);
          gg.quadraticCurveTo(x - r * 0.95, y + r * 0.1, x, y - r * 1.1);
          gg.fill();
          disc(gg, x - r * 0.25, y + r * 0.2, r * 0.18, '#bfe0f6');
        } else if (type === 'weed') {
          for (let k = 0; k < 4; k++) leaf2(gg, x, y + r * 0.7, -Math.PI / 2 + (k - 1.5) * 0.7, r * 1.1, r * 0.32, '#7aa947', '#557f30');
          disc(gg, x, y - r * 0.45, r * 0.42, '#f2c230');
        } else if (type === 'snail') {
          drawSnail(gg, x - r * 0.1, y + r * 0.45, r / 11, plain);
        } else if (type === 'feeder') {
          disc(gg, x - r * 0.1, y + r * 0.1, r * 0.72, '#7a5a3a');
          disc(gg, x + r * 0.45, y - r * 0.4, r * 0.42, '#7a5a3a');
          disc(gg, x + r * 0.05, y + r * 0.25, r * 0.42, '#d9743a');
          gg.fillStyle = '#e8b830';
          gg.beginPath();
          gg.moveTo(x + r * 0.8, y - r * 0.5);
          gg.lineTo(x + r * 1.2, y - r * 0.38);
          gg.lineTo(x + r * 0.8, y - r * 0.26);
          gg.fill();
          gg.fillStyle = '#5a3f26';
          gg.beginPath();
          gg.moveTo(x - r * 0.7, y);
          gg.lineTo(x - r * 1.25, y - r * 0.25);
          gg.lineTo(x - r * 0.9, y + r * 0.35);
          gg.fill();
        } else if (type === 'dead') {
          leaf2(gg, x - r * 0.5, y + r * 0.6, -0.7, r * 1.5, r * 0.5, '#a5834e', '#7f6138');
        } else if (type === 'sow') {
          gg.fillStyle = '#efe2c4';
          rrect(gg, x - r * 0.7, y - r * 0.9, r * 1.4, r * 1.8, r * 0.2);
          gg.fill();
          leaf2(gg, x, y + r * 0.25, -2.2, r * 0.7, r * 0.28, '#6aa84a', '#4f8a3a');
          leaf2(gg, x, y + r * 0.25, -0.9, r * 0.7, r * 0.28, '#6aa84a', '#4f8a3a');
        } else if (type === 'rain' || type === 'snow') {
          disc(gg, x - r * 0.35, y - r * 0.2, r * 0.5, '#9aa8b6');
          disc(gg, x + r * 0.3, y - r * 0.3, r * 0.6, '#9aa8b6');
          gg.fillStyle = '#9aa8b6';
          gg.fillRect(x - r * 0.85, y - r * 0.2, r * 1.75, r * 0.5);
          for (let k = 0; k < 3; k++) {
            if (type === 'rain') {
              gg.fillStyle = '#4f9ad6';
              gg.fillRect(x - r * 0.6 + k * r * 0.55, y + r * 0.45, r * 0.16, r * 0.5);
            } else disc(gg, x - r * 0.55 + k * r * 0.55, y + r * 0.7, r * 0.16, '#8fb6d8');
          }
        } else if (type === 'frost') {
          gg.strokeStyle = '#6fa3cf';
          gg.lineWidth = r * 0.16;
          gg.beginPath();
          for (let k = 0; k < 3; k++) {
            const a = (k * Math.PI) / 3;
            gg.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
            gg.lineTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
          }
          gg.stroke();
        } else {
          // all is well: a young sprout
          gg.fillStyle = '#7a5a3a';
          gg.fillRect(x - r * 0.6, y + r * 0.55, r * 1.2, r * 0.3);
          gg.strokeStyle = '#5f9a3c';
          gg.lineWidth = r * 0.14;
          gg.beginPath();
          gg.moveTo(x, y + r * 0.6);
          gg.lineTo(x, y - r * 0.1);
          gg.stroke();
          leaf2(gg, x, y - r * 0.1, -2.4, r * 0.8, r * 0.32, '#6aa84a', '#4f8a3a');
          leaf2(gg, x, y - r * 0.1, -0.7, r * 0.8, r * 0.32, '#6aa84a', '#4f8a3a');
        }
      }

      /** The wooden sign on the house: today's date and what the garden needs. */
      function paintSign() {
        if (!signC) signC = sprite(SIGN_W + 8, SIGN_H + 30);
        const gg = signC.g;
        gg.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
        gg.clearRect(0, 0, SIGN_W + 8, SIGN_H + 30);
        gg.save();
        gg.translate(4, 26);
        gg.strokeStyle = '#5b4a36';
        gg.lineWidth = 1.5;
        gg.beginPath();
        gg.moveTo(20, 3);
        gg.lineTo(SIGN_W / 2, -20);
        gg.lineTo(SIGN_W - 20, 3);
        gg.stroke();
        disc(gg, SIGN_W / 2, -20, 3, '#55524e');
        gg.fillStyle = '#7d5532';
        rrect(gg, 0, 0, SIGN_W, SIGN_H, 6);
        gg.fill();
        gg.fillStyle = '#c99d6d';
        rrect(gg, 3, 3, SIGN_W - 6, SIGN_H - 6, 4);
        gg.fill();
        gg.fillStyle = '#b88c5c';
        gg.fillRect(8, 29, SIGN_W - 16, 1.5);
        gg.fillRect(30, 51, SIGN_W - 60, 1.2);
        disc(gg, 9, 9, 1.6, '#6b4a2c');
        disc(gg, SIGN_W - 9, 9, 1.6, '#6b4a2c');
        gg.fillStyle = '#3b2d1f';
        gg.font = `600 13px ${FONT}`;
        gg.textAlign = 'center';
        gg.textBaseline = 'middle';
        fitText(gg, dateText(date), SIGN_W / 2, 17.5, SIGN_W - 20);
        const n = needs();
        const icons = [];
        if (n.waterIn.length || n.waterOut.length) icons.push('water');
        if (n.weeds) icons.push('weed');
        if (n.snails) icons.push('snail');
        if (n.feeder) icons.push('feeder');
        if (n.dead) icons.push('dead');
        if (n.sowIn || n.sowOut) icons.push('sow');
        if (!icons.length) {
          gg.font = `400 12px ${FONT}`;
          gg.fillStyle = '#4a3626';
          gg.fillText('sve je u redu', SIGN_W / 2 + 8, 41);
          needIcon(gg, 'ok', SIGN_W / 2 - 46, 40, 8);
        } else {
          const gap = 25;
          const x0 = SIGN_W / 2 - ((icons.length - 1) * gap) / 2;
          icons.forEach((k, i) => needIcon(gg, k, x0 + i * gap, 41, 8));
        }
        gg.restore();
        nightOver(gg, SIGN_W + 8, SIGN_H + 30, 0.6);
      }

      function makeCard(w, h) {
        const sp = sprite(w, h);
        const gg = sp.g;
        gg.fillStyle = '#7d5532';
        rrect(gg, 0, 0, w, h, 12);
        gg.fill();
        gg.fillStyle = '#fbf5e6';
        rrect(gg, 2, 2, w - 4, h - 4, 10);
        gg.fill();
        gg.textBaseline = 'middle';
        gg.textAlign = 'left';
        return sp;
      }
      const lower = (k) => KINDS[k].name.toLowerCase();
      function yesterdayKey() {
        const d = new Date(nowMs());
        d.setDate(d.getDate() - 1);
        return dayKey(d.getTime());
      }
      function streakText() {
        const c = S.care;
        const going = c.day === today || c.day === yesterdayKey();
        if (going && c.streak >= 2) return `Brinete o bašti ${c.streak} ${danWord(c.streak)} zaredom`;
        if (c.day === today) return 'Danas ste brinuli o bašti';
        if (c.total > 0) return `Brinuli ste o bašti ${c.total} ${danWord(c.total)}`;
        return 'Malo brige svaki dan';
      }
      /** A day the family looked after the garden, for the streak. */
      function markCare() {
        const c = S.care;
        const key = dayKey(nowMs());
        if (c.day === key) return;
        c.streak = c.day === yesterdayKey() ? c.streak + 1 : 1;
        c.total = Math.min(1e6, c.total + 1);
        c.day = key;
        dirty = true;
      }

      /** The card from the sign: what the garden needs, in words. */
      function openNeeds() {
        const n = needs();
        const items = [];
        if (n.waterIn.length) items.push(['water', `Zaliti u plasteniku: ${n.waterIn.map(lower).join(', ')}`]);
        if (n.waterOut.length) items.push(['water', `Zaliti u bašti: ${n.waterOut.map(lower).join(', ')}`]);
        if (n.weeds) items.push(['weed', n.weeds === 1 ? 'Počupati korov' : `Počupati korov (${n.weeds})`]);
        if (n.snails) items.push(['snail', n.snails === 1 ? 'Skloniti puža s gredice' : `Skloniti puževe (${n.snails})`]);
        if (n.feeder) items.push(['feeder', 'Napuniti hranilicu za ptice']);
        if (n.dead) items.push(['dead', n.dead === 1 ? 'Očistiti osušenu biljku' : `Očistiti osušene biljke (${n.dead})`]);
        if (n.sowIn) items.push(['sow', 'Posijati nešto u plasteniku']);
        if (n.sowOut) items.push(['sow', 'Posijati nešto u bašti']);
        if (!items.length) items.push(['ok', 'Ništa. Sve lijepo raste!']);
        const w = 322;
        const h = 52 + items.length * 27 + 38;
        const sp = makeCard(w, h);
        const gg = sp.g;
        gg.fillStyle = '#3b2d1f';
        gg.font = `600 14px ${FONT}`;
        gg.fillText('Šta treba bašti', 16, 24);
        gg.font = `400 13px ${FONT}`;
        items.forEach(([k, text], i) => {
          const y = 54 + i * 27;
          needIcon(gg, k, 27, y, 8);
          gg.fillStyle = '#3b2d1f';
          fitText(gg, text, 46, y, w - 60);
        });
        const y = 54 + items.length * 27;
        gg.fillStyle = '#e4d6b8';
        gg.fillRect(16, y - 6, w - 32, 1.5);
        gg.fillStyle = '#6b5a44';
        gg.font = `400 12.5px ${FONT}`;
        fitText(gg, streakText(), 16, y + 16, w - 32);
        cardC = { c: sp.c, w, h, x: SIGN_X, y: SIGN_Y + SIGN_H + 8 };
        card = t + 9;
      }

      // ----------------------------------------------- while you were away --

      let note = null;
      const satWord = (n) => {
        const a = n % 10;
        const b = n % 100;
        if (a === 1 && b !== 11) return 'sat';
        return a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'sata' : 'sati';
      };
      /** Lives through the time since the last look, then says what happened. */
      function catchUp() {
        const now = nowMs();
        const from = S.last;
        const snap = (arr) => arr.map((p) => ({ kind: p.kind, g: p.g, dead: p.dead, frost: p.frost, weeds: p.weeds, snail: p.snail }));
        const before = { tunnel: snap(S.tunnel), spots: snap(S.spots), feeder: S.feeder };
        advance(S, now);
        dirty = true;
        const away = now - from;
        if (!(away >= HOUR)) return;
        const plants = new Map();
        let died = 0;
        let weeds = 0;
        let snails = 0;
        let frost = false;
        let planted = false;
        const look = (prev, arr) => arr.forEach((p, i) => {
          const q = prev[i];
          if (p.weeds & ~q.weeds) weeds++;
          if (p.snail && p.snail !== q.snail) snails++;
          if (!p.kind) return;
          if (!q.kind) planted = true;
          const g0 = q.kind === p.kind ? q.g : 0;
          if (p.dead && !q.dead) died++;
          else if (p.frost && !q.frost) frost = true;
          else if (p.g >= 1 && g0 < 1) plants.set(p.kind, 'ready');
          else if (p.g - g0 >= 0.1 && p.g < 1 && plants.get(p.kind) !== 'ready') plants.set(p.kind, 'grew');
        });
        look(before.tunnel, S.tunnel);
        look(before.spots, S.spots);
        const lines = [];
        for (const want of ['ready', 'grew']) {
          for (const [k, v] of plants) if (v === want && lines.length < 3) lines.push([k, KINDS[k][want]]);
        }
        if (planted && !isWinter(month)) lines.push(['sow', 'Proljeće je! Posijano je ono što ste planirali.']);
        if (died) lines.push(['dead', died === 1 ? 'Jedna biljka se osušila.' : 'Neke biljke su se osušile.']);
        if (frost) lines.push(['frost', 'Pao je mraz.']);
        const dry = [...S.tunnel, ...S.spots].some((p) => p.kind && !p.dead && !p.frost && p.water <= 0.06);
        if (dry) lines.push(['water', 'Zemlja je suha.']);
        if (weeds) lines.push(['weed', 'Nikao je korov.']);
        if (snails) lines.push(['snail', snails === 1 ? 'Došao je puž.' : 'Došli su puževi.']);
        if (before.feeder > 0 && S.feeder <= 0) lines.push(['feeder', 'Ptice su pojele sve sjemenke.']);
        if (S.lastRain > from && lines.length < 6) {
          if (isWinter(new Date(S.lastRain).getMonth())) lines.push(['snow', 'Padao je snijeg.']);
          else lines.push(['rain', 'Padala je kiša i zalila baštu.']);
        }
        if (!lines.length) return;
        lines.length = Math.min(lines.length, 6);
        const hrs = Math.round(away / HOUR);
        const days = Math.round(away / DAY);
        const long = away < 22 * HOUR ? `${hrs} ${satWord(hrs)}` : `${days} ${danWord(days)}`;
        const w = 372;
        const h = 54 + lines.length * 27;
        const sp = makeCard(w, h);
        const gg = sp.g;
        gg.fillStyle = '#3b2d1f';
        gg.font = `600 15px ${FONT}`;
        gg.fillText('Dok vas nije bilo', 18, 25);
        gg.fillStyle = '#8a7a62';
        gg.font = `400 12.5px ${FONT}`;
        gg.textAlign = 'right';
        gg.fillText(long, w - 18, 25);
        gg.textAlign = 'left';
        gg.font = `400 13.5px ${FONT}`;
        lines.forEach(([k, text], i) => {
          const y = 56 + i * 27;
          if (KINDS[k]) paintIcon(gg, k, 28, y, 9);
          else needIcon(gg, k, 28, y, 8);
          gg.fillStyle = '#3b2d1f';
          fitText(gg, text, 48, y, w - 64);
        });
        note = { c: sp.c, w, h, x: 512 - w / 2, y: 96, from: t + 0.2, until: t + 16, lines: lines.map((l) => l[1]) };
      }
      function dismissNote() {
        if (!note) return;
        note.closing = true;
        note.until = Math.min(note.until, t + 0.3);
        if (hint && hint.from > t) {
          hint.from = t + 0.6;
          hint.until = hint.from + 7;
        }
      }
      let hintSet = false;
      function setHint() {
        hintSet = true;
        let text = null;
        if (view === 'out' && GROW[month] < 0.3 && S.hintIn < 3) text = 'Zima je: gredice spavaju. U plasteniku sve raste!';
        else if (S.hints < 3) text = view === 'in' ? 'Posij, pa zalij kantom. Vodu uzmi kod bureta.' : 'Izaberi kesicu, dodirni gredicu, pa zalij kantom.';
        if (!text) return;
        const from = note ? note.until + 0.4 : t + 0.6;
        hint = { text, from, until: from + 8 };
      }

      // --------------------------------------------- into the plastenik --

      let fade = 0;
      function goTo(v) {
        if (v === view) return;
        for (const f of flying) {
          if (!f.on) continue;
          f.on = false;
          landInBasket(f.kind);
        }
        if (drag) {
          drag = null;
          ctx.setBusy(false);
        }
        view = v;
        S.view = v;
        dirty = true;
        sel = null;
        pressed = -1;
        Object.assign(can, { x: CAN_HOME_X, y: CAN_HOME_Y, held: false, tilt: 0, ang: 0, flow: 0, speed: 0, vx: 0, filling: 0 });
        for (const d of drops) d.on = false;
        for (const p of splash) p.on = false;
        for (const l of leaves) l.on = false;
        bees.length = 0;
        flies.length = 0;
        birds.length = 0;
        pops.length = 0;
        tip = null;
        card = 0;
        for (let i = 0; i < 6; i++) plantKey[i] = '';
        canKey = '';
        uiKey = '';
        signKey = '';
        insideKey = '';
        landKey = '';
        treeKey = '';
        refresh(true);
        fade = 1;
        touchedAt = t;
        audio.tone(210, { to: 150, dur: 0.32, vol: 0.03, type: 'triangle' });
        audio.hiss({ freq: 700, to: 300, dur: 0.3, vol: 0.035, type: 'lowpass', q: 0.6 });
        hint = null;
        if (v === 'in') {
          if (S.hintIn < 3) hint = { text: 'Posij, pa zalij kantom. Vodu uzmi kod bureta.', from: t + 0.5, until: t + 8 };
          S.hintIn = Math.min(99, S.hintIn + 1);
        }
      }

      // --------------------------------------------------- moving things --

      const can = { x: CAN_HOME_X, y: CAN_HOME_Y, held: false, tx: 0, ty: 0, gx: 0, gy: 0, tilt: 0, ang: 0, speed: 0, hold: 0, flow: 0, filling: 0, vx: 0 };
      const drops = Array.from({ length: MAX_DROPS }, () => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, y0: 0, floor: 0 }));
      const splash = Array.from({ length: MAX_SPLASH }, () => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 }));
      const rain = Array.from({ length: MAX_RAIN }, () => ({ x: Math.random() * BW, y: Math.random() * BH, v: 0.8 + Math.random() * 0.4, floor: 420 + Math.random() * 180 }));
      const snow = Array.from({ length: MAX_SNOW }, () => ({ x: Math.random() * BW, y: Math.random() * BH, v: 0.6 + Math.random() * 0.8, ph: Math.random() * TAU, r: 1.2 + Math.random() * 1.8 }));
      const leaves = Array.from({ length: MAX_LEAVES }, () => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0, floor: 0, rest: 0, c: 0 }));
      const flying = Array.from({ length: MAX_FLY }, () => ({ on: false, kind: '', x0: 0, y0: 0, x1: 0, y1: 0, t: 0, dur: 0 }));
      const puffs = Array.from({ length: MAX_PUFF }, () => ({ on: false, x: 0, y: 0, r: 0, age: 0 }));
      const bees = [];
      const flies = [];
      const birds = [];
      let wig = [0, 0, 0, 0, 0, 0];
      let tip = null; // { text, x, y, until }
      let card = 0; // until when the open card shows
      let cardC = null; // { c, w, h, x, y }
      let hint = null;
      const pops = []; // a pulled weed or a snail on its way, for a moment

      function addDrop(x, y, vx, vy) {
        for (const d of drops) {
          if (d.on) continue;
          d.on = true;
          d.x = x;
          d.y = y;
          d.vx = vx;
          d.vy = vy;
          d.y0 = y;
          d.floor = clamp(y + 70, 520, 596);
          return true;
        }
        return false;
      }
      function addSplash(x, y, n, k = 1) {
        for (let j = 0; j < n; j++) {
          for (const p of splash) {
            if (p.on) continue;
            p.on = true;
            p.x = x;
            p.y = y;
            p.vx = (Math.random() - 0.5) * 60 * k;
            p.vy = -(30 + Math.random() * 50) * k;
            p.life = 0.25 + Math.random() * 0.2;
            break;
          }
        }
      }
      function addLeaf(x, y, c) {
        for (const l of leaves) {
          if (l.on) continue;
          l.on = true;
          l.x = x;
          l.y = y;
          l.vx = (Math.random() - 0.5) * 20;
          l.vy = 18 + Math.random() * 14;
          l.a = Math.random() * TAU;
          l.va = (Math.random() - 0.5) * 4;
          l.floor = 400 + Math.random() * 190;
          l.rest = 0;
          l.c = c;
          return;
        }
      }
      function fly(kind, x, y) {
        for (const f of flying) {
          if (f.on) continue;
          f.on = true;
          f.kind = kind;
          f.x0 = x;
          f.y0 = y;
          f.x1 = BASKET_X + (Math.random() - 0.5) * 30;
          f.y1 = BASKET_Y - 14;
          f.t = 0;
          f.dur = 0.55 + Math.hypot(f.x1 - x, f.y1 - y) / 1400;
          return;
        }
        landInBasket(kind);
      }
      function landInBasket(kind) {
        S.harvest[kind] = (S.harvest[kind] || 0) + 1;
        // the harvest diary: one line per kind and day
        const now = nowMs();
        const key = dayKey(now);
        let e = null;
        for (let j = S.diary.length - 1; j >= 0; j--) {
          if (dayKey(S.diary[j][0]) !== key) break;
          if (S.diary[j][1] === kind) {
            e = S.diary[j];
            break;
          }
        }
        if (e) e[2]++;
        else {
          S.diary.push([now, kind, 1]);
          if (S.diary.length > 40) S.diary.shift();
        }
        S.pile.push(kind);
        if (S.pile.length > 14) S.pile.shift();
        dirty = true;
        basketBounce = 1;
        refreshSprites();
        audio.tone(660 + Math.random() * 80, { dur: 0.5, vol: 0.06, type: 'sine' });
        audio.tone(990, { dur: 0.3, vol: 0.025, when: 0.06 });
      }
      let basketBounce = 0;

      function say(text, x, y, secs = 2.8) {
        tip = { text, x, y, until: t + secs, w: 0 };
      }

      // ------------------------------------------------------ input state --

      let drag = null;
      let touchedAt = -10;

      // --------------------------------------------------------- the frame --

      let t = 0;
      let raf = 0;
      let lastDraw = 0;
      let lastNow = 0;
      let slowClock = 0;
      let simClock = 0;
      let saveClock = 0;
      let birdClock = 3;
      let chirpClock = 4;
      let bugClock = 2;
      let bedClock = 0;
      let smokeClock = 0;
      let perfSum = 0;
      let perfN = 0;
      let perfMax = 0;

      function hitSpot(x, y) {
        if (x < BED_X0 || x > BED_X1 || y < 300 || y > 510) return -1;
        return clamp(Math.floor((x - BED_X0) / SPOT_W), 0, 5);
      }
      function canPoint(lx, ly) {
        const c = Math.cos(can.ang);
        const sn = Math.sin(can.ang);
        return [can.x + c * lx - sn * ly, can.y + sn * lx + c * ly];
      }

      /** Ripe things you can pick, in base units, for taps and for tests. */
      function pickables() {
        const out = [];
        const spots = SP();
        for (let i = 0; i < 6; i++) {
          const P = spots[i];
          if (!P.kind || P.frost || P.dead || P.g < 1) continue;
          const x0 = spotX(i);
          if (P.kind === 'sunflower') {
            const h = sunflowerHead(P.g);
            out.push({ spot: i, k: 0, x: x0 + h.x, y: SOIL_Y + h.y, r: 30 });
          } else if (!FRUIT_AT[P.kind]) {
            out.push({ spot: i, k: 0, x: x0, y: SOIL_Y - 14, r: 30 });
          } else {
            const f = FRUIT_AT[P.kind];
            for (let j = 0; j < f.length; j++) {
              if (P.picked & (1 << j)) continue;
              const hang = P.kind === 'pepper' ? 16 : P.kind === 'cucumber' ? 19 : 0;
              const fx = f[j][0];
              out.push({ spot: i, k: j, x: x0 + fx, y: SOIL_Y + f[j][1] + hang, r: 24 });
            }
          }
        }
        const ps = view === 'out' ? plumState(date) : null;
        if (ps && ps.ripe) {
          for (let i = 0; i < tree.plums.length; i++) {
            if (plumPicked(i)) continue;
            out.push({ plum: i, x: TREE_X + tree.plums[i][0], y: TREE_Y + tree.plums[i][1], r: 20 });
          }
        }
        return out;
      }
      /** Weeds and snails to take away, in base units. */
      function chores() {
        const out = [];
        if (view === 'out' && isWinter(month)) return out;
        const spots = SP();
        for (let i = 0; i < 6; i++) {
          const P = spots[i];
          for (let b = 0; b < 3; b++) {
            if (P.weeds & (1 << b)) out.push({ weed: b, spot: i, x: spotX(i) + WEED_AT[b][0], y: SOIL_Y + WEED_AT[b][1] - 6, r: 20 });
          }
          if (P.snail) out.push({ snail: true, spot: i, x: snailX(i), y: SOIL_Y - 10, r: 26 });
        }
        return out;
      }
      const snailX = (i) => spotX(i) + 20 + Math.sin(t * 0.12 + i * 2) * 8;

      function pick(p) {
        if (p.plum != null) {
          const y = date.getFullYear();
          if (S.plums.year !== y) S.plums = { year: y, picked: [] };
          S.plums.picked.push(p.plum);
          fly('plum', p.x, p.y);
          composeMid();
          plumsKey = plumKey();
          audio.hiss({ freq: 1800, dur: 0.12, vol: 0.05, q: 0.8 });
          dirty = true;
          markCare();
          return;
        }
        const P = SP()[p.spot];
        const K = KINDS[P.kind];
        const give = K.give || 1;
        for (let j = 0; j < give; j++) fly(P.kind, p.x + (j - (give - 1) / 2) * 14, p.y - j * 5);
        audio.hiss({ freq: 1400, to: 700, dur: 0.1, vol: 0.06, q: 1 });
        audio.tone(420, { to: 760, dur: 0.09, vol: 0.05, type: 'triangle' });
        wig[p.spot] = 1;
        if (K.regrow) {
          // cut the outer leaves: it grows back
          P.g = K.regrow;
          P.crop++;
        } else if (!K.many) {
          Object.assign(P, freshSpot(), { water: P.water, weeds: P.weeds, snail: P.snail, plan: P.plan });
        } else {
          P.picked |= 1 << p.k;
          const n = FRUIT_AT[P.kind].length;
          if (P.picked === (1 << n) - 1) {
            // all picked: the plant sets new fruit
            P.picked = 0;
            P.g = 0.8;
            P.crop++;
          }
        }
        markCare();
        dirty = true;
        refreshSprites();
      }

      function chore(c) {
        const P = SP()[c.spot];
        if (c.snail) {
          P.snail = 0;
          pops.push({ kind: 'snail', x: c.x, y: c.y + 8, age: 0 });
          audio.tone(560, { to: 380, dur: 0.2, vol: 0.03, type: 'sine' });
          say('Puž ide u livadu', c.x, 380);
        } else {
          P.weeds &= ~(1 << c.weed);
          pops.push({ kind: 'weed', x: c.x, y: c.y + 6, age: 0 });
          audio.hiss({ freq: 700, to: 260, dur: 0.12, vol: 0.07, type: 'lowpass', q: 0.8 });
          audio.tone(300, { to: 540, dur: 0.08, vol: 0.04, type: 'triangle', when: 0.05 });
        }
        if (pops.length > 6) pops.shift();
        wig[c.spot] = 0.5;
        markCare();
        dirty = true;
        refreshSprites();
      }

      function stageOf(P) {
        const fruit = FRUITS.has(P.kind);
        if (P.g < 0.035) return 'posijano';
        if (P.g < 0.12) return 'klica';
        if (P.g < 0.55) return 'raste';
        if (P.g < 0.8) return fruit ? 'cvjeta' : 'raste';
        if (P.g < 1) return fruit ? 'sazrijeva' : 'skoro spremno';
        return fruit ? 'zrelo' : 'spremno';
      }
      /** When it should be ready, in days the family can count. */
      function etaOf(P) {
        let f = view === 'in' ? 1 : GROW[month] * (COLD_NIGHT[month] ? 0.55 : 1);
        f *= (1 - 0.15 * weedCount(P.weeds)) * (P.snail ? 0.5 : 1);
        if (f <= 0) return 'čeka toplije dane';
        const h = ((1 - P.g) * KINDS[P.kind].hours) / f;
        if (h < 3) return 'uskoro';
        const a = new Date(nowMs());
        const b = new Date(nowMs() + h * HOUR);
        a.setHours(12, 0, 0, 0);
        b.setHours(12, 0, 0, 0);
        const d = Math.round((b - a) / DAY);
        if (d <= 0) return 'danas';
        if (d === 1) return 'sutra';
        return `za ${d} ${danWord(d)}`;
      }
      function statusOf(P) {
        const name = KINDS[P.kind].name;
        if (P.dead) return `${name} · osušilo se · dodirni da očistiš`;
        if (P.frost) return `${name} · smrzlo se · dodirni da očistiš`;
        if (P.g >= 1) return `${name} · ${stageOf(P)} · dodirni da ubereš`;
        if (P.water <= 0.04) return `${name} · ${stageOf(P)} · treba vode`;
        const more = P.snail ? ' · puž grize lišće' : P.weeds ? ' · korov smeta' : '';
        return `${name} · ${stageOf(P)} · ${etaOf(P)}${more}`;
      }

      function sow(i, kind) {
        const P = SP()[i];
        const x = spotX(i);
        if (view === 'out' && GROW[month] < 0.3) {
          // too cold to sow outside: plan it for spring instead
          P.plan = P.plan === kind ? null : kind;
          if (P.kind && (P.frost || P.dead)) Object.assign(P, freshSpot(), { plan: P.plan });
          say(P.plan ? `${KINDS[kind].name}: plan za proljeće` : 'Plan je obrisan', x, 380);
          audio.tone(520, { dur: 0.12, vol: 0.05, type: 'triangle' });
          dirty = true;
          refreshSprites();
          return;
        }
        if (P.kind && P.g >= 0.035 && !P.frost && !P.dead) {
          wig[i] = 1;
          say(statusOf(P), x, 380);
          return;
        }
        Object.assign(P, freshSpot(), { kind, water: P.water, weeds: P.weeds, snail: P.snail });
        wig[i] = 0.6;
        addSplash(x, SOIL_Y - 2, 5, 0.6);
        audio.hiss({ freq: 500, dur: 0.12, vol: 0.08, type: 'lowpass', q: 0.7 });
        audio.tone(784, { dur: 0.35, vol: 0.05, when: 0.08 });
        say(P.water > 0.1 ? `Posijano: ${KINDS[kind].name}` : `Posijano: ${KINDS[kind].name}. Sad zalij!`, x, 380);
        if (S.hints < 9) S.hints++;
        markCare();
        dirty = true;
        refreshSprites();
      }

      function tapSpot(i) {
        const P = SP()[i];
        const x = spotX(i);
        if (!P.kind) {
          if (P.plan) say(`${KINDS[P.plan].name}: plan za proljeće`, x, 380);
          else if (view === 'out' && isWinter(month)) say('Gredica spava pod snijegom. U plasteniku sve raste!', x, 380);
          else if (view === 'out' && GROW[month] < 0.3) say('Još je hladno. Izaberi kesicu za proljeće.', x, 380);
          else say('Prvo izaberi kesicu sjemena', x, 380);
          return;
        }
        if (P.frost || P.dead) {
          Object.assign(P, freshSpot(), { plan: P.plan, water: P.water, weeds: P.weeds });
          for (let k = 0; k < 4; k++) addLeaf(x + (Math.random() - 0.5) * 40, SOIL_Y - 30, 1);
          audio.hiss({ freq: 900, dur: 0.25, vol: 0.06, q: 0.6 });
          markCare();
          dirty = true;
          refreshSprites();
          return;
        }
        wig[i] = 1;
        audio.hiss({ freq: 2600, dur: 0.15, vol: 0.03, q: 0.6 });
        say(statusOf(P), x, 380);
      }

      function shakeTree() {
        const v = treeVariant(date);
        for (let i = 0; i < 7; i++) {
          const tp = tree.tips[Math.floor(Math.random() * tree.tips.length)];
          addLeaf(TREE_X + tp[0], TREE_Y + tp[1], v === 'snow' ? 3 : v === 'blossom' ? 2 : v === 'green' || v === 'bare' ? 0 : 1);
        }
        audio.hiss({ freq: 2200, to: 900, dur: 0.5, vol: 0.05, q: 0.5 });
        treeShake = 1;
      }
      let treeShake = 0;

      function fillFeeder() {
        S.feeder = 1;
        markCare();
        dirty = true;
        const f = feederAt();
        addSplash(f.x, f.y + 6, 6, 0.5);
        audio.hiss({ freq: 3200, dur: 0.35, vol: 0.04, q: 2 });
        audio.hiss({ freq: 2600, dur: 0.25, vol: 0.03, q: 2, when: 0.12 });
        say('Sjemenke za ptice', f.x, f.y - 46);
      }

      /** The sky, the clouds drifting over it and the chimney's smoke. */
      function drawSky(dt, raining) {
        // the sky and the clouds drifting over it
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(skyC.c, 0, 0);
        setBase(g);
        const span = X1() - X0() + 200;
        for (const c of clouds) {
          c.x += c.v * dt * (raining ? 1.6 : 1);
          if (c.x > X1() + 20) c.x -= span;
          if (!c.always && !raining) continue;
          const k = c.k * (raining ? 1.3 : 1);
          g.drawImage(cloudArt[c.art], c.x, c.y - 30 * k, 180 * k, 70 * k);
        }
        // chimney smoke in the cold months
        if (month >= 9 || month <= 3) {
          smokeClock -= dt;
          if (smokeClock <= 0) {
            smokeClock = 0.9;
            for (const p of puffs) {
              if (p.on) continue;
              p.on = true;
              p.x = 111;
              p.y = 36;
              p.r = 5;
              p.age = 0;
              break;
            }
          }
        }
        g.fillStyle = tint('#cfd3d8');
        for (const p of puffs) {
          if (!p.on) continue;
          p.age += dt;
          p.y -= 9 * dt;
          p.x += 6 * dt;
          p.r += 3 * dt;
          if (p.age > 6) {
            p.on = false;
            continue;
          }
          g.globalAlpha = 0.5 * (1 - p.age / 6);
          g.beginPath();
          g.arc(p.x, p.y, p.r, 0, TAU);
          g.fill();
        }
        g.globalAlpha = 1;

      }

      function frame(dt) {
        const t0 = performance.now();
        t += dt;
        slowClock += dt;
        simClock += dt;
        saveClock += dt;
        if (slowClock > 1) {
          slowClock = 0;
          refresh(false);
        }
        if (simClock > 5) {
          simClock = 0;
          advance(S, nowMs());
          dirty = true;
          refreshSprites();
        }
        if (saveClock > 15) {
          saveClock = 0;
          save();
        }
        const winter = isWinter(month);
        const day = sun.alt > -2;
        const raining = wet > 0;

        const inside = view === 'in';
        if (!inside) drawSky(dt, raining);

        // the land, the tree and the house, painted once
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(midC.c, 0, 0);
        setBase(g);

        // the česma's stream: into the can when it is home, else the trough;
        // inside, the barrel's tap runs only while the can is under it
        const canTopX = canPoint(14, 13);
        const under = Math.abs(canTopX[0] - PIPE_X) < 12 && canTopX[1] > PIPE_Y && canTopX[1] < TROUGH_Y;
        if (!inside || (under && S.can < 1)) {
          const streamEnd = under ? canTopX[1] : TROUGH_Y - 2;
          g.fillStyle = tint('#8cc3df');
          g.fillRect(PIPE_X - 2.5 + Math.sin(t * 9) * 0.4, PIPE_Y - 1, 4, streamEnd - PIPE_Y + 1);
          g.fillStyle = tint('#d8eef8');
          g.fillRect(PIPE_X - 1 + Math.sin(t * 13) * 0.5, PIPE_Y, 1.2, streamEnd - PIPE_Y);
          if (!under) {
            g.fillStyle = tint('#d8eef8');
            const ph = (t * 3) % 1;
            g.globalAlpha = 1 - ph;
            g.fillRect(PIPE_X - 6 - ph * 10, TROUGH_Y - 3, 12 + ph * 20, 1.5);
            g.globalAlpha = 1;
          }
        }

        // soil: darker where it is wet, cracked where it is dry
        const spots = SP();
        if (inside || !winter) {
          for (let i = 0; i < 6; i++) {
            const P = spots[i];
            const x0 = BED_X0 + i * SPOT_W + 5;
            const x1 = x0 + SPOT_W - 10;
            g.fillStyle = tint(SOIL[Math.round(P.water * 20)]);
            g.beginPath();
            g.moveTo(x0, 466);
            g.lineTo(x0, 452);
            g.quadraticCurveTo((x0 + x1) / 2, 438, x1, 452);
            g.lineTo(x1, 466);
            g.closePath();
            g.fill();
            if (P.water < 0.2) {
              g.strokeStyle = tint('#8a6e52');
              g.lineWidth = 1;
              g.globalAlpha = (0.2 - P.water) / 0.2;
              g.beginPath();
              const cx = (x0 + x1) / 2;
              g.moveTo(cx - 34, 456);
              g.lineTo(cx - 20, 452);
              g.lineTo(cx - 12, 458);
              g.lineTo(cx + 4, 451);
              g.moveTo(cx + 10, 460);
              g.lineTo(cx + 22, 454);
              g.lineTo(cx + 36, 457);
              g.moveTo(cx - 20, 452);
              g.lineTo(cx - 24, 446);
              g.stroke();
              g.globalAlpha = 1;
            } else if (P.water > 0.65) {
              g.fillStyle = tint('#7a5a42');
              g.fillRect(x0 + 14, 459, 18, 2);
              g.fillRect(x1 - 36, 456, 14, 2);
            }
          }
        }

        // the plants, each from its own canvas, swaying a little
        const wind = raining ? 1.8 : season === 'autumn' ? 1.3 : 1;
        for (let i = 0; i < 6; i++) {
          const P = spots[i];
          if (!P.kind && !P.plan && !P.weeds) continue;
          wig[i] = Math.max(0, wig[i] - dt * 1.5);
          const sk = (0.012 * Math.sin(t * 1.1 + i * 1.7) + 0.006 * Math.sin(t * 2.3 + i)) * wind + wig[i] * 0.06 * Math.sin(t * 18);
          const X = spotX(i);
          g.setTransform(dpr * s, 0, dpr * s * sk, dpr * s, dpr * (ox + s * (X + sk * -SOIL_Y * 0)), dpr * (oy + s * SOIL_Y));
          g.drawImage(plantC[i].c, -120, -300, 240, 330);
        }
        setBase(g);

        // snails on the leaves, and what was just taken away
        if (inside || !winter) {
          for (let i = 0; i < 6; i++) if (spots[i].snail) drawSnail(g, snailX(i), SOIL_Y - 4, 1, tint);
        }
        for (let i = pops.length - 1; i >= 0; i--) {
          const p = pops[i];
          p.age += dt;
          const u = p.age / (p.kind === 'snail' ? 1 : 0.5);
          if (u >= 1) {
            pops.splice(i, 1);
            continue;
          }
          g.globalAlpha = 1 - u;
          if (p.kind === 'snail') drawSnail(g, p.x + u * 90, p.y - Math.sin(u * Math.PI) * 60, 1 - u * 0.4, tint);
          else {
            for (let k = 0; k < 4; k++) leaf2(g, p.x, p.y - u * 40, -Math.PI / 2 + (k - 1.5) * 0.6, 10, 3, tint('#7aa947'), tint('#557f30'));
          }
          g.globalAlpha = 1;
        }

        // the feeder's seeds and the birds that come for them
        if (!inside && feederSeason(month)) updateBirds(dt, day && !raining);
        // bees and butterflies at the flowers
        if (!inside && !winter) updateBugs(dt, day && !raining);

        // the can, the water it pours and the splashes
        updateCan(dt);
        g.setTransform(dpr * s * Math.cos(can.ang), dpr * s * Math.sin(can.ang), -dpr * s * Math.sin(can.ang), dpr * s * Math.cos(can.ang), dpr * (ox + s * can.x), dpr * (oy + s * can.y));
        g.drawImage(canC.c, -92, -16, 150, 90);
        setBase(g);
        g.strokeStyle = tint('#9fd0ec');
        g.lineWidth = 1.8;
        g.lineCap = 'round';
        g.beginPath();
        let any = false;
        for (const d of drops) {
          if (!d.on) continue;
          d.vy += 760 * dt;
          const px = d.x;
          const py = d.y;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          if (py < SOIL_Y - 2 && d.y >= SOIL_Y - 2 && d.y0 < SOIL_Y - 14 && d.x > BED_X0 && d.x < BED_X1 && (inside || !winter)) {
            const P = spots[clamp(Math.floor((d.x - BED_X0) / SPOT_W), 0, 5)];
            P.water = Math.min(1, P.water + 0.0032);
            P.dry = 0;
            if (S.care.day !== today) markCare();
            d.on = false;
            if (Math.random() < 0.3) addSplash(d.x, SOIL_Y - 4, 1, 0.6);
            continue;
          }
          if (py < TROUGH_Y - 3 && d.y >= TROUGH_Y - 3 && d.x > 870 && d.x < 1014 && d.y0 < TROUGH_Y - 10) {
            d.on = false;
            if (Math.random() < 0.3) addSplash(d.x, TROUGH_Y - 4, 1, 0.5);
            continue;
          }
          if (d.y >= d.floor || d.x < X0() - 20 || d.x > X1() + 20) {
            d.on = false;
            if (Math.random() < 0.4) addSplash(d.x, d.floor, 1, 0.7);
            continue;
          }
          g.moveTo(px, py);
          g.lineTo(d.x, d.y);
          any = true;
        }
        if (any) g.stroke();
        g.fillStyle = tint('#c4e3f4');
        for (const p of splash) {
          if (!p.on) continue;
          p.life -= dt;
          if (p.life <= 0) {
            p.on = false;
            continue;
          }
          p.vy += 500 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          g.fillRect(p.x - 1, p.y - 1, 2, 2);
        }

        // leaves, petals and snow lumps falling from the tree
        const v = inside ? '' : treeVariant(date);
        if ((v === 'autumn' || v === 'turning' || v === 'late') && Math.random() < dt * (v === 'autumn' ? 0.7 : 0.25) * wind) {
          const tp = tree.tips[Math.floor(Math.random() * tree.tips.length)];
          addLeaf(TREE_X + tp[0], TREE_Y + tp[1], 1);
        }
        if (v === 'blossom' && Math.random() < dt * 0.4) {
          const tp = tree.tips[Math.floor(Math.random() * tree.tips.length)];
          addLeaf(TREE_X + tp[0], TREE_Y + tp[1], 2);
        }
        treeShake = Math.max(0, treeShake - dt);
        for (const l of leaves) {
          if (!l.on) continue;
          if (l.rest > 0) {
            l.rest -= dt;
            if (l.rest <= 0) {
              l.on = false;
              continue;
            }
          } else {
            l.x += (l.vx + Math.sin(t * 2 + l.a) * 22) * dt;
            l.y += l.vy * dt * (l.c === 3 ? 4 : 1);
            l.a += l.va * dt;
            if (l.y >= l.floor) {
              l.rest = l.c === 3 ? 0.3 : 20 + Math.random() * 20;
              l.y = l.floor;
            }
          }
          g.globalAlpha = l.rest > 0 && l.rest < 3 ? l.rest / 3 : 1;
          if (l.c === 3) {
            g.fillStyle = tint('#f4f7fa');
            g.fillRect(l.x - 3, l.y - 2, 6, 4);
          } else if (l.c === 2) {
            g.fillStyle = tint('#fbf8f4');
            g.beginPath();
            g.ellipse(l.x, l.y, 3, 2, l.a, 0, TAU);
            g.fill();
          } else {
            g.fillStyle = tint(l.c === 1 ? (l.a % 2 > 1 ? '#d9a531' : '#c9702e') : '#5f9a45');
            g.beginPath();
            g.ellipse(l.x, l.y, 5, 2.4, l.a, 0, TAU);
            g.fill();
          }
        }
        g.globalAlpha = 1;

        // rain or snow
        if (!inside && raining && !winter) {
          const n = Math.round(MAX_RAIN * Math.min(1, wet * 1.2));
          g.strokeStyle = tint('#c9d8e4');
          g.lineWidth = 1.2;
          g.globalAlpha = 0.6;
          g.beginPath();
          for (let i = 0; i < n; i++) {
            const r = rain[i];
            r.y += 620 * r.v * dt;
            r.x -= 80 * dt;
            if (r.y > r.floor) {
              if (Math.random() < 0.15) addSplash(r.x, r.floor, 1, 0.4);
              r.y = Y0() - Math.random() * 60;
              r.x = X0() + Math.random() * (X1() - X0() + 80);
            }
            g.moveTo(r.x, r.y);
            g.lineTo(r.x + 2.5, r.y - 14);
          }
          g.stroke();
          g.globalAlpha = 1;
          for (const P of S.spots) {
            P.water = Math.min(1, P.water + dt * 0.02 * wet);
            P.dry = 0;
          }
        } else if (!inside && raining && winter) {
          const n = Math.round(MAX_SNOW * Math.min(1, wet * 1.2));
          g.fillStyle = tint('#f6f8fb');
          for (let i = 0; i < n; i++) {
            const f = snow[i];
            f.y += 34 * f.v * dt;
            f.x += Math.sin(t * 0.9 + f.ph) * 14 * dt;
            if (f.y > 600) {
              f.y = Y0() - 5;
              f.x = X0() + Math.random() * (X1() - X0());
            }
            g.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
          }
        }

        // what is flying into the basket
        for (const f of flying) {
          if (!f.on) continue;
          f.t += dt / f.dur;
          if (f.t >= 1) {
            f.on = false;
            landInBasket(f.kind);
            continue;
          }
          const u = f.t;
          const x = lerp(f.x0, f.x1, u);
          const y = lerp(f.y0, f.y1, u) - Math.sin(u * Math.PI) * 120;
          paintIcon(g, f.kind, x, y, 10);
        }

        // the tray and the basket
        basketBounce = Math.max(0, basketBounce - dt * 3);
        g.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * (oy + s * (480 - basketBounce * 0)));
        g.drawImage(uiC.c, 0, 0, BW, 120);
        setBase(g);
        if (drag && drag.kind === 'packet' && drag.moved) {
          g.globalAlpha = 0.9;
          g.fillStyle = KINDS[drag.k].paper;
          rrect(g, drag.x - 22, drag.y - 30, 44, 54, 4);
          g.fill();
          paintIcon(g, drag.k, drag.x, drag.y - 8, 12);
          g.globalAlpha = 1;
        }

        // the date sign on the house (inside, on a post)
        g.drawImage(signC.c, SIGN_X - 4, SIGN_Y - 26, SIGN_W + 8, SIGN_H + 30);
        // in the cold months, until the family has gone in once: this way
        if (!inside && S.hintIn === 0 && GROW[month] < 0.5) {
          const ax = TUN_X0 + 46;
          const ay = TUN_TOP + 22 - Math.abs(Math.sin(t * 2.6)) * 7;
          g.fillStyle = '#7d5532';
          g.beginPath();
          g.moveTo(ax - 15, ay - 18);
          g.lineTo(ax + 15, ay - 18);
          g.lineTo(ax, ay + 2);
          g.closePath();
          g.fill();
          g.fillStyle = '#f4ead2';
          g.beginPath();
          g.moveTo(ax - 9, ay - 14.5);
          g.lineTo(ax + 9, ay - 14.5);
          g.lineTo(ax, ay - 3);
          g.closePath();
          g.fill();
        }

        // words: a tip, a card, the note, the first-time hint
        if (tip && t < tip.until) drawLabel(tip.text, tip.x, tip.y, Math.min(1, (tip.until - t) * 3));
        if (card > t) drawCard(Math.min(1, (card - t) * 3));
        if (note && t < note.until && t > note.from) {
          g.globalAlpha = Math.min(1, (note.until - t) * 3, (t - note.from) * 4);
          g.drawImage(note.c, note.x, note.y, note.w, note.h);
          g.globalAlpha = 1;
        }
        if (hint && t < hint.until && t > hint.from) drawLabel(hint.text, 512, 104, Math.min(1, (hint.until - t) * 2, (t - hint.from) * 2));
        if (fade > 0) {
          fade = Math.max(0, fade - dt * 3.5);
          g.globalAlpha = fade;
          g.fillStyle = '#efe6d2';
          g.fillRect(X0(), Y0(), X1() - X0(), BH - Y0());
          g.globalAlpha = 1;
        }

        // the sounds of the place
        ambience(dt, day, raining, winter);

        const ms = performance.now() - t0;
        perfSum += ms;
        perfN++;
        if (ms > perfMax) perfMax = ms;
      }

      function drawLabel(text, x, y, alpha) {
        if (alpha <= 0 || !text) return;
        g.font = `600 13px ${FONT}`;
        const w = g.measureText(text).width + 22;
        const lx = clamp(x - w / 2, 80, BW - 150 - w);
        g.globalAlpha = alpha;
        g.fillStyle = '#fbf5e6';
        rrect(g, lx, y - 15, w, 28, 14);
        g.fill();
        g.fillStyle = '#3b2d1f';
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText(text, lx + 11, y + 0.5);
        g.globalAlpha = 1;
      }

      function openCard() {
        const kinds = HARVEST_ORDER.filter((k) => S.harvest[k]);
        const rows = Math.ceil(Math.max(1, kinds.length) / 2);
        const diary = S.diary.slice(-5).reverse();
        const w = 304;
        let h = 46 + rows * 25 + (S.birds ? 25 : 0) + 12;
        if (diary.length) h += 36 + diary.length * 22;
        const sp = makeCard(w, h);
        const gg = sp.g;
        gg.fillStyle = '#3b2d1f';
        gg.font = `600 14px ${FONT}`;
        gg.fillText('Iz bašte', 16, 24);
        gg.font = `400 13px ${FONT}`;
        if (!kinds.length) gg.fillText('Još ništa nije ubrano', 16, 52);
        kinds.forEach((k, i) => {
          const cx = i % 2 ? 156 : 14;
          const y = 52 + Math.floor(i / 2) * 25;
          paintIcon(gg, k, cx + 12, y, 8);
          gg.fillStyle = '#3b2d1f';
          gg.textAlign = 'left';
          fitText(gg, HARVEST_NAME[k], cx + 26, y, 84);
          gg.textAlign = 'right';
          gg.fillText(String(S.harvest[k]), cx + 134, y);
          gg.textAlign = 'left';
        });
        let y = 52 + rows * 25;
        if (S.birds) {
          needIcon(gg, 'feeder', 26, y, 8);
          gg.fillStyle = '#3b2d1f';
          gg.fillText('Ptice na hranilici', 40, y);
          gg.textAlign = 'right';
          gg.fillText(String(S.birds), w - 18, y);
          gg.textAlign = 'left';
          y += 25;
        }
        if (diary.length) {
          gg.fillStyle = '#e4d6b8';
          gg.fillRect(16, y - 6, w - 32, 1.5);
          gg.fillStyle = '#3b2d1f';
          gg.font = `600 13px ${FONT}`;
          gg.fillText('Dnevnik berbe', 16, y + 14);
          gg.font = `400 12.5px ${FONT}`;
          y += 38;
          for (const e of diary) {
            const d = new Date(e[0]);
            gg.fillStyle = '#8a7a62';
            gg.fillText(`${d.getDate()}. ${MONTHS_SHORT[d.getMonth()]}`, 16, y);
            paintIcon(gg, e[1], 82, y, 7);
            gg.fillStyle = '#3b2d1f';
            gg.fillText(HARVEST_NAME[e[1]], 96, y);
            gg.textAlign = 'right';
            gg.fillText(String(e[2]), w - 18, y);
            gg.textAlign = 'left';
            y += 22;
          }
        }
        cardC = { c: sp.c, w, h, x: BASKET_X - w / 2, y: BASKET_Y - 72 - h };
        card = t + 9;
      }
      function drawCard(alpha) {
        if (!cardC) return;
        g.globalAlpha = alpha;
        g.drawImage(cardC.c, cardC.x, cardC.y, cardC.w, cardC.h);
        g.globalAlpha = 1;
      }

      // ------------------------------------------------------------- the can

      function updateCan(dt) {
        const tx = can.held ? can.tx : CAN_HOME_X;
        const ty = can.held ? can.ty : CAN_HOME_Y;
        const k = can.held ? 16 : 5;
        const px = can.x;
        const py = can.y;
        can.x += (tx - can.x) * Math.min(1, k * dt);
        can.y += (ty - can.y) * Math.min(1, k * dt);
        if (!can.held && Math.hypot(tx - can.x, ty - can.y) < 0.5) {
          can.x = tx;
          can.y = ty;
        }
        const sp = Math.hypot(can.x - px, can.y - py) / Math.max(dt, 1e-3);
        can.speed += (sp - can.speed) * Math.min(1, 6 * dt);
        can.vx += ((can.x - px) / Math.max(dt, 1e-3) - can.vx) * Math.min(1, 8 * dt);
        can.hold = can.held ? can.hold + dt : 0;
        // resting your finger tips it; moving fast keeps it upright
        const want = can.held ? clamp(1.08 - can.speed / 650, 0, 1.08) * Math.min(1, can.hold / 0.3) : 0;
        can.tilt += (want - can.tilt) * Math.min(1, 7 * dt);
        can.ang = -can.tilt * 0.92 + clamp(-can.vx * 0.0005, -0.2, 0.2);
        // pouring: a fuller can pours at less tilt
        const need = 0.22 + (1 - S.can) * 0.62;
        can.flow = S.can > 0 ? clamp((can.tilt - need) / 0.22, 0, 1) : 0;
        if (can.flow > 0) {
          const n = can.flow * 130 * dt + Math.random();
          const [rx, ry] = canPoint(-73, 9);
          const da = can.ang - 2.47;
          for (let i = 0; i < Math.floor(n); i++) {
            const a = da + (Math.random() - 0.5) * 0.55;
            const v = 110 + Math.random() * 70;
            if (!addDrop(rx + (Math.random() - 0.5) * 6, ry + (Math.random() - 0.5) * 6, Math.cos(a) * v, Math.sin(a) * v)) break;
            S.can = Math.max(0, S.can - 0.0011);
          }
          dirty = true;
        } else if (can.held && can.tilt > 0.8 && S.can <= 0.02 && !emptySaid) {
          emptySaid = true;
          say(view === 'in' ? 'Kanta je prazna. Napuni je kod bureta.' : 'Kanta je prazna. Napuni je na česmi.', can.x, can.y - 50);
        }
        // filling under the česma
        const top = canPoint(14, 13);
        can.filling = Math.abs(top[0] - PIPE_X) < 12 && top[1] > PIPE_Y && top[1] < TROUGH_Y && S.can < 1 && can.tilt < 0.3 ? 1 : 0;
        if (can.filling) {
          S.can = Math.min(1, S.can + dt * 0.45);
          emptySaid = false;
          dirty = true;
        }
      }
      let emptySaid = false;

      // ------------------------------------------------------ bugs and birds

      function flowerPoints() {
        const out = [];
        for (let i = 0; i < 6; i++) {
          const P = S.spots[i];
          if (!P.kind || P.frost || P.g < 0.55) continue;
          const x0 = spotX(i);
          if (P.kind === 'sunflower') {
            if (P.g >= 0.66 && P.g < 0.95) {
              const h = sunflowerHead(P.g);
              out.push([x0 + h.x, SOIL_Y + h.y]);
            }
            continue;
          }
          if (P.kind === 'onion') continue;
          const f = FRUIT_AT[P.kind];
          for (let j = 0; j < f.length; j++) {
            if (showFlower(P, j)) out.push([x0 + f[j][0] * (P.kind === 'strawberry' ? 1 : 1), SOIL_Y + f[j][1] + (P.kind === 'strawberry' ? -12 : 0)]);
          }
        }
        if (treeVariant(date) === 'blossom') {
          for (let j = 0; j < tree.tips.length; j += 5) out.push([TREE_X + tree.tips[j][0], TREE_Y + tree.tips[j][1]]);
        }
        return out;
      }

      function updateBugs(dt, fine) {
        bugClock -= dt;
        if (bugClock <= 0) {
          bugClock = 3 + Math.random() * 5;
          const fl = fine ? flowerPoints() : [];
          if (fl.length && bees.length < Math.min(3, 1 + Math.floor(fl.length / 3))) {
            const from = Math.random() < 0.5 ? X0() - 20 : X1() + 20;
            bees.push({ x: from, y: 200 + Math.random() * 150, tx: 0, ty: 0, mode: 'go', time: 0, fl, ph: Math.random() * TAU, target: fl[Math.floor(Math.random() * fl.length)], buzz: 0 });
          }
          if (fine && (season === 'summer' || month === 4 || month === 8) && flies.length < 2 && Math.random() < 0.6) {
            const from = Math.random() < 0.5 ? X0() - 20 : X1() + 20;
            flies.push({ x: from, y: 250 + Math.random() * 120, tx: 300 + Math.random() * 500, ty: 200 + Math.random() * 200, ph: Math.random() * TAU, life: 25 + Math.random() * 30, kind: Math.random() < 0.5 ? 0 : 1, sit: 0 });
          }
        }
        for (let i = bees.length - 1; i >= 0; i--) {
          const b = bees[i];
          b.ph += dt * 40;
          let tx;
          let ty;
          if (b.mode === 'leave') {
            tx = b.x < 512 ? X0() - 60 : X1() + 60;
            ty = b.y - 80;
          } else {
            tx = b.target[0] + Math.sin(t * 3 + i) * 5;
            ty = b.target[1] - 4 + Math.sin(t * 5.3 + i) * 3;
          }
          const dx = tx - b.x;
          const dy = ty - b.y;
          const d = Math.hypot(dx, dy);
          const sp = b.mode === 'leave' ? 160 : 70;
          if (d > 2) {
            b.x += (dx / d) * Math.min(d, sp * dt) + Math.sin(t * 7 + i) * 0.6;
            b.y += (dy / d) * Math.min(d, sp * dt) + Math.cos(t * 9 + i) * 0.6;
          }
          if (b.mode === 'go' && d < 6) {
            b.mode = 'sip';
            b.time = 2 + Math.random() * 3;
          } else if (b.mode === 'sip') {
            b.time -= dt;
            if (b.time <= 0) {
              const fl = flowerPoints();
              if (fl.length && Math.random() < 0.65) {
                b.target = fl[Math.floor(Math.random() * fl.length)];
                b.mode = 'go';
                if (Math.random() < 0.5) buzz(b.x);
              } else b.mode = 'leave';
            }
          }
          if (b.mode === 'leave' && (b.x < X0() - 50 || b.x > X1() + 50)) {
            bees.splice(i, 1);
            continue;
          }
          drawBee(b.x, b.y, b.ph, dx < 0);
        }
        for (let i = flies.length - 1; i >= 0; i--) {
          const f = flies[i];
          f.life -= dt;
          if (f.sit > 0) {
            f.sit -= dt;
            f.ph += dt * 3;
          } else {
            f.ph += dt * 14;
            const dx = f.tx - f.x;
            const dy = f.ty - f.y;
            const d = Math.hypot(dx, dy);
            if (d < 10) {
              const fl = flowerPoints();
              if (fl.length && Math.random() < 0.4) {
                const p = fl[Math.floor(Math.random() * fl.length)];
                f.tx = p[0];
                f.ty = p[1] - 4;
                if (Math.hypot(p[0] - f.x, p[1] - f.y) < 12) f.sit = 3 + Math.random() * 4;
              } else {
                f.tx = 200 + Math.random() * 650;
                f.ty = 150 + Math.random() * 260;
              }
            }
            if (f.life < 0) {
              f.tx = f.x < 512 ? X0() - 80 : X1() + 80;
              f.ty = 120;
            }
            f.x += (dx / (d || 1)) * 45 * dt;
            f.y += (dy / (d || 1)) * 45 * dt + Math.sin(f.ph * 0.5) * 30 * dt;
          }
          if (f.life < -15 || f.x < X0() - 70 || f.x > X1() + 70) {
            flies.splice(i, 1);
            continue;
          }
          drawFly(f);
        }
      }
      function drawBee(x, y, ph, left) {
        g.save();
        g.translate(x, y);
        if (left) g.scale(-1, 1);
        g.fillStyle = tint('#f2f6f8');
        const wy = Math.sin(ph) > 0 ? -5 : -3;
        g.globalAlpha = 0.85;
        g.beginPath();
        g.ellipse(-1, wy, 3.6, 2.2, -0.4, 0, TAU);
        g.fill();
        g.globalAlpha = 1;
        g.fillStyle = tint('#f2b51f');
        g.beginPath();
        g.ellipse(0, 0, 5.5, 3.6, 0, 0, TAU);
        g.fill();
        g.fillStyle = tint('#2b2218');
        g.fillRect(-2.6, -3.4, 1.8, 6.8);
        g.fillRect(0.6, -3.5, 1.8, 7);
        disc(g, 5, -0.5, 2, tint('#2b2218'));
        g.restore();
      }
      function drawFly(f) {
        const open = 0.25 + 0.75 * Math.abs(Math.sin(f.ph));
        g.save();
        g.translate(f.x, f.y);
        const c1 = f.kind ? tint('#f3d34a') : tint('#f4f1e6');
        const c2 = f.kind ? tint('#e3a92a') : tint('#2d2a26');
        g.fillStyle = c1;
        for (const side of [-1, 1]) {
          g.save();
          g.scale(side * open, 1);
          g.beginPath();
          g.moveTo(0, -1);
          g.bezierCurveTo(4, -10, 12, -9, 10, -2);
          g.bezierCurveTo(9, 1, 3, 0, 0, 1);
          g.bezierCurveTo(4, 2, 9, 4, 6, 8);
          g.bezierCurveTo(3, 9, 1, 5, 0, 2);
          g.fill();
          g.fillStyle = c2;
          disc(g, 7, -5, 1.4, c2);
          g.fillStyle = c1;
          g.restore();
        }
        g.fillStyle = tint('#3a3128');
        g.fillRect(-0.8, -4, 1.6, 9);
        g.restore();
      }
      function buzz(x) {
        audio.tone(205 + Math.random() * 30, { to: 230, dur: 0.55, vol: 0.018, type: 'sawtooth', pan: clamp((x - 512) / 512, -0.8, 0.8), attack: 0.08 });
      }

      const BIRD_KINDS = [
        { body: '#8a9a4a', belly: '#f1cf3b', head: '#24262a', cheek: '#f4f1e6' }, // great tit (sjenica)
        { body: '#8b6a4a', belly: '#e0743a', head: '#8b6a4a', cheek: '#e0743a' }, // robin (crvendać)
        { body: '#9b7a55', belly: '#cfc4b0', head: '#7f7b78', cheek: '#e8e0d0' }, // sparrow (vrabac)
      ];
      function updateBirds(dt, fine) {
        const f = feederAt();
        // seeds in the tray
        if (S.feeder > 0) {
          g.fillStyle = tint('#c9a56a');
          const n = Math.ceil(S.feeder * 8);
          for (let i = 0; i < n; i++) g.fillRect(f.x - 16 + i * 4, f.y + 7 - (i % 2), 3, 2);
        }
        birdClock -= dt;
        if (birdClock <= 0) {
          birdClock = 4 + Math.random() * 6;
          if (fine && S.feeder > 0 && birds.length < 3) {
            const slots = [[f.x - 12, f.y + 6], [f.x + 12, f.y + 6], [f.x - 44, f.y - 30], [f.x + 40, f.y - 52]];
            const free = slots.filter((sl) => !birds.some((b) => b.sx === sl[0]));
            if (free.length) {
              const sl = free[Math.floor(Math.random() * free.length)];
              const from = Math.random() < 0.5 ? X0() - 20 : X1() + 20;
              birds.push({ x: from, y: 120 + Math.random() * 60, sx: sl[0], sy: sl[1], mode: 'in', time: 0, kind: Math.floor(Math.random() * 3), ph: 0, peck: 0, counted: false });
            }
          }
        }
        for (let i = birds.length - 1; i >= 0; i--) {
          const b = birds[i];
          b.ph += dt * 18;
          if (b.mode === 'in' || b.mode === 'out') {
            const tx = b.mode === 'in' ? b.sx : b.x < 512 ? X0() - 60 : X1() + 60;
            const ty = b.mode === 'in' ? b.sy : 80;
            const dx = tx - b.x;
            const dy = ty - b.y;
            const d = Math.hypot(dx, dy);
            const sp = 150;
            b.x += (dx / (d || 1)) * Math.min(d, sp * dt);
            b.y += (dy / (d || 1)) * Math.min(d, sp * dt) + Math.sin(b.ph * 0.4) * 0.8;
            b.left = dx < 0;
            if (b.mode === 'in' && d < 2) {
              b.mode = 'eat';
              b.time = 4 + Math.random() * 6;
              if (!b.counted) {
                b.counted = true;
                S.birds++;
                dirty = true;
              }
              chirp(b.x);
            }
            if (b.mode === 'out' && (b.x < X0() - 40 || b.x > X1() + 40)) {
              birds.splice(i, 1);
              continue;
            }
          } else {
            b.time -= dt;
            b.peck = Math.max(0, b.peck - dt * 4);
            if (Math.random() < dt * 1.2) {
              b.peck = 1;
              if (Math.abs(b.sy - f.y - 6) < 1) S.feeder = Math.max(0, S.feeder - 0.006);
            }
            if (Math.random() < dt * 0.15) chirp(b.x);
            if (b.time <= 0 || S.feeder <= 0) b.mode = 'out';
          }
          drawBird(b);
        }
      }
      function drawBird(b) {
        const K = BIRD_KINDS[b.kind];
        g.save();
        g.translate(b.x, b.y);
        if (b.left) g.scale(-1, 1);
        const flying = b.mode !== 'eat';
        g.fillStyle = tint(K.body);
        g.beginPath();
        g.moveTo(-7, -1);
        g.lineTo(-15, 2);
        g.lineTo(-14, 5);
        g.lineTo(-5, 3);
        g.closePath();
        g.fill();
        g.beginPath();
        g.ellipse(0, 0, 8, 5.5, -0.15, 0, TAU);
        g.fill();
        g.fillStyle = tint(K.belly);
        g.beginPath();
        g.ellipse(1.5, 2, 6, 3.4, -0.1, 0, TAU);
        g.fill();
        const hy = b.peck * 4;
        disc(g, 6, -4 + hy, 4.2, tint(K.head));
        disc(g, 6.5, -3 + hy, 2.2, tint(K.cheek));
        g.fillStyle = tint('#3a3128');
        g.beginPath();
        g.moveTo(9.8, -4.5 + hy);
        g.lineTo(13, -3.5 + hy);
        g.lineTo(9.8, -2.6 + hy);
        g.closePath();
        g.fill();
        disc(g, 7.6, -5 + hy, 0.9, '#141414');
        g.fillStyle = tint(K.body);
        g.beginPath();
        if (flying) {
          const up = Math.sin(b.ph) > 0;
          g.moveTo(-3, -2);
          g.lineTo(2, up ? -13 : 8);
          g.lineTo(5, -2);
        } else {
          g.moveTo(-6, -2);
          g.quadraticCurveTo(0, -4, 4, 0);
          g.quadraticCurveTo(-2, 3, -6, -2);
        }
        g.closePath();
        g.fill();
        if (!flying) {
          g.strokeStyle = tint('#5a4a3a');
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(-1, 5);
          g.lineTo(-1, 9);
          g.moveTo(2, 5);
          g.lineTo(2, 9);
          g.stroke();
        }
        g.restore();
      }
      function chirp(x) {
        const pan = clamp((x - 512) / 512, -0.8, 0.8);
        const base = 3000 + Math.random() * 900;
        const n = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) audio.tone(base * (i % 2 ? 0.8 : 1), { to: base * (i % 2 ? 0.7 : 1.15), dur: 0.07, vol: 0.022, when: i * 0.12, pan });
      }

      // --------------------------------------------------------- ambience --

      let cricketClock = 1;
      let tapClock = 0;
      function ambience(dt, day, raining, winter) {
        if (!audio.hasBed()) return;
        bedClock -= dt;
        if (bedClock <= 0) {
          bedClock = 0.15;
          const inside = view === 'in';
          const fillLevel = can.filling ? 0.05 : inside ? 0 : 0.008;
          const rainLevel = raining && !winter ? Math.min(1, wet * 1.3) * (inside ? 0.7 : 1) : 0;
          const windLevel = inside ? (raining ? 0.25 : 0.05) : raining ? 0.6 : season === 'autumn' || winter ? 0.3 : 0.12;
          audio.setBed(rainLevel, windLevel, can.flow, fillLevel, 700 + S.can * 1600);
        }
        if (audio.muted()) return;
        if (view === 'in') {
          // rain on the plastic: small light taps over the hiss
          if (!raining || winter) return;
          tapClock -= dt;
          if (tapClock <= 0) {
            tapClock = 0.04 + Math.random() * (0.2 / Math.max(0.3, wet));
            audio.tone(1800 + Math.random() * 1600, { dur: 0.025, vol: 0.006 + Math.random() * 0.006, attack: 0.002, pan: Math.random() * 1.4 - 0.7 });
          }
          return;
        }
        if (raining) return;
        chirpClock -= dt;
        if (chirpClock <= 0) {
          chirpClock = 5 + Math.random() * 9;
          if (day && (season === 'spring' || season === 'summer')) {
            const x = X0() + Math.random() * (X1() - X0());
            if (Math.random() < 0.4) {
              // a blackbird's lower phrase (kos)
              const b = 1500 + Math.random() * 500;
              audio.tone(b, { to: b * 1.3, dur: 0.16, vol: 0.02, pan: (x - 512) / 600 });
              audio.tone(b * 1.2, { to: b * 0.9, dur: 0.2, vol: 0.02, when: 0.18, pan: (x - 512) / 600 });
              audio.tone(b * 1.5, { dur: 0.12, vol: 0.016, when: 0.42, pan: (x - 512) / 600 });
            } else chirp(x);
          }
        }
        if (!day && season === 'summer') {
          cricketClock -= dt;
          if (cricketClock <= 0) {
            cricketClock = 0.55 + Math.random() * 0.3;
            const pan = Math.sin(t * 0.1) * 0.5;
            for (let i = 0; i < 3; i++) audio.tone(4300, { dur: 0.035, vol: 0.012, when: i * 0.05, pan, attack: 0.004 });
          }
        }
      }

      // ------------------------------------------------------------ loop --

      function loop(now) {
        raf = requestAnimationFrame(loop);
        const busy = drag || can.flow > 0 || t - touchedAt < 4 || wet > 0 || fade > 0 || pops.length || flying.some((f) => f.on) || bees.length || birds.length;
        if (now - lastDraw < (busy ? FRAME_MS : CALM_MS)) return;
        const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 30;
        lastDraw = now;
        lastNow = now;
        if (built) frame(dt);
      }
      function start() {
        if (raf || !built) return;
        catchUp();
        refresh(true);
        if (!hintSet) setHint();
        lastNow = 0;
        lastDraw = 0;
        raf = requestAnimationFrame(loop);
        audio.startBed();
      }
      function stop() {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        audio.stopBed();
        save();
      }
      function save() {
        if (!dirty) return;
        dirty = false;
        store.set('state', S);
      }

      // ----------------------------------------------------------- input --

      function toBase(e) {
        const r = el.getBoundingClientRect();
        return [(e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / s];
      }
      function packetAt(x, y) {
        for (let i = 0; i < 6; i++) {
          const px = packetX(i);
          const lift = sel === packs()[i] ? 26 : 0;
          if (x >= px - 4 && x <= px + PACKET_W + 4 && y >= TRAY_Y - 10 - lift && y <= TRAY_Y + 72) return i;
        }
        return -1;
      }
      function canHit(x, y) {
        const [cx, cy] = canPoint(0, 36);
        if (Math.hypot(x - cx, y - cy) < 46) return true;
        const [hx, hy] = canPoint(0, 4);
        return Math.hypot(x - hx, y - hy) < 26;
      }

      function onDown(e) {
        if (!built) return;
        const [x, y] = toBase(e);
        touchedAt = t;
        audio.startBed();
        if (drag) {
          // a second finger: just a tap
          tapAt(x, y);
          return;
        }
        if (canHit(x, y)) {
          drag = { kind: 'can', id: e.pointerId };
          can.held = true;
          can.gx = can.x - x;
          can.gy = can.y - y;
          can.tx = can.x;
          can.ty = can.y;
          ctx.setBusy(true);
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            /* fine without */
          }
          audio.tone(340, { to: 300, dur: 0.12, vol: 0.04, type: 'triangle' });
          return;
        }
        const pk = packetAt(x, y);
        if (pk >= 0) {
          drag = { kind: 'packet', id: e.pointerId, k: packs()[pk], i: pk, x, y, x0: x, y0: y, moved: false };
          pressed = pk;
          refreshSprites();
          ctx.setBusy(true);
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            /* fine without */
          }
          audio.hiss({ freq: 3600, dur: 0.08, vol: 0.04, q: 0.8 });
          return;
        }
        tapAt(x, y);
      }

      function tapAt(x, y) {
        if (note && t < note.until && !note.closing) {
          dismissNote();
          return;
        }
        if (card > t && cardC && x > cardC.x && x < cardC.x + cardC.w && y > cardC.y && y < cardC.y + cardC.h) {
          card = 0;
          return;
        }
        if (Math.abs(x - BASKET_X) < 56 && y > BASKET_Y - 50 && y < BASKET_Y + 42) {
          if (card > t && cardC && cardC.x !== SIGN_X) card = 0;
          else openCard();
          audio.hiss({ freq: 1200, dur: 0.12, vol: 0.04, q: 0.7 });
          return;
        }
        if (x > SIGN_X - 4 && x < SIGN_X + SIGN_W + 4 && y > SIGN_Y - 24 && y < SIGN_Y + SIGN_H + 4) {
          if (card > t && cardC && cardC.x === SIGN_X) card = 0;
          else openNeeds();
          audio.tone(430, { to: 380, dur: 0.1, vol: 0.035, type: 'triangle' });
          return;
        }
        let best = null;
        let bd = 1e9;
        for (const p of pickables()) {
          const d = Math.hypot(x - p.x, y - p.y);
          if (d < p.r && d < bd) {
            bd = d;
            best = p;
          }
        }
        for (const c of chores()) {
          const d = Math.hypot(x - c.x, y - c.y);
          if (d < c.r && d < bd) {
            bd = d;
            best = c;
          }
        }
        if (best) {
          if (best.weed != null || best.snail) chore(best);
          else pick(best);
          return;
        }
        if (view === 'in') {
          if (x > 880 && y > 514) {
            goTo('out');
            return;
          }
        } else {
          if (feederSeason(month)) {
            const f = feederAt();
            if (Math.abs(x - f.x) < 34 && y > f.y - 30 && y < f.y + 20) {
              fillFeeder();
              return;
            }
          }
          for (const b of birds) {
            if (Math.hypot(x - b.x, y - b.y) < 26) {
              b.mode = 'out';
              chirp(b.x);
              return;
            }
          }
          for (const b of bees) {
            if (Math.hypot(x - b.x, y - b.y) < 24) {
              b.mode = 'leave';
              buzz(b.x);
              return;
            }
          }
          for (const f of flies) {
            if (Math.hypot(x - f.x, y - f.y) < 26) {
              f.sit = 0;
              f.tx = f.x + (Math.random() - 0.5) * 300;
              f.ty = f.y - 100;
              return;
            }
          }
          if (x > TUN_X0 + 4 && y > 508) {
            goTo('in');
            return;
          }
        }
        const i = hitSpot(x, y);
        if (i >= 0 && y > 330) {
          if (sel) sow(i, sel);
          else tapSpot(i);
          return;
        }
        if (view === 'out' && Math.hypot(x - TREE_X, y - (TREE_Y - 230)) < 170 && y < TREE_Y - 40) {
          shakeTree();
          return;
        }
        if (i >= 0) {
          if (sel) sow(i, sel);
          else tapSpot(i);
        }
      }

      function onMove(e) {
        if (!drag || e.pointerId !== drag.id) return;
        const [x, y] = toBase(e);
        touchedAt = t;
        if (drag.kind === 'can') {
          can.tx = clamp(x + can.gx, X0() + 90, X1() - 40);
          can.ty = clamp(y + can.gy, 90, 560);
        } else {
          drag.x = x;
          drag.y = y;
          if (Math.hypot(x - drag.x0, y - drag.y0) > 14) drag.moved = true;
        }
      }

      function onUp(e) {
        if (!drag || e.pointerId !== drag.id) return;
        const d = drag;
        drag = null;
        ctx.setBusy(false);
        if (d.kind === 'can') {
          can.held = false;
          audio.tone(300, { to: 260, dur: 0.1, vol: 0.03, type: 'triangle' });
          return;
        }
        pressed = -1;
        if (d.moved) {
          const i = hitSpot(d.x, d.y);
          if (i >= 0 && d.y > 330) {
            sel = d.k;
            sow(i, d.k);
          }
          refreshSprites();
          return;
        }
        sel = sel === d.k ? null : d.k;
        refreshSprites();
        if (sel) {
          say(view === 'out' && GROW[month] < 0.3 ? `${KINDS[sel].name}: dodirni gredicu za proljeće` : `${KINDS[sel].name}: dodirni mjesto u gredici`, 300, 400, 3);
        }
      }

      function onVisibility() {
        if (document.hidden) stop();
        else start();
      }
      const offSound = typeof ctx.sound.onChange === 'function'
        ? ctx.sound.onChange((m) => {
            if (m) audio.stopBed(true);
            else if (raf) audio.startBed();
          })
        : () => {};

      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);
      document.addEventListener('visibilitychange', onVisibility);

      // tests only: a read-only look inside, when a test asks for it
      const T = window.__nnCalmTest;
      if (T) {
        T.garden = {
          state: () => S,
          spot: (i) => ({ x: spotX(i) * s + ox, y: (SOIL_Y - 30) * s + oy }),
          packet: (k) => ({ x: (packetX(packs().indexOf(k)) + PACKET_W / 2) * s + ox, y: (TRAY_Y + 20) * s + oy }),
          can: () => ({ x: can.x * s + ox, y: (can.y + 36) * s + oy }),
          basket: () => ({ x: BASKET_X * s + ox, y: BASKET_Y * s + oy }),
          ripe: () => pickables().map((p) => ({ x: p.x * s + ox, y: p.y * s + oy })),
          feeder: () => {
            const f = feederAt();
            return { x: f.x * s + ox, y: f.y * s + oy };
          },
          advance: () => {
            catchUp();
            refresh(true);
          },
          view: (v) => {
            if (v) goTo(v);
            return view;
          },
          tunnel: () => ({ x: (TUN_X0 + 150) * s + ox, y: 560 * s + oy }),
          exit: () => ({ x: 946 * s + ox, y: 541 * s + oy }),
          sign: () => ({ x: (SIGN_X + SIGN_W / 2) * s + ox, y: (SIGN_Y + SIGN_H / 2) * s + oy }),
          note: () => (note && t < note.until ? note.lines : null),
          chores: () => chores().map((c) => ({ x: c.x * s + ox, y: c.y * s + oy, snail: !!c.snail })),
          needs: () => needs(),
          status: (i) => (SP()[i].kind ? statusOf(SP()[i]) : null),
          date: () => dateText(date),
          perf: () => ({ avg: perfN ? perfSum / perfN : 0, max: perfMax, n: perfN }),
          resetPerf: () => {
            perfSum = 0;
            perfN = 0;
            perfMax = 0;
          },
          step: (n, dt = 1 / 30) => {
            for (let i = 0; i < n; i++) if (built) frame(dt);
          },
        };
      }

      return () => {
        stop();
        audio.dispose();
        offSound();
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onUp);
        document.removeEventListener('visibilitychange', onVisibility);
        ctx.setBusy(false);
        fit.dispose();
        if (T && T.garden) delete T.garden;
        built = false;
      };
    },
  });
})();

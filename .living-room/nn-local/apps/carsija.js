/*
 * Čaršija Drive, for the living-room catalog (Raspberry Pi touchscreen, 1024x600).
 *
 * A friendly little taxi van in a sunny Bosnian river town. Fetch burek from
 * the bakery and ćevapi from the grill and bring them to the coloured houses,
 * or give a nana or a dedo a ride to the mosque, the market or the park.
 * Nobody can get hurt: people keep to sidewalks and plazas that the van can't
 * enter, and bumping into anything only stops you with a soft bonk.
 *
 * The town is painted once into 1024x640 tiles and only the visible tiles are
 * copied each frame. Physics run on a fixed 60 Hz step and drawing
 * interpolates between steps. Flat colours, crisp edges, hard shadows.
 */
(() => {
  'use strict';

  // ------------------------------------------------------------ world --

  const TAU = Math.PI * 2;
  const WW = 4096;
  const WH = 2560;
  const HALF = 36; // half a road
  const LANE = 18; // a lane's centre, from the road's centre
  const SW = 22; // sidewalk
  const CURB = HALF + SW;
  const JR = 44; // junction pad radius
  const RIVER_HALF = 96;
  const BANK = 24;
  const RIVER_ROAD = 172;
  const XS = [300, 760, 1400, 2040, 2700, 3260, 3800];
  const TOP_Y = 260;
  const MID_Y = 700;
  const S1_Y = 1900;
  const S2_Y = 2300;
  const riverY = (x) => 1290 + 55 * Math.sin(x / 620 + 0.6);
  const northY = (x) => riverY(x) - RIVER_ROAD;
  const southY = (x) => riverY(x) + RIVER_ROAD;
  const waveY = (x) => TOP_Y - 46 * Math.sin((Math.PI * (x - XS[4])) / (XS[6] - XS[4]));

  const ROOFS = ['#c95f3d', '#d46d45', '#bf563a', '#d8784c', '#c4583f'];
  const WALLS = ['#f5ecd8', '#f1e4c8', '#f7f1e3', '#ecdcc0', '#f3e6d0'];
  const SHUTTERS = ['#3f7d5a', '#7a4b2f', '#4a6f9c', '#8a5a3a'];
  // label: the place as it reads after 'do', 'kod' and 'iz' (genitive): 'do žute kuće'.
  const NAMED = [
    { id: 'yellow', label: 'žute kuće', color: '#f2c230', block: [1, 2, 'N1'], cx: 1080 },
    { id: 'pink', label: 'roze kuće', color: '#ef8fb0', block: [2, 3, 'N1'], cx: 1600 },
    { id: 'blue', label: 'plave kuće', color: '#4f8fd6', block: [4, 6, 'N1'], cx: 3050 },
    { id: 'green', label: 'zelene kuće', color: '#5fb35f', block: [0, 1, 'N2'], cx: 540 },
    { id: 'purple', label: 'ljubičaste kuće', color: '#9b7bd6', block: [4, 5, 'N2'], cx: 2980 },
    { id: 'orange', label: 'narandžaste kuće', color: '#f08a3c', block: [4, 5, 'S1'], cx: 2960 },
    { id: 'teal', label: 'tirkizne kuće', color: '#2fae9f', block: [1, 2, 'S2'], cx: 1100 },
  ];

  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function hash(x, y) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - ax - dx * t, py - ay - dy * t);
  }

  let WORLD = null;
  const world = () => WORLD || (WORLD = buildWorld());

  /** The town as data: roads, places, houses and trees. Painted later. */
  function buildWorld() {
    const R = rng(20261212);
    const pick = (a) => a[Math.floor(R() * a.length)];
    const nodes = [];
    const edges = [];
    const node = (x, y) => {
      const n = { id: nodes.length, x, y, adj: [], deg: 0 };
      nodes.push(n);
      return n;
    };
    function addEdge(a, b, pts, kind = 'road') {
      const cum = [0];
      let x0 = 1e9;
      let y0 = 1e9;
      let x1 = -1e9;
      let y1 = -1e9;
      for (let i = 0; i < pts.length; i++) {
        if (i) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        x0 = Math.min(x0, pts[i][0]);
        y0 = Math.min(y0, pts[i][1]);
        x1 = Math.max(x1, pts[i][0]);
        y1 = Math.max(y1, pts[i][1]);
      }
      const e = { id: edges.length, a, b, pts, cum, len: cum[cum.length - 1], kind, x0, y0, x1, y1 };
      edges.push(e);
      a.adj.push({ e, d: 1 });
      b.adj.push({ e, d: -1 });
      return e;
    }
    const line = (a, b, kind) => addEdge(a, b, [[a.x, a.y], [b.x, b.y]], kind);
    const curve = (a, b, cx, cy) => {
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const u = 1 - t;
        pts.push([u * u * a.x + 2 * u * t * cx + t * t * b.x, u * u * a.y + 2 * u * t * cy + t * t * b.y]);
      }
      return addEdge(a, b, pts);
    };
    const follow = (a, b, fy) => {
      const n = Math.max(4, Math.round(Math.abs(b.x - a.x) / 36));
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const x = a.x + ((b.x - a.x) * i) / n;
        pts.push([x, i === 0 ? a.y : i === n ? b.y : fy(x)]);
      }
      return addEdge(a, b, pts);
    };

    const A = [];
    [1, 2, 3, 4, 6].forEach((i) => (A[i] = node(XS[i], TOP_Y)));
    const B = XS.map((x) => node(x, MID_Y));
    const RN = XS.map((x) => node(x, northY(x)));
    const RS = XS.map((x) => node(x, southY(x)));
    const C = XS.map((x) => node(x, S1_Y));
    const D = [];
    [1, 2, 3, 4, 5].forEach((i) => (D[i] = node(XS[i], S2_Y)));

    curve(B[0], A[1], XS[0], TOP_Y);
    line(A[1], A[2]);
    line(A[2], A[3]);
    line(A[3], A[4]);
    follow(A[4], A[6], waveY);
    [1, 2, 3, 4, 6].forEach((i) => line(A[i], B[i]));
    for (let i = 0; i < 6; i++) line(B[i], B[i + 1]);
    for (let i = 0; i < 7; i++) line(B[i], RN[i]);
    for (let i = 0; i < 6; i++) follow(RN[i], RN[i + 1], northY);
    line(RN[1], RS[1], 'bridge');
    line(RN[3], RS[3], 'old');
    line(RN[5], RS[5], 'bridge');
    for (let i = 0; i < 6; i++) follow(RS[i], RS[i + 1], southY);
    for (let i = 0; i < 7; i++) line(RS[i], C[i]);
    for (let i = 0; i < 6; i++) line(C[i], C[i + 1]);
    curve(C[0], D[1], XS[0], S2_Y);
    for (let i = 1; i < 5; i++) line(D[i], D[i + 1]);
    curve(D[5], C[6], XS[6], S2_Y);
    [1, 2, 3, 4, 5].forEach((i) => line(C[i], D[i]));
    nodes.forEach((n) => (n.deg = n.adj.length));

    /** Distance to the nearest road centre (junction pads count as wider). */
    function roadDist(x, y) {
      let best = 1e9;
      for (const e of edges) {
        if (x < e.x0 - 200 || x > e.x1 + 200 || y < e.y0 - 200 || y > e.y1 + 200) continue;
        const p = e.pts;
        for (let i = 1; i < p.length; i++) {
          const d = segDist(x, y, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]);
          if (d < best) best = d;
        }
      }
      for (const n of nodes) {
        const d = Math.hypot(x - n.x, y - n.y) - (JR - HALF);
        if (d < best) best = d;
      }
      return best;
    }
    const inRiver = (x, y, m = 0) => Math.abs(y - riverY(x)) < RIVER_HALF + BANK + m;

    // What is built where, in 16 px cells, so trees and houses never overlap.
    const OW = WW / 16;
    const OH = WH / 16;
    const occ = new Uint8Array(OW * OH);
    const cells = (x, y, w, h, fn) => {
      const cx0 = Math.max(0, Math.floor(x / 16));
      const cy0 = Math.max(0, Math.floor(y / 16));
      const cx1 = Math.min(OW - 1, Math.floor((x + w) / 16));
      const cy1 = Math.min(OH - 1, Math.floor((y + h) / 16));
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) if (fn(cy * OW + cx)) return true;
      return false;
    };
    const mark = (x, y, w, h) => cells(x, y, w, h, (i) => void (occ[i] = 1));
    const taken = (x, y, w, h) => cells(x, y, w, h, (i) => occ[i] === 1);
    function clearRect(x, y, w, h) {
      if (x < 8 || y < 8 || x + w > WW - 8 || y + h > WH - 8) return false;
      for (let i = 0; i <= 2; i++) {
        for (let j = 0; j <= 2; j++) {
          const px = x + (w * i) / 2;
          const py = y + (h * j) / 2;
          if (roadDist(px, py) < CURB - 1 || inRiver(px, py, 4)) return false;
        }
      }
      return !taken(x, y, w, h);
    }

    const items = []; // things standing on the ground, painted back to front
    const grounds = []; // plazas, lawns and pitches, painted under the roads
    const pois = {};
    const add = (o) => (items.push(o), o);

    function addHouse(x, y, w, h, opt = {}) {
      const wallH = opt.named ? 20 : 16;
      if (!opt.force && !clearRect(x - 4, y - 4, w + 8, h + wallH + 8)) return null;
      mark(x - 6, y - 6, w + 12, h + wallH + 12);
      return add({
        type: 'house', x, y, w, h, wallH,
        wall: opt.wall || pick(WALLS),
        roof: pick(ROOFS),
        shutter: opt.shutter || pick(SHUTTERS),
        chimney: R() < 0.8 ? 0.2 + R() * 0.6 : -1,
        door: 0.25 + R() * 0.5,
        named: opt.named || null,
        z: y + h + wallH,
        x0: x - 4, y0: y - 4, x1: x + w + 14, y1: y + h + wallH + 14,
      });
    }

    const minOf = (f, a, b) => {
      let m = 1e9;
      for (let x = a; x <= b; x += 16) m = Math.min(m, f(x));
      return m;
    };
    const maxOf = (f, a, b) => -minOf((x) => -f(x), a, b);
    function blockRect(c0, c1, row) {
      const xa = XS[c0];
      const xb = XS[c1];
      let y0;
      let y1;
      if (row === 'N1') [y0, y1] = [TOP_Y + CURB, MID_Y - CURB];
      else if (row === 'N2') [y0, y1] = [MID_Y + CURB, minOf(northY, xa, xb) - CURB];
      else if (row === 'S1') [y0, y1] = [maxOf(southY, xa, xb) + CURB, S1_Y - CURB];
      else [y0, y1] = [S1_Y + CURB, S2_Y - CURB];
      return { x: xa + CURB, y: y0, w: xb - xa - 2 * CURB, h: y1 - y0, row };
    }
    /** The lane beside a block's bottom edge, nearest the block. */
    const laneBelow = (row, x) =>
      (row === 'N1' ? MID_Y : row === 'N2' ? northY(x) : row === 'S1' ? S1_Y : S2_Y) - LANE;

    function rowFill(b, top) {
      let x = b.x + 4 + R() * 16;
      while (x < b.x + b.w - 74) {
        const w = 70 + Math.floor(R() * 30);
        const h = 52 + Math.floor(R() * 14);
        if (x + w > b.x + b.w - 4) break;
        const y = top ? b.y + 4 : b.y + b.h - h - 16 - 4;
        if (addHouse(x, y, w, h)) x += w + 22 + R() * 34;
        else x += 22;
      }
    }
    function fillBlock(b) {
      rowFill(b, false);
      if (b.h > 190) rowFill(b, true);
      if (b.h > 230) {
        for (let k = 0; k < 2; k++) {
          const w = 54 + R() * 30;
          const h = 30 + R() * 10;
          const x = b.x + 20 + R() * (b.w - w - 40);
          const y = b.y + b.h / 2 - h / 2 + (R() - 0.5) * 30;
          if (clearRect(x, y, w, h)) {
            mark(x, y, w, h);
            add({ type: 'garden', x, y, w, h, z: y, x0: x, y0: y, x1: x + w, y1: y + h });
          }
        }
      }
    }
    function placeTree(x, y, r, kind = 0) {
      mark(x - r * 0.7, y - r * 0.7, r * 1.4, r * 1.4);
      add({ type: 'tree', x, y, r, kind, tint: R(), z: y + r * 0.6, x0: x - r - 2, y0: y - r - 2, x1: x + r * 1.5, y1: y + r * 1.8 });
    }

    // Named houses first, so the rows fill in around them.
    for (const n of NAMED) {
      const b = blockRect(n.block[0], n.block[1], n.block[2]);
      const w = 96;
      const h = 62;
      const y = b.y + b.h - h - 20 - 4;
      const o = addHouse(n.cx - w / 2, y, w, h, { named: n.id, wall: n.color, shutter: '#ffffff', force: true });
      pois[n.id] = { id: n.id, label: n.label, kind: 'house', color: n.color, x: n.cx, y: y + h / 2, rect: o, spot: { x: n.cx, y: laneBelow(b.row, n.cx) } };
    }

    // The čaršija: a cobbled plaza with little wooden shops and a fountain kiosk.
    {
      const b = blockRect(2, 3, 'N2');
      grounds.push({ type: 'cobble', ...b });
      mark(b.x, b.y, b.w, b.h);
      const n = Math.floor((b.w - 8) / 64);
      const SHOP = ['#b5653f', '#a65a3a', '#c07a45'];
      const AWN = ['#d9534f', '#3f8f6b', '#e0a030', '#4f7fbf', '#c0507a'];
      for (let i = 0; i < n; i++) {
        const x = b.x + 6 + i * 64;
        add({ type: 'shop', x, y: b.y + 4, w: 58, h: 36, wallH: 22, roof: pick(SHOP), awning: AWN[i % AWN.length], z: b.y + 62, x0: x - 4, y0: b.y, x1: x + 70, y1: b.y + 80 });
      }
      for (let i = 0; i < n; i++) {
        if (i >= 2 && i < n - 2) continue;
        const x = b.x + 6 + i * 64;
        const y = b.y + b.h - 62;
        add({ type: 'shop', x, y, w: 58, h: 36, wallH: 22, roof: pick(SHOP), awning: AWN[(i + 2) % AWN.length], z: y + 58, x0: x - 4, y0: y - 4, x1: x + 70, y1: y + 76 });
      }
      const kx = b.x + b.w / 2;
      const ky = b.y + b.h / 2 + 8;
      add({ type: 'kiosk', x: kx, y: ky, z: ky + 20, x0: kx - 50, y0: ky - 60, x1: kx + 50, y1: ky + 50 });
      const stalls = [[-150, -26], [118, -26], [-150, 52], [118, 52]];
      stalls.forEach(([dx, dy], i) => {
        const x = kx + dx;
        const y = ky + dy;
        add({ type: 'stall', x, y, w: 40, h: 26, color: AWN[(i * 2 + 1) % AWN.length], goods: i, z: y + 30, x0: x - 4, y0: y - 4, x1: x + 50, y1: y + 44 });
      });
      placeTree(b.x + 62, ky + 6, 26, 1);
      placeTree(b.x + b.w - 62, ky + 6, 26, 1);
      pois.market = { id: 'market', label: 'pijace', kind: 'place', x: kx, y: ky, spot: { x: kx, y: MID_Y + LANE } };
      pois._bazaar = { rect: b, kx, ky };
    }

    // The mosque: a domed hall, a slim minaret, a courtyard with a fountain.
    {
      const b = blockRect(3, 4, 'N2');
      grounds.push({ type: 'court', ...b });
      mark(b.x, b.y, b.w, b.h);
      const hx = b.x + 250;
      const hy = b.y + 26;
      const hw = 164;
      const hh = 104;
      add({ type: 'mosque', x: hx, y: hy, w: hw, h: hh, wallH: 30, z: hy + hh + 30, x0: hx - 10, y0: hy - 10, x1: hx + hw + 30, y1: hy + hh + 50 });
      const mx = hx - 18;
      const my = hy + hh + 26;
      add({ type: 'minaret', x: mx, y: my, z: my + 1, x0: mx - 16, y0: my - 170, x1: mx + 110, y1: my + 50 });
      const fx = b.x + 118;
      const fy = b.y + 150;
      add({ type: 'sadrvan', x: fx, y: fy, z: fy + 16, x0: fx - 36, y0: fy - 40, x1: fx + 40, y1: fy + 40 });
      placeTree(b.x + 46, b.y + 48, 26, 0);
      placeTree(b.x + b.w - 50, b.y + 52, 28, 0);
      placeTree(b.x + b.w - 70, b.y + b.h - 46, 24, 0);
      placeTree(b.x + 40, b.y + b.h - 40, 22, 0);
      const sx = hx + hw / 2;
      pois.mosque = { id: 'mosque', label: 'džamije', kind: 'place', x: sx, y: hy + hh / 2, spot: { x: sx, y: northY(sx) - LANE } };
    }

    // The bakery (buregdžinica), facing the street below its block.
    {
      const b = blockRect(1, 2, 'S1');
      const w = 156;
      const h = 62;
      const x = 1065 - w / 2;
      const y = b.y + b.h - h - 26 - 4;
      mark(x - 6, y - 6, w + 12, h + 38);
      add({ type: 'store', sign: 'BUREK', x, y, w, h, wallH: 26, roof: '#a85636', awning: '#d9534f', z: y + h + 26, x0: x - 4, y0: y - 30, x1: x + w + 14, y1: y + h + 40, chimney: true });
      pois.bakery = { id: 'bakery', label: 'pekare', kind: 'shop', x: 1065, y: y + h / 2, chimney: [x + w * 0.78, y + h * 0.3], spot: { x: 1065, y: S1_Y - LANE } };
      fillBlock(b);
    }

    // The grill house (ćevabdžinica) with umbrellas on its terrace.
    {
      const b = blockRect(3, 4, 'S2');
      const w = 146;
      const h = 62;
      const x = 2370 - w / 2;
      const y = b.y + b.h - h - 26 - 4;
      mark(x - 6, y - 6, w + 12, h + 38);
      add({ type: 'store', sign: 'ĆEVAPI', x, y, w, h, wallH: 26, roof: '#8f4a32', awning: '#3f8f6b', z: y + h + 26, x0: x - 4, y0: y - 30, x1: x + w + 14, y1: y + h + 40, chimney: true });
      for (let i = 0; i < 3; i++) {
        const ux = x + w + 40 + (i % 2) * 52;
        const uy = y + 18 + i * 30;
        mark(ux - 20, uy - 20, 40, 40);
        add({ type: 'umbrella', x: ux, y: uy, color: i % 2 ? '#3f8f6b' : '#e0a030', z: uy + 20, x0: ux - 24, y0: uy - 24, x1: ux + 30, y1: uy + 30 });
      }
      pois.grill = { id: 'grill', label: 'ćevabdžinice', kind: 'shop', x: 2370, y: y + h / 2, chimney: [x + w * 0.22, y + h * 0.3], spot: { x: 2370, y: S2_Y - LANE } };
      fillBlock(b);
    }

    // The park: lawn, paths, a pond, a playground and benches.
    {
      const b = blockRect(2, 3, 'S1');
      grounds.push({ type: 'park', ...b });
      mark(b.x, b.y, b.w, b.h);
      const px = b.x + 340;
      const py = b.y + b.h / 2 + 10;
      add({ type: 'pond', x: px, y: py, rx: 84, ry: 52, z: py - 60, x0: px - 90, y0: py - 60, x1: px + 90, y1: py + 60 });
      add({ type: 'playground', x: b.x + 34, y: b.y + 40, w: 132, h: 96, z: b.y + 40, x0: b.x + 30, y0: b.y + 30, x1: b.x + 180, y1: b.y + 150 });
      [[b.x + 70, b.y + b.h - 56], [b.x + 200, b.y + b.h - 40]].forEach(([x, y]) => add({ type: 'flowers', x, y, w: 70, h: 26, z: y, x0: x, y0: y, x1: x + 70, y1: y + 26 }));
      [[px - 40, py - 82, 0], [px + 60, py + 74, 0], [b.x + 200, b.y + 60, 1]].forEach(([x, y, v]) => add({ type: 'bench', x, y, v, z: y + 8, x0: x - 20, y0: y - 10, x1: x + 24, y1: y + 14 }));
      const trees = [[b.x + 24, b.y + b.h - 20], [b.x + 230, b.y + 26], [b.x + 300, b.y + 30], [b.x + b.w - 26, b.y + 30], [b.x + b.w - 30, b.y + 110], [b.x + b.w - 26, b.y + b.h - 30], [b.x + 470, b.y + b.h - 26], [b.x + 230, b.y + 150], [b.x + 24, b.y + 170]];
      trees.forEach(([x, y], i) => placeTree(x, y, 20 + (i % 3) * 4, i % 4 === 0 ? 2 : 0));
      pois.park = { id: 'park', label: 'parka', kind: 'place', x: b.x + b.w / 2, y: b.y + b.h / 2, spot: { x: XS[2] + LANE, y: b.y + b.h / 2 } };
      pois._park = { rect: b, pond: [px, py] };
    }

    // A small football pitch for the neighbourhood kids.
    {
      const b = blockRect(5, 6, 'S1');
      const w = 300;
      const h = 170;
      const x = b.x + (b.w - w) / 2;
      const y = b.y + (b.h - h) / 2;
      grounds.push({ type: 'pitch', x, y, w, h });
      mark(x - 10, y - 10, w + 20, h + 20);
      pois._pitch = { x, y, w, h };
      fillBlock(b);
    }

    // A plum orchard with a farmhouse.
    {
      const b = blockRect(3, 4, 'N1');
      addHouse(b.x + 8, b.y + 8, 96, 64, { force: true });
      for (let gx = b.x + 150; gx < b.x + b.w - 20; gx += 54) {
        for (let gy = b.y + 30; gy < b.y + b.h - 20; gy += 52) placeTree(gx, gy, 15, 3);
      }
      fillBlock(b);
    }

    // Everything else: neighbourhoods of red roofs.
    [[0, 1, 'N1'], [1, 2, 'N1'], [2, 3, 'N1'], [4, 6, 'N1'], [0, 1, 'N2'], [1, 2, 'N2'], [4, 5, 'N2'], [5, 6, 'N2'],
      [0, 1, 'S1'], [3, 4, 'S1'], [4, 5, 'S1'], [0, 1, 'S2'], [1, 2, 'S2'], [2, 3, 'S2'], [4, 5, 'S2'], [5, 6, 'S2']]
      .forEach(([a, b2, row]) => fillBlock(blockRect(a, b2, row)));

    // Trees wherever there is room: a forest around the town, gardens inside.
    for (let gy = 20; gy < WH - 10; gy += 40) {
      for (let gx = 20; gx < WW - 10; gx += 40) {
        const h1 = hash(gx, gy);
        const x = gx + (hash(gy, gx) - 0.5) * 26;
        const y = gy + (h1 - 0.5) * 26;
        const outside = x < XS[0] - 40 || x > XS[6] + 40 || y < TOP_Y - 40 || y > S2_Y + 40;
        if (h1 > (outside ? 0.92 : 0.3)) continue;
        const r = outside ? 20 + hash(gx + 7, gy) * 10 : 15 + hash(gx + 7, gy) * 8;
        if (roadDist(x, y) < CURB + r * 0.7 || inRiver(x, y, r * 0.5)) continue;
        if (taken(x - r * 0.6, y - r * 0.6, r * 1.2, r * 1.2)) continue;
        placeTree(x, y, r, outside && hash(gx, gy + 3) < 0.3 ? 4 : hash(gx, gy + 5) < 0.12 ? 1 : 0);
      }
    }
    items.sort((a, b) => a.z - b.z);

    // Coins along the lanes of quiet straight streets.
    const coins = [];
    const straight = edges.filter((e) => e.pts.length === 2 && e.kind === 'road' && e.len > 300);
    const R2 = rng(99);
    for (let k = 0; k < 18; k++) {
      const e = straight[Math.floor(R2() * straight.length)];
      if (coins.some((c) => c.e === e)) continue;
      const side = R2() < 0.5 ? 1 : -1;
      for (let j = -1; j <= 1; j++) {
        const p = lanePoint(e, side, e.len / 2 + j * 40);
        coins.push({ e, x: p.x, y: p.y, at: -1 });
      }
    }

    // Sidewalks people walk along, and plaza spots they wander between.
    const walks = [];
    for (const e of straight) {
      for (const side of [1, -1]) {
        const [ax, ay] = e.pts[0];
        const [bx, by] = e.pts[1];
        const tx = (bx - ax) / e.len;
        const ty = (by - ay) / e.len;
        const off = (HALF + SW / 2) * side;
        const s0 = JR + SW + 14;
        const s1 = e.len - JR - SW - 14;
        walks.push({ x0: ax + tx * s0 - ty * off, y0: ay + ty * s0 + tx * off, x1: ax + tx * s1 - ty * off, y1: ay + ty * s1 + tx * off });
      }
    }
    const bz = pois._bazaar;
    const pk = pois._park;
    const pt = pois._pitch;
    const plazas = [
      { n: 5, kids: true, pts: [[0.15, 0.25], [0.5, 0.5], [0.85, 0.3], [0.2, 0.75], [0.8, 0.75], [0.35, 0.4], [0.65, 0.6]].map(([fx, fy]) => [pt.x + pt.w * fx, pt.y + pt.h * fy]) },
      { n: 6, pts: [[-110, -50], [80, -50], [-60, 24], [60, 30], [0, 90], [-200, 20], [200, 20], [-90, 100], [100, 100]].map(([dx, dy]) => [bz.kx + dx, bz.ky + dy]) },
      { n: 4, pts: [[80, 230], [200, 120], [430, 60], [460, 250], [260, 270], [180, 210]].map(([dx, dy]) => [pk.rect.x + dx, pk.rect.y + dy]) },
    ];

    return { nodes, edges, items, grounds, pois, coins, walks, plazas, roadDist };
  }

  /** A point on a lane: side 1 is the right-hand lane going a to b. */
  function lanePoint(e, side, s) {
    const p = edgeAt(e, s);
    return { x: p.x - p.ty * LANE * side, y: p.y + p.tx * LANE * side };
  }

  /** Position and unit tangent at distance s along an edge from a to b. */
  function edgeAt(e, s) {
    const { pts, cum } = e;
    if (s <= 0) s = 0;
    if (s >= e.len) s = e.len;
    let i = 1;
    while (i < pts.length - 1 && cum[i] < s) i++;
    const l = cum[i] - cum[i - 1] || 1;
    const t = (s - cum[i - 1]) / l;
    const ax = pts[i - 1][0];
    const ay = pts[i - 1][1];
    const tx = (pts[i][0] - ax) / l;
    const ty = (pts[i][1] - ay) / l;
    return { x: ax + (pts[i][0] - ax) * t, y: ay + (pts[i][1] - ay) * t, tx, ty };
  }

  // ---------------------------------------------------------- painting --
  // Everything here draws in world pixels onto a tile, once.

  let FONT = 'sans-serif';
  const SHADOW = 'rgba(70, 52, 30, 0.2)';
  const C = {
    grass: '#a6c96e', grass2: '#9bbf63', grass3: '#b2d27b',
    water: '#57a6c6', water2: '#63b1cf', ripple: '#8fcfe4', bank: '#d6c7a4', bankLine: '#c2b28c',
    walk: '#e8dcc0', walkEdge: '#c9b893', curb: '#d3c4a3', road: '#6e7280', dash: '#f2e8c8',
  };
  const shades = new Map();
  function shade(hex, k) {
    const key = hex + k;
    let v = shades.get(key);
    if (v) return v;
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k));
    v = `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
    shades.set(key, v);
    return v;
  }
  const rr = (q, x, y, w, h, r) => {
    q.beginPath();
    q.roundRect(x, y, w, h, r);
  };
  const circ = (q, x, y, r) => {
    q.beginPath();
    q.arc(x, y, r, 0, TAU);
  };
  function poly(q, pts) {
    q.beginPath();
    q.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) q.lineTo(pts[i], pts[i + 1]);
    q.closePath();
  }
  /** A crescent opening to the right. */
  function crescent(q, x, y, r) {
    q.beginPath();
    q.arc(x, y, r, 0.8957, TAU - 0.8957);
    q.arc(x + r * 0.45, y, r * 0.8, -1.35, 1.35, true);
    q.closePath();
  }

  function paintRoof(q, x, y, w, h, roof) {
    const r = Math.min(h, w) / 2;
    const lx = x + r;
    const rx = x + w - r;
    const my = y + h / 2;
    q.fillStyle = roof;
    q.fillRect(x, y, w, h);
    q.fillStyle = shade(roof, 0.1);
    poly(q, [x, y, x + w, y, rx, my, lx, my]);
    q.fill();
    q.strokeStyle = shade(roof, -0.12);
    q.lineWidth = 1;
    q.beginPath();
    for (let ty = y + 6; ty < y + h - 2; ty += 6) {
      q.moveTo(x + 2, ty + 0.5);
      q.lineTo(x + w - 2, ty + 0.5);
    }
    q.stroke();
    q.fillStyle = shade(roof, 0.2);
    poly(q, [x, y, lx, my, x, y + h]);
    q.fill();
    q.fillStyle = shade(roof, -0.16);
    poly(q, [x + w, y, rx, my, x + w, y + h]);
    q.fill();
    q.strokeStyle = shade(roof, 0.32);
    q.lineWidth = 2;
    q.beginPath();
    q.moveTo(lx, my);
    q.lineTo(rx, my);
    q.stroke();
    q.strokeStyle = shade(roof, -0.32);
    q.lineWidth = 1.5;
    q.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
  }

  function paintWall(q, x, y, w, h, wall) {
    q.fillStyle = wall;
    q.fillRect(x, y, w, h);
    q.fillStyle = shade(wall, -0.22);
    q.fillRect(x, y + h - 3, w, 3);
  }

  function paintHouse(q, o) {
    const { x, y, w, h, wallH } = o;
    q.fillStyle = SHADOW;
    rr(q, x + 8, y + 8, w, h + wallH, 3);
    q.fill();
    const wx = x + 4;
    const ww = w - 8;
    const wy = y + h;
    paintWall(q, wx, wy - 2, ww, wallH + 2, o.wall);
    const dx = wx + 6 + (ww - 24) * o.door;
    q.fillStyle = o.named ? '#ffffff' : '#8a5a3a';
    q.fillRect(dx, wy + wallH - 14, 12, 13);
    if (o.named) {
      q.fillStyle = o.wall;
      q.fillRect(dx + 3, wy + wallH - 11, 6, 4);
    }
    const n = Math.max(1, Math.floor((ww - 16) / 24));
    for (let i = 0; i < n; i++) {
      const cx = wx + 8 + ((ww - 16) * (i + 0.5)) / n;
      if (Math.abs(cx - dx - 6) < 14) continue;
      q.fillStyle = o.shutter;
      q.fillRect(cx - 9, wy + 3, 4, 9);
      q.fillRect(cx + 5, wy + 3, 4, 9);
      q.fillStyle = '#5d7d96';
      q.fillRect(cx - 4.5, wy + 3, 9, 9);
      q.fillStyle = '#ffffff';
      q.fillRect(cx - 0.5, wy + 3, 1, 9);
    }
    paintRoof(q, x, y, w, h, o.roof);
    if (o.chimney >= 0) {
      const cx = x + w * o.chimney;
      const cy = y + h * 0.18;
      q.fillStyle = '#d9c9b0';
      q.fillRect(cx, cy, 9, 11);
      q.fillStyle = '#6b5a4a';
      q.fillRect(cx + 2, cy + 2, 5, 3);
    }
  }

  function awning(q, x, y, w, h, color) {
    const n = Math.max(2, Math.round(w / 8));
    for (let i = 0; i < n; i++) {
      q.fillStyle = i % 2 ? '#fbf6ea' : color;
      q.fillRect(x + (w * i) / n, y, w / n + 0.5, h);
    }
    q.fillStyle = shade(color, -0.25);
    q.fillRect(x, y + h - 2, w, 2);
  }

  function paintShop(q, o) {
    const { x, y, w, h, wallH } = o;
    q.fillStyle = SHADOW;
    q.fillRect(x + 7, y + 7, w, h + wallH);
    q.fillStyle = '#7d5232';
    q.fillRect(x + 2, y + h - 2, w - 4, wallH + 2);
    q.fillStyle = '#4a3020';
    q.fillRect(x + 10, y + h + 9, w - 20, wallH - 10);
    const goods = ['#e05a3a', '#f0b030', '#6aa84f', '#e0803a'];
    for (let i = 0; i < 5; i++) {
      q.fillStyle = goods[(i + (x | 0)) % 4];
      circ(q, x + 15 + i * ((w - 30) / 4), y + h + wallH - 4, 3);
      q.fill();
    }
    awning(q, x + 4, y + h + 1, w - 8, 9, o.awning);
    q.fillStyle = o.roof;
    q.fillRect(x, y, w, h);
    q.fillStyle = shade(o.roof, 0.14);
    q.fillRect(x, y, w, h / 2);
    q.strokeStyle = shade(o.roof, -0.2);
    q.lineWidth = 1;
    q.beginPath();
    for (let tx = x + 5; tx < x + w; tx += 5) {
      q.moveTo(tx + 0.5, y + 1);
      q.lineTo(tx + 0.5, y + h - 1);
    }
    q.stroke();
    q.strokeStyle = shade(o.roof, -0.35);
    q.lineWidth = 1.5;
    q.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
  }

  function paintStore(q, o) {
    const { x, y, w, h, wallH } = o;
    q.fillStyle = SHADOW;
    q.fillRect(x + 8, y + 8, w, h + wallH);
    paintWall(q, x + 4, y + h - 2, w - 8, wallH + 2, '#f3e6cc');
    q.fillStyle = '#5d7d96';
    q.fillRect(x + 14, y + h + 11, w * 0.28, wallH - 14);
    q.fillRect(x + w - 14 - w * 0.28, y + h + 11, w * 0.28, wallH - 14);
    q.fillStyle = '#7a4b2f';
    q.fillRect(x + w / 2 - 8, y + h + 8, 16, wallH - 9);
    awning(q, x + 6, y + h, w - 12, 9, o.awning);
    paintRoof(q, x, y, w, h, o.roof);
    q.fillStyle = '#d9c9b0';
    q.fillRect(x + w * (o.sign === 'BUREK' ? 0.78 : 0.22) - 5, y + h * 0.3 - 6, 11, 12);
    q.fillStyle = '#5a4a3a';
    q.fillRect(x + w * (o.sign === 'BUREK' ? 0.78 : 0.22) - 3, y + h * 0.3 - 4, 7, 4);
    q.font = `600 16px ${FONT}`;
    const tw = q.measureText(o.sign).width;
    const bw = tw + 22;
    const bx = x + w / 2 - bw / 2;
    const by = y + h - 18;
    q.fillStyle = '#3b2a20';
    rr(q, bx, by, bw, 24, 5);
    q.fill();
    q.fillStyle = '#fbefd0';
    q.textAlign = 'center';
    q.textBaseline = 'middle';
    q.fillText(o.sign, x + w / 2, by + 13);
  }

  function paintKiosk(q, o) {
    const { x, y } = o;
    const oct = (cx, cy, r) => {
      const p = [];
      for (let i = 0; i < 8; i++) p.push(cx + r * Math.cos((i + 0.5) * (TAU / 8)), cy + r * Math.sin((i + 0.5) * (TAU / 8)));
      poly(q, p);
    };
    q.fillStyle = SHADOW;
    oct(x + 10, y + 8, 34);
    q.fill();
    q.fillStyle = '#efe5cf';
    oct(x, y + 4, 34);
    q.fill();
    q.strokeStyle = '#cdbd9b';
    q.lineWidth = 2;
    q.stroke();
    q.fillStyle = '#93673c';
    q.fillRect(x - 22, y - 26, 44, 30);
    q.fillStyle = '#6e4a2a';
    for (let i = 0; i < 5; i++) q.fillRect(x - 20 + i * 10, y - 24, 3, 26);
    q.fillStyle = '#b8874f';
    q.fillRect(x - 22, y + 2, 44, 3);
    q.fillStyle = '#4f8f7c';
    oct(x, y - 30, 28);
    q.fill();
    q.fillStyle = '#62a58f';
    oct(x - 3, y - 33, 19);
    q.fill();
    q.fillStyle = '#7cbba6';
    circ(q, x - 3, y - 36, 9);
    q.fill();
    q.fillStyle = '#d4a72c';
    q.fillRect(x - 1, y - 54, 3, 12);
    crescent(q, x, y - 58, 5);
    q.fill();
  }

  function paintStall(q, o) {
    const { x, y, w, h } = o;
    q.fillStyle = SHADOW;
    q.fillRect(x + 5, y + 5, w, h + 8);
    q.fillStyle = '#8a5a3a';
    q.fillRect(x, y + h - 2, w, 10);
    const goods = [['#e04a3a', '#d33a2a'], ['#f39a2a', '#e8862a'], ['#5aa845', '#7fbf3f'], ['#e8c13a', '#d9483a']][o.goods % 4];
    for (let i = 0; i < 6; i++) {
      q.fillStyle = goods[i % 2];
      circ(q, x + 5 + i * ((w - 10) / 5), y + h + 3, 3.2);
      q.fill();
    }
    const n = 5;
    for (let i = 0; i < n; i++) {
      q.fillStyle = i % 2 ? '#fbf6ea' : o.color;
      q.fillRect(x + (w * i) / n, y, w / n + 0.5, h);
    }
    q.strokeStyle = shade(o.color, -0.3);
    q.lineWidth = 1.5;
    q.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
  }

  function paintMosque(q, o) {
    const { x, y, w, h, wallH } = o;
    const cx = x + w / 2;
    const cy = y + h / 2 - 4;
    q.fillStyle = SHADOW;
    q.fillRect(x + 10, y + 10, w, h + wallH);
    circ(q, cx + 12, cy - 2, 50);
    q.fill();
    // Walls with arched windows and the porch's three arches.
    paintWall(q, x + 2, y + h - 2, w - 4, wallH + 2, '#f6f1e6');
    const arch = (ax, ay, aw, ah, color) => {
      q.fillStyle = color;
      q.beginPath();
      q.moveTo(ax, ay + ah);
      q.lineTo(ax, ay + aw / 2);
      q.arc(ax + aw / 2, ay + aw / 2, aw / 2, Math.PI, 0);
      q.lineTo(ax + aw, ay + ah);
      q.closePath();
      q.fill();
    };
    for (let i = 0; i < 3; i++) arch(cx - 52 + i * 38, y + h + 5, 28, wallH - 8, '#6f8598');
    arch(x + 10, y + h + 6, 10, 14, '#4f6578');
    arch(x + w - 20, y + h + 6, 10, 14, '#4f6578');
    // Flat roof, the drum and the big lead dome.
    q.fillStyle = '#ddd6c6';
    q.fillRect(x, y, w, h);
    q.strokeStyle = '#b9b09d';
    q.lineWidth = 2;
    q.strokeRect(x + 1, y + 1, w - 2, h - 2);
    for (let i = 0; i < 3; i++) {
      const px = cx - 38 + i * 38;
      const py = y + h - 10;
      q.fillStyle = '#e9e3d6';
      q.fillRect(px - 13, py - 6, 26, 8);
      q.fillStyle = '#7f95a8';
      circ(q, px, py - 8, 12);
      q.fill();
      q.fillStyle = '#9fb3c4';
      circ(q, px - 3, py - 11, 6);
      q.fill();
    }
    q.fillStyle = '#e9e3d6';
    q.fillRect(cx - 46, cy - 14, 92, 22);
    q.fillStyle = '#c9c0ad';
    for (let i = 0; i < 7; i++) q.fillRect(cx - 40 + i * 13, cy - 8, 5, 10);
    q.fillStyle = '#7f95a8';
    circ(q, cx, cy - 16, 44);
    q.fill();
    q.fillStyle = '#93a8ba';
    circ(q, cx - 9, cy - 24, 30);
    q.fill();
    q.fillStyle = '#b3c4d2';
    circ(q, cx - 18, cy - 33, 12);
    q.fill();
    q.fillStyle = '#d4a72c';
    q.fillRect(cx - 1.5, cy - 74, 3, 16);
    crescent(q, cx, cy - 78, 6);
    q.fill();
  }

  function paintMinaret(q, o) {
    const { x, y } = o;
    q.fillStyle = SHADOW;
    poly(q, [x - 8, y, x + 8, y, x + 98, y + 38, x + 84, y + 40]);
    q.fill();
    const shaft = (top, bottom, half) => {
      q.fillStyle = '#f7f3ea';
      q.fillRect(x - half, top, half, bottom - top);
      q.fillStyle = '#ddd4c3';
      q.fillRect(x, top, half, bottom - top);
    };
    shaft(y - 26, y, 13);
    q.fillStyle = '#c9bfa9';
    q.fillRect(x - 13, y - 3, 26, 3);
    shaft(y - 128, y - 26, 8);
    q.fillStyle = '#c9bfa9';
    q.fillRect(x - 14, y - 108, 28, 9);
    q.fillStyle = '#e4dccb';
    q.fillRect(x - 14, y - 110, 28, 3);
    q.fillStyle = '#7f95a8';
    poly(q, [x - 10, y - 128, x, y - 176, x, y - 128]);
    q.fill();
    q.fillStyle = '#64798c';
    poly(q, [x, y - 176, x + 10, y - 128, x, y - 128]);
    q.fill();
    q.fillStyle = '#d4a72c';
    q.fillRect(x - 1, y - 186, 2.5, 12);
    crescent(q, x + 0.5, y - 190, 5);
    q.fill();
  }

  function paintSadrvan(q, o) {
    const { x, y } = o;
    q.fillStyle = SHADOW;
    circ(q, x + 7, y + 7, 26);
    q.fill();
    q.fillStyle = '#e4dccb';
    circ(q, x, y, 26);
    q.fill();
    q.fillStyle = '#5aa9c9';
    circ(q, x, y, 19);
    q.fill();
    q.fillStyle = '#7fc2db';
    circ(q, x - 4, y - 4, 9);
    q.fill();
    q.fillStyle = '#7f95a8';
    circ(q, x, y - 6, 11);
    q.fill();
    q.fillStyle = '#a3b6c6';
    circ(q, x - 3, y - 9, 5);
    q.fill();
  }

  function paintUmbrella(q, o) {
    const { x, y } = o;
    q.fillStyle = SHADOW;
    circ(q, x + 6, y + 6, 18);
    q.fill();
    for (let i = 0; i < 8; i++) {
      q.fillStyle = i % 2 ? '#fbf6ea' : o.color;
      q.beginPath();
      q.moveTo(x, y);
      q.arc(x, y, 18, (i * TAU) / 8, ((i + 1) * TAU) / 8);
      q.closePath();
      q.fill();
    }
    q.fillStyle = shade(o.color, -0.3);
    circ(q, x, y, 2.5);
    q.fill();
  }

  function paintPond(q, o) {
    const { x, y, rx, ry } = o;
    q.fillStyle = '#d8ccb0';
    q.beginPath();
    q.ellipse(x, y, rx + 6, ry + 6, 0, 0, TAU);
    q.fill();
    q.fillStyle = '#57a6c6';
    q.beginPath();
    q.ellipse(x, y, rx, ry, 0, 0, TAU);
    q.fill();
    q.fillStyle = '#69b4d1';
    q.beginPath();
    q.ellipse(x - 10, y - 8, rx * 0.6, ry * 0.5, 0, 0, TAU);
    q.fill();
    [[-50, 14], [-38, 24], [44, -20], [56, 10]].forEach(([dx, dy]) => {
      q.fillStyle = '#5f9b4c';
      q.beginPath();
      q.arc(x + dx, y + dy, 6, 0.4, TAU - 0.2);
      q.lineTo(x + dx, y + dy);
      q.fill();
    });
    q.fillStyle = '#e8f6fb';
    for (let i = 0; i < 8; i++) {
      circ(q, x + 12 * Math.cos((i * TAU) / 8), y + 8 * Math.sin((i * TAU) / 8), 2);
      q.fill();
    }
    circ(q, x, y, 3.5);
    q.fill();
  }

  function paintPlayground(q, o) {
    const { x, y, w, h } = o;
    q.fillStyle = '#ecd9a6';
    rr(q, x, y, w, h, 14);
    q.fill();
    q.strokeStyle = '#d2b97f';
    q.lineWidth = 3;
    q.stroke();
    // Slide: a ladder and a red chute.
    q.fillStyle = SHADOW;
    q.fillRect(x + 24, y + 22, 18, 52);
    q.fillStyle = '#e8b33a';
    q.fillRect(x + 18, y + 14, 16, 14);
    q.fillStyle = '#e0533f';
    q.fillRect(x + 21, y + 28, 10, 40);
    q.fillStyle = '#f07a5f';
    q.fillRect(x + 23, y + 28, 3, 40);
    // Swings.
    q.fillStyle = '#4f7fbf';
    q.fillRect(x + 58, y + 16, 62, 5);
    q.fillStyle = '#2f5f9f';
    q.fillRect(x + 58, y + 16, 5, 30);
    q.fillRect(x + 115, y + 16, 5, 30);
    q.fillStyle = '#7a4b2f';
    q.fillRect(x + 72, y + 30, 12, 5);
    q.fillRect(x + 94, y + 34, 12, 5);
    // Sandpit and a seesaw.
    q.fillStyle = '#c8a86a';
    rr(q, x + 62, y + 56, 34, 28, 6);
    q.fill();
    q.fillStyle = '#f2df9f';
    rr(q, x + 65, y + 59, 28, 22, 5);
    q.fill();
    q.fillStyle = '#3fa86f';
    q.fillRect(x + 104, y + 66, 22, 5);
    q.fillStyle = '#2f7f55';
    q.fillRect(x + 113, y + 63, 4, 11);
  }

  function paintFlowers(q, o) {
    const { x, y, w, h } = o;
    q.fillStyle = '#9a6a44';
    rr(q, x, y, w, h, 8);
    q.fill();
    const cols = ['#e5484d', '#f5c542', '#f08fb5', '#ffffff', '#9b7bd6'];
    let k = 0;
    for (let fx = x + 7; fx < x + w - 4; fx += 9) {
      for (let fy = y + 7; fy < y + h - 4; fy += 9) {
        q.fillStyle = cols[k++ % 5];
        circ(q, fx, fy, 3);
        q.fill();
      }
    }
  }

  function paintBench(q, o) {
    const { x, y } = o;
    const [w, h] = o.v ? [9, 30] : [30, 9];
    q.fillStyle = SHADOW;
    q.fillRect(x + 4, y + 4, w, h);
    q.fillStyle = '#9a6538';
    q.fillRect(x, y, w, h);
    q.fillStyle = '#7a4b2f';
    if (o.v) q.fillRect(x + 4, y, 1.5, h);
    else q.fillRect(x, y + 4, w, 1.5);
  }

  function paintGarden(q, o) {
    const { x, y, w, h } = o;
    q.fillStyle = '#a5794f';
    rr(q, x, y, w, h, 5);
    q.fill();
    q.fillStyle = '#5f9b4c';
    for (let ry = y + 6; ry < y + h - 3; ry += 8) {
      for (let rx2 = x + 5; rx2 < x + w - 4; rx2 += 7) {
        circ(q, rx2, ry, 2.6);
        q.fill();
      }
    }
  }

  const TREE = [
    ['#4f8c3f', '#64a24c', '#7dba5c'],
    ['#5a9447', '#70ab52', '#8cc56a'],
    ['#4f8c3f', '#64a24c', '#7dba5c'],
    ['#4a7f3a', '#5c9446', '#74ad57'],
    ['#2f6a43', '#3d7e52', '#52966a'],
  ];
  function paintTree(q, o) {
    const { x, y, r, kind } = o;
    const [dark, mid, light] = TREE[kind];
    q.fillStyle = 'rgba(48, 66, 26, 0.26)';
    circ(q, x + r * 0.36, y + r * 0.42, r);
    q.fill();
    q.fillStyle = '#7a5434';
    q.fillRect(x - 2.5, y + r * 0.35, 5, r * 0.55);
    if (kind === 4) {
      const star = (rad, cx, cy, color) => {
        const p = [];
        for (let i = 0; i < 18; i++) {
          const a = (i * TAU) / 18 + o.tint;
          const rad2 = i % 2 ? rad * 0.72 : rad;
          p.push(cx + rad2 * Math.cos(a), cy + rad2 * Math.sin(a));
        }
        q.fillStyle = color;
        poly(q, p);
        q.fill();
      };
      star(r, x, y, dark);
      star(r * 0.62, x - r * 0.18, y - r * 0.2, mid);
      star(r * 0.3, x - r * 0.28, y - r * 0.32, light);
      return;
    }
    q.fillStyle = dark;
    circ(q, x, y, r);
    q.fill();
    q.fillStyle = mid;
    circ(q, x - r * 0.12, y - r * 0.15, r * 0.82);
    q.fill();
    q.fillStyle = light;
    circ(q, x - r * 0.34, y - r * 0.4, r * 0.4);
    q.fill();
    if (kind === 2 || kind === 3) {
      q.fillStyle = kind === 2 ? '#f3a6c2' : '#6b3f8f';
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4 + o.tint * 6;
        const d = r * (0.25 + 0.5 * ((i * 0.37 + o.tint) % 1));
        circ(q, x + Math.cos(a) * d, y + Math.sin(a) * d, kind === 2 ? 2.6 : 2.2);
        q.fill();
      }
    }
  }

  const PAINT = {
    house: paintHouse, shop: paintShop, store: paintStore, kiosk: paintKiosk, stall: paintStall,
    mosque: paintMosque, minaret: paintMinaret, sadrvan: paintSadrvan, umbrella: paintUmbrella,
    pond: paintPond, playground: paintPlayground, flowers: paintFlowers, bench: paintBench,
    garden: paintGarden, tree: paintTree,
  };

  function paintGround(q, o) {
    const { x, y, w, h } = o;
    if (o.type === 'cobble') {
      q.fillStyle = '#e2d2b2';
      q.fillRect(x - 6, y - 6, w + 12, h + 12);
      const tones = ['#d8c6a3', '#eadcc0', '#dccbaa'];
      for (let cy = y - 2, row = 0; cy < y + h; cy += 9, row++) {
        for (let cx = x - 2 + (row % 2) * 6; cx < x + w; cx += 12) {
          q.fillStyle = tones[(row * 7 + ((cx / 12) | 0)) % 3];
          q.fillRect(cx, cy, 10, 7);
        }
      }
    } else if (o.type === 'court') {
      q.fillStyle = '#efe7d6';
      q.fillRect(x - 6, y - 6, w + 12, h + 12);
      q.strokeStyle = '#e0d5bf';
      q.lineWidth = 1.5;
      q.beginPath();
      for (let gx = x + 28; gx < x + w; gx += 28) {
        q.moveTo(gx, y);
        q.lineTo(gx, y + h);
      }
      for (let gy = y + 28; gy < y + h; gy += 28) {
        q.moveTo(x, gy);
        q.lineTo(x + w, gy);
      }
      q.stroke();
      q.strokeStyle = '#cdbd9b';
      q.lineWidth = 6;
      q.beginPath();
      q.moveTo(x + w / 2 + 10, y + h - 3);
      q.lineTo(x + w - 3, y + h - 3);
      q.lineTo(x + w - 3, y + 3);
      q.lineTo(x + 3, y + 3);
      q.lineTo(x + 3, y + h - 3);
      q.lineTo(x + w / 2 - 80, y + h - 3);
      q.stroke();
    } else if (o.type === 'park') {
      q.fillStyle = '#b4d67f';
      q.fillRect(x - 6, y - 6, w + 12, h + 12);
      q.strokeStyle = '#eadcb9';
      q.lineWidth = 16;
      q.lineCap = 'round';
      q.beginPath();
      q.moveTo(x - 6, y + h * 0.55);
      q.bezierCurveTo(x + 120, y + h * 0.4, x + 180, y + h * 0.95, x + 260, y + h * 0.78);
      q.bezierCurveTo(x + 340, y + h * 0.6, x + 420, y + h * 0.95, x + w + 6, y + h * 0.85);
      q.moveTo(x + 210, y - 6);
      q.bezierCurveTo(x + 200, y + 80, x + 300, y + 90, x + 330, y + h * 0.3);
      q.stroke();
      q.lineCap = 'butt';
    } else if (o.type === 'pitch') {
      for (let i = 0; i < 10; i++) {
        q.fillStyle = i % 2 ? '#86c065' : '#7ab65a';
        q.fillRect(x + (w * i) / 10, y, w / 10 + 0.5, h);
      }
      q.strokeStyle = '#ffffff';
      q.lineWidth = 3;
      q.strokeRect(x + 8, y + 8, w - 16, h - 16);
      q.beginPath();
      q.moveTo(x + w / 2, y + 8);
      q.lineTo(x + w / 2, y + h - 8);
      q.moveTo(x + w / 2 + 26, y + h / 2);
      q.arc(x + w / 2, y + h / 2, 26, 0, TAU);
      q.stroke();
      q.strokeRect(x + 8, y + h / 2 - 34, 34, 68);
      q.strokeRect(x + w - 42, y + h / 2 - 34, 34, 68);
      q.fillStyle = '#ffffff';
      q.fillRect(x + 1, y + h / 2 - 18, 7, 36);
      q.fillRect(x + w - 8, y + h / 2 - 18, 7, 36);
    }
  }

  function edgePath(q, e, s0 = 0, s1 = e.len) {
    const p = e.pts;
    q.beginPath();
    if (s0 <= 0 && s1 >= e.len) {
      q.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length; i++) q.lineTo(p[i][0], p[i][1]);
      return;
    }
    const a = edgeAt(e, s0);
    q.moveTo(a.x, a.y);
    for (let i = 1; i < p.length - 1; i++) if (e.cum[i] > s0 && e.cum[i] < s1) q.lineTo(p[i][0], p[i][1]);
    const b = edgeAt(e, s1);
    q.lineTo(b.x, b.y);
  }

  /** Paints the town's rectangle (x, y, w, h) into q, already in world space. */
  function paintArea(q, W, x, y, w, h) {
    const vis = (o) => o.x1 >= x && o.x0 <= x + w && o.y1 >= y && o.y0 <= y + h;
    q.fillStyle = C.grass;
    q.fillRect(x, y, w, h);
    // Lighter and darker tufts so the grass isn't flat paint.
    for (let gy = Math.floor(y / 52) * 52; gy < y + h + 52; gy += 52) {
      for (let gx = Math.floor(x / 52) * 52; gx < x + w + 52; gx += 52) {
        const v = hash(gx, gy + 11);
        if (v > 0.6) continue;
        q.fillStyle = v < 0.3 ? C.grass2 : C.grass3;
        q.beginPath();
        q.ellipse(gx + hash(gx + 3, gy) * 40, gy + hash(gx, gy + 3) * 40, 9 + v * 16, 5 + v * 8, 0, 0, TAU);
        q.fill();
      }
    }
    // The river, its stone banks and a few ripples.
    const band = (off, color) => {
      q.fillStyle = color;
      q.beginPath();
      const x0 = x - 40;
      const x1 = x + w + 40;
      for (let px = x0; px <= x1; px += 16) q.lineTo(px, riverY(px) - off);
      for (let px = x1; px >= x0; px -= 16) q.lineTo(px, riverY(px) + off);
      q.closePath();
      q.fill();
    };
    if (y < 1600 && y + h > 1000) {
      band(RIVER_HALF + BANK, C.bank);
      band(RIVER_HALF + 3, C.bankLine);
      band(RIVER_HALF, C.water);
      band(RIVER_HALF * 0.55, C.water2);
      q.strokeStyle = C.bankLine;
      q.lineWidth = 1.5;
      q.beginPath();
      for (let px = Math.floor(x / 20) * 20; px < x + w + 20; px += 20) {
        for (const sgn of [-1, 1]) {
          const by = riverY(px) + sgn * (RIVER_HALF + BANK * 0.5);
          q.moveTo(px, by - 6);
          q.lineTo(px, by + 6);
        }
      }
      q.stroke();
      q.strokeStyle = C.ripple;
      q.lineWidth = 2.5;
      q.lineCap = 'round';
      q.beginPath();
      for (let px = Math.floor(x / 90) * 90; px < x + w + 90; px += 90) {
        for (let k = 0; k < 3; k++) {
          const v = hash(px, k);
          const rx = px + v * 60;
          const ry = riverY(rx) + (hash(k, px) - 0.5) * RIVER_HALF * 1.5;
          q.moveTo(rx, ry);
          q.lineTo(rx + 14 + v * 14, ry);
        }
      }
      q.stroke();
      q.lineCap = 'butt';
    }
    for (const o of W.grounds) if (o.x + o.w + 10 >= x && o.x - 10 <= x + w && o.y + o.h + 10 >= y && o.y - 10 <= y + h) paintGround(q, o);

    // Streets: an outline, the sidewalk, a curb, then asphalt.
    const roads = W.edges.filter((e) => e.kind === 'road' && e.x1 + 80 >= x && e.x0 - 80 <= x + w && e.y1 + 80 >= y && e.y0 - 80 <= y + h);
    const pads = W.nodes.filter((n) => n.x + 80 >= x && n.x - 80 <= x + w && n.y + 80 >= y && n.y - 80 <= y + h);
    q.lineJoin = 'round';
    q.lineCap = 'round';
    const layer = (half, color) => {
      q.strokeStyle = color;
      q.fillStyle = color;
      q.lineWidth = half * 2;
      for (const e of roads) {
        edgePath(q, e);
        q.stroke();
      }
      for (const n of pads) {
        circ(q, n.x, n.y, half + JR - HALF);
        q.fill();
      }
    };
    layer(CURB + 2, C.walkEdge);
    layer(CURB, C.walk);
    layer(HALF + 4, C.curb);
    layer(HALF, C.road);
    q.lineCap = 'butt';
    // Bridges over the river.
    for (const e of W.edges) {
      if (e.kind === 'road' || e.x1 + 60 < x || e.x0 - 60 > x + w) continue;
      const bx = e.a.x;
      const y0 = e.a.y + HALF - 2;
      const y1 = e.b.y - HALF + 2;
      const ry = riverY(bx);
      if (e.kind === 'old') {
        q.fillStyle = '#3f86a6';
        for (const sgn of [-1, 1]) {
          q.beginPath();
          q.ellipse(bx + sgn * 48, ry, 16, RIVER_HALF * 0.8, 0, sgn < 0 ? Math.PI / 2 : -Math.PI / 2, sgn < 0 ? Math.PI * 1.5 : Math.PI / 2);
          q.fill();
        }
        q.fillStyle = SHADOW;
        q.fillRect(bx + 48, ry - RIVER_HALF - BANK, 10, (RIVER_HALF + BANK) * 2);
        q.fillStyle = '#e4d8bd';
        q.fillRect(bx - 40, y0, 80, y1 - y0);
        q.fillStyle = '#ece2ca';
        q.fillRect(bx - 40, ry - 70, 80, 140);
        q.fillStyle = '#f3ebd7';
        q.fillRect(bx - 40, ry - 30, 80, 60);
        q.strokeStyle = '#d4c6a4';
        q.lineWidth = 1.5;
        q.beginPath();
        for (let ty = y0 + 8; ty < y1; ty += 10) {
          q.moveTo(bx - 38, ty);
          q.lineTo(bx + 38, ty);
        }
        q.stroke();
        for (const sgn of [-1, 1]) {
          q.fillStyle = '#cdbf9e';
          q.fillRect(bx + (sgn < 0 ? -50 : 40), y0, 10, y1 - y0);
          q.fillStyle = '#b8a984';
          for (let ty = y0 + 6; ty < y1; ty += 16) q.fillRect(bx + (sgn < 0 ? -50 : 40), ty, 10, 2);
          // Iron lanterns at the bridge's four corners.
          for (const ly of [y0 + 14, y1 - 14]) {
            const lx = bx + sgn * 45;
            q.fillStyle = SHADOW;
            q.fillRect(lx + 2, ly - 1, 14, 4);
            q.fillStyle = '#3b3f4a';
            q.fillRect(lx - 1.5, ly - 22, 3, 22);
            q.fillStyle = '#2b2f3a';
            q.fillRect(lx - 5, ly - 32, 10, 11);
            q.fillStyle = '#f5c542';
            q.fillRect(lx - 3, ly - 30, 6, 7);
            q.fillStyle = '#2b2f3a';
            poly(q, [lx - 6, ly - 32, lx + 6, ly - 32, lx, ly - 37]);
            q.fill();
          }
        }
        // The keystone at the top of the arch.
        q.fillStyle = '#d4c6a4';
        q.fillRect(bx - 50, ry - 3, 10, 6);
        q.fillRect(bx + 40, ry - 3, 10, 6);
      } else {
        q.fillStyle = SHADOW;
        q.fillRect(bx + 46, ry - RIVER_HALF - BANK, 12, (RIVER_HALF + BANK) * 2);
        q.fillStyle = '#a9a59c';
        q.fillRect(bx - 46, y0, 92, y1 - y0);
        q.fillStyle = C.road;
        q.fillRect(bx - HALF, y0 - 4, HALF * 2, y1 - y0 + 8);
        q.fillStyle = '#e2ded5';
        q.fillRect(bx - 45, y0, 4, y1 - y0);
        q.fillRect(bx + 41, y0, 4, y1 - y0);
        q.fillStyle = '#8b877e';
        for (let ty = y0 + 10; ty < y1; ty += 22) {
          q.fillRect(bx - 46, ty, 6, 4);
          q.fillRect(bx + 40, ty, 6, 4);
        }
      }
    }
    // Lane dashes and zebra crossings.
    q.strokeStyle = C.dash;
    q.lineWidth = 3;
    q.setLineDash([18, 16]);
    for (const e of W.edges) {
      if (e.x1 + 40 < x || e.x0 - 40 > x + w || e.y1 + 40 < y || e.y0 - 40 > y + h) continue;
      if (e.kind === 'old') continue;
      const s0 = e.a.deg >= 3 ? JR + 8 : 0;
      const s1 = e.len - (e.b.deg >= 3 ? JR + 8 : 0);
      edgePath(q, e, s0, s1);
      q.stroke();
    }
    q.setLineDash([]);
    q.fillStyle = '#f7f2e4';
    for (const n of pads) {
      if (n.deg < 3) continue;
      for (const { e, d } of n.adj) {
        if (e.pts.length !== 2 || e.kind !== 'road' || hash(n.id, e.id) > 0.45) continue;
        const s = d > 0 ? JR + 8 : e.len - JR - 22;
        const p = edgeAt(e, s);
        for (let k = -3; k <= 3; k++) {
          const ox = -p.ty * k * 9.5;
          const oy = p.tx * k * 9.5;
          if (Math.abs(p.tx) > 0.5) q.fillRect(p.x + ox, p.y + oy - 3, 14, 6);
          else q.fillRect(p.x + ox - 3, p.y + oy, 6, 14);
        }
      }
    }
    // Buildings and trees, back to front.
    for (const o of W.items) if (vis(o)) PAINT[o.type](q, o);
  }

  /**
   * Where the van may drive, at a quarter of the town's size. `mask` is 1
   * wherever the van fits: roads, grass, parks and squares. Buildings, trees,
   * water and street furniture stop it. `road` is 1 on the asphalt only, so
   * the van can go a little slower on grass.
   */
  function buildMask(W) {
    const MW = WW / 4;
    const MH = WH / 4;
    const c = document.createElement('canvas');
    c.width = MW;
    c.height = MH;
    const q = c.getContext('2d', { willReadFrequently: true });
    q.scale(0.25, 0.25);
    q.lineCap = 'round';
    q.lineJoin = 'round';
    const roads = () => {
      q.fillStyle = '#fff';
      q.strokeStyle = '#fff';
      q.lineWidth = HALF * 2;
      for (const e of W.edges) {
        edgePath(q, e);
        q.stroke();
      }
      for (const n of W.nodes) {
        circ(q, n.x, n.y, JR);
        q.fill();
      }
    };
    const read = () => {
      const data = q.getImageData(0, 0, MW, MH).data;
      const out = new Uint8Array(MW * MH);
      for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3] > 140 ? 1 : 0;
      return out;
    };
    roads();
    const road = read();

    // Open ground everywhere, then cut out what the van can't drive through.
    q.globalCompositeOperation = 'source-over';
    q.fillStyle = '#fff';
    q.fillRect(0, 0, WW, WH);
    q.globalCompositeOperation = 'destination-out';
    q.fillStyle = '#000';
    q.strokeStyle = '#000';
    // The river (the bridges come back with the roads below).
    q.lineWidth = RIVER_HALF * 2;
    q.lineCap = 'butt';
    q.beginPath();
    for (let x = -40; x <= WW + 40; x += 40) (x === -40 ? q.moveTo(x, riverY(x)) : q.lineTo(x, riverY(x)));
    q.stroke();
    q.lineCap = 'round';
    const dot = (x, y, r) => {
      circ(q, x, y, r);
      q.fill();
    };
    for (const o of W.items) {
      switch (o.type) {
        case 'house': case 'shop': case 'store': case 'mosque':
          q.fillRect(o.x, o.y, o.w, o.h + (o.wallH || 0));
          break;
        case 'stall': case 'playground':
          q.fillRect(o.x, o.y, o.w, o.h);
          break;
        case 'pond':
          q.beginPath();
          q.ellipse(o.x, o.y, o.rx, o.ry, 0, 0, Math.PI * 2);
          q.fill();
          break;
        case 'tree': dot(o.x, o.y, Math.max(8, o.r * 0.4)); break;
        case 'minaret': dot(o.x, o.y, 16); break;
        case 'kiosk': dot(o.x, o.y, 24); break;
        case 'sadrvan': dot(o.x, o.y, 30); break;
        case 'umbrella': dot(o.x, o.y, 6); break;
        case 'bench': dot(o.x, o.y, 10); break;
        default: break; // flowers and gardens: the van rolls over them
      }
    }
    q.globalCompositeOperation = 'source-over';
    roads();
    const mask = read();
    c.width = 1;
    c.height = 1;
    return { mask, road, MW, MH };
  }

  /** The minimap's streets and river, painted once. */
  function paintMinimap(W, mw, mh) {
    const c = document.createElement('canvas');
    c.width = mw * 2;
    c.height = mh * 2;
    const q = c.getContext('2d');
    q.scale((mw * 2) / WW, (mh * 2) / WH);
    q.fillStyle = '#7fa65a';
    q.fillRect(0, 0, WW, WH);
    q.fillStyle = '#4f93b8';
    q.beginPath();
    for (let px = 0; px <= WW; px += 64) q.lineTo(px, riverY(px) - RIVER_HALF - 10);
    for (let px = WW; px >= 0; px -= 64) q.lineTo(px, riverY(px) + RIVER_HALF + 10);
    q.fill();
    const blot = (p, color) => {
      if (!p) return;
      q.fillStyle = color;
      q.fillRect(p.x - 80, p.y - 80, 160, 160);
    };
    for (const g of W.grounds) {
      q.fillStyle = g.type === 'park' || g.type === 'pitch' ? '#a8d27a' : '#e9dcbc';
      q.fillRect(g.x, g.y, g.w, g.h);
    }
    blot(W.pois.mosque, '#ffffff');
    q.strokeStyle = '#f4ecd6';
    q.lineWidth = 54;
    q.lineCap = 'round';
    q.lineJoin = 'round';
    for (const e of W.edges) {
      edgePath(q, e);
      q.stroke();
    }
    return c;
  }

  // ------------------------------------------------------------ rules --

  const ROUND_TIME = 180;
  const ROUND_MISSIONS = 5;
  const RING_R = 34;
  const MAX_FWD = 250;
  const MAX_REV = 95;
  const ACCEL = 230;
  const BRAKE = 520;
  const DRAG = 110;
  const TURN = 2.5;
  const GRIP = 7;
  const VAN_L = 50;
  const VAN_W = 28;
  const CAR_L = 44;
  const CAR_W = 24;
  const FOODS = { bakery: ['burek', 'sirnica', 'somun'], grill: ['ćevapi', 'pljeskavica'] };
  // What you carry, as in 'Uzmi sirnicu', and who rides, as in 'Odvezi nanu Hajru'.
  const FOOD_ACC = { burek: 'burek', sirnica: 'sirnicu', somun: 'somun', 'ćevapi': 'ćevape', pljeskavica: 'pljeskavicu' };
  const NANAS = ['Nana Hajra', 'Nana Fata', 'Nana Zejna', 'Nana Emina'];
  const DEDOS = ['Dedo Salih', 'Dedo Hasan', 'Dedo Ibro', 'Dedo Mehmed'];
  const WHO_ACC = {
    'Nana Hajra': 'nanu Hajru', 'Nana Fata': 'nanu Fatu', 'Nana Zejna': 'nanu Zejnu', 'Nana Emina': 'nanu Eminu',
    'Dedo Salih': 'dedu Saliha', 'Dedo Hasan': 'dedu Hasana', 'Dedo Ibro': 'dedu Ibru', 'Dedo Mehmed': 'dedu Mehmeda',
  };
  /** Bosnian counting: 1 sekunda, 2-4 sekunde, 5+ sekundi (11-14 count as 5+). */
  const plural = (n, one, few, many) => {
    const t = n % 10;
    const h = n % 100;
    return t === 1 && h !== 11 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
  };
  const seconds = (n) => `${n} ${plural(n, 'sekunda', 'sekunde', 'sekundi')}`;
  const coinsWord = (n) => plural(n, 'novčić', 'novčića', 'novčića');
  const PLACES = ['mosque', 'market', 'park'];
  const CAR_COLORS = ['#e5534b', '#4f86c6', '#f4f1ea', '#5fae6e', '#9b7ad1', '#4cb8c4', '#e88a3a', '#7d8794'];
  const SHIRTS = ['#e5534b', '#4f86c6', '#f2c230', '#5fae6e', '#9b7ad1', '#e88a3a', '#3f9fb0', '#f4f1ea', '#c0507a'];
  const SKINS = ['#f1c9a5', '#e0ac85', '#c98d65', '#f5d6bc'];
  const HAIRS = ['#3b2a20', '#5a3a22', '#2b2420', '#8a5a32', '#d9b36a'];
  const SCARVES = ['#c0507a', '#4f7fbf', '#3f8f6b', '#9b7ad1', '#e0a030', '#f4f1ea'];

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'carsija',
    mount(el, ctx) {
      const { sound, store, kit } = ctx;
      const P = ctx.palette;
      FONT = P.font;
      const W = world();
      if (!W.drive) W.drive = buildMask(W);
      const { mask, road, MW, MH } = W.drive;
      const DARK = '#141a2e';
      const PANEL = 'rgba(20, 26, 46, 0.86)';
      const GOLD = '#f2b632';
      const random = Math.random;
      const pickOne = (a) => a[Math.floor(random() * a.length)];
      const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
      const angDiff = (a, b) => {
        let d = b - a;
        while (d > Math.PI) d -= TAU;
        while (d < -Math.PI) d += TAU;
        return d;
      };

      let g = null;
      let w = 0;
      let h = 0;
      let raf = 0;
      let last = 0;
      let acc = 0;
      let clock = 0; // seconds of play, for animation
      let disposed = false;

      // ------------------------------------------------------ sprites --

      function sprite(sw, sh, draw) {
        const c = document.createElement('canvas');
        c.width = sw * 2;
        c.height = sh * 2;
        const q = c.getContext('2d');
        q.scale(2, 2);
        q.translate(sw / 2, sh / 2);
        draw(q);
        return c;
      }
      const vanImg = sprite(VAN_L + 10, VAN_W + 10, (q) => {
        q.fillStyle = '#2b2f3a';
        for (const wx of [-15, 13]) {
          q.fillRect(wx - 5, -16, 10, 4);
          q.fillRect(wx - 5, 12, 10, 4);
        }
        q.fillStyle = '#b98316';
        q.fillRect(8, -17, 4, 3);
        q.fillRect(8, 14, 4, 3);
        rr(q, -25, -14, 50, 28, 7);
        q.fillStyle = GOLD;
        q.fill();
        q.strokeStyle = '#b98316';
        q.lineWidth = 1.5;
        q.stroke();
        rr(q, 13, -12, 11, 24, 5);
        q.fillStyle = '#f6c55a';
        q.fill();
        q.fillStyle = '#2f4356';
        poly(q, [6, -11, 13, -12, 13, 12, 6, 11]);
        q.fill();
        q.fillStyle = '#5a7590';
        poly(q, [8, -9, 11, -9, 11, -3, 8, -3]);
        q.fill();
        rr(q, -21, -11, 26, 22, 5);
        q.fillStyle = '#f7cd6b';
        q.fill();
        q.fillStyle = '#2f9e8f';
        q.fillRect(-23, -14, 30, 3);
        q.fillRect(-23, 11, 30, 3);
        rr(q, -13, -6, 13, 12, 2.5);
        q.fillStyle = '#ffffff';
        q.fill();
        q.fillStyle = '#2f9e8f';
        crescent(q, -7.5, 0, 3.6);
        q.fill();
        q.fillStyle = '#fff6c8';
        q.fillRect(22.5, -11, 2.5, 6);
        q.fillRect(22.5, 5, 2.5, 6);
        q.fillStyle = '#d9473a';
        q.fillRect(-25, -11, 2.5, 5);
        q.fillRect(-25, 6, 2.5, 5);
      });
      const carImgs = CAR_COLORS.map((col) =>
        sprite(CAR_L + 10, CAR_W + 10, (q) => {
          q.fillStyle = '#2b2f3a';
          for (const wx of [-14, 9]) {
            q.fillRect(wx - 4, -14, 9, 4);
            q.fillRect(wx - 4, 10, 9, 4);
          }
          rr(q, -22, -12, 44, 24, 6);
          q.fillStyle = col;
          q.fill();
          q.strokeStyle = shade(col, -0.32);
          q.lineWidth = 1.5;
          q.stroke();
          q.fillStyle = '#2f4356';
          poly(q, [4, -10, 11, -11, 11, 11, 4, 10]);
          q.fill();
          poly(q, [-16, -9, -11, -10, -11, 10, -16, 9]);
          q.fill();
          rr(q, -11, -10, 15, 20, 4);
          q.fillStyle = shade(col, col === '#f4f1ea' ? -0.06 : 0.18);
          q.fill();
          q.fillStyle = '#fff6c8';
          q.fillRect(19.5, -10, 2.5, 5);
          q.fillRect(19.5, 5, 2.5, 5);
          q.fillStyle = '#d9473a';
          q.fillRect(-22, -10, 2.5, 4);
          q.fillRect(-22, 6, 2.5, 4);
        }),
      );
      const coinImg = sprite(24, 24, (q) => {
        circ(q, 0, 0, 10.5);
        q.fillStyle = '#f5b82e';
        q.fill();
        q.strokeStyle = '#c98a10';
        q.lineWidth = 2;
        q.stroke();
        q.fillStyle = '#c98a10';
        crescent(q, -1.5, 0, 5.5);
        q.fill();
      });

      /** Small flat pictures for the HUD and the map pins, centred on (x, y). */
      function glyph(q, kind, x, y, s, color) {
        const k = s / 32;
        q.save();
        q.translate(x, y);
        q.scale(k, k);
        if (kind === 'burek' || kind === 'cevapi') {
          circ(q, 0, 0, 15);
          q.fillStyle = '#ffffff';
          q.fill();
          q.strokeStyle = '#d9d2c4';
          q.lineWidth = 2;
          q.stroke();
          if (kind === 'burek') {
            circ(q, 0, 0, 11);
            q.fillStyle = '#e8b25a';
            q.fill();
            q.strokeStyle = '#a8692a';
            q.lineWidth = 2;
            q.beginPath();
            for (let i = 0; i <= 40; i++) {
              const a = i * 0.42;
              const r = 1 + i * 0.24;
              q.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            q.stroke();
          } else {
            q.fillStyle = '#ecd6a8';
            q.beginPath();
            q.arc(0, 2, 12, Math.PI * 0.95, Math.PI * 2.05);
            q.fill();
            q.fillStyle = '#9a5a34';
            for (let i = 0; i < 5; i++) {
              rr(q, -10 + i * 4.2, -7 + Math.abs(i - 2) * 1.5, 3.6, 13, 1.8);
              q.fill();
            }
            q.fillStyle = '#b05fa0';
            circ(q, 8, 7, 2.5);
            q.fill();
            q.fillStyle = '#ffffff';
            circ(q, 4, 9, 2);
            q.fill();
          }
        } else if (kind === 'nana' || kind === 'dedo') {
          circ(q, 0, 2, 13);
          q.fillStyle = kind === 'nana' ? '#c0507a' : '#9aa3ad';
          q.fill();
          circ(q, 0, 3, 9);
          q.fillStyle = '#f1c9a5';
          q.fill();
          q.fillStyle = '#3b2a20';
          circ(q, -3.5, 2, 1.5);
          q.fill();
          circ(q, 3.5, 2, 1.5);
          q.fill();
          if (kind === 'dedo') {
            q.fillStyle = '#4a4f5a';
            rr(q, -12, -12, 24, 9, 4);
            q.fill();
            q.fillStyle = '#ffffff';
            rr(q, -5, 6, 10, 3, 1.5);
            q.fill();
          } else {
            q.fillStyle = '#f5c542';
            circ(q, -7, -6, 2);
            q.fill();
            circ(q, 6, -8, 2);
            q.fill();
          }
        } else if (kind === 'house') {
          q.fillStyle = color;
          q.fillRect(-11, -2, 22, 15);
          q.fillStyle = '#c95f3d';
          poly(q, [-15, -1, 0, -14, 15, -1]);
          q.fill();
          q.fillStyle = '#ffffff';
          q.fillRect(-3, 4, 6, 9);
        } else if (kind === 'mosque') {
          q.fillStyle = '#f6f1e6';
          q.fillRect(-12, 0, 20, 12);
          q.fillStyle = '#7f95a8';
          q.beginPath();
          q.arc(-2, 0, 9, Math.PI, 0);
          q.fill();
          q.fillStyle = '#f6f1e6';
          q.fillRect(11, -12, 5, 24);
          q.fillStyle = '#7f95a8';
          poly(q, [10.5, -12, 13.5, -19, 16.5, -12]);
          q.fill();
        } else if (kind === 'market') {
          for (let i = 0; i < 4; i++) {
            q.fillStyle = i % 2 ? '#ffffff' : '#e0533f';
            q.fillRect(-14 + i * 7, -10, 7, 9);
          }
          q.fillStyle = '#8a5a3a';
          q.fillRect(-13, -1, 26, 12);
          q.fillStyle = '#f0b030';
          circ(q, -6, 4, 3);
          q.fill();
          q.fillStyle = '#6aa84f';
          circ(q, 1, 4, 3);
          q.fill();
          q.fillStyle = '#e04a3a';
          circ(q, 8, 4, 3);
          q.fill();
        } else if (kind === 'park') {
          q.fillStyle = '#7a5434';
          q.fillRect(-2, 2, 4, 12);
          q.fillStyle = '#4f9a45';
          circ(q, 0, -3, 12);
          q.fill();
          q.fillStyle = '#7dba5c';
          circ(q, -4, -7, 5);
          q.fill();
        }
        q.restore();
      }

      // -------------------------------------------------------- state --

      const START = { x: XS[3] - LANE, y: 880, a: Math.PI / 2 };
      const car = { x: START.x, y: START.y, a: START.a, vx: 0, vy: 0, px: START.x, py: START.y, pa: START.a, steer: 0, fwd: 0, gas: 0, brake: 0, wob: 0 };
      const cam = { x: 2230, y: 960, px: 2230, py: 960 };
      let phase = 'start'; // start, drive, ending, result
      let round = null;
      let mission = null;
      let lastMission = null;
      let nextMissionAt = 0;
      let rider = null; // the nana or dedo waiting at the kerb
      let hold = 0; // seconds stopped inside the ring
      let tooFast = 0;
      let lastTick = -1;
      let bonkAt = -9;
      let hornAt = -9;
      let streak = 0;
      let streakAt = -9;
      let newBest = false;
      const stats = {
        deliveries: Number(store.get('deliveries', 0)) || 0,
        coins: Number(store.get('coins', 0)) || 0,
        best: Number(store.get('best', 0)) || 0,
      };
      const coinAt = new Float32Array(W.coins.length).fill(-99);
      const toasts = [];
      const fx = [];
      const traffic = [];
      const peds = [];
      const ducks = [];
      const pigeons = [];
      const held = { left: 0, right: 0, gas: 0, brake: 0, horn: 0 };
      const keys = { left: false, right: false, gas: false, brake: false };
      const pointers = new Map();
      let pressedBtn = null;
      W.nodes.forEach((n) => (n.lock = -1));
      for (const id of ['market', 'park']) W.pois[id].side = id === 'market' ? [0, 1] : [1, 0];
      for (const p of Object.values(W.pois)) if (p.spot && !p.side) p.side = [0, -1];

      // ------------------------------------------------- town tiles --

      const CW = 1024;
      const CH = 640;
      const NCX = WW / CW;
      const NCY = WH / CH;
      const chunks = new Array(NCX * NCY).fill(null);
      function chunk(i, j) {
        const k = j * NCX + i;
        let c = chunks[k];
        if (!c) {
          c = document.createElement('canvas');
          c.width = CW;
          c.height = CH;
          const q = c.getContext('2d');
          q.translate(-i * CW, -j * CH);
          paintArea(q, W, i * CW, j * CH, CW, CH);
          chunks[k] = c;
        }
        return c;
      }
      /** Paints one missing tile per frame, so driving never waits for one. */
      function prebuildOne() {
        const k = chunks.indexOf(null);
        if (k >= 0) chunk(k % NCX, Math.floor(k / NCX));
      }

      // ------------------------------------------------------ layout --

      const ui = { go: { x: 0, y: 0, w: 260, h: 74 } };
      let minimap = null;
      function layout(nw, nh) {
        w = nw;
        h = nh;
        ui.left = { x: 18, y: h - 148, w: 116, h: 128 };
        ui.right = { x: 144, y: h - 148, w: 116, h: 128 };
        ui.horn = { x: 322, y: h - 72, r: 42 };
        ui.brake = { x: w - 262, y: h - 134, w: 112, h: 114 };
        ui.gas = { x: w - 138, y: h - 196, w: 118, h: 176 };
        ui.map = { x: Math.round(w / 2 - 106), y: h - 140, w: 212, h: 132 };
        if (!minimap) minimap = paintMinimap(W, ui.map.w, ui.map.h);
      }

      // ------------------------------------------------------- sound --

      let eng = null;
      function engineStart() {
        if (eng || sound.muted() || document.hidden) return;
        const ac = sound.context();
        if (!ac) return;
        const out = sound.output();
        const o1 = ac.createOscillator();
        const o2 = ac.createOscillator();
        const f = ac.createBiquadFilter();
        const gn = ac.createGain();
        o1.type = 'sawtooth';
        o2.type = 'triangle';
        o1.frequency.value = 46;
        o2.frequency.value = 23;
        f.type = 'lowpass';
        f.frequency.value = 260;
        f.Q.value = 0.8;
        gn.gain.value = 0.0001;
        o1.connect(f);
        o2.connect(f);
        f.connect(gn);
        gn.connect(out);
        o1.start();
        o2.start();
        gn.gain.setTargetAtTime(0.04, ac.currentTime, 0.2);
        eng = { ac, o1, o2, f, gn };
      }
      function engineStop(fast) {
        if (!eng) return;
        const { ac, o1, o2, f, gn } = eng;
        eng = null;
        const t = ac.currentTime;
        gn.gain.cancelScheduledValues(t);
        gn.gain.setValueAtTime(gn.gain.value, t);
        gn.gain.setTargetAtTime(0, t, fast ? 0.015 : 0.15);
        const end = t + (fast ? 0.08 : 0.8);
        o1.onended = () => {
          o1.disconnect();
          o2.disconnect();
          f.disconnect();
          gn.disconnect();
        };
        o1.stop(end);
        o2.stop(end);
      }
      function engineUpdate() {
        if (!eng) return;
        const t = eng.ac.currentTime;
        const sp = Math.min(1, Math.abs(car.fwd) / MAX_FWD);
        const fq = 44 + sp * 62 + car.gas * 8;
        eng.o1.frequency.setTargetAtTime(fq, t, 0.08);
        eng.o2.frequency.setTargetAtTime(fq / 2, t, 0.08);
        eng.f.frequency.setTargetAtTime(240 + sp * 520 + car.gas * 140, t, 0.1);
        eng.gn.gain.setTargetAtTime(0.034 + sp * 0.016 + car.gas * 0.008, t, 0.12);
      }
      function horn() {
        hornAt = clock;
        for (const p of peds) if (Math.abs(p.x - car.x) < 280 && Math.abs(p.y - car.y) < 220) p.wave = 1.6;
        if (rider && Math.abs(rider.x - car.x) < 300 && Math.abs(rider.y - car.y) < 240) rider.wave = 2;
        for (const b of pigeons) if (Math.abs(b.x - car.x) < 360 && Math.abs(b.y - car.y) < 300) b.fly = 1;
        if (sound.muted()) return;
        const ac = sound.context();
        if (!ac) return;
        const out = sound.output();
        const t = ac.currentTime + 0.01;
        const gn = ac.createGain();
        const f = ac.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 1900;
        gn.gain.setValueAtTime(0, t);
        [[0, 0.13], [0.2, 0.36]].forEach(([a, b]) => {
          gn.gain.setTargetAtTime(0.085, t + a, 0.008);
          gn.gain.setTargetAtTime(0, t + b, 0.012);
        });
        f.connect(gn);
        gn.connect(out);
        const oscs = [587.3, 740].map((fq) => {
          const o = ac.createOscillator();
          o.type = 'square';
          o.frequency.value = fq;
          o.connect(f);
          o.start(t);
          o.stop(t + 0.5);
          return o;
        });
        oscs[0].onended = () => {
          oscs.forEach((o) => o.disconnect());
          f.disconnect();
          gn.disconnect();
        };
      }
      function bonk(v) {
        if (clock - bonkAt < 0.35) return;
        bonkAt = clock;
        car.wob = Math.min(1, 0.35 + v / 220);
        sound.tone({ freq: 170, type: 'sine', dur: 0.22, vol: 0.2, glide: 95, echo: 0 });
        sound.noise({ dur: 0.07, vol: 0.06, type: 'lowpass', freq: 420 });
      }
      const coinSound = () => {
        streak = clock - streakAt < 1.2 ? streak + 1 : 0;
        streakAt = clock;
        sound.fx.clink(2200 + Math.min(streak, 6) * 120, { vol: 0.12 }); // a coin, a little brighter in a quick row
      };

      // ---------------------------------------------------- the town --

      function lanePos(e, d, s) {
        const p = edgeAt(e, d > 0 ? s : e.len - s);
        const tx = p.tx * d;
        const ty = p.ty * d;
        return { x: p.x - ty * LANE, y: p.y + tx * LANE, tx, ty };
      }
      function spawnTraffic() {
        const roads = W.edges.filter((e) => e.len > 240);
        let tries = 0;
        while (traffic.length < 10 && tries++ < 500) {
          const e = pickOne(roads);
          const d = random() < 0.5 ? 1 : -1;
          const s = JR + 40 + random() * (e.len - 2 * JR - 80);
          const p = lanePos(e, d, s);
          if (Math.hypot(p.x - car.x, p.y - car.y) < 420) continue;
          if (traffic.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 180)) continue;
          const a = Math.atan2(p.ty, p.tx);
          traffic.push({
            id: traffic.length, e, d, s, u: 0, turn: null, x: p.x, y: p.y, a, px: p.x, py: p.y, pa: a,
            speed: 0, cruise: 95 + random() * 45, img: carImgs[traffic.length % carImgs.length],
            cleared: false, wait: 0, need: 0.4 + random() * 0.7, lockNode: null, wob: 0,
          });
        }
      }
      function makeLook() {
        return {
          shirt: pickOne(SHIRTS), skin: pickOne(SKINS), hair: pickOne(HAIRS),
          scarf: random() < 0.35 ? pickOne(SCARVES) : null,
          legs: pickOne(['#3a4256', '#4a3a2a', '#2f3b4f', '#5a5f6a']),
          kid: random() < 0.25, cap: false, size: 1,
        };
      }
      function spawnLife() {
        for (let i = 0; i < 30; i++) {
          const wk = pickOne(W.walks);
          peds.push({ kind: 'walk', wk, t: random(), dir: random() < 0.5 ? 1 : -1, speed: 20 + random() * 14, pause: 0, x: wk.x0, y: wk.y0, px: wk.x0, py: wk.y0, face: 1, look: makeLook(), step: random() * 10, wave: 0, moving: true });
        }
        for (const pz of W.plazas) {
          for (let i = 0; i < pz.n; i++) {
            const [x, y] = pickOne(pz.pts);
            const look = makeLook();
            if (pz.kids) {
              look.kid = true;
              look.scarf = null;
            }
            peds.push({ kind: 'plaza', pz, x, y, px: x, py: y, tx: x, ty: y, face: 1, speed: pz.kids ? 34 + random() * 16 : 16 + random() * 10, pause: random() * 3, look, step: 0, wave: 0, moving: false, ball: pz.kids && i === 0 });
          }
        }
        for (let i = 0; i < 3; i++) ducks.push({ x: 500 + i * 1350 + random() * 200, off: (random() - 0.5) * 100, v: (random() < 0.5 ? -1 : 1) * (9 + random() * 6), n: 2 + i });
        const bz = W.pois._bazaar;
        for (let i = 0; i < 9; i++) {
          const a = random() * TAU;
          const r = 58 + random() * 40;
          pigeons.push({ x: bz.kx + Math.cos(a) * r * 1.6, y: bz.ky + 30 + Math.sin(a) * r * 0.5, ph: random() * 10, fly: 0, face: random() < 0.5 ? -1 : 1 });
        }
      }

      // ----------------------------------------------------- driving --

      const PTS = [24, 12, 24, -12, -24, 12, -24, -12, 0, 13, 0, -13, 25, 0, -25, 0];
      /** How many points of the van's outline are off the road. */
      function blockedCount(x, y, a) {
        const c = Math.cos(a);
        const s = Math.sin(a);
        let n = 0;
        for (let i = 0; i < PTS.length; i += 2) {
          const mx = Math.floor((x + PTS[i] * c - PTS[i + 1] * s) / 4);
          const my = Math.floor((y + PTS[i] * s + PTS[i + 1] * c) / 4);
          if (mx < 0 || my < 0 || mx >= MW || my >= MH || !mask[my * MW + mx]) n++;
        }
        return n;
      }

      function stepCar(dt) {
        const driving = phase === 'drive';
        const gas = driving && (held.gas || keys.gas) ? 1 : 0;
        const brk = driving && (held.brake || keys.brake) ? 1 : 0;
        const want = driving ? (held.right || keys.right ? 1 : 0) - (held.left || keys.left ? 1 : 0) : 0;
        car.steer += (want - car.steer) * Math.min(1, dt * 9);
        let c = Math.cos(car.a);
        let s = Math.sin(car.a);
        let fwd = car.vx * c + car.vy * s;
        // Steering needs speed, and is a little calmer near the top speed.
        const turn = TURN * car.steer * clamp(Math.abs(fwd) / 90, 0, 1) * Math.sign(fwd) * (1 - (0.3 * Math.abs(fwd)) / MAX_FWD);
        const na = car.a + turn * dt;
        if (blockedCount(car.x, car.y, na) <= blockedCount(car.x, car.y, car.a)) car.a = na;
        c = Math.cos(car.a);
        s = Math.sin(car.a);
        fwd = car.vx * c + car.vy * s;
        let lx = car.vx - c * fwd;
        let ly = car.vy - s * fwd;
        if (gas) fwd += (fwd < 0 ? BRAKE : ACCEL * (1 - (0.35 * fwd) / MAX_FWD)) * dt;
        else if (brk) fwd -= (fwd > 5 ? BRAKE : ACCEL * 0.6) * dt;
        else {
          const d = DRAG * dt * (driving ? 1 : 3);
          fwd = Math.abs(fwd) <= d ? 0 : fwd - Math.sign(fwd) * d;
        }
        const rx = Math.floor(car.x / 4);
        const ry = Math.floor(car.y / 4);
        const onRoad = rx >= 0 && ry >= 0 && rx < MW && ry < MH && road[ry * MW + rx] === 1;
        const top = onRoad ? MAX_FWD : MAX_FWD * 0.72;
        if (fwd > top) fwd = Math.max(top, fwd - BRAKE * 0.5 * dt);
        fwd = clamp(fwd, -MAX_REV, MAX_FWD);
        const k = Math.exp(-GRIP * dt); // gentle drift: sideways speed fades
        lx *= k;
        ly *= k;
        car.vx = c * fwd + lx;
        car.vy = s * fwd + ly;
        car.fwd = fwd;
        car.gas = gas;
        car.brake = brk;
        car.wob = Math.max(0, car.wob - dt * 2.2);

        const here = blockedCount(car.x, car.y, car.a);
        const ok = (x, y) => {
          const b = blockedCount(x, y, car.a);
          return b === 0 || b < here;
        };
        const nx = car.x + car.vx * dt;
        const ny = car.y + car.vy * dt;
        if (ok(nx, ny)) {
          car.x = nx;
          car.y = ny;
        } else if (Math.abs(car.vx) > 1 && ok(nx, car.y)) {
          car.x = nx;
          if (Math.abs(car.vy) > 70) bonk(Math.abs(car.vy));
          car.vy *= -0.15;
          car.vx *= 0.98;
        } else if (Math.abs(car.vy) > 1 && ok(car.x, ny)) {
          car.y = ny;
          if (Math.abs(car.vx) > 70) bonk(Math.abs(car.vx));
          car.vx *= -0.15;
          car.vy *= 0.98;
        } else {
          const sp = Math.hypot(car.vx, car.vy);
          if (sp > 50) bonk(sp);
          car.vx *= -0.25;
          car.vy *= -0.25;
        }
        bumpTraffic();
      }

      /** Soft bumps with other cars: the van stops and bounces back a little. */
      function bumpTraffic() {
        const c = Math.cos(car.a);
        const s = Math.sin(car.a);
        for (const t of traffic) {
          if (Math.abs(t.x - car.x) > 64 || Math.abs(t.y - car.y) > 64) continue;
          const tc = Math.cos(t.a);
          const ts = Math.sin(t.a);
          let best = 0;
          let nx = 0;
          let ny = 0;
          for (const i of [-12, 0, 12]) {
            for (const j of [-11, 0, 11]) {
              const ax = car.x + c * i;
              const ay = car.y + s * i;
              const bx = t.x + tc * j;
              const by = t.y + ts * j;
              const d = Math.hypot(ax - bx, ay - by);
              const pen = 25 - d;
              if (pen > best && d > 0.01) {
                best = pen;
                nx = (ax - bx) / d;
                ny = (ay - by) / d;
              }
            }
          }
          if (best <= 0) continue;
          const before = blockedCount(car.x, car.y, car.a);
          const ox = car.x;
          const oy = car.y;
          car.x += nx * best;
          car.y += ny * best;
          if (blockedCount(car.x, car.y, car.a) > before) {
            car.x = ox;
            car.y = oy;
          }
          const vn = car.vx * nx + car.vy * ny;
          if (vn < 0) {
            car.vx -= nx * vn * 1.35;
            car.vy -= ny * vn * 1.35;
            if (-vn > 35) {
              bonk(-vn);
              t.wob = 1;
            }
          }
        }
      }

      // ------------------------------------------------------ traffic --

      function pickNext(t, node) {
        const opts = node.adj.filter((o) => o.e !== t.e);
        return pickOne(opts.length ? opts : node.adj);
      }
      /** Never drive into a crossing whose exit is full. */
      function exitFree(t, next) {
        const p = lanePos(next.e, next.d, JR + 24);
        if (Math.hypot(car.x - p.x, car.y - p.y) < 64) return false;
        const a = Math.atan2(p.ty, p.tx);
        for (const o of traffic) if (o !== t && Math.cos(o.a - a) > 0 && Math.hypot(o.x - p.x, o.y - p.y) < 50) return false;
        return true;
      }
      function startTurn(t, node) {
        const next = t.plan || pickNext(t, node);
        t.plan = null;
        const p0 = lanePos(t.e, t.d, t.e.len - JR);
        const p2 = lanePos(next.e, next.d, JR);
        let cx = (p0.x + p2.x) / 2;
        let cy = (p0.y + p2.y) / 2;
        const det = p0.tx * p2.ty - p0.ty * p2.tx;
        if (Math.abs(det) > 0.15) {
          const rx = p2.x - p0.x;
          const ry = p2.y - p0.y;
          const k = (rx * p2.ty - ry * p2.tx) / det;
          if (k > 0 && k < 160) {
            cx = p0.x + p0.tx * k;
            cy = p0.y + p0.ty * k;
          }
        }
        const pts = [];
        const cum = [0];
        for (let i = 0; i <= 10; i++) {
          const u = i / 10;
          const v = 1 - u;
          pts.push(v * v * p0.x + 2 * v * u * cx + u * u * p2.x, v * v * p0.y + 2 * v * u * cy + u * u * p2.y);
          if (i) cum.push(cum[i - 1] + Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]));
        }
        t.turn = { pts, cum, len: cum[10], next, node };
      }
      function turnPose(tr, u) {
        let i = 1;
        while (i < 10 && tr.cum[i] < u) i++;
        const l = tr.cum[i] - tr.cum[i - 1] || 1;
        const f = clamp((u - tr.cum[i - 1]) / l, 0, 1);
        const ax = tr.pts[2 * i - 2];
        const ay = tr.pts[2 * i - 1];
        const bx = tr.pts[2 * i];
        const by = tr.pts[2 * i + 1];
        return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f, a: Math.atan2(by - ay, bx - ax) };
      }
      function poseOf(t) {
        if (t.turn) return turnPose(t.turn, t.u);
        const p = lanePos(t.e, t.d, t.s);
        return { x: p.x, y: p.y, a: Math.atan2(p.ty, p.tx) };
      }
      function aheadBlocked(t) {
        const c = Math.cos(t.a);
        const s = Math.sin(t.a);
        const near = (x, y, reach, side) => {
          const dx = x - t.x;
          const dy = y - t.y;
          const f = dx * c + dy * s;
          return f > 0 && f < reach && Math.abs(-dx * s + dy * c) < side;
        };
        if (near(car.x, car.y, 82, 28)) return 1;
        for (const o of traffic) if (o !== t && near(o.x, o.y, 62, 20)) return 2;
        return 0;
      }
      /** In a crossing, only what is on the curve ahead matters. */
      function pathBlocked(t) {
        const tr = t.turn;
        for (let k = 1; k <= 3; k++) {
          const p = turnPose(tr, Math.min(tr.len, t.u + 14 * k));
          if (!tr.back && Math.hypot(car.x - p.x, car.y - p.y) < 40) return 1;
          for (const o of traffic) {
            if (o === t) continue;
            const waiting = !o.turn && !o.cleared && o.speed < 1;
            if (Math.hypot(o.x - p.x, o.y - p.y) < (waiting ? 22 : 28)) return 2;
          }
        }
        return 0;
      }
      /** Blocked for a while (the van is parked in the lane)? Turn round politely. */
      function startUturn(t) {
        const p0 = lanePos(t.e, t.d, t.s);
        const nd = -t.d;
        const ns = t.e.len - Math.max(JR, t.s - 8);
        const p2 = lanePos(t.e, nd, ns);
        for (const o of traffic) if (o !== t && Math.cos(o.a - t.a) < -0.5 && Math.hypot(o.x - p2.x, o.y - p2.y) < 80) return false;
        const c1x = p0.x + p0.tx * 28;
        const c1y = p0.y + p0.ty * 28;
        const c2x = p2.x - p2.tx * 28;
        const c2y = p2.y - p2.ty * 28;
        const pts = [];
        const cum = [0];
        for (let i = 0; i <= 10; i++) {
          const u = i / 10;
          const v = 1 - u;
          pts.push(
            v * v * v * p0.x + 3 * v * v * u * c1x + 3 * v * u * u * c2x + u * u * u * p2.x,
            v * v * v * p0.y + 3 * v * v * u * c1y + 3 * v * u * u * c2y + u * u * u * p2.y,
          );
          if (i) cum.push(cum[i - 1] + Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]));
        }
        const end = t.d > 0 ? t.e.b : t.e.a;
        if (t.cleared && end.lock === t.id) end.lock = -1;
        t.cleared = false;
        t.plan = null;
        t.turn = { pts, cum, len: cum[10], next: { e: t.e, d: nd }, node: end, s0: ns, back: true };
        t.u = 0;
        t.stuck = 0;
        return true;
      }
      function hitsVan(p) {
        if (Math.abs(p.x - car.x) > 70 || Math.abs(p.y - car.y) > 70) return false;
        const c = Math.cos(car.a);
        const s = Math.sin(car.a);
        const tc = Math.cos(p.a);
        const ts = Math.sin(p.a);
        for (const i of [-12, 0, 12]) {
          for (const j of [-11, 0, 11]) {
            if (Math.hypot(car.x + c * i - p.x - tc * j, car.y + s * i - p.y - ts * j) < 24) return true;
          }
        }
        return false;
      }
      function stepTraffic(t, dt) {
        t.wob = Math.max(0, t.wob - dt * 2);
        const end = t.d > 0 ? t.e.b : t.e.a;
        let target = t.cruise;
        if (t.turn) target = Math.min(target, 80);
        else {
          const toTurn = t.e.len - JR - t.s;
          if (end.deg >= 3 && !t.cleared) {
            // Every crossing is a stop sign: halt, look, then go when it's free.
            const stop = toTurn - 12;
            target = Math.min(target, Math.sqrt(Math.max(0, 2 * 240 * stop)));
            if (stop < 8 && t.speed < 14) {
              t.wait += dt;
              if (!t.plan) t.plan = pickNext(t, end);
              const free = end.lock === -1 || end.lock === t.id;
              if (t.wait > t.need && free && !aheadBlocked(t) && exitFree(t, t.plan)) {
                t.cleared = true;
                end.lock = t.id;
                t.wait = 0;
              } else if (t.wait > 6 + t.need && t.s > JR + 24 && startUturn(t)) {
                t.wait = 0;
              }
            }
          } else if (end.deg < 3 && toTurn < 60) target = Math.min(target, 85);
        }
        const block = t.turn ? pathBlocked(t) : aheadBlocked(t);
        if (block) target = 0;
        t.stuck = block && t.speed < 5 ? (t.stuck || 0) + dt : 0;
        if (!t.turn && t.stuck > (block === 1 ? 2.5 : 8) && t.s > JR + 24) startUturn(t);
        const rate = target > t.speed ? 150 : 340;
        t.speed += clamp(target - t.speed, -rate * dt, rate * dt);
        const move = t.speed * dt;
        if (move <= 0) return;
        const snap = { e: t.e, d: t.d, s: t.s, u: t.u, turn: t.turn, cleared: t.cleared, lockNode: t.lockNode };
        if (t.turn) {
          t.u += move;
          if (t.u >= t.turn.len) {
            const over = t.u - t.turn.len;
            t.lockNode = !t.turn.back && t.turn.node.deg >= 3 ? t.turn.node : null;
            t.e = t.turn.next.e;
            t.d = t.turn.next.d;
            t.s = (t.turn.s0 || JR) + over;
            t.turn = null;
            t.cleared = false;
            t.need = 0.4 + random() * 0.7;
          }
        } else {
          const limit = t.e.len - JR;
          const s = t.s + move;
          if (s >= limit && (end.deg < 3 || t.cleared)) {
            startTurn(t, end);
            t.u = s - limit;
          } else t.s = Math.min(s, limit);
        }
        const p = poseOf(t);
        if (hitsVan(p)) {
          Object.assign(t, snap);
          t.speed = 0;
          return;
        }
        t.x = p.x;
        t.y = p.y;
        t.a = p.a;
        if (t.lockNode && !t.turn && t.s > JR + 40) {
          if (t.lockNode.lock === t.id) t.lockNode.lock = -1;
          t.lockNode = null;
        }
      }

      // ------------------------------------------------------- people --

      function stepPeople(dt) {
        for (const p of peds) {
          p.px = p.x;
          p.py = p.y;
          p.wave = Math.max(0, p.wave - dt);
          if (p.pause > 0) {
            p.pause -= dt;
            p.moving = false;
            continue;
          }
          p.moving = true;
          p.step += dt * 9;
          if (p.kind === 'walk') {
            const wk = p.wk;
            const len = Math.hypot(wk.x1 - wk.x0, wk.y1 - wk.y0) || 1;
            p.t += (p.dir * p.speed * dt) / len;
            if (p.t > 1 || p.t < 0) {
              p.t = clamp(p.t, 0, 1);
              p.dir = -p.dir;
              p.pause = 0.8 + random() * 2.5;
            }
            p.x = wk.x0 + (wk.x1 - wk.x0) * p.t;
            p.y = wk.y0 + (wk.y1 - wk.y0) * p.t;
            const dx = (wk.x1 - wk.x0) * p.dir;
            if (Math.abs(dx) > 1) p.face = dx > 0 ? 1 : -1;
          } else {
            const dx = p.tx - p.x;
            const dy = p.ty - p.y;
            const d = Math.hypot(dx, dy);
            if (d < 2) {
              const [nx, ny] = pickOne(p.pz.pts);
              p.tx = nx + (random() - 0.5) * 30;
              p.ty = ny + (random() - 0.5) * 20;
              p.pause = 1 + random() * 3;
            } else {
              p.x += (dx / d) * Math.min(d, p.speed * dt);
              p.y += (dy / d) * Math.min(d, p.speed * dt);
              if (Math.abs(dx) > 1) p.face = dx > 0 ? 1 : -1;
            }
          }
        }
        for (const d of ducks) {
          d.x += d.v * dt;
          if (d.x < -60) d.x = WW + 40;
          if (d.x > WW + 60) d.x = -40;
        }
        for (const b of pigeons) b.fly = Math.max(0, b.fly - dt * 0.8);
        if (rider) rider.wave = Math.max(0, rider.wave - dt);
        for (let i = fx.length - 1; i >= 0; i--) if (clock - fx[i].t0 > fx[i].dur) fx.splice(i, 1);
        for (let i = toasts.length - 1; i >= 0; i--) if (clock - toasts[i].t0 > toasts[i].dur) toasts.splice(i, 1);
      }

      function stepCoins() {
        for (let i = 0; i < W.coins.length; i++) {
          if (clock - coinAt[i] < 25) continue;
          const c = W.coins[i];
          if (Math.abs(c.x - car.x) < 26 && Math.abs(c.y - car.y) < 26) {
            coinAt[i] = clock;
            round.coins += 1;
            coinSound();
            fx.push({ kind: 'pop', x: c.x, y: c.y, t0: clock, dur: 0.5 });
          }
        }
      }

      // ----------------------------------------------------- missions --

      const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      function toast(text, sub = '', stars = 0, dur = 2.4) {
        toasts.length = 0;
        toasts.push({ text, sub, stars, t0: clock, dur });
      }
      function newMission() {
        const houses = NAMED.map((n) => W.pois[n.id]);
        let m = null;
        for (let i = 0; i < 40 && !m; i++) {
          let c;
          if (random() < 0.55) {
            const shop = random() < 0.6 ? 'bakery' : 'grill';
            c = { type: 'food', shop, item: pickOne(FOODS[shop]), from: W.pois[shop], to: pickOne(houses) };
          } else {
            const nana = random() < 0.5;
            const place = W.pois[pickOne(PLACES)];
            const house = pickOne(houses);
            const home = random() < 0.4;
            c = { type: 'ride', nana, who: pickOne(nana ? NANAS : DEDOS), from: home ? place : house, to: home ? house : place, home };
          }
          if (Math.hypot(c.from.spot.x - car.x, c.from.spot.y - car.y) < 450) continue;
          if (manhattan(c.from.spot, c.to.spot) < 1000) continue;
          if (lastMission && (c.from === lastMission.to || c.to === lastMission.to || c.to === lastMission.from)) continue;
          m = c;
        }
        if (!m) m = { type: 'food', shop: 'bakery', item: 'burek', from: W.pois.bakery, to: W.pois.blue };
        m.stage = 'pick';
        m.limit = 0;
        m.left = 0;
        m.late = false;
        m.at = clock;
        if (m.type === 'ride') {
          const s = m.from.spot;
          const [sx, sy] = m.from.side;
          const look = makeLook();
          look.size = 1.08;
          look.shirt = pickOne(m.nana ? ['#c0507a', '#9b7ad1', '#4f7fbf', '#3f8f6b'] : ['#6b7a8f', '#7a5a3a', '#4a5a6a', '#5f7a5a']);
          look.scarf = m.nana ? pickOne(['#f5c542', '#f08fb5', '#ffffff', '#7fc4e8']) : null;
          look.hair = '#d9d9d9';
          look.cap = !m.nana;
          look.kid = false;
          rider = { x: s.x + sx * 31 + sy * 24, y: s.y + sy * 31 - sx * 24, look, wave: 0, face: -1 };
        }
        lastTick = -1;
        hold = 0;
        // A new job over the dispatch radio: bip-bip.
        sound.fx.blip(1046, { dur: 0.05, vol: 0.09, lp: 2000 });
        sound.fx.blip(1046, { dur: 0.05, vol: 0.09, lp: 2000, when: 0.09 });
        return m;
      }
      function missionText(m) {
        if (m.type === 'food') return m.stage === 'pick' ? `Uzmi ${FOOD_ACC[m.item]} iz ${m.from.label}` : `Odnesi ${FOOD_ACC[m.item]} do ${m.to.label}`;
        if (m.stage === 'pick') return `${m.who} čeka kod ${m.from.label}`;
        return `Odvezi ${WHO_ACC[m.who]} do ${m.to.label}`;
      }
      const missionTarget = (m) => (m.stage === 'pick' ? m.from : m.to);
      function glyphFor(p, m) {
        if (m && m.type === 'ride' && m.stage === 'pick') return [m.nana ? 'nana' : 'dedo', null];
        if (p.kind === 'house') return ['house', p.color];
        if (p.kind === 'shop') return [p.id === 'bakery' ? 'burek' : 'cevapi', null];
        return [p.id, null];
      }
      function ringColor(m) {
        const p = missionTarget(m);
        return p.kind === 'house' ? p.color : m.stage === 'pick' ? GOLD : '#3fbf8f';
      }

      function stepMission(dt) {
        const m = mission;
        if (m.stage === 'drop') {
          m.left -= dt;
          if (m.left > 0 && m.left < 10) {
            const sec = Math.ceil(m.left);
            if (sec !== lastTick) {
              lastTick = sec;
              sound.tone({ freq: 1320, type: 'sine', dur: 0.06, vol: 0.06, echo: 0 });
            }
          }
          if (m.left <= 0 && !m.late) {
            m.late = true;
            toast('Malo kasnimo, nema veze!', 'Samo vozi dalje');
          }
        }
        const tgt = missionTarget(m).spot;
        const d = Math.hypot(car.x - tgt.x, car.y - tgt.y);
        const sp = Math.hypot(car.vx, car.vy);
        if (d < RING_R - 4) {
          if (sp < 48) {
            hold += dt;
            tooFast = 0;
          } else {
            hold = Math.max(0, hold - dt * 2);
            tooFast = 1;
          }
          if (hold >= 0.45) stageDone(m);
        } else {
          hold = Math.max(0, hold - dt * 3);
          tooFast = Math.max(0, tooFast - dt * 1.5);
        }
      }
      function stageDone(m) {
        hold = 0;
        tooFast = 0;
        if (m.stage === 'pick') {
          m.stage = 'drop';
          m.limit = Math.round(18 + manhattan(m.from.spot, m.to.spot) / 105);
          m.left = m.limit;
          // The van's sliding door opens and thunks shut.
          sound.noise({ type: 'bandpass', freq: 600, sweep: 1400, q: 0.8, dur: 0.3, vol: 0.35, attack: 0.08 });
          sound.fx.thud({ freq: 140, vol: 0.35, when: 0.28 });
          if (m.type === 'ride' && rider) {
            fx.push({ kind: 'board', x: rider.x, y: rider.y, look: rider.look, t0: clock, dur: 0.45 });
            rider = null;
            toast(`${m.who} je u kombiju!`, `${seconds(m.limit)} do ${m.to.label}`);
          } else {
            fx.push({ kind: 'item', glyph: m.shop === 'bakery' ? 'burek' : 'cevapi', x: m.from.x, y: m.from.y, t0: clock, dur: 0.5 });
            toast(`${m.item[0].toUpperCase()}${m.item.slice(1)} u kombiju!`, `${seconds(m.limit)} do ${m.to.label}`);
          }
          return;
        }
        const stars = m.left <= 0 ? 1 : m.left / m.limit >= 0.4 ? 3 : 2;
        const coins = 10 + stars * 5;
        round.coins += coins;
        round.done += 1;
        round.stars += stars;
        sound.ui.win();
        toast(m.type === 'ride' ? 'Allah razi bio!' : 'Dostavljeno! Hvala!', `+${coins} ${coinsWord(coins)}`, stars, 2.8);
        for (let i = 0; i < 8; i++) fx.push({ kind: 'fly', x: car.x, y: car.y, t0: clock + i * 0.06, dur: 0.75 + i * 0.06, sx: (random() - 0.5) * 90, sy: -40 - random() * 50 });
        if (m.type === 'ride') {
          const p = m.to;
          const [sx, sy] = p.side;
          fx.push({ kind: 'alight', look: makeRiderLook(m), x: car.x, y: car.y, tx: p.spot.x + sx * 40, ty: p.spot.y + sy * 40, t0: clock, dur: 1.6 });
        } else {
          fx.push({ kind: 'drop', glyph: m.shop === 'bakery' ? 'burek' : 'cevapi', x: car.x, y: car.y, tx: m.to.x, ty: m.to.y, t0: clock, dur: 0.7 });
        }
        lastMission = m;
        mission = null;
        nextMissionAt = clock + 2;
        if (round.done >= ROUND_MISSIONS) finishRound(true);
      }
      function makeRiderLook(m) {
        return { shirt: m.nana ? '#c0507a' : '#6b7a8f', skin: SKINS[0], hair: '#d9d9d9', scarf: m.nana ? '#f5c542' : null, legs: '#4a4f5a', kid: false, cap: !m.nana, size: 1.08 };
      }

      // -------------------------------------------------------- round --

      function startRound() {
        round = { coins: 0, done: 0, stars: 0, left: ROUND_TIME, endAt: 0 };
        mission = null;
        rider = null;
        lastMission = null;
        nextMissionAt = clock + 0.8;
        hold = 0;
        newBest = false;
        phase = 'drive';
        toasts.length = 0;
        ctx.setBusy(true);
        engineStart();
        toast('Bismillah, krećemo!', 'Pet zadataka ili tri minute', 0, 2);
      }
      function finishRound(allDone) {
        if (round.endAt) return;
        round.endAt = clock + 1.8;
        phase = 'ending';
        mission = null;
        rider = null;
        toast(allDone ? 'Pet zadataka obavljeno!' : 'Vrijeme je isteklo!', 'Odlična vožnja', 0, 1.8);
        engineStop(false);
      }
      function showResults() {
        phase = 'result';
        ctx.setBusy(false);
        engineStop(false);
        stats.deliveries += round.done;
        stats.coins += round.coins;
        if (round.coins > stats.best) {
          newBest = stats.best > 0 || round.coins > 0;
          stats.best = round.coins;
        }
        store.set('deliveries', stats.deliveries);
        store.set('coins', stats.coins);
        store.set('best', stats.best);
        // Parked for the day: the handbrake, then the engine off.
        sound.fx.ratchet({ n: 6, vol: 0.25, gap: 0.03, freq: 2400 });
        sound.fx.rev({ from: 75, to: 45, dur: 0.5, vol: 0.12, type: 'square', lp: 400, when: 0.2 });
      }

      // ------------------------------------------------------- update --

      function update(dt) {
        clock += dt;
        car.px = car.x;
        car.py = car.y;
        car.pa = car.a;
        cam.px = cam.x;
        cam.py = cam.y;
        for (const t of traffic) {
          t.px = t.x;
          t.py = t.y;
          t.pa = t.a;
        }
        stepCar(dt);
        for (const t of traffic) stepTraffic(t, dt);
        stepPeople(dt);
        if (phase === 'drive') {
          round.left -= dt;
          stepCoins();
          if (!mission && clock >= nextMissionAt) mission = newMission();
          if (mission) stepMission(dt);
          if (round.left <= 0) finishRound(false);
        } else if (phase === 'ending' && clock >= round.endAt) showResults();
        // The camera leads the van a little, and sits it above the controls.
        let tx;
        let ty;
        if (phase === 'start') {
          tx = 2230 + Math.sin(clock * 0.08) * 260;
          ty = 930 + Math.sin(clock * 0.11) * 70;
        } else {
          tx = car.x + car.vx * 0.42;
          ty = car.y + car.vy * 0.42 + 40;
        }
        const f = 1 - Math.exp(-dt * (phase === 'start' ? 1.5 : 4));
        cam.x += (tx - cam.x) * f;
        cam.y += (ty - cam.y) * f;
        cam.x = clamp(cam.x, w / 2, WW - w / 2);
        cam.y = clamp(cam.y, h / 2, WH - h / 2);
      }

      // -------------------------------------------------------- drawing --

      function text(str, x, y, size, color, weight = 600, align = 'center') {
        g.font = `${weight} ${size}px ${FONT}`;
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.fillStyle = color;
        g.fillText(str, x, y);
      }
      function star(x, y, r, fill) {
        const p = [];
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const rad = i % 2 ? r * 0.46 : r;
          p.push(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
        }
        g.fillStyle = fill;
        poly(g, p);
        g.fill();
      }

      /** A little upright person standing at (x, y), the feet. */
      function drawPerson(x, y, look, step, moving, wave, scale = 1) {
        const s = look.size * (look.kid ? 0.78 : 1) * scale;
        g.save();
        g.translate(x, y);
        g.scale(s, s);
        g.fillStyle = SHADOW;
        g.beginPath();
        g.ellipse(2, 0, 7, 3, 0, 0, TAU);
        g.fill();
        const sw = moving ? Math.sin(step) * 2.2 : 0;
        g.fillStyle = look.legs;
        g.fillRect(-4.2, -8, 3.4, 8 + sw * 0.5);
        g.fillRect(0.8, -8, 3.4, 8 - sw * 0.5);
        g.fillStyle = look.shirt;
        rr(g, -5.5, -19, 11, 13, 4);
        g.fill();
        g.fillStyle = shade(look.shirt.length === 7 ? look.shirt : '#888888', -0.18);
        if (wave > 0) {
          const wv = Math.sin(clock * 14) * 2.5;
          g.fillRect(-7.6, -18 - sw * 0.4, 2.6, 8);
          g.fillRect(4.6, -27, 2.6, 10);
          g.fillStyle = look.skin;
          circ(g, 6 + wv, -28, 2.4);
          g.fill();
        } else {
          g.fillRect(-7.6, -18 + sw * 0.4, 2.6, 8);
          g.fillRect(5, -18 - sw * 0.4, 2.6, 8);
        }
        if (look.scarf) {
          g.fillStyle = look.scarf;
          circ(g, 0, -23.5, 6.2);
          g.fill();
          g.fillStyle = look.skin;
          circ(g, 0, -22.5, 3.9);
          g.fill();
        } else {
          g.fillStyle = look.skin;
          circ(g, 0, -23.5, 5.2);
          g.fill();
          g.fillStyle = look.hair;
          g.beginPath();
          g.arc(0, -24, 5.4, Math.PI, 0);
          g.fill();
          if (look.cap) {
            g.fillStyle = '#4a4f5a';
            rr(g, -6, -30.5, 12, 5, 2);
            g.fill();
            g.fillRect(-1, -27, 8, 2.4);
          }
        }
        g.restore();
      }

      function drawCar(img, x, y, a, L, Wd, wob, lights) {
        g.save();
        g.translate(x + 4, y + 5);
        g.rotate(a);
        g.fillStyle = SHADOW;
        rr(g, -L / 2, -Wd / 2, L, Wd, 6);
        g.fill();
        g.restore();
        g.save();
        g.translate(x, y);
        g.rotate(a + Math.sin(clock * 38) * 0.09 * wob);
        if (wob) g.scale(1 + 0.06 * wob, 1 + 0.06 * wob);
        g.drawImage(img, -(L + 10) / 2, -(Wd + 10) / 2, L + 10, Wd + 10);
        if (lights) {
          g.fillStyle = lights;
          g.fillRect(-L / 2 - 1, -11, 4, 6);
          g.fillRect(-L / 2 - 1, 5, 4, 6);
        }
        g.restore();
      }

      function drawPin(x, y, color, kind, kcolor) {
        y += Math.sin(clock * 4) * 4;
        g.fillStyle = color;
        g.beginPath();
        g.arc(x, y - 30, 21, Math.PI * 0.78, Math.PI * 0.22);
        g.lineTo(x, y);
        g.closePath();
        g.fill();
        g.strokeStyle = '#ffffff';
        g.lineWidth = 3;
        g.stroke();
        g.fillStyle = '#ffffff';
        circ(g, x, y - 30, 15);
        g.fill();
        glyph(g, kind, x, y - 30, 24, kcolor);
      }

      function drawBubble(x, y, str) {
        g.font = `600 20px ${FONT}`;
        const tw = g.measureText(str).width + 20;
        g.fillStyle = '#ffffff';
        rr(g, x - tw / 2, y - 30, tw, 30, 10);
        g.fill();
        poly(g, [x - 6, y - 1, x + 6, y - 1, x, y + 7]);
        g.fill();
        text(str, x, y - 14, 20, DARK, 600);
      }

      function drawWorld(alpha, vx, vy) {
        const vis = (x, y, m) => x > vx - m && x < vx + w + m && y > vy - m && y < vy + h + m;
        // Coins, spinning.
        for (let i = 0; i < W.coins.length; i++) {
          if (clock - coinAt[i] < 25) continue;
          const c = W.coins[i];
          if (!vis(c.x, c.y, 20)) continue;
          const sx = 0.3 + 0.7 * Math.abs(Math.cos(clock * 3 + i));
          g.drawImage(coinImg, c.x - 11 * sx, c.y - 11, 22 * sx, 22);
        }
        // The ring: a crisp circle to stop in.
        const m = mission;
        if (m && phase === 'drive') {
          const s = missionTarget(m).spot;
          const col = ringColor(m);
          const r = RING_R * (1 + Math.sin(clock * 5) * 0.05);
          g.globalAlpha = 0.3;
          g.fillStyle = col;
          circ(g, s.x, s.y, r);
          g.fill();
          g.globalAlpha = 1;
          g.lineWidth = 6;
          g.strokeStyle = col;
          g.stroke();
          g.lineWidth = 2;
          g.strokeStyle = '#ffffff';
          circ(g, s.x, s.y, r + 4);
          g.stroke();
          if (hold > 0) {
            g.lineWidth = 7;
            g.lineCap = 'round';
            g.beginPath();
            g.arc(s.x, s.y, r - 11, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(hold / 0.45, 0, 1));
            g.stroke();
            g.lineCap = 'butt';
          }
        }
        // Ducks paddling down the river.
        for (const d of ducks) {
          if (!vis(d.x, riverY(d.x), 120)) continue;
          const dir = Math.sign(d.v);
          for (let k = d.n; k >= 0; k--) {
            const x = d.x - dir * k * 17;
            // Under a bridge for a moment.
            if (Math.abs(x - XS[1]) < 56 || Math.abs(x - XS[3]) < 58 || Math.abs(x - XS[5]) < 56) continue;
            const y = riverY(x) + d.off + Math.sin(clock * 2 + k) * 1.2;
            const s = k ? 0.62 : 1;
            g.strokeStyle = C.ripple;
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(x - dir * 9 * s, y - 5 * s);
            g.lineTo(x - dir * 16 * s, y - 8 * s);
            g.moveTo(x - dir * 9 * s, y + 5 * s);
            g.lineTo(x - dir * 16 * s, y + 8 * s);
            g.stroke();
            g.fillStyle = k ? '#f5d44a' : '#9a7a58';
            g.beginPath();
            g.ellipse(x, y, 9 * s, 6 * s, 0, 0, TAU);
            g.fill();
            g.fillStyle = k ? '#f5d44a' : '#2f6a43';
            circ(g, x + dir * 7 * s, y - 3 * s, 4.2 * s);
            g.fill();
            g.fillStyle = '#f08a3c';
            g.fillRect(x + dir * 10 * s - (dir < 0 ? 4 * s : 0), y - 3.5 * s, 4 * s, 2.2 * s);
          }
        }
        // People on the sidewalks and plazas.
        for (const p of peds) {
          const x = p.px + (p.x - p.px) * alpha;
          const y = p.py + (p.y - p.py) * alpha;
          if (!vis(x, y, 40)) continue;
          drawPerson(x, y, p.look, p.step, p.moving, p.wave);
          if (p.ball) {
            g.fillStyle = '#ffffff';
            circ(g, x + p.face * 9, y - 1, 4);
            g.fill();
            g.strokeStyle = DARK;
            g.lineWidth = 1.2;
            g.stroke();
          }
        }
        if (rider) drawPerson(rider.x, rider.y, rider.look, 0, false, m && m.stage === 'pick' ? 1 : rider.wave);
        for (const f of fx) {
          const t = clamp((clock - f.t0) / f.dur, 0, 1);
          if (clock < f.t0) continue;
          if (f.kind === 'board') {
            drawPerson(f.x + (car.x - f.x) * t, f.y + (car.y - f.y) * t, f.look, t * 20, true, 0, 1 - t * 0.8);
          } else if (f.kind === 'alight') {
            const u = clamp(t * 1.4, 0, 1);
            g.globalAlpha = t > 0.75 ? (1 - t) * 4 : 1;
            drawPerson(f.x + (f.tx - f.x) * u, f.y + (f.ty - f.y) * u, f.look, t * 30, u < 1, u >= 1 ? 1 : 0);
            g.globalAlpha = 1;
          } else if (f.kind === 'item' || f.kind === 'drop') {
            const [ax, ay, bx, by] = f.kind === 'item' ? [f.x, f.y, car.x, car.y] : [f.x, f.y, f.tx, f.ty];
            const lift = Math.sin(t * Math.PI) * 50;
            glyph(g, f.glyph, ax + (bx - ax) * t, ay + (by - ay) * t - lift, 30 * (1 - t * 0.4));
          } else if (f.kind === 'pop') {
            g.globalAlpha = 1 - t;
            g.strokeStyle = GOLD;
            g.lineWidth = 3;
            circ(g, f.x, f.y, 8 + t * 20);
            g.stroke();
            text('+1', f.x, f.y - 20 - t * 26, 20, '#ffffff', 600);
            g.globalAlpha = 1;
          }
        }
        // Traffic, then the van on top.
        for (const t of traffic) {
          const x = t.px + (t.x - t.px) * alpha;
          const y = t.py + (t.y - t.py) * alpha;
          if (!vis(x, y, 40)) continue;
          const a = t.pa + angDiff(t.pa, t.a) * alpha;
          drawCar(t.img, x, y, a, CAR_L, CAR_W, t.wob, t.speed < 10 ? '#ff4a3a' : null);
        }
        const x = car.px + (car.x - car.px) * alpha;
        const y = car.py + (car.y - car.py) * alpha;
        const a = car.pa + angDiff(car.pa, car.a) * alpha;
        const lights = car.brake ? (car.fwd < -2 ? '#ffffff' : '#ff4a3a') : null;
        drawCar(vanImg, x, y, a, VAN_L, VAN_W, car.wob, lights);
        // Pigeons around the fountain kiosk; a horn sends them up for a moment.
        for (const b of pigeons) {
          if (!vis(b.x, b.y, 40)) continue;
          const up = b.fly > 0 ? Math.sin(b.fly * Math.PI) * 26 : 0;
          const peck = b.fly > 0 ? 0 : Math.max(0, Math.sin(clock * 3 + b.ph)) * 2;
          g.fillStyle = SHADOW;
          g.beginPath();
          g.ellipse(b.x + 1, b.y + 2, 5, 2, 0, 0, TAU);
          g.fill();
          g.fillStyle = '#9aa3ad';
          g.beginPath();
          g.ellipse(b.x, b.y - 3 - up, 6, 4, 0, 0, TAU);
          g.fill();
          if (up > 0) {
            const flap = Math.sin(clock * 30) * 5;
            g.fillStyle = '#b8c0c8';
            poly(g, [b.x - 2, b.y - 4 - up, b.x - 9, b.y - 9 - up - flap, b.x + 2, b.y - 5 - up]);
            g.fill();
            poly(g, [b.x + 2, b.y - 4 - up, b.x + 9, b.y - 9 - up - flap, b.x - 2, b.y - 5 - up]);
            g.fill();
          }
          g.fillStyle = '#6f7a86';
          circ(g, b.x + b.face * 5, b.y - 6 - up + peck, 2.8);
          g.fill();
        }
        // Smoke from the bakery's and the grill's chimneys.
        for (const p of [W.pois.bakery, W.pois.grill]) {
          const [cx, cy] = p.chimney;
          if (!vis(cx, cy, 80)) continue;
          for (let k = 0; k < 4; k++) {
            const age = (clock * 0.45 + k * 0.25) % 1;
            g.fillStyle = `rgba(250, 248, 242, ${0.75 * (1 - age)})`;
            circ(g, cx + age * 22 + Math.sin(age * 6 + k) * 3, cy - 10 - age * 50, 4 + age * 9);
            g.fill();
          }
        }
        // Where to go: the house outlined, a pin above, a waving nana.
        if (m && phase === 'drive') {
          const p = missionTarget(m);
          const [kind, kc] = glyphFor(p, m);
          if (m.type === 'ride' && m.stage === 'pick' && rider) {
            drawBubble(rider.x, rider.y - 38 * rider.look.size, 'Hej!');
          } else if (p.kind === 'house') {
            const o = p.rect;
            g.lineWidth = 4;
            g.strokeStyle = Math.sin(clock * 6) > 0 ? '#ffffff' : p.color;
            g.strokeRect(o.x - 6, o.y - 6, o.w + 12, o.h + o.wallH + 12);
            drawPin(p.x, o.y - 6, p.color, kind, kc);
          } else {
            const top = p.id === 'mosque' ? p.y - 70 : p.id === 'market' ? p.y - 64 : p.y - 20;
            drawPin(p.x, top, ringColor(m), kind, kc);
          }
        }
      }

      // ------------------------------------------------------------ HUD --

      function pill(x, y, pw, ph, fill = PANEL) {
        g.fillStyle = fill;
        rr(g, x, y, pw, ph, Math.min(ph / 2, 24));
        g.fill();
      }
      const mmss = (s) => {
        const v = Math.max(0, Math.ceil(s));
        return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
      };

      function drawTop() {
        // Coins, beside the launcher's back button.
        pill(80, 14, 124, 52);
        g.drawImage(coinImg, 92, 25, 30, 30);
        text(String(round.coins), 132, 41, 26, '#ffffff', 600, 'left');
        // The job, at the top centre.
        const pw = Math.min(612, w - 2 * 206);
        const px = w / 2 - pw / 2;
        pill(px, 12, pw, 56);
        const m = mission;
        if (m) {
          const p = missionTarget(m);
          const [kind, kc] = glyphFor(p, m);
          g.fillStyle = '#ffffff';
          circ(g, px + 30, 40, 20);
          g.fill();
          glyph(g, m.type === 'food' ? (m.shop === 'bakery' ? 'burek' : 'cevapi') : m.nana ? 'nana' : 'dedo', px + 30, 40, 30);
          const timerW = m.stage === 'drop' ? 84 : 14;
          let size = 22;
          const str = missionText(m);
          g.font = `600 ${size}px ${FONT}`;
          while (size > 19 && g.measureText(str).width > pw - 64 - timerW) {
            size -= 1;
            g.font = `600 ${size}px ${FONT}`;
          }
          const strW = g.measureText(str).width;
          text(str, px + 60, 41, size, '#ffffff', 600, 'left');
          if (kind === 'house') {
            g.fillStyle = kc;
            rr(g, px + 60, 56, Math.min(pw - 140, strW), 4, 2);
            g.fill();
          }
          if (m.stage === 'drop') {
            const low = m.left < 10;
            if (low) {
              pill(px + pw - 86, 18, 78, 44, m.left <= 0 ? '#8a8f9c' : '#e0604f');
            }
            text(mmss(m.left), px + pw - 47, 41, 24, '#ffffff', 600);
          }
        } else if (phase === 'drive') {
          text('Stiže novi zadatak…', w / 2, 41, 22, 'rgba(255, 255, 255, 0.7)', 400);
        } else {
          text('Runda je gotova', w / 2, 41, 22, '#ffffff', 600);
        }
        // Round clock and the five jobs as dots.
        pill(w / 2 - 112, 74, 224, 38);
        text(mmss(round.left), w / 2 - 54, 94, 22, round.left < 20 ? '#ffb4a8' : '#ffffff', 600);
        for (let i = 0; i < ROUND_MISSIONS; i++) {
          const cx = w / 2 + 6 + i * 20;
          if (i < round.done) star(cx, 93, 9, GOLD);
          else {
            g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
            g.lineWidth = 2;
            circ(g, cx, 93, 5);
            g.stroke();
          }
        }
      }

      function drawToast() {
        const t = toasts[0];
        if (!t || phase === 'start' || phase === 'result') return;
        const age = clock - t.t0;
        const a = clamp(Math.min(age / 0.18, (t.dur - age) / 0.3), 0, 1);
        if (a <= 0) return;
        g.globalAlpha = a;
        g.font = `600 26px ${FONT}`;
        const tw = g.measureText(t.text).width;
        g.font = `400 20px ${FONT}`;
        const sw = (t.sub ? g.measureText(t.sub).width : 0) + (t.stars ? 3 * 28 + 12 : 0);
        const pw = Math.max(tw, sw) + 56;
        const two = t.sub || t.stars;
        const ph = two ? 78 : 50;
        const y = 124 - (1 - a) * 8;
        pill(w / 2 - pw / 2, y, pw, ph);
        text(t.text, w / 2, y + 26, 26, '#ffffff', 600);
        if (two) {
          let x = w / 2 - sw / 2;
          if (t.stars) {
            for (let i = 0; i < 3; i++) star(x + 12 + i * 28, y + 55, 11, i < t.stars ? GOLD : 'rgba(255, 255, 255, 0.22)');
            x += 3 * 28 + 12;
          }
          if (t.sub) text(t.sub, x, y + 56, 20, 'rgba(255, 255, 255, 0.78)', 400, 'left');
        }
        g.globalAlpha = 1;
      }

      function drawMinimap() {
        const M = ui.map;
        pill(M.x - 6, M.y - 6, M.w + 12, M.h + 12);
        g.save();
        rr(g, M.x, M.y, M.w, M.h, 12);
        g.clip();
        g.drawImage(minimap, M.x, M.y, M.w, M.h);
        const k = M.w / WW;
        if (mission && phase === 'drive') {
          const s = missionTarget(mission).spot;
          const r = 6 + Math.sin(clock * 6) * 1.5;
          g.fillStyle = '#ffffff';
          circ(g, M.x + s.x * k, M.y + s.y * k, r + 2.5);
          g.fill();
          g.fillStyle = ringColor(mission);
          circ(g, M.x + s.x * k, M.y + s.y * k, r);
          g.fill();
        }
        g.translate(M.x + car.x * k, M.y + car.y * k);
        g.rotate(car.a);
        g.fillStyle = GOLD;
        g.strokeStyle = DARK;
        g.lineWidth = 2;
        poly(g, [9, 0, -6, -6, -3, 0, -6, 6]);
        g.fill();
        g.stroke();
        g.restore();
      }

      function drawControls() {
        const steer = (b, dir, on) => {
          g.fillStyle = on ? GOLD : 'rgba(20, 26, 46, 0.74)';
          rr(g, b.x, b.y, b.w, b.h, 26);
          g.fill();
          g.lineWidth = 3;
          g.strokeStyle = on ? '#b98316' : 'rgba(255, 255, 255, 0.5)';
          g.stroke();
          const cx = b.x + b.w / 2 + dir * 3;
          const cy = b.y + b.h / 2;
          g.strokeStyle = on ? DARK : '#ffffff';
          g.lineWidth = 11;
          g.lineCap = 'round';
          g.lineJoin = 'round';
          g.beginPath();
          g.moveTo(cx - 11 * dir, cy - 26);
          g.lineTo(cx + 13 * dir, cy);
          g.lineTo(cx - 11 * dir, cy + 26);
          g.stroke();
          g.lineCap = 'butt';
        };
        steer(ui.left, -1, held.left || keys.left);
        steer(ui.right, 1, held.right || keys.right);
        const H = ui.horn;
        const on = held.horn > 0 || clock - hornAt < 0.25;
        g.fillStyle = '#b98316';
        circ(g, H.x, H.y + 5, H.r);
        g.fill();
        const hy = H.y + (on ? 4 : 0);
        g.fillStyle = on ? '#f7cd6b' : GOLD;
        circ(g, H.x, hy, H.r);
        g.fill();
        g.strokeStyle = DARK;
        g.lineWidth = 3.5;
        g.lineCap = 'round';
        for (const r of [13, 21]) {
          g.beginPath();
          g.arc(H.x, hy + 2, r, -Math.PI * 0.75, -Math.PI * 0.25);
          g.stroke();
        }
        g.lineCap = 'butt';
        text('BIP', H.x, hy + 13, 20, DARK, 600);
        const pedal = (b, label, col, dark, down) => {
          const dy = down ? 5 : 0;
          g.fillStyle = dark;
          rr(g, b.x, b.y + 6, b.w, b.h, 24);
          g.fill();
          g.fillStyle = down ? shade(col, 0.14) : col;
          rr(g, b.x, b.y + dy, b.w, b.h, 24);
          g.fill();
          g.fillStyle = dark;
          for (let ty = b.y + dy + 22; ty < b.y + dy + b.h - 54; ty += 16) {
            rr(g, b.x + 24, ty, b.w - 48, 6, 3);
            g.fill();
          }
          text(label, b.x + b.w / 2, b.y + dy + b.h - 28, label.length > 5 ? 18 : label.length > 3 ? 22 : 26, '#ffffff', 600);
        };
        pedal(ui.brake, 'KOČNICA', '#e0604f', '#b0443a', held.brake || keys.brake);
        pedal(ui.gas, 'GAS', '#3fae5f', '#2a8545', held.gas || keys.gas);
      }

      /** Off screen? A badge at the edge points the way. */
      function drawPointer(vx, vy) {
        const m = mission;
        if (!m || phase !== 'drive') return;
        const s = missionTarget(m).spot;
        const sx = s.x - vx;
        const sy = s.y - vy;
        const mg = 48;
        const top = 150;
        const bot = h - 182;
        if (sx > mg && sx < w - mg && sy > top && sy < bot) return;
        const cx = w / 2;
        const cy = (top + bot) / 2;
        const dx = sx - cx;
        const dy = sy - cy;
        const kx = dx ? ((dx > 0 ? w - mg : mg) - cx) / dx : Infinity;
        const ky = dy ? ((dy > 0 ? bot : top) - cy) / dy : Infinity;
        const k = Math.min(kx, ky);
        const ax = cx + dx * k;
        const ay = cy + dy * k;
        const col = ringColor(m);
        g.save();
        g.translate(ax, ay);
        g.rotate(Math.atan2(dy, dx));
        g.fillStyle = col;
        poly(g, [44, 0, 24, -15, 24, 15]);
        g.fill();
        g.restore();
        g.fillStyle = '#ffffff';
        circ(g, ax, ay, 28);
        g.fill();
        g.lineWidth = 5;
        g.strokeStyle = col;
        g.stroke();
        const [kind, kc] = glyphFor(missionTarget(m), m);
        glyph(g, kind, ax, ay, 32, kc);
      }

      function drawFlyingCoins(vx, vy) {
        for (const f of fx) {
          if (f.kind !== 'fly' || clock < f.t0) continue;
          const u = clamp((clock - f.t0) / 0.75, 0, 1);
          const ax = f.x - vx;
          const ay = f.y - vy;
          const cx = ax + f.sx;
          const cy = ay + f.sy - 60;
          const v = 1 - u;
          const x = v * v * ax + 2 * v * u * cx + u * u * 107;
          const y = v * v * ay + 2 * v * u * cy + u * u * 40;
          g.drawImage(coinImg, x - 12, y - 12, 24, 24);
        }
      }

      function button(label, cx, y, bw) {
        ui.go = { x: cx - bw / 2, y, w: bw, h: 74 };
        const k = pressedBtn === 'go' ? 0.95 : 1;
        const bh = 74 * k;
        const bww = bw * k;
        g.fillStyle = '#b98316';
        rr(g, cx - bww / 2, y + (74 - bh) / 2 + 5, bww, bh, bh / 2);
        g.fill();
        g.fillStyle = GOLD;
        rr(g, cx - bww / 2, y + (74 - bh) / 2, bww, bh, bh / 2);
        g.fill();
        text(label, cx, y + 38, 30 * k, DARK, 600);
      }

      function drawStart() {
        const cw = Math.min(540, w - 80);
        const ch = 344;
        const x = w / 2 - cw / 2;
        const y = Math.max(96, h / 2 - ch / 2 + 20);
        pill(x, y, cw, ch, PANEL);
        g.save();
        g.translate(w / 2, y + 62 + Math.sin(clock * 3) * 2);
        g.scale(1.9, 1.9);
        g.drawImage(vanImg, -(VAN_L + 10) / 2, -(VAN_W + 10) / 2, VAN_L + 10, VAN_W + 10);
        g.restore();
        glyph(g, 'burek', w / 2 - 112, y + 62, 40);
        glyph(g, 'mosque', w / 2 + 112, y + 62, 40);
        text('Čaršijski kombi', w / 2, y + 134, 46, '#ffffff', 600);
        text('Donesi burek kući i povezi nanu.', w / 2, y + 178, 21, 'rgba(255, 255, 255, 0.75)', 400);
        button('Vozi', w / 2, y + 210, 240);
        const line = stats.deliveries > 0 ? `Dostava do sada: ${stats.deliveries}  ·  rekord: ${stats.best} ${coinsWord(stats.best)}` : 'Lijevim palcem upravljaš, desnim voziš';
        text(line, w / 2, y + 314, 20, 'rgba(255, 255, 255, 0.6)', 400);
      }

      function drawResult() {
        const cw = Math.min(620, w - 80);
        const ch = 392;
        const x = w / 2 - cw / 2;
        const y = Math.max(92, h / 2 - ch / 2 + 14);
        pill(x, y, cw, ch, PANEL);
        text(newBest ? 'Novi rekord!' : 'Odlična vožnja!', w / 2, y + 54, 44, newBest ? GOLD : '#ffffff', 600);
        const n = round.done ? Math.round(round.stars / round.done) : 0;
        for (let i = 0; i < 3; i++) star(w / 2 - 60 + i * 60, y + 116, 24, i < n ? GOLD : 'rgba(255, 255, 255, 0.18)');
        const cols = [['Dostave', round.done], ['Novčići', round.coins], ['Rekord', stats.best]];
        cols.forEach(([label, v], i) => {
          const cx = w / 2 + (i - 1) * 180;
          text(String(v), cx, y + 192, 46, i === 1 ? GOLD : '#ffffff', 600);
          text(label, cx, y + 232, 20, 'rgba(255, 255, 255, 0.66)', 400);
        });
        button('Vozi opet', w / 2, y + 278, 300);
      }

      function render(alpha) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const cx = cam.px + (cam.x - cam.px) * alpha;
        const cy = cam.py + (cam.y - cam.py) * alpha;
        const vx = Math.round(clamp(cx - w / 2, 0, WW - w));
        const vy = Math.round(clamp(cy - h / 2, 0, WH - h));
        const i0 = Math.max(0, Math.floor(vx / CW));
        const i1 = Math.min(NCX - 1, Math.floor((vx + w - 1) / CW));
        const j0 = Math.max(0, Math.floor(vy / CH));
        const j1 = Math.min(NCY - 1, Math.floor((vy + h - 1) / CH));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g.drawImage(chunk(i, j), i * CW - vx, j * CH - vy);
        g.save();
        g.translate(-vx, -vy);
        drawWorld(alpha, vx, vy);
        g.restore();
        if (phase === 'drive' || phase === 'ending') {
          drawPointer(vx, vy);
          drawTop();
          drawMinimap();
          if (phase === 'drive') drawControls();
          drawFlyingCoins(vx, vy);
          if (tooFast > 0 && mission) {
            g.globalAlpha = Math.min(1, tooFast * 2);
            pill(w / 2 - 170, h - 196, 340, 44);
            text('Uspori i stani u krug', w / 2, h - 173, 20, '#ffffff', 600);
            g.globalAlpha = 1;
          }
          drawToast();
        } else if (phase === 'start') {
          g.fillStyle = 'rgba(20, 26, 46, 0.18)';
          g.fillRect(0, 0, w, h);
          drawStart();
        } else {
          g.fillStyle = 'rgba(20, 26, 46, 0.3)';
          g.fillRect(0, 0, w, h);
          drawResult();
        }
      }

      // ---------------------------------------------------------- input --

      const inRect = (b, x, y, pad = 0) => b && x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;
      function controlAt(x, y) {
        if (inRect(ui.left, x, y, 8)) return 'left';
        if (inRect(ui.right, x, y, 8)) return 'right';
        if (inRect(ui.gas, x, y, 10)) return 'gas';
        if (inRect(ui.brake, x, y, 10)) return 'brake';
        if (Math.hypot(x - ui.horn.x, y - ui.horn.y) < ui.horn.r + 10) return 'horn';
        return null;
      }
      const group = (c) => (c === 'left' || c === 'right' ? 'steer' : c === 'gas' || c === 'brake' ? 'pedal' : c);
      function local(e) {
        const r = canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      }
      function onDown(e) {
        const [x, y] = local(e);
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* still works */
        }
        if (phase === 'drive') {
          const c = controlAt(x, y);
          if (!c) return;
          pointers.set(e.pointerId, { kind: 'ctl', c });
          held[c]++;
          if (c === 'horn') horn();
          return;
        }
        if ((phase === 'start' || phase === 'result') && inRect(ui.go, x, y, 14)) {
          pointers.set(e.pointerId, { kind: 'btn' });
          pressedBtn = 'go';
        }
      }
      function onMove(e) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        const [x, y] = local(e);
        if (p.kind === 'ctl') {
          // A thumb can slide from left to right, or from gas to brake.
          const c = controlAt(x, y);
          if (c && c !== p.c && group(c) === group(p.c) && group(c) !== 'horn') {
            held[p.c] = Math.max(0, held[p.c] - 1);
            held[c]++;
            p.c = c;
          }
        } else pressedBtn = inRect(ui.go, x, y, 14) ? 'go' : null;
      }
      function release(e, act) {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (p.kind === 'ctl') {
          held[p.c] = Math.max(0, held[p.c] - 1);
          return;
        }
        pressedBtn = null;
        const [x, y] = local(e);
        if (act && (phase === 'start' || phase === 'result') && inRect(ui.go, x, y, 14)) {
          sound.ui.tap();
          startRound();
        }
      }
      const onUp = (e) => release(e, true);
      const onCancel = (e) => release(e, false);
      const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'gas', ArrowDown: 'brake' };
      function onKeyDown(e) {
        const k = KEYS[e.key];
        if (k) {
          e.preventDefault();
          keys[k] = true;
          return;
        }
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          if (e.repeat) return;
          if (phase === 'drive') {
            if (e.key === ' ') horn();
          } else if (phase === 'start' || phase === 'result') {
            sound.ui.tap();
            startRound();
          }
        }
      }
      function onKeyUp(e) {
        const k = KEYS[e.key];
        if (k) keys[k] = false;
      }
      const preventMenu = (e) => e.preventDefault();

      // ----------------------------------------------------------- loop --

      const STEP = 1 / 60;
      let frames = 0;
      function frame(now) {
        raf = requestAnimationFrame(frame);
        if (!w || !h || !g) {
          last = now;
          return;
        }
        let dt = (now - last) / 1000;
        last = now;
        if (!(dt > 0)) dt = 0;
        if (dt > 0.25) dt = 0.25;
        acc += dt;
        let n = 0;
        while (acc >= STEP && n < 8) {
          update(STEP);
          acc -= STEP;
          n++;
        }
        if (n >= 8) acc = 0;
        render(acc / STEP);
        frames++;
        if (frames % 5 === 0) engineUpdate();
        if (phase !== 'drive' || frames % 30 === 0) prebuildOne();
      }
      function onVisibility() {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          engineStop(true);
          keys.left = keys.right = keys.gas = keys.brake = false;
        } else if (!raf && !disposed) {
          last = performance.now();
          raf = requestAnimationFrame(frame);
          if (phase === 'drive') engineStart();
        }
      }
      const offMute = sound.onChange((muted) => {
        if (muted) engineStop(true);
        else if (phase === 'drive') engineStart();
      });

      // ---------------------------------------------------------- mount --

      const fit = kit.fitCanvas(el, (nw, nh) => layout(nw, nh));
      const canvas = fit.canvas;
      g = fit.ctx;
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('contextmenu', preventMenu);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      document.addEventListener('visibilitychange', onVisibility);
      spawnLife();
      spawnTraffic();
      ctx.setBusy(false);
      last = performance.now();
      if (!document.hidden) raf = requestAnimationFrame(frame);

      return () => {
        disposed = true;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        engineStop(true);
        offMute();
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('contextmenu', preventMenu);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        document.removeEventListener('visibilitychange', onVisibility);
        pointers.clear();
        fit.dispose();
        for (let i = 0; i < chunks.length; i++) {
          if (chunks[i]) {
            chunks[i].width = 0;
            chunks[i].height = 0;
          }
          chunks[i] = null;
        }
        W.nodes.forEach((n) => (n.lock = -1));
        ctx.setBusy(false);
        g = null;
      };
    },
  });
})();

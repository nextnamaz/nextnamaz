/*
 * Slime: a big glossy slab of slime filling the screen.
 *   - Press and your finger sinks in; lift and the slime clings for a moment,
 *     then the dent slowly fills back.
 *   - Drag and you plough a groove through it.
 *   - Pull off the edge and it stretches into a strand that thins and snaps.
 *   - Swipe fast and a flap folds over, trapping air bubbles.
 *   - A quick poke traps a bubble; press a bubble and it pops.
 *   - The little puddles on the right change its colour.
 * Several fingers work at once.
 *
 * Built for the Pi's slow screen: the slime is a height grid, one cell per
 * 4 or so screen pixels. Its shine is a few flat colour bands picked by the
 * slope, so the highlights move as it deforms; that is worked out at twice
 * the grid's resolution and scaled up smoothly onto a full-resolution
 * canvas. The slab's outline, the bubbles and the glitter are drawn on top as
 * crisp shapes at full resolution. Only parts that are still moving are
 * worked on (16x16-cell tiles, a budget per frame, at most 30 frames a
 * second), only changed tiles are put on screen, and once everything has
 * settled no frames run at all.
 *
 * Sound: real recordings, streamed from Wikimedia once per page when the toy
 * first opens with sound on (two requests); nothing is saved on the Pi.
 *   Squelches and the sticky peel: "Lip smack.ogg" by mastermesh, public
 *   domain (31 KB): https://commons.wikimedia.org/wiki/File:Lip_smack.ogg
 *   Bubble pops and the fold's plop: "Mouth pop.ogg" by cori, public domain
 *   (170 KB): https://commons.wikimedia.org/wiki/File:Mouth_pop.ogg
 * Each sound is cut out once and played with a little random pitch and
 * loudness. Until a clip has loaded, or if it can't (offline, 404, 429), its
 * sounds are synthesised instead.
 */
(() => {
  'use strict';

  const TABLE = [0x1b, 0x20, 0x36];
  // body colours; the last three sparkle with glitter
  const COLOURS = [
    { hex: '#6fd34e', glitter: false, clear: 0.3 },
    { hex: '#3fa9ff', glitter: false, clear: 0.3 },
    { hex: '#ffa33a', glitter: false, clear: 0.3 },
    { hex: '#2fd3b2', glitter: false, clear: 0.3 },
    { hex: '#ff6fb1', glitter: true, clear: 0.3 },
    { hex: '#8f5cf0', glitter: true, clear: 0.3 },
    { hex: '#b4e4f2', glitter: true, clear: 0.55 }, // clear slime
  ];
  // the shine: flat bands from deep shade to a white glint
  const BANDS = [-0.42, -0.26, -0.12, 0, 0.2, 0.46, 0.84];
  const TOP_PX = 86; // the launcher's buttons sit above this
  const FINGER_PX = 34;
  const EDGE = 0.06; // thinner than this is bare table
  const THIN = 0.3; // thinner than this shows the table through a little
  const DENT = 0.8; // how far a finger sinks in, of the slime's thickness
  const SINK_S = 0.3;
  const RIM = 0.32;
  const RELAX_IN = 0.035; // per tick (30 a second): how fast dents fill back
  const RELAX_OUT = 0.22; // stray slime off the slab drops back much faster
  const DIFFUSE = 0.08;
  const SETTLED = 0.008;
  const TS = 16; // tile size, cells
  const SETTLE_MS = 0.8; // time per frame for settling
  const BUDGET_MS = 1.8; // for settling and painting together (what fingers just did is painted regardless)
  const SUB = 2; // shade pixels per cell, each way (the shading code assumes 2)
  const LQ = 8; // light levels per unit of slope light
  const NL = 64 * LQ;
  const STEPS = [-13.5, -7.5, -2.5, 2.5, 7.5, 13.5]; // where one band of shine gives way to the next
  const SOFT = 0.3; // how soft that step is
  const FRAME_MS = 30;
  const SNAP_PX = 150;
  const FOLD_SPEED = 1100; // px/s
  const MAX_BUBBLES = 40;

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rgbOf = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const pixel = (r, g, b) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const tone = ([r, g, b], k) => {
    const to = k > 0 ? 255 : 0;
    const a = Math.abs(k);
    return [Math.round(r + (to - r) * a), Math.round(g + (to - g) * a), Math.round(b + (to - b) * a)];
  };
  const mixRgb = (p, q, k) => [Math.round(p[0] + (q[0] - p[0]) * k), Math.round(p[1] + (q[1] - p[1]) * k), Math.round(p[2] + (q[2] - p[2]) * k)];

  // ---------------------------------------------------- recordings --

  const CLIPS = {
    smack: {
      url: 'https://upload.wikimedia.org/wikipedia/commons/0/0a/Lip_smack.ogg',
      times: [0.235, 0.63, 1.01, 1.395, 1.765, 2.125],
      cut: { len: 0.12, pre: 0.025, fade: 0.06, hp: 60, norm: 0.8 },
    },
    pop: {
      url: 'https://upload.wikimedia.org/wikipedia/commons/c/c1/Mouth_pop.ogg',
      times: [1.075, 2.5, 3.565, 4.67, 5.785, 7.115, 8.435, 10.11],
      cut: { len: 0.13, pre: 0.004, fade: 0.07, hp: 120, norm: 0.75 },
    },
  };
  const RETRY_MS = 15 * 60 * 1000; // after a failure, ask Wikimedia again no sooner than this
  /** Kept while the page lives, so opening the toy again asks Wikimedia for nothing. */
  const recorded = { smack: null, pop: null };
  const loading = { smack: false, pop: false };
  const failedAt = { smack: -Infinity, pop: -Infinity };

  /**
   * Cuts single sounds out of a recording: each starts just before the
   * loudest moment near its listed time, is made mono, rid of rumble, faded
   * out and brought to one loudness. A time with no clear sound is skipped.
   */
  function cutHits(a, buf, times, { len, pre, fade, hp: hpHz, norm, search = 0.05 }) {
    const sr = buf.sampleRate;
    const chans = [];
    for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
    const mono = (i) => {
      let v = 0;
      for (let c = 0; c < chans.length; c++) v += chans[c][i];
      return v / chans.length;
    };
    const n = Math.floor(len * sr);
    const nPre = Math.max(1, Math.floor(pre * sr));
    const nFade = Math.floor(fade * sr);
    const nLook = Math.floor(0.04 * sr);
    const hp = 1 / (1 + (TAU * hpHz) / sr);
    const out = [];
    for (const t of times) {
      const from = Math.max(0, Math.floor((t - search / 2) * sr));
      const to = Math.min(buf.length, Math.floor((t + search) * sr));
      let at = -1;
      let peak = 0;
      for (let i = from; i < to; i++) {
        const v = Math.abs(mono(i));
        if (v > peak) {
          peak = v;
          at = i;
        }
      }
      const start = at - nPre;
      if (at < 0 || start < nLook || start + n > buf.length) continue;
      let before = 0;
      for (let i = start - nLook; i < start; i++) before += mono(i) ** 2;
      if (peak < 4 * Math.sqrt(before / nLook)) continue;
      const b = a.createBuffer(1, n, sr);
      const d = b.getChannelData(0);
      const k = norm / peak;
      const nIn = Math.max(1, Math.floor(nPre / 2));
      let x0 = 0;
      let y = 0;
      for (let i = 0; i < n; i++) {
        const x = mono(start + i);
        y = hp * (y + x - x0);
        x0 = x;
        const env = i < nIn ? i / nIn : i > n - nFade ? (n - i) / nFade : 1;
        d[i] = y * k * env;
      }
      out.push(b);
    }
    return out;
  }

  /** One request per clip; never retried in a loop. */
  async function loadClip(a, name, signal) {
    if (recorded[name] || loading[name] || performance.now() - failedAt[name] < RETRY_MS) return;
    loading[name] = true;
    const clip = CLIPS[name];
    try {
      const res = await fetch(clip.url, { credentials: 'omit', signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const hits = cutHits(a, await a.decodeAudioData(await res.arrayBuffer()), clip.times, clip.cut);
      if (hits.length < 3) throw new Error('nothing to cut');
      recorded[name] = hits;
    } catch {
      if (!signal || !signal.aborted) failedAt[name] = performance.now();
    } finally {
      loading[name] = false;
    }
  }

  NNApps.register({
    id: 'slime',
    mount(el, ctx) {
      const { sound, store } = ctx;
      const ac = new AbortController();
      const on = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: ac.signal });
      let disposed = false;
      const timers = new Set();
      const later = (fn, ms) => {
        const id = setTimeout(() => {
          timers.delete(id);
          if (!disposed) fn();
        }, ms);
        timers.add(id);
        return id;
      };

      let colour = Math.floor(Number(store.get('colour', 0))) || 0;
      colour = ((colour % COLOURS.length) + COLOURS.length) % COLOURS.length;

      // ------------------------------------------------------- colours --

      const NB = BANDS.length;
      const NC = COLOURS.length;
      const TABLE_CSS = `rgb(${TABLE[0]},${TABLE[1]},${TABLE[2]})`;
      // The shading's colours: for each body colour, thinness (3 steps), the
      // window's reflection (4 steps of cover) and light (LQ steps per unit).
      // The light picks a flat band, with a narrow soft step between bands so
      // their edges stay smooth when scaled up.
      const BLOCK = 3 * 4 * NL;
      const lut = new Uint32Array(NC * BLOCK);
      const glitterOf = new Uint8Array(NC);
      const css = []; // each colour's bands as fill styles, for the shapes drawn on top
      const shineOf = (b) => (b >= 5 ? b : b >= 3 ? 5 : 4); // the band where the window reflects
      COLOURS.forEach((c, ci) => {
        const base = rgbOf(c.hex);
        glitterOf[ci] = c.glitter ? 1 : 0;
        const band = BANDS.map((k) => tone(base, k));
        css.push(band.map(([r, gg, b]) => `rgb(${r},${gg},${b})`));
        for (let q = 0; q < NL; q++) {
          const s = (q + 0.5) / LQ - 32;
          let f = 0;
          for (const th of STEPS) f += clamp((s - th) / (2 * SOFT) + 0.5, 0, 1);
          const b0 = Math.min(NB - 2, Math.floor(f));
          const lit = mixRgb(band[b0], band[b0 + 1], f - b0);
          const shine = mixRgb(band[shineOf(b0)], band[shineOf(b0 + 1)], f - b0);
          for (let cl = 0; cl < 4; cl++) {
            const rgb = mixRgb(lit, shine, cl / 3);
            for (let tl = 0; tl < 3; tl++) {
              const [r, gg, b] = mixRgb(rgb, TABLE, (c.clear * tl) / 2);
              lut[ci * BLOCK + (tl * 4 + cl) * NL + q] = pixel(r, gg, b);
            }
          }
        }
      });
      const SK = 40; // light per unit of slope
      const DK = 15; // a dent is this much darker per unit of depth
      const KR = 30; // how far (cells) the slope bends the window's reflection
      const QK = LQ / 16; // (light summed with weights 9:3:3:1) to a level in the table
      const QM = 32 * LQ;
      const THICK = THIN + 0.05;
      const THIN2 = (THIN + EDGE) / 2;
      const thinOf = (t) => (t >= THIN ? 0 : t >= THIN2 ? 4 * NL : 8 * NL);
      const coverOf = (d) => {
        const k = ((0.5 - d * SUB) * 3 + 0.5) | 0; // a shade pixel wide soft edge
        return (k < 0 ? 0 : k > 3 ? 3 : k) * NL;
      };

      // -------------------------------------------------------- canvas --

      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none;';
      el.appendChild(canvas);
      const g = canvas.getContext('2d', { alpha: false });
      on(canvas, 'contextmenu', (e) => e.preventDefault());
      // The shading, SUB pixels a cell each way. It is drawn onto the screen
      // scaled up smoothly, and never put in the page itself.
      const shade = document.createElement('canvas');
      const sg = shade.getContext('2d', { alpha: false });

      let W = 0;
      let H = 0;
      let S = 4; // screen pixels per cell
      let GW = 0;
      let GH = 0;
      let TW = 0;
      let TH = 0;
      let SW = 0; // shade pixels across
      let T = new Float32Array(0); // thickness now
      let T0 = new Float32Array(0); // thickness at rest
      let cm = new Uint8Array(0); // colour of each cell
      let fixed = new Uint8Array(0); // the colour puddles keep their own colour
      let glit = new Uint8Array(0);
      let Lc = new Float32Array(0); // each cell's light, from its slope
      let Wd = new Float32Array(0); // how far (cells) each cell's reflection is from the window; inside below 0
      let simg = null;
      let spix = null;
      let sidx = new Uint16Array(0); // each shade pixel's place in its colour's block: all a new colour needs
      let flecks = new Int32Array(0);
      let fleckKey = new Uint8Array(0);
      let FL = 2; // glitter fleck size, px
      let FJ = 0.5; // and how far flecks sit off their cell's middle
      let R = 6; // finger radius, cells
      // tiles
      let active = new Uint8Array(0);
      let actList = new Int32Array(0);
      let actCount = 0;
      let actCursor = 0;
      let visited = new Int32Array(0);
      let dirty = new Uint8Array(0); // 1: settling, to paint when there is time; 2: a finger moved it, paint now
      let dirtyN = 0;
      let paintRow = 0;
      let tick = 0;
      // the window the shine reflects: two rounded panes, each its middle,
      // half size less the corner, and the corner's radius, in cells
      const pane = new Float32Array(10);
      let winX0 = 0;
      let winX1 = 0;
      let winY0 = 0;
      let winY1 = 0;
      // the colour puddles, in cells
      const swX = new Float32Array(COLOURS.length);
      const swY = new Float32Array(COLOURS.length);
      let swR = 5;
      // bubbles, in cells
      const bx = new Float32Array(MAX_BUBBLES);
      const by = new Float32Array(MAX_BUBBLES);
      const br = new Float32Array(MAX_BUBBLES);
      let nb = 0;

      function layout() {
        const w = el.clientWidth;
        const hh = el.clientHeight;
        if (!w || !hh || (w === W && hh === H)) return;
        W = w;
        H = hh;
        S = Math.max(2, Math.round(W / 256));
        GW = Math.max(32, Math.round(W / S));
        GH = Math.max(32, Math.round(H / S));
        R = FINGER_PX / S;
        FL = Math.max(2, S * 0.5);
        FJ = S * 0.125;
        const n = GW * GH;
        T = new Float32Array(n);
        T0 = new Float32Array(n);
        cm = new Uint8Array(n).fill(colour);
        fixed = new Uint8Array(n);
        glit = new Uint8Array(n);
        Lc = new Float32Array(n);
        Wd = new Float32Array(n).fill(2);
        flecks = new Int32Array(n);
        fleckKey = new Uint8Array(n);
        TW = Math.ceil(GW / TS);
        TH = Math.ceil(GH / TS);
        active = new Uint8Array(TW * TH);
        actList = new Int32Array(TW * TH);
        actCount = 0;
        actCursor = 0;
        visited = new Int32Array(TW * TH);
        dirty = new Uint8Array(TW * TH);
        runs = new Int32Array(TW * TH * 4);
        dirtyN = 0;
        paintRow = 0;

        // the screen, at full resolution
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.fillStyle = TABLE_CSS;
        g.fillRect(0, 0, W, H);
        SW = GW * SUB;
        shade.width = SW;
        shade.height = GH * SUB;
        simg = sg.createImageData(SW, GH * SUB);
        spix = new Uint32Array(simg.data.buffer);
        sidx = new Uint16Array(SW * GH * SUB);
        spix.fill(lut[colour * BLOCK + 8 * NL + QM]);
        sg.putImageData(simg, 0, 0);

        // the slab: a rounded, slightly lumpy blob with a thick soft edge, and
        // room round it to pull strands out into
        const cx = (W - 70) / 2 / S;
        const cy = (TOP_PX + H) / 2 / S;
        const rx = Math.min(W * 0.385, (W - 70) / 2 - 60) / S;
        const ry = Math.max(60, (H - TOP_PX) / 2 - 38) / S;
        const rmin = Math.min(rx, ry);
        const E = 30 / S; // the edge rounds over this many cells
        const P = 2.8;
        const ph1 = Math.random() * TAU;
        const ph2 = Math.random() * TAU;
        const lumps = [];
        for (let k = 0; k < 6; k++) {
          lumps.push([cx + (Math.random() - 0.5) * rx * 1.5, cy + (Math.random() - 0.5) * ry * 1.5, (Math.random() - 0.4) * 0.3, (40 + Math.random() * 50) / S]);
        }
        for (let y = 1; y < GH - 1; y++) {
          for (let x = 1; x < GW - 1; x++) {
            const dx = (x - cx) / rx;
            const dy = (y - cy) / ry;
            const th = Math.atan2(dy, dx);
            const wob = 1 + 0.025 * Math.sin(3 * th + ph1) + 0.018 * Math.sin(5 * th + ph2);
            const rho = (Math.abs(dx) ** P + Math.abs(dy) ** P) ** (1 / P) / wob;
            const e = (1 - rho) * rmin;
            if (e <= 0) continue;
            const u = e / E;
            let v = u >= 1 ? 1 : 1 - (1 - u) ** 2.5;
            for (const [lx, ly, la, ls] of lumps) {
              const d2 = (x - lx) ** 2 + (y - ly) ** 2;
              v *= 1 + la * Math.exp(-d2 / (2 * ls * ls)) * Math.min(1, u);
            }
            T0[y * GW + x] = v;
          }
        }
        // a window reflected in the top left of the slab: two rounded panes
        const paneW = rx * 0.34;
        const paneH = ry * 0.26;
        const gap = 7 / S;
        const wx0 = cx - rx * 0.72;
        const wy = cy - ry * 0.62;
        const cr = Math.min(paneW, paneH) * 0.35;
        for (let k = 0; k < 2; k++) {
          const wx = wx0 + k * (paneW + gap);
          pane.set([wx + paneW / 2, wy + paneH / 2, paneW / 2 - cr, paneH / 2 - cr, cr], k * 5);
        }
        winX0 = wx0 - 2;
        winX1 = wx0 + 2 * paneW + gap + 2;
        winY0 = wy - 2;
        winY1 = wy + paneH + 2;
        // the colour puddles, down the right
        swR = 19 / S;
        const sx = (W - 40) / S - 0.5;
        const y0 = (TOP_PX + 30) / S - 0.5;
        const y1 = (H - 34) / S - 0.5;
        for (let k = 0; k < NC; k++) {
          swX[k] = sx;
          swY[k] = y0 + ((y1 - y0) * k) / (NC - 1);
          const rr = swR + 2;
          for (let y = Math.floor(swY[k] - rr); y <= Math.ceil(swY[k] + rr); y++) {
            for (let x = Math.floor(sx - rr); x <= Math.ceil(sx + rr); x++) {
              if (x < 1 || y < 1 || x > GW - 2 || y > GH - 2) continue;
              const d2 = (x - sx) ** 2 + (y - swY[k]) ** 2;
              if (d2 > rr * rr) continue;
              const i = y * GW + x;
              fixed[i] = 1;
              cm[i] = k;
              if (d2 < swR * swR) T0[i] = 0.9 * (1 - d2 / (swR * swR)) ** 0.6;
            }
          }
        }
        for (let i = 0; i < n; i++) {
          if (T0[i] > 0.5 && Math.random() < 0.025) glit[i] = 1;
        }
        T.set(T0);
        // a few air bubbles already in it, to pop
        nb = 0;
        for (let tries = 0; nb < 9 && tries < 200; tries++) {
          const x = 4 + Math.random() * (GW - 8);
          const y = 4 + Math.random() * (GH - 8);
          const i = Math.round(y) * GW + Math.round(x);
          if (T0[i] < 0.95 || fixed[i]) continue;
          addBubble(x, y, (9 + Math.random() * 10) / S, false);
        }
        paint(1, 1, GW - 2, GH - 2);
      }

      // ------------------------------------------------------ drawing --
      //
      // Cell x's middle is at screen pixel (x + 0.5) * S. The shading is
      // worked out SUB times finer than the cells, then drawn scaled up
      // smoothly; on top, at full resolution: glitter, bubbles, and the bare
      // table round the slime up to a smooth outline.

      /** How far (cells) the point (x, y) is outside the window; below 0 inside. */
      function winDist(x, y) {
        let best = 2;
        for (let o = 0; o < 10; o += 5) {
          const qx = Math.abs(x - pane[o]) - pane[o + 2];
          const qy = Math.abs(y - pane[o + 1]) - pane[o + 3];
          const ox = qx > 0 ? qx : 0;
          const oy = qy > 0 ? qy : 0;
          const d = Math.sqrt(ox * ox + oy * oy) + Math.min(qx > qy ? qx : qy, 0) - pane[o + 4];
          if (d < best) best = d;
        }
        return best < -2 ? -2 : best;
      }

      /** Shades cells x0..x1, y0..y1 by their slope and puts them on screen, with what lies on top. */
      function paint(x0, y0, x1, y1) {
        shadeCells(x0, y0, x1, y1);
        show(x0, y0, x1, y1);
      }

      /**
       * Shades cells x0..x1, y0..y1 into the shade canvas. A frame shades
       * everything before it draws any of it: writing to the shade canvas
       * after drawing from it would copy the whole canvas each time.
       */
      function shadeCells(x0, y0, x1, y1) {
        if (x0 < 1) x0 = 1;
        if (y0 < 1) y0 = 1;
        if (x1 > GW - 2) x1 = GW - 2;
        if (y1 > GH - 2) y1 = GH - 2;
        if (x1 < x0 || y1 < y0) return;
        // each cell's light, and where its reflection comes from, a little beyond
        const la = Math.max(1, x0 - 2);
        const lb = Math.min(GW - 2, x1 + 2);
        const lyb = Math.min(GH - 2, y1 + 2);
        for (let y = Math.max(1, y0 - 2); y <= lyb; y++) {
          let i = y * GW + la;
          for (let x = la; x <= lb; x++, i++) {
            const gx = T[i + 1] - T[i - 1];
            const gy = T[i + GW] - T[i - GW];
            const sunk = T[i] - T0[i];
            Lc[i] = (gx + gy) * SK + (sunk < 0 ? sunk * DK : 0);
            const wx = x + gx * KR;
            const wy = y + gy * KR;
            Wd[i] = wx > winX0 && wx < winX1 && wy > winY0 && wy < winY1 ? winDist(wx, wy) : 2;
          }
        }
        // the shade pixels, SUB x SUB (2 x 2) a cell: each weighs its four
        // nearest cells 9:3:3:1, so light, thinness and reflection run
        // smoothly from cell to cell
        const sa = Math.max(1, x0 - 1);
        const sb = Math.min(GW - 2, x1 + 1);
        const ta = Math.max(1, y0 - 1);
        const tb = Math.min(GH - 2, y1 + 1);
        for (let y = ta; y <= tb; y++) {
          let i = y * GW + sa;
          let p = y * SUB * SW + sa * SUB;
          for (let x = sa; x <= sb; x++, i++, p += SUB) {
            const n = i - GW;
            const s = i + GW;
            const lc3 = 3 * Lc[i];
            const mw = Lc[i - 1] + lc3;
            const me = lc3 + Lc[i + 1];
            const ln3 = 3 * Lc[n];
            const ls3 = 3 * Lc[s];
            let q0 = ((Lc[n - 1] + ln3 + 3 * mw) * QK + QM) | 0;
            let q1 = ((ln3 + Lc[n + 1] + 3 * me) * QK + QM) | 0;
            let q2 = ((3 * mw + Lc[s - 1] + ls3) * QK + QM) | 0;
            let q3 = ((3 * me + ls3 + Lc[s + 1]) * QK + QM) | 0;
            q0 = q0 < 0 ? 0 : q0 >= NL ? NL - 1 : q0;
            q1 = q1 < 0 ? 0 : q1 >= NL ? NL - 1 : q1;
            q2 = q2 < 0 ? 0 : q2 >= NL ? NL - 1 : q2;
            q3 = q3 < 0 ? 0 : q3 >= NL ? NL - 1 : q3;
            const tc = T[i];
            if (tc < THICK || T[i - 1] < THICK || T[i + 1] < THICK || T[n] < THICK || T[s] < THICK) {
              const tc3 = 3 * tc;
              const tw = T[i - 1] + tc3;
              const te = tc3 + T[i + 1];
              const tn3 = 3 * T[n];
              const ts3 = 3 * T[s];
              q0 += thinOf((T[n - 1] + tn3 + 3 * tw) * 0.0625);
              q1 += thinOf((tn3 + T[n + 1] + 3 * te) * 0.0625);
              q2 += thinOf((3 * tw + T[s - 1] + ts3) * 0.0625);
              q3 += thinOf((3 * te + ts3 + T[s + 1]) * 0.0625);
            }
            const wc = Wd[i];
            if (wc < 1 || Wd[i - 1] < 1 || Wd[i + 1] < 1 || Wd[n] < 1 || Wd[s] < 1) {
              const wc3 = 3 * wc;
              const ww = Wd[i - 1] + wc3;
              const we = wc3 + Wd[i + 1];
              const wn3 = 3 * Wd[n];
              const ws3 = 3 * Wd[s];
              q0 += coverOf((Wd[n - 1] + wn3 + 3 * ww) * 0.0625);
              q1 += coverOf((wn3 + Wd[n + 1] + 3 * we) * 0.0625);
              q2 += coverOf((3 * ww + Wd[s - 1] + ws3) * 0.0625);
              q3 += coverOf((3 * we + ws3 + Wd[s + 1]) * 0.0625);
            }
            const base = cm[i] * BLOCK;
            sidx[p] = q0;
            spix[p] = lut[base + q0];
            sidx[p + 1] = q1;
            spix[p + 1] = lut[base + q1];
            sidx[p + SW] = q2;
            spix[p + SW] = lut[base + q2];
            sidx[p + SW + 1] = q3;
            spix[p + SW + 1] = lut[base + q3];
          }
        }
        sg.putImageData(simg, 0, 0, sa * SUB, ta * SUB, (sb - sa + 1) * SUB, (tb - ta + 1) * SUB);
      }

      /** Puts cells x0..x1, y0..y1 on screen: the shading scaled up, and what lies on top. */
      function show(x0, y0, x1, y1) {
        if (x0 < 1) x0 = 1;
        if (y0 < 1) y0 = 1;
        if (x1 > GW - 2) x1 = GW - 2;
        if (y1 > GH - 2) y1 = GH - 2;
        if (x1 < x0 || y1 < y0) return;
        g.save();
        g.beginPath();
        g.rect(x0 * S, y0 * S, (x1 - x0 + 1) * S, (y1 - y0 + 1) * S);
        g.clip();
        drawShade(x0 - 1, y0 - 1, x1 + 1, y1 + 1);
        overlay(x0, y0, x1, y1);
        g.restore();
      }

      /** The shading of cells x0..x1, y0..y1, scaled up onto the screen. */
      function drawShade(x0, y0, x1, y1) {
        if (x0 < 0) x0 = 0;
        if (y0 < 0) y0 = 0;
        if (x1 > GW - 1) x1 = GW - 1;
        if (y1 > GH - 1) y1 = GH - 1;
        const w = x1 - x0 + 1;
        const h = y1 - y0 + 1;
        g.drawImage(shade, x0 * SUB, y0 * SUB, w * SUB, h * SUB, x0 * S, y0 * S, w * S, h * S);
      }

      // The cells overlay() visits on a row: all of x0..x1, or while the
      // colour spreads, only those in its ring (up to two spans a row).
      let ringOn = false;
      let ringX = 0;
      let ringY = 0;
      let ringIn = 0;
      let ringOut = 0;
      const spanLo = new Int32Array(2);
      const spanHi = new Int32Array(2);
      let spanN = 0;
      function addSpan(a, b, x0, x1) {
        if (a < x0) a = x0;
        if (b > x1) b = x1;
        if (b >= a) {
          spanLo[spanN] = a;
          spanHi[spanN] = b;
          spanN++;
        }
      }
      function rowSpans(y, x0, x1) {
        spanN = 0;
        if (!ringOn) {
          addSpan(x0, x1, x0, x1);
          return;
        }
        const dy = y - ringY;
        const out = ringOut * ringOut - dy * dy;
        if (out < 0) return;
        const ho = Math.sqrt(out);
        const inn = ringIn > 0 ? ringIn * ringIn - dy * dy : -1;
        if (inn <= 0) {
          addSpan(Math.ceil(ringX - ho), Math.floor(ringX + ho), x0, x1);
          return;
        }
        const hi = Math.sqrt(inn);
        addSpan(Math.ceil(ringX - ho), Math.floor(ringX - hi), x0, x1);
        addSpan(Math.ceil(ringX + hi), Math.floor(ringX + ho), x0, x1);
      }

      /** What lies on the shading over cells x0..x1, y0..y1: glitter, bubbles, and the bare table round the slime. */
      function overlay(x0, y0, x1, y1) {
        // glitter: a crisp fleck in each glittery cell, brightest where lit
        let nf = 0;
        let keys = 0;
        for (let y = y0; y <= y1; y++) {
          rowSpans(y, x0, x1);
          for (let k = 0; k < spanN; k++) {
            let i = y * GW + spanLo[k];
            for (let x = spanLo[k]; x <= spanHi[k]; x++, i++) {
              if (!glit[i] || !glitterOf[cm[i]] || T[i] < THIN) continue;
              const key = cm[i] * 2 + (Lc[i] > -2.5 ? 1 : 0);
              flecks[nf] = i;
              fleckKey[nf++] = key;
              keys |= 1 << key;
            }
          }
        }
        for (let key = 0; keys; key++) {
          if (!(keys & (1 << key))) continue;
          keys &= ~(1 << key);
          g.beginPath();
          for (let k = 0; k < nf; k++) {
            if (fleckKey[k] !== key) continue;
            const i = flecks[k];
            const h = Math.imul(i, 2654435761) >>> 0;
            const fx = ((i % GW) + 0.5) * S + (((h >>> 5) & 3) - 1.5) * FJ;
            const fy = (((i / GW) | 0) + 0.5) * S + (((h >>> 9) & 3) - 1.5) * FJ;
            g.rect(fx - FL / 2, fy - FL / 2, FL, FL);
          }
          g.fillStyle = css[key >> 1][key & 1 ? 6 : 4];
          g.fill();
        }
        for (let k = 0; k < nb; k++) {
          const r = br[k];
          if (bx[k] + r < x0 - 1 || bx[k] - r > x1 + 1 || by[k] + r < y0 - 1 || by[k] - r > y1 + 1) continue;
          if (ringOn) {
            const d = Math.hypot(bx[k] - ringX, by[k] - ringY);
            if (d + r < ringIn || d - r > ringOut) continue;
          }
          drawBubble(k);
        }
        // the table, up to where the slime ends: between each four cells'
        // middles, the part thinner than EDGE, its edge where the thickness
        // crosses EDGE (whole squares of bare table go in as runs)
        g.beginPath();
        const ya = Math.max(0, y0 - 1);
        const yb = Math.min(GH - 2, y1);
        const xa = Math.max(0, x0 - 1);
        const xb = Math.min(GW - 2, x1);
        for (let y = ya; y <= yb; y++) {
          rowSpans(y + 0.5, xa, xb);
          for (let k = 0; k < spanN; k++) {
            const hi = spanHi[k];
            let run = -1;
            let i = y * GW + spanLo[k];
            for (let x = spanLo[k]; x <= hi; x++, i++) {
              const a = T[i] < EDGE;
              const b = T[i + 1] < EDGE;
              const c = T[i + GW + 1] < EDGE;
              const d = T[i + GW] < EDGE;
              if (a && b && c && d) {
                if (run < 0) run = x;
                continue;
              }
              if (run >= 0) {
                g.rect((run + 0.5) * S, (y + 0.5) * S, (x - run) * S, S);
                run = -1;
              }
              if (a || b || c || d) outline(i, x, y, a, b, c, d);
            }
            if (run >= 0) g.rect((run + 0.5) * S, (y + 0.5) * S, (hi + 1 - run) * S, S);
          }
        }
        g.fillStyle = TABLE_CSS;
        g.fill();
      }

      /** How far from inside cell ip towards outside cell iq the slime ends, 0..1. */
      function cut(ip, iq) {
        const tp = T[ip];
        let drop = tp - T[iq];
        // bare table beyond: carry on the slope from further in, as the slime would
        if (T[iq] <= 0.001) {
          const d2 = T[2 * ip - iq] - tp;
          if (d2 > drop) drop = d2;
        }
        const f = (tp - EDGE) / drop;
        return f < 0 ? 0 : f > 1 ? 1 : f;
      }

      let firstPt = true;
      function pt(x, y) {
        if (firstPt) g.moveTo(x, y);
        else g.lineTo(x, y);
        firstPt = false;
      }
      /** The bare part of the square between cells i, i+1, i+GW+1, i+GW (a..d: which of them are bare). */
      function outline(i, x, y, a, b, c, d) {
        const X0 = (x + 0.5) * S;
        const Y0 = (y + 0.5) * S;
        const X1 = X0 + S;
        const Y1 = Y0 + S;
        const j = i + GW;
        firstPt = true;
        if (a) pt(X0, Y0);
        if (a !== b) pt(a ? X1 - cut(i + 1, i) * S : X0 + cut(i, i + 1) * S, Y0);
        if (b) pt(X1, Y0);
        if (b !== c) pt(X1, b ? Y1 - cut(j + 1, i + 1) * S : Y0 + cut(i + 1, j + 1) * S);
        if (c) pt(X1, Y1);
        if (c !== d) pt(c ? X0 + cut(j, j + 1) * S : X1 - cut(j + 1, j) * S, Y1);
        if (d) pt(X0, Y1);
        if (d !== a) pt(X0, d ? Y0 + cut(i, j) * S : Y1 - cut(j, i) * S);
        g.closePath();
      }

      /** An air bubble: a lighter disc, its rim shaded at the bottom right and lit at the top left, and a glint. */
      function drawBubble(k) {
        const x = (bx[k] + 0.5) * S;
        const y = (by[k] + 0.5) * S;
        const r = br[k] * S;
        const col = css[cm[Math.round(by[k]) * GW + Math.round(bx[k])]];
        const lw = clamp(r * 0.16, 1.5, 3);
        g.fillStyle = col[4];
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.fill();
        g.lineWidth = lw;
        g.strokeStyle = col[1];
        g.beginPath();
        g.arc(x, y, r - lw / 2, -Math.PI / 4, (Math.PI * 3) / 4);
        g.stroke();
        g.strokeStyle = col[5];
        g.beginPath();
        g.arc(x, y, r - lw / 2, (Math.PI * 3) / 4, (Math.PI * 7) / 4);
        g.stroke();
        g.fillStyle = col[6];
        g.beginPath();
        g.arc(x - r * 0.38, y - r * 0.38, Math.max(1.5, r * 0.26), 0, TAU);
        g.fill();
      }

      // -------------------------------------------------------- tiles --

      /** Cells x0..x1, y0..y1 changed: work on their tiles and put them on screen. */
      function touchCells(x0, y0, x1, y1) {
        const ta = Math.max(0, Math.floor(x0 / TS));
        const tb = Math.min(TW - 1, Math.floor(x1 / TS));
        const ua = Math.max(0, Math.floor(y0 / TS));
        const ub = Math.min(TH - 1, Math.floor(y1 / TS));
        for (let ty = ua; ty <= ub; ty++) {
          for (let tx = ta; tx <= tb; tx++) {
            const t = ty * TW + tx;
            if (!dirty[t]) dirtyN++;
            dirty[t] = 2;
            if (!active[t]) {
              active[t] = 1;
              visited[t] = tick;
              actList[actCount++] = t;
            }
          }
        }
      }

      const fillIn = new Float32Array(13);
      const dropOut = new Float32Array(13);
      for (let k = 0; k < 13; k++) {
        fillIn[k] = 1 - (1 - RELAX_IN) ** k;
        dropOut[k] = 1 - (1 - RELAX_OUT) ** k;
      }

      /** A tile flows back towards rest; true once it is there. */
      function settleTile(t) {
        const steps = Math.min(12, tick - visited[t]);
        if (steps <= 0) return false;
        visited[t] = tick;
        const fi = fillIn[steps];
        const fo = dropOut[steps];
        const df = DIFFUSE * Math.min(2, steps);
        const tx = t % TW;
        const ty = (t / TW) | 0;
        const x0 = Math.max(1, tx * TS);
        const x1 = Math.min(GW - 2, tx * TS + TS - 1);
        const y0 = Math.max(1, ty * TS);
        const y1 = Math.min(GH - 2, ty * TS + TS - 1);
        let dev = 0;
        for (let y = y0; y <= y1; y++) {
          let i = y * GW + x0;
          for (let x = x0; x <= x1; x++, i++) {
            const t0 = T0[i];
            const e = T[i] - t0;
            // back towards rest, and smoothed out (only how far it is from rest is smoothed)
            const lap = T[i - 1] - T0[i - 1] + T[i + 1] - T0[i + 1] + T[i - GW] - T0[i - GW] + T[i + GW] - T0[i + GW] - 4 * e;
            const v = e - e * (t0 > 0.05 ? fi : fo) + lap * df;
            T[i] = t0 + v;
            const a = v < 0 ? -v : v;
            if (a > dev) dev = a;
          }
        }
        if (!dirty[t]) {
          dirty[t] = 1;
          dirtyN++;
        }
        if (dev >= SETTLED) return false;
        for (let y = y0; y <= y1; y++) T.set(T0.subarray(y * GW + x0, y * GW + x1 + 1), y * GW + x0);
        return true;
      }

      /** Settles moving tiles in turn, for as long as this frame can spare. */
      function settleSome(until) {
        const n = actCount;
        for (let k = 0; k < n && actCount; k++) {
          if (k >= 4 && performance.now() > until) break;
          if (actCursor >= actCount) actCursor = 0;
          const t = actList[actCursor];
          if (settleTile(t)) {
            active[t] = 0;
            actList[actCursor] = actList[--actCount];
          } else actCursor++;
        }
      }

      /**
       * Puts changed tiles on screen, a run of neighbouring tiles at a time:
       * what fingers just moved first, then settling tiles while there is time.
       */
      let runs = new Int32Array(0);
      let nRuns = 0;
      function paintDirty(until) {
        nRuns = 0;
        shadeDirty(until);
        if (wave) showWave();
        for (let k = 0; k < nRuns * 4; k += 4) show(runs[k], runs[k + 1], runs[k + 2], runs[k + 3]);
      }
      function shadeDirty(until) {
        for (let pass = 2; pass >= 1; pass--) {
          for (let k = 0; k < TH; k++) {
            const ty = pass === 2 ? k : (paintRow + k) % TH;
            let tx = 0;
            while (tx < TW) {
              if (dirty[ty * TW + tx] < pass) {
                tx++;
                continue;
              }
              const a = tx;
              while (tx < TW && tx - a < 4 && dirty[ty * TW + tx] >= pass) {
                dirty[ty * TW + tx++] = 0;
                dirtyN--;
              }
              const o = nRuns++ * 4;
              runs[o] = a * TS;
              runs[o + 1] = ty * TS;
              runs[o + 2] = tx * TS - 1;
              runs[o + 3] = ty * TS + TS - 1;
              shadeCells(runs[o], runs[o + 1], runs[o + 2], runs[o + 3]);
            }
            if (pass === 1 && performance.now() > until) {
              paintRow = (ty + 1) % TH;
              return;
            }
          }
        }
      }

      // ------------------------------------------------------ shaping --

      // The cells of one row within r of a segment: capsuleRow() sets these.
      let rowLo = 0;
      let rowHi = -1;
      /** Which cells of row y lie within r of the segment (ax, ay)-(bx2, by2). */
      function capsuleRow(ax, ay, bx2, by2, r, y) {
        let lo = Infinity;
        let hi = -Infinity;
        const r2 = r * r;
        const da = y - ay;
        if (da * da <= r2) {
          const h = Math.sqrt(r2 - da * da);
          lo = ax - h;
          hi = ax + h;
        }
        const db = y - by2;
        if (db * db <= r2) {
          const h = Math.sqrt(r2 - db * db);
          if (bx2 - h < lo) lo = bx2 - h;
          if (bx2 + h > hi) hi = bx2 + h;
        }
        const dx = bx2 - ax;
        const dy = by2 - ay;
        const L = Math.sqrt(dx * dx + dy * dy);
        if (L > 1e-6) {
          const ux = dx / L;
          const uy = dy / L;
          let a = -Infinity;
          let b = Infinity;
          // within r of the line
          const c = da * ux;
          if (uy > 1e-9 || uy < -1e-9) {
            let p = ax + (c - r) / uy;
            let q = ax + (c + r) / uy;
            if (p > q) [p, q] = [q, p];
            if (p > a) a = p;
            if (q < b) b = q;
          } else if (c > r || c < -r) b = a;
          // and alongside the segment
          const e = da * uy;
          if (ux > 1e-9 || ux < -1e-9) {
            let p = ax - e / ux;
            let q = ax + (L - e) / ux;
            if (p > q) [p, q] = [q, p];
            if (p > a) a = p;
            if (q < b) b = q;
          } else if (e < 0 || e > L) b = a;
          if (a < b) {
            if (a < lo) lo = a;
            if (b > hi) hi = b;
          }
        }
        rowLo = Math.max(1, Math.ceil(lo));
        rowHi = Math.min(GW - 2, Math.floor(hi));
      }

      /**
       * A fingertip pressing in along (ax, ay)-(bx2, by2), depth d: a dent (a
       * trench, if it moved), and a soft rim pushed up round it.
       */
      function press(ax, ay, bx2, by2, d) {
        const ro = R * 1.6;
        const r2 = R * R;
        const ro2 = ro * ro;
        const rim = RIM * d;
        const dx = bx2 - ax;
        const dy = by2 - ay;
        const L2 = dx * dx + dy * dy;
        const ya = Math.max(1, Math.floor(Math.min(ay, by2) - ro));
        const yb = Math.min(GH - 2, Math.ceil(Math.max(ay, by2) + ro));
        let xa = GW;
        let xb = 0;
        for (let y = ya; y <= yb; y++) {
          capsuleRow(ax, ay, bx2, by2, ro, y);
          if (rowLo < xa) xa = rowLo;
          if (rowHi > xb) xb = rowHi;
          let i = y * GW + rowLo;
          for (let x = rowLo; x <= rowHi; x++, i++) {
            let px = x - ax;
            let py = y - ay;
            if (L2 > 1e-6) {
              const t = clamp((px * dx + py * dy) / L2, 0, 1);
              px -= dx * t;
              py -= dy * t;
            }
            const d2 = px * px + py * py;
            if (d2 >= ro2) continue;
            const t0 = T0[i];
            if (d2 < r2) {
              const target = t0 * (1 - d * (1 - d2 / r2));
              if (T[i] > target) T[i] += (target - T[i]) * 0.6;
            } else {
              const u = (d2 - r2) / (ro2 - r2);
              const target = t0 * (1 + rim * 4 * u * (1 - u));
              if (T[i] < target) T[i] += (target - T[i]) * 0.25;
            }
          }
        }
        if (xb >= xa) touchCells(xa, ya, xb, yb);
      }

      /** Adds a smooth bump (or a dip, for negative h) of radius r at (fx, fy), where there is slime. */
      function bump(fx, fy, r, h) {
        ridge(fx, fy, fx, fy, r, h);
      }

      /** A smooth roll of slime of radius r along a line (or a round bump, for a point), where there is slime. */
      function ridge(ax, ay, bx2, by2, r, h) {
        const dx = bx2 - ax;
        const dy = by2 - ay;
        const L2 = dx * dx + dy * dy;
        const r2 = r * r;
        const ya = Math.max(1, Math.floor(Math.min(ay, by2) - r));
        const yb = Math.min(GH - 2, Math.ceil(Math.max(ay, by2) + r));
        let xa = GW;
        let xb = 0;
        for (let y = ya; y <= yb; y++) {
          capsuleRow(ax, ay, bx2, by2, r, y);
          if (rowLo < xa) xa = rowLo;
          if (rowHi > xb) xb = rowHi;
          let i = y * GW + rowLo;
          for (let x = rowLo; x <= rowHi; x++, i++) {
            if (T0[i] < 0.2) continue;
            let px = x - ax;
            let py = y - ay;
            if (L2 > 1e-6) {
              const t = clamp((px * dx + py * dy) / L2, 0, 1);
              px -= dx * t;
              py -= dy * t;
            }
            const d2 = px * px + py * py;
            if (d2 < r2) T[i] += h * T0[i] * (1 - d2 / r2);
          }
        }
        if (xb >= xa) touchCells(xa, ya, xb, yb);
      }

      /** A strand of slime from the slab's edge (ax, ay) to the finger (fx, fy), thinning as it gets longer. */
      function strand(ax, ay, fx, fy) {
        const dx = fx - ax;
        const dy = fy - ay;
        const L2 = Math.max(1e-3, dx * dx + dy * dy);
        const L = Math.sqrt(L2);
        const w = R * 0.9 * Math.sqrt(Math.min(1, (R * 2) / L));
        const tip = R * 0.7;
        const pad = Math.max(w, tip) + 1;
        const ya = Math.max(1, Math.floor(Math.min(ay, fy) - pad));
        const yb = Math.min(GH - 2, Math.ceil(Math.max(ay, fy) + pad));
        let xa = GW;
        let xb = 0;
        for (let y = ya; y <= yb; y++) {
          capsuleRow(ax, ay, fx, fy, pad, y);
          if (rowLo < xa) xa = rowLo;
          if (rowHi > xb) xb = rowHi;
          let i = y * GW + rowLo;
          for (let x = rowLo; x <= rowHi; x++, i++) {
            if (fixed[i]) continue;
            const px = x - ax;
            const py = y - ay;
            const t = clamp((px * dx + py * dy) / L2, 0, 1);
            const ex = px - dx * t;
            const ey = py - dy * t;
            const d2 = ex * ex + ey * ey;
            // necked in the middle, fuller at both ends
            const m = Math.abs(2 * t - 1);
            const rr = w * (0.5 + 0.5 * m * m);
            let v = d2 < rr * rr ? 0.5 * (1 - d2 / (rr * rr)) : 0;
            const tx = x - fx;
            const ty = y - fy;
            const tt = tx * tx + ty * ty;
            if (tt < tip * tip) v = Math.max(v, 0.55 * (1 - tt / (tip * tip)));
            if (T[i] < v) T[i] = v;
          }
        }
        if (xb >= xa) touchCells(xa, ya, xb, yb);
      }

      function addBubble(x, y, r, show = true) {
        if (nb >= MAX_BUBBLES) return false;
        for (let k = 0; k < nb; k++) if ((bx[k] - x) ** 2 + (by[k] - y) ** 2 < (br[k] + r) ** 2) return false;
        bx[nb] = x;
        by[nb] = y;
        br[nb] = r;
        nb++;
        if (show) touchCells(x - r - 1, y - r - 1, x + r + 1, y + r + 1);
        return true;
      }

      function popBubble(k) {
        const x = bx[k];
        const y = by[k];
        const r = br[k];
        nb--;
        bx[k] = bx[nb];
        by[k] = by[nb];
        br[k] = br[nb];
        bump(x, y, r + 1.5, -0.3); // a little crater where it was
        play('pop', 0.35 + Math.random() * 0.2, 1.35 + Math.random() * 0.5);
      }

      /** Pops every bubble under a fingertip at (x, y); true if any. */
      function popAt(x, y, reach) {
        let any = false;
        for (let k = nb - 1; k >= 0; k--) {
          if ((bx[k] - x) ** 2 + (by[k] - y) ** 2 < (br[k] + reach) ** 2) {
            popBubble(k);
            any = true;
          }
        }
        return any;
      }

      // --------------------------------------------------- colour wave --

      let waveR = -1;
      let waveC = 0;
      let waveX = 0;
      let waveY = 0;
      let waveMax = 0;

      /** The new colour spreads out from the puddle that was tapped: recoloured, not shaded again. */
      function waveStep() {
        const r0 = waveR;
        const r1 = waveR + 8;
        const ya = Math.max(1, Math.floor(waveY - r1));
        const yb = Math.min(GH - 2, Math.ceil(waveY + r1));
        let xa = GW;
        let xb = 0;
        ringOn = true;
        ringX = waveX;
        ringY = waveY;
        ringIn = r0;
        ringOut = r1;
        for (let ys = ya; ys <= yb; ys += 8) {
          const ye = Math.min(yb, ys + 7);
          let la = GW;
          let lb = -1;
          let ra = GW;
          let rb = -1;
          for (let y = ys; y <= ye; y++) {
            rowSpans(y, 1, GW - 2);
            for (let k = 0; k < spanN; k++) {
              const lo = spanLo[k];
              const up = spanHi[k];
              if (k === 0) {
                if (lo < la) la = lo;
                if (up > lb) lb = up;
              } else {
                if (lo < ra) ra = lo;
                if (up > rb) rb = up;
              }
              let i = y * GW + lo;
              let p = y * SUB * SW + lo * SUB;
              for (let x = lo; x <= up; x++, i++, p += SUB) {
                if (fixed[i]) continue;
                cm[i] = waveC;
                const base = waveC * BLOCK;
                spix[p] = lut[base + sidx[p]];
                spix[p + 1] = lut[base + sidx[p + 1]];
                spix[p + SW] = lut[base + sidx[p + SW]];
                spix[p + SW + 1] = lut[base + sidx[p + SW + 1]];
              }
            }
          }
          if (lb >= la) sg.putImageData(simg, 0, 0, la * SUB, ys * SUB, (lb - la + 1) * SUB, (ye - ys + 1) * SUB);
          if (rb >= ra) sg.putImageData(simg, 0, 0, ra * SUB, ys * SUB, (rb - ra + 1) * SUB, (ye - ys + 1) * SUB);
          xa = Math.min(xa, la, ra);
          xb = Math.max(xb, lb, rb);
        }
        ringOn = false;
        wave = xb >= xa;
        wx0 = xa;
        wx1 = xb;
        wy0 = ya;
        wy1 = yb;
        wr0 = r0;
        wr1 = r1;
        waveR = r1;
        if (r0 > waveMax) waveR = -1;
      }

      // the ring the colour spread over this frame, to put on screen
      let wave = false;
      let wx0 = 0;
      let wx1 = 0;
      let wy0 = 0;
      let wy1 = 0;
      let wr0 = 0;
      let wr1 = 0;
      /** On screen: only inside the ring (overlapping the last one a little). */
      function showWave() {
        wave = false;
        const xa = wx0;
        const xb = wx1;
        const ya = wy0;
        const yb = wy1;
        const r0 = wr0;
        const r1 = wr1;
        ringOn = true;
        ringX = waveX;
        ringY = waveY;
        {
          const cx = (waveX + 0.5) * S;
          const cy = (waveY + 0.5) * S;
          g.save();
          g.beginPath();
          g.arc(cx, cy, r1 * S, 0, TAU);
          if (r0 > 1) g.arc(cx, cy, (r0 - 1) * S, 0, TAU, true);
          g.clip();
          drawShade(xa - 1, ya - 1, xb + 1, yb + 1);
          ringIn = r0 - 2.5;
          ringOut = r1 + 1.5;
          overlay(Math.max(1, xa - 1), Math.max(1, ya - 1), Math.min(GW - 2, xb + 1), Math.min(GH - 2, yb + 1));
          g.restore();
        }
        ringOn = false;
      }

      function recolour(k, fromX, fromY) {
        if (k === colour && waveR < 0) return;
        colour = k;
        store.set('colour', k);
        waveC = k;
        waveX = fromX;
        waveY = fromY;
        waveR = 0;
        waveMax = Math.hypot(Math.max(fromX, GW - fromX), Math.max(fromY, GH - fromY)) + 2;
        play('pop', 0.5, 0.65);
        play('smack', 0.3, 0.75);
      }

      // --------------------------------------------------------- loop --

      const fingers = new Map();
      let raf = 0;
      let lastStep = 0;
      let frameNow = 0;
      const workEach = (f) => work(f, frameNow);
      function frame(now) {
        raf = 0;
        if (disposed || !GW) return;
        if (now - lastStep < FRAME_MS) {
          raf = requestAnimationFrame(frame);
          return;
        }
        tick += clamp(Math.round((now - lastStep) / 33.3), 1, 4);
        lastStep = now;
        frameNow = now;
        fingers.forEach(workEach);
        const t0 = performance.now();
        settleSome(t0 + SETTLE_MS);
        if (waveR >= 0) waveStep();
        paintDirty(t0 + BUDGET_MS);
        if (fingers.size || actCount || waveR >= 0 || dirtyN) raf = requestAnimationFrame(frame);
      }
      function wake() {
        if (raf || disposed) return;
        if (performance.now() - lastStep > 100) lastStep = performance.now() - FRAME_MS - 1;
        raf = requestAnimationFrame(frame);
      }

      // -------------------------------------------------------- touch --

      let rect = canvas.getBoundingClientRect();
      const HIST = 8;
      const cellX = (cx) => (((cx - rect.left) / rect.width) * W) / S - 0.5;
      const cellY = (cy) => (((cy - rect.top) / rect.height) * H) / S - 0.5;

      const restAt = (x, y) => {
        const xi = Math.round(x);
        const yi = Math.round(y);
        if (xi < 1 || yi < 1 || xi > GW - 2 || yi > GH - 2) return 0;
        return fixed[yi * GW + xi] ? 0 : T0[yi * GW + xi];
      };

      /** What a finger does to the slime this frame. */
      function work(f, now) {
        if (f.swatch >= 0) {
          press(f.x, f.y, f.x, f.y, DENT * 0.6);
          return;
        }
        if (restAt(f.x, f.y) > 0.05) {
          const d = DENT * (1 - Math.exp(-(now - f.down) / 1000 / SINK_S));
          press(f.ax, f.ay, f.x, f.y, d);
          if (nb) popAt(f.x, f.y, R * 0.5);
          if (restAt(f.x, f.y) > 0.3) {
            f.stuck = true;
            f.sx = f.x;
            f.sy = f.y;
          }
          f.strand = false;
        } else if (f.stuck) {
          // off the edge with slime on the finger: a strand, until it is too long
          if (Math.hypot(f.x - f.sx, f.y - f.sy) * S > SNAP_PX) {
            f.stuck = false;
            f.strand = false;
            play('smack', 0.45, 1.35 + Math.random() * 0.2);
          } else {
            f.strand = true;
            strand(f.sx, f.sy, f.x, f.y);
          }
        }
        f.ax = f.x;
        f.ay = f.y;
      }

      function record(f, now) {
        const k = f.hn % HIST;
        f.ht[k] = now;
        f.hx[k] = f.x;
        f.hy[k] = f.y;
        f.hn++;
      }

      on(canvas, 'pointerdown', (e) => {
        if (!GW || fingers.has(e.pointerId)) return;
        if (!fingers.size) rect = canvas.getBoundingClientRect();
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        const x = cellX(e.clientX);
        const y = cellY(e.clientY);
        let swatch = -1;
        for (let k = 0; k < NC; k++) if ((x - swX[k]) ** 2 + (y - swY[k]) ** 2 < (swR * 1.5) ** 2) swatch = k;
        const now = performance.now();
        const f = {
          x,
          y,
          ax: x,
          ay: y,
          x0: x,
          y0: y,
          sx: x,
          sy: y,
          down: now,
          swatch,
          stuck: false,
          strand: false,
          moved: 0,
          popped: false,
          speed: 0,
          lastT: now,
          ht: new Float64Array(HIST),
          hx: new Float32Array(HIST),
          hy: new Float32Array(HIST),
          hn: 0,
        };
        record(f, now);
        fingers.set(e.pointerId, f);
        ctx.setBusy(true);
        if (swatch < 0) {
          f.popped = nb > 0 && popAt(x, y, R * 0.5);
          if (!f.popped && restAt(x, y) > 0.05) play('smack', 0.28, 0.5 + Math.random() * 0.1);
        }
        wake();
      });

      let lastSquelch = 0;
      on(canvas, 'pointermove', (e) => {
        const f = fingers.get(e.pointerId);
        if (!f) return;
        const x = cellX(e.clientX);
        const y = cellY(e.clientY);
        const now = performance.now();
        const d = Math.hypot(x - f.x, y - f.y) * S;
        const dt = Math.max(1, now - f.lastT);
        f.speed += ((d / dt) * 1000 - f.speed) * 0.5;
        f.lastT = now;
        f.x = x;
        f.y = y;
        f.moved = Math.max(f.moved, Math.hypot(x - f.x0, y - f.y0) * S);
        record(f, now);
        // squelches follow fast moves through the slime
        if (f.swatch < 0 && f.speed > 450 && now - lastSquelch > 120 && restAt(x, y) > 0.05) {
          lastSquelch = now;
          play('smack', Math.min(0.6, 0.15 + f.speed / 3000), 0.6 + Math.random() * 0.2);
        }
        wake();
      });

      const lift = (e) => {
        const f = fingers.get(e.pointerId);
        if (!f) return;
        fingers.delete(e.pointerId);
        const now = performance.now();
        const held = now - f.down;
        const tap = held < 240 && f.moved < 14;
        if (f.swatch >= 0) {
          if (f.moved < 30) recolour(f.swatch, swX[f.swatch], swY[f.swatch]);
        } else if (f.strand) {
          // let go of a strand: it snaps and drops back
          play('smack', 0.4, 1.3 + Math.random() * 0.2);
        } else if (restAt(f.x, f.y) > 0.05 && !fold(f, now)) {
          if (tap) {
            // a poke traps a little air
            if (!f.popped && addBubble(f.x + (Math.random() - 0.5), f.y + (Math.random() - 0.5), (8 + Math.random() * 7) / S)) {
              play('pop', 0.16, 1.9 + Math.random() * 0.3);
            }
          } else if (held > 150) {
            // the slime clings to the finger for a moment: a little peak where it sank in
            bump(f.x, f.y, R * 0.8, 0.5);
            play('smack', 0.22 + Math.min(0.2, held / 4000), 1.05 + Math.random() * 0.2);
          }
        }
        if (!fingers.size) ctx.setBusy(false);
        wake();
      };
      on(canvas, 'pointerup', lift);
      on(canvas, 'pointercancel', lift);
      on(canvas, 'lostpointercapture', lift);

      /** A fast swipe folds a flap over along its path, trapping air: true if it did. */
      function fold(f, now) {
        if (f.hn < 3) return false;
        let k = f.hn - 1;
        const last = k % HIST;
        while (k > 0 && f.hn - k < HIST - 1 && now - f.ht[(k - 1) % HIST] < 160) k--;
        const first = k % HIST;
        const dt = (f.ht[last] - f.ht[first]) / 1000;
        const len = Math.hypot(f.hx[last] - f.hx[first], f.hy[last] - f.hy[first]) * S;
        if (dt <= 0.02 || len < 60 || len / dt < FOLD_SPEED) return false;
        const ax = f.hx[first];
        const ay = f.hy[first];
        const dx = f.hx[last] - ax;
        const dy = f.hy[last] - ay;
        const l = Math.hypot(dx, dy) || 1;
        // the flap lies along the swipe, a little to its left, as a thick roll
        const ox = (-dy / l) * R * 0.5;
        const oy = (dx / l) * R * 0.5;
        ridge(ax + ox, ay + oy, ax + dx + ox, ay + dy + oy, R * 1.2, 0.55);
        const count = 3 + ((Math.random() * 3) | 0);
        for (let j = 0; j < count; j++) {
          const t = Math.random();
          const off = (Math.random() - 0.5) * R * 1.2;
          const x = ax + dx * t - (dy / l) * off;
          const y = ay + dy * t + (dx / l) * off;
          if (restAt(x, y) > 0.6) addBubble(x, y, (7 + Math.random() * 9) / S);
        }
        play('pop', 0.7, 0.5 + Math.random() * 0.08);
        play('smack', 0.45, 0.5);
        return true;
      }

      // -------------------------------------------------------- sound --

      const voices = new Set();
      const baked = { smack: null, pop: null };
      const lastHit = { smack: -1, pop: -1 };

      /** Fallback sounds: a wet bandpassed noise burst over a low bloop, and a quick falling pop. */
      function bake(a) {
        const sr = a.sampleRate;
        baked.smack = [0, 1].map((v) => {
          const n = Math.floor(sr * 0.14);
          const b = a.createBuffer(1, n, sr);
          const d = b.getChannelData(0);
          const w0 = (TAU * (150 + v * 50)) / sr;
          const kBody = Math.exp(-1 / (sr * 0.04));
          let eBody = 0.6;
          let ph = 0;
          let lp = 0;
          let bp = 0;
          for (let i = 0; i < n; i++) {
            const t = i / n;
            lp += (Math.random() * 2 - 1 - lp) * (0.25 - 0.18 * t);
            bp += (lp - bp) * 0.35;
            ph += w0 * (1 + 0.8 * t);
            const env = Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t);
            d[i] = (lp - bp) * env * 1.6 + Math.sin(ph) * eBody * (i < 80 ? i / 80 : 1);
            eBody *= kBody;
          }
          return b;
        });
        baked.pop = [0, 1].map((v) => {
          const n = Math.floor(sr * 0.09);
          const b = a.createBuffer(1, n, sr);
          const d = b.getChannelData(0);
          let ph = 0;
          let f = 900 + v * 200;
          const kf = Math.exp(Math.log(0.35) / n);
          const ke = Math.exp(-1 / (sr * 0.018));
          let e = 0.8;
          for (let i = 0; i < n; i++) {
            ph += (TAU * f) / sr;
            f *= kf;
            d[i] = Math.sin(ph) * e * (i < 24 ? i / 24 : 1) + (i < 40 ? (Math.random() - 0.5) * 0.5 * (1 - i / 40) : 0);
            e *= ke;
          }
          return b;
        });
      }

      later(() => {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        bake(a);
        loadClip(a, 'smack', ac.signal);
        loadClip(a, 'pop', ac.signal);
        // The first nodes of a kind cost a few ms to make: make them now, not on the first touch.
        a.createBufferSource();
        a.createGain();
      }, 80);

      function play(name, vol, rate) {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        let buffer;
        const real = recorded[name];
        if (real) {
          let k = (Math.random() * (real.length - 1)) | 0;
          if (k >= lastHit[name]) k++;
          lastHit[name] = k;
          buffer = real[k];
        } else {
          loadClip(a, name, ac.signal);
          if (!baked[name]) bake(a);
          buffer = baked[name][(Math.random() * 2) | 0];
        }
        const src = a.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
        const gain = a.createGain();
        gain.gain.value = vol * (0.85 + Math.random() * 0.3);
        src.connect(gain);
        gain.connect(sound.output());
        voices.add(src);
        src.onended = () => {
          voices.delete(src);
          src.disconnect();
          gain.disconnect();
        };
        src.start();
      }

      // ------------------------------------------------------- sizing --

      const observer = new ResizeObserver(() => {
        if (!disposed) layout();
      });
      observer.observe(el);
      layout();

      // ------------------------------------------------------ cleanup --

      return () => {
        disposed = true;
        ac.abort();
        observer.disconnect();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        fingers.clear();
        voices.forEach((src) => {
          try {
            src.stop();
          } catch {
            /* already done */
          }
        });
        voices.clear();
        canvas.remove();
        shade.width = 0;
        shade.height = 0;
        ctx.setBusy(false);
      };
    },
  });
})();

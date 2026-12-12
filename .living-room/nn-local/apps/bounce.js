/*
 * Mosaic: keep a ball of light in the night sky with a paddle, and break a
 * geometric mosaic tile by tile. Six patterns, each a little faster, and
 * three lives. Drag anywhere to move the paddle; tap to launch the ball.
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
  const MAX_SHARDS = 200;
  const MAX_FLASHES = 24;
  const TRAIL = 10;
  const INTRO_MS = 900;
  const CLEAR_MS = 2000;
  const BUTTONS_AFTER_MS = 700;

  // Tile colours: 1 gold, 2 blue, 3 white, 4 coral, 5 mint, 6 violet.
  const GO = 1;
  const BL = 2;
  const WH = 3;
  const CO = 4;
  const MI = 5;
  const VI = 6;
  const HEX = [null, '#fbbf24', '#7dd3fc', '#f0f9ff', '#fb7185', '#6ee7b7', '#a78bfa'];
  const RGB = [null, '251, 191, 36', '125, 211, 252', '240, 249, 255', '251, 113, 133', '110, 231, 183', '167, 139, 250'];

  const cheb = (x, y) => Math.max(Math.abs(x), Math.abs(y));
  const manh = (x, y) => Math.abs(x) + Math.abs(y);
  const mod = (a, n) => ((a % n) + n) % n;
  const third = (c) => (c < 7 ? 3 : c < 14 ? 10 : 17);
  const ART = { '.': 0, g: GO, b: BL, w: WH, c: CO, m: MI, v: VI };
  const ARCH = ['...c...', '..cbc..', '.cb.bc.', 'cb.w.bc', 'cb.g.bc', 'cb...bc', 'cb...bc'];

  /** Six mosaics on a 21 x 7 grid: each gives a colour (or 0) per cell. */
  const LEVELS = [
    {
      name: 'Stars',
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
      name: 'Diamonds',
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
      name: 'Lattice',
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
      name: 'Arches',
      tile(c, r) {
        return ART[ARCH[r][c - third(c) + 3]];
      },
    },
    {
      name: 'Rosette',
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
      name: 'Grand Star',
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

  function mix(a, b, t) {
    const pa = parseInt(a.slice(1), 16);
    const pb = parseInt(b.slice(1), 16);
    const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
    return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
  }

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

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
      let paddleFlash = 0;
      let introAt = -1e9;
      let clearAt = 0;
      let endedAt = 0;
      let tilesDirty = true;
      let acc = 0;
      let last = 0;
      let raf = 0;
      let disposed = false;
      let pressed = null;
      const buttons = [];
      const touching = [];
      let tap = null;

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
      let shardNext = 0;
      let shardsAlive = 0;
      const fx = new Float32Array(MAX_FLASHES);
      const fy = new Float32Array(MAX_FLASHES);
      const flife = new Float32Array(MAX_FLASHES);
      const fkind = new Uint8Array(MAX_FLASHES);
      let flashNext = 0;
      let flashesAlive = 0;

      // ---- layout and painted art
      let W = 0;
      let H = 0;
      let dpr = 1;
      let pitch = 40;
      let tileSize = 36;
      let gx = 0;
      let gy = 0;
      let ceilY = 80;
      let padW = 132;
      const padH = 14;
      let padTop = 552;
      const R = 9;
      let bg = null;
      let tileLayer = null;
      let tileCtx = null;
      const TM = 22; // tile layer margin, for the glows
      const tileArt = [];
      const tileGlow = [];
      let ballCore = null;
      let ballGlow = null;
      let trailGlow = null;
      let paddleArt = null;
      const PM = 24; // paddle art margin
      let paddleGlow = null;
      let goldGlow = null;
      let lifeGlow = null;

      const fit = kit.fitCanvas(el, (w, h) => {
        layout(w, h);
        last = 0;
        request();
      });
      const canvas = fit.canvas;
      const g = fit.ctx;

      function layer(w, h) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(w * dpr));
        c.height = Math.max(1, Math.ceil(h * dpr));
        const x = c.getContext('2d');
        x.scale(dpr, dpr);
        return [c, x];
      }

      function rr(x, left, top, w, h, r) {
        x.beginPath();
        x.roundRect(left, top, w, h, r);
      }

      /** An eight-pointed star: two squares, one turned. */
      function star8(x, cx, cy, r) {
        const s = r * 0.74;
        x.beginPath();
        x.rect(cx - s, cy - s, s * 2, s * 2);
        x.fill();
        x.beginPath();
        x.moveTo(cx, cy - r * 1.04);
        x.lineTo(cx + r * 1.04, cy);
        x.lineTo(cx, cy + r * 1.04);
        x.lineTo(cx - r * 1.04, cy);
        x.closePath();
        x.fill();
      }

      function diamond(x, cx, cy, r) {
        x.beginPath();
        x.moveTo(cx, cy - r);
        x.lineTo(cx + r, cy);
        x.lineTo(cx, cy + r);
        x.lineTo(cx - r, cy);
        x.closePath();
        x.fill();
      }

      function star4(x, cx, cy, r) {
        const i = r * 0.32;
        x.beginPath();
        x.moveTo(cx, cy - r);
        x.lineTo(cx + i, cy - i);
        x.lineTo(cx + r, cy);
        x.lineTo(cx + i, cy + i);
        x.lineTo(cx, cy + r);
        x.lineTo(cx - i, cy + i);
        x.lineTo(cx - r, cy);
        x.lineTo(cx - i, cy - i);
        x.closePath();
        x.fill();
      }

      /** A glazed tile with an inlaid motif, painted once per colour. */
      function paintTile(k) {
        const T = tileSize;
        const base = HEX[k];
        const [c, x] = layer(T, T);
        const rad = T * 0.14;
        let grad = x.createLinearGradient(0, 0, 0, T);
        grad.addColorStop(0, mix(base, '#ffffff', 0.12));
        grad.addColorStop(0.5, mix(base, '#000000', 0.08));
        grad.addColorStop(1, mix(base, '#000000', 0.38));
        x.fillStyle = grad;
        rr(x, 0, 0, T, T, rad);
        x.fill();
        // Glaze: a soft sheen across the upper half.
        grad = x.createLinearGradient(0, 0, 0, T * 0.55);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        x.fillStyle = grad;
        rr(x, 1, 1, T - 2, T * 0.55, [rad, rad, 2, 2]);
        x.fill();
        // A thin inlaid frame.
        x.lineWidth = 1;
        x.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        rr(x, 3.5, 3.5, T - 7, T - 7, rad * 0.6);
        x.stroke();
        x.strokeStyle = 'rgba(0, 0, 0, 0.3)';
        rr(x, 0.5, 0.5, T - 1, T - 1, rad);
        x.stroke();
        const m = T / 2;
        x.fillStyle = k === WH ? 'rgba(80, 150, 220, 0.55)' : mix(base, '#ffffff', 0.55);
        if (k === GO || k === WH) star8(x, m, m, T * 0.22);
        else if (k === BL || k === MI) diamond(x, m, m, T * 0.2);
        else if (k === VI) star4(x, m, m, T * 0.26);
        else {
          x.beginPath();
          x.arc(m, m, T * 0.13, 0, TAU);
          x.fill();
        }
        return c;
      }

      function layout(w, h) {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        pitch = Math.max(24, Math.floor(Math.min((w - 180) / COLS, (h * 0.47) / ROWS)));
        tileSize = pitch - 4;
        gx = Math.round((w - COLS * pitch) / 2);
        ceilY = 80;
        gy = ceilY + 26;
        padW = Math.round(clamp(w * 0.13, 100, 170));
        padTop = h - 48;
        padX = clamp(padX || w / 2, padW / 2, w - padW / 2);

        // Sky and the thin golden line the ball bounces off at the top.
        const [bc, b] = layer(w, h);
        b.drawImage(kit.paintSky(w, h, { stars: 120, seed: 11 }), 0, 0, w, h);
        let grad = b.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, 'rgba(251, 191, 36, 0)');
        grad.addColorStop(0.5, 'rgba(251, 191, 36, 0.45)');
        grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
        b.fillStyle = grad;
        b.fillRect(0, ceilY - 1, w, 1.5);
        grad = b.createLinearGradient(0, ceilY - 14, 0, ceilY);
        grad.addColorStop(0, 'rgba(251, 191, 36, 0)');
        grad.addColorStop(1, 'rgba(251, 191, 36, 0.06)');
        b.fillStyle = grad;
        b.fillRect(0, ceilY - 14, w, 14);
        bg = bc;

        for (let k = 1; k <= 6; k++) {
          tileArt[k] = paintTile(k);
          tileGlow[k] = kit.glow(tileSize * 1.05, RGB[k], 0.5);
        }
        const [tc, tx] = layer(COLS * pitch + TM * 2, ROWS * pitch + TM * 2);
        tileLayer = tc;
        tileCtx = tx;
        tilesDirty = true;

        const [cc, cx] = layer(R * 2 + 2, R * 2 + 2);
        grad = cx.createRadialGradient(R + 1 - R * 0.3, R + 1 - R * 0.3, 0, R + 1, R + 1, R);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.6, '#fff7dc');
        grad.addColorStop(1, '#fcd877');
        cx.fillStyle = grad;
        cx.beginPath();
        cx.arc(R + 1, R + 1, R, 0, TAU);
        cx.fill();
        ballCore = cc;
        ballGlow = kit.glow(R * 3.6, '253, 224, 150', 1);
        trailGlow = kit.glow(R * 1.5, '251, 191, 36', 0.9);
        goldGlow = kit.glow(90, '251, 191, 36', 0.8);
        lifeGlow = kit.glow(16, '253, 224, 150', 0.9);

        const [pc, p] = layer(padW + PM * 2, padH + PM * 2);
        p.save();
        p.shadowColor = 'rgba(125, 211, 252, 0.7)';
        p.shadowBlur = 18;
        p.fillStyle = '#7dd3fc';
        rr(p, PM, PM, padW, padH, padH / 2);
        p.fill();
        p.restore();
        grad = p.createLinearGradient(0, PM, 0, PM + padH);
        grad.addColorStop(0, '#f0f9ff');
        grad.addColorStop(0.45, '#9be0fd');
        grad.addColorStop(1, '#2a9fd8');
        p.fillStyle = grad;
        rr(p, PM, PM, padW, padH, padH / 2);
        p.fill();
        p.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        p.lineWidth = 1.2;
        p.beginPath();
        p.moveTo(PM + padH / 2, PM + 2);
        p.lineTo(PM + padW - padH / 2, PM + 2);
        p.stroke();
        paddleArt = pc;
        paddleGlow = kit.glow(padW * 0.75, '125, 211, 252', 0.7);

        if (state === 'serve' || state === 'start') restBall();
      }

      function renderTiles() {
        const x = tileCtx;
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        x.clearRect(0, 0, COLS * pitch + TM * 2, ROWS * pitch + TM * 2);
        const gs = tileGlow[1].width;
        for (let i = 0; i < tiles.length; i++) {
          const k = tiles[i];
          if (!k) continue;
          const cx = TM + (i % COLS) * pitch + pitch / 2;
          const cy = TM + Math.floor(i / COLS) * pitch + pitch / 2;
          x.drawImage(tileGlow[k], cx - gs / 2, cy - gs / 2);
        }
        for (let i = 0; i < tiles.length; i++) {
          const k = tiles[i];
          if (!k) continue;
          const left = TM + (i % COLS) * pitch + 2;
          const top = TM + Math.floor(i / COLS) * pitch + 2;
          x.drawImage(tileArt[k], left, top, tileSize, tileSize);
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

      function drawTiles(now, alpha = 1) {
        const t = now - introAt;
        if (t >= INTRO_MS) {
          if (tilesDirty) renderTiles();
          g.globalAlpha = alpha;
          g.drawImage(tileLayer, gx - TM, gy - TM, COLS * pitch + TM * 2, ROWS * pitch + TM * 2);
          g.globalAlpha = 1;
          return;
        }
        // A new mosaic lays itself out from the middle.
        const gs = tileGlow[1].width;
        for (let i = 0; i < tiles.length; i++) {
          const k = tiles[i];
          if (!k) continue;
          const c = i % COLS;
          const r = Math.floor(i / COLS);
          const delay = (Math.abs(c - 10) + Math.abs(r - 3) * 1.4) * 26;
          const u = clamp((t - delay) / 380, 0, 1);
          if (u <= 0) continue;
          const e = 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2);
          const s = tileSize * (0.35 + 0.65 * e);
          const cx = gx + c * pitch + pitch / 2;
          const cy = gy + r * pitch + pitch / 2;
          g.globalAlpha = alpha * Math.min(1, u * 1.8);
          g.drawImage(tileGlow[k], cx - gs / 2, cy - gs / 2);
          g.drawImage(tileArt[k], cx - s / 2, cy - s / 2, s, s);
        }
        g.globalAlpha = 1;
      }

      function drawEffects() {
        if (flashesAlive) {
          g.globalCompositeOperation = 'lighter';
          for (let i = 0; i < MAX_FLASHES; i++) {
            const l = flife[i];
            if (l <= 0) continue;
            const u = l / 0.32;
            const art = tileGlow[fkind[i]];
            const s = art.width * (1.7 - 0.6 * u);
            g.globalAlpha = u;
            g.drawImage(art, fx[i] - s / 2, fy[i] - s / 2, s, s);
          }
          g.globalCompositeOperation = 'source-over';
          g.globalAlpha = 1;
        }
        if (!shardsAlive) return;
        for (let i = 0; i < MAX_SHARDS; i++) {
          const l = slife[i];
          if (l <= 0) continue;
          const a = Math.min(1, (l / smax[i]) * 2.2);
          const s = ssize[i];
          const rot = srot[i];
          const ca = Math.cos(rot);
          const sa = Math.sin(rot);
          const x = sx[i];
          const y = sy[i];
          g.globalAlpha = a;
          g.fillStyle = HEX[skind[i]];
          g.beginPath();
          g.moveTo(x + ca * s * 1.2, y + sa * s * 1.2);
          g.lineTo(x - ca * s * 0.6 - sa * s * 0.8, y - sa * s * 0.6 + ca * s * 0.8);
          g.lineTo(x - ca * s * 0.5 + sa * s * 0.7, y - sa * s * 0.5 - ca * s * 0.7);
          g.closePath();
          g.fill();
        }
        g.globalAlpha = 1;
      }

      function drawPaddle() {
        const left = padX - padW / 2;
        if (paddleFlash > 0) {
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = paddleFlash * 0.7;
          const gw = paddleGlow.width * 1.4;
          g.drawImage(paddleGlow, padX - gw / 2, padTop + padH / 2 - gw * 0.18, gw, gw * 0.36);
          g.globalCompositeOperation = 'source-over';
          g.globalAlpha = 1;
        }
        g.drawImage(paddleArt, left - PM, padTop - PM, padW + PM * 2, padH + PM * 2);
      }

      function drawBall(x, y, withTrail) {
        g.globalCompositeOperation = 'lighter';
        if (withTrail) {
          const ts = trailGlow.width;
          for (let i = 1; i < trailLen; i++) {
            const j = (trailHead - 1 - i + TRAIL * 2) % TRAIL;
            const f = 1 - i / TRAIL;
            const s = ts * (0.45 + 0.55 * f);
            g.globalAlpha = 0.3 * f;
            g.drawImage(trailGlow, trailX[j] - s / 2, trailY[j] - s / 2, s, s);
          }
        }
        g.globalAlpha = 0.85;
        const gs = ballGlow.width;
        g.drawImage(ballGlow, x - gs / 2, y - gs / 2);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
        g.drawImage(ballCore, x - R - 1, y - R - 1, R * 2 + 2, R * 2 + 2);
      }

      function drawHud() {
        const y = 40;
        text(String(score), W / 2, y, 30, 600, P.ink);
        text(`Level ${level + 1}`, W / 2 - 128, y, 20, 500, P.dim, 'right');
        for (let i = 0; i < LIVES; i++) {
          const x = W / 2 + 112 + i * 26;
          if (i < lives) {
            g.globalCompositeOperation = 'lighter';
            g.globalAlpha = 0.7;
            g.drawImage(lifeGlow, x - 16, y - 16);
            g.globalCompositeOperation = 'source-over';
            g.globalAlpha = 1;
            g.drawImage(ballCore, x - 7, y - 7, 14, 14);
          } else {
            g.strokeStyle = 'rgba(255, 255, 255, 0.25)';
            g.lineWidth = 1.5;
            g.beginPath();
            g.arc(x, y, 6, 0, TAU);
            g.stroke();
          }
        }
      }

      function playButton(id, cx, cy, r, alpha) {
        buttons.push({ id, x: cx - r * 1.3, y: cy - r * 1.3, w: r * 2.6, h: r * 2.6 });
        const down = pressed && pressed.id === id;
        const s = down ? 0.94 : 1;
        g.globalAlpha = alpha * 0.8;
        g.globalCompositeOperation = 'lighter';
        g.drawImage(goldGlow, cx - 90 * s, cy - 90 * s, 180 * s, 180 * s);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = alpha;
        const grad = g.createLinearGradient(0, cy - r, 0, cy + r);
        grad.addColorStop(0, down ? '#fde68a' : '#fcd34d');
        grad.addColorStop(1, '#f59e0b');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(cx, cy, r * s, 0, TAU);
        g.fill();
        g.fillStyle = '#0b1430';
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
        g.globalAlpha = alpha * 0.55;
        g.globalCompositeOperation = 'lighter';
        g.drawImage(goldGlow, cx - bw / 2 - 30, cy - bh / 2 - 26, bw + 60, bh + 52);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = alpha;
        const grad = g.createLinearGradient(0, cy - bh / 2, 0, cy + bh / 2);
        grad.addColorStop(0, down ? '#fde68a' : '#fcd34d');
        grad.addColorStop(1, '#f59e0b');
        g.fillStyle = grad;
        rr(g, cx - bw / 2, cy - bh / 2, bw, bh, bh / 2);
        g.fill();
        text(label, cx, cy + 1, 26, 700, '#0b1430');
        g.globalAlpha = 1;
      }

      function veil(a) {
        g.fillStyle = `rgba(5, 8, 22, ${a})`;
        g.fillRect(0, 0, W, H);
      }

      function drawStart(now) {
        drawTiles(now, 0.3);
        drawPaddle();
        drawBall(ball.x, ball.y, false);
        veil(0.5);
        // A soft dark pool behind the words.
        const pool = g.createRadialGradient(W / 2, H * 0.42, 40, W / 2, H * 0.42, W * 0.42);
        pool.addColorStop(0, 'rgba(5, 8, 22, 0.55)');
        pool.addColorStop(1, 'rgba(5, 8, 22, 0)');
        g.fillStyle = pool;
        g.fillRect(0, 0, W, H);
        const cx = W / 2;
        text('Mosaic', cx, H * 0.3, 60, 700, P.ink);
        text('Break the tiles with a ball of light', cx, H * 0.3 + 52, 24, 400, P.dim);
        playButton('play', cx, H * 0.3 + 150, 50, 1);
        if (best > 0) text(`Best ${best}`, cx, H * 0.3 + 240, 22, 500, P.gold);
      }

      function drawResult(now) {
        drawTiles(now, 0.3);
        drawEffects();
        drawPaddle();
        veil(0.5);
        const cx = W / 2;
        const t = now - endedAt;
        const a = clamp(t / 400, 0, 1);
        g.globalAlpha = a;
        const won = state === 'won';
        text(won ? 'Mosaic complete' : 'Game over', cx, 170, 40, 700, won ? P.gold : P.ink);
        text(String(score), cx, 246, 72, 700, P.ink);
        if (newBest) text('New best!', cx, 312, 24, 600, P.gold);
        else text(`Best ${best}`, cx, 312, 22, 500, P.dim);
        g.globalAlpha = 1;
        const ready = t >= BUTTONS_AFTER_MS;
        const ba = clamp((t - BUTTONS_AFTER_MS * 0.6) / 300, 0, 1);
        if (ba > 0) {
          const n = buttons.length;
          pillButton('again', cx, 404, 260, 76, 'Play again', ba);
          if (!ready) buttons.length = n;
        }
      }

      function draw(now, alpha) {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        buttons.length = 0;
        g.drawImage(bg, 0, 0, W, H);
        if (state === 'start') return drawStart(now);
        if (state === 'over' || state === 'won') return drawResult(now);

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
        } else if (state === 'serve') {
          drawBall(ball.x, ball.y, false);
          if (now - introAt > INTRO_MS * 0.6) text('Tap to launch', W / 2, padTop - 76, 22, 500, P.dim);
        }
        drawHud();

        if (state === 'clear') {
          const t = (now - clearAt) / CLEAR_MS;
          const a = clamp(Math.min(t * 5, (1 - t) * 4), 0, 1);
          if (a > 0 && level + 1 < LEVELS.length) {
            g.globalAlpha = a;
            text(`Level ${level + 2}`, W / 2, H * 0.47, 48, 700, P.ink);
            text(LEVELS[level + 1].name, W / 2, H * 0.47 + 48, 24, 500, P.gold);
            g.globalAlpha = 1;
          } else if (a > 0) {
            g.globalAlpha = a;
            text('All clear', W / 2, H * 0.47, 48, 700, P.gold);
            g.globalAlpha = 1;
          }
        }
      }

      // ---- effects

      function spawnShards(cx, cy, k) {
        const n = 5;
        for (let j = 0; j < n; j++) {
          const i = shardNext;
          shardNext = (shardNext + 1) % MAX_SHARDS;
          if (slife[i] <= 0) shardsAlive++;
          sx[i] = cx + (Math.random() - 0.5) * tileSize * 0.6;
          sy[i] = cy + (Math.random() - 0.5) * tileSize * 0.6;
          svx[i] = (sx[i] - cx) * 7 + (Math.random() - 0.5) * 120 + ball.vx * 0.12;
          svy[i] = (sy[i] - cy) * 5 - 60 - Math.random() * 140 + ball.vy * 0.08;
          srot[i] = Math.random() * TAU;
          svr[i] = (Math.random() - 0.5) * 14;
          smax[i] = 0.8 + Math.random() * 0.45;
          slife[i] = smax[i];
          ssize[i] = tileSize * (0.14 + Math.random() * 0.12);
          skind[i] = k;
        }
      }

      function spawnFlash(cx, cy, k) {
        const i = flashNext;
        flashNext = (flashNext + 1) % MAX_FLASHES;
        if (flife[i] <= 0) flashesAlive++;
        fx[i] = cx;
        fy[i] = cy;
        flife[i] = 0.32;
        fkind[i] = k;
      }

      function updateEffects(dt) {
        if (paddleFlash > 0) paddleFlash = Math.max(0, paddleFlash - dt * 3.5);
        if (flashesAlive) {
          for (let i = 0; i < MAX_FLASHES; i++) {
            if (flife[i] <= 0) continue;
            flife[i] -= dt;
            if (flife[i] <= 0) flashesAlive--;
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
          svy[i] += grav;
          sx[i] += svx[i] * dt;
          sy[i] += svy[i] * dt;
          srot[i] += svr[i] * dt;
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

      function breakTile(r, c, k) {
        tiles[r * COLS + c] = 0;
        remaining--;
        tilesDirty = true;
        combo++;
        score += 10 * Math.min(combo, 8);
        const cx = gx + c * pitch + pitch / 2;
        const cy = gy + r * pitch + pitch / 2;
        spawnShards(cx, cy, k);
        spawnFlash(cx, cy, k);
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
        } else {
          nx /= len;
          ny /= len;
          const dot = ball.vx * nx + ball.vy * ny;
          if (dot < 0) {
            ball.vx -= 2 * dot * nx;
            ball.vy -= 2 * dot * ny;
          }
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
        paddleFlash = 1;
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
          if (ball.x < R) {
            ball.x = R;
            if (ball.vx < 0) {
              ball.vx = -ball.vx;
              wallSound(0);
            }
          } else if (ball.x > W - R) {
            ball.x = W - R;
            if (ball.vx > 0) {
              ball.vx = -ball.vx;
              wallSound(W);
            }
          }
          if (ball.y < ceilY + R) {
            ball.y = ceilY + R;
            if (ball.vy < 0) {
              ball.vy = -ball.vy;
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
        score = 0;
        lives = LIVES;
        newBest = false;
        loadLevel(0);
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
        sound.tone({ freq: sound.penta(0, 67), glide: sound.penta(4, 67), dur: 0.18, vol: 0.09, echo: 0.2 });
        request();
      }

      function loseBall() {
        lives--;
        combo = 0;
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
        if (!raf && !disposed && !document.hidden && W) raf = requestAnimationFrame(frame);
      }

      function frame(now) {
        raf = 0;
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
            state = 'serve';
          } else {
            finish(true);
          }
        }
        updateEffects(dt);
        draw(now, state === 'play' ? acc / STEP : 1);
        const moving =
          state === 'play' ||
          state === 'clear' ||
          shardsAlive > 0 ||
          flashesAlive > 0 ||
          paddleFlash > 0 ||
          now - introAt < INTRO_MS + 50 ||
          ((state === 'over' || state === 'won') && now - endedAt < BUTTONS_AFTER_MS + 400);
        if (moving) request();
        else last = 0;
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
        padX = clamp(x, padW / 2, W - padW / 2);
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
        ctx.setBusy(false);
      };
    },
  });
})();

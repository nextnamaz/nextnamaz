/*
 * Lantern Night: paper lanterns drift up through the night sky. Tap one to
 * set it free in a burst of sparkles before it slips away at the top. Quick
 * taps in a row climb the scale; a rare golden lantern is worth five.
 * Three lanterns lost and the night is over.
 *
 * Everything that moves is a prerendered sprite drawn with drawImage, and
 * the animation loop runs only while something moves.
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const LIVES = 3;
  const COMBO_GAP = 1.15; // seconds between releases that keep a run going
  const GOLD_POINTS = 5;
  const MAX_LANTERNS = 24;
  const MAX_PARTICLES = 360;
  const MAX_FX = 12;

  // One lantern at scale 1, in CSS pixels, around the middle of its body.
  const TOP_Y = -34;
  const BOT_Y = 28;
  const TOP_HALF = 27;
  const BOT_HALF = 17;
  const BOX_W = 84; // sprite box
  const BOX_H = 104;
  const BOX_OX = 42; // body middle inside the box
  const BOX_OY = 50;
  const HIT_RX = 52; // generous hit ellipse, larger than the lantern
  const HIT_RY = 58;

  const KINDS = [
    { body: '#fbbf24', light: '#fff4cf', dark: '#b45309', rgb: '251, 191, 36', darkRgb: '120, 53, 15', glow: 62 },
    { body: '#fb7185', light: '#ffe4e8', dark: '#be2b55', rgb: '251, 113, 133', darkRgb: '110, 20, 45', glow: 62 },
    { body: '#a78bfa', light: '#f1ecff', dark: '#6d46d6', rgb: '167, 139, 250', darkRgb: '50, 25, 110', glow: 62 },
    { body: '#ffe9a3', light: '#ffffff', dark: '#e8a20c', rgb: '255, 214, 90', darkRgb: '150, 92, 6', glow: 96, golden: true },
  ];
  const GOLDEN = 3;
  const WHITE_SPARK = 4;
  const TWINKLE = 5;

  const RISE = 1;
  const BURST = 2;

  const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
  const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

  function makeCanvas(w, h, S) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * S));
    c.height = Math.max(1, Math.ceil(h * S));
    const g = c.getContext('2d');
    g.scale(S, S);
    return [c, g];
  }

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

  function star8Path(g, cx, cy, R) {
    const r = (R * Math.cos(Math.PI / 4)) / Math.cos(Math.PI / 8);
    g.beginPath();
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8 - Math.PI / 2;
      const rad = k % 2 ? r : R;
      g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    g.closePath();
  }

  function lanternBody(kind, S) {
    const [c, g] = makeCanvas(BOX_W, BOX_H, S);
    g.translate(BOX_OX, BOX_OY);
    bodyPath(g);
    const fill = g.createRadialGradient(0, BOT_Y - 4, 2, 0, BOT_Y - 16, 80);
    fill.addColorStop(0, kind.light);
    fill.addColorStop(0.3, kind.body);
    fill.addColorStop(0.72, kind.body);
    fill.addColorStop(1, kind.dark);
    g.fillStyle = fill;
    g.fill();
    g.save();
    g.clip();
    // Volume: lit from inside, a touch of light on the left, shade on the right.
    const side = g.createLinearGradient(-TOP_HALF - 4, 0, TOP_HALF + 4, 0);
    side.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    side.addColorStop(0.42, 'rgba(255, 255, 255, 0)');
    side.addColorStop(1, `rgba(${kind.darkRgb}, 0.42)`);
    g.fillStyle = side;
    g.fillRect(-42, -50, 84, 90);
    const top = g.createLinearGradient(0, TOP_Y - 4, 0, 6);
    top.addColorStop(0, `rgba(${kind.darkRgb}, 0.34)`);
    top.addColorStop(1, `rgba(${kind.darkRgb}, 0)`);
    g.fillStyle = top;
    g.fillRect(-42, -50, 84, 58);
    // Paper ribs.
    g.strokeStyle = `rgba(${kind.darkRgb}, 0.26)`;
    g.lineWidth = 1.1;
    for (const f of [-0.55, 0, 0.55]) {
      g.beginPath();
      g.moveTo(f * 14, TOP_Y - 3);
      g.bezierCurveTo(f * 34, TOP_Y + 18, f * 26, BOT_Y - 14, f * BOT_HALF, BOT_Y + 3);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(-TOP_HALF - 2, TOP_Y + 13);
    g.quadraticCurveTo(0, TOP_Y + 19, TOP_HALF + 2, TOP_Y + 13);
    g.stroke();
    g.restore();
    if (kind.golden) {
      // Gold-leaf bands and an eight-pointed star: the precious one.
      g.save();
      bodyPath(g);
      g.clip();
      g.strokeStyle = '#f2a516';
      g.lineWidth = 3.2;
      g.beginPath();
      g.moveTo(-TOP_HALF - 4, TOP_Y + 12);
      g.quadraticCurveTo(0, TOP_Y + 19, TOP_HALF + 4, TOP_Y + 12);
      g.moveTo(-TOP_HALF - 4, BOT_Y - 9);
      g.quadraticCurveTo(0, BOT_Y - 3, TOP_HALF + 4, BOT_Y - 9);
      g.stroke();
      g.restore();
      star8Path(g, 0, -6, 10);
      g.fillStyle = '#f2a516';
      g.fill();
      star8Path(g, 0, -6, 5);
      g.fillStyle = '#fff7d6';
      g.fill();
    }
    // The wire ring at the opening.
    g.beginPath();
    g.ellipse(0, BOT_Y + 1.5, BOT_HALF + 1, 2.2, 0, 0, TAU);
    g.fillStyle = `rgba(${kind.darkRgb}, 0.92)`;
    g.fill();
    return c;
  }

  /** The candle inside: brightens the paper from below. Drawn additively, flickering. */
  function lanternLight(S) {
    const [c, g] = makeCanvas(BOX_W, BOX_H, S);
    g.translate(BOX_OX, BOX_OY);
    g.save();
    bodyPath(g);
    g.clip();
    const inner = g.createRadialGradient(0, BOT_Y - 4, 1, 0, BOT_Y - 12, 52);
    inner.addColorStop(0, 'rgba(255, 248, 225, 0.78)');
    inner.addColorStop(0.32, 'rgba(255, 226, 160, 0.38)');
    inner.addColorStop(1, 'rgba(255, 200, 120, 0)');
    g.fillStyle = inner;
    g.fillRect(-42, -50, 84, 90);
    g.restore();
    const f = g.createRadialGradient(0, BOT_Y + 3, 0, 0, BOT_Y + 3, 10);
    f.addColorStop(0, 'rgba(255, 255, 240, 1)');
    f.addColorStop(0.3, 'rgba(255, 220, 130, 0.8)');
    f.addColorStop(1, 'rgba(255, 170, 60, 0)');
    g.fillStyle = f;
    g.beginPath();
    g.arc(0, BOT_Y + 3, 10, 0, TAU);
    g.fill();
    return c;
  }

  function sparkSprite(rgb, S) {
    const R = 10;
    const [c, g] = makeCanvas(R * 2, R * 2, S);
    const grad = g.createRadialGradient(R, R, 0, R, R, R);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.2, `rgba(${rgb}, 0.95)`);
    grad.addColorStop(0.5, `rgba(${rgb}, 0.28)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, R * 2, R * 2);
    return c;
  }

  /** A four-pointed glint, for the golden lantern. */
  function twinkleSprite(S) {
    const R = 14;
    const [c, g] = makeCanvas(R * 2, R * 2, S);
    const grad = g.createRadialGradient(R, R, 0, R, R, R * 0.7);
    grad.addColorStop(0, 'rgba(255, 250, 210, 0.9)');
    grad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, R * 2, R * 2);
    g.fillStyle = 'rgba(255, 252, 235, 1)';
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const rad = k % 2 ? 2.2 : R;
      g.lineTo(R + Math.cos(a) * rad, R + Math.sin(a) * rad);
    }
    g.closePath();
    g.fill();
    return c;
  }

  function ringSprite(rgb, S) {
    const R = 44;
    const [c, g] = makeCanvas(R * 2, R * 2, S);
    g.beginPath();
    g.arc(R, R, R - 3, 0, TAU);
    g.strokeStyle = `rgba(${rgb}, 0.85)`;
    g.lineWidth = 2.5;
    g.stroke();
    return c;
  }

  function textSprite(str, size, color, S) {
    const pad = 8;
    const [c0, g0] = makeCanvas(4, 4, 1);
    g0.font = `700 ${size}px system-ui, "DejaVu Sans", sans-serif`;
    const w = Math.ceil(g0.measureText(str).width) + pad * 2;
    c0.width = 0;
    const [c, g] = makeCanvas(w, size + pad * 2, S);
    g.font = `700 ${size}px system-ui, "DejaVu Sans", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(5, 8, 22, 0.35)';
    g.fillText(str, w / 2, size / 2 + pad + 1.5);
    g.fillStyle = color;
    g.fillText(str, w / 2, size / 2 + pad);
    return { c, w, h: size + pad * 2 };
  }

  /** A soft dark pill behind the score, so lanterns passing under it never hide it. */
  function hudBacking(S) {
    const W = 300;
    const H = 96;
    const [c, g] = makeCanvas(W, H, S);
    g.shadowColor = 'rgba(3, 5, 16, 0.7)';
    g.shadowBlur = 16 * S;
    g.shadowOffsetX = 1000 * S;
    g.fillStyle = '#000';
    g.beginPath();
    g.roundRect(30 - 1000, 26, W - 60, H - 52, (H - 52) / 2);
    g.fill();
    return { c, w: W, h: H };
  }

  /** Sky, moon, hills and a few far-away lanterns: painted once per size. */
  function paintScene(kit, w, h, S) {
    const [c, g] = makeCanvas(w, h, S);
    g.drawImage(kit.paintSky(w * S, h * S, { stars: 120, seed: 7 }), 0, 0, w, h);
    // A warm haze rising from the horizon.
    const haze = g.createLinearGradient(0, h * 0.55, 0, h);
    haze.addColorStop(0, 'rgba(251, 191, 36, 0)');
    haze.addColorStop(1, 'rgba(251, 160, 60, 0.10)');
    g.fillStyle = haze;
    g.fillRect(0, h * 0.55, w, h * 0.45);
    // Crescent moon with a soft halo.
    const mx = w * 0.79;
    const my = h * 0.24;
    const mr = Math.max(16, h * 0.04);
    const halo = g.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 5);
    halo.addColorStop(0, 'rgba(240, 249, 255, 0.12)');
    halo.addColorStop(1, 'rgba(240, 249, 255, 0)');
    g.fillStyle = halo;
    g.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10);
    const [mc, mg] = makeCanvas(mr * 2 + 4, mr * 2 + 4, S);
    mg.translate(mr + 2, mr + 2);
    mg.beginPath();
    mg.arc(0, 0, mr, 0, TAU);
    mg.fillStyle = '#fdf6dc';
    mg.fill();
    mg.globalCompositeOperation = 'destination-out';
    mg.beginPath();
    mg.arc(mr * 0.42, -mr * 0.28, mr * 0.86, 0, TAU);
    mg.fill();
    g.globalAlpha = 0.9;
    g.drawImage(mc, mx - mr - 2, my - mr - 2, mr * 2 + 4, mr * 2 + 4);
    g.globalAlpha = 1;
    // Far-away lanterns: tiny warm points.
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w;
      const y = h * (0.18 + rnd() * 0.55);
      const r = 0.8 + rnd() * 1.6;
      const a = 0.15 + rnd() * 0.35;
      const gl = g.createRadialGradient(x, y, 0, x, y, r * 4);
      gl.addColorStop(0, `rgba(255, 214, 140, ${a})`);
      gl.addColorStop(1, 'rgba(255, 190, 90, 0)');
      g.fillStyle = gl;
      g.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
      g.fillStyle = `rgba(255, 236, 190, ${a + 0.25})`;
      g.beginPath();
      g.arc(x, y, r * 0.7, 0, TAU);
      g.fill();
    }
    // Two layers of hills, and a small mosque on the far one.
    const hill = (base, amp, color, phase) => {
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w + 8; x += 8) {
        const t = x / w;
        g.lineTo(x, h - base + Math.sin(t * 5.1 + phase) * amp + Math.sin(t * 11.3 + phase * 2) * amp * 0.35);
      }
      g.lineTo(w, h);
      g.closePath();
      g.fillStyle = color;
      g.fill();
    };
    hill(h * 0.15, h * 0.025, '#0b0f22', 0.4);
    const sx = w * 0.2;
    const sy = h - h * 0.15 + Math.sin(0.2 * 5.1 + 0.4) * h * 0.025 + Math.sin(0.2 * 11.3 + 0.8) * h * 0.025 * 0.35 + 2;
    const u = Math.max(0.7, h / 600);
    g.fillStyle = '#0b0f22';
    g.fillRect(sx - 26 * u, sy - 16 * u, 52 * u, 18 * u);
    g.beginPath();
    g.moveTo(sx - 17 * u, sy - 15 * u);
    g.bezierCurveTo(sx - 21 * u, sy - 30 * u, sx - 6 * u, sy - 32 * u, sx, sy - 41 * u);
    g.bezierCurveTo(sx + 6 * u, sy - 32 * u, sx + 21 * u, sy - 30 * u, sx + 17 * u, sy - 15 * u);
    g.fill();
    g.fillRect(sx - 0.8 * u, sy - 47 * u, 1.6 * u, 7 * u);
    for (const side of [-1, 1]) {
      const tx = sx + side * 36 * u;
      g.fillRect(tx - 3 * u, sy - 46 * u, 6 * u, 48 * u);
      g.beginPath();
      g.moveTo(tx - 3.6 * u, sy - 46 * u);
      g.lineTo(tx, sy - 56 * u);
      g.lineTo(tx + 3.6 * u, sy - 46 * u);
      g.fill();
    }
    hill(h * 0.085, h * 0.02, '#05070f', 2.1);
    return c;
  }

  NNApps.register({
    id: 'lanterns',
    mount(el, ctx) {
      const { sound, palette: P, kit, store } = ctx;
      let disposed = false;
      let raf = 0;
      let lastNow = 0;
      let w = 0;
      let h = 0;
      let dpr = 1;
      let rect = null;

      // ---- sprites (rebuilt only when the pixel density changes) ----
      let spriteScale = 0;
      let bodies = [];
      let light = null;
      let glows = [];
      let sparks = [];
      let rings = [];
      let plus1 = null;
      let plus5 = null;
      let scene = null;
      let playGlow = null;
      let hudBack = null;

      const buildSprites = () => {
        const S = Math.min(2, dpr) * 1.2;
        if (S === spriteScale) return;
        spriteScale = S;
        bodies = KINDS.map((k) => lanternBody(k, S));
        light = lanternLight(S);
        glows = KINDS.map((k) => kit.glow(k.glow, k.rgb, k.golden ? 1.1 : 0.85));
        sparks = KINDS.map((k) => sparkSprite(k.rgb, S));
        sparks[WHITE_SPARK] = sparkSprite('240, 249, 255', S);
        sparks[TWINKLE] = twinkleSprite(S);
        rings = KINDS.map((k) => ringSprite(k.rgb, S));
        rings[WHITE_SPARK] = ringSprite('240, 249, 255', S);
        plus1 = textSprite('+1', 24, P.white, S);
        plus5 = textSprite('+5', 32, P.gold, S);
        playGlow = kit.glow(120, '251, 191, 36', 0.55);
        hudBack = hudBacking(S);
      };

      // ---- state ----
      let phase = 'start'; // start | play | ending | result
      let phaseT0 = 0; // performance.now() when the phase began
      let best = Number(store.get('best', 0)) || 0;
      let score = 0;
      let scoreText = '0';
      let lives = LIVES;
      let lostIndex = -1;
      let lostAt = -10;
      let clock = 0; // play seconds
      let spawnIn = 0;
      let lastGoldenAt = 0;
      let lastSpawnX = -1;
      let combo = 0;
      let lastReleaseAt = -10;
      let newBest = false;
      let pressed = null; // the button under a finger
      const downs = new Map(); // pointerId -> button

      const lanterns = [];
      for (let i = 0; i < MAX_LANTERNS; i++) {
        lanterns.push({ on: false, state: 0, kind: 0, x0: 0, x: 0, y: 0, vy: 0, vx: 0, s: 1, ph: 0, sa: 0, sw: 1, age: 0, bt: 0, alpha: 1, twinkleIn: 0 });
      }
      const live = []; // active lanterns, far ones first

      // Particles: one flat pool, no allocation while playing.
      const pX = new Float32Array(MAX_PARTICLES);
      const pY = new Float32Array(MAX_PARTICLES);
      const pVX = new Float32Array(MAX_PARTICLES);
      const pVY = new Float32Array(MAX_PARTICLES);
      const pAge = new Float32Array(MAX_PARTICLES);
      const pLife = new Float32Array(MAX_PARTICLES);
      const pSize = new Float32Array(MAX_PARTICLES);
      const pGrav = new Float32Array(MAX_PARTICLES);
      const pSpr = new Uint8Array(MAX_PARTICLES);
      let pCursor = 0;
      let pActive = 0;

      // Flashes, rings, floating points, touch ripples.
      const fx = [];
      for (let i = 0; i < MAX_FX; i++) fx.push({ on: false, type: 0, x: 0, y: 0, t: 0, dur: 1, k: 0, s: 1 });
      const FX_FLASH = 1;
      const FX_RING = 2;
      const FX_TEXT1 = 3;
      const FX_TEXT5 = 4;
      const FX_RIPPLE = 5;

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

      const addParticle = (x, y, vx, vy, life, size, spr, grav) => {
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
          pSpr[i] = spr;
          pGrav[i] = grav;
          pActive++;
          return;
        }
      };

      /** The lantern dissolves: sparkles start all over its body and drift outwards. */
      const burstParticles = (x, y, k, s, count, speed) => {
        for (let n = 0; n < count; n++) {
          const a = Math.random() * TAU;
          const d = Math.sqrt(Math.random());
          const ox = Math.cos(a) * d * 24 * s;
          const oy = Math.sin(a) * d * 30 * s;
          const v = speed * (0.3 + 0.7 * d) * (0.7 + Math.random() * 0.5);
          const spr = k === GOLDEN ? (n % 3 === 0 ? TWINKLE : n % 3 === 1 ? GOLDEN : WHITE_SPARK) : n % 4 === 0 ? WHITE_SPARK : k;
          addParticle(x + ox, y + oy, Math.cos(a) * v, Math.sin(a) * v - 40, 0.75 + Math.random() * 0.75, 6 + Math.random() * 9, spr, 75);
        }
      };

      const clearPlay = () => {
        for (const L of lanterns) L.on = false;
        live.length = 0;
        pLife.fill(0);
        pActive = 0;
        for (const f of fx) f.on = false;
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
        L.kind = golden ? GOLDEN : Math.floor(Math.random() * 3);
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
        const cy = L.y - 4 * L.s;
        burstParticles(L.x, cy, L.kind, L.s, golden ? 46 : 20 + Math.min(combo, 10) * 2, golden ? 300 : 230);
        addFx(FX_FLASH, L.x, cy, 0.5, L.kind, L.s * (golden ? 1.3 : 1));
        addFx(FX_RING, L.x, cy, 0.55, L.kind, L.s);
        addFx(golden ? FX_TEXT5 : FX_TEXT1, L.x, cy - 36 * L.s, 0.9);
        if (golden) goldenSound(L.x);
        pluck(Math.min(combo, 12) + (golden ? 2 : 0), L.x);
      };

      const loseLife = (L) => {
        lives--;
        lostIndex = lives;
        lostAt = clock;
        combo = 0;
        lastReleaseAt = -10;
        addFx(FX_FLASH, L.x, 0, 0.8, 1, 1.4);
        lostSound(L.x);
        if (lives <= 0) endRound();
      };

      const startRound = () => {
        clearPlay();
        score = 0;
        scoreText = '0';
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
        const cy = h * 0.25 + 66;
        for (let n = 0; n < 70; n++) {
          const a = Math.random() * TAU;
          const v = 120 + Math.random() * 260;
          const spr = n % 3 === 0 ? TWINKLE : n % 3 === 1 ? GOLDEN : WHITE_SPARK;
          addParticle(cx + Math.cos(a) * 30, cy + Math.sin(a) * 20, Math.cos(a) * v, Math.sin(a) * v * 0.7 - 40, 1.2 + Math.random() * 1.1, 8 + Math.random() * 10, spr, 60);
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
                L.twinkleIn = 0.09 + Math.random() * 0.08;
                addParticle(L.x + (Math.random() - 0.5) * 50 * L.s, L.y + (Math.random() - 0.3) * 60 * L.s, (Math.random() - 0.5) * 20, 25 + Math.random() * 30, 0.7 + Math.random() * 0.5, 7 + Math.random() * 7, Math.random() < 0.5 ? TWINKLE : GOLDEN, 0);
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
            if (L.bt > 0.28) {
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
          const drag = Math.exp(-3 * dt);
          let n = 0;
          for (let i = 0; i < MAX_PARTICLES; i++) {
            if (pLife[i] <= 0) continue;
            pAge[i] += dt;
            if (pAge[i] >= pLife[i]) {
              pLife[i] = 0;
              continue;
            }
            n++;
            pVX[i] *= drag;
            pVY[i] = pVY[i] * drag + pGrav[i] * dt;
            pX[i] += pVX[i] * dt;
            pY[i] += pVY[i] * dt;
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
      const setT = (x, y, rot, s) => {
        const c = Math.cos(rot) * s * dpr;
        const sn = Math.sin(rot) * s * dpr;
        fit.ctx.setTransform(c, sn, -sn, c, x * dpr, y * dpr);
      };
      const resetT = () => fit.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const drawLantern = (k, x, y, rot, s, alpha, flick, now) => {
        const c = fit.ctx;
        const gl = glows[k];
        const gr = KINDS[k].glow * s;
        const pulse = k === GOLDEN ? 0.85 + 0.15 * Math.sin(now * 4.2) : 1;
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = alpha * (0.5 + 0.3 * flick) * pulse;
        c.drawImage(gl, x - gr * pulse, y + 6 * s - gr * pulse, gr * 2 * pulse, gr * 2 * pulse);
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = alpha;
        setT(x, y, rot, s);
        c.drawImage(bodies[k], -BOX_OX, -BOX_OY, BOX_W, BOX_H);
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = alpha * flick;
        c.drawImage(light, -BOX_OX, -BOX_OY, BOX_W, BOX_H);
        resetT();
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = 1;
      };

      const flicker = (t, ph) => 0.78 + 0.12 * Math.sin(t * 8.3 + ph * 3) + 0.1 * Math.sin(t * 13.1 + ph * 7);

      const drawLanterns = () => {
        for (const L of live) {
          let s = L.s;
          let alpha = L.alpha;
          if (L.state === BURST) {
            const p = L.bt / 0.28;
            s *= 1 + 0.35 * easeOut(p);
            alpha *= 1 - p;
          }
          const rot = Math.cos(L.age * L.sw + L.ph) * 0.075;
          drawLantern(L.kind, L.x, L.y, rot, s, alpha, flicker(clock, L.ph), clock);
        }
      };

      const drawParticles = () => {
        if (pActive <= 0) return;
        const c = fit.ctx;
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < MAX_PARTICLES; i++) {
          if (pLife[i] <= 0) continue;
          const p = pAge[i] / pLife[i];
          const fade = 1 - p;
          c.globalAlpha = fade * fade * (0.75 + 0.25 * Math.sin(pAge[i] * 28 + i));
          const s = pSize[i] * (1 - 0.45 * p);
          c.drawImage(sparks[pSpr[i]], pX[i] - s, pY[i] - s, s * 2, s * 2);
        }
        c.globalAlpha = 1;
        c.globalCompositeOperation = 'source-over';
      };

      const drawFx = () => {
        const c = fit.ctx;
        for (const f of fx) {
          if (!f.on) continue;
          const p = f.t / f.dur;
          if (f.type === FX_FLASH) {
            const r = KINDS[f.k].glow * f.s * (0.8 + 1.1 * easeOut(p));
            c.globalCompositeOperation = 'lighter';
            c.globalAlpha = 0.9 * (1 - p) * (1 - p);
            c.drawImage(glows[f.k], f.x - r, f.y - r, r * 2, r * 2);
          } else if (f.type === FX_RING || f.type === FX_RIPPLE) {
            const r = f.type === FX_RING ? (34 + 70 * easeOut(p)) * f.s : 10 + 30 * easeOut(p);
            c.globalCompositeOperation = 'lighter';
            c.globalAlpha = (f.type === FX_RING ? 0.4 : 0.35) * (1 - p) * (1 - p);
            c.drawImage(rings[f.type === FX_RING ? f.k : WHITE_SPARK], f.x - r, f.y - r, r * 2, r * 2);
          } else {
            const t = f.type === FX_TEXT5 ? plus5 : plus1;
            c.globalAlpha = p < 0.15 ? p / 0.15 : 1 - clamp01((p - 0.5) / 0.5);
            c.drawImage(t.c, f.x - t.w / 2, f.y - t.h / 2 - 40 * easeOut(p), t.w, t.h);
          }
        }
        c.globalAlpha = 1;
        c.globalCompositeOperation = 'source-over';
      };

      const font = (size, weight = 600) => `${weight} ${size}px ${P.font}`;
      const text = (str, x, y, size, color, weight = 600, align = 'center') => {
        const c = fit.ctx;
        c.font = font(size, weight);
        c.textAlign = align;
        c.textBaseline = 'middle';
        c.fillStyle = color;
        c.fillText(str, x, y);
      };

      const drawHud = () => {
        const c = fit.ctx;
        const cx = w / 2;
        const y = 40;
        const bx = cx - 6 + scoreText.length * 5;
        c.drawImage(hudBack.c, bx - hudBack.w / 2, y - hudBack.h / 2, hudBack.w, hudBack.h);
        // Three small lanterns left of the middle, the score right of it.
        for (let i = 0; i < LIVES; i++) {
          const x = cx - 22 - (LIVES - 1 - i) * 30;
          const alive = i < lives;
          if (alive) {
            drawLantern(0, x, y, 0, 0.36, 1, 0.9, clock);
          } else {
            const since = clock - lostAt;
            if (i === lostIndex && since < 0.6) {
              const p = since / 0.6;
              drawLantern(1, x, y - 10 * p, 0, 0.36 * (1 + 0.6 * p), 1 - p, 1, clock);
            }
            c.globalAlpha = 0.22;
            setT(x, y, 0, 0.36);
            c.drawImage(bodies[0], -BOX_OX, -BOX_OY, BOX_W, BOX_H);
            resetT();
            c.globalAlpha = 1;
          }
        }
        c.fillStyle = 'rgba(255, 255, 255, 0.18)';
        c.fillRect(cx - 1, y - 14, 2, 28);
        text(scoreText, cx + 16, y + 1, 34, P.ink, 600, 'left');
      };

      const playButton = (cx, cy, r, down) => {
        const c = fit.ctx;
        const s = down ? 0.94 : 1;
        c.globalCompositeOperation = 'lighter';
        c.drawImage(playGlow, cx - r * 2.3, cy - r * 2.3, r * 4.6, r * 4.6);
        c.globalCompositeOperation = 'source-over';
        const R = r * s;
        const fill = c.createRadialGradient(cx - R * 0.3, cy - R * 0.4, R * 0.1, cx, cy, R);
        fill.addColorStop(0, '#fff1c2');
        fill.addColorStop(0.55, '#fbbf24');
        fill.addColorStop(1, '#e8960c');
        c.fillStyle = fill;
        c.beginPath();
        c.arc(cx, cy, R, 0, TAU);
        c.fill();
        c.fillStyle = '#0b1430';
        c.beginPath();
        c.moveTo(cx - R * 0.26, cy - R * 0.38);
        c.lineTo(cx + R * 0.42, cy);
        c.lineTo(cx - R * 0.26, cy + R * 0.38);
        c.closePath();
        c.lineJoin = 'round';
        c.lineWidth = R * 0.08;
        c.strokeStyle = '#0b1430';
        c.fill();
        c.stroke();
      };

      const pillButton = (cx, cy, bw, bh, label, down) => {
        const c = fit.ctx;
        const s = down ? 0.95 : 1;
        const W = bw * s;
        const H = bh * s;
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = 0.7;
        c.drawImage(playGlow, cx - W, cy - H * 1.6, W * 2, H * 3.2);
        c.globalAlpha = 1;
        c.globalCompositeOperation = 'source-over';
        const fill = c.createLinearGradient(0, cy - H / 2, 0, cy + H / 2);
        fill.addColorStop(0, '#fde68a');
        fill.addColorStop(1, '#f2a516');
        c.fillStyle = fill;
        c.beginPath();
        c.roundRect(cx - W / 2, cy - H / 2, W, H, H / 2);
        c.fill();
        text(label, cx, cy + 1, Math.round(26 * s), '#0b1430', 700);
      };

      // Buttons, laid out per screen size.
      const buttons = { play: null, again: null };
      const layoutButtons = () => {
        buttons.play = { x: w / 2, y: h * 0.57, r: 56 };
        buttons.again = { x: w / 2, y: h * 0.71, w: 270, h: 76 };
      };
      const inButton = (b, x, y) => {
        if (!b) return false;
        if (b.r) return Math.hypot(x - b.x, y - b.y) <= b.r + 16;
        return Math.abs(x - b.x) <= b.w / 2 + 12 && Math.abs(y - b.y) <= b.h / 2 + 12;
      };

      const DECOR = [
        { x: 0.16, y: 0.43, s: 1.3, k: 0, ph: 0.3 },
        { x: 0.84, y: 0.44, s: 1.05, k: 2, ph: 1.7 },
        { x: 0.71, y: 0.73, s: 0.78, k: 1, ph: 2.9 },
        { x: 0.3, y: 0.76, s: 0.72, k: 1, ph: 4.1 },
        { x: 0.93, y: 0.76, s: 0.6, k: 0, ph: 5.2 },
        { x: 0.06, y: 0.7, s: 0.55, k: 2, ph: 0.9 },
      ];

      const drawDecor = (e, t) => {
        for (const d of DECOR) {
          const rise = (1 - e) * 50 * d.s;
          drawLantern(d.k, d.x * w, d.y * h + rise, Math.sin(d.ph) * 0.05, d.s, e, flicker(t * 0.6, d.ph), t);
        }
      };

      const drawStart = (now) => {
        const c = fit.ctx;
        const t = (now - phaseT0) / 1000;
        const e = easeOut(clamp01(t / 1.1));
        c.drawImage(scene, 0, 0, w, h);
        drawDecor(e, t);
        c.globalAlpha = e;
        text('Lantern Night', w / 2, h * 0.27 + (1 - e) * 12, 54, P.white, 700);
        text('Tap the lanterns to set them free', w / 2, h * 0.27 + 50, 22, P.dim, 500);
        const b = buttons.play;
        playButton(b.x, b.y, b.r, pressed === 'play');
        if (best > 0) {
          text('Best', w / 2 - 8, b.y + b.r + 44, 22, P.dim, 500, 'right');
          text(String(best), w / 2 + 4, b.y + b.r + 44, 24, P.gold, 700, 'left');
        }
        c.globalAlpha = 1;
        return t < 1.1;
      };

      const drawResult = (now) => {
        const c = fit.ctx;
        const t = (now - phaseT0) / 1000;
        const e = easeOut(clamp01(t / 0.6));
        c.drawImage(scene, 0, 0, w, h);
        drawLanterns();
        c.fillStyle = 'rgba(5, 8, 22, 0.5)';
        c.fillRect(0, 0, w, h);
        drawDecor(easeOut(clamp01(t / 1.1)), t);
        drawParticles();
        c.globalAlpha = e;
        const top = h * 0.25;
        text('Score', w / 2, top, 24, P.dim, 500);
        text(scoreText, w / 2, top + 68 + (1 - e) * 14, 96, P.white, 700);
        if (newBest) {
          const shine = 0.85 + 0.15 * Math.sin(t * 5);
          c.globalAlpha = e * shine;
          text('New best', w / 2, top + 150, 32, P.gold, 700);
          c.globalAlpha = e;
        } else {
          text('Best', w / 2 - 8, top + 150, 24, P.dim, 500, 'right');
          text(String(best), w / 2 + 4, top + 150, 26, P.gold, 700, 'left');
        }
        const ready = t > 0.7;
        c.globalAlpha = e * (ready ? 1 : 0.5);
        const b = buttons.again;
        pillButton(b.x, b.y, b.w, b.h, 'Play again', pressed === 'again');
        c.globalAlpha = 1;
        return t < 1.1 || pActive > 0 || live.length > 0 || (newBest && t < 2.5);
      };

      const drawPlay = () => {
        const c = fit.ctx;
        c.drawImage(scene, 0, 0, w, h);
        drawLanterns();
        drawParticles();
        drawFx();
        if (phase === 'ending') {
          const p = clamp01((performance.now() - phaseT0) / 1000);
          c.fillStyle = 'rgba(5, 8, 22, 0.5)';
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
        const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 1 / 60;
        lastNow = now;
        let more = false;
        if (phase === 'start') {
          more = drawStart(now);
        } else if (phase === 'play' || phase === 'ending') {
          update(dt);
          drawPlay();
          more = true;
          if (phase === 'ending' && now - phaseT0 > 1100) showResult();
        } else {
          update(dt);
          more = drawResult(now);
        }
        if (more) wake();
        else lastNow = 0;
      };

      function wake() {
        if (!raf && !disposed && !document.hidden && w) raf = requestAnimationFrame(frame);
      }

      const sleep = () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        lastNow = 0;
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
        scene = paintScene(kit, w, h, Math.min(2, dpr));
        layoutButtons();
        for (const L of live) L.x0 = Math.min(Math.max(L.x0, 40), w - 40);
        lastNow = 0;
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
        ctx.setBusy(false);
        fit.dispose();
      };
    },
  });
})();

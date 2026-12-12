/*
 * Rainy window: you sit inside by an old window on a rainy day. Outside are
 * the rooftops of the old town (Baščaršija): tiled roofs, the mosque's lead
 * dome and its slender minaret, the clock tower, the Sebilj, and houses
 * climbing the hills, with warm windows once it gets dark. Day and night
 * follow the real clock.
 *
 * Drops run down the glass: small ones sit still, big ones slide in fits and
 * starts, swallow the small ones in their way, merge and leave a trail. The
 * glass fogs up slowly; draw on it with a finger and it clears, then fogs
 * back over a minute. What you drew is kept until it has faded.
 *
 * On the sill: a glass of tea (tap to sip: the level drops and the steam
 * puffs; when it's empty the pot comes and fills it), a geranium in its pot
 * and a folded wool blanket. A cat sometimes walks along the ledge outside,
 * and sits to look in. The switch below the sill picks drizzle, rain or a
 * storm with far-off thunder. All sound is made here: filtered noise for the
 * rain and wind, plinks from the gutter, a rumble, a sip, a meow.
 *
 * Light work per frame: the town, the room and the glass are painted once;
 * the drops on the glass live in their own canvas that changes a little each
 * frame. Flat colours, crisp edges, no glow.
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180;
  const DAY = 864e5;
  const LAT = 59.33;
  const LON = 18.07;
  const FRAME_MS = 1000 / 30 - 3;
  const BW = 1024;
  const BH = 600;
  // the glass, in base units
  const GX0 = 110;
  const GY0 = 46;
  const GX1 = 914;
  const GY1 = 436;
  const GW = GX1 - GX0;
  const GH = GY1 - GY0;
  const LEDGE_Y = 400; // where the cat walks, outside
  const TEA_X = 712;
  const TEA_Y = 474;
  const MAX_DROPS = 46;
  const MAX_STREAKS = 190;
  const FOG_BACK_S = 60; // a wiped line fogs back over this long
  const FOG_BANDS = [0.48, 0.56, 0.64, 0.72, 0.78]; // thicker low on the glass
  const STRENGTH = [
    { name: 'Rominja', streaks: 40, spawn: 2.5, small: 0.5, tick: 1.2, rain: 0.45, wind: 0.05, slant: 0.06, dark: 0 },
    { name: 'Kiša', streaks: 110, spawn: 6, small: 1.2, tick: 3, rain: 0.8, wind: 0.12, slant: 0.12, dark: 0.08 },
    { name: 'Oluja', streaks: 190, spawn: 12, small: 2.4, tick: 5, rain: 1, wind: 0.55, slant: 0.3, dark: 0.18 },
  ];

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
  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  function disc(g, x, y, r, c) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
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
  function nowMs() {
    const T = window.__nnCalmTest;
    if (T && T.now != null) {
      const v = typeof T.now === 'function' ? T.now() : T.now;
      const n = v instanceof Date ? v.getTime() : Number(v);
      if (Number.isFinite(n)) return n;
    }
    return Date.now();
  }
  function sunAlt(ms) {
    const d = ms / DAY - 10957.5;
    const g = (357.529 + 0.98560028 * d) * RAD;
    const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
    const e = (23.439 - 0.00000036 * d) * RAD;
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const dec = Math.asin(Math.sin(e) * Math.sin(L));
    const ha = (280.46061837 + 360.98564736629 * d + LON) * RAD - ra;
    const la = LAT * RAD;
    return Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha)) / RAD;
  }

  // ------------------------------------------------------------- sound --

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
    function toBus(a, node, pan) {
      if (pan && a.createStereoPanner) {
        const p = a.createStereoPanner();
        p.pan.value = clamp(pan, -1, 1);
        node.connect(p);
        p.connect(bus);
        return [p];
      }
      node.connect(bus);
      return [];
    }
    function tone(freq, { to = 0, dur = 0.15, vol = 0.05, type = 'sine', when = 0, attack = 0.006, pan = 0 } = {}) {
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
      end(o, [o, g, ...toBus(a, g, pan)]);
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
      end(src, [src, f, g, ...toBus(a, g, pan)]);
      src.start(t, Math.random());
      src.stop(t + dur + 0.03);
    }
    /** A cat's meow: a buzzy voice through one formant, rising and falling. */
    function meow(pan) {
      const a = ready();
      if (!a) return;
      const t = a.currentTime;
      const o = a.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(470, t);
      o.frequency.exponentialRampToValueAtTime(760, t + 0.18);
      o.frequency.exponentialRampToValueAtTime(420, t + 0.62);
      const f = a.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(900, t);
      f.frequency.exponentialRampToValueAtTime(1700, t + 0.2);
      f.frequency.exponentialRampToValueAtTime(800, t + 0.6);
      f.Q.value = 3;
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.11, t + 0.06);
      g.gain.setValueAtTime(0.11, t + 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.66);
      o.connect(f);
      f.connect(g);
      end(o, [o, f, g, ...toBus(a, g, pan)]);
      o.start(t);
      o.stop(t + 0.7);
    }
    function startBed() {
      if (amb) return;
      const a = ready();
      if (!a) return;
      const t = a.currentTime;
      const src = a.createBufferSource();
      src.buffer = noiseBuf(a);
      src.loop = true;
      const chain = (filters, gain = 0) => {
        let n = src;
        const made = [];
        for (const [type, freq, q] of filters) {
          const f = a.createBiquadFilter();
          f.type = type;
          f.frequency.value = freq;
          f.Q.value = q;
          n.connect(f);
          n = f;
          made.push(f);
        }
        const g = a.createGain();
        g.gain.value = gain;
        n.connect(g);
        made.push(g);
        return { g, f: made[made.length - 2], made };
      };
      const hissy = chain([['highpass', 500, 0.5], ['lowpass', 5000, 0.5]]);
      const body = chain([['lowpass', 260, 0.6]]);
      const wind = chain([['bandpass', 420, 0.8]]);
      const wipe = chain([['bandpass', 2600, 2.2]]);
      const fade = a.createGain();
      fade.gain.setValueAtTime(0, t);
      fade.gain.linearRampToValueAtTime(1, t + 2);
      for (const c of [hissy, body, wind, wipe]) c.g.connect(fade);
      fade.connect(bus);
      src.start(t, Math.random());
      end(src, [src, fade, ...hissy.made, ...body.made, ...wind.made, ...wipe.made]);
      amb = { a, src, hissy, body, wind, wipe, fade };
    }
    function setBed(rain, bright, wind, wipe) {
      if (!amb) return;
      const t = amb.a.currentTime;
      amb.hissy.g.gain.setTargetAtTime(rain * 0.13, t, 0.6);
      amb.hissy.f.frequency.setTargetAtTime(bright, t, 0.6);
      amb.body.g.gain.setTargetAtTime(rain * rain * 0.22, t, 0.8);
      amb.wind.g.gain.setTargetAtTime(wind * 0.16, t, 1.2);
      amb.wind.f.frequency.setTargetAtTime(300 + wind * 300 + Math.random() * 160, t, 1.5);
      amb.wipe.g.gain.setTargetAtTime(wipe * 0.035, t, 0.05);
    }
    function stopBed(fast) {
      if (!amb) return;
      const { a, src, fade } = amb;
      amb = null;
      const t = a.currentTime;
      fade.gain.cancelScheduledValues(t);
      fade.gain.setValueAtTime(fade.gain.value, t);
      fade.gain.linearRampToValueAtTime(0, t + (fast ? 0.12 : 0.6));
      src.stop(t + (fast ? 0.15 : 0.65));
    }
    return {
      tone,
      hiss,
      meow,
      startBed,
      setBed,
      stopBed,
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

  // ------------------------------------------------------------- mount --

  NNApps.register({
    id: 'rain',
    mount(el, ctx) {
      const store = ctx.store;
      const FONT = ctx.palette.font;
      const audio = makeAudio(ctx.sound);
      let W = 0;
      let H = 0;
      let dpr = 1;
      let s = 1;
      let ox = 0;
      let oy = 0;
      let built = false;

      // what was left last time
      const saved = store.get('state', null);
      const ok = saved && typeof saved === 'object';
      let strength = ok && [0, 1, 2].includes(saved.strength) ? saved.strength : 1;
      let tea = ok && Number.isFinite(saved.tea) ? clamp(saved.tea, 0, 1) : 1;
      let teaAt = ok && Number.isFinite(saved.teaAt) ? saved.teaAt : nowMs(); // when it was poured
      let fog = ok && Number.isFinite(saved.fog) ? clamp(saved.fog, 0, 1) : 0.6;
      const savedAt = ok && Number.isFinite(saved.at) ? saved.at : nowMs();
      fog = clamp(fog + Math.max(0, nowMs() - savedAt) / 180e3, 0, 1);
      let strokes = ok && Array.isArray(saved.strokes) ? saved.strokes.filter((k) => k && Number.isFinite(k.t) && Array.isArray(k.p) && nowMs() - k.t < FOG_BACK_S * 1000) : [];
      let dirty = false;

      const fit = ctx.kit.fitCanvas(el, (w, h) => {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        s = Math.min(w / BW, h / BH);
        ox = (w - BW * s) / 2;
        oy = (h - BH * s) / 2;
        build();
        if (!raf && !document.hidden) start();
      });
      const g = fit.ctx;
      const setBase = (gg) => gg.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
      const X0 = () => -ox / s;
      const X1 = () => (W - ox) / s;
      const Y0 = () => -oy / s;
      const Y1 = () => (H - oy) / s;

      let dark = 0; // 0 day .. 8 night
      let alt = 0;
      function readTime() {
        alt = sunAlt(nowMs());
        dark = Math.round(clamp((2 - alt) / 12, 0, 1) * 8);
      }

      // ------------------------------------------------------ the layers --

      let outC = null;
      let roomC = null;
      let dropsC = null; // the small drops sitting on the glass
      let fogC = null;
      let fogTile = null;
      let dropArt = null;
      let dotArt = null;
      let ctrlC = null;
      let paintedKey = '';

      function full() {
        const c = canvas(W * dpr, H * dpr);
        const gg = c.getContext('2d');
        setBase(gg);
        return { c, g: gg };
      }
      function glassCanvas() {
        const c = canvas(GW * s * dpr, GH * s * dpr);
        const gg = c.getContext('2d');
        gg.setTransform(s * dpr, 0, 0, s * dpr, -GX0 * s * dpr, -GY0 * s * dpr);
        return { c, g: gg };
      }

      function build() {
        built = true;
        readTime();
        outC = full();
        roomC = full();
        dropsC = glassCanvas();
        fogC = glassCanvas();
        paintedKey = '';
        repaint(true);
        // the fog starts where it was, with what was drawn on it still showing
        fogTile = paintFogTile();
        const fg = fogC.g;
        fg.fillStyle = fg.createPattern(fogTile, 'repeat');
        fg.save();
        fg.setTransform(1, 0, 0, 1, 0, 0);
        fg.fillRect(0, 0, fogC.c.width, fogC.c.height);
        fg.restore();
        fg.globalCompositeOperation = 'destination-out';
        fg.lineCap = 'round';
        fg.lineJoin = 'round';
        const now = nowMs();
        for (const k of strokes) {
          fg.globalAlpha = clamp(1 - (now - k.t) / (FOG_BACK_S * 1000), 0, 1);
          traceStroke(fg, k.p);
        }
        fg.globalAlpha = 1;
        fg.globalCompositeOperation = 'source-over';
        // a few drops already on the glass
        for (let i = 0; i < 120; i++) smallDrop(GX0 + Math.random() * GW, GY0 + Math.random() * GH, 0.8 + Math.random() * 2.6);
        paintCtrl();
      }

      function repaint(force) {
        readTime();
        const key = `${dark}|${strength}`;
        if (!force && key === paintedKey) return;
        paintedKey = key;
        paintOutside();
        paintRoom();
        dropArt = paintDrop();
        dotArt = paintDot();
      }

      // ------------------------------------------------------ the outside --

      function skyColours() {
        const k = STRENGTH[strength].dark;
        const day = ['#94a3b1', '#c2cbd1'];
        const dusk = ['#4d587a', '#97868c'];
        const night = ['#151c30', '#262f48'];
        let top;
        let hor;
        if (alt > 4) [top, hor] = day;
        else if (alt > -3) {
          const u = (alt + 3) / 7;
          top = mix(dusk[0], day[0], u);
          hor = mix(dusk[1], day[1], u);
        } else if (alt > -10) {
          const u = (alt + 10) / 7;
          top = mix(night[0], dusk[0], u);
          hor = mix(night[1], dusk[1], u);
        } else [top, hor] = night;
        return [mix(top, '#1a1f2a', k), mix(hor, '#2a303a', k * 0.8)];
      }
      /** The hazy far things take on the sky; near things keep their colour. */
      function far(c, depth) {
        const [, hor] = skyColours();
        const n = dark / 8;
        return mix(mix(c, hor, depth), '#10162a', n * (0.55 - depth * 0.3));
      }

      function paintOutside() {
        const gg = outC.g;
        setBase(gg);
        gg.clearRect(X0(), Y0(), X1() - X0(), Y1() - Y0());
        const [top, hor] = skyColours();
        const r = rng(3);
        const night = dark >= 5;
        // overcast sky in flat bands
        for (let i = 0; i < 6; i++) {
          gg.fillStyle = mix(top, hor, i / 5);
          const y = GY0 - 10 + i * 40;
          gg.beginPath();
          gg.moveTo(GX0 - 10, 330);
          for (let x = GX0 - 10; x <= GX1 + 20; x += 20) gg.lineTo(x, y + 6 * Math.sin(x * 0.008 + i * 2));
          gg.lineTo(GX1 + 20, 330);
          gg.closePath();
          gg.fill();
        }
        // low cloud scraps
        gg.fillStyle = mix(hor, top, 0.35);
        for (let i = 0; i < 5; i++) {
          const cx = GX0 + r() * GW;
          const cy = 90 + r() * 90;
          for (let j = 0; j < 5; j++) disc(gg, cx + j * 26 - 52, cy + Math.sin(j * 1.7) * 6, 18 + r() * 10, gg.fillStyle);
          gg.fillRect(cx - 70, cy, 140, 16);
        }
        // the far hill (Trebević), with houses climbing it
        const hillFar = (x) => 214 - 70 * Math.max(0, Math.sin((x - 60) * 0.0042)) - 10 * Math.sin(x * 0.02);
        gg.fillStyle = far('#6e7d70', 0.55);
        gg.beginPath();
        gg.moveTo(GX0 - 10, 360);
        for (let x = GX0 - 10; x <= GX1 + 20; x += 10) gg.lineTo(x, hillFar(x));
        gg.lineTo(GX1 + 20, 360);
        gg.closePath();
        gg.fill();
        const lit = [];
        for (let i = 0; i < 150; i++) {
          const x = GX0 + r() * GW;
          const y = hillFar(x) + 10 + r() * 70;
          gg.fillStyle = far(r() < 0.6 ? '#e6ddcc' : '#d8c29c', 0.45);
          gg.fillRect(x, y, 5, 4);
          gg.fillStyle = far('#8a4a3a', 0.45);
          gg.fillRect(x - 1, y - 2, 7, 2);
          if (r() < 0.5) lit.push([x + 1.5, y + 1]);
        }
        // a nearer hill, darker, with bigger houses and trees
        const hillNear = (x) => 268 - 36 * Math.max(0, Math.sin((x - 500) * 0.006)) - 8 * Math.sin(x * 0.03 + 1);
        gg.fillStyle = far('#5f6e5c', 0.32);
        gg.beginPath();
        gg.moveTo(GX0 - 10, 380);
        for (let x = GX0 - 10; x <= GX1 + 20; x += 10) gg.lineTo(x, hillNear(x));
        gg.lineTo(GX1 + 20, 380);
        gg.closePath();
        gg.fill();
        for (let i = 0; i < 70; i++) {
          const x = GX0 + r() * GW;
          const y = hillNear(x) + 6 + r() * 40;
          if (r() < 0.35) {
            disc(gg, x, y, 5 + r() * 4, far('#3f5a3c', 0.3));
            continue;
          }
          gg.fillStyle = far(r() < 0.6 ? '#ece4d4' : '#dcc7a0', 0.3);
          gg.fillRect(x, y, 9, 7);
          gg.fillStyle = far('#7d3f30', 0.3);
          gg.beginPath();
          gg.moveTo(x - 2, y + 1);
          gg.lineTo(x + 4.5, y - 4);
          gg.lineTo(x + 11, y + 1);
          gg.closePath();
          gg.fill();
          if (r() < 0.55) lit.push([x + 3, y + 2.5, 3]);
        }
        // the old town: roofs, domes, the minaret and the clock tower
        paintTown(gg, r, lit);
        // the ledge outside the window
        gg.fillStyle = far('#a9a296', 0.05);
        gg.fillRect(GX0 - 10, LEDGE_Y, GW + 30, 10);
        gg.fillStyle = far('#bdb6a9', 0.05);
        gg.fillRect(GX0 - 10, LEDGE_Y - 4, GW + 30, 6);
        gg.fillStyle = far('#8e877b', 0.05);
        gg.fillRect(GX0 - 10, LEDGE_Y + 10, GW + 30, 40);
        gg.fillStyle = far('#c9c3b8', 0.05);
        for (let i = 0; i < 9; i++) gg.fillRect(GX0 + 40 + i * 90 + r() * 30, LEDGE_Y - 2, 18 + r() * 20, 1.5);
        // windows light up when it's dark
        if (night) {
          for (const [x, y, z = 2] of lit) {
            gg.fillStyle = r() < 0.3 ? '#f6d488' : '#efc26a';
            gg.fillRect(x, y, z, z);
          }
        }
      }

      function paintTown(gg, r, lit) {
        const night = dark >= 5;
        const roofC = ['#5e3f33', '#6b4637', '#56392f', '#704a38'];
        const wallC = ['#e9e1d3', '#ddcfb5', '#d6c09a', '#e4d8c2'];
        // two rows of low roofs, the far row first
        for (let row = 0; row < 3; row++) {
          const base = 318 + row * 26;
          const depth = 0.22 - row * 0.08;
          let x = GX0 - 30 + r() * 20;
          while (x < GX1 + 20) {
            const w = 40 + r() * 46;
            const hWall = 10 + r() * 10;
            const hRoof = 14 + r() * 12;
            const y = base + r() * 6;
            gg.fillStyle = far(wallC[Math.floor(r() * 4)], depth);
            gg.fillRect(x, y - hWall, w, hWall + 30);
            // windows: a row of small dark ones, some lit at night
            for (let wx = x + 6; wx < x + w - 6; wx += 10) {
              const on = night && r() < 0.35;
              gg.fillStyle = on ? '#efc26a' : far('#4a4038', depth);
              gg.fillRect(wx, y - hWall + 4, 4, 5);
            }
            // a hipped roof with an overhanging eave
            const rc = roofC[Math.floor(r() * 4)];
            gg.fillStyle = far(rc, depth);
            gg.beginPath();
            gg.moveTo(x - 5, y - hWall + 2);
            gg.lineTo(x + w * 0.28, y - hWall - hRoof);
            gg.lineTo(x + w * 0.72, y - hWall - hRoof);
            gg.lineTo(x + w + 5, y - hWall + 2);
            gg.closePath();
            gg.fill();
            gg.fillStyle = far(mix(rc, '#000000', 0.25), depth);
            gg.beginPath();
            gg.moveTo(x + w * 0.72, y - hWall - hRoof);
            gg.lineTo(x + w + 5, y - hWall + 2);
            gg.lineTo(x + w * 0.62, y - hWall + 2);
            gg.closePath();
            gg.fill();
            gg.strokeStyle = far(mix(rc, '#ffffff', 0.12), depth);
            gg.lineWidth = 1;
            gg.beginPath();
            for (let k = 1; k < 4; k++) {
              const yy = y - hWall - hRoof + (hRoof * k) / 4;
              const inset = ((x + w * 0.28 - (x - 5)) * k) / 4;
              gg.moveTo(x + w * 0.28 - inset + 2, yy);
              gg.lineTo(x + w * 0.62, yy);
            }
            gg.stroke();
            if (r() < 0.4) {
              const cx = x + w * (0.3 + r() * 0.4);
              gg.fillStyle = far('#8a5a46', depth);
              gg.fillRect(cx, y - hWall - hRoof - 8, 5, 12);
              gg.fillStyle = far('#5a5552', depth);
              gg.fillRect(cx - 1.5, y - hWall - hRoof - 10, 8, 3);
            }
            x += w + 4 + r() * 10;
          }
          if (row === 0) paintMosque(gg, night);
        }
        // the Sebilj, the wooden fountain on the square
        const sx = 404;
        const sy = 392;
        gg.fillStyle = far('#7a5233', 0.02);
        gg.fillRect(sx - 18, sy - 26, 36, 26);
        gg.fillStyle = far('#5e3d25', 0.02);
        for (let i = 0; i < 4; i++) gg.fillRect(sx - 16 + i * 9, sy - 22, 5, 16);
        gg.fillStyle = far('#4f6e58', 0.02);
        gg.beginPath();
        gg.moveTo(sx - 24, sy - 24);
        gg.quadraticCurveTo(sx - 18, sy - 50, sx, sy - 54);
        gg.quadraticCurveTo(sx + 18, sy - 50, sx + 24, sy - 24);
        gg.closePath();
        gg.fill();
        gg.fillStyle = far('#3f5a47', 0.02);
        gg.beginPath();
        gg.moveTo(sx, sy - 54);
        gg.quadraticCurveTo(sx + 18, sy - 50, sx + 24, sy - 24);
        gg.lineTo(sx + 6, sy - 24);
        gg.closePath();
        gg.fill();
        gg.fillStyle = far('#c9a24a', 0.02);
        gg.fillRect(sx - 1, sy - 62, 2, 9);
        // street lamps along the square at night
        for (const lx of [176, 470, 560, 846]) {
          gg.fillStyle = far('#3a3a3a', 0.05);
          gg.fillRect(lx - 1, 368, 2, 30);
          gg.fillStyle = night ? '#f4cf78' : far('#d9d2c2', 0.05);
          gg.beginPath();
          gg.moveTo(lx - 5, 366);
          gg.lineTo(lx + 5, 366);
          gg.lineTo(lx + 3, 358);
          gg.lineTo(lx - 3, 358);
          gg.closePath();
          gg.fill();
          gg.fillStyle = far('#3a3a3a', 0.05);
          gg.fillRect(lx - 5, 355, 10, 3);
          if (night) {
            gg.globalAlpha = 0.18;
            gg.fillStyle = '#f4cf78';
            gg.beginPath();
            gg.moveTo(lx - 4, 366);
            gg.lineTo(lx + 4, 366);
            gg.lineTo(lx + 22, 398);
            gg.lineTo(lx - 22, 398);
            gg.closePath();
            gg.fill();
            gg.globalAlpha = 1;
          }
        }
        // pigeons on a ridge in the day
        if (!night) {
          for (const [px, py] of [[455, 300], [466, 301], [612, 318], [826, 309]]) {
            gg.fillStyle = far('#8d9196', 0.1);
            gg.beginPath();
            gg.ellipse(px, py, 4, 2.6, 0, 0, TAU);
            gg.fill();
            disc(gg, px + 3.5, py - 2, 1.8, gg.fillStyle);
          }
        }
        void lit;
      }

      function paintMosque(gg, night) {
        // Gazi Husrev-beg's dome on its drum, three small portico domes
        const dx = 600;
        const dy = 296;
        const lead = far('#7d858d', 0.2);
        const leadD = far('#5f666e', 0.2);
        const stone = far('#ddd3c1', 0.2);
        gg.fillStyle = stone;
        gg.fillRect(dx - 64, dy - 6, 128, 40);
        gg.fillRect(dx - 40, dy - 22, 80, 18);
        for (let i = 0; i < 3; i++) {
          const px = dx - 44 + i * 44;
          gg.fillStyle = lead;
          gg.beginPath();
          gg.arc(px, dy - 4, 14, Math.PI, 0);
          gg.fill();
          gg.fillStyle = leadD;
          gg.beginPath();
          gg.arc(px, dy - 4, 14, Math.PI * 1.5, 0);
          gg.lineTo(px, dy - 4);
          gg.fill();
        }
        gg.fillStyle = lead;
        gg.beginPath();
        gg.arc(dx, dy - 22, 38, Math.PI, 0);
        gg.fill();
        gg.fillStyle = leadD;
        gg.beginPath();
        gg.arc(dx, dy - 22, 38, Math.PI * 1.55, 0);
        gg.lineTo(dx + 8, dy - 22);
        gg.closePath();
        gg.fill();
        gg.fillStyle = far('#c9a24a', 0.2);
        gg.fillRect(dx - 1, dy - 72, 2, 14);
        disc(gg, dx, dy - 74, 2.5, gg.fillStyle);
        // the minaret: slender stone, the šerefe balcony, a lead cone, the alem
        const mx = 700;
        const mStone = night ? '#e8e0cf' : far('#ece4d4', 0.16);
        const mShade = night ? '#cfc5b0' : far('#d3c9b6', 0.16);
        gg.fillStyle = mStone;
        gg.fillRect(mx - 8, 120, 16, 200);
        gg.fillStyle = mShade;
        gg.fillRect(mx + 2, 120, 6, 200);
        gg.fillStyle = mStone;
        gg.fillRect(mx - 12, 176, 24, 7);
        gg.fillStyle = mShade;
        gg.beginPath();
        gg.moveTo(mx - 12, 183);
        gg.lineTo(mx + 12, 183);
        gg.lineTo(mx + 8, 192);
        gg.lineTo(mx - 8, 192);
        gg.closePath();
        gg.fill();
        gg.fillStyle = far('#8f877a', 0.16);
        for (let i = 0; i < 5; i++) gg.fillRect(mx - 11 + i * 5, 170, 2, 6);
        gg.fillRect(mx - 12, 168, 24, 2);
        gg.fillStyle = far('#6f7680', 0.16);
        gg.beginPath();
        gg.moveTo(mx - 9, 122);
        gg.lineTo(mx, 74);
        gg.lineTo(mx + 9, 122);
        gg.closePath();
        gg.fill();
        gg.fillStyle = far('#59606a', 0.16);
        gg.beginPath();
        gg.moveTo(mx, 74);
        gg.lineTo(mx + 9, 122);
        gg.lineTo(mx + 2, 122);
        gg.closePath();
        gg.fill();
        gg.strokeStyle = far('#c9a24a', 0.16);
        gg.lineWidth = 1.5;
        gg.beginPath();
        gg.moveTo(mx, 74);
        gg.lineTo(mx, 64);
        gg.stroke();
        gg.beginPath();
        gg.arc(mx + 1, 60, 3.5, Math.PI * 0.4, Math.PI * 1.6);
        gg.stroke();
        // the clock tower (Sahat-kula)
        const cx = 806;
        gg.fillStyle = far('#d9cfbd', 0.18);
        gg.fillRect(cx - 13, 170, 26, 150);
        gg.fillStyle = far('#c4b9a5', 0.18);
        gg.fillRect(cx + 5, 170, 8, 150);
        gg.fillStyle = far('#5e3f33', 0.18);
        gg.beginPath();
        gg.moveTo(cx - 17, 172);
        gg.lineTo(cx, 150);
        gg.lineTo(cx + 17, 172);
        gg.closePath();
        gg.fill();
        disc(gg, cx - 1, 190, 7, night ? '#f2e3b5' : far('#f2ead8', 0.18));
        gg.strokeStyle = far('#3a3128', 0.18);
        gg.lineWidth = 1.2;
        gg.beginPath();
        gg.moveTo(cx - 1, 190);
        gg.lineTo(cx - 1, 185);
        gg.moveTo(cx - 1, 190);
        gg.lineTo(cx + 2, 191);
        gg.stroke();
      }

      // --------------------------------------------------------- the room --

      function roomColours() {
        const n = dark / 8;
        return {
          wall: mix('#d4c3a4', '#9b7a58', n),
          wallD: mix('#c4b092', '#8a6b4b', n),
          frame: mix('#efe7d6', '#d9c39d', n),
          frameD: mix('#d6cbb4', '#b89f78', n),
          frameDD: mix('#b9ad94', '#957b57', n),
          sill: mix('#a87650', '#8a5a36', n),
          sillTop: mix('#bf8b60', '#a26c42', n),
          sillD: mix('#8a5d3c', '#6d4528', n),
          drape: mix('#8e3b3b', '#6e2a2c', n),
          drapeD: mix('#7a3030', '#5a2224', n),
          lace: mix('#f4efe6', '#e2cfae', n),
          rad: mix('#ebe7df', '#c9b393', n),
          radD: mix('#d5cfc4', '#b09a7b', n),
        };
      }

      function paintRoom() {
        const gg = roomC.g;
        setBase(gg);
        gg.clearRect(X0(), Y0(), X1() - X0(), Y1() - Y0());
        const C = roomColours();
        // the wall, with a quiet stripe, and the window opening cut out of it
        gg.fillStyle = C.wall;
        gg.fillRect(X0(), Y0(), X1() - X0(), Y1() - Y0());
        gg.fillStyle = C.wallD;
        for (let x = Math.floor(X0() / 28) * 28; x < X1(); x += 28) gg.fillRect(x, Y0(), 2, Y1() - Y0());
        // the casing around the window
        gg.fillStyle = C.frameDD;
        gg.fillRect(82, 20, 860, 436);
        gg.fillStyle = C.frame;
        gg.fillRect(88, 24, 848, 428);
        gg.clearRect(GX0, GY0, GW, GH);
        // the two sashes, the mullion and the bars, with their shading
        const bar = (x, y, w, h) => {
          gg.fillStyle = C.frame;
          gg.fillRect(x, y, w, h);
          gg.fillStyle = C.frameD;
          if (w > h) gg.fillRect(x, y + h - 3, w, 3);
          else gg.fillRect(x + w - 3, y, 3, h);
        };
        bar(GX0, GY0, GW, 12);
        bar(GX0, GY1 - 12, GW, 12);
        bar(GX0, GY0, 12, GH);
        bar(GX1 - 12, GY0, 12, GH);
        bar(502, GY0, 20, GH);
        bar(GX0, 194, 392, 12);
        bar(522, 194, 392, 12);
        // putty lines where glass meets wood
        gg.strokeStyle = C.frameDD;
        gg.lineWidth = 1;
        for (const [x, y, w, h] of [[122, 58, 380, 136], [122, 206, 380, 218], [522, 58, 380, 136], [522, 206, 380, 218]]) gg.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        // brass handles
        gg.fillStyle = mix('#b08a3a', '#8e6e26', dark / 8);
        gg.fillRect(505, 276, 12, 40);
        gg.fillStyle = mix('#c9a24a', '#a8842e', dark / 8);
        gg.fillRect(507, 278, 8, 36);
        disc(gg, 511, 292, 4.5, mix('#b08a3a', '#8e6e26', dark / 8));
        gg.fillRect(509, 292, 4, 26);
        disc(gg, 511, 319, 3, gg.fillStyle);
        // the lace valance across the top
        gg.fillStyle = C.lace;
        gg.beginPath();
        gg.moveTo(70, 14);
        gg.lineTo(954, 14);
        gg.lineTo(954, 70);
        for (let x = 954; x >= 70; x -= 22) gg.arc(x - 11, 70, 11, 0, Math.PI);
        gg.closePath();
        gg.fill();
        gg.fillStyle = C.wall;
        for (let x = 81; x < 950; x += 22) {
          disc(gg, x, 70, 3, mix(C.lace, C.wallD, 0.5));
          for (let k = 0; k < 3; k++) disc(gg, x - 6 + k * 6, 54, 1.6, mix(C.lace, C.wallD, 0.4));
          disc(gg, x + 11, 40, 2.6, mix(C.lace, C.wallD, 0.4));
        }
        gg.fillStyle = mix(C.lace, C.wallD, 0.25);
        gg.fillRect(70, 14, 884, 6);
        gg.fillStyle = C.frameDD;
        gg.fillRect(60, 8, 904, 7);
        // the drapes, tied back at each side
        for (const side of [-1, 1]) {
          const x0 = side < 0 ? 34 : 990;
          gg.fillStyle = C.drape;
          gg.beginPath();
          gg.moveTo(x0, 10);
          gg.lineTo(x0 - side * 96, 10);
          gg.quadraticCurveTo(x0 - side * 60, 230, x0 - side * 36, 300);
          gg.quadraticCurveTo(x0 - side * 70, 380, x0 - side * 74, 470);
          gg.lineTo(x0, 470);
          gg.closePath();
          gg.fill();
          gg.fillStyle = C.drapeD;
          for (let k = 0; k < 3; k++) {
            const fx = x0 - side * (14 + k * 22);
            gg.beginPath();
            gg.moveTo(fx, 10);
            gg.quadraticCurveTo(fx - side * 10, 160, x0 - side * (22 + k * 5), 300);
            gg.quadraticCurveTo(fx - side * 8, 380, fx - side * 6, 470);
            gg.lineTo(fx - side * 12, 470);
            gg.quadraticCurveTo(fx - side * 14, 380, x0 - side * (18 + k * 5), 300);
            gg.quadraticCurveTo(fx - side * 4, 160, fx - side * 6, 10);
            gg.closePath();
            gg.fill();
          }
          gg.fillStyle = mix('#c9a24a', '#a8842e', dark / 8);
          rrect(gg, side < 0 ? x0 - 4 : x0 - 46, 292, 50, 14, 7);
          gg.fill();
        }
        // the sill: a deep wooden board
        gg.fillStyle = C.sillTop;
        gg.beginPath();
        gg.moveTo(70, 452);
        gg.lineTo(954, 452);
        gg.lineTo(976, 488);
        gg.lineTo(48, 488);
        gg.closePath();
        gg.fill();
        gg.fillStyle = C.sill;
        gg.fillRect(48, 488, 928, 18);
        gg.fillStyle = C.sillD;
        gg.fillRect(48, 504, 928, 4);
        gg.strokeStyle = mix(C.sillTop, C.sillD, 0.4);
        gg.lineWidth = 1;
        gg.beginPath();
        for (const y of [462, 471, 480]) {
          gg.moveTo(60 + (488 - y) * 0.2, y);
          gg.lineTo(964 - (488 - y) * 0.2, y);
        }
        gg.stroke();
        // the radiator below, under the sill
        gg.fillStyle = mix(C.wallD, '#000000', 0.12);
        gg.fillRect(196, 508, 560, 10);
        for (let x = 210; x < 740; x += 22) {
          gg.fillStyle = C.rad;
          rrect(gg, x, 522, 18, 100, 6);
          gg.fill();
          gg.fillStyle = C.radD;
          gg.fillRect(x + 12, 528, 4, 80);
        }
        gg.fillStyle = C.radD;
        gg.fillRect(206, 530, 536, 6);
        // a geranium (muškatla) in its clay pot
        paintPlant(gg);
        // the folded wool blanket with a kilim pattern
        paintBlanket(gg);
        // the saucer under the tea
        gg.fillStyle = mix('#f2eee6', '#d9c7a5', dark / 8);
        gg.beginPath();
        gg.ellipse(TEA_X, TEA_Y + 2, 40, 9, 0, 0, TAU);
        gg.fill();
        gg.fillStyle = mix('#3f6fa8', '#30547e', dark / 8);
        gg.beginPath();
        gg.ellipse(TEA_X, TEA_Y + 2, 40, 9, 0, 0, Math.PI);
        gg.ellipse(TEA_X, TEA_Y + 1, 37, 7, 0, Math.PI, 0, true);
        gg.fill();
        gg.fillStyle = mix('#e6e0d4', '#c9b593', dark / 8);
        gg.beginPath();
        gg.ellipse(TEA_X, TEA_Y, 24, 5, 0, 0, TAU);
        gg.fill();
        // the spoon on the saucer
        gg.strokeStyle = mix('#b9bec2', '#9c9a92', dark / 8);
        gg.lineWidth = 2.5;
        gg.lineCap = 'round';
        gg.beginPath();
        gg.moveTo(TEA_X + 26, TEA_Y + 4);
        gg.lineTo(TEA_X + 48, TEA_Y + 10);
        gg.stroke();
        gg.fillStyle = gg.strokeStyle;
        gg.beginPath();
        gg.ellipse(TEA_X + 22, TEA_Y + 3, 5, 3, 0.25, 0, TAU);
        gg.fill();
        // sugar cubes on the sill
        for (const [x, y] of [[TEA_X - 66, TEA_Y - 2], [TEA_X - 56, TEA_Y + 1]]) {
          gg.fillStyle = mix('#fbf9f4', '#e6d4b4', dark / 8);
          gg.fillRect(x, y - 7, 9, 8);
          gg.fillStyle = mix('#e4e0d8', '#cbb896', dark / 8);
          gg.fillRect(x + 6, y - 7, 3, 8);
        }
      }

      function paintPlant(gg) {
        const n = dark / 8;
        const px = 236;
        const py = 478;
        const leaf = mix('#4f8a3c', '#3c6a2e', n);
        const leafD = mix('#3b6e30', '#2d5426', n);
        const leafL = mix('#66a04a', '#4f8038', n);
        const r = rng(9);
        for (let i = 0; i < 16; i++) {
          const a = -Math.PI / 2 + (r() - 0.5) * 2.6;
          const len = 18 + r() * 30;
          const x = px + Math.cos(a) * len;
          const y = py - 50 + Math.sin(a) * len * 0.8;
          gg.strokeStyle = leafD;
          gg.lineWidth = 1.6;
          gg.beginPath();
          gg.moveTo(px + (r() - 0.5) * 10, py - 44);
          gg.lineTo(x, y);
          gg.stroke();
          const rr = 9 + r() * 5;
          gg.fillStyle = i % 3 ? leaf : leafL;
          gg.beginPath();
          for (let k = 0; k <= 8; k++) {
            const t = (k / 8) * TAU;
            const q = rr * (k % 2 ? 0.86 : 1);
            if (k) gg.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q * 0.85);
            else gg.moveTo(x + Math.cos(t) * q, y + Math.sin(t) * q * 0.85);
          }
          gg.fill();
          gg.strokeStyle = mix(leafD, leaf, 0.3);
          gg.lineWidth = 1.4;
          gg.beginPath();
          gg.arc(x, y, rr * 0.5, 0, TAU);
          gg.stroke();
        }
        // flower heads on long stems
        for (const [fx, fy] of [[px - 30, py - 112], [px + 22, py - 124], [px + 46, py - 96], [px - 6, py - 132]]) {
          gg.strokeStyle = leafD;
          gg.lineWidth = 1.6;
          gg.beginPath();
          gg.moveTo(px, py - 50);
          gg.quadraticCurveTo((px + fx) / 2, fy + 30, fx, fy + 4);
          gg.stroke();
          for (let k = 0; k < 9; k++) {
            const a = (k / 9) * TAU;
            disc(gg, fx + Math.cos(a) * 7, fy + Math.sin(a) * 6, 4.6, k % 2 ? mix('#d8344a', '#a82838', n) : mix('#e8505e', '#b83a46', n));
          }
          disc(gg, fx, fy, 4, mix('#f06a74', '#c04a54', n));
        }
        // the clay pot
        gg.fillStyle = mix('#b8643c', '#94492a', n);
        gg.beginPath();
        gg.moveTo(px - 30, py - 44);
        gg.lineTo(px + 30, py - 44);
        gg.lineTo(px + 22, py);
        gg.lineTo(px - 22, py);
        gg.closePath();
        gg.fill();
        gg.fillStyle = mix('#9c5030', '#7a3a20', n);
        gg.beginPath();
        gg.moveTo(px + 12, py - 44);
        gg.lineTo(px + 30, py - 44);
        gg.lineTo(px + 22, py);
        gg.lineTo(px + 8, py);
        gg.closePath();
        gg.fill();
        gg.fillStyle = mix('#c87650', '#a2583a', n);
        gg.fillRect(px - 34, py - 52, 68, 10);
        gg.fillStyle = mix('#a85a36', '#844222', n);
        gg.fillRect(px + 14, py - 52, 20, 10);
        gg.fillStyle = mix('#9a7a5a', '#7a5a3a', n);
        gg.beginPath();
        gg.ellipse(px, py + 1, 30, 4, 0, 0, TAU);
        gg.fill();
      }

      function paintBlanket(gg) {
        const n = dark / 8;
        const x = 792;
        const red = mix('#a8322d', '#842420', n);
        const cream = mix('#efe2c6', '#cdb48a', n);
        const black = mix('#2b2522', '#211a17', n);
        const ochre = mix('#d29a3a', '#a8762a', n);
        for (let k = 0; k < 3; k++) {
          const y = 484 - k * 15;
          const xs = x + k * 3;
          gg.fillStyle = k % 2 ? cream : red;
          rrect(gg, xs, y - 15, 150 - k * 6, 16, 7);
          gg.fill();
          gg.fillStyle = k % 2 ? red : cream;
          gg.fillRect(xs + 8, y - 9, 134 - k * 6, 4);
          // the kilim's little diamonds
          gg.fillStyle = k % 2 ? black : ochre;
          for (let d = xs + 16; d < xs + 136 - k * 6; d += 16) {
            gg.beginPath();
            gg.moveTo(d, y - 13);
            gg.lineTo(d + 5, y - 8);
            gg.lineTo(d, y - 3);
            gg.lineTo(d - 5, y - 8);
            gg.closePath();
            gg.fill();
          }
        }
        // the fringe
        gg.strokeStyle = cream;
        gg.lineWidth = 1.4;
        gg.beginPath();
        for (let y = 456; y < 484; y += 3) {
          gg.moveTo(x + 150, y);
          gg.lineTo(x + 157, y + 1);
        }
        gg.stroke();
      }

      // --------------------------------------------------------- the glass --

      function paintDrop() {
        const [, hor] = skyColours();
        const c = canvas(64, 64);
        const gg = c.getContext('2d');
        // a drop shows the sky upside down: light below, a dark rim above
        disc(gg, 32, 32, 30, mix(hor, '#1a2230', 0.55));
        disc(gg, 32, 35, 26.5, mix(hor, '#ffffff', 0.35));
        disc(gg, 32, 40, 17, mix(hor, '#ffffff', 0.55));
        gg.fillStyle = '#ffffff';
        gg.beginPath();
        gg.ellipse(23, 21, 6, 4, -0.5, 0, TAU);
        gg.fill();
        return c;
      }

      function paintDot() {
        const [, hor] = skyColours();
        const c = canvas(16, 16);
        const gg = c.getContext('2d');
        disc(gg, 8, 8, 7.5, mix(hor, '#1a2230', 0.45));
        disc(gg, 8, 9, 5.2, mix(hor, '#ffffff', dark >= 5 ? 0.12 : 0.3));
        return c;
      }

      function paintFogTile() {
        const z = Math.max(1, Math.round(64 * s * dpr));
        const c = canvas(z, z);
        const gg = c.getContext('2d');
        gg.scale(z / 64, z / 64);
        const n = dark / 8;
        gg.fillStyle = mix('#dfe5e8', '#5f6577', n);
        gg.fillRect(0, 0, 64, 64);
        const r = rng(77);
        for (let i = 0; i < 70; i++) {
          gg.fillStyle = r() < 0.5 ? mix('#f2f5f6', '#767c8e', n) : mix('#cfd6da', '#545a6b', n);
          const x = r() * 64;
          const y = r() * 64;
          const q = 0.6 + r() * 1.2;
          gg.fillRect(x, y, q, q);
        }
        return c;
      }

      function paintCtrl() {
        ctrlC = canvas(232 * s * dpr, 46 * s * dpr);
        const gg = ctrlC.getContext('2d');
        gg.scale(s * dpr, s * dpr);
        gg.fillStyle = '#5a4030';
        rrect(gg, 0, 0, 232, 46, 23);
        gg.fill();
        gg.font = `600 14px ${FONT}`;
        gg.textAlign = 'center';
        gg.textBaseline = 'middle';
        for (let i = 0; i < 3; i++) {
          const x = 4 + i * 75;
          if (i === strength) {
            gg.fillStyle = '#f4ead2';
            rrect(gg, x, 4, 74, 38, 19);
            gg.fill();
          }
          gg.fillStyle = i === strength ? '#3b2d1f' : '#e9dcc0';
          gg.fillText(STRENGTH[i].name, x + 37, 24);
        }
      }

      function traceStroke(gg, p) {
        if (p.length < 2) return;
        gg.lineWidth = 24;
        gg.beginPath();
        gg.moveTo(p[0], p[1]);
        if (p.length === 2) gg.lineTo(p[0] + 0.1, p[1]);
        for (let i = 2; i < p.length; i += 2) gg.lineTo(p[i], p[i + 1]);
        gg.stroke();
      }

      // ------------------------------------------------------- the drops --

      const drops = Array.from({ length: MAX_DROPS }, () => ({ on: false, x: 0, y: 0, r: 0, mom: 0, trail: 0, wob: 0 }));
      const streaks = Array.from({ length: MAX_STREAKS }, (_, i) => ({ x: GX0 + Math.random() * (GW + 100), y: GY0 + Math.random() * GH, v: 0.7 + Math.random() * 0.6, near: i % 3 === 0 }));
      const ledge = Array.from({ length: 12 }, () => ({ on: false, x: 0, life: 0 }));

      function smallDrop(x, y, r) {
        dropsC.g.drawImage(r > 2.4 ? dropArt : dotArt, x - r, y - r, r * 2, r * 2);
      }
      function spawnDrop() {
        for (const d of drops) {
          if (d.on) continue;
          d.on = true;
          d.r = 2.6 + Math.pow(Math.random(), 2.4) * 7.5;
          d.x = GX0 + 14 + Math.random() * (GW - 28);
          d.y = GY0 + 10 + Math.random() * (GH * 0.75);
          d.mom = 0;
          d.trail = 0;
          d.wob = Math.random() * TAU;
          return;
        }
      }

      function updateDrops(dt) {
        const st = STRENGTH[strength];
        const gg = dropsC.g;
        // new small drops land on the glass; old ones slowly dry
        const nSmall = st.small * dt * 30 * (0.5 + Math.random());
        for (let i = 0; i < nSmall; i++) smallDrop(GX0 + Math.random() * GW, GY0 + Math.random() * GH, 0.7 + Math.random() * 2.2);
        dryClock -= dt;
        if (dryClock <= 0) {
          dryClock = 1.5;
          gg.save();
          gg.globalCompositeOperation = 'destination-out';
          gg.globalAlpha = 0.1;
          gg.fillStyle = '#000';
          gg.fillRect(GX0, GY0, GW, GH);
          gg.restore();
        }
        if (Math.random() < st.spawn * dt) spawnDrop();
        // big drops: stuck until heavy enough, then sliding in fits and starts
        for (const d of drops) {
          if (!d.on) continue;
          if (d.r > 4.2 && Math.random() < (d.r / 10) * dt * 1.6) d.mom += Math.random() * (d.r / 10) * 3.2;
          d.mom *= Math.exp(-dt * (d.r > 7 ? 0.6 : 1.6));
          if (d.mom > 0.05) {
            const dy = d.mom * 42 * dt;
            d.y += dy;
            d.x += Math.sin(d.y * 0.08 + d.wob) * 0.25 + st.slant * dy * 0.15;
            d.trail += dy;
            d.r -= dy * 0.006;
            // it clears the small drops in its path and leaves a few behind
            gg.save();
            gg.globalCompositeOperation = 'destination-out';
            gg.beginPath();
            gg.arc(d.x, d.y - d.r * 0.4, d.r * 0.85, 0, TAU);
            gg.fill();
            gg.restore();
            if (d.trail > d.r * 1.4) {
              d.trail = 0;
              if (Math.random() < 0.7) smallDrop(d.x + (Math.random() - 0.5) * d.r * 0.4, d.y - d.r * 1.6, d.r * (0.18 + Math.random() * 0.12));
            }
          }
          if (d.r < 1.4 || d.y - d.r > GY1) d.on = false;
        }
        // drops that touch merge: the bigger one swallows the smaller
        for (let i = 0; i < MAX_DROPS; i++) {
          const a = drops[i];
          if (!a.on) continue;
          for (let j = i + 1; j < MAX_DROPS; j++) {
            const b = drops[j];
            if (!b.on) continue;
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const rr = (a.r + b.r) * 0.62;
            if (dx * dx + dy * dy > rr * rr) continue;
            const [big, small] = a.r >= b.r ? [a, b] : [b, a];
            big.r = Math.min(13, Math.sqrt(big.r * big.r + small.r * small.r * 0.85));
            big.mom += small.mom * 0.5 + 0.4;
            small.on = false;
          }
        }
      }

      // ------------------------------------------------------- the cat --

      const cat = { on: false, x: 0, dir: 1, mode: 'walk', time: 0, ph: 0, look: 0, sat: false, blink: 0 };
      let catClock = 40 + Math.random() * 70;
      function startCat() {
        cat.on = true;
        cat.dir = Math.random() < 0.5 ? 1 : -1;
        cat.x = cat.dir > 0 ? GX0 - 50 : GX1 + 50;
        cat.mode = 'walk';
        cat.sat = false;
        cat.ph = 0;
        cat.stopAt = GX0 + 200 + Math.random() * (GW - 400);
      }
      function updateCat(dt) {
        if (!cat.on) {
          catClock -= dt;
          if (catClock <= 0) {
            catClock = 180 + Math.random() * 200;
            startCat();
          }
          return;
        }
        cat.blink = Math.max(0, cat.blink - dt);
        if (cat.mode === 'walk') {
          cat.x += cat.dir * 42 * dt;
          cat.ph += dt * 7;
          if (!cat.sat && Math.abs(cat.x - cat.stopAt) < 3) {
            cat.mode = 'sit';
            cat.sat = true;
            cat.time = 7 + Math.random() * 6;
          }
          if (cat.x < GX0 - 70 || cat.x > GX1 + 70) cat.on = false;
        } else {
          cat.time -= dt;
          if (Math.random() < dt * 0.4) cat.blink = 0.18;
          if (cat.time <= 0) cat.mode = 'walk';
        }
      }
      function drawCat() {
        const n = dark / 8;
        const fur = mix('#5a5860', '#34323a', n);
        const furD = mix('#3c3a41', '#24222a', n);
        const furL = mix('#f1efe8', '#a8a49a', n);
        const y = LEDGE_Y - 4;
        g.save();
        g.translate(cat.x, y);
        g.scale(1.45, 1.45);
        if (cat.mode === 'sit') {
          // sitting, facing the window, tail curled round
          g.fillStyle = fur;
          g.beginPath();
          g.ellipse(0, -18, 15, 19, 0, 0, TAU);
          g.fill();
          g.fillStyle = furL;
          g.beginPath();
          g.ellipse(0, -14, 8, 13, 0, 0, TAU);
          g.fill();
          g.strokeStyle = fur;
          g.lineWidth = 5;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(12, -4);
          g.quadraticCurveTo(28, 0, 22 + Math.sin(performance.now() / 600) * 4, -16);
          g.stroke();
          g.fillStyle = fur;
          disc(g, 0, -42, 13, fur);
          for (const sx of [-1, 1]) {
            g.beginPath();
            g.moveTo(sx * 12, -46);
            g.lineTo(sx * 10, -60);
            g.lineTo(sx * 3, -52);
            g.closePath();
            g.fill();
          }
          g.fillStyle = furD;
          g.fillRect(-1.5, -55, 3, 6);
          g.fillRect(-7, -54, 2, 5);
          g.fillRect(5, -54, 2, 5);
          // a white muzzle and white front paws
          g.fillStyle = furL;
          g.beginPath();
          g.ellipse(0, -36.5, 7, 4.6, 0, 0, TAU);
          g.fill();
          g.beginPath();
          g.ellipse(-5, -1.5, 4.5, 2.6, 0, 0, TAU);
          g.ellipse(5, -1.5, 4.5, 2.6, 0, 0, TAU);
          g.fill();
          // eyes, a nose, whiskers
          if (cat.blink > 0) {
            g.fillStyle = '#2a2420';
            g.fillRect(-7, -43, 5, 1.5);
            g.fillRect(2, -43, 5, 1.5);
          } else {
            disc(g, -4.5, -43, 3, mix('#c9d25a', '#a8b040', n));
            disc(g, 4.5, -43, 3, mix('#c9d25a', '#a8b040', n));
            g.fillStyle = '#1e1a16';
            g.fillRect(-5.2, -45.5, 1.4, 5);
            g.fillRect(3.8, -45.5, 1.4, 5);
          }
          g.fillStyle = mix('#d07a7a', '#8a5050', n);
          g.beginPath();
          g.moveTo(-2, -37);
          g.lineTo(2, -37);
          g.lineTo(0, -35);
          g.closePath();
          g.fill();
          g.strokeStyle = mix('#d8d4cc', '#8a867e', n);
          g.lineWidth = 0.8;
          g.beginPath();
          g.moveTo(-4, -35);
          g.lineTo(-14, -37);
          g.moveTo(-4, -34);
          g.lineTo(-14, -33);
          g.moveTo(4, -35);
          g.lineTo(14, -37);
          g.moveTo(4, -34);
          g.lineTo(14, -33);
          g.stroke();
        } else {
          // walking, side on
          g.scale(cat.dir, 1);
          const step = Math.sin(cat.ph);
          g.strokeStyle = furD;
          g.lineWidth = 4;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(-12, -16);
          g.lineTo(-12 + step * 5, 0);
          g.moveTo(12, -16);
          g.lineTo(12 - step * 5, 0);
          g.stroke();
          g.strokeStyle = fur;
          g.beginPath();
          g.moveTo(-9, -16);
          g.lineTo(-9 - step * 5, 0);
          g.moveTo(15, -16);
          g.lineTo(15 + step * 5, 0);
          g.stroke();
          g.lineWidth = 5;
          g.beginPath();
          g.moveTo(-18, -20);
          g.quadraticCurveTo(-34, -24, -36, -42 + Math.sin(cat.ph * 0.5) * 3);
          g.stroke();
          g.fillStyle = fur;
          g.beginPath();
          g.ellipse(0, -21, 20, 9, 0, 0, TAU);
          g.fill();
          g.fillStyle = furD;
          for (let k = -10; k <= 10; k += 7) g.fillRect(k, -29, 3, 7);
          disc(g, 20, -30, 10, fur);
          g.beginPath();
          g.moveTo(14, -36);
          g.lineTo(16, -46);
          g.lineTo(21, -38);
          g.closePath();
          g.fill();
          g.beginPath();
          g.moveTo(22, -38);
          g.lineTo(27, -46);
          g.lineTo(28, -35);
          g.closePath();
          g.fill();
          g.fillStyle = furL;
          g.beginPath();
          g.ellipse(25, -26, 5, 4, 0, 0, TAU);
          g.fill();
          g.beginPath();
          g.ellipse(8, -16, 9, 4, 0, 0, TAU);
          g.fill();
          disc(g, 24, -32, 2, mix('#c9d25a', '#a8b040', n));
          g.fillStyle = '#1e1a16';
          g.fillRect(23.6, -33.6, 1, 3.2);
        }
        g.restore();
      }

      // -------------------------------------------------------- the tea --

      let sip = 0; // 0..1 while lifted to sip
      let pour = 0; // 0..1 while the pot fills the glass
      const steam = Array.from({ length: 5 }, (_, i) => ({ ph: i / 5, x: (i - 2) * 5 }));
      let puff = 0;
      const hot = () => clamp(1 - (nowMs() - teaAt) / (25 * 60e3), 0, 1);

      function teaPath(gg, x, y) {
        // a tulip glass: narrow waist, round belly, flared lip
        gg.beginPath();
        gg.moveTo(x - 15, y - 62);
        gg.quadraticCurveTo(x - 9, y - 44, x - 13, y - 26);
        gg.quadraticCurveTo(x - 18, y - 8, x - 10, y);
        gg.lineTo(x + 10, y);
        gg.quadraticCurveTo(x + 18, y - 8, x + 13, y - 26);
        gg.quadraticCurveTo(x + 9, y - 44, x + 15, y - 62);
        gg.closePath();
      }
      function drawTea(dt) {
        const n = dark / 8;
        const lift = Math.sin(Math.min(1, sip) * Math.PI);
        const x = TEA_X - lift * 8;
        const y = TEA_Y - 2 - lift * 26;
        g.save();
        if (lift) {
          g.translate(x, y);
          g.rotate(-lift * 0.25);
          g.translate(-x, -y);
        }
        // the glass and the tea inside it
        teaPath(g, x, y);
        g.fillStyle = mix('#e9eef0', '#c9bda4', n);
        g.globalAlpha = 0.55;
        g.fill();
        g.globalAlpha = 1;
        g.save();
        teaPath(g, x, y);
        g.clip();
        const level = y - 2 - tea * 52;
        g.fillStyle = mix('#b5541c', '#8a3a12', n);
        g.fillRect(x - 20, level, 40, y - level + 2);
        g.fillStyle = mix('#cf7a36', '#a05522', n);
        g.fillRect(x - 20, level, 40, 3);
        g.fillStyle = mix('#ffffff', '#e8d8b8', n);
        g.globalAlpha = 0.6;
        g.fillRect(x - 10, y - 56, 3, 46);
        g.globalAlpha = 1;
        g.restore();
        teaPath(g, x, y);
        g.strokeStyle = mix('#c6ced2', '#a89a80', n);
        g.lineWidth = 1.5;
        g.stroke();
        g.restore();
        // steam: soft flat curls rising while it's hot
        const h = hot() * (tea > 0.02 ? 1 : 0);
        puff = Math.max(0, puff - dt * 0.8);
        if (h > 0.05 || puff > 0) {
          g.strokeStyle = mix('#ffffff', '#f0e6d2', n);
          g.lineCap = 'round';
          for (const st of steam) {
            st.ph += dt * (0.22 + puff * 0.3);
            if (st.ph > 1) st.ph -= 1;
            const k = st.ph;
            const sy = y - 66 - k * (60 + puff * 40);
            const sx = x + st.x + Math.sin(k * 6 + st.x) * (6 + k * 10);
            g.globalAlpha = Math.min(0.5, (h * 0.5 + puff * 0.5)) * (1 - k) * Math.min(1, k * 5);
            g.lineWidth = 4 + k * 6 + puff * 4;
            g.beginPath();
            g.moveTo(sx, sy + 12);
            g.quadraticCurveTo(sx + Math.sin(k * 9) * 8, sy + 6, sx, sy);
            g.stroke();
          }
          g.globalAlpha = 1;
        }
      }
      function drawPot() {
        // the teapot comes from the right, tips, pours, and goes
        const n = dark / 8;
        const k = pour;
        const inX = k < 0.2 ? k / 0.2 : k > 0.8 ? (1 - k) / 0.2 : 1;
        const tilt = k < 0.25 ? 0 : k > 0.75 ? 0 : Math.sin(((k - 0.25) / 0.5) * Math.PI) * 0.7;
        const px = TEA_X + 60 + (1 - inX) * 300;
        const py = TEA_Y - 100;
        g.save();
        g.translate(px, py);
        g.rotate(-tilt);
        g.fillStyle = mix('#f2ece0', '#cdb894', n);
        g.beginPath();
        g.ellipse(0, 0, 30, 24, 0, 0, TAU);
        g.fill();
        g.fillStyle = mix('#2f5f96', '#244a74', n);
        g.fillRect(-30, -4, 60, 7);
        g.fillStyle = mix('#f2ece0', '#cdb894', n);
        g.beginPath();
        g.moveTo(-24, 4);
        g.quadraticCurveTo(-40, 0, -48, -16);
        g.lineTo(-44, -18);
        g.quadraticCurveTo(-36, -6, -20, -6);
        g.closePath();
        g.fill();
        g.strokeStyle = mix('#2f5f96', '#244a74', n);
        g.lineWidth = 4;
        g.beginPath();
        g.arc(28, 0, 12, -1.2, 1.2);
        g.stroke();
        g.fillStyle = mix('#2f5f96', '#244a74', n);
        g.beginPath();
        g.ellipse(0, -24, 12, 4, 0, 0, TAU);
        g.fill();
        disc(g, 0, -29, 3.5, g.fillStyle);
        g.restore();
        if (tilt > 0.35) {
          // the stream from the spout into the glass
          const c = Math.cos(-tilt);
          const sn = Math.sin(-tilt);
          const sx = px + c * -46 - sn * -17;
          const sy = py + sn * -46 + c * -17;
          g.strokeStyle = mix('#b5541c', '#8a3a12', n);
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(sx, sy);
          g.quadraticCurveTo(sx - 6, sy + 20, TEA_X + 2, TEA_Y - 20);
          g.stroke();
        }
      }

      function sipTea() {
        if (sip > 0 || pour > 0) return;
        if (tea <= 0.02) {
          pour = 0.001;
          audio.hiss({ freq: 900, to: 2200, dur: 1.4, vol: 0.05, q: 2, when: 0.5 });
          return;
        }
        sip = 0.001;
        puff = 1;
        audio.hiss({ freq: 700, to: 2600, dur: 0.32, vol: 0.05, q: 1.6, when: 0.25 });
        audio.tone(180, { to: 120, dur: 0.12, vol: 0.05, when: 0.6, type: 'sine' });
      }

      // ---------------------------------------------------- the weather --

      let flash = 0;
      let bolt = null;
      let thunderClock = 20 + Math.random() * 30;
      let tickClock = 0;
      let dripClock = 2;
      let bedClock = 0;
      let dryClock = 1.5;

      function thunder(near) {
        const delay = near ? 0.6 + Math.random() * 1.2 : 1.5 + Math.random() * 2.5;
        const v = near ? 0.32 : 0.2;
        audio.hiss({ type: 'lowpass', freq: 160, dur: 3.6, vol: v, attack: 0.35, when: delay, q: 0.7 });
        audio.hiss({ type: 'lowpass', freq: 110, dur: 4.4, vol: v * 0.7, attack: 0.6, when: delay + 0.7, q: 0.7 });
        audio.hiss({ type: 'lowpass', freq: 240, dur: 2.2, vol: v * 0.45, attack: 0.2, when: delay + 1.6, q: 0.7 });
      }
      function lightning() {
        flash = 1;
        const x0 = GX0 + 120 + Math.random() * (GW - 240);
        const pts = [x0, GY0];
        let x = x0;
        for (let y = GY0 + 20; y < 230; y += 14 + Math.random() * 12) {
          x += (Math.random() - 0.5) * 26;
          pts.push(x, y);
        }
        bolt = pts;
        thunder(true);
      }

      // ------------------------------------------------------- the frame --

      let t = 0;
      let raf = 0;
      let lastDraw = 0;
      let lastNow = 0;
      let slow = 0;
      let saveClock = 0;
      let fogClock = 0;
      let drawing = null;
      let wipeSpeed = 0;
      let hint = null;
      let perfSum = 0;
      let perfN = 0;
      let perfMax = 0;

      function frame(dt) {
        const t0 = performance.now();
        t += dt;
        slow += dt;
        saveClock += dt;
        if (slow > 5) {
          slow = 0;
          const was = paintedKey;
          repaint(false);
          if (was !== paintedKey) fogTile = paintFogTile();
        }
        if (saveClock > 10) {
          saveClock = 0;
          save();
        }
        const st = STRENGTH[strength];

        // outside: the town, painted once; the glass area only
        const sx = GX0 * s * dpr + ox * dpr;
        const sy = GY0 * s * dpr + oy * dpr;
        const sw = GW * s * dpr;
        const sh = GH * s * dpr;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(outC.c, sx, sy, sw, sh, sx, sy, sw, sh);
        setBase(g);

        // lightning: a flat pale sky for a moment and a crisp bolt
        if (flash > 0) {
          g.globalAlpha = flash * 0.45;
          g.fillStyle = '#e8edf4';
          g.fillRect(GX0, GY0, GW, 230 - GY0);
          g.globalAlpha = Math.min(1, flash * 1.6);
          if (bolt) {
            g.strokeStyle = '#f6f8fb';
            g.lineWidth = 2.5;
            g.lineJoin = 'miter';
            g.beginPath();
            g.moveTo(bolt[0], bolt[1]);
            for (let i = 2; i < bolt.length; i += 2) g.lineTo(bolt[i], bolt[i + 1]);
            g.stroke();
          }
          g.globalAlpha = 1;
          flash = Math.max(0, flash - dt * (flash > 0.5 ? 6 : 2.2));
          if (flash < 0.4 && flash > 0.3 && Math.random() < 0.3) flash = 0.8;
        }

        // the rain falling outside, in two depths
        const n = st.streaks;
        const slant = st.slant + Math.sin(t * 0.3) * st.slant * 0.3;
        const rc = mix('#c9d3dc', '#6d7486', dark / 8);
        for (let pass = 0; pass < 2; pass++) {
          g.strokeStyle = pass ? mix(rc, '#ffffff', 0.25) : rc;
          g.lineWidth = pass ? 1.4 : 1;
          g.globalAlpha = pass ? 0.55 : 0.4;
          g.beginPath();
          for (let i = 0; i < n; i++) {
            const p = streaks[i];
            if (p.near !== !!pass) continue;
            const v = (pass ? 760 : 520) * p.v;
            p.y += v * dt;
            p.x -= v * slant * dt;
            if (p.y > (pass ? GY1 : LEDGE_Y)) {
              if (pass && Math.random() < 0.35) {
                for (const q of ledge) {
                  if (q.on) continue;
                  q.on = true;
                  q.x = p.x;
                  q.life = 0.2;
                  break;
                }
              }
              p.y = GY0 - Math.random() * 40;
              p.x = GX0 + Math.random() * (GW + 140);
            }
            const len = pass ? 18 : 10;
            g.moveTo(p.x, p.y);
            g.lineTo(p.x + len * slant, p.y - len);
          }
          g.stroke();
        }
        g.globalAlpha = 1;
        // splashes on the ledge outside
        g.fillStyle = mix('#dde4ea', '#7a8294', dark / 8);
        for (const q of ledge) {
          if (!q.on) continue;
          q.life -= dt;
          if (q.life <= 0) {
            q.on = false;
            continue;
          }
          const k = 1 - q.life / 0.2;
          g.fillRect(q.x - 4 - k * 3, LEDGE_Y - 2 - k * 4, 2, 2);
          g.fillRect(q.x + 3 + k * 3, LEDGE_Y - 2 - k * 4, 2, 2);
        }

        // the cat on the ledge, if it's passing
        updateCat(dt);
        if (cat.on) drawCat();

        // the drops on the glass
        updateDrops(dt);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(dropsC.c, sx, sy);
        setBase(g);
        for (const d of drops) {
          if (!d.on) continue;
          const stretch = 1 + Math.min(0.5, d.mom * 0.35);
          const w = d.r * 2;
          const h = d.r * 2 * stretch;
          g.drawImage(dropArt, d.x - d.r, d.y - h + d.r, w, h);
        }

        // the fog inside: it creeps back over what was drawn
        fogClock -= dt;
        if (fogClock <= 0) {
          fogClock = 1.5;
          const fg = fogC.g;
          fg.save();
          fg.setTransform(1, 0, 0, 1, 0, 0);
          fg.globalAlpha = 1 - Math.pow(0.03, 1.5 / FOG_BACK_S);
          fg.fillStyle = fg.createPattern(fogTile, 'repeat');
          fg.fillRect(0, 0, fogC.c.width, fogC.c.height);
          fg.restore();
          fog = Math.min(1, fog + 1.5 / 180);
          const now = nowMs();
          if (strokes.length && now - strokes[0].t > FOG_BACK_S * 1000) {
            strokes = strokes.filter((k) => now - k.t < FOG_BACK_S * 1000);
            dirty = true;
          }
        }
        if (fog > 0.01) {
          g.setTransform(1, 0, 0, 1, 0, 0);
          const ch = fogC.c.height;
          const cw = fogC.c.width;
          for (let b = 0; b < FOG_BANDS.length; b++) {
            const y0 = Math.round((b * ch) / FOG_BANDS.length);
            const y1 = Math.round(((b + 1) * ch) / FOG_BANDS.length);
            g.globalAlpha = Math.min(0.92, fog * FOG_BANDS[b] * (1 + (dark / 8) * 0.1));
            g.drawImage(fogC.c, 0, y0, cw, y1 - y0, sx, sy + y0, cw, y1 - y0);
          }
          g.globalAlpha = 1;
          setBase(g);
        }

        // the room, painted once
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(roomC.c, 0, 0);
        setBase(g);

        // the tea, its steam, and the pot when it comes
        if (sip > 0) {
          sip += dt / 1.2;
          if (sip >= 0.5 && sip - dt / 1.2 < 0.5) {
            tea = Math.max(0, tea - 0.2);
            dirty = true;
          }
          if (sip >= 1) {
            sip = 0;
            audio.tone(2600, { dur: 0.25, vol: 0.03 });
            audio.tone(3900, { dur: 0.15, vol: 0.012 });
          }
        }
        if (pour > 0) {
          pour += dt / 3;
          if (pour > 0.3 && pour < 0.72) tea = Math.min(1, tea + dt / 1.2);
          if (pour >= 1) {
            pour = 0;
            tea = 1;
            teaAt = nowMs();
            puff = 1;
            dirty = true;
          }
        }
        drawTea(dt);
        if (pour > 0) drawPot();

        // the switch: drizzle, rain, storm
        g.drawImage(ctrlC, 772, 546, 232, 46);
        if (hint && t < hint.until) {
          const a = Math.min(1, hint.until - t, (t - hint.from) * 2);
          if (a > 0) {
            g.globalAlpha = a;
            g.font = `600 14px ${FONT}`;
            const w = g.measureText(hint.text).width + 24;
            g.fillStyle = '#fbf5e6';
            rrect(g, 512 - w / 2, 318, w, 30, 15);
            g.fill();
            g.fillStyle = '#3b2d1f';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(hint.text, 512, 333.5);
            g.globalAlpha = 1;
          }
        }

        // weather sounds and events
        thunderClock -= dt;
        if (thunderClock <= 0) {
          if (strength === 2) {
            thunderClock = 25 + Math.random() * 45;
            lightning();
          } else if (strength === 1) {
            thunderClock = 150 + Math.random() * 250;
            thunder(false);
          } else thunderClock = 60;
        }
        wipeSpeed = Math.max(0, wipeSpeed - dt * 4);
        bedClock -= dt;
        if (bedClock <= 0) {
          bedClock = 0.15;
          audio.setBed(st.rain, 2800 + strength * 1500, st.wind, Math.min(1, wipeSpeed));
        }
        if (!audio.muted() && audio.hasBed()) {
          tickClock -= dt;
          if (tickClock <= 0) {
            tickClock = (0.3 + Math.random()) / st.tick;
            audio.hiss({ freq: 2500 + Math.random() * 3500, q: 2.5, dur: 0.03, vol: 0.02 + Math.random() * 0.03, pan: Math.random() * 1.6 - 0.8 });
          }
          dripClock -= dt;
          if (dripClock <= 0) {
            dripClock = 0.8 + Math.random() * 3;
            const f = 900 + Math.random() * 900;
            audio.tone(f, { to: f * 0.55, dur: 0.09, vol: 0.03, pan: Math.random() < 0.5 ? -0.7 : 0.7 });
          }
        }

        const ms = performance.now() - t0;
        perfSum += ms;
        perfN++;
        if (ms > perfMax) perfMax = ms;
      }

      function loop(now) {
        raf = requestAnimationFrame(loop);
        if (now - lastDraw < FRAME_MS) return;
        const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 30;
        lastDraw = now;
        lastNow = now;
        if (built) frame(dt);
      }
      function start() {
        if (raf || !built) return;
        repaint(false);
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
        if (!dirty && !strokes.length) return;
        dirty = false;
        store.set('state', { strength, tea, teaAt, fog, at: nowMs(), strokes });
      }

      // ----------------------------------------------------------- input --

      function toBase(e) {
        const r = el.getBoundingClientRect();
        return [(e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / s];
      }
      const onGlass = (x, y) => x > GX0 && x < GX1 && y > GY0 && y < GY1;

      function onDown(e) {
        if (!built) return;
        const [x, y] = toBase(e);
        audio.startBed();
        // the switch
        if (y > 546 && y < 592 && x > 772 && x < 1004) {
          const i = clamp(Math.floor((x - 776) / 75), 0, 2);
          if (i !== strength) {
            strength = i;
            paintCtrl();
            repaint(true);
            dirty = true;
            thunderClock = strength === 2 ? 4 + Math.random() * 6 : thunderClock;
          }
          audio.tone(520 + i * 120, { dur: 0.1, vol: 0.05, type: 'triangle' });
          return;
        }
        // the tea
        if (Math.abs(x - TEA_X) < 34 && y > TEA_Y - 80 && y < TEA_Y + 16) {
          sipTea();
          return;
        }
        // the cat through the glass
        if (cat.on && Math.abs(x - cat.x) < 48 && y > LEDGE_Y - 96 && y < LEDGE_Y + 4) {
          audio.meow(clamp((cat.x - 512) / 512, -0.8, 0.8));
          if (cat.mode === 'walk') {
            cat.mode = 'sit';
            cat.time = 5 + Math.random() * 4;
          } else cat.time = Math.max(cat.time, 3);
          cat.blink = 0.2;
          return;
        }
        if (onGlass(x, y) && !drawing) {
          drawing = { id: e.pointerId, k: { t: nowMs(), p: [Math.round(x), Math.round(y)] }, x, y };
          strokes.push(drawing.k);
          wipe(x, y, x, y);
          ctx.setBusy(true);
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            /* fine without */
          }
        }
      }
      function wipe(x0, y0, x1, y1) {
        const fg = fogC.g;
        fg.save();
        fg.globalCompositeOperation = 'destination-out';
        fg.lineCap = 'round';
        fg.lineJoin = 'round';
        fg.lineWidth = 24;
        fg.beginPath();
        fg.moveTo(x0, y0);
        fg.lineTo(x1 + (x0 === x1 && y0 === y1 ? 0.1 : 0), y1);
        fg.stroke();
        fg.restore();
      }
      function onMove(e) {
        if (!drawing || e.pointerId !== drawing.id) return;
        const [x, y] = toBase(e);
        const cx = clamp(x, GX0, GX1);
        const cy = clamp(y, GY0, GY1);
        const d = Math.hypot(cx - drawing.x, cy - drawing.y);
        if (d < 3) return;
        wipe(drawing.x, drawing.y, cx, cy);
        wipeSpeed = Math.min(1.2, wipeSpeed + d / 60);
        drawing.x = cx;
        drawing.y = cy;
        if (drawing.k.p.length < 600) drawing.k.p.push(Math.round(cx), Math.round(cy));
      }
      function onUp(e) {
        if (!drawing || e.pointerId !== drawing.id) return;
        drawing = null;
        ctx.setBusy(false);
        let total = 0;
        for (const k of strokes) total += k.p.length;
        while (total > 3000 && strokes.length > 1) total -= strokes.shift().p.length;
        dirty = true;
        save();
      }
      function onVisibility() {
        if (document.hidden) stop();
        else start();
      }
      const offSound =
        typeof ctx.sound.onChange === 'function'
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

      const hints = store.get('hints', 0);
      if (!Number.isFinite(hints) || hints < 3) {
        hint = { text: 'Crtaj po zamagljenom staklu. Dodirni čaj da srkneš.', from: 3, until: 11 };
        store.set('hints', (Number.isFinite(hints) ? hints : 0) + 1);
      }

      const T = window.__nnCalmTest;
      if (T) {
        T.rain = {
          state: () => ({ strength, tea, fog, strokes: strokes.length, cat: cat.on, catMode: cat.mode, drops: drops.filter((d) => d.on).length }),
          tea: () => ({ x: TEA_X * s + ox, y: (TEA_Y - 30) * s + oy }),
          control: (i) => ({ x: (776 + i * 75 + 37) * s + ox, y: 569 * s + oy }),
          glass: (bx, by) => ({ x: bx * s + ox, y: by * s + oy }),
          cat: () => {
            startCat();
            cat.x = cat.stopAt - cat.dir * 60;
            return { x: cat.stopAt * s + ox, y: (LEDGE_Y - 30) * s + oy };
          },
          fogNow: () => {
            fog = 1;
          },
          lightning,
          perf: () => ({ avg: perfN ? perfSum / perfN : 0, max: perfMax, n: perfN }),
          resetPerf: () => {
            perfSum = 0;
            perfN = 0;
            perfMax = 0;
          },
          step: (k, dt = 1 / 30) => {
            for (let i = 0; i < k; i++) if (built) frame(dt);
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
        if (T && T.rain) delete T.rain;
        built = false;
      };
    },
  });
})();

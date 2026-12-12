/*
 * Sand: a tray of fine sand. Drag a finger (or a few) through it and it
 * leaves a groove with a shaded wall and a little ridge pushed up along each
 * side; a tap leaves a dimple. A moment after the last finger lifts, the
 * sand slowly settles flat again.
 *
 * Built for the Pi's slow screen: the sand is a small height grid (one cell
 * per 3 or so screen pixels) drawn into a small canvas that CSS scales up to
 * fill the tray; the tray's wooden frame and the table round it are that
 * same canvas's CSS border and padding. A frame shades and uploads only the
 * cells a finger changed. The settling runs a few rows at a time, about 14
 * times a second, over the part that was drawn in, and stops when it is flat;
 * then no frames run at all.
 *
 * Sound: real sand-on-sandpaper rasp. "WWS Finishingofthejoinwithsandpaperlutherie.ogg"
 * by Work With Sounds / La Fonderie, CC BY 4.0:
 * https://commons.wikimedia.org/wiki/File:WWS_Finishingofthejoinwithsandpaperlutherie.ogg
 * Only its first 100 KB (about 6 s) are streamed from Wikimedia, once per
 * page (one request), when the toy first opens with sound on; nothing is
 * saved on the Pi. A steady stretch is looped, softened, and played louder
 * and brighter as the fingers move faster. Until it has loaded, or if it
 * can't (offline, 404, 429), the hiss is synthesised from noise instead.
 */
(() => {
  'use strict';

  const TABLE = '#1b2036';
  const WOOD = '#8f5d31';
  const FRAME = 14; // px of wooden frame
  const MARGIN = 12; // px of table round the frame
  const TOP = 78; // the launcher's buttons sit above this
  // sand colours, from deep shadow to sunlit, as stops on a 0..255 scale
  const STOPS = [
    [0, 0x93, 0x66, 0x36],
    [70, 0xbb, 0x8c, 0x52],
    [128, 0xe2, 0xbf, 0x86],
    [185, 0xf2, 0xda, 0xab],
    [255, 0xfc, 0xf0, 0xd4],
  ];
  const FINGER_PX = 17; // groove radius on screen
  const DEPTH = 10;
  const RIDGE = 4;
  const SLOPE_GAIN = 7; // light from the top left
  const HEIGHT_GAIN = 2;
  const SETTLE_AFTER_MS = 2000;
  const TICK_MS = 70;
  const ROWS_PER_TICK = 10;
  const SETTLE_SECONDS = 5; // the grooves fade by e in this long
  const SOUND_EVERY_MS = 50;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ----------------------------------------------------- recording --

  const CLIP_URL = 'https://upload.wikimedia.org/wikipedia/commons/1/13/WWS_Finishingofthejoinwithsandpaperlutherie.ogg';
  const CLIP_BYTES = 100000; // the first 6 s of a 30 s file
  const CLIP_LOOP = [1.2, 3.8]; // a steady stretch: start and length, seconds
  const RETRY_MS = 15 * 60 * 1000; // after a failure, ask Wikimedia again no sooner than this
  /** Kept while the page lives, so opening the toy again asks Wikimedia for nothing. */
  const recorded = { loop: null, loading: false, failedAt: -Infinity };

  /** A stretch of the recording as a seamless loop: mono, its end blended into its start. */
  function cutLoop(a, buf, at, len, fade = 0.35) {
    const sr = buf.sampleRate;
    const start = Math.floor(at * sr);
    const n = Math.floor(len * sr);
    const nf = Math.floor(fade * sr);
    if (start + n + nf > buf.length) return null;
    const chans = [];
    for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
    const mono = (i) => {
      let v = 0;
      for (let c = 0; c < chans.length; c++) v += chans[c][i];
      return v / chans.length;
    };
    let sum = 0;
    for (let i = 0; i < n; i++) sum += mono(start + i) ** 2;
    const k = 0.25 / Math.max(1e-4, Math.sqrt(sum / n));
    const b = a.createBuffer(1, n, sr);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) {
      let v = mono(start + i);
      if (i < nf) {
        const t = i / nf;
        v = v * t + mono(start + n + i) * (1 - t);
      }
      d[i] = v * k;
    }
    return b;
  }

  /** One request for the start of the clip; never retried in a loop. */
  async function loadRecording(a, signal) {
    if (recorded.loop || recorded.loading || performance.now() - recorded.failedAt < RETRY_MS) return;
    recorded.loading = true;
    try {
      const res = await fetch(CLIP_URL, { headers: { Range: `bytes=0-${CLIP_BYTES - 1}` }, credentials: 'omit', signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const loop = cutLoop(a, await a.decodeAudioData(await res.arrayBuffer()), CLIP_LOOP[0], CLIP_LOOP[1]);
      if (!loop) throw new Error('recording too short');
      recorded.loop = loop;
    } catch {
      if (!signal || !signal.aborted) recorded.failedAt = performance.now();
    } finally {
      recorded.loading = false;
    }
  }

  /** 256 sand colours as canvas pixels (little-endian RGBA in one number). */
  function makeLut() {
    const lut = new Uint32Array(256);
    for (let v = 0; v < 256; v++) {
      let k = 1;
      while (k < STOPS.length - 1 && STOPS[k][0] < v) k++;
      const [x0, r0, g0, b0] = STOPS[k - 1];
      const [x1, r1, g1, b1] = STOPS[k];
      const t = clamp((v - x0) / (x1 - x0), 0, 1);
      const r = Math.round(r0 + (r1 - r0) * t);
      const g = Math.round(g0 + (g1 - g0) * t);
      const b = Math.round(b0 + (b1 - b0) * t);
      lut[v] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
    }
    return lut;
  }

  NNApps.register({
    id: 'sand',
    mount(el, ctx) {
      const { sound } = ctx;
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
      const cancel = (id) => {
        if (!id) return 0;
        clearTimeout(id);
        timers.delete(id);
        return 0;
      };

      // ------------------------------------------------------- canvas --

      const canvas = document.createElement('canvas');
      canvas.style.cssText =
        'position:absolute;left:0;top:0;display:block;box-sizing:border-box;border-style:solid;' +
        `border-color:${TABLE};background:${WOOD};background-clip:padding-box;padding:${FRAME}px;` +
        'touch-action:none;image-rendering:auto;';
      el.appendChild(canvas);
      const g = canvas.getContext('2d', { alpha: false });
      on(canvas, 'contextmenu', (e) => e.preventDefault());
      const LUT = makeLut();

      let W = 0;
      let H = 0;
      let S = 3; // screen px per cell
      let GW = 0;
      let GH = 0;
      let left = 0; // where the sand starts on screen, inside the frame
      let top = 0;
      let h = new Float32Array(0); // sand height per cell
      let grain = new Int8Array(0); // fixed texture: specks and the frame's shadow
      let mark = new Uint16Array(0); // which stroke last dug each cell
      let img = null;
      let pix = null;
      let R = 6; // groove radius, cells
      let RO = 11; // ridge's outer radius, cells

      function layout() {
        const w = el.clientWidth;
        const hh = el.clientHeight;
        if (!w || !hh || (w === W && hh === H)) return;
        W = w;
        H = hh;
        S = Math.max(2, Math.round((W - 60) / 320));
        GW = Math.max(16, Math.floor((W - 2 * MARGIN - 2 * FRAME) / S));
        GH = Math.max(16, Math.floor((H - TOP - MARGIN - 2 * FRAME) / S));
        const bl = Math.floor((W - GW * S - 2 * FRAME) / 2);
        const br = W - GW * S - 2 * FRAME - bl;
        const bt = Math.max(0, H - GH * S - 2 * FRAME - MARGIN);
        const bb = H - GH * S - 2 * FRAME - bt;
        canvas.style.width = `${W}px`;
        canvas.style.height = `${H}px`;
        canvas.style.borderWidth = `${bt}px ${br}px ${bb}px ${bl}px`;
        left = bl + FRAME;
        top = bt + FRAME;
        canvas.width = GW;
        canvas.height = GH;
        R = FINGER_PX / S;
        RO = R * 1.8;
        const n = GW * GH;
        h = new Float32Array(n);
        mark = new Uint16Array(n);
        grain = new Int8Array(n);
        for (let y = 0; y < GH; y++) {
          for (let x = 0; x < GW; x++) {
            const r = Math.random();
            let v = Math.round((Math.random() - 0.5) * 9);
            if (r < 0.04) v -= 15;
            else if (r < 0.06) v += 12;
            // the frame's shadow on the sand, from the top left
            if (y < 4) v -= (4 - y) * 9;
            if (x < 3) v -= (3 - x) * 7;
            grain[y * GW + x] = clamp(v, -127, 127);
          }
        }
        img = g.createImageData(GW, GH);
        pix = new Uint32Array(img.data.buffer);
        for (let i = 0; i < n; i++) pix[i] = LUT[clamp(128 + grain[i], 0, 255)];
        g.putImageData(img, 0, 0);
        box = false;
        settleTimer = cancel(settleTimer);
      }

      /** Shades cells x0..x1, y0..y1 from their slope and depth, and puts them on screen. */
      function paint(x0, y0, x1, y1) {
        x0 = Math.max(1, x0);
        y0 = Math.max(1, y0);
        x1 = Math.min(GW - 2, x1);
        y1 = Math.min(GH - 2, y1);
        if (x1 < x0 || y1 < y0) return;
        const up = GW + 1;
        for (let y = y0; y <= y1; y++) {
          let i = y * GW + x0;
          for (let x = x0; x <= x1; x++, i++) {
            let v = 128 - (h[i - up] - h[i + up]) * SLOPE_GAIN + h[i] * HEIGHT_GAIN + grain[i];
            v = v < 0 ? 0 : v > 255 ? 255 : v | 0;
            pix[i] = LUT[v];
          }
        }
        g.putImageData(img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
      }

      // ------------------------------------------------------ digging --

      // cells changed since the last frame
      let dx0 = 1e9;
      let dy0 = 1e9;
      let dx1 = -1;
      let dy1 = -1;
      // the part that has been dug and not settled yet
      let box = false;
      let bx0 = 0;
      let by0 = 0;
      let bx1 = 0;
      let by1 = 0;
      let stroke = 0;

      function newStroke() {
        stroke++;
        if (stroke > 65000) {
          mark.fill(0);
          stroke = 1;
        }
        return stroke;
      }

      /** One press of a fingertip at cell (fx, fy): a groove, and a ridge round it. */
      function stamp(fx, fy, id) {
        const xa = Math.max(1, Math.floor(fx - RO));
        const xb = Math.min(GW - 2, Math.ceil(fx + RO));
        const ya = Math.max(1, Math.floor(fy - RO));
        const yb = Math.min(GH - 2, Math.ceil(fy + RO));
        if (xb < xa || yb < ya) return;
        const r2 = R * R;
        const ro2 = RO * RO;
        for (let y = ya; y <= yb; y++) {
          const ddy = y - fy;
          let i = y * GW + xa;
          for (let x = xa; x <= xb; x++, i++) {
            const ddx = x - fx;
            const d2 = ddx * ddx + ddy * ddy;
            if (d2 >= ro2) continue;
            if (d2 < r2) {
              const target = -DEPTH * (1 - d2 / r2);
              if (h[i] > target) h[i] = target;
              mark[i] = id;
            } else if (mark[i] !== id) {
              // sand pushed aside: a ridge, without filling this stroke's own groove
              const t = (Math.sqrt(d2) - R) / (RO - R);
              const target = RIDGE * 4 * t * (1 - t);
              if (h[i] < target) h[i] += (target - h[i]) * 0.5;
            }
          }
        }
        if (xa < dx0) dx0 = xa;
        if (ya < dy0) dy0 = ya;
        if (xb > dx1) dx1 = xb;
        if (yb > dy1) dy1 = yb;
        if (!box) {
          box = true;
          bx0 = xa;
          by0 = ya;
          bx1 = xb;
          by1 = yb;
        } else {
          if (xa < bx0) bx0 = xa;
          if (ya < by0) by0 = ya;
          if (xb > bx1) bx1 = xb;
          if (yb > by1) by1 = yb;
        }
      }

      /** Digs along a finger's path from one cell to the next. */
      function dig(ax, ay, bx, by, id) {
        const d = Math.hypot(bx - ax, by - ay);
        const n = Math.max(1, Math.ceil(d / (R * 0.4)));
        for (let k = 1; k <= n; k++) stamp(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, id);
      }

      // ----------------------------------------------------- settling --

      let settleTimer = 0;
      let settleRaf = 0;
      let settleY = 0;
      let passMax = 0;
      let passStart = 0;
      // where anything is still left this pass, to shrink the box
      let lx0 = 0;
      let ly0 = 0;
      let lx1 = 0;
      let ly1 = 0;
      let decay = 0.9;

      function settleSoon(ms) {
        settleTimer = cancel(settleTimer);
        if (!box || fingers.size) return;
        settleTimer = later(() => {
          settleTimer = 0;
          settleRaf = requestAnimationFrame(settleStep);
        }, ms);
      }

      function startPass() {
        settleY = by0;
        passMax = 0;
        lx0 = 1e9;
        ly0 = 1e9;
        lx1 = -1;
        ly1 = -1;
        // fade by e every SETTLE_SECONDS, however long a pass over this box takes
        const ticks = Math.ceil((by1 - by0 + 1) / ROWS_PER_TICK);
        decay = Math.exp(-(ticks * TICK_MS) / 1000 / SETTLE_SECONDS);
        passStart = 1;
      }

      /** A few rows of the dug part sink back towards flat, softened by their neighbours. */
      function settleStep() {
        settleRaf = 0;
        if (disposed || !box || fingers.size) return;
        if (!passStart) startPass();
        const y0 = settleY;
        const y1 = Math.min(by1, y0 + ROWS_PER_TICK - 1);
        const k = 0.125 * decay;
        for (let y = y0; y <= y1; y++) {
          let i = y * GW + bx0;
          for (let x = bx0; x <= bx1; x++, i++) {
            const v = (h[i] * 4 + h[i - 1] + h[i + 1] + h[i - GW] + h[i + GW]) * k;
            h[i] = v;
            const a = v < 0 ? -v : v;
            if (a > passMax) passMax = a;
            if (a > 0.3) {
              if (x < lx0) lx0 = x;
              if (x > lx1) lx1 = x;
              if (y < ly0) ly0 = y;
              if (y > ly1) ly1 = y;
            }
          }
        }
        paint(bx0 - 1, y0 - 1, bx1 + 1, y1 + 1);
        settleY = y1 + 1;
        if (settleY > by1) {
          passStart = 0;
          if (passMax < 0.5) {
            // flat enough: make it exactly flat, and rest
            for (let y = by0; y <= by1; y++) h.fill(0, y * GW + bx0, y * GW + bx1 + 1);
            paint(bx0 - 1, by0 - 1, bx1 + 1, by1 + 1);
            box = false;
            return;
          }
          // next pass only over what is left, with room to soften outwards
          bx0 = Math.max(1, lx0 - 2);
          bx1 = Math.min(GW - 2, lx1 + 2);
          by0 = Math.max(1, ly0 - 2);
          by1 = Math.min(GH - 2, ly1 + 2);
        }
        settleSoon(TICK_MS);
      }

      // --------------------------------------------------------- loop --

      let raf = 0;
      let last = 0;
      let lastSound = 0;
      let moved = 0; // px the fingers moved since the last frame
      let speed = 0; // px/s, softened
      function frame(now) {
        raf = 0;
        if (disposed || !GW) return;
        const dt = Math.max(0.001, (now - last) / 1000);
        last = now;
        speed += (Math.min(4000, moved / dt) - speed) * 0.3;
        moved = 0;
        if (dx1 >= 0) {
          paint(dx0 - 1, dy0 - 1, dx1 + 1, dy1 + 1);
          dx0 = dy0 = 1e9;
          dx1 = dy1 = -1;
        }
        if (now - lastSound > SOUND_EVERY_MS) {
          lastSound = now;
          hissFollow();
        }
        // while a finger rests on the sand the loop keeps the hiss following it
        if (fingers.size) raf = requestAnimationFrame(frame);
      }
      function wake() {
        if (raf || disposed) return;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }

      // -------------------------------------------------------- touch --

      const fingers = new Map(); // pointerId -> { x, y, id } in cells
      let rect = canvas.getBoundingClientRect();
      const cellX = (e) => (e.clientX - rect.left - left) / S;
      const cellY = (e) => (e.clientY - rect.top - top) / S;

      on(canvas, 'pointerdown', (e) => {
        if (!GW || fingers.has(e.pointerId)) return;
        if (!fingers.size) rect = canvas.getBoundingClientRect();
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        const f = { x: cellX(e), y: cellY(e), id: newStroke() };
        fingers.set(e.pointerId, f);
        ctx.setBusy(true);
        settleTimer = cancel(settleTimer);
        if (settleRaf) cancelAnimationFrame(settleRaf);
        settleRaf = 0;
        passStart = 0;
        stamp(f.x, f.y, f.id);
        hissStart();
        wake();
      });
      on(canvas, 'pointermove', (e) => {
        const f = fingers.get(e.pointerId);
        if (!f) return;
        const x = cellX(e);
        const y = cellY(e);
        const d = Math.hypot(x - f.x, y - f.y);
        if (d < 0.3) return;
        moved += d * S;
        dig(f.x, f.y, x, y, f.id);
        f.x = x;
        f.y = y;
        wake();
      });
      const lift = (e) => {
        if (!fingers.delete(e.pointerId)) return;
        if (fingers.size) return;
        ctx.setBusy(false);
        hissStop();
        settleSoon(SETTLE_AFTER_MS);
      };
      on(canvas, 'pointerup', lift);
      on(canvas, 'pointercancel', lift);
      on(canvas, 'lostpointercapture', lift);

      // -------------------------------------------------------- sound --

      let hiss = null; // { src, filter, level, recorded }
      let hissEnd = 0;
      let noiseBuf = null;

      later(() => {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        loadRecording(a, ac.signal);
        // The first nodes of a kind cost a few ms to make: make them now, not on the first touch.
        a.createBufferSource();
        a.createBiquadFilter();
        a.createGain();
      }, 80);

      /** Speed to sound: a faster finger, a louder and brighter hiss. */
      function hissFollow() {
        if (!hiss) return;
        const t = sound.context().currentTime;
        const k = Math.min(1, speed / 1800);
        hiss.level.gain.setTargetAtTime(fingers.size ? k * 0.55 : 0, t, 0.05);
        if (hiss.recorded) {
          hiss.src.playbackRate.setTargetAtTime(0.7 + k * 0.45, t, 0.08);
          hiss.filter.frequency.setTargetAtTime(1200 + k * 2600, t, 0.08);
        } else hiss.filter.frequency.setTargetAtTime(700 + k * 2000, t, 0.08);
      }

      function hissStart() {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        hissEnd = cancel(hissEnd);
        if (hiss) return;
        loadRecording(a, ac.signal);
        const src = a.createBufferSource();
        src.loop = true;
        const filter = a.createBiquadFilter();
        const isRecorded = !!recorded.loop;
        if (isRecorded) {
          src.buffer = recorded.loop;
          filter.type = 'lowpass';
          filter.Q.value = 0.5;
          filter.frequency.value = 1200;
        } else {
          if (!noiseBuf) {
            // grainy noise, a second long, made once: soft hiss with small clicks of grains in it
            noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
            const d = noiseBuf.getChannelData(0);
            let lp = 0;
            for (let i = 0; i < d.length; i++) {
              lp += (Math.random() * 2 - 1 - lp) * 0.5;
              d[i] = lp * (Math.random() < 0.02 ? 2.2 : 0.7);
            }
          }
          src.buffer = noiseBuf;
          filter.type = 'bandpass';
          filter.Q.value = 0.7;
          filter.frequency.value = 900;
        }
        const level = a.createGain();
        level.gain.value = 0;
        src.connect(filter);
        filter.connect(level);
        level.connect(sound.output());
        src.start(a.currentTime, Math.random() * src.buffer.duration);
        hiss = { src, filter, level, recorded: isRecorded };
      }

      function hissStop() {
        if (!hiss) return;
        hiss.level.gain.setTargetAtTime(0, sound.context().currentTime, 0.06);
        hissEnd = cancel(hissEnd);
        hissEnd = later(hissKill, 500);
      }

      function hissKill() {
        hissEnd = 0;
        if (!hiss) return;
        const s = hiss;
        hiss = null;
        try {
          s.src.stop();
        } catch {
          /* already stopped */
        }
        s.src.disconnect();
        s.filter.disconnect();
        s.level.disconnect();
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
        if (settleRaf) cancelAnimationFrame(settleRaf);
        raf = 0;
        settleRaf = 0;
        fingers.clear();
        hissKill();
        canvas.remove();
        ctx.setBusy(false);
      };
    },
  });
})();

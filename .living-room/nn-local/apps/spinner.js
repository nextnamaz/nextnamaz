/*
 * Spinner: a fidget spinner. Flick it anywhere on the screen and it spins
 * with real momentum, slowing gently over half a minute; the count below
 * says how many turns this spin has made, and the best spin is kept. Hold a
 * finger on it to stop it; a quick tap only brushes it.
 *
 * Built for the Pi's slow screen: the spinner is one ready-made picture,
 * turned with drawImage each frame over a patch of the painted background,
 * and the count is redrawn only when it changes. When it stands still and no
 * finger moves, no frames run at all.
 *
 * Sound: a real whirr. "Space heater sound - bjornredtail.ogg" by
 * bjornredtail, CC BY 3.0 (a small fan running):
 * https://commons.wikimedia.org/wiki/File:Space_heater_sound_-_bjornredtail.ogg
 * Streamed from Wikimedia once per page (130 KB, one request) when the toy
 * first opens with sound on; nothing is saved on the Pi. A steady stretch is
 * looped, played faster as the spinner speeds up and pulsed once per arm
 * going by. Until it has loaded, or if it can't (offline, 404, 429), the
 * whirr is synthesised from noise instead.
 */
(() => {
  'use strict';

  /** Bosnian counting: 1 okret, 2-4 okreta, 5+ okreta (11-14 count as 5+). */
  const plural = (n, one, few, many) => {
    const t = n % 10;
    const h = n % 100;
    return t === 1 && h !== 11 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
  };

  const BG = '#14213d';
  const MAT = '#1a2a4c';
  const BODY = '#f6802f';
  const SLAB = '#a9501a';
  const SILVER = '#dfe4ea';
  const STEEL = '#9aa4b2';
  const HOLE = '#1a2a4c';
  const CAP = '#e06d22';
  const INK = '#f3f5fa';
  const DIM = '#8f9ab3';
  const GOLD = '#fbbf24';
  const TOP = 76; // the launcher's buttons sit above this
  const SLAB_PX = 7;
  const MAX_W = 46; // rad/s
  const FRICTION = 0.045; // per second, like air
  const DRAG = 0.36; // rad/s², like the bearing
  const TAP_MS = 180;
  const SOUND_EVERY_MS = 50;

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ----------------------------------------------------- recording --

  const CLIP_URL = 'https://upload.wikimedia.org/wikipedia/commons/a/a2/Space_heater_sound_-_bjornredtail.ogg';
  const CLIP_LOOP = [7.2, 4.6]; // a steady stretch: start and length, seconds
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
      // the first moments are mixed with what follows the end, so the loop has no seam
      if (i < nf) {
        const t = i / nf;
        v = v * t + mono(start + n + i) * (1 - t);
      }
      d[i] = v * k;
    }
    return b;
  }

  /** One request for the whole (small) clip; never retried in a loop. */
  async function loadRecording(a, signal) {
    if (recorded.loop || recorded.loading || performance.now() - recorded.failedAt < RETRY_MS) return;
    recorded.loading = true;
    try {
      const res = await fetch(CLIP_URL, { credentials: 'omit', signal });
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

  NNApps.register({
    id: 'spinner',
    mount(el, ctx) {
      const { sound, kit, store, palette } = ctx;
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

      let best = Math.max(0, Math.floor(Number(store.get('best', 0)) || 0));
      const BIG = `600 40px ${palette.font}`;
      const SMALL = `400 21px ${palette.font}`;

      // ------------------------------------------------------- canvas --

      let W = 0;
      let H = 0;
      let dpr = 1;
      const fc = kit.fitCanvas(el, (w, h) => {
        W = w;
        H = h;
        dpr = fc.canvas.width / w;
        layout();
      });
      const canvas = fc.canvas;
      canvas.style.touchAction = 'none';
      const g = fc.ctx;
      on(canvas, 'contextmenu', (e) => e.preventDefault());

      const bg = document.createElement('canvas');
      let body = null; // the turning part, a sprite
      let shadow = null; // its dark edge, the same shape
      let cap = null; // the middle, which never turns
      let Rs = 200;
      let cx = 0;
      let cy = 0;
      let half = 0;
      let capHalf = 0;
      let textY = 0;
      let bestY = 0;

      // the spinner itself
      let theta = 0;
      let omega = 0;
      let spun = 0; // radians turned in this spin
      let counting = false;
      let shown = -1; // turns on screen
      let shownBest = -1;

      function sprite(size, draw) {
        const c = document.createElement('canvas');
        c.width = c.height = Math.ceil(size * dpr);
        const x = c.getContext('2d');
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        x.translate(size / 2, size / 2);
        draw(x);
        return c;
      }

      /** The three-armed outline: round arms joined by smooth inward curves. */
      function outline(x, D, RL, waist) {
        const u = waist;
        const F = (D * D - (RL - u) ** 2) / (D + 2 * (RL - u)); // fillet centre distance
        const rf = F - u;
        const lobe = (i) => [Math.cos(-Math.PI / 2 + (i * TAU) / 3) * D, Math.sin(-Math.PI / 2 + (i * TAU) / 3) * D];
        const fil = (i) => [Math.cos(-Math.PI / 2 + (i * TAU) / 3 + Math.PI / 3) * F, Math.sin(-Math.PI / 2 + (i * TAU) / 3 + Math.PI / 3) * F];
        x.beginPath();
        for (let i = 0; i < 3; i++) {
          const L = lobe(i);
          const Fp = fil((i + 2) % 3);
          const Fn = fil(i);
          let a0 = Math.atan2(Fp[1] - L[1], Fp[0] - L[0]);
          let a1 = Math.atan2(Fn[1] - L[1], Fn[0] - L[0]);
          while (a1 <= a0) a1 += TAU;
          x.arc(L[0], L[1], RL, a0, a1, false);
          const Ln = lobe((i + 1) % 3);
          const b0 = Math.atan2(L[1] - Fn[1], L[0] - Fn[0]);
          const b1 = Math.atan2(Ln[1] - Fn[1], Ln[0] - Fn[0]);
          x.arc(Fn[0], Fn[1], rf, b0, b1, true);
        }
        x.closePath();
      }

      function layout() {
        Rs = Math.round(clamp(Math.min((H - TOP - 104) / 2, W * 0.3), 80, 260));
        cx = Math.round(W / 2);
        cy = Math.round(TOP + Rs + 2);
        textY = Math.round(cy + Rs + SLAB_PX + (H - (cy + Rs + SLAB_PX)) * 0.42);
        bestY = Math.round(textY + 36);
        const D = Rs * 0.62;
        const RL = Rs * 0.38;
        const waist = Rs * 0.33;
        half = Rs + 3;
        body = sprite(half * 2, (x) => {
          outline(x, D, RL, waist);
          x.fillStyle = BODY;
          x.fill();
          for (let i = 0; i < 3; i++) {
            const a = -Math.PI / 2 + (i * TAU) / 3;
            const lx = Math.cos(a) * D;
            const ly = Math.sin(a) * D;
            const ring = (r, fill) => {
              x.fillStyle = fill;
              x.beginPath();
              x.arc(lx, ly, r, 0, TAU);
              x.fill();
            };
            ring(RL * 0.74, SILVER);
            ring(RL * 0.56, STEEL);
            ring(RL * 0.4, HOLE);
          }
          x.fillStyle = SILVER;
          x.beginPath();
          x.arc(0, 0, Rs * 0.27, 0, TAU);
          x.fill();
          x.fillStyle = STEEL;
          x.beginPath();
          x.arc(0, 0, Rs * 0.225, 0, TAU);
          x.fill();
        });
        shadow = sprite(half * 2, (x) => {
          outline(x, D, RL, waist);
          x.fillStyle = SLAB;
          x.fill();
        });
        capHalf = Math.ceil(Rs * 0.21);
        cap = sprite(capHalf * 2, (x) => {
          const r = Rs * 0.2;
          x.fillStyle = '#b4561b';
          x.beginPath();
          x.arc(0, 0, r, 0, TAU);
          x.fill();
          x.fillStyle = '#ff9f5a';
          x.beginPath();
          x.arc(-r * 0.04, -r * 0.05, r * 0.93, 0, TAU);
          x.fill();
          x.fillStyle = CAP;
          x.beginPath();
          x.arc(r * 0.03, r * 0.04, r * 0.88, 0, TAU);
          x.fill();
          x.fillStyle = '#c95f1c';
          x.beginPath();
          x.arc(0, 0, r * 0.42, 0, TAU);
          x.fill();
        });
        bg.width = Math.max(1, Math.round(W * dpr));
        bg.height = Math.max(1, Math.round(H * dpr));
        const b = bg.getContext('2d');
        b.setTransform(dpr, 0, 0, dpr, 0, 0);
        b.fillStyle = BG;
        b.fillRect(0, 0, W, H);
        b.fillStyle = MAT;
        b.beginPath();
        b.arc(cx, cy + SLAB_PX * 0.5, Rs + 18, 0, TAU);
        b.fill();
        g.drawImage(bg, 0, 0, W, H);
        // The first text in a font is slow to draw (10 ms on the Pi): do it now, off screen.
        const warm = document.createElement('canvas').getContext('2d');
        for (const f of [BIG, SMALL]) {
          warm.font = f;
          warm.fillText('0123456789 okreta! rekord', 0, 20);
        }
        shown = -1;
        shownBest = -1;
        drawSpinner();
        drawText();
      }

      // ------------------------------------------------------ drawing --

      function drawSpinner() {
        const e = half + SLAB_PX + 1;
        const x0 = Math.max(0, Math.floor(cx - e));
        const y0 = Math.max(0, Math.floor(cy - e));
        const x1 = Math.min(W, Math.ceil(cx + e));
        const y1 = Math.min(H, Math.ceil(cy + e));
        g.drawImage(bg, x0 * dpr, y0 * dpr, (x1 - x0) * dpr, (y1 - y0) * dpr, x0, y0, x1 - x0, y1 - y0);
        const c = Math.cos(theta) * dpr;
        const s = Math.sin(theta) * dpr;
        g.setTransform(c, s, -s, c, cx * dpr, (cy + SLAB_PX) * dpr);
        g.drawImage(shadow, -half, -half, half * 2, half * 2);
        g.setTransform(c, s, -s, c, cx * dpr, cy * dpr);
        g.drawImage(body, -half, -half, half * 2, half * 2);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.drawImage(cap, cx - capHalf, cy - capHalf, capHalf * 2, capHalf * 2);
      }

      /** The count and the best, redrawn only when one of them changes. */
      function drawText() {
        const turns = Math.floor(spun / TAU);
        const now = counting || spun > 0 ? turns : 0;
        if (now === shown && best === shownBest) return;
        shown = now;
        shownBest = best;
        const top = Math.round(cy + Rs + SLAB_PX + 4);
        g.drawImage(bg, 0, top * dpr, W * dpr, (H - top) * dpr, 0, top, W, H - top);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        if (now > 0) {
          g.fillStyle = INK;
          g.font = BIG;
          g.fillText(`${now} ${plural(now, 'okret', 'okreta', 'okreta')}!`, cx, textY);
        }
        if (best > 0) {
          g.fillStyle = now >= best && now > 0 ? GOLD : DIM;
          g.font = SMALL;
          g.fillText(`rekord ${best}`, cx, now > 0 ? bestY : textY);
        }
      }

      // --------------------------------------------------------- loop --

      let raf = 0;
      let last = 0;
      let dirty = false;
      let lastSound = 0;
      function frame(now) {
        raf = 0;
        if (disposed || !W) return;
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        if (!holding && omega !== 0) {
          const sign = omega > 0 ? 1 : -1;
          let w = Math.abs(omega);
          w -= (w * FRICTION + DRAG) * dt;
          if (w <= 0.05) {
            w = 0;
            stopped();
          }
          omega = w * sign;
          const step = omega * dt;
          theta = (theta + step) % TAU;
          if (counting) spun += Math.abs(step);
          dirty = true;
        }
        if (dirty) {
          dirty = false;
          drawSpinner();
          drawText();
        }
        if (now - lastSound > SOUND_EVERY_MS) {
          lastSound = now;
          whirrFollow();
        }
        if (!holding && omega !== 0) raf = requestAnimationFrame(frame);
      }
      function wake() {
        if (raf || disposed) return;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }

      /** A spin has run out: keep the count on screen, and the best. */
      function stopped() {
        if (!counting) return;
        counting = false;
        const turns = Math.floor(spun / TAU);
        if (turns > best) {
          best = turns;
          store.set('best', best);
        }
        whirrStop();
      }

      // -------------------------------------------------------- touch --

      let holding = false;
      let pointer = -1;
      let rect = canvas.getBoundingClientRect();
      let grabAngle = 0; // finger angle at the last move
      let downAt = 0;
      let downX = 0;
      let downY = 0;
      let moved = 0;
      let before = 0; // spin speed when the finger landed
      // the last few (time, angle) samples, for the speed of a flick
      const SAMPLES = 8;
      const sampT = new Float64Array(SAMPLES);
      const sampA = new Float64Array(SAMPLES);
      let sampN = 0;
      let unwrapped = 0;

      const angleAt = (x, y) => Math.atan2(y - cy, x - cx);
      function sample(t) {
        const k = sampN % SAMPLES;
        sampT[k] = t;
        sampA[k] = unwrapped;
        sampN++;
      }

      on(canvas, 'pointerdown', (e) => {
        if (!W || holding) return;
        rect = canvas.getBoundingClientRect();
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        pointer = e.pointerId;
        holding = true;
        ctx.setBusy(true);
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        downX = x;
        downY = y;
        moved = 0;
        downAt = performance.now();
        before = omega;
        omega = 0;
        grabAngle = angleAt(x, y);
        unwrapped = 0;
        sampN = 0;
        sample(downAt);
        whirrHush();
      });
      on(canvas, 'pointermove', (e) => {
        if (e.pointerId !== pointer || !holding) return;
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        moved = Math.max(moved, Math.hypot(x - downX, y - downY));
        // Too near the middle, the angle jumps about: wait for the finger to come out.
        if (Math.hypot(x - cx, y - cy) < Rs * 0.15) return;
        const a = angleAt(x, y);
        let d = a - grabAngle;
        if (d > Math.PI) d -= TAU;
        else if (d < -Math.PI) d += TAU;
        grabAngle = a;
        unwrapped += d;
        theta = (theta + d) % TAU;
        sample(performance.now());
        dirty = true;
        wake();
      });
      const release = (e) => {
        if (e.pointerId !== pointer || !holding) return;
        holding = false;
        pointer = -1;
        ctx.setBusy(false);
        const now = performance.now();
        if (now - downAt < TAP_MS && moved < 10) {
          // a quick tap only brushes it
          omega = before * 0.9;
        } else {
          // the speed over the last 90 ms of the finger
          let k = sampN - 1;
          const tEnd = sampT[k % SAMPLES];
          const aEnd = sampA[k % SAMPLES];
          while (k > 0 && sampN - k < SAMPLES && tEnd - sampT[(k - 1) % SAMPLES] <= 90) k--;
          const span = (tEnd - sampT[k % SAMPLES]) / 1000;
          const still = (now - tEnd) / 1000; // held still before letting go
          omega = span > 0.008 && still < 0.06 ? clamp((aEnd - sampA[k % SAMPLES]) / span, -MAX_W, MAX_W) : 0;
          if (Math.abs(omega) > 1) {
            stopped();
            spun = 0;
            counting = true;
            shown = -1;
          } else omega = 0;
        }
        if (omega !== 0) {
          whirrStart();
          wake();
        } else {
          stopped();
        }
      };
      on(canvas, 'pointerup', release);
      on(canvas, 'pointercancel', release);
      on(canvas, 'lostpointercapture', release);

      // -------------------------------------------------------- sound --

      let whirr = null; // { src, filter, am, depth, lfo, level }
      let whirrEnd = 0;
      let noiseBuf = null;

      later(() => {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        loadRecording(a, ac.signal);
        // The first filter and oscillator cost a few ms to make: make them now, not on the first flick.
        a.createBiquadFilter();
        a.createOscillator();
      }, 80);

      /** Speed to sound: a faster, louder whirr, pulsing once per arm going by. */
      function whirrFollow() {
        if (!whirr) return;
        const a = sound.context();
        const t = a.currentTime;
        const w = Math.abs(omega);
        const k = w / MAX_W;
        whirr.level.gain.setTargetAtTime(holding ? 0 : Math.min(0.5, 0.02 + k * 0.75), t, 0.08);
        whirr.lfo.frequency.setTargetAtTime(Math.max(0.3, (3 * w) / TAU), t, 0.05);
        whirr.depth.gain.setTargetAtTime(0.42 - k * 0.22, t, 0.1);
        if (whirr.recorded) whirr.src.playbackRate.setTargetAtTime(0.55 + k * 1.05, t, 0.08);
        else whirr.filter.frequency.setTargetAtTime(300 + k * 1500, t, 0.08);
      }

      function whirrStart() {
        if (sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        if (whirrEnd) {
          clearTimeout(whirrEnd);
          timers.delete(whirrEnd);
          whirrEnd = 0;
        }
        if (whirr) {
          whirrFollow();
          return;
        }
        loadRecording(a, ac.signal);
        const t = a.currentTime;
        const src = a.createBufferSource();
        src.loop = true;
        const filter = a.createBiquadFilter();
        const isRecorded = !!recorded.loop;
        if (isRecorded) {
          src.buffer = recorded.loop;
          filter.type = 'lowpass';
          filter.frequency.value = 5000;
        } else {
          if (!noiseBuf) {
            // soft brown-ish noise, a second long, made once
            noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
            const d = noiseBuf.getChannelData(0);
            let lp = 0;
            for (let i = 0; i < d.length; i++) {
              lp += (Math.random() * 2 - 1 - lp) * 0.12;
              d[i] = lp * 2.4;
            }
          }
          src.buffer = noiseBuf;
          filter.type = 'bandpass';
          filter.Q.value = 0.9;
          filter.frequency.value = 600;
        }
        // amplitude pulsing: am.gain = 0.6 + depth * lfo
        const am = a.createGain();
        am.gain.value = 0.6;
        const lfo = a.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 1;
        const depth = a.createGain();
        depth.gain.value = 0.35;
        lfo.connect(depth);
        depth.connect(am.gain);
        const level = a.createGain();
        level.gain.setValueAtTime(0, t);
        src.connect(filter);
        filter.connect(am);
        am.connect(level);
        level.connect(sound.output());
        src.start(t, Math.random() * src.buffer.duration);
        lfo.start(t);
        whirr = { src, filter, am, depth, lfo, level, recorded: isRecorded };
        whirrFollow();
      }

      /** A finger on it: the whirr falls quiet at once, and stops if the spin does not go on. */
      function whirrHush() {
        if (!whirr) return;
        whirr.level.gain.setTargetAtTime(0, sound.context().currentTime, 0.03);
      }

      function whirrStop() {
        if (!whirr || whirrEnd) return;
        whirr.level.gain.setTargetAtTime(0, sound.context().currentTime, 0.12);
        whirrEnd = later(whirrKill, 700);
      }

      function whirrKill() {
        whirrEnd = 0;
        if (!whirr) return;
        const w = whirr;
        whirr = null;
        try {
          w.src.stop();
          w.lfo.stop();
        } catch {
          /* already stopped */
        }
        w.src.disconnect();
        w.filter.disconnect();
        w.lfo.disconnect();
        w.depth.disconnect();
        w.am.disconnect();
        w.level.disconnect();
      }

      // ------------------------------------------------------ cleanup --

      return () => {
        disposed = true;
        ac.abort();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        if (counting && Math.floor(spun / TAU) > best) store.set('best', Math.floor(spun / TAU));
        whirrKill();
        fc.dispose();
        ctx.setBusy(false);
      };
    },
  });
})();

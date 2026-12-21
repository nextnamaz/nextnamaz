/*
 * Piano: two octaves (C4 to C6) of big keys that light up in colour.
 * Several fingers at once, slide across the keys for a glissando, and pick
 * one of three synthesized instruments at the top: Piano, Bells, Marimba.
 */
(() => {
  'use strict';

  const LOW = 60; // C4
  const HIGH = 84; // C6
  const COUNT = HIGH - LOW + 1;
  const BLACK = new Set([1, 3, 6, 8, 10]);
  const WHITES = 15;
  const MAX_VOICES = 14;
  const FADE_S = 0.5; // how long a key keeps glowing after it is let go
  const MAX_PARTICLES = 48;

  const INSTRUMENTS = [
    { id: 'piano', label: 'Piano', rgb: '251, 191, 36', echo: 0.12 },
    { id: 'bells', label: 'Bells', rgb: '167, 139, 250', echo: 0.3 },
    { id: 'marimba', label: 'Marimba', rgb: '110, 231, 183', echo: 0.1 },
  ];

  const ICONS = {
    piano:
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 20V13M15 20V13"/><path d="M7.5 4v9h3V4M13.5 4v9h3V4" fill="currentColor" stroke="none"/></svg>',
    bells:
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16.5c1.2-1.4 1.5-3 1.5-6a4.5 4.5 0 0 1 9 0c0 3 .3 4.6 1.5 6z"/><path d="M10.2 19.5a2 2 0 0 0 3.6 0"/><path d="M12 3.5v2"/></svg>',
    marimba:
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h4M4 11h7M4 15h10M4 19h13"/><path d="M14.5 3.5l5 7"/><circle cx="20" cy="11.5" r="1.8" fill="currentColor"/></svg>',
  };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** Low notes coral, through gold, green and blue, high notes violet. */
  const hueOf = (i) => (345 + (i * 290) / (COUNT - 1)) % 360;

  function hslRgb(h, s, l) {
    s /= 100;
    l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return `${Math.round(f(0) * 255)}, ${Math.round(f(8) * 255)}, ${Math.round(f(4) * 255)}`;
  }

  /** A rectangle with only its bottom corners rounded, like a key. */
  function keyPath(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w, y);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.closePath();
  }

  function sprite(w, h, dpr, paint) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * dpr));
    c.height = Math.max(1, Math.ceil(h * dpr));
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    paint(g);
    return c;
  }

  // ------------------------------------------------------------ synth --

  /**
   * Voices built from a few sine partials, each with a 2-4 ms linear attack
   * (no click) and an exponential decay. Every voice ends in its own damper
   * gain, so letting go or stealing a voice only ever fades it out.
   */
  function createSynth(sound) {
    const voices = [];

    const stopAt = (v, t) => {
      if (t >= v.end) return;
      v.end = t;
      for (const o of v.oscs) {
        try {
          o.stop(t);
        } catch {
          /* already stopped */
        }
      }
    };

    /** Fades a voice out with time constant tau, then stops it. */
    const fade = (v, tau) => {
      if (v.cut) return;
      const ac = sound.context();
      const t = ac.currentTime;
      v.cut = true;
      v.damp.gain.setTargetAtTime(0, t, tau);
      stopAt(v, t + tau * 8 + 0.02);
    };

    function play(i, inst, { when = 0, holdFor = 0 } = {}) {
      if (sound.muted()) return null;
      const ac = sound.context();
      if (!ac) return null;
      const now = ac.currentTime;
      for (let k = voices.length - 1; k >= 0; k--) if (voices[k].end <= now) voices.splice(k, 1);
      for (const v of voices) if (v.i === i && !v.cut && when === 0) fade(v, 0.02);
      let live = voices.filter((v) => !v.cut);
      while (live.length >= MAX_VOICES) {
        fade(live[0], 0.015);
        live = live.slice(1);
      }

      const t = now + 0.003 + when;
      const f = sound.midi(LOW + i);
      const p = i / (COUNT - 1);
      const damp = ac.createGain();
      damp.gain.value = 1;
      let out = damp;
      if (ac.createStereoPanner) {
        const pan = ac.createStereoPanner();
        pan.pan.value = (p - 0.5) * 0.7;
        damp.connect(pan);
        out = pan;
      }
      out.connect(sound.output());
      const send = ac.createGain();
      send.gain.value = inst.echo;
      out.connect(send);
      send.connect(sound.echo());

      const oscs = [];
      const add = (freq, peak, attack, tau) => {
        const o = ac.createOscillator();
        o.frequency.value = freq;
        const g = ac.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(peak, t + attack);
        g.gain.setTargetAtTime(0, t + attack, tau);
        o.connect(g);
        g.connect(damp);
        oscs.push(o);
        return o;
      };

      let life;
      if (inst.id === 'piano') {
        // Electric piano: a sine whose FM brightness fades fast, plus a soft tine.
        const tau = 1.5 - p * 0.8;
        const carrier = add(f, 0.2 - p * 0.05, 0.004, tau);
        const mod = ac.createOscillator();
        mod.frequency.value = f;
        const depth = ac.createGain();
        depth.gain.setValueAtTime(f * 1.4, t);
        depth.gain.setTargetAtTime(f * 0.12, t, 0.16);
        mod.connect(depth);
        depth.connect(carrier.frequency);
        oscs.push(mod);
        add(f * 2, 0.03, 0.003, tau * 0.3);
        if (f * 7 < 9000) add(f * 7, 0.012, 0.002, 0.035);
        life = tau * 7;
      } else if (inst.id === 'bells') {
        // Music box: an octave up, a slow shimmer and a short bright ping.
        const f2 = f * 2;
        const tau = 0.95 - p * 0.4;
        add(f2, 0.13, 0.002, tau);
        add(f2 + 1.6, 0.05, 0.002, tau * 0.8);
        add(f2 * 2, 0.025, 0.002, tau * 0.35);
        if (f2 * 5.95 < 9500) add(f2 * 5.95, 0.014, 0.001, 0.05);
        life = tau * 7;
      } else {
        // Marimba: a warm fundamental, the bar's bright 4th harmonic and a knock.
        const tau = 0.55 - p * 0.28;
        add(f, 0.21, 0.0015, tau);
        add(f * 4, 0.055, 0.001, tau * 0.16);
        add(f * 9.8 < 12000 ? f * 9.8 : f * 3, 0.018, 0.001, 0.012);
        life = tau * 7;
      }

      const v = { i, damp, oscs, end: Infinity, cut: false, ring: inst.id !== 'piano' };
      for (const o of oscs) o.start(t);
      stopAt(v, t + life + 0.05);
      oscs[0].onended = () => {
        out.disconnect();
        send.disconnect();
        damp.disconnect();
      };
      if (holdFor && !v.ring) {
        v.damp.gain.setTargetAtTime(0, t + holdFor, 0.12);
        stopAt(v, t + holdFor + 1);
      }
      voices.push(v);
      return v;
    }

    /** A finger left the key: the piano damps, bells and marimba ring out. */
    function release(v) {
      if (!v || v.cut || v.ring) return;
      fade(v, 0.11);
    }

    function silence() {
      for (const v of voices) fade(v, 0.02);
      voices.length = 0;
    }

    return { play, release, silence };
  }

  // -------------------------------------------------------------- app --

  NNApps.register({
    id: 'piano',
    mount(el, ctx) {
      const { sound, palette, kit } = ctx;
      const ac = new AbortController();
      const on = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: ac.signal });
      ctx.setBusy(true);

      const synth = createSynth(sound);
      let inst = INSTRUMENTS.find((x) => x.id === ctx.store.get('instrument', 'piano')) || INSTRUMENTS[0];

      const root = document.createElement('div');
      root.style.cssText = `position:relative;width:100%;height:100%;overflow:hidden;background:${palette.sky};font-family:${palette.font};user-select:none;-webkit-user-select:none;touch-action:none;`;
      el.appendChild(root);
      on(root, 'contextmenu', (e) => e.preventDefault());

      // ------------------------------------------------- instrument pills --

      const bar = document.createElement('div');
      bar.style.cssText = 'position:absolute;top:8px;left:50%;transform:translateX(-50%);display:flex;gap:10px;z-index:2;';
      root.appendChild(bar);
      const pills = INSTRUMENTS.map((x) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = `${ICONS[x.id]}<span>${x.label}</span>`;
        b.style.cssText =
          'display:flex;align-items:center;justify-content:center;gap:10px;height:64px;min-width:150px;padding:0 24px;border-radius:32px;' +
          `font:600 21px ${palette.font};letter-spacing:.01em;cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent;` +
          'transition:background .25s ease, border-color .25s ease, color .25s ease, box-shadow .25s ease;';
        on(b, 'pointerdown', (e) => {
          e.preventDefault();
          if (inst === x) return;
          inst = x;
          ctx.store.set('instrument', x.id);
          paintPills();
          // A soft C major arpeggio in the new voice, with its keys lighting up.
          [0, 4, 7, 12].forEach((step, n) => {
            synth.play(12 + step, inst, { when: n * 0.09, holdFor: 0.45 });
            flashes.push({ i: 12 + step, at: performance.now() + n * 90 });
          });
          wake();
        });
        bar.appendChild(b);
        return b;
      });
      function paintPills() {
        pills.forEach((b, n) => {
          const x = INSTRUMENTS[n];
          const sel = x === inst;
          b.style.background = sel ? `linear-gradient(180deg, rgba(${x.rgb}, .30), rgba(${x.rgb}, .14))` : 'rgba(255,255,255,.05)';
          b.style.border = `1.5px solid ${sel ? `rgba(${x.rgb}, .75)` : 'rgba(255,255,255,.14)'}`;
          b.style.color = sel ? palette.white : palette.dim;
          b.style.boxShadow = sel ? `0 0 26px rgba(${x.rgb}, .35), inset 0 1px 0 rgba(255,255,255,.18)` : 'none';
        });
      }
      paintPills();

      // ------------------------------------------------------- layout --

      let W = 0;
      let H = 0;
      let dpr = 1;
      let top = 0;
      let bottom = 0;
      let keys = [];
      let blackKeys = [];
      let base = null;
      let blackIdle = null;
      const lit = new Float32Array(COUNT); // 0..1 glow per key
      const held = new Uint8Array(COUNT); // fingers on each key
      const heldVoice = new Array(COUNT).fill(null);
      const particles = [];
      const flashes = [];

      const fc = kit.fitCanvas(root, (w, h) => {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        layout();
        prerender();
        draw(performance.now());
      });
      const g = fc.ctx;
      fc.canvas.style.position = 'absolute';
      fc.canvas.style.inset = '0';

      function layout() {
        const mx = Math.max(8, Math.round(W * 0.012));
        top = Math.round(H * 0.4);
        bottom = H - 10;
        const ww = (W - mx * 2) / WHITES;
        const gap = Math.max(2, Math.round(ww * 0.05));
        const bw = ww * 0.64;
        const bh = (bottom - top) * 0.62;
        keys = [];
        let white = 0;
        for (let i = 0; i < COUNT; i++) {
          const black = BLACK.has((LOW + i) % 12);
          if (black) {
            const cx = mx + white * ww;
            keys.push({ i, black, x: cx - bw / 2, y: top, w: bw, h: bh, cx, hue: hueOf(i) });
          } else {
            const x = mx + white * ww;
            keys.push({ i, black, x: x + gap / 2, y: top, w: ww - gap, h: bottom - top, cx: x + ww / 2, hue: hueOf(i) });
            white++;
          }
        }
        blackKeys = keys.filter((k) => k.black);
      }

      function keyAt(x, y) {
        if (y < top || y > bottom + 6) return -1;
        for (const k of blackKeys) if (x >= k.x && x <= k.x + k.w && y <= k.y + k.h) return k.i;
        for (const k of keys) if (!k.black && x >= k.x - 3 && x <= k.x + k.w + 3) return k.i;
        return -1;
      }

      // ---------------------------------------------------- prerender --

      function paintWhite(g2, k, litHue) {
        const w = k.w;
        const h = k.h;
        keyPath(g2, 0, 0, w, h, 10);
        const grad = g2.createLinearGradient(0, 0, 0, h);
        if (litHue === null) {
          grad.addColorStop(0, '#b9c4da');
          grad.addColorStop(0.08, '#dfe6f2');
          grad.addColorStop(1, '#f3f6fb');
        } else {
          // Yellow-greens look acid at full saturation: soften them.
          const s = litHue > 45 && litHue < 165 ? 72 : 92;
          grad.addColorStop(0, `hsl(${litHue} ${s - 30}% 72%)`);
          grad.addColorStop(0.35, `hsl(${litHue} ${s - 10}% 80%)`);
          grad.addColorStop(1, `hsl(${litHue} ${s}% ${s === 92 ? 64 : 56}%)`);
        }
        g2.fillStyle = grad;
        g2.fill();
        // Bottom lip, so the key reads as a solid block.
        g2.save();
        g2.clip();
        const lip = g2.createLinearGradient(0, h - 16, 0, h);
        lip.addColorStop(0, 'rgba(10, 16, 40, 0)');
        lip.addColorStop(1, litHue === null ? 'rgba(10, 16, 40, .22)' : 'rgba(255, 255, 255, .35)');
        g2.fillStyle = lip;
        g2.fillRect(0, h - 16, w, 16);
        g2.restore();
        // A colour pip: the key's own colour, so children can find "the green one".
        g2.beginPath();
        g2.arc(w / 2, h - 30, litHue === null ? 5.5 : 7, 0, Math.PI * 2);
        g2.fillStyle = litHue === null ? `hsl(${k.hue} 80% 60%)` : 'rgba(255, 255, 255, .95)';
        g2.fill();
      }

      function paintBlack(g2, k, litHue) {
        const w = k.w;
        const h = k.h;
        keyPath(g2, 0, 0, w, h, 7);
        const grad = g2.createLinearGradient(0, 0, 0, h);
        if (litHue === null) {
          grad.addColorStop(0, '#0b1024');
          grad.addColorStop(1, '#1b2340');
        } else {
          grad.addColorStop(0, `hsl(${litHue} 70% 38%)`);
          grad.addColorStop(1, `hsl(${litHue} 85% 58%)`);
        }
        g2.fillStyle = grad;
        g2.fill();
        // Top face, inset: the bevel of a real black key.
        keyPath(g2, 4, 0, w - 8, h - 13, 5);
        const face = g2.createLinearGradient(0, 0, 0, h);
        if (litHue === null) {
          face.addColorStop(0, '#141b33');
          face.addColorStop(0.85, '#2a3356');
          face.addColorStop(1, '#343e66');
        } else {
          face.addColorStop(0, `hsl(${litHue} 75% 45%)`);
          face.addColorStop(1, `hsl(${litHue} 90% 72%)`);
        }
        g2.fillStyle = face;
        g2.fill();
        g2.fillStyle = litHue === null ? 'rgba(255, 255, 255, .07)' : 'rgba(255, 255, 255, .3)';
        g2.fillRect(5, 0, 1.2, h - 16);
      }

      function noteSprite(hue, double) {
        const size = 64;
        return sprite(size, size, dpr, (g2) => {
          g2.drawImage(kit.glow(size / 2, hslRgb(hue, 90, 65), 0.9), 0, 0, size, size);
          g2.fillStyle = `hsl(${hue} 95% 82%)`;
          g2.strokeStyle = `hsl(${hue} 95% 82%)`;
          g2.lineWidth = 2.6;
          g2.lineCap = 'round';
          const head = (x, y) => {
            g2.beginPath();
            g2.ellipse(x, y, 6.6, 4.8, -0.38, 0, Math.PI * 2);
            g2.fill();
          };
          if (double) {
            head(24, 42);
            head(42, 38);
            g2.beginPath();
            g2.moveTo(30, 41);
            g2.lineTo(30, 19);
            g2.moveTo(48, 37);
            g2.lineTo(48, 15);
            g2.stroke();
            g2.beginPath();
            g2.moveTo(29, 17);
            g2.lineTo(49, 12);
            g2.lineTo(49, 17.5);
            g2.lineTo(29, 22.5);
            g2.closePath();
            g2.fill();
          } else {
            head(29, 42);
            g2.beginPath();
            g2.moveTo(35, 41);
            g2.lineTo(35, 16);
            g2.stroke();
            g2.beginPath();
            g2.moveTo(35, 16);
            g2.quadraticCurveTo(37, 24, 44, 27);
            g2.quadraticCurveTo(46, 31, 43, 36);
            g2.stroke();
          }
        });
      }

      function prerender() {
        // Sky, stage light, the case and every key at rest.
        base = sprite(W, H, dpr, (b) => {
          b.drawImage(kit.paintSky(W * dpr, H * dpr, { stars: 110, seed: 11 }), 0, 0, W, H);
          const stage = b.createRadialGradient(W / 2, top, 0, W / 2, top, W * 0.62);
          stage.addColorStop(0, 'rgba(125, 211, 252, .10)');
          stage.addColorStop(1, 'rgba(125, 211, 252, 0)');
          b.fillStyle = stage;
          b.fillRect(0, 0, W, top);
          // Case.
          const caseGrad = b.createLinearGradient(0, top - 18, 0, H);
          caseGrad.addColorStop(0, '#111a36');
          caseGrad.addColorStop(1, '#060a18');
          b.fillStyle = caseGrad;
          b.beginPath();
          b.roundRect(2, top - 18, W - 4, H - top + 30, 18);
          b.fill();
          b.fillStyle = 'rgba(255, 255, 255, .08)';
          b.fillRect(20, top - 18, W - 40, 1);
          // A rainbow rail, the colours of the keys below it.
          const rail = b.createLinearGradient(keys[0].x, 0, keys[COUNT - 1].x + keys[COUNT - 1].w, 0);
          for (let i = 0; i < COUNT; i += 4) rail.addColorStop(i / (COUNT - 1), `hsla(${hueOf(i)}, 90%, 65%, .75)`);
          rail.addColorStop(1, `hsla(${hueOf(COUNT - 1)}, 90%, 65%, .75)`);
          b.fillStyle = rail;
          b.fillRect(keys[0].x, top - 6, keys[COUNT - 1].x + keys[COUNT - 1].w - keys[0].x, 3);
          for (const k of keys) {
            if (k.black) continue;
            b.save();
            b.translate(k.x, k.y);
            paintWhite(b, k, null);
            b.restore();
          }
          // The keys tuck under the rail.
          const tuck = b.createLinearGradient(0, top, 0, top + 22);
          tuck.addColorStop(0, 'rgba(5, 8, 22, .55)');
          tuck.addColorStop(1, 'rgba(5, 8, 22, 0)');
          b.fillStyle = tuck;
          b.fillRect(0, top, W, 22);
          for (const k of blackKeys) {
            b.save();
            b.translate(k.x, k.y);
            paintBlack(b, k, null);
            b.restore();
          }
        });
        blackIdle = sprite(blackKeys[0].w, blackKeys[0].h, dpr, (b) => paintBlack(b, blackKeys[0], null));
        for (const k of keys) {
          k.litSprite = sprite(k.w, k.h, dpr, (b) => (k.black ? paintBlack(b, k, k.hue) : paintWhite(b, k, k.hue)));
          const rgb = hslRgb(k.hue, 92, 64);
          k.glow = kit.glow(70, rgb, 1);
          const bw = (k.black ? k.w * 1.7 : k.w * 1.5);
          const bh = top - 70;
          k.beamW = bw;
          k.beamH = bh;
          k.beam = sprite(bw, bh, dpr, (b) => {
            const v = b.createLinearGradient(0, bh, 0, 0);
            v.addColorStop(0, `rgba(${rgb}, .42)`);
            v.addColorStop(0.5, `rgba(${rgb}, .12)`);
            v.addColorStop(1, `rgba(${rgb}, 0)`);
            b.fillStyle = v;
            b.fillRect(0, 0, bw, bh);
            b.globalCompositeOperation = 'destination-in';
            const hz = b.createLinearGradient(0, 0, bw, 0);
            hz.addColorStop(0, 'rgba(0,0,0,0)');
            hz.addColorStop(0.5, 'rgba(0,0,0,1)');
            hz.addColorStop(1, 'rgba(0,0,0,0)');
            b.fillStyle = hz;
            b.fillRect(0, 0, bw, bh);
          });
          k.notes = [noteSprite(k.hue, false), noteSprite(k.hue, true)];
        }
      }

      // --------------------------------------------------------- draw --

      function draw(now) {
        if (!base) return;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.globalAlpha = 1;
        g.drawImage(base, 0, 0, W, H);
        let anyWhite = false;
        // Light rising from lit keys into the sky.
        g.globalCompositeOperation = 'lighter';
        for (const k of keys) {
          const a = lit[k.i];
          if (a <= 0) continue;
          g.globalAlpha = a;
          g.drawImage(k.beam, k.cx - k.beamW / 2, top - 6 - k.beamH, k.beamW, k.beamH);
        }
        g.globalCompositeOperation = 'source-over';
        for (const k of keys) {
          if (k.black || lit[k.i] <= 0) continue;
          anyWhite = true;
          g.globalAlpha = lit[k.i];
          g.drawImage(k.litSprite, k.x, k.y + (held[k.i] ? 2 : 0), k.w, k.h);
        }
        if (anyWhite) {
          g.globalAlpha = 1;
          for (const k of blackKeys) g.drawImage(blackIdle, k.x, k.y, k.w, k.h);
        }
        for (const k of blackKeys) {
          if (lit[k.i] <= 0) continue;
          g.globalAlpha = lit[k.i];
          g.drawImage(k.litSprite, k.x, k.y + (held[k.i] ? 2 : 0), k.w, k.h);
        }
        // A soft bloom where each lit key meets the rail.
        g.globalCompositeOperation = 'lighter';
        for (const k of keys) {
          const a = lit[k.i];
          if (a <= 0) continue;
          g.globalAlpha = a * 0.8;
          g.drawImage(k.glow, k.cx - 70, top - 74, 140, 140);
        }
        for (const p of particles) {
          const life = p.age / p.life;
          g.globalAlpha = clamp(Math.min(life * 6, (1 - life) * 1.6), 0, 1);
          const s = 64 * p.scale * (0.75 + life * 0.45);
          g.drawImage(p.sprite, p.x - s / 2, p.y - s / 2, s, s);
        }
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
      }

      let raf = 0;
      let last = 0;
      function frame(now) {
        raf = 0;
        const dt = Math.min(0.05, (now - last) / 1000 || 0);
        last = now;
        let busy = false;
        for (let n = flashes.length - 1; n >= 0; n--) {
          if (flashes[n].at <= now) {
            lit[flashes[n].i] = 1;
            spawn(flashes[n].i);
            flashes.splice(n, 1);
          }
        }
        if (flashes.length) busy = true;
        for (let i = 0; i < COUNT; i++) {
          if (held[i]) {
            lit[i] = 1;
            busy = true;
          } else if (lit[i] > 0) {
            lit[i] = Math.max(0, lit[i] - dt / FADE_S);
            busy = true;
          }
        }
        for (let n = particles.length - 1; n >= 0; n--) {
          const p = particles[n];
          p.age += dt;
          if (p.age >= p.life) {
            particles.splice(n, 1);
            continue;
          }
          p.y += p.vy * dt;
          p.x = p.x0 + Math.sin(p.age * p.wobble + p.phase) * 10 * (p.age / p.life + 0.3);
        }
        if (particles.length) busy = true;
        draw(now);
        if (busy) raf = requestAnimationFrame(frame);
      }
      function wake() {
        if (raf) return;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }

      function spawn(i) {
        const k = keys[i];
        if (!k || !k.notes) return;
        if (particles.length >= MAX_PARTICLES) particles.shift();
        const x0 = k.cx + (Math.random() - 0.5) * 12;
        particles.push({
          x0,
          x: x0,
          y: top - 26,
          vy: -(70 + Math.random() * 40),
          age: 0,
          life: 1.7 + Math.random() * 0.5,
          sprite: k.notes[Math.random() < 0.35 ? 1 : 0],
          scale: 0.85 + Math.random() * 0.3,
          wobble: 2 + Math.random() * 2,
          phase: Math.random() * 6.28,
        });
      }

      // ------------------------------------------------------ fingers --

      const fingers = new Map(); // pointerId -> key index or -1

      function press(i) {
        held[i]++;
        lit[i] = 1;
        if (heldVoice[i]) synth.release(heldVoice[i]);
        heldVoice[i] = synth.play(i, inst);
        spawn(i);
        wake();
      }
      function lift(i) {
        if (i < 0 || !held[i]) return;
        held[i]--;
        if (!held[i]) {
          synth.release(heldVoice[i]);
          heldVoice[i] = null;
        }
        wake();
      }
      const point = (e) => {
        const r = fc.canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };

      on(fc.canvas, 'pointerdown', (e) => {
        e.preventDefault();
        try {
          fc.canvas.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        const [x, y] = point(e);
        const i = keyAt(x, y);
        fingers.set(e.pointerId, i);
        if (i >= 0) press(i);
      });
      on(fc.canvas, 'pointermove', (e) => {
        if (!fingers.has(e.pointerId)) return;
        const [x, y] = point(e);
        const i = keyAt(x, y);
        const was = fingers.get(e.pointerId);
        if (i === was) return;
        fingers.set(e.pointerId, i);
        lift(was);
        if (i >= 0) press(i);
      });
      const up = (e) => {
        if (!fingers.has(e.pointerId)) return;
        lift(fingers.get(e.pointerId));
        fingers.delete(e.pointerId);
      };
      on(fc.canvas, 'pointerup', up);
      on(fc.canvas, 'pointercancel', up);
      on(fc.canvas, 'lostpointercapture', up);

      return () => {
        ac.abort();
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        synth.silence();
        fingers.clear();
        particles.length = 0;
        flashes.length = 0;
        fc.dispose();
        root.remove();
        ctx.setBusy(false);
      };
    },
  });
})();

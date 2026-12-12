/*
 * Draw: finger painting in flat, bright colours on a dark slate. One stroke
 * per finger, so several children can draw at once. A rainbow brush, three
 * sizes, and a clear button that asks twice. The picture is kept for next time.
 *
 * Built for the Pi: every stroke is plain opaque paint with source-over, drawn
 * straight onto the one canvas as the finger moves. Each pointer event draws
 * only its own new piece, as one path (coalesced points included), so there
 * are no blend modes, no glow passes and no full-canvas redraws while drawing.
 */
(() => {
  'use strict';

  const COLORS = [
    { name: 'white', css: '#f3ead6' },
    { name: 'red', css: '#ef4444' },
    { name: 'orange', css: '#f97316' },
    { name: 'yellow', css: '#facc15' },
    { name: 'green', css: '#84cc16' },
    { name: 'blue', css: '#38bdf8' },
    { name: 'purple', css: '#a78bfa' },
    { name: 'pink', css: '#f472b6' },
  ];
  const RAINBOW = COLORS.length; // the ninth swatch
  const SIZES = [5, 11, 22];
  const SAVE_KEY = 'picture';
  const MAX_SAVE = 900_000; // characters of dataURL
  const IDLE_SAVE_MS = 4000;
  const CONFIRM_MS = 3200;
  const SOUND_EVERY_MS = 50; // brush sound follows the speed, at most 20 times a second

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rainbowAt = (h) => `hsl(${Math.round(h) % 360} 90% 62%)`;

  const ICON_CLEAR =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4.8h6V7"/><path d="M6.5 7l1 12.5h9l1-12.5"/></svg>';

  NNApps.register({
    id: 'draw',
    mount(el, ctx) {
      const { sound, palette, store } = ctx;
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
        clearTimeout(id);
        timers.delete(id);
      };
      ctx.setBusy(true);

      let colorIdx = clamp(Math.floor(Number(store.get('color', 5))) || 0, 0, RAINBOW);
      let sizeIdx = clamp(Math.floor(Number(store.get('size', 1))) || 0, 0, SIZES.length - 1);
      const SLATE = palette.sky;

      const root = document.createElement('div');
      root.style.cssText = `position:relative;width:100%;height:100%;overflow:hidden;background:${SLATE};font-family:${palette.font};color:${palette.ink};user-select:none;-webkit-user-select:none;touch-action:none;`;
      el.appendChild(root);
      on(root, 'contextmenu', (e) => e.preventDefault());

      // ------------------------------------------------------- canvas --

      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
      root.appendChild(canvas);
      const g = canvas.getContext('2d', { alpha: false }); // opaque: cheaper to composite
      let W = 0;
      let H = 0;
      let dpr = 1;
      let rect = { left: 0, top: 0 };

      function paintBackground() {
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.fillStyle = SLATE;
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.restore();
      }

      function resize() {
        const w = root.clientWidth;
        const h = root.clientHeight;
        if (!w || !h) return;
        const r = canvas.getBoundingClientRect();
        rect = { left: r.left, top: r.top };
        const nd = Math.min(2, window.devicePixelRatio || 1);
        if (w === W && h === H && nd === dpr) return;
        // Keep the picture across a resize.
        let old = null;
        if (W && H) {
          old = document.createElement('canvas');
          old.width = canvas.width;
          old.height = canvas.height;
          old.getContext('2d').drawImage(canvas, 0, 0);
        }
        W = w;
        H = h;
        dpr = nd;
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        paintBackground();
        if (old) g.drawImage(old, 0, 0);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.lineCap = 'round';
        g.lineJoin = 'round';
      }
      resize();
      const observer = new ResizeObserver(() => resize());
      observer.observe(root);

      // ---------------------------------------------------------- hint --

      const hint = document.createElement('div');
      hint.style.cssText =
        'position:absolute;left:0;right:0;top:38%;transform:translateY(-50%);text-align:center;pointer-events:none;transition:opacity .5s ease;' +
        `font:600 28px ${palette.font};color:${palette.faint};letter-spacing:.01em;`;
      hint.innerHTML =
        `<svg viewBox="0 0 48 48" width="64" height="64" fill="none" stroke="${palette.faint}" stroke-width="3" stroke-linecap="round" style="display:block;margin:0 auto 12px"><path d="M8 34c6-10 12-14 16-8s8 4 16-10"/></svg>Crtaj prstom`;
      root.appendChild(hint);

      // A picture from last time.
      let blank = true;
      const saved = store.get(SAVE_KEY, null);
      if (typeof saved === 'string' && saved.startsWith('data:image/')) {
        const img = new Image();
        img.onload = () => {
          if (disposed || !blank) return;
          g.save();
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.drawImage(img, 0, 0, canvas.width, canvas.height);
          g.restore();
          blank = false;
        };
        img.onerror = () => {
          if (!disposed && blank) hint.style.opacity = '1';
        };
        hint.style.opacity = '0';
        img.src = saved;
      }

      // ---------------------------------------------------------- tray --

      const tray = document.createElement('div');
      tray.style.cssText =
        'position:absolute;left:50%;bottom:8px;transform:translateX(-50%);display:flex;align-items:center;gap:4px;padding:4px 10px;' +
        `background:${palette.sky2};border:1.5px solid ${palette.faint};border-radius:40px;z-index:2;`;
      root.appendChild(tray);
      const divider = () => {
        const d = document.createElement('div');
        d.style.cssText = `width:1.5px;height:40px;background:${palette.faint};margin:0 8px;`;
        tray.appendChild(d);
      };
      const button = (w) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.style.cssText =
          `position:relative;width:${w}px;height:64px;border:0;padding:0;background:transparent;cursor:pointer;outline:none;` +
          '-webkit-tap-highlight-color:transparent;display:flex;align-items:center;justify-content:center;border-radius:32px;';
        tray.appendChild(b);
        return b;
      };

      const sizeButtons = SIZES.map((s, n) => {
        const b = button(60);
        const dot = document.createElement('span');
        const d = 8 + n * 9;
        dot.style.cssText = `display:block;width:${d}px;height:${d}px;border-radius:50%;`;
        b.appendChild(dot);
        on(b, 'pointerdown', (e) => {
          e.preventDefault();
          sizeIdx = n;
          store.set('size', n);
          sound.ui.tap();
          paintTray();
        });
        return { b, dot };
      });
      divider();
      const swatches = [...COLORS, null].map((c, n) => {
        const b = button(60);
        const dot = document.createElement('span');
        dot.style.cssText = 'display:block;width:40px;height:40px;border-radius:50%;transition:transform .15s ease;';
        dot.style.background = c
          ? c.css
          : 'conic-gradient(#ef4444 0 60deg, #f97316 0 120deg, #facc15 0 180deg, #84cc16 0 240deg, #38bdf8 0 300deg, #a78bfa 0 360deg)';
        b.appendChild(dot);
        on(b, 'pointerdown', (e) => {
          e.preventDefault();
          colorIdx = n;
          store.set('color', n);
          sound.chime(sound.penta(n, 67), { vol: 0.09, dur: 0.5, echo: 0.2 }); // the brush dips in the pot: the voice's paint blob
          paintTray();
        });
        return { b, dot };
      });
      divider();
      const clearBtn = button(132);
      clearBtn.style.cssText +=
        `gap:8px;border:1.5px solid ${palette.faint};color:${palette.dim};font:600 19px ${palette.font};` +
        'transition:background .2s ease, border-color .2s ease, color .2s ease;margin-left:2px;';
      clearBtn.innerHTML = `${ICON_CLEAR}<span>Obriši</span>`;

      const bubble = document.createElement('div');
      bubble.textContent = 'Dodirni još jednom da obrišeš';
      bubble.style.cssText =
        'position:absolute;bottom:92px;padding:12px 20px;border-radius:24px;white-space:nowrap;pointer-events:none;z-index:3;' +
        `background:${palette.coral};color:#fff;font:600 19px ${palette.font};` +
        'opacity:0;transform:translateY(8px);transition:opacity .2s ease, transform .2s ease;';
      root.appendChild(bubble);

      function paintTray() {
        const cur = colorIdx === RAINBOW ? palette.white : COLORS[colorIdx].css;
        sizeButtons.forEach(({ dot }, n) => {
          const sel = n === sizeIdx;
          dot.style.background = sel ? cur : palette.dim;
          dot.style.boxShadow = sel ? `0 0 0 3px ${palette.sky2}, 0 0 0 5.5px ${palette.white}` : 'none';
        });
        swatches.forEach(({ dot }, n) => {
          const sel = n === colorIdx;
          dot.style.boxShadow = sel ? `0 0 0 3px ${palette.sky2}, 0 0 0 6px ${palette.white}` : 'none';
          dot.style.transform = sel ? 'scale(1.08)' : 'scale(.92)';
        });
      }
      paintTray();

      // ---------------------------------------------------- clear twice --

      let armed = 0;
      let pulse = null;
      let clearing = false;
      function disarm() {
        if (armed) cancel(armed);
        armed = 0;
        if (pulse) pulse.cancel();
        pulse = null;
        bubble.style.opacity = '0';
        bubble.style.transform = 'translateY(8px)';
        clearBtn.style.background = 'transparent';
        clearBtn.style.borderColor = palette.faint;
        clearBtn.style.color = palette.dim;
      }
      on(clearBtn, 'pointerdown', (e) => {
        e.preventDefault();
        if (clearing) return;
        if (!armed) {
          // Tap-tap on the slate: are you sure?
          sound.noise({ type: 'lowpass', freq: 900, dur: 0.05, vol: 0.3, attack: 0.008 });
          sound.noise({ type: 'lowpass', freq: 800, dur: 0.05, vol: 0.26, attack: 0.008, when: 0.11 });
          const r = clearBtn.getBoundingClientRect();
          const box = root.getBoundingClientRect();
          bubble.style.right = `${Math.max(8, box.right - r.right - 6)}px`;
          bubble.style.opacity = '1';
          bubble.style.transform = 'translateY(0)';
          clearBtn.style.background = palette.coral;
          clearBtn.style.borderColor = palette.coral;
          clearBtn.style.color = '#fff';
          pulse = clearBtn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.07)' }, { transform: 'scale(1)' }], {
            duration: 800,
            iterations: Infinity,
            easing: 'ease-in-out',
          });
          armed = later(disarm, CONFIRM_MS);
          return;
        }
        disarm();
        clearAll();
      });

      function clearAll() {
        clearing = true;
        for (const s of strokes.values()) s.dead = true;
        strokes.clear();
        brushIdle();
        // A soft whoosh, high to low, as the picture fades away.
        sound.noise({ dur: 0.75, vol: 0.13, type: 'bandpass', freq: 2800, sweep: 260, q: 0.9, attack: 0.14, echo: 0.15 });
        sound.noise({ dur: 0.5, vol: 0.08, type: 'lowpass', freq: 1200, sweep: 300, attack: 0.1, when: 0.15 }); // a wet sponge
        const fadeOut = canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 550, easing: 'ease-in', fill: 'forwards' });
        fadeOut.onfinish = () => {
          if (disposed) return;
          paintBackground();
          blank = true;
          dirty = false;
          if (saveTimer) cancel(saveTimer);
          saveTimer = 0;
          store.set(SAVE_KEY, null);
          fadeOut.cancel();
          hint.style.opacity = '1';
          clearing = false;
        };
      }

      // ---------------------------------------------------- brush sound --

      let noise = null; // { src, filter, gain, pan, out }
      let noiseStop = 0;
      let lastSound = 0;
      function brushStart() {
        if (noiseStop) cancel(noiseStop);
        noiseStop = 0;
        if (noise || sound.muted()) return;
        const a = sound.context();
        if (!a) return;
        const buf = a.createBuffer(1, a.sampleRate, a.sampleRate);
        const d = buf.getChannelData(0);
        // Gently pinkish noise: softer than white, like a brush on paper.
        let last = 0;
        for (let i = 0; i < d.length; i++) {
          last = last * 0.6 + (Math.random() * 2 - 1) * 0.4;
          d[i] = last;
        }
        const src = a.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filter = a.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1400;
        filter.Q.value = 0.7;
        const gain = a.createGain();
        gain.gain.value = 0;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(sound.output());
        src.start();
        noise = { src, filter, gain };
      }
      function brushMove(speed, now) {
        if (!noise || now - lastSound < SOUND_EVERY_MS) return;
        lastSound = now;
        const t = sound.context().currentTime;
        const k = clamp(speed / 1800, 0, 1);
        noise.gain.gain.cancelScheduledValues(t);
        noise.gain.gain.setTargetAtTime(0.012 + k * 0.085, t, 0.03);
        // If the finger stops moving, the sound settles by itself.
        noise.gain.gain.setTargetAtTime(0, t + 0.12, 0.1);
        noise.filter.frequency.setTargetAtTime(900 + k * 2600, t, 0.05);
      }
      function brushIdle() {
        if (!noise) return;
        const t = sound.context().currentTime;
        noise.gain.gain.cancelScheduledValues(t);
        noise.gain.gain.setTargetAtTime(0, t, 0.05);
        if (!noiseStop) noiseStop = later(stopNoise, 900);
      }
      function stopNoise() {
        noiseStop = 0;
        if (!noise) return;
        const n = noise;
        noise = null;
        // Fade to silence before stopping, so a lifted or closed brush never clicks.
        const t = sound.context().currentTime;
        n.gain.gain.cancelScheduledValues(t);
        n.gain.gain.setTargetAtTime(0, t, 0.012);
        n.src.onended = () => {
          n.src.disconnect();
          n.filter.disconnect();
          n.gain.disconnect();
        };
        try {
          n.src.stop(t + 0.08);
        } catch {
          n.src.onended();
        }
      }

      // ------------------------------------------------------ strokes --

      const strokes = new Map(); // pointerId -> stroke
      let hue = Math.random() * 360;
      let dirty = false;
      let saveTimer = 0;

      const pos = (e) => [e.clientX - rect.left, e.clientY - rect.top];

      on(canvas, 'pointerdown', (e) => {
        e.preventDefault();
        if (clearing) return;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        if (armed) disarm();
        const r = canvas.getBoundingClientRect();
        rect = { left: r.left, top: r.top };
        const [x, y] = pos(e);
        const rainbow = colorIdx === RAINBOW;
        const stroke = { rainbow, css: rainbow ? null : COLORS[colorIdx].css, hue, size: SIZES[sizeIdx], px: x, py: y, mx: x, my: y, t: e.timeStamp, speed: 0, dead: false };
        strokes.set(e.pointerId, stroke);
        // A dot where the finger lands.
        g.fillStyle = rainbow ? rainbowAt(stroke.hue) : stroke.css;
        g.beginPath();
        g.arc(x, y, stroke.size / 2, 0, Math.PI * 2);
        g.fill();
        if (blank) {
          blank = false;
          hint.style.opacity = '0';
        }
        dirty = true;
        if (saveTimer) cancel(saveTimer);
        saveTimer = 0;
        brushStart();
      });

      on(canvas, 'pointermove', (e) => {
        const s = strokes.get(e.pointerId);
        if (!s || s.dead) return;
        const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
        const events = list.length ? list : [e];
        // Every new point of this event goes into one path: one stroke() call.
        g.beginPath();
        g.moveTo(s.mx, s.my);
        let moved = 0;
        for (const ev of events) {
          const [x, y] = pos(ev);
          const dist = Math.hypot(x - s.px, y - s.py);
          if (dist < 1.5) continue;
          const mx = (s.px + x) / 2;
          const my = (s.py + y) / 2;
          g.quadraticCurveTo(s.px, s.py, mx, my);
          const dt = Math.max(4, ev.timeStamp - s.t);
          s.speed = s.speed * 0.6 + ((dist / dt) * 1000) * 0.4;
          s.t = ev.timeStamp;
          s.mx = mx;
          s.my = my;
          s.px = x;
          s.py = y;
          moved += dist;
        }
        if (!moved) return;
        g.strokeStyle = s.rainbow ? rainbowAt(s.hue) : s.css;
        g.lineWidth = s.size;
        g.stroke();
        if (s.rainbow) {
          s.hue = (s.hue + moved * 0.5) % 360;
          hue = s.hue;
        }
        let fastest = 0;
        for (const o of strokes.values()) fastest = Math.max(fastest, o.speed);
        brushMove(fastest, e.timeStamp);
      });

      const end = (e) => {
        const s = strokes.get(e.pointerId);
        if (!s) return;
        strokes.delete(e.pointerId);
        if (!s.dead) {
          g.beginPath();
          g.moveTo(s.mx, s.my);
          g.lineTo(s.px, s.py);
          g.strokeStyle = s.rainbow ? rainbowAt(s.hue) : s.css;
          g.lineWidth = s.size;
          g.stroke();
        }
        if (!strokes.size) {
          brushIdle();
          saveTimer = later(saveSoon, IDLE_SAVE_MS);
        }
      };
      on(canvas, 'pointerup', end);
      on(canvas, 'pointercancel', end);
      on(canvas, 'lostpointercapture', end);

      // ----------------------------------------------------------- save --

      /** While open: encode off the main thread (toBlob), so nothing stutters. */
      function saveSoon() {
        saveTimer = 0;
        if (!dirty || clearing || strokes.size) return;
        if (blank) {
          dirty = false;
          store.set(SAVE_KEY, null);
          return;
        }
        canvas.toBlob(
          (blob) => {
            if (disposed || !blob || strokes.size || clearing) return;
            const reader = new FileReader();
            reader.onload = () => {
              if (disposed || strokes.size || clearing) return;
              const url = String(reader.result || '');
              if (url && url.length <= MAX_SAVE) {
                store.set(SAVE_KEY, url);
                dirty = false;
              }
            };
            reader.readAsDataURL(blob);
          },
          'image/webp',
          0.82,
        );
      }
      /** On close: synchronous, it is the last chance. */
      function saveNow() {
        if (!dirty || clearing) return;
        dirty = false;
        if (blank) {
          store.set(SAVE_KEY, null);
          return;
        }
        let url = '';
        try {
          url = canvas.toDataURL('image/webp', 0.82);
          if (!url.startsWith('data:image/webp') || url.length > MAX_SAVE) url = canvas.toDataURL('image/jpeg', 0.72);
        } catch {
          url = '';
        }
        if (url && url.length <= MAX_SAVE) store.set(SAVE_KEY, url);
      }

      return () => {
        if (saveTimer) cancel(saveTimer);
        saveNow();
        disposed = true;
        ac.abort();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        if (pulse) pulse.cancel();
        stopNoise();
        strokes.clear();
        observer.disconnect();
        root.remove();
        ctx.setBusy(false);
      };
    },
  });
})();

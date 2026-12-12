/*
 * Whiteboard: one big free-form board for the family. Write anywhere, with
 * marker pens in five colours and two sizes, and a big round eraser. The tools
 * sit in a slim tray at the bottom that tucks away, and the board saves
 * itself, so messages survive a reboot. Several people can write at once,
 * one stroke per finger.
 *
 * Ink is slightly see-through, like a real marker. Each stroke is drawn opaque
 * on its own layer while the finger moves (so its overlapping pieces never
 * leave darker dots), and is laid onto the board at the ink's opacity when the
 * finger lifts.
 */
(() => {
  'use strict';

  const INKS = [
    { name: 'black', css: '#1e2230' },
    { name: 'blue', css: '#1f52d6' },
    { name: 'red', css: '#d42f2f' },
    { name: 'green', css: '#178049' },
    { name: 'orange', css: '#ec6a10' },
  ];
  const SIZES = [4.5, 11];
  const ERASER = 64; // the eraser's diameter
  const INK_ALPHA = 0.88;
  const SAVE_MS = 1500;
  const MAX_SAVE = 950_000; // characters of dataURL
  const MAX_LIVE = 6;
  const CONFIRM_MS = 3200;
  const BOARD = '#fbf8f2';
  const TRAY = '#ebe5d9';
  const TRAY_LINE = '#d5ccba';
  const TOOL_INK = '#2a2f3d';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const ERASER_SVG =
    '<svg viewBox="0 0 40 40" width="40" height="40" style="display:block"><g transform="rotate(-30 20 20)">' +
    '<rect x="6" y="11" width="28" height="12" rx="2.5" fill="#3d5a99"/>' +
    '<rect x="6" y="23" width="28" height="7" rx="1.5" fill="#cfc6b4"/>' +
    '</g></svg>';
  const ICON_CLEAR =
    '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4.8h6V7"/><path d="M6.5 7l1 12.5h9l1-12.5"/></svg>';
  const ICON_TUCK =
    '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></svg>';
  const ICON_UNTUCK =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 14.5l6-6 6 6"/></svg>';

  NNApps.register({
    id: 'whiteboard',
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

      const prefs = store.get('prefs', null) || {};
      let inkIdx = clamp(Math.floor(Number(prefs.ink) || 0), 0, INKS.length - 1);
      let sizeIdx = clamp(Math.floor(Number(prefs.size) || 0), 0, SIZES.length - 1);
      let tucked = prefs.tucked === true;
      let erasing = false;
      const savePrefs = () => store.set('prefs', { ink: inkIdx, size: sizeIdx, tucked });

      // ------------------------------------------------------------ dom --

      const root = document.createElement('div');
      root.style.cssText =
        `position:relative;width:100%;height:100%;overflow:hidden;background:${BOARD};` +
        `font-family:${palette.font};user-select:none;-webkit-user-select:none;touch-action:none;`;
      el.appendChild(root);
      on(root, 'contextmenu', (e) => e.preventDefault());

      // The board is the whole screen.
      const boardEl = document.createElement('div');
      boardEl.style.cssText = `position:absolute;inset:0;overflow:hidden;background:${BOARD};`;
      root.appendChild(boardEl);
      const page = (() => {
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
        boardEl.appendChild(canvas);
        return { canvas, g: canvas.getContext('2d'), dirty: false };
      })();
      const pool = []; // live stroke layers

      // ------------------------------------------------------------ tray --

      const tray = document.createElement('div');
      tray.style.cssText =
        'position:absolute;left:50%;bottom:8px;display:flex;align-items:center;padding:4px 6px;z-index:2;' +
        `background:${TRAY};border:1.5px solid ${TRAY_LINE};border-radius:40px;` +
        'transition:transform .28s cubic-bezier(.2,.7,.2,1), opacity .2s ease;';
      root.appendChild(tray);
      const divider = () => {
        const d = document.createElement('div');
        d.style.cssText = `width:1.5px;height:36px;background:${TRAY_LINE};margin:0 6px;flex:none;`;
        tray.appendChild(d);
      };
      const btn = (parent, css = '') => {
        const b = document.createElement('button');
        b.type = 'button';
        b.style.cssText =
          'position:relative;width:64px;height:64px;flex:none;border:0;padding:0;background:transparent;cursor:pointer;outline:none;' +
          `-webkit-tap-highlight-color:transparent;display:flex;align-items:center;justify-content:center;border-radius:32px;color:${TOOL_INK};${css}`;
        parent.appendChild(b);
        return b;
      };
      const ringOf = (sel) => (sel ? `0 0 0 3px ${TRAY}, 0 0 0 6px ${TOOL_INK}` : 'none');

      const inkDots = INKS.map((ink, n) => {
        const b = btn(tray);
        const dot = document.createElement('span');
        dot.style.cssText = `display:block;width:38px;height:38px;border-radius:50%;background:${ink.css};transition:transform .15s ease;`;
        b.appendChild(dot);
        on(b, 'pointerdown', (e) => {
          e.preventDefault();
          inkIdx = n;
          erasing = false;
          savePrefs();
          sound.tone({ freq: 1320, dur: 0.06, vol: 0.06, echo: 0, attack: 0.002 });
          paintTools();
        });
        return dot;
      });
      divider();
      const sizeDots = SIZES.map((s, n) => {
        const b = btn(tray);
        const disc = document.createElement('span');
        disc.style.cssText = `width:38px;height:38px;border-radius:50%;background:${BOARD};display:flex;align-items:center;justify-content:center;`;
        const dot = document.createElement('span');
        const d = n ? 16 : 7;
        dot.style.cssText = `width:${d}px;height:${d}px;border-radius:50%;`;
        disc.appendChild(dot);
        b.appendChild(disc);
        on(b, 'pointerdown', (e) => {
          e.preventDefault();
          sizeIdx = n;
          erasing = false;
          savePrefs();
          sound.ui.tap();
          paintTools();
        });
        return { disc, dot };
      });
      const eraserBtn = btn(tray);
      const eraserIcon = document.createElement('span');
      eraserIcon.style.cssText = `display:flex;width:44px;height:44px;border-radius:50%;align-items:center;justify-content:center;background:${BOARD};`;
      eraserIcon.innerHTML = ERASER_SVG;
      eraserBtn.appendChild(eraserIcon);
      on(eraserBtn, 'pointerdown', (e) => {
        e.preventDefault();
        erasing = true;
        sound.noise({ dur: 0.12, vol: 0.05, type: 'bandpass', freq: 900, q: 0.8, attack: 0.02 });
        paintTools();
      });
      divider();
      const clearBtn = btn(tray, 'transition:background .2s ease, color .2s ease;');
      clearBtn.innerHTML = ICON_CLEAR;
      clearBtn.setAttribute('aria-label', 'Clear the board');
      const tuckBtn = btn(tray);
      tuckBtn.innerHTML = ICON_TUCK;
      tuckBtn.setAttribute('aria-label', 'Hide the tools');

      // Tucked away, the tray leaves a small tab showing the pen in hand.
      const tab = btn(root, `position:absolute;left:50%;bottom:8px;width:96px;margin-left:-48px;gap:6px;z-index:2;background:${TRAY};border:1.5px solid ${TRAY_LINE};box-sizing:border-box;transition:transform .28s cubic-bezier(.2,.7,.2,1), opacity .2s ease;`);
      tab.setAttribute('aria-label', 'Show the tools');
      const tabPen = document.createElement('span');
      tabPen.style.cssText = 'display:flex;width:30px;height:30px;border-radius:50%;align-items:center;justify-content:center;overflow:hidden;';
      tab.appendChild(tabPen);
      tab.insertAdjacentHTML('beforeend', ICON_UNTUCK);

      const bubble = document.createElement('div');
      bubble.textContent = 'Tap again to clear the board';
      bubble.style.cssText =
        'position:absolute;bottom:92px;padding:12px 20px;border-radius:24px;white-space:nowrap;pointer-events:none;z-index:3;' +
        `background:${palette.coral};color:#fff;font:600 19px ${palette.font};` +
        'opacity:0;transform:translateY(8px);transition:opacity .2s ease, transform .2s ease;';
      root.appendChild(bubble);

      function paintTools() {
        inkDots.forEach((dot, n) => {
          const sel = !erasing && n === inkIdx;
          dot.style.boxShadow = ringOf(sel);
          dot.style.transform = sel ? 'scale(1.06)' : 'scale(.9)';
        });
        sizeDots.forEach(({ disc, dot }, n) => {
          const sel = !erasing && n === sizeIdx;
          dot.style.background = INKS[inkIdx].css;
          disc.style.boxShadow = ringOf(sel);
          disc.style.opacity = erasing ? '.55' : '1';
        });
        eraserIcon.style.boxShadow = ringOf(erasing);
        tabPen.innerHTML = erasing ? ERASER_SVG.replace('width="40" height="40"', 'width="30" height="30"') : '';
        tabPen.style.background = erasing ? 'transparent' : INKS[inkIdx].css;
      }

      function placeTray(animate) {
        tray.style.transition = animate ? '' : 'none';
        tab.style.transition = animate ? '' : 'none';
        tray.style.transform = tucked ? 'translate(-50%, calc(100% + 16px))' : 'translate(-50%, 0)';
        tray.style.pointerEvents = tucked ? 'none' : '';
        tab.style.transform = tucked ? 'translateY(0)' : 'translateY(calc(100% + 16px))';
        tab.style.pointerEvents = tucked ? '' : 'none';
        if (!animate) {
          void tray.offsetWidth;
          tray.style.transition = '';
          tab.style.transition = '';
        }
      }
      function setTucked(v) {
        if (tucked === v) return;
        tucked = v;
        if (tucked && armed) disarm();
        savePrefs();
        placeTray(true);
        sound.noise({ dur: 0.16, vol: 0.05, type: 'bandpass', freq: tucked ? 1400 : 700, sweep: tucked ? 600 : 1500, q: 0.8, attack: 0.02 });
      }
      on(tuckBtn, 'pointerdown', (e) => {
        e.preventDefault();
        setTucked(true);
      });
      on(tab, 'pointerdown', (e) => {
        e.preventDefault();
        setTucked(false);
      });

      // ---------------------------------------------------------- sizing --

      let BW = 0;
      let BH = 0;
      let dpr = 1;
      let origin = { left: 0, top: 0 };

      function fitPage(p, w, h) {
        let old = null;
        if (p.canvas.width && p.sized) {
          old = document.createElement('canvas');
          old.width = p.canvas.width;
          old.height = p.canvas.height;
          old.getContext('2d').drawImage(p.canvas, 0, 0);
        }
        p.canvas.width = Math.round(w * dpr);
        p.canvas.height = Math.round(h * dpr);
        p.sized = true;
        if (old) p.g.drawImage(old, 0, 0, p.canvas.width, p.canvas.height);
        p.g.setTransform(dpr, 0, 0, dpr, 0, 0);
        p.g.lineCap = 'round';
        p.g.lineJoin = 'round';
      }

      function resize() {
        const w = boardEl.clientWidth;
        const h = boardEl.clientHeight;
        const r = boardEl.getBoundingClientRect();
        origin = { left: r.left, top: r.top };
        if (!w || !h) return;
        const nd = Math.min(2, window.devicePixelRatio || 1);
        if (w === BW && h === BH && nd === dpr) return;
        BW = w;
        BH = h;
        dpr = nd;
        fitPage(page, w, h);
        for (const l of pool) {
          l.canvas.width = Math.round(w * dpr);
          l.canvas.height = Math.round(h * dpr);
          l.g.setTransform(dpr, 0, 0, dpr, 0, 0);
          l.g.lineCap = 'round';
          l.g.lineJoin = 'round';
        }
      }
      resize();
      const observer = new ResizeObserver(() => resize());
      observer.observe(boardEl);

      // ------------------------------------------------------ saved board --

      const SAVE_KEY = 'board';
      let saved = store.get(SAVE_KEY, undefined);
      if (saved === undefined) {
        // From the three-board version: the Notes board becomes the board.
        const notes = store.get('board-notes', null);
        if (typeof notes === 'string' && notes.startsWith('data:image/')) {
          saved = notes;
          store.set(SAVE_KEY, notes);
        }
      }
      if (typeof saved === 'string' && saved.startsWith('data:image/')) {
        const img = new Image();
        img.onload = () => {
          if (disposed) return;
          // Underneath anything written while it loaded.
          const p = page;
          p.g.save();
          p.g.setTransform(1, 0, 0, 1, 0, 0);
          p.g.globalCompositeOperation = 'destination-over';
          p.g.drawImage(img, 0, 0, p.canvas.width, p.canvas.height);
          p.g.restore();
        };
        img.src = saved;
      }

      let saveTimer = 0;
      function scheduleSave() {
        if (saveTimer) cancel(saveTimer);
        saveTimer = later(saveDirty, SAVE_MS);
      }
      function saveDirty() {
        if (saveTimer) cancel(saveTimer);
        saveTimer = 0;
        const p = page;
        if (!p.dirty) return;
        p.dirty = false;
        let url = '';
        try {
          url = p.canvas.toDataURL('image/png');
          if (url.length > MAX_SAVE) url = p.canvas.toDataURL('image/webp', 0.9);
          if (url.length > MAX_SAVE) url = p.canvas.toDataURL('image/webp', 0.7);
        } catch {
          url = '';
        }
        if (url && url.length <= MAX_SAVE) store.set(SAVE_KEY, url);
      }

      // ---------------------------------------------------------- sounds --

      let noiseBuf = null;
      /** A looping filtered noise that follows the pen: squeak or wipe. */
      function scrubber({ q, low, high, peak }) {
        let n = null;
        let stopTimer = 0;
        const start = () => {
          if (stopTimer) cancel(stopTimer);
          stopTimer = 0;
          if (n || sound.muted()) return;
          const a = sound.context();
          if (!a) return;
          if (!noiseBuf) {
            noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
            const d = noiseBuf.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
          }
          const src = a.createBufferSource();
          src.buffer = noiseBuf;
          src.loop = true;
          const filter = a.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = low;
          filter.Q.value = q;
          const gain = a.createGain();
          gain.gain.value = 0;
          let out = gain;
          let pan = null;
          if (a.createStereoPanner) {
            pan = a.createStereoPanner();
            gain.connect(pan);
            out = pan;
          }
          src.connect(filter);
          filter.connect(gain);
          out.connect(sound.output());
          src.start(0, Math.random() * 0.8);
          n = { src, filter, gain, pan, out };
        };
        const move = (speed, x) => {
          if (!n) return;
          const t = sound.context().currentTime;
          const k = clamp(speed / 1400, 0, 1);
          n.gain.gain.cancelScheduledValues(t);
          n.gain.gain.setTargetAtTime(peak * (0.12 + 0.88 * k), t, 0.025);
          n.gain.gain.setTargetAtTime(0, t + 0.08, 0.08);
          n.filter.frequency.setTargetAtTime(low + (high - low) * k, t, 0.04);
          if (n.pan) n.pan.pan.setTargetAtTime(clamp((x / (BW || 1) - 0.5) * 1.2, -0.8, 0.8), t, 0.05);
        };
        const stopNow = () => {
          stopTimer = 0;
          if (!n) return;
          const s = n;
          n = null;
          const t = sound.context().currentTime;
          s.gain.gain.cancelScheduledValues(t);
          s.gain.gain.setTargetAtTime(0, t, 0.012);
          s.src.onended = () => {
            s.src.disconnect();
            s.filter.disconnect();
            s.gain.disconnect();
            s.out.disconnect();
          };
          try {
            s.src.stop(t + 0.08);
          } catch {
            s.src.onended();
          }
        };
        const idle = () => {
          if (!n) return;
          const t = sound.context().currentTime;
          n.gain.gain.cancelScheduledValues(t);
          n.gain.gain.setTargetAtTime(0, t, 0.04);
          if (!stopTimer) stopTimer = later(stopNow, 800);
        };
        return { start, move, idle, stop: stopNow };
      }
      const squeak = scrubber({ q: 6, low: 2300, high: 3900, peak: 0.05 });
      const wipe = scrubber({ q: 0.7, low: 450, high: 1100, peak: 0.12 });

      // --------------------------------------------------------- strokes --

      const strokes = new Map(); // pointerId -> stroke

      function takeLayer() {
        let l = pool.find((x) => !x.busy);
        if (!l) {
          if (pool.length >= MAX_LIVE) return null;
          const canvas = document.createElement('canvas');
          canvas.style.cssText = `position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:${INK_ALPHA};`;
          canvas.width = Math.round(BW * dpr);
          canvas.height = Math.round(BH * dpr);
          boardEl.appendChild(canvas);
          const g = canvas.getContext('2d');
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
          g.lineCap = 'round';
          g.lineJoin = 'round';
          l = { canvas, g, busy: false };
          pool.push(l);
        }
        l.busy = true;
        return l;
      }

      function segment(s, ax, ay, cx, cy, bx, by, curve) {
        const g = s.layer ? s.layer.g : s.page.g;
        g.beginPath();
        g.moveTo(ax, ay);
        if (curve) g.quadraticCurveTo(cx, cy, bx, by);
        else g.lineTo(bx, by);
        if (s.erase) {
          g.globalCompositeOperation = 'destination-out';
          g.strokeStyle = '#000';
          g.lineWidth = ERASER;
          g.stroke();
          g.globalCompositeOperation = 'source-over';
        } else {
          g.strokeStyle = s.ink;
          g.lineWidth = s.size;
          if (!s.layer) g.globalAlpha = INK_ALPHA;
          g.stroke();
          g.globalAlpha = 1;
        }
        const pad = (s.erase ? ERASER : s.size) / 2 + 2;
        s.x0 = Math.min(s.x0, ax - pad, bx - pad, cx - pad);
        s.y0 = Math.min(s.y0, ay - pad, by - pad, cy - pad);
        s.x1 = Math.max(s.x1, ax + pad, bx + pad, cx + pad);
        s.y1 = Math.max(s.y1, ay + pad, by + pad, cy + pad);
      }

      /** Lays a finished stroke onto its board at the ink's opacity. */
      function commit(s) {
        if (!s.layer) return;
        const l = s.layer;
        s.layer = null;
        const x = clamp(Math.floor(s.x0), 0, BW);
        const y = clamp(Math.floor(s.y0), 0, BH);
        const w = clamp(Math.ceil(s.x1), 0, BW) - x;
        const h = clamp(Math.ceil(s.y1), 0, BH) - y;
        if (w > 0 && h > 0 && !s.dead) {
          const g = s.page.g;
          g.save();
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.globalAlpha = INK_ALPHA;
          g.drawImage(l.canvas, x * dpr, y * dpr, w * dpr, h * dpr, x * dpr, y * dpr, w * dpr, h * dpr);
          g.restore();
        }
        l.g.save();
        l.g.setTransform(1, 0, 0, 1, 0, 0);
        l.g.clearRect(0, 0, l.canvas.width, l.canvas.height);
        l.g.restore();
        l.busy = false;
      }

      function ring(x, y) {
        const r = document.createElement('div');
        r.style.cssText =
          `position:absolute;left:0;top:0;width:${ERASER}px;height:${ERASER}px;margin:-${ERASER / 2}px 0 0 -${ERASER / 2}px;border-radius:50%;pointer-events:none;` +
          'border:2px solid rgba(30,34,48,.35);background:rgba(255,255,255,.35);box-sizing:border-box;';
        r.style.transform = `translate(${x}px, ${y}px)`;
        boardEl.appendChild(r);
        return r;
      }

      const pos = (e) => [e.clientX - origin.left, e.clientY - origin.top];

      on(boardEl, 'pointerdown', (e) => {
        e.preventDefault();
        if (clearing) return;
        try {
          boardEl.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        if (armed) disarm();
        const r = boardEl.getBoundingClientRect();
        origin = { left: r.left, top: r.top };
        const [x, y] = pos(e);
        const s = {
          erase: erasing,
          ink: INKS[inkIdx].css,
          size: SIZES[sizeIdx],
          page,
          layer: erasing ? null : takeLayer(),
          ring: erasing ? ring(x, y) : null,
          px: x,
          py: y,
          mx: x,
          my: y,
          t: e.timeStamp,
          speed: 0,
          x0: x,
          y0: y,
          x1: x,
          y1: y,
          dead: false,
        };
        strokes.set(e.pointerId, s);
        segment(s, x, y, x, y, x + 0.01, y, false);
        page.dirty = true;
        if (saveTimer) cancel(saveTimer);
        saveTimer = 0;
        (s.erase ? wipe : squeak).start();
      });

      on(boardEl, 'pointermove', (e) => {
        const s = strokes.get(e.pointerId);
        if (!s || s.dead) return;
        const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
        for (const ev of list.length ? list : [e]) {
          const [x, y] = pos(ev);
          const dist = Math.hypot(x - s.px, y - s.py);
          if (dist < 1.2) continue;
          const mx = (s.px + x) / 2;
          const my = (s.py + y) / 2;
          segment(s, s.mx, s.my, s.px, s.py, mx, my, true);
          const dt = Math.max(4, ev.timeStamp - s.t);
          s.speed = s.speed * 0.6 + ((dist / dt) * 1000) * 0.4;
          s.t = ev.timeStamp;
          s.mx = mx;
          s.my = my;
          s.px = x;
          s.py = y;
        }
        if (s.ring) s.ring.style.transform = `translate(${s.px}px, ${s.py}px)`;
        let ink = 0;
        let rub = 0;
        for (const o of strokes.values()) {
          if (o.dead) continue;
          if (o.erase) rub = Math.max(rub, o.speed);
          else ink = Math.max(ink, o.speed);
        }
        if (s.erase) wipe.move(rub, s.px);
        else squeak.move(ink, s.px);
      });

      function finish(s) {
        if (!s.dead) segment(s, s.mx, s.my, 0, 0, s.px, s.py, false);
        commit(s);
        if (s.ring) s.ring.remove();
        s.ring = null;
      }
      const end = (e) => {
        const s = strokes.get(e.pointerId);
        if (!s) return;
        strokes.delete(e.pointerId);
        finish(s);
        const any = [...strokes.values()];
        if (!any.some((o) => !o.erase)) squeak.idle();
        if (!any.some((o) => o.erase)) wipe.idle();
        if (!strokes.size) scheduleSave();
      };
      on(boardEl, 'pointerup', end);
      on(boardEl, 'pointercancel', end);
      on(boardEl, 'lostpointercapture', end);

      /** Finishes strokes still in progress, e.g. before switching boards. */
      function settleStrokes(drop) {
        for (const s of strokes.values()) {
          if (drop) s.dead = true;
          finish(s);
          s.dead = true;
        }
        squeak.idle();
        wipe.idle();
      }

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
        clearBtn.style.color = TOOL_INK;
      }
      on(clearBtn, 'pointerdown', (e) => {
        e.preventDefault();
        if (clearing) return;
        if (!armed) {
          sound.tone({ freq: 660, dur: 0.18, vol: 0.08, echo: 0.1 });
          const r = clearBtn.getBoundingClientRect();
          const box = root.getBoundingClientRect();
          bubble.style.left = `${Math.round(r.left - box.left + r.width / 2)}px`;
          bubble.style.marginLeft = `${-Math.round(bubble.offsetWidth / 2)}px`;
          bubble.style.opacity = '1';
          bubble.style.transform = 'translateY(0)';
          clearBtn.style.background = palette.coral;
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
        clearBoard();
      });

      function clearBoard() {
        clearing = true;
        settleStrokes(true);
        const p = page;
        sound.noise({ dur: 0.7, vol: 0.13, type: 'bandpass', freq: 2600, sweep: 300, q: 0.9, attack: 0.12, echo: 0.12 });
        const fade = p.canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: 'ease-in', fill: 'forwards' });
        fade.onfinish = () => {
          if (disposed) return;
          p.g.save();
          p.g.setTransform(1, 0, 0, 1, 0, 0);
          p.g.clearRect(0, 0, p.canvas.width, p.canvas.height);
          p.g.restore();
          fade.cancel();
          p.dirty = false;
          store.set(SAVE_KEY, null);
          clearing = false;
        };
      }

      paintTools();
      placeTray(false);

      return () => {
        if (!disposed) {
          settleStrokes(false);
          saveDirty();
        }
        disposed = true;
        ac.abort();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        if (pulse) pulse.cancel();
        squeak.stop();
        wipe.stop();
        strokes.clear();
        observer.disconnect();
        root.remove();
        ctx.setBusy(false);
      };
    },
  });
})();

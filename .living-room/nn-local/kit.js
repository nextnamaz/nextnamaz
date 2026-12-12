/*
 * NextNamaz living-room kit: what the launcher (games.js) and every app in
 * apps/ share. Lives on the Raspberry Pi only (/var/www/nextnamaz/nn-local/),
 * loaded the first time someone opens the catalog, never before.
 *
 *   NNApps.register({ id, mount(el, ctx) { ...; return () => cleanup } })
 *
 * ctx (see contextFor below):
 *   ctx.sound     shared synth; respects the mute button (see createSound)
 *   ctx.store     get(key, fallback) / set(key, value), saved per app
 *   ctx.palette   the shared colours and fonts
 *   ctx.setBusy(b) true while taps are play input: the 4-tap won't close then
 *   ctx.back()    back to the catalog
 *   ctx.onBack(fn) the launcher's back button asks fn first; return true
 *                 when the app handled it (e.g. closed its video player)
 *   ctx.kit       this whole kit (fitCanvas, glow, penta, ...)
 */
(() => {
  'use strict';
  if (window.NNKit) return;

  const base = new URL('.', document.currentScript.src).href;

  // ------------------------------------------------------------- apps --

  const defs = new Map();
  const waiting = new Map();
  const loading = new Map();

  window.NNApps = {
    register(def) {
      if (!def || typeof def.id !== 'string' || typeof def.mount !== 'function') return;
      defs.set(def.id, def);
      const done = waiting.get(def.id);
      if (done) {
        waiting.delete(def.id);
        done(def);
      }
    },
  };

  /** Fetches apps/<id>.js once and resolves with what it registered. */
  function loadApp(id) {
    if (defs.has(id)) return Promise.resolve(defs.get(id));
    if (loading.has(id)) return loading.get(id);
    const promise = new Promise((resolve, reject) => {
      waiting.set(id, resolve);
      const script = document.createElement('script');
      script.src = `${base}apps/${id}.js`;
      script.async = true;
      const fail = (why) => {
        waiting.delete(id);
        loading.delete(id);
        script.remove();
        reject(new Error(why));
      };
      script.onerror = () => fail(`could not load ${id}`);
      script.onload = () => {
        if (!defs.has(id)) fail(`${id} did not register`);
      };
      document.head.appendChild(script);
    });
    loading.set(id, promise);
    return promise;
  }

  // ------------------------------------------------------------ sound --

  const MUTE_KEY = 'nn-sound-muted';
  const VOLUME = 0.55;
  const midi = (n) => 440 * 2 ** ((n - 69) / 12);
  const PENTA = [0, 2, 4, 7, 9];
  /** A note of the major pentatonic scale: any steps sound good together. */
  const penta = (step, root = 60) => {
    const octave = Math.floor(step / 5);
    return midi(root + octave * 12 + PENTA[((step % 5) + 5) % 5]);
  };

  /**
   * Small synthesizer. Everything is generated, no sound files. All sounds go
   * through one compressor, so many at once never get harsh or loud, and a
   * soft shared echo makes notes ring a little.
   */
  function createSound() {
    let ac = null;
    let master = null;
    let send = null;
    let noiseBuffer = null;
    let muted = false;
    try {
      muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      /* default on */
    }
    const listeners = new Set();

    function ensure() {
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ac = new AC({ latencyHint: 'interactive' });
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -20;
        comp.ratio.value = 4;
        comp.attack.value = 0.003;
        comp.release.value = 0.25;
        master = ac.createGain();
        master.gain.value = muted ? 0 : VOLUME;
        master.connect(comp);
        comp.connect(ac.destination);
        send = ac.createGain();
        const delay = ac.createDelay(1);
        delay.delayTime.value = 0.19;
        const feedback = ac.createGain();
        feedback.gain.value = 0.3;
        const soften = ac.createBiquadFilter();
        soften.type = 'lowpass';
        soften.frequency.value = 2400;
        send.connect(delay);
        delay.connect(soften);
        soften.connect(feedback);
        feedback.connect(delay);
        soften.connect(master);
      }
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return ac;
    }

    const route = (a, node, echo, pan) => {
      let out = node;
      if (pan && a.createStereoPanner) {
        const p = a.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, pan));
        node.connect(p);
        out = p;
      }
      out.connect(master);
      if (echo > 0) {
        const e = a.createGain();
        e.gain.value = echo;
        out.connect(e);
        e.connect(send);
      }
    };

    /** One note with a soft attack and a natural fade. */
    function tone({ freq = 440, type = 'sine', dur = 0.3, vol = 0.25, attack = 0.006, when = 0, glide = 0, echo = 0.25, pan = 0 } = {}) {
      if (muted) return;
      const a = ensure();
      if (!a) return;
      const t = a.currentTime + Math.max(0, when);
      const osc = a.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, glide), t + dur);
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      route(a, g, echo, pan);
      osc.onended = () => g.disconnect();
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }

    /** A bell or marimba-like note: a pure tone with a quiet bright overtone. */
    function chime(freq, { vol = 0.22, dur = 0.9, when = 0, echo = 0.35, pan = 0 } = {}) {
      tone({ freq, vol, dur, when, echo, pan });
      tone({ freq: freq * 2.01, vol: vol * 0.28, dur: dur * 0.45, when, echo, pan });
      tone({ freq: freq * 3.98, vol: vol * 0.08, dur: dur * 0.2, when, echo: 0, pan });
    }

    /** Filtered noise: whooshes, pops, crackles, rain. */
    function noise({ dur = 0.2, vol = 0.2, type = 'bandpass', freq = 1200, q = 1, attack = 0.004, when = 0, echo = 0, pan = 0, sweep = 0 } = {}) {
      if (muted) return;
      const a = ensure();
      if (!a) return;
      if (!noiseBuffer) {
        noiseBuffer = a.createBuffer(1, a.sampleRate, a.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const t = a.currentTime + Math.max(0, when);
      const src = a.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      const filter = a.createBiquadFilter();
      filter.type = type;
      filter.frequency.setValueAtTime(freq, t);
      if (sweep) filter.frequency.exponentialRampToValueAtTime(Math.max(40, sweep), t + dur);
      filter.Q.value = q;
      const g = a.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter);
      filter.connect(g);
      route(a, g, echo, pan);
      src.onended = () => g.disconnect();
      src.start(t, Math.random() * 0.5);
      src.stop(t + dur + 0.05);
    }

    /** Pentatonic steps played one after another. */
    function arp(steps, { root = 72, gap = 0.075, vol = 0.18, dur = 0.7, when = 0 } = {}) {
      steps.forEach((s, i) => chime(penta(s, root), { vol, dur, when: when + i * gap }));
    }

    /** The shared sounds, so every app feels like one family. */
    const ui = {
      tap: () => tone({ freq: 880, type: 'sine', dur: 0.09, vol: 0.12, echo: 0.1 }),
      open: () => arp([0, 2, 4, 5, 7], { root: 67, gap: 0.06 }),
      close: () => arp([7, 5, 4, 2, 0], { root: 67, gap: 0.06, vol: 0.14 }),
      back: () => arp([4, 0], { root: 72, gap: 0.06, vol: 0.12, dur: 0.4 }),
      score: (n = 0) => chime(penta(n % 10, 72), { vol: 0.18, dur: 0.6 }),
      win: () => arp([0, 2, 4, 5, 7, 9, 10], { root: 67, gap: 0.09, vol: 0.2, dur: 1.1 }),
      lose: () => {
        tone({ freq: 392, type: 'triangle', dur: 0.35, vol: 0.14, glide: 330 });
        tone({ freq: 330, type: 'triangle', dur: 0.6, vol: 0.12, glide: 247, when: 0.22 });
      },
      wrong: () => tone({ freq: 196, type: 'triangle', dur: 0.25, vol: 0.12, echo: 0 }),
    };

    function setMuted(value) {
      muted = !!value;
      try {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      } catch {
        /* not kept */
      }
      if (master && ac) master.gain.setTargetAtTime(muted ? 0 : VOLUME, ac.currentTime, 0.02);
      listeners.forEach((fn) => fn(muted));
    }

    return {
      /** The AudioContext (created on first use), for apps that need more. */
      context: () => ensure(),
      /** Where an app's own nodes should end: master volume, mute, compressor. */
      output: () => (ensure(), master),
      /** Send to the shared echo. */
      echo: () => (ensure(), send),
      tone,
      chime,
      noise,
      arp,
      ui,
      midi,
      penta,
      muted: () => muted,
      setMuted,
      toggle: () => setMuted(!muted),
      onChange(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      unlock: () => ensure(),
    };
  }

  // ---------------------------------------------------------- storage --

  function storeFor(id) {
    const key = (k) => `nn-app-${id}-${k}`;
    return {
      get(k, fallback) {
        try {
          const raw = localStorage.getItem(key(k));
          return raw === null ? fallback : JSON.parse(raw);
        } catch {
          return fallback;
        }
      },
      set(k, value) {
        try {
          localStorage.setItem(key(k), JSON.stringify(value));
        } catch {
          /* not kept */
        }
      },
    };
  }

  // ---------------------------------------------------------- drawing --

  const palette = {
    sky: '#050816',
    sky2: '#0b1430',
    ink: 'rgba(255, 255, 255, 0.92)',
    dim: 'rgba(255, 255, 255, 0.55)',
    faint: 'rgba(255, 255, 255, 0.12)',
    gold: '#fbbf24',
    blue: '#7dd3fc',
    white: '#f0f9ff',
    coral: '#fb7185',
    mint: '#6ee7b7',
    violet: '#a78bfa',
    font: '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif',
    arabic: 'Amiri, "DejaVu Sans", "FreeSerif", serif',
  };

  /**
   * A soft round glow, painted once: draw it with drawImage every frame
   * instead of shadowBlur, which is far too slow on the Pi.
   */
  function glow(radius, rgb, strength = 1) {
    const c = document.createElement('canvas');
    const size = Math.ceil(radius * 2);
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(radius, radius, 0, radius, radius, radius);
    grad.addColorStop(0, `rgba(${rgb}, ${0.55 * strength})`);
    grad.addColorStop(0.35, `rgba(${rgb}, ${0.22 * strength})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return c;
  }

  /**
   * A canvas that fills `el` and follows its size. onSize(width, height) runs
   * at the start and on every resize, with the context already scaled so
   * drawing is in CSS pixels; the first call comes just after fitCanvas returns
   * (a microtask), not inside it. Returns { canvas, ctx, width(), height(), dispose }.
   */
  function fitCanvas(el, onSize) {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%;';
    el.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    let w = 0;
    let h = 0;
    let disposed = false;
    const layout = (notify) => {
      const nw = el.clientWidth;
      const nh = el.clientHeight;
      if (!nw || !nh || (nw === w && nh === h)) return;
      w = nw;
      h = nh;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (notify && onSize && !disposed) onSize(w, h);
    };
    const observer = new ResizeObserver(() => layout(true));
    observer.observe(el);
    // Sized right away, but onSize first runs just after fitCanvas returns,
    // so the caller's own variables exist by then.
    layout(false);
    queueMicrotask(() => {
      if (!disposed && onSize && w && h) onSize(w, h);
    });
    return {
      canvas,
      ctx,
      width: () => w,
      height: () => h,
      dispose() {
        disposed = true;
        observer.disconnect();
        canvas.remove();
      },
    };
  }

  /** The night sky every app shares: a gradient and quiet stars, painted once. */
  function paintSky(width, height, { stars = 90, seed = 1 } = {}) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width));
    c.height = Math.max(1, Math.round(height));
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, palette.sky);
    grad.addColorStop(1, palette.sky2);
    g.fillStyle = grad;
    g.fillRect(0, 0, width, height);
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < stars; i++) {
      g.fillStyle = `rgba(255, 255, 255, ${0.08 + rnd() * 0.32})`;
      g.beginPath();
      g.arc(rnd() * width, rnd() * height, 0.5 + rnd() * 1.2, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  // ---------------------------------------------------------- context --

  const sound = createSound();

  /** What an app's mount() receives. hooks: { setBusy(bool), back() }. */
  function contextFor(id, hooks = {}) {
    return {
      id,
      sound,
      store: storeFor(id),
      palette,
      setBusy: (busy) => hooks.setBusy && hooks.setBusy(!!busy),
      back: () => hooks.back && hooks.back(),
      onBack: (fn) => hooks.onBack && hooks.onBack(fn),
      kit: window.NNKit,
    };
  }

  window.NNKit = { base, loadApp, sound, storeFor, palette, glow, fitCanvas, paintSky, penta, midi, contextFor };
})();

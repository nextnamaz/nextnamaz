/*
 * NextNamaz living-room kit: what the launcher (games.js) and every app in
 * apps/ share. Lives on the Raspberry Pi only (/var/www/nextnamaz/nn-local/),
 * loaded the first time someone opens the catalog, never before.
 *
 *   NNApps.register({ id, mount(el, ctx) { ...; return () => cleanup } })
 *
 * An app may add voice: '<id>' to borrow another app's sound voice (say, a
 * new Islamic app taking 'quran'); otherwise it gets its own, or the soft
 * default (see VOICES).
 *
 * ctx (see contextFor below):
 *   ctx.sound     shared synth in the app's own voice (ui, chime, arp; see
 *                 VOICES); respects the mute button (see createSound)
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
  // How loud, from the family's settings (Postavke). Quiet unless they choose otherwise.
  const LEVELS = { tiho: 0.2, srednje: 0.34, glasno: 0.5 };
  const familySettings = () => {
    try {
      const s = JSON.parse(localStorage.getItem('nn-settings') || 'null');
      return s && typeof s === 'object' ? s : {};
    } catch {
      return {};
    }
  };
  // Zvučni efekti off: games and toys go silent (this is their whole Web Audio
  // output); recitation, ezan, videos and phone messages use their own audio.
  const familyVolume = () => (familySettings().effects === false ? 0 : LEVELS[familySettings().volume] || LEVELS.tiho);
  const menuSoundsOn = () => familySettings().menuSounds !== false;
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
        master.gain.value = muted ? 0 : familyVolume();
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

    /** While a voice plays (see forApp), its mix level scales every tone() and noise(). */
    let level = 1;

    /**
     * One note with a soft attack and a natural fade. Optional: `hold` keeps
     * it at full volume that long before the fade (a horn, an engine), and
     * `lp` softens bright waves (square, sawtooth) through a lowpass.
     */
    function tone({ freq = 440, type = 'sine', dur = 0.3, vol = 0.25, attack = 0.006, when = 0, glide = 0, echo = 0.25, pan = 0, hold = 0, lp = 0 } = {}) {
      if (muted) return;
      const a = ensure();
      if (!a) return;
      vol *= level;
      const t = a.currentTime + Math.max(0, when);
      const end = hold > 0 ? Math.max(dur, attack + hold + 0.02) : dur;
      const osc = a.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, glide), t + dur);
      const g = a.createGain();
      // Silent from the start: a gain is 1 until its first event, and a
      // source that starts a fraction of a sample early would click.
      g.gain.value = 0.0001;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
      if (hold > 0) g.gain.setValueAtTime(Math.max(0.0002, vol), t + attack + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t + end);
      let filter = null;
      if (lp > 0) {
        filter = a.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = lp;
        filter.Q.value = 0.7;
        osc.connect(filter);
        filter.connect(g);
      } else osc.connect(g);
      route(a, g, echo, pan);
      osc.onended = () => {
        g.disconnect();
        if (filter) filter.disconnect();
      };
      osc.start(t);
      osc.stop(t + end + 0.05);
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
      vol *= level;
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
      g.gain.value = 0.0001; // see tone()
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
    // The menu's own sounds: low, short and soft (a quiet wooden "tok"),
    // never a bright beep. Off entirely when the family switches menu sounds off.
    const gentle = (fn) => (...args) => {
      if (menuSoundsOn()) fn(...args);
    };
    const ui = {
      tap: gentle(() => tone({ freq: 523, type: 'sine', dur: 0.06, vol: 0.05, echo: 0, attack: 0.004 })),
      open: gentle(() => {
        tone({ freq: 392, type: 'sine', dur: 0.2, vol: 0.045, echo: 0.04 });
        tone({ freq: 523, type: 'sine', dur: 0.26, vol: 0.04, echo: 0.04, when: 0.08 });
      }),
      close: gentle(() => {
        tone({ freq: 523, type: 'sine', dur: 0.2, vol: 0.04, echo: 0.04 });
        tone({ freq: 392, type: 'sine', dur: 0.26, vol: 0.04, echo: 0.04, when: 0.08 });
      }),
      back: gentle(() => tone({ freq: 440, type: 'sine', dur: 0.08, vol: 0.045, echo: 0, attack: 0.004 })),
      score: gentle((n = 0) => chime(penta(n % 10, 67), { vol: 0.07, dur: 0.4 })),
      win: gentle(() => arp([0, 2, 4], { root: 64, gap: 0.1, vol: 0.07, dur: 0.6 })),
      lose: gentle(() => tone({ freq: 330, type: 'sine', dur: 0.3, vol: 0.05, glide: 262, echo: 0 })),
      wrong: gentle(() => tone({ freq: 220, type: 'sine', dur: 0.18, vol: 0.05, echo: 0 })),
    };

    // ---------------------------------------------------------- effects --
    // Short sound effects, every one built from tone() and noise(), so they
    // all respect mute and need no timers: Web Audio schedules them, and
    // nothing lasts longer than about a second.

    const rnd = (lo, hi) => lo + Math.random() * (hi - lo);
    /** Moves a pitch by whole octaves into [lo, hi), so a voice keeps its register. */
    const fold = (freq, lo, hi) => {
      let f = Math.max(20, Number(freq) || lo);
      while (f >= hi) f /= 2;
      while (f < lo) f *= 2;
      return f;
    };

    const fx = {
      /** A dry knock on wood or plastic: a very short thump and its click. */
      knock({ freq = 520, vol = 0.1, when = 0, pan = 0, ring = 0.06, bright = 2.6, echo = 0.03 } = {}) {
        tone({ freq, dur: ring, vol, attack: 0.0015, when, echo, pan });
        noise({ type: 'bandpass', freq: Math.min(9000, freq * bright), q: 5, dur: 0.018, vol: vol * 1.2, attack: 0.001, when, pan });
      },
      /** The smallest click: a fingernail, a pen, a switch, a reel tooth. */
      tick({ freq = 2400, vol = 0.07, when = 0, pan = 0, q = 2.5, dur = 0.014 } = {}) {
        noise({ type: 'bandpass', freq, q, dur, vol, attack: 0.001, when, pan });
      },
      /** A soft dull pat: a fingertip on cloth or paper, a paw on a cushion. */
      pat({ freq = 900, vol = 0.08, when = 0, pan = 0, body = 0 } = {}) {
        noise({ type: 'lowpass', freq, q: 0.7, dur: 0.04, vol, attack: 0.003, when, pan });
        if (body) tone({ freq: body, dur: 0.035, vol: vol * 0.45, attack: 0.002, when, echo: 0, pan });
      },
      /** A wooden bar struck with a soft mallet. */
      marimba(freq, { vol = 0.14, when = 0, pan = 0, dur = 0.4, echo = 0.1 } = {}) {
        tone({ freq, dur, vol, attack: 0.002, when, echo, pan });
        tone({ freq: freq * 3.93, dur: dur * 0.16, vol: vol * 0.12, attack: 0.001, when, echo: 0, pan });
        noise({ type: 'bandpass', freq: Math.min(7000, freq * 6), q: 3, dur: 0.01, vol: vol * 0.3, attack: 0.001, when, pan });
      },
      /** A water drop: a tiny splash and a quick rising plip. */
      drop(freq = 1100, { vol = 0.09, when = 0, pan = 0, echo = 0.18 } = {}) {
        tone({ freq: freq * 0.55, glide: freq * 1.35, dur: 0.075, vol, attack: 0.002, when, echo, pan });
        noise({ type: 'lowpass', freq: 1200, dur: 0.012, vol: vol * 0.35, attack: 0.001, when, pan });
      },
      /** A bubble rising: rounder and slower than a drop. */
      bubble(freq = 500, { vol = 0.08, when = 0, pan = 0, echo = 0.08 } = {}) {
        tone({ freq, glide: freq * 2.3, dur: 0.11, vol, attack: 0.008, when, echo, pan });
      },
      /** A page turning: a rising rustle, a crisp edge, then the page settles. */
      rustle({ vol = 0.06, when = 0, pan = 0, dur = 0.28, up = true } = {}) {
        noise({ type: 'bandpass', freq: up ? 1400 : 4200, sweep: up ? 4200 : 1400, q: 0.8, dur, vol, attack: dur * 0.45, when, pan });
        noise({ type: 'highpass', freq: 4500, dur: 0.05, vol: vol * 0.5, attack: 0.004, when: when + dur * 0.55, pan });
        noise({ type: 'lowpass', freq: 600, dur: 0.06, vol: vol * 0.9, attack: 0.004, when: when + dur * 0.8, pan });
      },
      /** Air moving: a whoosh between two pitches. */
      swish({ from = 600, to = 2600, dur = 0.3, vol = 0.05, when = 0, pan = 0, q = 0.9 } = {}) {
        noise({ type: 'bandpass', freq: from, sweep: to, q, dur, vol, attack: dur * 0.35, when, pan });
      },
      /** Something soft and heavy landing. */
      thud({ freq = 130, vol = 0.12, when = 0, pan = 0 } = {}) {
        tone({ freq, glide: freq * 0.5, dur: 0.16, vol, attack: 0.003, when, echo: 0, pan });
        noise({ type: 'lowpass', freq: 380, dur: 0.06, vol: vol * 0.6, attack: 0.002, when, pan });
      },
      /** A cork or a soap bubble popping. */
      pop({ freq = 700, vol = 0.08, when = 0, pan = 0 } = {}) {
        tone({ freq: freq * 1.6, glide: freq * 0.7, dur: 0.06, vol, attack: 0.001, when, echo: 0.05, pan });
        noise({ type: 'lowpass', freq: 1800, dur: 0.02, vol: vol * 0.5, attack: 0.001, when, pan });
      },
      /** An arcade blip; bend > 1 slides it up, < 1 down. */
      blip(freq, { vol = 0.05, when = 0, pan = 0, type = 'square', dur = 0.07, bend = 1, lp = 2600, echo = 0.05 } = {}) {
        tone({ freq, glide: bend !== 1 ? freq * bend : 0, type, dur, vol, attack: 0.002, when, echo, pan, lp: type === 'sine' ? 0 : lp });
      },
      /** A car horn: two reedy voices a third apart, held, through a soft filter. */
      horn(freq = 330, { vol = 0.045, when = 0, pan = 0, dur = 0.14, lp = 1500, type = 'sawtooth' } = {}) {
        tone({ freq, type, dur: dur + 0.05, hold: dur, vol, attack: 0.012, when, echo: 0.04, pan, lp });
        tone({ freq: freq * 1.26, type, dur: dur + 0.05, hold: dur, vol: vol * 0.8, attack: 0.012, when, echo: 0.04, pan, lp });
      },
      /** An engine revving (to > from) or winding down (to < from). */
      rev({ from = 80, to = 220, dur = 0.45, vol = 0.05, when = 0, pan = 0, type = 'sawtooth', lp = 900 } = {}) {
        tone({ freq: from, glide: to, type, dur, hold: dur * 0.6, vol, attack: 0.03, when, echo: 0, pan, lp });
        tone({ freq: from / 2, glide: to / 2, type: 'square', dur, hold: dur * 0.6, vol: vol * 0.5, attack: 0.03, when, echo: 0, pan, lp: lp * 0.6 });
      },
      /** A coin: two short metallic partials, gone before they can ring. */
      clink(freq = 2400, { vol = 0.05, when = 0, pan = 0 } = {}) {
        tone({ freq, dur: 0.09, vol, attack: 0.001, when, echo: 0.06, pan });
        tone({ freq: freq * 1.47, dur: 0.06, vol: vol * 0.6, attack: 0.001, when: when + 0.004, echo: 0, pan });
        noise({ type: 'highpass', freq: 5000, dur: 0.01, vol: vol * 0.6, attack: 0.001, when, pan });
      },
      /** A pencil or crayon on paper: a few short grainy strokes. */
      scratch({ vol = 0.05, when = 0, pan = 0, n = 3, freq = 3600, len = 0.03, gap = 0.04 } = {}) {
        for (let i = 0; i < n; i++) {
          const d = len * rnd(0.7, 1.3);
          noise({ type: 'bandpass', freq: freq * rnd(0.8, 1.2), q: 1.4, dur: d, vol: vol * rnd(0.7, 1), attack: d * 0.3, when: when + i * gap * rnd(0.85, 1.15), pan });
        }
      },
      /** Small hard things tumbling: dice, discs, pins. Each hit softer, each gap longer. */
      rattle({ n = 6, vol = 0.06, when = 0, pan = 0, freq = 2400, body = 480, gap = 0.06, slow = 1.15 } = {}) {
        let t = when;
        let g = gap;
        for (let i = 0; i < n; i++) {
          const k = 1 - i / (n + 2);
          noise({ type: 'bandpass', freq: freq * rnd(0.75, 1.3), q: 4, dur: 0.04, vol: vol * k, attack: 0.001, when: t, pan });
          if (body) tone({ freq: body * rnd(0.85, 1.2), type: 'triangle', dur: 0.04, vol: vol * 0.5 * k, attack: 0.001, when: t, echo: 0, pan });
          t += g;
          g *= slow;
        }
      },
      /** Even clicks in a row: a fishing reel, a handbrake. */
      ratchet({ n = 4, vol = 0.05, when = 0, pan = 0, gap = 0.04, freq = 3000 } = {}) {
        for (let i = 0; i < n; i++) noise({ type: 'bandpass', freq: freq * rnd(0.9, 1.1), q: 3, dur: 0.012, vol, attack: 0.001, when: when + i * gap, pan });
      },
      /** A log crackling: a few tiny random pops. */
      crackle({ n = 3, vol = 0.06, when = 0, pan = 0, spread = 0.16 } = {}) {
        for (let i = 0; i < n; i++) {
          noise({ type: 'highpass', freq: rnd(1800, 4200), dur: rnd(0.006, 0.014), vol: vol * rnd(0.4, 1), attack: 0.001, when: when + rnd(0, spread), pan: pan + rnd(-0.2, 0.2) });
        }
      },
      /** A soft airy shimmer, for sparkles on screen. */
      sparkle({ vol = 0.03, when = 0, pan = 0, dur = 0.5 } = {}) {
        noise({ type: 'highpass', freq: 6000, sweep: 11000, dur, vol, attack: 0.03, when, echo: 0.2, pan });
      },
      /** A card turned over: a quick flick of air and the edge landing. */
      flip({ vol = 0.06, when = 0, pan = 0 } = {}) {
        noise({ type: 'bandpass', freq: 2200, sweep: 5200, q: 1.1, dur: 0.07, vol, attack: 0.025, when, pan });
        noise({ type: 'bandpass', freq: 1500, q: 2, dur: 0.014, vol: vol * 0.7, attack: 0.001, when: when + 0.06, pan });
      },
    };

    // ----------------------------------------------------------- voices --
    // Every app gets its own voice for ctx.sound.ui, ctx.sound.chime and
    // ctx.sound.arp, so the catalog doesn't sound the same everywhere. Short
    // sound effects only: a win is at most four notes, and the Islamic apps
    // (quran, alif, tasbih, haramain) use only soft natural sounds, never a
    // bell or an instrument. The launcher keeps the shared `ui` above.

    /** At most `max` of the steps, first and last kept: a flourish, never a tune. */
    const fewSteps = (steps, max) => {
      const list = Array.isArray(steps) ? steps : [];
      if (list.length <= max) return list;
      const out = [];
      for (let i = 0; i < max; i++) out.push(list[Math.round((i * (list.length - 1)) / (max - 1))]);
      return out;
    };
    /** A pitch for a natural sound: in its register and never quite the same, so never a tune. */
    const natural = (freq, lo, hi) => fold(freq, lo, hi) * rnd(0.94, 1.06);

    /**
     * Each voice: note(freq, { vol, dur, when, pan }) stands in for chime();
     * ui holds tap, open, close, back, score(n), win, lose and wrong; maxArp
     * caps how many notes arp() plays (4 unless said).
     */
    const VOICES = {
      // ---- Islamic apps: soft natural sounds only. ----

      /** Quran: paper and water. A page turns, a fingertip taps the page, drops fall. */
      quran() {
        const drop = (freq, { vol = 0.07, when = 0, pan = 0 } = {}) => fx.drop(natural(freq, 800, 1600), { vol, when, pan, echo: 0.22 });
        return {
          maxArp: 3,
          note: (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => drop(freq, { vol: Math.min(0.08, vol * 0.55), when, pan }),
          ui: {
            tap: () => {
              fx.pat({ freq: 1500, vol: 0.075 });
              fx.tick({ freq: 3200, q: 1, vol: 0.025, dur: 0.01 });
            },
            open: () => fx.rustle({ vol: 0.06, dur: 0.3 }),
            close: () => fx.rustle({ vol: 0.05, dur: 0.26, up: false }),
            back: () => fx.rustle({ vol: 0.045, dur: 0.18, up: false }),
            score: () => drop(1150),
            win: () => {
              drop(1250);
              drop(1000, { when: 0.17, vol: 0.06 });
              drop(1400, { when: 0.33, vol: 0.055 });
            },
            lose: () => {
              fx.knock({ freq: 300, vol: 0.06, ring: 0.08, bright: 2 });
              fx.knock({ freq: 240, vol: 0.05, ring: 0.09, bright: 2, when: 0.14 });
            },
            wrong: () => fx.knock({ freq: 260, vol: 0.06, ring: 0.07, bright: 2 }),
          },
        };
      },

      /** Alif Ba Ta: a reed pen on a wooden writing board, and drops of ink. */
      alif() {
        const drop = (freq, { vol = 0.075, when = 0, pan = 0 } = {}) => fx.drop(natural(freq, 550, 1000), { vol, when, pan, echo: 0.12 });
        return {
          maxArp: 3,
          note: (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => drop(freq, { vol: Math.min(0.085, vol * 0.6), when, pan }),
          ui: {
            // The reed pen touching paper: a grainy little tick over a soft body.
            tap: () => {
              fx.scratch({ n: 1, vol: 0.08, freq: 2600, len: 0.025 });
              fx.pat({ freq: 600, vol: 0.05 });
            },
            open: () => {
              noise({ type: 'lowpass', freq: 320, sweep: 1100, dur: 0.22, vol: 0.07, attack: 0.08 });
              fx.knock({ freq: 360, vol: 0.045, ring: 0.05, bright: 2, when: 0.2 });
            },
            close: () => {
              noise({ type: 'lowpass', freq: 1100, sweep: 320, dur: 0.2, vol: 0.06, attack: 0.05 });
              fx.knock({ freq: 300, vol: 0.045, ring: 0.05, bright: 2, when: 0.18 });
            },
            back: () => {
              fx.knock({ freq: 420, vol: 0.05, ring: 0.04, bright: 2.2 });
              fx.knock({ freq: 330, vol: 0.045, ring: 0.045, bright: 2.2, when: 0.07 });
            },
            score: () => drop(800),
            win: () => {
              drop(820);
              drop(700, { when: 0.16, vol: 0.065 });
              drop(900, { when: 0.31, vol: 0.06 });
              fx.swish({ from: 500, to: 1500, dur: 0.4, vol: 0.025, when: 0.05 });
            },
            lose: () => {
              fx.knock({ freq: 280, vol: 0.055, ring: 0.08, bright: 1.8 });
              fx.knock({ freq: 220, vol: 0.05, ring: 0.09, bright: 1.8, when: 0.15 });
            },
            wrong: () => fx.pat({ freq: 500, vol: 0.08, body: 200 }),
          },
        };
      },

      /** Tasbih: wooden prayer beads, a warm soft click; a finished round gathers them. */
      tasbih() {
        const bead = ({ vol = 0.1, when = 0, pan = 0, lift = 0 } = {}) => {
          const f = 1300 + lift + rnd(0, 120);
          noise({ type: 'bandpass', freq: f, q: 3, dur: 0.03, vol, attack: 0.001, when, pan });
          tone({ freq: f * 0.58, dur: 0.045, vol: vol * 0.38, attack: 0.001, when, echo: 0.03, pan });
        };
        const gather = (n, { when = 0, vol = 0.1 } = {}) => {
          let t = when;
          let g = 0.075;
          for (let i = 0; i < n; i++) {
            bead({ when: t, vol: vol * (1 - i * 0.1), lift: -i * 40 });
            t += g;
            g *= 0.85;
          }
        };
        return {
          maxArp: 4,
          note: (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => bead({ vol: Math.min(0.1, vol * 0.7), when, pan, lift: (fold(freq, 400, 800) - 600) * 0.6 }),
          ui: {
            tap: () => bead({ vol: 0.085, lift: -150 }),
            open: () => gather(4),
            close: () => gather(3, { vol: 0.08 }),
            back: () => {
              bead({ vol: 0.08, lift: -100 });
              bead({ vol: 0.065, lift: -250, when: 0.08 });
            },
            score: () => {
              bead({ vol: 0.09 });
              bead({ vol: 0.07, when: 0.09, lift: -60 });
            },
            win: () => {
              gather(4);
              fx.knock({ freq: 240, vol: 0.06, ring: 0.09, bright: 2, when: 0.32 });
            },
            lose: () => fx.knock({ freq: 260, vol: 0.055, ring: 0.07, bright: 2 }),
            wrong: () => fx.knock({ freq: 260, vol: 0.055, ring: 0.07, bright: 2 }),
          },
        };
      },

      /** Makkah & Madinah: the quietest voice, a soft cloth-like touch; the broadcast is what matters. */
      haramain() {
        const tap = () => fx.pat({ freq: 850, vol: 0.065, body: 280 });
        const back = () => fx.pat({ freq: 650, vol: 0.06, body: 220 });
        return {
          maxArp: 2,
          note: (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => fx.drop(natural(freq, 700, 1200), { vol: Math.min(0.05, vol * 0.35), when, pan, echo: 0.1 }),
          ui: {
            tap,
            open: () => fx.swish({ from: 300, to: 900, dur: 0.25, vol: 0.03, q: 0.7 }),
            close: () => fx.swish({ from: 900, to: 300, dur: 0.25, vol: 0.03, q: 0.7 }),
            back,
            score: tap,
            win: () => {
              fx.swish({ from: 400, to: 1200, dur: 0.35, vol: 0.03, q: 0.7 });
              fx.pat({ freq: 850, vol: 0.05, body: 280, when: 0.3 });
            },
            lose: back,
            wrong: back,
          },
        };
      },

      // ---- Board and puzzle games: wood, plastic, paper. ----

      /** Ludo: a wooden board, wooden tokens and dice; low rosewood marimba. */
      ludo() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0, dur = 0.6 } = {}) =>
          fx.marimba(fold(freq, 180, 900), { vol: Math.min(0.15, vol * 0.85), when, pan, dur: Math.min(0.45, Math.max(0.25, dur * 0.5)) });
        return {
          note,
          ui: {
            tap: () => fx.knock({ freq: 620, vol: 0.09, ring: 0.05, bright: 2.8 }),
            open: () => fx.rattle({ n: 4, vol: 0.06, freq: 2200, body: 460, gap: 0.05, slow: 1.1 }),
            close: () => {
              noise({ type: 'lowpass', freq: 900, sweep: 400, dur: 0.15, vol: 0.06, attack: 0.04 });
              fx.knock({ freq: 520, vol: 0.07, ring: 0.05, when: 0.13 });
            },
            back: () => {
              fx.knock({ freq: 560, vol: 0.08, ring: 0.05 });
              fx.knock({ freq: 440, vol: 0.07, ring: 0.05, when: 0.08 });
            },
            score: (n = 0) => note(penta(n % 10, 60), { vol: 0.16 }),
            win: () => {
              [0, 2, 4, 5].forEach((s, i) => note(penta(s, 60), { vol: 0.16, when: i * 0.09 }));
              fx.rattle({ n: 3, vol: 0.04, when: 0.42, freq: 2200, body: 460, gap: 0.05 });
            },
            lose: () => {
              note(penta(2, 55), { vol: 0.13 });
              note(penta(0, 55), { vol: 0.12, when: 0.16 });
              fx.thud({ freq: 120, vol: 0.06, when: 0.3 });
            },
            wrong: () => fx.knock({ freq: 300, vol: 0.08, ring: 0.07, bright: 2 }),
          },
        };
      },

      /** Four Lights: hard plastic discs clacking into a frame; a hollow plastic tock. */
      four() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 300, 1300);
          const v = Math.min(0.13, vol * 0.75);
          tone({ freq: f, type: 'triangle', dur: 0.18, vol: v, attack: 0.002, when, echo: 0.06, pan });
          tone({ freq: f * 2.76, dur: 0.05, vol: v * 0.2, attack: 0.001, when, echo: 0, pan });
          fx.tick({ freq: 3000, vol: v * 0.35, when, pan, dur: 0.01 });
        };
        const clack = (freq, o = {}) => fx.knock({ freq, ring: 0.022, bright: 2, vol: 0.07, ...o });
        return {
          note,
          ui: {
            tap: () => clack(1500),
            open: () => [1300, 1100, 950].forEach((f, i) => clack(f, { when: i * 0.06, vol: 0.06 })),
            close: () => fx.rattle({ n: 5, vol: 0.05, freq: 2600, body: 900, gap: 0.045, slow: 1.12 }),
            back: () => {
              clack(1200);
              clack(900, { when: 0.07 });
            },
            score: (n = 0) => note(penta(n % 10, 60)),
            win: () => {
              [0, 2, 4, 7].forEach((s, i) => note(penta(s, 62), { when: i * 0.08 }));
              fx.rattle({ n: 4, vol: 0.035, when: 0.38, freq: 2600, body: 900, gap: 0.04 });
            },
            lose: () => {
              fx.rattle({ n: 5, vol: 0.05, freq: 2400, body: 800, gap: 0.07, slow: 1.2 });
              fx.thud({ freq: 110, vol: 0.06, when: 0.35 });
            },
            wrong: () => fx.knock({ freq: 260, vol: 0.07, ring: 0.06, bright: 1.6 }),
          },
        };
      },

      /** Moonlit Pairs: card flicks and a riffled deck; a soft plucked note. */
      pairs() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 330, 1400);
          const v = Math.min(0.12, vol * 0.7);
          tone({ freq: f, type: 'triangle', dur: 0.32, vol: v, attack: 0.003, when, echo: 0.12, pan });
          tone({ freq: f * 2, dur: 0.08, vol: v * 0.15, attack: 0.002, when, echo: 0, pan });
        };
        return {
          note,
          ui: {
            tap: () => fx.flip({ vol: 0.055 }),
            open: () => {
              for (let i = 0; i < 6; i++) fx.flip({ vol: 0.045 * (1 - i * 0.08), when: i * 0.035 });
            },
            close: () => {
              fx.pat({ freq: 1200, vol: 0.07 });
              fx.pat({ freq: 1000, vol: 0.06, when: 0.07 });
            },
            back: () => noise({ type: 'bandpass', freq: 4800, sweep: 1800, q: 1.1, dur: 0.07, vol: 0.05, attack: 0.02 }),
            score: (n = 0) => note(penta(n % 10, 67)),
            win: () => {
              [0, 2, 4, 7].forEach((s, i) => note(penta(s, 67), { vol: 0.16, when: i * 0.09 }));
              for (let i = 0; i < 5; i++) fx.flip({ vol: 0.03, when: 0.4 + i * 0.035 });
            },
            lose: () => {
              note(penta(2, 60), { vol: 0.14 });
              note(penta(0, 60), { vol: 0.12, when: 0.16 });
            },
            wrong: () => {
              fx.pat({ freq: 600, vol: 0.08 });
              fx.thud({ freq: 180, vol: 0.05 });
            },
          },
        };
      },

      /** Sudoku: a pencil on paper and a rubber; a soft felt-hammer note. */
      sudoku() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 260, 1100);
          const v = Math.min(0.12, vol * 0.7);
          tone({ freq: f, dur: 0.35, vol: v, attack: 0.004, when, echo: 0.1, pan });
          tone({ freq: f * 2, dur: 0.12, vol: v * 0.2, attack: 0.003, when, echo: 0, pan });
          noise({ type: 'lowpass', freq: 500, dur: 0.015, vol: v * 0.4, attack: 0.001, when, pan });
        };
        return {
          note,
          ui: {
            tap: () => {
              fx.tick({ freq: 3000, q: 1.2, vol: 0.05, dur: 0.012 });
              fx.pat({ freq: 700, vol: 0.05 });
            },
            open: () => {
              fx.swish({ from: 1200, to: 3000, dur: 0.25, vol: 0.045 });
              fx.pat({ freq: 600, vol: 0.05, when: 0.22 });
            },
            close: () => {
              fx.swish({ from: 3000, to: 1200, dur: 0.22, vol: 0.04 });
              fx.pat({ freq: 600, vol: 0.05, when: 0.2 });
            },
            back: () => noise({ type: 'bandpass', freq: 3200, sweep: 1400, q: 1, dur: 0.09, vol: 0.045, attack: 0.02 }),
            score: (n = 0) => {
              fx.scratch({ n: 2, vol: 0.04, len: 0.03, gap: 0.05 });
              note(penta(n % 10, 67), { when: 0.08 });
            },
            win: () => {
              fx.scratch({ n: 3, vol: 0.04, len: 0.04, gap: 0.06 });
              [0, 2, 4, 7].forEach((s, i) => note(penta(s, 67), { vol: 0.16, when: 0.2 + i * 0.1 }));
            },
            lose: () => {
              note(penta(2, 60), { vol: 0.13 });
              note(penta(0, 60), { vol: 0.12, when: 0.18 });
            },
            wrong: () => {
              noise({ type: 'bandpass', freq: 900, q: 1, dur: 0.05, vol: 0.06, attack: 0.012 });
              noise({ type: 'bandpass', freq: 800, q: 1, dur: 0.05, vol: 0.05, attack: 0.012, when: 0.075 });
            },
          },
        };
      },

      /** Math Stars: abacus beads clacking on their rods; a bright woodblock note. */
      mathstars() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 400, 1600);
          const v = Math.min(0.13, vol * 0.7);
          tone({ freq: f, dur: 0.14, vol: v, attack: 0.0015, when, echo: 0.08, pan });
          tone({ freq: f * 3, dur: 0.035, vol: v * 0.15, attack: 0.001, when, echo: 0, pan });
          fx.tick({ freq: Math.min(6000, f * 4), vol: v * 0.35, when, pan, dur: 0.008 });
        };
        const clack = (o = {}) => fx.knock({ freq: 1900, ring: 0.018, bright: 1.7, vol: 0.065, ...o });
        return {
          note,
          ui: {
            tap: () => clack(),
            open: () => {
              for (let i = 0; i < 4; i++) clack({ when: i * 0.035, vol: 0.05, freq: 1800 + i * 60 });
            },
            close: () => {
              for (let i = 0; i < 3; i++) clack({ when: i * 0.04, vol: 0.05, freq: 1900 - i * 80 });
            },
            back: () => {
              clack({ freq: 1500 });
              clack({ freq: 1250, when: 0.06 });
            },
            score: (n = 0) => {
              clack({ vol: 0.05 });
              note(penta(n % 10, 72), { when: 0.03 });
            },
            win: () => {
              [0, 2, 4, 7].forEach((s, i) => note(penta(s, 72), { vol: 0.17, when: i * 0.08 }));
              fx.sparkle({ vol: 0.025, when: 0.3, dur: 0.5 });
            },
            lose: () => {
              note(penta(2, 60), { vol: 0.13 });
              note(penta(0, 60), { vol: 0.12, when: 0.16 });
            },
            wrong: () => fx.knock({ freq: 320, vol: 0.07, ring: 0.07, bright: 2 }),
          },
        };
      },

      // ---- Water. ----

      /** Aquarium: bubbles, rounder and lower than a drop. */
      aquarium() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => fx.bubble(fold(freq, 250, 900), { vol: Math.min(0.1, vol * 0.6), when, pan });
        return {
          note,
          ui: {
            tap: () => fx.bubble(480, { vol: 0.07 }),
            open: () => [360, 520, 430, 640].forEach((f, i) => fx.bubble(f * rnd(0.95, 1.05), { vol: 0.055, when: i * rnd(0.05, 0.08) })),
            close: () => tone({ freq: 420, glide: 200, dur: 0.12, vol: 0.07, attack: 0.008, echo: 0.08 }),
            back: () => {
              fx.bubble(380, { vol: 0.06 });
              fx.bubble(300, { vol: 0.05, when: 0.07 });
            },
            score: (n = 0) => note(penta(n % 10, 64), { vol: 0.15 }),
            win: () => {
              [0, 2, 4, 7].forEach((s, i) => note(penta(s, 64), { vol: 0.15, when: i * 0.08 }));
              fx.sparkle({ vol: 0.02, when: 0.3 });
            },
            lose: () => {
              tone({ freq: 400, glide: 220, dur: 0.14, vol: 0.07, attack: 0.008, echo: 0.08 });
              tone({ freq: 300, glide: 150, dur: 0.18, vol: 0.06, attack: 0.008, echo: 0.08, when: 0.16 });
            },
            wrong: () => tone({ freq: 260, glide: 180, dur: 0.12, vol: 0.07, attack: 0.008, echo: 0 }),
          },
        };
      },

      /** Quiet Lake: a reel's ratchet, water plips, the fish book's pages. */
      fishing() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => fx.drop(fold(freq, 600, 1400), { vol: Math.min(0.1, vol * 0.65), when, pan, echo: 0.2 });
        return {
          note,
          ui: {
            tap: () => {
              fx.tick({ freq: 3200, vol: 0.06, q: 3, dur: 0.012 });
              fx.tick({ freq: 2600, vol: 0.04, q: 3, dur: 0.012, when: 0.03 });
            },
            open: () => fx.rustle({ vol: 0.06 }),
            close: () => {
              fx.rustle({ vol: 0.045, dur: 0.2, up: false });
              fx.pat({ freq: 400, vol: 0.08, when: 0.17 });
            },
            back: () => fx.ratchet({ n: 3, vol: 0.045, gap: 0.045 }),
            score: (n = 0) => note(penta(n % 10, 72)),
            win: () => {
              noise({ type: 'bandpass', freq: 1100, sweep: 400, q: 0.7, dur: 0.3, vol: 0.06 });
              [0, 2, 4].forEach((s, i) => note(penta(s, 72), { when: 0.12 + i * 0.1 }));
            },
            lose: () => {
              tone({ freq: 420, glide: 150, dur: 0.14, vol: 0.08, echo: 0.12 });
              noise({ type: 'lowpass', freq: 1200, sweep: 400, dur: 0.2, vol: 0.05 });
            },
            wrong: () => tone({ freq: 380, glide: 170, dur: 0.1, vol: 0.06, echo: 0.1 }),
          },
        };
      },

      // ---- Arcade. ----

      /** Comet: high glittery triangle blips that rise like a shooting star. */
      comet() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 600, 2400);
          const v = Math.min(0.1, vol * 0.55);
          fx.blip(f, { type: 'triangle', dur: 0.16, vol: v, when, pan, echo: 0.15 });
          tone({ freq: f * 2, dur: 0.05, vol: v * 0.2, attack: 0.001, when: when + 0.02, echo: 0.1, pan });
        };
        return {
          note,
          ui: {
            tap: () => fx.blip(1320, { type: 'triangle', dur: 0.045, bend: 1.33, vol: 0.06 }),
            open: () => {
              fx.blip(440, { type: 'triangle', dur: 0.22, bend: 4, vol: 0.05 });
              fx.sparkle({ vol: 0.02, when: 0.12, dur: 0.35 });
            },
            close: () => fx.blip(1320, { type: 'triangle', dur: 0.2, bend: 0.33, vol: 0.05 }),
            back: () => fx.blip(990, { type: 'triangle', dur: 0.06, bend: 0.75, vol: 0.055 }),
            score: (n = 0) => note(penta(n % 10, 79)),
            win: () => {
              [0, 2, 4, 7].forEach((s, i) => note(penta(s, 79), { vol: 0.17, when: i * 0.07 }));
              fx.sparkle({ vol: 0.025, when: 0.25 });
            },
            lose: () => {
              fx.blip(880, { type: 'triangle', dur: 0.5, bend: 0.125, vol: 0.07, echo: 0.1 });
              noise({ type: 'lowpass', freq: 900, sweep: 200, dur: 0.4, vol: 0.04, attack: 0.05 });
            },
            wrong: () => fx.blip(196, { type: 'triangle', dur: 0.12, vol: 0.08, echo: 0 }),
          },
        };
      },

      /** Mosaic: chunky square-wave blips, like an old arcade cabinet, kept soft. */
      bounce() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) =>
          fx.blip(fold(freq, 260, 1100), { type: 'square', dur: 0.18, vol: Math.min(0.06, vol * 0.35), when, pan, lp: 2200, echo: 0.08 });
        return {
          note,
          ui: {
            tap: () => fx.blip(660, { dur: 0.04, vol: 0.045, lp: 2200 }),
            open: () => fx.blip(330, { dur: 0.15, bend: 3, vol: 0.04, lp: 2000 }),
            close: () => fx.blip(990, { dur: 0.15, bend: 0.33, vol: 0.04, lp: 2000 }),
            back: () => {
              fx.blip(523, { dur: 0.05, vol: 0.04, lp: 2000 });
              fx.blip(392, { dur: 0.06, vol: 0.04, lp: 2000, when: 0.06 });
            },
            score: (n = 0) => note(penta(n % 10, 67)),
            win: () => [0, 2, 4, 7].forEach((s, i) => note(penta(s, 67), { vol: 0.17, when: i * 0.07 })),
            lose: () => [392, 330, 262].forEach((f, i) => fx.blip(f, { dur: 0.14, vol: 0.045, lp: 1600, when: i * 0.13 })),
            wrong: () => fx.blip(147, { dur: 0.1, vol: 0.05, lp: 900, echo: 0 }),
          },
        };
      },

      /** Lantern Night: paper puffs and soft airy pops. */
      lanterns() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 300, 1300);
          const v = Math.min(0.11, vol * 0.65);
          tone({ freq: f, glide: f * 0.92, dur: 0.3, vol: v, attack: 0.012, when, echo: 0.2, pan });
          noise({ type: 'bandpass', freq: 2400, q: 1, dur: 0.05, vol: v * 0.4, attack: 0.005, when, pan });
        };
        return {
          note,
          ui: {
            tap: () => {
              noise({ type: 'lowpass', freq: 1600, dur: 0.04, vol: 0.07, attack: 0.006 });
              tone({ freq: 520, dur: 0.05, vol: 0.03, attack: 0.004, echo: 0.05 });
            },
            open: () => fx.swish({ from: 400, to: 1800, dur: 0.35, vol: 0.05 }),
            close: () => fx.swish({ from: 1800, to: 400, dur: 0.3, vol: 0.045 }),
            back: () => noise({ type: 'lowpass', freq: 900, dur: 0.05, vol: 0.07, attack: 0.006 }),
            score: (n = 0) => note(penta(n % 10, 67)),
            win: () => {
              [0, 2, 4, 7].forEach((s, i) => note(penta(s, 67), { vol: 0.16, when: i * 0.09 }));
              fx.sparkle({ vol: 0.025, when: 0.3, dur: 0.7 });
            },
            lose: () => {
              noise({ type: 'bandpass', freq: 1800, sweep: 300, q: 0.8, dur: 0.5, vol: 0.05, attack: 0.05 });
              tone({ freq: 220, glide: 165, dur: 0.5, vol: 0.06, attack: 0.02, echo: 0.1 });
            },
            wrong: () => noise({ type: 'lowpass', freq: 700, dur: 0.06, vol: 0.08, attack: 0.006 }),
          },
        };
      },

      /** Zip Zap: a party, slide whistles and springy bips. */
      micro() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 330, 1400);
          tone({ freq: f * 0.88, glide: f, type: 'square', dur: 0.12, vol: Math.min(0.055, vol * 0.33), attack: 0.003, when, echo: 0.05, pan, lp: 2600 });
        };
        return {
          note,
          ui: {
            tap: () => fx.blip(600, { dur: 0.05, bend: 1.5, vol: 0.045, lp: 2400 }),
            open: () => tone({ freq: 500, glide: 1500, dur: 0.3, vol: 0.06, attack: 0.03, echo: 0.05 }),
            close: () => tone({ freq: 1500, glide: 500, dur: 0.3, vol: 0.06, attack: 0.03, echo: 0.05 }),
            back: () => tone({ freq: 520, glide: 360, dur: 0.08, vol: 0.07, echo: 0.04 }),
            score: (n = 0) => {
              note(penta(n % 10, 72));
              fx.pop({ freq: 800, vol: 0.05, when: 0.05 });
            },
            win: () => {
              [0, 2, 4, 7].forEach((s, i) => note(penta(s, 72), { vol: 0.17, when: i * 0.06 }));
              tone({ freq: 700, glide: 1800, dur: 0.25, vol: 0.05, attack: 0.03, echo: 0.05, when: 0.26 });
            },
            lose: () => {
              tone({ freq: 294, glide: 277, type: 'sawtooth', dur: 0.22, vol: 0.05, attack: 0.01, echo: 0.05, lp: 1000 });
              tone({ freq: 262, glide: 220, type: 'sawtooth', dur: 0.4, vol: 0.05, attack: 0.01, echo: 0.05, lp: 1000, when: 0.24 });
            },
            wrong: () => fx.blip(150, { dur: 0.15, vol: 0.05, lp: 700, echo: 0 }),
          },
        };
      },

      /** Ježko's Journey: springy hops and a breathy, ocarina-like note from the hills. */
      platform() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 400, 1500);
          const v = Math.min(0.1, vol * 0.6);
          tone({ freq: f * 0.97, glide: f, dur: 0.22, vol: v, attack: 0.018, when, echo: 0.1, pan });
          noise({ type: 'bandpass', freq: f * 2, q: 2, dur: 0.08, vol: v * 0.25, attack: 0.01, when, pan });
        };
        return {
          note,
          ui: {
            tap: () => tone({ freq: 300, glide: 600, dur: 0.08, vol: 0.08, attack: 0.003, echo: 0.04 }),
            open: () => tone({ freq: 330, glide: 990, dur: 0.2, type: 'triangle', vol: 0.07, attack: 0.004, echo: 0.05 }),
            close: () => tone({ freq: 990, glide: 330, dur: 0.2, type: 'triangle', vol: 0.07, attack: 0.004, echo: 0.05 }),
            back: () => tone({ freq: 660, glide: 440, dur: 0.07, type: 'triangle', vol: 0.07, echo: 0.03 }),
            score: (n = 0) => {
              note(penta(n % 10, 72));
              note(penta((n % 10) + 2, 72), { vol: 0.12, when: 0.06 });
            },
            win: () => [0, 2, 4, 7].forEach((s, i) => note(penta(s, 72), { vol: 0.17, when: i * 0.09 })),
            lose: () => tone({ freq: 520, glide: 180, dur: 0.35, type: 'triangle', vol: 0.07, echo: 0.05 }),
            wrong: () => tone({ freq: 200, dur: 0.12, type: 'triangle', vol: 0.08, echo: 0 }),
          },
        };
      },

      /** Air Hockey: hard puck clacks, the table's air, a short arena horn. */
      hockey() {
        const clack = (o = {}) => fx.knock({ freq: 1700, ring: 0.02, bright: 1.6, vol: 0.07, ...o });
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) =>
          tone({ freq: fold(freq, 200, 800), type: 'sawtooth', dur: 0.16, vol: Math.min(0.06, vol * 0.35), attack: 0.004, when, echo: 0.05, pan, lp: 1200 });
        return {
          note,
          ui: {
            tap: () => clack(),
            open: () => noise({ type: 'lowpass', freq: 400, sweep: 1100, dur: 0.5, vol: 0.05, attack: 0.25 }),
            close: () => noise({ type: 'lowpass', freq: 900, sweep: 200, dur: 0.4, vol: 0.045, attack: 0.05 }),
            back: () => {
              clack({ freq: 1400 });
              clack({ freq: 1100, when: 0.07 });
            },
            score: (n = 0) => {
              clack();
              note(penta(n % 10, 60), { when: 0.03 });
            },
            win: () => {
              fx.horn(220, { dur: 0.5, vol: 0.035, lp: 1300 });
              clack({ when: 0.02, vol: 0.05 });
            },
            lose: () => {
              noise({ type: 'bandpass', freq: 2000, sweep: 500, q: 0.8, dur: 0.35, vol: 0.04, attack: 0.03 });
              fx.thud({ freq: 120, vol: 0.06, when: 0.3 });
            },
            wrong: () => fx.thud({ freq: 150, vol: 0.08 }),
          },
        };
      },

      // ---- Cars. ----

      /** Turbo Karts: a cheeky little horn, a buzzy kart engine, coin blips. */
      karts() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) =>
          fx.blip(fold(freq, 400, 1600), { type: 'square', dur: 0.1, vol: Math.min(0.05, vol * 0.3), when, pan, lp: 2600 });
        const meep = (freq = 880, when = 0, vol = 0.03) => fx.horn(freq, { type: 'square', dur: 0.05, vol, lp: 2400, when });
        return {
          note,
          ui: {
            tap: () => meep(),
            open: () => fx.rev({ from: 90, to: 260, dur: 0.35, vol: 0.045, type: 'square', lp: 900 }),
            close: () => fx.rev({ from: 220, to: 70, dur: 0.35, vol: 0.04, type: 'square', lp: 800 }),
            back: () => meep(660),
            score: () => {
              note(988);
              note(1319, { when: 0.07 });
            },
            win: () => {
              meep(880, 0, 0.035);
              meep(880, 0.14, 0.035);
              fx.rev({ from: 120, to: 340, dur: 0.4, vol: 0.04, type: 'square', lp: 1000, when: 0.3 });
            },
            lose: () => {
              for (let i = 0; i < 3; i++) noise({ type: 'lowpass', freq: 300, dur: 0.07, vol: 0.08, attack: 0.005, when: i * 0.12 });
              fx.rev({ from: 140, to: 50, dur: 0.45, vol: 0.035, lp: 600 });
            },
            wrong: () => tone({ freq: 200, glide: 100, dur: 0.12, vol: 0.09, echo: 0 }),
          },
        };
      },

      /** Mountain Road: a real car's dashboard, engine and horn. */
      road() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => fx.clink(fold(freq, 1400, 2800), { vol: Math.min(0.06, vol * 0.4), when, pan });
        return {
          note,
          ui: {
            tap: () => {
              fx.tick({ freq: 2600, vol: 0.06, dur: 0.01 });
              fx.knock({ freq: 900, ring: 0.012, vol: 0.035, bright: 2, when: 0.018 });
            },
            open: () => {
              for (let i = 0; i < 3; i++) noise({ type: 'lowpass', freq: 500, dur: 0.05, vol: 0.06, attack: 0.005, when: i * 0.07 });
              fx.rev({ from: 60, to: 140, dur: 0.5, vol: 0.045, lp: 600, when: 0.2 });
            },
            close: () => fx.rev({ from: 120, to: 40, dur: 0.45, vol: 0.04, lp: 500 }),
            back: () => fx.knock({ freq: 700, ring: 0.02, vol: 0.06, bright: 2.4 }),
            score: (n = 0) => note(penta(n % 10, 84)),
            win: () => {
              fx.horn(392, { dur: 0.12, vol: 0.04, lp: 1600 });
              fx.horn(392, { dur: 0.22, vol: 0.04, lp: 1600, when: 0.2 });
            },
            lose: () => {
              fx.rev({ from: 110, to: 40, dur: 0.6, vol: 0.04, lp: 500 });
              fx.thud({ freq: 100, vol: 0.06, when: 0.45 });
            },
            wrong: () => fx.thud({ freq: 120, vol: 0.09 }),
          },
        };
      },

      /** Čaršija Drive: the van's own two-tone horn, an indicator's tick, coins. */
      carsija() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => fx.clink(fold(freq, 1600, 3200), { vol: Math.min(0.06, vol * 0.4), when, pan });
        const honk = (when = 0, dur = 0.12) => {
          tone({ freq: 587.3, type: 'square', dur: dur + 0.04, hold: dur, vol: 0.03, attack: 0.01, when, echo: 0.03, lp: 1900 });
          tone({ freq: 740, type: 'square', dur: dur + 0.04, hold: dur, vol: 0.03, attack: 0.01, when, echo: 0.03, lp: 1900 });
        };
        return {
          note,
          ui: {
            // The indicator's relay: tick, then a softer tock.
            tap: () => {
              fx.tick({ freq: 1800, q: 3, vol: 0.065, dur: 0.012 });
              fx.knock({ freq: 1100, ring: 0.015, vol: 0.03, bright: 2 });
              fx.knock({ freq: 800, ring: 0.015, vol: 0.02, bright: 2, when: 0.1 });
            },
            open: () => {
              for (let i = 0; i < 4; i++) noise({ type: 'lowpass', freq: 380, dur: 0.06, vol: 0.07, attack: 0.006, when: i * 0.08 });
              fx.rev({ from: 55, to: 75, dur: 0.4, vol: 0.035, lp: 400, type: 'square' });
            },
            close: () => fx.ratchet({ n: 5, vol: 0.04, gap: 0.03, freq: 2400 }),
            back: () => fx.knock({ freq: 800, ring: 0.02, vol: 0.06, bright: 2.2 }),
            score: (n = 0) => note(penta(n % 10, 84)),
            win: () => {
              honk(0);
              honk(0.2);
              note(2400, { when: 0.45, vol: 0.12 });
            },
            lose: () => {
              tone({ freq: 170, glide: 95, dur: 0.22, vol: 0.1, echo: 0 });
              noise({ type: 'lowpass', freq: 380, dur: 0.08, vol: 0.06, when: 0.12 });
            },
            wrong: () => tone({ freq: 170, glide: 95, dur: 0.2, vol: 0.1, echo: 0 }),
          },
        };
      },

      // ---- Drawing. ----

      /** Draw: a wet brush dabbing and swishing; a soft blob of paint. */
      draw() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 300, 900);
          const v = Math.min(0.1, vol * 0.65);
          tone({ freq: f, glide: f * 0.75, dur: 0.14, vol: v, attack: 0.004, when, echo: 0.08, pan });
          noise({ type: 'lowpass', freq: 900, dur: 0.04, vol: v * 0.5, attack: 0.006, when, pan });
        };
        return {
          note,
          ui: {
            tap: () => {
              noise({ type: 'lowpass', freq: 1100, dur: 0.05, vol: 0.08, attack: 0.008 });
              tone({ freq: 260, dur: 0.03, vol: 0.03, attack: 0.003, echo: 0 });
            },
            open: () => fx.swish({ from: 600, to: 2200, dur: 0.25, vol: 0.05 }),
            close: () => fx.swish({ from: 2200, to: 600, dur: 0.25, vol: 0.045 }),
            back: () => noise({ type: 'lowpass', freq: 800, dur: 0.05, vol: 0.075, attack: 0.008 }),
            score: (n = 0) => note(penta(n % 10, 67)),
            win: () => [0, 2, 4, 7].forEach((s, i) => note(penta(s, 67), { vol: 0.16, when: i * 0.09 })),
            lose: () => fx.swish({ from: 2000, to: 300, dur: 0.5, vol: 0.05 }),
            wrong: () => noise({ type: 'lowpass', freq: 500, dur: 0.06, vol: 0.09, attack: 0.008 }),
          },
        };
      },

      /** Colouring: wax crayons, grainy on paper, rattling in their tin. */
      coloring() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 300, 1200);
          const v = Math.min(0.11, vol * 0.65);
          tone({ freq: f, type: 'triangle', dur: 0.2, vol: v, attack: 0.003, when, echo: 0.06, pan });
          noise({ type: 'lowpass', freq: 600, dur: 0.02, vol: v * 0.5, attack: 0.002, when, pan });
        };
        return {
          note,
          ui: {
            tap: () => fx.scratch({ n: 2, vol: 0.06, freq: 1800, len: 0.014, gap: 0.014 }),
            open: () => fx.rattle({ n: 5, vol: 0.045, freq: 1500, body: 650, gap: 0.04, slow: 1.08 }),
            close: () => {
              fx.knock({ freq: 420, vol: 0.06, ring: 0.04 });
              fx.tick({ freq: 2200, vol: 0.04, when: 0.02 });
            },
            back: () => fx.scratch({ n: 2, vol: 0.05, freq: 1300, len: 0.016, gap: 0.02 }),
            score: (n = 0) => note(penta(n % 10, 67)),
            win: () => {
              fx.scratch({ n: 4, vol: 0.045, freq: 2000, len: 0.05, gap: 0.06 });
              [0, 2, 4].forEach((s, i) => note(penta(s, 67), { vol: 0.16, when: 0.3 + i * 0.1 }));
            },
            lose: () => {
              note(penta(2, 60), { vol: 0.13 });
              note(penta(0, 60), { vol: 0.12, when: 0.16 });
            },
            wrong: () => {
              noise({ type: 'bandpass', freq: 900, q: 1, dur: 0.05, vol: 0.06, attack: 0.012 });
              noise({ type: 'bandpass', freq: 800, q: 1, dur: 0.05, vol: 0.05, attack: 0.012, when: 0.075 });
            },
          },
        };
      },

      /** Whiteboard: marker caps, a marker's squeaky stroke, a felt eraser. */
      whiteboard() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 500, 1500);
          tone({ freq: f, glide: f * 1.06, dur: 0.09, vol: Math.min(0.06, vol * 0.4), attack: 0.01, when, echo: 0.04, pan });
        };
        const cap = (o = {}) => {
          fx.tick({ freq: 3500, q: 2, vol: 0.06, dur: 0.008, ...o });
          fx.knock({ freq: 1300, ring: 0.012, vol: 0.035, bright: 2, ...o });
        };
        return {
          note,
          ui: {
            // A marker's cap pulled off: a small pop and a click.
            tap: () => {
              fx.pop({ freq: 1100, vol: 0.06 });
              fx.tick({ freq: 3500, q: 2, vol: 0.04, dur: 0.008, when: 0.01 });
            },
            open: () => noise({ type: 'bandpass', freq: 2400, sweep: 3000, q: 1.5, dur: 0.18, vol: 0.04, attack: 0.03 }),
            close: () => {
              cap();
              cap({ when: 0.05 });
            },
            back: () => cap({ freq: 900 }),
            score: (n = 0) => note(penta(n % 10, 72)),
            win: () => {
              for (let i = 0; i < 3; i++) noise({ type: 'bandpass', freq: 2400 + i * 300, sweep: 3200, q: 1.5, dur: 0.12, vol: 0.035, attack: 0.02, when: i * 0.14 });
              note(penta(4, 72), { when: 0.45 });
            },
            lose: () => noise({ type: 'lowpass', freq: 700, sweep: 300, dur: 0.35, vol: 0.06, attack: 0.05 }),
            wrong: () => {
              noise({ type: 'lowpass', freq: 700, dur: 0.06, vol: 0.07, attack: 0.012 });
              noise({ type: 'lowpass', freq: 650, dur: 0.06, vol: 0.06, attack: 0.012, when: 0.08 });
            },
          },
        };
      },

      // ---- Calm scenes and the rest. ----

      /** Fireplace: crackles, the whoomph of a log catching, embers. */
      fireplace() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) =>
          tone({ freq: fold(freq, 150, 500), dur: 0.4, vol: Math.min(0.08, vol * 0.5), attack: 0.03, when, echo: 0.1, pan });
        return {
          note,
          ui: {
            tap: () => fx.crackle({ n: 2, vol: 0.06, spread: 0.05 }),
            open: () => noise({ type: 'lowpass', freq: 200, sweep: 900, dur: 0.4, vol: 0.07, attack: 0.12 }),
            close: () => noise({ type: 'bandpass', freq: 3000, sweep: 800, q: 0.8, dur: 0.4, vol: 0.03, attack: 0.05 }),
            back: () => {
              fx.crackle({ n: 1, vol: 0.06, spread: 0 });
              fx.thud({ freq: 110, vol: 0.05, when: 0.02 });
            },
            score: () => fx.crackle({ n: 3, vol: 0.06 }),
            win: () => {
              noise({ type: 'lowpass', freq: 200, sweep: 1000, dur: 0.45, vol: 0.07, attack: 0.12 });
              fx.crackle({ n: 5, vol: 0.06, when: 0.2, spread: 0.4 });
            },
            lose: () => noise({ type: 'bandpass', freq: 3000, sweep: 800, q: 0.8, dur: 0.5, vol: 0.03, attack: 0.05 }),
            wrong: () => fx.thud({ freq: 110, vol: 0.07 }),
          },
        };
      },

      /** Watch: a soft remote-control click; the film is what you hear. */
      videos() {
        // A rubbery remote-control button: muffled, with a low body.
        const click = (freq = 1100, body = 420, vol = 0.06) => {
          noise({ type: 'lowpass', freq, q: 0.7, dur: 0.025, vol, attack: 0.002 });
          tone({ freq: body, glide: body * 0.8, dur: 0.03, vol: vol * 0.6, attack: 0.002, echo: 0 });
        };
        return {
          maxArp: 2,
          note: (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => tone({ freq: fold(freq, 400, 1000), dur: 0.2, vol: Math.min(0.06, vol * 0.4), attack: 0.004, when, echo: 0.05, pan }),
          ui: {
            tap: () => click(),
            open: () => noise({ type: 'lowpass', freq: 300, sweep: 1200, dur: 0.25, vol: 0.04, attack: 0.08 }),
            close: () => noise({ type: 'lowpass', freq: 1200, sweep: 300, dur: 0.25, vol: 0.04, attack: 0.05 }),
            back: () => click(800, 340, 0.055),
            score: () => click(),
            win: () => click(),
            lose: () => click(700, 300, 0.05),
            wrong: () => click(700, 300, 0.05),
          },
        };
      },

      /** Mačka: soft paws on a cushion, a ball of yarn. */
      kitten() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => {
          const f = fold(freq, 350, 1000);
          tone({ freq: f * 0.9, glide: f, type: 'triangle', dur: 0.15, vol: Math.min(0.08, vol * 0.5), attack: 0.012, when, echo: 0.06, pan });
        };
        return {
          note,
          ui: {
            tap: () => fx.pat({ freq: 600, vol: 0.08, body: 200 }),
            open: () => fx.swish({ from: 500, to: 1400, dur: 0.25, vol: 0.04 }),
            close: () => fx.swish({ from: 1400, to: 500, dur: 0.25, vol: 0.04 }),
            back: () => {
              fx.pat({ freq: 600, vol: 0.07, body: 200 });
              fx.pat({ freq: 500, vol: 0.06, body: 180, when: 0.09 });
            },
            score: (n = 0) => note(penta(n % 10, 67)),
            win: () => [0, 2, 4, 7].forEach((s, i) => note(penta(s, 67), { vol: 0.15, when: i * 0.09 })),
            lose: () => tone({ freq: 400, glide: 280, type: 'triangle', dur: 0.3, vol: 0.06, attack: 0.02, echo: 0.05 }),
            wrong: () => fx.pat({ freq: 400, vol: 0.08, body: 160 }),
          },
        };
      },

      /** Bowling: a maple lane, rolling thunder, hollow pins clattering. */
      bowling() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) =>
          fx.marimba(fold(freq, 220, 800), { vol: Math.min(0.13, vol * 0.75), when, pan, dur: 0.3, echo: 0.12 });
        const pins = (n, when = 0, vol = 0.06) => fx.rattle({ n, vol, when, freq: 1700, body: 850, gap: 0.03, slow: 1.25 });
        return {
          note,
          ui: {
            tap: () => fx.knock({ freq: 340, vol: 0.09, ring: 0.07, bright: 3 }),
            // The ball rolling back up the return and clacking against the others.
            open: () => {
              noise({ type: 'lowpass', freq: 260, sweep: 500, dur: 0.45, vol: 0.08, attack: 0.1 });
              fx.knock({ freq: 520, vol: 0.08, ring: 0.05, bright: 2.2, when: 0.42 });
              fx.knock({ freq: 470, vol: 0.05, ring: 0.05, bright: 2.2, when: 0.5 });
            },
            close: () => noise({ type: 'lowpass', freq: 220, sweep: 90, dur: 0.4, vol: 0.07, attack: 0.03 }),
            back: () => {
              fx.knock({ freq: 320, vol: 0.08, ring: 0.06, bright: 3 });
              fx.knock({ freq: 250, vol: 0.07, ring: 0.07, bright: 3, when: 0.08 });
            },
            score: (n = 0) => {
              pins(2, 0, 0.045);
              note(penta(n % 10, 67), { vol: 0.14, when: 0.05 });
            },
            win: () => {
              pins(5);
              [0, 2, 4].forEach((s, i) => note(penta(s, 67), { vol: 0.16, when: 0.25 + i * 0.1 }));
            },
            lose: () => noise({ type: 'lowpass', freq: 300, sweep: 80, dur: 0.6, vol: 0.07, attack: 0.05 }),
            wrong: () => fx.knock({ freq: 200, vol: 0.08, ring: 0.08, bright: 2 }),
          },
        };
      },

      /**
       * Any app without a voice of its own: soft and natural, no bells, so a
       * new app (Islamic or not) never sounds wrong before it gets one.
       */
      default() {
        const note = (freq, { vol = 0.15, when = 0, pan = 0 } = {}) => fx.drop(natural(freq, 700, 1400), { vol: Math.min(0.08, vol * 0.5), when, pan, echo: 0.15 });
        return {
          maxArp: 3,
          note,
          ui: {
            tap: () => fx.pat({ freq: 1100, vol: 0.07, body: 380 }),
            open: () => fx.swish({ from: 500, to: 1600, dur: 0.25, vol: 0.04 }),
            close: () => fx.swish({ from: 1600, to: 500, dur: 0.25, vol: 0.04 }),
            back: () => {
              fx.pat({ freq: 1000, vol: 0.065, body: 340 });
              fx.pat({ freq: 800, vol: 0.055, body: 280, when: 0.08 });
            },
            score: () => note(1100),
            win: () => {
              note(1150);
              note(950, { when: 0.16 });
              note(1300, { when: 0.31 });
            },
            lose: () => {
              fx.knock({ freq: 300, vol: 0.06, ring: 0.08, bright: 2 });
              fx.knock({ freq: 240, vol: 0.05, ring: 0.09, bright: 2, when: 0.14 });
            },
            wrong: () => fx.knock({ freq: 260, vol: 0.06, ring: 0.07, bright: 2 }),
          },
        };
      },
    };

    // MIX_TABLE_START
    /**
     * Each voice's mix: a multiplier per sound, set by measuring A-weighted
     * loudness against the old shared chimes, so every app ends up a little
     * quieter than before (the Islamic apps, Makkah & Madinah and Watch more so).
     */
    const MIX = {
      quran: { tap: 3.6, open: 4.5, close: 3.8, back: 3.1, score: 2.6, win: 3.7, lose: 1.6, wrong: 1, note: 2.4 },
      alif: { tap: 1.8, open: 7.2, close: 4.5, back: 2.8, score: 2.5, win: 4.5, lose: 1.9, wrong: 2.4, note: 2.2 },
      tasbih: { tap: 2.7, open: 6.7, close: 5.2, back: 3.5, score: 4.9, win: 7.6, lose: 2.2, wrong: 1.1, note: 4.1 },
      haramain: { tap: 3.5, open: 10, close: 6.8, back: 5.4, score: 6.2, win: 10, lose: 3.2, wrong: 1.6, note: 2.6 },
      ludo: { tap: 1.1, open: 10, close: 2.7, back: 1.8, score: 1.3, win: 2.4, lose: 0.9, wrong: 0.8, note: 0.9 },
      four: { tap: 1.4, open: 5.4, close: 8.7, back: 1.8, score: 1.5, win: 3, lose: 2, wrong: 1.2, note: 1.3 },
      pairs: { tap: 4.5, open: 10, close: 10, back: 4.5, score: 1.7, win: 2.5, lose: 0.5, wrong: 1.6, note: 1.4 },
      sudoku: { tap: 6.3, open: 10, close: 7.8, back: 5.3, score: 1.4, win: 2, lose: 0.8, wrong: 3.4, note: 1.1 },
      mathstars: { tap: 1.6, open: 5.1, close: 4.1, back: 2.3, score: 1.6, win: 2.4, lose: 0.6, wrong: 0.9, note: 1.4 },
      aquarium: { tap: 1.3, open: 4.3, close: 3.2, back: 2.4, score: 2, win: 4, lose: 1.2, wrong: 0.9, note: 1.8 },
      fishing: { tap: 9, open: 6.3, close: 5.9, back: 9.9, score: 2, win: 4.1, lose: 1.1, wrong: 0.8, note: 1.9 },
      comet: { tap: 1.6, open: 5.6, close: 2, back: 2.5, score: 1.9, win: 2.7, lose: 0.6, wrong: 1.2, note: 1.9 },
      bounce: { tap: 2.1, open: 5.8, close: 2.3, back: 3.1, score: 2.6, win: 3.7, lose: 1.2, wrong: 1.1, note: 2.2 },
      lanterns: { tap: 2.9, open: 10, close: 9.3, back: 5.8, score: 1.6, win: 2.2, lose: 1.6, wrong: 2.4, note: 1.3 },
      micro: { tap: 2, open: 3.1, close: 1.4, back: 2.1, score: 3, win: 4.6, lose: 1.7, wrong: 1, note: 2.9 },
      platform: { tap: 1.4, open: 4.6, close: 1.8, back: 2.2, score: 1.7, win: 2.4, lose: 0.9, wrong: 1.1, note: 1.6 },
      hockey: { tap: 1.5, open: 10, close: 10, back: 2, score: 2.7, win: 5.9, lose: 2.1, wrong: 1.4, note: 3.6 },
      karts: { tap: 0.7, open: 4.2, close: 3.2, back: 1, score: 3, win: 2.9, lose: 2.1, wrong: 1, note: 3.2 },
      road: { tap: 3.2, open: 4.5, close: 3.6, back: 2.8, score: 2, win: 5.5, lose: 1.9, wrong: 1.2, note: 2.2 },
      carsija: { tap: 2.8, open: 5.4, close: 10, back: 2.2, score: 2.2, win: 3.5, lose: 1.2, wrong: 0.9, note: 2.2 },
      draw: { tap: 3.4, open: 10, close: 8.1, back: 5.6, score: 1.9, win: 3.8, lose: 2.7, wrong: 2.9, note: 1.8 },
      coloring: { tap: 7.6, open: 10, close: 3.5, back: 10, score: 1.9, win: 3.8, lose: 0.9, wrong: 3.4, note: 1.7 },
      whiteboard: { tap: 1.3, open: 10, close: 5.5, back: 4.4, score: 3.1, win: 6.7, lose: 4.5, wrong: 4.1, note: 3.2 },
      fireplace: { tap: 2.2, open: 10, close: 7.9, back: 2.8, score: 4.3, win: 10, lose: 3, wrong: 1.7, note: 2.3 },
      videos: { tap: 2.6, open: 10, close: 4.5, back: 3.9, score: 4.5, win: 10, lose: 3.9, wrong: 1.5, note: 1.3 },
      kitten: { tap: 3.3, open: 10, close: 10, back: 5.3, score: 2.5, win: 5.1, lose: 1.3, wrong: 3.1, note: 2.4 },
      bowling: { tap: 1.2, open: 3.4, close: 10, back: 1.9, score: 1.5, win: 2.3, lose: 6.4, wrong: 1.1, note: 1.4 },
      default: { tap: 3.1, open: 10, close: 7.4, back: 4.9, score: 2.4, win: 3.2, lose: 1.6, wrong: 1, note: 2.4 },
    };
    // MIX_TABLE_END

    /**
     * The sound object an app gets as ctx.sound: everything shared, with ui,
     * chime and arp in the app's own voice. `voice` may name another app's
     * voice (an app can ask for one with `voice` in NNApps.register).
     */
    function forApp(id, voice) {
      const name = [voice, id].find((v) => typeof v === 'string' && Object.prototype.hasOwnProperty.call(VOICES, v)) || 'default';
      const made = VOICES[name]();
      const mix = MIX[name] || {};
      /** Runs a voice's sound at its mix level. Every sound is scheduled right away, so this is enough. */
      const leveled = (key, fn) => {
        const k = typeof mix[key] === 'number' ? mix[key] : 1;
        return (...args) => {
          const was = level;
          level = was * k;
          try {
            fn(...args);
          } finally {
            level = was;
          }
        };
      };
      const max = made.maxArp || 4;
      const note = leveled('note', (freq, opts) => made.note(freq, opts || {}));
      const arpIn = (steps, { root = 72, gap = 0.075, vol = 0.18, dur = 0.7, when = 0 } = {}) => {
        fewSteps(steps, max).forEach((s, i) => note(penta(s, root), { vol, dur, when: when + i * gap }));
      };
      const ownUi = {};
      for (const key of Object.keys(made.ui)) ownUi[key] = leveled(key, made.ui[key]);
      return { ...api, voice: name, ui: ownUi, chime: note, arp: arpIn };
    }

    function setMuted(value) {
      muted = !!value;
      try {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      } catch {
        /* not kept */
      }
      if (master && ac) master.gain.setTargetAtTime(muted ? 0 : familyVolume(), ac.currentTime, 0.02);
      listeners.forEach((fn) => fn(muted));
    }

    const api = {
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
      /** The launcher's light shared sounds. Apps get their own voice instead (forApp). */
      ui,
      /** Ready-made short effects: knock, tick, pat, drop, bubble, rustle, rattle, horn, ... */
      fx,
      midi,
      penta,
      muted: () => muted,
      setMuted,
      toggle: () => setMuted(!muted),
      /** Re-reads the volume from the family's settings (after Postavke changes it). */
      refreshVolume() {
        if (master && ac) master.gain.setTargetAtTime(muted ? 0 : familyVolume(), ac.currentTime, 0.05);
      },
      onChange(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      unlock: () => ensure(),
      forApp,
    };
    return api;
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
    const def = defs.get(id);
    return {
      id,
      // The app's own voice; an app may borrow another's with `voice: '<id>'` in register().
      sound: sound.forApp(id, def && def.voice),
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

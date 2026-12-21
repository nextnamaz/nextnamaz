/*
 * NextNamaz ezan, on this TV only. Lives on the Raspberry Pi
 * (/var/www/nextnamaz/nn-local/); games.js loads it and calls it when a
 * prayer time comes and the family has the ezan switched on.
 *
 *   NNAdhan.play({ prayer, name, allowedSound, volume? })
 *       prayer: fajr | dhuhr | asr | maghrib | isha; name: "Podne" and so on.
 *       Shows "Ezan — <name>" in a calm bar over the prayer screen with one
 *       big "Utišaj" button, and plays the ezan (volume 0.6 unless given,
 *       1 s fade-in).
 *   NNAdhan.stop()       everything gone at once: no element, timer or sound.
 *   NNAdhan.isPlaying()  true while the bar is up (sound or not), until it
 *                        starts to go or stop().
 *
 * The bar always hides itself: 3 s after the ezan ends; 5 s after the
 * recording turns out not to be there (offline, Wikimedia's "too many
 * requests", 15 s without sound), showing the text only meanwhile; after
 * 20 s, text only, when allowedSound is false; and never later than 6 min.
 * A tap on Utišaj (or on a text-only bar) stops the sound and removes
 * everything at once. No error is ever shown and nothing is retried: one
 * request per ezan.
 *
 * The recordings are streamed from Wikimedia Commons as the ezan starts and
 * never saved:
 *
 *   Sabah (fajr), with "es-salatu hajrun minen-nevm":
 *     "Eid al-Fitr Fajr azan at Malmö Mosque - 19 August 2012.webm"
 *     Ezani Sabahut, the sabah ezan on Bajram morning, muezzin Besim Azemi,
 *     Islamic Center Malmö (Qendra Islame Malmö), Sweden. 4:08.
 *     CC BY 3.0 (the mosque's own YouTube upload, licence reviewed on Commons).
 *     https://commons.wikimedia.org/wiki/File:Eid_al-Fitr_Fajr_azan_at_Malm%C3%B6_Mosque_-_19_August_2012.webm
 *     A video: this plays the sound of Commons' smallest copy (240p, 13 MB),
 *     from 0:11.5, just before the first "Allahu ekber".
 *
 *   Podne, ikindija, akšam, jacija:
 *     "33937 ejaz215 call-to-prayer-from-the-prophet-s-mo.ogg"
 *     The ezan from the Prophet's Mosque in Medina, recorded by ejaz215
 *     (Freesound sound 33937). 3:07, Ogg Vorbis, 3 MB. CC BY 3.0.
 *     https://commons.wikimedia.org/wiki/File:33937_ejaz215_call-to-prayer-from-the-prophet-s-mo.ogg
 *
 * Wikimedia has no openly licensed ezan from a Bosnian mosque.
 *
 * The TV page sends no Referer (next.config.ts), so the screen id stays here.
 */
(() => {
  'use strict';
  if (window.NNAdhan) return;

  const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/';
  const RECORDINGS = {
    fajr: {
      src: `${COMMONS}transcoded/b/b1/Eid_al-Fitr_Fajr_azan_at_Malm%C3%B6_Mosque_-_19_August_2012.webm/Eid_al-Fitr_Fajr_azan_at_Malm%C3%B6_Mosque_-_19_August_2012.webm.240p.vp9.webm`,
      from: 11.5,
    },
    other: {
      src: `${COMMONS}7/7c/33937_ejaz215_call-to-prayer-from-the-prophet-s-mo.ogg`,
      from: 0,
    },
  };
  const NAMES = { fajr: 'Zora', dhuhr: 'Podne', asr: 'Ikindija', maghrib: 'Akšam', isha: 'Jacija' };

  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';
  const VOLUME = 0.6;
  const FADE_IN_MS = 1000;
  const OUT_MS = 400; // the bar slides away (and any sound fades) this long
  const AFTER_END_MS = 3000; // the ezan has ended: the bar stays this long
  const FAILED_MS = 5000; // no recording to be had: text only, this long
  const SILENT_MS = 20_000; // allowedSound false: text only, this long
  const STALL_MS = 15_000; // no sound for this long: give up on it
  const LONGEST_MS = 6 * 60_000; // whatever happens, the bar is gone by then
  const SHORT_FADE_MS = 3000; // maxSeconds reached: the ezan fades out this slowly

  // A slender Bosnian minaret: alem with the crescent, cone, šerefe.
  const MINARET = `<svg viewBox="0 0 40 92" aria-hidden="true">
<path d="M20 1.5a3.4 3.4 0 1 0 2.6 5.6a2.7 2.7 0 1 1 0-4.4A3.4 3.4 0 0 0 20 1.5z"/>
<rect x="19.2" y="7.5" width="1.6" height="4" rx=".8"/>
<path d="M20 11.5L13.5 30h13z"/>
<rect x="14.5" y="30" width="11" height="14"/>
<rect x="10.5" y="44" width="19" height="4" rx="1.5"/>
<path d="M12 48h16l-2.5 4h-11z"/>
<rect x="14.5" y="52" width="11" height="34"/>
<rect x="11.5" y="86" width="17" height="5" rx="1"/>
</svg>`;
  const MUTED = `<svg viewBox="0 0 24 24" aria-hidden="true">
<path d="M3.5 9.2h3.8L12 5v14l-4.7-4.2H3.5z" fill="currentColor"/>
<path d="M15.8 9.3l5.4 5.4M21.2 9.3l-5.4 5.4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
</svg>`;

  const STYLE = `
:host { all: initial; }
.card { position: fixed; left: 24px; right: 24px; bottom: 20px; box-sizing: border-box; display: flex; align-items: center; gap: 26px;
  min-height: 136px; padding: 18px 18px 18px 30px; border-radius: 28px; background: #0e1530; color: #f7f4ec; font-family: ${FONT};
  box-shadow: inset 0 0 0 2px #1f2a4d; user-select: none; -webkit-user-select: none; touch-action: none; cursor: default;
  animation: nn-in .3s cubic-bezier(.2, .8, .2, 1) both; }
.card.out { animation: nn-out .4s ease both; }
.mark { flex: none; width: 40px; height: 92px; fill: #f2b33d; }
.mark svg { display: block; width: 100%; height: 100%; }
.title { flex: 1; min-width: 0; font-size: clamp(30px, 5vw, 58px); font-weight: 600; line-height: 1.1; letter-spacing: -.01em;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.title span { color: #b9c0d6; font-weight: 400; }
.mute { flex: none; display: flex; align-items: center; justify-content: center; gap: 14px; box-sizing: border-box;
  min-width: 250px; height: 100px; padding: 0 34px 0 28px; margin: 0; border: 0; border-radius: 22px;
  background: #f2b33d; color: #1c1405; font: 600 40px/1 ${FONT}; letter-spacing: -.005em; cursor: pointer;
  touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.mute:active { background: #d9992a; }
.mute:focus { outline: none; }
.mute:focus-visible { outline: 3px solid #f7f4ec; outline-offset: 3px; }
.mute svg { width: 46px; height: 46px; flex: none; }
.card.text-only .mute { display: none; }
.card.text-only { cursor: pointer; }
@keyframes nn-in { from { transform: translateY(32px); opacity: 0; } }
@keyframes nn-out { to { transform: translateY(32px); opacity: 0; } }
`;

  // Kept from the bar's own taps: the prayer screen must not see them.
  const SWALLOW = ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'contextmenu'];

  let run = null; // the ezan on screen now

  function play(opts = {}) {
    stop();
    const prayer = String(opts.prayer || '');
    const name = String(opts.name || NAMES[prayer] || '');
    const volume = Number.isFinite(opts.volume) ? Math.min(1, Math.max(0, opts.volume)) : VOLUME;
    const r = { timers: new Set(), fade: 0, audio: null, host: null, card: null, closing: false, started: false, ended: false, textOnly: false, stall: 0 };
    // maxSeconds: only the start of the ezan (the family's choice), then a slow fade.
    r.maxMs = Number(opts.maxSeconds) > 0 ? Number(opts.maxSeconds) * 1000 : 0;
    run = r;
    build(r, name);
    if (!opts.allowedSound) {
      textOnly(r, SILENT_MS);
      return;
    }
    try {
      listen(r, prayer === 'fajr' ? RECORDINGS.fajr : RECORDINGS.other, volume);
    } catch {
      textOnly(r, FAILED_MS);
    }
  }

  function build(r, name) {
    const host = document.createElement('div');
    host.setAttribute('data-nn-adhan', '');
    // games.js counts a tap on [data-nn-phone] as "not a tap on the prayer
    // screen" (no reminder), so the bar carries it too.
    host.setAttribute('data-nn-phone', '');
    host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLE}</style>`;
    const card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('role', 'status');
    card.setAttribute('aria-live', 'polite');
    const mark = document.createElement('div');
    mark.className = 'mark';
    mark.innerHTML = MINARET;
    const title = document.createElement('div');
    title.className = 'title';
    const ezan = document.createElement('span');
    ezan.textContent = 'Ezan — ';
    title.append(ezan, name); // text, never HTML
    const mute = document.createElement('button');
    mute.type = 'button';
    mute.className = 'mute';
    mute.setAttribute('aria-label', 'Utišaj ezan');
    mute.innerHTML = `${MUTED}<span>Utišaj</span>`;
    card.append(mark, title, mute);
    root.appendChild(card);
    // On <html>, not <body>: the open catalog hides everything else in body.
    document.documentElement.appendChild(host);
    r.host = host;
    r.card = card;

    // Utišaj: the sound stops and everything goes at once. On click, the
    // tap's last event, so no part of the tap lands on the prayer screen
    // once the bar is gone.
    mute.addEventListener('click', () => {
      if (run === r) stop();
    });
    card.addEventListener('click', () => {
      if (run === r && card.classList.contains('text-only')) stop();
    });
    for (const type of SWALLOW) card.addEventListener(type, (e) => e.stopPropagation());
    later(r, () => close(r), LONGEST_MS);
  }

  function listen(r, rec, volume) {
    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.volume = 0;
    r.audio = audio;
    r.host.shadowRoot.appendChild(audio); // no controls: never drawn
    const mine = (fn) => (e) => {
      if (run === r && r.audio === audio) fn(e);
    };
    audio.addEventListener(
      'playing',
      mine(() => {
        unstall(r);
        if (r.started || r.closing) return;
        r.started = true;
        fadeTo(r, volume, FADE_IN_MS);
        if (r.maxMs) {
          later(r, () => {
            if (run !== r || r.closing || r.ended) return;
            r.ended = true;
            unstall(r);
            fadeTo(r, 0, SHORT_FADE_MS);
            later(r, () => close(r), SHORT_FADE_MS + 1500);
          }, r.maxMs);
        }
      })
    );
    audio.addEventListener('timeupdate', mine(() => r.started && unstall(r)));
    audio.addEventListener('waiting', mine(() => stalling(r)));
    audio.addEventListener(
      'ended',
      mine(() => {
        if (r.ended) return;
        r.ended = true;
        unstall(r);
        later(r, () => close(r), AFTER_END_MS);
      })
    );
    audio.addEventListener('error', mine(() => !r.ended && textOnly(r, FAILED_MS)));
    stalling(r);
    audio.src = rec.from ? `${rec.src}#t=${rec.from}` : rec.src;
    const p = audio.play();
    if (p && p.catch) {
      p.catch((err) => {
        if (run === r && r.audio === audio && !r.started && !(err && err.name === 'AbortError')) textOnly(r, FAILED_MS);
      });
    }
  }

  /** No sound (none allowed, or none to be had): the words only, for a while. */
  function textOnly(r, ms) {
    if (run !== r || r.closing || r.textOnly) return;
    r.textOnly = true;
    unstall(r);
    release(r);
    r.card.classList.add('text-only');
    later(r, () => close(r), ms);
  }

  function stalling(r) {
    if (r.stall || r.ended) return;
    r.stall = later(r, () => {
      r.stall = 0;
      textOnly(r, FAILED_MS);
    }, STALL_MS);
  }

  function unstall(r) {
    if (!r.stall) return;
    clearTimeout(r.stall);
    r.timers.delete(r.stall);
    r.stall = 0;
  }

  /** The bar hiding itself: any sound fades, it slides away, then nothing is left. */
  function close(r) {
    if (run !== r || r.closing) return;
    r.closing = true;
    r.card.classList.add('out');
    if (r.audio && !r.audio.paused && r.audio.volume > 0) fadeTo(r, 0, OUT_MS);
    later(r, () => {
      if (run === r) stop();
    }, OUT_MS);
  }

  function stop() {
    const r = run;
    run = null;
    if (!r) return;
    for (const t of r.timers) clearTimeout(t);
    r.timers.clear();
    clearInterval(r.fade);
    r.fade = 0;
    release(r);
    if (r.host) r.host.remove();
  }

  function release(r) {
    const audio = r.audio;
    r.audio = null;
    if (!audio) return;
    clearInterval(r.fade);
    r.fade = 0;
    try {
      audio.pause();
      audio.removeAttribute('src');
      audio.load(); // drops the download
    } catch {
      /* gone either way */
    }
    audio.remove();
  }

  function fadeTo(r, target, ms) {
    const audio = r.audio;
    if (!audio) return;
    clearInterval(r.fade);
    const from = audio.volume;
    const t0 = performance.now();
    r.fade = setInterval(() => {
      if (r.audio !== audio) {
        clearInterval(r.fade);
        r.fade = 0;
        return;
      }
      const k = Math.min(1, (performance.now() - t0) / ms);
      audio.volume = Math.min(1, Math.max(0, from + (target - from) * k));
      if (k >= 1) {
        clearInterval(r.fade);
        r.fade = 0;
      }
    }, 25);
  }

  function later(r, fn, ms) {
    const id = setTimeout(() => {
      r.timers.delete(id);
      if (run === r) fn();
    }, ms);
    r.timers.add(id);
    return id;
  }

  window.NNAdhan = {
    play,
    stop,
    isPlaying: () => !!run && !run.closing,
  };
})();

/*
 * NextNamaz catalog easter eggs, on this TV only.
 *
 * games.js loads this the first time the catalog opens and calls
 * NNEggs.open(api) each time it opens, NNEggs.close() as it closes. Every egg
 * is wrapped on its own, so one that fails can never break the catalog or the
 * TV. Decorations live in a layer inside the home view: they hide with it
 * while an app is open, and let taps through to tiles, tabs and the corner
 * buttons except on the egg itself.
 *
 * Nothing appears on the menu by itself to be read: no banners, lines,
 * chips or pop-ups. What is left is either started by the family (catching
 * the star, petting the cat, the 5-tap clock, tapping the moon) or a small
 * still decoration that covers nothing. Nothing runs a loop: the star and
 * the cat animate only for their few seconds.
 *
 *   1. Shooting star   ~1 in 3 opens, 6–30 s in. Catch it: the secret tab.
 *   2. The cat         ~1 in 4 opens. Pet it on 3 days and it moves in.
 *   3. Ramadan         still lanterns hung in the header's gaps.
 *   4. Night           a small still moon (the real phase) between Isha and
 *                      Fajr; tap it for its name.
 *   5. Desk clock      tap the clock 5 times: a big flip clock.
 *
 * Tests can set window.__nnEggsTest = { now, hijri: {day, month, year},
 * force: 'star' | ['star', 'cat', ...], chance: 0..1, delay: ms } before the
 * catalog opens. Nothing reads it unless it is there.
 */
(() => {
  'use strict';
  if (window.NNEggs) return;

  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';
  const NAVY = '#070b1c';
  const PANEL = '#0e1530';
  const AMBER = '#f2b33d';
  const INK = '#f2f4fa';
  const DIM = '#8f98b3';
  const FLAT = ['#f2b33d', '#e0533d', '#2f8fc4', '#3f9c6e', '#8a63d2', '#f2f4fa', '#e9823a', '#d94c6a'];

  const K = {
    stars: 'nn-eggs-stars',
    catDays: 'nn-eggs-cat-days',
    catHome: 'nn-eggs-cat-home',
  };
  const HIJRI_MONTHS = ['muharrem', 'safer', 'rebiu-l-evvel', 'rebiu-l-ahir', 'džumade-l-ula', 'džumade-l-uhra',
    'redžeb', "ša'ban", 'ramazan', 'ševval', "zu-l-ka'de", 'zu-l-hidždže'];
  const PRAYERS = [['fajr', 'Zora'], ['dhuhr', 'Podne'], ['asr', 'Ikindija'], ['maghrib', 'Akšam'], ['isha', 'Jacija']];

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  const recall = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  };
  const remember = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* not kept: fine */
    }
  };
  const test = () => {
    try {
      const t = window.__nnEggsTest;
      return t && typeof t === 'object' ? t : null;
    } catch {
      return null;
    }
  };
  const dayKey = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  /** "HH:MM" to minutes after midnight, or null. */
  const minutesOf = (time) => {
    const [h, m] = String(time || '').split(':').map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  };

  function hijriOf(date) {
    const t = test();
    if (t && t.hijri && t.hijri.month) {
      return { day: Number(t.hijri.day) || 1, month: Number(t.hijri.month), year: Number(t.hijri.year) || 1448 };
    }
    try {
      const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(date);
      const get = (type) => parseInt((parts.find((p) => p.type === type) || {}).value, 10);
      const day = get('day');
      const month = get('month');
      if (!day || !month) return null;
      return { day, month, year: get('year') || 0 };
    } catch {
      return null;
    }
  }

  const STAR4 = 'M12 0 14.6 9.4 24 12 14.6 14.6 12 24 9.4 14.6 0 12 9.4 9.4Z';
  const svgStar = (size, colour) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${STAR4}" fill="${colour}"/></svg>`;
  const HEART = 'M12 21C3.5 14.6 3 7.4 7.6 5.6c1.9-.7 3.4.2 4.4 1.7 1-1.5 2.5-2.4 4.4-1.7C21 7.4 20.5 14.6 12 21z';

  const STYLE = `
#nn-catalog .nn-eggs { position: absolute; inset: 0; pointer-events: none; z-index: 4; overflow: hidden; contain: strict; }
#nn-catalog .nn-eggs > * { position: absolute; }
#nn-catalog .nn-egg-hit { pointer-events: auto; }
#nn-catalog .nn-egg-moon { top: 30px; width: 36px; height: 36px; display: grid; place-items: center; }
#nn-catalog .nn-egg-moon::after { content: ''; position: absolute; inset: -10px; }
#nn-catalog .nn-egg-lantern { top: 6px; width: 18px; transform-origin: 9px 0; }
#nn-catalog .nn-egg-lantern i { position: absolute; left: 8.3px; top: 0; width: 1.4px; background: #b89660; }
#nn-catalog .nn-egg-lantern svg { position: absolute; left: 0; display: block; }
#nn-catalog .nn-egg-star { left: 0; top: 0; width: 0; height: 0; }
#nn-catalog .nn-egg-star .tail { position: absolute; right: 0; top: -1.5px; width: 170px; height: 3px; transform-origin: 100% 50%;
  background: linear-gradient(90deg, rgba(255,243,200,0), #fff3c8); clip-path: polygon(0 50%, 100% 0, 100% 100%); }
#nn-catalog .nn-egg-star svg { position: absolute; left: -10px; top: -10px; }
#nn-catalog .nn-egg-star .nn-egg-hit { position: absolute; left: -60px; top: -60px; width: 120px; height: 120px; border-radius: 50%; }
#nn-catalog .nn-egg-spark { left: 0; top: 0; }
#nn-catalog .nn-egg-ring { left: 0; top: 0; width: 80px; height: 80px; margin: -40px 0 0 -40px; border-radius: 50%; border: 3px solid ${AMBER}; }
#nn-catalog .nn-egg-count { display: flex; align-items: center; gap: 5px; height: 30px; padding: 0 12px 0 9px; border-radius: 15px; background: ${AMBER};
  color: #1c1405; font: 600 17px ${FONT}; white-space: nowrap; }
#nn-catalog .nn-egg-catcv { left: 0; top: 0; }
#nn-catalog .nn-egg-cathit { left: 0; top: 0; }
#nn-catalog .nn-egg-over { inset: 0; pointer-events: auto; background: ${NAVY}; z-index: 8; display: flex; flex-direction: column;
  align-items: center; justify-content: center; }
#nn-catalog .nn-egg-over .hint { position: absolute; bottom: 26px; font-size: 16px; color: #4f5876; }
#nn-catalog .dk-date { font-size: 22px; color: ${DIM}; margin-bottom: 26px; }
#nn-catalog .dk-row { display: flex; align-items: flex-end; gap: 12px; }
#nn-catalog .dk-card { position: relative; width: 122px; height: 172px; perspective: 560px; font: 600 146px/172px ${FONT};
  color: ${INK}; font-variant-numeric: tabular-nums; }
#nn-catalog .dk-card.small { width: 56px; height: 80px; font-size: 64px; line-height: 80px; perspective: 300px; margin-left: 6px; }
#nn-catalog .dk-half { position: absolute; left: 0; right: 0; height: 50%; overflow: hidden; background: #172146; }
#nn-catalog .dk-top { top: 0; border-radius: 16px 16px 0 0; transform-origin: 50% 100%; }
#nn-catalog .dk-bot { bottom: 0; border-radius: 0 0 16px 16px; background: #131c3d; transform-origin: 50% 0; }
#nn-catalog .dk-card.small .dk-top { border-radius: 9px 9px 0 0; }
#nn-catalog .dk-card.small .dk-bot { border-radius: 0 0 9px 9px; }
#nn-catalog .dk-half span { position: absolute; left: 0; right: 0; height: 200%; text-align: center; }
#nn-catalog .dk-half span { transform: translateY(.12em); }
#nn-catalog .dk-top span { top: 0; }
#nn-catalog .dk-bot span { top: -100%; }
#nn-catalog .dk-flap { z-index: 2; backface-visibility: hidden; visibility: hidden; }
#nn-catalog .dk-card::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 3px; margin-top: -1.5px; background: ${NAVY}; z-index: 3; }
#nn-catalog .dk-colon { width: 18px; height: 172px; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 36px; }
#nn-catalog .dk-colon i { width: 14px; height: 14px; border-radius: 50%; background: ${AMBER}; }
#nn-catalog .dk-hijri { margin-top: 34px; font-size: 26px; color: ${INK}; }
#nn-catalog .dk-next { margin-top: 14px; height: 44px; padding: 0 20px; border-radius: 22px; background: #121a33; color: #b9c0d6; font-size: 20px;
  display: flex; align-items: center; gap: 8px; font-variant-numeric: tabular-nums; white-space: nowrap; }
#nn-catalog .dk-next b { color: ${AMBER}; font-weight: 600; }
#nn-catalog .dk-night .dk-card { color: #c4cadb; }
#nn-catalog .dk-night .dk-half { background: #111936; }
#nn-catalog .dk-night .dk-bot { background: #0f1630; }
#nn-catalog .dk-night .dk-colon i { background: #b88a30; }
`;

  // ------------------------------------------------------------- the cat --

  // Copied from apps/kitten.js so the visiting cat is the same cat.
  const C = {
    fur: '#ee9a45',
    furFar: '#d27f2f',
    stripe: '#c96d1f',
    cream: '#fbe2bd',
    pink: '#f0909b',
    blush: '#f6ab9c',
    eye: '#2a2133',
    line: '#7d4119',
    whisker: '#fff3e2',
    collar: '#2f8fc4',
    bell: '#f2b33d',
    mouth: '#8a2f45',
  };

  function oval(g, x, y, rx, ry, rot = 0) {
    g.beginPath();
    g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU);
    g.fill();
  }
  function rrect(g, x, y, w, h, r) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  }

  /** One leg hanging from a hip, swung by `ang`, with a cream paw. */
  function leg(g, hx, hy, len, w, ang, colour) {
    g.save();
    g.translate(hx, hy);
    g.rotate(ang);
    g.fillStyle = colour;
    rrect(g, -w / 2, -3, w, len + 3, w / 2);
    g.fillStyle = C.cream;
    oval(g, 0.8, len - w * 0.32, w * 0.62, w * 0.4);
    g.restore();
  }

  /** A thick curved tail with tabby rings. */
  function tail(g, pts, width) {
    const path = () => {
      g.beginPath();
      g.moveTo(pts[0], pts[1]);
      g.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]);
    };
    g.strokeStyle = C.fur;
    g.lineWidth = width;
    g.lineCap = 'round';
    path();
    g.stroke();
    g.save();
    g.setLineDash([width * 0.5, width * 1.15]);
    g.lineDashOffset = -width * 1.6;
    g.strokeStyle = C.stripe;
    g.lineCap = 'butt';
    path();
    g.stroke();
    g.restore();
  }

  /** The face, front on, centred on 0,0. */
  function face(g, p) {
    const big = 1 + 0.18 * (p.kitten || 0);
    const asleep = p.sleep;
    // Ears, behind the head.
    for (const s of [-1, 1]) {
      g.save();
      const tw = s === 1 ? p.ear || 0 : 0;
      const flat = asleep ? 0.25 : 0;
      g.translate(s * 12, -9);
      g.rotate(s * (tw * 0.45 + flat));
      g.translate(-s * 12, 9);
      g.fillStyle = C.fur;
      g.strokeStyle = C.fur;
      g.lineWidth = 3;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(s * 4, -12);
      g.lineTo(s * 15, -26);
      g.lineTo(s * 19.5, -4);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = C.pink;
      g.beginPath();
      g.moveTo(s * 8, -12);
      g.lineTo(s * 14.8, -21.5);
      g.lineTo(s * 16.8, -8);
      g.closePath();
      g.fill();
      g.restore();
    }
    // Head and cheeks.
    g.fillStyle = C.fur;
    oval(g, 0, -1, 19, 15.5);
    oval(g, -9.5, 5, 11.2, 8.6);
    oval(g, 9.5, 5, 11.2, 8.6);
    // Tabby marks on the forehead.
    g.save();
    g.beginPath();
    g.ellipse(0, -1, 19, 15.5, 0, 0, TAU);
    g.clip();
    g.fillStyle = C.stripe;
    rrect(g, -7, -17, 2.8, 7.5, 1.4);
    rrect(g, -1.4, -17.5, 2.8, 9, 1.4);
    rrect(g, 4.2, -17, 2.8, 7.5, 1.4);
    g.restore();
    g.fillStyle = C.stripe;
    rrect(g, -21, 0, 6, 2.4, 1.2);
    rrect(g, 15, 0, 6, 2.4, 1.2);
    // Muzzle.
    g.fillStyle = C.cream;
    oval(g, -4.4, 6.8, 5.8, 4.6);
    oval(g, 4.4, 6.8, 5.8, 4.6);
    oval(g, 0, 9.8, 4.2, 3.1);
    // Blush when content.
    if (p.happy || asleep) {
      g.fillStyle = C.blush;
      oval(g, -12.5, 4.6, 3.2, 1.9);
      oval(g, 12.5, 4.6, 3.2, 1.9);
    }
    // Eyes.
    const lx = clamp(p.lookX || 0, -1, 1) * 1.4;
    const ly = clamp(p.lookY || 0, -1, 1) * 1.1;
    g.fillStyle = C.eye;
    g.strokeStyle = C.eye;
    g.lineCap = 'round';
    for (const s of [-1, 1]) {
      const ex = s * 7.6 + lx;
      const ey = -1.4 + ly;
      if (asleep) {
        g.lineWidth = 1.7;
        g.beginPath();
        g.arc(ex, ey - 1.6, 3.6 * big, Math.PI * 0.2, Math.PI * 0.8);
        g.stroke();
      } else if (p.happy) {
        g.lineWidth = 1.9;
        g.beginPath();
        g.arc(ex, ey + 2.2, 3.6 * big, Math.PI * 1.18, Math.PI * 1.82);
        g.stroke();
      } else {
        const open = 1 - clamp(p.blink || 0, 0, 1);
        const wide = p.wide ? 1.12 : 1;
        if (open < 0.22) {
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(ex - 3.3 * big, ey + 0.6);
          g.quadraticCurveTo(ex, ey + 2, ex + 3.3 * big, ey + 0.6);
          g.stroke();
        } else {
          oval(g, ex, ey, 3.5 * big * wide, 4.5 * big * open * wide);
          if (open > 0.55) {
            g.fillStyle = '#ffffff';
            oval(g, ex + 1.15 * big, ey - 1.6 * big * open, 1.3 * big, 1.3 * big * open);
            oval(g, ex - 1.1 * big, ey + 1.7 * big * open, 0.6 * big, 0.6 * big * open);
            g.fillStyle = C.eye;
          }
        }
      }
    }
    // Nose.
    g.fillStyle = C.pink;
    g.strokeStyle = C.pink;
    g.lineWidth = 1.3;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(-2.6, 3.3);
    g.lineTo(2.6, 3.3);
    g.lineTo(0, 5.6);
    g.closePath();
    g.fill();
    g.stroke();
    // Mouth.
    const open = clamp(p.mouth || 0, 0, 1);
    if (open > 0.05) {
      g.fillStyle = C.mouth;
      oval(g, 0, 8.6 + open * 0.8, 2.6, 1 + 2.4 * open);
      g.fillStyle = C.pink;
      oval(g, 0, 9.4 + open * 1.4, 1.6, 0.6 + 1 * open);
    }
    g.strokeStyle = C.line;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, 5.6);
    g.lineTo(0, 6.8);
    g.moveTo(-3.6, 7);
    g.arc(-1.8, 7, 1.8, Math.PI, Math.PI * 0.05, true);
    g.moveTo(0, 7);
    g.arc(1.8, 7, 1.8, Math.PI * 0.95, 0, true);
    g.stroke();
    // Whiskers.
    g.strokeStyle = C.whisker;
    g.lineWidth = 0.8;
    g.beginPath();
    for (const s of [-1, 1]) {
      g.moveTo(s * 9.5, 5.6);
      g.lineTo(s * 23, 3.4);
      g.moveTo(s * 9.5, 7.2);
      g.lineTo(s * 23.5, 7.6);
      g.moveTo(s * 9.5, 8.6);
      g.lineTo(s * 21.5, 11.4);
    }
    g.stroke();
    if (p.collar) {
      g.fillStyle = C.collar;
      rrect(g, -11, 13.2, 22, 4, 2);
      g.fillStyle = C.bell;
      oval(g, 0, 18.4, 2.9, 2.9);
    }
  }

  /**
   * The whole cat, facing right, feet on y = 0, in its own units (an adult
   * is about 80 tall sitting). Flip with scale(-1, 1) to face left.
   * p: { pose: stand|walk|sit|loaf|eat|crouch|leap, phase, kitten 0..1,
   *      blink, happy, sleep, wide, lookX, lookY, tail -1..1, ear, mouth,
   *      tilt, breathe, collar }
   */
  function drawCat(g, p) {
    const k = clamp(p.kitten || 0, 0, 1);
    const hs = 1 + 0.26 * k; // head scale
    const pose = p.pose || 'sit';
    const sw = p.tail || 0;
    const headAt = (x, y, tilt = 0) => {
      g.save();
      g.translate(x, y);
      g.rotate((p.tilt || 0) + tilt);
      g.scale(hs, hs);
      face(g, p);
      g.restore();
    };

    if (pose === 'sit') {
      const lean = 1 - 0.12 * k;
      // Tail first goes behind, then wraps round the front paws.
      g.fillStyle = C.fur;
      oval(g, -7, -15 * lean, 21 - 5 * k, 15 * lean);
      g.save();
      g.translate(2, -26 * lean);
      g.rotate(0.12);
      oval(g, 0, 0, 18 - 4 * k, 22 * lean);
      g.save();
      g.beginPath();
      g.ellipse(0, 0, 18 - 4 * k, 22 * lean, 0, 0, TAU);
      g.clip();
      g.fillStyle = C.stripe;
      rrect(g, -17, -10, 9, 3, 1.5);
      rrect(g, -18, -3, 10, 3, 1.5);
      rrect(g, -17, 4, 9, 3, 1.5);
      g.fillStyle = C.cream;
      oval(g, 9, 2, 8.5, 15);
      g.restore();
      g.restore();
      // Back foot.
      g.fillStyle = C.fur;
      oval(g, -3, -3, 10, 3.6);
      g.fillStyle = C.cream;
      oval(g, 3, -2.6, 4.4, 2.8);
      // Front legs.
      const ly = -24 * lean;
      leg(g, 6, ly, -ly - 1, 7.2, 0, C.furFar);
      leg(g, 12.5, ly, -ly - 0.5, 7.6, 0, C.fur);
      tail(g, [-22, -6, -36, 0, -8, 3.5, 17 + sw * 3, -2 - Math.abs(sw) * 4], 6.6 - k);
      headAt(9, -54 * lean - 2 * k);
      return;
    }

    if (pose === 'loaf') {
      const b = 1 + (p.breathe || 0) * 0.035;
      g.fillStyle = C.fur;
      oval(g, -2, -15 * b, 33 - 4 * k, 15 * b);
      g.save();
      g.beginPath();
      g.ellipse(-2, -15 * b, 33 - 4 * k, 15 * b, 0, 0, TAU);
      g.clip();
      g.fillStyle = C.stripe;
      rrect(g, -20, -32, 4, 11, 2);
      rrect(g, -10, -33, 4, 12, 2);
      rrect(g, 0, -33, 4, 11, 2);
      g.restore();
      g.fillStyle = C.cream;
      oval(g, 22, -3, 6.5, 3.2);
      oval(g, 13, -2.5, 6, 3);
      tail(g, [-31, -6, -38, 2, -4, 4, 18, 0], 6.4 - k);
      headAt(22, -21 * b, 0.12);
      return;
    }

    // Standing family: stand, walk, eat, crouch, leap.
    const legLen = 22 - 6 * k - (pose === 'crouch' ? 8 : 0);
    const by = -(legLen + 9);
    const rx = 33 - 8 * k;
    const ry = 16 - 2 * k;
    const walking = pose === 'walk';
    const amp = walking ? 0.5 : 0;
    const ph = p.phase || 0;
    let bodyRot = 0;
    let swing = (off) => Math.sin(ph + off) * amp;
    if (pose === 'leap') {
      bodyRot = -0.22;
      swing = (off) => (off === 0 || off === 1 ? -1.05 : 0.95);
    }
    const front = rx * 0.64;
    const back = -rx * 0.64;
    g.save();
    g.translate(0, by);
    g.rotate(bodyRot);
    g.translate(0, -by);
    // Far legs and tail.
    leg(g, front - 6, by + 5, legLen + 4, 7.4, swing(Math.PI), C.furFar);
    leg(g, back - 5, by + 5, legLen + 4, 8, swing(0), C.furFar);
    const tailLow = pose === 'crouch' || pose === 'leap';
    if (tailLow) tail(g, [back - 4, by - 3, back - 18, by - 2, back - 30, by + 2 + sw * 4, back - 42, by - 2 + sw * 6], 6.6 - k);
    else tail(g, [back - 3, by - 5, back - 18, by - 8, back - 22 + sw * 6, by - 30, back - 12 + sw * 12, by - 42], 6.6 - k);
    // Body.
    g.fillStyle = C.fur;
    oval(g, 0, by, rx, ry);
    g.save();
    g.beginPath();
    g.ellipse(0, by, rx, ry, 0, 0, TAU);
    g.clip();
    g.fillStyle = C.stripe;
    for (const sx of [-0.45, -0.15, 0.15]) rrect(g, sx * rx - 2, by - ry - 2, 4.2, 10, 2.1);
    g.fillStyle = C.cream;
    oval(g, front, by + 6, 11, 11);
    g.restore();
    // Near legs.
    leg(g, front, by + 5, legLen + 4, 8, swing(0), C.fur);
    leg(g, back + 2, by + 5, legLen + 4, 8.6, swing(Math.PI), C.fur);
    g.restore();
    // Head.
    if (pose === 'eat') headAt(front + 14, by + 8 + Math.sin((p.t || 0) * 11) * 1.4, 0.32);
    else if (pose === 'crouch') headAt(front + 10, by - 14);
    else if (pose === 'leap') headAt(front + 12, by - 26, -0.15);
    else headAt(front + 9, by - 22 - (walking ? Math.abs(Math.sin(ph)) * 1.2 : 0));
  }

  // ----------------------------------------------------------- session --

  let S = null;

  /** Everything one opening of the catalog adds, so close() can take it all away. */
  function makeSession(api) {
    const root = api.root;
    const home = root && root.querySelector('.nn-home');
    const head = root && root.querySelector('.nn-head');
    if (!home || !head) return null;
    const t = test();
    const forced = t && t.now != null ? new Date(t.now).getTime() : NaN;
    const offset = Number.isFinite(forced) ? forced - Date.now() : 0;
    const s = {
      api,
      kit: api.kit,
      sound: api.kit && api.kit.sound,
      root,
      home,
      head,
      ac: new AbortController(),
      timers: new Set(),
      loops: new Set(),
      anims: new Set(),
      jobs: new Set(),
      nodes: new Set(),
      cleanups: new Set(),
      onPauseFns: new Set(),
      classes: new Set(),
      paused: false,
      closed: false,
      overlay: null,
      now: () => new Date(Date.now() + offset),
    };
    s.safe = (fn) =>
      (...args) => {
        if (s.closed) return undefined;
        try {
          return fn(...args);
        } catch (e) {
          if (t && t.debug) console.warn('egg', e); // eslint-disable-line no-console
          return undefined;
        }
      };
    s.on = (target, type, fn, opts = {}) => target.addEventListener(type, s.safe(fn), { ...opts, signal: s.ac.signal });
    s.later = (fn, ms) => {
      const id = setTimeout(() => {
        s.timers.delete(id);
        s.safe(fn)();
      }, ms);
      s.timers.add(id);
      return id;
    };
    s.cancel = (id) => {
      clearTimeout(id);
      s.timers.delete(id);
    };
    s.el = (tag, cls, parent, html) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (html) n.innerHTML = html;
      (parent || s.layer).appendChild(n);
      if (!parent || parent === s.layer || parent === head) s.nodes.add(n);
      return n;
    };
    s.drop = (n) => {
      if (!n) return;
      n.remove();
      s.nodes.delete(n);
    };
    s.animate = (n, frames, opts) => {
      const a = n.animate(frames, opts);
      s.anims.add(a);
      a.finished.then(
        () => s.anims.delete(a),
        () => s.anims.delete(a),
      );
      if (s.paused) a.pause();
      return a;
    };
    /** requestAnimationFrame only while step() keeps returning true. */
    s.loop = (step) => {
      const L = { raf: 0, last: 0, done: false };
      const tick = (ts) => {
        L.raf = 0;
        if (s.closed || L.done) return;
        const dt = L.last ? Math.min(0.05, (ts - L.last) / 1000) : 1 / 60;
        L.last = ts;
        let more = false;
        try {
          more = step(dt) === true;
        } catch {
          more = false;
        }
        if (!more) {
          L.stop();
          return;
        }
        if (!s.paused) L.raf = requestAnimationFrame(tick);
      };
      L.kick = () => {
        if (!L.raf && !L.done && !s.paused && !s.closed) {
          L.last = 0;
          L.raf = requestAnimationFrame(tick);
        }
      };
      L.halt = () => {
        if (L.raf) cancelAnimationFrame(L.raf);
        L.raf = 0;
      };
      L.stop = () => {
        L.done = true;
        L.halt();
        s.loops.delete(L);
      };
      s.loops.add(L);
      L.kick();
      return L;
    };
    /** Runs fn after `ms` spent looking at the home view (app time doesn't count). */
    s.afterHome = (ms, fn) => {
      const job = { left: ms, at: 0, id: 0 };
      job.arm = () => {
        job.at = performance.now();
        job.id = setTimeout(() => {
          s.jobs.delete(job);
          s.safe(fn)();
        }, Math.max(0, job.left));
      };
      job.disarm = () => {
        if (!job.id) return;
        clearTimeout(job.id);
        job.id = 0;
        job.left -= performance.now() - job.at;
      };
      s.jobs.add(job);
      if (!s.paused) job.arm();
      return job;
    };
    s.visible = () => !s.closed && !!api.home() && !document.hidden;
    s.free = () => s.visible() && !s.overlay;
    s.setPaused = (p) => {
      if (p === s.paused || s.closed) return;
      s.paused = p;
      for (const a of s.anims) {
        try {
          if (p) a.pause();
          else a.play();
        } catch {
          /* finished */
        }
      }
      for (const job of s.jobs) (p ? job.disarm : job.arm)();
      for (const L of s.loops) (p ? L.halt : L.kick)();
      for (const fn of s.onPauseFns) s.safe(fn)(p);
    };
    s.addClass = (c) => {
      root.classList.add(c);
      s.classes.add(c);
    };
    s.dropClass = (c) => {
      root.classList.remove(c);
      s.classes.delete(c);
    };
    s.chance = (name, p) => {
      const tt = test();
      if (tt) {
        const f = tt.force;
        if (f === name || f === 'all' || (Array.isArray(f) && f.includes(name))) return true;
        if (typeof tt.chance === 'number') return Math.random() < tt.chance;
      }
      return Math.random() < p;
    };
    s.delay = (a, b) => {
      const tt = test();
      return tt && typeof tt.delay === 'number' ? tt.delay : rand(a, b);
    };
    s.minutes = () => {
      const d = s.now();
      return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
    };
    s.time = (key) => {
      const times = api.times();
      return times ? minutesOf(times[key]) : null;
    };
    s.isNight = () => {
      const m = s.minutes();
      const isha = s.time('isha');
      const fajr = s.time('fajr');
      if (isha === null || fajr === null) return m >= 20 * 60 || m < 5 * 60;
      return isha > fajr ? m >= isha || m < fajr : m >= isha && m < fajr;
    };
    s.isDay = () => {
      const m = s.minutes();
      const fajr = s.time('fajr');
      const maghrib = s.time('maghrib');
      if (fajr === null || maghrib === null) return m >= 7 * 60 && m < 17 * 60;
      return m >= fajr + 30 && m < maghrib;
    };
    s.dispose = () => {
      s.closed = true;
      s.ac.abort();
      for (const id of s.timers) clearTimeout(id);
      s.timers.clear();
      for (const job of s.jobs) clearTimeout(job.id);
      s.jobs.clear();
      for (const L of [...s.loops]) L.stop();
      for (const a of [...s.anims]) {
        try {
          a.cancel();
        } catch {
          /* gone */
        }
      }
      s.anims.clear();
      for (const fn of s.cleanups) {
        try {
          fn();
        } catch {
          /* leaving anyway */
        }
      }
      s.cleanups.clear();
      for (const n of s.nodes) n.remove();
      s.nodes.clear();
      for (const c of s.classes) root.classList.remove(c);
      s.classes.clear();
      const style = document.getElementById('nn-eggs-style');
      if (style) style.remove();
    };

    if (!document.getElementById('nn-eggs-style')) {
      const style = document.createElement('style');
      style.id = 'nn-eggs-style';
      style.textContent = STYLE;
      document.head.appendChild(style);
    }
    s.layer = document.createElement('div');
    s.layer.className = 'nn-eggs';
    home.appendChild(s.layer);
    s.nodes.add(s.layer);
    s.hijri = hijriOf(s.now());

    // Pause with the home view: an app opening hides it.
    const watch = new MutationObserver(() => s.setPaused(!s.visible()));
    watch.observe(home, { attributes: true, attributeFilter: ['hidden'] });
    s.cleanups.add(() => watch.disconnect());
    s.on(document, 'visibilitychange', () => s.setPaused(!s.visible()));
    s.setPaused(!s.visible());
    return s;
  }

  // ---------------------------------------------------------- helpers --

  /** Calls fn now and then at every minute boundary, cheaply. */
  function everyMinute(s, fn) {
    const run = () => {
      s.safe(fn)();
      const now = s.now();
      s.later(run, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
    };
    run();
  }

  function floatHeart(s, x, y, size = 22) {
    const n = s.el('div', 'nn-egg-spark', null, `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${HEART}" fill="#f07a86"/></svg>`);
    const a = s.animate(
      n,
      [
        { transform: `translate(${x - size / 2}px, ${y}px) scale(.4)`, opacity: 0 },
        { transform: `translate(${x - size / 2}px, ${y - 14}px) scale(1.1)`, opacity: 1, offset: 0.2 },
        { transform: `translate(${x - size / 2 + 6}px, ${y - 46}px) scale(1)`, opacity: 0 },
      ],
      { duration: 1300, easing: 'ease-out', fill: 'forwards' },
    );
    a.finished.then(() => s.drop(n), () => s.drop(n));
  }

  /** A short purr made on the shared output, stopped on close. */
  function purr(s, seconds) {
    const snd = s.sound;
    if (!snd || snd.muted()) return;
    const ac = snd.context();
    if (!ac) return;
    const t = ac.currentTime;
    const buf = ac.createBuffer(1, Math.round(ac.sampleRate * 0.5), ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const low = ac.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 420;
    const am = ac.createGain();
    am.gain.value = 0.5;
    const lfo = ac.createOscillator();
    lfo.frequency.value = 24;
    const depth = ac.createGain();
    depth.gain.value = 0.48;
    lfo.connect(depth);
    depth.connect(am.gain);
    const vol = ac.createGain();
    vol.gain.setValueAtTime(0.0001, t);
    vol.gain.exponentialRampToValueAtTime(0.3, t + 0.25);
    vol.gain.setValueAtTime(0.3, t + seconds - 0.4);
    vol.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    src.connect(low);
    low.connect(am);
    am.connect(vol);
    vol.connect(snd.output());
    src.start(t);
    lfo.start(t);
    src.stop(t + seconds + 0.05);
    lfo.stop(t + seconds + 0.05);
    const stop = () => {
      try {
        const now = ac.currentTime;
        vol.gain.cancelScheduledValues(now);
        vol.gain.setTargetAtTime(0.0001, now, 0.05);
        src.stop(now + 0.2);
        lfo.stop(now + 0.2);
      } catch {
        /* ended */
      }
    };
    s.cleanups.add(stop);
    src.onended = () => {
      s.cleanups.delete(stop);
      for (const n of [src, lfo, depth, low, am, vol]) n.disconnect();
    };
  }

  /** Whether the secret tab is showing in the rail (it needs an installed app). */
  const secretTab = (s) => s.root.querySelector('.nn-cat[data-section="secret"]');

  function revealSecret(s, message) {
    const had = s.api.secretFound();
    s.api.unlockSecret();
    const tab = secretTab(s);
    if (!tab) return had;
    if (message) s.api.toast(message);
    s.later(() => {
      s.api.showSection('secret');
      const fresh = secretTab(s);
      if (fresh) {
        s.animate(fresh, [{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(.98)' }, { transform: 'scale(1)' }], {
          duration: 520,
          easing: 'ease-out',
        });
      }
    }, 700);
    return had;
  }

  // ---------------------------------------------------- 1. shooting star --

  function shootingStar(s) {
    if (!s.chance('star', 1 / 8)) return;
    s.afterHome(s.delay(6000, 30000), () => launchStar(s));
  }

  /** Where a gap between two rows of tiles runs, if there is one on screen. */
  function rowGap(s) {
    const lr = s.layer.getBoundingClientRect();
    const rects = [...s.root.querySelectorAll('.nn-grid .nn-tile, .nn-grid .nn-qbig')]
      .map((n) => n.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.bottom > lr.top && r.top < lr.bottom);
    if (!rects.length) return null;
    const tops = [...new Set(rects.map((r) => Math.round(r.top)))].sort((a, b) => a - b);
    if (tops.length < 2) return null;
    const first = rects.filter((r) => Math.round(r.top) === tops[0]);
    const bottom = Math.max(...first.map((r) => r.bottom));
    const left = Math.min(...rects.map((r) => r.left));
    return { y: (bottom + tops[1]) / 2 - lr.top, left: left - lr.left };
  }

  function launchStar(s) {
    if (!s.free()) {
      s.afterHome(5000, () => launchStar(s));
      return;
    }
    const W = s.layer.clientWidth;
    let x0;
    let y0;
    let ang;
    let len;
    const gap = Math.random() < 0.4 ? rowGap(s) : null;
    if (gap) {
      x0 = gap.left - 70;
      y0 = gap.y - rand(10, 4);
      ang = rand(0.012, 0.03);
      len = W - x0 + 10;
    } else {
      x0 = rand(250, 500);
      y0 = rand(2, 16);
      ang = rand(0.1, 0.17);
      len = rand(380, 460);
    }
    const deg = (ang * 180) / Math.PI;
    const star = s.el(
      'div',
      'nn-egg-star',
      null,
      `<div class="tail"></div>${svgStar(20, '#fff6d8')}<div class="nn-egg-hit"></div>`,
    );
    star.style.left = `${x0}px`;
    star.style.top = `${y0}px`;
    const DUR = 1250;
    const fly = s.animate(
      star,
      [
        { transform: `rotate(${deg}deg) translateX(0)`, opacity: 0 },
        { opacity: 1, offset: 0.08 },
        { opacity: 1, offset: 0.78 },
        { transform: `rotate(${deg}deg) translateX(${len}px)`, opacity: 0 },
      ],
      { duration: DUR, easing: 'linear', fill: 'forwards' },
    );
    s.animate(star.querySelector('.tail'), [{ transform: 'scaleX(.05)' }, { transform: 'scaleX(1)', offset: 0.3 }, { transform: 'scaleX(.8)' }], {
      duration: DUR,
      fill: 'forwards',
    });
    let caught = false;
    fly.finished.then(() => !caught && s.drop(star), () => s.drop(star));
    s.on(star.querySelector('.nn-egg-hit'), 'pointerdown', (e) => {
      if (caught) return;
      caught = true;
      e.stopPropagation();
      const lr = s.layer.getBoundingClientRect();
      const r = star.querySelector('svg').getBoundingClientRect();
      const x = r.left + r.width / 2 - lr.left;
      const y = r.top + r.height / 2 - lr.top;
      fly.cancel();
      s.drop(star);
      catchStar(s, x, y);
    });
  }

  function catchStar(s, x, y) {
    const snd = s.sound;
    if (snd) {
      snd.arp([5, 7, 9, 12, 14], { root: 84, gap: 0.045, vol: 0.11, dur: 0.55 });
      snd.noise({ type: 'highpass', freq: 6500, dur: 0.3, vol: 0.03 });
    }
    // A ring and a handful of small stars.
    const ring = s.el('div', 'nn-egg-ring');
    s.animate(
      ring,
      [
        { transform: `translate(${x}px, ${y}px) scale(.15)`, opacity: 1 },
        { transform: `translate(${x}px, ${y}px) scale(1.3)`, opacity: 0 },
      ],
      { duration: 520, easing: 'ease-out', fill: 'forwards' },
    ).finished.then(() => s.drop(ring), () => s.drop(ring));
    for (let i = 0; i < 12; i++) {
      const size = rand(9, 17);
      const n = s.el('div', 'nn-egg-spark', null, svgStar(size, pick(['#fff6d8', AMBER, '#ffd98a', '#ffffff'])));
      const a = (i / 12) * TAU + rand(-0.2, 0.2);
      const d = rand(46, 110);
      const ox = x - size / 2;
      const oy = y - size / 2;
      s.animate(
        n,
        [
          { transform: `translate(${ox}px, ${oy}px) rotate(0) scale(.6)`, opacity: 1 },
          { transform: `translate(${ox + Math.cos(a) * d}px, ${oy + Math.sin(a) * d + 18}px) rotate(${rand(-160, 160)}deg) scale(.2)`, opacity: 0 },
        ],
        { duration: rand(700, 1000), easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' },
      ).finished.then(() => s.drop(n), () => s.drop(n));
    }
    const caught = (Number(recall(K.stars, 0)) || 0) + 1;
    remember(K.stars, caught);
    const hadSecret = s.api.secretFound();
    if (!hadSecret) {
      revealSecret(s, 'Pronašli ste tajnu karticu');
      if (secretTab(s)) return;
    }
    // Later catches: a tiny counter.
    const tag = s.el('div', 'nn-egg-count', null, `${svgStar(16, '#1c1405')}<span>${caught}</span>`);
    s.animate(
      tag,
      [
        { transform: `translate(${x - 26}px, ${y - 20}px) scale(.6)`, opacity: 0 },
        { transform: `translate(${x - 26}px, ${y - 40}px) scale(1)`, opacity: 1, offset: 0.2 },
        { transform: `translate(${x - 26}px, ${y - 52}px) scale(1)`, opacity: 1, offset: 0.75 },
        { transform: `translate(${x - 26}px, ${y - 62}px) scale(1)`, opacity: 0 },
      ],
      { duration: 1800, easing: 'ease-out', fill: 'forwards' },
    ).finished.then(() => s.drop(tag), () => s.drop(tag));
  }

  // ----------------------------------------------------------- 2. the cat --

  function visitingCat(s) {
    if (!s.chance('cat', 1 / 10)) return;
    s.afterHome(s.delay(4000, 22000), () => catVisit(s));
  }

  function catVisit(s) {
    if (!s.free()) {
      s.afterHome(5000, () => catVisit(s));
      return;
    }
    const W = s.layer.clientWidth;
    const H = s.layer.clientHeight;
    const SC = 0.92;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const CW = 150;
    const CH = 112;
    const OX = 75;
    const OY = 106;
    const fromLeft = Math.random() < 0.5;
    const cat = {
      x: fromLeft ? -70 : W + 70,
      dir: fromLeft ? 1 : -1,
      sitX: rand(W * 0.34, W * 0.78),
      endX: fromLeft ? W + 80 : -80,
      mode: 'in',
      t: 0,
      phase: 0,
      blink: 0,
      blinkT: rand(1, 2.5),
      earV: 0,
      earT: rand(1.5, 3),
      look: 0,
      mouth: 0,
      happy: false,
    };
    const collar = recall(K.catHome, false) === true;
    const cv = s.el('canvas', 'nn-egg-catcv');
    cv.width = Math.round(CW * dpr);
    cv.height = Math.round(CH * dpr);
    cv.style.width = `${CW}px`;
    cv.style.height = `${CH}px`;
    const hit = s.el('div', 'nn-egg-hit nn-egg-cathit');
    const g = cv.getContext('2d');
    const ground = H - 4;
    const SPEED = 92;

    const step = (dt) => {
      cat.t += dt;
      let pose = 'sit';
      if (cat.mode === 'in' || cat.mode === 'out') {
        const target = cat.mode === 'in' ? cat.sitX : cat.endX;
        const dx = target - cat.x;
        cat.dir = dx > 0 ? 1 : -1;
        cat.x += Math.sign(dx) * Math.min(Math.abs(dx), SPEED * dt);
        cat.phase += dt * SPEED * 0.13;
        pose = 'walk';
        if (Math.abs(dx) < 1) {
          if (cat.mode === 'out') {
            s.drop(cv);
            s.drop(hit);
            return false;
          }
          cat.mode = 'sit';
          cat.t = 0;
          pose = 'sit';
        }
      } else if (cat.mode === 'sit') {
        // Sits, looks one way, the other, and back at you.
        cat.look = cat.t > 1 && cat.t < 2.3 ? -1 : cat.t > 2.8 && cat.t < 4.1 ? 1 : 0;
        if (cat.t > 4.4 && cat.t < 4.6) cat.earV = 1;
        if (cat.t > 6.5) {
          cat.mode = 'out';
          cat.t = 0;
        }
      } else if (cat.mode === 'pet') {
        cat.happy = true;
        cat.look = 0;
        if (cat.t > 3.4) {
          cat.happy = false;
          cat.mode = 'out';
          cat.t = 0;
        }
      }
      cat.blinkT -= dt;
      if (cat.blinkT <= 0) {
        cat.blink = 1;
        cat.blinkT = rand(1.8, 3.6);
      }
      cat.blink = Math.max(0, cat.blink - dt * 7);
      cat.earT -= dt;
      if (cat.earT <= 0) {
        cat.earV = 1;
        cat.earT = rand(2.5, 5);
      }
      cat.earV = Math.max(0, cat.earV - dt * 4);
      cat.mouth = Math.max(0, cat.mouth - dt * 2.5);

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, CW, CH);
      g.translate(OX, OY);
      g.scale(cat.dir * SC, SC);
      drawCat(g, {
        pose,
        phase: cat.phase,
        kitten: 0.15,
        blink: cat.blink,
        happy: cat.happy,
        lookX: cat.look,
        tail: Math.sin(performance.now() / (cat.mode === 'pet' ? 260 : 520)) * 0.8,
        ear: cat.earV > 0 ? Math.sin((1 - cat.earV) * Math.PI) : 0,
        mouth: Math.min(1, cat.mouth * 3),
        collar,
      });
      cv.style.transform = `translate(${Math.round(cat.x - OX)}px, ${Math.round(ground - OY)}px)`;
      const w = pose === 'sit' ? 52 : 84;
      const h = pose === 'sit' ? 76 : 64;
      const cx = cat.x + cat.dir * (pose === 'sit' ? 6 : 8);
      hit.style.width = `${w}px`;
      hit.style.height = `${h}px`;
      hit.style.transform = `translate(${Math.round(cx - w / 2)}px, ${Math.round(ground - h)}px)`;
      return true;
    };
    const loop = s.loop(step);

    s.on(hit, 'pointerdown', (e) => {
      e.stopPropagation();
      if (cat.mode === 'pet' && cat.t < 0.6) return;
      cat.mode = 'pet';
      cat.t = 0;
      cat.mouth = 0.25;
      loop.kick();
      purr(s, 1.8);
      const lr = s.layer.getBoundingClientRect();
      const hr = hit.getBoundingClientRect();
      petted(s, hr.left + hr.width / 2 + cat.dir * 8 - lr.left, hr.top - lr.top + 4);
    });
  }

  /** Pets on three different days and the cat moves in. */
  function petted(s, x, y) {
    const today = dayKey(s.now());
    let days = recall(K.catDays, []);
    if (!Array.isArray(days)) days = [];
    const fresh = !days.includes(today);
    if (fresh) {
      days.push(today);
      days = days.slice(-10);
      remember(K.catDays, days);
    }
    floatHeart(s, x, y);
    // On a new day, one heart per day so far: a quiet hint of what's coming.
    if (fresh && days.length > 1) for (let i = 1; i < Math.min(days.length, 3); i++) s.later(() => floatHeart(s, x + (i % 2 ? 18 : -18), y + 6, 18), i * 260);
    if (days.length >= 3 && recall(K.catHome, false) !== true) {
      remember(K.catHome, true);
      s.later(() => {
        if (s.sound) s.sound.arp([0, 2, 4, 7], { root: 72, gap: 0.08, vol: 0.12 });
        revealSecret(s, 'Mačka se uselila');
        if (!secretTab(s)) s.api.toast('Mačka se uselila');
      }, 800);
    }
  }

  // ----------------------------------------------------------- 3. ramadan --

  const LANTERN_COLOURS = [['#f2b33d', '#ffe7a8'], ['#1f9aa0', '#b7efe8'], ['#e0533d', '#ffcdb4'], ['#8a63d2', '#dcccff']];
  const lanternSvg = (frame, glass) =>
    `<svg viewBox="0 0 14 26" width="18" height="33" aria-hidden="true"><path d="M7 0v2.5" stroke="${frame}" stroke-width="1.4"/>` +
    `<path d="M3.2 5.2 7 2l3.8 3.2z" fill="${frame}"/><rect x="2.4" y="5" width="9.2" height="2" rx="1" fill="${frame}"/>` +
    `<path d="M2.4 7h9.2l1.4 3.6v5.4l-1.4 3.6H2.4L1 16v-5.4z" fill="${frame}"/>` +
    `<path d="M3.6 8.4h6.8l1 2.6v4.6l-1 2.6H3.6l-1-2.6V11z" fill="${glass}"/><path d="M7 8.4v9.8" stroke="${frame}" stroke-width="1.1"/>` +
    `<rect x="2.4" y="19.6" width="9.2" height="2" rx="1" fill="${frame}"/><path d="M4.6 21.6h4.8L7 25.6z" fill="${frame}"/></svg>`;

  function ramadan(s) {
    const h = s.hijri;
    if (!h || h.month !== 9) return;
    lanterns(s);
  }

  /** Lanterns on a string along the top, hung in the gaps of the header. */
  function lanterns(s) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const string = document.createElementNS(svgNS, 'svg');
    string.setAttribute('class', 'nn-egg-string');
    string.setAttribute('width', '900');
    string.setAttribute('height', '24');
    string.style.cssText = 'left:0;top:0;overflow:visible;';
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', '#b89660');
    path.setAttribute('stroke-width', '1.4');
    string.appendChild(path);
    s.layer.appendChild(string);
    s.nodes.add(string);
    const pool = [];
    const get = (i) => {
      if (!pool[i]) {
        const [frame, glass] = LANTERN_COLOURS[i % LANTERN_COLOURS.length];
        const n = s.el('div', 'nn-egg-lantern', null, `<i></i>${lanternSvg(frame, glass)}`);
        pool[i] = n;
      }
      return pool[i];
    };
    let spots = [];
    const layout = () => {
      const lr = s.layer.getBoundingClientRect();
      if (!lr.width) return;
      const items = [...s.head.children]
        .filter((n) => n.offsetWidth > 0 && getComputedStyle(n).display !== 'none')
        .map((n) => {
          const r = n.getBoundingClientRect();
          return [r.left - lr.left, r.right - lr.left];
        })
        .sort((a, b) => a[0] - b[0]);
      // Lanterns hang only where the header leaves room: before the clock,
      // in any wide gap, and in the free stretch before the buttons.
      const limit = (s.moonLeft === null || s.moonLeft === undefined ? headRoom(s).to : s.moonLeft) - 10;
      const gaps = [];
      let from = 0;
      for (const [a, b] of items) {
        gaps.push([from, a]);
        from = b;
      }
      gaps.push([from, limit]);
      const drops = [4, 20, 10, 26, 14];
      const next = [];
      gaps.forEach(([a, b], gi) => {
        if (gi === 0) {
          if (b >= 26) next.push({ x: b / 2, drop: 18 });
          return;
        }
        const room = b - a - 44;
        if (room < 18) return;
        const n = Math.min(8, Math.floor(room / 42) + 1);
        const stepX = n > 1 ? room / (n - 1) : 0;
        for (let i = 0; i < n; i++) next.push({ x: a + 24 + (n > 1 ? stepX * i : room / 2), drop: drops[(i + gi) % drops.length] });
      });
      spots = next;
      // The string: a swag between pins, dipping to each lantern.
      let d = 'M -4 -1';
      spots.forEach((sp, i) => {
        const pin = i + 1 < spots.length ? (sp.x + spots[i + 1].x) / 2 : sp.x + 30;
        d += ` Q ${sp.x.toFixed(1)} 14 ${pin.toFixed(1)} -1`;
      });
      path.setAttribute('d', d);
      spots.forEach((sp, i) => {
        const n = get(i);
        n.style.display = '';
        n.style.left = `${(sp.x - 9).toFixed(1)}px`;
        n.style.height = `${sp.drop + 33}px`;
        n.querySelector('i').style.height = `${sp.drop}px`;
        n.querySelector('svg').style.top = `${sp.drop}px`;
      });
      for (let i = spots.length; i < pool.length; i++) pool[i].style.display = 'none';
    };
    s.relayoutLanterns = layout;
    layout();
    // The header changes when the launcher repaints it: follow it.
    const watch = new MutationObserver(s.safe(layout));
    watch.observe(s.head, { childList: true, subtree: true, characterData: true });
    s.cleanups.add(() => watch.disconnect());
  }

  // ------------------------------------------------------------- 4. night --

  /** The moon tonight: 0 new, .5 full, from a known new moon and 29.53-day months. */
  function moonPhase(date) {
    const SYNODIC = 29.530588853;
    const NEW = Date.UTC(2000, 0, 6, 18, 14);
    const days = (date.getTime() - NEW) / 86400000;
    return (((days / SYNODIC) % 1) + 1) % 1;
  }

  function moonSvg(phase, size = 30) {
    const r = size / 2 - 1;
    const c = size / 2;
    const lit = (1 - Math.cos(phase * TAU)) / 2;
    const rx = Math.abs(Math.cos(phase * TAU)) * r;
    const waxing = phase < 0.5;
    const crescent = lit < 0.5;
    let d;
    if (lit < 0.02) d = '';
    else if (lit > 0.98) d = `M ${c} ${c - r} A ${r} ${r} 0 1 1 ${c} ${c + r} A ${r} ${r} 0 1 1 ${c} ${c - r} Z`;
    else if (waxing) d = `M ${c} ${c - r} A ${r} ${r} 0 0 1 ${c} ${c + r} A ${rx} ${r} 0 0 ${crescent ? 0 : 1} ${c} ${c - r} Z`;
    else d = `M ${c} ${c - r} A ${r} ${r} 0 0 0 ${c} ${c + r} A ${rx} ${r} 0 0 ${crescent ? 1 : 0} ${c} ${c - r} Z`;
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" fill="#26304f"/>${d ? `<path d="${d}" fill="#f4e6c1"/>` : ''}</svg>`;
  }

  function phaseName(phase) {
    const lit = Math.round(((1 - Math.cos(phase * TAU)) / 2) * 100);
    const names = ['Mlađak', 'Rastući srp', 'Prva četvrt', 'Rastući mjesec', 'Pun mjesec', 'Opadajući mjesec', 'Posljednja četvrt', 'Opadajući srp'];
    return `${names[Math.round(phase * 8) % 8]}, osvijetljen ${lit}%`;
  }

  /** The free stretch at the right of the header, before the corner buttons. */
  function headRoom(s) {
    const lr = s.layer.getBoundingClientRect();
    let to = lr.width - 150;
    for (const b of s.root.querySelectorAll('.nn-btn')) {
      if (b.hidden || !b.offsetWidth) continue;
      const r = b.getBoundingClientRect();
      if (r.top - lr.top < 90 && r.left - lr.left > lr.width / 2) to = Math.min(to, r.left - lr.left);
    }
    let from = 0;
    for (const n of s.head.children) {
      if (!n.offsetWidth || getComputedStyle(n).display === 'none') continue;
      from = Math.max(from, n.getBoundingClientRect().right - lr.left);
    }
    return { from, to, width: lr.width };
  }

  function night(s) {
    let moon = null;
    // The moon takes no room from the header: it sits in the free stretch
    // before the buttons, and stays away when there is none.
    const place = () => {
      if (!moon) {
        s.moonLeft = null;
        return;
      }
      const { from, to, width } = headRoom(s);
      if (!width) return;
      const x = to - 14 - 36;
      const fits = x >= from + 16;
      moon.style.display = fits ? '' : 'none';
      moon.style.left = `${Math.round(x)}px`;
      s.moonLeft = fits ? x : null;
    };
    const watch = new MutationObserver(s.safe(() => {
      place();
      if (s.relayoutLanterns) s.relayoutLanterns();
    }));
    watch.observe(s.head, { childList: true, subtree: true, characterData: true });
    s.cleanups.add(() => watch.disconnect());
    everyMinute(s, () => {
      const dark = s.isNight();
      if (dark && !moon) {
        moon = s.el('div', 'nn-egg-moon nn-egg-hit');
        // A tap names tonight's moon, then opens the Hijri calendar (it is drawn big there).
        s.on(moon, 'click', () => {
          const name = phaseName(moonPhase(s.now()));
          s.api.toast(`Mjesec večeras: ${name.charAt(0).toLowerCase()}${name.slice(1)}`);
          setTimeout(() => {
            try {
              if (s.api.home && s.api.home()) s.api.launch('hijri');
            } catch {
              /* the toast was enough */
            }
          }, 900);
        });
      } else if (!dark && moon) {
        s.drop(moon);
        moon = null;
      }
      if (moon) {
        const html = moonSvg(moonPhase(s.now()));
        if (moon.dataset.p !== html.length + html.slice(-60)) {
          moon.innerHTML = html;
          moon.dataset.p = html.length + html.slice(-60);
        }
      }
      place();
      if (s.relayoutLanterns) s.relayoutLanterns();
    });
  }

  // -------------------------------------------------------- 5. desk clock --

  function deskClock(s) {
    const clock = s.root.querySelector('.nn-clock');
    if (!clock) return;
    let taps = [];
    let down = null;
    s.on(clock, 'pointerdown', (e) => {
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    });
    s.on(clock, 'pointerup', (e) => {
      if (!down || down.id !== e.pointerId) return;
      const d = down;
      down = null;
      if (e.timeStamp - d.t > 350 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 20) {
        taps = [];
        return;
      }
      if (taps.length && d.t - taps[taps.length - 1] > 500) taps = [];
      taps.push(d.t);
      if (taps.length >= 5) {
        taps = [];
        openDesk(s);
      }
    });
    s.on(clock, 'pointercancel', () => (down = null));
  }

  function nextPrayerAt(s) {
    const times = s.api.times();
    if (!times) return null;
    const now = s.now();
    let best = null;
    for (const [key, name] of PRAYERS) {
      const m = minutesOf(times[key]);
      if (m === null) continue;
      const at = new Date(now);
      at.setHours(Math.floor(m / 60), m % 60, 0, 0);
      if (at <= now) at.setDate(at.getDate() + 1);
      if (!best || at < best.at) best = { name, time: times[key], at };
    }
    return best;
  }

  /** One split-flap card. */
  function flipCard(s, parent, small) {
    const card = s.el('div', `dk-card${small ? ' small' : ''}`, parent);
    card.innerHTML =
      '<div class="dk-half dk-top"><span></span></div><div class="dk-half dk-bot"><span></span></div>' +
      '<div class="dk-half dk-top dk-flap"><span></span></div><div class="dk-half dk-bot dk-flap"><span></span></div>';
    const [top, bot, flapTop, flapBot] = [...card.children].map((n) => ({ n, t: n.firstChild }));
    let value = '';
    return {
      set(next, instant) {
        next = String(next);
        if (next === value) return;
        const prev = value;
        value = next;
        if (instant) {
          top.t.textContent = next;
          bot.t.textContent = next;
          return;
        }
        top.t.textContent = next;
        flapTop.t.textContent = prev;
        flapBot.t.textContent = next;
        flapTop.n.style.visibility = 'visible';
        flapBot.n.style.visibility = 'visible';
        const fall = s.animate(
          flapTop.n,
          [
            { transform: 'rotateX(0deg)', backgroundColor: '#172146' },
            { transform: 'rotateX(-90deg)', backgroundColor: '#0f1631' },
          ],
          { duration: 230, easing: 'cubic-bezier(.55,0,1,.45)', fill: 'forwards' },
        );
        const land = s.animate(
          flapBot.n,
          [
            { transform: 'rotateX(90deg)', backgroundColor: '#273263' },
            { transform: 'rotateX(0deg)', backgroundColor: '#131c3d', offset: 0.75 },
            { transform: 'rotateX(-8deg)', backgroundColor: '#131c3d', offset: 0.88 },
            { transform: 'rotateX(0deg)', backgroundColor: '#131c3d' },
          ],
          { duration: 330, delay: 230, easing: 'ease-out', fill: 'both' },
        );
        fall.finished.then(() => (flapTop.n.style.visibility = 'hidden'), () => {});
        land.finished.then(
          () => {
            bot.t.textContent = value;
            flapBot.n.style.visibility = 'hidden';
          },
          () => {},
        );
      },
    };
  }

  function openDesk(s) {
    if (s.overlay) return;
    const over = s.el('div', 'nn-egg-over nn-egg-desk');
    s.overlay = over;
    const date = s.el('div', 'dk-date', over);
    const row = s.el('div', 'dk-row', over);
    const cards = [flipCard(s, row), flipCard(s, row)];
    s.el('div', 'dk-colon', row, '<i></i><i></i>');
    cards.push(flipCard(s, row), flipCard(s, row));
    cards.push(flipCard(s, row, true), flipCard(s, row, true));
    const hijri = s.el('div', 'dk-hijri', over);
    const next = s.el('div', 'dk-next', over);
    s.el('div', 'hint', over).textContent = 'Dodirni za povratak';
    if (s.sound) s.sound.arp([0, 4, 7], { root: 67, gap: 0.05, vol: 0.1, dur: 0.4 });
    s.animate(over, [{ opacity: 0, transform: 'scale(1.03)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });

    let lastMinute = -1;
    let first = true;
    const paint = () => {
      if (s.overlay !== over) return;
      const now = s.now();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      const digits = hh + mm + ss;
      if (first) {
        first = false;
        [...digits].forEach((d, i) => s.later(() => cards[i].set(d), 120 + i * 80));
      } else [...digits].forEach((d, i) => cards[i].set(d));
      over.classList.toggle('dk-night', s.isNight());
      if (now.getMinutes() !== lastMinute) {
        if (lastMinute !== -1 && s.sound) s.sound.noise({ type: 'bandpass', freq: 2800, q: 2, dur: 0.03, vol: 0.04 });
        lastMinute = now.getMinutes();
        const d = now.toLocaleDateString('bs-BA', { weekday: 'long', day: 'numeric', month: 'long' });
        date.textContent = d.charAt(0).toUpperCase() + d.slice(1);
        const h = hijriOf(now);
        hijri.textContent = h ? `${h.day}. ${HIJRI_MONTHS[h.month - 1]} ${h.year ? `${h.year}. h.` : ''}`.trim() : '';
      }
      const np = nextPrayerAt(s);
      if (np) {
        const left = Math.max(0, Math.round((np.at - now) / 1000));
        const H = Math.floor(left / 3600);
        const M = String(Math.floor((left % 3600) / 60)).padStart(2, '0');
        const S2 = String(left % 60).padStart(2, '0');
        next.innerHTML = `<b>${np.name}</b> u ${np.time} · za ${H}:${M}:${S2}`;
        next.style.display = '';
      } else next.style.display = 'none';
    };
    const tick = () => {
      paint();
      if (s.overlay === over) s.later(tick, 1000 - s.now().getMilliseconds() + 8);
    };
    tick();
    // Something to watch rather than touch: keep the catalog from timing out
    // (a key press tells the launcher someone is here), for half an hour.
    const started = Date.now();
    const awake = () => {
      if (s.overlay !== over || Date.now() - started > 30 * 60000) return;
      try {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Unidentified' }));
      } catch {
        /* then it times out as usual */
      }
      s.later(awake, 40000);
    };
    s.later(awake, 40000);
    closeOnTap(s, over);
  }

  /** Tap anywhere to leave; the fading overlay swallows the next quick taps. */
  function closeOnTap(s, over) {
    let pressed = false;
    s.on(over, 'pointerdown', (e) => {
      e.stopPropagation();
      pressed = true;
    });
    s.on(over, 'pointerup', (e) => {
      e.stopPropagation();
      if (!pressed || s.overlay !== over) return;
      if (s.sound) s.sound.ui.back();
      s.overlay = null;
      s.animate(over, [{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' });
      s.later(() => s.drop(over), 480);
    });
  }

  // -------------------------------------------------------------- open --

  const EGGS = [
    ['ramadan', ramadan],
    ['night', night],
    ['desk', deskClock],
    ['star', shootingStar],
    ['cat', visitingCat],
];

  function close() {
    const s = S;
    S = null;
    if (s) s.dispose();
  }

  function open(api) {
    close();
    if (!api || !api.root || !api.kit) return;
    const s = makeSession(api);
    if (!s) return;
    S = s;
    for (const [, egg] of EGGS) {
      try {
        egg(s);
      } catch {
        /* one egg never stops the others */
      }
    }
  }

  window.NNEggs = {
    open(api) {
      try {
        open(api);
      } catch {
        try {
          close();
        } catch {
          /* never in the way */
        }
      }
    },
    close() {
      try {
        close();
      } catch {
        /* never in the way */
      }
    },
  };
})();

/*
 * Mačka: a little cat that lives in the secret tab.
 *
 * Feed it (drag a treat from the tin into the bowl), stroke it until it
 * purrs, wave the yarn ball for it to chase, and let it nap on its cushion.
 * Hunger, happiness and energy follow the real clock and are kept in
 * ctx.store, so after a long day away it is hungry and glad to see you, but
 * never ill or miserable. It grows from a kitten into a cat over about two
 * weeks of visits. The family can name it from a few Bosnian favourites.
 *
 * Everything is drawn flat on one canvas: crisp shapes, no glow, no blur.
 * The room behind it (window, ćilim, the picture of Stari Most) is painted
 * once per size; each frame only draws the cat and what moves.
 */
(() => {
  'use strict';

  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';
  const NAMES = ['Mačka', 'Mačak Mile', 'Cica', 'Maza', 'Garo', 'Tigrica'];
  /** Names that take the masculine verb ("Garo je porastao"); the rest are feminine. */
  const MALE = ['Mačak Mile', 'Garo'];
  const GROW_DAYS = 14;
  const HOUR = 3600 * 1000;

  // Per hour, away or here. Floors keep it hungry at worst, never sad.
  const FULL_PER_H = 0.11;
  const HAPPY_PER_H = 0.05;
  const ENERGY_BACK_PER_H = 0.2; // it naps while nobody's looking
  const FULL_FLOOR = 0.06;
  const HAPPY_FLOOR = 0.4;
  const ENERGY_FLOOR = 0.15;

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const dayKey = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // ------------------------------------------------------------- the cat --

  // A warm ginger tabby with a cream muzzle. Shared look with the catalog's
  // visiting cat in eggs.js.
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

  /** Where the face is in the cat's own units, for bubbles and hearts. */
  function headOffset(pose, kitten) {
    const k = kitten || 0;
    if (pose === 'sit') return { x: 9, y: -54 * (1 - 0.12 * k) - 2 * k };
    if (pose === 'loaf') return { x: 22, y: -21 };
    const legLen = 22 - 6 * k - (pose === 'crouch' ? 8 : 0);
    const by = -(legLen + 9);
    const front = (33 - 8 * k) * 0.64;
    if (pose === 'eat') return { x: front + 14, y: by + 8 };
    return { x: front + 9, y: by - 22 };
  }

  // ---------------------------------------------------------- little art --

  function heart(g, x, y, s, colour) {
    g.save();
    g.translate(x, y);
    g.scale(s / 20, s / 20);
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(0, 7);
    g.bezierCurveTo(-13, -1, -9, -13, 0, -6.5);
    g.bezierCurveTo(9, -13, 13, -1, 0, 7);
    g.fill();
    g.restore();
  }

  function fish(g, x, y, s, colour, rot = 0) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.scale(s / 20, s / 20);
    g.fillStyle = colour;
    oval(g, 1, 0, 9, 5.5);
    g.beginPath();
    g.moveTo(-6, 0);
    g.lineTo(-12, -5.5);
    g.lineTo(-12, 5.5);
    g.closePath();
    g.fill();
    g.fillStyle = '#1b1430';
    oval(g, 5.2, -1.2, 1.2, 1.2);
    g.restore();
  }

  function yarnBall(g, x, y, r, spin) {
    g.save();
    g.translate(x, y);
    g.fillStyle = '#5f86d6';
    oval(g, 0, 0, r, r);
    g.save();
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.clip();
    g.rotate(spin);
    g.strokeStyle = '#8fb1f0';
    g.lineWidth = Math.max(1.4, r * 0.11);
    for (let i = -2; i <= 2; i++) {
      g.beginPath();
      g.ellipse(i * r * 0.32, 0, r * 0.45, r * 1.2, 0.5, 0, TAU);
      g.stroke();
    }
    g.strokeStyle = '#3f63ad';
    g.beginPath();
    g.ellipse(0, 0, r * 1.1, r * 0.32, -0.6, 0, TAU);
    g.stroke();
    g.restore();
    g.restore();
  }

  // ------------------------------------------------------------ the room --

  /** The room behind the cat, painted once per size and time of day. */
  function paintRoom(w, h, dpr, L, now) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    const hour = now.getHours() + now.getMinutes() / 60;
    const night = hour < 6.5 || hour >= 18.5;
    const dusk = !night && (hour >= 16.5 || hour < 8);
    const winter = [11, 0, 1].includes(now.getMonth());

    // Wall and floor.
    g.fillStyle = '#1e3247';
    g.fillRect(0, 0, w, L.floorTop);
    g.fillStyle = '#192a3c';
    g.fillRect(0, L.floorTop - 44, w, 44);
    g.fillStyle = '#2b4560';
    g.fillRect(0, L.floorTop - 47, w, 5);
    g.fillStyle = '#8c5b3a';
    g.fillRect(0, L.floorTop, w, h - L.floorTop);
    g.fillStyle = '#7c4f31';
    let row = 0;
    for (let y = L.floorTop + 22; y < h; y += 26, row++) {
      g.fillRect(0, y, w, 2);
      for (let x = (row % 2) * 90 + 40; x < w; x += 180) g.fillRect(x, y - 24, 2, 24);
    }
    g.fillStyle = '#6e452b';
    g.fillRect(0, L.floorTop, w, 4);

    // Window, with the hills of home outside.
    const wx = L.win.x;
    const wy = L.win.y;
    const ww = L.win.w;
    const wh = L.win.h;
    g.save();
    g.beginPath();
    g.rect(wx, wy, ww, wh);
    g.clip();
    g.fillStyle = night ? '#111b3d' : dusk ? '#f0b071' : '#8fc7ea';
    g.fillRect(wx, wy, ww, wh);
    if (night) {
      g.fillStyle = '#f6e7bf';
      g.beginPath();
      g.arc(wx + ww * 0.72, wy + wh * 0.26, 15, 0, TAU);
      g.fill();
      g.fillStyle = '#111b3d';
      g.beginPath();
      g.arc(wx + ww * 0.72 + 7, wy + wh * 0.26 - 4, 13, 0, TAU);
      g.fill();
      g.fillStyle = '#f6e7bf';
      for (const [sx, sy] of [[0.18, 0.18], [0.4, 0.12], [0.3, 0.36], [0.56, 0.4], [0.9, 0.5]]) oval(g, wx + ww * sx, wy + wh * sy, 1.4, 1.4);
    } else {
      g.fillStyle = dusk ? '#f7d58c' : '#ffd25e';
      oval(g, wx + ww * 0.74, wy + wh * 0.28, 17, 17);
      g.fillStyle = '#ffffff';
      oval(g, wx + ww * 0.28, wy + wh * 0.24, 22, 9);
      oval(g, wx + ww * 0.36, wy + wh * 0.2, 14, 9);
    }
    const far = night ? '#1b2a47' : dusk ? '#b7795a' : '#6f9f86';
    const near = night ? '#15213a' : dusk ? '#8e5a45' : '#4f8466';
    g.fillStyle = far;
    g.beginPath();
    g.moveTo(wx, wy + wh * 0.66);
    g.quadraticCurveTo(wx + ww * 0.22, wy + wh * 0.42, wx + ww * 0.46, wy + wh * 0.6);
    g.quadraticCurveTo(wx + ww * 0.7, wy + wh * 0.36, wx + ww, wy + wh * 0.58);
    g.lineTo(wx + ww, wy + wh);
    g.lineTo(wx, wy + wh);
    g.fill();
    if (winter) {
      g.fillStyle = night ? '#9aa7c4' : '#f4f7fb';
      g.beginPath();
      g.moveTo(wx + ww * 0.13, wy + wh * 0.53);
      g.quadraticCurveTo(wx + ww * 0.22, wy + wh * 0.43, wx + ww * 0.32, wy + wh * 0.5);
      g.quadraticCurveTo(wx + ww * 0.22, wy + wh * 0.5, wx + ww * 0.13, wy + wh * 0.53);
      g.fill();
      g.beginPath();
      g.moveTo(wx + ww * 0.6, wy + wh * 0.46);
      g.quadraticCurveTo(wx + ww * 0.7, wy + wh * 0.37, wx + ww * 0.82, wy + wh * 0.44);
      g.quadraticCurveTo(wx + ww * 0.7, wy + wh * 0.44, wx + ww * 0.6, wy + wh * 0.46);
      g.fill();
    }
    g.fillStyle = near;
    g.beginPath();
    g.moveTo(wx, wy + wh * 0.82);
    g.quadraticCurveTo(wx + ww * 0.4, wy + wh * 0.64, wx + ww, wy + wh * 0.8);
    g.lineTo(wx + ww, wy + wh);
    g.lineTo(wx, wy + wh);
    g.fill();
    // A small mosque on the near hill: dome and minaret.
    const mx = wx + ww * 0.32;
    const my = wy + wh * 0.74;
    g.fillStyle = night ? '#2a3858' : '#f2ead9';
    g.fillRect(mx - 14, my - 12, 28, 14);
    oval(g, mx, my - 12, 11, 9);
    g.fillRect(mx + 18, my - 44, 6, 46);
    g.fillRect(mx + 16.5, my - 34, 9, 3);
    g.beginPath();
    g.moveTo(mx + 17.5, my - 44);
    g.lineTo(mx + 21, my - 56);
    g.lineTo(mx + 24.5, my - 44);
    g.fill();
    if (night) {
      g.fillStyle = '#f2b33d';
      for (const [sx, sy] of [[0.62, 0.86], [0.7, 0.9], [0.82, 0.84], [0.12, 0.9]]) g.fillRect(wx + ww * sx, wy + wh * sy, 4, 4);
    }
    g.restore();
    // Frame, bars, sill and curtains.
    g.fillStyle = '#eadfca';
    g.fillRect(wx - 8, wy - 8, ww + 16, 8);
    g.fillRect(wx - 8, wy + wh, ww + 16, 8);
    g.fillRect(wx - 8, wy, 8, wh);
    g.fillRect(wx + ww, wy, 8, wh);
    g.fillRect(wx + ww / 2 - 3, wy, 6, wh);
    g.fillRect(wx, wy + wh * 0.45 - 3, ww, 6);
    g.fillStyle = '#d8cbb2';
    g.fillRect(wx - 18, wy + wh + 8, ww + 36, 8);
    g.fillStyle = '#b34a3f';
    g.beginPath();
    g.moveTo(wx - 34, wy - 18);
    g.lineTo(wx + 10, wy - 18);
    g.quadraticCurveTo(wx - 4, wy + wh * 0.5, wx + 4, wy + wh + 2);
    g.lineTo(wx - 34, wy + wh + 2);
    g.fill();
    g.beginPath();
    g.moveTo(wx + ww + 34, wy - 18);
    g.lineTo(wx + ww - 10, wy - 18);
    g.quadraticCurveTo(wx + ww + 4, wy + wh * 0.5, wx + ww - 4, wy + wh + 2);
    g.lineTo(wx + ww + 34, wy + wh + 2);
    g.fill();
    g.fillStyle = '#93372f';
    g.fillRect(wx - 40, wy - 24, ww + 80, 8);

    // A picture of Stari Most.
    const px = L.pic.x;
    const py = L.pic.y;
    const pw = L.pic.w;
    const ph = L.pic.h;
    g.fillStyle = '#b57a36';
    g.fillRect(px - 8, py - 8, pw + 16, ph + 16);
    g.fillStyle = '#9cc8dc';
    g.fillRect(px, py, pw, ph);
    g.fillStyle = '#3f8fa6';
    g.fillRect(px, py + ph * 0.72, pw, ph * 0.28);
    g.fillStyle = '#7aa36a';
    g.fillRect(px, py + ph * 0.5, pw * 0.2, ph * 0.5);
    g.fillRect(px + pw * 0.8, py + ph * 0.5, pw * 0.2, ph * 0.5);
    g.fillStyle = '#e6d8b8';
    g.fillRect(px + pw * 0.1, py + ph * 0.3, pw * 0.13, ph * 0.3);
    g.fillRect(px + pw * 0.77, py + ph * 0.34, pw * 0.13, ph * 0.26);
    g.beginPath();
    g.moveTo(px + pw * 0.2, py + ph * 0.5);
    g.quadraticCurveTo(px + pw * 0.5, py + ph * 0.18, px + pw * 0.8, py + ph * 0.5);
    g.lineTo(px + pw * 0.8, py + ph * 0.58);
    g.quadraticCurveTo(px + pw * 0.5, py + ph * 0.3, px + pw * 0.2, py + ph * 0.58);
    g.fill();
    g.fillStyle = '#c4b38f';
    g.fillRect(px + pw * 0.1, py + ph * 0.26, pw * 0.13, 4);
    g.fillRect(px + pw * 0.77, py + ph * 0.3, pw * 0.13, 4);

    // The ćilim: a flat kilim rug with its diamonds.
    const r = L.rug;
    g.fillStyle = '#efe0bf';
    for (let y = r.y + 4; y < r.y + r.h - 2; y += 7) {
      g.fillRect(r.x - 9, y, 9, 2.4);
      g.fillRect(r.x + r.w, y, 9, 2.4);
    }
    g.fillStyle = '#1f2c55';
    g.fillRect(r.x, r.y, r.w, r.h);
    g.fillStyle = '#b8333c';
    g.fillRect(r.x + 9, r.y + 9, r.w - 18, r.h - 18);
    const n = Math.max(3, Math.round((r.w - 18) / 70));
    const step = (r.w - 18) / n;
    for (let i = 0; i < n; i++) {
      const cx = r.x + 9 + step * (i + 0.5);
      const cy = r.y + r.h / 2;
      const dw = step * 0.38;
      const dh = (r.h - 18) * 0.36;
      g.fillStyle = '#efe0bf';
      g.beginPath();
      g.moveTo(cx, cy - dh);
      g.lineTo(cx + dw, cy);
      g.lineTo(cx, cy + dh);
      g.lineTo(cx - dw, cy);
      g.fill();
      g.fillStyle = i % 2 ? '#1f2c55' : '#e7a53a';
      g.beginPath();
      g.moveTo(cx, cy - dh * 0.55);
      g.lineTo(cx + dw * 0.55, cy);
      g.lineTo(cx, cy + dh * 0.55);
      g.lineTo(cx - dw * 0.55, cy);
      g.fill();
    }
    g.fillStyle = '#efe0bf';
    for (let x = r.x + 16; x < r.x + r.w - 12; x += 16) {
      g.beginPath();
      g.moveTo(x, r.y + 3);
      g.lineTo(x + 4, r.y + 7);
      g.lineTo(x + 8, r.y + 3);
      g.fill();
      g.beginPath();
      g.moveTo(x, r.y + r.h - 3);
      g.lineTo(x + 4, r.y + r.h - 7);
      g.lineTo(x + 8, r.y + r.h - 3);
      g.fill();
    }
    return c;
  }

  // ------------------------------------------------------------- sounds --

  /** A purr: low noise pulsing about 25 times a second, on the shared output. */
  function makePurr(sound) {
    let nodes = null;
    return {
      start(level = 0.32) {
        if (sound.muted()) return;
        const ac = sound.context();
        if (!ac) return;
        const t = ac.currentTime;
        if (nodes) {
          nodes.vol.gain.cancelScheduledValues(t);
          nodes.vol.gain.setTargetAtTime(level, t, 0.12);
          return;
        }
        const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        const src = ac.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const low = ac.createBiquadFilter();
        low.type = 'lowpass';
        low.frequency.value = 420;
        low.Q.value = 0.8;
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
        vol.gain.setTargetAtTime(level, t, 0.15);
        src.connect(low);
        low.connect(am);
        am.connect(vol);
        vol.connect(sound.output());
        src.start(t);
        lfo.start(t);
        nodes = { src, lfo, vol, low, am, depth };
      },
      stop() {
        if (!nodes) return;
        const n = nodes;
        nodes = null;
        try {
          const ac = sound.context();
          const t = ac.currentTime;
          n.vol.gain.cancelScheduledValues(t);
          n.vol.gain.setTargetAtTime(0.0001, t, 0.12);
          n.src.stop(t + 0.6);
          n.lfo.stop(t + 0.6);
          n.src.onended = () => {
            for (const node of [n.src, n.lfo, n.vol, n.low, n.am, n.depth]) node.disconnect();
          };
        } catch {
          /* gone already */
        }
      },
      on: () => !!nodes,
    };
  }

  // --------------------------------------------------------------- app --

  NNApps.register({
    id: 'kitten',
    mount(el, ctx) {
      const { sound, store } = ctx;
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

      // ----------------------------------------------------- state --

      const today = dayKey();
      const saved = store.get('state', null) || {};
      const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
      const st = {
        name: NAMES.includes(saved.name) ? saved.name : NAMES[0],
        full: clamp(num(saved.full, 0.7), 0, 1),
        happy: clamp(num(saved.happy, 0.8), 0, 1),
        energy: clamp(num(saved.energy, 0.9), 0, 1),
        bowl: clamp(num(saved.bowl, 0), 0, 1),
        asleep: saved.asleep === true,
        x: num(saved.x, 0.5),
        days: Array.isArray(saved.days) ? saved.days.filter((d) => typeof d === 'string').slice(-40) : [],
        t: num(saved.t, Date.now()),
      };
      // Time away: hungrier, a little less cheerful, rested.
      const away = clamp((Date.now() - st.t) / HOUR, 0, 96);
      if (away > 0.15 && st.bowl > 0) {
        st.full = clamp(st.full + st.bowl * 0.8, 0, 1); // it found the bowl
        st.bowl = 0;
      }
      st.full = Math.max(Math.min(st.full, FULL_FLOOR + 0.02), st.full - away * FULL_PER_H);
      st.full = Math.max(FULL_FLOOR, st.full);
      st.happy = Math.max(Math.min(st.happy, HAPPY_FLOOR), st.happy - away * HAPPY_PER_H);
      st.energy = clamp(st.energy + away * ENERGY_BACK_PER_H, ENERGY_FLOOR, 1);
      if (away > 0.5) st.asleep = false;
      const newDay = !st.days.includes(today);
      if (newDay) st.days.push(today);
      const growth = () => clamp((st.days.length - 1) / (GROW_DAYS - 1), 0, 1);
      const stage = () => {
        const gr = growth();
        return gr >= 1 ? 'Mačka' : gr >= 0.34 ? 'Mlada mačka' : 'Mače';
      };
      const save = () => {
        store.set('state', {
          v: 1,
          name: st.name,
          full: +st.full.toFixed(4),
          happy: +st.happy.toFixed(4),
          energy: +st.energy.toFixed(4),
          bowl: +st.bowl.toFixed(3),
          asleep: cat.mode === 'sleep',
          x: W ? +(cat.x / W).toFixed(4) : st.x,
          days: st.days,
          t: Date.now(),
        });
      };

      // ------------------------------------------------------- dom --

      const root = document.createElement('div');
      root.style.cssText = `position:relative;width:100%;height:100%;overflow:hidden;background:#1e3247;font-family:${FONT};color:#f2f4fa;user-select:none;-webkit-user-select:none;touch-action:none;`;
      el.appendChild(root);
      on(root, 'contextmenu', (e) => e.preventDefault());

      let W = 0;
      let H = 0;
      let dpr = 1;
      let L = null;
      let room = null;
      const fc = ctx.kit.fitCanvas(root, (w, h) => {
        W = w;
        H = h;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        layout();
        draw(0);
      });
      fc.canvas.style.position = 'absolute';
      fc.canvas.style.inset = '0';
      const g = fc.ctx;

      const ui = document.createElement('div');
      ui.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
      root.appendChild(ui);
      const make = (tag, css, parent = ui) => {
        const n = document.createElement(tag);
        n.style.cssText = css;
        parent.appendChild(n);
        return n;
      };

      // The name, top left (clear of the back button).
      const nameBtn = make(
        'button',
        'position:absolute;left:84px;top:12px;height:56px;padding:0 20px 0 16px;border:0;border-radius:28px;background:#0e1530;color:#f2f4fa;' +
          'display:flex;align-items:center;gap:12px;pointer-events:auto;cursor:pointer;font-family:inherit;-webkit-tap-highlight-color:transparent;',
      );
      nameBtn.type = 'button';
      nameBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M5 4l4 5h6l4-5 1 9a8 7 0 0 1-16 0z" fill="#ee9a45"/><circle cx="9.3" cy="12.5" r="1.3" fill="#2a2133"/><circle cx="14.7" cy="12.5" r="1.3" fill="#2a2133"/><path d="M11 15h2l-1 1.2z" fill="#f0909b"/></svg>' +
        '<span style="display:flex;flex-direction:column;align-items:flex-start;line-height:1.05"><b class="kt-name" style="font-weight:600;font-size:23px"></b><span class="kt-stage" style="font-size:14px;color:#8f98b3;margin-top:3px"></span></span>' +
        '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#8f98b3" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
      const nameText = nameBtn.querySelector('.kt-name');
      const stageText = nameBtn.querySelector('.kt-stage');
      const paintName = () => {
        nameText.textContent = st.name;
        const d = Math.min(st.days.length, GROW_DAYS);
        stageText.textContent = growth() >= 1 ? 'Odrasla mačka' : `${stage()} · ${d}. dan od ${GROW_DAYS}`;
      };
      paintName();

      // Needs, top right (clear of the sound and close buttons).
      const meters = make(
        'div',
        'position:absolute;right:148px;top:12px;height:56px;padding:0 18px;border-radius:28px;background:#0e1530;display:flex;align-items:center;gap:18px;',
      );
      const meter = (icon, colour) => {
        const box = make('div', 'display:flex;align-items:center;gap:8px;', meters);
        box.innerHTML = icon;
        const track = make('div', 'width:74px;height:12px;border-radius:6px;background:#26304f;overflow:hidden;', box);
        const fill = make('div', `height:100%;width:50%;border-radius:6px;background:${colour};transition:width .4s ease;`, track);
        return { box, fill };
      };
      const mFull = meter(
        '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><ellipse cx="13" cy="12" rx="7.5" ry="5" fill="#f2b33d"/><path d="M7 12 2.5 7.5v9z" fill="#f2b33d"/><circle cx="16.5" cy="10.8" r="1.2" fill="#0e1530"/></svg>',
        '#f2b33d',
      );
      const mHappy = meter(
        '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 20C3 13.5 3.5 6 8.2 5.2c1.8-.3 3 .6 3.8 1.9.8-1.3 2-2.2 3.8-1.9C20.5 6 21 13.5 12 20z" fill="#f07a86"/></svg>',
        '#f07a86',
      );
      const mEnergy = meter(
        '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M13.5 2.5 5 13.5h6l-1.5 8 8.5-11h-6z" fill="#5cc79a"/></svg>',
        '#5cc79a',
      );
      const paintMeters = () => {
        mFull.fill.style.width = `${Math.round(st.full * 100)}%`;
        mHappy.fill.style.width = `${Math.round(st.happy * 100)}%`;
        mEnergy.fill.style.width = `${Math.round(st.energy * 100)}%`;
      };
      paintMeters();

      // A banner for good news (a new day, growing up).
      const banner = make(
        'div',
        `position:absolute;left:50%;top:92px;transform:translateX(-50%);padding:12px 24px;border-radius:24px;background:#f2b33d;color:#1c1405;font:600 22px ${FONT};white-space:nowrap;opacity:0;transition:opacity .35s ease;`,
      );
      let bannerTimer = null;
      const announce = (text, ms = 3200) => {
        banner.textContent = text;
        banner.style.opacity = '1';
        clearTimeout(bannerTimer);
        bannerTimer = later(() => (banner.style.opacity = '0'), ms);
      };

      // Name picker.
      const picker = make(
        'div',
        'position:absolute;inset:0;background:#070b1c;display:none;align-items:center;justify-content:center;pointer-events:auto;z-index:3;',
      );
      const panel = make('div', 'display:flex;flex-direction:column;align-items:center;gap:26px;', picker);
      make('div', `font:600 30px ${FONT};color:#f2f4fa;`, panel).textContent = 'Kako će se zvati?';
      const chips = make('div', 'display:grid;grid-template-columns:repeat(3, 230px);gap:16px;', panel);
      const chipEls = NAMES.map((n) => {
        const b = make(
          'button',
          `height:72px;border:0;border-radius:24px;font:600 24px ${FONT};cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .1s;`,
          chips,
        );
        b.type = 'button';
        b.textContent = n;
        on(b, 'click', (e) => {
          e.stopPropagation();
          st.name = n;
          paintName();
          closePicker();
          meow(1);
          cat.look = 0;
          cat.mouthT = 0.45;
          hearts(2);
          save();
        });
        on(b, 'pointerdown', () => (b.style.transform = 'scale(.95)'));
        on(b, 'pointerup', () => (b.style.transform = ''));
        on(b, 'pointerleave', () => (b.style.transform = ''));
        return b;
      });
      const paintChips = () =>
        chipEls.forEach((b, i) => {
          const sel = NAMES[i] === st.name;
          b.style.background = sel ? '#f2b33d' : '#121a33';
          b.style.color = sel ? '#1c1405' : '#d6dbea';
        });
      const openPicker = () => {
        paintChips();
        picker.style.display = 'flex';
        sound.ui.tap();
      };
      const closePicker = () => {
        picker.style.display = 'none';
      };
      on(nameBtn, 'click', openPicker);
      on(picker, 'click', closePicker);
      ctx.onBack(() => {
        if (picker.style.display !== 'none') {
          closePicker();
          return true;
        }
        return false;
      });

      // ------------------------------------------------------ layout --

      function layout() {
        const groundY = Math.round(H * 0.865);
        const floorTop = Math.round(H * 0.69);
        L = {
          groundY,
          floorTop,
          win: { x: Math.round(W * 0.56), y: Math.round(H * 0.2), w: Math.round(W * 0.2), h: Math.round(H * 0.3) },
          pic: { x: Math.round(W * 0.2), y: Math.round(H * 0.24), w: Math.round(W * 0.15), h: Math.round(H * 0.15) },
          rug: { x: Math.round(W * 0.3), y: groundY - 40, w: Math.round(W * 0.42), h: 84 },
          bowl: { x: Math.round(W * 0.17), y: groundY + 4, w: 96, h: 30 },
          tin: { x: Math.round(Math.max(64, W * 0.065)), y: groundY + 6, w: 58, h: 70 },
          cush: { x: Math.round(W * 0.86), y: groundY + 6, rx: 80, ry: 18 },
          minX: Math.round(W * 0.27),
          maxX: Math.round(W * 0.76),
        };
        room = paintRoom(W, H, dpr, L, new Date());
        if (!cat.placed) {
          cat.x = st.asleep ? L.cush.x : clamp(st.x * W, L.minX, L.maxX);
          cat.placed = true;
          if (st.asleep) setMode('sleep');
        }
        if (!yarn.placed) {
          yarn.x = W * 0.64;
          yarn.y = L.groundY - yarn.r;
          yarn.tx = yarn.x - 30;
          yarn.ty = L.groundY - 2;
          yarn.placed = true;
        }
        roomHour = new Date().getHours();
      }
      let roomHour = new Date().getHours();

      // -------------------------------------------------------- the cat --

      const scale = () => lerp(1.75, 2.45, growth());
      const cat = {
        placed: false,
        x: 0,
        y: 0, // height off the ground
        vy: 0,
        dir: -1,
        mode: 'idle',
        modeT: 0,
        pose: 'sit',
        phase: 0,
        targetX: null,
        then: null,
        speed: 0,
        blink: 0,
        blinkT: rand(1, 3),
        ear: 0,
        earT: rand(2, 6),
        earV: 0,
        look: 0,
        lookY: 0,
        mouthT: 0,
        happy: false,
        nextIdle: rand(3, 6),
        bite: 0,
        heartT: 0,
        zT: 0,
        bubble: null,
        meowT: rand(4, 8),
        leapFrom: 0,
        leapTo: 0,
      };

      function setMode(mode) {
        cat.mode = mode;
        cat.modeT = 0;
        if (mode === 'sleep') {
          cat.pose = 'loaf';
          cat.x = L ? L.cush.x : cat.x;
          cat.y = 0;
          cat.dir = -1;
        }
      }

      function walkTo(x, then, speed = 1) {
        cat.targetX = clamp(x, 40, W - 40);
        cat.then = then || null;
        cat.speed = speed;
        cat.mode = 'walk';
        cat.modeT = 0;
      }

      const meow = (kind = 0) => {
        const k = growth();
        const f = lerp(1.32, 1, k) * (kind === 2 ? 0.9 : 1);
        sound.tone({ freq: 620 * f, glide: 900 * f, dur: 0.15, type: 'triangle', vol: 0.08, echo: 0.04 });
        sound.tone({ freq: 900 * f, glide: (kind === 1 ? 760 : 500) * f, dur: kind === 2 ? 0.5 : 0.36, type: 'triangle', vol: 0.09, when: 0.13, echo: 0.06 });
        cat.mouthT = 0.5;
      };
      const crunch = () => {
        sound.noise({ type: 'bandpass', freq: 2600, q: 1.4, dur: 0.05, vol: 0.07 });
        sound.noise({ type: 'bandpass', freq: 1900, q: 1.4, dur: 0.05, vol: 0.06, when: 0.09 });
      };
      const purr = makePurr(sound);

      // ------------------------------------------------------ the props --

      const yarn = { placed: false, x: 0, y: 0, vx: 0, vy: 0, r: 19, held: false, spin: 0, tx: 0, ty: 0, moving: false, px: 0, py: 0 };
      const treat = { on: false, x: 0, y: 0, back: false, fall: false, t: 0, sx: 0, sy: 0, ex: 0, ey: 0 };
      const parts = []; // hearts and z's

      function hearts(n = 1) {
        const k = scale();
        const ho = headOffset(cat.pose, 1 - growth());
        const hx = cat.x + cat.dir * ho.x * k;
        const hy = L.groundY - cat.y + ho.y * k - 26 * k;
        for (let i = 0; i < n; i++) {
          parts.push({ kind: 'heart', x: hx + rand(-26, 26), y: hy + rand(-6, 10), vy: rand(-46, -34), vx: rand(-10, 10), life: 0, max: rand(1.3, 1.8), s: rand(18, 26) });
        }
      }
      function zee() {
        const k = scale();
        const ho = headOffset('loaf', 1 - growth());
        parts.push({ kind: 'z', x: cat.x + cat.dir * ho.x * k + 10, y: L.groundY - 14 + ho.y * k - 20 * k, vy: -22, vx: 9, life: 0, max: 2.6, s: rand(18, 26) });
      }

      // ------------------------------------------------------ touching --

      let pointer = null; // { id, kind: 'cat'|'yarn'|'treat'|'none', x, y, ... }
      let lastTouch = performance.now();
      const local = (e) => {
        const r = root.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };
      const catBox = () => {
        const k = scale();
        const w = (cat.pose === 'sit' ? 46 : cat.pose === 'loaf' ? 70 : 84) * k;
        const h = (cat.pose === 'sit' ? 82 : cat.pose === 'loaf' ? 46 : 72) * k;
        const cx = cat.x + cat.dir * (cat.pose === 'sit' ? 4 : cat.pose === 'loaf' ? 4 : 6) * k;
        const base = L.groundY - cat.y - (cat.mode === 'sleep' ? 14 : 0);
        return { x: cx - w / 2 - 10, y: base - h - 6, w: w + 20, h: h + 12 };
      };
      const inBox = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
      const tinBox = () => ({ x: L.tin.x - L.tin.w / 2 - 18, y: L.tin.y - L.tin.h - 20, w: L.tin.w + 36, h: L.tin.h + 34 });
      const bowlBox = () => ({ x: L.bowl.x - L.bowl.w / 2 - 34, y: L.bowl.y - 90, w: L.bowl.w + 68, h: 120 });
      const cushBox = () => ({ x: L.cush.x - L.cush.rx, y: L.cush.y - 40, w: L.cush.rx * 2, h: 60 });

      on(root, 'pointerdown', (e) => {
        if (pointer || !L || e.target.closest('button') || picker.style.display !== 'none') return;
        const p = local(e);
        lastTouch = performance.now();
        sound.unlock && sound.unlock();
        let kind = 'none';
        if (Math.hypot(p.x - yarn.x, p.y - yarn.y) < yarn.r + 30) kind = 'yarn';
        else if (inBox(p, tinBox())) kind = 'treat';
        else if (inBox(p, catBox())) kind = 'cat';
        else if (inBox(p, cushBox())) kind = 'cushion';
        pointer = { id: e.pointerId, kind, x: p.x, y: p.y, sx: p.x, sy: p.y, t: performance.now(), stroke: 0, lastStroke: performance.now() };
        if (kind !== 'none') {
          ctx.setBusy(true);
          try {
            root.setPointerCapture(e.pointerId);
          } catch {
            /* fine */
          }
        }
        if (kind === 'yarn') {
          yarn.held = true;
          yarn.vx = 0;
          yarn.vy = 0;
          yarn.px = p.x;
          yarn.py = p.y;
          sound.noise({ type: 'lowpass', freq: 500, dur: 0.06, vol: 0.06 });
          if (cat.mode !== 'sleep') setMode('chase');
          else nudgeSleeper();
        } else if (kind === 'treat') {
          Object.assign(treat, { on: true, x: p.x, y: p.y - 10, back: false, fall: false });
          sound.tone({ freq: 700, dur: 0.07, vol: 0.06, type: 'sine', echo: 0 });
          if (cat.mode !== 'sleep' && cat.mode !== 'eat' && st.full < 0.95) walkTo(L.bowl.x + 70, () => sitBy(-1));
        } else if (kind === 'cushion') {
          if (cat.mode === 'sleep') return;
          if (st.energy < 0.85) goNap();
          else {
            cat.look = cat.x > L.cush.x ? 1 : -1;
            meow(1);
          }
        }
        cat.look = clamp((p.x - cat.x) / 300, -1, 1) * cat.dir;
      });

      on(root, 'pointermove', (e) => {
        if (!pointer || e.pointerId !== pointer.id) return;
        const p = local(e);
        const dx = p.x - pointer.x;
        const dy = p.y - pointer.y;
        pointer.x = p.x;
        pointer.y = p.y;
        lastTouch = performance.now();
        if (pointer.kind === 'yarn') {
          yarn.px = clamp(p.x, yarn.r, W - yarn.r);
          yarn.py = clamp(p.y, H * 0.22, L.groundY - yarn.r);
        } else if (pointer.kind === 'treat') {
          treat.x = p.x;
          treat.y = p.y - 10;
        } else if (pointer.kind === 'cat') {
          const d = Math.hypot(dx, dy);
          if (inBox(p, catBox())) {
            pointer.stroke += d;
            if (d > 1.5) pointer.lastStroke = performance.now();
            if (pointer.stroke > 24 && cat.mode !== 'pet' && cat.mode !== 'sleep') {
              setMode('pet');
              cat.pose = 'sit';
              cat.y = 0;
            }
            if (pointer.stroke > 24) {
              st.happy = clamp(st.happy + d * 0.00012, 0, 1);
              if (!purr.on()) purr.start(cat.mode === 'sleep' ? 0.18 : 0.32);
            }
          }
        }
        if (cat.mode !== 'sleep') cat.look = clamp((p.x - cat.x) / 300, -1, 1) * cat.dir;
      });

      const release = (e) => {
        if (!pointer || e.pointerId !== pointer.id) return;
        const p = pointer;
        pointer = null;
        ctx.setBusy(false);
        if (p.kind === 'yarn') {
          yarn.held = false;
          yarn.moving = true;
        } else if (p.kind === 'treat') {
          if (inBox({ x: treat.x, y: treat.y }, bowlBox()) && st.bowl < 0.99) {
            Object.assign(treat, { fall: true, t: 0, sx: treat.x, sy: treat.y, ex: L.bowl.x + rand(-14, 14), ey: L.bowl.y - 20 });
          } else {
            Object.assign(treat, { back: true, t: 0, sx: treat.x, sy: treat.y, ex: L.tin.x, ey: L.tin.y - L.tin.h + 4 });
          }
        } else if (p.kind === 'cat') {
          if (p.stroke < 24 && performance.now() - p.t < 450) {
            // A tap: it looks up at you and says hello.
            if (cat.mode === 'sleep') nudgeSleeper();
            else {
              meow(0);
              cat.happy = false;
              cat.lookY = -0.6;
              hearts(1);
              st.happy = clamp(st.happy + 0.02, 0, 1);
              if (cat.mode === 'idle') cat.nextIdle = Math.max(cat.nextIdle, 2.5);
            }
          }
          purr.stop();
          if (cat.mode === 'pet') cat.modeT = -99; // see 'pet': winds down
        }
      };
      on(root, 'pointerup', release);
      on(root, 'pointercancel', release);

      function nudgeSleeper() {
        // Asleep: an ear flick and a sleepy z, nothing more.
        cat.earV = 1;
        zee();
      }
      function goNap() {
        sound.tone({ freq: 560, glide: 300, dur: 0.7, type: 'sine', vol: 0.06, echo: 0.1 });
        cat.mouthT = 0.7;
        walkTo(L.cush.x, () => setMode('sleep'), 0.8);
      }
      function sitBy(face) {
        cat.dir = face;
        cat.mode = 'idle';
        cat.pose = 'sit';
        cat.nextIdle = rand(2, 4);
      }

      // ------------------------------------------------------- update --

      let wasHungry = st.full < 0.35;
      let greeted = false;

      function update(dt, t) {
        cat.modeT += dt;
        // Needs, as the real clock goes.
        st.full = Math.max(FULL_FLOOR, st.full - (FULL_PER_H / 3600) * dt);
        st.happy = Math.max(HAPPY_FLOOR, st.happy - (HAPPY_PER_H / 3600) * dt);
        if (cat.mode !== 'sleep') st.energy = Math.max(0.02, st.energy - (0.04 / 3600) * dt);

        // Blink, ears, mouth.
        cat.blinkT -= dt;
        if (cat.blinkT <= 0) {
          cat.blink = 1;
          cat.blinkT = rand(2.2, 5.5);
        }
        cat.blink = Math.max(0, cat.blink - dt * 7);
        cat.earT -= dt;
        if (cat.earT <= 0) {
          cat.earV = 1;
          cat.earT = rand(3, 8);
        }
        cat.earV = Math.max(0, cat.earV - dt * 4);
        cat.ear = Math.sin((1 - cat.earV) * Math.PI) * (cat.earV > 0 ? 1 : 0);
        cat.mouthT = Math.max(0, cat.mouthT - dt);
        cat.lookY = lerp(cat.lookY, 0, dt * 1.5);

        const k = scale();
        const walkSpeed = 78 * k;

        switch (cat.mode) {
          case 'idle': {
            cat.pose = 'sit';
            cat.happy = cat.modeT < 1.2 && cat.happyAfter;
            if (cat.modeT > 1.2) cat.happyAfter = false;
            cat.nextIdle -= dt;
            if (st.bowl > 0.02 && st.full < 0.97) {
              walkTo(L.bowl.x + 62, () => {
                cat.dir = -1;
                setMode('eat');
              });
              break;
            }
            if (st.energy < 0.18) {
              goNap();
              break;
            }
            if (cat.nextIdle <= 0) {
              const r = Math.random();
              if (r < 0.5) walkTo(rand(L.minX, L.maxX), () => sitBy(Math.random() < 0.5 ? -1 : 1), 0.8);
              else {
                cat.look = Math.random() < 0.5 ? -1 : 1;
                later(() => (cat.look = 0), 1400);
              }
              cat.nextIdle = rand(4, 9);
            }
            // Asking, gently, for what it needs.
            cat.meowT -= dt;
            if (cat.bubble && cat.meowT <= 0) {
              if (cat.bubble === 'food') meow(2);
              cat.meowT = rand(10, 16);
            }
            break;
          }
          case 'walk': {
            const dx = cat.targetX - cat.x;
            if (Math.abs(dx) < 3) {
              cat.x = cat.targetX;
              const then = cat.then;
              cat.then = null;
              cat.mode = 'idle';
              cat.modeT = 0;
              cat.pose = 'sit';
              if (then) then();
              else cat.nextIdle = rand(3, 7);
              break;
            }
            cat.dir = dx > 0 ? 1 : -1;
            const v = walkSpeed * cat.speed;
            cat.x += Math.sign(dx) * Math.min(Math.abs(dx), v * dt);
            cat.phase += dt * v * 0.11;
            cat.pose = 'walk';
            st.energy = Math.max(0.02, st.energy - 0.00025 * dt);
            break;
          }
          case 'eat': {
            cat.pose = 'eat';
            cat.happy = true;
            cat.dir = -1;
            cat.bite -= dt;
            if (cat.bite <= 0) {
              crunch();
              cat.bite = 0.62;
            }
            const bite = Math.min(st.bowl, 0.12 * dt);
            st.bowl -= bite;
            st.full = clamp(st.full + bite * 1.1, 0, 1);
            st.happy = clamp(st.happy + bite * 0.15, 0, 1);
            if (st.bowl <= 0.005 || st.full >= 1) {
              st.bowl = Math.max(0, st.bowl);
              cat.mode = 'idle';
              cat.modeT = 0;
              cat.happyAfter = true;
              cat.pose = 'sit';
              cat.mouthT = 0.3;
              cat.nextIdle = rand(3, 5);
              hearts(1);
            }
            break;
          }
          case 'pet': {
            cat.pose = 'sit';
            cat.happy = true;
            const stroking = pointer && pointer.kind === 'cat' && performance.now() - pointer.lastStroke < 500;
            if (stroking) {
              cat.modeT = 0;
              cat.heartT -= dt;
              if (cat.heartT <= 0) {
                hearts(1);
                cat.heartT = 0.75;
              }
            } else if (purr.on() && (!pointer || pointer.kind !== 'cat')) purr.stop();
            if (!stroking && (cat.modeT > 1.4 || cat.modeT < -50)) {
              purr.stop();
              cat.mode = 'idle';
              cat.modeT = 0;
              cat.happyAfter = true;
              cat.nextIdle = rand(2, 5);
            }
            break;
          }
          case 'chase': {
            const target = yarn.x - Math.sign(yarn.x - cat.x || 1) * 42 * k;
            const dx = target - cat.x;
            const near = Math.abs(yarn.x - cat.x) < 70 * k;
            const high = L.groundY - yarn.y - yarn.r;
            cat.wide = true;
            if (near && high < 12 * k && cat.modeT > 0.3) {
              cat.dir = yarn.x > cat.x ? 1 : -1;
              cat.mode = 'crouch';
              cat.modeT = 0;
              break;
            }
            if (near && high < 120 * k && high > 40 && cat.modeT > 0.4) {
              cat.dir = yarn.x > cat.x ? 1 : -1;
              cat.mode = 'leap';
              cat.modeT = 0;
              cat.leapFrom = cat.x;
              cat.leapTo = cat.x + cat.dir * 10;
              cat.vy = Math.min(560, Math.sqrt(2 * 1500 * Math.max(40, high - 10)));
              break;
            }
            if (Math.abs(dx) > 6) {
              cat.dir = dx > 0 ? 1 : -1;
              const v = walkSpeed * 2.6;
              cat.x += Math.sign(dx) * Math.min(Math.abs(dx), v * dt);
              cat.phase += dt * v * 0.09;
              cat.pose = 'walk';
              st.energy = Math.max(0.02, st.energy - 0.003 * dt);
            } else {
              cat.pose = 'sit';
              cat.dir = yarn.x > cat.x ? 1 : -1;
              cat.lookY = clamp(-high / 140, -1, 0);
            }
            if (!yarn.held && !yarn.moving && cat.modeT > 2.5) {
              cat.mode = 'idle';
              cat.modeT = 0;
              cat.wide = false;
              cat.happyAfter = true;
              cat.nextIdle = rand(3, 6);
            }
            break;
          }
          case 'crouch': {
            cat.pose = 'crouch';
            cat.phase = 0;
            if (cat.modeT > 0.45) {
              cat.mode = 'leap';
              cat.modeT = 0;
              cat.leapFrom = cat.x;
              cat.leapTo = clamp(yarn.x - cat.dir * 18 * k, 40, W - 40);
              cat.vy = 380;
              sound.tone({ freq: 500, glide: 900, dur: 0.12, type: 'sine', vol: 0.05, echo: 0 });
            }
            break;
          }
          case 'leap': {
            cat.pose = 'leap';
            cat.vy -= 1500 * dt;
            cat.y = Math.max(0, cat.y + cat.vy * dt);
            cat.x = lerp(cat.leapFrom, cat.leapTo, clamp(cat.modeT / 0.5, 0, 1));
            // Got it?
            const hx = cat.x + cat.dir * 40 * k;
            const hy = L.groundY - cat.y - 40 * k;
            if (Math.hypot(yarn.x - hx, yarn.y - hy) < yarn.r + 34 * k && !cat.batted) {
              cat.batted = true;
              if (!yarn.held) {
                yarn.vx = cat.dir * rand(280, 420);
                yarn.vy = -rand(160, 300);
                yarn.moving = true;
              }
              sound.noise({ type: 'lowpass', freq: 420, dur: 0.09, vol: 0.1 });
              st.happy = clamp(st.happy + 0.05, 0, 1);
              st.energy = Math.max(0.02, st.energy - 0.025);
              if (Math.random() < 0.4) hearts(1);
            }
            if (cat.y <= 0 && cat.modeT > 0.1) {
              cat.y = 0;
              cat.vy = 0;
              cat.batted = false;
              cat.mode = 'chase';
              cat.modeT = 0;
              if (st.energy < 0.15) {
                cat.wide = false;
                goNap();
              }
            }
            break;
          }
          case 'sleep': {
            cat.pose = 'loaf';
            cat.x = L.cush.x;
            st.energy = clamp(st.energy + 0.012 * dt, 0, 1);
            cat.zT -= dt;
            if (cat.zT <= 0) {
              zee();
              cat.zT = 1.7;
            }
            if (st.energy >= 0.99) {
              cat.mode = 'wake';
              cat.modeT = 0;
              cat.mouthT = 0.8;
              sound.tone({ freq: 480, glide: 700, dur: 0.25, type: 'sine', vol: 0.05 });
            }
            break;
          }
          case 'wake': {
            cat.pose = 'stand';
            cat.happy = cat.modeT < 0.8;
            if (cat.modeT > 1.2) walkTo(rand(L.minX + 40, L.maxX - 60), () => sitBy(-1), 0.8);
            break;
          }
        }
        if (cat.mode !== 'chase' && cat.mode !== 'crouch' && cat.mode !== 'leap') cat.wide = false;

        // The thought bubble: the most pressing need, only while it idles.
        let bubble = null;
        if (cat.mode === 'idle' && !pointer) {
          if (st.full < 0.35 && st.bowl < 0.02) bubble = 'food';
          else if (st.energy < 0.3) bubble = 'sleep';
          else if (st.happy < 0.5) bubble = 'play';
        }
        cat.bubble = bubble;
        if (!greeted && L) {
          greeted = true;
          later(() => meow(wasHungry ? 2 : 0), 700);
          if (newDay && st.days.length > 1) {
            const m = MALE.includes(st.name);
            later(() => announce(growth() >= 1 && st.days.length === GROW_DAYS ? `${st.name} je ${m ? 'odrastao' : 'odrasla'}!` : `${st.name} je ${m ? 'porastao' : 'porasla'} od prošlog puta`), 900);
          }
        }

        // Yarn.
        if (yarn.held) {
          const nx = lerp(yarn.x, yarn.px, Math.min(1, dt * 18));
          const ny = lerp(yarn.y, yarn.py, Math.min(1, dt * 18));
          yarn.vx = (nx - yarn.x) / Math.max(dt, 0.001);
          yarn.vy = (ny - yarn.y) / Math.max(dt, 0.001);
          yarn.spin += (nx - yarn.x) / yarn.r;
          yarn.x = nx;
          yarn.y = ny;
        } else if (yarn.moving) {
          yarn.vy += 1400 * dt;
          yarn.x += yarn.vx * dt;
          yarn.y += yarn.vy * dt;
          const floor = L.groundY - yarn.r;
          if (yarn.y >= floor) {
            yarn.y = floor;
            if (Math.abs(yarn.vy) > 120) yarn.vy = -yarn.vy * 0.35;
            else yarn.vy = 0;
            yarn.vx *= Math.pow(0.25, dt);
          }
          if (yarn.x < yarn.r + 4 || yarn.x > W - yarn.r - 4) {
            yarn.x = clamp(yarn.x, yarn.r + 4, W - yarn.r - 4);
            yarn.vx = -yarn.vx * 0.5;
          }
          yarn.spin += (yarn.vx * dt) / yarn.r;
          if (yarn.y >= floor && Math.abs(yarn.vx) < 8) {
            yarn.vx = 0;
            yarn.moving = false;
          }
        }
        yarn.tx = lerp(yarn.tx, yarn.x - 34 * Math.sign(yarn.vx || 1), Math.min(1, dt * 3));
        yarn.ty = lerp(yarn.ty, L.groundY - 2, Math.min(1, dt * 3));

        // Treat on its way into the bowl, or back to the tin.
        if (treat.on && (treat.fall || treat.back)) {
          treat.t += dt / (treat.fall ? 0.28 : 0.3);
          const u = clamp(treat.t, 0, 1);
          treat.x = lerp(treat.sx, treat.ex, u);
          treat.y = lerp(treat.sy, treat.ey, u * u);
          if (u >= 1) {
            if (treat.fall) {
              st.bowl = clamp(st.bowl + 0.34, 0, 1);
              sound.tone({ freq: 1250, dur: 0.08, vol: 0.08, echo: 0.05 });
              sound.tone({ freq: 1660, dur: 0.1, vol: 0.07, when: 0.06, echo: 0.05 });
              if (cat.mode === 'idle' || cat.mode === 'walk') cat.nextIdle = 0.2;
            }
            treat.on = false;
          }
        }

        // Particles.
        for (let i = parts.length - 1; i >= 0; i--) {
          const q = parts[i];
          q.life += dt;
          q.x += q.vx * dt;
          q.y += q.vy * dt;
          if (q.life >= q.max) parts.splice(i, 1);
        }
      }

      // --------------------------------------------------------- draw --

      function drawBowl() {
        const b = L.bowl;
        g.fillStyle = '#2b7fb4';
        g.beginPath();
        g.moveTo(b.x - b.w / 2, b.y - b.h);
        g.lineTo(b.x + b.w / 2, b.y - b.h);
        g.lineTo(b.x + b.w / 2 - 12, b.y);
        g.lineTo(b.x - b.w / 2 + 12, b.y);
        g.closePath();
        g.fill();
        if (st.bowl > 0.01) {
          const hgt = 4 + st.bowl * 14;
          g.fillStyle = '#9a5a2b';
          oval(g, b.x, b.y - b.h, b.w / 2 - 8, hgt);
          g.fillStyle = '#7a4320';
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI;
            oval(g, b.x + Math.cos(a) * (b.w / 2 - 20) * 0.9, b.y - b.h - Math.sin(a) * hgt * 0.6, 3.6, 2.6);
          }
        }
        g.fillStyle = '#55a7da';
        rrect(g, b.x - b.w / 2 - 3, b.y - b.h - 4, b.w + 6, 8, 4);
        fish(g, b.x, b.y - b.h / 2 + 3, 18, '#b9dcf2');
      }

      function drawTin() {
        const t = L.tin;
        const x = t.x - t.w / 2;
        const y = t.y - t.h;
        g.fillStyle = '#d9473b';
        rrect(g, x, y, t.w, t.h, 6);
        g.fillStyle = '#f4e6c8';
        g.fillRect(x, y + t.h * 0.3, t.w, t.h * 0.38);
        fish(g, t.x, y + t.h * 0.49, 26, '#e7a53a');
        g.fillStyle = '#c9cdd8';
        rrect(g, x - 3, y - 6, t.w + 6, 9, 4);
        g.fillStyle = '#9a5a2b';
        oval(g, t.x - 8, y - 6, 7, 4);
        oval(g, t.x + 7, y - 7, 6, 4);
        // A hint while it's hungry and nobody is busy: a treat hops.
        if (st.full < 0.5 && st.bowl < 0.02 && !treat.on && performance.now() - lastTouch > 4000) {
          const hop = Math.abs(Math.sin(performance.now() / 260)) * 12;
          fish(g, t.x, y - 12 - hop, 22, '#b8692e', -0.3);
        }
      }

      function drawCushion() {
        const c = L.cush;
        g.fillStyle = '#a3362f';
        rrect(g, c.x - c.rx, c.y - 20, c.rx * 2, 20, 10);
        g.fillStyle = '#c9463d';
        oval(g, c.x, c.y - 20, c.rx, c.ry);
        g.strokeStyle = '#efe0bf';
        g.lineWidth = 2.4;
        g.beginPath();
        g.ellipse(c.x, c.y - 20, c.rx - 10, c.ry - 5, 0, 0, TAU);
        g.stroke();
        g.fillStyle = '#e7a53a';
        for (const s of [-1, 1]) {
          g.beginPath();
          g.moveTo(c.x + s * (c.rx - 2), c.y - 14);
          g.lineTo(c.x + s * (c.rx + 9), c.y - 2);
          g.lineTo(c.x + s * (c.rx - 4), c.y - 2);
          g.fill();
        }
      }

      function drawBubble(kind) {
        const k = scale();
        const ho = headOffset(cat.pose, 1 - growth());
        const hx = cat.x + cat.dir * ho.x * k;
        const hy = L.groundY - cat.y + ho.y * k;
        const bx = clamp(hx + cat.dir * 58, 70, W - 70);
        const by = hy - 26 * k - 46;
        const bob = Math.sin(performance.now() / 500) * 2;
        g.fillStyle = '#f2f4fa';
        oval(g, hx + cat.dir * 22 * k * 0.5 + cat.dir * 6, hy - 22 * k - 4 + bob, 4, 4);
        oval(g, hx + cat.dir * 30 + cat.dir * 4, hy - 22 * k - 20 + bob, 6, 6);
        rrect(g, bx - 34, by - 26 + bob, 68, 52, 26);
        if (kind === 'food') fish(g, bx, by + bob, 34, '#e7a53a');
        else if (kind === 'play') yarnBall(g, bx, by + bob, 15, 0.4);
        else {
          g.fillStyle = '#3b4a7a';
          g.font = `600 26px ${FONT}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('z z', bx, by + bob + 1);
        }
      }

      function draw(dt) {
        if (!L || !room) return;
        const now = performance.now() / 1000;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.drawImage(room, 0, 0, W, H);
        drawCushion();
        drawBowl();
        drawTin();

        // Yarn's loose end, then the cat, then the ball in front.
        g.strokeStyle = '#5f86d6';
        g.lineWidth = 2.4;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(yarn.x, yarn.y + yarn.r * 0.6);
        g.quadraticCurveTo((yarn.x + yarn.tx) / 2, yarn.ty + 4, yarn.tx, yarn.ty);
        g.stroke();

        const k = scale();
        g.save();
        g.translate(cat.x, L.groundY - cat.y - (cat.mode === 'sleep' ? 14 : 0));
        g.scale(cat.dir * k, k);
        const sleeping = cat.mode === 'sleep';
        drawCat(g, {
          pose: cat.pose,
          phase: cat.phase,
          kitten: 1 - growth(),
          blink: cat.blink,
          happy: cat.happy,
          sleep: sleeping,
          wide: cat.wide,
          lookX: cat.look,
          lookY: cat.lookY,
          tail: sleeping ? Math.sin(now * 0.8) * 0.3 : Math.sin(now * (cat.mode === 'chase' ? 7 : 1.7)) * (cat.mode === 'pet' ? 1 : 0.7),
          ear: cat.ear,
          mouth: cat.mouthT > 0 ? Math.min(1, cat.mouthT * 4) : 0,
          tilt: cat.mode === 'pet' ? Math.sin(now * 1.3) * 0.08 : cat.lookY * 0.1,
          breathe: Math.sin(now * 2.1),
          t: now,
          collar: true,
        });
        g.restore();

        yarnBall(g, yarn.x, yarn.y, yarn.r, yarn.spin);
        if (treat.on) fish(g, treat.x, treat.y, 30, '#b8692e', -0.3);

        for (const q of parts) {
          const a = 1 - clamp((q.life - q.max * 0.6) / (q.max * 0.4), 0, 1);
          g.globalAlpha = a;
          if (q.kind === 'heart') heart(g, q.x, q.y, q.s, '#f07a86');
          else {
            g.fillStyle = '#dfe5f5';
            g.font = `600 ${Math.round(q.s)}px ${FONT}`;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText('z', q.x, q.y);
          }
          g.globalAlpha = 1;
        }
        if (cat.bubble) drawBubble(cat.bubble);
      }

      // --------------------------------------------------------- loop --

      let raf = 0;
      let last = 0;
      let saveT = 0;
      let meterT = 0;
      let skip = 0;
      const frame = (ts) => {
        raf = 0;
        if (disposed) return;
        const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
        last = ts;
        if (L) {
          update(dt, ts / 1000);
          // Calm moments draw at half rate; anything moving at full rate.
          const calm = !pointer && !yarn.moving && (cat.mode === 'idle' || cat.mode === 'sleep') && !treat.on && parts.length === 0;
          skip = calm ? (skip + 1) % 2 : 0;
          if (!skip) draw(dt);
          saveT += dt;
          meterT += dt;
          if (meterT > 0.5) {
            meterT = 0;
            paintMeters();
            if (new Date().getHours() !== roomHour) {
              roomHour = new Date().getHours();
              room = paintRoom(W, H, dpr, L, new Date());
            }
          }
          if (saveT > 5) {
            saveT = 0;
            save();
          }
        }
        if (!document.hidden) raf = requestAnimationFrame(frame);
      };
      const wake = () => {
        if (!raf && !disposed && !document.hidden) {
          last = 0;
          raf = requestAnimationFrame(frame);
        }
      };
      on(document, 'visibilitychange', () => {
        if (document.hidden) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          purr.stop();
          save();
        } else wake();
      });
      wake();

      return () => {
        disposed = true;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        try {
          save();
        } catch {
          /* not kept */
        }
        purr.stop();
        ac.abort();
        for (const id of timers) clearTimeout(id);
        timers.clear();
        ctx.setBusy(false);
        fc.dispose();
        root.remove();
      };
    },
  });
})();

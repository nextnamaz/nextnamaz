/*
 * Colouring book for small children: a picture is already drawn in thick
 * black lines. Press a colour pot, then press inside a shape and it fills.
 * Twelve original pictures, undo, a crayon that stays inside the lines, and
 * every picture remembers its colours.
 *
 * How the fill works. The outlines are drawn once onto their own canvas, which
 * stays on top, crisp. Its alpha becomes a wall mask, and a scanline flood
 * fill in typed arrays labels every enclosed region once. The antialiased rim
 * of each line is then handed, a pixel at a time, to the nearest region
 * (up to 3 px deep), so a filled shape reaches under the soft edge of its
 * outline and never shows a white fringe. Filling is then just writing one
 * colour into a precomputed list of pixels: instant, and it can never leak.
 */
(() => {
  'use strict';

  // ------------------------------------------------------------ pictures --
  // Drawn in an 800 x 600 page. `d` is stroked in thick black, `f` is filled
  // black (eyes, noses). Every shape is closed, or ends on another line.

  const LW = 7;
  const circle = (cx, cy, r) => `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
  const ellipse = (cx, cy, rx, ry) => `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
  const rect = (x, y, w, h) => `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;
  function star(cx, cy, R, points = 5, inner = 0.46) {
    let d = '';
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 ? R * inner : R;
      const a = -Math.PI / 2 + (i * Math.PI) / points;
      d += `${i ? 'L' : 'M'} ${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)} `;
    }
    return `${d}Z`;
  }
  /** A cloud: four bumps on a flat bottom, `s` = 1 is 200 wide. */
  function cloud(cx, cy, s = 1) {
    const k = (v) => (v * s).toFixed(1);
    return (
      `M ${k(-100 + cx / s)} ${k(30 + cy / s)} a ${k(34)} ${k(34)} 0 0 1 ${k(20)} ${k(-58)} a ${k(46)} ${k(46)} 0 0 1 ${k(84)} ${k(-24)} ` +
      `a ${k(40)} ${k(40)} 0 0 1 ${k(72)} ${k(22)} a ${k(34)} ${k(34)} 0 0 1 ${k(24)} ${k(60)} Z`
    );
  }
  function crescent(cx, cy, r) {
    // Outer arc, then a smaller arc back: a moon open to the right.
    const a = 0.9;
    const x1 = cx + r * Math.cos(-a);
    const y1 = cy + r * Math.sin(-a);
    const y2 = cy + r * Math.sin(a);
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 1 0 ${x1.toFixed(1)} ${y2.toFixed(1)} A ${(r * 0.78).toFixed(1)} ${(r * 0.78).toFixed(1)} 0 1 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
  }
  function sunRays(cx, cy, r0, r1, n, half) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const p = (ang, r) => `${(cx + r * Math.cos(ang)).toFixed(1)} ${(cy + r * Math.sin(ang)).toFixed(1)}`;
      out.push(`M ${p(a - half, r0)} L ${p(a, r1)} L ${p(a + half, r0)} Z`);
    }
    return out;
  }
  function spikes(cx, cy, rx, ry, from, to, n) {
    let d = '';
    for (let i = 0; i <= n * 2; i++) {
      const a = from + ((to - from) * i) / (n * 2);
      const k = i % 2 ? 1.2 : 1;
      d += `${i ? 'L' : 'M'} ${(cx + rx * k * Math.cos(a)).toFixed(1)} ${(cy - ry * k * Math.sin(a)).toFixed(1)} `;
    }
    return d;
  }
  const deg = (v) => (v * Math.PI) / 180;

  const PICTURES = [
    {
      id: 'mosque',
      name: 'Mosque',
      d: [
        'M 6 520 H 794',
        rect(220, 330, 360, 190),
        'M 268 330 C 250 252, 330 212, 400 152 C 470 212, 550 252, 532 330',
        'M 400 152 V 128',
        crescent(400, 106, 22),
        'M 365 520 V 445 A 35 35 0 0 1 435 445 V 520',
        'M 252 470 V 405 A 26 26 0 0 1 304 405 V 470 Z',
        'M 496 470 V 405 A 26 26 0 0 1 548 405 V 470 Z',
        'M 640 520 V 206 H 704 V 520',
        rect(624, 268, 96, 24),
        'M 640 206 L 672 118 L 704 206',
        'M 672 118 V 96',
        circle(672, 88, 9),
        'M 656 380 V 345 A 16 16 0 0 1 688 345 V 380 Z',
        crescent(130, 110, 50),
        star(250, 90, 26),
        star(560, 70, 22),
        star(110, 280, 20),
      ],
      f: [],
    },
    {
      id: 'cat',
      name: 'Cat',
      d: [
        'M 6 540 H 794',
        circle(400, 230, 100),
        'M 329 301 C 260 360, 250 500, 300 540 M 471 301 C 540 360, 550 500, 500 540',
        'M 318 172 L 310 80 L 382 132',
        'M 482 172 L 490 80 L 418 132',
        ellipse(358, 214, 20, 26),
        ellipse(442, 214, 20, 26),
        'M 400 268 Q 382 292 362 278 M 400 268 Q 418 292 438 278',
        'M 340 255 L 312 250 M 340 265 L 314 272 M 460 255 L 488 250 M 460 265 L 486 272',
        'M 520 470 C 620 480, 660 400, 620 340 C 610 322, 586 330, 596 350 C 625 400, 600 440, 528 432',
        'M 336 540 Q 368 496 400 540 Q 432 496 464 540',
        circle(670, 492, 46),
        'M 628 476 C 660 450, 700 455, 714 486 M 640 525 C 660 500, 690 500, 708 515',
      ],
      f: [ellipse(362, 220, 8, 13), ellipse(446, 220, 8, 13), 'M 386 252 H 414 L 400 268 Z'],
    },
    {
      id: 'car',
      name: 'Car',
      d: [
        'M 6 470 H 794',
        'M 120 420 V 345 Q 122 322 150 318 L 252 312 L 320 232 Q 330 222 346 222 L 520 222 Q 538 222 552 238 L 616 312 L 680 318 Q 702 322 704 346 V 420 H 642 A 62 62 0 0 0 518 420 H 302 A 62 62 0 0 0 178 420 Z',
        circle(240, 418, 50),
        circle(580, 418, 50),
        circle(240, 418, 20),
        circle(580, 418, 20),
        'M 455 222 V 420',
        'M 334 242 H 445 V 302 H 276 Z',
        'M 465 242 H 522 L 588 302 H 465 Z',
        circle(676, 352, 15),
        'M 122 340 H 144 V 366 H 122',
        'M 480 330 H 510',
        circle(130, 110, 48),
        cloud(560, 120, 0.9),
      ],
      f: [],
    },
    {
      id: 'house',
      name: 'House',
      d: [
        'M 6 500 H 794',
        rect(220, 290, 360, 210),
        'M 190 290 L 400 130 L 610 290 Z',
        'M 480 191 V 140 H 530 V 229',
        'M 360 500 V 402 Q 360 380 382 380 H 418 Q 440 380 440 402 V 500',
        rect(250, 330, 80, 70),
        'M 290 330 V 400 M 250 365 H 330',
        rect(470, 330, 80, 70),
        'M 510 330 V 400 M 470 365 H 550',
        circle(400, 225, 30),
        'M 360 500 L 322 594 M 440 500 L 478 594',
        circle(110, 100, 46),
        cloud(650, 110, 0.85),
        'M 80 500 V 420 C 40 400, 50 330, 100 330 C 150 330, 160 400, 120 420 V 500',
      ],
      f: [circle(426, 445, 6)],
    },
    {
      id: 'flower',
      name: 'Flower',
      d: (() => {
        const cx = 400;
        const cy = 205;
        const out = [circle(cx, cy, 58)];
        let petals = '';
        for (let k = 0; k < 6; k++) {
          const t = deg(k * 60 - 90);
          const p = (a, r) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
          petals += `M ${p(t - deg(30), 58)} C ${p(t - deg(40), 200)} ${p(t + deg(40), 200)} ${p(t + deg(30), 58)} `;
        }
        out.push(petals);
        out.push('M 390 330 V 470 M 410 330 V 470');
        out.push('M 390 430 C 340 380, 270 395, 250 420 C 290 455, 350 455, 390 440');
        out.push('M 410 395 C 460 345, 530 360, 550 385 C 510 420, 450 420, 410 405');
        out.push(rect(290, 470, 220, 36));
        out.push('M 306 506 L 330 584 H 470 L 494 506');
        out.push('M 372 228 Q 400 252 428 228');
        out.push(circle(120, 110, 40));
        out.push(cloud(660, 110, 0.8));
        return out;
      })(),
      f: [circle(380, 192, 7), circle(420, 192, 7)],
    },
    {
      id: 'fish',
      name: 'Fish',
      d: [
        'M 200 300 C 260 180, 480 170, 560 300 C 480 430, 260 420, 200 300 Z',
        'M 555 300 L 690 205 Q 655 300 690 395 Z',
        'M 330 211 Q 390 105 478 228',
        'M 478 372 Q 470 455 394 393',
        circle(262, 282, 22),
        'M 309 216 Q 284 300 309 384',
        'M 394 207 Q 422 300 394 393',
        'M 478 228 Q 502 300 478 372',
        circle(150, 205, 18),
        circle(118, 140, 26),
        circle(168, 78, 15),
        'M 6 522 Q 100 494 200 522 T 400 522 T 600 522 T 794 522',
        'M 720 545 C 698 470, 742 440, 720 400 C 704 370, 730 342, 742 330 C 762 362, 740 392, 756 422 C 772 452, 744 480, 760 545',
        'M 110 545 C 92 480, 132 450, 112 410 C 98 380, 122 360, 132 350 C 150 380, 132 410, 146 440 C 160 470, 136 500, 150 545',
      ],
      f: [circle(266, 282, 9)],
    },
    {
      id: 'rocket',
      name: 'Rocket',
      d: [
        'M 340 430 V 230 C 340 150, 370 100, 400 60 C 430 100, 460 150, 460 230 V 430 Z',
        'M 347 166 Q 400 186 453 166',
        circle(400, 245, 38),
        circle(400, 245, 25),
        'M 340 345 H 460',
        'M 340 330 L 268 410 V 462 L 340 430',
        'M 460 330 L 532 410 V 462 L 460 430',
        'M 362 430 L 350 466 H 450 L 438 430',
        'M 356 466 Q 362 522 400 578 Q 438 522 444 466',
        'M 378 466 Q 382 506 400 540 Q 418 506 422 466',
        circle(640, 170, 58),
        ellipse(640, 170, 102, 24),
        star(150, 130, 40),
        star(170, 440, 30),
        star(660, 450, 36),
        star(560, 330, 18),
      ],
      f: [],
    },
    {
      id: 'lantern',
      name: 'Lantern',
      d: [
        'M 400 6 V 70',
        circle(400, 88, 18),
        'M 330 170 Q 334 110 400 106 Q 466 110 470 170 Z',
        rect(315, 170, 170, 30),
        'M 315 200 L 290 300 L 320 430 H 480 L 510 300 L 485 200',
        'M 400 200 V 300',
        'M 290 300 H 510',
        'M 328 300 V 252 A 22 22 0 0 1 372 252 V 300',
        'M 428 300 V 252 A 22 22 0 0 1 472 252 V 300',
        'M 374 430 V 378 H 426 V 430',
        'M 400 366 C 380 346, 384 326, 400 310 C 416 326, 420 346, 400 366 Z',
        'M 320 430 L 336 466 H 464 L 480 430',
        'M 368 466 L 400 504 L 432 466',
        crescent(160, 170, 70),
        star(640, 130, 34),
        star(650, 400, 28),
        star(170, 440, 24),
        star(580, 260, 18),
      ],
      f: [],
    },
    {
      id: 'tree',
      name: 'Apple tree',
      d: [
        'M 6 500 H 794',
        'M 260 340 C 180 340, 165 250, 225 220 C 200 150, 270 110, 330 125 C 360 70, 450 70, 480 120 C 550 100, 620 160, 580 225 C 640 260, 610 345, 540 340 C 510 375, 440 375, 420 345 C 390 375, 300 375, 260 340 Z',
        'M 370 335 C 375 400, 372 450, 360 500',
        'M 430 335 C 425 400, 428 450, 440 500',
        ellipse(400, 430, 12, 17),
        circle(298, 232, 27),
        circle(402, 168, 27),
        circle(502, 212, 27),
        circle(470, 298, 25),
        circle(330, 302, 24),
        'M 298 205 V 192 M 402 141 V 128 M 502 185 V 172',
        circle(230, 477, 23),
        circle(565, 479, 21),
        circle(690, 100, 45),
        cloud(140, 110, 0.75),
      ],
      f: [],
    },
    {
      id: 'butterfly',
      name: 'Butterfly',
      d: (() => {
        const left = [
          'M 385 250 C 300 120, 150 100, 130 180 C 115 250, 220 320, 380 320',
          'M 380 340 C 230 340, 170 420, 220 470 C 260 510, 340 470, 385 400',
          circle(230, 192, 32),
          circle(300, 262, 20),
          circle(262, 422, 24),
        ];
        const mirror = (d) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (m, x, y) => `${800 - Number(x)} ${y}`);
        // Circles are written with arcs whose x is a radius: mirror by centre instead.
        const right = [
          mirror(left[0]),
          mirror(left[1]),
          circle(570, 192, 32),
          circle(500, 262, 20),
          circle(538, 422, 24),
        ];
        return [
          ellipse(400, 330, 22, 120),
          circle(400, 185, 28),
          'M 390 160 Q 360 100 330 82',
          'M 410 160 Q 440 100 470 82',
          ...left,
          ...right,
          'M 390 196 Q 400 204 410 196',
          'M 6 560 Q 200 530 400 560 T 794 555',
        ];
      })(),
      f: [circle(330, 80, 9), circle(470, 80, 9), circle(391, 182, 4), circle(409, 182, 4)],
    },
    {
      id: 'hedgehog',
      name: 'Hedgehog',
      d: [
        'M 6 500 H 794',
        `${spikes(400, 400, 170, 150, deg(190), deg(30), 9)} Q 610 330 650 405 Q 620 442 540 455 Q 400 480 232.6 426 Z`,
        'M 547.2 325 Q 500 390 540 455',
        'M 298 444 Q 295 490 322 494 Q 348 494 346 454',
        'M 439 463 Q 438 500 462 500 Q 486 500 483 462',
        'M 596 432 Q 612 440 628 430',
        circle(690, 470, 30),
        'M 690 440 V 424',
        'M 690 430 C 700 410, 720 408, 730 414 C 722 428, 704 432, 690 430 Z',
        'M 70 440 Q 120 360 180 440 Z',
        'M 108 440 V 500 M 142 440 V 500',
        circle(150, 100, 44),
        cloud(560, 110, 0.85),
      ],
      f: [circle(588, 378, 8), circle(650, 404, 11)],
    },
    {
      id: 'sun',
      name: 'Sunny day',
      d: [
        circle(290, 250, 100),
        ...sunRays(290, 250, 116, 186, 10, deg(9)),
        'M 250 290 Q 290 322 330 290',
        cloud(600, 150, 1.05),
        cloud(640, 370, 0.85),
        'M 6 526 Q 200 456 420 526 Q 620 476 794 516',
        'M 560 260 Q 575 248 590 260 Q 605 248 620 260',
      ],
      f: [ellipse(255, 228, 9, 14), ellipse(325, 228, 9, 14)],
    },
  ];

  const COLORS = [
    '#e63946', // red
    '#f4842a', // orange
    '#ffd23f', // yellow
    '#8ac926', // light green
    '#23964a', // green
    '#4cc9f0', // sky
    '#2f6fdc', // blue
    '#8e5bd8', // purple
    '#f78fb3', // pink
    '#f6d2b0', // light skin
    '#c98e62', // tan skin
    '#7a4a2a', // brown
  ];
  const WALL_ALPHA = 70;
  const RIM = 3; // pixels of a line's soft edge handed to the shape inside
  const UNDO_MAX = 40;
  const SAVE_MS = 900;

  const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const pack = ([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const shade = (h, k) => `rgb(${hexRgb(h).map((v) => Math.round(v * k)).join(', ')})`;

  /** Draws a picture's lines in the page's units scaled by `s`. */
  function drawLines(g, pic, s, lw = LW) {
    g.save();
    g.scale(s, s);
    g.lineWidth = lw;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = '#1b1a1f';
    g.fillStyle = '#1b1a1f';
    g.beginPath();
    g.roundRect(6, 6, 788, 588, 22);
    g.stroke();
    for (const d of pic.d) g.stroke(new Path2D(d));
    for (const d of pic.f) g.fill(new Path2D(d));
    g.restore();
  }

  /**
   * Splits the page into regions. Returns { owner, order, start, box, count }:
   * owner[p] is the region of pixel p (0 = inside a line), and the pixels of
   * region r are order[start[r] .. start[r + 1]).
   */
  function analyse(alpha, w, h) {
    const n = w * h;
    const wall = new Uint8Array(n);
    for (let p = 0, i = 3; p < n; p++, i += 4) wall[p] = alpha[i] > WALL_ALPHA ? 1 : 0;
    const owner = new Int32Array(n);
    let stack = new Int32Array(Math.max(1024, w * 8));
    let id = 0;
    const sizes = [0];
    for (let p0 = 0; p0 < n; p0++) {
      if (wall[p0] || owner[p0]) continue;
      id++;
      let size = 0;
      let sp = 0;
      stack[sp++] = p0;
      while (sp) {
        const q = stack[--sp];
        if (owner[q]) continue;
        const y = (q / w) | 0;
        const row = y * w;
        let x = q - row;
        while (x > 0 && !wall[row + x - 1] && !owner[row + x - 1]) x--;
        let up = false;
        let down = false;
        while (x < w && !wall[row + x] && !owner[row + x]) {
          owner[row + x] = id;
          size++;
          if (sp + 2 >= stack.length) {
            const bigger = new Int32Array(stack.length * 2);
            bigger.set(stack);
            stack = bigger;
          }
          if (y > 0) {
            const a = row - w + x;
            const open = !wall[a] && !owner[a];
            if (open && !up) stack[sp++] = a;
            up = open;
          }
          if (y < h - 1) {
            const b = row + w + x;
            const open = !wall[b] && !owner[b];
            if (open && !down) stack[sp++] = b;
            down = open;
          }
          x++;
        }
      }
      sizes.push(size);
    }
    // Specks (gaps where two lines nearly meet) become part of the line.
    for (let p = 0; p < n; p++) if (owner[p] && sizes[owner[p]] < 24) owner[p] = 0;

    // Hand each line's soft rim to the nearest region, a pixel ring at a time.
    let front = new Int32Array(n);
    let next = new Int32Array(n);
    let fn = 0;
    for (let p = 0; p < n; p++) {
      if (!owner[p]) continue;
      const x = p % w;
      if ((x > 0 && !owner[p - 1]) || (x < w - 1 && !owner[p + 1]) || (p >= w && !owner[p - w]) || (p < n - w && !owner[p + w])) front[fn++] = p;
    }
    for (let ring = 0; ring < RIM; ring++) {
      let nn = 0;
      for (let k = 0; k < fn; k++) {
        const p = front[k];
        const o = owner[p];
        const x = p % w;
        if (x > 0 && !owner[p - 1]) (owner[p - 1] = o), (next[nn++] = p - 1);
        if (x < w - 1 && !owner[p + 1]) (owner[p + 1] = o), (next[nn++] = p + 1);
        if (p >= w && !owner[p - w]) (owner[p - w] = o), (next[nn++] = p - w);
        if (p < n - w && !owner[p + w]) (owner[p + w] = o), (next[nn++] = p + w);
      }
      [front, next] = [next, front];
      fn = nn;
    }

    // Pixel lists per region (a counting sort), and bounding boxes.
    const count = id;
    const start = new Int32Array(count + 2);
    for (let p = 0; p < n; p++) start[owner[p] + 1]++;
    for (let r = 1; r <= count + 1; r++) start[r] += start[r - 1];
    const fillAt = start.slice();
    const order = new Int32Array(n);
    const box = new Int32Array((count + 1) * 4);
    for (let r = 0; r <= count; r++) {
      box[r * 4] = w;
      box[r * 4 + 1] = h;
      box[r * 4 + 2] = -1;
      box[r * 4 + 3] = -1;
    }
    for (let p = 0; p < n; p++) {
      const r = owner[p];
      order[fillAt[r]++] = p;
      if (!r) continue;
      const x = p % w;
      const y = (p / w) | 0;
      const b = r * 4;
      if (x < box[b]) box[b] = x;
      if (y < box[b + 1]) box[b + 1] = y;
      if (x > box[b + 2]) box[b + 2] = x;
      if (y > box[b + 3]) box[b + 3] = y;
    }
    return { owner, order, start, box, count };
  }

  const ICONS = {
    clear:
      '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9.5 7V4.8h5V7"/><path d="M6.5 7l1 12.2h9l1-12.2"/><path d="M10.3 10.5v5.5M13.7 10.5v5.5"/></svg>',
    pictures:
      '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>',
    undo: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7H4.5V2.5"/><path d="M4.8 7A8 8 0 1 1 6 17.5"/></svg>',
    fill: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M10 3.5l8 8-6.5 6.5a2 2 0 0 1-2.8 0L3.5 12.8a2 2 0 0 1 0-2.8z"/><path d="M4 11.5h13"/><path d="M20 15.5c1 1.6 1.6 2.7 1.6 3.5a1.6 1.6 0 0 1-3.2 0c0-.8.6-1.9 1.6-3.5z" fill="currentColor"/></svg>',
    crayon:
      '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M16.5 3.5l4 4L9 19l-5.5 1.5L5 15z"/><path d="M13.5 6.5l4 4"/><path d="M5 15l4 4"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  NNApps.register({
    id: 'coloring',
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
      let colorIdx = Math.max(0, Math.min(COLORS.length - 1, Math.floor(Number(prefs.color) || 0)));
      let mode = prefs.mode === 'crayon' ? 'crayon' : 'fill';
      let picIdx = Math.max(0, PICTURES.findIndex((p) => p.id === prefs.picture));
      const savePrefs = () => store.set('prefs', { color: colorIdx, mode, picture: PICTURES[picIdx].id });

      // ------------------------------------------------------------- dom --

      const root = document.createElement('div');
      root.style.cssText =
        `position:relative;width:100%;height:100%;overflow:hidden;background:${palette.sky};font-family:${palette.font};color:${palette.ink};` +
        'user-select:none;-webkit-user-select:none;touch-action:none;';
      el.appendChild(root);
      on(root, 'contextmenu', (e) => e.preventDefault());

      const pageEl = document.createElement('div');
      pageEl.style.cssText = 'position:absolute;background:#fffdf8;border-radius:16px;overflow:hidden;';
      root.appendChild(pageEl);
      const layer = (z) => {
        const c = document.createElement('canvas');
        c.style.cssText = `position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:${z};`;
        pageEl.appendChild(c);
        return c;
      };
      const fillCanvas = layer(1);
      const crayonCanvas = layer(2);
      const lineCanvas = layer(5);
      const fxCanvas = layer(6);
      const fillG = fillCanvas.getContext('2d');
      const crayonG = crayonCanvas.getContext('2d', { willReadFrequently: true }); // read back for undo
      const lineG = lineCanvas.getContext('2d', { willReadFrequently: true });
      const fxG = fxCanvas.getContext('2d');

      const roundBtn = (parent, html, size = 64) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = html;
        b.style.cssText =
          `position:absolute;width:${size}px;height:${size}px;border-radius:50%;border:0;padding:0;display:flex;align-items:center;justify-content:center;` +
          `background:${palette.faint};color:${palette.ink};cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent;` +
          'transition:background .2s ease, color .2s ease, transform .12s ease;';
        parent.appendChild(b);
        return b;
      };
      const picturesBtn = roundBtn(root, ICONS.pictures);
      const undoBtn = roundBtn(root, ICONS.undo);
      const fillBtn = roundBtn(root, ICONS.fill);
      const crayonBtn = roundBtn(root, ICONS.crayon);
      const clearBtn = roundBtn(root, ICONS.clear);

      const pots = COLORS.map((c, n) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.style.cssText =
          'position:absolute;width:64px;height:64px;border:0;padding:0;background:transparent;cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent;';
        const pot = document.createElement('span');
        pot.style.cssText =
          `position:absolute;left:5px;top:5px;width:54px;height:54px;border-radius:50%;background:${c};box-sizing:border-box;border:3px solid ${shade(c, 0.72)};` +
          'transition:transform .15s ease, box-shadow .15s ease;';
        b.appendChild(pot);
        root.appendChild(b);
        on(b, 'pointerdown', (e) => {
          e.preventDefault();
          colorIdx = n;
          savePrefs();
          sound.tone({ freq: sound.penta(n, 64), dur: 0.16, vol: 0.09, type: 'triangle', echo: 0.08 });
          paintTools();
        });
        return { b, pot };
      });

      function paintTools() {
        pots.forEach(({ pot }, n) => {
          const sel = n === colorIdx;
          pot.style.transform = sel ? 'scale(1.1)' : 'scale(1)';
          pot.style.boxShadow = sel ? `0 0 0 3px ${palette.sky}, 0 0 0 6px ${palette.white}` : 'none';
        });
        for (const [b, m] of [
          [fillBtn, 'fill'],
          [crayonBtn, 'crayon'],
        ]) {
          const sel = mode === m;
          b.style.background = sel ? palette.gold : palette.faint;
          b.style.color = sel ? palette.sky : palette.ink;
        }
        undoBtn.style.opacity = undo.length ? '1' : '.4';
      }

      // ---------------------------------------------------------- layout --

      let W = 0;
      let H = 0;
      let dpr = 1;
      let PW = 0; // page size in device pixels
      let PH = 0;
      let pageBox = { x: 0, y: 0, w: 0, h: 0, s: 1 }; // CSS px; s = CSS px per page unit

      function layout() {
        W = root.clientWidth;
        H = root.clientHeight;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        const left = 92;
        const right = 156;
        const s = Math.min((W - left - right) / 800, (H - 20) / 600);
        const w = Math.round(800 * s);
        const h = Math.round(600 * s);
        const x = Math.round(left + (W - left - right - w) / 2);
        const y = Math.round((H - h) / 2);
        pageBox = { x, y, w, h, s };
        Object.assign(pageEl.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
        PW = Math.round(w * dpr);
        PH = Math.round(h * dpr);
        for (const c of [fillCanvas, crayonCanvas, lineCanvas, fxCanvas]) {
          c.width = PW;
          c.height = PH;
        }
        for (const l of strokePool) {
          l.canvas.width = PW;
          l.canvas.height = PH;
        }
        // Tools on the left, below the launcher's back button.
        const tx = Math.round((left - 64) / 2);
        [picturesBtn, undoBtn, fillBtn, crayonBtn, clearBtn].forEach((b, n) => {
          b.style.left = `${tx}px`;
          b.style.top = `${92 + n * 78 + (n >= 2 ? 22 : 0) + (n >= 4 ? 22 : 0)}px`;
        });
        // Pots on the right, two columns, below the launcher's buttons.
        const px = W - right + 10;
        pots.forEach(({ b }, n) => {
          b.style.left = `${px + (n % 2) * 70}px`;
          b.style.top = `${88 + Math.floor(n / 2) * 72}px`;
        });
      }

      // ---------------------------------------------------- picture state --

      let pic = null; // { owner, order, start, box, count }
      let img = null; // fill layer pixels
      let px32 = null;
      let regionColor = null; // Uint32 colour per region (0 = none)
      let seeds = new Map(); // region -> [x, y, colourIdx] in page units
      let undo = [];
      let dirty = false;
      let saveTimer = 0;

      const keyOf = (i) => `pic-${PICTURES[i].id}`;
      const thumbKey = (i) => `thumb-${PICTURES[i].id}`;

      function regionAt(x, y) {
        const ix = Math.max(0, Math.min(PW - 1, Math.round(x)));
        const iy = Math.max(0, Math.min(PH - 1, Math.round(y)));
        const o = pic.owner[iy * PW + ix];
        if (o) return o;
        // Inside a black line: take the nearest shape.
        for (let r = 1; r <= 10 * dpr; r++) {
          for (let a = 0; a < 16; a++) {
            const qx = Math.round(ix + r * Math.cos((a / 16) * Math.PI * 2));
            const qy = Math.round(iy + r * Math.sin((a / 16) * Math.PI * 2));
            if (qx < 0 || qy < 0 || qx >= PW || qy >= PH) continue;
            const q = pic.owner[qy * PW + qx];
            if (q) return q;
          }
        }
        return 0;
      }

      function paintRegion(r, color) {
        const { order, start } = pic;
        for (let k = start[r], end = start[r + 1]; k < end; k++) px32[order[k]] = color;
        regionColor[r] = color;
      }
      function flush(r) {
        const b = pic.box;
        const x = b[r * 4];
        const y = b[r * 4 + 1];
        fillG.putImageData(img, 0, 0, x, y, b[r * 4 + 2] - x + 1, b[r * 4 + 3] - y + 1);
      }

      function openPicture(i, { animate = true } = {}) {
        finishReveal();
        settleStrokes(true);
        picIdx = i;
        savePrefs();
        const p = PICTURES[i];
        lineG.setTransform(1, 0, 0, 1, 0, 0);
        lineG.clearRect(0, 0, PW, PH);
        drawLines(lineG, p, PW / 800);
        pic = analyse(lineG.getImageData(0, 0, PW, PH).data, PW, PH);
        img = new ImageData(PW, PH);
        px32 = new Uint32Array(img.data.buffer);
        regionColor = new Uint32Array(pic.count + 1);
        seeds = new Map();
        undo = [];
        crayonG.setTransform(1, 0, 0, 1, 0, 0);
        crayonG.clearRect(0, 0, PW, PH);
        const saved = store.get(keyOf(i), null);
        if (saved && Array.isArray(saved.fills)) {
          const k = PW / 800;
          for (const f of saved.fills) {
            if (!Array.isArray(f) || f.length < 3) continue;
            const [x, y, ci] = f;
            const c = COLORS[ci];
            if (!c) continue;
            const r = regionAt(x * k, y * k);
            if (!r) continue;
            paintRegion(r, pack(hexRgb(c)));
            seeds.set(r, [x, y, ci]);
          }
        }
        fillG.putImageData(img, 0, 0);
        if (saved && typeof saved.crayon === 'string' && saved.crayon.startsWith('data:image/')) {
          const im = new Image();
          const want = i;
          im.onload = () => {
            if (disposed || picIdx !== want) return;
            crayonG.save();
            crayonG.globalCompositeOperation = 'destination-over';
            crayonG.drawImage(im, 0, 0, PW, PH);
            crayonG.restore();
          };
          im.src = saved.crayon;
        }
        dirty = false;
        hasCrayon = !!(saved && saved.crayon);
        paintTools();
        if (animate) pageEl.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
      }

      // ------------------------------------------------------------ saving --

      let hasCrayon = false;
      function scheduleSave() {
        dirty = true;
        if (saveTimer) cancel(saveTimer);
        saveTimer = later(save, SAVE_MS);
      }
      function save() {
        if (saveTimer) cancel(saveTimer);
        saveTimer = 0;
        if (!dirty || !pic) return;
        dirty = false;
        const fills = [...seeds.values()];
        let crayon = null;
        if (hasCrayon) {
          try {
            crayon = crayonCanvas.toDataURL('image/png');
            if (crayon.length > 700_000) crayon = crayonCanvas.toDataURL('image/webp', 0.8);
            if (crayon.length > 700_000) crayon = null;
          } catch {
            crayon = null;
          }
        }
        store.set(keyOf(picIdx), fills.length || crayon ? { fills, crayon } : null);
        // A small picture for the picker.
        try {
          const t = document.createElement('canvas');
          t.width = 240;
          t.height = 180;
          const g = t.getContext('2d');
          g.fillStyle = '#fffdf8';
          g.fillRect(0, 0, 240, 180);
          g.drawImage(fillCanvas, 0, 0, 240, 180);
          g.drawImage(crayonCanvas, 0, 0, 240, 180);
          g.drawImage(lineCanvas, 0, 0, 240, 180);
          store.set(thumbKey(picIdx), fills.length || crayon ? t.toDataURL('image/webp', 0.85) : null);
        } catch {
          /* no thumbnail */
        }
      }

      // ------------------------------------------------- fill and sparkle --

      let reveal = null; // { r, canvas, x, y, cx, cy, max, t0 }
      const sparks = [];
      let raf = 0;
      let last = 0;

      function finishReveal() {
        if (!reveal) return;
        flush(reveal.r);
        reveal = null;
      }

      function fillAt(x, y) {
        const r = regionAt(x, y);
        if (!r) return;
        const color = pack(hexRgb(COLORS[colorIdx]));
        burst(x, y);
        sparkle();
        if (regionColor[r] === color) return;
        finishReveal();
        undo.push({ kind: 'fill', r, prev: regionColor[r], seed: seeds.get(r) || null });
        if (undo.length > UNDO_MAX) undo.shift();
        paintRegion(r, color);
        seeds.set(r, [Math.round(x / (PW / 800)), Math.round(y / (PW / 800)), colorIdx]);
        // The new colour spreads from the finger in a quick circle.
        const b = pic.box;
        const bx = b[r * 4];
        const by = b[r * 4 + 1];
        const bw = b[r * 4 + 2] - bx + 1;
        const bh = b[r * 4 + 3] - by + 1;
        const part = new ImageData(bw, bh);
        const pp = new Uint32Array(part.data.buffer);
        const { order, start } = pic;
        for (let k = start[r], end = start[r + 1]; k < end; k++) {
          const p = order[k];
          const py = (p / PW) | 0;
          pp[(py - by) * bw + (p - py * PW - bx)] = color;
        }
        const c = document.createElement('canvas');
        c.width = bw;
        c.height = bh;
        c.getContext('2d').putImageData(part, 0, 0);
        const far = Math.max(Math.hypot(x - bx, y - by), Math.hypot(x - bx - bw, y - by), Math.hypot(x - bx, y - by - bh), Math.hypot(x - bx - bw, y - by - bh));
        reveal = { r, canvas: c, bx, by, cx: x, cy: y, max: far + 2, t0: performance.now() };
        paintTools();
        scheduleSave();
        wake();
      }

      function burst(x, y) {
        const k = dpr;
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + Math.random() * 0.5;
          const v = (90 + Math.random() * 90) * k;
          sparks.push({
            x,
            y,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v,
            age: 0,
            life: 0.45 + Math.random() * 0.2,
            size: (7 + Math.random() * 6) * k,
            spin: (Math.random() - 0.5) * 8,
            color: i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#ffd23f' : COLORS[colorIdx],
          });
        }
        if (sparks.length > 60) sparks.splice(0, sparks.length - 60);
      }

      function sparkle() {
        const base = 76 + (colorIdx % 5);
        sound.tone({ freq: 330, glide: 560, dur: 0.12, vol: 0.06, type: 'sine', echo: 0 });
        sound.arp([0, 2, 4], { root: base, gap: 0.05, vol: 0.07, dur: 0.45, when: 0.04 });
      }

      /** A flat four-point twinkle. */
      function twinkle(g, x, y, s, rot) {
        g.save();
        g.translate(x, y);
        g.rotate(rot);
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 ? s * 0.28 : s;
          const a = (i * Math.PI) / 4;
          g.lineTo(r * Math.cos(a), r * Math.sin(a));
        }
        g.closePath();
        g.fill();
        g.restore();
      }

      function frame(now) {
        raf = 0;
        const dt = Math.min(0.05, (now - last) / 1000 || 0);
        last = now;
        let more = false;
        if (reveal) {
          const t = Math.min(1, (now - reveal.t0) / 280);
          const e = 1 - (1 - t) ** 3;
          fillG.save();
          fillG.beginPath();
          fillG.arc(reveal.cx, reveal.cy, Math.max(1, reveal.max * e), 0, Math.PI * 2);
          fillG.clip();
          fillG.drawImage(reveal.canvas, reveal.bx, reveal.by);
          fillG.restore();
          if (t >= 1) finishReveal();
          else more = true;
        }
        fxG.setTransform(1, 0, 0, 1, 0, 0);
        fxG.clearRect(0, 0, PW, PH);
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          s.age += dt;
          if (s.age >= s.life) {
            sparks.splice(i, 1);
            continue;
          }
          const k = s.age / s.life;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.vx *= 0.9;
          s.vy *= 0.9;
          fxG.globalAlpha = 1 - k * k;
          fxG.fillStyle = s.color;
          twinkle(fxG, s.x, s.y, s.size * (1 - k * 0.5), s.spin * s.age);
        }
        fxG.globalAlpha = 1;
        if (sparks.length) more = true;
        if (more) raf = requestAnimationFrame(frame);
      }
      function wake() {
        if (raf) return;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }

      // ------------------------------------------------------------ crayon --

      const CRAYON_W = 16;
      const CRAYON_ALPHA = 0.9;
      const strokePool = [];
      const strokes = new Map(); // pointerId -> stroke
      let grain = null;

      /** Paper grain: a fixed noise tile, so crayon looks waxy, not digital. */
      function grainPattern(g) {
        if (!grain) {
          const t = document.createElement('canvas');
          t.width = 96;
          t.height = 96;
          const tg = t.getContext('2d');
          const id = tg.createImageData(96, 96);
          for (let i = 0; i < 96 * 96; i++) {
            const v = Math.random();
            id.data[i * 4 + 3] = v < 0.16 ? 60 + v * 500 : 255;
          }
          tg.putImageData(id, 0, 0);
          grain = t;
        }
        return g.createPattern(grain, 'repeat');
      }

      function takeLayer() {
        let l = strokePool.find((s) => !s.busy);
        if (!l) {
          if (strokePool.length >= 5) return null;
          const canvas = document.createElement('canvas');
          canvas.width = PW;
          canvas.height = PH;
          canvas.style.cssText = `position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3;opacity:${CRAYON_ALPHA};`;
          pageEl.appendChild(canvas);
          l = { canvas, g: canvas.getContext('2d'), busy: false };
          strokePool.push(l);
        }
        l.busy = true;
        return l;
      }

      function regionMask(r) {
        const b = pic.box;
        const bx = b[r * 4];
        const by = b[r * 4 + 1];
        const bw = b[r * 4 + 2] - bx + 1;
        const bh = b[r * 4 + 3] - by + 1;
        const m = new ImageData(bw, bh);
        const mp = new Uint32Array(m.data.buffer);
        const { order, start } = pic;
        for (let k = start[r], end = start[r + 1]; k < end; k++) {
          const p = order[k];
          const py = (p / PW) | 0;
          mp[(py - by) * bw + (p - py * PW - bx)] = 0xff000000;
        }
        const c = document.createElement('canvas');
        c.width = bw;
        c.height = bh;
        c.getContext('2d').putImageData(m, 0, 0);
        return { canvas: c, bx, by };
      }

      function crayonSegment(s, ax, ay, cx, cy, bx, by, curve) {
        const g = s.layer.g;
        const w = CRAYON_W * dpr;
        g.strokeStyle = s.color;
        g.lineWidth = w;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(ax, ay);
        if (curve) g.quadraticCurveTo(cx, cy, bx, by);
        else g.lineTo(bx, by);
        g.stroke();
        // Keep it inside the shape it started in.
        const pad = w / 2 + 2;
        const x0 = Math.floor(Math.min(ax, bx, cx) - pad);
        const y0 = Math.floor(Math.min(ay, by, cy) - pad);
        const x1 = Math.ceil(Math.max(ax, bx, cx) + pad);
        const y1 = Math.ceil(Math.max(ay, by, cy) + pad);
        g.save();
        g.beginPath();
        g.rect(x0, y0, x1 - x0, y1 - y0);
        g.clip();
        g.globalCompositeOperation = 'destination-in';
        g.drawImage(s.mask.canvas, s.mask.bx, s.mask.by);
        g.restore();
        s.x0 = Math.min(s.x0, x0);
        s.y0 = Math.min(s.y0, y0);
        s.x1 = Math.max(s.x1, x1);
        s.y1 = Math.max(s.y1, y1);
      }

      function commitCrayon(s) {
        if (!s.layer) return;
        const l = s.layer;
        s.layer = null;
        const x = Math.max(0, s.x0);
        const y = Math.max(0, s.y0);
        const w = Math.min(PW, s.x1) - x;
        const h = Math.min(PH, s.y1) - y;
        if (w > 0 && h > 0 && !s.dead) {
          // Grain the stroke, then lay it down at the crayon's opacity.
          l.g.save();
          l.g.beginPath();
          l.g.rect(x, y, w, h);
          l.g.clip();
          l.g.globalCompositeOperation = 'destination-in';
          l.g.fillStyle = grainPattern(l.g);
          l.g.fillRect(x, y, w, h);
          l.g.restore();
          const before = crayonG.getImageData(x, y, w, h);
          undo.push({ kind: 'crayon', x, y, data: before });
          if (undo.length > UNDO_MAX) undo.shift();
          crayonG.save();
          crayonG.globalAlpha = CRAYON_ALPHA;
          crayonG.drawImage(l.canvas, x, y, w, h, x, y, w, h);
          crayonG.restore();
          hasCrayon = true;
          scheduleSave();
          paintTools();
        }
        l.g.clearRect(0, 0, PW, PH);
        l.busy = false;
      }

      function settleStrokes(drop) {
        for (const s of strokes.values()) {
          if (drop) s.dead = true;
          commitCrayon(s);
          s.dead = true;
        }
        strokes.clear();
        scrub.idle();
      }

      // A soft waxy scratch while the crayon moves.
      let noiseBuf = null;
      const scrub = (() => {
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
          filter.frequency.value = 2200;
          filter.Q.value = 1.2;
          const gain = a.createGain();
          gain.gain.value = 0;
          src.connect(filter);
          filter.connect(gain);
          gain.connect(sound.output());
          src.start(0, Math.random() * 0.8);
          n = { src, filter, gain };
        };
        const move = (speed) => {
          if (!n) return;
          const t = sound.context().currentTime;
          const k = Math.min(1, speed / 1400);
          n.gain.gain.cancelScheduledValues(t);
          n.gain.gain.setTargetAtTime(0.012 + k * 0.07, t, 0.03);
          n.gain.gain.setTargetAtTime(0, t + 0.08, 0.08);
          n.filter.frequency.setTargetAtTime(1600 + k * 2400, t, 0.04);
        };
        const stop = () => {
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
          if (!stopTimer) stopTimer = later(stop, 800);
        };
        return { start, move, idle, stop };
      })();

      // ---------------------------------------------------------- fingers --

      const pagePoint = (e) => {
        const r = pageEl.getBoundingClientRect();
        return [((e.clientX - r.left) / r.width) * PW, ((e.clientY - r.top) / r.height) * PH];
      };

      on(pageEl, 'pointerdown', (e) => {
        e.preventDefault();
        if (!pic || pickerOpen) return;
        const [x, y] = pagePoint(e);
        if (mode === 'fill') {
          fillAt(x, y);
          return;
        }
        const r = regionAt(x, y);
        if (!r) return;
        const layerFor = takeLayer();
        if (!layerFor) return;
        try {
          pageEl.setPointerCapture(e.pointerId);
        } catch {
          /* fine without */
        }
        const s = {
          layer: layerFor,
          mask: regionMask(r),
          color: COLORS[colorIdx],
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
        crayonSegment(s, x, y, x, y, x + 0.01, y, false);
        scrub.start();
      });
      on(pageEl, 'pointermove', (e) => {
        const s = strokes.get(e.pointerId);
        if (!s || s.dead) return;
        const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
        for (const ev of list.length ? list : [e]) {
          const [x, y] = pagePoint(ev);
          const dist = Math.hypot(x - s.px, y - s.py);
          if (dist < 1.5) continue;
          const mx = (s.px + x) / 2;
          const my = (s.py + y) / 2;
          crayonSegment(s, s.mx, s.my, s.px, s.py, mx, my, true);
          const dt = Math.max(4, ev.timeStamp - s.t);
          s.speed = s.speed * 0.6 + ((dist / dpr / dt) * 1000) * 0.4;
          s.t = ev.timeStamp;
          s.mx = mx;
          s.my = my;
          s.px = x;
          s.py = y;
        }
        scrub.move(s.speed);
      });
      const end = (e) => {
        const s = strokes.get(e.pointerId);
        if (!s) return;
        strokes.delete(e.pointerId);
        if (!s.dead) crayonSegment(s, s.mx, s.my, 0, 0, s.px, s.py, false);
        commitCrayon(s);
        if (!strokes.size) scrub.idle();
      };
      on(pageEl, 'pointerup', end);
      on(pageEl, 'pointercancel', end);
      on(pageEl, 'lostpointercapture', end);

      // ------------------------------------------------------------- tools --

      on(undoBtn, 'pointerdown', (e) => {
        e.preventDefault();
        const u = undo.pop();
        if (!u) return;
        finishReveal();
        if (u.kind === 'fill') {
          paintRegion(u.r, u.prev);
          if (u.seed) seeds.set(u.r, u.seed);
          else seeds.delete(u.r);
          flush(u.r);
        } else {
          crayonG.putImageData(u.data, u.x, u.y);
        }
        sound.tone({ freq: 520, glide: 390, dur: 0.16, vol: 0.07, type: 'triangle', echo: 0.05 });
        scheduleSave();
        paintTools();
      });
      const setMode = (m) => (e) => {
        e.preventDefault();
        if (mode === m) return;
        mode = m;
        savePrefs();
        sound.ui.tap();
        paintTools();
      };
      on(fillBtn, 'pointerdown', setMode('fill'));
      on(crayonBtn, 'pointerdown', setMode('crayon'));

      // Očisti (clear): the first tap turns the button red for 3 s, a second
      // tap then starts the picture over, so a stray touch never wipes it.
      let clearArmed = 0;
      const paintClear = () => {
        clearBtn.style.background = clearArmed ? '#e0533d' : palette.faint;
        clearBtn.style.color = clearArmed ? '#ffffff' : palette.ink;
      };
      on(clearBtn, 'pointerdown', (e) => {
        e.preventDefault();
        if (!clearArmed) {
          clearArmed = later(() => {
            clearArmed = 0;
            paintClear();
          }, 3000);
          sound.ui.tap();
          paintClear();
          return;
        }
        cancel(clearArmed);
        clearArmed = 0;
        if (saveTimer) cancel(saveTimer);
        saveTimer = 0;
        dirty = false;
        store.set(keyOf(picIdx), null);
        store.set(thumbKey(picIdx), null);
        openPicture(picIdx, { animate: false });
        sound.tone({ freq: 440, glide: 330, dur: 0.2, vol: 0.06, type: 'sine', echo: 0.04 });
        paintClear();
        paintTools();
      });

      // ------------------------------------------------------------ picker --

      let pickerOpen = false;
      let picker = null;
      function openPicker() {
        if (pickerOpen) return;
        settleStrokes(false);
        save();
        pickerOpen = true;
        sound.ui.tap();
        picker = document.createElement('div');
        picker.style.cssText = `position:absolute;inset:0;z-index:10;background:${palette.sky};`;
        const title = document.createElement('div');
        title.textContent = 'Pick a picture';
        title.style.cssText = `position:absolute;left:0;right:0;top:24px;text-align:center;font:600 28px ${palette.font};color:${palette.ink};letter-spacing:.01em;`;
        picker.appendChild(title);
        const close = roundBtn(picker, ICONS.close);
        close.style.left = `${Math.round(W / 2 + 190)}px`;
        close.style.top = '12px';
        on(close, 'pointerdown', (e) => {
          e.preventDefault();
          closePicker();
        });
        const cols = 4;
        const gap = 18;
        const rows = Math.ceil(PICTURES.length / cols);
        const LABEL = 28;
        const RGAP = 10;
        const top = 80;
        const th = Math.floor(Math.min(((W - 120 - gap * (cols - 1)) / cols) * 0.75, (H - top - 8 - rows * LABEL - (rows - 1) * RGAP) / rows));
        const tw = Math.round((th * 4) / 3);
        const gw = cols * tw + (cols - 1) * gap;
        PICTURES.forEach((p, n) => {
          const tile = document.createElement('button');
          tile.type = 'button';
          const x = Math.round((W - gw) / 2 + (n % cols) * (tw + gap));
          const y = Math.round(top + Math.floor(n / cols) * (th + LABEL + RGAP));
          tile.style.cssText =
            `position:absolute;left:${x}px;top:${y}px;width:${tw}px;height:${th + LABEL}px;padding:0;border:0;background:transparent;cursor:pointer;outline:none;` +
            `-webkit-tap-highlight-color:transparent;font:600 16px ${palette.font};color:${palette.dim};`;
          const card = document.createElement('canvas');
          card.width = Math.round(tw * dpr);
          card.height = Math.round(th * dpr);
          card.style.cssText =
            `display:block;width:${tw}px;height:${th}px;border-radius:10px;background:#fffdf8;box-sizing:border-box;` +
            `border:${n === picIdx ? `4px solid ${palette.gold}` : '4px solid transparent'};`;
          const g = card.getContext('2d');
          const thumb = store.get(thumbKey(n), null);
          if (typeof thumb === 'string' && thumb.startsWith('data:image/')) {
            const im = new Image();
            im.onload = () => {
              if (!disposed) g.drawImage(im, 0, 0, card.width, card.height);
            };
            im.src = thumb;
          } else {
            drawLines(g, p, card.width / 800, LW * 1.4);
          }
          tile.appendChild(card);
          const label = document.createElement('div');
          label.textContent = p.name;
          label.style.cssText = `margin-top:4px;text-align:center;color:${n === picIdx ? palette.gold : palette.dim};`;
          tile.appendChild(label);
          on(tile, 'pointerdown', (e) => {
            e.preventDefault();
            closePicker(n);
          });
          picker.appendChild(tile);
        });
        root.appendChild(picker);
        picker.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
      }
      function closePicker(n) {
        if (!pickerOpen) return;
        pickerOpen = false;
        picker.remove();
        picker = null;
        if (typeof n === 'number' && n !== picIdx) {
          sound.arp([0, 2, 4, 7], { root: 67, gap: 0.06, vol: 0.1, dur: 0.6 });
          openPicture(n);
        } else sound.ui.tap();
      }
      on(picturesBtn, 'pointerdown', (e) => {
        e.preventDefault();
        openPicker();
      });

      // ----------------------------------------------------------- startup --

      let sized = false;
      const observer = new ResizeObserver(() => {
        const w = root.clientWidth;
        const h = root.clientHeight;
        if (!w || !h || (sized && w === W && h === H)) return;
        if (sized) {
          settleStrokes(false);
          save();
        }
        sized = true;
        layout();
        openPicture(picIdx, { animate: false });
      });
      observer.observe(root);

      return () => {
        if (!disposed) {
          settleStrokes(false);
          finishReveal();
          save();
        }
        disposed = true;
        ac.abort();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        scrub.stop();
        observer.disconnect();
        root.remove();
        ctx.setBusy(false);
      };
    },
  });
})();

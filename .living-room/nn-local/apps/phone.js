/*
 * Poveži telefon: a big QR code for the phone link (pi-local/phone), the
 * plain address (and the Pi's .local name when it answers) and the PIN.
 * Phones on the home Wi-Fi scan it and pair. In Bosnian, like the TV.
 *
 * The QR encoder lives here (byte mode, error correction M, versions 1-6,
 * up to 106 bytes) and is shared as NNApps def.qr, so Family photos can
 * show the same code when it has nothing to show yet.
 */
(() => {
  'use strict';

  // ------------------------------------------------------------ QR code --

  const QR = (() => {
    // version: [EC codewords per block, blocks, data codewords per block], level M.
    const BLOCKS = { 1: [10, 1, 16], 2: [16, 1, 28], 3: [26, 1, 44], 4: [18, 2, 32], 5: [24, 2, 43], 6: [16, 4, 27] };
    // The one alignment pattern of versions 2-6 sits at (n, n).
    const ALIGN = { 1: 0, 2: 18, 3: 22, 4: 26, 5: 30, 6: 34 };

    // GF(256) with the QR polynomial x^8 + x^4 + x^3 + x^2 + 1.
    const EXP = new Uint8Array(512);
    const LOG = new Uint8Array(256);
    for (let i = 0, x = 1; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
    const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

    function generator(degree) {
      let poly = [1];
      for (let i = 0; i < degree; i++) {
        const next = new Array(poly.length + 1).fill(0);
        for (let j = 0; j < poly.length; j++) {
          next[j] ^= poly[j];
          next[j + 1] ^= mul(poly[j], EXP[i]);
        }
        poly = next;
      }
      return poly;
    }

    /** Reed-Solomon remainder: the error correction codewords for one block. */
    function ecc(data, degree) {
      const gen = generator(degree);
      const rem = new Array(degree).fill(0);
      for (const b of data) {
        const factor = b ^ rem.shift();
        rem.push(0);
        for (let i = 0; i < degree; i++) rem[i] ^= mul(gen[i + 1], factor);
      }
      return rem;
    }

    const capacity = (v) => Math.floor((BLOCKS[v][1] * BLOCKS[v][2] * 8 - 12) / 8);

    function codewords(bytes, version) {
      const [ecLen, blocks, perBlock] = BLOCKS[version];
      const total = blocks * perBlock;
      const bits = [];
      const put = (value, length) => {
        for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
      };
      put(0b0100, 4); // byte mode
      put(bytes.length, 8);
      for (const b of bytes) put(b, 8);
      put(0, Math.min(4, total * 8 - bits.length)); // terminator
      while (bits.length % 8) bits.push(0);
      const data = [];
      for (let i = 0; i < bits.length; i += 8) {
        let v = 0;
        for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
        data.push(v);
      }
      for (let pad = 0xec; data.length < total; pad ^= 0xec ^ 0x11) data.push(pad);
      const dataBlocks = [];
      const ecBlocks = [];
      for (let b = 0; b < blocks; b++) {
        const block = data.slice(b * perBlock, (b + 1) * perBlock);
        dataBlocks.push(block);
        ecBlocks.push(ecc(block, ecLen));
      }
      const out = [];
      for (let i = 0; i < perBlock; i++) for (const blk of dataBlocks) out.push(blk[i]);
      for (let i = 0; i < ecLen; i++) for (const blk of ecBlocks) out.push(blk[i]);
      return out;
    }

    const MASKS = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      (x, y) => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];

    /** Mask penalty, as the standard scores it (rules N1-N4). */
    function penalty(dark, size) {
      let score = 0;
      const addHistory = (run, history) => {
        if (history[0] === 0) run += size; // light border before the line
        history.pop();
        history.unshift(run);
      };
      const finderLike = (h) => {
        const n = h[1];
        const core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
        return (core && h[0] >= n * 4 && h[6] >= n ? 1 : 0) + (core && h[6] >= n * 4 && h[0] >= n ? 1 : 0);
      };
      const line = (at) => {
        let color = 0;
        let run = 0;
        const history = [0, 0, 0, 0, 0, 0, 0];
        for (let i = 0; i < size; i++) {
          const c = at(i);
          if (c === color) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score++;
          } else {
            addHistory(run, history);
            if (!color) score += finderLike(history) * 40;
            color = c;
            run = 1;
          }
        }
        if (color) {
          addHistory(run, history);
          run = 0;
        }
        addHistory(run + size, history); // light border after the line
        score += finderLike(history) * 40;
      };
      for (let y = 0; y < size; y++) line((x) => dark[y * size + x]);
      for (let x = 0; x < size; x++) line((y) => dark[y * size + x]);
      for (let y = 0; y < size - 1; y++) {
        for (let x = 0; x < size - 1; x++) {
          const c = dark[y * size + x];
          if (c === dark[y * size + x + 1] && c === dark[(y + 1) * size + x] && c === dark[(y + 1) * size + x + 1]) score += 3;
        }
      }
      let count = 0;
      for (const c of dark) count += c;
      const total = size * size;
      score += (Math.ceil(Math.abs(count * 20 - total * 10) / total) - 1) * 10;
      return score;
    }

    /**
     * Encodes text (UTF-8) as a QR code: { size, version, mask, get(x, y) }.
     * mask: 0-7, or leave it out for the one the standard's penalty prefers.
     */
    function encode(text, mask = -1) {
      const bytes = Array.from(new TextEncoder().encode(String(text)));
      let version = 1;
      while (version <= 6 && bytes.length > capacity(version)) version++;
      if (version > 6) throw new Error('too long for a QR code here');
      const size = version * 4 + 17;
      const dark = new Uint8Array(size * size);
      const fixed = new Uint8Array(size * size);
      const set = (x, y, on) => {
        dark[y * size + x] = on ? 1 : 0;
        fixed[y * size + x] = 1;
      };
      // Timing lines, then the finders and separators over their ends.
      for (let i = 0; i < size; i++) {
        set(6, i, i % 2 === 0);
        set(i, 6, i % 2 === 0);
      }
      for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const x = cx + dx;
            const y = cy + dy;
            if (x < 0 || y < 0 || x >= size || y >= size) continue;
            const d = Math.max(Math.abs(dx), Math.abs(dy));
            set(x, y, d !== 2 && d !== 4);
          }
        }
      }
      const a = ALIGN[version];
      if (a) {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) set(a + dx, a + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
      const format = (m) => {
        const data = m; // level M is 00
        let rem = data;
        for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
        const bits = ((data << 10) | rem) ^ 0x5412;
        const bit = (i) => (bits >>> i) & 1;
        for (let i = 0; i <= 5; i++) set(8, i, bit(i));
        set(8, 7, bit(6));
        set(8, 8, bit(7));
        set(7, 8, bit(8));
        for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
        for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
        for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
        set(8, size - 8, 1);
      };
      format(0); // reserves the format areas before the data goes in
      const words = codewords(bytes, version);
      let i = 0;
      for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let vert = 0; vert < size; vert++) {
          for (let j = 0; j < 2; j++) {
            const x = right - j;
            const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
            if (!fixed[y * size + x] && i < words.length * 8) {
              dark[y * size + x] = (words[i >>> 3] >>> (7 - (i & 7))) & 1;
              i++;
            }
          }
        }
      }
      const flip = (m) => {
        const fn = MASKS[m];
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) if (!fixed[y * size + x] && fn(x, y)) dark[y * size + x] ^= 1;
        }
      };
      if (mask < 0 || mask > 7) {
        let best = Infinity;
        for (let m = 0; m < 8; m++) {
          flip(m);
          format(m);
          const p = penalty(dark, size);
          if (p < best) {
            best = p;
            mask = m;
          }
          flip(m);
        }
      }
      flip(mask);
      format(mask);
      return { size, version, mask, get: (x, y) => dark[y * size + x] === 1 };
    }

    /** An SVG of the code, with the standard 4-module quiet zone. */
    function svg(text, { dark = '#070b1c', light = '#ffffff', margin = 4 } = {}) {
      const q = encode(text);
      const n = q.size + margin * 2;
      let d = '';
      for (let y = 0; y < q.size; y++) {
        for (let x = 0; x < q.size; x++) if (q.get(x, y)) d += `M${x + margin} ${y + margin}h1v1h-1z`;
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR kod"><rect width="${n}" height="${n}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
    }

    return { encode, svg };
  })();

  // -------------------------------------------------------------- app --

  const INFO = '/nn-phone/api/info';
  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';
  const WIFI = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 8.8a14 14 0 0 1 19 0M5.5 12.3a9.5 9.5 0 0 1 13 0M8.6 15.7a5 5 0 0 1 6.8 0"/><path d="M12 19.5h.01"/></svg>';

  const STYLE = `
.nnph { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 6vw; padding: 76px 5vw 28px;
  box-sizing: border-box; background: #070b1c; color: #f2f4fa; font: 400 20px/1.3 ${FONT}; user-select: none; -webkit-user-select: none; }
.nnph * { box-sizing: border-box; }
.nnph-code { flex: none; display: flex; flex-direction: column; align-items: center; gap: 16px; }
.nnph-qr { width: min(400px, 68vh); height: min(400px, 68vh); padding: 6px; border-radius: 28px; background: #fff; }
.nnph-qr svg { display: block; width: 100%; height: 100%; }
.nnph-wifi { display: flex; align-items: center; gap: 10px; margin: 0; color: #b9c0d6; font-size: 19px; white-space: nowrap; }
.nnph-wifi svg { width: 26px; height: 26px; fill: none; stroke: #f2b33d; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.nnph-copy { flex: 1; max-width: 470px; min-width: 0; }
.nnph h1 { margin: 0 0 16px; font-size: 42px; font-weight: 600; letter-spacing: -.01em; line-height: 1.1; }
.nnph ol { margin: 0 0 22px; padding: 0; list-style: none; counter-reset: s; }
.nnph li { position: relative; padding-left: 46px; margin: 0 0 12px; font-size: 21px; color: #d6dbea; counter-increment: s; }
.nnph li::before { content: counter(s); position: absolute; left: 0; top: -2px; width: 32px; height: 32px; border-radius: 16px;
  background: #f2b33d; color: #1c1405; font-weight: 600; font-size: 18px; display: grid; place-items: center; }
.nnph li b { color: #f2f4fa; font-weight: 600; }
.nnph-or { margin: 0 0 6px; color: #8f98b3; font-size: 18px; }
.nnph-url { margin: 0 0 22px; color: #f2b33d; font-size: 25px; font-weight: 600; overflow-wrap: anywhere; }
.nnph-url small { display: block; margin-top: 4px; color: #b9c0d6; font-size: 19px; font-weight: 400; }
.nnph-url small b { color: #f2b33d; font-weight: 600; }
.nnph-pin { display: inline-flex; align-items: center; gap: 18px; height: 78px; padding: 0 26px; border-radius: 22px; background: #0e1530; }
.nnph-pin span { color: #8f98b3; font-size: 20px; font-weight: 600; letter-spacing: .08em; }
.nnph-pin b { font-size: 50px; font-weight: 600; letter-spacing: .2em; margin-right: -.2em; font-variant-numeric: tabular-nums; }
.nnph-count { margin: 14px 0 0; color: #8f98b3; font-size: 17px; }
.nnph-off { max-width: 560px; text-align: center; }
.nnph-off h1 { font-size: 36px; }
.nnph-off p { margin: 0; color: #b9c0d6; font-size: 21px; }
`;

  NNApps.register({
    id: 'phone',
    qr: QR,
    mount(el) {
      const root = document.createElement('div');
      root.className = 'nnph';
      root.innerHTML = `<style>${STYLE}</style>`;
      el.appendChild(root);
      let alive = true;
      let shown = '';

      const paint = (info) => {
        const key = info ? `${info.url}|${info.local}|${info.pin}|${info.phones}` : 'off';
        if (key === shown) return;
        shown = key;
        root.querySelectorAll(':scope > div').forEach((d) => d.remove());
        if (!info) {
          const off = document.createElement('div');
          off.className = 'nnph-off';
          off.innerHTML = '<h1>Poveži telefon</h1><p></p>';
          off.querySelector('p').textContent = 'Veza s telefonom trenutno ne radi na ovom televizoru. Pojavit će se ovdje čim proradi.';
          root.appendChild(off);
          return;
        }
        const code = document.createElement('div');
        code.className = 'nnph-code';
        code.innerHTML = `<div class="nnph-qr"></div><p class="nnph-wifi">${WIFI}<span>Telefon mora biti na kućnom Wi-Fi-ju</span></p>`;
        try {
          code.firstChild.innerHTML = QR.svg(info.url);
        } catch {
          code.firstChild.remove();
        }
        const copy = document.createElement('div');
        copy.className = 'nnph-copy';
        copy.innerHTML = `<h1>Poveži telefon</h1>
          <ol><li>Otvori kameru na telefonu i usmjeri je na kod.</li><li>Dodirni link koji se pojavi. Telefon se poveže sam.</li>${
            /^https:/.test(info.url) ? '<li>Ako telefon kaže da veza nije privatna, dodirni <b>Napredno</b> (Advanced), pa <b>Nastavi</b> (Proceed). To je samo ovaj televizor.</li>' : ''}</ol>
          <p class="nnph-or">Nema kamere? Upiši ovo u preglednik na telefonu:</p>
          <p class="nnph-url"></p>
          <div class="nnph-pin"><span>PIN</span><b></b></div>
          <p class="nnph-count"></p>`;
        const url = copy.querySelector('.nnph-url');
        url.textContent = info.url.replace(/\?pin=\d+$/, '');
        // The Pi's name works even when its address changes (if the phone knows .local names).
        if (typeof info.local === 'string' && /^https?:\/\/[a-z0-9.-]+\.local(:\d+)?\/?$/i.test(info.local)) {
          const alt = document.createElement('small');
          const b = document.createElement('b');
          b.textContent = info.local.replace(/\/$/, '');
          alt.append('ili ', b);
          url.appendChild(alt);
        }
        copy.querySelector('.nnph-pin b').textContent = info.pin;
        const n = Number(info.phones) || 0;
        const d = n % 10;
        const h = n % 100;
        const one = d === 1 && h !== 11;
        const few = d >= 2 && d <= 4 && (h < 12 || h > 14);
        copy.querySelector('.nnph-count').textContent = n
          ? `${one ? 'Povezan je' : few ? 'Povezana su' : 'Povezano je'} ${n} ${one ? 'telefon' : 'telefona'}. S telefona: poruke, slike, podsjetnici i daljinski.`
          : 'Onda s telefona šalji poruke, glas i slike, pusti Kur’an ili ga koristi kao daljinski.';
        root.append(code, copy);
      };

      const load = async () => {
        let info = null;
        try {
          const res = await fetch(INFO, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
          const data = res.ok ? await res.json() : null;
          if (data && typeof data.url === 'string' && /^\d{4}$/.test(String(data.pin))) info = data;
        } catch {
          info = null;
        }
        if (alive) paint(info);
      };
      load();
      // The address can change (a new Wi-Fi lease); look again now and then.
      const timer = setInterval(load, 60_000);

      return () => {
        alive = false;
        clearInterval(timer);
        root.remove();
      };
    },
  });
})();

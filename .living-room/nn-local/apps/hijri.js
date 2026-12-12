/*
 * Hidžretski kalendar: the Islamic calendar for a Bosnian family, in Bosnian.
 *
 *   Danas        today, big: tonight's moon drawn as it will look, the Hijri
 *                date in Bosnian and in Arabic, and the Gregorian date. Tap it
 *                to read about today; it also brings the calendar back.
 *   The month    every day with its Gregorian date and its moon. Today has a
 *                gold ring, the white days (13-15) are white, Mondays and
 *                Thursdays carry a small green sunnet-post leaf, the important
 *                days a gold star (a crescent for the blessed nights). Tap a
 *                day to read about it.
 *   Uskoro       the next two big days (ramazan, the two Bajrams, the new
 *                year) as illustrated cards: "Do ramazana još 58 dana".
 *   Važni dani   all eleven important days, soonest first, one warm line each,
 *                with their own picture. Tap one to see it in the calendar.
 *   Months       arrows or a sideways swipe; each month has its own flat
 *                illustrated header (lanterns in Ramazan, the Kaaba in
 *                Zul-hidždže, snow over a Bosnian mosque, ...).
 *
 * Nothing is fetched: the dates come from the browser (Intl, calendar
 * "islamic-umalqura", which the Pi's Chromium has), and every text is in this
 * file. The Islamic Community in BiH publishes its own takvim, which can be a
 * day apart from Umm al-Qura; the screen says so.
 *
 * The moon: its age from the mean synodic month (29.530589 days) counted from
 * the new moon of 6 January 2000, 18:14 UTC, taken at 20:00 local time. That
 * is within about a day of the real phase, which is all a drawing needs.
 *
 * Sources for the days and what is said about them:
 *   - Umm al-Qura calendar: ICU / Unicode CLDR, via Intl.DateTimeFormat.
 *   - Ashura: Sahih al-Bukhari 2004, Sahih Muslim 1130 (Musa saved), Muslim
 *     1134 (fasting the 9th as well).
 *   - Day of Arafah: Sahih Muslim 1162 (fasting it expiates the year before
 *     and the year after).
 *   - White days 13-15: Sunan at-Tirmidhi 761, an-Nasa'i 2424 (Abu Dharr).
 *   - Mondays and Thursdays: Sunan at-Tirmidhi 747; Sahih Muslim 1162.
 *   - No fasting on the two Eids: Bukhari 1992, Muslim 1137; nor on the days
 *     of tashriq (11-13 Dhu al-Hijjah): Muslim 1141.
 *   - Isra' and Mi'raj, five prayers given that night: Bukhari 349, Muslim 162;
 *     Laylat al-Qadr better than a thousand months: Qur'an 97:1-3; sought in
 *     the last ten nights: Bukhari 2017.
 *   - Night of mid-Sha'ban, forgiveness except for the one who keeps enmity:
 *     Sunan Ibn Majah 1390.
 *   - Bosnian names and customs (Lejletu-r-regaib on the night before the
 *     first Friday of Redžeb, Lejletu-l-mi'radž before 27 Redžeb,
 *     Lejletu-l-berat before 15 Ša'ban, Lejletu-l-kadr before 27 Ramazan,
 *     Mevlud on 12 Rebiul-evvel, the three blessed months, bajramluk,
 *     sadekatul-fitr): the Takvim of the Islamic Community in Bosnia and
 *     Herzegovina (Rijaset IZ u BiH).
 *
 * Sound: paper only (the Quran app's voice), a page turning for a new month.
 * Nothing moves while it sits there: no animation at all, and it only redraws
 * when touched and once at midnight.
 */
(() => {
  'use strict';

  // ---------------------------------------------------------- names --

  const MONTHS = ['Muharrem', 'Safer', 'Rebiul-evvel', 'Rebiul-ahir', 'Džumadel-ula', 'Džumadel-uhra', 'Redžeb', "Ša'ban", 'Ramazan', 'Ševval', "Zul-ka'de", 'Zul-hidždže'];
  // Fully vowelled, as printed in Arabic calendars.
  const MONTHS_AR = ['مُحَرَّم', 'صَفَر', 'رَبِيع الأَوَّل', 'رَبِيع الآخِر', 'جُمَادَى الأُولَى', 'جُمَادَى الآخِرَة', 'رَجَب', 'شَعْبَان', 'رَمَضَان', 'شَوَّال', 'ذُو القَعْدَة', 'ذُو الحِجَّة'];
  const GREG = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];
  const GREG_OF = ['januara', 'februara', 'marta', 'aprila', 'maja', 'juna', 'jula', 'augusta', 'septembra', 'oktobra', 'novembra', 'decembra'];
  const GREG_SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  // Sunday first, as Date.getDay() counts.
  const WEEKDAYS = ['nedjelja', 'ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak', 'subota'];
  const WEEKDAYS_SHORT = ['Ned', 'Pon', 'Uto', 'Sri', 'Čet', 'Pet', 'Sub'];
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const arNum = (n) => String(n).replace(/\d/g, (c) => AR_DIGITS[c]);

  /** "dan" after 1, 21, 31 ...; "dana" after everything else. */
  function dana(n) {
    return n % 10 === 1 && n % 100 !== 11 ? 'dan' : 'dana';
  }

  // The important days. `night`: kept on the night before that day, from the
  // evening of the Gregorian day before. `firstFriday`: the first Friday of
  // the month instead of a fixed day. `gen`: the name after "Do ...".
  // `big`: one of the days the "Uskoro" cards count down to.
  const EVENTS = [
    {
      id: 'hijra',
      m: 1,
      d: 1,
      big: true,
      name: 'Nova hidžretska godina',
      gen: 'Nove hidžretske godine',
      line: 'Nova godina, i sjećanje na Poslanikovu, s.a.v.s., hidžru u Medinu.',
      text: 'Počinje nova hidžretska godina. Hidžra je preseljenje Poslanika, s.a.v.s., iz Mekke u Medinu, i od nje brojimo godine.',
    },
    {
      id: 'ashura',
      m: 1,
      d: 10,
      name: 'Ašura',
      gen: 'Ašure',
      line: 'Dan kad je Allah spasio Musaa, a.s. Lijepo je postiti.',
      text: 'Na ovaj dan Allah je spasio Musaa, a.s., i njegov narod od faraona. Poslanik, s.a.v.s., postio je Ašuru, a sunnet je postiti i dan prije ili poslije nje.',
    },
    {
      id: 'mevlud',
      m: 3,
      d: 12,
      name: 'Mevlud',
      gen: 'Mevluda',
      line: 'Radujemo se rođenju Poslanika Muhammeda, s.a.v.s.',
      text: 'Sjećamo se rođenja Poslanika Muhammeda, s.a.v.s. U džamijama i kućama uče se mevludi i salavati, i pričamo o njegovom lijepom ponašanju.',
    },
    {
      id: 'regaib',
      m: 7,
      firstFriday: true,
      night: true,
      name: 'Lejletu-r-regaib',
      gen: 'Lejletu-r-regaiba',
      nightOf: 'uoči prvog petka u redžebu',
      line: 'Mubarek noć kojom počinju tri mubarek mjeseca.',
      text: "Mubarek noć uoči prvog petka u redžebu. Njome počinju tri mubarek mjeseca: redžeb, ša'ban i ramazan. Činimo dovu i zahvaljujemo Allahu.",
    },
    {
      id: 'miradz',
      m: 7,
      d: 27,
      night: true,
      name: "Lejletu-l-mi'radž",
      gen: "Lejletu-l-mi'radža",
      nightOf: 'uoči 27. redžeba',
      line: 'Noć Poslanikovog putovanja na nebesa, kad nam je darovan namaz.',
      text: "Noć Isra i Mi'radža: Allah je poveo Poslanika, s.a.v.s., iz Mekke u Jerusalem, a zatim kroz nebesa. Te noći propisano je pet dnevnih namaza.",
    },
    {
      id: 'berat',
      m: 8,
      d: 15,
      night: true,
      name: 'Lejletu-l-berat',
      gen: 'Lejletu-l-berata',
      nightOf: "uoči 15. ša'bana",
      line: 'Noć oprosta. Oprostimo i mi jedni drugima.',
      text: 'Noć oprosta. Allah tada oprašta mnogima, pa i mi oprostimo drugima i pomirimo se s onima s kojima smo se posvađali.',
    },
    {
      id: 'ramazan',
      m: 9,
      d: 1,
      big: true,
      name: 'Početak ramazana',
      gen: 'ramazana',
      line: "Mjesec posta, Kur'ana i dobrih djela.",
      text: "Počinje mjesec posta. Od zore do akšama ne jedemo i ne pijemo, više učimo Kur'an, činimo dobra djela i dijelimo s drugima.",
    },
    {
      id: 'kadr',
      m: 9,
      d: 27,
      night: true,
      name: 'Lejletu-l-kadr',
      gen: 'Lejletu-l-kadra',
      nightOf: 'uoči 27. ramazana',
      line: "Noć Kur'ana, bolja od hiljadu mjeseci.",
      text: "Noć u kojoj je počelo objavljivanje Kur'ana, bolja od hiljadu mjeseci (sura El-Kadr). Tražimo je u zadnjih deset noći ramazana, a kod nas se dočekuje uoči 27. ramazana.",
    },
    {
      id: 'fitr',
      m: 10,
      d: 1,
      big: true,
      name: 'Ramazanski bajram',
      gen: 'Ramazanskog bajrama',
      line: 'Radost poslije posta: čestitamo, obilazimo rodbinu, a djeca dobiju bajramluk.',
      text: 'Radost nakon ramazana. Prije bajram-namaza daje se sadekatul-fitr. Klanjamo bajram-namaz, čestitamo jedni drugima, obilazimo rodbinu, a djeca dobiju bajramluk.',
    },
    {
      id: 'arefat',
      m: 12,
      d: 9,
      name: 'Dan Arefata',
      gen: 'Dana Arefata',
      line: 'Hadžije stoje na Arefatu, a mi postimo i činimo dovu.',
      text: 'Hadžije stoje na Arefatu i upućuju dove. Mi kod kuće postimo ovaj dan: za taj post Allah oprašta grijehe prošle i iduće godine.',
    },
    {
      id: 'adha',
      m: 12,
      d: 10,
      big: true,
      name: 'Kurban-bajram',
      gen: 'Kurban-bajrama',
      line: 'Bajram hadža i kurbana. Dijelimo s komšijama i onima koji nemaju.',
      text: 'Bajram hadža. Klanjamo bajram-namaz i kolje se kurban, u spomen na Ibrahima, a.s., i njegovu pokornost Allahu. Meso dijelimo s porodicom, komšijama i siromasima.',
    },
  ];

  // --------------------------------------------------------- colours --

  const C = {
    bg: '#15283f',
    panel: '#1d3554',
    cream: '#fbf3e2',
    paper: '#fcf6e8',
    ink: '#24303d',
    muted: '#65717e',
    gold: '#f2b33d',
    goldDeep: '#b9821f',
    goldInk: '#3b2a08',
    goldPale: '#f8dfa6',
    silver: '#ffffff',
    moon: '#c9d6e4',
    green: '#3f8f62',
    teal: '#1e6b60',
    terra: '#c4603e',
  };

  // ------------------------------------------------------- the dates --

  const DAY_MS = 86400000;
  const noon = (y, m, d) => new Date(y, m, d, 12);
  const addDays = (date, n) => noon(date.getFullYear(), date.getMonth(), date.getDate() + n);
  const dayNumber = (date) => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
  const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);

  /** The best Islamic calendar this browser has: Umm al-Qura, else the tabular one. */
  function makeFormat() {
    for (const cal of ['islamic-umalqura', 'islamic-civil', 'islamic']) {
      try {
        const f = new Intl.DateTimeFormat(`en-u-ca-${cal}`, { day: 'numeric', month: 'numeric', year: 'numeric' });
        if (f.resolvedOptions().calendar !== cal) continue;
        const y = Number((f.formatToParts(new Date()).find((p) => p.type === 'year') || {}).value);
        if (y > 1300 && y < 1700) return f;
      } catch {
        /* next */
      }
    }
    return null;
  }

  function calendar(fmt) {
    const hijriOf = (date) => {
      const parts = fmt.formatToParts(date);
      const get = (t) => parseInt((parts.find((p) => p.type === t) || {}).value, 10);
      return { y: get('year'), m: get('month'), d: get('day') };
    };
    const now = new Date();
    const anchorDate = noon(now.getFullYear(), now.getMonth(), now.getDate());
    const anchor = hijriOf(anchorDate);
    const anchorIdx = anchor.y * 12 + anchor.m - 1;
    const starts = new Map();

    /** The Gregorian date (at noon) of day 1 of Hijri month hm of year hy. */
    function monthStart(hy, hm) {
      const idx = hy * 12 + hm - 1;
      if (starts.has(idx)) return starts.get(idx);
      let cand = addDays(anchorDate, Math.round((idx - anchorIdx) * 29.530589) - (anchor.d - 1));
      for (let i = 0; i < 12; i++) {
        const h = hijriOf(cand);
        const at = h.y * 12 + h.m - 1;
        if (at === idx && h.d === 1) {
          starts.set(idx, cand);
          return cand;
        }
        cand = at === idx ? addDays(cand, 1 - h.d) : addDays(cand, Math.round((idx - at) * 29.53) - (h.d - 1));
      }
      throw new Error('no month start');
    }
    const norm = (hy, hm) => {
      const idx = hy * 12 + hm - 1;
      return { y: Math.floor(idx / 12), m: (((idx % 12) + 12) % 12) + 1 };
    };
    function monthLength(hy, hm) {
      const n = norm(hy, hm + 1);
      return daysBetween(monthStart(hy, hm), monthStart(n.y, n.m));
    }
    return { hijriOf, monthStart, monthLength, norm };
  }

  // -------------------------------------------------------- drawing --

  const f1 = (n) => Math.round(n * 10) / 10;
  function starPath(cx, cy, R, r, points) {
    let d = '';
    for (let i = 0; i < points * 2; i++) {
      const rad = i % 2 ? r : R;
      const a = -Math.PI / 2 + (i * Math.PI) / points;
      d += `${i ? 'L' : 'M'}${f1(cx + rad * Math.cos(a))},${f1(cy + rad * Math.sin(a))}`;
    }
    return `${d}Z`;
  }
  const star8 = (cx, cy, R) => starPath(cx, cy, R, R * 0.7654, 8);
  const star5 = (cx, cy, R) => starPath(cx, cy, R, R * 0.45, 5);
  /** A crescent opening to the right; rotate it with `rot` degrees. */
  function crescent(cx, cy, r, fill, rot = -20, k = 0.86) {
    const a = (52 * Math.PI) / 180;
    const x = f1(cx + r * Math.cos(a));
    const yb = f1(cy + r * Math.sin(a));
    const yt = f1(cy - r * Math.sin(a));
    const r2 = f1(Math.max(r * k, r * Math.sin(a) + 0.2));
    return `<path transform="rotate(${rot} ${cx} ${cy})" d="M${x},${yb} A${r},${r} 0 1 1 ${x},${yt} A${r2},${r2} 0 1 0 ${x},${yb} Z" fill="${fill}"/>`;
  }
  const stars = (list, fill) => list.map(([x, y, r]) => `<path d="${star5(x, y, r)}" fill="${fill}"/>`).join('');
  const dots = (list, fill) => list.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`).join('');

  /** A slim Ottoman minaret: shaft, balcony, pencil roof, crescent finial. */
  function minaret(x, base, h, w, c) {
    const top = base - h;
    return (
      `<rect x="${x}" y="${top}" width="${w}" height="${h}" fill="${c.wall}"/>` +
      `<rect x="${f1(x + w * 0.55)}" y="${top}" width="${f1(w * 0.45)}" height="${h}" fill="${c.shade || c.wall}"/>` +
      `<rect x="${f1(x - w * 0.3)}" y="${f1(top + h * 0.22)}" width="${f1(w * 1.6)}" height="${f1(Math.max(3, w * 0.45))}" rx="1" fill="${c.trim || c.wall}"/>` +
      `<path d="M${x},${top} L${f1(x + w / 2)},${f1(top - w * 2.6)} L${x + w},${top} Z" fill="${c.roof}"/>` +
      `<rect x="${f1(x + w / 2 - 0.8)}" y="${f1(top - w * 3.3)}" width="1.6" height="${f1(w * 0.8)}" fill="${c.finial || c.roof}"/>`
    );
  }
  /** A mosque: a hall, a dome with its finial, an arched door. */
  function mosque(x, base, s, c) {
    const w = 70 * s;
    const h = 34 * s;
    const top = base - h;
    const r = 22 * s;
    const cx = x + w / 2;
    return (
      `<rect x="${x}" y="${f1(top)}" width="${f1(w)}" height="${f1(h)}" fill="${c.wall}"/>` +
      `<path d="M${f1(cx - r)},${f1(top)} A${f1(r)},${f1(r)} 0 0 1 ${f1(cx + r)},${f1(top)} Z" fill="${c.dome}"/>` +
      `<rect x="${f1(cx - 0.9)}" y="${f1(top - r - 7 * s)}" width="1.8" height="${f1(8 * s)}" fill="${c.finial || c.dome}"/>` +
      `<path d="M${f1(cx - 7 * s)},${base} L${f1(cx - 7 * s)},${f1(base - 14 * s)} A${f1(7 * s)},${f1(7 * s)} 0 0 1 ${f1(cx + 7 * s)},${f1(base - 14 * s)} L${f1(cx + 7 * s)},${base} Z" fill="${c.door}"/>` +
      `<path d="M${f1(x + 10 * s)},${f1(base - 12 * s)} v${f1(-8 * s)} a${f1(4 * s)},${f1(4 * s)} 0 0 1 ${f1(8 * s)},0 v${f1(8 * s)} Z M${f1(x + w - 18 * s)},${f1(base - 12 * s)} v${f1(-8 * s)} a${f1(4 * s)},${f1(4 * s)} 0 0 1 ${f1(8 * s)},0 v${f1(8 * s)} Z" fill="${c.door}"/>`
    );
  }
  /** A palm: a curved trunk and a crown of fronds. */
  function palm(x, base, h, lean, c) {
    const tx = x + lean;
    const ty = base - h;
    let s = `<path d="M${x},${base} Q${f1(x + lean * 0.2)},${f1(base - h * 0.55)} ${tx},${ty}" fill="none" stroke="${c.trunk}" stroke-width="${f1(h * 0.07)}" stroke-linecap="round"/>`;
    const fronds = [
      [-1, -0.25],
      [-0.85, 0.35],
      [-0.35, -0.75],
      [0.35, -0.75],
      [0.85, 0.35],
      [1, -0.25],
    ];
    const L = h * 0.42;
    fronds.forEach(([dx, dy], i) => {
      const ex = f1(tx + dx * L);
      const ey = f1(ty + dy * L * 0.6 + L * 0.25);
      const mx = f1(tx + dx * L * 0.5);
      const my = f1(ty + dy * L * 0.6 - L * 0.12);
      s += `<path d="M${tx},${ty} Q${mx},${my} ${ex},${ey} Q${f1(mx + dx * 2)},${f1(my + L * 0.18)} ${tx},${ty} Z" fill="${i % 2 ? c.leaf : c.leaf2 || c.leaf}"/>`;
    });
    return s;
  }
  /** A pine with snow on its tiers. */
  function pine(x, base, h, c) {
    let s = `<rect x="${f1(x - h * 0.04)}" y="${f1(base - h * 0.16)}" width="${f1(h * 0.08)}" height="${f1(h * 0.16)}" fill="${c.trunk}"/>`;
    for (let i = 0; i < 3; i++) {
      const tb = base - h * 0.12 - i * h * 0.26;
      const w = h * (0.42 - i * 0.1);
      const tt = tb - h * 0.42;
      s += `<path d="M${f1(x - w)},${f1(tb)} L${x},${f1(tt)} L${f1(x + w)},${f1(tb)} Z" fill="${c.leaf}"/>`;
      if (c.snow) s += `<path d="M${f1(x - w * 0.42)},${f1(tt + (tb - tt) * 0.42)} L${x},${f1(tt)} L${f1(x + w * 0.42)},${f1(tt + (tb - tt) * 0.42)} L${f1(x + w * 0.15)},${f1(tt + (tb - tt) * 0.34)} L${f1(x - w * 0.1)},${f1(tt + (tb - tt) * 0.44)} Z" fill="${c.snow}"/>`;
    }
    return s;
  }
  /** A hanging Ramadan lantern on its string. */
  function lantern(x, top, len, s, c) {
    const y = top + len;
    const w = 15 * s;
    const h = 30 * s;
    return (
      `<path d="M${x},${top} V${y}" stroke="${c.string}" stroke-width="1.5"/>` +
      `<path d="M${f1(x - w * 0.35)},${f1(y + 6 * s)} L${x},${y} L${f1(x + w * 0.35)},${f1(y + 6 * s)} Z" fill="${c.metal}"/>` +
      `<path d="M${f1(x - w * 0.55)},${f1(y + 6 * s)} H${f1(x + w * 0.55)} L${f1(x + w * 0.5)},${f1(y + 10 * s)} H${f1(x - w * 0.5)} Z" fill="${c.metal}"/>` +
      `<path d="M${f1(x - w * 0.5)},${f1(y + 10 * s)} H${f1(x + w * 0.5)} L${f1(x + w * 0.62)},${f1(y + 10 * s + h * 0.62)} L${f1(x + w * 0.3)},${f1(y + 10 * s + h * 0.8)} H${f1(x - w * 0.3)} L${f1(x - w * 0.62)},${f1(y + 10 * s + h * 0.62)} Z" fill="${c.glass}"/>` +
      `<path d="M${f1(x - w * 0.16)},${f1(y + 12 * s)} H${f1(x + w * 0.16)} V${f1(y + 8 * s + h * 0.68)} H${f1(x - w * 0.16)} Z" fill="${c.light}"/>` +
      `<path d="M${f1(x - w * 0.3)},${f1(y + 10 * s + h * 0.8)} H${f1(x + w * 0.3)} L${f1(x + w * 0.18)},${f1(y + 14 * s + h * 0.8)} H${f1(x - w * 0.18)} Z" fill="${c.metal}"/>` +
      `<circle cx="${x}" cy="${f1(y + 16.5 * s + h * 0.8)}" r="${f1(2.2 * s)}" fill="${c.metal}"/>`
    );
  }
  /** A tulip, the flower of Ottoman and Bosnian ornament. */
  function tulip(x, base, h, c) {
    const top = base - h;
    return (
      `<path d="M${x},${base} V${f1(top + 10)}" stroke="${c.stem}" stroke-width="2.6"/>` +
      `<path d="M${x},${f1(base - h * 0.3)} Q${x - 12},${f1(base - h * 0.55)} ${x - 10},${f1(base - h * 0.8)} Q${x - 2},${f1(base - h * 0.5)} ${x},${f1(base - h * 0.3)} Z" fill="${c.stem}"/>` +
      `<path d="M${x - 8},${f1(top + 4)} Q${x - 9},${f1(top + 16)} ${x},${f1(top + 17)} Q${x + 9},${f1(top + 16)} ${x + 8},${f1(top + 4)} L${x + 4},${f1(top + 9)} L${x},${f1(top)} L${x - 4},${f1(top + 9)} Z" fill="${c.petal}"/>`
    );
  }
  /** A camel walking right, a flat silhouette. */
  function camel(x, base, s, fill) {
    const p = (dx, dy) => `${f1(x + dx * s)},${f1(base - dy * s)}`;
    return (
      `<path d="M${p(0, 30)} Q${p(2, 44)} ${p(12, 46)} Q${p(18, 60)} ${p(26, 50)} Q${p(32, 58)} ${p(38, 48)} L${p(44, 46)} Q${p(50, 54)} ${p(52, 64)} L${p(58, 66)} Q${p(62, 64)} ${p(60, 60)} L${p(56, 58)} Q${p(52, 44)} ${p(46, 38)} Q${p(42, 30)} ${p(36, 30)} Z" fill="${fill}"/>` +
      [6, 12, 34, 40].map((lx) => `<rect x="${f1(x + lx * s)}" y="${f1(base - 32 * s)}" width="${f1(3.4 * s)}" height="${f1(32 * s)}" rx="${f1(1.2 * s)}" fill="${fill}"/>`).join('') +
      `<path d="M${p(1, 34)} Q${p(-5, 28)} ${p(-3, 18)}" fill="none" stroke="${fill}" stroke-width="${f1(2 * s)}" stroke-linecap="round"/>`
    );
  }
  /** A sheep for the kurban: wool, a dark head, no face. */
  function sheep(x, base, s, c) {
    let wool = '';
    [
      [10, 22, 9],
      [20, 26, 10],
      [30, 25, 9.5],
      [38, 21, 8],
      [16, 16, 8],
      [28, 15, 8.5],
    ].forEach(([dx, dy, r]) => {
      wool += `<circle cx="${f1(x + dx * s)}" cy="${f1(base - dy * s)}" r="${f1(r * s)}" fill="${c.wool}"/>`;
    });
    return (
      [12, 18, 30, 36].map((lx) => `<rect x="${f1(x + lx * s)}" y="${f1(base - 12 * s)}" width="${f1(3 * s)}" height="${f1(12 * s)}" fill="${c.dark}"/>`).join('') +
      wool +
      `<ellipse cx="${f1(x + 46 * s)}" cy="${f1(base - 24 * s)}" rx="${f1(6 * s)}" ry="${f1(8.5 * s)}" transform="rotate(-25 ${f1(x + 46 * s)} ${f1(base - 24 * s)})" fill="${c.dark}"/>` +
      `<ellipse cx="${f1(x + 41 * s)}" cy="${f1(base - 30 * s)}" rx="${f1(4.2 * s)}" ry="${f1(2 * s)}" transform="rotate(-30 ${f1(x + 41 * s)} ${f1(base - 30 * s)})" fill="${c.dark}"/>`
    );
  }
  /** The Kaaba in three-quarter view, the gold band of its kiswah. */
  function kaaba(x, base, s) {
    const w = 46 * s;
    const sw = 22 * s;
    const h = 48 * s;
    const top = base - h;
    return (
      `<path d="M${x},${f1(top)} H${f1(x + w)} L${f1(x + w + sw)},${f1(top - 8 * s)} H${f1(x + sw)} Z" fill="#3a3a3a"/>` +
      `<rect x="${x}" y="${f1(top)}" width="${f1(w)}" height="${f1(h)}" fill="#1b1b1b"/>` +
      `<path d="M${f1(x + w)},${f1(top)} L${f1(x + w + sw)},${f1(top - 8 * s)} V${f1(base - 8 * s)} L${f1(x + w)},${base} Z" fill="#2b2b2b"/>` +
      `<rect x="${x}" y="${f1(top + 9 * s)}" width="${f1(w)}" height="${f1(5 * s)}" fill="#d6a640"/>` +
      `<path d="M${f1(x + w)},${f1(top + 9 * s)} L${f1(x + w + sw)},${f1(top + s)} V${f1(top + 6 * s)} L${f1(x + w)},${f1(top + 14 * s)} Z" fill="#b98b2e"/>` +
      `<rect x="${f1(x + w * 0.62)}" y="${f1(base - 26 * s)}" width="${f1(9 * s)}" height="${f1(17 * s)}" fill="#c99a3b"/>`
    );
  }

  /** Each month's header picture, 1024 x 150. The middle is behind the month's name. */
  function banner(m) {
    const W = 1024;
    let s = '';
    const rect = (y, h, fill) => `<rect x="0" y="${y}" width="${W}" height="${h}" fill="${fill}"/>`;
    const hill = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
    switch (m) {
      case 1: {
        // Muharrem: the new year's first thin crescent over a Bosnian town at dusk.
        s += rect(0, 150, '#f0b37f') + rect(0, 52, '#e99a72') + rect(0, 22, '#d9826c');
        s += crescent(170, 46, 17, '#fff4dc', -35, 0.93) + stars([[118, 28, 3], [226, 22, 2.5], [860, 30, 3], [930, 52, 2.5]], '#fff4dc');
        s += hill('M0 118 Q120 92 250 108 T520 104 T800 100 T1024 110 V150 H0 Z', '#b86a55');
        s += hill('M0 132 Q160 116 330 128 T700 126 T1024 128 V150 H0 Z', '#7d4a48');
        s += minaret(236, 132, 66, 9, { wall: '#f6ecdc', shade: '#e2d3bd', trim: '#e2d3bd', roof: '#5f6f86' }) + mosque(150, 132, 1.15, { wall: '#f6ecdc', dome: '#5f6f86', door: '#7d4a48' });
        [[60, 120], [92, 126], [770, 122], [812, 128], [880, 120], [940, 126]].forEach(([hx, hy]) => {
          s += `<rect x="${hx}" y="${hy - 14}" width="22" height="16" fill="#f6ecdc"/><path d="M${hx - 3} ${hy - 14} L${hx + 11} ${hy - 25} L${hx + 25} ${hy - 14} Z" fill="#a8443a"/><rect x="${hx + 8}" y="${hy - 9}" width="6" height="6" fill="#f2b33d"/>`;
        });
        s += minaret(848, 128, 70, 9, { wall: '#f6ecdc', shade: '#e2d3bd', trim: '#e2d3bd', roof: '#5f6f86' });
        break;
      }
      case 2: {
        // Safer: a caravan crossing the dunes under a high sun.
        s += rect(0, 150, '#f6e3b4') + `<circle cx="880" cy="44" r="26" fill="#f7c64e"/>`;
        s += hill('M0 112 Q140 84 300 104 T620 96 T1024 100 V150 H0 Z', '#e8bf79');
        s += hill('M0 130 Q200 108 420 126 T820 118 T1024 126 V150 H0 Z', '#d79f5a');
        s += camel(96, 124, 1, '#8a5530') + camel(160, 124, 0.9, '#7a4a2a') + camel(218, 124, 0.8, '#8a5530');
        s += palm(800, 132, 84, 10, { trunk: '#8a5a33', leaf: '#4f8a4f', leaf2: '#3f7442' }) + palm(842, 134, 64, -8, { trunk: '#8a5a33', leaf: '#4f8a4f', leaf2: '#3f7442' });
        s += palm(960, 136, 74, 6, { trunk: '#8a5a33', leaf: '#4f8a4f', leaf2: '#3f7442' });
        break;
      }
      case 3: {
        // Rebiul-evvel: Madinah, the Green Dome among the palms.
        s += rect(0, 150, '#d3ebe6') + rect(126, 24, '#eadcbf');
        const c = { wall: '#f4ecdc', shade: '#e1d5bf', trim: '#d9cbb0', roof: '#cdbf9f', finial: '#d6a640' };
        s += `<rect x="90" y="88" width="210" height="40" fill="#f4ecdc"/>` + [0, 1, 2, 3, 4, 5].map((i) => `<path d="M${104 + i * 32} 128 v-18 a8 8 0 0 1 16 0 v18 Z" fill="#d9cbb0"/>`).join('');
        s += `<rect x="166" y="72" width="40" height="17" fill="#2f8455"/><rect x="170" y="76" width="5" height="9" rx="2.5" fill="#1f6a42"/><rect x="183.5" y="76" width="5" height="9" rx="2.5" fill="#1f6a42"/><rect x="197" y="76" width="5" height="9" rx="2.5" fill="#1f6a42"/><rect x="162" y="69" width="48" height="4" fill="#2a774c"/>` +
          `<path d="M164 69 Q163 44 186 36 Q209 44 208 69 Z" fill="#3d9a64"/><path d="M186 36 Q200 44 202 69 H208 Q209 44 186 36 Z" fill="#348a57"/><path d="M186 36 v-8" stroke="#d6a640" stroke-width="2.4"/>` + crescent(186, 24, 5, '#d6a640', -90, 0.9);
        s += minaret(72, 128, 96, 12, c) + minaret(306, 128, 96, 12, c);
        s += palm(30, 132, 76, 6, { trunk: '#8a6a43', leaf: '#4c8c58', leaf2: '#3c774a' }) + palm(360, 134, 60, -6, { trunk: '#8a6a43', leaf: '#4c8c58', leaf2: '#3c774a' });
        s += palm(780, 136, 80, -8, { trunk: '#8a6a43', leaf: '#4c8c58', leaf2: '#3c774a' }) + palm(860, 134, 96, 8, { trunk: '#8a6a43', leaf: '#4c8c58', leaf2: '#3c774a' }) + palm(950, 138, 70, -4, { trunk: '#8a6a43', leaf: '#4c8c58', leaf2: '#3c774a' });
        break;
      }
      case 4: {
        // Rebiul-ahir: spring, tulips on green hills, a fountain.
        s += rect(0, 150, '#d8ecf6') + `<circle cx="96" cy="40" r="20" fill="#fbe7a1"/>`;
        s += hill('M0 104 Q180 80 380 98 T760 94 T1024 100 V150 H0 Z', '#a6cf8c');
        s += hill('M0 122 Q220 104 480 118 T1024 116 V150 H0 Z', '#7cb36c');
        const colours = ['#d9534f', '#f2b33d', '#e58fa4', '#c4603e', '#7a4c7c'];
        [40, 74, 108, 142, 176, 210, 244, 790, 824, 858, 892, 926, 960, 994].forEach((x, i) => {
          s += tulip(x, 146 - (i % 2) * 6, 34 + (i % 3) * 6, { stem: '#3f7f4a', petal: colours[i % colours.length] });
        });
        s += `<rect x="690" y="110" width="60" height="22" fill="#e9e1d0"/><rect x="684" y="106" width="72" height="6" fill="#d4c8ae"/><path d="M720 106 V84" stroke="#d4c8ae" stroke-width="5"/><circle cx="720" cy="82" r="6" fill="#d4c8ae"/><path d="M704 106 Q712 88 720 90 Q728 88 736 106" fill="none" stroke="#8fc6e2" stroke-width="3"/>`;
        break;
      }
      case 5: {
        // Džumadel-ula: winter in the Bosnian hills, snow on the pines and a mosque.
        s += rect(0, 150, '#cad9e8');
        s += hill('M0 110 L120 52 L200 92 L300 40 L420 100 L520 70 L640 104 L760 48 L880 96 L1024 60 V150 H0 Z', '#9fb3c8');
        s += hill('M86 69 L120 52 L150 66 L134 70 L120 64 L104 72 Z M262 58 L300 40 L336 58 L316 62 L300 54 L284 64 Z M720 66 L760 48 L800 66 L780 70 L760 62 L742 72 Z', '#f4f7fb');
        s += hill('M0 128 Q200 110 420 124 T820 118 T1024 124 V150 H0 Z', '#f4f7fb');
        [[40, 136, 56], [84, 140, 44], [700, 138, 52], [960, 136, 60], [1000, 140, 44]].forEach(([x, b, h]) => {
          s += pine(x, b, h, { trunk: '#5b4636', leaf: '#2f5c4c', snow: '#f4f7fb' });
        });
        s += `<rect x="820" y="104" width="64" height="30" fill="#f7f3ea"/><path d="M812 106 L852 82 L892 106 Z" fill="#6b4a32"/><path d="M816 104 L852 84 L888 104" fill="none" stroke="#f4f7fb" stroke-width="4"/><path d="M846 134 v-14 a6 6 0 0 1 12 0 v14 Z" fill="#6b4a32"/>`;
        s += minaret(898, 134, 62, 8, { wall: '#7a5638', shade: '#6b4a32', trim: '#5b3e29', roof: '#5b3e29', finial: '#d6a640' });
        s += dots([[160, 30, 2.2], [240, 70, 1.8], [380, 26, 2], [640, 40, 2.2], [700, 18, 1.8], [980, 30, 2], [590, 76, 1.6], [130, 96, 1.8]], '#ffffff');
        break;
      }
      case 6: {
        // Džumadel-uhra: Baščaršija, the Sebilj and its pigeons.
        s += rect(0, 150, '#f0dfc4') + rect(128, 22, '#d9c3a0');
        s += `<rect x="136" y="122" width="92" height="8" fill="#c9b28c"/><rect x="146" y="74" width="72" height="50" fill="#8b5a33"/>` + [0, 1, 2].map((i) => `<path d="M${152 + i * 22} 124 v-30 a8 8 0 0 1 16 0 v30 Z" fill="#5f3a1f"/>`).join('');
        s += `<rect x="140" y="68" width="84" height="8" fill="#6f4426"/><path d="M146 68 Q182 18 218 68 Z" fill="#5f9a7e"/><path d="M182 30 v-10" stroke="#d6a640" stroke-width="2.4"/>` + crescent(182, 16, 5, '#d6a640', -90, 0.9);
        [[96, 132], [110, 138], [262, 134], [280, 140]].forEach(([x, y]) => {
          s += `<ellipse cx="${x}" cy="${y}" rx="8" ry="5" fill="#8d96a3"/><circle cx="${x + 7}" cy="${y - 5}" r="3.4" fill="#8d96a3"/><path d="M${x - 7} ${y} l-6 -2 l2 4 Z" fill="#6f7884"/>`;
        });
        [[760, 96], [830, 100]].forEach(([x, y]) => {
          s += `<rect x="${x}" y="${y}" width="64" height="${128 - y}" fill="#f3ead8"/><path d="M${x - 8} ${y} L${x + 32} ${y - 22} L${x + 72} ${y} Z" fill="#8f5136"/><rect x="${x + 8}" y="${y + 8}" width="48" height="14" fill="#a7744a"/>`;
        });
        s += minaret(920, 128, 104, 11, { wall: '#efe6d4', shade: '#ddd0b8', trim: '#d0c09f', roof: '#5f6f86', finial: '#d6a640' });
        break;
      }
      case 7: {
        // Redžeb: the night of Isra' and Mi'raj, the Dome of the Rock under the stars.
        s += rect(0, 150, '#1d2b55') + rect(128, 22, '#2c3768');
        s += crescent(780, 46, 22, '#f6e7b8', -30) + stars([[60, 30, 3.5], [300, 20, 3], [250, 60, 2.4], [712, 24, 3], [840, 70, 2.4], [980, 28, 3.4], [900, 40, 2.4], [40, 90, 2.4]], '#f6e7b8');
        // The arcades of the Aqsa courtyard, cypresses between them.
        s += `<rect x="730" y="100" width="190" height="28" fill="#d9cbb0"/>` + [0, 1, 2, 3, 4].map((i) => `<path d="M${740 + i * 36} 128 v-14 a10 10 0 0 1 20 0 v14 Z" fill="#2c3768"/>`).join('');
        s += `<path d="M708 130 Q716 78 724 130 Z M926 130 Q934 74 942 130 Z" fill="#1f4a3a"/>`;
        s += `<rect x="96" y="96" width="150" height="32" fill="#3f78b8"/><rect x="96" y="96" width="150" height="7" fill="#d6a640"/>` + [0, 1, 2, 3, 4].map((i) => `<path d="M${106 + i * 28} 128 v-14 a7 7 0 0 1 14 0 v14 Z" fill="#284f80"/>`).join('');
        s += `<rect x="134" y="78" width="74" height="20" fill="#2f6aa6"/><path d="M128 80 Q128 34 171 32 Q214 34 214 80 Z" fill="#e9b53c"/><path d="M171 32 v-12" stroke="#e9b53c" stroke-width="2.4"/>` + crescent(171, 16, 5, '#e9b53c', -90, 0.9);
        s += `<path d="M42 130 Q50 84 58 130 Z M284 130 Q292 80 300 130 Z" fill="#1f4a3a"/>`;
        break;
      }
      case 8: {
        // Ša'ban: the full moon of the 15th over still water and minarets.
        s += rect(0, 150, '#24305e') + `<circle cx="140" cy="54" r="34" fill="#f6efd9"/>` + stars([[300, 30, 2.6], [250, 80, 2], [720, 22, 2.8], [820, 60, 2.2], [960, 34, 2.8], [40, 24, 2.2]], '#f6efd9');
        s += rect(118, 32, '#1b2550') + `<rect x="120" y="122" width="40" height="3" rx="1.5" fill="#f6efd9" opacity=".7"/><rect x="110" y="130" width="60" height="3" rx="1.5" fill="#f6efd9" opacity=".5"/><rect x="124" y="138" width="32" height="3" rx="1.5" fill="#f6efd9" opacity=".4"/>`;
        const c = { wall: '#141c3a', roof: '#141c3a' };
        s += mosque(760, 118, 1.3, { wall: '#141c3a', dome: '#141c3a', door: '#24305e' }) + minaret(740, 118, 90, 9, c) + minaret(862, 118, 90, 9, c);
        s += mosque(920, 118, 0.8, { wall: '#141c3a', dome: '#141c3a', door: '#24305e' }) + minaret(990, 118, 60, 7, c);
        s += minaret(250, 118, 70, 8, c) + mosque(270, 118, 0.7, { wall: '#141c3a', dome: '#141c3a', door: '#24305e' });
        break;
      }
      case 9: {
        // Ramazan: lanterns hanging over the town, the crescent and a star.
        s += rect(0, 150, '#1f2e4d') + crescent(236, 80, 19, '#f6e7b8', -25) + `<path d="${star5(268, 66, 6)}" fill="#f6e7b8"/>`;
        s += stars([[330, 60, 2.4], [700, 70, 2.4], [60, 120, 2], [990, 110, 2.2]], '#f6e7b8');
        s += `<path d="M0 8 Q160 44 330 10" fill="none" stroke="#d6a640" stroke-width="1.6"/><path d="M694 10 Q860 44 1024 8" fill="none" stroke="#d6a640" stroke-width="1.6"/>`;
        const lc = [
          { string: '#d6a640', metal: '#d6a640', glass: '#c4603e', light: '#f6d58b' },
          { string: '#d6a640', metal: '#d6a640', glass: '#1e8a7a', light: '#bfe6d8' },
          { string: '#d6a640', metal: '#d6a640', glass: '#7a4c7c', light: '#e6c9e7' },
        ];
        [[44, 13, 22, 1], [104, 25, 46, 1.2], [168, 30, 20, 1], [304, 14, 26, 0.95], [732, 16, 24, 0.95], [794, 27, 48, 1.2], [858, 31, 18, 1], [918, 28, 52, 1.15], [982, 14, 22, 1]].forEach(([x, top, len, sc], i) => {
          s += lantern(x, top, len, sc, lc[i % 3]);
        });
        s += hill('M0 142 H1024 V150 H0 Z', '#16223b');
        break;
      }
      case 10: {
        // Ševval: Bajram morning, sweets on a copper tray, lights between the minarets.
        s += rect(0, 150, '#fde7c4') + rect(124, 26, '#f3cf9a') + `<circle cx="960" cy="40" r="22" fill="#f7c64e"/>`;
        s += `<ellipse cx="160" cy="122" rx="104" ry="20" fill="#b8692e"/><ellipse cx="160" cy="118" rx="96" ry="16" fill="#d98b45"/>`;
        for (let r = 0; r < 2; r++) {
          for (let i = 0; i < 6 - r; i++) {
            const x = 92 + i * 26 + r * 13;
            const y = 114 - r * 12;
            s += `<path d="M${x} ${y} L${x + 12} ${y - 9} L${x + 24} ${y} L${x + 12} ${y + 9} Z" fill="${r ? '#e8b25a' : '#d49a43'}"/><path d="M${x + 7} ${y} L${x + 12} ${y - 4} L${x + 17} ${y} L${x + 12} ${y + 4} Z" fill="#6f9a4a"/>`;
          }
        }
        const c = { wall: '#f6ecdc', shade: '#e2d3bd', trim: '#e2d3bd', roof: '#4f7a9a', finial: '#d6a640' };
        s += mosque(760, 132, 1.6, { wall: '#f6ecdc', dome: '#4f7a9a', door: '#a3683f' }) + minaret(722, 132, 112, 11, c) + minaret(888, 132, 112, 11, c);
        s += `<path d="M733 46 Q810 74 893 46" fill="none" stroke="#a3683f" stroke-width="1.2"/>` + [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].map((t) => {
          const x = 733 + 160 * t;
          const y = (1 - t) * (1 - t) * 46 + 2 * (1 - t) * t * 74 + t * t * 46;
          return `<circle cx="${f1(x)}" cy="${f1(y + 3)}" r="3.2" fill="${t * 20 % 2 < 1 ? '#c4603e' : '#2f8f62'}"/>`;
        }).join('');
        s += tulip(980, 146, 38, { stem: '#3f7f4a', petal: '#d9534f' }) + tulip(1004, 146, 30, { stem: '#3f7f4a', petal: '#f2b33d' }) + tulip(30, 146, 34, { stem: '#3f7f4a', petal: '#e58fa4' });
        break;
      }
      case 11: {
        // Zul-ka'de: the Hijaz mountains at dusk, the pilgrims' white tents.
        s += rect(0, 150, '#f3c89a') + rect(0, 40, '#eeb184') + `<circle cx="140" cy="64" r="20" fill="#fbe3b0"/>`;
        s += hill('M0 112 L90 60 L170 98 L250 52 L360 104 L460 78 L560 108 L680 66 L780 100 L880 56 L1024 96 V150 H0 Z', '#a8735a');
        s += hill('M0 126 L120 92 L230 120 L330 98 L460 124 L640 100 L760 122 L900 94 L1024 118 V150 H0 Z', '#8a5a45');
        s += rect(132, 18, '#e9d3b2');
        [[40, 138], [92, 140], [144, 136], [196, 141], [248, 137], [770, 138], [822, 141], [874, 136], [926, 140], [978, 137]].forEach(([x, y], i) => {
          s += `<path d="M${x - 22} ${y} L${x} ${y - 24 - (i % 2) * 4} L${x + 22} ${y} Z" fill="#fbf6ec"/><path d="M${x} ${y - 24 - (i % 2) * 4} L${x + 22} ${y} H${x + 6} Z" fill="#e6dccb"/>`;
        });
        break;
      }
      case 12:
      default: {
        // Zul-hidždže: the Kaaba, Mount Arafat with its pillar, a sheep for the kurban.
        s += rect(0, 150, '#bfe0f0') + `<circle cx="960" cy="36" r="18" fill="#fbe7a1"/>`;
        s += `<ellipse cx="180" cy="136" rx="160" ry="20" fill="#f4f1ea"/>`;
        s += dots(
          [[52, 132, 3], [70, 140, 3], [92, 144, 3], [118, 146, 3], [228, 146, 3], [252, 142, 3], [276, 138, 3], [292, 132, 3], [62, 126, 2.6], [286, 126, 2.6], [104, 138, 2.6], [244, 136, 2.6]],
          '#ffffff',
        );
        s += kaaba(134, 136, 1.3);
        s += hill('M700 138 Q760 70 830 76 Q900 82 960 138 Z', '#b07a5c') + `<rect x="823" y="46" width="10" height="32" fill="#f8f4ec"/>`;
        s += sheep(600, 146, 1, { wool: '#fbf7ef', dark: '#5b4a3f' }) + sheep(650, 148, 0.8, { wool: '#f3ece0', dark: '#5b4a3f' }) + hill('M560 150 Q640 134 720 150 Z', '#9cc77f');
        break;
      }
    }
    return `<svg viewBox="0 0 ${W} 150" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true">${s}</svg>`;
  }

  // ---------------------------------------------------------- the moon --

  const SYNODIC = 29.530588853;
  const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
  /** The moon's age in days on the evening (20:00) of a date. */
  function moonAge(date) {
    const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 20).getTime();
    const a = ((at - NEW_MOON) / DAY_MS) % SYNODIC;
    return a < 0 ? a + SYNODIC : a;
  }
  function moonName(age) {
    if (age < 1 || age > 28.5) return 'mlađak';
    if (age < 6.4) return 'rastući srp';
    if (age < 8.4) return 'prva četvrt';
    if (age < 13.8) return 'mjesec raste';
    if (age < 15.8) return 'pun mjesec';
    if (age < 21.1) return 'mjesec opada';
    if (age < 23.1) return 'zadnja četvrt';
    return 'opadajući srp';
  }
  /**
   * The moon at `age` days, as seen from Bosnia: lit on the right while it
   * grows, on the left while it wanes. A dark disc, the lit part over it.
   */
  function moonShape(cx, cy, r, age, lit, dark, ring) {
    const p = age / SYNODIC;
    const k = Math.cos(2 * Math.PI * p);
    const lightShare = (1 - k) / 2;
    let s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${dark}"/>`;
    if (lightShare > 0.97) s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${lit}"/>`;
    else if (lightShare > 0.03) {
      const rx = f1(Math.abs(k) * r);
      const top = `${cx},${f1(cy - r)}`;
      const bottom = `${cx},${f1(cy + r)}`;
      const d =
        p < 0.5
          ? `M${top} A${r},${r} 0 0 1 ${bottom} A${rx},${r} 0 0 ${k > 0 ? 0 : 1} ${top} Z`
          : `M${top} A${r},${r} 0 0 0 ${bottom} A${rx},${r} 0 0 ${k > 0 ? 1 : 0} ${top} Z`;
      s += `<path d="${d}" fill="${lit}"/>`;
    }
    if (ring) s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${ring}" stroke-width="1.3"/>`;
    return s;
  }
  const cellMoon = (age, size = 18) => `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true">${moonShape(10, 10, 8.3, age, '#fdf0c4', '#34466a', '#34466a')}</svg>`;
  /** Tonight's moon for the "Danas" card: the moon over a few stars. */
  const bigMoon = (age) =>
    `<svg viewBox="0 0 112 86" width="112" height="86" aria-hidden="true">${stars(
      [
        [14, 16, 2.6],
        [96, 12, 2.2],
        [100, 60, 2],
        [12, 64, 1.8],
      ],
      '#f6e7b8',
    )}${moonShape(56, 44, 31, age, '#f6e7b8', '#2d4166')}</svg>`;

  // -------------------------------------------- a picture for each day --

  /** Points along a quadratic curve, for strings of lights. */
  function alongQ(x0, y0, cx, cy, x1, y1, ts) {
    return ts.map((t) => [f1((1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1), f1((1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1)]);
  }

  /** Each important day's picture, 240 x 120; the middle band is what always shows. */
  function eventArt(id) {
    let s = '';
    const rect = (y, h, fill) => `<rect x="0" y="${y}" width="240" height="${h}" fill="${fill}"/>`;
    const shape = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
    const palmC = { trunk: '#7a5232', leaf: '#4f8a4f', leaf2: '#3f7442' };
    const lanternC = [
      { string: '#d6a640', metal: '#d6a640', glass: '#c4603e', light: '#f6d58b' },
      { string: '#d6a640', metal: '#d6a640', glass: '#1e8a7a', light: '#bfe6d8' },
      { string: '#d6a640', metal: '#d6a640', glass: '#7a4c7c', light: '#e6c9e7' },
    ];
    switch (id) {
      case 'hijra': {
        // The new year's crescent over the road to Madinah.
        s += rect(0, 120, '#f0b37f') + rect(0, 40, '#e99a72') + rect(0, 16, '#d9826c');
        s += crescent(118, 48, 24, '#fff4dc', -35, 0.9) + stars([[70, 26, 3], [168, 22, 3.2], [196, 52, 2.4], [44, 54, 2.2]], '#fff4dc');
        s += shape('M0 90 Q60 74 120 86 T240 82 V120 H0 Z', '#d79f5a') + shape('M0 104 Q80 92 160 102 T240 98 V120 H0 Z', '#b8794a');
        s += camel(150, 101, 0.55, '#7a4a2a') + camel(186, 102, 0.46, '#8a5530') + palm(36, 106, 52, 4, palmC);
        break;
      }
      case 'ashura': {
        // The sea opened for Musa, a.s.: two walls of water and a dry path.
        s += rect(0, 120, '#cfe8f2') + `<circle cx="206" cy="26" r="12" fill="#fbe7a1"/>` + rect(48, 10, '#7db8da');
        s += shape('M0 50 Q16 40 32 48 T64 46 T96 50 L104 56 L92 120 H0 Z', '#2f7fb4') + shape('M240 50 Q224 40 208 48 T176 46 T144 50 L136 56 L148 120 H240 Z', '#2f7fb4');
        s += shape('M106 56 H134 L156 120 H84 Z', '#ecd59f');
        s += `<path d="M0 50 Q16 40 32 48 T64 46 T96 50 M240 50 Q224 40 208 48 T176 46 T144 50" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>`;
        s += `<path d="M8 74 Q30 66 52 74 T92 74 M4 98 Q28 90 52 98 T88 98 M232 74 Q210 66 188 74 T148 74 M236 98 Q212 90 188 98 T152 98" fill="none" stroke="#5aa3cf" stroke-width="3" stroke-linecap="round"/>`;
        s += dots([[112, 70, 1.6], [127, 84, 1.6], [114, 100, 1.8], [132, 108, 1.8]], '#d6bd82');
        break;
      }
      case 'mevlud': {
        // Madinah: the Green Dome between two minarets and the palms.
        s += rect(0, 120, '#d3ebe6') + rect(100, 20, '#eadcbf');
        const c = { wall: '#f4ecdc', shade: '#e1d5bf', trim: '#d9cbb0', roof: '#cdbf9f', finial: '#d6a640' };
        s += minaret(46, 100, 62, 9, c) + minaret(185, 100, 62, 9, c);
        s += `<rect x="62" y="72" width="116" height="28" fill="#f4ecdc"/>` + [0, 1, 2, 3, 4].map((i) => `<path d="M${73 + i * 21} 100 v-13 a6 6 0 0 1 12 0 v13 Z" fill="#d9cbb0"/>`).join('');
        s += `<rect x="100" y="56" width="40" height="17" fill="#2f8455"/>` + [0, 1, 2].map((i) => `<rect x="${104 + i * 13.5}" y="60" width="5" height="9" rx="2.5" fill="#1f6a42"/>`).join('') + `<rect x="96" y="53" width="48" height="4" fill="#2a774c"/>`;
        s += `<path d="M98 53 Q97 30 120 22 Q143 30 142 53 Z" fill="#3d9a64"/><path d="M120 22 Q134 30 136 53 H142 Q143 30 120 22 Z" fill="#348a57"/><path d="M120 22 v-7" stroke="#d6a640" stroke-width="2.4"/>`;
        s += crescent(120, 12, 4.5, '#d6a640', -90, 0.9) + palm(16, 106, 56, 4, palmC) + palm(224, 108, 50, -4, palmC);
        break;
      }
      case 'regaib': {
        // A blessed night: the mosque's windows and the minarets' balconies lit.
        s += rect(0, 120, '#1f2e4d') + rect(100, 20, '#16223b');
        s += crescent(40, 30, 11, '#f6e7b8', -25) + stars([[92, 18, 2.4], [150, 14, 2], [198, 30, 2.6], [216, 60, 2], [18, 64, 2]], '#f6e7b8');
        const c = { wall: '#e8dcc4', shade: '#d6c8ab', trim: '#f6c544', roof: '#5f6f86', finial: '#d6a640' };
        s += minaret(62, 100, 66, 8, c) + minaret(170, 100, 66, 8, c);
        s += `<path d="M66 48 Q120 72 174 48" fill="none" stroke="#a3683f" stroke-width="1"/>`;
        s += dots(alongQ(66, 48, 120, 72, 174, 48, [0.12, 0.26, 0.4, 0.54, 0.68, 0.82]).map(([x, y]) => [x, y + 2.5, 2.6]), '#f6c544');
        s += mosque(83, 100, 1.05, { wall: '#e8dcc4', dome: '#5f6f86', door: '#f2b33d' });
        break;
      }
      case 'miradz': {
        // The night journey: the Dome of the Rock under the stars.
        s += rect(0, 120, '#1d2b55') + rect(100, 20, '#2c3768');
        s += crescent(198, 32, 13, '#f6e7b8', -30) + stars([[40, 26, 3], [76, 46, 2.2], [160, 18, 2.4], [224, 62, 2.2], [22, 70, 2]], '#f6e7b8');
        s += `<rect x="66" y="72" width="108" height="28" fill="#3f78b8"/><rect x="66" y="72" width="108" height="6" fill="#d6a640"/>` + [0, 1, 2, 3].map((i) => `<path d="M${78 + i * 24} 100 v-11 a6 6 0 0 1 12 0 v11 Z" fill="#284f80"/>`).join('');
        s += `<rect x="94" y="58" width="52" height="16" fill="#2f6aa6"/><path d="M88 60 Q88 26 120 24 Q152 26 152 60 Z" fill="#e9b53c"/><path d="M120 24 v-8" stroke="#e9b53c" stroke-width="2.4"/>` + crescent(120, 12, 4.5, '#e9b53c', -90, 0.9);
        s += shape('M30 100 Q38 60 46 100 Z M194 100 Q202 56 210 100 Z', '#1f4a3a');
        break;
      }
      case 'berat': {
        // The full moon of the 15th over still water.
        s += rect(0, 120, '#24305e') + `<circle cx="120" cy="40" r="22" fill="#f6efd9"/>` + stars([[40, 22, 2.4], [70, 52, 2], [180, 20, 2.6], [212, 56, 2.2], [156, 68, 1.8]], '#f6efd9');
        s += rect(84, 36, '#1b2550') + `<rect x="104" y="90" width="32" height="3" rx="1.5" fill="#cfc9b4"/><rect x="96" y="98" width="48" height="3" rx="1.5" fill="#8d8f9e"/><rect x="108" y="106" width="24" height="3" rx="1.5" fill="#5d6488"/>`;
        const c = { wall: '#141c3a', roof: '#141c3a' };
        s += minaret(22, 84, 50, 6, c) + mosque(32, 84, 0.62, { wall: '#141c3a', dome: '#141c3a', door: '#24305e' });
        s += mosque(164, 84, 0.66, { wall: '#141c3a', dome: '#141c3a', door: '#24305e' }) + minaret(216, 84, 54, 6, c);
        break;
      }
      case 'ramazan': {
        // Lanterns on a string, the crescent and its star.
        s += rect(0, 120, '#1f2e4d') + rect(108, 12, '#16223b');
        s += crescent(116, 72, 17, '#f6e7b8', -25) + `<path d="${star5(134, 62, 5)}" fill="#f6e7b8"/>` + stars([[22, 64, 2], [218, 66, 2], [62, 100, 1.8], [182, 102, 1.8]], '#f6e7b8');
        s += `<path d="M0 6 Q120 40 240 6" fill="none" stroke="#d6a640" stroke-width="1.4"/>`;
        [
          [40, 15, 14, 0.9],
          [84, 21, 24, 1.05],
          [162, 20, 24, 1.05],
          [204, 14, 16, 0.9],
        ].forEach(([x, top, len, sc], i) => {
          s += lantern(x, top, len, sc, lanternC[i % 3]);
        });
        break;
      }
      case 'kadr': {
        // The night of the Qur'an: the open mushaf on its rahla, the sky full of stars.
        s += rect(0, 120, '#141f3d');
        s += stars(
          [
            [20, 22, 2.6],
            [52, 42, 2],
            [84, 16, 2.2],
            [34, 82, 2],
            [64, 98, 1.6],
            [160, 16, 2.4],
            [198, 36, 2.8],
            [222, 72, 2],
            [190, 96, 1.6],
            [214, 104, 2],
            [16, 106, 1.8],
            [122, 12, 1.8],
          ],
          '#f6e7b8',
        );
        s += `<circle cx="120" cy="66" r="44" fill="#1e2c52"/>`;
        s += shape('M86 112 L150 62 L158 68 L94 118 Z', '#9a6232') + shape('M154 112 L90 62 L82 68 L146 118 Z', '#b5773f');
        s += shape('M120 74 L118 38 Q96 29 68 35 L64 68 Q94 64 120 74 Z', '#1f6a4a') + shape('M120 74 L122 38 Q144 29 172 35 L176 68 Q146 64 120 74 Z', '#1f6a4a');
        s += shape('M120 70 L120 40 Q98 33 72 38 L69 65 Q96 61 120 70 Z', '#fbf3e2') + shape('M120 70 L120 40 Q142 33 168 38 L171 65 Q144 61 120 70 Z', '#f1e4c6');
        let lines = '';
        for (let i = 0; i < 5; i++) {
          const y = 45 + i * 4.6;
          lines += `M77 ${f1(y)} Q96 ${f1(y - 3.5)} 114 ${f1(y + 2.5)} M126 ${f1(y + 2.5)} Q144 ${f1(y - 3.5)} 163 ${f1(y)} `;
        }
        s += `<path d="${lines}" fill="none" stroke="#c9b48c" stroke-width="1.5" stroke-linecap="round"/>`;
        break;
      }
      case 'fitr': {
        // Bajram morning: baklava on a copper tray, tulips, the mosque.
        s += rect(0, 120, '#fde7c4') + rect(98, 22, '#f3cf9a') + `<circle cx="212" cy="26" r="13" fill="#f7c64e"/>`;
        const c = { wall: '#f6ecdc', shade: '#e2d3bd', trim: '#e2d3bd', roof: '#4f7a9a', finial: '#d6a640' };
        s += mosque(148, 98, 0.95, { wall: '#f6ecdc', dome: '#4f7a9a', door: '#a3683f' }) + minaret(222, 98, 66, 7, c);
        s += `<ellipse cx="78" cy="96" rx="62" ry="13" fill="#b8692e"/><ellipse cx="78" cy="93" rx="57" ry="10" fill="#d98b45"/>`;
        for (let r = 0; r < 2; r++) {
          for (let i = 0; i < 6 - r; i++) {
            const x = 30 + i * 16 + r * 8;
            const y = 92 - r * 8;
            s += `<path d="M${x} ${y} L${x + 8} ${y - 6} L${x + 16} ${y} L${x + 8} ${y + 6} Z" fill="${r ? '#e8b25a' : '#d49a43'}"/><path d="M${x + 5} ${y} L${x + 8} ${y - 2.6} L${x + 11} ${y} L${x + 8} ${y + 2.6} Z" fill="#6f9a4a"/>`;
          }
        }
        s += tulip(192, 120, 26, { stem: '#3f7f4a', petal: '#d9534f' }) + tulip(208, 120, 20, { stem: '#3f7f4a', petal: '#f2b33d' }) + tulip(14, 120, 24, { stem: '#3f7f4a', petal: '#e58fa4' });
        break;
      }
      case 'arefat': {
        // Mount Arafat and its pillar, pilgrims in white, the tents below.
        s += rect(0, 120, '#f3c89a') + rect(0, 30, '#eeb184') + `<circle cx="46" cy="36" r="12" fill="#fbe3b0"/>`;
        s += shape('M34 104 Q84 46 120 42 Q156 46 206 104 Z', '#b07a5c') + shape('M120 42 Q156 46 206 104 H172 Q152 66 120 42 Z', '#9c6a50');
        s += `<rect x="116" y="20" width="8" height="24" fill="#f8f4ec"/>`;
        s += dots([[96, 70, 1.8], [104, 62, 1.8], [136, 64, 1.8], [146, 74, 1.8], [88, 84, 1.8], [158, 86, 1.8], [110, 80, 1.8], [128, 90, 1.8], [72, 94, 1.8], [170, 96, 1.8], [124, 56, 1.6], [100, 94, 1.8], [146, 98, 1.8]], '#ffffff');
        s += rect(104, 16, '#e9d3b2');
        [[16, 116], [46, 118], [76, 115], [164, 117], [194, 115], [224, 118]].forEach(([x, y], i) => {
          s += `<path d="M${x - 13} ${y} L${x} ${y - 15 - (i % 2) * 3} L${x + 13} ${y} Z" fill="#fbf6ec"/><path d="M${x} ${y - 15 - (i % 2) * 3} L${x + 13} ${y} H${x + 4} Z" fill="#e6dccb"/>`;
        });
        break;
      }
      case 'adha':
      default: {
        // The Kaaba, and two sheep for the kurban on the grass.
        s += rect(0, 120, '#bfe0f0') + `<circle cx="214" cy="26" r="12" fill="#fbe7a1"/>`;
        s += `<ellipse cx="62" cy="100" rx="60" ry="12" fill="#f4f1ea"/>` + kaaba(32, 98, 0.95);
        s += shape('M96 120 Q170 88 240 102 V120 Z', '#9cc77f');
        s += sheep(116, 112, 1.15, { wool: '#fbf7ef', dark: '#5b4a3f' }) + sheep(178, 108, 0.9, { wool: '#f3ece0', dark: '#5b4a3f' });
        break;
      }
    }
    return s;
  }
  /** A day with nothing special: that night's moon over a Bosnian town asleep. Drawn wide, for the day's sheet. */
  function nightArt(age) {
    let s = `<rect width="300" height="95" fill="#1f2e4d"/>`;
    s += stars([[34, 20, 2.4], [80, 40, 1.8], [108, 14, 2], [196, 16, 2.2], [236, 40, 2.6], [270, 18, 1.8], [18, 52, 1.6], [284, 60, 1.8]], '#f6e7b8');
    s += moonShape(150, 40, 25, age, '#f6e7b8', '#2d4166');
    const dark = '#141d36';
    s += `<path d="M0 82 Q75 74 150 80 T300 78 V95 H0 Z" fill="${dark}"/>`;
    [[16, 84, 20], [44, 86, 16], [214, 84, 18], [244, 82, 22], [272, 86, 16]].forEach(([x, y, w]) => {
      s += `<rect x="${x}" y="${y - 12}" width="${w}" height="14" fill="${dark}"/><path d="M${x - 3} ${y - 12} L${x + w / 2} ${y - 23} L${x + w + 3} ${y - 12} Z" fill="${dark}"/><rect x="${x + w / 2 - 2.5}" y="${y - 8}" width="5" height="5" fill="#f2b33d"/>`;
    });
    s += minaret(186, 88, 46, 6, { wall: dark, roof: dark }) + mosque(100, 88, 0.62, { wall: dark, dome: dark, door: '#f2b33d' });
    return `<svg viewBox="0 0 300 95" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true">${s}</svg>`;
  }
  const artSvg = (id) => `<svg viewBox="0 0 240 120" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true">${eventArt(id)}</svg>`;

  const ICON = {
    left: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
    right: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    list: `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="${star8(5, 6, 3.6)}" fill="${C.gold}"/>${crescent(5, 12.5, 3.2, C.gold, -25, 0.84)}<path d="${star8(5, 19, 3.6)}" fill="${C.gold}"/><path d="M11 6h10M11 12.5h10M11 19h10" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
    star: (fill, size = 18) => `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true"><path d="${star8(10, 10, 9.4)}" fill="${fill}"/></svg>`,
    night: (fill, size = 18) => `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true">${crescent(9, 10, 8, fill, -25, 0.84)}</svg>`,
    white: (size = 14) => `<svg viewBox="0 0 16 16" width="${size}" height="${size}" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="3.5" fill="#ffffff" stroke="#b8c4d2" stroke-width="1.2"/></svg>`,
    fast: (size = 14) => `<svg viewBox="0 0 16 16" width="${size}" height="${size}" aria-hidden="true"><path d="M3 13 C3 6 7 3 13 3 C13 9 10 13 3 13 Z" fill="${C.green}"/><path d="M4 12 L10 6" stroke="#cfe8d6" stroke-width="1.2" stroke-linecap="round"/></svg>`,
  };

  function css(F, A) {
    return `
.nh { position: relative; width: 100%; height: 100%; overflow: hidden; background: ${C.bg}; color: ${C.cream};
  font: 400 18px/1.3 ${F}; user-select: none; -webkit-user-select: none; touch-action: none; -webkit-tap-highlight-color: transparent; }
.nh * { box-sizing: border-box; }
:where(.nh) button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; outline: none;
  text-align: left; -webkit-tap-highlight-color: transparent; }
.nh .ar { font-family: ${A}; direction: rtl; unicode-bidi: isolate; }
.nh [hidden] { display: none !important; }
.nh svg { display: block; }

.nh-banner { position: absolute; left: 0; right: 0; top: 0; height: 150px; overflow: hidden; }
.nh-plaque { position: absolute; left: 50%; top: 18px; transform: translateX(-50%); min-width: 360px; padding: 8px 30px 10px; border-radius: 20px;
  background: ${C.paper}; color: ${C.ink}; text-align: center; box-shadow: 0 4px 0 rgba(0,0,0,.18); }
.nh-plaque .nm { display: flex; align-items: baseline; justify-content: center; gap: 16px; white-space: nowrap; }
.nh-plaque .bs { font-weight: 600; font-size: 32px; letter-spacing: -.01em; }
.nh-plaque .ar { font-size: 26px; color: ${C.teal}; }
.nh-plaque .sub { margin-top: 2px; font-size: 16px; color: ${C.muted}; white-space: nowrap; }
.nh-arrow { position: absolute; top: 82px; width: 60px; height: 60px; border-radius: 50%; display: grid; place-items: center;
  background: ${C.paper}; color: ${C.ink}; box-shadow: 0 4px 0 rgba(0,0,0,.22); }
.nh-arrow svg { display: block; }
.nh-arrow:active { transform: translateY(3px); box-shadow: 0 1px 0 rgba(0,0,0,.22); }
.nh-arrow.off { opacity: .3; pointer-events: none; }

.nh-grid { position: absolute; left: 14px; top: 158px; width: 612px; bottom: 10px; display: flex; flex-direction: column; gap: 6px; }
.nh-week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; height: 24px; flex: none; }
.nh-week span { display: flex; align-items: center; justify-content: center; gap: 4px; font-weight: 600; font-size: 15px; color: rgba(251,243,226,.72); }
.nh-week span.fri { color: ${C.gold}; }
.nh-days { flex: 1; display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; }
.nh-cell { position: relative; border-radius: 12px; background: ${C.paper}; color: ${C.ink}; }
.nh-cell:active { transform: scale(.96); }
.nh-cell.empty { background: rgba(251,243,226,.06); pointer-events: none; }
.nh-cell.white { background: ${C.silver}; }
.nh-cell.ev { background: ${C.goldPale}; }
.nh-cell .h { position: absolute; left: 8px; top: 3px; font-weight: 600; font-size: 23px; line-height: 1.2; }
.nh-cell .mo { position: absolute; right: 6px; top: 6px; }
.nh-cell .g { position: absolute; right: 7px; bottom: 4px; font-size: 12.5px; color: ${C.muted}; white-space: nowrap; }
.nh-cell .mk { position: absolute; left: 6px; bottom: 5px; display: flex; align-items: center; gap: 2px; }
.nh-cell .td { position: absolute; left: 5px; bottom: 5px; padding: 1px 6px 2px; border-radius: 8px; background: ${C.gold}; color: ${C.goldInk};
  font-weight: 600; font-size: 11px; letter-spacing: .03em; text-transform: uppercase; }
.nh-cell.today { box-shadow: inset 0 0 0 4px ${C.gold}; }
.nh-cell.today .h { color: ${C.goldDeep}; }
.nh-cell.today .mk { left: auto; bottom: auto; right: 28px; top: 7px; }
.nh-cell.sel { box-shadow: inset 0 0 0 4px ${C.teal}; }
.nh-cell.today.sel { box-shadow: inset 0 0 0 4px ${C.gold}, inset 0 0 0 7px ${C.teal}; }

.nh-side { position: absolute; left: 640px; right: 14px; top: 158px; bottom: 10px; display: flex; flex-direction: column; gap: 8px; }
.nh-main { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 8px; }
.nh-hero { flex: none; width: 100%; height: 136px; display: flex; align-items: center; gap: 14px; padding: 12px; border-radius: 18px;
  background: ${C.panel}; color: ${C.cream}; }
.nh-hero:active { background: #233f63; }
.nh-hero .mn { width: 112px; height: 112px; flex: none; border-radius: 14px; background: #0f1d33; display: flex; flex-direction: column; align-items: center; }
.nh-hero .mn span { font-size: 12px; font-weight: 600; color: #f6e7b8; margin-top: 1px; white-space: nowrap; }
.nh-hero .tx { flex: 1; min-width: 0; }
.nh-hero .tp { display: flex; align-items: center; gap: 8px; min-width: 0; }
.nh-hero .pill { flex: none; padding: 4px 14px 5px; border-radius: 15px; background: ${C.gold}; color: ${C.goldInk}; font-weight: 600; font-size: 16px; }
.nh-hero .tag { min-width: 0; font-size: 13.5px; font-weight: 600; color: ${C.goldPale}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nh-hero .hd { margin-top: 5px; font-weight: 600; font-size: 25px; line-height: 1.15; white-space: nowrap; }
.nh-hero .ar { display: block; text-align: left; font-size: 20px; line-height: 1.45; color: ${C.goldPale}; }
.nh-hero .gd { font-size: 14.5px; color: rgba(251,243,226,.8); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.nh-ups { flex: none; height: 148px; display: flex; gap: 8px; }
.nh-up { flex: 1; min-width: 0; display: flex; flex-direction: column; border-radius: 16px; overflow: hidden; background: ${C.paper}; color: ${C.ink}; }
.nh-up:active { background: #f3ead6; }
.nh-up .art { height: 72px; flex: none; }
.nh-up .tx { padding: 6px 11px 0; }
.nh-up .do { font-weight: 600; font-size: 14.5px; line-height: 1.2; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.nh-up .n { margin-top: 1px; font-size: 14px; color: ${C.muted}; white-space: nowrap; }
.nh-up .n b { font-size: 25px; font-weight: 600; color: ${C.goldDeep}; }

.nh-all { flex: none; height: 52px; display: flex; align-items: center; gap: 10px; padding: 0 10px 0 16px; border-radius: 16px; background: ${C.teal};
  color: ${C.cream}; font-weight: 600; font-size: 19px; }
.nh-all:active { background: #18594f; }
.nh-all .ch { margin-left: auto; opacity: .8; }

.nh-sheet { position: absolute; inset: 0; border-radius: 18px; background: ${C.paper}; color: ${C.ink}; overflow-x: hidden; overflow-y: auto;
  touch-action: pan-y; overscroll-behavior: contain; scrollbar-width: none; }
.nh-sheet::-webkit-scrollbar, .nh-cards::-webkit-scrollbar { display: none; }
.nh-sheet .art { height: 112px; }
.nh-sheet .bd { padding: 10px 16px 16px; }
.nh-sep { margin-top: 10px; border-top: 2px solid #efe3c6; }
.nh-sheet .lb { font-weight: 600; font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: ${C.muted}; }
.nh-sheet .hd { font-weight: 600; font-size: 24px; line-height: 1.2; margin-top: 2px; }
.nh-sheet .arl { display: block; text-align: left; font-size: 19px; line-height: 1.5; color: ${C.teal}; }
.nh-sheet .gd { font-size: 15px; color: ${C.muted}; }
.nh-x { position: absolute; right: 8px; top: 8px; width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center;
  background: ${C.paper}; color: ${C.ink}; box-shadow: 0 2px 0 rgba(0,0,0,.16); }
.nh-x:active { background: #efe3c6; }
.nh-note { display: flex; gap: 8px; align-items: flex-start; margin-top: 8px; font-size: 15px; line-height: 1.3; }
.nh-note svg { flex: none; margin-top: 1px; }
.nh-ev { margin-top: 8px; }
.nh-ev .t { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 21px; line-height: 1.2; }
.nh-ev .t svg { flex: none; }
.nh-ev .w { margin-top: 3px; font-size: 14px; font-weight: 600; color: ${C.terra}; }
.nh-ev .cd { display: inline-block; margin-top: 7px; padding: 4px 12px 5px; border-radius: 13px; background: ${C.gold}; color: ${C.goldInk}; font-weight: 600; font-size: 15px; }
.nh-ev .p { margin-top: 7px; font-size: 15.5px; line-height: 1.36; }
.nh-ev .gr { margin-top: 7px; font-weight: 600; font-size: 16px; color: ${C.teal}; }

.nh-legend { flex: none; display: flex; flex-wrap: wrap; gap: 3px 12px; font-size: 12.5px; color: rgba(251,243,226,.75); }
.nh-legend span { display: inline-flex; align-items: center; gap: 4px; }
.nh-src { flex: none; font-size: 11px; line-height: 1.25; color: rgba(251,243,226,.5); }

.nh-lv { position: absolute; left: 14px; right: 14px; top: 158px; bottom: 10px; display: flex; flex-direction: column; gap: 8px; }
.nh-lv .bar { flex: none; height: 52px; display: flex; align-items: center; gap: 16px; }
.nh-back { height: 52px; display: flex; align-items: center; gap: 2px; padding: 0 22px 0 10px; border-radius: 26px; background: ${C.paper}; color: ${C.ink};
  font-weight: 600; font-size: 18px; box-shadow: 0 3px 0 rgba(0,0,0,.2); }
.nh-back:active { transform: translateY(2px); box-shadow: 0 1px 0 rgba(0,0,0,.2); }
.nh-lv .ttl { font-size: 15px; color: rgba(251,243,226,.75); }
.nh-cards { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; touch-action: pan-y; overscroll-behavior: contain; scrollbar-width: none;
  display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-content: start; }
.nh-ec { position: relative; height: 112px; display: flex; gap: 12px; padding-right: 12px; border-radius: 16px; overflow: hidden;
  background: ${C.paper}; color: ${C.ink}; }
.nh-ec:active { background: #f3ead6; }
.nh-ec .art { width: 150px; flex: none; }
.nh-ec .tx { flex: 1; min-width: 0; display: flex; flex-direction: column; padding: 9px 0 9px; }
.nh-ec .n { padding-right: 92px; font-weight: 600; font-size: 19px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nh-ec .l { margin-top: 3px; font-size: 14px; line-height: 1.28; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.nh-ec .d { margin-top: auto; font-size: 12.5px; color: ${C.muted}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nh-ec .c { position: absolute; right: 10px; top: 9px; padding: 3px 10px 4px; border-radius: 11px; background: #efe3c6; font-weight: 600; font-size: 13px; white-space: nowrap; }
.nh-ec .c.soon { background: ${C.gold}; color: ${C.goldInk}; }
.nh-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 40px; text-align: center; font-size: 22px; }
`;
  }

  // ------------------------------------------------------------ app --

  NNApps.register({
    id: 'hijri',
    // Paper sounds: this is a calendar on the wall.
    voice: 'quran',
    mount(el, ctx) {
      const { sound, palette } = ctx;
      const ARABIC = '"DejaVu Sans", "FreeSerif", sans-serif';
      const ac = new AbortController();
      const on = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: ac.signal });
      let disposed = false;
      let midnight = 0;
      let unswipe = 0;

      const make = (tag, cls, parent, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        if (parent) parent.appendChild(n);
        return n;
      };
      const handlers = new WeakMap();
      const button = (cls, parent, html, fn) => {
        const b = make('button', cls, parent);
        b.type = 'button';
        if (html) b.innerHTML = html;
        if (fn) handlers.set(b, fn);
        return b;
      };

      const root = make('div', 'nh', el);
      make('style', '', root).textContent = css(palette.font, ARABIC);
      on(root, 'contextmenu', (e) => e.preventDefault());
      let swiped = false;
      on(root, 'click', (e) => {
        if (swiped) return;
        for (let n = e.target; n && n !== root; n = n.parentNode) {
          const fn = handlers.get(n);
          if (fn) {
            fn(e);
            return;
          }
        }
      });

      const fmt = makeFormat();
      if (!fmt) {
        make('div', 'nh-msg', root, 'Ovaj preglednik nema hidžretski kalendar.');
        return () => {
          disposed = true;
          ac.abort();
          root.remove();
        };
      }
      const cal = calendar(fmt);

      // ------------------------------------------------------ state --

      let today = null; // { date, y, m, d }
      let view = null; // the month shown: { y, m }
      let detail = null; // the day open on the right: { y, m, d }, or null
      let mode = 'month'; // 'month' or 'list' (Važni dani)

      function readToday() {
        const now = new Date();
        const date = noon(now.getFullYear(), now.getMonth(), now.getDate());
        today = { date, ...cal.hijriOf(date) };
      }

      // ------------------------------------------------------- days --

      /** The Hijri day an event falls on in year hy, its date, and for a night the evening before. */
      function occurrence(ev, hy) {
        const start = cal.monthStart(hy, ev.m);
        let d = ev.d;
        if (ev.firstFriday) {
          d = 1;
          while (addDays(start, d - 1).getDay() !== 5) d++;
        }
        const date = addDays(start, d - 1);
        const eve = ev.night ? addDays(date, -1) : date;
        return { ev, y: hy, m: ev.m, d, date, eve };
      }
      /** The next time each event comes (today counts), soonest first. */
      function upcoming() {
        return EVENTS.map((ev) => {
          let o = occurrence(ev, today.y);
          if (daysBetween(today.date, o.eve) < 0) o = occurrence(ev, today.y + 1);
          o.left = daysBetween(today.date, o.eve);
          return o;
        }).sort((a, b) => a.left - b.left);
      }
      // Every event of the Hijri years around hy, by the day it is kept on: a
      // night on the evening before, as the Takvim lists it.
      const markCache = new Map();
      function markMap(hy) {
        let map = markCache.get(hy);
        if (map) return map;
        map = new Map();
        for (const y of [hy - 1, hy, hy + 1]) {
          for (const ev of EVENTS) {
            const o = occurrence(ev, y);
            const k = dayNumber(o.eve);
            if (!map.has(k)) map.set(k, []);
            map.get(k).push(o);
          }
        }
        markCache.set(hy, map);
        return map;
      }
      const marksOn = (date) => markMap(cal.hijriOf(date).y).get(dayNumber(date)) || [];
      /** What can be said about fasting on a day: Ramadan, Eid, white day, Monday or Thursday. */
      function fasting(hm, hd, weekday) {
        if (hm === 9) return { ramadan: true };
        if ((hm === 10 && hd === 1) || (hm === 12 && hd >= 10 && hd <= 13)) return { eid: true };
        return { white: hd >= 13 && hd <= 15, mon: weekday === 1, thu: weekday === 4 };
      }

      const gregLong = (date) => `${WEEKDAYS[date.getDay()]}, ${date.getDate()}. ${GREG_OF[date.getMonth()]} ${date.getFullYear()}.`;
      const gregEvening = (date) => `${gregLong(date).replace(/\.$/, '')}, navečer`;
      const hijriLong = (hy, hm, hd) => `${hd}. ${MONTHS[hm - 1].toLowerCase()} ${hy}.`;
      const hijriAr = (hy, hm, hd) => `${arNum(hd)} ${MONTHS_AR[hm - 1]} ${arNum(hy)}`;
      /** When an event is kept: the day, or the evening before for a night. */
      const whenText = (o) => (o.ev.night ? `Noć ${o.ev.nightOf}: ${gregEvening(o.eve)}` : gregLong(o.date));
      function leftPill(o) {
        if (o.left === 0) return o.ev.night ? 'večeras' : 'danas';
        if (o.left === 1) return o.ev.night ? 'sutra navečer' : 'sutra';
        return `za ${o.left} ${dana(o.left)}`;
      }
      function countdown(o) {
        if (o.left === 0) return o.ev.night ? 'Večeras!' : 'Danas!';
        if (o.left === 1) return o.ev.night ? 'Sutra navečer' : 'Sutra';
        return `Do ${o.ev.gen} još ${o.left} ${dana(o.left)}`;
      }

      // ------------------------------------------------------- dom --

      const bannerBox = make('div', 'nh-banner', root);
      let bannerMonth = 0;
      const plaque = make('div', 'nh-plaque', root);
      const prevBtn = button('nh-arrow', root, ICON.left, () => go(-1));
      prevBtn.style.left = '16px';
      const nextBtn = button('nh-arrow', root, ICON.right, () => go(1));
      nextBtn.style.right = '16px';

      const grid = make('div', 'nh-grid', root);
      const week = make('div', 'nh-week', grid);
      const days = make('div', 'nh-days', grid);

      const side = make('div', 'nh-side', root);
      const main = make('div', 'nh-main', side);
      const hero = button('nh-hero', main, '', () => {
        sound.ui.tap();
        showDay(today.y, today.m, today.d);
      });
      const ups = make('div', 'nh-ups', main);
      const allBtn = button('nh-all', main, `${ICON.list}<span>Važni dani</span><span class="ch">${ICON.right}</span>`, () => {
        sound.ui.open();
        mode = 'list';
        render();
      });
      const sheet = make('div', 'nh-sheet', main);
      const closeBtn = button('nh-x', main, ICON.close, () => {
        sound.ui.close();
        detail = null;
        renderGrid();
        renderSide();
      });
      const legend = make('div', 'nh-legend', side);
      legend.innerHTML = `<span>${ICON.star(C.gold, 14)}važan dan</span><span>${ICON.night(C.gold, 14)}mubarek noć</span><span>${ICON.white(13)}bijeli dani</span><span>${ICON.fast(14)}sunnet-post (pon. i čet.)</span><span>${cellMoon(14.8, 14)}mjesec te noći</span>`;
      make('div', 'nh-src', side, 'Kalendar Umm al-Qura. Islamska zajednica u BiH ponekad ima dan razlike.');

      const lv = make('div', 'nh-lv', root);
      const bar = make('div', 'bar', lv);
      button('nh-back', bar, `${ICON.left}<span>Kalendar</span>`, () => {
        sound.ui.back();
        mode = 'month';
        render();
      });
      make('span', 'ttl', bar, 'Najbliži su prvi. Dodirni jedan da ga vidiš u kalendaru.');
      const cards = make('div', 'nh-cards', lv);

      // ---------------------------------------------------- render --

      const MAX_AWAY = 36; // months either side of today

      function monthsAway(v) {
        return v.y * 12 + v.m - (today.y * 12 + today.m);
      }

      function go(dir) {
        const away = monthsAway(view) + dir;
        if (Math.abs(away) > MAX_AWAY) return;
        sound.fx.rustle({ vol: 0.17, dur: 0.24, up: dir > 0 });
        view = cal.norm(view.y, view.m + dir);
        detail = null;
        render();
      }

      /** Opens a day on the right, turning the calendar to its month. */
      function showDay(y, m, d) {
        mode = 'month';
        view = { y, m };
        detail = { y, m, d };
        render();
      }
      function showEvent(o) {
        sound.ui.tap();
        const h = cal.hijriOf(o.eve);
        showDay(h.y, h.m, h.d);
      }

      function renderHead() {
        if (bannerMonth !== view.m) {
          bannerMonth = view.m;
          bannerBox.innerHTML = banner(view.m);
        }
        plaque.innerHTML = '';
        if (mode === 'list') {
          make('div', 'nm', plaque).appendChild(make('span', 'bs', null, 'Važni dani'));
          make('div', 'sub', plaque, 'Mubarek dani i noći u godini');
          return;
        }
        const start = cal.monthStart(view.y, view.m);
        const end = addDays(start, cal.monthLength(view.y, view.m) - 1);
        const a =
          start.getMonth() === end.getMonth()
            ? `${GREG[start.getMonth()]} ${start.getFullYear()}`
            : start.getFullYear() === end.getFullYear()
              ? `${GREG[start.getMonth()]} – ${GREG[end.getMonth()]} ${end.getFullYear()}`
              : `${GREG[start.getMonth()]} ${start.getFullYear()} – ${GREG[end.getMonth()]} ${end.getFullYear()}`;
        const nm = make('div', 'nm', plaque);
        make('span', 'bs', nm, MONTHS[view.m - 1]);
        const ar = make('span', 'ar', nm, MONTHS_AR[view.m - 1]);
        ar.lang = 'ar';
        make('div', 'sub', plaque, `${view.y}. h. g.  ·  ${a}`);
        prevBtn.classList.toggle('off', monthsAway(view) <= -MAX_AWAY);
        nextBtn.classList.toggle('off', monthsAway(view) >= MAX_AWAY);
      }

      function renderGrid() {
        week.innerHTML = '';
        [1, 2, 3, 4, 5, 6, 0].forEach((wd) => {
          const sp = make('span', wd === 5 ? 'fri' : '', week, WEEKDAYS_SHORT[wd]);
          if ((wd === 1 || wd === 4) && view.m !== 9) sp.insertAdjacentHTML('beforeend', ICON.fast(12));
        });
        days.innerHTML = '';
        const start = cal.monthStart(view.y, view.m);
        const len = cal.monthLength(view.y, view.m);
        const offset = (start.getDay() + 6) % 7;
        const rows = Math.ceil((offset + len) / 7);
        days.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
        const marks = markMap(view.y);
        for (let i = 0; i < offset; i++) make('div', 'nh-cell empty', days);
        for (let d = 1; d <= len; d++) {
          const date = addDays(start, d - 1);
          const isToday = today.y === view.y && today.m === view.m && today.d === d;
          const isOpen = !!detail && detail.y === view.y && detail.m === view.m && detail.d === d;
          const ms = marks.get(dayNumber(date)) || [];
          const fast = fasting(view.m, d, date.getDay());
          let cls = 'nh-cell';
          if (fast.white) cls += ' white';
          if (ms.length) cls += ' ev';
          if (isToday) cls += ' today';
          if (isOpen) cls += ' sel';
          const b = button(cls, days, `<span class="mo">${cellMoon(moonAge(date))}</span>`, () => {
            sound.ui.tap();
            detail = isOpen ? null : { y: view.y, m: view.m, d };
            renderGrid();
            renderSide();
          });
          make('span', 'h', b, String(d));
          const g = make('span', 'g', b, d === 1 || date.getDate() === 1 ? `${date.getDate()}. ${GREG_SHORT[date.getMonth()]}` : String(date.getDate()));
          if (date.getDate() === 1) g.style.fontWeight = '600';
          if (ms.length) {
            const mk = make('span', 'mk', b);
            ms.forEach((o) => mk.insertAdjacentHTML('beforeend', o.ev.night ? ICON.night(C.goldDeep, 16) : ICON.star(C.gold, 16)));
          }
          if (isToday) make('span', 'td', b, 'danas');
        }
        for (let i = offset + len; i < rows * 7; i++) make('div', 'nh-cell empty', days);
      }

      /** A short word under "Danas" about today: tonight's blessed night, the day of Ramadan, a fast. */
      function todayTag() {
        const ms = marksOn(today.date);
        if (ms.length) return ms[0].ev.night ? `Večeras: ${ms[0].ev.name}` : ms[0].ev.name;
        const f = fasting(today.m, today.d, today.date.getDay());
        if (f.ramadan) return `${today.d}. dan ramazana`;
        if (f.eid) return 'Bajram';
        if (f.white) return 'Bijeli dan: sunnet-post';
        if (f.mon || f.thu) return 'Sunnet-post';
        if (today.date.getDay() === 5) return 'Džuma';
        return '';
      }

      function renderHero() {
        const age = moonAge(today.date);
        hero.innerHTML = `<div class="mn">${bigMoon(age)}<span>${moonName(age)}</span></div>`;
        const tx = make('div', 'tx', hero);
        const tp = make('div', 'tp', tx);
        make('span', 'pill', tp, 'Danas');
        const tag = todayTag();
        if (tag) make('span', 'tag', tp, tag);
        make('div', 'hd', tx, hijriLong(today.y, today.m, today.d));
        const ar = make('div', 'ar', tx, hijriAr(today.y, today.m, today.d));
        ar.lang = 'ar';
        make('div', 'gd', tx, gregLong(today.date));
      }

      function renderUps() {
        ups.innerHTML = '';
        upcoming()
          .filter((o) => o.ev.big)
          .slice(0, 2)
          .forEach((o) => {
            const b = button('nh-up', ups, `<div class="art">${artSvg(o.ev.id)}</div>`, () => showEvent(o));
            const tx = make('div', 'tx', b);
            if (o.left <= 1) {
              make('div', 'do', tx, o.ev.name);
              make('div', 'n', tx).innerHTML = `<b>${o.left ? 'Sutra!' : 'Danas!'}</b>`;
            } else {
              make('div', 'do', tx, `Do ${o.ev.gen}`);
              make('div', 'n', tx).innerHTML = `još <b>${o.left}</b> ${dana(o.left)}`;
            }
          });
      }

      function noteRow(parent, icon, text) {
        const row = make('div', 'nh-note', parent);
        row.innerHTML = icon;
        make('span', '', row, text);
      }

      function eventBlock(parent, o) {
        const box = make('div', 'nh-ev', parent);
        const tt = make('div', 't', box);
        tt.innerHTML = o.ev.night ? ICON.night(C.goldDeep, 24) : ICON.star(C.gold, 24);
        make('span', '', tt, o.ev.name);
        make('div', 'w', box, whenText(o));
        const left = daysBetween(today.date, o.eve);
        if (left >= 0) make('div', 'cd', box, countdown({ ...o, left }));
        make('div', 'p', box, o.ev.text);
        if (left === 0 && (o.ev.id === 'fitr' || o.ev.id === 'adha')) make('div', 'gr', box, 'Bajram šerif mubarek olsun!');
        if (left === 0 && o.ev.id === 'ramazan') make('div', 'gr', box, 'Ramazan šerif mubarek olsun!');
      }

      function renderSheet() {
        sheet.innerHTML = '';
        sheet.scrollTop = 0;
        const { y, m, d } = detail;
        const date = addDays(cal.monthStart(y, m), d - 1);
        const isToday = dayNumber(date) === dayNumber(today.date);
        const ms = marksOn(date);
        const age = moonAge(date);
        make('div', 'art', sheet).innerHTML = ms.length ? artSvg(ms[0].ev.id) : nightArt(age);
        const bd = make('div', 'bd', sheet);
        make('div', 'lb', bd, isToday ? 'Danas' : 'Odabrani dan');
        make('div', 'hd', bd, hijriLong(y, m, d));
        const ar = make('div', 'arl ar', bd, hijriAr(y, m, d));
        ar.lang = 'ar';
        make('div', 'gd', bd, gregLong(date));
        ms.forEach((o) => eventBlock(bd, o));
        if (ms.length) make('div', 'nh-sep', bd);
        noteRow(bd, cellMoon(age, 18), `Mjesec ${isToday ? 'večeras' : 'te večeri'}: ${moonName(age)}`);
        const f = fasting(m, d, date.getDay());
        if (f.ramadan) noteRow(bd, ICON.fast(16), `${d}. dan ramazana: dan posta.`);
        if (f.eid) noteRow(bd, ICON.star(C.gold, 16), 'Bajram: ovaj dan se ne posti.');
        if (f.white) noteRow(bd, ICON.white(16), 'Bijeli dan (13., 14. i 15. u mjesecu): sunnet je postiti. Mjesec je tada pun i noći su svijetle.');
        if (f.mon) noteRow(bd, ICON.fast(16), 'Ponedjeljkom je sunnet postiti.');
        if (f.thu) noteRow(bd, ICON.fast(16), 'Četvrtkom je sunnet postiti.');
        if (date.getDay() === 5) noteRow(bd, ICON.star(C.teal, 16), 'Petak: dan džume.');
        if (isToday) {
          const next = upcoming().find((o) => o.left > 0);
          if (next) noteRow(bd, next.ev.night ? ICON.night(C.goldDeep, 16) : ICON.star(C.gold, 16), `Sljedeći važan dan: ${next.ev.name}, ${leftPill(next)}.`);
        }
      }

      function renderSide() {
        const open = !!detail;
        hero.hidden = open;
        ups.hidden = open;
        allBtn.hidden = open;
        sheet.hidden = !open;
        closeBtn.hidden = !open;
        if (open) renderSheet();
        else {
          renderHero();
          renderUps();
        }
      }

      function renderList() {
        cards.innerHTML = '';
        upcoming().forEach((o) => {
          const b = button('nh-ec', cards, `<div class="art">${artSvg(o.ev.id)}</div>`, () => showEvent(o));
          const tx = make('div', 'tx', b);
          make('div', 'n', tx, o.ev.name);
          make('div', 'l', tx, o.ev.line);
          make('div', 'd', tx, o.ev.night ? gregEvening(o.eve) : `${gregLong(o.date)}  ·  ${o.d}. ${MONTHS[o.m - 1].toLowerCase()}`);
          make('span', o.left <= 30 ? 'c soon' : 'c', b, leftPill(o));
        });
        cards.scrollTop = 0;
      }

      function render() {
        const list = mode === 'list';
        grid.hidden = list;
        side.hidden = list;
        prevBtn.hidden = list;
        nextBtn.hidden = list;
        lv.hidden = !list;
        renderHead();
        if (list) renderList();
        else {
          renderGrid();
          renderSide();
        }
      }

      // A sideways swipe on the month turns it.
      let swipe = null;
      on(grid, 'pointerdown', (e) => {
        swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
      });
      on(grid, 'pointerup', (e) => {
        if (!swipe || swipe.id !== e.pointerId) return;
        const dx = e.clientX - swipe.x;
        const dy = e.clientY - swipe.y;
        swipe = null;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          swiped = true;
          clearTimeout(unswipe);
          unswipe = setTimeout(() => {
            swiped = false;
          }, 0);
          go(dx < 0 ? 1 : -1);
        }
      });
      on(grid, 'pointercancel', () => {
        swipe = null;
      });

      ctx.onBack(() => {
        if (mode === 'list') {
          sound.ui.back();
          mode = 'month';
          render();
          return true;
        }
        if (detail) {
          sound.ui.close();
          detail = null;
          renderGrid();
          renderSide();
          return true;
        }
        if (view.y === today.y && view.m === today.m) return false;
        sound.ui.back();
        view = { y: today.y, m: today.m };
        render();
        return true;
      });

      /** One timer, at the next midnight: a new day, a new "today". */
      function atMidnight() {
        const now = new Date();
        const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
        midnight = setTimeout(() => {
          if (disposed) return;
          const was = today;
          readToday();
          if (view.y === was.y && view.m === was.m) view = { y: today.y, m: today.m };
          render();
          atMidnight();
        }, Math.max(1000, next - now));
      }

      readToday();
      view = { y: today.y, m: today.m };
      render();
      atMidnight();

      return () => {
        disposed = true;
        clearTimeout(midnight);
        clearTimeout(unswipe);
        ac.abort();
        root.remove();
        ctx.setBusy(false);
      };
    },
  });
})();

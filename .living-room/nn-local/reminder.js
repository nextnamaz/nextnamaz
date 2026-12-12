/*
 * The reminder: a calm card over the prayer screen with an ayah or a hadith,
 * in Bosnian, large enough to read from the sofa.
 *
 *   NNReminder.show({ allowed, sound, auto }) -> close()
 *   NNReminder.isOpen()
 *   NNReminder.close()
 *
 * A tap (auto false) always brings an ayah, recited by al-Husary when sound
 * and allowed are not false. It stays until the recitation ends plus 25 s,
 * at least 45 s, or until it is tapped.
 * Automatic (auto true) brings an ayah or a hadith, never with audio, and
 * stays 40 s.
 *
 * Each pool shows every item once before any comes back (localStorage).
 * A tap on the card only closes it; games.js counts that tap too, so four
 * quick taps still open the catalog. No loops: a few timers, all cleared on
 * close, and nothing is left in the page afterwards.
 */
(() => {
  'use strict';
  if (window.NNReminder) return;

  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';
  const ARABIC = '"DejaVu Sans", "Noto Naskh Arabic", "Amiri", sans-serif';
  const NAVY = '#070b1c';
  const PANEL = '#0e1530';
  const AMBER = '#f2b33d';
  const INK = '#f2f4fa';
  const DIM = '#8f98b3';
  const AUDIO = 'https://everyayah.com/data/Husary_128kbps/';
  const Z = 2147482900; // over the prayer screen, under the catalog
  // Short: it hides itself (the owner: it doesn't need to stay forever).
  const TAP_MIN_MS = 15000;
  const TAP_AFTER_AUDIO_MS = 6000;
  const AUTO_MS = 15000;
  const STALL_MS = 12000;
  const MAX_MS = 60000;

  // Ayat: short, whole verses, so the recitation matches the words.
  // [surah, first, last, surah name, Arabic, Bosnian]
  const AYAT = [
    [1, 2, 2, 'El-Fatiha', 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ', 'Hvala Allahu, Gospodaru svjetova!'],
    [1, 5, 5, 'El-Fatiha', 'إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ', 'Samo Tebi ibadet činimo i samo od Tebe pomoć tražimo.'],
    [2, 152, 152, 'El-Bekare', 'فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ', 'Spominjite Mene, i Ja ću se vas sjećati. Zahvaljujte Mi i ne budite nezahvalni!'],
    [2, 153, 153, 'El-Bekare', 'يَا أَيُّهَا الَّذِينَ آمَنُوا اسْتَعِينُوا بِالصَّبْرِ وَالصَّلَاةِ إِنَّ اللَّهَ مَعَ الصَّابِرِينَ', 'O vjernici, pomozite se strpljenjem i namazom! Allah je, zaista, uz strpljive.'],
    [2, 201, 201, 'El-Bekare', 'وَمِنْهُمْ مَنْ يَقُولُ رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ', 'A ima onih koji mole: „Gospodaru naš, podaj nam dobro i na ovom i na onom svijetu, i sačuvaj nas vatre!“'],
    [4, 28, 28, 'En-Nisa', 'يُرِيدُ اللَّهُ أَنْ يُخَفِّفَ عَنْكُمْ وَخُلِقَ الْإِنْسَانُ ضَعِيفًا', 'Allah želi da vam olakša, a čovjek je stvoren slab.'],
    [11, 115, 115, 'Hud', 'وَاصْبِرْ فَإِنَّ اللَّهَ لَا يُضِيعُ أَجْرَ الْمُحْسِنِينَ', 'I budi strpljiv! Allah, zaista, neće uskratiti nagradu onima koji dobro čine.'],
    [13, 28, 28, "Er-Ra'd", 'الَّذِينَ آمَنُوا وَتَطْمَئِنُّ قُلُوبُهُمْ بِذِكْرِ اللَّهِ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ', 'Oni koji vjeruju, i čija se srca smiruju kad se Allah spomene. A srca se, zaista, smiruju kad se Allah spominje!'],
    [16, 128, 128, 'En-Nahl', 'إِنَّ اللَّهَ مَعَ الَّذِينَ اتَّقَوْا وَالَّذِينَ هُمْ مُحْسِنُونَ', 'Allah je, zaista, s onima koji Ga se boje i koji dobro čine.'],
    [17, 24, 24, 'El-Isra', 'وَاخْفِضْ لَهُمَا جَنَاحَ الذُّلِّ مِنَ الرَّحْمَةِ وَقُلْ رَبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا', 'Budi prema roditeljima blag i ponizan, i reci: „Gospodaru moj, smiluj im se, kao što su oni mene odgajali dok sam bio malen!“'],
    [20, 25, 28, 'Ta-Ha', 'قَالَ رَبِّ اشْرَحْ لِي صَدْرِي ۝ وَيَسِّرْ لِي أَمْرِي ۝ وَاحْلُلْ عُقْدَةً مِنْ لِسَانِي ۝ يَفْقَهُوا قَوْلِي', '„Gospodaru moj“, reče Musa, „otvori mi grudi, olakšaj mi zadatak i odriješi uzao s jezika moga, da bi razumjeli govor moj.“'],
    [21, 107, 107, 'El-Enbija', 'وَمَا أَرْسَلْنَاكَ إِلَّا رَحْمَةً لِلْعَالَمِينَ', 'A tebe, Muhammede, poslali smo samo kao milost svim svjetovima.'],
    [33, 41, 42, 'El-Ahzab', 'يَا أَيُّهَا الَّذِينَ آمَنُوا اذْكُرُوا اللَّهَ ذِكْرًا كَثِيرًا ۝ وَسَبِّحُوهُ بُكْرَةً وَأَصِيلًا', 'O vjernici, često Allaha spominjite i ujutro i navečer Ga slavite!'],
    [47, 7, 7, 'Muhammed', 'يَا أَيُّهَا الَّذِينَ آمَنُوا إِنْ تَنْصُرُوا اللَّهَ يَنْصُرْكُمْ وَيُثَبِّتْ أَقْدَامَكُمْ', 'O vjernici, ako Allahovu vjeru pomognete, i On će vama pomoći i korake vaše učvrstiti.'],
    [49, 10, 10, 'El-Hudžurat', 'إِنَّمَا الْمُؤْمِنُونَ إِخْوَةٌ فَأَصْلِحُوا بَيْنَ أَخَوَيْكُمْ وَاتَّقُوا اللَّهَ لَعَلَّكُمْ تُرْحَمُونَ', 'Vjernici su samo braća, zato mirite braću svoju i bojte se Allaha, da biste milost zaslužili.'],
    [51, 56, 56, 'Ez-Zarijat', 'وَمَا خَلَقْتُ الْجِنَّ وَالْإِنْسَ إِلَّا لِيَعْبُدُونِ', 'Džine i ljude stvorio sam samo zato da Mi ibadet čine.'],
    [55, 13, 13, 'Er-Rahman', 'فَبِأَيِّ آلَاءِ رَبِّكُمَا تُكَذِّبَانِ', 'Pa koju blagodat Gospodara svoga poričete?'],
    [67, 1, 1, 'El-Mulk', 'تَبَارَكَ الَّذِي بِيَدِهِ الْمُلْكُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ', 'Uzvišen je Onaj u čijoj je ruci vlast, i On sve može!'],
    [93, 11, 11, 'Ed-Duha', 'وَأَمَّا بِنِعْمَةِ رَبِّكَ فَحَدِّثْ', 'A o blagodati Gospodara svoga pričaj!'],
    [94, 5, 6, 'El-Inširah', 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا ۝ إِنَّ مَعَ الْعُسْرِ يُسْرًا', 'Pa, uistinu, s teškoćom je i olakšanje. Uistinu, s teškoćom je i olakšanje!'],
    [99, 7, 8, 'Ez-Zelzele', 'فَمَنْ يَعْمَلْ مِثْقَالَ ذَرَّةٍ خَيْرًا يَرَهُ ۝ وَمَنْ يَعْمَلْ مِثْقَالَ ذَرَّةٍ شَرًّا يَرَهُ', 'Ko uradi koliko trun dobra, vidjet će ga. A ko uradi koliko trun zla, vidjet će ga.'],
    [112, 1, 4, 'El-Ihlas', 'قُلْ هُوَ اللَّهُ أَحَدٌ ۝ اللَّهُ الصَّمَدُ ۝ لَمْ يَلِدْ وَلَمْ يُولَدْ ۝ وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ', 'Reci: „On je Allah, Jedan! Allah je Utočište svakome. Nije rodio i rođen nije, i niko Mu ravan nije!“'],
  ].map(([surah, from, to, name, ar, bs]) => ({
    id: `q${surah}:${from}`,
    kind: 'ayah',
    surah,
    from,
    to,
    ar,
    bs,
    source: `Kur'an, ${name}, ${from === to ? from : `${from}–${to}`}`,
  }));

  // Hadith: authentic, well known, short. [lead, text, source]
  const SAID = 'Poslanik a.s. je rekao:';
  const HADITH = [
    [SAID, 'Djela se vrednuju prema namjerama.', 'Buharija, 1'],
    [SAID, 'Niko od vas neće biti pravi vjernik dok ne bude želio svome bratu ono što želi sebi.', 'Buharija, 13'],
    [SAID, 'Ko vjeruje u Allaha i Sudnji dan, neka govori dobro ili neka šuti.', 'Buharija, 6018'],
    [SAID, 'Najbolji među vama je onaj ko nauči Kur\'an i druge ga podučava.', 'Buharija, 5027'],
    ['Čovjek je zamolio Poslanika a.s. za savjet, a on mu je rekao:', 'Ne ljuti se!', 'Buharija, 6116'],
    [SAID, 'Nije jak onaj ko druge obara, nego je jak onaj ko se savlada kad se naljuti.', 'Buharija, 6114'],
    [SAID, 'Lijepa riječ je sadaka.', 'Buharija, 2989'],
    [SAID, 'Svako dobro djelo je sadaka.', 'Buharija, 6021'],
    [SAID, 'Ko nije milostiv prema ljudima, ni Allah neće biti milostiv prema njemu.', 'Buharija, 7376'],
    [SAID, 'Allahu su najdraža djela ona koja se redovno čine, makar bila i mala.', 'Buharija, 6464'],
    [SAID, 'Olakšavajte, a ne otežavajte. Radujte ljude, a ne odbijajte ih.', 'Buharija, 69'],
    [SAID, 'Dvije riječi su lahke na jeziku, teške na vagi i drage Milostivom: subhanallahi ve bihamdihi, subhanallahil-azim.', 'Buharija, 6406'],
    [SAID, 'Vjernik je vjerniku kao građevina čiji dijelovi jedni druge drže.', 'Buharija, 481'],
    [SAID, 'Najbolji od vas su oni najljepšeg ahlaka.', 'Buharija, 3559'],
    ['Poslanik a.s. je rekao jednom dječaku:', 'Dijete, spomeni Allahovo ime, jedi desnom rukom i jedi ispred sebe.', 'Buharija, 5376'],
    ['Upitan ko najviše zaslužuje našu pažnju, Poslanik a.s. je rekao:', 'Tvoja majka, pa tvoja majka, pa tvoja majka, pa tvoj otac.', 'Buharija, 5971'],
    [SAID, 'Čistoća je pola vjere.', 'Muslim, 223'],
    [SAID, 'Ko krene putem tražeći znanje, Allah će mu olakšati put do Dženneta.', 'Muslim, 2699'],
    [SAID, 'Allah ne gleda u vaš izgled i vaš imetak, nego gleda u vaša srca i vaša djela.', 'Muslim, 2564'],
    [SAID, 'Allahu su najdraže četiri riječi: subhanallah, elhamdulillah, la ilahe illallah i Allahu ekber.', 'Muslim, 2137'],
    [SAID, 'Hoćete li da vas uputim na nešto čime ćete se zavoljeti? Širite selam među sobom.', 'Muslim, 54'],
    [SAID, 'Allah je lijep i voli ljepotu.', 'Muslim, 91'],
    [SAID, 'Tvoj osmijeh bratu je sadaka.', 'Tirmizi, 1956'],
  ].map(([lead, bs, source], i) => ({ id: `h${i}:${source}`, kind: 'hadith', lead, bs: `„${bs}“`, source }));

  // ------------------------------------------------------------ helpers --

  const read = (key, fallback) => {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v === null || v === undefined ? fallback : v;
    } catch {
      return fallback;
    }
  };
  const write = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* not kept; the next one may repeat */
    }
  };

  /** A random item this pool hasn't shown yet; once all have, start again. */
  function pick(pool, key) {
    const seen = new Set(Array.isArray(read(key, [])) ? read(key, []) : []);
    let left = pool.filter((it) => !seen.has(it.id));
    const last = read(`${key}-last`, '');
    if (!left.length) {
      seen.clear();
      left = pool.filter((it) => it.id !== last);
      if (!left.length) left = pool.slice();
    }
    const it = left[Math.floor(Math.random() * left.length)];
    seen.add(it.id);
    write(key, [...seen].filter((id) => pool.some((p) => p.id === id)));
    write(`${key}-last`, it.id);
    return it;
  }

  const pad3 = (n) => String(n).padStart(3, '0');

  // ---------------------------------------------------------------- card --

  let current = null;

  function show(opts) {
    try {
      return open(opts || {});
    } catch {
      try {
        close();
      } catch {
        /* nothing more to do */
      }
      return () => {};
    }
  }

  function open({ allowed = true, sound = true, auto = false }) {
    if (current) close(true);
    const item = auto ? pick(AYAT.concat(HADITH), 'nn-reminder-auto') : pick(AYAT, 'nn-reminder-ayat');
    const withAudio = !auto && item.kind === 'ayah' && sound !== false && allowed !== false;

    const timers = new Set();
    const ac = new AbortController();
    const c = { closing: false, timers, ac, audio: null, host: null, shownAt: Date.now() };
    current = c;
    const later = (fn, ms) => {
      const id = setTimeout(() => {
        timers.delete(id);
        try {
          if (current === c && !c.closing) fn();
        } catch {
          /* the card stays as it is */
        }
      }, ms);
      timers.add(id);
      return id;
    };
    c.later = later;

    const k = Math.max(0.6, Math.min(2, Math.min(window.innerWidth / 1024, window.innerHeight / 600)));
    const px = (n) => `${Math.round(n * k)}px`;

    const host = document.createElement('div');
    host.setAttribute('data-nn-reminder', '');
    host.style.cssText = `position:fixed;inset:0;z-index:${Z};background:rgba(7,11,28,0.88);display:flex;align-items:center;justify-content:center;font-family:${FONT};user-select:none;-webkit-user-select:none;touch-action:manipulation;-webkit-tap-highlight-color:transparent;`;
    c.host = host;
    const card = document.createElement('div');
    card.style.cssText = `position:relative;box-sizing:border-box;width:calc(100% - ${px(40)});height:calc(100% - ${px(40)});background:${PANEL};border-radius:${px(28)};border:${px(2)} solid #1c2647;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:${px(26)} ${px(44)} ${px(56)};overflow:hidden;`;
    host.appendChild(card);

    const body = document.createElement('div');
    body.style.cssText = `display:flex;flex-direction:column;align-items:center;max-width:100%;`;
    card.appendChild(body);

    const ornament = document.createElement('div');
    ornament.innerHTML =
      '<svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true"><rect x="10" y="10" width="28" height="28" fill="none" stroke="#f2b33d" stroke-width="3"/><rect x="10" y="10" width="28" height="28" transform="rotate(45 24 24)" fill="none" stroke="#f2b33d" stroke-width="3"/><circle cx="24" cy="24" r="4" fill="#f2b33d"/></svg>';
    ornament.style.cssText = `width:${px(34)};height:${px(34)};flex:none;`;
    body.appendChild(ornament);

    let ar = null;
    let lead = null;
    if (item.kind === 'ayah') {
      ar = document.createElement('div');
      ar.dir = 'rtl';
      ar.lang = 'ar';
      // DejaVu Sans (the Pi's Arabic face) has no end-of-ayah sign: a small
      // amber diamond marks where one verse ends and the next begins.
      item.ar.split(' ۝ ').forEach((v, n) => {
        if (n) {
          const dot = document.createElement('span');
          dot.textContent = ' ◆ ';
          dot.style.cssText = `color:${AMBER};font-size:0.4em;vertical-align:middle;`;
          ar.appendChild(dot);
        }
        ar.appendChild(document.createTextNode(v));
      });
      body.appendChild(ar);
    } else {
      lead = document.createElement('div');
      lead.textContent = item.lead;
      lead.style.cssText = `margin-top:${px(14)};font:400 ${px(26)}/1.25 ${FONT};color:${DIM};`;
      body.appendChild(lead);
    }
    const bs = document.createElement('div');
    bs.lang = 'bs';
    bs.textContent = item.bs;
    body.appendChild(bs);
    const src = document.createElement('div');
    src.textContent = item.source;
    src.style.cssText = `margin-top:${px(20)};font:600 ${px(26)}/1.2 ${FONT};color:${AMBER};`;
    body.appendChild(src);

    const foot = document.createElement('div');
    foot.style.cssText = `position:absolute;left:0;right:0;bottom:${px(16)};font:400 ${px(18)}/1 ${FONT};color:#4f5876;`;
    foot.textContent = 'Dodirni za zatvaranje';
    card.appendChild(foot);

    // Big first; smaller only as far as a long one needs to fit.
    const fit = () => {
      const room = card.clientHeight - Math.round(82 * k);
      let size = item.kind === 'ayah' ? 64 : 62;
      const floor = 36;
      for (;;) {
        if (ar) ar.style.cssText = `margin-top:${px(14)};font:400 ${px(size * 1.12)}/1.75 ${ARABIC};color:${INK};max-width:100%;`;
        bs.style.cssText = `margin-top:${px(ar ? 8 : 18)};font:400 ${px(size)}/1.22 ${FONT};color:${INK};max-width:100%;text-wrap:balance;`;
        if (body.scrollHeight <= room || size <= floor) break;
        size -= 2;
      }
    };

    document.body.appendChild(host);
    fit();
    try {
      host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: auto ? 900 : 380, easing: 'ease-out' });
      body.animate([{ transform: `translateY(${px(12)})` }, { transform: 'translateY(0)' }], { duration: auto ? 900 : 480, easing: 'ease-out' });
    } catch {
      /* shown without the fade */
    }

    // A tap on the card only closes it.
    host.addEventListener('click', () => close(), { signal: ac.signal });
    host.addEventListener('contextmenu', (e) => e.preventDefault(), { signal: ac.signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) close(true);
      },
      { signal: ac.signal }
    );

    const stay = auto ? AUTO_MS : TAP_MIN_MS;
    c.closeTimer = later(() => close(), stay);
    later(() => close(), MAX_MS);

    if (withAudio) playAyah(c, item, foot, stay);
    return () => {
      if (current === c) close();
    };
  }

  /** al-Husary recites the verses one after another; any failure is silent. */
  function playAyah(c, item, foot, stay) {
    const files = [];
    for (let a = item.from; a <= item.to; a++) files.push(`${AUDIO}${pad3(item.surah)}${pad3(a)}.mp3`);
    const audio = new Audio();
    c.audio = audio;
    audio.preload = 'auto';
    audio.volume = 0;
    let i = 0;
    let started = false;
    const sig = { signal: c.ac.signal };
    const stop = () => {
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {
        /* already stopped */
      }
      foot.textContent = 'Dodirni za zatvaranje';
    };
    const done = () => {
      // Stays a while after the recitation, and at least as long as before.
      stop();
      clearTimeout(c.closeTimer);
      c.timers.delete(c.closeTimer);
      const left = Math.max(TAP_AFTER_AUDIO_MS, stay - (Date.now() - c.shownAt));
      c.closeTimer = c.later(() => close(), left);
    };
    const playNext = () => {
      audio.src = files[i];
      const p = audio.play();
      if (p && p.catch) p.catch((err) => {
        if (!(err && err.name === 'AbortError') && current === c && !c.closing) stop();
      });
    };
    audio.addEventListener(
      'playing',
      () => {
        if (started) return;
        started = true;
        // Never cut the recitation off: it closes a little after it ends.
        clearTimeout(c.closeTimer);
        c.timers.delete(c.closeTimer);
        foot.textContent = 'Uči šejh Mahmud Halil el-Husari · Dodirni za zatvaranje';
        // In quietly, then a calm level.
        for (let s = 1; s <= 8; s++) c.later(() => (audio.volume = Math.min(0.8, (s / 8) * 0.8)), s * 180);
      },
      sig
    );
    audio.addEventListener(
      'ended',
      () => {
        i++;
        if (i < files.length) playNext();
        else done();
      },
      sig
    );
    audio.addEventListener('error', () => (started ? done() : stop()), sig);
    c.later(() => {
      if (!started) stop();
    }, STALL_MS);
    playNext();
  }

  function close(now = false) {
    const c = current;
    if (!c || (c.closing && !now)) return;
    c.closing = true;
    for (const id of c.timers) clearTimeout(id);
    c.timers.clear();
    if (c.audio) {
      const a = c.audio;
      c.audio = null;
      try {
        a.pause();
        a.removeAttribute('src');
        a.load();
      } catch {
        /* already stopped */
      }
    }
    const finish = () => {
      try {
        c.ac.abort();
      } catch {
        /* gone */
      }
      if (c.host) c.host.remove();
      c.host = null;
      if (current === c) current = null;
    };
    if (now || !c.host) {
      finish();
      return;
    }
    // Fades out; taps during the fade land on it harmlessly.
    try {
      c.host.style.pointerEvents = 'auto';
      const anim = c.host.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-in', fill: 'forwards' });
      anim.onfinish = finish;
      setTimeout(finish, 600);
    } catch {
      finish();
    }
  }

  window.NNReminder = {
    show,
    isOpen: () => !!(current && !current.closing),
    close: () => {
      try {
        close();
      } catch {
        /* nothing to close */
      }
    },
  };
})();

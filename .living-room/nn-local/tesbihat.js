/*
 * Tesbih poslije namaza: after the prayer, the TV takes the family through
 * the dhikr as it is done in Bosnia, led by real recitation, like after the
 * prayer in the mosque, big enough to read from the sofa.
 *
 *   window.NNTesbihat.start({ prayer, sound })  prayer: fajr, dhuhr, asr,
 *                                               maghrib, isha or ''
 *   window.NNTesbihat.stop()                    leaves nothing behind
 *   window.NNTesbihat.isOpen()
 *
 * About 3 minutes (3 1/4 after sabah and akšam), sound for most of it:
 *   Estagfirullah x3 (4 s, silent), E'uzu and Bismillah (4 s), Ajetul-kursija
 *   recited by al-Husary with the words in step, Subhanallah, Elhamdulillah
 *   and Allahu ekber 33 times each (a count every 0.8 s; the last two start
 *   with a voice saying them once), the tehlil (6 s), after sabah and akšam
 *   the tehlil with "juhji ve jumitu" x10 (8 s), the dova recited by
 *   al-Husary (2:201, 14:40-41), "Kabul olsun" for 5 s, then it closes.
 *   start({ full: true }) also has the steps the default leaves out (entes-
 *   selam, the salavat, the zikr, "Ve ma erselnake").
 *
 * It runs to the end by itself. While a phrase is counted, a tap anywhere
 * but on the two buttons counts one too. "Dalje" skips a step; only
 * "Zatvori" closes it, and any other tap does nothing. It also closes after
 * 60 s without any progress or touch, and after 8 minutes whatever happens.
 * Opening and closing send a "nn-tesbihat" event on window
 * ({ detail: { open, reason } }).
 *
 * The order and the words: the Islamska zajednica u BiH, islam.ba,
 * Ilmihal / "Zikr poslije namaza" (from E. Duranović and S. Ljevaković-
 * Subašić, Namaz u islamskoj tradiciji Bošnjaka, Institut za islamsku
 * tradiciju Bošnjaka, Sarajevo 2020):
 *   right after the farz: Estagfirullah 3 times and "Allahumme entes-selamu"
 *   (Muslim 591; the Arabic as in Hisn al-Muslim no. 66, hisnmuslim.com;
 *   the Bosnian meaning from hadeethenc.com/bs/browse/hadith/10947); then,
 *   after the sunnet where there is one: "Ala Resulina salavat" and the
 *   salavat, "Subhanallahi vel-hamdu lillahi ... ve la havle ...", E'uzu,
 *   Bismillah and Ajetul-kursija, Subhanallah, Elhamdulillah and Allahu
 *   ekber 33 times each (each with the muezzin's call before it, given here
 *   in Latin as IZ prints it), "La ilahe illallahu vahdehu ..." with "Ve ma
 *   erselnake illa rahmeten lil-alemin", then the dova. The meanings of the
 *   salavat, the zikr, the three tesbihs, the tehlil and E'uzu/Bismillah are
 *   IZ's. The tehlil's Arabic is Muslim 597 (hadeethenc.com/.../10948).
 *   The dova here is short: its Qur'anic part as IZ reads it (2:201, 14:40,
 *   14:41).
 * After sabah and akšam only: the tehlil with "juhji ve jumitu" 10 times
 *   (Hisn al-Muslim no. 72, Tirmidhi 3474). Its meaning is IZ's tehlil with
 *   Korkut's "On život i smrt daje" (57:2).
 * The Qur'an: Tanzil's quran-simple and Besim Korkut's translation (via
 *   api.alquran.cloud, as quran.js). The small pause signs (U+06D6-06DC) are
 *   left out: the Pi's DejaVu Sans has no glyph for them. Ajetul-kursija is
 *   shown in Korkut's sentences, the Arabic split where they fall.
 * Left out: the Arabic of the muezzin's calls (IZ prints it without
 *   harakat), the rest of IZ's namaska dova (no recording), the Fatiha
 *   after it, and El-Felek / En-Nas (named in IZ's notes, not in its text).
 *
 * Recordings, real voices only, fetched when their step comes and never
 * saved; one <audio> per run, reused. Nothing retries: a failed or refused
 * file (Wikimedia answers 429 when asked too often) means silence and the
 * words, and that site is left alone for 10 minutes.
 *   Qur'an: everyayah.com/data/Husary_128kbps/, Shaykh Mahmoud Khalil
 *     al-Husary (murattal; checked 200). Cut points are the reciter's own
 *     pauses, measured in these files (quran.com's word times for them,
 *     recitation 6, as a guide), each just after a phrase ends, since the
 *     words change on the next timeupdate: Ajetul-kursija 0 / 9.2 / 15.7 /
 *     21.2 / 30.1 / 45.6 / 55.65 s; 2:201 from 6.2 s, where "Rabbena" starts
 *     (quran.com's 5.54 s still has "jekulu").
 *   Wikimedia Commons (checked 200):
 *     Ar-الحمد لله.ogg      ArabicAudios   CC BY-SA 3.0
 *     Ar-eg-الله أكبر.oga   Assem khidhr   CC BY-SA 4.0
 *   Commons and Lingua Libre have no recording of أستغفر الله, سبحان الله
 *   (searched again for the default flow: "سبحان" finds only a Telugu name),
 *   the selam dua, the salavat or the tehlil (searched December 2026):
 *   those steps are silent. Each Commons voice is played once, as its step
 *   starts, never per count.
 *
 * Halal and quiet: speech only, no music, no chimes. Flat, no glow, nothing
 * moves by itself except the counter's ring stepping on (a CSS transition,
 * no loop).
 */
(() => {
  'use strict';
  if (window.NNTesbihat) return;

  const FONT = '"URW Gothic", "Century Gothic", "DejaVu Sans", sans-serif';
  const AR_FONT = '"DejaVu Sans", "FreeSerif", sans-serif';
  const Z = 2147483640; // over the catalog (2147483000), under phone messages (2147483646)

  const COUNT_MS = 800; // one count: 33 in about 27 s
  const COUNT_DONE_MS = 1200; // a full counter stays this long
  const STEP_GAP_MS = 900; // after a recitation, before the next step
  const IDLE_MS = 60_000; // no progress and no touch: close
  const MAX_MS = 8 * 60_000; // never longer than this
  const END_MS = 5_000; // "Kabul olsun", then close
  const STALL_MS = 9_000; // a recording that hasn't started by now is given up
  const REFUSE_MS = 10 * 60_000; // a site that refused is left alone this long

  const QURAN = 'https://everyayah.com/data/Husary_128kbps/';
  const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/';
  const ayah = (s, a) => `${QURAN}${String(s).padStart(3, '0')}${String(a).padStart(3, '0')}.mp3`;
  const HUSARY = 'Uči: Mahmud Halil el-Husari';
  const KORKUT = 'Prijevod: Besim Korkut';

  const VOICE_HAMD = {
    url: `${COMMONS}7/73/Ar-%D8%A7%D9%84%D8%AD%D9%85%D8%AF_%D9%84%D9%84%D9%87.ogg`,
    credit: 'Glas: ArabicAudios, Wikimedia Commons (CC BY-SA 3.0)',
  };
  const VOICE_TEKBIR = {
    url: `${COMMONS}6/69/Ar-eg-%D8%A7%D9%84%D9%84%D9%87_%D8%A3%D9%83%D8%A8%D8%B1.oga`,
    credit: 'Glas: Assem khidhr, Wikimedia Commons (CC BY-SA 4.0)',
  };

  const PRAYER_NAMES = { fajr: 'Sabah', dhuhr: 'Podne', asr: 'Ikindija', maghrib: 'Akšam', isha: 'Jacija' };
  const SUNNET_AFTER = new Set(['dhuhr', 'maghrib', 'isha']);

  // ---------------------------------------------------------- the words --
  // count: a phrase said n times. say: parts shown one after another; a part
  // with a clip [url, from, to] (seconds) plays it, else stays up a while.
  const K = ayah(2, 255);
  const STEPS = [
    {
      id: 'istigfar',
      kind: 'count',
      n: 3,
      pace: 1000,
      done: 900,
      prefetch: K,
      kicker: 'Odmah poslije farza',
      ar: 'أَسْتَغْفِرُ اللَّهَ',
      tr: 'Estagfirullah',
      bs: 'Tražim od Allaha oprost.',
    },
    {
      id: 'selam',
      full: true,
      kind: 'say',
      kicker: 'Odmah poslije farza',
      parts: [
        {
          ar: 'اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ',
          tr: 'Allahumme entes-selamu ve minkes-selamu, tebarekte ja zel-dželali vel-ikram.',
          bs: 'Allahu, Ti si Mir i Ti daješ mir, blagodaran si Ti, Posjedovatelju veličine i plemenitosti.',
        },
      ],
    },
    {
      id: 'salavat',
      full: true,
      kind: 'say',
      kicker: 'Ala Resulina salavat',
      parts: [
        {
          ar: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ',
          tr: 'Allahumme salli ala Muhammedin ve ala ali Muhammed.',
          bs: 'Allahu, smiluj se Muhammedu, a.s., i njegovom potomstvu.',
        },
      ],
    },
    {
      id: 'zikr',
      full: true,
      kind: 'say',
      kicker: 'Zikr',
      parts: [
        {
          ar: 'سُبْحَانَ اللَّهِ وَالْحَمْدُ لِلَّهِ وَلَا إِلَٰهَ إِلَّا اللَّهُ وَاللَّهُ أَكْبَرُ، وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ الْعَلِيِّ الْعَظِيمِ',
          tr: 'Subhanallahi vel-hamdu lillahi ve la ilahe illallahu vallahu ekber. Ve la havle ve la kuvvete illa billahil-alijjil-azim.',
          bs: 'Allahu hvala i slava. Samo je Allah bog. Allah je najveći! Nema snage i nema moći osim uz Allaha Svevišnjeg i Snažnog.',
        },
      ],
    },
    {
      id: 'kursi',
      kind: 'say',
      kicker: 'Ajetul-kursija',
      parts: [
        {
          ar: 'أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ\nبِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
          tr: "E'uzu billahi mineš-šejtanir-radžim. Bismillahir-rahmanir-rahim.",
          bs: 'Utječem se Allahu od prokletog šejtana. U ime Allaha Milostivog Samilosnog.',
          read: 4000,
          prefetch: K,
        },
        {
          ar: 'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ',
          tr: 'Allahu la ilahe illa huvel-hajjul-kajjum.',
          bs: 'Allah je – nema boga osim Njega – Živi i Vječni!',
          clip: [K, 0, 9.2],
          ref: 'El-Bekara, 255',
        },
        {
          ar: 'لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ',
          tr: "La te'huzuhu sinetun ve la nevm.",
          bs: 'Ne obuzima Ga ni drijemež ni san!',
          clip: [K, 9.2, 15.7],
          ref: 'El-Bekara, 255',
        },
        {
          ar: 'لَهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ',
          tr: 'Lehu ma fis-semavati ve ma fil-erd.',
          bs: 'Njegovo je ono što je na nebesima i ono što je na Zemlji!',
          clip: [K, 15.7, 21.2],
          ref: 'El-Bekara, 255',
        },
        {
          ar: 'مَنْ ذَا الَّذِي يَشْفَعُ عِنْدَهُ إِلَّا بِإِذْنِهِ',
          tr: "Men zellezi ješfe'u indehu illa bi iznih.",
          bs: 'Ko se može pred Njim zauzimati za nekoga bez dopuštenja Njegova?!',
          clip: [K, 21.2, 30.1],
          ref: 'El-Bekara, 255',
        },
        {
          ar: 'يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ وَلَا يُحِيطُونَ بِشَيْءٍ مِنْ عِلْمِهِ إِلَّا بِمَا شَاءَ',
          tr: "Ja'lemu ma bejne ejdihim ve ma halfehum, ve la juhitune bi šej'in min ilmihi illa bima šae.",
          bs: 'On zna šta je bilo i prije njih i šta će biti poslije njih, a od onoga što On zna – drugi znaju samo onoliko koliko On želi.',
          clip: [K, 30.1, 45.6],
          ref: 'El-Bekara, 255',
        },
        {
          ar: 'وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ وَلَا يَئُودُهُ حِفْظُهُمَا',
          tr: "Vesi'a kursijjuhus-semavati vel-erd, ve la je'uduhu hifzuhuma.",
          bs: 'Moć Njegova obuhvaća i nebesa i Zemlju i Njemu ne dojadi održavanje njihovo.',
          clip: [K, 45.6, 55.65],
          ref: 'El-Bekara, 255',
        },
        {
          ar: 'وَهُوَ الْعَلِيُّ الْعَظِيمُ',
          tr: 'Ve huvel-alijjul-azim.',
          bs: 'On je Svevišnji, Veličanstveni!',
          clip: [K, 55.65, 60.3],
          ref: 'El-Bekara, 255',
        },
      ],
    },
    {
      id: 'subhanallah',
      kind: 'count',
      n: 33,
      kicker: 'Ja Rabbi zel-dželali, subhanallah',
      ar: 'سُبْحَانَ اللَّهِ',
      tr: 'Subhanallah',
      bs: 'Slavljen neka je Allah!',
    },
    {
      id: 'elhamdulillah',
      kind: 'count',
      n: 33,
      kicker: 'Subhanel-baki daimen, elhamdulillah',
      ar: 'الْحَمْدُ لِلَّهِ',
      tr: 'Elhamdulillah',
      bs: 'Hvala Allahu!',
      voice: VOICE_HAMD,
    },
    {
      id: 'tekbir',
      kind: 'count',
      n: 33,
      kicker: "Rabbil-alemine te'ala še'nuhu, Allahu ekber",
      ar: 'اللَّهُ أَكْبَرُ',
      tr: 'Allahu ekber',
      bs: 'Allah je najveći!',
      voice: VOICE_TEKBIR,
    },
    {
      id: 'tehlil',
      kind: 'say',
      kicker: 'Tehlil',
      parts: [
        {
          ar: 'لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
          tr: "La ilahe illallahu vahdehu la šerike leh, lehul-mulku ve lehul-hamdu ve huve ala kulli šej'in kadir.",
          bs: 'Nema boga osim Allaha, Jedinog. On nema sudruga. Njemu pripada sva vlast i zahvala. On nad svim ima vlast.',
          read: 6000,
          prefetch: ayah(2, 201),
        },
      ],
    },
    {
      id: 'rahmet',
      full: true,
      kind: 'say',
      kicker: 'Tehlil',
      parts: [
        {
          ar: 'وَمَا أَرْسَلْنَاكَ إِلَّا رَحْمَةً لِلْعَالَمِينَ',
          tr: 'Ve ma erselnake illa rahmeten lil-alemin.',
          bs: 'A tebe smo samo kao milost svjetovima poslali.',
          clip: [ayah(21, 107), 0, 11.4],
          ref: 'El-Enbija, 107',
        },
      ],
    },
    {
      id: 'deset',
      kind: 'count',
      only: ['fajr', 'maghrib'],
      n: 10,
      pace: 700,
      done: 900,
      kicker: 'Poslije sabaha i akšama, 10 puta',
      ar: 'لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، يُحْيِي وَيُمِيتُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
      tr: "La ilahe illallahu vahdehu la šerike leh, lehul-mulku ve lehul-hamdu, juhji ve jumitu ve huve ala kulli šej'in kadir.",
      bs: 'Nema boga osim Allaha, Jedinog. On nema sudruga. Njemu pripada sva vlast i zahvala. On život i smrt daje, i On nad svim ima vlast.',
    },
    {
      id: 'dova',
      kind: 'say',
      kicker: 'Dova',
      parts: [
        {
          ar: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ',
          tr: 'Rabbena atina fid-dunja haseneten ve fil-ahireti haseneten ve kina azaben-nar.',
          bs: 'Gospodaru naš, podaj nam dobro i na ovome i na onome svijetu, i sačuvaj nas patnje u ognju!',
          clip: [ayah(2, 201), 6.2, 25.6],
          ref: 'El-Bekara, 201',
        },
        {
          ar: 'رَبِّ اجْعَلْنِي مُقِيمَ الصَّلَاةِ وَمِنْ ذُرِّيَّتِي رَبَّنَا وَتَقَبَّلْ دُعَاءِ',
          tr: "Rabbidž'alni mukimes-salati ve min zurrijjeti, Rabbena ve tekabbel dua'.",
          bs: 'Gospodaru moj, daj da ja i neki potomci moji obavljamo molitvu; Gospodaru naš, Ti usliši molbu moju!',
          clip: [ayah(14, 40), 0, 17.6],
          ref: 'Ibrahim, 40',
        },
        {
          ar: 'رَبَّنَا اغْفِرْ لِي وَلِوَالِدَيَّ وَلِلْمُؤْمِنِينَ يَوْمَ يَقُومُ الْحِسَابُ',
          tr: "Rabbenagfir li ve li validejje ve lil-mu'minine jevme jekumul-hisab.",
          bs: 'Gospodaru naš, oprosti meni, i roditeljima mojim, i svim vjernicima – na Dan kad se bude polagao račun!',
          clip: [ayah(14, 41), 0, 14.9],
          ref: 'Ibrahim, 41',
        },
      ],
    },
  ];

  /** How long a part without sound stays up: by its words, 5 to 16 s. */
  const readMs = (part) => part.read || Math.max(5000, Math.min(16000, 2500 + part.tr.split(/\s+/).length * 550));

  // Sites that refused a file lately (host -> until). Shared by every run, so
  // starting again from the phone doesn't ask a site that just said no.
  const refusedUntil = new Map();
  const hostOf = (url) => {
    try {
      return new URL(url).host;
    } catch {
      return '';
    }
  };
  const refused = (url) => Date.now() < (refusedUntil.get(hostOf(url)) || 0);
  const refuse = (url) => refusedUntil.set(hostOf(url), Date.now() + REFUSE_MS);

  // ------------------------------------------------------------- style --

  const ICON_NEXT =
    '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg>';
  const ICON_CLOSE =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
  const R = 138; // the counter ring's radius
  const RING = 2 * Math.PI * R;

  const STYLE = `
:host { all: initial; }
.nt { position: fixed; inset: 0; background: #12332e; color: #fbf3e2; font: 400 20px/1.3 ${FONT};
  user-select: none; -webkit-user-select: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
  overflow: hidden; contain: strict; }
.nt * { box-sizing: border-box; }
.stage { position: absolute; left: 50%; top: 50%; width: 1024px; height: 600px; margin: -300px 0 0 -512px; transform-origin: 50% 50%; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; outline: none;
  -webkit-tap-highlight-color: transparent; }
[hidden] { display: none !important; }
.ar { font-family: ${AR_FONT}; direction: rtl; unicode-bidi: isolate; white-space: pre-line; }

.head { position: absolute; left: 40px; right: 40px; top: 20px; height: 40px; display: flex; align-items: center; justify-content: space-between; }
.title { font-size: 20px; color: rgba(251,243,226,.66); white-space: nowrap; }
.title b { font-weight: 600; color: rgba(251,243,226,.9); }
.dots { display: flex; gap: 8px; align-items: center; }
.dots i { width: 10px; height: 10px; border-radius: 5px; background: rgba(251,243,226,.18); }
.dots i.done { background: #c9963a; }
.dots i.now { width: 28px; background: #f2b33d; }

.body { position: absolute; left: 40px; right: 40px; top: 70px; height: 420px; }
.col { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; overflow: hidden; }
.kicker { font-size: 21px; font-weight: 600; letter-spacing: .02em; color: #f2b33d; margin-bottom: 10px; }
.col .ar { font-size: 64px; line-height: 1.6; max-width: 100%; }
.col .tr { font-size: 30px; font-weight: 600; line-height: 1.25; margin-top: 12px; letter-spacing: -.005em; max-width: 920px; }
.col .bs { font-size: 22px; line-height: 1.35; margin-top: 12px; color: rgba(251,243,226,.74); max-width: 860px; }
.body.count .col { right: 380px; }
.body.count .col .ar { font-size: 80px; }
.body.count .col .tr { font-size: 44px; }
.body.count .col .bs { font-size: 26px; }
.fresh { animation: nt-in .28s ease-out both; }
@keyframes nt-in { from { opacity: 0; } }

.counter { position: absolute; right: 0; top: 0; bottom: 0; width: 360px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; cursor: pointer; }
.disc { position: relative; width: 300px; height: 300px; border-radius: 50%; background: #18413a; }
.counted .disc { background: #1d4b43; }
.disc svg { position: absolute; inset: 0; transform: rotate(-90deg); }
.disc .track { fill: none; stroke: rgba(251,243,226,.12); stroke-width: 14; }
.disc .fill { fill: none; stroke: #f2b33d; stroke-width: 14; stroke-linecap: round; transition: stroke-dashoffset .35s ease-out; }
.num { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.num b { font-size: 108px; font-weight: 600; line-height: 1; letter-spacing: -.02em; }
.num span { font-size: 30px; color: rgba(251,243,226,.62); margin-top: 6px; }
.counter.full .num b { color: #f2b33d; }
.hint { font-size: 17px; color: rgba(251,243,226,.5); }

.bar { position: absolute; left: 40px; right: 40px; top: 498px; height: 4px; border-radius: 2px; background: rgba(251,243,226,.1); overflow: hidden; }
.bar i { position: absolute; inset: 0; background: rgba(242,179,61,.75); transform-origin: 0 50%; transform: scaleX(0); }

.foot { position: absolute; left: 40px; right: 40px; bottom: 22px; height: 74px; display: flex; align-items: center; justify-content: space-between; gap: 24px; }
.btn { height: 74px; border-radius: 37px; display: inline-flex; align-items: center; justify-content: center; gap: 10px; font-weight: 600; white-space: nowrap; }
.close { width: 200px; font-size: 26px; border: 2px solid rgba(251,243,226,.34); color: #fbf3e2; }
.close:active { background: rgba(251,243,226,.08); }
.next { width: 230px; font-size: 28px; background: #f2b33d; color: #3b2a08; padding-left: 12px; }
.next:active { background: #dc9f2c; }
.note { flex: 1; min-width: 0; text-align: center; font-size: 15px; line-height: 1.35; color: rgba(251,243,226,.5); }

.end { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; text-align: center; }
.end b { font-size: 84px; font-weight: 600; letter-spacing: -.015em; color: #f2b33d; }
.end span { font-size: 28px; color: rgba(251,243,226,.78); }
`;

  // -------------------------------------------------------------- a run --

  let run = null;

  function emit(open, reason) {
    try {
      window.dispatchEvent(new CustomEvent('nn-tesbihat', { detail: { open, reason } }));
    } catch {
      /* nobody listening */
    }
  }

  function start(opts = {}) {
    if (run) return false;
    try {
      begin(opts || {});
      return true;
    } catch {
      stop('error');
      return false;
    }
  }

  function begin(opts) {
    const prayer = PRAYER_NAMES[opts.prayer] ? opts.prayer : '';
    // Test only: _speed runs the clock faster, _step starts at a step id.
    const speed = Math.max(1, Math.min(60, Number(opts._speed) || 1));
    const steps = STEPS.filter((s) => (!s.only || s.only.includes(prayer)) && (!s.full || opts.full === true));
    const first = Math.max(0, steps.findIndex((s) => s.id === opts._step));
    const ac = new AbortController();
    const sig = { signal: ac.signal };
    const r = {
      ac,
      timers: new Set(),
      sound: opts.sound === true,
      blocked: false, // autoplay refused: silent from then on
      speed,
      steps,
      i: -1,
      part: 0,
      count: 0,
      note: '',
      player: null,
      idle: 0,
      tick: 0,
      wait: 0,
    };
    run = r;

    // --------------------------------------------------------- timers --
    const later = (fn, ms) => {
      const id = setTimeout(() => {
        r.timers.delete(id);
        if (run !== r) return;
        try {
          fn();
        } catch {
          stop('error');
        }
      }, ms / speed);
      r.timers.add(id);
      return id;
    };
    const cancel = (id) => {
      if (!id) return;
      clearTimeout(id);
      r.timers.delete(id);
    };
    /** Any progress or touch: the idle clock starts again. */
    const alive = () => {
      cancel(r.idle);
      r.idle = later(() => stop('idle'), IDLE_MS);
    };

    // ------------------------------------------------------------ DOM --
    const host = document.createElement('div');
    host.setAttribute('data-nn-tesbihat', '');
    host.style.cssText = `position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:${Z};`;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${STYLE}</style>
<div class="nt" role="dialog" aria-label="Tesbih poslije namaza">
  <div class="stage">
    <div class="head"><div class="title"></div><div class="dots"></div></div>
    <div class="body"></div>
    <div class="bar" hidden><i></i></div>
    <div class="foot">
      <button class="btn close" data-act="close">${ICON_CLOSE}<span>Zatvori</span></button>
      <div class="note"></div>
      <button class="btn next" data-act="next"><span>Dalje</span>${ICON_NEXT}</button>
    </div>
  </div>
</div>`;
    r.host = host;
    const $ = (sel) => shadow.querySelector(sel);
    const root = $('.nt');
    const stage = $('.stage');
    const body = $('.body');
    const bar = $('.bar');
    const barFill = $('.bar i');
    const note = $('.note');
    const nextBtn = $('.next');
    const title = $('.title');
    title.textContent = 'Tesbih poslije namaza';
    if (prayer) {
      const b = document.createElement('b');
      b.textContent = ` · ${PRAYER_NAMES[prayer]}`;
      title.appendChild(b);
    }
    const dots = $('.dots');
    steps.forEach(() => dots.appendChild(document.createElement('i')));

    const fitStage = () => {
      const k = Math.min(window.innerWidth / 1024, window.innerHeight / 600) || 1;
      stage.style.transform = Math.abs(k - 1) < 0.01 ? '' : `scale(${k})`;
    };
    fitStage();
    window.addEventListener('resize', fitStage, sig);

    // Taps stay here: nothing under the overlay hears them.
    const swallow = (e) => e.stopPropagation();
    for (const type of ['pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'mousedown', 'mouseup', 'wheel', 'dblclick']) {
      root.addEventListener(type, swallow, sig);
    }
    root.addEventListener('contextmenu', (e) => {
      e.stopPropagation();
      e.preventDefault();
    }, sig);
    const actOf = (t) => {
      const el = t && t.closest ? t.closest('[data-act]') : null;
      return el ? el.getAttribute('data-act') : '';
    };
    root.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (run !== r) return;
      alive();
      // While a phrase is counted, the whole screen but the buttons counts.
      const act = actOf(e.target);
      if (act !== 'next' && act !== 'close') countTap();
    }, sig);
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      if (run !== r) return;
      const act = actOf(e.target);
      if (act === 'next') goNext();
      else if (act === 'close') stop('close');
    }, sig);

    // ---------------------------------------------------------- sound --
    r.player = r.sound ? makePlayer(r, later, cancel, sig) : null;
    const canPlay = (url) => !!r.player && !r.blocked && !refused(url);

    // -------------------------------------------------------- drawing --
    function setNote(text) {
      note.textContent = text || '';
    }
    function showDots() {
      const all = dots.children;
      for (let k = 0; k < all.length; k++) all[k].className = k < r.i ? 'done' : k === r.i ? 'now' : '';
    }
    function textBlock(parent, item, kicker) {
      const col = document.createElement('div');
      col.className = 'col fresh';
      if (kicker) {
        const k = document.createElement('div');
        k.className = 'kicker';
        k.textContent = kicker;
        col.appendChild(k);
      }
      const ar = document.createElement('div');
      ar.className = 'ar';
      ar.lang = 'ar';
      ar.textContent = item.ar;
      const tr = document.createElement('div');
      tr.className = 'tr';
      tr.textContent = item.tr;
      const bs = document.createElement('div');
      bs.className = 'bs';
      bs.textContent = item.bs;
      col.append(ar, tr, bs);
      parent.appendChild(col);
      // Long words get smaller until they fit (a few layouts per part, no more).
      const sizes = [ar, tr, bs].map((el) => parseFloat(getComputedStyle(el).fontSize) || 20);
      for (let k = 0.9, n = 0; n < 7 && col.scrollHeight > col.clientHeight + 1; k *= 0.9, n++) {
        [ar, tr, bs].forEach((el, j) => {
          el.style.fontSize = `${Math.round(sizes[j] * k)}px`;
        });
      }
      return col;
    }
    function kickerOf(step) {
      if (step.id === 'salavat' && SUNNET_AFTER.has(prayer)) return `Poslije sunneta · ${step.kicker}`;
      return step.kicker;
    }
    function barRun(ms) {
      bar.hidden = false;
      barFill.style.transition = 'none';
      barFill.style.transform = 'scaleX(0)';
      void barFill.offsetWidth;
      barFill.style.transition = `transform ${Math.round(ms / speed)}ms linear`;
      barFill.style.transform = 'scaleX(1)';
    }
    function barOff() {
      bar.hidden = true;
      barFill.style.transition = 'none';
      barFill.style.transform = 'scaleX(0)';
    }

    // ---------------------------------------------------------- steps --
    function clearStep() {
      cancel(r.tick);
      cancel(r.wait);
      r.tick = 0;
      r.wait = 0;
      if (r.player) r.player.halt();
      barOff();
      setNote('');
    }

    function showStep(i) {
      clearStep();
      r.i = i;
      alive();
      if (i >= steps.length) {
        showEnd();
        return;
      }
      showDots();
      const step = steps[i];
      body.textContent = '';
      body.className = step.kind === 'count' ? 'body count' : 'body';
      if (step.kind === 'count') showCount(step);
      else showPart(step, 0);
    }
    function goNext() {
      if (r.i < steps.length) showStep(r.i + 1);
    }

    // A counted phrase.
    let numEl = null;
    let fillEl = null;
    let counterEl = null;
    function showCount(step) {
      r.count = 0;
      textBlock(body, step, step.kicker);
      counterEl = document.createElement('div');
      counterEl.className = 'counter fresh';
      counterEl.innerHTML = `<div class="disc"><svg viewBox="0 0 300 300" width="300" height="300" aria-hidden="true">
<circle class="track" cx="150" cy="150" r="${R}"/><circle class="fill" cx="150" cy="150" r="${R}" stroke-dasharray="${RING.toFixed(1)}" stroke-dashoffset="${RING.toFixed(1)}"/></svg>
<div class="num"><b>0</b><span>/ ${step.n}</span></div></div><div class="hint">Dodirnite ekran za brojanje</div>`;
      body.appendChild(counterEl);
      numEl = counterEl.querySelector('.num b');
      fillEl = counterEl.querySelector('.fill');
      let lead = 0;
      if (step.voice && canPlay(step.voice.url)) {
        setNote(step.voice.credit);
        lead = 500;
        r.player.play({ url: step.voice.url, from: 0, to: 0 }, () => {}, (why) => {
          if (why !== 'blocked') setNote('Snimak trenutno nije dostupan.');
        });
      } else if (step.voice && r.player && !r.blocked) {
        setNote('Snimak trenutno nije dostupan.');
      } else if (step.prefetch && canPlay(step.prefetch)) {
        r.player.prefetch(step.prefetch);
      }
      r.tick = later(countAuto, (step.pace || COUNT_MS) + lead);
    }
    function paintCount(step) {
      numEl.textContent = String(r.count);
      fillEl.style.strokeDashoffset = (RING * (1 - r.count / step.n)).toFixed(1);
      if (r.count >= step.n) counterEl.classList.add('full');
    }
    function addCount() {
      const step = steps[r.i];
      if (!step || step.kind !== 'count' || r.count >= step.n) return;
      cancel(r.tick);
      r.tick = 0;
      r.count += 1;
      paintCount(step);
      alive();
      if (r.count >= step.n) r.wait = later(goNext, step.done || COUNT_DONE_MS);
      else r.tick = later(countAuto, step.pace || COUNT_MS);
    }
    function countAuto() {
      r.tick = 0;
      addCount();
    }
    /** A tap counts one, and the disc shows it for a moment. */
    let flash = 0;
    function countTap() {
      const step = steps[r.i];
      if (!step || step.kind !== 'count' || r.count >= step.n) return;
      addCount();
      const el = counterEl;
      el.classList.add('counted');
      cancel(flash);
      flash = later(() => el.classList.remove('counted'), 160 * speed);
    }

    // Parts that are read or recited.
    function creditOf(part, playing) {
      const bits = [];
      if (playing) bits.push(HUSARY);
      if (part.ref) bits.push(KORKUT, part.ref);
      return bits.join(' · ');
    }
    function showPart(step, k) {
      r.part = k;
      cancel(r.wait);
      r.wait = 0;
      barOff();
      alive();
      const part = step.parts[k];
      // A recitation that runs on into this part keeps the same block of
      // text style; every part still gets its own words.
      body.textContent = '';
      textBlock(body, part, kickerOf(step));
      const shownAt = performance.now();
      const done = () => {
        if (k + 1 < step.parts.length) showPart(step, k + 1);
        else r.wait = later(goNext, STEP_GAP_MS);
      };
      const byReading = (fromNow) => {
        const ms = Math.max(1500, readMs(part) - (fromNow ? 0 : (performance.now() - shownAt) * speed));
        barRun(ms);
        r.wait = later(done, ms);
      };
      if (part.prefetch && canPlay(part.prefetch)) r.player.prefetch(part.prefetch);
      if (part.clip && canPlay(part.clip[0])) {
        setNote(creditOf(part, true));
        const [url, from, to] = part.clip;
        r.player.play({ url, from, to }, done, (why) => {
          if (run !== r || r.i >= steps.length || steps[r.i] !== step || r.part !== k) return;
          setNote(why === 'blocked' ? creditOf(part, false) : 'Snimak trenutno nije dostupan.');
          byReading(false);
        });
      } else {
        if (part.clip && r.player && !r.blocked) setNote('Snimak trenutno nije dostupan.');
        else setNote(creditOf(part, false));
        byReading(true);
      }
    }

    function showEnd() {
      body.textContent = '';
      body.className = 'body';
      for (const d of dots.children) d.className = 'done';
      const end = document.createElement('div');
      end.className = 'end fresh';
      const b = document.createElement('b');
      b.textContent = 'Kabul olsun';
      const s = document.createElement('span');
      s.textContent = 'Allah primio namaz i dovu.';
      end.append(b, s);
      body.appendChild(end);
      nextBtn.hidden = true;
      cancel(r.idle);
      r.wait = later(() => stop('done'), END_MS);
    }

    r.debug = () => {
      const step = steps[r.i];
      return {
        step: step ? step.id : r.i >= steps.length ? 'end' : '',
        part: r.part,
        count: r.count,
        n: step && step.kind === 'count' ? step.n : 0,
        steps: steps.map((s) => s.id),
        note: note.textContent,
        audio: r.player ? r.player.state() : null,
        timers: r.timers.size,
      };
    };

    document.documentElement.appendChild(host);
    later(() => stop('limit'), MAX_MS);
    emit(true, '');
    showStep(first);
  }

  // ------------------------------------------------------------ player --
  // One <audio> for the run. play() starts a clip [from, to] of a file and
  // calls onEnd when it reaches `to` (or the file ends), or onFail(why) if it
  // can't be heard. A clip that continues where the last one stopped, in the
  // same file, just keeps playing.
  function makePlayer(r, later, cancel, sig) {
    const a = new Audio();
    a.preload = 'auto';
    let url = '';
    let cur = null; // { to, onEnd, onFail, started, guard }

    const finish = () => {
      const c = cur;
      if (!c) return;
      cur = null;
      cancel(c.guard);
      c.onEnd();
      if (!cur && !a.paused) a.pause();
    };
    const fail = (why) => {
      const c = cur;
      if (!c) return;
      cur = null;
      cancel(c.guard);
      if (why === 'blocked') r.blocked = true;
      else if (url) refuse(url);
      if (!a.paused) a.pause();
      c.onFail(why);
    };
    /** Once it plays: give it the clip's length and a little more. */
    const watch = (c) => {
      cancel(c.guard);
      const left = c.to ? Math.max(0, c.to - a.currentTime) : Number.isFinite(a.duration) ? a.duration - a.currentTime : 30;
      c.guard = later(() => {
        if (cur === c) fail('stalled');
      }, (left + 6) * 1000 * r.speed);
    };
    a.addEventListener('playing', () => {
      if (cur && !cur.started) {
        cur.started = true;
        watch(cur);
      }
    }, sig);
    a.addEventListener('timeupdate', () => {
      if (cur && cur.to && a.currentTime >= cur.to) finish();
    }, sig);
    a.addEventListener('ended', finish, sig);
    a.addEventListener('error', () => {
      if (cur) fail('error');
      else if (url) refuse(url);
    }, sig);

    return {
      play(clip, onEnd, onFail) {
        if (cur) {
          cancel(cur.guard);
          cur = null;
        }
        const c = { to: clip.to || 0, onEnd, onFail, started: false, guard: 0 };
        cur = c;
        if (url !== clip.url || a.error) {
          url = clip.url;
          a.src = clip.from > 0 ? `${clip.url}#t=${clip.from}` : clip.url;
        } else if (Math.abs(a.currentTime - clip.from) > 0.6) {
          a.currentTime = clip.from;
        }
        if (!a.paused && a.readyState > 2) {
          c.started = true;
          watch(c);
          return;
        }
        c.guard = later(() => {
          if (cur === c && !c.started) fail('stalled');
        }, STALL_MS * r.speed);
        const p = a.play();
        if (p && p.catch) {
          p.catch((err) => {
            if (cur !== c) return;
            const name = err && err.name;
            if (name === 'AbortError') return;
            fail(name === 'NotAllowedError' ? 'blocked' : 'error');
          });
        }
      },
      /** Starts fetching a file the next part will need. */
      prefetch(u) {
        if (cur || url === u) return;
        url = u;
        a.src = u;
      },
      /** Stops what's playing without telling anyone. */
      halt() {
        if (cur) cancel(cur.guard);
        cur = null;
        if (!a.paused) a.pause();
      },
      state: () => ({ url, playing: !a.paused, time: Math.round(a.currentTime * 10) / 10 }),
      dispose() {
        cur = null;
        url = '';
        try {
          a.pause();
          a.removeAttribute('src');
          a.load();
        } catch {
          /* gone */
        }
      },
    };
  }

  // -------------------------------------------------------------- stop --

  function stop(reason = 'stop') {
    const r = run;
    run = null;
    if (!r) return;
    try {
      r.timers.forEach((id) => clearTimeout(id));
      r.timers.clear();
    } catch {
      /* keep going */
    }
    try {
      r.ac.abort(); // every listener first, so letting go of the audio reports nothing
    } catch {
      /* keep going */
    }
    try {
      if (r.player) r.player.dispose();
    } catch {
      /* keep going */
    }
    try {
      if (r.host) r.host.remove();
    } catch {
      /* keep going */
    }
    emit(false, typeof reason === 'string' ? reason : 'stop');
  }

  window.NNTesbihat = {
    version: 1,
    start,
    stop: () => {
      try {
        stop('stop');
      } catch {
        /* never throws */
      }
    },
    isOpen: () => !!run,
    /** For tests and the console. */
    _state: () => (run && run.debug ? run.debug() : null),
  };
})();

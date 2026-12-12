/*
 * Abdest i namaz (Wudu & Salah): how to take abdest and how to pray, step by
 * step, for small children, as taught in Bosnian mektebs (Hanafi). Bosnian,
 * with each step's English name in small type.
 *
 *   Abdest       nine steps in order, each with a flat picture (hands, water
 *                from the tap, arms, feet; the child is seen from behind), how
 *                many times, and what is said.
 *   Namaz        the ten positions of a rekat and its sitting: nijjet, početni
 *                tekbir, kijam, ruku', kavma, sedžda, džulus, druga sedžda,
 *                ka'de, selam. For each: a faceless posture drawing, what is
 *                said in Arabic with harakat, the Bosnian transliteration and
 *                its meaning in Bosnian.
 *   Pet namaza   the five daily prayers and their rekats: farz, sunnet, vitr.
 *
 * What is taught, and where it comes from:
 *   - Order and counts of abdest, its four farzes, the positions of namaz and
 *     what is recited in them: the Hanafi ilmihal as taught in the mektebs of
 *     the Islamic Community in Bosnia and Herzegovina.
 *   - Šehadet after abdest: Sahih Muslim 234. Not too deep in the nose when
 *     fasting: Sunan Abi Dawud 142.
 *   - Subhaneke: Sunan Abi Dawud 775, Jami' at-Tirmidhi 242.
 *   - Subhane rabbijel-azim / -a'la: Sahih Muslim 772.
 *   - Semi'allahu limen hamideh, Rabbena lekel-hamd: Sahih al-Bukhari 789, 796.
 *   - The seven parts of the body on the ground in sedžda: Bukhari 812.
 *   - Ettehijjatu (the tashahhud of Ibn Mas'ud, the Hanafi one): Bukhari 831,
 *     Muslim 402.
 *   - Salli and Barik (salawat Ibrahimiyya): Bukhari 3370.
 *   - Rabbena atina: Qur'an 2:201. Rabbenagfirli: Qur'an 14:41.
 *   - Tesbih after namaz (33 each): Sahih Muslim 597.
 *   - Bismilla is said quietly with e'uzu before the Fatiha; in the Hanafi
 *     madhab it is not an ayah of the Fatiha, so the Fatiha starts at Elhamdu.
 *   - The rekats of the five prayers, and Džuma: the same ilmihal.
 *   - Qur'an text (Fatiha, Ihlas, Kevser, Asr, 2:201, 14:41): Tanzil
 *     quran-simple, via api.alquran.cloud; Bosnian meaning: Besim Korkut's
 *     translation, from the same API.
 *
 * Voice: real recordings only, streamed when a child taps play and never
 * saved; no recording, no play button (never synthesised speech):
 *   - Fatiha (1:2-7), Ihlas, Kevser, Asr and Rabbenagfirli (14:41): Mahmud
 *     Khalil al-Husary's teaching recitation, which leaves a pause after each
 *     ayah to repeat it (everyayah.com, Husary_Muallim_128kbps).
 *   - E'uzu and Bismilla: al-Husary (everyayah.com, Husary_128kbps).
 *   - Allahu ekber: "Ar-eg-الله أكبر.oga" by Assem Khidhr, CC BY-SA 4.0,
 *     Wikimedia Commons (credited on the first screen).
 *   - Silent, no free recording found: Subhaneke, the tesbihs of ruku' and
 *     sedžda, Semi'allahu / Rabbena lekel-hamd, Ettehijjatu, Salli, Barik,
 *     Rabbena atina (2:201 alone is part of a longer ayah), selam, and the
 *     šehadet after abdest.
 * No internet, or Wikimedia's "too many requests": a calm note, nothing
 * retries by itself.
 *
 * The Pi's DejaVu Sans has every letter and haraka used here, but not the
 * ligature ﷺ, so "s.a.v.s." is written out. Sound effects are soft and
 * natural (a drop of water, a page); no music, no bells. Nothing moves while
 * it sits there.
 */
(() => {
  'use strict';

  const EA = 'https://everyayah.com/data/';
  const HUSARY = `${EA}Husary_128kbps/`;
  const MUALLIM = `${EA}Husary_Muallim_128kbps/`;
  const TAKBIR = 'https://upload.wikimedia.org/wikipedia/commons/6/69/Ar-eg-%D8%A7%D9%84%D9%84%D9%87_%D8%A3%D9%83%D8%A8%D8%B1.oga';
  const ayah = (s, a) => `${MUALLIM}${String(s).padStart(3, '0')}${String(a).padStart(3, '0')}.mp3`;
  const STALL_MS = 15000;

  // ------------------------------------------------------- what is said --

  const P = {
    bismillah: {
      ar: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
      tr: 'Bismillahir-rahmanir-rahim',
      bs: 'U ime Allaha, Milostivog, Samilosnog.',
      audio: `${HUSARY}bismillah.mp3`,
    },
    sehadet: {
      ar: 'أَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ',
      tr: 'Ešhedu en la ilahe illallahu vahdehu la šerike leh, ve ešhedu enne Muhammeden abduhu ve resuluh.',
      bs: 'Svjedočim da nema boga osim Allaha, Jedinog, Koji nema sudruga, i svjedočim da je Muhammed Njegov rob i Njegov poslanik.',
    },
    tekbir: { ar: 'اللَّهُ أَكْبَرُ', tr: 'Allahu ekber', bs: 'Allah je najveći.', audio: TAKBIR },
    subhaneke: {
      ar: 'سُبْحَانَكَ اللَّهُمَّ وَبِحَمْدِكَ، وَتَبَارَكَ اسْمُكَ، وَتَعَالَى جَدُّكَ، وَلَا إِلَهَ غَيْرُكَ',
      tr: "Subhanekellahumme ve bi hamdike, ve tebarekesmuke, ve te'ala džedduke, ve la ilahe gajruk.",
      bs: 'Slavljen si, Allahu, i hvaljen. Blagoslovljeno je ime Tvoje, uzvišena je veličina Tvoja, i nema boga osim Tebe.',
    },
    euzu: {
      ar: 'أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ',
      tr: "E'uzu billahi mineš-šejtanir-radžim",
      bs: 'Utječem se Allahu od prokletog šejtana.',
      audio: `${HUSARY}audhubillah.mp3`,
    },
    amin: { ar: 'آمِين', tr: 'Amin (tiho)', bs: 'Allahu, uslišaj!' },
    ruku: { ar: 'سُبْحَانَ رَبِّيَ الْعَظِيمِ', tr: 'Subhane rabbijel-azim', bs: 'Slavljen neka je moj Gospodar, Veličanstveni!' },
    semiallah: { ar: 'سَمِعَ اللَّهُ لِمَنْ حَمِدَهُ', tr: "Semi'allahu limen hamideh", bs: 'Allah čuje onoga ko Ga hvali.' },
    rabbenaLeke: { ar: 'رَبَّنَا لَكَ الْحَمْدُ', tr: 'Rabbena lekel-hamd', bs: 'Gospodaru naš, Tebi pripada hvala.' },
    sedzda: { ar: 'سُبْحَانَ رَبِّيَ الْأَعْلَى', tr: "Subhane rabbijel-a'la", bs: 'Slavljen neka je moj Gospodar, Svevišnji!' },
    ettehijjatu: {
      ar: 'التَّحِيَّاتُ لِلَّهِ وَالصَّلَوَاتُ وَالطَّيِّبَاتُ، السَّلَامُ عَلَيْكَ أَيُّهَا النَّبِيُّ وَرَحْمَةُ اللَّهِ وَبَرَكَاتُهُ، السَّلَامُ عَلَيْنَا وَعَلَى عِبَادِ اللَّهِ الصَّالِحِينَ، أَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ، وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ',
      tr: 'Ettehijjatu lillahi ves-salavatu vet-tajjibatu. Es-selamu alejke ejjuhen-nebijju ve rahmetullahi ve berekatuh. Es-selamu alejna ve ala ibadillahis-salihin. Ešhedu en la ilahe illallah, ve ešhedu enne Muhammeden abduhu ve resuluh.',
      bs: 'Svi pozdravi, molitve i lijepe riječi pripadaju Allahu. Mir neka je s tobom, o Vjerovjesniče, i Allahova milost i Njegovi blagoslovi. Mir neka je s nama i s dobrim Allahovim robovima. Svjedočim da nema boga osim Allaha, i svjedočim da je Muhammed Njegov rob i Njegov poslanik.',
    },
    salli: {
      ar: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ، كَمَا صَلَّيْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ',
      tr: 'Allahumme salli ala Muhammedin ve ala ali Muhammed, kema sallejte ala Ibrahime ve ala ali Ibrahim, inneke hamidun medžid.',
      bs: 'Allahu moj, smiluj se Muhammedu i porodici Muhammedovoj, kao što si se smilovao Ibrahimu i porodici Ibrahimovoj. Ti si, zaista, hvale dostojan i slavan.',
    },
    barik: {
      ar: 'اللَّهُمَّ بَارِكْ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ، كَمَا بَارَكْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ',
      tr: 'Allahumme barik ala Muhammedin ve ala ali Muhammed, kema barekte ala Ibrahime ve ala ali Ibrahim, inneke hamidun medžid.',
      bs: 'Allahu moj, blagoslovi Muhammeda i porodicu Muhammedovu, kao što si blagoslovio Ibrahima i porodicu Ibrahimovu. Ti si, zaista, hvale dostojan i slavan.',
    },
    rabbenaAtina: {
      ar: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ',
      tr: 'Rabbena atina fid-dunja haseneten ve fil-ahireti haseneten ve kina azaben-nar.',
      bs: 'Gospodaru naš, podaj nam dobro i na ovome i na onome svijetu, i sačuvaj nas patnje u ognju! (El-Bekara, 201)',
    },
    rabbenagfirli: {
      ar: 'رَبَّنَا اغْفِرْ لِي وَلِوَالِدَيَّ وَلِلْمُؤْمِنِينَ يَوْمَ يَقُومُ الْحِسَابُ',
      tr: "Rabbenagfirli ve li validejje ve lil-mu'minine jevme jekumul-hisab.",
      bs: 'Gospodaru naš, oprosti meni, i roditeljima mojim, i svim vjernicima – na Dan kad se bude polagao račun! (Ibrahim, 41)',
      audio: ayah(14, 41),
    },
    selam: { ar: 'السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللَّهِ', tr: 'Es-selamu alejkum ve rahmetullah', bs: 'Mir neka je s vama i Allahova milost.' },
  };

  // Tanzil quran-simple; Korkut's Bosnian.
  const FATIHA = [
    { ar: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ', tr: 'Bismillahir-rahmanir-rahim', bs: 'U ime Allaha, Milostivog, Samilosnog!' },
    { ar: 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ', tr: 'Elhamdu lillahi rabbil-alemin', bs: 'Tebe, Allaha, Gospodara svjetova, hvalimo,' },
    { ar: 'الرَّحْمَٰنِ الرَّحِيمِ', tr: 'Er-rahmanir-rahim', bs: 'Milostivog, Samilosnog,' },
    { ar: 'مَالِكِ يَوْمِ الدِّينِ', tr: 'Maliki jevmid-din', bs: 'Vladara Dana sudnjeg,' },
    { ar: 'إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ', tr: "Ijjake na'budu ve ijjake neste'in", bs: 'Tebi se klanjamo i od Tebe pomoć tražimo!' },
    { ar: 'اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ', tr: 'Ihdinas-siratal-mustekim', bs: 'Uputi nas na Pravi put,' },
    {
      ar: 'صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ',
      tr: "Siratallezine en'amte alejhim, gajril-magdubi alejhim ve led-dallin",
      bs: 'na Put onih kojima si milost Svoju darovao, a ne onih koji su protiv sebe srdžbu izazvali, niti onih koji su zalutali!',
    },
  ].map((a, i) => ({ ...a, audio: ayah(1, i + 1) }));

  const SURAS = [
    {
      name: 'El-Ihlas',
      ayat: [
        { ar: 'قُلْ هُوَ اللَّهُ أَحَدٌ', tr: 'Kul huvallahu ehad', bs: 'Reci: "On je Allah – Jedan!' },
        { ar: 'اللَّهُ الصَّمَدُ', tr: 'Allahus-samed', bs: 'Allah je Utočište svakom!' },
        { ar: 'لَمْ يَلِدْ وَلَمْ يُولَدْ', tr: 'Lem jelid ve lem juled', bs: 'Nije rodio i rođen nije,' },
        { ar: 'وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ', tr: 'Ve lem jekun lehu kufuven ehad', bs: 'i niko Mu ravan nije!"' },
      ].map((a, i) => ({ ...a, audio: ayah(112, i + 1) })),
    },
    {
      name: 'El-Kevser',
      ayat: [
        { ar: 'إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ', tr: "Inna a'tajnakel-kevser", bs: 'Mi smo ti, uistinu, mnogo dobro dali,' },
        { ar: 'فَصَلِّ لِرَبِّكَ وَانْحَرْ', tr: 'Fe salli li rabbike venhar', bs: 'zato se Gospodaru svome moli i kurban kolji,' },
        { ar: 'إِنَّ شَانِئَكَ هُوَ الْأَبْتَرُ', tr: "Inne šani'eke huvel-ebter", bs: 'onaj koji tebe mrzi sigurno će on bez spomena ostati.' },
      ].map((a, i) => ({ ...a, audio: ayah(108, i + 1) })),
    },
    {
      name: 'El-Asr',
      ayat: [
        { ar: 'وَالْعَصْرِ', tr: 'Vel-asr', bs: 'Tako mi vremena –' },
        { ar: 'إِنَّ الْإِنْسَانَ لَفِي خُسْرٍ', tr: 'Innel-insane lefi husr', bs: 'čovjek, doista, gubi,' },
        {
          ar: 'إِلَّا الَّذِينَ آمَنُوا وَعَمِلُوا الصَّالِحَاتِ وَتَوَاصَوْا بِالْحَقِّ وَتَوَاصَوْا بِالصَّبْرِ',
          tr: 'Illellezine amenu ve amilus-salihati ve tevasav bil-hakki ve tevasav bis-sabr',
          bs: 'samo ne oni koji vjeruju i dobra djela čine, i koji jedni drugima istinu preporučuju i koji jedni drugima preporučuju strpljenje.',
        },
      ].map((a, i) => ({ ...a, audio: ayah(103, i + 1) })),
    },
  ];

  // ------------------------------------------------------------ abdest --

  // count: how many times; farz: one of the four farzes of abdest (Hanafi).
  const WUDU = [
    {
      bs: 'Nijjet i Bismilla',
      en: 'Intention and Bismillah',
      sunnet: true,
      how: 'Zasuči rukave. U srcu odluči da uzimaš abdest radi Allaha, i reci:',
      say: ['bismillah'],
      tip: 'Uzmi čistu vodu i ne rasipaj je.',
    },
    {
      bs: 'Ruke do zglavaka',
      en: 'Hands to the wrists',
      count: 3,
      sunnet: true,
      how: 'Operi obje ruke do zglavaka, tri puta. Protrljaj i između prstiju.',
      tip: 'Ako imaš prsten ili sat, pomjeri ga, da voda dođe i ispod njega.',
    },
    {
      bs: 'Usta',
      en: 'Mouth',
      count: 3,
      sunnet: true,
      how: 'Desnom rukom zahvati vode, dobro isperi usta i izbaci vodu. Tri puta, svaki put novom vodom.',
      tip: 'Kad postiš, vodu nemoj grgljati, samo isperi usta.',
    },
    {
      bs: 'Nos',
      en: 'Nose',
      count: 3,
      sunnet: true,
      how: 'Desnom rukom uvuci malo vode u nos, a lijevom ga izduhaj. Tri puta, svaki put novom vodom.',
      tip: 'Kad postiš, vodu nemoj uvlačiti duboko u nos.',
    },
    { bs: 'Lice', en: 'Face', count: 3, farz: true, how: 'Operi cijelo lice, tri puta: od početka kose do ispod brade, i od uha do uha.' },
    { bs: 'Ruke do iza laktova', en: 'Arms past the elbows', count: 3, farz: true, how: 'Operi desnu ruku, od prstiju pa malo iza lakta, tri puta. Onda isto lijevu.' },
    {
      bs: 'Mesh',
      en: 'Wiping the head, ears and neck',
      count: 1,
      farz: true,
      how: 'Mokrim rukama jednom pređi preko glave, od čela prema potiljku. Kažiprstima potari uši iznutra, a palčevima izvana. Nadlanicama potari vrat.',
    },
    {
      bs: 'Noge do iza članaka',
      en: 'Feet past the ankles',
      count: 3,
      farz: true,
      how: 'Operi desnu nogu, malo iza članka, tri puta, pa onda lijevu. Malim prstom lijeve ruke protrljaj između nožnih prstiju.',
    },
    { bs: 'Šehadet', en: 'The shahada', how: 'Abdest je gotov! Na kraju je lijepo proučiti:', say: ['sehadet'] },
  ];
  // The four farzes of abdest (Hanafi), and which step each one is.
  const WUDU_FARZ = [
    [4, 'Lice'],
    [5, 'Ruke s laktovima'],
    [6, 'Mesh četvrtine glave'],
    [7, 'Noge s člancima'],
  ];

  // ------------------------------------------------------------- namaz --

  // parts: tabs; each part lists what is said, [key, times] when repeated.
  const SALAH = [
    {
      id: 'nijjet',
      bs: 'Nijjet',
      en: 'Intention (niyyah)',
      pose: 'stand',
      how: 'Stani na sedžadu, licem prema Kibli. U srcu odluči koji namaz klanjaš, na primjer: „Nijjet mi je klanjati sabahski farz, radi Allaha.“',
      extra: 'Nijjet je u srcu: znaš koji namaz klanjaš i da ga klanjaš radi Allaha.',
      parts: [],
    },
    {
      id: 'tekbir',
      bs: 'Početni tekbir',
      en: 'Opening takbir',
      pose: 'takbir',
      how: 'Podigni ruke do ušiju, dlanovima prema Kibli, i reci: Allahu ekber. Onda ruke sveži ispod pupka, desnu preko lijeve.',
      extra: 'Djevojčice dižu ruke do ramena, a poslije tekbira ruke stavljaju na prsa.',
      parts: [{ say: ['tekbir'] }],
    },
    {
      id: 'kijam',
      bs: 'Kijam',
      en: 'Standing (qiyam)',
      pose: 'qiyam',
      how: 'Stoj mirno i gledaj u mjesto sedžde. Uči redom:',
      parts: [
        { tab: 'Subhaneke', note: 'Samo u prvom rekatu.', say: ['subhaneke'] },
        { tab: "E'uzu i Bismilla", note: "Tiho. E'uzu samo u prvom rekatu, a Bismilla u svakom rekatu, prije Fatihe.", say: ['euzu', 'bismillah'] },
        { tab: 'El-Fatiha', note: 'U svakom rekatu. Na kraju se tiho kaže: Amin.', fatiha: true },
        {
          tab: 'Sura',
          note: 'Poslije Fatihe uči se sura ili barem tri kratka ajeta. U farzu se to radi u prva dva rekata, a u trećem i četvrtom samo Fatiha. U sunnetu i vitru sura se uči u svakom rekatu.',
          suras: true,
        },
      ],
    },
    {
      id: 'ruku',
      bs: "Ruku'",
      en: "Bowing (ruku')",
      pose: 'ruku',
      how: 'Reci Allahu ekber i pregni se. Rukama obuhvati koljena; leđa i glava neka budu ravni. Tri puta reci:',
      parts: [{ say: ['tekbir', ['ruku', 3]] }],
    },
    {
      id: 'kavma',
      bs: 'Kavma',
      en: 'Rising (qawmah)',
      pose: 'kavma',
      how: "Uspravi se i reci: Semi'allahu limen hamideh. Kad se uspraviš, reci: Rabbena lekel-hamd. Stoj mirno trenutak.",
      parts: [{ say: ['semiallah', 'rabbenaLeke'] }],
    },
    {
      id: 'sedzda',
      bs: 'Sedžda',
      en: 'Prostration (sajdah)',
      pose: 'sedzda',
      how: 'Reci Allahu ekber i spusti se na sedždu: prvo koljena, pa ruke, pa nos i čelo. Tri puta reci:',
      extra: 'Na zemlji je sedam dijelova tijela: čelo s nosom, dva dlana, dva koljena i prsti obje noge.',
      parts: [{ say: ['tekbir', ['sedzda', 3]] }],
    },
    {
      id: 'dzulus',
      bs: 'Džulus',
      en: 'Sitting (jalsah)',
      pose: 'sit',
      how: 'Reci Allahu ekber i sjedni na lijevo stopalo, a desno uspravi, prstima prema Kibli. Ruke stavi na koljena i kratko, mirno posjedi.',
      extra: 'Djevojčice sjede na podu, a stopala izvuku na desnu stranu.',
      parts: [{ say: ['tekbir'] }],
    },
    {
      id: 'sedzda2',
      bs: 'Druga sedžda',
      en: 'Second sajdah',
      pose: 'sedzda',
      how: 'Reci Allahu ekber i opet idi na sedždu, isto kao prvi put. Tri puta reci:',
      extra: "Tako je gotov jedan rekat. Uz Allahu ekber ustaješ na sljedeći. Poslije drugog rekata sjedaš na ka'de.",
      parts: [{ say: ['tekbir', ['sedzda', 3]] }],
    },
    {
      id: 'kade',
      bs: "Ka'de",
      en: 'Sitting (tashahhud)',
      pose: 'sit',
      how: 'Sjedi kao na džulusu. Na prvom sjedenju (u namazu od tri ili četiri rekata) uči se samo Ettehijjatu. Na posljednjem sjedenju uči se sve redom:',
      parts: [
        { tab: 'Ettehijjatu', note: 'Na svakom sjedenju.', say: ['ettehijjatu'] },
        { tab: 'Salli', note: 'Na posljednjem sjedenju.', say: ['salli'] },
        { tab: 'Barik', note: 'Na posljednjem sjedenju.', say: ['barik'] },
        { tab: 'Dove', note: 'Na posljednjem sjedenju, prije selama.', say: ['rabbenaAtina', 'rabbenagfirli'] },
      ],
    },
    {
      id: 'selam',
      bs: 'Selam',
      en: 'Salam',
      pose: 'selam',
      how: 'Okreni glavu udesno, pogledaj u rame i predaj selam. Onda ulijevo, isto. Namaz je gotov!',
      extra: 'Poslije namaza lijepo je proučiti tesbih: 33 puta Subhanallah, 33 puta Elhamdulillah i 33 puta Allahu ekber.',
      parts: [{ say: ['selam'] }],
    },
  ];

  // --------------------------------------------------------- pet namaza --

  const PRAYERS = [
    { bs: 'Sabah', ar: 'الْفَجْر', when: 'u zoru, prije izlaska sunca', units: ['s2', 'f2'] },
    { bs: 'Podne', ar: 'الظُّهْر', when: 'u podne, kad sunce pređe najvišu tačku', units: ['s4', 'f4', 's2'] },
    { bs: 'Ikindija', ar: 'الْعَصْر', when: 'poslijepodne', units: ['s4', 'f4'] },
    { bs: 'Akšam', ar: 'الْمَغْرِب', when: 'čim sunce zađe', units: ['f3', 's2'] },
    { bs: 'Jacija', ar: 'الْعِشَاء', when: 'kad padne noć', units: ['s4', 'f4', 's2', 'v3'] },
  ];
  const UNIT = { s: 'sunnet', f: 'farz', v: 'vitr' };

  // ------------------------------------------------------------ colours --

  const C = {
    bg: '#103b30',
    deep: '#0b2e25',
    tile: '#17503f',
    paper: '#fbf3e2',
    ink: '#1d2a26',
    muted: '#5d6b66',
    line: '#ece1c9',
    green: '#1f7a5a',
    greenDark: '#155c43',
    mint: '#bfe3d2',
    gold: '#e9b23f',
    goldDeep: '#a87a1c',
    goldInk: '#3b2a08',
    water: '#7cc7ea',
    waterLight: '#d3eff9',
  };
  // The child: a blue shirt, a white kapa, grey trousers.
  const K = {
    skin: '#eab48e',
    skinD: '#cf956b',
    hair: '#4a3324',
    cap: '#fbfaf5',
    capD: '#d9d2c2',
    shirt: '#3f7dc2',
    shirtD: '#2c5f97',
    pants: '#4f586a',
    pantsD: '#3a4150',
    sock: '#f3efe6',
    sockD: '#d3ccbd',
  };

  // ------------------------------------------------------------ drawing --

  const f1 = (n) => Math.round(n * 10) / 10;
  const pt = (p) => `${f1(p[0])},${f1(p[1])}`;
  const line = (pts, w, c) => `<path d="M${pts.map(pt).join('L')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const add = (a, d) => [a[0] + d[0], a[1] + d[1]];
  const ARABIC_SVG = 'DejaVu Sans, FreeSerif, sans-serif';

  function starPath(cx, cy, R, r, points) {
    let d = '';
    for (let i = 0; i < points * 2; i++) {
      const rad = i % 2 ? r : R;
      const a = -Math.PI / 2 + (i * Math.PI) / points;
      d += `${i ? 'L' : 'M'}${f1(cx + rad * Math.cos(a))},${f1(cy + rad * Math.sin(a))}`;
    }
    return `${d}Z`;
  }
  const stars = (list, fill) => list.map(([x, y, r]) => `<path d="${starPath(x, y, r, r * 0.45, 5)}" fill="${fill}"/>`).join('');
  /** A crescent opening to the right; rotate it with `rot` degrees. */
  function crescent(cx, cy, r, fill, rot = -20, k = 0.86) {
    const a = (52 * Math.PI) / 180;
    const x = f1(cx + r * Math.cos(a));
    const yb = f1(cy + r * Math.sin(a));
    const yt = f1(cy - r * Math.sin(a));
    const r2 = f1(Math.max(r * k, r * Math.sin(a) + 0.2));
    return `<path transform="rotate(${rot} ${cx} ${cy})" d="M${x},${yb} A${r},${r} 0 1 1 ${x},${yt} A${r2},${r2} 0 1 0 ${x},${yb} Z" fill="${fill}"/>`;
  }
  /** A water drop, its point up. */
  const drop = (x, y, r, fill = C.water) =>
    `<path d="M${f1(x)} ${f1(y - r * 1.7)} Q${f1(x + r * 1.05)} ${f1(y - r * 0.3)} ${f1(x + r)} ${f1(y + r * 0.2)} A${r} ${r} 0 0 1 ${f1(x - r)} ${f1(y + r * 0.2)} Q${f1(x - r * 1.05)} ${f1(y - r * 0.3)} ${f1(x)} ${f1(y - r * 1.7)} Z" fill="${fill}"/>`;
  const arrow = (x1, y1, x2, y2, c, w = 5) => {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const h = 11;
    const p1 = [x2 - h * Math.cos(a - 0.55), y2 - h * Math.sin(a - 0.55)];
    const p2 = [x2 - h * Math.cos(a + 0.55), y2 - h * Math.sin(a + 0.55)];
    return line([[x1, y1], [x2, y2]], w, c) + line([p1, [x2, y2], p2], w, c);
  };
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
  function minaret(x, base, h, w, c) {
    const top = base - h;
    return (
      `<rect x="${x}" y="${top}" width="${w}" height="${h}" fill="${c.wall}"/>` +
      `<rect x="${f1(x - w * 0.3)}" y="${f1(top + h * 0.22)}" width="${f1(w * 1.6)}" height="${f1(Math.max(3, w * 0.45))}" rx="1" fill="${c.trim || c.wall}"/>` +
      `<path d="M${x},${top} L${f1(x + w / 2)},${f1(top - w * 2.6)} L${x + w},${top} Z" fill="${c.roof}"/>`
    );
  }
  function mosque(x, base, s, c) {
    const w = 70 * s;
    const h = 34 * s;
    const top = base - h;
    const r = 22 * s;
    const cx = x + w / 2;
    return (
      `<rect x="${x}" y="${f1(top)}" width="${f1(w)}" height="${f1(h)}" fill="${c.wall}"/>` +
      `<path d="M${f1(cx - r)},${f1(top)} A${f1(r)},${f1(r)} 0 0 1 ${f1(cx + r)},${f1(top)} Z" fill="${c.dome}"/>` +
      `<path d="M${f1(cx - 7 * s)},${base} L${f1(cx - 7 * s)},${f1(base - 14 * s)} A${f1(7 * s)},${f1(7 * s)} 0 0 1 ${f1(cx + 7 * s)},${f1(base - 14 * s)} L${f1(cx + 7 * s)},${base} Z" fill="${c.door}"/>`
    );
  }

  // ---- the child, from the side, facing the qibla on the right --------

  /** Hair at the back, a white kapa on top, and no face. */
  function head(H, rot) {
    const [x, y] = H;
    return (
      `<g transform="rotate(${rot} ${x} ${y})">` +
      `<circle cx="${x}" cy="${y}" r="23" fill="${K.hair}"/><circle cx="${x + 5}" cy="${y + 4}" r="20.5" fill="${K.skin}"/>` +
      `<path d="M${x - 23.6} ${y - 1} A23.6 22.5 0 0 1 ${x + 23.6} ${y - 4} Z" fill="${K.cap}"/><path d="M${x - 23.6} ${y - 1} L${x + 23.6} ${y - 4}" stroke="${K.capD}" stroke-width="3"/>` +
      `</g>`
    );
  }
  function hand(W, kind, fill) {
    const [x, y] = W;
    if (kind === 'up') return `<rect x="${x - 8}" y="${y - 24}" width="16" height="32" rx="8" fill="${fill}"/>`;
    if (kind === 'flat') return `<ellipse cx="${x}" cy="${y}" rx="14" ry="5.5" fill="${fill}"/>`;
    return `<circle cx="${x}" cy="${y}" r="9.5" fill="${fill}"/>`;
  }
  /** A child in a pose: joints A ankle, T toe, K knee, P hip, S shoulders, H head, Sh-E-W arm. */
  function figure(f) {
    const o = f.far || [-7, -3];
    let s = '';
    s += line([add(f.P, o), add(f.K, o), add(f.A, o)], 27, K.pantsD) + line([add(f.A, o), add(f.T, o)], 15, K.sockD);
    if (f.fE) s += line([f.fSh, f.fE, f.fW], 17, K.shirtD) + hand(f.fW, f.hand, K.skinD);
    s += line([f.P, f.K, f.A], 29, K.pants) + line([f.A, f.T], 16, K.sock);
    s += line([f.P, f.S], 54, K.shirt) + line([f.P, lerp(f.P, f.K, 0.45)], 50, K.shirt);
    s += head(f.H, f.hr || 0);
    s += line([f.Sh, f.E, f.W], 22, K.shirtD) + line([f.Sh, f.E, f.W], 17, K.shirt) + hand(f.W, f.hand, K.skin);
    return s;
  }
  const STAND = { A: [200, 316], T: [228, 322], K: [202, 248], P: [202, 178], S: [206, 98], H: [210, 50] };
  const POSES = {
    stand: { ...STAND, Sh: [208, 104], E: [205, 158], W: [209, 208] },
    takbir: { ...STAND, Sh: [208, 104], E: [238, 128], W: [218, 64], hand: 'up', fSh: [204, 104], fE: [232, 130], fW: [222, 60] },
    qiyam: { ...STAND, Sh: [208, 104], E: [214, 152], W: [238, 172] },
    ruku: { A: [150, 316], T: [178, 322], K: [152, 248], P: [152, 176], S: [236, 178], H: [270, 176], hr: 90, Sh: [230, 186], E: [198, 222], W: [166, 244], fSh: [226, 184], fE: [194, 220], fW: [160, 242] },
    sedzda: { A: [148, 306], T: [140, 328], K: [214, 322], P: [196, 252], S: [268, 298], H: [298, 306], hr: 105, Sh: [262, 294], E: [246, 318], W: [270, 329], hand: 'flat', far: [-8, -2] },
    sit: { A: [192, 302], T: [204, 329], K: [264, 320], P: [200, 292], S: [204, 212], H: [208, 164], Sh: [206, 218], E: [214, 266], W: [250, 296], far: [-6, -4] },
  };

  /** Selam, seen from behind: the head turned right, first right, then left. */
  function backSit(mini) {
    let s = `<path d="M150 332 Q150 292 178 286 H262 Q290 292 290 332 Z" fill="${K.pants}"/>`;
    s += `<ellipse cx="196" cy="322" rx="18" ry="9" fill="${K.sock}"/><rect x="234" y="292" width="20" height="38" rx="10" fill="${K.sock}"/>`;
    s += `<path d="M178 204 Q220 192 262 204 L278 300 Q220 314 162 300 Z" fill="${K.shirt}"/>`;
    s += line([[182, 214], [172, 290]], 22, K.shirtD) + line([[182, 214], [172, 290]], 17, K.shirt) + line([[258, 214], [268, 290]], 22, K.shirtD) + line([[258, 214], [268, 290]], 17, K.shirt);
    s += `<rect x="208" y="176" width="26" height="30" rx="10" fill="${K.skinD}"/>`;
    s += `<circle cx="238" cy="166" r="18" fill="${K.skin}"/><circle cx="222" cy="160" r="24" fill="${K.hair}"/>`;
    s += `<g transform="rotate(12 222 160)"><path d="M197.5 156 A24.5 23 0 0 1 246.5 156 Z" fill="${K.cap}"/><path d="M197.5 156 H246.5" stroke="${K.capD}" stroke-width="3"/></g>`;
    if (!mini) {
      s += `<path d="M256 118 Q290 108 308 136" fill="none" stroke="${C.green}" stroke-width="5" stroke-linecap="round"/>` + line([[296, 134], [309, 139], [311, 125]], 5, C.green);
      s += `<path d="M184 118 Q150 108 132 136" fill="none" stroke="${C.green}" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 9"/>` + line([[144, 134], [131, 139], [129, 125]], 5, C.green);
      s += `<circle cx="318" cy="108" r="15" fill="${C.gold}"/><text x="318" y="114.5" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="18" fill="${C.goldInk}">1</text>`;
      s += `<circle cx="122" cy="108" r="15" fill="${C.paper}" stroke="${C.gold}" stroke-width="3"/><text x="122" y="114.5" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="18" fill="${C.goldInk}">2</text>`;
    }
    return s;
  }

  /** The room: a window, the prayer mat, and the Kaaba on the right to show the qibla. */
  function room(inner, ahead) {
    return (
      `<rect width="440" height="400" fill="#f1e6cf"/>` +
      `<path d="M44 232 V126 Q44 88 84 70 Q124 88 124 126 V232 Z" fill="#cfe6f2" stroke="#d8c7a6" stroke-width="7"/>` +
      `<path d="M84 74 V232 M47 152 H121" stroke="#d8c7a6" stroke-width="4"/>` +
      (ahead ? kaaba(200, 86, 0.72) : kaaba(372, 90, 0.72) + arrow(318, 74, 360, 74, C.green, 4.5)) +
      `<rect y="336" width="440" height="64" fill="#d9c29c"/><rect y="336" width="440" height="4" fill="#c7ab80"/>` +
      `<rect x="64" y="326" width="312" height="11" rx="3" fill="#a8323a"/><rect x="64" y="329" width="312" height="2.5" fill="#e2b14c"/>` +
      `<path d="M64 328 h-8 M64 332 h-8 M64 336 h-8 M376 328 h8 M376 332 h8 M376 336 h8" stroke="#e2b14c" stroke-width="2"/>` +
      inner
    );
  }
  function poseInner(pose, mini) {
    if (pose === 'selam') return backSit(mini);
    // Kavma: standing up straight again after ruku'.
    if (pose === 'kavma') return figure(POSES.stand) + (mini ? '' : arrow(282, 226, 282, 146, C.green, 6));
    return figure(POSES[pose]);
  }
  const poseSvg = (pose) => `<svg viewBox="0 0 440 400" width="100%" height="100%" aria-hidden="true">${room(poseInner(pose, false), pose === 'selam')}</svg>`;
  const poseMini = (pose) => `<svg viewBox="96 12 250 326" width="100%" height="100%" aria-hidden="true">${poseInner(pose, true)}</svg>`;

  // ---- abdest: the tap, the basin, hands, and the child from behind ---

  function tiles(fill = '#e4eef2', grout = '#d2e0e6') {
    let d = '';
    for (let x = 44; x < 440; x += 44) d += `M${x} 0 V400 `;
    for (let y = 44; y < 400; y += 44) d += `M0 ${y} H440 `;
    return `<rect width="440" height="400" fill="${fill}"/><path d="${d}" stroke="${grout}" stroke-width="2"/>`;
  }
  /** A brass tap seen from the front, its spout pointing down. */
  function tap(x, y) {
    return (
      `<rect x="${x - 5}" y="${y - 34}" width="10" height="20" rx="3" fill="#a8792c"/><circle cx="${x}" cy="${y - 36}" r="8" fill="#c9973f"/>` +
      `<circle cx="${x}" cy="${y}" r="19" fill="#b88a36"/><circle cx="${x}" cy="${y}" r="13" fill="#c9973f"/>` +
      `<rect x="${x - 9}" y="${y}" width="18" height="38" rx="7" fill="#c9973f"/><rect x="${x + 2}" y="${y}" width="7" height="38" rx="3" fill="#a8792c"/>` +
      `<ellipse cx="${x}" cy="${y + 38}" rx="9.5" ry="3.5" fill="#6e4d1c"/>`
    );
  }
  function stream(x, y1, y2) {
    const m = (y1 + y2) / 2;
    return (
      `<path d="M${x - 6} ${y1} C${x - 7} ${m} ${x - 5} ${y2 - 10} ${x - 7} ${y2} H${x + 7} C${x + 5} ${y2 - 10} ${x + 7} ${m} ${x + 6} ${y1} Z" fill="${C.water}"/>` +
      `<path d="M${x - 1.5} ${y1 + 6} V${y2 - 6}" stroke="${C.waterLight}" stroke-width="3" stroke-linecap="round"/>`
    );
  }
  function basin(cx, top, w) {
    return (
      `<path d="M${cx - w / 2 + 12} ${top + 14} Q${cx - w / 2 + 20} ${top + 74} ${cx} ${top + 80} Q${cx + w / 2 - 20} ${top + 74} ${cx + w / 2 - 12} ${top + 14} Z" fill="#f4f2ec"/>` +
      `<rect x="${cx - w / 2}" y="${top}" width="${w}" height="16" rx="8" fill="#ffffff" stroke="#d6d2c6" stroke-width="2"/>`
    );
  }
  /** A copper ibrik. */
  function ibrik(x, base, sc) {
    return (
      `<g transform="translate(${x} ${base}) scale(${sc})">` +
      `<path d="M20 -30 Q42 -40 48 -66" stroke="#c9733a" stroke-width="6" fill="none" stroke-linecap="round"/>` +
      `<path d="M-20 -50 Q-42 -44 -24 -16" stroke="#a85a2a" stroke-width="5" fill="none" stroke-linecap="round"/>` +
      `<path d="M-22 0 Q-32 -30 -14 -46 L-10 -64 H10 L14 -46 Q32 -30 22 0 Z" fill="#c9733a"/>` +
      `<path d="M-12 -64 H12 L8 -72 H-8 Z" fill="#a85a2a"/><circle cx="0" cy="-75" r="4" fill="#a85a2a"/>` +
      `<path d="M-25 -22 H25" stroke="#e0a066" stroke-width="3"/>` +
      `</g>`
    );
  }
  /** A hand like a mitten, its wrist at (x, y), fingers up before `rot`; the forearm hangs below. */
  function mitten(x, y, rot, sc, o = {}) {
    const len = o.armLen || 90;
    let s = `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${o.flip ? -sc : sc} ${sc})">`;
    if (o.arm !== false) s += `<rect x="-15" y="-4" width="30" height="${len}" rx="12" fill="${K.skin}"/>`;
    if (o.sleeve) s += `<rect x="-21" y="${len - 34}" width="42" height="60" rx="10" fill="${K.shirt}"/><rect x="-21" y="${len - 34}" width="42" height="10" rx="4" fill="${K.shirtD}"/>`;
    s += `<rect x="-18" y="-38" width="36" height="40" rx="14" fill="${K.skin}"/><rect x="-17" y="-66" width="31" height="38" rx="13" fill="${K.skin}"/>`;
    s += `<path d="M-9 -61 V-38 M-1.5 -63 V-38 M6 -61 V-38" stroke="${K.skinD}" stroke-width="2" stroke-linecap="round"/>`;
    s += `<rect x="11" y="-44" width="12" height="28" rx="6" fill="${K.skin}" transform="rotate(32 17 -30)"/>`;
    if (o.wrist) s += `<path d="M-22 4 H22" stroke="${C.gold}" stroke-width="4" stroke-dasharray="6 5" stroke-linecap="round"/>`;
    return `${s}</g>`;
  }
  /** A cupped hand, from the side, holding water. */
  function cupped(x, y, sc = 1) {
    return (
      `<g transform="translate(${x} ${y}) scale(${sc})">` +
      `<path d="M30 26 Q60 32 74 54 L58 64 Q46 46 22 34 Z" fill="${K.skin}"/>` +
      `<path d="M-50 -8 Q-48 30 0 34 Q46 30 50 -12 Q30 6 0 6 Q-26 6 -50 -8 Z" fill="${K.skin}"/>` +
      `<path d="M-50 -8 Q-58 -20 -50 -24 Q-40 -20 -38 -4 Z" fill="${K.skin}"/>` +
      `<ellipse cx="0" cy="3" rx="42" ry="8" fill="${C.water}"/><ellipse cx="-8" cy="1" rx="16" ry="3" fill="${C.waterLight}"/>` +
      `<path d="M50 -12 Q60 -24 52 -32 Q44 -26 40 -8 Z" fill="${K.skinD}"/>` +
      `</g>`
    );
  }
  // Only one picture with an inset is on screen at a time, so one id will do.
  const inset = (inner) =>
    `<defs><clipPath id="ns-inset"><circle cx="96" cy="96" r="76"/></clipPath></defs>` +
    `<circle cx="96" cy="96" r="78" fill="#ffffff"/><g clip-path="url(#ns-inset)">${inner}</g>` +
    `<circle cx="96" cy="96" r="78" fill="none" stroke="${C.green}" stroke-width="5"/>`;

  /** The child at the basin, from behind. arms: none, mouth, nose, face or mesh. */
  function backKid(arms) {
    const cx = 190;
    const sleeve = (pts) => line(pts, 40, K.shirtD) + line(pts, 34, K.shirt);
    const fore = (pts) => line(pts, 26, K.skin);
    let s = '';
    // Hands at the face go behind the head.
    if (arms === 'mouth' || arms === 'face') s += fore([[316, 298], [236, 258]]) + sleeve([[262, 330], [316, 298]]);
    if (arms === 'nose') s += fore([[314, 290], [234, 246]]) + sleeve([[262, 330], [314, 290]]);
    if (arms === 'face') s += fore([[64, 298], [144, 258]]) + sleeve([[118, 330], [64, 298]]);
    s += `<path d="M30 400 Q34 334 92 318 Q${cx} 296 288 318 Q346 334 350 400 Z" fill="${K.shirt}"/>`;
    s += `<rect x="${cx - 20}" y="268" width="40" height="44" rx="14" fill="${K.skinD}"/>`;
    s += `<ellipse cx="${cx - 53}" cy="246" rx="9" ry="14" fill="${K.skinD}"/><ellipse cx="${cx + 53}" cy="246" rx="9" ry="14" fill="${K.skinD}"/>`;
    s += `<circle cx="${cx}" cy="232" r="54" fill="${K.hair}"/>`;
    if (arms !== 'mesh') s += `<path d="M${cx - 55} 224 A55 54 0 0 1 ${cx + 55} 224 Z" fill="${K.cap}"/><path d="M${cx - 55} 224 H${cx + 55}" stroke="${K.capD}" stroke-width="5"/>`;
    if (arms === 'mesh') {
      s += sleeve([[118, 330], [74, 262]]) + fore([[74, 262], [150, 210]]) + sleeve([[262, 330], [306, 262]]) + fore([[306, 262], [230, 210]]);
      s += mitten(154, 216, 22, 0.62, { arm: false, flip: true }) + mitten(226, 216, -22, 0.62, { arm: false });
      s += `<path d="M190 186 V252" stroke="#ffffff" stroke-width="5" stroke-dasharray="1 10" stroke-linecap="round"/>` + line([[179, 248], [190, 261], [201, 248]], 5, '#ffffff');
      s += drop(150, 168, 5) + drop(232, 170, 5);
    }
    return s;
  }
  function bubble(text, size, w = 248) {
    return (
      `<path d="M36 28 H${20 + w - 16} Q${20 + w} 28 ${20 + w} 44 V104 Q${20 + w} 120 ${20 + w - 16} 120 H172 L156 158 L146 120 H36 Q20 120 20 104 V44 Q20 28 36 28 Z" fill="#ffffff" stroke="#d6d2c6" stroke-width="2"/>` +
      `<text x="${20 + w / 2}" y="${size > 26 ? 88 : 84}" text-anchor="middle" direction="rtl" font-family="${ARABIC_SVG}" font-size="${size}" fill="#1f5a46">${text}</text>`
    );
  }
  const sinkBack = (water) => tiles() + basin(310, 176, 200) + tap(310, 72) + (water ? stream(310, 110, 182) : '');

  function wuduScene(i) {
    let s = '';
    switch (i) {
      case 0:
        // Nijjet and Bismilla: at the basin, the ibrik beside it.
        s = sinkBack(false) + ibrik(388, 178, 0.85) + backKid('none') + bubble('بِسْمِ اللَّهِ', 34, 220);
        break;
      case 1:
        // Both hands under the water, up to the wrists.
        s = tiles() + `<rect y="336" width="440" height="64" fill="#f4f2ec"/><rect y="336" width="440" height="5" fill="#dedad0"/>` + tap(220, 44) + stream(220, 82, 232);
        s += mitten(186, 270, 24, 1.1, { flip: true, sleeve: true, armLen: 150, wrist: true }) + mitten(254, 270, -24, 1.1, { sleeve: true, armLen: 150, wrist: true });
        s += drop(150, 196, 5) + drop(292, 204, 4.5) + drop(170, 150, 4) + drop(272, 146, 4) + drop(220, 320, 5) + drop(196, 350, 4);
        break;
      case 2:
        s =
          sinkBack(true) +
          backKid('mouth') +
          inset(
            cupped(96, 126, 0.9) +
              `<path d="M72 60 A24 24 0 1 1 96 84" fill="none" stroke="${C.green}" stroke-width="5" stroke-linecap="round"/>` +
              line([[106, 76], [96, 84], [106, 93]], 5, C.green) +
              `<circle cx="96" cy="60" r="5" fill="${C.water}"/><circle cx="84" cy="48" r="3.5" fill="${C.water}"/><circle cx="108" cy="50" r="3" fill="${C.water}"/>`,
          );
        break;
      case 3:
        s =
          sinkBack(true) +
          backKid('nose') +
          inset(cupped(96, 126, 0.9) + arrow(74, 96, 74, 36, C.green) + arrow(118, 36, 118, 96, '#c4603e') + drop(132, 64, 3.5) + drop(134, 86, 3));
        break;
      case 4:
        s =
          sinkBack(true) +
          backKid('face') +
          inset(
            `<ellipse cx="56" cy="104" rx="8" ry="12" fill="${K.skinD}"/><ellipse cx="136" cy="104" rx="8" ry="12" fill="${K.skinD}"/>` +
              `<ellipse cx="96" cy="104" rx="40" ry="50" fill="${K.skin}"/>` +
              `<path d="M55 96 Q54 50 96 48 Q138 50 137 96 Q122 70 96 70 Q70 70 55 96 Z" fill="${K.hair}"/>` +
              `<path d="M48 76 Q96 56 144 76 L150 110 Q144 164 96 166 Q48 164 42 110 Z" fill="none" stroke="${C.gold}" stroke-width="3.5" stroke-dasharray="7 6"/>` +
              drop(82, 112, 3.5) +
              drop(112, 126, 3.5) +
              drop(98, 92, 3),
          );
        break;
      case 5: {
        // The forearm under the tap, the water running down past the elbow.
        s = tiles() + `<rect y="344" width="440" height="56" fill="#f4f2ec"/><rect y="344" width="440" height="5" fill="#dedad0"/>` + tap(334, 48) + stream(334, 86, 166);
        s += line([[112, 300], [138, 360]], 44, K.skin) + line([[132, 346], [156, 420]], 54, K.shirtD) + line([[132, 346], [156, 420]], 48, K.shirt);
        s += line([[112, 300], [314, 180]], 42, K.skin) + mitten(318, 178, 59, 1, { arm: false });
        s += line([[300, 164], [108, 278]], 7, C.water) + drop(96, 322, 5) + drop(102, 348, 4.5) + drop(94, 372, 4);
        s += `<circle cx="112" cy="300" r="38" fill="none" stroke="${C.gold}" stroke-width="4.5" stroke-dasharray="8 7"/>`;
        s += arrow(286, 236, 190, 292, C.green);
        break;
      }
      case 6:
        // Mesh: wet hands over the head, from the forehead to the back.
        s = sinkBack(false) + backKid('mesh');
        break;
      case 7: {
        // The foot under a low tap, washed past the ankle.
        s = tiles() + `<rect y="330" width="440" height="70" fill="#cfc6b4"/><rect y="330" width="440" height="6" fill="#b9ae98"/><rect x="250" y="352" width="120" height="14" rx="4" fill="#a99e88"/>`;
        s += tap(320, 120) + stream(320, 158, 286);
        s += line([[196, -10], [200, 150]], 66, K.pants) + `<rect x="164" y="136" width="72" height="22" rx="8" fill="${K.pantsD}"/>`;
        s += line([[200, 156], [206, 262]], 46, K.skin);
        s += `<path d="M182 248 Q168 300 186 314 L304 316 Q328 315 326 298 Q322 284 292 280 L238 266 Q232 254 230 244 Z" fill="${K.skin}"/>`;
        s += `<circle cx="216" cy="270" r="8" fill="${K.skinD}"/><path d="M310 302 q5 5 10 0 M298 305 q5 5 10 0" stroke="${K.skinD}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
        s += `<ellipse cx="214" cy="266" rx="46" ry="18" fill="none" stroke="${C.gold}" stroke-width="4.5" stroke-dasharray="8 7" transform="rotate(-8 214 266)"/>`;
        s += drop(300, 268, 5) + drop(344, 290, 4.5) + drop(286, 324, 4);
        s += inset(
          `<path d="M70 172 Q58 124 68 84 Q78 62 104 64 Q130 68 130 100 Q128 136 120 172 Z" fill="${K.skin}"/>` +
            [
              [72, 66, 9],
              [88, 56, 10],
              [105, 54, 9],
              [119, 60, 8],
              [130, 70, 7],
            ]
              .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${K.skin}" stroke="${K.skinD}" stroke-width="2"/>`)
              .join('') +
            line([[156, 26], [126, 64]], 12, K.skinD) +
            `<ellipse cx="129" cy="60" rx="4" ry="5" fill="#f6d2bd" transform="rotate(38 129 60)"/>`,
        );
        break;
      }
      case 8:
      default:
        // Šehadet: abdest done, at the window.
        s =
          `<rect width="440" height="400" fill="#f1e6cf"/>` +
          `<path d="M240 300 V110 Q240 50 324 26 Q408 50 408 110 V300 Z" fill="#cfe6f2" stroke="#d8c7a6" stroke-width="8"/>` +
          `<circle cx="366" cy="86" r="16" fill="#fbe7a1"/><path d="M262 200 Q300 188 336 200 Z M300 140 Q330 128 360 140 Z" fill="#ffffff"/>` +
          `<path d="M324 30 V300 M244 186 H404" stroke="#d8c7a6" stroke-width="5"/>` +
          backKid('none') +
          bubble('أَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ', 22, 236);
        break;
    }
    return s;
  }
  const wuduSvg = (i) => `<svg viewBox="0 0 440 400" width="100%" height="100%" aria-hidden="true">${wuduScene(i)}</svg>`;

  // ---- the five prayers: their sky -----------------------------------

  const SKIES = [
    { top: '#2d4a7a', low: '#f0b27a' },
    { top: '#6fbbe6', low: '#a9daf2' },
    { top: '#8ec6e6', low: '#f3d9a4' },
    { top: '#b8566f', low: '#f19a5b' },
    { top: '#1c2b4f', low: '#2a3c66' },
  ];
  function skyBody(i, x, w, h) {
    const cx = x + w / 2;
    switch (i) {
      case 0:
        return `<circle cx="${cx}" cy="${h * 0.86}" r="${w * 0.17}" fill="#ffd27a"/>` + stars([[x + w * 0.2, h * 0.2, 2], [x + w * 0.78, h * 0.3, 1.8]], '#f6e7b8');
      case 1:
        return `<circle cx="${cx}" cy="${h * 0.24}" r="${w * 0.15}" fill="#ffd54a"/>`;
      case 2:
        return `<circle cx="${x + w * 0.68}" cy="${h * 0.5}" r="${w * 0.14}" fill="#ffc94a"/>`;
      case 3:
        return `<circle cx="${cx}" cy="${h * 0.9}" r="${w * 0.19}" fill="#ffdd8a"/>`;
      default:
        return crescent(cx, h * 0.36, w * 0.15, '#f6e7b8', -25) + stars([[x + w * 0.22, h * 0.2, 2], [x + w * 0.8, h * 0.56, 1.8], [x + w * 0.78, h * 0.16, 1.6]], '#f6e7b8');
    }
  }
  function skyIcon(i) {
    const k = SKIES[i];
    return `<svg viewBox="0 0 92 62" width="100%" height="100%" aria-hidden="true"><rect width="92" height="62" fill="${k.top}"/><rect y="34" width="92" height="28" fill="${k.low}"/>${skyBody(i, 0, 92, 62)}<path d="M0 54 Q46 46 92 54 V62 H0 Z" fill="#2f6b4f"/></svg>`;
  }
  function fiveArt() {
    let s = '';
    SKIES.forEach((k, i) => {
      const x = i * 60;
      s += `<rect x="${x}" y="0" width="60" height="240" fill="${k.top}"/><rect x="${x}" y="120" width="60" height="120" fill="${k.low}"/>${skyBody(i, x, 60, 190)}`;
    });
    s += `<path d="M0 182 Q150 164 300 182 V240 H0 Z" fill="#2f6b4f"/>`;
    s += mosque(116, 206, 1, { wall: '#efe6d4', dome: '#3f7a9a', door: '#2f6b4f' }) + minaret(96, 206, 74, 9, { wall: '#efe6d4', trim: '#d9cbb0', roof: '#3f7a9a' }) + minaret(196, 206, 74, 9, { wall: '#efe6d4', trim: '#d9cbb0', roof: '#3f7a9a' });
    return `<svg viewBox="0 0 300 240" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${s}</svg>`;
  }

  const ICON = {
    left: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
    right: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
    stop: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/></svg>',
    drop: (size = 18) => `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true">${drop(10, 12.5, 5.6, '#4aa8d8')}</svg>`,
    check: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  };

  function css(F, A) {
    return `
.ns { position: relative; width: 100%; height: 100%; overflow: hidden; background: ${C.bg}; color: ${C.paper};
  font: 400 18px/1.3 ${F}; user-select: none; -webkit-user-select: none; touch-action: none; -webkit-tap-highlight-color: transparent; }
.ns * { box-sizing: border-box; }
:where(.ns) button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; outline: none;
  text-align: left; -webkit-tap-highlight-color: transparent; }
.ns svg { display: block; }
.ns [hidden] { display: none !important; }
.ns .ar { font-family: ${A}; direction: rtl; unicode-bidi: isolate; }

.ns-top { position: absolute; left: 160px; right: 160px; top: 14px; height: 56px; display: flex; align-items: center; justify-content: center;
  gap: 14px; pointer-events: none; white-space: nowrap; }
.ns-top b { font-weight: 600; font-size: 30px; letter-spacing: -.01em; }
.ns-top span { font-weight: 600; font-size: 18px; color: ${C.mint}; }

.ns-menu { position: absolute; left: 0; right: 0; top: 92px; display: flex; justify-content: center; gap: 24px; }
.ns-card { width: 300px; height: 408px; display: flex; flex-direction: column; border-radius: 26px; overflow: hidden; background: ${C.paper}; color: ${C.ink};
  box-shadow: 0 5px 0 ${C.deep}; }
.ns-card:active { transform: translateY(3px); box-shadow: 0 2px 0 ${C.deep}; }
.ns-card .art { height: 250px; flex: none; }
.ns-card b { margin: 18px 22px 4px; font-weight: 600; font-size: 31px; letter-spacing: -.01em; }
.ns-card span { margin: 0 22px; font-size: 17px; line-height: 1.3; color: ${C.muted}; }
.ns-credit { position: absolute; left: 40px; right: 40px; bottom: 14px; text-align: center; font-size: 12.5px; line-height: 1.35; color: #8fb5a6; }

.ns-art { position: absolute; left: 20px; top: 84px; width: 440px; height: 400px; border-radius: 24px; overflow: hidden; background: #f1e6cf; }
.ns-panel { position: absolute; left: 476px; right: 20px; top: 84px; height: 400px; display: flex; flex-direction: column; border-radius: 24px;
  padding: 16px 20px 12px; background: ${C.paper}; color: ${C.ink}; }
.ns-head { flex: none; display: flex; align-items: center; gap: 12px; }
.ns-num { width: 46px; height: 46px; flex: none; border-radius: 50%; display: grid; place-items: center; background: ${C.green}; color: #fff;
  font-weight: 600; font-size: 22px; }
.ns-name { min-width: 0; font-weight: 600; font-size: 28px; line-height: 1.1; letter-spacing: -.01em; }
.ns-name small { display: block; margin-top: 3px; font-weight: 400; font-size: 15px; letter-spacing: 0; color: ${C.muted}; }
.ns-badges { margin-left: auto; flex: none; display: flex; align-items: center; gap: 8px; }
.ns-count { display: flex; align-items: center; gap: 2px; padding: 4px 12px 4px 8px; border-radius: 16px; background: #dff0f8; color: #1d5f86;
  font-weight: 600; font-size: 22px; }
.ns-farz { padding: 5px 12px; border-radius: 14px; background: ${C.green}; color: #fff; font-weight: 600; font-size: 15px; }
.ns-farz.sunnet { background: #d7ebe2; color: #1f6a50; }
.ns-how { flex: none; margin: 12px 0 6px; font-size: 18.5px; line-height: 1.38; }
.ns-how.big { margin: 16px 0 10px; font-size: 21px; line-height: 1.4; }
.ns-fbox { margin-top: 10px; padding: 10px 12px 12px; border-radius: 14px; background: #f2e9d4; }
.ns-fbox b { display: block; margin-bottom: 8px; font-weight: 600; font-size: 15px; }
.ns-fz { display: flex; flex-wrap: wrap; gap: 6px; }
.ns-fz span { padding: 6px 12px; border-radius: 14px; background: #fffaf0; color: ${C.muted}; font-weight: 600; font-size: 15px; }
.ns-fz span.on { background: ${C.green}; color: #fff; }
.ns-tabs { flex: none; display: flex; gap: 6px; margin: 4px 0 6px; }
.ns-tab { height: 44px; padding: 0 15px; border-radius: 22px; background: ${C.line}; color: ${C.ink}; font-weight: 600; font-size: 16px; white-space: nowrap; }
.ns-tab.on { background: ${C.green}; color: #fff; }
.ns-list { position: relative; flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; touch-action: pan-y; overscroll-behavior: contain;
  scrollbar-width: none; margin: 0 -10px; padding: 0 10px; }
.ns-list::-webkit-scrollbar { display: none; }
.ns-note { margin: 4px 0 2px; font-size: 15px; line-height: 1.35; color: ${C.muted}; }
.ns-note.tip { margin-top: 8px; padding: 8px 12px; border-radius: 12px; background: #f2e9d4; color: ${C.ink}; font-size: 16px; }
.ns-row { display: flex; align-items: center; gap: 8px; margin: 6px 0 2px; flex-wrap: wrap; }
.ns-chip { height: 40px; padding: 0 14px; border-radius: 20px; background: ${C.line}; font-weight: 600; font-size: 15px; }
.ns-chip.on { background: ${C.ink}; color: ${C.paper}; }
.ns-all { height: 40px; display: flex; align-items: center; gap: 6px; padding: 0 14px 0 10px; border-radius: 20px; background: ${C.green}; color: #fff;
  font-weight: 600; font-size: 15px; }
.ns-all.on { background: ${C.gold}; color: ${C.goldInk}; }
.ns-all svg { width: 20px; height: 20px; }
.ns-ph { display: flex; align-items: flex-start; gap: 12px; padding: 10px 8px; margin: 0 -8px; border-top: 2px solid ${C.line}; border-radius: 0; }
.ns-ph.first { border-top: 0; }
.ns-ph.on { background: #f6e8c6; border-radius: 14px; border-top-color: transparent; }
.ns-play { width: 52px; height: 52px; flex: none; margin-top: 4px; border-radius: 50%; display: grid; place-items: center; background: ${C.green}; color: #fff; }
.ns-play:active { transform: scale(.94); }
.ns-play.on { background: ${C.gold}; color: ${C.goldInk}; }
.ns-ph .t { flex: 1; min-width: 0; }
.ns-ph .ar { display: block; font-size: 28px; line-height: 1.8; text-align: right; color: #123b30; }
.ns-ph .ar.long { font-size: 23px; line-height: 1.85; }
.ns-tr { font-weight: 600; font-size: 18px; line-height: 1.3; }
.ns-tr i { font-style: normal; margin-left: 8px; padding: 1px 9px 2px; border-radius: 10px; background: ${C.gold}; color: ${C.goldInk}; font-size: 15px; }
.ns-mn { margin-top: 3px; font-size: 15.5px; line-height: 1.35; color: ${C.muted}; }

.ns-bottom { position: absolute; left: 20px; right: 20px; top: 500px; height: 84px; display: flex; align-items: center; gap: 12px; }
.ns-nav { height: 68px; flex: none; display: flex; align-items: center; justify-content: center; gap: 4px; padding: 0 18px; min-width: 150px;
  border-radius: 34px; background: ${C.paper}; color: ${C.ink}; font-weight: 600; font-size: 21px; box-shadow: 0 4px 0 ${C.deep}; }
.ns-nav.next { background: ${C.gold}; color: ${C.goldInk}; }
.ns-nav:active { transform: translateY(3px); box-shadow: 0 1px 0 ${C.deep}; }
.ns-nav.off { opacity: .3; pointer-events: none; }
.ns-steps { flex: 1; min-width: 0; display: flex; justify-content: center; align-items: center; gap: 8px; }
.ns-dot { width: 46px; height: 46px; flex: none; border-radius: 50%; display: grid; place-items: center; background: ${C.tile}; color: ${C.mint};
  font-weight: 600; font-size: 18px; }
.ns-dot.done { background: #2a7a60; color: #e6f5ee; }
.ns-dot.on { background: ${C.paper}; color: ${C.ink}; }
.ns-pose { width: 58px; height: 72px; flex: none; padding: 4px 2px 2px; border-radius: 16px; background: ${C.tile}; }
.ns-pose.done { background: #2a7a60; }
.ns-pose.on { background: ${C.paper}; }
.ns-salah .ns-nav { min-width: 124px; padding: 0 14px; }
.ns-salah .ns-steps { gap: 6px; }

.ns-facts { position: absolute; left: 20px; right: 20px; top: 84px; display: flex; flex-direction: column; gap: 8px; }
.ns-pr { height: 72px; display: flex; align-items: center; gap: 16px; padding: 0 18px 0 8px; border-radius: 18px; background: ${C.paper}; color: ${C.ink}; }
.ns-sky { width: 92px; height: 58px; flex: none; border-radius: 12px; overflow: hidden; }
.ns-pr .nm { width: 300px; flex: none; }
.ns-pr .nm b { font-weight: 600; font-size: 25px; }
.ns-pr .nm .ar { margin-left: 10px; font-size: 20px; color: ${C.green}; }
.ns-pr .nm span.w { display: block; font-size: 14.5px; color: ${C.muted}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ns-units { flex: 1; display: flex; gap: 6px; }
.ns-u { width: 72px; height: 56px; border-radius: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.ns-u b { font-weight: 600; font-size: 24px; line-height: 1; }
.ns-u span { margin-top: 4px; font-weight: 600; font-size: 12.5px; }
.ns-u.s { background: #d7ebe2; color: #1f6a50; }
.ns-u.f { background: ${C.green}; color: #fff; }
.ns-u.v { background: ${C.gold}; color: ${C.goldInk}; }
.ns-tot { width: 112px; flex: none; text-align: right; }
.ns-tot b { font-weight: 600; font-size: 30px; }
.ns-tot span { margin-left: 4px; font-size: 15px; color: ${C.muted}; }
.ns-foot { position: absolute; left: 28px; right: 28px; top: 488px; font-size: 15px; line-height: 1.45; color: #d6ebe2; }
.ns-foot b { font-weight: 600; color: #fff; }

.ns-toast { position: absolute; left: 50%; bottom: 104px; transform: translateX(-50%); max-width: 80%; padding: 10px 22px; border-radius: 22px;
  background: ${C.ink}; color: ${C.paper}; font-size: 17px; text-align: center; opacity: 0; pointer-events: none; transition: opacity .25s; }
`;
  }

  // ------------------------------------------------------------ app --

  NNApps.register({
    id: 'salah',
    // Paper and water: a page turns, drops fall.
    voice: 'quran',
    mount(el, ctx) {
      const { sound, palette } = ctx;
      const ARABIC = '"DejaVu Sans", "FreeSerif", sans-serif';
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

      const root = make('div', 'ns', el);
      make('style', '', root).textContent = css(palette.font, ARABIC);
      on(root, 'contextmenu', (e) => e.preventDefault());
      on(root, 'click', (e) => {
        for (let n = e.target; n && n !== root; n = n.parentNode) {
          const fn = handlers.get(n);
          if (fn) {
            fn(e);
            return;
          }
        }
      });

      const top = make('div', 'ns-top', root);
      const body = make('div', '', root);
      const bottom = make('div', 'ns-bottom', root);
      const toastNode = make('div', 'ns-toast', root);

      // --------------------------------------------------- the voice --

      // One <audio> per recording, made the first time it is asked for and
      // kept, so hearing it again costs no download. Nothing is fetched ahead
      // of time. A recording that failed is forgotten, so the next tap tries
      // once more; nothing retries by itself.
      const players = new Map(); // url -> HTMLAudioElement
      let clip = null; // { url, audio, btn, row, onEnd, stall, started }
      let seq = null; // { items, i, btn, timer }
      const offSound = sound.onChange((m) => {
        players.forEach((a) => {
          a.muted = m;
        });
      });

      function playerFor(url) {
        let a = players.get(url);
        if (a) return a;
        a = new Audio();
        a.preload = 'auto';
        a.src = url;
        on(a, 'playing', () => {
          if (!clip || clip.audio !== a) return;
          clip.started = true;
          cancel(clip.stall);
        });
        on(a, 'ended', () => {
          const c = clip;
          if (!c || c.audio !== a) return;
          hush();
          if (c.onEnd) c.onEnd();
        });
        on(a, 'error', () => {
          if (players.get(url) === a) players.delete(url);
          if (clip && clip.audio === a && !disposed) failed(clip);
        });
        players.set(url, a);
        return a;
      }
      function mark(c, playing) {
        if (c.btn) {
          c.btn.classList.toggle('on', playing);
          c.btn.innerHTML = playing ? ICON.stop : ICON.play;
        }
        if (c.row) c.row.classList.toggle('on', playing);
        syncBusy();
      }
      /** Busy while a voice plays, and in the short gaps of "Slušaj cijelu". */
      function syncBusy() {
        ctx.setBusy(!!clip || !!seq);
      }
      function play(url, btn, row, onEnd) {
        hush();
        const audio = playerFor(url);
        const c = { url, audio, btn, row, onEnd, started: false, stall: 0 };
        clip = c;
        audio.muted = sound.muted();
        if (audio.readyState > 0) audio.currentTime = 0;
        c.stall = later(() => {
          if (clip === c && !c.started) {
            if (players.get(url) === audio) players.delete(url);
            failed(c);
            audio.removeAttribute('src');
            audio.load();
          }
        }, STALL_MS);
        const p = audio.play();
        if (p && p.catch) {
          p.catch((err) => {
            if (clip === c && !(err && err.name === 'AbortError')) failed(c);
          });
        }
        mark(c, true);
        if (sound.muted()) toast('Zvuk je isključen (gore desno).');
      }
      /** Stops the voice without telling anyone. */
      function hush() {
        const c = clip;
        clip = null;
        if (!c) return;
        cancel(c.stall);
        if (!c.audio.paused) c.audio.pause();
        mark(c, false);
      }
      function endSeq() {
        if (!seq) return;
        cancel(seq.timer);
        seq.btn.classList.remove('on');
        seq = null;
        syncBusy();
      }
      function stopAll() {
        endSeq();
        hush();
      }
      function failed(c) {
        if (clip !== c) return;
        endSeq();
        hush();
        toast(navigator.onLine ? 'Glas se sada ne može pustiti. Pokušaj malo kasnije.' : 'Za glas treba internet.');
      }
      /** One recording, or stop it if it is the one playing. */
      function toggle(url, btn, row) {
        const same = clip && clip.url === url && clip.btn === btn && !seq;
        stopAll();
        if (!same) play(url, btn, row);
      }
      /** Every ayah in turn, each with its pause to repeat. */
      function playAll(items, btn) {
        const was = !!seq && seq.btn === btn;
        stopAll();
        if (was) return;
        seq = { items, i: 0, btn, timer: 0 };
        btn.classList.add('on');
        const next = () => {
          if (!seq) return;
          const it = seq.items[seq.i];
          scrollTo(it.row);
          play(it.url, it.btn, it.row, () => {
            if (!seq) return;
            seq.i++;
            if (seq.i >= seq.items.length) endSeq();
            else seq.timer = later(next, 450);
          });
        };
        next();
      }
      function scrollTo(row) {
        const list = row && row.parentNode;
        if (!list || !list.classList.contains('ns-list')) return;
        if (row.offsetTop < list.scrollTop || row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = Math.max(0, row.offsetTop - 6);
      }
      on(document, 'visibilitychange', () => {
        if (document.hidden) stopAll();
      });

      let toastTimer = 0;
      function toast(text) {
        toastNode.textContent = text;
        toastNode.style.opacity = '1';
        cancel(toastTimer);
        toastTimer = later(() => {
          toastNode.style.opacity = '0';
        }, 2800);
      }

      // ------------------------------------------------------- views --

      let view = 'menu'; // menu, wudu, salah, facts
      let step = 0;
      let part = 0;
      let sura = 0;
      let stepBtns = [];
      let prevBtn = null;
      let nextBtn = null;

      function setTitle(text, sub) {
        top.innerHTML = '';
        make('b', '', top, text);
        if (sub) make('span', '', top, sub);
      }

      function open(v) {
        stopAll();
        sound.ui.open();
        view = v;
        step = 0;
        part = 0;
        render();
      }

      function render() {
        stopAll();
        body.innerHTML = '';
        bottom.innerHTML = '';
        bottom.hidden = view === 'menu' || view === 'facts';
        stepBtns = [];
        if (view === 'menu') renderMenu();
        else if (view === 'facts') renderFacts();
        else {
          buildBottom();
          renderStep();
        }
      }

      function renderMenu() {
        setTitle('Abdest i namaz');
        const menu = make('div', 'ns-menu', body);
        const card = (name, line, art, v) => {
          const b = button('ns-card', menu, `<div class="art">${art}</div>`, () => open(v));
          make('b', '', b, name);
          make('span', '', b, line);
        };
        card('Abdest', 'Korak po korak: kako se uzima abdest.', `<svg viewBox="36 30 368 294" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${wuduScene(1)}</svg>`, 'wudu');
        card('Namaz', 'Položaji namaza, i šta se u kojem uči.', `<svg viewBox="40 96 360 288" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${room(figure(POSES.ruku))}</svg>`, 'salah');
        card('Pet namaza', 'Koliko rekata ima svaki namaz.', fiveArt(), 'facts');
        make(
          'div',
          'ns-credit',
          body,
          "Glas se pušta kad dodirneš ▶ i treba internet. Kur'an uči Mahmud Halil el-Husari (everyayah.com). Tekbir: Assem Khidhr, CC BY-SA 4.0, Wikimedia Commons.",
        );
      }

      function buildBottom() {
        const list = view === 'wudu' ? WUDU : SALAH;
        bottom.className = `ns-bottom${view === 'salah' ? ' ns-salah' : ''}`;
        prevBtn = button('ns-nav', bottom, `${ICON.left}<span>Nazad</span>`, () => go(-1));
        const steps = make('div', 'ns-steps', bottom);
        list.forEach((st, i) => {
          const b =
            view === 'wudu'
              ? button('ns-dot', steps, String(i + 1), () => jump(i))
              : button('ns-pose', steps, poseMini(st.pose), () => jump(i));
          b.setAttribute('aria-label', st.bs);
          stepBtns.push(b);
        });
        nextBtn = button('ns-nav next', bottom, '', () => go(1));
      }

      function go(dir) {
        const list = view === 'wudu' ? WUDU : SALAH;
        const to = step + dir;
        if (to < 0) return;
        if (to >= list.length) {
          // The last step's button: abdest leads on to namaz, namaz is done.
          if (view === 'wudu') {
            sound.ui.win();
            view = 'salah';
            step = 0;
            part = 0;
            render();
          } else {
            sound.ui.win();
            view = 'menu';
            render();
          }
          return;
        }
        jump(to);
      }
      function jump(i) {
        if (i === step) return;
        stopAll();
        if (view === 'wudu') sound.ui.score();
        else sound.fx.rustle({ vol: 0.12, dur: 0.22, up: i > step });
        step = i;
        part = 0;
        renderStep();
      }

      function renderStep() {
        stopAll();
        const list = view === 'wudu' ? WUDU : SALAH;
        const st = list[step];
        setTitle(view === 'wudu' ? 'Abdest' : 'Namaz', `${step + 1} / ${list.length}`);
        body.innerHTML = '';
        make('div', 'ns-art', body).innerHTML = view === 'wudu' ? wuduSvg(step) : poseSvg(st.pose);
        const panel = make('div', 'ns-panel', body);
        const headRow = make('div', 'ns-head', panel);
        make('div', 'ns-num', headRow, String(step + 1));
        const nm = make('div', 'ns-name', headRow, st.bs);
        make('small', '', nm, st.en);
        if (st.count || st.farz || st.sunnet) {
          const badges = make('div', 'ns-badges', headRow);
          if (st.farz) make('span', 'ns-farz', badges, 'farz');
          if (st.sunnet) make('span', 'ns-farz sunnet', badges, 'sunnet');
          if (st.count) make('span', 'ns-count', badges).innerHTML = `${ICON.drop(20)}${st.count}×`;
        }
        make('div', view === 'wudu' ? 'ns-how big' : 'ns-how', panel, st.how);

        if (view === 'wudu') {
          const lst = make('div', 'ns-list', panel);
          (st.say || []).forEach((k, i) => phrase(lst, P[k], 0, i === 0));
          if (st.tip) make('div', 'ns-note tip', lst, st.tip);
          if (st.farz) {
            const box = make('div', 'ns-fbox', lst);
            make('b', '', box, 'Četiri farza abdesta');
            const row = make('div', 'ns-fz', box);
            WUDU_FARZ.forEach(([i, name]) => make('span', i === step ? 'on' : '', row, name));
          }
          if (step === WUDU.length - 1) make('div', 'ns-note tip', lst, 'Abdest traje dok ga nešto ne pokvari: nužda, vjetar ili san. S njim se može klanjati više namaza.');
        } else {
          const parts = st.parts;
          if (parts.length > 1) {
            const tabs = make('div', 'ns-tabs', panel);
            parts.forEach((p, i) => {
              button(i === part ? 'ns-tab on' : 'ns-tab', tabs, '', () => {
                if (i === part) return;
                sound.ui.tap();
                part = i;
                renderStep();
              }).textContent = p.tab;
            });
          }
          const lst = make('div', 'ns-list', panel);
          const p = parts[part];
          if (p) renderPart(lst, p);
          if (st.extra) make('div', 'ns-note tip', lst, st.extra);
        }

        stepBtns.forEach((b, i) => {
          b.classList.toggle('on', i === step);
          b.classList.toggle('done', i < step);
        });
        prevBtn.classList.toggle('off', step === 0);
        const last = step === list.length - 1;
        nextBtn.innerHTML = last ? (view === 'wudu' ? `<span>Namaz</span>${ICON.right}` : `${ICON.check}<span>Gotovo</span>`) : `<span>Dalje</span>${ICON.right}`;
      }

      function renderPart(lst, p) {
        if (p.note) make('div', 'ns-note', lst, p.note);
        if (p.fatiha) {
          const row = make('div', 'ns-row', lst);
          const allBtn = button('ns-all', row, `${ICON.play}<span>Slušaj cijelu</span>`);
          // The basmala is said with e'uzu; in the Hanafi madhab it is not an ayah of the Fatiha.
          const items = FATIHA.slice(1).map((a, i) => phrase(lst, a, 0, i === 0));
          phrase(lst, P.amin, 0, false);
          handlers.set(allBtn, () => playAll(items, allBtn));
          return;
        }
        if (p.suras) {
          const row = make('div', 'ns-row', lst);
          SURAS.forEach((s, i) => {
            button(i === sura ? 'ns-chip on' : 'ns-chip', row, '', () => {
              if (i === sura) return;
              sound.ui.tap();
              sura = i;
              renderStep();
            }).textContent = s.name;
          });
          const allBtn = button('ns-all', row, `${ICON.play}<span>Slušaj cijelu</span>`);
          const items = SURAS[sura].ayat.map((a, i) => phrase(lst, a, 0, i === 0));
          handlers.set(allBtn, () => playAll(items, allBtn));
          return;
        }
        (p.say || []).forEach((k, i) => {
          const [key, times] = Array.isArray(k) ? k : [k, 0];
          phrase(lst, P[key], times, i === 0);
        });
      }

      /** One thing said: Arabic, how it sounds, what it means; play if there is a recording. */
      function phrase(parent, ph, times, first) {
        const row = make('div', first ? 'ns-ph first' : 'ns-ph', parent);
        let btn = null;
        if (ph.audio) btn = button('ns-play', row, ICON.play, () => toggle(ph.audio, btn, row));
        const t = make('div', 't', row);
        const ar = make('div', ph.ar.length > 60 ? 'ar long' : 'ar', t, ph.ar);
        ar.lang = 'ar';
        const tr = make('div', 'ns-tr', t, ph.tr);
        if (times) make('i', '', tr, `${times}×`);
        make('div', 'ns-mn', t, ph.bs);
        return { url: ph.audio, btn, row };
      }

      function renderFacts() {
        setTitle('Pet dnevnih namaza');
        const box = make('div', 'ns-facts', body);
        PRAYERS.forEach((pr, i) => {
          const row = make('div', 'ns-pr', box);
          make('div', 'ns-sky', row).innerHTML = skyIcon(i);
          const nm = make('div', 'nm', row);
          make('b', '', nm, pr.bs);
          const ar = make('span', 'ar', nm, pr.ar);
          ar.lang = 'ar';
          make('span', 'w', nm, pr.when);
          const units = make('div', 'ns-units', row);
          let total = 0;
          pr.units.forEach((u) => {
            const n = Number(u.slice(1));
            total += n;
            const c = make('div', `ns-u ${u[0]}`, units);
            make('b', '', c, String(n));
            make('span', '', c, UNIT[u[0]]);
          });
          const tot = make('div', 'ns-tot', row);
          make('b', '', tot, String(total));
          make('span', '', tot, 'rekata');
        });
        const foot = make('div', 'ns-foot', body);
        foot.innerHTML =
          '<b>Ukupno 40 rekata svaki dan, od toga 17 farzova.</b><br>' +
          'Farz je obaveza. Sunnet je namaz koji je klanjao Poslanik, s.a.v.s. Vitr je vadžib (hanefijski mezheb).<br>' +
          'Sunneti prije ikindije i jacije su gajri-muekkede. Petkom je u podne džuma u džamiji: 4 sunneta, 2 farza, 4 sunneta.';
      }

      ctx.onBack(() => {
        if (view === 'menu') return false;
        sound.ui.back();
        view = 'menu';
        render();
        return true;
      });

      render();

      return () => {
        disposed = true;
        ac.abort();
        timers.forEach((id) => clearTimeout(id));
        timers.clear();
        clip = null;
        seq = null;
        players.forEach((a) => {
          a.pause();
          a.removeAttribute('src');
          a.load();
        });
        players.clear();
        offSound();
        root.remove();
        ctx.setBusy(false);
      };
    },
  });
})();
